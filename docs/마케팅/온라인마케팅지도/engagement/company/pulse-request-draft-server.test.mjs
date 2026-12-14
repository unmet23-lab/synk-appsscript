// 새 의뢰서(12-14 B판) 서버 길 시험 — 주소 먼저 읽기(/pulse/api/request/read)가 쪽 사진을 초안 파일로 적고, 다시 읽기는 쪽 사진만 바꾸며
// 손님이 올린 사진은 남기고, 주소만 넣은 다시 읽기가 실패하면 앞서 읽은 초안을 지우지 않는다. 새 의뢰서가 보내는 답은 서버가 그대로 받는다.
// 읽기는 바꿔 끼운 reader를 쓴다(네트워크 · AI 없음). 설계: docs/디자인/PULSE_의뢰서_퀀텀점프_20261214/라이브_설계.md
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {createCompanyApp} from './server.mjs';
import {normalizeRequestAnswers,carryToStrategy} from './pulse-requests.mjs';
import {emptyAnswers,answersForServer} from './public/pulse-app/request-data.mjs';
import {fitsDraft} from './public/pulse-app/request-draft.mjs';

const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
const goodRead=(name='우드 오 드 퍼퓸')=>({read:{at:'2026-12-14T00:00:00.000Z',url:'https://shop.example.com/p/ondo',ok:true,name,short:'니치 향수',brand:'ONDO',price:'89,000원',description:'우드 향',
  feats:['우드 향','6시간 지속'],lines:[{t:'가까이 올수록 따뜻한 향',why:'페이지 문장입니다.'}],color:'#1f2a3b',
  rec:{kind:'beauty',model:'F12',modelWhy:'',scene:'gallery',sceneWhy:'',music:'warm',musicWhy:'',end:'product',endLine:'',action:'buy'},ai:false},
  photos:[{bytes:png,mimeType:'image/png'},{bytes:Buffer.concat([png,Buffer.from([0])]),mimeType:'image/png'}],logo:{bytes:png,mimeType:'image/png'}});

async function fixture(t,reader){
  const directory=await mkdtemp(join(tmpdir(),'synk-pulse-draft-'));
  const options={dataDir:join(directory,'server'),clientIntakeDir:join(directory,'inbox'),host:'127.0.0.1',port:0,origin:'http://127.0.0.1:0',allowTestHost:true,schedule:false,workNotificationsEnabled:false,webPushEnabled:false,synkIdentityConfig:null,synkCustomerIdentityConfig:null,pulseRequestFreeBytes:async()=>100*1024**3,pulseRequestReader:reader};
  const app=createCompanyApp(options),address=await app.start(),base='http://127.0.0.1:'+address.port;
  app.store.createUser({name:'담당자',email:'owner@pulse-synthetic.test',role:'admin'});
  t.after(async()=>{await app.stop();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));await rm(directory,{recursive:true,force:true});});
  const jar=new Map();
  const remember=response=>{for(const line of response.headers.getSetCookie?.()||[]){const [pair,...rest]=line.split(';'),[name,value]=pair.split('=');if(value&&!/max-age=0/i.test(rest.join(';')))jar.set(name,value);else jar.delete(name);}};
  async function call(path,{body,raw,headers={},csrf=''}={}){
    const method=body===undefined&&raw===undefined?'GET':'POST';
    const response=await fetch(base+path,{method,headers:{...(jar.size?{Cookie:[...jar].map(([k,v])=>`${k}=${v}`).join('; ')}:{}),Origin:app.origin,...(csrf?{'X-Pulse-CSRF':csrf}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{}),...headers},body:raw??(body===undefined?undefined:JSON.stringify(body))});
    remember(response);const bytes=Buffer.from(await response.arrayBuffer());let data=null;try{data=JSON.parse(bytes.toString());}catch{}
    return {status:response.status,data};
  }
  const start=async()=>{const result=await call('/pulse/api/request/start',{body:{}});assert.equal(result.status,201,JSON.stringify(result.data));return result.data.draft;};
  const upload=csrf=>call('/pulse/api/request/media',{raw:png,csrf,headers:{'Content-Type':'image/png','X-File-Name':encodeURIComponent('mine.png'),'X-Request-Slot':'front'}});
  return {app,call,start,upload};
}

