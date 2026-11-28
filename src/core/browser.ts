import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { FlowStepResult } from './types.ts';

/**
 * Declarative browser flows. Workers propose them as JSON; the runner executes a
 * fixed vocabulary of actions, locked to the candidate's own origin.
 */
export interface FlowStep {
  do?: 'goto' | 'click' | 'select' | 'fill' | 'screenshot' | 'wait';
  expect?: 'enabled' | 'disabled' | 'checked' | 'text' | 'visible' | 'hidden';
  selector?: string;
  path?: string;
  value?: string;
  contains?: string;
  name?: string;
  ms?: number;
  criteria?: string[];
  describe?: string;
}

export interface FlowSpec {
  name: string;
  viewport?: { width: number; height: number };
  steps: FlowStep[];
}

type PW = { chromium: { launch: (o: Record<string, unknown>) => Promise<any> } };

export async function loadPlaywright(): Promise<PW | null> {
  const tries: (() => Promise<unknown>)[] = [];
  const explicit = process.env.SPECWING_PLAYWRIGHT_PATH;
  if (explicit) tries.push(async () => createRequire(path.join(explicit, 'package.json'))(explicit));
  for (const spec of ['playwright-core', 'playwright']) tries.push(() => import(/* @vite-ignore */ spec));
  for (const t of tries) {
    try {
      const m = (await t()) as { chromium?: unknown; default?: { chromium?: unknown } };
      const pw = (m.chromium ? m : m.default) as PW | undefined;
      if (pw?.chromium) return pw;
    } catch {
      /* try next */
    }
  }
  return null;
}

export function findBrowser(): string | null {
  const env = process.env.SPECWING_BROWSER;
  if (env && existsSync(env)) return env;
  const pf = process.env['ProgramFiles'] ?? 'C:\\Program Files';
  const pf86 = process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)';
  const local = process.env.LOCALAPPDATA ?? '';
  const candidates =
    process.platform === 'win32'
      ? [
          path.join(pf86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
          path.join(pf, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
          path.join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe'),
          path.join(pf86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
          path.join(local, 'Google', 'Chrome', 'Application', 'chrome.exe'),
        ]
      : process.platform === 'darwin'
        ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge']
        : ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge'];
  return candidates.find((c) => c && existsSync(c)) ?? null;
}

function safeName(s: string): string {
  return s.replace(/[^\p{L}\p{N}._-]+/gu, '-').slice(0, 60);
}

export async function runFlow(pw: PW, executablePath: string, spec: FlowSpec, origin: string, outDir: string, file: string) {
  const steps: FlowStepResult[] = [];
  let log = `\n▶ Flow ${spec.name} (${file})\n`;
  const browser = await pw.chromium.launch({ executablePath, headless: true, args: ['--no-first-run', '--disable-extensions'] });
  try {
    const context = await browser.newContext({ viewport: spec.viewport ?? { width: 1100, height: 760 }, serviceWorkers: 'block' });
    // Origin lock: the flow may only talk to the candidate app.
    await context.route('**/*', (route: any) => {
      const u = new URL(route.request().url());
      if (u.origin === origin || u.protocol === 'data:') return route.continue();
      return route.abort('blockedbyclient');
    });
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    let failed = false;
    for (let i = 0; i < spec.steps.length; i++) {
      const s = spec.steps[i]!;
      const description = s.describe ?? describeStep(s);
      const base: FlowStepResult = { flow: spec.name, step: i + 1, description, criteria: s.criteria ?? [], status: 'passed' };
      if (failed) {
        steps.push({ ...base, status: 'skipped' });
        log += `  - skipped: ${description}\n`;
        continue;
      }
      try {
        await execStep(page, s, origin, outDir, spec.name, i + 1, base);
        log += `  ✓ ${description}\n`;
      } catch (e) {
        failed = true;
        base.status = 'failed';
        base.error = (e as Error).message.split('\n').slice(0, 6).join('\n');
        try {
          const shot = path.join(outDir, `${safeName(spec.name)}-step${i + 1}-failure.png`);
          await page.screenshot({ path: shot, fullPage: false });
          base.screenshot = shot;
        } catch {
          /* page may be gone */
        }
        log += `  ✖ ${description}\n    ${base.error.replace(/\n/g, '\n    ')}\n`;
      }
      steps.push(base);
    }
    await context.close();
  } finally {
    await browser.close();
  }
  return { steps, log };
}

async function execStep(page: any, s: FlowStep, origin: string, outDir: string, flow: string, n: number, out: FlowStepResult) {
  if (s.do === 'goto') {
    const target = new URL(s.path ?? '/', origin);
    if (target.origin !== origin) throw new Error('Flows may only open the candidate app');
    await page.goto(target.href, { waitUntil: 'load' });
    return;
  }
  if (s.do === 'click') return page.locator(req(s.selector)).first().click();
  if (s.do === 'select') return page.locator(req(s.selector)).first().selectOption(s.value ?? '');
  if (s.do === 'fill') return page.locator(req(s.selector)).first().fill(s.value ?? '');
  if (s.do === 'wait') return page.waitForTimeout(Math.min(s.ms ?? 200, 3000));
  if (s.do === 'screenshot') {
    const shot = path.join(outDir, `${safeName(flow)}-${n}-${safeName(s.name ?? 'screen')}.png`);
    await page.screenshot({ path: shot, fullPage: false });
    out.screenshot = shot;
    return;
  }
  const loc = page.locator(req(s.selector)).first();
  switch (s.expect) {
    case 'enabled':
      if (!(await loc.isEnabled())) throw new Error(`Expected ${s.selector} to be enabled, but it is disabled`);
      return;
    case 'disabled':
      if (!(await loc.isDisabled())) throw new Error(`Expected ${s.selector} to be disabled, but it is enabled`);
      return;
    case 'checked':
      if (!(await loc.isChecked())) throw new Error(`Expected ${s.selector} to be selected`);
      return;
    case 'visible':
      await loc.waitFor({ state: 'visible' });
      return;
    case 'hidden':
      await loc.waitFor({ state: 'hidden' });
      return;
    case 'text': {
      const deadline = Date.now() + 3000;
      let t = '';
      while (Date.now() < deadline) {
        t = (await loc.textContent()) ?? '';
        if (t.includes(s.contains ?? '')) return;
        await page.waitForTimeout(100);
      }
      throw new Error(`Expected ${s.selector} to contain "${s.contains}", found "${t.trim().slice(0, 200)}"`);
    }
  }
  throw new Error(`Unknown flow step: ${JSON.stringify(s)}`);
}

function req(sel: string | undefined): string {
  if (!sel) throw new Error('Step is missing a selector');
  return sel;
}

function describeStep(s: FlowStep): string {
  if (s.do === 'goto') return `Open ${s.path ?? '/'}`;
  if (s.do === 'click') return `Click ${s.selector}`;
  if (s.do === 'screenshot') return `Capture screenshot "${s.name ?? 'screen'}"`;
  if (s.expect === 'text') return `${s.selector} contains "${s.contains}"`;
  return `${s.selector} is ${s.expect}`;
}
