'use strict';
/* 가게 숏폼 저장소 · 커널 잠금 회귀 시험(4절: GD1~GD17 · CD2 · CD8) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const S = require('../src/solio-shortform-store.cjs');
const {createWinLock, validLeaf, WORKER_ARGS, PS_BOOTSTRAP} = require('../src/solio-shortform-winlock.cjs');

const HASH = 'a'.repeat(16), STORE = 'b'.repeat(16), OTHER = 'c'.repeat(16);
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
function tmp() { return fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'sf-store-'))); }
function storeOf(opts = {}) {
  const userData = opts.userData || tmp();
  return {userData, st: S.createShortformStore({userData, ...opts})};
}
async function seedRun(st, storeId, runId, files = {}) {
  for (const [name, data] of Object.entries(files)) await st.writeAtomic(st.runSegs(HASH, storeId, runId), name, data);
}
const runRow = (runId, at, extra = {}) => ({runId, status: 'completed', createdAt: at, ...extra});

test('readJournal: 없으면 null, 깨진 JSON · 모양 불량은 broken, 일시 IO 오류는 던지고 recover가 저널을 지우지 않는다 (GD2)', async () => {
  const {st, userData} = storeOf();
  const runId = 'r'.repeat(12);
  assert.equal(await st.readJournal(HASH, STORE, runId), null);
  await seedRun(st, STORE, runId, {'export-journal.json': '{not json'});
  assert.deepEqual(await st.readJournal(HASH, STORE, runId), {broken: true});
  await seedRun(st, STORE, runId, {'export-journal.json': JSON.stringify({phase: 'weird'})});
  assert.deepEqual(await st.readJournal(HASH, STORE, runId), {broken: true});
  const good = {phase: 'committed', committedAt: 1, mp4Sha256: 'a'.repeat(64), manifestSha256: 'b'.repeat(64)};
  await seedRun(st, STORE, runId, {'export-journal.json': JSON.stringify(good)});
  assert.equal((await st.readJournal(HASH, STORE, runId)).phase, 'committed');
  // 일시 오류: 저널 파일 열기만 EBUSY
  const io = {...fsp, open: async (p, ...a) => { if (String(p).endsWith('export-journal.json')) throw Object.assign(new Error('busy'), {code: 'EBUSY'}); return fsp.open(p, ...a); }};
  const st2 = S.createShortformStore({userData, io});
  await assert.rejects(st2.readJournal(HASH, STORE, runId), e => e.code === 'STORAGE');
  await assert.rejects(st2.recoverJournalLocked(HASH, STORE, runId, {}));
  assert.ok(fs.existsSync(path.join(userData, ...st.runSegs(HASH, STORE, runId), 'export-journal.json')), '정상 저널은 남는다');
});

test('enforceLimits: 저널이 남은 실행은 지우지 않고, 원장을 먼저 저장한 뒤 폴더를 지운다 (GD1 · GD3)', async () => {
  const order = [];
  let stRef = null, userData = tmp();
  const hooks = {beforeIndexWrite: ({index}) => { order.push({write: index.runs.map(r => r.runId), dirs: fs.readdirSync(path.join(userData, ...stRef.storeSegs(HASH, STORE, 'runs')))}); }};
  const st = S.createShortformStore({userData, hooks, limits: {keepRuns: 2}});
  stRef = st;
  const ids = ['run00000001', 'run00000002', 'run00000003'];
  for (const id of ids) await seedRun(st, STORE, id, {'output.mp4': 'x'});
  // run1은 아직 읽지 못하는(일시 오류) 저널 대신, 반영되지 않은 저널이 live로 남은 경우를 흉내 낸다
  await seedRun(st, STORE, ids[0], {'export-journal.json': JSON.stringify({phase: 'staging', mp4Path: path.join(os.tmpdir(), 'sf-x.mp4'), mp4Created: false})});
  const idx = st.emptyIndex();
  idx.runs = ids.map((id, i) => runRow(id, i + 1, {status: 'failed'}));
  await st.writeIndex(HASH, STORE, idx);
  order.length = 0;
  const out = await st.enforceLimits(HASH, STORE, {liveJournal: runId => runId === ids[0]});
  assert.deepEqual(out.dropped, [ids[1]], 'run1(저널 남음)은 지키고 run2만 지운다(run3는 20건 상한 안)');
  const last = order.at(-1);
  assert.deepEqual(last.write, [ids[0], ids[2]]);
  assert.ok(last.dirs.includes(ids[1]), '원장을 쓸 때 실행 폴더는 아직 남아 있다(원장 먼저)');
  assert.ok(!fs.existsSync(path.join(userData, ...st.runSegs(HASH, STORE, ids[1]))), '원장 저장 뒤 폴더를 지운다');
  assert.ok(fs.existsSync(path.join(userData, ...st.runSegs(HASH, STORE, ids[0]), 'export-journal.json')));
});

test('enforceLimits: 새 가게(폴더 없음)도 회원 전체 + neededBytes로 판정하고, 다른 가게의 내보냄 완료 실행을 회수한다 (GD5)', async () => {
  const {st, userData} = storeOf({limits: {memberBytes: 4000}});
  const big = Buffer.alloc(1500, 1);
  const manifest = Buffer.from('{"m":1}');
  const mid = 'oth00000001', mid2 = 'oth00000002';
  await seedRun(st, OTHER, mid, {'output.mp4': big, 'shortform-manifest.json': manifest});
  await seedRun(st, OTHER, mid2, {'output.mp4': big, 'shortform-manifest.json': manifest});
  const idx = st.emptyIndex();
  const done = {mp4Sha256: sha(big), manifestSha256: sha(manifest), exportedMp4Sha256: sha(big), exportedManifestSha256: sha(manifest)};
  idx.runs = [runRow(mid, 1, done), runRow(mid2, 2, {mp4Sha256: 'e'.repeat(64), manifestSha256: sha(manifest)})];
  await st.writeIndex(HASH, OTHER, idx);
  // 새 가게 STORE는 폴더가 없다
  const small = await st.enforceLimits(HASH, STORE, {canAccessStore: () => true, neededBytes: 10});
  assert.equal(small.full, false);
  assert.deepEqual(small.dropped, []);
  const need = await st.enforceLimits(HASH, STORE, {canAccessStore: () => true, neededBytes: 1200});
  assert.deepEqual(need.dropped, [mid], '다른 가게의 내보냄 완료 실행을 회수한다(마지막 미내보냄은 지킨다)');
  assert.equal(need.full, false);
  assert.ok(!fs.existsSync(path.join(userData, ...st.storeSegs(HASH, STORE))), '새 가게 폴더는 만들지 않는다');
  const tooBig = await st.enforceLimits(HASH, STORE, {canAccessStore: () => true, neededBytes: 10 * 4000});
  assert.equal(tooBig.full, true);
});

test('exportedNow · 디스크 사용 기록 해시 대조 (GD4)', async () => {
  const {st} = storeOf({limits: {keepRuns: 0}});
  const m = 'a'.repeat(64), n = 'b'.repeat(64);
  assert.equal(st.exportedNow({mp4Sha256: m, exportedMp4Sha256: m}), false, 'manifest 해시가 없으면 아니다');
  assert.equal(st.exportedNow({mp4Sha256: m, manifestSha256: n, exportedMp4Sha256: m, exportedManifestSha256: n}), true);
  assert.equal(st.exportedNow({mp4Sha256: m, manifestSha256: 'c'.repeat(64), exportedMp4Sha256: m, exportedManifestSha256: n}), false, 'AI 확인만 바뀐 판본은 다시 내보내야 한다');
  // 원장은 내보냄 완료지만 디스크 사용 기록이 다르면 「내보냄 완료」 순위로 먼저 지우지 않는다
  const ids = ['dsk00000001', 'dsk00000002'];
  await seedRun(st, STORE, ids[0], {'shortform-manifest.json': 'changed', 'output.mp4': 'v'});
  await seedRun(st, STORE, ids[1], {'shortform-manifest.json': 'same', 'output.mp4': 'v'});
  const idx = st.emptyIndex();
  idx.runs = [runRow(ids[0], 1, {mp4Sha256: sha('v'), manifestSha256: sha('orig'), exportedMp4Sha256: sha('v'), exportedManifestSha256: sha('orig')}),
    runRow(ids[1], 2, {mp4Sha256: sha('v'), manifestSha256: sha('same'), exportedMp4Sha256: sha('v'), exportedManifestSha256: sha('same')})];
  await st.writeIndex(HASH, STORE, idx);
  const out = await st.enforceLimits(HASH, STORE);
  assert.deepEqual(out.dropped, [ids[1]], '디스크 해시가 다른 run1은 최신 미내보냄으로 지킨다');
});

test('staging 복구 중 원장 쓰기 ENOSPC: 스테이지를 먼저 지우고 한 번 더 쓴 뒤에만 저널을 지운다 (GD6)', async () => {
  let fails = 1;
  const userData = tmp();
  const st = S.createShortformStore({userData, hooks: {beforeIndexWrite: () => (fails-- > 0 ? 'ENOSPC' : undefined)}});
  const runId = 'stg00000001';
  await seedRun(st, STORE, runId, {'export-journal.json': JSON.stringify({phase: 'staging', mp4Path: path.join(os.tmpdir(), 'sf-out', 'a.mp4'), mp4Created: true, mp4Stat: {dev: '1', ino: '2'}})});
  await st.writeAtomic([...st.runSegs(HASH, STORE, runId), 'export-stage'], 'a.mp4', 'stage');
  const r = await st.recoverJournalLocked(HASH, STORE, runId, {});
  assert.equal(r.state, 'staging');
  const idx = await st.readIndex(HASH, STORE);
  assert.equal(idx.unfinishedExportNotices.length, 1);
  assert.ok(!fs.existsSync(path.join(userData, ...st.runSegs(HASH, STORE, runId), 'export-journal.json')));
  // 두 번 다 실패하면 저널은 남는다
  fails = 2;
  await seedRun(st, STORE, runId, {'export-journal.json': JSON.stringify({phase: 'staging', mp4Path: path.join(os.tmpdir(), 'sf-out', 'b.mp4'), mp4Created: true})});
  await assert.rejects(st.recoverJournalLocked(HASH, STORE, runId, {}), e => e.code === 'ENOSPC');
  assert.ok(fs.existsSync(path.join(userData, ...st.runSegs(HASH, STORE, runId), 'export-journal.json')));
});

test('wipeTargetVersion: 원장 읽기의 비-ENOENT 오류는 삼키지 않는다 (GD7)', async () => {
  const userData = tmp();
  const {st} = storeOf({userData});
  assert.match(await st.wipeTargetVersion(HASH, 'store', STORE), /\/0$/);
  await st.writeIndex(HASH, STORE, st.emptyIndex());
  const io = {...fsp, lstat: async (p, o) => { if (String(p).endsWith('index.json')) throw Object.assign(new Error('x'), {code: 'EACCES'}); return fsp.lstat(p, o); }};
  const st2 = S.createShortformStore({userData, io});
  await assert.rejects(st2.wipeTargetVersion(HASH, 'store', STORE), e => e.code === 'STORAGE');
  await assert.rejects(st2.wipeTargetVersion(HASH, 'member', null), e => e.code === 'STORAGE');
});

test('writeAtomic: 배타 생성에 실패하면 남의 임시 파일을 지우지 않고, 이름 바꾸기 실패 땐 내 임시 파일만 지운다 (GD8)', async () => {
  const userData = tmp();
  const unlinked = [];
  const syncIo = {...fs, realpathSync: fs.realpathSync, unlinkSync: p => { unlinked.push(p); return fs.unlinkSync(p); }};
  const io = {...fsp, open: async (p, ...a) => { if (String(p).endsWith('.tmp')) throw Object.assign(new Error('e'), {code: 'EEXIST'}); return fsp.open(p, ...a); }};
  const st = S.createShortformStore({userData, io, syncIo});
  await assert.rejects(st.writeAtomic(st.storeSegs(HASH, STORE), 'a.json', 'x'), e => e.code === 'STORAGE');
  assert.equal(unlinked.length, 0, '만들지 못한 임시 파일 이름은 지우지 않는다');
  const syncIo2 = {...syncIo, renameSync: () => { throw Object.assign(new Error('r'), {code: 'EPERM'}); }};
  const st2 = S.createShortformStore({userData, syncIo: syncIo2});
  await assert.rejects(st2.writeAtomic(st2.storeSegs(HASH, STORE), 'b.json', 'x'));
  assert.equal(unlinked.length, 1);
  assert.deepEqual(fs.readdirSync(path.join(userData, ...st.storeSegs(HASH, STORE))).filter(n => n.endsWith('.tmp')), []);
});

test('checkExportDir: 관리 자리 안 · 아래는 막고 위쪽 폴더(사용자 홈)는 허용 (GD10)', () => {
  const {st, userData} = storeOf();
  assert.equal(st.checkExportDir(userData), false);
  assert.equal(st.checkExportDir(path.join(userData, 'SolioShortform', 'x')), false);
  assert.equal(st.checkExportDir(path.dirname(userData)), true);
  assert.equal(st.checkExportDir(os.tmpdir()), true);
});

test('mergeNotices: 같은 경로는 최신으로 바꾸고, created:false도 보관하되 created:true를 덮지 못한다 (GD11 · GD5 · CD2)', () => {
  const {st} = storeOf();
  const idx = st.emptyIndex();
  const p = path.join(os.tmpdir(), 'Out', 'a.mp4');
  st.mergeNotices(idx, [{path: p, created: false, stat: {dev: '9', ino: '9'}}]);
  assert.equal(idx.unfinishedExportNotices.length, 1, '만들었는지 확인 못 한 후보도 안내로 남긴다');
  assert.equal(idx.unfinishedExportNotices[0].created, false);
  assert.equal(idx.unfinishedExportNotices[0].stat, null, 'created:false 항목은 식별값을 소유 근거로 남기지 않는다');
  st.mergeNotices(idx, [{path: p, created: true, stat: {dev: '1', ino: '2'}}]);
  assert.equal(idx.unfinishedExportNotices.length, 1);
  assert.equal(idx.unfinishedExportNotices[0].created, true, '새 created:true는 있던 created:false를 바꾼다');
  st.mergeNotices(idx, [{path: process.platform === 'win32' ? p.toUpperCase() : p, created: true, stat: {dev: '1', ino: '3'}}]);
  assert.equal(idx.unfinishedExportNotices.length, 1);
  assert.equal(idx.unfinishedExportNotices[0].stat.ino, '3');
  st.mergeNotices(idx, [{path: p, created: false, stat: null}]);
  assert.equal(idx.unfinishedExportNotices[0].created, true);
  assert.equal(idx.unfinishedExportNotices[0].stat.ino, '3');
});

test('readIndex: 보존 후보 200건 초과도 잘라 버리지 않는다 (GD15)', async () => {
  const {st} = storeOf();
  const idx = st.emptyIndex();
  for (let i = 0; i < 230; i += 1) idx.unfinishedExportNotices.push({path: path.join(os.tmpdir(), `n${i}.mp4`), created: true, stat: null, at: i});
  await st.writeIndex(HASH, STORE, idx);
  assert.equal((await st.readIndex(HASH, STORE)).unfinishedExportNotices.length, 230);
});

test('requestPut: 16KB를 넘으면 큰 객체만 빼고 핵심 필드를 지킨다', () => {
  const {st} = storeOf();
  const idx = st.emptyIndex();
  st.requestPut(idx, 'plan/x', {ok: true, runId: 'r1', version: 2, aiCopyAdopted: true, run: {plan: 'x'.repeat(20000)}, exportPath: 'C:\\a.mp4'});
  const got = st.requestGet(idx, 'plan/x').result;
  assert.deepEqual(got, {ok: true, runId: 'r1', version: 2, aiCopyAdopted: true, exportPath: 'C:\\a.mp4'});
  st.requestPut(idx, 'small', {ok: true, run: {a: 1}});
  assert.deepEqual(st.requestGet(idx, 'small').result, {ok: true, run: {a: 1}});
});

test('validLeaf 255자 · treeBytes 비-ENOENT 전파 · sameDevIno 64비트 (GD12 · GD14 · GD16)', async () => {
  assert.equal(validLeaf('a'.repeat(255)), true);
  assert.equal(validLeaf('a'.repeat(256)), false);
  assert.equal(validLeaf('a'.repeat(201)), true);
  const userData = tmp();
  const io = {...fsp, readdir: async () => { throw Object.assign(new Error('x'), {code: 'EACCES'}); }};
  const st = S.createShortformStore({userData, io});
  await assert.rejects(st.treeBytes(userData), e => e.code === 'STORAGE');
  const io2 = {...fsp, readdir: async () => { throw Object.assign(new Error('x'), {code: 'ENOENT'}); }};
  assert.equal(await S.createShortformStore({userData, io: io2}).treeBytes(userData), 0);
  assert.equal(S.sameDevIno({dev: String(2n ** 32n + 1n), ino: '5'}, {dev: '1', ino: '5'}), false);
  assert.equal(S.sameDevIno({dev: '4294967297', ino: '5'}, {dev: 4294967297n, ino: 5n}), true);
  assert.equal(S.sameDevIno({dev: '1', ino: String(2n ** 40n + 7n)}, {dev: '1', ino: '7'}), false);
});

/* 최소 이미지 만들기 */
function pngWith(extraChunks = []) {
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); return Buffer.concat([len, Buffer.from(type, 'latin1'), data, Buffer.alloc(4)]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(300, 0); ihdr.writeUInt32BE(300, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), ...extraChunks.map(([t, d]) => chunk(t, d)), chunk('IEND', Buffer.alloc(0))]);
}
function jpegWith(segments, padding = 0) {
  const seg = (m, data) => { const len = Buffer.alloc(2); len.writeUInt16BE(data.length + 2); return Buffer.concat([Buffer.alloc(padding, 0xff), Buffer.from([0xff, m]), len, data]); };
  const sof = Buffer.from([8, 0x01, 0x2c, 0x01, 0x90, 3, 1, 0x11, 0, 2, 0x11, 0, 3, 0x11, 0]); // 높이 300, 너비 400
  return Buffer.concat([Buffer.from([0xff, 0xd8]), ...segments.map(([m, d]) => seg(m, d)), seg(0xc0, sof), Buffer.from([0xff, 0xd9])]);
}

