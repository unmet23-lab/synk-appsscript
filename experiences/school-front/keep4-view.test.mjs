// 「내 4급」 화면(keep4-view.mjs) — 홈 칸과 자세히가 읽는 keep4Model과 칸 글, 스냅숏 다듬기(school-host keep4State).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {keep4Model,keep4CardText,keep4CardHtml,keep4IcsOf,keep4FullMock,roundLine,cannotDownload,K4,MOCK_URL,fullMockLeft,fullMockResumeHtml,fullMockPastHtml,fullMockStatusHtml,fullMockNewHtml} from './keep4-view.mjs';
import {keep4State,safeState,normalizeState,fullMockState,HOST_METHODS} from './school-host.mjs';
import {readTopikCalendar} from '../play-common/topik-calendar.mjs';

const CAL=readTopikCalendar(JSON.parse(readFileSync(new URL('../play-common/topik-calendar.json',import.meta.url),'utf8')));
const snap=(room,today,extra={})=>({readState:'ready',room:{version:1,announced:'',cycleId:'cy-a',needDates:[],plannedRound:null,monthlyChecks:[],checkRounds:{},...room},ask:null,today,...extra});
const model=(room,today,o={})=>keep4Model({keep4:snap(room,today),calendar:o.calendar===undefined?CAL:o.calendar,dueCount:o.due||0});
const all=m=>['ko','en','mn'].map(l=>JSON.stringify(keep4CardText(m,l))+keep4CardHtml(m,l)).join('\n');

test('읽기 상태: 준비됨 전에는 물음, 입력, 옮기기 없이 그 상태만',()=>{
 for(const read of ['loading','conflict','unreadable']){
  const m=keep4Model({keep4:{readState:read,room:null,ask:null,today:'2026-12-14'},calendar:CAL});
  assert.equal(m.kind,read);
  const html=keep4CardHtml(m,'ko');
  assert.doesNotMatch(html,/data-k4="get4"|data-k4="open"[^>]*(?<!disabled)>|type="date"|data-act/,read);
  // 불러오는 중과 읽지 못함은 누를 것이 없고, 두 기기의 진도가 갈렸으면 고르기 창을 여는 단추가 된다.
  if(read==='conflict'){assert.match(html,/data-k4="recover">/);assert.match(html,/이어 갈 기록 고르기/);}else{assert.match(html,/data-k4="open" disabled>/,read);assert.doesNotMatch(html,/data-k4="recover"/);}
 }
 // 칸이 준비됨인데 room이 없으면 읽지 못함(빈 칸으로 열지 않는다)
 assert.deepEqual(keep4State({readState:'ready',room:null,today:'2026-12-14'}),{readState:'unreadable',room:null,ask:null,today:'2026-12-14',open:false});
 assert.equal(keep4State({readState:'loading',room:{announced:'2025-01-01'},ask:{kind:'guest',date:'2025-01-01'}}).room,null,'불러오는 중에는 값을 싣지 않는다');
 assert.equal(keep4State(undefined),null,'다리가 keep4를 넘기지 않으면 칸을 두지 않는다');
 assert.equal(safeState({keep4:{readState:'weird'}}).keep4.readState,'unreadable');
 for(const name of ['keep4Save','keep4NeedDates','keep4Choose','keep4ClearPlanned','keep4Answer','keep4Get4','keep4Recover','keep4Weekly'])assert.ok(HOST_METHODS.includes(name),name);
});

test('아직 적지 않음: 물음과 두 문, 물음(기기 사본 · 손님 사본)',()=>{
 const m=model({},'2026-12-14');assert.equal(m.kind,'empty');
 const h=keep4CardHtml(m,'ko');assert.match(h,/TOPIK 4급 이상 성적이 있나요\?/);assert.match(h,/data-k4="open"/);assert.match(h,/data-k4="get4"/);
 const a=keep4Model({keep4:snap({},'2026-12-14',{ask:{kind:'device',device:'2025-01-01',account:'2025-02-01'}}),calendar:CAL});
 assert.equal(a.kind,'ask');assert.match(keep4CardText(a,'ko').sub,/이 기기에 적힌 발표일과 계정의 발표일이 달라요/);
 const g=keep4Model({keep4:snap({},'2026-12-14',{ask:{kind:'guest',date:'2025-01-01'}}),calendar:CAL});
 assert.match(keep4CardText(g,'ko').sub,/손님으로 적은 발표일을 내 계정에 넣을까요/);
});

