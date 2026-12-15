'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const work=require('../src/solio-chief-mail.cjs');
const progress=require('../src/office-mail-progress.cjs');
const {briefPlan,buildReport}=require('../src/office-mail-brief.cjs');
const now=+new Date(2026,11,16,9,30);
const date=n=>new Date(now+n).toISOString();
const input=(id='01',ts=-5000,extra={})=>({id,sourceId:id,thread:'abc',messageRef:'<'+id+'@example.test>',aligned:true,provider:'gmail',from:'Alice <a@example.test>',folder:'inbox',subject:'일정 문의',original:'가능한 일정을 회신 부탁드립니다.',date:date(ts),...extra});
const reply=(extra={})=>input('02',-4000,{parentRef:'<01@example.test>',folder:'sent',singleTo:true,to:'a@example.test',from:'me@example.test',original:'일정을 확정했습니다.',...extra});
function state(){return {member:'member',department:'company',key:'gmail',work:[]};}
function scan(s,rows,time=now){
  const captured=new Map();
  const r=buildReport(briefPlan('',time),[{originals:true,items:rows}],time,captured,progress.rules(s));
  r.weekScope=true;
  work.update(s,r,captured,true);
  const result=work.project(s,time);
  progress.recommend(s,result.items);
  return result;
}
test('답장의 수신자와 직접 참조한 원문에 한해 제안하며 거절은 근거마다 보존한다',()=>{
  const s=state(),a=input(),b=input('03',-4600),out=reply();
  scan(s,[a,b]);
  const first=scan(s,[a,b,out]);
  assert.equal(first.followups.filter(t=>t.completion).length,1);
  const task=first.followups.find(t=>t.completion);
  assert.equal(task.id,work.identifier(s,a,'답장 필요'));
  assert.equal(task.done,false);
  assert.equal(task.party,'Alice');
  assert.doesNotMatch(JSON.stringify(task),/@example/);
  assert.doesNotMatch(JSON.stringify(task.completion),/example|12월|proof/);
  assert.throws(()=>work.plan(s,{id:task.id,token:'wrong'},now));
  work.plan(s,{id:task.id,token:task.completion.token},now);
  assert.equal(scan(s,[a,b,out]).followups.filter(t=>t.completion).length,0);
  const fresh=reply({sourceId:'05',date:date(-3000)});
  assert.ok(scan(s,[a,b,fresh]).followups.find(t=>t.completion));
  work.setDone(s,task.id,true);work.setDone(s,task.id,false);
  assert.ok(!scan(s,[a,b,fresh]).followups.some(t=>t.completion));
});
test('자동응답, 인용문, 서명, 보류, 다른 대상과 새 수신에서는 제안하지 않는다',()=>{
  const a=input();
  for(const x of [{autoReply:true},{uncertainHtml:true},{original:'> 일정은 내일입니다.'},{original:'감사합니다.'},{original:'Bill Smith.'},{original:'아직 답변이 어렵습니다. 다음 달에 가능합니다.'},{date:a.date},{to:'b@example.test'},{parentRef:''},{parentRef:'<else@example.test>'},{missingContext:true}]){
    const s=state();scan(s,[a]);assert.ok(!scan(s,[a,reply(x)]).followups.some(t=>t.completion),JSON.stringify(x));
  }
  const s=state();scan(s,[a]);scan(s,[a,reply()]);
  assert.ok(!scan(s,[a,reply(),input('04',-2000)]).followups.some(t=>t.completion));
});
test('접수됐다는 단순 인사와 해결됐다는 직접 회신, 별도 처리 업무를 구분한다',()=>{
  const a=input('01',-5000,{original:'포털에 서류를 업로드하고 회신해 주세요.'});
  const s=state();scan(s,[a]);
  for(const original of ['자료 잘 받았습니다.','감사합니다.','안녕하세요.','해결되지 않았습니다.']){
    assert.ok(!scan(s,[a,input('02',-2000,{parentRef:a.messageRef,original})]).followups.some(t=>t.completion));
  }
  const answer=input('02',-2000,{parentRef:a.messageRef,original:'문제가 해결되었습니다.'});
  const next=scan(s,[a,answer]);
  assert.ok(next.followups.some(t=>t.completion&&t.kind==='직접 처리'));
  assert.equal(scan(s,[a,reply()]).followups.find(t=>t.kind==='직접 처리').completion,undefined);
});
test('업무별 기한을 유지하면서 원기한 변경도 기억해 복원. 다시 알림은 마감을 숨기지 않는다',()=>{
  const s=state(),a=input('01',-5000,{original:'12월 18일까지 답장 부탁드립니다.'});
  const {id}=scan(s,[a]).followups[0];
  const save=(field,date)=>work.plan(s,{id,field,date},now);
  for(const d of ['2026-02-29','2026-12-16','2026-14-20','invalid'])assert.throws(()=>save('wake',d));
  save('wake','2026-12-17');
  save('due','2026-12-16');
  const {followups}=scan(s,[a]);
  assert.equal(followups[0].remaining,0);
  assert.deepEqual(work.agenda(followups,now).ids,[id]);
  assert.equal(work.reminders(s,now).today,1);
  assert.equal(work.reminders(s,now),null);
  save('due','');
  assert.equal(s.work[0].due,'2026-12-18');
  assert.deepEqual(work.agenda(work.project(s,now).followups,now).ids,[]);
  const next=now+86400000;
  assert.equal(work.reminders(s,next).wake,1);
  assert.equal(work.reminders(s,next),null);
  save('wake','');
  assert.equal(s.work[0].wake,undefined);
  save('wake','2026-12-19');
  work.setDone(s,id,true);
  assert.throws(()=>save('due','2026-12-21'));
  assert.equal(work.reminders(s,now+3*86400000),null);
});
test('명시적으로 고친 다른 대화 세 건이 일치할 때만 새 메일에 추천하고 사용자가 선택하기 전에는 원래 할 일을 유지한다',()=>{
  const s=state();
  const letter=(id,thread,ts,extra)=>input(id,ts,{thread,...extra});
  for(let i=1;i<=3;i++){
    const x=letter('a'+i,'c'+i,-6000+i);
    scan(s,[x]);
    progress.change(s,s.report.items[0],'direct',now);
    if(i<3)assert.equal(scan(s,[letter('b1','c4',500)],now+1000).items[0].recommendation,undefined);
  }
  const x=letter('d1','c4',2000);
  const result=scan(s,[x],now+3000);
  assert.deepEqual(result.items[0].recommendation,{value:'direct',count:3});
  assert.equal(result.items[0].status,'답장 필요');
  assert.ok(result.followups.some(t=>t.id===work.identifier(s,x,'답장 필요')));
  for(const extra of [{from:'eve@example.test'},{thread:'c2'},{bulk:true},{aligned:false},{original:'긴급! 즉시 회신 부탁드립니다.'},{date:date(-2500)}]){
    assert.equal(scan(s,[{...x,...extra}],now+3000).items[0].recommendation,undefined);
  }
  scan(s,[x],now+3000);progress.change(s,s.report.items[0],'note',now+3000);
  assert.equal(scan(s,[letter('e1','c5',5000)],now+6000).items[0].recommendation,undefined);
  scan(s,[x],now+6000);progress.change(s,s.report.items[0],'auto',now+6000);
  assert.equal(scan(s,[letter('e1','c5',7000)],now+8000).items[0].recommendation.count,3);
});

