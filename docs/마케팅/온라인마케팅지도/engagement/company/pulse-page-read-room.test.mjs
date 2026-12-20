// 초대 손님 상세페이지 읽기(12-18, 설계 docs/마케팅/PULSE_의뢰흐름_20261104/초대손님_상세페이지읽기_설계_20261218.md 2절)를 실제 회사 서버 길로.
// 방 안 의뢰서도 공개 읽기와 같은 차례(번호표, 시작, 적기)와 문턱으로 읽고, 읽은 사진은 방 파일로 붙으며, 보낸 뒤에는 읽지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {createCompanyApp} from './server.mjs';

const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
const goodRead=(name='합성 우드 향수',extra=0)=>({read:{at:'2026-12-18T00:00:00.000Z',url:'https://shop.example.com/p/wood',ok:true,name,short:'니치 향수',brand:'합성 브랜드',price:'89,000원',description:'우드 향',
  feats:['우드 향','6시간 지속'],lines:[{t:'가까이 올수록 따뜻한 향',why:'페이지 문장입니다.'}],color:'#1f2a3b',
  rec:{kind:'beauty',model:'F12',modelWhy:'',scene:'gallery',sceneWhy:'',music:'warm',musicWhy:'',end:'product',endLine:'',action:'buy'},ai:false},
  photos:[{bytes:Buffer.concat([png,Buffer.from([extra])]),mimeType:'image/png'},{bytes:Buffer.concat([png,Buffer.from([extra,1])]),mimeType:'image/png'}],logo:{bytes:png,mimeType:'image/png'}});
const badRead=()=>({read:{at:'2026-12-18T00:00:00.000Z',url:'https://shop.example.com/p/none',ok:false,reason:'http_403',name:'',short:'',brand:'',price:'',description:'',feats:[],lines:[],color:'',rec:{kind:'',model:'',action:'buy'},ai:false},photos:[],logo:null});
const wait=ms=>new Promise(done=>setTimeout(done,ms));
async function until(ready,what){for(const end=Date.now()+5000;!(await ready());await wait(5))if(Date.now()>end)throw new Error(`5초 안에 오지 않았다: ${what}`);}
const ANSWERS={name:'합성 탄산수',kind:'food',channels:['shorts'],package:'s15',audience:'',oneThing:'',action:'buy',screenText:'',avoid:[],win:'',refs:[],models:[],modelChoice:'ask',date:'',dateFree:true,approver:'one',contactName:'김합성',company:'',email:'buyer@pulse-synthetic.test',phone:'',consent:true,rights:true,slots:{}};

async function fixture(t,reader){
  const directory=await mkdtemp(join(tmpdir(),'synk-pulse-page-read-'));
  const options={dataDir:join(directory,'server'),clientIntakeDir:join(directory,'inbox'),host:'127.0.0.1',port:0,origin:'http://127.0.0.1:0',allowTestHost:true,schedule:false,workNotificationsEnabled:false,webPushEnabled:false,synkIdentityConfig:null,synkCustomerIdentityConfig:null,pulseRequestFreeBytes:async()=>100*1024**3,pulseRequestReader:reader};
  const app=createCompanyApp(options),address=await app.start(),base='http://127.0.0.1:'+address.port;
  const boss=app.store.createUser({name:'대표',email:'boss@pulse-synthetic.test',role:'admin'});
  const token=app.store.mint('session',boss.id,{csrfToken:'boss-csrf'},120);
  t.after(async()=>{await app.stop();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));await rm(directory,{recursive:true,force:true});});
  const parse=async response=>{const text=await response.text();let data=null;try{data=JSON.parse(text);}catch{}return {status:response.status,data,text,type:response.headers.get('content-type')||'',cookie:(response.headers.getSetCookie?.()||[]).map(line=>line.split(';')[0]).filter(pair=>!pair.endsWith('='))};};
  const staff=(path,{body}={})=>fetch(base+path,{method:body===undefined?'GET':'POST',headers:{Cookie:'synk_company_session='+token,'X-CSRF-Token':'boss-csrf',Origin:app.origin,...(body!==undefined?{'Content-Type':'application/json'}:{})},body:body===undefined?undefined:JSON.stringify(body)}).then(parse);
  const customer=()=>{const jar=new Map();return async(path,{body,csrf='',origin=app.origin,signal,method:verb}={})=>{const result=await fetch(base+path,{signal,method:verb||(body===undefined?'GET':'POST'),headers:{...(jar.size?{Cookie:[...jar].map(([k,v])=>`${k}=${v}`).join('; ')}:{}),Origin:origin,...(csrf?{'X-Pulse-CSRF':csrf}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},body:body===undefined?undefined:JSON.stringify(body)}).then(parse);for(const pair of result.cookie){const at=pair.indexOf('=');jar.set(pair.slice(0,at),pair.slice(at+1));}return result;};};
  // 서버가 받은 요청마다 그 답. 손님이 끊은 요청도 처리가 끝나면 서버가 답을 닫으니(writableEnded) 적을 것을 다 적은 때를 안다.
  const answers=[];app.server.on('request',(req,res)=>answers.push({path:req.url,res}));
  const handled=path=>until(()=>answers.filter(item=>item.path===path).at(-1)?.res.writableEnded,path+' 처리가 끝남');
  // 직원이 방을 만들고 초대 링크를 내면, 손님이 그 링크로 들어온다.
  const room=async()=>{
    const id=(await staff('/api/client-projects',{body:{title:'합성 PULSE 프로젝트',customerName:'합성 고객',summary:''}})).data.project.id;
    const row=(await staff('/api/client-projects/'+id+'/studio')).data.project;
    const issued=await staff('/api/client-projects/'+id+'/invite',{body:{revision:row.revision}});assert.equal(issued.status,200,issued.text);
    const call=customer(),opened=await call('/pulse/api/open',{body:{invite:issued.data.code}});assert.equal(opened.status,200,opened.text);
    const state=async()=>(await call('/pulse/api/project')).data;
    const read=async(body,{csrf}={})=>call('/pulse/api/studio/request-read',{body,csrf:csrf??(await state()).csrf});
    return {id,call,state,read,stored:()=>app.store.get('clientProjects',id)};
  };
  const files=async()=>{const out=[];const walk=async dir=>{for(const item of await readdir(dir,{withFileTypes:true}).catch(()=>[])){if(item.isDirectory())await walk(join(dir,item.name));else out.push(item.name);}};await walk(options.dataDir);return out;};
  return {app,staff,customer,room,files,handled};
}