test('평소: 만료일, 다음 할 일 하나(복습 → 없으면 문형), 다시 준비를 시작하는 날',()=>{
 const m=model({announced:'2026-06-01'},'2026-12-14');
 assert.equal(m.plan.phase,'usual');
 const c=keep4CardText(m,'ko');assert.equal(c.date,'2028년 5월 31일');assert.equal(c.todo,'4급 문형 한 묶음 풀기');assert.match(c.sub,/2027년 11월 30일부터/);
 assert.equal(keep4CardText(model({announced:'2026-06-01'},'2026-12-14',{due:3}),'ko').todo,'다시 볼 말 3개 복습하기');
 assert.equal(c.line,undefined,'목표일이 먼 학생에게 접수 줄이 없다');
});

test('다음 접수 줄: 점검 구간보다 먼저 닫히는 마지막 기회(발표일 2025-12-01 → 113회 4월 20~26일)',()=>{
 const m=model({announced:'2025-12-01'},'2027-03-01');
 assert.equal(m.plan.phase,'usual');assert.equal(m.plan.nextRegister.round,113);
 const c=keep4CardText(m,'ko');assert.match(c.line,/113회, 접수 4월 20일~4월 26일, 시험 7월 4일, 발표 8월 12일/);
 assert.match(keep4CardText(m,'en').line,/Test 113, Registration 20 Apr~26 Apr/);
 // 접수 마지막 날은 「지금 접수 중」, 그다음 날은 줄이 닫힌다
 assert.match(keep4CardText(model({announced:'2025-12-01'},'2027-04-26'),'ko').line,/지금 접수 중/);
 const after=model({announced:'2025-12-01'},'2027-04-27');assert.notEqual(after.plan.nextRegister?.round,113);
});

test('점검: 짧은 모의로 채우고 「점검」이라 부르지 않는다. 권하는 회차 줄',()=>{
 const m=model({announced:'2025-12-01'},'2027-06-10');
 assert.equal(m.plan.phase,'check');assert.equal(m.todo,'mock');
 const c=keep4CardText(m,'ko');assert.equal(c.todo,'짧은 모의 풀기(10문제, 15분)');
 assert.doesNotMatch(all(m),/이번 달 점검|점검/);
});

// 12-17 결정: 만료 6개월 전부터 짧은 모의, 시험 8주 전부터 실전 모의. 앱 안 실전 모의가 나오기 전에는 웹 모의시험으로 잇는다.
test('실전 모의: 시험 8주 전 구간에만 웹 실전 모의시험을 권하고, 시험을 치른 뒤와 점검 구간에는 권하지 않는다',()=>{
 assert.equal(MOCK_URL,'https://synk.im/korean/topik-mock/');
 const planned={cycleId:'cy-a',round:113,exam:'2027-07-04',announce:'2027-08-12',at:1};
 assert.equal(keep4FullMock(model({announced:'2025-12-01',plannedRound:planned},'2027-06-01')),true,'고른 회차 8주 전');
 assert.equal(keep4FullMock(model({announced:'2025-12-01',plannedRound:planned},'2027-07-10')),false,'시험을 치르고 결과를 기다리는 동안');
 assert.equal(keep4FullMock(model({announced:'2025-12-01'},'2027-06-10')),false,'만료 6개월 전 점검 구간은 짧은 모의');
 assert.equal(keep4FullMock(model({announced:'2025-12-01'},'2027-01-10')),false,'평소');
 assert.equal(keep4FullMock({kind:'empty'}),false);
 for(const l of ['ko','en','mn'])assert.ok(K4.fullMock[l]&&K4.fullMockNote[l],l);
});

