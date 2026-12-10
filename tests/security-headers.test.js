'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const { createHash }=require('node:crypto');
const { readFileSync }=require('node:fs');
const { join }=require('node:path');
const read=file=>readFileSync(join(__dirname,'..',file),'utf8');
test('Vercel applies a strict CSP across Undertone and the lab',()=>{
  const rule=JSON.parse(read('vercel.json')).headers.find(candidate=>candidate.headers.some(header=>header.key==='Content-Security-Policy'));
  assert.equal(rule.source,'/(.*)', 'Use Vercel’s documented catch-all, including directory URLs');
  const matcher=new RegExp('^'+rule.source+'$');
  for(const entry of ['/', '/?renderer=canvas', '/index.html', '/labs/energy-orbit/', '/labs/energy-orbit/index.html', '/sw.js', '/audio-worklet.js']){
    const { pathname }=new URL(entry,'https://undertone.example');
    assert.ok(matcher.test(pathname), 'Security headers do not match '+entry);
  }
  const csp=rule.headers.find(header=>header.key==='Content-Security-Policy').value;
  for(const directive of ["default-src 'none'","frame-ancestors 'none'","worker-src 'self'","media-src 'self'"])
    assert.ok(csp.split('; ').includes(directive),directive);
  assert.doesNotMatch(csp,/unsafe-(inline|eval)/);
  for(const file of ['index.html','labs/energy-orbit/index.html']){
    const source=read(file);
    assert.doesNotMatch(source,/\sstyle\s*=/i,file);
    for(const [,script] of source.matchAll(/<script(?:\s[^>]*?)?>([\s\S]*?)<\/script>/gi)){
      if(!script.trim()) continue;
      const hash=createHash('sha256').update(script).digest('base64');
      assert.ok(csp.split('; ').find(value=>value.startsWith('script-src ')).includes("'sha256-"+hash+"'"),file);
    }
  }
});
