import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {Store} from './store.mjs';
import {createTipSharesService,tipRow,tipLink,tipIntakeLink,TIP_SHARE_KINDS,TIP_SHARE_LIMITS} from './tip-shares.mjs';
import {createTipShareRoutes} from './tip-share-routes.mjs';

const ORIGIN='https://workspace.example.test';
function fixture(t){
  const directory=mkdtempSync(join(tmpdir(),'synk-tips-')),store=new Store(directory);
  let now=Date.parse('2026-11-16T05:00:00.000Z');
  // 시험에서는 서버 토큰 표 대신 끝난 세션(로그아웃 · 만료)을 dead에 적는다.
  const dead=new Set();
  const raw=createTipSharesService({store,clock:()=>new Date(now).toISOString(),sessionAlive:hash=>!dead.has(hash)});
  const ctxOf=user=>({session:`s-${user?.id||'none'}`,expiresAt:new Date(now+7*24*3600000).toISOString()});
  const service={...raw,workspace:(user,ctx)=>raw.workspace(user,ctx??ctxOf(user))};
  for(const name of ['decide','cancel','intake','cancelIntake','sync','syncIntakes','snapshot'])service[name]=(user,input,ctx)=>raw[name](user,input,ctx??ctxOf(user));
  const admin=store.createUser({email:'admin@example.test',name:'Admin',role:'admin'}),robot=store.createUser({email:'robot@example.test',name:'Automation',role:'admin'}),member=store.createUser({email:'member@example.test',name:'Member',role:'member'});
  t.after(()=>{store.close();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));rmSync(directory,{recursive:true,force:true});});
  return {store,service,admin,robot,member,dead,advance:ms=>{now+=ms;},iso:()=>new Date(now).toISOString()};
}
const row=(overrides={})=>({row:52,postId:'DfoqrQ7yf3k',sharedAt:'2026-11-16 10:12',url:'https://www.instagram.com/reel/DfoqrQ7yf3k/',summary:'포인트 색 하나로 사이트가 살아나는 전후',kind:'디자인 참고',target:'홈페이지',verdict:'시안',note:'채운 단추 하나에만 포인트 색',status:'새로',stage:'시안 나옴',stageNote:'',draft:{url:'https://claude.ai/artifact/abc'},...overrides});
// 자료는 자동화 계정(robot)이 올리고, 고르기는 사람 관리자(admin)가 한다.
const snapshot=(f,rows,results=[],generatedAt=f.iso())=>f.service.snapshot(f.robot,{version:1,generatedAt,rows,results});
const claim=f=>{f.advance(91000);return f.service.sync(f.robot,{version:1});};

test('row validation keeps only http(s) links, known values and bounded text',()=>{
  assert.deepEqual(tipRow(row()).draft,{url:'https://claude.ai/artifact/abc'});
  assert.equal(tipLink(''),'');
  for(const bad of ['javascript:alert(1)','data:text/html,x','ftp://example.test/x','https://user:pw@example.test/','not a url'])assert.throws(()=>tipLink(bad),{code:'SYNK_TIP_INVALID'});
  assert.throws(()=>tipRow(row({status:'시험 중'})),{code:'SYNK_TIP_INVALID'});
  assert.throws(()=>tipRow(row({stage:'시안 대기'})),{code:'SYNK_TIP_INVALID'});
  assert.throws(()=>tipRow(row({stage:'시안 나옴',draft:null})),{code:'SYNK_TIP_INVALID'},'a shown draft needs a link');
  assert.throws(()=>tipRow(row({verdict:'기록',stage:'시안 차례',draft:null})),{code:'SYNK_TIP_INVALID'});
  assert.throws(()=>tipRow(row({stageNote:'두\n줄'})),{code:'SYNK_TIP_INVALID'});
  assert.throws(()=>tipRow(row({verdict:'지금'})),{code:'SYNK_TIP_INVALID'});
  assert.throws(()=>tipRow(row({summary:'가'.repeat(TIP_SHARE_LIMITS.summary+1)})),{code:'SYNK_TIP_INVALID'});
  assert.throws(()=>tipRow(row({target:'홈\n페이지'})),{code:'SYNK_TIP_INVALID'});
  assert.throws(()=>tipRow(row({note:'a\u0007b'})),{code:'SYNK_TIP_INVALID'});
  assert.throws(()=>tipRow(row({postId:'../x'})),{code:'SYNK_TIP_INVALID'});
  assert.throws(()=>tipRow(row({row:1})),{code:'SYNK_TIP_INVALID'});
  assert.throws(()=>tipRow({...row(),memo:'유호님 메모'}),{code:'SYNK_TIP_INVALID'});
  assert.throws(()=>tipRow(row({verdict:'기록',stage:'기록'})),{code:'SYNK_TIP_INVALID'},'only a 시안 row carries a draft');
  assert.deepEqual(tipRow(row({draft:{text:'.tmp/시안/포인트색.html'}})).draft,{text:'.tmp/시안/포인트색.html'});
  assert.throws(()=>tipRow(row({draft:{url:'https://a.test/',text:'x'}})),{code:'SYNK_TIP_INVALID'});
});

test('only admins read or write, and a member never sees ledger rows',t=>{
  const f=fixture(t);
  assert.throws(()=>f.service.workspace(f.member),{status:403,code:'SYNK_TIP_ADMIN'});
  assert.throws(()=>f.service.workspace(null),{status:401});
  assert.throws(()=>f.service.snapshot(f.member,{version:1,generatedAt:f.iso(),rows:[],results:[]}),{status:403});
  assert.throws(()=>f.service.sync(f.member,{version:1}),{status:403});
  assert.deepEqual(f.service.workspace(f.admin),{ready:false,generatedAt:null,receivedAt:null,canDecide:false,canShare:true,waiting:0,rows:[],intakes:[],intakeHistory:[]});
});

test('snapshot stores rows newest first, counts decidable drafts and keeps the content when only the time changes',t=>{
  const f=fixture(t);
  const rows=[row({row:40,verdict:'기록',stage:'기록',draft:null,note:'가져올 것'}),row(),row({row:41,verdict:'기각',stage:'기각',draft:null,note:'이미 있는 기능'}),row({row:50,stage:'적용함'}),row({row:51,status:'적용 중',stage:'적용 중'}),row({row:53,draft:null,stage:'시안 만드는 중'}),row({row:54,draft:null,stage:'시안 차례'})];
  assert.deepEqual(snapshot(f,rows),{stored:true,changed:true,settled:0,open:0});
  const view=f.service.workspace(f.admin);
  assert.deepEqual(view.rows.map(r=>r.row),[54,53,52,51,50,41,40]);
  assert.deepEqual(view.rows.filter(r=>r.decidable).map(r=>r.row),[52]);
  assert.equal(view.waiting,1);
  f.advance(300000);
  assert.equal(snapshot(f,rows).changed,false);
  assert.equal(f.service.workspace(f.admin).receivedAt,f.iso());
});

test('an older snapshot never replaces a newer one, but its results still settle requests',t=>{
  const f=fixture(t);
  const early=f.iso();f.advance(60000);
  snapshot(f,[row()]);
  f.service.decide(f.admin,{row:52,postId:'DfoqrQ7yf3k',to:'적용 중'});
  const [request]=claim(f).requests;
  const result=snapshot(f,[row({summary:'늦게 읽은 판'})],[{id:request.id,outcome:'applied',current:'적용 중'}],early);
  assert.deepEqual(result,{stored:false,changed:false,settled:1,open:0});
  assert.equal(f.service.workspace(f.admin).rows[0].summary,row().summary);
});

