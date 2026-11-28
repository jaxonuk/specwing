import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import path from 'node:path';
import type { Adapter, AdapterResult, AdapterRunInput, ProbeResult } from './types.ts';
import { sleep } from '../util.ts';

/**
 * Replayable demo provider. Its reasoning summaries and role output are SIMULATED;
 * everything it causes (git, checks, browser runs, staging) is real.
 */
export class FixtureAdapter implements Adapter {
  kind = 'fixture' as const;
  displayName = 'Demo fixture (simulated)';
  root: string;
  pace: number;

  constructor(fixturesRoot: string, opts: { paceMs?: number } = {}) {
    this.root = fixturesRoot;
    this.pace = opts.paceMs ?? 400;
  }

  scenario(): any {
    return JSON.parse(readFileSync(path.join(this.root, 'storefront-demo', 'scenario.json'), 'utf8'));
  }

  matches(brief: string): boolean {
    const s = this.scenario();
    const b = brief.toLowerCase();
    return (s.match as string[]).some((m) => b.includes(m));
  }

  async probe(): Promise<ProbeResult> {
    const ok = existsSync(path.join(this.root, 'storefront-demo', 'scenario.json'));
    return {
      state: ok ? 'installed' : 'not_installed',
      version: 'fixture-1',
      executable: null,
      detail: ok ? 'Bundled demo fixture. Output is simulated; Git, checks and staging are real.' : 'Demo fixtures are missing from this build.',
      capabilities: { headless: true, jsonEvents: true, modelSelect: false, writeSandbox: true, interactiveOnly: false },
    };
  }

  private readFiles(dir: string): { path: string; content: string }[] {
    const base = path.join(this.root, 'storefront-demo', dir, 'files');
    const out: { path: string; content: string }[] = [];
    const walk = (d: string) => {
      for (const name of readdirSync(d)) {
        const abs = path.join(d, name);
        if (statSync(abs).isDirectory()) walk(abs);
        else out.push({ path: path.relative(base, abs).split(path.sep).join('/'), content: readFileSync(abs, 'utf8') });
      }
    };
    walk(base);
    return out;
  }

  async run(input: AdapterRunInput): Promise<AdapterResult> {
    const base: Omit<AdapterResult, 'status' | 'summary' | 'structured'> = {
      usage: null, model: 'fixture', modelCertain: true, simulated: true, raw: '',
    };
    if (!this.matches(input.task.brief)) {
      return {
        ...base, status: 'unsupported', structured: null,
        summary: 'The demo fixture only knows the sample storefront ticket. Assign this task to a worker that uses a live provider.',
      };
    }
    input.onProviderCallStarted();
    const s = this.scenario();
    const step = input.scenarioStep ?? input.role;
    const say = async (text: string) => {
      if (input.signal.aborted) throw new Error('canceled');
      input.onEvent({ kind: 'progress', text: `[simulated] ${text}` });
      await sleep(this.pace);
    };
    try {
      if (step === 'analyst') {
        await say('Reading public/picker.js and src/cart.ts');
        await say('Mapping stock lookups per color and size');
        return { ...base, status: 'ok', summary: s.analyst.summary, structured: s.analyst };
      }
      if (step === 'plan') {
        await say('Choosing the smallest team for a UI + business-logic change');
        return { ...base, status: 'ok', summary: s.plan.summary, structured: s.plan };
      }
      if (step.startsWith('attempt:') || step.startsWith('repair:')) {
        const [kind, nStr] = step.split(':');
        const list = kind === 'attempt' ? s.attempts : s.repairs;
        const entry = list[Number(nStr)];
        if (kind === 'repair' && Number(nStr) >= 99) {
          return { ...base, status: 'unsupported', structured: null, summary: 'The demo fixture cannot act on review notes. Assign a developer that uses a live provider on the Team page, then send the notes again.' };
        }
        if (!entry) {
          return { ...base, status: 'error', structured: null, summary: `The fixture has no ${kind} #${Number(nStr) + 1}.` };
        }
        await say(kind === 'attempt' ? 'Editing src/cart.ts and public/picker.js' : 'Reading the failing browser step and its screenshot');
        await say(kind === 'attempt' ? 'Writing tests/cart.test.ts and tests/e2e/size-picker.flow.json' : 'Applying a one-line fix to public/picker.js');
        return { ...base, status: 'ok', summary: entry.summary, structured: { commit: entry.commit }, files: this.readFiles(entry.dir) };
      }
      if (step === 'review') {
        await say('Comparing the diff with the ticket and acceptance list');
        return { ...base, status: 'ok', summary: s.review.summary, structured: s.review };
      }
      if (step === 'report') {
        await say('Summarizing stored evidence');
        return { ...base, status: 'ok', summary: 'Report drafted from stored evidence.', structured: null };
      }
      return { ...base, status: 'error', structured: null, summary: `Unknown fixture step ${step}` };
    } catch {
      return { ...base, status: 'canceled', structured: null, summary: 'Canceled' };
    }
  }
}
