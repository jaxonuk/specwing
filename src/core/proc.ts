import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { redact } from './util.ts';

export interface RunOptions {
  cwd: string;
  env?: NodeJS.ProcessEnv;
  timeoutMs?: number;
  signal?: AbortSignal;
  input?: string;
  maxBytes?: number; // cap on retained output
  onData?: (stream: 'stdout' | 'stderr', chunk: string) => void;
  windowsVerbatimArguments?: boolean; // only for cmd.exe /s /c "<command>" from the owner's terminal
}

export interface RunResult {
  code: number | null;
  stdout: string;
  stderr: string;
  combined: string;
  timedOut: boolean;
  canceled: boolean;
  truncated: boolean;
  durationMs: number;
  spawnError?: string;
}

const live = new Set<ChildProcess>();

/** Kill a child and every process it started. */
export function killTree(child: ChildProcess): void {
  if (child.pid === undefined || child.exitCode !== null) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
  } else {
    try {
      process.kill(-child.pid, 'SIGKILL');
    } catch {
      try {
        child.kill('SIGKILL');
      } catch {
        /* already gone */
      }
    }
  }
}

export function killAllOwned(): number {
  let n = 0;
  for (const c of live) {
    killTree(c);
    n++;
  }
  return n;
}

export function ownedProcessCount(): number {
  return live.size;
}

/**
 * Run a program with an argument vector. Never uses a shell, so ticket text,
 * file names and model output can't be interpreted as shell syntax.
 */
export function run(argv: string[], opts: RunOptions): Promise<RunResult> {
  if (argv.length === 0) throw new Error('Empty argument vector');
  const [file, ...args] = argv;
  const max = opts.maxBytes ?? 2_000_000;
  const started = Date.now();
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let combined = '';
    let truncated = false;
    let timedOut = false;
    let canceled = false;
    let settled = false;
    let child: ChildProcess;
    try {
      child = spawn(file!, args, {
        cwd: opts.cwd,
        env: opts.env ?? process.env,
        shell: false,
        windowsHide: true,
        windowsVerbatimArguments: opts.windowsVerbatimArguments ?? false,
        detached: process.platform !== 'win32',
        stdio: ['pipe', 'pipe', 'pipe'],
      });
    } catch (e) {
      resolve({
        code: null, stdout: '', stderr: '', combined: '', timedOut: false, canceled: false,
        truncated: false, durationMs: 0, spawnError: (e as Error).message,
      });
      return;
    }
    live.add(child);
    const append = (stream: 'stdout' | 'stderr', buf: Buffer) => {
      const s = buf.toString('utf8');
      opts.onData?.(stream, s);
      if (combined.length + s.length > max) {
        truncated = true;
        return;
      }
      combined += s;
      if (stream === 'stdout') stdout += s;
      else stderr += s;
    };
    child.stdout?.on('data', (b: Buffer) => append('stdout', b));
    child.stderr?.on('data', (b: Buffer) => append('stderr', b));
    const timer = opts.timeoutMs
      ? setTimeout(() => {
          timedOut = true;
          killTree(child);
        }, opts.timeoutMs)
      : null;
    const onAbort = () => {
      canceled = true;
      killTree(child);
    };
    opts.signal?.addEventListener('abort', onAbort, { once: true });
    const finish = (code: number | null, spawnError?: string) => {
      if (settled) return;
      settled = true;
      live.delete(child);
      if (timer) clearTimeout(timer);
      opts.signal?.removeEventListener('abort', onAbort);
      resolve({
        code,
        stdout: redact(stdout),
        stderr: redact(stderr),
        combined: redact(combined),
        timedOut,
        canceled,
        truncated,
        durationMs: Date.now() - started,
        spawnError,
      });
    };
    child.on('error', (e) => finish(null, e.message));
    child.on('close', (code) => finish(code));
    if (opts.input !== undefined) child.stdin?.end(opts.input);
    else child.stdin?.end();
  });
}

