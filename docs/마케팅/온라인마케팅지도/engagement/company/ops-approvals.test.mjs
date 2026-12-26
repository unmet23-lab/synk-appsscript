import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {Store} from './store.mjs';
import {createOpsApprovalsService,normalizeOpsApprovalSnapshot,opsApprovalItem,opsApprovalLink,OPS_APPROVAL_KINDS,OPS_APPROVAL_LIMITS} from './ops-approvals.mjs';
import {createOpsApprovalRoutes} from './ops-approval-routes.mjs';
import {quoteBodyEnd,quoteFingerprint,sentByHand} from './inquiry-quote.mjs';

const ORIGIN='https://workspace.example.test';
const NOW=Date.parse('2026-12-07T03:00:00.000Z');
function fixture(t){
  const directory=mkdtempSync(join(tmpdir(),'synk-ops-approvals-')),store=new Store(directory);
  let now=NOW;
  const service=createOpsApprovalsService({store,clock:()=>new Date(now).toISOString()});
  const admin=store.createUser({email:'ops-admin@example.test',name:'Admin',role:'admin'}),robot=store.createUser({email:'ops-robot@example.test',name:'Automation',role:'admin'}),member=store.createUser({email:'ops-member@example.test',name:'Member',role:'member'});
  t.after(()=>{store.close();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));rmSync(directory,{recursive:true,force:true});});
  return {store,service,admin,robot,member,advance:ms=>{now+=ms;},iso:(offset=0)=>new Date(now+offset).toISOString()};
}
const item=(over={})=>({id:'reels-dm:ep12:fp1',kind:'reels-dm',title:'12화 릴스 댓글 DM 연결',summary:'댓글 단어 「신청」에 DM을 보냅니다.',
  detail:'안녕하세요! 신청 링크를 보내 드려요.\n공개 답글: DM으로 보내 드렸어요.',status:'pending',fingerprint:'fp-1',createdAt:'2026-12-07T02:00:00.000Z',
  updatedAt:'2026-12-07T02:10:00.000Z',okLabel:'DM 연결',noLabel:'건너뛰기',url:'https://www.instagram.com/reel/AbC123/',meta:{account:'synk.im',episode:'12화',keyword:'신청'},...over});
const patch=(over={})=>item({id:'auto-patch:origin-plan:7',kind:'auto-patch',title:'오리진 기획 대기 패치',okLabel:'반영',noLabel:'보류',url:'',
  fingerprint:'fp-patch',detail:'tools/a.js 수정, 시험 12개 통과',meta:{patchFiles:['tools/a.js','tests/a.test.js'],checksPassed:true},...over});
const sales=(over={})=>item({id:'sales-followup:acme:2',kind:'sales-followup',title:'에이크미 팔로업 초안',okLabel:'임시보관함에 저장',noLabel:'건너뛰기',url:'',
  fingerprint:'fp-sales',meta:{brand:'에이크미',stage:'2차 팔로업',daysSinceSent:5},...over});
const preview=(over={})=>item({id:'preview-approval:poster:3',kind:'preview-approval',title:'12월 포스터 시안',okLabel:'좋아',noLabel:'다시 요청',
  url:'https://claude.ai/artifact/poster',fingerprint:'fp-preview',meta:{choices:[{index:1,name:'A안',description:'밝은 배경'},{index:2,name:'B안',description:'어두운 배경'}],recommended:'A안'},...over});
const snap=(f,items,over={})=>({version:1,generatedAt:f.iso(),channel:'workspace',items,...over});
const push=(f,items,over={})=>f.service.sync(f.robot,snap(f,items,over));

// ── 서비스 ──

test('only admins read, decide, cancel or sync, and an empty box reads as no snapshot',t=>{
  const f=fixture(t);
  assert.throws(()=>f.service.workspace(null),{status:401,code:'SYNK_OPS_LOGIN'});
  assert.throws(()=>f.service.workspace(f.member),{status:403,code:'SYNK_OPS_ADMIN'});
  assert.throws(()=>f.service.sync(f.member,snap(f,[])),{status:403});
  assert.throws(()=>f.service.decide(f.member,{id:'x',fingerprint:'y',decision:'approve'}),{status:403});
  assert.throws(()=>f.service.cancel(f.member,{id:'x',decisionId:'00000000-0000-4000-8000-000000000000'}),{status:403});
  const empty=f.service.workspace(f.admin);
  assert.equal(empty.hasSnapshot,false);assert.deepEqual(empty.items,[]);assert.equal(empty.counts.total,0);
  assert.deepEqual(empty.counts.byKind,{'reels-dm':0,'auto-patch':0,'sales-followup':0,'preview-approval':0});
});

test('a snapshot is stored in the documents table and read back with counts by kind and group',t=>{
  const f=fixture(t);
  const result=push(f,[item(),patch({status:'executing'}),sales({status:'done',meta:{resultSummary:'임시보관함에 저장했어요'}}),preview({status:'failed',meta:{errorSummary:'시안 파일이 없어요'}})],
    {serverHandoff:[{job:'origin-plan',applied24h:3,applied7d:12,already7d:1,conflict7d:0,rejected7d:0,pending:0,verdict:'서버만으로 충분',canDisableApp:true}]});
  assert.equal(result.ok,true);assert.equal(result.stored,true);assert.equal(result.reason,'');assert.equal(result.revision,1);
  assert.deepEqual(result.pendingDecisions,[]);
  assert.equal(f.store.all(OPS_APPROVAL_KINDS.snapshot).length,1);
  const view=f.service.workspace(f.admin);
  assert.equal(view.hasSnapshot,true);assert.equal(view.channel,'workspace');assert.equal(view.revision,1);
  assert.deepEqual(view.counts,{total:4,pending:1,waitingPc:0,active:1,done:2,byKind:{'reels-dm':1,'auto-patch':1,'sales-followup':1,'preview-approval':1}});
  assert.equal(view.serverHandoff[0].canDisableApp,true);
  assert.equal(view.items[0].pendingDecision,null);
  assert.equal(view.items[0].okLabel,'DM 연결');
  // 라벨이 비면 기본 글을 쓴다
  assert.deepEqual([opsApprovalItem(item({okLabel:'',noLabel:undefined})).okLabel,opsApprovalItem(item({okLabel:'',noLabel:undefined})).noLabel],['승인','건너뛰기']);
});

test('the snapshot schema refuses unknown keys, kinds, statuses, links, control characters and oversized fields',t=>{
  const f=fixture(t);
  const bad=(items,over={},code='SYNK_OPS_INVALID')=>assert.throws(()=>push(f,items,over),{status:400,code});
  bad([{...item(),secret:'x'}]);
  bad([item({kind:'mail-send'})]);
  bad([item({status:'sent'})]);
  bad([item({url:'javascript:alert(1)'})]);
  bad([item({url:'https://user:pw@example.test/'})]);
  bad([item({url:'ftp://example.test/x'})]);
  bad([item({title:'제목\u0007'})]);
  bad([item({title:'두\n줄'})]);
  bad([item({detail:'a‮b'})]);
  bad([item({id:'../../etc passwd'})]);
  bad([item({id:''})]);
  bad([item({fingerprint:''})]);
  bad([item({fingerprint:'x'.repeat(129)})]);
  bad([item({title:'가'.repeat(201)})]);
  bad([item({summary:'가'.repeat(501)})]);
  bad([item({detail:'가'.repeat(4501)})]);
  bad([item({okLabel:'가'.repeat(41)})]);
  bad([item({createdAt:'어제'})]);
  bad([item({meta:{phone:'010'}})]);
  bad([item({meta:{patchFiles:Array.from({length:31},(_,i)=>`f${i}.js`)}})]);
  bad([item({meta:{checksPassed:'yes'}})]);
  bad([item({meta:{choices:Array.from({length:7},(_,i)=>({index:i,name:`안${i}`}))}})]);
  bad([item({meta:{choices:[{index:1,name:'A'},{index:1,name:'B'}]}})]);
  bad([item({meta:{resultSummary:'가'.repeat(301)}})]);
  bad([item(),item()],{},'SYNK_OPS_INVALID');
  bad([item()],{channel:'email'});
  bad([item()],{version:2});
  bad([item()],{extra:true});
  bad([item()],{ackIds:['not-a-uuid']});
  bad([item()],{ackIds:Array.from({length:201},()=>'00000000-0000-4000-8000-000000000000')});
  bad([item()],{serverHandoff:[{job:'x',token:'y'}]});
  bad([item()],{serverHandoff:Array.from({length:21},(_,i)=>({job:`j${i}`}))});
  bad(Array.from({length:201},(_,i)=>item({id:`r${i}`})));
  bad([item()],{generatedAt:new Date(NOW+6*60000).toISOString()});
  bad([item()],{generatedAt:'2026-02-30T00:00:00Z'});
  assert.equal(opsApprovalLink(''),'');assert.throws(()=>opsApprovalLink('https://a.test/x?y=1'),{status:400});
  assert.equal(f.service.workspace(f.admin).hasSnapshot,false,'nothing was stored by refused snapshots');
});

test('a snapshot over 900KB is refused with 413',t=>{
  const f=fixture(t);
  const big=Array.from({length:200},(_,i)=>item({id:`r${i}`,detail:'가'.repeat(1600)}));
  assert.throws(()=>normalizeOpsApprovalSnapshot(snap(f,big),{now:NOW}),{status:413,code:'SYNK_OPS_TOO_LARGE'});
  assert.ok(OPS_APPROVAL_LIMITS.bytes===900*1024);
});

test('an older snapshot never replaces a newer one, but acks and pending decisions still flow',t=>{
  const f=fixture(t);
  const early=f.iso(-60000);
  push(f,[item()]);
  const {decision}=f.service.decide(f.admin,{id:item().id,fingerprint:'fp-1',decision:'approve'});
  const late=push(f,[item({title:'늦게 읽은 옛 판'})],{generatedAt:early});
  assert.equal(late.stored,false);assert.equal(late.reason,'older');assert.equal(late.revision,1);
  assert.deepEqual(late.pendingDecisions.map(d=>d.decisionId),[decision.decisionId]);
  assert.equal(f.service.workspace(f.admin).items[0].title,item().title);
  const acked=push(f,[item()],{generatedAt:early,ackIds:[decision.decisionId]});
  assert.equal(acked.stored,false);assert.equal(acked.reason,'older');assert.deepEqual(acked.pendingDecisions,[]);
  // PC가 받아 간 줄은 옛 판 때문에 아직 pending이어도 다시 결정 단추를 그리지 않는다
  const view=f.service.workspace(f.admin);
  assert.equal(view.items[0].pcReceived,true);assert.equal(view.counts.pending,0);assert.equal(view.counts.waitingPc,1);
  assert.throws(()=>f.service.decide(f.admin,{id:item().id,fingerprint:'fp-1',decision:'approve'}),{status:409,code:'SYNK_OPS_ALREADY_DECIDED'});
});

test('decide, sync returns it, ackIds removes it: the two step hand-off is idempotent',t=>{
  const f=fixture(t);
  push(f,[item(),patch()]);
  const {ok,decision}=f.service.decide(f.admin,{id:patch().id,fingerprint:'fp-patch',decision:'approve'});
  assert.equal(ok,true);assert.match(decision.decisionId,/^[0-9a-f-]{36}$/);assert.equal(decision.canCancel,true);
  assert.equal(f.store.all(OPS_APPROVAL_KINDS.decisions).length,1);
  const view=f.service.workspace(f.admin),row=view.items.find(i=>i.id===patch().id);
  assert.equal(row.pendingDecision.decisionId,decision.decisionId);assert.equal(row.pendingDecision.decision,'approve');
  assert.equal(view.counts.pending,1);assert.equal(view.counts.waitingPc,1);
  f.advance(1000);
  const first=push(f,[item(),patch()]);
  assert.equal(first.stored,true);assert.equal(first.revision,2);
  assert.deepEqual(first.pendingDecisions.map(({decisionId,id,kind,fingerprint,decision})=>({decisionId,id,kind,fingerprint,decision})),
    [{decisionId:decision.decisionId,id:patch().id,kind:'auto-patch',fingerprint:'fp-patch',decision:'approve'}]);
  // 응답을 잃어도 다음 sync가 같은 결정을 다시 준다
  f.advance(1000);
  assert.deepEqual(push(f,[item(),patch()]).pendingDecisions.map(d=>d.decisionId),[decision.decisionId]);
  f.advance(1000);
  const acked=push(f,[item(),patch({status:'approved'})],{ackIds:[decision.decisionId]});
  assert.deepEqual(acked.pendingDecisions,[]);assert.equal(acked.counts.active,1);
  assert.equal(f.store.all(OPS_APPROVAL_KINDS.decisions).length,0);
  assert.ok(f.store.get(OPS_APPROVAL_KINDS.meta,'meta').acked.some(entry=>entry.decisionId===decision.decisionId));
  // 같은 ack를 또 보내도 아무 일 없다
  f.advance(1000);
  const again=push(f,[item(),patch({status:'done'})],{ackIds:[decision.decisionId]});
  assert.deepEqual(again.pendingDecisions,[]);
  assert.equal(f.store.get(OPS_APPROVAL_KINDS.meta,'meta').acked.filter(entry=>entry.decisionId===decision.decisionId).length,1);
});

test('stored snapshots clear decisions on rows that left pending or changed fingerprint, but keep a row that briefly disappeared',t=>{
  const f=fixture(t);
  push(f,[item(),patch(),sales()]);
  const decided={};
  for(const [id,fp] of [[item().id,'fp-1'],[patch().id,'fp-patch'],[sales().id,'fp-sales']])decided[id]=f.service.decide(f.admin,{id,fingerprint:fp,decision:'reject'}).decision.decisionId;
  f.advance(1000);
  // 패치 줄이 이번 판에서 잠시 빠졌다(상태 파일을 일시적으로 못 읽은 회차 등). 끝난 줄과 지문이 바뀐 줄만 정리한다
  const result=push(f,[item({status:'done_rejected'}),sales({fingerprint:'fp-sales-2'})]);
  // 빠진 줄의 결정은 보존만 하고 PC에 보내지 않는다(전달 표시도 없다)
  assert.deepEqual(result.pendingDecisions,[]);
  assert.deepEqual(f.store.all(OPS_APPROVAL_KINDS.decisions).map(d=>d.id),[patch().id]);
  assert.equal(f.store.get(OPS_APPROVAL_KINDS.decisions,patch().id).dispatchedAt,undefined);
  const view=f.service.workspace(f.admin);
  assert.equal(view.items.find(i=>i.id===sales().id).pendingDecision,null);
  assert.equal(view.counts.pending,1);
  // 다음 판에 같은 id와 지문으로 돌아오면 결정이 그대로 붙어 있고 PC에 다시 전달된다
  f.advance(1000);
  const back=push(f,[item({status:'done_rejected'}),patch(),sales({fingerprint:'fp-sales-2'})]);
  assert.deepEqual(back.pendingDecisions.map(d=>[d.id,d.decisionId]),[[patch().id,decided[patch().id]]]);
  const row=f.service.workspace(f.admin).items.find(i=>i.id===patch().id);
  assert.equal(row.pendingDecision.decisionId,decided[patch().id]);assert.equal(row.pendingDecision.canCancel,false);
  // 돌아온 줄의 지문이 바뀌었으면 그때 정리한다
  f.advance(1000);
  assert.deepEqual(push(f,[patch({fingerprint:'fp-patch-2'})]).pendingDecisions,[]);
  assert.equal(f.store.all(OPS_APPROVAL_KINDS.decisions).length,0);
});

test('r3 GA3: an older request without the row neither sends nor locks a decision on a row the stored snapshot still has',t=>{
  const f=fixture(t);
  const early=f.iso(-60000);
  push(f,[item(),patch()]);
  const {decision}=f.service.decide(f.admin,{id:item().id,fingerprint:'fp-1',decision:'approve'});
  // 저장된 판에는 A가 같은 지문의 pending으로 있지만, 늦게 도착한 옛 판에는 A가 없다
  const late=push(f,[patch()],{generatedAt:early});
  assert.equal(late.stored,false);assert.equal(late.reason,'older');
  assert.deepEqual(late.pendingDecisions,[]);assert.deepEqual(late.orphanedDecisions,[]);
  assert.equal(f.store.get(OPS_APPROVAL_KINDS.decisions,item().id).dispatchedAt,undefined,'not locked');
  // 옛 판의 A가 지문이 다르거나 pending이 아니어도 보내지 않고, 지우지도 않는다(older는 무효화 근거가 아니다)
  assert.deepEqual(push(f,[item({fingerprint:'fp-old'}),patch()],{generatedAt:early}).pendingDecisions,[]);
  assert.deepEqual(push(f,[item({status:'approved'}),patch()],{generatedAt:early}).pendingDecisions,[]);
  assert.equal(f.store.get(OPS_APPROVAL_KINDS.decisions,item().id)?.decisionId,decision.decisionId);
  assert.equal(f.store.get(OPS_APPROVAL_KINDS.decisions,item().id).dispatchedAt,undefined);
  assert.equal(f.service.workspace(f.admin).items.find(i=>i.id===item().id).pendingDecision.canCancel,true);
  // 세 쪽(저장 판, 요청 판, 결정)이 모두 맞는 다음 회차에야 전달된다
  f.advance(1000);
  assert.deepEqual(push(f,[item(),patch()]).pendingDecisions.map(d=>d.decisionId),[decision.decisionId]);
});

test('r3 GA4: a decision outside the snapshot for 31 or 60 days is never dropped by time, is listed as orphaned, and a confirmed invalid ack clears it without marking it received',t=>{
  const f=fixture(t);
  push(f,[item(),patch()]);
  const {decision}=f.service.decide(f.admin,{id:patch().id,fingerprint:'fp-patch',decision:'approve'});
  f.advance(1000);
  const gone=push(f,[item()]);
  assert.deepEqual(gone.pendingDecisions,[]);
  assert.deepEqual(gone.orphanedDecisions,[{decisionId:decision.decisionId,id:patch().id,kind:'auto-patch',fingerprint:'fp-patch',decidedAt:decision.decidedAt}]);
  for(const days of [31,29]){
    f.advance(days*86400000);
    const r=push(f,[item()]);
    assert.deepEqual(r.pendingDecisions,[]);assert.deepEqual(r.orphanedDecisions.map(d=>d.decisionId),[decision.decisionId]);
    assert.equal(f.store.get(OPS_APPROVAL_KINDS.decisions,patch().id)?.decisionId,decision.decisionId,`kept after ${days} more days`);
    assert.equal(f.store.get(OPS_APPROVAL_KINDS.decisions,patch().id).missingSince,undefined);
    assert.equal(f.store.get(OPS_APPROVAL_KINDS.decisions,patch().id).dispatchedAt,undefined);
  }
  // 관리자 화면도 판 밖의 결정을 보여 주고, 아직 전달되지 않았으니 되돌릴 수 있다
  assert.deepEqual(f.service.workspace(f.admin).orphanedDecisions,[{decisionId:decision.decisionId,id:patch().id,kind:'auto-patch',title:patch().title,decidedAt:decision.decidedAt,canCancel:true}]);
  // ACK 확인 전용(pullDecisions:false)과 older 요청에는 고아 목록을 싣지 않는다
  f.advance(1000);
  assert.deepEqual(push(f,[item()],{pullDecisions:false}).orphanedDecisions,[]);
  assert.deepEqual(push(f,[item()],{generatedAt:f.iso(-5000)}).orphanedDecisions,[]);
  // PC가 로컬에서 무효를 확정해 돌려보낸다(older 요청이어도 처리된다)
  const cleared=push(f,[item()],{generatedAt:f.iso(-5000),invalidAckIds:[decision.decisionId.toUpperCase()]});
  assert.equal(cleared.reason,'older');assert.deepEqual(cleared.orphanedDecisions,[]);
  assert.equal(f.store.all(OPS_APPROVAL_KINDS.decisions).length,0);
  assert.equal((f.store.get(OPS_APPROVAL_KINDS.meta,'meta')?.acked||[]).some(e=>e.decisionId===decision.decisionId),false,'never recorded as received');
  assert.deepEqual(f.service.workspace(f.admin).orphanedDecisions,[]);
  // 줄이 다시 나타나면 「PC가 받음」이 아니고 다시 결정할 수 있다
  f.advance(1000);
  push(f,[item(),patch()]);
  const row=f.service.workspace(f.admin).items.find(i=>i.id===patch().id);
  assert.equal(row.pcReceived,false);assert.equal(row.pendingDecision,null);
  const again=f.service.decide(f.admin,{id:patch().id,fingerprint:'fp-patch',decision:'reject'}).decision;
  assert.notEqual(again.decisionId,decision.decisionId);
  // 이미 지워진 결정의 무효 ack가 또 와도 새 결정은 건드리지 않는다
  f.advance(1000);
  push(f,[item(),patch()],{invalidAckIds:[decision.decisionId],pullDecisions:false});
  assert.equal(f.store.get(OPS_APPROVAL_KINDS.decisions,patch().id)?.decisionId,again.decisionId);
  // invalidAckIds도 UUID 배열만, 200개까지만 받는다
  assert.throws(()=>push(f,[item()],{invalidAckIds:['nope']}),{status:400,code:'SYNK_OPS_INVALID'});
  assert.throws(()=>push(f,[item()],{invalidAckIds:'x'}),{status:400,code:'SYNK_OPS_INVALID'});
  assert.throws(()=>push(f,[item()],{invalidAckIds:Array.from({length:OPS_APPROVAL_LIMITS.ackIds+1},(_,i)=>`00000000-0000-4000-8000-${String(i).padStart(12,'0')}`)}),{status:400,code:'SYNK_OPS_INVALID'});
  assert.deepEqual(normalizeOpsApprovalSnapshot(snap(f,[item()]),{now:NOW+400*86400000}).invalidAckIds,[]);
});

test('a decision on a row missing from the current snapshot is kept, never sent or locked, and sent once the row comes back',t=>{
  const f=fixture(t);
  push(f,[item(),patch()]);
  const {decision}=f.service.decide(f.admin,{id:item().id,fingerprint:'fp-1',decision:'approve'});
  f.advance(1000);
  const gone=push(f,[patch()]);
  assert.deepEqual(gone.pendingDecisions,[]);
  assert.equal(f.store.get(OPS_APPROVAL_KINDS.decisions,item().id).dispatchedAt,undefined);
  // 옛 판(older)이 와서 판이 그대로여도 마찬가지다
  const older=push(f,[item(),patch()],{generatedAt:f.iso(-5000)});
  assert.equal(older.stored,false);assert.deepEqual(older.pendingDecisions,[]);
  // 같은 id인데 지문이 다르거나 pending이 아닌 판에 있으면 보내지 않는다(저장 시 정리된다)
  f.advance(1000);
  const back=push(f,[item(),patch()]);
  assert.deepEqual(back.pendingDecisions.map(d=>[d.id,d.decisionId]),[[item().id,decision.decisionId]]);
  assert.ok(f.store.get(OPS_APPROVAL_KINDS.decisions,item().id).dispatchedAt);
  assert.throws(()=>f.service.cancel(f.admin,{id:item().id,decisionId:decision.decisionId}),{status:409,code:'SYNK_OPS_RECEIVED'});
  f.advance(1000);
  assert.deepEqual(push(f,[item({status:'approved'}),patch()],{ackIds:[decision.decisionId]}).pendingDecisions,[]);
  assert.equal(f.store.all(OPS_APPROVAL_KINDS.decisions).length,0);
});

test('an ack only sync (pullDecisions:false) records acks and the snapshot but neither sends nor locks new decisions',t=>{
  const f=fixture(t);
  push(f,[item(),patch()]);
  const a=f.service.decide(f.admin,{id:item().id,fingerprint:'fp-1',decision:'approve'}).decision;
  f.advance(1000);
  assert.deepEqual(push(f,[item(),patch()]).pendingDecisions.map(d=>d.decisionId),[a.decisionId]);
  // 1차 sync 직후 관리자가 새 결정 B를 내렸다
  const b=f.service.decide(f.admin,{id:patch().id,fingerprint:'fp-patch',decision:'reject'}).decision;
  f.advance(1000);
  const second=push(f,[item({status:'approved'}),patch()],{ackIds:[a.decisionId],pullDecisions:false});
  assert.equal(second.stored,true);assert.deepEqual(second.pendingDecisions,[]);
  assert.ok(f.store.get(OPS_APPROVAL_KINDS.meta,'meta').acked.some(e=>e.decisionId===a.decisionId),'the ack is recorded');
  assert.equal(f.store.get(OPS_APPROVAL_KINDS.decisions,item().id),null,'the acked decision is removed');
  assert.equal(f.store.get(OPS_APPROVAL_KINDS.decisions,patch().id).dispatchedAt,undefined);
  assert.equal(f.service.workspace(f.admin).items.find(i=>i.id===patch().id).pendingDecision.canCancel,true);
  // B는 아직 되돌릴 수 있다
  assert.deepEqual(f.service.cancel(f.admin,{id:patch().id,decisionId:b.decisionId}),{ok:true,cancelled:true});
  const c=f.service.decide(f.admin,{id:patch().id,fingerprint:'fp-patch',decision:'approve'}).decision;
  // 다음 일반 sync(pullDecisions:true)에서 정상 전달·잠금된다
  f.advance(1000);
  const third=push(f,[item({status:'approved'}),patch()],{pullDecisions:true});
  assert.deepEqual(third.pendingDecisions.map(d=>d.decisionId),[c.decisionId]);
  assert.throws(()=>f.service.cancel(f.admin,{id:patch().id,decisionId:c.decisionId}),{status:409,code:'SYNK_OPS_RECEIVED'});
  // pullDecisions는 참거짓만 받는다
  assert.throws(()=>push(f,[item()],{pullDecisions:'no'}),{status:400,code:'SYNK_OPS_INVALID'});
  assert.throws(()=>push(f,[item()],{pullDecisions:0}),{status:400,code:'SYNK_OPS_INVALID'});
  assert.equal(normalizeOpsApprovalSnapshot(snap(f,[item()]),{now:NOW+10000}).pullDecisions,true);
});