test('주소 먼저 읽기: 쪽 사진과 로고를 초안 파일로 적고, 다시 읽기는 쪽 사진만 바꾸며 손님 사진은 남긴다',async t=>{
  const seen=[];let next=goodRead();
  const f=await fixture(t,{read:async input=>{seen.push(input);return next;}});
  const draft=await f.start();
  const mine=await f.upload(draft.csrf);assert.equal(mine.status,201,JSON.stringify(mine.data));
  const first=await f.call('/pulse/api/request/read',{body:{url:'shop.example.com/p/ondo',locale:'ko'},csrf:draft.csrf});
  assert.equal(first.status,200,JSON.stringify(first.data));
  assert.equal(seen[0].url,'https://shop.example.com/p/ondo','주소는 서버가 https로 맞춰 읽는다');
  assert.equal(first.data.read.ok,true);
  assert.equal(first.data.read.images.length,2);
  assert.ok(first.data.read.logo);
  const files=first.data.draft.files;
  assert.equal(files.filter(file=>file.slot==='front').length,3,'쪽 사진 둘과 손님 사진 하나');
  assert.equal(files.filter(file=>file.slot==='logo').length,1);
  assert.equal((await f.call('/pulse/api/request/media/'+first.data.read.images[0])).status,200,'읽은 사진은 초안 미리보기로 열린다');
  const reopened=await f.call('/pulse/api/request');
  assert.deepEqual(reopened.data.draft.read.images,first.data.read.images,'초안을 다시 열어도 읽은 것이 남는다');
  assert.equal(reopened.data.draft.read.name,'우드 오 드 퍼퓸');

  // 주소만 넣은 다시 읽기가 막히면: 실패 까닭은 돌려주되 앞서 읽은 쪽 사진 · 로고 · 읽기 결과는 그대로다.
  next={read:{at:'2026-12-14T00:01:00.000Z',url:'https://blocked.example.com/p',ok:false,reason:'http_403',name:'',short:'',brand:'',price:'',description:'',feats:[],lines:[],color:'',rec:{kind:'brand',model:'F12',modelWhy:'',scene:'gallery',sceneWhy:'',music:'warm',musicWhy:'',end:'product',endLine:'',action:'remember'},ai:false},photos:[],logo:null};
  const blocked=await f.call('/pulse/api/request/read',{body:{url:'https://blocked.example.com/p'},csrf:draft.csrf});
  assert.equal(blocked.status,200,JSON.stringify(blocked.data));
  assert.equal(blocked.data.read.ok,false);
  assert.equal(blocked.data.read.reason,'http_403');
  assert.equal(blocked.data.draft.read.name,'우드 오 드 퍼퓸','앞서 읽은 것이 초안에 남는다');
  assert.equal(blocked.data.draft.files.length,files.length,'쪽 사진도 지우지 않는다');
  assert.equal((await f.call('/pulse/api/request/media/'+first.data.read.images[0])).status,200);

  // 이름으로 다시 짓기는 저장한다: 쪽 사진은 새 읽기 것으로 바뀌고(이번엔 없음) 손님 사진은 남는다.
  next={...goodRead('데일리 선크림'),photos:[],logo:null};next.read={...next.read,ok:false,url:'',reason:undefined};
  const named=await f.call('/pulse/api/request/read',{body:{name:'데일리 선크림',note:'가볍게 발리는 선크림'},csrf:draft.csrf});
  assert.equal(named.status,200,JSON.stringify(named.data));
  assert.equal(named.data.draft.read.name,'데일리 선크림');
  assert.deepEqual(named.data.draft.files.map(file=>file.id),[mine.data.file.id],'손님이 올린 사진만 남는다');
  assert.equal((await f.call('/pulse/api/request/media/'+first.data.read.images[0])).status,404,'바뀐 쪽 사진은 지운다');

  assert.equal((await f.call('/pulse/api/request/read',{body:{url:'https://shop.example.com',extra:1},csrf:draft.csrf})).status,400,'모르는 칸은 받지 않는다');
  assert.equal((await f.call('/pulse/api/request/read',{body:{locale:'ko'},csrf:draft.csrf})).status,400,'주소나 이름 하나는 있어야 한다');
  assert.equal((await f.call('/pulse/api/request/read',{body:{url:'https://shop.example.com'}})).status,403,'보안 토큰 없이는 읽지 않는다');
});

