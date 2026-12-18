import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import bridge from '../tools/lib/cortex-native-bridge.cjs';

function fixture(t, content = 'candidate') {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cortex-bridge-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const binDir = path.join(root, 'bin');
  fs.mkdirSync(binDir);
  const pinsPath = path.join(root, 'pins.json');
  const sha256 = createHash('sha256').update(content).digest('hex');
  const pin = { sha256, size: Buffer.byteLength(content) };
  const pins = { schema: 'synk-cortex-native-pins/v1', protocolVersion: 1, binaries: { [bridge.platformKey()]: pin } };
  const save = () => fs.writeFileSync(pinsPath, JSON.stringify(pins));
  save();
  const file = path.join(binDir, bridge.hashedBinaryName(sha256));
  fs.writeFileSync(file, content);
  return { binDir, pinsPath, file, pin, save };
}

test('같은 지문은 한 번 해시하고 같은 크기 변조, 핀 뒷자리 교체, 링크 교체를 거부한다', t => {
  const f = fixture(t);
  const verify = () => bridge.verifyPinnedBinary(f);
  const open = fs.openSync;
  let reads = 0;
  t.mock.method(fs, 'openSync', (file, ...args) => {
    if (file === f.file) reads++;
    return open(file, ...args);
  });
  assert.equal(verify().available, true);
  assert.equal(verify().size, f.pin.size);
  assert.equal(reads, 1);
  const original = f.pin.sha256;
  f.pin.sha256 = original.slice(0, 12) + 'f'.repeat(52);
  f.save();
  assert.equal(verify().reason, 'BINARY_HASH_MISMATCH');
  f.pin.sha256 = original;
  f.save();
  fs.writeFileSync(f.file, 'different');
  fs.utimesSync(f.file, 1, 1);
  assert.equal(verify().reason, 'BINARY_HASH_MISMATCH');
  fs.writeFileSync(f.file, 'different size');
  assert.equal(verify().reason, 'BINARY_SIZE_MISMATCH');
  fs.writeFileSync(f.file, 'candidate');
  assert.equal(verify().available, true);
  fs.renameSync(f.binDir, f.binDir + '-real');
  fs.symlinkSync(f.binDir + '-real', f.binDir, process.platform === 'win32' ? 'junction' : 'dir');
  assert.equal(verify().reason, 'BINARY_SYMLINK_OR_NOT_FILE');
});

test('실행 파일의 마지막 부분에서 같은 길이로 한 바이트가 바뀌어도 검증에 실패한다', t => {
  const bytes = Buffer.alloc(2 * 512 * 1024 + 1, 90);
  const f = fixture(t, bytes);
  assert.equal(bridge.verifyPinnedBinary(f).available, true);
  bytes[bytes.length - 1] ^= 1;
  fs.writeFileSync(f.file, bytes);
  fs.utimesSync(f.file, 1, 1);
  assert.equal(bridge.verifyPinnedBinary(f).reason, 'BINARY_HASH_MISMATCH');
});

test('사용 시각을 매번 쓰지 않고 동기와 비동기 호출을 파일 생성 없이 센다', async t => {
  const f = fixture(t);
  const before = bridge.getNativeUsageStats();
  const update = t.mock.method(fs, 'utimesSync');
  const run = () => bridge.runNativeCommandSync({
    ...f, cmd: 'import-graph', env: { SYNK_CORTEX_NATIVE: 'require' },
    spawnImpl(bin, args, { input }) {
      const { requestId } = JSON.parse(input);
      const meta = { engine: 'rust', protocolVersion: 1, elapsedMs: 0 };
      return { status: 0, stdout: Buffer.from(JSON.stringify({ requestId, ok: true, exitCode: 0, result: {}, meta, error: null })) };
    },
  });
  run();
  run();
  assert.equal(update.mock.callCount(), 0);
  const js = { cmd: 'import-graph', env: { SYNK_CORTEX_NATIVE: 'off' }, jsFallback: () => [] };
  bridge.runNativeCommandSync(js);
  await bridge.runNativeCommand(js);
  const stats = bridge.getNativeUsageStats();
  assert.deepEqual(stats, { native: before.native + 2, fallback: before.fallback + 2 });
  stats.native = 0;
  assert.equal(bridge.getNativeUsageStats().native, before.native + 2);
  assert.deepEqual(fs.readdirSync(f.binDir), [path.basename(f.file)]);
});

