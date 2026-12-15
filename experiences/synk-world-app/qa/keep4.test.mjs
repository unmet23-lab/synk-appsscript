// 내 4급 장(docs/오리진/판/261214-LIFE-keep4-home.md) 완료 조건 4~8번과 달력, 휴대폰 달력 일정, 칸 보존의 시험.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {readTopikCalendar} from '../../play-common/topik-calendar.mjs';
import {keep4Plan,needDateInput,cleanNeedDates,kstToday} from '../../school-front/keep4-plan.mjs';
import {keep4CalendarEvents,keep4Ics,icsFold} from '../../school-front/keep4-ics.mjs';
import {computeKeepLevel4} from '../../school-front/school-topik4.mjs';
import * as K from '../keep4/keep4-core.mjs';
import {createKeep4Host} from '../keep4/keep4-host.mjs';
import {createLifeProgress,LIFE_PROGRESS_KEY} from '../life-progress.mjs';
import {validatePlayValue} from '../../play-common/play-data.mjs';
import {WORLD_ACTIONS} from '../world-core-action.mjs';

const RAW=JSON.parse(readFileSync(new URL('../../play-common/topik-calendar.json',import.meta.url),'utf8'));
const CAL=readTopikCalendar(RAW);
const plan=(announced,today,extra={})=>keep4Plan({announced,today,calendar:CAL,...extra});
const mem=(init={})=>{const m=new Map(Object.entries(init));return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),m};};

