// Reproducible local fixtures. No network, real workbooks or audio files.
// node tools/bench-media-native.mjs
import {compare} from './bench-native-compare.mjs';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import zlib from 'node:zlib';
import {그림잇기,png풀기} from './lib/검수캡처.mjs';
const require=createRequire(import.meta.url);
const {차이덩어리}=require('./lib/글자검사.js');
const {captions}=require('./media-gate-rs/batch.cjs');

export function frames(n,refs=1) {
  const size=540*960;
  const streams=Array.from({length:refs+1},()=>Buffer.alloc(n*size,100));
  for(let i=0;i<n;i++) {
    for(let y=610;y<680;y++) for(let x=70;x<460;x++) {
      if(x%23<7||y%13<4) streams[0][i*size+y*540+x]=240;
    }
    streams[0].fill(149,i*size,i*size+60);
    streams[0].fill(148,i*size+3000,i*size+4000);
    streams[1].fill(100+i%2*17,i*size+640*540,i*size+649*540);
    if(refs>1) streams[2].fill(240,i*size+660*540,i*size+670*540);
  }
  return streams;
}
export function baselineCaptions(streams,n) {
  const at=i=>streams.map(s=>s.subarray(i*540*960,(i+1)*540*960));
  return Array.from({length:n},(_,i)=>{
    const [a,...rest]=at(i),[next,...others]=at(i?i-1:Math.min(1,n-1));
    return 차이덩어리(a,rest,{이웃:next,기준이웃:others});
  });
}
export function png(w,h,channels=3,filter=0) {
  const chunk=(name,data)=>{
    const b=Buffer.alloc(data.length+12);
    b.writeUInt32BE(data.length); b.write(name,4); data.copy(b,8);
    b.writeUInt32BE(zlib.crc32(b.subarray(4,-4)),b.length-4);
    return b;
  };
  const head=Buffer.alloc(13);
  head.writeUInt32BE(w);head.writeUInt32BE(h,4);head[8]=8;head[9]=channels===3?2:6;
  const stride=1+w*channels, data=Buffer.alloc(h*stride,250);
  for(let y=0;y<h;y++){
    data[y*stride]=filter;
    if(y%60<14)data.fill(15,y*stride+1,y*stride+Math.floor(stride/2));
  }
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',head),chunk('IDAT',zlib.deflateSync(data)),chunk('IEND',Buffer.alloc(0))]);
}
function main(){
  const input=frames(120);
  compare('captions 120',()=>baselineCaptions(input,120),()=>captions(input,120));
  const parts=[png(780,12000),png(780,6000)];
  compare('PNG 780x18000',()=>그림잇기(parts),()=>그림잇기(parts),png풀기);
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)main();
