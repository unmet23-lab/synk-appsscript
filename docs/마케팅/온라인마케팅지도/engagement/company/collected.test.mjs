import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {Store,hash} from './store.mjs';
import {createCollectedService,collectedRow,collectedLink,COLLECTED_KINDS,COLLECTED_LIMITS} from './collected.mjs';
import {createCollectedRoutes} from './collected-routes.mjs';

const ORIGIN='https://workspace.example.test';
function fixture(t){
  const directory=mkdtempSync(join(tmpdir(),'synk-collected-')),store=new Store(directory);
  let now=Date.parse('2026-12-02T05:00:00.000Z');
  const dead=new Set();
  const raw=createCollectedService({store,clock:()=>new Date(now).toISOString(),sessionAlive:hash=>!dead.has(hash)});
  const ctxOf=user=>({session:`s-${user?.id||'none'}`,expiresAt:new Date(now+7*24*3600000).toISOString()});
  const service={sections:(user,ctx)=>raw.sections(user,ctx??ctxOf(user)),view:(user,section,ctx)=>raw.view(user,section,ctx??ctxOf(user)),
    decide:(user,section,input,ctx)=>raw.decide(user,section,input,ctx??ctxOf(user)),snapshot:(user,section,input,ctx)=>raw.snapshot(user,section,input,ctx??ctxOf(user))};
  const admin=store.createUser({email:'admin@example.test',name:'Admin',role:'admin'}),robot=store.createUser({email:'robot@example.test',name:'Automation',role:'admin'}),member=store.createUser({email:'member@example.test',name:'Member',role:'member'});
  t.after(()=>{store.close();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));rmSync(directory,{recursive:true,force:true});});
  return {store,service,admin,robot,member,dead,advance:ms=>{now+=ms;},iso:()=>new Date(now).toISOString()};
}
const row=(overrides={})=>({id:'github:huggingface/smolagents',title:'smolagents',url:'https://github.com/huggingface/smolagents',source:'GitHub 인기',
  collectedAt:'2026-12-02',firstSeenAt:'2026-11-26',facts:[{label:'라이선스',value:'Apache-2.0'},{label:'마지막 올림',value:'2026-11-30'}],
  readme:{quote:'pip install smolagents',url:'https://github.com/huggingface/smolagents#readme',matched:true},
  take:{where:'검수 도구',how:'작은 에이전트 고리로 묶음 검수 시험',gain:'',cost:'반나절',risk:''},reviewers:['카본','SOL'],localPath:'',...overrides});
const push=(f,section,rows,generatedAt=f.iso(),who=f.robot)=>f.service.snapshot(who,section,{version:1,generatedAt,rows});

test('row validation keeps http(s) links, known keys, bounded text and day stamps',()=>{
  assert.equal(collectedRow(row()).facts.length,2);
  for(const bad of ['javascript:alert(1)','data:text/html,x','ftp://example.test/x','https://user:pw@example.test/','not a url'])assert.throws(()=>collectedLink(bad),{code:'SYNK_COLLECTED_INVALID'});
  assert.throws(()=>collectedRow(row({url:''})),{code:'SYNK_COLLECTED_INVALID'},'an item needs its source link');
  assert.throws(()=>collectedRow({...row(),screenshot:'data:image/png;base64,AAAA'}),{code:'SYNK_COLLECTED_INVALID'},'no pictures in rows');
  assert.throws(()=>collectedRow(row({title:'두\n줄'})),{code:'SYNK_COLLECTED_INVALID'});
  assert.throws(()=>collectedRow(row({collectedAt:'2026-12-02T01:00'})),{code:'SYNK_COLLECTED_INVALID'});
  assert.throws(()=>collectedRow(row({facts:Array.from({length:COLLECTED_LIMITS.facts+1},(_,i)=>({label:'칸'+i,value:'1'}))})),{code:'SYNK_COLLECTED_INVALID'});
  assert.throws(()=>collectedRow(row({take:{where:'',how:'',gain:''}})),{code:'SYNK_COLLECTED_INVALID'});
  assert.throws(()=>collectedRow(row({readme:{quote:'x',url:'javascript:1',matched:true}})),{code:'SYNK_COLLECTED_INVALID'});
  assert.throws(()=>collectedRow(row({readme:{quote:'x',url:'',matched:'yes'}})),{code:'SYNK_COLLECTED_INVALID'});
  assert.throws(()=>collectedRow(row({take:{where:'a\u0007',how:'',gain:'',cost:'',risk:''}})),{code:'SYNK_COLLECTED_INVALID'});
  assert.equal(collectedRow(row({readme:null})).readme,null);
});

