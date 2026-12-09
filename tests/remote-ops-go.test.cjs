'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');

const 엔진 = require('../tools/lib/원격고속엔진.cjs');
const 설치기 = require('../tools/remote-ops-go/install.cjs');
const 수집받기 = require('../tools/수집서버/받기.cjs');
const 자동화받기 = require('../tools/자동화서버/받기.cjs');
const 서버자동화받기 = require('../tools/서버자동화/받기.cjs');

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

function makeTempDir(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `synk-remote-ops-test-${prefix}-`));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  return dir;
}

function makeDummySSHFiles(dir) {
  const keyFile = path.join(dir, 'id_ed25519');
  const knownHostsFile = path.join(dir, 'known_hosts');
  fs.writeFileSync(keyFile, 'dummy-private-key');
  fs.writeFileSync(knownHostsFile, 'synk-auto ssh-ed25519 AAAA\n');
  return { keyFile, knownHostsFile };
}

function withEnv(vars, fn) {
  const prev = {};
  for (const k of Object.keys(vars)) {
    prev[k] = process.env[k];
    if (vars[k] === undefined) delete process.env[k];
    else process.env[k] = vars[k];
  }
  const restore = () => {
    for (const k of Object.keys(prev)) {
      if (prev[k] === undefined) delete process.env[k];
      else process.env[k] = prev[k];
    }
  };
  try {
    const out = fn();
    if (out && typeof out.then === 'function') return out.finally(restore);
    restore();
    return out;
  } catch (err) {
    restore();
    throw err;
  }
}

test('설치된 synk-remote-ops 바이너리 무결성 검증 · version', () => {
  const bin = 엔진.verifiedBinary();
  assert.ok(bin && fs.existsSync(bin), '설치된 synk-remote-ops 바이너리가 존재해야 한다');
  assert.equal(엔진.isAvailable(), true);

  const expectedOs = process.platform === 'win32' ? 'windows' : process.platform;
  const expectedArch = process.arch === 'x64' ? 'amd64' : process.arch === 'arm64' ? 'arm64' : process.arch;
  const ver = 엔진.version();
  assert.equal(ver.ok, true);
  assert.equal(ver.os, expectedOs);
  assert.equal(ver.arch, expectedArch);
  assert.match(ver.goVersion, /^go1\.27\./);
  assert.deepEqual(ver.commands, ['pull-rpc', 'batch-hash', 'sync-bundle', 'probe-slots', 'version']);
});

test('SYNK_REMOTE_OPS_GO=0 폴백 · 미설치 디렉터리 · 바이너리 변조 · 소스 해시 불일치 차단', (t) => {
  // SYNK_REMOTE_OPS_GO=0이면 모든 API가 null을 돌려줘 안전 폴백한다.
  withEnv({ SYNK_REMOTE_OPS_GO: '0' }, () => {
    assert.equal(엔진.verifiedBinary(), null);
    assert.equal(엔진.isAvailable(), false);
    assert.equal(엔진.version(), null);
    assert.equal(엔진.pullRpc({}), null);
    assert.equal(엔진.batchHash({ root: '.', paths: [] }), null);
    assert.equal(엔진.syncBundle({ root: '.', files: [], outTarGz: 'x.tar.gz' }), null);
    assert.equal(엔진.probeSlots({ targets: [] }), null);
  });

  // 미설치 디렉터리 -> null
  const emptyDir = makeTempDir(t, 'empty-install');
  assert.equal(엔진.verifiedBinary({ installDir: emptyDir }), null);

  // 바이너리 변조 / 해시 불일치 / 소스 해시 불일치 -> null (네이티브 바이너리 없이도 순수 JS 검증)
  const fakeDir = makeTempDir(t, 'tamper-install');
  const fakeBin = path.join(fakeDir, 설치기.BINARY_NAME);
  const body = Buffer.from('synk-remote-ops-integrity-fixture');
  fs.writeFileSync(fakeBin, body);
  const validMeta = {
    schema: 설치기.SCHEMA,
    sourceSha256: 설치기.sourceDigest(),
    exeSha256: 설치기.sha256(body),
  };
  fs.writeFileSync(path.join(fakeDir, 'installed.json'), JSON.stringify(validMeta));
  assert.equal(엔진.verifiedBinary({ installDir: fakeDir }), fakeBin);

  // 1) 바이너리 1바이트 변조
  fs.appendFileSync(fakeBin, Buffer.from([0]));
  assert.equal(엔진.verifiedBinary({ installDir: fakeDir }), null, '변조된 바이너리는 실행하지 않는다');

  // 2) sourceSha256 불일치
  fs.writeFileSync(fakeBin, body);
  fs.writeFileSync(path.join(fakeDir, 'installed.json'), JSON.stringify({ ...validMeta, sourceSha256: '0'.repeat(64) }));
  assert.equal(엔진.verifiedBinary({ installDir: fakeDir }), null, '소스 해시가 다르면 낡은 바이너리를 거부한다');
});

