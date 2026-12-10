// Coordinator host. Runs in an Electron utility process (or plain Node for tests).
// It is the single owner of the SQLite database and the job queue.
import path from 'node:path';
import { Coordinator } from '../core/coordinator.ts';
import { killAllOwned } from '../core/proc.ts';

interface Port {
  on(event: 'message', cb: (e: { data: any }) => void): void;
  postMessage(msg: unknown): void;
}

const port: Port | undefined = (process as any).parentPort;
const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};

const dataDir = arg('data-dir') ?? path.join(process.cwd(), '.specwing-data');
const coordinator = new Coordinator({
  dataDir,
  fixturesRoot: arg('fixtures') ?? path.join(process.cwd(), 'fixtures'),
  sampleTemplate: arg('sample') ?? path.join(process.cwd(), 'sample', 'storefront'),
  notify: (n) => port?.postMessage({ type: 'notify', ...n }),
  onLog: (taskId, chunk, meta) => port?.postMessage({ type: 'log', taskId, chunk, ...meta }),
  onJob: (job) => port?.postMessage({ type: 'job', job }),
});
coordinator.store.listeners.add((event) => port?.postMessage({ type: 'event', event }));

// Only these methods are reachable from the main process.
const METHODS: Record<string, (p: any) => unknown> = {
  snapshot: () => coordinator.snapshot(),
  eventsAfter: (p: { cursor: number }) => coordinator.store.eventsAfter(Number(p.cursor) || 0),
  taskDetail: (p: { taskId: string }) => coordinator.taskDetail(p.taskId),
  taskDiff: (p: { taskId: string; revision?: string }) => coordinator.taskDiff(p.taskId, p.revision),
  openProject: (p: { dir: string }) => coordinator.openProject(p.dir),
  createSampleProject: () => coordinator.createSampleProject(),
  assignTask: (p) => coordinator.assignTask(p),
  answerDecision: (p) => coordinator.answerDecision(p),
  cancelTask: (p: { taskId: string }) => coordinator.cancelTask(p.taskId),
  pauseTask: (p: { taskId: string }) => coordinator.pauseTask(p.taskId),
  retryTask: (p: { taskId: string }) => coordinator.retryTask(p.taskId),
  acceptCriterion: (p) => coordinator.acceptCriterion(p),
  reviewHunk: (p) => coordinator.reviewHunk(p),
  sendReviewNotes: (p: { taskId: string }) => coordinator.sendReviewNotes(p.taskId),
  exportPatch: (p: { taskId: string }) => coordinator.exportPatch(p.taskId),
  renameTask: (p: { taskId: string; title: string }) => coordinator.store.updateTask(p.taskId, { title: String(p.title).slice(0, 120) }),
  saveWorker: (p) => coordinator.store.saveWorker(p.worker),
  probeConnection: (p: { id: string; live?: boolean }) => coordinator.probeConnection(p.id, Boolean(p.live)),
  hireSquad: (p: { squadId: string; connectionId?: string | null }) => coordinator.hireSquad(String(p.squadId), p.connectionId ? String(p.connectionId) : null),
  accountStatus: (p: { id: string }) => coordinator.accountStatus(String(p.id)),
  accountStatuses: (p: { probe?: boolean }) => coordinator.accountStatuses(Boolean(p.probe)),
  hireRoles: (p: { roles: string[]; connectionId?: string | null }) => coordinator.hireRoles(Array.isArray(p.roles) ? p.roles.map(String) : [], p.connectionId ? String(p.connectionId) : null),
  useConnection: (p: { id: string; scope: 'fixture' | 'all' }) => coordinator.useConnection(String(p.id), p.scope === 'all' ? 'all' : 'fixture'),
  installCommand: (p: { id: string }) => coordinator.installCommand(String(p.id)),
  startLogin: (p: { id: string; option?: string | null }) => coordinator.startLogin(String(p.id), p.option ? String(p.option) : null),
  loginSession: (p: { id: string }) => coordinator.loginSession(String(p.id)),
  cancelLogin: (p: { id: string }) => coordinator.cancelLogin(String(p.id)),
  agentCatalog: () => coordinator.agentCatalog(),
  setAgentEnabled: (p: { id: string; enabled: boolean }) => coordinator.setAgentEnabled(String(p.id), Boolean(p.enabled)),
  setDefaultConnection: (p: { id: string | null }) => coordinator.setDefaultConnection(p.id ? String(p.id) : null),
  setAgentArgs: (p: { id: string; args: string }) => coordinator.setAgentArgs(String(p.id), String(p.args ?? '')),
  installCommandFor: (p: { kind: string }) => coordinator.installCommandFor(String(p.kind)),
  listAccounts: (p: { id: string }) => coordinator.listAccounts(String(p.id)),
  addAccount: (p: { id: string; option?: string | null }) => coordinator.addAccount(String(p.id), p.option ? String(p.option) : null),
  activateAccount: (p: { id: string; accountId: string }) => coordinator.activateAccount(String(p.id), String(p.accountId)),
  renameAccount: (p: { id: string; accountId: string; label: string }) => coordinator.renameAccount(String(p.id), String(p.accountId), String(p.label ?? '')),
  removeAccount: (p: { id: string; accountId: string }) => coordinator.removeAccount(String(p.id), String(p.accountId)),
  githubStatus: () => coordinator.githubStatus(),
  githubLogin: () => coordinator.githubLogin(),
  githubSession: () => coordinator.githubSession(),
  githubCancel: () => coordinator.githubCancel(),
  githubLogout: () => coordinator.githubLogout(),
  githubIssues: (p: { projectId: string; search?: string }) => coordinator.githubIssues(String(p.projectId), String(p.search ?? '')),
  signOut: (p: { id: string }) => coordinator.signOut(String(p.id)),
  saveApiKey: (p: { id: string; key: string }) => coordinator.saveApiKey(String(p.id), String(p.key ?? '')),
  setProviderSecrets: (p: { secrets?: Record<string, string> }) => coordinator.setProviderSecrets(p.secrets ?? {}),
  saveConnection: (p) => coordinator.store.upsertConnection(p.connection),
  setDefaultTeam: (p) => coordinator.store.setSetting('default_team', p.team ?? {}),
  getDefaultTeam: () => coordinator.store.getSetting('default_team', {}),
  activeRules: (p: { projectId: string }) => coordinator.store.activeRules(p.projectId),
  ruleHistory: (p: { id: string }) => coordinator.store.ruleHistory(p.id),
  saveRule: (p) => coordinator.store.saveRule(p.projectId, p.topic, p.rule, p.author ?? 'Owner', p.id),
  retireRule: (p: { id: string }) => coordinator.store.db.prepare('UPDATE playbook_rules SET retired = 1 WHERE id = ?').run(p.id),
  activeCount: () => coordinator.running.size,
  metrics: () => coordinator.metrics(),
  artifactPath: (p: { artifactId: string }) => coordinator.store.getArtifact(p.artifactId)?.path ?? null,
  checkLog: (p: { runId: string }) => coordinator.store.getCheckRun(p.runId)?.logPath ?? null,
  stagingOrigins: () =>
    coordinator.store
      .listTasks()
      .flatMap((t) => coordinator.store.listReceipts(t.id))
      .map((r) => r.url)
      .filter((u): u is string => !!u && u.startsWith('http://127.0.0.1:')),
  // skills & MCP
  listSkills: () => coordinator.skills.list(),
  installSkillGit: (p: { url: string; subpath?: string | null }) => coordinator.skills.installFromGit(String(p.url), p.subpath ? String(p.subpath) : null),
  installSkillFolder: (p: { dir: string }) => coordinator.skills.installFromFolder(String(p.dir)),
  removeSkill: (p: { id: string }) => coordinator.skills.remove(String(p.id)),
  skillsRoot: () => coordinator.skills.root,
  listMcp: () => coordinator.mcpServers(),
  saveMcp: (p) => coordinator.saveMcpServer(p.server),
  removeMcp: (p: { id: string }) => coordinator.removeMcpServer(String(p.id)),
  setLoadout: (p) => coordinator.setLoadout(String(p.workerId), p.loadout),
  // direct agent jobs
  startJob: (p) => coordinator.startJob(p),
  cancelJob: (p: { id: string }) => coordinator.cancelJob(String(p.id)),
  jobDiff: async (p: { id: string }) => {
    const j = coordinator.store.getJob(String(p.id));
    if (!j?.cwd || !j.baseSha || !j.headSha) return { diff: '', files: [] };
    const G = await import('../core/git.ts');
    return { diff: await G.unifiedDiff(j.cwd, j.baseSha, j.headSha), files: await G.diffSummary(j.cwd, j.baseSha, j.headSha) };
  },
  jobLogPath: (p: { id: string }) => coordinator.store.getJob(String(p.id))?.logPath ?? null,
  // terminals
  workspaceDir: (p) => coordinator.workspaceDir(p.scope),
  runShell: (p) => coordinator.runShell(p),
  stopShell: (p: { termId: string }) => coordinator.stopShell(String(p.termId)),
  removeProject: (p: { projectId: string; cleanup?: boolean }) => coordinator.removeProject(String(p.projectId), { cleanup: Boolean(p.cleanup) }),
  discardJob: (p: { id: string; deleteBranch?: boolean }) => coordinator.discardJob(String(p.id), { deleteBranch: p.deleteBranch !== false }),
  exportJobPatch: (p: { id: string }) => coordinator.exportJobPatch(String(p.id)),
  setProfile: (p) => coordinator.setProfile(String(p.workerId), p.profile ?? {}),
  dashboard: () => coordinator.dashboard(),
  // the office
  officeSend: (p) => coordinator.officeSend({ text: String(p.text ?? ''), projectId: p.projectId ? String(p.projectId) : null }),
  officeAnswer: (p) => coordinator.officeAnswer({ messageId: String(p.messageId), answer: String(p.answer ?? '') }),
  officeClear: () => coordinator.clearThread(),
  setWorkspace: (p) => coordinator.setWorkspaceProfile(p.profile ?? {}),
  createWorkspace: (p) => coordinator.createWorkspace(String(p.name ?? '')),
  setCatalog: (p) => coordinator.setCatalog(p.catalog ?? {}),
  setMemory: (p) => coordinator.setMemory(String(p.workerId), Array.isArray(p.notes) ? p.notes.map(String) : []),
  markReviewed: (p) => coordinator.markReviewed(Array.isArray(p.ids) ? p.ids.map(String) : []),
  // app settings
  getAppSettings: () => coordinator.store.getSetting('app_settings', {}),
  setAppSettings: (p) => coordinator.store.setSetting('app_settings', { ...coordinator.store.getSetting<Record<string, unknown>>('app_settings', {}), ...(p.settings ?? {}) }),
  shutdown: async () => {
    await coordinator.shutdown();
    return true;
  },
};

async function handle(msg: { id: number; method: string; params: unknown }) {
  const fn = METHODS[msg.method];
  if (!fn) return port?.postMessage({ type: 'reply', id: msg.id, error: `Unknown method ${msg.method}` });
  try {
    const result = await fn(msg.params ?? {});
    port?.postMessage({ type: 'reply', id: msg.id, result: result === undefined ? null : JSON.parse(JSON.stringify(result)) });
  } catch (e) {
    port?.postMessage({ type: 'reply', id: msg.id, error: (e as Error).message });
  }
}

const ready = coordinator.bootstrap().then(({ recovered }) => {
  port?.postMessage({ type: 'ready', recovered });
});

port?.on('message', (e) => {
  void ready.then(() => handle(e.data));
});

process.on('exit', () => killAllOwned());
