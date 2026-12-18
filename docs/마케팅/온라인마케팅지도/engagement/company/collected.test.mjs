import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync,utimesSync,mkdirSync,symlinkSync,chmodSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {Store,hash} from './store.mjs';
import {createCollectedService,contestMapDoc,collectedRow,collectedLink,collectedPushSource,collectedPushPlace,collectedPushFileDoc,collectedStatusDoc,COLLECTED_PUSH_BUNDLED,COLLECTED_KINDS,COLLECTED_LIMITS,COLLECTED_PUSH_FILE,COLLECTED_PUSH_FILE_BYTES,designMetaOf} from './collected.mjs';
import {createCollectedRoutes} from './collected-routes.mjs';

const ORIGIN='https://workspace.example.test';
// 시험에서만 쓰는 가짜 올리기 토큰(실제 토큰이 아니다)
const TOKEN='synthetic-collect-push-token-for-tests-0001';
const TOKEN_SHA=createHash('sha256').update(TOKEN).digest('hex');
const OTHER_TOKEN='synthetic-collect-push-token-for-tests-0002';
const OTHER_SHA=createHash('sha256').update(OTHER_TOKEN).digest('hex');
const PUSH={tokenSha256:TOKEN_SHA,sections:'contest,content'};
// 칸 일곱(12-18 강사 모집 추가). 이름은 예전 그대로 SIX로 둔다
const SIX=['contest','content','info','benchmark','design','opensource','lecturer'];

function fixture(t,{push}={}){
  const directory=mkdtempSync(join(tmpdir(),'synk-collected-')),store=new Store(directory);
  let now=Date.parse('2026-12-02T05:00:00.000Z');
  const dead=new Set();
  const raw=createCollectedService({store,clock:()=>new Date(now).toISOString(),sessionAlive:hash=>!dead.has(hash),push});
  const ctxOf=user=>({session:`s-${user?.id||'none'}`,expiresAt:new Date(now+7*24*3600000).toISOString()});
  const service={sections:(user,ctx)=>raw.sections(user,ctx??ctxOf(user)),view:(user,section,ctx)=>raw.view(user,section,ctx??ctxOf(user)),
    decide:(user,section,input,ctx)=>raw.decide(user,section,input,ctx??ctxOf(user)),snapshot:(user,section,input,ctx)=>raw.snapshot(user,section,input,ctx??ctxOf(user)),
    contestMap:raw.contestMap,saveContestMap:(user,input,ctx)=>raw.saveContestMap(user,input,ctx??ctxOf(user)),
    pushEnabled:raw.pushEnabled,authenticatePush:raw.authenticatePush,pushBoard:raw.pushBoard,pushDecisions:raw.pushDecisions,pushStatus:raw.pushStatus};
  const admin=store.createUser({email:'admin@example.test',name:'Admin',role:'admin'}),robot=store.createUser({email:'robot@example.test',name:'Automation',role:'admin'}),member=store.createUser({email:'member@example.test',name:'Member',role:'member'});
  t.after(()=>{store.close();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));rmSync(directory,{recursive:true,force:true});});
  return {store,service,admin,robot,member,dead,directory,advance:ms=>{now+=ms;},iso:()=>new Date(now).toISOString()};
}
const row=(overrides={})=>({id:'github:huggingface/smolagents',title:'smolagents',url:'https://github.com/huggingface/smolagents',source:'GitHub 인기',
  collectedAt:'2026-12-02',firstSeenAt:'2026-11-26',facts:[{label:'라이선스',value:'Apache-2.0'},{label:'마지막 올림',value:'2026-11-30'}],
  readme:{quote:'pip install smolagents',url:'https://github.com/huggingface/smolagents#readme',matched:true},
  take:{where:'검수 도구',how:'작은 에이전트 고리로 묶음 검수 시험',gain:'',cost:'반나절',risk:''},reviewers:['카본','SOL'],localPath:'',...overrides});
// 디자인 참고 칸은 지금 제외 목록 번호(expectedExclusionsSeq)를 함께 보내야 판이 커밋된다(공동 템플릿 설계 5.2)
const push=(f,section,rows,generatedAt=f.iso(),who=f.robot)=>f.service.snapshot(who,section,{version:1,generatedAt,rows,...(section==='design'?{expectedExclusionsSeq:designMetaOf(f.store).exclusionsSeq}:{})});
// 2판 줄(수집 서버가 올리는 공모 카드)
const card=(overrides={})=>({id:'contest:k-startup-2027',title:'2027 예비창업패키지',url:'https://www.k-startup.go.kr/notice/1',source:'K-Startup',
  collectedAt:'2026-12-02',firstSeenAt:'2026-12-01',
  facts:[{label:'주최',value:'중소벤처기업부',source:'https://www.k-startup.go.kr/notice/1',check:'확인됨'},{label:'지원금',value:'최대 1억 원',source:'https://www.k-startup.go.kr/notice/1',check:'인용 없음'}],
  readme:null,take:{where:'',how:'',gain:'',cost:'',risk:''},reviewers:[],localPath:'',
  summary:'예비 창업자에게 사업화 자금을 주는 공고예요.',foundBy:['gpt','grok'],deadline:'2026-12-20',
  screen:{status:'pass',reason:'자격이 맞아요',by:'gpt-5.5',at:'2026-12-02T14:00:00+09:00'},
  group:{count:2,others:[{url:'https://www.bizinfo.go.kr/notice/9',source:'기업마당'}]},...overrides});
const board=(f,rows,generatedAt=f.iso())=>({version:2,generatedAt,rows});
const statusDoc=(f,over={})=>({version:1,generatedAt:f.iso(),
  lanes:{gpt:{state:'running',job:'contest-gpt-1030',since:f.iso(),stopReason:null},grok:{state:'idle',job:null,since:null,stopReason:null},docs:{state:'stopped',job:null,since:null,stopReason:'login-expired'}},
  jobs:[{id:'contest-gpt-1030',section:'contest',who:'gpt',scheduledAt:'2026-12-02T01:30:00Z',deadlineAt:'2026-12-02T02:30:00Z',startedAt:'2026-12-02T01:30:05Z',finishedAt:'2026-12-02T01:52:00Z',result:'ok',newCards:3,code:null}],
  quotas:{gpt:{weeklyUsedPct:42.5,at:f.iso()},grok:{billedUsd:0,at:null}},
  screen:{pendingJudge:2,lastRunAt:null},
  outbox:{contest:{pendingSince:null,lastOkAt:f.iso(),failures:0}},
  alerts:[{code:'login-expired',at:f.iso(),detail:'GPT 로그인이 풀렸어요'}],...over});
// 칸마다 한도까지 채운 소식 문서(글자는 UTF-8 세 바이트, contest · content를 맡은 토큰용). 꼴은 맞고 통째 크기만 64KB를 조금 넘는다.
const fullStatusDoc=f=>{
  const fill=n=>'가'.repeat(n),at='2026-12-02T13:59:00.000+09:00',entry={pendingSince:at,lastOkAt:at,failures:COLLECTED_LIMITS.count};
  return statusDoc(f,{generatedAt:at,
    lanes:Object.fromEntries(['gpt','grok','docs'].map(lane=>[lane,{state:'stopped',job:fill(COLLECTED_LIMITS.statusId),since:at,stopReason:fill(COLLECTED_LIMITS.stopReason)}])),
    jobs:Array.from({length:COLLECTED_LIMITS.jobs},(_,i)=>({id:fill(COLLECTED_LIMITS.statusId-3)+String(i).padStart(3,'0'),section:'contest',who:'gpt',scheduledAt:at,deadlineAt:at,startedAt:at,finishedAt:at,result:'ok',newCards:COLLECTED_LIMITS.count,code:fill(COLLECTED_LIMITS.code)})),
    quotas:{gpt:{weeklyUsedPct:0.1234567890123456,at},grok:{billedUsd:0.1234567890123456,at}},screen:{pendingJudge:COLLECTED_LIMITS.count,lastRunAt:at},
    outbox:{contest:entry,content:entry},
    alerts:Array.from({length:COLLECTED_LIMITS.alerts},()=>({code:fill(COLLECTED_LIMITS.code),at,detail:fill(COLLECTED_LIMITS.alertDetail)}))});
};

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
  const empty=f.service.sections(f.admin);
  assert.deepEqual(empty.sections.map(s=>[s.section,s.label,s.ready,s.count,s.undecided]),[['contest','공모전과 지원사업',false,0,0],['content','콘텐츠 소재',false,0,0],['info','정보',false,0,0],
    ['benchmark','벤치마킹',false,0,0],['design','디자인 참고',false,0,0],['opensource','오픈소스와 도구',false,0,0],['lecturer','강사 모집',false,0,0]]);
  assert.equal(empty.status,null,'no collect-server news yet');
  assert.deepEqual(f.service.view(f.admin,'opensource'),{section:'opensource',label:'오픈소스와 도구',ready:false,generatedAt:null,receivedAt:null,canDecide:false,rows:[]});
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
  f.service.snapshot(f.robot,'design',{version:1,generatedAt:f.iso(),rows:[],expectedExclusionsSeq:0},ctx(1));
  assert.equal(f.service.view(f.admin,'design',ctx(1)).canDecide,false);
  // 끝난 세션은 등록 때 빠진다
  f.dead.add('push-1');f.advance(1000);
  f.service.snapshot(f.robot,'design',{version:1,generatedAt:f.iso(),rows:[],expectedExclusionsSeq:0},ctx(2));
  assert.deepEqual(f.store.get(COLLECTED_KINDS.snapshot,'pushers').sessions.map(s=>s.hash),['push-2']);
  // 세션이 8일보다 오래 살아 있어도 8일 동안은 막고 그 뒤에 풀린다(GPT collected-backend GA6)
  const longCtx={session:'push-long',expiresAt:new Date(Date.parse(f.iso())+30*86400000).toISOString()};
  f.service.snapshot(f.robot,'design',{version:1,generatedAt:f.iso(),rows:[],expectedExclusionsSeq:0},longCtx);
  f.advance(COLLECTED_LIMITS.pusherSessionMs-60000);
  assert.equal(f.service.view(f.admin,'design',longCtx).canDecide,false);
  f.advance(120000);
  assert.equal(f.service.view(f.admin,'design',longCtx).canDecide,true);
  f.store.put(COLLECTED_KINDS.snapshot,'pushers',{sessions:Array.from({length:COLLECTED_LIMITS.pushers},(_,i)=>({hash:'live-'+i,until:new Date(Date.parse(f.iso())+86400000).toISOString(),at:f.iso()}))});
  assert.throws(()=>f.service.snapshot(f.robot,'design',{version:1,generatedAt:f.iso(),rows:[],expectedExclusionsSeq:0},ctx(3)),{code:'SYNK_COLLECTED_PUSHERS_FULL'});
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

// ───── 2판 ─────

test('a 1판 board and decisions already on the server read the same, keep their hash, and the PC tool keeps its contract',t=>{
  const f=fixture(t,{push:{tokenSha256:TOKEN_SHA,sections:'design'}});
  // 1판 서버가 남긴 꼴 그대로(버전 1 판 문서와 판단 문서). 해시는 1판 코드가 이 두 줄에 낸 값이다.
  const stored=[row(),{...row({id:'site:example',title:'Example',url:'https://example.test/',facts:[{label:'제목 글꼴',value:'Inter 72px 700'}],readme:null,reviewers:['SOL']})}];
  const V1_HASH='e0079182c67f2e15df373d25da54eb9d8270db910d18ff3df0dd0140283f03d6';
  f.store.put(COLLECTED_KINDS.snapshot,'design',{version:1,section:'design',generatedAt:'2026-12-01T09:00:00.000Z',receivedAt:'2026-12-01T09:00:03.000Z',receivedBy:f.robot.id,contentHash:V1_HASH,rows:stored});
  const keyOf=id=>`design:${createHash('sha256').update(id).digest('hex').slice(0,40)}`;
  f.store.put(COLLECTED_KINDS.decision,keyOf(stored[1].id),{section:'design',id:stored[1].id,status:'써 볼 것',note:'홈 첫 화면에 써 보기',decidedAt:'2026-12-01T10:00:00.000Z',decidedBy:f.admin.id});
  const design=f.service.sections(f.admin).sections.find(s=>s.section==='design');
  assert.deepEqual([design.ready,design.count,design.undecided,design.label],[true,2,1,'디자인 참고']);
  const view=f.service.view(f.admin,'design');
  assert.deepEqual(view.rows.map(r=>r.decision),[null,{status:'써 볼 것',note:'홈 첫 화면에 써 보기',decidedAt:'2026-12-01T10:00:00.000Z'}]);
  assert.deepEqual(view.rows.map(({decision,curation,deleted,...rest})=>rest),stored,'rows come back as they were stored');
  assert.deepEqual(view.rows.map(r=>[r.curation,r.deleted]),[[null,false],[null,false]],'design rows carry the template summary and the deleted flag');
  // 같은 줄을 PC가 다시 올리면(손질 전 꼴 그대로) 해시가 같아 바뀌지 않았다고 본다
  const raw=[row(),row({id:'site:example',title:'  Example  ',url:'https://Example.test',facts:[{label:' 제목 글꼴 ',value:'Inter 72px 700'}],readme:null,reviewers:[' SOL ']})];
  f.advance(1000);
  const again=push(f,'design',raw);
  assert.deepEqual(again,{stored:true,changed:false,decisions:[{id:'site:example',status:'써 볼 것'}],deletedSourceIds:[],skippedSourceIds:[],exclusionsSeq:0},'the PC reply keeps its 1판 shape and adds the full exclusion lists');
  assert.equal(f.store.get(COLLECTED_KINDS.snapshot,'design').contentHash,V1_HASH);
  // 수집 서버 길은 같은 판단을 메모와 함께 읽는다
  assert.deepEqual(f.service.pushDecisions(TOKEN,'design'),{section:'design',decisions:[{id:'site:example',status:'써 볼 것',note:'홈 첫 화면에 써 보기',decidedAt:'2026-12-01T10:00:00.000Z'}]});
  // PC 세션 길은 버전 2 판을 받지 않는다
  assert.throws(()=>f.service.snapshot(f.robot,'design',board(f,[card()])),{code:'SYNK_COLLECTED_INVALID'});
});