test('inspectImage: JPEG 0xFF 채움 처리, 실제 C2PA 청크 · APP11 JUMBF만 hadC2pa (GD17)', () => {
  const textOnly = pngWith([['tEXt', Buffer.from('Comment\0jumb c2pa manifest mention', 'latin1')]]);
  assert.equal(S.inspectImage(textOnly).hadC2pa, false, 'tEXt 설명 글만으로는 C2PA가 아니다');
  assert.equal(S.inspectImage(pngWith([['caBX', Buffer.from('....jumb....c2pa', 'latin1')]])).hadC2pa, true);
  const padded = jpegWith([[0xe0, Buffer.from('JFIF\0')]], 3);
  const info = S.inspectImage(padded);
  assert.equal(info.width, 400);
  assert.equal(info.height, 300);
  assert.equal(info.hadC2pa, false);
  const app11 = Buffer.concat([Buffer.from('JP', 'latin1'), Buffer.from([0, 1, 0, 0, 0, 1]), Buffer.from([0, 0, 0, 40]), Buffer.from('jumb', 'latin1'), Buffer.from('....jumdc2pa', 'latin1')]);
  assert.equal(S.inspectImage(jpegWith([[0xeb, app11]], 2)).hadC2pa, true);
  const app1Text = jpegWith([[0xe1, Buffer.from('http://ns.adobe.com/xap/1.0/\0jumb c2pa', 'latin1')]]);
  assert.equal(S.inspectImage(app1Text).hadC2pa, false);
  // 길이 1인 세그먼트는 멈추고 크기 없음으로 거절(무한 반복 없음)
  const bad = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x01]), Buffer.alloc(40)]);
  assert.throws(() => S.inspectImage(bad), e => e.code === 'SHORTFORM_FILE_TYPE');
});

