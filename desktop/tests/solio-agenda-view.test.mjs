import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createAgenda} from '../src/solio-agenda.cjs';
import {createMiniWindow} from './fixtures/mini-dom.mjs';
import {parse,wallTime} from '../src/solio-agenda-clock.cjs';
import {createSolioAgenda,epochFromZoneInputs,partsInZone,isLikelyAgendaGoal,requestChiefAgendaOpen,consumeChiefAgendaOpen} from '../renderer/solio-agenda-view.mjs';
test('voice to form and saved instant agree across day boundaries',()=>{
  for(const zone of ['Asia/Seoul','America/Los_Angeles','Asia/Kathmandu','UTC']){
    const now=wallTime('2026-12-16','11:30',zone);
    for(const [spoken,expected] of [['오후 3시','15:00'],['밤 열한 시','23:00'],['오전 12시','00:00']]){
      const text='다음 주 금요일 '+spoken+'에 거래처 미팅 잡아줘';
      assert.ok(isLikelyAgendaGoal(text));
      const parsed=parse(text,{now,zone});
      const {dateStr,timeStr}=partsInZone(parsed.start,zone);
      assert.equal(dateStr,'2026-12-25');
      assert.equal(timeStr,expected);
      assert.equal(epochFromZoneInputs(dateStr,timeStr,zone),parsed.start);
    }
    assert.equal(epochFromZoneInputs('2026-02-30','13:00',zone),null);
  }
});
test('today selection is consumed only once by its own chief',()=>{
 const a={},b={};
 requestChiefAgendaOpen(a,{eventId:'sample',compartment:'company'});
 assert.equal(consumeChiefAgendaOpen(b),null);
 assert.equal(consumeChiefAgendaOpen(a)?.eventId,'sample');
 assert.equal(consumeChiefAgendaOpen(a),null);
});
test('chief separates requests for meeting materials from bookings',()=>{
  for(const text of ['다음 주 회의 자료 정리해 줘','상담 내용 확인해 줘','다음 주 회의록 작성해 줘','미팅 자료 준비해 줘','회의에 필요한 시장 조사해 줘']){
    assert.equal(isLikelyAgendaGoal(text),false,text);
  }
  for(const text of ['내일 오후 세 시에 홈페이지 회의 잡아줘','내일 미팅 등록해줘','금요일 오후 3시 거래처 미팅','오늘 일정 확인해줘','오늘 일정 요약해줘','미팅 잡고 자료 준비해']){
    assert.equal(isLikelyAgendaGoal(text),true,text);
  }
});
/* 진짜 일정 본체에 어제 끝난 약속 하나를 심고, 그 약속을 펼친 방을 그린다 */
async function pastRoom(t,compartment,title){
  const userData=fs.mkdtempSync(path.join(os.tmpdir(),'synk-agenda-room-')),day=86400000;let back=3*day;
  const service=createAgenda({userData,zone:'Asia/Seoul',now:()=>Date.now()-back,safeStorage:{isEncryptionAvailable:()=>true,encryptString:v=>Buffer.from(v),decryptString:v=>v.toString()},getAuthState:()=>({signedIn:true,account:{synk_user_id:'alice'},sessionGeneration:1})});
  const list=async()=>service.invoke({action:'list',compartment}),l=await list();
  const saved=await service.invoke({action:'save',compartment,session:l.session,revision:l.revision,title,start:Date.now()-2*day,minutes:60,before:0,after:0,notes:''});
  assert.equal(saved.ok,true,JSON.stringify(saved));back=0;
  const {document:doc}=createMiniWindow(),view=createSolioAgenda({doc,api:{agenda:v=>service.invoke(v)},getCompartment:()=>compartment});
  doc.body.append(view.element);t.after(()=>{view.onRoomClose();service.close();fs.rmSync(userData,{recursive:true,force:true});});
  view.onRoomOpen(compartment,{compartment,eventId:saved.id});
  const until=async(f,why)=>{for(let i=0;i<400;i++){if(f())return;await new Promise(r=>setTimeout(r,5));}assert.fail(why+': '+view.element.textContent.slice(0,400));};
  await until(()=>view.element.querySelector('.ag-detail-title')?.textContent===title,'펼친 약속');
  return {list,until,detail:()=>view.element.querySelector('.ag-detail').textContent,ways:()=>[...view.element.querySelectorAll('[data-ag-act="set-result"]')]};
}
test('끝난 회사 약속은 방에서도 어떻게 끝났는지 답한다',async t=>{
  const r=await pastRoom(t,'company','다온상점 미팅');
  assert.match(r.detail(),/지난 약속.*어떻게 끝났나요\?/);
  assert.deepEqual(r.ways().map(b=>b.textContent),['잘 마쳤어요','자료를 보내기로 했어요','거절하셨어요']);
  r.ways()[0].click();
  await r.until(()=>/잘 마침/.test(r.detail()),'적힌 결과');
  assert.equal((await r.list()).events[0].result,'completed');
});
test('개인 일정에는 결과를 적는 자리가 없다. 본체가 받지 않는 단추를 보이지 않는다',async t=>{
  const r=await pastRoom(t,'personal','치과');
  assert.match(r.detail(),/지난 약속/);
  assert.doesNotMatch(r.detail(),/결과|어떻게 끝났나요/);
  assert.deepEqual(r.ways(),[]);
});