/** Start a long-running process (e.g. a preview server). Caller must stop it. */
export function startService(argv: string[], opts: { cwd: string; env: NodeJS.ProcessEnv }) {
  const [file, ...args] = argv;
  const child = spawn(file!, args, {
    cwd: opts.cwd,
    env: opts.env,
    shell: false,
    windowsHide: true,
    detached: process.platform !== 'win32',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  live.add(child);
  let log = '';
  child.stdout?.on('data', (b: Buffer) => (log = (log + b.toString()).slice(-50_000)));
  child.stderr?.on('data', (b: Buffer) => (log = (log + b.toString()).slice(-50_000)));
  child.on('close', () => live.delete(child));
  return {
    child,
    log: () => redact(log),
    stop: () => {
      killTree(child);
      live.delete(child);
    },
  };
}

const ENV_KEEP = [
  'PATH', 'Path', 'PATHEXT', 'SystemRoot', 'SYSTEMROOT', 'ComSpec', 'WINDIR', 'TEMP', 'TMP',
  'TMPDIR', 'LANG', 'LC_ALL', 'TZ', 'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE',
];

/**
 * Environment for running project code and checks: no provider, GitHub or cloud
 * credentials. HOME/USERPROFILE point at a disposable directory.
 */
export function sandboxEnv(scratchHome: string, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const k of ENV_KEEP) if (process.env[k] !== undefined) env[k] = process.env[k];
  env.HOME = scratchHome;
  env.USERPROFILE = scratchHome;
  env.APPDATA = path.join(scratchHome, 'AppData', 'Roaming');
  env.LOCALAPPDATA = path.join(scratchHome, 'AppData', 'Local');
  env.CI = '1';
  env.NO_COLOR = '1';
  env.NODE_OPTIONS = '';
  env.npm_config_offline = 'true';
  return { ...env, ...extra };
}

/** Find an executable on PATH, honoring PATHEXT on Windows. */
export function which(name: string, envPath = process.env.PATH ?? process.env.Path ?? ''): string | null {
  if (path.isAbsolute(name)) return existsSync(name) ? name : null;
  const dirs = envPath.split(path.delimiter).filter(Boolean);
  const exts =
    process.platform === 'win32'
      ? (process.env.PATHEXT ?? '.COM;.EXE;.BAT;.CMD').split(';').map((e) => e.toLowerCase())
      : [''];
  for (const d of dirs) {
    // On Windows an extensionless match is usually npm's sh script, which cannot be spawned: try it last, and only for names that already carry an extension.
    for (const ext of process.platform === 'win32' ? (path.extname(name) ? ['', ...exts] : exts) : exts) {
      const p = path.join(d.replace(/^"|"$/g, ''), name + ext);
      try {
        if (existsSync(p) && statSync(p).isFile()) return p;
      } catch {
        /* unreadable entry */
      }
    }
  }
  return null;
}

/**
 * Resolve the Node runtime used for project checks: a system Node with type
 * stripping when present, otherwise the Electron binary in Node mode so users
 * don't need to install Node to run the sample.
 */
export function resolveNodeRuntime(): { argv0: string[]; env: Record<string, string>; label: string } {
  const sys = which('node');
  if (sys) {
    const r = spawnSync(sys, ['-p', 'process.versions.node'], { encoding: 'utf8', windowsHide: true });
    const [maj, min] = (r.stdout ?? '').trim().split('.').map(Number);
    if (maj! > 22 || (maj === 22 && min! >= 18)) return { argv0: [sys], env: {}, label: `node ${r.stdout.trim()}` };
  }
  if (process.versions.electron) {
    return {
      argv0: [process.execPath],
      env: { ELECTRON_RUN_AS_NODE: '1' },
      label: `electron ${process.versions.electron} (node ${process.versions.node})`,
    };
  }
  return { argv0: [process.execPath], env: {}, label: `node ${process.versions.node}` };
}