test('checkSourcePath: 조상 정션 · 링크는 막고 보통 파일은 허용, 관리 자리는 막는다 (CD2)', {skip: process.platform !== 'win32'}, () => {
  const {st, userData} = storeOf();
  const outside = tmp();
  fs.mkdirSync(path.join(outside, 'real'));
  const file = path.join(outside, 'real', 'a.png');
  fs.writeFileSync(file, 'x');
  assert.equal(st.checkSourcePath(file).toLowerCase(), file.toLowerCase());
  fs.symlinkSync(path.join(outside, 'real'), path.join(outside, 'jn'), 'junction');
  assert.throws(() => st.checkSourcePath(path.join(outside, 'jn', 'a.png')), e => e.code === 'FORBIDDEN_ASSET_SOURCE');
  const inside = path.join(userData, 'z.png');
  fs.writeFileSync(inside, 'x');
  assert.throws(() => st.checkSourcePath(inside), e => e.code === 'FORBIDDEN_ASSET_SOURCE');
  // 관리 자리로 가는 정션도 막힌다
  fs.symlinkSync(userData, path.join(outside, 'ud'), 'junction');
  assert.throws(() => st.checkSourcePath(path.join(outside, 'ud', 'z.png')), e => e.code === 'FORBIDDEN_ASSET_SOURCE');
});