test('a decision needs a decidable row, the same post id and no open request',t=>{
  const f=fixture(t);
  assert.throws(()=>f.service.decide(f.admin,{row:52,postId:'DfoqrQ7yf3k',to:'적용 중'}),{status:409,code:'SYNK_TIP_ROW_CHANGED'});
  snapshot(f,[row(),row({row:51,status:'적용 중',stage:'적용 중'}),row({row:50,verdict:'기록',stage:'기록',draft:null})]);
  assert.throws(()=>f.service.decide(f.admin,{row:52,postId:'other',to:'적용 중'}),{status:409,code:'SYNK_TIP_ROW_CHANGED'});
  assert.throws(()=>f.service.decide(f.admin,{row:51,postId:'DfoqrQ7yf3k',to:'버림'}),{status:409,code:'SYNK_TIP_NOT_DECIDABLE'});
  assert.throws(()=>f.service.decide(f.admin,{row:50,postId:'DfoqrQ7yf3k',to:'버림'}),{status:409,code:'SYNK_TIP_NOT_DECIDABLE'});
  assert.throws(()=>f.service.decide(f.admin,{row:52,postId:'DfoqrQ7yf3k',to:'적용함'}),{code:'SYNK_TIP_INVALID'});
  assert.throws(()=>f.service.decide(f.admin,{row:52,postId:'DfoqrQ7yf3k',to:'버림',extra:1}),{code:'SYNK_TIP_INVALID'});
  const view=f.service.decide(f.admin,{row:52,postId:'DfoqrQ7yf3k',to:'버림'});
  assert.deepEqual(view.rows.find(r=>r.row===52).pending,{to:'버림',requestedAt:f.iso(),claimed:false});
  assert.equal(view.waiting,0);
  assert.throws(()=>f.service.decide(f.admin,{row:52,postId:'DfoqrQ7yf3k',to:'적용 중'}),{status:409,code:'SYNK_TIP_ALREADY_DECIDED'});
});

test('undo works until the PC claims the request, and claimed requests come back until settled',t=>{
  const f=fixture(t);
  snapshot(f,[row()]);
  f.service.decide(f.admin,{row:52,postId:'DfoqrQ7yf3k',to:'적용 중'});
  assert.equal(f.service.cancel(f.admin,{row:52,postId:'DfoqrQ7yf3k'}).rows[0].pending,null);
  assert.throws(()=>f.service.cancel(f.admin,{row:52,postId:'DfoqrQ7yf3k'}),{status:404,code:'SYNK_TIP_NO_REQUEST'});
  f.service.decide(f.admin,{row:52,postId:'DfoqrQ7yf3k',to:'적용 중'});
  assert.deepEqual(f.service.sync(f.robot,{version:1}).requests,[],'a fresh request waits 90 seconds so it can still be undone');
  const first=claim(f);
  assert.deepEqual(first.requests.map(({row,postId,from,to})=>({row,postId,from,to})),[{row:52,postId:'DfoqrQ7yf3k',from:'새로',to:'적용 중'}]);
  assert.throws(()=>f.service.cancel(f.admin,{row:52,postId:'DfoqrQ7yf3k'}),{status:409,code:'SYNK_TIP_CLAIMED'});
  assert.equal(f.service.workspace(f.admin).rows[0].pending.claimed,true);
  // 앞 회차가 결과를 못 돌려주고 끝나면 다음 회차가 같은 요청을 다시 받는다.
  assert.deepEqual(f.service.sync(f.robot,{version:1}).requests.map(r=>r.id),first.requests.map(r=>r.id));
  assert.deepEqual(snapshot(f,[row({status:'적용 중',stage:'적용 중'})],[{id:first.requests[0].id,outcome:'applied',current:'적용 중'}]),{stored:true,changed:true,settled:1,open:0});
  const after=f.service.workspace(f.admin).rows[0];
  assert.equal(after.status,'적용 중');assert.equal(after.pending,null);assert.equal(after.decidable,false);
  assert.deepEqual(after.decision,{to:'적용 중',requestedAt:first.requests[0].requestedAt,outcome:'applied'});
});

test('requests on rows that left 새로 are cleared, unclaimed ones too, and rows missing from the snapshot keep theirs',t=>{
  const f=fixture(t);
  snapshot(f,[row(),row({row:60,postId:'A'}),row({row:61,postId:'B'})]);
  for(const [r,postId] of [[52,'DfoqrQ7yf3k'],[60,'A'],[61,'B']])f.service.decide(f.admin,{row:r,postId,to:'적용 중'});
  // 52행은 사람이 장부에서 버림으로 바꿨고, 60행은 판에서 빠졌고(새 줄이 늘어 300줄 밖으로 밀렸을 수 있다), 61행은 그대로다.
  const result=snapshot(f,[row({status:'버림',stage:'버림'}),row({row:61,postId:'B'})]);
  assert.equal(result.settled,1);assert.equal(result.open,2);
  assert.deepEqual(f.store.all(TIP_SHARE_KINDS.request).map(r=>r.row).sort(),[60,61]);
  assert.equal(f.store.get(TIP_SHARE_KINDS.decision,'52').outcome,'conflict');
  // 판 밖의 60행 요청도 PC가 가져가 장부에 쓰고, 그 결과로 정리된다.
  const claimed=claim(f);assert.deepEqual(claimed.requests.map(r=>r.row).sort(),[60,61]);
  const sixty=claimed.requests.find(r=>r.row===60);
  assert.equal(snapshot(f,[row({status:'버림',stage:'버림'}),row({row:61,postId:'B'})],[{id:sixty.id,outcome:'applied',current:'적용 중'}]).settled,1);
  assert.equal(f.store.get(TIP_SHARE_KINDS.decision,'60').outcome,'applied');
});

test('lists that earlier versions kept by account no longer block that account (the founder account the PC tool shares)',t=>{
  const f=fixture(t);
  snapshot(f,[row()]);
  // 11-17 운영 꼴: 앞 판이 PC 도구의 계정(유호님이 로그인하시는 계정)을 계정 목록과 스냅숏 안 칸에 올렸다.
  const old=f.store.get(TIP_SHARE_KINDS.snapshot,'snapshot');
  f.store.put(TIP_SHARE_KINDS.snapshot,'pushers',{ids:[f.admin.id]});f.store.put(TIP_SHARE_KINDS.snapshot,'snapshot',{...old,pushers:[f.admin.id]});
  const browser={session:'s-founder-browser',expiresAt:new Date(Date.parse(f.iso())+7*24*3600000).toISOString()};
  assert.equal(f.service.workspace(f.admin,browser).canDecide,true);
  assert.equal(f.service.decide(f.admin,{row:52,postId:'DfoqrQ7yf3k',to:'적용 중'},browser).rows[0].pending.to,'적용 중');
  // 다음 회차가 올리면 옛 계정 목록은 세션 목록으로 바뀐다.
  snapshot(f,[row()]);
  assert.equal(Object.hasOwn(f.store.get(TIP_SHARE_KINDS.snapshot,'pushers'),'ids'),false);
  assert.deepEqual(f.store.get(TIP_SHARE_KINDS.snapshot,'pushers').sessions.map(s=>s.hash),[`s-${f.robot.id}`]);
});

test('the pushing session cannot undo a choice, and choices it made before it pushed are dropped',t=>{
  const f=fixture(t);
  snapshot(f,[row()]);
  f.service.decide(f.admin,{row:52,postId:'DfoqrQ7yf3k',to:'적용 중'});
  assert.throws(()=>f.service.cancel(f.robot,{row:52,postId:'DfoqrQ7yf3k'}),{status:403,code:'SYNK_TIP_PUSHER'});
  assert.equal(f.store.all(TIP_SHARE_KINDS.request).length,1);
  f.service.cancel(f.admin,{row:52,postId:'DfoqrQ7yf3k'});
  // 아직 sync · snapshot을 부르지 않은 새 자동화 세션이 먼저 고르고, 90초 뒤 같은 세션의 sync로 스스로 가져가려 한다.
  const fresh=f.store.createUser({email:'fresh-robot@example.test',name:'New automation',role:'admin'});
  f.service.decide(fresh,{row:52,postId:'DfoqrQ7yf3k',to:'적용 중'});
  f.advance(91000);
  assert.deepEqual(f.service.sync(fresh,{version:1}).requests,[],'its own earlier choice is not handed to it');
  assert.equal(f.store.all(TIP_SHARE_KINDS.request).length,0);
  assert.equal(f.service.workspace(f.admin).rows[0].decidable,true);
});

test('a request left on a moved row does not block the row that now has that number',t=>{
  const f=fixture(t);
  snapshot(f,[row()]);
  f.service.decide(f.admin,{row:52,postId:'DfoqrQ7yf3k',to:'버림'});
  // 장부에서 줄이 지워져 52행에 다른 게시물이 올라왔다. 옛 요청은 PC가 정리할 때까지 남는다.
  snapshot(f,[row({postId:'Other1'})]);
  assert.equal(f.store.all(TIP_SHARE_KINDS.request).length,1);
  const view=f.service.workspace(f.admin).rows[0];assert.equal(view.pending,null);assert.equal(view.decidable,true);
  assert.equal(f.service.decide(f.admin,{row:52,postId:'Other1',to:'적용 중'}).rows[0].pending.to,'적용 중');
});

