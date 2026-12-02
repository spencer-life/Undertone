const canvas = document.getElementById('orbit');
const status = document.getElementById('status');
const params = new URLSearchParams(location.search);
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

function numberParam(name, fallback) {
  const raw = params.get(name);
  const value = Number(raw);
  return raw?.trim() && Number.isFinite(value) ? value : fallback;
}

const theme = params.get('theme') || 'violet';
const speed = Math.max(0, Math.min(6, numberParam('speed', 1)));
const brightness = Math.max(10, Math.min(100, numberParam('brightness', 80)));
const seed = Math.round(numberParam('seed', 604));

let viewport, renderer, frameId = null, previousTime = null, time = 0;
let generation = 0, loading = false, failed = false, suspended = false;

function pause() {
  if (frameId !== null) cancelAnimationFrame(frameId);
  frameId = null;
  previousTime = null;
}

function draw(now) {
  frameId = null;
  if (!renderer || suspended || document.hidden) return;
  const moving = speed > 0 && !reduced.matches;
  if (moving && previousTime !== null) time += (now - previousTime) / 1000 * speed;
  previousTime = moving ? now : null;
  if (!renderer.draw({ ...viewport, time, seed, theme, brightness, energy: 0 })) {
    if (!failed) fail(new Error('WebGPU frame could not be drawn.'));
    return;
  }
  if (moving) frameId = requestAnimationFrame(draw);
}

function wake() {
  if (suspended || document.hidden) { pause(); return; }
  if (failed) return;
  if (!renderer) { if (!loading) boot(); return; }
  if (frameId === null) frameId = requestAnimationFrame(draw);
}

function resize() {
  const rect = canvas.getBoundingClientRect();
  const width = Math.max(1, rect.width), height = Math.max(1, rect.height);
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  if (viewport?.width === width && viewport.height === height && viewport.dpr === dpr) return;
  viewport = { width, height, dpr };
  wake();
}

function release() {
  generation++;
  loading = false;
  pause();
  renderer?.dispose();
  renderer = null;
}

function fail(error) {
  failed = true;
  release();
  status.dataset.state = 'error';
  status.textContent = error?.message || 'WebGPU renderer failed.';
}

async function boot() {
  loading = true;
  const current = ++generation;
  status.dataset.state = 'loading';
  status.textContent = 'Starting WebGPU…';
  try {
    if (!navigator.gpu) throw new Error('WebGPU is not available in this browser.');
    const { createOrbitRenderer } = await import('../../vendor/energy-orbit.js');
    if (current !== generation) return;
    const next = await createOrbitRenderer(canvas, {
      onFailure(error) { if (current === generation) fail(error); }
    });
    if (current !== generation) { next.dispose(); return; }
    renderer = next;
    loading = false;
    status.dataset.state = 'ready';
    status.textContent = `Energy Orbit Lab · WebGPU · ${theme}`;
    wake();
  } catch (error) {
    if (current === generation) fail(error);
  }
}

reduced.addEventListener('change', wake);
document.addEventListener('visibilitychange', wake);
window.addEventListener('resize', resize);
if (window.ResizeObserver) new ResizeObserver(resize).observe(canvas);
window.addEventListener('pagehide', () => {
  suspended = true;
  release();
});
window.addEventListener('pageshow', () => {
  if (!suspended) return;
  suspended = false;
  failed = false;
  resize();
  wake();
});
resize();