test('version 2 rows carry a summary, finders, a deadline, a screen, a group and checked facts; 1판 rows stay as they were',()=>{
  const out=collectedRow(card());
  assert.equal(out.screen.at,'2026-12-02T05:00:00.000Z','an offset time is kept in UTC');
  assert.deepEqual(out.facts[0],{label:'주최',value:'중소벤처기업부',source:'https://www.k-startup.go.kr/notice/1',check:'확인됨'});
  assert.deepEqual(out.group,{count:2,others:[{url:'https://www.bizinfo.go.kr/notice/9',source:'기업마당'}]});
  assert.deepEqual([out.summary,out.foundBy,out.deadline],['예비 창업자에게 사업화 자금을 주는 공고예요.',['gpt','grok'],'2026-12-20']);
  for(const check of ['확인됨','인용 없음','열리지 않음','확인 못 함'])assert.equal(collectedRow(card({facts:[{label:'상금',value:'1억',check}]})).facts[0].check,check);
  // 더한 칸이 없는 줄은 1판과 같은 열쇠만 갖는다
  assert.deepEqual(Object.keys(collectedRow(row())).sort(),['collectedAt','facts','firstSeenAt','id','localPath','readme','reviewers','source','take','title','url']);
  // 버전 1 판의 줄은 2판 칸을 받지 않는다
  for(const extra of [{summary:'x'},{deadline:'2026-12-20'},{foundBy:['gpt']},{screen:card().screen},{group:card().group}])
    assert.throws(()=>collectedRow(row(extra),0,{version:1}),{code:'SYNK_COLLECTED_INVALID'},Object.keys(extra)[0]);
  assert.throws(()=>collectedRow(row({facts:[{label:'a',value:'b',check:'확인됨'}]}),0,{version:1}),{code:'SYNK_COLLECTED_INVALID'});
  // take의 다섯 열쇠는 2판에서도 모두 있어야 한다
  assert.throws(()=>collectedRow(card({take:{where:'',how:'',gain:'',cost:''}})),{code:'SYNK_COLLECTED_INVALID'});
  assert.throws(()=>collectedRow(card({take:undefined})),{code:'SYNK_COLLECTED_INVALID'});
});

test('bad screen states, fact checks, deadlines, links and sizes in version 2 rows are refused',()=>{
  const screen=over=>({screen:{...card().screen,...over}});
  const others=n=>Array.from({length:n},(_,i)=>({url:`https://site${i}.example.test/`,source:'곳'+i}));
  const bad=[
    screen({status:'maybe'}),screen({status:'PASS'}),screen({reason:'두\n줄'}),screen({reason:'x'.repeat(COLLECTED_LIMITS.screenReason+1)}),screen({by:'x'.repeat(COLLECTED_LIMITS.screenBy+1)}),
    screen({at:'2026-12-02 14:00'}),screen({at:'2026-12-02T14:00:00'}),screen({at:'2026-02-30T00:00:00Z'}),screen({at:'2026-12-02T24:00:00Z'}),screen({at:1764651600000}),
    {screen:{status:'pass',reason:'',by:''}},{screen:{...card().screen,extra:1}},{screen:'pass'},
    {facts:[{label:'주최',value:'x',check:'맞음'}]},{facts:[{label:'주최',value:'x',check:''}]},{facts:[{label:'주최',value:'x',source:'javascript:alert(1)'}]},
    {facts:[{label:'주최',value:'x',source:''}]},{facts:[{label:'주최',value:'x',source:'ftp://example.test/a'}]},{facts:[{label:'주최',value:'x',source:'https://u:p@example.test/'}]},
    {deadline:'2026-02-30'},{deadline:'2026-12-1'},{deadline:'2026-12-20T00:00:00Z'},{deadline:''},{deadline:null},
    {summary:'x'.repeat(COLLECTED_LIMITS.summary+1)},{summary:3},
    {foundBy:['a','b','c','d','e']},{foundBy:['x'.repeat(COLLECTED_LIMITS.finder+1)]},{foundBy:['']},{foundBy:'gpt'},
    {group:{count:0,others:[]}},{group:{count:COLLECTED_LIMITS.groupCount+1,others:[]}},{group:{count:1.5,others:[]}},{group:{count:1,others:others(2)}},
    {group:{count:9,others:others(COLLECTED_LIMITS.groupOthers+1)}},{group:{count:2,others:[{url:'data:text/html,x',source:'x'}]}},
    {group:{count:2,others:[{url:'https://a.example.test/',source:'x'.repeat(COLLECTED_LIMITS.source+1)}]}},{group:{count:2}},{group:{count:2,others:[{url:'https://a.example.test/'}]}},
  ];
  for(const over of bad)assert.throws(()=>collectedRow(card(over)),{code:'SYNK_COLLECTED_INVALID'},JSON.stringify(over).slice(0,90));
  // 받는 꼴: 빈 까닭 · 빈 이름의 판정 전, 링크 없이 수만 있는 함께 나온 곳, 선택 칸이 하나도 없는 2판 줄
  assert.equal(collectedRow(card(screen({status:'pending',reason:'',by:''}))).screen.status,'pending');
  assert.deepEqual(collectedRow(card({group:{count:3,others:[]}})).group,{count:3,others:[]});
  const {summary,foundBy,deadline,screen:s,group,...bare}=card();
  assert.equal(collectedRow(bare).summary,undefined);
});

test('「판단 전」 counts rows without a decision that are not filtered or expired',t=>{
  const f=fixture(t,{push:PUSH});
  const at=status=>({screen:{status,reason:'',by:'',at:'2026-12-02T05:00:00Z'}});
  const {screen,...plain}=card({id:'plain'});
  const rows=[card({id:'pass'}),card({id:'pending',...at('pending')}),card({id:'filtered',...at('filtered')}),card({id:'expired',...at('expired')}),plain,card({id:'decided'})];
  f.service.pushBoard(TOKEN,'contest',board(f,rows));
  const undecided=()=>f.service.sections(f.admin).sections.find(s=>s.section==='contest').undecided;
  assert.equal(undecided(),4,'pass, pending, no screen and the not-yet-decided card');
  f.service.decide(f.admin,'contest',{id:'decided',status:'써 볼 것'});
  assert.equal(undecided(),3);
  // 걸러진 카드를 살려도 판단 전 수는 그대로다(처음부터 세지 않았다)
  f.service.decide(f.admin,'contest',{id:'filtered',status:'보류'});
  assert.equal(undecided(),3);
  assert.equal(f.service.sections(f.admin).sections.find(s=>s.section==='contest').count,6);
});

test('a board holds at most 300 rows and the push answers with the standing and the received hash',t=>{
  const f=fixture(t,{push:PUSH});
  const many=n=>Array.from({length:n},(_,i)=>card({id:'contest:'+i}));
  const full=f.service.pushBoard(TOKEN,'contest',board(f,many(COLLECTED_LIMITS.pushRows)));
  assert.deepEqual([full.stored,full.changed,full.contentHash===full.receivedHash],[true,true,true]);
  assert.equal(COLLECTED_LIMITS.pushRows,300);assert.equal(COLLECTED_LIMITS.pushBytes,1500000);
  assert.equal(COLLECTED_LIMITS.rows,200,'PC 1판 한도는 그대로(공모전동기화가 이 값으로 묶는다)');assert.equal(COLLECTED_LIMITS.bytes,1000000);
  assert.throws(()=>f.service.pushBoard(TOKEN,'contest',board(f,many(COLLECTED_LIMITS.pushRows+1))),{code:'SYNK_COLLECTED_INVALID'});
  assert.equal(f.service.view(f.admin,'contest').rows.length,300,'the refused board left the stored one alone');
});

test('once the collect server has pushed a version 2 board, a late version 1 board from a PC session cannot wipe the section (GPT collect-server-backend GA1)',t=>{
  const f=fixture(t,{push:PUSH});
  // 넘기기 전에는 PC 도구가 1판을 올린다
  assert.equal(push(f,'contest',[row({id:'contest:old'})]).stored,true);
  f.advance(1000);
  assert.equal(f.service.pushBoard(TOKEN,'contest',board(f,[card()])).stored,true);
  const standing=f.store.get(COLLECTED_KINDS.snapshot,'contest');
  // 넘기기 전에 시작한 PC 회차가 늦게 끝나 더 늦은 시각의 1판을 보내도 받지 않는다
  f.advance(1000);
  const late={session:'late-pc-run',expiresAt:new Date(Date.parse(f.iso())+86400000).toISOString()};
  assert.throws(()=>f.service.snapshot(f.robot,'contest',{version:1,generatedAt:f.iso(),rows:[row()]},late),{status:403,code:'SYNK_COLLECTED_SERVER_SECTION'});
  assert.deepEqual(f.store.get(COLLECTED_KINDS.snapshot,'contest'),standing,'the version 2 board and its cards stand');
  assert.equal(f.service.view(f.admin,'contest').rows[0].summary,card().summary);
  // 막힌 올리기는 그 세션을 자동화 연결로 등록하지도 않는다
  assert.equal(f.service.view(f.admin,'contest',late).canDecide,true);
  // 2판이 없는 칸은 지금처럼 받는다
  assert.equal(push(f,'design',[row()]).stored,true);
});

function routeHarness(t,{push}={}){
  const f=fixture(t,{push});
  const sessions=new Map([['admin',{hash:'h-admin',user:f.admin,body:{csrfToken:'csrf-admin'}}],['member',{hash:'h-member',user:f.member,body:{csrfToken:'csrf-member'}}],['robot',{hash:'h-robot',user:f.robot,body:{csrfToken:'csrf-robot'}}]]);
  let revokeDuringBody=false,duringBody=null;
  const session=req=>sessions.get(req.who)||null;
  const body=async (req,limits)=>{req.limits=limits;if(revokeDuringBody)sessions.delete(req.who);duringBody?.();return req.payload;};
  // 응답은 그 호출의 res에만 적는다 — 이번 호출이 아무것도 보내지 않았는데 앞 호출의 응답이 비쳐 보이지 않게(GPT collect-server-backend b GB3)
  const send=(res,status,payload)=>{res.sent={status,payload};};
  const routes=createCollectedRoutes({service:f.service,body,send,session,origin:ORIGIN});
  const call=async({who='admin',method='GET',path='/api/collected',search='',headers={},payload}={})=>{
    const res={headers:{},setHeader(k,v){this.headers[k]=v;}};
    const req={who,method,headers:{origin:ORIGIN,'x-csrf-token':sessions.get(who)?.body.csrfToken,'sec-fetch-site':'same-origin',...headers},payload};
    try{const handled=await routes(req,res,{url:new URL(path+search,ORIGIN),demoRequest:headers['x-synk-demo']==='1'});return {handled,...res.sent,cache:res.headers['Cache-Control'],limits:req.limits};}
    catch(error){return {error,limits:req.limits};}
  };
  // 수집 서버의 부름: 세션 없이 Bearer 토큰만(token:null이면 Authorization 없이)
  const token=({method='POST',path,search='',headers={},payload,bearer=TOKEN})=>call({who:'nobody',method,path,search,headers:{...(bearer===null?{}:{authorization:`Bearer ${bearer}`}),...headers},payload});
  return {f,call,token,revoke:()=>{revokeDuringBody=true;},onBody:fn=>{duringBody=fn;}};
}