test('bumpEpoch: 겹친 지우기 가운데 먼저 끝난 쪽이 다른 지우기 표시를 풀지 않는다 (CD8)', () => {
  const {st} = storeOf();
  const end1 = st.bumpEpoch(HASH, 'store', STORE);
  const end2 = st.bumpEpoch(HASH, 'store', STORE);
  assert.equal(st.isWiping(HASH, STORE), true);
  end1();
  end1();
  assert.equal(st.isWiping(HASH, STORE), true, '두 번째 지우기가 아직 진행 중');
  assert.throws(() => st.startWipeEpoch(HASH, STORE), e => e.code === 'SHORTFORM_WIPED');
  end2();
  assert.equal(st.isWiping(HASH, STORE), false);
  const endM = st.bumpEpoch(HASH, 'member');
  const endM2 = st.bumpEpoch(HASH, 'member');
  endM();
  assert.equal(st.isWiping(HASH, OTHER), true);
  endM2();
  assert.equal(st.isWiping(HASH, OTHER), false);
});

test('winlock: 요청 제한 시간 · 세대 태그 핸들 EBADF · EPIPE 무시 · dispose 정리 (GD13 · GD8 · CD4 · D4)', {skip: process.platform !== 'win32', timeout: 120000}, async () => {
  let stall = false;
  const lock = createWinLock({opTimeoutMs: 500, disposeTimeoutMs: 1000, hooks: {beforeSend: () => (stall ? 'stall' : undefined)}});
  try {
    assert.deepEqual(await lock.probe(), {ok: true});
    assert.equal(lock.workerGeneration(), 1);
    const dir = tmp();
    const p = await lock.openParent(dir);
    assert.equal(p.ok, true);
    assert.match(p.handle, /^1:\d+$/,'바깥 핸들은 「세대:번호」');
    assert.deepEqual(await lock.fstat('7'), {ok: false, code: 'EBADF'}, '세대 없는 번호는 워커로 보내지 않는다');
    stall = true;
    const t0 = Date.now();
    assert.deepEqual(await lock.fstat(p.handle), {ok: false, code: 'ETIMEDOUT'});
    assert.ok(Date.now() - t0 < 5000);
    stall = false;
    // 멈춘 워커는 바로 자리에서 빠지고 다음 요청은 새 워커(세대 2)로 이어진다
    let r;
    for (let i = 0; i < 20; i += 1) { r = await lock.probe(); if (r.ok) break; await new Promise(res => setTimeout(res, 100)); }
    assert.deepEqual(r, {ok: true});
    assert.equal(lock.workerGeneration(), 2);
    // 옛 세대 핸들은 새 워커의 다른 핸들에 닿지 않는다
    const q = await lock.openParent(dir);
    assert.match(q.handle, /^2:\d+$/);
    assert.equal(q.handle.split(':')[1], p.handle.split(':')[1], '워커 안 번호는 같아도 세대가 다르다');
    for (const op of ['fstat', 'readSha256AndSize']) assert.deepEqual(await lock[op](p.handle), {ok: false, code: 'EBADF'}, op);
    assert.deepEqual(await lock.writeBytesAndSync(p.handle, Buffer.from('x')), {ok: false, code: 'EBADF'});
    assert.deepEqual(await lock.createRelative(p.handle, 'a.bin'), {ok: false, code: 'EBADF'});
    assert.deepEqual(await lock.close(p.handle), {ok: true}, '옛 세대 close는 조용히 무시');
    assert.equal((await lock.fstat(q.handle)).ok, true, '새 세대 핸들은 그대로 산다');
    await lock.close(q.handle);
    const uncaught = [];
    const onErr = e => uncaught.push(e);
    process.on('uncaughtException', onErr);
    try {
      const t1 = Date.now();
      await lock.dispose();
      assert.ok(Date.now() - t1 < 4000);
      await lock.dispose(); // 이미 끝난 워커 · 없는 워커
      await new Promise(res => setTimeout(res, 200));
    } finally { process.off('uncaughtException', onErr); }
    assert.deepEqual(uncaught, []);
  } finally { await lock.dispose(); }
});

test('winlock: 명령 줄에는 짧은 부트스트랩만 싣고 C# 원문은 표준 입력으로 넘긴다 (CD5)', () => {
  assert.ok(PS_BOOTSTRAP.length <= 300, 'PowerShell 부트스트랩 ' + PS_BOOTSTRAP.length + '자');
  const cmdLine = WORKER_ARGS.join(' ');
  assert.ok(cmdLine.length < 1000, '명령 줄 ' + cmdLine.length + '자(32,767자 한도와 무관)');
  assert.ok(!/DllImport|NtCreateFile/.test(Buffer.from(WORKER_ARGS.at(-1), 'base64').toString('utf16le')), 'C# 원문이 명령 줄에 없다');
  assert.ok(PS_BOOTSTRAP.includes('[Console]::In.ReadLine()'));
  assert.ok(PS_BOOTSTRAP.includes('Add-Type -TypeDefinition $s'));
});

