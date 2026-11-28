import { mkdirSync, writeFileSync, readdirSync, readFileSync, existsSync } from 'node:fs';
import { createServer } from 'node:net';
import path from 'node:path';
import { run, sandboxEnv, startService, resolveNodeRuntime } from './proc.ts';
import { git } from './git.ts';
import { clip, poll, assertInside, redact } from './util.ts';
import type { CheckDefinition, CheckRunResult, RepoConfig, FlowStepResult } from './types.ts';
import { runFlow, type FlowSpec, findBrowser, loadPlaywright } from './browser.ts';

export const DEFAULT_CONFIG: RepoConfig = {
  checks: [],
  protectedPaths: ['specwing.json', '.github/workflows'],
  contextExclude: [],
};

/**
 * Read the repository's check policy from the recorded base revision, not from the
 * candidate, so a worker cannot weaken the checks that judge its own patch.
 */
export async function loadRepoConfig(root: string, baseSha: string): Promise<{ config: RepoConfig; found: boolean }> {
  const r = await git(root, ['show', `${baseSha}:specwing.json`], { allowFail: true });
  if (r.code !== 0) return { config: { ...DEFAULT_CONFIG }, found: false };
  const raw = JSON.parse(r.stdout) as Partial<RepoConfig>;
  const config: RepoConfig = {
    checks: (raw.checks ?? []).map((c) => ({ ...c, required: c.required ?? true })) as CheckDefinition[],
    start: raw.start,
    protectedPaths: Array.from(new Set([...(DEFAULT_CONFIG.protectedPaths), ...(raw.protectedPaths ?? [])])),
    contextExclude: raw.contextExclude ?? [],
    staging: raw.staging,
  };
  for (const c of config.checks) {
    if (c.kind === 'command' && (!Array.isArray(c.command) || c.command.some((a) => typeof a !== 'string'))) {
      throw new Error(`Check ${c.id} must declare its command as an argument array in specwing.json`);
    }
  }
  return { config, found: true };
}

export async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = createServer();
    s.unref();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const addr = s.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      s.close(() => resolve(port));
    });
  });
}

/** Map the repository's declared program to a concrete executable. "node" uses the bundled runtime. */
function resolveArgv(argv: string[]): { argv: string[]; env: Record<string, string> } {
  if (argv[0] === 'node') {
    const rt = resolveNodeRuntime();
    return { argv: [...rt.argv0, ...argv.slice(1)], env: rt.env };
  }
  return { argv, env: {} };
}

export interface CheckContext {
  worktree: string;
  revision: string;
  config: RepoConfig;
  artifactsDir: string;
  scratchDir: string;
  signal?: AbortSignal;
  onLog?: (checkId: string, chunk: string) => void;
}

export async function runCheck(def: CheckDefinition, ctx: CheckContext): Promise<CheckRunResult> {
  const dir = path.join(ctx.artifactsDir, 'checks', `${def.id}-${ctx.revision.slice(0, 10)}-${Date.now().toString(36)}`);
  mkdirSync(dir, { recursive: true });
  const logPath = path.join(dir, 'output.log');
  const home = path.join(ctx.scratchDir, 'home');
  mkdirSync(home, { recursive: true });
  if (def.kind === 'command') {
    const { argv, env } = resolveArgv(def.command!);
    const r = await run(argv, {
      cwd: ctx.worktree,
      env: sandboxEnv(home, { ...env, SPECWING_REVISION: ctx.revision }),
      timeoutMs: def.timeoutMs ?? 180_000,
      signal: ctx.signal,
      onData: (_s, c) => ctx.onLog?.(def.id, c),
    });
    const log = r.spawnError ? `Could not start ${argv[0]}: ${r.spawnError}` : r.combined;
    writeFileSync(logPath, log);
    if (r.spawnError) {
      return {
        checkId: def.id, revision: ctx.revision, status: 'blocked', exitCode: null, durationMs: r.durationMs, logExcerpt: clip(log, 2000), logPath,
        blockedReason: `The test runtime "${def.command![0]}" could not be started. Install it or set its location in Settings → Tools, then retry the check.`,
      };
    }
    return {
      checkId: def.id, revision: ctx.revision, status: r.code === 0 && !r.timedOut ? 'passed' : 'failed', exitCode: r.code,
      durationMs: r.durationMs, logExcerpt: failureExcerpt(log), logPath,
      blockedReason: r.timedOut ? `Timed out after ${def.timeoutMs ?? 180_000} ms` : undefined,
    };
  }
  return runBrowserCheck(def, ctx, dir, logPath, home);
}

