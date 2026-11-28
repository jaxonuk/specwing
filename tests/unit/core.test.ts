import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { redact, slugify, deriveTitle, assertInside, clip } from '../../src/core/util.ts';
import { acceptanceMarkdown, summarizeRecord } from '../../src/core/acceptance.ts';
import { Store } from '../../src/core/db.ts';
import { extractJson, classifyFailure } from '../../src/core/adapters/types.ts';
import { resolveExecutable } from '../../src/core/adapters/cli.ts';
import { capabilityMismatch, defaultTeam } from '../../src/core/team.ts';
import { failureExcerpt } from '../../src/core/checks.ts';
import { parseIssueUrl, parseGitHubRemote } from '../../src/core/delivery.ts';
import type { Criterion } from '../../src/core/types.ts';

test('redact removes tokens and key-value secrets', () => {
  const s = redact('token=abcdef123456 ghp_' + 'a'.repeat(36) + ' Bearer abcdefghijklmnopqrstuvwx sk-' + 'b'.repeat(30));
  assert.ok(!s.includes('abcdef123456'));
  assert.ok(!s.includes('ghp_aaaa'));
  assert.ok(!s.includes('sk-bbbb'));
  assert.match(s, /token=\[REDACTED\]/);
});

test('slugify and deriveTitle handle Unicode and long briefs', () => {
  assert.equal(slugify('Ẩn kích cỡ đã hết — Größe!'), 'an-kich-co-đa-het-große');
  assert.equal(deriveTitle('Customers can add sold-out sizes to their cart. Fix it.'), 'Customers can add sold-out sizes to their cart');
  assert.ok(deriveTitle('x'.repeat(200)).length <= 70);
});

test('assertInside rejects traversal and symlink escape', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'sw root '));
  const outside = mkdtempSync(path.join(os.tmpdir(), 'sw-out-'));
  mkdirSync(path.join(root, 'src'));
  symlinkSync(outside, path.join(root, 'link'));
  assert.ok(assertInside(root, 'src/new file ✓.ts').endsWith('new file ✓.ts'));
  assert.throws(() => assertInside(root, '../escape.txt'));
  assert.throws(() => assertInside(root, 'link/evil.txt'));
});

test('clip keeps head and tail', () => {
  const c = clip('a'.repeat(1000) + 'END', 200);
  assert.ok(c.length < 260 && c.endsWith('END'));
});

test('acceptance markdown puts rows needing attention first and escapes pipes', () => {
  const base = { evidenceId: null, staleReason: null, manualBy: null, manualReason: null };
  const crit: Criterion[] = [
    { ...base, id: 'AC-1', behavior: 'Passes | ok', evidenceNeeded: '', visual: false, result: 'passed', checkedRevision: 'abc1234567' },
    { ...base, id: 'AC-2', behavior: 'Visual', evidenceNeeded: '', visual: true, result: 'passed', checkedRevision: 'abc1234567' },
    { ...base, id: 'AC-3', behavior: 'Fails', evidenceNeeded: '', visual: false, result: 'failed', checkedRevision: 'abc1234567' },
  ];
  const md = acceptanceMarkdown(crit, () => [], { candidate: 'abc1234567', hasScreenshot: () => false });
  const rows = md.split('\n').filter((l) => l.startsWith('| AC-'));
  assert.equal(rows[0]!.slice(0, 6), '| AC-2');
  assert.match(rows[0]!, /no browser screenshot/);
  assert.match(md, /Passes \\\| ok/);
  assert.equal(summarizeRecord(crit).complete, false);
});

