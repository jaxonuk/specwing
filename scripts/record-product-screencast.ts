import { _electron as electron, chromium, type ElectronApplication, type Locator, type Page } from '@playwright/test';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const output = path.join(root, 'video-output');
const profile = path.join(output, 'specwing-demo-profile');
const installedExe = 'C:\\Users\\Administrator\\AppData\\Local\\Programs\\Specwing\\Specwing.exe';
const bundledMain = path.join(root, 'out', 'main', 'index.js');
const ffmpeg = 'C:\\Python313\\Lib\\site-packages\\imageio_ffmpeg\\binaries\\ffmpeg-win-x86_64-v9.0.2.exe';
const brandLogo = path.join(root, 'Specwing-Brand-Kit', 'Specwing-Brand-Kit', 'logo', 'specwing-lockup-dark.png');

mkdirSync(output, { recursive: true });
if (process.argv.includes('--fresh')) rmSync(profile, { recursive: true, force: true });
mkdirSync(profile, { recursive: true });

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function launch(record: boolean): Promise<{ app: ElectronApplication; page: Page }> {
  const app = await electron.launch({
    args: [bundledMain, `--user-data-dir=${profile}`],
    cwd: root,
    viewport: { width: 1280, height: 720 },
    timeout: 60_000,
  });
  void record;
  const deadline = Date.now() + 60_000;
  let page: Page | null = null;
  const seen = new Set<string>();
  const portFile = path.join(profile, 'DevToolsActivePort');
  while (Date.now() < deadline && !existsSync(portFile)) await sleep(250);
  if (!existsSync(portFile)) throw new Error('Electron did not publish a DevTools port.');
  const port = readFileSync(portFile, 'utf8').split(/\r?\n/)[0]!.trim();
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  while (Date.now() < deadline && !page) {
    const candidates = browser.contexts().flatMap((context) => context.pages());
    for (const candidate of candidates) {
      if (candidate.isClosed()) continue;
      try {
        await candidate.waitForLoadState('domcontentloaded', { timeout: 1_000 });
        const url = candidate.url();
        const body = await candidate.locator('body').innerText({ timeout: 1_000 }).catch(() => '');
        const signature = `${url}|${body.length}|${body.slice(0, 80).replaceAll('\n', ' ')}`;
        if (!seen.has(signature)) {
          seen.add(signature);
          console.log(`WINDOW ${signature}`);
        }
        if (!url.includes('specwing-loading.html') && body.length > 120) {
          page = candidate;
          break;
        }
      } catch {
        // The branded splash is a short-lived Electron window; wait for the main renderer.
      }
    }
    if (!page) await sleep(500);
  }
  if (!page) {
    await app.close().catch(() => undefined);
    throw new Error('The Specwing main window did not appear within 60 seconds.');
  }
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows()[0];
    win?.setBounds({ x: 80, y: 40, width: 1280, height: 760 });
    win?.show();
    win?.focus();
  });
  return { app, page };
}

