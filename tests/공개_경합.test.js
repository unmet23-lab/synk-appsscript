'use strict';
// 공개 도구(tools/공개.js)의 push 경합과, 미리 보기 뒤 내 파일이 바뀐 때다.
// 12-20 한 파일에 있던 시험을 글자 그대로 옮겼다. 나눈 까닭과 자리는 tests/lib/공개판.cjs 머리에 있다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { 도구, 쓰기, 새공개본 } = require('./lib/공개판.cjs');

test('push 경합: 커밋을 만든 뒤 남이 먼저 올리면 거절을 받고 새 판 위에서 다시 만든다', async (t) => {
  const 공 = 새공개본(t, { 'mine.txt': '1\n', 'other.txt': 'o\n' });
  const 로컬 = 공.로컬('빌드', { 'mine.txt': '2\n' });
  const 미리 = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['mine.txt'] }));
  let 남 = null;
  const r = await 도구.올리기(공.옵션({
    원본: 로컬, 항목: ['mine.txt'], 실행: true, 계획: 미리.계획, 메시지: 'Publish mine', 기다림: 0.01, 간격: 0.1,
    _밀기전: () => { if (!남) 남 = 공.올림({ 'other.txt': '경합\n' }); },
  }));
  assert.match(r.결과, /^올림/);
  assert.equal(r.다시한수, 1);
  assert.equal(공.og('rev-parse', `${r.커밋}^`).toString().trim(), 남);
  assert.equal(공.파일('other.txt').toString(), '경합\n');
});

test('미리 보기 뒤 내 로컬 파일이 바뀌면 --실행이 멈춘다(계획의 새 판이 다르다)', async (t) => {
  const 공 = 새공개본(t, { 'a.txt': '1\n' });
  const 로컬 = 공.로컬('빌드', { 'a.txt': '2\n' });
  const 미리 = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['a.txt'] }));
  쓰기(로컬, 'a.txt', '3 — 미리 보기 뒤에 고침\n');
  const r = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['a.txt'], 실행: true, 계획: 미리.계획, 메시지: 'x' }));
  assert.equal(r.결과, '멈춤');
  assert.match(r.이유, /계획이 미리 보기와 다르다/);
  assert.equal(공.머리(), 공.바탕);
});

test('push가 세 번 다 거절되면 멈추고 아무것도 올리지 않는다', async (t) => {
  const 공 = 새공개본(t, { 'mine.txt': '1\n', 'other.txt': 'o\n' });
  const 로컬 = 공.로컬('빌드', { 'mine.txt': '2\n' });
  const 미리 = await 도구.올리기(공.옵션({ 원본: 로컬, 항목: ['mine.txt'] }));
  let 번 = 0;
  const r = await 도구.올리기(공.옵션({
    원본: 로컬, 항목: ['mine.txt'], 실행: true, 계획: 미리.계획, 메시지: 'x',
    _밀기전: () => { 번++; 공.올림({ 'other.txt': `경합 ${번}\n` }); },
  }));
  assert.equal(r.결과, '멈춤');
  assert.match(r.이유, /거절/);
  assert.equal(번, 3);
  assert.equal(공.파일('mine.txt').toString(), '1\n');
});