test('winlock: dispose 시간 초과 뒤에도 실제 종료(exit)를 기다리고, 시간 초과 · 오류 난 워커는 바로 자리에서 뺀다 (D4 · GD11)', {skip: process.platform !== 'win32', timeout: 120000}, async () => {
  const lock = createWinLock({opTimeoutMs: 400, disposeTimeoutMs: 300, hooks: {beforeSend: ({op}) => (op === 'closeAll' || op === 'ping' && stallPing ? 'stall' : undefined)}});
  let stallPing = false;
  try {
    assert.deepEqual(await lock.probe(), {ok: true});
    stallPing = true;
    assert.deepEqual(await lock.probe(), {ok: false, code: 'EXPORT_LOCK_UNSUPPORTED'}, 'ETIMEDOUT은 probe에서 미지원으로 보인다');
    stallPing = false;
    assert.deepEqual(await lock.probe(), {ok: true}, '시간 초과 직후 다음 요청은 곧바로 새 워커로 간다');
    assert.equal(lock.workerGeneration(), 2);
    const t0 = Date.now();
    await lock.dispose();
    assert.ok(Date.now() - t0 < 4000);
    assert.equal(lock.openCount(), 0);
  } finally { await lock.dispose(); }
});

test('winlock openParent: 260자를 넘는 경로도 열고 조상 정션을 문자열 분해로 본다 (D5)', {skip: process.platform !== 'win32', timeout: 120000}, async () => {
  const lock = createWinLock();
  try {
    const base = tmp();
    let deep = path.join(base, 'real');
    while (deep.length < 320) deep = path.join(deep, 'abcdefghijklmnopqrstuvwxyz0123456789');
    fs.mkdirSync(deep, {recursive: true});
    const ok = await lock.openParent(deep);
    assert.equal(ok.ok, true);
    assert.equal(ok.reparse, false);
    assert.ok(ok.finalPath.length > 260);
    const c = await lock.createRelative(ok.handle, 'a.bin');
    assert.equal(c.ok, true);
    assert.equal((await lock.writeBytesAndSync(c.handle, Buffer.from('hi'))).ok, true);
    await lock.close(c.handle);
    await lock.close(ok.handle);
    fs.symlinkSync(path.join(base, 'real'), path.join(base, 'jn'), 'junction');
    const viaJn = await lock.openParent(path.join(base, 'jn', path.relative(path.join(base, 'real'), deep)));
    assert.equal(viaJn.ok, true);
    assert.equal(viaJn.reparse, true, '긴 경로에서도 입력 경로의 조상 정션을 본다');
    await lock.close(viaJn.handle);
    assert.equal(lock.openCount(), 0);
  } finally { await lock.dispose(); }
});

test('winlock openParent: 보통 폴더는 reparse false, 조상 정션은 true, dev · ino 64비트가 node lstat과 같다 (GD9 · GD16)', {skip: process.platform !== 'win32', timeout: 120000}, async () => {
  const lock = createWinLock();
  try {
    const base = tmp();
    const real = path.join(base, 'real', 'inner');
    fs.mkdirSync(real, {recursive: true});
    const ok = await lock.openParent(real);
    assert.equal(ok.ok, true);
    assert.equal(ok.reparse, false);
    const st = fs.lstatSync(real, {bigint: true});
    assert.equal(S.sameDevIno({dev: String(st.dev), ino: String(st.ino)}, {dev: ok.dev, ino: ok.ino}), true, 'node lstat과 커널 핸들의 dev · ino가 그대로 같다');
    await lock.close(ok.handle);
    fs.symlinkSync(path.join(base, 'real'), path.join(base, 'jn'), 'junction');
    const viaJn = await lock.openParent(path.join(base, 'jn', 'inner'));
    assert.equal(viaJn.ok, true);
    assert.equal(viaJn.reparse, true, '입력 경로의 조상 정션을 본다');
    await lock.close(viaJn.handle);
    const self = await lock.openParent(path.join(base, 'jn'));
    assert.equal(self.ok, true);
    assert.equal(self.reparse, true);
    await lock.close(self.handle);
    const missing = await lock.openParent(path.join(base, 'nope'));
    assert.equal(missing.ok, false);
  } finally { await lock.dispose(); }
});

/* ── 2차 지적(GD1~GD10 · CD1~CD3 · D1~D3) 회귀 ── */
const IMG = 'abcd1234efgh5678ijkl'; // 자산 번호 꼴(20자)
const storePath = (userData, st, storeId, ...more) => path.join(userData, ...st.storeSegs(HASH, storeId, ...more));

test('trimStore: 1단계 회수(고아 스테이지) 뒤 용량을 다시 재서, 이미 충분하면 내보내지 않은 완성본을 지우지 않는다 (GD1 · D1)', async () => {
  const {st, userData} = storeOf({limits: {memberBytes: 4000}});
  const ids = ['gda00000001', 'gda00000002', 'gda00000003'];
  for (const id of ids) await seedRun(st, STORE, id, {'output.mp4': Buffer.alloc(400, 1)});
  // 저널 없는 고아 스테이지 3000바이트
  await st.writeAtomic([...st.runSegs(HASH, STORE, ids[0]), 'export-stage'], 'a.mp4', Buffer.alloc(3000, 2));
  const idx = st.emptyIndex();
  idx.runs = ids.map((id, i) => runRow(id, i + 1, {mp4Sha256: 'e'.repeat(64), manifestSha256: 'f'.repeat(64)}));
  await st.writeIndex(HASH, STORE, idx);
  const out = await st.enforceLimits(HASH, STORE, {neededBytes: 500});
  assert.deepEqual(out.dropped, [], '스테이지만 거둬도 충분하니 완성본은 그대로');
  assert.equal(out.full, false);
  assert.ok(!fs.existsSync(path.join(userData, ...st.runSegs(HASH, STORE, ids[0]), 'export-stage')));
});

test('exportedOnDisk: output.mp4 디스크 해시가 원장과 다르면 내보냄 완료로 먼저 지우지 않는다 (GD2)', async () => {
  const {st} = storeOf({limits: {keepRuns: 0}});
  const ids = ['gdb00000001', 'gdb00000002'];
  const man = 'm';
  await seedRun(st, STORE, ids[0], {'shortform-manifest.json': man, 'output.mp4': 'tampered'});
  await seedRun(st, STORE, ids[1], {'shortform-manifest.json': man, 'output.mp4': 'v'});
  const idx = st.emptyIndex();
  const pair = {mp4Sha256: sha('v'), manifestSha256: sha(man), exportedMp4Sha256: sha('v'), exportedManifestSha256: sha(man)};
  idx.runs = [runRow(ids[0], 1, pair), runRow(ids[1], 2, pair)];
  await st.writeIndex(HASH, STORE, idx);
  const out = await st.enforceLimits(HASH, STORE);
  assert.deepEqual(out.dropped, [ids[1]], '영상이 바뀐 run1은 최신 미내보냄으로 지키고 진짜 내보낸 run2를 거둔다');
});

