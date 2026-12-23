'use strict';
const test=require('node:test'),eq=require('node:assert/strict');
const A=require('../../experiences/academy-cohort/core.js');
const {intake,read}=require('./intake.cjs');
const {plan,blank}=require('./matching.cjs');
const {daily,verify}=require('./daily.cjs');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {dated,undated}=require('../../experiences/academy-cohort/dated.cjs');
dated();
const now=Date.parse('2027-02-04T12:00:00+09:00');
const one='[사장님1회 사전 신청]\n가능일 2027-02-23,2027-03-02\n업종 카페\n대기 희망\n주간반복업무 private-note\n계정예약기능 없음\n신청경로 기타\n참여조건확인 사장님 실습 최초 참여(처음 참여) 1인 사업자 무료 실습 준비물 참관 및 7일 14일 회신 확인\n제외확인 실명 연락처 고객자료 비밀값 미기재 확인';
const job='[사장님 출강 신청]\n희망일 2027-02-05\n인원 4명\n방식 실시간 온라인 (online)\n먼저 배울 기능 견적서\n함께 배우고 싶은 기능 하루 결산, 직원 교육\n실습 과제 private-note';
function app(id,message=one){
  return {message,email:id+'@example.invalid',responseId:'resp'+id,id,status:'new',revision:1,
    type:'SHIFT · 학교·기업·기관 AI 강의',submittedAt:message===one?'2026-12-20T12:00:00+09:00':'2027-02-01T12:00:00+09:00',
    classification:{isTest:false,category:'shift-lecture'},consent:'위 안내를 읽고, 문의 답변을 위한 개인정보 수집·이용에 동의합니다.'};
}
const controls={feb:'09',people:[],open:false};
const take=(items,opts={})=>intake({now,salt:'a'.repeat(64),items,rows:[],controls,ledger:[],...opts});
test('원문 제외, 같은 응답 재사용, 관리 파일 호환, 테스트와 기한 제외',()=>{
  const i=app('a'),b=take([i]);
  eq.equal(b.merged[0].id,'W001');eq.equal(b.proposals[0].active,false);
  eq.deepEqual(A.load(A.dump(b.merged)),b.merged);
  eq.doesNotMatch(JSON.stringify([b.merged,b.proposals,b.next]),/private-note|example.invalid/);
  eq.deepEqual(take([i],{ledger:b.next}).next,b.next);
  for(const change of [{message:one+'x'},{consent:''},{status:'closed'},{submittedAt:'2026-12-30T18:00:00+09:00'},{classification:{isTest:true}}])
    eq.equal(take([{...i,...change}]).merged.length,0);
  eq.equal(take([i,{...app('b'),email:i.email.toUpperCase()}]).merged.length,0);
  eq.equal(take([i,{...i,id:'p',message:'삭제',classification:{category:'privacy'}}]).merged.length,0);
  eq.equal(take([{...i,email:'changed@example.invalid'}],{ledger:b.next}).merged.length,0);
  eq.equal(take([i],{rows:[{...A.empty(),id:'A001'}]}).merged.length,1);
});
test('예약 전과 당일, 자유 문장에 끼운 기능은 제외',()=>{
  const i=app('b',job);
  eq.equal(read({...i,submittedAt:'2027-01-31T14:00:00Z'},now),undefined);
  eq.equal(take([{...i,message:job.replace('02-05','02-01')}]).merged.length,0);
  const b=take([{...i,message:job+'\n먼저 배울 기능 지원사업'}]);
  eq.equal(b.merged[0].primary,'견적서');eq.equal(b.merged[0].extra.length,2);
  const p=blank();Object.assign(p.instructors[0],{external:true,days:['2027-02-05'],topics:['견적서','직원 교육']});
  eq.match(plan(b,p,'09',now).text,/대표 맞춤 추천.*직원 교육/);
  p.instructors[0].external=false;eq.equal(plan(b,p,'09',now).matches.length,0);
});
function group(){
  const trainer={...A.empty(),id:'T001',state:'확정',verified:true,accepted:true,f9:'가능',f10:'불가'};
  const owners=['취소','확정','확정','대기','대기'].map((state,i)=>({...A.parse(one.split('\n').slice(0,4).join('\n')),id:'A00'+i,state,staff:'후보 A',accepted:i<3,verified:i<3,date:'2027-02-23',dates:['2027-02-23']}));
  const merged=[trainer,...owners],active=new Map(merged.map((r,i)=>[r.id,{enabled:true,pre:true,at:i}]));
  const p=blank();p.instructors[0].days=['2027-02-23'];
  Object.assign(p.instructors[1],{id:trainer.id,topics:['지원사업'],shops:['카페'],days:['2027-02-23']});
  A.dump(merged);
  return {p,b:{merged,active,pending:[],coaching:[]}};
}
test('확정 취소 한 자리에는 동의한 한 명. 참관, 담당과 업종 확인',()=>{
  const {p,b}=group();
  let r=plan(b,p,'09',now);eq.equal(r.drafts.length,1);eq.match(r.drafts[0],/A003/);eq.match(r.matches[0],/업종 경험/);
  p.instructors[0].days=[];eq.equal(plan(b,p,'09',now).matches.length,0);eq.equal(plan(b,p,'09',now).drafts.length,0);
  b.merged[1].state='확정';eq.equal(plan(b,p,'09',now).drafts.length,0);
  b.merged[1].state='취소';b.active.delete('A003');eq.equal(plan(b,p,'09',now).drafts.length,0);
  eq.equal(plan(b,p,'09',Date.parse('2027-04-01')).follow.length,6);
});
test('강사 대기는 시연 순위만 참조하며 9일과 10일은 같은 정원',()=>{
  const {p,b}=group();
  b.merged=b.merged.slice(0,1);
  for(let n=2;n<=4;n++){
    const r={...b.merged[0],state:n===2?'취소':'대기',wait:true,id:'T00'+n};
    b.merged.push(r);b.active.set(r.id,{enabled:true,pre:true,at:n});
  }
  eq.equal(plan(b,p,'09',Date.parse('2027-01-03')).drafts.length,0);
  p.rank=['T004','T003'];
  const result=plan(b,p,'09',Date.parse('2027-01-03'));eq.match(result.drafts[0],/T004/);
  eq.equal(result.counts.filter(x=>x.includes('사장님3회')).length,2);
});
test('같은 날 재실행과 실패 격리, 최신 백업 검사, 동시 실행 잠금',async t=>{
  const base=fs.mkdtempSync(path.join(os.tmpdir(),'academy-'));
  t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
  const file=n=>path.join(base,'자동운영',n);
  fs.mkdirSync(path.join(base,'알림'));
  const original=path.join(base,'알림','수업.json');
  fs.writeFileSync(original,A.dump([]));fs.writeFileSync(path.join(base,'알림','연결.json'),JSON.stringify(controls));
  const inbox={settings:{enabled:true},schedulerEnabled:true,run:{status:'ready',lastCollectionStatus:'ready',lastSuccessAt:new Date(now).toISOString()},items:[app('a')]};
  const run=()=>daily(base,()=>inbox,()=>now);
  await run();await run();eq.ok(verify(base,original,now));
  eq.throws(()=>verify(base,file('통합수업.json'),now));
  eq.throws(()=>verify(base,original,now+1800000));
  eq.equal(A.load(fs.readFileSync(file('통합수업.json'),'utf8')).length,1);
  for(const f of fs.readdirSync(file('')))eq.doesNotMatch(fs.readFileSync(file(f),'utf8'),/private-note|example.invalid/);
  fs.mkdirSync(file('실행중'));await eq.rejects(run());fs.rmdirSync(file('실행중'));
  inbox.run.lastSuccessAt=new Date(now-900000).toISOString();await eq.rejects(run());
  eq.throws(()=>verify(base,original,now));eq.match(fs.readFileSync(file('오늘.txt'),'utf8'),/미확인/);
  eq.equal(fs.readFileSync(original,'utf8'),A.dump([]));
});