test('명령 목록만 일시 잠금에서 한 번 더 확인하고 명시적인 실패는 반복하지 않는다', t => {
  const require = createRequire(import.meta.url);
  const key = require.resolve('../tools/lib/cortex-native-bridge.cjs');
  const previous = require.cache[key];
  const answers = [];
  const probe = t.mock.method(require('node:child_process'), 'spawnSync', (_file, args) => {
    assert.deepEqual(args, ['--optional-commands']);
    return answers.shift();
  });
  let isolated;
  try {
    delete require.cache[key];
    isolated = require(key);
  } finally {
    require.cache[key] = previous;
  }
  const f = fixture(t);
  const verify = () => isolated.verifyForCommand(f.pinsPath, f.binDir, 'retired-paths');
  answers.push({ status: 2 });
  assert.equal(verify().reason, 'COMMAND_LIST_UNAVAILABLE');
  assert.equal(probe.mock.callCount(), 1);
  answers.push({ status: null }, { status: null });
  assert.equal(verify().reason, 'COMMAND_LIST_UNAVAILABLE');
  assert.equal(probe.mock.callCount(), 3);
  answers.push({ error: { code: 'EBUSY' }, status: null }, { status: 0, stdout: 'retired-paths\n' });
  assert.ok(verify().available);
  assert.ok(verify().available);
  assert.equal(probe.mock.callCount(), 5);
});

test('연속 검사는 요청마다 응답과 핀을 확인하고 실패한 요청을 다시 실행하지 않는다', async t => {
  const require = createRequire(import.meta.url);
  const key = require.resolve('../tools/lib/cortex-native-bridge.cjs');
  const previous = require.cache[key];
  t.mock.method(require('node:child_process'), 'spawnSync', () =>
    ({ status: 0, stdout: 'solio-isolation-stream\n' }));
  let isolated;
  try {
    delete require.cache[key];
    isolated = require(key);
  } finally { require.cache[key] = previous; }
  const payload = { repoRoot: process.cwd(), bundlePaths: [], skipSource: false };
  const env = { SYNK_CORTEX_NATIVE: 'require' };
  assert.equal(isolated.openIsolationStream({ env: { SYNK_CORTEX_NATIVE: 'off' } }), null);
  for (const [fault, reason] of [
    ['id', /RESPONSE_INVALID/], ['extra', /STREAM_EXTRA/], ['protocol', /STREAM_INVALID/],
    ['exit', /STREAM_EXIT/], ['timeout', /NATIVE_TIMEOUT/], ['pin', /PIN_CHANGED/],
    ['native', /CORTEX_NATIVE_TIMEOUT/],
  ]) {
    const f = fixture(t, 'test-' + fault);
    let writes = 0;
    const stream = isolated.openIsolationStream({
      ...f, env, timeoutMs: fault === 'timeout' ? 20 : 2000,
      spawnImpl(file, args) {
        assert.equal(file, f.file);
        assert.deepEqual(args, ['solio-isolation', '--stdio-json-stream']);
        const proc = new EventEmitter();
        proc.stdin = new PassThrough();
        proc.stdout = new PassThrough();
        proc.kill = () => { proc.killed = true; proc.emit('close', null, 'SIGKILL'); };
        proc.stdin.on('data', bytes => {
          const request = JSON.parse(bytes);
          const result = { repoRoot: request.workspaceRoot, ok: true, code: 0, violations: [], scannedSourceFiles: 1 };
          const frame = { requestId: request.requestId, exitCode: 0, ok: true, result, error: null,
            meta: { protocolVersion: 1, engine: 'rust', elapsedMs: 1 } };
          if (++writes === 2) {
            if (fault === 'id') frame.requestId = 'old';
            if (fault === 'native') Object.assign(frame, {
              exitCode: 2, ok: false, error: 'CORTEX_NATIVE_TIMEOUT', result: null,
            });
            if (fault === 'protocol') frame.meta.protocolVersion = 9;
            if (fault === 'exit') return proc.emit('close', 1, null);
            if (fault === 'timeout') return;
            if (fault === 'pin') fs.writeFileSync(f.file, 'changed');
          }
          const line = JSON.stringify(frame);
          proc.stdout.write(line.slice(0, 4));
          proc.stdout.write(line.slice(4) + (writes === 2 && fault === 'extra' ? '\n{}\n' : '\n'));
        });
        return proc;
      },
    });
    assert.ok((await stream.scan(payload)).ok);
    await assert.rejects(stream.scan(payload), reason);
    assert.throws(() => stream.scan(payload), reason);
    await assert.rejects(stream.close(), reason);
    assert.equal(writes, 2);
  }
});