test('enforceLimits 2패스: 이 가게의 미내보냄 완성본보다 다른 가게의 내보낸 실행 · 고아를 먼저 거둔다 (GD3)', async () => {
  const {st, userData} = storeOf({limits: {memberBytes: 5000}});
  const big = Buffer.alloc(1500, 3), man = Buffer.from('{"m":2}');
  // 이 가게: 오래된 미내보냄 완성본 A와 최신 미내보냄 B
  await seedRun(st, STORE, 'cura0000001', {'output.mp4': big});
  await seedRun(st, STORE, 'curb0000002', {'output.mp4': Buffer.alloc(10)});
  const i1 = st.emptyIndex();
  i1.runs = [runRow('cura0000001', 1, {mp4Sha256: 'a'.repeat(64), manifestSha256: 'b'.repeat(64)}), runRow('curb0000002', 2, {mp4Sha256: 'c'.repeat(64), manifestSha256: 'd'.repeat(64)})];
  await st.writeIndex(HASH, STORE, i1);
  // 다른 가게: 내보냄 완료 C, 원장에 없는 고아 실행 폴더 O
  await seedRun(st, OTHER, 'othc0000001', {'output.mp4': big, 'shortform-manifest.json': man});
  await seedRun(st, OTHER, 'otho0000009', {'output.mp4': Buffer.alloc(800)});
  const i2 = st.emptyIndex();
  i2.runs = [runRow('othc0000001', 1, {mp4Sha256: sha(big), manifestSha256: sha(man), exportedMp4Sha256: sha(big), exportedManifestSha256: sha(man)})];
  await st.writeIndex(HASH, OTHER, i2);
  const out = await st.enforceLimits(HASH, STORE, {canAccessStore: () => true, neededBytes: 1800});
  assert.deepEqual(out.dropped, ['othc0000001'], '다른 가게의 내보낸 실행부터');
  assert.equal(out.full, false);
  assert.ok(fs.existsSync(path.join(userData, ...st.runSegs(HASH, STORE, 'cura0000001'))), '이 가게 미내보냄 완성본은 남는다');
  assert.ok(!fs.existsSync(path.join(userData, ...st.runSegs(HASH, OTHER, 'otho0000009'))), '다른 가게 고아 실행 폴더도 거둔다');
  // 그래도 모자라면 2패스에서 이 가게의 미내보냄(가장 최근 것 제외)을 거둔다
  const more = await st.enforceLimits(HASH, STORE, {canAccessStore: () => true, neededBytes: 3900});
  assert.deepEqual(more.dropped, ['cura0000001']);
  assert.ok(fs.existsSync(path.join(userData, ...st.runSegs(HASH, STORE, 'curb0000002'))));
});

test('trimStore: 원장에 없는 고아 runs/<runId>/는 거두고, 잠금 · 미반영 저널 · 원장 없음이면 지키며 staging 저널은 안내로 옮긴다 (GD4 · D2 · CD1)', async () => {
  const {st, userData} = storeOf();
  // 원장 파일이 없으면 모든 실행이 고아로 보이니 건드리지 않는다
  await seedRun(st, STORE, 'orph0000001', {'output.mp4': 'x'});
  await st.enforceLimits(HASH, STORE);
  assert.ok(fs.existsSync(path.join(userData, ...st.runSegs(HASH, STORE, 'orph0000001'))));
  const idx = st.emptyIndex();
  idx.runs = [runRow('kept0000001', 1, {status: 'planned'})];
  await st.writeIndex(HASH, STORE, idx);
  await seedRun(st, STORE, 'kept0000001', {'plan.json': '{}'});
  await seedRun(st, STORE, 'lock0000001', {'output.mp4': 'x'});
  await seedRun(st, STORE, 'stag0000001', {'export-journal.json': JSON.stringify({phase: 'staging', mp4Path: path.join(os.tmpdir(), 'Out', 'z.mp4'), mp4Created: true, mp4Stat: {dev: '1', ino: '2'}})});
  await seedRun(st, STORE, 'live0000001', {'export-journal.json': JSON.stringify({phase: 'staging', mp4Path: path.join(os.tmpdir(), 'Out', 'y.mp4'), mp4Created: true})});
  await st.enforceLimits(HASH, STORE, {lockedRuns: new Set(['lock0000001']), liveJournal: runId => runId === 'live0000001'});
  const has = id => fs.existsSync(path.join(userData, ...st.runSegs(HASH, STORE, id)));
  assert.equal(has('orph0000001'), false, '고아 실행 폴더 회수');
  assert.equal(has('stag0000001'), false, 'staging 저널을 안내로 옮긴 뒤 회수');
  assert.equal(has('kept0000001'), true);
  assert.equal(has('lock0000001'), true, '잠금 쥔 실행은 지킨다');
  assert.equal(has('live0000001'), true, '미반영(진행 중) 저널은 지킨다');
  const after = await st.readIndex(HASH, STORE);
  assert.equal(after.unfinishedExportNotices.length, 1);
  assert.ok(after.unfinishedExportNotices[0].path.endsWith('z.mp4'));
});

test('orphanFiles: readIndex · writeIndex가 꼴을 검증하고, sweepOrphanAssets가 다시 지워 성공한 것만 뺀다(실패는 남긴다) (host deleteAsset 약속)', async () => {
  const userData = tmp();
  const {st} = storeOf({userData});
  const good = `mascots/${IMG}.png`, good2 = `audio/${IMG.replace('a', 'z')}.mp3`;
  const idx = st.emptyIndex();
  idx.orphanFiles = [good, good, good2, '../x.png', 'mascots/../../a.png', 'other/abcdefgh.png', `photos/${IMG}.exe`, 5];
  await st.writeIndex(HASH, STORE, idx);
  assert.deepEqual((await st.readIndex(HASH, STORE)).orphanFiles, [good, good2], '안전한 꼴만 · 겹침 없이');
  await st.writeAtomic(st.storeSegs(HASH, STORE, 'mascots'), `${IMG}.png`, 'p');
  await st.writeAtomic(st.storeSegs(HASH, STORE, 'audio'), `${IMG.replace('a', 'z')}.mp3`, 'a');
  // 첫 번째는 EBUSY로 실패
  const io = {...fsp, rm: async (p, o) => { if (String(p).endsWith('.png')) throw Object.assign(new Error('busy'), {code: 'EBUSY'}); return fsp.rm(p, o); }};
  const st2 = S.createShortformStore({userData, io});
  const r1 = await st2.sweepOrphanAssets(HASH, STORE);
  assert.equal(r1.changed, true);
  assert.deepEqual((await st.readIndex(HASH, STORE)).orphanFiles, [good], '실패한 것만 남는다');
  assert.ok(fs.existsSync(storePath(userData, st, STORE, 'mascots', `${IMG}.png`)));
  assert.ok(!fs.existsSync(storePath(userData, st, STORE, 'audio', `${IMG.replace('a', 'z')}.mp3`)));
  const r2 = await st.sweepOrphanAssets(HASH, STORE);
  assert.equal(r2.changed, true);
  assert.deepEqual((await st.readIndex(HASH, STORE)).orphanFiles, []);
  assert.ok(!fs.existsSync(storePath(userData, st, STORE, 'mascots', `${IMG}.png`)));
  assert.deepEqual(await st.sweepOrphanAssets(HASH, STORE), {changed: false, removed: 0});
  // 원장 쓰기 ENOSPC는 던지지 않고 changed:false
  const i3 = await st.readIndex(HASH, STORE);
  i3.orphanFiles = [good];
  await st.writeIndex(HASH, STORE, i3);
  const st3 = S.createShortformStore({userData, hooks: {beforeIndexWrite: () => 'ENOSPC'}});
  assert.equal((await st3.sweepOrphanAssets(HASH, STORE)).changed, false);
});

