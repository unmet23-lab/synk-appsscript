import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {readFile,realpath,rm} from 'node:fs/promises';
import {basename,dirname,join} from 'node:path';
import {tmpdir} from 'node:os';
import {request as httpRequest} from 'node:http';
import {createHash} from 'node:crypto';
import {runInNewContext} from 'node:vm';
import {createProductionFixture} from './pulse-production-fixture.mjs';

// 10-22 모델은 사진만 · 완성 광고는 따로(유호님): 공개 목록은 모델마다 사진 넉 장과 완성 광고 모듈을 내고,
// 거둔 것(하린 영상 넷 · 10-12 기획 모음 쪽과 그 그림 · 전신 기준 사진 · 기획 모듈)은 파일이 저장소에 남아도 내지 않는다.
// 12-09(유호님 「옛 스톡모델은 싹다 지워」): 옛 스톡모델 12명은 사진 · 전신 기준 사진 · 참고 영상까지 지웠고, 그 가운데 M03 유호만 남았다.
// 아이돌 · 솔로(퇴역 포함) 열여섯 명도 같은 사진 넉 장과 머리 2 · 3을 낸다(거둔 전신 기준 사진은 M03에게만 남았다).
const IDS=['m03'],LATER=['f08','f09','f10','f11','m07','m08','m09','m10','f12','f13','f14','f15','m11','m12','m13','m14'],SHOTS=['fullbody','look-1','look-2','context','hair-2','hair-3'];
const DELETED=['m01','f01','f02','f03','m02','f04','f05','m04','f06','f07','m05','m06'];
// 11-10 옷 · 머리 고르기: 머리 2 · 3도 같은 규칙으로 공개한다.
const PHOTOS=[...IDS,...LATER].flatMap(id=>SHOTS.map(shot=>`assets/casting/photos/${id}-${shot}.webp`));
const WITHDRAWN=[
  'production-library/','production-library/index.html','production-library/library.js','production-library/library.css','production-catalog.mjs',
  ...IDS.map(id=>`assets/casting/fullbody/${id}-fullbody-v1.webp`),
];
// 12-09 지운 옛 스톡모델 12명의 대표 · 사진 · 전신 기준 사진 · 장면 사진, 하린(F02) 참고 영상과 기획 모음 그림은 저장소에도 없고 내지도 않는다.
// 12-10 태준(M02) 런웨이 비교 보드 두 장(옛 모델 전신 컷)도 지웠다.
const GONE=[
  ...DELETED.flatMap(id=>[`assets/casting/${id}.webp`,`assets/casting/fullbody/${id}-fullbody-v1.webp`,`assets/request/model-scene-${id}.webp`,`assets/request/model-scene-${id}-l.webp`,...SHOTS.map(shot=>`assets/casting/photos/${id}-${shot}.webp`)]),
  // 옷 · 머리 사진(머리 1 — SHOTS 밖의 이름)도 지운 모델 것은 남지 않는다.
  'assets/casting/photos/f04-hair-1.webp',
  ...['01-harin-coffee-v2.webp','01-harin-coffee-v3.webp','02-yuna-perfume.webp','03-taejun-tailoring.webp','04-runway-comparison-v2.webp','04-runway-comparison-proportion-v1.webp'].map(name=>'assets/production/'+name),
  ...['F02-ad-motion-5s-v1.mp4','F02-runway-motion-5s-v1.mp4','F02-ad-iced-coffee-20s-v1.mp4','F02-ad-iced-coffee-20s-v1-poster.webp'].map(name=>'assets/casting/video/'+name),
];
const appFile=path=>new URL('./public/pulse-app/'+(path.endsWith('/')?path+'index.html':path),import.meta.url);
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
// 승인된 M03 유호 대표 사진의 SHA-256(pulse-casting-media.test.mjs M03_SHA256과 같은 값, GA8).
const M03_SHA256='e9f8ee81f5b812e73b172b63c49fb176cc82d9d69b70c2e6a862efd5937c9a2c';
// 릴리스 후보 컨테이너(CANDIDATE_ROOT)에서 지운 파일이 남아 있으면, 부모 판(PARENT_ROOT)의 같은 경로에 바이트가 똑같은 파일이 있을 때만 물려받은 것으로 본다(GA7).
const PARENT_APP='docs/마케팅/온라인마케팅지도/engagement/company/public/pulse-app/';
async function assertGone(path){
  if(!existsSync(appFile(path)))return;
  assert.ok(process.env.CANDIDATE_ROOT,path+' was deleted with the twelve stock models');
  assert.ok(process.env.PARENT_ROOT,path+' remains in a release candidate without a parent root to inherit it from');
  const parent=join(process.env.PARENT_ROOT,PARENT_APP,path);
  assert.ok(existsSync(parent),path+' remains in the release candidate but the parent release never had it');
  assert.equal(sha(await readFile(appFile(path))),sha(await readFile(parent)),path+' remains in the release candidate with bytes that differ from the parent release');
}
let fixture;
before(async()=>{fixture=await createProductionFixture({seed:false});});
after(async()=>{
  if(!fixture)return;
  await fixture.stop();
  const directory=await realpath(fixture.directory),parent=await realpath(tmpdir());
  assert.equal(dirname(directory).toLowerCase(),parent.toLowerCase());
  assert.ok(basename(directory).startsWith('synk-pulse-production-'));
  await rm(directory,{recursive:true,force:true});
});
function rawGet(path,headers={}){
  const base=new URL(fixture.base);
  return new Promise((resolve,reject)=>{
    const request=httpRequest({hostname:base.hostname,port:base.port,path,method:'GET',headers},response=>{
      const chunks=[];response.on('data',chunk=>chunks.push(chunk));response.on('end',()=>resolve({status:response.statusCode,headers:response.headers,bytes:Buffer.concat(chunks)}));
    });
    request.on('error',reject);request.end();
  });
}

