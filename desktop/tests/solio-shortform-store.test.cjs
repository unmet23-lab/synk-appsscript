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
  const lock = createWinLock({opTimeoutMs: 2500, disposeTimeoutMs: 2000, hooks: {beforeSend: () => (stall ? 'stall' : undefined)}});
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
    assert.ok(Date.now() - t0 < 10000);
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
      assert.ok(Date.now() - t1 < 10000);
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
  const lock = createWinLock({opTimeoutMs: 2500, disposeTimeoutMs: 1000, hooks: {beforeSend: ({op}) => (op === 'closeAll' || op === 'ping' && stallPing ? 'stall' : undefined)}});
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
    assert.ok(Date.now() - t0 < 10000);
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

/* ── 잠금 안내 자동 해제 · 사용자 닫기 ── */
const NOTICE_HEX = /^[a-f0-9]{16}$/;
async function seedNotices(st, rows, extra = {}) {
  const idx = st.emptyIndex();
  idx.rev = 7;
  idx.unfinishedExportNotices = rows;
  Object.assign(idx, extra);
  await st.writeIndex(HASH, STORE, idx);
}

test('noticeIdOf · classifyCandidates: 경로 번호는 정규화한 경로의 16자 소문자 16진수이고, 보존 항목에는 그 행의 인스턴스 번호가 실린다', async () => {
  const {st} = storeOf();
  const dir = tmp(), file = path.join(dir, 'a.mp4');
  fs.writeFileSync(file, 'x');
  const l = fs.lstatSync(file, {bigint: true});
  const id = S.noticeIdOf(file);
  assert.match(id, NOTICE_HEX);
  assert.equal(st.noticeIdOf(file), id);
  const raw = dir + path.sep + '.' + path.sep + 'a.mp4';
  assert.notEqual(raw, file, '정규화하지 않은 문자열 그대로 넘긴다');
  assert.equal(S.noticeIdOf(raw), id, '같은 자리는 같은 번호');
  const expectedKey = process.platform === 'win32' ? path.resolve(file).toLowerCase() : path.resolve(file);
  assert.equal(id, sha('shortform-notice:' + expectedKey).slice(0, 16));
  if (process.platform === 'win32') assert.equal(S.noticeIdOf(file.toUpperCase()), id);
  assert.notEqual(S.noticeIdOf(path.join(dir, 'b.mp4')), id);
  const inc = {path: file, created: true, stat: {dev: String(l.dev), ino: String(l.ino)}};
  const out = await st.classifyCandidates([inc, {path: path.join(dir, 'other.mp4'), created: true, stat: {dev: '1', ino: '2'}}]);
  assert.deepEqual(out.map(x => [x.classification, x.noticeId]), [['confirmed_incomplete_artifact', S.noticeIdOf(inc)]], '없는 파일은 안내하지 않는다');
  assert.match(S.noticeIdOf(inc), NOTICE_HEX);
  const doneRow = {path: file, created: true, completed: true, lockMayRemain: true, stat: {dev: String(l.dev), ino: String(l.ino)}};
  const done = await st.classifyCandidates([doneRow]);
  assert.deepEqual(done.map(x => [x.classification, x.noticeId]), [['exported_completed_lock_pending', S.noticeIdOf(doneRow)]]);
  assert.notEqual(S.noticeIdOf(doneRow), S.noticeIdOf(inc), '같은 경로라도 다른 기록이면 번호가 다르다');
  // 원장에 실린 온전한 번호는 그대로 쓴다
  const kept = await st.classifyCandidates([{...doneRow, noticeId: 'a1b2c3d4e5f60718'}]);
  assert.equal(kept[0].noticeId, 'a1b2c3d4e5f60718');
});

test('mergeNotices: 부모 폴더 칸(parentDev · parentIno)이 온전하면 안내 행에 함께 남기고, 옛 { dev, ino } 행도 그대로 읽는다', () => {
  const {st} = storeOf();
  const idx = st.emptyIndex();
  st.mergeNotices(idx, [{path: '/m/a.mp4', created: true, stat: {dev: '5', ino: '6', parentDev: '5', parentIno: '9'}, lockMayRemain: true, completed: true},
    {path: '/m/b.mp4', created: true, stat: {dev: '5', ino: '7', parentDev: 'x', parentIno: -1}}, {path: '/m/c.mp4', created: true, stat: {dev: '5', ino: '8'}}]);
  assert.deepEqual(idx.unfinishedExportNotices.map(n => n.stat), [{dev: '5', ino: '6', parentDev: '5', parentIno: '9'}, {dev: '5', ino: '7'}, {dev: '5', ino: '8'}]);
});

