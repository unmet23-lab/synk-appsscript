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
    기본: ['yuhobuilds', '77unmet', 'unmet25', 'unmet29', '77yuhbs', 'unmet23'],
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
  assert.deepEqual(역할.역할차례로(여섯, '기본'), ['yuhobuilds', '77UNMET', 'unmet25', 'UNMET29', '77yuhbs', 'unmet23']);
  assert.deepEqual(역할.역할차례로(여섯, '맹검'), ['77yuhbs', 'yuhobuilds', 'unmet25', 'UNMET29', '77UNMET', 'unmet23']);
  assert.deepEqual(역할.역할차례로(여섯, '카본검수'), ['unmet25', 'UNMET29', 'yuhobuilds', '77UNMET', '77yuhbs', 'unmet23']);
  assert.deepEqual(역할.역할차례로(여섯, '현지어대조'), ['unmet23', 'UNMET29', 'unmet25', '77UNMET', 'yuhobuilds', '77yuhbs']);
  assert.deepEqual(여섯, ['unmet23', 'UNMET29', '77yuhbs', 'unmet25', 'yuhobuilds', '77UNMET']);
});
