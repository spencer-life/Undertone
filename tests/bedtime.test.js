'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(require.resolve('../app.js'), 'utf8');
const settings = source.slice(source.indexOf(' const DEFAULTS='), source.indexOf(' function entryId('));
const changes = source.slice(source.indexOf(' function change('), source.indexOf(' function updatePlayback('));
const savedMix = source.slice(source.indexOf(' function settingsForSavedMix('), source.indexOf(' function renderSaved('));
function launch(saved) {
 const scope = {
  saved, readStored:()=>({}),pendingPreset:false, UT_TRACKS:{}, UT_SCORES:{velvet:{}}, UT_THEMES:{mono:{}}, audio:{ready:false}, trackPlayer:null,
  sessionStart:null, playing:false, visual:{invalidate(){}}, sync(){}, persist(){},
  acquireWake(){}, releaseWake(){}, effectiveAudioSettings(){}, announce(){}, revealHero(){},
 };
 vm.runInNewContext(settings + 'var state=cleanSettings(saved),lastSettings=state;' + changes + savedMix, scope);
 return scope;
}
const display = state => [state.timer, state.brightness, state.blackout, state.keepAwake];

test('fresh listening starts at 25 minutes and Wind down starts at 30', () => {
 const tab=launch(undefined);
 assert.equal(tab.state.timer,25);
 assert.equal(tab.getListeningIntention(),'soft');
 tab.setListeningIntention('focus');
 assert.equal(tab.state.timer,25);
 tab.setListeningIntention('wind-down');
 assert.equal(tab.state.timer,30);
 tab.setListeningIntention('soft');
 assert.equal(tab.state.timer,25);
 assert.equal(launch({timer:0}).state.timer,0);
});

test('Slow drift uses bedtime preferences while Steady focus restores daytime settings', () => {
 const tab=launch({timer:35,brightness:70});
 tab.setListeningIntention('drift');
 assert.deepEqual(display(tab.state),[30,20,false,false]);
 assert.equal(tab.state.hz,3);
 assert.equal(tab.getListeningIntention(),'drift');
 tab.change({timer:12});
 tab.setListeningIntention('steady');
 assert.deepEqual(display(tab.state),[35,70,false,true]);
 assert.equal(tab.state.hz,16);
 tab.setListeningIntention('wind-down');
 assert.equal(tab.state.timer,12);
 assert.equal(tab.state.hz,6);
});

test('Wind down remembers bedtime adjustments and restores daytime controls across reloads', () => {
 let tab = launch({preset:'soft',timer:15,brightness:75,keepAwake:true});
 tab.setListeningIntention('wind-down');
 assert.deepEqual(display(tab.state), [30,20,false,false]);
 assert.equal(tab.getListeningIntention(),'wind-down');
 tab.change({timer:0,brightness:35,blackout:true,keepAwake:true});
 tab = launch(JSON.parse(JSON.stringify(tab.state)));
 assert.equal(tab.getListeningIntention(),'wind-down');
 tab.setListeningIntention('wind-down');
 tab.setListeningIntention('focus');
 assert.deepEqual(display(tab.state), [15,75,false,true]);
 assert.equal(tab.state.hz,40);
 tab.change({brightness:63,keepAwake:false});
 tab = launch(JSON.parse(JSON.stringify(tab.state)));
 tab.setListeningIntention('wind-down');
 assert.deepEqual(display(tab.state), [0,35,true,true]);
 tab.setListeningIntention('ambient');
 assert.deepEqual(display(tab.state), [15,63,false,false]);
 assert.equal(tab.state.beats,false);
});

test('legacy Relax and ordinary beat presets retain manual timer and screen settings', () => {
 const tab = launch({preset:'relax',hz:6,musicSource:'library',timer:25,brightness:80,keepAwake:true});
 assert.equal(tab.getListeningIntention(),null);
 tab.setPreset('relax');
 assert.deepEqual(display(tab.state),[25,80,false,true]);
 tab.setListeningIntention('wind-down');
 assert.equal(tab.state.musicSource,'library');
 tab.change({hz:16,timer:12});
 assert.equal(tab.getListeningIntention(),null);
 tab.setPreset('soft');
 assert.deepEqual(display(tab.state),[25,80,false,true]);
 assert.equal(tab.state.bedtime.timer,12);
});

test('invalid bedtime preferences in a backup are bounded and use safe defaults', () => {
 const tab = launch({bedtime:{timer:999,brightness:-1,blackout:1,keepAwake:'true'}});
 tab.setListeningIntention('wind-down');
 assert.deepEqual(display(tab.state),[180,10,false,false]);
});

test('loading a saved Wind down mix restores the listener’s own daytime setup on exit', () => {
 const sourceTab=launch({brightness:40,timer:25,keepAwake:false});
 sourceTab.setListeningIntention('wind-down');
 sourceTab.change({timer:12,blackout:true});
 const tab=launch({brightness:85,timer:45,master:24,route:'speakers'});
 tab.change(tab.settingsForSavedMix(sourceTab.state));
 assert.equal(tab.getListeningIntention(),'wind-down');
 assert.deepEqual(display(tab.state),[12,20,true,false]);
 assert.equal(tab.state.master,24);
 assert.equal(tab.state.route,'speakers');
 tab.setListeningIntention('focus');
 assert.deepEqual(display(tab.state),[45,85,false,true]);
});

test('ordinary saved and shared mixes leave Wind down and restore the device wake choice', () => {
 const tab=launch({timer:15,keepAwake:true});
 const ordinary=launch({timer:5,keepAwake:false}).state;
 for(const load of [()=>tab.settingsForSavedMix(ordinary),()=>tab.settingsFromSharedMix(ordinary,tab.state)]){
  tab.setListeningIntention('wind-down');
  assert.equal(tab.state.keepAwake,false);
  tab.change(load());
  assert.equal(tab.getListeningIntention(),'soft');
  assert.equal(tab.state.timer,5);
  assert.equal(tab.state.keepAwake,true);
  assert.equal(tab.state.bedtime.keepAwake,false);
 }
});

test('a shared Wind down mix retains its intention and uses the destination daytime baseline', () => {
 const sender=launch({timer:5,brightness:41});
 sender.setListeningIntention('wind-down');
 sender.change({timer:19,blackout:true,keepAwake:true});
 const mix=sender.shareableSettings(sender.state);
 assert.equal(mix.beforeWindDown,undefined);
 assert.equal(mix.bedtime,undefined);
 const tab=launch({timer:90,brightness:70});
 tab.change(tab.settingsFromSharedMix(mix,tab.state));
 assert.equal(tab.getListeningIntention(),'wind-down');
 assert.deepEqual(display(tab.state),[19,20,true,false]);
 tab.setListeningIntention('ambient');
 assert.deepEqual(display(tab.state),[90,70,false,true]);
});