test('달력: 2027년 지필 110~115회와 IBT 여섯, 출처와 확인일, coveredUntil', ()=>{
 assert.deepEqual(CAL.pbt.map(r=>r.round),[110,111,112,113,114,115]);
 assert.equal(CAL.ibt.length,6);assert.equal(CAL.coveredUntil,'2027-12-31');
 for(const r of CAL.pbt){assert.match(r.source,/^https:\/\/www\.topik\.go\.kr\//);assert.equal(r.checkedAt,'2026-12-07');}
 assert.deepEqual(CAL.pbt.find(r=>r.round===113),{kind:'pbt',round:113,registerStart:'2027-04-20',registerEnd:'2027-04-26',exam:'2027-07-04',announce:'2027-08-12',source:CAL.pbt[0].source,checkedAt:'2026-12-07'});
});
test('달력: 깨진 회차는 버리고 깨진 파일은 null', ()=>{
 const bad=structuredClone(RAW);bad.pbt[0].exam='2027-02-30';bad.pbt[1].registerEnd='2027-05-01';bad.pbt[2].source='http://x';bad.pbt.push({round:116,registerStart:'2028-01-01',registerEnd:'2028-01-07',exam:'2028-03-01',announce:'2028-04-01',source:RAW.pbt[0].source,checkedAt:'2026-12-07'});
 const c=readTopikCalendar(bad);assert.deepEqual(c.pbt.map(r=>r.round),[113,114,115]);assert.equal(c.dropped,4);
 for(const v of [null,'',[],{},{...RAW,version:2},{...RAW,coveredUntil:''},{...RAW,pbt:'x'}])assert.equal(readTopikCalendar(v),null);
 const p=keep4Plan({announced:'2025-12-01',today:'2027-03-01',calendar:null});
 assert.equal(p.recommended,null);assert.equal(p.notice,'calendarMissing');assert.equal(p.calendar,'missing');
});

test('조건 4: 권한 회차의 발표일은 늘 목표일 이하이고 새 성적은 목표일에 유효하다 (2025-01~2027-12 매일)', ()=>{
 for(let t=Date.UTC(2025,0,1);t<=Date.UTC(2027,11,31);t+=86400000*3){
  const announced=new Date(t).toISOString().slice(0,10);
  for(const today of ['2026-12-14','2027-03-01','2027-06-01','2027-09-01']){
   if(announced>today)continue;
   const p=plan(announced,today);if(!p.recommended)continue;
   assert.ok(p.recommended.announce<=p.target,`${announced} ${today}`);
   assert.ok(computeKeepLevel4(p.recommended.announce,p.recommended.announce).expires>=p.target);
   assert.ok(p.recommended.registerEnd>=today);
  }
 }
});
test('조건 4: 접수 마지막 날과 그다음 날', ()=>{
 // 2025-12-01 발표 → 만료 2027-11-30, 점검 2027-05-30, 마지막 기회 113회(접수 4/20~26)
 const a=plan('2025-12-01','2027-04-26');assert.equal(a.recommended.round,113);assert.equal(a.recommended.register,'open');assert.equal(a.lastChance,true);
 const b=plan('2025-12-01','2027-04-27');assert.equal(b.recommended,null);assert.equal(b.notice,'noneLeft');
 assert.deepEqual(b.closedOffers.map(r=>r.round),[113]);   // 「접수했다면 이 회차로 준비하기」는 시험일까지
 assert.deepEqual(plan('2025-12-01','2027-07-05').closedOffers,[]);
 // 이른 회차가 먼저 닫혀 마지막 회차를 권받은 학생: 마감 다음 날에도 제 회차가 맨 앞에 있다.
 const before=plan('2025-08-21','2027-04-10'),next=plan('2025-08-21','2027-04-27');assert.equal(before.recommended.round,113);assert.equal(next.recommended,null);assert.equal(next.closedOffers[0].round,113);
 // 마지막 기회를 권할 때 그보다 이른 후보도 낸다.
 const two=plan('2025-10-21','2027-03-01');assert.equal(two.recommended.round,113);assert.deepEqual(two.earlier.map(r=>r.round),[112]);
});
test('조건 4: 점검 구간보다 먼저 닫히는 마지막 기회(발표일 2025-12-01)는 평소 구간에서도 다음 접수 줄로 뜬다', ()=>{
 const p=plan('2025-12-01','2027-03-01');
 assert.equal(p.expires,'2027-11-30');assert.equal(p.checkFrom,'2027-05-30');assert.equal(p.phase,'usual');
 assert.equal(p.nextRegister.round,113);assert.equal(p.nextRegister.registerStart,'2027-04-20');assert.equal(p.nextRegister.registerEnd,'2027-04-26');
 assert.equal(plan('2025-12-01','2027-02-22').nextRegister,null);   // 8주(56일)보다 먼저는 줄을 안 띄운다
 assert.equal(plan('2025-12-01','2027-02-23').nextRegister.round,113);
});
test('조건 4: 목표일과 같은 날의 발표', ()=>{
 // 114회 발표 2027-12-09 = 목표일인 학생: 발표일 2025-12-10 → 만료 2027-12-09
 const p=plan('2025-12-10','2027-07-01');assert.equal(p.target,'2027-12-09');
 assert.ok(p.candidates.some(r=>r.round===114));
 const q=plan('2025-12-09','2027-07-01');assert.ok(!q.candidates.some(r=>r.round===114));   // 하루 모자라면 빠진다
});
test('조건 4: 2월 29일 발표일', ()=>{
 const p=plan('2024-02-29','2026-01-10');assert.equal(p.expires,'2026-02-28');
 assert.equal(p.recommended,null);
 const q=keep4Plan({announced:'2024-02-29',today:'2025-06-01',calendar:CAL});assert.equal(q.expires,'2026-02-28');assert.equal(q.checkFrom,'2025-08-28');assert.equal(q.phase,'usual');
 // 달력은 2027년 회차만 알고 목표일(2026-02-28)까지 덮으므로, 그 전에 발표가 나는 회차가 없다는 안내 한 줄
 assert.equal(q.notice,'noneLeft');assert.deepEqual(q.candidates,[]);
});
test('조건 4: 목표일이 coveredUntil 뒤(2028년 1~3월, 115회 접수가 닫힌 뒤 포함)', ()=>{
 const p=plan('2026-02-05','2027-08-01');
 assert.equal(p.target,'2028-02-04');assert.equal(p.recommended.round,115);assert.equal(p.notice,'laterUnknown');assert.equal(p.lastChance,false);
 const q=plan('2026-02-05','2027-09-07');assert.equal(q.recommended,null);assert.equal(q.notice,'notAnnounced');
 for(const a of ['2026-01-02','2026-02-15','2026-04-01']){const r=plan(a,'2027-07-01');assert.ok(r.target>'2027-12-31');assert.notEqual(r.notice,'noneLeft');assert.equal(r.lastChance,false);}
});
test('조건 4: 목표일이 먼 학생에게는 회차, 접수 줄, 달력 접수 일정이 없다', ()=>{
 const a=plan('2027-02-04','2027-03-10');   // 110회 성적을 3월에 적음 → 목표 2029-02-03
 assert.equal(a.target,'2029-02-03');
 const b=plan('2026-06-01','2027-03-10',{needDates:['2030-03-01']});assert.equal(b.target,'2030-03-01');
 for(const p of [a,b]){assert.equal(p.recommended,null);assert.equal(p.nextRegister,null);assert.deepEqual(p.closedOffers,[]);assert.equal(p.notice,'notAnnounced');
  assert.deepEqual(keep4CalendarEvents(p,'2027-03-10').filter(e=>e.kind!=='check'),[]);}
});
test('조건 4: 접수 마감 뒤에도 남는 고른 회차, 고른 회차의 발표 전에 접수가 끝나는 다른 후보', ()=>{
 const planned={cycleId:'cy-a',round:113,exam:'2027-07-04',announce:'2027-08-12',at:1};
 // 만료 2027-12-10(발표 2025-12-11)에 113회를 고른 학생
 const p=plan('2025-12-11','2027-07-01',{plannedRound:planned,cycleId:'cy-a'});
 assert.equal(p.planned.round,113);assert.equal(p.planned.state,'ahead');assert.equal(p.nextRegister,null);
 assert.deepEqual(p.beforeResult.map(r=>[r.round,r.registerStart,r.registerEnd]),[[114,'2027-08-03','2027-08-09']]);
 const after=plan('2025-12-11','2027-04-27',{plannedRound:planned,cycleId:'cy-a'});assert.equal(after.planned.round,113);   // 접수 마감 다음 날도 그대로
 const done=plan('2025-12-11','2027-08-13',{plannedRound:planned,cycleId:'cy-a'});assert.equal(done.planned.state,'after');
 const other=plan('2025-12-11','2027-07-01',{plannedRound:planned,cycleId:'cy-b'});assert.equal(other.planned,null);assert.equal(other.plannedStale,true);
});
test('조건 4: 결과 전에 접수가 끝난다고 말하는 회차는 고른 시험보다 뒤에 치르는 회차뿐이다', ()=>{
 const pick=(announced,today,round)=>{const r=CAL.pbt.find(x=>x.round===round);return plan(announced,today,{cycleId:'cy-a',plannedRound:{cycleId:'cy-a',round,exam:r.exam,announce:r.announce,at:1}});};
 // 먼저 치르는 회차의 접수가 열려 있어도 다음 기회라고 말하지 않는다(115회를 고른 8월, 113회를 고른 3월, 112회를 고른 1월)
 for(const [announced,today,round,sooner] of [['2026-02-05','2027-08-05',115,114],['2025-09-11','2027-03-10',113,112],['2025-07-21','2027-01-27',112,111]]){
  const p=pick(announced,today,round);assert.equal(p.planned.round,round);assert.ok(p.candidates.some(r=>r.round===sooner),`${sooner}회는 아직 후보다`);
  assert.deepEqual(p.beforeResult,[],`${round}회를 고른 학생`);
 }
 assert.deepEqual(pick('2026-02-05','2027-08-05',114).beforeResult.map(r=>r.round),[115],'뒤에 치르는 115회는 말한다');
});
test('조건 4: 접수가 끝나기 전에 고른 회차는 제 접수 기간을 싣고, 휴대폰 달력에도 그 회차의 접수일만 들어간다', ()=>{
 const at=today=>plan('2025-12-01',today,{cycleId:'cy-a',plannedRound:{cycleId:'cy-a',round:113,exam:'2027-07-04',announce:'2027-08-12',at:1}});
 const reg=today=>{const {registerStart,registerEnd,register}=at(today).planned;return [registerStart,registerEnd,register];};
 const dates=today=>keep4CalendarEvents(at(today),today).filter(e=>e.kind!=='check').map(e=>[e.round,e.kind,e.date]);
 assert.deepEqual(reg('2027-03-01'),['2027-04-20','2027-04-26','before']);assert.deepEqual(dates('2027-03-01'),[[113,'registerStart','2027-04-20'],[113,'registerEnd','2027-04-26']]);
 assert.deepEqual(reg('2027-04-20'),['2027-04-20','2027-04-26','open']);assert.deepEqual(dates('2027-04-20'),[[113,'registerEnd','2027-04-26']]);
 assert.deepEqual(reg('2027-04-26'),['2027-04-20','2027-04-26','open'],'마지막 날까지');assert.deepEqual(dates('2027-04-26'),[]);
 assert.deepEqual(reg('2027-04-27'),[undefined,undefined,undefined],'끝난 접수는 싣지 않는다');assert.deepEqual(dates('2027-04-27'),[]);
});
test('조건 4: 어느 결과에도 「…무렵」 같은 짐작한 날짜가 없다', ()=>{
 const s=JSON.stringify([plan('2025-12-01','2027-03-01'),plan('2026-02-05','2027-09-07'),plan('2027-02-04','2027-03-10')]);
 assert.doesNotMatch(s,/무렵|around|орчим/i);
});

test('조건 5: 필요한 날이 만료일과 같은 날, 하루 뒤, 모두 지난 날, 만료 뒤에 남은 날', ()=>{
 const same=plan('2025-12-01','2027-03-01',{needDates:['2027-11-30']});assert.equal(same.enough,true);assert.equal(same.phase,'enough');assert.equal(same.recommended,null);assert.equal(same.nextRegister,null);
 const next=plan('2025-12-01','2027-03-01',{needDates:['2027-12-01']});assert.equal(next.target,'2027-12-01');assert.equal(next.targetFrom,'need');assert.equal(next.checkFrom,'2027-06-01');
 const past=plan('2025-12-01','2027-03-01',{needDates:['2027-01-01','2027-02-28']});assert.equal(past.target,'2027-11-30');assert.equal(past.needAllPast,true);assert.equal(past.enough,false);
 const left=plan('2025-01-10','2027-02-01',{needDates:['2027-06-30']});   // 만료 2027-01-09, 필요한 날 6/30
 assert.equal(left.target,'2027-06-30');assert.equal(left.scoreEndedOn,'2027-01-09');assert.equal(left.ended,false);
 const ended=plan('2025-01-10','2027-07-01',{needDates:['2027-06-30']});assert.equal(ended.phase,'ended');assert.equal(ended.recommended,null);
 assert.equal(plan('2025-01-10','2027-02-01').phase,'ended');
 // 섞인 날: 지난 날은 빼고, 만료 뒤의 가장 이른 날
 assert.equal(plan('2025-12-01','2027-03-01',{needDates:['2027-01-01','2028-05-01','2027-12-24']}).target,'2027-12-24');
});
test('조건 5: 필요한 날 검사(빈 값, 깨진 날, 6년, 같은 날, 세 개)', ()=>{
 assert.equal(needDateInput('','2027-01-01'),'empty');assert.equal(needDateInput('2027-02-29','2027-01-01'),'date');assert.equal(needDateInput('2026-12-31','2027-01-01'),'past');
 assert.equal(needDateInput('2033-01-01','2027-01-01'),'ok');assert.equal(needDateInput('2033-01-02','2027-01-01'),'far');assert.equal(needDateInput('🙂'.repeat(500),'2027-01-01'),'date');
 assert.deepEqual(cleanNeedDates(['2028-01-01','2027-05-01','2028-01-01','x','2029-01-01','2030-01-01'],'2027-01-01'),['2027-05-01','2028-01-01','2029-01-01']);
 assert.equal(kstToday(Date.UTC(2026,11,31,15,0)),'2027-01-01');assert.equal(kstToday(Date.UTC(2026,11,31,14,59)),'2026-12-31');
});
test('구간: 고른 회차가 있으면 시험 8주 전부터 컴백 준비', ()=>{
 const planned={cycleId:'cy-a',round:114,exam:'2027-10-17',announce:'2027-12-09',at:1};
 assert.equal(plan('2025-12-11','2027-08-22',{plannedRound:planned,cycleId:'cy-a'}).phase,'prepare');
 assert.equal(plan('2025-12-11','2027-08-21',{plannedRound:planned,cycleId:'cy-a'}).phase,'check');
});

test('휴대폰 달력: 아직 오지 않은 점검일과 권한 회차 접수 첫날·마지막 날만, 없으면 빈 글', ()=>{
 const p=plan('2025-12-01','2027-03-01');
 assert.deepEqual(keep4CalendarEvents(p,'2027-03-01').map(e=>[e.kind,e.date]),[['registerStart','2027-04-20'],['registerEnd','2027-04-26'],['check','2027-05-30']]);
 const ics=keep4Ics(p,{today:'2027-03-01',stamp:0,cycleId:'cy-x'});
 assert.match(ics,/DTSTART;VALUE=DATE:20270420/);assert.match(ics,/TRIGGER:PT9H/);assert.equal((ics.match(/BEGIN:VEVENT/g)||[]).length,3);
 assert.doesNotMatch(ics,/2025-12-01|20251201/);   // 발표일은 싣지 않는다
 assert.deepEqual([...ics.replace(/\r\n /g,'').matchAll(/SUMMARY:(.*)\r\n/g)].map(m=>m[1]),['TOPIK 113회 접수 시작','TOPIK 113회 접수 마지막 날','TOPIK 4급 준비를 다시 시작하는 날'],'일정 이름');
 assert.deepEqual(keep4CalendarEvents(p,'2027-04-20').map(e=>e.kind),['registerEnd','check']);
 const enough=plan('2025-12-01','2027-03-01',{needDates:['2027-11-30']});assert.equal(keep4Ics(enough,{today:'2027-03-01'}),'');
 assert.equal(keep4Ics(plan('2025-12-01','2027-11-01'),{today:'2027-11-01'}),'');
 for(const line of icsFold('SUMMARY:'+'한글🙂'.repeat(40)).split('\r\n'))assert.ok(new TextEncoder().encode(line).length<=75);
});

test('조건 6: 계정 칸 keep4Room — 쓰기는 불러오는 중과 충돌에서 막히고, 모르는 칸은 읽기·한도·서버 검사·옛 판 쓰기를 지난다', ()=>{
 let phase='loading';const storage=mem();
 const p=createLifeProgress({storage,owner:'acc1',scoped:true,mode:'account',getSaveStatus:()=>({phase}),now:()=>1000});
 assert.throws(()=>p.setKeep4Room({announced:'2025-12-01'}),/LIFE_PROGRESS_LOADING|불러오고/);
 phase='conflict';assert.throws(()=>p.setKeep4Room({announced:'2025-12-01'}));
 phase='synced';
 p.setKeep4Room({announced:'2025-12-01',announcedUpdatedAt:5,cycleId:'cy-a',roomDailyState:{x:1},future:{y:2}});
 const raw=storage.getItem(LIFE_PROGRESS_KEY),saved=JSON.parse(raw);
 assert.equal(saved.keep4Room.announced,'2025-12-01');assert.deepEqual(saved.keep4Room.roomDailyState,{x:1});
 assert.equal(validatePlayValue(LIFE_PROGRESS_KEY,raw),raw);   // 서버 검사
 // 다른 기기의 읽기와 옛 판(keep4Room을 모르는 코드)의 쓰기: 튜터를 고르면 칸 전체를 다시 쓴다
 const q=createLifeProgress({storage,owner:'acc1',scoped:true,mode:'account',getSaveStatus:()=>({phase:'synced'})});
 assert.equal(q.keep4Room().cycleId,'cy-a');assert.deepEqual(q.keep4Room().future,{y:2});
 q.selectTutor('marin');
 const big=JSON.parse(storage.getItem(LIFE_PROGRESS_KEY));big.unknownTop={z:1};big.daily={version:1,days:{}};
 for(let d=1;d<=30;d++){const day=`2026-11-${String(d).padStart(2,'0')}`,at=Date.parse(day+'T03:00:00Z'),items={};for(let i=0;i<100;i++)items['q'+i+'x'.repeat(94)]={lessonId:'l1',observedAt:at,outcome:'retry'};big.daily.days[day]={items};}
 const bigRaw=JSON.stringify(big);assert.ok(bigRaw.length<500000&&new TextEncoder().encode(bigRaw).length>480000,String(bigRaw.length));storage.setItem(LIFE_PROGRESS_KEY,bigRaw);
 const r=createLifeProgress({storage,owner:'acc1',scoped:true,mode:'account',getSaveStatus:()=>({phase:'synced'}),uuid:()=>'u1',now:()=>Date.parse('2026-11-30T05:00:00Z')});
 r.registerLesson({id:'l9',packId:'p',questions:[{id:'q9',skillId:'s',review:{id:'r9'}}]});r.startLesson('l9');   // fitDailyRecord를 지나는 쓰기
 const after=JSON.parse(storage.getItem(LIFE_PROGRESS_KEY));
 assert.equal(after.keep4Room.cycleId,'cy-a');assert.deepEqual(after.unknownTop,{z:1});
 // 충돌 고르기는 값 전체를 고르므로 고른 쪽 원문에 칸이 그대로 있다(account-host resolve). 원문 왕복을 확인한다.
 assert.equal(JSON.parse(JSON.stringify(after)).keep4Room.announced,'2025-12-01');
});
test('조건 6: 8KB 한도 — 오래된 점검 문항 목록부터 줄이고 날짜·주기·고른 회차·회차 배정은 남긴다', ()=>{
 const checks=Array.from({length:20},(_,i)=>({cycleId:'cy-a',slot:'2027-06-01',at:i+1,round:1,itemIds:Array.from({length:31},(_,j)=>`item-${i}-${j}-한글🙂`),wrongItemIds:['w']}));
 const rounds=Object.fromEntries(Array.from({length:30},(_,i)=>[`cy-a:2027-${String(1+i%12).padStart(2,'0')}-${String(1+i).padStart(2,'0')}`,{round:1+i%6,at:i,done:true}]));
 const room=K.fitKeep4Room({announced:'2025-12-01',cycleId:'cy-a',needDates:['2028-01-01'],plannedRound:{cycleId:'cy-a',round:113,exam:'2027-07-04',announce:'2027-08-12',at:1},monthlyChecks:checks,checkRounds:rounds,roomDailyState:{big:'x'.repeat(20000)}});
 assert.ok(K.keep4ChapterBytes(room)<=8192);assert.equal(room.monthlyChecks[0].itemIds.length,0);assert.ok(room.monthlyChecks.at(-1).itemIds.length>0);
 assert.equal(room.announced,'2025-12-01');assert.equal(room.plannedRound.round,113);assert.equal(Object.keys(room.checkRounds).length,24);
 assert.equal(room.roomDailyState.big.length,20000);   // 방 상태는 이 장의 한도에 넣지 않고 그대로
});
test('조건 6: cycleId — 7일 안 오타 고치기는 주기 유지, 새 성적은 새 주기와 고른 회차 비우기, 지우기는 이력 남김', ()=>{
 let n=0;const uuid=()=>'id'+(++n);
 const first=K.announcedPatch(null,'2025-12-01',{now:1,uuid,today:'2026-12-14'});assert.equal(first.action,'world_keep4_date');assert.equal(first.renew,false);
 const room={...first.patch,plannedRound:{cycleId:first.patch.cycleId,round:113,exam:'2027-07-04',announce:'2027-08-12',at:1}};
 const typo=K.announcedPatch(room,'2025-12-08',{now:2,uuid,today:'2026-12-14'});assert.equal(typo.newCycle,false);assert.equal(typo.action,null);assert.equal(typo.patch.plannedRound,undefined);
 const renew=K.announcedPatch(room,'2026-12-10',{now:3,uuid,today:'2026-12-14'});assert.equal(renew.newCycle,true);assert.equal(renew.renew,true);assert.equal(renew.patch.plannedRound,null);
 const forced=K.announcedPatch(room,'2025-12-02',{choice:'new',now:3,uuid,today:'2026-12-14'});assert.equal(forced.newCycle,true);
 const cleared=K.announcedPatch(room,'',{now:4});assert.deepEqual(cleared.patch,{announced:'',announcedUpdatedAt:4,plannedRound:null});assert.equal(cleared.action,null);
 assert.equal(K.announcedPatch(room,'2025-12-01').patch,null);
 // 고른 회차의 발표일 당일에 새 발표일 → 새 주기 평소 구간
 const p=keep4Plan({announced:'2027-08-12',today:'2027-08-12',calendar:CAL,cycleId:'cy-new',plannedRound:room.plannedRound});assert.equal(p.planned,null);assert.equal(p.phase,'usual');
});
test('조건 6: 손님 새 열쇠와 옛 열쇠 — 처음 옮김, 옛 판 탭의 고침·지움을 따름, 옛 판이 다시 써도 새 칸이 남음', ()=>{
 const s=mem({[K.LEGACY_TOPIK4_KEY+'guest']:JSON.stringify({answers:[{itemId:'a'}],announced:'2025-12-01'})});
 const a=K.readGuestKeep4(s,{now:1,uuid:()=>'g1'});assert.equal(a.from,'legacy');assert.equal(a.room.announced,'2025-12-01');
 K.writeGuestKeep4(s,{...a.room,needDates:['2028-01-01']});
 // 옛 판이 답 하나를 적으며 answers와 announced만 남긴다
 s.setItem(K.LEGACY_TOPIK4_KEY+'guest',JSON.stringify({answers:[{itemId:'b'}],announced:'2025-12-01'}));
 const b=K.readGuestKeep4(s);assert.equal(b.from,'new');assert.deepEqual(b.room.needDates,['2028-01-01']);
 s.setItem(K.LEGACY_TOPIK4_KEY+'guest',JSON.stringify({answers:[],announced:'2025-12-03'}));   // 옛 판 탭의 오타 고치기
 const c=K.readGuestKeep4(s);assert.equal(c.room.announced,'2025-12-03');assert.equal(c.room.cycleId,a.room.cycleId);
 s.setItem(K.LEGACY_TOPIK4_KEY+'guest',JSON.stringify({answers:[],announced:''}));   // 옛 판 탭이 지움
 const d=K.readGuestKeep4(s);assert.equal(d.room.announced,'');
 assert.equal(K.readGuestKeep4(s).room.announced,'');   // 다시 옮기지 않는다
 const e=K.clearGuestAnnounced(mem({[K.LEGACY_TOPIK4_KEY+'guest']:JSON.stringify({answers:[],announced:'2025-12-01'})}));assert.equal(e.room.announced,'');
});
test('조건 6: 계정으로 옮기기와 물음 — 준비됨에서만, 기기 사본 먼저, 이력 있으면 한 번 묻기, 손님은 「네」일 때만', ()=>{
 assert.equal(K.keep4MoveDecision({readState:'loading',deviceAnnounced:'2025-12-01'}).kind,'wait');
 assert.equal(K.keep4MoveDecision({readState:'conflict',deviceAnnounced:'2025-12-01'}).kind,'wait');
 assert.deepEqual(K.keep4MoveDecision({readState:'ready',accountRoom:null,deviceAnnounced:'2025-12-01',guestRoom:{announced:'2024-01-01'}}),{kind:'moveDevice',date:'2025-12-01'});
 assert.deepEqual(K.keep4MoveDecision({readState:'ready',accountRoom:{announced:'2025-11-01',announcedUpdatedAt:1},deviceAnnounced:'2025-12-01'}),{kind:'askDevice',device:'2025-12-01',account:'2025-11-01'});
 // 지운 날짜(이력 있음, 빈 값)는 기기 사본으로 되살아나지 않고 묻는다
 assert.equal(K.keep4MoveDecision({readState:'ready',accountRoom:{announced:'',announcedUpdatedAt:1},deviceAnnounced:'2025-12-01'}).kind,'askDevice');
 assert.deepEqual(K.keep4MoveDecision({readState:'ready',accountRoom:null,guestRoom:{announced:'2024-01-01'}}),{kind:'askGuest',date:'2024-01-01'});
 assert.equal(K.keep4MoveDecision({readState:'ready',accountRoom:{announced:'',announcedUpdatedAt:1},guestRoom:{announced:'2024-01-01'}}).kind,'none');
 const g={announced:'2024-01-01',cycleId:'cy-g',needDates:['2027-01-01'],plannedRound:null,monthlyChecks:[],checkRounds:{'cy-g:2025-07-01':{round:2,at:1,done:true}}};
 assert.deepEqual(K.guestImportPatch(g,'no',{now:9}),{announced:'',announcedUpdatedAt:9});
 assert.equal(K.guestImportPatch(g,'yes',{now:9}).checkRounds['cy-g:2025-07-01'].done,true);
});
test('손님 새 열쇠를 쓰지 못하면 옛 열쇠도 앞 값 그대로라, 다음에 읽어도 저장하지 못한 날짜를 따라가지 않는다', ()=>{
 const full=(s,run)=>{const set=s.setItem;s.setItem=(k,v)=>{if(k===K.SCHOOL_KEEP4_GUEST)throw Error('QuotaExceededError');return set.call(s,k,v);};try{return run();}finally{s.setItem=set;}};
 const s=mem({[K.LEGACY_TOPIK4_KEY+'guest']:JSON.stringify({answers:[{itemId:'a'}],announced:'2025-12-01'})}),a=K.readGuestKeep4(s,{now:1,uuid:()=>'g1'}),old=s.getItem(K.LEGACY_TOPIK4_KEY+'guest');
 assert.equal(full(s,()=>K.writeGuestKeep4(s,{...a.room,announced:'2026-12-10',announcedUpdatedAt:2,cycleId:'g2'})).ok,false);
 assert.equal(s.getItem(K.LEGACY_TOPIK4_KEY+'guest'),old);
 const b=K.readGuestKeep4(s);assert.equal(b.from,'new');assert.equal(b.room.announced,'2025-12-01');assert.equal(b.room.cycleId,a.room.cycleId);
 // 옛 열쇠가 아예 없던 손님은 없던 대로 돌아간다
 const n=mem({});assert.equal(full(n,()=>K.writeGuestKeep4(n,{...K.emptyKeep4Room(),announced:'2026-12-10',announcedUpdatedAt:2,cycleId:'g3'})).ok,false);
 assert.equal(n.getItem(K.LEGACY_TOPIK4_KEY+'guest'),null);assert.equal(K.readGuestKeep4(n).room.announced,'');
});
test('조건 6: 호스트 — 계정 학생 기기 사본 옮기기, 손님 날짜 「네」 뒤 손님 칸에 되살아나지 않음, 행동은 새 주기에만', ()=>{
 const storage=mem({[K.LEGACY_TOPIK4_KEY+'guest']:JSON.stringify({answers:[],announced:'2024-05-05'})});
 let phase='loading',who='guest';const sent=[];
 const progress=createLifeProgress({storage,owner:'acc1',scoped:true,mode:'account',getSaveStatus:()=>({phase})});
 const host=createKeep4Host({storage,progress:()=>progress,owner:()=>who,now:()=>Date.parse('2026-12-14T03:00:00Z'),uuid:()=>'u'+sent.length,send:a=>sent.push(a)});
 assert.equal(host.snapshot().room.announced,'2024-05-05');   // 손님 처음 읽기
 who='acc1';assert.deepEqual(host.snapshot().room,null);assert.equal(host.snapshot().readState,'loading');
 assert.equal(host.saveAnnounced('2025-12-01').code,'KEEP4_NOT_READY');
 phase='synced';const s=host.snapshot();assert.deepEqual(s.ask,{kind:'guest',date:'2024-05-05'});
 assert.equal(host.answer('guest','yes').ok,true);
 assert.equal(progress.keep4Room().announced,'2024-05-05');assert.equal(K.readGuestKeep4(storage).room.announced,'');
 assert.equal(JSON.parse(storage.getItem(K.LEGACY_TOPIK4_KEY+'guest')).announced,'');
 assert.equal(host.snapshot().ask,null);assert.deepEqual(sent,[]);   // 옮기기는 행동을 보내지 않는다
 assert.equal(host.saveAnnounced('2024-05-07').ok,true);assert.deepEqual(sent,[]);   // 오타 고치기
 assert.equal(host.saveAnnounced('2026-12-10').ok,true);assert.deepEqual(sent,['world_keep4_date']);   // 앞 성적(2024-05-07)은 이미 끝남
 assert.equal(host.saveAnnounced('2026-12-01',{choice:'new'}).ok,true);assert.deepEqual(sent,['world_keep4_date','world_keep4_date','world_keep4_renew']);
 assert.equal(host.choosePlanned({round:114,exam:'2027-10-17',announce:'2027-12-09'}).ok,true);assert.equal(sent.at(-1),'world_keep4_plan');
 const plans=()=>sent.filter(a=>a==='world_keep4_plan').length;
 assert.equal(host.choosePlanned({round:114,exam:'2027-10-17',announce:'2027-12-09'}).ok,true);assert.equal(plans(),1,'같은 회차를 두 번 눌러도 한 번만 센다');
 assert.equal(host.choosePlanned({round:113,exam:'2027-07-11',announce:'2027-08-12'}).ok,true);assert.equal(plans(),2,'다른 회차는 다시 센다');
 assert.equal(host.clearPlanned('bogus').ok,false);assert.equal(host.clearPlanned('notThisTime').ok,true);assert.equal(progress.keep4Room().plannedRound,null);
 for(const a of sent)assert.ok(WORLD_ACTIONS.includes(a));
});
test('조건 6: 호스트 — 기기 사본은 이력 없는 계정에 settle이 옮기고, 이력이 있으면 묻고, 답은 본 날짜 그대로일 때만 쓴다', ()=>{
 const storage=mem({[K.LEGACY_TOPIK4_KEY+'acc2']:JSON.stringify({answers:[{itemId:'a'}],announced:'2025-12-01'})});
 const sent=[];const dev=()=>JSON.parse(storage.getItem(K.LEGACY_TOPIK4_KEY+'acc2'));
 const progress=createLifeProgress({storage,owner:'acc2',scoped:true,mode:'account',getSaveStatus:()=>({phase:'synced'})});
 const host=createKeep4Host({storage,progress:()=>progress,owner:()=>'acc2',now:()=>Date.parse('2026-12-14T03:00:00Z'),uuid:()=>'u'+sent.length,send:a=>sent.push(a)});
 // 이력 없는 계정: 묻지 않고 기기 날짜를 계정 칸으로 옮기고, 기기 사본은 날짜만 비운다(답은 남긴다)
 assert.deepEqual(host.settle(),{ok:true,moved:true});
 assert.equal(progress.keep4Room().announced,'2025-12-01');assert.equal(dev().announced,'');assert.equal(dev().answers.length,1);
 assert.equal(host.snapshot().ask,null);assert.deepEqual(sent,[]);
 // 이력이 생긴 뒤 옛 판이 기기 사본에 다른 날짜를 적었다 → 옮기지 않고 묻는다
 storage.setItem(K.LEGACY_TOPIK4_KEY+'acc2',JSON.stringify({answers:[],announced:'2025-11-20'}));
 assert.deepEqual(host.settle(),{ok:true,moved:false});
 const ask=host.snapshot().ask;assert.deepEqual(ask,{kind:'device',device:'2025-11-20',account:'2025-12-01'});
 // 물음이 뜬 뒤 다른 탭이 기기 사본을 고쳤다 → 본 날짜와 달라 쓰지도 비우지도 않는다
 storage.setItem(K.LEGACY_TOPIK4_KEY+'acc2',JSON.stringify({answers:[],announced:'2025-11-21'}));
 assert.deepEqual(host.answer('device','device',{device:ask.device,account:ask.account}),{ok:true,stale:true});
 assert.equal(progress.keep4Room().announced,'2025-12-01');assert.equal(dev().announced,'2025-11-21');
 // 새로 읽은 물음으로 답하면 쓰고, 기기 사본을 비운다
 const ask2=host.snapshot().ask;assert.equal(ask2.device,'2025-11-21');
 assert.deepEqual(host.answer('device','device',{device:ask2.device,account:ask2.account}),{ok:true});
 assert.equal(progress.keep4Room().announced,'2025-11-21');assert.equal(dev().announced,'');assert.equal(host.snapshot().ask,null);
 // 「계정 것」을 고르면 계정 날짜를 두고 기기 사본만 비운다
 storage.setItem(K.LEGACY_TOPIK4_KEY+'acc2',JSON.stringify({answers:[],announced:'2025-10-01'}));
 const ask3=host.snapshot().ask;assert.deepEqual(host.answer('device','account',{device:ask3.device,account:ask3.account}),{ok:true});
 assert.equal(progress.keep4Room().announced,'2025-11-21');assert.equal(dev().announced,'');
 // 이미 다른 탭이 답한 물음(물음이 없음)에 온 답은 쓰지 않는다
 assert.deepEqual(host.answer('device','device',{device:'2025-10-01',account:'2025-11-21'}),{ok:true,stale:true});
 assert.equal(progress.keep4Room().announced,'2025-11-21');
 assert.equal(host.answer('device','bogus').ok,false);assert.equal(host.answer('nope','yes').ok,false);
 assert.deepEqual(sent,[],'옮기기와 답은 행동을 보내지 않는다');
});
test('조건 6: 호스트 — 손님 날짜 물음이 뜬 뒤 다른 탭에서 계정에 날짜를 적었으면 「아니요」도 「네」도 계정 칸을 덮지 않는다', ()=>{
 const storage=mem({[K.LEGACY_TOPIK4_KEY+'guest']:JSON.stringify({answers:[],announced:'2024-05-05'})});
 let room=null;const sets=[];
 // 다른 탭이나 기기의 동기화가 계정 칸을 바꾸는 진도 기록(쓰기는 그대로 칸에 합친다)
 const progress={status:()=>({phase:'synced',scoped:true}),keep4Room:()=>K.normalizeKeep4Room(room)||K.emptyKeep4Room(),setKeep4Room:p=>{sets.push(p);room=K.normalizeKeep4Room({...(room||{}),...p});return {keep4Room:room};},flush:()=>Promise.resolve()};
 const host=createKeep4Host({storage,progress:()=>progress,owner:()=>'acc3',now:()=>Date.parse('2026-12-14T03:00:00Z'),uuid:()=>'x',send:()=>{}});
 K.readGuestKeep4(storage,{now:1,uuid:()=>'g'});
 const ask=host.snapshot().ask;assert.deepEqual(ask,{kind:'guest',date:'2024-05-05'});
 room={announced:'2025-12-01',announcedUpdatedAt:5,cycleId:'cy-acc',needDates:['2027-03-01'],plannedRound:{cycleId:'cy-acc',round:114,exam:'2027-10-17',announce:'2027-12-09',at:5}};
 for(const v of ['no','yes'])assert.deepEqual(host.answer('guest',v,{date:ask.date}),{ok:true,stale:true},v);
 assert.deepEqual(sets,[]);assert.equal(room.announced,'2025-12-01');assert.equal(room.plannedRound.round,114);
 assert.equal(K.readGuestKeep4(storage).room.announced,'2024-05-05','손님 사본도 비우지 않는다');
 // 손님 사본의 날짜가 그사이 바뀐 물음도 쓰지 않는다
 room=null;storage.setItem(K.LEGACY_TOPIK4_KEY+'guest',JSON.stringify({answers:[],announced:'2024-05-09'}));
 assert.deepEqual(host.answer('guest','yes',{date:'2024-05-05'}),{ok:true,stale:true});assert.deepEqual(sets,[]);
 assert.deepEqual(host.answer('guest','yes',{date:'2024-05-09'}),{ok:true});assert.equal(room.announced,'2024-05-09');
});
test('조건 6: 호스트 — 계정 진도를 다시 읽는 몇 초 동안 같은 학생에게는 직전 칸을 그대로 보이고, 그동안의 쓰기는 모두 막는다', ()=>{
 const storage=mem();let live=createLifeProgress({storage,owner:'acc5',scoped:true,mode:'account',getSaveStatus:()=>({phase:'synced'})});
 const progress=live;let loading=false,who='acc5';
 const host=createKeep4Host({storage,progress:()=>live,loading:()=>loading,owner:()=>who,now:()=>Date.parse('2026-12-14T03:00:00Z'),uuid:()=>'u',send:()=>{}});
 assert.equal(host.saveAnnounced('2025-12-01').ok,true);const before=host.snapshot();assert.equal(before.readState,'ready');
 live=null;loading=true;
 assert.deepEqual(host.snapshot(),before,'직전 칸 그대로');assert.equal(host.readState(),'loading');
 for(const out of [host.saveAnnounced('2025-11-01'),host.saveAnnounced(''),host.saveNeedDates(['2027-09-01']),host.choosePlanned({round:114,exam:'2027-10-17',announce:'2027-12-09'}),host.clearPlanned('change'),host.answer('guest','no')]){
  assert.equal(out.ok,false);assert.equal(out.code,'KEEP4_NOT_READY');assert.equal(out.readState,'loading');}
 who='acc6';assert.deepEqual(host.snapshot(),{readState:'loading',room:null,ask:null,today:'2026-12-14'},'다른 학생에게는 앞사람의 칸을 보이지 않는다');
 who='acc5';loading=false;assert.equal(host.snapshot().readState,'unreadable','세우기가 실패로 끝났으면 읽지 못함');assert.equal(host.snapshot().room,null);
 live=progress;assert.equal(host.snapshot().room.announced,'2025-12-01');
});
test('조건 6: 호스트 — 계정 진도를 불러오지 못해 기기의 기록으로 이어 가는 동안에는 묻지도 쓰지도 옮기지도 비우지도 않는다', ()=>{
 const storage=mem({[K.LEGACY_TOPIK4_KEY+'acc7']:JSON.stringify({answers:[],announced:'2025-06-01'}),[K.LEGACY_TOPIK4_KEY+'guest']:JSON.stringify({answers:[],announced:'2024-05-05'})});
 const local=createLifeProgress({storage,owner:'acc7',mode:'local'});assert.equal(local.status().scoped,false);
 const sent=[],host=createKeep4Host({storage,progress:()=>local,owner:()=>'acc7',now:()=>Date.parse('2026-12-14T03:00:00Z'),uuid:()=>'u',send:a=>sent.push(a)});
 const before=JSON.stringify([...storage.m]);
 assert.deepEqual(host.snapshot(),{readState:'unreadable',room:null,ask:null,today:'2026-12-14'});
 assert.deepEqual(host.settle(),{ok:true,moved:false});
 for(const out of [host.saveAnnounced('2025-12-01'),host.saveNeedDates(['2027-09-01']),host.choosePlanned({round:114,exam:'2027-10-17',announce:'2027-12-09'}),host.answer('guest','yes'),host.answer('device','device')])assert.equal(out.readState,'unreadable');
 assert.equal(JSON.stringify([...storage.m]),before,'기기에 있는 어느 값도 바뀌지 않는다');assert.deepEqual(sent,[]);
});
test('조건 6: 호스트 — 이 기기에 남기지 못한 쓰기(저장 공간이 참)는 썼다고 말하지 않고 기기 사본도 비우지 않으며, 자리가 나면 옮긴다', ()=>{
 const storage=mem({[K.LEGACY_TOPIK4_KEY+'acc8']:JSON.stringify({answers:[],announced:'2025-06-01'})});const device=()=>JSON.parse(storage.getItem(K.LEGACY_TOPIK4_KEY+'acc8')).announced;
 let full=true;const box={getItem:k=>storage.getItem(k),removeItem:k=>storage.removeItem(k),setItem(k,v){if(full)throw Object.assign(Error('full'),{name:'QuotaExceededError'});storage.setItem(k,v);}};
 const sent=[],progress=createLifeProgress({storage:box,owner:'acc8',scoped:true,mode:'account',getSaveStatus:()=>({phase:'synced'})});
 const host=createKeep4Host({storage,progress:()=>progress,owner:()=>'acc8',now:()=>Date.parse('2026-12-14T03:00:00Z'),uuid:()=>'u',send:a=>sent.push(a)});
 assert.equal(host.settle().ok,false);assert.equal(device(),'2025-06-01');
 host.settle();host.settle();assert.equal(device(),'2025-06-01','다시 읽어 같은 날짜로 보여도 비우지 않는다');
 const out=host.saveAnnounced('2025-07-01',{choice:'new'});assert.equal(out.ok,false);assert.deepEqual(sent,[],'저장하지 못한 날짜로 행동을 보내지 않는다');
 full=false;assert.equal(host.saveAnnounced('2025-06-01').ok,true);assert.deepEqual(host.settle(),{ok:true,moved:false});assert.equal(device(),'','저장된 뒤에는 비운다');
 // 저장하지 못한 날짜를 그대로 다시 저장하면 처음과 같은 길을 지난다
 const kept=()=>JSON.parse(storage.getItem(LIFE_PROGRESS_KEY)).keep4Room.announced,again=()=>host.saveAnnounced('2025-08-01',{choice:'new'});
 full=true;sent.length=0;assert.equal(again().ok,false);assert.equal(progress.keep4Room().announced,'2025-06-01','남지 못한 날짜는 화면의 기록에도 올리지 않는다');
 assert.equal(again().ok,false,'자리가 없는 동안에는 같은 날짜를 다시 눌러도 저장했다고 하지 않는다');assert.equal(kept(),'2025-06-01');assert.deepEqual(sent,[]);
 full=false;assert.equal(again().ok,true);assert.equal(kept(),'2025-08-01');assert.deepEqual(sent,['world_keep4_date','world_keep4_renew'],'행동은 저장된 뒤 한 번');
});
test('조건 6: 호스트 — 물음의 답을 이 기기에 남기지 못했으면 같은 물음이 남고, 다시 누르면 옮긴 뒤 사본을 비운다', ()=>{
 const make=(init,room)=>{
  const storage=mem(init);let full=false;const box={getItem:k=>storage.getItem(k),removeItem:k=>storage.removeItem(k),setItem(k,v){if(full)throw Object.assign(Error('full'),{name:'QuotaExceededError'});storage.setItem(k,v);}};
  const progress=createLifeProgress({storage:box,owner:'acc9',scoped:true,mode:'account',getSaveStatus:()=>({phase:'synced'})});if(room)progress.setKeep4Room(room);
  return {storage,progress,setFull:v=>{full=v;},host:createKeep4Host({storage,progress:()=>progress,owner:()=>'acc9',now:()=>Date.parse('2026-12-14T03:00:00Z'),uuid:()=>'u',send:()=>{}})};
 };
 const g=make({[K.LEGACY_TOPIK4_KEY+'guest']:JSON.stringify({answers:[],announced:'2024-12-20'})});
 const ask=g.host.snapshot().ask;assert.deepEqual(ask,{kind:'guest',date:'2024-12-20'});
 g.setFull(true);assert.equal(g.host.answer('guest','yes',{date:ask.date}).ok,false);assert.deepEqual(g.host.snapshot().ask,ask,'물음이 그대로 남는다');assert.equal(K.readGuestKeep4(g.storage).room.announced,'2024-12-20');
 g.setFull(false);assert.deepEqual(g.host.answer('guest','yes',{date:ask.date}),{ok:true});assert.equal(g.progress.keep4Room().announced,'2024-12-20');assert.equal(K.readGuestKeep4(g.storage).room.announced,'','옮긴 뒤에는 손님 사본을 비운다');
 const d=make({[K.LEGACY_TOPIK4_KEY+'acc9']:JSON.stringify({answers:[],announced:'2025-10-01'})},{announced:'2025-03-01',announcedUpdatedAt:1,cycleId:'cy-a'});
 const two=d.host.snapshot().ask;assert.deepEqual(two,{kind:'device',device:'2025-10-01',account:'2025-03-01'});
 d.setFull(true);assert.equal(d.host.answer('device','device',two).ok,false);assert.deepEqual(d.host.snapshot().ask,two);
 d.setFull(false);assert.deepEqual(d.host.answer('device','device',two),{ok:true});assert.equal(d.progress.keep4Room().announced,'2025-10-01');assert.equal(JSON.parse(d.storage.getItem(K.LEGACY_TOPIK4_KEY+'acc9')).announced,'');
});
test('조건 6: 호스트 — 기록이 갈렸거나 읽지 못한 뒤 다시 읽는 동안에는 그 앞의 칸을 되살려 보이지 않는다', ()=>{
 const storage=mem();let phase='synced',loading=false;
 const progress=createLifeProgress({storage,owner:'acc5',scoped:true,mode:'account',getSaveStatus:()=>({phase})});let live=progress;
 const host=createKeep4Host({storage,progress:()=>live,loading:()=>loading,owner:()=>'acc5',now:()=>Date.parse('2026-12-14T03:00:00Z'),uuid:()=>'u',send:()=>{}});
 assert.equal(host.saveAnnounced('2025-12-01').ok,true);
 for(const bad of ['conflict','unreadable']){
  phase='synced';live=progress;loading=false;assert.equal(host.snapshot().room.announced,'2025-12-01');
  if(bad==='conflict')phase='conflict';else live=null;
  assert.equal(host.snapshot().readState,bad);
  live=null;loading=true;assert.deepEqual(host.snapshot(),{readState:'loading',room:null,ask:null,today:'2026-12-14'},bad);
 }
});
test('조건 6: 호스트 — 내 기록 지우기를 기다리는 사이 로그인이 바뀌면 지금 학생의 점검 기록을 건드리지 않는다', ()=>{
 const storage=mem();let who='acc-b';
 const progress=createLifeProgress({storage,owner:'acc-b',scoped:true,mode:'account',getSaveStatus:()=>({phase:'synced'})});
 progress.setKeep4Room({announced:'2025-12-01',announcedUpdatedAt:1,cycleId:'cy-b',monthlyChecks:[{cycleId:'cy-b',slot:'2027-06-01',at:5,itemIds:['q1']}]});
 const host=createKeep4Host({storage,progress:()=>who==='guest'?null:progress,owner:()=>who,now:()=>Date.parse('2026-12-14T03:00:00Z'),uuid:()=>'u',send:()=>{}});
 assert.equal(host.clearRecords('acc-a').ok,false);assert.equal(progress.keep4Room().monthlyChecks.length,1);
 assert.equal(host.clearRecords('acc-b').ok,true);assert.deepEqual(progress.keep4Room().monthlyChecks,[]);
 who='guest';assert.equal(host.clearRecords('acc-b').ok,false);assert.equal(host.clearRecords('guest').ok,true);
});
test('조건 6: 호스트 — 다른 주기의 고른 회차는 손님과 계정 모두 다음 쓰기에서 지우고, 주기를 바꾸는 쓰기는 쓴 뒤의 칸으로 본다', ()=>{
 const planned=cycleId=>({cycleId,round:114,exam:'2027-10-17',announce:'2027-12-09',at:1});
 // 손님: 고른 회차가 다른 주기(cy-old)에 묶인 칸 → 필요한 날만 적어도 함께 지운다
 const gs=mem();
 K.writeGuestKeep4(gs,{...K.emptyKeep4Room(),announced:'2025-12-01',announcedUpdatedAt:1,cycleId:'cy-new',plannedRound:planned('cy-old')});
 const guest=createKeep4Host({storage:gs,owner:()=>'guest',now:()=>Date.parse('2026-12-14T03:00:00Z'),uuid:()=>'g',send:()=>{}});
 assert.equal(guest.saveNeedDates(['2027-09-01']).ok,true);
 assert.equal(K.readGuestKeep4(gs).room.plannedRound,null);assert.deepEqual(K.readGuestKeep4(gs).room.needDates,['2027-09-01']);
 // 같은 주기의 고른 회차는 남는다
 K.writeGuestKeep4(gs,{...K.readGuestKeep4(gs).room,plannedRound:planned('cy-new')});
 assert.equal(guest.saveNeedDates(['2027-09-02']).ok,true);assert.equal(K.readGuestKeep4(gs).room.plannedRound.round,114);
 // 계정: 이어 가기로 주기가 다른 주기로 바뀌면, 바뀐 뒤의 칸으로 보아 앞 주기의 고른 회차를 지운다
 const as=mem();
 const progress=createLifeProgress({storage:as,owner:'acc4',scoped:true,mode:'account',getSaveStatus:()=>({phase:'synced'})});
 progress.setKeep4Room({announced:'2025-12-01',announcedUpdatedAt:1,cycleId:'cy-a',plannedRound:planned('cy-a')});
 const acc=createKeep4Host({storage:as,progress:()=>progress,owner:()=>'acc4',now:()=>Date.parse('2026-12-14T03:00:00Z'),uuid:()=>'n',send:()=>{}});
 assert.equal(acc.saveAnnounced('2025-12-03',{choice:'resume',resumeCycleId:'cy-z'}).ok,true);
 assert.equal(progress.keep4Room().cycleId,'cy-z');assert.equal(progress.keep4Room().plannedRound,null);
 // 앞의 칸에 이미 다른 주기의 고른 회차가 남아 있었으면 필요한 날 쓰기에서 지운다
 progress.setKeep4Room({plannedRound:planned('cy-old')});
 assert.equal(acc.saveNeedDates(['2027-09-01']).ok,true);assert.equal(progress.keep4Room().plannedRound,null);
});
test('조건 2: 호스트 — 발표일은 2010-01-01부터 오늘까지만 받고, 거절한 날짜로 행동을 보내지 않는다', ()=>{
 const sent=[],storage=mem();
 const host=createKeep4Host({storage,owner:()=>'guest',now:()=>Date.parse('2026-12-14T03:00:00Z'),uuid:()=>'g',send:a=>sent.push(a)});
 for(const bad of ['2026-12-15','2027-01-01','2009-12-31','2026-02-30'])assert.equal(host.saveAnnounced(bad).code,'KEEP4_BAD_DATE',bad);
 assert.deepEqual(sent,[]);assert.equal(K.readGuestKeep4(storage).room.announced,'');
 assert.equal(host.saveAnnounced('2010-01-01').ok,true);assert.equal(host.saveAnnounced('2026-12-14').ok,true);   // 앞 성적(2010)은 이미 끝나 다시 받기 행동은 없다
 assert.deepEqual(sent,['world_keep4_date','world_keep4_date']);
 assert.equal(host.saveAnnounced('').ok,true,'지우기는 날짜 검사 없이 받는다');
});
test('조건 7: 방 없이 회차 배정 — 끝내지 않은 슬롯은 같은 회차, 끝낸 표시는 지우기 뒤에도 남고, 창이 옮겨도 끝낸 회차를 새로 열지 않음', ()=>{
 let room=K.emptyKeep4Room();const apply=p=>{if(p)room=K.normalizeKeep4Room({...room,...p});};
 const a=K.pickCheckRound(room,{cycleId:'cy-a',slot:'2027-06-01',now:1});assert.equal(a.round,1);apply(a.patch);
 const again=K.pickCheckRound(room,{cycleId:'cy-a',slot:'2027-06-01',now:2});assert.equal(again.round,1);assert.equal(again.reopened,true);assert.equal(again.patch,null);
 apply(K.finishCheckRound(room,{cycleId:'cy-a',slot:'2027-06-01'}));
 apply({monthlyChecks:[{cycleId:'cy-a',slot:'2027-06-01',at:3,round:1,itemIds:['x']}]});
 apply(K.clearRecordsPatch());assert.deepEqual(room.monthlyChecks,[]);assert.equal(room.checkRounds['cy-a:2027-06-01'].done,true);
 const done=K.pickCheckRound(room,{cycleId:'cy-a',slot:'2027-06-01',now:4});assert.equal(done.done,true);assert.equal(done.patch,null);
 // 필요한 날을 고쳐 슬롯 시작일이 옮겨 감 → 새 슬롯은 쓰지 않은 2회차
 const moved=K.pickCheckRound(room,{cycleId:'cy-a',slot:'2027-06-15',now:5});assert.equal(moved.round,2);apply(moved.patch);
 for(let i=3;i<=6;i++){const r=K.pickCheckRound(room,{cycleId:'cy-a',slot:`2028-0${i}-01`,now:5+i});assert.equal(r.round,i);apply(r.patch);}
 const reuse=K.pickCheckRound(room,{cycleId:'cy-a',slot:'2028-09-01',now:20});assert.equal(reuse.round,1);assert.equal(reuse.reused,true);
 assert.equal(K.pickCheckRound(room,{cycleId:'cy-b',slot:'2028-09-01',now:21}).round,1);   // 다른 주기는 따로
 assert.throws(()=>K.pickCheckRound(room,{cycleId:'',slot:'2028-01-01'}));
});
test('조건 7: 손님 내 기록 지우기는 답과 점검 기록만', ()=>{
 const s=mem({[K.LEGACY_TOPIK4_KEY+'guest']:JSON.stringify({answers:[{itemId:'a'}],announced:'2025-12-01'})});
 const {room}=K.readGuestKeep4(s,{uuid:()=>'g'});K.writeGuestKeep4(s,{...room,monthlyChecks:[{cycleId:room.cycleId,slot:'2027-06-01',at:1}],checkRounds:{[`${room.cycleId}:2027-06-01`]:{round:1,at:1,done:true}}});
 K.clearGuestRecords(s);
 const after=K.readGuestKeep4(s).room;assert.deepEqual(after.monthlyChecks,[]);assert.equal(after.announced,'2025-12-01');assert.equal(Object.keys(after.checkRounds).length,1);
 assert.deepEqual(JSON.parse(s.getItem(K.LEGACY_TOPIK4_KEY+'guest')).answers,[]);
});
test('조건 8: 주간 계획에 쓸 학습 설정 바뀜', ()=>{
 const planned={exam:'2027-10-17'};
 const full=K.keep4ProfileChange({reasons:['travel','work','hobby']},planned);assert.equal(full.reasonsFull,true);assert.ok(!full.next.reasons);
 assert.deepEqual(K.keep4ProfileChange({reasons:['travel','work','hobby']},planned,{swapReason:'hobby'}).next.reasons,['travel','work','exam']);
 const six=K.keep4ProfileChange({reasons:['exam'],examType:'topik2',targetGrade:6,examMode:'pbt',examDate:'2027-10-17',weeklyMinutes:60},planned);assert.equal(six.aligned,true);
 assert.equal(K.keep4ProfileChange({reasons:['exam'],examType:'topik2',targetGrade:3},planned).next.targetGrade,4);
 for(const [w,ask,after] of [[30,true,60],[60,false,undefined],[120,true,60],[180,true,60],[null,false,60],[undefined,false,60]]){
  const r=K.keep4ProfileChange({reasons:['exam'],examType:'topik2',targetGrade:4,examMode:'pbt',examDate:'2027-10-17',weeklyMinutes:w},planned);
  assert.equal(r.weeklyAsk,ask,String(w));assert.equal(r.next.weeklyMinutes,after,String(w));
 }
 assert.equal(K.keep4ProfileChange({reasons:['exam'],examType:'topik2',targetGrade:4,examMode:'pbt',examDate:'2027-10-17',weeklyMinutes:120},planned,{keepWeekly:true}).aligned,true);
 const other=K.keep4ProfileChange({reasons:['exam'],examType:'topik2',targetGrade:4,examMode:'pbt',examDate:'2027-07-04',weeklyMinutes:60},planned);
 assert.deepEqual(other.changes,[{field:'examDate',before:'2027-07-04',after:'2027-10-17'}]);
 assert.deepEqual(K.keep4SkipLine({reasons:['exam'],examDate:'2027-10-17'},planned),{kind:'aligned',examDate:'2027-10-17'});
 assert.deepEqual(K.keep4SkipLine({reasons:['exam'],examDate:'2027-07-04'},planned),{kind:'otherDate',examDate:'2027-07-04'});
 assert.deepEqual(K.keep4SkipLine({reasons:['travel']},planned),{kind:'none'});
});
// 공개 빌드(tools/build-world-app-public.mjs)는 「내 4급」 파일이 부르는 주소를 공개본 자리로 바꾼다. 호스트가 부르는 학교 파일이 하나에서 둘로
// 늘었는데 빌드는 하나라고 세어 시작하자마자 멈췄다(2026-12-15). 빌드 본문은 큰 자산이 있어야 돌므로 그 파일을 다루는 줄만 꺼내 지금 원천에 돌린다.
for(const [relative,source,from,folder] of [
 ['keep4/keep4-host.mjs','../keep4/keep4-host.mjs','../school/','../../school-front/'],
 ['school/dev-host.mjs','../../school-front/dev-host.mjs','../keep4/','../keep4/'],
])test(`공개 빌드는 ${relative}이 부르는 주소를 지금 원천 그대로 모두 바꾼다`,()=>{
 const here=value=>new URL(value,import.meta.url),build=readFileSync(here('../../../tools/build-world-app-public.mjs'),'utf8').split(/\r?\n/);
 const mine=build.filter(line=>line.trim().startsWith(`if(relative==='${relative}')`));assert.equal(mine.length,1,`${relative}을 다루는 줄은 하나다`);
 const after=new Function('relative','text',`${mine[0]}\nreturn text;`)(relative,readFileSync(here(source),'utf8'));
 const called=[...after.matchAll(/\bfrom\s*'([^']+)'/g)].map(match=>match[1]).filter(value=>value.startsWith(from));
 assert.ok(called.length>0,'바뀐 주소가 있다');
 for(const value of called)assert.ok(existsSync(here(folder+value.slice(from.length))),`${value}의 원천이 있다`);
 assert.doesNotMatch(after,/\bfrom\s*'[^']*(?:school-front|synk-world-app)\//,'원천 폴더 이름이 주소에 남지 않는다');
});
