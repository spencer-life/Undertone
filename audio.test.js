'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const vm=require('node:vm');
const test=require('node:test');
const {UndertoneAudio,UT_SCORES}=require('./audio.js');

function processorClass(rate=48000){
  let Processor;
  const context={sampleRate:rate,AudioWorkletProcessor:class{constructor(){this.port={onmessage:null,postMessage(){}};}},registerProcessor(_name,klass){Processor=klass;}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'audio-worklet.js'),'utf8'),context,{filename:'audio-worklet.js'});
  return Processor;
}

function makeProcessor(kind,rate=48000){
  const Processor=processorClass(rate),processor=new Processor();
  processor.port.onmessage({data:{type:'settings',noiseType:kind}});
  return processor;
}

function processBlock(processor,blockSize){
  const output=Array.from({length:3},()=>Array.from({length:2},()=>new Float32Array(blockSize)));
  processor.process([],output);return output;
}

function renderSamples(kind,seconds=2,blockSize=128){
  const processor=makeProcessor(kind),samples=new Float32Array(seconds*48000),blocks=Math.ceil(samples.length/blockSize);
  let offset=0;
  for(let n=0;n<blocks;n++){const data=processBlock(processor,blockSize)[0][0];samples.set(data.subarray(0,Math.min(data.length,samples.length-offset)),offset);offset+=data.length;}
  return samples;
}

function longStats(kind,outputIndex){
  const rate=8000,processor=makeProcessor(kind,rate),sampleCount=65*rate,blockSize=256,centers=[];for(const period of [10,13,15])for(let second=period;second<65;second+=period)centers.push(second*rate);const energy=centers.map(()=>0),reference=centers.map(()=>0),counts=centers.map(()=>0),referenceCounts=centers.map(()=>0),window=Math.round(rate*.02),referenceOffset=Math.round(rate*.2);let peak=0,offset=0;
  while(offset<sampleCount){const data=processBlock(processor,blockSize)[outputIndex][0];for(let i=0;i<data.length&&offset+i<sampleCount;i++){const sample=data[i],absolute=offset+i;peak=Math.max(peak,Math.abs(sample));for(let b=0;b<centers.length;b++){const distance=Math.abs(absolute-centers[b]);if(distance<window/2){energy[b]+=sample*sample;counts[b]++;}else if(Math.abs(distance-referenceOffset)<window/2){reference[b]+=sample*sample;referenceCounts[b]++;}}}offset+=data.length;}
  return {peak,ratios:energy.map((sum,i)=>(sum/counts[i])/(reference[i]/referenceCounts[i]||1))};
}

test('continuous textures remain bounded through old 10/13/15-second loop boundaries',()=>{
  for(const kind of ['brown','pink','white']){
    const stats=longStats(kind,0),ratios=stats.ratios.slice().sort((a,b)=>a-b),median=ratios[Math.floor(ratios.length/2)];assert(stats.peak<.5,`${kind} clipped at ${stats.peak}`);assert(median>.7,`${kind} has an envelope seam median ratio ${median}`);
  }
  for(const outputIndex of [1,2]){
    const stats=longStats('pink',outputIndex),ratios=stats.ratios.slice().sort((a,b)=>a-b),median=ratios[Math.floor(ratios.length/2)];assert(stats.peak<.5,`texture ${outputIndex} clipped`);assert(median>.55,`texture ${outputIndex} has an envelope seam median ratio ${median}`);
  }
});

