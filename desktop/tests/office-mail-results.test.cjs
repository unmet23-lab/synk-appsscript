'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const api=require('../src/office-mail-results.cjs');
const progress=require('../src/office-mail-progress.cjs');
const work=require('../src/solio-chief-mail.cjs');
const at=Date.UTC(2026,11,16,5);
function msg(n,extra={}){
  return {provider:'gmail',folder:'inbox',from:'다온 <Kim@example.org>',subject:'제작 문의 '+n,
    id:randomUUID(),sourceId:'a'+n,thread:'t'+n,original:'서류를 첨부해 주세요.',
    date:new Date(at-3600000+n*1000).toISOString(),...extra};
}
function fixture(rows,own=['me@example.org']){
  const state={member:'member',department:'dept',key:'scope',work:[],
    report:{at,period:'this week',weekScope:true,items:rows.map(m=>({
      id:m.id,source:{provider:m.provider,sourceId:m.sourceId},subject:m.subject,date:m.date,
      status:'참고',party:m.folder==='sent'?m.to:m.from})),originals:{total:rows.length,read:rows.length}}};
  const capture=()=>api.capture(state,[{items:rows}],at,own);
  capture();
  return {state,capture,view:()=>api.view(state,work.project(state,at),at)};
}
test('이름과 제목이 달라도 단일 주소가 같을 때만 묶고 전체 메일 건수를 보존한다',()=>{
  const a=msg(1),b=msg(2,{folder:'sent',to:'다른 이름 <Kim@EXAMPLE.org>'});
  const {view,state}=fixture([a,b,msg(3,{from:'다온 <Kim+b@example.org>'}),msg(4,{from:'kim@example.org'})]);
  assert.deepEqual(view().contacts,[{party:a.from,ids:[a.id,b.id]}]);
  assert.equal(state.report.items.length,4);
  assert.equal(state.work.length,0);
});
test('내 주소, 별칭, 중복 헤더, 대량 발송, 참조가 불분명한 상대방은 묶지 않는다',()=>{
  for(const from of ['no-reply@x.org','notifications@x.org','support@x.org','me@example.org','두명 <a@x.org>,b@x.org','a@x.org;bad','a@x.org\nb@x.org']){
    assert.deepEqual(fixture([msg(1,{from}),msg(2,{from})]).view().contacts,[],from);
  }
  for(const over of [{replyTo:'other@example.org'},{original:''},{autoReply:true},{bulk:true},{missingContext:true},{uncertainHtml:true},{subject:'[솔리오 시험 F12345] 상담'}]){
    assert.deepEqual(fixture([msg(1),msg(2,over)]).view().contacts,[]);
  }
});
function verification(over={},more=[]){
  const first=msg(1,{subject:'신청번호 ABC123',thread:'apply'});
  const later=msg(2,{subject:first.subject,thread:first.thread,original:'정상적으로 접수되었습니다.',...over});
  const f=fixture([first,later,...more]);
  const task={id:randomUUID(),source:f.state.report.items[0].source,kind:'직접 처리',date:first.date,subject:first.subject,done:false};
  f.state.work.push(task,{...task,id:randomUUID(),kind:'답장 필요'});f.capture();
  return {...f,task,later};
}
test('확인 메일은 근거만 제안한다. 직접 처리와 답장을 구분해 지정한 일만 완료하고 되돌린다',()=>{
  const {task,state,view,later}=verification();
  const {proof}=view().checks[0];
  assert.ok(proof);assert.equal(task.done,false);
  assert.equal(api.resolve(state,proof.id).sourceId,later.sourceId);
  assert.doesNotMatch(JSON.stringify(proof),/sourceId|정상적으로|ABC123|@/);
  assert.throws(()=>api.mark(state,state.work[1].id,'site',at));
  assert.throws(()=>api.mark(state,task.id,'https://example.org/',at));
  api.mark(state,task.id,'site',at);
  assert.equal(view().checks[0].method,'site');
  assert.equal(state.work[1].done,false);
  assert.equal(api.resolve(state,proof.id),null);
  work.setDone(state,task.id,false);api.clearMark(state,task.id);
  assert.equal(view().checks[0].method,undefined);
  assert.equal(work.counts(state,at).open,2);
});
test('다른 요청 번호, 유사 주소, 중간 요청과 부정문 및 불완전한 결과는 확인으로 제안하지 않는다',()=>{
  for(const over of [{subject:'신청번호 XYZ123'},{subject:'신청번호 ABC123, 신청번호 XYZ123'},
    {from:'Kim@example.org.test'},{thread:'another'},{autoReply:true},{date:new Date(at-3600000).toISOString()},
    {original:'접수되었습니다. 그러나 오류가 있습니다.'},{original:'처리 예정입니다.'},{original:'> 접수되었습니다.'}]){
    assert.equal(verification(over).view().checks[0].proof,undefined,JSON.stringify(over));
  }
  const m=msg(3,{thread:'apply',date:new Date(at-3598500).toISOString()});
  assert.equal(verification({},[m]).view().checks[0].proof,undefined);
  const {view,state}=verification();state.report.partial=true;
  assert.equal(view().checks[0].proof,undefined);
});
test('주간 보완, 교정, 원문 읽기 실패와 측정 시간을 구분한다',()=>{
  const {state,view,capture}=fixture([msg(1),msg(2)]);
  let items=state.report.items;
  state.work.push({id:randomUUID(),source:items[1].source,kind:'직접 처리',date:items[1].date,subject:'확인',done:false});
  progress.change(state,items[0],'reply',at);
  progress.change(state,items[0],'direct',at);
  progress.change(state,items[1],'note',at);
  assert.equal(view().evaluation.missed,1);
  assert.equal(view().evaluation.corrected,1);
  progress.change(state,items[0],'auto',at);
  assert.equal(view().evaluation.missed,0);
  assert.throws(()=>api.measure(state,10,null,at));
  api.measure(state,40,60,at);
  assert.equal(view().evaluation.assisted,60);
  state.report.partial=true;state.report.originals.read=1;
  assert.equal(view().evaluation.unread,1);
  assert.equal(view().evaluation.manual,null);
  assert.equal(view().evaluation.partial,true);
  assert.throws(()=>api.measure(state,30,25,at));
  state.report.period='new week';state.report.partial=false;state.report.originals.read=2;capture();
  assert.equal(view().evaluation.manual,null);
});