test('reconcileLockNotices: 잠금이 풀린 완성본 안내는 지우고, 미완성 안내는 잠금 표시만 떼며, 같은 폴더에서 사라진 완성본만 지우고 나머지는 남긴다(rev 불변)', async () => {
  const {st} = storeOf();
  const row = (name, extra = {}) => ({path: '/m/' + name, created: true, stat: {dev: '5', ino: String(name.length), parentDev: '5', parentIno: '9'}, at: 1, lockMayRemain: true, lockCode: 'VOLUME_MISSING', ...extra});
  await seedNotices(st, [
    row('done-unlocked.mp4', {completed: true}),
    row('inc-unlocked.mp4'),
    row('done-locked.mp4', {completed: true}),
    row('done-missing.mp4', {completed: true}),
    row('done-mismatch.mp4', {completed: true}),
    row('done-other-dir.mp4', {completed: true}),
    row('done-no-parent.mp4', {completed: true, stat: {dev: '5', ino: '1'}}),
    row('inc-missing.mp4'),
    row('done-error.mp4', {completed: true}),
    row('done-throw.mp4', {completed: true}),
    row('done-eloop.mp4', {completed: true}),
    {path: '/m/plain.mp4', created: true, stat: {dev: '5', ino: '2'}, at: 1},
  ], {pendingUnlocks: [{path: '/m/p.mp4', stat: {dev: '5', ino: '3', ctimeSec: '1', ctimeNsec: '2'}}]});
  const asked = [];
  const answers = {
    'done-unlocked.mp4': {ok: true, state: 'unlocked'}, 'inc-unlocked.mp4': {ok: true, state: 'unlocked'}, 'done-locked.mp4': {ok: true, state: 'locked'},
    'done-missing.mp4': {ok: true, state: 'missing', parentDev: '5', parentIno: '9'}, 'done-mismatch.mp4': {ok: true, state: 'mismatch', parentDev: '5', parentIno: '9'},
    'done-other-dir.mp4': {ok: true, state: 'missing', parentDev: '5', parentIno: '10'}, 'done-no-parent.mp4': {ok: true, state: 'missing', parentDev: '5', parentIno: '9'},
    'inc-missing.mp4': {ok: true, state: 'missing', parentDev: '5', parentIno: '9'}, 'done-error.mp4': {ok: false, code: 'EACCES'}, 'done-eloop.mp4': {ok: false, code: 'ELOOP'},
  };
  const isImmutable = async (p, stat) => { asked.push([path.basename(p), stat]); if (p.endsWith('done-throw.mp4')) throw new Error('boom'); return answers[path.basename(p)]; };
  let authorized = 0;
  const r = await st.line(HASH, () => st.reconcileLockNotices(HASH, STORE, {isImmutable, authorize: async () => { authorized += 1; }}));
  assert.equal(r.changed, true);
  assert.equal(r.cleared, 4);
  assert.equal(asked.length, 11, '잠금 표시가 없는 행은 묻지 않는다');
  assert.equal(authorized, 12, '조회마다, 그리고 원장을 쓰기 직전에 권한을 다시 본다');
  assert.deepEqual(asked[0][1], {dev: '5', ino: String('done-unlocked.mp4'.length), parentDev: '5', parentIno: '9'});
  const idx = await st.readIndex(HASH, STORE);
  assert.equal(idx.rev, 7, '판본을 올리지 않는다');
  assert.deepEqual(idx.pendingUnlocks.map(u => u.path), ['/m/p.mp4'], '잠금 해제 대기는 건드리지 않는다');
  const left = Object.fromEntries(idx.unfinishedExportNotices.map(n => [path.basename(n.path), n]));
  assert.deepEqual(Object.keys(left).sort(), ['done-eloop.mp4', 'done-error.mp4', 'done-locked.mp4', 'done-no-parent.mp4', 'done-other-dir.mp4', 'done-throw.mp4', 'inc-missing.mp4', 'inc-unlocked.mp4', 'plain.mp4']);
  assert.equal(left['inc-unlocked.mp4'].lockMayRemain, undefined, '미완성 행은 잠금 표시만 뗀다');
  assert.equal(left['inc-unlocked.mp4'].lockCode, undefined);
  assert.equal(left['inc-unlocked.mp4'].created, true, '미완성 안내는 남긴다');
  for (const k of ['done-locked.mp4', 'done-other-dir.mp4', 'done-no-parent.mp4', 'inc-missing.mp4', 'done-error.mp4', 'done-throw.mp4', 'done-eloop.mp4']) assert.equal(left[k].lockMayRemain, true, k + ': 확인하지 못하면 그대로 둔다');
  // 바뀐 것이 없으면 원장을 쓰지 않는다
  const again = await st.line(HASH, () => st.reconcileLockNotices(HASH, STORE, {isImmutable: async () => ({ok: true, state: 'locked'})}));
  assert.deepEqual(again, {changed: false, cleared: 0});
  // 조회 함수가 없으면 아무것도 하지 않는다
  assert.deepEqual(await st.reconcileLockNotices(HASH, STORE, {}), {changed: false, cleared: 0});
});

test('reconcileLockNotices: 기본 조회 함수(isImmutable 옵션)를 쓰고, guard가 던지면 원장을 쓰지 않는다', async () => {
  let calls = 0;
  const {st} = storeOf({isImmutable: async () => { calls += 1; return {ok: true, state: 'unlocked'}; }});
  await seedNotices(st, [{path: '/m/a.mp4', created: true, completed: true, lockMayRemain: true, stat: {dev: '1', ino: '2'}, at: 1}]);
  await assert.rejects(st.reconcileLockNotices(HASH, STORE, {guard: () => { throw Object.assign(new Error('x'), {code: 'AUTH_CHANGED'}); }}), e => e.code === 'AUTH_CHANGED');
  assert.equal((await st.readIndex(HASH, STORE)).unfinishedExportNotices.length, 1);
  const r = await st.reconcileLockNotices(HASH, STORE);
  assert.equal(r.cleared, 1); assert.equal(calls, 1);
  assert.equal((await st.readIndex(HASH, STORE)).unfinishedExportNotices.length, 0);
});

test('dismissNoticeLocked: 안내 번호가 같은 행만 빼고, 잠금 해제 대기 · 판본은 그대로이며, 가게 폴더가 없으면 만들지 않는다', async () => {
  const {st, userData} = storeOf();
  const fresh = await st.dismissNoticeLocked(HASH, STORE, '0123456789abcdef');
  assert.deepEqual(fresh, {ok: true, dismissed: false});
  assert.equal(fs.existsSync(path.join(userData, ...st.storeSegs(HASH, STORE))), false, '폴더를 새로 만들지 않는다');
  await seedNotices(st, [{path: '/m/a.mp4', created: true, at: 1}, {path: '/m/b.mp4', created: true, at: 1, lockMayRemain: true, completed: true, stat: {dev: '1', ino: '2'}}],
    {pendingUnlocks: [{path: '/m/b.mp4', stat: {dev: '1', ino: '2', ctimeSec: '1', ctimeNsec: '2'}}]});
  const remembered = [];
  const bId = S.noticeIdOf((await st.readIndex(HASH, STORE)).unfinishedExportNotices[1]);
  const r = await st.line(HASH, () => st.dismissNoticeLocked(HASH, STORE, bId, {remember: (idx, res) => { remembered.push(res); st.requestPut(idx, 'dismissNotice/req-00000001', res); }}));
  assert.deepEqual(r, {ok: true, dismissed: true});
  const idx = await st.readIndex(HASH, STORE);
  assert.deepEqual(idx.unfinishedExportNotices.map(n => n.path), ['/m/a.mp4']);
  assert.deepEqual(idx.pendingUnlocks.map(u => u.path), ['/m/b.mp4'], '드라이브가 다시 연결되면 저절로 풀 기록은 남긴다');
  assert.equal(idx.rev, 7, '지우기 확인 열쇠를 무효로 하지 않는다');
  assert.deepEqual(remembered, [{ok: true, dismissed: true}]);
  assert.deepEqual(st.requestGet(idx, 'dismissNotice/req-00000001').result, {ok: true, dismissed: true}, '같은 원장 쓰기에 멱등 답을 남긴다');
  assert.deepEqual(await st.dismissNoticeLocked(HASH, STORE, bId), {ok: true, dismissed: false}, '이미 닫았으면 false');
});

