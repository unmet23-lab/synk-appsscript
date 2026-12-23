'use strict';
// 가게 숏폼 macOS 2단계: UF_IMMUTABLE 안전 내보내기(solio-shortform-maclock.cjs + src/native/shortform-maclock.c).
// - 어느 OS에서도 돌도록 실제 도우미 대신 같은 줄 약속의 Node 목 워커(tests/fixtures/shortform-maclock-mock.cjs)를 spawnImpl로 띄운다.
//   목 워커 파일 자체를 binaryPath로 주고 그 실제 SHA-256을 봉인값으로 넘겨, 띄우기 전 해시 대조까지 그대로 탄다.
// - 불변 플래그는 목 워커가 상태 파일에 적어 워커가 죽어도 남게 하고, 크래시 뒤 저널 복구가 (dev, ino)가 같은 파일만 푸는지 본다.
// - C 원문은 정적으로 검사한다(지우는 호출 0건, 핵심 커널 호출 포함).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const {spawn} = require('node:child_process');
const {createMacLock, verifyHelperBinary, MAX_WRITE_BYTES} = require('../src/solio-shortform-maclock.cjs');
const S = require('../src/solio-shortform-store.cjs');

const MOCK = path.join(__dirname, 'fixtures', 'shortform-maclock-mock.cjs');
const C_SOURCE = path.join(__dirname, '..', 'src', 'native', 'shortform-maclock.c');
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const MOCK_SHA = sha(fs.readFileSync(MOCK));
const UNSUPPORTED = {ok: false, code: 'EXPORT_LOCK_UNSUPPORTED'};
const VOLUME_UNSUPPORTED = {ok: false, code: 'EXPORT_VOLUME_UNSUPPORTED'};
const WIN = process.platform === 'win32';
const realTmp = () => { try { return fs.realpathSync(os.tmpdir()); } catch { return os.tmpdir(); } };
/* 시험별 정리: t.after를 한 번만 걸어, 부른 순서와 상관없이 모든 lock.dispose()를 먼저 끝낸 뒤 임시 폴더를 지운다
   (Windows에서는 목 워커가 cwd로 도우미 폴더를 물고 있어 dispose 전에 지우면 EPERM으로 훅이 끊기고 워커가 남는다) */
const cleanups = new WeakMap();
function cleanup(t) {
  let c = cleanups.get(t);
  if (!c) {
    c = {locks: [], dirs: []};
    cleanups.set(t, c);
    t.after(async () => {
      let firstErr = null;
      for (const lock of c.locks.reverse()) { try { await lock.dispose(); } catch (e) { firstErr ??= e; } }
      for (const dir of c.dirs.reverse()) { try { fs.rmSync(dir, {recursive: true, force: true, maxRetries: WIN ? 5 : 0}); } catch (e) { firstErr ??= e; } }
      if (firstErr) throw firstErr;
    });
  }
  return c;
}
function tmp(t, prefix = 'sf-maclock-') {
  const dir = fs.mkdtempSync(path.join(realTmp(), prefix));
  cleanup(t).dirs.push(dir);
  return dir;
}
/* 목 워커 잠금: kids에 띄운 워커를 모아 크래시(SIGKILL)를 흉내 낼 수 있게 한다.
   도우미 자리는 기본으로 0700 임시 폴더의 사본이다(저장소 폴더가 그룹 쓰기 가능한 PC에서도 부모 폴더 권한 검사를 통과한다) */
function mockLock(t, {state = tmp(t, 'sf-maclock-state-'), mode = 'normal', binaryPath = null, expectedSha256 = MOCK_SHA, ...rest} = {}) {
  binaryPath ??= helperCopy(t);
  const kids = [];
  const lock = createMacLock({platform: 'darwin', binaryPath, expectedSha256, timeoutMs: 10000,
    spawnImpl: (file, args, options) => { const c = spawn(process.execPath, [file, state, mode], {...options, env: process.env}); kids.push(c); return c; }, ...rest});
  cleanup(t).locks.push(lock);
  return {lock, kids, state, flags: () => readFlagsFile(state)};
}
/* 답이 오지 않는 요청 하나만 일반 한도(opTimeoutMs 기본 30초)까지 보낸다. 워커를 띄우고 파일을 여는 실제 시간은 한도에 넣지 않는다.
   짧은 한도를 실제 시간으로 걸면 느린 CI에서 앞의 정상 요청이 먼저 시간 초과로 끝난다 */
async function untilTimeout(t, request) {
  t.mock.timers.enable({apis: ['setTimeout']});
  try {
    const reply = request();
    await new Promise(resolve => setImmediate(resolve));
    t.mock.timers.tick(30000);
    return await reply;
  } finally { t.mock.timers.reset(); }
}
const keyOf = st => st.dev + ':' + st.ino;
/* 목 워커 상태 파일(flags.json): 아직 없을 때(ENOENT)만 빈 표다. 손상된 JSON · 권한 오류는 그대로 던진다(GC9: 거짓 통과 차단) */
function readFlagsFile(state) {
  let text;
  try { text = fs.readFileSync(path.join(state, 'flags.json'), 'utf8'); } catch (e) { if (e?.code === 'ENOENT') return {}; throw e; }
  return JSON.parse(text);
}
/* 잠금 쓰기 성공 답: { ok: true, ctimeSec, ctimeNsec }(잠근 직후 ctime, 십진 문자열) */
const assertLocked = r => { assert.equal(r.ok, true, JSON.stringify(r)); assert.match(r.ctimeSec, /^-?\d+$/); assert.match(r.ctimeNsec, /^\d{1,9}$/); assert.deepEqual(Object.keys(r).sort(), ['ctimeNsec', 'ctimeSec', 'ok']); };
/* 원문 조각 a가 b보다 앞에 있는지: 둘 다 실제로 있어야 한다(-1 거짓 통과 차단, GC6) */
const assertBefore = (src, a, b, msg = a + ' < ' + b) => { const i = src.indexOf(a), j = src.indexOf(b); assert.ok(i >= 0 && j >= 0 && i < j, msg + ` (${i}, ${j})`); };
/* C 원문에서 문자열 · 문자 상수 · 주석을 한 번의 토큰 정규식으로 걷어 낸다(문자열 안의 「/*」나 주석 안의 따옴표에 속지 않는다).
   문자열 · 문자 상수는 빈 따옴표로, 주석은 공백으로 바꾼다. keepStrings면 문자열은 그대로 두고 주석만 걷는다(오류 코드까지 보는 검사용, GD9) */