test('sweepOrphanAssets: work-import-* 잔재 · 원장에 없는 자산 · 임시 파일을 지우되, 다른 활성 변이가 있으면 건너뛴다 (CD1 · 반입 보호)', async () => {
  const {st, userData} = storeOf();
  const live = 'live0000aaaa', dead = 'dead0000bbbb';
  const idx = st.emptyIndex();
  idx.assets = [{assetId: live, kind: 'mascot', ext: 'png', sha256: 'a'.repeat(64)}];
  await st.writeIndex(HASH, STORE, idx);
  await st.writeAtomic(st.storeSegs(HASH, STORE, 'mascots'), `${live}.png`, 'l');
  await st.writeAtomic(st.storeSegs(HASH, STORE, 'mascots'), `${dead}.png`, 'd');
  await st.writeAtomic(st.storeSegs(HASH, STORE, 'photos'), `.${dead}.jpg.${crypto.randomUUID()}.tmp`, 't');
  await st.writeAtomic(st.storeSegs(HASH, STORE, 'photos'), 'keep-me.txt', 'k');
  await st.writeAtomic(st.storeSegs(HASH, STORE, 'work-import-0123456789abcdef0123'), 'src.png', 's');
  const work = storePath(userData, st, STORE, 'work-import-0123456789abcdef0123');
  // 호출자(자기 자신) + 진행 중인 반입 하나 = 2 > selfCount 1 → 건너뛴다
  const me = st.beginMutation(HASH, STORE, 'snapshot');
  const other = st.beginMutation(HASH, STORE, 'saveAsset');
  await st.line(HASH, () => st.sweepOrphanAssets(HASH, STORE));
  assert.ok(fs.existsSync(work), '진행 중인 반입 폴더는 남는다');
  assert.ok(fs.existsSync(storePath(userData, st, STORE, 'mascots', `${dead}.png`)));
  other();
  const r = await st.line(HASH, () => st.sweepOrphanAssets(HASH, STORE));
  me();
  assert.ok(!fs.existsSync(work), '강제 종료 잔재 work-import 폴더를 지운다');
  assert.ok(!fs.existsSync(storePath(userData, st, STORE, 'mascots', `${dead}.png`)), '원장에 없는 자산 파일');
  assert.ok(fs.existsSync(storePath(userData, st, STORE, 'mascots', `${live}.png`)), '원장의 자산은 지킨다');
  assert.deepEqual(fs.readdirSync(storePath(userData, st, STORE, 'photos')), ['keep-me.txt'], '임시 파일은 지우고 모르는 이름은 건드리지 않는다');
  assert.equal(r.removed, 3);
  // enforceLimits도 1단계에서 같은 청소를 한다
  await st.writeAtomic(st.storeSegs(HASH, STORE, 'work-import-ffffffffffffffffffff'), 'src.png', 's');
  await st.enforceLimits(HASH, STORE);
  assert.ok(!fs.existsSync(storePath(userData, st, STORE, 'work-import-ffffffffffffffffffff')));
});

test('listStores · listRunDirs: readdir의 ENOENT만 빈 목록, EACCES · EIO는 STORAGE로 전파 (GD6)', async () => {
  const userData = tmp();
  const {st} = storeOf({userData});
  await seedRun(st, STORE, 'rdr00000001', {'a.txt': 'x'});
  for (const code of ['EACCES', 'EIO']) {
    const io = {...fsp, readdir: async (p, o) => { if (/company|runs/.test(path.basename(String(p)))) throw Object.assign(new Error(code), {code}); return fsp.readdir(p, o); }};
    const s2 = S.createShortformStore({userData, io});
    await assert.rejects(s2.listStores(HASH), e => e.code === 'STORAGE', code);
    await assert.rejects(s2.listRunDirs(HASH, STORE), e => e.code === 'STORAGE', code);
  }
  const io = {...fsp, readdir: async () => { throw Object.assign(new Error('x'), {code: 'ENOENT'}); }};
  const s3 = S.createShortformStore({userData, io});
  assert.deepEqual(await s3.listStores(HASH), []);
  assert.deepEqual(await s3.listRunDirs(HASH, STORE), []);
});

test('managedRoots: 저장소 목록을 못 읽어도 두 관리 폴더를 늘 포함한다 (GD7)', () => {
  const repoRoot = tmp();
  const syncIo = {...fs, realpathSync: fs.realpathSync, readdirSync: () => { throw Object.assign(new Error('x'), {code: 'EACCES'}); }};
  const {st} = storeOf({repoRoot, syncIo});
  const roots = st.managedRoots().map(r => r.toLowerCase());
  for (const n of ['docs', 'tools']) assert.ok(roots.includes(path.join(repoRoot, n).toLowerCase()), n);
  assert.equal(st.checkExportDir(path.join(repoRoot, 'docs', 'x')), false);
});

test('readJournal: committed는 두 해시 · committedAt이 모두 있어야 유효하고 아니면 broken (GD9)', async () => {
  const {st} = storeOf();
  const runId = 'cmt00000001';
  const good = {phase: 'committed', committedAt: 5, mp4Sha256: 'a'.repeat(64), manifestSha256: 'b'.repeat(64)};
  for (const bad of [{...good, mp4Sha256: undefined}, {...good, manifestSha256: 'xyz'}, {...good, committedAt: null}, {...good, committedAt: 'now'}, {...good, mp4Sha256: 'A'.repeat(64)}]) {
    await seedRun(st, STORE, runId, {'export-journal.json': JSON.stringify(bad)});
    assert.deepEqual(await st.readJournal(HASH, STORE, runId), {broken: true}, JSON.stringify(bad));
  }
  await seedRun(st, STORE, runId, {'export-journal.json': JSON.stringify(good)});
  assert.equal((await st.readJournal(HASH, STORE, runId)).phase, 'committed');
  // staging은 해시가 없어도 된다
  await seedRun(st, STORE, runId, {'export-journal.json': JSON.stringify({phase: 'staging'})});
  assert.equal((await st.readJournal(HASH, STORE, runId)).phase, 'staging');
});

