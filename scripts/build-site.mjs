import { cp, mkdir, readFile, rm, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = path.join(root, 'dist');
// Explicit release boundary: never publish tests, handoffs, tooling or .git.
const files = [
  'index.html', 'app.js', 'visuals.js',
  'audio.js', 'audio-worklet.js', 'music-library.js', 'tracks.js',
  'orbit-bridge.js', 'black-hole-bridge.js', 'webmcp.js', 'sw.js', 'manifest.webmanifest', '_headers',
  'icons', 'assets/music', 'assets/brand', 'vendor/energy-orbit.js', 'vendor/black-hole.js', 'vendor/LICENSE.vgpu',
  'labs/energy-orbit',
];
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
for (const file of files) {
  const destination = path.join(output, file);
  await mkdir(path.dirname(destination), { recursive: true });
  await cp(path.join(root, file), destination, { recursive: true });
}
// Keep the CSS URL identical in Vite development and the installed app.
await cp(path.join(root, 'vendor/undertone.css'), path.join(output, 'undertone.css'));
// A missing shell asset would make service-worker installation fail atomically.
const worker = await readFile(path.join(output, 'sw.js'), 'utf8');
const assetList = worker.match(/const ASSETS = \[([\s\S]*?)\];/);
if (!assetList) throw new Error('Cannot locate the offline shell manifest');
for (const [, asset] of assetList[1].matchAll(/'([^']+)'/g)) {
  await stat(path.join(output, asset));
}
console.log(`Published runtime files to ${output}`);