test('a row without a post id is never decidable',t=>{
  const f=fixture(t);
  snapshot(f,[row({postId:''})]);
  const view=f.service.workspace(f.admin);
  assert.equal(view.rows[0].decidable,false);assert.equal(view.waiting,0);
  assert.throws(()=>f.service.decide(f.admin,{row:52,postId:'',to:'적용 중'}),{code:'SYNK_TIP_NOT_DECIDABLE'});
  assert.equal(f.store.all(TIP_SHARE_KINDS.request).length,0);
});

test('snapshot input rejects duplicates, future times, unknown results and oversized lists',t=>{
  const f=fixture(t);
  assert.throws(()=>snapshot(f,[row(),row()]),{code:'SYNK_TIP_INVALID'});
  assert.throws(()=>snapshot(f,[row()],[],new Date(Date.parse(f.iso())+10*60000).toISOString()),{code:'SYNK_TIP_INVALID'});
  assert.throws(()=>snapshot(f,[row()],[{id:'x',outcome:'applied'}]),{code:'SYNK_TIP_INVALID'});
  assert.throws(()=>snapshot(f,[row()],[{id:'00000000-0000-4000-8000-000000000000',outcome:'done'}]),{code:'SYNK_TIP_INVALID'});
  assert.throws(()=>snapshot(f,Array.from({length:TIP_SHARE_LIMITS.rows+1},(_,i)=>row({row:i+2}))),{code:'SYNK_TIP_INVALID'});
  assert.throws(()=>f.service.snapshot(f.admin,{version:2,generatedAt:f.iso(),rows:[],results:[]}),{code:'SYNK_TIP_INVALID'});
  assert.throws(()=>f.service.sync(f.robot,{}),{code:'SYNK_TIP_INVALID'});
  assert.deepEqual(snapshot(f,[row()],[{id:'00000000-0000-4000-8000-000000000000',outcome:'conflict',current:'버림'}]).settled,0,'unknown ids are ignored');
});

test('the session that pushes ledger rows can never approve a draft, while the same account in a browser can',t=>{
  const f=fixture(t);
  snapshot(f,[row()]);
  assert.equal(f.service.workspace(f.robot).canDecide,false);assert.equal(f.service.workspace(f.admin).canDecide,true);
  assert.throws(()=>f.service.decide(f.robot,{row:52,postId:'DfoqrQ7yf3k',to:'적용 중'}),{status:403,code:'SYNK_TIP_PUSHER'});
  // 동기만 부른 계정도 같다(줄을 올리기 전에 요청을 가져가는 첫 단계).
  const other=f.store.createUser({email:'other@example.test',name:'Other',role:'admin'});
  f.service.sync(other,{version:1});
  assert.throws(()=>f.service.decide(other,{row:52,postId:'DfoqrQ7yf3k',to:'버림'}),{code:'SYNK_TIP_PUSHER'});
  assert.equal(f.service.decide(f.admin,{row:52,postId:'DfoqrQ7yf3k',to:'버림'}).rows[0].pending.to,'버림');
  f.service.cancel(f.admin,{row:52,postId:'DfoqrQ7yf3k'});
  // PC 도구와 유호님이 같은 계정을 쓴다: 도구가 올린 세션은 막히고, 같은 계정의 브라우저 세션은 고를 수 있다.
  const until=new Date(Date.parse(f.iso())+7*24*3600000).toISOString();
  const tool={session:'s-tool-run',expiresAt:until},browser={session:'s-browser',expiresAt:until};
  f.service.snapshot(f.admin,{version:1,generatedAt:f.iso(),rows:[row()],results:[]},tool);
  assert.equal(f.service.workspace(f.admin,tool).canDecide,false);
  assert.throws(()=>f.service.decide(f.admin,{row:52,postId:'DfoqrQ7yf3k',to:'적용 중'},tool),{status:403,code:'SYNK_TIP_PUSHER'});
  assert.equal(f.service.workspace(f.admin,browser).canDecide,true);
  f.service.decide(f.admin,{row:52,postId:'DfoqrQ7yf3k',to:'적용 중'},browser);
  f.advance(91000);
  assert.deepEqual(f.service.sync(f.admin,{version:1},tool).requests.map(r=>r.to),['적용 중'],'a choice made in the browser session is handed to the tool session of the same account');
  // 세션이 없거나 비어 있으면 고르지도 올리지도 못한다.
  assert.throws(()=>f.service.decide(f.admin,{row:52,postId:'DfoqrQ7yf3k',to:'버림'},{session:''}),{status:401,code:'SYNK_TIP_LOGIN'});
  assert.throws(()=>f.service.sync(f.admin,{version:1},{}),{status:401,code:'SYNK_TIP_LOGIN'});
  assert.equal(f.service.workspace(f.admin,{}).canDecide,false);
});

test('a live pushing session is never pushed out, ended ones are dropped, and too many live ones stop new runs',t=>{
  const f=fixture(t);
  const ctx=(name,days=7)=>({session:name,expiresAt:new Date(Date.parse(f.iso())+days*24*3600000).toISOString()});
  snapshot(f,[row()]);
  // 로그아웃에 실패해 살아남은 도구 세션(leaked)은 그 뒤 회차가 아무리 많아도 목록에서 밀려나지 않는다(GPT GA1).
  f.service.sync(f.robot,{version:1},ctx('leaked'));
  // 도구는 회차 끝에 로그아웃한다. 끝난 세션은 다음 등록 때 빠져 목록이 작게 남는다.
  for(let i=0;i<60;i++){f.advance(300000);f.service.sync(f.robot,{version:1},ctx(`run-${i}`));f.dead.add(`run-${i}`);}
  const kept=f.store.get(TIP_SHARE_KINDS.snapshot,'pushers').sessions.map(s=>s.hash);
  assert.deepEqual(kept,[`s-${f.robot.id}`,'leaked','run-59']);
  assert.equal(f.service.workspace(f.robot,ctx('leaked')).canDecide,false);
  assert.throws(()=>f.service.decide(f.robot,{row:52,postId:'DfoqrQ7yf3k',to:'적용 중'},ctx('leaked')),{status:403,code:'SYNK_TIP_PUSHER'});
  // 살아 있는 세션이 상한에 이르면 새 세션은 거절하고(막는 쪽으로 멈춘다), 이미 오른 세션은 계속 돈다.
  f.dead.add(`s-${f.robot.id}`);f.dead.add('leaked');f.dead.add('run-59');
  for(let i=0;i<TIP_SHARE_LIMITS.pushers;i++)f.service.sync(f.robot,{version:1},ctx(`live-${i}`));
  assert.throws(()=>f.service.sync(f.robot,{version:1},ctx('one-more')),{status:403,code:'SYNK_TIP_PUSHERS_FULL'});
  assert.throws(()=>f.service.snapshot(f.robot,{version:1,generatedAt:f.iso(),rows:[row()],results:[]},ctx('one-more')),{status:403,code:'SYNK_TIP_PUSHERS_FULL'});
  assert.equal(f.service.sync(f.robot,{version:1},ctx('live-0')).requests.length,0);
  for(let i=0;i<TIP_SHARE_LIMITS.pushers;i++)f.dead.add(`live-${i}`);
  // 세션이 끝난 뒤(서버의 세션 만료)나 8일이 지나면 목록에서 빠진다.
  f.service.sync(f.robot,{version:1},ctx('short',1));
  assert.equal(f.service.workspace(f.robot,ctx('short')).canDecide,false);
  f.advance(25*3600000);
  assert.equal(f.service.workspace(f.robot,ctx('short')).canDecide,true);
  f.service.sync(f.robot,{version:1},ctx('long',30));
  f.advance(9*24*3600000);
  assert.equal(f.service.workspace(f.robot,ctx('long')).canDecide,true);
});