test('방 안 읽기: 읽은 사진과 로고가 방 파일로 붙고 읽은 결과가 적히며, 번호표 칸은 어느 보기에도 내려가지 않는다',async t=>{
  const seen=[];const f=await fixture(t,{read:async input=>{seen.push(input);return goodRead();}});
  const r=await f.room();
  const before=await r.state();assert.equal(before.features.requestRead,true,'읽기를 아는 서버는 손님 상태에 알린다');
  // 손님이 먼저 써 둔 답(읽은 결과와 다른 값). 읽은 뒤에도 서버가 그대로 두는지 잰다(구현 검수 CA5).
  const mine={...ANSWERS,name:'손님이 쓴 이름',oneThing:'손님이 쓴 한마디',facts:'손님이 쓴 사실',action:'ask'};
  const wrote=await r.call('/pulse/api/studio',{body:{revision:before.project.revision,action:'request_save',answers:mine},csrf:before.csrf});assert.equal(wrote.status,200,wrote.text);
  const answersBefore=structuredClone(r.stored().studio.request.answers);
  const got=await r.read({url:'shop.example.com/p/wood',locale:'ko'});
  assert.equal(got.status,200,got.text);
  assert.equal(seen.length,1);assert.equal(seen[0].url,'https://shop.example.com/p/wood','주소는 공개 읽기와 같은 법으로 고쳐 읽는다');assert.equal(typeof seen[0].spend,'function','AI 하루 상한을 함께 센다');assert.ok(seen[0].signal instanceof AbortSignal,'손님이 멈추면 읽기 모듈도 멈추게 신호를 넘긴다(구현 검수 CB1)');
  assert.equal(got.data.read.ok,true);assert.equal(got.data.files.length,3);assert.deepEqual(got.data.dropped,[]);
  assert.deepEqual(got.data.files.map(file=>file.slot).sort(),['front','front','logo']);
  assert.ok(got.data.files.every(file=>file.source==='page'&&file.inline===true));
  const request=r.stored().studio.request;
  assert.equal(request.status,'writing');assert.equal(request.files.length,3);
  assert.equal(request.read.images.length,2);assert.ok(request.read.logo);
  assert.equal(request.readSeq,1);assert.equal(request.readId,1);
  assert.equal(answersBefore.oneThing,'손님이 쓴 한마디');
  assert.equal(r.stored().studio.assets.filter(asset=>request.files.some(file=>file.id===asset.id)).length,3,'방 자산으로도 붙는다');
  assert.equal(got.data.project.studio.request.read.name,'합성 우드 향수');
  for(const view of [got.data.project.studio.request,(await r.state()).project.studio.request,(await f.staff('/api/client-projects/'+r.id+'/studio')).data.project.studio.request]){
    assert.equal('readSeq' in view,false);assert.equal('readId' in view,false);
  }
  const media=await r.call('/pulse/api/studio/media/'+got.data.files[0].id);assert.equal(media.status,200);assert.match(media.type,/image\/png/);
  assert.deepEqual(request.answers,answersBefore,'서버는 답을 채우지 않는다(채우기는 화면이 손님이 쓴 값을 보며 한다)');
});

