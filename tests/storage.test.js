'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = readFileSync(path.join(__dirname,'../app.js'),'utf8');
const persistence = source.slice(source.indexOf(' function mergeEntries('),source.indexOf(' function toast('));

function setup() {
 const initial = {version:1,settings:{hz:10,theme:'mono'},saved:[{id:'one',name:'One'}],history:[{id:'past',rating:null}]};
 let record = JSON.stringify(initial);
 const storage = {setItem:(_,value)=>{record=value;}};
 function tab() {
  const local = JSON.parse(record);
  const events = {};
  const scope = {
   STORE:'undertone.v1',state:local.settings,saved:local.saved,history:local.history,
   lastSettings:{...local.settings},saveTimeout:null,storageAvailable:true,
   localStorage:storage,readStored:()=>JSON.parse(record),
   cleanSettings:s=>({...s}),cleanMixes:a=>a,cleanHistory:a=>a,
   window:{addEventListener:(event,handler)=>{events[event]=handler;}},
   setTimeout:()=>1,clearTimeout(){},renderSaved(){},renderHistory(){},
  };
  vm.runInNewContext('let lastSaved,lastHistory;'+persistence+';rememberLists();',scope);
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
 assert.deepEqual(app.stored().settings,{hz:40,theme:'ocean'});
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