test('ocean texture has an audible swell and broadband surf wash',()=>{
  const rate=8000,seconds=32,processor=makeProcessor('brown',rate),sampleCount=seconds*rate,blockSize=128,samples=new Float32Array(sampleCount);
  let offset=0;
  while(offset<sampleCount){
    const data=processBlock(processor,blockSize)[2][0];
    samples.set(data.subarray(0,Math.min(data.length,sampleCount-offset)),offset);
    offset+=data.length;
  }
  let energy=0,highEnergy=0,peak=0;
  for(let i=1;i<samples.length;i++){
    const sample=samples[i],delta=sample-samples[i-1];
    energy+=sample*sample;highEnergy+=delta*delta;peak=Math.max(peak,Math.abs(sample));
  }
  const rms=Math.sqrt(energy/(samples.length-1)),highRatio=highEnergy/energy;
  const windows=[];
  for(let second=4;second<seconds;second++){
    let sum=0;
    for(let i=second*rate;i<(second+1)*rate;i++)sum+=samples[i]*samples[i];
    windows.push(Math.sqrt(sum/rate));
  }
  const minimum=Math.min(...windows),maximum=Math.max(...windows);
  assert(rms>.01,`ocean output is effectively muted at RMS ${rms}`);
  assert(rms<.15&&peak<.5,`ocean output is too hot (RMS ${rms}, peak ${peak})`);
  assert(highRatio>.04,`ocean surf has no audible broadband content (difference ratio ${highRatio})`);
  assert(maximum>minimum*1.6,`ocean swell is not dynamic (window RMS ${minimum}..${maximum})`);
});

test('render output is block-size invariant and noise type changes crossfade',()=>{
  const a=renderSamples('pink',2,128),b=renderSamples('pink',2,256);let difference=0;for(let i=0;i<a.length;i++)difference=Math.max(difference,Math.abs(a[i]-b[i]));assert(difference<1e-6,`block size changed output by ${difference}`);
  const processor=makeProcessor('pink');let previous=processBlock(processor,128)[0][0][127];processor.port.onmessage({data:{type:'settings',noiseType:'white'}});let maximumJump=0;for(let n=0;n<200;n++){const data=processBlock(processor,128)[0][0];for(const sample of data){maximumJump=Math.max(maximumJump,Math.abs(sample-previous));previous=sample;}}assert(maximumJump<.5,`noise type transition clicked at ${maximumJump}`);
});

class MockParam {
  constructor(value=0){this.value=value;}
  cancelScheduledValues(){return this;}
  setValueAtTime(value){this.value=value;return this;}
  linearRampToValueAtTime(value){this.value=value;return this;}
  exponentialRampToValueAtTime(value){this.value=value;return this;}
  setTargetAtTime(value){this.value=value;return this;}
}
class MockNode {
  connect(target){(this.outputs??=[]).push(target);return target;}
  disconnect(){return this;}
}
class MockContext {
  constructor(){this.currentTime=0;this.sampleRate=48000;this.state='suspended';this.destination=new MockNode();this.destination.channelCount=2;}
  createGain(){const n=new MockNode();n.gain=new MockParam();return n;}
  createDynamicsCompressor(){const n=new MockNode();for(const key of ['threshold','knee','ratio','attack','release'])n[key]=new MockParam();return n;}
  createBiquadFilter(){const n=new MockNode();n.frequency=new MockParam();n.Q=new MockParam();return n;}
  createConvolver(){return new MockNode();}
  createAnalyser(){const n=new MockNode();n.fftSize=256;n.getFloatTimeDomainData=data=>data.fill(0);return n;}
  createChannelMerger(){this.lastMerger=new MockNode();return this.lastMerger;}
  createStereoPanner(){const n=new MockNode();n.pan=new MockParam();return n;}
  createOscillator(){const n=new MockNode();n.frequency=new MockParam();n.detune=new MockParam();n.start=()=>{};n.stop=()=>{};n.type='sine';return n;}
  createScriptProcessor(){return new MockNode();}
  createBuffer(channels,length){return {getChannelData:()=>new Float32Array(length),numberOfChannels:channels,length};}
  async resume(){this.state='running';}
  async suspend(){this.state='suspended';}
  async close(){this.state='closed';}
}

