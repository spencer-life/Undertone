import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright-core';

const [baseUrl, output] = process.argv.slice(2);
const viewport = { width: 1440, height: 1100 };
const scenes = { tides: 'Living Contours', dunes: 'Silk Drift', orbit: 'Energy Orbit', horizon: 'Event Horizon', rain: 'Wet Glass' };
const settings = {
  musicSource: 'library', track: 'broken-glimmers', music: 70, autoMix: false,
  preset: 'focus', route: 'speakers', hz: 40, carrier: 340, beats: true, beatVolume: 14,
  master: 35, pad: 76, melody: 20, rain: 0, ocean: 0, noise: 8, noiseType: 'pink',
  score: 'horizon', eco: false, breathing: false, keepAwake: false, blackout: false, timer: 0, seed: 604,
};
const variations = [
  { motion: 40, theme: 'violet', brightness: 80, label: 'motion40' },
  { motion: 100, theme: 'violet', brightness: 80, label: 'motion100' },
  { motion: 60, theme: 'mono', brightness: 100, label: 'graphite' },
];

const browser = await chromium.launch({ executablePath: process.env.VISUAL_BROWSER_PATH || undefined });
const captures = [];
try {
  for (const [route, name] of Object.entries(scenes)) {
    const directory = path.join('pages', route);
    await mkdir(path.join(output, directory), { recursive: true });
    for (const { motion, theme, brightness, label } of variations) {
      const page = await browser.newPage({ viewport });
      try {
        const url = new URL(baseUrl);
        url.hash = 'mix=' + encodeURIComponent(JSON.stringify({ ...settings, scene: route, motion, theme, brightness }));
        await page.goto(url.href, { waitUntil: 'load' });
        await page.getByRole('img', { name: new RegExp('^' + name, 'i') }).waitFor();

        // Capture the same running scene twice so the pair shows its displacement.
        for (const [timing, delay] of [['early', 600], ['late', 5000]]) {
          await page.waitForTimeout(delay);
          const screenshot = path.join(directory, label + '-' + timing + '.png');
          await page.screenshot({ path: path.join(output, screenshot) });
          const renderer = await page.locator('#visual').getAttribute('data-renderer');
          captures.push({ route, name: theme === 'mono' ? name + ' · Graphite' : name, theme, motion, timing, viewport, renderer, screenshot });
        }
      } finally {
        await page.close();
      }
    }
  }
  // Keep the original report order, with the Graphite comparison after the motion pairs.
  captures.sort((a, b) => Number(a.theme === 'mono') - Number(b.theme === 'mono'));
  await writeFile(path.join(output, 'manifest.json'), JSON.stringify({
    commit: process.env.GITHUB_SHA || 'local', runId: process.env.GITHUB_RUN_ID || 'local',
    purpose: 'Undertone immersive layout and audio-reactive motion pre-merge review',
    note: 'Static timing samples validate motion displacement. Audio-reactive spectral mapping is covered by deterministic tests; screenshots do not autoplay audio.',
    baseUrl, browser: browser.version(), routes: Object.entries(scenes).map(([route, name]) => ({ route, name })), captures,
  }, null, 2));
  console.log('Captured %d scene screenshots with Chromium %s.', captures.length, browser.version());
} finally {
  await browser.close();
}
