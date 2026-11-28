import { mkdirSync, existsSync, readFileSync, writeFileSync, lstatSync } from 'node:fs';
import path from 'node:path';
import { run, type RunResult } from './proc.ts';
import { assertInside } from './util.ts';

const GIT_ENV_BASE: NodeJS.ProcessEnv = {
  GIT_TERMINAL_PROMPT: '0',
  GIT_CONFIG_NOSYSTEM: '1',
  LC_ALL: 'C',
};

export class GitError extends Error {
  result: RunResult;
  constructor(msg: string, result: RunResult) {
    super(msg);
    this.result = result;
  }
}

export async function git(cwd: string, args: string[], opts: { input?: string; allowFail?: boolean; env?: NodeJS.ProcessEnv } = {}): Promise<RunResult> {
  const r = await run(['git', '-c', 'core.quotepath=false', '-c', 'core.autocrlf=false', ...args], {
    cwd,
    env: { ...process.env, ...GIT_ENV_BASE, ...(opts.env ?? {}) },
    input: opts.input,
    timeoutMs: 120_000,
  });
  if (!opts.allowFail && r.code !== 0) {
    throw new GitError(`git ${args.join(' ')} failed: ${(r.stderr || r.stdout || r.spawnError || '').trim()}`, r);
  }
  return r;
}

export async function gitOut(cwd: string, args: string[]): Promise<string> {
  return (await git(cwd, args)).stdout.trim();
}

export async function isGitAvailable(): Promise<{ ok: boolean; version: string | null }> {
  const r = await run(['git', '--version'], { cwd: process.cwd(), timeoutMs: 10_000 });
  return { ok: r.code === 0, version: r.code === 0 ? r.stdout.trim() : null };
}

export interface RepoInfo {
  root: string;
  baseBranch: string;
  headSha: string;
  remoteUrl: string | null;
  dirty: boolean;
}