test('다시 읽기: 앞 읽기 사진만 떼고 디스크에서도 지운다. 주소만 넣은 읽기가 실패하면 앞서 읽은 것을 그대로 둔다',async t=>{
  let next=goodRead('첫 읽기',1);const f=await fixture(t,{read:async()=>next});
  const r=await f.room();
  const first=await r.read({url:'https://shop.example.com/p/wood'});assert.equal(first.status,200,first.text);
  const firstDisk=r.stored().studio.assets.filter(asset=>first.data.files.some(file=>file.id===asset.id)).map(asset=>asset.diskName);
  assert.equal(firstDisk.length,3);for(const name of firstDisk)assert.ok((await f.files()).includes(name));
  next=goodRead('둘째 읽기',2);
  const second=await r.read({url:'https://shop.example.com/p/wood2'});assert.equal(second.status,200,second.text);
  assert.deepEqual([...second.data.dropped].sort(),first.data.files.map(file=>file.id).sort(),'앞 읽기 사진 셋을 뗀다');
  const request=r.stored().studio.request;
  assert.equal(request.files.filter(file=>file.source==='page').length,3);
  assert.equal(request.read.name,'둘째 읽기');
  const disk=await f.files();for(const name of firstDisk)assert.equal(disk.includes(name),false,'뗀 사진은 디스크에서도 지운다');
  next=badRead();
  const failed=await r.read({url:'https://shop.example.com/p/none'});assert.equal(failed.status,200,failed.text);
  assert.equal(failed.data.read.ok,false);assert.equal(failed.data.read.reason,'http_403');assert.deepEqual(failed.data.files,[]);assert.deepEqual(failed.data.dropped,[]);
  const kept=r.stored().studio.request;
  assert.equal(kept.read.name,'둘째 읽기','앞서 읽은 결과가 남는다');assert.equal(kept.files.filter(file=>file.source==='page').length,3,'앞서 읽은 사진이 남는다');
});

test('손님이 직접 올린 사진은 다시 읽어도 떼지 않는다',async t=>{
  let next=goodRead('첫 읽기',1);const f=await fixture(t,{read:async()=>next});
  const r=await f.room();
  await r.read({url:'https://shop.example.com/p/wood'});
  // 손님이 자료 장에서 올린 사진 한 장(source 없음)을 저장소에 바로 둔다.
  const row=r.stored(),studio=structuredClone(row.studio),mine={id:'00000000-0000-4000-8000-000000000001',slot:'front',fileName:'mine.png',mimeType:'image/png',byteSize:png.length,inline:true};
  studio.request.files.push(mine);studio.assets.push({id:mine.id,diskName:mine.id+'.png',fileName:'mine.png',mimeType:'image/png',byteSize:png.length,slot:'front',author:'customer',authorId:'customer',authorName:'합성 고객',at:'2026-12-18T00:00:00.000Z'});
  f.app.store.put('clientProjects',row.id,{...row,studio});
  next=goodRead('둘째 읽기',2);
  const second=await r.read({url:'https://shop.example.com/p/wood2'});assert.equal(second.status,200,second.text);
  assert.equal(second.data.dropped.includes(mine.id),false);
  assert.ok(r.stored().studio.request.files.some(file=>file.id===mine.id),'손님 사진은 그대로');
});

test('보낸 의뢰서 · 다른 출처 · 틀린 CSRF · 모르는 칸 · 빈 입력은 읽지 않고 아무것도 바꾸지 않는다',async t=>{
  let calls=0;const f=await fixture(t,{read:async()=>{calls+=1;return goodRead();}});
  const r=await f.room();
  const state=await r.state();
  assert.equal((await r.read({url:'https://shop.example.com/p/wood'},{csrf:'wrong'})).status,403);
  assert.equal((await r.call('/pulse/api/studio/request-read',{body:{url:'https://shop.example.com/p/wood'},csrf:state.csrf,origin:'https://evil.example'})).status,403);
  assert.equal((await r.read({url:'https://shop.example.com/p/wood',extra:1})).status,400);
  assert.equal((await r.read({})).status,400);
  assert.equal(calls,0,'읽기 모듈을 부르지 않는다');
  const quiet=r.stored();assert.equal(quiet.studio?.request,undefined,'400 · 403은 의뢰서 틀도 만들지 않는다(설계 검토 CA4 · A5)');
  const saved=await r.call('/pulse/api/studio',{body:{revision:(await r.state()).project.revision,action:'request_submit',answers:ANSWERS},csrf:(await r.state()).csrf});
  assert.equal(saved.status,200,saved.text);assert.notEqual(r.stored().studio.request.status,'writing');
  const late=await r.read({url:'https://shop.example.com/p/wood'});
  assert.equal(late.status,409,late.text);assert.equal(calls,0,'보낸 뒤에는 읽지 않는다');
  assert.equal(r.stored().studio.request.files.length,0);
});

