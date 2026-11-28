import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  parseFrontmatter, findSkillDirs, SkillLibrary, launchSpec, claudeMcpConfig, codexMcpArgs, normalizeMcp, validateGitUrl, splitGitHubTreeUrl, defaultMcpServers,
} from '../../src/core/skills.ts';
import { claudeArgs, describeEvent } from '../../src/core/adapters/cli.ts';
import { Store } from '../../src/core/db.ts';
import { QUICK_ACTIONS, SKILL_CATALOG, MCP_PRESETS } from '../../src/shared/catalog.ts';

function skillDir(root: string, name: string, desc = 'Does a thing') {
  const d = path.join(root, name);
  mkdirSync(d, { recursive: true });
  writeFileSync(path.join(d, 'SKILL.md'), `---\nname: ${name}\ndescription: ${desc}\n---\n\n# ${name}\n`);
  return d;
}

test('skills: frontmatter, discovery, folder install, inject and cleanup', () => {
  assert.deepEqual(parseFrontmatter('---\nname: x\ndescription: "Hello: world"\n---\nbody'), { name: 'x', description: 'Hello: world' });
  assert.deepEqual(parseFrontmatter('---\nname: y\ndescription: >\n  line one\n  line two\n---'), { name: 'y', description: 'line one line two' });
  assert.deepEqual(parseFrontmatter('no frontmatter'), {});

  const src = mkdtempSync(path.join(os.tmpdir(), 'sw-skill-src-'));
  skillDir(path.join(src, 'skills'), 'alpha');
  skillDir(path.join(src, 'skills'), 'beta', 'Second');
  mkdirSync(path.join(src, 'node_modules', 'zzz'), { recursive: true });
  writeFileSync(path.join(src, 'node_modules', 'zzz', 'SKILL.md'), '---\nname: nope\n---');
  assert.equal(findSkillDirs(src).length, 2, 'node_modules is ignored');

  const data = mkdtempSync(path.join(os.tmpdir(), 'sw-skill-data-'));
  const lib = new SkillLibrary(data);
  const installed = lib.installFromFolder(src);
  assert.deepEqual(installed.map((s) => s.id).sort(), ['alpha', 'beta']);
  assert.equal(lib.get('beta')?.description, 'Second');
  assert.match(lib.get('alpha')!.source, /^folder:/);

  const wt = mkdtempSync(path.join(os.tmpdir(), 'sw-wt-'));
  const created = lib.inject(wt, lib.resolve(['alpha', 'missing']));
  assert.equal(created.length, 1);
  assert.ok(existsSync(path.join(wt, '.claude', 'skills', 'alpha', 'SKILL.md')));
  assert.ok(!existsSync(path.join(wt, '.claude', 'skills', 'alpha', '.specwing-skill.json')), 'library metadata is not copied');
  lib.cleanup(created, wt);
  assert.ok(!existsSync(path.join(wt, '.claude')), 'injected folders are removed before commit');

  // a repository that ships its own copy is left alone
  skillDir(path.join(wt, '.claude', 'skills'), 'alpha', 'repo copy');
  assert.equal(lib.inject(wt, lib.resolve(['alpha'])).length, 0);
  assert.deepEqual(readdirSync(path.join(wt, '.claude', 'skills')), ['alpha']);

  lib.remove('beta');
  assert.equal(lib.get('beta'), null);
  assert.throws(() => lib.remove('../escape'), /Invalid skill id/);
});

test('skills: git URL validation and GitHub tree URLs', () => {
  assert.throws(() => validateGitUrl('--upload-pack=evil'), /Git URL/);
  assert.throws(() => validateGitUrl('http://example.com/r.git'), /https/);
  assert.throws(() => validateGitUrl('https://user:pw@github.com/o/r.git'), /credentials/);
  assert.equal(validateGitUrl(' https://github.com/o/r.git '), 'https://github.com/o/r.git');
  assert.deepEqual(splitGitHubTreeUrl('https://github.com/anthropics/skills/tree/main/skills/frontend-design'), {
    repo: 'https://github.com/anthropics/skills.git', path: 'skills/frontend-design',
  });
  assert.deepEqual(splitGitHubTreeUrl('https://github.com/o/r.git'), { repo: 'https://github.com/o/r.git', path: null });
});

