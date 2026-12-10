import { cpSync, existsSync, mkdirSync, writeFileSync, readFileSync, appendFileSync, statSync, rmSync } from 'node:fs';
import path from 'node:path';
import { Store } from './db.ts';
import type {
  AssignInput, Criterion, DeliveryTargetKind, Project, ProviderConnection, RepoConfig, RoleId, Task, Worker, CheckRunResult,
  AgentActivity, AgentJob, AgentLoadout, AgentProfile, McpServer,
} from './types.ts';
import { newId, nowIso, deriveTitle, slugify, effectKey, redact, clip, sleep } from './util.ts';
import { SkillLibrary, claudeMcpConfig, defaultMcpServers, mcpPromptBlock, normalizeMcp, rmTree, skillsPromptBlock } from './skills.ts';
import * as G from './git.ts';
import { loadRepoConfig, runCheck } from './checks.ts';
import { acceptanceMarkdown, summarizeRecord } from './acceptance.ts';
import { defaultTeam, capabilityMismatch, rolesWorkers, ROLE_TEMPLATES } from './team.ts';
import { ROLE_BY_ID, SQUADS, isRoleId, type RoleId as CatalogRole } from '../shared/roles.ts';
import {
  accountStatus, cancelLogin, codexApiKeyLogin, installCommand, loginCommand, loginOptions, loginSession, signOut, startInlineLogin, AUTH,
} from './accounts.ts';
import { refreshSystemPath, locate } from './locate.ts';
import { GenericCliAdapter } from './adapters/generic.ts';
import { AGENT_CLIS, AGENT_CLI_BY_ID } from '../shared/agents.ts';
import { ACCOUNT_HOME_ENV, setAccountEnv, setExtraArgs, splitArgs } from './secrets.ts';
import { github } from './github.ts';
import { setProviderSecrets } from './secrets.ts';
import type { Adapter, AdapterResult } from './adapters/types.ts';
import { FixtureAdapter } from './adapters/fixture.ts';
import { codexAdapter, claudeAdapter, geminiAdapter, antigravityAdapter } from './adapters/cli.ts';
import * as P from './prompts.ts';
import {
  deliverLocalPatch, deliverPullRequest, deliverLocalStaging, findPullRequest, parseGitHubRemote, importIssue, stagingFor, stopAllStaging,
} from './delivery.ts';
import { killAllOwned, run } from './proc.ts';
import { managerPrompt, parsePlan, heuristicPlan, type RoutePlan } from './office.ts';
import { EMPTY_WORKSPACE, EMPTY_CATALOG, OFFICE_PACKS, applyCatalog, type OfficeMessage, type OfficeState, type StudioCatalog, type WorkspaceProfile, type WorkspaceKind } from '../shared/office.ts';

export const TERMINAL: Task['status'][] = ['delivered', 'failed', 'canceled'];
const WAITING: Task['status'][] = ['awaiting_decision', 'blocked', 'paused', 'interrupted'];

export const TARGET_LABEL: Record<DeliveryTargetKind, string> = {
  pull_request: 'Prepare pull request',
  local_patch: 'Local patch (offline)',
  staging: 'Deliver to staging',
};

export interface CoordinatorOptions {
  dataDir: string;
  fixturesRoot: string;
  sampleTemplate: string;
  fixturePaceMs?: number;
  notify?: (n: { taskId: string; title: string; body: string }) => void;
  onLog?: (taskId: string, chunk: string, meta?: LogMeta) => void;
  onJob?: (job: AgentJob) => void;
}

/** Who produced a log chunk, so the renderer can show one terminal per agent, job or shell. */
export interface LogMeta {
  workerId?: string;
  jobId?: string;
  termId?: string;
}

export type WorkspaceScope = { kind: 'task' | 'job' | 'project'; id: string };

class Canceled extends Error {}
class Paused extends Error {}

export class Coordinator {
  store: Store;
  opts: CoordinatorOptions;
  adapters: Record<string, Adapter>;
  running = new Map<string, { abort: AbortController; pauseRequested: boolean; promise: Promise<void> }>();
  connectionLoad = new Map<string, number>();
  waitingForSlot: string[] = [];
  skills: SkillLibrary;
  jobs = new Map<string, AbortController>();
  shells = new Map<string, AbortController>();

  constructor(opts: CoordinatorOptions) {
    this.opts = opts;
    mkdirSync(opts.dataDir, { recursive: true });
    this.store = new Store(path.join(opts.dataDir, 'specwing.db'));
    this.skills = new SkillLibrary(opts.dataDir);
    this.adapters = {
      fixture: new FixtureAdapter(opts.fixturesRoot, { paceMs: opts.fixturePaceMs }),
      codex: codexAdapter,
      claude: claudeAdapter,
      gemini: geminiAdapter,
      antigravity: antigravityAdapter,
    };
    for (const cli of AGENT_CLIS) if (!cli.builtin) this.adapters[cli.id] = new GenericCliAdapter(cli);
  }

  dir(...p: string[]) {
    return path.join(this.opts.dataDir, ...p);
  }

  // ======================================================================= bootstrap & recovery

  async bootstrap(): Promise<{ recovered: string[] }> {
    if (!this.store.listConnections().length) {
      this.store.upsertConnection({
        id: 'conn_fixture', kind: 'fixture', label: 'Demo fixture (simulated)', executable: null, host: 'bundled',
        concurrency: 4, probeState: 'installed', probeDetail: 'Bundled demo fixture. Role output is simulated.', version: 'fixture-1',
      });
    }
    // Every vendor gets a connection, including ones added after the first run (Gemini CLI in v0.2).
    for (const k of ['codex', 'claude', 'gemini', 'antigravity'] as const) {
      if (this.store.getConnection(`conn_${k}`)) continue;
      this.store.upsertConnection({
        id: `conn_${k}`, kind: k, label: this.adapter(k).displayName, executable: null,
        host: process.platform === 'win32' ? 'windows-native' : process.platform, concurrency: 1,
        probeState: 'unverified', probeDetail: 'Not probed yet', version: null,
      });
    }
    // New installs start with an empty office: the owner builds the team (onboarding or Agents → Build a team).
    if (this.store.getSetting('studio_roles_v1', false) && !this.store.getSetting('studio_roles_v2', false)) {
      // A 0.2 preview hired the creative studio automatically. Owners build their own team now:
      // archive those four if nobody has used or edited them.
      const auto: Record<string, string> = { designer: 'Ngân', graphic: 'Thảo', motion: 'Phong', writer: 'Hà' };
      const used = new Set(this.store.listJobs(1000).map((j) => j.workerId));
      for (const w of this.store.listWorkers(true)) {
        if (auto[w.role] === w.name && w.version === 1 && !w.archived && !used.has(w.id) && /^wrk_[a-z]+_[a-z0-9]+$/.test(w.id)) this.store.saveWorker({ ...w, archived: true });
      }
    }
    this.store.setSetting('studio_roles_v2', true);
    this.applyRunContext();
    if (!this.store.getSetting('permissions_v2', false)) {
      // Permissions became explicit: keep what existing agents could already do.
      for (const w of this.store.listWorkers(true)) {
        const add = w.operations.includes('write') ? ['delete', 'run_commands', 'network', 'mcp'] : ['network', 'mcp'];
        this.store.saveWorker({ ...w, operations: [...new Set([...w.operations, ...add])] });
      }
      this.store.setSetting('permissions_v2', true);
    }
    applyCatalog(this.catalog());
    this.ensureManager();
    if (!this.store.getSetting('names_en_v1', false)) {
      // Default names are English now: rename members who still have an old Vietnamese default.
      const OLD: Record<string, string[]> = {
        analyst: ['Linh'], project_manager: ['Minh'], developer: ['Khoa', 'Mai'], qa: ['Trang'], reviewer: ['Huy'], reporter: ['Vy'],
        designer: ['Ngân'], graphic: ['Thảo'], motion: ['Phong'], writer: ['Hà'], data: ['Tuấn'], devops: ['Đức'],
      };
      const taken = new Set(this.store.listWorkers(true).map((w) => w.name));
      for (const w of this.store.listWorkers(true)) {
        if (!OLD[w.role]?.includes(w.name)) continue;
        const name = ROLE_BY_ID[w.role]?.names.find((n) => !taken.has(n));
        if (!name) continue;
        taken.add(name);
        this.store.saveWorker({ ...w, name });
      }
      this.store.setSetting('names_en_v1', true);
    }
    // A manager turn that was thinking when the app stopped will never finish.
    const thread = this.thread();
    if (thread.some((m) => m.pending)) this.saveThread(thread.map((m) => (m.pending ? { ...m, pending: false, text: m.text || 'I lost my train of thought when Specwing closed. Could you say that again?' } : m)));
    const recovered = await this.recover();
    for (const j of this.store.listJobs(500)) {
      if (j.status === 'running') this.store.updateJob(j.id, { status: 'failed', summary: 'Specwing stopped while this job was running. Start it again.', endedAt: nowIso() });
    }
    // Detect installed CLIs in the background (no live calls, no spend).
    for (const c of this.store.listConnections()) {
      if (c.kind !== 'fixture' && c.probeDetail === 'Not probed yet') void this.probeConnection(c.id, false).catch(() => undefined);
    }
    return { recovered };
  }

  /** Find jobs that were running when the app stopped and reconcile their external effects. */
  async recover(): Promise<string[]> {
    const touched: string[] = [];
    const inflight = this.store.runningAttempts();
    for (const a of inflight) {
      this.store.endAttempt(String(a.id), 'interrupted', 'Specwing stopped while this attempt was running.');
    }
    for (const t of this.store.listTasks()) {
      if (TERMINAL.includes(t.status) || WAITING.includes(t.status) || t.status === 'queued') {
        if (t.status === 'queued') touched.push(t.id);
        continue;
      }
      touched.push(t.id);
      const providerInFlight = inflight.some((a) => a.task_id === t.id && Number(a.provider_call_started) === 1);
      if (t.worktree && !existsSync(t.worktree)) {
        this.setStatus(t.id, 'interrupted', 'The task worktree was removed outside Specwing. Retry to recreate it from the recorded base.');
        continue;
      }
      if (t.status === 'delivering') {
        const reconciled = await this.reconcileDelivery(t);
        if (reconciled) continue;
      }
      if (providerInFlight && !this.isFixtureTask(t)) {
        this.setStatus(t.id, 'interrupted', 'A provider call was in progress when Specwing stopped. It was not replayed automatically. Retry to run it again.');
      } else {
        this.store.addEvent(t.id, 'recovered', `Resuming after restart from "${t.status}".`);
        this.setStatus(t.id, 'interrupted', 'Specwing restarted during this step. Retry to resume from the last checkpoint.');
      }
    }
    for (const id of touched) {
      const t = this.store.getTask(id);
      if (t?.status === 'queued') this.schedule(id);
    }
    return touched;
  }

  private async reconcileDelivery(t: Task): Promise<boolean> {
    if (t.target !== 'pull_request' || !t.branch) return false;
    const project = this.store.getProject(t.projectId)!;
    const remote = parseGitHubRemote(project.remoteUrl);
    if (!remote) return false;
    try {
      const pr = await findPullRequest(project.root, `${remote.owner}/${remote.repo}`, t.branch, project.baseBranch, this.marker(t));
      if (pr) {
        this.store.putReceipt({
          taskId: t.id, kind: 'pull_request', effectKey: effectKey(t.id, 'pr'), status: 'done', url: pr.url, revision: pr.headRefOid,
          deployedRevision: null, detail: { number: pr.number, state: pr.state, recovered: true },
        });
        this.store.addEvent(t.id, 'reconciled', `Found the pull request created before the restart: ${pr.url}`, { url: pr.url });
        this.setStatus(t.id, 'interrupted', 'The pull request exists. Retry to finish the report.');
        return true;
      }
    } catch {
      /* offline: fall through */
    }
    return false;
  }

  isFixtureTask(t: Task): boolean {
    return this.workersFor(t).developer?.connectionId === 'conn_fixture';
  }

  // ======================================================================= projects

  async openProject(dir: string): Promise<{ project: Project; dirty: boolean }> {
    const info = await G.detectRepo(dir);
    const project = this.store.upsertProject({
      name: path.basename(info.root), root: info.root, baseBranch: info.baseBranch, remoteUrl: info.remoteUrl, isSample: false, teamPreset: null,
    });
    return { project, dirty: info.dirty };
  }

  /** Copy the bundled storefront into a writable location and make it a real Git repository. */
  /** The sample ticket needs the pipeline: hire demo agents for any pipeline role nobody fills yet. */
  ensurePipelineTeam(connectionId = 'conn_fixture') {
    const active = this.store.listWorkers().filter((w) => w.active && !w.archived);
    const hired: Worker[] = [];
    for (const w of defaultTeam(connectionId)) {
      if (active.some((a) => a.role === w.role)) continue;
      hired.push(this.store.saveWorker(w));
    }
    return hired;
  }

  async createSampleProject(): Promise<Project> {
    this.ensurePipelineTeam();
    const existing = this.store.listProjects().find((p) => p.isSample && existsSync(p.root));
    if (existing) return existing;
    const root = this.dir('sample-repos', 'northwind-storefront');
    if (!existsSync(path.join(root, '.git'))) {
      mkdirSync(root, { recursive: true });
      cpSync(this.opts.sampleTemplate, root, { recursive: true });
      await G.git(root, ['init', '-q', '-b', 'main']);
      await G.git(root, ['add', '-A']);
      await G.git(root, ['commit', '-q', '-m', 'Initial storefront'], {
        env: { GIT_AUTHOR_NAME: 'Northwind', GIT_AUTHOR_EMAIL: 'dev@northwind.example', GIT_COMMITTER_NAME: 'Northwind', GIT_COMMITTER_EMAIL: 'dev@northwind.example' },
      });
    }
    const project = this.store.upsertProject({ name: 'Northwind storefront (sample)', root, baseBranch: 'main', remoteUrl: null, isSample: true, teamPreset: null });
    if (!this.store.activeRules(project.id).length) {
      this.store.saveRule(project.id, 'Which tests count', 'Unit tests and the browser flows in tests/e2e are required for every change.', 'Sample owner');
    }
    return project;
  }

  // ======================================================================= team

  workersFor(t: Task): Partial<Record<RoleId, Worker>> {
    const overrides = this.store.getSetting<Record<string, Partial<Record<RoleId, string>>>>('task_worker_overrides', {})[t.id] ?? {};
    const defaults = this.store.getSetting<Partial<Record<RoleId, string>>>('default_team', {});
    const out: Partial<Record<RoleId, Worker>> = {};
    const all = this.store.listWorkers();
    for (const role of Object.keys(ROLE_TEMPLATES) as RoleId[]) {
      const id = overrides[role] ?? defaults[role];
      out[role] = (id && all.find((w) => w.id === id)) || all.find((w) => w.role === role && w.active && (!w.projectScope || w.projectScope.includes(t.projectId)));
    }
    return out;
  }

