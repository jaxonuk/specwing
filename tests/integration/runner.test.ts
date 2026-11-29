import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { makeCoordinator, settle, BRIEF, tmpData, waitFor } from './helpers.ts';
import { Coordinator } from '../../src/core/coordinator.ts';
import * as G from '../../src/core/git.ts';
import { deliverLocalStaging } from '../../src/core/delivery.ts';
import { loadRepoConfig } from '../../src/core/checks.ts';
import { run, ownedProcessCount } from '../../src/core/proc.ts';
import type { Adapter } from '../../src/core/adapters/types.ts';

const BOT = { GIT_AUTHOR_NAME: 'Owner', GIT_AUTHOR_EMAIL: 'o@x', GIT_COMMITTER_NAME: 'Owner', GIT_COMMITTER_EMAIL: 'o@x' };

test('demo path: failing browser check, automatic repair, passing revision, valid patch', async () => {
  const c = await makeCoordinator();
  const p = await c.createSampleProject();
  const t0 = await c.assignTask({ projectId: p.id, brief: BRIEF, target: 'local_patch', idempotencyKey: 'k1' });
  const t = await settle(c, t0.id);
  assert.equal(t.status, 'delivered');
  const d = c.taskDetail(t.id)!;
  const browser = d.checks.filter((k) => k.checkId === 'browser');
  assert.deepEqual(browser.map((k) => k.status), ['failed', 'passed']);
  assert.notEqual(browser[0]!.revision, browser[1]!.revision);
  assert.match(readFileSync(browser[0]!.logPath, 'utf8'), /Expected \[data-size="M"\] to be enabled/);
  assert.ok(d.criteria.every((x) => x.result === 'passed' && x.checkedRevision === t.candidateSha));
  const patch = d.artifacts.find((a) => a.kind === 'patch')!;
  assert.equal(patch.data.applies, true);
  assert.ok(d.artifacts.some((a) => a.kind === 'screenshot' && a.revision === t.candidateSha && a.data.criteria.includes('AC-1')));
  assert.equal(d.receipts.some((r) => r.kind === 'pull_request'), false, 'local patch never masquerades as a PR');
  assert.equal(d.cost, 'No model spend (simulated)');
  assert.ok(d.attempts.every((a) => a.simulated));
  // the saved decision became a versioned repository rule
  assert.ok(c.store.activeRules(p.id).some((r) => r.topic === 'Unavailable inventory'));
  await c.shutdown();
});

test('parallel tickets use distinct branches and worktrees; owner checkout and uncommitted files are untouched; saved rule is reused', async () => {
  const c = await makeCoordinator();
  const p = await c.createSampleProject();
  c.store.saveRule(p.id, 'Unavailable inventory', 'Show it disabled and struck through', 'Owner');
  const ownerHead = await G.gitOut(p.root, ['rev-parse', 'HEAD']);
  writeFileSync(path.join(p.root, 'WIP notes ✎.txt'), 'owner work in progress');
  writeFileSync(path.join(p.root, 'src', 'inventory.ts'), readFileSync(path.join(p.root, 'src', 'inventory.ts'), 'utf8') + '\n// owner edit\n');
  const [a, b] = await Promise.all([
    c.assignTask({ projectId: p.id, brief: BRIEF, target: 'local_patch', idempotencyKey: 'pa' }),
    c.assignTask({ projectId: p.id, brief: BRIEF + ' (second)', target: 'local_patch', idempotencyKey: 'pb' }),
  ]);
  const [ta, tb] = await Promise.all([settle(c, a.id), settle(c, b.id)]);
  assert.equal(ta.status, 'delivered');
  assert.equal(tb.status, 'delivered');
  assert.equal(c.store.listDecisions(a.id).length, 0, 'no question asked when a saved rule answers it');
  assert.ok(c.store.eventsAfter(0, a.id).some((e) => e.kind === 'rule_applied'));
  assert.notEqual(ta.branch, tb.branch);
  assert.notEqual(ta.worktree, tb.worktree);
  assert.equal(await G.gitOut(p.root, ['rev-parse', 'HEAD']), ownerHead);
  assert.equal(readFileSync(path.join(p.root, 'WIP notes ✎.txt'), 'utf8'), 'owner work in progress');
  assert.match(readFileSync(path.join(p.root, 'src', 'inventory.ts'), 'utf8'), /owner edit/);
  await c.shutdown();
});

