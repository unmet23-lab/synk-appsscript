'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const desk=require('../src/office-mail-desk.cjs');
const coach=require('../src/office-mail-coach.cjs');
const {identifier}=require('../src/solio-chief-mail.cjs');
const {packet}=require('../src/office-mail-outbox.cjs');
const at=+new Date(2026,11,16,9),ago=n=>new Date(at-86400000*n).toISOString();
const long={id:'d4a5f168-f989-4c1d-8407-dda45ea14190',thread:'aaa',sourceId:'abc',date:ago(15),subject:'Business proposal',
  original:'Please review the attached proposal and reply with any questions.',folder:'sent',provider:'gmail',from:'me@example.test',address:'me@example.test',
  singleTo:true,to:'buyer@example.test',canOpen:true};
const inbound={...long,id:'b2',sourceId:'def',folder:'inbox',original:'확인했습니다.',date:ago(1),from:long.to,to:long.from};
const groups=(...messages)=>['inbox','sent'].map(folder=>({provider:'gmail',folder,items:messages.filter(m=>m.folder===folder),originals:true}));
test('30일 발신과 같은 대화의 늦은 수신, 재발신, 누락, 기간 경계',()=>{
  const scan=(...r)=>desk.history(groups(...r),at);
  const result=scan(long);
  assert.equal(result.items.length,1);assert.match(result.items[0].suggestion,/proposal/);
  for(const m of [inbound,{...long,date:ago(3),sourceId:'later',id:'d'},{...inbound,date:long.date}]){
    assert.equal(scan(long,m).items.length,0);
  }
  for(const row of [{date:ago(31)},{date:ago(6)},{original:'Regards,\nJ Kim'},{autoReply:true},{missingContext:true},{uncertainHtml:true},{bulk:true}]){
    assert.equal(scan({...long,...row}).items.length,0,JSON.stringify(row));
  }
  assert.equal(scan({...long,date:ago(7)}).items.length,1);
  assert.equal(scan({...long,date:ago(29)}).items.length,1);
  const partial=groups(long);partial[0].error='MAIL_NETWORK';
  assert.deepEqual(desk.history(partial,at),{partial:true,items:[]});
});
test('장기 목록은 7일 수치 및 서버 전달과 분리하고 완료한 원문은 제외한다',async()=>{
  const state={member:'m',department:'d',key:'k',on:true,work:[]};
  const report={at,items:[],weekScope:true,originals:{read:0,total:0}};
  let calls=0;
  const scope={singleGmail:true,collect:async plan=>{
    calls++;assert.equal(plan.mode,'history');assert.equal(plan.after,'2026-11-17');assert.equal(plan.before,'2026-12-10');return groups(long);
  }};
  const input=groups();input.fileCheck=true;
  desk.apply(state,await desk.analyze(scope,state,report,input,at,()=>{}));
  assert.equal(calls,1);assert.deepEqual(report.items,[]);assert.deepEqual(state.work,[]);
  const visible=desk.view(state,[],{});
  assert.equal(visible.longWait.items.length,1);
  assert.ok(!JSON.stringify(visible).includes('sourceId'));
  const token=packet('a'.repeat(64),'b'.repeat(64),state,at);
  assert.deepEqual(token.jobs,[]);assert.doesNotMatch(JSON.stringify(token),/proposal|buyer|example/);
  state.work.push({id:identifier(state,long,'후속 연락'),done:true});
  assert.deepEqual(desk.view(state,[],{}).longWait.items,[]);
  await desk.analyze(scope,state,report,groups(),at,()=>{});
  assert.equal(calls,1);
  scope.collect=async()=>{throw Error('quota');};
  assert.equal((await desk.analyze(scope,state,report,input,at,()=>{})).longWait.partial,true);
});
function conversation(thread){
  return [{...inbound,id:thread+'a',thread,date:ago(4),sourceId:thread+'a'},
    {...long,id:thread+'b',thread,date:ago(3),sourceId:thread+'b',original:'문의하신 일정과 수량을 확인해 드릴게요.\n감사합니다.\n테스트 123456'}];
}
test('서로 다른 정상 답장에서만 처리 순서와 어투를 학습하고 원문과 수치를 복사하지 않는다',()=>{
  const rows=['a','b','c'].flatMap(conversation);
  const p=coach.profile(groups(...rows));
  assert.equal(p.samples,3);assert.doesNotMatch(JSON.stringify(p),/테스트|123456|example|드릴게요/);
  assert.match(coach.adapt(p,'안녕하세요.\n문의해 주셔서 감사합니다.\n희망 수량과 일정을 알려주실 수 있을까요?'),/일정과 수량을/);
  assert.equal(coach.adapt(p,'Thanks.'),'');
  for(const update of [{thread:'a'},{autoReply:true},{bulk:true},{original:'감사합니다.\n서명'},{original:'> 일정과 수량을 확인해 드릴게요.'},{from:'other@example.test'}]){
    assert.equal(coach.profile(groups(...rows.slice(0,5),{...rows[5],...update})),null);
  }
});
test('실제 비서의 검토 결과, 금액 확정과 고객등록 없음',()=>{
  const q=coach.prepare('quote',{subject:'추가 문의',body:'도면 번호 ABC-24로 시제품 10개 추가 제작이 가능한가요?'});
  assert.match(q.facts.join(' '),/ABC-24/);assert.doesNotMatch(q.draft,/도면 번호.*알려|가능합니다/);
  const o=coach.prepare('order',{subject:'주문',body:'딸기 케이크 1호 2개 주문 가능한가요?'});
  assert.match(o.facts.join(' '),/딸기 케이크.*1호.*2개/);assert.doesNotMatch(o.draft,/크기|수량|종류/);
  assert.ok(!coach.prepare('order',{subject:'취소',body:'주문 취소할게요.'}));
});

