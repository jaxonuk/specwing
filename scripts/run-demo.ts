// Headless run of the offline demo: real Git, real checks, real browser, simulated role output.
// Usage: node scripts/run-demo.ts [--target local_patch|staging] [--data <dir>]
import path from 'node:path';
import os from 'node:os';
import { mkdtempSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Coordinator, statusLabel } from '../src/core/coordinator.ts';
import type { DeliveryTargetKind } from '../src/core/types.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const args = process.argv.slice(2);
const target = (args[args.indexOf('--target') + 1] ?? 'local_patch') as DeliveryTargetKind;
const dataDir = args.includes('--data') ? path.resolve(args[args.indexOf('--data') + 1]!) : mkdtempSync(path.join(os.tmpdir(), 'specwing demo ✓ '));

const c = new Coordinator({ dataDir, fixturesRoot: path.join(root, 'fixtures'), sampleTemplate: path.join(root, 'sample', 'storefront'), fixturePaceMs: 50 });
await c.bootstrap();
c.store.listeners.add((e) => console.log(`${e.at.slice(11, 19)}  ${e.kind.padEnd(14)} ${e.message}`));
const project = await c.createSampleProject();
console.log(`Data dir: ${dataDir}\nSample repo: ${project.root}\n`);
const task = await c.assignTask({
  projectId: project.id,
  brief: 'Customers can add sold-out sizes to their cart. Fix the size picker and the cart check. Make sure switching colors still works.',
  target: target === 'staging' ? 'staging' : 'local_patch',
  idempotencyKey: `demo-${Date.now()}`,
});
await c.waitIdle(task.id);
let t = c.store.getTask(task.id)!;
if (t.status === 'awaiting_decision') {
  const d = c.store.openDecisions(t.id)[0]!;
  console.log(`\n? ${d.question} → answering "${d.choices[0]}" and saving it as a repository rule\n`);
  await c.answerDecision({ decisionId: d.id, answer: d.choices[0]!, saveAsRule: true });
  await c.waitIdle(task.id);
  t = c.store.getTask(task.id)!;
}
const detail = c.taskDetail(t.id)!;
console.log(`\nFinal status: ${statusLabel(t.status)}${t.nextAction ? ` — ${t.nextAction}` : ''}`);
console.log(`Revisions: ${detail.artifacts.filter((a) => a.kind === 'revision').map((a) => a.revision!.slice(0, 7)).join(' → ')}`);
console.log(`Checks: ${detail.checks.map((k) => `${k.checkId}@${k.revision.slice(0, 7)}=${k.status}`).join(', ')}`);
console.log(`Elapsed: ${(detail.elapsedMs / 1000).toFixed(1)}s · ${detail.cost}`);
console.log('\n' + detail.reportMarkdown);
const result = { status: t.status, target: t.target, checks: detail.checks.map((k) => ({ id: k.checkId, rev: k.revision, status: k.status })), receipts: detail.receipts, criteria: detail.criteria.map((x) => [x.id, x.result]) };
console.log('\nRESULT ' + JSON.stringify(result));
if (target !== 'staging') await c.shutdown();
else {
  console.log('\nLocal staging stays up for 3 seconds, then stops.');
  setTimeout(() => c.shutdown().then(() => process.exit(0)), 3000);
}