test('컴백 준비: 고른 회차, 시험까지 남은 주, 발표일. 발표일이 지나면 새 발표일과 「이번에는…」',()=>{
 const planned={cycleId:'cy-a',round:113,exam:'2027-07-04',announce:'2027-08-12',at:1};
 const m=model({announced:'2025-12-01',plannedRound:planned},'2027-06-01');
 assert.equal(m.plan.phase,'prepare');assert.equal(m.todo,'plan');
 const as=(today,examDate)=>keep4Model({keep4:snap({announced:'2025-12-11',cycleId:'cy-1',plannedRound:{cycleId:'cy-1',round:113,exam:'2027-07-04',announce:'2027-08-12',at:1}},today),calendar:CAL,examDate}).todo;
 // 충분하거나 끝났으면 고른 회차를 말하지 않고, 준비하는 동안에는 남의 회차 일정과 「모두 끝났어요」를 내지 않는다.
 const pick={cycleId:'cy-1',plannedRound:{cycleId:'cy-1',round:113,exam:'2027-07-04',announce:'2027-08-12',at:1}};
 const full=model({announced:'2025-12-01',...pick,needDates:['2027-10-01']},'2027-08-20');assert.equal(full.plan.enough,true);assert.equal(full.plan.planned,null);assert.notEqual(full.todo,'new');
 assert.equal(model({announced:'2025-12-01',...pick},'2027-05-01').plan.notice,null);
 assert.equal(keep4IcsOf(model({announced:'2025-12-16',...pick},'2027-07-01'),'ko'),'');
 const past=keep4CardText(model({announced:'2025-05-01',cycleId:'cy-1',needDates:['2028-03-01']},'2027-05-10'),'ko');assert.equal(past.date,'');assert.match(past.sub,/끝났어요/);assert.match(past.note,/다시 준비/);
 assert.equal(as('2027-06-20','2027-07-04'),'plan');assert.equal(as('2027-06-20',null),'mock');assert.equal(as('2027-07-10','2027-07-04'),'forms');
 const c=keep4CardText(m,'ko');assert.match(c.line,/내가 고른 회차 113회, 시험 7월 4일, 시험까지 5주, 발표 8월 12일/);
 const late=model({announced:'2025-12-01',plannedRound:planned},'2027-08-13');
 assert.equal(late.todo,'new');assert.match(keep4CardText(late,'ko').sub,/발표일이 지났어요/);
 // 다른 주기의 고른 회차는 읽지 않는다
 assert.equal(model({announced:'2025-12-01',plannedRound:{...planned,cycleId:'cy-old'}},'2027-06-01').plan.planned,null);
});

