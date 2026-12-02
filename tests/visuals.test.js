'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
function visualHarness(){
 const context2d={setTransform(){}};const canvas={width:0,height:0,getContext:()=>context2d,getBoundingClientRect:()=>({width:1000,height:600})};
 const settings={motion:40,blackout:false,eco:false,scene:'rain',theme:'noir',brightness:80};const media={matches:false,addEventListener(){}};
 const scope={window:{devicePixelRatio:3,matchMedia:()=>media,addEventListener(){}},document:{hidden:false},requestAnimationFrame(){}};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../visuals.js'),'utf8')+'\nglobalThis.Visual=UndertoneVisuals;',scope);
 const visual=new scope.Visual(canvas,()=>settings,()=>0);let paints=0;visual.render=()=>paints++;
 return {visual,canvas,settings,media,scope,paints:()=>paints};
}
test('visual variations are deterministic and DPR is capped for TVs',()=>{
 const {visual,canvas}=visualHarness();visual.reseed(111);const first=JSON.stringify(visual.drops);visual.reseed(112);assert.notEqual(JSON.stringify(visual.drops),first);visual.reseed(111);assert.equal(JSON.stringify(visual.drops),first);assert.equal(canvas.width,1500);assert.equal(canvas.height,900);
});
test('zero movement and system reduced motion render a still scene',()=>{
 const h=visualHarness();h.settings.motion=0;h.visual.frame(1000);const t=h.visual.time;h.visual.frame(2000);assert.equal(h.paints(),1);assert.equal(h.visual.time,t);
 h.settings.motion=40;h.media.matches=true;h.visual.dirty=true;h.visual.frame(3000);h.visual.frame(4000);assert.equal(h.paints(),2);assert.equal(h.visual.time,t);
});
test('still mode zeros audio reactivity even when a dirty repaint occurs during music',()=>{
 const h=visualHarness();h.settings.motion=0;h.visual.audio=()=>({energy:1,bass:1,mid:1,high:1});
 h.visual.audioState.energy=.8;h.visual.audioState.bass=.7;h.visual.audioState.mid=.6;h.visual.audioState.high=.5;h.visual.audioState.pulse=.9;h.visual.audioBaseline=.5;
 h.visual.dirty=true;h.visual.frame(1000);
 assert.deepEqual({...h.visual.audioState},{energy:0,bass:0,mid:0,high:0,pulse:0});assert.equal(h.visual.audioBaseline,0);
});
test('motion curve has a useful normal pace, a fast top end, and restrained music boost',()=>{
 const h=visualHarness(),v=h.visual,idle={energy:0,bass:0,mid:0,high:0,pulse:0},music={energy:.7,bass:.8,mid:.6,high:.4,pulse:.75};
 h.settings.motion=40;const normal=v.motionRate(h.settings,idle);assert(normal>1&&normal<1.2,`motion 40 should be near 1x, got ${normal}`);
 h.settings.motion=100;const fast=v.motionRate(h.settings,idle),reactive=v.motionRate(h.settings,music);assert(fast>=2.9&&fast<=3.1,`motion 100 should reach about 3x, got ${fast}`);assert(reactive>fast&&reactive<=4,'music should lift speed without exceeding the cap');
 h.settings.motion=0;assert.equal(v.motionRate(h.settings,music),0,'motion zero must stay still even with music');
});
test('audio envelope exposes smoothed bands and a decaying onset pulse',()=>{
 const h=visualHarness(),v=h.visual;
 for(let i=0;i<5;i++)v.updateAudio({energy:.8,bass:1,mid:.65,high:.35},.05);
 assert(v.audioState.energy>.3);assert(v.audioState.bass>v.audioState.high);assert(v.audioState.pulse>0,'rising music should create an onset pulse');
 const peak=v.audioState.pulse;for(let i=0;i<16;i++)v.updateAudio({energy:0,bass:0,mid:0,high:0},.05);
 assert(v.audioState.pulse<peak,'pulse should release instead of sticking');
});
test('blackout and hidden document stop rendering work',()=>{
 const h=visualHarness();h.settings.blackout=true;h.visual.frame(1000);assert.equal(h.paints(),0);h.settings.blackout=false;h.scope.document.hidden=true;h.visual.frame(2000);assert.equal(h.paints(),0);h.scope.document.hidden=false;h.visual.frame(3000);assert.equal(h.paints(),1);
});

