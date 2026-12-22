'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const 설정 = require('../tools/lib/일꾼PC우선.cjs');

test('설정한 PC에서만 지정 시각부터 켠다. 수동 원격과 시험은 보존한다', t => {
  const 홈 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-pc-'));
  const 파일 = path.join(홈, '.synk-worker-pc-first.json');
  t.after(() => { fs.rmSync(파일, { force: true }); fs.rmdirSync(홈); });
  const from = '2026-12-30T00:00:00+09:00';
  const 조건 = { 홈, 지금: Date.parse('2026-12-29T15:00:00Z'), 플랫폼: 'win32' };
  assert.equal(설정.PC우선({}, 조건), false);
  fs.writeFileSync(파일, '\uFEFF' + JSON.stringify({ from }));
  assert.equal(설정.PC우선({}, { ...조건, 지금: 조건.지금 - 1 }), false);
  assert.equal(설정.PC우선({}, 조건), true);
  assert.equal(설정.PC우선({ SYNK_WORKER_REMOTE: '1' }, 조건), false);
  assert.equal(설정.PC우선({ NODE_TEST_CONTEXT: 'child-v8' }, 조건), false);
  assert.equal(설정.PC우선({}, { ...조건, 플랫폼: 'linux' }), false);
  fs.writeFileSync(파일, '{');
  assert.equal(설정.PC우선({}, 조건), true);
});

test('PC 우선이면 일반 시험과 자동 GPT 및 Opus는 원격을 요청하지 않는다', async t => {
  t.mock.method(설정, 'PC우선', () => true);
  const gpt = require('../tools/원격GPT워커.js');
  const opus = require('../tools/오푸스워커.js');
  const 시험 = require('../tools/일꾼시험.js');
  assert.equal(gpt.원격대상({}, {}), false);
  assert.equal(gpt.원격대상({ 로컬대체: true }, {}), false);
  assert.equal(gpt.원격대상({ 원격: true }, {}), true);
  assert.equal(opus.원격모드판정({}, {}), 'local');
  assert.equal(opus.원격모드판정({ 원격: true }, {}), 'remote');
  assert.equal((await 시험.준비({})).늘못씀, true);
  assert.equal(시험.개발자동시험(path.resolve(__dirname, '..'), Array(10).fill('tests/a.test.js'),
    { env: {}, platform: 'win32', 수집() { assert.fail('원격 전송 금지'); } }), null);
});
