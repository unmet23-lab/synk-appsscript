'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { 경량검색읽기, 회차재기 } = require('../tools/사이트방문/AI재기.js');

test('검색 주소에만 있는 브랜드는 언급에서 빼고 실제 인용 호스트를 구별한다', () => {
  const 주소 = 'https://synk.im.example.org/SYNK';
  const 결과 = 경량검색읽기([`  ${주소}  `, { title: 주소, url: 주소 }]);
  assert.equal(결과.답, '');
  assert.equal(결과.언급, false);
  assert.equal(결과.인용, false);
  assert.equal(결과.답없음, false);
  assert.deepEqual(결과.검색주소, [주소]);
});

test('모든 문항에 검색 결과가 있을 때만 공급자 없이 경량 검색을 쓴다', async t => {
  const 이전 = process.env.SYNK_SITE_CHECK_MODE;
  t.after(() => {
    if (이전 === undefined) delete process.env.SYNK_SITE_CHECK_MODE;
    else process.env.SYNK_SITE_CHECK_MODE = 이전;
  });
  process.env.SYNK_SITE_CHECK_MODE = 'light_search';
  const 호출 = [];
  const 묻기 = { 기존(q) {
    호출.push(q.id);
    return { 답: 'a'.repeat(220), 검색주소: [], 인용주소: [] };
  } };
  const 첫째 = { id: 'Q1', 글: '첫 질문', 검색결과: ['https://docs.synk.im/SYNK'] };
  const 둘째 = { id: 'Q2', 글: '둘째 질문' };
  const 재기 = 질문들 => 회차재기({ 질문들, 묻기, 사이ms: 0 });
  const [검색] = (await 재기([첫째, { ...둘째, 검색결과: [] }])).서비스;
  assert.equal(검색.이름, '경량검색');
  assert.deepEqual(호출, []);
  assert.deepEqual(검색.판정들.map(p => [p.언급, p.인용, p.답없음]), [
    [false, true, false], [false, false, true],
  ]);
  const [일반] = (await 재기([첫째, 둘째])).서비스;
  assert.equal(일반.이름, '기존');
  assert.deepEqual(호출, ['Q1', 'Q2']);
});
