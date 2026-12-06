'use strict';
// 이미 보호 중인 PC의 「폴더 자동 추천」(12-07): 설정 서랍에서 범위를 다시 찾고(rangeFind) 넣고 빼서(rangeSet) 「이 목록으로 바꾸기」(rangeApply)로
// 지키는 폴더를 바꾼다. 창 워커를 이 프로세스에서(시험 모드) 돌리고, restic · 진단 · 계획기 · 호스트는 대역이다. 폴더는 모두 새 임시 폴더다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');

// 이 프로세스가 보는 사용자 폴더(os.homedir())는 임시 폴더다 — 무엇이든 읽기 전에 정한다
const base = require('node:fs').mkdtempSync(path.join(os.tmpdir(), 'swb-range-apply-'));
const HOME = path.join(base, 'home');
process.env.HOME = HOME; process.env.USERPROFILE = HOME;
for (const k of ['OneDrive', 'OneDriveCommercial', 'OneDriveConsumer', 'CODEX_HOME']) delete process.env[k];
test.after(() => fs.rm(base, { recursive: true, force: true }));

const { createApplication } = require('../worker/handlers.cjs');
const GB = 1024 ** 3, ID = 'a'.repeat(64), ME = 'dev000000001';
const REPO = { endpoint: 'https://s3.us-east-005.backblazeb2.com', bucket: 'backup-fixture', prefix: 'c/abcdefghijklmnop/r' };
const WK = { keyId: 'write-key-id-0001', applicationKey: 'TEST-only+write/key=1' };
const exit = (code) => Object.assign(new Error(`restic exit ${code}`), { exitCode: code });

function restic() {
  let password = null;
  return async (args, opts = {}) => {
    if (args[0] === 'cat') { if (password === null) throw exit(10); if (opts.password !== password) throw exit(12); return JSON.stringify({ id: ID }); }
    if (args[0] === 'init') { password = opts.password; return ''; }
    if (args[0] === 'snapshots') return '[]';
    return '';
  };
}

const cand = (raw, category, evidence) => ({ path: { raw, display: raw, lossy: false }, category, evidence: [evidence], state: 'present', configured_coverage: 'none', stats: { files: 1, logical_bytes: 1, extensions: {}, incomplete: [], excluded: [] } });
/** 가짜 진단(사용자 폴더의 알려진 폴더)과 가짜 계획기(폴더 이름마다 정한 크기). gate가 있으면 진단이 그것을 기다린다 */
function fakeExec(sizes, gate) {
  return async (exe, args, opts) => {
    if (/Inventory/i.test(path.basename(exe))) {
      if (gate.wait) await gate.wait;
      const out = args[args.indexOf('--output') + 1];
      await fs.mkdir(out, { recursive: true });
      await fs.writeFile(path.join(out, 'inventory.json'), JSON.stringify({ schema_version: 1, scan_complete: true,
        candidates: ['Desktop', 'Documents', 'Pictures', 'Videos'].map((n) => cand(path.join(HOME, n), 'irreplaceable', `known_folder_${n}`)) }));
      return '{}';
    }
    const name = path.basename(opts.input.sources[0]);
    return JSON.stringify({ schema: 1, complete: true, sources: opts.input.sources, files: 3, bytes: sizes[name] ?? 1024, databases: 0, exclusions: [], errors: [] });
  };
}

async function boot(t, name) {
  const dir = path.join(base, name), state = path.join(dir, 'state'), source = path.join(dir, 'D', 'Projects', 'app');
  for (const p of [state, source, ...['Desktop', 'Documents', 'Pictures', 'Videos'].map((n) => path.join(HOME, n))]) await fs.mkdir(p, { recursive: true });
  const answers = [], asked = [];
  const host = async (method, args) => {
    if (method === 'secret.encrypt') return Buffer.from(String(args[0])).toString('base64');
    if (method === 'secret.decrypt') return Buffer.from(String(args[0]), 'base64').toString();
    // 답이 함수면 확인 창이 떠 있는 동안의 일을 한 뒤 답한다(그사이 설정이 바뀌는 시험)
    if (method.startsWith('dialog.')) { asked.push(args[0]); const a = answers.shift(); if (!a) throw new Error('NO_ANSWER'); return typeof a === 'function' ? a() : a; }
    const known = { 'startup.read': false, 'engine.lock': true, 'engine.unlock': true, 'run.progress': null };
    if (method in known) return known[method];
    throw new Error('TEST_HOST');
  };
  const app = await createApplication({ host, root: state, resticPath: 'fixture', publish: () => {}, testMode: true, runner: restic() });
  t.after(() => app.stop());
  const { profiles, range } = app.internals;
  const engine = profiles.engines.b2;
  engine.probe = async () => ({ serverTime: Date.now() });
  await engine.setupCloud({ sources: [source], repository: { ...REPO }, credentials: WK, host: ME });
  engine.config.recoverySaved = true; await engine.save();
  profiles.select('b2');
  const sizes = {}, gate = {};
  range.exec = fakeExec(sizes, gate);
  const call = (method, ...args) => app.call(method, args);
  const settle = async () => { const until = Date.now() + 60000; while (Date.now() < until && (range.finding || range.active || range.queue.length || range.measuring.size || range.expanding.size)) { await range.finding; await new Promise((y) => setTimeout(y, 5)); } };
  return { app, engine, range, answers, asked, call, settle, sizes, gate, source };
}