test('magnetic field drifts smoothly and reproduces identical geometry at the same time',()=>{
 const {visual,scope}=visualHarness();
 const gradient={addColorStop(){}};
 const g={createLinearGradient:()=>gradient,createRadialGradient:()=>gradient,fillRect(){},translate(){},rotate(){},
  beginPath(){},moveTo(){},lineTo(){},stroke(){},closePath(){},fill(){},drawImage(){},setTransform(){},clearRect(){}};
 scope.document.createElement=()=>({getContext:()=>g});
 function sample(t){
  visual.orbit(g,1000,600,t,['#000000','#222222','#555555','#999999','#ffffff'],1);
  return Array.from(visual.orbitMesh.points);
 }
 const start=sample(0),next=sample(1/30),later=sample(5);
 assert.deepEqual(sample(0),start);
 const largest=Math.max(...later.map((v,i)=>Math.abs(v-start[i])));
 const perFrame=Math.max(...next.map((v,i)=>Math.abs(v-start[i])));
 assert.ok(largest>18,'precession must visibly change the silhouette over a sustained phrase');
 assert.ok(perFrame>0&&perFrame<2,'adjacent frames must stay continuous');
});

test('Canvas Orbit reaches the frame edges and separates bass, mids and treble',()=>{
 const {visual,scope}=visualHarness(),gradient=()=>({addColorStop(){}});
 let field=false,minX,minY,maxX,maxY,fineInk;
 function vertex(x,y){
  if(!field)return;
  minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);
 }
 const g={createLinearGradient:gradient,createRadialGradient:gradient,fillRect(){},beginPath(){},fill(){},closePath(){},
  translate(){field=true;},rotate(){field=false;},lineTo:vertex,moveTo:vertex,
  drawImage(){},setTransform(){},clearRect(){},stroke(){if(this.strokeStyle===visual.orbitMesh.etch)fineInk.push(this.globalAlpha);}};
 scope.document.createElement=()=>({getContext:()=>g});
 function draw(w,h,bass=0,mid=0,high=0){
  minX=minY=Infinity;maxX=maxY=-Infinity;fineInk=[];
  Object.assign(visual.audioState,{bass,mid,high});visual.orbit(g,w,h,2,['#000000','#222222','#555555','#999999','#ffffff'],1);
  assert(minX<-.5*w&&maxX>.5*w&&minY<-.43*h&&maxY>.57*h,'the flowing field should extend beyond all four viewport edges');
  return {surface:Array.from(visual.orbitMesh.points),etches:Array.from(visual.orbitMesh.etches),ink:fineInk.slice()};
 }
 draw(1280,720);
 const silent=draw(390,650);
 assert.notDeepEqual(draw(390,650,.8).surface,silent.surface,'bass opens the orbit');
 assert.notDeepEqual(draw(390,650,0,.8).etches,silent.etches,'mids move the windings');
 assert.notDeepEqual(draw(390,650,0,0,.8).ink,silent.ink,'treble catches the fine strands');
 assert.deepEqual(draw(390,650),silent,'silent redraws remain repeatable after music');
});

