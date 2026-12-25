'use strict';
// 오리진 판이 검수(tools/검수.mjs 깨보기) 기록 가운데 어느 것을 확인하는지 본다. 장을 닫는 길 전체는 tests/오리진판.test.js와 오리진판_판밖닫기.test.js가 본다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const 집 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-board-'));
const 가짜확인 = path.join(집, '가짜확인.cjs'), 불린 = path.join(집, '불린.txt');
fs.writeFileSync(가짜확인, `require('node:fs').appendFileSync(${JSON.stringify(불린)}, process.argv.slice(2).join(' ') + '\\n');\n`);
process.env.SYNK_REVIEW_HOME = 집;
process.env.SYNK_ORIGIN_BOARD_REVIEW_CHECK = 가짜확인;
test.after(() => { delete process.env.SYNK_REVIEW_HOME; delete process.env.SYNK_ORIGIN_BOARD_REVIEW_CHECK; fs.rmSync(집, { recursive: true, force: true }); });
const 판 = require('../tools/오리진판.js');
const 닫힘 = { 닫음: { 때: '2026-12-25T00:00:00Z' } };
const 적기 = (이름, g) => { fs.mkdirSync(path.join(집, 이름), { recursive: true }); fs.writeFileSync(path.join(집, 이름, '기록.json'), JSON.stringify({ 이름, 파일들: ['experiences/x/app.mjs'], 회차: [], 지적: [], ...g })); };

test('닫은 이름을 다시 열어 이어진 검수(이름--2)는 마지막 기록을 확인하고, 마지막이 열려 있으면 앞이 닫혔어도 막는다', () => {
  적기('origin-261225-solio-order-a', 닫힘);
  assert.equal(판.검수확인('origin-261225-SOLIO-order-a', 집), null, '판의 이름에 대문자가 있어도 찾는다');
  적기('origin-261225-solio-order-a--2', 닫힘);
  assert.equal(판.검수확인('origin-261225-solio-order-a', 집), null);
  assert.deepEqual(fs.readFileSync(불린, 'utf8').trim().split('\n'), ['확인 origin-261225-solio-order-a', '확인 origin-261225-solio-order-a--2']);
  적기('origin-261225-solio-order-a--3', {});
  assert.equal(판.검수확인('origin-261225-solio-order-a', 집), '아직 닫히지 않았다. node tools/검수.mjs 깨보기 origin-261225-solio-order-a--3를 다시 쳐서 닫는다');
  assert.equal(fs.readFileSync(불린, 'utf8').trim().split('\n').length, 2, '열린 검수는 확인을 부르지 않는다');
  적기('origin-261225-solio-order-a--3', 닫힘);
  const 넷째 = path.join(집, 'origin-261225-solio-order-a--4');
  fs.writeFileSync(가짜확인, `const fs = require('node:fs'); fs.mkdirSync(${JSON.stringify(넷째)}); fs.writeFileSync(${JSON.stringify(path.join(넷째, '기록.json'))}, '{"이름":"origin-261225-solio-order-a--4"}');\n`);
  assert.match(판.검수확인('origin-261225-solio-order-a', 집), /확인하는 동안 같은 이름의 검수를 새로 열었다/);
});
