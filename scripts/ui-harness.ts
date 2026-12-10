// Development harness: serves the renderer in a normal browser with an HTTP bridge to a real
// Coordinator. It is not part of the product (the desktop shell never runs an HTTP server for
// its own UI); it exists so the renderer can be exercised and screenshotted without Electron.
// Usage: node scripts/ui-harness.ts [--port 5179] [--data <dir>]
import { createServer } from 'node:http';
import { readFileSync, mkdtempSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { Coordinator } from '../src/core/coordinator.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const port = Number(args[args.indexOf('--port') + 1]) || 5179;
const dataDir = args.includes('--data') ? path.resolve(args[args.indexOf('--data') + 1]!) : mkdtempSync(path.join(os.tmpdir(), 'specwing-harness-'));
const nodePaths = (process.env.SPECWING_HARNESS_NODE_PATH ?? path.join(root, 'node_modules')).split(path.delimiter);
const esbuild = createRequire(path.join(nodePaths[0]!, 'noop.js'))('esbuild');

const built = await esbuild.build({
  entryPoints: [path.join(root, 'src/renderer/src/main.tsx')],
  bundle: true, write: false, format: 'esm', jsx: 'automatic', outdir: '/out', nodePaths, loader: { '.css': 'css' },
  define: { 'process.env.NODE_ENV': '"development"' }, logLevel: 'warning',
});
const js = built.outputFiles.find((f: any) => f.path.endsWith('.js')).text;
const css = built.outputFiles.find((f: any) => f.path.endsWith('.css'))?.text ?? '';

const c = new Coordinator({ dataDir, fixturesRoot: path.join(root, 'fixtures'), sampleTemplate: path.join(root, 'sample', 'storefront'), fixturePaceMs: Number(process.env.SPECWING_PACE ?? 350) });
await c.bootstrap();
const clients = new Set<import('node:http').ServerResponse>();
const send = (type: string, payload: unknown) => {
  for (const r of clients) r.write(`event: ${type}\ndata: ${JSON.stringify(payload)}\n\n`);
};
c.store.listeners.add((e) => send('event', e));
c.opts.onLog = (taskId, chunk, meta) => send('log', { taskId, chunk, ...meta });
c.opts.onJob = (job) => send('job', job);
let ui: Record<string, unknown> = {};

const rpc: Record<string, (...a: any[]) => unknown> = {
  chooseRepository: async () => (process.env.SPECWING_HARNESS_REPO ? c.openProject(process.env.SPECWING_HARNESS_REPO) : null),
  trySample: () => c.createSampleProject(),
  snapshot: () => c.snapshot(),
  eventsAfter: (cur) => c.store.eventsAfter(cur),
  taskDetail: (id) => c.taskDetail(id),
  taskDiff: (id, rev) => c.taskDiff(id, rev),
  assignTask: (i) => c.assignTask(i),
  answerDecision: (i) => c.answerDecision(i),
  cancelTask: (id) => c.cancelTask(id),
  pauseTask: (id) => c.pauseTask(id),
  retryTask: (id) => c.retryTask(id),
  renameTask: (id, title) => c.store.updateTask(id, { title }),
  acceptCriterion: (i) => c.acceptCriterion(i),
  reviewHunk: (i) => c.reviewHunk(i),
  sendReviewNotes: (id) => c.sendReviewNotes(id),
  exportPatch: (id) => c.exportPatch(id),
  saveReport: () => null,
  copyText: () => null,
  artifactImage: (id) => {
    const p = c.store.getArtifact(id)?.path;
    return p && existsSync(p) ? `data:image/png;base64,${readFileSync(p).toString('base64')}` : null;
  },
  checkLog: (id) => {
    const p = c.store.getCheckRun(id)?.logPath;
    return p && existsSync(p) ? readFileSync(p, 'utf8') : '';
  },
  openExternal: () => false,
  showPreview: () => true,
  hidePreview: () => null,
  saveWorker: (w) => c.store.saveWorker({ ...w, id: w.id || `wrk_${Date.now().toString(36)}` }),
  saveConnection: (x) => c.store.upsertConnection(x),
  chooseExecutable: () => null,
  probeConnection: (id, live) => c.probeConnection(id, live),
  getDefaultTeam: () => c.store.getSetting('default_team', {}),
  setDefaultTeam: (t) => c.store.setSetting('default_team', t),
  activeRules: (pid) => c.store.activeRules(pid),
  ruleHistory: (id) => c.store.ruleHistory(id),
  saveRule: (i) => c.store.saveRule(i.projectId, i.topic, i.rule, 'Owner', i.id),
  retireRule: (id) => c.store.db.prepare('UPDATE playbook_rules SET retired = 1 WHERE id = ?').run(id),
  exportMetrics: () => path.join(dataDir, 'metrics.json'),
  loadUiState: () => ui,
  saveUiState: (s) => void (ui = { ...ui, ...s }),
  listSkills: () => c.skills.list(),
  installSkillGit: (url, sub) => c.skills.installFromGit(url, sub),
  installSkillFolder: () => (process.env.SPECWING_HARNESS_SKILLS ? c.skills.installFromFolder(process.env.SPECWING_HARNESS_SKILLS) : null),
  removeSkill: (id) => c.skills.remove(id),
  openSkillsFolder: () => null,
  listMcp: () => c.mcpServers(),
  saveMcp: (m) => c.saveMcpServer(m),
  removeMcp: (id) => c.removeMcpServer(id),
  setLoadout: (w, l) => c.setLoadout(w, l),
  startJob: (i) => c.startJob(i),
  cancelJob: (id) => c.cancelJob(id),
  jobDiff: () => ({ diff: '', files: [] }),
  jobLog: (id) => {
    const p = c.store.getJob(id)?.logPath;
    return p && existsSync(p) ? readFileSync(p, 'utf8') : '';
  },
  runShell: (i) => c.runShell(i),
  stopShell: (id) => c.stopShell(id),
  openSystemTerminal: () => false,
  openFolder: () => false,
  removeProject: (pid, cleanup) => c.removeProject(pid, { cleanup }),
  discardJob: (jid, del) => c.discardJob(jid, { deleteBranch: del }),
  exportJobPatch: (jid) => c.exportJobPatch(jid),
  setProfile: (w, prof) => c.setProfile(w, prof),
  dashboard: () => c.dashboard(),
  officeSend: (i) => c.officeSend(i),
  officeAnswer: (i) => c.officeAnswer(i),
  officeClear: () => c.clearThread(),
  setWorkspace: (p) => c.setWorkspaceProfile(p),
  createWorkspace: (n) => c.createWorkspace(n),
  setCatalog: (cat) => c.setCatalog(cat),
  setMemory: (w, n) => c.setMemory(w, n),
  markReviewed: (ids) => c.markReviewed(ids),
  hireRoles: (roles, conn) => c.hireRoles(roles, conn),
  hireSquad: (sq, conn) => c.hireSquad(sq, conn),
  agentCatalog: () => c.agentCatalog(),
  accountStatuses: (probe) => c.accountStatuses(probe),
  setDefaultConnection: (id) => c.setDefaultConnection(id),
  useConnection: (id, scope) => c.useConnection(id, scope),
  getAppSettings: () => c.store.getSetting('app_settings', {}),
  setAppSettings: (st) => c.store.setSetting('app_settings', { ...c.store.getSetting('app_settings', {}), ...st }),
};

const BRIDGE = `
const call = async (m, ...a) => { const r = await fetch('/rpc', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ m, a }) }); const j = await r.json(); if (j.error) throw new Error(j.error); return j.result; };
const es = new EventSource('/events'); const subs = { event: new Set(), log: new Set(), job: new Set() };
es.addEventListener('event', (e) => subs.event.forEach((f) => f(JSON.parse(e.data))));
es.addEventListener('log', (e) => subs.log.forEach((f) => f(JSON.parse(e.data))));
es.addEventListener('job', (e) => subs.job.forEach((f) => f(JSON.parse(e.data))));
const names = ${JSON.stringify(Object.keys(rpc))};
const api = { version: 'harness', platform: 'web-harness',
  onTaskEvent: (f) => (subs.event.add(f), () => subs.event.delete(f)), onLog: (f) => (subs.log.add(f), () => subs.log.delete(f)),
  onJob: (f) => (subs.job.add(f), () => subs.job.delete(f)),
  onMenu: () => () => {}, onOpenTask: () => () => {}, cancelAttempt: (id) => call('cancelTask', id) };
for (const n of names) if (!api[n]) api[n] = (...a) => call(n, ...a);
window.specwing = api;`;

const HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Specwing (renderer harness)</title><style>${css}</style></head>
<body><div id="root"></div><script>${BRIDGE}</script><script type="module" src="/bundle.js"></script></body></html>`;

createServer(async (req, res) => {
  if (req.url === '/') return res.writeHead(200, { 'content-type': 'text/html' }).end(HTML);
  if (req.url === '/bundle.js') return res.writeHead(200, { 'content-type': 'text/javascript' }).end(js);
  if (req.url === '/events') {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
    res.write(':ok\n\n');
    clients.add(res);
    req.on('close', () => clients.delete(res));
    return;
  }
  if (req.url === '/rpc' && req.method === 'POST') {
    let body = '';
    for await (const ch of req) body += ch;
    const { m, a } = JSON.parse(body);
    try {
      const result = await rpc[m]!(...(a ?? []));
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ result: result === undefined ? null : result }));
    } catch (e) {
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ error: (e as Error).message }));
    }
    return;
  }
  res.writeHead(404).end();
}).listen(port, '127.0.0.1', () => console.log(`Renderer harness on http://127.0.0.1:${port} · data ${dataDir}`));
