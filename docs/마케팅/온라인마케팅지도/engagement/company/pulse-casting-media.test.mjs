import test from 'node:test';
import assert from 'node:assert/strict';
import { 큰견줌 } from '../../../../../tests/lib/큰견줌.cjs';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createCompanyApp} from './server.mjs';

const here=dirname(fileURLToPath(import.meta.url));
// M03 유호 대표 사진 정본(10-13 승인본, 12-09 옛 스톡모델 삭제에서도 그대로 남긴다)의 sha256. 회사 서버 판처럼 상위 정본 폴더가 없는 곳에서는 이 값으로만 잰다.
const M03_SHA256='e9f8ee81f5b812e73b172b63c49fb176cc82d9d69b70c2e6a862efd5937c9a2c';
const M03_MASTER=resolve(here,'../../../PULSE_AI모델_캐스팅_20260930/site/img/M03/hero-s.webp');
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
async function fixture(t){
  const directory=await mkdtemp(join(tmpdir(),'synk-pulse-casting-media-'));
  const app=createCompanyApp({dataDir:join(directory,'company'),messengerDataDir:join(directory,'messenger'),clientIntakeDir:join(directory,'inbox'),host:'127.0.0.1',port:0,allowTestHost:true,schedule:false,backgroundJobsEnabled:false,workNotificationsEnabled:false,webPushEnabled:false,synkIdentityConfig:null,synkCustomerIdentityConfig:null,teachingConfig:null});
  t.after(async()=>{await app.stop();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));assert.match(directory,/synk-pulse-casting-media-/);await rm(directory,{recursive:true,force:true});});
  const address=await app.start();return 'http://127.0.0.1:'+address.port;
}

// 11-03 견본 목소리를 뺐다(유호님 「둘 다 전부 빼기」): 열세 모델의 목소리 39개는 공개 목록에서 빠져 404다. 회사 서버 판 원천에는 옛 자리에 남지만
// (판 도구가 부모 원천의 파일을 지우지 않는다) 내주지 않는다. 저장소의 원본은 archive/casting-voice-20261103/에 있다.
const WITHDRAWN_VOICES=['F01','F02','F03','F04','M01','M02','M03','F05','M04','F06','F07','M05','M06'].flatMap(model=>['1','2','3'].map(take=>'voice/'+model+'-'+take+'.mp3'));

// 12-09 옛 스톡모델 12명(F04 포함)을 지웠다: 남은 M03 · 현역 F12 대표 사진이 같은 길로 나가고, 지운 F04 사진은 404다.
test('approved M03 and F12 portraits serve exact source bytes and media type with anonymous GET and HEAD, the removed F04 portrait answers 404',async t=>{
  const base=await fixture(t),files=[['m03.webp','image/webp'],['f12.webp','image/webp']];
  for(const method of ['GET','HEAD'])assert.equal((await fetch(base+'/pulse-app/assets/casting/f04.webp',{method})).status,404,'removed f04 '+method);
  for(const [file,type]of files){
    const bytes=await readFile(join(here,'public/pulse-app/assets/casting',file));assert.ok(bytes.length>0);
    const url=base+'/pulse-app/assets/casting/'+file,response=await fetch(url);
    assert.equal(response.status,200,file);assert.equal(response.headers.get('content-type'),type,file);assert.equal(response.headers.get('content-length'),String(bytes.length));assert.equal(response.headers.get('set-cookie'),null);
    const served=Buffer.from(await response.arrayBuffer());큰견줌(served,bytes,file);
    if(file==='m03.webp'){
      assert.equal(sha256(served),M03_SHA256,'M03 유호 대표 사진은 승인된 정본 그대로다');
      if(existsSync(M03_MASTER))assert.deepEqual(served,await readFile(M03_MASTER),'M03 유호 대표 사진은 상위 정본 파일과 같은 바이트다');
    }
    const head=await fetch(url,{method:'HEAD'});assert.equal(head.status,200,file);assert.equal(head.headers.get('content-type'),type);assert.equal(head.headers.get('content-length'),String(bytes.length));assert.equal((await head.arrayBuffer()).byteLength,0);
    const unchanged=await fetch(url,{headers:{'If-None-Match':response.headers.get('etag')}});assert.equal(unchanged.status,304,file);assert.equal((await unchanged.arrayBuffer()).byteLength,0);
  }
});

test('the 39 voice samples withdrawn on 11-03 answer 404 to anonymous GET and HEAD',async t=>{
  const base=await fixture(t);assert.equal(WITHDRAWN_VOICES.length,39);
  for(const file of WITHDRAWN_VOICES){
    const url=base+'/pulse-app/assets/casting/'+file,response=await fetch(url);
    assert.equal(response.status,404,file);assert.notEqual(response.headers.get('content-type'),'audio/mpeg',file);assert.equal((await response.arrayBuffer()).byteLength<2048,true,file);
    const head=await fetch(url,{method:'HEAD'});assert.equal(head.status,404,file);assert.notEqual(head.headers.get('content-type'),'audio/mpeg',file);
  }
});

test('casting public media routes expose only approved samples and leave protected projects inaccessible anonymously',async t=>{
  const base=await fixture(t);
  for(const path of ['/pulse-app/assets/casting/voice/F01-4.mp3','/pulse-app/assets/casting/voice/F99-1.mp3','/pulse-app/assets/casting/raw/F04.png','/pulse-app/assets/casting/voice/sources.json','/pulse-app/assets/casting/voice/%2e%2e%2f%2e%2e%2fserver.mjs']){
    const response=await fetch(base+path);assert.equal(response.status,404,path);assert.doesNotMatch(await response.text(),/createCompanyApp|access_token|refresh_token/);
  }
  for(const path of ['/pulse/api/project','/pulse/api/studio','/api/client-projects'])assert.equal((await fetch(base+path)).status,401,path);
});
