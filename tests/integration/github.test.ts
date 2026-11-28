// Pull-request delivery against a local bare repository standing in for github.com, and a
// fake `gh` CLI that keeps PR state in a JSON file. This exercises push, PR creation,
// duplicate-delivery reuse and crash reconciliation without network access.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, chmodSync, readFileSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { makeCoordinator, settle, BRIEF } from './helpers.ts';
import { Coordinator } from '../../src/core/coordinator.ts';
import * as G from '../../src/core/git.ts';
import { deliverPullRequest } from '../../src/core/delivery.ts';

const FAKE_GH = `#!/usr/bin/env node
const fs = require('fs');
const db = process.env.FAKE_GH_DB;
const read = () => (fs.existsSync(db) ? JSON.parse(fs.readFileSync(db, 'utf8')) : []);
const write = (x) => fs.writeFileSync(db, JSON.stringify(x));
const a = process.argv.slice(2);
const opt = (n) => { const i = a.indexOf(n); return i >= 0 ? a[i + 1] : undefined; };
const stdin = () => { try { return fs.readFileSync(0, 'utf8'); } catch { return ''; } };
if (a[0] === 'auth') { process.exit(0); }
if (a[0] === 'pr' && a[1] === 'list') {
  const prs = read().filter((p) => p.head === opt('--head') && p.base === opt('--base'));
  console.log(JSON.stringify(prs.map(({ number, url, state, isDraft, headRefOid, body }) => ({ number, url, state, isDraft, headRefOid, body }))));
  process.exit(0);
}
if (a[0] === 'pr' && a[1] === 'create') {
  const prs = read();
  const n = prs.length + 1;
  prs.push({ number: n, url: 'https://github.com/acme/shop/pull/' + n, state: 'OPEN', isDraft: a.includes('--draft'), head: opt('--head'), base: opt('--base'), headRefOid: 'pushed', body: stdin(), title: opt('--title') });
  write(prs); console.log(prs[n - 1].url); process.exit(0);
}
if (a[0] === 'pr' && a[1] === 'edit') { const prs = read(); const p = prs.find((x) => x.number === Number(a[2])); p.body = stdin(); p.title = opt('--title'); write(prs); process.exit(0); }
if (a[0] === 'pr' && a[1] === 'ready') { const prs = read(); const p = prs.find((x) => x.number === Number(a[a.length - 3] === '--undo' ? a[a.length - 3 + 1] : a[2])); if (p) p.isDraft = a.includes('--undo'); write(prs); process.exit(0); }
console.error('fake gh: unsupported ' + a.join(' ')); process.exit(1);
`;

function setupFakeGitHub(): { bin: string; db: string; bare: string } {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'sw fake gh '));
  const bin = path.join(dir, 'bin');
  mkdirSync(bin, { recursive: true });
  writeFileSync(path.join(bin, 'gh'), FAKE_GH);
  chmodSync(path.join(bin, 'gh'), 0o755);
  const bare = path.join(dir, 'shop.git');
  return { bin, db: path.join(dir, 'prs.json'), bare };
}
test('PR delivery pushes the branch, opens one PR, reuses it on a duplicate delivery, and reconciles after a crash', async () => {
  const gh = setupFakeGitHub();
  process.env.PATH = `${gh.bin}${path.delimiter}${process.env.PATH}`;
  process.env.FAKE_GH_DB = gh.db;
  process.env.GIT_CONFIG_COUNT = '1';
  process.env.GIT_CONFIG_KEY_0 = `url.${gh.bare}.insteadOf`;
  process.env.GIT_CONFIG_VALUE_0 = 'https://github.com/acme/shop.git';

  const c = await makeCoordinator();
  const sample = await c.createSampleProject();
  await G.git(path.dirname(gh.bare), ['clone', '-q', '--bare', '--', sample.root, gh.bare]);
  await G.git(sample.root, ['remote', 'add', 'origin', 'https://github.com/acme/shop.git']);
  const { project } = await c.openProject(sample.root);
  assert.equal(project.id, sample.id);
  assert.equal(project.remoteUrl, 'https://github.com/acme/shop.git');
  c.store.saveRule(project.id, 'Unavailable inventory', 'Show it disabled', 'Owner');

  const t = await settle(c, (await c.assignTask({ projectId: project.id, brief: BRIEF, target: 'pull_request', idempotencyKey: 'gh1' })).id);
  assert.equal(t.status, 'delivered', t.nextAction ?? '');
  let prs = JSON.parse(readFileSync(gh.db, 'utf8'));
  assert.equal(prs.length, 1);
  assert.equal(prs[0].isDraft, false, 'all criteria verified → ready for review');
  assert.match(prs[0].body, /\| AC-2 \|/);
  assert.match(prs[0].body, new RegExp(`specwing-task:${t.id}`));
  assert.equal(await G.gitOut(gh.bare, ['rev-parse', `refs/heads/${t.branch}`]), t.candidateSha);

  // Duplicate delivery command for the same run reuses the PR.
  const again = await deliverPullRequest({ worktree: t.worktree!, remoteUrl: project.remoteUrl, branch: t.branch!, base: 'main', title: t.title, body: 'updated', marker: c.marker(t), ready: true });
  assert.equal(again.status, 'updated');
  prs = JSON.parse(readFileSync(gh.db, 'utf8'));
  assert.equal(prs.length, 1);

  // Crash after the PR was published but before its URL was saved.
  c.store.db.prepare("DELETE FROM receipts WHERE kind = 'pull_request'").run();
  c.store.updateTask(t.id, { status: 'delivering' });
  c.store.close();
  const c2 = new Coordinator(c.opts);
  await c2.bootstrap();
  const rc = c2.store.listReceipts(t.id).find((r) => r.kind === 'pull_request');
  assert.equal(rc?.url, 'https://github.com/acme/shop/pull/1');
  assert.ok(c2.store.eventsAfter(0, t.id).some((e) => e.kind === 'reconciled'));

  // A PR closed outside Specwing is reported, not reopened.
  prs[0].state = 'CLOSED';
  writeFileSync(gh.db, JSON.stringify(prs));
  const closed = await deliverPullRequest({ worktree: t.worktree!, remoteUrl: project.remoteUrl, branch: t.branch!, base: 'main', title: t.title, body: 'x', marker: c.marker(t), ready: true });
  assert.equal(closed.status, 'closed_externally');
  assert.equal(JSON.parse(readFileSync(gh.db, 'utf8')).length, 1);
  await c2.shutdown();
});