async function runBrowserCheck(def: CheckDefinition, ctx: CheckContext, dir: string, logPath: string, home: string): Promise<CheckRunResult> {
  const started = Date.now();
  const blocked = (reason: string, log = reason): CheckRunResult => {
    writeFileSync(logPath, log);
    return { checkId: def.id, revision: ctx.revision, status: 'blocked', exitCode: null, durationMs: Date.now() - started, logExcerpt: clip(log, 2000), logPath, blockedReason: reason };
  };
  const pw = await loadPlaywright();
  if (!pw) return blocked('Browser checks need the Playwright driver, which is not available in this build. Reinstall Specwing or set SPECWING_PLAYWRIGHT_PATH.');
  const browser = findBrowser();
  if (!browser) return blocked('No Chromium-based browser was found. Install Microsoft Edge or Google Chrome, or set SPECWING_BROWSER to its executable, then retry.');
  if (!ctx.config.start) return blocked('specwing.json has no "start" command, so the app cannot be served for a browser check.');
  const flowsDir = def.flows ?? 'tests/e2e';
  let flowFiles: string[] = [];
  try {
    const abs = assertInside(ctx.worktree, flowsDir);
    flowFiles = existsSync(abs) ? readdirSync(abs).filter((f) => f.endsWith('.flow.json')).sort().map((f) => path.join(abs, f)) : [];
  } catch (e) {
    return blocked((e as Error).message);
  }
  if (!flowFiles.length) return blocked(`No browser flows (*.flow.json) were found in ${flowsDir} at revision ${ctx.revision.slice(0, 7)}.`);

  const port = await freePort();
  const { argv, env } = resolveArgv(ctx.config.start.command);
  const svc = startService(argv, { cwd: ctx.worktree, env: sandboxEnv(home, { ...env, PORT: String(port), SPECWING_REVISION: ctx.revision }) });
  const origin = `http://127.0.0.1:${port}`;
  let log = `Serving candidate ${ctx.revision} at ${origin}\nBrowser: ${browser}\n`;
  try {
    const ready = await poll(async () => {
      try {
        const res = await fetch(origin + ctx.config.start!.readyPath);
        return res.ok ? true : null;
      } catch {
        return null;
      }
    }, { timeoutMs: 20_000, signal: ctx.signal });
    if (!ready) return blocked('The app did not become ready within 20 seconds.', log + svc.log());
    const steps: FlowStepResult[] = [];
    let anyFail = false;
    for (const f of flowFiles) {
      const spec = JSON.parse(readFileSync(f, 'utf8')) as FlowSpec;
      const res = await runFlow(pw, browser, spec, origin, dir, path.basename(f));
      steps.push(...res.steps);
      log += res.log;
      if (res.steps.some((s) => s.status === 'failed')) anyFail = true;
    }
    log += '\n--- app server output ---\n' + svc.log();
    writeFileSync(logPath, redact(log));
    return {
      checkId: def.id, revision: ctx.revision, status: anyFail ? 'failed' : 'passed', exitCode: anyFail ? 1 : 0, durationMs: Date.now() - started,
      logExcerpt: failureExcerpt(log), logPath, steps,
    };
  } finally {
    svc.stop();
  }
}

/** The smallest useful slice of a log: lines near the first failure marker. */
export function failureExcerpt(log: string, max = 2400): string {
  const lines = log.split(/\r?\n/);
  const idx = lines.findIndex((l) => /(not ok|✖|FAIL|Error:|AssertionError|failed|expected)/i.test(l));
  if (idx < 0) return clip(lines.slice(-30).join('\n'), max);
  return clip(lines.slice(Math.max(0, idx - 4), idx + 30).join('\n'), max);
}