test('새 의뢰서가 보내는 답(장면 · 소리 · 끝 화면 · 줄바꿈 특징)을 서버가 그대로 받고, 담당자 메모는 화면 이름으로 옮긴다',async t=>{
  const a={...emptyAnswers(),name:'우드 오 드 퍼퓸',kind:'beauty',channels:['shorts'],package:'s15',models:['F12'],modelChoice:'',
    scene:'linen',music:'night',endCard:'line',endLine:'12월 24일까지 각인 무료',action:'buy',finish:'custom',oneThing:'가까이 올수록 따뜻한 향',
    facts:'우드 향\n6시간 지속',pageUrl:'https://shop.example.com/p/ondo',contactName:'김하늘',email:'sky@pulse-synthetic.test',consent:true,rights:true};
  const clean=normalizeRequestAnswers(answersForServer(a),{strict:true});
  assert.deepEqual([clean.scene,clean.music,clean.endCard,clean.endLine,clean.facts],['linen','night','line','12월 24일까지 각인 무료','우드 향\n6시간 지속']);
  assert.equal(normalizeRequestAnswers(answersForServer({...a,endCard:'product'}),{strict:true}).endCard,'product');
  const notes=carryToStrategy({revision:1,data:{castingSelection:{modelId:''},channels:[]},request:null,confirmation:null,history:[]},clean,{at:'2026-12-14T00:00:00.000Z',author:'staff',authorName:'담당자',authorId:'u'}).data.notes;
  assert.match(notes,/장면: 창가의 하얀 침구/);
  assert.match(notes,/소리: 낮은 신스/);
  const f=await fixture(t,{read:async()=>goodRead()});
  const draft=await f.start();
  const saved=await f.call('/pulse/api/request/save',{body:{answers:answersForServer(a),step:'draft'},csrf:draft.csrf});
  assert.equal(saved.status,200,JSON.stringify(saved.data));
  assert.equal(saved.data.draft.step,'draft');
  const sent=await f.call('/pulse/api/request/submit',{body:{answers:answersForServer(a)},csrf:draft.csrf});
  assert.equal(sent.status,201,JSON.stringify(sent.data));
  assert.ok(sent.data.number);
});

