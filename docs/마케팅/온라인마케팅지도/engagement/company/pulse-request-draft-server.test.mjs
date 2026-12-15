// 새 의뢰서(12-14 B판) 서버 길 시험 — 주소 먼저 읽기(/pulse/api/request/read)가 쪽 사진을 초안 파일로 적고, 다시 읽기는 쪽 사진만 바꾸며
// 손님이 올린 사진은 남기고, 주소만 넣은 다시 읽기가 실패하면 앞서 읽은 초안을 지우지 않는다. 새 의뢰서가 보내는 답은 서버가 그대로 받는다.
// 읽기는 바꿔 끼운 reader를 쓴다(네트워크 · AI 없음). 설계: docs/디자인/PULSE_의뢰서_퀀텀점프_20261214/라이브_설계.md
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readdir,rm} from 'node:fs/promises';
import {request} from 'node:http';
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

// 기다리는 일에는 모두 끝이 있다. 조건이 5초 안에 맞지 않으면 무엇을 기다렸는지 알리고 실패한다.
const wait=ms=>new Promise(done=>setTimeout(done,ms));
async function until(ready,what){for(const end=Date.now()+5000;!ready();await wait(5))if(Date.now()>end)throw new Error(`5초 안에 오지 않았다: ${what}`);}

async function fixture(t,reader,more={}){
  const directory=await mkdtemp(join(tmpdir(),'synk-pulse-draft-'));
  const options={dataDir:join(directory,'server'),clientIntakeDir:join(directory,'inbox'),host:'127.0.0.1',port:0,origin:'http://127.0.0.1:0',allowTestHost:true,schedule:false,workNotificationsEnabled:false,webPushEnabled:false,synkIdentityConfig:null,synkCustomerIdentityConfig:null,pulseRequestFreeBytes:async()=>100*1024**3,pulseRequestReader:reader,...more};
  const app=createCompanyApp(options),address=await app.start(),base='http://127.0.0.1:'+address.port;
  app.store.createUser({name:'담당자',email:'owner@pulse-synthetic.test',role:'admin'});
  // 서버가 받은 요청마다 그 답. 손님이 끊은 요청도 처리가 끝나면 서버가 답을 닫으니(writableEnded) 적을 것을 다 적은 때를 안다.
  const answers=[];app.server.on('request',(req,res)=>answers.push({path:req.url,res}));
  const handled=path=>until(()=>answers.filter(item=>item.path===path).at(-1)?.res.writableEnded,path+' 처리가 끝남');
  const closed=path=>until(()=>answers.filter(item=>item.path===path).at(-1)?.res.destroyed,path+' 연결이 끊김');
  const drafts=async()=>(await readdir(join(options.dataDir,'pulse-request-media')).catch(()=>[])).sort();
  t.after(async()=>{await app.stop();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));await rm(directory,{recursive:true,force:true});});
  const jar=new Map();
  const remember=response=>{for(const line of response.headers.getSetCookie?.()||[]){const [pair,...rest]=line.split(';'),[name,value]=pair.split('=');if(value&&!/max-age=0/i.test(rest.join(';')))jar.set(name,value);else jar.delete(name);}};
  async function call(path,{body,raw,headers={},csrf=''}={}){
    const method=body===undefined&&raw===undefined?'GET':'POST';
    const response=await fetch(base+path,{method,headers:{...(jar.size?{Cookie:[...jar].map(([k,v])=>`${k}=${v}`).join('; ')}:{}),Origin:app.origin,...(csrf?{'X-Pulse-CSRF':csrf}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{}),...headers},body:raw??(body===undefined?undefined:JSON.stringify(body))});
    remember(response);const bytes=Buffer.from(await response.arrayBuffer());let data=null;try{data=JSON.parse(bytes.toString());}catch{}
    return {status:response.status,data};
  }
  // 몸통이 늦게 도착하는 요청. 서버가 머리를 받으면 arrived()가 풀리고, finish()가 몸통을 보내고 답을 준다. cut()은 손님이 멈췄을 때처럼 연결을 끊는다.
  const slow=(path,text,csrf)=>{
    const req=request(base+path,{method:'POST',headers:{Cookie:[...jar].map(([k,v])=>`${k}=${v}`).join('; '),Origin:app.origin,'X-Pulse-CSRF':csrf,'Content-Type':'application/json','Content-Length':Buffer.byteLength(text),Expect:'100-continue'}});
    let open=false,early=null;req.on('continue',()=>{open=true;});
    const answer=new Promise((done,failed)=>{req.on('error',failed);req.on('response',async response=>{const parts=[];for await(const part of response)parts.push(part);early={status:response.statusCode,data:JSON.parse(Buffer.concat(parts).toString())};done(early);});});
    answer.catch(()=>{});req.setTimeout(5000,()=>req.destroy(new Error('5초 안에 답이 없다')));req.flushHeaders();
    return {async arrived(){await until(()=>open||early,'몸통을 달라는 답');assert.equal(early,null,'몸통을 받기 전에 답이 왔다: '+JSON.stringify(early));},finish(){req.end(text);return answer;},cut(){req.destroy();}};
  };
  const start=async()=>{const result=await call('/pulse/api/request/start',{body:{}});assert.equal(result.status,201,JSON.stringify(result.data));return result.data.draft;};
  const upload=csrf=>call('/pulse/api/request/media',{raw:png,csrf,headers:{'Content-Type':'image/png','X-File-Name':encodeURIComponent('mine.png'),'X-Request-Slot':'front'}});
  return {app,call,slow,start,upload,handled,closed,drafts};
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