test('only admins read or write; sections start empty',t=>{
  const f=fixture(t);
  assert.throws(()=>f.service.sections(f.member),{status:403,code:'SYNK_COLLECTED_ADMIN'});
  assert.throws(()=>f.service.view(null,'design'),{status:401});
  assert.throws(()=>push(f,'design',[],f.iso(),f.member),{status:403});
  assert.throws(()=>f.service.view(f.admin,'trends'),{status:404});
  const empty=f.service.sections(f.admin).sections;
  assert.deepEqual(empty.map(s=>[s.section,s.ready,s.count]),[['design',false,0],['opensource',false,0],['contest',false,0]]);
  assert.deepEqual(f.service.view(f.admin,'opensource'),{section:'opensource',label:'오픈소스',ready:false,generatedAt:null,receivedAt:null,canDecide:false,rows:[]});
});

test('a snapshot replaces the whole section, refuses an older board and keeps content when only the time changes',t=>{
  const f=fixture(t);
  const first=push(f,'opensource',[row(),row({id:'hf:x/y',title:'y',url:'https://huggingface.co/x/y'})]);
  assert.deepEqual([first.stored,first.changed],[true,true]);
  const early=f.iso();f.advance(60000);
  assert.equal(push(f,'opensource',[row()]).changed,true);
  assert.equal(f.service.view(f.admin,'opensource').rows.length,1);
  // 먼저 읽은 판은 받지 않는다
  assert.equal(push(f,'opensource',[row(),row({id:'hf:x/y',title:'y',url:'https://huggingface.co/x/y'})],early).stored,false);
  assert.equal(f.service.view(f.admin,'opensource').rows.length,1);
  f.advance(60000);
  const same=push(f,'opensource',[row()]);assert.deepEqual([same.stored,same.changed],[true,false]);
  assert.equal(f.service.view(f.admin,'opensource').receivedAt,f.iso());
  // 칸끼리 섞이지 않는다
  assert.equal(f.service.view(f.admin,'design').ready,false);
  assert.throws(()=>push(f,'opensource',Array.from({length:COLLECTED_LIMITS.rows+1},(_,i)=>row({id:'r'+i}))),{code:'SYNK_COLLECTED_INVALID'});
  assert.throws(()=>push(f,'opensource',[row(),row()]),{code:'SYNK_COLLECTED_INVALID'},'one id once');
  assert.throws(()=>push(f,'opensource',[row()],new Date(Date.parse(f.iso())+COLLECTED_LIMITS.futureSkewMs+60000).toISOString()),{code:'SYNK_COLLECTED_INVALID'});
});

