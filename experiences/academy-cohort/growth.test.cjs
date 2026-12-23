'use strict';
const test=require('node:test'),eq=require('node:assert/strict');
const G=require('./growth.js'),A=require('./core.js'),R=require('../../tools/academy-cohort/recruit.cjs');
const {intake}=require('../../tools/academy-cohort/intake.cjs');
const {dated,undated}=require('./dated.cjs');
dated();
const now=Date.parse('2026-12-21T18:00+09:00');
const [a,b]=G.slots.map(s=>s.code);
function form(k,codes,source='인스타그램'){
  return {message:['[강사1기 사전 신청]','가능일 2027-02-09','업종 기타','대기 미희망','대상업무 private','2월9일가능 가능','2월10일대체 불가',
    ...(codes.length?['시연희망 '+codes.join(',')]:[]),'신청경로 '+source,'필수일정확인 2027-01-12 첫 수업 참석 필수 확인',
    '과정조건확인 132만원 유료 과정 2027-01-12 첫 수업 참석 필수 및 12주 제안 일정 채용 배정 미보장 확인','제외확인 실명 연락처 고객자료 비밀값 미기재 확인'].join('\n'),
    submittedAt:'2026-12-18T16:10+09:00',revision:1,type:'SHIFT · 학교·기업·기관 AI 강의',consent:'위 안내를 읽고, 문의 답변을 위한 개인정보 수집·이용에 동의합니다.',
    email:k+'@example.invalid',status:'new',responseId:'ref'+k,id:'id'+k,classification:{isTest:false,category:'shift-lecture'}};
}
const batch=items=>intake({now,salt:'a'.repeat(64),items,rows:[],controls:{open:false,people:[],feb:''},ledger:[]});
const pair={a:[a,b],b:[a,b],held:[]};
test('두 평가자의 교집합과 신청 시각을 대조하고 한 분당 한 시각만 제안한다',()=>{
 const x=batch([form(1,[a,b]),form(2,[a]),form(3,[],'지인 소개'),form(4,[a],'private')]);
 const r=R.report(x,pair,now);
 eq.deepEqual(r.schedule.pairs,[{id:'W002',code:a},{id:'W001',code:b}]);
 eq.equal(r.summary[0].gap,2);eq.equal(r.summary[0].byChannel[0].count,2);
 eq.doesNotMatch(r.text,/private|@|example.invalid/);
 eq.equal(R.report(x,{...pair,b:[a]},now).schedule.pairs.length,1);
 eq.equal(R.report(x,{...pair,b:[]},now).schedule.pairs.length,0);
 eq.equal(R.report(x,pair,G.slots[0].at).schedule.pairs[0].code,b);
 eq.equal(R.report(x,pair,G.slots[1].at).schedule.pairs.length,0);
});
test('약속한 시각은 잠그며 후보가 빠지거나 두 평가자의 시간이 바뀌어도 풀지 않는다',()=>{
 const x=batch([form(1,[a,b]),form(2,[a])]);
 const p={...pair,held:[{id:'W001',code:a}]};
 eq.equal(R.report(x,p,now).schedule.pairs.length,0);
 const miss=R.report(x,{...p,held:[{id:'A056',code:a}]},now);
 eq.equal(miss.schedule.pairs[0].code,b);eq.equal(miss.schedule.warnings.length,1);
 eq.throws(()=>G.setPanel(G.blank(),{...pair,held:[{id:'W001',code:a},{id:'W002',code:a}]}));
 eq.throws(()=>G.panel({...pair,b:['x']}));eq.throws(()=>G.panel({...pair,name:'private'}));
});
test('마감 경계에서 목표와 등록을 나눈다. 취소, 중복, 시험, 미확인과 철회를 제외한다',()=>{
 const x=batch([form(1,[a]),form(2,[a]),{...form(3,[b]),classification:{isTest:true}},{...form(4,[b]),status:'closed'},form(5,[b]),form(5,[b])]);
 x.merged[0].state='취소';const p=x.merged[1];p.state='확정';p.accepted=p.verified=true;
 const r=d=>R.report(x,pair,Date.parse('2026-12-'+d+'+09:00')).summary[0];
 eq.equal(r('23T23:59').count,1);eq.equal(r('24T00:00').target,12);
 eq.equal(r('27T17:59').gap,11);eq.equal(r('27T18:00').gap,3);eq.equal(r('27T18:00').registered,1);
 eq.equal(R.report(x,pair,now).schedule.pairs.length,0);
});
test('기존 경로는 보존하고 깨진 시각과 과거 시각은 제안하지 않는다',()=>{
 for(const options of [[],[a,a],['abc'],[a,b]]){
   const msg=form('p',options,'SNS와 커뮤니티').message;
   const x=R.details({kind:'강사1기',f9:'가능',f10:'불가'},msg,G.slots[0].at);
   eq.deepEqual(x,{source:'SNS와 커뮤니티',options:[]});
 }
 for(const [kind,extra] of [['사장님1회',''],['사장님3회','필수\n']]){
   eq.equal(R.details({kind},'신청경로 유튜브\n'+extra+'확인\n제외',now).source,'유튜브');
 }
});
const teacher={...A.empty(),id:'W001',f9:'가능',f10:'가능',state:'확정',accepted:true,verified:true};
const week={id:'W001',week:1,attendance:'출석',task:'제출',topic:1,explain:0,incident:null,result:'도움 필요'};
test('12주 기록을 다시 열고 미측정과 0점, 과목별 마지막 연습을 구분한다',()=>{
 let book=G.blank();
 for(let i=1;i<=12;i++)book=G.setWeek(book,[teacher],{...week,week:i,explain:(i-1)*8});
 const text=G.summary(G.load(G.dump(book)),[teacher],teacher.id);
 eq.match(text,/1주 0점 → 12주 88점/);eq.match(text,/돌발 대응 미측정/);eq.match(text,/다음 연습   지원사업/);
 book=G.setWeek(book,[teacher],{...week,week:12,result:'혼자 지도'});
 eq.equal(book.weeks.length,12);eq.match(G.summary(book,[teacher],teacher.id),/과목 1\/10/);
 for(const change of [{explain:101},{week:0},{task:'제외'},{who:'private'},{topic:10}])eq.throws(()=>G.setWeek(book,[teacher],{...week,...change}));
 eq.throws(()=>G.load('{"version":1}'));eq.throws(()=>G.load(JSON.stringify({...book,extra:'x'})));eq.equal(G.flags(book,[]).length,1);
});
test('강사별 학생의 독립 수행과 7일 회신 분모를 분리하고 반 변경, 취소, 미도래를 다시 확인한다',t=>{
 t.mock.method(Date,'now',()=>Date.parse('2027-03-24T12:00+09:00'));
 const one={...A.empty('사장님1회'),date:'2027-02-23',dates:['2027-02-23'],state:'확정',staff:'후보 A',accepted:true,verified:true};
 const rows=[teacher,...['자동','미사용',''].map((mode,i)=>({...one,id:'B00'+i,observations:mode?[{lesson:one.date,day:7,count:i?0:1,mode,before:i?0:3,after:i?0:1}]:[]}))];
 const lessons=G.lessons(rows);eq.equal(lessons.length,3);
 let book=G.blank();
 for(const [i,x]of lessons.entries())book=G.setField(book,rows,{...x,trainer:teacher.id,result:['혼자 성공','도움 필요','미관찰'][i]});
 const s=G.summary(book,rows,teacher.id);eq.match(s,/혼자 성공한 비율 1\/2건/);eq.match(s,/회신 중 사용 비율 1\/2건/);
 eq.match(s,/직접 0   자동 1   미사용 1/);eq.match(s,/미회신 1/);
 const changed=[teacher,...rows.slice(1).map(r=>({...r,staff:'후보 B'}))];
 eq.equal(G.flags(book,changed).length,3);eq.match(G.summary(book,changed,teacher.id),/혼자 성공한 비율 측정 전/);
 eq.throws(()=>G.setField(book,rows,{...book.fields[0],trainer:'T090'}));
 eq.equal(G.removeField(book,'B000',one.date).fields.length,2);
});
test('시연 후 등록이 끝난 지원자는 약속 재확인과 네 명 미달에서 빠진다',()=>{
 const codes=G.slots.slice(0,4).map(s=>s.code);
 const x=batch(codes.map((c,i)=>form(i+1,[c])));
 const held=x.merged.map((p,i)=>{p.state='확정';p.accepted=p.verified=true;return {id:p.id,code:codes[i]};});
 const r=R.report(x,{a:codes,b:codes,held},Date.parse('2026-12-23T09:00+09:00'));
 eq.doesNotMatch(r.text,/미만|재확인/);eq.equal(r.summary[0].registered,4);
});
test('잘못 입력한 주차 하나만 지우고 다른 주차와 원래 백업을 보존한다',()=>{
 const b=G.setWeek(G.setWeek(G.blank(),[teacher],week),[teacher],{...week,week:2});
 eq.deepEqual(G.removeWeek(b,teacher.id,2).weeks,[week]);eq.equal(b.weeks.length,2);
});
test('확정 표기만으로는 등록이 아니다. 수락과 확인이 모두 필요하다',()=>{
 const x=batch([1,2,3,4,5].map(i=>form(i,[a])));
 const [yes,noCheck,noAccept,wait]=x.merged;
 Object.assign(yes,{state:'확정',accepted:true,verified:true});
 Object.assign(noCheck,{state:'확정',accepted:true,verified:false});
 Object.assign(noAccept,{state:'확정',accepted:false,verified:true});
 Object.assign(wait,{state:'대기',accepted:true,verified:true});
 const r=R.report(x,pair,now).summary[0];
 eq.equal(r.count,5);eq.equal(r.registered,1);
 eq.deepEqual(r.byChannel,[{name:'인스타그램',count:5,confirmed:1}]);
});
test('신청 뒤 조율한 대체 약속과 심사 중인 약속은 등록 전후 한 명씩만 집계한다',()=>{
 const codes=G.slots.slice(0,4).map(s=>s.code);
 const x=batch([1,2,3,4].map(i=>form(i,[])));
 const panel={a:codes,b:codes,held:x.merged.map((p,i)=>({id:p.id,code:codes[i]}))};
 x.merged[1].state='대기';x.merged[2].state='확정';
 for(const time of [now,G.slots[0].at,G.slots[3].at+1200000]){
   const report=R.report(x,panel,time);
   eq.doesNotMatch(report.text,/미만|재확인/);eq.equal(report.summary[0].registered,0);
 }
 eq.match(R.report(x,panel,G.slots[0].at).text,/예정된 약속 3명.*등록 전 1명/);
 Object.assign(x.merged[2],{accepted:true,verified:true});
 eq.match(R.report(x,panel,now).text,/등록 1명.*예정된 약속 3명/);
 x.merged[0].state='취소';
 eq.match(R.report(x,panel,now).text,/4명 미만/);
});
test('날짜를 비운 동안에는 목표와 경로만 보이고 옛 시연 시각과 마감을 제안하지 않는다',t=>{
 undated(t);
 const text=k=>['[강사1기 사전 신청]','가능일 일정 확정 전','업종 기타','대기 희망','대상업무 private','신청경로 '+k,
  '과정조건확인 132만원 유료 과정 2027년 2월 시작 첫 수업 참석 필수 및 12주 제안 일정 채용 배정 미보장 확인','제외확인 실명 연락처 고객자료 비밀값 미기재 확인'].join('\n');
 const items=[{...form(1,[]),message:text('유튜브')},{...form(2,[]),message:text('검색')}];
 // 마감도 1월 5일도 지난 때에 열어도 접수를 닫지 않는다.
 const later=Date.parse('2027-01-20T09:00+09:00');
 const x=intake({now:later,salt:'a'.repeat(64),items,rows:[],controls:{open:false,people:[],feb:''},ledger:[]});
 const r=R.report(x,pair,later);
 eq.deepEqual(r.summary[0].byChannel.map(v=>v.name),['유튜브','검색']);
 eq.equal(r.summary[0].count,2);eq.equal(r.summary[0].target,12);eq.equal(r.summary[0].gap,10);
 eq.match(r.text,/사전 신청 목표 12명/);eq.match(r.text,/아직 정하지 않았습니다/);
 eq.doesNotMatch(r.text,/private|마감 후|마감 신청|1월 5일|12월 2|제안   한국 시간|평가자/);
});
