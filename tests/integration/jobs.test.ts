import test from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { makeCoordinator, tmpData, waitFor } from './helpers.ts';
import { gitOut } from '../../src/core/git.ts';

process.env.SPECWING_JOB_PACE = '5';

test('direct agent job: fixture agent runs independently, shows activity, refuses a second job for a busy agent', async () => {
  const logs: { id: string; chunk: string; meta: any }[] = [];
  const c = await makeCoordinator();
  c.opts.onLog = (id, chunk, meta) => logs.push({ id, chunk, meta });
  const p = await c.createSampleProject();
  const dev = c.store.listWorkers().find((w) => w.role === 'developer')!;
  const qa = c.store.listWorkers().find((w) => w.role === 'qa')!;
  process.env.SPECWING_JOB_PACE = '60';
  const j1 = await c.startJob({ workerId: dev.id, projectId: p.id, prompt: 'Design a calmer product page', skills: ['frontend-design'], mcp: ['playwright'], quickAction: 'design' });
  const j2 = await c.startJob({ workerId: qa.id, projectId: p.id, prompt: 'Explore the cart', mode: 'readonly' });
  await assert.rejects(c.startJob({ workerId: dev.id, projectId: p.id, prompt: 'Another thing' }), /already working/);
  await waitFor(() => c.activity().length === 2, 5000);
  assert.deepEqual(new Set(c.activity().map((a) => a.workerId)), new Set([dev.id, qa.id]));
  await waitFor(() => c.store.getJob(j1.id)!.status !== 'running' && c.store.getJob(j2.id)!.status !== 'running', 20_000);
  const done = c.store.getJob(j1.id)!;
  assert.equal(done.status, 'done');
  assert.equal(done.simulated, true);
  assert.match(done.branch!, /^specwing\/job-/);
  assert.ok(existsSync(done.cwd!), 'job has its own worktree');
  assert.notEqual(done.cwd, p.root);
  assert.equal(c.store.getJob(j2.id)!.cwd, p.root, 'read-only job runs in the repository root');
  const jobLines = logs.filter((l) => l.meta?.jobId === j1.id).map((l) => l.chunk).join('');
  assert.match(jobLines, /not installed, skipped: frontend-design/);
  assert.match(jobLines, /MCP servers not enabled, skipped: playwright/);
  assert.ok(logs.some((l) => l.meta?.workerId === qa.id), 'logs are tagged with the agent');
  assert.equal(c.activity().length, 0);
  await c.shutdown();
});