test('requestPut: 16KB를 넘어 핵심만 남겨도 dismissed · reason은 지킨다', () => {
  const {st} = storeOf();
  const idx = st.emptyIndex();
  st.requestPut(idx, 'k', {ok: false, code: 'EXPORT_INCOMPLETE', reason: 'EXPORT_VOLUME_UNSUPPORTED', dismissed: false, run: {big: 'x'.repeat(20000)}});
  assert.deepEqual(st.requestGet(idx, 'k').result, {ok: false, code: 'EXPORT_INCOMPLETE', reason: 'EXPORT_VOLUME_UNSUPPORTED', dismissed: false});
});

/* ── 1차 교차 검수 회귀(GA1 · GA2 · GA3 · GA5 · GA6 · GA7) ── */
const fakeStat = (dev, ino, {file = true, link = false, dir = !file && !link} = {}) => ({dev: BigInt(dev), ino: BigInt(ino), isFile: () => file, isSymbolicLink: () => link, isDirectory: () => dir});
const errOf = code => Object.assign(new Error(code), {code});
/* 경로별 답: 오류 코드 글자(던짐) · stat 객체 · 함수(부를 때마다 그 답: 조회 사이 바뀜 흉내). 없으면 ENOENT */
function lstatMap(map) {
  return async p => {
    let v = map.get(p);
    if (typeof v === 'function') v = v();
    if (v === undefined) throw errOf('ENOENT');
    if (typeof v === 'string') throw errOf(v);
    return v;
  };
}

test('GA1 · GA2: 완성본 안내는 같은 볼륨 같은 폴더에서 없어졌을 때만 숨기고, 드라이브 분리 · 다른 폴더 · 조회 오류면 exported_completed_lock_pending으로 남긴다', async () => {
  const dir = path.join(os.tmpdir(), 'sf-ga1-vol'), file = path.join(dir, 'done.mp4');
  const full = {dev: '5', ino: '6', parentDev: '5', parentIno: '9'};
  const row = stat => ({path: file, created: true, completed: true, lockMayRemain: true, lockCode: 'VOLUME_MISSING', ...(stat === undefined ? {} : {stat})});
  const run = async (answers, stat) => {
    const {st} = storeOf({hooks: {lstatExternal: lstatMap(new Map(answers))}});
    return st.classifyCandidates([row(stat)]);
  };
  const kept = out => out.length === 1 && out[0].classification === 'exported_completed_lock_pending' && out[0].lockMayRemain === true && out[0].suggestedName === undefined;
  // 외장 드라이브 분리: 부모 폴더도 없다
  assert.ok(kept(await run([], full)), '부모 폴더가 없으면 남긴다');
  // 같은 이름 자리에 다른 볼륨 · 다른 폴더
  assert.ok(kept(await run([[dir, fakeStat(7, 9, {file: false})]], full)), '다른 볼륨');
  assert.ok(kept(await run([[dir, fakeStat(5, 10, {file: false})]], full)), '다른 폴더');
  // 부모 조회 오류도 남긴다
  assert.ok(kept(await run([[dir, 'EACCES']], full)), '부모 조회 오류');
  // 같은 볼륨 같은 폴더에서 없어졌으면 숨긴다
  assert.deepEqual(await run([[dir, fakeStat(5, 9, {file: false})]], full), []);
  // parentDev만 있고 parentIno가 없으면 폴더를 확인할 수 없으니 남긴다
  assert.ok(kept(await run([[dir, fakeStat(5, 9, {file: false})]], {dev: '5', ino: '6', parentDev: '5'})), 'parentIno 없음');
  // GA9: 부모 칸이 없는 옛 기록 · 식별값 없는 기록은 원래 폴더를 확인할 수 없으니 부모가 살아 있어도 남긴다(fail-closed)
  assert.ok(kept(await run([[dir, fakeStat(5, 1, {file: false})]], {dev: '5', ino: '6'})), '옛 기록 · 같은 볼륨');
  assert.ok(kept(await run([[dir, fakeStat(8, 1, {file: false})]], {dev: '5', ino: '6'})), '옛 기록 · 다른 볼륨');
  assert.ok(kept(await run([[dir, fakeStat(5, 9, {file: false})]], null)), '식별값 없음 · 부모 있음');
  assert.ok(kept(await run([], null)), '식별값 없음 · 부모 없음');
  // 부모 자리가 링크면 원래 폴더라고 보지 않는다
  assert.ok(kept(await run([[dir, fakeStat(5, 9, {file: false, link: true})]], full)), '부모가 링크');
  // 파일 조회 자체가 권한 · 입출력 오류면 소유 미확인으로 바꾸지 않고 완성본 잠금 안내로 남긴다
  for (const code of ['EACCES', 'EIO', 'EPERM']) {
    const out = await run([[file, code], [dir, fakeStat(5, 9, {file: false})]], full);
    assert.ok(kept(out), code + JSON.stringify(out));
    assert.equal(out[0].unlockPendingReason, 'VOLUME_MISSING');
  }
  // 미완성 행은 그대로: ENOENT면 숨기고, 조회 오류면 소유 미확인 + 다시 저장 이름
  const {st} = storeOf({hooks: {lstatExternal: lstatMap(new Map([[file, 'EIO']]))}});
  const inc = await st.classifyCandidates([{path: file, created: true, lockMayRemain: true, stat: full}]);
  assert.deepEqual(inc.map(x => [x.classification, x.suggestedName, x.lockMayRemain]), [['ownership_unconfirmed', 'done-다시저장.mp4', true]]);
});

test('GA4 · A3: classifyCandidates의 rowStats는 돌려준 행마다 그 행을 만든 원본 후보의 stat을 1:1로 묶고, 행 객체에는 칸을 달지 않는다', async () => {
  const dir = path.join(os.tmpdir(), 'sf-rowstats'), a = path.join(dir, 'a.mp4'), b = path.join(dir, 'b.mp4');
  const {st} = storeOf({hooks: {lstatExternal: lstatMap(new Map([[a, fakeStat(5, 6)], [b, 'EIO']]))}});
  const sa = {dev: '5', ino: '6'}, sb = {dev: '7', ino: '8', parentDev: '7', parentIno: '1'};
  const rowStats = new WeakMap();
  const out = await st.classifyCandidates([{path: a, created: true, stat: sa}, {path: b, created: true, completed: true, lockMayRemain: true, stat: sb}], {rowStats});
  assert.equal(out.length, 2);
  assert.equal(rowStats.get(out[0]), sa);
  assert.equal(rowStats.get(out[1]), sb);
  for (const r of out) assert.equal(Object.keys(r).includes('stat'), false);
  // 옵션 없이 불러도 같은 행을 돌려준다
  assert.deepEqual(await st.classifyCandidates([{path: a, created: true, stat: sa}]), [out[0]]);
});