// 경로: 로그인 · 관리자 · 데모 · 쿼리 · 출처 · CSRF · 본문 뒤 세션 다시 보기
function routeHarness(t){
  const f=fixture(t);
  const sessions=new Map([['admin',{hash:'h-admin',user:f.admin,body:{csrfToken:'csrf-admin'}}],['member',{hash:'h-member',user:f.member,body:{csrfToken:'csrf-member'}}],['robot',{hash:'h-robot',user:f.robot,body:{csrfToken:'csrf-robot'}}],['robot-browser',{hash:'h-robot-browser',user:f.robot,body:{csrfToken:'csrf-robot-browser'}}]]);
  let revokeDuringBody=false;
  const session=req=>sessions.get(req.who)||null;
  const body=async req=>{if(revokeDuringBody)sessions.delete(req.who);return req.payload;};
  const sent=[];const send=(res,status,payload)=>{sent.push({status,payload});};
  const routes=createTipShareRoutes({service:f.service,body,send,session,origin:ORIGIN});
  const call=async({who='admin',method='GET',path='/api/tip-shares',search='',headers={},payload}={})=>{
    const res={headers:{},setHeader(k,v){this.headers[k]=v;}};
    const req={who,method,headers:{origin:ORIGIN,'x-csrf-token':sessions.get(who)?.body.csrfToken,...headers},payload};
    try{const handled=await routes(req,res,{url:new URL(path+search,ORIGIN),demoRequest:headers['x-synk-demo']==='1'});return {handled,...sent.at(-1),cache:res.headers['Cache-Control']};}
    catch(error){return {error};}
  };
  return {f,call,revoke:()=>{revokeDuringBody=true;}};
}

test('routes ask for an admin session and refuse demo, queries and wrong methods',async t=>{
  const {call}=routeHarness(t);
  assert.equal((await call({path:'/api/other'})).handled,false);
  assert.equal((await call({who:'nobody'})).error.status,401);
  assert.equal((await call({who:'member'})).error.status,403);
  assert.equal((await call({headers:{'x-synk-demo':'1'}})).error.code,'SYNK_TIP_DEMO');
  assert.equal((await call({search:'?limit=5'})).error.status,400);
  assert.equal((await call({method:'POST'})).error.status,405);
  assert.equal((await call({path:'/api/tip-shares/decision'})).error.status,405);
  assert.equal((await call({method:'POST',path:'/api/tip-shares/nope'})).error.status,404);
  const ok=await call();assert.equal(ok.status,200);assert.equal(ok.cache,'no-store');assert.equal(ok.payload.ready,false);
});

test('posts need the same origin and the session CSRF token, and a session lost while reading the body is refused',async t=>{
  const {f,call,revoke}=routeHarness(t);
  const payload={version:1,generatedAt:f.iso(),rows:[row()],results:[]};
  assert.equal((await call({method:'POST',path:'/api/tip-shares/snapshot',headers:{origin:'https://evil.example'},payload})).error.code,'SYNK_TIP_CSRF');
  assert.equal((await call({method:'POST',path:'/api/tip-shares/snapshot',headers:{'x-csrf-token':'wrong'},payload})).error.code,'SYNK_TIP_CSRF');
  const stored=await call({who:'robot',method:'POST',path:'/api/tip-shares/snapshot',payload});
  assert.equal(stored.status,200);assert.equal(stored.payload.stored,true);
  const decided=await call({method:'POST',path:'/api/tip-shares/decision',payload:{row:52,postId:'DfoqrQ7yf3k',to:'적용 중'}});
  assert.equal(decided.payload.rows[0].pending.to,'적용 중');
  revoke();
  assert.equal((await call({method:'POST',path:'/api/tip-shares/decision/cancel',payload:{row:52,postId:'DfoqrQ7yf3k'}})).error.status,401);
  assert.equal(f.store.all(TIP_SHARE_KINDS.request).length,1,'the request survives the refused undo');
  // 세션에 CSRF 토큰이 없으면 머리에 토큰을 빼도 같아지지 않는다.
  const bare=routeHarness(t);
  const noToken=createTipShareRoutes({service:bare.f.service,body:async req=>req.payload,send:()=>{},session:()=>({hash:'h',user:bare.f.admin,body:{}}),origin:ORIGIN});
  await assert.rejects(noToken({method:'POST',headers:{origin:ORIGIN},payload:{row:52,postId:'DfoqrQ7yf3k'}},{setHeader(){}},{url:new URL('/api/tip-shares/decision/cancel',ORIGIN)}),{code:'SYNK_TIP_CSRF'});
  const noOrigin=createTipShareRoutes({service:bare.f.service,body:async req=>req.payload,send:()=>{},session:()=>({hash:'h',user:bare.f.admin,body:{csrfToken:'c'}}),origin:undefined});
  await assert.rejects(noOrigin({method:'POST',headers:{'x-csrf-token':'c'},payload:{row:52,postId:'DfoqrQ7yf3k'}},{setHeader(){}},{url:new URL('/api/tip-shares/decision/cancel',ORIGIN)}),{code:'SYNK_TIP_CSRF'});
});

test('routes hand the calling session to the service, so the account the PC tool uses can still choose from a browser',async t=>{
  const {f,call}=routeHarness(t);
  const payload={version:1,generatedAt:f.iso(),rows:[row()],results:[]};
  assert.equal((await call({who:'robot',method:'POST',path:'/api/tip-shares/snapshot',payload})).status,200);
  assert.equal((await call({who:'robot'})).payload.canDecide,false);
  assert.equal((await call({who:'robot',method:'POST',path:'/api/tip-shares/decision',payload:{row:52,postId:'DfoqrQ7yf3k',to:'적용 중'}})).error.code,'SYNK_TIP_PUSHER');
  assert.equal((await call({who:'robot-browser'})).payload.canDecide,true);
  assert.equal((await call({who:'robot-browser',method:'POST',path:'/api/tip-shares/decision',payload:{row:52,postId:'DfoqrQ7yf3k',to:'적용 중'}})).payload.rows[0].pending.to,'적용 중');
});

// ── 링크 직접 공유 (2026-12-01 · Fable 설계 검토 반영) ──

test('intake URL validation restricts to https Instagram/YouTube without port or auth, and normalizes while preserving watch?v and img_index',()=>{
  for(const bad of [
    '',
    '   ',
    'http://www.instagram.com/reel/AbCdEfGh123/',
    'https://localhost/reel/AbCdEfGh123/',
    'https://127.0.0.1/reel/AbCdEfGh123/',
    'https://169.254.169.254/latest/meta-data',
    'https://www.instagram.com:8443/reel/AbCdEfGh123/',
    'https://user:pass@www.instagram.com/reel/AbCdEfGh123/',
    'https://evil.example/reel/AbCdEfGh123/',
    'https://instagram.com.evil.example/reel/AbCdEfGh123/',
    'https://www.instagram.com/',
    'https://www.youtube.com/watch',
    'https://www.instagram.com/reel/'+'a'.repeat(1001),
    'https://www.instagram.com/reel/AbCd12\n34/',
    'https://www.instagram.com/reels/audio/1234567890/',
    'https://www.instagram.com/share/reel/',
  ]){
    assert.throws(()=>tipIntakeLink(bad),{code:'SYNK_TIP_INVALID'},`should reject: ${bad}`);
  }
  const ig1=tipIntakeLink('https://instagram.com/reels/DfoqrQ7yf3k/?igsh=abc&utm_source=ig_web&img_index=3');
  assert.deepEqual(ig1,{url:'https://www.instagram.com/reel/DfoqrQ7yf3k/?img_index=3',key:'ig:DfoqrQ7yf3k',postId:'DfoqrQ7yf3k'});
  const igUser=tipIntakeLink('https://www.instagram.com/synk.official/p/DfoqrQ7yf3k/?igsh=xyz');
  assert.equal(igUser.key,ig1.key);assert.equal(igUser.url,'https://www.instagram.com/p/DfoqrQ7yf3k/');
  const igShare=tipIntakeLink('https://www.instagram.com/share/reel/BA1234567/?igsh=zz&img_index=2');
  assert.deepEqual(igShare,{url:'https://www.instagram.com/share/reel/BA1234567/?img_index=2',key:'ig-share:BA1234567',postId:'BA1234567'});
  const ytWatch=tipIntakeLink('https://m.youtube.com/watch?v=dQw4w9WgXcQ&si=track&t=12');
  const ytShort=tipIntakeLink('https://www.youtube.com/shorts/dQw4w9WgXcQ?feature=share');
  const ytBe=tipIntakeLink('https://youtu.be/dQw4w9WgXcQ?si=abc&t=1m30s');
  const ytEmbedNoEnd=tipIntakeLink('https://www.youtube.com/embed/dQw4w9WgXcQ?start=15');
  assert.equal(ytWatch.url,'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=12','preserves YouTube timestamp t=12 (GPT GA3)');
  assert.equal(ytShort.url,'https://www.youtube.com/shorts/dQw4w9WgXcQ');
  assert.equal(ytBe.url,'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m30s');
  assert.equal(ytEmbedNoEnd.url,'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=15');
  // /embed/에 end가 있으면 watch?v=에서 유지되지 않고 no-referrer 새 탭에서 YouTube 오류 153이 나므로 거절한다(GPT r2 GA3·GA4).
  assert.throws(()=>tipIntakeLink('https://www.youtube.com/embed/dQw4w9WgXcQ?start=15&end=25&rel=0'),{status:400,code:'SYNK_TIP_INVALID'});
  assert.throws(()=>tipIntakeLink('https://www.youtube.com/embed/dQw4w9WgXcQ?t=1m30s&end=120'),{status:400,code:'SYNK_TIP_INVALID'});
  // 기존 장부 행 중복 판정(allowHttp:true)에서는 /embed/...&end=도 yt:<id> 키를 뽑는다.
  assert.equal(tipIntakeLink('https://www.youtube.com/embed/dQw4w9WgXcQ?start=15&end=25','url',{allowHttp:true}).key,'yt:dQw4w9WgXcQ');
  assert.equal(ytWatch.key,'yt:dQw4w9WgXcQ');
  assert.equal(ytShort.key,ytWatch.key);
  assert.equal(ytBe.key,ytWatch.key);
  assert.equal(ytEmbedNoEnd.key,ytWatch.key);
});