test('pull-rpc: 호스트 키 검증 · 타임아웃 · 출력 상한 · 동시 stdout/stderr · SHA-256 페이로드 검증', (t) => {
  const dir = makeTempDir(t, 'pull-rpc');
  const { keyFile, knownHostsFile } = makeDummySSHFiles(dir);
  const helperScript = path.join(dir, 'fake-ssh.cjs');
  fs.writeFileSync(helperScript, `'use strict';
const fs = require('node:fs');
const crypto = require('node:crypto');
const mode = process.argv[2];
const input = fs.readFileSync(0, 'utf8');
if (mode === 'ok') {
  process.stdout.write(JSON.stringify({ ok: true, echo: JSON.parse(input) }));
  process.exit(0);
}
if (mode === 'payload-ok' || mode === 'payload-bad') {
  const body = Buffer.from('synk remote rpc body');
  const sum = mode === 'payload-ok' ? crypto.createHash('sha256').update(body).digest('hex') : 'f'.repeat(64);
  process.stdout.write(JSON.stringify({ files: [{ rel: 'info/2026-12-09/a.md', size: body.length, sha256: sum, body: body.toString('base64') }] }));
  process.exit(0);
}
if (mode === 'flood') {
  let left = 2;
  const done = () => { if (--left === 0) process.exit(0); };
  process.stdout.write('A'.repeat(128 * 1024), done);
  process.stderr.write('B'.repeat(128 * 1024), done);
}
if (mode === 'over-limit') {
  process.stdout.write('Z'.repeat(64 * 1024), () => process.exit(0));
}
if (mode === 'slow') {
  setTimeout(() => { process.stdout.write('late'); process.exit(0); }, 5000);
}
if (mode === 'exit255') {
  process.stderr.write('Connection refused');
  process.exit(255);
}
`);

  const baseArgs = (mode) => [helperScript, mode, '-o', 'StrictHostKeyChecking=yes', '-o', 'BatchMode=yes', '-o', `UserKnownHostsFile=${knownHostsFile.replaceAll('\\', '/')}`];

  // 보안 검증: 누락 파일 / StrictHostKeyChecking 누락 / BatchMode 누락
  assert.equal(엔진.pullRpc({
    sshBin: process.execPath, sshArgs: baseArgs('ok'), input: '{}',
    keyFile: path.join(dir, 'nope'), knownHostsFile,
  }).errorCode, 'SSH_FILE_MISSING');

  assert.equal(엔진.pullRpc({
    sshBin: process.execPath, sshArgs: [helperScript, 'ok', '-o', 'BatchMode=yes'], input: '{}',
    keyFile, knownHostsFile,
  }).errorCode, 'SSH_ARGS_INVALID');

  assert.equal(엔진.pullRpc({
    sshBin: process.execPath, sshArgs: [helperScript, 'ok', '-o', 'StrictHostKeyChecking=yes'], input: '{}',
    keyFile, knownHostsFile,
  }).errorCode, 'SSH_ARGS_INVALID');

  // 정상 RPC 왕복
  const okRes = 엔진.pullRpc({
    sshBin: process.execPath, sshArgs: baseArgs('ok'), input: JSON.stringify({ mode: 'list' }),
    timeoutMs: 10_000, maxStdoutBytes: 1024 * 1024, maxStderrBytes: 64 * 1024,
    keyFile, knownHostsFile,
  });
  assert.equal(okRes.ok, true);
  assert.equal(okRes.exitCode, 0);
  assert.equal(okRes.timedOut, false);
  assert.deepEqual(JSON.parse(okRes.stdout), { ok: true, echo: { mode: 'list' } });

  // verifyPayloadSha256 통과 및 변조 거부
  const pOk = 엔진.pullRpc({
    sshBin: process.execPath, sshArgs: baseArgs('payload-ok'), input: '{}',
    verifyPayloadSha256: true, keyFile, knownHostsFile,
  });
  assert.equal(pOk.ok, true);

  const pBad = 엔진.pullRpc({
    sshBin: process.execPath, sshArgs: baseArgs('payload-bad'), input: '{}',
    verifyPayloadSha256: true, keyFile, knownHostsFile,
  });
  assert.equal(pBad.ok, false);
  assert.equal(pBad.errorCode, 'PAYLOAD_SHA256_MISMATCH');

  // 동시 stdout/stderr 드레인
  const flood = 엔진.pullRpc({
    sshBin: process.execPath, sshArgs: baseArgs('flood'), input: '',
    maxStdoutBytes: 256 * 1024, maxStderrBytes: 256 * 1024, keyFile, knownHostsFile,
  });
  assert.equal(flood.ok, true);
  assert.equal(flood.stdout.length, 128 * 1024);
  assert.equal(flood.stderr.length, 128 * 1024);

  // 출력 바이트 상한 초과
  const over = 엔진.pullRpc({
    sshBin: process.execPath, sshArgs: baseArgs('over-limit'), input: '',
    maxStdoutBytes: 2048, maxStderrBytes: 2048, keyFile, knownHostsFile,
  });
  assert.equal(over.ok, false);
  assert.equal(over.errorCode, 'OUTPUT_LIMIT');

  // 타임아웃 취소
  const timed = 엔진.pullRpc({
    sshBin: process.execPath, sshArgs: baseArgs('slow'), input: '',
    timeoutMs: 300, keyFile, knownHostsFile,
  });
  assert.equal(timed.ok, false);
  assert.equal(timed.timedOut, true);
  assert.equal(timed.errorCode, 'SSH_TIMEOUT');

  // SSH 종료 코드 255
  const e255 = 엔진.pullRpc({
    sshBin: process.execPath, sshArgs: baseArgs('exit255'), input: '',
    keyFile, knownHostsFile,
  });
  assert.equal(e255.ok, false);
  assert.equal(e255.exitCode, 255);
  assert.equal(e255.errorCode, 'SSH_FAILED');
});

