'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { groupOf, start, end, trials, plan } = require('../tools/유튜브편성확인.cjs');
const us = 'lab-us-youtube', br = 'lab-br-youtube';
test('26개 채널이 하나씩만 배정되고 시험과 주력은 분리된다', () => {
  const accounts = require('../docs/마케팅/sns-계정.json').accounts;
  assert.deepEqual(Object.keys(groupOf).sort(),Object.keys(accounts).filter(k=>accounts[k].platform==='youtube').sort());
  assert.equal(Object.keys(groupOf).length,26);
  for (const [key,g] of Object.entries(groupOf)) {
    assert.equal(Boolean(accounts[key].dailyBlocked),g === '휴식',key);
    if (g !== '주력') assert.ok(!accounts[key].dailyLine,key);
  }
  assert.deepEqual(Object.keys(groupOf).filter(k=>groupOf[k]==='주력'),['synkbrief-youtube','yuhobuilds-youtube','lab-youtube','pulse-youtube']);
  assert.deepEqual(Object.keys(groupOf).filter(k=>groupOf[k]==='시험'),[us,br]);
});
test('두 시장의 공개 목표는 14일 안에 있고 마지막 편도 첫날 집계 가능', () => {
  assert.equal(end-start,14*86400000);
  assert.equal(trials[us].length,4);
  assert.equal(trials[br].length,6);
  const list = plan(start).slots;
  assert.equal(new Set(list.map(s=>s.한국)).size,10);
  for (const slot of list) assert.ok(Date.parse(slot.local)>=start && Date.parse(slot.local)+86400000<=end);
  assert.equal(list.find(x=>x.account===us).한국,'2026-12-20 11:00');
  assert.equal(list.find(x=>x.account===br).한국,'2026-12-20 01:00');
  assert.equal(plan(start-1).phase,'시작 전');
  for (const s of plan(end).slots) assert.equal(s.action,'시험 종료');
  assert.equal(plan(Date.parse(trials[us][0])).slots[0].action,'마감');
  assert.equal(plan(start).slots.at(-1).action,'대기');
});
test('같은 현지 시각의 기존 편, 보류, 재시도, 중복, 범위 밖 원고를 구분', () => {
  const item = {account:us,folder:'가',time:Date.parse('2026-12-20T11:00:00+09:00')};
  const first = rows=>plan(start,rows).slots[0].action;
  assert.equal(first([]),'제작 후보');
  assert.equal(first([{...item,state:'원고'}]),'기존 편 확인');
  for (const state of ['보류','예약됨','취소됨','거는 중','실패','지움','게시됨','제외']) {
    assert.equal(first([{...item,state}]),'신규 제외');
  }
  assert.equal(first([item,{...item,folder:'나'}]),'중복 확인');
  assert.equal(plan(start,[{...item,time:end}]).시험표밖.length,1);
});