test('GA7: 미완성 파일 자리가 같은 볼륨의 다른 파일 · 링크 · 폴더로 바뀌었으면 잠금 안내를 달지 않고, 다른 볼륨(재연결)이면 안내를 남긴다', async () => {
  const dir = path.join(os.tmpdir(), 'sf-ga7'), file = path.join(dir, 'half.mp4');
  const cand = {path: file, created: true, lockMayRemain: true, lockCode: 'EIO', stat: {dev: '5', ino: '6', parentDev: '5', parentIno: '9'}};
  const one = async stat => { const {st} = storeOf({hooks: {lstatExternal: lstatMap(new Map([[file, stat], [dir, fakeStat(5, 9, {file: false})]]))}}); return (await st.classifyCandidates([cand]))[0]; };
  for (const [name, s] of [['다른 파일', fakeStat(5, 7)], ['링크', fakeStat(5, 6, {link: true})], ['폴더', fakeStat(5, 6, {file: false})]]) {
    const r = await one(s);
    assert.deepEqual([r.classification, r.lockMayRemain, r.unlockPendingReason], ['ownership_unconfirmed', undefined, undefined], name);
  }
  const same = await one(fakeStat(5, 6));
  assert.deepEqual([same.classification, same.lockMayRemain, same.unlockPendingReason], ['confirmed_incomplete_artifact', true, 'EIO']);
  const remounted = await one(fakeStat(9, 7));
  assert.deepEqual([remounted.classification, remounted.lockMayRemain], ['ownership_unconfirmed', true], '다른 볼륨이면 확인할 수 없으니 남긴다');
  // 식별값을 모르는 후보도 그대로 남긴다
  const {st} = storeOf({hooks: {lstatExternal: lstatMap(new Map([[file, fakeStat(5, 7)], [dir, fakeStat(5, 9, {file: false})]]))}});
  assert.equal((await st.classifyCandidates([{...cand, stat: null}]))[0].lockMayRemain, true);
  // GA2: 부모 칸이 없는 후보는 원래 폴더를 확인할 수 없으니 같은 볼륨의 다른 파일이어도 안내를 남긴다
  assert.equal((await st.classifyCandidates([{...cand, stat: {dev: '5', ino: '6'}}]))[0].lockMayRemain, true);
});

/* ── 2차 재검수 회귀(GA1 · GA2 · GA9 · GA10) ── */
test('GA1 · GA10: 분리된 볼륨 A의 완성본 안내는 같은 경로에 볼륨 B의 실제 파일이 놓여 있어도 버리지 않는다', async () => {
  const dir = path.join(os.tmpdir(), 'sf-r2-ga1'), file = path.join(dir, 'done.mp4');
  const cand = {path: file, created: true, completed: true, lockMayRemain: true, lockCode: 'VOLUME_MISSING', stat: {dev: '100', ino: '6', parentDev: '100', parentIno: '2'}};
  const run = async answers => { const {st} = storeOf({hooks: {lstatExternal: lstatMap(new Map(answers))}}); return st.classifyCandidates([cand]); };
  const kept = out => out.length === 1 && out[0].classification === 'exported_completed_lock_pending' && out[0].lockMayRemain === true && out[0].unlockPendingReason === 'VOLUME_MISSING';
  // 볼륨 B(dev=200)가 같은 마운트 자리에 연결돼 같은 이름 폴더 · 파일이 있다
  assert.ok(kept(await run([[file, fakeStat(200, 7)], [dir, fakeStat(200, 2, {file: false})]])), '다른 볼륨의 파일 · 폴더');
  assert.ok(kept(await run([[file, fakeStat(200, 7)], [dir, fakeStat(100, 2, {file: false})]])), '다른 볼륨의 파일 · 원래 폴더');
  // 같은 볼륨이어도 부모 폴더가 바뀌었거나(다른 ino) 부모 칸을 모르면 남긴다
  assert.ok(kept(await run([[file, fakeStat(100, 7)], [dir, fakeStat(100, 3, {file: false})]])), '다른 폴더');
  const {st} = storeOf({hooks: {lstatExternal: lstatMap(new Map([[file, fakeStat(100, 7)], [dir, fakeStat(100, 2, {file: false})]]))}});
  assert.equal((await st.classifyCandidates([{...cand, stat: {dev: '100', ino: '6', parentDev: '100'}}])).length, 1, 'parentIno 없음');
  assert.equal((await st.classifyCandidates([{...cand, stat: {dev: '100', ino: '6'}}])).length, 1, '부모 칸 없음');
  assert.equal((await st.classifyCandidates([{...cand, stat: null}])).length, 1, '식별값 없음');
  // 같은 자리가 폴더 · 링크면 「다른 파일로 교체」가 아니니 남긴다
  assert.ok(kept(await run([[file, fakeStat(100, 7, {file: false})], [dir, fakeStat(100, 2, {file: false})]])), '폴더');
  assert.ok(kept(await run([[file, fakeStat(100, 7, {link: true})], [dir, fakeStat(100, 2, {file: false})]])), '링크');
  // 두 번째 조회 사이 부모 폴더가 바뀌면(드라이브 교체) 남긴다
  let n = 0;
  assert.ok(kept(await run([[file, fakeStat(100, 7)], [dir, () => (n++ === 0 ? fakeStat(100, 2, {file: false}) : fakeStat(200, 2, {file: false}))]])), '샌드위치 뒤 부모 바뀜');
  // 원래 볼륨 · 원래 폴더에서 다른 파일로 바뀐 것만 숨긴다
  assert.deepEqual(await run([[file, fakeStat(100, 7)], [dir, fakeStat(100, 2, {file: false})]]), []);
});

