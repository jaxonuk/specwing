import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type {
  Project, Task, TaskEvent, Worker, ProviderConnection, Criterion, Decision, ReviewNote,
  DeliveryReceipt, TaskStatus, CheckRunResult, AgentJob,
} from './types.ts';
import { newId, nowIso } from './util.ts';

type Row = Record<string, SQLInputValue>;

const MIGRATIONS: string[] = [
  // v1
  `
  CREATE TABLE projects (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, root TEXT NOT NULL UNIQUE, base_branch TEXT NOT NULL,
    remote_url TEXT, is_sample INTEGER NOT NULL DEFAULT 0, team_preset TEXT, created_at TEXT NOT NULL
  );
  CREATE TABLE connections (
    id TEXT PRIMARY KEY, kind TEXT NOT NULL, label TEXT NOT NULL, executable TEXT, host TEXT NOT NULL,
    concurrency INTEGER NOT NULL DEFAULT 1, probe_state TEXT NOT NULL, probe_detail TEXT, version TEXT
  );
  CREATE TABLE workers (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL, instructions TEXT NOT NULL,
    connection_id TEXT NOT NULL, model TEXT, active INTEGER NOT NULL DEFAULT 1, archived INTEGER NOT NULL DEFAULT 0,
    operations TEXT NOT NULL, project_scope TEXT, version INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE worker_versions (
    worker_id TEXT NOT NULL, version INTEGER NOT NULL, name TEXT NOT NULL, role TEXT NOT NULL,
    instructions TEXT NOT NULL, connection_id TEXT NOT NULL, model TEXT, saved_at TEXT NOT NULL,
    PRIMARY KEY (worker_id, version)
  );
  CREATE TABLE playbook_rules (
    id TEXT NOT NULL, project_id TEXT NOT NULL, version INTEGER NOT NULL, topic TEXT NOT NULL,
    rule TEXT NOT NULL, author TEXT NOT NULL, saved_at TEXT NOT NULL, retired INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (id, version)
  );
  CREATE TABLE tasks (
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL, title TEXT NOT NULL, brief TEXT NOT NULL, issue_url TEXT,
    target TEXT NOT NULL, status TEXT NOT NULL, base_sha TEXT, branch TEXT, worktree TEXT, candidate_sha TEXT,
    repair_rounds INTEGER NOT NULL DEFAULT 0, max_repair_rounds INTEGER NOT NULL DEFAULT 2,
    next_action TEXT, current_owner TEXT, policy_version INTEGER, idempotency_key TEXT UNIQUE,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  );
  CREATE TABLE task_events (
    seq INTEGER PRIMARY KEY AUTOINCREMENT, task_id TEXT NOT NULL, at TEXT NOT NULL, kind TEXT NOT NULL,
    message TEXT NOT NULL, data TEXT
  );
  CREATE INDEX task_events_task ON task_events(task_id, seq);
  CREATE TABLE attempts (
    id TEXT PRIMARY KEY, task_id TEXT NOT NULL, step TEXT NOT NULL, worker_id TEXT, worker_name TEXT,
    worker_version INTEGER, role TEXT, provider TEXT, model TEXT, model_certain INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL, simulated INTEGER NOT NULL DEFAULT 0, started_at TEXT NOT NULL, ended_at TEXT,
    summary TEXT, revision TEXT, usage TEXT, log_path TEXT, provider_call_started INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE criteria (
    task_id TEXT NOT NULL, id TEXT NOT NULL, ord INTEGER NOT NULL, behavior TEXT NOT NULL, evidence_needed TEXT NOT NULL,
    visual INTEGER NOT NULL DEFAULT 0, result TEXT NOT NULL, evidence_id TEXT, checked_revision TEXT, stale_reason TEXT,
    manual_by TEXT, manual_reason TEXT, PRIMARY KEY (task_id, id)
  );
  CREATE TABLE check_runs (
    id TEXT PRIMARY KEY, task_id TEXT NOT NULL, check_id TEXT NOT NULL, revision TEXT NOT NULL, status TEXT NOT NULL,
    exit_code INTEGER, duration_ms INTEGER NOT NULL, log_excerpt TEXT NOT NULL, log_path TEXT NOT NULL,
    blocked_reason TEXT, steps TEXT, created_at TEXT NOT NULL
  );
  CREATE TABLE artifacts (
    id TEXT PRIMARY KEY, task_id TEXT NOT NULL, kind TEXT NOT NULL, label TEXT NOT NULL, path TEXT,
    revision TEXT, data TEXT, created_at TEXT NOT NULL
  );
  CREATE TABLE decisions (
    id TEXT PRIMARY KEY, task_id TEXT NOT NULL, question TEXT NOT NULL, choices TEXT NOT NULL, answer TEXT,
    save_as_rule INTEGER NOT NULL DEFAULT 0, blocked_step TEXT NOT NULL, created_at TEXT NOT NULL, answered_at TEXT
  );
  CREATE TABLE review_notes (
    id TEXT PRIMARY KEY, task_id TEXT NOT NULL, revision TEXT NOT NULL, file TEXT NOT NULL, hunk_header TEXT NOT NULL,
    line_text TEXT NOT NULL, body TEXT NOT NULL, status TEXT NOT NULL, created_at TEXT NOT NULL
  );
  CREATE TABLE receipts (
    id TEXT PRIMARY KEY, task_id TEXT NOT NULL, kind TEXT NOT NULL, effect_key TEXT NOT NULL UNIQUE, status TEXT NOT NULL,
    url TEXT, revision TEXT, deployed_revision TEXT, detail TEXT, updated_at TEXT NOT NULL
  );
  CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  `,
  // v2 — direct agent jobs (independent of the acceptance pipeline)
  `
  CREATE TABLE agent_jobs (
    id TEXT PRIMARY KEY, worker_id TEXT NOT NULL, worker_name TEXT NOT NULL, project_id TEXT NOT NULL, title TEXT NOT NULL,
    prompt TEXT NOT NULL, quick_action TEXT, mode TEXT NOT NULL, skills TEXT NOT NULL, mcp TEXT NOT NULL, status TEXT NOT NULL,
    cwd TEXT, branch TEXT, base_sha TEXT, head_sha TEXT, files_changed INTEGER NOT NULL DEFAULT 0, summary TEXT,
    simulated INTEGER NOT NULL DEFAULT 0, log_path TEXT, created_at TEXT NOT NULL, ended_at TEXT
  );
  CREATE INDEX agent_jobs_created ON agent_jobs(created_at);
  `,
  // v3 — token usage and model for direct jobs (dashboard)
  `
  ALTER TABLE agent_jobs ADD COLUMN usage TEXT;
  ALTER TABLE agent_jobs ADD COLUMN model TEXT;
  `,
];