test('pause, resume, timer, stop, and destroy preserve transport state',async()=>{
  const previousWindow=global.window;global.window={AudioContext:MockContext,isSecureContext:false};
  const settings={score:'velvet',noiseType:'brown',master:35,pad:70,melody:0,rain:10,ocean:10,noise:10,beats:true,beatVolume:14,carrier:220,hz:10,route:'speakers'};
  const audio=new UndertoneAudio();
  try{
    await audio.init(settings);assert.equal(audio.textureMode,'fallback');assert.deepEqual(Object.keys(UT_SCORES),['velvet','horizon','nocturne','felt','tidal','cedar','lantern']);assert(audio.voices.some(voice=>voice.kind==='bell'),'melody events were not rendered ahead while muted');
    for(const music of [audio.musicFilter,audio.melody,audio.wet,audio.delayWet])assert(music.outputs.includes(audio.scoreAnalyser));
    for(const other of [audio.beatBus,audio.noise,audio.ocean,audio.rain,audio.master])assert(!other.outputs.includes(audio.scoreAnalyser));
    assert(!audio.scoreAnalyser.outputs?.length,'analysis must never double the audible mix');
    await audio.testChannel('right');
    assert.deepEqual(audio.ctx.lastMerger.outputs,[audio.master],'ear test must follow master volume while transport is paused');
    assert(audio.transport.outputs.includes(audio.master));
    assert(audio.master.outputs.includes(audio.ctx.destination));
    assert.equal(audio.ctx.state,'suspended');
    await audio.play(settings);assert.equal(audio.running,true);assert.equal(audio.ctx.state,'running');
    await audio.pause();assert.equal(audio.running,false);assert.equal(audio.ctx.state,'suspended');assert.equal(audio.transport.gain.value,0);
    await audio.play({...settings,melody:22});assert.equal(audio.running,true);assert.equal(audio.ctx.state,'running');assert(audio.liveSettings.melody===22);
    audio.chordIndex=77;audio.scoreEpoch=1;audio.nextChord=-20;audio.schedule();assert.equal(audio.scoreEpoch,.05,'scheduler starvation did not realign the score epoch');
    audio.armTimer(10);assert.equal(audio.remaining(),10);audio.clearTimer();assert.equal(audio.remaining(),null);
    await audio.stop();assert.equal(audio.running,false);assert.equal(audio.ctx.state,'suspended');assert.equal(audio.chordIndex,0);assert.equal(audio.nextChord,.08);assert.equal(audio.scoreEpoch,.08);await audio.destroy();assert.equal(audio.ctx,null);
  }finally{global.window=previousWindow;}
});

test('library playback skips the generated score and live source changes restart it',async()=>{
  const previousWindow=global.window;global.window={AudioContext:MockContext,isSecureContext:false};
  const settings={musicSource:'library',score:'velvet',noiseType:'brown',master:35,pad:70,melody:22,rain:10,ocean:0,noise:10,beats:true,beatVolume:14,carrier:250,hz:10,route:'headphones'};
  const audio=new UndertoneAudio();
  try{
    await audio.play(settings);
    assert.equal(audio.voices.length,0);
    audio.ctx.currentTime=180;audio.schedule();
    assert.equal(audio.voices.length,0);
    audio.apply({...settings,musicSource:'generated'});
    assert.equal(audio.scoreEpoch,180.08);
    assert(audio.voices.some(v=>v.kind==='pad')&&audio.voices.some(v=>v.kind==='bell'));
    audio.apply(settings);audio.ctx.currentTime+=5;audio.schedule();
    assert.equal(audio.voices.length,0);
  }finally{await audio.destroy();global.window=previousWindow;}
});

test('all authored ambient parts have valid notes in every bar and release to silence',async()=>{
  const previousWindow=global.window;global.window={AudioContext:MockContext,isSecureContext:false};
  const settings={musicSource:'generated',score:'felt',noiseType:'brown',master:35,pad:74,melody:26,rain:10,ocean:0,noise:10,beats:true,beatVolume:14,carrier:250,hz:10,route:'headphones'};
  const audio=new UndertoneAudio();
  try{
    await audio.play(settings);
    for(const [id,score] of Object.entries(UT_SCORES).filter(([,score])=>score.parts)){
      audio.apply({...settings,score:id});
      const bars=Math.ceil((audio.ctx.currentTime+120-audio.scoreEpoch)/score.seconds);
      const events=score.parts.reduce((sum,part)=>sum+part.events.length,0);
      assert.equal(audio.voices.length,bars*events,id);
      for(const voice of audio.voices){
        assert(voice.oscs.every(osc=>Number.isFinite(osc.frequency.value)&&osc.frequency.value>20));
        assert.equal(voice.env.gain.value,0,`${id} envelope must finish at zero`);
      }
    }
  }finally{await audio.destroy();global.window=previousWindow;}
});
