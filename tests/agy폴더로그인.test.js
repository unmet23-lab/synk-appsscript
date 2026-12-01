'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

function 판(t) {
  const 들 = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-folders-'));
  const 옛 = process.env.SYNK_AGY_ACCOUNTS_DIR;
  t.after(() => { fs.rmSync(들, { recursive: true, force: true }); if (옛 === undefined) delete process.env.SYNK_AGY_ACCOUNTS_DIR; else process.env.SYNK_AGY_ACCOUNTS_DIR = 옛; });
  const 집 = (n) => path.join(들, n);
  fs.mkdirSync(path.join(집('gemini-aaaa1111'), '.gemini', 'antigravity-cli'), { recursive: true });
  fs.writeFileSync(path.join(집('gemini-aaaa1111'), '.gemini', 'antigravity-cli', 'antigravity-oauth-token'), '{}');
  fs.writeFileSync(path.join(집('gemini-aaaa1111'), 'synk-account.json'), JSON.stringify({ email: 'one@example.com' }));
  fs.mkdirSync(집('gemini-bbbb2222'));
  fs.mkdirSync(집('codex-cccc3333'));
  process.env.SYNK_AGY_ACCOUNTS_DIR = 들;
  delete require.cache[require.resolve('../tools/agy폴더로그인.js')];
  return require('../tools/agy폴더로그인.js');
}

test('목록은 gemini 계정 폴더만, 로그인 파일과 이름표 메일을 함께 낸다', (t) => {
  const 도구 = 판(t);
  const 다 = 도구.목록();
  assert.deepStrictEqual(다.map((a) => [a.이름, a.로그인, a.메일]), [['gemini-aaaa1111', true, 'one@example.com'], ['gemini-bbbb2222', false, null]]);
});

test('찾는 폴더가 하나가 아니면 창을 띄우지 않고 2로 끝난다', (t) => {
  const 도구 = 판(t);
  const 에러 = console.error; console.error = () => {};
  try { assert.strictEqual(도구.main(['two@example.com']), 2); } finally { console.error = 에러; }
});