test('mcp: presets, Windows shims, Claude config and Codex overrides', () => {
  const pw = defaultMcpServers().find((s) => s.id === 'playwright')!;
  assert.equal(pw.enabled, false, 'presets start switched off');
  assert.deepEqual(launchSpec(pw, 'win32'), { command: 'cmd', args: ['/c', 'npx', '@playwright/mcp@latest'] });
  assert.deepEqual(launchSpec(pw, 'linux'), { command: 'npx', args: ['@playwright/mcp@latest'] });
  const custom = normalizeMcp({ id: 'My Server', command: 'node', args: ['srv.js'], env: { API_KEY: 'x', 'bad key': 'y' } });
  assert.equal(custom.id, 'my_server');
  assert.deepEqual(custom.env, { API_KEY: 'x' });
  assert.throws(() => normalizeMcp({ id: 'x' }), /command/);
  const cfg = claudeMcpConfig([custom]);
  assert.deepEqual(cfg.mcpServers.my_server, { command: 'node', args: ['srv.js'], env: { API_KEY: 'x' } });
  assert.deepEqual(codexMcpArgs([custom]), [
    '-c', 'mcp_servers.my_server.command="node"', '-c', 'mcp_servers.my_server.args=["srv.js"]', '-c', 'mcp_servers.my_server.env={ API_KEY = "x" }',
  ]);
});

test('claude args: skills via --add-dir, MCP via --mcp-config and pre-approved tool names', () => {
  const base: any = { worker: { model: null }, writable: false, extras: undefined };
  assert.deepEqual(claudeArgs(base), ['-p', '--output-format', 'stream-json', '--verbose', '--permission-mode', 'plan', '--allowedTools', 'Read,Grep,Glob']);
  const skill = { id: 'frontend-design', name: 'Frontend design', description: '', dir: '/data/skills/frontend-design', source: '', installedAt: '', sizeBytes: 0 };
  const mcp = normalizeMcp({ id: 'playwright', command: 'npx', args: [], enabled: true });
  const a = claudeArgs({ ...base, writable: true, extras: { skills: [skill], mcp: [mcp], mcpConfigPath: '/data/mcp/run.json' } });
  assert.deepEqual(a, [
    '-p', '--output-format', 'stream-json', '--verbose', '--permission-mode', 'acceptEdits', '--allowedTools', 'Skill,mcp__playwright',
    '--mcp-config', '/data/mcp/run.json', '--add-dir', '/data/skills/frontend-design',
  ]);
});

test('terminal lines: provider events become readable text', () => {
  assert.equal(describeEvent({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Bash', input: { command: 'npm test' } }] } }), '▸ Bash npm test');
  assert.equal(describeEvent({ type: 'result', result: 'Done', total_cost_usd: 0.0123 }), '✓ Done · $0.012');
  assert.equal(describeEvent({ type: 'item.started', item: { type: 'command_execution', command: 'ls' } }), '$ ls');
  assert.equal(describeEvent({ type: 'unknown' }), null);
});

test('jobs: stored, updated and listed newest first', () => {
  const s = new Store(':memory:');
  const job = {
    id: 'job_1', workerId: 'wrk_1', workerName: 'Dev', projectId: 'prj_1', title: 'Design', prompt: 'p', quickAction: 'design', mode: 'worktree' as const,
    skills: ['frontend-design'], mcp: ['playwright'], status: 'running' as const, cwd: null, branch: null, baseSha: null, headSha: null, filesChanged: 0,
    summary: null, simulated: true, logPath: null, createdAt: '2026-01-01T00:00:00Z', endedAt: null, usage: null, model: null,
  };
  s.insertJob(job);
  s.insertJob({ ...job, id: 'job_2', createdAt: '2026-01-02T00:00:00Z' });
  const j = s.updateJob('job_1', { status: 'done', filesChanged: 3, simulated: false, usage: { inputTokens: 1200, outputTokens: 300, costUsd: 0.02 }, model: 'm1' });
  assert.deepEqual(j.usage, { inputTokens: 1200, outputTokens: 300, costUsd: 0.02 });
  assert.equal(j.model, 'm1');
  assert.equal(j.status, 'done');
  assert.equal(j.filesChanged, 3);
  assert.equal(j.simulated, false);
  assert.deepEqual(j.skills, ['frontend-design']);
  assert.deepEqual(s.listJobs().map((x) => x.id), ['job_2', 'job_1']);
});

test('catalog: quick actions only reference known skills and MCP presets', () => {
  const skills = new Set(SKILL_CATALOG.map((s) => s.id));
  const mcp = new Set(MCP_PRESETS.map((m) => m.id));
  for (const q of QUICK_ACTIONS) {
    for (const id of q.skills) assert.ok(skills.has(id), `${q.id} → unknown skill ${id}`);
    for (const id of q.mcp) assert.ok(mcp.has(id), `${q.id} → unknown MCP ${id}`);
  }
  assert.ok(QUICK_ACTIONS.some((q) => q.skills.includes('cartoon-3d-short')));
});
