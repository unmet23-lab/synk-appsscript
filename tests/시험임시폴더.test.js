'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const 임시 = require('./lib/시험임시폴더.cjs');
const { 등록경로, 전용폴더, withBrowserTemp } = 임시;

test('프로필과 캡처용 빈 폴더만 정리하고 실패 자료와 다른 폴더는 보존한다', t => {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'synk-browser-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const profile = fs.mkdtempSync(path.join(dir, 'playwright_chromiumdev_profile-'));
  const artifacts = fs.mkdtempSync(path.join(dir, 'playwright-artifacts-'));
  const evidence = path.join(profile, 'failure.log'), other = path.join(dir, 'other');
  fs.writeFileSync(evidence, 'failure');
  fs.mkdirSync(other);
  assert.throws(() => 임시.빈폴더정리(dir), { code: 'ENOTEMPTY' });
  assert.equal(fs.readFileSync(evidence, 'utf8'), 'failure');
  assert.ok(fs.existsSync(other));
  fs.unlinkSync(evidence);
  fs.rmdirSync(other);
  임시.빈폴더정리(dir);
  assert.ok(!fs.existsSync(artifacts) && !fs.existsSync(dir));
});

test('브라우저 시험의 SSD 등록 확인은 경로와 볼륨, 폴더 교체와 여유 공간을 모두 확인한다', () => {
  const p = 'Y:\\test-root', local = 'X:\\local', temp = 'X:\\local\\Temp';
  const saved = { version: 1, dir: p, dev: '1', ino: '2', birthtimeNs: '3' };
  const io = {
    readFileSync: () => JSON.stringify(saved), realpathSync: { native: () => p },
    lstatSync: () => ({ isDirectory: () => true, isSymbolicLink: () => false, dev: 1n, ino: 2n, birthtimeNs: 3n }),
    statfsSync: () => ({ bavail: 12, bsize: 1024 ** 3 }),
  };
  assert.equal(등록경로(local, temp, io), p);
  assert.equal(등록경로(local, 'Y:\\Temp', io), null);
  assert.equal(등록경로(local, temp, { ...io, realpathSync: { native: () => 'Y:\\other' } }), null);
  assert.equal(등록경로(local, temp, { ...io, statfsSync: () => ({ bavail: 11, bsize: 1024 ** 3 }) }), null);
  for (const key of ['ino', 'dev', 'birthtimeNs', 'version']) {
    const changed = () => JSON.stringify({ ...saved, [key]: '99' });
    assert.equal(등록경로(local, temp, { ...io, readFileSync: changed }), null);
  }
});

test('등록한 시험 폴더만 사용하고 별도 지정한 TEMP나 쓸 수 없는 폴더는 그대로 둔다', t => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-fixture-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const env = { LOCALAPPDATA: 'X:\\local' };
  const make = (temp, platform = 'win32') => 전용폴더('synk-auto-world-', env, temp, platform);
  const normal = 'X:\\local\\Temp';
  const find = t.mock.method(임시, '등록경로', () => base);
  assert.equal(전용폴더('synk-auto-world-', { ...env, SYNK_LOAD_GUARD: 'off' }, normal, 'win32'), null);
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

test('브라우저가 뜨거나 실패해도 원래 TEMP와 TMP를 복원하고 실행을 중복하지 않는다', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-launch-'));
  const platform = Object.getOwnPropertyDescriptor(process, 'platform');
  const { TEMP, TMP, LOCALAPPDATA, NODE_TEST_CONTEXT, SYNK_LOAD_GUARD } = process.env;
  t.after(() => {
    Object.defineProperty(process, 'platform', platform);
    for (const [key, value] of Object.entries({ TEMP, TMP, LOCALAPPDATA, NODE_TEST_CONTEXT, SYNK_LOAD_GUARD })) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    fs.rmSync(root, { recursive: true, force: true });
  });
  t.mock.method(임시, '등록경로', () => root);
  process.env.LOCALAPPDATA = root;
  process.env.TEMP = path.join(root, 'Temp');
  delete process.env.TMP;
  delete process.env.SYNK_LOAD_GUARD;
  // Windows에서는 실제 os.tmpdir()을 확인한다. 다른 OS에서는 이 시험 안에서만
  // Windows의 TEMP 선택 규칙을 재현하고 같은 폴더 생성과 복원 검사를 실행한다.
  if (platform.value !== 'win32') {
    Object.defineProperty(process, 'platform', { ...platform, value: 'win32' });
    t.mock.method(os, 'tmpdir', () => process.env.TEMP || process.env.TMP);
  }
  const before = os.tmpdir(), dirs = [];
  delete process.env.NODE_TEST_CONTEXT;
  assert.equal(await withBrowserTemp(() => os.tmpdir()), before);
  process.env.NODE_TEST_CONTEXT = 'child-v8';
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