export class Store {
  db: DatabaseSync;
  listeners = new Set<(e: TaskEvent) => void>();

  constructor(file: string) {
    if (file !== ':memory:') mkdirSync(path.dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
    this.migrate();
  }

  schemaVersion(): number {
    return Number((this.db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version);
  }

  private migrate() {
    let v = this.schemaVersion();
    while (v < MIGRATIONS.length) {
      this.db.exec('BEGIN');
      try {
        this.db.exec(MIGRATIONS[v]!);
        this.db.exec(`PRAGMA user_version = ${v + 1}`);
        this.db.exec('COMMIT');
      } catch (e) {
        this.db.exec('ROLLBACK');
        throw e;
      }
      v++;
    }
  }

  close() {
    this.db.close();
  }

  tx<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const r = fn();
      this.db.exec('COMMIT');
      return r;
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }

  // ---------- settings
  getSetting<T>(key: string, fallback: T): T {
    const r = this.db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined;
    return r ? (JSON.parse(r.value) as T) : fallback;
  }
  setSetting(key: string, value: unknown) {
    this.db.prepare('INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, JSON.stringify(value));
  }

  // ---------- projects
  upsertProject(p: Omit<Project, 'id' | 'createdAt'> & { id?: string }): Project {
    const existing = this.db.prepare('SELECT id FROM projects WHERE root = ?').get(p.root) as { id: string } | undefined;
    const id = existing?.id ?? p.id ?? newId('prj');
    this.db
      .prepare(
        `INSERT INTO projects(id, name, root, base_branch, remote_url, is_sample, team_preset, created_at) VALUES(?,?,?,?,?,?,?,?)
         ON CONFLICT(id) DO UPDATE SET name=excluded.name, base_branch=excluded.base_branch, remote_url=excluded.remote_url, team_preset=excluded.team_preset`,
      )
      .run(id, p.name, p.root, p.baseBranch, p.remoteUrl, p.isSample ? 1 : 0, p.teamPreset, nowIso());
    return this.getProject(id)!;
  }
  getProject(id: string): Project | null {
    const r = this.db.prepare('SELECT * FROM projects WHERE id = ?').get(id) as Row | undefined;
    return r ? mapProject(r) : null;
  }
  listProjects(): Project[] {
    return (this.db.prepare('SELECT * FROM projects ORDER BY created_at').all() as Row[]).map(mapProject);
  }

  // ---------- connections & workers
  upsertConnection(c: ProviderConnection) {
    this.db
      .prepare(
        `INSERT INTO connections(id, kind, label, executable, host, concurrency, probe_state, probe_detail, version) VALUES(?,?,?,?,?,?,?,?,?)
         ON CONFLICT(id) DO UPDATE SET label=excluded.label, executable=excluded.executable, host=excluded.host,
         concurrency=excluded.concurrency, probe_state=excluded.probe_state, probe_detail=excluded.probe_detail, version=excluded.version`,
      )
      .run(c.id, c.kind, c.label, c.executable, c.host, c.concurrency, c.probeState, c.probeDetail, c.version);
  }
  listConnections(): ProviderConnection[] {
    return (this.db.prepare('SELECT * FROM connections ORDER BY kind, label').all() as Row[]).map((r) => ({
      id: String(r.id), kind: r.kind as ProviderConnection['kind'], label: String(r.label),
      executable: (r.executable as string) ?? null, host: String(r.host), concurrency: Number(r.concurrency),
      probeState: r.probe_state as ProviderConnection['probeState'], probeDetail: (r.probe_detail as string) ?? null,
      version: (r.version as string) ?? null,
    }));
  }
  getConnection(id: string) {
    return this.listConnections().find((c) => c.id === id) ?? null;
  }

  saveWorker(w: Worker): Worker {
    const prev = this.getWorker(w.id);
    const changed =
      !prev || prev.name !== w.name || prev.instructions !== w.instructions || prev.role !== w.role ||
      prev.connectionId !== w.connectionId || prev.model !== w.model;
    const version = prev ? (changed ? prev.version + 1 : prev.version) : 1;
    this.tx(() => {
      this.db
        .prepare(
          `INSERT INTO workers(id, name, role, instructions, connection_id, model, active, archived, operations, project_scope, version)
           VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name, role=excluded.role,
           instructions=excluded.instructions, connection_id=excluded.connection_id, model=excluded.model, active=excluded.active,
           archived=excluded.archived, operations=excluded.operations, project_scope=excluded.project_scope, version=excluded.version`,
        )
        .run(w.id, w.name, w.role, w.instructions, w.connectionId, w.model, w.active ? 1 : 0, w.archived ? 1 : 0,
          JSON.stringify(w.operations), w.projectScope ? JSON.stringify(w.projectScope) : null, version);
      if (changed) {
        this.db
          .prepare('INSERT OR REPLACE INTO worker_versions VALUES(?,?,?,?,?,?,?,?)')
          .run(w.id, version, w.name, w.role, w.instructions, w.connectionId, w.model, nowIso());
      }
    });
    return this.getWorker(w.id)!;
  }
  getWorker(id: string): Worker | null {
    const r = this.db.prepare('SELECT * FROM workers WHERE id = ?').get(id) as Row | undefined;
    return r ? mapWorker(r) : null;
  }
  listWorkers(includeArchived = false): Worker[] {
    const rows = this.db.prepare(`SELECT * FROM workers ${includeArchived ? '' : 'WHERE archived = 0'} ORDER BY role, name`).all() as Row[];
    return rows.map(mapWorker);
  }

  // ---------- playbook
  saveRule(projectId: string, topic: string, rule: string, author: string, id?: string): { id: string; version: number } {
    const rid = id ?? newId('rule');
    const prev = this.db.prepare('SELECT MAX(version) AS v FROM playbook_rules WHERE id = ?').get(rid) as { v: number | null };
    const version = (prev.v ?? 0) + 1;
    this.db.prepare('INSERT INTO playbook_rules VALUES(?,?,?,?,?,?,?,0)').run(rid, projectId, version, topic, rule, author, nowIso());
    return { id: rid, version };
  }
  activeRules(projectId: string): { id: string; version: number; topic: string; rule: string; author: string; savedAt: string }[] {
    return (
      this.db
        .prepare(
          `SELECT r.* FROM playbook_rules r JOIN (SELECT id, MAX(version) v FROM playbook_rules WHERE project_id = ? GROUP BY id) m
           ON r.id = m.id AND r.version = m.v WHERE r.retired = 0 ORDER BY r.topic`,
        )
        .all(projectId) as Row[]
    ).map((r) => ({ id: String(r.id), version: Number(r.version), topic: String(r.topic), rule: String(r.rule), author: String(r.author), savedAt: String(r.saved_at) }));
  }
  ruleHistory(id: string) {
    return this.db.prepare('SELECT * FROM playbook_rules WHERE id = ? ORDER BY version').all(id) as Row[];
  }
  /** A single number identifying the current set of rule versions; stored on each task. */
  policyVersion(projectId: string): number {
    const r = this.db.prepare('SELECT COUNT(*) AS n FROM playbook_rules WHERE project_id = ?').get(projectId) as { n: number };
    return Number(r.n);
  }

  // ---------- tasks
  findTaskByIdempotency(key: string): Task | null {
    const r = this.db.prepare('SELECT * FROM tasks WHERE idempotency_key = ?').get(key) as Row | undefined;
    return r ? mapTask(r) : null;
  }
  insertTask(t: Task, idempotencyKey: string) {
    this.db
      .prepare(
        `INSERT INTO tasks(id, project_id, title, brief, issue_url, target, status, base_sha, branch, worktree, candidate_sha,
         repair_rounds, max_repair_rounds, next_action, current_owner, policy_version, idempotency_key, created_at, updated_at)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      )
      .run(t.id, t.projectId, t.title, t.brief, t.issueUrl, t.target, t.status, t.baseSha, t.branch, t.worktree, t.candidateSha,
        t.repairRounds, t.maxRepairRounds, t.nextAction, t.currentOwner, t.policyVersion, idempotencyKey, t.createdAt, t.updatedAt);
  }
  getTask(id: string): Task | null {
    const r = this.db.prepare('SELECT * FROM tasks WHERE id = ?').get(id) as Row | undefined;
    return r ? mapTask(r) : null;
  }
  listTasks(projectId?: string): Task[] {
    const rows = projectId
      ? this.db.prepare('SELECT * FROM tasks WHERE project_id = ? ORDER BY created_at DESC').all(projectId)
      : this.db.prepare('SELECT * FROM tasks ORDER BY created_at DESC').all();
    return (rows as Row[]).map(mapTask);
  }
  updateTask(id: string, patch: Partial<Task>) {
    const cols: Record<string, string> = {
      title: 'title', status: 'status', baseSha: 'base_sha', branch: 'branch', worktree: 'worktree', candidateSha: 'candidate_sha',
      repairRounds: 'repair_rounds', nextAction: 'next_action', currentOwner: 'current_owner', policyVersion: 'policy_version',
    };
    const sets: string[] = [];
    const vals: SQLInputValue[] = [];
    for (const [k, v] of Object.entries(patch)) {
      const c = cols[k];
      if (!c) continue;
      sets.push(`${c} = ?`);
      vals.push(v as SQLInputValue);
    }
    if (!sets.length) return;
    sets.push('updated_at = ?');
    vals.push(nowIso());
    this.db.prepare(`UPDATE tasks SET ${sets.join(', ')} WHERE id = ?`).run(...vals, id);
  }

  // ---------- events (persist first, then notify)
  addEvent(taskId: string, kind: string, message: string, data: Record<string, unknown> | null = null): TaskEvent {
    const at = nowIso();
    const r = this.db.prepare('INSERT INTO task_events(task_id, at, kind, message, data) VALUES(?,?,?,?,?)').run(taskId, at, kind, message, data ? JSON.stringify(data) : null);
    const ev: TaskEvent = { seq: Number(r.lastInsertRowid), taskId, at, kind, message, data };
    for (const l of this.listeners) l(ev);
    return ev;
  }
  eventsAfter(cursor: number, taskId?: string): TaskEvent[] {
    const rows = taskId
      ? this.db.prepare('SELECT * FROM task_events WHERE seq > ? AND task_id = ? ORDER BY seq').all(cursor, taskId)
      : this.db.prepare('SELECT * FROM task_events WHERE seq > ? ORDER BY seq LIMIT 5000').all(cursor);
    return (rows as Row[]).map((r) => ({
      seq: Number(r.seq), taskId: String(r.task_id), at: String(r.at), kind: String(r.kind), message: String(r.message),
      data: r.data ? JSON.parse(String(r.data)) : null,
    }));
  }
  lastSeq(): number {
    const r = this.db.prepare('SELECT MAX(seq) AS s FROM task_events').get() as { s: number | null };
    return Number(r.s ?? 0);
  }

  // ---------- attempts
  startAttempt(a: {
    taskId: string; step: string; workerId: string | null; workerName: string | null; workerVersion: number | null; role: string | null;
    provider: string | null; model: string | null; modelCertain: boolean; simulated: boolean; logPath?: string | null;
  }): string {
    const id = newId('att');
    this.db
      .prepare(
        `INSERT INTO attempts(id, task_id, step, worker_id, worker_name, worker_version, role, provider, model, model_certain, status, simulated, started_at, log_path)
         VALUES(?,?,?,?,?,?,?,?,?,?, 'running', ?, ?, ?)`,
      )
      .run(id, a.taskId, a.step, a.workerId, a.workerName, a.workerVersion, a.role, a.provider, a.model, a.modelCertain ? 1 : 0, a.simulated ? 1 : 0, nowIso(), a.logPath ?? null);
    return id;
  }
  markProviderCallStarted(attemptId: string) {
    this.db.prepare('UPDATE attempts SET provider_call_started = 1 WHERE id = ?').run(attemptId);
  }
  endAttempt(id: string, status: string, summary: string | null, revision: string | null = null, usage: unknown = null) {
    this.db
      .prepare('UPDATE attempts SET status = ?, summary = ?, revision = ?, usage = ?, ended_at = ? WHERE id = ?')
      .run(status, summary, revision, usage ? JSON.stringify(usage) : null, nowIso(), id);
  }
  listAttempts(taskId: string) {
    return (this.db.prepare('SELECT * FROM attempts WHERE task_id = ? ORDER BY started_at').all(taskId) as Row[]).map((r) => ({
      id: String(r.id), step: String(r.step), workerName: (r.worker_name as string) ?? null, workerVersion: r.worker_version as number | null,
      role: (r.role as string) ?? null, provider: (r.provider as string) ?? null, model: (r.model as string) ?? null,
      modelCertain: Boolean(r.model_certain), status: String(r.status), simulated: Boolean(r.simulated), startedAt: String(r.started_at),
      endedAt: (r.ended_at as string) ?? null, summary: (r.summary as string) ?? null, revision: (r.revision as string) ?? null,
      usage: r.usage ? JSON.parse(String(r.usage)) : null, providerCallStarted: Boolean(r.provider_call_started),
    }));
  }
  /** Running attempts with the worker that owns them (for the Studio). */
  liveAttempts() {
    return (this.db.prepare(
      `SELECT a.worker_id, a.task_id, a.role, a.step, a.started_at, t.title FROM attempts a JOIN tasks t ON t.id = a.task_id
       WHERE a.status = 'running' AND a.worker_id IS NOT NULL ORDER BY a.started_at`,
    ).all() as Row[]).map((r) => ({
      workerId: String(r.worker_id), taskId: String(r.task_id), role: String(r.role ?? ''), step: String(r.step), startedAt: String(r.started_at), title: String(r.title),
    }));
  }

  // ---------- agent jobs
  private jobFromRow(r: Row): AgentJob {
    return {
      id: String(r.id), workerId: String(r.worker_id), workerName: String(r.worker_name), projectId: String(r.project_id), title: String(r.title),
      prompt: String(r.prompt), quickAction: (r.quick_action as string) ?? null, mode: r.mode === 'readonly' ? 'readonly' : 'worktree',
      skills: JSON.parse(String(r.skills)), mcp: JSON.parse(String(r.mcp)), status: String(r.status) as AgentJob['status'],
      cwd: (r.cwd as string) ?? null, branch: (r.branch as string) ?? null, baseSha: (r.base_sha as string) ?? null, headSha: (r.head_sha as string) ?? null,
      filesChanged: Number(r.files_changed ?? 0), summary: (r.summary as string) ?? null, simulated: Boolean(r.simulated),
      logPath: (r.log_path as string) ?? null, createdAt: String(r.created_at), endedAt: (r.ended_at as string) ?? null,
      usage: r.usage ? JSON.parse(String(r.usage)) : null, model: (r.model as string) ?? null,
    };
  }
  insertJob(j: AgentJob) {
    this.db.prepare(
      `INSERT INTO agent_jobs(id, worker_id, worker_name, project_id, title, prompt, quick_action, mode, skills, mcp, status, cwd, branch, base_sha, head_sha,
        files_changed, summary, simulated, log_path, created_at, ended_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    ).run(j.id, j.workerId, j.workerName, j.projectId, j.title, j.prompt, j.quickAction, j.mode, JSON.stringify(j.skills), JSON.stringify(j.mcp), j.status,
      j.cwd, j.branch, j.baseSha, j.headSha, j.filesChanged, j.summary, j.simulated ? 1 : 0, j.logPath, j.createdAt, j.endedAt);
  }
  updateJob(id: string, patch: Partial<AgentJob>): AgentJob {
    const cols: Record<string, string> = {
      status: 'status', cwd: 'cwd', branch: 'branch', baseSha: 'base_sha', headSha: 'head_sha', filesChanged: 'files_changed',
      summary: 'summary', simulated: 'simulated', logPath: 'log_path', endedAt: 'ended_at', title: 'title', usage: 'usage', model: 'model',
    };
    for (const [k, v0] of Object.entries(patch)) {
      const c = cols[k];
      if (!c) continue;
      const v = k === 'usage' ? (v0 ? JSON.stringify(v0) : null) : v0;
      this.db.prepare(`UPDATE agent_jobs SET ${c} = ? WHERE id = ?`).run(typeof v === 'boolean' ? (v ? 1 : 0) : (v as SQLInputValue), id);
    }
    return this.getJob(id)!;
  }
  getJob(id: string): AgentJob | null {
    const r = this.db.prepare('SELECT * FROM agent_jobs WHERE id = ?').get(id) as Row | undefined;
    return r ? this.jobFromRow(r) : null;
  }
  listJobs(limit = 60): AgentJob[] {
    return (this.db.prepare('SELECT * FROM agent_jobs ORDER BY created_at DESC LIMIT ?').all(limit) as Row[]).map((r) => this.jobFromRow(r));
  }

  /** Every attempt with its usage, for the dashboard. */
  allAttempts() {
    return (this.db.prepare('SELECT a.*, t.project_id FROM attempts a LEFT JOIN tasks t ON t.id = a.task_id ORDER BY a.started_at').all() as Row[]).map((r) => ({
      id: String(r.id), taskId: String(r.task_id), projectId: (r.project_id as string) ?? null, workerId: (r.worker_id as string) ?? null,
      workerName: (r.worker_name as string) ?? null, role: (r.role as string) ?? null, provider: (r.provider as string) ?? null, model: (r.model as string) ?? null,
      status: String(r.status), simulated: Boolean(r.simulated), startedAt: String(r.started_at), endedAt: (r.ended_at as string) ?? null,
      usage: r.usage ? (JSON.parse(String(r.usage)) as { inputTokens?: number; outputTokens?: number; cacheReadTokens?: number; costUsd?: number }) : null,
    }));
  }

  recentEvents(limit = 40) {
    return (this.db.prepare('SELECT e.*, t.title FROM task_events e LEFT JOIN tasks t ON t.id = e.task_id ORDER BY e.seq DESC LIMIT ?').all(limit) as Row[]).map((r) => ({
      seq: Number(r.seq), taskId: String(r.task_id), at: String(r.at), kind: String(r.kind), message: String(r.message), title: (r.title as string) ?? null,
    }));
  }

  /** Forget a repository and everything Specwing recorded about it. Never touches the repository folder. */
  deleteProject(projectId: string) {
    this.tx(() => {
      const ids = (this.db.prepare('SELECT id FROM tasks WHERE project_id = ?').all(projectId) as Row[]).map((r) => String(r.id));
      for (const table of ['task_events', 'attempts', 'criteria', 'check_runs', 'artifacts', 'decisions', 'review_notes', 'receipts']) {
        const stmt = this.db.prepare(`DELETE FROM ${table} WHERE task_id = ?`);
        for (const id of ids) stmt.run(id);
      }
      this.db.prepare('DELETE FROM tasks WHERE project_id = ?').run(projectId);
      this.db.prepare('DELETE FROM agent_jobs WHERE project_id = ?').run(projectId);
      this.db.prepare('DELETE FROM playbook_rules WHERE project_id = ?').run(projectId);
      this.db.prepare('DELETE FROM projects WHERE id = ?').run(projectId);
    });
  }

  deleteJob(id: string) {
    this.db.prepare('DELETE FROM agent_jobs WHERE id = ?').run(id);
  }

  runningAttempts() {
    return this.db.prepare("SELECT id, task_id, step, provider_call_started FROM attempts WHERE status = 'running'").all() as Row[];
  }

  // ---------- criteria
  setCriteria(taskId: string, list: Omit<Criterion, 'result' | 'evidenceId' | 'checkedRevision' | 'staleReason' | 'manualBy' | 'manualReason'>[]) {
    this.tx(() => {
      list.forEach((c, i) => {
        this.db
          .prepare(
            `INSERT INTO criteria(task_id, id, ord, behavior, evidence_needed, visual, result) VALUES(?,?,?,?,?,?, 'unverified')
             ON CONFLICT(task_id, id) DO UPDATE SET behavior=excluded.behavior, evidence_needed=excluded.evidence_needed, visual=excluded.visual, ord=excluded.ord`,
          )
          .run(taskId, c.id, i, c.behavior, c.evidenceNeeded, c.visual ? 1 : 0);
      });
    });
  }
  getCriteria(taskId: string): Criterion[] {
    return (this.db.prepare('SELECT * FROM criteria WHERE task_id = ? ORDER BY ord').all(taskId) as Row[]).map((r) => ({
      id: String(r.id), behavior: String(r.behavior), evidenceNeeded: String(r.evidence_needed), visual: Boolean(r.visual),
      result: r.result as Criterion['result'], evidenceId: (r.evidence_id as string) ?? null, checkedRevision: (r.checked_revision as string) ?? null,
      staleReason: (r.stale_reason as string) ?? null, manualBy: (r.manual_by as string) ?? null, manualReason: (r.manual_reason as string) ?? null,
    }));
  }
  setCriterionResult(taskId: string, id: string, result: Criterion['result'], evidenceId: string | null, revision: string | null) {
    this.db
      .prepare('UPDATE criteria SET result = ?, evidence_id = ?, checked_revision = ?, stale_reason = NULL WHERE task_id = ? AND id = ?')
      .run(result, evidenceId, revision, taskId, id);
  }
  invalidateCriteria(taskId: string, reason: string, ids?: string[]) {
    const crit = this.getCriteria(taskId);
    for (const c of crit) {
      if (ids && !ids.includes(c.id)) continue;
      if (c.result === 'accepted_manually') continue;
      if (c.result === 'unverified' && !c.checkedRevision) continue;
      this.db.prepare("UPDATE criteria SET result = 'unverified', stale_reason = ? WHERE task_id = ? AND id = ?").run(reason, taskId, c.id);
    }
  }
  acceptManually(taskId: string, id: string, by: string, reason: string, revision: string | null) {
    this.db
      .prepare("UPDATE criteria SET result = 'accepted_manually', manual_by = ?, manual_reason = ?, checked_revision = ?, stale_reason = NULL WHERE task_id = ? AND id = ?")
      .run(by, reason, revision, taskId, id);
  }

  // ---------- checks & artifacts
  saveCheckRun(taskId: string, r: CheckRunResult): string {
    const id = newId('chk');
    this.db
      .prepare('INSERT INTO check_runs VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(id, taskId, r.checkId, r.revision, r.status, r.exitCode, r.durationMs, r.logExcerpt, r.logPath, r.blockedReason ?? null,
        r.steps ? JSON.stringify(r.steps) : null, nowIso());
    return id;
  }
  listCheckRuns(taskId: string) {
    return (this.db.prepare('SELECT * FROM check_runs WHERE task_id = ? ORDER BY created_at').all(taskId) as Row[]).map((r) => ({
      id: String(r.id), checkId: String(r.check_id), revision: String(r.revision), status: String(r.status), exitCode: r.exit_code as number | null,
      durationMs: Number(r.duration_ms), logExcerpt: String(r.log_excerpt), logPath: String(r.log_path), blockedReason: (r.blocked_reason as string) ?? null,
      steps: r.steps ? JSON.parse(String(r.steps)) : null, createdAt: String(r.created_at),
    }));
  }
  getCheckRun(id: string) {
    const r = this.db.prepare('SELECT task_id FROM check_runs WHERE id = ?').get(id) as { task_id: string } | undefined;
    return r ? this.listCheckRuns(r.task_id).find((c) => c.id === id) ?? null : null;
  }
  addArtifact(taskId: string, kind: string, label: string, p: string | null, revision: string | null, data: unknown = null): string {
    const id = newId('art');
    this.db.prepare('INSERT INTO artifacts VALUES(?,?,?,?,?,?,?,?)').run(id, taskId, kind, label, p, revision, data ? JSON.stringify(data) : null, nowIso());
    return id;
  }
  listArtifacts(taskId: string) {
    return (this.db.prepare('SELECT * FROM artifacts WHERE task_id = ? ORDER BY created_at').all(taskId) as Row[]).map((r) => ({
      id: String(r.id), kind: String(r.kind), label: String(r.label), path: (r.path as string) ?? null, revision: (r.revision as string) ?? null,
      data: r.data ? JSON.parse(String(r.data)) : null, createdAt: String(r.created_at),
    }));
  }
  getArtifact(id: string) {
    const r = this.db.prepare('SELECT task_id FROM artifacts WHERE id = ?').get(id) as { task_id: string } | undefined;
    return r ? this.listArtifacts(r.task_id).find((a) => a.id === id) ?? null : null;
  }

  // ---------- decisions
  addDecision(taskId: string, question: string, choices: string[], blockedStep: string): Decision {
    const id = newId('dec');
    this.db.prepare('INSERT INTO decisions VALUES(?,?,?,?,NULL,0,?,?,NULL)').run(id, taskId, question, JSON.stringify(choices), blockedStep, nowIso());
    return this.getDecision(id)!;
  }
  getDecision(id: string): Decision | null {
    const r = this.db.prepare('SELECT * FROM decisions WHERE id = ?').get(id) as Row | undefined;
    return r ? mapDecision(r) : null;
  }
  openDecisions(taskId?: string): Decision[] {
    const rows = taskId
      ? this.db.prepare('SELECT * FROM decisions WHERE answer IS NULL AND task_id = ?').all(taskId)
      : this.db.prepare('SELECT * FROM decisions WHERE answer IS NULL').all();
    return (rows as Row[]).map(mapDecision);
  }
  listDecisions(taskId: string): Decision[] {
    return (this.db.prepare('SELECT * FROM decisions WHERE task_id = ? ORDER BY created_at').all(taskId) as Row[]).map(mapDecision);
  }
  answerDecision(id: string, answer: string, saveAsRule: boolean) {
    this.db.prepare('UPDATE decisions SET answer = ?, save_as_rule = ?, answered_at = ? WHERE id = ? AND answer IS NULL').run(answer, saveAsRule ? 1 : 0, nowIso(), id);
  }

  // ---------- review notes
  addReviewNote(n: Omit<ReviewNote, 'id' | 'createdAt' | 'status'>): ReviewNote {
    const id = newId('note');
    this.db.prepare("INSERT INTO review_notes VALUES(?,?,?,?,?,?,?,'open',?)").run(id, n.taskId, n.revision, n.file, n.hunkHeader, n.lineText, n.body, nowIso());
    return this.listReviewNotes(n.taskId).find((x) => x.id === id)!;
  }
  listReviewNotes(taskId: string): ReviewNote[] {
    return (this.db.prepare('SELECT * FROM review_notes WHERE task_id = ? ORDER BY created_at').all(taskId) as Row[]).map((r) => ({
      id: String(r.id), taskId: String(r.task_id), revision: String(r.revision), file: String(r.file), hunkHeader: String(r.hunk_header),
      lineText: String(r.line_text), body: String(r.body), status: r.status as ReviewNote['status'], createdAt: String(r.created_at),
    }));
  }
  setReviewNoteStatus(id: string, status: ReviewNote['status'], revision?: string) {
    if (revision) this.db.prepare('UPDATE review_notes SET status = ?, revision = ? WHERE id = ?').run(status, revision, id);
    else this.db.prepare('UPDATE review_notes SET status = ? WHERE id = ?').run(status, id);
  }

  // ---------- receipts (external effects)
  getReceipt(effectKey: string): DeliveryReceipt | null {
    const r = this.db.prepare('SELECT * FROM receipts WHERE effect_key = ?').get(effectKey) as Row | undefined;
    return r ? mapReceipt(r) : null;
  }
  putReceipt(r: Omit<DeliveryReceipt, 'id'> & { id?: string }): DeliveryReceipt {
    const id = this.getReceipt(r.effectKey)?.id ?? r.id ?? newId('rcpt');
    this.db
      .prepare(
        `INSERT INTO receipts VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(effect_key) DO UPDATE SET status=excluded.status, url=excluded.url,
         revision=excluded.revision, deployed_revision=excluded.deployed_revision, detail=excluded.detail, updated_at=excluded.updated_at`,
      )
      .run(id, r.taskId, r.kind, r.effectKey, r.status, r.url, r.revision, r.deployedRevision, r.detail ? JSON.stringify(r.detail) : null, nowIso());
    return this.getReceipt(r.effectKey)!;
  }
  listReceipts(taskId: string): DeliveryReceipt[] {
    return (this.db.prepare('SELECT * FROM receipts WHERE task_id = ? ORDER BY updated_at').all(taskId) as Row[]).map(mapReceipt);
  }
}

function mapProject(r: Row): Project {
  return {
    id: String(r.id), name: String(r.name), root: String(r.root), baseBranch: String(r.base_branch), remoteUrl: (r.remote_url as string) ?? null,
    isSample: Boolean(r.is_sample), teamPreset: (r.team_preset as string) ?? null, createdAt: String(r.created_at),
  };
}
function mapWorker(r: Row): Worker {
  return {
    id: String(r.id), name: String(r.name), role: r.role as Worker['role'], instructions: String(r.instructions), connectionId: String(r.connection_id),
    model: (r.model as string) ?? null, active: Boolean(r.active), archived: Boolean(r.archived), operations: JSON.parse(String(r.operations)),
    projectScope: r.project_scope ? JSON.parse(String(r.project_scope)) : null, version: Number(r.version),
  };
}
function mapTask(r: Row): Task {
  return {
    id: String(r.id), projectId: String(r.project_id), title: String(r.title), brief: String(r.brief), issueUrl: (r.issue_url as string) ?? null,
    target: r.target as Task['target'], status: r.status as TaskStatus, baseSha: (r.base_sha as string) ?? null, branch: (r.branch as string) ?? null,
    worktree: (r.worktree as string) ?? null, candidateSha: (r.candidate_sha as string) ?? null, repairRounds: Number(r.repair_rounds),
    maxRepairRounds: Number(r.max_repair_rounds), nextAction: (r.next_action as string) ?? null, currentOwner: (r.current_owner as string) ?? null,
    policyVersion: r.policy_version === null ? null : Number(r.policy_version), createdAt: String(r.created_at), updatedAt: String(r.updated_at),
  };
}
function mapDecision(r: Row): Decision {
  return {
    id: String(r.id), taskId: String(r.task_id), question: String(r.question), choices: JSON.parse(String(r.choices)), answer: (r.answer as string) ?? null,
    saveAsRule: Boolean(r.save_as_rule), blockedStep: String(r.blocked_step), createdAt: String(r.created_at), answeredAt: (r.answered_at as string) ?? null,
  };
}
function mapReceipt(r: Row): DeliveryReceipt {
  return {
    id: String(r.id), taskId: String(r.task_id), kind: r.kind as DeliveryReceipt['kind'], effectKey: String(r.effect_key), status: r.status as DeliveryReceipt['status'],
    url: (r.url as string) ?? null, revision: (r.revision as string) ?? null, deployedRevision: (r.deployed_revision as string) ?? null,
    detail: r.detail ? JSON.parse(String(r.detail)) : null,
  };
}