test('읽기가 겹치면 마지막에 시작한 읽기만 남고, 읽은 주소와 다른 주소로 보내면 그 쪽 사진은 의뢰 자료로 가지 않는다',async t=>{
  let release,entered,first=true;const slow=new Promise(resolve=>{release=resolve;}),inA=new Promise(resolve=>{entered=resolve;});
  const f=await fixture(t,{read:async input=>{if(first){first=false;entered();await slow;return goodRead('늦게 끝난 A');}return {...goodRead('나중에 시작한 B'),read:{...goodRead('나중에 시작한 B').read,url:input.url}};}});
  const draft=await f.start();
  const a=f.call('/pulse/api/request/read',{body:{url:'https://shop.example.com/p/a'},csrf:draft.csrf});
  await inA;
  const b=await f.call('/pulse/api/request/read',{body:{url:'https://shop.example.com/p/b'},csrf:draft.csrf});
  assert.equal(b.status,200,JSON.stringify(b.data));
  release();const late=await a;
  assert.equal(late.status,409,'먼저 시작해 늦게 끝난 읽기는 적지 않는다');
  const now=(await f.call('/pulse/api/request')).data.draft;
  assert.equal(now.read.name,'나중에 시작한 B');
  assert.deepEqual(now.files.map(file=>file.id).sort(),b.data.draft.files.map(file=>file.id).sort(),'나중 읽기의 사진이 그대로다');
  for(const id of b.data.read.images)assert.equal((await f.call('/pulse/api/request/media/'+id)).status,200);

  // 읽은 것은 B인데 답의 주소를 C로 바꿔 보내면: 읽기 결과도, B에서 받아 온 사진 · 로고도 이 의뢰로 가지 않는다.
  const answers={...emptyAnswers(),name:'다른 제품',kind:'beauty',channels:['shorts'],package:'s15',models:['F12'],modelChoice:'',scene:'linen',music:'warm',endCard:'product',action:'buy',finish:'custom',
    oneThing:'가볍게 발리는 선크림',facts:'가벼운 발림',pageUrl:'https://shop.example.com/p/c',contactName:'김하늘',email:'sky@pulse-synthetic.test',consent:true,rights:true};
  const sent=await f.call('/pulse/api/request/submit',{body:{answers:answersForServer(answers)},csrf:draft.csrf});
  assert.equal(sent.status,201,JSON.stringify(sent.data));
  const project=f.app.store.all('clientProjects').find(item=>item.id===sent.data.projectId);
  assert.ok(project,'접수된 프로젝트');
  assert.equal(project.studio.request.read,undefined,'다른 주소의 읽기 결과는 옮기지 않는다');
  assert.deepEqual(project.studio.assets,[],'다른 주소에서 받아 온 쪽 사진 · 로고는 자료로 넣지 않는다');
  assert.deepEqual(project.studio.request.files,[]);
});

test('AI 읽기 하루 상한은 메모리가 아니라 저장소 행으로 센다',async t=>{
  const spent=[];
  const f=await fixture(t,{read:async input=>{spent.push(input.spend(2));return goodRead();}});
  const draft=await f.start();
  for(let i=0;i<3;i++)assert.equal((await f.call('/pulse/api/request/read',{body:{url:'https://shop.example.com/p/ondo'},csrf:draft.csrf})).status,200);
  assert.deepEqual(spent,[true,true,false]);
  const row=f.app.store.get('pulseReadBudget','ai');
  assert.equal(row.used,2);
  assert.match(row.day,/^\d{4}-\d{2}-\d{2}$/);
});

test('어느 초안을 새 의뢰서로 여는가: 맞춤 인물 · 맞춤 전속 · 보내는 중 · 옛 단계 초안은 지금 의뢰서로 둔다',()=>{
  const base={answers:{...emptyAnswers()},step:'',sending:false};
  assert.equal(fitsDraft(base),true,'새 손님');
  assert.equal(fitsDraft({...base,step:'draft',answers:{...emptyAnswers(),name:'x'}}),true,'새 의뢰서가 쓰던 초안');
  assert.equal(fitsDraft({...base,pageRead:{ok:true}}),true,'읽기를 마친 초안');
  assert.equal(fitsDraft({...base,fitApplied:true}),true,'60초 진단에서 넘어온 초안');
  assert.equal(fitsDraft({...base,step:'who',answers:{...emptyAnswers(),name:'x'}}),false,'지금 의뢰서로 쓰던 초안');
  assert.equal(fitsDraft({...base,personaPick:{name:'a'}}),false);
  assert.equal(fitsDraft({...base,customExclusive:true}),false);
  assert.equal(fitsDraft({...base,sending:true}),false);
  assert.equal(fitsDraft({...base,answers:{...emptyAnswers(),modelChoice:'persona'}}),false);
  assert.equal(fitsDraft(null),false);
});
