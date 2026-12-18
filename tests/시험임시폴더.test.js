'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const 일꾼 = require('../tools/일꾼시험.js');
const { 전용폴더, withBrowserTemp } = require('./lib/시험임시폴더.cjs');

test('등록한 시험 폴더만 사용하고 별도 지정한 TEMP나 쓸 수 없는 폴더는 그대로 둔다', t => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-fixture-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const env = { LOCALAPPDATA: 'X:\\local' };
  const make = (temp, platform = 'win32') => 전용폴더('synk-auto-world-', env, temp, platform);
  const normal = 'X:\\local\\Temp';
  const find = t.mock.method(일꾼, '격리전용부모', () => base);
  assert.equal(make(normal, 'linux'), null);
  assert.equal(make(normal + '\\custom'), null);
  assert.equal(make(normal + '\\synk-local-qa-ABC123\\custom'), null);
  assert.equal(find.mock.callCount(), 0);
  const first = make(normal), next = make(normal + '\\synk-local-qa-ABC123');
  assert.equal(path.dirname(first), base);
  assert.equal(path.dirname(next), base);
  assert.notEqual(first, next);
  find.mock.mockImplementation(() => path.join(base, 'missing'));
  assert.equal(make(normal), null);
  find.mock.mockImplementation(() => null);
  assert.equal(make(normal), null);
});

test('브라우저가 뜨거나 실패해도 원래 TEMP와 TMP를 복원하고 실행을 중복하지 않는다', {
  skip: process.platform !== 'win32' || process.env.NODE_TEST_CONTEXT !== 'child-v8'
}, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-launch-'));
  const { TEMP, TMP, LOCALAPPDATA } = process.env;
  t.after(() => {
    for (const [key, value] of Object.entries({ TEMP, TMP, LOCALAPPDATA })) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    fs.rmSync(root, { recursive: true, force: true });
  });
  t.mock.method(일꾼, '격리전용부모', () => root);
  process.env.LOCALAPPDATA = root;
  process.env.TEMP = path.join(root, 'Temp');
  delete process.env.TMP;
  const before = os.tmpdir(), dirs = [];
  const start = async env => {
    assert.equal(env.TEMP, before);
    assert.equal(env.TMP, undefined);
    const d = os.tmpdir();
    dirs.push(d);
    assert.equal(path.dirname(d), root);
    assert.equal(process.env.TMP, d);
    assert.ok(fs.statSync(d).isDirectory());
    await Promise.resolve();
    assert.equal(os.tmpdir(), d);
    return 123;
  };
  assert.equal(await withBrowserTemp(start), 123);
  assert.equal(os.tmpdir(), before);
  assert.equal(process.env.TMP, undefined);
  const error = new Error('launch failure');
  await assert.rejects(withBrowserTemp(async env => { await start(env); throw error; }), e => e === error);
  assert.equal(os.tmpdir(), before);
  assert.equal(process.env.TMP, undefined);
  assert.equal(dirs.length, 2);
  assert.notEqual(dirs[0], dirs[1]);
  process.env.TEMP = root;
  assert.equal(await withBrowserTemp(() => os.tmpdir()), root);
});