test('Canvas Orbit reuses static geometry and palette while framing phones with fewer vertices',()=>{
 const {visual,scope}=visualHarness();
 let vertices=0;
 const gradient={addColorStop(){}};
 const g={createLinearGradient:()=>gradient,closePath(){},fill(){},createRadialGradient:()=>gradient,fillRect(){},translate(){},rotate(){},beginPath(){},
  lineTo(){vertices++;},moveTo(){vertices++;},stroke(){},save(){},restore(){},ellipse(){},drawImage(){},setTransform(){},clearRect(){}};
 scope.document.createElement=()=>({getContext:()=>g});
 function draw(w,t,palette){
  vertices=0;visual.canvasFrame.palette={orbitAccents:palette};
  visual.orbit(g,w,844,t,palette,1);return vertices;
 }
 const dark=['#010101','#222222','#444444','#666666','#888888'];
 const light=['#111111','#333333','#777777','#aaaaaa','#ffffff'];
 const phone=draw(390,0,dark),cached=visual.orbitMesh;
 assert.equal(draw(390,2,dark),phone);assert.equal(visual.orbitMesh,cached);
 draw(390,2,light);assert.notEqual(visual.orbitMesh.light,cached.light);
 assert.ok(draw(1280,2,light)>phone);
});

function gpuVisualHarness(){
 const handlers={},instances=[],settings={motion:0,blackout:false,eco:false,scene:'orbit',theme:'ocean',brightness:80};
 const media={matches:false,addEventListener(){}};
 class Bridge{constructor(){this.draws=[];this.disposed=false;instances.push(this);}prepare(){}draw(p){this.draws.push(p);return true;}hide(){}dispose(){this.disposed=true;}}
 const canvas={getContext:()=>({setTransform(){}}),getBoundingClientRect:()=>({width:1000,height:600})};
 const scope={UndertoneOrbitBridge:Bridge,window:{devicePixelRatio:3,matchMedia:()=>media,addEventListener:(event,fn)=>handlers[event]=fn},document:{hidden:false},requestAnimationFrame(){}};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../visuals.js'),'utf8')+'\nglobalThis.Visual=UndertoneVisuals;',scope);
 const visual=new scope.Visual(canvas,()=>settings,()=>0);return{visual,instances,settings,scope,handlers,media};
}
test('GPU shares the still, hidden, blackout, and DPR boundaries of the visual clock',()=>{
 const h=gpuVisualHarness();h.visual.frame(1000);h.visual.frame(2000);assert.equal(h.instances[0].draws.length,1);assert.equal(h.instances[0].draws[0].dpr,1.5);
 h.settings.motion=50;h.media.matches=true;h.visual.dirty=true;h.visual.frame(3000);h.visual.frame(4000);assert.equal(h.instances[0].draws.length,2);assert.equal(h.visual.time,0);
 h.scope.document.hidden=true;h.visual.dirty=true;h.visual.frame(5000);h.scope.document.hidden=false;h.settings.blackout=true;h.visual.frame(6000);assert.equal(h.instances[0].draws.length,2);
 h.settings.blackout=false;h.visual.frame(7000);assert.equal(h.instances[0].draws.length,3);
});
test('BFCache page lifecycle releases and recreates the GPU bridge without another visual clock',()=>{
 const h=gpuVisualHarness();h.visual.frame(1000);h.handlers.pagehide();assert.equal(h.instances[0].disposed,true);h.handlers.pageshow();assert.equal(h.instances.length,2);h.visual.frame(2000);assert.equal(h.instances[1].draws.length,1);
});