const stripC = (src, {keepStrings = false} = {}) => src.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, m => (m[0] === '"' ? (keepStrings ? m : '""') : m[0] === "'" ? (keepStrings ? m : "''") : ' '));
/* 도우미가 써서는 안 되는 호출: 지우기 · 이름 바꾸기 · 자르기 · 다른 프로그램 실행 */
const BANNED_C = Object.freeze([/\bunlink(?:at)?\s*\(/, /\bremove\s*\(/, /\brmdir\s*\(/, /\brename(?:at|x|atx_np|x_np)?\s*\(/, /\bsystem\s*\(/, /\bexec[lv]p?e?\s*\(/, /\bpopen\s*\(/,
  /\b(?:f)?truncate\s*\(/, /\bftruncate\s*\(/, /\bO_TRUNC\b/, /\bposix_spawnp?\s*\(/, /\bfork\s*\(/]);
/* 시험용 잠근 직후 ctime(해제 대조에 꼭 있어야 하는 칸) */
const CT = Object.freeze({ctimeSec: '1700000000', ctimeNsec: '5'});
/* 잠금 해제 대조용 완전한 식별값: fstat의 (dev, ino) + 잠금 쓰기 답의 잠근 직후 ctime */
const lockIdOf = (st, w) => ({dev: st.dev, ino: st.ino, ctimeSec: w.ctimeSec, ctimeNsec: w.ctimeNsec});
/* ENOENT · IDENTITY_MISMATCH 답: 도우미가 파일을 찾은 그 부모 폴더의 (dev, ino)를 함께 싣는다(GB7) */
const notCleared = (reason, parentDir) => { const st = fs.lstatSync(parentDir, {bigint: true}); return {ok: true, cleared: false, reason, parentDev: String(st.dev), parentIno: String(st.ino)}; };
const exitOf = c => new Promise(resolve => { if (c.exitCode !== null || c.signalCode !== null) resolve(); else c.once('exit', () => resolve()); });

test('비darwin(linux · win32)과 도우미 경로 · 봉인값이 없는 darwin은 supported:false이고 모든 호출이 EXPORT_LOCK_UNSUPPORTED다', async () => {
  const cases = [{platform: 'linux', binaryPath: MOCK, expectedSha256: MOCK_SHA}, {platform: 'win32', binaryPath: MOCK, expectedSha256: MOCK_SHA},
    {platform: 'darwin'}, {platform: 'darwin', binaryPath: 'shortform-maclock', expectedSha256: MOCK_SHA}, {platform: 'darwin', binaryPath: MOCK, expectedSha256: 'A'.repeat(64)}, {platform: 'darwin', binaryPath: MOCK}];
  for (const opts of cases) {
    const lock = createMacLock(opts);
    assert.equal(lock.supported, false, JSON.stringify(opts));
    assert.deepEqual(await lock.probe(), UNSUPPORTED);
    assert.deepEqual(await lock.openParent(realTmp()), UNSUPPORTED);
    assert.deepEqual(await lock.createRelative('1:1', 'a.mp4'), UNSUPPORTED);
    assert.deepEqual(await lock.fstat('1:1'), UNSUPPORTED);
    assert.deepEqual(await lock.writeFromFileAndSync('1:1', MOCK), UNSUPPORTED);
    assert.deepEqual(await lock.writeBytesAndSync('1:1', Buffer.from('x')), UNSUPPORTED);
    assert.deepEqual(await lock.readSha256AndSize('1:1'), UNSUPPORTED);
    assert.deepEqual(await lock.clearImmutableByIdentity(path.join(realTmp(), 'a.mp4'), {dev: '1', ino: '2', ctimeSec: '1', ctimeNsec: '0'}), UNSUPPORTED);
    assert.deepEqual(await lock.close('1:1'), UNSUPPORTED);
    assert.equal(lock.openCount(), 0);
    await lock.dispose();
  }
});

test('도우미 바이트가 봉인 SHA-256과 다르거나 없거나 링크 · 폴더면 띄우지 않고 EXPORT_LOCK_UNSUPPORTED다(fail-closed)', async t => {
  const dir = tmp(t);
  const copy = path.join(dir, 'shortform-maclock');
  fs.copyFileSync(MOCK, copy);
  // 저장소 사본 권한(umask · 체크아웃 상태)에 기대지 않고 0644로 맞춘다(C1)
  if (!WIN) fs.chmodSync(copy, 0o644);
  assert.equal(verifyHelperBinary(copy, MOCK_SHA), true);
  let spawned = 0;
  const probe = async (binaryPath, expectedSha256 = MOCK_SHA) => {
    const lock = createMacLock({platform: 'darwin', binaryPath, expectedSha256, spawnImpl: (file, args, options) => { spawned++; return spawn(process.execPath, [file, dir], {...options, env: process.env}); }});
    try { return await lock.probe(); } finally { await lock.dispose(); }
  };
  assert.deepEqual(await probe(copy), {ok: true});
  assert.equal(spawned, 1);
  // 봉인값 불일치
  assert.deepEqual(await probe(copy, 'f'.repeat(64)), UNSUPPORTED);
  // 띄운 뒤 바이트가 바뀌면 다음 세대는 띄우지 않는다
  fs.appendFileSync(copy, '\n// tampered\n');
  assert.deepEqual(await probe(copy), UNSUPPORTED);
  // 없는 파일 · 폴더
  assert.deepEqual(await probe(path.join(dir, 'missing')), UNSUPPORTED);
  assert.deepEqual(await probe(dir), UNSUPPORTED);
  // 심볼릭 링크(만들 권한이 없는 Windows는 하드 링크가 아닌 폴더 정션으로 대신 본다)
  const link = path.join(dir, 'linked-maclock');
  let linkMade = true;
  try { fs.symlinkSync(MOCK, link, 'file'); } catch { linkMade = false; fs.symlinkSync(dir, link, 'junction'); }
  assert.equal(verifyHelperBinary(link, MOCK_SHA), false, linkMade ? 'file symlink' : 'junction');
  assert.deepEqual(await probe(link), UNSUPPORTED);
  assert.equal(spawned, 1, '검증에 실패하면 워커를 하나도 띄우지 않는다');
});

test('목 워커로 전체 약속: openParent · createRelative(EEXIST) · fstat · writeFromFileAndSync · writeBytesAndSync(잠금) · readSha256AndSize · close(해제)', async t => {
  const dir = tmp(t), {lock, flags} = mockLock(t);
  assert.equal(lock.supported, true);
  assert.deepEqual(await lock.probe(), {ok: true});
  assert.deepEqual(await lock.openParent('relative/dir'), {ok: false, code: 'EINVAL'});
  const parent = await lock.openParent(dir);
  assert.equal(parent.ok, true);
  assert.match(parent.handle, /^1:\d+$/);
  assert.equal(parent.finalPath, dir);
  assert.equal(parent.reparse, false);
  assert.match(parent.dev, /^\d+$/); assert.match(parent.ino, /^\d+$/);
  for (const bad of ['', '.', '..', 'a/b', 'a\\b', 'c:x', 'x\u0001', 'trailing.', 'trailing ']) assert.deepEqual(await lock.createRelative(parent.handle, bad), {ok: false, code: 'EINVAL'}, JSON.stringify(bad));
  const video = await lock.createRelative(parent.handle, 'clip.mp4');
  assert.equal(video.ok, true);
  assert.deepEqual(await lock.createRelative(parent.handle, 'clip.mp4'), {ok: false, code: 'EEXIST'}, '덮어쓰지 않는다');
  const st = await lock.fstat(video.handle);
  const lst = fs.statSync(path.join(dir, 'clip.mp4'), {bigint: true});
  assert.deepEqual([st.dev, st.ino, st.size], [String(lst.dev), String(lst.ino), 0]);
  const stage = path.join(dir, 'stage.bin'), bytes = crypto.randomBytes(150000);
  fs.writeFileSync(stage, bytes);
  assert.deepEqual(await lock.writeFromFileAndSync(video.handle, 'relative.bin'), {ok: false, code: 'EINVAL'});
  assertLocked(await lock.writeFromFileAndSync(video.handle, stage));
  assert.equal(flags()[keyOf(st)], 1, '다 쓰고 내린 뒤 불변 플래그가 걸린다');
  assert.deepEqual(await lock.writeBytesAndSync(video.handle, Buffer.from('again')), {ok: false, code: 'EBADF'}, '잠긴 핸들에는 다시 쓰지 않는다');
  assert.deepEqual(await lock.readSha256AndSize(video.handle), {ok: true, sha256: sha(bytes), size: bytes.length});
  const manifest = await lock.createRelative(parent.handle, 'clip.shortform-manifest.json');
  const body = Buffer.from(JSON.stringify({ok: true}));
  assertLocked(await lock.writeBytesAndSync(manifest.handle, body));
  assert.deepEqual(await lock.readSha256AndSize(manifest.handle), {ok: true, sha256: sha(body), size: body.length});
  assert.deepEqual(await lock.writeBytesAndSync(manifest.handle, Buffer.alloc(MAX_WRITE_BYTES + 1)), {ok: false, code: 'EINVAL'}, '32MiB를 넘는 바이트는 보내지 않는다');
  assert.equal(lock.openCount(), 3);
  assert.deepEqual(await lock.close(video.handle), {ok: true});
  assert.equal(flags()[keyOf(st)], undefined, '닫으면 원래 플래그로 돌린다');
  assert.deepEqual(await lock.close(video.handle), {ok: true}, '두 번 닫아도 조용하다');
  assert.equal(lock.openCount(), 2);
  await lock.dispose();
  assert.equal(lock.openCount(), 0);
  assert.deepEqual(flags(), {}, 'dispose(closeAll)는 걸어 둔 플래그를 모두 푼다');
  assert.deepEqual(fs.readdirSync(dir).sort(), ['clip.mp4', 'clip.shortform-manifest.json', 'stage.bin'], '고객 파일은 그대로 남는다');
});

test('세대: dispose · 크래시 · 시간 초과 뒤 옛 세대 핸들은 EBADF이고, 다음 요청은 새 세대 워커로 간다', {timeout: 60_000}, async t => {
  const dir = tmp(t);
  let stall = false;
  const {lock, kids} = mockLock(t, {hooks: {beforeSend: () => (stall ? 'stall' : null)}});
  const p1 = await lock.openParent(dir);
  assert.equal(lock.workerGeneration(), 1);
  // 크래시(SIGKILL)
  kids[0].kill('SIGKILL');
  await exitOf(kids[0]);
  assert.deepEqual(await lock.fstat(p1.handle), {ok: false, code: 'EBADF'});
  assert.deepEqual(await lock.close(p1.handle), {ok: true}, '죽은 세대 핸들 닫기는 조용히 끝난다');
  const p2 = await lock.openParent(dir);
  assert.equal(lock.workerGeneration(), 2);
  assert.match(p2.handle, /^2:/);
  assert.deepEqual(await lock.fstat('1:' + p2.handle.split(':')[1]), {ok: false, code: 'EBADF'}, '번호가 같아도 세대가 다르면 보내지 않는다');
  assert.deepEqual(await lock.fstat('garbage'), {ok: false, code: 'EBADF'});
  // 시간 초과: 멈춘 워커를 끝내고 새 세대로 넘어간다
  stall = true;
  assert.deepEqual(await untilTimeout(t, () => lock.fstat(p2.handle)), {ok: false, code: 'ETIMEDOUT'});
  stall = false;
  await exitOf(kids[1]);
  assert.deepEqual(await lock.fstat(p2.handle), {ok: false, code: 'EBADF'});
  assert.equal((await lock.openParent(dir)).ok, true);
  assert.equal(lock.workerGeneration(), 3);
  // 준비 신호가 없는 워커는 제한 시간 뒤 EXPORT_LOCK_UNSUPPORTED
  const silent = mockLock(t, {mode: 'silent', timeoutMs: 300});
  assert.deepEqual(await silent.lock.probe(), UNSUPPORTED);
});

test('UF_IMMUTABLE 미지원 볼륨 · 잠금이 실제로 걸리지 않는 볼륨은 EXPORT_VOLUME_UNSUPPORTED로 멈추고 만든 파일은 지우지 않는다', async t => {
  const dir = tmp(t);
  const novolume = mockLock(t, {mode: 'novolume'});
  assert.deepEqual(await novolume.lock.openParent(dir), VOLUME_UNSUPPORTED);
  const noflag = mockLock(t, {mode: 'noflag'});
  const parent = await noflag.lock.openParent(dir);
  const file = await noflag.lock.createRelative(parent.handle, 'clip.mp4');
  assert.deepEqual(await noflag.lock.writeBytesAndSync(file.handle, Buffer.from('bytes')), VOLUME_UNSUPPORTED);
  await noflag.lock.dispose();
  assert.deepEqual(fs.readdirSync(dir), ['clip.mp4'], '고객 폴더의 파일은 지우지 않는다');
});

test('clearImmutableByIdentity: (dev, ino, 잠근 직후 ctime)이 모두 같은 일반 파일만 풀고, ctime이 없거나 일부만 있으면 EINVAL로 거절한다(GC1)', async t => {
  const dir = tmp(t), {lock, kids, flags} = mockLock(t);
  const parent = await lock.openParent(dir);
  const a = await lock.createRelative(parent.handle, 'a.mp4');
  const st = await lock.fstat(a.handle);
  const w = await lock.writeBytesAndSync(a.handle, Buffer.from('aaaa'));
  const id = lockIdOf(st, w);
  kids[0].kill('SIGKILL');
  await exitOf(kids[0]);
  assert.equal(flags()[keyOf(st)], 1, '크래시로 불변 플래그가 남았다');
  const file = path.join(dir, 'a.mp4');
  assert.deepEqual(await lock.clearImmutableByIdentity(file, {...id, ino: String(BigInt(st.ino) + 1n)}), notCleared('IDENTITY_MISMATCH', dir));
  assert.equal(flags()[keyOf(st)], 1, '다른 파일이면 그대로');
  assert.deepEqual(await lock.clearImmutableByIdentity(path.join(dir, 'gone.mp4'), id), notCleared('ENOENT', dir));
  // 부모 폴더 자체가 없으면 대조할 값이 없다: 두 칸 없이 답하고, 부른 쪽은 확정하지 않는다
  assert.deepEqual(await lock.clearImmutableByIdentity(path.join(dir, 'missing-dir', 'gone.mp4'), id), {ok: true, cleared: false, reason: 'ENOENT'});
  // ctime이 없거나 일부만 있으면 도우미를 부르지 않고 EINVAL(사용자가 Finder에서 새로 건 잠금과 구별할 수 없다)
  for (const bad of [null, {}, {dev: 'x', ino: '1'}, {dev: '1', ino: '-1'}, {dev: '1', ino: '1'.repeat(21)},
    {dev: st.dev, ino: st.ino}, {dev: st.dev, ino: st.ino, ctimeSec: w.ctimeSec}, {dev: st.dev, ino: st.ino, ctimeNsec: w.ctimeNsec},
    {...id, ctimeSec: 'x'}, {...id, ctimeNsec: '1000000000'}, {...id, ctimeSec: Number(w.ctimeSec)}, {ino: st.ino, ctimeSec: w.ctimeSec, ctimeNsec: w.ctimeNsec}]) {
    assert.deepEqual(await lock.clearImmutableByIdentity(file, bad), {ok: false, code: 'EINVAL'}, JSON.stringify(bad));
  }
  assert.equal(flags()[keyOf(st)], 1, 'ctime 없는 해제 요청은 잠금을 건드리지 않는다');
  // ctime이 하나라도 다르면(사용자가 다시 잠금) IDENTITY_MISMATCH로 건드리지 않는다
  assert.deepEqual(await lock.clearImmutableByIdentity(file, {...id, ctimeNsec: String((Number(w.ctimeNsec) + 1) % 1e9)}), notCleared('IDENTITY_MISMATCH', dir));
  assert.equal(flags()[keyOf(st)], 1);
  assert.deepEqual(await lock.clearImmutableByIdentity('relative.mp4', id), {ok: false, code: 'EINVAL'});
  let linked = true;
  try { fs.symlinkSync(file, path.join(dir, 'link.mp4'), 'file'); } catch { linked = false; }
  if (linked) assert.deepEqual(await lock.clearImmutableByIdentity(path.join(dir, 'link.mp4'), id), {ok: false, code: 'ELOOP'});
  // GB7: 조상 폴더가 링크면 모의 도우미도 openParent와 같게 ELOOP로 거절한다
  const linkedDir = path.join(tmp(t, 'sf-maclock-linkdir-'), 'via');
  let dirLinked = true;
  try { fs.symlinkSync(dir, linkedDir, WIN ? 'junction' : 'dir'); } catch { dirLinked = false; }
  if (dirLinked) {
    assert.deepEqual(await lock.clearImmutableByIdentity(path.join(linkedDir, 'a.mp4'), id), {ok: false, code: 'ELOOP'});
    assert.equal(flags()[keyOf(st)], 1, '링크 조상 경로로는 풀지 않는다');
  }
  assert.deepEqual(await lock.clearImmutableByIdentity(file, id), {ok: true, cleared: true});
  assert.equal(flags()[keyOf(st)], undefined);
  assert.deepEqual(await lock.clearImmutableByIdentity(file, id), {ok: true, cleared: false}, '이미 풀린 파일');
  assert.equal(fs.readFileSync(file, 'utf8'), 'aaaa', '파일은 지우지도 바꾸지도 않는다');
});

test('크래시 재시작: recoverJournalLocked는 저널이 *Locked: true로 적은 (dev, ino, ctime)이 같은 고객 파일의 불변 플래그만 풀고, 고객 파일은 지우지 않으며 안내로 남긴다', async t => {
  const root = tmp(t), userData = path.join(root, 'userData'), out = path.join(root, 'out');
  fs.mkdirSync(userData); fs.mkdirSync(out);
  const state = tmp(t, 'sf-maclock-state-');
  // 1. 첫 부팅: 두 파일을 만들고 잠근 채 워커가 죽는다(앱 강제 종료)
  const first = mockLock(t, {state});
  const parent = await first.lock.openParent(out);
  const v = await first.lock.createRelative(parent.handle, 'clip.mp4');
  const m = await first.lock.createRelative(parent.handle, 'clip.shortform-manifest.json');
  const vs = await first.lock.fstat(v.handle), ms = await first.lock.fstat(m.handle);
  const vw = await first.lock.writeBytesAndSync(v.handle, Buffer.from('video'));
  const mw = await first.lock.writeBytesAndSync(m.handle, Buffer.from('{}'));
  first.kids[0].kill('SIGKILL');
  await exitOf(first.kids[0]);
  assert.deepEqual(Object.keys(first.flags()).sort(), [keyOf(vs), keyOf(ms)].sort());
  // 남의 파일: 같은 이름 자리였다가 바뀐 파일은 (dev, ino)가 달라 건드리지 않는다
  const other = path.join(out, 'other.mp4');
  fs.writeFileSync(other, 'someone else');
  const os1 = fs.statSync(other, {bigint: true});
  const otherKey = String(os1.dev) + ':' + String(os1.ino);
  fs.writeFileSync(path.join(state, 'flags.json'), JSON.stringify({...first.flags(), [otherKey]: 1}));
  // 2. 재시작: 새 잠금 · 저장소. staging 저널을 남겨 둔다(만든 두 파일 + 식별값이 어긋난 다른 파일)
  const second = mockLock(t, {state});
  const calls = [];
  const store = S.createShortformStore({userData, clearImmutable: (p, st) => { calls.push(path.basename(p)); return second.lock.clearImmutableByIdentity(p, st); }});
  const hash = S.memberHashOf('member-a'), storeId = S.storeIdOf('dept-cafe-01'), runId = 'a'.repeat(32);
  const journal = {phase: 'staging', bootId: 'old-boot', attemptId: 'b'.repeat(32), version: 1,
    mp4Path: path.join(out, 'clip.mp4'), mp4Created: true, mp4Stat: lockIdOf(vs, vw),
    manifestPath: other, manifestCreated: true, manifestStat: lockIdOf(ms, mw),
    mp4Sha256: 'c'.repeat(64), manifestSha256: 'd'.repeat(64), committedAt: null, mp4Locked: true, manifestLocked: true};
  // GB3: *Locked 불리언이 없는 옛 staging 저널은 해제 대상이 없다(도우미를 한 번도 부르지 않고 잠금을 그대로 둔다)
  const legacy = {...journal};
  delete legacy.mp4Locked; delete legacy.manifestLocked;
  await store.writeAtomic(store.runSegs(hash, storeId, runId), 'export-journal.json', JSON.stringify(legacy));
  assert.equal((await store.recoverJournalLocked(hash, storeId, runId, {})).state, 'staging');
  assert.deepEqual(calls, [], '옛 저널은 잠금 해제 0회');
  assert.equal(second.flags()[keyOf(vs)], 1, '옛 저널의 파일 잠금은 그대로');
  // GB5: *Locked: true여도 ctime이 없으면(잠근 직후 저널 저장 전 크래시) 풀지 않고 lockMayRemain으로만 알린다
  const noCtime = {...journal, mp4Stat: {dev: vs.dev, ino: vs.ino}, manifestStat: {dev: ms.dev, ino: ms.ino}};
  await store.writeAtomic(store.runSegs(hash, storeId, runId), 'export-journal.json', JSON.stringify(noCtime));
  const nc = await store.recoverJournalLocked(hash, storeId, runId, {});
  assert.equal(nc.state, 'staging');
  assert.deepEqual(calls, [], 'ctime 없는 식별값으로는 도우미를 부르지 않는다');
  assert.deepEqual(nc.lockMayRemain.map(x => [path.basename(x.path), x.code]).sort(), [['clip.mp4', 'LOCK_CTIME_MISSING'], ['other.mp4', 'LOCK_CTIME_MISSING']]);
  assert.equal(second.flags()[keyOf(vs)], 1, '사용자 잠금일 수 있으니 그대로');
  await store.writeAtomic(store.runSegs(hash, storeId, runId), 'export-journal.json', JSON.stringify(journal));
  const r = await store.recoverJournalLocked(hash, storeId, runId, {});
  assert.equal(r.state, 'staging');
  assert.deepEqual(calls.sort(), ['clip.mp4', 'other.mp4'], '저널의 두 후보만 대조한다');
  const left = second.flags();
  assert.equal(left[keyOf(vs)], undefined, '만든 파일의 불변 플래그는 풀렸다');
  assert.equal(left[otherKey], 1, '(dev, ino)가 다른 남의 파일은 그대로');
  assert.equal(left[keyOf(ms)], 1, '저널이 가리키지 않는 경로의 파일은 건드리지 않는다');
  assert.deepEqual(fs.readdirSync(out).sort(), ['clip.mp4', 'clip.shortform-manifest.json', 'other.mp4'], '고객 파일 삭제 0건');
  assert.equal(fs.readFileSync(path.join(out, 'clip.mp4'), 'utf8'), 'video');
  const idx = await store.readIndex(hash, storeId);
  assert.ok(idx.unfinishedExportNotices.some(n => n.path === path.join(out, 'clip.mp4') && n.created === true), '미완성 파일 안내로 남긴다');
  assert.equal(await store.readJournal(hash, storeId, runId), null, '저널은 정리됐다');
  // clearImmutable: null을 명시하면 저장소 기본값도 쓰지 않는다
  calls.length = 0;
  await store.writeAtomic(store.runSegs(hash, storeId, runId), 'export-journal.json', JSON.stringify(journal));
  await store.recoverJournalLocked(hash, storeId, runId, {clearImmutable: null});
  assert.deepEqual(calls, []);
  // GA4: 풀기가 실패하면(던짐) 안내 병합까지만 하고 저널을 지우지 않는다(unlock_pending). 파일은 남는다
  const throwing = S.createShortformStore({userData, clearImmutable: async () => { throw new Error('boom'); }});
  await throwing.writeAtomic(throwing.runSegs(hash, storeId, runId), 'export-journal.json', JSON.stringify(journal));
  assert.equal((await throwing.recoverJournalLocked(hash, storeId, runId, {})).state, 'unlock_pending');
  const kept = await throwing.readJournal(hash, storeId, runId);
  assert.equal(kept.phase, 'staging');
  assert.equal(kept.noticesMerged, true, '안내는 이미 병합했다고 적는다(중복 기록 방지)');
  assert.equal(fs.existsSync(path.join(out, 'clip.mp4')), true);
});

test('호스트 배선: macOS 기본 잠금은 maclock이고, 저널 복구 호출에 clearImmutable을 넘긴다(Windows · 그 밖은 기존 그대로)', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'solio-shortform-host.cjs'), 'utf8');
  assert.match(src, /winlock \|\| \(process\.platform === 'darwin' \? createMacLock\(maclock \|\| \{\}\) : process\.platform === 'win32' \? createWinLock\(\) : createWinLock\(\{platform: process\.platform\}\)\)/);
  assert.match(src, /const clearImmutable = typeof lock\.clearImmutableByIdentity === 'function' \? \(p, st\) => lock\.clearImmutableByIdentity\(p, st\) : null;/);
  assert.equal((src.match(/store\.recoverJournalLocked\(held\.hash, [^\n]*\bclearImmutable[,}]/g) || []).length, 2, '방 열기 · 통째 삭제 두 복구 자리');
  // GA1: 통째 삭제의 committed 저널 복구는 인증 가드를 함께 넘긴다
  assert.match(src, /store\.recoverJournalLocked\(held\.hash, s, runId, \{clearImmutable, guard: authGuard, authorize\}\)/);
  // GA3: 방 열기의 세 복구 자리(영상 저널 · 초안 저널 · pendingUnlocks)는 실시간 부서 권한 재확인을 함께 넘긴다
  assert.equal((src.match(/\{guard, authorize, skipLive: /g) || []).length, 2);
  assert.match(src, /store\.drainPendingUnlocks\(held\.hash, storeId, \{clearImmutable, guard, authorize\}\)/);
  assert.match(src, /S\.createShortformStore\(\{[^}]*clearImmutable/, '저장소 기본값(실행 정리 · 내보내기 선복구)에도 넘긴다');
  const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.cjs'), 'utf8');
  assert.match(main, /function solioShortformMaclock\(\)\{if\(process\.platform!=='darwin'\|\|!app\.isPackaged\)return null;/);
  assert.match(main, /shortformMaclockSha256/);
  assert.match(main, /path\.join\(process\.resourcesPath,'shortform-maclock','shortform-maclock'\)/);
  assert.match(main, /maclock:solioShortformMaclock\(\),/);
});

test('C 원문 정적 검사: 지우는 호출 0건, 커널 불변 잠금 · 전체 내림 · 경로 확정 · 배타 생성 · 링크 거절 · 볼륨 능력 확인을 모두 쓴다', () => {
  const src = fs.readFileSync(C_SOURCE, 'utf8');
  const code = stripC(src);
  for (const banned of BANNED_C) assert.doesNotMatch(code, banned, String(banned));
  for (const needed of ['UF_IMMUTABLE', 'F_FULLFSYNC', 'F_GETPATH', 'O_CREAT', 'O_EXCL', 'O_NOFOLLOW', 'O_DIRECTORY', 'VOL_CAP_FMT_NO_IMMUTABLE_FILES', 'fchflags', 'fgetattrlist', 'openat', 'CC_SHA256_Init', 'SIGTERM', 'SIGINT', 'EXPORT_VOLUME_UNSUPPORTED', 'IDENTITY_MISMATCH']) assert.ok(src.includes(needed), needed);
  for (const header of ['<stdio.h>', '<stdlib.h>', '<stdint.h>', '<stdbool.h>', '<string.h>', '<errno.h>', '<fcntl.h>', '<unistd.h>', '<signal.h>', '<sys/stat.h>', '<sys/param.h>', '<sys/attr.h>', '<CommonCrypto/CommonDigest.h>']) assert.ok(src.includes('#include ' + header), header);
  // 시스템 헤더만 쓴다(외부 라이브러리 0건)
  for (const m of src.matchAll(/#include\s+([<"][^>"]+[>"])/g)) assert.match(m[1], /^<(?:std\w+|string|errno|fcntl|unistd|signal|sys\/\w+|CommonCrypto\/CommonDigest)\.h>$/, m[1]);
  // 불변 플래그를 거는 곳은 다 쓰고 전체 내림 뒤 한 곳, 푸는 곳은 닫기 · 크래시 복구뿐이다
  assert.equal((code.match(/\|\s*\(uint32_t\)UF_IMMUTABLE/g) || []).length, 1);
  assert.match(code, /full_sync\(h->fd\);[\s\S]*?lock_immutable\(h\)/);
  assert.match(code, /st2\.st_flags & UF_IMMUTABLE\) == 0\) \{ h->immutable_locked = 0; return LOCK_UNSUPPORTED; \}/, '걸린 뒤 fstat으로 실제 반영을 다시 본다');
  assert.match(code, /\(uint64_t\)st\.st_dev != want_dev \|\| \(uint64_t\)st\.st_ino != want_ino/, '(dev, ino) 정확 일치에서만 푼다');
  assert.match(code, /O_RDWR \| O_CREAT \| O_EXCL \| O_NOFOLLOW \| O_CLOEXEC, 0644/);
  // 입력 줄 상한(32MiB 바이트의 base64) · 시작 신호
  assert.match(src, /#define MAX_DATA_BYTES \(\(size_t\)32 << 20\)/);
  assert.match(src, /\{\\"ready\\":true\}\\n/);
});

/* ════════════ 2단계 교차 검수(GA1~GA13 · A1~A4) 회귀 ════════════ */
const {execFileSync} = require('node:child_process');
const {openAndVerifyHelper} = require('../src/solio-shortform-maclock.cjs');
const {exportOps} = require('./fixtures/shortform-export-harness.cjs');
const {createSolioShortformHost} = require('../src/solio-shortform-host.cjs');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const HASH_A = S.memberHashOf('member-a'), STORE_A = S.storeIdOf('dept-cafe-01');
/* 목 워커 사본(0644)을 도우미 자리로 쓴다: 바꿔치기 · 변조 시험이 저장소 파일을 건드리지 않게 */
function helperCopy(t) {
  const dir = tmp(t, 'sf-maclock-bin-');
  const bin = path.join(dir, 'shortform-maclock');
  fs.copyFileSync(MOCK, bin);
  if (!WIN) fs.chmodSync(bin, 0o644);
  return bin;
}
const writeState = (state, name, value) => fs.writeFileSync(path.join(state, name), JSON.stringify(value));
const flagsIn = state => readFlagsFile(state);
const canSymlink = (target, link) => { try { fs.symlinkSync(target, link, WIN ? 'junction' : 'dir'); return true; } catch { return false; } };

test('GA8: openAndVerifyHelper는 O_NOFOLLOW로 연 fd에서 해시를 재고, 조상 링크 · setuid/setgid · 그룹/타인 쓰기 권한을 거절한다', async t => {
  const bin = helperCopy(t);
  const opened = openAndVerifyHelper(bin, MOCK_SHA);
  assert.ok(opened && Number.isInteger(opened.fd), '검증한 fd를 돌려준다');
  assert.equal(typeof opened.st.ino, 'bigint');
  fs.closeSync(opened.fd);
  assert.equal(openAndVerifyHelper(bin, 'f'.repeat(64)), null, '봉인값 불일치');
  assert.equal(openAndVerifyHelper('relative/shortform-maclock', MOCK_SHA), null);
  if (!WIN) {
    for (const mode of [0o664, 0o646, 0o4644, 0o2644]) {
      fs.chmodSync(bin, mode);
      assert.equal(openAndVerifyHelper(bin, MOCK_SHA), null, mode.toString(8));
      assert.equal(verifyHelperBinary(bin, MOCK_SHA), false, mode.toString(8));
    }
    fs.chmodSync(bin, 0o644);
  }
  assert.equal(verifyHelperBinary(bin, MOCK_SHA), true, '하위 호환 이름은 그대로 boolean');
  // 조상 폴더가 링크 · 정션이면 거절(대상 파일 자체는 일반 파일이어도)
  const linkDir = path.join(path.dirname(path.dirname(bin)), 'linked-' + path.basename(path.dirname(bin)));
  if (canSymlink(path.dirname(bin), linkDir)) {
    t.after(() => { try { fs.unlinkSync(linkDir); } catch { try { fs.rmdirSync(linkDir); } catch { /* 무시 */ } } });
    assert.equal(openAndVerifyHelper(path.join(linkDir, 'shortform-maclock'), MOCK_SHA), null, '조상 링크');
  }
});

test('GA8: 검증 → spawn 사이(beforeSpawn)와 spawn → 준비 신호 사이에 도우미가 바뀌면 SIGKILL로 끝내고 EXPORT_LOCK_UNSUPPORTED다', async t => {
  const bin = helperCopy(t), state = tmp(t, 'sf-maclock-state-');
  const kids = [];
  let swap = 'beforeSpawn';
  const lock = createMacLock({platform: 'darwin', binaryPath: bin, expectedSha256: MOCK_SHA, timeoutMs: 10000,
    hooks: {beforeSpawn: async () => {
      if (swap !== 'beforeSpawn') return;
      if (!WIN) {
        // 같은 바이트의 새 파일로 이름 바꿔치기(해시는 같아도 연 fd와 다른 파일이다)
        fs.copyFileSync(MOCK, bin + '.new'); fs.chmodSync(bin + '.new', 0o644); fs.renameSync(bin + '.new', bin);
      } else {
        // Windows는 열린 fd 위 rename이 EPERM이라 제자리 변경으로 바꾼다(size · mtime · ctime 변화로 탐지)
        fs.appendFileSync(bin, '\n');
      }
    }},
    spawnImpl: (file, args, options) => {
      const c = spawn(process.execPath, [file, state, 'normal'], {...options, env: process.env});
      kids.push(c);
      // 띄운 직후 확인이 지난 뒤 · 준비 신호 전에 같은 자리 파일 내용을 바꾼다
      if (swap === 'beforeReady') setImmediate(() => fs.appendFileSync(bin, '\n'));
      return c;
    }});
  cleanup(t).locks.push(lock);
  const killed = (c, msg) => {
    if (WIN) assert.ok(c.signalCode === 'SIGKILL' || c.exitCode !== 0, msg);
    else assert.equal(c.signalCode, 'SIGKILL', msg);
  };
  assert.deepEqual(await lock.probe(), UNSUPPORTED);
  assert.equal(kids.length, 1, '띄운 뒤에 바뀐 것을 알아챘다');
  await exitOf(kids[0]);
  killed(kids[0]);
  // Windows 제자리 변경은 원래 바이트로 되돌려 2단계(beforeReady)도 같은 조건에서 본다
  if (WIN) fs.writeFileSync(bin, fs.readFileSync(MOCK));
  swap = 'beforeReady';
  assert.deepEqual(await lock.probe(), UNSUPPORTED);
  assert.equal(kids.length, 2);
  await exitOf(kids[1]);
  killed(kids[1], '준비 신호 직후 확인이 잡는다');
  // 바뀐 바이트(끝 줄바꿈 추가)는 봉인값과 달라 다음 세대는 띄우지도 않는다
  swap = null;
  assert.deepEqual(await lock.probe(), UNSUPPORTED);
  assert.equal(kids.length, 2);
  // 원래 바이트로 되돌리면 다시 뜬다
  fs.writeFileSync(bin, fs.readFileSync(MOCK));
  assert.deepEqual(await lock.probe(), {ok: true});
  assert.equal(kids.length, 3);
});

test('GA3 · A2: 잠겼을 수 있는 핸들은 워커 크래시 · 시간 초과 뒤 close가 LOCK_STATE_UNKNOWN이고, 살아 있는 워커의 닫기 실패도 ok로 덮지 않는다', {timeout: 60_000}, async t => {
  const dir = tmp(t);
  let stall = null;
  const {lock, kids, state} = mockLock(t, {hooks: {beforeSend: ({op}) => (op === stall ? 'stall' : null)}});
  const parent = await lock.openParent(dir);
  const a = await lock.createRelative(parent.handle, 'a.mp4');
  const st = await lock.fstat(a.handle);
  const idle = await lock.createRelative(parent.handle, 'idle.mp4');
  assertLocked(await lock.writeBytesAndSync(a.handle, Buffer.from('aaaa')));
  kids[0].kill('SIGKILL');
  await exitOf(kids[0]);
  assert.deepEqual(await lock.close(a.handle), {ok: false, code: 'LOCK_STATE_UNKNOWN'}, '크래시: 풀렸다고 거짓말하지 않는다');
  assert.deepEqual(await lock.close(a.handle), {ok: true}, '알린 뒤에는 조용하다');
  assert.deepEqual(await lock.close(idle.handle), {ok: true}, '쓰지 않은(잠그지 않은) 핸들은 그대로 조용히 끝난다');
  assert.deepEqual(await lock.close(parent.handle), {ok: true});
  assert.equal(flagsIn(state)[keyOf(st)], 1, 'SIGKILL이라 플래그가 남았다');
  // 시간 초과: 쓰기 답을 받지 못했다
  const p2 = await lock.openParent(dir);
  const b = await lock.createRelative(p2.handle, 'b.mp4');
  stall = 'writeBytes';
  assert.deepEqual(await untilTimeout(t, () => lock.writeBytesAndSync(b.handle, Buffer.from('bbbb'))), {ok: false, code: 'ETIMEDOUT'});
  stall = null;
  assert.deepEqual(await lock.close(b.handle), {ok: false, code: 'LOCK_STATE_UNKNOWN'});
  // 살아 있는 워커의 닫기 실패(불변 플래그 해제 실패)는 그 코드 그대로
  const p3 = await lock.openParent(dir);
  const c = await lock.createRelative(p3.handle, 'c.mp4');
  const cst = await lock.fstat(c.handle);
  await lock.writeBytesAndSync(c.handle, Buffer.from('cccc'));
  writeState(state, 'control.json', {closeFail: 'EIO'});
  assert.deepEqual(await lock.close(c.handle), {ok: false, code: 'EIO'});
  assert.equal(flagsIn(state)[keyOf(cst)], 1, '해제 실패라 플래그는 남는다');
  writeState(state, 'control.json', {});
  assert.equal(lock.uncertainCount(), 0);
});

test('GA6: verifyLocked · readSha256AndSize · close는 잠근 뒤 누가 풀었거나(chflags 0) 풀었다 다시 걸었거나(ctime) 바꿨으면 LOCK_BROKEN이다', async t => {
  const dir = tmp(t), {lock, state} = mockLock(t);
  const parent = await lock.openParent(dir);
  assert.deepEqual(await lock.verifyLocked(parent.handle), {ok: false, code: 'EBADF'}, '폴더 핸들');
  const a = await lock.createRelative(parent.handle, 'a.mp4');
  assert.deepEqual(await lock.verifyLocked(a.handle), {ok: false, code: 'LOCK_BROKEN'}, '아직 잠그지 않은 핸들은 보호되지 않는다');
  const st = await lock.fstat(a.handle);
  await lock.writeBytesAndSync(a.handle, Buffer.from('aaaa'));
  assert.deepEqual(await lock.verifyLocked(a.handle), {ok: true});
  assert.equal((await lock.readSha256AndSize(a.handle)).ok, true);
  // 외부 해제(chflags 0)
  const flags = flagsIn(state);
  delete flags[keyOf(st)];
  writeState(state, 'flags.json', flags);
  assert.deepEqual(await lock.verifyLocked(a.handle), {ok: false, code: 'LOCK_BROKEN'});
  assert.deepEqual(await lock.readSha256AndSize(a.handle), {ok: false, code: 'LOCK_BROKEN'});
  // 풀었다 다시 걸어도(플래그는 돌아왔지만 시각이 바뀜) 깨진 것으로 본다
  await sleep(30);
  fs.utimesSync(path.join(dir, 'a.mp4'), new Date(), new Date());
  writeState(state, 'flags.json', {...flagsIn(state), [keyOf(st)]: 1});
  assert.deepEqual(await lock.verifyLocked(a.handle), {ok: false, code: 'LOCK_BROKEN'});
  assert.deepEqual(await lock.close(a.handle), {ok: false, code: 'LOCK_BROKEN'}, '닫기도 ok로 숨기지 않는다');
  assert.equal(flagsIn(state)[keyOf(st)], 1, 'GA3: 사용자가 다시 건 잠금은 닫으면서도 벗기지 않는다');
  if (!WIN) {
    // ctime만 바뀌는 경우(chmod): chflags(0) 뒤 다시 걸면 APFS ctime이 바뀌는 것과 같다
    const b = await lock.createRelative(parent.handle, 'b.mp4');
    await lock.writeBytesAndSync(b.handle, Buffer.from('bbbb'));
    assert.deepEqual(await lock.verifyLocked(b.handle), {ok: true});
    await sleep(30);
    fs.chmodSync(path.join(dir, 'b.mp4'), 0o644);
    assert.deepEqual(await lock.verifyLocked(b.handle), {ok: false, code: 'LOCK_BROKEN'});
  }
});

test('GA9 · A4(목 워커): openParent는 뿌리부터 한 성분씩 내려가 중간 · 마지막 링크를 ELOOP로 거절하고, 시스템 뿌리 폴더 자체는 연다', async t => {
  const dir = tmp(t), {lock} = mockLock(t);
  const realDir = path.join(dir, 'real'), inner = path.join(realDir, 'inner');
  fs.mkdirSync(inner, {recursive: true});
  const link = path.join(dir, 'link');
  if (canSymlink(realDir, link)) {
    assert.deepEqual(await lock.openParent(path.join(link, 'inner')), {ok: false, code: 'ELOOP'}, '중간 성분 링크');
    assert.deepEqual(await lock.openParent(link), {ok: false, code: 'ELOOP'}, '마지막 성분 링크');
  }
  assert.equal((await lock.openParent(inner)).ok, true);
  assert.deepEqual(await lock.openParent(path.join(dir, 'missing')), {ok: false, code: 'ENOENT'});
  if (!WIN) {
    for (const root of ['/tmp', '/var', '/etc']) {
      const r = await lock.openParent(root);
      assert.equal(r.ok, true, root + '는 ELOOP 없이 열린다');
      assert.equal(r.finalPath, fs.realpathSync(root));
    }
  }
});

test('GA6 · GA9 · GA10 · GA11 · A3 · A4: C 원문은 단계별 openat · 신호 차단 잠금 · 불변 스냅샷 대조 · 닫기 실패 보고 · verifyLocked를 쓴다', () => {
  const src = fs.readFileSync(C_SOURCE, 'utf8');
  const code = src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ');
  const fn = name => { const i = code.indexOf(name + '('); assert.ok(i >= 0, name); const open = code.indexOf('{', i); let d = 0, j = open; for (; j < code.length; j++) { if (code[j] === '{') d++; else if (code[j] === '}' && --d === 0) break; } return code.slice(i, j + 1); };
  // GA9 · A4: 열기 전에 정규화하고, / 부터 한 성분씩 openat(O_NOFOLLOW)으로 내려간다
  const parent = fn('static void op_open_parent');
  assertBefore(parent, 'normalize_root_link(dir, norm', 'open_dir_nofollow(norm', '정규화가 열기보다 먼저');
  assert.doesNotMatch(parent, /\bopen\(dir,/, '입력 경로를 통째로 열지 않는다');
  const walk = fn('static int open_dir_nofollow');
  assert.match(walk, /open\("\/", O_RDONLY \| O_DIRECTORY \| O_CLOEXEC\)/);
  assert.match(walk, /openat\(cur, seg, O_RDONLY \| O_DIRECTORY \| O_NOFOLLOW \| O_CLOEXEC\)/);
  assert.match(walk, /seg\[0\] == '\.' && seg\[1\] == '\.'[\s\S]*?EINVAL/);
  assert.match(walk, /e == ENOTDIR && fstatat\(cur, seg, &lst, AT_SYMLINK_NOFOLLOW\) == 0 && S_ISLNK\(lst\.st_mode\)\) e = ELOOP/);
  assert.match(walk, /close\(cur\);\s*cur = next;/, '다음 단계로 가기 전에 앞 fd를 닫는다');
  assert.match(parent, /F_GETPATH[\s\S]*any_link\(norm\) \|\| any_link\(fin\)/, '이중 방어');
  assert.match(code, /al\.volattr = ATTR_VOL_INFO \| ATTR_VOL_CAPABILITIES;/);
  assert.doesNotMatch(code, /ATTR_VOL_ATTRIBUTES|vol_attributes_attr_t/);
  // GA11 · A3: fchflags(UF_IMMUTABLE)부터 immutable_locked · 스냅샷 기록까지 SIGTERM · SIGINT · SIGHUP을 막는다
  const lockFn = fn('static int lock_immutable');
  assert.match(lockFn, /sigaddset\(&mask, SIGTERM\);\s*sigaddset\(&mask, SIGINT\);\s*sigaddset\(&mask, SIGHUP\);/);
  assertBefore(lockFn, 'sigprocmask(SIG_BLOCK, &mask, &old)', 'lock_immutable_masked(h)');
  assertBefore(lockFn, 'lock_immutable_masked(h)', 'sigprocmask(SIG_SETMASK, &old, NULL)');
  const masked = fn('static int lock_immutable_masked');
  const order = ['fchflags(h->fd, orig | (uint32_t)UF_IMMUTABLE)', 'h->immutable_locked = 1;', 'fstat(h->fd, &st2)', 'h->locked_ctime = SF_CTIME(st2);', 'flock(h->fd, LOCK_EX | LOCK_NB)'];
  order.reduce((at, part) => { const i = masked.indexOf(part); assert.ok(i > at, part); return i; }, -1);
  // A2: 보조 flock은 미지원과 일시 경합(Spotlight의 LOCK_SH)만 넘어가고, 그 밖의 실패는 방금 건 불변 플래그를 되돌린 뒤 알린다
  assert.match(masked, /if \(e != ENOTSUP && e != EOPNOTSUPP && e != EWOULDBLOCK && e != EAGAIN\) \{[^}]*\s*if \(verify_immutable_intact\(h\) && fchflags\(h->fd, orig\) == 0\) h->immutable_locked = 0;\s*return e;/);
  assert.match(fn('static void op_write_file'), /open_dir_nofollow[\s\S]*openat\(pfd, slash \+ 1/);
  assert.match(fn('static void op_create'), /!out\) \{ free\(fb\); \(void\)release_slot\(h\)/);
  // GA6: 이미 걸려 있던 불변 플래그(사용자의 Finder 잠금)는 도우미 소유로 적지 않고 EPERM으로 멈춘다
  assert.match(masked, /if \(\(orig & \(uint32_t\)UF_IMMUTABLE\) != 0\) return EPERM;/);
  assertBefore(masked, '(orig & (uint32_t)UF_IMMUTABLE) != 0) return EPERM', 'fchflags(h->fd, orig | (uint32_t)UF_IMMUTABLE)', '먼저 걸린 잠금을 보는 것이 잠그기보다 먼저');
  // GA6: 불변 스냅샷과 대조
  for (const field of ['dev_t locked_dev;', 'ino_t locked_ino;', 'off_t locked_size;', 'nlink_t locked_nlink;', 'struct timespec locked_mtime;', 'struct timespec locked_ctime;']) assert.ok(code.includes(field), field);
  assert.match(code, /#ifdef __APPLE__\s*#define SF_MTIME\(s\) \(\(s\)\.st_mtimespec\)\s*#define SF_CTIME\(s\) \(\(s\)\.st_ctimespec\)\s*#else\s*#define SF_MTIME\(s\) \(\(s\)\.st_mtim\)\s*#define SF_CTIME\(s\) \(\(s\)\.st_ctim\)/);
  const intact = fn('static bool verify_immutable_intact');
  for (const part of ['fstat(h->fd, &st) != 0', '(st.st_flags & UF_IMMUTABLE) == 0', 'st.st_nlink != h->locked_nlink', 'st.st_dev != h->locked_dev || st.st_ino != h->locked_ino || st.st_size != h->locked_size',
    'same_timespec(SF_MTIME(st), h->locked_mtime)', 'same_timespec(SF_CTIME(st), h->locked_ctime)']) assert.ok(intact.includes(part), part);
  const readSha = fn('static void op_read_sha');
  assert.equal((readSha.match(/h->immutable_locked && !verify_immutable_intact\(h\)\) \{ reply_err\("LOCK_BROKEN"\)/g) || []).length, 2, '읽기 앞 · 뒤');
  assertBefore(readSha, 'LOCK_BROKEN', 'read(h->fd', '읽기 앞');
  { const a = readSha.indexOf('CC_SHA256_Final'), b = readSha.lastIndexOf('LOCK_BROKEN'); assert.ok(a >= 0 && b >= 0 && a < b, '읽기 뒤'); }
  assert.match(fn('static void op_verify_locked'), /!h->immutable_locked \|\| !verify_immutable_intact\(h\)\) \{ reply_err\("LOCK_BROKEN"\)/);
  assert.match(code, /strcmp\(op, "verifyLocked"\) == 0\) op_verify_locked\(a, n\)/);
  // GA10 · GA3 · GA4: 닫기는 풀기 전에 잠금을 확인하고, 깨진 잠금은 fchflags 없이 닫아 LOCK_BROKEN을 먼저 알리며, 풀기 · 닫기 실패를 ok로 숨기지 않는다
  const close = fn('static void op_close');
  assertBefore(close, 'bool intact = verify_immutable_intact(h);', 'fchflags(h->fd, h->orig_flags & ~(uint32_t)UF_IMMUTABLE)');
  assert.match(close, /if \(!intact\) \{\s*\(void\)close_slot\(h\);\s*reply_err\("LOCK_BROKEN"\);\s*return;\s*\}/);
  assert.equal((close.match(/reply\("\{\\"ok\\":true\}"\)/g) || []).length, 3, 'ok는 없는 핸들 · 잠그지 않은 핸들 · 정상 해제뿐');
  assert.match(fn('static int release_slot'), /if \(!verify_immutable_intact\(h\)\) e = RELEASE_LOCK_BROKEN;\s*else if \(fchflags\(h->fd, h->orig_flags & ~\(uint32_t\)UF_IMMUTABLE\) != 0\) e = errno \? errno : EIO;[\s\S]*return e;/);
  assert.match(src, /#include <sys\/file\.h>/);
});

test('C 원문 컴파일: macOS는 실제 Apple SDK로 컴파일 · 링크, 리눅스는 cc · clang + macOS 심 헤더로 -std=c99 -O2 -Wall -Wextra -Werror 경고 0건', t => {
  const cc = ['cc', 'clang', 'gcc'].find(name => { try { execFileSync(name, ['--version'], {stdio: 'ignore'}); return true; } catch { return false; } });
  if (process.platform === 'darwin' && !cc) assert.fail('GD1: no C compiler on macOS');
  if (WIN || !cc) { t.skip(WIN ? 'Windows는 C 컴파일 확인을 하지 않는다' : 'C 컴파일러가 없는 PC'); return; }
  const flags = ['-std=c99', '-O2', '-Wall', '-Wextra', '-Werror'];
  let args, out;
  if (process.platform === 'darwin') {
    // 심 헤더 없이 실제 SDK 헤더 · libSystem으로 실행 파일까지 링크한다
    out = path.join(tmp(t), 'shortform-maclock');
    args = [...flags, C_SOURCE, '-o', out];
  } else {
    const shim = path.join(__dirname, 'fixtures', 'maclock-shim');
    out = path.join(tmp(t), 'shortform-maclock.o');
    args = [...flags, '-I', shim, '-include', path.join(shim, 'macos-shim.h'), '-c', C_SOURCE, '-o', out];
  }
  const r = require('node:child_process').spawnSync(cc, args, {encoding: 'utf8'});
  assert.equal(r.status, 0, r.stderr);
  assert.equal(String(r.stderr || '').trim(), '', '경고 0건');
  assert.ok(fs.statSync(out).size > 0);
  if (process.platform === 'darwin') assert.ok((fs.statSync(out).mode & 0o111) !== 0, '링크된 실행 파일');
});

test('r6 GA10 · A4: 대기열 시간 제외 · 긴 한도 · close 중 크래시', {timeout: 60_000}, async t => {
  const slowKid = () => {
    const {PassThrough} = require('node:stream'), c = Object.assign(new (require('node:events'))(), {stdin: new PassThrough(), stdout: new PassThrough(), exitCode: null, signalCode: null, kill: () => c.emit('exit')});
    let q = Promise.resolve();
    c.stdin.on('data', d => { for (const l of String(d).split('\n').filter(Boolean)) q = q.then(() => new Promise(r => setTimeout(r, 200))).then(() => c.stdout.write(l.split('\t')[0] + '\t{"ok":true}\n')); });
    setImmediate(() => c.stdout.write('{"ready":true}\n'));
    return c;
  };
  const slow = createMacLock({platform: 'darwin', binaryPath: helperCopy(t), expectedSha256: MOCK_SHA, opTimeoutMs: 300, spawnImpl: slowKid});
  cleanup(t).locks.push(slow);
  // 3개 요청을 함께 넣되 각 응답에서만 200ms를 보낸다. 실제 자식 실행과 파일 준비에 걸리는 시간은 빼 둔다.
  const turn = () => new Promise(resolve => setImmediate(resolve));
  t.mock.timers.enable({apis: ['setTimeout']});
  t.after(() => t.mock.timers.reset());
  const probes = Promise.all([slow.probe(), slow.probe(), slow.probe()]);
  await turn();
  for (let n = 0; n < 3; n++) { t.mock.timers.tick(200); await turn(); }
  assert.deepEqual(await probes, [{ok: true}, {ok: true}, {ok: true}]);
  const dir = tmp(t);
  let killClose = false;
  const {lock, kids} = mockLock(t, {opTimeoutMs: 100, hooks: {beforeSend: ({op}) => (op === 'readSha' ? 'stall' : op === 'close' && killClose ? (killClose = false, kids.at(-1).kill('SIGKILL'), 'stall') : null)}});
  const parent = await lock.openParent(dir);
  const a = await lock.createRelative(parent.handle, 'a.mp4');
  assertLocked(await lock.writeBytesAndSync(a.handle, Buffer.from('aaaa')));
  const sha = lock.readSha256AndSize(a.handle);
  await turn(); // 직전 요청이 끝나고 읽기 제한이 걸린 뒤 일반 한도의 네 배를 보낸다.
  t.mock.timers.tick(400);
  assert.equal(kids[0].killed, false);
  kids[0].kill('SIGKILL');
  assert.deepEqual(await sha, {ok: false, code: 'EIO'});
  const b = await lock.createRelative((await lock.openParent(dir)).handle, 'b.mp4');
  assertLocked(await lock.writeBytesAndSync(b.handle, Buffer.from('b')));
  killClose = true;
  assert.deepEqual(await lock.close(b.handle), {ok: false, code: 'LOCK_STATE_UNKNOWN'});
  t.mock.timers.reset();
});

/* 실제 exportVideo를 목 워커 잠금으로 돌리는 한 벌 */
async function exportRig(t, {lock, state, hooks = {}, wrapStore = null, clearImmutable = null, userData = null} = {}) {
  const root = tmp(t, 'sf-maclock-export-');
  const ud = userData || path.join(root, 'userData'), out = path.join(root, 'out');
  fs.mkdirSync(ud, {recursive: true}); fs.mkdirSync(out);
  // saveDir.dir을 바꾸면 다음 저장 대화상자가 그 폴더를 고른다(새 폴더로 다시 저장)
  const saveDir = {dir: out};
  const rig = await exportOps({userData: ud, hash: HASH_A, storeId: STORE_A, winlock: lock, hooks, wrapStore, clearImmutable,
    dialog: {save: async ({kind}) => path.join(saveDir.dir, kind === 'draft' ? 'draft.json' : (saveDir.video || 'clip.mp4'))}});
  const r = await rig.ops.render(rig.ctx, {runId: rig.runId});
  assert.equal(r.ok, true);
  return {...rig, userData: ud, out, root, saveDir, state, mp4: path.join(out, 'clip.mp4'), manifest: path.join(out, 'clip.shortform-manifest.json'), draftFile: path.join(out, 'draft.json')};
}
const statKey = file => { const st = fs.statSync(file, {bigint: true}); return String(st.dev) + ':' + String(st.ino); };

test('GA12 크래시 재시작(실제 exportVideo): MP4를 잠근 뒤 2번째 파일을 만들기 전에 앱이 죽으면 실제 저널이 mp4Locked: true로 남고, 새 저장소 · 호스트가 그 저널로 잠금을 푼다', async t => {
  const state = tmp(t, 'sf-maclock-state-');
  let first = null;
  first = mockLock(t, {state, hooks: {beforeCreate: async ({nth}) => {
    if (nth !== 2) return;
    // MP4는 다 쓰고 UF_IMMUTABLE까지 걸렸다. 2번째 파일을 만들기 전에 도우미와 앱이 함께 죽는다
    first.kids[0].kill('SIGKILL');
    await exitOf(first.kids[0]);
    throw Object.assign(new Error('APP_CRASH'), {code: 'APP_CRASH'});
  }}});
  const rig = await exportRig(t, {lock: first.lock, state});
  await assert.rejects(rig.ops.exportVideo(rig.ctx, {runId: rig.runId, version: 1}), e => e.code === 'APP_CRASH');
  const j = rig.journal();
  assert.ok(j, '실제 exportVideo가 쓴 저널이 남았다(시험이 손으로 만들지 않는다)');
  assert.equal(j.phase, 'staging');
  assert.equal(j.mp4Locked, true, 'MP4를 잠갔을 수 있다고 적혀 있다');
  assert.equal(j.manifestLocked, false);
  assert.equal(j.mp4Created, true);
  assert.equal(j.manifestCreated, false);
  assert.equal(j.mp4Path, rig.mp4);
  assert.equal(String(j.mp4Stat.dev) + ':' + String(j.mp4Stat.ino), statKey(rig.mp4));
  assert.equal(flagsIn(state)[statKey(rig.mp4)], 1, '크래시로 불변 플래그가 남았다');
  assert.deepEqual(fs.readdirSync(rig.out), ['clip.mp4']);
  // 2. 재시작: 새 도우미 · 새 호스트(새 저장소)가 방을 열며 그 실제 저널을 읽어 푼다
  await first.lock.dispose();
  const second = mockLock(t, {state});
  const calls = [];
  const winlock = {...second.lock, clearImmutableByIdentity: (p, st) => { calls.push(p); return second.lock.clearImmutableByIdentity(p, st); }};
  const host = createSolioShortformHost({userData: rig.userData, getAuthState: () => ({signedIn: true, account: {synk_user_id: 'member-a'}, sessionGeneration: 1}),
    departments: async () => [{id: 'dept-cafe-01', name: '동네 카페'}], winlock, ffmpeg: {ffmpegPath: null}, appRoot: path.join(__dirname, '..')});
  const snap = await host.snapshot({storeId: STORE_A});
  assert.equal(snap.ok, true, JSON.stringify(snap).slice(0, 300));
  assert.deepEqual(calls, [rig.mp4], 'mp4Locked인 파일만 푼다');
  assert.equal(flagsIn(state)[statKey(rig.mp4)], undefined, '불변 플래그가 풀렸다');
  assert.equal(rig.journal(), null, '저널은 정리됐다');
  assert.equal(fs.readFileSync(rig.mp4).length > 0, true, '고객 파일은 지우지 않는다');
  const idx = await rig.real.readIndex(HASH_A, STORE_A);
  assert.ok(idx.unfinishedExportNotices.some(n => n.path === rig.mp4 && n.created === true), '미완성 파일 안내');
  assert.deepEqual(idx.exportedEvents, [], '내보냄으로 세지 않는다');
});

test('GA3 · A2(실제 exportVideo): 워커가 죽고 즉시 해제도 실패하면 EXPORT_INCOMPLETE와 함께 저널(mp4Locked: true)을 지우지 않고, 다음 복구가 이어서 푼다', async t => {
  const state = tmp(t, 'sf-maclock-state-'), bin = helperCopy(t);
  let first = null;
  first = mockLock(t, {state, binaryPath: bin, hooks: {beforeCreate: async ({nth}) => {
    if (nth !== 2) return;
    first.kids[0].kill('SIGKILL');
    await exitOf(first.kids[0]);
    fs.appendFileSync(bin, '\n// 도우미 변조: 새 워커를 띄우지 못한다\n');
  }}});
  const rig = await exportRig(t, {lock: first.lock, state, clearImmutable: (p, st) => first.lock.clearImmutableByIdentity(p, st)});
  const r = await rig.ops.exportVideo(rig.ctx, {runId: rig.runId, version: 1});
  assert.equal(r.code, 'EXPORT_INCOMPLETE');
  assert.deepEqual(r.preserved.map(p => [path.basename(p.path), p.classification]), [['clip.mp4', 'confirmed_incomplete_artifact']]);
  const j = rig.journal();
  assert.ok(j, '해제 미확정이라 저널을 지키고 최신 상태로 저장한다');
  assert.equal(j.mp4Locked, true);
  assert.equal(flagsIn(state)[statKey(rig.mp4)], 1);
  // 도우미는 되돌렸지만 남은 잠금 해제는 여전히 실패한다(권한 · 볼륨 오류). 새 폴더로 다시 저장하면 영구히 막히지 않는다:
  // 미확정 잠금은 원장 pendingUnlocks로 옮기고 옛 저널을 치운 뒤 새 내보내기가 끝까지 간다
  fs.writeFileSync(bin, fs.readFileSync(MOCK));
  writeState(state, 'control.json', {clearFail: 'EACCES'});
  const again = path.join(rig.root, 'again');
  fs.mkdirSync(again);
  rig.saveDir.dir = again;
  const r2 = await rig.ops.exportVideo(rig.ctx, {runId: rig.runId, version: 1});
  assert.equal(r2.ok, true, JSON.stringify(r2));
  assert.equal(rig.journal(), null, '옛 저널은 원장으로 옮긴 뒤 치웠고 새 저장도 정리했다');
  assert.deepEqual(fs.readdirSync(again).sort(), ['clip.mp4', 'clip.shortform-manifest.json']);
  assert.equal(flagsIn(state)[statKey(rig.mp4)], 1, '옛 파일의 잠금은 아직 남아 있다');
  let idx = await rig.real.readIndex(HASH_A, STORE_A);
  assert.deepEqual(idx.pendingUnlocks.map(p => [p.path, keyOf(p.stat)]), [[rig.mp4, statKey(rig.mp4)]], '미확정 잠금을 원장으로 옮겼다');
  assert.ok(Number.isFinite(idx.pendingUnlocks[0].since));
  assert.match(idx.pendingUnlocks[0].stat.ctimeSec, /^\d+$/, '잠근 직후 ctime도 함께 옮긴다');
  assert.equal(idx.unfinishedExportNotices.filter(n => n.path === rig.mp4).length, 1, '안내는 한 번만');
  assert.equal(idx.exportedEvents.length, 1, '새 저장은 정상 반영된다');
  // 권한이 돌아오면 drainPendingUnlocks가 남은 잠금을 푼다(풀지 못한 동안은 원장에 그대로 남는다)
  const unlock = (p, st) => first.lock.clearImmutableByIdentity(p, st);
  assert.deepEqual(await rig.real.drainPendingUnlocks(HASH_A, STORE_A, {clearImmutable: unlock}), {resolved: 0, left: 1, changed: false});
  writeState(state, 'control.json', {});
  const drained = await rig.real.drainPendingUnlocks(HASH_A, STORE_A, {clearImmutable: unlock});
  assert.equal(drained.resolved, 1); assert.equal(drained.left, 0);
  assert.equal(flagsIn(state)[statKey(rig.mp4)], undefined, '남은 잠금이 풀렸다');
  idx = await rig.real.readIndex(HASH_A, STORE_A);
  assert.equal(idx.pendingUnlocks, undefined, '다 풀리면 원장에서 빠진다');
  assert.ok(fs.existsSync(rig.mp4), '고객 파일은 지우지 않는다');
});

test('GA5: 정상 저장은 쓰기 직전에 mp4Locked · manifestLocked를 true로 적고, 닫아서 푼 뒤 false로 원자 저장한 다음에야 원장에 반영한다', async t => {
  const {lock, state} = mockLock(t);
  const writes = [];
  const wrapStore = real => ({...real, writeAtomic: async (segs, name, data, guard) => {
    if (name === 'export-journal.json') { const j = JSON.parse(data); writes.push([j.phase, j.mp4Locked, j.manifestLocked]); }
    return real.writeAtomic(segs, name, data, guard);
  }});
  const seen = {};
  const rig = await exportRig(t, {lock, state, wrapStore, hooks: {beforeCommit: () => { seen.flags = Object.keys(flagsIn(state)).length; }}});
  const r = await rig.ops.exportVideo(rig.ctx, {runId: rig.runId, version: 1});
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(seen.flags, 2, '확정 직전 두 파일 모두 잠겨 있다');
  // 잠근 직후마다 ctime을 식별값에 더해 한 번 더 적는다(MP4 잠금 뒤 · 사용 기록 잠금 뒤)
  assert.deepEqual(writes, [['staging', false, false], ['staging', false, false], ['staging', true, false], ['staging', true, false], ['staging', true, false], ['staging', true, true],
    ['staging', true, true], ['closing', true, true], ['committed', false, false]], '잠금 전 true 기록 → 잠근 직후 ctime 기록 → 닫기 전 closing → 정상으로 닫힌 뒤에만 committed(*Locked: false)');
  assert.deepEqual(flagsIn(state), {});
  assert.equal(rig.journal(), null);
  const idx = await rig.real.readIndex(HASH_A, STORE_A);
  assert.equal(idx.exportedEvents.length, 1);
  // committed인데 *Locked가 false면 복구는 사용자가 직접 건 잠금을 절대 풀지 않는다
  const calls = [];
  const unlock = async (p) => { calls.push(p); return {ok: true, cleared: true}; };
  const base = {phase: 'committed', bootId: 'old', attemptId: 'b'.repeat(32), version: 1, mp4Path: rig.mp4, mp4Created: true, mp4Stat: {dev: '1', ino: '2', ...CT},
    manifestPath: rig.manifest, manifestCreated: true, manifestStat: {dev: '1', ino: '3', ...CT}, mp4Sha256: 'c'.repeat(64), manifestSha256: 'd'.repeat(64), committedAt: Date.now()};
  for (const extra of [{mp4Locked: false, manifestLocked: false}, {}]) {
    await rig.real.writeAtomic(rig.real.runSegs(HASH_A, STORE_A, rig.runId), 'export-journal.json', JSON.stringify({...base, ...extra}));
    assert.equal((await rig.real.recoverJournalLocked(HASH_A, STORE_A, rig.runId, {clearImmutable: unlock})).state, 'committed');
  }
  assert.deepEqual(calls, [], 'committed는 *Locked가 true일 때만 푼다(옛 committed 저널도 풀지 않는다)');
  await rig.real.writeAtomic(rig.real.runSegs(HASH_A, STORE_A, rig.runId), 'export-journal.json', JSON.stringify({...base, mp4Locked: false, manifestLocked: true}));
  await rig.real.recoverJournalLocked(HASH_A, STORE_A, rig.runId, {clearImmutable: unlock});
  assert.deepEqual(calls, [rig.manifest]);
  assert.equal((await rig.real.readIndex(HASH_A, STORE_A)).exportedEvents.length, 1, '같은 실행은 한 번만 센다');
});

test('GA6(실제 exportVideo): 확정 직전 verifyLocked가 잠금 해제를 잡으면 원장에 반영하지 않고 EXPORT_INCOMPLETE(LOCK_BROKEN)', async t => {
  const {lock, state} = mockLock(t);
  const rig = await exportRig(t, {lock, state, hooks: {beforeCommit: ({mp4Path}) => {
    const flags = flagsIn(state); delete flags[statKey(mp4Path)]; writeState(state, 'flags.json', flags); // 누가 Finder에서 잠금을 풀었다
  }}});
  const r = await rig.ops.exportVideo(rig.ctx, {runId: rig.runId, version: 1});
  assert.equal(r.code, 'EXPORT_INCOMPLETE');
  assert.equal(r.reason, 'LOCK_BROKEN');
  assert.deepEqual(flagsIn(state), {}, '남은 잠금도 모두 풀었다');
  assert.equal(rig.journal(), null);
  const idx = await rig.real.readIndex(HASH_A, STORE_A);
  assert.deepEqual(idx.exportedEvents, []);
  assert.equal(idx.runs.find(x => x.runId === rig.runId).exportedMp4Sha256, undefined);
});

test('GA5 · GA6 · GB5: closing을 적은 뒤 · 닫기 직전에 잠금이 깨지면(close가 LOCK_BROKEN) committed를 한 번도 적지 않고 미완성으로 안내한다', async t => {
  const {lock, state} = mockLock(t);
  const phases = [];
  const wrapStore = real => ({...real, writeAtomic: async (segs, name, data, guard) => {
    await real.writeAtomic(segs, name, data, guard);
    const j = name === 'export-journal.json' ? JSON.parse(data) : null;
    if (j) phases.push(j.phase);
    if (j && j.phase === 'closing' && j.mp4Locked === true) { const flags = flagsIn(state); delete flags[statKey(j.mp4Path)]; writeState(state, 'flags.json', flags); }
  }});
  const rig = await exportRig(t, {lock, state, wrapStore});
  const r = await rig.ops.exportVideo(rig.ctx, {runId: rig.runId, version: 1});
  assert.equal(r.code, 'EXPORT_INCOMPLETE');
  assert.equal(r.reason, 'LOCK_BROKEN');
  assert.deepEqual(flagsIn(state), {});
  assert.equal(rig.journal(), null, '저널은 잠금을 다 푼 뒤 정리됐다');
  assert.equal(phases.includes('committed'), false, 'committed는 디스크에 한 번도 적히지 않았다');
  const idx = await rig.real.readIndex(HASH_A, STORE_A);
  assert.deepEqual(idx.exportedEvents, [], '원장에 내보냄으로 쓰지 않았다');
  assert.deepEqual(r.preserved.map(p => p.classification), ['confirmed_incomplete_artifact', 'confirmed_incomplete_artifact']);
});

test('GA5 · GA4 · GB5: 닫기(해제)가 하나라도 실패하면 확정하지 않는다. 즉시 4항목 해제를 시도하고, 그것도 실패하면 closing 저널(*Locked)을 남겨 다음 복구가 미완성으로 안내하며 마저 푼다', async t => {
  const {lock, state} = mockLock(t);
  // 1) 닫기만 실패: 바로 풀기는 했지만 closeAll이 온전히 성공하지 않았으니 내보냄으로 적지 않는다
  const a = await exportRig(t, {lock, state, hooks: {beforeCommit: () => writeState(state, 'control.json', {closeFail: 'EIO'})}});
  const ra = await a.ops.exportVideo(a.ctx, {runId: a.runId, version: 1});
  writeState(state, 'control.json', {});
  assert.deepEqual([ra.code, ra.reason], ['EXPORT_INCOMPLETE', 'EIO'], JSON.stringify(ra));
  assert.equal(ra.preserved.some(p => p.lockMayRemain), false, '잠금은 다 풀렸다');
  assert.deepEqual(flagsIn(state), {});
  assert.equal(a.journal(), null);
  assert.deepEqual((await a.index()).exportedEvents, []);
  // 2) 닫기 · 즉시 해제 모두 실패: closing 저널에 두 잠금이 남고, 응답에도 잠금이 남았을 수 있다고 알린다
  const b = await exportRig(t, {lock, state, clearImmutable: (p, st) => lock.clearImmutableByIdentity(p, st),
    hooks: {beforeCommit: () => writeState(state, 'control.json', {closeFail: 'EIO', clearFail: 'EACCES'})}});
  const rb = await b.ops.exportVideo(b.ctx, {runId: b.runId, version: 1});
  assert.equal(rb.code, 'EXPORT_INCOMPLETE');
  assert.deepEqual(rb.preserved.map(p => [p.lockMayRemain, p.unlockPendingReason]), [[true, 'EACCES'], [true, 'EACCES']]);
  const j = b.journal();
  assert.deepEqual([j.phase, j.mp4Locked, j.manifestLocked, j.committedAt], ['closing', true, true, null]);
  assert.equal(Object.keys(flagsIn(state)).length, 2);
  // 권한이 돌아오면 다음 복구가 남은 파일만 풀고 저널을 지운다. 내보냄으로는 세지 않고 미완성으로 안내한다
  writeState(state, 'control.json', {});
  const rec = await b.real.recoverJournalLocked(HASH_A, STORE_A, b.runId, {});
  assert.deepEqual([rec.state, rec.phase], ['staging', 'closing']);
  assert.deepEqual(flagsIn(state), {});
  assert.equal(b.journal(), null);
  const idx = await b.index();
  assert.deepEqual(idx.exportedEvents, []);
  assert.equal(idx.unfinishedExportNotices.length, 2);
  // 3) 옛 판이 남긴 committed(*Locked: true) 저널은 지금처럼 원장에 한 번만 적고 마저 푼다(중복 기록 0건)
  const st = f => { const x = fs.statSync(f, {bigint: true}); return {dev: String(x.dev), ino: String(x.ino), ctimeSec: String(x.ctimeNs / 1000000000n), ctimeNsec: String(x.ctimeNs % 1000000000n)}; };
  writeState(state, 'flags.json', {[statKey(b.mp4)]: 1});
  await b.real.writeAtomic(b.real.runSegs(HASH_A, STORE_A, b.runId), 'export-journal.json', JSON.stringify({...j, phase: 'committed', committedAt: Date.now(), mp4Stat: st(b.mp4), manifestLocked: false}));
  writeState(state, 'control.json', {clearFail: 'EACCES'});
  assert.equal((await b.real.recoverJournalLocked(HASH_A, STORE_A, b.runId, {})).state, 'unlock_pending');
  assert.equal(b.journal().metricsRecorded, true);
  writeState(state, 'control.json', {});
  assert.equal((await b.real.recoverJournalLocked(HASH_A, STORE_A, b.runId, {})).state, 'committed');
  assert.equal((await b.index()).exportedEvents.length, 1, '중복 기록 0건');
  assert.deepEqual(flagsIn(state), {});
});

test('GA4: tryUnlockFile은 풀림 · 이미 풀림 · 다른 파일 · 부모가 있는 ENOENT만 확정하고, 오류 · 던짐 · 부모 없는 ENOENT(볼륨 분리)는 보류한다', async t => {
  const dir = tmp(t), file = path.join(dir, 'clip.mp4'), stat = {dev: String(fs.statSync(dir, {bigint: true}).dev), ino: '2', ...CT};
  const parent = {parentDev: stat.dev, parentIno: '9'};
  const run = r => S.tryUnlockFile(async () => { if (r instanceof Error) throw r; return r; }, file, stat);
  assert.equal((await run({ok: true, cleared: true})).resolved, true);
  assert.equal((await run({ok: true, cleared: false})).resolved, true);
  assert.equal((await run({ok: true, cleared: false, reason: 'IDENTITY_MISMATCH', ...parent})).resolved, true);
  assert.equal((await run({ok: true, cleared: false, reason: 'ENOENT', ...parent})).resolved, true, '도우미가 본 부모 폴더가 맞다: 지워진 파일');
  // GB7: 도우미 답에 부모 값이 없으면 지금 디스크에 부모 폴더가 있어도 확정하지 않는다(뒤늦은 경로 조회로 메우지 않는다)
  for (const reason of ['ENOENT', 'IDENTITY_MISMATCH']) assert.deepEqual(await run({ok: true, cleared: false, reason}), {resolved: false, code: 'VOLUME_MISSING'}, reason);
  const gone = path.join(dir, 'unplugged', 'clip.mp4');
  assert.deepEqual(await S.tryUnlockFile(async () => ({ok: true, cleared: false, reason: 'ENOENT'}), gone, stat), {resolved: false, code: 'VOLUME_MISSING'});
  for (const code of ['EACCES', 'EPERM', 'EIO', 'ETIMEDOUT', 'EXPORT_LOCK_UNSUPPORTED', 'LOCK_STATE_UNKNOWN']) assert.deepEqual(await run({ok: false, code}), {resolved: false, code});
  assert.equal((await run(null)).resolved, false);
  assert.equal((await run(new Error('boom'))).resolved, false);
  // 저널 쪽: 보류면 확정된 파일만 false로 바꾸고 안내 병합을 표시한 채 저널을 지킨다. 다음 복구는 남은 파일만 푼다
  const userData = path.join(dir, 'ud'); fs.mkdirSync(userData);
  const store = S.createShortformStore({userData});
  const runId = 'e'.repeat(32), segs = store.runSegs(HASH_A, STORE_A, runId);
  const j = {phase: 'staging', bootId: 'old', attemptId: 'f'.repeat(32), version: 1, mp4Path: path.join(dir, 'a.mp4'), mp4Created: true, mp4Stat: {dev: '1', ino: '2', ...CT}, mp4Locked: true,
    manifestPath: path.join(dir, 'a.json'), manifestCreated: true, manifestStat: {dev: '1', ino: '3', ...CT}, manifestLocked: true, mp4Sha256: 'c'.repeat(64), manifestSha256: 'd'.repeat(64), committedAt: null};
  await store.writeAtomic(segs, 'export-journal.json', JSON.stringify(j));
  const calls = [];
  const flaky = async p => { calls.push(path.basename(p)); return p.endsWith('.json') ? {ok: false, code: 'EACCES'} : {ok: true, cleared: true}; };
  const r1 = await store.recoverJournalLocked(HASH_A, STORE_A, runId, {clearImmutable: flaky});
  assert.equal(r1.state, 'unlock_pending');
  const kept = await store.readJournal(HASH_A, STORE_A, runId);
  assert.deepEqual([kept.mp4Locked, kept.manifestLocked, kept.noticesMerged], [false, true, true]);
  assert.equal((await store.readIndex(HASH_A, STORE_A)).unfinishedExportNotices.length, 2);
  calls.length = 0;
  const r2 = await store.recoverJournalLocked(HASH_A, STORE_A, runId, {clearImmutable: async p => { calls.push(path.basename(p)); return {ok: true, cleared: true}; }});
  assert.equal(r2.state, 'staging');
  assert.deepEqual(calls, ['a.json'], '남은 파일 하나만 푼다(이미 풀린 a.mp4는 다시 건드리지 않는다)');
  assert.equal(await store.readJournal(HASH_A, STORE_A, runId), null);
  assert.equal((await store.readIndex(HASH_A, STORE_A)).unfinishedExportNotices.length, 2, '안내 중복 0건');
  // GB3: *Locked 불리언이 없는 옛 staging 저널도 해제 대상이 아니다(true가 명시된 항목만)
  assert.deepEqual(S.lockTargetsOf({...j, mp4Locked: undefined, manifestLocked: undefined}), []);
  assert.deepEqual(S.lockTargetsOf({...j, mp4Locked: 'true', manifestLocked: 1}), []);
  assert.deepEqual(S.lockTargetsOf({...j, mp4Locked: false, manifestLocked: undefined}).map(x => x.key), []);
  assert.deepEqual(S.lockTargetsOf({...j, phase: 'committed', mp4Locked: undefined, manifestLocked: undefined}), []);
});

test('GA2 · GA7 · GA6(실제 exportBenchmarkDraft): 잠그기 전에 초안 저널을 쓰고, 경로 (dev, ino) · verifyLocked를 대조하며, 크래시로 남은 초안 잠금을 다음 복구가 푼다', async t => {
  const {lock, kids, state} = mockLock(t);
  // 1) 정상: 쓰는 동안 초안 저널(draftLocked: true)이 있고, 끝나면 저널을 지운다
  const seen = {};
  let current = null;
  const ok = await exportRig(t, {lock, state});
  const wrapped = {...lock, writeBytesAndSync: async (h, b) => { seen.journal = current && current.draftJournal(); return lock.writeBytesAndSync(h, b); }};
  const r1 = await ok.ops.exportBenchmarkDraft(ok.ctx, {runId: ok.runId});
  assert.equal(r1.ok, true, JSON.stringify(r1));
  assert.equal(ok.draftJournal(), null, '정상 닫힘이면 초안 저널을 지운다');
  assert.deepEqual(flagsIn(state), {});
  // 쓰기 직전 저널 모양
  const rig = current = await exportRig(t, {lock: wrapped, state});
  assert.equal((await rig.ops.exportBenchmarkDraft(rig.ctx, {runId: rig.runId})).ok, true);
  assert.deepEqual({...seen.journal, draftStat: null}, {phase: 'draft', bootId: rig.real.bootId, draftPath: rig.draftFile, draftCreated: true, draftStat: null, draftLocked: true});
  assert.equal(String(seen.journal.draftStat.dev) + ':' + String(seen.journal.draftStat.ino), statKey(rig.draftFile));
  // 2) GA7: 쓰고 다시 읽는 사이 Finder 이름 바꾸기 → IDENTITY
  const renamer = {...lock, readSha256AndSize: async h => { const r = await lock.readSha256AndSize(h); await sleep(20); /* 커널 ctime 눈금(수 ms)을 넘겨 이름 바꾸기가 ctime을 확실히 바꾸게 */ fs.renameSync(path.join(rn.out, 'draft.json'), path.join(rn.out, 'draft-moved.json')); return r; }};
  const rn = await exportRig(t, {lock: renamer, state});
  const r2 = await rn.ops.exportBenchmarkDraft(rn.ctx, {runId: rn.runId});
  assert.equal(r2.code, 'EXPORT_INCOMPLETE');
  assert.equal(r2.reason, 'IDENTITY');
  assert.equal(rn.draftJournal(), null);
  // 목 워커에서는 이름 바꾸기가 ctime을 바꿔(실제 macOS는 잠긴 파일의 이름을 못 바꾼다) 「밖에서 다시 건 잠금」으로 보인다:
  // GA3에 따라 그 잠금은 벗기지 않는다
  const moved = path.join(rn.out, 'draft-moved.json');
  assert.deepEqual(Object.keys(flagsIn(state)), [statKey(moved)]);
  writeState(state, 'flags.json', {});
  // 3) GA6: 잠금이 풀렸으면 LOCK_BROKEN
  const breaker = {...lock, verifyLocked: async h => { const flags = flagsIn(state); for (const k of Object.keys(flags)) delete flags[k]; writeState(state, 'flags.json', flags); return lock.verifyLocked(h); }};
  const br = await exportRig(t, {lock: breaker, state});
  const r3 = await br.ops.exportBenchmarkDraft(br.ctx, {runId: br.runId});
  assert.equal(r3.reason, 'LOCK_BROKEN');
  assert.equal(br.draftJournal(), null);
  // 4) 크래시: 잠근 뒤 다시 읽기 전에 도우미 · 앱이 죽으면 초안 저널(draftLocked: true)이 남는다
  const crasher = {...lock, readSha256AndSize: async () => { const kid = kids[kids.length - 1]; kid.kill('SIGKILL'); await exitOf(kid); throw Object.assign(new Error('APP_CRASH'), {code: 'APP_CRASH'}); }};
  const cr = await exportRig(t, {lock: crasher, state});
  await assert.rejects(cr.ops.exportBenchmarkDraft(cr.ctx, {runId: cr.runId}), e => e.code === 'APP_CRASH');
  const dj = cr.draftJournal();
  assert.equal(dj.draftLocked, true);
  assert.equal(flagsIn(state)[statKey(cr.draftFile)], 1);
  // D2: 다음 시작에서 용량 정리가 먼저 돌아도(아직 잠금을 풀 수 없는 상태) 남은 초안 저널 · 실행 폴더를 지우지 않고, 그다음 복구가 푼다
  const store2 = S.createShortformStore({userData: cr.userData, limits: {memberBytes: 1, keepRuns: 0}, clearImmutable: (p, st) => lock.clearImmutableByIdentity(p, st)});
  writeState(state, 'control.json', {clearFail: 'EACCES'});
  await store2.enforceLimits(HASH_A, STORE_A, {});
  writeState(state, 'control.json', {});
  assert.equal(cr.draftJournal()?.draftLocked, true, '정리가 크래시 초안 저널을 보존했다');
  assert.equal(flagsIn(state)[statKey(cr.draftFile)], 1);
  const rec = await store2.recoverDraftJournalLocked(HASH_A, STORE_A, cr.runId, {});
  assert.equal(rec.state, 'draft');
  assert.equal(flagsIn(state)[statKey(cr.draftFile)], undefined);
  assert.equal(cr.draftJournal(), null);
  assert.ok((await store2.readIndex(HASH_A, STORE_A)).unfinishedExportNotices.some(n => n.path === cr.draftFile && n.created === true));
  assert.equal(fs.existsSync(cr.draftFile), true, '초안 파일은 지우지 않는다');
});

/* 앱만 죽는 크래시: 2번째 파일을 만들기 전에 도우미 입력이 닫히고(EOF → 도우미가 스스로 잠금을 푼다) 앱이 멈춘다 */
async function crashAfterMp4(t, {stdinEof = false, clear = true} = {}) {
  const state = tmp(t, 'sf-maclock-state-');
  let first = null;
  first = mockLock(t, {state, hooks: {beforeCreate: async ({nth}) => {
    if (nth !== 2) return;
    if (stdinEof) first.kids[0].stdin.end(); else first.kids[0].kill('SIGKILL');
    await exitOf(first.kids[0]);
    throw Object.assign(new Error('APP_CRASH'), {code: 'APP_CRASH'});
  }}});
  const rig = await exportRig(t, {lock: first.lock, state, ...(clear ? {clearImmutable: (p, st) => first.lock.clearImmutableByIdentity(p, st)} : {})});
  await assert.rejects(rig.ops.exportVideo(rig.ctx, {runId: rig.runId, version: 1}), e => e.code === 'APP_CRASH');
  assert.equal(rig.journal().mp4Locked, true);
  return {rig, first, state};
}

test('P1 회귀: 외장 드라이브 분리 · 폴더 이름 변경(VOLUME_MISSING)으로 잠금을 못 풀어도 새 폴더 영상 · 초안 재저장과 통째 삭제가 영구히 막히지 않는다', async t => {
  const {rig, first, state} = await crashAfterMp4(t);
  assert.equal(flagsIn(state)[statKey(rig.mp4)], 1);
  const oldKey = statKey(rig.mp4);
  // 내보낸 폴더 이름이 바뀌었다(분리된 USB와 같다: 부모 폴더조차 없다)
  const moved = rig.out + '-renamed';
  fs.renameSync(rig.out, moved);
  // 앞선 초안 저장도 같은 드라이브에서 잠금을 남겼다
  const lostDraft = path.join(rig.out, 'draft.json');
  await rig.real.writeAtomic(rig.real.runSegs(HASH_A, STORE_A, rig.runId), S.DRAFT_JOURNAL_FILE, JSON.stringify({phase: 'draft', bootId: 'previous-boot', draftPath: lostDraft,
    draftCreated: true, draftStat: {dev: '11', ino: '12', ctimeSec: '1796800000', ctimeNsec: '1'}, draftLocked: true}));
  const again = path.join(rig.root, 'again');
  fs.mkdirSync(again);
  rig.saveDir.dir = again;
  const v = await rig.ops.exportVideo(rig.ctx, {runId: rig.runId, version: 1});
  assert.equal(v.ok, true, JSON.stringify(v));
  const d = await rig.ops.exportBenchmarkDraft(rig.ctx, {runId: rig.runId});
  assert.equal(d.ok, true, JSON.stringify(d));
  assert.deepEqual(fs.readdirSync(again).sort(), ['clip.mp4', 'clip.shortform-manifest.json', 'draft.json']);
  assert.equal(rig.journal(), null); assert.equal(rig.draftJournal(), null);
  const idx = await rig.real.readIndex(HASH_A, STORE_A);
  assert.deepEqual(idx.pendingUnlocks.map(p => p.path).sort(), [lostDraft, rig.mp4].sort(), '두 미확정 잠금 모두 원장으로 옮겼다');
  assert.deepEqual(idx.pendingUnlocks.find(p => p.path === lostDraft).stat, {dev: '11', ino: '12', ctimeSec: '1796800000', ctimeNsec: '1'});
  assert.ok(idx.unfinishedExportNotices.some(n => n.path === lostDraft) && idx.unfinishedExportNotices.some(n => n.path === rig.mp4));
  // 통째 삭제도 STORAGE로 영구 실패하지 않는다: 앱 자료를 지우고 풀지 못한 파일은 lockMayRemain으로 알린다
  const host = createSolioShortformHost({userData: rig.userData, getAuthState: () => ({signedIn: true, account: {synk_user_id: 'member-a'}, sessionGeneration: 1}),
    departments: async () => [{id: 'dept-cafe-01', name: '동네 카페'}], winlock: first.lock, ffmpeg: {ffmpegPath: null}, appRoot: path.join(__dirname, '..')});
  const snap = await host.snapshot({storeId: STORE_A});
  assert.equal(snap.ok, true, JSON.stringify(snap).slice(0, 300));
  // C4: 지우기 전에 실제 가게 폴더가 있음을 먼저 확인한다(없는 경로로 「지웠다」가 거짓 통과하지 않게)
  const storeDir = path.join(rig.userData, ...rig.real.storeSegs(HASH_A, STORE_A));
  assert.equal(fs.existsSync(storeDir), true, '지우기 전에는 가게 폴더가 있다');
  const w = await host.wipe({storeId: STORE_A, scope: 'store', confirmToken: snap.wipeTokens.store, requestId: 'req-p1-volume'});
  assert.equal(w.ok, true, JSON.stringify(w));
  assert.equal(fs.existsSync(storeDir), false, '앱 자료를 지웠다');
  for (const f of [rig.mp4, lostDraft]) {
    const row = w.preserved.find(p => p.path === f);
    assert.ok(row, JSON.stringify(w.preserved));
    assert.deepEqual([row.lockMayRemain, row.unlockPendingReason], [true, 'VOLUME_MISSING']);
  }
  // 고객 파일은 지우지 않았다(옮겨진 폴더에 그대로, 잠금도 그대로)
  assert.ok(fs.existsSync(path.join(moved, 'clip.mp4')));
  assert.equal(flagsIn(state)[oldKey], 1);
});

test('P2 #1 회귀: 앱만 죽어 도우미가 EOF로 잠금을 푼 뒤 사용자가 Finder에서 다시 잠그면(ctime이 바뀜) 복구는 그 잠금을 풀지 않는다(IDENTITY_MISMATCH)', async t => {
  const {rig, first, state} = await crashAfterMp4(t, {stdinEof: true});
  const key = statKey(rig.mp4);
  assert.equal(flagsIn(state)[key], undefined, '도우미가 입력 끝(EOF)에서 스스로 잠금을 풀었다');
  const j = rig.journal();
  assert.equal(j.mp4Locked, true, '저널은 잠겼다고 남아 있다');
  assert.match(j.mp4Stat.ctimeSec, /^\d+$/, '잠근 직후 ctime을 저널에 적었다');
  assert.match(j.mp4Stat.ctimeNsec, /^\d{1,9}$/);
  // 사용자가 Finder에서 직접 잠근다: 플래그가 걸리고 ctime이 바뀐다
  await sleep(30);
  const st0 = fs.statSync(rig.mp4);
  fs.utimesSync(rig.mp4, st0.atime, new Date(st0.mtimeMs - 60000));
  writeState(state, 'flags.json', {...flagsIn(state), [key]: 1});
  const seen = [];
  const unlock = async (p, st) => { const r = await first.lock.clearImmutableByIdentity(p, st); seen.push([st, r]); return r; };
  const rec = await rig.real.recoverJournalLocked(HASH_A, STORE_A, rig.runId, {clearImmutable: unlock});
  assert.equal(rec.state, 'staging', '같은 파일이 아니라고 확정했으니 저널은 정리한다');
  assert.deepEqual(seen.map(([st, r]) => [Object.keys(st).sort(), r]), [[['ctimeNsec', 'ctimeSec', 'dev', 'ino', 'parentDev', 'parentIno'], notCleared('IDENTITY_MISMATCH', rig.out)]]);
  assert.equal(flagsIn(state)[key], 1, '사용자가 건 잠금은 그대로다');
  assert.equal(rig.journal(), null);
  // GC1: ctime 없는 옛 4인자 해제 · 반쪽 ctime은 EINVAL로 거절해 사용자의 Finder 잠금을 지킨다
  const id = fs.statSync(rig.mp4, {bigint: true});
  assert.deepEqual(await first.lock.clearImmutableByIdentity(rig.mp4, {dev: String(id.dev), ino: String(id.ino), ctimeSec: j.mp4Stat.ctimeSec, ctimeNsec: j.mp4Stat.ctimeNsec}),
    notCleared('IDENTITY_MISMATCH', rig.out));
  assert.deepEqual(await first.lock.clearImmutableByIdentity(rig.mp4, {dev: String(id.dev), ino: String(id.ino)}), {ok: false, code: 'EINVAL'});
  assert.deepEqual(await first.lock.clearImmutableByIdentity(rig.mp4, {dev: String(id.dev), ino: String(id.ino), ctimeSec: '1'}), {ok: false, code: 'EINVAL'});
  assert.equal(flagsIn(state)[key], 1, 'ctime 없는 요청으로는 절대 풀리지 않는다');
  // 지금 파일의 (dev, ino, ctime)이 모두 같을 때만 푼다
  const now = {dev: String(id.dev), ino: String(id.ino), ctimeSec: String(id.ctimeNs / 1000000000n), ctimeNsec: String(id.ctimeNs % 1000000000n)};
  assert.deepEqual(await first.lock.clearImmutableByIdentity(rig.mp4, now), {ok: true, cleared: true});
  assert.equal(flagsIn(state)[key], undefined);
});

test('P2 #2 회귀: closeAll이 불변 플래그 해제에 실패하면 dispose는 실패를 숨기지 않고 잠겼을 수 있는 핸들을 uncertainHandles로 옮긴다', async t => {
  const dir = tmp(t), {lock, state} = mockLock(t);
  const parent = await lock.openParent(dir);
  const a = await lock.createRelative(parent.handle, 'a.mp4');
  const st = await lock.fstat(a.handle);
  assertLocked(await lock.writeBytesAndSync(a.handle, Buffer.from('aaaa')));
  const idle = await lock.createRelative(parent.handle, 'idle.mp4');
  writeState(state, 'control.json', {closeFail: 'EIO'});
  assert.deepEqual(await lock.dispose(), {ok: false, code: 'EIO', failed: 1});
  assert.equal(lock.uncertainCount(), 1, '잠긴 핸들 하나만 미확정으로 옮긴다');
  assert.equal(lock.openCount(), 0);
  assert.equal(flagsIn(state)[keyOf(st)], 1, '해제 실패라 플래그가 남았다');
  assert.deepEqual(await lock.close(a.handle), {ok: false, code: 'LOCK_STATE_UNKNOWN'}, '풀렸다고 거짓말하지 않는다');
  assert.deepEqual(await lock.close(idle.handle), {ok: true});
  writeState(state, 'control.json', {});
  // 정상 closeAll은 { ok: true }(dispose한 잠금은 다시 쓰지 않으므로 새 잠금으로 본다)
  const {lock: lock2} = mockLock(t, {state});
  const p2 = await lock2.openParent(dir);
  const b = await lock2.createRelative(p2.handle, 'b.mp4');
  assertLocked(await lock2.writeBytesAndSync(b.handle, Buffer.from('bbbb')));
  assert.deepEqual(await lock2.dispose(), {ok: true});
  assert.equal(lock2.uncertainCount(), 0);
  assert.deepEqual(await lock2.dispose(), {ok: true}, '워커가 없으면 조용히 끝난다');
});

test('C 원문: closeAll은 해제 실패 수를 싣고, 쓰기 성공은 잠근 직후 ctime을 돌려주며, clearImmutable은 인자 6개(ctime 필수)로 (dev, ino, ctime)을 모두 대조한다(GA2 · GB3 · GB5 · GC1)', () => {
  const src = fs.readFileSync(C_SOURCE, 'utf8');
  assert.match(src, /static int release_all\(void\) \{[\s\S]*?if \(release_slot\(&handles\[i\]\) != 0\) failed\+\+;[\s\S]*?return failed;/);
  assert.match(src, /int failed = release_all\(\);\s*if \(failed == 0\) reply\("\{\\"ok\\":true,\\"failed\\":0\}"\);/);
  assert.match(src, /\{\\"ok\\":false,\\"code\\":\\"EIO\\",\\"failed\\":%d\}/);
  assert.match(src, /\{\\"ok\\":true,\\"ctimeSec\\":\\"%lld\\",\\"ctimeNsec\\":\\"%lld\\"\}[\s\S]*?h->locked_ctime\.tv_sec, \(long long\)h->locked_ctime\.tv_nsec/);
  const code = stripC(src, {keepStrings: true});
  const i = code.indexOf('static void op_clear_immutable(');
  assert.ok(i >= 0);
  const fn = code.slice(i, code.indexOf('\n}', i) + 2);
  assert.match(fn, /if \(n < 6\) \{ reply_err\("EINVAL"\); return; \}/, '인자 6개 미만은 EINVAL');
  // GB7: 부모 폴더를 먼저 열고 그 핸들 기준으로 파일을 연다. ENOENT · IDENTITY_MISMATCH는 아직 열려 있는 그 부모 핸들의 (dev, ino)를 싣는다
  assertBefore(fn, 'open_dir_nofollow(norm', 'openat(parent_fd, leaf, O_RDONLY | O_NOFOLLOW');
  assert.match(fn, /if \(e == ENOENT\) reply_not_cleared\(parent_fd, "ENOENT"\);[\s\S]*?close\(parent_fd\);/);
  assert.match(fn, /reply_not_cleared\(parent_fd, "IDENTITY_MISMATCH"\);\s*close\(fd\);\s*close\(parent_fd\);/);
  assert.match(src, /fstat\(parent_fd, &pst\) == 0\) \{\s*snprintf\(out, sizeof out, "[^;]*\\"parentDev\\":\\"%llu\\",\\"parentIno\\":\\"%llu\\"\}"/);
  assert.doesNotMatch(fn, /n < 4|n == 5|want_ctime\b/, '(dev, ino)만으로 푸는 옛 4인자 경로는 없다');
  assert.match(fn, /!parse_i64\(a\[4\], &want_ctime_sec\) \|\| !parse_i64\(a\[5\], &want_ctime_nsec\)/);
  assert.match(fn, /\(uint64_t\)st\.st_dev != want_dev \|\| \(uint64_t\)st\.st_ino != want_ino \|\|\s*\(long long\)SF_CTIME\(st\)\.tv_sec != want_ctime_sec \|\| \(long long\)SF_CTIME\(st\)\.tv_nsec != want_ctime_nsec/);
  assertBefore(fn, 'SF_CTIME(st).tv_nsec != want_ctime_nsec', 'fchflags(fd', '대조가 해제보다 먼저');
});

test('P1 초안 일관성: 초안 저장 도중 통째 삭제가 끼어들면(영상 저장과 같게) 초안 저널을 지우지 않고 최신 잠금 상태로 남겨 지우기가 이어받게 한다', async t => {
  const box = {};
  const {lock, state} = mockLock(t);
  const rig = await exportRig(t, {lock, state, hooks: {afterDraftCreate: () => { box.endWipe = box.rig.real.bumpEpoch(HASH_A, 'store', STORE_A); }}});
  box.rig = rig;
  try {
    const r = await rig.ops.exportBenchmarkDraft(rig.ctx, {runId: rig.runId});
    assert.equal(r.code, 'EXPORT_INCOMPLETE');
    assert.equal(r.reason, 'SHORTFORM_WIPED');
    const dj = rig.draftJournal();
    assert.ok(dj, '초안 저널을 지우지 않았다');
    assert.equal(dj.draftPath, rig.draftFile);
    assert.equal(dj.draftLocked, false, '닫아서 푼 상태를 적어 두었다');
    assert.deepEqual(flagsIn(state), {});
  } finally { box.endWipe?.(); }
});

/* ════════════ 2단계 2회차 교차 검수(GA1~GA20) 회귀 ════════════ */
/* C 원문에서 함수 하나를 잘라 낸다(주석 · 문자열 제외 원문 기준) */
function cFn(name) {
  const code = fs.readFileSync(C_SOURCE, 'utf8').replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ');
  const i = code.indexOf(name + '(');
  assert.ok(i >= 0, name);
  const open = code.indexOf('{', i);
  let d = 0, j = open;
  for (; j < code.length; j++) { if (code[j] === '{') d++; else if (code[j] === '}' && --d === 0) break; }
  return code.slice(i, j + 1);
}
const bumpCtime = (state, file, ns) => {
  const f = path.join(state, 'ctime-bump.json');
  let cur = {};
  try { cur = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { /* 없음 */ }
  const k = statKey(file);
  cur[k] = String(BigInt(cur[k] || '0') + BigInt(ns));
  fs.writeFileSync(f, JSON.stringify(cur));
};

test('GA18: 볼륨 미지원은 LOCK_UNSUPPORTED(-1)로, 실제 EPERM(1)은 EPERM으로 따로 답한다', async t => {
  const src = fs.readFileSync(C_SOURCE, 'utf8');
  assert.match(src, /#define LOCK_UNSUPPORTED \(-1\)/);
  const masked = cFn('static int lock_immutable_masked');
  assert.doesNotMatch(masked, /return 1;/, '1(EPERM과 같은 값)로 미지원을 알리지 않는다');
  assert.equal((masked.match(/return LOCK_UNSUPPORTED;/g) || []).length, 2);
  const fin = cFn('static void finish_write');
  assert.match(fin, /if \(e == LOCK_UNSUPPORTED\) \{ reply_err\("EXPORT_VOLUME_UNSUPPORTED"\); return; \}\s*else if \(e > 0\) \{ reply_err\(errno_code\(e\)\); return; \}/);
  // openParent의 볼륨 능력 확인도 같은 코드다. 도우미 자체를 못 쓰는 환경(EXPORT_LOCK_UNSUPPORTED)은 C 도우미가 내지 않는다
  assert.match(cFn('static void op_open_parent'), /if \(volume_refuses_immutable\(fd\)\) \{ close\(fd\); reply_err\("EXPORT_VOLUME_UNSUPPORTED"\); return; \}/);
  assert.doesNotMatch(stripC(src, {keepStrings: true}), /"EXPORT_LOCK_UNSUPPORTED"/);
  // 목 워커: 잠금(fchflags)이 EPERM이면 EPERM 그대로, 볼륨 미지원(noflag)이면 EXPORT_VOLUME_UNSUPPORTED
  const dir = tmp(t), {lock, state} = mockLock(t);
  writeState(state, 'control.json', {lockFail: 'EPERM'});
  const p = await lock.openParent(dir);
  const a = await lock.createRelative(p.handle, 'a.mp4');
  assert.deepEqual(await lock.writeBytesAndSync(a.handle, Buffer.from('a')), {ok: false, code: 'EPERM'});
  writeState(state, 'control.json', {});
  const nf = mockLock(t, {mode: 'noflag'});
  const p2 = await nf.lock.openParent(tmp(t));
  const b = await nf.lock.createRelative(p2.handle, 'b.mp4');
  assert.deepEqual(await nf.lock.writeBytesAndSync(b.handle, Buffer.from('b')), VOLUME_UNSUPPORTED);
});

test('볼륨 미지원 회귀(실제 exportVideo · exportBenchmarkDraft): 고른 폴더가 안전 저장을 못 하면 EXPORT_VOLUME_UNSUPPORTED로 알리고 EXPORT_IO_ERROR로 덮지 않는다', async t => {
  for (const kind of ['video', 'draft']) {
    const {lock, state} = mockLock(t, {mode: 'novolume'});
    const rig = await exportRig(t, {lock, state});
    const r = kind === 'video' ? await rig.ops.exportVideo(rig.ctx, {runId: rig.runId, version: 1}) : await rig.ops.exportBenchmarkDraft(rig.ctx, {runId: rig.runId});
    assert.deepEqual(r, VOLUME_UNSUPPORTED, kind);
    assert.deepEqual(fs.readdirSync(rig.out), [], kind + ': 파일을 만들기 전에 멈춘다');
  }
  // 도우미를 쓸 수 없는 환경은 그대로 EXPORT_LOCK_UNSUPPORTED다(사전 검사)
  const rig = await exportRig(t, {lock: createMacLock({platform: 'linux'}), state: null});
  assert.deepEqual(await rig.ops.exportVideo(rig.ctx, {runId: rig.runId, version: 1}), UNSUPPORTED);
  assert.deepEqual(await rig.ops.exportBenchmarkDraft(rig.ctx, {runId: rig.runId}), UNSUPPORTED);
});

test('볼륨 미지원 회귀(실제 exportVideo · exportBenchmarkDraft): 파일을 만든 뒤 잠금이 걸리지 않으면 고객 파일을 지우지 않고 EXPORT_INCOMPLETE에 reason EXPORT_VOLUME_UNSUPPORTED와 보존 목록을 싣는다', async t => {
  for (const kind of ['video', 'draft']) {
    const {lock, state} = mockLock(t, {mode: 'noflag'});
    const rig = await exportRig(t, {lock, state});
    const r = kind === 'video' ? await rig.ops.exportVideo(rig.ctx, {runId: rig.runId, version: 1}) : await rig.ops.exportBenchmarkDraft(rig.ctx, {runId: rig.runId});
    assert.equal(r.ok, false, kind);
    assert.equal(r.code, 'EXPORT_INCOMPLETE', kind + JSON.stringify(r));
    assert.equal(r.reason, 'EXPORT_VOLUME_UNSUPPORTED', kind);
    const file = kind === 'video' ? rig.mp4 : rig.draftFile;
    assert.ok(fs.existsSync(file), kind + ': 고객 파일은 지우지 않는다');
    assert.deepEqual(r.preserved.map(x => [x.path, x.classification]), [[file, 'confirmed_incomplete_artifact']], kind);
    assert.match(r.preserved[0].noticeId, /^[a-f0-9]{16}$/, '보존 항목은 경로 대신 닫을 번호를 함께 싣는다');
    assert.ok(r.retryNames && typeof r.retryNames === 'object', kind);
  }
});

test('isImmutableByIdentity: 읽기 전용으로 (dev, ino)가 같은 일반 파일의 잠금 상태만 답하고, 다른 파일 · 없는 파일은 부모 폴더 칸과 함께, 링크 · 오류는 실패로 답한다', async t => {
  const dir = tmp(t), {lock, state, flags} = mockLock(t);
  const p = await lock.openParent(dir);
  const a = await lock.createRelative(p.handle, 'a.mp4');
  const st = await lock.fstat(a.handle);
  await lock.writeBytesAndSync(a.handle, Buffer.from('aaaa'));
  const file = path.join(dir, 'a.mp4'), id = {dev: st.dev, ino: st.ino};
  const pst = fs.lstatSync(dir, {bigint: true}), parent = {parentDev: String(pst.dev), parentIno: String(pst.ino)};
  assert.deepEqual(await lock.isImmutableByIdentity(file, id), {ok: true, state: 'locked'});
  assert.equal(flags()[keyOf(st)], 1, '조회는 플래그를 바꾸지 않는다');
  assert.deepEqual(await lock.close(a.handle), {ok: true});
  assert.deepEqual(await lock.isImmutableByIdentity(file, id), {ok: true, state: 'unlocked'});
  assert.deepEqual(await lock.isImmutableByIdentity(file, {...id, ino: String(BigInt(st.ino) + 1n)}), {ok: true, state: 'mismatch', ...parent});
  assert.deepEqual(await lock.isImmutableByIdentity(path.join(dir, 'gone.mp4'), id), {ok: true, state: 'missing', ...parent});
  assert.deepEqual(await lock.isImmutableByIdentity(path.join(dir, 'no-dir', 'gone.mp4'), id), {ok: true, state: 'missing'});
  if (!WIN) {
    fs.symlinkSync(file, path.join(dir, 'link.mp4'));
    assert.deepEqual(await lock.isImmutableByIdentity(path.join(dir, 'link.mp4'), id), {ok: false, code: 'ELOOP'}, '링크는 따라가지 않고 실패로 답한다');
  }
  writeState(state, 'control.json', {probeFail: 'EACCES'});
  assert.deepEqual(await lock.isImmutableByIdentity(file, id), {ok: false, code: 'EACCES'});
  writeState(state, 'control.json', {});
  // ctime은 받지 않는다. dev · ino가 없거나 꼴이 틀리거나 경로가 상대 경로면 도우미를 부르지 않고 EINVAL이다
  for (const bad of [null, {}, {dev: 'x', ino: '1'}, {dev: '1', ino: '-1'}, {ino: st.ino}]) assert.deepEqual(await lock.isImmutableByIdentity(file, bad), {ok: false, code: 'EINVAL'}, JSON.stringify(bad));
  assert.deepEqual(await lock.isImmutableByIdentity('a.mp4', id), {ok: false, code: 'EINVAL'});
  assert.deepEqual(await createMacLock({platform: 'linux'}).isImmutableByIdentity(file, id), UNSUPPORTED);
  await lock.dispose();
  assert.equal((await lock.isImmutableByIdentity(file, id)).code, 'EXPORT_LOCK_UNSUPPORTED', 'dispose 뒤에는 도우미 미지원이다');
});

test('C 원문: isImmutable은 부모 폴더 핸들 기준 fstatat(AT_SYMLINK_NOFOLLOW)으로만 보고, 파일을 열거나 플래그를 바꾸지 않으며 모든 길에서 부모 핸들을 닫는다', () => {
  const src = fs.readFileSync(C_SOURCE, 'utf8');
  assert.match(src, /else if \(strcmp\(op, "isImmutable"\) == 0\) op_is_immutable\(a, n\);/);
  const fn = cFn('static void op_is_immutable');
  assert.match(fn, /if \(n != 4\) \{ reply_err\("EINVAL"\); return; \}/);
  assert.match(fn, /parse_u64\(a\[2\], &want_dev\)/);
  assert.match(fn, /normalize_root_link\(file, norm, sizeof norm\)/);
  assert.match(fn, /valid_leaf\(\(const unsigned char \*\)leaf, strlen\(leaf\)\)/);
  assert.match(fn, /open_dir_nofollow\(norm, &e\)/);
  assert.match(fn, /fstatat\(parent_fd, leaf, &st, AT_SYMLINK_NOFOLLOW\)/);
  assert.match(fn, /if \(S_ISLNK\(st\.st_mode\)\) \{ close\(parent_fd\); reply_err\("ELOOP"\); return; \}/);
  assert.match(fn, /\(st\.st_flags & UF_IMMUTABLE\) != 0/);
  assert.doesNotMatch(stripC(fn), /\bopenat\(|fchflags|chflags|\bopen\(/, '파일을 열거나 플래그를 바꾸지 않는다');
  // 부모 핸들을 연 뒤(if (parent_fd < 0) 블록 다음) 돌아가는 길(return · 함수 끝)마다, 그 블록 안에서 반환 직전에 close(parent_fd)를 불렀는지
  // 블록 · 문장 단위로 따라가며 본다(개수 비교가 아니다). 닫은 뒤에는 parent_fd를 다시 쓰지 않는다
  const afterOpen = isImmutableTail(stripC(fn));
  assert.deepEqual(closeBeforeEveryReturn(afterOpen), [], '모든 반환 길에서 부모 핸들을 닫는다');
  assert.match(afterOpen, /close\(parent_fd\);\s*bool locked/);
  // 검사기 자체 확인: 어느 반환 길이든 close 하나를 빼면 잡는다
  const closeAt = [...afterOpen.matchAll(/close\(parent_fd\);/g)].map(m => m.index);
  assert.ok(closeAt.length >= 4, String(closeAt.length));
  for (const at of closeAt) {
    const broken = afterOpen.slice(0, at) + afterOpen.slice(at + 'close(parent_fd);'.length);
    assert.notDeepEqual(closeBeforeEveryReturn(broken), [], '빠진 close를 잡는다: ' + at);
  }
  // 닫은 뒤 부모 핸들을 쓰면 잡는다
  assert.notDeepEqual(closeBeforeEveryReturn('{ close(parent_fd); reply_probe(parent_fd, "x"); return; }'.slice(1, -1)), []);
  // 조건부 닫기(return 없는 if (...) close(parent_fd);)는 무조건 닫기로 세지 않는다: 마지막 무조건 닫기를 조건부로 바꾸면 잡는다
  const lastClose = afterOpen.search(/close\(parent_fd\);\s*bool locked/);
  const condClose = afterOpen.slice(0, lastClose) + 'if (st.st_size > 0) close(parent_fd);' + afterOpen.slice(lastClose + 'close(parent_fd);'.length);
  assert.notDeepEqual(closeBeforeEveryReturn(condClose), [], '조건부 닫기를 잡는다');
  assert.notDeepEqual(closeBeforeEveryReturn('if (st.st_size > 0) close(parent_fd); return;'), [], '조건부 닫기 뒤 반환');
  assert.notDeepEqual(closeBeforeEveryReturn('if (st.st_size > 0) close(parent_fd);'), [], '조건부 닫기로 함수 끝');
  assert.notDeepEqual(closeBeforeEveryReturn('if (x) return; close(parent_fd);'), [], '닫기 전 조건부 반환');
  assert.deepEqual(closeBeforeEveryReturn('if (x) { close(parent_fd); return; } close(parent_fd);'), [], '블록 조건부 반환 뒤 무조건 닫기는 통과');
  assert.deepEqual(closeBeforeEveryReturn('close(parent_fd); if (x) return;'), [], '닫은 뒤 조건부 반환은 통과');
});
/* op_is_immutable 본문에서 if (parent_fd < 0) { ... } 블록 바로 뒤부터 함수 끝 앞까지 */
function isImmutableTail(fnSrc) {
  const at = fnSrc.indexOf('if (parent_fd < 0)');
  assert.ok(at >= 0);
  const open = fnSrc.indexOf('{', at);
  let d = 0, j = open;
  for (; j < fnSrc.length; j++) { if (fnSrc[j] === '{') d++; else if (fnSrc[j] === '}' && --d === 0) break; }
  return fnSrc.slice(j + 1, fnSrc.lastIndexOf('}'));
}
/* 블록마다 「이미 닫았는가」를 들고 문장을 차례로 본다. 안쪽 블록은 바깥의 상태를 물려받고, 안쪽에서 닫은 것은 바깥으로 올리지 않는다(보수적).
   돌려주는 값: 닫지 않은 채 반환하는 길 · 닫은 뒤 parent_fd를 쓰는 문장의 목록(없으면 []) */
function closeBeforeEveryReturn(src) {
  const bad = [], stack = [{closed: false}];
  let stmt = '', paren = 0;
  const top = () => stack[stack.length - 1];
  const statement = text => {
    const t = text.trim();
    if (!t) return;
    // 「if (...) a; else b;」처럼 중괄호 없는 문장은 조건 · else 머리를 떼고 본다.
    // 머리를 뗀 조건부 문장은 그 길에서만 실행되므로: 조건부 반환은 닫았는지 검사하되, 조건부 close(parent_fd)는 닫힘으로 세지 않는다
    const body = t.replace(/^(?:else\s+)?(?:if\s*\((?:[^()]|\([^()]*\))*\)\s*)?/, '').replace(/^else\s+/, '');
    const conditional = body !== t;
    if (/^close\(parent_fd\)$/.test(body)) { if (top().closed) bad.push('두 번 닫음: ' + t); if (!conditional) top().closed = true; return; }
    if (/^return\b/.test(body)) { if (!top().closed) bad.push('닫지 않고 반환: ' + t); return; }
    if (top().closed && /\bparent_fd\b/.test(body)) bad.push('닫은 뒤 사용: ' + t);
  };
  for (const ch of src) {
    if (ch === '(') paren++;
    else if (ch === ')') paren--;
    if (paren === 0 && ch === '{') { stack.push({closed: top().closed}); stmt = ''; continue; }
    if (paren === 0 && ch === '}') { statement(stmt); stmt = ''; stack.pop(); continue; }
    if (paren === 0 && ch === ';') { statement(stmt); stmt = ''; continue; }
    stmt += ch;
  }
  statement(stmt);
  // 함수 끝(암묵 반환)에서도 닫혀 있어야 한다
  if (!stack[0].closed) bad.push('함수 끝까지 닫지 않음');
  return bad;
}

test('GA19: 잠근 직후 링크 수(locked_nlink)를 기억해 정확히 같은지 본다(하드 링크가 더해지면 LOCK_BROKEN)', async t => {
  const fnIntact = cFn('static bool verify_immutable_intact');
  assert.match(fnIntact, /st\.st_nlink != h->locked_nlink\) return false;/);
  assert.doesNotMatch(fnIntact, /st_nlink < 1/);
  assert.match(cFn('static int lock_immutable_masked'), /h->locked_nlink = st2\.st_nlink;/);
  assert.match(cFn('static handle_t *keep_handle'), /handles\[i\]\.locked_nlink = 0;/);
  if (WIN) return;
  const dir = tmp(t), {lock} = mockLock(t);
  const p = await lock.openParent(dir);
  const a = await lock.createRelative(p.handle, 'a.mp4');
  assertLocked(await lock.writeBytesAndSync(a.handle, Buffer.from('aaaa')));
  assert.deepEqual(await lock.verifyLocked(a.handle), {ok: true});
  fs.linkSync(path.join(dir, 'a.mp4'), path.join(dir, 'a-link.mp4'));
  assert.deepEqual(await lock.verifyLocked(a.handle), {ok: false, code: 'LOCK_BROKEN'});
});

test('GA3 · GA4: 밖에서 풀었다 다시 건(사용자) 잠금은 close · closeAll · 입력 끝 어디서도 벗기지 않고, 해제 실패 코드보다 LOCK_BROKEN이 먼저다', async t => {
  // C 원문: 깨진 잠금 분기에는 fchflags가 없고, release_slot은 잠근 그대로일 때만 푼다
  const close = cFn('static void op_close');
  const broken = close.slice(close.indexOf('if (!intact)'), close.indexOf('}', close.indexOf('if (!intact)')) + 1);
  assert.doesNotMatch(broken, /fchflags/);
  assert.match(broken, /reply_err\("LOCK_BROKEN"\)/);
  assertBefore(close, 'if (!intact)', 'fchflags(', '해제 오류(EROFS 등)에 가려지지 않게 LOCK_BROKEN을 먼저 본다');
  const rel = cFn('static int release_slot');
  assertBefore(rel, 'verify_immutable_intact(h)', 'fchflags(');
  // 목 워커: 외부 해제 → 사용자 재잠금(ctime 바뀜)
  const dir = tmp(t), {lock, state} = mockLock(t);
  const p = await lock.openParent(dir);
  const relock = async name => {
    const h = await lock.createRelative(p.handle, name);
    assertLocked(await lock.writeBytesAndSync(h.handle, Buffer.from(name)));
    const file = path.join(dir, name);
    const flags = flagsIn(state); delete flags[statKey(file)]; writeState(state, 'flags.json', flags);
    bumpCtime(state, file, 1000);
    writeState(state, 'flags.json', {...flagsIn(state), [statKey(file)]: 1});
    return {h, file};
  };
  const a = await relock('a.mp4');
  // 해제(fchflags)가 실패하는 상황이어도 깨진 잠금은 LOCK_BROKEN이 먼저다
  writeState(state, 'control.json', {closeFail: 'EROFS'});
  assert.deepEqual(await lock.close(a.h.handle), {ok: false, code: 'LOCK_BROKEN'});
  writeState(state, 'control.json', {});
  assert.equal(flagsIn(state)[statKey(a.file)], 1, '사용자의 새 잠금을 벗기지 않았다');
  // closeAll(dispose)도 깨진 잠금은 건드리지 않고 실패로 센다
  const b = await relock('b.mp4');
  const ok = await lock.createRelative(p.handle, 'c.mp4');
  assertLocked(await lock.writeBytesAndSync(ok.handle, Buffer.from('c')));
  const d = await lock.dispose();
  assert.equal(d.ok, false, JSON.stringify(d));
  assert.equal(flagsIn(state)[statKey(b.file)], 1, 'closeAll도 사용자 잠금을 남긴다');
  assert.equal(flagsIn(state)[statKey(path.join(dir, 'c.mp4'))], undefined, '잠근 그대로인 핸들은 푼다');
  // 입력 끝(EOF)도 같다
  const e = mockLock(t, {state});
  const p2 = await e.lock.openParent(dir);
  const x = await e.lock.createRelative(p2.handle, 'x.mp4');
  assertLocked(await e.lock.writeBytesAndSync(x.handle, Buffer.from('x')));
  const xf = path.join(dir, 'x.mp4');
  bumpCtime(state, xf, 7);
  const kid = e.kids[e.kids.length - 1];
  kid.stdin.end();
  await exitOf(kid);
  assert.equal(flagsIn(state)[statKey(xf)], 1, 'EOF 정리도 깨진 잠금은 벗기지 않는다');
});

test('GA20: close(fd) 실패를 close · closeAll 답에 그대로 싣는다', async t => {
  const close = cFn('static void op_close');
  assert.match(close, /if \(cerr != 0\) \{ reply_err\(errno_code\(cerr\)\); return; \}/);
  assert.match(cFn('static int close_slot'), /int cerr = \(close\(h->fd\) != 0\) \? \(errno \? errno : EIO\) : 0;/);
  assert.match(cFn('static int release_slot'), /if \(e == 0 && cerr != 0\) e = cerr;/);
  const dir = tmp(t), {lock, state} = mockLock(t);
  const p = await lock.openParent(dir);
  const a = await lock.createRelative(p.handle, 'a.mp4');
  assertLocked(await lock.writeBytesAndSync(a.handle, Buffer.from('a')));
  writeState(state, 'control.json', {closeFdFail: 'EIO'});
  assert.deepEqual(await lock.close(a.handle), {ok: false, code: 'EIO'}, '불변 플래그를 풀었어도 닫기 실패는 숨기지 않는다');
  assert.equal(flagsIn(state)[statKey(path.join(dir, 'a.mp4'))], undefined);
  const b = await lock.createRelative(p.handle, 'b.mp4');
  assertLocked(await lock.writeBytesAndSync(b.handle, Buffer.from('b')));
  const d = await lock.dispose();
  assert.equal(d.ok, false, 'closeAll의 닫기 실패도 센다');
  writeState(state, 'control.json', {});
});

test('GA17: 핸들 표가 차면 create는 파일을 만들기 전에 EMFILE이다(0바이트 고아 파일 없음)', async t => {
  const create = cFn('static void op_create');
  assertBefore(create, 'has_free_handle()', 'openat(', '만들기 전에 자리를 본다');
  assert.match(create, /if \(!has_free_handle\(\)\) \{ free\(leaf\); reply_err\("EMFILE"\); return; \}/);
  const dir = tmp(t), {lock, state} = mockLock(t);
  const p = await lock.openParent(dir);
  writeState(state, 'control.json', {maxHandles: 1});
  assert.deepEqual(await lock.createRelative(p.handle, 'full.mp4'), {ok: false, code: 'EMFILE'});
  assert.equal(fs.existsSync(path.join(dir, 'full.mp4')), false);
  writeState(state, 'control.json', {});
});

test('GA9 목 워커(GB9): mtime은 그대로 두고 ctime만 바뀌어도 잠금이 깨진 것으로 본다', async t => {
  const dir = tmp(t), {lock, state} = mockLock(t);
  const p = await lock.openParent(dir);
  const a = await lock.createRelative(p.handle, 'a.mp4');
  assertLocked(await lock.writeBytesAndSync(a.handle, Buffer.from('a')));
  const file = path.join(dir, 'a.mp4');
  const m0 = fs.statSync(file, {bigint: true}).mtimeNs;
  bumpCtime(state, file, 1);
  assert.equal(fs.statSync(file, {bigint: true}).mtimeNs, m0, 'mtime은 그대로');
  assert.deepEqual(await lock.verifyLocked(a.handle), {ok: false, code: 'LOCK_BROKEN'});
});

test('GB7: 두 워커가 동시에 서로 다른 파일을 잠가도 서로의 플래그를 덮어쓰지 않는다', async t => {
  const state = tmp(t, 'sf-maclock-state-'), dir = tmp(t);
  const one = mockLock(t, {state}), two = mockLock(t, {state});
  const p1 = await one.lock.openParent(dir), p2 = await two.lock.openParent(dir);
  const hs = [];
  for (let i = 0; i < 12; i++) {
    const w = i % 2 ? two.lock : one.lock, p = i % 2 ? p2 : p1;
    hs.push(w.createRelative(p.handle, 'f' + i + '.bin').then(h => w.writeBytesAndSync(h.handle, Buffer.from('x' + i))));
  }
  for (const r of await Promise.all(hs)) assertLocked(r);
  const flags = flagsIn(state);
  for (let i = 0; i < 12; i++) assert.equal(flags[statKey(path.join(dir, 'f' + i + '.bin'))], 1, 'f' + i);
});

test('GA1 보조: 도우미의 직계 부모 폴더가 그룹 · 타인 쓰기 가능하면 거절한다(0700 · 0755는 받는다)', {skip: WIN ? 'POSIX 권한 비트가 없는 Windows' : false}, t => {
  const bin = helperCopy(t), dir = path.dirname(bin);
  for (const mode of [0o700, 0o755]) {
    fs.chmodSync(dir, mode);
    const opened = openAndVerifyHelper(bin, MOCK_SHA);
    assert.ok(opened, mode.toString(8));
    fs.closeSync(opened.fd);
  }
  for (const mode of [0o775, 0o757, 0o777, 0o1777]) {
    fs.chmodSync(dir, mode);
    assert.equal(openAndVerifyHelper(bin, MOCK_SHA), null, mode.toString(8));
  }
  fs.chmodSync(dir, 0o700);
});

test('GA14: 도우미 create는 커널이 확정한 새 파일 경로(F_GETPATH)를 finalPath로 돌려주고, 잠금 모듈은 풀어서 넘긴다', async t => {
  const create = cFn('static void op_create');
  assertBefore(create, 'openat(', 'fcntl(fd, F_GETPATH, created_path)');
  assert.match(fs.readFileSync(C_SOURCE, 'utf8'), /\{\\"ok\\":true,\\"handle\\":%d,\\"finalPath\\":\\"%s\\"\}", h->id, fb\)/);
  const dir = tmp(t), {lock} = mockLock(t);
  const p = await lock.openParent(dir);
  const a = await lock.createRelative(p.handle, 'a.mp4');
  assert.equal(a.finalPath, path.join(p.finalPath, 'a.mp4'));
});

const PROC_FD = (() => { try { fs.readlinkSync('/proc/self/fd/0'); return true; } catch { return false; } })();
test('GA14(실제 exportVideo · exportBenchmarkDraft): 부모 폴더 이름이 바뀐 채 만들어지면 성공으로 알리지 않고, 보존 안내는 실제로 만든 경로를 가리킨다', {skip: WIN ? 'Windows는 열린 폴더 이름을 바꿀 수 없다' : false}, async t => {
  for (const kind of ['video', 'draft']) {
    const box = {};
    const {lock, state} = mockLock(t, {hooks: {beforeCreate: ({nth}) => { if (nth === 1) fs.renameSync(box.rig.out, box.rig.out + '-renamed'); }}});
    const rig = box.rig = await exportRig(t, {lock, state});
    const r = kind === 'video' ? await rig.ops.exportVideo(rig.ctx, {runId: rig.runId, version: 1}) : await rig.ops.exportBenchmarkDraft(rig.ctx, {runId: rig.runId});
    assert.equal(r.code, 'EXPORT_INCOMPLETE', kind + JSON.stringify(r));
    assert.equal(r.reason, 'IDENTITY');
    const actual = path.join(rig.out + '-renamed', kind === 'video' ? 'clip.mp4' : 'draft.json');
    assert.ok(fs.existsSync(actual), PROC_FD ? '열린 부모 기준으로 만들었다' : '형제 폴더에서 같은 (dev, ino)를 찾아 만들었다');
    assert.deepEqual(r.preserved.map(x => [x.path, x.classification]), [[actual, 'confirmed_incomplete_artifact']], kind);
    if (kind === 'video') assert.equal((await rig.index()).exportedEvents.length, 0, '원장에 내보냄으로 적지 않는다');
    assert.deepEqual(flagsIn(state), {}, '아직 잠그지 않았다');
  }
});

test('GA5: 초안 저장의 모든 미완성 반환은 정리(settleDraft)가 끝난 뒤에야 초안 잠금 · 변이 등록을 푼다', async t => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'solio-shortform-render.cjs'), 'utf8');
  assert.doesNotMatch(src, /return incomplete\(/, '모든 incomplete는 await한다');
  const box = {seen: []};
  const {lock, state} = mockLock(t);
  const wrapStore = real => ({...real, removeFile: async (segs, name) => {
    if (name === S.DRAFT_JOURNAL_FILE) box.seen.push({draftLock: box.rig.ops.lockedRunsOf(box.rig.ctx).has(box.rig.runId)});
    return real.removeFile(segs, name);
  }});
  const badSha = {...lock, readSha256AndSize: async h => ({...(await lock.readSha256AndSize(h)), sha256: '0'.repeat(64)})};
  const rig = box.rig = await exportRig(t, {lock: badSha, state, wrapStore});
  const r = await rig.ops.exportBenchmarkDraft(rig.ctx, {runId: rig.runId});
  assert.equal(r.reason, 'HASH');
  assert.deepEqual(box.seen, [{draftLock: true}], '저널을 지우는 동안에도 초안 잠금을 쥐고 있었다');
  assert.equal(rig.ops.lockedRunsOf(rig.ctx).has(rig.runId), false, '끝난 뒤에는 푼다');
});

test('GA8: 저널을 쓰는 동안 통째 삭제가 시작되면 본문을 쓰지(잠그지) 않는다(영상 · 초안)', async t => {
  for (const kind of ['video', 'draft']) {
    const box = {writes: 0};
    const {lock, state} = mockLock(t);
    const counting = {...lock, writeFromFileAndSync: async (...a) => { box.writes += 1; return lock.writeFromFileAndSync(...a); },
      writeBytesAndSync: async (...a) => { box.writes += 1; return lock.writeBytesAndSync(...a); }};
    const wrapStore = real => ({...real, writeAtomic: async (segs, name, data, guard) => {
      const j = name === 'export-journal.json' || name === S.DRAFT_JOURNAL_FILE ? JSON.parse(data) : null;
      const r = await real.writeAtomic(segs, name, data, guard);
      // 잠금을 걸 쓰기 직전 기록(mp4Locked · 초안 저널)이 끝난 바로 그때 지우기가 시작된다
      if (j && !box.endWipe && (j.mp4Locked === true || j.phase === 'draft')) box.endWipe = real.bumpEpoch(HASH_A, 'store', STORE_A);
      return r;
    }});
    const rig = await exportRig(t, {lock: counting, state, wrapStore});
    try {
      const r = kind === 'video' ? await rig.ops.exportVideo(rig.ctx, {runId: rig.runId, version: 1}) : await rig.ops.exportBenchmarkDraft(rig.ctx, {runId: rig.runId});
      assert.equal(r.code, 'EXPORT_INCOMPLETE', kind + JSON.stringify(r));
      assert.equal(r.reason, 'SHORTFORM_WIPED');
      assert.equal(box.writes, 0, kind + ': 본문 쓰기 · 잠금 0회');
      assert.deepEqual(flagsIn(state), {});
    } finally { box.endWipe?.(); }
  }
});

test('GA9: 잠근 직후 ctime을 저널에 저장하지 못하면 다음 단계로 가지 않고 EXPORT_INCOMPLETE(JOURNAL)이다(영상 · 초안)', async t => {
  for (const kind of ['video', 'draft']) {
    const box = {failed: false, reads: 0};
    const {lock, state} = mockLock(t);
    const counting = {...lock, readSha256AndSize: async h => { box.reads += 1; return lock.readSha256AndSize(h); }};
    const wrapStore = real => ({...real, writeAtomic: async (segs, name, data, guard) => {
      if (!box.failed && (name === 'export-journal.json' || name === S.DRAFT_JOURNAL_FILE) && /"ctimeSec"/.test(data)) {
        box.failed = true;
        throw Object.assign(new Error('disk'), {code: 'EIO'});
      }
      return real.writeAtomic(segs, name, data, guard);
    }});
    const rig = await exportRig(t, {lock: counting, state, wrapStore});
    const r = kind === 'video' ? await rig.ops.exportVideo(rig.ctx, {runId: rig.runId, version: 1}) : await rig.ops.exportBenchmarkDraft(rig.ctx, {runId: rig.runId});
    assert.equal(box.failed, true);
    assert.deepEqual([r.code, r.reason], ['EXPORT_INCOMPLETE', 'JOURNAL'], kind);
    assert.equal(box.reads, 0, '다시 읽기(확정 단계)로 넘어가지 않는다');
    if (kind === 'video') assert.equal(fs.existsSync(rig.manifest), false, '2번째 파일을 만들지 않는다');
    assert.deepEqual(flagsIn(state), {}, '핸들을 닫아 잠금은 풀었다');
  }
});

test('GB3: *Locked 불리언이 없는 옛 staging 저널은 해제 대상이 없다(어떤 파일도 풀지 않고 안내만 남긴 뒤 저널을 치운다)', async t => {
  const dir = tmp(t), userData = path.join(dir, 'ud'); fs.mkdirSync(userData);
  const store = S.createShortformStore({userData});
  const runId = 'a'.repeat(32), segs = store.runSegs(HASH_A, STORE_A, runId);
  const dev = String(fs.statSync(dir, {bigint: true}).dev);
  const j = {phase: 'staging', bootId: 'old', attemptId: 'f'.repeat(32), version: 1, mp4Path: path.join(dir, 'a.mp4'), mp4Created: true, mp4Stat: {dev, ino: '2', ...CT},
    manifestPath: path.join(dir, 'a.json'), manifestCreated: true, manifestStat: {dev, ino: '3', ...CT}, mp4Sha256: 'c'.repeat(64), manifestSha256: 'd'.repeat(64), committedAt: null};
  await store.writeAtomic(segs, 'export-journal.json', JSON.stringify(j));
  assert.deepEqual(S.lockTargetsOf(j), [], '옛 저널은 해제 대상 0건');
  const calls = [];
  const unlock = async p => { calls.push(path.basename(p)); return {ok: true, cleared: true}; };
  assert.equal((await store.recoverJournalLocked(HASH_A, STORE_A, runId, {clearImmutable: unlock})).state, 'staging');
  assert.deepEqual(calls, [], '사용자가 직접 건 잠금일 수 있으니 한 번도 풀지 않는다');
  assert.equal(await store.readJournal(HASH_A, STORE_A, runId), null);
  assert.equal((await store.readIndex(HASH_A, STORE_A)).unfinishedExportNotices.length, 2, '미완성 안내는 남긴다');
  // 통째 삭제 수집도 같은 판정을 쓴다(host는 S.lockTargetsOf만 해제 대상으로 모은다)
  const host = fs.readFileSync(path.join(__dirname, '..', 'src', 'solio-shortform-host.cjs'), 'utf8');
  assert.match(host, /unlocks\.push\(\.\.\.S\.lockTargetsOf\(j\)/);
  const storeSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'solio-shortform-store.cjs'), 'utf8');
  assert.doesNotMatch(storeSrc, /\|\| legacy\)/, 'legacy 분기 제거');
});
test('GA11: ENOENT는 같은 볼륨(parentDev, 없으면 파일 dev)의 부모 폴더에서만 「지워짐」으로 확정하고, 같은 이름의 다른 볼륨이면 VOLUME_MISSING이다', async t => {
  const dir = tmp(t), file = path.join(dir, 'clip.mp4');
  const realDev = String(fs.statSync(dir, {bigint: true}).dev);
  const realIno = String(fs.statSync(dir, {bigint: true}).ino);
  const enoent = async () => ({ok: true, cleared: false, reason: 'ENOENT', parentDev: realDev, parentIno: realIno});
  assert.deepEqual(await S.tryUnlockFile(enoent, file, {dev: realDev, ino: '5', ...CT}), {resolved: true, reason: 'ENOENT'});
  assert.deepEqual(await S.tryUnlockFile(enoent, file, {dev: '999999', ino: '5', ...CT}), {resolved: false, code: 'VOLUME_MISSING'}, '같은 자리에 붙은 다른 드라이브');
  assert.deepEqual(await S.tryUnlockFile(enoent, file, {dev: '999999', ino: '5', parentDev: realDev, ...CT}), {resolved: true, reason: 'ENOENT'}, 'parentDev가 먼저다');
  assert.deepEqual(await S.tryUnlockFile(enoent, file, {dev: realDev, ino: '5', parentDev: '999999', ...CT}), {resolved: false, code: 'VOLUME_MISSING'});
  // GB7: 폴더가 잠시 옮겨졌다가 돌아와 지금 경로의 부모가 맞아 보여도, 도우미가 본 부모가 다르면(또는 없으면) 확정하지 않는다
  const raced = async () => ({ok: true, cleared: false, reason: 'ENOENT', parentDev: realDev, parentIno: '424242'});
  const home = {dev: realDev, ino: '5', parentDev: realDev, parentIno: realIno, ...CT};
  assert.deepEqual(await S.tryUnlockFile(raced, file, home), {resolved: false, code: 'VOLUME_MISSING'});
  assert.deepEqual(await S.tryUnlockFile(async () => ({ok: true, cleared: false, reason: 'ENOENT'}), file, home), {resolved: false, code: 'VOLUME_MISSING'});
  assert.deepEqual(await S.tryUnlockFile(enoent, file, home), {resolved: true, reason: 'ENOENT'});
  // parentDev · parentIno는 저널 · pendingUnlocks 식별값에 남는다. ctime이 없으면 해제용 식별값이 아니다(null)
  assert.deepEqual(S.lockStatOf({dev: '1', ino: '2', parentDev: '3', parentIno: '4', ...CT}), {dev: '1', ino: '2', ...CT, parentDev: '3', parentIno: '4'});
  assert.deepEqual(S.lockStatOf({dev: '1', ino: '2', parentDev: '../x', parentIno: 'y', ...CT}), {dev: '1', ino: '2', ...CT});
  assert.equal(S.lockStatOf({dev: '1', ino: '2', parentDev: '3'}), null);
  // 실제 저장: 저널 식별값에 부모 폴더 볼륨 번호를 적는다
  const {lock, state} = mockLock(t);
  const rig = await exportRig(t, {lock, state});
  const seenJ = [];
  const wrapped = {...lock, writeFromFileAndSync: async (h, f) => { seenJ.push(rig.journal()); return lock.writeFromFileAndSync(h, f); }};
  const rig2 = await exportRig(t, {lock: wrapped, state});
  rig.journal = rig2.journal;
  assert.equal((await rig2.ops.exportVideo(rig2.ctx, {runId: rig2.runId, version: 1})).ok, true);
  const outSt = fs.statSync(rig2.out, {bigint: true});
  assert.equal(seenJ[0].mp4Stat.parentDev, String(outSt.dev));
  assert.equal(seenJ[1].manifestStat.parentDev, String(outSt.dev));
  // GB2 · GC2: 부모 폴더 번호(parentIno)도 함께 적는다
  assert.equal(seenJ[0].mp4Stat.parentIno, String(outSt.ino));
  assert.equal(seenJ[1].manifestStat.parentIno, String(outSt.ino));
});

test('GA12 · B3 · GB5: 초안은 정상으로 닫힌 뒤에만 draftCommitted를 적는다. 닫기 · 해제가 실패하면 draftClosing 저널로 남아 미완성으로 안내하고, 확정된 초안 저널은 잠금만 푼다', async t => {
  const {lock, state} = mockLock(t);
  const box = {};
  const failClose = {...lock, verifyLocked: async h => { const r = await lock.verifyLocked(h); writeState(state, 'control.json', {closeFail: 'EIO', clearFail: 'EACCES'}); return r; }};
  const wrapStore = real => ({...real, writeAtomic: async (segs, name, data, guard) => { if (name === S.DRAFT_JOURNAL_FILE) (box.journals ||= []).push(JSON.parse(data)); return real.writeAtomic(segs, name, data, guard); }});
  const rig = await exportRig(t, {lock: failClose, state, wrapStore});
  const r = await rig.ops.exportBenchmarkDraft(rig.ctx, {runId: rig.runId});
  writeState(state, 'control.json', {});
  assert.deepEqual([r.code, r.reason], ['EXPORT_INCOMPLETE', 'EIO'], JSON.stringify(r));
  assert.equal(r.preserved[0].lockMayRemain, true);
  assert.equal(box.journals.some(j => j.draftCommitted === true), false, '닫기가 실패했으니 확정을 한 번도 적지 않았다');
  const dj = rig.draftJournal();
  assert.deepEqual([dj.draftCommitted, dj.draftClosing, dj.draftLocked], [false, true, true]);
  // 다음 복구: 잠금을 풀고 미완성으로 안내한다
  const unlock = (p, st) => lock.clearImmutableByIdentity(p, st);
  const rec = await rig.real.recoverDraftJournalLocked(HASH_A, STORE_A, rig.runId, {clearImmutable: unlock});
  assert.deepEqual([rec.state, rec.committed, rec.candidates.length], ['draft', undefined, 1]);
  assert.deepEqual((await rig.index()).unfinishedExportNotices.map(n => n.path), [rig.draftFile]);
  assert.deepEqual(flagsIn(state), {});
  // 정상 저장: closing(잠김) → committed(풀림) 순서로 적고 저널을 지운다
  const good = [];
  const rigOk = await exportRig(t, {lock, state, wrapStore: real => ({...real, writeAtomic: async (segs, name, data, guard) => {
    if (name === S.DRAFT_JOURNAL_FILE) { const j = JSON.parse(data); good.push([j.draftClosing === true, j.draftCommitted === true, j.draftLocked]); }
    return real.writeAtomic(segs, name, data, guard);
  }})});
  assert.equal((await rigOk.ops.exportBenchmarkDraft(rigOk.ctx, {runId: rigOk.runId})).ok, true);
  assert.deepEqual(good.slice(-2), [[true, false, true], [false, true, false]]);
  assert.equal(rigOk.draftJournal(), null);
  // 확정된(draftCommitted) 초안 저널이 잠금과 함께 남아 있으면 미완성 안내 없이 잠금만 푼다
  const lockedStat = f => {
    writeState(state, 'flags.json', {...flagsIn(state), [statKey(f)]: 1});
    const x = fs.statSync(f, {bigint: true});
    return {dev: String(x.dev), ino: String(x.ino), ctimeSec: String(x.ctimeNs / 1000000000n), ctimeNsec: String(x.ctimeNs % 1000000000n)};
  };
  await rigOk.real.writeAtomic(rigOk.real.runSegs(HASH_A, STORE_A, rigOk.runId), S.DRAFT_JOURNAL_FILE, JSON.stringify({phase: 'draft', bootId: 'old', draftPath: rigOk.draftFile, draftCreated: true,
    draftStat: lockedStat(rigOk.draftFile), draftLocked: true, draftCommitted: true}));
  const rec2 = await rigOk.real.recoverDraftJournalLocked(HASH_A, STORE_A, rigOk.runId, {clearImmutable: unlock});
  assert.deepEqual([rec2.state, rec2.committed, rec2.candidates], ['draft', true, []]);
  assert.deepEqual((await rigOk.index()).unfinishedExportNotices, []);
  assert.deepEqual(flagsIn(state), {});
  // 원장 이관(deferPendingUnlockJournal)도 완성본으로 옮기고 안내를 남기지 않는다
  const run2 = 'b'.repeat(32), segs = rig.real.runSegs(HASH_A, STORE_A, run2);
  const before = (await rig.index()).unfinishedExportNotices.length;
  await rig.real.writeAtomic(segs, S.DRAFT_JOURNAL_FILE, JSON.stringify({phase: 'draft', bootId: 'old', draftPath: rig.draftFile, draftCreated: true,
    draftStat: lockedStat(rig.draftFile), draftLocked: true, draftCommitted: true}));
  const d = await rig.real.deferPendingUnlockJournal(HASH_A, STORE_A, run2, {draft: true});
  assert.equal(d.state, 'deferred');
  const idx = await rig.index();
  assert.deepEqual(idx.pendingUnlocks.map(p => [p.path, p.committed]), [[rig.draftFile, true]]);
  assert.equal(idx.unfinishedExportNotices.length, before, '완성본 이관은 안내를 더하지 않는다');
  // D1: 이관한 기록은 4항목이 온전해 나중에 실제로 풀린다
  const drained = await rig.real.drainPendingUnlocks(HASH_A, STORE_A, {clearImmutable: unlock});
  assert.deepEqual([drained.resolved, drained.left], [1, 0]);
  assert.deepEqual(flagsIn(state), {}, '이관된 완성본 잠금이 풀렸다');
});

test('GA13: pendingUnlocks는 완성본(committed 영상 · draftCommitted 초안)과 미완성 저장을 committed로 구별해 저장한다', async t => {
  const dir = tmp(t), userData = path.join(dir, 'ud'); fs.mkdirSync(userData);
  const store = S.createShortformStore({userData});
  const mk = async (runId, j) => store.writeAtomic(store.runSegs(HASH_A, STORE_A, runId), 'export-journal.json', JSON.stringify(j));
  const base = {bootId: 'old', attemptId: 'f'.repeat(32), version: 1, mp4Created: true, manifestCreated: true, mp4Locked: true, manifestLocked: false,
    mp4Sha256: 'c'.repeat(64), manifestSha256: 'd'.repeat(64)};
  await mk('a'.repeat(32), {...base, phase: 'committed', committedAt: 1, mp4Path: path.join(dir, 'done.mp4'), mp4Stat: {dev: '1', ino: '2', ...CT}, manifestPath: path.join(dir, 'done.json'), manifestStat: {dev: '1', ino: '3', ...CT}});
  await mk('b'.repeat(32), {...base, phase: 'staging', committedAt: null, mp4Path: path.join(dir, 'half.mp4'), mp4Stat: {dev: '1', ino: '4', ...CT}, manifestPath: path.join(dir, 'half.json'), manifestStat: {dev: '1', ino: '5', ...CT}});
  await store.deferPendingUnlockJournal(HASH_A, STORE_A, 'a'.repeat(32));
  await store.deferPendingUnlockJournal(HASH_A, STORE_A, 'b'.repeat(32));
  const idx = await store.readIndex(HASH_A, STORE_A);
  assert.deepEqual(idx.pendingUnlocks.map(p => [path.basename(p.path), p.committed]).sort(), [['done.mp4', true], ['half.mp4', false]]);
  // 다시 읽어도(정리 · 병합) committed가 남는다
  const again = await store.readIndex(HASH_A, STORE_A);
  assert.deepEqual(again.pendingUnlocks.map(p => p.committed).sort(), [false, true]);
  // D1: 두 기록 모두 4항목이 온전해 나중에 해제를 실제로 시도하고 원장에서 빠진다
  const asked = [];
  const drained = await store.drainPendingUnlocks(HASH_A, STORE_A, {clearImmutable: async (p, st) => { asked.push([path.basename(p), st.ino, st.ctimeSec, st.ctimeNsec]); return {ok: true, cleared: true}; }});
  assert.deepEqual([drained.resolved, drained.left], [2, 0]);
  assert.deepEqual(asked.sort(), [['done.mp4', '2', CT.ctimeSec, CT.ctimeNsec], ['half.mp4', '4', CT.ctimeSec, CT.ctimeNsec]]);
  assert.equal((await store.readIndex(HASH_A, STORE_A)).pendingUnlocks, undefined);
});

test('GA15 · GB5 · B1: 닫기 해제가 실패한 저장은 확정하지 않고, 그 자리에서 다시 풀린 파일만 저널에서 *Locked: false로 내린다(남은 파일은 true로 지킨다)', async t => {
  const {lock, state} = mockLock(t);
  // 닫기는 둘 다 실패하고, 즉시 재해제는 영상만 성공 · 표시 기록은 실패한다
  const flaky = {...lock, verifyLocked: async h => { const r = await lock.verifyLocked(h); writeState(state, 'control.json', {closeFail: 'EIO'}); return r; },
    clearImmutableByIdentity: async (p, st) => (p.endsWith('.json') ? {ok: false, code: 'EACCES'} : lock.clearImmutableByIdentity(p, st))};
  const rig = await exportRig(t, {lock: flaky, state});
  const r = await rig.ops.exportVideo(rig.ctx, {runId: rig.runId, version: 1});
  writeState(state, 'control.json', {});
  assert.deepEqual([r.code, r.reason], ['EXPORT_INCOMPLETE', 'EIO'], JSON.stringify(r));
  assert.deepEqual(r.preserved.map(p => [path.basename(p.path), p.lockMayRemain === true]), [['clip.mp4', false], ['clip.shortform-manifest.json', true]]);
  const j = rig.journal();
  assert.deepEqual([j.phase, j.mp4Locked, j.manifestLocked], ['closing', false, true]);
  assert.deepEqual(Object.keys(flagsIn(state)), [statKey(rig.manifest)]);
  assert.deepEqual((await rig.index()).exportedEvents, []);
  // 멱등 재생 키에는 옛 답의 unlockPending도 그대로 들어 있다
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'solio-shortform-host.cjs'), 'utf8');
  assert.match(src, /const REPLAY_KEYS = \[[^\]]*'unlockPending'[^\]]*\]/);
});

test('GA16: 못 푼 잠금 기록을 원장으로 옮기지 못하면(저장 오류) 재시도할 수 있는 STORAGE로 답한다(영상 · 초안)', async t => {
  for (const kind of ['video', 'draft']) {
    const {lock, state} = mockLock(t);
    const wrapStore = real => ({...real,
      recoverJournalLocked: async (...a) => (kind === 'video' ? {state: 'unlock_pending'} : real.recoverJournalLocked(...a)),
      recoverDraftJournalLocked: async (...a) => (kind === 'draft' ? {state: 'unlock_pending'} : real.recoverDraftJournalLocked(...a)),
      deferPendingUnlockJournal: async () => { throw Object.assign(new Error('disk'), {code: 'EIO'}); }});
    const rig = await exportRig(t, {lock, state, wrapStore});
    const r = kind === 'video' ? await rig.ops.exportVideo(rig.ctx, {runId: rig.runId, version: 1}) : await rig.ops.exportBenchmarkDraft(rig.ctx, {runId: rig.runId});
    assert.deepEqual(r, {ok: false, code: 'STORAGE', reason: 'UNLOCK_PENDING'}, kind);
  }
});

test('GA2 · GC4: 용량 정리가 다른 가게를 거둘 때 실제 render ops.liveJournal로 그 가게에서 진행 중인 영상(잠긴 두 파일) · 초안 저장의 저널을 복구(잠금 해제 · 삭제)하지 않는다', async t => {
  const {lock, state} = mockLock(t);
  const STORE_B = S.storeIdOf('dept-bistro-2');
  const root = tmp(t, 'sf-maclock-gc4-'), userData = path.join(root, 'ud'), out = path.join(root, 'out');
  fs.mkdirSync(userData); fs.mkdirSync(out);
  let videoAt, draftAt, videoGo, draftGo;
  const videoPaused = new Promise(r => { videoAt = r; }), draftPaused = new Promise(r => { draftAt = r; });
  const videoRelease = new Promise(r => { videoGo = r; }), draftRelease = new Promise(r => { draftGo = r; });
  const rigB = await exportOps({userData, hash: HASH_A, storeId: STORE_B, winlock: lock,
    hooks: {beforeCommit: async () => { videoAt(); await videoRelease; }, afterDraftCreate: async () => { draftAt(); await draftRelease; }},
    dialog: {save: async ({kind}) => path.join(out, kind === 'draft' ? 'draft.json' : 'clip.mp4')}});
  assert.equal((await rigB.ops.render(rigB.ctx, {runId: rigB.runId})).ok, true);
  // 가게 B에서 영상 저장(두 파일을 잠근 채 확정 직전)과 초안 저장(잠금 저널을 적은 직후)이 진행 중이다
  // GD5: 멈춤 지점에 닿기 전에 저장이 먼저 끝나면(오류 결과 · 던짐) 기다리며 굳지 않고 그 결과를 그대로 보고한다
  const reach = (paused, job, what) => Promise.race([paused, job.then(r => { throw new Error(what + '이(가) 멈춤 지점 전에 끝났다: ' + JSON.stringify(r)); })]);
  t.after(() => { videoGo(); draftGo(); });
  const v = rigB.ops.exportVideo(rigB.ctx, {runId: rigB.runId, version: 1});
  await reach(videoPaused, v, '영상 저장');
  const d = rigB.ops.exportBenchmarkDraft(rigB.ctx, {runId: rigB.runId});
  await reach(draftPaused, d, '초안 저장');
  assert.equal(rigB.journal().mp4Locked, true);
  assert.equal(rigB.journal().manifestLocked, true);
  assert.equal(rigB.draftJournal().draftLocked, true);
  assert.equal(Object.keys(flagsIn(state)).length, 2, '영상 두 파일이 잠겼다');
  // 가게 A의 용량 정리(별도 저장소 판, 회원 전체 한도 1바이트)가 가게 B를 거둔다. 판별은 실제 render ops.liveJournal이다
  const unlocks = [];
  const trim = S.createShortformStore({userData, limits: {memberBytes: 1}, clearImmutable: async (p, st) => { unlocks.push(path.basename(p)); return lock.clearImmutableByIdentity(p, st); }});
  await trim.writeIndex(HASH_A, STORE_A, trim.emptyIndex());
  const ctxA = {hash: HASH_A, storeId: STORE_A};
  assert.equal(rigB.ops.liveJournal(ctxA)(rigB.runId, rigB.journal(), STORE_B), true, '영상 저장 잠금(exportLocks)');
  assert.equal(rigB.ops.liveJournal(ctxA)(rigB.runId, rigB.draftJournal(), STORE_B), true, '초안 저장 잠금(draftLocks)');
  // GD6: 정리가 실제로 가게 B를 방문해 그 저널마다 살아 있는지 물었는지 기록한다(통째로 건너뛰면 실패)
  const asked = [];
  const live = rigB.ops.liveJournal(ctxA);
  await trim.enforceLimits(HASH_A, STORE_A, {canAccessStore: () => true, liveJournal: (runId, j, sid) => { const r = live(runId, j, sid); asked.push([sid, runId, j.phase, r]); return r; }, lockedRunsOf: () => new Set()});
  assert.ok(asked.some(x => x[0] === STORE_B && x[1] === rigB.runId && x[2] === 'staging' && x[3] === true), '영상 저널을 만났다: ' + JSON.stringify(asked));
  assert.ok(asked.some(x => x[0] === STORE_B && x[1] === rigB.runId && x[2] === 'draft' && x[3] === true), '초안 저널을 만났다');
  assert.deepEqual(unlocks, [], '진행 중 저장의 잠금을 풀지 않았다');
  assert.equal(rigB.journal()?.mp4Locked, true, '영상 저널 보존');
  assert.equal(rigB.draftJournal()?.draftLocked, true, '초안 저널 보존');
  assert.equal(Object.keys(flagsIn(state)).length, 2, '잠금 그대로');
  // 진행 중이던 두 저장은 그대로 끝난다
  videoGo(); draftGo();
  const [rv, rd] = await Promise.all([v, d]);
  assert.equal(rv.ok, true, JSON.stringify(rv));
  assert.equal(rd.ok, true, JSON.stringify(rd));
  assert.deepEqual(flagsIn(state), {});
});


test('GA6: 저널 복구 · pendingUnlocks 해제는 파일 하나를 풀기 직전마다 guard로 로그인 · 지움 세대를 다시 본다', async t => {
  const dir = tmp(t), userData = path.join(dir, 'ud'); fs.mkdirSync(userData);
  const store = S.createShortformStore({userData});
  const runId = 'd'.repeat(32), segs = store.runSegs(HASH_A, STORE_A, runId);
  const j = {phase: 'staging', bootId: 'old', attemptId: 'f'.repeat(32), version: 1, mp4Path: path.join(dir, 'a.mp4'), mp4Created: true, mp4Stat: {dev: '1', ino: '2', ...CT}, mp4Locked: true,
    manifestPath: path.join(dir, 'a.json'), manifestCreated: true, manifestStat: {dev: '1', ino: '3', ...CT}, manifestLocked: true, mp4Sha256: 'c'.repeat(64), manifestSha256: 'd'.repeat(64), committedAt: null};
  const calls = [];
  const unlock = async p => { calls.push(path.basename(p)); return {ok: true, cleared: true}; };
  const loggedOutAfterFirst = () => { if (calls.length >= 1) throw Object.assign(new Error('AUTH_CHANGED'), {code: 'AUTH_CHANGED'}); };
  for (const [name, recover] of [['export-journal.json', 'recoverJournalLocked'], [S.DRAFT_JOURNAL_FILE, 'recoverDraftJournalLocked']]) {
    calls.length = 0;
    const body = name === 'export-journal.json' ? j : {phase: 'draft', bootId: 'old', draftPath: path.join(dir, 'a.mp4'), draftCreated: true, draftStat: {dev: '1', ino: '2', ...CT}, draftLocked: true};
    await store.writeAtomic(segs, name, JSON.stringify(body));
    if (name !== 'export-journal.json') {
      // 초안은 대상이 하나다: 첫 풀기 직전에 이미 로그아웃이면 0회
      await assert.rejects(store[recover](HASH_A, STORE_A, runId, {clearImmutable: unlock, guard: () => { throw Object.assign(new Error('x'), {code: 'AUTH_CHANGED'}); }}), e => e.code === 'AUTH_CHANGED');
      assert.deepEqual(calls, []);
    } else {
      await assert.rejects(store[recover](HASH_A, STORE_A, runId, {clearImmutable: unlock, guard: loggedOutAfterFirst}), e => e.code === 'AUTH_CHANGED');
      assert.deepEqual(calls, ['a.mp4'], '두 번째 파일은 풀지 않았다');
      assert.equal((await store.readJournal(HASH_A, STORE_A, runId)).manifestLocked, true);
    }
  }
  // GC5: drainPendingUnlocks도 실제로 돌려 본다. 두 기록 가운데 첫 해제 직후 로그아웃(guard가 AUTH_CHANGED)이면
  // 두 번째 파일은 한 번도 풀지 않고, 원장의 두 기록은 그대로 남는다
  const pending = [{path: path.join(dir, 'p1.mp4'), stat: {dev: '1', ino: '21', ...CT}, since: 1, committed: true},
    {path: path.join(dir, 'p2.mp4'), stat: {dev: '1', ino: '22', ...CT}, since: 1, committed: false}];
  const idx = await store.readIndex(HASH_A, STORE_A);
  idx.pendingUnlocks = pending;
  await store.writeIndex(HASH_A, STORE_A, idx);
  calls.length = 0;
  await assert.rejects(store.drainPendingUnlocks(HASH_A, STORE_A, {clearImmutable: unlock, guard: loggedOutAfterFirst}), e => e.code === 'AUTH_CHANGED');
  assert.deepEqual(calls, ['p1.mp4'], '두 번째 파일은 해제 0회');
  assert.deepEqual((await store.readIndex(HASH_A, STORE_A)).pendingUnlocks.map(p => [path.basename(p.path), p.stat.ino]), [['p1.mp4', '21'], ['p2.mp4', '22']], '원장 기록 보존');
  // 로그인이 그대로면 둘 다 풀고 기록을 비운다
  calls.length = 0;
  const done = await store.drainPendingUnlocks(HASH_A, STORE_A, {clearImmutable: unlock, guard: () => {}});
  assert.deepEqual([done.resolved, done.left, calls], [2, 0, ['p1.mp4', 'p2.mp4']]);
  assert.equal((await store.readIndex(HASH_A, STORE_A)).pendingUnlocks, undefined);
});

/* ════════════ 2단계 3회차 교차 검수(GA3 · GA5 · GA6 · GA7 · GA8 · GA10 · GA11 · A1 · GB1 · GB2 · GB4 · GC2) 회귀 ════════════ */
const {unsafeAncestor, unsafeDirectory, ancestorChain} = require('../src/solio-shortform-maclock.cjs');
/* 잠금 함수 일부만 바꿔 끼운 사본(나머지는 실제 목 워커 잠금 그대로) */
const wrapLock = (lock, over) => Object.assign(Object.create(null), lock, over);

test('GA5: 도우미의 조상 폴더를 뿌리까지 올라가며 sticky 없는 타인 쓰기(0777) 폴더가 하나라도 있으면 직계 부모가 0755여도 거절한다', {skip: WIN ? 'POSIX 권한 비트가 없는 Windows' : false}, t => {
  const base = tmp(t, 'sf-maclock-anc-');
  const open = path.join(base, 'open'), bin = path.join(open, 'deep', 'bin');
  fs.mkdirSync(bin, {recursive: true});
  const helper = path.join(bin, 'shortform-maclock');
  fs.copyFileSync(MOCK, helper);
  fs.chmodSync(helper, 0o644);
  for (const d of [base, open, path.join(open, 'deep'), bin]) fs.chmodSync(d, 0o755);
  const ok = openAndVerifyHelper(helper, MOCK_SHA);
  assert.ok(ok, '모두 0755면 받는다');
  fs.closeSync(ok.fd);
  t.after(() => { try { fs.chmodSync(open, 0o755); } catch { /* 무시 */ } });
  fs.chmodSync(open, 0o777);
  assert.equal(openAndVerifyHelper(helper, MOCK_SHA), null, '조상 0777(sticky 없음)은 거절');
  assert.equal(unsafeAncestor(helper), true);
  assert.equal(verifyHelperBinary(helper, MOCK_SHA), false);
  // sticky 예외는 root 소유 공용 폴더(/tmp 같은 1777)뿐이다. 이 시험을 root로 돌리면 내 폴더가 곧 root 폴더다
  const asRoot = process.getuid() === 0;
  fs.chmodSync(open, 0o1777);
  const sticky = openAndVerifyHelper(helper, MOCK_SHA);
  if (sticky) fs.closeSync(sticky.fd);
  assert.equal(sticky !== null, asRoot, '내 소유(비-root) 1777 조상은 sticky여도 거절');
  // GD2: 중간 조상 폴더의 그룹 쓰기(0775, sticky 없음)는 직계 부모가 0755여도 거절한다(같은 그룹의 다른 사용자가 하위 이름을 바꿀 수 있다)
  fs.chmodSync(open, 0o775);
  assert.equal(openAndVerifyHelper(helper, MOCK_SHA), null, '중간 조상 0775는 거절');
  fs.chmodSync(open, 0o755);
  // 직계 부모는 여전히 그룹 · 타인 쓰기를 모두 막는다
  fs.chmodSync(bin, 0o775);
  assert.equal(openAndVerifyHelper(helper, MOCK_SHA), null, '직계 부모 0775');
  fs.chmodSync(bin, 0o755);
  // Windows 규칙(platform: win32)은 권한 비트를 보지 않고 링크만 본다
  fs.chmodSync(open, 0o777);
  assert.equal(unsafeAncestor(helper, {platform: 'win32', lstat: p => fs.lstatSync(p.replace(/\\/g, '/'))}), false);
  fs.chmodSync(open, 0o755);
});

test('GA11: 워커가 이미 죽어 자리가 비었어도 dispose는 잠겼을 수 있는 핸들이 남아 있으면 LOCK_STATE_UNKNOWN이다', async t => {
  const dir = tmp(t), {lock, kids} = mockLock(t);
  const parent = await lock.openParent(dir);
  const c = await lock.createRelative(parent.handle, 'u.mp4');
  assertLocked(await lock.writeBytesAndSync(c.handle, Buffer.from('u')));
  kids[0].kill('SIGKILL');
  await exitOf(kids[0]);
  await sleep(20);
  assert.equal(lock.uncertainCount(), 1);
  assert.deepEqual(await lock.dispose(), {ok: false, code: 'LOCK_STATE_UNKNOWN'}, '거짓 성공으로 덮지 않는다');
  assert.deepEqual(await lock.close(c.handle), {ok: false, code: 'LOCK_STATE_UNKNOWN'});
  assert.deepEqual(await lock.dispose(), {ok: true}, '알린 뒤에는 더 남은 것이 없다');
});

test('A3 · GA10: 앞선 세대에서 풀렸는지 모르는 핸들이 남았으면, 새 워커의 closeAll이 성공해도 dispose는 LOCK_STATE_UNKNOWN이다', async t => {
  const dir = tmp(t), {lock, kids} = mockLock(t);
  const parent = await lock.openParent(dir);
  const c = await lock.createRelative(parent.handle, 'u.mp4');
  assertLocked(await lock.writeBytesAndSync(c.handle, Buffer.from('u')));
  kids[0].kill('SIGKILL');
  await exitOf(kids[0]);
  await sleep(20);
  assert.equal(lock.uncertainCount(), 1);
  // 2세대 워커가 뜬 뒤 dispose
  assert.deepEqual(await lock.probe(), {ok: true});
  assert.equal(lock.workerGeneration(), 2);
  assert.equal(kids.length, 2);
  assert.deepEqual(await lock.dispose(), {ok: false, code: 'LOCK_STATE_UNKNOWN'}, '빈 새 워커의 성공으로 덮지 않는다');
  assert.ok(kids[1].exitCode !== null || kids[1].signalCode !== null, '새 워커는 끝냈다');
});

test('Fable 1: dispose를 부른 뒤(부르는 중 포함)의 요청은 새 워커를 띄우지 않는다', async t => {
  const dir = tmp(t), {lock, kids} = mockLock(t);
  assert.deepEqual(await lock.probe(), {ok: true});
  const parent = await lock.openParent(dir);
  const closing = lock.dispose();
  const during = await lock.openParent(dir);
  assert.deepEqual([during.ok, during.code], [false, 'EXPORT_LOCK_UNSUPPORTED']);
  assert.deepEqual(await closing, {ok: true});
  assert.deepEqual(await lock.probe(), UNSUPPORTED);
  assert.equal((await lock.clearImmutableByIdentity(path.join(dir, 'a.mp4'), {dev: '1', ino: '2', ...CT})).code, 'EXPORT_LOCK_UNSUPPORTED');
  assert.deepEqual(await lock.close(parent.handle), {ok: true});
  assert.equal(kids.length, 1, '워커를 다시 띄우지 않았다');
  // 띄우는 도중(beforeSpawn 대기)에 dispose가 들어와도 띄우지 않는다
  let go;
  const held = new Promise(r => { go = r; });
  const late = mockLock(t, {hooks: {beforeSpawn: () => held}});
  const p = late.lock.probe();
  await sleep(10);
  assert.deepEqual(await late.lock.dispose(), {ok: true});
  go();
  assert.deepEqual(await p, UNSUPPORTED);
  assert.equal(late.kids.length, 0);
});

test('Fable 3: 쓰기 답이 ok여도 잠근 직후 ctime(초 · 나노초)이 빠졌으면 EIO로 실패시키고, 핸들은 그대로 넘겨 닫으면 잠금이 풀린다', async t => {
  const dir = tmp(t), state = tmp(t, 'sf-maclock-state-');
  // ctime 칸 하나를 빼고 답하는 도우미
  for (const drop of ['ctimeSec', 'ctimeNsec']) {
    const bin = helperCopy(t);
    const body = fs.readFileSync(MOCK, 'utf8').replace('return {ok: true, ...ctimeOf(st)};', '{ const c = ctimeOf(st); delete c.' + drop + '; return {ok: true, ...c}; }');
    assert.notEqual(sha(body), MOCK_SHA, '바꿔치기가 실제로 적용됐다');
    fs.writeFileSync(bin, body);
    const {lock} = mockLock(t, {state, binaryPath: bin, expectedSha256: sha(body)});
    const p = await lock.openParent(dir);
    const a = await lock.createRelative(p.handle, drop + '.bin');
    const w = await lock.writeBytesAndSync(a.handle, Buffer.from('a'));
    assert.deepEqual([w.ok, w.code, w.handle], [false, 'EIO', a.handle], JSON.stringify(w));
    assert.equal(Object.keys(flagsIn(state)).length, 1, '도우미는 이미 잠갔다');
    assert.deepEqual(await lock.close(a.handle), {ok: true});
    assert.deepEqual(flagsIn(state), {}, '닫아서 풀었다');
  }
});

test('A1 · GA5 · GA11: 조상 폴더 검사는 소유자까지 본다(제3자 소유는 0755 · 1777 모두 거절, 내 소유는 그룹 · 타인 쓰기 거절, root는 sticky만 예외)', () => {
  const ME = 501, OTHER = 502;
  const dirSt = (uid, mode) => ({uid, mode: 0o040000 | mode, isDirectory: () => true, isSymbolicLink: () => false});
  const table = [[0, 0o755, false], [0, 0o1777, false], [0, 0o775, true], [0, 0o777, true], [ME, 0o755, false], [ME, 0o700, false], [ME, 0o775, true], [ME, 0o777, true], [ME, 0o1777, true],
    [OTHER, 0o755, true], [OTHER, 0o700, true], [OTHER, 0o1777, true]];
  for (const [uid, mode, unsafe] of table) assert.equal(unsafeDirectory(dirSt(uid, mode), ME), unsafe, uid + ' ' + mode.toString(8));
  // 경로 전체: 중간 조상 하나만 남의 폴더여도 거절한다
  const tree = over => {
    const seen = [];
    const at = {'/': [0, 0o755], '/Users': [0, 0o755], '/Users/Shared': [0, 0o1777], '/Users/Shared/app': [ME, 0o755], '/Users/Shared/app/bin': [ME, 0o755], ...over};
    const lstat = d => { seen.push(d); if (!at[d]) throw Object.assign(new Error('missing'), {code: 'ENOENT'}); return dirSt(...at[d]); };
    return {seen, unsafe: f => unsafeAncestor(f, {platform: 'darwin', myUid: ME, rootLink: () => true, lstat})};
  };
  const helper = '/Users/Shared/app/bin/shortform-maclock';
  assert.equal(tree({}).unsafe(helper), false);
  for (const bad of [[OTHER, 0o755], [OTHER, 0o1777], [ME, 0o775]]) assert.equal(tree({'/Users/Shared/app': bad}).unsafe(helper), true, '중간 조상 ' + bad[0] + ' ' + bad[1].toString(8));
  assert.equal(tree({'/Users/Shared/app/bin': [OTHER, 0o755]}).unsafe(helper), true, '직계 부모');
  // 시스템 뿌리 링크(/tmp → /private/tmp)는 실경로의 조상(/private 포함)까지 모두 본다
  const viaTmp = tree({'/private': [0, 0o755], '/private/tmp': [0, 0o1777], '/private/tmp/x': [ME, 0o755]});
  assert.equal(viaTmp.unsafe('/tmp/x/shortform-maclock'), false);
  assert.deepEqual(viaTmp.seen, ['/', '/private', '/private/tmp', '/private/tmp/x']);
  assert.equal(tree({'/private': [OTHER, 0o755], '/private/tmp': [0, 0o1777], '/private/tmp/x': [ME, 0o755]}).unsafe('/tmp/x/shortform-maclock'), true, '/private 소유자도 본다');
  // GA11: POSIX에서 역슬래시는 폴더 이름의 글자다. Windows에서만 구분자다
  assert.deepEqual(ancestorChain('/Volumes/My\\Disk/App/helper', {platform: 'darwin'}), ['/', '/Volumes', '/Volumes/My\\Disk', '/Volumes/My\\Disk/App']);
  assert.deepEqual(ancestorChain('C:\\App/bin\\helper.exe', {platform: 'win32'}), ['C:\\', 'C:\\App', 'C:\\App\\bin']);
});

test('macOS /Applications 예외: root:admin 0775인 /Applications 한 자리만 조상으로 허용하고, 다른 0775 · 타인 쓰기 · setgid · 비-root · staff · Linux · 하위 폴더는 거절한다', () => {
  const ME = 501;
  const st = (uid, gid, mode) => ({uid, gid, mode, isDirectory: () => true, isSymbolicLink: () => false});
  const mac = {dir: '/Applications', platform: 'darwin'};
  assert.equal(unsafeDirectory(st(0, 80, 0o40775), ME, mac), false, 'root:admin 0775');
  assert.equal(unsafeDirectory(st(0, 80, 0o40777), ME, mac), true, '타인 쓰기 0777');
  assert.equal(unsafeDirectory(st(0, 20, 0o40775), ME, mac), true, 'gid 20(staff)');
  assert.equal(unsafeDirectory(st(ME, 80, 0o40775), ME, mac), true, 'uid 501(비-root)');
  assert.equal(unsafeDirectory(st(0, 80, 0o42775), ME, mac), true, 'setgid 2775');
  assert.equal(unsafeDirectory(st(0, 80, 0o44775), ME, mac), true, 'setuid 4775');
  assert.equal(unsafeDirectory(st(0, 80, 0o40775), ME, {dir: '/Applications', platform: 'linux'}), true, 'Linux /Applications');
  assert.equal(unsafeDirectory(st(0, 80, 0o40775), ME, {dir: '/Applications/sub', platform: 'darwin'}), true, '/Applications/sub');
  assert.equal(unsafeDirectory(st(0, 80, 0o40775), ME, {dir: '/tmp/sub', platform: 'darwin'}), true, '/tmp/sub');
  assert.equal(unsafeDirectory(st(0, 80, 0o40775), ME), true, 'dir 없이 부르면 예외 없음');
  // 경로 전체: 정상 설치본(/Applications만 0775, 나머지 0755)은 통과하고, 하위 폴더가 0775면 거절한다
  const at = {'/': [0, 0, 0o40755], '/Applications': [0, 80, 0o40775], '/Applications/SYNKPlatformPreview.app': [0, 80, 0o40755],
    '/Applications/SYNKPlatformPreview.app/Contents': [0, 80, 0o40755], '/Applications/SYNKPlatformPreview.app/Contents/Resources': [0, 80, 0o40755],
    '/Applications/SYNKPlatformPreview.app/Contents/Resources/shortform-maclock': [0, 80, 0o40755]};
  const helper = '/Applications/SYNKPlatformPreview.app/Contents/Resources/shortform-maclock/shortform-maclock';
  const run = (over, platform = 'darwin') => unsafeAncestor(helper, {platform, myUid: ME, rootLink: () => true, lstat: d => { const v = {...at, ...over}[d]; if (!v) throw new Error('missing'); return st(...v); }});
  assert.equal(run({}), false, '정상 설치본');
  assert.equal(run({}, 'linux'), true, 'Linux에서는 예외 없음');
  assert.equal(run({'/Applications': [0, 80, 0o40777]}), true, '/Applications 0777');
  assert.equal(run({'/Applications': [0, 20, 0o40775]}), true, '/Applications staff');
  assert.equal(run({'/Applications/SYNKPlatformPreview.app': [0, 80, 0o40775]}), true, '하위 폴더 0775');
  assert.equal(run({'/Applications/SYNKPlatformPreview.app/Contents/Resources/shortform-maclock': [0, 80, 0o40775]}), true, '직계 부모 0775');
});

test('Fable insideOf: 같은 한글 폴더는 NFD(macOS F_GETPATH) · NFC 표기가 달라도 같은 자리로 본다', () => {
  const base = path.resolve(realTmp(), '우리카페');
  const child = path.join(base, '내보내기', '영상.mp4');
  assert.notEqual(base.normalize('NFD'), base.normalize('NFC'));
  for (const a of ['NFC', 'NFD']) for (const b of ['NFC', 'NFD']) {
    assert.equal(S.insideOf(base.normalize(a), child.normalize(b)), true, a + ' ' + b);
    assert.equal(S.insideOf(base.normalize(a), base.normalize(b)), true);
    assert.equal(S.insideOf(base.normalize(a), path.resolve(realTmp(), '우리카페2', 'x').normalize(b)), false);
  }
});

test('A1: HFS+ 외장 볼륨이 F_GETPATH로 한글 이름을 NFD로 돌려줘도 같은 경로로 보고(이동 오판 없음), 실제로 옮겨진 폴더는 이동으로 잡는다', async t => {
  const nfd = s => s.normalize('NFD');
  for (const kind of ['same', 'moved']) {
    const {lock, state} = mockLock(t);
    const wrapped = wrapLock(lock, {createRelative: async (h, leaf) => {
      const r = await lock.createRelative(h, leaf);
      if (!r.ok || !r.finalPath) return r;
      const fp = kind === 'same' ? r.finalPath : path.join(path.dirname(path.dirname(r.finalPath)), '다른폴더', path.basename(r.finalPath));
      return {...r, finalPath: nfd(fp)};
    }});
    const rig = await exportRig(t, {lock: wrapped, state});
    const korean = path.join(rig.root, '우리카페 내보내기');
    fs.mkdirSync(korean);
    rig.saveDir.dir = korean;
    rig.saveDir.video = '우리카페.mp4';
    assert.notEqual(nfd(path.join(korean, '우리카페.mp4')), path.join(korean, '우리카페.mp4'), 'NFD는 다른 문자열이다');
    const v = await rig.ops.exportVideo(rig.ctx, {runId: rig.runId, version: 1});
    const d = await rig.ops.exportBenchmarkDraft(rig.ctx, {runId: rig.runId});
    if (kind === 'same') {
      assert.equal(v.ok, true, JSON.stringify(v));
      assert.equal(d.ok, true, JSON.stringify(d));
      // GD8: HFS+ 임시 볼륨은 열거 이름도 NFD로 돌려주므로 NFC로 맞춰 비교한다
      assert.deepEqual(fs.readdirSync(korean).map(n => n.normalize('NFC')).sort(), ['draft.json', '우리카페.mp4', '우리카페.shortform-manifest.json']);
    } else {
      assert.deepEqual([v.code, v.reason], ['EXPORT_INCOMPLETE', 'IDENTITY'], JSON.stringify(v));
      assert.deepEqual([d.code, d.reason], ['EXPORT_INCOMPLETE', 'IDENTITY'], JSON.stringify(d));
    }
    assert.deepEqual(flagsIn(state), {});
  }
});

test('GA7: 두 번째 파일을 만들 때 부모 폴더가 옮겨진 것을 알면 매니페스트뿐 아니라 먼저 만든 MP4 경로도 실제 폴더로 고쳐 적는다', {skip: WIN ? 'Windows는 열린 폴더 이름을 바꿀 수 없다' : false}, async t => {
  const box = {};
  const writes = [];
  const wrapStore = real => ({...real, writeAtomic: async (segs, name, data, guard) => {
    if (name === 'export-journal.json') writes.push(JSON.parse(data));
    return real.writeAtomic(segs, name, data, guard);
  }});
  const {lock, state} = mockLock(t, {hooks: {beforeCreate: ({nth}) => { if (nth === 2) fs.renameSync(box.rig.out, box.rig.out + '-renamed'); }}});
  const rig = box.rig = await exportRig(t, {lock, state, wrapStore});
  const r = await rig.ops.exportVideo(rig.ctx, {runId: rig.runId, version: 1});
  assert.deepEqual([r.code, r.reason], ['EXPORT_INCOMPLETE', 'IDENTITY'], JSON.stringify(r));
  const moved = rig.out + '-renamed';
  const last = writes.filter(j => j.manifestCreated === true).at(-1);
  assert.equal(last.manifestPath, path.join(moved, 'clip.shortform-manifest.json'));
  assert.equal(last.mp4Path, path.join(moved, 'clip.mp4'), 'MP4도 실제 폴더 경로로');
  assert.deepEqual(r.preserved.map(x => x.path).sort(), [path.join(moved, 'clip.mp4'), path.join(moved, 'clip.shortform-manifest.json')].sort(), '보존 안내 둘 다 옮겨진 폴더');
  for (const f of r.preserved) assert.ok(fs.existsSync(f.path), f.path);
  assert.deepEqual(flagsIn(state), {}, 'MP4 잠금도 풀었다');
});

test('GA3 · GD1 · GB3: 저장 도중 부서 권한이 회수되거나 로그아웃하면 영상 · 초안 모두 저장을 멈추고 확정하지 않으며, 닫기로 못 푼 잠금도 경로로 다시 풀지 않고 저널을 남긴다', async t => {
  for (const [kind, why] of [['video', 'revoke'], ['video', 'logout'], ['draft', 'revoke']]) {
    const {lock, state} = mockLock(t);
    const clears = [], writes = [];
    const wrapped = wrapLock(lock, {clearImmutableByIdentity: async (p, st) => { clears.push(path.basename(p)); return lock.clearImmutableByIdentity(p, st); },
      writeBytesAndSync: async (...a) => { writes.push('draft'); return lock.writeBytesAndSync(...a); }});
    let revoked = false;
    const flip = () => { revoked = true; writeState(state, 'control.json', {closeFail: 'EIO'}); };
    const rig = await exportRig(t, {lock: wrapped, state, hooks: kind === 'video' ? {beforeCommit: flip} : {afterDraftCreate: flip}});
    const alive = rig.ctx.alive;
    rig.ctx.alive = () => (why === 'logout' && revoked ? false : alive());
    rig.ctx.loggedIn = () => !(why === 'logout' && revoked);
    rig.ctx.recheckStore = async () => !(why === 'revoke' && revoked);
    const r = kind === 'video' ? await rig.ops.exportVideo(rig.ctx, {runId: rig.runId, version: 1}) : await rig.ops.exportBenchmarkDraft(rig.ctx, {runId: rig.runId});
    writeState(state, 'control.json', {});
    assert.deepEqual(r, {ok: false, code: why === 'logout' ? 'AUTH_CHANGED' : 'NOT_ALLOWED'}, kind + ' ' + why + JSON.stringify(r));
    assert.deepEqual(clears, [], kind + ' ' + why + ': 경로 해제 0회');
    assert.deepEqual((await rig.index()).exportedEvents, [], '내보냄으로 확정하지 않았다');
    if (kind === 'video') {
      const j = rig.journal();
      assert.ok(j && j.phase === 'staging' && j.committedAt === null && j.mp4Locked === true && j.manifestLocked === true, JSON.stringify(j));
      assert.equal(Object.keys(flagsIn(state)).length, 2, '두 파일 잠금 그대로');
      // 권한이 있는 복구는 이어서 푼다
      assert.equal((await rig.real.recoverJournalLocked(HASH_A, STORE_A, rig.runId, {clearImmutable: (p, st) => lock.clearImmutableByIdentity(p, st)})).state, 'staging');
    } else {
      // 본문을 쓰기 전에 회수됐으니 쓰지도 잠그지도 확정하지도 않는다
      assert.deepEqual(writes, []);
      assert.equal(fs.readFileSync(rig.draftFile).length, 0);
      assert.notEqual(rig.draftJournal()?.draftCommitted, true);
    }
    assert.deepEqual(flagsIn(state), {}, kind + ' ' + why);
  }
});

test('GB3: 고객 폴더에 쓰기 직전마다 실시간 부서 권한을 본다(스테이지 뒤 · MP4 본문 앞 · 표시 기록 앞 · 초안 생성 앞 회수)', async t => {
  for (const at of ['stage', 'mp4', 'manifest', 'draft']) {
    const {lock, state} = mockLock(t);
    const box = {revoked: false, writes: []};
    const wrapped = wrapLock(lock, {writeFromFileAndSync: async (h, f) => { box.writes.push(path.basename(f)); return lock.writeFromFileAndSync(h, f); },
      openParent: async d => { const r = await lock.openParent(d); if (at === 'draft') box.revoked = true; return r; }});
    const wrapStore = real => ({...real, writeAtomic: async (segs, name, data, guard) => {
      const r = await real.writeAtomic(segs, name, data, guard);
      const j = name === 'export-journal.json' ? JSON.parse(data) : null;
      if (j && ((at === 'stage' && j.mp4Created === false) || (at === 'mp4' && j.mp4Locked === true) || (at === 'manifest' && j.manifestLocked === true))) box.revoked = true;
      return r;
    }});
    const rig = await exportRig(t, {lock: wrapped, state, wrapStore});
    rig.ctx.loggedIn = () => true;
    rig.ctx.recheckStore = async () => !box.revoked;
    if (at === 'draft') {
      await assert.rejects(rig.ops.exportBenchmarkDraft(rig.ctx, {runId: rig.runId}), e => e.code === 'NOT_ALLOWED');
      assert.deepEqual(fs.readdirSync(rig.out), [], '초안 0바이트 파일도 만들지 않는다');
    } else {
      const r = await rig.ops.exportVideo(rig.ctx, {runId: rig.runId, version: 1});
      assert.deepEqual(r, {ok: false, code: 'NOT_ALLOWED'}, at + JSON.stringify(r));
      assert.deepEqual(box.writes, at === 'manifest' ? ['output.mp4'] : [], at + ': 회수 뒤 본문 쓰기 0회');
      if (at === 'stage') assert.deepEqual(fs.readdirSync(rig.out), []);
    }
    assert.deepEqual(flagsIn(state), {}, at);
    assert.deepEqual((await rig.index()).exportedEvents, []);
  }
});

test('r6 GB4 · GB5 · GB8: 생성 · 확정 직전 회수, ctime 없는 잠금 안내', async t => {
  for (const at of ['create', 'video', 'draft']) {
    const {lock, state} = mockLock(t);
    let armed = false, revoked = false;
    const wrapped = wrapLock(lock, {openParent: async d => { armed = at === 'create'; return lock.openParent(d); },
      close: async h => { const r = await lock.close(h); if (at !== 'create') revoked = true; return r; }});
    const wrapStore = real => ({...real, readIndex: async (...a) => { if (armed) revoked = true; return real.readIndex(...a); }});
    const rig = await exportRig(t, {lock: wrapped, state, wrapStore});
    rig.ctx.loggedIn = () => true;
    rig.ctx.recheckStore = async () => !revoked;
    if (at === 'create') {
      await assert.rejects(rig.ops.exportBenchmarkDraft(rig.ctx, {runId: rig.runId}), e => e.code === 'NOT_ALLOWED');
      assert.deepEqual(fs.readdirSync(rig.out), []);
      continue;
    }
    const r = at === 'video' ? await rig.ops.exportVideo(rig.ctx, {runId: rig.runId, version: 1}) : await rig.ops.exportBenchmarkDraft(rig.ctx, {runId: rig.runId});
    assert.deepEqual(r, {ok: false, code: 'NOT_ALLOWED'}, at + JSON.stringify(r));
    assert.deepEqual((await rig.index()).exportedEvents, [], at);
    if (at === 'video') assert.notEqual(rig.journal()?.phase, 'committed');
    else assert.notEqual(rig.draftJournal()?.draftCommitted, true);
  }
  const {lock, state} = mockLock(t);
  const wrapped = wrapLock(lock, {writeBytesAndSync: async (h, b) => { await lock.writeBytesAndSync(h, b); writeState(state, 'control.json', {closeFail: 'EIO'}); return {ok: true}; }});
  const rig = await exportRig(t, {lock: wrapped, state});
  const r = await rig.ops.exportBenchmarkDraft(rig.ctx, {runId: rig.runId});
  writeState(state, 'control.json', {});
  assert.equal(r.ok, false, JSON.stringify(r));
  const n = (await rig.index()).unfinishedExportNotices.find(x => path.basename(x.path) === 'draft.json');
  assert.deepEqual([n?.lockMayRemain, n?.lockCode, rig.draftJournal()], [true, 'LOCK_CTIME_MISSING', null], JSON.stringify(r));
});

test('GB2: 저장 대화상자 전 선복구는 부서 권한이 회수됐으면 앞선 저널의 잠금을 풀지 않고 대화상자도 열지 않는다(파일 사이 회수 포함)', async t => {
  for (const when of ['before', 'between']) {
    const {lock, state} = mockLock(t);
    const calls = [];
    let revoked = false;
    const rig = await exportRig(t, {lock, state, hooks: {beforeRecover: () => { if (when === 'before') revoked = true; }},
      clearImmutable: async p => { calls.push(path.basename(p)); revoked = true; return {ok: true, cleared: true}; }});
    rig.ctx.loggedIn = () => true;
    rig.ctx.recheckStore = async () => !revoked;
    const j = {phase: 'staging', bootId: 'previous-boot', attemptId: 'f'.repeat(32), version: 1, mp4Path: path.join(rig.out, 'old.mp4'), mp4Created: true, mp4Stat: {dev: '1', ino: '2', ...CT}, mp4Locked: true,
      manifestPath: path.join(rig.out, 'old.json'), manifestCreated: true, manifestStat: {dev: '1', ino: '3', ...CT}, manifestLocked: true};
    await rig.real.writeAtomic(rig.real.runSegs(HASH_A, STORE_A, rig.runId), 'export-journal.json', JSON.stringify(j));
    await assert.rejects(rig.ops.exportVideo(rig.ctx, {runId: rig.runId, version: 1}), e => e.code === 'NOT_ALLOWED');
    assert.deepEqual(calls, when === 'before' ? [] : ['old.mp4'], when);
    assert.deepEqual([rig.journal().mp4Locked, rig.journal().manifestLocked], [true, true], '저널은 그대로 남는다');
    assert.deepEqual(fs.readdirSync(rig.out), []);
  }
});

test('GB4: 닫기로 못 푼 두 파일을 다시 풀 때 파일마다 직전에 권한을 다시 본다(첫 파일을 푸는 사이 회수되면 둘째는 건드리지 않는다)', async t => {
  const {lock, state} = mockLock(t);
  const clears = [];
  let revoked = false;
  const wrapped = wrapLock(lock, {verifyLocked: async h => { const r = await lock.verifyLocked(h); writeState(state, 'control.json', {closeFail: 'EIO'}); return r; },
    clearImmutableByIdentity: async (p, st) => { clears.push(path.basename(p)); const r = await lock.clearImmutableByIdentity(p, st); revoked = true; return r; }});
  const rig = await exportRig(t, {lock: wrapped, state});
  rig.ctx.loggedIn = () => true;
  rig.ctx.recheckStore = async () => !revoked;
  const r = await rig.ops.exportVideo(rig.ctx, {runId: rig.runId, version: 1});
  writeState(state, 'control.json', {});
  assert.equal(r.code, 'NOT_ALLOWED'); assert.equal(r.preserved, undefined);
  assert.deepEqual(clears, ['clip.mp4']);
  assert.deepEqual([rig.journal().mp4Locked, rig.journal().manifestLocked], [false, true]);
  assert.deepEqual(Object.keys(flagsIn(state)), [statKey(rig.manifest)]);
});

test('GB6: 한 파일은 LOCK_BROKEN, 다른 파일은 EIO로 잠금이 남은 혼합 실패면 파일별 결과대로 다룬다(남은 잠금을 다시 풀거나 저널로 지킨다)', async t => {
  for (const retry of ['ok', 'fail']) {
    const {lock, state} = mockLock(t);
    let n = 0;
    const box = {};
    const wrapped = wrapLock(lock, {verifyLocked: async h => {
      const r = await lock.verifyLocked(h);
      if (++n === 2) {
        // 확인이 끝난 직후 사용자가 영상 잠금을 풀고, 표시 기록은 해제(fchflags)가 실패하게 된다
        const f = flagsIn(state); delete f[statKey(box.rig.mp4)]; writeState(state, 'flags.json', f);
        bumpCtime(state, box.rig.mp4, 11);
        writeState(state, 'control.json', {closeFail: 'EIO', ...(retry === 'fail' ? {clearFail: 'EACCES'} : {})});
      }
      return r;
    }});
    const rig = box.rig = await exportRig(t, {lock: wrapped, state});
    const r = await rig.ops.exportVideo(rig.ctx, {runId: rig.runId, version: 1});
    writeState(state, 'control.json', {});
    assert.deepEqual([r.code, r.reason], ['EXPORT_INCOMPLETE', 'LOCK_BROKEN'], JSON.stringify(r));
    if (retry === 'ok') {
      assert.deepEqual(flagsIn(state), {}, '남은 표시 기록 잠금을 다시 풀었다');
      assert.equal(rig.journal(), null);
    } else {
      assert.equal(rig.journal().manifestLocked, true, '복구에 필요한 식별값을 지킨다');
      assert.match(rig.journal().manifestStat.ctimeSec, /^\d+$/);
      assert.deepEqual(Object.keys(flagsIn(state)), [statKey(rig.manifest)]);
    }
    assert.deepEqual((await rig.index()).exportedEvents, []);
  }
});

test('GA6: 초안의 draftCommitted 기록은 지움 세대까지 본다(검증 중 통째 삭제가 시작되면 완성으로 적지 않고 미완성 보존 목록에 넣는다)', async t => {
  const {lock, state} = mockLock(t);
  let endWipe = null;
  const box = {};
  const wrapped = wrapLock(lock, {verifyLocked: async h => { const r = await lock.verifyLocked(h); endWipe = box.rig.real.bumpEpoch(HASH_A, 'store', STORE_A); return r; }});
  const writes = [];
  const wrapStore = real => ({...real, writeAtomic: async (segs, name, data, guard) => {
    const r = await real.writeAtomic(segs, name, data, guard);
    if (name === S.DRAFT_JOURNAL_FILE) writes.push(JSON.parse(data).draftCommitted === true); // 실제로 디스크에 적힌 것만
    return r;
  }});
  const rig = box.rig = await exportRig(t, {lock: wrapped, state, wrapStore});
  const r = await rig.ops.exportBenchmarkDraft(rig.ctx, {runId: rig.runId});
  endWipe?.();
  assert.deepEqual([r.code, r.reason], ['EXPORT_INCOMPLETE', 'SHORTFORM_WIPED'], JSON.stringify(r));
  assert.equal(writes.includes(true), false, 'draftCommitted: true를 한 번도 적지 않았다');
  const dj = rig.draftJournal();
  assert.ok(dj && dj.draftCommitted !== true, '지우기가 이어받을 미완성 초안 저널');
  assert.deepEqual(r.preserved.map(x => [x.path, x.classification]), [[rig.draftFile, 'confirmed_incomplete_artifact']]);
  assert.deepEqual(flagsIn(state), {});
});

test('GA8 · GD4 · GB5: closing을 적은 뒤 잠금이 깨지고 저널 재기록 · 삭제까지 모두 실패해도 디스크에 committed가 남지 않고, 다음 시작의 복구가 손상된 저장을 exported로 적지 않는다(영상 · 초안)', async t => {
  for (const kind of ['video', 'draft']) for (const removeFails of [false, true]) {
    const name = kind === 'video' ? 'export-journal.json' : S.DRAFT_JOURNAL_FILE;
    const {lock, state} = mockLock(t);
    let closing = false;
    const box = {written: []};
    const isClosing = j => j.phase === 'closing' || j.draftClosing === true;
    const wrapStore = real => ({...real,
      writeAtomic: async (segs, file, data, guard) => {
        if (file !== name) return real.writeAtomic(segs, file, data, guard);
        if (closing) throw Object.assign(new Error('EIO'), {code: 'EIO'});
        const r = await real.writeAtomic(segs, file, data, guard);
        const j = JSON.parse(data);
        box.written.push(j.phase === 'committed' || j.draftCommitted === true);
        if (isClosing(j)) {
          closing = true;
          // 닫기 직전에 사용자가 잠금을 풀었다(내용이 바뀌었을 수 있다)
          const target = kind === 'video' ? box.rig.mp4 : box.rig.draftFile;
          const f = flagsIn(state); delete f[statKey(target)]; writeState(state, 'flags.json', f);
          bumpCtime(state, target, 7);
        }
        return r;
      },
      removeFile: async (segs, file) => {
        if (removeFails && file === name) throw Object.assign(new Error('EIO'), {code: 'EIO'});
        return real.removeFile(segs, file);
      }});
    const rig = box.rig = await exportRig(t, {lock, state, wrapStore});
    const r = kind === 'video' ? await rig.ops.exportVideo(rig.ctx, {runId: rig.runId, version: 1}) : await rig.ops.exportBenchmarkDraft(rig.ctx, {runId: rig.runId});
    assert.deepEqual([r.code, r.reason], ['EXPORT_INCOMPLETE', 'LOCK_BROKEN'], JSON.stringify(r));
    assert.equal(closing, true);
    assert.equal(box.written.includes(true), false, '확정 기록은 한 번도 적지 않았다');
    const left = kind === 'video' ? rig.journal() : rig.draftJournal();
    if (!removeFails) assert.equal(left, null);
    else assert.ok(left && isClosing(left) && left.draftCommitted !== true, JSON.stringify(left));
    // 다음 시작: 새 저장소가 남은 저널을 읽어도 내보냄으로 적지 않고 미완성으로 안내한다
    const next = S.createShortformStore({userData: rig.userData, clearImmutable: (p, st) => lock.clearImmutableByIdentity(p, st)});
    const rec = kind === 'video' ? await next.recoverJournalLocked(HASH_A, STORE_A, rig.runId, {}) : await next.recoverDraftJournalLocked(HASH_A, STORE_A, rig.runId, {});
    const idx = await next.readIndex(HASH_A, STORE_A);
    assert.deepEqual(idx.exportedEvents, []);
    const run = idx.runs.find(x => x.runId === rig.runId);
    assert.equal(run.exportedMp4Sha256, undefined);
    assert.equal(next.exportedNow(run), false, '앱 안 사본을 정리 대상으로 넘기지 않는다');
    if (removeFails) { assert.notEqual(rec.committed, true); assert.ok(idx.unfinishedExportNotices.length >= 1); }
    writeState(state, 'flags.json', {});
  }
});

test('GB5: 정상으로 닫힌 뒤에만 확정한다. 닫는 순간 도우미가 죽고 저널도 못 지워 closing만 남으면 복구는 내보냄으로 세지 않는다', async t => {
  const {lock, kids, state} = mockLock(t);
  const wrapped = wrapLock(lock, {close: async h => { const kid = kids[kids.length - 1]; kid.kill('SIGKILL'); await exitOf(kid); return lock.close(h); },
    clearImmutableByIdentity: async () => ({ok: false, code: 'EIO'})});
  const rig = await exportRig(t, {lock: wrapped, state});
  const r = await rig.ops.exportVideo(rig.ctx, {runId: rig.runId, version: 1});
  assert.equal(r.code, 'EXPORT_INCOMPLETE', JSON.stringify(r));
  assert.deepEqual([rig.journal().phase, rig.journal().committedAt], ['closing', null]);
  assert.equal(Object.keys(flagsIn(state)).length, 2);
  const second = mockLock(t, {state});
  const store = S.createShortformStore({userData: rig.userData, clearImmutable: (p, st) => second.lock.clearImmutableByIdentity(p, st)});
  const rec = await store.recoverJournalLocked(HASH_A, STORE_A, rig.runId, {});
  assert.deepEqual([rec.state, rec.phase, rec.committed], ['staging', 'closing', undefined]);
  assert.deepEqual(flagsIn(state), {}, '남은 잠금은 4항목이 같아 풀었다');
  assert.deepEqual((await store.readIndex(HASH_A, STORE_A)).exportedEvents, []);
});

test('B1: ctime을 얻지 못한 초안 · 영상 저장에 통째 삭제가 끼어들면 *Locked: true를 저널에 그대로 남겨, 지우기가 LOCK_CTIME_MISSING을 알린다', async t => {
  for (const kind of ['video', 'draft']) {
    const {lock, state} = mockLock(t);
    const box = {};
    const op = kind === 'video' ? 'writeFromFileAndSync' : 'writeBytesAndSync';
    // 잠근 뒤 답을 잃었다(ctime 모름) · 닫기는 상태를 알 수 없다 · 그 사이 통째 삭제가 시작됐다
    const wrapped = wrapLock(lock, {[op]: async (...a) => { await lock[op](...a); box.endWipe = box.rig.real.bumpEpoch(HASH_A, 'store', STORE_A); return {ok: false, code: 'ETIMEDOUT'}; },
      close: async h => { await lock.close(h); return {ok: false, code: 'LOCK_STATE_UNKNOWN'}; }});
    const rig = box.rig = await exportRig(t, {lock: wrapped, state});
    try {
      const r = kind === 'video' ? await rig.ops.exportVideo(rig.ctx, {runId: rig.runId, version: 1}) : await rig.ops.exportBenchmarkDraft(rig.ctx, {runId: rig.runId});
      assert.deepEqual([r.code, r.reason], ['EXPORT_INCOMPLETE', 'ETIMEDOUT'], JSON.stringify(r));
      assert.deepEqual([r.preserved[0].lockMayRemain, r.preserved[0].unlockPendingReason], [true, 'LOCK_CTIME_MISSING']);
      const j = kind === 'video' ? rig.journal() : rig.draftJournal();
      assert.equal(kind === 'video' ? j.mp4Locked : j.draftLocked, true, '풀리지 않은 잠금을 풀렸다고 적지 않는다');
    } finally { box.endWipe?.(); }
    const clearImmutable = (p, st) => lock.clearImmutableByIdentity(p, st);
    const rec = kind === 'video' ? await rig.real.recoverJournalLocked(HASH_A, STORE_A, rig.runId, {clearImmutable}) : await rig.real.recoverDraftJournalLocked(HASH_A, STORE_A, rig.runId, {clearImmutable});
    assert.deepEqual(rec.lockMayRemain.map(x => x.code), ['LOCK_CTIME_MISSING'], kind);
  }
});

test('GA10: 영상 다시 읽기(readSha256AndSize)가 LOCK_BROKEN이면 HASH가 아니라 LOCK_BROKEN으로 알린다', async t => {
  const {lock, state} = mockLock(t);
  let n = 0;
  const wrapped = wrapLock(lock, {readSha256AndSize: async h => (++n === 2 ? {ok: false, code: 'LOCK_BROKEN'} : lock.readSha256AndSize(h))});
  const rig = await exportRig(t, {lock: wrapped, state});
  const r = await rig.ops.exportVideo(rig.ctx, {runId: rig.runId, version: 1});
  assert.deepEqual([r.code, r.reason], ['EXPORT_INCOMPLETE', 'LOCK_BROKEN'], JSON.stringify(r));
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'solio-shortform-render.cjs'), 'utf8');
  assertBefore(src, "if (r1.code === 'LOCK_BROKEN' || r2.code === 'LOCK_BROKEN') return await incomplete('LOCK_BROKEN');", "staged.manifest.mp4Sha256 !== staged.mp4Sha256) return await incomplete('HASH');");
});

test('GB1 · GD3: 용량 정리는 부서 권한이 회수된(또는 확인이 실패한) 다른 가게의 파일 · 원장 · 저널 · 잠금을 하나도 건드리지 않는다', async t => {
  const dir = tmp(t), userData = path.join(dir, 'ud'); fs.mkdirSync(userData);
  const unlocks = [];
  const store = S.createShortformStore({userData, limits: {memberBytes: 1}, clearImmutable: async p => { unlocks.push(path.basename(p)); return {ok: true, cleared: true}; }});
  const STORE_B = S.storeIdOf('dept-bistro-2'), run = 'c'.repeat(32);
  await store.writeIndex(HASH_A, STORE_A, store.emptyIndex());
  // B 가게: 아직 내보내지 않은 완성본 두 개(용량이 모자라면 2패스가 오래된 것을 고를 상황)와 중단된 저널 하나
  const bIdx = store.emptyIndex();
  for (const [i, runId] of ['1'.repeat(32), '2'.repeat(32)].entries()) {
    bIdx.runs.push({runId, status: 'completed', version: 1, createdAt: i + 1, mp4Sha256: 'a'.repeat(64), manifestSha256: 'b'.repeat(64)});
    await store.writeAtomic(store.runSegs(HASH_A, STORE_B, runId), 'output.mp4', Buffer.from('only copy ' + i));
  }
  await store.writeIndex(HASH_A, STORE_B, bIdx);
  const segs = store.runSegs(HASH_A, STORE_B, run);
  const bDir = path.join(userData, ...store.storeSegs(HASH_A, STORE_B));
  const treeOf = d => fs.readdirSync(d, {withFileTypes: true}).sort((a, b) => (a.name < b.name ? -1 : 1))
    .flatMap(e => (e.isDirectory() ? [e.name + '/', ...treeOf(path.join(d, e.name)).map(x => e.name + '/' + x)] : [e.name + ':' + sha(fs.readFileSync(path.join(d, e.name)))]));
  const st = fs.statSync(dir, {bigint: true});
  const seed = () => store.writeAtomic(segs, 'export-journal.json', JSON.stringify({phase: 'staging', bootId: 'previous-boot', attemptId: 'f'.repeat(32), version: 1,
    mp4Path: path.join(dir, 'b.mp4'), mp4Created: true, mp4Stat: {dev: String(st.dev), ino: '9', ...CT}, mp4Locked: true, manifestPath: path.join(dir, 'b.json'), manifestCreated: false, manifestStat: null, manifestLocked: false}));
  await seed();
  const asked = [];
  const before = treeOf(bDir);
  for (const canAccessStore of [async sid => { asked.push(sid); return sid !== STORE_B; }, () => { throw new Error('departments down'); }, () => 'yes']) {
    unlocks.length = 0;
    await store.enforceLimits(HASH_A, STORE_A, {canAccessStore});
    assert.deepEqual(unlocks, [], '권한 없는 가게의 잠금은 풀지 않는다');
    const j = await store.readJournal(HASH_A, STORE_B, run);
    assert.ok(j && j.mp4Locked === true && j.noticesMerged === undefined, '저널을 고치지 않고 그대로 둔다');
    assert.deepEqual(treeOf(bDir), before, '권한 없는 가게의 파일은 한 바이트도 바뀌지 않는다');
  }
  assert.ok(asked.length > 0 && asked.every(x => x === STORE_B), '다른 가게만 묻는다: ' + JSON.stringify(asked));
  // 처음에는 권한이 있었지만 저널을 복구하기 직전에 회수됐으면 거기서 멈춘다
  let n = 0;
  await store.enforceLimits(HASH_A, STORE_A, {canAccessStore: async () => ++n === 1});
  assert.ok(n >= 2, '복구 직전에 다시 묻는다');
  assert.deepEqual([unlocks, treeOf(bDir)], [[], before]);
  // 권한이 있으면 그때 푼다
  await store.enforceLimits(HASH_A, STORE_A, {canAccessStore: async () => true});
  assert.deepEqual(unlocks, ['b.mp4']);
  assert.equal(await store.readJournal(HASH_A, STORE_B, run), null);
  // 렌더 · 호스트 배선: 같은 회원의 다른 가게 권한을 다시 읽는 canAccessStore를 넘긴다
  const render = fs.readFileSync(path.join(__dirname, '..', 'src', 'solio-shortform-render.cjs'), 'utf8');
  assert.match(render, /typeof ctx\.canAccessStore === 'function' \? \{canAccessStore: sid => ctx\.canAccessStore\(sid\)\} : \{\}/);
  const host = fs.readFileSync(path.join(__dirname, '..', 'src', 'solio-shortform-host.cjs'), 'utf8');
  assert.equal((host.match(/store\.enforceLimits\([^\n]*canAccessStore: sid => ctx\.canAccessStore\(sid\)/g) || []).length, 3);
});

test('GB2 · GC2: IDENTITY_MISMATCH · ENOENT는 원래 볼륨의 원래 폴더(parentDev · parentIno)일 때만 확정하고, 다른 드라이브 · 같은 이름으로 새로 만든 폴더면 VOLUME_MISSING으로 보류한다', async t => {
  const dir = tmp(t), folder = path.join(dir, 'export');
  fs.mkdirSync(folder);
  const pst = fs.statSync(folder, {bigint: true});
  const file = path.join(folder, 'clip.mp4');
  const stat = {dev: String(pst.dev), ino: '77', ...CT, parentDev: String(pst.dev), parentIno: String(pst.ino)};
  const reply = (reason, seen = {parentDev: String(pst.dev), parentIno: String(pst.ino)}) => async () => ({ok: true, cleared: false, reason, ...seen});
  for (const reason of ['IDENTITY_MISMATCH', 'ENOENT']) {
    assert.deepEqual(await S.tryUnlockFile(reply(reason), file, stat), {resolved: true, reason}, reason + ': 원래 폴더');
    assert.deepEqual(await S.tryUnlockFile(reply(reason), file, {...stat, parentDev: '999999'}), {resolved: false, code: 'VOLUME_MISSING'}, reason + ': 다른 볼륨(GB2)');
    assert.deepEqual(await S.tryUnlockFile(reply(reason), file, {...stat, parentIno: String(pst.ino + 1n)}), {resolved: false, code: 'VOLUME_MISSING'}, reason + ': 다른 폴더(GC2)');
    assert.deepEqual(await S.tryUnlockFile(reply(reason, {}), path.join(dir, 'gone', 'clip.mp4'), stat), {resolved: false, code: 'VOLUME_MISSING'}, reason + ': 부모 없음');
  }
  // 실제 목 워커: 잠근 채 죽은 파일의 기록을 남기고, 폴더 이름을 바꾼 뒤 같은 이름의 빈 폴더 · 다른 clip.mp4를 만든다
  const state = tmp(t, 'sf-maclock-state-');
  const first = mockLock(t, {state});
  const parent = await first.lock.openParent(folder);
  const c = await first.lock.createRelative(parent.handle, 'clip.mp4');
  const fst = await first.lock.fstat(c.handle);
  const w = await first.lock.writeBytesAndSync(c.handle, Buffer.from('mine'));
  first.kids[0].kill('SIGKILL');
  await exitOf(first.kids[0]);
  const id = {...lockIdOf(fst, w), parentDev: String(parent.dev), parentIno: String(parent.ino)};
  const userData = path.join(dir, 'ud'); fs.mkdirSync(userData);
  const second = mockLock(t, {state});
  const store = S.createShortformStore({userData, clearImmutable: (p, st) => second.lock.clearImmutableByIdentity(p, st)});
  const idx = store.emptyIndex();
  store.mergePendingUnlocks(idx, [{path: file, stat: id, committed: true}]);
  await store.writeIndex(HASH_A, STORE_A, idx);
  assert.deepEqual((await store.readIndex(HASH_A, STORE_A)).pendingUnlocks[0].stat, id, 'parentIno까지 원장에 남는다');
  fs.renameSync(folder, folder + '-old');
  fs.mkdirSync(folder);
  fs.writeFileSync(file, 'someone else');
  const r1 = await store.drainPendingUnlocks(HASH_A, STORE_A);
  assert.deepEqual([r1.resolved, r1.left], [0, 1], '같은 이름의 새 폴더 · 다른 파일(IDENTITY_MISMATCH)은 보류');
  assert.equal(flagsIn(state)[keyOf(fst)], 1);
  // 원래 폴더가 돌아오면 푼다
  fs.rmSync(folder, {recursive: true});
  fs.renameSync(folder + '-old', folder);
  const r2 = await store.drainPendingUnlocks(HASH_A, STORE_A);
  assert.deepEqual([r2.resolved, r2.left], [1, 0]);
  assert.equal(flagsIn(state)[keyOf(fst)], undefined);
});

test('GB4: 풀 수단(clearImmutable)이 없는데 *Locked === true 대상이 있으면 저널을 지우지 않고 unlock_pending으로 지킨다(대상이 없는 Windows 저널은 그대로 정리)', async t => {
  const dir = tmp(t), userData = path.join(dir, 'ud'); fs.mkdirSync(userData);
  const store = S.createShortformStore({userData});
  const runId = 'b'.repeat(32), segs = store.runSegs(HASH_A, STORE_A, runId);
  const base = {phase: 'staging', bootId: 'old', attemptId: 'f'.repeat(32), version: 1, mp4Path: path.join(dir, 'a.mp4'), mp4Created: true, mp4Stat: {dev: '1', ino: '2', ...CT},
    manifestPath: path.join(dir, 'a.json'), manifestCreated: false, manifestStat: null, mp4Sha256: 'c'.repeat(64), manifestSha256: 'd'.repeat(64), committedAt: null};
  await store.writeAtomic(segs, 'export-journal.json', JSON.stringify({...base, mp4Locked: true, manifestLocked: false}));
  assert.equal((await store.recoverJournalLocked(HASH_A, STORE_A, runId, {clearImmutable: null})).state, 'unlock_pending');
  assert.equal((await store.readJournal(HASH_A, STORE_A, runId)).mp4Locked, true, '저널 보존');
  await store.writeAtomic(segs, S.DRAFT_JOURNAL_FILE, JSON.stringify({phase: 'draft', bootId: 'old', draftPath: path.join(dir, 'd.json'), draftCreated: true, draftStat: {dev: '1', ino: '3', ...CT}, draftLocked: true}));
  assert.equal((await store.recoverDraftJournalLocked(HASH_A, STORE_A, runId, {clearImmutable: null})).state, 'unlock_pending');
  assert.ok(await store.readDraftJournal(HASH_A, STORE_A, runId));
  // Windows 저널(*Locked: false)은 대상이 없으니 그대로 정리한다
  await store.writeAtomic(segs, 'export-journal.json', JSON.stringify({...base, mp4Locked: false, manifestLocked: false}));
  assert.equal((await store.recoverJournalLocked(HASH_A, STORE_A, runId, {clearImmutable: null})).state, 'staging');
  assert.equal(await store.readJournal(HASH_A, STORE_A, runId), null);
});

test('GB8: ctime이 없어 자동으로 풀지 못하고 넘어간 파일은 원장 안내에 lockMayRemain: true로 남고, 용량 정리 · 방 열기 · drainPendingUnlocks에서도 사라지지 않는다(영상 · 초안 · 완성본 · 이관)', async t => {
  const dir = tmp(t);
  const unlock = async () => { throw new Error('ctime 없는 기록으로는 도우미를 부르지 않는다'); };
  const idOf = f => { const x = fs.statSync(f, {bigint: true}); return {dev: String(x.dev), ino: String(x.ino)}; };
  const RUN_V = 'a'.repeat(32), RUN_D = 'b'.repeat(32);
  let k = 0;
  const fresh = async () => {
    const userData = path.join(dir, 'ud' + ++k);
    fs.mkdirSync(userData);
    const store = S.createShortformStore({userData, clearImmutable: unlock});
    await store.writeIndex(HASH_A, STORE_A, store.emptyIndex());
    return store;
  };
  const file = n => { const f = path.join(dir, k + '-' + n); fs.writeFileSync(f, n); return f; };
  const notices = async store => (await store.classifyCandidates((await store.readIndex(HASH_A, STORE_A)).unfinishedExportNotices))
    .map(x => [path.basename(x.path).replace(/^\d+-/, ''), x.classification, x.lockMayRemain === true, x.unlockPendingReason]).sort();
  const video = (store, over) => store.writeAtomic(store.runSegs(HASH_A, STORE_A, RUN_V), 'export-journal.json', JSON.stringify({phase: 'staging', bootId: 'old', attemptId: 'f'.repeat(32), version: 1,
    manifestPath: path.join(dir, 'none.json'), manifestCreated: false, manifestStat: null, manifestLocked: false, mp4Created: true, mp4Locked: true, mp4Sha256: 'c'.repeat(64), manifestSha256: 'd'.repeat(64), committedAt: null, ...over}));
  const draft = (store, over) => store.writeAtomic(store.runSegs(HASH_A, STORE_A, RUN_D), S.DRAFT_JOURNAL_FILE, JSON.stringify({phase: 'draft', bootId: 'old', draftCreated: true, draftLocked: true, ...over}));
  const HALF = 'confirmed_incomplete_artifact', DONE = 'exported_completed_lock_pending', MISSING = 'LOCK_CTIME_MISSING';
  // 1) 용량 정리가 저널을 먼저 만난다
  {
    const store = await fresh(), v = file('clip.mp4'), d = file('draft.json');
    await video(store, {mp4Path: v, mp4Stat: idOf(v)});
    await draft(store, {draftPath: d, draftStat: idOf(d)});
    await store.enforceLimits(HASH_A, STORE_A, {});
    assert.equal(await store.readJournal(HASH_A, STORE_A, RUN_V), null);
    const want = [['clip.mp4', HALF, true, MISSING], ['draft.json', HALF, true, MISSING]];
    assert.deepEqual(await notices(store), want);
    // 같은 파일의 안내가 다시 병합돼도 표시는 남는다
    const idx = await store.readIndex(HASH_A, STORE_A);
    store.mergeNotices(idx, [{path: v, created: true, stat: idOf(v)}, {path: d, created: false, stat: null}]);
    await store.writeIndex(HASH_A, STORE_A, idx);
    assert.deepEqual(await notices(store), want);
    // 같은 이름의 다른 파일로 바뀐 것이 확실하면 옛 표시를 이어받지 않는다
    const other = file('other.mp4');
    store.mergeNotices(idx, [{path: v, created: true, stat: idOf(other)}]);
    assert.equal(idx.unfinishedExportNotices.find(n => n.path === v).lockMayRemain, undefined);
  }
  // 2) 안내를 이미 병합한(noticesMerged) 저널에서 뒤늦게 알게 돼도 원장에 더한다
  {
    const store = await fresh(), v = file('clip.mp4');
    await video(store, {mp4Path: v, mp4Stat: idOf(v)});
    assert.equal((await store.recoverJournalLocked(HASH_A, STORE_A, RUN_V, {clearImmutable: null})).state, 'unlock_pending');
    assert.deepEqual(await notices(store), [['clip.mp4', HALF, false, undefined]]);
    await store.recoverJournalLocked(HASH_A, STORE_A, RUN_V, {});
    assert.deepEqual(await notices(store), [['clip.mp4', HALF, true, MISSING]]);
  }
  // 3) 확정된 완성본은 미완성이 아니라 완성본 잠금 안내로 남는다
  {
    const store = await fresh(), v = file('done.mp4'), d = file('done.json');
    await video(store, {phase: 'committed', committedAt: 1, mp4Path: v, mp4Stat: idOf(v)});
    await draft(store, {draftPath: d, draftStat: idOf(d), draftCommitted: true});
    await store.recoverJournalLocked(HASH_A, STORE_A, RUN_V, {});
    await store.recoverDraftJournalLocked(HASH_A, STORE_A, RUN_D, {});
    assert.deepEqual(await notices(store), [['done.json', DONE, true, MISSING], ['done.mp4', DONE, true, MISSING]]);
  }
  // 4) pendingUnlocks로 옮긴 기록도 drain이 빼면서 안내로 옮긴다
  {
    const store = await fresh(), v = file('moved.mp4');
    const idx = await store.readIndex(HASH_A, STORE_A);
    store.mergePendingUnlocks(idx, [{path: v, stat: idOf(v), committed: false}]);
    await store.writeIndex(HASH_A, STORE_A, idx);
    const r = await store.drainPendingUnlocks(HASH_A, STORE_A, {});
    assert.deepEqual([r.resolved, r.left], [1, 0]);
    assert.deepEqual(await notices(store), [['moved.mp4', HALF, true, MISSING]]);
  }
});

test('B2: recoverAllJournalsLocked는 영상 · 초안 어느 쪽이 있든 같은 모양을 돌려주고, lockMayRemain을 합치며, index는 디스크의 최신본이다', async t => {
  const dir = tmp(t), userData = path.join(dir, 'ud'); fs.mkdirSync(userData);
  const store = S.createShortformStore({userData});
  const run = 'a'.repeat(32), segs = store.runSegs(HASH_A, STORE_A, run);
  const KEYS = ['candidates', 'committed', 'draft', 'index', 'lockMayRemain', 'phase', 'state'];
  const ok = async () => ({ok: true, cleared: true}), busy = async () => ({ok: false, code: 'EACCES'});
  const vj = over => store.writeAtomic(segs, 'export-journal.json', JSON.stringify({phase: 'committed', bootId: 'old', attemptId: 'f'.repeat(32), version: 1, committedAt: Date.now(),
    mp4Path: path.join(dir, 'v.mp4'), mp4Created: true, mp4Stat: {dev: '1', ino: '2', ...CT}, mp4Locked: true,
    manifestPath: path.join(dir, 'v.json'), manifestCreated: true, manifestStat: {dev: '1', ino: '3', ...CT}, manifestLocked: false, mp4Sha256: 'c'.repeat(64), manifestSha256: 'd'.repeat(64), ...over}));
  const dj = over => store.writeAtomic(segs, S.DRAFT_JOURNAL_FILE, JSON.stringify({phase: 'draft', bootId: 'old', draftPath: path.join(dir, 'd.json'), draftCreated: true, draftStat: {dev: '1', ino: '4', ...CT}, draftLocked: true, ...over}));
  const all = clearImmutable => store.recoverAllJournalsLocked(HASH_A, STORE_A, run, {clearImmutable});
  const none = await all(ok);
  assert.deepEqual(none, {state: 'none', phase: null, candidates: [], committed: false, lockMayRemain: [], draft: {state: 'none'}, index: null});
  // 초안만: 풀림 · 보류 모두 최상위 칸이 있다
  await dj();
  const pend = await all(busy);
  assert.deepEqual([pend.state, pend.phase, pend.committed, pend.candidates.length, pend.draft.state], ['unlock_pending', 'draft', false, 1, 'unlock_pending']);
  const done = await all(ok);
  assert.deepEqual([done.state, done.phase, done.candidates.length, done.draft.state], ['draft', 'draft', 1, 'draft']);
  // 영상 committed + ctime 없는 초안: lockMayRemain 합집합, index는 초안 복구까지 반영한 최신본
  await vj(); await dj({draftStat: {dev: '1', ino: '4'}});
  const both = await all(ok);
  assert.deepEqual([both.state, both.phase, both.committed], ['committed', 'committed', true]);
  assert.deepEqual(both.lockMayRemain.map(x => path.basename(x.path)), ['d.json']);
  const disk = await store.readIndex(HASH_A, STORE_A);
  assert.deepEqual(both.index.exportedEvents, disk.exportedEvents);
  assert.deepEqual(both.index.unfinishedExportNotices, disk.unfinishedExportNotices);
  assert.equal(disk.exportedEvents.length, 1);
  assert.ok(disk.unfinishedExportNotices.some(n => n.path.endsWith('d.json') && n.lockMayRemain === true));
  for (const r of [none, pend, done, both]) assert.deepEqual(Object.keys(r).sort(), KEYS);
});

test('GA6(목 워커): 쓰는 사이 사용자가 먼저 잠근 파일은 EPERM으로 멈추고, 닫아도 그 잠금을 풀지 않는다', async t => {
  const dir = tmp(t), {lock, state} = mockLock(t);
  const p = await lock.openParent(dir);
  const a = await lock.createRelative(p.handle, 'a.mp4');
  const key = statKey(path.join(dir, 'a.mp4'));
  writeState(state, 'flags.json', {[key]: 1});
  assert.deepEqual(await lock.writeBytesAndSync(a.handle, Buffer.from('a')), {ok: false, code: 'EPERM'});
  assert.deepEqual(await lock.close(a.handle), {ok: true});
  assert.equal(flagsIn(state)[key], 1, '사용자 잠금 그대로');
});

test('GB9: 목 워커는 flags.json이 손상됐으면 빈 표로 덮어쓰지 않고 실패한다', async t => {
  const dir = tmp(t), {lock, state} = mockLock(t);
  const p = await lock.openParent(dir);
  const a = await lock.createRelative(p.handle, 'a.mp4');
  fs.writeFileSync(path.join(state, 'flags.json'), '{"1:2":1,');
  assert.deepEqual(await lock.writeBytesAndSync(a.handle, Buffer.from('a')), {ok: false, code: 'EIO'});
  assert.equal(fs.readFileSync(path.join(state, 'flags.json'), 'utf8'), '{"1:2":1,', '손상된 상태 파일을 덮어쓰지 않았다');
  writeState(state, 'flags.json', {});
});