test('readIndex: countedRunIds는 5000건을 넘어도 자르지 않고 꼴 검증 · 겹침 제거만 (GD10)', async () => {
  const {st} = storeOf();
  const idx = st.emptyIndex();
  for (let i = 0; i < 5200; i += 1) idx.countedRunIds.push('c' + String(i).padStart(10, '0'));
  idx.countedRunIds.push('c0000000001', 'BAD!', 7);
  await st.writeIndex(HASH, STORE, idx);
  const got = (await st.readIndex(HASH, STORE)).countedRunIds;
  assert.equal(got.length, 5200);
  assert.equal(got[0], 'c0000000000');
  assert.equal(st.recordExported(await st.readIndex(HASH, STORE), {runId: 'c0000000000', at: 1}), false, '오래된 실행도 다시 세지 않는다');
});

test('enforceLimits: 다른 가게의 깨진 원장(BROKEN) · 저장 오류(STORAGE)는 그 가게만 건너뛰고 계속한다 (CD3)', async () => {
  const userData = tmp();
  const {st} = storeOf({userData, limits: {memberBytes: 3000}});
  const THIRD = 'd'.repeat(16);
  const big = Buffer.alloc(1500, 4), man = Buffer.from('{"m":3}');
  // OTHER: 깨진 원장
  await st.writeAtomic(st.storeSegs(HASH, OTHER), 'index.json', '{broken');
  await seedRun(st, OTHER, 'brk00000001', {'output.mp4': big});
  // THIRD: 내보냄 완료 실행
  await seedRun(st, THIRD, 'thr00000001', {'output.mp4': big, 'shortform-manifest.json': man});
  const i3 = st.emptyIndex();
  i3.runs = [runRow('thr00000001', 1, {mp4Sha256: sha(big), manifestSha256: sha(man), exportedMp4Sha256: sha(big), exportedManifestSha256: sha(man)})];
  await st.writeIndex(HASH, THIRD, i3);
  const out = await st.enforceLimits(HASH, STORE, {canAccessStore: () => true, neededBytes: 500});
  assert.deepEqual(out.dropped, ['thr00000001'], '깨진 가게를 건너뛰고 다음 가게에서 회수한다');
  // 이 가게 자신의 깨진 원장은 그대로 던진다
  await st.writeAtomic(st.storeSegs(HASH, STORE), 'index.json', '{broken');
  await assert.rejects(st.enforceLimits(HASH, STORE), e => e.code === 'BROKEN');
});

test('r6 GB2 · GB3 · GB7: 다른 가게 정리 fail-closed, 수집 중 영상 저널 유지', async () => {
  const userData = tmp();
  const {st} = storeOf({userData, limits: {memberBytes: 1000}});
  await st.writeIndex(HASH, OTHER, st.emptyIndex());
  await seedRun(st, OTHER, 'orp00000001', {'output.mp4': Buffer.alloc(1500)});
  const orphan = path.join(userData, ...st.runSegs(HASH, OTHER, 'orp00000001'));
  await st.enforceLimits(HASH, STORE, {neededBytes: 500});
  assert.ok(fs.existsSync(orphan));
  let n = 0;
  await st.enforceLimits(HASH, STORE, {neededBytes: 500, canAccessStore: async sid => sid !== OTHER || ++n === 1});
  assert.ok(fs.existsSync(orphan));
  const runId = 'v'.repeat(12), out = path.join(userData, 'out');
  await seedRun(st, STORE, runId, {'export-journal.json': JSON.stringify({phase: 'staging', mp4Path: path.join(out, 'a.mp4'), mp4Created: true, mp4Stat: {dev: '1', ino: '2'}}), 'draft-export-journal.json': '{}'});
  const io = {...fsp, open: async (p, ...a) => { if (String(p).endsWith('draft-export-journal.json')) throw Object.assign(new Error('busy'), {code: 'EBUSY'}); return fsp.open(p, ...a); }};
  await assert.rejects(S.createShortformStore({userData, io}).recoverAllJournalsLocked(HASH, STORE, runId, {collect: [], clearImmutable: null}));
  assert.ok(fs.existsSync(path.join(userData, ...st.runSegs(HASH, STORE, runId), 'export-journal.json')));
});

test('classifyCandidates: 정규화 경로로 겹침을 없애되 나중 항목(최신 stat)이 이기고, created:true를 나중 created:false가 덮지 못한다 (D3)', async () => {
  const p = path.join(os.tmpdir(), 'Out', 'c.mp4');
  const alias = path.join(os.tmpdir(), 'Out', 'sub', '..', 'c.mp4');
  const stat = {dev: 11n, ino: 22n, isFile: () => true, isSymbolicLink: () => false};
  const {st} = storeOf({hooks: {lstatExternal: async () => stat}});
  const a = await st.classifyCandidates([{path: p, created: true, stat: {dev: '11', ino: '99'}}, {path: alias, created: true, stat: {dev: '11', ino: '22'}}]);
  assert.equal(a.length, 1);
  assert.equal(a[0].classification, 'confirmed_incomplete_artifact', '나중 항목의 최신 stat으로 판정');
  const b = await st.classifyCandidates([{path: p, created: true, stat: {dev: '11', ino: '22'}}, {path: alias, created: false, stat: null}]);
  assert.equal(b.length, 1);
  assert.equal(b[0].classification, 'confirmed_incomplete_artifact', 'created:true가 남는다');
  const c = await st.classifyCandidates([{path: p, created: false, stat: null}, {path: alias, created: true, stat: {dev: '11', ino: '22'}}]);
  assert.equal(c[0].classification, 'confirmed_incomplete_artifact', '나중 created:true는 created:false를 바꾼다');
});

test('drainAllMutations: 모든 회원 · 가게의 활성 변이를 기다리고, timeoutMs가 지나면 false', async () => {
  const {st} = storeOf();
  assert.equal(await st.drainAllMutations(), true);
  const r1 = st.beginMutation(HASH, STORE, 'a');
  const r2 = st.beginMutation('f'.repeat(16), OTHER, 'b');
  assert.equal(await st.drainAllMutations(50), false);
  assert.equal(await st.drainAllMutations({timeoutMs: 20}), false);
  let done = false;
  const p = st.drainAllMutations().then(v => { done = v; });
  r1();
  await new Promise(res => setTimeout(res, 20));
  assert.equal(done, false, '다른 회원의 변이가 남아 있다');
  r2();
  await p;
  assert.equal(done, true);
});