export async function detectRepo(dir: string): Promise<RepoInfo> {
  const root = path.resolve(await gitOut(dir, ['rev-parse', '--show-toplevel']));
  const headSha = await gitOut(root, ['rev-parse', 'HEAD']);
  let baseBranch = '';
  const originHead = await git(root, ['symbolic-ref', '--quiet', '--short', 'refs/remotes/origin/HEAD'], { allowFail: true });
  if (originHead.code === 0) baseBranch = originHead.stdout.trim().replace(/^origin\//, '');
  if (!baseBranch) baseBranch = (await git(root, ['branch', '--show-current'], { allowFail: true })).stdout.trim() || 'main';
  const remote = await git(root, ['config', '--get', 'remote.origin.url'], { allowFail: true });
  const status = await gitOut(root, ['status', '--porcelain']);
  return { root, baseBranch, headSha, remoteUrl: remote.code === 0 ? remote.stdout.trim() : null, dirty: status.length > 0 };
}

export async function resolveSha(root: string, ref: string): Promise<string> {
  return gitOut(root, ['rev-parse', '--verify', `${ref}^{commit}`]);
}

/**
 * Create an isolated worktree on a new branch from the recorded base SHA.
 * Never touches the owner's checkout or its uncommitted files.
 */
export async function createWorktree(root: string, worktreeDir: string, branch: string, baseSha: string): Promise<void> {
  mkdirSync(path.dirname(worktreeDir), { recursive: true });
  if (existsSync(worktreeDir)) {
    const list = await listWorktrees(root);
    if (list.some((w) => path.resolve(w.path) === path.resolve(worktreeDir))) return;
    throw new Error(`Worktree directory already exists and is not registered: ${worktreeDir}`);
  }
  const exists = (await git(root, ['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`], { allowFail: true })).code === 0;
  if (exists) await git(root, ['worktree', 'add', '--', worktreeDir, branch]);
  else await git(root, ['worktree', 'add', '-b', branch, '--', worktreeDir, baseSha]);
}

export async function listWorktrees(root: string): Promise<{ path: string; head: string; branch: string | null }[]> {
  const out = await gitOut(root, ['worktree', 'list', '--porcelain']);
  const items: { path: string; head: string; branch: string | null }[] = [];
  let cur: { path: string; head: string; branch: string | null } | null = null;
  for (const line of out.split('\n')) {
    if (line.startsWith('worktree ')) {
      if (cur) items.push(cur);
      cur = { path: line.slice(9), head: '', branch: null };
    } else if (cur && line.startsWith('HEAD ')) cur.head = line.slice(5);
    else if (cur && line.startsWith('branch ')) cur.branch = line.slice(7).replace('refs/heads/', '');
  }
  if (cur) items.push(cur);
  return items;
}

export async function removeWorktree(root: string, dir: string): Promise<void> {
  await git(root, ['worktree', 'remove', '--force', '--', dir], { allowFail: true });
  await git(root, ['worktree', 'prune'], { allowFail: true });
}

/** Write a file proposed by a worker, refusing paths outside the worktree or into protected paths. */
export function writeWorkerFile(worktree: string, rel: string, content: string, protectedPaths: string[]): void {
  const norm = rel.replace(/\\/g, '/');
  if (norm.split('/').includes('.git')) throw new Error(`Refusing to write inside .git: ${rel}`);
  for (const p of protectedPaths) {
    if (norm === p || norm.startsWith(p.replace(/\/?$/, '/'))) throw new Error(`Path is protected by the repository playbook: ${rel}`);
  }
  const abs = assertInside(worktree, norm);
  if (existsSync(abs) && lstatSync(abs).isSymbolicLink()) throw new Error(`Refusing to write through a symlink: ${rel}`);
  mkdirSync(path.dirname(abs), { recursive: true });
  writeFileSync(abs, content);
}

/** Apply a unified diff after checking each touched path. */
export async function applyWorkerPatch(worktree: string, patch: string, protectedPaths: string[]): Promise<void> {
  const files = new Set<string>();
  for (const m of patch.matchAll(/^(?:\+\+\+|---) (?:[ab]\/)?(.+)$/gm)) {
    const f = m[1]!.trim();
    if (f !== '/dev/null') files.add(f);
  }
  for (const f of files) {
    if (/^new file mode 120000/m.test(patch)) throw new Error('Patches may not create symlinks');
    const norm = f.replace(/\\/g, '/');
    if (norm.split('/').includes('.git')) throw new Error(`Patch touches .git: ${f}`);
    for (const p of protectedPaths) if (norm === p || norm.startsWith(p + '/')) throw new Error(`Patch touches protected path: ${f}`);
    assertInside(worktree, norm);
  }
  await git(worktree, ['apply', '--check', '--whitespace=nowarn', '-'], { input: patch });
  await git(worktree, ['apply', '--whitespace=nowarn', '-'], { input: patch });
}

const BOT_ENV = {
  GIT_AUTHOR_NAME: 'Specwing',
  GIT_AUTHOR_EMAIL: 'specwing@localhost',
  GIT_COMMITTER_NAME: 'Specwing',
  GIT_COMMITTER_EMAIL: 'specwing@localhost',
};

/** Commit everything in the worktree. Returns the new SHA, or null if nothing changed. */
export async function commitAll(worktree: string, message: string): Promise<string | null> {
  await git(worktree, ['add', '-A']);
  const st = await gitOut(worktree, ['status', '--porcelain']);
  if (!st) return null;
  await git(worktree, ['commit', '--no-verify', '-q', '-F', '-'], { input: message, env: BOT_ENV });
  return gitOut(worktree, ['rev-parse', 'HEAD']);
}

export interface DiffFile {
  path: string;
  status: string;
  additions: number;
  deletions: number;
}

export async function diffSummary(worktree: string, from: string, to: string): Promise<DiffFile[]> {
  const num = await gitOut(worktree, ['diff', '--numstat', '-z', from, to]);
  const names = await gitOut(worktree, ['diff', '--name-status', '-z', from, to]);
  const statusMap = new Map<string, string>();
  const parts = names.split('\0').filter(Boolean);
  for (let i = 0; i < parts.length; ) {
    const st = parts[i++]!;
    if (st.startsWith('R') || st.startsWith('C')) {
      i++;
      statusMap.set(parts[i++]!, st[0]!);
    } else statusMap.set(parts[i++]!, st);
  }
  const files: DiffFile[] = [];
  const segs = num.split('\0').filter((s) => s.length > 0);
  for (const s of segs) {
    const [a, d, p] = s.split('\t');
    if (p === undefined || p === '') continue;
    files.push({ path: p, status: statusMap.get(p) ?? 'M', additions: Number(a) || 0, deletions: Number(d) || 0 });
  }
  return files;
}

export async function unifiedDiff(worktree: string, from: string, to: string): Promise<string> {
  return (await git(worktree, ['diff', '--no-color', '--no-ext-diff', '-U3', from, to])).stdout;
}

export async function exportPatch(worktree: string, baseSha: string, headSha: string, outFile: string): Promise<string> {
  const r = await git(worktree, ['format-patch', '--stdout', '--no-signature', `${baseSha}..${headSha}`]);
  mkdirSync(path.dirname(outFile), { recursive: true });
  writeFileSync(outFile, r.stdout);
  return outFile;
}

/** Prove a patch applies to a fresh clone at the recorded base SHA. */
export async function verifyPatchApplies(sourceRepo: string, baseSha: string, patchFile: string, scratch: string): Promise<{ ok: boolean; detail: string }> {
  const clone = path.join(scratch, `verify-${Date.now().toString(36)}`);
  mkdirSync(scratch, { recursive: true });
  await git(scratch, ['clone', '-q', '--no-checkout', '--', sourceRepo, clone]);
  await git(clone, ['checkout', '-q', '--detach', baseSha]);
  const r = await git(clone, ['am', '--3way', '-q', '--', patchFile], { allowFail: true, env: BOT_ENV });
  return { ok: r.code === 0, detail: (r.stderr || r.stdout).trim() || 'Patch applied cleanly at the recorded base.' };
}

export function readRepoFile(root: string, rel: string): string | null {
  try {
    return readFileSync(assertInside(root, rel), 'utf8');
  } catch {
    return null;
  }
}

/** Tracked files, minus secrets and generated output, for bounded model context. */
export async function contextFiles(root: string, exclude: string[]): Promise<string[]> {
  const out = await gitOut(root, ['ls-files', '-z']);
  const deny = [
    /(^|\/)\.env(\.|$)/, /\.pem$/, /\.key$/, /(^|\/)id_rsa/, /(^|\/)node_modules\//, /(^|\/)dist\//,
    /(^|\/)out\//, /(^|\/)build\//, /\.lock$/, /pnpm-lock\.yaml$/, /package-lock\.json$/, /\.(png|jpg|gif|ico|woff2?|zip)$/,
  ];
  return out
    .split('\0')
    .filter(Boolean)
    .filter((f) => !deny.some((re) => re.test(f)))
    .filter((f) => !exclude.some((e) => f === e || f.startsWith(e.replace(/\/?$/, '/'))));
}