test('GA9: 완성본 ENOENT는 부모 → 파일 → 부모 샌드위치가 모두 원래 폴더일 때만 숨기고, 부모 칸 누락 · stat 없음 · 조회 사이 재연결이면 남긴다', async () => {
  const dir = path.join(os.tmpdir(), 'sf-r2-ga9'), file = path.join(dir, 'done.mp4');
  const full = {dev: '5', ino: '6', parentDev: '5', parentIno: '9'};
  const cand = stat => ({path: file, created: true, completed: true, lockMayRemain: true, lockCode: 'VOLUME_MISSING', ...(stat === undefined ? {} : {stat})});
  const run = async (answers, stat) => { const {st} = storeOf({hooks: {lstatExternal: lstatMap(new Map(answers))}}); return st.classifyCandidates([cand(stat)]); };
  const parent = [dir, fakeStat(5, 9, {file: false})];
  assert.equal((await run([parent], {dev: '5', ino: '6', parentDev: '5'})).length, 1, 'parentIno 없음');
  assert.equal((await run([parent], {dev: '5', ino: '6', parentIno: '9'})).length, 1, 'parentDev 없음');
  assert.equal((await run([parent], null)).length, 1, 'stat null');
  assert.equal((await run([parent], undefined)).length, 1, 'stat 없음');
  // 첫 조회는 ENOENT였는데 부모 조회 사이 드라이브가 다시 연결돼 두 번째 파일 조회가 성공하면 남긴다
  let k = 0;
  const reattached = await run([[file, () => (k++ === 0 ? 'ENOENT' : fakeStat(5, 6))], parent], full);
  assert.deepEqual(reattached.map(r => r.classification), ['exported_completed_lock_pending']);
  // 두 번째 파일 조회가 다른 오류(EIO)여도 남긴다
  let m = 0;
  assert.equal((await run([[file, () => (m++ === 0 ? 'ENOENT' : 'EIO')], parent], full)).length, 1, '재조회 EIO');
  // 두 번째 부모 조회가 실패하면(드라이브 분리) 남긴다
  let q = 0;
  assert.equal((await run([[dir, () => (q++ === 0 ? fakeStat(5, 9, {file: false}) : 'ENOENT')]], full)).length, 1, '부모 재조회 실패');
  // 셋 모두 원래 폴더 · ENOENT면 숨긴다
  assert.deepEqual(await run([parent], full), []);
});

test('GA2: 잠긴 미완성 파일의 폴더 이름이 바뀌고 같은 볼륨에 같은 이름 새 폴더 · 새 파일이 생겨도 lockMayRemain을 떼지 않는다', async () => {
  const dir = path.join(os.tmpdir(), 'sf-r2-ga2'), file = path.join(dir, 'half.mp4');
  const cand = {path: file, created: true, lockMayRemain: true, lockCode: 'EIO', stat: {dev: '5', ino: '6', parentDev: '5', parentIno: '9'}};
  const one = async answers => { const {st} = storeOf({hooks: {lstatExternal: lstatMap(new Map(answers))}}); return (await st.classifyCandidates([cand]))[0]; };
  // 원래 폴더(ino 9)는 이름이 바뀌어 다른 자리로 갔고, 같은 이름의 새 폴더(ino 10)에 새 파일(ino 7)이 있다
  const renamed = await one([[file, fakeStat(5, 7)], [dir, fakeStat(5, 10, {file: false})]]);
  assert.deepEqual([renamed.classification, renamed.lockMayRemain, renamed.unlockPendingReason], ['ownership_unconfirmed', true, 'EIO']);
  // 부모 조회 오류 · 두 번째 부모 조회에서 폴더가 바뀜이어도 남긴다
  assert.equal((await one([[file, fakeStat(5, 7)], [dir, 'EACCES']])).lockMayRemain, true, '부모 조회 오류');
  let n = 0;
  assert.equal((await one([[file, fakeStat(5, 7)], [dir, () => (n++ === 0 ? fakeStat(5, 9, {file: false}) : fakeStat(5, 10, {file: false}))]])).lockMayRemain, true, '샌드위치 뒤 폴더 바뀜');
  // 재조회 때 원래 파일로 돌아왔으면(되돌림) 교체가 아니니 남긴다
  let k = 0;
  assert.equal((await one([[file, () => (k++ === 0 ? fakeStat(5, 7) : fakeStat(5, 6))], [dir, fakeStat(5, 9, {file: false})]])).lockMayRemain, true, '재조회 때 원래 파일');
  // 원래 폴더(parentDev + parentIno 같음) 안에서 교체된 것만 잠금 표시를 뗀다
  const replaced = await one([[file, fakeStat(5, 7)], [dir, fakeStat(5, 9, {file: false})]]);
  assert.deepEqual([replaced.classification, replaced.lockMayRemain, replaced.unlockPendingReason], ['ownership_unconfirmed', undefined, undefined]);
});

test('GA3: classifyCandidates의 rowSources는 돌려준 행마다 그 행을 만든 원본 후보를 1:1로 묶고, rowStats와 함께 줄 수 있다', async () => {
  const dir = path.join(os.tmpdir(), 'sf-rowsources'), a = path.join(dir, 'a.mp4'), b = path.join(dir, 'b.mp4');
  const {st} = storeOf({hooks: {lstatExternal: lstatMap(new Map([[a, fakeStat(5, 6)], [b, 'EIO']]))}});
  const ca = {path: a, created: true, stat: {dev: '5', ino: '6'}, storeId: 's1'}, cb = {path: b, created: true, completed: true, lockMayRemain: true, stat: {dev: '7', ino: '8'}, storeId: 's2'};
  const rowSources = new WeakMap(), rowStats = new WeakMap();
  const out = await st.classifyCandidates([ca, cb], {rowSources, rowStats});
  assert.equal(rowSources.get(out[0]), ca);
  assert.equal(rowSources.get(out[1]), cb);
  assert.equal(rowStats.get(out[1]), cb.stat);
  for (const r of out) assert.equal(Object.keys(r).includes('storeId'), false);
});

test('GA3 · A2 · CA1: 안내 행은 부모 칸을 쌍으로만 남기고, parentIno 없는 행은 missing · mismatch로 지우지 않는다', async () => {
  const {st} = storeOf();
  const idx = st.emptyIndex();
  st.mergeNotices(idx, [{path: '/m/one.mp4', created: true, stat: {dev: '5', ino: '6', parentDev: '5'}}, {path: '/m/two.mp4', created: true, stat: {dev: '5', ino: '7', parentIno: '9'}},
    {path: '/m/three.mp4', created: true, stat: {dev: '5', ino: '8', parentDev: '5', parentIno: '9'}}]);
  assert.deepEqual(idx.unfinishedExportNotices.map(n => n.stat), [{dev: '5', ino: '6'}, {dev: '5', ino: '7'}, {dev: '5', ino: '8', parentDev: '5', parentIno: '9'}]);
  // 옛 원장에 parentDev만 남은 행
  await seedNotices(st, [
    {path: '/m/done-missing.mp4', created: true, completed: true, lockMayRemain: true, stat: {dev: '5', ino: '1', parentDev: '5'}, at: 1},
    {path: '/m/done-mismatch.mp4', created: true, completed: true, lockMayRemain: true, stat: {dev: '5', ino: '2', parentDev: '5'}, at: 1},
    {path: '/m/inc-mismatch.mp4', created: true, lockMayRemain: true, stat: {dev: '5', ino: '3', parentDev: '5'}, at: 1}]);
  const r = await st.line(HASH, () => st.reconcileLockNotices(HASH, STORE, {isImmutable: async p => ({ok: true, state: p.includes('missing') ? 'missing' : 'mismatch', parentDev: '5', parentIno: '9'})}));
  assert.deepEqual(r, {changed: false, cleared: 0});
  const left = (await st.readIndex(HASH, STORE)).unfinishedExportNotices;
  assert.deepEqual(left.map(n => [path.basename(n.path), n.lockMayRemain]), [['done-missing.mp4', true], ['done-mismatch.mp4', true], ['inc-mismatch.mp4', true]]);
});