const names = (list) => list.map((p) => path.basename(p)).sort();
const D = (w) => path.dirname(path.dirname(w.source));
const windowsOnly = (name, fn) => test(name, { skip: process.platform !== 'win32' && 'Windows paths' }, fn);

windowsOnly('이미 보호 중인 PC: 다시 찾으면 지금 지키는 폴더는 넣은 채로 남고, 손님이 뺀 것만 확인을 받고 빠진다(Fable P1 #2 · #3)', async (t) => {
  const w = await boot(t, 'apply');
  assert.deepEqual(w.engine.config.sources, [w.source]);
  // 찾는 동안에는 바꾸지 않는다
  let open; w.gate.wait = new Promise((y) => { open = y; });
  const found = await w.call('rangeFind');
  assert.equal(found.ok, true, JSON.stringify(found));
  assert.equal(found.value.range.status, 'scanning');
  const busy = await w.call('rangeApply');
  assert.deepEqual([busy.ok, busy.code], [false, 'RANGE_BUSY']);
  open(); w.gate.wait = null; await w.settle();
  // 지금 지키는 폴더(app)는 추천 목록에 없어도 넣은 채로 보이고, 빠질 폴더는 엔진이 센다
  let s = w.app.internals.range.state();
  assert.equal(s.status, 'ready');
  assert.deepEqual([s.folders.find((f) => f.path === w.source)?.on, s.removing, s.same], [true, [], false]);
  assert.deepEqual(names(s.adding), ['Desktop', 'Documents', 'Pictures', 'Videos']);
  // 더하기만이면 묻지 않고 바꾼다 — 답은 { applied, state }
  const grew = await w.call('rangeApply');
  assert.equal(grew.ok, true, JSON.stringify(grew));
  assert.deepEqual([grew.value.applied, w.asked.length, typeof grew.value.state], [true, 0, 'object']);
  assert.deepEqual(names(w.engine.config.sources), ['Desktop', 'Documents', 'Pictures', 'Videos', 'app']);
  // 같은 목록이면 묻지도 바꾸지도 않는다 — { unchanged }
  const same = await w.call('rangeApply');
  assert.deepEqual([same.ok, same.value.applied, same.value.unchanged, w.asked.length], [true, false, true, 0]);
  assert.equal(grew.value.state.range.same, true);
  // 사진과 app을 빼면 빠질 폴더로 센다
  await w.call('rangeSet', { path: path.join(HOME, 'Pictures'), on: false });
  const set = await w.call('rangeSet', { path: w.source, on: false });
  assert.equal(set.ok, true, JSON.stringify(set));
  assert.deepEqual(names(set.value.range.removing), ['Pictures', 'app']);
  // 확인 창에서 「취소」하면 아무것도 바꾸지 않는다 — { canceled }
  w.answers.push({ response: 0 });
  const kept = await w.call('rangeApply');
  assert.deepEqual([kept.ok, kept.value.applied, kept.value.canceled], [true, false, true]);
  assert.equal(w.asked.length, 1);
  assert.equal(w.asked[0].message, '지키는 폴더를 새 추천 목록으로 바꿀까요?');
  assert.match(w.asked[0].detail, /Projects\\app[\s\S]*30일 뒤 지워집니다/);
  assert.deepEqual([w.asked[0].buttons, w.asked[0].defaultId, w.asked[0].cancelId], [['취소', '바꾸기'], 0, 0]);
  assert.equal(w.engine.config.sources.length, 5);
  // 「바꾸기」를 누르면 새 목록으로 바꾸고, 빠진 폴더는 30일 보존에 적는다
  w.answers.push({ response: 1 });
  const done = await w.call('rangeApply');
  assert.deepEqual([done.ok, done.value.applied], [true, true], JSON.stringify(done));
  assert.deepEqual(names(w.engine.config.sources), ['Desktop', 'Documents', 'Videos']);
  assert.deepEqual(names(w.engine.config.removedSources.map((r) => r.path)), ['Pictures', 'app']);
  // 바꾼 뒤에는 빠진 폴더가 다시 넣음으로 심기지 않는다
  s = w.app.internals.range.state();
  assert.deepEqual([s.removing, s.same, s.folders.find((f) => f.kind === 'pictures').on], [[], true, false]);
  assert.equal((await w.call('rangeApply')).value.unchanged, true);
  // 사진을 다시 넣으면 더하기만이라 묻지 않고 바꾼다
  await w.call('rangeSet', { path: path.join(HOME, 'Pictures'), on: true });
  assert.equal((await w.call('rangeApply')).value.applied, true);
  assert.equal(w.asked.length, 2);
  assert.deepEqual(names(w.engine.config.sources), ['Desktop', 'Documents', 'Pictures', 'Videos']);
});

