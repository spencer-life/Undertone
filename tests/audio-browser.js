'use strict';
const result=document.getElementById('results');
const settings={preset:'focus',route:'headphones',hz:40,carrier:340,beats:true,beatVolume:14,master:35,pad:76,melody:20,rain:0,ocean:0,noise:8,noiseType:'pink',score:'horizon'};
const assert=(value,message)=>{if(!value)throw new Error(message);};
const stats=(data,start=0,end=data.length)=>{let square=0,peak=0;for(let i=start;i<end;i++){assert(Number.isFinite(data[i]),'Nonfinite output');square+=data[i]*data[i];peak=Math.max(peak,Math.abs(data[i]));}return {rms:Math.sqrt(square/(end-start)),peak};};
const at=(data,frequency,rate,seconds=1)=>{let re=0,im=0;for(let i=rate;i<rate*(1+seconds);i++){const t=2*Math.PI*frequency*i/rate;re+=data[i]*Math.cos(t);im+=data[i]*Math.sin(t);}return Math.hypot(re,im)*2/(rate*seconds);};
function measuredHz(samples,rate){
 let first=0,last=0,count=0;
 for(let i=rate;i<samples.length-1;i++){
  if(samples[i]>0||samples[i+1]<=0)continue;
  const crossing=i-samples[i]/(samples[i+1]-samples[i]);
  if(count===0)first=crossing;
  last=crossing;
  count++;
 }
 assert(count>=2,'Too few positive zero crossings to measure a frequency');
 return (count-1)*rate/(last-first);
}
async function render(patch,duration=32,track=null){
 const Native=window.AudioContext,ctx=new OfflineAudioContext(2,48000*duration,48000);
 // The production engine creates its context internally. Substitute only the
 // output device for a real OfflineAudioContext; keep every production node.
 ctx.resume=()=>Promise.resolve();window.AudioContext=function(){return ctx;};
 const engine=new UndertoneAudio();let player=null;
 try{await engine.init({...settings,musicSource:track?'library':'generated',...patch});clearInterval(engine.scheduler);if(track){player=new UndertoneTrackPlayer(ctx,engine.limiter);player.setVolume(patch.music??70);await player.load(track);await player.play();}engine.running=true;engine.transport.gain.cancelScheduledValues(0);engine.transport.gain.setValueAtTime(1,0);const mode=engine.textureMode;const buffer=await ctx.startRendering();return {buffer,mode,musicLevels:track?player.visualLevels():engine.visualLevels()};}
 finally{window.AudioContext=Native;if(player)await player.destroy();clearInterval(engine.scheduler);engine.nodes.forEach(n=>{try{n.disconnect();}catch{}});}
}
document.getElementById('run').onclick=async()=>{
 const button=document.getElementById('run');button.disabled=true;result.textContent='Rendering…';const lines=[];
 const log=line=>{lines.push(line);result.textContent=lines.join('\n');};
 try{
  for(const [label,patch] of [['Focus defaults',{}],['All layers at maximum',{master:100,pad:100,melody:100,rain:100,ocean:100,noise:100,beatVolume:100}]]){
   const {buffer,mode,musicLevels}=await render(patch);assert(musicLevels.energy>.01,label+" did not reach the music analyser");assert(mode==='worklet','Expected AudioWorklet, got '+mode);
   const left=buffer.getChannelData(0),right=buffer.getChannelData(1),s=stats(left,48000*6);
   assert(s.peak<.95,label+' clips');assert(s.rms>.0005,label+' is inaudible');
   let min=Infinity,max=0;for(let sec=6;sec<31;sec++){const rms=stats(left,sec*48000,(sec+1)*48000).rms;min=Math.min(min,rms);max=Math.max(max,rms);}
   assert(min>max*.06,label+' has a near-silent sustained gap');
   assert(left.some((v,i)=>Math.abs(v-right[i])>1e-5),label+' collapsed to mono');
   log(`PASS ${label}: peak ${s.peak.toFixed(5)}, RMS ${s.rms.toFixed(5)}, quietest/loudest second ${(min/max).toFixed(3)}, ${mode}`);
  }
  const oceanOnly=await render({master:100,pad:0,melody:0,rain:0,ocean:100,noise:0,beats:false,beatVolume:0},20);
  const oceanStats=stats(oceanOnly.buffer.getChannelData(0),48000*3);
  assert(oceanStats.rms>.005,'Ocean is too quiet after output filtering');
  log(`PASS isolated ocean through full output: peak ${oceanStats.peak.toFixed(5)}, RMS ${oceanStats.rms.toFixed(5)}`);
  const quiet={master:100,pad:0,melody:0,rain:0,ocean:0,noise:0,beatVolume:100};
  // Four seconds contain whole cycles for every quarter-Hz carrier pair below.
  // This keeps the projection of one isolated tone onto the other near zero.
  for(const [carrier,hz] of [[250,10],[250,6],[250,16],[80,1],[600,39.5],[340,40]]){
   const {buffer,musicLevels}=await render({...quiet,master:35,beatVolume:14,carrier,hz},5);
   assert(musicLevels.energy===0,'Beat-only audio entered the music visualiser');
   const measured=[],leakage=[];
   for(const channel of [0,1]){
    const samples=buffer.getChannelData(channel),rate=buffer.sampleRate;
    const offset=channel===0?-hz/2:hz/2;
    const wanted=at(samples,carrier+offset,rate,4);
    const leak=at(samples,carrier-offset,rate,4);
    assert(wanted>.0005,'Expected a measurable headphone tone at the default listening level');
    assert(leak/wanted<.01,'Opposite-ear rejection below 40 dB');
    measured.push(measuredHz(samples,rate));
    leakage.push(leak/wanted);
    assert(Math.abs(measured[channel]-(carrier+offset))<.01,'Incorrect headphone frequency');
   }
   assert(Math.abs(measured[1]-measured[0]-hz)<.01,'Incorrect interaural frequency difference');
   log(`PASS ${hz} Hz headphones: measured L ${measured[0].toFixed(3)} / R ${measured[1].toFixed(3)} Hz, leakage ${Math.max(...leakage).toExponential(2)}`);
  }
  for(const patch of [{beats:false},{master:0},{beatVolume:0}]){
   const {buffer}=await render({...quiet,...patch},2);
   for(const channel of [0,1])assert(stats(buffer.getChannelData(channel)).peak===0,'Muted tone still audible');
  }
  log('PASS beat switch, beat level zero and master mute silence both channels');
  const speaker=await render({...quiet,route:'speakers'},3),sl=speaker.buffer.getChannelData(0),sr=speaker.buffer.getChannelData(1);
  assert(sl.every((v,i)=>Math.abs(v-sr[i])<1e-7),'Speaker signal should be mono');
  assert(at(sl,340,48000)>.01&&at(sl,300,48000)>.001&&at(sl,380,48000)>.001,'Speaker AM carrier or sidebands absent');
  log('PASS speaker mode: identical channels, 340 Hz carrier and ±40 Hz modulation sidebands');
  for(const track of Object.values(UT_TRACKS)){
   const {buffer,mode,musicLevels}=await render({master:100,music:100,beatVolume:100,rain:100,ocean:100,noise:100},40,track);
   assert(musicLevels.energy>.01,track.title+' did not reach the music analyser');
   const left=buffer.getChannelData(0),right=buffer.getChannelData(1);
   const speakers=[left,right].map(samples=>stats(samples,48000*5));
   const s={peak:Math.max(...speakers.map(channel=>channel.peak)),rms:Math.min(...speakers.map(channel=>channel.rms))};
   assert(s.peak<.98,track.title+' full mix clips');assert(s.rms>.005,track.title+' music is unexpectedly quiet');
   assert(left.some((v,i)=>Math.abs(v-right[i])>1e-4),track.title+' lost stereo');
   log(`PASS ${track.title} FLAC + maximum live layers: peak ${s.peak.toFixed(5)}, RMS ${s.rms.toFixed(5)}, stereo, ${mode}`);
  }
  log('ALL CHECKS PASSED. These are signal tests, not a subjective listening assessment.');
 }catch(error){log('FAIL '+error.stack);}finally{button.disabled=false;}
};
