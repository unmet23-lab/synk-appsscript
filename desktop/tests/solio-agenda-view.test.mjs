import test from 'node:test';
import assert from 'node:assert/strict';
import {parse,wallTime} from '../src/solio-agenda-clock.cjs';
import {epochFromZoneInputs,partsInZone,isLikelyAgendaGoal,requestChiefAgendaOpen,consumeChiefAgendaOpen} from '../renderer/solio-agenda-view.mjs';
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