test('a person records a decision; the pushing session cannot, and the PC gets every decision back so 「안 씀」 is not suggested again',t=>{
  const f=fixture(t);
  push(f,'opensource',[row()]);
  // 같은 계정이라도 올린 세션은 고르지 못한다
  const robotCtx={session:`s-${f.robot.id}`,expiresAt:new Date(Date.parse(f.iso())+86400000).toISOString()};
  assert.equal(f.service.view(f.robot,'opensource',robotCtx).canDecide,false);
  assert.throws(()=>f.service.decide(f.robot,'opensource',{id:row().id,status:'안 씀'},robotCtx),{code:'SYNK_COLLECTED_PUSHER'});
  const browser={session:'browser-robot',expiresAt:robotCtx.expiresAt};
  assert.equal(f.service.view(f.robot,'opensource',browser).canDecide,true);
  const seen=f.service.decide(f.admin,'opensource',{id:row().id,status:'안 씀',note:'라이선스가 맞지 않음'});
  assert.deepEqual(seen.rows[0].decision,{status:'안 씀',note:'라이선스가 맞지 않음',decidedAt:f.iso()});
  assert.equal(f.service.sections(f.admin).sections.find(s=>s.section==='opensource').undecided,0);
  // 다음 판에서 줄이 빠져도 판단은 남고 PC가 받아 간다
  f.advance(1000);
  const next=push(f,'opensource',[]);
  assert.deepEqual(next.decisions,[{id:row().id,status:'안 씀'}]);
  // 판에 없는 줄은 새로 고를 수 없고, 지우기('')는 된다
  assert.throws(()=>f.service.decide(f.admin,'opensource',{id:'nope',status:'써 볼 것'}),{status:409});
  f.service.decide(f.admin,'opensource',{id:row().id,status:''});
  assert.equal(f.store.all(COLLECTED_KINDS.decision).filter(item=>item.status).length,0);
  assert.equal(f.service.sections(f.admin).sections.find(s=>s.section==='opensource').ready,true);
  assert.throws(()=>f.service.decide(f.admin,'opensource',{id:row().id,status:'좋음'}),{code:'SYNK_COLLECTED_INVALID'});
  assert.throws(()=>f.service.decide(f.admin,'opensource',{id:row().id,status:'보류',extra:1}),{code:'SYNK_COLLECTED_INVALID'});
});

test('pushing sessions stay blocked until they end and a full list refuses new pushers',t=>{
  const f=fixture(t);
  const ctx=n=>({session:'push-'+n,expiresAt:new Date(Date.parse(f.iso())+86400000).toISOString()});
  f.service.snapshot(f.robot,'design',{version:1,generatedAt:f.iso(),rows:[]},ctx(1));
  assert.equal(f.service.view(f.admin,'design',ctx(1)).canDecide,false);
  // 끝난 세션은 등록 때 빠진다
  f.dead.add('push-1');f.advance(1000);
  f.service.snapshot(f.robot,'design',{version:1,generatedAt:f.iso(),rows:[]},ctx(2));
  assert.deepEqual(f.store.get(COLLECTED_KINDS.snapshot,'pushers').sessions.map(s=>s.hash),['push-2']);
  // 세션이 8일보다 오래 살아 있어도 8일 동안은 막고 그 뒤에 풀린다(GPT collected-backend GA6)
  const longCtx={session:'push-long',expiresAt:new Date(Date.parse(f.iso())+30*86400000).toISOString()};
  f.service.snapshot(f.robot,'design',{version:1,generatedAt:f.iso(),rows:[]},longCtx);
  f.advance(COLLECTED_LIMITS.pusherSessionMs-60000);
  assert.equal(f.service.view(f.admin,'design',longCtx).canDecide,false);
  f.advance(120000);
  assert.equal(f.service.view(f.admin,'design',longCtx).canDecide,true);
  f.store.put(COLLECTED_KINDS.snapshot,'pushers',{sessions:Array.from({length:COLLECTED_LIMITS.pushers},(_,i)=>({hash:'live-'+i,until:new Date(Date.parse(f.iso())+86400000).toISOString(),at:f.iso()}))});
  assert.throws(()=>f.service.snapshot(f.robot,'design',{version:1,generatedAt:f.iso(),rows:[]},ctx(3)),{code:'SYNK_COLLECTED_PUSHERS_FULL'});
});

