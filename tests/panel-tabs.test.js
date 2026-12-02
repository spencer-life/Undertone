'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const app = fs.readFileSync(path.join(__dirname, '../app.js'), 'utf8');
const start = app.indexOf(' let tabAnimation=null,panelRevision=0;');
const end = app.indexOf(' function finishPanelClose(){', start);
assert.notEqual(start, -1, 'panel tab implementation should be present');
assert.notEqual(end, -1, 'panel tab implementation boundary should be present');
const panelTabs = "let tab='tune';\n" + app.slice(start, end) + '\nglobalThis.panelTabApi={activateTab};';

function harness({ reduced = false } = {}) {
  const panes = ['tune', 'sessions'].map(name => ({
    id: `pane-${name}`,
    hidden: name !== 'tune',
    calls: [],
    animate: function (frames, options) {
      let resolve;
      const animation = {
        frames,
        options,
        canceled: false,
        finished: new Promise(r => { resolve = r; }),
        finish: () => resolve(),
        cancel() { this.canceled = true; resolve(); },
      };
      this.calls.push(animation);
      return animation;
    },
  }));
  const tabs = ['tune', 'sessions'].map(name => ({
    dataset: { tab: name },
    attrs: {},
    setAttribute(key, value) { this.attrs[key] = value; },
    focus() { this.focused = true; },
  }));
  tabs[0].attrs['aria-selected'] = 'true';
  tabs[0].tabIndex = 0;
  tabs[1].attrs['aria-selected'] = 'false';
  tabs[1].tabIndex = -1;
  const elements = {
    panelScroll: { scrollTop: 20 },
    'pane-tune': panes[0],
    'pane-sessions': panes[1],
    'tab-tune': tabs[0],
    'tab-sessions': tabs[1],
  };
  let reducedChanged;
  const scope = {
    visual: { reduced: { matches: reduced, addEventListener(type, callback) { reducedChanged = callback; } } },
    $$: selector => selector === '[data-tab]' ? tabs : selector === '[role=tabpanel]' ? panes : [],
    $: id => elements[id],
    renderSaved() {},
    renderHistory() {},
  };
  vm.runInNewContext(panelTabs, scope);
  return { api: scope.panelTabApi, panes, tabs, scroll: elements.panelScroll, setReduced: value => { scope.visual.reduced.matches = value; reducedChanged(); } };
}

test('switching tabs updates the visible pane and keyboard selection on the same interaction', () => {
  const h = harness();
  h.api.activateTab('sessions', true);
  assert.equal(h.panes[0].hidden, true);
  assert.equal(h.panes[1].hidden, false);
  assert.equal(h.tabs[0].attrs['aria-selected'], 'false');
  assert.equal(h.tabs[1].attrs['aria-selected'], 'true');
  assert.equal(h.tabs[1].tabIndex, 0);
  assert.equal(h.tabs[1].focused, true);
  assert.equal(h.scroll.scrollTop, 0);
  assert.equal(h.panes[0].calls.length, 0, 'the old pane must not delay the new one');
  assert.equal(h.panes[1].calls.length, 1);
});

test('rapid reversal cancels the previous animation and keeps only the requested pane exposed', () => {
  const h = harness();
  h.api.activateTab('sessions');
  const interrupted = h.panes[1].calls[0];
  h.api.activateTab('tune');
  interrupted.finish();
  assert.equal(interrupted.canceled, true);
  assert.equal(h.panes[0].hidden, false);
  assert.equal(h.panes[1].hidden, true);
  assert.equal(h.tabs[0].attrs['aria-selected'], 'true');
  assert.equal(h.tabs[1].attrs['aria-selected'], 'false');
  assert.equal(h.panes[0].calls.length, 1);
});

test('reduced motion cancels ongoing movement and keyboard arrow switches are immediate', () => {
  const h = harness();
  h.api.activateTab('sessions');
  h.setReduced(true);
  assert.equal(h.panes[1].calls[0].canceled, true);
  h.api.activateTab('tune');
  assert.equal(h.panes[0].calls.length, 0);
  assert.equal(h.panes[0].hidden, false);
  h.setReduced(false);
  h.api.activateTab('sessions', true, false);
  assert.equal(h.panes[1].calls.length, 1);
  assert.equal(h.panes[1].hidden, false);
  assert.equal(h.tabs[1].focused, true);
});

test('reselecting the visible tab preserves scroll and does not replay motion', () => {
  const h = harness();
  h.api.activateTab('tune');
  assert.equal(h.scroll.scrollTop, 20);
  assert.equal(h.panes[0].calls.length, 0);
});