test('a snapshot with the same generatedAt never overwrites the stored one, only a strictly later one does',t=>{
  const f=fixture(t);
  const at=f.iso();
  assert.equal(push(f,[item({status:'done'})],{generatedAt:at}).stored,true);
  const decisionless=push(f,[item()],{generatedAt:at});
  assert.equal(decisionless.stored,false);assert.equal(decisionless.reason,'older');assert.equal(decisionless.revision,1);
  assert.equal(f.service.workspace(f.admin).items[0].status,'done','the finished snapshot stays');
  f.advance(1);
  const next=push(f,[item()],{generatedAt:new Date(Date.parse(at)+1).toISOString()});
  assert.equal(next.stored,true);assert.equal(next.revision,2);
  assert.equal(f.service.workspace(f.admin).items[0].status,'pending');
});

test('links with a query string or a fragment are refused because they often carry access tokens',t=>{
  const f=fixture(t);
  assert.throws(()=>push(f,[item({url:'https://example.test/preview?access_token=fixture'})]),{status:400,code:'SYNK_OPS_INVALID'});
  assert.throws(()=>push(f,[item({url:'https://example.test/preview#token=1'})]),{status:400,code:'SYNK_OPS_INVALID'});
  assert.equal(f.service.workspace(f.admin).hasSnapshot,false);
  assert.equal(push(f,[item({url:'https://example.test/reel/123/'})]).stored,true);
  assert.equal(f.service.workspace(f.admin).items[0].url,'https://example.test/reel/123/');
});

test('once a sync has handed a decision to the PC it can no longer be cancelled, and it keeps being resent until acked',t=>{
  const f=fixture(t);
  push(f,[item()]);
  const {decision}=f.service.decide(f.admin,{id:item().id,fingerprint:'fp-1',decision:'approve'});
  assert.equal(f.service.workspace(f.admin).items[0].pendingDecision.canCancel,true);
  f.advance(1000);
  const first=push(f,[item()]);
  assert.deepEqual(first.pendingDecisions.map(d=>d.decisionId),[decision.decisionId]);
  assert.ok(f.store.get(OPS_APPROVAL_KINDS.decisions,item().id).dispatchedAt,'the hand-off time is stored');
  // PC가 아직 ack를 보내지 않았어도 되돌리기는 받지 않는다(PC가 이미 실행했을 수 있다)
  assert.throws(()=>f.service.cancel(f.admin,{id:item().id,decisionId:decision.decisionId}),{status:409,code:'SYNK_OPS_RECEIVED'});
  const view=f.service.workspace(f.admin);
  assert.equal(view.items[0].pendingDecision.canCancel,false);
  // ack 없는 두 번째 sync도 같은 결정을 다시 준다(응답 유실 대비)
  f.advance(1000);
  assert.deepEqual(push(f,[item()]).pendingDecisions.map(d=>d.decisionId),[decision.decisionId]);
  f.advance(1000);
  assert.deepEqual(push(f,[item()],{ackIds:[decision.decisionId]}).pendingDecisions,[]);
});

test('the meta ack list keeps only the latest 500 ids',t=>{
  const f=fixture(t);
  push(f,[item()]);
  const ids=n=>Array.from({length:200},(_,i)=>`00000000-0000-4000-8000-${String(n*1000+i).padStart(12,'0')}`);
  for(let round=0;round<3;round++){f.advance(1000);push(f,[item()],{ackIds:ids(round)});}
  const acked=f.store.get(OPS_APPROVAL_KINDS.meta,'meta').acked;
  assert.equal(acked.length,500);assert.equal(acked.at(-1).decisionId,ids(2).at(-1));assert.equal(acked[0].decisionId,ids(0)[100]);
});

test('decide refuses a changed fingerprint, a second decision, a missing row and rows already running or done with 409',t=>{
  const f=fixture(t);
  assert.throws(()=>f.service.decide(f.admin,{id:item().id,fingerprint:'fp-1',decision:'approve'}),{status:409,code:'SYNK_OPS_NO_SNAPSHOT'});
  push(f,[item(),patch({status:'executing'}),sales({status:'done'})]);
  assert.throws(()=>f.service.decide(f.admin,{id:item().id,fingerprint:'fp-other',decision:'approve'}),{status:409,code:'SYNK_OPS_ITEM_CHANGED'});
  assert.throws(()=>f.service.decide(f.admin,{id:'reels-dm:missing',fingerprint:'fp-1',decision:'approve'}),{status:409,code:'SYNK_OPS_ITEM_CHANGED'});
  assert.throws(()=>f.service.decide(f.admin,{id:patch().id,fingerprint:'fp-patch',decision:'approve'}),{status:409,code:'SYNK_OPS_NOT_PENDING'});
  assert.throws(()=>f.service.decide(f.admin,{id:sales().id,fingerprint:'fp-sales',decision:'reject'}),{status:409,code:'SYNK_OPS_NOT_PENDING'});
  f.service.decide(f.admin,{id:item().id,fingerprint:'fp-1',decision:'approve'});
  assert.throws(()=>f.service.decide(f.admin,{id:item().id,fingerprint:'fp-1',decision:'reject'}),{status:409,code:'SYNK_OPS_ALREADY_DECIDED'});
  assert.throws(()=>f.service.decide(f.admin,{id:item().id,fingerprint:'fp-1',decision:'maybe'}),{status:400});
  assert.throws(()=>f.service.decide(f.admin,{id:item().id,fingerprint:'fp-1',decision:'approve',extra:1}),{status:400});
});

test('preview approval takes choose with a listed choice and feedback, and other kinds refuse choose',t=>{
  const f=fixture(t);
  push(f,[item(),preview(),preview({id:'preview-approval:single',fingerprint:'fp-single',meta:{}})]);
  assert.throws(()=>f.service.decide(f.admin,{id:item().id,fingerprint:'fp-1',decision:'choose',choiceIndex:1}),{status:400});
  assert.throws(()=>f.service.decide(f.admin,{id:preview().id,fingerprint:'fp-preview',decision:'choose'}),{status:400});
  assert.throws(()=>f.service.decide(f.admin,{id:preview().id,fingerprint:'fp-preview',decision:'choose',choiceIndex:9}),{status:400});
  assert.throws(()=>f.service.decide(f.admin,{id:preview().id,fingerprint:'fp-preview',decision:'choose',choiceIndex:1.5}),{status:400});
  assert.throws(()=>f.service.decide(f.admin,{id:preview().id,fingerprint:'fp-preview',decision:'approve',choiceIndex:1}),{status:400});
  assert.throws(()=>f.service.decide(f.admin,{id:'preview-approval:single',fingerprint:'fp-single',decision:'choose',choiceIndex:0}),{status:400});
  // 후보가 여럿인 시안은 PC(시안승인 외부결정적용)처럼 그냥 좋아를 받지 않고 후보를 고르게 한다
  assert.throws(()=>f.service.decide(f.admin,{id:preview().id,fingerprint:'fp-preview',decision:'approve'}),{status:400,code:'SYNK_OPS_CHOICE_REQUIRED',message:'후보가 여럿인 시안은 후보를 직접 골라 주세요.'});
  assert.throws(()=>f.service.decide(f.admin,{id:preview().id,fingerprint:'fp-preview',decision:'reject',feedback:'가'.repeat(601)}),{status:400});
  assert.throws(()=>f.service.decide(f.admin,{id:preview().id,fingerprint:'fp-preview',decision:'reject',feedback:'a\u0000b'}),{status:400});
  const chosen=f.service.decide(f.admin,{id:preview().id,fingerprint:'fp-preview',decision:'choose',choiceIndex:2,feedback:'B안으로 가요'});
  assert.equal(chosen.decision.choiceIndex,2);assert.equal(chosen.decision.feedback,'B안으로 가요');
  const again=f.service.decide(f.admin,{id:'preview-approval:single',fingerprint:'fp-single',decision:'reject',feedback:'  글씨를 더 크게  '});
  // 후보가 하나뿐인 시안은 좋아를 그대로 받는다
  f.advance(1);
  push(f,[item(),preview(),preview({id:'preview-approval:single',fingerprint:'fp-single',meta:{}}),preview({id:'preview-approval:one',fingerprint:'fp-one',meta:{choices:[{index:1,name:'A안'}]}})]);
  assert.equal(f.service.decide(f.admin,{id:'preview-approval:one',fingerprint:'fp-one',decision:'approve'}).decision.decision,'approve');
  assert.equal(again.decision.feedback,'글씨를 더 크게');
  f.advance(1000);
  const sent=push(f,[item(),preview(),preview({id:'preview-approval:single',fingerprint:'fp-single',meta:{}}),preview({id:'preview-approval:one',fingerprint:'fp-one',meta:{choices:[{index:1,name:'A안'}]}})]).pendingDecisions;
  assert.deepEqual(sent.map(d=>[d.id,d.decision,d.choiceIndex,d.feedback]),[[preview().id,'choose',2,'B안으로 가요'],['preview-approval:single','reject',null,'글씨를 더 크게'],['preview-approval:one','approve',null,'']]);
});

test('cancel removes a decision the PC has not received, and refuses once the PC acked it',t=>{
  const f=fixture(t);
  push(f,[item(),patch()]);
  const first=f.service.decide(f.admin,{id:item().id,fingerprint:'fp-1',decision:'approve'}).decision;
  assert.throws(()=>f.service.cancel(f.admin,{id:item().id,decisionId:'00000000-0000-4000-8000-000000000000'}),{status:409,code:'SYNK_OPS_NO_DECISION'});
  assert.deepEqual(f.service.cancel(f.admin,{id:item().id,decisionId:first.decisionId}),{ok:true,cancelled:true});
  assert.equal(f.service.workspace(f.admin).items[0].pendingDecision,null);
  assert.throws(()=>f.service.cancel(f.admin,{id:item().id,decisionId:first.decisionId}),{status:409,code:'SYNK_OPS_NO_DECISION'});
  // 되돌린 뒤 다시 고를 수 있다
  const second=f.service.decide(f.admin,{id:item().id,fingerprint:'fp-1',decision:'reject'}).decision;
  assert.notEqual(second.decisionId,first.decisionId);
  f.advance(1000);
  push(f,[item(),patch()],{ackIds:[second.decisionId]});
  assert.throws(()=>f.service.cancel(f.admin,{id:item().id,decisionId:second.decisionId}),{status:409,code:'SYNK_OPS_RECEIVED'});
  assert.throws(()=>f.service.cancel(f.admin,{id:item().id}),{status:400});
  assert.throws(()=>f.service.cancel(f.admin,{id:item().id,decisionId:'x'}),{status:400});
});

// ── 라우트 ──

function routeHarness(t,{bodyLimit=false}={}){
  const f=fixture(t);
  const sessions=new Map([['admin',{hash:'h-admin',user:f.admin,body:{csrfToken:'csrf-admin'}}],['member',{hash:'h-member',user:f.member,body:{csrfToken:'csrf-member'}}],['robot',{hash:'h-robot',user:f.robot,body:{csrfToken:'csrf-robot'}}]]);
  let duringBody=null;const limits=[];
  const session=req=>sessions.get(req.who)||null;
  const body=async(req,options)=>{
    limits.push(options);
    if(bodyLimit&&Buffer.byteLength(JSON.stringify(req.payload??null),'utf8')>options.maxBytes)throw Object.assign(new Error('too large'),{status:413});
    duringBody?.(req);return req.payload;
  };
  const sent=[];const send=(res,status,payload)=>{sent.push({status,payload});};
  const routes=createOpsApprovalRoutes({service:f.service,body,send,session,origin:ORIGIN});
  const call=async({who='admin',method='GET',path='/api/ops-approvals',search='',headers={},payload}={})=>{
    const res={headers:{},setHeader(k,v){this.headers[k]=v;}};
    const req={who,method,headers:{origin:ORIGIN,'x-csrf-token':sessions.get(who)?.body.csrfToken,...headers},payload};
    try{const handled=await routes(req,res,{url:new URL(path+search,ORIGIN),demoRequest:headers['x-synk-demo']==='1'});return {handled,...sent.at(-1),cache:res.headers['Cache-Control']};}
    catch(error){return {error,cache:res.headers['Cache-Control']};}
  };
  return {f,call,sessions,limits,during:fn=>{duringBody=fn;}};
}

test('routes ask for an admin session, refuse demo, query strings, bodies on reads, wrong methods and unknown paths',async t=>{
  const {call}=routeHarness(t);
  assert.equal((await call({path:'/api/other'})).handled,false);
  assert.equal((await call({path:'/api/ops-approvalsx'})).handled,false);
  assert.equal((await call({who:'nobody'})).error.status,401);
  assert.equal((await call({who:'member'})).error.status,403);
  const demo=await call({headers:{'x-synk-demo':'1'}});assert.equal(demo.error.status,403);assert.equal(demo.error.code,'SYNK_OPS_DEMO');
  assert.equal((await call({search:'?limit=5'})).error.status,400);
  assert.equal((await call({path:'/api/ops-approvals/decide',search:'?x=1',method:'POST'})).error.status,400);
  assert.equal((await call({headers:{'content-length':'4'}})).error.status,400);
  assert.equal((await call({method:'POST'})).error.status,405);
  assert.equal((await call({path:'/api/ops-approvals/decide'})).error.status,405);
  assert.equal((await call({method:'POST',path:'/api/ops-approvals/nope'})).error.status,404);
  const ok=await call();assert.equal(ok.status,200);assert.equal(ok.cache,'no-store');assert.equal(ok.payload.hasSnapshot,false);
  assert.equal((await call({who:'member'})).cache,'no-store','even refused reads are never cached');
});

test('posts need the same origin and session CSRF token, and are rechecked after the body is read',async t=>{
  const {f,call,sessions,during}=routeHarness(t);
  const payload=snap(f,[item()]);
  assert.equal((await call({method:'POST',path:'/api/ops-approvals/sync',headers:{origin:'https://evil.example'},payload})).error.code,'SYNK_OPS_CSRF');
  assert.equal((await call({method:'POST',path:'/api/ops-approvals/sync',headers:{'x-csrf-token':'wrong'},payload})).error.code,'SYNK_OPS_CSRF');
  assert.equal((await call({method:'POST',path:'/api/ops-approvals/sync',headers:{origin:undefined},payload})).error.code,'SYNK_OPS_CSRF');
  const stored=await call({who:'robot',method:'POST',path:'/api/ops-approvals/sync',payload});
  assert.equal(stored.status,200);assert.equal(stored.payload.stored,true);assert.equal(stored.cache,'no-store');
  // 본문을 읽는 동안 로그아웃하면 결정이 남지 않는다
  during(req=>{sessions.delete(req.who);});
  assert.equal((await call({method:'POST',path:'/api/ops-approvals/decide',payload:{id:item().id,fingerprint:'fp-1',decision:'approve'}})).error.status,401);
  assert.equal(f.store.all(OPS_APPROVAL_KINDS.decisions).length,0);
  // 본문을 읽는 동안 관리자 권한을 거두면 막는다
  sessions.set('admin',{hash:'h-admin',user:f.admin,body:{csrfToken:'csrf-admin'}});
  during(req=>{sessions.set(req.who,{hash:'h-admin',user:{...f.admin,role:'member'},body:{csrfToken:'csrf-admin'}});});
  assert.equal((await call({method:'POST',path:'/api/ops-approvals/decide',payload:{id:item().id,fingerprint:'fp-1',decision:'approve'}})).error.status,403);
  // 본문을 읽는 동안 CSRF 토큰이 바뀌면 막는다
  sessions.set('admin',{hash:'h-admin',user:f.admin,body:{csrfToken:'csrf-admin'}});
  during(req=>{sessions.set(req.who,{hash:'h-admin',user:f.admin,body:{csrfToken:'rotated'}});});
  assert.equal((await call({method:'POST',path:'/api/ops-approvals/decide',payload:{id:item().id,fingerprint:'fp-1',decision:'approve'}})).error.code,'SYNK_OPS_CSRF');
  assert.equal(f.store.all(OPS_APPROVAL_KINDS.decisions).length,0);
  // 세션에 CSRF 토큰이 없으면 머리에서 토큰을 빼도 같아지지 않는다
  const noToken=createOpsApprovalRoutes({service:f.service,body:async req=>req.payload,send:()=>{},session:()=>({hash:'h',user:f.admin,body:{}}),origin:ORIGIN});
  await assert.rejects(noToken({method:'POST',headers:{origin:ORIGIN},payload:{}},{setHeader(){}},{url:new URL('/api/ops-approvals/cancel',ORIGIN)}),{code:'SYNK_OPS_CSRF'});
});

test('routes cap the body size, 8000 bytes for decisions and 900KB for sync',async t=>{
  const {f,call,limits}=routeHarness(t,{bodyLimit:true});
  await call({method:'POST',path:'/api/ops-approvals/sync',payload:snap(f,[item()])});
  const decided=await call({method:'POST',path:'/api/ops-approvals/decide',payload:{id:item().id,fingerprint:'fp-1',decision:'approve'}});
  assert.equal(decided.status,200);assert.equal(decided.payload.ok,true);
  assert.deepEqual(limits.map(l=>l.maxBytes),[OPS_APPROVAL_LIMITS.bytes,8000]);
  const huge=await call({method:'POST',path:'/api/ops-approvals/cancel',payload:{id:item().id,decisionId:decided.payload.decision.decisionId,pad:'x'.repeat(9000)}});
  assert.equal(huge.error.status,413);
  const cancelled=await call({method:'POST',path:'/api/ops-approvals/cancel',payload:{id:item().id,decisionId:decided.payload.decision.decisionId}});
  assert.deepEqual(cancelled.payload,{ok:true,cancelled:true});
  const view=await call();
  assert.equal(view.payload.items[0].pendingDecision,null);
});

function isolatedServerEnv(source){
  const env={};
  for(const [name,value] of Object.entries(source))if(!/^SYNK_COMPANY_|^MESSENGER_DATA_DIR$/i.test(name))env[name]=value;
  return env;
}
test('the real company server serves the approvals API and screen files over HTTP to an admin with the CSRF token',{timeout:65000},async()=>{
  const run=async function(){
    const {default:assert}=await import('node:assert/strict');
    const {mkdtemp,mkdir,rm}=await import('node:fs/promises'),{tmpdir}=await import('node:os'),{join,dirname,resolve}=await import('node:path');
    const {createServer}=await import('node:net');
    const {createCompanyApp}=await import(process.argv[1]);
    const directory=await mkdtemp(join(tmpdir(),'synk-ops-approvals-server-'));
    process.env.MESSENGER_DATA_DIR=join(directory,'host-messenger-must-stay-untouched');
    const freePort=async()=>{const probe=createServer();await new Promise(done=>probe.listen(0,'127.0.0.1',done));const port=probe.address().port;await new Promise(done=>probe.close(done));return port;};
    const password='synthetic-ops-approvals-password';
    let app,admin,member,base;
    try{
      for(let attempt=1;;attempt++){
        const port=await freePort(),root=join(directory,`attempt-${attempt}`);
        await mkdir(root,{recursive:true});
        const candidate=createCompanyApp({dataDir:root,messengerDataDir:join(root,'messenger'),port,allowTestHost:true,schedule:false,webPushEnabled:false,aiMarketEnabled:false,synkIdentityConfig:null,synkCustomerIdentityConfig:null,teachingConfig:null});
        admin=candidate.store.createUser({name:'Synthetic operator',email:'ops-admin@example.test',role:'admin',password});
        member=candidate.store.createUser({name:'Synthetic member',email:'ops-member@example.test',role:'member',password});
        try{await candidate.start();app=candidate;base='http://127.0.0.1:'+port;break;}
        catch(error){await candidate.stop().catch(()=>{});if(error?.code!=='EADDRINUSE'||attempt>=5)throw error;}
      }
      const login=async user=>{const r=await fetch(base+'/api/login',{method:'POST',headers:{Origin:base,'content-type':'application/json'},body:JSON.stringify({email:user.email,password})});
        assert.equal(r.status,200);return {details:await r.json(),cookie:r.headers.get('set-cookie').split(';')[0]};};
      const call=async(who,path,method='GET',body,{raw,headers={}}={})=>{
        const r=await fetch(base+path,{method,headers:{Origin:base,Cookie:who.cookie,'content-type':'application/json','x-csrf-token':who.details.csrfToken,...headers},...(raw!==undefined?{body:raw}:body?{body:JSON.stringify(body)}:{})});
        return {status:r.status,cache:r.headers.get('cache-control'),body:await r.json().catch(()=>null)};
      };
      const tool=await login(admin),person=await login(member);
      const anonymous=await fetch(base+'/api/ops-approvals',{headers:{Origin:base}});assert.equal(anonymous.status,401);await anonymous.arrayBuffer();
      const empty=await call(tool,'/api/ops-approvals');
      assert.equal(empty.status,200);assert.equal(empty.cache,'no-store');assert.equal(empty.body.hasSnapshot,false);
      assert.equal((await call(person,'/api/ops-approvals')).status,403);
      assert.equal((await call(tool,'/api/ops-approvals?x=1')).status,400);
      assert.equal((await call(tool,'/api/ops-approvals',undefined,undefined,{headers:{'X-Synk-Demo':'1'}})).status,403);
      const item={id:'auto-patch:origin-plan:1',kind:'auto-patch',title:'대기 패치',status:'pending',fingerprint:'fp-http'};
      const pushed=await call(tool,'/api/ops-approvals/sync','POST',{version:1,generatedAt:new Date().toISOString(),channel:'workspace',items:[item]});
      assert.equal(pushed.status,200);assert.equal(pushed.body.stored,true);
      assert.equal((await call(tool,'/api/ops-approvals/sync','POST',{version:1,generatedAt:new Date().toISOString(),channel:'workspace',items:[{...item,url:'javascript:alert(1)'}]})).status,400);
      assert.equal((await call(tool,'/api/ops-approvals/decide','POST',{id:item.id,fingerprint:'fp-http',decision:'approve'},{headers:{Origin:'https://evil.example'}})).status,403);
      const decided=await call(tool,'/api/ops-approvals/decide','POST',{id:item.id,fingerprint:'fp-http',decision:'approve'});
      assert.equal(decided.status,200);assert.equal(decided.body.decision.decision,'approve');
      assert.equal((await call(tool,'/api/ops-approvals/decide','POST',{id:item.id,fingerprint:'fp-http',decision:'approve'})).status,409);
      assert.equal((await call(tool,'/api/ops-approvals/decide','POST',undefined,{raw:JSON.stringify({id:item.id,fingerprint:'fp-http',decision:'reject',feedback:'가'.repeat(3000)})})).status,413);
      const read=await call(tool,'/api/ops-approvals');
      assert.equal(read.body.items[0].pendingDecision.decisionId,decided.body.decision.decisionId);
      const synced=await call(tool,'/api/ops-approvals/sync','POST',{version:1,generatedAt:new Date().toISOString(),channel:'workspace',items:[item]});
      assert.deepEqual(synced.body.pendingDecisions.map(d=>d.decisionId),[decided.body.decision.decisionId]);
      const big=' '.repeat(900*1024+1);
      assert.equal((await call(tool,'/api/ops-approvals/sync','POST',undefined,{raw:big})).status,413);
      for(const [path,type] of [['/ops-approvals.js','text/javascript'],['/ops-approvals.css','text/css']]){
        const r=await fetch(base+path,{headers:{Cookie:tool.cookie}});assert.equal(r.status,200,path);assert.match(r.headers.get('content-type'),new RegExp(type));await r.arrayBuffer();
      }
      const page=await (await fetch(base+'/',{headers:{Cookie:tool.cookie}})).text();
      // 첫 화면은 스타일 · 스크립트를 /ws-bundle.css · /ws-bundle.js 두 묶음으로 싣는다. 운영 승인함 파일이 그 안에 그대로 들어 있어야 한다.
      const bundle=async kind=>{const link=new RegExp(`(?:src|href)="(/ws-bundle\\.${kind}\\?v=[A-Za-z0-9_-]{43})"`).exec(page);assert.ok(link,'ws-bundle.'+kind);const r=await fetch(base+link[1],{headers:{Cookie:tool.cookie}});assert.equal(r.status,200);return r.text();};
      // 이 본문은 따로 띄운 node -e에서 돌므로 파일은 넘겨받은 server.mjs 주소를 기준으로 읽는다
      const {readFileSync:readSource}=await import('node:fs'),source=file=>readSource(new URL('./public/'+file,process.argv[1]),'utf8');
      const [pageCss,pageJs]=await Promise.all([bundle('css'),bundle('js')]);
      assert.ok(pageCss.includes('/* /ops-approvals.css */\n'+source('ops-approvals.css')),'approvals styles are in the CSS bundle');
      assert.ok(pageJs.includes('/* /ops-approvals.js */\n'+source('ops-approvals.js')),'approvals script is in the JS bundle');
      assert.doesNotMatch(page,/<link rel="stylesheet" href="\/ops-approvals\.css|<script src="\/ops-approvals\.js/,'no separate tags once bundled');
      console.log('ops approvals api verified');
    }finally{
      await app?.stop();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));
      await rm(directory,{recursive:true,force:true});
    }
  };
  const {execFile}=await import('node:child_process'),{promisify}=await import('node:util');
  const result=await promisify(execFile)(process.execPath,['--input-type=module','-e','('+run.toString()+')()',new URL('./server.mjs',import.meta.url).href],{encoding:'utf8',timeout:60000,maxBuffer:1024*1024,env:isolatedServerEnv(process.env)});
  assert.match(result.stdout,/ops approvals api verified/);
});