test('Canvas frame contract reuses storage and preserves theme, time and controls',()=>{
 const h=visualHarness(),v=h.visual;v.time=7;v.reseed(42);
 const a=v.canvasContract(h.settings),viewport=a.viewport;h.settings.motion=0;h.settings.brightness=30;h.media.matches=true;
 const b=v.canvasContract(h.settings);assert.equal(a,b);assert.equal(b.viewport,viewport);assert.equal(b.audio,v.audioState);assert.equal(b.seed,42);assert.equal(b.time,7+42*.0037);assert.equal(b.motion,0);assert.equal(b.brightness,.3);assert.equal(b.reducedMotion,true);assert.equal(b.palette.name,'Noir');assert.equal(b.viewport.dpr,1.5);
});
test('contours are seeded, finite, animated and reuse buffers and glow surface',()=>{
 const h=visualHarness(),v=h.visual;let canvases=0;const alphas=[];
 const context=(record=true)=>({setTransform(){},createRadialGradient:()=>({addColorStop(){}}),clearRect(){},fillRect(){if(record)alphas.push(this.globalAlpha)},beginPath(){},moveTo(){},lineTo(){},closePath(){},stroke(){if(record)alphas.push(this.globalAlpha)},drawImage(){if(record)alphas.push(this.globalAlpha)}});
 h.scope.document.createElement=()=>{canvases++;return {getContext:()=>context(false)}};
 const g=context();v.canvasContract(h.settings);const p=v.canvasFrame.palette.art;
 const sample=(seed,time,w=1000,h=600)=>{v.reseed(seed);v.contours(g,w,h,time,p,1);return Array.from(v.contourCache.points)};
 const a=sample(604,3),buffer=v.contourCache.points,glow=v.contourCache.glow;
 assert.deepEqual(sample(604,3),a);assert.equal(v.contourCache.points,buffer);assert.equal(v.contourCache.glow,glow);assert.equal(canvases,1);
 assert.notDeepEqual(sample(605,3),a);assert.notDeepEqual(sample(604,10),a);
 const moving=sample(604,5.7);const rms=Math.sqrt(moving.reduce((sum,x,i)=>sum+(x-a[i])**2,0)/a.length);assert(rms>5,'default motion should visibly deform contours over five wall-clock seconds');
 for(const [w,h] of [[320,700],[1920,500]]){const points=sample(604,3,w,h);assert(points.every(Number.isFinite));assert(points.length<=88*161*2);}
 alphas.length=0;v.contours(g,1920,500,3,p,0);assert(alphas.every(a=>a===0),'zero crossfade opacity must suppress every main-canvas layer');
});

test('switching to stillness completes an in-flight scene transition immediately',()=>{
 for(const reduced of [false,true]){
  const h=visualHarness();h.visual.frame(1000);
  h.settings.scene='horizon';h.visual.dirty=true;h.visual.frame(1100);
  assert(h.visual.transition<1,'precondition: scene is still crossfading');
  const frozenTime=h.visual.time;
  if(reduced)h.media.matches=true;else h.settings.motion=0;
  h.visual.dirty=true;h.visual.frame(1200);
  assert.equal(h.visual.transition,1,'stillness must reveal the final scene instead of freezing the fade');
  assert.equal(h.visual.activeScene,'horizon');assert.equal(h.visual.time,frozenTime);
  const paints=h.paints();h.visual.frame(1300);assert.equal(h.paints(),paints,'still scene must stop repainting after completion');
 }
});

function scheduledVisual(settings, Bridge){
 const pending=new Map(),events={},media={matches:false,addEventListener(type,fn){events.motion=fn;}};
 let id=0,reads=0,paints=0;
 const scope={
  window:{devicePixelRatio:1,matchMedia:()=>media,addEventListener(type,fn){events[type]=fn;}},
  document:{hidden:false,addEventListener(type,fn){events[type]=fn;}},
  requestAnimationFrame(fn){pending.set(++id,fn);return id;},
  cancelAnimationFrame(id){pending.delete(id);},
  UndertoneOrbitBridge:Bridge
 };
 const box={width:3840,height:2160};
 const canvas={getContext:()=>({setTransform(){}}),getBoundingClientRect:()=>box};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../visuals.js'),'utf8')+'\nglobalThis.Visual=UndertoneVisuals;',scope);
 const visual=new scope.Visual(canvas,()=>settings,()=>{reads++;return 0;});
 visual.render=()=>paints++;
 function refresh(ms){
  const callbacks=[...pending.values()];pending.clear();
  callbacks.forEach(fn=>fn(ms));
 }
 return {visual,media,events,scope,refresh,pending,canvas,box,reads:()=>reads,paints:()=>paints};
}

