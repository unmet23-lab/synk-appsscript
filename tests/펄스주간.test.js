'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { 마감시각, 방문읽기, 방문집계, 접수집계, 보고 } = require('../tools/사이트방문/펄스주간.js');
const { 하루, 방문줄들 } = require('../tools/사이트방문/방문셈.js');

const 끝 = Date.parse('2026-12-14T00:00:00+09:00'), 시작 = 끝 - 7 * 하루;
const 시각 = t => new Date(t).toISOString();
const 행 = (추가 = {}, t = 시작) => ({
  타임스탬프: 시각(t), 기록: JSON.stringify({ 판: 'visit-v1', 기록: '들어옴', 쪽: '/studio/',
    '쪽 언어': '한국어 쪽', '들어온 곳': '직접', 기기: '휴대폰', ...추가 }),
});

test('한국 월요일 0시, 연말과 첫 시험 마감', () => {
  assert.equal(마감시각(끝 - 1), 시작);
  assert.equal(마감시각(끝), 끝);
  assert.equal(마감시각(끝 + 3.4 * 하루), 끝);
  assert.equal(마감시각(끝 + 3.4 * 하루, true), 끝 + 3 * 하루);
  assert.equal(마감시각(Date.parse('2027-01-01T10:00:00+09:00')), Date.parse('2026-12-28T00:00:00+09:00'));
});

test('경로별 열람에서 주 경계, 운영 점검, 새로고침, 비대상 제외. 클릭은 별도', () => {
  const 자료 = 방문줄들([행({}, 시작 - 1), 행({}, 끝), 행({ 꼬리표: 'qa' }), 행({ 꼬리표: 'self' }),
    행({ 쪽: '/korean/' }), 행({ '다시 연 쪽': '새로 고침' }), { ...행(), 빼기: '시험' },
    행({ '들어온 곳': '검색', '들어온 곳 이름': '네이버' }), 행({ 쪽: '/en/studio/', 꼬리표: 'youtube-pulse' }),
    행({ 쪽: '/studio/fit/', 꼬리표: 'naver-pulse-n13' }), 행({ 기록: '누름', '누른 것': '광고 의뢰' }),
    행({ 기록: '누름', '누른 것': '문의 메일' }), 행({ 기록: '누름', '누른 것': '광고 예시 보기' })]);
  const x = 방문집계(자료, 시작, 끝);
  assert.deepEqual([x.작품, x.진단, x.의뢰클릭, x.기타문의클릭, x.진단메모복사], [2, 1, 1, 1, null]);
  assert.equal(x.경로별['네이버 제작기간 글 링크'].진단, 1);
  assert.equal(x.경로별['검색 네이버'].작품, 1);
  assert.equal(x.경로별['유튜브 게시글 링크'].작품, 1);
});

test('메모 복사 첫 수신, 분당 한도와 그 다음 주', () => {
  const 기록 = JSON.stringify({ 판: 'action-v1', 쪽: '/studio/fit/', 행동: 'studio_fit_brief_copy' });
  const 자료 = 방문줄들(Array(31).fill({ 타임스탬프: 시각(시작), 기록 }));
  const x = 방문집계(자료, 시작, 끝);
  assert.equal(x.진단메모복사, 30);
  assert.equal(x.복사한도초과, 1);
  assert.equal(방문집계(자료, 끝, 끝 + 하루).진단메모복사, 0);
});

test('미제출과 중복 제외, 보관된 최초 접수 포함, 시험 의심은 분리', () => {
  const r = { 번호: 'A', 받은때: 시각(시작), 단계: 'archived', 상태: 'confirmed' };
  const rows = [r, r, { 상태: 'writing' }, { 상태: 'draft' }, { ...r, 번호: 'B', 제목: '시험' },
    { ...r, 번호: 'C', 받은때: 시각(끝) }];
  assert.deepEqual(접수집계(rows, 시작, 끝), { 접수: 1, 확인필요: 1 });
  assert.equal(접수집계([{ ...r, 제목: '안전점검 업체 시연회 영상' }], 시작, 끝).접수, 1);
  for (const 제목 of ['test-주문', 'QA: 결제 흐름', 'demo.', '시험용 의뢰', '검증용']) {
    assert.equal(접수집계([{ ...r, 제목 }], 시작, 끝).확인필요, 1);
  }
  assert.throws(() => 접수집계([{ 상태: 'submitted' }], 시작, 끝));
});

test('수신 경계와 미래 기록을 판정하고 사유를 제한한다', async () => {
  const 표 = (...times) => [['타임스탬프', '기록'], ...times.map(t => Object.values(행({}, t)))];
  const 첫 = 끝 - 14 * 하루, 마지막 = 끝 - 2 * 하루;
  assert.equal(방문읽기(표(첫, 마지막), 끝, 끝).줄들.length, 2);
  assert.throws(() => 방문읽기(표(첫 + 1, 마지막), 끝, 끝), /기간 부족/);
  assert.throws(() => 방문읽기(표(첫, 마지막 - 1, 끝 + 1), 끝, 끝), /수신 지연/);
  const [bad] = await 보고(끝, async () => 방문읽기([], 끝), async () => [{ 상태: 'submitted' }]);
  assert.equal(bad.방문미확인, '열 누락');
  assert.equal(bad.접수미확인, '접수일 누락');
});

test('부분 실패, 비어 있는 기록과 개인정보는 결과에 섞지 않는다', async () => {
  assert.throws(() => 방문읽기([], 끝));
  assert.throws(() => 방문읽기([['타임스탬프', '기록']], 끝));
  const [r, prev] = await 보고(끝, async () => { throw Error('비공개'); },
    async () => [{ 고객: '비공개', 받은때: 시각(시작), 번호: '식별자', 상태: 'submitted' }]);
  assert.equal(r.홈페이지, null);
  assert.equal(r.작업실.접수, 1);
  assert.equal(prev.작업실.접수, 0);
  assert.doesNotMatch(JSON.stringify(r), /비공개|식별자/);
  const [bad] = await 보고(끝, async () => 방문줄들([행()]), async () => { throw Error(); });
  assert.equal(bad.홈페이지.작품, 1);
  assert.equal(bad.작업실, null);
});
