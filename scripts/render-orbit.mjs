// Deterministic full render-chain check using the documented vgpu Node API.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import { init, effect, frame, sampler, target } from 'vgpu/node';
import { orbitPalette } from '../gpu/palettes.js';
import { runOrbitSurfaceProbe } from '../tests/orbit-surface-probe.mjs';

const shader = (name) => readFileSync(new URL(`../gpu/${name}`, import.meta.url), 'utf8');
const width = 720, height = 480, bloomWidth = 480, bloomHeight = 320;
const palette = orbitPalette('ocean');
const rgba = (color) => [...color, 1];
const gpu = await init();

try {
  const output = target(gpu, { size: [width, height], format: 'rgba8unorm' });
  const scene = target(gpu, { size: [width, height], format: 'rgba16float' });
  const blooms = [
    target(gpu, { size: [bloomWidth, bloomHeight], format: 'rgba16float' }),
    target(gpu, { size: [bloomWidth, bloomHeight], format: 'rgba16float' }),
  ];
  const samp = sampler(gpu, { minFilter: 'linear', magFilter: 'linear' });
  const orbit = effect(gpu, shader('orbit.wgsl'), { set: { params: {
    viewport: [width, height, width / height, 1], dynamics: [0, 604, 0.8, 0], bands: [0, 0, 0, 0],
    ...Object.fromEntries(Object.entries(palette).map(([key, color]) => [key, rgba(color)])),
  } } });
  const bright = effect(gpu, shader('orbit-bright.wgsl'), { set: { src: scene, samp } });
  const blurOptions = [
    { direction: [1, 0], radius: 1 }, { direction: [0, 1], radius: 1 },
    { direction: [1, 0], radius: 2.25 }, { direction: [0, 1], radius: 2.25 },
  ];
  const blurs = blurOptions.map((options, index) => effect(gpu, shader('orbit-blur.wgsl'), {
    set: { src: blooms[index % 2], samp, blur: { texelSize: blooms[index % 2].texelSize, ...options } },
  }));
  const post = effect(gpu, shader('orbit-post.wgsl'), { set: {
    src: scene, bloom: blooms[0], samp,
    post: { center: [0.5, 0.43], bloomStrength: 0.36, pad: 0 },
  } });

  await Promise.all([
    orbit.compile(scene), bright.compile(blooms[0]),
    ...blurs.map((blur, index) => blur.compile(blooms[(index + 1) % 2])),
    post.compile(output),
  ]);

  const render = async (time, bands = [0, 0, 0, 0]) => {
    orbit.set({ params: { dynamics: [time, 604, 0.8, 0], bands } });
    frame(gpu, (currentFrame) => {
      currentFrame.pass(scene, orbit);
      currentFrame.pass(blooms[0], bright);
      blurs.forEach((blur, index) => currentFrame.pass(blooms[(index + 1) % 2], blur));
      currentFrame.pass(output, post);
    });
    return new Uint8Array(await output.color.read({ mipLevel: 0, region: 'all' }));
  };

  const first = await render(0), repeat = await render(0), later = await render(25);
  const shortStep = await render(3);
  const responses = [];
  for (let band = 0; band < 4; band++) {
    const bands = [0, 0, 0, 0];
    bands[band] = 0.5;
    const pixels = await render(0, bands);
    let delta = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      for (let channel = 0; channel < 3; channel++) delta += Math.abs(pixels[i + channel] - first[i + channel]);
    }
    responses.push(delta / (width * height * 3));
  }
  assert(responses.every(value => value > 0.015), 'bass, mids, highs and onsets must each change the image at a fixed time');
  assert.deepEqual(first, repeat, 'same uniforms must reproduce exactly');
  let difference = 0, shortDifference = 0, lit = 0, brightPixels = 0;
  const edgePixels = [0, 0, 0, 0], visibleEdges = [0, 0, 0, 0];
  for (let i = 0; i < first.length; i += 4) {
    const maximum = Math.max(first[i], first[i + 1], first[i + 2]);
    if (maximum > 50) lit++;
    if (maximum > 150) brightPixels++;
    const x = (i / 4) % width, y = Math.floor(i / (4 * width));
    const edge = x < width * 0.08 ? 0 : x >= width * 0.92 ? 1 : y < height * 0.08 ? 2 : y >= height * 0.92 ? 3 : -1;
    if (edge >= 0) {
      edgePixels[edge]++;
      if (maximum > 30) visibleEdges[edge]++;
    }
    for (let channel = 0; channel < 3; channel++) {
      difference += Math.abs(first[i + channel] - later[i + channel]);
      shortDifference += Math.abs(first[i + channel] - shortStep[i + channel]);
    }
  }
  const meanDifference = difference / (width * height * 3);
  const edgeCoverage = visibleEdges.map((count, edge) => count / edgePixels[edge]);
  assert(edgeCoverage.every(fraction => fraction > 0.025), 'magnetic streams must reach all four edges');
  assert(shortDifference / (width * height * 3) > 1, 'field motion must read over a short interval');
  assert(meanDifference > 0.1, 'elapsed time must move the procedural scene');
  assert(lit > width * height * 0.015, 'frame must contain visible orbital geometry');
  assert(brightPixels > width * height * 0.0001, 'localized highlights must survive tone mapping');
  mkdirSync('artifacts', { recursive: true });
  for (const [name, pixels] of [['orbit-t0', first], ['orbit-t25', later]]) {
    const rgb = Buffer.alloc(width * height * 3);
    for (let i = 0, j = 0; i < pixels.length; i += 4) { rgb[j++] = pixels[i]; rgb[j++] = pixels[i + 1]; rgb[j++] = pixels[i + 2]; }
    writeFileSync(`artifacts/${name}.ppm`, Buffer.concat([Buffer.from(`P6\n${width} ${height}\n255\n`), rgb]));
  }
  console.log(JSON.stringify({
    width, height, passes: 7, deterministic: true,
    meanMotionPixelDifference: meanDifference, bandDifferences: responses, edgeCoverage,
    visiblePixelFraction: lit / (width * height),
    highlightPixelFraction: brightPixels / (width * height),
  }, null, 2));
} finally {
  gpu.dispose();
}

console.log(JSON.stringify(await runOrbitSurfaceProbe()));
