import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test, { before, after, describe } from 'node:test';
import { fileURLToPath } from 'node:url';
import bridge from '../tools/lib/cortex-native-bridge.cjs';
import * as esm from '../tools/lib/cortex-native-bridge.mjs';
import { audit, normalize, reference } from '../tools/정리경로점검.mjs';

const repo = fileURLToPath(new URL('../', import.meta.url));
const name = process.platform === 'win32' ? 'synk-cortex.exe' : 'synk-cortex';
const binDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cortex-retired-'));
const pinsPath = path.join(binDir, 'test-manifest.json');
const pin = { binDir, pinsPath };
const mode = value => ({ ...process.env, SYNK_CORTEX_NATIVE: value });
// Test Git writes must never follow a hook's index or object directory.
const isolated = { ...process.env };
for (const key of ['GIT_DIR', 'GIT_COMMON_DIR', 'GIT_INDEX_FILE', 'GIT_WORK_TREE', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES']) {
  delete isolated[key];
}
const git = (cwd, args, input) => execFileSync('git', args, { cwd, env: isolated, input, windowsHide: true }).toString().trim();

function executable() {
  if (process.env.SYNK_CORTEX_TEST_EXE) return process.env.SYNK_CORTEX_TEST_EXE;
  const dir = process.env.SYNK_CORTEX_NATIVE_BIN_DIR || process.env.SYNK_CORTEX_BIN_DIR;
  if (dir) {
    const plain = path.join(dir, name);
    if (fs.existsSync(plain)) return plain;
    const installed = bridge.verifyForCommand(undefined, dir, 'retired-paths-scan');
    if (installed.available) return installed.binPath;
  }
  const build = execFileSync('cargo', ['build', '--locked', '--release', '--manifest-path', 'tools/Cargo.toml',
    '-p', 'cortex-cli', '--message-format=json'], { cwd: repo, encoding: 'utf8', windowsHide: true, maxBuffer: 16 << 20 });
  return build.trim().split('\n').map(line => JSON.parse(line)).find(x => x.target?.name === 'synk-cortex' && x.executable).executable;
}

after(() => fs.rmSync(binDir, { recursive: true, force: true }));

function fixture(t) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'retired-git-'));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  git(cwd, ['init', '-q', '--template=', '--object-format=sha1']);
  const blob = data => git(cwd, ['hash-object', '-w', '--stdin'], data);
  const scan = (paths, files) => bridge.retiredPathsScan({
    paths, files, workspaceRoot: cwd, ...pin, env: { ...isolated, SYNK_CORTEX_NATIVE: 'require' },
  });
  return { cwd, blob, scan };
}

test('대조 모드는 off이거나 auto에서 핀 파일이 없으면 JS 결과만으로 통과하지 않는다', t => {
  const { cwd, blob } = fixture(t);
  const deletedPaths = ['docs/old.md'];
  git(cwd, ['update-index', '--add', '--cacheinfo', '100644', blob('[docs/old.md]'), 'test.js']);
  const run = (value, options = {}) => audit(true, { ...pin, cwd, deletedPaths, ...options,
    env: { ...isolated, SYNK_CORTEX_NATIVE: value } });
  assert.throws(() => run('off'), { message: 'COMPARE_REQUIRES_NATIVE' });
  assert.throws(() => run('auto', { pinsPath: path.join(binDir, 'missing.json') }),
    { message: 'COMPARE_REQUIRES_NATIVE' });
});

test('대조 모드는 구형 명령이 양성 대조에서만 JS로 전환돼도 실패한다', t => {
  const { cwd, blob } = fixture(t);
  git(cwd, ['update-index', '--add', '--cacheinfo', '100644', blob('no matches'), 'test.js']);
  // 구형 명령의 본 검사만 성공하고 양성 대조 직전에 실행 파일을 잃은 경우다.
  t.mock.method(bridge, 'verifyForCommand', (_pins, _dir, cmd) => ({ available: cmd === 'retired-paths' }));
  const calls = [];
  t.mock.method(bridge, 'runNativeCommandSync', ({ payload }) => {
    calls.push(payload.texts);
    return calls.length === 1 ? { ok: true, result: { hits: [] }, meta: { engine: 'rust' } } : { meta: { engine: 'js' } };
  });
  assert.throws(() => audit(true, {
    cwd, binDir, pinsPath: path.join(binDir, 'missing.json'), deletedPaths: ['docs/old.md'],
    env: { ...isolated, SYNK_CORTEX_NATIVE: 'auto' },
  }), { message: 'COMPARE_REQUIRES_NATIVE' });
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1], ['[docs/old.md] docs/old.md']);
});

test('CJS와 ESM은 동일한 스캐너와 브리지를 내보낸다', () => {
  assert.deepEqual({ ...esm }, bridge);
  assert.equal(typeof esm.retiredPathsScan, 'function');
});

