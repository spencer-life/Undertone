import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { effect, frame, init, target } from 'vgpu/node';

// An independent dense reference finds the first sign change along each ray.
// The center ray passes through the aperture. The other rays cover the near
// and far arcs, outer flank, and oblique edges of the deformed torus.
const rays = [[0, 0], [-0.72, 0.1], [0.72, -0.1], [0, 0.53], [0, -0.53], [0.94, -0.05], [0.91, 0.72]];
const inclination = 0.83;
const wave = [Math.cos(0.7), Math.sin(0.7)];

function referenceDepth(x, y) {
  const c = Math.cos(inclination), s = Math.sin(inclination);
  for (let i = 0; i <= 32768; i++) {
    const depth = 1.4 - i * 2.8 / 32768;
    const localY = y * c + depth * s, localZ = -y * s + depth * c;
    const theta = Math.atan2(localY, x);
    const a = 2 * theta - 0.7;
    const sectionX = Math.hypot(x, localY) - 0.752 - 0.045 * Math.cos(a);
    const sectionY = localZ - 0.078 * Math.sin(a);
    if (Math.hypot(sectionX, sectionY) <= 0.234) return depth;
  }
  return null;
}

export async function runOrbitSurfaceProbe() {
  const source = await readFile(new URL('../gpu/orbit.wgsl', import.meta.url), 'utf8');
  const start = source.indexOf('@fragment fn fs_main');
  assert(start >= 0, 'production fragment entry point must exist');
  const makeProbe = reverse => source.slice(0, start) + `
    @fragment fn fs_main(@builtin(position) pixel: vec4f) -> @location(0) vec4f {
      let rays=array<vec2f,${rays.length}>(${rays.map(ray => `vec2f(${ray})`).join(',')});
      let screen=rays[u32(pixel.x)];
      let view=vec3f(0.0,${Math.sin(inclination)},${Math.cos(inclination)});
      let origin=vec3f(screen.x,screen.y*view.z,-screen.y*view.y);
      let hit=trace(origin,${reverse ? 'view' : '-view'},vec2f(${wave}),-1.4,1.4,0.0002);
      return vec4f(dot(hit.point,view),select(0.0,1.0,hit.distance<0.0002),0.0,1.0);
    }`;
  const gpu = await init();
  try {
    const out = target(gpu, { size: [rays.length, 1], format: 'rgba32float' });
    const render = async reverse => {
      const pass = effect(gpu, makeProbe(reverse));
      await pass.compile(out);
      frame(gpu, f => f.pass(out, pass));
      const bytes = await out.color.read({ mipLevel: 0, region: 'all' });
      return new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4);
    };
    const nearest = await render(false), farthest = await render(true);
    let worstDepthError = 0, maxThickness = 0;
    let intersections = 0;
    for (const [i, ray] of rays.entries()) {
      const expected = referenceDepth(...ray);
      assert.equal(nearest[4*i+1], Number(expected !== null), `torus coverage at ${ray}`);
      if (expected === null) continue;
      intersections++;
      worstDepthError = Math.max(worstDepthError, Math.abs(nearest[4*i] - expected));
      maxThickness = Math.max(maxThickness, nearest[4*i] - farthest[4*i]);
    }
    assert(intersections >= 4 && intersections < rays.length, 'fixture must contain material and open space');
    assert(worstDepthError < 0.002, `front surface depth error ${worstDepthError}`);
    assert(maxThickness > 0.35, 'reversing traversal must expose the occluded rear surface');
    return { orbitSurfaceProbe: true, intersections, worstDepthError, maxThickness };
  } finally { gpu.dispose(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify(await runOrbitSurfaceProbe()));
}
