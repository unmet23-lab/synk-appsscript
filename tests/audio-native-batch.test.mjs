import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {energyEnvelope,analyzePcm} from '../tools/비트그리드.mjs';
import sound from '../tools/감각층소리합성.js';
function compare(fn,project=x=>x) {
  const old=process.env.SYNK_CORTEX_NATIVE;
  try{
    process.env.SYNK_CORTEX_NATIVE='off';
    const expected=project(fn());
    process.env.SYNK_CORTEX_NATIVE='require';
    assert.deepEqual(project(fn()),expected);
  }finally{
    if(old===undefined)delete process.env.SYNK_CORTEX_NATIVE;else process.env.SYNK_CORTEX_NATIVE=old;
  }
}

test('PCM extrema, tails, chunk boundaries, peaks and synthesis match exactly',()=>{
  const pcm=Int16Array.from({length:1049137},(_,i)=>i%31<19?-32768:(i*17)%32768);
  for(const hop of [1,7,8,317,320,8192])compare(()=>energyEnvelope(pcm,hop,1));
  compare(()=>analyzePcm(pcm));
  for(const x of [new Float64Array(4033),Float64Array.from([1,0.1,-1.2,0,0.0001]),Float64Array.from([NaN,3]),
    ...[[1,-4,2],[1,2,-4],[1,NaN,2],[1,2,NaN]].map(a=>Float64Array.from(a))])
    compare(()=>sound.normalize(x.slice(),0.42));
  compare(()=>Array.from({length:40},(_,i)=>sound.makeBoing(sound.mulberry32(325+i))));
});

test('failed Wasm loads back off only in auto mode',t=>{
  const require=createRequire(import.meta.url);
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synk-audio-test-'));
  const old=process.env.SYNK_CORTEX_NATIVE;
  t.after(()=>{
    if(old===undefined)delete process.env.SYNK_CORTEX_NATIVE;else process.env.SYNK_CORTEX_NATIVE=old;
    fs.rmSync(dir,{recursive:true,force:true});
  });
  const dest=path.join(dir,'audio.cjs');
  fs.copyFileSync(new URL('../tools/media-gate-rs/audio.cjs',import.meta.url),dest);
  let clock=100;
  t.mock.method(performance,'now',()=>clock);
  const audio=require(dest);
  const pcm=new Int16Array(64000);
  process.env.SYNK_CORTEX_NATIVE='auto';
  assert.equal(audio.energy(pcm,320),null);
  process.env.SYNK_CORTEX_NATIVE='require';
  assert.throws(()=>audio.energy(pcm,320),{code:'ENOENT'});
  fs.copyFileSync(new URL('../tools/media-gate-rs/audio.wasm',import.meta.url),path.join(dir,'audio.wasm'));
  process.env.SYNK_CORTEX_NATIVE='auto';
  clock+=29999;
  assert.equal(audio.energy(pcm,320),null);
  clock++;
  assert.deepEqual(audio.energy(pcm,320),new Float64Array(200));
  process.env.SYNK_CORTEX_NATIVE='require';
  assert.deepEqual(audio.energy(pcm,320),new Float64Array(200));
  process.env.SYNK_CORTEX_NATIVE='auto';
  assert.deepEqual(audio.energy(pcm,320),new Float64Array(200));
});