// ── 화면(public/ops-approvals.js) ──

const screenSource=readFileSync(new URL('./public/ops-approvals.js',import.meta.url),'utf8');
const screenCss=readFileSync(new URL('./public/ops-approvals.css',import.meta.url),'utf8');
const escapeHtml=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const tick=()=>new Promise(done=>setImmediate(done));
function served(items,over={}){
  const view=items.map(({pendingDecision=null,pcReceived=false,...raw})=>({...opsApprovalItem(raw),pendingDecision,pcReceived}));
  const group=i=>i.status==='pending'?(i.pendingDecision||i.pcReceived?'waiting':'pending'):['approved','rejected','executing','executing_reject'].includes(i.status)?'active':'done';
  return {hasSnapshot:true,revision:1,syncedAt:new Date().toISOString(),generatedAt:new Date().toISOString(),channel:'workspace',serverHandoff:[],
    counts:{total:view.length,pending:view.filter(i=>group(i)==='pending').length,waitingPc:view.filter(i=>group(i)==='waiting').length,active:view.filter(i=>group(i)==='active').length,done:view.filter(i=>group(i)==='done').length,byKind:{}},items:view,...over};
}
function client({user={id:'u1',role:'admin'},tab='ops-approvals',demo=false,reply,querySelector=()=>null,timers=fakeTimers()}={}){
  // 화면의 24시간 타이머가 실제 시계로 걸리면 시험 프로세스가 끝나지 않으므로 기본은 가짜 타이머다
  const listeners={},calls=[],notices=[];
  const context=vm.createContext({
    state:{user,tab},escape:escapeHtml,icon:name=>`<svg data-icon="${name}"></svg>`,notify:message=>notices.push(message),
    isAdmin:()=>user?.role==='admin',isDemoMode:()=>demo,
    api:async(...args)=>{calls.push(JSON.parse(JSON.stringify(args)));return (reply||(()=>served([item()])))(...args);},
    queueMicrotask,setTimeout:timers.setTimeout,clearTimeout:timers.clearTimeout,URL,Intl,CSS:{escape:s=>s},
    document:{hidden:false,visibilityState:'visible',activeElement:null,addEventListener(type,fn){(listeners[type]||=[]).push(fn);},querySelector,querySelectorAll:()=>[]},
  });
  vm.runInContext(screenSource,context);
  const click=dataset=>{const target={disabled:false,dataset,closest:()=>target};for(const fn of listeners.click||[])fn({target});};
  const input=(dataset,value)=>{for(const fn of listeners.input||[])fn({target:{dataset,value}});};
  const run=code=>vm.runInContext(code,context);
  const fire=type=>{for(const fn of listeners[type]||[])fn({});};
  return {context,calls,notices,click,input,run,fire,load:()=>run('opsApprovalsLoad()')};
}

test('the screen is only for admins outside the demo, and opening it reads the box once',async()=>{
  for(const c of [client({user:{id:'m',role:'member'}}),client({demo:true}),client({user:null})]){
    assert.equal(c.run('opsApprovalsPage()'),'');assert.equal(c.run('opsApprovalsBadge()'),'');await tick();assert.equal(c.calls.length,0);
  }
  const c=client();
  const html=c.run('opsApprovalsPage()');
  assert.match(html,/<h1 id="oa-title">운영 승인함<\/h1>/);
  assert.match(html,/홈페이지 문의 답장, 릴스 댓글 DM, 서버 대기 패치, 영업 첫 연락과 팔로업, 시안 승인을 이곳에서 한 번에 확인하고 결정합니다\./);
  c.run('opsApprovalsPage()');await tick();await tick();
  assert.deepEqual(c.calls.map(call=>call[0]),['/api/ops-approvals'],'repeated renders do not repeat the read');
  assert.match(c.run('opsApprovalsBadge()'),/<b class="nav-badge"><span aria-hidden="true">1<\/span><span class="oa-sr">결정을 기다리는 항목 1건<\/span><\/b>/);
});

