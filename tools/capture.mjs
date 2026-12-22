// Records the pictures used by the README and the link card from the artwork itself:
//   assets/preview.webp      one time-lapsed cycle
//   assets/stages/*.webp     one card per stage
//   assets/og.png            the link card
//
// Needs Playwright (with Chromium) and ffmpeg. Serve the site first, then:
//   node tools/capture.mjs [preview] [stages] [og]      (no argument: everything)

import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { settings } from '../config/animation-settings.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const base = process.env.SITE ?? 'http://localhost:8000/';
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets');
const tmp = process.env.FRAMES ?? mkdtempSync(join(tmpdir(), 'fsts-')); // set FRAMES to keep the raw frames
const want = process.argv.slice(2);
const wants = (k) => !want.length || want.includes(k);
const ffmpeg = (...args) => execFileSync('ffmpeg', ['-y', '-v', 'error', ...args], { stdio: 'inherit' });

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });

async function open(query, width, height, deviceScaleFactor = 1) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor });
  await page.goto(`${base}?manual=1&seed=7&${query}`);
  await page.waitForFunction(() => window.__fsts?.count > 0 && document.querySelector('#steps button'));
  return page;
}

// Runs the clock without drawing, then draws a few frames so the trails are there.
const settle = (page, seconds) =>
  page.evaluate((s) => {
    for (let t = 0; t < s; t += 1 / 30) window.__fsts.step(1 / 30);
    window.__fsts.advance(0.4);
  }, seconds);

async function preview() {
  // Frame k is taken after `due[k]` ticks of the clock (1/30 s): finely through the
  // transitions, coarsely while a structure holds.
  const [first, ...rest] = settings.timeline;
  const due = [Math.round((first.arrive.duration + 2) * 30)];
  const run = (seconds, frames) => {
    const from = due.at(-1);
    for (let k = 1; k <= frames; k++) due.push(from + Math.round((seconds * 30 * k) / frames));
  };
  run(first.hold - 2, 9);
  for (const st of rest) {
    run(st.arrive.duration, 11);
    run(st.hold, st.state === 'uav' ? 15 : 10);
  }
  run(first.arrive.duration + 2, 13);
  due.pop();
  // The clock is deterministic, so several pages can each record a share of the cycle.
  const workers = 4;
  const size = Math.ceil(due.length / workers);
  await Promise.all(Array.from({ length: workers }, async (_, w) => {
    const page = await open('ui=title&density=high', 880, 495);
    let at = 0;
    for (let k = w * size; k < Math.min(due.length, (w + 1) * size); k++) {
      await page.evaluate(([from, to]) => {
        for (let t = from; t < to; t++) t < to - 6 ? window.__fsts.step(1 / 30) : window.__fsts.advance(1 / 30);
      }, [at, due[k]]);
      at = due[k];
      await page.screenshot({ path: join(tmp, `f${String(k).padStart(4, '0')}.png`) });
    }
    await page.close();
  }));
  // libwebp, not libwebp_anim: every frame is coded whole. The animation encoder keeps "similar"
  // blocks from earlier frames, which leaves stale patches in the dark gradients.
  ffmpeg('-framerate', '12', '-i', join(tmp, 'f%04d.png'), '-c:v', 'libwebp', '-quality', '26',
    '-compression_level', '6', '-loop', '0', join(out, 'preview.webp'));
}

const cards = {
  universe: 'Binary field',
  lattice: 'Silicon crystal',
  wafer: 'Wafer',
  transistor: 'Transistor',
  logic: 'Logic gates',
  chip: 'Processor',
  network: 'Neural network',
  streams: 'Data streams',
  satellites: 'Position fix',
  navigation: 'Heading',
  route: 'Flight plan',
  uav: 'UAV in flight',
};

async function card({ state, label, arrive, grade }) {
  const art = await open(`ui=0&density=high&stage=${state}`, 640, 360);
  await settle(art, arrive.duration + 2.6);
  const png = join(tmp, `${state}.png`);
  await art.screenshot({ path: png });
  await art.close();
  const c = grade.b.join(' ');
  const page = await browser.newPage({ viewport: { width: 640, height: 440 } });
  await page.setContent(`<style>
    body { margin: 0; background: transparent; font: 600 32px "JetBrains Mono", ui-monospace, Menlo, Consolas, "DejaVu Sans Mono", monospace; }
    figure { margin: 0; height: 440px; box-sizing: border-box; border-radius: 22px; overflow: hidden; background: #07090d; border: 2px solid rgb(${c} / .4); }
    img { display: block; width: 100%; height: 356px; object-fit: cover; }
    figcaption { display: flex; gap: 18px; align-items: center; height: 80px; padding: 0 26px; color: #eef4fa; }
    b { color: rgb(${c}); }
  </style><figure><img src="data:image/png;base64,${readFileSync(png).toString('base64')}"><figcaption><b>${label}</b>${cards[state]}</figcaption></figure>`);
  const shot = join(tmp, `card-${state}.png`);
  await page.screenshot({ path: shot, omitBackground: true });
  await page.close();
  ffmpeg('-i', shot, '-c:v', 'libwebp', '-quality', '82', '-compression_level', '6', join(out, 'stages', `${state}.webp`));
}

async function stages() {
  mkdirSync(join(out, 'stages'), { recursive: true });
  const queue = [...settings.timeline];
  await Promise.all([1, 2, 3].map(async () => {
    while (queue.length) await card(queue.shift());
  }));
}

async function og() {
  const page = await open('ui=title&density=high&stage=uav', 1280, 640);
  await settle(page, 7.45); // when the navigation lights are at their brightest
  const png = join(tmp, 'og.png');
  await page.screenshot({ path: png });
  // 256 colours keep the link card small
  ffmpeg('-i', png, '-vf', 'split[a][b];[a]palettegen=stats_mode=single[p];[b][p]paletteuse=dither=sierra2_4a', join(out, 'og.png'));
}

try {
  if (wants('stages')) await stages();
  if (wants('og')) await og();
  if (wants('preview')) await preview();
} finally {
  await browser.close();
  if (!process.env.FRAMES) rmSync(tmp, { recursive: true, force: true });
}