  // ======================================================================= assignment

  async assignTask(input: AssignInput): Promise<Task> {
    const dup = this.store.findTaskByIdempotency(input.idempotencyKey);
    if (dup) return dup; // pressing Assign twice never starts a second run
    const project = this.store.getProject(input.projectId);
    if (!project) throw new Error('Choose a repository before assigning a task.');
    let brief = input.brief.trim();
    let title = input.title?.trim() || '';
    let issueUrl: string | null = input.issueUrl?.trim() || null;
    // Smart issue input: "#123" or "123" means an issue in this repository.
    const short = issueUrl?.match(/^#?(\d{1,7})$/);
    if (short) {
      const remote = parseGitHubRemote(project.remoteUrl);
      if (!remote) throw new Error(`${project.name} has no GitHub remote, so #${short[1]} cannot be looked up. Paste the ticket text instead.`);
      issueUrl = `https://github.com/${remote.owner}/${remote.repo}/issues/${short[1]}`;
    }
    if (issueUrl) {
      const issue = await importIssue(project.root, issueUrl, project.remoteUrl);
      title ||= issue.title;
      brief = brief ? `${brief}\n\n---\nIssue: ${issue.title}\n\n${issue.body}` : `${issue.title}\n\n${issue.body}`;
      issueUrl = issue.url;
    }
    if (!brief) throw new Error('Describe the ticket or paste a GitHub issue URL.');
    if (input.target === 'pull_request' && !parseGitHubRemote(project.remoteUrl)) {
      throw new Error('This repository has no GitHub remote, so a pull request cannot be prepared. Choose "Local patch" or add an origin remote.');
    }
    if (input.target === 'staging') {
      const head = await G.resolveSha(project.root, project.baseBranch).catch(() => null);
      const cfg = head ? (await loadRepoConfig(project.root, head)).config : null;
      if (!cfg?.staging) throw new Error('Staging has not been configured for this repository. A repository owner sets it once in specwing.json.');
    }
    const t: Task = {
      id: newId('tsk'), projectId: project.id, title: title || deriveTitle(brief), brief, issueUrl, target: input.target, status: 'queued',
      baseSha: null, branch: null, worktree: null, candidateSha: null, repairRounds: 0, maxRepairRounds: input.maxRepairRounds ?? 2,
      nextAction: null, currentOwner: null, policyVersion: this.store.policyVersion(project.id), createdAt: nowIso(), updatedAt: nowIso(),
    };
    this.store.insertTask(t, input.idempotencyKey);
    if (input.workerOverrides && Object.keys(input.workerOverrides).length) {
      const all = this.store.getSetting<Record<string, unknown>>('task_worker_overrides', {});
      all[t.id] = input.workerOverrides;
      this.store.setSetting('task_worker_overrides', all);
    }
    if (input.skills?.length || input.mcp?.length) {
      const all = this.store.getSetting<Record<string, AgentLoadout>>('task_extras', {});
      all[t.id] = { skills: (input.skills ?? []).slice(0, 20), mcp: (input.mcp ?? []).slice(0, 20) };
      this.store.setSetting('task_extras', all);
    }
    // Report capability mismatches before the job starts.
    const team = this.workersFor(t);
    for (const role of ['analyst', 'developer', 'reviewer'] as RoleId[]) {
      const w = team[role];
      const problem = w ? capabilityMismatch(w, role, project.id) : `No active ${ROLE_BY_ID[role]?.label ?? role} is configured.`;
      if (problem) {
        this.store.addEvent(t.id, 'assigned', `Assigned · ${TARGET_LABEL[t.target]}`);
        this.setStatus(t.id, 'blocked', `${problem} Fix it on the Team page, then retry.`);
        return this.store.getTask(t.id)!;
      }
    }
    this.store.addEvent(t.id, 'assigned', `Assigned · ${TARGET_LABEL[t.target]}`, { target: t.target });
    this.schedule(t.id);
    return this.store.getTask(t.id)!;
  }

  private schedule(taskId: string) {
    if (this.running.has(taskId)) return;
    const t = this.store.getTask(taskId)!;
    const dev = this.workersFor(t).developer;
    const conn = dev ? this.store.getConnection(dev.connectionId) : null;
    const limit = conn?.concurrency ?? 1;
    const load = this.connectionLoad.get(conn?.id ?? '') ?? 0;
    if (conn && load >= limit) {
      if (!this.waitingForSlot.includes(taskId)) {
        this.waitingForSlot.push(taskId);
        this.store.updateTask(taskId, { nextAction: `Waiting for a free ${conn.label} slot (limit ${limit}).` });
        this.store.addEvent(taskId, 'queued', `Waiting for a free ${conn.label} slot.`);
      }
      return;
    }
    if (conn) this.connectionLoad.set(conn.id, load + 1);
    const abort = new AbortController();
    const entry = { abort, pauseRequested: false, promise: Promise.resolve() };
    this.running.set(taskId, entry);
    entry.promise = this.drive(taskId, abort.signal).finally(() => {
      this.running.delete(taskId);
      if (conn) this.connectionLoad.set(conn.id, Math.max(0, (this.connectionLoad.get(conn.id) ?? 1) - 1));
      const next = this.waitingForSlot.shift();
      if (next) this.schedule(next);
    });
  }

  async waitIdle(taskId?: string) {
    while (true) {
      const ps = taskId ? [this.running.get(taskId)?.promise].filter(Boolean) : [...this.running.values()].map((r) => r.promise);
      if (!ps.length) return;
      await Promise.all(ps);
    }
  }

  // ======================================================================= the runner

  private setStatus(taskId: string, status: Task['status'], nextAction: string | null = null, owner?: string | null) {
    const patch: Partial<Task> = { status, nextAction };
    if (owner !== undefined) patch.currentOwner = owner;
    this.store.updateTask(taskId, patch);
    this.store.addEvent(taskId, 'status', nextAction ? `${statusLabel(status)} — ${nextAction}` : statusLabel(status), { status, nextAction });
    if (status === 'awaiting_decision' || status === 'blocked' || status === 'delivered' || status === 'interrupted' || status === 'failed') {
      const t = this.store.getTask(taskId)!;
      this.opts.notify?.({ taskId, title: `${t.title} · ${statusLabel(status)}`, body: nextAction ?? deliveredSentence(t, this.store) });
    }
  }

  private checkpoint(taskId: string, signal: AbortSignal) {
    if (signal.aborted) throw new Canceled();
    if (this.running.get(taskId)?.pauseRequested) throw new Paused();
  }

  private async drive(taskId: string, signal: AbortSignal) {
    try {
      await this.pipeline(taskId, signal);
    } catch (e) {
      if (e instanceof Canceled || signal.aborted) {
        this.setStatus(taskId, 'canceled', null);
      } else if (e instanceof BlockedError) {
        this.setStatus(taskId, 'blocked', e.message);
      } else if (e instanceof Paused) {
        this.setStatus(taskId, 'paused', 'Paused after the last safe checkpoint. Resume when ready.');
      } else {
        const msg = (e as Error).message || String(e);
        this.store.addEvent(taskId, 'error', redact(msg));
        this.setStatus(taskId, 'failed', `Unexpected error: ${clip(redact(msg), 400)}. Retry, or inspect the run log.`);
      }
    }
  }

  private async pipeline(taskId: string, signal: AbortSignal): Promise<void> {
    let t = this.store.getTask(taskId)!;
    const project = this.store.getProject(t.projectId)!;
    const team = this.workersFor(t);
    const art = this.dir('artifacts', taskId);
    mkdirSync(art, { recursive: true });

    // ---------------------------------------------------------------- 1. read the repository
    if (!t.baseSha) {
      this.setStatus(taskId, 'reading', null, 'Runner');
      const baseSha = await G.resolveSha(project.root, project.baseBranch).catch(() => G.resolveSha(project.root, 'HEAD'));
      const branch = `specwing/${slugify(t.title, 32)}-${taskId.slice(-6)}`;
      this.store.updateTask(taskId, { baseSha, branch });
      const { config, found } = await loadRepoConfig(project.root, baseSha);
      const files = await G.contextFiles(project.root, config.contextExclude);
      this.store.addArtifact(taskId, 'context', 'Repository context', null, baseSha, {
        files: files.length, checks: config.checks.map((c) => c.id), configFound: found, base: project.baseBranch,
      });
      this.store.addEvent(taskId, 'read', `Captured base ${project.baseBranch} @ ${baseSha.slice(0, 7)} · ${files.length} tracked files in context · checks: ${config.checks.map((c) => c.id).join(', ') || 'none declared'}`, { baseSha });
      if (!found) this.store.addEvent(taskId, 'warning', 'No specwing.json found at the base revision. Without declared checks, criteria will remain unverified.');
      t = this.store.getTask(taskId)!;
    }
    const { config } = await loadRepoConfig(project.root, t.baseSha!);
    const rules = this.store.activeRules(project.id);
    const rulesText = P.rulesBlock(rules);
    this.checkpoint(taskId, signal);

    // ---------------------------------------------------------------- 2. define acceptance
    if (!this.store.getCriteria(taskId).length) {
      this.setStatus(taskId, 'defining', null, team.analyst!.name);
      const files = await G.contextFiles(project.root, config.contextExclude);
      const res = await this.callWorker(t, 'analyst', team.analyst!, project.root, false, P.analystPrompt(team.analyst!, t, files, rulesText), 'analyst', signal);
      const s = (res.structured ?? {}) as any;
      const criteria = Array.isArray(s.criteria) && s.criteria.length
        ? s.criteria.slice(0, 12).map((c: any, i: number) => ({
            id: /^AC-\d+$/.test(String(c.id)) ? String(c.id) : `AC-${i + 1}`, behavior: String(c.behavior ?? '').slice(0, 300),
            evidenceNeeded: String(c.evidenceNeeded ?? 'A check at the candidate revision').slice(0, 300), visual: Boolean(c.visual),
          }))
        : [{ id: 'AC-1', behavior: deriveTitle(t.brief), evidenceNeeded: 'A repository check at the candidate revision', visual: false }];
      this.store.setCriteria(taskId, criteria);
      if (typeof s.title === 'string' && s.title && t.title === deriveTitle(t.brief)) {
        this.store.updateTask(taskId, { title: s.title.slice(0, 80) });
        t = this.store.getTask(taskId)!;
      }
      this.store.addEvent(taskId, 'acceptance', `Defined ${criteria.length} acceptance criteria`, { ids: criteria.map((c: Criterion) => c.id) });
      if (s.question?.question && Array.isArray(s.question.choices) && s.question.choices.length >= 2) {
        const saved = rules.find((r) => r.topic.toLowerCase() === String(s.question.topic ?? '').toLowerCase());
        if (saved) {
          this.store.addEvent(taskId, 'rule_applied', `Followed saved rule "${saved.topic}" v${saved.version}: ${saved.rule}`, { ruleId: saved.id, version: saved.version });
        } else {
          const d = this.store.addDecision(taskId, String(s.question.question), s.question.choices.map(String), 'planning');
          this.store.setSetting(`decision_topic:${d.id}`, String(s.question.topic ?? 'Decision'));
          this.setStatus(taskId, 'awaiting_decision', d.question, 'You');
          return;
        }
      }
    }
    if (this.store.openDecisions(taskId).length) {
      this.setStatus(taskId, 'awaiting_decision', this.store.openDecisions(taskId)[0]!.question, 'You');
      return;
    }
    this.checkpoint(taskId, signal);

    // ---------------------------------------------------------------- 3. plan
    if (!this.store.listArtifacts(taskId).some((a) => a.kind === 'plan')) {
      this.setStatus(taskId, 'planning', null, team.project_manager!.name);
      const res = await this.callWorker(t, 'project_manager', team.project_manager!, project.root, false, P.planPrompt(team.project_manager!, t, this.store.getCriteria(taskId)), 'plan', signal);
      this.store.addArtifact(taskId, 'plan', 'Plan', null, t.baseSha, { summary: res.summary, steps: (res.structured as any)?.steps ?? [], simulated: res.simulated });
      this.store.addEvent(taskId, 'plan', res.summary);
    }
    this.checkpoint(taskId, signal);

    // ---------------------------------------------------------------- 4. implement
    const worktree = t.worktree ?? this.dir('worktrees', project.id.slice(-8), taskId);
    if (!t.worktree || !existsSync(worktree)) {
      await G.createWorktree(project.root, worktree, t.branch!, t.baseSha!);
      this.store.updateTask(taskId, { worktree });
      this.store.addEvent(taskId, 'worktree', `Created isolated worktree on ${t.branch} from ${t.baseSha!.slice(0, 7)}`, { worktree, branch: t.branch });
      t = this.store.getTask(taskId)!;
    }
    if (!t.candidateSha) {
      this.setStatus(taskId, 'implementing', null, team.developer!.name);
      const res = await this.callWorker(t, 'developer', team.developer!, worktree, true,
        P.implementPrompt(team.developer!, t, this.store.getCriteria(taskId), rulesText, config.protectedPaths), 'attempt:0', signal);
      const sha = await this.landChanges(t, worktree, res, config, `${(res.structured as any)?.commit ?? t.title}\n\nSpecwing task ${t.id}`, team.developer!);
      if (!sha) {
        this.setStatus(taskId, 'blocked', 'The developer finished without changing any files. Add detail to the ticket or assign another developer, then retry.');
        return;
      }
      t = this.store.getTask(taskId)!;
    }
    this.checkpoint(taskId, signal);

    // ---------------------------------------------------------------- 5. verify & repair
    while (true) {
      t = this.store.getTask(taskId)!;
      this.setStatus(taskId, 'verifying', null, 'Runner');
      const outcome = await this.verify(t, worktree, config, art, signal);
      if (outcome.blocked) {
        this.setStatus(taskId, 'blocked', outcome.blocked);
        return;
      }
      if (!outcome.failures.length) break;
      t = this.store.getTask(taskId)!;
      if (t.repairRounds >= t.maxRepairRounds) {
        this.store.addEvent(taskId, 'budget', `Repair budget used (${t.repairRounds} of ${t.maxRepairRounds}). Delivering the current state as partially verified.`);
        break;
      }
      this.checkpoint(taskId, signal);
      await this.repair(t, worktree, config, outcome.failures, [], signal);
    }
    this.checkpoint(taskId, signal);

    // ---------------------------------------------------------------- 6. review
    t = this.store.getTask(taskId)!;
    if (!this.store.listArtifacts(taskId).some((a) => a.kind === 'review' && a.revision === t.candidateSha)) {
      this.setStatus(taskId, 'reviewing', null, team.reviewer!.name);
      const diff = await G.unifiedDiff(worktree, t.baseSha!, t.candidateSha!);
      const res = await this.callWorker(t, 'reviewer', team.reviewer!, worktree, false, P.reviewPrompt(team.reviewer!, t, this.store.getCriteria(taskId), diff), 'review', signal);
      const findings = (((res.structured as any)?.findings ?? []) as any[]).filter((f) => f && f.body);
      this.store.addArtifact(taskId, 'review', 'Review', null, t.candidateSha, { summary: res.summary, findings, simulated: res.simulated });
      this.store.addEvent(taskId, 'review', res.summary, { findings: findings.length });
      const blocking = findings.filter((f) => f.severity === 'blocking');
      if (blocking.length && t.repairRounds < t.maxRepairRounds) {
        await this.repair(t, worktree, config, [], blocking.map((f) => `${f.file}:${f.line} — ${f.body}`), signal);
        return this.pipeline(taskId, signal);
      }
    }
    this.checkpoint(taskId, signal);

    // ---------------------------------------------------------------- 7. deliver & 8. report
    await this.deliver(this.store.getTask(taskId)!, project, worktree, config, art);
  }

  /** Apply worker output (fixture files or live edits already on disk), enforce protected paths, commit. */
  private async landChanges(t: Task, worktree: string, res: AdapterResult, config: RepoConfig, message: string, worker?: Worker): Promise<string | null> {
    if (res.files) for (const f of res.files) G.writeWorkerFile(worktree, f.path, f.content, config.protectedPaths);
    if (worker) {
      const restored = await this.enforceNoDelete(worktree, worker);
      if (restored.length) this.store.addEvent(t.id, 'policy', `${worker.name} has no delete permission; restored ${restored.join(', ')}`);
    }
    // Revert any edit to protected paths made by a live CLI, and say so.
    const changed = (await G.git(worktree, ['status', '--porcelain', '-z'])).stdout.split('\0').filter(Boolean).map((l) => l.slice(3));
    const violations = changed.filter((f) => config.protectedPaths.some((p) => f === p || f.startsWith(p.replace(/\/?$/, '/'))));
    if (violations.length) {
      await G.git(worktree, ['checkout', '--', ...violations], { allowFail: true });
      await G.git(worktree, ['clean', '-fdq', '--', ...violations], { allowFail: true });
      this.store.addEvent(t.id, 'policy', `Reverted edits to protected paths: ${violations.join(', ')}`);
    }
    const prev = t.candidateSha ?? t.baseSha!;
    const sha = await G.commitAll(worktree, message);
    if (!sha) return null;
    const files = await G.diffSummary(worktree, prev, sha);
    this.store.updateTask(t.id, { candidateSha: sha });
    this.store.addArtifact(t.id, 'revision', `Revision ${sha.slice(0, 7)}`, null, sha, { parent: prev, files, summary: res.summary, simulated: res.simulated });
    this.store.addEvent(t.id, 'revision', `New candidate ${sha.slice(0, 7)}: ${files.map((f) => `${f.path} (+${f.additions} −${f.deletions})`).join(', ')}`, { sha, parent: prev });
    if (t.candidateSha) {
      this.store.invalidateCriteria(t.id, `Candidate changed from ${t.candidateSha.slice(0, 7)} to ${sha.slice(0, 7)}`);
      this.carryReviewNotes(t.id, worktree, t.baseSha!, sha);
    }
    return sha;
  }

  private async verify(t: Task, worktree: string, config: RepoConfig, art: string, signal: AbortSignal) {
    const failures: { criterion: string; check: string; excerpt: string }[] = [];
    const rev = t.candidateSha!;
    if (!config.checks.length) {
      this.store.addEvent(t.id, 'checks', 'No repository-approved checks are declared; every criterion stays unverified.');
      return { failures, blocked: null as string | null };
    }
    const criteria = this.store.getCriteria(t.id);
    const results: { def: RepoConfig['checks'][number]; r: CheckRunResult; id: string }[] = [];
    for (const def of config.checks) {
      if (signal.aborted) throw new Canceled();
      this.store.addEvent(t.id, 'check_started', `Running ${def.label} at ${rev.slice(0, 7)}`, { checkId: def.id, revision: rev });
      const r = await runCheck(def, {
        worktree, revision: rev, config, artifactsDir: art, scratchDir: this.dir('scratch', t.id), signal,
        onLog: (_id, chunk) => this.opts.onLog?.(t.id, chunk),
      });
      const id = this.store.saveCheckRun(t.id, r);
      results.push({ def, r, id });
      for (const step of r.steps ?? []) {
        if (step.screenshot) {
          this.store.addArtifact(t.id, 'screenshot', `${step.status === 'failed' ? 'Failure · ' : ''}${step.description}`, step.screenshot, rev, {
            criteria: step.criteria, flow: step.flow, status: step.status, checkRunId: id,
          });
        }
      }
      this.store.addEvent(t.id, 'check', `${def.label}: ${r.status}${r.blockedReason ? ` — ${r.blockedReason}` : ''} (${(r.durationMs / 1000).toFixed(1)}s)`, {
        checkId: def.id, status: r.status, revision: rev, runId: id,
      });
      if (r.status === 'blocked' && def.required) return { failures, blocked: r.blockedReason ?? `${def.label} could not run.` };
    }
    // Map check outcomes onto criteria. Browser flows map step-by-step; command checks map as a whole.
    for (const c of criteria) {
      if (c.result === 'accepted_manually') continue;
      let result: Criterion['result'] | null = null;
      let evidence: string | null = null;
      for (const { def, r, id } of results) {
        const mapped = r.steps ? r.steps.filter((s) => s.criteria.includes(c.id)) : (def.criteria ?? []).includes(c.id) ? [null] : [];
        if (!mapped.length) continue;
        const failed = r.status === 'failed' && (r.steps ? mapped.some((s) => s?.status === 'failed') : true);
        const skipped = r.steps ? mapped.some((s) => s?.status === 'skipped') : false;
        if (failed) {
          result = 'failed';
          evidence = id;
          const step = r.steps?.find((s) => s.criteria.includes(c.id) && s.status === 'failed');
          failures.push({ criterion: `${c.id}: ${c.behavior}`, check: def.label, excerpt: step ? `${step.description}\n${step.error ?? ''}` : r.logExcerpt });
          break;
        }
        if (skipped || r.status === 'blocked') {
          result ??= 'unverified';
          continue;
        }
        if (r.status === 'passed' || (r.steps && mapped.every((s) => s?.status === 'passed'))) {
          if (result !== 'unverified') result = 'passed';
          evidence ??= id;
        }
      }
      if (result) this.store.setCriterionResult(t.id, c.id, result, evidence, rev);
    }
    const s = summarizeRecord(this.store.getCriteria(t.id));
    this.store.addEvent(t.id, 'acceptance', `${s.passed + s.manual} of ${s.n} criteria verified at ${rev.slice(0, 7)}${s.failed ? ` · ${s.failed} failed` : ''}`, { ...s, revision: rev });
    return { failures, blocked: null as string | null };
  }

  private async repair(t: Task, worktree: string, config: RepoConfig, failures: { criterion: string; check: string; excerpt: string }[], notes: string[], signal: AbortSignal, ownerRequested = false) {
    const team = this.workersFor(t);
    const round = ownerRequested ? t.repairRounds : t.repairRounds + 1;
    if (!ownerRequested) this.store.updateTask(t.id, { repairRounds: round });
    this.setStatus(t.id, 'repairing', null, team.developer!.name);
    this.store.addEvent(t.id, 'repair', ownerRequested ? 'Sending review notes to the developer' : `Automatic repair ${round} of ${t.maxRepairRounds}: ${failures.map((f) => f.criterion.split(':')[0]).join(', ') || 'review findings'}`);
    const res = await this.callWorker(t, 'developer', team.developer!, worktree, true, P.repairPrompt(team.developer!, t, failures, t.candidateSha!, notes),
      ownerRequested ? `repair:${99}` : `repair:${round - 1}`, signal);
    const sha = await this.landChanges(this.store.getTask(t.id)!, worktree, res, config, `${(res.structured as any)?.commit ?? 'Repair'}\n\nSpecwing task ${t.id}`, team.developer!);
    if (!sha) this.store.addEvent(t.id, 'repair', 'The repair produced no change.');
  }

  private carryReviewNotes(taskId: string, worktree: string, base: string, sha: string) {
    void (async () => {
      const diff = await G.unifiedDiff(worktree, base, sha);
      for (const n of this.store.listReviewNotes(taskId)) {
        if (n.status === 'resolved') continue;
        const fileSection = diff.split(/^diff --git /m).find((s) => s.startsWith(`a/${n.file} `));
        const hits = fileSection ? fileSection.split('\n').filter((l) => l.slice(1).trim() === n.lineText.trim()).length : 0;
        this.store.setReviewNoteStatus(n.id, hits === 1 ? n.status : 'unanchored', hits === 1 ? sha : undefined);
      }
    })();
  }

  private async callWorker(t: Task, role: RoleId, worker: Worker, cwd: string, writable: boolean, prompt: string, scenarioStep: string, signal: AbortSignal): Promise<AdapterResult> {
    const conn = this.store.getConnection(worker.connectionId);
    if (!conn) throw new Error(`${worker.name} has no provider connection.`);
    const adapter = this.adapter(conn.kind);
    const logDir = this.dir('artifacts', t.id, 'attempts');
    mkdirSync(logDir, { recursive: true });
    const logPath = path.join(logDir, `${Date.now().toString(36)}-${role}.log`);
    const attemptId = this.store.startAttempt({
      taskId: t.id, step: scenarioStep, workerId: worker.id, workerName: worker.name, workerVersion: worker.version, role,
      provider: conn.kind, model: worker.model, modelCertain: false, simulated: conn.kind === 'fixture', logPath,
    });
    this.store.addEvent(t.id, 'attempt', `${worker.name} (${ROLE_BY_ID[role]?.label ?? role}) started on ${conn.label}${conn.kind === 'fixture' ? ' · simulated output' : ''}`, { attemptId, role, provider: conn.kind, workerId: worker.id });
    const taskExtras = this.store.getSetting<Record<string, AgentLoadout>>('task_extras', {})[t.id] ?? { skills: [], mcp: [] };
    const extras = this.prepareExtras(worker, taskExtras.skills, taskExtras.mcp, writable ? cwd : null, attemptId, conn.kind);
    if (extras.skills.length || extras.mcp.length) {
      this.store.addEvent(t.id, 'extras', [extras.skills.length ? `Skills: ${extras.skills.map((s) => s.name).join(', ')}` : '', extras.mcp.length ? `MCP: ${extras.mcp.map((m) => m.label).join(', ')}` : ''].filter(Boolean).join(' · '), { attemptId });
    }
    const LOG_CAP = 5_000_000;
    let logged = 0;
    let res: AdapterResult;
    try {
      res = await adapter.run({
        task: t, role, worker, connection: conn, worktree: cwd, writable, prompt: prompt + extras.promptSuffix, scenarioStep, signal,
        extras: { skills: extras.skills, mcp: extras.mcp, mcpConfigPath: extras.mcpConfigPath, deniedTools: extras.deniedTools },
        onProviderCallStarted: () => this.store.markProviderCallStarted(attemptId),
        onEvent: (e) => {
          const text = redact(e.text);
          if (logged < LOG_CAP) {
            appendFileSync(logPath, text.endsWith('\n') ? text : text + '\n');
            logged += text.length;
          }
          this.opts.onLog?.(t.id, text.endsWith('\n') ? text : text + '\n', { workerId: worker.id });
          if (e.kind === 'progress' && conn.kind === 'fixture') this.store.addEvent(t.id, 'progress', text, { attemptId, simulated: true });
        },
      });
    } finally {
      extras.cleanup(); // injected skill folders never reach a commit
    }
    if (res.raw) appendFileSync(logPath, clip(redact(res.raw), 200_000));
    this.store.db.prepare('UPDATE attempts SET model = ?, model_certain = ? WHERE id = ?').run(res.model, res.modelCertain ? 1 : 0, attemptId);
    this.store.endAttempt(attemptId, res.status, redact(res.summary), null, res.usage);
    if (res.status === 'canceled') throw new Canceled();
    if (res.status !== 'ok') {
      const why =
        res.status === 'rate_limited' ? `${conn.label} reported a rate or quota limit. Work is checkpointed; retry when the quota resets or switch this role to another connection.`
        : res.status === 'auth_required' ? `${conn.label} needs you to sign in with the vendor's own flow. Then retry.`
        : res.status === 'unsupported' ? res.summary
        : `${worker.name} failed: ${clip(res.summary, 300)}`;
      throw new BlockedError(why);
    }
    this.store.addEvent(t.id, 'attempt_done', `${worker.name}: ${clip(res.summary, 500)}`, { attemptId, simulated: res.simulated, usage: res.usage });
    return res;
  }


  // ======================================================================= skills, MCP, loadouts

  mcpServers(): McpServer[] {
    const saved = this.store.getSetting<McpServer[] | null>('mcp_servers', null);
    if (!saved) return defaultMcpServers();
    const defaults = defaultMcpServers();
    const missing = defaults.filter((d) => !saved.some((s) => s.id === d.id || s.preset === d.preset));
    const rank = (m: McpServer) => {
      const i = defaults.findIndex((d) => d.preset === m.preset);
      return i < 0 ? defaults.length : i;
    };
    return [...saved, ...missing].sort((a, b) => rank(a) - rank(b)); // presets in catalog order, then custom servers
  }

  saveMcpServer(input: Partial<McpServer>): McpServer[] {
    const s = normalizeMcp(input);
    const list = this.mcpServers().filter((x) => x.id !== s.id);
    list.push(s);
    this.store.setSetting('mcp_servers', list);
    return this.mcpServers();
  }

  /** Custom servers are deleted; presets are only switched off so they stay one click away. */
  removeMcpServer(id: string): McpServer[] {
    const list = this.mcpServers().flatMap((x) => (x.id !== id ? [x] : x.preset ? [{ ...x, enabled: false }] : []));
    this.store.setSetting('mcp_servers', list);
    return this.mcpServers();
  }

  loadouts(): Record<string, AgentLoadout> {
    return this.store.getSetting<Record<string, AgentLoadout>>('agent_loadouts', {});
  }

  loadout(workerId: string): AgentLoadout {
    return this.loadouts()[workerId] ?? { skills: [], mcp: [] };
  }

  setLoadout(workerId: string, l: AgentLoadout) {
    const all = this.loadouts();
    all[workerId] = { skills: [...new Set(l.skills.map(String))].slice(0, 40), mcp: [...new Set(l.mcp.map(String))].slice(0, 20) };
    this.store.setSetting('agent_loadouts', all);
    return all[workerId];
  }

  /** Skills + MCP for one run: the agent's loadout plus whatever the task or job asked for. */
  private prepareExtras(worker: Worker, extraSkills: string[], extraMcp: string[], injectInto: string | null, runId: string, kind: ProviderConnection['kind']) {
    const lo = this.loadout(worker.id);
    const skills = this.skills.resolve([...lo.skills, ...extraSkills]);
    const wanted = new Set([...lo.mcp, ...extraMcp]);
    const perms = this.permissionFlags(worker);
    // Gemini CLI reads MCP servers from its own settings.json, so Specwing cannot hand them over per run yet.
    const mcp = perms.mcp && kind !== 'gemini' ? this.mcpServers().filter((s) => s.enabled && wanted.has(s.id)) : [];
    let mcpConfigPath: string | null = null;
    if (mcp.length && kind === 'claude') {
      mkdirSync(this.dir('mcp'), { recursive: true });
      mcpConfigPath = this.dir('mcp', `${runId}.json`);
      writeFileSync(mcpConfigPath, JSON.stringify(claudeMcpConfig(mcp), null, 2));
    }
    const created = injectInto && kind !== 'fixture' && skills.length ? this.skills.inject(injectInto, skills) : [];
    const suffix = kind === 'fixture' ? '' : [skillsPromptBlock(skills, created.length > 0), mcpPromptBlock(mcp), perms.note].filter(Boolean).join('\n\n');
    return {
      skills, mcp, mcpConfigPath, skippedMcp: [...wanted].filter((id) => !mcp.some((m) => m.id === id)), deniedTools: perms.deniedTools,
      promptSuffix: suffix ? `\n\n${suffix}` : '',
      cleanup: () => {
        if (injectInto) this.skills.cleanup(created, injectInto);
        if (mcpConfigPath) rmSync(mcpConfigPath, { force: true });
      },
    };
  }

  // ======================================================================= direct agent jobs

  async startJob(input: {
    workerId: string; projectId: string; prompt: string; title?: string | null; skills?: string[]; mcp?: string[]; mode?: 'worktree' | 'readonly'; quickAction?: string | null;
  }): Promise<AgentJob> {
    const worker = this.store.listWorkers(true).find((w) => w.id === input.workerId);
    if (!worker || worker.archived) throw new Error('Choose an active agent.');
    if (!worker.active) throw new Error(`${worker.name} is paused. Resume it on the Agents page first.`);
    const project = this.store.getProject(input.projectId);
    if (!project) throw new Error('Choose a repository.');
    const prompt = String(input.prompt ?? '').trim();
    if (!prompt) throw new Error('Describe the job for the agent.');
    const busy = this.store.listJobs(200).find((j) => j.workerId === worker.id && j.status === 'running');
    if (busy) throw new Error(`${worker.name} is already working on "${busy.title}". Pick another agent or wait for it to finish.`);
    const conn = this.store.getConnection(worker.connectionId);
    if (!conn) throw new Error(`${worker.name} has no provider connection.`);
    const mode = input.mode === 'readonly' || !worker.operations.includes('write') ? 'readonly' : 'worktree';
    const id = newId('job');
    const job: AgentJob = {
      id, workerId: worker.id, workerName: worker.name, projectId: project.id, title: (input.title?.trim() || deriveTitle(prompt)).slice(0, 100), prompt,
      quickAction: input.quickAction ?? null, mode, skills: (input.skills ?? []).slice(0, 20), mcp: (input.mcp ?? []).slice(0, 20), status: 'running',
      cwd: null, branch: null, baseSha: null, headSha: null, filesChanged: 0, summary: null, simulated: conn.kind === 'fixture', logPath: null, createdAt: nowIso(), endedAt: null,
      usage: null, model: worker.model,
    };
    this.store.insertJob(job);
    const abort = new AbortController();
    this.jobs.set(id, abort);
    this.opts.onJob?.(job);
    void this.runJob(id, abort.signal).finally(() => this.jobs.delete(id));
    return job;
  }

  cancelJob(id: string) {
    this.jobs.get(id)?.abort();
  }

  private async runJob(id: string, signal: AbortSignal) {
    let job = this.store.getJob(id)!;
    const update = (p: Partial<AgentJob>) => {
      job = this.store.updateJob(id, p);
      this.opts.onJob?.(job);
    };
    const logDir = this.dir('artifacts', 'jobs', id);
    mkdirSync(logDir, { recursive: true });
    const logPath = path.join(logDir, 'run.log');
    update({ logPath });
    const log = (text: string) => {
      const t = redact(text);
      const line = t.endsWith('\n') ? t : `${t}\n`;
      appendFileSync(logPath, line);
      this.opts.onLog?.(id, line, { workerId: job.workerId, jobId: id });
    };
    let extras: ReturnType<Coordinator['prepareExtras']> | null = null;
    try {
      const worker = this.store.listWorkers(true).find((w) => w.id === job.workerId)!;
      const conn = this.store.getConnection(worker.connectionId)!;
      const project = this.store.getProject(job.projectId)!;
      const baseSha = await G.resolveSha(project.root, project.baseBranch).catch(() => G.resolveSha(project.root, 'HEAD'));
      let cwd = project.root;
      if (job.mode === 'worktree') {
        const branch = `specwing/job-${slugify(job.title, 28)}-${id.slice(-6)}`;
        cwd = this.dir('worktrees', project.id.slice(-8), id);
        await G.createWorktree(project.root, cwd, branch, baseSha);
        update({ cwd, branch, baseSha });
        log(`● worktree ${branch} from ${project.baseBranch} @ ${baseSha.slice(0, 7)}`);
      } else {
        update({ cwd, baseSha });
        log(`● read-only in ${project.name}`);
      }
      extras = this.prepareExtras(worker, job.skills, job.mcp, job.mode === 'worktree' ? cwd : null, id, conn.kind);
      const missing = job.skills.filter((s) => !extras!.skills.some((x) => x.id === s));
      if (extras.skills.length) log(`● skills: ${extras.skills.map((s) => s.name).join(', ')}`);
      if (missing.length) log(`! not installed, skipped: ${missing.join(', ')}`);
      if (extras.mcp.length) log(`● mcp: ${extras.mcp.map((m) => m.label).join(', ')}`);
      if (extras.skippedMcp.length) log(`! MCP servers not enabled${this.permissionFlags(worker).mcp ? '' : ' (no MCP permission)'}, skipped: ${extras.skippedMcp.join(', ')}`);
      if (extras.deniedTools.length) log(`● permissions: blocked ${extras.deniedTools.join(', ')}`);
      log(`● ${worker.name} started on ${conn.label}${conn.kind === 'fixture' ? ' · simulated output' : ''}`);
      let res: { status: AdapterResult['status']; summary: string };
      if (conn.kind === 'fixture') {
        res = await this.simulateJob(job, log, signal);
      } else {
        const t: Task = {
          id, projectId: project.id, title: job.title, brief: job.prompt, issueUrl: null, target: 'local_patch', status: 'implementing', baseSha, branch: job.branch,
          worktree: cwd, candidateSha: null, repairRounds: 0, maxRepairRounds: 0, nextAction: null, currentOwner: worker.name, policyVersion: null,
          createdAt: job.createdAt, updatedAt: nowIso(),
        };
        res = await this.adapter(conn.kind).run({
          task: t, role: worker.role, worker, connection: conn, worktree: cwd, writable: job.mode === 'worktree', signal,
          prompt: P.jobPrompt(worker, job, P.rulesBlock(this.store.activeRules(project.id))) + this.contextBlock(worker.id) + extras.promptSuffix,
          extras: { skills: extras.skills, mcp: extras.mcp, mcpConfigPath: extras.mcpConfigPath, deniedTools: extras.deniedTools },
          onProviderCallStarted: () => undefined,
          onEvent: (e) => log(e.text),
        });
        const r = res as AdapterResult;
        update({ usage: r.usage ?? null, model: r.model ?? worker.model });
      }
      extras.cleanup();
      extras = null;
      if (res.status === 'canceled' || signal.aborted) {
        update({ status: 'canceled', summary: 'Canceled by the owner.', endedAt: nowIso() });
        log('■ canceled');
        return;
      }
      if (res.status !== 'ok') {
        update({ status: 'failed', summary: clip(redact(res.summary), 2000), endedAt: nowIso() });
        log(`✗ ${clip(res.summary, 400)}`);
        return;
      }
      let headSha: string | null = null;
      let files = 0;
      if (job.mode === 'worktree') {
        const restored = await this.enforceNoDelete(cwd, worker);
        if (restored.length) log(`! ${worker.name} has no delete permission; restored ${restored.join(', ')}`);
        headSha = await G.commitAll(cwd, `${job.title}\n\nSpecwing agent job ${id} by ${worker.name}`);
        if (headSha) files = (await G.diffSummary(cwd, baseSha, headSha)).length;
        log(headSha ? `✓ committed ${headSha.slice(0, 7)} · ${files} file(s) changed on ${job.branch}` : '✓ finished without file changes');
      }
      update({ status: 'done', summary: clip(redact(res.summary), 4000), headSha, filesChanged: files, endedAt: nowIso() });
      this.opts.notify?.({ taskId: id, title: `${worker.name} finished · ${job.title}`, body: files ? `${files} file(s) changed on ${job.branch}` : 'Job finished.' });
    } catch (e) {
      const msg = (e as Error).message || String(e);
      update({ status: signal.aborted ? 'canceled' : 'failed', summary: clip(redact(msg), 1000), endedAt: nowIso() });
      log(`✗ ${clip(redact(msg), 400)}`);
    } finally {
      extras?.cleanup();
    }
  }

  /** The bundled fixture cannot do real work; it walks through the motions so the Studio and terminals can be tried offline. */
  private async simulateJob(job: AgentJob, log: (t: string) => void, signal: AbortSignal): Promise<{ status: AdapterResult['status']; summary: string }> {
    const lines = [
      `[simulated] Reading the job: ${job.title}`,
      `[simulated] Looking through the repository structure`,
      ...job.skills.map((s) => `[simulated] Reading skill ${s}/SKILL.md`),
      ...job.mcp.map((m) => `[simulated] ▸ mcp__${m} ready`),
      job.mode === 'worktree' ? '[simulated] Drafting changes (nothing is written by the demo fixture)' : '[simulated] Collecting findings',
      '[simulated] Writing the summary',
    ];
    for (const l of lines) {
      if (signal.aborted) return { status: 'canceled', summary: 'Canceled' };
      log(l);
      await sleep(Number(process.env.SPECWING_JOB_PACE ?? 900));
    }
    return {
      status: 'ok',
      summary: `Simulated run. The demo fixture cannot do "${job.title}" for real. Connect Claude Code or Codex on the Agents page and give this agent that connection to run the job.`,
    };
  }


  // ======================================================================= the office: manager, workspace, memory

  /** Every office has a manager. Created once; the owner can rename it or change its connection. */
  ensureManager(): Worker {
    const existing = this.store.listWorkers(true).find((w) => w.role === 'manager' && !w.archived);
    if (existing) return existing;
    const def = ROLE_BY_ID.manager;
    return this.store.saveWorker({
      id: 'wrk_manager', name: 'Wing', role: 'manager', instructions: def.instructions, connectionId: this.defaultConnection() ?? 'conn_fixture',
      model: null, active: true, archived: false, operations: [...def.operations], projectScope: null, version: 1,
    });
  }

  workspaceProfile(): WorkspaceProfile {
    return { ...EMPTY_WORKSPACE, ...this.store.getSetting<Partial<WorkspaceProfile>>('workspace_profile', {}) };
  }

  setWorkspaceProfile(p: Partial<WorkspaceProfile>): WorkspaceProfile {
    const kinds: WorkspaceKind[] = OFFICE_PACKS.map((p) => p.kind);
    const prev = this.workspaceProfile();
    const next: WorkspaceProfile = {
      name: String(p.name ?? prev.name).slice(0, 80),
      kind: kinds.includes(p.kind as WorkspaceKind) ? (p.kind as WorkspaceKind) : prev.kind,
      owner: String(p.owner ?? prev.owner).slice(0, 60),
      about: String(p.about ?? prev.about).slice(0, 600),
      setupDone: p.setupDone === undefined ? prev.setupDone : Boolean(p.setupDone),
    };
    this.store.setSetting('workspace_profile', next);
    return next;
  }

  /** A new, empty workspace folder (a Git repository) for owners who do not have one yet. */
  async createWorkspace(name: string): Promise<Project> {
    const label = String(name ?? '').trim().slice(0, 80) || 'My workspace';
    let root = this.dir('workspaces', slugify(label, 40) || 'workspace');
    for (let i = 2; existsSync(root); i++) root = this.dir('workspaces', `${slugify(label, 36) || 'workspace'}-${i}`);
    mkdirSync(root, { recursive: true });
    writeFileSync(path.join(root, 'README.md'), `# ${label}\n\nWork made by the ${label} team in Specwing. Each member works on its own branch; finished work lands here.\n`);
    await G.git(root, ['init', '-q', '-b', 'main']);
    await G.git(root, ['add', '-A']);
    await G.git(root, ['commit', '-q', '-m', 'Start workspace'], {
      env: { GIT_AUTHOR_NAME: 'Specwing', GIT_AUTHOR_EMAIL: 'workspace@specwing.local', GIT_COMMITTER_NAME: 'Specwing', GIT_COMMITTER_EMAIL: 'workspace@specwing.local' },
    });
    return this.store.upsertProject({ name: label, root, baseBranch: 'main', remoteUrl: null, isSample: false, teamPreset: null });
  }

  catalog(): StudioCatalog {
    return { ...EMPTY_CATALOG, ...this.store.getSetting<Partial<StudioCatalog>>('studio_catalog', {}) };
  }

  /** Save the owner's departments, roles and use cases. Unknown fields are dropped; text is clipped. */
  setCatalog(input: Partial<StudioCatalog>): StudioCatalog {
    const t = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n) : undefined);
    const id = (v: unknown) => (typeof v === 'string' && /^[a-z][a-z0-9_]{1,29}$/.test(v) ? v : null);
    const list = (v: unknown, n: number, each: number) => (Array.isArray(v) ? v.slice(0, n).map((x) => String(x).slice(0, each)).filter(Boolean) : undefined);
    const color = (v: unknown) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : undefined);
    const departments = (Array.isArray(input.departments) ? input.departments : []).slice(0, 30).flatMap((d) => {
      const i = id(d?.id);
      return i ? [{ id: i, label: t(d.label, 40), blurb: t(d.blurb, 160), color: color(d.color), hidden: d.hidden === true ? true : undefined }] : [];
    });
    const roles = (Array.isArray(input.roles) ? input.roles : []).slice(0, 80).flatMap((r) => {
      const i = id(r?.id);
      if (!i) return [];
      return [{
        id: i, label: t(r.label, 60), title: t(r.title, 40), department: id(r.department) ?? undefined, color: color(r.color), blurb: t(r.blurb, 200),
        instructions: t(r.instructions, 8000), operations: list(r.operations, 12, 20), skills: list(r.skills, 20, 60), mcp: list(r.mcp, 20, 60),
        names: list(r.names, 10, 40), keywords: list(r.keywords, 40, 40), hidden: r.hidden === true ? true : undefined,
      }];
    });
    const packs = (Array.isArray(input.packs) ? input.packs : []).slice(0, 30).flatMap((p) => {
      const k = id(p?.kind);
      return k ? [{ kind: k, label: t(p.label, 60), blurb: t(p.blurb, 200), icon: t(p.icon, 20), roles: list(p.roles, 20, 30) }] : [];
    });
    const next: StudioCatalog = { departments, roles, packs };
    this.store.setSetting('studio_catalog', next);
    applyCatalog(next);
    return next;
  }

  memory(): Record<string, string[]> {
    return this.store.getSetting<Record<string, string[]>>('agent_memory', {});
  }

  setMemory(workerId: string, notes: string[]): string[] {
    const all = this.memory();
    const clean = notes.map((n) => String(n).trim().slice(0, 300)).filter(Boolean).slice(0, 40);
    if (clean.length) all[workerId] = clean;
    else delete all[workerId];
    this.store.setSetting('agent_memory', all);
    return clean;
  }

  /** Workspace context and the member's own notes, appended to every job prompt. */
  private contextBlock(workerId: string): string {
    const ws = this.workspaceProfile();
    const notes = this.memory()[workerId] ?? [];
    const parts: string[] = [];
    if (ws.name || ws.about) parts.push(`You work for ${ws.name || 'this workspace'}${ws.about ? `: ${ws.about}` : '.'}`);
    if (notes.length) parts.push(`Notes you keep (your memory):\n${notes.map((n) => `- ${n}`).join('\n')}`);
    return parts.length ? `\n\n${parts.join('\n\n')}` : '';
  }

  private thread(): OfficeMessage[] {
    return this.store.getSetting<OfficeMessage[]>('office_thread', []);
  }

  private saveThread(t: OfficeMessage[]) {
    this.store.setSetting('office_thread', t.slice(-300));
  }

  private patchMessage(id: string, patch: Partial<OfficeMessage>) {
    this.saveThread(this.thread().map((m) => (m.id === id ? { ...m, ...patch } : m)));
  }

  officeState(): OfficeState {
    const manager = this.store.listWorkers(true).find((w) => w.role === 'manager' && !w.archived) ?? null;
    return {
      managerId: manager?.id ?? null,
      workspace: this.workspaceProfile(),
      thread: this.thread().slice(-120),
      memory: this.memory(),
      reviewed: this.store.getSetting<string[]>('office_reviewed', []),
      catalog: this.catalog(),
    };
  }

  markReviewed(jobIds: string[]) {
    const prev = this.store.getSetting<string[]>('office_reviewed', []);
    this.store.setSetting('office_reviewed', [...new Set([...prev, ...jobIds.map(String)])].slice(-500));
  }

  clearThread() {
    this.saveThread([]);
  }

  /** The owner says something to the manager. Returns at once; the reply arrives in the thread. */
  officeSend(input: { text: string; projectId?: string | null }): OfficeMessage[] {
    const text = String(input.text ?? '').trim().slice(0, 8000);
    if (!text) throw new Error('Say something to your manager.');
    const manager = this.ensureManager();
    const project = (input.projectId && this.store.getProject(input.projectId)) || this.store.listProjects()[0] || null;
    const owner: OfficeMessage = { id: newId('msg'), at: nowIso(), from: 'owner', text, projectId: project?.id ?? null, pending: false, handoffs: [], ask: null, simulated: false };
    const reply: OfficeMessage = { id: newId('msg'), at: nowIso(), from: 'manager', text: '', projectId: project?.id ?? null, pending: true, handoffs: [], ask: null, simulated: false };
    const history = this.thread();
    this.saveThread([...history, owner, reply]);
    void this.routeOwnerMessage(manager, project, history, text, reply.id).catch((e) => {
      this.patchMessage(reply.id, { pending: false, text: `I could not route that: ${clip(redact((e as Error).message), 400)}` });
    });
    return this.thread();
  }

  /** The owner picks a choice the manager asked about. */
  officeAnswer(input: { messageId: string; answer: string }): OfficeMessage[] {
    const msg = this.thread().find((m) => m.id === input.messageId);
    if (!msg?.ask) throw new Error('That question is gone.');
    const answer = String(input.answer ?? '').trim().slice(0, 2000);
    if (!answer) throw new Error('Pick an answer.');
    this.patchMessage(msg.id, { ask: { ...msg.ask, answer } });
    return this.officeSend({ text: `${msg.ask.question} → ${answer}`, projectId: msg.projectId });
  }

  private async routeOwnerMessage(manager: Worker, project: Project | null, history: OfficeMessage[], text: string, replyId: string) {
    const team = this.store.listWorkers().filter((w) => w.active && !w.archived && w.role !== 'manager');
    const busy = new Set(this.store.listJobs(200).filter((j) => j.status === 'running').map((j) => j.workerId));
    for (const a of this.activity()) busy.add(a.workerId);
    const ws = this.workspaceProfile();
    const conn = this.store.getConnection(manager.connectionId);
    let plan: RoutePlan | null = null;
    let simulated = true;
    if (conn && conn.kind !== 'fixture' && project) {
      const res = await this.adapter(conn.kind).run({
        task: {
          id: replyId, projectId: project.id, title: 'Route the owner\'s request', brief: text, issueUrl: null, target: 'local_patch', status: 'planning', baseSha: null, branch: null,
          worktree: project.root, candidateSha: null, repairRounds: 0, maxRepairRounds: 0, nextAction: null, currentOwner: manager.name, policyVersion: null, createdAt: nowIso(), updatedAt: nowIso(),
        },
        role: 'project_manager', worker: manager, connection: conn, worktree: project.root, writable: false, signal: new AbortController().signal,
        prompt: managerPrompt({ manager, workspace: ws, team, busy, history, message: text, memory: this.memory()[manager.id] ?? [] }),
        extras: { skills: [], mcp: [], mcpConfigPath: null, deniedTools: [] },
        onProviderCallStarted: () => undefined,
        onEvent: (e) => this.opts.onLog?.(replyId, e.text.endsWith('\n') ? e.text : `${e.text}\n`, { workerId: manager.id }),
      });
      if (res.status === 'ok') {
        plan = parsePlan(res.summary, team) ?? { reply: clip(res.summary, 3000), assignments: [], ask: null };
        simulated = false;
      } else {
        plan = heuristicPlan(text, team, busy, ws.owner);
        plan.reply = `(${manager.name} could not reach ${conn.label}: ${clip(res.summary, 160)}) ${plan.reply}`;
      }
    } else {
      await sleep(Number(process.env.SPECWING_JOB_PACE ?? 600));
      plan = heuristicPlan(text, team, busy, ws.owner);
      if (!project && plan.assignments.length) {
        plan = { reply: 'Open or create a workspace folder first, so the team has somewhere to put the work.', assignments: [], ask: null };
      }
    }
    const handoffs: OfficeMessage['handoffs'] = [];
    for (const a of plan.assignments) {
      const w = team.find((x) => x.id === a.workerId)!;
      try {
        const job = await this.startJob({ workerId: w.id, projectId: project!.id, prompt: a.brief, title: a.title || null });
        handoffs.push({ workerId: w.id, workerName: w.name, title: job.title, jobId: job.id, error: null });
      } catch (e) {
        handoffs.push({ workerId: w.id, workerName: w.name, title: a.title || deriveTitle(a.brief), jobId: null, error: clip((e as Error).message, 200) });
      }
    }
    this.patchMessage(replyId, {
      pending: false, text: plan.reply, handoffs, simulated,
      ask: plan.ask ? { question: plan.ask.question, choices: plan.ask.choices, answer: null } : null,
    });
    this.opts.notify?.({ taskId: replyId, title: `${manager.name}`, body: clip(plan.reply, 120) });
  }

  // ======================================================================= permissions & profiles

  /** Translate an agent's permissions into enforcement: blocked CLI tools, MCP on/off, a note for providers without tool control. */
  permissionFlags(w: Worker) {
    const has = (op: string) => w.operations.includes(op);
    const deniedTools = [...(has('run_commands') ? [] : ['Bash']), ...(has('network') ? [] : ['WebFetch', 'WebSearch'])];
    const rules = [
      has('write') && !has('delete') ? 'Do not delete files; deletions are reverted.' : '',
      !has('run_commands') ? 'Do not run shell commands.' : '',
      !has('network') ? 'Do not access the web.' : '',
    ].filter(Boolean);
    return { deniedTools, mcp: has('mcp'), canDelete: has('delete'), note: rules.length ? `Permissions for this run: ${rules.join(' ')}` : '' };
  }

  /** Restore tracked files an agent deleted without the delete permission. Returns the restored paths. */
  async enforceNoDelete(worktree: string, w: Worker): Promise<string[]> {
    if (w.operations.includes('delete')) return [];
    // raw stdout: gitOut trims, which would eat the leading space of ' D path'
    const st = (await G.git(worktree, ['status', '--porcelain', '-z'])).stdout.split('\0').filter(Boolean);
    const deleted = st.filter((l) => l[0] === 'D' || l[1] === 'D').map((l) => l.slice(3));
    if (!deleted.length) return [];
    await G.git(worktree, ['checkout', 'HEAD', '--', ...deleted], { allowFail: true });
    return deleted;
  }

  profiles(): Record<string, AgentProfile> {
    return this.store.getSetting<Record<string, AgentProfile>>('agent_profiles', {});
  }

  setProfile(workerId: string, p: Partial<AgentProfile>) {
    const all = this.profiles();
    const prev = all[workerId] ?? { title: '', skin: 0, hair: 0, hairStyle: 0 };
    all[workerId] = {
      title: String(p.title ?? prev.title).slice(0, 40), skin: Math.max(0, Math.min(5, Number(p.skin ?? prev.skin) || 0)),
      hair: Math.max(0, Math.min(7, Number(p.hair ?? prev.hair) || 0)), hairStyle: Math.max(0, Math.min(3, Number(p.hairStyle ?? prev.hairStyle) || 0)),
    };
    this.store.setSetting('agent_profiles', all);
    return all[workerId];
  }

  // ======================================================================= repositories & job cleanup

  private busyProject(projectId: string) {
    return this.store.listTasks().some((t) => t.projectId === projectId && this.running.has(t.id))
      || this.store.listJobs(500).some((j) => j.projectId === projectId && j.status === 'running');
  }

  private async dropWorkspace(root: string, dir: string | null, branch: string | null, deleteBranch: boolean) {
    if (dir && path.resolve(dir).startsWith(path.resolve(this.opts.dataDir) + path.sep)) {
      await G.removeWorktree(root, dir).catch(() => undefined);
      rmTree(dir);
    }
    if (deleteBranch && branch?.startsWith('specwing/')) await G.git(root, ['branch', '-D', '--', branch], { allowFail: true }).catch(() => undefined);
  }

  /** Forget a repository. Optionally remove the worktrees and specwing/* branches Specwing created. The repository folder itself is never deleted (except the bundled sample, which Specwing owns). */
  async removeProject(projectId: string, opts: { cleanup?: boolean } = {}) {
    const p = this.store.getProject(projectId);
    if (!p) return { removed: false };
    if (this.busyProject(projectId)) throw new Error(`${p.name} has work running. Cancel it first, then remove the repository.`);
    if (opts.cleanup && existsSync(p.root)) {
      for (const t of this.store.listTasks().filter((x) => x.projectId === projectId)) await this.dropWorkspace(p.root, t.worktree, t.branch, true);
      for (const j of this.store.listJobs(5000).filter((x) => x.projectId === projectId)) await this.dropWorkspace(p.root, j.mode === 'worktree' ? j.cwd : null, j.branch, true);
    }
    const sampleOwned = p.isSample && path.resolve(p.root).startsWith(path.resolve(this.opts.dataDir) + path.sep);
    this.store.deleteProject(projectId);
    if (sampleOwned) rmTree(p.root);
    return { removed: true };
  }

  /** Remove a finished job: its worktree and (optionally) its branch. */
  async discardJob(id: string, opts: { deleteBranch?: boolean } = {}) {
    const j = this.store.getJob(id);
    if (!j) return;
    if (j.status === 'running') throw new Error('Cancel the job before discarding it.');
    const p = this.store.getProject(j.projectId);
    if (p && existsSync(p.root)) await this.dropWorkspace(p.root, j.mode === 'worktree' ? j.cwd : null, j.branch, opts.deleteBranch !== false);
    this.store.deleteJob(id);
  }

  async exportJobPatch(id: string): Promise<string> {
    const j = this.store.getJob(id);
    if (!j?.cwd || !j.baseSha || !j.headSha) throw new Error('This job has no committed changes to export.');
    return G.exportPatch(j.cwd, j.baseSha, j.headSha, this.dir('artifacts', 'jobs', id, `${slugify(j.title, 40)}.patch`));
  }

  // ======================================================================= dashboard

  dashboard() {
    type Usage = { inputTokens?: number; outputTokens?: number; cacheReadTokens?: number; costUsd?: number } | null;
    type Agg = { input: number; output: number; cache: number; cost: number; costRuns: number; runs: number; live: number; simulated: number; failed: number; ms: number };
    const blank = (): Agg => ({ input: 0, output: 0, cache: 0, cost: 0, costRuns: 0, runs: 0, live: 0, simulated: 0, failed: 0, ms: 0 });
    const workers = this.store.listWorkers(true);
    const conns = this.store.listConnections();
    const providerOf = (workerId: string | null) => conns.find((c) => c.id === workers.find((w) => w.id === workerId)?.connectionId)?.kind ?? 'unknown';
    const jobs = this.store.listJobs(5000);
    const runs = [
      ...this.store.allAttempts().map((a) => ({ kind: 'task' as const, workerId: a.workerId, provider: a.provider ?? 'unknown', model: a.model, usage: a.usage as Usage, simulated: a.simulated, startedAt: a.startedAt, endedAt: a.endedAt, failed: !['ok', 'running'].includes(a.status), projectId: a.projectId })),
      ...jobs.map((j) => ({ kind: 'job' as const, workerId: j.workerId, provider: j.simulated ? 'fixture' : providerOf(j.workerId), model: j.model, usage: j.usage as Usage, simulated: j.simulated, startedAt: j.createdAt, endedAt: j.endedAt, failed: j.status === 'failed', projectId: j.projectId })),
    ];
    const add = (a: Agg, r: (typeof runs)[number]) => {
      a.runs++;
      if (r.simulated) a.simulated++;
      else a.live++;
      if (r.failed) a.failed++;
      a.input += r.usage?.inputTokens ?? 0;
      a.output += r.usage?.outputTokens ?? 0;
      a.cache += r.usage?.cacheReadTokens ?? 0;
      if (typeof r.usage?.costUsd === 'number') {
        a.cost += r.usage.costUsd;
        a.costRuns++;
      }
      if (r.endedAt) a.ms += Math.max(0, Date.parse(r.endedAt) - Date.parse(r.startedAt));
    };
    const day = (iso: string) => {
      const d = new Date(iso);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    };
    const days: string[] = [];
    for (let i = 13; i >= 0; i--) days.push(day(new Date(Date.now() - i * 86_400_000).toISOString()));
    const totals = blank();
    const byAgent = new Map<string, Agg>();
    const byProvider = new Map<string, Agg>();
    const byModel = new Map<string, Agg>();
    const byDay = new Map<string, Agg>(days.map((d) => [d, blank()]));
    const byProject = new Map<string, Agg>();
    for (const r of runs) {
      add(totals, r);
      const k = r.workerId ?? 'unknown';
      add(byAgent.get(k) ?? byAgent.set(k, blank()).get(k)!, r);
      add(byProvider.get(r.provider) ?? byProvider.set(r.provider, blank()).get(r.provider)!, r);
      if (r.model) add(byModel.get(r.model) ?? byModel.set(r.model, blank()).get(r.model)!, r);
      const d = byDay.get(day(r.startedAt));
      if (d) add(d, r);
      if (r.projectId) add(byProject.get(r.projectId) ?? byProject.set(r.projectId, blank()).get(r.projectId)!, r);
    }
    const tasks = this.store.listTasks();
    const count = <T extends string>(xs: T[]) => xs.reduce<Record<string, number>>((m, x) => ((m[x] = (m[x] ?? 0) + 1), m), {});
    const delivered = tasks.filter((t) => t.status === 'delivered');
    const durations = delivered.map((t) => Date.parse(t.updatedAt) - Date.parse(t.createdAt)).sort((a, b) => a - b);
    const verified = delivered.filter((t) => summarizeRecord(this.store.getCriteria(t.id)).complete).length;
    return {
      generatedAt: nowIso(),
      totals,
      byAgent: [...byAgent].map(([workerId, a]) => ({ workerId, name: workers.find((w) => w.id === workerId)?.name ?? 'Removed agent', role: workers.find((w) => w.id === workerId)?.role ?? null, ...a })).sort((a, b) => b.input + b.output - (a.input + a.output) || b.runs - a.runs),
      byProvider: [...byProvider].map(([provider, a]) => ({ provider, ...a })),
      byModel: [...byModel].map(([model, a]) => ({ model, ...a })).sort((a, b) => b.input + b.output - (a.input + a.output)),
      byDay: days.map((d) => ({ day: d, ...byDay.get(d)! })),
      byProject: [...byProject].map(([projectId, a]) => ({ projectId, name: this.store.getProject(projectId)?.name ?? 'Removed', ...a })),
      tasks: { total: tasks.length, byStatus: count(tasks.map((t) => t.status)), delivered: delivered.length, verified, medianDeliveryMs: durations.length ? durations[Math.floor((durations.length - 1) / 2)]! : null,
        repairRounds: tasks.reduce((n, t) => n + t.repairRounds, 0) },
      jobs: { total: jobs.length, byStatus: count(jobs.map((j) => j.status)), filesChanged: jobs.reduce((n, j) => n + j.filesChanged, 0) },
      feed: [
        ...this.store.recentEvents(30).filter((e) => ['assigned', 'status', 'revision', 'review', 'decision', 'delivery', 'error', 'policy'].includes(e.kind)).map((e) => ({ at: e.at, kind: e.kind, text: e.message, ref: e.taskId, title: e.title, job: false })),
        ...jobs.slice(0, 20).map((j) => ({ at: j.endedAt ?? j.createdAt, kind: `job_${j.status}`, text: `${j.workerName} · ${j.status === 'running' ? 'started' : j.status}`, ref: j.id, title: j.title, job: true })),
      ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 24),
    };
  }

  // ======================================================================= activity & terminals

  activity(): AgentActivity[] {
    const out: AgentActivity[] = this.store.liveAttempts().map((a) => ({
      workerId: a.workerId, kind: 'task', refId: a.taskId, title: a.title, role: a.role, step: a.step, startedAt: a.startedAt,
    }));
    const roleOf = new Map(this.store.listWorkers(true).map((w) => [w.id, w.role as string]));
    for (const j of this.store.listJobs(200)) {
      if (j.status === 'running') out.push({ workerId: j.workerId, kind: 'job', refId: j.id, title: j.title, role: roleOf.get(j.workerId) ?? '', step: j.quickAction ?? 'job', startedAt: j.createdAt });
    }
    // Agents waiting on the owner stay at their desk with a question mark.
    for (const t of this.store.listTasks()) {
      if (t.status !== 'awaiting_decision' && t.status !== 'blocked') continue;
      const w = t.status === 'awaiting_decision' ? this.workersFor(t).analyst : this.workersFor(t).developer;
      if (w && !out.some((a) => a.workerId === w.id)) {
        out.push({ state: 'waiting', workerId: w.id, kind: 'task', refId: t.id, title: t.title, role: w.role, step: t.status === 'blocked' ? 'blocked' : 'question', startedAt: t.updatedAt });
      }
    }
    return out;
  }

  /** The folder a terminal opens in: a task worktree, a job worktree or a repository root. Only folders Specwing knows. */
  workspaceDir(scope: WorkspaceScope): string | null {
    let dir: string | null = null;
    if (scope.kind === 'task') {
      const t = this.store.getTask(scope.id);
      dir = t ? (t.worktree && existsSync(t.worktree) ? t.worktree : this.store.getProject(t.projectId)?.root ?? null) : null;
    } else if (scope.kind === 'job') {
      const j = this.store.getJob(scope.id);
      dir = j?.cwd ?? (j ? this.store.getProject(j.projectId)?.root ?? null : null);
    } else {
      dir = this.store.getProject(scope.id)?.root ?? null;
    }
    return dir && existsSync(dir) ? dir : null;
  }

  /**
   * Run one command typed by the owner in a terminal tab. Output streams back on the log channel.
   * `cwd` is relative to the workspace root; a bare `cd` changes it (staying inside the workspace).
   */
  async runShell(input: { termId: string; scope: WorkspaceScope; command: string; cwd?: string | null }): Promise<{ code: number | null; durationMs: number; cwd: string }> {
    const root = this.workspaceDir(input.scope);
    if (!root) throw new Error('That workspace folder no longer exists.');
    if (this.shells.has(input.termId)) throw new Error('A command is still running in this terminal. Stop it first.');
    const inside = (p: string) => p === path.resolve(root) || p.startsWith(path.resolve(root) + path.sep);
    let cwd = path.resolve(root, input.cwd || '.');
    if (!inside(cwd) || !existsSync(cwd)) cwd = path.resolve(root);
    const rel = () => path.relative(root, cwd).split(path.sep).join('/');
    const command = String(input.command).trim();
    const emit = (chunk: string) => this.opts.onLog?.(input.termId, chunk, { termId: input.termId });
    const label = () => `${path.basename(root)}${rel() ? '/' + rel() : ''}`;
    if (!command) return { code: 0, durationMs: 0, cwd: rel() };
    const cd = command.match(/^cd(?:\s+(.+))?$/i);
    if (cd) {
      const target = (cd[1] ?? '').trim().replace(/^["']|["']$/g, '');
      const next = target ? path.resolve(cwd, target) : path.resolve(root);
      emit(`\n${label()}> ${command}\n`);
      if (!inside(next)) emit('! cd stays inside this workspace. Use "Open in system terminal" to go elsewhere.\n');
      else if (!existsSync(next) || !statSync(next).isDirectory()) emit(`! No such folder: ${target}\n`);
      else cwd = next;
      return { code: 0, durationMs: 0, cwd: rel() };
    }
    const abort = new AbortController();
    this.shells.set(input.termId, abort);
    emit(`\n${label()}> ${command}\n`);
    const win = process.platform === 'win32';
    try {
      const r = await run(win ? [process.env.ComSpec ?? 'cmd.exe', '/d', '/s', '/c', `"${command}"`] : ['/bin/sh', '-c', command], {
        cwd, env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' }, signal: abort.signal, timeoutMs: 60 * 60_000, maxBytes: 200_000,
        windowsVerbatimArguments: win, onData: (_s, c) => emit(c),
      });
      emit(r.canceled ? '\n■ stopped\n' : r.timedOut ? '\n■ timed out\n' : `\n[exit ${r.code ?? '?'} · ${(r.durationMs / 1000).toFixed(1)}s]\n`);
      return { code: r.code, durationMs: r.durationMs, cwd: rel() };
    } finally {
      this.shells.delete(input.termId);
    }
  }

  stopShell(termId: string) {
    this.shells.get(termId)?.abort();
  }

  // ======================================================================= delivery

  marker(t: Task) {
    return `specwing-task:${t.id}`;
  }

  private async deliver(t: Task, project: Project, worktree: string, config: RepoConfig, art: string) {
    this.setStatus(t.id, 'delivering', null, 'Runner');
    const crit = this.store.getCriteria(t.id);
    const s = summarizeRecord(crit);
    const checks = this.store.listCheckRuns(t.id).filter((c) => c.revision === t.candidateSha);
    const requiredGreen = config.checks.filter((c) => c.required).every((d) => checks.some((c) => c.checkId === d.id && c.status === 'passed'));
    const ready = s.complete && requiredGreen;
    const name = `${slugify(t.title, 40)}-${t.candidateSha!.slice(0, 7)}`;

    // Always produce the patch: it is the offline deliverable and a fallback for every target.
    const patch = await deliverLocalPatch({ repoRoot: project.root, worktree, baseSha: t.baseSha!, headSha: t.candidateSha!, outDir: path.join(art, 'delivery'), scratch: this.dir('scratch', t.id), name });
    this.store.addArtifact(t.id, 'patch', `${name}.patch`, patch.file, t.candidateSha, { applies: patch.applies, detail: patch.detail });
    this.store.putReceipt({ taskId: t.id, kind: 'local_patch', effectKey: effectKey(t.id, 'patch', t.candidateSha!), status: 'done', url: null, revision: t.candidateSha, deployedRevision: null, detail: { file: patch.file, applies: patch.applies } });
    this.store.addEvent(t.id, 'delivery', `Patch exported${patch.applies ? ' and verified against a fresh clone at the base revision' : ' — it did NOT apply cleanly to a fresh clone'}`, { file: patch.file });

    let outcome = '';
    if (t.target === 'local_patch') {
      outcome = `Local patch ready (${ready ? 'all criteria verified' : 'partially verified'}). No remote pull request was created.`;
    } else if (t.target === 'pull_request') {
      const key = effectKey(t.id, 'pr');
      this.store.putReceipt({ taskId: t.id, kind: 'pull_request', effectKey: key, status: 'pending', url: this.store.getReceipt(key)?.url ?? null, revision: t.candidateSha, deployedRevision: null, detail: null });
      try {
        const res = await deliverPullRequest({
          worktree, remoteUrl: project.remoteUrl, branch: t.branch!, base: project.baseBranch, title: t.title,
          body: this.reportMarkdown(t.id, { includeHeader: false }), marker: this.marker(t), ready,
        });
        this.store.putReceipt({ taskId: t.id, kind: 'pull_request', effectKey: key, status: res.status === 'closed_externally' ? 'uncertain' : 'done', url: res.pr.url, revision: res.pr.headRefOid, deployedRevision: null, detail: { number: res.pr.number, state: res.pr.state, draft: res.pr.isDraft } });
        if (res.status === 'closed_externally') {
          this.setStatus(t.id, 'blocked', `The pull request ${res.pr.url} was closed outside Specwing. It was not reopened. Decide whether to reopen it or start a new run.`);
          return;
        }
        this.store.addEvent(t.id, 'delivery', `Pull request ${res.status}: ${res.pr.url}${ready ? ' · ready for review' : ' · draft (not every criterion is verified)'}`, { url: res.pr.url });
        outcome = ready ? `Pull request ready for review: ${res.pr.url}` : `Draft pull request with outstanding items: ${res.pr.url}`;
      } catch (e) {
        this.store.putReceipt({ taskId: t.id, kind: 'pull_request', effectKey: key, status: 'failed', url: null, revision: t.candidateSha, deployedRevision: null, detail: { error: (e as Error).message } });
        this.setStatus(t.id, 'blocked', `${(e as Error).message} The verified patch is available to download.`);
        return;
      }
    } else if (t.target === 'staging') {
      const required = config.staging?.requiredChecks ?? [];
      const missing = required.filter((id) => !checks.some((c) => c.checkId === id && c.status === 'passed'));
      if (missing.length) {
        this.setStatus(t.id, 'blocked', `Staging requires passing ${missing.join(', ')} at ${t.candidateSha!.slice(0, 7)}. The patch is available; staging was not triggered.`);
        return;
      }
      if (config.staging?.kind !== 'local') {
        this.setStatus(t.id, 'blocked', 'Remote staging workflows are not enabled in this beta build. Use "Local staging" or prepare a pull request.');
        return;
      }
      const key = effectKey(t.id, 'staging', t.candidateSha!);
      this.store.putReceipt({ taskId: t.id, kind: 'staging', effectKey: key, status: 'pending', url: null, revision: t.candidateSha, deployedRevision: null, detail: { environment: 'Local staging' } });
      const st = await deliverLocalStaging({ taskId: t.id, repoRoot: project.root, candidate: t.candidateSha!, config, stagingDir: this.dir('staging'), artifactsDir: art });
      for (const step of st.steps) if (step.screenshot) this.store.addArtifact(t.id, 'screenshot', `Local staging · ${step.description}`, step.screenshot, st.servedRevision, { criteria: step.criteria });
      this.store.putReceipt({ taskId: t.id, kind: 'staging', effectKey: key, status: st.ok ? 'done' : 'failed', url: st.url, revision: t.candidateSha, deployedRevision: st.servedRevision, detail: { environment: 'Local staging', detail: st.detail, steps: st.steps } });
      if (!st.ok) {
        this.setStatus(t.id, 'blocked', `Not delivered to staging: ${st.detail}`);
        return;
      }
      this.store.addEvent(t.id, 'delivery', `Delivered to Local staging: ${st.url} serves ${st.servedRevision!.slice(0, 7)}; smoke check passed`, { url: st.url });
      outcome = `Delivered to Local staging at ${st.url} (revision ${st.servedRevision!.slice(0, 7)}).`;
    }
    const report = this.reportMarkdown(t.id, { includeHeader: true });
    const reportPath = path.join(art, 'delivery', `${name}-report.md`);
    writeFileSync(reportPath, report);
    this.store.addArtifact(t.id, 'report', 'Delivery report', reportPath, t.candidateSha, null);
    this.setStatus(t.id, 'delivered', null, null);
    this.store.updateTask(t.id, { nextAction: ready ? null : 'Review the unverified or failed criteria before accepting.' });
    this.store.addEvent(t.id, 'report', outcome);
  }

  /** A factual report built from stored evidence only; works without any model. */
  reportMarkdown(taskId: string, opts: { includeHeader: boolean }): string {
    const t = this.store.getTask(taskId)!;
    const crit = this.store.getCriteria(taskId);
    const checks = this.store.listCheckRuns(taskId);
    const arts = this.store.listArtifacts(taskId);
    const receipts = this.store.listReceipts(taskId);
    const shots = arts.filter((a) => a.kind === 'screenshot');
    const revs = arts.filter((a) => a.kind === 'revision');
    const s = summarizeRecord(crit);
    const out: string[] = [];
    if (opts.includeHeader) out.push(`# ${t.title}`, '', `> ${t.brief.split('\n').join('\n> ')}`, '');
    out.push(`**Delivery target:** ${TARGET_LABEL[t.target]}${t.target === 'staging' ? ' (Local staging)' : ''}  `);
    out.push(`**Base:** \`${t.baseSha?.slice(0, 10)}\` · **Candidate:** \`${t.candidateSha?.slice(0, 10) ?? '—'}\` · **Branch:** \`${t.branch}\`  `);
    out.push(`**Status:** ${s.complete ? 'All acceptance criteria verified' : `${s.passed + s.manual} of ${s.n} criteria verified — needs attention`}`, '');
    out.push('## Acceptance record', '');
    out.push(acceptanceMarkdown(crit, (c) => {
      const refs: { label: string; url?: string | null }[] = [];
      const run = checks.find((r) => r.id === c.evidenceId);
      if (run) refs.push({ label: `${run.checkId} check @ ${run.revision.slice(0, 7)}` });
      for (const sh of shots.filter((a) => (a.data?.criteria ?? []).includes(c.id) && a.revision === c.checkedRevision)) refs.push({ label: `screenshot: ${path.basename(sh.path ?? '')}` });
      return refs;
    }, { candidate: t.candidateSha, hasScreenshot: (c) => shots.some((a) => (a.data?.criteria ?? []).includes(c.id) && a.revision === c.checkedRevision) }));
    out.push('', '## What changed', '');
    for (const r of revs) out.push(`- \`${r.revision?.slice(0, 7)}\` ${r.data?.summary ?? ''}${r.data?.simulated ? ' _(demo fixture output, simulated)_' : ''}`);
    out.push('', '## How it was verified', '');
    for (const c of checks) out.push(`- **${c.checkId}** at \`${c.revision.slice(0, 7)}\`: ${c.status}${c.blockedReason ? ` — ${c.blockedReason}` : ''} (${(c.durationMs / 1000).toFixed(1)}s)`);
    const open = crit.filter((c) => c.result !== 'passed' && c.result !== 'accepted_manually');
    out.push('', '## Outstanding', '');
    out.push(open.length ? open.map((c) => `- ${c.id} ${c.behavior} — ${c.result}${c.staleReason ? ` (${c.staleReason})` : ''}`).join('\n') : '- None');
    const links = receipts.filter((r) => r.url);
    if (links.length) out.push('', '## Links', '', ...links.map((r) => `- ${r.kind === 'staging' ? 'Local staging' : 'Pull request'}: ${r.url}${r.deployedRevision ? ` (serving \`${r.deployedRevision.slice(0, 7)}\`)` : ''}`));
    out.push('', `<sub>Generated by Specwing from stored evidence · task ${t.id}</sub>`);
    return out.join('\n');
  }

  // ======================================================================= owner actions

  async answerDecision(input: { decisionId: string; answer: string; saveAsRule: boolean }) {
    const d = this.store.getDecision(input.decisionId);
    if (!d) throw new Error('That decision no longer exists.');
    if (d.answer) return this.store.getTask(d.taskId)!;
    if (!input.answer.trim()) throw new Error('Choose or type an answer.');
    this.store.answerDecision(d.id, input.answer.trim(), input.saveAsRule);
    const t = this.store.getTask(d.taskId)!;
    this.store.addEvent(t.id, 'decision', `Owner decided: ${d.question} → ${input.answer.trim()}`, { decisionId: d.id });
    if (input.saveAsRule) {
      const topic = this.store.getSetting(`decision_topic:${d.id}`, d.question);
      const r = this.store.saveRule(t.projectId, topic, input.answer.trim(), 'Owner');
      this.store.addEvent(t.id, 'rule_saved', `Saved repository rule "${topic}" v${r.version}`, r);
    }
    const brief = `${t.brief}\n\nOwner decision — ${d.question}: ${input.answer.trim()}`;
    this.store.db.prepare('UPDATE tasks SET brief = ? WHERE id = ?').run(brief, t.id);
    this.store.updateTask(t.id, { status: 'queued', nextAction: null });
    this.schedule(t.id);
    return this.store.getTask(t.id)!;
  }

  cancelTask(taskId: string) {
    const r = this.running.get(taskId);
    if (r) r.abort.abort();
    else {
      const t = this.store.getTask(taskId);
      if (t && !TERMINAL.includes(t.status)) this.setStatus(taskId, 'canceled', null);
    }
  }

  pauseTask(taskId: string) {
    const r = this.running.get(taskId);
    if (r) {
      r.pauseRequested = true;
      this.store.addEvent(taskId, 'pause_requested', 'Pause requested; stopping after the current safe checkpoint.');
    }
  }

  retryTask(taskId: string) {
    const t = this.store.getTask(taskId);
    if (!t) throw new Error('Unknown task');
    if (this.running.has(taskId)) return t;
    if (t.status === 'delivered' || t.status === 'canceled') throw new Error('Assign a new task to run this again.');
    this.store.addEvent(taskId, 'retry', `Retry requested from "${statusLabel(t.status)}"`);
    this.store.updateTask(taskId, { status: 'queued', nextAction: null });
    this.schedule(taskId);
    return this.store.getTask(taskId)!;
  }

  acceptCriterion(input: { taskId: string; criterionId: string; by: string; reason: string }) {
    if (!input.reason.trim()) throw new Error('A manual acceptance needs a reason.');
    const t = this.store.getTask(input.taskId)!;
    this.store.acceptManually(t.id, input.criterionId, input.by || 'Owner', input.reason.trim(), t.candidateSha);
    this.store.addEvent(t.id, 'manual_accept', `${input.criterionId} accepted manually by ${input.by || 'Owner'}: ${input.reason.trim()}`);
  }

  reviewHunk(input: { taskId: string; file: string; hunkHeader: string; lineText: string; body: string }) {
    const t = this.store.getTask(input.taskId);
    if (!t?.candidateSha) throw new Error('There is no candidate revision to review yet.');
    if (!input.body.trim()) throw new Error('Write a note first.');
    const n = this.store.addReviewNote({ taskId: t.id, revision: t.candidateSha, file: input.file, hunkHeader: input.hunkHeader, lineText: input.lineText, body: input.body.trim() });
    this.store.addEvent(t.id, 'review_note', `Review note on ${input.file}: ${input.body.trim()}`, { noteId: n.id });
    return n;
  }

  /** Send open review notes back to the developer as an owner-requested repair. */
  async sendReviewNotes(taskId: string) {
    const t = this.store.getTask(taskId)!;
    if (this.running.has(taskId)) throw new Error('Wait for the current step to finish, or pause the task first.');
    const notes = this.store.listReviewNotes(taskId).filter((n) => n.status === 'open' || n.status === 'unanchored');
    if (!notes.length) throw new Error('There are no open review notes to send.');
    for (const n of notes) this.store.setReviewNoteStatus(n.id, 'sent');
    const project = this.store.getProject(t.projectId)!;
    const { config } = await loadRepoConfig(project.root, t.baseSha!);
    const abort = new AbortController();
    const entry = { abort, pauseRequested: false, promise: Promise.resolve() };
    this.running.set(taskId, entry);
    entry.promise = (async () => {
      try {
        await this.repair(t, t.worktree!, config, [], notes.map((n) => `${n.file} near "${n.lineText.trim()}" (${n.hunkHeader}): ${n.body}`), abort.signal, true);
        await this.pipeline(taskId, abort.signal);
      } catch (e) {
        if (e instanceof BlockedError) this.setStatus(taskId, 'blocked', e.message);
        else throw e;
      }
    })().catch((e) => this.setStatus(taskId, 'failed', (e as Error).message)).finally(() => this.running.delete(taskId));
  }

  async exportPatch(taskId: string): Promise<string> {
    const a = this.store.listArtifacts(taskId).filter((x) => x.kind === 'patch').pop();
    if (a?.path && existsSync(a.path)) return a.path;
    const t = this.store.getTask(taskId)!;
    if (!t.candidateSha || !t.worktree) throw new Error('No candidate revision exists yet.');
    const out = path.join(this.dir('artifacts', taskId, 'delivery'), `${slugify(t.title)}-${t.candidateSha.slice(0, 7)}.patch`);
    await G.exportPatch(t.worktree, t.baseSha!, t.candidateSha, out);
    return out;
  }

  async taskDiff(taskId: string, revision?: string): Promise<{ from: string; to: string; diff: string; files: G.DiffFile[] }> {
    const t = this.store.getTask(taskId)!;
    if (!t.worktree || !t.candidateSha) return { from: t.baseSha ?? '', to: '', diff: '', files: [] };
    const to = revision ?? t.candidateSha;
    return { from: t.baseSha!, to, diff: await G.unifiedDiff(t.worktree, t.baseSha!, to), files: await G.diffSummary(t.worktree, t.baseSha!, to) };
  }

  snapshot() {
    const tasks = this.store.listTasks().map((t) => ({ ...t, summary: summarizeRecord(this.store.getCriteria(t.id)), openDecisions: this.store.openDecisions(t.id).length }));
    return {
      cursor: this.store.lastSeq(),
      projects: this.store.listProjects(),
      tasks,
      decisions: this.store.openDecisions(),
      workers: this.store.listWorkers(true),
      connections: this.store.listConnections(),
      jobs: this.store.listJobs(40),
      activity: this.activity(),
      office: this.officeState(),
      loadouts: this.loadouts(),
      profiles: this.profiles(),
      defaultConnection: this.defaultConnection(),
      disabledAgents: this.disabledAgents(),
    };
  }

  taskDetail(taskId: string) {
    const t = this.store.getTask(taskId);
    if (!t) return null;
    const started = Date.parse(t.createdAt);
    const end = TERMINAL.includes(t.status) ? Date.parse(t.updatedAt) : Date.now();
    const attempts = this.store.listAttempts(taskId);
    const known = attempts.map((a) => a.usage?.costUsd).filter((x): x is number => typeof x === 'number');
    return {
      task: t,
      project: this.store.getProject(t.projectId),
      criteria: this.store.getCriteria(taskId),
      summary: summarizeRecord(this.store.getCriteria(taskId)),
      checks: this.store.listCheckRuns(taskId),
      artifacts: this.store.listArtifacts(taskId),
      attempts,
      decisions: this.store.listDecisions(taskId),
      notes: this.store.listReviewNotes(taskId),
      receipts: this.store.listReceipts(taskId),
      events: this.store.eventsAfter(0, taskId),
      staging: stagingFor(taskId),
      elapsedMs: end - started,
      cost: attempts.every((a) => a.simulated) ? 'No model spend (simulated)' : known.length && known.length === attempts.filter((a) => !a.simulated).length ? `$${known.reduce((a, b) => a + b, 0).toFixed(2)}` : 'Cost unavailable',
      reportMarkdown: this.reportMarkdown(taskId, { includeHeader: true }),
    };
  }

  // ======================================================================= squads & accounts

  /** Hire a ready-made team (see SQUADS). */
  hireSquad(squadId: string, connectionId?: string | null) {
    const squad = SQUADS.find((s) => s.id === squadId);
    if (!squad) throw new Error('Unknown team template.');
    return this.hireRoles(squad.roles, connectionId);
  }

  /** Hire one agent per entry (repeats allowed) with each role's default loadout and job title. */
  hireRoles(roles: string[], connectionId?: string | null) {
    const list = roles.filter(isRoleId).slice(0, 30) as CatalogRole[];
    if (!list.length) throw new Error('Pick at least one role.');
    const def = this.defaultConnection();
    const conn = (connectionId && this.store.getConnection(connectionId)) || (def && this.store.getConnection(def)) || this.store.getConnection('conn_fixture') || this.store.listConnections()[0];
    if (!conn) throw new Error('Add a provider connection first.');
    const installed = new Set(this.skills.list().map((x) => x.id));
    const enabledMcp = new Set(this.mcpServers().filter((m) => m.enabled).map((m) => m.id));
    const taken = new Set(this.store.listWorkers(true).filter((w) => !w.archived).map((w) => w.name));
    const hired = rolesWorkers(list, conn.id, taken).map((w) => this.store.saveWorker(w));
    hired.forEach((w, i) => {
      const def = ROLE_BY_ID[w.role]!;
      this.setLoadout(w.id, { skills: def.skills.filter((x) => installed.has(x)), mcp: def.mcp.filter((x) => enabledMcp.has(x)) });
      this.setProfile(w.id, { title: def.title, skin: (i * 2 + w.name.length) % 6, hair: (i * 3 + w.name.length) % 8, hairStyle: i % 4 });
    });
    return hired;
  }

  /** Move agents onto a connection: the ones still on the demo fixture, or everyone. */
  useConnection(connectionId: string, scope: 'fixture' | 'all') {
    const conn = this.conn(connectionId);
    let n = 0;
    for (const w of this.store.listWorkers(true)) {
      if (w.archived || w.connectionId === conn.id) continue;
      if (scope === 'fixture' && w.connectionId !== 'conn_fixture') continue;
      this.store.saveWorker({ ...w, connectionId: conn.id });
      n++;
    }
    return { moved: n };
  }

  private conn(id: string) {
    const c = this.store.getConnection(id);
    if (!c) throw new Error('Unknown connection');
    return c;
  }

  adapter(kind: string): Adapter {
    const a = this.adapters[kind];
    if (!a) throw new Error(`No adapter for "${kind}". Update Specwing or remove this connection.`);
    return a;
  }

  // ----------------------------------------------------------------- agent CLI catalog (Settings → Agents)

  private disabledAgents(): string[] {
    return this.store.getSetting<string[]>('agents_disabled', []);
  }

  /** Every catalog CLI with what this computer has: installed or not, enabled, default, custom arguments. */
  agentCatalog() {
    refreshSystemPath();
    const disabled = new Set(this.disabledAgents());
    const args = this.store.getSetting<Record<string, string>>('agent_args', {});
    const def = this.defaultConnection();
    const workers = this.store.listWorkers();
    return AGENT_CLIS.map((cli) => {
      const conn = this.store.getConnection(`conn_${cli.id}`);
      const found = conn?.executable ?? locate(cli.command);
      return {
        id: cli.id, name: cli.name, maker: cli.maker, tint: cli.tint, site: cli.site, display: cli.display, note: cli.note ?? null, builtin: cli.builtin,
        installed: !!found, path: found, connectionId: conn?.id ?? null, version: conn?.version ?? null,
        enabled: !!conn && !disabled.has(cli.id), isDefault: !!conn && def === conn.id, args: args[cli.id] ?? '',
        canInstall: !!installCommand(cli.id), agents: conn ? workers.filter((w) => w.connectionId === conn.id).length : 0,
      };
    });
  }

  /** Enabling creates the connection (conn_<id>); disabling hides it from pickers but keeps agents that use it working. */
  async setAgentEnabled(id: string, enabled: boolean) {
    const cli = AGENT_CLI_BY_ID[id];
    if (!cli) throw new Error('Unknown agent CLI.');
    const disabled = new Set(this.disabledAgents());
    if (enabled) {
      disabled.delete(id);
      if (!this.store.getConnection(`conn_${id}`)) {
        this.store.upsertConnection({
          id: `conn_${id}`, kind: id, label: cli.name, executable: null, host: process.platform === 'win32' ? 'windows-native' : process.platform,
          concurrency: 1, probeState: 'unverified', probeDetail: 'Not probed yet', version: null,
        });
      }
      await this.probeConnection(`conn_${id}`, false).catch(() => undefined);
    } else {
      disabled.add(id);
      if (this.defaultConnection() === `conn_${id}`) this.store.setSetting('default_connection', null);
    }
    this.store.setSetting('agents_disabled', [...disabled]);
    return this.agentCatalog();
  }

  defaultConnection(): string | null {
    return this.store.getSetting<string | null>('default_connection', null);
  }

  setDefaultConnection(id: string | null) {
    if (id) this.conn(id);
    this.store.setSetting('default_connection', id);
    return this.agentCatalog();
  }

  /** Extra command-line arguments the owner adds to a CLI (for example a model flag or a profile). */
  setAgentArgs(id: string, line: string) {
    if (!AGENT_CLI_BY_ID[id]) throw new Error('Unknown agent CLI.');
    const all = this.store.getSetting<Record<string, string>>('agent_args', {});
    const clean = String(line ?? '').replace(/[\r\n]+/g, ' ').trim().slice(0, 400);
    if (clean) all[id] = clean;
    else delete all[id];
    this.store.setSetting('agent_args', all);
    setExtraArgs(id, splitArgs(clean));
    return this.agentCatalog();
  }

  /** Re-apply in-memory run context (custom arguments, active accounts) after a restart. */
  private applyRunContext() {
    for (const [id, line] of Object.entries(this.store.getSetting<Record<string, string>>('agent_args', {}))) setExtraArgs(id, splitArgs(line));
    for (const kind of Object.keys(ACCOUNT_HOME_ENV)) setAccountEnv(kind, this.accountEnv(kind));
  }

  // ----------------------------------------------------------------- managed accounts (several per vendor)

  private managed(): Record<string, { id: string; label: string; dir: string; createdAt: string }[]> {
    return this.store.getSetting('managed_accounts', {});
  }

  private activeAccountId(kind: string): string {
    return this.store.getSetting<Record<string, string>>('active_accounts', {})[kind] ?? 'system';
  }

  /** Environment that points the CLI at an account's own config folder. Empty for the system account. */
  private accountEnv(kind: string, accountId = this.activeAccountId(kind)): Record<string, string> {
    const v = ACCOUNT_HOME_ENV[kind];
    const acct = (this.managed()[kind] ?? []).find((a) => a.id === accountId);
    return v && acct ? { [v]: acct.dir } : {};
  }

  async accountStatus(id: string) {
    const c = this.conn(id);
    const s = await accountStatus(c, this.accountEnv(c.kind), { managed: this.activeAccountId(c.kind) !== 'system' });
    const install = installCommand(c.kind);
    return {
      ...s, logins: loginOptions(c.kind).map(({ id: oid, label, hint, inline }) => ({ id: oid, label, hint, inline: !!inline })),
      install: install ? { label: install.label, note: install.note, command: install.argv.join(' ') } : null,
      agents: this.store.listWorkers().filter((w) => w.connectionId === c.id).length,
      multiAccount: !!ACCOUNT_HOME_ENV[c.kind],
      activeAccount: this.activeAccountId(c.kind),
      disabled: this.disabledAgents().includes(c.kind),
    };
  }

  /** The system login plus every managed account, each with its own sign-in state. */
  async listAccounts(id: string) {
    const c = this.conn(id);
    const active = this.activeAccountId(c.kind);
    const rows = [{ id: 'system', label: 'System default', dir: null as string | null, createdAt: null as string | null }, ...(this.managed()[c.kind] ?? [])];
    return Promise.all(rows.map(async (a) => {
      const st = await accountStatus(c, a.id === 'system' ? {} : this.accountEnv(c.kind, a.id), { managed: a.id !== 'system' });
      return { id: a.id, label: a.label, active: a.id === active, state: st.state, account: st.account, method: st.method, detail: st.detail };
    }));
  }

  /** Create a separate account (its own config folder) and start its sign-in. */
  addAccount(id: string, option?: string | null) {
    const c = this.conn(id);
    const v = ACCOUNT_HOME_ENV[c.kind];
    if (!v) throw new Error(`${c.label} keeps one account per computer.`);
    const all = this.managed();
    const list = all[c.kind] ?? [];
    const acctId = newId('acct');
    const dir = this.dir('accounts', c.kind, acctId);
    mkdirSync(dir, { recursive: true });
    list.push({ id: acctId, label: `Account ${list.length + 2}`, dir, createdAt: nowIso() });
    all[c.kind] = list;
    this.store.setSetting('managed_accounts', all);
    return { accountId: acctId, ...this.startLogin(id, option, acctId) };
  }

  activateAccount(id: string, accountId: string) {
    const c = this.conn(id);
    if (accountId !== 'system' && !(this.managed()[c.kind] ?? []).some((a) => a.id === accountId)) throw new Error('Unknown account.');
    const act = this.store.getSetting<Record<string, string>>('active_accounts', {});
    act[c.kind] = accountId;
    this.store.setSetting('active_accounts', act);
    setAccountEnv(c.kind, this.accountEnv(c.kind));
    return this.listAccounts(id);
  }

  renameAccount(id: string, accountId: string, label: string) {
    const c = this.conn(id);
    const all = this.managed();
    const a = (all[c.kind] ?? []).find((x) => x.id === accountId);
    if (!a) throw new Error('Unknown account.');
    a.label = String(label).trim().slice(0, 40) || a.label;
    this.store.setSetting('managed_accounts', all);
    return this.listAccounts(id);
  }

  /** Forget a managed account and delete its config folder (inside Specwing's data folder only). */
  removeAccount(id: string, accountId: string) {
    const c = this.conn(id);
    const all = this.managed();
    const a = (all[c.kind] ?? []).find((x) => x.id === accountId);
    if (!a) throw new Error('Unknown account.');
    all[c.kind] = (all[c.kind] ?? []).filter((x) => x.id !== accountId);
    this.store.setSetting('managed_accounts', all);
    if (this.activeAccountId(c.kind) === accountId) this.activateAccount(id, 'system');
    if (path.resolve(a.dir).startsWith(path.resolve(this.dir('accounts')) + path.sep)) rmTree(a.dir);
    return this.listAccounts(id);
  }

  /** Re-detect installs (PATH is re-read from the system) and report every enabled account. */
  async accountStatuses(probe = false) {
    const disabled = new Set(this.disabledAgents());
    const conns = this.store.listConnections().filter((c) => !disabled.has(c.kind));
    if (probe) {
      refreshSystemPath(true);
      await Promise.all(conns.filter((c) => c.kind !== 'fixture').map((c) => this.probeConnection(c.id, false).catch(() => undefined)));
    }
    return Promise.all(conns.map((c) => this.accountStatus(c.id)));
  }

  installCommand(id: string) {
    const cmd = installCommand(this.conn(id).kind);
    if (!cmd) throw new Error("Install this tool from the vendor's website.");
    return cmd;
  }

  installCommandFor(kind: string) {
    const cmd = installCommand(kind);
    if (!cmd) throw new Error("Install this tool from the vendor's website.");
    return cmd;
  }

  /** Sign in without a terminal when the vendor CLI supports it; otherwise return the terminal command (with the account's environment). */
  startLogin(id: string, option?: string | null, accountId?: string | null) {
    const c = this.conn(id);
    const acct = accountId ?? this.activeAccountId(c.kind);
    const env = acct === 'system' ? {} : this.accountEnv(c.kind, acct);
    const opts = loginOptions(c.kind);
    const opt = opts.find((o) => o.id === option) ?? opts[0];
    if (opt?.inline) return { mode: 'inline' as const, session: startInlineLogin(c, opt.id, env, acct === 'system' ? null : acct) };
    return { mode: 'terminal' as const, command: loginCommand(c, opt?.id ?? null, env) };
  }

  loginSession(id: string) {
    return loginSession(id);
  }

  cancelLogin(id: string) {
    cancelLogin(id);
    return true;
  }

  async signOut(id: string) {
    const c = this.conn(id);
    await signOut(c, this.accountEnv(c.kind));
    return this.accountStatus(id);
  }

  async saveApiKey(id: string, key: string) {
    const c = this.conn(id);
    if (c.kind !== 'codex') throw new Error('Only Codex stores its own API key; others are kept by Specwing.');
    await codexApiKeyLogin(c, key, this.accountEnv(c.kind));
    return this.accountStatus(id);
  }

  setProviderSecrets(secrets: Record<string, string>) {
    setProviderSecrets(secrets);
    return true;
  }

  // ----------------------------------------------------------------- GitHub

  githubStatus() {
    return github.status();
  }

  githubLogin() {
    return github.startLogin();
  }

  githubSession() {
    return github.session();
  }

  githubCancel() {
    github.cancel();
    return true;
  }

  async githubLogout() {
    await github.logout();
    return github.status();
  }

  async githubIssues(projectId: string, search: string) {
    const p = this.store.getProject(projectId);
    if (!p) throw new Error('Choose a repository.');
    const remote = parseGitHubRemote(p.remoteUrl);
    if (!remote) throw new Error(`${p.name} has no GitHub remote.`);
    return { repo: `${remote.owner}/${remote.repo}`, issues: await github.issues(`${remote.owner}/${remote.repo}`, search, p.root) };
  }

  async probeConnection(id: string, live = false) {
    const c = this.store.getConnection(id);
    if (!c) throw new Error('Unknown connection');
    const r = await this.adapter(c.kind).probe(c, { live });
    this.store.upsertConnection({ ...c, probeState: r.state, probeDetail: r.detail, version: r.version, executable: c.executable });
    return { ...r, connection: this.store.getConnection(id) };
  }

  /** Stop owned subprocesses cleanly. Running tasks are marked interrupted on next start. */
  async shutdown() {
    for (const [id, r] of this.running) {
      this.store.addEvent(id, 'shutdown', 'Specwing is quitting; work is checkpointed.');
      r.abort.abort();
    }
    for (const a of this.jobs.values()) a.abort();
    for (const a of this.shells.values()) a.abort();
    stopAllStaging();
    killAllOwned();
    this.store.close();
  }

  metrics() {
    const tasks = this.store.listTasks();
    const eligible = tasks.filter((t) => t.status !== 'canceled' || this.store.listAttempts(t.id).length > 0);
    const delivered = eligible.filter((t) => t.status === 'delivered');
    const accepted = delivered.filter((t) => summarizeRecord(this.store.getCriteria(t.id)).complete);
    const interventions = eligible.map((t) => this.store.eventsAfter(0, t.id).filter((e) => ['decision', 'review_note', 'manual_accept', 'retry'].includes(e.kind)).length).sort((a, b) => a - b);
    const ttr = delivered
      .map((t) => {
        const ev = this.store.eventsAfter(0, t.id).find((e) => e.kind === 'acceptance' && (e.data as any)?.complete);
        return ev ? Date.parse(ev.at) - Date.parse(t.createdAt) : null;
      })
      .filter((x): x is number => x !== null)
      .sort((a, b) => a - b);
    const median = (xs: number[]) => (xs.length ? xs[Math.floor((xs.length - 1) / 2)]! : null);
    return {
      generatedAt: nowIso(),
      sampleSize: eligible.length,
      acceptedDeliveries: { numerator: accepted.length, denominator: eligible.length },
      medianInterventionsPerTicket: median(interventions),
      medianMsToFirstReviewReady: median(ttr),
      reopenedWithin7Days: { numerator: null, denominator: accepted.length, note: 'Follow-up not yet observed; record reopenings in the pilot sheet.' },
      notCompleted: {
        failed: tasks.filter((t) => t.status === 'failed').length,
        stopped: tasks.filter((t) => t.status === 'canceled' || t.status === 'paused').length,
        blocked: tasks.filter((t) => t.status === 'blocked').length,
        exceededBudget: tasks.filter((t) => t.repairRounds >= t.maxRepairRounds && summarizeRecord(this.store.getCriteria(t.id)).failed > 0).length,
      },
      outboundSharing: 'disabled (opt-in only)',
    };
  }
}

export class BlockedError extends Error {}

export function statusLabel(s: Task['status']): string {
  return ({
    queued: 'Queued', reading: 'Reading the repository', defining: 'Defining acceptance', awaiting_decision: 'Needs your decision',
    planning: 'Planning', implementing: 'Implementing', verifying: 'Verifying', repairing: 'Repairing', reviewing: 'Reviewing',
    delivering: 'Delivering', delivered: 'Delivered', blocked: 'Blocked', paused: 'Paused', interrupted: 'Interrupted', failed: 'Failed', canceled: 'Canceled',
  } as Record<string, string>)[s] ?? s;
}

function deliveredSentence(t: Task, store: Store): string {
  const s = summarizeRecord(store.getCriteria(t.id));
  const target = t.target === 'staging' ? 'Delivered to Local staging' : t.target === 'pull_request' ? 'Pull request prepared' : 'Local patch ready';
  return `${target} · ${s.passed + s.manual} of ${s.n} criteria verified`;
}