test('중간 회신과 미래 약속과 단순 접수는 완료 근거가 아니다',()=>{
  const s=state(),a=input();scan(s,[a]);
  for(const original of ['현재 검토 중입니다.','내일 보내드립니다.','준비 중입니다.','오늘 접수했습니다.','We can review it.','추후 답변드립니다.','검토 가능합니다.','내일 가능합니다.','금요일에 발송 가능합니다.','확인 후 전달드립니다.']){
    assert.ok(!scan(s,[a,reply({original})]).followups.some(t=>t.completion),original);
  }
});
test('분류 변경 뒤에도 기한과 재알림을 이어받고 완료 취소시 복구하며 제안은 따로 남기지 않는다',()=>{
  const s=state(),a=input(),{id}=scan(s,[a]).followups[0];
  for(const [field,date] of [['wake','2026-12-17'],['due','2026-12-24']])work.plan(s,{id,field,date},now);
  scan(s,[a,reply()]);
  assert.ok(s.work[0].proposal);
  progress.change(s,{source:a},'direct',now);
  assert.ok(!s.classifications[0].history[0].proposal);
  scan(s,[a]);
  const t=s.work[0];
  assert.equal(t.kind,'직접 처리');assert.equal(t.due,'2026-12-24');assert.equal(t.wake,'2026-12-17');
  work.setDone(s,t.id,true);
  assert.equal(work.reminders(s,now+86400000),null);
  work.setDone(s,t.id,false);
  assert.equal(work.reminders(s,now+86400000).wake,1);
  assert.equal(work.reminders(s,now+86400000),null);
  work.plan(s,{id:t.id,field:'due',date:''},now);
  assert.equal(t.due,'');
});
test('먼저 도착한 추천을 적용해도 나란히 도착한 다른 추천을 유지하며 원래 복수 요청은 추천에서 제외한다',()=>{
  const s=state();
  const learn=thread=>({thread,at:now+1,group:'topic'});
  for(let i=0;i<3;i++)progress.change(s,{source:input('z'+i),learning:learn('t'+i)},'note',now);
  const row={source:input('x'),status:'답장 필요',correction:'auto',learning:learn('m4')};
  const item={...row,source:input('y'),learning:learn('m5')};
  const show=(src=item)=>{
    s.report={weekScope:true,originals:{read:1,total:1},items:[src]};
    const view=[{...item}];progress.recommend(s,view);return view[0].recommendation;
  };
  assert.deepEqual(show(),{value:'note',count:3});
  progress.change(s,row,'note',now+2);
  assert.deepEqual(show(),{value:'note',count:3});
  assert.equal(show({...item,tags:['직접 처리']}),undefined);
});