test('2월 1회반은 사전 모집과 같은 자리이며 신원, 수업, 시각을 대조한 회신도 검토 전까지 미반영',t=>{
  const later=Date.parse('2027-03-25T01:00:00Z');
  t.mock.timers.enable({apis:['Date'],now:later});
  const i=app('free','[사장님 무료 실습 신청]\n희망 회차 2027-02-23 (화) 14:00~17:00 실시간 온라인\n실습 과제 가상\n무료 실습 확인 첫 참여 1인 사업자, 준비물 확인, 7일과 14일 뒤 회신 동의');
  const first=take([i]);
  eq.equal(first.merged[0].date,'2027-02-23');
  const row={...first.merged[0],verified:true,accepted:true,state:'확정',staff:'후보 A'};
  const opts={now:later,rows:[row],ledger:first.next,controls:{...controls,people:[{...first.proposals[0],active:true}]}};
  const q={...app('q','[수업 복습 문의]\n업무 지원사업\n카페 첫걸음'),submittedAt:'2027-03-04T12:00:00+09:00',email:i.email};
  const r={...q,id:'r',responseId:'r',message:'[수업 성과 회신]\n업무 지원사업\n2027-02-23 7 직접 2 15 5.5'};
  const b=take([i,q,r],opts);
  eq.match(b.coaching[0],/W001 후보 A 업무 지원사업/);
  eq.match(b.coaching[1],/W001 후보 A 결과 대조/);
  eq.deepEqual(b.merged[0].observations,[]);eq.deepEqual(row.observations,[]);
  for(const change of [{email:'new@example.invalid'},{submittedAt:'2027-02-28T11:00:00Z'},
     {message:r.message.replace('직접','미사용')},{message:r.message+'\n원문 노출'},{message:r.message.replace('지원사업','직원 교육')}]){
    eq.doesNotMatch(take([i,{...r,...change}],opts).coaching[0],/W001|원문 노출/);
  }
});
test('9일과 대체일 동시 확정은 관리 장부 입구에서 거부',()=>{
  const rows=['09','10'].map((d,i)=>({...A.empty('사장님3회'),id:'B00'+i,state:'확정',accepted:true,verified:true,
    dates:['2027-02-'+d],date:'2027-02-'+d,staff:'대표'}));
  eq.throws(()=>take([],{rows}),/같은 조/);
});