test('HTTP anonymous casting photos and the films module return exact MIME, nosniff, revalidation and source bytes',async()=>{
  assert.equal(PHOTOS.length,102);
  // 아이돌 · 솔로 열여섯 명의 대표 사진도 공개 목록이 카탈로그에서 읽어 낸다. 11-03 목소리는 뺐다 — 목소리 mp3는 아무에게도 공개 목록에 없다.
  const later=LATER.map(id=>[`assets/casting/${id}.webp`,'image/webp']);
  assert.equal(later.length,16);
  // 지운 옛 스톡모델 12명의 목소리 주소도 모두 404다(GA9).
  for(const id of [...IDS,...LATER,...DELETED])for(const n of [1,2,3]){const response=await fetch(fixture.base+`/pulse-app/assets/casting/voice/${id.toUpperCase()}-${n}.mp3`);await response.arrayBuffer();assert.equal(response.status,404,`${id}-${n} voice`);}
  // M03 유호 대표 사진은 이름을 적어 따로 재고, 승인된 바이트(M03_SHA256)인지도 본다(GA8).
  for(const [path,mime]of [...PHOTOS.map(path=>[path,'image/webp']),...later,['assets/casting/m03.webp','image/webp'],['films-view.mjs','text/javascript; charset=utf-8']]){
    const response=await fetch(fixture.base+'/pulse-app/'+path),bytes=Buffer.from(await response.arrayBuffer());
    assert.equal(response.status,200,path);
    assert.equal(response.headers.get('content-type'),mime,path);
    assert.equal(response.headers.get('x-content-type-options'),'nosniff',path);
    assert.ok(['no-store','public, max-age=0, must-revalidate'].includes(response.headers.get('cache-control')),path+' public asset must be fetched or revalidated');
    assert.equal(sha(bytes),sha(await readFile(appFile(path))),path+' bytes');
    if(mime==='image/webp'){assert.equal(bytes.subarray(0,4).toString(),'RIFF',path);assert.equal(bytes.subarray(8,12).toString(),'WEBP',path);}
    if(path==='assets/casting/m03.webp')assert.equal(sha(bytes),M03_SHA256,'the served M03 portrait is the approved one');
  }
});