test('batch-hash: 병렬 해싱 Node 정합성 일치 + 경로 탈출/크기 상한 차단', (t) => {
  const root = makeTempDir(t, 'batch-hash');
  fs.mkdirSync(path.join(root, 'nested', 'deep'), { recursive: true });
  const fixtures = {
    'a.txt': Buffer.from('hello batch hash\n'),
    'nested/b.json': Buffer.from(JSON.stringify({ x: 42 })),
    'nested/deep/c.bin': crypto.randomBytes(8192),
  };
  for (const [rel, buf] of Object.entries(fixtures)) {
    fs.writeFileSync(path.join(root, ...rel.split('/')), buf);
  }

  const res = 엔진.batchHash({
    root,
    paths: ['a.txt', 'nested', 'does-not-exist.txt'],
    workers: 4,
  });
  assert.equal(res.ok, true);
  assert.equal(res.files.length, 4);
  assert.equal(res.files[0].path, 'a.txt');
  assert.equal(res.files[0].exists, true);
  assert.equal(res.files[0].sha256, sha256(fixtures['a.txt']));
  assert.equal(res.files[1].path, 'nested/b.json');
  assert.equal(res.files[1].sha256, sha256(fixtures['nested/b.json']));
  assert.equal(res.files[2].path, 'nested/deep/c.bin');
  assert.equal(res.files[2].sha256, sha256(fixtures['nested/deep/c.bin']));
  assert.equal(res.files[3].path, 'does-not-exist.txt');
  assert.equal(res.files[3].exists, false);
  assert.equal(res.totalBytes, Object.values(fixtures).reduce((s, b) => s + b.length, 0));

  // 경로 탈출 거부
  const bad = 엔진.batchHash({ root, paths: ['../outside.txt', path.join(root, 'a.txt')] });
  assert.equal(bad.ok, false);
  assert.equal(bad.files[0].error, 'PATH_ESCAPE');
  assert.equal(bad.files[1].error, 'ABSOLUTE_PATH');

  // 파일 크기 상한 거부
  const big = 엔진.batchHash({ root, paths: ['nested/deep/c.bin'], maxFileBytes: 1024 });
  assert.equal(big.ok, false);
  assert.equal(big.files[0].error, 'TOO_LARGE');
});

test('sync-bundle: 스트리밍 tar.gz + 매니페스트 원자 생성 및 경로·크기 상한 차단', (t) => {
  const root = makeTempDir(t, 'sync-bundle-src');
  const outDir = makeTempDir(t, 'sync-bundle-out');
  fs.mkdirSync(path.join(root, 'src'), { recursive: true });
  const aBuf = Buffer.from('console.log("synk");\n');
  const bBuf = Buffer.from('line1\nline2\n'.repeat(250));
  fs.writeFileSync(path.join(root, 'README.md'), aBuf);
  fs.writeFileSync(path.join(root, 'src', 'index.js'), bBuf);

  const outTarGz = path.join(outDir, 'changes.tar.gz');
  const res = 엔진.syncBundle({
    root,
    files: ['README.md', 'src/index.js'],
    outTarGz,
  });
  assert.equal(res.ok, true);
  assert.equal(res.fileCount, 2);
  assert.equal(res.totalBytes, aBuf.length + bBuf.length);
  assert.equal(res.entries[0].sha256, sha256(aBuf));
  assert.equal(res.entries[1].sha256, sha256(bBuf));

  const archiveBuf = fs.readFileSync(outTarGz);
  assert.equal(archiveBuf.length, res.archiveBytes);
  assert.equal(sha256(archiveBuf), res.archiveSha256);
  // gzip 해제 결과가 tar 포맷의 본문 내용을 포함한다
  const tarBuf = zlib.gunzipSync(archiveBuf);
  assert.ok(tarBuf.includes(aBuf));
  assert.ok(tarBuf.includes(bBuf));
  assert.deepEqual(fs.readdirSync(outDir), ['changes.tar.gz'], '임시 파일이 남지 않는다');

  // 경로 탈출 / 상한 초과 차단
  assert.equal(엔진.syncBundle({ root, files: ['../secret'], outTarGz: path.join(outDir, 'x1.tar.gz') }).errorCode, 'PATH_ESCAPE');
  assert.equal(엔진.syncBundle({ root, files: ['src/index.js'], outTarGz: path.join(outDir, 'x2.tar.gz'), maxFileBytes: 100 }).errorCode, 'FILE_TOO_LARGE');
  assert.equal(엔진.syncBundle({ root, files: ['README.md', 'src/index.js'], outTarGz: path.join(outDir, 'x3.tar.gz'), maxTotalBytes: 200 }).errorCode, 'TOTAL_TOO_LARGE');
});