windowsOnly('이미 보호 중인 PC: 시범 용량의 1.5배를 넘으면 거절하고, 복구 전용 연결은 범위를 열지도 바꾸지도 않는다', async (t) => {
  const w = await boot(t, 'refuse');
  w.sizes.Videos = 200 * GB;
  assert.equal((await w.call('rangeFind')).ok, true);
  await w.settle();
  assert.equal(w.range.state().folders.find((f) => f.kind === 'videos').why, 'big');
  assert.equal((await w.call('rangeSet', { path: path.join(HOME, 'Videos'), on: true })).ok, true);
  await w.settle();
  const big = await w.call('rangeApply');
  assert.deepEqual([big.ok, big.code], [false, 'RANGE_TOO_BIG']);
  assert.deepEqual([w.asked.length, w.engine.config.sources], [0, [w.source]]);
  // 복구 전용 연결(readOnly)
  w.engine.config.readOnly = true;
  const find = await w.call('rangeFind');
  assert.deepEqual([find.ok, find.code], [false, 'READ_ONLY']);
  const apply = await w.call('rangeApply');
  assert.deepEqual([apply.ok, apply.code], [false, 'READ_ONLY']);
  assert.deepEqual(w.engine.config.sources, [w.source]);
  // 읽기 전용 PC에는 지금 폴더를 심지 않는다
  const seen = await w.call('getState');
  assert.deepEqual([seen.ok, seen.value.range.removing, seen.value.range.current], [true, undefined, undefined]);
});

windowsOnly('확인 창이 떠 있는 사이 지키는 폴더 · 쓰는 자리 · 목록이 바뀌면 RANGE_CHANGED로 멈추고 아무것도 바꾸지 않는다(Fable P1 #3)', async (t) => {
  const w = await boot(t, 'changed');
  assert.equal((await w.call('rangeFind')).ok, true);
  await w.settle();
  await w.call('rangeSet', { path: w.source, on: false });
  // 1) 그사이 설정 서랍(다른 창 · 예약)에서 폴더를 더했다
  const other = path.join(D(w), 'Other'); await fs.mkdir(other, { recursive: true });
  w.answers.push(async () => { await w.engine.changeSources([...w.engine.config.sources, other]); return { response: 1 }; });
  const one = await w.call('rangeApply');
  assert.deepEqual([one.ok, one.code], [false, 'RANGE_CHANGED'], JSON.stringify(one));
  assert.deepEqual(names(w.engine.config.sources), ['Other', 'app']);
  assert.equal(w.engine.config.removedSources?.length || 0, 0);
  // 2) 그사이 쓰는 자리를 다른 PC로 넘겨 복구 전용이 됐다
  await w.call('rangeSet', { path: other, on: false });
  w.answers.push(async () => { w.engine.config.readOnly = true; await w.engine.save(); return { response: 1 }; });
  const two = await w.call('rangeApply');
  assert.deepEqual([two.ok, two.code], [false, 'RANGE_CHANGED'], JSON.stringify(two));
  assert.deepEqual(names(w.engine.config.sources), ['Other', 'app']);
  w.engine.config.readOnly = false; await w.engine.save();
  // 3) 그사이 범위의 목록이 바뀌었다(크기를 다시 세어 저절로 빠짐 따위)
  w.answers.push(async () => { await w.range.set(path.join(HOME, 'Pictures'), false); return { response: 1 }; });
  const three = await w.call('rangeApply');
  assert.deepEqual([three.ok, three.code], [false, 'RANGE_CHANGED'], JSON.stringify(three));
  assert.deepEqual(names(w.engine.config.sources), ['Other', 'app']);
  // 다시 확인하고 누르면 바뀐다
  w.answers.push({ response: 1 });
  const ok = await w.call('rangeApply');
  assert.deepEqual([ok.ok, ok.value.applied], [true, true], JSON.stringify(ok));
  assert.deepEqual(names(w.engine.config.sources), ['Desktop', 'Documents', 'Videos']);
});

windowsOnly('「이 목록으로 바꾸기」를 두 번 눌러도 확인 창은 하나만 뜬다(Fable P2)', async (t) => {
  const w = await boot(t, 'twice');
  assert.equal((await w.call('rangeFind')).ok, true);
  await w.settle();
  await w.call('rangeSet', { path: w.source, on: false });
  let answer; const pending = new Promise((y) => { answer = y; });
  w.answers.push(() => pending);
  const first = w.call('rangeApply');
  while (!w.asked.length) await new Promise((y) => setTimeout(y, 5));
  const second = await w.call('rangeApply');
  assert.equal(second.ok, false);
  assert.equal(w.asked.length, 1);
  answer({ response: 0 });
  assert.equal((await first).value.canceled, true);
});
