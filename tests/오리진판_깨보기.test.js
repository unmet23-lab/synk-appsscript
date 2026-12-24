'use strict';
// 오리진 판이 새 검수(tools/검수.mjs 깨보기)의 기록으로 장을 닫는 길. 예전 검수 묶음의 길은 tests/오리진판.test.js가 본다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const 집 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-board-'));
process.env.SYNK_REVIEW_HOME = 집;
test.after(() => { delete process.env.SYNK_REVIEW_HOME; fs.rmSync(집, { recursive: true, force: true }); });
const 판 = require('../tools/오리진판.js');
const 적기 = (이름, g) => { fs.mkdirSync(path.join(집, 이름), { recursive: true }); fs.writeFileSync(path.join(집, 이름, '기록.json'), JSON.stringify({ 이름, 파일들: ['experiences/x/app.mjs'], 회차: [], 지적: [], ...g })); };

test('닫힌 깨보기 하나가 고객 화면과 백엔드를 함께 덮고, 누가 봤는지는 회차의 눈에서 읽는다', () => {
  적기('origin-261225-solio-order-a', { 화면: true, 닫음: { 때: '2026-12-25T00:00:00Z' }, 회차: [{ 눈들: [{ 누가: 'gpt' }, { 누가: 'fable' }] }] });
  const x = 판.검수묶음읽기('origin-261225-SOLIO-order-a');
  assert.deepEqual([x.까닭, x.읽은, x.깨보기], [null, ['GPT', 'Fable'], true], '판의 이름에 대문자가 있어도 찾는다');
  assert.equal(판.묶음증거판정(['고객 화면', '백엔드'], '첫 검수 통과', [x]), null);
  assert.deepEqual(판.묶음경로모으기('origin-261225-solio-order-a'), ['experiences/x/app.mjs']);
});

test('아직 열린 깨보기로는 닫지 못하고, 함께 낸 시험으로 닫은 작은 고침은 그렇게 적는다', () => {
  적기('origin-261225-solio-open-a', { 화면: false });
  assert.match(판.묶음증거판정(['백엔드'], '첫 검수 통과', [판.검수묶음읽기('origin-261225-solio-open-a')]), /닫히지 않았다/);
  적기('origin-261225-solio-small-a', { 화면: false, 닫음: { 때: '2026-12-25T00:00:00Z' } });
  assert.deepEqual(판.검수묶음읽기('origin-261225-solio-small-a').읽은, ['함께 낸 시험']);
});