test('terminal: owner commands run in a known workspace and can be stopped', async () => {
  const c = await makeCoordinator();
  const out: string[] = [];
  c.opts.onLog = (_id, chunk, meta) => meta?.termId === 'term_a' && out.push(chunk);
  const p = await c.createSampleProject();
  const r = await c.runShell({ termId: 'term_a', scope: { kind: 'project', id: p.id }, command: 'git status --short && echo hello-from-shell' });
  assert.equal(r.code, 0);
  assert.match(out.join(''), /hello-from-shell/);
  assert.match(out.join(''), /\[exit 0/);
  assert.equal(c.workspaceDir({ kind: 'project', id: 'prj_missing' }), null);
  await assert.rejects(c.runShell({ termId: 'term_b', scope: { kind: 'task', id: 'tsk_missing' }, command: 'echo x' }), /no longer exists/);
  const slow = c.runShell({ termId: 'term_a', scope: { kind: 'project', id: p.id }, command: 'sleep 20' });
  await new Promise((res) => setTimeout(res, 200));
  await assert.rejects(c.runShell({ termId: 'term_a', scope: { kind: 'project', id: p.id }, command: 'echo again' }), /still running/);
  c.stopShell('term_a');
  await slow;
  assert.match(out.join(''), /stopped/);
  await c.shutdown();
});

test('live CLI job: skills are injected for the run, MCP config is passed, injected folders never reach the commit', async () => {
  const data = tmpData('cli');
  const c = await makeCoordinator(data);
  const p = await c.createSampleProject();
  // A stand-in "claude" CLI that records its argv, checks the injected skill and edits one file.
  const bin = path.join(data, 'fake-claude.mjs');
  const record = path.join(data, 'argv.json');
  writeFileSync(bin, `#!/usr/bin/env node
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
const input = readFileSync(0, 'utf8');
const args = process.argv.slice(2);
const cfg = args.includes('--mcp-config') ? JSON.parse(readFileSync(args[args.indexOf('--mcp-config') + 1], 'utf8')) : null;
writeFileSync(${JSON.stringify(record)}, JSON.stringify({ args, cfg, injected: existsSync('.claude/skills/demo-skill/SKILL.md'), prompt: input }));
writeFileSync('NOTES.md', '# notes from the fake agent\\n');
console.log(JSON.stringify({ type: 'system', subtype: 'init', model: 'fake-model' }));
console.log(JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Write', input: { file_path: 'NOTES.md' } }] } }));
console.log(JSON.stringify({ type: 'result', subtype: 'success', result: 'Wrote NOTES.md' }));
`);
  chmodSync(bin, 0o755);
  c.store.upsertConnection({ ...c.store.getConnection('conn_claude')!, executable: bin });
  const dev = c.store.listWorkers().find((w) => w.role === 'developer')!;
  c.store.saveWorker({ ...dev, connectionId: 'conn_claude' });

  const src = path.join(data, 'skill-src', 'demo-skill');
  mkdirSync(src, { recursive: true });
  writeFileSync(path.join(src, 'SKILL.md'), '---\nname: demo-skill\ndescription: A demo\n---\nDo the demo.');
  c.skills.installFromFolder(path.dirname(src));
  c.saveMcpServer({ id: 'playwright', label: 'Playwright', command: 'npx', args: ['@playwright/mcp@latest'], enabled: true, preset: 'playwright' });
  c.setLoadout(dev.id, { skills: ['demo-skill'], mcp: [] });

  const j = await c.startJob({ workerId: dev.id, projectId: p.id, prompt: 'Write some notes', mcp: ['playwright'] });
  await waitFor(() => c.store.getJob(j.id)!.status !== 'running', 30_000);
  const done = c.store.getJob(j.id)!;
  assert.equal(done.status, 'done', done.summary ?? '');
  assert.equal(done.filesChanged, 1);
  const rec = JSON.parse(readFileSync(record, 'utf8'));
  assert.equal(rec.injected, true, 'skill was in .claude/skills during the run');
  assert.ok(rec.args.includes('--add-dir'));
  assert.ok(rec.args.join(' ').includes('mcp__playwright'));
  assert.ok(rec.cfg.mcpServers.playwright, 'per-run MCP config');
  assert.match(rec.prompt, /demo-skill/);
  const files = await gitOut(done.cwd!, ['show', '--name-only', '--format=', 'HEAD']);
  assert.equal(files.trim(), 'NOTES.md', 'only the agent edit is committed');
  assert.ok(!existsSync(path.join(done.cwd!, '.claude')), 'injected skills were cleaned up');
  assert.equal(await gitOut(p.root, ['status', '--porcelain']), '', 'owner checkout untouched');
  await c.shutdown();
});

test('permissions are enforced: blocked tools reach the CLI, deletions without permission are restored, usage is recorded', async () => {
  const data = tmpData('perm');
  const c = await makeCoordinator(data);
  const p = await c.createSampleProject();
  const bin = path.join(data, 'fake-claude-2.mjs');
  const record = path.join(data, 'argv2.json');
  writeFileSync(bin, `#!/usr/bin/env node
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
readFileSync(0, 'utf8');
writeFileSync(${JSON.stringify(record)}, JSON.stringify(process.argv.slice(2)));
rmSync('README.md');
writeFileSync('NEW.md', 'new\\n');
console.log(JSON.stringify({ type: 'result', subtype: 'success', result: 'done', usage: { input_tokens: 1000, cache_creation_input_tokens: 200, cache_read_input_tokens: 5000, output_tokens: 300 }, total_cost_usd: 0.05 }));
`);
  chmodSync(bin, 0o755);
  c.store.upsertConnection({ ...c.store.getConnection('conn_claude')!, executable: bin });
  const id = 'wrk_intern';
  c.store.saveWorker({ id, name: 'Intern', role: 'developer', instructions: '', connectionId: 'conn_claude', model: null, active: true, archived: false, operations: ['read', 'write'], projectScope: null, version: 0 });
  c.setProfile(id, { title: 'Intern', skin: 2, hair: 3 });
  const j = await c.startJob({ workerId: id, projectId: p.id, prompt: 'Tidy up' });
  await waitFor(() => c.store.getJob(j.id)!.status !== 'running', 30_000);
  const done = c.store.getJob(j.id)!;
  assert.equal(done.status, 'done', done.summary ?? '');
  const args: string[] = JSON.parse(readFileSync(record, 'utf8'));
  assert.equal(args[args.indexOf('--disallowedTools') + 1], 'Bash,WebFetch,WebSearch');
  const files = (await gitOut(done.cwd!, ['show', '--name-status', '--format=', 'HEAD'])).trim();
  assert.equal(files, 'A\tNEW.md', 'README deletion was reverted, the new file kept');
  assert.deepEqual(done.usage, { inputTokens: 1200, outputTokens: 300, cacheReadTokens: 5000, costUsd: 0.05 });
  const dash = c.dashboard();
  assert.equal(dash.totals.input, 1200);
  assert.equal(dash.totals.output, 300);
  assert.ok(dash.byAgent.some((a) => a.workerId === id && a.cost === 0.05));
  assert.equal(dash.byDay.length, 14);
  assert.equal(c.snapshot().profiles[id]!.title, 'Intern');

  // discard the job: worktree and branch go away
  await c.discardJob(j.id);
  assert.ok(!existsSync(done.cwd!));
  assert.equal((await gitOut(p.root, ['branch', '--list', done.branch!])).trim(), '');
  await c.shutdown();
});

test('repositories: remove with cleanup forgets tasks and jobs and deletes only Specwing worktrees; shell cd stays inside', async () => {
  const c = await makeCoordinator();
  const p = await c.createSampleProject();
  const dev = c.store.listWorkers().find((w) => w.role === 'developer')!;
  const j = await c.startJob({ workerId: dev.id, projectId: p.id, prompt: 'Simulated work' });
  await assert.rejects(c.removeProject(p.id), /has work running/);
  await waitFor(() => c.store.getJob(j.id)!.status !== 'running', 20_000);
  const wt = c.store.getJob(j.id)!.cwd!;

  const out: string[] = [];
  c.opts.onLog = (_i, chunk) => out.push(chunk);
  let r = await c.runShell({ termId: 'term_x', scope: { kind: 'project', id: p.id }, command: 'cd src' });
  assert.equal(r.cwd, 'src');
  r = await c.runShell({ termId: 'term_x', scope: { kind: 'project', id: p.id }, command: 'ls', cwd: r.cwd });
  assert.match(out.join(''), /cart\.ts/);
  r = await c.runShell({ termId: 'term_x', scope: { kind: 'project', id: p.id }, command: 'cd ../..', cwd: 'src' });
  assert.equal(r.cwd, 'src');
  assert.match(out.join(''), /stays inside/);

  await c.removeProject(p.id, { cleanup: true });
  assert.equal(c.store.listProjects().length, 0);
  assert.equal(c.store.listJobs().length, 0);
  assert.ok(!existsSync(wt), 'job worktree removed');
  assert.ok(!existsSync(p.root), 'the bundled sample (owned by Specwing) is removed');
  await c.shutdown();
});