test('intake rejects duplicates in open queue or snapshot rows, allows retry after failed history, and caps at 30',t=>{
  const f=fixture(t);
  snapshot(f,[
    row({row:52,postId:'DfoqrQ7yf3k',url:'https://www.instagram.com/reel/DfoqrQ7yf3k/'}),
    row({row:53,postId:'ResolvedIg1',url:'https://www.instagram.com/share/reel/OpaqueShare1/'}),
    row({row:54,postId:'YtOverlap99',url:'https://www.instagram.com/share/reel/OpaqueShare2/'}),
  ]);
  // 이미 스냅숏에 있는 게시물은 다른 쿼리/변형 주소여도 409 중복.
  assert.throws(()=>f.service.intake(f.admin,{url:'https://instagram.com/reels/DfoqrQ7yf3k/?igsh=new'}),{status:409,code:'SYNK_TIP_INTAKE_DUPLICATE'});
  // 인스타 공유 주소 줄에 리다이렉트 뒤 숏코드가 postId로 저장돼 있으면 일반 인스타 주소 중복도 잡는다(Fable CA2).
  assert.throws(()=>f.service.intake(f.admin,{url:'https://www.instagram.com/reel/ResolvedIg1/'}),{status:409,code:'SYNK_TIP_INTAKE_DUPLICATE'});
  // 인스타 공유 주소 줄에 우연히 같은 postId가 들어 있어도 유튜브 접수는 교차 충돌로 막지 않는다(GPT GA5).
  const ytCross=f.service.intake(f.admin,{url:'https://www.youtube.com/watch?v=YtOverlap99'});
  assert.equal(ytCross.intakes.length,1);
  f.service.cancelIntake(f.admin,{id:ytCross.intakes[0].id});
  // 같은 ID라도 플랫폼이 다르면(유튜브 vs 인스타) 스냅숏 중복으로 오인하지 않는다.
  const ytSameId=f.service.intake(f.admin,{url:'https://youtu.be/DfoqrQ7yf3k'});
  assert.equal(ytSameId.intakes.length,1);
  // 열린 접수 중복은 409.
  assert.throws(()=>f.service.intake(f.admin,{url:'https://www.youtube.com/watch?v=DfoqrQ7yf3k'}),{status:409,code:'SYNK_TIP_INTAKE_DUPLICATE'});
  // 수거 → 실패 정산 뒤에는 같은 주소를 다시 보낼 수 있다.
  f.advance(16000);
  const [claimed]=f.service.syncIntakes(f.robot,{version:1}).intakes;
  f.service.snapshot(f.robot,{version:1,generatedAt:f.iso(),rows:[row()],results:[],intakeResults:[{id:claimed.id,outcome:'failed',note:'비공개',claimToken:claimed.claimToken}]});
  const retried=f.service.intake(f.admin,{url:'https://www.youtube.com/watch?v=DfoqrQ7yf3k',memo:'재시도'});
  assert.equal(retried.intakes.length,1);
  assert.equal(retried.intakes[0].memo,'재시도');
  assert.equal(Object.hasOwn(retried.intakes[0],'createdSession'),false,'createdSession is never leaked in workspace GET');
  // 30건까지 받고 31번째는 409 FULL.
  for(let i=1;i<TIP_SHARE_LIMITS.intakes;i++)f.service.intake(f.admin,{url:`https://www.instagram.com/p/PostId${String(i).padStart(4,'0')}/`});
  assert.equal(f.service.workspace(f.admin).intakes.length,TIP_SHARE_LIMITS.intakes);
  assert.throws(()=>f.service.intake(f.admin,{url:'https://www.instagram.com/p/Overflow31/'}),{status:409,code:'SYNK_TIP_INTAKES_FULL'});
});

test('pusher session cannot intake or cancel, its pre-sync intakes are dropped, while browser session of same account can share even before first snapshot',t=>{
  const f=fixture(t);
  const until=new Date(Date.parse(f.iso())+7*24*3600000).toISOString();
  const tool={session:'s-tool-only',expiresAt:until},browser={session:'s-human-browser',expiresAt:until};
  // 첫 스냅숏 전에도 사람 세션은 canShare=true, canDecide=false.
  const pre=f.service.workspace(f.admin,browser);
  assert.equal(pre.ready,false);assert.equal(pre.canDecide,false);assert.equal(pre.canShare,true);
  const created=f.service.intake(f.admin,{url:'https://www.instagram.com/reel/PreSnap123/',memo:'첫 공유'},browser);
  assert.equal(created.intakes.length,1);
  // 등록 전 도구 세션이 미리 올린 미수거 접수는 /sync 호출 시 삭제되고 사람 세션 접수만 남는다(Fable CA1).
  f.service.intake(f.admin,{url:'https://www.instagram.com/reel/PreToolSync1/'},tool);
  assert.equal(f.service.workspace(f.admin,browser).intakes.length,2);
  // 도구가 한 번 sync를 부른 세션은 그 뒤 intake / cancelIntake 모두 403.
  f.service.sync(f.admin,{version:1},tool);
  assert.deepEqual(f.service.workspace(f.admin,browser).intakes.map(i=>i.url),['https://www.instagram.com/reel/PreSnap123/'],'sync removes pre-sync intakes created by pusher session');
  assert.equal(f.service.workspace(f.admin,tool).canShare,false);
  assert.throws(()=>f.service.intake(f.admin,{url:'https://www.instagram.com/reel/ByTool123/'},tool),{status:403,code:'SYNK_TIP_PUSHER'});
  assert.throws(()=>f.service.cancelIntake(f.admin,{id:created.intakes[0].id},tool),{status:403,code:'SYNK_TIP_PUSHER'});
  // 등록 전 새 도구 세션이 미리 올린 접수는 syncIntakes가 스스로 가져가지 않고 지운다.
  const rogue={session:'s-rogue-tool',expiresAt:until};
  f.service.intake(f.admin,{url:'https://www.instagram.com/reel/Rogue1234/'},rogue);
  f.advance(20000);
  const synced=f.service.syncIntakes(f.admin,{version:1},rogue);
  assert.deepEqual(synced.intakes.map(i=>i.url),['https://www.instagram.com/reel/PreSnap123/']);
  assert.equal(Object.hasOwn(synced.intakes[0],'createdSession'),false);
});