test('GA7: reconcileLockNotices는 같은 폴더에서 다른 파일로 바뀐(mismatch) 미완성 행의 잠금 표시만 떼고 행은 남긴다', async () => {
  const {st} = storeOf();
  const parent = {parentDev: '5', parentIno: '9'};
  await seedNotices(st, [
    {path: '/m/inc-mismatch.mp4', created: true, lockMayRemain: true, lockCode: 'EIO', stat: {dev: '5', ino: '3', ...parent}, at: 1},
    {path: '/m/inc-other-dir.mp4', created: true, lockMayRemain: true, lockCode: 'EIO', stat: {dev: '5', ino: '4', ...parent}, at: 1},
    {path: '/m/inc-missing.mp4', created: true, lockMayRemain: true, lockCode: 'EIO', stat: {dev: '5', ino: '5', ...parent}, at: 1}]);
  const answers = {'inc-mismatch.mp4': {ok: true, state: 'mismatch', ...parent}, 'inc-other-dir.mp4': {ok: true, state: 'mismatch', parentDev: '5', parentIno: '10'}, 'inc-missing.mp4': {ok: true, state: 'missing', ...parent}};
  const r = await st.line(HASH, () => st.reconcileLockNotices(HASH, STORE, {isImmutable: async p => answers[path.basename(p)]}));
  assert.deepEqual([r.changed, r.cleared], [true, 1]);
  const left = Object.fromEntries((await st.readIndex(HASH, STORE)).unfinishedExportNotices.map(n => [path.basename(n.path), n]));
  assert.deepEqual(Object.keys(left).sort(), ['inc-mismatch.mp4', 'inc-missing.mp4', 'inc-other-dir.mp4'], '미완성 안내 행은 남긴다');
  assert.deepEqual([left['inc-mismatch.mp4'].lockMayRemain, left['inc-mismatch.mp4'].lockCode, left['inc-mismatch.mp4'].created], [undefined, undefined, true]);
  assert.equal(left['inc-other-dir.mp4'].lockMayRemain, true, '다른 폴더면 확인할 수 없으니 그대로');
  assert.equal(left['inc-missing.mp4'].lockMayRemain, true, '미완성의 missing은 그대로');
});

test('GA5: 같은 경로에 새 파일 B의 안내가 들어오면 번호가 바뀌어, 옛 번호(A)로 닫아도 B는 남는다', async () => {
  const {st} = storeOf();
  const idx = st.emptyIndex();
  st.mergeNotices(idx, [{path: '/m/a.mp4', created: true, stat: {dev: '5', ino: '6'}}]);
  const idA = S.noticeIdOf(idx.unfinishedExportNotices[0]);
  assert.match(idA, NOTICE_HEX);
  assert.equal(idx.unfinishedExportNotices[0].noticeId, idA, '새 행은 원장에 번호를 싣는다');
  // 같은 파일이 다시 들어와도(새 실패 행) 새 번호
  st.mergeNotices(idx, [{path: '/m/a.mp4', created: true, stat: {dev: '5', ino: '7'}}]);
  const idB = S.noticeIdOf(idx.unfinishedExportNotices[0]);
  assert.notEqual(idB, idA);
  // 만들었는지 모르는 항목은 무시하되, 잠금 경고가 새로 붙으면 번호를 바꾼다
  st.mergeNotices(idx, [{path: '/m/a.mp4', created: false, stat: null}]);
  assert.equal(S.noticeIdOf(idx.unfinishedExportNotices[0]), idB, '무시하면 번호도 그대로');
  st.mergeNotices(idx, [{path: '/m/a.mp4', created: false, stat: null, lockMayRemain: true, lockCode: 'EIO'}]);
  const idB2 = S.noticeIdOf(idx.unfinishedExportNotices[0]);
  assert.notEqual(idB2, idB, '잠금 경고가 새로 붙으면 번호가 바뀐다');
  assert.equal(idx.unfinishedExportNotices[0].lockMayRemain, true);
  // 같은 파일의 잠금 표시를 이어받아 바뀔 때도 새 번호
  st.mergeNotices(idx, [{path: '/m/a.mp4', created: true, stat: {dev: '5', ino: '7'}}]);
  const idB3 = S.noticeIdOf(idx.unfinishedExportNotices[0]);
  assert.notEqual(idB3, idB2);
  assert.equal(idx.unfinishedExportNotices[0].lockMayRemain, true, '같은 파일이면 잠금 표시를 이어받는다');
  idx.rev = 3;
  await st.writeIndex(HASH, STORE, idx);
  for (const old of [idA, idB, idB2]) assert.deepEqual(await st.line(HASH, () => st.dismissNoticeLocked(HASH, STORE, old)), {ok: true, dismissed: false});
  assert.deepEqual((await st.readIndex(HASH, STORE)).unfinishedExportNotices.map(n => n.noticeId), [idB3], '새 안내는 남는다');
  assert.deepEqual(await st.line(HASH, () => st.dismissNoticeLocked(HASH, STORE, idB3)), {ok: true, dismissed: true});
  assert.deepEqual((await st.readIndex(HASH, STORE)).unfinishedExportNotices, []);
});

test('GA5: 원장의 번호는 온전할 때만 남기고, 깨진 번호는 버려 인스턴스 번호로 대신한다', async () => {
  const {st} = storeOf();
  await seedNotices(st, [{path: '/m/a.mp4', created: true, at: 1, noticeId: 'a1b2c3d4e5f60718'}, {path: '/m/b.mp4', created: true, at: 1, noticeId: 'NOT-HEX'}]);
  const rows = (await st.readIndex(HASH, STORE)).unfinishedExportNotices;
  assert.equal(rows[0].noticeId, 'a1b2c3d4e5f60718');
  assert.equal(rows[1].noticeId, undefined);
  assert.equal(S.noticeIdOf(rows[1]), S.noticeIdOf({path: '/m/b.mp4', created: true, at: 1}));
  assert.notEqual(S.noticeIdOf(rows[1]), S.noticeIdOf('/m/b.mp4'), '경로만의 번호와는 다르다');
});

