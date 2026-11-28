// Electron E2E: drives the real desktop shell (main process, preload IPC, utility-process
// coordinator, SQLite, Git, checks and the browser runner). Run with `pnpm test:e2e` after `pnpm build`.
// Set SPECWING_E2E_EXE to a packaged Specwing.exe to run the same flow against an installed build.
import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

async function launch(userData: string): Promise<{ app: ElectronApplication; page: Page }> {
  const exe = process.env.SPECWING_E2E_EXE;
  const app = await electron.launch(
    exe
      ? { executablePath: exe, args: [`--user-data-dir=${userData}`] }
      : { args: [path.join(root, 'out', 'main', 'index.js'), `--user-data-dir=${userData}`], cwd: root },
  );
  const page = await app.firstWindow();
  await page.waitForSelector('text=Specwing');
  return { app, page };
}

test('offline demo: assign, failing check, repair, delivered to Local staging; state survives relaunch', async () => {
  const userData = mkdtempSync(path.join(os.tmpdir(), 'Specwing E2E ü '));
  let { app, page } = await launch(userData);

  // The preload exposes only the domain API.
  expect(await page.evaluate(() => typeof (window as any).require)).toBe('undefined');
  expect(await page.evaluate(() => typeof (window as any).specwing?.assignTask)).toBe('function');
  expect(await page.evaluate(() => 'ipcRenderer' in ((window as any).specwing ?? {}))).toBe(false);

  await page.click('text=Try sample ticket');
  await page.click('text=Deliver to staging');
  await page.click('button[type=submit]');
  await page.waitForSelector('.decision', { timeout: 60_000 });
  await page.click('text=Answer and continue');
  await page.waitForSelector('.crit-failed', { state: 'attached', timeout: 90_000 });
  await page.waitForSelector('.pill-done', { timeout: 120_000 });
  await expect(page.locator('.crit-passed')).toHaveCount(4);

  // Two browser runs at two distinct revisions.
  await page.click('.tabs >> text=Checks');
  const revs = await page.locator('table.grid tr', { hasText: 'browser' }).allInnerTexts();
  expect(revs.length).toBe(2);
  expect(revs[0]).toContain('failed');
  expect(revs[1]).toContain('passed');

  // Quit and relaunch: task and artifacts are restored.
  await app.close();
  ({ app, page } = await launch(userData));
  await expect(page.locator('.side-task')).toHaveCount(1);
  await page.click('.side-task');
  await expect(page.locator('.pill-done').first()).toBeVisible();
  await app.close();
});

test('second launch focuses the existing window instead of starting another runner', async () => {
  const userData = mkdtempSync(path.join(os.tmpdir(), 'Specwing E2E single '));
  const first = await launch(userData);
  const second = await electron.launch({ args: [path.join(root, 'out', 'main', 'index.js'), `--user-data-dir=${userData}`], cwd: root }).catch(() => null);
  if (second) {
    // The second process must exit on its own because the single-instance lock is held.
    await expect.poll(() => second.process().exitCode, { timeout: 15_000 }).not.toBeNull();
  }
  expect(first.app.windows().length).toBe(1);
  await first.app.close();
});
