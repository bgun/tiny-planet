// Records the menu's background video: one slow turn of the planet, through day and night, softly blurred.
// Needs the dev server (npm run dev), Google Chrome and ffmpeg. Writes public/planet-reel.mp4 and its poster
// public/planet-reel.jpg (copied to the phone app's assets for its loading cover). Usage: node scripts/record-reel.mjs [url] [seed]
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:5173/game/?reel';
const seed = process.argv[3] ?? '7';
const FPS = 24;
/** Output width; the blur hides any lack of detail when it's stretched to the screen. */
const WIDTH = 540;
const BLUR = 'gblur=sigma=3';
const out = new URL('../public/', import.meta.url).pathname;
const frames = mkdtempSync(join(tmpdir(), 'reel-'));

const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal'] });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
await page.goto(url, { waitUntil: 'load' });
await page.waitForTimeout(1500);
await page.locator('input[inputmode=numeric]').fill(seed);
await page.getByRole('button', { name: /new game/i }).click();
await page.waitForTimeout(1000);
// Hold the game still and hide everything but the 3D view.
await page.evaluate(() => {
  window.__tp.setUserPaused(true);
  window.__tp.setSelected(null);
});
await page.addStyleTag({ content: '#root * { visibility: hidden !important } #root canvas { visibility: visible !important } #planet-bg { display: none }' });
await page.waitForTimeout(3000);

const seconds = await page.evaluate(() => window.__reel.seconds);
// REEL_PREVIEW=n grabs only n frames spread over the turn and keeps them (to check framing), without encoding.
const preview = Number(process.env.REEL_PREVIEW ?? 0);
const count = preview || seconds * FPS;
for (let i = 0; i < count; i++) {
  await page.evaluate((t) => {
    window.__reel.t = t;
    return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 40))));
  }, preview ? (i * seconds) / preview : i / FPS);
  await page.locator('canvas').screenshot({ path: join(frames, `${String(i).padStart(4, '0')}.jpg`), type: 'jpeg', quality: 92 });
  if (i % FPS === 0) process.stdout.write(`\r${Math.round((i / count) * 100)}%`);
}
await browser.close();
if (preview) {
  console.log(`\nPreview frames in ${frames}`);
  process.exit(0);
}

const ffmpeg = (...args) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args], { stdio: 'inherit' });
const vf = `scale=${WIDTH}:-2:flags=lanczos,${BLUR}`;
ffmpeg('-framerate', String(FPS), '-i', join(frames, '%04d.jpg'), '-vf', vf, '-c:v', 'libx264', '-preset', 'slow', '-crf', '28',
  '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', join(out, 'planet-reel.mp4'));
ffmpeg('-i', join(frames, '0000.jpg'), '-vf', vf, '-q:v', '5', join(out, 'planet-reel.jpg'));
// The phone app's native loading cover shows the same first frame until the page's video takes over.
copyFileSync(join(out, 'planet-reel.jpg'), new URL('../../mobile/assets/planet-reel.jpg', import.meta.url).pathname);
rmSync(frames, { recursive: true });
console.log(`\nWrote ${out}planet-reel.mp4 and planet-reel.jpg (also mobile/assets/planet-reel.jpg)`);