test('중단된 실행의 오래된 잠금 복구. 본 프로세스가 잡은 새 잠금은 보존',async t=>{
  const base=fs.mkdtempSync(path.join(os.tmpdir(),'academy-pid-'));
  t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
  const lock=path.join(base,'자동운영','실행중'),p=path.join(lock,'pid');
  fs.mkdirSync(lock,{recursive:true});fs.writeFileSync(p,String(process.pid));fs.utimesSync(lock,100,100);
  await eq.rejects(daily(base,()=>null));eq.ok(fs.existsSync(p));
  fs.unlinkSync(p);fs.utimesSync(lock,100,100);
  await eq.rejects(daily(base,()=>null));eq.ok(!fs.existsSync(lock));
});

test('등록된 W001을 다른 응답에 연결해도 원래 장부는 유지',()=>{
  const old=take([app('a')]),i=app('b'),other=take([i]);
  const conflict=take([i],{ledger:old.next,rows:other.merged,controls:{...controls,people:other.proposals}});
  eq.deepEqual(conflict.next,old.next);eq.ok(conflict.pending.length>0);eq.equal(conflict.active.size,0);
});
test('참관이 어려운 첫날 대신 가능한 다음날 추천. 수기 확정도 수업 점검 표시',()=>{
  const {b,p}=group();
  const later='2027-03-02';
  b.merged[4].dates.push(later);
  p.instructors[0].days=[later];
  const trainer={...b.merged[0],id:'T002'};b.merged.push(trainer);b.active.set('T002',{enabled:true});
  Object.assign(p.instructors[2],{id:'T002',topics:['지원사업'],shops:['카페'],days:[later]});
  const r=plan(b,p,'09',now);eq.equal(r.drafts.length,0);eq.match(r.matches[0],/A003.*03-02/);
  b.active.delete('A001');
  eq.match(plan(b,p,'09',Date.parse('2027-02-23')).follow.join('\n'),/연락 보류.*A001 오늘 수업/);
  eq.match(plan(b,p,'09',Date.parse('2027-03-30')).follow.join('\n'),/연락 보류.*A001.*30일 점검/);
});
test('1기 전체 강사 4명과 사장님 18명. 공동 수업을 한 번만 잡고 분반마다 남은 자리 추천',()=>{
const p=blank(),merged=[],active=new Map();
const days=['2027-01-19','2027-01-26',...A.options(A.kinds[1]),...A.options(A.kinds[2])];
const add=r=>{merged.push(r);active.set(r.id,{pre:true,enabled:true,at:merged.length});};
Object.assign(p.instructors[0],{days,topics:['지원사업']});
for(let i=1;i<=4;i++){
 const id='T00'+i;
 add({...A.empty(),id,state:'확정',verified:true,accepted:true,f9:'가능',f10:'가능'});
 Object.assign(p.instructors[i],{id,days,topics:['지원사업'],shops:['카페']});
}
for(let i=0;i<18;i++){
 const kind=A.kinds[i<6?1:2];
 add({...A.empty(kind),id:'W'+String(i+1).padStart(3,'0'),dates:A.options(kind),shop:'카페'});
}
const r=plan({merged,active,pending:[],coaching:[]},p,'09',Date.parse('2027-01-04'));
eq.equal(r.review.length,0);
eq.equal(r.matches.length,18);eq.equal(new Set(r.matches.map(x=>x.slice(0,4))).size,18);
});