// 상세페이지 캡처로 읽기(12-15): /pulse/api/request/read-capture는 base64 그림을 석 장까지 받아 reader에 바이트로 넘긴다.
test('캡처로 읽기: 그림을 바이트로 넘기고 읽은 것을 초안에 적으며, 못 읽으면 앞서 읽은 초안을 남기고, 맞지 않는 그림은 돌려보낸다',async t=>{
  const seen=[];let next=goodRead();
  const f=await fixture(t,{read:async input=>{seen.push(input);return next;}});
  const draft=await f.start();
  const page=await f.call('/pulse/api/request/read',{body:{url:'https://shop.example.com/p/ondo'},csrf:draft.csrf});
  assert.equal(page.status,200,JSON.stringify(page.data));
  const capture={type:'image/png',data:png.toString('base64')},pageFiles=data=>data.draft.files.filter(file=>file.source==='page').map(file=>file.id);
  assert.equal(pageFiles(page.data).length,3,'쪽 사진 둘과 로고');

  // 캡처에서 이름을 못 읽으면 까닭을 돌려주되 앞서 읽은 초안은 쪽 사진과 로고까지 그대로다.
  next={read:{...goodRead('').read,ok:false,reason:'capture',name:'',from:'capture',url:''},photos:[],logo:null};
  const failed=await f.call('/pulse/api/request/read-capture',{body:{captures:[capture]},csrf:draft.csrf});
  assert.equal(failed.status,200,JSON.stringify(failed.data));
  assert.equal(failed.data.read.ok,false);
  assert.equal(failed.data.read.reason,'capture');
  assert.equal(failed.data.draft.read.name,'우드 오 드 퍼퓸');
  assert.deepEqual(pageFiles(failed.data),pageFiles(page.data),'못 읽은 캡처는 쪽 사진과 로고를 지우지 않는다');
  assert.equal((await f.call('/pulse/api/request/media/'+page.data.read.images[0])).status,200,'사진 파일도 남아 있다');

  next={read:{...goodRead('캡처 향수').read,url:'https://smartstore.naver.com/ondo/products/1',from:'capture'},photos:[],logo:null};
  const read=await f.call('/pulse/api/request/read-capture',{body:{captures:[capture,capture],url:'smartstore.naver.com/ondo/products/1',locale:'ko'},csrf:draft.csrf});
  assert.equal(read.status,200,JSON.stringify(read.data));
  const input=seen.at(-1);
  assert.equal(input.captures.length,2);
  assert.ok(input.captures[0].bytes.equals(png),'그림은 바이트로 넘긴다');
  assert.equal(input.captures[0].mimeType,'image/png');
  assert.equal(input.url,'https://smartstore.naver.com/ondo/products/1');
  assert.equal(read.data.draft.read.name,'캡처 향수');
  assert.equal(read.data.draft.read.from,'capture');
  assert.deepEqual(pageFiles(read.data),[],'캡처는 초안 파일로 남지 않고, 앞 쪽 사진은 새 읽기로 바뀐다');

  // 화면이 실제로 올리는 JPEG도 그대로 넘긴다.
  const jpeg=Buffer.from([0xff,0xd8,0xff,0xe0,0,16,0x4a,0x46,0x49,0x46,0,1,1,0,0,1,0]);
  assert.equal((await f.call('/pulse/api/request/read-capture',{body:{captures:[{type:'image/jpeg',data:jpeg.toString('base64')},capture]},csrf:draft.csrf})).status,200);
  assert.deepEqual(seen.at(-1).captures.map(item=>[item.mimeType,item.bytes.toString('base64')]),[['image/jpeg',jpeg.toString('base64')],['image/png',capture.data]],'형식과 차례를 지켜 넘긴다');

  // 그림이 큰 만큼 이 길만 몸통 한도가 크다(보통 읽기 길은 40KB).
  const big={type:'image/png',data:Buffer.concat([png,Buffer.alloc(300*1024)]).toString('base64')};
  assert.equal((await f.call('/pulse/api/request/read-capture',{body:{captures:[big]},csrf:draft.csrf})).status,200,'캡처 길은 큰 그림을 받는다');
  const sized=bytes=>({type:'image/png',data:Buffer.concat([png,Buffer.alloc(bytes-png.length)]).toString('base64')}),limit=1.5*1024*1024;
  assert.equal((await f.call('/pulse/api/request/read-capture',{body:{captures:[sized(limit)]},csrf:draft.csrf})).status,200,'장마다 1.5MB까지 받는다');
  assert.equal((await f.call('/pulse/api/request/read',{body:{url:'https://shop.example.com/p',note:'x'.repeat(50000)},csrf:draft.csrf})).status,413,'보통 읽기 길의 한도는 그대로다');

  const bad=async(body,why)=>assert.equal((await f.call('/pulse/api/request/read-capture',{body,csrf:draft.csrf})).status,400,why);
  await bad({},'캡처 없이는 받지 않는다');
  await bad({captures:[]},'빈 캡처는 받지 않는다');
  await bad({captures:[capture,capture,capture,capture]},'넉 장은 받지 않는다');
  await bad({captures:[{type:'image/webp',data:capture.data}]},'PNG와 JPG만 받는다');
  await bad({captures:[{type:'image/jpeg',data:capture.data}]},'형식과 첫 바이트가 맞아야 한다');
  await bad({captures:[{type:'image/png',data:'not base64!'}]},'base64가 아니면 받지 않는다');
  await bad({captures:[{type:'image/jpeg',data:Buffer.from([...jpeg,0]).toString('base64')+'='}]},'패딩 수가 맞지 않는 base64도 받지 않는다');
  await bad({captures:[sized(limit+1)]},'장마다 1.5MB를 넘으면 받지 않는다');
  await bad({captures:[{type:['image/png'],data:capture.data}]},'형식은 글자여야 한다');
  await bad({captures:[{type:{toString:0},data:capture.data}]},'글자로 바꿀 수 없는 형식도 같은 말로 돌려보낸다');
  await bad({captures:[capture],extra:1},'모르는 칸은 받지 않는다');
  await bad({captures:[capture],name:'온도 향수'},'캡처는 그림만 보고 읽으니 적은 이름을 함께 받지 않는다');
  assert.equal((await f.call('/pulse/api/request/read',{body:{captures:[capture]},csrf:draft.csrf})).status,400,'보통 읽기 길은 캡처를 받지 않는다');
  assert.equal((await f.call('/pulse/api/request/read-capture',{body:{captures:[capture]}})).status,403,'보안 토큰 없이는 읽지 않는다');
});