test('a session is fixed by its first act: one that decided (even only cleared) cannot push, one that pushed cannot decide (Fable 판단 모델 검토 · GPT collected-backend c GA1 ~ GA4)',t=>{
  const f=fixture(t);
  push(f,'opensource',[row()]);
  f.service.decide(f.admin,'opensource',{id:row().id,status:'써 볼 것',note:'사람이 고름'});
  const tool={session:'tool-new',expiresAt:new Date(Date.parse(f.iso())+86400000).toISOString()};
  // 올리기 전에 판단(여기서는 지우기)을 쓴 세션은 판을 올리지 못한다 — 사람의 판단을 지운 채 스스로 받아 가는 길이 없다
  f.service.decide(f.robot,'opensource',{id:row().id,status:'안 씀'},tool);
  f.advance(1000);
  assert.throws(()=>f.service.snapshot(f.robot,'opensource',{version:1,generatedAt:f.iso(),rows:[row()]},tool),{status:403,code:'SYNK_COLLECTED_DECIDER'});
  const clearer={session:'tool-clear',expiresAt:tool.expiresAt};
  f.service.decide(f.robot,'opensource',{id:'nope',status:''},clearer);
  assert.throws(()=>f.service.snapshot(f.robot,'opensource',{version:1,generatedAt:f.iso(),rows:[row()]},clearer),{code:'SYNK_COLLECTED_DECIDER'});
  // 막힌 올리기는 판도 바꾸지 않고 자동화 등록도 하지 않는다
  assert.equal(f.service.view(f.admin,'opensource',tool).canDecide,true);
  // 판을 올린 세션은 판단을 쓰지 못한다
  const pusher={session:'tool-push',expiresAt:tool.expiresAt};
  f.service.snapshot(f.robot,'opensource',{version:1,generatedAt:f.iso(),rows:[row()]},pusher);
  assert.throws(()=>f.service.decide(f.robot,'opensource',{id:row().id,status:''},pusher),{code:'SYNK_COLLECTED_PUSHER'});
  // 끝난 판단 세션은 등록 때 목록에서 빠진다
  f.dead.add('tool-new');f.dead.add('tool-clear');
  f.service.decide(f.admin,'opensource',{id:row().id,status:'보류'},{session:'browser-3',expiresAt:tool.expiresAt});
  assert.deepEqual(f.store.get(COLLECTED_KINDS.snapshot,'deciders').sessions.map(s=>s.hash).sort(),['browser-3',`s-${f.admin.id}`].sort());
});

test('clearing removes the decision document, so cleared rows never count toward the per-section limit (GPT collected-backend c GA3)',t=>{
  const f=fixture(t);
  const rows=[row(),row({id:'hf:x/y',title:'y',url:'https://huggingface.co/x/y'})];
  push(f,'opensource',rows);
  f.service.decide(f.admin,'opensource',{id:rows[0].id,status:'보류'});
  f.service.decide(f.admin,'opensource',{id:rows[0].id,status:''});
  assert.equal(f.store.all(COLLECTED_KINDS.decision).length,0);
  assert.equal(f.service.decide(f.admin,'opensource',{id:rows[1].id,status:'써 봄'}).rows[1].decision.status,'써 봄');
  // 상태 값이 없거나 빈 꼴의 문서(앞 모델의 지우기 · events 문서)는 판단으로 읽지 않는다 — 요약 · 화면 · PC 답 · 상한(GPT collected-backend d GA1 · GA4)
  f.store.put(COLLECTED_KINDS.decision,'opensource:legacy-a',{section:'opensource',id:rows[0].id,status:''});
  f.store.put(COLLECTED_KINDS.decision,'opensource:legacy-b',{section:'opensource',id:rows[0].id,events:[{session:'x',status:'안 씀'}]});
  assert.equal(f.service.sections(f.admin).sections.find(s=>s.section==='opensource').undecided,1);
  assert.equal(f.service.view(f.admin,'opensource',{session:'v',expiresAt:new Date(Date.parse(f.iso())+86400000).toISOString()}).rows[0].decision,null);
  f.advance(1000);
  assert.deepEqual(push(f,'opensource',rows).decisions,[{id:rows[1].id,status:'써 봄'}]);
  f.store.remove(COLLECTED_KINDS.decision,'opensource:legacy-a');f.store.remove(COLLECTED_KINDS.decision,'opensource:legacy-b');
  // 판 밖으로 나간 줄의 판단도 지우기로 지울 수 있다
  f.advance(1000);push(f,'opensource',[]);
  f.service.decide(f.admin,'opensource',{id:rows[1].id,status:''});
  assert.equal(f.store.all(COLLECTED_KINDS.decision).length,0);
});

