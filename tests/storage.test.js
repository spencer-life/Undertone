'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = readFileSync(path.join(__dirname,'../app.js'),'utf8');
const persistence = source.slice(source.indexOf(' function mergeEntries('),source.indexOf(' function toast('));

const helpers=source.slice(source.indexOf(' const PRESET_FIELDS='),source.indexOf(' const cleanSettings='));
const day={timer:0,brightness:100,blackout:false,keepAwake:true};
const bed={timer:30,brightness:20,blackout:false,keepAwake:false};
function setup() {
 const initial = {version:1,settings:{preset:'soft',hz:10,theme:'mono',...day,bedtime:bed,beforeWindDown:null},saved:[{id:'one',name:'One'}],history:[{id:'past',rating:null}]};
 let record = JSON.stringify(initial);
 const storage = {setItem:(_,value)=>{record=value;}};
 function tab() {
  const local = JSON.parse(record);
  const events = {};
  const scope = {
   STORE:'undertone.v1',state:local.settings,saved:local.saved,history:local.history,
   lastSettings:{...local.settings},pendingPreset:false,saveTimeout:null,storageAvailable:true,
   localStorage:storage,readStored:()=>JSON.parse(record),
   cleanSettings:s=>({...s}),cleanMixes:a=>a,cleanHistory:a=>a,
   window:{addEventListener:(event,handler)=>{events[event]=handler;}},
   setTimeout:()=>1,clearTimeout(){},renderSaved(){},renderHistory(){},
  };
  vm.runInNewContext('let lastSaved,lastHistory;'+helpers+persistence+';rememberLists();',scope);
  scope.receive=()=>events.storage({storageArea:storage,key:'undertone.v1'});
  return scope;
 }
 return {tab,stored:()=>JSON.parse(record)};
}

test('closing an idle tab preserves another tab’s work and flushes a pending local edit',()=>{
 const app=setup(),first=app.tab(),stale=app.tab();
 first.saved.unshift({id:'two',name:'Two'});first.state.hz=40;first.persist();first.flushChanges();
 stale.flushChanges();
 assert.deepEqual(app.stored().saved.map(m=>m.id),['two','one']);
 stale.state.theme='ocean';stale.persist();stale.flushChanges();
 assert.equal(app.stored().settings.hz,40);assert.equal(app.stored().settings.theme,'ocean');
 assert.equal(stale.saved.map(m=>m.id).join(','),'two,one');
});

test('concurrent mix additions, deletions and history ratings survive a stale tab’s pending write',()=>{
 const app=setup(),first=app.tab(),stale=app.tab();
 stale.saved.unshift({id:'local',name:'Local'});stale.persist();
 first.saved=[{id:'remote',name:'Remote'}];first.history[0].rating='helped';first.persist();first.flushChanges();
 stale.receive();stale.flushChanges();
 assert.deepEqual(app.stored().saved.map(m=>m.id),['local','remote']);
 assert.equal(app.stored().history[0].rating,'helped');
 first.receive();assert.equal(first.saved.length,2);
});

test('id-less backups produce stable distinct entries on each read',()=>{
 const scope={cleanSettings:s=>s,clamp:(value,min,max)=>Math.min(max,Math.max(min,value)),ENUMS:{preset:['soft']}};
 const cleanup=source.slice(source.indexOf(' function legacyId('),source.indexOf(' function readStored('));
 vm.runInNewContext(cleanup+';this.clean={mix:cleanMixes,history:cleanHistory};',scope);
 for(const [clean,entry] of [[scope.clean.mix,{name:'Legacy'}],[scope.clean.history,{date:10,seconds:23}]]){
  const first=clean([entry,entry]),second=clean([entry,entry]);
  assert.equal(first[0].id,second[0].id);
  assert.notEqual(first[0].id,first[1].id);
 }
});

test('history preserves explicit Wind down sessions without relabeling earlier Relax sessions',()=>{
 const modes=source.slice(source.indexOf(' const PRESETS='),source.indexOf(' const SCENES='));
 const cleanup=source.slice(source.indexOf(' function legacyId('),source.indexOf(' function readStored('));
 const scope={ENUMS:{preset:['relax']},clamp:(value,min,max)=>Math.min(max,Math.max(min,value))};
 vm.runInNewContext(modes+cleanup+';this.restore=cleanHistory;',scope);
 const original={id:'one',date:10,seconds:30,preset:'relax',beats:true,hz:6};
 const [legacy,bedtime]=scope.restore([original,{...original,id:'two',intention:'wind-down'}]);
 assert.equal('intention' in legacy,false);
 assert.equal(scope.listeningModeLabel(legacy),'Relax');
 assert.equal(scope.listeningModeLabel(bedtime),'Wind down');
 assert.equal(scope.listeningModeLabel({...original,beforeWindDown:{}}),'Wind down');
 assert.equal(scope.listeningModeLabel({...bedtime,hz:10}),'Custom');
});

test('interleaved tabs merge daytime and bedtime preferences independently across transitions',()=>{
 const app=setup(),night=app.tab(),daytime=app.tab();
 const save=tab=>{tab.persist();tab.flushChanges();};
 Object.assign(night.state,bed,{beforeWindDown:{...day},preset:'relax',hz:6});
 night.pendingPreset=true;save(night);
 daytime.state.timer=25;save(daytime);
 let merged=app.stored().settings;
 assert.equal(merged.timer,30);assert.equal(merged.beforeWindDown.timer,25);
 assert.equal(merged.preset,'relax');
 // A daytime tab explicitly chooses Focus. It has never activated Wind down.
 Object.assign(daytime.state,{preset:'focus',hz:40});
 daytime.pendingPreset=true;save(daytime);
 merged=app.stored().settings;
 assert.equal(merged.beforeWindDown,null);assert.equal(merged.timer,25);
 assert.equal(merged.hz,40);
 // The still-open bedtime tab's brightness adjustment belongs to bedtime.
 Object.assign(night.state,{brightness:35,bedtime:{...bed,brightness:35}});
 save(night);
 merged=app.stored().settings;
 assert.equal(merged.brightness,100);assert.equal(merged.bedtime.brightness,35);
 assert.equal(merged.preset,'focus');
 // Re-selecting Wind down in that same tab restores both merged profiles.
 night.pendingPreset=true;save(night);
 merged=app.stored().settings;
 assert.equal(merged.brightness,35);assert.equal(merged.beforeWindDown.timer,25);
 assert.equal(merged.timer,30);assert.equal(merged.hz,6);
});