test('store: migrations, events cursor, idempotent tasks, worker versions, rule history', () => {
  const s = new Store(':memory:');
  assert.equal(s.schemaVersion(), 3);
  const p = s.upsertProject({ name: 'p', root: '/x', baseBranch: 'main', remoteUrl: null, isSample: false, teamPreset: null });
  const t = {
    id: 'tsk_1', projectId: p.id, title: 'T', brief: 'B', issueUrl: null, target: 'local_patch' as const, status: 'queued' as const, baseSha: null, branch: null,
    worktree: null, candidateSha: null, repairRounds: 0, maxRepairRounds: 2, nextAction: null, currentOwner: null, policyVersion: 0, createdAt: 'a', updatedAt: 'a',
  };
  s.insertTask(t, 'key-1');
  assert.throws(() => s.insertTask({ ...t, id: 'tsk_2' }, 'key-1'));
  assert.equal(s.findTaskByIdempotency('key-1')?.id, 'tsk_1');
  const seen: number[] = [];
  s.listeners.add((e) => seen.push(e.seq));
  const e1 = s.addEvent('tsk_1', 'x', 'one');
  s.addEvent('tsk_1', 'x', 'two');
  assert.deepEqual(s.eventsAfter(e1.seq).map((e) => e.message), ['two']);
  assert.equal(seen.length, 2);
  const [w] = defaultTeam('conn_fixture');
  s.saveWorker(w!);
  s.saveWorker({ ...w!, name: 'Renamed analyst' });
  assert.equal(s.getWorker(w!.id)!.version, 2);
  const r1 = s.saveRule(p.id, 'Inventory', 'Disable sold-out sizes', 'Owner');
  const r2 = s.saveRule(p.id, 'Inventory', 'Hide sold-out sizes', 'Owner', r1.id);
  assert.equal(r2.version, 2);
  assert.equal(s.activeRules(p.id)[0]!.rule, 'Hide sold-out sizes');
  assert.equal(s.ruleHistory(r1.id).length, 2);
});

test('extractJson tolerates fences and partial output; classifyFailure recognizes quota and auth', () => {
  assert.deepEqual(extractJson('Here:\n```json\n{"a":1}\n```'), { a: 1 });
  assert.equal(extractJson('{"a": 1, "b": [1, 2'), null);
  assert.equal(classifyFailure('Error: 429 Too Many Requests'), 'rate_limited');
  assert.equal(classifyFailure('You are not logged in. Please log in.'), 'auth_required');
  assert.equal(classifyFailure('segfault'), 'error');
});

test('resolveExecutable turns an npm .cmd shim into a node + entry argv', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'sw shim '));
  mkdirSync(path.join(dir, 'node_modules', '@openai', 'codex', 'bin'), { recursive: true });
  writeFileSync(path.join(dir, 'node_modules', '@openai', 'codex', 'bin', 'codex.js'), '');
  writeFileSync(path.join(dir, 'codex.cmd'), '@ECHO off\r\n"%_prog%"  "%dp0%\\node_modules\\@openai\\codex\\bin\\codex.js" %*\r\n');
  const argv = resolveExecutable(path.join(dir, 'codex.cmd'));
  assert.ok(argv && argv.length === 2 && argv[1]!.endsWith('codex.js'));
  assert.equal(resolveExecutable(path.join(dir, 'missing.exe')), null);
});

test('capability mismatches are reported before a job starts', () => {
  const team = defaultTeam('c');
  const reviewer = team.find((w) => w.role === 'reviewer')!;
  assert.match(capabilityMismatch(reviewer, 'developer', 'p') ?? '', /missing write/);
  assert.match(capabilityMismatch({ ...reviewer, active: false }, 'reviewer', 'p') ?? '', /paused/);
  assert.match(capabilityMismatch({ ...reviewer, projectScope: ['other'] }, 'reviewer', 'p') ?? '', /not scoped/);
  assert.equal(capabilityMismatch(reviewer, 'reviewer', 'p'), null);
});

test('failureExcerpt picks lines near the first failure', () => {
  const log = Array.from({ length: 100 }, (_, i) => `line ${i}`).join('\n') + '\nnot ok 3 - AC-3 cart\n  expected 409';
  assert.match(failureExcerpt(log), /not ok 3/);
});

test('issue URLs and remotes parse strictly', () => {
  assert.deepEqual(parseIssueUrl('https://github.com/acme/shop/issues/12'), { owner: 'acme', repo: 'shop', number: 12 });
  assert.equal(parseIssueUrl('https://github.com/acme/shop/pull/12'), null);
  assert.deepEqual(parseGitHubRemote('git@github.com:acme/shop.git'), { owner: 'acme', repo: 'shop' });
  assert.equal(parseGitHubRemote('https://gitlab.com/acme/shop.git'), null);
});