test('겹친 읽기: 나중에 시작한 읽기만 적고, 먼저 시작해 늦게 끝난 읽기는 409로 물러나며 쓴 사진을 지운다',async t=>{
  const gates=[];const f=await fixture(t,{read:()=>new Promise(done=>gates.push(done))});
  const r=await f.room(),csrf=(await r.state()).csrf;
  const first=r.read({url:'https://shop.example.com/p/one'},{csrf});
  const until=async n=>{for(const end=Date.now()+5000;gates.length<n;await new Promise(done=>setTimeout(done,5)))if(Date.now()>end)throw new Error('읽기가 시작되지 않았다');};
  await until(1);
  const second=r.read({url:'https://shop.example.com/p/two'},{csrf});
  await until(2);
  gates[1](goodRead('나중 읽기',2));
  const late=await second;assert.equal(late.status,200,late.text);
  const before=await f.files();
  gates[0](goodRead('먼저 읽기',1));
  const early=await first;assert.equal(early.status,409,early.text);
  const request=r.stored().studio.request;
  assert.equal(request.read.name,'나중 읽기');assert.equal(request.files.length,3);
  assert.deepEqual((await f.files()).sort(),before.sort(),'물러난 읽기가 쓴 사진은 남기지 않는다');
});

test('읽기 문턱은 공개 읽기와 함께 센다: 한 시간에 스무 번을 넘으면 429',async t=>{
  const f=await fixture(t,{read:async()=>badRead()});
  const r=await f.room(),csrf=(await r.state()).csrf;
  for(let i=0;i<20;i+=1)assert.equal((await r.read({url:'https://shop.example.com/p/'+i},{csrf})).status,200);
  assert.equal((await r.read({url:'https://shop.example.com/p/last'},{csrf})).status,429);
});

const READ_PATH='/pulse/api/studio/request-read';
const put=(f,r,change)=>{const row=r.stored(),studio=structuredClone(row.studio);change(studio,row);f.app.store.put('clientProjects',row.id,{...row,studio});};

test('끊긴 읽기는 적지 않고, 그 사이 쓴 사진을 지운다(설계 검토 CA9 ③)',async t=>{
  const gates=[];const f=await fixture(t,{read:()=>new Promise(done=>gates.push(done))});
  const r=await f.room(),csrf=(await r.state()).csrf,before=(await f.files()).sort(),stop=new AbortController();
  const pending=r.call(READ_PATH,{body:{url:'https://shop.example.com/p/cut'},csrf,signal:stop.signal}).catch(error=>error);
  await until(()=>gates.length===1,'읽기 시작');
  stop.abort();await pending;
  gates[0](goodRead());await f.handled(READ_PATH);
  assert.equal(r.stored().studio.request.read,undefined,'읽은 결과를 적지 않는다');assert.equal(r.stored().studio.request.files.length,0);
  assert.deepEqual((await f.files()).sort(),before,'쓴 사진은 남지 않는다');
});

test('장면 · 되묻기에 쓰인 앞 읽기 사진은 다시 읽어도 남고, 지운 쪽 사진은 「읽어 온 것」에서도 빠진다(설계 검토 CA9 ① · CA7)',async t=>{
  let next=goodRead('첫 읽기',1);const f=await fixture(t,{read:async()=>next});
  const r=await f.room();
  const first=await r.read({url:'https://shop.example.com/p/wood'});assert.equal(first.status,200,first.text);
  const [used,gone]=first.data.files.filter(file=>file.slot!=='logo').map(file=>file.id);
  put(f,r,studio=>{studio.request.asks=[{id:'ask-1',status:'answered',fileId:used,text:'',at:'2026-12-18T00:00:00.000Z'}];});
  const state=await r.state(),removed=await r.call('/pulse/api/studio/request-file/'+encodeURIComponent(gone),{method:'DELETE',csrf:state.csrf});
  assert.equal(removed.status,200,removed.text);
  const shown=(await r.state()).project.studio.request.read;
  assert.equal(shown.images.includes(gone),false,'지운 사진은 읽어 온 사진 줄에 남지 않는다');assert.ok(shown.images.includes(used));
  next=goodRead('둘째 읽기',2);
  const second=await r.read({url:'https://shop.example.com/p/wood2'});assert.equal(second.status,200,second.text);
  assert.equal(second.data.dropped.includes(used),false,'되묻기에 쓰인 사진은 떼지 않는다');
  assert.ok(r.stored().studio.request.files.some(file=>file.id===used));
});