test('old PC calling /sync never claims intakes; syncIntakes enforces 15s grace, batch 2, 5m lease, claimToken, and immutable settled history',t=>{
  const f=fixture(t);
  const a=f.service.intake(f.admin,{url:'https://www.instagram.com/reel/BatchA001/'}).intakes[0];
  f.advance(1000);
  const b=f.service.intake(f.admin,{url:'https://www.instagram.com/reel/BatchB002/'}).intakes[0];
  f.advance(1000);
  const c=f.service.intake(f.admin,{url:'https://www.instagram.com/reel/BatchC003/'}).intakes[0];
  // 15초 전에는 아무것도 수거되지 않는다.
  assert.deepEqual(f.service.syncIntakes(f.robot,{version:1}).intakes,[]);
  // 미수거 건 취소는 성공하고, 없는 ID 취소는 404.
  f.service.cancelIntake(f.admin,{id:c.id});
  assert.throws(()=>f.service.cancelIntake(f.admin,{id:c.id}),{status:404,code:'SYNK_TIP_NO_INTAKE'});
  // 다시 C를 넣고 16초 뒤 구형 PC의 /sync 호출: 접수를 수거하지 않으므로 취소 가능 상태가 유지된다(GPT TIP-03).
  f.advance(1000);
  const c2=f.service.intake(f.admin,{url:'https://www.instagram.com/reel/BatchC003/'}).intakes[0];
  f.advance(16000);
  const legacySync=f.service.sync(f.robot,{version:1});
  assert.equal(Object.hasOwn(legacySync,'intakes'),false);
  assert.equal(f.service.workspace(f.admin).intakes.every(i=>!i.claimed),true,'legacy /sync never claims intakes');
  // 신형 PC의 /sync/intakes 호출: 회차당 2건(A, B)만 수거되고 C2는 미수거로 남아 취소 가능.
  const batch1=f.service.syncIntakes(f.robot,{version:1}).intakes;
  assert.equal(batch1.length,TIP_SHARE_LIMITS.intakeBatch);
  assert.deepEqual(batch1.map(i=>i.id),[a.id,b.id]);
  assert.ok(batch1[0].claimToken&&batch1[1].claimToken);
  // 임대 5분 안에는 두 번째 워커가 같은 A·B를 중복 수거하지 않는다.
  assert.throws(()=>f.service.cancelIntake(f.admin,{id:a.id}),{status:409,code:'SYNK_TIP_INTAKE_CLAIMED'});
  f.service.cancelIntake(f.admin,{id:c2.id});
  assert.deepEqual(f.service.syncIntakes(f.robot,{version:1}).intakes,[]);
  // 5분 임대 뒤 재수거하면 새 claimToken이 발급되고(1번 슬롯도 교대), 옛 토큰의 실패 결과는 무시된다(GPT TIP-08 · GA1).
  f.advance(TIP_SHARE_LIMITS.intakeReclaimAfterMs+1000);
  const batch2=f.service.syncIntakes(f.robot,{version:1}).intakes;
  assert.deepEqual(batch2.map(i=>i.id),[b.id,a.id],'reclaim rotates second slot to first slot');
  const bClaim=batch2[0],aClaim=batch2[1];
  assert.notEqual(aClaim.claimToken,batch1[0].claimToken);
  f.service.snapshot(f.robot,{version:1,generatedAt:f.iso(),rows:[row()],results:[],intakeResults:[{id:a.id,outcome:'failed',note:'옛 워커 실패',claimToken:batch1[0].claimToken}]});
  assert.equal(f.service.workspace(f.admin).intakes.some(i=>i.id===a.id),true,'stale claimToken cannot settle active intake');
  // 유효한 토큰으로 B를 added 확정하면, 그 뒤 늦게 온 실패 결과는 확정된 added 이력을 덮어쓰지 못한다(GPT TIP-08).
  f.service.snapshot(f.robot,{version:1,generatedAt:f.iso(),rows:[row()],results:[],intakeResults:[{id:b.id,outcome:'added',row:77,claimToken:bClaim.claimToken}]});
  f.service.snapshot(f.robot,{version:1,generatedAt:f.iso(),rows:[row()],results:[],intakeResults:[{id:b.id,outcome:'failed',note:'늦은 실패',claimToken:bClaim.claimToken}]});
  const settledB=f.service.workspace(f.admin).intakeHistory.find(h=>h.id===b.id);
  assert.equal(settledB.outcome,'added');assert.equal(settledB.row,77);
  // 60분 경과: A는 서버 만료(expired:true)로 failed 이력이 되고, 유효한 claimToken의 늦은 added는 만료 이력만 갱신한다.
  f.advance(TIP_SHARE_LIMITS.intakeClaimExpireMs+1000);
  const expiredView=f.service.workspace(f.admin);
  assert.equal(expiredView.intakes.length,0);
  assert.equal(expiredView.intakeHistory.find(h=>h.id===a.id).outcome,'failed');
  f.service.snapshot(f.robot,{version:1,generatedAt:f.iso(),rows:[row()],results:[],intakeResults:[{id:a.id,outcome:'added',row:88,claimToken:aClaim.claimToken}]});
  const settledA=f.service.workspace(f.admin).intakeHistory.find(h=>h.id===a.id);
  assert.equal(settledA.outcome,'added');assert.equal(settledA.row,88);assert.equal(settledA.note,'');
});

test('snapshot keeps backward compatibility without intakeResults, rejects invalid intakeResults atomically, and settles intakes even on stale snapshots',t=>{
  const f=fixture(t);
  const early=f.iso();
  f.advance(60000);
  snapshot(f,[row()]);
  const item=f.service.intake(f.admin,{url:'https://www.instagram.com/reel/StaleSettle1/'}).intakes[0];
  f.advance(16000);
  const [claimed]=f.service.syncIntakes(f.robot,{version:1}).intakes;
  // 잘못된 intakeResults는 400이고 트랜잭션 전에 막혀 열린 접수가 그대로 남는다.
  assert.throws(()=>f.service.snapshot(f.robot,{version:1,generatedAt:f.iso(),rows:[row()],results:[],intakeResults:[{id:claimed.id,outcome:'bogus'}]}),{status:400,code:'SYNK_TIP_INVALID'});
  assert.throws(()=>f.service.snapshot(f.robot,{version:1,generatedAt:f.iso(),rows:[row()],results:[],intakeResults:[{id:claimed.id,outcome:'added',extra:1}]}),{status:400,code:'SYNK_TIP_INVALID'});
  assert.throws(()=>f.service.snapshot(f.robot,{version:1,generatedAt:f.iso(),rows:[row()],results:[],intakeResults:[{id:claimed.id,outcome:'failed',note:'두\n줄'}]}),{status:400,code:'SYNK_TIP_INVALID'});
  assert.equal(f.service.workspace(f.admin).intakes.length,1);
  // 늦은 판(stale)이라도 intakeResults는 정산되고 스냅숏 줄은 덮어쓰지 않는다.
  const staleRes=f.service.snapshot(f.robot,{version:1,generatedAt:early,rows:[row({summary:'옛 판'})],results:[],intakeResults:[{id:claimed.id,outcome:'added',row:99,claimToken:claimed.claimToken}]});
  assert.equal(staleRes.stored,false);
  const view=f.service.workspace(f.admin);
  assert.equal(view.rows[0].summary,row().summary);
  assert.equal(view.intakes.length,0);
  assert.equal(view.intakeHistory[0].outcome,'added');
  assert.equal(view.intakeHistory[0].row,99);
});

test('intakeHistory prunes entries older than 24h and keeps at most 20 recent items',t=>{
  const f=fixture(t);
  // 25건을 차례대로 접수 · 수거 · 정산.
  for(let i=0;i<25;i++){
    const created=f.service.intake(f.admin,{url:`https://www.instagram.com/p/Hist${String(i).padStart(4,'0')}/`}).intakes[0];
    f.advance(16000);
    const [claimed]=f.service.syncIntakes(f.robot,{version:1}).intakes;
    f.service.snapshot(f.robot,{version:1,generatedAt:f.iso(),rows:[row()],results:[],intakeResults:[{id:created.id,outcome:'added',row:100+i,claimToken:claimed.claimToken}]});
  }
  const view20=f.service.workspace(f.admin);
  assert.equal(view20.intakeHistory.length,TIP_SHARE_LIMITS.intakeHistory);
  assert.equal(f.store.all(TIP_SHARE_KINDS.intakeHistory).length,TIP_SHARE_LIMITS.intakeHistory,'DB actually prunes history over 20 (Fable CA5)');
  assert.equal(view20.intakeHistory[0].row,124);
  // 24시간 지난 뒤 정기 동기화가 돌면 만료 이동이 없어도 DB 이력 문서가 실제로 삭제된다(GPT GA5 · Fable CA5).
  f.advance(TIP_SHARE_LIMITS.intakeHistoryTtlMs+1000);
  f.service.sync(f.robot,{version:1});
  assert.equal(f.store.all(TIP_SHARE_KINDS.intakeHistory).length,0,'regular sync removes 24h expired history documents from DB');
  assert.equal(f.service.workspace(f.admin).intakeHistory.length,0);
});