test('고른 회차의 접수: 접수가 끝나기 전까지 홈 칸과 휴대폰 달력이 그 회차의 접수 기간을 말하고, 끝나면 말하지 않는다',()=>{
 // 111회: 접수 1월 26일~2월 1일, 시험 4월 11일. 「이 회차로 준비하기」만 누르고 아직 접수하지 않은 학생이다.
 const pick={cycleId:'cy-1',plannedRound:{cycleId:'cy-1',round:111,exam:'2027-04-11',announce:'2027-05-31',at:1}},at=(today,extra={})=>model({announced:'2025-06-10',...pick,...extra},today);
 const before=at('2027-01-10');assert.deepEqual([before.plan.planned.register,before.plan.planned.registerStart,before.plan.planned.registerEnd],['before','2027-01-26','2027-02-01']);
 const c=keep4CardText(before,'ko');assert.match(c.line,/내가 고른 회차 111회, 시험 4월 11일/);assert.equal(c.reg,'접수 1월 26일~2월 1일');assert.equal(c.regNow,false);
 assert.match(keep4CardHtml(before,'ko'),/<span class="k4-line">접수 1월 26일~2월 1일<\/span>/);
 for(const [lang,want] of [['ko','접수 1월 26일~2월 1일, 지금 접수 중'],['en','Registration 26 Jan~1 Feb, Registration is open'],['mn','Бүртгэл 1/26~2/1, Бүртгэл нээлттэй']])for(const day of ['2027-01-26','2027-02-01']){const o=keep4CardText(at(day),lang);assert.equal(o.reg,want);assert.equal(o.regNow,true);}
 assert.match(keep4CardHtml(at('2027-02-01'),'ko'),/<span class="k4-warn">접수 1월 26일~2월 1일, 지금 접수 중<\/span>/,'접수 중이면 또렷하게');
 const closed=at('2027-02-02');assert.equal(closed.plan.planned.register,undefined);assert.equal(keep4CardText(closed,'ko').reg,undefined);assert.doesNotMatch(keep4CardHtml(closed,'ko'),/접수/);
 // 달력 파일: 고른 회차의 접수 첫날과 마지막 날. 접수가 끝났으면 다른 회차의 접수일로 채우지 않는다.
 const days=m=>[...keep4IcsOf(m,'ko').matchAll(/DTSTART;VALUE=DATE:(\d{8})/g)].map(x=>x[1]);
 assert.deepEqual(days(before).filter(d=>d>='20270126'&&d<='20270201'),['20270126','20270201']);assert.match(keep4IcsOf(before,'ko').replace(/\r\n /g,''),/111회/);
 assert.deepEqual(days(at('2027-01-28')).filter(d=>d<='20270201'),['20270201'],'지난 첫날은 빼고 마지막 날만');
 assert.doesNotMatch(keep4IcsOf(closed,'ko').replace(/\r\n /g,''),/접수/);
 // 시험 달력을 읽지 못했으면 접수 기간을 지어내지 않는다.
 const none=keep4Model({keep4:snap({announced:'2025-06-10',...pick},'2027-01-10'),calendar:null});assert.equal(none.plan.planned.registerStart,undefined);assert.equal(keep4CardText(none,'ko').reg,undefined);
});

test('시험 당일은 「0주」가 아니라 오늘이라고 말하고, 달력 일정 이름은 「점검」이라 하지 않는다',()=>{
 const pick={cycleId:'cy-1',plannedRound:{cycleId:'cy-1',round:113,exam:'2027-07-04',announce:'2027-08-12',at:1}};
 const day=model({announced:'2025-12-01',...pick},'2027-07-04');
 assert.match(keep4CardText(day,'ko').line,/시험 7월 4일, 오늘 시험이에요, 발표 8월 12일/);assert.match(keep4CardText(day,'en').line,/The test is today/);assert.match(keep4CardText(day,'mn').line,/Өнөөдөр шалгалттай/);
 assert.doesNotMatch(all(day),/0주|0 weeks|0 долоо/);assert.match(keep4CardText(model({announced:'2025-12-01',...pick},'2027-07-03'),'ko').line,/시험까지 1주/);
 const usual=model({announced:'2026-06-01'},'2026-12-14');const text=keep4IcsOf(usual,'ko').replace(/\r\n /g,'');
 assert.match(text,/SUMMARY:TOPIK 4급 준비를 다시 시작하는 날/);assert.doesNotMatch(text,/점검/);assert.match(keep4IcsOf(usual,'en').replace(/\r\n /g,''),/SUMMARY:Start preparing for TOPIK level 4 again/);
});

