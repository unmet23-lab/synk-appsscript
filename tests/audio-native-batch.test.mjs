import test from 'node:test';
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
  for(const x of [new Float64Array(4033),Float64Array.from([1,0.1,-1.2,0,0.0001]),Float64Array.from([NaN,3])])
    compare(()=>sound.normalize(x.slice(),0.42));
  compare(()=>Array.from({length:40},(_,i)=>sound.makeBoing(sound.mulberry32(325+i))));
});