test('intake, intake/cancel, and sync/intakes routes enforce CSRF, 4000B body cap, and post-body session recheck',async t=>{
  const f=fixture(t);
  const sessions=new Map([['admin',{hash:'h-admin',user:f.admin,body:{csrfToken:'csrf-admin'}}],['robot',{hash:'h-robot',user:f.robot,body:{csrfToken:'csrf-robot'}}]]);
  let revokeDuringBody=false;
  const seenLimits=[];
  const routes=createTipShareRoutes({
    service:f.service,
    body:async(req,limits)=>{seenLimits.push(limits);if(revokeDuringBody)sessions.delete(req.who);return req.payload;},
    send:(res,status,payload)=>{res.sent={status,payload};},
    session:req=>sessions.get(req.who)||null,
    origin:ORIGIN,
  });
  const call=async({who='admin',path,headers={},payload}={})=>{
    const res={headers:{},setHeader(k,v){this.headers[k]=v;}};
    const req={who,method:'POST',headers:{origin:ORIGIN,'x-csrf-token':sessions.get(who)?.body.csrfToken,...headers},payload};
    try{await routes(req,res,{url:new URL(path,ORIGIN)});return res.sent;}catch(error){return {error};}
  };
  assert.equal((await call({path:'/api/tip-shares/intake',headers:{'x-csrf-token':'bad'},payload:{url:'https://youtu.be/dQw4w9WgXcQ'}})).error.code,'SYNK_TIP_CSRF');
  const ok=await call({path:'/api/tip-shares/intake',payload:{url:'https://youtu.be/dQw4w9WgXcQ',memo:'테스트'}});
  assert.equal(ok.status,200);assert.equal(ok.payload.intakes.length,1);
  assert.deepEqual(seenLimits.at(-1),{maxBytes:4000,maxChars:2000});
  const syncOk=await call({who:'robot',path:'/api/tip-shares/sync/intakes',payload:{version:1}});
  assert.equal(syncOk.status,200);assert.deepEqual(seenLimits.at(-1),{maxBytes:4000,maxChars:2000});
  const id=ok.payload.intakes[0].id;
  revokeDuringBody=true;
  const revoked=await call({path:'/api/tip-shares/intake/cancel',payload:{id}});
  assert.equal(revoked.error.status,401);
  assert.deepEqual(seenLimits.at(-1),{maxBytes:4000,maxChars:2000});
  assert.equal(f.store.all(TIP_SHARE_KINDS.intake).length,1,'revoked session never cancels intake');
});

test('TIP-08 R2: legacy tokenless claimed intake is rejected without token and gets fresh token on syncIntakes',t=>{
  const f=fixture(t);
  const id='55555555-5555-4555-8555-555555555555';
  f.store.put(TIP_SHARE_KINDS.intake,id,{id,url:'https://www.instagram.com/reel/LegacyTok/',key:'ig:LegacyTok',postId:'LegacyTok',memo:'',createdAt:f.iso(),createdBy:f.admin.id,createdSession:'s-human',claimedAt:f.iso(),claimedBy:f.robot.id});
  // 토큰 없는 결과로는 정산할 수 없다.
  f.service.snapshot(f.robot,{version:1,generatedAt:f.iso(),rows:[row()],results:[],intakeResults:[{id,outcome:'failed',note:'무토큰'}]});
  assert.equal(f.store.all(TIP_SHARE_KINDS.intake).length,1);
  // syncIntakes가 즉시 새 claimToken을 부여하고 그 토큰으로만 정산된다.
  const [reclaimed]=f.service.syncIntakes(f.robot,{version:1}).intakes;
  assert.equal(reclaimed.id,id);assert.ok(reclaimed.claimToken);
  f.service.snapshot(f.robot,{version:1,generatedAt:f.iso(),rows:[row()],results:[],intakeResults:[{id,outcome:'added',row:80,claimToken:reclaimed.claimToken}]});
  assert.equal(f.store.all(TIP_SHARE_KINDS.intake).length,0);
  assert.equal(f.service.workspace(f.admin).intakeHistory[0].outcome,'added');
});

test('Fable CA1 + GPT GA4: fresh candidates and timed-out reclaimables share batch slots fairly so neither starves',t=>{
  const f=fixture(t);
  const bad1=f.service.intake(f.admin,{url:'https://www.instagram.com/share/reel/BadShare1/'}).intakes.find(i=>i.url.includes('BadShare1'));
  const bad2=f.service.intake(f.admin,{url:'https://www.instagram.com/share/reel/BadShare2/'}).intakes.find(i=>i.url.includes('BadShare2'));
  f.advance(16000);
  assert.equal(f.service.syncIntakes(f.robot,{version:1}).intakes.length,2);
  // 5분 지나 bad1·bad2가 재수거 대상이 됐을 때 신규 2건(good1·good2)이 들어와도 신규 1건 + 재시도 1건을 공정 배정한다(GPT GA4).
  f.advance(TIP_SHARE_LIMITS.intakeReclaimAfterMs+1000);
  const good1=f.service.intake(f.admin,{url:'https://www.youtube.com/watch?v=GoodVideo11'}).intakes.find(i=>i.url.includes('GoodVideo11'));
  f.advance(1000);
  const good2=f.service.intake(f.admin,{url:'https://www.youtube.com/watch?v=GoodVideo22'}).intakes.find(i=>i.url.includes('GoodVideo22'));
  f.advance(16000);
  const nextBatch=f.service.syncIntakes(f.robot,{version:1}).intakes;
  assert.equal(nextBatch.length,2);
  assert.equal(nextBatch[0].id,good1.id,'turn 0 puts new normal link in slot 1 (CA1)');
  assert.equal(nextBatch[1].id,bad2.id,'turn 0 puts previously second retry link ahead of first (GA1)');
  // 다음 회차(5분 뒤)에도 신규가 계속 들어오면 1번 슬롯이 재시도 건으로 교대돼 첫 건이 오래 걸려도 재시도가 굶지 않는다(GPT r3 GA4).
  f.advance(TIP_SHARE_LIMITS.intakeReclaimAfterMs+1000);
  const nextBatch2=f.service.syncIntakes(f.robot,{version:1}).intakes;
  assert.equal(nextBatch2.length,2);
  assert.equal(nextBatch2[0].id,bad1.id,'turn 1 puts oldest retry link in slot 1 so slow first slot never starves retries');
  assert.equal(nextBatch2[1].id,good2.id,'turn 1 keeps new normal link in slot 2');
});

test('GPT GA1: two reclaimed intakes claimed together strictly alternate slot 0 across 5m retries',t=>{
  const f=fixture(t);
  const a=f.service.intake(f.admin,{url:'https://www.instagram.com/reel/AltPairA1/'}).intakes.find(i=>i.url.includes('AltPairA1'));
  f.advance(1000);
  const b=f.service.intake(f.admin,{url:'https://www.instagram.com/reel/AltPairB2/'}).intakes.find(i=>i.url.includes('AltPairB2'));
  f.advance(16000);
  const firstSlots=[];
  for(let run=0;run<10;run++){
    if(run>0)f.advance(TIP_SHARE_LIMITS.intakeReclaimAfterMs);
    const batch=f.service.syncIntakes(f.robot,{version:1}).intakes;
    assert.equal(batch.length,2);
    firstSlots.push(batch[0].id);
  }
  assert.equal(firstSlots.filter(id=>id===a.id).length,5);
  assert.equal(firstSlots.filter(id=>id===b.id).length,5);
  for(let i=1;i<firstSlots.length;i++)assert.notEqual(firstSlots[i],firstSlots[i-1]);
});