test('저장해도 번호표와 쪽 사진 표시는 남아, 저장 뒤 다시 읽기가 앞 읽기 사진을 뗀다. 사진 주문에도 핵심 세 칸이 남는다(설계 검토 CA11 · CA12)',async t=>{
  let next=goodRead('첫 읽기',1);const f=await fixture(t,{read:async()=>next});
  const r=await f.room();
  const first=await r.read({url:'https://shop.example.com/p/wood'});assert.equal(first.status,200,first.text);
  let state=await r.state();
  const saved=await r.call('/pulse/api/studio',{body:{revision:state.project.revision,action:'request_save',answers:{...ANSWERS,package:'photo',oneThing:'손님이 고친 한마디',facts:'손님이 고친 사실',action:'buy'}},csrf:state.csrf});
  assert.equal(saved.status,200,saved.text);
  const stored=r.stored().studio.request;
  assert.equal(stored.readId,1);assert.ok(stored.files.every(file=>file.source==='page'));
  assert.equal(stored.answers.oneThing,'손님이 고친 한마디');assert.equal(stored.answers.facts,'손님이 고친 사실');assert.equal(stored.answers.action,'buy');
  const answersBefore=structuredClone(stored.answers);
  next=goodRead('둘째 읽기',2);
  const second=await r.read({url:'https://shop.example.com/p/wood2'});assert.equal(second.status,200,second.text);
  assert.deepEqual([...second.data.dropped].sort(),first.data.files.map(file=>file.id).sort());
  assert.deepEqual(r.stored().studio.request.answers,answersBefore,'서버는 답을 덮지 않는다(구현 검수 A5)');
});

test('읽은 사진은 갈래의 사진 칸에 붙는다: 매장은 공간, 앱은 화면, 손님이 정한 종류가 읽은 추천보다 먼저다(설계 검토 CA13)',async t=>{
  let next={...goodRead(),read:{...goodRead().read,rec:{...goodRead().read.rec,kind:'place'}}};const f=await fixture(t,{read:async()=>next});
  const r=await f.room();
  const place=await r.read({url:'https://shop.example.com/p/cafe'});assert.equal(place.status,200,place.text);
  assert.deepEqual(place.data.files.map(file=>file.slot).sort(),['logo','space','space']);
  assert.equal(place.data.read.images.length,2);
  put(f,r,studio=>{studio.request.answers={...studio.request.answers,kind:'app'};});
  const app=await r.read({url:'https://shop.example.com/p/app'});assert.equal(app.status,200,app.text);
  assert.deepEqual(app.data.files.map(file=>file.slot).sort(),['logo','screens','screens']);
});

test('보관된 방은 409, 400 · 429로 끝난 요청은 방 기록을 바꾸지 않는다(설계 검토 CA9 ⑥ ⑦ · CA4)',async t=>{
  let calls=0;const f=await fixture(t,{read:async()=>{calls+=1;return badRead();}});
  const r=await f.room(),csrf=(await r.state()).csrf;
  for(let i=0;i<20;i+=1)assert.equal((await r.read({url:'https://shop.example.com/p/'+i},{csrf})).status,200);
  const before=r.stored();
  assert.equal((await r.read({url:'https://shop.example.com/p/late'},{csrf})).status,429);
  assert.equal((await r.read({url:'not a url'},{csrf})).status,400);
  const after=r.stored();
  assert.equal(after.revision,before.revision);assert.equal(after.studio.request.readSeq,before.studio.request.readSeq,'번호표도 받지 않는다');
  assert.equal(calls,20);
  // 보관된 방: 손님 세션이 먼저 닫히고(초대가 끝났다는 답), 세션을 지나더라도 읽기 차례가 409로 막는다. 어느 쪽이든 읽지 않고 적지 않는다.
  let reads=0;const g=await fixture(t,{read:async()=>{reads+=1;return goodRead();}}),kept=await g.room(),keptCsrf=(await kept.state()).csrf;
  g.app.store.put('clientProjects',kept.id,{...kept.stored(),stage:'archived'});
  const shut=await kept.read({url:'https://shop.example.com/p/wood'},{csrf:keptCsrf});
  assert.equal(shut.status,401,shut.text);assert.equal(reads,0);assert.equal(kept.stored().studio?.request?.read,undefined);
});

