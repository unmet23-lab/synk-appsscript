'use strict';

/* 글 전용 PC 예약의 카본을 웹 카본이 먼저 받을지 정하는 한 곳(tools/lib/카본웹먼저.js, 12-16 「이것도 전부 옮겨」).
 * 진짜 웹 · agy는 부르지 않는다. 환경은 매번 새 객체로 넘긴다. */
const test = require('node:test');
const assert = require('node:assert/strict');
const 판 = require('../tools/lib/카본웹먼저.js');

test('웹 바닥은 답분 20 · 제한 35분이고, 웹 최대 시간은 줄 기다림 + 보낸 뒤 기다림(73분, 100KB 넘는 의뢰는 83분)이다', () => {
  assert.deepEqual({ ...판.웹바닥 }, { 제한ms: 35 * 60_000, 답분: 20 });
  assert.ok(Object.isFrozen(판.웹바닥));
  assert.equal(판.웹최대ms(), 73 * 60_000);
  assert.equal(판.웹최대ms({ 답분: 30 }), 83 * 60_000);
  assert.equal(판.웹최대ms({ 제한ms: 50 * 60_000, 답분: 20 }), 100 * 60_000, '제한이 보낸 뒤 기다림보다 길면 제한을 두 번 쓴다');
});

test('웹답분: 의뢰가 100KB(UTF-8 바이트)를 넘으면 30, 그 밖은 20', () => {
  assert.equal(판.웹답분(''), 20);
  assert.equal(판.웹답분(undefined), 20);
  assert.equal(판.웹답분('a'.repeat(100_000)), 20);
  assert.equal(판.웹답분('a'.repeat(100_001)), 30);
  assert.equal(판.웹답분('가'.repeat(33_334)), 30, '한글은 한 자가 3바이트다');
});

test('웹먼저인가: 이 PC(Windows)에서만, 가짜 agy 시험과 손 스위치 SYNK_CARBON_ROUTE=agy는 agy로 남긴다', () => {
  assert.equal(판.웹먼저인가({ env: {}, 플랫폼: 'win32' }), true);
  assert.equal(판.웹먼저인가({ env: {}, 플랫폼: 'linux' }), false, '서버에는 ego 브라우저가 없다');
  assert.equal(판.웹먼저인가({ env: {}, 플랫폼: 'darwin' }), false);
  assert.equal(판.웹먼저인가({ env: { SYNK_CARBON_ROUTE: 'agy' }, 플랫폼: 'win32' }), false);
  assert.equal(판.웹먼저인가({ env: { SYNK_AGY_BIN: 'C:/임시/fake-agy.js' }, 플랫폼: 'win32' }), false, '가짜 agy로 도는 시험은 진짜 웹에 가지 않는다');
  assert.equal(판.웹먼저인가({ env: { SYNK_AGY_BIN: 'C:/임시/fake-agy.mjs' }, 플랫폼: 'win32' }), false);
  assert.equal(판.웹먼저인가({ env: { SYNK_AGY_BIN: 'C:/Users/u/AppData/Local/agy/bin/agy.exe' }, 플랫폼: 'win32' }), true, '진짜 agy 자리는 웹 먼저 그대로');
});

test('웹먼저인가: 검수라고 준 글은 2027-01-03까지 아니오이고 1월 4일부터 예다 — 검수가 아닌 글은 그동안에도 예(12-24)', () => {
  const 본 = (더) => 판.웹먼저인가({ env: {}, 플랫폼: 'win32', ...더 });
  const 안에 = Date.parse('2026-12-25T09:00:00+09:00'), 뒤 = Date.parse('2027-01-04T00:00:00+09:00');
  assert.equal(본({ 검수: true, 지금: 안에 }), false);
  assert.equal(본({ 검수: true, 지금: 뒤 }), true);
  assert.equal(본({ 지금: 안에 }), true);
  assert.equal(본({ 검수: true, 지금: 안에, env: { SYNK_CARBON_ROUTE: '웹' } }), true, '손으로 웹을 고르면 그대로');
});

test('막힘줄: 까닭을 한 줄로 접어 200자 안에 남긴다', () => {
  assert.equal(판.막힘줄(new Error('카본 웹으로 보내지 못했다\n(줄이 모두 막혔거나 꺼짐)')),
    '참고: 카본 웹 막힘 — 같은 요청을 agy로 한 번 넘긴다(카본 웹으로 보내지 못했다 (줄이 모두 막혔거나 꺼짐))');
  const 긴 = 판.막힘줄('가'.repeat(500));
  assert.ok(긴.length < 260 && 긴.endsWith(`${'가'.repeat(200)})`));
});