test('GPT GA2: no lease is issued under 5m before 60m expiry, and late added clears duplicate re-submitted open intake',t=>{
  const f=fixture(t);
  const first=f.service.intake(f.admin,{url:'https://www.instagram.com/reel/LateLease1/'}).intakes[0];
  f.advance(16000);
  const [c0]=f.service.syncIntakes(f.robot,{version:1}).intakes;
  assert.equal(c0.id,first.id);
  // 첫 수거 55분 뒤(만료까지 딱 5분 남음): 마지막 정상 5분 임대는 발급된다.
  f.advance(55*60000);
  const [c55]=f.service.syncIntakes(f.robot,{version:1}).intakes;
  assert.equal(c55.id,first.id);
  // 59분(만료까지 1분 남음): 만료 직전에는 중도 만료될 새 임대를 발급하지 않는다.
  const f2=fixture(t);
  f2.service.intake(f2.admin,{url:'https://www.instagram.com/reel/Minute59A/'});
  f2.advance(16000);
  f2.service.syncIntakes(f2.robot,{version:1});
  f2.advance(59*60000);
  assert.deepEqual(f2.service.syncIntakes(f2.robot,{version:1}).intakes,[],'refuses doomed lease at minute 59');
  // c55 임대가 60분 10초 뒤 늦게 완료되기 직전 사용자가 같은 링크를 다시 접수한 경우:
  // 1) 옛 판(stale)의 늦은 added는 이력만 갱신하고, 행이 지워진 뒤 다시 보낸 새 접수는 지우지 않는다(GPT r2 GA2).
  f.advance(5*60000+1000);
  const staleAt=f.iso();
  f.advance(60000);
  f.service.snapshot(f.robot,{version:1,generatedAt:f.iso(),rows:[row()],results:[]});
  assert.equal(f.service.workspace(f.admin).intakes.length,0);
  const dup=f.service.intake(f.admin,{url:'https://www.instagram.com/reel/LateLease1/'}).intakes[0];
  assert.notEqual(dup.id,first.id);
  const staleSnap=f.service.snapshot(f.robot,{version:1,generatedAt:staleAt,rows:[row({row:91,postId:'LateLease1',url:'https://www.instagram.com/reel/LateLease1/'})],results:[],intakeResults:[{id:first.id,outcome:'added',row:91,claimToken:c55.claimToken}]});
  assert.equal(staleSnap.stored,false);
  const afterStale=f.service.workspace(f.admin);
  assert.equal(afterStale.intakes.length,1,'stale snapshot never removes re-submitted open intake');
  assert.equal(afterStale.intakeHistory.find(h=>h.id===first.id)?.outcome,'added');
  // 2) 최신 판(!stale)에 해당 행이 살아 있으면 미수거 중복 접수를 duplicate 이력으로 정리한다.
  f.advance(1000);
  f.service.snapshot(f.robot,{version:1,generatedAt:f.iso(),rows:[row({row:91,postId:'LateLease1',url:'https://www.instagram.com/reel/LateLease1/'})],results:[]});
  const after=f.service.workspace(f.admin);
  assert.equal(after.intakes.length,0,'fresh snapshot with live row removes duplicate open intake');
  assert.equal(after.intakeHistory.find(h=>h.id===dup.id)?.outcome,'duplicate');
  assert.equal(after.intakeHistory.find(h=>h.id===dup.id)?.row,91);
  // 3) 인스타 공유 주소(/share/)가 최신 판에서 리다이렉트 숏코드 행으로 반영된 경우도 늦은 added로 미수거 중복 접수를 정리한다.
  const fShare=fixture(t);
  const sh1=fShare.service.intake(fShare.admin,{url:'https://www.instagram.com/share/reel/OpaqueLate1/'}).intakes[0];
  fShare.advance(16000);
  fShare.service.syncIntakes(fShare.robot,{version:1});
  fShare.advance(55*60000);
  const [shClaim]=fShare.service.syncIntakes(fShare.robot,{version:1}).intakes;
  fShare.advance(5*60000+1000);
  const shDup=fShare.service.intake(fShare.admin,{url:'https://www.instagram.com/share/reel/OpaqueLate1/'}).intakes[0];
  fShare.service.snapshot(fShare.robot,{version:1,generatedAt:fShare.iso(),rows:[row({row:95,postId:'ResolvedShort1',url:'https://www.instagram.com/reel/ResolvedShort1/'})],results:[],intakeResults:[{id:sh1.id,outcome:'added',row:95,claimToken:shClaim.claimToken}]});
  const afterShare=fShare.service.workspace(fShare.admin);
  assert.equal(afterShare.intakes.length,0);
  assert.equal(afterShare.intakeHistory.find(h=>h.id===shDup.id)?.outcome,'duplicate');
  assert.equal(afterShare.intakeHistory.find(h=>h.id===shDup.id)?.row,95);
});

test('GPT GA3 + r2 GA1: legacy PC syncing without /sync/intakes fails open intake after 15m, while 25h outage before new PC wake-up never drops intake',t=>{
  // 1) 구형 PC가 /sync · /snapshot만 5분마다 반복: 15분 뒤 실패 이력으로 구형 PC 갱신을 안내하고, 신형 PC 갱신 뒤 다시 보내면 정상 수거.
  const f=fixture(t);
  f.service.sync(f.robot,{version:1});
  f.service.snapshot(f.robot,{version:1,generatedAt:f.iso(),rows:[row()],results:[]});
  const item=f.service.intake(f.admin,{url:'https://www.instagram.com/reel/LegacyStuck1/'}).intakes[0];
  for(let m=5;m<=10;m+=5){
    f.advance(5*60000);
    f.service.sync(f.robot,{version:1});
    f.service.snapshot(f.robot,{version:1,generatedAt:f.iso(),rows:[row()],results:[]});
    assert.equal(f.service.workspace(f.admin).intakes.length,1,`still open at ${m}m`);
  }
  f.advance(5*60000);
  f.service.sync(f.robot,{version:1});
  f.service.snapshot(f.robot,{version:1,generatedAt:f.iso(),rows:[row()],results:[]});
  const stuckView=f.service.workspace(f.admin);
  assert.equal(stuckView.intakes.length,0,'legacy PC no longer leaves intake silently stuck');
  const hist=stuckView.intakeHistory.find(h=>h.id===item.id);
  assert.equal(hist?.outcome,'failed');
  assert.match(hist?.note||'',/구형|갱신/);
  // 신형 PC가 /sync/intakes를 호출하면 구형 상태가 해제되고 다시 보낸 링크를 정상 수거한다.
  f.service.syncIntakes(f.robot,{version:1});
  const retry=f.service.intake(f.admin,{url:'https://www.instagram.com/reel/LegacyStuck1/'}).intakes[0];
  f.advance(16000);
  const [claimed]=f.service.syncIntakes(f.robot,{version:1}).intakes;
  assert.equal(claimed.id,retry.id);
  // 2) 구형 PC가 1회 동기화한 직후 링크를 접수하고 25시간 중단 뒤 신형 PC를 켜도 첫 /sync가 접수를 지우지 않고 /sync/intakes가 정상 수거한다(GPT r2 GA1).
  const fGap=fixture(t);
  fGap.service.sync(fGap.robot,{version:1});
  fGap.service.snapshot(fGap.robot,{version:1,generatedAt:fGap.iso(),rows:[row()],results:[]});
  const gapItem=fGap.service.intake(fGap.admin,{url:'https://www.instagram.com/reel/Gap25Hour1/'}).intakes[0];
  fGap.advance(25*3600000);
  fGap.service.sync(fGap.robot,{version:1});
  assert.equal(fGap.service.workspace(fGap.admin).intakes.length,1,'first /sync after 25h outage never deletes waiting intake');
  const [gapClaim]=fGap.service.syncIntakes(fGap.robot,{version:1}).intakes;
  assert.equal(gapClaim.id,gapItem.id);
  // 3) PC가 완전히 꺼진 상태(동기화 없음): 40분이 지나도 구형 PC 실패로 오인하지 않고 대기열에 남긴다.
  const fOff=fixture(t);
  fOff.service.sync(fOff.robot,{version:1});
  fOff.service.syncIntakes(fOff.robot,{version:1});
  fOff.service.snapshot(fOff.robot,{version:1,generatedAt:fOff.iso(),rows:[row()],results:[]});
  fOff.service.intake(fOff.admin,{url:'https://www.instagram.com/reel/OfflineWait1/'});
  fOff.advance(40*60000);
  assert.equal(fOff.service.workspace(fOff.admin).intakes.length,1,'offline PC keeps intake waiting');
  // 4) 2시간 꺼져 있던 신형 PC가 깨어나 /sync 뒤 바로 /sync/intakes를 불러도 대기 중인 링크가 지워지지 않고 정상 수거된다.
  fOff.advance(80*60000);
  fOff.service.sync(fOff.robot,{version:1});
  const [wokeClaim]=fOff.service.syncIntakes(fOff.robot,{version:1}).intakes;
  assert.equal(wokeClaim.url,'https://www.instagram.com/reel/OfflineWait1/');
});