test('pressing Assign twice returns the same task and starts one run', async () => {
  const c = await makeCoordinator();
  const p = await c.createSampleProject();
  const [x, y] = await Promise.all([
    c.assignTask({ projectId: p.id, brief: BRIEF, target: 'local_patch', idempotencyKey: 'same' }),
    c.assignTask({ projectId: p.id, brief: BRIEF, target: 'local_patch', idempotencyKey: 'same' }),
  ]).catch(async () => {
    // a racing insert is rejected by the unique key; the retry finds the original
    const t = c.store.findTaskByIdempotency('same')!;
    return [t, t];
  });
  assert.equal(x.id, y.id);
  await settle(c, x.id);
  assert.equal(c.store.listTasks().length, 1);
  await c.shutdown();
});

test('missing test runtime produces an actionable blocked state', async () => {
  const c = await makeCoordinator();
  const p = await c.createSampleProject();
  const cfg = JSON.parse(readFileSync(path.join(p.root, 'specwing.json'), 'utf8'));
  cfg.checks[0].command = ['specwing-missing-runtime-xyz', '--test'];
  writeFileSync(path.join(p.root, 'specwing.json'), JSON.stringify(cfg, null, 2));
  await G.git(p.root, ['commit', '-qam', 'Use a runtime that is not installed'], { env: BOT });
  const t = await settle(c, (await c.assignTask({ projectId: p.id, brief: BRIEF, target: 'local_patch', idempotencyKey: 'rt' })).id);
  assert.equal(t.status, 'blocked');
  assert.match(t.nextAction ?? '', /could not be started.*retry/i);
  await c.shutdown();
});

test('protected paths and escapes are rejected; Unicode filenames round-trip through an exported patch', async () => {
  const c = await makeCoordinator();
  const p = await c.createSampleProject();
  const wt = path.join(c.opts.dataDir, 'wt ü');
  const base = await G.gitOut(p.root, ['rev-parse', 'HEAD']);
  await G.createWorktree(p.root, wt, 'test/unicode', base);
  assert.throws(() => G.writeWorkerFile(wt, 'specwing.json', '{}', ['specwing.json']), /protected/);
  assert.throws(() => G.writeWorkerFile(wt, '../outside.txt', 'x', []), /escapes/);
  assert.throws(() => G.writeWorkerFile(wt, '.git/config', 'x', []), /\.git/);
  await assert.rejects(G.applyWorkerPatch(wt, '--- a/.git/hooks/x\n+++ b/.git/hooks/x\n@@ -0,0 +1 @@\n+x\n', []), /\.git/);
  G.writeWorkerFile(wt, 'docs/größe – notes ✓.md', '# Größe\n', []);
  const sha = (await G.commitAll(wt, 'Add Unicode file'))!;
  const out = path.join(c.opts.dataDir, 'out', 'unicode.patch');
  await G.exportPatch(wt, base, sha, out);
  const v = await G.verifyPatchApplies(p.root, base, out, path.join(c.opts.dataDir, 'scratch'));
  assert.equal(v.ok, true, v.detail);
  await c.shutdown();
});

test('restart: an uncertain provider call is not replayed; retry resumes from the checkpoint', async () => {
  const dir = tmpData('restart');
  const c1 = await makeCoordinator(dir);
  const p = await c1.createSampleProject();
  c1.store.saveRule(p.id, 'Unavailable inventory', 'Show it disabled', 'Owner');
  const t = await c1.assignTask({ projectId: p.id, brief: BRIEF, target: 'local_patch', idempotencyKey: 'r' });
  await waitFor(() => c1.store.getTask(t.id)!.candidateSha !== null);
  // Simulate a crash in the middle of a provider call.
  c1.running.get(t.id)!.abort.abort();
  await c1.waitIdle(t.id);
  c1.store.updateTask(t.id, { status: 'repairing' });
  const att = c1.store.startAttempt({ taskId: t.id, step: 'repair:0', workerId: null, workerName: 'Developer', workerVersion: 1, role: 'developer', provider: 'codex', model: null, modelCertain: false, simulated: false });
  c1.store.markProviderCallStarted(att);
  c1.store.close();

  const c2 = new Coordinator(c1.opts);
  const { recovered } = await c2.bootstrap();
  assert.ok(recovered.includes(t.id));
  const after = c2.store.getTask(t.id)!;
  assert.equal(after.status, 'interrupted');
  assert.ok(c2.store.listAttempts(t.id).find((a) => a.id === att)!.status === 'interrupted');
  assert.equal(c2.running.size, 0, 'nothing replayed automatically');
  c2.retryTask(t.id);
  const done = await settle(c2, t.id);
  assert.equal(done.status, 'delivered');
  await c2.shutdown();
});

