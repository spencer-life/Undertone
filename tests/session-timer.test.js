const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../app.js'),'utf8');
function timer(){
 const context={audio:{ctx:{currentTime:10},armTimer:s=>context.armed=s,clearTimer:()=>context.cleared=true},state:{timer:1},Date:{now:()=>context.wall},wall:1000};
 vm.createContext(context);
 vm.runInContext('let sessionTimerRemaining=60,sessionTimerDeadline=null;'+source.slice(source.indexOf(' function currentSessionTimer'),source.indexOf(' function stopBreathingGuide'))+';this.timer={currentSessionTimer,pauseSessionTimer,resumeSessionTimer,resetSessionTimer};',context);
 return context;
}
test('timer follows audio time across browser suspension and wall-clock jumps',()=>{
 const c=timer();c.timer.resumeSessionTimer();assert.equal(c.armed,60);
 c.audio.ctx.currentTime+=5;c.wall+=5000;assert.equal(c.timer.currentSessionTimer(),55);
 c.wall+=3600000;assert.equal(c.timer.currentSessionTimer(),55,'suspended audio time must not consume the session');
 c.audio.ctx.currentTime+=3;assert.equal(c.timer.currentSessionTimer(),52);
});
test('user pause and resume preserve remaining audible time and rearm the fade',()=>{
 const c=timer();c.timer.resumeSessionTimer();c.audio.ctx.currentTime+=8;c.wall+=8000;c.timer.pauseSessionTimer();
 c.audio.ctx.currentTime+=20;c.wall+=20000;assert.equal(c.timer.currentSessionTimer(),52);
 c.timer.resumeSessionTimer();assert.equal(c.armed,52);c.audio.ctx.currentTime+=2;c.wall+=2000;assert.equal(c.timer.currentSessionTimer(),50);
 c.state.timer=0;c.timer.resetSessionTimer();c.timer.resumeSessionTimer();assert.equal(c.timer.currentSessionTimer(),null);assert.equal(c.cleared,true);
});

test('importing a backup with the current timer preserves its scheduled fade',async()=>{
 const state={timer:5,master:35,route:'headphones'};
 let applied=false;
 const context={state,sessionStart:0,saved:[],history:[],cleanMixes:()=>[],cleanHistory:()=>[],
  cleanSettings:s=>s,change(s){Object.assign(state,s);applied=true;},renderSaved(){},renderHistory(){},toast(){},$:()=>({}),
  audio:{endAt:300,armTimer(seconds){this.endAt=200+seconds;}}};
 vm.runInNewContext(source.slice(source.indexOf(' async function importBackup('),source.indexOf(' async function install('))+';this.importBackup=importBackup;',context);
 const backup={version:1,settings:state,saved:[],history:[]};
 await context.importBackup({size:200,text:async()=>JSON.stringify(backup)});
 assert.equal(applied,true);
 assert.equal(context.audio.endAt,300);
});

test('a failed library start silences the transport and leaves the session paused',async()=>{
 for(const trackStart of [async()=>{throw Error('Track unavailable');},async()=>false]){
  const controls={},context={state:{musicSource:'library'},busy:false,playing:false,sessionStart:10,
   $:id=>controls[id]??={},ensureAudio:async()=>{},prepareMusic(){context.latestMusicPreparation=Promise.resolve();},effectiveAudioSettings:()=>({}),
   audio:{ctx:{state:'suspended'},async play(){this.running=true;this.ctx.state='running';},async pause(){this.running=false;this.ctx.state='suspended';}},
   trackPlayer:{play:trackStart,pause(){this.paused=true;}},pauseSessionTimer(){context.timerPaused=true;},releaseWake(){},updatePlayback(){},updateTimer(){context.timerRefreshed=true;},toast(){},console:{error(){}}};
  vm.runInNewContext(source.slice(source.indexOf(' async function togglePlay('),source.indexOf(' function updateTimer('))+';this.togglePlay=togglePlay;',context);
  await context.togglePlay();
  assert.equal(context.audio.ctx.state,'suspended');assert.equal(context.audio.running,false);
  assert.equal(context.trackPlayer.paused,true);assert.equal(context.timerPaused,true);
  assert.equal(context.timerRefreshed,true);
  assert.equal(context.playing,false);assert.equal(context.busy,false);assert.equal(controls.playButton.disabled,false);
 }
});

test('the initial Play waits for a replacement track selected during loading',async()=>{
 let finishFirst,finishSecond,started=false;
 const first=new Promise(resolve=>{finishFirst=resolve;});
 const replacement=new Promise(resolve=>{finishSecond=resolve;});
 const context={state:{musicSource:'library'},busy:false,playing:false,sessionStart:10,$:()=>({}),
  ensureAudio:async()=>{},prepareMusic(){context.latestMusicPreparation=first;},effectiveAudioSettings:()=>({}),
  audio:{async play(){started=true;}},trackPlayer:{play:async()=>true},updatePlayback(){},updateTimer(){context.timerRefreshed=true;},resumeSessionTimer(){},
  acquireWake(){},setupMedia(){},revealHero(){},resetIdle(){}};
 vm.runInNewContext(source.slice(source.indexOf(' async function togglePlay('),source.indexOf(' function updateTimer('))+';this.togglePlay=togglePlay;',context);
 const start=context.togglePlay();await new Promise(resolve=>setImmediate(resolve));
 context.latestMusicPreparation=replacement;finishFirst();await new Promise(resolve=>setImmediate(resolve));
 assert.equal(started,false);
 finishSecond();await start;
 assert.equal(started,true);assert.equal(context.playing,true);assert.equal(context.timerRefreshed,true);
});