// 2026-11-26 남긴 세 편: 포스터(git 추적)와 본편(mp4, git 밖)만 낸다 — 발췌가 없다. 내린 작품은 파일이 남아 있어도 내지 않는다(아래 시험).
test('HTTP the finished films in the films folder serve their posters and full films with exact MIME, bytes and byte ranges, and nothing else',async t=>{
  for(const name of ['dodam-heavy','seoullo-bridge','opalin-seethrough'])for(const [file,mime]of [[name+'-poster-v1.webp','image/webp'],[name+'-v1.mp4','video/mp4']]){
    const path='assets/films/'+file;
    if(mime==='video/mp4'&&process.env.CI&&!existsSync(appFile(path))){t.diagnostic('CI 체크아웃에는 없다 — public/pulse-app/'+path+' (git 밖 출시 영상)');continue;}
    const response=await fetch(fixture.base+'/pulse-app/'+path),bytes=Buffer.from(await response.arrayBuffer());
    assert.equal(response.status,200,path);
    assert.equal(response.headers.get('content-type'),mime,path);
    assert.equal(response.headers.get('x-content-type-options'),'nosniff',path);
    assert.equal(sha(bytes),sha(await readFile(appFile(path))),path+' bytes');
    if(mime==='image/webp'){assert.equal(bytes.subarray(0,4).toString(),'RIFF',path);assert.equal(bytes.subarray(8,12).toString(),'WEBP',path);continue;}
    assert.equal(bytes.subarray(4,8).toString(),'ftyp',path);
    const part=await rawGet('/pulse-app/'+path,{Range:'bytes=0-7'});
    assert.equal(part.status,206,path);
    assert.equal(part.headers['content-range'],`bytes 0-7/${bytes.length}`,path);
    assert.deepEqual(part.bytes,bytes.subarray(0,8),path);
  }
  for(const path of ['/pulse-app/assets/films/dodam-heavy-v2.mp4','/pulse-app/assets/films/dodam-heavy.mp4','/pulse-app/assets/films/dodam-heavy-excerpt-v1.mp4','/pulse-app/assets/films/dodam-heavy-poster-v1.png','/pulse-app/assets/films/','/pulse-app/assets/films/../casting/video/F02-ad-iced-coffee-20s-v1.mp4','/pulse-app/assets/films/%2e%2e%2fcasting%2fvideo%2fF02-ad-iced-coffee-20s-v1.mp4'])assert.equal((await rawGet(path)).status,404,path);
});