test('윈도우 줄 끝과 따옴표 표시 이름을 구분하고 불완전한 보고는 학습하지 않는다',()=>{
  const mail=['a','b','c'].flatMap(conversation).map(m=>m.folder==='sent'?{...m,
    from:'"Kim, J." <me@example.test>',to:'"buyer@example.test" <buyer@example.test>',
    original:'안녕하세요\r\n문의하신 일정과 수량을 확인해 드릴게요.\r\n감사합니다.'}:m);
  const data=groups(...mail);
  assert.equal(coach.profile(data).noHello,false);
  assert.equal(coach.profile([...data,{error:'MAIL_NETWORK'}]),null);
  assert.equal(coach.profile([...data,{items:[]}]),null);
  mail[1].to+=", other@example.test";
  assert.equal(coach.profile(groups(...mail)),null);
});
test('거부와 취소는 제목도 확인하고 정책 질문과 정중한 표현은 허용한다',()=>{
  for(const subject of ['딸기 케이크 1호 2개 주문 취소 및 환불 요청','취소해 주세요','연락하지 말아 주세요','수신 거부','Refund request']){
    assert.equal(coach.prepare('order',{subject,body:'확인 부탁드립니다.'}),null);
  }
  for(const body of ['견적 나오면 연락 주실 때 말씀 부탁드립니다','환불 규정 알려주시면 주문하겠습니다']){
    assert.ok(coach.prepare('order',{body,subject:'주문 문의'}));
  }
});
test('영업 비서 엔진의 실제 초안만 전달하고 가격과 등록을 확정하지 않는다',()=>{
  const inquiry={subject:'문의',body:'안녕하세요. 견적 문의드립니다.'};
  const r=coach.prepare('quote',Object.freeze(inquiry));
  assert.match(r.draft,/견적을 확인해 안내드릴게요/);
  const priced=coach.prepare('quote',{...inquiry,body:'시제품 10개 견적 단가 10,000원 가능한가요?'});
  for(const v of [r,priced]){
    assert.deepEqual(Object.keys(v).sort(),['checks','draft','facts']);
    assert.doesNotMatch(v.draft,/10,000|원입니다|확정|입금|등록했/);
  }
});

test('전화 미연결 설명과 명시적인 연락 금지를 구분하고 환불 문의에는 주문을 확정하지 않는다',()=>{
  const check=body=>coach.prepare('order',{subject:'문의',body,date:''});
  for(const text of ['전화드렸는데 연락이 닿지 않아 문의드립니다.','매장에 연락이 되지 않아 메일 남깁니다.','연락 주세요. 일정이 맞지 않으면 다음에 주문할게요.','연락 주실 때 말씀 부탁드립니다.'])assert.ok(check(text),text);
  for(const text of ['어제 주문건 환불 규정대로 처리 부탁드립니다','환불 절차 안내 부탁드립니다.','Order canceled','Order cancelled','canceling this order','연락 주지 마세요','연락을 원하지 않습니다.'])assert.equal(check(text),null,text);
  for(const text of ['취소 및 환불 규정','취소 가능한가요? 주문하려고요','환불 가능한가요?'])assert.doesNotMatch(check(text).draft,/주문|결제|접수/);
});