test('고른 회차 발표 전에 끝나는 다른 접수(만료 2027-12-10, 113회 → 114회 8월 3~9일)',()=>{
 const planned={cycleId:'cy-a',round:113,exam:'2027-07-04',announce:'2027-08-12',at:1};
 const m=model({announced:'2025-12-11',plannedRound:planned},'2027-07-20');
 assert.deepEqual(m.plan.beforeResult.map(r=>r.round),[114]);
 assert.equal(K4.beforeResult(113,114,{ko:'2027년 8월 9일'}).ko,'113회 결과가 나오기 전에 114회 접수가 2027년 8월 9일에 끝나요');
 // 자세히를 열지 않아도 홈 칸이 마지막 접수를 말한다(셀프검수 -b B2)
 assert.deepEqual(['ko','en','mn'].map(l=>keep4CardText(m,l).warn),['113회 결과가 나오기 전에 114회 접수가 8월 9일에 끝나요','Registration for test 114 ends 9 Aug, before test 113 results come out','113-р шалгалтын дүн гарахаас өмнө 114-р шалгалтын бүртгэл дуусна (8/9)']);
 for(const l of ['ko','en','mn'])assert.ok(keep4CardHtml(m,l).includes(`<span class="k4-warn">${keep4CardText(m,l).warn}</span>`),l);
 // 그 접수가 8주 밖이거나 닫힌 뒤, 성적이 나온 뒤에는 두지 않는다
 for(const today of ['2027-06-07','2027-08-10','2027-08-13'])assert.equal(keep4CardText(model({announced:'2025-12-11',plannedRound:planned},today),'ko').warn,undefined,today);
 for(const today of ['2027-06-08','2027-08-09'])assert.match(keep4CardText(model({announced:'2025-12-11',plannedRound:planned},today),'ko').warn,/114회 접수가 8월 9일/,today);
 // 필요한 날을 바꿔 고른 회차가 맞지 않으면 홈 칸은 그 사실을 먼저 말한다
 const moved=model({announced:'2025-12-11',plannedRound:planned,needDates:['2027-12-20']},'2027-06-20'),off=model({announced:'2025-02-01',plannedRound:{...planned,round:111,exam:'2027-04-11',announce:'2027-05-31'},needDates:['2027-03-20']},'2026-12-15');
 assert.equal(moved.plan.planned.outside,false);assert.match(keep4CardText(moved,'ko').warn,/114회 접수/);
 assert.equal(off.plan.planned.outside,true);assert.equal(keep4CardText(off,'ko').warn,K4.outside.ko);
});

test('지금 성적으로 충분해요 · 기간 끝남 · 지난 만료 뒤 남은 필요한 날',()=>{
 const enough=model({announced:'2026-06-01',needDates:['2027-03-01']},'2026-12-14');
 assert.equal(enough.plan.phase,'enough');const e=keep4CardText(enough,'ko');assert.equal(e.sub,'지금 성적으로 충분해요');assert.equal(e.line,undefined);
 assert.equal(keep4IcsOf(enough,'ko'),'','「지금 성적으로 충분해요」면 달력 단추가 없다');
 const ended=model({announced:'2024-01-01'},'2026-12-14');assert.equal(ended.plan.phase,'ended');assert.equal(ended.todo,'new');
 const ec=keep4CardText(ended,'ko');assert.equal(ec.date,'');assert.match(ec.sub,/새 성적이 나오면/);
 assert.match(ec.sub,/쓸 수 있는 기간이 끝났어요/,'필요한 날을 적지 않은 학생의 목표일은 만료일');
 const after=model({announced:'2024-12-01',needDates:['2027-03-01']},'2026-12-14');
 assert.match(keep4CardText(after,'ko').sub,/지금 성적은 2026년 11월 30일에 끝났어요/);
 const past=model({announced:'2026-06-01',needDates:['2026-12-01']},'2026-12-14');assert.match(keep4CardText(past,'ko').note,/적어 둔 날이 모두 지나/);
});

test('목표일이 coveredUntil 뒤 · 달력 없음: 짐작 날짜 없이 공고 전 안내와 TOPIK 누리집',()=>{
 const later=model({announced:'2026-02-05'},'2027-09-07');assert.equal(later.plan.notice,'notAnnounced');
 const none=model({announced:'2026-02-05'},'2027-03-01',{calendar:null});assert.equal(none.plan.notice,'calendarMissing');assert.equal(none.plan.recommended,null);
 for(const m of [later,none])assert.doesNotMatch(all(m),/무렵|Around|орчим/);
});