// 2026-11-26 작품을 내렸다: 남긴 세 편 밖의 포스터 · 본편 · 의뢰서 예시 영상은 파일이 남아 있어도 내지 않고, 목록(films-view)과 공개 목록(server)이 같은 편을 가리킨다.
const DOWN=[
  ...['omitok-court','modu-course','somchae-room','cheombeong-dang','neujimak-sniper','himkkeot-sale','castingbook-intro','omitok-pour','yurigyeol-holiday','maejin-imbak','hwaseong-cf-light','hwaseong-short-first','hwaseong-cm-song'].flatMap(name=>['assets/films/'+name+'-poster-v1.webp','assets/films/'+name+'-v1.mp4']),
  ...['poster-v1.webp','excerpt-20s-v1.mp4','full-v1.mp4'].map(name=>'assets/casting/video/M03-mv-happy-gangster-'+name),
  ...['film-gift.mp4','film-maejin.mp4','film-maejin-laugh.mp4','w-maejin.webp','w-maejin-laugh.webp','w-gift.webp','w-gift-snow.webp','w-gift-sphere.webp','file-gift-set.webp','file-gift-ampoule.webp','file-gift-jar.webp','still-shards.webp','still-lid.webp','sheet-gift-01.webp','sheet-gift-12.webp'].map(name=>'assets/request/'+name),
  // 12-16 「EP.01」이 대신한 두 데뷔 필름(NOCTIN · RIVET)의 포스터 · 본편 · 첫 화면 장면과 NOCTIN 스틸. 옛 첫 화면이 열려 있는 동안만 두던 줄을 12-19에 지웠다.
  ...['noctin-debut','rivet-debut'].flatMap(name=>['assets/films/'+name+'-poster-v1.webp','assets/films/'+name+'-v1.mp4','assets/request/film-'+name+'.webp','assets/request/film-'+name+'.mp4']),'assets/request/still-noctin.webp',
];
test('HTTP the works taken down on 2026-11-26 are not served although the files stay, and the list shows exactly what the server gives',async()=>{
  for(const path of DOWN){
    if(!path.endsWith('.mp4')||!process.env.CI)assert.ok(existsSync(appFile(path)),path+' stays in the repository');
    const response=await rawGet('/pulse-app/'+path,path.endsWith('.mp4')?{Range:'bytes=0-1'}:{});
    assert.equal(response.status,404,path);assert.equal(response.headers['accept-ranges'],undefined,path);
  }
  const {FINISHED_FILMS}=await import('./public/pulse-app/films-view.mjs'),{KINDS,WIN}=await import('./public/pulse-app/request-data.mjs');
  for(const path of [...FINISHED_FILMS.flatMap(film=>[film.poster,film.full.src]),...KINDS.map(kind=>kind.shot),...WIN.flatMap(item=>[item.poster,item.film]),'./assets/request/film-dodam.mp4','./assets/request/w-dodam.webp'].filter(Boolean)){
    // 내린 작품과의 비교는 파일을 읽지 않는다 — CI에 없는 영상도 이름은 견준다.
    assert.ok(!DOWN.includes(path.slice(2)),path);
    if(path.endsWith('.mp4')&&process.env.CI)continue;
    const response=await rawGet('/pulse-app/'+path.slice(2),path.endsWith('.mp4')?{Range:'bytes=0-1'}:{});
    assert.equal(response.status,path.endsWith('.mp4')?206:200,path);
  }
  // 화면 모듈이 내린 작품의 그림 · 영상 주소와 이름을 부르지 않는다(예시 프로젝트 · 옛 체험까지).
  for(const name of ['films-view.mjs','film-home.mjs','request-data.mjs','request-flow.mjs','film-views.mjs','room-view.mjs','hall.mjs','views.mjs','demo.mjs','demo-film.mjs']){
    const source=(await readFile(appFile(name),'utf8'));
    assert.doesNotMatch(source,/霜|홀리데이|서리꽃|(?:sheet|file|w|film)-gift/,name);
    for(const path of DOWN)assert.ok(!source.includes(path.split('/').at(-1)),name+' → '+path);
  }
});

test('HTTP withdrawn reference films, the plan library, its boards, full-body references and plan module are not served although the files stay',async()=>{
  for(const path of WITHDRAWN){
    // 출시 영상(*.mp4)은 .gitignore라 CI 체크아웃에는 없다 — 파일이 남아 있음은 있는 곳에서만 잰다.
    if(!path.endsWith('.mp4')||!process.env.CI)assert.ok(existsSync(appFile(path)),path+' stays in the repository');
    const response=await rawGet('/pulse-app/'+path,path.endsWith('.mp4')?{Range:'bytes=0-1'}:{});
    assert.equal(response.status,404,path);
    assert.equal(response.headers['accept-ranges'],undefined,path);
    assert.doesNotMatch(response.bytes.toString(),/일곱 모델|아이스커피|"projects"\s*:/,path);
  }
  for(const path of GONE){
    // 저장소에서는 파일이 없어야 한다. 릴리스 합성 이미지(CANDIDATE_ROOT, compose.cjs)는 부모 판 파일을 지우지 않고 남겨 두므로,
    // 남아 있으면 부모 판(PARENT_ROOT)에 바이트가 똑같은 파일이 있을 때만 받아들인다 — 새로 섞여 든 파일이나 다른 바이트는 실패다(GA7).
    await assertGone(path);
    const response=await rawGet('/pulse-app/'+path,path.endsWith('.mp4')?{Range:'bytes=0-1'}:{});
    assert.equal(response.status,404,path);assert.equal(response.headers['accept-ranges'],undefined,path);
  }
  for(const path of ['/pulse-app/assets/casting/photos/m03-look-3.webp','/pulse-app/assets/casting/photos/M03-look-1.webp','/pulse-app/assets/casting/photos/m03-look-1.png','/pulse-app/assets/casting/photos/../../private','/pulse-app/assets/casting/photos/%2e%2e%2f%2e%2e%2fprivate','/pulse-app/assets/casting/photos/m99-fullbody.webp'])assert.equal((await rawGet(path)).status,404,path);
});

