import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { effect, frame, init, target } from 'vgpu/node';
import { orbitPalette } from '../gpu/palettes.js';

// At time 0 and seed 604, this pair straddles a double crossing of ribbon 2.
// GPU trigonometric approximations shift the grazing point slightly. Mesa and
// SwiftShader each resolve a crossing on a different ray in this pair.
const grazingRays = [
  [-0.12782609, -0.78115942],
  [-0.12451359, -0.77922192],
];

function replaceOnce(source, expression, replacement, description) {
  assert.equal([...source.matchAll(expression)].length, 1, `${description}: shader probe rewrite must match once`);
  return source.replace(expression, replacement);
}

/** Compare the production traversal with a finely sampled GPU reference. */
export async function runOrbitSurfaceProbe() {
  const source = await readFile(new URL('../gpu/orbit.wgsl', import.meta.url), 'utf8');
  const [left, right] = grazingRays.map(ray => `vec2f(${ray.join(', ')})`);
  const probe = replaceOnce(source, /let screen\s*=\s*world\s*\/\s*radius\s*;/g,
    `let screen=select(${left}, ${right}, uv.x > 0.5);`, 'fixed grazing rays');
  const reference = replaceOnce(probe, /let samples\s*=\s*72\s*;/g,
    'let samples=1536;', 'fine traversal');
  const withoutSubdivision = replaceOnce(probe, /let divisions\s*=\s*[^;]+;/g,
    'let divisions=1;', 'negative control');
  const gpu = await init();
  try {
    const output = target(gpu, { size: [grazingRays.length, 1], format: 'rgba32float' });
    const palette = orbitPalette('ocean');
    const params = {
      // Preserve the production pixel footprint while rendering just the test rays.
      viewport: [1176, 784, 1.5, 1], dynamics: [0, 604, 1, 0], style: [1, 1, 0, 1],
      ...Object.fromEntries(Object.entries(palette).map(([key, color]) => [key, [...color, 1]])),
    };
    const render = async (shader) => {
      const pass = effect(gpu, shader, { set: { params } });
      await pass.compile(output);
      frame(gpu, current => current.pass(output, pass));
      const bytes = await output.color.read({ mipLevel: 0, region: 'all' });
      const pixels = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4);
      assert.equal(pixels.length, grazingRays.length * 4, 'probe must read both RGBA pixels');
      assert.ok(pixels.every(Number.isFinite), 'surface probe must produce finite radiance');
      return [...pixels];
    };
    const actual = await render(probe);
    const expected = await render(reference);
    const negative = await render(withoutSubdivision);
    // Both production rays must match the reference. Removing subdivision
    // must visibly break at least one, regardless of the adapter's math.
    const error = pixels => Math.max(...pixels.map((value, i) => i % 4 === 3 ? 0 : Math.abs(value - expected[i])));
    const coarseError = error(actual), missedCrossingError = error(negative);
    const tolerance = 0.005;
    assert.ok(coarseError <= tolerance,
      `72-step grazing ray differs from 1536-step reference: ${JSON.stringify({ actual, expected, coarseError })}`);
    assert.ok(missedCrossingError > tolerance * 4,
      `negative control did not expose the missed double crossing: ${JSON.stringify({ negative, expected, missedCrossingError })}`);
    return { orbitSurfaceProbe: true, coarseError, missedCrossingError };
  } finally {
    gpu.dispose();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify(await runOrbitSurfaceProbe()));
}