test('probe-slots: 병렬 프로브 및 컨텍스트 타임아웃 취소', () => {
  const targets = [
    { id: 'slot-1', command: process.execPath, args: ['-e', 'setTimeout(() => process.stdout.write("ok-1"), 150)'], timeoutMs: 5000 },
    { id: 'slot-2', command: process.execPath, args: ['-e', 'setTimeout(() => process.stdout.write("ok-2"), 150)'], timeoutMs: 5000 },
    { id: 'slot-3', command: process.execPath, args: ['-e', 'setTimeout(() => process.stdout.write("ok-3"), 150)'], timeoutMs: 5000 },
    { id: 'slot-4', command: process.execPath, args: ['-e', 'setTimeout(() => process.stdout.write("ok-4"), 150)'], timeoutMs: 5000 },
    { id: 'slot-fail', command: process.execPath, args: ['-e', 'process.stderr.write("err"); process.exit(4)'], timeoutMs: 5000 },
    { id: 'slot-timeout', command: process.execPath, args: ['-e', 'setTimeout(() => process.stdout.write("late"), 5000)'], timeoutMs: 300 },
  ];

  const t0 = Date.now();
  const res = 엔진.probeSlots({ targets, maxConcurrency: 6 });
  const elapsed = Date.now() - t0;

  assert.equal(res.ok, true);
  assert.equal(res.total, 6);
  assert.equal(res.succeeded, 4);
  assert.equal(res.failed, 2);
  assert.equal(res.timedOut, 1);
  assert.ok(elapsed < 4000, `병렬 실행 및 타임아웃 취소가 동작해야 한다 (${elapsed}ms)`);
  assert.equal(res.results[0].stdout, 'ok-1');
  assert.equal(res.results[3].stdout, 'ok-4');
  assert.equal(res.results[4].errorCode, 'PROBE_EXIT_NONZERO');
  assert.equal(res.results[4].exitCode, 4);
  assert.equal(res.results[5].timedOut, true);
  assert.equal(res.results[5].errorCode, 'PROBE_TIMEOUT');
});

