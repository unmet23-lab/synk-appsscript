'use strict';
// 공개 도구(tools/공개.js)가 바이트 대조를 통과한 뒤 바뀐 쪽을 네이버와 빙에 알리는 길(12-16)이다. 시험에서는 실제로 보내지 않는다.
// 12-20 한 파일에 있던 시험을 글자 그대로 옮겼다. 나눈 까닭과 자리는 tests/lib/공개판.cjs 머리에 있다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { 도구, 속, 새공개본 } = require('./lib/공개판.cjs');

test('검색엔진 알림(12-16): 바이트 대조가 통과하면 내 판으로 바뀐 쪽만 넘기고, 대조가 실패하면 넘기지 않는다', async (t) => {
  const 공 = 새공개본(t, { 'index.html': '<p>홈</p>\n', 'a/index.html': '<p>a</p>\n' });
  const 받기 = async (u) => {
    const p = decodeURIComponent(new URL(u).pathname.slice(1));
    return 공.있나(p) ? { 상태: 200, 버퍼: 공.파일(p), 머리: '' } : { 상태: 404, 버퍼: Buffer.alloc(0), 머리: '' };
  };
  const 넘긴 = [];
  const _색인알리기 = async (쪽) => { 넘긴.push([...쪽].sort()); return { 알린쪽: ['https://synk.im/a/', 'https://synk.im/b/'], 뺀쪽: [], 문제: [], 결과: [{ name: '네이버', status: 200 }, { name: '빙과 그 밖', status: 202 }] }; };
  const 항목 = ['a/index.html', 'b/index.html', 'site.css'];
  const 원본 = 공.로컬('새', { 'a/index.html': '<p>새 a</p>\n', 'b/index.html': '<p>b</p>\n', 'site.css': 'b{}\n' });
  const 미리 = await 도구.올리기(공.옵션({ 원본, 항목 }));
  assert.deepEqual(미리.걸림, []);
  const 올림 = await 도구.올리기(공.옵션({ 원본, 항목, 실행: true, 계획: 미리.계획, 메시지: '색인 알림', 기다림: 0.05, 간격: 0.1, 받기, _색인알리기 }));
  assert.equal(올림.결과, '올림');
  assert.deepEqual(넘긴, [['a/index.html', 'b/index.html', 'site.css']], '지우지 않은 내 파일만 넘긴다(HTML 고르기는 indexnow.mjs가 한다)');
  assert.match(속.올리기글(올림, []), /검색엔진 알림: 2쪽 — 네이버 200 · 빙과 그 밖 202/);
  // 대조가 시간 안에 같아지지 않으면(쪽이 아직 나가지 않았다) 알리지 않는다
  const 원본2 = 공.로컬('새2', { 'a/index.html': '<p>또 a</p>\n' });
  const 미리2 = await 도구.올리기(공.옵션({ 원본: 원본2, 항목: ['a/index.html'] }));
  const 덜됨 = await 도구.올리기(공.옵션({ 원본: 원본2, 항목: ['a/index.html'], 실행: true, 계획: 미리2.계획, 메시지: '대조 실패', 기다림: 0.01, 간격: 0.1, _색인알리기 }));
  assert.equal(덜됨.결과, '올림·확인 덜 됨');
  assert.equal(넘긴.length, 1);
  assert.equal(덜됨.색인알림, undefined);
});

test('검색엔진 알림(12-16): 진짜 synk.im 공개가 아니거나 끄면 보내지 않고, 결과 글은 공개를 되돌리지 않는다고 알린다', async () => {
  const 항목 = [{ 경로: 'a/index.html', 후: 'x', 종류: '바꿈' }, { 경로: 'b/index.html', 후: 'y', 종류: '토큰' }, { 경로: 'c/index.html', 후: null, 종류: '지움' }];
  // 막는 조건을 하나씩 따로 본다 — 이 시험 자체가 node --test 안이라 환경을 비워 주지 않으면 앞 조건이 빠져도 통과한다
  assert.match(속.색인건너뜀({ 주소: 'http://127.0.0.1:9' }, {}), /--주소/);
  assert.match(속.색인건너뜀({ 받기: async () => ({}) }, {}), /받기를 끼운/);
  assert.match(속.색인건너뜀({}, { NODE_TEST_CONTEXT: 'child-v8' }), /node --test/);
  assert.equal(속.색인건너뜀({ 색인알림안함: true }, {}), '--색인알림안함');
  assert.equal(속.색인건너뜀({}, {}), null, '진짜 공개는 보낸다');
  assert.match((await 속.색인알리기(항목, {})).건너뜀, /진짜 synk\.im 공개가 아니다/, 'node --test 안에서는 보내지 않는다');
  assert.deepEqual(await 속.색인알리기(항목, { 색인알림안함: true }), { 건너뜀: '--색인알림안함' });
  let 받은;
  await 속.색인알리기(항목, { _색인알리기: async (쪽) => { 받은 = 쪽; return {}; } });
  assert.deepEqual(받은, ['a/index.html'], '?v= 꼬리표만 바뀐 쪽과 지운 쪽은 넘기지 않는다');
  assert.equal(도구.인자읽기(['올리기', 'a', '--색인알림안함']).색인알림안함, true);
  assert.match(속.색인알림글({ 오류: '90초 안에 끝나지 않았다' }), /못 보냄 — 90초.*공개는 그대로다/);
  assert.match(속.색인알림글({ 알린쪽: [], 뺀쪽: ['https://synk.im/x/ — noindex'], 문제: [], 결과: [] }), /알릴 쪽 없음 · 뺀 쪽 1개/);
  assert.match(속.색인알림글({ 알린쪽: [], 뺀쪽: [], 문제: ['열쇠 파일이 공개돼 있지 않다'], 결과: [] }), /안 보냄 — 열쇠 파일/);
  assert.match(속.색인알림글({ 알린쪽: ['u'], 뺀쪽: [], 문제: [], 결과: [{ name: '네이버', status: 500 }, { name: '빙', status: 200 }] }), /1쪽 — 네이버 500.*손으로/);
  const 안보냄 = 속.색인결과({ 알릴쪽: ['u'], 뺀쪽: [], 문제: ['열쇠 파일'], 결과: [] });
  assert.deepEqual(안보냄.알린쪽, [], '보내지 않은 주소를 알린 쪽으로 적지 않는다');
  assert.match(속.색인알림글(속.색인결과({ 알릴쪽: ['u'], 뺀쪽: [], 문제: [], 결과: [{ name: '네이버', status: 500 }] })), /못 보냄 — 네이버 500/);
  assert.deepEqual(속.색인결과({ 알릴쪽: ['u'], 뺀쪽: [], 문제: [], 결과: [{ name: '네이버', status: 202 }] }).알린쪽, ['u']);
  assert.match(속.단계명령(['올리기', 'a', '--색인알림안함', '--실행'], ['a/x.js']), /--색인알림안함/, '나눠 올리는 명령에도 끈 선택이 남는다');
});
