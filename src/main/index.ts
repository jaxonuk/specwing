import {
  app, BrowserWindow, Menu, Tray, Notification, dialog, ipcMain, shell, clipboard, nativeImage, utilityProcess, session, safeStorage, powerSaveBlocker,
  WebContentsView, type IpcMainInvokeEvent, type UtilityProcess, type MenuItemConstructorOptions,
} from 'electron';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import type { MenuCommand, UiState, WorkspaceScope } from '../shared/api';
import { which } from '../core/proc.ts';
import { AGENT_CLI_BY_ID } from '../shared/agents.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const isDev = !app.isPackaged && !!process.env.ELECTRON_RENDERER_URL;
const resources = app.isPackaged ? process.resourcesPath : path.resolve(here, '..', '..');
const dataDir = path.join(app.getPath('userData'), 'data');
const uiStateFile = path.join(app.getPath('userData'), 'ui-state.json');
const keysFile = path.join(app.getPath('userData'), 'provider-keys.json');
const KEY_KINDS = ['claude', 'gemini']; // Codex keeps its own key store (codex login --with-api-key)

let win: BrowserWindow | null = null;
let splash: BrowserWindow | null = null;
let tray: Tray | null = null;
let preview: WebContentsView | null = null;
let worker: UtilityProcess | null = null;
let quitting = false;
let workerRestarts = 0;
const activeTasks = new Set<string>();
const runningJobs = new Set<string>();
let keepAwake: 'on' | 'agent' | 'off' = 'agent';
let awakeId: number | null = null;
const pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();
let nextId = 1;

// ---------------------------------------------------------------- single instance
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => showWindow());
}

// ---------------------------------------------------------------- coordinator utility process
function startWorker() {
  mkdirSync(dataDir, { recursive: true });
  worker = utilityProcess.fork(path.join(here, 'worker.js'), [
    '--data-dir', dataDir,
    '--fixtures', path.join(resources, 'fixtures'),
    '--sample', path.join(resources, 'sample', 'storefront'),
  ], { serviceName: 'Specwing coordinator', stdio: 'pipe' });
  worker.stdout?.on('data', (d) => process.stdout.write(`[coordinator] ${d}`));
  worker.stderr?.on('data', (d) => process.stderr.write(`[coordinator] ${d}`));
  worker.on('message', (msg: any) => {
    if (msg.type === 'reply') {
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) p?.reject(new Error(msg.error));
      else p?.resolve(msg.result);
    } else if (msg.type === 'event') {
      trackActivity(msg.event);
      broadcast('sw:event', msg.event);
    } else if (msg.type === 'log') {
      broadcast('sw:log', { taskId: msg.taskId, chunk: msg.chunk, workerId: msg.workerId, jobId: msg.jobId, termId: msg.termId });
    } else if (msg.type === 'job') {
      if (msg.job?.status === 'running') runningJobs.add(msg.job.id);
      else runningJobs.delete(msg.job?.id);
      updateAwake();
      broadcast('sw:job', msg.job);
    } else if (msg.type === 'notify') {
      notify(msg.taskId, msg.title, msg.body);
    } else if (msg.type === 'ready') {
      splashProgress(7, 'Loading workspace');
      void pushSecrets();
      void rpc('snapshot').then((s) => {
        for (const t of s.tasks) if (isActive(t.status)) activeTasks.add(t.id);
        updateTray();
      });
    }
  });
  worker.on('exit', (code) => {
    for (const p of pending.values()) p.reject(new Error('The coordinator stopped. Specwing is restarting it.'));
    pending.clear();
    worker = null;
    if (!quitting && workerRestarts < 3) {
      workerRestarts++;
      console.error(`Coordinator exited with ${code}; restarting (recovery will reconcile interrupted work).`);
      startWorker();
    }
  });
}

function rpc<T = any>(method: string, params: unknown = {}): Promise<T> {
  if (!worker) return Promise.reject(new Error('The coordinator is not running.'));
  const id = nextId++;
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve, reject });
    worker!.postMessage({ id, method, params });
  });
}

const ACTIVE = new Set(['queued', 'reading', 'defining', 'planning', 'implementing', 'verifying', 'repairing', 'reviewing', 'delivering']);
const isActive = (s: string) => ACTIVE.has(s);

function trackActivity(e: { taskId: string; kind: string; data: any }) {
  if (e.kind !== 'status' || !e.data?.status) return;
  if (isActive(e.data.status)) activeTasks.add(e.taskId);
  else activeTasks.delete(e.taskId);
  updateTray();
  updateAwake();
}

/** Keep the computer awake: always, only while agents work, or never. The lid and power button still follow the OS. */
function updateAwake() {
  const want = keepAwake === 'on' || (keepAwake === 'agent' && activeTasks.size + runningJobs.size > 0);
  if (want && awakeId === null) awakeId = powerSaveBlocker.start('prevent-app-suspension');
  if (!want && awakeId !== null) {
    powerSaveBlocker.stop(awakeId);
    awakeId = null;
  }
}

function broadcast(channel: string, payload: unknown) {
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send(channel, payload);
}

// ---------------------------------------------------------------- window
function rendererUrl(): string {
  return isDev ? process.env.ELECTRON_RENDERER_URL! : `file://${path.join(here, '..', 'renderer', 'index.html').replace(/\\/g, '/')}`;
}

function isTrustedSender(e: IpcMainInvokeEvent): boolean {
  const frame = e.senderFrame;
  if (!frame || !win || e.sender !== win.webContents || frame !== win.webContents.mainFrame) return false;
  const url = frame.url;
  if (isDev) return url.startsWith(process.env.ELECTRON_RENDERER_URL!);
  return url.startsWith('file://') && decodeURIComponent(url).replace(/\\/g, '/').includes('/renderer/index.html');
}