test('신청이 없으면 2월 일정 결정은 별도의 개강 준비 한 건',()=>{
  const result=plan(take([]),blank(),'',Date.parse('2026-12-16'));
  eq.equal(result.review.length,0);eq.match(result.text,/신청과 배정 확인 0건\n\n개강 준비 1건/);
});

test('수기 강사와 정상 종료 응답은 재승인 뒤 실습 지도만 가능하고 철회 보류는 제외',()=>{
  const {b,p}=group(),row=b.merged[0]; b.active.delete(row.id);
  const manual=take([],{rows:[row]});b.manualTeachers=manual.manualTeachers;
  eq.equal(plan(b,p,'09',now).matches.length,0);
  p.instructors[1].manualApproved=true;eq.equal(plan(b,p,'09',now).matches.length,1);
  const i={...app('t'),message:'[강사1기 사전 신청]\n가능일 2027-02-09\n업종 기타\n대기 미희망\n2월9일가능 가능\n2월10일대체 불가\n필수일정확인 2027-01-12 첫 수업 참석 필수 확인\n과정조건확인 132만원 유료 과정 2027-01-12 첫 수업 참석 필수 및 12주 제안 일정 채용 배정 미보장 확인\n제외확인 실명 연락처 고객자료 비밀값 미기재 확인'};
  const ctl={...take([i]).proposals[0],id:row.id,active:true};
  const opts={rows:[row],controls:{...controls,people:[ctl]}};
  const closed={...i,status:'closed'};
  const end=take([closed],opts);eq.ok(!end.active.has(row.id));eq.ok(end.manualTeachers.has(row.id));
  const blocked=take([closed,{...app('privacy'),email:i.email,message:'철회',classification:{category:'privacy'}}],opts);
  eq.ok(!blocked.manualTeachers.has(row.id));b.manualTeachers=blocked.manualTeachers;
  eq.equal(plan(b,p,'09',now).matches.length,0);
});