test('읽기 문턱은 공개 새 의뢰서와 한 통으로 센다: 방 안에서 스무 번 읽은 주소는 공개 읽기도 429(설계 검토 CA9 ⑤)',async t=>{
  const f=await fixture(t,{read:async()=>badRead()});
  const r=await f.room(),csrf=(await r.state()).csrf;
  for(let i=0;i<20;i+=1)assert.equal((await r.read({url:'https://shop.example.com/p/'+i},{csrf})).status,200);
  const pub=f.customer(),draft=await pub('/pulse/api/request/start',{body:{}});assert.equal(draft.status,201,draft.text);
  const open=await pub('/pulse/api/request/read',{body:{url:'https://shop.example.com/p/public'},csrf:draft.data.draft.csrf});
  assert.equal(open.status,429,open.text);
});

test('읽는 도중 방이 보관되면 적지 않고 그 사이 쓴 사진도 지운다(구현 검수 CA6)',async t=>{
  const gates=[];const f=await fixture(t,{read:()=>new Promise(done=>gates.push(done))});
  const r=await f.room(),csrf=(await r.state()).csrf,before=(await f.files()).sort();
  const pending=r.read({url:'https://shop.example.com/p/wood'},{csrf});
  await until(()=>gates.length===1,'읽기 시작');
  f.app.store.put('clientProjects',r.id,{...r.stored(),stage:'archived'});
  gates[0](goodRead());
  const shut=await pending;assert.equal(shut.status,401,shut.text);
  assert.equal(r.stored().studio.request.read,undefined);assert.equal(r.stored().studio.request.files.length,0);
  assert.deepEqual((await f.files()).sort(),before,'쓴 사진은 남지 않는다');
});

test('장면 그림과 문의 사진에 쓰인 앞 읽기 사진은 다시 읽어도 떼지 않고, 쓰이지 않은 것만 뗀다(구현 검수 CA6)',async t=>{
  let next=goodRead('첫 읽기',1);const f=await fixture(t,{read:async()=>next});
  const r=await f.room();
  const first=await r.read({url:'https://shop.example.com/p/wood'});assert.equal(first.status,200,first.text);
  const [scene,photo]=first.data.files.filter(file=>file.slot!=='logo').map(file=>file.id),logo=first.data.files.find(file=>file.slot==='logo').id;
  put(f,r,studio=>{studio.scenes=[{id:'scene-1',assetId:scene}];});
  const row=r.stored();
  f.app.store.put('clientProjects',row.id,{...row,messages:[...(row.messages||[]),{id:'00000000-0000-4000-8000-0000000000aa',text:'이 사진으로요',visibility:'customer',author:'customer',authorName:'합성 고객',at:'2026-12-18T00:00:00.000Z',resolved:false,photos:[photo]}]});
  next=goodRead('둘째 읽기',2);
  const disk=new Set(await f.files());
  const second=await r.read({url:'https://shop.example.com/p/wood2'});assert.equal(second.status,200,second.text);
  assert.deepEqual(second.data.dropped,[logo],'쓰이지 않은 로고만 뗀다');
  const ids=r.stored().studio.request.files.map(file=>file.id);
  assert.ok(ids.includes(scene),'장면 그림에 쓰인 사진은 남는다');assert.ok(ids.includes(photo),'문의 사진은 남는다');
  // 의뢰서 칸만이 아니라 자산과 디스크 파일, 미디어 주소도 남는다(아스트라 1218 GA11). 디스크에서 사라진 것은 뗀 로고 하나뿐이다.
  const assets=r.stored().studio.assets.map(asset=>asset.id);
  assert.ok(assets.includes(scene)&&assets.includes(photo),'남긴 사진의 자산');assert.equal(assets.includes(logo),false,'뗀 로고는 자산에서도 빠진다');
  const after=new Set(await f.files());assert.equal([...disk].filter(name=>!after.has(name)).length,1,'디스크에서 지운 파일은 뗀 로고 하나');
  for(const id of [scene,photo])assert.equal((await r.call('/pulse/api/studio/media/'+encodeURIComponent(id))).status,200,'남긴 사진은 그대로 열린다');
  assert.equal((await r.call('/pulse/api/studio/media/'+encodeURIComponent(logo))).status,404,'뗀 로고는 열리지 않는다');
});