test('캡처 길은 큰 몸통을 받기 전에 토큰과 문턱부터 본다',async t=>{
  let reads=0;
  const f=await fixture(t,{read:async()=>{reads++;return goodRead();}});
  const draft=await f.start(),over=Buffer.alloc(7*1024*1024+1,0x20),send=(raw,csrf='')=>f.call('/pulse/api/request/read-capture',{raw,csrf,headers:{'Content-Type':'application/json'}});
  // 한도를 넘는 몸통은 받으면 413이다. 토큰이 없거나 문턱을 넘은 요청은 몸통을 보기 전에 돌려보내니 413이 나오지 않는다.
  assert.equal((await send(over,draft.csrf)).status,413);
  assert.equal((await send(over)).status,403,'보안 토큰이 없으면 몸통을 받지 않는다');
  for(let i=1;i<20;i++)assert.equal((await send('{',draft.csrf)).status,400,'꼴이 틀린 몸통도 한 번으로 센다');
  assert.equal((await send(over,draft.csrf)).status,429,'한 시간 스무 번을 넘으면 몸통을 받지 않는다');
  assert.equal((await f.call('/pulse/api/request/read',{body:{url:'https://shop.example.com/p'},csrf:draft.csrf})).status,429,'주소 읽기와 같은 문턱을 쓴다');
  assert.equal(reads,0);
});