test('GA6: reconcileLockNotices · dismissNoticeLocked는 비동기 작업 뒤 원장 쓰기 직전에 권한을 다시 보고, NOT_ALLOWED면 쓰지 않는다', async () => {
  let writes = 0;
  const {st} = storeOf({hooks: {beforeIndexWrite: () => { writes += 1; }}});
  await seedNotices(st, [{path: '/m/a.mp4', created: true, completed: true, lockMayRemain: true, stat: {dev: '1', ino: '2'}, at: 1, noticeId: 'a1b2c3d4e5f60718'}]);
  writes = 0;
  const denyAt = n => { let k = 0; return async () => { k += 1; if (k >= n) throw errOf('NOT_ALLOWED'); }; };
  // 행 조회 앞의 권한 확인(1번째)은 통과하고, 쓰기 직전(2번째)에 권한이 사라졌다
  await assert.rejects(st.line(HASH, () => st.reconcileLockNotices(HASH, STORE, {isImmutable: async () => ({ok: true, state: 'unlocked'}), authorize: denyAt(2)})), e => e.code === 'NOT_ALLOWED');
  assert.equal(writes, 0, '원장을 쓰지 않았다');
  assert.equal((await st.readIndex(HASH, STORE)).unfinishedExportNotices.length, 1);
  await assert.rejects(st.line(HASH, () => st.dismissNoticeLocked(HASH, STORE, 'a1b2c3d4e5f60718', {authorize: denyAt(2)})), e => e.code === 'NOT_ALLOWED');
  assert.equal(writes, 0, '원장을 쓰지 않았다');
  assert.equal((await st.readIndex(HASH, STORE)).unfinishedExportNotices.length, 1, '원장 그대로');
  // 권한이 계속 있으면 쓴다
  assert.deepEqual(await st.line(HASH, () => st.dismissNoticeLocked(HASH, STORE, 'a1b2c3d4e5f60718', {authorize: async () => {}})), {ok: true, dismissed: true});
  assert.equal(writes, 1);
});

/* ── R4 아키텍처 정리: 식별값 단위 공통 병합(groupCandidates · mergeCandidatePair) · 군더더기 정리 · markLockMayRemain 원본 연결 ── */
test('R4 groupCandidates: 식별값 없는 항목은 앞에 오든 뒤에 오든 같은 경로의 식별 항목에 접히고, 서로 다른 (dev, ino)는 절대 합치지 않는다', () => {
  const {st} = storeOf();
  const p = path.join(os.tmpdir(), 'Out', 'g.mp4');
  const idA = {dev: '100', ino: '1'}, idB = {dev: '200', ino: '1'};
  const noStatLock = {path: p, created: false, stat: null, lockMayRemain: true, lockCode: 'EACCES'};
  const withId = {path: p, created: true, stat: idA};
  const view = list => list.map(c => [c.stat ? c.stat.dev : null, c.created, c.lockMayRemain === true, c.lockCode ?? null]);
  // 순서 비대칭이 없다: no-stat 먼저 · stat 먼저 모두 식별 항목 한 줄에 잠금 표시가 보강되고 created: true는 그대로다
  const first = st.groupCandidates([noStatLock, withId]), last = st.groupCandidates([withId, noStatLock]);
  assert.deepEqual(view(first), [['100', true, true, 'EACCES']]);
  assert.deepEqual(view(last), view(first));
  // created: false만 있는 no-stat 항목은 created: true를 덮지 않는다
  assert.deepEqual(view(st.groupCandidates([withId, {path: p, created: false, stat: null}])), [['100', true, false, null]]);
  // 서로 다른 (dev, ino)는 두 줄로 남고, no-stat 잠금은 두 식별 항목 모두에 보강된다
  assert.deepEqual(view(st.groupCandidates([withId, {path: p, created: true, completed: true, stat: idB}, noStatLock])), [['100', true, true, 'EACCES'], ['200', true, true, 'EACCES']]);
  // 식별 항목이 없는 경로는 no-stat 한 줄을 그대로 낸다
  assert.deepEqual(view(st.groupCandidates([noStatLock, {path: p, created: true, stat: null}])), [[null, true, true, 'EACCES']]);
  // 결과는 처음 나온 순서를 지킨다
  const q = path.join(os.tmpdir(), 'Out', 'h.mp4');
  assert.deepEqual(st.groupCandidates([{path: q, created: true, stat: idB}, withId, {path: q, created: false, stat: null}]).map(c => path.basename(c.path)), ['h.mp4', 'g.mp4']);
});

test('R4 mergeCandidatePair: 같은 (dev, ino)는 created · completed · lockMayRemain을 OR로 합치고, 잠금 코드 · 식별값 · 안내 번호는 최신 유효 값을 따른다', () => {
  const {st} = storeOf();
  const p = path.join(os.tmpdir(), 'Out', 'm.mp4');
  const a = {path: p, created: true, completed: true, lockMayRemain: true, lockCode: 'VOLUME_MISSING', stat: {dev: '7', ino: '8', parentDev: '7', parentIno: '9'}, noticeId: 'a1b2c3d4e5f60718', at: 1};
  const b = {path: p, created: false, stat: {dev: '7', ino: '8'}, at: 2};
  const m = st.mergeCandidatePair(a, b);
  assert.deepEqual([m.created, m.completed, m.lockMayRemain, m.lockCode, m.noticeId, m.at, m.stat], [true, true, true, 'VOLUME_MISSING', 'a1b2c3d4e5f60718', 2, b.stat]);
  const m2 = st.mergeCandidatePair(b, {...a, lockCode: 'EACCES', stat: null});
  assert.deepEqual([m2.created, m2.completed, m2.lockCode, m2.stat], [true, true, 'EACCES', b.stat], '식별값 없는 새 항목은 있던 식별값을 지우지 않는다');
  const grouped = st.groupCandidates([a, b]);
  assert.equal(grouped.length, 1);
  assert.deepEqual([grouped[0].created, grouped[0].completed, grouped[0].lockMayRemain], [true, true, true]);
});

