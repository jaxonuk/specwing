import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Coordinator } from '../../src/core/coordinator.ts';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const BRIEF = 'Customers can add sold-out sizes to their cart. Fix the size picker and the cart check. Make sure switching colors still works.';

if (!process.env.SPECWING_PLAYWRIGHT_PATH && process.env.CI_PLAYWRIGHT_GLOBAL) process.env.SPECWING_PLAYWRIGHT_PATH = process.env.CI_PLAYWRIGHT_GLOBAL;

/** Data directory deliberately contains spaces and non-ASCII characters. */
export function tmpData(label = 'run'): string {
  return mkdtempSync(path.join(os.tmpdir(), `Specwing Test ü ${label} `));
}

export async function makeCoordinator(dataDir = tmpData()) {
  const c = new Coordinator({ dataDir, fixturesRoot: path.join(ROOT, 'fixtures'), sampleTemplate: path.join(ROOT, 'sample', 'storefront'), fixturePaceMs: 5 });
  await c.bootstrap();
  return c;
}

/** Drive a task to a resting state, answering any decisions with the first choice. */
export async function settle(c: Coordinator, taskId: string) {
  for (let i = 0; i < 5; i++) {
    await c.waitIdle(taskId);
    const t = c.store.getTask(taskId)!;
    if (t.status !== 'awaiting_decision') return t;
    const d = c.store.openDecisions(taskId)[0]!;
    await c.answerDecision({ decisionId: d.id, answer: d.choices[0]!, saveAsRule: true });
  }
  return c.store.getTask(taskId)!;
}

export async function waitFor(pred: () => boolean, ms = 20_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (pred()) return true;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error('Timed out waiting for condition');
}
