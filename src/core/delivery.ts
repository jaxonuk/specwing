import { mkdirSync, readdirSync, readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { git, gitOut, exportPatch, verifyPatchApplies, createWorktree, removeWorktree } from './git.ts';
import { run, startService, sandboxEnv, which } from './proc.ts';
import { locate } from './locate.ts';
import { freePort } from './checks.ts';
import { findBrowser, loadPlaywright, runFlow, type FlowSpec } from './browser.ts';
import { poll } from './util.ts';
import type { FlowStepResult, RepoConfig } from './types.ts';
import { resolveNodeRuntime } from './proc.ts';

// ------------------------------------------------------------------ local patch

export async function deliverLocalPatch(opts: { repoRoot: string; worktree: string; baseSha: string; headSha: string; outDir: string; scratch: string; name: string }) {
  const file = path.join(opts.outDir, `${opts.name}.patch`);
  await exportPatch(opts.worktree, opts.baseSha, opts.headSha, file);
  const verify = await verifyPatchApplies(opts.repoRoot, opts.baseSha, file, opts.scratch);
  return { file, applies: verify.ok, detail: verify.detail };
}

// ------------------------------------------------------------------ GitHub via the gh CLI

export function parseGitHubRemote(url: string | null): { owner: string; repo: string } | null {
  if (!url) return null;
  const m = url.match(/github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?\/?$/i);
  return m ? { owner: m[1]!, repo: m[2]! } : null;
}

export function parseIssueUrl(url: string): { owner: string; repo: string; number: number } | null {
  const m = url.trim().match(/^https:\/\/github\.com\/([^/]+)\/([^/]+)\/issues\/(\d+)\/?(?:[#?].*)?$/i);
  return m ? { owner: m[1]!, repo: m[2]!, number: Number(m[3]) } : null;
}

async function gh(args: string[], cwd: string, input?: string) {
  const exe = locate('gh');
  if (!exe) return { code: 127, stdout: '', stderr: 'GitHub CLI (gh) is not installed.' };
  const r = await run([exe, ...args], { cwd, timeoutMs: 120_000, input, env: { ...process.env, GH_PROMPT_DISABLED: '1', NO_COLOR: '1' } });
  return { code: r.code ?? 1, stdout: r.stdout, stderr: r.stderr || r.spawnError || '' };
}

export async function githubStatus(cwd: string): Promise<{ ok: boolean; detail: string }> {
  const r = await gh(['auth', 'status', '--hostname', 'github.com'], cwd);
  if (r.code === 127) return { ok: false, detail: 'Install the GitHub CLI (gh) and run "gh auth login" to enable pull requests.' };
  return r.code === 0 ? { ok: true, detail: 'Signed in to github.com through the GitHub CLI.' } : { ok: false, detail: 'Run "gh auth login" in a terminal to enable pull requests.' };
}

/** Import an issue's title, body and URL. Comments are not imported as instructions. */
export async function importIssue(cwd: string, url: string, remoteUrl: string | null) {
  const issue = parseIssueUrl(url);
  if (!issue) throw new Error('That is not a GitHub issue URL. Use https://github.com/<owner>/<repo>/issues/<number>.');
  const remote = parseGitHubRemote(remoteUrl);
  if (!remote || remote.owner.toLowerCase() !== issue.owner.toLowerCase() || remote.repo.toLowerCase() !== issue.repo.toLowerCase()) {
    throw new Error(
      `This issue belongs to ${issue.owner}/${issue.repo}, but the selected project's remote is ${remote ? `${remote.owner}/${remote.repo}` : 'not a GitHub repository'}. Choose the matching project or paste the ticket text instead.`,
    );
  }
  const r = await gh(['issue', 'view', String(issue.number), '--repo', `${issue.owner}/${issue.repo}`, '--json', 'title,body,url'], cwd);
  if (r.code !== 0) throw new Error(`Could not read the issue: ${r.stderr.trim()}`);
  const j = JSON.parse(r.stdout);
  return { title: String(j.title), body: String(j.body ?? ''), url: String(j.url) };
}

export interface PrState {
  number: number;
  url: string;
  state: string;
  isDraft: boolean;
  headRefOid: string | null;
  body: string;
}

export async function findPullRequest(cwd: string, repo: string, head: string, base: string, marker: string): Promise<PrState | null> {
  const r = await gh(['pr', 'list', '--repo', repo, '--head', head, '--base', base, '--state', 'all', '--json', 'number,url,state,isDraft,headRefOid,body'], cwd);
  if (r.code !== 0) throw new Error(r.stderr.trim());
  const list = JSON.parse(r.stdout) as PrState[];
  return list.find((p) => (p.body ?? '').includes(marker)) ?? null;
}

/**
 * Create or update the single PR for this run. A duplicate delivery reuses the PR found by
 * repository, head branch, base and the task marker; closed PRs are reported, not reopened.
 */
export async function deliverPullRequest(opts: {
  worktree: string; remoteUrl: string | null; branch: string; base: string; title: string; body: string; marker: string; ready: boolean;
}): Promise<{ status: 'created' | 'updated' | 'closed_externally'; pr: PrState }> {
  const remote = parseGitHubRemote(opts.remoteUrl);
  if (!remote) throw new Error('The project has no GitHub "origin" remote. Choose local patch delivery or add a GitHub remote.');
  const repo = `${remote.owner}/${remote.repo}`;
  const push = await git(opts.worktree, ['push', '--porcelain', 'origin', `HEAD:refs/heads/${opts.branch}`], { allowFail: true, env: { GIT_TERMINAL_PROMPT: '0' } });
  if (push.code !== 0) throw new Error(`Push to ${repo} was refused: ${(push.stderr || push.stdout).trim()}`);
  const body = `${opts.body}\n\n<!-- ${opts.marker} -->`;
  const existing = await findPullRequest(opts.worktree, repo, opts.branch, opts.base, opts.marker);
  if (existing) {
    if (existing.state !== 'OPEN') return { status: 'closed_externally', pr: existing };
    const e = await gh(['pr', 'edit', String(existing.number), '--repo', repo, '--title', opts.title, '--body-file', '-'], opts.worktree, body);
    if (e.code !== 0) throw new Error(e.stderr.trim());
    if (opts.ready && existing.isDraft) await gh(['pr', 'ready', String(existing.number), '--repo', repo], opts.worktree);
    if (!opts.ready && !existing.isDraft) await gh(['pr', 'ready', '--undo', String(existing.number), '--repo', repo], opts.worktree);
    return { status: 'updated', pr: (await findPullRequest(opts.worktree, repo, opts.branch, opts.base, opts.marker))! };
  }
  const c = await gh(
    ['pr', 'create', '--repo', repo, '--head', opts.branch, '--base', opts.base, '--title', opts.title, '--body-file', '-', ...(opts.ready ? [] : ['--draft'])],
    opts.worktree, body,
  );
  if (c.code !== 0) throw new Error(c.stderr.trim());
  const pr = await findPullRequest(opts.worktree, repo, opts.branch, opts.base, opts.marker);
  if (!pr) throw new Error('GitHub accepted the pull request but it could not be found afterwards.');
  return { status: 'created', pr };
}

// ------------------------------------------------------------------ local staging

export interface StagingHandle {
  url: string;
  revision: string;
  stop: () => void;
}

const stagingServices = new Map<string, StagingHandle>();

export function stopAllStaging() {
  for (const s of stagingServices.values()) s.stop();
  stagingServices.clear();
}

/**
 * "Local staging": a disposable target on an ephemeral port that serves the exact
 * candidate commit from its own detached worktree. Success requires the served
 * revision to match and the smoke flows to pass.
 */
export async function deliverLocalStaging(opts: {
  taskId: string; repoRoot: string; candidate: string; config: RepoConfig; stagingDir: string; artifactsDir: string;
  expectRevision?: string; // tests can force a mismatch
}): Promise<{ ok: boolean; url: string | null; servedRevision: string | null; steps: FlowStepResult[]; detail: string }> {
  stagingServices.get(opts.taskId)?.stop();
  stagingServices.delete(opts.taskId);
  if (!opts.config.start) return { ok: false, url: null, servedRevision: null, steps: [], detail: 'specwing.json has no "start" command.' };
  const dir = path.join(opts.stagingDir, `${opts.taskId}-${opts.candidate.slice(0, 10)}`);
  if (existsSync(dir)) await removeWorktree(opts.repoRoot, dir);
  await git(opts.repoRoot, ['worktree', 'add', '--detach', '--', dir, opts.candidate]);
  const port = await freePort();
  const rt = resolveNodeRuntime();
  const argv = opts.config.start.command[0] === 'node' ? [...rt.argv0, ...opts.config.start.command.slice(1)] : opts.config.start.command;
  const home = path.join(opts.stagingDir, 'home');
  mkdirSync(home, { recursive: true });
  // The staging server reports the revision it was built from; we do not tell it what we expect.
  const served = await gitOut(dir, ['rev-parse', 'HEAD']);
  const svc = startService(argv, { cwd: dir, env: sandboxEnv(home, { ...rt.env, PORT: String(port), SPECWING_REVISION: served }) });
  const url = `http://127.0.0.1:${port}`;
  const ready = await poll(async () => {
    try {
      return (await fetch(url + opts.config.start!.readyPath)).ok ? true : null;
    } catch {
      return null;
    }
  }, { timeoutMs: 20_000 });
  if (!ready) {
    svc.stop();
    return { ok: false, url, servedRevision: null, steps: [], detail: `Local staging did not become healthy.\n${svc.log()}` };
  }
  let servedRevision: string | null = null;
  try {
    const j = (await (await fetch(url + (opts.config.start.revisionPath ?? '/__revision'))).json()) as { revision?: string };
    servedRevision = j.revision ?? null;
  } catch {
    /* handled below */
  }
  const expected = opts.expectRevision ?? opts.candidate;
  if (servedRevision !== expected) {
    svc.stop();
    return { ok: false, url, servedRevision, steps: [], detail: `Local staging is serving ${servedRevision ?? 'an unknown revision'}, not the approved revision ${expected}.` };
  }
  const pw = await loadPlaywright();
  const browser = findBrowser();
  if (!pw || !browser) {
    svc.stop();
    return { ok: false, url, servedRevision, steps: [], detail: 'The smoke check needs a Chromium-based browser and the Playwright driver.' };
  }
  const flowsDir = path.join(dir, opts.config.staging?.smokeFlow ?? 'tests/e2e');
  const files = existsSync(flowsDir) ? readdirSync(flowsDir).filter((f) => f.endsWith('.flow.json')) : [];
  if (!files.length) {
    svc.stop();
    return { ok: false, url, servedRevision, steps: [], detail: 'No smoke flow was found for local staging.' };
  }
  const shotDir = path.join(opts.artifactsDir, 'staging', opts.candidate.slice(0, 10));
  mkdirSync(shotDir, { recursive: true });
  const steps: FlowStepResult[] = [];
  for (const f of files) {
    const spec = JSON.parse(readFileSync(path.join(flowsDir, f), 'utf8')) as FlowSpec;
    steps.push(...(await runFlow(pw, browser, { ...spec, name: `Smoke: ${spec.name}` }, url, shotDir, f)).steps);
  }
  const ok = steps.every((s) => s.status === 'passed');
  if (!ok) {
    svc.stop();
    return { ok: false, url, servedRevision, steps, detail: 'The smoke check failed on local staging.' };
  }
  stagingServices.set(opts.taskId, { url, revision: servedRevision!, stop: () => svc.stop() });
  return { ok: true, url, servedRevision, steps, detail: `Local staging serves ${servedRevision!.slice(0, 7)} at ${url}; smoke check passed.` };
}

export function stagingFor(taskId: string): StagingHandle | null {
  return stagingServices.get(taskId) ?? null;
}

export function defaultScratch(): string {
  return path.join(os.tmpdir(), 'specwing');
}

export { createWorktree };