test('먼 목표일(110회 성적을 2027년 3월에 적음, 필요한 날 2030-03-01): 회차, 접수 줄, 달력 접수 일정이 없다',()=>{
 for(const m of [model({announced:'2027-02-04'},'2027-03-01'),model({announced:'2026-06-01',needDates:['2030-03-01']},'2026-12-14')]){
  assert.equal(m.plan.recommended,null);assert.equal(keep4CardText(m,'ko').line,undefined);
  assert.doesNotMatch(keep4IcsOf(m,'ko'),/SUMMARY:TOPIK \d+회/,'접수 일정이 없다');
 }
});

test('글: 세 언어, 짐작 날짜 · D-숫자 · 예상 급수 · 합격 가능성 · 보장이 없다. 이웃 입력에도 깨지지 않는다',()=>{
 const src=readFileSync(new URL('./keep4-view.mjs',import.meta.url),'utf8').replace(/^\/\/.*$/mg,'');
 assert.doesNotMatch(src,/무렵|D-\$|D-\d|예상 급수|합격 가능|보장|Around|орчим/);
 const walk=(v,path='')=>{if(typeof v==='function')return walk(v(2,3,{ko:'a',en:'a',mn:'a'}),path);if(v&&typeof v==='object'&&!('ko' in v))return Object.entries(v).forEach(([k,x])=>walk(x,path+'.'+k));if(v&&typeof v==='object'){for(const l of ['ko','en','mn'])assert.ok(typeof v[l]==='string'&&v[l].trim(),`${path} ${l}`);}};
 walk(K4);
 for(const today of ['2028-02-29','2027-12-31','2026-01-01']){for(const announced of ['2024-02-29','2026-01-01','']){const m=model({announced},today);for(const l of ['ko','en','mn'])assert.equal(typeof keep4CardHtml(m,l),'string');}}
 // 긴 값과 한글 · 이모지 이름이 들어와도 칸 글은 회차 수와 날짜만 쓴다(사용자 글을 싣지 않는다)
 assert.equal(roundLine(null,'ko'),'');
 const html=keep4CardHtml(keep4Model({keep4:snap({announced:'2026-06-01',cycleId:'cy-'+'가😀'.repeat(50)},'2026-12-14'),calendar:CAL}),'mn');assert.doesNotMatch(html,/😀/);
 assert.equal(cannotDownload('Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit'),true);assert.equal(cannotDownload('Mozilla/5.0 (iPhone) Safari'),false);
});