const shot=JSON.stringify({captures:[{type:'image/png',data:png.toString('base64')}]});
// gate를 닫아 두면 읽기가 AI 자리에서 멈춰 선다. 무엇을 읽으려 했는지는 seen에 남는다.
async function reading(t,more){
  const stage={seen:[],gate:null};
  const f=await fixture(t,{read:async input=>{stage.seen.push(input.captures.length?'캡처':'주소');await stage.gate;return input.captures.length?{read:{...goodRead('캡처 향수').read,from:'capture'},photos:[],logo:null}:goodRead('주소 향수');}},more);
  const draft=await f.start(),csrf=draft.csrf;
  return Object.assign(stage,{f,csrf,
    hold(){let open;stage.gate=new Promise(done=>{open=done;});return open;},
    page:url=>f.call('/pulse/api/request/read',{body:{url},csrf}),
    capture:(raw=shot)=>f.call('/pulse/api/request/read-capture',{raw,csrf,headers:{'Content-Type':'application/json'}}),
    saved:async()=>(await f.call('/pulse/api/request')).data.draft});
}

test('읽기가 겹치면 나중에 닿은 쪽이 남는다: 큰 캡처가 늦게 도착해도 그사이 읽은 주소를 덮지 않고, 꼴이 틀린 캡처는 읽던 주소를 버리지 않는다',async t=>{
  // 시계를 세워 둔다. 같은 순간에 닿은 요청도 닿은 차례대로 앞뒤가 갈린다.
  const at=new Date().toISOString(),s=await reading(t,{clock:()=>at});
  // 캡처 요청이 먼저 닿고, 몸통을 기다리는 사이 주소 읽기가 시작해 끝난다.
  const late=s.f.slow('/pulse/api/request/read-capture',shot,s.csrf);await late.arrived();
  const page=await s.page('https://shop.example.com/p/ondo');
  assert.equal(page.status,200,JSON.stringify(page.data));
  const answer=await late.finish();
  assert.equal(answer.status,409,JSON.stringify(answer.data));
  assert.deepEqual(s.seen,['주소'],'물러난 캡처로는 AI를 부르지 않는다');
  const kept=await s.saved();
  assert.equal(kept.read.name,'주소 향수');
  assert.equal(kept.files.filter(file=>file.source==='page').length,3,'읽은 쪽 사진도 그대로다');
  // 반대로 주소를 읽는 사이 온 캡처는 나중에 닿은 읽기다. 꼴이 틀리면 아무것도 바꾸지 않고, 맞으면 주소 읽기가 물러난다.
  let open=s.hold();const first=s.page('https://shop.example.com/p/two');await until(()=>s.seen.length===2,'둘째 주소 읽기');
  assert.equal((await s.capture('{"captures":[]}')).status,400);
  open();assert.equal((await first).status,200,'꼴이 틀린 캡처는 읽던 주소를 버리지 않는다');
  open=s.hold();const older=s.page('https://shop.example.com/p/three');await until(()=>s.seen.length===3,'셋째 주소 읽기');
  const newer=s.capture();await until(()=>s.seen.length===4,'캡처 읽기');
  open();assert.equal((await older).status,409);assert.equal((await newer).status,200);
  assert.equal((await s.saved()).read.name,'캡처 향수');
});