test('완료된 발송만 근거로 제안하고 이름 구두점과 주소뿐인 표시를 안전하게 처리한다',()=>{
  for(const [from,who] of [['"Kim, Alice" <alice@example.test>','Kim, Alice'],['<alice@example.test>','ali…'],['"alice@example.test" <alice@example.test>','ali…']]){
    const s=state(),a=input('01',-5000,{from,original:'견적서를 회신 부탁드립니다.'});
    const job=scan(s,[a]).followups.find(t=>t.kind==='답장 필요');
    assert.equal(job.party,who);
    for(const original of ['내일 가능합니다.','금요일에 발송 가능합니다.','12월 22일에 진행 가능합니다.']){
      assert.ok(!scan(s,[a,reply({original,to:'alice@example.test'})]).followups.some(t=>t.completion));
    }
    if(who==='Kim, Alice')assert.ok(scan(s,[a,reply({original:'문의하신 자료 보냈습니다.',to:'alice@example.test'})]).followups.some(t=>t.completion));
  }
});
test('이전에 쓴 분류나 자동 분류로 되돌릴 때도 최근 지정일과 해제가 유지된다',()=>{
  for(const value of ['reply','auto']){
    const s=state(),a=input();scan(s,[a]);
    const change=value=>{progress.change(s,{source:a},value,now);scan(s,[a]);};
    change('direct');
    work.plan(s,{id:s.work[0].id,field:'due',date:'2026-12-24'},now);
    work.plan(s,{id:s.work[0].id,field:'wake',date:'2026-12-20'},now);
    change(value);
    assert.equal(s.work[0].due,'2026-12-24');assert.equal(s.work[0].wake,'2026-12-20');
    work.plan(s,{id:s.work[0].id,field:'wake',date:''},now);
    change('direct');assert.equal(s.work[0].wake,undefined);
  }
});

test('표시 이름과 주소가 섞인 여러 수신자와 그룹에서 상대 한 명을 고르지 않는다',()=>{
  const s=state();
  const add=to=>{
    const row=reply({to}),item={...row,status:'후속 연락',tags:[]};
    const captured=new Map([[row.id,[{row,kind:'후속 연락'}]]]);
    work.update(s,{items:[item],originals:{read:1,total:1}},captured,true);
    assert.equal(s.work.length,1);
    assert.doesNotMatch(s.work[0].party,/@|=\?/);
    return s.work[0].party;
  };
  assert.equal(add('"Kim, Alice" <alice@example.test>'),'Kim, Alice');
  for(const to of ['alice@example.test, Bob <bob@example.test>','Bob <bob@example.test>, alice@example.test',
    'alice@example.test; Bob <bob@example.test>','<a@example.test>, <b@example.test>',
    'alice@example.test, bob@example.test','Team: bob@example.test;','n/a','']){
    assert.equal(add(to),'',to);
  }
  assert.equal(add('abc@example.test'),'a…');
  assert.equal(add('=?UTF-8?Q?Kim=2C_Alice?= <alice@example.test>'),'ali…');
  assert.equal(add('"info@example.test" <alice@example.test>'),'ali…');
  assert.equal(add('영업부 <abc@example.test>'),'영업부');
});