test('the route harness shows only what the current call sent, so a call that sends nothing never borrows the previous reply (GPT collect-server-backend b GB3)',async t=>{
  const {f,call,token}=routeHarness(t,{push:PUSH});
  assert.equal((await token({path:'/api/collected/contest/push',payload:board(f,[card()])})).status,200);
  const other=await call({path:'/api/other'});
  assert.deepEqual([other.handled,other.status,other.payload],[false,undefined,undefined],'an unhandled path sent nothing');
  assert.equal((await call()).status,200);
});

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
  const ok=await call();assert.equal(ok.status,200);assert.equal(ok.cache,'no-store');assert.deepEqual(ok.payload.sections.map(s=>s.section),SIX);
  const one=await call({path:'/api/collected/design'});assert.equal(one.payload.section,'design');
});

test('posts need the same origin and session CSRF token, bodies are capped, and a session lost while reading is refused',async t=>{
  const {f,call,revoke}=routeHarness(t);
  const payload={version:1,generatedAt:f.iso(),rows:[row()]};
  assert.equal((await call({method:'POST',path:'/api/collected/opensource/snapshot',headers:{origin:'https://evil.example'},payload})).error.code,'SYNK_COLLECTED_CSRF');
  assert.equal((await call({method:'POST',path:'/api/collected/opensource/snapshot',headers:{'x-csrf-token':'wrong'},payload})).error.code,'SYNK_COLLECTED_CSRF');
  const stored=await call({who:'robot',method:'POST',path:'/api/collected/opensource/snapshot',payload});
  assert.equal(stored.status,200);assert.equal(stored.payload.stored,true);assert.equal(stored.limits.maxBytes,COLLECTED_LIMITS.bytes);assert.equal(stored.limits.maxBytes,1000000);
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

test('token routes are off without a token hash, take a Bearer token only, refuse any cookie and keep to their sections',async t=>{
  const off=routeHarness(t);
  for(const [method,path] of [['POST','/api/collected/contest/push'],['GET','/api/collected/contest/decisions'],['POST','/api/collected/status']]){
    const refused=await off.token({method,path,payload:{}});
    assert.equal(refused.error.status,404,path);assert.equal(refused.error.code,'SYNK_COLLECTED_NOT_FOUND');assert.equal(refused.limits,undefined);
  }
  const h=routeHarness(t,{push:PUSH}),ok=board(h.f,[card()]);
  // 쿠키가 실려 오면 맞는 토큰이어도 거절한다(빈 쿠키 머리말도) — 본문을 읽기 전에
  for(const cookie of ['synk_session=abc','']){
    const refused=await h.token({path:'/api/collected/contest/push',headers:{cookie},payload:ok});
    assert.equal(refused.error.status,403);assert.equal(refused.error.code,'SYNK_COLLECTED_TOKEN_ONLY');assert.equal(refused.limits,undefined);
  }
  assert.equal((await h.token({method:'GET',path:'/api/collected/contest/decisions',headers:{cookie:'a=b'}})).error.code,'SYNK_COLLECTED_TOKEN_ONLY');
  // 토큰이 없거나 틀리면 401(Basic · 짧은 토큰 · 다른 토큰)
  assert.equal((await h.token({path:'/api/collected/contest/push',bearer:null,payload:ok})).error.status,401);
  assert.equal((await h.token({path:'/api/collected/contest/push',bearer:null,headers:{authorization:`Basic ${TOKEN}`},payload:ok})).error.status,401);
  for(const wrong of [TOKEN+'x','short-token',OTHER_TOKEN]){
    const refused=await h.token({path:'/api/collected/contest/push',bearer:wrong,payload:ok});
    assert.equal(refused.error.status,401,wrong);assert.equal(refused.error.code,'SYNK_COLLECTED_PUSH_TOKEN');assert.equal(refused.limits,undefined);
  }
  // 틀린 토큰은 칸이 맡겨졌는지 알려 주지 않는다(토큰을 먼저 본다)
  assert.equal((await h.token({path:'/api/collected/design/push',bearer:OTHER_TOKEN,payload:ok})).error.status,401);
  // 쿼리 400 · 방법 405 · 체험 403
  assert.equal((await h.token({path:'/api/collected/contest/push',search:'?x=1',payload:ok})).error.status,400);
  assert.equal((await h.token({method:'GET',path:'/api/collected/contest/push'})).error.status,405);
  assert.equal((await h.token({path:'/api/collected/contest/decisions',payload:{}})).error.status,405);
  assert.equal((await h.token({method:'GET',path:'/api/collected/status'})).error.status,405);
  assert.equal((await h.token({path:'/api/collected/contest/push',headers:{'x-synk-demo':'1'},payload:ok})).error.code,'SYNK_COLLECTED_DEMO');
  // 맡지 않은 칸은 403, 모르는 칸은 404 — 둘 다 본문을 읽기 전에
  const unbound=await h.token({path:'/api/collected/design/push',payload:ok});
  assert.equal(unbound.error.status,403);assert.equal(unbound.error.code,'SYNK_COLLECTED_PUSH_SECTION');assert.equal(unbound.limits,undefined);
  assert.equal((await h.token({method:'GET',path:'/api/collected/design/decisions'})).error.code,'SYNK_COLLECTED_PUSH_SECTION');
  assert.equal((await h.token({path:'/api/collected/trends/push',payload:ok})).error.status,404);
  // 대문자 · 하이픈 · 퍼센트 글자가 섞인 모르는 칸도 세션 길의 401로 새지 않고 404다(GPT collect-server-backend GA4)
  for(const path of ['/api/collected/Contest/decisions','/api/collected/con-test/decisions','/api/collected/CONTEST/push','/api/collected/%63ontest/push']){
    const method=path.endsWith('/decisions')?'GET':'POST';
    const refused=await h.token({method,path,payload:method==='POST'?ok:undefined});
    assert.equal(refused.error?.status,404,path);assert.equal(refused.error.code,'SYNK_COLLECTED_NOT_FOUND',path);assert.equal(refused.limits,undefined,path);
  }
  // 조회에 본문이 붙으면 400
  assert.equal((await h.token({method:'GET',path:'/api/collected/contest/decisions',headers:{'content-length':'2'}})).error.status,400);
  const pushed=await h.token({path:'/api/collected/contest/push',payload:ok});
  assert.equal(pushed.status,200);assert.equal(pushed.cache,'no-store');assert.equal(pushed.limits.maxBytes,1500000);
  assert.deepEqual(Object.keys(pushed.payload).sort(),['changed','contentHash','decisions','receivedHash','stored']);
  // 본문을 읽는 사이에 토큰이 바뀌면(설정 파일 교체) 받지 않는다
  let current={hash:TOKEN_SHA,sections:['contest']};
  const live=routeHarness(t,{push:()=>current});
  live.onBody(()=>{current={hash:OTHER_SHA,sections:['contest']};});
  assert.equal((await live.token({path:'/api/collected/contest/push',payload:board(live.f,[card()])})).error.code,'SYNK_COLLECTED_PUSH_TOKEN');
  assert.equal(live.f.service.view(live.f.admin,'contest').ready,false);
});

test('the push stores version 2 boards only, answers with both hashes, returns decisions with notes and cannot write a decision',async t=>{
  const h=routeHarness(t,{push:PUSH}),{f}=h;
  const send=payload=>h.token({path:'/api/collected/contest/push',payload});
  assert.equal((await send({version:1,generatedAt:f.iso(),rows:[row()]})).error.code,'SYNK_COLLECTED_INVALID');
  // 판단을 실어 보내지 못한다(모르는 열쇠)
  assert.equal((await send({...board(f,[card()]),decisions:[{id:card().id,status:'안 씀'}]})).error.code,'SYNK_COLLECTED_INVALID');
  assert.equal((await send(board(f,[card()],new Date(Date.parse(f.iso())+COLLECTED_LIMITS.futureSkewMs+60000).toISOString()))).error.code,'SYNK_COLLECTED_INVALID');
  const two=[card(),card({id:'contest:b',title:'B 공모',url:'https://b.example.test/'})];
  const first=(await send(board(f,two,'2026-12-02T13:59:00+09:00'))).payload;
  assert.deepEqual([first.stored,first.changed,first.contentHash===first.receivedHash,first.decisions],[true,true,true,[]]);
  assert.equal(f.service.view(f.admin,'contest').generatedAt,'2026-12-02T04:59:00.000Z','an offset time is stored in UTC');
  const early='2026-12-02T04:59:00.000Z';f.advance(60000);
  const second=(await send(board(f,[card()]))).payload;
  assert.deepEqual([second.stored,second.changed,second.contentHash===second.receivedHash],[true,true,true]);
  // 더 오래된 판: 받지 않고, contentHash는 서 있는 판의 것이라 receivedHash와 다르다
  const stale=(await send(board(f,two,early))).payload;
  assert.equal(stale.stored,false);assert.equal(stale.changed,false);assert.equal(stale.contentHash,second.contentHash);assert.notEqual(stale.receivedHash,stale.contentHash);
  // 같은 때에 다른 내용도 받지 않는다
  const clash=(await send(board(f,[card({id:'contest:other'})]))).payload;
  assert.equal(clash.stored,false);assert.notEqual(clash.receivedHash,clash.contentHash);
  // 같은 때에 같은 내용은 받되 바뀌지 않았다
  const again=(await send(board(f,[card()]))).payload;
  assert.deepEqual([again.stored,again.changed,again.contentHash===again.receivedHash],[true,false,true]);
  // 사람의 판단과 메모(안 씀 까닭 단추의 글)를 함께 받아 간다
  f.service.decide(f.admin,'contest',{id:card().id,status:'안 씀',note:'자격 안 됨'});
  const read=await h.token({method:'GET',path:'/api/collected/contest/decisions'});
  assert.equal(read.status,200);assert.equal(read.cache,'no-store');
  assert.deepEqual(read.payload,{section:'contest',decisions:[{id:card().id,status:'안 씀',note:'자격 안 됨',decidedAt:f.iso()}]});
  f.advance(1000);
  assert.deepEqual((await send(board(f,[]))).payload.decisions,read.payload.decisions,'the push reply carries the same decisions');
  // 메모 없이 남긴 판단은 빈 메모로 온다
  f.advance(1000);await send(board(f,[card({id:'contest:c'})]));
  f.service.decide(f.admin,'contest',{id:'contest:c',status:'보류'});
  assert.deepEqual((await h.token({method:'GET',path:'/api/collected/contest/decisions'})).payload.decisions.find(d=>d.id==='contest:c'),{id:'contest:c',status:'보류',note:'',decidedAt:f.iso()});
  // 토큰만으로는 판단 길 · PC 올리기 길에 들어가지 못한다(사람 세션을 먼저 본다)
  const write=await h.token({path:'/api/collected/contest/decision',payload:{id:card().id,status:''}});
  assert.equal(write.error.status,401);assert.equal(write.error.code,'SYNK_COLLECTED_LOGIN');
  assert.equal((await h.token({path:'/api/collected/contest/snapshot',payload:{version:1,generatedAt:f.iso(),rows:[]}})).error.status,401);
  assert.equal(f.store.all(COLLECTED_KINDS.decision).length,2,'nothing was cleared');
});

test('the status doc is strict in shape and size, is stored whole with its receive time and shows in the admin summary',async t=>{
  const h=routeHarness(t,{push:PUSH}),{f}=h;
  const post=payload=>h.token({path:'/api/collected/status',payload});
  const ok=await post(statusDoc(f,{generatedAt:'2026-12-02T13:59:00+09:00'}));
  assert.equal(ok.status,200);assert.deepEqual(ok.payload,{stored:true,receivedAt:f.iso()});assert.equal(ok.limits.maxBytes,COLLECTED_LIMITS.statusBytes);assert.equal(ok.limits.maxBytes,65536);
  const summary=f.service.sections(f.admin).status;
  assert.equal(summary.receivedAt,f.iso());assert.equal(summary.generatedAt,'2026-12-02T04:59:00.000Z');
  assert.deepEqual(summary.jobs[0],{id:'contest-gpt-1030',section:'contest',who:'gpt',scheduledAt:'2026-12-02T01:30:00.000Z',deadlineAt:'2026-12-02T02:30:00.000Z',
    startedAt:'2026-12-02T01:30:05.000Z',finishedAt:'2026-12-02T01:52:00.000Z',result:'ok',newCards:3,code:null});
  assert.deepEqual(summary.lanes.docs,{state:'stopped',job:null,since:null,stopReason:'login-expired'});
  // 줄 · 사용량 · 올릴 판은 정해진 이름 가운데 일부만 있어도 된다
  f.advance(1000);
  assert.equal((await post(statusDoc(f,{lanes:{},quotas:{},outbox:{},jobs:[],alerts:[]}))).status,200);
  // muse 줄(12-04): 줄 · 도구 이름과 사용률 두 칸(짧은 창 · 주간)을 받는다
  f.advance(1000);
  const museDoc=statusDoc(f,{lanes:{muse:{state:'stopped',job:null,since:null,stopReason:'model-unavailable'}},quotas:{muse:{windowUsedPct:12.5,weeklyUsedPct:null,at:f.iso()}},
    jobs:[{...statusDoc(f).jobs[0],id:'contest-muse-1330',who:'muse',code:'step-limit',result:'failed'}]});
  assert.equal((await post(museDoc)).status,200);
  const museSummary=f.service.sections(f.admin).status;
  assert.deepEqual(museSummary.quotas.muse,{windowUsedPct:12.5,weeklyUsedPct:null,at:f.iso()});
  assert.deepEqual(museSummary.lanes.muse,{state:'stopped',job:null,since:null,stopReason:'model-unavailable'});
  assert.equal(museSummary.jobs[0].who,'muse');
  // 뒤의 거절 단언들은 마지막으로 받은 문서가 빈 문서인 것을 본다
  f.advance(1000);
  assert.equal((await post(statusDoc(f,{lanes:{},quotas:{},outbox:{},jobs:[],alerts:[]}))).status,200);
  const job=over=>({jobs:[{...statusDoc(f).jobs[0],...over}]});
  const bad=[
    {version:2},{generatedAt:'2026-12-02 10:00'},{generatedAt:new Date(Date.parse(f.iso())+COLLECTED_LIMITS.futureSkewMs+60000).toISOString()},{extra:1},
    {lanes:{claude:{state:'idle',job:null,since:null,stopReason:null}}},{lanes:{gpt:{state:'busy',job:null,since:null,stopReason:null}}},{lanes:{gpt:{state:'idle',job:null,since:null}}},{lanes:[]},
    {lanes:{gpt:{state:'stopped',job:null,since:null,stopReason:'x'.repeat(COLLECTED_LIMITS.stopReason+1)}}},
    job({result:'done'}),job({who:'claude'}),job({section:'trends'}),job({newCards:-1}),job({newCards:1.5}),job({code:''}),job({id:''}),job({scheduledAt:null}),
    job({startedAt:'어제'}),job({extra:1}),job({id:'x'.repeat(COLLECTED_LIMITS.statusId+1)}),
    {jobs:Array.from({length:COLLECTED_LIMITS.jobs+1},()=>statusDoc(f).jobs[0])},{jobs:{}},
    {quotas:{claude:{}}},{quotas:{gpt:{weeklyUsedPct:'42%',at:null}}},{quotas:{gpt:{weeklyUsedPct:-1,at:null}}},{quotas:{grok:{billedUsd:1}}},
    {quotas:{muse:{weeklyUsedPct:1,at:null}}},{quotas:{muse:{windowUsedPct:-1,weeklyUsedPct:1,at:null}}},{quotas:{muse:{windowUsedPct:1,weeklyUsedPct:1,at:null,tier:'x'}}},
    {quotas:{muse:{billedUsd:1,at:null}}},job({who:'meta'}),
    {screen:{pendingJudge:-1,lastRunAt:null}},{screen:{pendingJudge:0}},{screen:{pendingJudge:0,lastRunAt:'지금'}},
    {outbox:{trends:{pendingSince:null,lastOkAt:null,failures:0}}},{outbox:{contest:{pendingSince:null,lastOkAt:null,failures:-1}}},
    {alerts:Array.from({length:COLLECTED_LIMITS.alerts+1},()=>statusDoc(f).alerts[0])},{alerts:[{code:'x',at:f.iso(),detail:'x'.repeat(COLLECTED_LIMITS.alertDetail+1)}]},
    {alerts:[{code:'x',at:f.iso(),detail:'두\n줄'}]},{alerts:[{code:'',at:f.iso(),detail:''}]},
  ];
  for(const over of bad){const refused=await post(statusDoc(f,over));assert.equal(refused.error?.code,'SYNK_COLLECTED_INVALID',JSON.stringify(over).slice(0,100));}
  const {alerts,...missing}=statusDoc(f);
  assert.equal((await post(missing)).error.code,'SYNK_COLLECTED_INVALID','every top key is required');
  // 64KB를 넘는 문서는 본문 판독기가 막고(경로가 준 한도), 서비스도 한 번 더 막는다. 칸마다 한도까지 채워 꼴은 맞고 크기만 넘는 문서로 본다 —
  // 모르는 열쇠를 덧붙여 키우면 크기 검사가 없어도 꼴 검사에서 같은 400이 나서 이 단언이 아무것도 잡지 못한다(GPT collect-server-backend b GB4).
  const full=fullStatusDoc(f);
  assert.doesNotThrow(()=>collectedStatusDoc(full),'every field is within its own limit');
  assert.ok(Buffer.byteLength(JSON.stringify(full))>COLLECTED_LIMITS.statusBytes,'but the whole doc is over 64KB');
  assert.throws(()=>f.service.pushStatus(TOKEN,full),{status:400,code:'SYNK_COLLECTED_INVALID'});
  // 거절된 문서는 앞에 받은 것을 바꾸지 않는다
  assert.deepEqual(f.service.sections(f.admin).status.jobs,[]);
  // 알림 하나를 빼 64KB 안에 들면 받는다 — 거절한 까닭이 크기 하나뿐이었다
  const fits={...full,alerts:full.alerts.slice(1)};
  assert.ok(Buffer.byteLength(JSON.stringify(fits))<=COLLECTED_LIMITS.statusBytes);
  assert.equal(f.service.pushStatus(TOKEN,fits).stored,true);
  assert.equal(f.service.sections(f.admin).status.jobs.length,COLLECTED_LIMITS.jobs);
  assert.throws(()=>f.service.pushStatus(OTHER_TOKEN,statusDoc(f)),{code:'SYNK_COLLECTED_PUSH_TOKEN'});
});

test('the status doc names only the sections bound to the token, because the screen treats any section in jobs or outbox as collect-server owned (GPT collect-server-backend GA3)',async t=>{
  const h=routeHarness(t,{push:PUSH}),{f}=h;
  const post=payload=>h.token({path:'/api/collected/status',payload});
  assert.equal((await post(statusDoc(f))).status,200);
  const stored=f.service.sections(f.admin).status;
  f.advance(1000);
  const entry={pendingSince:null,lastOkAt:null,failures:0},job=section=>({...statusDoc(f).jobs[0],section});
  // contest · content만 맡은 토큰이 PC 담당 칸(design · opensource)이나 맡지 않은 칸(info)을 말하면 통째로 받지 않는다
  for(const over of [{outbox:{design:entry}},{outbox:{contest:entry,opensource:entry}},{jobs:[job('design')]},{jobs:[job('contest'),job('info')]}]){
    const refused=await post(statusDoc(f,over));
    assert.equal(refused.error?.status,403,JSON.stringify(over));assert.equal(refused.error.code,'SYNK_COLLECTED_PUSH_SECTION');
  }
  assert.deepEqual(f.service.sections(f.admin).status,stored,'the refused docs left the stored one alone');
  // 맡은 칸만 말하면 받는다
  assert.equal((await post(statusDoc(f,{jobs:[job('content')],outbox:{contest:entry,content:entry}}))).status,200);
  assert.deepEqual(Object.keys(f.service.sections(f.admin).status.outbox),['contest','content']);
});

// 강사 모집 칸(12-18, docs/SHIFT/강사관리와_모집공고_설계_20261218.md 4절): 수집 서버가 토큰으로 올리는 다섯째 칸이다.
// 상시 모집 공고는 수집 서버 판만들기가 마감 열쇠를 빼고 올리므로(tools/수집서버/lib/판만들기.mjs) 마감 없는 줄도 그대로 받아야 한다.
test('the lecturer section (12-18) takes token boards, decisions and status jobs, and keeps an open call that has no deadline',async t=>{
  const h=routeHarness(t,{push:{tokenSha256:TOKEN_SHA,sections:'lecturer'}}),{f}=h;
  const notice='https://lecturer.example.test/notice/';
  const lec=(n,over={})=>card({id:`lecturer:synthetic-${n}`,title:`합성 강사 모집 ${n}`,url:notice+n,source:'합성 공고 게시판',
    facts:[{label:'기관',value:'합성 구청',source:notice+n,check:'확인됨'},{label:'지역',value:'서울 마포구',source:notice+n,check:'확인됨'},{label:'제출물',value:'강의 계획서',source:notice+n,check:'인용 없음'}],
    summary:'구청 직원에게 AI 문서 작성을 가르칠 강사를 모집해요.',...over});
  const {deadline:_,...open}=lec(2,{title:'어르신 스마트폰 교육 강사 상시 모집'});
  const pushed=await h.token({path:'/api/collected/lecturer/push',payload:board(f,[lec(1,{deadline:'2026-12-20'}),open])});
  assert.equal(pushed.status,200);assert.equal(pushed.payload.stored,true);
  const view=f.service.view(f.admin,'lecturer');
  assert.equal(view.ready,true);
  assert.deepEqual(view.rows.map(row=>[row.id,row.deadline??null]),[['lecturer:synthetic-1','2026-12-20'],['lecturer:synthetic-2',null]]);
  // 이 토큰은 강사 모집 칸만 맡는다
  assert.equal((await h.token({path:'/api/collected/contest/push',payload:board(f,[card()])})).error.code,'SYNK_COLLECTED_PUSH_SECTION');
  // 사람이 고른 판단을 수집 서버가 받아 가고, 요약에는 칸 이름과 판단 전 수가 선다
  f.service.decide(f.admin,'lecturer',{id:'lecturer:synthetic-2',status:'써 볼 것'});
  const decisions=await h.token({method:'GET',path:'/api/collected/lecturer/decisions'});
  assert.deepEqual(decisions.payload,{section:'lecturer',decisions:[{id:'lecturer:synthetic-2',status:'써 볼 것',note:'',decidedAt:f.iso()}]});
  const row=f.service.sections(f.admin).sections.find(item=>item.section==='lecturer');
  assert.deepEqual([row.label,row.ready,row.count,row.undecided],['강사 모집',true,2,1]);
  // 소식 문서는 강사 모집 회차와 올릴 판을 말할 수 있고, 맡지 않은 칸이 섞이면 여전히 통째로 거절한다
  const entry={pendingSince:null,lastOkAt:f.iso(),failures:0},job={...statusDoc(f).jobs[0],id:'lecturer-gemini-0800',section:'lecturer',who:'gemini',newCards:2};
  f.advance(1000);
  assert.equal((await h.token({path:'/api/collected/status',payload:statusDoc(f,{jobs:[job],outbox:{lecturer:entry}})})).status,200);
  const status=f.service.sections(f.admin).status;
  assert.deepEqual([status.jobs[0].section,status.jobs[0].who,Object.keys(status.outbox)],['lecturer','gemini',['lecturer']]);
  f.advance(1000);
  const mixed=await h.token({path:'/api/collected/status',payload:statusDoc(f,{jobs:[job,{...job,id:'contest-gpt-1030',section:'contest',who:'gpt'}],outbox:{lecturer:entry}})});
  assert.equal(mixed.error?.code,'SYNK_COLLECTED_PUSH_SECTION');
});

test('a token request is judged by one reading of the token setting, so an old token never gets the sections of a setting that replaced it mid-request (GPT collect-server-backend b GA1)',t=>{
  // 첫 읽기는 옛 설정(옛 토큰 · contest만), 그다음 읽기부터는 새 설정(새 토큰 · info만)이다 — 요청을 처리하는 사이에 운영자가 설정 파일을 바꾼 것과 같다
  const swapped=()=>{let reads=0;return ()=>reads++===0?{hash:TOKEN_SHA,sections:['contest']}:{hash:OTHER_SHA,sections:['info']};};
  const entry={pendingSince:null,lastOkAt:null,failures:0};
  const news=f=>statusDoc(f,{jobs:[{...statusDoc(f).jobs[0],section:'info'}],outbox:{info:entry}});
  const a=fixture(t,{push:swapped()});
  assert.throws(()=>a.service.pushStatus(TOKEN,news(a)),{status:403,code:'SYNK_COLLECTED_PUSH_SECTION'});
  assert.equal(a.service.sections(a.admin).status,null,'the old token stored no news about info');
  const b=fixture(t,{push:swapped()});
  assert.throws(()=>b.service.pushBoard(TOKEN,'info',board(b,[card({id:'info:x'})])),{status:403,code:'SYNK_COLLECTED_PUSH_SECTION'});
  assert.equal(b.service.view(b.admin,'info').ready,false,'the old token wrote no info board');
  const c=fixture(t,{push:swapped()});
  c.store.put(COLLECTED_KINDS.decision,'info:x',{section:'info',id:'info:x',status:'안 씀',note:'사람이 남긴 메모',decidedAt:c.iso(),decidedBy:c.admin.id});
  assert.throws(()=>c.service.pushDecisions(TOKEN,'info'),{status:403,code:'SYNK_COLLECTED_PUSH_SECTION'},'the old token reads no info decisions');
  // 같은 한 판으로 보면 옛 토큰의 맡은 칸(contest) 소식은 지금처럼 받는다 — 뒤에 읽은 새 설정의 칸 목록으로 거절하지 않는다
  const d=fixture(t,{push:swapped()});
  assert.equal(d.service.pushStatus(TOKEN,statusDoc(d)).stored,true);
});

test('the board and decisions paths always check their section, so a null or missing section is refused as before instead of reaching the store (GPT collect-server-backend 3회차 GA1)',t=>{
  const f=fixture(t,{push:PUSH});
  for(const section of [null,undefined]){
    assert.throws(()=>f.service.pushBoard(TOKEN,section,board(f,[card()])),{status:404,code:'SYNK_COLLECTED_NOT_FOUND'},`board ${section}`);
    assert.throws(()=>f.service.pushDecisions(TOKEN,section),{status:404,code:'SYNK_COLLECTED_NOT_FOUND'},`decisions ${section}`);
  }
  // 틀린 토큰은 칸이 없어도 먼저 401이다(토큰을 먼저 본다)
  assert.throws(()=>f.service.pushBoard(OTHER_TOKEN,null,board(f,[card()])),{status:401,code:'SYNK_COLLECTED_PUSH_TOKEN'});
  assert.deepEqual(f.store.all(COLLECTED_KINDS.snapshot),[],'nothing reached the store');
  // 칸 없이 토큰만 보는 것은 소식 문서 길이 칸 자리에 null을 줄 때뿐이다 — 칸을 빠뜨린 부름(undefined)은 칸 검사를 탄다
  assert.deepEqual(f.service.authenticatePush(TOKEN,null).sections,['contest','content']);
  assert.throws(()=>f.service.authenticatePush(TOKEN),{status:404,code:'SYNK_COLLECTED_NOT_FOUND'});
  assert.throws(()=>f.service.authenticatePush(TOKEN,'design'),{status:403,code:'SYNK_COLLECTED_PUSH_SECTION'});
  // 맡은 칸은 지금처럼 받고, 소식 문서는 칸 없이 받는다
  assert.equal(f.service.pushBoard(TOKEN,'contest',board(f,[card()])).stored,true);
  assert.deepEqual(f.service.pushDecisions(TOKEN,'contest'),{section:'contest',decisions:[]});
  assert.equal(f.service.pushStatus(TOKEN,statusDoc(f)).stored,true);
});

test('the token setting comes from the environment first, otherwise from collected-push.json, read again only when the file changes',t=>{
  const directory=mkdtempSync(join(tmpdir(),'synk-collected-push-')),file=join(directory,COLLECTED_PUSH_FILE);
  t.after(()=>{assert.equal(dirname(resolve(directory)),resolve(tmpdir()));rmSync(directory,{recursive:true,force:true});});
  const logs=[],source=collectedPushSource({env:{},file,log:line=>logs.push(line)});
  let tick=Date.parse('2026-12-02T05:00:00.000Z');
  // 쓸 때마다 고친 때를 1초씩 늦춰 둔다(같은 크기의 다시 쓰기도 바뀐 것으로 보이게)
  const write=(content,{mtime=(tick+=1000)}={})=>{writeFileSync(file,typeof content==='string'?content:JSON.stringify(content));utimesSync(file,new Date(mtime),new Date(mtime));return mtime;};
  const doc=(over={})=>({version:1,tokenSha256:TOKEN_SHA,sections:['contest','content','info','benchmark'],...over});
  // 파일이 없으면 꺼짐(기록 없이)
  assert.deepEqual(source(),{hash:null,sections:[]});assert.deepEqual(logs,[]);
  write(doc());
  assert.deepEqual(source(),{hash:TOKEN_SHA,sections:['contest','content','info','benchmark']});
  assert.deepEqual(collectedPushFileDoc(doc({sections:[]})),{hash:TOKEN_SHA,sections:[]},'an empty list is a subset too');
  // 꼴이 틀리면 꺼지고 기록에 한 줄(값은 적지 않는다). 같은 파일로 다시 불러도 줄이 늘지 않는다.
  const {sections,...noSections}=doc();
  const bad=[[doc({extra:1}),'keys'],[noSections,'keys'],[doc({version:2}),'version'],[doc({version:'1'}),'version'],[doc({tokenSha256:TOKEN_SHA.toUpperCase()}),'tokenSha256'],
    [doc({tokenSha256:TOKEN_SHA.slice(1)}),'tokenSha256'],[doc({tokenSha256:` ${TOKEN_SHA}`}),'tokenSha256'],[doc({sections:['contest','trends']}),'sections'],
    [doc({sections:['contest','contest']}),'sections'],[doc({sections:'contest'}),'sections'],['{"version":1,','json'],['[]','keys'],['null','keys']];
  for(const [content,field] of bad){
    write(content);logs.length=0;
    assert.deepEqual(source(),{hash:null,sections:[]},field);source();
    assert.deepEqual(logs,[`SYNK_COLLECTED_PUSH_FILE_INVALID ${field}`],JSON.stringify(content).slice(0,60));
  }
  // 바이트 순서 표시(BOM)가 붙은 파일도 읽는다
  write(String.fromCharCode(0xfeff)+JSON.stringify(doc()));assert.equal(source().hash,TOKEN_SHA);
  // 64KB까지는 읽고 넘으면 읽지 않는다(빈칸으로 늘린 같은 문서)
  const text=JSON.stringify(doc());
  write(text+' '.repeat(COLLECTED_PUSH_FILE_BYTES-Buffer.byteLength(text)));assert.equal(source().hash,TOKEN_SHA);
  logs.length=0;write(text+' '.repeat(COLLECTED_PUSH_FILE_BYTES-Buffer.byteLength(text)+1));
  assert.equal(source().hash,null);assert.deepEqual(logs,['SYNK_COLLECTED_PUSH_FILE_TOO_BIG']);
  // 일반 파일이 아니면(폴더 · 심볼릭 링크) 거절
  rmSync(file);mkdirSync(file);logs.length=0;
  assert.equal(source().hash,null);assert.deepEqual(logs,['SYNK_COLLECTED_PUSH_FILE_NOT_REGULAR']);
  rmSync(file,{recursive:true});
  const target=join(directory,'real.json');writeFileSync(target,JSON.stringify(doc()));
  let linked=false;try{symlinkSync(target,file);linked=true;}catch(error){t.diagnostic(`심볼릭 링크를 만들 수 없어 그 확인은 건너뜀(${error.code})`);}
  if(linked){logs.length=0;assert.equal(source().hash,null);assert.deepEqual(logs,['SYNK_COLLECTED_PUSH_FILE_NOT_REGULAR']);rmSync(file);}
  // 지우면 다시 꺼짐(기록 없이)
  logs.length=0;assert.equal(source().hash,null);assert.deepEqual(logs,[]);
  // 같은 크기로 덮어쓰고 고친 때(mtime)를 그대로 돌려놔도 바뀐 때(ctime)가 달라져 새 값을 읽는다(GPT collect-server-backend GA2).
  // 리눅스의 ctime은 몇 밀리초 단위로 움직여, 바로 이어 쓴 두 번이 같은 값을 갖지 않게 잠깐 쉰다.
  const settle=()=>Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,30);
  const fixed=write(doc());assert.equal(source().hash,TOKEN_SHA);
  settle();write(doc({tokenSha256:OTHER_SHA}),{mtime:fixed});assert.equal(source().hash,OTHER_SHA,'a same-size rewrite that keeps the old mtime is read again');
  // 환경변수에 값이 있으면 파일보다 앞선다(빈 값은 없는 것으로 본다)
  const fromEnv=collectedPushSource({env:{SYNK_COLLECTED_PUSH_TOKEN_SHA256:TOKEN_SHA.toUpperCase(),SYNK_COLLECTED_PUSH_SECTIONS:'info, trends ,info'},file,log:line=>logs.push(line)});
  assert.deepEqual(fromEnv(),{hash:TOKEN_SHA,sections:['info']});
  assert.deepEqual(collectedPushSource({env:{SYNK_COLLECTED_PUSH_SECTIONS:'contest'},file})(),{hash:null,sections:['contest']},'an env section list without a hash keeps the routes off');
  assert.equal(collectedPushSource({env:{SYNK_COLLECTED_PUSH_TOKEN_SHA256:'',SYNK_COLLECTED_PUSH_SECTIONS:'  '},file})().hash,OTHER_SHA);
  // 읽기 권한을 거두면(내용 · 고친 때 그대로) 권한이 바뀐 것을 보고 다시 열어 꺼진다. Windows와 root는 권한으로 읽기를 막지 못해 건너뛴다.
  if(process.platform!=='win32'&&process.getuid?.()!==0){
    settle();chmodSync(file,0o000);logs.length=0;
    assert.equal(source().hash,null,'a file the server can no longer read turns the routes off');
    assert.deepEqual(logs,['SYNK_COLLECTED_PUSH_FILE_UNREADABLE EACCES']);
    settle();chmodSync(file,0o600);assert.equal(source().hash,OTHER_SHA,'giving the permission back turns them on again');
  }else t.diagnostic('권한으로 읽기를 막을 수 없는 자리라 권한 회수 확인은 건너뜀');
  assert.ok(logs.every(line=>!/[0-9a-f]{64}/i.test(line)),'no hash in the server log');
});

test('with bundled on, a missing collected-push.json falls back to the setting shipped in the release; a file or the environment still wins',t=>{
  const directory=mkdtempSync(join(tmpdir(),'synk-collected-push-bundled-')),file=join(directory,COLLECTED_PUSH_FILE);
  t.after(()=>{assert.equal(dirname(resolve(directory)),resolve(tmpdir()));rmSync(directory,{recursive:true,force:true});});
  // 판에 실린 설정은 해시 꼴과 칸이 맞고, 원문 토큰이 아니라 64자리 해시다
  assert.match(COLLECTED_PUSH_BUNDLED.tokenSha256,/^[0-9a-f]{64}$/);
  assert.deepEqual(collectedPushFileDoc(COLLECTED_PUSH_BUNDLED),{hash:COLLECTED_PUSH_BUNDLED.tokenSha256,sections:['contest','content','info','benchmark','lecturer']});
  const logs=[],source=collectedPushSource({env:{},file,bundled:true,log:line=>logs.push(line)});
  assert.equal(source().hash,COLLECTED_PUSH_BUNDLED.tokenSha256,'no file: the shipped setting');
  assert.deepEqual(logs,[]);
  writeFileSync(file,JSON.stringify({version:1,tokenSha256:OTHER_SHA,sections:['info']}));
  assert.deepEqual(source(),{hash:OTHER_SHA,sections:['info']},'a file in the data folder wins over the shipped setting');
  writeFileSync(file,'{"broken":');utimesSync(file,new Date(Date.now()+5000),new Date(Date.now()+5000));
  assert.equal(source().hash,null,'a broken file turns the routes off instead of silently falling back');
  rmSync(file);
  assert.equal(source().hash,COLLECTED_PUSH_BUNDLED.tokenSha256,'removing the file brings the shipped setting back');
  assert.equal(collectedPushSource({env:{SYNK_COLLECTED_PUSH_TOKEN_SHA256:TOKEN_SHA,SYNK_COLLECTED_PUSH_SECTIONS:'contest'},file,bundled:true})().hash,TOKEN_SHA,'the environment still comes first');
  assert.equal(collectedPushSource({env:{},file})().hash,null,'without bundled a missing file stays off');
});

test('the token setting is read from the store folder the app really opened, and the shipped hash only when both production markers are set and that folder is /data (GPT collect-server-backend b GB1 · GB2)',async t=>{
  const prod={NODE_ENV:'production',SYNK_COMPANY_DATA:'/data'};
  const other=mkdtempSync(join(tmpdir(),'synk-collected-place-'));
  t.after(()=>{assert.equal(dirname(resolve(other)),resolve(tmpdir()));rmSync(other,{recursive:true,force:true});});
  // 설정 파일은 실제로 연 저장소 폴더에서 읽는다 — 환경변수 SYNK_COMPANY_DATA가 다른 곳을 가리켜도
  assert.equal(collectedPushPlace({env:prod,dataDir:other}).file,join(resolve(other),COLLECTED_PUSH_FILE));
  // 판에 실린 해시는 표시 둘과 실제 /data가 모두 맞을 때만 쓴다. 표시는 하나씩 따로 본다(&&가 ||로 바뀌면 여기서 걸린다).
  const bundled=(env,dataDir)=>collectedPushPlace({env,dataDir}).bundled;
  assert.equal(bundled(prod,'/data'),true,'the production container');
  assert.equal(bundled(prod,'/data/'),true,'the same folder written another way');
  assert.equal(bundled(prod,other),false,'another store opened under the production markers');
  assert.equal(bundled({NODE_ENV:'production'},'/data'),false,'NODE_ENV=production alone');
  assert.equal(bundled({SYNK_COMPANY_DATA:'/data'},'/data'),false,'SYNK_COMPANY_DATA=/data alone');
  assert.equal(bundled({NODE_ENV:'development',SYNK_COMPANY_DATA:'/data'},'/data'),false);
  assert.deepEqual([collectedPushPlace({env:prod}).file,collectedPushPlace({env:prod}).bundled],[undefined,false],'no folder, no setting');
  // 토큰 길로 본다: 표시 하나씩 따로면 없는 주소(404), 둘 다 있고 /data면 열린다(틀린 토큰 401), 다른 저장소면 표시가 둘 다 있어도 404.
  // 이 PC의 /data에 설정 파일이 있으면 그것을 읽게 되므로 길 확인은 건너뛴다.
  if(existsSync(join('/data',COLLECTED_PUSH_FILE)))t.diagnostic('이 PC의 /data에 토큰 설정 파일이 있어 길 확인은 건너뜀');
  else{
    for(const [env,status] of [[{NODE_ENV:'production'},404],[{SYNK_COMPANY_DATA:'/data'},404],[{},404],[prod,401]]){
      const h=routeHarness(t,{push:{env,dataDir:'/data'}});
      assert.equal((await h.token({path:'/api/collected/status',payload:statusDoc(h.f)})).error?.status,status,JSON.stringify(env));
    }
  }
  const apart=routeHarness(t,{push:{env:prod,dataDir:other}});
  assert.equal((await apart.token({path:'/api/collected/status',payload:statusDoc(apart.f)})).error?.status,404,'another store under the production markers');
  // 그 저장소에 설정 파일을 두면 표시와 상관없이 그것을 읽는다
  writeFileSync(join(other,COLLECTED_PUSH_FILE),JSON.stringify({version:1,tokenSha256:TOKEN_SHA,sections:['contest']}));
  const own=routeHarness(t,{push:{env:{},dataDir:other}});
  assert.equal((await own.token({path:'/api/collected/status',payload:statusDoc(own.f)})).status,200);
});

test('a token setting swapped for a FIFO between the check and the open does not stall the server: the open does not wait for a writer and the FIFO is refused (GPT collect-server-backend b GA2)',{skip:process.platform==='win32'&&'FIFO는 리눅스 · macOS에만 있어 Windows에서는 건너뜀'},t=>{
  const directory=mkdtempSync(join(tmpdir(),'synk-collected-fifo-')),file=join(directory,COLLECTED_PUSH_FILE);
  t.after(()=>{assert.equal(dirname(resolve(directory)),resolve(tmpdir()));rmSync(directory,{recursive:true,force:true});});
  writeFileSync(file,JSON.stringify({version:1,tokenSha256:TOKEN_SHA,sections:['contest']}));
  // 자식 프로세스에서 lstat이 일반 파일을 본 바로 뒤에 그 자리를 쓰는 쪽이 없는 FIFO로 바꾼다. 열기가 쓰는 쪽을 기다리면 자식이 제한 시간에 걸린다.
  const probe=`(async()=>{
    const fs=(await import('node:fs')).default,{syncBuiltinESMExports}=await import('node:module'),{execFileSync}=await import('node:child_process');
    const [moduleUrl,file]=process.argv.slice(1),lstat=fs.lstatSync;let swapped=false;
    fs.lstatSync=function(path,...rest){const stat=lstat.call(this,path,...rest);if(!swapped&&path===file){swapped=true;fs.rmSync(file);execFileSync('mkfifo',[file]);}return stat;};
    syncBuiltinESMExports();
    const {collectedPushSource}=await import(moduleUrl),logs=[];
    const config=collectedPushSource({env:{},file,log:line=>logs.push(line)})();
    console.log(JSON.stringify({swapped,hash:config.hash,logs}));
  })();`;
  const run=spawnSync(process.execPath,['--input-type=module','-e',probe,new URL('./collected.mjs',import.meta.url).href,file],{encoding:'utf8',timeout:15000});
  assert.equal(run.error?.code,undefined,'the open waited for a writer, which would stall every request');
  assert.equal(run.status,0,run.stderr);
  assert.deepEqual(JSON.parse(run.stdout),{swapped:true,hash:null,logs:['SYNK_COLLECTED_PUSH_FILE_NOT_REGULAR']});
});

test('the token routes follow the file: on with it, 404 without it or with a wrong shape, the environment first, a new hash from the next request',async t=>{
  const directory=mkdtempSync(join(tmpdir(),'synk-collected-push-route-')),file=join(directory,COLLECTED_PUSH_FILE);
  t.after(()=>{assert.equal(dirname(resolve(directory)),resolve(tmpdir()));rmSync(directory,{recursive:true,force:true});});
  let tick=Date.parse('2026-12-02T05:00:00.000Z');
  const write=content=>{writeFileSync(file,typeof content==='string'?content:JSON.stringify(content));tick+=1000;utimesSync(file,new Date(tick),new Date(tick));};
  const logs=[];
  const h=routeHarness(t,{push:{env:{},file,log:line=>logs.push(line)}});
  const status=bearer=>h.token({path:'/api/collected/status',bearer,payload:statusDoc(h.f)});
  assert.equal((await status(TOKEN)).error.status,404,'no file');
  write({version:1,tokenSha256:TOKEN_SHA,sections:['contest']});
  assert.equal((await status(TOKEN)).status,200,'on with the file');
  assert.equal((await h.token({path:'/api/collected/contest/push',payload:board(h.f,[card()])})).status,200);
  assert.equal((await h.token({path:'/api/collected/content/push',payload:board(h.f,[card()])})).error.status,403,'only the listed sections');
  // 파일을 바꾸면 다음 요청부터 새 해시(서버를 다시 켜지 않는다)
  write({version:1,tokenSha256:OTHER_SHA,sections:['contest']});
  assert.equal((await status(TOKEN)).error.status,401);
  assert.equal((await status(OTHER_TOKEN)).status,200);
  // 꼴이 틀리면 셋 다 404
  write({version:1,tokenSha256:OTHER_SHA,sections:['contest'],note:'x'});
  for(const [method,path] of [['POST','/api/collected/contest/push'],['GET','/api/collected/contest/decisions'],['POST','/api/collected/status']])
    assert.equal((await h.token({method,path,bearer:OTHER_TOKEN,payload:method==='POST'?{}:undefined})).error.status,404,path);
  assert.deepEqual(logs,['SYNK_COLLECTED_PUSH_FILE_INVALID keys']);
  // 지우면 404
  write({version:1,tokenSha256:OTHER_SHA,sections:['contest']});assert.equal((await status(OTHER_TOKEN)).status,200);
  rmSync(file);assert.equal((await status(OTHER_TOKEN)).error.status,404);
  // 환경변수가 있으면 파일을 보지 않는다
  write({version:1,tokenSha256:OTHER_SHA,sections:['contest']});
  const env=routeHarness(t,{push:{env:{SYNK_COLLECTED_PUSH_TOKEN_SHA256:TOKEN_SHA,SYNK_COLLECTED_PUSH_SECTIONS:'contest'},file}});
  assert.equal((await env.token({path:'/api/collected/status',payload:statusDoc(env.f)})).status,200);
  assert.equal((await env.token({path:'/api/collected/status',bearer:OTHER_TOKEN,payload:statusDoc(env.f)})).error.status,401);
});

test('the real company server serves the collected API to an admin login with its CSRF token',{timeout:65000},async t=>{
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
      assert.equal((await call(person,'/api/collected')).body.sections.length,7);
      const item={id:'site:example',title:'Example studio',url:'https://example.test/',source:'Awwwards',collectedAt:'2026-12-02',firstSeenAt:'2026-12-02',
        facts:[{label:'제목 글꼴',value:'Inter 72px 700'}],readme:null,take:{where:'홈 첫 화면',how:'',gain:'',cost:'',risk:''},reviewers:['SOL'],localPath:''};
      const pushed=await call(tool,'/api/collected/design/snapshot','POST',{version:1,generatedAt:new Date().toISOString(),rows:[item],expectedExclusionsSeq:0});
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
      // 로컬 실행기(launch.mjs)처럼 SYNK_COMPANY_DATA만 있고 운영 표시가 없으면 판에 실린 해시를 쓰지 않는다 — 토큰 길은 없는 주소(GPT collect-server-backend GB2)
      assert.equal((await fetch(base+'/api/collected/status',{method:'POST',headers:{Authorization:'Bearer '+'x'.repeat(40),'content-type':'application/json'},body:'{}'})).status,404);
      // SYNK_COMPANY_DATA가 가리키는 다른 폴더에 맞는 꼴의 토큰 설정이 있어도, 그 토큰으로는 이 앱이 연 저장소의 칸을 쓰지도 판단을 읽지도 못한다(GPT collect-server-backend b GB1)
      const elsewhere={Authorization:'Bearer '+process.argv[2]};
      assert.equal((await fetch(base+'/api/collected/contest/decisions',{headers:elsewhere})).status,404);
      assert.equal((await fetch(base+'/api/collected/contest/push',{method:'POST',headers:{...elsewhere,'content-type':'application/json'},body:JSON.stringify({version:2,generatedAt:new Date().toISOString(),rows:[]})})).status,404);
      console.log('collected api verified');
    }finally{
      await app?.stop();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));assert.ok(directory.includes('synk-collected-server-'));
      await rm(directory,{recursive:true,force:true});
    }
    // 운영 컨테이너 표시(NODE_ENV=production · SYNK_COMPANY_DATA=/data, Dockerfile과 compose.yaml)가 둘 다 있어도, 앱이 연 저장소가 /data가 아니면
    // 판에 실린 해시를 쓰지 않는다 — 토큰 길은 없는 주소(GPT collect-server-backend b GB1). 이 앱은 /data를 읽지 않으므로 이 PC의 /data와 상관없다.
    // 표시 둘이 다 있고 /data를 연 운영 컨테이너만 판에 실린 해시를 쓰는 것과 표시 하나씩 따로는 「collectedPushPlace」 시험이 본다.
    process.env.NODE_ENV='production';process.env.SYNK_COMPANY_DATA='/data';
    const other=await mkdtemp(join(tmpdir(),'synk-collected-server-')),probe2=createServer();
    await new Promise(done=>probe2.listen(0,'127.0.0.1',done));const port2=probe2.address().port;await new Promise(done=>probe2.close(done));
    let prod;
    try{
      prod=createCompanyApp({dataDir:other,port:port2,allowTestHost:true,schedule:false,webPushEnabled:false,aiMarketEnabled:false,synkIdentityConfig:null,synkCustomerIdentityConfig:null,teachingConfig:null});
      await prod.start();
      assert.equal((await fetch('http://127.0.0.1:'+port2+'/api/collected/status',{method:'POST',headers:{Authorization:'Bearer '+'x'.repeat(40),'content-type':'application/json'},body:'{}'})).status,404);
      console.log('production markers verified');
    }finally{
      await prod?.stop();assert.equal(dirname(resolve(other)),resolve(tmpdir()));assert.ok(other.includes('synk-collected-server-'));
      await rm(other,{recursive:true,force:true});
    }
    // 운영 컨테이너처럼 표시 둘이 다 있고 앱이 연 저장소가 /data이면, 설정 파일이 없어도 판에 실린 해시로 토큰 길이 열려 틀린 토큰은 401이다.
    // server.mjs의 기본 설정이 process.env를 넘기지 않으면 표시를 못 봐 404가 되어 여기서 걸린다(GPT collect-server-backend 4회차 GA1).
    // 이 PC의 /data에는 쓰지 않는다: 저장소 파일은 임시 폴더에 두고 저장소가 알리는 자리만 /data로 바꾸며, 그 자리에서 이어지는 메신저 · 데모 폴더도 임시 폴더로 준다.
    // 이 PC의 /data에 토큰 설정 파일이 있으면 그것을 읽게 되므로 건너뛴다(부모도 같은 조건으로 본다).
    const {existsSync}=await import('node:fs'),{Store}=await import(new URL('./store.mjs',process.argv[1]).href),{COLLECTED_PUSH_FILE}=await import(new URL('./collected.mjs',process.argv[1]).href);
    if(existsSync(join('/data',COLLECTED_PUSH_FILE)))console.log('production data folder skipped');
    else{
      const hadData=existsSync('/data'),files=await mkdtemp(join(tmpdir(),'synk-collected-server-')),probe3=createServer();
      await new Promise(done=>probe3.listen(0,'127.0.0.1',done));const port3=probe3.address().port;await new Promise(done=>probe3.close(done));
      let live;
      try{
        const store=new Store(files);store.directory='/data';
        live=createCompanyApp({store,messengerDataDir:join(files,'messenger'),demoDataDir:join(files,'demo'),mediaCloud:false,port:port3,allowTestHost:true,schedule:false,webPushEnabled:false,aiMarketEnabled:false,synkIdentityConfig:null,synkCustomerIdentityConfig:null,teachingConfig:null});
        await live.start();const base3='http://127.0.0.1:'+port3,wrong={Authorization:'Bearer '+'x'.repeat(40)};
        assert.equal((await fetch(base3+'/api/collected/status',{method:'POST',headers:{...wrong,'content-type':'application/json'},body:'{}'})).status,401,'status with the shipped hash');
        assert.equal((await fetch(base3+'/api/collected/contest/decisions',{headers:wrong})).status,401,'decisions with the shipped hash');
        assert.equal((await fetch(base3+'/api/collected/contest/push',{method:'POST',headers:{...wrong,'content-type':'application/json'},body:'{}'})).status,401,'push with the shipped hash');
        console.log('production data folder verified');
      }finally{
        await live?.stop();assert.equal(existsSync('/data'),hadData,'the app did not make /data on this PC');
        assert.equal(dirname(resolve(files)),resolve(tmpdir()));assert.ok(files.includes('synk-collected-server-'));
        await rm(files,{recursive:true,force:true});
      }
    }
  };
  const {execFile}=await import('node:child_process'),{promisify}=await import('node:util');
  // 자식 서버의 SYNK_COMPANY_DATA는 앱이 열 저장소가 아닌 다른 폴더다. 그 폴더에는 다른 토큰의 맞는 꼴 설정을 둔다(GPT collect-server-backend b GB1).
  // 환경변수 토큰 설정은 비우고, 로컬 실행기처럼 운영 표시 NODE_ENV도 없앤다.
  const elsewhere=mkdtempSync(join(tmpdir(),'synk-collected-elsewhere-')),elsewhereToken='synthetic-collect-token-in-another-folder-01';
  t.after(()=>{assert.equal(dirname(resolve(elsewhere)),resolve(tmpdir()));rmSync(elsewhere,{recursive:true,force:true});});
  writeFileSync(join(elsewhere,COLLECTED_PUSH_FILE),JSON.stringify({version:1,tokenSha256:createHash('sha256').update(elsewhereToken).digest('hex'),sections:['contest','content']}));
  const env={...process.env,SYNK_COMPANY_DATA:elsewhere};delete env.SYNK_COLLECTED_PUSH_TOKEN_SHA256;delete env.SYNK_COLLECTED_PUSH_SECTIONS;delete env.NODE_ENV;
  const result=await promisify(execFile)(process.execPath,['--input-type=module','-e','('+run.toString()+')()',new URL('./server.mjs',import.meta.url).href,elsewhereToken],{encoding:'utf8',timeout:60000,maxBuffer:1024*1024,env});
  assert.match(result.stdout,/collected api verified/);
  assert.match(result.stdout,/production markers verified/);
  if(existsSync(join('/data',COLLECTED_PUSH_FILE)))t.diagnostic('이 PC의 /data에 토큰 설정 파일이 있어 운영 저장소 확인은 건너뜀');
  else assert.match(result.stdout,/production data folder verified/);
});