test('service worker precaches the films module, not the withdrawn plan module or photos, and never caches APIs, invitations or uploaded media',async()=>{
  const response=await fetch(fixture.base+'/pulse-app/sw.js');
  assert.equal(response.status,200);
  const source=await response.text(),handlers=new Map(),installs=[],puts=[];
  const ok={ok:true,type:'basic',clone(){return this;}};
  const cache={async addAll(paths){installs.push(...paths);},async put(request){puts.push(new URL(request.url).pathname);}};
  const environment={URL,Promise,Set,caches:{async open(){return cache;},async keys(){return[];},async delete(){return true;},async match(){return ok;}},fetch:async()=>ok,self:{location:{origin:fixture.base},clients:{async claim(){}},addEventListener(name,handler){handlers.set(name,handler);}}};
  runInNewContext(source,environment,{filename:'served-pulse-sw.js'});
  let install;
  handlers.get('install')({waitUntil(value){install=value;}});
  await install;
  assert.ok(installs.includes('/pulse-app/films-view.mjs'));
  assert.equal(installs.some(path=>/production-catalog|production-library|assets\/casting\/(?:photos|video|fullbody)\//.test(path)),false);
  assert.ok(installs.every(path=>path.startsWith('/pulse-app/')&&!/[?#]/.test(path)));
  assert.equal(installs.some(path=>/\/api\/|invite|\/media\/|assets\/casting\/voice\//.test(path)),false);
  for(const path of installs){const served=await rawGet(path);assert.equal(served.status,200,path+' every precached file is served');}
  async function visit(path,method='GET'){
    const writes=puts.length,waits=[];let handled=false,result;
    handlers.get('fetch')({request:{url:new URL(path,fixture.base).href,method},respondWith(value){handled=true;result=value;},waitUntil(value){waits.push(value);}});
    if(handled)await result;await Promise.all(waits);
    return {handled,newWrites:puts.length-writes};
  }
  assert.deepEqual(await visit('/pulse-app/films-view.mjs'),{handled:true,newWrites:1});
  for(const [path,method]of [
    ['/pulse/api/project','GET'],['/pulse/api/open','POST'],['/api/client-projects','GET'],
    ['/pulse/api/media/synthetic','GET'],['/api/client-projects/synthetic/media','GET'],
    ['/pulse-app/?invite=synthetic-private-value','GET'],['/pulse-app/?mode=staff','GET'],
    ['/pulse-app/films-view.mjs?invite=synthetic-private-value','GET'],
    ['/pulse-app/films-view.mjs','POST'],['https://external.example.test/pulse-app/films-view.mjs','GET'],
    ['/pulse-app/production-catalog.mjs','GET'],['/pulse-app/assets/casting/photos/f02-look-1.webp','GET'],
  ])assert.deepEqual(await visit(path,method),{handled:false,newWrites:0},method+' '+path);
  assert.deepEqual(await visit('/pulse-app/#invite=synthetic-private-value'),{handled:true,newWrites:0},'fragment navigation may fetch the public shell but cannot cache an invitation response');
  assert.deepEqual(puts,['/pulse-app/films-view.mjs']);
});