describe('Rust 경로 검사', () => {
  // Exercise the real verification and IPC code without updating the release pins.
  before(() => {
    const binary = executable();
    const commands = execFileSync(binary, ['--commands'], { encoding: 'utf8', windowsHide: true }).trim().split(/\s+/);
    assert.ok(commands.includes('retired-paths') && commands.includes('retired-paths-scan'));
    const data = fs.readFileSync(binary);
    const sha256 = createHash('sha256').update(data).digest('hex');
    fs.copyFileSync(binary, path.join(binDir, bridge.hashedBinaryName(sha256)));
    fs.writeFileSync(pinsPath, JSON.stringify({
      schema: 'synk-cortex-native-pins/v1', protocolVersion: 1,
      binaries: { [bridge.platformKey()]: { sha256, size: data.length } },
    }));
    assert.ok(bridge.verifyForCommand(pinsPath, binDir, 'retired-paths-scan').available);
  });

  test('인덱스의 바이트를 정규화한 전체 문자열과 경계별 적중 쌍이 JS와 같다', t => {
    const { blob, scan } = fixture(t);
    const cases = [
      ['tools/한글.js', String.raw`\uAC00/%EA%B0%80.md \UD83D\uDE00 \uD800!\uDC00 %41%FF %41%ZZ`],
      ['tools/x.js', String.raw`"docs\\old.md" node\tdocs\old.md\n \"docs\old.md\"`],
      ['tools/x.js', "require('./sub/target'); require.resolve('../lib/a.config'); import('./old.ts')"],
      ['tools/x.js', "import '../root'; export * from './mod'; require('./bad\"); from './file.mjsx'"],
      ['tools/x.js', "['a','b',\n`c.md`] 'a' , 'b' 한'a','b' Ⅲ'x','y' 💡'old','leaf'"],
      ['tools/sub/a.js', '[link](sub/old.md) [b](../old.md) [r]: <../가%29%23.md> [z](https://a/b)'],
      ['tools/sub/a.js', '[a]: file.md [b](<문서.md>) [c](./foo) [d](/old.md) [e]:  http://a/b'],
      ['tools/sub/a.js', 'node ./x && cat ../../old.md "${ROOT}/../old.md" $env:DIR/./c $(pwd)/x'],
      ['tools/sub/a.js', 'D:/build/SYNK-appsscript/old.md https://GitHub.com/org/r/tree/ref/old.md'],
      ['tools/sub/a.js', 'https://raw.githubusercontent.com/org/r/ref/old.md "a#b.md?x" "c.MJS#y"'],
      ['root.js', "require('./a//../') 'foo/' , '../b' './a//b.md' '../a.b' './file.1234567890123'"],
      ['tools/x.js', 'aold.md -old.md _old.md .old.md a/old.md old.md_ old.md.x old.md/ old.mdx'],
      ['tools/x.js', '한old.md. old.md. old.md. "file.json" //data/가.md'],
      ['tools/x.js', Buffer.from([0xef, 0xbb, 0xbf, 0xff, 0xc0, 0xed, 0xa0, 0x80, 0x0a, 0xf0, 0x9f])],
      ['root.js', ''],
    ];
    const files = cases.map(([file, data]) => ({ file, hash: blob(data) }));
    const texts = cases.map(([file, data]) => Buffer.from(normalize(file, data.toString())));
    // A whole normalized buffer as a needle detects even byte-preserving changes in order.
    const paths = [...new Set(['old.md', '가/가.md', '😀', '�', '%41%FF', 'docs/old.md',
      'tools/sub/target.js', 'tools/sub/target/index.tsx', 'lib/a.config.cjs', 'a/b/c.md',
      'tools/a/b/c.md', 'tools/sub/sub/old.md', 'tools/old.md', 'tools/가)#.md', 'tools/sub/문서.md',
      'tools/sub/a#b.md', 'tools/file.json', ...texts.map(buf => buf.toString()).filter(Boolean)])];
    const expected = reference(paths, texts);
    assert.ok(expected.some(([i, j]) => i === 2 && paths[j] === 'tools/sub/target/index.tsx'));
    assert.ok(!expected.some(([i, j]) => i === 11 && paths[j] === 'old.md'));
    assert.deepEqual(scan(paths, files), { hits: expected, bytes: texts.reduce((n, b) => n + b.length, 0) });
    const repeated = Array(97).fill(files[2]);
    assert.deepEqual(scan(paths, repeated).hits, reference(paths, repeated.map(() => texts[2])));
  });

  test('빈 파일 목록, 잘못된 파일명과 해시, 누락된 블롭을 구별한다', t => {
    const { scan } = fixture(t);
    assert.deepEqual(scan(['x'], []), { hits: [], bytes: 0 });
    for (const bad of [[], [''], ['x', 'x'], [42], null]) {
      assert.throws(() => scan(bad, []), /INDEX_PATHS?_INVALID/);
    }
    for (const hash of ['A'.repeat(40), '0'.repeat(39), '1'.repeat(41), 'a'.repeat(39) + '\n', '--help', 42]) {
      assert.throws(() => scan(['x'], [{ file: 'x', hash }]), { code: 'INDEX_HASH_INVALID' });
    }
    const hash = '0'.repeat(40);
    for (const file of ['', 'a\0b', 'a\nb', 'a\rb', 42]) {
      assert.throws(() => scan(['x'], [{ file, hash }]), { code: 'INDEX_FILE_INVALID' });
    }
    assert.throws(() => scan(['x'], [{ file: 'x', hash }]), { code: 'INDEX_BLOB_INVALID' });
  });

  // Only the command advertisement is simulated. Legacy matching still runs the
  // release executable, with a separate capability cache for the older pin.
  function olderScanner(t) {
    const require = createRequire(import.meta.url);
    const key = require.resolve('../tools/lib/cortex-native-bridge.cjs');
    const cached = require.cache[key];
    const child = require('node:child_process');
    const spawn = child.spawnSync;
    const probe = t.mock.method(child, 'spawnSync', (file, args, opts) =>
      args[0] === '--optional-commands' ? { status: 0, stdout: 'retired-paths\n' } : spawn(file, args, opts));
    try {
      delete require.cache[key];
      return require(key).retiredPathsScan;
    } finally {
      require.cache[key] = cached;
      probe.mock.restore();
    }
  }

  test('off는 JS만 실행하고 auto는 구형 명령과 JS로 내려가며 require는 지원 여부를 강제한다', t => {
    const { cwd, blob } = fixture(t);
    const deleted = 'docs/보관/옛파일.md';
    const hash = blob('[' + deleted + ']');
    git(cwd, ['update-index', '--add', '--cacheinfo', '100644', hash, 'test.js']);
    const run = (value, opts) => audit(false, { ...pin, cwd, deletedPaths: [deleted], ...opts,
      env: { ...isolated, SYNK_CORTEX_NATIVE: value } });
    const missing = { pinsPath: path.join(binDir, 'missing.json') };
    const before = bridge.getNativeUsageStats();
    const off = run('off');
    assert.deepEqual(bridge.getNativeUsageStats(), before);
    assert.equal(off.rustMs, undefined);
    assert.deepEqual(off.matches, [{ file: 'test.js', path: deleted }]);
    const fast = run('require');
    assert.equal(fast.jsMs, undefined);
    assert.equal(fast.bytes, off.bytes);
    assert.deepEqual(fast.matches, off.matches);
    assert.equal(bridge.getNativeUsageStats().native, before.native + 1);
    assert.throws(() => run('require', missing), { code: 'CORTEX_NATIVE_REQUIRED_UNAVAILABLE', reason: 'PINS_NOT_FOUND' });
    const fallback = run('auto', missing);
    assert.equal(fallback.rustMs, undefined);
    assert.deepEqual(fallback.matches, off.matches);
    t.mock.method(bridge, 'retiredPathsScan', olderScanner(t));
    assert.throws(() => run('require'), { code: 'CORTEX_NATIVE_REQUIRED_UNAVAILABLE', reason: 'COMMAND_UNAVAILABLE' });
    const legacy = run('auto');
    assert.ok(Number.isFinite(legacy.rustMs));
    assert.equal(legacy.bytes, off.bytes);
    assert.deepEqual(legacy.matches, off.matches);
  });

  test('실제 인덱스 전체의 적중 쌍과 바이트 수, 삭제 경로 양성 대조가 모두 일치한다', t => {
    const cleanup = spawnSync('git', ['cat-file', '-e', '7742dfc723ea5f45b444cd6e6c7bb3b6ccff0ae2^{commit}'],
      { cwd: repo, stdio: 'ignore', windowsHide: true });
    if (cleanup.error) throw cleanup.error;
    let report;
    if (cleanup.status === 0) {
      report = audit(true, { ...pin, env: mode('require') });
    } else {
      // 얕은 복제에서도 실제 Git 인덱스로 적중과 경계 밖의 비적중을 함께 대조한다.
      const { cwd, blob } = fixture(t);
      const deletedPaths = ['docs/보관/옛파일.md', 'tools/old.js'];
      git(cwd, ['update-index', '--add', '--cacheinfo', '100644', blob('require("./old")'), 'tools/a.js']);
      git(cwd, ['update-index', '--add', '--cacheinfo', '100644', blob('[docs/보관/옛파일.md] tools/old.jsx'), 'tools/b.js']);
      report = audit(true, { ...pin, cwd, deletedPaths, env: { ...isolated, SYNK_CORTEX_NATIVE: 'require' } });
      assert.equal(report.positiveChecks, deletedPaths.length);
      assert.deepEqual(report.matches, [
        { file: 'tools/a.js', path: deletedPaths[1] },
        { file: 'tools/b.js', path: deletedPaths[0] },
      ]);
    }
    assert.ok(report.files > 0 && report.bytes > 0);
    assert.equal(report.positiveChecks, report.absent);
    assert.ok(Number.isFinite(report.rustMs) && Number.isFinite(report.jsMs));
    t.diagnostic(JSON.stringify({ files: report.files, bytes: report.bytes, matches: report.matches.length,
      probes: report.positiveChecks, rustMs: report.rustMs, jsMs: report.jsMs }));
  });
});