test('the real company server reads the token file from its data folder, takes boards up to 1.5MB without cookies and follows a changed file',{timeout:65000},async()=>{
  const run=async function(){
    const {default:assert}=await import('node:assert/strict');
    const {mkdtemp,rm,writeFile,utimes}=await import('node:fs/promises'),{tmpdir}=await import('node:os'),{join,dirname,resolve}=await import('node:path');
    const {createServer}=await import('node:net'),{createHash}=await import('node:crypto');
    const directory=await mkdtemp(join(tmpdir(),'synk-collected-token-')),file=join(directory,'collected-push.json');
    // 서버가 읽는 자리는 앱이 연 저장소(dataDir) 아래 collected-push.json이다. SYNK_COMPANY_DATA가 다른 곳(없는 폴더)을 가리켜도 그쪽을 읽지 않는다(GPT collect-server-backend b GB1).
    // 환경변수 길은 비워 둔다.
    process.env.SYNK_COMPANY_DATA=join(directory,'not-the-store');delete process.env.SYNK_COLLECTED_PUSH_TOKEN_SHA256;delete process.env.SYNK_COLLECTED_PUSH_SECTIONS;
    const tokens=['synthetic-collect-token-for-server-tests-1','synthetic-collect-token-for-server-tests-2'],sha=value=>createHash('sha256').update(value).digest('hex');
    let tick=Date.now();
    const setting=async token=>{await writeFile(file,JSON.stringify({version:1,tokenSha256:sha(token),sections:['contest','content']}));tick+=2000;await utimes(file,new Date(tick),new Date(tick));};
    await setting(tokens[0]);
    const {createCompanyApp}=await import(process.argv[1]);
    const probe=createServer();
    await new Promise(done=>probe.listen(0,'127.0.0.1',done));const port=probe.address().port;await new Promise(done=>probe.close(done));
    let app;
    try{
      app=createCompanyApp({dataDir:directory,port,allowTestHost:true,schedule:false,webPushEnabled:false,aiMarketEnabled:false,synkIdentityConfig:null,synkCustomerIdentityConfig:null,teachingConfig:null});
      const password='synthetic-collected-password',user=app.store.createUser({name:'Synthetic operator',email:'collected@example.test',role:'admin',password});
      await app.start();const base='http://127.0.0.1:'+port;
      const bearer=token=>({Authorization:'Bearer '+token,'content-type':'application/json'});
      const post=async(path,body,headers=bearer(tokens[0]))=>{const r=await fetch(base+path,{method:'POST',headers,body:typeof body==='string'?body:JSON.stringify(body)});return {status:r.status,body:await r.json().catch(()=>null)};};
      // 한도를 넘는 큰 본문은 새 연결로 보낸다. 서버는 413을 보낸 뒤 그 연결을 닫으므로, 보내는 쪽에서는 413 대신 연결 끊김으로 보일 수도 있다.
      const {request}=await import('node:http');
      const rawPost=(path,text,headers)=>new Promise(done=>{
        const req=request(base+path,{method:'POST',agent:false,headers:{'content-type':'application/json','content-length':Buffer.byteLength(text),...headers}},res=>{res.resume();res.on('end',()=>done(res.statusCode));res.on('error',()=>done(res.statusCode));});
        req.on('error',error=>done(String(error.code||error.message)));req.end(text);
      });
      const card=(i,pad)=>({id:'contest:'+i,title:'공모 '+i,url:'https://contest.example.test/'+i,source:'K-Startup',collectedAt:'2026-12-02',firstSeenAt:'2026-12-02',
        facts:[],readme:null,take:{where:pad,how:pad,gain:pad,cost:pad,risk:pad},reviewers:[],localPath:'',summary:pad,deadline:'2026-12-31'});
      const boardOf=pad=>JSON.stringify({version:2,generatedAt:new Date().toISOString(),rows:Array.from({length:300},(_,i)=>card(i,'가'.repeat(pad)))});
      // 300줄 판이 1.5MB 바로 아래면 받는다
      const near=boardOf(250),nearBytes=Buffer.byteLength(near);
      assert.ok(nearBytes>1400000&&nearBytes<=1500000,String(nearBytes));
      const stored=await post('/api/collected/contest/push',near);
      assert.equal(stored.status,200);assert.equal(stored.body.stored,true);assert.equal(stored.body.contentHash,stored.body.receivedHash);
      // 1.5MB를 넘으면 본문 판독기가 막고, 서 있는 판은 그대로다
      const over=boardOf(300);assert.ok(Buffer.byteLength(over)>1500000);
      const bigAnswer=await rawPost('/api/collected/contest/push',over,{Authorization:'Bearer '+tokens[0]});
      assert.ok([413,'ECONNRESET','EPIPE'].includes(bigAnswer),String(bigAnswer));
      assert.equal(app.store.get('collectedItems','contest').contentHash,stored.body.contentHash);
      // 회사 로그인 쿠키가 실리면 거절, 틀린 토큰 401, 맡지 않은 칸 403
      const login=await fetch(base+'/api/login',{method:'POST',headers:{Origin:base,'content-type':'application/json'},body:JSON.stringify({email:user.email,password})});
      const cookie=login.headers.get('set-cookie').split(';')[0],details=await login.json();
      const tiny={version:2,generatedAt:new Date().toISOString(),rows:[]};
      const withCookie=await post('/api/collected/contest/push',tiny,{...bearer(tokens[0]),Cookie:cookie});
      assert.equal(withCookie.status,403);assert.equal(withCookie.body.code,'SYNK_COLLECTED_TOKEN_ONLY');
      assert.equal((await post('/api/collected/contest/push',tiny,bearer('x'.repeat(40)))).status,401);
      assert.equal((await post('/api/collected/design/push',tiny)).status,403);
      assert.equal(app.store.get('collectedItems','contest').contentHash,stored.body.contentHash,'refused pushes left the board alone');
      // 사람이 화면에서 남긴 판단과 메모를 토큰으로 읽는다
      const decided=await fetch(base+'/api/collected/contest/decision',{method:'POST',headers:{Origin:base,Cookie:cookie,'content-type':'application/json','x-csrf-token':details.csrfToken,'Sec-Fetch-Site':'same-origin'},body:JSON.stringify({id:'contest:0',status:'안 씀',note:'자격 안 됨'})});
      assert.equal(decided.status,200);
      const read=await fetch(base+'/api/collected/contest/decisions',{headers:{Authorization:'Bearer '+tokens[0]}});
      assert.equal(read.status,200);
      const decisions=await read.json();
      assert.equal(decisions.section,'contest');assert.deepEqual(decisions.decisions.map(({decidedAt,...rest})=>rest),[{id:'contest:0',status:'안 씀',note:'자격 안 됨'}]);
      assert.equal(typeof decisions.decisions[0].decidedAt,'string');
      // 소식 문서: 받으면 관리자 요약에 받은 때와 함께 실리고, 64KB를 넘으면 막는다
      const news={version:1,generatedAt:new Date().toISOString(),lanes:{},jobs:[],quotas:{},screen:{pendingJudge:0,lastRunAt:null},outbox:{contest:{pendingSince:null,lastOkAt:null,failures:0}},alerts:[]};
      const sent=await post('/api/collected/status',news);
      assert.equal(sent.status,200);assert.equal(sent.body.stored,true);
      const summary=await (await fetch(base+'/api/collected',{headers:{Origin:base,Cookie:cookie}})).json();
      assert.equal(summary.status.receivedAt,sent.body.receivedAt);assert.equal(summary.sections.find(s=>s.section==='contest').undecided,299);
      const bigNews=await rawPost('/api/collected/status',JSON.stringify({...news,pad:'x'.repeat(70000)}),{Authorization:'Bearer '+tokens[0]});
      assert.ok([413,'ECONNRESET','EPIPE'].includes(bigNews),String(bigNews));
      assert.equal(app.store.get('collectedStatus','server').receivedAt,sent.body.receivedAt,'the refused news did not replace the stored one');
      // 파일을 바꾸면 다시 켜지 않아도 다음 요청부터 새 해시
      await setting(tokens[1]);
      assert.equal((await post('/api/collected/status',news)).status,401);
      assert.equal((await post('/api/collected/status',news,bearer(tokens[1]))).status,200);
      // 꼴이 틀린 파일은 셋 다 404
      await writeFile(file,'{"version":1}');tick+=2000;await utimes(file,new Date(tick),new Date(tick));
      assert.equal((await post('/api/collected/status',news,bearer(tokens[1]))).status,404);
      assert.equal((await post('/api/collected/contest/push',tiny,bearer(tokens[1]))).status,404);
      assert.equal((await fetch(base+'/api/collected/contest/decisions',{headers:{Authorization:'Bearer '+tokens[1]}})).status,404);
      console.log('collected token verified');
    }finally{
      await app?.stop();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));assert.ok(directory.includes('synk-collected-token-'));
      await rm(directory,{recursive:true,force:true});
    }
  };
  const {execFile}=await import('node:child_process'),{promisify}=await import('node:util');
  const result=await promisify(execFile)(process.execPath,['--input-type=module','-e','('+run.toString()+')()',new URL('./server.mjs',import.meta.url).href],{encoding:'utf8',timeout:60000,maxBuffer:1024*1024});
  assert.match(result.stdout,/collected token verified/);
  // 꼴 틀림은 서버 기록에 한 줄 남고, 해시 값은 기록에 없다
  assert.match(result.stderr,/SYNK_COLLECTED_PUSH_FILE_INVALID keys/);
  assert.doesNotMatch(result.stderr,/[0-9a-f]{64}/i);
});