test('externally removed worktree is reconciled as interrupted with an explanation', async () => {
  const dir = tmpData('wt-gone');
  const c1 = await makeCoordinator(dir);
  const p = await c1.createSampleProject();
  c1.store.saveRule(p.id, 'Unavailable inventory', 'Show it disabled', 'Owner');
  const t = await c1.assignTask({ projectId: p.id, brief: BRIEF, target: 'local_patch', idempotencyKey: 'w' });
  await waitFor(() => c1.store.getTask(t.id)!.worktree !== null);
  c1.running.get(t.id)!.abort.abort();
  await c1.waitIdle(t.id);
  c1.store.updateTask(t.id, { status: 'verifying' });
  await G.removeWorktree(p.root, c1.store.getTask(t.id)!.worktree!);
  c1.store.close();
  const c2 = new Coordinator(c1.opts);
  await c2.bootstrap();
  assert.equal(c2.store.getTask(t.id)!.status, 'interrupted');
  assert.match(c2.store.getTask(t.id)!.nextAction ?? '', /removed outside Specwing/);
  await c2.shutdown();
});

test('provider quota pauses with the checkpoint intact, then retry completes', async () => {
  const c = await makeCoordinator();
  const p = await c.createSampleProject();
  c.store.saveRule(p.id, 'Unavailable inventory', 'Show it disabled', 'Owner');
  const real = c.adapters.fixture!;
  let limited = true;
  const flaky: Adapter = {
    kind: 'fixture', displayName: 'flaky', probe: real.probe.bind(real),
    run: async (i) => {
      if (limited && i.role === 'developer') {
        i.onProviderCallStarted();
        return { status: 'rate_limited', summary: '429 usage limit reached', structured: null, usage: null, model: null, modelCertain: false, simulated: true, raw: '' };
      }
      return real.run(i);
    },
  };
  c.adapters.fixture = flaky;
  const t = await settle(c, (await c.assignTask({ projectId: p.id, brief: BRIEF, target: 'local_patch', idempotencyKey: 'q' })).id);
  assert.equal(t.status, 'blocked');
  assert.match(t.nextAction ?? '', /quota/);
  assert.equal(c.store.getCriteria(t.id).length, 4, 'acceptance definition kept');
  limited = false;
  c.retryTask(t.id);
  assert.equal((await settle(c, t.id)).status, 'delivered');
  assert.equal(c.store.listArtifacts(t.id).filter((a) => a.kind === 'plan').length, 1, 'planning not redone');
  await c.shutdown();
});

test('a ticket the fixture does not know is blocked with an honest message', async () => {
  const c = await makeCoordinator();
  const p = await c.createSampleProject();
  const t = await settle(c, (await c.assignTask({ projectId: p.id, brief: 'Add a wishlist button to the product page.', target: 'local_patch', idempotencyKey: 'u' })).id);
  assert.equal(t.status, 'blocked');
  assert.match(t.nextAction ?? '', /live provider/);
  await c.shutdown();
});

test('pull request target is refused up front when the repository has no GitHub remote', async () => {
  const c = await makeCoordinator();
  const p = await c.createSampleProject();
  await assert.rejects(c.assignTask({ projectId: p.id, brief: BRIEF, target: 'pull_request', idempotencyKey: 'pr' }), /no GitHub remote/);
  await assert.rejects(c.assignTask({ projectId: p.id, brief: '', issueUrl: 'https://github.com/other/repo/issues/1', target: 'local_patch', idempotencyKey: 'is' }), /belongs to other\/repo/);
  await c.shutdown();
});

test('local staging: success needs the approved revision; a mismatch fails and keeps diagnostics', async () => {
  const c = await makeCoordinator();
  const p = await c.createSampleProject();
  const t = await settle(c, (await c.assignTask({ projectId: p.id, brief: BRIEF, target: 'staging', idempotencyKey: 's' })).id);
  assert.equal(t.status, 'delivered');
  const rc = c.store.listReceipts(t.id).find((r) => r.kind === 'staging')!;
  assert.equal(rc.status, 'done');
  assert.equal(rc.deployedRevision, t.candidateSha);
  const html = await (await fetch(rc.url! + '/products/classic-tee')).text();
  assert.match(html, new RegExp(`build ${t.candidateSha!.slice(0, 7)}`));
  const { config } = await loadRepoConfig(p.root, t.baseSha!);
  const wrong = await deliverLocalStaging({
    taskId: 'mismatch', repoRoot: p.root, candidate: t.candidateSha!, config, stagingDir: c.dir('staging'), artifactsDir: c.dir('artifacts', 'mismatch'),
    expectRevision: t.baseSha!,
  });
  assert.equal(wrong.ok, false);
  assert.match(wrong.detail, /not the approved revision/);
  await c.shutdown();
});