test('a board with the same time but other content is refused, so replaying an earlier board cannot overwrite (GPT collected-backend GA2)',t=>{
  const f=fixture(t);
  const at=f.iso();
  assert.equal(push(f,'opensource',[row()],at).stored,true);
  const other=row({id:'hf:x/y',title:'y',url:'https://huggingface.co/x/y'});
  assert.equal(push(f,'opensource',[other],at).stored,false);
  assert.equal(push(f,'opensource',[row()],at).changed,false);
  assert.deepEqual(f.service.view(f.admin,'opensource').rows.map(r=>r.id),[row().id]);
});

test('ids with lone surrogates and days that do not exist are refused (GPT collected-backend GA3 · GA4)',t=>{
  const f=fixture(t);
  assert.throws(()=>collectedRow(row({id:'a\uD800'})),{code:'SYNK_COLLECTED_INVALID'});
  assert.throws(()=>collectedRow(row({title:'x\uDFFF'})),{code:'SYNK_COLLECTED_INVALID'});
  assert.throws(()=>collectedRow(row({collectedAt:'2026-02-30'})),{code:'SYNK_COLLECTED_INVALID'});
  assert.throws(()=>push(f,'opensource',[],'2026-02-30T00:00:00Z'),{code:'SYNK_COLLECTED_INVALID'});
  assert.equal(collectedRow(row({collectedAt:'2028-02-29'})).collectedAt,'2028-02-29');
});

function routeHarness(t){
  const f=fixture(t);
  const sessions=new Map([['admin',{hash:'h-admin',user:f.admin,body:{csrfToken:'csrf-admin'}}],['member',{hash:'h-member',user:f.member,body:{csrfToken:'csrf-member'}}],['robot',{hash:'h-robot',user:f.robot,body:{csrfToken:'csrf-robot'}}]]);
  let revokeDuringBody=false;
  const session=req=>sessions.get(req.who)||null;
  const body=async (req,limits)=>{req.limits=limits;if(revokeDuringBody)sessions.delete(req.who);return req.payload;};
  const sent=[];const send=(res,status,payload)=>{sent.push({status,payload});};
  const routes=createCollectedRoutes({service:f.service,body,send,session,origin:ORIGIN});
  const call=async({who='admin',method='GET',path='/api/collected',search='',headers={},payload}={})=>{
    const res={headers:{},setHeader(k,v){this.headers[k]=v;}};
    const req={who,method,headers:{origin:ORIGIN,'x-csrf-token':sessions.get(who)?.body.csrfToken,'sec-fetch-site':'same-origin',...headers},payload};
    try{const handled=await routes(req,res,{url:new URL(path+search,ORIGIN),demoRequest:headers['x-synk-demo']==='1'});return {handled,...sent.at(-1),cache:res.headers['Cache-Control'],limits:req.limits};}
    catch(error){return {error};}
  };
  return {f,call,revoke:()=>{revokeDuringBody=true;}};
}