test('the body draws the four counts, the handoff line, the kind chips and a card per row with its labels',async()=>{
  const c=client({reply:()=>served([item(),patch(),sales(),preview(),patch({id:'auto-patch:done',status:'done',meta:{resultSummary:'서버에 반영했어요'}}),sales({id:'sales:err',status:'needs_reconciliation',meta:{errorSummary:'초안 저장을 확인해 주세요'}})],
    {serverHandoff:[{job:'origin-plan',canDisableApp:true},{job:'origin-chief',canDisableApp:false}]})});
  await c.load();
  const body=c.run('opsApprovalsBody()');
  for(const label of ['승인 대기','PC 반영 대기','처리 중','완료와 기록'])assert.ok(body.includes(`<span class="oa-stat-label">${label}</span>`),label);
  assert.match(body,/이제 Claude 앱에서 꺼도 되는 예약: origin-plan</);
  assert.equal(body.includes('origin-chief'),false);
  for(const label of ['전체','승인 대기','릴스 댓글 DM','서버 대기 패치','영업 팔로업','시안 승인','완료와 기록'])assert.match(body,new RegExp(`data-oa-action="filter"[^>]*>${label}<span class="oa-chip-count">`));
  assert.match(body,/data-oa-action="approve" data-oa-id="reels-dm:ep12:fp1"[^>]*>DM 연결</);
  assert.match(body,/data-oa-action="reject" data-oa-id="reels-dm:ep12:fp1"[^>]*>건너뛰기</);
  assert.match(body,/<li class="oa-file">tools\/a\.js<\/li>/);
  assert.match(body,/임시보관함에만 저장, 자동 발송 없음/);
  assert.match(body,/<a class="oa-link" href="https:\/\/www\.instagram\.com\/reel\/AbC123\/" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">릴스 열기/);
  assert.match(body,/<b>결과<\/b>서버에 반영했어요/);assert.match(body,/<b>확인할 점<\/b>초안 저장을 확인해 주세요/);
  // 후보가 여럿인 시안은 후보 단추 둘과 다시 요청만(좋아 없음)
  assert.match(body,/data-oa-action="choose" data-oa-id="preview-approval:poster:3" data-oa-choice="1"[^>]*><span class="oa-choice-name">A안<span class="oa-recommended">추천<\/span>/);
  assert.match(body,/data-oa-choice="2"/);
  assert.equal(body.includes('data-oa-action="approve" data-oa-id="preview-approval:poster:3"'),false);
  assert.match(body,/data-oa-action="feedback-open" data-oa-id="preview-approval:poster:3"[^>]*>다시 요청</);
  // 필터
  c.click({oaAction:'filter',oaFilter:'auto-patch'});
  const patches=c.run('opsApprovalsBody()');
  assert.equal((patches.match(/<article class="oa-card/g)||[]).length,2);
  c.click({oaAction:'filter',oaFilter:'done'});
  assert.equal((c.run('opsApprovalsBody()').match(/<article class="oa-card/g)||[]).length,2);
  c.click({oaAction:'filter',oaFilter:'pending'});
  assert.equal((c.run('opsApprovalsBody()').match(/<article class="oa-card/g)||[]).length,4);
});

test('a long detail folds and unfolds with a button, and the full message stays readable',async()=>{
  const long='첫 줄\n'+'DM 본문 '.repeat(80)+'\n공개 답글: 끝까지 보여요';
  const c=client({reply:()=>served([item({detail:long})])});
  await c.load();
  assert.match(c.run('opsApprovalsBody()'),/class="oa-detail-text is-folded"[\s\S]*aria-expanded="false"[^>]*>전문 펼치기</);
  c.click({oaAction:'toggle',oaId:item().id});
  const open=c.run('opsApprovalsBody()');
  assert.match(open,/class="oa-detail-text"[^>]*>[\s\S]*공개 답글: 끝까지 보여요/);
  assert.match(open,/aria-expanded="true"[^>]*>접기</);
});

test('pressing approve posts the fingerprint, then the card shows the undo until the PC receives it',async()=>{
  let current=served([item()]);
  const c=client({reply:async(path,body)=>{
    if(path==='/api/ops-approvals/decide'){current=served([{...item(),pendingDecision:{decisionId:'11111111-1111-4111-8111-111111111111',decision:body.decision,choiceIndex:null,feedback:'',decidedAt:new Date().toISOString(),decidedBy:'u1',canCancel:true}}]);return {ok:true,decision:current.items[0].pendingDecision};}
    if(path==='/api/ops-approvals/cancel'){current=served([item()]);return {ok:true,cancelled:true};}
    return current;
  }});
  await c.load();
  c.click({oaAction:'approve',oaId:item().id});await tick();await tick();await tick();
  assert.deepEqual(c.calls[1],['/api/ops-approvals/decide',{id:item().id,fingerprint:'fp-1',decision:'approve'}]);
  const decided=c.run('opsApprovalsBody()');
  assert.match(decided,/<b>승인됨<\/b>, 다음 PC 동기화에서 실행됩니다\./);
  assert.match(decided,/data-oa-action="cancel" data-oa-id="reels-dm:ep12:fp1"[^>]*>되돌리기</);
  assert.equal(decided.includes('data-oa-action="approve"'),false);
  c.click({oaAction:'cancel',oaId:item().id});await tick();await tick();await tick();
  assert.deepEqual(c.calls.find(call=>call[0]==='/api/ops-approvals/cancel'),['/api/ops-approvals/cancel',{id:item().id,decisionId:'11111111-1111-4111-8111-111111111111'}]);
  assert.match(c.run('opsApprovalsBody()'),/data-oa-action="approve"/);
  // PC가 받아 간 줄은 되돌리기 없이 안내만 둔다
  const received=client({reply:()=>served([{...item(),pcReceived:true}])});await received.load();
  const body=received.run('opsApprovalsBody()');
  assert.match(body,/PC가 결정을 받아 처리하고 있어요/);assert.equal(body.includes('data-oa-action="cancel"'),false);assert.equal(body.includes('data-oa-action="approve"'),false);
});

test('a multi candidate preview offers only the candidates and 다시 요청, a single one keeps 좋아, and undo focuses the first candidate',async()=>{
  // PC 시안항목이 보내는 단추 글(여럿: 좋아 없음과 모두 다시, 하나: 좋아와 다시)
  const single=preview({id:'preview-approval:single',fingerprint:'fp-single',okLabel:'좋아',noLabel:'다시',meta:{choices:[{index:1,name:'A안'}]}});
  const bare=preview({id:'preview-approval:bare',fingerprint:'fp-bare',meta:{}});
  const multi=preview({okLabel:'',noLabel:'모두 다시'});
  const c=client({reply:()=>served([multi,single,bare])});
  await c.load();
  const body=c.run('opsApprovalsBody()');
  assert.equal(body.includes('data-oa-action="approve" data-oa-id="preview-approval:poster:3"'),false);
  assert.match(body,/data-oa-action="choose" data-oa-id="preview-approval:poster:3" data-oa-choice="1"/);
  assert.match(body,/data-oa-action="feedback-open" data-oa-id="preview-approval:poster:3"[^>]*>모두 다시</);
  assert.match(body,/data-oa-action="approve" data-oa-id="preview-approval:single"[^>]*>좋아</);
  assert.equal(body.includes('data-oa-action="choose" data-oa-id="preview-approval:single"'),false);
  assert.match(body,/data-oa-action="feedback-open" data-oa-id="preview-approval:single"[^>]*>다시</);
  assert.match(body,/data-oa-action="approve" data-oa-id="preview-approval:bare"[^>]*>좋아</);
  assert.match(body,/data-oa-action="feedback-open" data-oa-id="preview-approval:bare"[^>]*>다시 요청</);
  assert.equal(/[·—]/.test(body),false);
  // 되돌리면 다중 후보 카드에는 좋아가 없으니 첫 후보로 초점을 돌려준다
  const pending={decisionId:'22222222-2222-4222-8222-222222222222',decision:'choose',choiceIndex:2,feedback:'',decidedAt:new Date().toISOString(),decidedBy:'u1',canCancel:true};
  const u=client({reply:async path=>path==='/api/ops-approvals/cancel'?{ok:true,cancelled:true}:served([multi])});
  await u.load();
  await u.run(`opsApprovalsCancel(${JSON.stringify({...multi,pendingDecision:pending})})`);
  assert.equal(u.run('opsApprovals.focus'),'choose:preview-approval:poster:3:1');
  const v=client({reply:async path=>path==='/api/ops-approvals/cancel'?{ok:true,cancelled:true}:served([single])});
  await v.load();
  await v.run(`opsApprovalsCancel(${JSON.stringify({...single,pendingDecision:pending})})`);
  assert.equal(v.run('opsApprovals.focus'),'approve:preview-approval:single');
  // 실제로 다시 그린 뒤 첫 후보 단추에 focus()가 불리는지 본다
  let focused=false;const asked=[];
  const candidate={disabled:false,focus(){focused=true;}};
  const root={contains:()=>false,querySelector:sel=>{asked.push(sel);return sel==='[data-oa-key="choose:preview-approval:poster:3:1"]'?candidate:null;}};
  const w=client({reply:async path=>path==='/api/ops-approvals/cancel'?{ok:true,cancelled:true}:served([multi]),querySelector:sel=>sel==='[data-oa-root]'?root:null});
  await w.load();
  await w.run(`opsApprovalsCancel(${JSON.stringify({...multi,pendingDecision:pending})})`);
  assert.equal(focused,true,'the first candidate button received focus');
  assert.ok(asked.includes('[data-oa-key="choose:preview-approval:poster:3:1"]'));
});

test('a preview candidate sends choose, and 다시 요청 opens a reason box that sends reject with feedback',async()=>{
  const c=client({reply:async(path)=>path==='/api/ops-approvals'?served([preview()]):{ok:true,decision:{}}});
  await c.load();
  c.click({oaAction:'choose',oaId:preview().id,oaChoice:'2'});await tick();await tick();
  assert.deepEqual(c.calls.find(call=>call[0]==='/api/ops-approvals/decide'),['/api/ops-approvals/decide',{id:preview().id,fingerprint:'fp-preview',decision:'choose',choiceIndex:2}]);
  const d=client({reply:async(path)=>path==='/api/ops-approvals'?served([preview()]):{ok:true,decision:{}}});
  await d.load();
  d.click({oaAction:'feedback-open',oaId:preview().id});
  assert.match(d.run('opsApprovalsBody()'),/<textarea id="oa-feedback-preview-approval_poster_3" rows="3" maxlength="600" data-oa-feedback="preview-approval:poster:3"/);
  d.click({oaAction:'feedback-send',oaId:preview().id});await tick();
  assert.equal(d.calls.some(call=>call[0]==='/api/ops-approvals/decide'),false,'an empty reason is not sent');
  assert.match(d.notices.at(-1),/이유/);
  d.input({oaFeedback:preview().id},'글씨를 더 크게 해 주세요');
  d.click({oaAction:'feedback-send',oaId:preview().id});await tick();await tick();
  assert.deepEqual(d.calls.find(call=>call[0]==='/api/ops-approvals/decide'),['/api/ops-approvals/decide',{id:preview().id,fingerprint:'fp-preview',decision:'reject',feedback:'글씨를 더 크게 해 주세요'}]);
  // 시안이 아닌 줄의 choose 단추 흉내는 무시한다
  const e=client();await e.load();
  e.click({oaAction:'choose',oaId:item().id,oaChoice:'1'});await tick();
  assert.equal(e.calls.length,1);
});

test('a refused decision shows the server message and reloads instead of pretending',async()=>{
  let refused=Object.assign(new Error('그 사이 내용이 바뀌었어요. 새로고침한 뒤 다시 확인해 주세요.'),{status:409});
  const c=client({reply:async path=>{if(path==='/api/ops-approvals/decide')throw refused;return served([item()]);}});
  await c.load();
  c.click({oaAction:'approve',oaId:item().id});await tick();await tick();await tick();
  assert.match(c.notices.at(-1),/그 사이 내용이 바뀌었어요/);
  assert.equal(c.calls.filter(call=>call[0]==='/api/ops-approvals').length,2);
  assert.match(c.run('opsApprovalsBody()'),/data-oa-action="approve"/);
  // 인터넷이 끊기면 브라우저의 영어 오류 대신 할 일을 알린다
  refused=new TypeError('Failed to fetch');
  c.click({oaAction:'approve',oaId:item().id});await tick();await tick();await tick();
  assert.equal(c.notices.at(-1),'결정을 남기지 못했어요. 인터넷 연결을 확인하고 새로고침한 뒤 다시 해 주세요.');
});

test('empty states read plainly before the first sync and when nothing waits',async()=>{
  const first=client({reply:()=>({hasSnapshot:false,revision:null,syncedAt:null,generatedAt:null,channel:null,serverHandoff:[],counts:{total:0,pending:0,waitingPc:0,active:0,done:0,byKind:{}},items:[]})});
  await first.load();
  assert.match(first.run('opsApprovalsBody()'),/아직 PC에서 올라온 승인 목록이 없어요/);
  assert.match(first.run('opsApprovalsStatus()'),/아직 PC 동기화 전이에요/);
  const none=client({reply:()=>served([])});await none.load();
  assert.match(none.run('opsApprovalsBody()'),/지금 결정할 항목이 없어요/);
  assert.equal(none.run('opsApprovalsBadge()'),'');
  const stale=client({reply:()=>served([item()],{syncedAt:new Date(Date.now()-25*3600000).toISOString()})});await stale.load();
  assert.match(stale.run('opsApprovalsStatus()'),/class="oa-fresh is-stale">마지막 PC 동기화 [^<]*\(25시간 전\)/);
  assert.match(stale.run('opsApprovalsBody()'),/PC 동기화가 24시간 넘게 멈춰 있어요/);
});

test('every snapshot string is escaped, and only http(s) links without credentials open in a new tab',async()=>{
  const evil=item({title:'<img src=x onerror=alert(1)>',summary:'"><script>x</script>',detail:'<b>굵게</b>',okLabel:'<i>예</i>',
    meta:{account:'<svg onload=1>',patchFiles:['<a href=x>f</a>']}});
  const raw={...opsApprovalItem(evil),id:'evil"onmouseover="x',url:'javascript:alert(1)',pendingDecision:null,pcReceived:false};
  const second={...opsApprovalItem(item({id:'creds'})),url:'https://user:pw@example.test/',pendingDecision:null,pcReceived:false};
  const c=client({reply:()=>({...served([]),items:[raw,second],serverHandoff:[{job:'<script>j</script>',canDisableApp:true}]})});
  await c.load();
  const body=c.run('opsApprovalsBody()');
  for(const bad of ['<img src=x','<script>','<b>굵게','<i>예','<svg onload','<a href=x','javascript:','user:pw','"onmouseover="'])assert.equal(body.includes(bad),false,bad);
  assert.match(body,/&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(body,/&lt;b&gt;굵게&lt;\/b&gt;/);
});

test('the screen code, its styles and everything it draws avoid inline style, onclick, middle dots, long dashes and internal words',async()=>{
  assert.equal(/style\s*=/.test(screenSource),false,'no inline style attribute in the screen code');
  assert.equal(/\bon[a-z]+\s*=\s*["'`]/i.test(screenSource),false,'no inline event handler');
  assert.equal(/[·—]/.test(screenSource),false,'no middle dot or long dash in the screen code');
  assert.equal(/[·—]/.test(screenCss),false,'no middle dot or long dash in the styles');
  const selectors=cssSelectors(screenCss);
  assert.ok(selectors.length>20,'the parser found the rules');
  assert.ok(selectors.some(sel=>sel.inMedia),'rules inside @media blocks are checked too');
  for(const {selector,inMedia} of selectors)
    for(const part of selector.split(',').map(p=>p.trim()).filter(Boolean))
      assert.ok(/^(?:\[data-[a-z-]+(?:="[^"]*")?\]\s+)*\.ops-approvals(?=[\s.:\[>]|$)/.test(part)||/^\.oa-/.test(part),`${inMedia?'@media ':''}rule out of scope: ${part}`);
  const c=client({reply:()=>served([item({title:'제목 · 가운뎃점 — 줄표'}),patch(),sales(),preview(),preview({id:'p2',status:'failed',meta:{errorSummary:'오류 — 있음'}}),{...item({id:'w'}),pendingDecision:{decisionId:'d',decision:'approve',feedback:'',decidedAt:new Date().toISOString(),canCancel:true}}],
    {serverHandoff:[{job:'origin-plan',canDisableApp:true}]})});
  await c.load();
  c.run('opsApprovals.feedbackOpen="preview-approval:poster:3"');
  const drawn=c.run('opsApprovalsPage()')+c.run('opsApprovalsBody()')+c.run('opsApprovalsBadge()');
  const visible=drawn.replace(/<[^>]+>/g,' ');
  assert.equal(/[·—]/.test(visible),false,'no middle dot or long dash in what is drawn');
  for(const word of ['refId','CAS','fingerprint','SQLite','pendingDecision','decisionId'])assert.equal(visible.includes(word),false,word);
  assert.equal(/style\s*=/.test(drawn),false);assert.equal(/\son[a-z]+\s*=/i.test(drawn),false);
});

test('posts from nobody, a member or the demo are refused before the body is read',async t=>{
  const {f,call,limits}=routeHarness(t);
  const payload=snap(f,[item()]);
  assert.equal((await call({who:'nobody',method:'POST',path:'/api/ops-approvals/sync',payload})).error.status,401);
  assert.equal((await call({who:'member',method:'POST',path:'/api/ops-approvals/sync',payload})).error.status,403);
  assert.equal((await call({method:'POST',path:'/api/ops-approvals/decide',headers:{'x-synk-demo':'1'},payload:{id:item().id,fingerprint:'fp-1',decision:'approve'}})).error.code,'SYNK_OPS_DEMO');
  assert.equal((await call({method:'POST',path:'/api/ops-approvals/sync',search:'?force=1',payload})).error.status,400);
  assert.deepEqual(limits,[],'no body was read for refused posts');
  assert.equal(f.service.workspace(f.admin).hasSnapshot,false);
});

test('the page, menu, drawer and router link the approvals tab for admins only, with its styles last among the screens before the lobby and jelly skins',()=>{
  const read=name=>readFileSync(new URL(name,import.meta.url),'utf8');
  const html=read('./public/index.html'),workspace=read('./public/workspace.js'),app=read('./public/app.js'),server=read('./server.mjs');
  // 젤리 겉(workspace-jelly.css)은 로비 겉 바로 뒤 맨 끝이어야 한다(workspace-jelly.test.mjs). 운영 승인함은 그 바로 앞 화면 CSS 마지막 자리다.
  assert.match(html,/<link rel="stylesheet" href="\/ops-approvals\.css">\n\s*<link rel="stylesheet" href="\/workspace-lobby\.css">\n\s*<link rel="stylesheet" href="\/workspace-jelly\.css">/);
  assert.match(html,/<script src="\/ops-approvals\.js"><\/script>\n\s*<script src="\/rsi-health\.js"><\/script>/);
  assert.match(workspace,/row\('운영 승인함','approvals','tab','data-tab="ops-approvals"'[^\n]*opsApprovalsBadge\(\)/);
  assert.match(workspace,/drawerButton\('운영 승인함','check','tab','data-tab="ops-approvals"'[^\n]*opsApprovalsBadge\(\)/);
  assert.match(workspace,/\['ops-approvals','운영 승인함','check'\]/);
  assert.match(workspace,/opsApprovalsBadgeEnsure\(\)/);assert.match(workspace,/ensureOpsApprovals\(\)/);
  assert.match(app,/if \(state\.tab === 'ops-approvals' && \(!isAdmin\(\) \|\| isDemoMode\(\)\)\) state\.tab = 'home';/);
  assert.match(app,/requested\?\.\[0\]==='ops-approvals'/);
  assert.match(app,/'ops-approvals': typeof opsApprovalsPage==='function'\?opsApprovalsPage:\(\)=>''/);
  assert.match(server,/loadOptionalFeature\('opsApprovalModules'/);
  assert.match(server,/'\/ops-approvals\.js':\['public\/ops-approvals\.js'/);
});

// CSS를 규칙 단위로 읽어 최상위와 @media 안의 모든 선택자를 모은다(@keyframes 안의 from/to 같은 단계는 뺀다).
function cssSelectors(css){
  const src=css.replace(/\/\*[\s\S]*?\*\//g,'');const out=[];
  const walk=(text,inMedia)=>{
    let i=0;
    while(i<text.length){
      const open=text.indexOf('{',i);if(open<0)break;
      const head=text.slice(i,open).trim();
      let depth=1,j=open+1;
      while(j<text.length&&depth){if(text[j]==='{')depth++;else if(text[j]==='}')depth--;j++;}
      const inner=text.slice(open+1,j-1);
      if(head.startsWith('@media')||head.startsWith('@supports')||head.startsWith('@container'))walk(inner,true);
      else if(!head.startsWith('@'))out.push({selector:head.replace(/^[;}\s]+/,''),inMedia});
      i=j;
    }
  };
  walk(src,false);
  return out;
}

test('the CSS scope parser really walks into @media blocks',()=>{
  const found=cssSelectors('.ops-approvals .a{x:1}@media (max-width:600px){.ops-approvals .b{y:2}.leak{z:3}}@keyframes oa-spin{from{a:1}to{a:2}}');
  assert.deepEqual(found.map(f=>[f.selector,f.inMedia]),[['.ops-approvals .a',false],['.ops-approvals .b',true],['.leak',true]]);
});

test('a decision the PC already received shows 「PC가 받음」 and no undo button',async()=>{
  const pending={decisionId:'33333333-3333-4333-8333-333333333333',decision:'approve',choiceIndex:null,feedback:'',decidedAt:new Date().toISOString(),decidedBy:'u1',canCancel:false};
  const c=client({reply:async path=>path==='/api/ops-approvals/cancel'?{ok:true,cancelled:true}:served([{...item(),pendingDecision:pending}])});
  await c.load();
  const body=c.run('opsApprovalsBody()');
  assert.match(body,/<span class="oa-status is-info">PC가 받음<\/span>/);
  assert.equal(body.includes('<span class="oa-status is-info">PC 반영 대기</span>'),false);
  assert.equal(body.includes('data-oa-action="cancel"'),false);
  assert.match(body,/<p class="oa-locked">PC가 결정을 받아 처리하고 있어요\. 이제는 되돌릴 수 없어요\.<\/p>/);
  // 단추 흉내를 눌러도 되돌리기를 보내지 않는다
  c.click({oaAction:'cancel',oaId:item().id});await tick();await tick();
  assert.equal(c.calls.some(call=>call[0]==='/api/ops-approvals/cancel'),false);
});

test('the handoff line holds back the 「you can turn it off」 advice when the last sync is stale or unknown',async()=>{
  const rows=[{job:'origin-plan',canDisableApp:true}];
  const stale=client({reply:()=>served([item()],{syncedAt:new Date(Date.now()-25*3600000).toISOString(),serverHandoff:rows})});await stale.load();
  const body=stale.run('opsApprovalsBody()');
  assert.equal(body.includes('꺼도 되는'),false);
  assert.match(body,/<div class="oa-handoff" role="status"><svg data-icon="info"><\/svg><p><b>서버 전환 점검<\/b><span>마지막 PC 동기화가 오래되어 예약 종료 안내를 보류하고 있어요\. 새 동기화 뒤에 다시 확인해 주세요\.<\/span><\/p><\/div>/);
  const unknown=client({reply:()=>served([item()],{syncedAt:null,serverHandoff:rows})});await unknown.load();
  assert.equal(unknown.run('opsApprovalsBody()').includes('꺼도 되는'),false);
  const fresh=client({reply:()=>served([item()],{serverHandoff:rows})});await fresh.load();
  assert.match(fresh.run('opsApprovalsBody()'),/이제 Claude 앱에서 꺼도 되는 예약: origin-plan/);
});

test('values used to run and match (account, episode, keyword, brand, stage) keep their middle dots',async()=>{
  const c=client({reply:()=>served([item({meta:{account:'synk·im',episode:'12·화',keyword:'신청·문의'}}),sales({meta:{brand:'에이·크미',stage:'2차·팔로업'}})])});
  await c.load();
  const body=c.run('opsApprovalsBody()');
  for(const value of ['synk·im','12·화','신청·문의','에이·크미','2차·팔로업'])assert.ok(body.includes(`<dd>${value}</dd>`),value);
  assert.equal(body.includes('신청, 문의'),false);
  // 화면 글(제목)은 그대로 쉼표로 바꾼다
  const d=client({reply:()=>served([item({title:'제목 · 가운뎃점'})])});await d.load();
  assert.match(d.run('opsApprovalsBody()'),/제목, 가운뎃점/);
});

test('links with a query or fragment are not opened from the screen either',async()=>{
  const c=client({reply:()=>({...served([]),items:[{...opsApprovalItem(item({id:'q'})),url:'https://example.test/p?access_token=x',pendingDecision:null,pcReceived:false},
    {...opsApprovalItem(item({id:'h'})),url:'https://example.test/p#token=1',pendingDecision:null,pcReceived:false}]})});
  await c.load();
  const body=c.run('opsApprovalsBody()');
  assert.equal(body.includes('class="oa-link"'),false);assert.equal(body.includes('access_token'),false);
});

// ── 메뉴(public/workspace.js) 실제 실행 ──
const workspaceSource=readFileSync(new URL('./public/workspace.js',import.meta.url),'utf8');
function workspaceShell({role='admin',demo=false}={}){
  const noop=()=>{};
  const context=vm.createContext({
    state:{user:{id:'u1',name:'운영자',role},tab:'home'},escape:escapeHtml,icon:name=>`<svg data-icon="${name}"></svg>`,
    isAdmin:()=>role==='admin',isDemoMode:()=>demo,workspaceAvailableTabs:()=>[],
    opsApprovalsPage:()=>'',opsApprovalsBadge:()=>'',
    document:{addEventListener:noop,getElementById:()=>null,querySelector:()=>null,querySelectorAll:()=>[],documentElement:{dataset:{}}},
    window:{addEventListener:noop},setTimeout,clearTimeout,queueMicrotask,URL,
  });
  vm.runInContext(workspaceSource,context);
  const run=code=>vm.runInContext(code,context);
  return {run,demo};
}

test('the workspace menu and drawer really show the approvals tab only to admins outside the demo, with its own icon',()=>{
  const admin=workspaceShell();
  assert.ok(admin.run('workspaceUtilityTabs()').some(row=>row[0]==='ops-approvals'));
  const side=admin.run('workspaceSideNav(false)'),drawer=admin.run('workspaceToolsDrawer(false)');
  assert.match(side,/data-tab="ops-approvals"/);assert.match(drawer,/data-tab="ops-approvals"/);
  // 「내 차례」(inbox)와 다른 결재판 아이콘을 실제 SVG로 그린다(12-13 클라이언트 틀: 선 그림 workspaceShellGlyph)
  const glyph=admin.run("workspaceShellGlyph('approvals')"),inbox=admin.run("workspaceShellGlyph('inbox')"),fallback=admin.run("workspaceShellGlyph('없는이름')");
  assert.match(glyph,/^<svg class="ws-glyph"/);
  const shape=svg=>svg.replace(/wg[a-z]*\d+/g,'');
  assert.notEqual(shape(glyph),shape(inbox));assert.notEqual(shape(glyph),shape(fallback),'the icon is not the home fallback');
  const row=side.match(/<li><a class="ws-side-link" href="\/\?tab=ops-approvals"[\s\S]*?<\/li>/)[0];
  assert.ok(shape(row).includes(shape(glyph).slice(0,200)),'the menu row draws the approvals glyph');
  const used=Object.entries(admin.run('WORKSPACE_SHELL_GLYPHS')).filter(([name])=>name!=='approvals').map(([,g])=>g);
  assert.equal(used.includes(admin.run('WORKSPACE_SHELL_GLYPHS.approvals')),false,'no other menu uses the same glyph');
  for(const shell of [workspaceShell({role:'member'}),workspaceShell({demo:true})]){
    const demoMode=shell.demo;
    assert.equal(shell.run('workspaceUtilityTabs()').some(row=>row[0]==='ops-approvals'),false);
    assert.equal(shell.run(`workspaceSideNav(${demoMode})`).includes('data-tab="ops-approvals"'),false);
    assert.equal(shell.run(`workspaceToolsDrawer(${demoMode})`).includes('data-tab="ops-approvals"'),false);
  }
});

function fakeTimers(){
  const pending=new Map();let next=1;
  return {pending,setTimeout:(fn,ms)=>{const id=next++;pending.set(id,{fn,ms});return id;},clearTimeout:id=>{pending.delete(id);},
    fire(){const [[id,{fn}]]=[...pending];pending.delete(id);fn();}};
}
function fakeRoot(){
  // 세 칸(동기화 시각, 오래됨 경고, 서버 전환 점검)과 몸통, 카드 목록을 따로 둔다. 카드 목록과 몸통은 다시 그려진 횟수를 센다.
  const slot=()=>({innerHTML:''}),status=slot(),stale=slot(),handoff=slot(),writes={body:0,list:0};
  const textarea={tagName:'TEXTAREA',value:'글씨를 더 크게',selectionStart:2,selectionEnd:5};
  const list={children:[textarea],_html:'',get innerHTML(){return this._html;},set innerHTML(v){writes.list++;this._html=v;}};
  const body={_html:'',get innerHTML(){return this._html;},set innerHTML(v){writes.body++;this._html=v;}};
  const slots={'[data-oa-status]':status,'[data-oa-stale]':stale,'[data-oa-handoff]':handoff,'[data-oa-body]':body,'[data-oa-list]':list};
  return {status,stale,handoff,body,list,textarea,writes,root:{contains:()=>false,querySelector:sel=>slots[sel]||null}};
}
// 시계를 VM 안에서 먼저 고정한 뒤 syncedAt을 만든다(실제 시계가 흐르며 생기는 흔들림을 없앤다).
const FROZEN=Date.parse('2026-12-07T09:00:00.000Z');
function frozenClient({syncedOffsetMs,serverHandoff=[{job:'origin-plan',canDisableApp:true}],items=[item()],timers=fakeTimers(),root}){
  let at=FROZEN;
  const syncedAt=new Date(FROZEN-syncedOffsetMs).toISOString();
  const c=client({timers,querySelector:sel=>sel==='[data-oa-root]'?root:null,reply:()=>served(items,{syncedAt,serverHandoff})});
  c.context.__now=()=>at;c.run('Date.now=()=>__now()');
  return {...c,timers,setNow:ms=>{at=ms;}};
}

test('an open approvals tab repaints itself the moment the last sync turns 24 hours old',async()=>{
  const fake=fakeRoot();
  const c=frozenClient({syncedOffsetMs:(24*60-1)*60000,root:fake.root});
  await c.load();
  assert.match(fake.body.innerHTML,/이제 Claude 앱에서 꺼도 되는 예약: origin-plan/);
  assert.equal(c.timers.pending.size,1,'one stale timer is waiting');
  const [{ms}]=[...c.timers.pending.values()];
  assert.equal(ms,60000,'the timer waits exactly the one minute left');
  // 일찍 울리면 남은 만큼 다시 예약하고 아무것도 바꾸지 않는다
  c.setNow(FROZEN+30000);c.timers.fire();
  assert.equal(fake.handoff.innerHTML,'');assert.equal(c.timers.pending.size,1);
  assert.equal([...c.timers.pending.values()][0].ms,30000);
  // 정확히 24시간이 되는 순간에 세 칸만 바뀐다
  c.setNow(FROZEN+60000);c.timers.fire();
  assert.equal(fake.handoff.innerHTML.includes('꺼도 되는'),false);
  assert.match(fake.handoff.innerHTML,/마지막 PC 동기화가 오래되어 예약 종료 안내를 보류하고 있어요/);
  assert.match(fake.stale.innerHTML,/PC 동기화가 24시간 넘게 멈춰 있어요/);
  assert.match(fake.status.innerHTML,/class="oa-fresh is-stale"/);
  assert.equal(c.timers.pending.size,0,'nothing more to wait for once stale');
});

test('r3 GA5: at exactly 24 hours 0 ms the box is stale, the end-of-schedule advice is held back and no timer is left',async()=>{
  const fake=fakeRoot();
  const c=frozenClient({syncedOffsetMs:24*3600000,root:fake.root});
  await c.load();
  assert.equal(c.run('oaStaleRemainMs()'),0);
  assert.equal(c.run('oaStale()'),true);
  const body=c.run('opsApprovalsBody()');
  assert.equal(body.includes('꺼도 되는'),false);
  assert.match(body,/<div data-oa-handoff><div class="oa-handoff" role="status">.*마지막 PC 동기화가 오래되어 예약 종료 안내를 보류하고 있어요/s);
  assert.match(body,/<div data-oa-stale><p class="oa-stale" role="status"><b>PC 동기화가 24시간 넘게 멈춰 있어요\.<\/b>/);
  assert.equal(c.timers.pending.size,0);
  // 1ms 전에는 아직 오래되지 않았고 1ms짜리 타이머가 걸린다(두 판정이 빈틈없이 맞물린다)
  const before=frozenClient({syncedOffsetMs:24*3600000-1,root:fakeRoot().root});
  await before.load();
  assert.equal(before.run('oaStale()'),false);assert.equal(before.run('oaStaleRemainMs()'),1);
  assert.deepEqual([...before.timers.pending.values()].map(t=>t.ms),[1]);
  assert.match(before.run('opsApprovalsBody()'),/이제 Claude 앱에서 꺼도 되는 예약: origin-plan/);
});

test('r3 GA1: when the 24 hour timer fires while a reason box is open with text selected, only the three slots change and the card list is not redrawn',async()=>{
  const fake=fakeRoot();
  const c=frozenClient({syncedOffsetMs:24*3600000-5000,root:fake.root,items:[preview({meta:{}})]});
  await c.load();
  c.click({oaAction:'feedback-open',oaId:preview().id});
  c.input({oaFeedback:preview().id},'글씨를 더 크게');
  assert.match(fake.body.innerHTML,/<textarea id="oa-feedback-preview-approval_poster_3"/);
  const writes={...fake.writes},textarea=fake.list.children[0];
  c.setNow(FROZEN+5000);c.timers.fire();
  assert.deepEqual(fake.writes,writes,'neither the body nor the card list is redrawn');
  assert.equal(fake.list.children[0],textarea,'the same textarea node stays');
  assert.deepEqual([textarea.selectionStart,textarea.selectionEnd,textarea.value],[2,5,'글씨를 더 크게']);
  assert.match(fake.handoff.innerHTML,/예약 종료 안내를 보류하고 있어요/);
  assert.match(fake.stale.innerHTML,/24시간 넘게 멈춰 있어요/);
  assert.equal(c.run('opsApprovals.feedbackOpen'),preview().id);
  assert.equal(c.run(`opsApprovals.feedback[${JSON.stringify(preview().id)}]`),'글씨를 더 크게');
});

test('r3 GA2: the timer tests fix the screen clock before syncedAt is made, and a tab shown again after 24 hours in the background updates the three slots at once',async()=>{
  const fake=fakeRoot();
  const c=frozenClient({syncedOffsetMs:23*3600000,root:fake.root});
  await c.load();
  assert.equal(c.run('oaStaleRemainMs()'),3600000,'the clock inside the screen is the frozen one');
  assert.deepEqual([...c.timers.pending.values()].map(t=>t.ms),[3600000]);
  const writes={...fake.writes};
  // 뒤에 있던 탭이라 타이머가 밀려 아직 울리지 않았다
  c.setNow(FROZEN+2*3600000);
  c.fire('visibilitychange');
  assert.match(fake.handoff.innerHTML,/예약 종료 안내를 보류하고 있어요/);
  assert.match(fake.stale.innerHTML,/24시간 넘게 멈춰 있어요/);
  assert.equal(fake.writes.list,writes.list,'the card list is not redrawn by the slot refresh');
  assert.equal(c.timers.pending.size,0,'the timer that never fired is cleared');
  await tick();await tick();
});

test('the stale timer is cleared when the tab is left, the user changes or the snapshot is already stale',async()=>{
  const timers=fakeTimers(),{root}=fakeRoot();
  const c=client({timers,querySelector:sel=>sel==='[data-oa-root]'?root:null,reply:()=>served([item()],{serverHandoff:[{job:'origin-plan',canDisableApp:true}]})});
  await c.load();
  assert.equal(timers.pending.size,1);
  c.run(`state.tab='home'`);c.run('opsApprovalsBadge()');c.run('opsApprovalsPaintBadges()');
  assert.equal(timers.pending.size,1,'drawing the menu badge never touches the timer');
  // 다른 탭에서 울린 타이머는 아무것도 그리지 않고 다시 예약하지도 않는다
  c.run('globalThis.__realNow=Date.now;Date.now=()=>Date.parse(opsApprovals.data.syncedAt)+24*3600000');
  timers.fire();
  assert.equal(timers.pending.size,0,'a timer firing on another tab leaves nothing behind');
  c.run('Date.now=globalThis.__realNow');
  c.run(`state.tab='ops-approvals'`);c.run('opsApprovalsPage()');
  assert.equal(timers.pending.size,1,'coming back schedules it again');
  c.run(`state.user={id:'u2',role:'admin'}`);c.run('opsApprovalsIdentity()');
  assert.equal(timers.pending.size,0,'a new user clears it');
  const old=client({timers:fakeTimers(),querySelector:sel=>sel==='[data-oa-root]'?root:null,reply:()=>served([item()],{syncedAt:new Date(Date.now()-25*3600000).toISOString()})});
  await old.load();
  assert.equal(old.run('opsApprovals.staleTimer'),null);
});

test('a decision the PC already received keeps showing the reason it was sent with, and only the undo button goes away',async()=>{
  const pending={decisionId:'44444444-4444-4444-8444-444444444444',decision:'reject',choiceIndex:null,feedback:'글씨를 더 크게 해 주세요',decidedAt:new Date().toISOString(),decidedBy:'u1',canCancel:true};
  let locked=false;
  const c=client({reply:()=>served([{...preview({meta:{}}),pendingDecision:{...pending,canCancel:!locked}}])});
  await c.load();
  const before=c.run('opsApprovalsBody()');
  assert.match(before,/보낸 사유: 글씨를 더 크게 해 주세요/);assert.ok(before.includes('data-oa-action="cancel"'));
  locked=true;await c.load();
  const after=c.run('opsApprovalsBody()');
  assert.match(after,/<b>다시 요청했어요<\/b><span class="oa-decided-reason">보낸 사유: 글씨를 더 크게 해 주세요<\/span>/);
  assert.equal(after.includes('data-oa-action="cancel"'),false);
  assert.match(after,/<p class="oa-locked">PC가 결정을 받아 처리하고 있어요\. 이제는 되돌릴 수 없어요\.<\/p>/);
});

// ── 4차 재검수 보완 ──

test('r4 GA1/GA4: an invalid ack sent with a restored row of the same fingerprint still pending keeps the decision and delivers it',t=>{
  const f=fixture(t);
  push(f,[item(),patch()]);
  const {decision}=f.service.decide(f.admin,{id:patch().id,fingerprint:'fp-patch',decision:'approve'});
  f.advance(1000);
  const gone=push(f,[item()]);
  assert.deepEqual(gone.orphanedDecisions.map(d=>d.decisionId),[decision.decisionId]);
  // 줄이 같은 id, 같은 지문, pending으로 돌아왔는데 지난 회차의 무효 회신이 함께 올라온다
  f.advance(1000);
  const back=push(f,[item(),patch()],{invalidAckIds:[decision.decisionId]});
  assert.equal(f.store.get(OPS_APPROVAL_KINDS.decisions,patch().id)?.decisionId,decision.decisionId,'the decision is kept');
  assert.deepEqual(back.pendingDecisions.map(d=>[d.id,d.decisionId]),[[patch().id,decision.decisionId]],'and handed to the PC');
  // 지문이 바뀌었거나 pending이 아닌 줄로 온 무효 회신은 그대로 지운다
  const other=fixture(t);
  push(other,[item(),patch()]);
  const d2=other.service.decide(other.admin,{id:patch().id,fingerprint:'fp-patch',decision:'approve'}).decision;
  other.advance(1000);push(other,[item()]);
  other.advance(1000);
  push(other,[item()],{invalidAckIds:[d2.decisionId],generatedAt:other.iso(-5000)});
  assert.equal(other.store.all(OPS_APPROVAL_KINDS.decisions).length,0,'a row absent from the request is cleared by a confirmed invalid ack');
});

test('r4 GA2/GA5: one now per paint, so a drawn 「you can turn it off」 always has a timer and a held back line never needs one, even with a clock that jumps 2ms per read',async()=>{
  for(const offset of [1,2,3,4,5,6,7,8,9,10,11,12]){
    const fake=fakeRoot();
    const c=frozenClient({syncedOffsetMs:24*3600000-60000,root:fake.root});
    await c.load();
    // 경계 offset ms 전에 창이 다시 보이고, 그 뒤 시계는 읽을 때마다 2ms씩 넘어간다
    let at=FROZEN+60000-offset;
    c.context.__now=()=>{const v=at;at+=2;return v;};
    c.fire('visibilitychange');
    const ready=fake.handoff.innerHTML.includes('꺼도 되는'),held=fake.handoff.innerHTML.includes('예약 종료 안내를 보류하고 있어요');
    assert.ok(ready!==held,`exactly one of the two lines is drawn (offset ${offset})`);
    if(ready){
      assert.equal(c.timers.pending.size,1,`a ready line always has a timer (offset ${offset})`);
      assert.equal([...c.timers.pending.values()][0].ms,offset,'the timer waits exactly what was left when the line was drawn');
    }else assert.equal(c.timers.pending.size,0);
    // 전체 다시 그리기(opsApprovalsPaint)도 같다
    at=FROZEN+60000-offset;
    c.run('opsApprovalsPaint()');
    const body=fake.body.innerHTML;
    if(body.includes('이제 Claude 앱에서 꺼도 되는 예약'))assert.equal(c.timers.pending.size,1,`paint: ready line has a timer (offset ${offset})`);
    else{assert.match(body,/예약 종료 안내를 보류하고 있어요/);assert.equal(c.timers.pending.size,0);}
    await tick();await tick();
  }
});

test('r4 GA3: decisions left outside the list are shown with their kind and time, and the undo calls cancel with that id and decisionId',async()=>{
  const decisionId='55555555-5555-4555-8555-555555555555',locked='66666666-6666-4666-8666-666666666666';
  const decidedAt=new Date(Date.now()-2*3600000).toISOString();
  let orphans=[{decisionId,id:patch().id,kind:'auto-patch',title:patch().title,decidedAt,canCancel:true},{decisionId:locked,id:sales().id,kind:'sales-followup',title:sales().title,decidedAt,canCancel:false}];
  const c=client({reply:async path=>{
    if(path==='/api/ops-approvals/cancel'){orphans=orphans.filter(o=>o.decisionId!==decisionId);return {ok:true,cancelled:true};}
    return served([item()],{orphanedDecisions:orphans});
  }});
  await c.load();
  const body=c.run('opsApprovalsBody()');
  assert.match(body,/<section class="oa-orphaned" role="status">/);
  assert.match(body,/<b>목록에서 빠진 결정이 2건 있어요\.<\/b>/);
  assert.match(body,/<b>서버 대기 패치<\/b> 오리진 기획 대기 패치, \d+월 \d+일 \d\d:\d\d에 결정 \(2시간 전\)/);
  assert.match(body,/<b>영업 팔로업<\/b> 에이크미 팔로업 초안, .*PC가 이미 받아 처리 중이에요/);
  assert.ok(body.includes(`<button type="button" class="btn small quiet" data-oa-action="cancel-orphan" data-oa-id="${patch().id}" data-oa-decision-id="${decisionId}"`));
  assert.equal(body.includes(`data-oa-decision-id="${locked}"`),false,'a decision already handed over has no undo');
  assert.equal(/style\s*=|\son[a-z]+\s*=/i.test(body),false);
  assert.ok(body.indexOf('oa-filters')<body.indexOf('oa-orphaned')&&body.indexOf('oa-orphaned')<body.indexOf('data-oa-list'),'between the filters and the list');
  // 넘겨진 결정의 되돌리기 흉내는 보내지 않는다
  c.click({oaAction:'cancel-orphan',oaId:sales().id,oaDecisionId:locked});await tick();
  assert.equal(c.calls.some(call=>call[0]==='/api/ops-approvals/cancel'),false);
  c.click({oaAction:'cancel-orphan',oaId:patch().id,oaDecisionId:decisionId});
  await tick();await tick();await tick();
  const cancel=c.calls.find(call=>call[0]==='/api/ops-approvals/cancel');
  assert.deepEqual(cancel,['/api/ops-approvals/cancel',{id:patch().id,decisionId}]);
  assert.equal(c.calls.at(-1)[0],'/api/ops-approvals','the list is read again');
  assert.equal(c.run('opsApprovalsBody()').includes(decisionId),false);
  // 고아 결정이 없으면 안내도 없다
  const none=client({reply:()=>served([item()],{orphanedDecisions:[]})});await none.load();
  assert.equal(none.run('opsApprovalsBody()').includes('oa-orphaned'),false);
});

// ── 5차 재검수 보완 ──

test('r5 GA1: two server patches approved in the same minute and dropped from the list show their own titles on each line and undo button',async t=>{
  const f=fixture(t);
  const p1=patch({id:'auto-patch:origin-plan:7',title:'오리진 기획 대기 패치'}),p2=patch({id:'auto-patch:sales-mail:8',title:'영업 메일 대기 패치',fingerprint:'fp-patch-2'});
  push(f,[item(),p1,p2]);
  const d1=f.service.decide(f.admin,{id:p1.id,fingerprint:p1.fingerprint,decision:'approve'}).decision;
  f.advance(10000);
  const d2=f.service.decide(f.admin,{id:p2.id,fingerprint:p2.fingerprint,decision:'approve'}).decision;
  assert.equal(f.store.get(OPS_APPROVAL_KINDS.decisions,p1.id).title,p1.title,'the title is kept with the decision');
  f.advance(1000);
  push(f,[item()],{pullDecisions:false});
  const orphaned=f.service.workspace(f.admin).orphanedDecisions;
  assert.deepEqual(orphaned.map(o=>[o.decisionId,o.title,o.canCancel]),[[d1.decisionId,p1.title,true],[d2.decisionId,p2.title,true]]);
  const c=client({reply:()=>served([item()],{orphanedDecisions:orphaned})});
  await c.load();
  const body=c.run('opsApprovalsBody()');
  assert.match(body,/<b>목록에서 빠진 결정이 2건 있어요\.<\/b>/);
  assert.match(body,/<b>서버 대기 패치<\/b> 오리진 기획 대기 패치, /);
  assert.match(body,/<b>서버 대기 패치<\/b> 영업 메일 대기 패치, /);
  assert.ok(body.includes(`data-oa-decision-id="${d1.decisionId}" data-oa-key="cancel-orphan:${d1.decisionId}" aria-label="오리진 기획 대기 패치 결정 되돌리기">되돌리기</button>`));
  assert.ok(body.includes(`data-oa-decision-id="${d2.decisionId}" data-oa-key="cancel-orphan:${d2.decisionId}" aria-label="영업 메일 대기 패치 결정 되돌리기">되돌리기</button>`));
  assert.equal((body.match(/항목이 다시 올라오면 전해져요/g)||[]).length,2);
  // 제목이 없던 옛 결정은 id로 보인다
  const old=client({reply:()=>served([item()],{orphanedDecisions:[{decisionId:d1.decisionId,id:p1.id,kind:'auto-patch',decidedAt:d1.decidedAt,canCancel:true}]})});
  await old.load();
  assert.ok(old.run('opsApprovalsBody()').includes(`aria-label="${p1.id} 결정 되돌리기"`));
  assert.equal(/[·—]/.test(body.replace(/<[^>]*>/g,'')),false,'no middle dots or long dashes on screen');
});

test('r5 GA2: a decision dropped from the list after the PC already took it never says it can be undone',async t=>{
  const f=fixture(t);
  push(f,[item(),patch()]);
  const d=f.service.decide(f.admin,{id:patch().id,fingerprint:'fp-patch',decision:'approve'}).decision;
  f.advance(1000);
  assert.deepEqual(push(f,[item(),patch()]).pendingDecisions.map(x=>x.decisionId),[d.decisionId],'handed to the PC');
  f.advance(1000);
  push(f,[item()]);
  const orphaned=f.service.workspace(f.admin).orphanedDecisions;
  assert.deepEqual(orphaned.map(o=>[o.title,o.canCancel]),[[patch().title,false]]);
  const c=client({reply:()=>served([item()],{orphanedDecisions:orphaned})});
  await c.load();
  const body=c.run('opsApprovalsBody()');
  assert.match(body,/<b>목록에서 빠진 결정이 1건 있어요\.<\/b>/);
  assert.match(body,/<b>서버 대기 패치<\/b> 오리진 기획 대기 패치, .*<span>PC가 이미 받아 처리 중이에요<\/span><\/li>/);
  for(const words of ['아직 PC에 전하지 못했','되돌릴 수 있어요','항목이 다시 올라오면 전해져요','cancel-orphan','되돌리기'])
    assert.equal(body.includes(words),false,`no 「${words}」 for a decision the PC already took`);
});

test('r5 GA5: drawing the menu badge right after the page never clears the 24 hour timer, and a crossed boundary is fixed with a 0 ms redraw',async()=>{
  const boundary=FROZEN+60000;
  const fake=fakeRoot();
  const c=frozenClient({syncedOffsetMs:24*3600000-60000,root:fake.root});
  await c.load();
  await tick();
  // 1분 안에 읽은 목록으로 승인함에 다시 들어간다. 본문은 만료 1ms 전에 그려진다
  c.setNow(boundary-1);
  const html=c.run('opsApprovalsPage()');
  assert.match(html,/이제 Claude 앱에서 꺼도 되는 예약: origin-plan/);
  assert.equal(c.run('opsApprovals.renderedStale'),false);
  assert.deepEqual([...c.timers.pending.values()].map(t=>t.ms),[1]);
  await tick();
  assert.equal(c.calls.length,1,'the fresh list is not read again');
  // 메뉴가 이어서 그려지는 사이 시계가 만료를 넘는다
  c.setNow(boundary+1);
  c.run('opsApprovalsBadge()');c.run('opsApprovalsPaintBadges()');
  assert.deepEqual([...c.timers.pending.values()].map(t=>t.ms),[1],'the timer is still there');
  c.timers.fire();
  assert.match(fake.handoff.innerHTML,/마지막 PC 동기화가 오래되어 예약 종료 안내를 보류하고 있어요/);
  assert.equal(fake.handoff.innerHTML.includes('꺼도 되는'),false);
  assert.match(fake.stale.innerHTML,/PC 동기화가 24시간 넘게 멈춰 있어요/);
  assert.equal(c.run('opsApprovals.renderedStale'),true);
  assert.equal(c.timers.pending.size,0,'nothing left to wait for');
  // 「꺼도 되는 예약」을 그린 뒤 더 늦은 시각으로 예약을 다시 부르면 0ms 보정이 걸리고, 보정 뒤에는 되풀이되지 않는다
  const fake2=fakeRoot();
  const d=frozenClient({syncedOffsetMs:24*3600000-60000,root:fake2.root});
  await d.load();await tick();
  d.setNow(boundary-1);d.run('opsApprovalsPage()');
  d.setNow(boundary+5);d.run('opsApprovalsScheduleStale()');
  assert.deepEqual([...d.timers.pending.values()].map(t=>t.ms),[0]);
  d.timers.fire();
  assert.match(fake2.handoff.innerHTML,/예약 종료 안내를 보류하고 있어요/);
  assert.equal(d.timers.pending.size,0);
  d.run('opsApprovalsScheduleStale()');
  assert.equal(d.timers.pending.size,0,'once the held back line is drawn no 0 ms redraw is scheduled again');
});

// ── 홈페이지 문의 답장(inquiry-reply, 12-12): PC tools/문의답장이 초안을 올리고, 승인하면 PC가 문의 접수의 직접 메일 경로로 보낸다 ──

const inquiry=(over={})=>item({id:'act:0a1b2c3d4e',kind:'inquiry-reply',title:'홈페이지 문의 답장 초안, 유학과 취업 연계',
  summary:'몽골어로 쓴 답장이에요. 같은 분이 보낸 문의 3건을 한 통으로 답해요.',okLabel:'이대로 보내기',noLabel:'보내지 않기',url:'',fingerprint:'fp-inquiry',
  detail:'찾은 맥락\n울란바토르 유학 상담 관심 등록 화면에서 왔어요.\n\n보낼 제목\n[SYNK] 답장\n\n보낼 본문\nСайн байна уу?\n\n뜻\n안녕하세요?',
  meta:{stage:'몽골어 답장',daysSinceSent:2},...over});

test('12-12 inquiry replies sync like the other kinds, are counted only when present, and an approval reaches the PC with its kind',t=>{
  const f=fixture(t);
  push(f,[item()]);
  assert.deepEqual(f.service.workspace(f.admin).counts.byKind,{'reels-dm':1,'auto-patch':0,'sales-followup':0,'preview-approval':0},'the four slot shape stays');
  f.advance(1000);
  assert.equal(push(f,[item(),inquiry()]).stored,true);
  const view=f.service.workspace(f.admin);
  assert.equal(view.counts.byKind['inquiry-reply'],1);assert.equal(view.counts.pending,2);
  const row=view.items.find(i=>i.id===inquiry().id);
  assert.equal(row.kind,'inquiry-reply');assert.equal(row.okLabel,'이대로 보내기');assert.equal(row.noLabel,'보내지 않기');
  assert.match(row.detail,/보낼 본문\nСайн байна уу\?/,'the letter keeps its line breaks and letters');
  const {decision}=f.service.decide(f.admin,{id:inquiry().id,fingerprint:'fp-inquiry',decision:'approve'});
  f.advance(1000);
  assert.deepEqual(push(f,[item(),inquiry()]).pendingDecisions.map(({id,kind,decision:d})=>({id,kind,decision:d})),[{id:inquiry().id,kind:'inquiry-reply',decision:'approve'}]);
  assert.match(decision.decisionId,/^[0-9a-f-]{36}$/);
  // 시험 카드 표시(test)는 참거짓만 받아 그대로 둔다(12-12 GPT GA16)
  f.advance(1000);
  push(f,[item(),inquiry({id:'act:0a1b2c3d4f',fingerprint:'fp-inquiry-test',meta:{daysSinceSent:0,test:true}})]);
  assert.equal(f.service.workspace(f.admin).items.find(i=>i.id==='act:0a1b2c3d4f').meta.test,true);
  assert.throws(()=>push(f,[inquiry({meta:{test:'yes'}})]),{status:400,code:'SYNK_OPS_INVALID'});
});

test('12-12 the screen shows a letter with its own chip, warning, title and default buttons, and says what was decided',async()=>{
  let current=served([inquiry(),item()]);
  // 12-26부터 회사 서버가 바로 보내고 카드를 「직접 보냄」으로 닫는다
  const c=client({reply:async path=>{
    if(path.startsWith('/api/crm/reply-card?'))return {inquiry:{id:'row-1',email:'made-up@example.test',revision:3},subject:'[SYNK] 답장',body:'글',checks:[],card:{id:inquiry().id,fingerprint:'fp-inquiry'},together:[]};
    if(path.endsWith('/send-reply')){current=served([{...inquiry(),pendingDecision:{decisionId:'22222222-2222-4222-8222-222222222222',decision:'reject',choiceIndex:null,feedback:sentByHand,decidedAt:new Date().toISOString(),decidedBy:'u1',canCancel:false}},item()]);current.items[0].sentByHand=true;return {ok:true,message:'고객에게 답변 메일을 보냈어요.'};}
    return current;
  }});
  await c.load();
  const body=c.run('opsApprovalsBody()');
  assert.match(body,/data-oa-action="filter"[^>]*>문의 답장<span class="oa-chip-count">/);
  assert.match(body,/승인하면 이 답장이 손님 메일로 바로 나가요/);
  assert.match(body,/<h4>찾은 맥락과 보낼 답장<\/h4>/);
  // 문의 답장은 여섯 줄을 넘어도 접지 않는다(승인하면 보인 본문이 그대로 나간다, 12-12 GPT GA9)
  assert.match(body,/class="oa-detail-text" id="oa-detail-act_0a1b2c3d4e"/);
  assert.equal(/data-oa-action="toggle" data-oa-id="act:0a1b2c3d4e"/.test(body),false);
  assert.match(body,/data-oa-action="toggle" data-oa-id="reels-dm:ep12:fp1"|class="oa-detail-text" id="oa-detail-reels-dm_ep12_fp1"/,'다른 종류의 접기 규칙은 그대로다');
  assert.match(body,/data-oa-action="approve" data-oa-id="act:0a1b2c3d4e"[^>]*>이대로 보내기</);
  assert.match(body,/data-oa-action="reject" data-oa-id="act:0a1b2c3d4e"[^>]*>보내지 않기</);
  assert.equal(/[·—]/.test(body.replace(/<[^>]+>/g,' ')),false);
  c.click({oaAction:'filter',oaFilter:'inquiry-reply'});
  assert.equal((c.run('opsApprovalsBody()').match(/<article class="oa-card/g)||[]).length,1);
  c.click({oaAction:'approve',oaId:inquiry().id});for(let i=0;i<8;i++)await tick();
  assert.equal(c.calls.some(call=>call[0]==='/api/ops-approvals/decide'),false,'PC에 넘길 결정을 남기지 않는다');
  assert.match(c.run('opsApprovalsBody()'),/<b>직접 보냈어요<\/b>/);
  // 판이 단추 글을 싣지 않았을 때도 종류의 기본 글을 쓴다(상위 25% 후속 제안과 같은 규칙)
  const bare=client({reply:()=>({...served([]),items:[{...opsApprovalItem(inquiry()),okLabel:'',noLabel:'',pendingDecision:null,pcReceived:false}],counts:{total:1,pending:1,waitingPc:0,active:0,done:0,byKind:{}}})});
  await bare.load();
  assert.match(bare.run('opsApprovalsBody()'),/data-oa-action="approve" data-oa-id="act:0a1b2c3d4e"[^>]*>이대로 보내기</);
  // 거절 단추도 종류의 기본 글을 쓴다(두 단추가 같은 글로 보이지 않게, 12-14 문의 답장 10회차 GPT GA1)
  assert.match(bare.run('opsApprovalsBody()'),/data-oa-action="reject" data-oa-id="act:0a1b2c3d4e"[^>]*>보내지 않기</);
  // 시험 카드는 「메일이 나가요」 대신 「시험이라 나가지 않아요」를 보인다(12-12 GPT GA16)
  const trial=client({reply:()=>served([inquiry({meta:{daysSinceSent:0,test:true}})])});
  await trial.load();
  const trialBody=trial.run('opsApprovalsBody()');
  assert.match(trialBody,/시험 카드라 승인해도 메일은 나가지 않아요/);
  assert.equal(/손님 메일로 바로 나가요/.test(trialBody),false);
});

test('12-12 the one minute deck leaves letters to the approvals tab, where the whole text unfolds',async()=>{
  const {createQuickDecisionsService}=await import('./quick-decisions.mjs');
  const items=[{...opsApprovalItem(inquiry()),pendingDecision:null,pcReceived:false},{...opsApprovalItem(patch()),pendingDecision:null,pcReceived:false}];
  const out=createQuickDecisionsService({opsApprovals:{workspace:()=>({items})}}).workspace({id:'a',role:'admin'});
  assert.deepEqual(out.items.map(card=>card.id),[patch().id]);
  assert.equal(out.bySource.opsApprovals,1);
});

test('12-13 a letter never folds while other long details still fold, and approving a trial card says no mail goes out',async()=>{
  const lines=Array.from({length:9},(_,i)=>`줄 ${i+1}`).join('\n');
  const c=client({reply:()=>served([inquiry({detail:`${inquiry().detail}\n${lines}\n마지막 줄까지 보여요`}),item({detail:lines})])});
  await c.load();
  const body=c.run('opsApprovalsBody()');
  // 문의 답장은 아홉 줄을 더해도 접지 않고 마지막 줄까지 그대로 보인다(12-13 GPT GA1)
  assert.match(body,/<div class="oa-detail-text" id="oa-detail-act_0a1b2c3d4e">[^<]*마지막 줄까지 보여요<\/div>/);
  // 처음부터 마지막 줄까지 상세 전문이 그대로다(마지막 줄만 남아도 통과하지 않게, 5회차 GPT GA1)
  const shown=/<div class="oa-detail-text" id="oa-detail-act_0a1b2c3d4e">([^<]*)<\/div>/.exec(body)?.[1]??'';
  const unescape=(s)=>s.replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#0*39;|&#x0*27;/gi,"'").replace(/&amp;/g,'&');
  assert.equal(unescape(shown),`${inquiry().detail}\n${lines}\n마지막 줄까지 보여요`);
  assert.equal(/data-oa-action="toggle" data-oa-id="act:0a1b2c3d4e"/.test(body),false);
  // 다른 종류의 긴 상세는 지금처럼 접고 펼치기 단추를 단다(12-13 GPT GA2, 카본 A1)
  assert.match(body,/<div class="oa-detail-text is-folded" id="oa-detail-reels-dm_ep12_fp1">/);
  assert.match(body,/data-oa-action="toggle" data-oa-id="reels-dm:ep12:fp1"/);
  // 시험 카드를 승인하면 결정 줄도 메일이 나가지 않는다고 말한다(12-13 GPT GA3)
  const trialItem=()=>inquiry({meta:{daysSinceSent:0,test:true}});
  let current=served([trialItem()]);
  const trial=client({reply:async(path,b)=>{
    if(path==='/api/ops-approvals/decide'){current=served([{...trialItem(),pendingDecision:{decisionId:'33333333-3333-4333-8333-333333333333',decision:b.decision,choiceIndex:null,feedback:'',decidedAt:new Date().toISOString(),decidedBy:'u1',canCancel:true}}]);return {ok:true,decision:current.items[0].pendingDecision};}
    return current;
  }});
  await trial.load();
  trial.click({oaAction:'approve',oaId:trialItem().id});await tick();await tick();await tick();
  const after=trial.run('opsApprovalsBody()');
  assert.match(after,/시험 카드를 승인했어요. 메일은 나가지 않아요/);
  assert.equal(/이대로 보내기로 정했어요/.test(after),false);
});

// ── 그 자리에서 고쳐 보내기(12-25): 보통 답장은 고객 관리의 보내기 창에서 바로 나가고 서버가 카드를 「직접 보냄」으로 닫는다. 견적 답장은 글 칸에서 고친다 ──

test('12-25 「직접 보냄」은 메일이 나간 뒤 서버만 적는다. 카드를 거절로 닫고 되돌리지 못하며, PC가 받아 정리한 뒤와 카드가 판에서 빠진 뒤에도 헷갈리게 보이지 않는다',t=>{
  const f=fixture(t),card=inquiry(),only=()=>f.service.workspace(f.admin).items[0],close=(over={})=>f.service.closeByHand(f.admin,{id:card.id,fingerprint:card.fingerprint,...over});
  push(f,[card]);
  assert.throws(()=>f.service.decide(f.admin,{id:card.id,fingerprint:card.fingerprint,decision:'reject',feedback:sentByHand}),{status:400,code:'SYNK_OPS_INVALID'});
  assert.throws(()=>f.service.closeByHand(f.member,card),{status:403});
  assert.equal(close({fingerprint:'fp-old'}),false,'다시 쓴 카드는 건드리지 않는다');
  assert.equal(only().pendingDecision,null);
  assert.equal(close(),true);
  const mine=only();
  assert.deepEqual([mine.sentByHand,mine.pendingDecision.decision,mine.pendingDecision.feedback,mine.pendingDecision.canCancel],[true,'reject',sentByHand,false]);
  assert.throws(()=>f.service.cancel(f.admin,{id:card.id,decisionId:mine.pendingDecision.decisionId}),{status:409,code:'SYNK_OPS_SENT_BY_HAND'});
  assert.throws(()=>f.service.decide(f.admin,{id:card.id,fingerprint:card.fingerprint,decision:'approve'}),{status:409,code:'SYNK_OPS_ALREADY_DECIDED'});
  // PC가 받아 가 정리하는 동안과 정리한 뒤에도 직접 보낸 카드라고 보인다
  f.advance(1000);
  const [told]=push(f,[card]).pendingDecisions;
  assert.deepEqual([told.id,told.decision,told.feedback],[card.id,'reject',sentByHand]);
  f.advance(1000);push(f,[card],{ackIds:[told.decisionId]});
  assert.deepEqual([only().pcReceived,only().sentByHand],[true,true]);
  f.advance(1000);push(f,[inquiry({status:'done_rejected'})]);
  assert.equal(only().sentByHand,true);
  assert.equal(close(),false,'이미 정리한 카드');
  // PC가 받아 가기 전에 카드가 판에서 빠져도 「목록에 없는 결정」이라고 알리지 않는다. 할 일이 없는 결정이다
  const g=fixture(t);
  push(g,[card]);g.service.closeByHand(g.admin,card);g.advance(1000);push(g,[item()]);
  assert.deepEqual(g.service.workspace(g.admin).orphanedDecisions,[]);
  // 다른 종류의 카드와 시험 카드는 닫지 않는다
  g.advance(1000);push(g,[item(),inquiry({id:'act:0a1b2c3d4f',fingerprint:'fp-test',meta:{daysSinceSent:0,test:true}})]);
  assert.equal(g.service.closeByHand(g.admin,item()),false);
  assert.equal(g.service.closeByHand(g.admin,{id:'act:0a1b2c3d4f',fingerprint:'fp-test'}),false);
});

test('12-25 문의 답장 카드의 「고쳐서 보내기」는 초안과 확인할 것을 담아 보내기 창을 열고, 그사이 바뀐 초안이면 까닭을 말하고 목록만 다시 읽는다',async()=>{
  const card={inquiry:{id:'row-1',email:'made-up@example.test',revision:3},subject:'[SYNK] 답장',body:'Сайн байна уу?',checks:['교육 인원을 확인해 주세요.'],card:{id:inquiry().id,fingerprint:'fp-inquiry'},together:[{id:'row-2',revision:1}]};
  let failed=null,wait=null;
  const c=client({reply:async path=>{
    if(!path.startsWith('/api/crm/reply-card?'))return served([inquiry(),item()]);
    if(wait)await wait;
    if(failed)throw failed;
    return card;
  }}),press=async()=>{c.click({oaAction:'edit',oaId:inquiry().id});for(let i=0;i<5;i++)await tick();};
  await c.load();
  // 보내기 창이 없는 화면에는 눌러도 아무 일 없는 단추를 두지 않는다
  assert.doesNotMatch(c.run('opsApprovalsBody()'),/고쳐서 보내기/);
  const opened=[];c.context.crmOpenInquirySendModal=(id,given)=>opened.push(JSON.parse(JSON.stringify([id,given])));
  const body=c.run('opsApprovalsBody()');
  assert.deepEqual([...body.matchAll(/data-oa-action="([a-z]+)" data-oa-id="act:0a1b2c3d4e"[^>]*>([^<]*)</g)].map(hit=>hit.slice(1)),[['approve','이대로 보내기'],['edit','고쳐서 보내기'],['reject','보내지 않기']]);
  assert.doesNotMatch(body,/data-oa-action="edit" data-oa-id="reels-dm/,'다른 종류의 카드에는 없다');
  await press();
  assert.deepEqual(c.calls.at(-1),['/api/crm/reply-card?id=act%3A0a1b2c3d4e&fingerprint=fp-inquiry']);
  assert.deepEqual(opened,[['row-1',{row:card.inquiry,subject:card.subject,body:card.body,checks:card.checks,card:card.card,together:card.together}]]);
  assert.equal(c.calls.some(call=>/decide/.test(call[0])),false,'여는 것만으로는 아무것도 정하거나 보내지 않는다');
  assert.doesNotMatch(c.run('opsApprovalsBody()'),/aria-busy="true"/,'창을 연 뒤 카드가 잠긴 채로 남지 않는다');
  failed=Object.assign(new Error('이 초안을 쓴 뒤 문의가 바뀌었거나 이미 답한 문의예요.'),{status:409,code:'SYNK_REPLY_CARD_CHANGED'});
  await press();
  assert.equal(opened.length,1);assert.ok(c.notices.includes(failed.message),c.notices.join(' / '));
  assert.equal(c.calls.at(-1)[0],'/api/ops-approvals');
  failed=new TypeError('Failed to fetch');
  await press();
  assert.equal(opened.length,1);assert.equal(c.notices.at(-1),'초안을 불러오지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.');
  // 읽는 사이 다른 화면으로 옮겼으면 그 화면 위에 창을 띄우지 않는다
  failed=null;let go;wait=new Promise(done=>{go=done;});
  await press();c.context.state.tab='home';go();for(let i=0;i<5;i++)await tick();
  assert.equal(opened.length,1);
  // 읽는 사이 명령창 같은 다른 창을 열었으면 그 위에 덮어 열지 않는다
  let layer=true;c.context.wsLayerOpen=()=>layer;c.context.state.tab='ops-approvals';wait=null;
  await press();assert.equal(opened.length,1);
  layer=false;await press();assert.equal(opened.length,2);
  // 시험 카드는 이어진 문의가 기능 점검 행이라 두지 않는다
  const trial=client({reply:()=>served([inquiry({meta:{daysSinceSent:0,test:true}})])});
  trial.context.crmOpenInquirySendModal=()=>{};await trial.load();
  assert.doesNotMatch(trial.run('opsApprovalsBody()'),/고쳐서 보내기/);
});

test('12-25 「보내기 전에 확인할 것」은 글을 바꾸지 않고 굵게 보이고, 문의 답장이 아닌 카드와 그 줄이 없는 카드는 그대로다',async()=>{
  const detail='찾은 맥락\n값을 <물으셨어요>.\n\n보내기 전에 확인할 것\n- 정해 둔 것과 달라요. 답장에는 $& 3일, 정한 것은 10일\n- 인원을 확인해 주세요.\n\n보낼 제목\n[SYNK] 답장\n\n보낼 본문\n안녕하세요.\n보내기 전에 확인할 것\n\n보낼 제목\n끝';
  const c=client({reply:()=>served([inquiry({detail}),item({detail})])});await c.load();
  const body=c.run('opsApprovalsBody()'),texts=[...body.matchAll(/<div class="oa-detail-text[^"]*" id="([^"]+)">([\s\S]*?)<\/div>/g)].map(hit=>[hit[1],hit[2]]),plain=detail.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  const letter=texts.find(([id])=>id.includes('act_'))[1],other=texts.find(([id])=>!id.includes('act_'))[1];
  assert.equal(letter.replace(/<\/?strong[^>]*>/g,''),plain,'글은 한 자도 바뀌지 않는다');
  assert.deepEqual([...letter.matchAll(/<strong class="oa-detail-check">([\s\S]*?)<\/strong>/g)].map(hit=>hit[1]),['보내기 전에 확인할 것\n- 정해 둔 것과 달라요. 답장에는 $&amp; 3일, 정한 것은 10일\n- 인원을 확인해 주세요.']);
  assert.equal(other,plain);
  const none=client({reply:()=>served([inquiry()])});await none.load();
  assert.doesNotMatch(none.run('opsApprovalsBody()'),/oa-detail-check/);
});

test('12-25 직접 보낸 답장의 카드는 「직접 보냄」으로 보이고 되돌리기도 「바로 나가요」도 없으며, 보내기 창에서 메일이 나가면 승인함을 다시 읽는다',async()=>{
  const mark=(over,pending)=>{const box=served([{...inquiry(over),pendingDecision:pending}]);box.items[0].sentByHand=true;return box;};
  const decision={decisionId:'77777777-7777-4777-8777-777777777777',decision:'reject',choiceIndex:null,feedback:sentByHand,decidedAt:new Date().toISOString(),decidedBy:'u1',canCancel:false};
  const waiting=client({reply:()=>mark({},decision)});await waiting.load();
  const body=waiting.run('opsApprovalsBody()');
  assert.match(body,/<span class="oa-status is-ok">직접 보냄<\/span>/);
  assert.match(body,/<b>직접 보냈어요<\/b><span class="oa-decided-reason">이미 나간 메일이라 되돌릴 수 없어요\. 이 초안은 다시 나가지 않아요\.<\/span>/);
  assert.doesNotMatch(body,/되돌리기<|보내지 않기로|손님 메일로 바로 나가요|data-oa-action="(?:approve|cancel|edit)"/);
  assert.equal(/[·—]/.test(body.replace(/<[^>]+>/g,' ')),false);
  const done=client({reply:()=>mark({status:'done_rejected'},null)});await done.load();
  assert.match(done.run('opsApprovalsBody()'),/<span class="oa-status is-ok">직접 보냄<\/span>/);
  const before=done.calls.length;done.run('opsApprovalsReplySent()');for(let i=0;i<4;i++)await tick();
  assert.deepEqual(done.calls.slice(before).map(call=>call[0]),['/api/ops-approvals']);
  const staff=client({user:{id:'m',role:'member'}});staff.run('opsApprovalsReplySent()');await tick();
  assert.equal(staff.calls.length,0,'승인함을 보지 못하는 분의 화면은 읽지 않는다');
});

test('12-25 견적 답장은 글 칸에서 고친 글을 최종 확인에 그대로 보인 뒤에만 보내고, 고치지 않으면 예전과 같은 요청을 보내며, 고칠 것이 있으면 까닭을 말한다',async()=>{
  const first='안녕하세요.\n요청하신 견적을 보내 드려요.',edited='안녕하세요.\n요청하신 견적과 일정을 함께 보내 드려요.';
  const quote={v:1,number:'SQ-0123456789AB',date:'2026-12-25',lang:'ko',binding:'a'.repeat(64),lines:[{kind:'name',qty:3,people:0,minutes:0,amount:30000}]};
  const card=inquiry({id:'act:0a1b2c3d50',title:'견적 답장 초안',summary:'',fingerprint:quoteFingerprint('iq3:'+'e'.repeat(40),quote),meta:{quote},
    detail:`찾은 맥락\n이름 선물 견적을 물으셨어요.\n\n보낼 제목\n[SYNK] 요청하신 견적\n\n보낼 본문\n${first}\n${quoteBodyEnd}`});
  const proof='c'.repeat(64),replyProof='d'.repeat(64),view={ok:true,filename:'SYNK-Quote.pdf',quoteAmounts:[30000],quoteProof:proof,appendix:'견적 명세',pdfBase64:'JVBERi0xLjQ='};
  let pending=null,wrong='';
  const c=client({reply:async(path,body)=>{
    if(path==='/api/ops-approvals/quote-preview'){
      if(wrong)throw Object.assign(new Error(wrong),{status:400,code:'SYNK_QUOTE_REPLY'});
      return {...view,...(body.replyBody===undefined?{}:{replyBody:body.replyBody,replyProof})};
    }
    if(path==='/api/ops-approvals/decide'){pending={decisionId:'88888888-8888-4888-8888-888888888888',decision:'approve',choiceIndex:null,feedback:'',decidedAt:new Date().toISOString(),decidedBy:'u1',canCancel:true,quoteAmounts:[30000],...(body.replyProof?{quoteReply:edited}:{})};return {ok:true,decision:pending};}
    if(path==='/api/ops-approvals/cancel'){pending=null;return {ok:true,cancelled:true};}
    return served([{...card,pendingDecision:pending}]);
  }});
  c.context.crmOpenInquirySendModal=()=>{};
  const body=()=>c.run('opsApprovalsBody()'),press=async oaAction=>{c.click({oaAction,oaId:card.id});for(let i=0;i<6;i++)await tick();};
  const asked=path=>c.calls.filter(call=>call[0]==='/api/ops-approvals/'+path).map(call=>call[1]),box=()=>/<textarea[^>]*data-oa-quote-reply="act:0a1b2c3d50"[^>]*>([^<]*)<\/textarea>/.exec(body())?.[1];
  await c.load();
  assert.doesNotMatch(body(),/고쳐서 보내기/,'견적 답장은 금액 확인과 PDF를 거치는 이 카드에서만 나간다');
  assert.match(body(),/data-oa-action="quote-reply-open"[^>]*>답장 글 고치기</);
  assert.equal(box(),undefined,'글 칸은 누르기 전에는 접혀 있다');
  // 고치지 않고 보내면 요청이 예전과 같다
  await press('quote-preview');
  assert.deepEqual(asked('quote-preview'),[{id:card.id,fingerprint:card.fingerprint,quoteAmounts:[30000]}]);
  assert.doesNotMatch(body(),/고친 답장 글이 아래처럼 나가요/);
  await press('quote-send');
  assert.deepEqual(asked('decide'),[{id:card.id,fingerprint:card.fingerprint,decision:'approve',quoteAmounts:[30000],quoteProof:proof}]);
  assert.match(body(),/<b>이대로 보내기로 정했어요<\/b>/);assert.doesNotMatch(body(),/고친 답장 글로 보내요/);
  await press('cancel');
  // 고친 글은 최종 확인에 그대로 보이고, 그 글의 표시를 승인에 싣는다
  await press('quote-reply-open');
  assert.equal(box(),first);
  c.input({oaQuoteReply:card.id,oaQuoteFingerprint:'iq4:old'},'옛 카드에 쓰던 글');assert.equal(box(),first,'지문이 바뀌기 전에 그린 칸의 글은 적지 않는다');
  const calls=c.calls.length;c.input({oaQuoteReply:card.id,oaQuoteFingerprint:card.fingerprint},edited);await tick();
  assert.equal(c.calls.length,calls,'쓰는 동안에는 아무것도 보내지 않는다');
  wrong='답장 글에 금액이 적혀 있어요. 금액은 견적 금액 칸에만 적어 주세요.';
  await press('quote-preview');
  assert.match(body(),new RegExp(`role="alert">${wrong}`));assert.equal(box(),edited,'쓰던 글은 남는다');
  wrong='';await press('quote-preview');
  assert.deepEqual(asked('quote-preview').at(-1),{id:card.id,fingerprint:card.fingerprint,quoteAmounts:[30000],replyBody:edited});
  assert.match(body(),/고친 답장 글이 아래처럼 나가요\. 견적 명세는 바로 뒤에 이어져요\.<\/p><div class="oa-quote-appendix">안녕하세요\.\n요청하신 견적과 일정을 함께 보내 드려요\.<\/div>\s*<div class="oa-quote-appendix">견적 명세<\/div>/);
  await press('quote-send');
  assert.deepEqual(asked('decide').at(-1),{id:card.id,fingerprint:card.fingerprint,decision:'approve',quoteAmounts:[30000],quoteProof:proof,replyProof});
  assert.match(body(),/<b>고쳐서 보내기로 정했어요<\/b>[\s\S]*고친 답장 글로 보내요\.<\/p><div class="oa-quote-appendix">안녕하세요\.\n요청하신 견적과 일정을/);
  // 회수하면 고친 글에서 이어 쓰고, 처음 글로 되돌리면 고치지 않은 것과 같다
  await press('cancel');
  assert.equal(box(),edited);
  await press('quote-reply-reset');
  assert.equal(box(),undefined);
  await press('quote-preview');
  assert.deepEqual(asked('quote-preview').at(-1),{id:card.id,fingerprint:card.fingerprint,quoteAmounts:[30000]});
  assert.equal(/[·—]/.test(body().replace(/<[^>]+>/g,' ')),false);
  // 글 칸을 새로 열면 커서가 글 끝에 있다. 까닭을 읽고 돌아올 때도 앞에서 다시 쓰지 않게 한다
  const field={dataset:{oaQuoteReply:card.id,oaKey:'quote-reply:'+card.id},value:first,focus(){this.focused=true;},setSelectionRange(...at){this.at=at;}};
  const root={contains:()=>false,querySelector:sel=>sel===`[data-oa-key="quote-reply:${card.id}"]`?field:null};
  const screen=client({reply:()=>served([card]),querySelector:sel=>sel==='[data-oa-root]'?root:null});await screen.load();
  screen.click({oaAction:'quote-reply-open',oaId:card.id});await tick();
  assert.deepEqual([field.focused,field.at],[true,[first.length,first.length]]);
  // 서버가 고친 글을 받지 못한 옛 판이면 글은 돌려주지 않는다. 표시 없는 고친 글은 받지 않는다
  assert.equal(c.run(`oaQuotePreviewResult(${JSON.stringify({...view,replyBody:edited})},[30000])`),null);
});

test('12-25 견적의 「보내지 않기」를 되돌리면 적던 금액과 글에서 이어 쓰고, 초안이 새로 바뀌면 고치시던 글은 목록 위에 남아 복사하거나 지울 수 있다',async()=>{
  const first='안녕하세요.\n요청하신 견적을 보내 드려요.',edited='안녕하세요.\n견적과 <일정>을 함께 보내 드려요.';
  const quoteCard=(seed,text=first)=>{const quote={v:1,number:'SQ-0123456789AB',date:'2026-12-25',lang:'ko',binding:seed.repeat(64),lines:[{kind:'name',qty:3,people:0,minutes:0,amount:30000}]};
    return inquiry({id:'act:0a1b2c3d50',title:'견적 답장 초안',summary:'',fingerprint:quoteFingerprint('iq3:'+seed.repeat(40),quote),meta:{quote},detail:`보낼 제목\n[SYNK] 요청하신 견적\n\n보낼 본문\n${text}\n${quoteBodyEnd}`});};
  let card=quoteCard('a'),pending=null;
  const c=client({reply:async(path,body)=>{
    if(path==='/api/ops-approvals/quote-preview')throw Object.assign(new Error('답장 글에 금액이 적혀 있어요.'),{status:400,code:'SYNK_QUOTE_REPLY'});
    if(path==='/api/ops-approvals/decide'){pending={decisionId:'99999999-9999-4999-8999-999999999999',decision:body.decision,choiceIndex:null,feedback:body.feedback||'',decidedAt:new Date().toISOString(),decidedBy:'u1',canCancel:true};return {ok:true,decision:pending};}
    if(path==='/api/ops-approvals/cancel'){pending=null;return {ok:true,cancelled:true};}
    return served(card?[{...card,pendingDecision:pending}]:[]);
  }});
  const body=()=>c.run('opsApprovalsBody()'),press=async(oaAction,more={})=>{c.click({oaAction,oaId:'act:0a1b2c3d50',...more});for(let i=0;i<6;i++)await tick();};
  const box=()=>/<textarea[^>]*data-oa-quote-reply="act:0a1b2c3d50"[^>]*>([^<]*)<\/textarea>/.exec(body())?.[1],amount=()=>/<input[^>]*data-oa-quote-input="act:0a1b2c3d50"[^>]*>/.exec(body())?.[0].match(/ value="([^"]*)"/)?.[1];
  const write=text=>c.input({oaQuoteReply:'act:0a1b2c3d50',oaQuoteFingerprint:card.fingerprint},text),shown=escapeHtml(edited);
  await c.load();await press('quote-reply-open');write(edited);
  c.input({oaQuoteInput:'act:0a1b2c3d50',oaQuoteIndex:'0',oaQuoteFingerprint:card.fingerprint},'28000');
  assert.deepEqual([box(),amount()],[shown,'28000']);
  // 까닭을 읽고 글을 고치기 시작하면 앞의 까닭은 사라진다
  await press('quote-preview');assert.match(body(),/role="alert">답장 글에 금액이 적혀 있어요\./);
  write(edited+' ');write(edited);assert.doesNotMatch(body(),/답장 글에 금액이 적혀 있어요/);
  await press('reject');if(!pending)await press('feedback-send');
  assert.equal(pending?.decision,'reject');assert.equal(box(),undefined);assert.doesNotMatch(body(),/oa-quote-lost/,'보내지 않기로 한 글을 남은 글이라 하지 않는다');
  await press('cancel');
  assert.deepEqual([box(),amount()],[shown,'28000']);assert.doesNotMatch(body(),/oa-quote-notice/);
  // 문의가 바뀌어 새 초안이 오면 쓰던 글은 새 카드에 섞지 않고 목록 위에 둔다
  card=quoteCard('b','안녕하세요.\n새로 쓴 견적이에요.');await c.load();
  assert.match(body(),new RegExp(`<section class="oa-quote-lost"><h2>고치시던 답장 글</h2><p[^>]*>[^<]+</p><div class="oa-quote-appendix">${shown}</div>`));
  assert.ok(body().includes(`data-action="copy" data-value="${shown}">글 복사</button>`));
  assert.ok(c.notices.at(-1).includes('승인함 맨 위에 남겨 두었어요'));
  await press('quote-reply-open');assert.equal(box(),'안녕하세요.\n새로 쓴 견적이에요.');
  await c.load();assert.equal((body().match(/oa-quote-lost/g)||[]).length,1,'같은 글을 거듭 남기지 않는다');
  assert.equal(/[·—]/.test(body().replace(/<[^>]+>/g,' ')),false);
  await press('lost-close',{oaIndex:'0'});assert.doesNotMatch(body(),/oa-quote-lost/);
  // 고치지 않은 글은 남기지 않고, 카드가 사라져도 고친 글은 남는다. 다른 분이 들어오면 보이지 않는다
  card=quoteCard('c');await c.load();assert.doesNotMatch(body(),/oa-quote-lost/);
  await press('quote-reply-open');write(edited);card=null;await c.load();assert.match(body(),/oa-quote-lost/);
  c.context.state.user={id:'u2',role:'admin'};await c.load();assert.doesNotMatch(body(),/oa-quote-lost/);
});

test('12-25 고친 견적을 승인한 답만 끊겨도 고친 글을 남은 글이라 하지 않고, 보내지 않기를 되돌리면 비워 둔 금액 칸까지 그대로다',async()=>{
  const id='act:0a1b2c3d51',first='안녕하세요.\n요청하신 견적을 보내 드려요.',edited='안녕하세요.\n이름과 교육의 견적을 함께 보내 드려요.',gone=()=>Object.assign(new TypeError('Failed to fetch'));
  const quoteCard=(seed,text=first)=>{const quote={v:1,number:'SQ-0123456789AB',date:'2026-12-25',lang:'ko',binding:seed.repeat(64),lines:[{kind:'name',qty:3,people:0,minutes:0,amount:30000},{kind:'hotel',qty:0,people:8,minutes:75,amount:56780}]};
    return inquiry({id,title:'견적 답장 초안',summary:'',fingerprint:quoteFingerprint('iq3:'+seed.repeat(40),quote),meta:{quote},detail:`보낼 제목\n[SYNK] 요청하신 견적\n\n보낼 본문\n${text}\n${quoteBodyEnd}`});};
  const start=async(sentReply=edited)=>{
    let card=quoteCard('a'),pending=null,lost=false,taken=null;
    const c=client({reply:async(path,sent)=>{
      if(path==='/api/ops-approvals/quote-preview')return {ok:true,appendix:'견적 명세',filename:'SYNK-Quote.pdf',pdfBase64:'JVBERi0x',quoteProof:'a'.repeat(64),quoteAmounts:sent.quoteAmounts,...(sent.replyBody?{replyBody:sent.replyBody,replyProof:'b'.repeat(64)}:{})};
      if(path==='/api/ops-approvals/decide'){
        pending={decisionId:'99999999-9999-4999-8999-999999999999',decision:sent.decision,choiceIndex:null,feedback:sent.feedback||'',decidedAt:new Date().toISOString(),decidedBy:'u1',canCancel:true,...(sent.quoteAmounts?{quoteAmounts:sent.quoteAmounts,...(sentReply?{quoteReply:sentReply}:{})}:{})};
        if(taken){card={...card,...taken};pending=null;}
        if(lost)throw gone();return {ok:true,decision:pending};
      }
      if(path==='/api/ops-approvals/cancel'){pending=null;return {ok:true,cancelled:true};}
      return served([{...card,pendingDecision:pending}]);
    }});
    const press=async oaAction=>{c.click({oaAction,oaId:id});for(let i=0;i<8;i++)await tick();},html=()=>c.run('opsApprovalsBody()');
    const amounts=()=>[...html().matchAll(/<input[^>]*data-oa-quote-input[^>]*>/g)].map(m=>/ value="([^"]*)"/.exec(m[0])[1]),box=()=>/<textarea[^>]*data-oa-quote-reply[^>]*>([^<]*)<\/textarea>/.exec(html())?.[1];
    await c.load();await press('quote-reply-open');c.input({oaQuoteReply:id,oaQuoteFingerprint:card.fingerprint},edited);
    return {c,press,html,amounts,box,amount:(index,text)=>c.input({oaQuoteInput:id,oaQuoteIndex:String(index),oaQuoteFingerprint:card.fingerprint},text),set:next=>{if('lost' in next)lost=next.lost;if(next.card)card=next.card;if(next.taken)taken=next.taken;}};
  };
  {
    const f=await start();await f.press('quote-preview');f.set({lost:true});await f.press('quote-send');await f.c.load();
    assert.match(f.html(),/data-oa-action="cancel"/,'시험 전제: 답은 끊겼지만 승인은 남았다');assert.doesNotMatch(f.html(),/oa-quote-lost/);assert.ok(!f.c.notices.some(text=>/그사이 바뀌었어요/.test(text)),JSON.stringify(f.c.notices));
    f.set({lost:false});await f.press('cancel');assert.equal(f.box(),edited,'되돌리면 고친 글에서 이어 쓴다');
  }
  // 답이 끊긴 사이 PC가 그 승인을 받아 갔으면 서버에는 결정이 남아 있지 않다. 고친 글은 그 승인에 실려 나갔으니 남은 글이 아니다
  for(const taken of [{pcReceived:true},{status:'executing'},{status:'done'}]){
    const f=await start();await f.press('quote-preview');f.set({lost:true,taken});await f.press('quote-send');await f.c.load();
    assert.doesNotMatch(f.html(),/oa-quote-lost/,JSON.stringify(taken));assert.ok(!f.c.notices.some(text=>/그사이 바뀌었어요/.test(text)),JSON.stringify(f.c.notices));
  }
  // 승인이 서버에 닿지 못한 채 새 초안으로 바뀌었거나 다른 창에서 건너뛴 카드면 고친 글은 나가지 않았다. 목록 위에 남긴다
  for(const taken of [{status:'superseded'},{status:'done_rejected'}]){
    const f=await start();await f.press('quote-preview');f.set({lost:true,taken});await f.press('quote-send');await f.c.load();
    assert.match(f.html(),/oa-quote-lost/,JSON.stringify(taken));assert.ok(f.c.notices.at(-1).includes('승인함 맨 위에 남겨 두었어요'));
  }
  {
    // 다른 창에서 처음 글로 먼저 승인했으면 이 창에서 고치던 글은 나가지 않는다. 그 글은 남겨 둔다
    const f=await start('');await f.press('quote-preview');f.set({lost:true});await f.press('quote-send');await f.c.load();
    assert.match(f.html(),/oa-quote-lost/);assert.ok(f.c.notices.at(-1).includes('승인함 맨 위에 남겨 두었어요'));
  }
  {
    const f=await start();f.amount(0,'28000');f.amount(1,'');await f.press('reject');await f.press('feedback-send');await f.press('cancel');
    assert.deepEqual([f.amounts(),f.box()],[['28000',''],edited]);
    // 보내지 않기를 누른 뒤 새 초안이 오면 고친 글은 목록 위에 남는다
    await f.press('reject');await f.press('feedback-send');assert.doesNotMatch(f.html(),/oa-quote-lost/);
    f.set({card:quoteCard('b','안녕하세요.\n새로 쓴 견적이에요.')});await f.c.load();assert.match(f.html(),/oa-quote-lost/);
  }
});

test('12-25 견적 답장 글을 한글로 치는 도중에는 승인함을 다시 그리지 않고, 그 글자를 다 친 뒤 한 번 그린다',async()=>{
  const field={},fake=fakeRoot(),timers=[];fake.root.contains=target=>target===field;
  const c=client({reply:()=>served([inquiry()]),querySelector:sel=>sel==='[data-oa-root]'?fake.root:null,timers:{setTimeout:(fn,ms)=>{if(!ms)timers.push(fn);return 0;},clearTimeout(){}}});
  await c.load();for(const fn of timers.splice(0))fn();
  const drawn=fake.writes.body;assert.ok(drawn>0);
  c.context.workspaceRepaint={composing:field};
  c.run('opsApprovalsPaint();opsApprovalsPaint()');assert.equal(fake.writes.body,drawn);
  c.context.workspaceRepaint.composing=null;c.fire('compositionend');assert.equal(timers.length,1);timers.pop()();
  assert.equal(fake.writes.body,drawn+1);
  c.fire('compositionend');assert.equal(timers.length,0,'밀린 것이 없으면 그리지 않는다');
  c.context.workspaceRepaint.composing={};c.run('opsApprovalsPaint()');assert.equal(fake.writes.body,drawn+2,'다른 칸에서 치는 것은 승인함과 상관없다');
});

// ── 영업 첫 연락(12-14, docs/마케팅/마케팅봇_첫연락_구현설계_20261214.md) ──
// 승인 기록, 「모두 승인」, 보내기 전 맞춤, 판정, 하루 상한. 메일 중계는 가짜(pulseMail.sendDirect)다. 주소는 example.org만 쓴다.

const sha256=value=>createHash('sha256').update(value,'utf8').digest('hex');
function outreach(n,{stage='initial',batch='2026-12-07',gen=1,...over}={}){
  const to=`edu${n}@org${n}.example.org`;
  const subject=`[SYNK] 시험기관 ${n} 교육 담당자님께 드리는 실전 AI 교육 제안`;
  const body=`시험기관 ${n} 교육 담당자님께\n\n안녕하세요. 실전 AI 교육을 소개드립니다.\nhttps://synk.im/ai/?from=out-shift-a${n}\n\n감사합니다.\n시험강사 드림\nSYNK 대표`;
  const mailHash=sha256(`${subject}\u0000${body}`);
  const id=`act:${(0xa00000000+n).toString(16).padStart(10,'0').slice(-10)}`,fingerprint=`fp-outreach-${n}-${stage}`;
  const key=`sales-outreach:shift-a${n}${gen>1?`-g${gen}`:''}:${stage}:e1:${mailHash.slice(0,12)}`;
  const row=item({id,kind:'sales-outreach',title:`첫 연락: 시험기관 ${n}`,summary:'교육회사와 HRD 갈래의 첫 연락 메일이에요. 승인하면 이 글 그대로 회사 메일로 나가요.',
    detail:`받는 곳: 시험기관 ${n} 교육 담당 (메일 도메인 org${n}.example.org)\n갈래와 단계: 교육회사와 HRD, 첫 연락\n\n제목\n${subject}\n\n본문\n${body}`,
    fingerprint,okLabel:'이대로 보내기',noLabel:'건너뛰기',url:'',meta:{stage:'첫 연락',outreachStage:stage,batch,nextOn:'2026-12-12',toHash:sha256(to).slice(0,16),mailHash},...over});
  return {item:row,send:{approvalId:id,fingerprint,key,to,subject,body,confirmSend:true}};
}
function outreachFixture(t,{relay=true}={}){
  const directory=mkdtempSync(join(tmpdir(),'synk-ops-outreach-')),store=new Store(directory);
  let now=NOW;
  const calls=[];
  const box={verdict:()=>({kind:'sent',code:'sent'})};
  const pulseMail=relay?{sendDirect:async args=>{calls.push(args);const v=await box.verdict(args,calls.length);if(v instanceof Error)throw v;return v;}}:null;
  const service=createOpsApprovalsService({store,clock:()=>new Date(now).toISOString(),pulseMail});
  const admin=store.createUser({email:'ops-admin@example.test',name:'Admin',role:'admin'}),robot=store.createUser({email:'ops-robot@example.test',name:'Automation',role:'admin'});
  const member=store.createUser({email:'ops-member@example.test',name:'Member',role:'member'});
  t.after(()=>{store.close();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));rmSync(directory,{recursive:true,force:true});});
  return {store,service,admin,robot,member,calls,box,advance:ms=>{now+=ms;},iso:(offset=0)=>new Date(now+offset).toISOString(),nowMs:()=>now};
}
const batchOf=list=>({kind:'sales-outreach',items:list.map(({item:row})=>({id:row.id,fingerprint:row.fingerprint}))});

test('12-14 first contact cards sync with their stage, batch day and hashes, are counted only when present, and a malformed outreach meta is refused',t=>{
  const f=outreachFixture(t);
  const a=outreach(1);
  push(f,[item(),a.item]);
  const view=f.service.workspace(f.admin);
  assert.equal(view.counts.byKind['sales-outreach'],1);
  const row=view.items.find(i=>i.id===a.item.id);
  assert.equal(row.okLabel,'이대로 보내기');assert.equal(row.noLabel,'건너뛰기');
  assert.deepEqual({outreachStage:row.meta.outreachStage,batch:row.meta.batch,toHash:row.meta.toHash,mailHash:row.meta.mailHash},
    {outreachStage:'initial',batch:'2026-12-07',toHash:a.item.meta.toHash,mailHash:a.item.meta.mailHash});
  assert.ok(row.detail.includes(a.send.body),'the whole letter is in the detail');
  for(const meta of [{outreachStage:'followup3'},{toHash:'zz'},{mailHash:'a'.repeat(63)},{batch:'12/07'},{nextOn:''}])
    assert.throws(()=>{f.advance(1000);push(f,[outreach(2,{meta:{...outreach(2).item.meta,...meta}}).item]);},{status:400,code:'SYNK_OPS_INVALID'},JSON.stringify(meta));
});

test('12-14 「모두 승인」 approves the waiting first contact cards in one go, skips changed, decided, finished or incomplete ones, and leaves a record the send can match',t=>{
  const f=outreachFixture(t);
  const [a,b,c,d,e]=[1,2,3,4,5].map(n=>outreach(n));
  const incomplete=outreach(6,{meta:{stage:'첫 연락',outreachStage:'initial',batch:'2026-12-07'}});
  push(f,[a.item,b.item,c.item,{...d.item,status:'executing'},incomplete.item]);
  f.service.decide(f.admin,{id:b.item.id,fingerprint:b.item.fingerprint,decision:'approve'});
  assert.throws(()=>f.service.decide(f.admin,{id:incomplete.item.id,fingerprint:incomplete.item.fingerprint,decision:'approve'}),{status:409,code:'SYNK_OPS_OUTREACH_INCOMPLETE'});
  const out=f.service.decideBatch(f.admin,{kind:'sales-outreach',items:[
    {id:a.item.id,fingerprint:a.item.fingerprint},{id:b.item.id,fingerprint:b.item.fingerprint},{id:c.item.id,fingerprint:'fp-changed'},
    {id:d.item.id,fingerprint:d.item.fingerprint},{id:e.item.id,fingerprint:e.item.fingerprint},{id:incomplete.item.id,fingerprint:incomplete.item.fingerprint}]});
  assert.deepEqual(out.approved.map(x=>x.id),[a.item.id]);
  assert.equal(out.approved[0].decision,'approve');assert.match(out.approved[0].decisionId,/^[0-9a-f-]{36}$/);
  assert.deepEqual(out.skipped,[{id:b.item.id,code:'SYNK_OPS_ALREADY_DECIDED'},{id:c.item.id,code:'SYNK_OPS_ITEM_CHANGED'},{id:d.item.id,code:'SYNK_OPS_NOT_PENDING'},
    {id:e.item.id,code:'SYNK_OPS_ITEM_CHANGED'},{id:incomplete.item.id,code:'SYNK_OPS_OUTREACH_INCOMPLETE'}]);
  const rec=f.store.get(OPS_APPROVAL_KINDS.outreachApprovals,a.item.id);
  assert.deepEqual({fingerprint:rec.fingerprint,toHash:rec.toHash,mailHash:rec.mailHash,stage:rec.stage,usedKey:rec.usedKey},
    {fingerprint:a.item.fingerprint,toHash:a.item.meta.toHash,mailHash:a.item.meta.mailHash,stage:'initial',usedKey:null});
  assert.ok(rec.detail.includes(a.send.body));
  assert.ok(f.store.get(OPS_APPROVAL_KINDS.outreachApprovals,b.item.id),'a single approval leaves a record too');
  // 거절과 고칠 점은 기록을 남기지 않는다
  f.service.decide(f.admin,{id:c.item.id,fingerprint:c.item.fingerprint,decision:'reject',feedback:'첫 문장을 짧게'});
  assert.equal(f.store.get(OPS_APPROVAL_KINDS.outreachApprovals,c.item.id),null);
  // 두 결정은 다음 동기화에서 종류와 함께 PC로 간다
  f.advance(1000);
  assert.deepEqual(push(f,[a.item,b.item,c.item,{...d.item,status:'executing'},incomplete.item]).pendingDecisions.map(x=>[x.id,x.kind,x.decision,x.feedback]).sort(),
    [[a.item.id,'sales-outreach','approve',''],[b.item.id,'sales-outreach','approve',''],[c.item.id,'sales-outreach','reject','첫 문장을 짧게']].sort());
  // 몸의 꼴이 틀리면 받지 않는다
  for(const input of [{kind:'reels-dm',items:[{id:a.item.id,fingerprint:'x'}]},{kind:'sales-outreach',items:[]},{kind:'sales-outreach',items:[{id:a.item.id,fingerprint:'x'},{id:a.item.id,fingerprint:'y'}]},
    {kind:'sales-outreach',items:Array.from({length:51},(_,i)=>({id:`act:${String(i).padStart(10,'0')}`,fingerprint:'x'}))},{kind:'sales-outreach',items:[{id:a.item.id}]},{kind:'sales-outreach',items:[{id:a.item.id,fingerprint:'x',extra:1}]}])
    assert.throws(()=>f.service.decideBatch(f.admin,input),{status:400},JSON.stringify(input).slice(0,80));
  assert.throws(()=>f.service.decideBatch(f.member,batchOf([a])),{status:403});
});

test('12-14 undoing an approval before the PC takes it removes the send record, and a PC that says the row is gone drops it too',t=>{
  const f=outreachFixture(t);
  const a=outreach(1),b=outreach(2);
  push(f,[a.item,b.item]);
  const {approved}=f.service.decideBatch(f.admin,batchOf([a,b]));
  f.service.cancel(f.admin,{id:a.item.id,decisionId:approved[0].decisionId});
  assert.equal(f.store.get(OPS_APPROVAL_KINDS.outreachApprovals,a.item.id),null);
  // 판에서 끝난 줄(PC가 받기 전에 다른 길로 닫힘)의 결정과 기록은 함께 지운다
  f.advance(1000);
  push(f,[a.item,{...b.item,status:'failed'}],{pullDecisions:false});
  assert.equal(f.store.get(OPS_APPROVAL_KINDS.outreachApprovals,b.item.id),null);
});

test('12-14 a first contact goes out only when the approval record, fingerprint, text, address and key all match, and the same key never goes out twice',async t=>{
  const f=outreachFixture(t);
  const a=outreach(1);
  push(f,[a.item]);
  await assert.rejects(f.service.sendOutreach(f.admin,a.send),{status:409,code:'SYNK_OPS_OUTREACH_NOT_APPROVED'});
  f.service.decideBatch(f.admin,batchOf([a]));
  const other=outreach(1,{});
  const changedText={...a.send,body:`${a.send.body}\n덧붙임`};
  changedText.key=`sales-outreach:shift-a1:initial:e1:${sha256(`${changedText.subject}\u0000${changedText.body}`).slice(0,12)}`;
  const tries=[
    [{...a.send,fingerprint:'fp-other'},409,'SYNK_OPS_OUTREACH_MISMATCH'],
    [changedText,409,'SYNK_OPS_OUTREACH_MISMATCH'],
    [{...a.send,to:'someone@org9.example.org'},409,'SYNK_OPS_OUTREACH_MISMATCH'],
    [{...a.send,key:a.send.key.replace(':initial:',':followup1:')},409,'SYNK_OPS_OUTREACH_MISMATCH'],
    [{...a.send,key:a.send.key.slice(0,-12)+'0'.repeat(12)},400,'SYNK_OPS_INVALID'],
    [{...a.send,confirmSend:false},400,'SYNK_OPS_INVALID'],
    [{...a.send,cc:'x@example.org'},400,'SYNK_OPS_INVALID'],
    [{...a.send,subject:a.send.subject.replace('[SYNK] ','')},400,'SYNK_OPS_INVALID'],
    [{...a.send,to:'a@b@example.org'},400,'SYNK_OPS_INVALID'],
  ];
  for(const [input,status,code] of tries)await assert.rejects(f.service.sendOutreach(f.admin,input),{status,code},JSON.stringify(input).slice(0,120));
  await assert.rejects(f.service.sendOutreach(f.member,a.send),{status:403});
  assert.equal(f.calls.length,0,'nothing reached the relay');
  assert.equal(other.send.key,a.send.key);
  const sent=await f.service.sendOutreach(f.admin,a.send);
  assert.deepEqual(sent,{ok:true,outcome:'sent',code:'sent',sentAt:f.iso()});
  assert.deepEqual(f.calls,[{key:a.send.key,to:a.send.to,subject:a.send.subject,body:a.send.body}]);
  f.advance(60000);
  assert.deepEqual(await f.service.sendOutreach(f.admin,a.send),{ok:true,outcome:'sent',code:'already',sentAt:new Date(f.nowMs()-60000).toISOString()});
  assert.equal(f.calls.length,1);
  // 같은 승인으로 다른 열쇠(다시 세운 카드의 열쇠)는 보내지 않는다
  await assert.rejects(f.service.sendOutreach(f.admin,{...a.send,key:a.send.key.replace('shift-a1:','shift-a1-g2:')}),{status:409,code:'SYNK_OPS_OUTREACH_USED'});
  assert.equal(f.calls.length,1);
});

test('12-14 relay answers map to sent, not sent, maybe and rejected, and a duplicate after a maybe takes the first maybe call as the sent time',async t=>{
  const f=outreachFixture(t);
  const cards=[1,2,3].map(n=>outreach(n));
  push(f,cards.map(x=>x.item));
  f.service.decideBatch(f.admin,batchOf(cards));
  const [a,b,c]=cards;
  const seq=[[{kind:'off',code:'off'},'not_sent'],[{kind:'retry',code:'busy'},'not_sent'],[{kind:'retry',code:'http_429'},'not_sent'],[{kind:'broken',code:'signature'},'not_sent'],
    [{kind:'cap',code:'cap'},'not_sent'],[{kind:'retry',code:'timeout'},'maybe'],[{kind:'broken',code:'relay_down'},'maybe']];
  for(const [verdict,outcome] of seq){
    f.box.verdict=()=>verdict;
    const r=await f.service.sendOutreach(f.admin,a.send);
    assert.equal(r.outcome,outcome,JSON.stringify(verdict));assert.equal(r.ok,false);
    f.advance(60000);
  }
  const firstMaybe=new Date(f.nowMs()-2*60000).toISOString();
  f.box.verdict=()=>({kind:'sent',code:'duplicate'});
  assert.deepEqual(await f.service.sendOutreach(f.admin,a.send),{ok:true,outcome:'sent',code:'duplicate',sentAt:firstMaybe});
  // 중계 부르기가 던지면 나갔는지 모르는 것이고, 중계가 이 글을 거절하면 rejected다
  f.box.verdict=()=>new Error('socket hang up');
  assert.equal((await f.service.sendOutreach(f.admin,b.send)).outcome,'maybe');
  f.box.verdict=()=>({kind:'failed',code:'to'});
  assert.deepEqual(await f.service.sendOutreach(f.admin,c.send),{ok:false,outcome:'rejected',code:'to',sentAt:null});
  // 중계가 없는 서버는 보내지 않는다
  const g=outreachFixture(t,{relay:false});
  push(g,[a.item]);g.service.decideBatch(g.admin,batchOf([a]));
  assert.deepEqual(await g.service.sendOutreach(g.admin,a.send),{ok:false,outcome:'not_sent',code:'off',sentAt:null});
});

test('12-14 the server keeps its own Korean-day cap of ten first contacts, counts maybe calls, never counts a key twice, and opens again the next day',async t=>{
  const f=outreachFixture(t);
  const cards=Array.from({length:12},(_,i)=>outreach(i+1));
  push(f,cards.map(x=>x.item));
  f.service.decideBatch(f.admin,batchOf(cards));
  f.box.verdict=(args)=>args.key===cards[9].send.key?{kind:'retry',code:'timeout'}:{kind:'sent',code:'sent'};
  for(const card of cards.slice(0,10))await f.service.sendOutreach(f.admin,card.send);
  assert.equal(f.calls.length,10);
  assert.deepEqual(await f.service.sendOutreach(f.admin,cards[10].send),{ok:false,outcome:'not_sent',code:'server_cap',retryNextDay:true});
  assert.equal(f.calls.length,10,'the eleventh did not reach the relay');
  // 오늘 이미 센 열쇠(나갔는지 모름)를 다시 부르는 것은 새로 세지 않는다
  f.box.verdict=()=>({kind:'sent',code:'duplicate'});
  assert.equal((await f.service.sendOutreach(f.admin,cards[9].send)).outcome,'sent');
  assert.equal((await f.service.sendOutreach(f.admin,cards[0].send)).code,'already');
  // 한국 날짜가 바뀌면(15:00 UTC) 다시 열린다
  f.box.verdict=()=>({kind:'sent',code:'sent'});
  f.advance(Date.parse('2026-12-07T15:00:00.000Z')-f.nowMs());
  assert.equal((await f.service.sendOutreach(f.admin,cards[10].send)).outcome,'sent');
  assert.equal((await f.service.sendOutreach(f.admin,cards[11].send)).outcome,'sent');
});

test('12-14 GA1 a card whose shown letter is not the letter its hash names cannot be approved, one by one or in a batch',t=>{
  const f=outreachFixture(t);
  const a=outreach(1),b=outreach(2);
  // 상세에는 덧붙인 문장이 있는데 글 해시는 짧은 본문으로 계산한 카드
  const longer={...b.item,detail:b.item.detail.replace('감사합니다.','추가 조건이 있습니다.\n감사합니다.')};
  const noBody={...outreach(3).item,detail:'받는 곳: 시험기관 3\n\n제목\n[SYNK] 제목만'};
  push(f,[a.item,longer,noBody]);
  assert.throws(()=>f.service.decide(f.admin,{id:longer.id,fingerprint:longer.fingerprint,decision:'approve'}),{status:409,code:'SYNK_OPS_OUTREACH_INCOMPLETE'});
  const out=f.service.decideBatch(f.admin,{kind:'sales-outreach',items:[{id:longer.id,fingerprint:longer.fingerprint},{id:noBody.id,fingerprint:noBody.fingerprint},{id:a.item.id,fingerprint:a.item.fingerprint}]});
  assert.deepEqual(out.skipped,[{id:longer.id,code:'SYNK_OPS_OUTREACH_INCOMPLETE'},{id:noBody.id,code:'SYNK_OPS_OUTREACH_INCOMPLETE'}]);
  assert.deepEqual(out.approved.map(x=>x.id),[a.item.id]);
  assert.equal(f.store.get(OPS_APPROVAL_KINDS.outreachApprovals,longer.id),null);
  // 거절과 고칠 점은 글을 맞춰 보지 않는다
  assert.equal(f.service.decide(f.admin,{id:longer.id,fingerprint:longer.fingerprint,decision:'reject',feedback:'덧붙인 문장을 빼 주세요'}).ok,true);
});

test('12-14 GA2 a PC that wrote the approval but has not sent its receipt yet keeps the send record, and the approved card still goes out',async t=>{
  const f=outreachFixture(t);
  const a=outreach(1),b=outreach(2),c=outreach(3);
  push(f,[a.item,b.item,c.item]);
  f.service.decideBatch(f.admin,batchOf([a,b,c]));
  f.advance(1000);
  push(f,[a.item,b.item,c.item]);
  f.advance(1000);
  // 받음 표시 없이 같은 지문의 승인 뒤 상태가 올라온 판: a는 승인, b는 다시 세워져 지문이 바뀜, c는 밀려남
  push(f,[{...a.item,status:'approved'},{...b.item,fingerprint:'fp-rewritten'},{...c.item,status:'superseded'}],{pullDecisions:false});
  assert.ok(f.store.get(OPS_APPROVAL_KINDS.outreachApprovals,a.item.id),'the applied approval keeps its record');
  assert.equal(f.store.get(OPS_APPROVAL_KINDS.outreachApprovals,b.item.id),null);
  assert.equal(f.store.get(OPS_APPROVAL_KINDS.outreachApprovals,c.item.id),null);
  assert.equal((await f.service.sendOutreach(f.admin,a.send)).outcome,'sent');
});

test('12-14 GA3 a key that is being called is not called again, and a late answer never overwrites a sent key or its time',async t=>{
  const f=outreachFixture(t);
  const a=outreach(1),b=outreach(2);
  push(f,[a.item,b.item]);
  f.service.decideBatch(f.admin,batchOf([a,b]));
  let release;
  f.box.verdict=()=>new Promise(done=>{release=done;});
  const first=f.service.sendOutreach(f.admin,a.send);
  await new Promise(done=>setImmediate(done));
  assert.equal(f.calls.length,1);
  // 10분 안의 두 번째 요청은 중계를 부르지 않고 「나갔는지 모름」으로 돌아간다
  assert.deepEqual(await f.service.sendOutreach(f.admin,a.send),{ok:false,outcome:'maybe',code:'in_flight',sentAt:null});
  assert.equal(f.calls.length,1);
  const firstAt=f.iso();
  release({kind:'sent',code:'sent'});
  assert.deepEqual(await first,{ok:true,outcome:'sent',code:'sent',sentAt:firstAt});
  // 10분이 지나 넘겨받은 호출이 먼저 「바쁨」으로 끝나고, 앞 호출이 늦게 「보냄」을 받으면 보냄과 앞 호출의 때가 남는다
  f.box.verdict=()=>new Promise(done=>{release=done;});
  const slow=f.service.sendOutreach(f.admin,b.send);
  await new Promise(done=>setImmediate(done));
  const slowAt=f.iso();
  const releaseSlow=release;
  f.advance(11*60000);
  f.box.verdict=()=>({kind:'retry',code:'busy'});
  assert.equal((await f.service.sendOutreach(f.admin,b.send)).outcome,'not_sent');
  releaseSlow({kind:'sent',code:'sent'});
  assert.deepEqual(await slow,{ok:true,outcome:'sent',code:'sent',sentAt:slowAt});
  const row=f.store.get(OPS_APPROVAL_KINDS.outreachSends,b.send.key);
  assert.equal(row.outcome,'sent');assert.equal(row.sentAt,slowAt);
  // 그 뒤 늦게 온 다른 판정도 보냄을 덮지 않는다
  assert.deepEqual(await f.service.sendOutreach(f.admin,b.send),{ok:true,outcome:'sent',code:'already',sentAt:slowAt});
  assert.equal(f.calls.length,3);
});

test('12-14 GA4 an approval whose mail has started going out cannot be undone',async t=>{
  const f=outreachFixture(t);
  const a=outreach(1),b=outreach(2);
  push(f,[a.item,b.item]);
  const {approved}=f.service.decideBatch(f.admin,batchOf([a,b]));
  assert.equal((await f.service.sendOutreach(f.admin,a.send)).outcome,'sent');
  assert.throws(()=>f.service.cancel(f.admin,{id:a.item.id,decisionId:approved[0].decisionId}),{status:409,code:'SYNK_OPS_OUTREACH_SENDING'});
  assert.ok(f.store.get(OPS_APPROVAL_KINDS.outreachApprovals,a.item.id));
  // 보내기 전인 카드는 그대로 되돌린다
  assert.equal(f.service.cancel(f.admin,{id:b.item.id,decisionId:approved[1].decisionId}).cancelled,true);
});

test('12-14 GA5 a duplicate answer for a mail that went out the day before counts on that day, not today',async t=>{
  const f=outreachFixture(t);
  const cards=Array.from({length:11},(_,i)=>outreach(i+1));
  push(f,cards.map(x=>x.item));
  f.service.decideBatch(f.admin,batchOf(cards));
  const [late,...fresh]=cards;
  f.box.verdict=()=>({kind:'retry',code:'timeout'});
  assert.equal((await f.service.sendOutreach(f.admin,late.send)).outcome,'maybe');
  const firstMaybe=f.iso();
  // 다음 한국 날짜: 새 첫 연락 아홉 통을 보낸 뒤, 어제 나간 메일이 「이미 보냄」으로 확정된다
  f.advance(Date.parse('2026-12-07T15:30:00.000Z')-f.nowMs());
  f.box.verdict=()=>({kind:'sent',code:'sent'});
  for(const card of fresh.slice(0,9))assert.equal((await f.service.sendOutreach(f.admin,card.send)).outcome,'sent');
  f.box.verdict=()=>({kind:'sent',code:'duplicate'});
  assert.deepEqual(await f.service.sendOutreach(f.admin,late.send),{ok:true,outcome:'sent',code:'duplicate',sentAt:firstMaybe});
  assert.equal(f.store.get(OPS_APPROVAL_KINDS.outreachSends,late.send.key).day,'2026-12-07');
  // 오늘의 열 번째 자리는 그대로 남아 있다
  f.box.verdict=()=>({kind:'sent',code:'sent'});
  assert.equal((await f.service.sendOutreach(f.admin,fresh[9].send)).outcome,'sent');
});

test('12-14 GA7 the server also keeps a daily total of thirty, follow-ups included, and the thirty-first does not reach the relay',async t=>{
  const f=outreachFixture(t);
  const initial=Array.from({length:10},(_,i)=>outreach(i+1));
  const follow=Array.from({length:21},(_,i)=>outreach(i+11,{stage:'followup1'}));
  push(f,[...initial,...follow].map(x=>x.item));
  f.service.decideBatch(f.admin,batchOf([...initial,...follow]));
  for(const card of [...initial,...follow.slice(0,20)])assert.equal((await f.service.sendOutreach(f.admin,card.send)).outcome,'sent');
  assert.equal(f.calls.length,30);
  assert.deepEqual(await f.service.sendOutreach(f.admin,follow[20].send),{ok:false,outcome:'not_sent',code:'server_cap',retryNextDay:true});
  assert.equal(f.calls.length,30);
});

test('12-14 CA1 · GPT 다시 1 a key left as maybe the day before needs a free slot today before it is asked again, so a real send today never makes eleven, and a not sent answer gives the slot back',async t=>{
  const f=outreachFixture(t);
  const cards=Array.from({length:21},(_,i)=>outreach(i+1));
  push(f,cards.map(x=>x.item));
  f.service.decideBatch(f.admin,batchOf(cards));
  const [late,...rest]=cards;
  const fresh=rest.slice(0,10),more=rest.slice(10);
  f.box.verdict=()=>({kind:'retry',code:'timeout'});
  assert.equal((await f.service.sendOutreach(f.admin,late.send)).outcome,'maybe');
  // 다음 한국 날짜: 새 첫 연락 열 통으로 오늘이 찼으면 전날 남은 열쇠는 중계에 닿지 않고 다음 날로 미룬다
  f.advance(Date.parse('2026-12-07T15:30:00.000Z')-f.nowMs());
  f.box.verdict=()=>({kind:'sent',code:'sent'});
  for(const card of fresh)assert.equal((await f.service.sendOutreach(f.admin,card.send)).outcome,'sent');
  assert.deepEqual(await f.service.sendOutreach(f.admin,late.send),{ok:false,outcome:'not_sent',code:'server_cap',retryNextDay:true});
  assert.equal(f.calls.length,11);
  assert.equal(f.store.get(OPS_APPROVAL_KINDS.outreachSends,late.send.key).day,'2026-12-07');
  // 그다음 날: 아홉 통 뒤 다시 물었는데 중계가 받지 않았다고 하면 오늘 자리를 비우고 처음 날로 돌아간다
  f.advance(86400000);
  for(const card of more.slice(0,9))assert.equal((await f.service.sendOutreach(f.admin,card.send)).outcome,'sent');
  f.box.verdict=()=>({kind:'retry',code:'busy'});
  assert.equal((await f.service.sendOutreach(f.admin,late.send)).outcome,'not_sent');
  assert.equal(f.store.get(OPS_APPROVAL_KINDS.outreachSends,late.send.key).day,'2026-12-07');
  // 다시 물어 이번에 실제로 나가면 오늘의 열 번째 자리를 쓰고, 열한 번째 새 첫 연락은 중계에 닿지 않는다
  f.box.verdict=()=>({kind:'sent',code:'sent'});
  assert.equal((await f.service.sendOutreach(f.admin,late.send)).outcome,'sent');
  assert.equal(f.store.get(OPS_APPROVAL_KINDS.outreachSends,late.send.key).day,'2026-12-09');
  assert.deepEqual(await f.service.sendOutreach(f.admin,more[9].send),{ok:false,outcome:'not_sent',code:'server_cap',retryNextDay:true});
  assert.equal(f.calls.length,22);
});

test('12-14 CA4 the approval record remembers that its mail went out, so a resend after the send rows are cleaned is answered as already sent',async t=>{
  const f=outreachFixture(t);
  const a=outreach(1);
  push(f,[a.item]);
  f.service.decideBatch(f.admin,batchOf([a]));
  assert.equal((await f.service.sendOutreach(f.admin,a.send)).outcome,'sent');
  const sentAt=f.store.get(OPS_APPROVAL_KINDS.outreachApprovals,a.item.id).sentAt;
  assert.equal(sentAt,f.iso());
  f.advance(31*86400000);
  push(f,[a.item],{pullDecisions:false});
  assert.equal(f.store.get(OPS_APPROVAL_KINDS.outreachSends,a.send.key),null,'send rows are gone after 30 days');
  assert.deepEqual(await f.service.sendOutreach(f.admin,a.send),{ok:true,outcome:'sent',code:'already',sentAt});
  assert.equal(f.calls.length,1);
});

test('12-14 approval records are kept 60 days and send rows 30 days, then a stored sync cleans them',async t=>{
  const f=outreachFixture(t);
  const a=outreach(1),b=outreach(2);
  push(f,[a.item,b.item]);
  f.service.decideBatch(f.admin,batchOf([a,b]));
  await f.service.sendOutreach(f.admin,a.send);
  f.advance(31*86400000);
  push(f,[],{pullDecisions:false});
  assert.equal(f.store.all(OPS_APPROVAL_KINDS.outreachSends).length,0);
  assert.equal(f.store.all(OPS_APPROVAL_KINDS.outreachApprovals).length,2);
  f.advance(30*86400000);
  push(f,[],{pullDecisions:false});
  assert.equal(f.store.all(OPS_APPROVAL_KINDS.outreachApprovals).length,0);
});

test('12-14 the routes take 「모두 승인」 and the send with a bigger body and wait for the send',async t=>{
  const {f,call,limits}=routeHarness(t);
  const a=outreach(1);
  push(f,[a.item]);
  const batch=await call({method:'POST',path:'/api/ops-approvals/decide-batch',payload:batchOf([a])});
  assert.equal(batch.error,undefined,JSON.stringify(batch.error));
  assert.equal(batch.payload.approved.length,1);
  const sent=await call({method:'POST',path:'/api/ops-approvals/outreach/send',payload:a.send});
  assert.equal(sent.error,undefined,JSON.stringify(sent.error));
  assert.equal(sent.payload.outcome,'not_sent','the route fixture has no relay');
  assert.deepEqual(limits.slice(-2).map(x=>x.maxBytes),[64000,64000]);
});

test('12-14 the screen shows a first contact letter unfolded with its own chip and three buttons, and 「모두 승인」 sends one batch and offers one undo for all',async()=>{
  const [a,b]=[1,2].map(n=>outreach(n,{batch:'2026-12-15'}));
  let current=served([a.item,b.item,item()]);
  const c=client({reply:async(path,body)=>{
    if(path==='/api/ops-approvals/decide-batch')return {ok:true,approved:body.items.map((x,i)=>({id:x.id,fingerprint:x.fingerprint,decisionId:`4444444${i}-4444-4444-8444-444444444444`,decision:'approve',decidedAt:new Date().toISOString(),decidedBy:'u1'})),skipped:[]};
    if(path==='/api/ops-approvals/cancel')return {ok:true,cancelled:true};
    return current;
  }});
  await c.load();
  const body=c.run('opsApprovalsBody()');
  assert.match(body,/data-oa-action="filter"[^>]*>영업 첫 연락<span class="oa-chip-count">/);
  assert.match(body,/<h4>받는 곳과 보낼 메일<\/h4>/);
  assert.match(body,/승인하면 이 메일이 받는 기관에 그대로 나가요/);
  assert.equal(/data-oa-action="toggle" data-oa-id="act:/.test(body),false,'the letter never folds');
  assert.match(body,/data-oa-action="approve" data-oa-id="act:[0-9a-f]{10}"[^>]*>이대로 보내기</);
  assert.match(body,/data-oa-action="feedback-open" data-oa-id="act:[0-9a-f]{10}"[^>]*>고칠 점</);
  assert.match(body,/data-oa-action="reject" data-oa-id="act:[0-9a-f]{10}"[^>]*>건너뛰기</);
  // 다른 종류가 섞인 전체 목록에서는 「모두 승인」 대신 첫 연락 거르개로 이끈다(12-14 Fable 화면 검수)
  assert.match(body,/<div class="oa-batch is-hint"[^>]*><p><b>영업 첫 연락 2장<\/b>/);
  assert.equal(/data-oa-action="batch-approve"/.test(body),false);
  assert.equal(/[·—]/.test(body.replace(/<[^>]+>/g,' ')),false);
  c.click({oaAction:'filter',oaFilter:'sales-outreach'});
  assert.match(c.run('opsApprovalsBody()'),/<div class="oa-batch"[^>]*><p><b>영업 첫 연락 2장<\/b><span>12월 15일 묶음\. /);
  const toasts=[];
  c.context.wsOfficeToast=(text,action)=>toasts.push({text,action});
  c.click({oaAction:'batch-approve'});
  for(let i=0;i<6;i++)await tick();
  const batchCall=c.calls.find(call=>call[0]==='/api/ops-approvals/decide-batch');
  assert.deepEqual(batchCall[1],{kind:'sales-outreach',items:[{id:a.item.id,fingerprint:a.item.fingerprint},{id:b.item.id,fingerprint:b.item.fingerprint}]});
  assert.equal(toasts.length,1);assert.equal(toasts[0].text,'2장을 승인했어요');assert.equal(toasts[0].action.label,'모두 되돌리기');
  assert.match(c.run('opsApprovalsBody()'),/<p class="oa-batch-note" role="status">승인한 2장은 다음 PC 동기화에서 보내요\.<\/p>/,'자세한 사정은 줄바꿈이 되는 사정 줄에 남는다(12-15 Fable 화면 F3)');
  toasts[0].action.run();
  for(let i=0;i<8;i++)await tick();
  assert.equal(c.calls.filter(call=>call[0]==='/api/ops-approvals/cancel').length,2);
  assert.ok(c.notices.some(n=>/2장을 모두 되돌렸어요/.test(n)),c.notices.join(' / '));
  // 고칠 점은 한 줄을 받아 거절과 함께 보낸다
  current=served([a.item]);
  const d=client({reply:async(path)=>path==='/api/ops-approvals/decide'?{ok:true,decision:{decisionId:'55555555-5555-4555-8555-555555555555',decision:'reject',feedback:'첫 문장을 짧게',decidedAt:new Date().toISOString(),decidedBy:'u1'}}:current});
  await d.load();
  d.click({oaAction:'feedback-open',oaId:a.item.id});
  assert.match(d.run('opsApprovalsBody()'),/고칠 점을 한 줄로 적어 주세요/);
  d.input({oaFeedback:a.item.id},'첫 문장을 짧게');
  d.click({oaAction:'feedback-send',oaId:a.item.id});
  for(let i=0;i<6;i++)await tick();
  assert.deepEqual(d.calls.find(call=>call[0]==='/api/ops-approvals/decide'),['/api/ops-approvals/decide',{id:a.item.id,fingerprint:a.item.fingerprint,decision:'reject',feedback:'첫 문장을 짧게'}]);
  assert.ok(d.notices.some(n=>/고칠 점을 남겼어요\. 다음 묶음에 다시 써서 올려요\./.test(n)));
});

test('12-14 화면 검수: 「모두 승인」이 한 장도 승인하지 못하면 보낸다는 말이 없고, 뒤 50장이 실패해도 앞 50장의 승인과 되돌리기를 보이며, 초점은 남는 단추로 간다',async()=>{
  const [a,b]=[1,2].map(n=>outreach(n,{batch:'2026-12-15'}));
  const zero=client({reply:async(path,body)=>path==='/api/ops-approvals/decide-batch'?{ok:true,approved:[],skipped:body.items.map(x=>({id:x.id,code:'changed'}))}:served([a.item,b.item])});
  await zero.load();
  const zeroToasts=[];zero.context.wsOfficeToast=(text,action)=>zeroToasts.push({text,action});
  zero.click({oaAction:'filter',oaFilter:'sales-outreach'});
  zero.click({oaAction:'batch-approve'});
  for(let i=0;i<6;i++)await tick();
  assert.equal(zeroToasts.length,0);
  assert.ok(zero.notices.includes('승인한 카드가 없어요. 2장은 그 사이 바뀌어 빼 두었어요. 새로고침해 다시 확인해 주세요.'),zero.notices.join(' / '));
  assert.equal(zero.notices.some(n=>/다음 PC 동기화에서 보내요/.test(n)),false);
  // 51장: 첫 50장은 승인되고 남은 한 장의 요청이 실패한다
  const many=Array.from({length:51},(_,i)=>outreach(i+1,{batch:'2026-12-15'}));
  let batchCalls=0;
  const decided=list=>list.map((x,i)=>({id:x.id,fingerprint:x.fingerprint,decisionId:`66666666-6666-4666-8666-${String(i).padStart(12,'0')}`,decision:'approve',decidedAt:new Date().toISOString(),decidedBy:'u1'}));
  const half=client({reply:async(path,body)=>{
    if(path==='/api/ops-approvals/decide-batch'){batchCalls++;if(batchCalls===2)throw Object.assign(new Error('요청을 처리하지 못했어요.'),{status:503,code:null});return {ok:true,approved:decided(body.items),skipped:[]};}
    return served(many.map(x=>x.item));
  }});
  await half.load();
  const toasts=[];half.context.wsOfficeToast=(text,action)=>toasts.push({text,action});
  half.click({oaAction:'filter',oaFilter:'sales-outreach'});
  half.click({oaAction:'batch-approve'});
  for(let i=0;i<8;i++)await tick();
  assert.equal(batchCalls,2);
  assert.equal(toasts.length,1);
  assert.equal(toasts[0].text,'50장만 승인했어요');
  assert.match(half.run('opsApprovalsBody()'),/<p class="oa-batch-note" role="status">50장은 승인했고 나머지는 승인하지 못했어요\. 새로고침한 뒤 남은 카드를 다시 승인해 주세요\.<\/p>/);
  assert.equal(toasts[0].action.label,'모두 되돌리기');
  // 초점: 한 장이 남아 묶음 줄이 있으니 「모두 승인」으로 돌아간다
  let focused='';
  const root={contains:()=>false,querySelector:sel=>{const m=/^\[data-oa-key="(.+)"\]$/.exec(sel);return m?{disabled:false,focus(){focused=m[1];}}:null;}};
  const f=client({reply:async(path,body)=>path==='/api/ops-approvals/decide-batch'?{ok:true,approved:decided(body.items),skipped:[]}:served([a.item,b.item]),querySelector:sel=>sel==='[data-oa-root]'?root:null});
  await f.load();
  f.context.wsOfficeToast=()=>{};
  f.click({oaAction:'filter',oaFilter:'sales-outreach'});
  f.click({oaAction:'batch-approve'});
  for(let i=0;i<2;i++)await tick();
  assert.equal(focused,`cancel:${a.item.id}`,'all approved, so focus goes to the first card undo');
});

test('12-14 화면 검수: 「모두 되돌리기」는 먼저 되돌린 장, PC가 받아 간 장, 연결이 안 된 장을 나눠 알린다',async()=>{
  const cards=[1,2,3,4].map(n=>outreach(n,{batch:'2026-12-15'}));
  const answer={};
  answer[cards[1].item.id]=()=>{throw Object.assign(new Error('되돌릴 결정이 없어요. 새로고침해 주세요.'),{status:409,code:'SYNK_OPS_NO_DECISION'});};
  answer[cards[2].item.id]=()=>{throw Object.assign(new Error('PC가 이미 결정을 받아 가서 되돌릴 수 없어요.'),{status:409,code:'SYNK_OPS_RECEIVED'});};
  answer[cards[3].item.id]=()=>{throw Object.assign(new Error('요청을 처리하지 못했어요.'),{status:502,code:null});};
  const c=client({reply:async(path,body)=>{
    if(path==='/api/ops-approvals/decide-batch')return {ok:true,approved:body.items.map((x,i)=>({id:x.id,fingerprint:x.fingerprint,decisionId:`77777777-7777-4777-8777-${String(i).padStart(12,'0')}`,decision:'approve',decidedAt:new Date().toISOString(),decidedBy:'u1'})),skipped:[]};
    if(path==='/api/ops-approvals/cancel'){const fn=answer[body.id];if(fn)return fn();return {ok:true,cancelled:true};}
    return served(cards.map(x=>x.item));
  }});
  await c.load();
  const toasts=[];c.context.wsOfficeToast=(text,action)=>toasts.push({text,action});
  c.click({oaAction:'filter',oaFilter:'sales-outreach'});
  c.click({oaAction:'batch-approve'});
  for(let i=0;i<6;i++)await tick();
  toasts[0].action.run();
  for(let i=0;i<10;i++)await tick();
  assert.ok(c.notices.includes('1장을 되돌렸어요. 1장은 이미 되돌린 카드예요. 1장은 PC가 이미 받아 가서 되돌리지 못했어요. 1장은 되돌리지 못했어요. 새로고침한 뒤 카드에서 하나씩 되돌려 주세요.'),c.notices.join(' / '));
});

test('12-14 Fable 화면 검수: 「모두 승인」은 첫 연락 거르개에서만 서고, 고칠 점을 적고 있는 카드는 빼며, 다른 결정을 처리하는 중이면 「모두 되돌리기」가 조용히 넘어가지 않는다',async()=>{
  const [a,b,d]=[1,2,3].map(n=>outreach(n,{batch:'2026-12-15'}));
  let release=null;
  const c=client({reply:async(path,body)=>{
    if(path==='/api/ops-approvals/decide-batch')return {ok:true,approved:body.items.map((x,i)=>({id:x.id,fingerprint:x.fingerprint,decisionId:`88888888-8888-4888-8888-${String(i).padStart(12,'0')}`,decision:'approve',decidedAt:new Date().toISOString(),decidedBy:'u1'})),skipped:[]};
    if(path==='/api/ops-approvals/decide')return new Promise(done=>{release=()=>done({ok:true,decision:{decisionId:'99999999-9999-4999-8999-999999999999',decision:'reject',feedback:'첫 문장을 짧게',decidedAt:new Date().toISOString(),decidedBy:'u1'}});});
    return served([a.item,b.item,d.item,item()]);
  }});
  await c.load();
  // 전체 목록에서는 거르개로 이끄는 줄만, 첫 연락이 없는 다른 거르개에서는 아무 줄도 없다
  let body=c.run('opsApprovalsBody()');
  assert.match(body,/<div class="oa-batch is-hint"[^>]*><p><b>영업 첫 연락 3장<\/b><span>첫 연락만 모아 한 장씩 읽고 한 번에 승인할 수 있어요\.<\/span><\/p><button type="button" class="btn" data-oa-action="filter" data-oa-filter="sales-outreach" data-oa-key="batch-open">첫 연락만 보기<\/button>/);
  c.click({oaAction:'filter',oaFilter:'reels-dm'});
  assert.equal(/class="oa-batch/.test(c.run('opsApprovalsBody()')),false);
  c.click({oaAction:'filter',oaFilter:'sales-outreach'});
  // 그만두기는 적던 글을 버려 그 카드가 다시 묶음에 든다
  c.click({oaAction:'feedback-open',oaId:a.item.id});
  c.input({oaFeedback:a.item.id},'버릴 글');
  assert.match(c.run('opsApprovalsBody()'),/<b>영업 첫 연락 2장<\/b><span>[^<]*고칠 점을 적고 있는 1장은 빼요\./);
  c.click({oaAction:'feedback-cancel',oaId:a.item.id});
  assert.equal(c.run(`opsApprovals.feedback[${JSON.stringify(a.item.id)}]`),undefined);
  assert.match(c.run('opsApprovalsBody()'),/<b>영업 첫 연락 3장<\/b><span>12월 15일 묶음\. 한 장씩 읽고 고칠 곳이 없으면 한 번에 승인하세요\.<\/span>/);
  // 카드 3에 고칠 점을 적기만 하고 보내지 않았다
  c.click({oaAction:'feedback-open',oaId:d.item.id});
  c.input({oaFeedback:d.item.id},'첫 문장을 짧게');
  body=c.run('opsApprovalsBody()');
  assert.match(body,/<b>영업 첫 연락 2장<\/b><span>12월 15일 묶음\. 한 장씩 읽고 고칠 곳이 없으면 한 번에 승인하세요\. 고칠 점을 적고 있는 1장은 빼요\.<\/span>/);
  const toasts=[];c.context.wsOfficeToast=(text,action)=>toasts.push({text,action});
  c.click({oaAction:'batch-approve'});
  for(let i=0;i<6;i++)await tick();
  const sent=c.calls.find(call=>call[0]==='/api/ops-approvals/decide-batch')[1].items.map(x=>x.id);
  assert.deepEqual(sent,[a.item.id,b.item.id]);
  assert.equal(toasts[0].text,'2장을 승인했어요');
  assert.match(c.run('opsApprovalsBody()'),/<p class="oa-batch-note" role="status">고칠 점을 적고 있는 1장은 빼 두었어요\. 승인한 2장은 다음 PC 동기화에서 보내요\.<\/p>/);
  // 카드 3의 고칠 점을 보내는 동안 「모두 되돌리기」를 누르면 알리고 아무것도 되돌리지 않는다
  c.click({oaAction:'feedback-send',oaId:d.item.id});
  await tick();
  toasts[0].action.run();
  for(let i=0;i<4;i++)await tick();
  assert.ok(c.notices.includes('다른 결정을 처리하는 중이라 모두 되돌리지 못했어요. 카드에서 하나씩 되돌려 주세요.'),c.notices.join(' / '));
  assert.equal(c.calls.filter(call=>call[0]==='/api/ops-approvals/cancel').length,0);
  release();
  for(let i=0;i<6;i++)await tick();
  assert.ok(c.notices.some(n=>/고칠 점을 남겼어요\. 다음 묶음에 다시 써서 올려요\./.test(n)),c.notices.join(' / '));
});

test('12-26 문의 답장의 「이대로 보내기」는 고치지 않은 초안을 회사 서버가 바로 보내고, 결정을 남기지 않아 PC가 또 보내지 않는다',async()=>{
  const card={inquiry:{id:'row-1',email:'made-up@example.test',revision:3},subject:'[SYNK] 답장',body:'Сайн байна уу?',checks:[],card:{id:inquiry().id,fingerprint:'fp-inquiry'},together:[{id:'row-2',revision:1}]};
  const sent={ok:true,relayOff:false,message:'고객에게 답변 메일을 보냈고 상태를 답변 완료로 바꿨어요.'};
  let read=null,send=null,wait=null;
  const start=async()=>{
    const c=client({reply:async path=>{
      if(path.startsWith('/api/crm/reply-card?')){if(wait)await wait;if(read)throw read;return card;}
      if(path.endsWith('/send-reply')){if(send instanceof Error)throw send;return send||sent;}
      if(path==='/api/ops-approvals/decide')return {ok:true,decision:{decisionId:'d1',decision:'approve'}};
      return served([inquiry(),item()]);
    }});
    await c.load();return c;
  },press=async(c,id=inquiry().id)=>{c.click({oaAction:'approve',oaId:id});for(let i=0;i<8;i++)await tick();},went=c=>c.calls.map(call=>call[0].replace(/\?.*/,'')).filter(path=>path!=='/api/ops-approvals');
  // 보낸다: 화면에 보인 카드의 제목과 글, 그때 본 문의 번호를 그대로 싣고, 승인 결정은 남기지 않는다
  let c=await start();const refreshed=[];c.context.crmInvalidateCache=()=>refreshed.push('crm');c.context.wsOfficeReplySent=id=>refreshed.push(id);c.context.wiLoad=()=>refreshed.push('wi');
  await press(c);
  assert.deepEqual(went(c),['/api/crm/reply-card','/api/website-inquiries/row-1/send-reply']);
  assert.deepEqual(c.calls.find(call=>call[0].endsWith('/send-reply'))[1],{confirmSend:true,asIs:true,subject:card.subject,body:card.body,revision:3,card:card.card,together:card.together});
  assert.equal(c.notices.at(-1),sent.message);assert.deepEqual(refreshed,['crm','row-1','wi']);
  assert.equal(c.calls.at(-1)[0],'/api/ops-approvals','카드를 닫은 목록을 다시 읽는다');
  assert.doesNotMatch(c.run('opsApprovalsBody()'),/aria-busy="true"/);
  // 중계가 꺼져 나간 것이 없다고 답한 때만 예전처럼 PC에 맡긴다
  send={ok:false,relayOff:true,message:'메일 중계가 꺼져 있어요.'};c=await start();await press(c);
  assert.deepEqual(went(c),['/api/crm/reply-card','/api/website-inquiries/row-1/send-reply','/api/ops-approvals/decide']);
  // 나갔는지 모르면 결정을 남기지 않는다. 서버가 한 말이나 할 일을 그대로 보인다
  send=Object.assign(new Error('메일이 나갔는지 확인하지 못했어요. 글을 고치지 말고 그대로 한 번 더 눌러 주세요.'),{status:502,code:'MAIL_SEND_UNCONFIRMED'});c=await start();await press(c);
  assert.equal(went(c).includes('/api/ops-approvals/decide'),false);assert.equal(c.notices.at(-1),send.message);
  send=new TypeError('Failed to fetch');c=await start();await press(c);
  assert.equal(went(c).includes('/api/ops-approvals/decide'),false);assert.match(c.notices.at(-1),/연결이 끊겨 메일이 나갔는지 확인하지 못했어요/);
  // 답이 비었거나 잘렸거나 로그인 화면이 왔으면(api는 읽지 못한 답을 {}로 준다) 보냈다고 하지 않고, 보낸 뒤에 하는 일도 하지 않는다
  for(const broken of [{},{ok:false},{ok:null,message:'보냈어요'}]){
    send=broken;c=await start();const after=[];c.context.wsOfficeReplySent=id=>after.push(id);await press(c);
    assert.equal(went(c).includes('/api/ops-approvals/decide'),false);assert.match(c.notices.at(-1),/^메일이 나갔는지 확인하지 못했어요\. .*그대로 한 번 더 눌러 주세요/);assert.deepEqual(after,[]);
  }
  // 초안을 읽지 못했거나 그사이 바뀌었으면 아무것도 보내지 않는다
  send=null;read=Object.assign(new Error('이미 보내기로 하신 답장이에요. 결정을 되돌린 뒤 고쳐 주세요.'),{status:409,code:'SYNK_REPLY_CARD_SENDING'});c=await start();await press(c);
  assert.deepEqual(went(c),['/api/crm/reply-card']);assert.equal(c.notices.at(-1),read.message);
  read=new TypeError('Failed to fetch');c=await start();await press(c);
  assert.deepEqual(went(c),['/api/crm/reply-card']);assert.match(c.notices.at(-1),/보내지 않았어요/);
  // 그사이 문의가 바뀌었거나 이미 답한 카드는 PC에도 넘기지 않는다. 넘기면 「다음 PC 동기화에서 실행돼요」라고 말해 놓고 나가지 않는다
  read=Object.assign(new Error('이 초안을 쓴 뒤 문의가 바뀌었거나 이미 답한 문의예요.'),{status:409,code:'SYNK_REPLY_CARD_CHANGED'});c=await start();await press(c);
  assert.deepEqual(went(c),['/api/crm/reply-card']);assert.equal(c.notices.at(-1),read.message);
  // 보내기 직전에 서버가 멈췄으면 결정도 남기지 않고 그 까닭을 보인다
  read=null;send=Object.assign(new Error('보내지 않았어요. 이 초안을 쓴 뒤 이 분이 문의를 더 남기셨어요.'),{status:409,code:'SYNK_REPLY_CARD_NEWS'});c=await start();await press(c);
  assert.equal(went(c).includes('/api/ops-approvals/decide'),false);assert.equal(c.notices.at(-1),send.message);send=null;
  // 읽는 사이 다른 사람으로 로그인했으면 그 사람 이름으로 보내지 않는다. 기다리는 동안 다시 눌러도 한 번이다
  read=null;let go;wait=new Promise(done=>{go=done;});c=await start();
  await press(c);await press(c);
  // 앞 답장이 나가는 동안 누른 다른 카드는 말없이 버리지 않고 알린다
  const told=c.notices.length;await press(c,item().id);assert.deepEqual(c.notices.slice(told),['앞에서 누르신 것을 처리하고 있어요. 끝나면 다시 눌러 주세요.']);
  c.context.state.user={id:'u2',role:'admin'};go();for(let i=0;i<8;i++)await tick();
  assert.deepEqual(went(c),['/api/crm/reply-card']);wait=null;
  // 다른 종류의 카드와 시험 카드는 예전 그대로 결정만 남긴다
  c=await start();await press(c,item().id);assert.deepEqual(went(c),['/api/ops-approvals/decide']);
  const trial=client({reply:async path=>path==='/api/ops-approvals/decide'?{ok:true,decision:{}}:served([inquiry({meta:{daysSinceSent:0,test:true}})])});await trial.load();
  await press(trial);assert.deepEqual(went(trial),['/api/ops-approvals/decide']);
});