test('the real session check drops a pushing login that ended or never existed, and keeps a live one (카본 collected-backend 끝판 A1)',t=>{
  const directory=mkdtempSync(join(tmpdir(),'synk-collected-alive-')),store=new Store(directory);
  t.after(()=>{store.close();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));rmSync(directory,{recursive:true,force:true});});
  // 세션 확인 함수를 바꿔 끼우지 않는다 — 서버 토큰 표를 읽는 storeSessionAlive가 돈다
  const service=createCollectedService({store});
  const robot=store.createUser({email:'robot@example.test',name:'Automation',role:'admin'});
  const until=new Date(Date.now()+3600000).toISOString();
  const ended=store.mint('session',robot.id,{},60),live=store.mint('session',robot.id,{},60),next=store.mint('session',robot.id,{},60);
  const board=()=>({version:1,generatedAt:new Date().toISOString(),rows:[],expectedExclusionsSeq:0});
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

// 공모 지도(2026-12-07): 자동화 서버가 올리는 한 판
const MAP_PATH='/api/collected/contest-map';
const mapPick=(over={})=>({id:'pick:ai-film',name:'AI 영상 공모',fullName:'2027 AI 영상 공모전',track:'AI 영상',deadline:'2026-12-20',deadlineText:'12월 20일 마감',
  url:'https://contest.example.test/ai-film',score:88,reasons:['무료 도구로 가능','상금이 큼'],summary:'1분 AI 영상을 받는 공모예요.',prizeManwon:1000,awardCount:12,
  participationReward:false,eligibility:'됨',urgent:true,...over});
