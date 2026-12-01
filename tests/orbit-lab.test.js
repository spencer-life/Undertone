'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');

function lab(search) {
  const events = {}, frames = new Map(), draws = [], devices = [];
  const rect = { width: 320, height: 180 };
  const status = { dataset: {} }, canvas = { getBoundingClientRect: () => rect };
  let nextId = 0;
  const media = { matches: false, addEventListener: (type, callback) => { events.motion = callback; } };
  const listen = (type, callback) => { events[type] = callback; };
  const document = { hidden: false, getElementById: id => id === 'orbit' ? canvas : status, addEventListener: listen };
  async function createOrbitRenderer(canvas, options) {
    const device = { draws, disposed: false, fail: options.onFailure,
      draw(params) { draws.push(params); return true; },
      dispose() { this.disposed = true; } };
    devices.push(device);
    return device;
  }
  const scope = {
    URLSearchParams, location: { search }, navigator: { gpu: {} }, document,
    window: { addEventListener: listen, devicePixelRatio: 2 }, matchMedia: () => media,
    requestAnimationFrame(fn) { frames.set(++nextId, fn); return nextId; },
    cancelAnimationFrame: id => frames.delete(id), createOrbitRenderer
  };
  const source = fs.readFileSync('labs/energy-orbit/lab.js', 'utf8')
    .replace("await import('../../vendor/energy-orbit.js')", '({createOrbitRenderer: globalThis.createOrbitRenderer})');
  vm.runInNewContext(source, scope);
  function tick(ms) {
    const callbacks = [...frames.values()]; frames.clear();
    callbacks.forEach(fn => fn(ms));
  }
  return { events, frames, draws, devices, tick, status, rect, media, document };
}

test('zero-speed lab draws once per visual change, survives restoration and stops on loss', async () => {
  const h = lab('?speed=0&seed=0&theme=rose&brightness=55');
  await new Promise(setImmediate); h.tick(10);
  assert.equal(h.draws.length, 1);
  assert.deepEqual({ ...h.draws[0] }, { width: 320, height: 180, dpr: 1.5, time: 0, seed: 0, theme: 'rose', brightness: 55, energy: 0 });
  assert.equal(h.frames.size, 0);
  h.rect.width = 380; h.events.resize(); h.tick(50);
  assert.equal(h.draws.at(-1).width, 380); assert.equal(h.frames.size, 0);
  h.events.pagehide(); assert.equal(h.devices[0].disposed, true);
  h.events.pageshow(); await new Promise(setImmediate); h.tick(100);
  assert.equal(h.devices.length, 2); assert.equal(h.draws.length, 3);
  h.devices[0].fail(new Error('stale device')); assert.equal(h.status.dataset.state, 'ready');
  h.devices[1].fail(new Error('lost')); assert.equal(h.status.dataset.state, 'error');
  assert.equal(h.frames.size, 0);
});

test('reduced motion and hiding the lab stop the clock without catch-up', async () => {
  const h = lab('?speed=2');
  await new Promise(setImmediate); h.tick(100); h.tick(600);
  assert.equal(h.draws.at(-1).time, 1);
  h.media.matches = true; h.events.motion(); h.tick(800);
  assert.equal(h.frames.size, 0); assert.equal(h.draws.at(-1).time, 1);
  h.media.matches = false; h.events.motion(); h.tick(8000);
  assert.equal(h.draws.at(-1).time, 1); assert.equal(h.frames.size, 1);
  h.document.hidden = true; h.events.visibilitychange(); assert.equal(h.frames.size, 0);
  h.document.hidden = false; h.events.visibilitychange(); h.tick(20000);
  assert.equal(h.draws.at(-1).time, 1);
});