test('R4 classifyCandidates: 같은 경로에 지금 디스크를 차지한 우리 파일이 확정되면 다른 식별값의 군더더기 「소유 미확인」 행만 버리고, 잠금 표시 · 완성본 행은 남긴다', async () => {
  const dir = path.join(os.tmpdir(), 'Out-r4'), file = path.join(dir, 'c.mp4');
  const {st} = storeOf({hooks: {lstatExternal: lstatMap(new Map([[file, fakeStat(11, 22)]]))}});
  const rows = await st.classifyCandidates([
    {path: file, created: true, stat: {dev: '11', ino: '99'}},
    {path: file, created: true, stat: {dev: '11', ino: '22'}},
    {path: file, created: true, lockMayRemain: true, lockCode: 'EACCES', stat: {dev: '33', ino: '1'}},
    {path: file, created: true, completed: true, lockMayRemain: true, lockCode: 'VOLUME_MISSING', stat: {dev: '44', ino: '1'}}]);
  assert.deepEqual(rows.map(r => [r.classification, r.lockMayRemain === true, r.unlockPendingReason ?? null]), [
    ['confirmed_incomplete_artifact', false, null],
    ['ownership_unconfirmed', true, 'EACCES'],
    ['exported_completed_lock_pending', true, 'VOLUME_MISSING']]);
  // 점유 확정이 없으면 다른 식별값의 소유 미확인 행은 그대로 둔다
  const {st: st2} = storeOf({hooks: {lstatExternal: lstatMap(new Map([[file, fakeStat(11, 5)]]))}});
  assert.equal((await st2.classifyCandidates([{path: file, created: true, stat: {dev: '11', ino: '99'}}, {path: file, created: true, stat: {dev: '11', ino: '22'}}])).length, 2);
});

test('R4 markLockMayRemain: rowSources가 있으면 다른 볼륨 행에 잘못 달지 않고 새 행으로 더하며 원본을 outSources에 잇고, 식별값 없는 옛 호출({ path, code })은 같은 경로 행에 단다', () => {
  const {st} = storeOf();
  const p = path.join(os.tmpdir(), 'Out', 'k.mp4');
  const rowB = {path: p, classification: 'ownership_unconfirmed', suggestedName: 'k-다시저장.mp4'};
  const srcB = {path: p, created: true, stat: {dev: '200', ino: '1'}};
  const rowSources = new WeakMap([[rowB, srcB]]), outSources = new WeakMap();
  const uA = {path: p, code: 'EACCES', stat: {dev: '100', ino: '1'}};
  const out = st.markLockMayRemain([rowB], [uA], {rowSources, outSources});
  assert.equal(out.length, 2);
  assert.deepEqual([out[0].lockMayRemain, out[0].unlockPendingReason], [undefined, undefined], '볼륨 B 행에는 달지 않는다');
  assert.deepEqual([out[1].classification, out[1].lockMayRemain, out[1].unlockPendingReason], ['ownership_unconfirmed', true, 'EACCES']);
  assert.equal(outSources.get(out[0]), srcB, '복제 행의 원본을 잇는다');
  assert.equal(outSources.get(out[1]), uA, '새 행의 원본은 그 잠금 항목이다');
  assert.equal(rowB.lockMayRemain, undefined, '입력 행은 바꾸지 않는다');
  // 같은 (dev, ino)의 행에는 단다
  const same = st.markLockMayRemain([rowB], [{...uA, stat: {dev: '200', ino: '1'}}], {rowSources});
  assert.deepEqual(same.map(r => [r.lockMayRemain, r.unlockPendingReason]), [[true, 'EACCES']]);
  // 옛 호출(식별값 · rowSources 없음): 같은 경로의 행에 달고, 없으면 새 행
  assert.deepEqual(st.markLockMayRemain([rowB], [{path: p, code: 'LOCK_CTIME_MISSING'}]).map(r => [r.lockMayRemain, r.unlockPendingReason]), [[true, 'LOCK_CTIME_MISSING']]);
  assert.deepEqual(st.markLockMayRemain([], [{path: p, code: 'EIO'}]).map(r => [r.path, r.classification, r.lockMayRemain, r.unlockPendingReason]), [[p, 'ownership_unconfirmed', true, 'EIO']]);
  // rowSources 없이 식별값 있는 잠금이 오면(원본을 모르면) 같은 경로 행에 단다
  assert.equal(st.markLockMayRemain([rowB], [uA]).length, 1);
});

test('GA1 · GA3 groupCandidates: 식별값 없는 완성본 옛 안내는 같은 경로의 식별 미완성 후보(다른 볼륨)에 접히지 않고 독립 행으로 남으며, 그 잠금 표시도 옮기지 않는다', () => {
  const {st} = storeOf();
  const p = path.join(os.tmpdir(), 'Out', 'ga1.mp4');
  const oldDone = {path: p, completed: true, stat: null, lockMayRemain: true};
  const half = {path: p, created: true, stat: {dev: '200', ino: '20'}};
  const view = list => list.map(c => [c.stat ? c.stat.dev : null, c.completed === true, c.lockMayRemain === true]);
  assert.deepEqual(view(st.groupCandidates([oldDone, half])), [[null, true, true], ['200', false, false]]);
  assert.deepEqual(view(st.groupCandidates([half, oldDone])), [['200', false, false], [null, true, true]]);
  // 식별값 없는 미완성 후보는 예전처럼 식별 항목에 접힌다(created: false + created: true 호환)
  assert.deepEqual(view(st.groupCandidates([{path: p, created: false, stat: null}, half, oldDone])), [['200', false, false], [null, true, true]]);
});

test('GA2 · GA4 markLockMayRemain: isUnlocked가 참인 행(방금 풀림 확인)에는 식별값 없는 잠금 실패가 다시 붙지 않고, 남은 미확인 행이나 새 소유 미확인 행에만 붙는다', () => {
  const {st} = storeOf();
  const p = path.join(os.tmpdir(), 'Out', 'ga2.mp4');
  const freed = {path: p, classification: 'confirmed_incomplete_artifact'};
  const srcFreed = {path: p, created: true, stat: {dev: '200', ino: '20'}};
  const rowSources = new WeakMap([[freed, srcFreed]]), outSources = new WeakMap();
  const u = {path: p, code: 'EACCES'};
  const isUnlocked = (_row, src) => !!src && src.stat?.dev === '200';
  const out = st.markLockMayRemain([freed], [u], {rowSources, outSources, isUnlocked});
  assert.deepEqual(out.map(r => [r.classification, r.lockMayRemain, r.unlockPendingReason]), [
    ['confirmed_incomplete_artifact', undefined, undefined],
    ['ownership_unconfirmed', true, 'EACCES']]);
  assert.equal(outSources.get(out[1]), u);
  // 같은 경로에 아직 풀림을 확인하지 않은 행이 있으면 그 행에만 붙는다
  const other = {path: p, classification: 'ownership_unconfirmed', suggestedName: 'x.mp4'};
  rowSources.set(other, {path: p, created: true, stat: {dev: '300', ino: '30'}});
  const out2 = st.markLockMayRemain([freed, other], [u], {rowSources, isUnlocked});
  assert.deepEqual(out2.map(r => [r.classification, r.lockMayRemain, r.unlockPendingReason]), [
    ['confirmed_incomplete_artifact', undefined, undefined],
    ['ownership_unconfirmed', true, 'EACCES']]);
  assert.equal(out2.length, 2);
});
