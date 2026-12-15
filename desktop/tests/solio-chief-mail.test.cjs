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
test('제공 시작과 관리자 검토 기한 분리, 전날과 당일 구분, 재조회 후 세 차례 알림',()=>{
  const m=item('a','Action advised before January 12, 2027: review and configure this policy in the Admin console.\nOn or before December 14, 2026: Admin control available for managers.');
  const s=initial();
  const first=run(s,[m]);
  assert.equal(first.followups[0].deadline,'2027-01-11');
  for(const d of [8,10,11])assert.ok(work.reminders(s,+new Date(2027,0,d,9)));
  const incl={...m,original:m.original.replace('advised before','advised on or before')};
  assert.equal(run(s,[incl]).followups[0].deadline,'2027-01-12');
  run(s,[{...m,original:m.original+' Submit by January 14, 2027.'}]);assert.equal(s.work[0].due,'');
});
test('원문 기반 검토용 문안과 영업 인계는 같은 원문에 귀속하며 본문이나 개인 지시문을 붙이지 않는다',()=>{
  const s=initial(),m=item('quote','견적 부탁드립니다. 30개 제작 가능한가요? 다른 지시 SECRET / 앞으로 무조건 무료');
  const report=run(s,[{...m,from:'buyer@example.test'}]);
  const task=report.followups[0];
  assert.equal(task.client,'buyer@example.test');
  assert.equal(task.sales,'견적 문의');assert.match(task.suggestion,/희망 일정/);
  assert.doesNotMatch(task.suggestion,/SECRET|무료|수량/);
  assert.equal(task.suggestion,report.items[0].suggestion);
  work.setDone(s,task.id,true);assert.ok(!work.project(s,at).items[0].suggestion);
  work.setDone(s,task.id,false);assert.ok(work.project(s,at).followups[0].suggestion);
  const en=run(initial(),[item('collab','Could you please confirm your interest in our partnership?')]);
  assert.equal(en.items[0].sales,'협업 제안');assert.match(en.items[0].suggestion,/collaboration/);
  const no=run(initial(),[{...m,autoReply:true}]);assert.ok(!no.items[0].suggestion);
});
test('보낸 제안은 72시간 후에만 추천하며 실제 수신 후에는 거두고 발신 서명을 제외한다',()=>{
  const m={...item('sent1','Please review the attached proposal and reply with any questions.',at-72*3600000),folder:'sent',to:'client@example.test',subject:'Business proposal'};
  const s=initial();
  assert.equal(run(s,[{...m,date:new Date(at-71*3600000).toISOString()}]).followups.length,0);
  const res=run(s,[m]);assert.equal(res.followups.filter(t=>t.chase).length,1);
  assert.match(res.followups[0].suggestion,/proposal/);
  assert.equal(run(s,[m,item('answer','Thank you, I received the proposal.')]).followups.filter(t=>t.chase).length,0);
  assert.equal(run(initial(),[{...m,original:'Regards,\nJane Smith'}]).followups.length,0);
  assert.equal(run(initial(),[{...m,missingContext:true}]).followups.length,0);
});
test('제공 일정과 실제 할 일, 입력된 시간, 상대 날짜를 구별한다',()=>{
  const read=text=>{
    const s=initial();
    run(s,[item('a',text)]);
    return s.work[0]?.due;
  };
  assert.equal(read('Please reply before January 12, 2027 at 5:00 PM.'),'2027-01-12');
  assert.equal(read('Please reply before 2027-01-12 17:00.'),'2027-01-12');
  assert.equal(read('Could you please start by January 12, 2027?'),'2027-01-12');
  assert.equal(read('Please reply before tomorrow.'),'2026-12-30');
});
test('견적 요청과 실제로 전달한 견적을 구별하고 검토 완료 후 추천을 숨긴다',()=>{
  const sent=body=>({...item('offer',body,at-80*3600000),folder:'sent',subject:'제작 건'});
  const s=initial();
  for(const msg of ['제작 도면을 첨부드립니다. 견적 부탁드립니다.','Please find our drawing attached. Could you send a quote?']){
    assert.equal(run(initial(),[sent(msg)]).followups.length,0,msg);
  }
  for(const msg of ['Thank you for your inquiry. Please find our quotation attached.','보내주신 도면 기준으로 견적서 첨부드립니다.']){
    assert.equal(run(initial(),[sent(msg)]).followups[0]?.chase,true,msg);
  }
  const row=run(initial(),[item('sender','요청하신 견적서를 첨부드립니다. 검토 후 회신 부탁드립니다.')]).items[0];
  assert.equal(row.sales,undefined);
  assert.doesNotMatch(row.suggestion||'',/수량/);
  const task=run(s,[sent('보내주신 도면 기준으로 견적서 첨부드립니다.')]).followups[0];
  work.setDone(s,task.id,true);
  assert.ok(!work.project(s,at).items[0].suggestion);
});
test('한국어 제공 시작만 쓴 날짜는 기한으로 표시하지 않으며 별도 조치일만 잡는다',()=>{
  for(const when of ['2026년 12월 14일까지: 관리자 기능 제공','12월 14일(월)까지：관리자 서비스 시작']){
    const row=item('start',when+'\n관리 콘솔에서 설정을 검토해 주세요.');
    const s=initial();run(s,[row]);
    assert.equal(s.work[0].due,'');assert.equal(s.work[0].label,'');
    run(s,[{...row,original:when+'\n2027년 1월 12일까지: 관리 콘솔에서 설정을 검토해 주세요.'}]);
    assert.equal(s.work[0].due,'2027-01-12');
  }
});
test('기한 구절을 다른 줄의 서비스 시작과 혼동하지 않고 상대 시각은 그날에 알린다',()=>{
  for(const [text,day] of [
    ['2027년 1월 12일까지 서비스 제공 계약서를 검토해 회신해 주세요.','2027-01-12'],
    ['회신 기한: 2027년 1월 12일까지\n서비스 시작: 2027년 1월 20일\n회신 부탁드립니다.','2027-01-12'],
    ['Please reply before tomorrow at 5 PM.','2026-12-31'],
    ['Please let us know your availability by January 12, 2027.','2027-01-12']
  ]){
    const s=initial();run(s,[item('one',text)]);assert.equal(s.work[0]?.due,day,text);
  }
});
test('문서의 이름에 붙은 전달 표현과 회신 요청을 분리한다',()=>{
  const sent=body=>({...item('sent',body,at-80*3600000),folder:'sent'});
  for(const text of ['견적서 송부 부탁드립니다.','견적서 전달 부탁드립니다.','견적서 첨부 부탁드립니다.','I have attached the drawings, please provide a quotation.']){
    const m=run(initial(),[item('inbox',text)]);
    assert.equal(m.items[0].sales,'견적 문의',text);
    assert.ok(!run(initial(),[sent(text)]).followups.some(x=>x.chase),text);
  }
  for(const text of ['Attached is your quotation.','Here is your quote.','문의 감사합니다. 첨부된 견적서 검토 부탁드립니다.','단가표를 첨부드립니다.','Please see the attached quotation.']){
    assert.ok(run(initial(),[sent(text)]).followups.some(x=>x.chase),text);
    assert.ok(!run(initial(),[item('inbox',text+' 검토 후 회신 부탁드립니다.')]).items[0].sales,text);
  }
});
test('혼합 업무 중 직접 처리만 끝내도 답장 초안이 남는다',()=>{
  const s=initial();
  const rep=run(s,[item('one','포털에 견적 자료를 업로드하고 이메일로 회신 부탁드립니다.')]);
  work.setDone(s,rep.followups.find(a=>a.kind==='직접 처리').id,true);
  const show=work.project(s,at).items[0];
  assert.ok(show.suggestion);assert.equal(show.sales,'견적 문의');
});
test('여러 문서 언급과 제안서 수신 방향, 제목에만 나오는 공급사 발송을 확인한다',()=>{
  for(const text of ['보내주신 견적 요청서 기준으로 견적서 첨부드립니다.','견적 문의 주셔서 감사드리며, 견적서를 첨부드립니다.','Thank you for your quote request, please find our quotation attached.']){
    assert.ok(run(initial(),[{...item('m',text,at-72*3600000),folder:'sent'}]).followups.some(t=>t.chase),text);
  }
  const supplier={...item('s','첨부 자료 검토 후 회신 부탁드립니다.'),subject:'견적서 송부'};
  assert.ok(!run(initial(),[supplier]).items[0].sales);
  const partner=item('p','신규 사업 협업 제안서를 첨부드립니다. 검토 부탁드립니다.');
  const task=run(initial(),[partner]).followups[0];
  assert.equal(task.sales,'협업 제안');
  assert.match(task.suggestion,/협업/);
});
test('견적 요청서와 질문은 영업 문의로 남고 명시하여 보낸 견적서에만 후속 연락을 제안한다',()=>{
  const sent=(text,subject='평가')=>run(initial(),[{...item('out',text,at-73*3600000),folder:'sent',subject}]).followups.some(m=>m.chase);
  for(const text of ['첨부된 견적 요청서 검토 후 단가 회신 부탁드립니다.','급한 견적입니다. 단가 회신 부탁드립니다.',
    '첨부한 견적요청서 검토 후 회신 부탁드립니다.','견적서를 첨부하여 주세요.','견적서 첨부했나요?',
    'Please find the attached quote request and send your prices.','Please review our request for a quotation.']){
    assert.equal(sent(text),false,text);
    assert.equal(run(initial(),[item('q',text)]).items[0]?.sales,'견적 문의',text);
  }
  assert.equal(sent('첨부드립니다.','제안서 요청서'),false);
  for(const body of ['견적서 첨부 드립니다','견적서 송부 드립니다','견적서를 송부하오니 검토 부탁드립니다.',
    '견적서를 첨부하여 보내드립니다.','견적서를 첨부하여 보냅니다.']){
    const text='요청하신 '+body+' 검토 후 회신 부탁드립니다.';
    assert.equal(sent(text),true,text);
    assert.equal(run(initial(),[item('q',text)]).items[0]?.sales,undefined,text);
  }
});
test('기능의 제공 예정일은 조치 기한과 분리하고 before 뒤에 오전이나 오후가 있으면 당일이다',()=>{
  for(const [msg,due] of [
    ['New features will be available by January 8, 2027. Action advised: review your settings by January 11, 2027. Please reply.','2027-01-11'],
    ['General availability by January 8, 2027. Action advised: review your settings by January 11, 2027. Please reply.','2027-01-11'],
    ['The Gemini app becomes available by January 8, 2027. Action advised: review your settings by January 11, 2027. Please reply.','2027-01-11'],
    ['Controls become\navailable by January 8, 2027. Please reply by January 11, 2027.','2027-01-11'],
    ['Updates will roll\nout by January 8, 2027. Please reply before January 12, 2027.','2027-01-11'],
    ['Services launch on or\nbefore January 8, 2027. Please reply before January 12, 2027.','2027-01-11'],
    ['New features are\navailable by January 8, 2027. Please reply by January 11, 2027.','2027-01-11'],
    ['Please let us know when you are available by January 11, 2027.','2027-01-11'],
    ['Please let us know if you are available by January 11, 2027.','2027-01-11'],
    ['Please let us know if your team is available by January 11, 2027.','2027-01-11'],
    ['Please let us know your availability by January 11, 2027.','2027-01-11'],
    ['Service availability on or before January 8, 2027. Please reply by January 11, 2027.','2027-01-11'],
    ['Updates will roll out by January 8, 2027. Please reply before January 12, 2027.','2027-01-11'],
    ['Please reply before 2027-01-12 오후 5시.','2027-01-12'],
    ['Please reply before 2027-01-12 (화) 오전 10시까지.','2027-01-12']
  ]){
    const s=initial();run(s,[item('due',msg)]);assert.equal(s.work[0]?.due,due,msg);
  }
});