test('frame deadlines retain 30 and 20 fps across common display refresh rates',()=>{
 for(const hz of [60,90,120,144]){
  for(const eco of [false,true]){
   const h=scheduledVisual({motion:60,eco,scene:'rain'});
   for(let tick=0;tick<hz*5;tick++)h.refresh(tick*1000/hz);
   assert.equal(h.paints(),(eco?20:30)*5,`${hz} Hz, eco ${eco}`);
   assert.equal(h.reads(),h.paints(),'only analyze audio on admitted frames');
   assert.equal(h.pending.size,1);
  }
 }
});

test('Settings holds the displayed frame, previews edits once, and resumes from the held time',()=>{
 const settings={motion:60,scene:'rain'},h=scheduledVisual(settings);
 h.refresh(0);h.refresh(50);
 const held=h.visual.time,paints=h.paints(),reads=h.reads();
 h.visual.setSettingsOpen(true);h.refresh(5000);
 assert.equal(h.paints(),paints);assert.equal(h.pending.size,0);

 settings.scene='orbit';settings.theme='rose';h.visual.invalidate();h.visual.reseed(7272);
 h.visual.setSettingsOpen(true); // Crossing between settings panels must retain the preview request.
 h.refresh(5100);h.refresh(5200);
 assert.equal(h.visual.activeScene,'orbit');assert.equal(h.visual.transition,1);
 assert.equal(h.visual.seed,7272);assert.equal(h.paints(),paints+1);assert.equal(h.pending.size,0);
 assert.equal(h.reads(),reads);assert.equal(h.visual.time,held);

 h.visual.setSettingsOpen(false);h.refresh(12000);
 assert.equal(h.visual.time,held);assert.equal(h.pending.size,1);
 h.refresh(12050);assert(h.visual.time>held);
});

test('opening Settings before the first draw keeps it, and closing respects motion preferences',()=>{
 for(const reduced of [false,true]){
  const h=scheduledVisual({motion:reduced?60:0,scene:'rain'});
  h.media.matches=reduced;
  h.visual.setSettingsOpen(true);h.refresh(200);
  assert.equal(h.paints(),1);assert.equal(h.pending.size,0);
  h.visual.setSettingsOpen(false);h.refresh(5000);
  assert.equal(h.paints(),1);assert.equal(h.reads(),0);assert.equal(h.pending.size,0);
 }
});

test('a still scene wakes once for renderer readiness or loss, layout, and visibility',()=>{
 class Bridge{constructor(canvas,invalidate){this.notify=invalidate;} prepare(){}}
 const settings={motion:0,scene:'orbit'},h=scheduledVisual(settings,Bridge);
 h.refresh(0);assert.equal(h.pending.size,0);
 assert.deepEqual([h.canvas.width,h.canvas.height],[1920,1080]);
 h.visual.orbitGPU.notify();h.visual.orbitGPU.notify();assert.equal(h.pending.size,1);
 h.refresh(100);assert.equal(h.paints(),2);assert.equal(h.pending.size,0);
 h.box.width=1000;h.box.height=600;h.events.resize();h.refresh(200);assert.equal(h.paints(),3);
 h.events.resize();assert.equal(h.pending.size,0,'unchanged layout must preserve an existing still');
 settings.motion=60;h.visual.invalidate();h.refresh(300);assert.equal(h.pending.size,1);
 settings.blackout=true;h.visual.invalidate();assert.equal(h.pending.size,0);
 settings.blackout=false;h.visual.invalidate();h.refresh(10000);assert.equal(h.visual.time,0,'no catch-up after blackout');
 h.scope.document.hidden=true;h.events.visibilitychange();assert.equal(h.pending.size,0);
 h.visual.orbitGPU.notify();assert.equal(h.pending.size,0,'device loss while hidden is deferred');
 h.scope.document.hidden=false;h.events.visibilitychange();h.refresh(11000);assert.equal(h.pending.size,1);
 h.media.matches=true;h.events.motion();h.refresh(12000);assert.equal(h.pending.size,0);
 h.media.matches=false;h.events.motion();h.refresh(13000);assert.equal(h.pending.size,1);
});