test('같은 기간에 수신이 늘어도 실측을 유지하고 할 일이 원래 없는 참고 복원은 교정에서 뺀다',()=>{
  const rows=[msg(1)],{view,capture,state}=fixture(rows);
  const [item]=state.report.items;
  progress.change(state,item,'reply',at);
  progress.change(state,item,'note',at);
  assert.equal(view().evaluation.corrected,0);
  api.measure(state,30,15,at);
  rows.push(msg(2));capture();
  assert.equal(view().evaluation.assisted,15);
});
test('회사명과 소속의 괄호를 허용하고 메일에 표시된 내 주소는 제외한다',()=>{
  const rows=[msg(1,{from:'(주)다온 <Kim@example.org>'}),msg(2,{from:'다온(영업팀) <Kim@example.org>'})];
  const {view,capture}=fixture(rows,[]);
  assert.equal(view().contacts.length,1);
  rows[0].address='kim@example.org';capture();
  assert.equal(view().contacts.length,0);
});
test('번호 표기로 쓴 No.는 부정문과 다르고 일반 단어의 앞부분은 번호가 아니다',()=>{
  assert.ok(verification({subject:'신청 No. ABC123',original:'신청 No. ABC123\n정상적으로 접수되었습니다.'}).view().checks[0].proof);
  assert.equal(verification({subject:'신청 No. ABC123',original:'No further action.\n정상적으로 접수되었습니다.'}).view().checks[0].proof,undefined);
  for(const subject of ['Order notification','Order notice123','request identity123','신청번호 ABC']){
    const a=msg(1,{subject}),b=msg(2,{subject,thread:a.thread,original:'Your request has been completed.'});
    const {view,state,capture}=fixture([a,b]);
    state.work.push({id:randomUUID(),source:state.report.items[0].source,kind:'직접 처리',subject,done:false});
    capture();assert.equal(view().checks[0].proof,undefined,subject);
  }
});

test('붙여 쓴 숫자와 번호 뒤 구분 기호가 있는 처리 통지도 확인할 수 있다',()=>{
  for(const identifier of ['요청번호 ABC123:', '신청번호 ABC123 - ','신청번호 ABC123-','접수 No. ABC123:']){
    assert.ok(verification({original:identifier+' 정상적으로 접수되었습니다.'}).view().checks[0].proof,identifier);
  }
  for(const subject of ['신청 ID12345','접수 No2024001','주문번호 NO-202601']){
    const first=msg(1,{subject});
    const second=msg(2,{subject,thread:first.thread,original:subject+': 정상적으로 접수되었습니다.'});
    const {view,state,capture}=fixture([first,second]);
    state.work.push({id:randomUUID(),source:state.report.items[0].source,kind:'직접 처리',subject,done:false});
    capture();assert.ok(view().checks[0].proof,subject);
  }
});
