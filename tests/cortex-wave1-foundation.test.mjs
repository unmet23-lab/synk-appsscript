import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { builtinModules, createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import * as core from '../packages/synk-core/src/index.mjs';
import * as common from '../tools/lib/cortex-common.mjs';
import * as bridge from '../tools/lib/cortex-native-bridge.mjs';
import {
  ALLOWED_RPCS, DEFAULT_ALLOWED_SUPABASE_REFS, assertSupabaseUrl, resolveAllowedSupabaseRefs,
  callRpc, createTransport, drain, main,
} from '../tools/원장드레인.mjs';

const require = createRequire(import.meta.url);
const repo = fileURLToPath(new URL('../', import.meta.url));
const read = file => fs.readFileSync(path.join(repo, file), 'utf8');
const day = 86400_000;
function workspace(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-cortex-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  return dir;
}

function readLfJson(file) {
  // core.autocrlf로 바뀐 작업본도 검사하되 줄끝 규칙은 Git에 저장되는 원문에 적용한다.
  const blob = execFileSync('git', ['show', ':' + file], { cwd: repo, windowsHide: true });
  assert.ok(!blob.includes(13), file);
  const text = read(file).replace(/\r\n/g, '\n');
  assert.ok(!text.includes('\r'), file);
  return JSON.parse(text);
}

function contract(name) {
  const schema = readLfJson('packages/synk-core/contracts/v1/' + name + '.schema.json');
  assert.equal(schema.$schema, 'https://json-schema.org/draft/2020-12/schema');
  assert.equal(schema.type, 'object');
  return schema;
}

function required(schema, keys) {
  assert.deepEqual([...schema.required].sort(), [...keys].sort());
  for (const key of keys) assert.ok(Object.hasOwn(schema.properties, key), key);
}

test('v1 계약의 필수 필드, WAL 단계, IPC 양방향 프레임과 플랫폼별 실행 파일 핀을 고정한다', () => {
  const spool = contract('spool-record');
  required(spool, ['recordKind', 'traceId', 'createdAt', 'payload']);
  assert.equal(spool.properties.payload.type, 'object');
  assert.equal(spool.properties.createdAt.format, 'date-time');
  assert.deepEqual(spool.$defs.rpc.properties.rpcName.enum, [...ALLOWED_RPCS]);
  assert.deepEqual(spool.$defs.capture.properties.recordKind.enum, ['decision_trace', 'taste_human_diff', 'delayed_reward']);
  const wal = contract('wal-protocol');
  required(wal, ['schema', 'runId', 'seq', 'step', 'targetRelPath', 'baseStartHash', 'postImportHash',
    'fileId', 'stageOldPath', 'stagedNewPath', 'rollbackStagePath']);
  assert.equal(wal.properties.schema.const, 'synk-cortex-wal/v1');
  assert.deepEqual(wal.properties.step.enum, ['NEW_INTENT', 'NEW_LINKED', 'STEP1_ISOLATING', 'STEP2_ISOLATED',
    'STEP3_LINKED', 'STEP3_DELETED', 'RB_ISOLATED', 'RB_RESTORED']);
  const relative = new RegExp(wal.properties.targetRelPath.pattern, 'u');
  assert.match('dir/file', relative);
  for (const p of ['/abs', 'C:\\root', '../escape', 'dir\\..\\outside']) assert.doesNotMatch(p, relative);

  const report = contract('scan-report');
  assert.equal(report.properties.schema.const, 'synk-cortex-scan-report/v1');
  required(report, ['schema', 'ok', 'exitCode', 'scannedFiles', 'violations']);
  required(report.properties.violations.items, ['rule', 'file', 'detail', 'target']);
  const [request, response] = contract('ipc-ndjson').oneOf;
  required(request, ['requestId', 'workspaceRoot', 'cmd', 'timeoutMs', 'payload']);
  required(response, ['requestId', 'ok', 'exitCode', 'meta', 'result', 'error']);
  required(response.properties.meta, ['engine', 'protocolVersion', 'elapsedMs']);
  const pins = readLfJson('tools/cortex-native/pins.json');
  const win = pins.binaries['win32-x64'], linux = pins.binaries['linux-x64'];
  function checkedPin({ sha256, size }) {
    assert.match(sha256, /^[0-9a-f]{64}$/);
    assert.ok(Number.isSafeInteger(size) && size > 0);
    return { sha256, size };
  }
  assert.deepEqual(pins, {
    schema: 'synk-cortex-native-pins/v1', protocolVersion: 1,
    binaries: { 'win32-x64': checkedPin(win), 'linux-x64': linux === null ? null : checkedPin(linux) },
  });
});

test('브라우저 공용 소스의 모든 모듈에서 Node와 tools 의존성을 금지한다', async () => {
  const builtins = new Set(builtinModules.map(name => name.replace(/^node:/, '')));
  const { parse } = require('acorn');
  const visit = (node, file) => {
    if (!node || typeof node !== 'object') return;
    const source = node.source ?? (node.type === 'CallExpression' && node.callee.name === 'require' && node.arguments[0]);
    const spec = source?.value ?? (source?.type === 'TemplateLiteral' && !source.expressions.length && source.quasis[0].value.cooked);
    if (typeof spec === 'string') assert.ok(!builtins.has(spec.replace(/^node:/, '')), file + ' -> ' + spec);
    for (const child of Object.values(node)) visit(child, file);
  };
  const dir = path.join(repo, 'packages/synk-core/src');
  for (const file of fs.readdirSync(dir, { recursive: true })) {
    const full = path.join(dir, file);
    if (!fs.statSync(full).isFile()) continue;
    const src = fs.readFileSync(full, 'utf8');
    assert.doesNotMatch(src, /node:|['"`](?:\.\.?\/)*tools\//, file);
    if (/\.[cm]?js$/.test(file)) visit(parse(src, { sourceType: 'module', ecmaVersion: 'latest' }), file);
  }
  const pkg = JSON.parse(read('packages/synk-core/package.json'));
  for (const name of ['trace', 'state', 'reward', 'monotonic', 'kst-clock', 'jsonl']) {
    assert.equal(pkg.exports['./' + name], './src/' + name + '.mjs');
    const part = await import('../packages/synk-core/src/' + name + '.mjs');
    for (const [key, value] of Object.entries(part)) assert.equal(core[key], value, key);
  }
});

test('CJS와 ESM 공용 도구 및 브리지는 같은 구현을 내보낸다', () => {
  assert.deepEqual({ ...common }, require('../tools/lib/cortex-common.cjs'));
  assert.deepEqual({ ...bridge }, require('../tools/lib/cortex-native-bridge.cjs'));
});

for (const [name, api] of [['core', core], ['common', common]]) {
  test(name + ' 모노토닉 시한은 벽시계와 무관하고 이미 줄어든 예산은 늘지 않는다', t => {
    let wall = 50_000;
    let tick = 10;
    t.mock.method(Date, 'now', () => wall);
    const deadline = api.createDeadline(30, () => tick);
    assert.equal(deadline.timeoutMs, 30);
    assert.equal(deadline.remainingMs(), 30);
    tick += 12.25;
    wall -= 5_000;
    assert.equal(deadline.remainingMs(), 17.75);
    tick -= 2;
    assert.equal(deadline.remainingMs(), 17.75);
    assert.equal(deadline.expired(), false);
    tick = 40;
    assert.equal(deadline.expired(), true);
    tick = 11;
    assert.equal(deadline.remainingMs(), 0);
    for (const t of [-1, NaN]) {
      const zero = api.createDeadline(t);
      assert.equal(zero.timeoutMs, 0);
      assert.ok(zero.expired());
    }
    const before = performance.now();
    const sample = api.nowMonotonicMs();
    assert.ok(before <= sample && sample <= performance.now());
  });

  test(name + ' KST 자정, 윤년, 일요일과 오늘을 포함하는 달력 창', () => {
    const leap = Date.parse('2024-02-28T15:00:00.000Z');
    assert.equal(api.KST_OFFSET_MS, 32_400_000);
    assert.equal(api.formatKstDate(leap - 1), '2024-02-28');
    assert.equal(api.formatKstDate(leap), '2024-02-29');
    assert.equal(api.formatKstDate(leap + day), '2024-03-01');
    assert.equal(api.kstDayOfWeek(leap + 3 * day - 1), 6);
    assert.equal(api.kstDayOfWeek(leap + 3 * day), 0);
    assert.equal(api.kstWindowStartDate(leap + 13 * day), '2024-02-29');
    assert.equal(api.kstWindowStartDate(leap, 1), '2024-02-29');
    assert.equal(api.kstWindowStartDate(Date.parse('2026-12-31T15:00:00Z'), 30), '2026-12-03');
  });

  test(name + ' JSONL의 BOM, CRLF, 빈 줄과 손상 줄의 실제 위치를 보존한다', () => {
    const seen = [];
    assert.equal(api.stripUtf8Bom('\uFEFFa\uFEFFb'), 'a\uFEFFb');
    const text = '\uFEFF{"key":1}\r\n \t\r\n{broken\r\nfalse\nnull\nbad\n';
    const { items, corrupt } = api.parseJsonlLines(text, { onCorrupt: row => seen.push(row) });
    assert.deepEqual(items, [{ key: 1 }, false, null]);
    assert.deepEqual(seen, corrupt);
    assert.deepEqual(corrupt.map(x => [x.lineNumber, x.raw]), [[3, '{broken'], [6, 'bad']]);
    assert.ok(corrupt.every(x => x.error instanceof SyntaxError));
  });
}

test('고정 크기 청크로 읽은 SHA-256이 원문과 같고 마지막 짧은 청크도 해시한다', t => {
  const file = path.join(workspace(t), 'large.bin');
  const buf = Buffer.alloc(3 * 1024 * 1024 + 73, 0x87);
  buf[buf.length - 1] = 1;
  fs.writeFileSync(file, buf);
  const expected = createHash('sha256').update(buf).digest('hex');
  assert.equal(common.sha256Hex(buf), expected);
  assert.equal(common.sha256Hex(new Uint8Array(buf)), expected);
  assert.equal(common.sha256Hex('한글'), common.sha256Hex(Buffer.from('한글')));
  const read = t.mock.method(fs, 'readSync');
  assert.equal(common.sha256FileSync(file, { chunkSize: 65_536 }), expected);
  assert.ok(read.mock.callCount() > 48);
  assert.equal(new Set(read.mock.calls.map(c => c.arguments[1])).size, 1);
  assert.equal(read.mock.calls[0].arguments[1].length, 65_536);
  assert.throws(() => common.sha256FileSync(file, { chunkSize: 0 }), RangeError);
});

test('원자 교체, BOM JSON 읽기와 오류 시 원본 보존 및 임시 파일 정리', t => {
  const dir = workspace(t);
  const file = path.join(dir, 'out.json');
  assert.equal(common.readJsonSafeSync(file, false), false);
  assert.throws(() => common.readJsonSafeSync(file), { code: 'ENOENT' });
  fs.writeFileSync(file, '{broken');
  assert.equal(common.readJsonSafeSync(file, null), null);
  assert.throws(() => common.readJsonSafeSync(file), SyntaxError);
  common.writeFileAtomicSync(file, '\uFEFF{"a":1}', { rootDir: dir });
  assert.deepEqual(common.readJsonSafeSync(file), { a: 1 });
  const sync = t.mock.method(fs, 'fsyncSync');
  common.writeJsonAtomicSync(file, { b: 2 }, { rootDir: dir });
  assert.equal(sync.mock.callCount(), 1);
  assert.equal(fs.readFileSync(file, 'utf8'), '{\n  "b": 2\n}\n');
  const rename = t.mock.method(fs, 'renameSync', () => { throw new Error('rename failed'); });
  assert.throws(() => common.writeFileAtomicSync(file, 'bad', { fsync: false }), /rename failed/);
  assert.equal(sync.mock.callCount(), 1);
  const [tmp, target] = rename.mock.calls[0].arguments;
  assert.equal(path.dirname(tmp), dir);
  assert.match(path.basename(tmp), /^\.tmp-\d+-\d+$/);
  assert.equal(target, file);
  assert.deepEqual(fs.readdirSync(dir), ['out.json']);
  assert.deepEqual(common.readJsonSafeSync(file), { b: 2 });
});

test('임시 이름이 겹쳐도 남의 파일을 보존하고 fsync 실패 시 새 파일만 정리한다', t => {
  const dir = workspace(t);
  const target = path.join(dir, 'target');
  fs.writeFileSync(target, 'old');
  const open = fs.openSync;
  let occupied;
  t.mock.method(fs, 'openSync', (file, flags, ...args) => {
    if (!occupied && flags === 'wx') {
      occupied = file;
      fs.writeFileSync(file, 'someone else');
    }
    return open(file, flags, ...args);
  });
  t.mock.method(fs, 'fsyncSync', () => { throw new Error('sync failed'); });
  assert.throws(() => common.writeFileAtomicSync(target, 'new'), /sync failed/);
  assert.equal(fs.readFileSync(target, 'utf8'), 'old');
  assert.equal(fs.readFileSync(occupied, 'utf8'), 'someone else');
  assert.equal(fs.readdirSync(dir).length, 2);
});

test('기존 조상, 대상 자체, 아직 없는 자식의 정션과 루트 밖 쓰기를 거부한다', t => {
  const dir = workspace(t);
  const link = path.join(dir, 'link');
  const real = path.join(dir, 'real');
  fs.mkdirSync(real);
  fs.symlinkSync(real, link, 'junction');
  const rejected = { code: 'SYMLINK_REJECTED' };
  common.assertNoSymlinkChain(dir, path.join(real, 'not', 'created'));
  assert.throws(() => common.assertNoSymlinkChain(dir, link), rejected);
  assert.throws(() => common.assertNoSymlinkChain(link, path.join(link, 'new')), rejected);
  assert.throws(() => common.assertNoSymlinkChain(dir, path.join(link, 'missing', 'new')), rejected);
  assert.throws(() => common.writeFileAtomicSync(link, 'x'), rejected);
  assert.throws(() => common.writeFileAtomicSync(path.join(link, 'new'), 'x', { rootDir: dir }), rejected);
  assert.throws(() => common.writeFileAtomicSync(path.join(dir, '..', 'escape'), 'x', { rootDir: dir }),
    { code: 'PATH_OUTSIDE_ROOT' });
  assert.ok(fs.lstatSync(link).isSymbolicLink());
  assert.deepEqual(fs.readdirSync(real), []);
});

test('주간 보고서의 파일 이름이 출력 폴더를 벗어나면 원본을 덮지 않는다', async t => {
  const { writeJsonAtomic } = await import('../tools/고유엔진주간증류.mjs');
  const root = workspace(t);
  const other = path.join(root, 'other.json');
  fs.writeFileSync(other, 'keep');
  assert.throws(() => writeJsonAtomic(path.join(root, 'reports'), '../other.json', {}), { code: 'PATH_OUTSIDE_ROOT' });
  assert.equal(fs.readFileSync(other, 'utf8'), 'keep');
});

const nativeEnv = mode => ({ ...process.env, SYNK_CORTEX_NATIVE: mode });
const fakeNative = String.raw`#!/usr/bin/env node
const fs = require('node:fs');
const req = JSON.parse(fs.readFileSync(0, 'utf8'));
if (!req.requestId || process.argv[2] !== req.cmd || process.argv[3] !== '--stdio-json' ||
    !req.workspaceRoot || !Number.isInteger(req.timeoutMs)) process.exit(13);
switch (req.payload.behavior) {
  case 'crash': process.exit(7);
  case 'signal': process.kill(process.pid, 'SIGKILL'); break;
  case 'hang': setInterval(() => {}, 1000); break;
  case 'malformed': process.stdout.write('{bad\n'); break;
  default: {
    const ok = req.payload.behavior !== 'reject';
    const resp = {
      requestId: req.payload.behavior === 'wrong-id' ? 'wrong' : req.requestId,
      ok, exitCode: ok ? 0 : 2,
      meta: { engine: 'rust', protocolVersion: req.payload.behavior === 'mismatch' ? 2 : 1, elapsedMs: 0 },
      result: ok ? { echo: req.payload, root: req.workspaceRoot } : null,
      error: ok ? null : { code: 'INVALID' },
    };
    if (req.payload.behavior === 'partial') delete resp.exitCode;
    if (req.payload.behavior === 'bad-meta') delete resp.meta.elapsedMs;
    if (req.payload.behavior === 'frames') fs.writeFileSync(req.payload.frames, JSON.stringify([req, resp]));
    process.stdout.write(JSON.stringify(resp) + '\n');
    process.exitCode = resp.exitCode;
  }
}
`;

// Windows에서는 Node가 해시 주소의 스크립트를 직접 읽게 한다. 프로토콜과 파이프는 실제 프로세스를 쓴다.
function spawnScript(file, args, options) {
  return process.platform === 'win32' ? spawn(process.execPath, [file, ...args], options) : spawn(file, args, options);
}

function fixture(t, kind = 'valid') {
  const binDir = workspace(t);
  const pinsPath = path.join(binDir, 'pins.json');
  const sha256 = common.sha256Hex(fakeNative);
  const size = Buffer.byteLength(fakeNative);
  const binPath = path.join(binDir, bridge.hashedBinaryName(sha256));
  const pin = kind === 'empty' ? null : { sha256: sha256.toUpperCase(), size };
  common.writeJsonAtomicSync(pinsPath, {
    schema: 'synk-cortex-native-pins/v1', protocolVersion: 1, binaries: { [bridge.platformKey()]: pin },
  });
  if (kind === 'link') {
    const sibling = path.join(binDir, 'linked');
    fs.mkdirSync(sibling);
    fs.symlinkSync(sibling, binPath, 'junction');
  } else if (kind === 'directory') fs.mkdirSync(binPath);
  else if (!['missing', 'empty'].includes(kind)) {
    const script = kind === 'short' ? fakeNative.slice(1) : kind === 'tampered' ? fakeNative.replace('exit(7)', 'exit(8)') : fakeNative;
    fs.writeFileSync(binPath, script, { mode: 0o700 });
  }
  return { binDir, pinsPath, binPath, sha256, size, workspaceRoot: binDir, cmd: 'scan', spawnImpl: spawnScript };
}

test('플랫폼, 해시 주소, 스위치 기본값과 잘못된 모드', () => {
  assert.equal(bridge.platformKey('darwin', 'arm64'), 'darwin-arm64');
  assert.equal(bridge.defaultNativeBinDir({ platform: 'win32', env: { LOCALAPPDATA: 'local' } }),
    path.join('local', 'SYNK', 'cortex-native', 'bin'));
  assert.equal(bridge.defaultNativeBinDir({ platform: 'win32', env: {}, homeDir: 'home' }),
    path.join('home', 'AppData', 'Local', 'SYNK', 'cortex-native', 'bin'));
  assert.equal(bridge.defaultNativeBinDir({ platform: 'linux', env: {} }), '/srv/synk-auto/bin');
  assert.equal(bridge.defaultNativeBinDir({ platform: 'linux', env: { SYNK_CORTEX_BIN_DIR: '/override' } }), '/override');
  assert.equal(bridge.hashedBinaryName('ABCDEF'.repeat(10), 'win32'), 'synk-cortex-abcdefabcdef.exe');
  assert.equal(bridge.hashedBinaryName('ABCDEF'.repeat(10), 'linux'), 'synk-cortex-abcdefabcdef');
  assert.equal(bridge.parseNativeMode({}), 'auto');
  assert.equal(bridge.parseNativeMode(nativeEnv(' ')), 'auto');
  assert.equal(bridge.parseNativeMode(nativeEnv(' REQUIRE ')), 'require');
  assert.throws(() => bridge.parseNativeMode(nativeEnv('true')), { code: 'CORTEX_NATIVE_MODE_INVALID' });
});

test('off는 핀을 읽거나 기동하지 않고 JS 응답을 한 번만 정규화한다', async () => {
  let calls = 0;
  const reply = await bridge.runNativeCommand({
    env: nativeEnv('off'), pinsPath: null, payload: { x: 1 }, spawnImpl: assert.fail, onWarn: assert.fail,
    jsFallback: async payload => { calls++; return { ok: false, exitCode: 3, result: payload }; },
  });
  assert.deepEqual(reply, { ok: false, exitCode: 3, result: { x: 1 }, meta: { engine: 'js', reason: 'mode_off' } });
  assert.equal(calls, 1);
});

test('핀 문법과 해시 길이가 어긋나면 실행 경로를 만들지 않는다', t => {
  const f = fixture(t);
  const pins = common.readJsonSafeSync(f.pinsPath);
  for (const change of [{ schema: 'other' }, { protocolVersion: 0 }, { protocolVersion: 1.5 }, { binaries: [] }]) {
    common.writeJsonAtomicSync(f.pinsPath, { ...pins, ...change });
    assert.equal(bridge.verifyPinnedBinary(f).reason, 'PINS_INVALID');
  }
  pins.binaries[bridge.platformKey()].sha256 = '../wrong';
  common.writeJsonAtomicSync(f.pinsPath, pins);
  assert.equal(bridge.verifyPinnedBinary(f).reason, 'PIN_INVALID');
});

for (const [kind, reason] of [
  ['empty', 'PIN_NOT_CONFIGURED'], ['missing', 'BINARY_NOT_FOUND'], ['short', 'BINARY_SIZE_MISMATCH'],
  ['tampered', 'BINARY_HASH_MISMATCH'], ['link', 'BINARY_SYMLINK_OR_NOT_FILE'], ['directory', 'BINARY_SYMLINK_OR_NOT_FILE'],
]) {
  test('기동 전 ' + kind + ' 상태에서 auto만 한 번 JS로 처리하고 require는 거부한다', async t => {
    const f = fixture(t, kind);
    assert.deepEqual(bridge.verifyPinnedBinary(f), { available: false, reason, protocolVersion: 1 });
    const warnings = [];
    let calls = 0;
    let starts = 0;
    const args = {
      ...f, isMutating: true, onWarn: w => warnings.push(w),
      spawnImpl() { starts++; throw new Error('unexpected'); },
      jsFallback() { calls++; return 'fallback'; },
    };
    const reply = await bridge.runNativeCommand({ ...args, env: nativeEnv('auto') });
    assert.deepEqual(reply, { ok: true, exitCode: 0, result: 'fallback', meta: { engine: 'js', reason } });
    await assert.rejects(bridge.runNativeCommand({ ...args, env: nativeEnv('require') }), {
      code: 'CORTEX_NATIVE_REQUIRED_UNAVAILABLE', reason,
    });
    assert.deepEqual(warnings, [reason]);
    assert.deepEqual([calls, starts], [1, 0]);
  });
}

test('핀 검증 후 실제 표준 입출력 왕복과 JS의 엔진을 별도로 확인하고 결과 바이트를 비교한다', async t => {
  const f = fixture(t);
  assert.deepEqual(bridge.verifyPinnedBinary(f), {
    available: true, binPath: f.binPath, sha256: f.sha256, size: f.size, protocolVersion: 1,
  });
  const args = { ...f, payload: { value: '가나다\n라', list: [false, null, 3] } };
  const rust = await bridge.runNativeCommand({ ...args, env: nativeEnv('require'), jsFallback: assert.fail });
  const js = await bridge.runNativeCommand({
    ...args, env: nativeEnv('off'), jsFallback: echo => ({ echo, root: f.workspaceRoot }),
  });
  assert.equal(rust.meta.engine, 'rust');
  assert.equal(js.meta.engine, 'js');
  assert.equal(rust.meta.protocolVersion, 1);
  assert.ok(rust.meta.elapsedMs >= 0);
  assert.equal(rust.error, null);
  assert.deepEqual(bridge.normalizeParityOutput(js), {
    ok: true, exitCode: 0, result: { echo: args.payload, root: f.workspaceRoot },
  });
  assert.equal(JSON.stringify(bridge.normalizeParityOutput(rust)), JSON.stringify(bridge.normalizeParityOutput(js)));
});

test('정상적인 업무 거절 응답은 JS로 돌리지 않는다', async t => {
  const reply = await bridge.runNativeCommand({
    ...fixture(t), env: nativeEnv('auto'), payload: { behavior: 'reject' }, jsFallback: assert.fail,
  });
  assert.equal(reply.meta.engine, 'rust');
  assert.deepEqual(bridge.normalizeParityOutput(reply), { ok: false, exitCode: 2, result: null });
  assert.deepEqual(reply.error, { code: 'INVALID' });
});

test('쓰기 명령은 크래시, 시그널, 손상 JSON, 프로토콜과 요청 ID 불일치, 시간 초과 후 다시 실행하지 않는다', async t => {
  const f = fixture(t);
  let calls = 0;
  const killed = [];
  for (const behavior of ['crash', 'signal', 'malformed', 'partial', 'bad-meta', 'mismatch', 'wrong-id', 'hang']) {
    await assert.rejects(bridge.runNativeCommand({
      ...f, cmd: 'wal', env: nativeEnv('auto'), payload: { behavior }, isMutating: true,
      jsFallback() { calls++; }, timeoutMs: behavior === 'hang' ? 250 : 5000,
      spawnImpl(...args) {
        const child = spawnScript(...args);
        const kill = child.kill.bind(child);
        child.kill = signal => { killed.push(signal); return kill(signal); };
        return child;
      },
    }), { code: 'CORTEX_NATIVE_MUTATING_CRASH_RECOVERY_REQUIRED' }, behavior);
    assert.equal(calls, 0);
  }
  assert.deepEqual(killed, ['SIGKILL']);
});

test('읽기 명령의 실행 중 장애는 auto에서만 경고한 뒤 JS를 한 번 실행한다', async t => {
  const f = fixture(t);
  for (const behavior of ['crash', 'malformed', 'partial', 'bad-meta', 'mismatch', 'wrong-id', 'hang']) {
    const warnings = [];
    let calls = 0;
    const args = {
      ...f, payload: { behavior }, isMutating: false, timeoutMs: behavior === 'hang' ? 200 : 5000,
      onWarn: w => warnings.push(w), jsFallback() { calls++; return 'retried'; },
    };
    const reply = await bridge.runNativeCommand({ ...args, env: nativeEnv('auto') });
    assert.deepEqual(reply.meta, { engine: 'js', reason: 'native_runtime_fallback' });
    assert.equal(reply.result, 'retried');
    await assert.rejects(bridge.runNativeCommand({ ...args, env: nativeEnv('require') }));
    assert.equal(calls, 1);
    assert.equal(warnings.length, 1);
  }
});

test('청소는 활성 전체 해시와 접두어, 최신 3판, 14일 내 접근, 잠긴 파일, 다른 이름과 링크를 보존한다', t => {
  const binDir = workspace(t);
  const nowMs = Math.floor(Date.now() / 1000) * 1000;
  function make(id, age, lastUse = age) {
    const file = path.join(binDir, bridge.hashedBinaryName(id.repeat(64), id === 'a' ? 'linux' : 'win32'));
    fs.writeFileSync(file, id);
    fs.utimesSync(file, new Date(nowMs - lastUse * day), new Date(nowMs - age * day));
    return file;
  }
  const hash = make('a', 100);
  const prefix = make('b', 90);
  const recent = make('c', 60, 2);
  const boundary = make('d', 55, 14);
  const latest = [make('1', 1), make('2', 3), make('3', 14.5)];
  const expired = make('4', 15);
  const busy = make('5', 50);
  const denied = make('6', 60);
  const mapped = make('8', 80);
  const other = path.join(binDir, 'synk-cortex-123456789abc.exe.bak');
  fs.writeFileSync(other, 'preserve');
  fs.utimesSync(other, 1, 1);
  const link = path.join(binDir, bridge.hashedBinaryName('7'.repeat(64)));
  fs.symlinkSync(workspace(t), link, 'junction');
  const unlink = fs.unlinkSync;
  const mock = t.mock.method(fs, 'unlinkSync', file => {
    if (file === mapped) throw Object.assign(new Error(), { code: 'EACCES' });
    if (file === busy || file === denied) throw Object.assign(new Error(), { code: file === busy ? 'EBUSY' : 'EPERM' });
    unlink(file);
  });
  const result = bridge.pruneOldNativeBinaries({ binDir, nowMs, activeHashes: ['A'.repeat(64), 'b'.repeat(12)] });
  mock.mock.restore();
  assert.deepEqual(result, { kept: 7, removed: 1, skippedLocked: 3 });
  for (const file of [hash, prefix, recent, boundary, ...latest, busy, denied, mapped, other, link]) assert.ok(fs.existsSync(file), file);
  assert.equal(fs.existsSync(expired), false);
});

const rpc = { url: 'https://tenant-123.supabase.co', key: 'fake-key', rpc: 'ingest_anon_micro_signal', args: { v: 1 } };
const networkError = { ok: false, retry: true, reason: 'NETWORK' };
test('CA1 벽시계가 5초 역행해도 REST 응답과 본문 처리 뒤 남은 예산만 Edge에 준다', async t => {
  let wall = 10_000;
  t.mock.method(Date, 'now', () => wall);
  const signals = t.mock.method(AbortSignal, 'timeout');
  for (const [bodyMs, expect] of [[20, { ok: true }], [100, networkError], [105, networkError]]) {
    let tick = 0;
    const calls = [];
    const reply = await callRpc({
      ...rpc, env: {}, timeoutMs: 200, monotonicClock: () => tick,
      fetchImpl: async (url, options) => {
        calls.push([url, options]);
        if (calls.length > 1) return { status: 204 };
        wall -= 5000;
        tick += 100;
        return { status: 406, async text() { tick += bodyMs; return '{"code":"PGRST106"}'; } };
      },
    });
    assert.deepEqual(reply, expect);
    assert.equal(calls.length, expect.ok ? 2 : 1);
    if (expect.ok) {
      assert.match(calls[1][0], /\/functions\/v1\/tier4-drain\//);
      assert.equal(calls[0][1].body, calls[1][1].body);
    }
  }
  assert.deepEqual(signals.mock.calls.map(x => x.arguments[0]), [200, 80, 200, 200]);
});

test('Supabase ref의 우선순위와 빈 목록 및 잘못된 환경변수의 일괄 거부', () => {
  const env = { SYNK_SUPABASE_ALLOWED_REFS: ' TENANT-123, Other ' };
  assert.deepEqual(resolveAllowedSupabaseRefs(env, { hasCustomFetch: true }), ['tenant-123', 'other']);
  assert.equal(resolveAllowedSupabaseRefs(env, { allowedRefs: null }), null);
  const refs = new Set(['TENANT-123']);
  assert.equal(resolveAllowedSupabaseRefs(env, { allowedRefs: refs }), refs);
  assert.equal(resolveAllowedSupabaseRefs({}, { hasCustomFetch: true }), null);
  assert.equal(resolveAllowedSupabaseRefs({ NODE_TEST_CONTEXT: 'child' }), DEFAULT_ALLOWED_SUPABASE_REFS);
  assert.equal(resolveAllowedSupabaseRefs({}, { hasCustomFetch: 'true' }), DEFAULT_ALLOWED_SUPABASE_REFS);
  for (const value of ['*', 'tenant-123,*', 'a', 'abc,', 'abc,,def', 'a_b', 'tenant.example', 'a'.repeat(41)]) {
    assert.throws(() => resolveAllowedSupabaseRefs({ SYNK_SUPABASE_ALLOWED_REFS: value }), { code: 'SUPABASE_ALLOWED_REFS_INVALID' });
  }
  assert.equal(assertSupabaseUrl(rpc.url, { allowedRefs: refs }), rpc.url);
  assert.throws(() => assertSupabaseUrl(rpc.url, { allowedRefs: [] }), /SUPABASE_URL_REJECTED/);
  assert.throws(() => assertSupabaseUrl(rpc.url, { allowedRefs: ['*'] }), /SUPABASE_URL_REJECTED/);
  assert.throws(() => assertSupabaseUrl(rpc.url, { allowedRefs: ['tenant-123', '*'] }), /SUPABASE_URL_REJECTED/);
  assert.equal(assertSupabaseUrl('http://127.0.0.1:8080', { allowLocalhost: true, allowedRefs: [] }), 'http://127.0.0.1:8080');
});

test('테스트 주입이 없는 새 프로세스는 운영과 리허설 두 프로젝트에만 키를 보낸다', () => {
  assert.ok(Object.isFrozen(DEFAULT_ALLOWED_SUPABASE_REFS));
  assert.deepEqual(DEFAULT_ALLOWED_SUPABASE_REFS, ['qiwxeddwwnzkwalpsuty', 'baasvefzinrxaryksayl']);
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  delete env.SYNK_SUPABASE_ALLOWED_REFS;
  const script = [
    "import assert from 'node:assert/strict';",
    "import { callRpc, resolveAllowedSupabaseRefs, DEFAULT_ALLOWED_SUPABASE_REFS as allowed } from './tools/원장드레인.mjs';",
    "assert.equal(resolveAllowedSupabaseRefs(), allowed);",
    "const urls = []; globalThis.fetch = async url => { urls.push(url); return { status: 204 }; };",
    "const call = ref => callRpc({ url: 'https://' + ref + '.supabase.co', key: 'fake', rpc: 'ingest_anon_micro_signal', args: {} });",
    "await assert.rejects(call('attacker'), /SUPABASE_URL_REJECTED/);",
    "for (const ref of allowed) assert.deepEqual(await call(ref), { ok: true });",
    "assert.deepEqual(urls.map(url => new URL(url).hostname.split('.')[0]), allowed);",
  ].join('\n');
  for (const context of [undefined, '1']) {
    if (context) env.NODE_TEST_CONTEXT = context;
    const proc = spawnSync(process.execPath, ['--input-type=module', '-e', script], { env, cwd: repo, encoding: 'utf8' });
    assert.equal(proc.status, 0, proc.stderr);
  }
});

test('callRpc부터 main까지 주입한 ref를 검증하며 거부 시 요청과 스풀 변경은 없다', async t => {
  const spoolDir = workspace(t);
  const file = path.join(spoolDir, 'seg-' + Date.now() + '-1.jsonl');
  const payload = JSON.stringify({ rpcName: rpc.rpc, rpcArgs: rpc.args }) + '\n';
  fs.writeFileSync(file, payload);
  const salt = 'z'.repeat(64);
  let calls = 0;
  const fetchImpl = async () => { calls++; return { status: 200 }; };
  const blocked = 'https://attacker.supabase.co';
  const env = {
    SYNK_SUPABASE_ALLOWED_REFS: 'tenant-123', SYNK_SUPABASE_URL: blocked, SYNK_SUPABASE_SERVICE_ROLE_KEY: rpc.key,
    SYNK_LEARNING_LOCAL_SALT: salt, SYNK_LEARNING_SPOOL_DIR: spoolDir,
  };
  const options = { ...rpc, url: blocked, env, fetchImpl, salt, spoolDir };
  const rejected = /SUPABASE_URL_REJECTED: 허용되지 않은 Supabase 프로젝트 ref다/;
  await assert.rejects(callRpc(options), rejected);
  await assert.rejects(callRpc({ ...options, env: {}, allowedRefs: ['tenant-123'] }), rejected);
  assert.throws(() => createTransport(options), rejected);
  await assert.rejects(drain(options), rejected);
  const errors = [];
  const cli = { env, fetchImpl, homeDir: spoolDir, log() {}, err: msg => errors.push(msg) };
  assert.equal(await main([], cli), 1);
  assert.match(errors.pop(), rejected);
  env.SYNK_SUPABASE_URL = rpc.url;
  env.SYNK_SUPABASE_ALLOWED_REFS = 'tenant-123,*';
  assert.equal(await main([], cli), 1);
  assert.match(errors.pop(), /SUPABASE_ALLOWED_REFS_INVALID/);
  assert.equal(await main([], { ...cli, allowedRefs: [] }), 1);
  assert.match(errors.pop(), rejected);
  assert.equal(calls, 0);
  assert.equal(fs.readFileSync(file, 'utf8'), payload);
  env.SYNK_SUPABASE_ALLOWED_REFS = 'TENANT-123';
  assert.equal(await main([], cli), 0);
  assert.equal(calls, 1);
  assert.equal(fs.existsSync(file), false);
});

test('PC 편성기와 자동화 서버는 명시적인 프로젝트 목록을 실드레인 프로세스에만 넘긴다', async t => {
  const { JOB_ENV_KEYS, pickEnv } = await import('../tools/단순편성실행.mjs');
  const { 작업표, 맥락 } = await import('../tools/자동화서버/lib/작업.mjs');
  const env = {
    SYNK_SUPABASE_ALLOWED_REFS: 'tenant-123', SYNK_SUPABASE_URL: rpc.url,
    SYNK_SUPABASE_SERVICE_ROLE_KEY: rpc.key, UNRELATED: 'other',
  };
  assert.equal(pickEnv(env, JOB_ENV_KEYS['ledger-drain-live']).SYNK_SUPABASE_ALLOWED_REFS, 'tenant-123');
  for (const job of ['origin-autonomy', 'ledger-drain']) {
    assert.equal(pickEnv(env, JOB_ENV_KEYS[job]).SYNK_SUPABASE_ALLOWED_REFS, undefined);
  }
  const data = workspace(t);
  const spool = path.join(data, 'ledger-spool');
  fs.mkdirSync(spool);
  fs.writeFileSync(path.join(spool, 'seg-1-1.jsonl'), '{}\n');
  let child;
  const c = 맥락({
    env, p: { data }, log() {},
    async run(_node, _args, options) { child = options.env; return { code: 0, out: '{"ok":true}' }; },
  });
  assert.equal((await 작업표['ledger-drain'](c)).status, 'ok');
  assert.equal(child.SYNK_SUPABASE_ALLOWED_REFS, 'tenant-123');
  assert.equal(child.UNRELATED, undefined);
});

// 이 계약들이 사용하는 JSON Schema 키워드를 실제 직렬화한 값에 적용한다.
function conforms(value, schema, root = schema) {
  if (typeof schema === 'boolean') return schema;
  const check = s => conforms(value, s, root);
  if (schema.$ref && !check(schema.$ref.slice(2).split('/').reduce((node, k) => node[k], root))) return false;
  if (schema.allOf && !schema.allOf.every(check)) return false;
  if (schema.anyOf && !schema.anyOf.some(check)) return false;
  if (schema.oneOf && schema.oneOf.filter(check).length !== 1) return false;
  if (schema.not !== undefined && check(schema.not)) return false;
  if (schema.if !== undefined) {
    const branch = check(schema.if) ? schema.then : schema.else;
    if (branch !== undefined && !check(branch)) return false;
  }
  if (Object.hasOwn(schema, 'const') && value !== schema.const) return false;
  if (schema.enum && !schema.enum.includes(value)) return false;
  const type = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
  const matches = t => t === 'integer' ? Number.isInteger(value) : type === t;
  if (schema.type && ![].concat(schema.type).some(matches)) return false;
  if (type === 'number' && (value < schema.minimum || value > schema.maximum)) return false;
  if (type === 'array' && schema.items !== undefined && !value.every(item => conforms(item, schema.items, root))) return false;
  if (type === 'string') {
    const length = [...value].length;
    if (length < schema.minLength || length > schema.maxLength || (schema.pattern && !new RegExp(schema.pattern, 'u').test(value))) return false;
    if (schema.format === 'uuid' && !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)) return false;
    if (schema.format === 'date-time' && !Number.isFinite(Date.parse(value))) return false;
  }
  if (type === 'object') {
    if (schema.required?.some(k => !Object.hasOwn(value, k))) return false;
    for (const [k, v] of Object.entries(value)) {
      if (Object.hasOwn(schema.properties ?? {}, k)) {
        if (!conforms(v, schema.properties[k], root)) return false;
      } else if (schema.additionalProperties === false) return false;
    }
  }
  return true;
}
const schemaOf = name => JSON.parse(read('packages/synk-core/contracts/v1/' + name + '.schema.json'));

test('CA3 스키마의 조합, 조건 분기와 배열 원소의 길이 및 상한을 검사한다', () => {
  const schema = {
    $defs: { score: { type: 'integer', maximum: 3 } },
    type: 'array',
    items: {
      allOf: [
        { anyOf: [{ type: 'string' }, { $ref: '#/$defs/score' }] },
        { not: { const: 0 } },
      ],
      if: { type: 'string' }, then: { maxLength: 1 }, else: { minimum: 0 },
    },
  };
  assert.ok(conforms([1, 3, '🎵'], schema));
  for (const invalid of [false, 4, 0, -1, '🎵a']) assert.equal(conforms([1, invalid], schema), false);
  assert.equal(conforms([], { items: false }), true);
  assert.equal(conforms([1], { items: false }), false);
  assert.equal(conforms(1, { if: false, else: false }), false);
  const { violations } = schemaOf('scan-report').properties;
  assert.equal(conforms([{ rule: 'bad' }], violations), false);
});

test('CA6 포집 세 종류와 원장 스풀의 실제 JSONL 레코드가 계약과 일치한다', async t => {
  const spoolDir = workspace(t);
  const capture = require('../tools/lib/고유학습포집.js');
  const { appendSpoolRecord } = require('../tools/lib/원장스풀러.js');
  const options = { spoolDir, seed: 'fixture-20261213', taskSignature: 'sample', source: 'loop' };
  for (const result of [
    await capture.captureDecisionTrace({ ...options, chosenAction: { score: 2 } }),
    await capture.captureTasteDiff({ ...options, aiDraftPayload: {}, humanFinalPayload: {} }),
    await capture.captureDelayedReward({ ...options, rewardHorizon: 'AD_WATCH_7D', rawOutcomeValue: 4 }),
    await appendSpoolRecord({ schema: 'synk-cortex-spool-record/v1', recordKind: 'decision_trace',
      traceId: capture.deterministicUuid('sample'), createdAt: new Date().toISOString(), payload: { n: 1 } }, { spoolDir }),
    await appendSpoolRecord({ rpcName: 'ingest_anon_micro_signal', rpcArgs: {} }, { spoolDir }),
  ]) assert.equal(result.ok, true, JSON.stringify(result));
  const records = fs.readdirSync(spoolDir).filter(n => n.endsWith('.jsonl'))
    .flatMap(n => fs.readFileSync(path.join(spoolDir, n), 'utf8').trim().split('\n').map(line => JSON.parse(line)));
  const spool = schemaOf('spool-record');
  assert.equal(records.length, 5);
  for (const r of records) {
    const schema = r.trace_id ? spool.$defs.capture : r.rpcName ? spool.$defs.rpc : spool;
    assert.ok(conforms(r, schema), JSON.stringify(r));
    const incomplete = { ...r };
    delete incomplete[schema.required[0]];
    assert.equal(conforms(incomplete, schema), false);
  }
});

test('CA6 실제 WAL 기록과 복구 기록은 같은 v1 형식과 연속 순번을 쓴다', async t => {
  const wal = await import('../tools/worker-loop/win32-wal-legacy.mjs');
  const repoRoot = workspace(t); const runId = 'contract';
  const sourcePath = path.join(repoRoot, 'source');
  fs.writeFileSync(sourcePath, 'new');
  for (const name of ['modify', 'delete']) fs.writeFileSync(path.join(repoRoot, name), 'old');
  const baseStartHash = common.sha256Hex('old'); const sourceHash = common.sha256Hex('new');
  const entries = [
    { op: 'CREATE', rel: 'create', baseStartHash: null, sourcePath, sourceHash },
    { op: 'MODIFY', rel: 'modify', baseStartHash, sourcePath, sourceHash },
    { op: 'DELETE', rel: 'delete', baseStartHash },
  ];
  assert.throws(() => wal.commitWithWal({ repoRoot, runId, entries, __testCrashAfter: 'STEP3_DELETED:2' }),
    { code: 'SIMULATED_CRASH' });
  const recovery = wal.recoverOrRollbackWal({ repoRoot, runId });
  assert.equal(recovery.code, 0, JSON.stringify(recovery));
  const rows = fs.readFileSync(path.join(recovery.archiveDir, 'wal.jsonl'), 'utf8').trim().split('\n').map(line => JSON.parse(line));
  const schema = schemaOf('wal-protocol');
  assert.deepEqual(new Set(rows.map(r => r.step)), new Set(schema.properties.step.enum));
  for (const [i, r] of rows.entries()) {
    assert.ok(conforms(r, schema), JSON.stringify(r));
    assert.equal(r.runId, runId);
    assert.equal(r.seq, i + 1);
    assert.equal(conforms({ ...r, step: 'INVALID' }, schema), false);
  }

  // 다른 구현체가 v1 필수 필드만 쓴 경우도 세 연산을 모두 역순 복구한다.
  assert.throws(() => wal.commitWithWal({ repoRoot, runId, entries, __testCrashAfter: 'STEP3_DELETED:2' }),
    { code: 'SIMULATED_CRASH' });
  const journal = path.join(wal.walDirFor(repoRoot, runId), 'wal.jsonl');
  const minimal = fs.readFileSync(journal, 'utf8').trim().split('\n').map(line => {
    const row = JSON.parse(line);
    return Object.fromEntries(schema.required.map(key => [key, row[key]]));
  });
  for (const row of minimal) assert.ok(conforms(row, schema), JSON.stringify(row));
  fs.writeFileSync(journal, minimal.map(row => JSON.stringify(row)).join('\n') + '\n');
  const recovered = wal.recoverOrRollbackWal({ repoRoot, runId });
  assert.equal(recovered.code, 0, JSON.stringify(recovered));
  assert.equal(fs.existsSync(path.join(repoRoot, 'create')), false);
  for (const name of ['modify', 'delete']) assert.equal(fs.readFileSync(path.join(repoRoot, name), 'utf8'), 'old');
  const seq = fs.readFileSync(path.join(recovered.archiveDir, 'wal.jsonl'), 'utf8').trim().split('\n').map(line => JSON.parse(line).seq);
  assert.deepEqual(seq, Array.from({ length: seq.length }, (_, i) => i + 1));
});

test('A1, CA4, CA6 소수 시간 예산을 정수로 전송하며 실제 IPC 양방향과 사용 시각을 검증한다', async t => {
  const fixtureArgs = fixture(t);
  const { binPath, binDir, pinsPath } = fixtureArgs;
  const frames = path.join(binDir, 'frames.json');
  const past = new Date(Date.now() - day * 40);
  fs.utimesSync(binPath, past, past);
  assert.equal(bridge.pruneOldNativeBinaries({ binDir, pinsPath, keepLatest: 0 }).kept, 1);
  const result = await bridge.runNativeCommand({ ...fixtureArgs, env: nativeEnv('require'), timeoutMs: 4000.75,
    payload: { behavior: 'frames', frames }, jsFallback: assert.fail });
  assert.equal(result.ok, true);
  const [req, resp] = JSON.parse(fs.readFileSync(frames, 'utf8'));
  const schema = schemaOf('ipc-ndjson');
  assert.equal(req.timeoutMs, 4000);
  assert.equal(req.requestId, resp.requestId);
  assert.ok(conforms(req, schema) && conforms(resp, schema));
  assert.equal(conforms({ ...req, timeoutMs: 4000.75 }, schema), false);
  assert.equal(conforms({ ...resp, meta: { ...resp.meta, engine: 'unknown' } }, schema), false);
  assert.ok(fs.statSync(binPath).atimeMs > Date.now() - day);
  fs.unlinkSync(pinsPath);
  assert.equal(bridge.pruneOldNativeBinaries({ binDir, pinsPath, keepLatest: 0 }).kept, 1);
});

test('CA2, CA3 기동 실패만 auto로 돌리며 상태 변경 명령은 기동 후 재실행하지 않는다', async t => {
  const f = fixture(t);
  let fallbacks = 0;
  const jsFallback = () => ++fallbacks;
  const missing = () => spawn(path.join(f.binDir, 'absent'), [], { stdio: ['pipe', 'pipe', 'ignore'] });
  for (const spawnImpl of [missing, () => { throw Object.assign(new Error('blocked'), { code: 'EACCES' }); }]) {
    const opts = { ...f, cmd: 'wal-commit', jsFallback, spawnImpl };
    const r = await bridge.runNativeCommand({ ...opts, env: nativeEnv('auto') });
    assert.equal(r.meta.reason, 'native_start_failed');
    await assert.rejects(bridge.runNativeCommand({ ...opts, env: nativeEnv('require') }), /ENOENT|blocked/);
  }
  for (const cmd of ['wal', 'wal-commit', 'wal-recover', 'ledger', 'ledger-drain', 'net', 'vault-encrypt']) {
    await assert.rejects(bridge.runNativeCommand({ ...f, cmd, payload: { behavior: 'crash' }, jsFallback, env: nativeEnv('auto') }),
      { code: 'CORTEX_NATIVE_MUTATING_CRASH_RECOVERY_REQUIRED' });
  }
  assert.equal(fallbacks, 2);
});

test('A3 Windows 경로 철자가 달라도 대상 파일을 폴더로 오인하지 않는다', t => {
  const dir = workspace(t); const file = path.join(dir, 'out.json');
  fs.writeFileSync(file, 'x');
  const root = process.platform === 'win32' ? dir.toUpperCase() : dir;
  assert.doesNotThrow(() => common.assertNoSymlinkChain(root, file));
  assert.throws(() => common.assertNoSymlinkChain(root, path.join(file, 'child')), { code: 'ENOTDIR' });
});
