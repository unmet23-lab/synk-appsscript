'use strict';
// tools/lib/제미나이역할.js — Gemini 웹(아르곤웹)과 agy 구독 통로가 함께 쓰는 역할 계정 표(12-07 유호님
// 「계정마다 역할별로 세션 나눠서 집행하면 서버에 문제가 없을것같은데, 지금 77yuhbs unmet23 unmet25 yuhobuilds 이렇게 울트라 200달러 결재한 계정이 4개나 있잖아」)
const test = require('node:test');
const assert = require('node:assert/strict');
const 역할 = require('../tools/lib/제미나이역할.js');

const 울트라 = ['77yuhbs', 'unmet23', 'unmet25', 'unmet29', '77unmet', 'yuhobuilds'];

test('역할마다 맨 앞 계정이 서로 다르고, 모든 역할이 울트라 여섯 계정을 다 쓴다(막히면 다음 계정)', () => {
  assert.deepEqual([...역할.역할들].sort(), ['기본', '맹검', '카본검수', '현지어대조'].sort());
  const 맨앞 = 역할.역할들.map((r) => 역할.역할계정(r)[0]);
  assert.equal(new Set(맨앞).size, 맨앞.length, '맹검 · 카본검수 · 현지어대조 · 기본(이미지 확인 등)이 서로 다른 계정에서 먼저 돈다');
  assert.deepEqual(Object.fromEntries(역할.역할들.map((r) => [r, 역할.역할계정(r)[0]])), { 맹검: '77yuhbs', 카본검수: 'unmet25', 현지어대조: 'unmet23', 기본: 'yuhobuilds' });
  assert.deepEqual(Object.fromEntries(역할.역할들.map((r) => [r, [...역할.역할계정(r)]])), {
    맹검: ['77yuhbs', 'yuhobuilds', 'unmet25', 'unmet29', '77unmet', 'unmet23'],
    카본검수: ['unmet25', 'unmet29', 'yuhobuilds', '77unmet', '77yuhbs', 'unmet23'],
    현지어대조: ['unmet23', 'unmet29', 'unmet25', '77unmet', 'yuhobuilds', '77yuhbs'],
    기본: ['yuhobuilds', '77unmet', 'unmet25', 'unmet23', 'unmet29', '77yuhbs'],
  });
  for (const r of 역할.역할들) assert.deepEqual([...역할.역할계정(r)].sort(), [...울트라].sort(), r);
  for (const r of 역할.역할들) for (const 이름 of 역할.역할계정(r)) assert.doesNotMatch(이름, /@/, '공개 저장소 — 메일 앞부분만');
  assert.ok(Object.isFrozen(역할.역할표) && 역할.역할들.every((r) => Object.isFrozen(역할.역할표[r])));
});

test('역할 이름 — 비면 기본, 앞뒤 빈칸은 걷고, 모르는 이름 · 물려받은 속성 이름은 거절', () => {
  assert.equal(역할.역할정하기(), '기본');
  assert.equal(역할.역할정하기(''), '기본');
  assert.equal(역할.역할정하기('  맹검 '), '맹검');
  assert.throws(() => 역할.역할정하기('이미지'), /모르는 Gemini 역할 「이미지」/);
  assert.throws(() => 역할.역할정하기('toString'), /모르는 Gemini 역할/);
  assert.throws(() => 역할.역할정하기('__proto__'), /모르는 Gemini 역할/);
});

test('역할차례로 — 표 차례가 먼저, 표에 없는 것은 받은 차례 그대로 뒤에, 대소문자는 안 가리고, 받은 목록은 바꾸지 않는다', () => {
  const 목록 = ['unmet22', 'UNMET29', 'x', '77yuhbs', 'UNMET25', 'yuhobuilds', 'unmet23'];
  assert.deepEqual(역할.역할차례로(목록, '카본검수'), ['UNMET25', 'UNMET29', 'yuhobuilds', '77yuhbs', 'unmet23', 'unmet22', 'x']);
  assert.deepEqual(역할.역할차례로(목록, '현지어대조'), ['unmet23', 'UNMET29', 'UNMET25', 'yuhobuilds', '77yuhbs', 'unmet22', 'x']);
  assert.deepEqual(목록, ['unmet22', 'UNMET29', 'x', '77yuhbs', 'UNMET25', 'yuhobuilds', 'unmet23']);
  const 객체 = [{ 이름: 'b', 계정: 'unmet25' }, { 이름: 'a', 계정: '77yuhbs' }, { 이름: 'n', 계정: null }];
  assert.deepEqual(역할.역할차례로(객체, '맹검', (o) => o.계정).map((o) => o.이름), ['a', 'b', 'n']);
  assert.deepEqual(역할.역할차례로([], '기본'), []);
  const 여섯 = ['unmet23', 'UNMET29', '77yuhbs', 'unmet25', 'yuhobuilds', '77UNMET'];
  assert.deepEqual(역할.역할차례로(여섯, '기본'), ['yuhobuilds', '77UNMET', 'unmet25', 'unmet23', 'UNMET29', '77yuhbs']);
  assert.deepEqual(역할.역할차례로(여섯, '맹검'), ['77yuhbs', 'yuhobuilds', 'unmet25', 'UNMET29', '77UNMET', 'unmet23']);
  assert.deepEqual(역할.역할차례로(여섯, '카본검수'), ['unmet25', 'UNMET29', 'yuhobuilds', '77UNMET', '77yuhbs', 'unmet23']);
  assert.deepEqual(역할.역할차례로(여섯, '현지어대조'), ['unmet23', 'UNMET29', 'unmet25', '77UNMET', 'yuhobuilds', '77yuhbs']);
  assert.deepEqual(여섯, ['unmet23', 'UNMET29', '77yuhbs', 'unmet25', 'yuhobuilds', '77UNMET']);
});