test('앱 안 실전 모의 줄(HOST.md 8절): 손님은 웹 줄, 계정 학생은 앱 안 단추와 한 기기 안내, 푸는 회가 있으면 맨 위 이어 풀기만',()=>{
 assert.equal(fullMockState(undefined),null);
 const fm=fullMockState({device:{run:'mq0abc-abcd1234',order:['listening','writing','reading','x'],closed:['listening','writing'],remainingMs:3_960_000},
  rows:[{endedAt:2,listening:{correct:32,total:50},reading:{correct:35,total:50},writing:{points:60,max:100,scored:4,total:4,at:9}},{endedAt:1,listening:{correct:60,total:50},reading:null,writing:{points:9,max:100,scored:2,total:4,at:1}}],
  pending:2,phase:'waiting',accepts:true});
 assert.deepEqual(fm.device,{run:'mq0abc-abcd1234',order:['listening','writing','reading'],closed:['listening','writing'],remainingMs:3_960_000});
 assert.deepEqual(fm.rows[1],{endedAt:1,listening:null,reading:null,writing:{points:9,max:100,scored:2,total:4}},'맞은 수가 문항 수보다 크면 비우고, 다 매기지 않은 쓰기는 매긴 문항 수와 함께 남긴다');
 // 학교는 다리 값(normalizeState)을 safeState로 한 번 더 거른다: 두 번 걸러도 같아야 매긴 쓰기 점수가 「매기기 전」으로 지워지지 않는다(12-18 실제 브라우저에서 잡음).
 assert.deepEqual(fm.rows[0].writing,{points:60,max:100,scored:4,total:4});assert.deepEqual(fullMockState(fm),fm);assert.deepEqual(safeState(normalizeState({fullMock:fm})).fullMock,fm);
 assert.equal(safeState({fullMock:{rows:[],phase:'weird'}}).fullMock.phase,'idle');
 assert.equal(normalizeState({}).fullMock,null);
 // 손님: 오늘처럼 웹 모의시험(새 창)
 assert.match(fullMockNewHtml(null,'ko'),new RegExp(`<a href="${MOCK_URL}" target="_blank" rel="noopener">`));
 assert.equal(fullMockResumeHtml(null,'ko')+fullMockPastHtml(null,'ko')+fullMockStatusHtml(null,'ko'),'');
 // 받지 않는 서버도 웹 줄
 assert.match(fullMockNewHtml({...fm,device:null,accepts:false},'ko'),/<a href=/);
 // 계정 학생: 앱 안 단추와 한 기기 안내
 const fresh={...fm,device:null};
 for(const l of ['ko','en','mn']){
  const html=fullMockNewHtml(fresh,l);
  assert.match(html,/data-act="fmNew"/);assert.doesNotMatch(html,/<a href=/);
  assert.ok(html.includes(K4.fullMockDevice[l])&&html.includes(K4.fullMockApp[l]),l);
 }
 // 푸는 회가 있으면 새 회 줄 대신 맨 위 이어 풀기(낸 영역, 남은 시간)
 assert.equal(fullMockNewHtml(fm,'ko'),'');
 const resume=fullMockResumeHtml(fm,'ko');
 assert.match(resume,/data-act="fmResume"/);assert.match(resume,/듣기, 쓰기를 냈어요/);assert.match(resume,/남은 시간 1시간 6분/);
 assert.match(fullMockResumeHtml(fm,'en'),/Submitted: Listening, Writing/);
 assert.match(fullMockResumeHtml({...fm,device:{...fm.device,closed:[],remainingMs:0}},'ko'),/아직 낸 영역이 없어요/);
 // 지난 결과: 가장 늦은 회의 끝낸 날(이 기기의 날짜)과 맞은 수. 계정 줄은 최근 12개라 몇째 회인지는 보이지 않는다
 const past=fullMockPastHtml(fm,'ko'),read=past.replace(/<[^>]+>/g,'');
 assert.match(past,/data-act="fmPast"/);{const d=new Date(fm.rows[0].endedAt);assert.ok(past.includes(`${d.getMonth()+1}월 ${d.getDate()}일`),past);}assert.doesNotMatch(past,/회째/);assert.match(read,/듣기 32\/50/);assert.match(read,/읽기 35\/50/);assert.match(read,/쓰기 60\/100/);
 assert.match(fullMockPastHtml({...fm,rows:[fm.rows[1]]},'ko'),/쓰기 2\/4문항 매김/);assert.doesNotMatch(fullMockPastHtml({...fm,rows:[fm.rows[1]]},'ko'),/9\/100/);
 assert.match(fullMockPastHtml({...fm,rows:[fm.rows[1]]},'en'),/Writing 2\/4 marked/);
 assert.match(fullMockPastHtml({...fm,rows:[{...fm.rows[1],writing:null}]},'ko'),/쓰기 매기기 전/);
 // 못 올린 결과와 읽지 못한 계정 값
 assert.match(fullMockStatusHtml(fm,'ko'),/계정 저장을 기다리고 있어요/);
 assert.equal(fullMockStatusHtml({...fm,phase:'synced'},'ko'),'');
 assert.match(fullMockStatusHtml({...fm,pending:0,phase:'unreadable'},'ko'),/앱을 새로 열어 주세요/);
 // 글 속에 내부 기록의 가운뎃점이나 줄표를 옮기지 않는다
 for(const l of ['ko','en','mn'])assert.doesNotMatch(fullMockResumeHtml(fm,l)+fullMockPastHtml(fm,l)+fullMockNewHtml(fresh,l)+fullMockStatusHtml(fm,l),/·|—/,l);
 assert.equal(fullMockLeft(59_000,'ko'),'남은 시간 1분');
 assert.equal(fullMockLeft(3_600_000,'en'),'1 h left');
 assert.equal(fullMockLeft(3_660_000,'mn'),'1 цаг 1 минут үлдсэн');
});