test('읽어 온 사진 가운데 PNG · JPEG가 아니거나, 비었거나, 바이트가 아니거나, 한도를 넘는 것은 붙이지 않는다(구현 검수 CA6)',async t=>{
  // 정상 후보는 서명이 맞는 JPEG 바이트다(PNG를 JPEG라 부르지 않는다, 아스트라 1218h GB3). 붙은 것이 큰 후보가 아니라 이것인지 크기로 본다.
  // 큰 후보도 JPEG 서명을 갖춘다 — 서명 검사만 남고 용량 검사가 빠져도 이 시험이 잡는다(12-19 검수 GB1).
  const big=Buffer.alloc(100*1024**2+1);Buffer.from([0xff,0xd8,0xff,0xe0,0x00,0x10,0x4a,0x46,0x49,0x46,0x00,0x01]).copy(big);big[big.length-2]=0xff;big[big.length-1]=0xd9;
  const ok=Buffer.concat([Buffer.from([0xff,0xd8,0xff,0xe0,0x00,0x10,0x4a,0x46,0x49,0x46,0x00,0x01]),Buffer.alloc(32,7),Buffer.from([0xff,0xd9])]);
  const f=await fixture(t,{read:async()=>({...goodRead(),photos:[{bytes:png,mimeType:'image/webp'},{bytes:Buffer.alloc(0),mimeType:'image/png'},{bytes:'not bytes',mimeType:'image/png'},{bytes:big,mimeType:'image/jpeg'},{bytes:ok,mimeType:'image/jpeg'}],logo:{bytes:png,mimeType:'image/gif'}})});
  const r=await f.room(),before=new Set(await f.files());
  const got=await r.read({url:'https://shop.example.com/p/wood'});assert.equal(got.status,200,got.text);
  assert.equal(got.data.files.length,1);assert.equal(got.data.files[0].slot,'front');
  assert.equal(r.stored().studio.request.files.find(file=>file.id===got.data.files[0].id).byteSize,ok.length,'붙은 것은 정상 후보의 바이트');
  const added=(await f.files()).filter(name=>!before.has(name));
  assert.equal(added.length,1);assert.match(added[0],/\.jpg$/);
});

test('읽기 모듈이 없는 서버는 읽기를 알리지 않고, 방 안 읽기 길은 없는 주소(404)다(구현 검수 CA6)',async()=>{
  const {createPulseRequests}=await import('./pulse-requests.mjs');
  const requests=createPulseRequests({store:null,clientProjects:null,reader:null});
  assert.equal(requests.canRead(),false);
  let took=0;
  await assert.rejects(requests.readProjectPage(async()=>{took+=1;return {url:'https://shop.example.com/p/wood'};},{}),error=>error.status===404);
  assert.equal(took,0,'입력을 읽기 전에 멈춘다');
});