test('routes ask for an admin session and refuse demo, queries, unknown sections and wrong methods',async t=>{
  const {call}=routeHarness(t);
  assert.equal((await call({path:'/api/collected-production'})).handled,false);
  assert.equal((await call({path:'/api/other'})).handled,false);
  assert.equal((await call({who:'nobody'})).error.status,401);
  assert.equal((await call({who:'member'})).error.status,403);
  assert.equal((await call({headers:{'x-synk-demo':'1'}})).error.code,'SYNK_COLLECTED_DEMO');
  assert.equal((await call({path:'/api/collected/design',search:'?kind=design'})).error.status,400);
  assert.equal((await call({method:'POST'})).error.status,405);
  assert.equal((await call({path:'/api/collected/design/decision'})).error.status,405);
  assert.equal((await call({path:'/api/collected/trends'})).error.status,404);
  assert.equal((await call({path:'/api/collected/design/delete',method:'POST'})).error.status,404);
  assert.equal((await call({headers:{'content-length':'5'}})).error.status,400);
  const ok=await call();assert.equal(ok.status,200);assert.equal(ok.cache,'no-store');assert.equal(ok.payload.sections.length,3);
  const one=await call({path:'/api/collected/design'});assert.equal(one.payload.section,'design');
});

test('posts need the same origin and session CSRF token, bodies are capped, and a session lost while reading is refused',async t=>{
  const {f,call,revoke}=routeHarness(t);
  const payload={version:1,generatedAt:f.iso(),rows:[row()]};
  assert.equal((await call({method:'POST',path:'/api/collected/opensource/snapshot',headers:{origin:'https://evil.example'},payload})).error.code,'SYNK_COLLECTED_CSRF');
  assert.equal((await call({method:'POST',path:'/api/collected/opensource/snapshot',headers:{'x-csrf-token':'wrong'},payload})).error.code,'SYNK_COLLECTED_CSRF');
  const stored=await call({who:'robot',method:'POST',path:'/api/collected/opensource/snapshot',payload});
  assert.equal(stored.status,200);assert.equal(stored.payload.stored,true);assert.equal(stored.limits.maxBytes,COLLECTED_LIMITS.bytes);
  // 올린 세션(h-robot)은 판단을 쓰지 못한다
  assert.equal((await call({who:'robot',method:'POST',path:'/api/collected/opensource/decision',payload:{id:row().id,status:'안 씀'}})).error.code,'SYNK_COLLECTED_PUSHER');
  // 판단은 브라우저가 붙이는 Sec-Fetch-Site: same-origin이 있어야 한다 — 본문을 읽기 전에 거절한다(GPT collected-backend d GA5)
  for(const site of [undefined,'none','cross-site','same-site']){
    const refused=await call({method:'POST',path:'/api/collected/opensource/decision',headers:{'sec-fetch-site':site},payload:{id:row().id,status:'안 씀'}});
    assert.equal(refused.error.code,'SYNK_COLLECTED_BROWSER',String(site));assert.equal(refused.limits,undefined);
  }
  // 올리기는 이 머리말과 상관없다(PC 도구는 보내지 않는다)
  assert.equal((await call({who:'robot',method:'POST',path:'/api/collected/opensource/snapshot',headers:{'sec-fetch-site':undefined},payload})).status,200);
  const decided=await call({method:'POST',path:'/api/collected/opensource/decision',payload:{id:row().id,status:'써 볼 것'}});
  assert.equal(decided.payload.rows[0].decision.status,'써 볼 것');assert.equal(decided.limits.maxBytes,4000);
  revoke();
  assert.equal((await call({method:'POST',path:'/api/collected/opensource/decision',payload:{id:row().id,status:''}})).error.status,401);
  assert.equal(f.store.all(COLLECTED_KINDS.decision).length,1,'the decision survives the refused clear');
  const bare=routeHarness(t);
  const noToken=createCollectedRoutes({service:bare.f.service,body:async req=>req.payload,send:()=>{},session:()=>({hash:'h',user:bare.f.admin,body:{}}),origin:ORIGIN});
  await assert.rejects(noToken({method:'POST',headers:{origin:ORIGIN},payload:{id:'x',status:''}},{setHeader(){}},{url:new URL('/api/collected/design/decision',ORIGIN)}),{code:'SYNK_COLLECTED_CSRF'});
  const noOrigin=createCollectedRoutes({service:bare.f.service,body:async req=>req.payload,send:()=>{},session:()=>({hash:'h',user:bare.f.admin,body:{csrfToken:'c'}}),origin:undefined});
  await assert.rejects(noOrigin({method:'POST',headers:{'x-csrf-token':'c'},payload:{id:'x',status:''}},{setHeader(){}},{url:new URL('/api/collected/design/decision',ORIGIN)}),{code:'SYNK_COLLECTED_CSRF'});
});