const mapBoard=(over={})=>({id:'board:a',name:'A 공모',fullName:'A 공모 전체 이름',stage:'준비 중',kind:'영상',aiVideo:true,deadline:'2026-12-10 18:00',owner:'유호',
  result:null,next:{date:'2026-12-08',text:'편집본 확인'},...over});
const mapOpen=(over={})=>({id:'open:a',name:'열린 공모',fullName:'열린 공모 전체 이름',track:'SHIFT · AI',deadline:'',deadlineText:'상시',url:'https://open.example.test/a',
  unverified:false,eligibility:'확인 필요',foundBy:['gpt','grok'],score:71,recommended:true,urgent:false,reasons:['기획 글'],basis:'원문 둘째 문단.\n지원 자격.',
  paidToolRequired:false,onsiteRequired:false,prizeManwon:null,awardCount:null,participationReward:true,entryLimit:3,...over});
const contestMapInput=(f,over={})=>({version:1,generatedAt:f.iso(),asOf:'12월 2일 14시 기준',today:'2026-12-02',
  summary:{prep:2,wait:3,win:1,end:4,overdue:1,open:20,aiVideo:8,shift:5,recommended:6},topPicks:[mapPick()],board:[mapBoard(),mapBoard({id:'board:b',stage:'결과 기다림',deadline:'2026-12-01',result:{date:'',text:'1월 발표'},next:null})],
  open:[mapOpen(),mapOpen({id:'open:b',track:'기타 공모',deadlineChanged:'12월 15일에서 늘어남',paidToolQuote:'유료 요금제 필수',paidToolRequired:true})],...over});

