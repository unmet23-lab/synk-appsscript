'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const work=require('../src/solio-chief-mail.cjs');
const {buildReport,briefPlan}=require('../src/office-mail-brief.cjs');
const at=+new Date(2026,11,30,10);
const plan=briefPlan('',at);
const item=(sourceId,original,date=at-3600000)=>({id:randomUUID(),date:new Date(date).toISOString(),sourceId,provider:'gmail',
  thread:'ab55',folder:'inbox',subject:'요청',original,canOpen:true});
const report=(items,bag)=>buildReport(plan,[{items,originals:true}],at,bag);
const initial=()=>({member:'one',department:'sample',key:'test',work:[]});
function run(state,items,add=true){
  const bag=new Map();
  work.update(state,report(items,bag),bag,add);
  return work.project(state,at);
}
test('구판 보고는 일반 최근 7일만 승계하며 완료키는 연결과 부서에 귀속된다',()=>{
  const old=report([item('one','Please reply.')]);
  const restore=(attrs={})=>work.restore({...initial(),work:undefined,report:structuredClone(old),...attrs},plan.period);
  const s=restore(),id=s.work[0].id;
  assert.equal(restore().work[0].id,id);
  for(const attrs of [{member:'two'},{department:'other'},{key:'other'}])assert.notEqual(restore(attrs).work[0].id,id);
  assert.equal(restore({report:{...old,title:'답장 필요'}}).work.length,0);
  work.setDone(s,id,true);
  const result=run(s,[item('one','Please reply.')]);
  assert.equal(result.items[0].status,'처리');
  assert.equal(result.followups.length,1);
  assert.equal(result.followups[0].done,true);
  assert.equal(run(s,[item('two','Please reply.')],false).followups.length,1);
  assert.equal(run(s,[item('two','Please reply.')]).followups.filter(t=>!t.done).length,1);
});
test('한 대화의 직접 작업과 다른 원문의 답장을 각각 원래 메일에 연결한다',()=>{
  const s=initial();
  const next=item('new','Please reply by Jan 2, 2027.');
  const prev=item('old','포털에 서류를 내일까지 업로드해 주세요.',at-7200000);
  run(s,[prev,next]);
  assert.deepEqual(s.work.map(w=>[w.kind,w.source.sourceId,w.due]),[['답장 필요','new','2027-01-02'],['직접 처리','old','2026-12-31']]);
  work.setDone(s,s.work[0].id,true);
  assert.equal(run(s,[prev,next]).items[0].status,'직접 처리');
  assert.deepEqual(work.reminders(s,at),{today:0,tomorrow:1,three:0});
  assert.equal(work.reminders(s,at),null);
  run(s,[item('third','Please reply by today.')]);
  assert.deepEqual(work.reminders(s,at),{today:1,tomorrow:0,three:0});
});
test('명시된 기한만 알리며 연말과 윤년, 잘못된 날짜, 회의일과 복수 날짜를 구분한다',()=>{
  for(const [body,expected] of [
    ['1월 2일까지 회신 부탁드립니다.','2027-01-02'],
    ['오늘 오후 3시까지 회신 부탁드립니다.','2026-12-30'],
    ['모레까지 회신 부탁드립니다.','2027-01-01'],
    ['Please reply by 2027-02-29.',''],['Please reply by 2028-02-29.','2028-02-29'],
    ['1월 5일 회의에서 만나요. 회신 부탁드립니다.',''],
    ['1월 5일까지 또는 1월 7일까지 회신 부탁드립니다.',''],
    ['Please reply by December 31, 2026.','2026-12-31']
  ]){
    const s=initial();run(s,[item('data',body)]);
    assert.equal(s.work[0]?.due,expected,body);
  }
});
test('시험 제목은 명시된 코드만 분리하고 같은 대화의 일반 질문을 보존한다',()=>{
  const s=initial(),testItem=item('one','Please reply.');
  testItem.subject='Fwd: Re: [SOLIO TEST B123456] test';
  const result=run(s,[testItem,item('two','Please reply.')]);
  assert.equal(result.items.length,2);
  assert.equal(result.followups.length,1);
  assert.equal(s.work[0].source.sourceId,'two');
});

test('연초에 쓴 연말 마감과 한 일만 완료한 복합 요청의 표시 기한',()=>{
  assert.equal(work.calendar('11월 30일',new Date(2027,1,10)),'2027-11-30');
  const s=initial(),m=item('one','1월 2일 오후까지 포털에 파일을 업로드하고 회신해 주세요.');
  const before=run(s,[m]);
  assert.match(before.items[0].deadline,/1월 2일/);
  work.setDone(s,s.work.find(t=>t.kind==='답장 필요').id,true);
  const after=run(s,[m]);
  assert.equal(after.items[0].status,'직접 처리');
  assert.equal(after.items[0].deadline,before.items[0].deadline);
  assert.equal(after.followups.find(t=>!t.done).deadline,before.items[0].deadline);
});