// 12-18 유호님이 Ultra 구독을 77yuhbs(가족 synk.yuh · unmet22) · unmet23 · unmet29 셋으로 줄이고 나머지 갱신을 껐다.
// 12-19 「정리해 줘」 — 끝나는 날에 맞춰 웹 카본 줄 · AI 스튜디오 · agy · Flow가 그 계정을 저절로 빼게.
test('구독끝남(12-19) — 해지한 세 계정은 끝나는 날 0시(서울)부터 끝남, 유지 · 가족 · 모르는 계정은 늘 아님, 대소문자와 앞뒤 빈칸은 안 가린다', () => {
  const 서울 = (s) => Date.parse(`${s}+09:00`);
  assert.deepEqual({ ...역할.구독끝 }, { yuhobuilds: '2027-01-04', unmet25: '2027-01-05', '77unmet': '2027-01-09' });
  assert.ok(Object.isFrozen(역할.구독끝));
  assert.equal(역할.구독끝남('yuhobuilds', 서울('2027-01-03T23:59:59')), false);
  assert.equal(역할.구독끝남('yuhobuilds', 서울('2027-01-04T00:00:00')), true);
  assert.equal(역할.구독끝남(' YuhoBuilds ', 서울('2027-01-04T09:00:00')), true);
  assert.equal(역할.구독끝남('unmet25', 서울('2027-01-04T23:59:59')), false);
  assert.equal(역할.구독끝남('unmet25', new Date(서울('2027-01-05T00:00:00'))), true, 'Date도 받는다');
  assert.equal(역할.구독끝남('77unmet', 서울('2027-01-08T23:59:59')), false);
  assert.equal(역할.구독끝남('77UNMET', 서울('2027-01-09T00:00:00')), true);
  for (const 남는 of ['77yuhbs', 'unmet23', 'unmet29', 'synk.yuh', 'unmet22', '기본', '', null, undefined, 'toString', '__proto__', 'constructor']) {
    assert.equal(역할.구독끝남(남는, 서울('2030-01-01T00:00:00')), false, String(남는));
  }
  assert.equal(역할.구독끝시각('77unmet'), 서울('2027-01-09T00:00:00'));
  assert.equal(역할.구독끝시각('unmet29'), null);
});

test('세 계정이 다 끝난 1월 9일 뒤 — 남는 계정에서 맹검 77yuhbs · 카본검수 unmet29 · 기본은 카본검수와 겹치지 않게 unmet23부터, 가족 줄은 뒤에', () => {
  const 줄계정 = ['77yuhbs', 'unmet25', '77unmet', 'synk.yuh', 'unmet22', 'yuhobuilds', 'unmet23', 'unmet29'];
  const 남은 = (r, 때) => 역할.역할차례로(줄계정, r).filter((a) => !역할.구독끝남(a, Date.parse(`${때}+09:00`)));
  assert.deepEqual(Object.fromEntries(역할.역할들.map((r) => [r, 남은(r, '2027-01-10T00:00:00')])), {
    맹검: ['77yuhbs', 'unmet29', 'unmet23', 'synk.yuh', 'unmet22'],
    카본검수: ['unmet29', '77yuhbs', 'unmet23', 'synk.yuh', 'unmet22'],
    현지어대조: ['unmet23', 'unmet29', '77yuhbs', 'synk.yuh', 'unmet22'],
    기본: ['unmet23', 'unmet29', '77yuhbs', 'synk.yuh', 'unmet22'],
  });
  // 끝나기 전에는 해지한 계정의 남은 Ultra를 먼저 쓴다 — 1월 4일 하루 전 기본은 yuhobuilds부터, 1월 5일에는 77unmet부터
  assert.equal(남은('기본', '2027-01-03T12:00:00')[0], 'yuhobuilds');
  assert.equal(남은('기본', '2027-01-05T12:00:00')[0], '77unmet');
  assert.deepEqual(남은('카본검수', '2027-01-05T12:00:00').slice(0, 3), ['unmet29', '77unmet', '77yuhbs']);
});

test('구독시계(12-19): SYNK_GEMINI_SUB_NOW가 있으면 그 시각, 시험 안에서 없으면 2026-12-19 정오, 실제 실행은 지금', () => {
  assert.equal(역할.구독시계({ SYNK_GEMINI_SUB_NOW: '2027-01-04T00:00:00+09:00' }), Date.parse('2027-01-04T00:00:00+09:00'));
  assert.equal(역할.구독시계({ NODE_TEST_CONTEXT: 'child' }), Date.parse('2026-12-19T12:00:00+09:00'));
  assert.equal(역할.구독시계({ NODE_TEST_CONTEXT: 'child', SYNK_GEMINI_SUB_NOW: '틀린 글' }), Date.parse('2026-12-19T12:00:00+09:00'));
  const 앞 = Date.now();
  const v = 역할.구독시계({});
  assert.ok(v >= 앞 && v <= Date.now(), '실제 실행은 Date.now()');
});