function startFrameCapture(page: Page, name: string) {
  const frames = path.join(output, `frames-${name.replace(/\W+/g, '-')}`);
  rmSync(frames, { recursive: true, force: true });
  mkdirSync(frames, { recursive: true });
  let active = true;
  let index = 0;
  const loop = (async () => {
    while (active && !page.isClosed()) {
      const started = Date.now();
      const target = path.join(frames, `frame-${String(index++).padStart(6, '0')}.jpg`);
      await page.screenshot({ path: target, type: 'jpeg', quality: 86, scale: 'css' });
      const remainder = 100 - (Date.now() - started);
      if (remainder > 0) await sleep(remainder);
    }
  })();
  return {
    async stop() {
      active = false;
      await loop;
      const target = path.join(output, name);
      rmSync(target, { force: true });
      const jpegStream = Buffer.concat(
        readdirSync(frames)
          .filter((file) => file.endsWith('.jpg'))
          .sort()
          .map((file) => readFileSync(path.join(frames, file))),
      );
      const result = spawnSync(ffmpeg, [
        '-y', '-f', 'image2pipe', '-framerate', '10', '-vcodec', 'mjpeg', '-i', 'pipe:0',
        '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '31', '-pix_fmt', 'yuv420p', target,
      ], { input: jpegStream, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
      if (result.status !== 0) throw new Error(result.stderr || `Could not encode ${name}`);
      rmSync(frames, { recursive: true, force: true });
      return target;
    },
  };
}

async function installOverlay(page: Page) {
  const logoDataUrl = `data:image/png;base64,${readFileSync(brandLogo).toString('base64')}`;
  await page.evaluate((logo) => {
    const style = document.createElement('style');
    style.id = 'specwing-ad-style';
    style.textContent = `
      #specwing-ad-cursor { position: fixed; z-index: 2147483647; left: 0; top: 0; width: 34px; height: 34px;
        border: 3px solid #67a5ff; border-radius: 50%; background: rgba(44,112,246,.13); box-shadow: 0 0 0 7px rgba(44,112,246,.10), 0 4px 18px rgba(0,0,0,.35);
        transform: translate(-80px,-80px); transition: transform .62s cubic-bezier(.2,.8,.2,1); pointer-events: none; }
      #specwing-ad-cursor::after { content: ''; position: absolute; width: 6px; height: 6px; border-radius: 50%; background: white; left: 11px; top: 11px; box-shadow: 0 0 0 2px #2c70f6; }
      #specwing-ad-cursor.pulse { animation: adPulse .52s ease-out; }
      @keyframes adPulse { 0% { box-shadow: 0 0 0 0 rgba(79,140,255,.8), 0 4px 18px rgba(0,0,0,.35); } 100% { box-shadow: 0 0 0 24px rgba(79,140,255,0), 0 4px 18px rgba(0,0,0,.35); } }
      #specwing-ad-caption { position: fixed; z-index: 2147483646; left: 50%; bottom: 32px; max-width: 920px; transform: translate(-50%,18px);
        padding: 13px 24px; color: #f8fbff; background: rgba(9,15,28,.91); border: 1px solid rgba(103,165,255,.5); border-radius: 14px;
        font: 600 20px/1.35 Inter,Segoe UI,sans-serif; letter-spacing: -.15px; text-align: center; box-shadow: 0 14px 44px rgba(0,0,0,.42);
        opacity: 0; transition: opacity .28s ease, transform .28s ease; pointer-events: none; }
      #specwing-ad-caption.show { opacity: 1; transform: translate(-50%,0); }
      #specwing-ad-title { position: fixed; z-index: 2147483645; inset: 0; display: grid; place-items: center; color: white;
        background: radial-gradient(circle at 50% 45%, rgba(40,91,184,.96), rgba(7,12,24,.985) 66%); opacity: 0; transition: opacity .4s ease; pointer-events: none; }
      #specwing-ad-title.show { opacity: 1; }
      #specwing-ad-title .inner { text-align: center; transform: translateY(-8px); }
      #specwing-ad-title .brand-lockup { width: 560px; max-width: 62vw; height: auto; display: block; margin: 0 auto; }
      #specwing-ad-title .tag { margin-top: 16px; font: 500 23px/1.35 Segoe UI,sans-serif; color: #cbd8ee; }
    `;
    document.head.appendChild(style);
    const cursor = document.createElement('div'); cursor.id = 'specwing-ad-cursor'; document.body.appendChild(cursor);
    const caption = document.createElement('div'); caption.id = 'specwing-ad-caption'; document.body.appendChild(caption);
    const title = document.createElement('div'); title.id = 'specwing-ad-title'; title.innerHTML = `<div class="inner"><img class="brand-lockup" src="${logo}" alt="Specwing"><div class="tag"></div></div>`; document.body.appendChild(title);
  }, logoDataUrl);
}

async function caption(page: Page, text: string, hold = 3000) {
  await page.evaluate((value) => {
    const el = document.getElementById('specwing-ad-caption')!;
    el.textContent = value;
    el.classList.add('show');
  }, text);
  await sleep(hold);
  await page.evaluate(() => document.getElementById('specwing-ad-caption')?.classList.remove('show'));
  await sleep(350);
}

async function titleCard(page: Page, tag: string, hold = 3200) {
  await page.evaluate((value) => {
    const title = document.getElementById('specwing-ad-title')!;
    title.querySelector<HTMLElement>('.tag')!.textContent = value;
    title.classList.add('show');
  }, tag);
  await sleep(hold);
  await page.evaluate(() => document.getElementById('specwing-ad-title')?.classList.remove('show'));
  await sleep(550);
}

async function point(page: Page, locator: Locator, click = false) {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  if (!box) throw new Error('Target is not visible');
  const x = Math.round(box.x + box.width / 2);
  const y = Math.round(box.y + Math.min(box.height / 2, 40));
  await page.evaluate(({ x, y }) => {
    const cursor = document.getElementById('specwing-ad-cursor')!;
    cursor.style.transform = `translate(${x - 17}px,${y - 17}px)`;
  }, { x, y });
  await sleep(750);
  if (click) {
    await page.evaluate(() => {
      const cursor = document.getElementById('specwing-ad-cursor')!;
      cursor.classList.remove('pulse'); void cursor.offsetWidth; cursor.classList.add('pulse');
    });
    await locator.click();
    await sleep(650);
  }
}

async function closeAndSave(app: ElectronApplication, recorder: ReturnType<typeof startFrameCapture>) {
  const target = await recorder.stop();
  await app.close();
  return target;
}

async function recordOpening() {
  const { app, page } = await launch(true);
  await installOverlay(page);
  const recorder = startFrameCapture(page, '01-ticket-to-criteria-en.webm');
  await titleCard(page, 'From ticket to tested pull request.');
  await caption(page, 'Specwing turns a ticket into a change backed by acceptance evidence.', 3600);

  const sample = page.getByText('Try sample ticket', { exact: true }).last();
  await point(page, sample, true);
  await page.getByRole('heading', { name: 'Assign task' }).waitFor({ timeout: 30_000 });
  await caption(page, 'Describe the request in plain language. Specwing handles the workflow.', 3600);

  const staging = page.getByText(/Deliver to staging/).last();
  await point(page, staging, false);
  await caption(page, 'Define “done”: deploy to staging and verify the exact revision.', 3200);

  const assign = page.getByRole('button', { name: 'Assign', exact: true });
  await point(page, assign, true);
  await caption(page, 'Agents inspect the repository and write observable acceptance criteria.', 4200);

  await page.locator('.decision').waitFor({ timeout: 90_000 });
  await caption(page, 'Specwing asks only when your answer changes what should ship.', 3300);
  const firstChoice = page.locator('.decision-choices label').first();
  await point(page, firstChoice, true);
  const answer = page.getByRole('button', { name: 'Answer and continue' });
  await point(page, answer, true);
  await caption(page, 'Save the answer as a repository rule for consistent future work.', 3600);
  await sleep(1800);
  return closeAndSave(app, recorder);
}

async function finishTask() {
  const { app, page } = await launch(false);
  const task = page.locator('.side-task').first();
  if (await task.count()) await task.click();
  const decision = page.locator('.decision');
  if (await decision.count()) await page.getByRole('button', { name: 'Answer and continue' }).click();
  await page.locator('.pill-done').first().waitFor({ timeout: 240_000 });
  await app.close();
}

async function recordResults() {
  const { app, page } = await launch(true);
  const task = page.locator('.side-task').first();
  if (await task.count()) await task.click();
  await page.locator('.pill-done').first().waitFor({ timeout: 60_000 });
  await installOverlay(page);
  const recorder = startFrameCapture(page, '02-evidence-and-delivery-en.webm');
  await titleCard(page, 'Not just coded. Proven.', 2800);
  await caption(page, 'A real browser check catches the first revision and triggers automatic repair.', 4200);

  const record = page.getByRole('tab', { name: /Acceptance record/ });
  if (await record.count()) await point(page, record, true);
  await page.locator('.crit-passed').first().waitFor({ timeout: 30_000 });
  await caption(page, 'Every criterion links to its check, screenshot, and verified revision.', 4300);

  const history = page.getByRole('tab', { name: 'Run history' });
  await point(page, history, true);
  await caption(page, 'Run history shows the failure, its cause, and the automatic repair.', 4100);

  const checks = page.getByRole('tab', { name: 'Checks' });
  await point(page, checks, true);
  await caption(page, 'Two browser runs: failed at revision A, passed at revision B.', 4100);

  const report = page.getByRole('tab', { name: 'Report' });
  await point(page, report, true);
  await caption(page, 'Copy the acceptance record straight into a pull request as GitHub Markdown.', 4300);
  const copy = page.getByRole('button', { name: 'Copy GitHub Markdown' });
  if (await copy.count()) await point(page, copy, true);

  const dashboardNav = page.getByRole('button', { name: /Dashboard/ }).first();
  if (await dashboardNav.count()) {
    await point(page, dashboardNav, true);
    await page.getByRole('heading', { name: 'Dashboard' }).waitFor({ timeout: 30_000 });
    await caption(page, 'The dashboard brings progress, tokens, cost, and agent activity together.', 4200);
  }

  const studioNav = page.getByRole('button', { name: /Studio/ }).first();
  if (await studioNav.count()) {
    await point(page, studioNav, true);
    await page.getByRole('heading', { name: 'Studio' }).waitFor({ timeout: 30_000 });
    await caption(page, 'Studio shows who is doing what, from Planning and Build to QA and Shipping.', 4200);
  }
  await titleCard(page, 'Assign the ticket. Get back a tested change.', 3600);
  return closeAndSave(app, recorder);
}

function join(clips: string[]) {
  const listPath = path.join(output, 'concat.txt');
  writeFileSync(listPath, clips.map((clip) => `file '${clip.replaceAll("'", "'\\''")}'`).join('\n'));
  const finalPath = path.join(output, 'Specwing-screencast-ad-en.webm');
  if (existsSync(finalPath)) rmSync(finalPath);
  const result = spawnSync(ffmpeg, ['-y', '-f', 'concat', '-safe', '0', '-i', listPath, '-c', 'copy', finalPath], { encoding: 'utf8' });
  if (result.status !== 0) throw new Error(result.stderr || 'ffmpeg concat failed');
  return finalPath;
}

function makeMp4(source: string) {
  const target = path.join(output, 'Specwing-screencast-ad-en-silent.mp4');
  rmSync(target, { force: true });
  const result = spawnSync(ffmpeg, [
    '-y', '-i', source,
    '-vf', 'crop=2560:1440:0:40,scale=1920:1080:flags=lanczos',
    '-r', '30', '-c:v', 'libx264', '-preset', 'medium', '-crf', '20',
    '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', target,
  ], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(result.stderr || 'MP4 export failed');
  return target;
}

async function main() {
  if (!existsSync(installedExe)) throw new Error(`Specwing is not installed: ${installedExe}`);
  if (!existsSync(bundledMain)) throw new Error(`Specwing production bundle is missing: ${bundledMain}`);
  if (!existsSync(ffmpeg)) throw new Error(`FFmpeg is missing: ${ffmpeg}`);
  if (!existsSync(brandLogo)) throw new Error(`Brand logo is missing: ${brandLogo}`);
  const stale = readdirSync(output).filter((name) => name.startsWith('raw-'));
  for (const name of stale) rmSync(path.join(output, name), { recursive: true, force: true });
  const clip1 = await recordOpening();
  await finishTask();
  const clip2 = await recordResults();
  const finalPath = join([clip1, clip2]);
  const mp4Path = makeMp4(finalPath);
  copyFileSync(finalPath, path.join(output, 'latest.webm'));
  copyFileSync(mp4Path, path.join(output, 'latest.mp4'));
  console.log(JSON.stringify({ finalPath, mp4Path, clips: [clip1, clip2] }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