test('staging is refused when required checks are red, so no deployment happens', async () => {
  const c = await makeCoordinator();
  const p = await c.createSampleProject();
  const t0 = await c.assignTask({ projectId: p.id, brief: BRIEF, target: 'staging', idempotencyKey: 'red', maxRepairRounds: 0 });
  const t = await settle(c, t0.id);
  assert.equal(t.status, 'blocked');
  assert.match(t.nextAction ?? '', /requires passing browser/);
  assert.equal(c.store.listReceipts(t.id).some((r) => r.kind === 'staging'), false);
  await c.shutdown();
});

test('stale evidence is recorded when the candidate changes; manual acceptance records author and reason', async () => {
  const c = await makeCoordinator();
  const p = await c.createSampleProject();
  const t = await settle(c, (await c.assignTask({ projectId: p.id, brief: BRIEF, target: 'local_patch', idempotencyKey: 'st' })).id);
  const staleEvents = c.store.eventsAfter(0, t.id).filter((e) => e.kind === 'revision');
  assert.equal(staleEvents.length, 2);
  c.store.invalidateCriteria(t.id, 'Candidate changed from aaaaaaa to bbbbbbb');
  c.acceptCriterion({ taskId: t.id, criterionId: 'AC-2', by: 'Mai', reason: 'Checked on a phone' });
  const crit = c.store.getCriteria(t.id);
  assert.equal(crit.find((x) => x.id === 'AC-1')!.staleReason, 'Candidate changed from aaaaaaa to bbbbbbb');
  assert.equal(crit.find((x) => x.id === 'AC-2')!.result, 'accepted_manually');
  assert.match(c.reportMarkdown(t.id, { includeHeader: false }), /accepted by Mai: Checked on a phone/);
  await c.shutdown();
});

test('cancel stops the owned child process tree', async () => {
  const ac = new AbortController();
  const dir = mkdtempSync(path.join(os.tmpdir(), 'sw-cancel-'));
  const script = path.join(dir, 'tree.mjs');
  writeFileSync(script, `import { spawn } from 'node:child_process'; import { writeFileSync } from 'node:fs';
const k = spawn(process.execPath, ['-e', 'setInterval(()=>{}, 1000)'], { stdio: 'ignore' });
writeFileSync(${JSON.stringify(path.join(dir, 'pid'))}, String(k.pid)); setInterval(() => {}, 1000);`);
  const p = run([process.execPath, script], { cwd: dir, signal: ac.signal });
  await waitFor(() => existsSync(path.join(dir, 'pid')));
  const grandchild = Number(readFileSync(path.join(dir, 'pid'), 'utf8'));
  ac.abort();
  const r = await p;
  assert.equal(r.canceled, true);
  await waitFor(() => {
    try {
      process.kill(grandchild, 0);
      return false;
    } catch {
      return true;
    }
  }, 5000);
  assert.equal(ownedProcessCount(), 0);
});

test('pause stops after the current safe checkpoint and resumes on retry', async () => {
  const c = await makeCoordinator();
  const p = await c.createSampleProject();
  c.store.saveRule(p.id, 'Unavailable inventory', 'Show it disabled', 'Owner');
  const t = await c.assignTask({ projectId: p.id, brief: BRIEF, target: 'local_patch', idempotencyKey: 'pz' });
  await waitFor(() => c.store.getTask(t.id)!.status === 'planning');
  c.pauseTask(t.id);
  await c.waitIdle(t.id);
  assert.equal(c.store.getTask(t.id)!.status, 'paused');
  c.retryTask(t.id);
  assert.equal((await settle(c, t.id)).status, 'delivered');
  await c.shutdown();
});

test('a moving base branch does not change the recorded base; the patch applies at that base', async () => {
  const c = await makeCoordinator();
  const p = await c.createSampleProject();
  c.store.saveRule(p.id, 'Unavailable inventory', 'Show it disabled', 'Owner');
  const t0 = await c.assignTask({ projectId: p.id, brief: BRIEF, target: 'local_patch', idempotencyKey: 'mb' });
  await waitFor(() => c.store.getTask(t0.id)!.baseSha !== null);
  writeFileSync(path.join(p.root, 'CHANGELOG.md'), '# Changes\n');
  await G.git(p.root, ['add', 'CHANGELOG.md']);
  await G.git(p.root, ['commit', '-qm', 'Base moves on'], { env: BOT });
  const t = await settle(c, t0.id);
  assert.equal(t.status, 'delivered');
  assert.notEqual(t.baseSha, await G.gitOut(p.root, ['rev-parse', 'main']));
  assert.equal(c.store.listArtifacts(t.id).find((a) => a.kind === 'patch')!.data.applies, true);
  await c.shutdown();
});