// 설계 검토(pulse-page-read 1절 라): 화면 시험은 손으로 만든 답을 쓰고 서버 시험은 HTTP를 직접 부른다. 그 사이의 이음매인 화면 백엔드(projectBackend)가
// 진짜 서버 답(쪽 출처, 칸 이름, 읽은 시각, 뗀 사진)을 화면 칸으로 옮기는 길을 한 번 지난다.
test('진짜 서버 답이 화면 백엔드를 지나 읽기, 다시 맞추기, 저장 뒤 지금 상태로 온다(설계 검토 1절 라)',async t=>{
  let n=0;const f=await fixture(t,{read:async()=>{n+=1;const got=goodRead('합성 우드 향수',n);got.read={...got.read,at:`2026-12-18T00:00:0${n}.000Z`};return got;}});
  const r=await f.room(),first=await r.state();
  globalThis.location??=new URL('http://localhost/pulse-app/');
  const {projectBackend}=await import('./public/pulse-app/request-backend.mjs');
  // 화면의 요청(api.mjs)은 상대 주소로 부른다. 이 방 손님의 쿠키와 출처로 실제 서버에 잇는다.
  const real=globalThis.fetch;
  globalThis.fetch=async(path,init={})=>{
    if(typeof path!=='string'||!path.startsWith('/'))return real(path,init);
    if(init.signal?.aborted)throw Object.assign(new Error('aborted'),{name:'AbortError'});
    const got=await r.call(path,{body:init.body===undefined?undefined:JSON.parse(init.body),csrf:init.headers?.['X-Pulse-CSRF']||'',signal:init.signal,method:init.method});
    return new Response(got.text,{status:got.status,headers:{'content-type':got.type||'application/json'}});
  };
  t.after(()=>{globalThis.fetch=real;});
  const s={project:first.project,csrf:first.csrf,features:first.features},accept=result=>{if(result?.project)s.project=result.project;if(result?.csrf)s.csrf=result.csrf;if(result?.features)s.features=result.features;};
  const backend=projectBackend({project:()=>s.project,csrf:()=>s.csrf,accept,features:()=>s.features});
  assert.equal(backend.canRead(),true);assert.equal(backend.firstSend,true,'쓰는 중인 의뢰서는 빈 행동을 갈래 기본값으로 보낸다');
  const got=await backend.read({url:'shop.example.com/p/wood'},{signal:new AbortController().signal});
  assert.equal(got.read.ok,true);assert.equal(got.read.at,'2026-12-18T00:00:01.000Z');assert.deepEqual(got.dropped,[]);
  assert.deepEqual(got.files.map(file=>file.slot).sort(),['front','front','logo']);
  assert.ok(got.files.every(file=>file.source==='page'&&file.preview==='/pulse/api/studio/media/'+encodeURIComponent(file.id)),'칸 사진은 쪽 출처와 미리 보기 주소를 갖는다');
  // 응답을 잃은 읽기: 서버만 둘째 읽기를 적었다. 다시 맞추기는 더 새 읽기와 지금 서버의 쪽 사진만 돌려준다.
  const lost=await r.read({url:'shop.example.com/p/wood',locale:'ko'});assert.equal(lost.status,200,lost.text);
  const now=await backend.readState();
  assert.equal(now.read.at,'2026-12-18T00:00:02.000Z');assert.deepEqual(now.files.map(file=>file.id).sort(),lost.data.files.map(file=>file.id).sort());
  assert.equal(now.files.some(file=>got.files.some(old=>old.id===file.id)),false,'앞 읽기 사진은 서버 목록에 없다');
  assert.ok(now.files.every(file=>file.slot&&file.preview),'칸 이름과 미리 보기 주소가 함께 온다');
  // 화면이 기다림을 그만두면(멈춤, 한도) 다시 맞추는 요청도 끊기고, 끊긴 요청은 쥔 프로젝트를 바꾸지 않는다(3회차 카본 A3).
  const held=s.project,quit=new AbortController();quit.abort();
  await assert.rejects(()=>backend.readState({signal:quit.signal}),{name:'AbortError'});assert.equal(s.project,held);
  // 화면 백엔드를 지나는 다시 읽기는 서버가 뗀 앞 읽기 사진을 그대로 돌려준다(화면이 그 사진을 칸에서 뺀다, 아스트라 1218h GB4).
  const third=await backend.read({url:'shop.example.com/p/wood'},{signal:new AbortController().signal});
  assert.equal(third.read.at,'2026-12-18T00:00:03.000Z');assert.deepEqual([...third.dropped].sort(),lost.data.files.map(file=>file.id).sort(),'뗀 사진이 화면까지 온다');
  // 화면이 모르는 넷째 읽기(응답을 잃음)를 저장 응답이 처음 알린다(아스트라 1218h GB5). 저장한 행동은 빈 글 그대로다.
  const unseen=await r.read({url:'shop.example.com/p/wood',locale:'ko'});assert.equal(unseen.status,200,unseen.text);
  assert.notEqual(backend.readNow().read.at,'2026-12-18T00:00:04.000Z','저장 전 화면은 넷째 읽기를 모른다');
  await backend.save({...backend.answers,name:'합성 우드 향수',action:''});
  assert.equal(backend.readNow().read.at,'2026-12-18T00:00:04.000Z','저장 응답의 프로젝트로 넷째 읽기를 받는다');assert.equal(r.stored().studio.request.answers.action,'');
});

test('앱에서 디지털 상품으로 바꿔 저장하면 의뢰 파일과 직원 자산 모두 제품 사진 칸을 가리킨다',async t=>{
  const f=await fixture(t,{read:async()=>({...goodRead(),read:{...goodRead().read,rec:{kind:'app'}}})}),r=await f.room();
  const page=await r.read({url:'https://shop.example.com/book'});
  assert.equal(page.data.files.filter(file=>file.slot==='screens').length,2);
  const before=await r.state();
  const saved=await r.call('/pulse/api/studio',{body:{action:'request_save',revision:before.project.revision,answers:{...ANSWERS,kind:'digital'}},csrf:before.csrf});
  assert.equal(saved.status,200,saved.text);
  const {request,assets}=r.stored().studio;
  for(const files of [request.files,assets])assert.deepEqual(files.map(file=>file.slot).sort(),['front','front','logo']);
});
