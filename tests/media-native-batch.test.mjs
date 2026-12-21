import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {frames,baselineCaptions,png} from '../tools/bench-media-native.mjs';
import {그림잇기,png풀기} from '../tools/lib/검수캡처.mjs';
import batch from '../tools/media-gate-rs/batch.cjs';
import install from '../tools/media-gate-rs/install.cjs';
// 이 파일에서만 CI가 빌드한 실행 파일을 쓴다. 경로가 지정됐다면 설치판으로 대체하지 않는다.
if (process.env.SYNK_MEDIA_GATE_TEST_EXE) {
  assert.ok(existsSync(process.env.SYNK_MEDIA_GATE_TEST_EXE), 'CI 미디어 실행 파일이 없다');
  process.env.SYNK_MEDIA_GATE_BIN = process.env.SYNK_MEDIA_GATE_TEST_EXE;
}
const native={skip:!existsSync(process.env.SYNK_MEDIA_GATE_BIN||install.defaultInstallPath())};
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

test('caption regions include boundary pixels, all references and neighboring frames',native,()=>{
  for(const n of [1,2,9]) {
    const input=frames(n,2);
    for(let i=0;i<n;i++) {
      const start=i*540*960;
      input[0].fill(0,start+540*950,start+540*960);
      input[2].fill(100+i%2*16,start+540*950,start+540*960);
    }
    const expected=baselineCaptions(input,n);
    assert.ok(expected[0].some(b=>b.y1===1920));
    compare(()=>process.env.SYNK_CORTEX_NATIVE==='off'?expected:batch.captions(input,n));
  }
});

test('PNG RGB/RGBA and five row filters preserve decoded pixels',native,()=>{
  for (const channels of [3,4]) {
    const parts=Array.from({length:5},(_,i)=>png(57,20+i,channels,i));
    compare(()=>그림잇기(parts),png풀기);
  }
  compare(()=>그림잇기(Array(65).fill(png(4,3))),png풀기);
  compare(()=>{assert.throws(()=>그림잇기([png(3,2),png(4,3)]));});
});

test('PNG output has pixel data, valid checksums and a final IEND',()=>{
  const data=png(20,20);
  assert.equal(batch.hasPngData(data),true);
  assert.equal(batch.hasPngData(Buffer.concat([data.subarray(0,33),data.subarray(-12)])),false);
  assert.equal(batch.hasPngData(data.subarray(0,-1)),false);
  data[43]^=1;
  assert.equal(batch.hasPngData(data),false);
});

test('auto mode uses the native path at both thresholds and tracks changes in the subject',native,t=>{
  const old=process.env.SYNK_CORTEX_NATIVE;
  t.after(()=>{if(old===undefined)delete process.env.SYNK_CORTEX_NATIVE;else process.env.SYNK_CORTEX_NATIVE=old;});
  process.env.SYNK_CORTEX_NATIVE='auto';
  const input=frames(24), size=540*960;
  input[0].fill(100,4*size,5*size);
  const expected=baselineCaptions(input,24);
  assert.notDeepEqual(expected[5],expected[6]);
  assert.equal(batch.captions(input,23),null);
  assert.deepEqual(batch.captions(input,24),expected);
  // Exercise real Rust groups with varying rows and filters, including the
  // single trailing image that is carried into the next round unchanged.
  for(const n of [65,66,129]) {
    const pieces=Array.from({length:n},(_,i)=>png(500,31+i%3,4,i%5));
    process.env.SYNK_CORTEX_NATIVE='auto';
    const joined=batch.joinPng(pieces);
    assert.ok(joined);
    process.env.SYNK_CORTEX_NATIVE='off';
    assert.deepEqual(png풀기(joined),png풀기(그림잇기(pieces)));
  }
  process.env.SYNK_CORTEX_NATIVE='auto';
  const pair=[png(1000,500),png(1000,500)];
  const corrupt=Buffer.from(pair[0]);
  corrupt[43]^=1; // valid IHDR, corrupted compressed bytes
  assert.equal(batch.joinPng([corrupt,pair[1]]),null);
  process.env.SYNK_CORTEX_NATIVE='require';
  assert.throws(()=>batch.joinPng([corrupt,pair[1]]));
  process.env.SYNK_CORTEX_NATIVE='auto';
  assert.equal(batch.joinPng([png(1000,499),pair[1]]),null);
  const actual=batch.joinPng(pair);
  assert.ok(actual);
  process.env.SYNK_CORTEX_NATIVE='off';
  assert.deepEqual(png풀기(actual),png풀기(그림잇기(pair)));
});

// Opt in on machines with enough memory for both the JS and Rust buffers.
test('caption chunk boundary retains the previous frame',
  {skip:native.skip||process.env.SYNK_LARGE_MEDIA_TEST!=='1'},()=>{
  const n=390,input=frames(n),size=540*960,cut=Math.floor((384<<20)/(2*size));
  input[0].fill(100,(cut-1)*size,cut*size);
  const js=baselineCaptions(input,n);
  assert.notDeepEqual(js[cut],js[cut+1]);
  compare(()=>process.env.SYNK_CORTEX_NATIVE==='off'?js:batch.captions(input,n));
});

test('missing binary falls back in auto mode and fails in require mode',t=>{
  const before={...process.env};
  t.after(()=>{for(const k of ['SYNK_MEDIA_GATE_BIN','SYNK_CORTEX_NATIVE']) {
    if(before[k]==null) delete process.env[k]; else process.env[k]=before[k];
  }});
  process.env.SYNK_MEDIA_GATE_BIN='nonexistent-bin-native-five.exe';
  process.env.SYNK_CORTEX_NATIVE='auto';
  assert.equal(batch.joinPng([new Uint8Array(33),png(8,8)]),null);
  const parts=[png(800,700),png(800,700)];
  assert.equal(batch.joinPng(parts),null);
  assert.equal(png풀기(그림잇기(parts)).높이,1400);
  const input=frames(24);
  assert.equal(batch.captions(input,24),null);
  process.env.SYNK_CORTEX_NATIVE='require';
  assert.throws(()=>batch.captions(input,24));
  assert.throws(()=>batch.joinPng(parts));
});