test('알림 오류로 본래의 조회 오류를 덮지 않고 연결 저장소가 깨져도 사용자 기록을 지운다',async()=>{
  const brief=require('../src/office-mail-brief-service.cjs');
  let first=true,saved=null;
  const ctx={dept:{id:'ops001'},member:'member',now:()=>at,current:()=>true,mailBrief:async()=>{
    const code=first?'AUTH_CHANGED':'MAIL_STORAGE';
    first=false;throw Object.assign(Error(code),{code});
  }};
  const repo={list:async()=>({brief:'broken',keep:1}),line:fn=>fn(),saveList:async v=>{saved=v;}};
  await assert.rejects(brief.due(ctx,repo),{code:'AUTH_CHANGED'});
  assert.ok((await brief.perform(ctx,repo,{action:'mail-brief-clear',args:{}})).ok);
  assert.deepEqual(saved,{keep:1});
  ctx.current=()=>false;saved=null;
  await assert.rejects(brief.perform(ctx,repo,{action:'mail-brief-clear',args:{}}),{code:'AUTH_CHANGED'});
  assert.equal(saved,null);
});
test('저장 한도를 넘으면 기존 보고와 업무를 덮어쓰지 않는다',async()=>{
  const brief=require('../src/office-mail-brief-service.cjs');
  const list={brief:'saved'};
  const ctx={dept:{id:'ops002'},member:'member',now:()=>at,current:()=>true,mailBrief:async()=>({
    current:()=>true,connected:true,key:'key',secrets:{available:()=>true,
      encrypt:()=>Buffer.alloc(31*1024*1024),decrypt:()=>JSON.stringify({member:'member',key:'key',department:'ops002',work:[],on:true})}
  })};
  let saved=false;
  const repo={list:async()=>list,line:fn=>fn(),saveList:async()=>{saved=true;}};
  await assert.rejects(brief.perform(ctx,repo,{action:'mail-brief-schedule',args:{on:false}}),{code:'MAIL_STORAGE'});
  assert.equal(list.brief,'saved');assert.equal(saved,false);
});

test('이전 보고의 합친 꼬리표를 다른 원문에 연결하지 않고 새 일반 보고에서 한 번만 승계한다',()=>{
  const ask=item('later','Please reply.'),earlier=item('earlier','1월 2일까지 포털에 서류를 업로드해 주세요.',at-7200000);
  const old=report([ask,earlier]);
  assert.deepEqual(old.items[0].tags,['직접 처리']);
  const state=work.restore({...initial(),work:undefined,report:old},plan.period);
  assert.deepEqual(state.work.map(i=>[i.kind,i.source.sourceId,i.due]),[['답장 필요','later','']]);
  run(state,[ask,earlier]);
  assert.deepEqual(state.work.map(i=>[i.kind,i.source.sourceId,i.due]),[['답장 필요','later',''],['직접 처리','earlier','2027-01-02']]);
  const both=report([item('both','포털에 서류를 업로드하고 회신해 주세요.')]);
  assert.equal(work.restore({...initial(),work:undefined,report:both},plan.period).work.length,2);
});
test('여러 시각을 제시하거나 입금일을 말하면 확정일 알림으로 만들지 않는다',()=>{
  for(const body of ['1월 5일 오후 3시까지 또는 1월 7일 오후 5시까지 회신 부탁드립니다.',
    '잔금일까지 회신 바랍니다.','입금일 오후 5시까지 회신해 주세요.','오늘까지 또는 내일 오후 3시까지 회신 부탁드립니다.']){
    const s=initial();run(s,[item('data',body)]);
    assert.equal(s.work[0]?.due,'',body);
  }
});
test('답장 대조가 덜 끝나면 기존 할 일을 유지하고 새 답장 후보는 확정하지 않는다',()=>{
  const s=initial(),bag=new Map(),first=item('first','Please reply.');
  run(s,[first]);
  const next=item('next','Please reply by tomorrow.');
  const partial=buildReport(plan,[{provider:'gmail',items:[first,next],originals:true},{provider:'gmail',folder:'sent',items:[],error:'MAIL_LIMIT'}],at,bag);
  work.update(s,partial,bag,true);
  assert.equal(s.work.length,1);assert.equal(s.work[0].source.sourceId,'first');
  assert.equal(work.project(s,at).items[0].status,'판단 보류');
  run(s,[first,next]);assert.equal(s.work.length,2);
  const testMail=item('trial','Urgent! Please reply.');
  testMail.subject='Re: [솔리오 시험 781X9] 긴급 회신 부탁드립니다';
  for(const mode of ['urgent','reply'])assert.equal(buildReport({...plan,mode},[{provider:'gmail',items:[testMail],originals:true}],at).items.length,0);
});