test('주소 길도 몸통을 받기 전에 번호를 받는다: 먼저 닿은 주소의 몸통이 늦어도 그사이 읽은 캡처를 덮지 않는다',async t=>{
  const s=await reading(t),late=s.f.slow('/pulse/api/request/read',JSON.stringify({url:'https://shop.example.com/p/ondo'}),s.csrf);await late.arrived();
  assert.equal((await s.capture()).status,200);
  const answer=await late.finish();
  assert.equal(answer.status,409,JSON.stringify(answer.data));
  assert.deepEqual(s.seen,['캡처'],'물러난 주소로는 AI를 부르지 않는다');
  assert.equal((await s.saved()).read.name,'캡처 향수');
  // 잘못 적은 주소와 다 받지 못한 몸통은 번호만 쓰고 초안도 문턱도 건드리지 않는다. 그 뒤의 읽기는 그대로 된다.
  for(let i=0;i<25;i++)assert.equal((await s.f.call('/pulse/api/request/read',{body:{url:'http://'},csrf:s.csrf})).status,400);
  assert.equal((await s.page('https://shop.example.com/p/ondo')).status,200);assert.equal((await s.saved()).read.name,'주소 향수');
});

test('손님이 멈춘 읽기는 초안에 남지 않는다: 받을 화면이 없어진 뒤 끝난 캡처와 주소 읽기는 앞서 읽은 초안을 바꾸지 않는다',async t=>{
  const s=await reading(t);
  assert.equal((await s.page('https://shop.example.com/p/ondo')).status,200);
  const before=await s.saved(),files=await s.f.drafts();assert.equal(before.read.name,'주소 향수');assert.equal(files.length,3,'쪽 사진 둘과 로고');
  for(const [path,body,nth] of [['/pulse/api/request/read-capture',shot,2],['/pulse/api/request/read',JSON.stringify({url:'https://shop.example.com/p/other'}),3]]){
    const open=s.hold(),stopped=s.f.slow(path,body,s.csrf);await stopped.arrived();
    const answer=stopped.finish();await until(()=>s.seen.length===nth,'AI를 부른 읽기');
    stopped.cut();await assert.rejects(answer);
    // 끊긴 것을 서버가 안 뒤에 AI의 답이 온다. 그 요청의 처리가 끝난 때를 기다렸다가 초안과 사진 파일을 본다.
    await s.f.closed(path);open();await s.f.handled(path);
    assert.deepEqual(await s.saved(),before,path);assert.deepEqual(await s.f.drafts(),files,path+' 받아 둔 사진도 남지 않는다');
  }
  // 멈춘 뒤 새로 시작한 읽기는 그대로 적힌다.
  assert.equal((await s.capture()).status,200);assert.equal((await s.saved()).read.name,'캡처 향수');
  // 몸통을 보내다 멈추면 AI를 부르지 않는다.
  const asked=s.seen.length,half=s.f.slow('/pulse/api/request/read-capture',shot,s.csrf);await half.arrived();half.cut();await s.f.handled('/pulse/api/request/read-capture');
  assert.equal(s.seen.length,asked);
});