test('the real company server serves the collected API to an admin login with its CSRF token',{timeout:65000},async()=>{
  const run=async function(){
    const {default:assert}=await import('node:assert/strict');
    const {mkdtemp,rm}=await import('node:fs/promises'),{tmpdir}=await import('node:os'),{join,dirname,resolve}=await import('node:path');
    const {createServer}=await import('node:net');
    const {createCompanyApp}=await import(process.argv[1]);
    const directory=await mkdtemp(join(tmpdir(),'synk-collected-server-')),probe=createServer();
    await new Promise(done=>probe.listen(0,'127.0.0.1',done));const port=probe.address().port;await new Promise(done=>probe.close(done));
    let app;
    try{
      app=createCompanyApp({dataDir:directory,port,allowTestHost:true,schedule:false,webPushEnabled:false,aiMarketEnabled:false,synkIdentityConfig:null,synkCustomerIdentityConfig:null,teachingConfig:null});
      const password='synthetic-collected-password',user=app.store.createUser({name:'Synthetic operator',email:'collected@example.test',role:'admin',password});
      await app.start();const base='http://127.0.0.1:'+port;
      const login=async()=>{const r=await fetch(base+'/api/login',{method:'POST',headers:{Origin:base,'content-type':'application/json'},body:JSON.stringify({email:user.email,password})});
        assert.equal(r.status,200);return {details:await r.json(),cookie:r.headers.get('set-cookie').split(';')[0]};};
      const call=async(who,path,method='GET',body)=>{
        const r=await fetch(base+path,{method,headers:{Origin:base,Cookie:who.cookie,'content-type':'application/json','x-csrf-token':who.details.csrfToken,...(who.browser?{'Sec-Fetch-Site':'same-origin'}:{})},...(body?{body:JSON.stringify(body)}:{})});
        return {status:r.status,body:await r.json().catch(()=>null)};
      };
      const tool=await login(),person={...await login(),browser:true};
      assert.equal((await call(person,'/api/collected')).body.sections.length,3);
      const item={id:'site:example',title:'Example studio',url:'https://example.test/',source:'Awwwards',collectedAt:'2026-12-02',firstSeenAt:'2026-12-02',
        facts:[{label:'제목 글꼴',value:'Inter 72px 700'}],readme:null,take:{where:'홈 첫 화면',how:'',gain:'',cost:'',risk:''},reviewers:['SOL'],localPath:''};
      const pushed=await call(tool,'/api/collected/design/snapshot','POST',{version:1,generatedAt:new Date().toISOString(),rows:[item]});
      assert.equal(pushed.status,200);assert.equal(pushed.body.stored,true);
      // 올린 세션은 고르지 못하고, 같은 계정의 다른 로그인은 브라우저 화면에서 고른다
      assert.equal((await call(tool,'/api/collected/design/decision','POST',{id:item.id,status:'안 씀'})).status,403);
      // 도구(Node fetch)는 새로 로그인해도 판단을 쓰지 못한다 — 브라우저 머리말이 없다(GPT collected-backend d GA5)
      const fresh=await login();
      const refused=await call(fresh,'/api/collected/design/decision','POST',{id:item.id,status:'안 씀'});
      assert.equal(refused.status,403);assert.equal(refused.body.code,'SYNK_COLLECTED_BROWSER');
      const decided=await call(person,'/api/collected/design/decision','POST',{id:item.id,status:'써 볼 것'});
      assert.equal(decided.status,200);assert.equal(decided.body.rows[0].decision.status,'써 볼 것');
      assert.equal((await call(person,'/api/collected/design?x=1')).status,400);
      // 실제 본문 판독기가 판단 본문 상한(4,000바이트)을 지킨다 — 상한을 넘으면 칸 검사(400) 전에 413이다(GPT collected-backend GA5 · 다시 GA2)
      const pad=n=>({id:item.id,status:'보류',pad:'x'.repeat(n)});
      const padBase=JSON.stringify(pad(0)).length;
      // 글자 상한 2,000자와 바이트 상한 4,000바이트 둘 다 본다(라우트가 준 값 그대로)
      assert.equal((await call(person,'/api/collected/design/decision','POST',pad(2001-padBase))).status,413);
      assert.equal((await call(person,'/api/collected/design/decision','POST',pad(1990-padBase))).status,400);
      assert.equal((await call(person,'/api/collected/design/decision','POST',{id:item.id,status:'보류',pad:'가'.repeat(1340)})).status,413);
      assert.equal((await call(person,'/api/collected/design')).body.rows[0].decision.status,'써 볼 것');
      console.log('collected api verified');
    }finally{
      await app?.stop();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));assert.ok(directory.includes('synk-collected-server-'));
      await rm(directory,{recursive:true,force:true});
    }
  };
  const {execFile}=await import('node:child_process'),{promisify}=await import('node:util');
  const result=await promisify(execFile)(process.execPath,['--input-type=module','-e','('+run.toString()+')()',new URL('./server.mjs',import.meta.url).href],{encoding:'utf8',timeout:60000,maxBuffer:1024*1024});
  assert.match(result.stdout,/collected api verified/);
});

