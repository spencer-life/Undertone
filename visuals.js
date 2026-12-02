/* Slow generative scenes, not neurological measurements or flashing stimulation.
   DPR / frame rate are capped for TVs; OS reduced-motion gets a still composition. */
const UT_THEMES={
 noir:{name:'Noir',bg:'#080809',bg2:'#0e0e10',surface:'#131316',raised:'#202023',text:'#f4f4f5',secondary:'#c7c7cc',muted:'#95959e',line:'#343438',accent:'#ebebee',strong:'#ffffff',ink:'#111114',art:['#09090c','#222228','#52525c','#909099','#d9d9df']},
 slate:{name:'Midnight slate',bg:'#0b1119',bg2:'#101925',surface:'#152030',raised:'#1e2d3e',text:'#f0f4fa',secondary:'#bbcbdc',muted:'#91a5bb',line:'#34475e',accent:'#abc7e8',strong:'#d0e4fa',ink:'#121e2c',art:['#0c131f','#202f47','#456082','#7794b6','#c0d6ee']},
 frost:{name:'Frost',bg:'#101617',bg2:'#151e20',surface:'#1b282b',raised:'#243438',text:'#f1f8f7',secondary:'#bfd2d2',muted:'#91aaad',line:'#354e53',accent:'#c2e3df',strong:'#e3f5f3',ink:'#152729',art:['#0f191c','#243b41','#4d7379','#8bb5b6','#d1e9e5']},
 rose:{name:'Rose Dark',bg:'#131315',bg2:'#141416',surface:'#1c1c1f',raised:'#232326',text:'#faf8f5',secondary:'#dac0c9',muted:'#a28a93',line:'#42383e',accent:'#ffafd3',strong:'#f472b6',ink:'#23171e',art:['#141416','#30232b','#765365','#b97d96','#efb4cc']},
 ocean:{contourAccents:['#32cedc','#477cfa','#9974ef'],name:'Deep ocean',bg:'#11161b',bg2:'#121a20',surface:'#19242c',raised:'#22313a',text:'#f3f7f8',secondary:'#b9d0df',muted:'#92aab9',line:'#384c5b',accent:'#a6d6f2',strong:'#73b9e3',ink:'#152631',art:['#11191f','#233e4c','#406b81','#7aa4b7','#b7dce8']},
 moss:{name:'Moss',bg:'#141815',bg2:'#151c17',surface:'#1e2821',raised:'#28342b',text:'#f4f6ee',secondary:'#c5d2bd',muted:'#a1b09b',line:'#414e3d',accent:'#bdddab',strong:'#94c37d',ink:'#1e2a18',art:['#141b17','#2c3d32','#51654a','#859774','#c6d8b0']},
 ember:{name:'Ember',bg:'#191513',bg2:'#201915',surface:'#2a211b',raised:'#35291f',text:'#fff5ea',secondary:'#dfc9b1',muted:'#b59d83',line:'#524233',accent:'#f4c194',strong:'#eba76e',ink:'#2c1d13',art:['#1d1713','#493226','#7e5139','#b27a51','#e6b887']},
 violet:{name:'Night violet',bg:'#17141c',bg2:'#1c1723',surface:'#251e2e',raised:'#30273b',text:'#f7f1fb',secondary:'#d3c2e4',muted:'#ad98bd',line:'#4a3c59',accent:'#d5b4ed',strong:'#ba91db',ink:'#271c32',art:['#19151f','#372b46','#62507c','#9982b2','#d8bde9']},
 mono:{name:'Graphite',bg:'#151516',bg2:'#19191a',surface:'#222224',raised:'#2d2d30',text:'#f7f5f0',secondary:'#d2d0ca',muted:'#a9a6a0',line:'#47474c',accent:'#e4dfd5',strong:'#c3bdb0',ink:'#232220',art:['#171719','#303033','#57565b','#939096','#d6d0d5'],contourAccents:['#62e3cf','#63b9ff','#d58be5','#efa36f'],silkAccents:['#4e8fda','#5dd8cb','#93d6c8','#ef8c98','#c17de5','#718fe8'],glassAccents:['#5edfd0','#66b8f3','#d58cdd','#f0aa76'],orbitAccents:['#071719','#2f7f9f','#58a7e4','#b567d6','#e3a080']}
};
// Original Canvas rendering, informed by the Figma scene board and React Bits'
// layered motion / restrained lighting. No framework or graphics dependencies.
const ORBIT_GRAPHITE=['#091222','#484278','#49abbe','#7edbcf','#defff0'];
class UndertoneVisuals {
 constructor(canvas,getSettings,getAudio) {
  this.canvas=canvas; this.g=canvas.getContext('2d',{alpha:false});
  this.settings=getSettings; this.audio=getAudio; this.time=0;
  this.audioState={energy:0,bass:0,mid:0,high:0,pulse:0};
  this.audioBaseline=0;
  this.canvasFrame={time:0,viewport:{width:0,height:0,dpr:1},seed:604,palette:null,motion:0,brightness:1,reducedMotion:false,audio:this.audioState};
  this.lastPaint=null; this.nextPaint=0; this.frameId=null; this.suspended=false; this.settingsOpen=false;
  this.energy=0; this.dirty=true; this.activeScene=null;
  this.frame=this.frame.bind(this);
  this.invalidate=this.invalidate.bind(this);
  this.orbitGPU=typeof UndertoneOrbitBridge==='function'?new UndertoneOrbitBridge(canvas,this.invalidate):null;
  this.blackHoleGPU=typeof UndertoneBlackHoleBridge==='function'?new UndertoneBlackHoleBridge(canvas,this.invalidate):null;
  window.addEventListener('pagehide',()=>{
   this.suspended=true;this.pauseFrames();this.orbitGPU?.dispose();this.blackHoleGPU?.dispose();
  });
  window.addEventListener('pageshow',()=>{
   this.suspended=false;
   if(this.orbitGPU?.disposed)this.orbitGPU=new UndertoneOrbitBridge(canvas,this.invalidate);
   if(this.blackHoleGPU?.disposed)this.blackHoleGPU=new UndertoneBlackHoleBridge(canvas,this.invalidate);
   this.invalidate();
  });
  this.reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
  this.reduced.addEventListener?.('change',this.invalidate);
  document.addEventListener?.('visibilitychange',this.invalidate);
  this.resize=()=>{
   const r=canvas.getBoundingClientRect();
   // Preserve fine linework up to Full HD. Larger displays scale the same composition.
   const dpr=Math.min(window.devicePixelRatio||1,1.5,Math.sqrt(2073600/Math.max(1,r.width*r.height)),4096/Math.max(1,r.width,r.height));
   const width=Math.max(1,Math.round(r.width*dpr)),height=Math.max(1,Math.round(r.height*dpr));
   if(this.width===r.width&&this.height===r.height&&canvas.width===width&&canvas.height===height)return;
   this.width=r.width;this.height=r.height;this.canvasScale=dpr;
   canvas.width=width;canvas.height=height;
   this.g?.setTransform(width/(r.width||1),0,0,height/(r.height||1),0,0);
   this.glassKey='';this.invalidate();
  };
  window.addEventListener('resize',this.resize);
  if(window.ResizeObserver){this.observer=new ResizeObserver(this.resize);this.observer.observe(canvas);}
  this.resize();this.reseed(604);
 }
 reseed(seed){
  this.seed=seed;let k=seed>>>0;
  const random=()=>{k=(1664525*k+1013904223)>>>0;return k/4294967296;};
  this.drops=Array.from({length:210},()=>({x:random(),y:random(),r:1.4+Math.pow(random(),2)*6.8,phase:random()*6.28,speed:.015+random()*.03,moving:random()<.16}));
  this.mist=Array.from({length:650},()=>({x:random(),y:random(),r:.35+random()*1.1,alpha:.12+random()*.3}));
  this.farRain=Array.from({length:65},()=>({x:random(),y:random(),speed:.09+random()*.15,len:.018+random()*.05}));
  this.lights=Array.from({length:27},()=>({x:random(),y:.2+random()*.67,r:.012+random()*.032,alpha:.2+random()*.65,warm:random()>.55}));
  this.offset=seed*.0037;this.glassKey='';this.invalidate();
 }
 hex(h){return [1,3,5].map(i=>parseInt(h.slice(i,i+2),16));}
 rgba(h,a){if(typeof h==='string'&&h.startsWith('rgb('))return h.replace('rgb(','rgba(').replace(')',','+a+')');return `rgba(${this.hex(h).join(',')},${a})`;}
 blend(a,b,f){const x=this.hex(a),y=this.hex(b);return `rgb(${x.map((v,i)=>Math.round(v+(y[i]-v)*f)).join(',')})`;}
 color(p,x){const n=Math.max(0,Math.min(.999,x))*(p.length-1),i=Math.floor(n);return this.blend(p[i],p[i+1],n-i);}
 updateAudio(raw,dt){
  const clip=value=>Math.max(0,Math.min(1,Number(value)||0));
  const source=typeof raw==='number'?{energy:raw,bass:raw,mid:raw*.75,high:raw*.45}:(raw||{});
  const target={energy:clip(source.energy),bass:clip(source.bass),mid:clip(source.mid),high:clip(source.high)};
  const step=Math.max(0,Math.min(Number(dt)||0,.1));
  const follow=(current,next,attack,release)=>{
   if(step<=0)return current;
   const tau=next>current?attack:release;
   return current+(next-current)*(1-Math.exp(-step/tau));
  };
  const state=this.audioState;
  state.energy=follow(state.energy,target.energy,.055,.34);
  state.bass=follow(state.bass,target.bass,.045,.30);
  state.mid=follow(state.mid,target.mid,.060,.32);
  state.high=follow(state.high,target.high,.035,.24);
  const onset=state.bass*.50+state.mid*.35+state.high*.15;
  const positive=Math.max(0,onset-this.audioBaseline);
  if(step>0)this.audioBaseline+=(onset-this.audioBaseline)*(1-Math.exp(-step/.48));
  const pulseTarget=clip(positive*4.6+Math.max(0,onset-.60)*.18);
  state.pulse=follow(state.pulse,pulseTarget,.030,.24);
  return state;
 }
 motionRate(s,audio=this.audioState){
  const m=Math.max(0,Math.min(1,(Number(s.motion)||0)/100));
  if(m<=0)return 0;
  // Motion 40 is a useful everyday pace; 100 is intentionally much faster
  // than the old 1.08x ceiling. Music adds a restrained temporary lift.
  const base=.12+2.88*Math.pow(m,1.20);
  const reactive=1+audio.energy*.10+audio.bass*.12+audio.pulse*.24;
  const sceneBoost=s.scene==='orbit'?1.65:s.scene==='horizon'?1.18:1;
  return Math.min(4,base*sceneBoost*reactive);
 }
 queueFrame(){
  if(this.frameId===null)this.frameId=requestAnimationFrame(this.frame);
 }
 pauseFrames(){
  if(this.frameId!=null)cancelAnimationFrame(this.frameId);
  this.frameId=null;this.lastPaint=null;this.nextPaint=0;
 }
 setSettingsOpen(open){
  if(this.settingsOpen===open)return;
  this.settingsOpen=open;
  this.pauseFrames();
  // Keep the displayed frame during navigation. Preview changes and pending
  // renderer initialization can still request a single frame through invalidate().
  const resume=!open&&this.settings().motion!==0&&!this.reduced.matches;
  if(this.dirty||resume)this.invalidate();
 }
 invalidate(){
  this.dirty=true;
  const s=this.settings();
  if(this.suspended||document.hidden||s.blackout){
   this.pauseFrames();
   // Release a departed scene even when the app is dark.
   if(s.scene!=='orbit')this.orbitGPU?.prepare(s.scene);
   if(s.scene!=='horizon')this.blackHoleGPU?.prepare(s.scene);
   return;
  }
  if(this.frameId===null)this.lastPaint=null;
  this.queueFrame();
 }
 frame(ms){
  this.frameId=null;
  const s=this.settings();
  if(this.suspended||document.hidden||s.blackout){this.pauseFrames();return;}
  const reduced=s.motion===0||this.reduced.matches;
  const still=reduced||this.settingsOpen;
  if(!still)this.queueFrame();
  if(!this.dirty&&(still||ms+.5<this.nextPaint))return;
  this.dirty=false;
  this.orbitGPU?.prepare(s.scene);this.blackHoleGPU?.prepare(s.scene);
  const interval=1000/(s.eco?20:30);
  // Advance the deadline on the target cadence, retaining fractional refresh intervals.
  if(this.nextPaint===0||ms+.5<this.nextPaint)this.nextPaint=ms+interval;
  else this.nextPaint+=interval*(1+Math.floor((ms+.5-this.nextPaint)/interval));
  const paintDt=this.lastPaint===null?0:Math.min(Math.max(0,(ms-this.lastPaint)/1000),.2);
  const dt=Math.min(paintDt,.1);this.lastPaint=ms;
  let audio=this.audioState;
  if(reduced){
   audio.energy=0;audio.bass=0;audio.mid=0;audio.high=0;audio.pulse=0;this.audioBaseline=0;
  }else if(!this.settingsOpen){
   audio=this.updateAudio(this.audio(),dt);
   this.time+=dt*this.motionRate(s,audio);
  }
  if(s.scene!==this.activeScene){this.previousScene=this.activeScene;this.activeScene=s.scene;this.transition=still||!this.previousScene?1:0;}
  // Stillness must finish an in-flight crossfade: no later frame will advance it.
  this.transition=still?1:Math.min(1,(this.transition||0)+paintDt/.9);
  this.energy=Math.max(0,Math.min(1,audio.energy*.70+audio.bass*.18+audio.pulse*.32));
  this.render(s);
 }
 render(s){
  const g=this.g,w=this.width,h=this.height;if(!g||!w||!h)return;
  const sceneTheme=UT_THEMES[s.theme]||UT_THEMES.mono;
  if(s.scene==='horizon'&&this.transition>=1&&this.blackHoleGPU?.draw({width:w,height:h,time:this.time,seed:this.seed,motion:s.motion,brightness:s.brightness,energy:this.energy,audio:this.audioState,reducedMotion:this.reduced.matches,eco:s.eco,palette:sceneTheme.orbitAccents||sceneTheme.art}))return;
  this.blackHoleGPU?.hide();
  if(s.scene==='orbit'&&this.transition>=1&&this.orbitGPU?.draw({width:w,height:h,dpr:Math.min(window.devicePixelRatio||1,1.5),time:this.time,seed:this.seed,theme:s.theme,brightness:s.brightness,eco:s.eco,energy:this.energy,audio:this.audioState}))return;
  this.orbitGPU?.hide();
  const contract=this.canvasContract(s),p=contract.palette.art,t=contract.time;g.globalAlpha=1;g.fillStyle='#090a0c';g.fillRect(0,0,w,h);
  if(this.previousScene&&this.transition<1){this.renderScene(this.previousScene,g,w,h,t,p,1-this.transition);this.renderScene(this.activeScene,g,w,h,t,p,this.transition);}
  else{this.renderScene(this.activeScene,g,w,h,t,p,1);this.previousScene=null;}
  // Dark corners keep controls legible, without masking the central art.
  const vignetteKey=[w,h,contract.viewport.dpr].join(':');
  if(this.vignetteKey!==vignetteKey){this.vignette=g.createRadialGradient(w*.5,h*.42,h*.12,w*.5,h*.45,Math.max(w*.62,h*.74));this.vignette.addColorStop(0,'#0000');this.vignette.addColorStop(1,'#0009');this.vignetteKey=vignetteKey;}
  g.fillStyle=this.vignette;g.fillRect(0,0,w,h);
  g.globalAlpha=1-s.brightness/100;g.fillStyle='#090a0c';g.fillRect(0,0,w,h);g.globalAlpha=1;
 }
 canvasContract(s){
  const c=this.canvasFrame;c.time=this.time+this.offset;c.viewport.width=this.width;c.viewport.height=this.height;c.viewport.dpr=this.canvasScale;c.seed=this.seed;c.palette=UT_THEMES[s.theme];c.motion=s.motion/100;c.brightness=s.brightness/100;c.reducedMotion=this.reduced.matches;c.audio=this.audioState;return c;
 }
 renderScene(scene,g,w,h,t,p,a){g.save();g.globalAlpha=a;if(scene==='rain')this.wetGlass(g,w,h,t,p,a);else if(scene==='dunes')this.silk(g,w,h,t,p,a);else if(scene==='orbit')this.orbit(g,w,h,t,p,a);else if(scene==='horizon')this.blackHole(g,w,h,t,p,a);else this.contours(g,w,h,t,p,a);g.restore();}
 glow(g,x,y,r,color,opacity){const v=g.createRadialGradient(x,y,0,x,y,r);v.addColorStop(0,this.rgba(color,opacity));v.addColorStop(.45,this.rgba(color,opacity*.4));v.addColorStop(1,this.rgba(color,0));g.fillStyle=v;g.fillRect(x-r,y-r,r*2,r*2);}
 contours(g,w,h,t,p,a){
  const c=this.canvasFrame,theme=c.palette||UT_THEMES.ocean,audio=c.audio||this.audioState;
  const count=w<650?64:88,segments=w<650?112:160;
  const key=[w,h,c.viewport.dpr,this.seed,theme.name].join(':');
  let cache=this.contourCache;
  if(!cache||cache.key!==key){
   // Allocate only on viewport/theme/seed changes. No Path2D or gradient churn.
   const glow=cache?.glow||document.createElement('canvas');
   const glowScale=.5*Math.min(1,this.canvasScale);
   glow.width=Math.max(1,Math.ceil(w*glowScale));glow.height=Math.max(1,Math.ceil(h*glowScale));
   const light=glow.getContext('2d');light.setTransform(glow.width/w,0,0,glow.height/h,0,0);
   let k=this.seed>>>0;const random=()=>{k=(1664525*k+1013904223)>>>0;return k/4294967296;};
   const phase=Array.from({length:6},()=>random()*Math.PI*2);
   const accents=theme.contourAccents||[p[3],p[2],p[4]];
   const makeGradients=context=>accents.map((color,j)=>{
    const x=w*(.20+j*.29),y=h*(j===1?.30:.57);
    const gradient=context.createRadialGradient(x,y,0,x,y,Math.min(w,h)*.36);
    gradient.addColorStop(0,color);gradient.addColorStop(.30,this.rgba(color,.86));gradient.addColorStop(.72,this.rgba(color,.24));gradient.addColorStop(1,this.rgba(color,0));return gradient;
   });
   const gradients=makeGradients(g),glowGradients=makeGradients(light);
   const cos=new Float32Array(segments+1),sin=new Float32Array(segments+1);
   for(let i=0;i<=segments;i++){cos[i]=Math.cos(i/segments*Math.PI*2);sin[i]=Math.sin(i/segments*Math.PI*2);}
   cache=this.contourCache={key,glow,light,phase,gradients,glowGradients,accents,cos,sin,points:new Float32Array(count*(segments+1)*2),colors:Array.from({length:count},(_,j)=>this.color(p,.29+.24*(1-j/count))),dark:this.blend('#090a0c',p[1],.08)};
  }
  const {points,phase,cos,sin,light,glow,gradients}=cache;
  const rx=w*.48,ry=h*.43,cx=w*.50,cy=h*.46;
  // Shared smooth elevation field: broad saddles and drifting asymmetric lobes.
  // Irrationally related slow periods avoid a single repeating rotation.
  const drift=Math.sin(t*.23+phase[0]),breath=Math.sin(t*.317+phase[1]);
  const bassShape=1+audio.bass*.28+audio.pulse*.16,midShape=1+audio.mid*.18,highShape=1+audio.high*.18;
  for(let j=0;j<count;j++){
   const d=j/(count-1),r=.12+d*1.20,base=j*(segments+1)*2;
   for(let i=0;i<=segments;i++){
    const q=i/segments*Math.PI*2;
    const fold=1+.19*bassShape*Math.sin(q*3+phase[2]+d*1.8+drift*.65)+.10*midShape*Math.cos(q*2-phase[3]+d*2.5)+.035*highShape*Math.sin(q*5+phase[4]+breath*.65);
    const x=cos[i]*r*fold,y=sin[i]*r;
    points[base+i*2]=cx+rx*(x+.17*(1+audio.bass*.10)*Math.sin(y*2.8+phase[5]+drift*.55)+.06*Math.sin(d*4+phase[0]));
    points[base+i*2+1]=cy+ry*(y*(.82+.14*Math.cos(q*2+d*2+phase[1]))+.17*(1+audio.mid*.10)*Math.sin(x*2.7+phase[3]+breath*.48));
   }
  }
  g.globalAlpha=a;g.fillStyle=cache.dark;g.fillRect(0,0,w,h);
  light.clearRect(0,0,w,h);light.lineJoin='round';light.lineCap='round';
  // Only six elevation lines contribute glow, spatially masked by cached gradients.
  for(let n=0;n<6;n++){
   const j=Math.round(count*(.18+n*.105)),base=j*(segments+1)*2;
   light.beginPath();for(let i=0;i<=segments;i++){const x=points[base+i*2],y=points[base+i*2+1];i?light.lineTo(x,y):light.moveTo(x,y);}light.closePath();
   const accentIndex=n%cache.accents.length;light.strokeStyle=cache.glowGradients[accentIndex];light.lineWidth=3;light.shadowColor=cache.accents[accentIndex];light.shadowBlur=9;light.globalAlpha=Math.min(1,.55+audio.mid*.08+audio.pulse*.10);light.stroke();
  }
  light.shadowBlur=0;g.globalAlpha=a*.8;g.drawImage(glow,0,0,w,h);
  g.lineJoin='round';g.lineCap='round';
  for(let j=count-1;j>=0;j--){
   const d=j/(count-1),base=j*(segments+1)*2;
   g.beginPath();for(let i=0;i<=segments;i++){const x=points[base+i*2],y=points[base+i*2+1];i?g.lineTo(x,y):g.moveTo(x,y);}g.closePath();
   const depth=.5+.5*Math.sin(d*8+phase[2]);
   g.strokeStyle=cache.colors[j];g.globalAlpha=a*(.18+depth*.20)*(1-Math.pow(d,5)*.65);g.lineWidth=.55+depth*.40;g.stroke();
   for(let n=0;n<6;n++)if(j===Math.round(count*(.18+n*.105))){g.strokeStyle=gradients[n%gradients.length];g.globalAlpha=a*Math.min(1,.78+.12*Math.sin(t*.09+n)+audio.mid*.08+audio.pulse*.08);g.lineWidth=1.25+depth*.4+audio.high*.12;g.stroke();}
  }
  g.globalAlpha=a;
 }
 silk(g,w,h,t,p,a){
  // Silk is built from a small number of broad translucent sheets and a
  // quieter set of supporting strands. Geometry and all color/gradient work is
  // cached by viewport, theme, and seed; only the typed point buffers move.
  const c=this.canvasFrame,theme=c.palette||UT_THEMES.ocean,audio=c.audio||this.audioState;
  const narrow=w<650,layers=narrow?7:9,samples=narrow?52:76,supports=narrow?18:28;
  const key=[Math.round(w),Math.round(h),c.viewport.dpr,this.seed,theme.name].join(':');
  let cache=this.silkCache;
  if(!cache||cache.key!==key){
   const glow=cache?.glow||document.createElement('canvas');
   const glowScale=.5*Math.min(1,this.canvasScale);
   glow.width=Math.max(1,Math.ceil(w*glowScale));glow.height=Math.max(1,Math.ceil(h*glowScale));
   const light=glow.getContext('2d');light.setTransform(glow.width/w,0,0,glow.height/h,0,0);
   let k=this.seed>>>0;const random=()=>{k=(1664525*k+1013904223)>>>0;return k/4294967296;};
   const baseY=new Float32Array(layers),tilt=new Float32Array(layers),amp=new Float32Array(layers);
   const amp2=new Float32Array(layers),freq=new Float32Array(layers),phase=new Float32Array(layers);
   const speed=new Float32Array(layers),widths=new Float32Array(layers),opacity=new Float32Array(layers);
   const colors=[],gradients=[],prism=theme.silkAccents||null;
   const rgbaColor=(color,alpha)=>color[0]==='r'?color.replace('rgb(','rgba(').replace(')',','+alpha+')'):this.rgba(color,alpha);
   for(let j=0;j<layers;j++){
    const d=j/(layers-1);
    baseY[j]=.10+d*.78+(random()-.5)*.035;
    tilt[j]=(random()-.5)*.12;
    amp[j]=.040+random()*.055;
    amp2[j]=.012+random()*.025;
    freq[j]=1.45+random()*1.15;
    phase[j]=random()*Math.PI*2;
    // Visible fold travel at the default motion setting, not minute-long drift.
    speed[j]=.16+random()*.16;
    widths[j]=.040+random()*.055*(j===1||j===layers-2?1.25:.8);
    opacity[j]=.54+random()*.26;
    const shade=.22+d*.26+(random()-.5)*.04;
    const color=prism?prism[j%prism.length]:this.color(p,shade);colors[j]=color;
    const lowColor=prism?this.blend(color,p[0],.34):this.color(p,Math.max(.16,shade-.04));
    const highColor=prism?this.blend(color,'#ffffff',.16):this.color(p,Math.min(.98,shade+.18));
    const edgeColor=prism?this.blend(color,p[0],.52):this.color(p,Math.max(.12,shade-.16));
    const gradient=g.createLinearGradient(0,h*(baseY[j]-.17),0,h*(baseY[j]+.17));
    gradient.addColorStop(0,rgbaColor(edgeColor,0));
    gradient.addColorStop(.22,rgbaColor(lowColor,prism ? .14 : .20));
    gradient.addColorStop(.50,rgbaColor(highColor,prism ? .30 : .34));
    gradient.addColorStop(.72,rgbaColor(color,prism ? .15 : .16));
    gradient.addColorStop(1,rgbaColor(edgeColor,0));
    gradients[j]=gradient;
   }
   const supportY=new Float32Array(supports),supportTilt=new Float32Array(supports);
   const supportAmp=new Float32Array(supports),supportFreq=new Float32Array(supports);
   const supportPhase=new Float32Array(supports),supportSpeed=new Float32Array(supports);
   const supportWidth=new Float32Array(supports),supportOpacity=new Float32Array(supports),supportColors=[];
   for(let j=0;j<supports;j++){
    const parent=Math.floor(j*layers/supports),d=j/(supports-1);
    supportY[j]=baseY[parent]+(random()-.5)*widths[parent]*2.2;
    supportTilt[j]=tilt[parent]+(random()-.5)*.035;
    supportAmp[j]=amp[parent]*(.48+random()*.36);
    supportFreq[j]=freq[parent]*(.86+random()*.32);
    supportPhase[j]=phase[parent]+(random()-.5)*1.4;
    supportSpeed[j]=speed[parent]*(.82+random()*.42);
    supportWidth[j]=.45+random()*.72;
    supportOpacity[j]=.18+random()*.26;
    supportColors[j]=prism?prism[(j+2)%prism.length]:this.color(p,.27+d*.46+(random()-.5)*.06);
   }
   const glowGradients=[];
   const glowStops=prism?[prism[0],prism[Math.floor(prism.length/2)],prism[prism.length-1]]:[p[2],p[3],p[4]];
   for(let j=0;j<3;j++){
    const x=w*(.23+j*.27),y=h*(.30+(j%2)*.28),r=Math.min(w,h)*(.38+.08*(j%2));
    const gradient=light.createRadialGradient(x,y,0,x,y,r);
    gradient.addColorStop(0,this.rgba(glowStops[j],.16));gradient.addColorStop(.36,this.rgba(glowStops[j],.075));gradient.addColorStop(1,this.rgba(glowStops[j],0));
    glowGradients[j]=gradient;
   }
   cache=this.silkCache={key,glow,light,baseY,tilt,amp,amp2,freq,phase,speed,widths,opacity,colors,gradients,
    supportY,supportTilt,supportAmp,supportFreq,supportPhase,supportSpeed,supportWidth,supportOpacity,supportColors,
    glowGradients,points:new Float32Array(layers*(samples+1)*4),supportPoints:new Float32Array(supports*(samples+1)*2),dark:this.blend('#090a0c',p[1],.08),layers,samples,supports};
  }
  const {light,glow,glowGradients,points,supportPoints}=cache;
  g.globalAlpha=a;g.fillStyle=cache.dark;g.fillRect(0,0,w,h);
  // A half-resolution atmospheric pass keeps the dark field alive between the
  // sheets without creating radial gradients during animation.
  light.clearRect(0,0,w,h);light.globalAlpha=.68;light.fillStyle=glowGradients[0];light.fillRect(0,0,w,h);
  light.globalAlpha=.46;light.fillStyle=glowGradients[1];light.fillRect(0,0,w,h);
  light.globalAlpha=.32;light.fillStyle=glowGradients[2];light.fillRect(0,0,w,h);
  light.globalAlpha=1;g.globalAlpha=a*.72;g.drawImage(glow,0,0,w,h);

  g.lineJoin='round';g.lineCap='round';
  const stride=(cache.samples+1)*4,span=1.16;
  for(let j=0;j<cache.layers;j++){
   const base=j*stride,phase=cache.phase[j]+t*cache.speed[j],d=j/(cache.layers-1);
   for(let i=0;i<=cache.samples;i++){
    const u=i/cache.samples*span-.08,x=u*w;
    const wave=Math.sin(u*cache.freq[j]*Math.PI*2+phase)*cache.amp[j]*(1+audio.bass*.22+audio.pulse*.14)+Math.sin(u*3.7-phase*1.31+d*5.2+t*.075)*cache.amp2[j]*(1+audio.mid*.18);
    const center=h*(cache.baseY[j]+cache.tilt[j]*(u-.5)+wave);
    const half=h*cache.widths[j]*(.80+.16*Math.sin(u*2.2+phase*.57+d*4))*(1+audio.bass*.06);
    const index=base+i*4;points[index]=x;points[index+1]=center-half;points[index+2]=x;points[index+3]=center+half;
   }
   g.beginPath();
   for(let i=0;i<=cache.samples;i++){const index=base+i*4;i?g.lineTo(points[index],points[index+1]):g.moveTo(points[index],points[index+1]);}
   for(let i=cache.samples;i>=0;i--){const index=base+i*4;g.lineTo(points[index+2],points[index+3]);}
   g.closePath();g.fillStyle=cache.gradients[j];g.globalAlpha=a*Math.min(1,.48+cache.opacity[j]*.34+audio.energy*.06+audio.pulse*.04);g.fill();
   // A soft center seam gives the sheet a fold direction without outlining it.
   g.beginPath();
   for(let i=0;i<=cache.samples;i++){const index=base+i*4;const y=(points[index+1]+points[index+3])*.5;i?g.lineTo(points[index],y):g.moveTo(points[index],y);}
   g.strokeStyle=cache.colors[j];g.globalAlpha=a*Math.min(1,.075+cache.opacity[j]*.07+audio.high*.055+audio.pulse*.035);g.lineWidth=.65+((j===1||j===cache.layers-2) ? .45 : 0)+audio.high*.10;g.stroke();
  }
  const supportStride=(cache.samples+1)*2;
  for(let j=0;j<cache.supports;j++){
   const base=j*supportStride,phase=cache.supportPhase[j]+t*cache.supportSpeed[j];
   for(let i=0;i<=cache.samples;i++){
    const u=i/cache.samples*span-.08,x=u*w;
    const y=h*(cache.supportY[j]+cache.supportTilt[j]*(u-.5)+Math.sin(u*cache.supportFreq[j]*Math.PI*2+phase)*cache.supportAmp[j]*(1+audio.mid*.16)+Math.sin(u*5.1-phase*.73+j)*.008*(1+audio.high*.16));
    supportPoints[base+i*2]=x;supportPoints[base+i*2+1]=y;
   }
   g.beginPath();
   for(let i=0;i<=cache.samples;i++){const index=base+i*2;i?g.lineTo(supportPoints[index],supportPoints[index+1]):g.moveTo(supportPoints[index],supportPoints[index+1]);}
   g.strokeStyle=cache.supportColors[j];g.globalAlpha=a*Math.min(1,cache.supportOpacity[j]+audio.high*.035);g.lineWidth=cache.supportWidth[j]+audio.high*.06;g.stroke();
  }
  g.globalAlpha=a;
 }
 blackHole(g,w,h,t,p,a){
  const theme=this.canvasFrame.palette||UT_THEMES.mono,q=theme.orbitAccents||p,audio=this.canvasFrame.audio||this.audioState;
  const cx=w*.5,cy=h*.44,r=Math.min(w*.18,h*.22);
  this.glow(g,cx,cy,r*3.0,q[Math.min(2,q.length-1)],.12+.06*audio.mid);
  g.save();g.translate(cx,cy);g.rotate(-.10+Math.sin(t*.055)*.025);
  // Lift the near arcs and spread the outer disk as the score swells.
  // The dark central silhouette stays steady through each phrase.
  for(let j=0;j<18;j++){
   const d=j/17,phase=t*(.42+d*.16)+j*.37;
   const rx=r*(1.36+d*(1.54+.28*audio.bass));
   const ry=r*(.34+d*.20+.10*audio.mid*(1-d));
   const roll=Math.sin(phase)*.035+.035*audio.mid;
   g.beginPath();g.ellipse(0,0,rx,ry,roll,0,Math.PI*2);
   g.strokeStyle=q[(j+1)%q.length];g.globalAlpha=a*(.025+d*.055+.035*audio.energy);
   g.lineWidth=.55+d*.75;g.stroke();
   if(j%4===0){
    const head=phase*.65;
    g.beginPath();g.ellipse(0,0,rx,ry,roll,head,head+.65);
    g.globalAlpha=a*(.09+.13*audio.mid+.11*audio.high);
    g.stroke();
   }
  }
  const ring=g.createRadialGradient(0,0,r*.78,0,0,r*1.72);
  ring.addColorStop(0,'rgba(0,0,0,0)');ring.addColorStop(.48,this.rgba(q[Math.min(1,q.length-1)],.05));ring.addColorStop(.72,this.rgba(q[Math.min(3,q.length-1)],.24));ring.addColorStop(.88,this.rgba(q[q.length-1],.10));ring.addColorStop(1,'rgba(0,0,0,0)');
  g.fillStyle=ring;g.globalAlpha=a*(.82+.12*audio.pulse);g.fillRect(-r*2.4,-r*1.5,r*4.8,r*3);
  g.fillStyle='#010102';g.globalAlpha=a;g.beginPath();g.ellipse(0,0,r*.90,r*.90,0,0,Math.PI*2);g.fill();
  g.strokeStyle=this.rgba(q[q.length-1],.28);g.lineWidth=1.1;g.globalAlpha=a*(.42+.18*audio.high);g.beginPath();g.ellipse(0,0,r*1.05,r*.76,-.12,0,Math.PI*2);g.stroke();
  // A narrow foreground arc passes in front of the shadow. A softer band
  // underneath carries it across the frame, including on narrow screens.
  for(let j=0;j<6;j++){
   const d=j/5,outer=r*(2.15+d*.72+.20*audio.bass);
   const rise=r*(.16+.09*d+.055*audio.mid);
   g.beginPath();g.ellipse(0,-r*.08,outer,rise,0,0,Math.PI);
   g.strokeStyle=q[Math.min(q.length-1,2+j%3)];
   g.lineWidth=r*(.013+.008*(1-d));
   g.globalAlpha=a*(.20+.13*(1-d)+.16*audio.high);g.stroke();
  }
  g.restore();g.globalAlpha=a;
 }
 orbitField(g,w,h,r,t,p,a,mesh){
  const audio=this.canvasFrame.audio||this.audioState;
  const phase=this.seed*.013+t*.10;
  if(!mesh.field){
   // Project the two inclined magnetic fields into screen coordinates once.
   // Equal radii share an ellipse, and each moving packet warps its spine.
   mesh.field=[[-.35,.86,1.49],[-.57,.92,1.34]].map(([roll,sx,sy])=>{
    const c=Math.cos(roll),s=Math.sin(roll);
    const samples=mesh.basis.filter((_,i)=>i%2===0).map(v=>{
     const x=v.x/sx,y=v.y/sy;
     return {x:x*c-y*s,y:x*s+y*c,warp:v.x*2.3+v.y,sin2:v.sin2,cos2:v.cos2};
    });
    return {samples,radii:new Float32Array(samples.length)};
   });
  }
  const eco=this.settings().eco,strands=eco?2:3,spacing=1/(1.47-.07*audio.bass);
  for(const [family,sheet] of mesh.field.entries()){
   const arc=family?phase*.57+2.3:phase;
   const c=Math.cos(arc),s=Math.sin(arc),bend=family?.18:.14;
   const direction=family?arc-.57:arc-.35;
   const lx=Math.sin(direction)*r*1.45,ly=-Math.cos(direction)*r*1.45;
   const sheen=g.createLinearGradient(-lx,-ly,lx,ly);
   const color=family?p[1]:p[3];
   sheen.addColorStop(0,this.rgba(color,.20));
   sheen.addColorStop(.43,this.rgba(color,.37));
   sheen.addColorStop(.72,this.rgba(color,.73));
   sheen.addColorStop(1,this.rgba(family?this.blend(p[1],p[2],.35):this.blend(p[3],p[4],.17),1));
   const originX=family?-.09*r:0,originY=family?.12*r:0;
   const reach=Math.hypot(w*.52,h*.85)/r*1.49+.30;
   const drift=(arc*.09+.5)%1;
   for(let base=(drift-1)*spacing;base<reach;base+=spacing){
    const opening=Math.max(0,Math.min(1,(base-.46)/.46));
    if(!opening)continue;
    const aperture=opening*opening*(3-2*opening);
    for(let i=0;i<sheet.samples.length;i++){
     const v=sheet.samples[i];
     sheet.radii[i]=base-bend*(v.cos2*c+v.sin2*s)-.055*Math.sin(v.warp*base+arc*.58);
    }
    for(let k=-strands;k<=strands;k++){
     const offset=k*spacing/(eco?8:12);
     g.beginPath();
     for(let i=0;i<sheet.samples.length;i++){
      const v=sheet.samples[i],span=(sheet.radii[i]+offset)*r;
      const x=originX+v.x*span,y=originY+v.y*span;
      if(i===0)g.moveTo(x,y);else g.lineTo(x,y);
     }
     const envelope=Math.exp(-((k/(strands+.2))**2)*1.65);
     g.lineWidth=Math.max(.85,r*.006)*(family?.76:1);
     g.strokeStyle=sheen;
     g.globalAlpha=a*aperture*envelope*(family?.48:.57+.08*audio.high);
     g.stroke();
    }
   }
  }
  g.globalAlpha=a;
 }
 orbit(g,w,h,t,p,a){
  const theme=this.canvasFrame.palette||UT_THEMES.ocean;
  const q=theme===UT_THEMES.mono?ORBIT_GRAPHITE:theme.orbitAccents||p;
  const eco=this.settings().eco,segments=eco?56:w<650?80:104,lines=eco?14:w<650?19:23;
  const slices=eco?9:15;
  const key=[w,h,segments,lines,q.join('')].join(':');
  let mesh=this.orbitMesh;
  if(!mesh||mesh.key!==key){
   const basis=Array.from({length:segments+1},(_,i)=>{
    const theta=i/segments*2*Math.PI;
    return {x:Math.cos(theta),y:Math.sin(theta),cos2:Math.cos(2*theta),sin2:Math.sin(2*theta),
     cos3:Math.cos(3*theta),sin3:Math.sin(3*theta)};
   });
   const section=Array.from({length:slices+1},(_,j)=>{
    const angle=(j/slices-.5)*Math.PI;
    return [Math.cos(angle),Math.sin(angle)];
   });
   const tracks=Array.from({length:lines*2},(_,j)=>{
    const angle=j/lines*Math.PI;
    return [Math.cos(angle),Math.sin(angle)];
   });
   // The wide, soft currents sit behind the sharply etched central surface.
   // Bound only that layer's raster cost, including on large desktop displays.
   const fieldSurface=document.createElement('canvas');
   const fieldScale=Math.min(eco?.45:.62,680/w,500/h);
   fieldSurface.width=Math.max(1,Math.round(w*fieldScale));
   fieldSurface.height=Math.max(1,Math.round(h*fieldScale));
   mesh=this.orbitMesh={key,basis,section,tracks,fieldSurface,etches:new Float32Array(lines*2*(segments+1)*3),points:new Float32Array((slices+1)*(segments+1)*2)};
  }
  const {basis,points}=mesh,stride=(segments+1)*2;
  const audio=this.canvasFrame.audio||this.audioState;
  const time=t-this.offset,seedPhase=this.seed*.013;
  const baseRadius=Math.min(w*.59,h*.48);
  const landscape=Math.max(0,Math.min(1,(w/h-1)/.6));
  const centerY=.43-.035*landscape*landscape*(3-2*landscape);
  const r=baseRadius*(1+.045*audio.bass),cx=w*.50,cy=h*centerY;
  const phase=seedPhase+time*.10,roll=-.34+.34*Math.cos(seedPhase+time*.105);
  const inclination=.87+.255*Math.sin(seedPhase+time*.125-1.25);
  const tilt=Math.cos(inclination),depth=Math.sin(inclination);
  const sinPhase=Math.sin(phase),cosPhase=Math.cos(phase);
  const fieldCanvas=mesh.fieldSurface,field=fieldCanvas.getContext('2d');
  field.setTransform(fieldCanvas.width/w,0,0,fieldCanvas.height/h,0,0);
  field.clearRect(0,0,w,h);
  this.glow(field,cx-r*.40,cy-r*.22,r*1.80,q[2],.12+.022*audio.mid);
  field.translate(cx,cy);
  this.orbitField(field,w,h,baseRadius,time,q,1,mesh);
  g.globalAlpha=a;g.drawImage(fieldCanvas,0,0,w,h);
  g.translate(cx,cy);g.rotate(roll);
  // Each slice spans only the visible half of the tube. Its two endpoints are
  // exactly the silhouette, keeping the etched lines tangent to the surface.
  for(let i=0;i<=segments;i++){
   const v=basis[i],length=Math.hypot(tilt,depth*v.y),nx=depth*v.y/length,nz=tilt/length;
   const wave=v.sin2*cosPhase-v.cos2*sinPhase;
   const ridge=v.cos3*cosPhase-v.sin3*sinPhase;
   const axis=.752+.045*(v.cos2*cosPhase+v.sin2*sinPhase),tube=.234*(1+.048*wave+.023*audio.bass);
   for(let j=0;j<=slices;j++){
    const angle=mesh.section[j];
    const radial=axis+tube*(nx*angle[0]-nz*angle[1]),z=tube*(nz*angle[0]+nx*angle[1]);
    const k=j*stride+2*i;
    points[k]=r*radial*v.x;
    points[k+1]=r*(radial*v.y*tilt-z*depth-.078*depth*wave);
   }
   // Unlike screen-space outlines the windings continue around the back of
   // the surface. Clip hidden spans against the local tube normal.
   const winding=.72*wave+.22*ridge+time*.19+.26*audio.mid;
   const cw=Math.cos(winding),sw=Math.sin(winding);
   for(let j=0;j<lines*2;j++){
    const angle=mesh.tracks[j],cb=angle[0]*cw-angle[1]*sw,sb=angle[1]*cw+angle[0]*sw;
    const radial=axis+tube*cb,k=3*(j*(segments+1)+i);
    mesh.etches[k]=r*radial*v.x;
    mesh.etches[k+1]=r*(radial*v.y*tilt-tube*sb*depth-.078*depth*wave);
    mesh.etches[k+2]=cb*v.y*depth+sb*tilt;
   }
  }
  function trace(row,from,to){
   const step=from<to?1:-1;
   for(let i=from;;i+=step){
    const k=row*stride+2*i;
    g.lineTo(points[k],points[k+1]);
    if(i===to)break;
   }
  }
  // Lighting is attached to the object's local coordinates and can be reused
  // as the view rotates. Interpolate the diffuse band across the tube, then
  // etch a finer contour over it, with a narrower pale grazing reflection.
  if(!mesh.light){
   mesh.light=Array.from({length:slices},(_,j)=>{
    const f=(j+.5)/slices,keyLight=Math.exp(-((f-.64)**2)/.055);
    const rim=Math.exp(-((f-.82)**2)/.003);
    const diffuse=g.createLinearGradient(-baseRadius,-baseRadius*.36,baseRadius,baseRadius*.40);
    diffuse.addColorStop(0,this.blend(q[0],q[4],.13+.59*keyLight+.24*rim));
    diffuse.addColorStop(.34,this.blend(q[0],q[2],.06+.32*keyLight));
    diffuse.addColorStop(.66,this.blend(q[0],q[1],.08+.22*keyLight));
    diffuse.addColorStop(1,this.blend(q[0],q[1],.14+.43*keyLight));
    return diffuse;
   });
  }
  if(!mesh.rim){
   mesh.etch=g.createLinearGradient(-baseRadius*.40,baseRadius*.61,baseRadius*.65,-baseRadius*.31);
   mesh.etch.addColorStop(0,q[4]);
   mesh.etch.addColorStop(.28,this.blend(q[3],q[4],.74));
   mesh.etch.addColorStop(.48,q[3]);
   mesh.etch.addColorStop(.68,this.blend(q[1],q[2],.50));
   mesh.etch.addColorStop(1,this.blend(q[0],q[1],.80));
   mesh.rim=g.createLinearGradient(-baseRadius*.76,-baseRadius*.55,baseRadius*.70,baseRadius*.58);
   mesh.rim.addColorStop(0,this.rgba(q[4],.88));
   mesh.rim.addColorStop(.18,this.rgba(q[4],.60));
   mesh.rim.addColorStop(.43,this.rgba(q[3],.13));
   mesh.rim.addColorStop(1,this.rgba(q[1],.07));
  }
  // A pale reflection follows the curve of the metal, then the foreground
  // helix is drawn over it so music never washes out the wire detail.
  const lightAngle=Math.PI+.28+.68*Math.sin(phase+time*.052);
  const lightX=Math.cos(lightAngle)*r*.82,lightY=Math.sin(lightAngle)*r*tilt*.82;
  const reflection=g.createRadialGradient(lightX,lightY,0,lightX,lightY,r*.40);
  reflection.addColorStop(0,this.rgba(q[4],.30));
  reflection.addColorStop(.38,this.rgba(q[3],.14));
  reflection.addColorStop(1,this.rgba(q[3],0));
  // Paint the far wall first. The near wall occludes it at oblique angles.
  for(const [from,to] of [[segments/2,segments],[0,segments/2]]){
   for(let j=0;j<slices;j++){
    g.fillStyle=mesh.light[j];g.globalAlpha=a;
    g.beginPath();trace(j,from,to);trace(j+1,to,from);g.closePath();g.fill();
   }
   g.beginPath();trace(0,from,to);trace(slices,to,from);g.closePath();
   g.fillStyle=reflection;g.globalAlpha=a*(.76+.24*audio.pulse);g.fill();
   for(let j=0;j<lines*2;j++){
    let drawing=false;
    g.beginPath();
    for(let i=from;i<=to;i++){
     const k=3*(j*(segments+1)+i),etch=mesh.etches;
     if(etch[k+2]<0){drawing=false;continue;}
     if(drawing)g.lineTo(etch[k],etch[k+1]);else g.moveTo(etch[k],etch[k+1]);
     drawing=true;
    }
    g.strokeStyle=mesh.etch;
    g.lineWidth=Math.max(.65,r*.0042)*(j%2===0?1.35:.70);
    const lit=.5+.5*Math.cos(j*.42-phase*1.9);
    g.globalAlpha=a*(j%2===0?.76+.18*lit:.35+.16*lit+.10*audio.high);
    g.stroke();
   }
   g.globalAlpha=a;g.strokeStyle=mesh.rim;g.lineWidth=Math.max(.8,r*.004);
   g.beginPath();trace(0,from,to);g.stroke();
   g.beginPath();trace(slices,from,to);g.stroke();
  }
  g.globalAlpha=a;
 }
 glassBackground(w,h,p){
  const theme=this.canvasFrame.palette||UT_THEMES.ocean,prism=theme.glassAccents||null;
  const key=[Math.round(w),Math.round(h),this.seed,theme.name,p.join('')].join(':');if(this.glassKey===key)return;
  this.glassKey=key;const c=this.glass||document.createElement('canvas');const rasterScale=Math.min(1,this.canvasScale);c.width=Math.max(1,Math.round(w*rasterScale));c.height=Math.max(1,Math.round(h*rasterScale));const g=c.getContext('2d');g.setTransform(c.width/w,0,0,c.height/h,0,0);
  const alphaColor=(value,alpha)=>value[0]==='r'?value.replace('rgb(','rgba(').replace(')',','+alpha+')'):this.rgba(value,alpha);
  const bg=g.createLinearGradient(0,0,w,h),neutralMid=this.blend('#111419',p[1],.12);bg.addColorStop(0,'#090b0d');bg.addColorStop(.48,neutralMid);bg.addColorStop(1,'#090b0d');g.fillStyle=bg;g.fillRect(0,0,w,h);
  const scale=Math.min(w,h),glowA=prism?prism[0]:p[2],glowB=prism?prism[2%prism.length]:p[3];
  this.glow(g,w*.25,h*.38,scale*.65,glowA,prism ? .22 : .28);this.glow(g,w*.72,h*.57,scale*.55,glowB,prism ? .17 : .20);
  // Defocused lamps and their vertical reflections; no skyline or window grid.
  for(let li=0;li<this.lights.length;li++){
   const light=this.lights[li],x=light.x*w,y=light.y*h,r=scale*light.r;
   const baseColor=prism?prism[li%prism.length]:p[3];
   const color=prism?baseColor:(light.warm?this.blend(p[3],'#ddc7a2',p===UT_THEMES.noir.art?0:.28):p[3]);
   const bright=prism?this.blend(color,'#ffffff',.22):p[4];
   g.save();g.translate(x,y);g.scale(1,1.15);const halo=g.createRadialGradient(0,0,r*.15,0,0,r*2.6);halo.addColorStop(0,bright);halo.addColorStop(.18,alphaColor(bright,.66));halo.addColorStop(.44,alphaColor(color,.25));halo.addColorStop(1,alphaColor(color,0));g.globalAlpha=light.alpha*(prism ? .58 : .68);g.fillStyle=halo;g.fillRect(-r*3,-r*3,r*6,r*6);g.restore();
   g.save();g.translate(x,y+r*2);g.scale(1,4);this.glow(g,0,0,r*1.1,color,light.alpha*(prism ? .035 : .045));g.restore();
  }
  // A small reflection sprite lets the music lift existing lamps behind the
  // glass without repainting the background or brightening the whole scene.
  const reflection=this.rainReflection||document.createElement('canvas');
  reflection.width=reflection.height=64;
  this.glow(reflection.getContext('2d'),32,32,32,glowB,.86);
  this.rainReflection=reflection;
  this.glass=c;
  // Small drop sprites avoid rebuilding hundreds of gradients every frame.
  const bead=this.bead||document.createElement('canvas');bead.width=bead.height=48;const b=bead.getContext('2d');
  const shadow=b.createRadialGradient(23,25,8,24,24,19);shadow.addColorStop(0,'#0000');shadow.addColorStop(.72,'#0002');shadow.addColorStop(.88,'#0008');shadow.addColorStop(1,'#0000');b.fillStyle=shadow;b.fillRect(0,0,48,48);
  b.beginPath();b.ellipse(24,24,15,18,0,0,Math.PI*2);const body=b.createLinearGradient(10,7,33,42);body.addColorStop(0,'#ffffff1a');body.addColorStop(.3,'#00000016');body.addColorStop(.75,'#ffffff05');body.addColorStop(1,'#ffffff6b');b.fillStyle=body;b.fill();
  b.beginPath();b.ellipse(24,24,14.3,17.3,0,.18,1.75);b.strokeStyle='#e6eef299';b.lineWidth=.9;b.stroke();b.beginPath();b.ellipse(21,18,8,10,-.2,3.65,4.7);b.strokeStyle='#ffffff5e';b.lineWidth=.75;b.stroke();this.bead=bead;
  // Cache static condensation and tiny refracting beads into a foreground plate.
  const plate=this.glassPlate||document.createElement('canvas');plate.width=c.width;plate.height=c.height;
  const pg=plate.getContext('2d');pg.setTransform(c.width/w,0,0,c.height/h,0,0);
  for(const m of this.mist){pg.globalAlpha=m.alpha*.34;pg.drawImage(bead,m.x*w-m.r,m.y*h-m.r,m.r*2,m.r*2.5);}
  for(let i=0;i<this.drops.length;i++){const d=this.drops[i];if(!d.moving)this.glassDrop(pg,d,i,w,h,0,1);}
  this.glassPlate=plate;
  // Two reusable alpha-gradient sprites replace dozens of gradients per frame.
  const rainColor=prism?prism[1%prism.length]:p[3],rainHighlight=prism?prism[0]:p[4];
  const streak=this.rainStreak||document.createElement('canvas');streak.width=8;streak.height=128;
  const sg=streak.getContext('2d'),rain=sg.createLinearGradient(0,0,0,128);
  rain.addColorStop(0,this.rgba(rainHighlight,0));rain.addColorStop(.8,this.rgba(rainColor,prism ? .11 : .15));rain.addColorStop(1,this.rgba(rainHighlight,prism ? .22 : .27));sg.fillStyle=rain;sg.fillRect(3,0,1.5,128);this.rainStreak=streak;
  const trail=this.dropTrail||document.createElement('canvas');trail.width=24;trail.height=128;
  const tg=trail.getContext('2d'),wet=tg.createLinearGradient(0,0,0,128);
  wet.addColorStop(0,this.rgba(rainColor,0));wet.addColorStop(.60,this.rgba(rainColor,prism ? .035 : .045));wet.addColorStop(1,this.rgba(rainHighlight,prism ? .13 : .17));tg.strokeStyle=wet;tg.lineWidth=2;
  tg.beginPath();for(let i=0;i<=32;i++){const y=i*4,x=12+Math.sin(i*.20)*2;i?tg.lineTo(x,y):tg.moveTo(x,y);}tg.stroke();this.dropTrail=trail;
 }
 glassDrop(g,d,index,w,h,t,a,audio=null){
  const travel=d.moving?(t*d.speed+.008*Math.sin(t*.8+d.phase)):0;
  const y=((d.y+travel)%1.22)*h-h*.08,x=d.x*w+(d.moving?Math.sin(y*.018+d.phase)*1.8:0);
  const bass=audio?.bass||0,high=audio?.high||0;
  const r=d.r*(w<650?1:1.35)*(index%19===0?1.65:1),stretch=d.moving?1.44+.28*bass:1.12;
  if(d.moving){
   const trail=(40+r*12)*(1+.24*bass);
   g.globalAlpha=a*(.65+.22*high);g.drawImage(this.dropTrail,x-r*.7,y-trail,r*1.4,trail);
  }
  g.save();g.globalAlpha=a*.9;g.beginPath();g.ellipse(x,y,r*.68,r*.82*stretch,0,0,Math.PI*2);g.clip();
  const sample=Math.max(1,Math.min(20,w,h));
  const sx=Math.max(0,Math.min(w-sample,(w-x)*.78)),sy=Math.max(0,Math.min(h-sample,y*.72));
  const scaleX=this.glass.width/w,scaleY=this.glass.height/h;
  g.drawImage(this.glass,sx*scaleX,sy*scaleY,sample*scaleX,sample*scaleY,x-r,y-r*stretch,r*2,r*2*stretch);g.restore();
  g.globalAlpha=a*(d.moving?.73+.25*high:.78);g.drawImage(this.bead,x-r,y-r*stretch,r*2,r*2*stretch);
 }
 wetGlass(g,w,h,t,p,a){
  const audio=this.canvasFrame.audio||this.audioState;
  this.glassBackground(w,h,p);g.globalAlpha=a;g.drawImage(this.glass,0,0,w,h);
  // Local light on the wet pane follows the midrange. Bass lengthens the
  // distant rain and high notes catch the moving beads in front of it.
  const scale=Math.min(w,h);
  for(let i=0;i<this.lights.length;i+=4){
   const lamp=this.lights[i],radius=scale*(.035+lamp.r),length=radius*(2.4+.8*audio.mid);
   g.globalAlpha=a*(.06+.55*audio.mid)*(.5+lamp.alpha);
   g.drawImage(this.rainReflection,lamp.x*w-radius,lamp.y*h-radius*.35,radius*2,length);
  }
  for(const drop of this.farRain){
   const y=((drop.y+t*drop.speed)%1.2)*h-h*.1,x=drop.x*w+Math.sin(t*.09+drop.y)*4;
   const len=drop.len*h*(1+.25*audio.bass);
   g.globalAlpha=a*(.56+.23*audio.high+.14*audio.pulse);
   g.drawImage(this.rainStreak,x-2,y-len,4,len);
  }
  g.globalAlpha=a;g.drawImage(this.glassPlate,0,0,w,h);
  for(let i=0;i<this.drops.length;i++){const d=this.drops[i];if(d.moving)this.glassDrop(g,d,i,w,h,t,a,audio);}
  g.globalAlpha=a;
 }
}
