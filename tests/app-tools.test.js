'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const app=fs.readFileSync(require('node:path').join(__dirname,'../app.js'),'utf8');
const {UT_SCORES}=require('../audio.js');
const listeningModes=app.slice(app.indexOf(' const PRESETS='),app.indexOf(' const SCENES='));
const adapter=app.slice(app.indexOf(' const toolApi='),app.indexOf(' let removeTools='));
function harness(){let resolve;const scope={state:{musicSource:'library',track:'a',score:'velvet',autoMix:false},playing:true,musicLoading:false,musicRequest:0,autoMixRevision:0,busy:false,DOMException,visual:{reduced:{matches:false}},SCENES:{},UT_SCORES,UT_THEMES:{},PRESETS:{},UT_TRACKS:{a:{id:'a'},b:{id:'b'}},audio:{ready:false},trackPlayer:{currentTrack:{id:'a'},cancelLoad(){},setAutoMix(){}},setPreset(){},sync(){},persist(){},musicMessage:''};scope.change=patch=>{if('autoMix'in patch&&patch.autoMix!==scope.state.autoMix)scope.autoMixRevision++;Object.assign(scope.state,patch);scope.musicRequest++;return new Promise(r=>resolve=r);};vm.runInNewContext(listeningModes+adapter+'\nglobalThis.api=toolApi;',scope);return{scope,finish:()=>resolve()};}
test('canceled music selection preserves a newer human auto-mix choice',async()=>{const h=harness(),controller=new AbortController(),pending=h.scope.api.applyMusic({track:'b'},controller.signal);h.scope.state.autoMix=true;h.scope.autoMixRevision++;controller.abort();h.finish();await assert.rejects(pending,{name:'AbortError'});assert.equal(h.scope.state.autoMix,true);assert.equal(h.scope.state.track,'a');assert.equal(h.scope.musicLoading,false);});
test('canceled music selection restores its own auto-mix change',async()=>{const h=harness(),controller=new AbortController(),pending=h.scope.api.applyMusic({track:'b',autoMix:true},controller.signal);controller.abort();h.finish();await assert.rejects(pending,{name:'AbortError'});assert.equal(h.scope.state.autoMix,false);assert.equal(h.scope.state.track,'a');});

test('the app advertises every generated composition using its audio catalog title',()=>{
 const {scope}=harness();
 assert.deepEqual(Object.entries(scope.api.getOptions().scores),Object.entries(UT_SCORES).map(([id,score])=>[id,score.name]));
});
test('canceling a generated composition restores the previous score and playing recording',async()=>{
 const h=harness(),{scope}=h,controller=new AbortController();
 let restarts=0;scope.trackPlayer.playing=true;
 scope.trackPlayer.play=async()=>{restarts++;scope.trackPlayer.playing=true;};
 const pending=scope.api.applyMusic({musicSource:'generated',score:'tidal'},controller.signal);
 scope.trackPlayer.playing=false;
 assert.equal(scope.api.getState().currentTrack,null);
 controller.abort();h.finish();
 await assert.rejects(pending,{name:'AbortError'});
 assert.equal(scope.state.score,'velvet');assert.equal(scope.state.musicSource,'library');
 assert.equal(restarts,1);assert.equal(scope.api.getState().currentTrack,'a');
});
test('a later human composition selection survives a stale cancellation',async()=>{
 const h=harness(),{scope}=h,controller=new AbortController();
 const pending=scope.api.applyMusic({musicSource:'generated',score:'felt'},controller.signal);
 scope.state.score='cedar';controller.abort();h.finish();
 await assert.rejects(pending,{name:'AbortError'});
 assert.equal(scope.state.musicSource,'generated');assert.equal(scope.state.score,'cedar');
});

test('tool snapshots identify manual beat settings and recover the original preset on a match',()=>{
 const {scope}=harness();
 for(const [preset,beats,hz,expected] of [
  ['ambient',false,40,'ambient'],['ambient',true,40,'custom'],
  ['focus',true,6,'custom'],['focus',false,40,'custom'],['focus',true,40,'focus']
 ]){
  Object.assign(scope.state,{preset,beats,hz});
  assert.equal(scope.api.getState().settings.preset,expected);
  assert.equal(scope.state.preset,preset);
 }
});