test('the real session check drops a pushing login that ended or never existed, and keeps a live one (카본 collected-backend 끝판 A1)',t=>{
  const directory=mkdtempSync(join(tmpdir(),'synk-collected-alive-')),store=new Store(directory);
  t.after(()=>{store.close();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));rmSync(directory,{recursive:true,force:true});});
  // 세션 확인 함수를 바꿔 끼우지 않는다 — 서버 토큰 표를 읽는 storeSessionAlive가 돈다
  const service=createCollectedService({store});
  const robot=store.createUser({email:'robot@example.test',name:'Automation',role:'admin'});
  const until=new Date(Date.now()+3600000).toISOString();
  const ended=store.mint('session',robot.id,{},60),live=store.mint('session',robot.id,{},60),next=store.mint('session',robot.id,{},60);
  const board=()=>({version:1,generatedAt:new Date().toISOString(),rows:[]});
  // 살아 있는 세션을 먼저 올린다 — 「최근 둘만 남기기」 같은 회귀가 이 시험을 통과하지 못하게(GPT collected-backend-p2 GA2)
  service.snapshot(robot,'design',board(),{session:hash(live),expiresAt:until});
  service.snapshot(robot,'design',board(),{session:hash(ended),expiresAt:until});
  const listed=()=>store.get(COLLECTED_KINDS.snapshot,'pushers').sessions.map(item=>item.hash).sort();
  // 끝내기 전에는 그 세션이 목록에 있다
  assert.deepEqual(listed(),[hash(live),hash(ended)].sort());
  store.consume(ended,'session');
  service.snapshot(robot,'design',board(),{session:'never-logged-in',expiresAt:until});
  // 등록할 때 끝난 로그인은 빠진다(토큰 표에 없는 세션도 저 자신은 이번 등록으로 들어간다)
  assert.deepEqual(listed(),[hash(live),'never-logged-in'].sort());
  service.snapshot(robot,'design',board(),{session:hash(next),expiresAt:until});
  // 다음 등록 때 토큰 표에 없는 세션도 빠지고, 살아 있는 둘만 남는다
  assert.deepEqual(store.get(COLLECTED_KINDS.snapshot,'pushers').sessions.map(item=>item.hash).sort(),[hash(live),hash(next)].sort());
});