test('받기.cjs 3종 연동: 기본 SSH 경로에서는 Go pullRpc를 우선 호출하고, 모의 러너 주입 시 우회하며, Go 비활성화 시 안전 폴백한다', async (t) => {
  const dir = makeTempDir(t, 'pull-integration');
  const { keyFile, knownHostsFile } = makeDummySSHFiles(dir);

  // 1) 수집서버/받기.cjs: 기본 SSH 경로 -> pullRpc 호출 확인
  const collectCalls = [];
  const collectMock = t.mock.method(엔진, 'pullRpc', (req) => {
    collectCalls.push(req);
    return { ok: true, exitCode: 0, stdout: JSON.stringify({ present: true, entries: [] }), stderr: '', elapsedMs: 1, timedOut: false };
  });
  const pc1 = path.join(dir, 'collect-pc');
  const r1 = await 수집받기.받기({
    확인: true,
    상태파일: path.join(pc1, 'state.json'),
    잠금파일: path.join(pc1, 'lock'),
    공모폴더: path.join(pc1, 'grants'),
    path뿌리: path.join(pc1, 'path'),
    수요뿌리: path.join(pc1, 'scan'),
    라디오뿌리: path.join(pc1, 'radio'),
    레이더뿌리: path.join(pc1, 'radar'),
    오리진뿌리: path.join(pc1, 'origin'),
    주소: async () => '203.0.113.10',
    열쇠: keyFile,
    알려진: knownHostsFile,
    별칭: 'synk-auto',
  });
  assert.equal(r1.코드, 0);
  assert.equal(collectCalls.length, 1);
  assert.equal(collectCalls[0].sshBin, 'ssh');
  assert.ok(collectCalls[0].sshArgs.includes('StrictHostKeyChecking=yes'));
  assert.ok(collectCalls[0].sshArgs.includes('BatchMode=yes'));
  assert.equal(collectCalls[0].keyFile, keyFile);
  assert.equal(collectCalls[0].knownHostsFile, knownHostsFile);

  // 옵션.ssh 주입 시 Go 엔진 미호출 확인
  const fakeSsh = path.join(dir, 'fake-collect-ssh.cjs');
  fs.writeFileSync(fakeSsh, 'process.stdout.write(JSON.stringify({present:true,entries:[]}));');
  const r1Mock = await 수집받기.받기({
    확인: true,
    상태파일: path.join(pc1, 'state2.json'),
    잠금파일: path.join(pc1, 'lock2'),
    주소: async () => '203.0.113.10',
    ssh: { 명령: process.execPath, 앞인자: [fakeSsh] },
    열쇠: keyFile,
    알려진: knownHostsFile,
    별칭: 'synk-auto',
  });
  assert.equal(r1Mock.코드, 0);
  assert.equal(collectCalls.length, 1, '옵션.ssh 주입 시 원격고속엔진을 타지 않는다');
  collectMock.mock.restore();

  // 2) 자동화서버/받기.cjs: 기본 실행 경로 -> pullRpc 호출 확인, 옵션.실행 주입 시 미호출 확인
  const autoCalls = [];
  const autoMock = t.mock.method(엔진, 'pullRpc', (req) => {
    autoCalls.push(req);
    return { ok: true, exitCode: 0, stdout: JSON.stringify({ entries: [] }), stderr: '', elapsedMs: 1, timedOut: false };
  });
  const pc2 = path.join(dir, 'auto-pc');
  const fakeNode = {
    PULL_KEY: keyFile,
    KNOWN: knownHostsFile,
    currentAddress: async () => '203.0.113.11',
    pullSshArgs: (addr) => ['-i', keyFile, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes', '-o', `UserKnownHostsFile=${knownHostsFile.replaceAll('\\', '/')}`, `synk-auto-pull@${addr}`],
  };
  const r2 = await 자동화받기.받기({
    미리보기: true,
    작업본: pc2,
    집: pc2,
    로컬: pc2,
    노드: fakeNode,
  });
  assert.equal(r2.코드, 0);
  assert.equal(autoCalls.length, 1);
  assert.ok(autoCalls[0].sshArgs.includes('StrictHostKeyChecking=yes'));
  assert.ok(autoCalls[0].sshArgs.includes('BatchMode=yes'));

  let customExecCalled = 0;
  const r2Custom = await 자동화받기.받기({
    미리보기: true,
    작업본: pc2,
    집: pc2,
    로컬: pc2,
    노드: fakeNode,
    실행: () => { customExecCalled += 1; return { error: null, status: 0, stdout: JSON.stringify({ entries: [] }), stderr: '' }; },
  });
  assert.equal(r2Custom.코드, 0);
  assert.equal(customExecCalled, 1);
  assert.equal(autoCalls.length, 1, '옵션.실행 주입 시 원격고속엔진을 타지 않는다');
  autoMock.mock.restore();

  // 3) 서버자동화/받기.cjs: 기본 실행 경로 -> pullRpc 호출 확인, 옵션.실행 주입 시 미호출 확인
  const opsCalls = [];
  const opsMock = t.mock.method(엔진, 'pullRpc', (req) => {
    opsCalls.push(req);
    return { ok: true, exitCode: 0, stdout: JSON.stringify({ entries: [] }), stderr: '', elapsedMs: 1, timedOut: false };
  });
  const pc3 = path.join(dir, 'ops-pc');
  const r3 = await 서버자동화받기.받기({
    미리보기: true,
    작업본: pc3,
    집: pc3,
    로컬: pc3,
    주소: async () => '203.0.113.12',
    열쇠: () => keyFile,
    알려진: () => knownHostsFile,
    별칭: () => 'synk-auto',
  });
  assert.equal(r3.코드, 0);
  assert.equal(opsCalls.length, 1);
  assert.ok(opsCalls[0].sshArgs.includes('StrictHostKeyChecking=yes'));
  assert.ok(opsCalls[0].sshArgs.includes('BatchMode=yes'));

  let opsCustomExecCalled = 0;
  const r3Custom = await 서버자동화받기.받기({
    미리보기: true,
    작업본: pc3,
    집: pc3,
    로컬: pc3,
    주소: async () => '203.0.113.12',
    열쇠: () => keyFile,
    알려진: () => knownHostsFile,
    별칭: () => 'synk-auto',
    실행: () => { opsCustomExecCalled += 1; return { error: null, status: 0, stdout: JSON.stringify({ entries: [] }), stderr: '' }; },
  });
  assert.equal(r3Custom.코드, 0);
  assert.equal(opsCustomExecCalled, 1);
  assert.equal(opsCalls.length, 1, '옵션.실행 주입 시 원격고속엔진을 타지 않는다');
  opsMock.mock.restore();
});

test('받기.cjs 3종 오류 매핑 및 SYNK_REMOTE_OPS_GO=0 폴백 실행 확인', async (t) => {
  const dir = makeTempDir(t, 'pull-fallback');
  const emptyBinDir = path.join(dir, 'empty-bin');
  fs.mkdirSync(emptyBinDir, { recursive: true });
  const { keyFile, knownHostsFile } = makeDummySSHFiles(dir);

  // 1) Go 엔진 오류 코드(SSH_TIMEOUT · OUTPUT_LIMIT · SSH_FAILED) -> 연결 오류(끝 코드 2)
  for (const errRes of [
    { ok: false, exitCode: -1, stdout: '', stderr: 'timeout', elapsedMs: 10, timedOut: true, errorCode: 'SSH_TIMEOUT' },
    { ok: false, exitCode: -1, stdout: '', stderr: 'limit', elapsedMs: 10, timedOut: false, errorCode: 'OUTPUT_LIMIT' },
    { ok: false, exitCode: 255, stdout: '', stderr: 'conn refused', elapsedMs: 10, timedOut: false, errorCode: 'SSH_FAILED' },
  ]) {
    const m = t.mock.method(엔진, 'pullRpc', () => errRes);
    try {
      const pc = path.join(dir, `err-${errRes.errorCode}`);
      const rCollect = await 수집받기.받기({
        확인: true, 상태파일: path.join(pc, 's.json'), 잠금파일: path.join(pc, 'l'),
        주소: async () => '203.0.113.20', 열쇠: keyFile, 알려진: knownHostsFile, 별칭: 'synk-auto',
      });
      assert.equal(rCollect.코드, 2, `수집서버 ${errRes.errorCode} -> 코드 2`);

      const rOps = await 서버자동화받기.받기({
        미리보기: true, 작업본: pc, 집: pc, 로컬: pc,
        주소: async () => '203.0.113.20', 열쇠: () => keyFile, 알려진: () => knownHostsFile, 별칭: () => 'synk-auto',
      });
      assert.equal(rOps.코드, 2, `서버자동화 ${errRes.errorCode} -> 코드 2`);
    } finally {
      m.mock.restore();
    }
  }

  // 2) SYNK_REMOTE_OPS_GO=0 + 빈 PATH -> Go pullRpc는 null을 반환하고 기존 spawnSync('ssh') 폴백 경로를 실행해 SSH_START_FAILED(코드 2)로 안전 종료
  const pcFb = path.join(dir, 'fb');
  const rFallback = await withEnv({ SYNK_REMOTE_OPS_GO: '0', PATH: emptyBinDir, Path: emptyBinDir }, async () => {
    assert.equal(엔진.isAvailable(), false);
    const fakeNode = {
      PULL_KEY: keyFile,
      KNOWN: knownHostsFile,
      currentAddress: async () => '203.0.113.21',
      pullSshArgs: (addr) => ['-i', keyFile, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes', `synk-auto-pull@${addr}`],
    };
    const [a, b, c] = await Promise.all([
      수집받기.받기({
        확인: true, 상태파일: path.join(pcFb, 's.json'), 잠금파일: path.join(pcFb, 'l'),
        주소: async () => '203.0.113.21', 열쇠: keyFile, 알려진: knownHostsFile, 별칭: 'synk-auto',
      }),
      자동화받기.받기({ 미리보기: true, 작업본: pcFb, 집: pcFb, 로컬: pcFb, 노드: fakeNode }),
      서버자동화받기.받기({
        미리보기: true, 작업본: pcFb, 집: pcFb, 로컬: pcFb,
        주소: async () => '203.0.113.21', 열쇠: () => keyFile, 알려진: () => knownHostsFile, 별칭: () => 'synk-auto',
      }),
    ]);
    return [a, b, c];
  });
  for (const r of rFallback) {
    assert.equal(r.코드, 2);
    assert.match(r.알림.join('\n'), /SSH_START_FAILED/);
  }
});

// ── install.cjs --remote-worker(synk-worker-1 리눅스 바이너리 단일 포인터 원자 교체) ──
function 원격설치판(t, { versionOut = '{"ok":true,"os":"linux","arch":"amd64","version":"x"}', stageStatus = 0, swapStatus = 0, 주소 = '203.0.113.9' } = {}) {
  const dir = makeTempDir(t, 'remote-worker');
  const bin = path.join(dir, 'synk-remote-ops-linux-amd64');
  const bytes = Buffer.from('\x7fELF-dummy-linux-binary');
  fs.writeFileSync(bin, bytes);
  const meta = { sourceSha256: 'src-sha', goVersion: 'go1.26', linuxBuild: { path: bin, sha256: sha256(bytes) } };
  const 부름 = [];
  const spawnSyncImpl = (cmd, args, opts) => {
    const command = args[args.length - 1];
    부름.push({ cmd, args, command, input: opts.input });
    if (command.includes('/synk-remote-ops" version')) return { status: stageStatus, stdout: stageStatus === 0 ? `${versionOut}\n` : '', stderr: stageStatus === 0 ? '' : 'exec format error' };
    if (command.includes('mv -Tf')) return { status: swapStatus, stdout: '', stderr: swapStatus ? 'mv: disk full' : '' };
    if (command.includes('flock -x 9') && command.includes('rm -rf --')) return { status: 0, stdout: '', stderr: '' };
    return { status: 99, stdout: '', stderr: 'unexpected' };
  };
  const 일꾼서버 = { 주소얻기: async (o) => { 일꾼서버.마지막 = o; return 주소; }, ssh인자: (a) => ['-i', 'k', `runner@${a}`] };
  return { meta, bytes, 부름, spawnSyncImpl, 일꾼서버 };
}

test('installRemoteWorker: 버전 디렉터리에 올려 원격 version을 본 뒤 current 심볼릭 링크 하나만 mv -Tf 단일 rename으로 교체한다(r4 GA4)', async (t) => {
  const 판 = 원격설치판(t);
  const r = await 설치기.installRemoteWorker({ meta: 판.meta, 일꾼서버: 판.일꾼서버, spawnSyncImpl: 판.spawnSyncImpl });
  assert.deepEqual(판.일꾼서버.마지막, { 켜기: false, 최대기다림초: 10 }, '서버를 켜지 않는다');
  assert.equal(판.부름.length, 2);
  const [올림, 교체] = 판.부름;
  assert.equal(올림.cmd, 'ssh');
  assert.ok(올림.args.includes('runner@203.0.113.9'));
  const stageMatch = /^mkdir -p "\$HOME\/\.local\/share\/synk\/remote-ops-go\/releases\/(\d+\.[0-9a-f]{8})" && cat > "\$HOME\/\.local\/share\/synk\/remote-ops-go\/releases\/\1\/synk-remote-ops" && chmod 755 "\$HOME\/\.local\/share\/synk\/remote-ops-go\/releases\/\1\/synk-remote-ops" && "\$HOME\/\.local\/share\/synk\/remote-ops-go\/releases\/\1\/synk-remote-ops" version$/.exec(올림.command);
  assert.ok(stageMatch, `고유 버전 디렉터리 업로드 명령이어야 한다: ${올림.command}`);
  const [, tag] = stageMatch;
  const dir = '$HOME/.local/share/synk/remote-ops-go';
  const rel = `releases/${tag}`;
  assert.ok(Buffer.compare(Buffer.from(올림.input), 판.bytes) === 0, '바이너리 바이트를 stdin으로 보낸다');
  assert.equal(
    교체.command,
    `mkdir -p "${dir}" && (flock -x 9 && prev="$(readlink "${dir}/current" 2>/dev/null || true)" && cat > "${dir}/${rel}/installed.json" && ln -sfn "${rel}" "${dir}/current.${tag}.link" && mv -Tf "${dir}/current.${tag}.link" "${dir}/current" && { case "$prev" in *..*|*/*/*) ;; releases/[0-9]*.[0-9a-f]*) if [ "$prev" != "${rel}" ]; then rm -rf -- "${dir}/$prev"; fi ;; esac; rm -f "${dir}/synk-remote-ops" "${dir}/installed.json"; true; }) 9>>"${dir}/.install.lock"`,
  );
  const 원격메타 = JSON.parse(교체.input);
  assert.deepEqual(Object.keys(원격메타).sort(), ['arch', 'exeSha256', 'goVersion', 'installedAt', 'os', 'schema', 'sourceSha256']);
  assert.equal(원격메타.schema, 설치기.SCHEMA);
  assert.equal(원격메타.exeSha256, sha256(판.bytes));
  assert.equal(원격메타.sourceSha256, 'src-sha');
  assert.deepEqual([원격메타.os, 원격메타.arch], ['linux', 'amd64']);
  assert.equal(r.ok, true);
  assert.equal(r.exeSha256, sha256(판.bytes));
});

test('installRemoteWorker: --skip-linux와 --remote-worker는 함께 못 쓰고, Linux 빌드가 없거나 서버가 꺼져 있으면 ssh 없이 던진다', async (t) => {
  assert.throws(() => 설치기.parseArgs(['--skip-linux', '--remote-worker']), /--skip-linux와 함께 쓸 수 없습니다/);
  assert.equal(설치기.parseArgs(['--remote-worker', '--json']).remoteWorker, true);
  assert.equal(설치기.parseArgs([]).remoteWorker, false);
  const 판 = 원격설치판(t);
  await assert.rejects(설치기.installRemoteWorker({ meta: { linuxBuild: null }, 일꾼서버: 판.일꾼서버, spawnSyncImpl: 판.spawnSyncImpl }), /Linux amd64 빌드가 없습니다/);
  const 꺼짐 = { 주소얻기: async () => null, ssh인자: () => [] };
  await assert.rejects(설치기.installRemoteWorker({ meta: 판.meta, 일꾼서버: 꺼짐, spawnSyncImpl: 판.spawnSyncImpl }), /꺼져 있거나 SSH로 닿지 않아/);
  const 변조 = { ...판.meta, linuxBuild: { ...판.meta.linuxBuild, sha256: 'f'.repeat(64) } };
  await assert.rejects(설치기.installRemoteWorker({ meta: 변조, 일꾼서버: 판.일꾼서버, spawnSyncImpl: 판.spawnSyncImpl }), /sha256/);
  assert.equal(판.부름.length, 0);
});

test('installRemoteWorker: 원격 version이 실패하거나 교체 실패 시 flock 안에서 미승격 자기 스테이징만 정리한다(r4 GA4)', async (t) => {
  for (const 경우 of [
    { stageStatus: 126 },
    { versionOut: '{"ok":true,"os":"linux","arch":"arm64"}' },
    { versionOut: '{"ok":false,"os":"linux","arch":"amd64"}' },
    { versionOut: 'not json' },
  ]) {
    const 판 = 원격설치판(t, 경우);
    await assert.rejects(설치기.installRemoteWorker({ meta: 판.meta, 일꾼서버: 판.일꾼서버, spawnSyncImpl: 판.spawnSyncImpl }), /synk-worker-1/, JSON.stringify(경우));
    assert.ok(!판.부름.some((x) => /mv -Tf/.test(x.command)), `mv -Tf 미실행 ${JSON.stringify(경우)}`);
    assert.match(판.부름.at(-1).command, /flock -x 9 && \{ rm -f ".*current\.(\d+\.[0-9a-f]{8})\.link"; cur="\$\(readlink .*current.*\)"; if \[ "\$cur" != "releases\/\1" \]; then rm -rf -- ".*releases\/\1"; fi; \}/);
  }
  const 판 = 원격설치판(t, { swapStatus: 1 });
  await assert.rejects(설치기.installRemoteWorker({ meta: 판.meta, 일꾼서버: 판.일꾼서버, spawnSyncImpl: 판.spawnSyncImpl }), /설치 교체에 실패.*disk full/);
  assert.match(판.부름.at(-1).command, /flock -x 9 && \{ rm -f /);
});

test('원격고속엔진: current 심볼릭 링크 버전 디렉터리를 안전하게 해석하고 releases 밖 탈출 · 비링크 변조는 차단한다(r4 GA4)', (t) => {
  const srcBin = 엔진.verifiedBinary();
  assert.ok(srcBin, '호스트 Go 바이너리가 설치되어 있어야 한다');
  const root = makeTempDir(t, 'current-pointer');
  const relDir = path.join(root, 'releases', '1234.abcd1234');
  fs.mkdirSync(relDir, { recursive: true });
  const dstBin = path.join(relDir, 설치기.BINARY_NAME);
  fs.copyFileSync(srcBin, dstBin);
  const meta = {
    schema: 설치기.SCHEMA,
    sourceSha256: 설치기.sourceDigest(),
    exeSha256: sha256(fs.readFileSync(dstBin)),
  };
  fs.writeFileSync(path.join(relDir, 'installed.json'), JSON.stringify(meta));
  const currentLink = path.join(root, 'current');
  let symlinkOk = true;
  try {
    fs.symlinkSync(path.join('releases', '1234.abcd1234'), currentLink, process.platform === 'win32' ? 'junction' : 'dir');
  } catch {
    symlinkOk = false;
  }
  if (symlinkOk) {
    const resolved = 엔진.verifiedBinary({ installDir: root });
    assert.equal(resolved, path.join(fs.realpathSync(relDir), 설치기.BINARY_NAME));
    // releases 밖을 가리키는 심볼릭 링크 탈출 차단
    const outside = makeTempDir(t, 'outside-release');
    fs.copyFileSync(srcBin, path.join(outside, 설치기.BINARY_NAME));
    fs.writeFileSync(path.join(outside, 'installed.json'), JSON.stringify(meta));
    fs.unlinkSync(currentLink);
    fs.symlinkSync(outside, currentLink, process.platform === 'win32' ? 'junction' : 'dir');
    assert.equal(엔진.verifiedBinary({ installDir: root }), null, 'releases 밖을 가리키는 current는 차단');
    fs.unlinkSync(currentLink);
  }
  // current가 심볼릭 링크가 아닌 일반 파일/폴더로 변조되면 Fail-Closed
  fs.mkdirSync(currentLink);
  assert.equal(엔진.verifiedBinary({ installDir: root }), null, '일반 폴더 current는 차단');
});