const blankDate=kind=>['['+kind+' 사전 신청]','가능일 일정 확정 전','업종 '+(kind==='강사1기'?'기타':'카페'),'대기 희망','주간반복업무 private-note','신청경로 유튜브',
  {'강사1기':'과정조건확인 132만원 유료 과정 2027년 2월 시작 첫 수업 참석 필수 및 12주 제안 일정 채용 배정 미보장 확인','사장님3회':'참여조건확인 1인 사업자 무료 실습 준비물 참관 및 7일 14일 회신 확인','사장님1회':'참여조건확인 사장님 실습 최초 참여(처음 참여) 1인 사업자 무료 실습 준비물 참관 및 7일 14일 회신 확인'}[kind],
  '제외확인 실명 연락처 고객자료 비밀값 미기재 확인'].join('\n');
test('날짜를 비운 동안 세 과정의 사전 신청을 받고 배정과 정원표는 내지 않는다',t=>{
  undated(t);
  // 12월 30일이 지난 뒤에 낸 신청도 받는다.
  const at='2027-01-10T12:00:00+09:00',items=A.kinds.slice(0,3).map((kind,i)=>({...app('u'+i,blankDate(kind)),submittedAt:at}));
  const first=take(items);
  eq.deepEqual(first.merged.map(r=>[r.kind,r.dates.length,r.date,r.wait]),A.kinds.slice(0,3).map(kind=>[kind,0,'',true]));
  eq.doesNotMatch(JSON.stringify([first.merged,first.proposals,first.next]),/private-note|example.invalid/);
  eq.deepEqual(A.load(A.dump(first.merged)),first.merged);
  const p=blank();Object.assign(p.instructors[0],{days:A.options('사장님1회'),topics:['지원사업']});
  const report=plan(first,p,'',now);
  eq.equal(report.matches.length,0);eq.equal(report.drafts.length,0);eq.deepEqual(report.follow,[]);
  eq.match(report.text,/아직 정해지지 않았습니다/);eq.match(report.text,/사장님1회 정원 12명, 날짜 미정/);
  eq.doesNotMatch(report.text,/2027-0[123]-(?!0?4)|2월 9일/);
  // 확인 글이 다르거나 옛 1월 일정으로 낸 신청은 자동으로 등록하지 않고 까닭을 보인다.
  for(const message of [blankDate('강사1기').replace('2027년 2월 시작','2027-01-12'),blankDate('사장님1회').replace('준비물 참관','참관')])
    eq.equal(take([{...app('x'),message}]).merged.length,0);
  const old=take([app('old')]);eq.equal(old.merged.length,0);
});
test('담당자가 나중에 날짜를 채워도 날짜 없이 낸 신청은 같은 사람으로 이어진다',t=>{
  undated(t);
  const i={...app('later',blankDate('사장님1회')),submittedAt:'2026-12-24T12:00:00+09:00'};
  const first=take([i]);
  dated();
  const row={...first.merged[0],dates:['2027-02-23'],date:'2027-02-23',staff:'후보 A',state:'확정',accepted:true,verified:true};
  const next=take([i],{rows:[row],ledger:first.next,controls:{...controls,people:[{...first.proposals[0],active:true}]}});
  eq.deepEqual(next.pending,[]);eq.equal(next.merged.length,1);eq.equal(next.merged[0].date,'2027-02-23');eq.ok(next.active.has('W001'));
  // 업종이나 과정이 다르면 지금처럼 보류한다.
  const other=take([i],{rows:[{...row,shop:'꽃집'}],ledger:first.next});eq.ok(other.pending.length>0);eq.equal(other.active.size,0);
});