test('the contest map shape is strict: known keys, http(s) links, real days, bounded counts and one id once',()=>{
  const f={iso:()=>'2026-12-02T05:00:00.000Z'},now=Date.parse('2026-12-02T05:00:00.000Z');
  const ok=contestMapDoc(contestMapInput(f),{now});
  assert.equal(ok.open[1].deadlineChanged,'12월 15일에서 늘어남');assert.equal(ok.board[0].deadline,'2026-12-10 18:00');
  const bad=[
    ['unknown top key',{...contestMapInput(f),extra:1}],
    ['missing top key',(({open,...rest})=>rest)(contestMapInput(f))],
    ['version',contestMapInput(f,{version:2})],
    ['future time',contestMapInput(f,{generatedAt:new Date(now+COLLECTED_LIMITS.futureSkewMs+60000).toISOString()})],
    ['non Z time',contestMapInput(f,{generatedAt:'2026-12-02T14:00:00+09:00'})],
    ['empty asOf',contestMapInput(f,{asOf:'  '})],
    ['long asOf',contestMapInput(f,{asOf:'가'.repeat(41)})],
    ['bad today',contestMapInput(f,{today:'2026-02-30'})],
    ['summary key',contestMapInput(f,{summary:{...contestMapInput(f).summary,more:1}})],
    ['summary range',contestMapInput(f,{summary:{...contestMapInput(f).summary,open:100001}})],
    ['javascript pick',contestMapInput(f,{topPicks:[mapPick({url:'javascript:alert(1)'})]})],
    ['pick track',contestMapInput(f,{topPicks:[mapPick({track:'영상'})]})],
    ['pick score',contestMapInput(f,{topPicks:[mapPick({score:101})]})],
    ['pick eligibility newline',contestMapInput(f,{topPicks:[mapPick({eligibility:'제한\n없음'})]})],
    ['pick unknown key',contestMapInput(f,{topPicks:[{...mapPick(),paidToolRequired:true}]})],
    ['too many picks',contestMapInput(f,{topPicks:Array.from({length:11},(_,i)=>mapPick({id:'p'+i}))})],
    ['board stage',contestMapInput(f,{board:[mapBoard({stage:'끝남'})]})],
    ['board deadline',contestMapInput(f,{board:[mapBoard({deadline:'2026-12-10 25:00'})]})],
    ['board result',contestMapInput(f,{board:[mapBoard({result:{date:'12월',text:''}})]})],
    ['board duplicate',contestMapInput(f,{board:[mapBoard(),mapBoard()]})],
    ['open duplicate',contestMapInput(f,{open:[mapOpen(),mapOpen()]})],
    ['open eligibility',contestMapInput(f,{open:[mapOpen({eligibility:'안 됨'})]})],
    ['open data url',contestMapInput(f,{open:[mapOpen({url:'data:text/html,x'})]})],
    ['open two lines',contestMapInput(f,{open:[mapOpen({name:'두\n줄'})]})],
    ['open awards zero',contestMapInput(f,{open:[mapOpen({awardCount:0})]})],
    ['open entry limit',contestMapInput(f,{open:[mapOpen({entryLimit:1001})]})],
    ['open finders',contestMapInput(f,{open:[mapOpen({foundBy:['a','b','c','d','e','f','g']})]})],
    ['open flag',contestMapInput(f,{open:[mapOpen({urgent:'yes'})]})],
    ['open deadline time',contestMapInput(f,{open:[mapOpen({deadline:'2026-12-10 18:00'})]})],
  ];
  for(const [label,input] of bad)assert.throws(()=>contestMapDoc(input,{now}),{status:400,code:'SYNK_COLLECTED_INVALID'},label);
});