function loadUi(): Partial<UiState> & { bounds?: Electron.Rectangle } {
  try {
    return JSON.parse(readFileSync(uiStateFile, 'utf8'));
  } catch {
    return {};
  }
}
function saveUi(patch: Record<string, unknown>) {
  writeFileSync(uiStateFile, JSON.stringify({ ...loadUi(), ...patch }, null, 2));
}

function createWindow() {
  const ui = loadUi();
  win = new BrowserWindow({
    width: ui.bounds?.width ?? 1440,
    height: ui.bounds?.height ?? 900,
    x: ui.bounds?.x,
    y: ui.bounds?.y,
    minWidth: 1024,
    minHeight: 640,
    title: 'Specwing',
    backgroundColor: '#101216',
    show: false,
    // Dark, brand-coloured title bar: the renderer draws the top bar; Windows keeps native caption buttons.
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'hidden',
    ...(process.platform === 'darwin' ? {} : { titleBarOverlay: { color: '#101216', symbolColor: '#ABB3C0', height: 40 } }),
    icon: path.join(resources, 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(here, '..', 'preload', 'index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
    },
  });
  win.once('ready-to-show', () => {
    if (splash && !splash.isDestroyed()) void finishSplash();
    else win?.show();
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.on('close', (e) => {
    if (win) saveUi({ bounds: win.getNormalBounds() });
    if (!quitting && activeTasks.size > 0) {
      e.preventDefault();
      win?.hide();
      const ui2 = loadUi();
      if (!ui2.trayExplained) {
        saveUi({ trayExplained: true });
        new Notification({
          title: 'Specwing is still working',
          body: `${activeTasks.size} task(s) keep running in the tray. Use Quit from the tray menu to stop them.`,
        }).show();
      }
    }
  });
  win.on('closed', () => {
    win = null;
    preview = null;
  });
  void win.loadURL(rendererUrl());
}

// ---------------------------------------------------------------- splash
const SPLASH_FILE = path.join(resources, 'build', 'splash', 'specwing-loading.html');

function createSplash() {
  if (loadUi().showSplash === false || !existsSync(SPLASH_FILE)) return;
  splash = new BrowserWindow({
    width: 640, height: 400, frame: false, resizable: false, movable: true, show: false, center: true,
    backgroundColor: '#101216', title: 'Specwing', icon: path.join(resources, 'build', 'icon.png'),
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  splash.webContents.on('will-navigate', (e) => e.preventDefault());
  splash.once('ready-to-show', () => splash?.show());
  splash.on('closed', () => (splash = null));
  void splash.loadFile(SPLASH_FILE, { query: { demo: '0' } }).then(() => {
    void splash?.webContents.executeJavaScript(`SpecwingSplash.setVersion('v${app.getVersion()}')`).catch(() => undefined);
    splashProgress(3, 'Starting coordinator');
  });
  // Never hold the app hostage: show the main window after 12 s whatever happens.
  setTimeout(() => void finishSplash(), 12_000);
}

function splashProgress(step: number, label: string) {
  if (!splash || splash.isDestroyed()) return;
  void splash.webContents.executeJavaScript(`SpecwingSplash.setProgress(${step}, 12, ${JSON.stringify(label)})`).catch(() => undefined);
}

let splashDone = false;
async function finishSplash() {
  if (splashDone) return;
  splashDone = true;
  if (splash && !splash.isDestroyed()) {
    await splash.webContents.executeJavaScript('SpecwingSplash.done()').catch(() => undefined);
    win?.show();
    splash.close();
  } else {
    win?.show();
  }
}

// ---------------------------------------------------------------- terminals & folders
async function scopeDir(scope: unknown): Promise<string | null> {
  const sc = scope as WorkspaceScope;
  if (!sc || !['task', 'job', 'project'].includes(sc.kind)) throw new Error('Invalid workspace');
  return rpc('workspaceDir', { scope: { kind: sc.kind, id: id(sc.id) } });
}

/** Open the owner's own terminal in a folder Specwing knows (never a path from the renderer). */
async function openSystemTerminal(dir: string): Promise<boolean> {
  const pref = ((await rpc('getAppSettings').catch(() => ({}))) as { systemTerminal?: string }).systemTerminal ?? 'auto';
  const opts = { cwd: dir, detached: true, stdio: 'ignore' as const, windowsHide: false };
  try {
    if (process.platform === 'win32') {
      const wt = which('wt.exe');
      if ((pref === 'auto' || pref === 'wt') && wt) spawn(wt, ['-d', '.'], opts).unref();
      else if (pref === 'cmd') spawn(process.env.ComSpec ?? 'cmd.exe', ['/k'], opts).unref();
      else spawn(which('pwsh.exe') ?? 'powershell.exe', ['-NoExit', '-NoLogo'], opts).unref();
    } else if (process.platform === 'darwin') {
      spawn('open', ['-a', 'Terminal', dir], opts).unref();
    } else {
      const term = which('x-terminal-emulator') ?? which('gnome-terminal') ?? which('konsole') ?? which('xterm');
      if (!term) return false;
      spawn(term, [], opts).unref();
    }
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- provider sign-in & API keys

/** API keys encrypted with the OS keychain (DPAPI on Windows, Keychain on macOS, libsecret on Linux). */
function loadKeys(): Record<string, string> {
  if (!existsSync(keysFile) || !safeStorage.isEncryptionAvailable()) return {};
  try {
    const raw = JSON.parse(readFileSync(keysFile, 'utf8')) as Record<string, string>;
    return Object.fromEntries(Object.entries(raw).filter(([k]) => KEY_KINDS.includes(k)).map(([k, v]) => [k, safeStorage.decryptString(Buffer.from(v, 'base64'))]));
  } catch {
    return {};
  }
}

function storeKey(kind: string, key: string | null) {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('This computer has no OS keychain available, so Specwing cannot store API keys safely. Set the environment variable instead.');
  let raw: Record<string, string> = {};
  try {
    raw = existsSync(keysFile) ? JSON.parse(readFileSync(keysFile, 'utf8')) : {};
  } catch {
    raw = {};
  }
  if (key) raw[kind] = safeStorage.encryptString(key).toString('base64');
  else delete raw[kind];
  writeFileSync(keysFile, JSON.stringify(raw), { mode: 0o600 });
}

async function pushSecrets() {
  await rpc('setProviderSecrets', { secrets: loadKeys() }).catch(() => undefined);
}

const shq = (a: string) => (/^[\w@%+=:,./\\-]+$/.test(a) ? a : `'${a.replace(/'/g, `'\\''`)}'`);
const cmdq = (a: string) => (/^[\w@%+=:,./\\-]+$/.test(a) ? a : `"${a.replace(/"/g, '""')}"`);

/** Run a vendor login command in a visible terminal so its browser SSO and prompts work normally. argv comes from the coordinator. */
function openCommandTerminal(argv: string[], title: string, env: Record<string, string> = {}): boolean {
  const opts = { cwd: os.homedir(), detached: true, stdio: 'ignore' as const, windowsHide: false };
  try {
    if (process.platform === 'win32') {
      const sets = Object.entries(env).map(([k, v]) => `set "${k}=${v.replace(/"/g, '')}" && `).join('');
      const line = `title ${title.replace(/[&|<>^"]/g, '')} && ${sets}${argv.map(cmdq).join(' ')}`;
      spawn(process.env.ComSpec ?? 'cmd.exe', ['/d', '/s', '/k', `"${line}"`], { ...opts, windowsVerbatimArguments: true }).unref();
    } else if (process.platform === 'darwin') {
      const envs = Object.entries(env).map(([k, v]) => `${k}=${shq(v)} `).join('');
      const line = (envs ? `env ${envs}` : '') + argv.map(shq).join(' ').replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      spawn('osascript', ['-e', `tell application "Terminal" to do script "${line}"`, '-e', 'tell application "Terminal" to activate'], opts).unref();
    } else {
      const term = which('x-terminal-emulator') ?? which('gnome-terminal') ?? which('konsole') ?? which('xterm');
      if (!term) return false;
      const full = Object.keys(env).length ? ['env', ...Object.entries(env).map(([k, v]) => `${k}=${v}`), ...argv] : argv;
      spawn(term, path.basename(term) === 'gnome-terminal' ? ['--', ...full] : ['-e', ...full], opts).unref();
    }
    return true;
  } catch {
    return false;
  }
}

/** Open a terminal for a vendor login, or pass an in-app sign-in session through to the renderer. */
function loginResult(r: { mode: 'inline'; session: unknown } | { mode: 'terminal'; command: { argv: string[]; env?: Record<string, string>; title: string; hint: string } }) {
  if (r.mode === 'inline') return { mode: 'inline', opened: true, session: r.session, hint: '', command: '' };
  const opened = openCommandTerminal(r.command.argv, r.command.title, r.command.env ?? {});
  return { mode: 'terminal', opened, hint: r.command.hint, command: r.command.argv.map(cmdq).join(' ') };
}

function showWindow() {
  if (!win) createWindow();
  if (win?.isMinimized()) win.restore();
  win?.show();
  win?.focus();
}

// ---------------------------------------------------------------- tray, notifications, menus
function updateTray() {
  if (!tray) return;
  const n = activeTasks.size;
  tray.setToolTip(n ? `Specwing · ${n} task${n === 1 ? '' : 's'} working` : 'Specwing');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: n ? `${n} task${n === 1 ? '' : 's'} working` : 'No active tasks', enabled: false },
    { type: 'separator' },
    { label: 'Open Specwing', click: showWindow },
    { label: 'Quit Specwing', click: () => void quit() },
  ]));
}

let notificationsOn = true;
function notify(taskId: string, title: string, body: string) {
  if (!Notification.isSupported() || !notificationsOn) return;
  const n = new Notification({ title, body, silent: false });
  n.on('click', () => {
    showWindow();
    win?.webContents.send('sw:open-task', taskId);
  });
  n.show();
}

function menuSend(cmd: MenuCommand) {
  showWindow();
  win?.webContents.send('sw:menu', cmd);
}

function buildMenu() {
  const template: MenuItemConstructorOptions[] = [
    {
      label: '&File',
      submenu: [
        { label: 'Open Repository…', accelerator: 'CmdOrCtrl+O', click: () => menuSend('open-repository') },
        { label: 'Try Sample Ticket', click: () => menuSend('try-sample') },
        { label: 'Assign Task…', accelerator: 'CmdOrCtrl+N', click: () => menuSend('new-task') },
        { type: 'separator' },
        { label: 'Quit Specwing', accelerator: 'CmdOrCtrl+Q', click: () => void quit() },
      ],
    },
    { label: '&Edit', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
    {
      label: '&Go',
      submenu: [
        { label: 'Command Palette…', accelerator: 'CmdOrCtrl+K', click: () => menuSend('command-palette') },
        { label: 'Next Decision', accelerator: 'CmdOrCtrl+J', click: () => menuSend('next-decision') },
        { label: 'Current Diff', accelerator: 'CmdOrCtrl+D', click: () => menuSend('current-diff') },
        { label: 'Latest Handoff', accelerator: 'CmdOrCtrl+Shift+H', click: () => menuSend('latest-handoff') },
        { label: 'Dashboard', accelerator: 'CmdOrCtrl+0', click: () => menuSend('show-dashboard') },
        { label: 'Inbox', accelerator: 'CmdOrCtrl+1', click: () => menuSend('show-inbox') },
        { label: 'Studio', accelerator: 'CmdOrCtrl+2', click: () => menuSend('show-studio') },
        { label: 'Agents', accelerator: 'CmdOrCtrl+Shift+T', click: () => menuSend('show-team') },
        { label: 'Skills & MCP', accelerator: 'CmdOrCtrl+3', click: () => menuSend('show-skills') },
        { label: 'Quick Actions…', accelerator: 'CmdOrCtrl+Shift+A', click: () => menuSend('quick-actions') },
        { type: 'separator' },
        { label: 'Toggle Terminal', accelerator: 'CmdOrCtrl+`', click: () => menuSend('toggle-terminal') },
        { label: 'Settings', accelerator: 'CmdOrCtrl+,', click: () => menuSend('show-settings') },
      ],
    },
    { label: '&View', submenu: [{ role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }, ...(isDev ? [{ role: 'toggleDevTools' } as MenuItemConstructorOptions] : [])] },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ---------------------------------------------------------------- IPC (validated)
const str = (v: unknown, max = 20_000): string => {
  if (typeof v !== 'string' || v.length > max) throw new Error('Invalid input');
  return v;
};
const id = (v: unknown): string => {
  const s = str(v, 80);
  if (!/^[a-z]{2,5}_[a-z0-9_]+$/i.test(s)) throw new Error('Invalid identifier');
  return s;
};
const bool = (v: unknown) => v === true;
const strList = (v: unknown, max = 40) => (Array.isArray(v) ? v.slice(0, max).map((x) => str(x, 60)) : []);

function handle(channel: string, fn: (...args: any[]) => unknown) {
  ipcMain.handle(`sw:${channel}`, async (e, ...args) => {
    if (!isTrustedSender(e)) throw new Error('Rejected: untrusted sender');
    return fn(...args);
  });
}

async function allowedExternal(url: string): Promise<boolean> {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.protocol === 'https:' && u.hostname === 'github.com') return true;
  if (u.protocol === 'http:' && u.hostname === '127.0.0.1') {
    const origins: string[] = await rpc('stagingOrigins');
    return origins.some((o) => new URL(o).origin === u.origin);
  }
  return false;
}

async function artifactFile(artifactId: string): Promise<string | null> {
  const p: string | null = await rpc('artifactPath', { artifactId });
  if (!p) return null;
  const resolved = path.resolve(p);
  if (!resolved.startsWith(path.resolve(dataDir) + path.sep)) return null; // only files Specwing wrote
  return existsSync(resolved) ? resolved : null;
}

function registerIpc() {
  handle('chooseRepository', async () => {
    const r = await dialog.showOpenDialog(win!, { title: 'Open repository', properties: ['openDirectory'] });
    if (r.canceled || !r.filePaths[0]) return null;
    return rpc('openProject', { dir: r.filePaths[0] });
  });
  handle('trySample', () => rpc('createSampleProject'));
  handle('snapshot', () => rpc('snapshot'));
  handle('eventsAfter', (cursor: unknown) => rpc('eventsAfter', { cursor: Number(cursor) || 0 }));
  handle('taskDetail', (taskId: unknown) => rpc('taskDetail', { taskId: id(taskId) }));
  handle('taskDiff', (taskId: unknown, revision: unknown) =>
    rpc('taskDiff', { taskId: id(taskId), revision: revision === undefined ? undefined : str(revision, 64).replace(/[^0-9a-f]/gi, '') }));
  handle('assignTask', (input: any) => {
    const target = str(input?.target, 20);
    if (!['pull_request', 'local_patch', 'staging'].includes(target)) throw new Error('Unknown delivery target');
    return rpc('assignTask', {
      projectId: id(input.projectId), brief: str(input.brief ?? ''), issueUrl: input.issueUrl ? str(input.issueUrl, 500) : null,
      title: input.title ? str(input.title, 200) : null, target, idempotencyKey: str(input.idempotencyKey, 100),
      maxRepairRounds: Math.max(0, Math.min(5, Number(input.maxRepairRounds ?? 2))),
      workerOverrides: input.workerOverrides && typeof input.workerOverrides === 'object'
        ? Object.fromEntries(Object.entries(input.workerOverrides).filter(([, v]) => typeof v === 'string' && v).map(([k, v]) => [str(k, 30), id(v)]))
        : undefined,
      skills: strList(input.skills, 20), mcp: strList(input.mcp, 20), quickAction: input.quickAction ? str(input.quickAction, 40) : null,
    });
  });
  handle('answerDecision', (input: any) => rpc('answerDecision', { decisionId: id(input?.decisionId), answer: str(input?.answer, 2000), saveAsRule: bool(input?.saveAsRule) }));
  handle('cancelTask', (taskId: unknown) => rpc('cancelTask', { taskId: id(taskId) }));
  handle('pauseTask', (taskId: unknown) => rpc('pauseTask', { taskId: id(taskId) }));
  handle('retryTask', (taskId: unknown) => rpc('retryTask', { taskId: id(taskId) }));
  handle('renameTask', (taskId: unknown, title: unknown) => rpc('renameTask', { taskId: id(taskId), title: str(title, 200) }));
  handle('acceptCriterion', (i: any) => rpc('acceptCriterion', { taskId: id(i?.taskId), criterionId: str(i?.criterionId, 20), by: str(i?.by ?? 'Owner', 100), reason: str(i?.reason, 2000) }));
  handle('reviewHunk', (i: any) => rpc('reviewHunk', { taskId: id(i?.taskId), file: str(i?.file, 500), hunkHeader: str(i?.hunkHeader, 500), lineText: str(i?.lineText, 2000), body: str(i?.body, 4000) }));
  handle('sendReviewNotes', (taskId: unknown) => rpc('sendReviewNotes', { taskId: id(taskId) }));
  handle('exportPatch', async (taskId: unknown) => {
    const src: string = await rpc('exportPatch', { taskId: id(taskId) });
    const r = await dialog.showSaveDialog(win!, { title: 'Save patch', defaultPath: path.basename(src), filters: [{ name: 'Patch', extensions: ['patch'] }] });
    if (r.canceled || !r.filePath) return null;
    copyFileSync(src, r.filePath);
    return r.filePath;
  });
  handle('saveReport', async (taskId: unknown) => {
    const d = await rpc('taskDetail', { taskId: id(taskId) });
    const r = await dialog.showSaveDialog(win!, { title: 'Save delivery report', defaultPath: 'specwing-report.md', filters: [{ name: 'Markdown', extensions: ['md'] }] });
    if (r.canceled || !r.filePath) return null;
    writeFileSync(r.filePath, d.reportMarkdown);
    return r.filePath;
  });
  handle('copyText', (text: unknown) => clipboard.writeText(str(text, 200_000)));
  handle('artifactImage', async (artifactId: unknown) => {
    const f = await artifactFile(id(artifactId));
    if (!f || !/\.png$/i.test(f)) return null;
    return `data:image/png;base64,${readFileSync(f).toString('base64')}`;
  });
  handle('checkLog', async (runId: unknown) => {
    const p: string | null = await rpc('checkLog', { runId: id(runId) });
    if (!p || !path.resolve(p).startsWith(path.resolve(dataDir) + path.sep) || !existsSync(p)) return '';
    return readFileSync(p, 'utf8').slice(-400_000);
  });
  handle('openExternal', async (url: unknown) => {
    const u = str(url, 2000);
    if (!(await allowedExternal(u))) return false;
    await shell.openExternal(u);
    return true;
  });
  handle('showPreview', async (input: any) => {
    const url = str(input?.url, 2000);
    if (!(await allowedExternal(url)) || !url.startsWith('http://127.0.0.1')) return false;
    const b = input?.bounds ?? {};
    const bounds = { x: Math.round(Number(b.x)), y: Math.round(Number(b.y)), width: Math.max(0, Math.round(Number(b.width))), height: Math.max(0, Math.round(Number(b.height))) };
    ensurePreview(new URL(url).origin);
    preview!.setBounds(bounds);
    if (preview!.webContents.getURL() !== url) await preview!.webContents.loadURL(url);
    return true;
  });
  handle('hidePreview', () => {
    if (preview && win) {
      win.contentView.removeChildView(preview);
      preview.webContents.close();
      preview = null;
    }
  });
  handle('saveWorker', (w: any) => {
    if (!w || typeof w !== 'object') throw new Error('Invalid worker');
    const worker = {
      id: w.id ? id(w.id) : `wrk_${Date.now().toString(36)}`, name: str(w.name, 80), role: str(w.role, 30), instructions: str(w.instructions, 8000),
      connectionId: id(w.connectionId), model: w.model ? str(w.model, 100) : null, active: bool(w.active), archived: bool(w.archived),
      operations: (Array.isArray(w.operations) ? w.operations : []).map((o: unknown) => str(o, 20)), projectScope: Array.isArray(w.projectScope) ? w.projectScope.map(id) : null, version: 0,
    };
    return rpc('saveWorker', { worker });
  });
  handle('saveConnection', (c: any) => rpc('saveConnection', {
    connection: { ...c, id: id(c?.id), label: str(c?.label, 100), concurrency: Math.max(1, Math.min(8, Number(c?.concurrency) || 1)), executable: c?.executable ? str(c.executable, 1000) : null },
  }));
  handle('chooseExecutable', async (connectionId: unknown) => {
    const cid = id(connectionId);
    const r = await dialog.showOpenDialog(win!, {
      title: 'Choose the CLI executable', properties: ['openFile'],
      filters: process.platform === 'win32' ? [{ name: 'Programs', extensions: ['exe', 'cmd', 'js', 'mjs'] }] : [],
    });
    if (r.canceled || !r.filePaths[0]) return null;
    const snap = await rpc('snapshot');
    const conn = snap.connections.find((c: any) => c.id === cid);
    if (!conn) return null;
    await rpc('saveConnection', { connection: { ...conn, executable: r.filePaths[0] } });
    return (await rpc('probeConnection', { id: cid })).connection;
  });
  handle('probeConnection', (cid: unknown, live: unknown) => rpc('probeConnection', { id: id(cid), live: bool(live) }));
  handle('getDefaultTeam', () => rpc('getDefaultTeam'));
  handle('hireSquad', (squadId: unknown, connectionId: unknown) => rpc('hireSquad', { squadId: str(squadId, 30), connectionId: connectionId ? id(connectionId) : null }));
  // ---- accounts (vendor sign-in)
  handle('accountStatuses', (probe: unknown) => rpc('accountStatuses', { probe: bool(probe) }));
  handle('hireRoles', (roles: unknown, connectionId: unknown) => rpc('hireRoles', { roles: strList(roles, 30), connectionId: connectionId ? id(connectionId) : null }));
  handle('useConnection', (cid: unknown, scope: unknown) => rpc('useConnection', { id: id(cid), scope: scope === 'all' ? 'all' : 'fixture' }));
  handle('installCli', async (cid: unknown) => {
    const cmd: { argv: string[]; label: string; note: string } = await rpc('installCommand', { id: id(cid) });
    return { opened: openCommandTerminal(cmd.argv, `Specwing · ${cmd.label}`), command: cmd.argv.map(cmdq).join(' ') };
  });
  handle('loginSession', (cid: unknown) => rpc('loginSession', { id: id(cid) }));
  handle('cancelLogin', (cid: unknown) => rpc('cancelLogin', { id: id(cid) }));
  handle('openLoginPage', async (cid: unknown) => {
    const s: { url: string | null } | null = await rpc('loginSession', { id: id(cid) });
    if (!s?.url) return false;
    const u = new URL(s.url);
    if (u.protocol !== 'https:' || !/^(auth\.openai\.com|chatgpt\.com|claude\.ai|console\.anthropic\.com|platform\.claude\.com|accounts\.google\.com|github\.com)$/i.test(u.hostname)) return false;
    await shell.openExternal(u.toString());
    return true;
  });
  handle('accountStatus', (cid: unknown) => rpc('accountStatus', { id: id(cid) }));
  handle('signIn', async (cid: unknown, option: unknown) => {
    return loginResult(await rpc('startLogin', { id: id(cid), option: option ? str(option, 30) : null }));
  });
  handle('addAccount', async (cid: unknown, option: unknown) => {
    const r = await rpc('addAccount', { id: id(cid), option: option ? str(option, 30) : null });
    return { accountId: r.accountId, ...loginResult(r) };
  });
  handle('listAccounts', (cid: unknown) => rpc('listAccounts', { id: id(cid) }));
  handle('activateAccount', (cid: unknown, aid: unknown) => rpc('activateAccount', { id: id(cid), accountId: aid === 'system' ? 'system' : id(aid) }));
  handle('renameAccount', (cid: unknown, aid: unknown, label: unknown) => rpc('renameAccount', { id: id(cid), accountId: id(aid), label: str(label, 40) }));
  handle('removeAccount', (cid: unknown, aid: unknown) => rpc('removeAccount', { id: id(cid), accountId: id(aid) }));
  // ---- agent CLI catalog
  const cliId = (v: unknown) => {
    const s = str(v, 30);
    if (!AGENT_CLI_BY_ID[s]) throw new Error('Unknown agent CLI');
    return s;
  };
  handle('agentCatalog', () => rpc('agentCatalog'));
  handle('setAgentEnabled', (aid: unknown, en: unknown) => rpc('setAgentEnabled', { id: cliId(aid), enabled: bool(en) }));
  handle('setDefaultConnection', (cid: unknown) => rpc('setDefaultConnection', { id: cid ? id(cid) : null }));
  handle('setAgentArgs', (aid: unknown, args: unknown) => rpc('setAgentArgs', { id: cliId(aid), args: str(args ?? '', 400) }));
  handle('installAgentCli', async (aid: unknown) => {
    const cmd: { argv: string[]; label: string } = await rpc('installCommandFor', { kind: cliId(aid) });
    return { opened: openCommandTerminal(cmd.argv, `Specwing · ${cmd.label}`), command: cmd.argv.map(cmdq).join(' ') };
  });
  handle('openAgentSite', async (aid: unknown) => {
    const site = AGENT_CLI_BY_ID[cliId(aid)]!.site;
    if (!site.startsWith('https://')) return false;
    await shell.openExternal(site);
    return true;
  });
  // ---- GitHub
  handle('githubStatus', () => rpc('githubStatus'));
  handle('githubLogin', () => rpc('githubLogin'));
  handle('githubSession', () => rpc('githubSession'));
  handle('githubCancel', () => rpc('githubCancel'));
  handle('githubLogout', () => rpc('githubLogout'));
  handle('githubOpenPage', async () => {
    const s: { url: string | null } | null = await rpc('githubSession');
    if (!s?.url || !/^https:\/\/github\.com\//.test(s.url)) return false;
    await shell.openExternal(s.url);
    return true;
  });
  handle('githubInstall', async () => {
    const st: { install: { command: string[] } | null } = await rpc('githubStatus');
    if (!st.install) {
      await shell.openExternal('https://cli.github.com/');
      return { opened: true, command: '' };
    }
    return { opened: openCommandTerminal(st.install.command, 'Specwing · Install GitHub CLI'), command: st.install.command.join(' ') };
  });
  handle('githubIssues', (pid: unknown, q: unknown) => rpc('githubIssues', { projectId: id(pid), search: str(q ?? '', 200) }));
  handle('signOut', (cid: unknown) => rpc('signOut', { id: id(cid) }));
  handle('saveApiKey', async (cid: unknown, key: unknown) => {
    const k = str(key, 500).trim();
    if (!/^[\x21-\x7e]{8,500}$/.test(k)) throw new Error('That does not look like an API key.');
    const snap = await rpc('snapshot');
    const conn = snap.connections.find((c: any) => c.id === id(cid));
    if (!conn) throw new Error('Unknown connection');
    if (conn.kind === 'codex') return rpc('saveApiKey', { id: conn.id, key: k });
    if (!KEY_KINDS.includes(conn.kind)) throw new Error(`${conn.label} signs in with the vendor's own flow only.`);
    storeKey(conn.kind, k);
    await pushSecrets();
    return rpc('accountStatus', { id: conn.id });
  });
  handle('clearApiKey', async (cid: unknown) => {
    const snap = await rpc('snapshot');
    const conn = snap.connections.find((c: any) => c.id === id(cid));
    if (!conn) throw new Error('Unknown connection');
    if (KEY_KINDS.includes(conn.kind)) storeKey(conn.kind, null);
    await pushSecrets();
    return rpc('accountStatus', { id: conn.id });
  });
  handle('setDefaultTeam', (team: any) => rpc('setDefaultTeam', { team: Object.fromEntries(Object.entries(team ?? {}).map(([k, v]) => [str(k, 30), id(v)])) }));
  handle('activeRules', (projectId: unknown) => rpc('activeRules', { projectId: id(projectId) }));
  handle('ruleHistory', (rid: unknown) => rpc('ruleHistory', { id: id(rid) }));
  handle('saveRule', (i: any) => rpc('saveRule', { projectId: id(i?.projectId), topic: str(i?.topic, 200), rule: str(i?.rule, 4000), id: i?.id ? id(i.id) : undefined }));
  handle('retireRule', (rid: unknown) => rpc('retireRule', { id: id(rid) }));
  handle('exportMetrics', async () => {
    const m = await rpc('metrics');
    const r = await dialog.showSaveDialog(win!, { title: 'Export pilot metrics', defaultPath: 'specwing-metrics.json', filters: [{ name: 'JSON', extensions: ['json'] }] });
    if (r.canceled || !r.filePath) return null;
    writeFileSync(r.filePath, JSON.stringify(m, null, 2));
    return r.filePath;
  });
  // ---- skills & MCP
  const skillId = (v: unknown) => {
    const s = str(v, 60);
    if (!/^[a-z0-9][a-z0-9_-]{0,59}$/i.test(s)) throw new Error('Invalid skill id');
    return s;
  };
  handle('listSkills', () => rpc('listSkills'));
  handle('installSkillGit', (url: unknown, subpath: unknown) => rpc('installSkillGit', { url: str(url, 500), subpath: subpath ? str(subpath, 300) : null }));
  handle('installSkillFolder', async () => {
    const r = await dialog.showOpenDialog(win!, { title: 'Choose a skill folder (contains SKILL.md)', properties: ['openDirectory'] });
    if (r.canceled || !r.filePaths[0]) return null;
    return rpc('installSkillFolder', { dir: r.filePaths[0] });
  });
  handle('removeSkill', (sid: unknown) => rpc('removeSkill', { id: skillId(sid) }));
  handle('openSkillsFolder', async () => {
    const root: string = await rpc('skillsRoot');
    await shell.openPath(root);
  });
  handle('listMcp', () => rpc('listMcp'));
  handle('saveMcp', (m: any) => rpc('saveMcp', {
    server: {
      id: str(m?.id, 60), label: str(m?.label ?? m?.id, 80), command: str(m?.command, 400), args: Array.isArray(m?.args) ? m.args.slice(0, 40).map((a: unknown) => str(a, 400)) : [],
      env: Object.fromEntries(Object.entries(m?.env ?? {}).slice(0, 30).map(([k, v]) => [str(k, 80), str(v, 4000)])),
      enabled: bool(m?.enabled), preset: m?.preset ? str(m.preset, 60) : null, description: m?.description ? str(m.description, 300) : '',
    },
  }));
  handle('removeMcp', (mid: unknown) => rpc('removeMcp', { id: str(mid, 60) }));
  handle('setLoadout', (wid: unknown, l: any) => rpc('setLoadout', { workerId: id(wid), loadout: { skills: strList(l?.skills), mcp: strList(l?.mcp, 20) } }));
  // ---- direct agent jobs
  handle('startJob', (i: any) => rpc('startJob', {
    workerId: id(i?.workerId), projectId: id(i?.projectId), prompt: str(i?.prompt, 20_000), title: i?.title ? str(i.title, 200) : null,
    skills: strList(i?.skills, 20), mcp: strList(i?.mcp, 20), mode: i?.mode === 'readonly' ? 'readonly' : 'worktree', quickAction: i?.quickAction ? str(i.quickAction, 40) : null,
  }));
  handle('cancelJob', (jid: unknown) => rpc('cancelJob', { id: id(jid) }));
  handle('jobDiff', (jid: unknown) => rpc('jobDiff', { id: id(jid) }));
  handle('jobLog', async (jid: unknown) => {
    const p: string | null = await rpc('jobLogPath', { id: id(jid) });
    if (!p || !path.resolve(p).startsWith(path.resolve(dataDir) + path.sep) || !existsSync(p)) return '';
    return readFileSync(p, 'utf8').slice(-400_000);
  });
  // ---- terminals & folders
  handle('runShell', (i: any) => {
    const sc = i?.scope;
    if (!sc || !['task', 'job', 'project'].includes(sc.kind)) throw new Error('Invalid workspace');
    return rpc('runShell', { termId: id(i?.termId), scope: { kind: sc.kind, id: id(sc.id) }, command: str(i?.command, 8000), cwd: i?.cwd ? str(i.cwd, 1000) : null });
  });
  handle('stopShell', (tid: unknown) => rpc('stopShell', { termId: id(tid) }));
  handle('openSystemTerminal', async (scope: unknown) => {
    const dir = await scopeDir(scope);
    return dir ? openSystemTerminal(dir) : false;
  });
  handle('openFolder', async (scope: unknown) => {
    const dir = await scopeDir(scope);
    if (!dir) return false;
    return (await shell.openPath(dir)) === '';
  });
  handle('removeProject', (pid: unknown, cleanup: unknown) => rpc('removeProject', { projectId: id(pid), cleanup: bool(cleanup) }));
  handle('discardJob', (jid: unknown, del: unknown) => rpc('discardJob', { id: id(jid), deleteBranch: del !== false }));
  handle('exportJobPatch', async (jid: unknown) => {
    const src: string = await rpc('exportJobPatch', { id: id(jid) });
    const r = await dialog.showSaveDialog(win!, { title: 'Save patch', defaultPath: path.basename(src), filters: [{ name: 'Patch', extensions: ['patch'] }] });
    if (r.canceled || !r.filePath) return null;
    copyFileSync(src, r.filePath);
    return r.filePath;
  });
  handle('setProfile', (wid: unknown, p: any) => rpc('setProfile', {
    workerId: id(wid), profile: { title: p?.title === undefined ? undefined : str(p.title, 40), skin: Number(p?.skin) || 0, hair: Number(p?.hair) || 0, hairStyle: Number(p?.hairStyle) || 0 },
  }));
  handle('dashboard', () => rpc('dashboard'));
  // ---- the office
  handle('officeSend', (i: any) => rpc('officeSend', { text: str(i?.text, 8000), projectId: i?.projectId ? id(i.projectId) : null }));
  handle('officeAnswer', (i: any) => rpc('officeAnswer', { messageId: id(i?.messageId), answer: str(i?.answer, 2000) }));
  handle('officeClear', () => rpc('officeClear'));
  handle('setWorkspace', (p: any) => rpc('setWorkspace', {
    profile: {
      name: p?.name === undefined ? undefined : str(p.name, 80), kind: p?.kind === undefined ? undefined : str(p.kind, 20),
      owner: p?.owner === undefined ? undefined : str(p.owner, 60), about: p?.about === undefined ? undefined : str(p.about, 600),
      setupDone: p?.setupDone === undefined ? undefined : bool(p.setupDone),
    },
  }));
  handle('setCatalog', (c: any) => {
    if (!c || typeof c !== 'object' || JSON.stringify(c).length > 400_000) throw new Error('Invalid catalog');
    return rpc('setCatalog', { catalog: { departments: c.departments, roles: c.roles, packs: c.packs } });
  });
  handle('createWorkspace', (name: unknown) => rpc('createWorkspace', { name: str(name, 80) }));
  handle('setMemory', (wid: unknown, notes: unknown) => rpc('setMemory', { workerId: id(wid), notes: (Array.isArray(notes) ? notes.slice(0, 40) : []).map((n) => str(n, 300)) }));
  handle('markReviewed', (ids: unknown) => rpc('markReviewed', { ids: (Array.isArray(ids) ? ids.slice(0, 200) : []).map(id) }));
  handle('getAppSettings', () => rpc('getAppSettings'));
  handle('setAppSettings', (st: any) => {
    const out: Record<string, unknown> = {};
    if (['pull_request', 'local_patch', 'staging'].includes(st?.defaultTarget)) out.defaultTarget = st.defaultTarget;
    if (st?.defaultRepairRounds !== undefined) out.defaultRepairRounds = Math.max(0, Math.min(5, Number(st.defaultRepairRounds) || 0));
    if (['auto', 'wt', 'powershell', 'cmd'].includes(st?.systemTerminal)) out.systemTerminal = st.systemTerminal;
    if (['on', 'agent', 'off'].includes(st?.keepAwake)) {
      out.keepAwake = keepAwake = st.keepAwake;
      updateAwake();
    }
    if (st?.notifications !== undefined) out.notifications = notificationsOn = bool(st.notifications);
    return rpc('setAppSettings', { settings: out });
  });
  handle('loadUiState', () => {
    const { bounds: _b, ...rest } = loadUi();
    return rest;
  });
  handle('saveUiState', (s: any) => {
    const allowed = ['tab', 'needsCollapsed', 'theme', 'memberId', 'memberTab', 'onboarded', 'settingsSection', 'projectId', 'taskId', 'view', 'sidebarWidth', 'inspectorWidth', 'evidenceTab', 'inspectorTab', 'drawerOpen', 'terminalOpen', 'terminalHeight', 'showSplash', 'density'];
    saveUi(Object.fromEntries(Object.entries(s ?? {}).filter(([k]) => allowed.includes(k))));
  });
}

/** Read-only preview: separate session, no preload, no IPC, locked to one origin. */
function ensurePreview(origin: string) {
  if (preview || !win) return;
  const ses = session.fromPartition('specwing-preview');
  ses.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  preview = new WebContentsView({ webPreferences: { session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false } });
  preview.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  preview.webContents.on('will-navigate', (e, url) => {
    if (new URL(url).origin !== origin) e.preventDefault();
  });
  win.contentView.addChildView(preview);
}

// ---------------------------------------------------------------- lifecycle
async function quit() {
  if (quitting) return;
  quitting = true;
  try {
    await Promise.race([rpc('shutdown'), new Promise((r) => setTimeout(r, 8000))]);
  } catch {
    /* coordinator already gone */
  }
  worker?.kill();
  tray?.destroy();
  app.exit(0);
}

app.whenReady().then(() => {
  app.setAppUserModelId('dev.specwing.desktop');
  session.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  app.on('web-contents-created', (_e, contents) => {
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    contents.on('will-attach-webview', (e) => e.preventDefault());
  });
  registerIpc();
  buildMenu();
  createSplash();
  startWorker();
  void rpc('getAppSettings').then((st: { notifications?: boolean; keepAwake?: 'on' | 'agent' | 'off' }) => {
    notificationsOn = st?.notifications !== false;
    keepAwake = st?.keepAwake ?? 'agent';
    updateAwake();
  }).catch(() => undefined);
  const icon = nativeImage.createFromPath(path.join(resources, 'build', 'icon.png'));
  tray = new Tray(icon.isEmpty() ? nativeImage.createEmpty() : icon.resize({ width: 16, height: 16 }));
  tray.on('click', showWindow);
  updateTray();
  createWindow();
});

app.on('before-quit', (e) => {
  if (!quitting) {
    e.preventDefault();
    void quit();
  }
});

app.on('window-all-closed', () => {
  // Stay in the tray while tasks are active; otherwise quit (all platforms in this beta).
  if (activeTasks.size === 0) void quit();
});