test('contest map routes: login, admin, no demo, empty at first, then stored, read back and older or rival boards refused',async t=>{
  const {f,call}=routeHarness(t);
  assert.equal((await call({who:'nobody',path:MAP_PATH})).error.status,401);
  assert.equal((await call({who:'member',path:MAP_PATH})).error.status,403);
  assert.equal((await call({path:MAP_PATH,headers:{'x-synk-demo':'1'}})).error.code,'SYNK_COLLECTED_DEMO');
  assert.equal((await call({path:MAP_PATH,search:'?x=1'})).error.status,400);
  assert.equal((await call({path:MAP_PATH,headers:{'content-length':'3'}})).error.status,400);
  assert.equal((await call({path:MAP_PATH,method:'DELETE'})).error.status,405);
  const empty=await call({path:MAP_PATH});
  assert.equal(empty.status,200);assert.equal(empty.cache,'no-store');
  assert.deepEqual(empty.payload,{ready:false,generatedAt:null,receivedAt:null,map:null});
  const first=contestMapInput(f);
  const saved=await call({who:'robot',method:'POST',path:MAP_PATH,payload:first});
  assert.equal(saved.status,200);assert.equal(saved.limits.maxBytes,COLLECTED_LIMITS.bytes);
  assert.deepEqual([saved.payload.stored,saved.payload.changed,saved.payload.receivedAt],[true,true,f.iso()]);
  assert.match(saved.payload.contentHash,/^[0-9a-f]{64}$/);
  const read=await call({path:MAP_PATH});
  assert.equal(read.payload.ready,true);assert.equal(read.payload.generatedAt,first.generatedAt);assert.equal(read.payload.receivedAt,f.iso());
  assert.deepEqual(read.payload.map.topPicks,first.topPicks);assert.deepEqual(read.payload.map.open[1].paidToolQuote,'유료 요금제 필수');
  assert.equal(f.store.get(COLLECTED_KINDS.contestMap,'latest').receivedBy,f.robot.id);
  // 같은 판을 다시 보내면 받되 바뀐 것은 없다
  f.advance(1000);
  const again=await call({who:'robot',method:'POST',path:MAP_PATH,payload:first});
  assert.deepEqual([again.payload.stored,again.payload.changed,again.payload.contentHash],[true,false,saved.payload.contentHash]);
  // 같은 시각에 내용이 다른 판은 받지 않는다
  const rival=await call({who:'robot',method:'POST',path:MAP_PATH,payload:{...first,asOf:'다른 판'}});
  assert.deepEqual([rival.payload.stored,rival.payload.changed,rival.payload.contentHash],[false,false,saved.payload.contentHash]);
  // 새 판은 받고, 그 뒤에 온 옛 판은 받지 않는다
  f.advance(60000);
  const newer=await call({who:'robot',method:'POST',path:MAP_PATH,payload:contestMapInput(f,{asOf:'새 판'})});
  assert.deepEqual([newer.payload.stored,newer.payload.changed],[true,true]);
  const older=await call({who:'robot',method:'POST',path:MAP_PATH,payload:first});
  assert.deepEqual([older.payload.stored,older.payload.changed,older.payload.contentHash],[false,false,newer.payload.contentHash]);
  assert.equal((await call({path:MAP_PATH})).payload.map.asOf,'새 판');
});

test('contest map uploads refuse bad shapes, missing CSRF, other origins, a session lost while reading, deciding sessions; the uploading session cannot decide',async t=>{
  const {f,call,revoke}=routeHarness(t);
  const post=(payload,extra={})=>call({who:'robot',method:'POST',path:MAP_PATH,payload,...extra});
  for(const payload of [contestMapInput(f,{topPicks:[mapPick({url:'javascript:alert(1)'})]}),{...contestMapInput(f),extra:true},contestMapInput(f,{today:'2026-13-01'}),
    contestMapInput(f,{open:[mapOpen({deadline:'12/20'})]}),contestMapInput(f,{board:[mapBoard({result:{date:'2026-02-30',text:''}})]})]){
    const refused=await post(payload);assert.equal(refused.error.status,400);assert.equal(refused.error.code,'SYNK_COLLECTED_INVALID');
  }
  assert.equal((await post(contestMapInput(f),{headers:{'x-csrf-token':undefined}})).error.code,'SYNK_COLLECTED_CSRF');
  const noCsrf=await post(contestMapInput(f),{headers:{'x-csrf-token':'wrong'}});assert.equal(noCsrf.error.status,403);assert.equal(noCsrf.limits,undefined,'refused before reading the body');
  assert.equal((await post(contestMapInput(f),{headers:{origin:'https://evil.example'}})).error.code,'SYNK_COLLECTED_CSRF');
  assert.equal((await call({who:'member',method:'POST',path:MAP_PATH,payload:contestMapInput(f)})).error.status,403);
  assert.equal((await call({path:MAP_PATH})).payload.ready,false,'nothing stored yet');
  // 판단을 남긴 세션(h-admin)은 지도를 올리지 못한다
  push(f,'opensource',[row()]);
  assert.equal((await call({method:'POST',path:'/api/collected/opensource/decision',payload:{id:row().id,status:'보류'}})).status,200);
  const decider=await call({method:'POST',path:MAP_PATH,payload:contestMapInput(f)});
  assert.equal(decider.error.status,403);assert.equal(decider.error.code,'SYNK_COLLECTED_DECIDER');
  // 지도를 올린 세션(h-robot)은 판단을 쓰지 못한다
  assert.equal((await post(contestMapInput(f))).payload.stored,true);
  const pusher=await call({who:'robot',method:'POST',path:'/api/collected/opensource/decision',payload:{id:row().id,status:'써 볼 것'}});
  assert.equal(pusher.error.status,403);assert.equal(pusher.error.code,'SYNK_COLLECTED_PUSHER');
  // 본문을 읽는 사이에 로그아웃되면 받지 않는다
  f.advance(60000);
  revoke();
  assert.equal((await post(contestMapInput(f,{asOf:'늦은 판'}))).error.status,401);
  assert.notEqual(f.store.get(COLLECTED_KINDS.contestMap,'latest').map.asOf,'늦은 판');
  // 새 관리자 세션이 옛 판을 보내 stored:false여도 snapshot과 동일하게 자동화 업로더로 고정돼 판단을 쓰지 못한다
  const nowMs=Date.parse(f.iso());
  const staleCtx={session:'h-stale-uploader',expiresAt:new Date(nowMs+3600000).toISOString()};
  const staleRes=f.service.saveContestMap(f.robot,contestMapInput(f,{generatedAt:new Date(nowMs-120000).toISOString(),asOf:'아주 옛 판'}),staleCtx);
  assert.equal(staleRes.stored,false);
  assert.throws(()=>f.service.decide(f.robot,'opensource',{id:row().id,status:'써 볼 것'},staleCtx),{status:403,code:'SYNK_COLLECTED_PUSHER'});
});

test('contest map service checks admins and session on its own',t=>{
  const f=fixture(t);
  assert.throws(()=>f.service.contestMap(null),{status:401});
  assert.throws(()=>f.service.contestMap(f.member),{status:403});
  assert.throws(()=>f.service.saveContestMap(f.member,contestMapInput(f)),{status:403});
  assert.throws(()=>f.service.saveContestMap(f.robot,contestMapInput(f),{session:''}),{status:401});
  assert.equal(f.service.saveContestMap(f.robot,contestMapInput(f)).stored,true);
  assert.equal(f.service.contestMap(f.admin).map.summary.recommended,6);
});
