import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { createHash } from 'node:crypto';
import { crc32, deflateRawSync } from 'node:zlib';
import * as gate from '../tools/살생부검증.mjs';
import * as refs from '../tools/purge-gate/module-refs.mjs';
import * as git from '../tools/purge-gate/git-tree.mjs';
import * as scanner from '../tools/purge-gate/scanner.mjs';
import { checkRedirects } from '../tools/purge-gate/redirect-check.mjs';
import * as assimilation from '../tools/기술흡수관문.mjs';
import { canarySealOf } from '../tools/assimilation-gate/canary.mjs';
import { evaluateParetoGate, AXES } from '../packages/origin-kernel/src/index.mjs';
import {
  checkSolioIsolation, readAsarEntries, readZipEntries, EXIT_VIOLATION, MAX_ARCHIVE_DEPTH,
  MAX_ARCHIVE_ENTRIES, MAX_ARCHIVE_ENTRY_BYTES, MAX_ARCHIVE_TOTAL_BYTES,
} from '../tools/check-solio-isolation.mjs';

const require = createRequire(import.meta.url);
const { 경량검색읽기, 경량검색묻기, 회차재기 } = require('../tools/사이트방문/AI재기.js');
const { 대조하기, 줄판정, 이을수있나, 판본판정, main } = require('../tools/현지어대조.js');
const bridge = require('../tools/lib/cortex-native-bridge.cjs');

// 시험용 Git 객체만 임시 폴더에 둔다. 작업본의 인덱스와 이력은 사용하지 않는다.
function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-wave2b-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  return dir;
}

function blobTree(t) {
  const repoRoot = tempDir(t);
  const env = { ...process.env };
  for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_COMMON_DIR', 'GIT_INDEX_FILE']) delete env[k];
  const run = (args, input) => {
    const r = spawnSync('git', args, { cwd: repoRoot, input, env, encoding: 'utf8', windowsHide: true });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  run(['init', '--bare', '-q']);
  const blob = (text) => ({ type: 'blob', mode: '100644', sha: run(['hash-object', '-w', '--stdin'], text) });
  return { repoRoot, blob };
}

test('C1 루트를 가리키는 require와 import가 루트 index 파일 삭제를 차단한다', (t) => {
  const { repoRoot, blob } = blobTree(t);
  const tree = new Map([
    ['tools/cli.js', blob("require('..')")], ['tools/run.mjs', blob("import '../'")],
    ['main.cjs', blob("require('.')")], ['main.mjs', blob("import './'")],
    ['tools/nested.js', blob("require('.')")], ['outside.js', blob("require('..')")],
  ]);
  const targets = ['js', 'mjs', 'cjs', 'ts', 'mts', 'cts', 'jsx', 'tsx', 'json'].map(ext => 'index.' + ext);
  const violations = [];
  scanner.scanRepoTree({ repoRoot, tree, which: 'appsscript', isMainRepo: true, targets, violations,
    targetInfo: new Map(targets.map(p => [p, { isDir: false }])), stats: { scannedFiles: 0 } });
  for (const target of targets) {
    assert.ok(refs.moduleCandidates('').includes(target));
    assert.deepEqual(violations.filter(v => v.rule === 'static_reference' && v.target === target).map(v => v.file),
      ['tools/cli.js', 'tools/run.mjs', 'main.cjs', 'main.mjs'], target);
  }
  assert.deepEqual(refs.moduleCandidates(null), []);
  assert.ok(refs.moduleCandidates('').every(p => p.startsWith('index.')));
});

test('C2, CC1, CH1 BOM이 있는 설정을 읽고 관문 자체와 권한을 바꾸는 옵션은 실행하지 않는다', (t) => {
  const { repoRoot, blob } = blobTree(t);
  const root = gate.REDIRECT_ROOT;
  const build = root + '/build.cjs';
  const base = new Map([
    [build, blob("require('node:fs').writeFileSync(__dirname + '/vercel.json', require('#rule'))")],
    ['rule.cjs', blob('module.exports = ' + JSON.stringify(JSON.stringify({ redirects: [{ source: '/old', destination: '/new' }] })))],
    [root + '/vercel.json', blob('\uFEFF{"outputDirectory":"dist"}')],
  ]);
  const check = (flag, consumer) => {
    const mainTree = new Map(base);
    const scripts = consumer ? {} : { build: 'node ' + flag + ' ' + build };
    mainTree.set('package.json', blob('\uFEFF' + JSON.stringify({ imports: { '#rule': './rule.cjs' }, scripts })));
    if (consumer) mainTree.set(consumer, blob("require('" + path.posix.relative(path.posix.dirname(consumer), build) + "')"));
    const violations = [];
    checkRedirects({ repoRoot, mainTree, mainHead: new Map(), targets: ['old'], publicSlugs: ['old'], targetInfo: new Map(), violations });
    return violations.map(v => v.rule);
  };
  const mkdir = t.mock.method(fs, 'mkdtempSync');
  assert.deepEqual(check('--no-warnings'), []);
  assert.deepEqual(check('', 'tools/deploy.cjs'), []);
  const runs = mkdir.mock.callCount();
  assert.ok(runs >= 2);
  for (const file of ['tools/살생부검증.mjs', 'tools/purge-gate/redirect-check.mjs']) {
    assert.deepEqual(check('', file), ['legacy_redirect_missing']);
  }
  for (const flag of ['--no-experimental-permission', '--no_experimental_permission', '--experimental-permission=false', '--no-permission']) {
    assert.deepEqual(check(flag), ['legacy_redirect_missing']);
  }
  assert.equal(mkdir.mock.callCount(), runs, '허용하지 않은 옵션은 실행 트리를 만들기 전에 거절한다');
});

test('퍼사드가 분리한 모듈의 공개 함수를 그대로 내보낸다', () => {
  assert.equal(gate.extractModuleRefs, refs.extractModuleRefs);
  assert.equal(gate.moduleCandidates, refs.moduleCandidates);
  assert.equal(gate.verifyPurgePreflight, scanner.verifyPurgePreflight);
  assert.equal(gate.sanitizeGitUrl, git.sanitizeGitUrl);
  for (const key of ['CANONICAL', 'FINGERPRINT_SQL', 'FINGERPRINT_CHECKSUM', 'MIGRATION_TOOL_CANDIDATES', 'REDIRECT_ROOT', 'EXIT_PASS', 'EXIT_BLOCK', 'parseArgs', 'main']) {
    assert.ok(Object.hasOwn(gate, key), key);
  }
});

test('동일 내용 23벌을 한 번 파싱하고 호출 파일의 디렉터리에서 경로를 푼다', (t) => {
  const acorn = require('acorn');
  const parse = t.mock.method(acorn, 'parse');
  const src = [
    'import path from "node:path"; import { createRequire } from "node:module";',
    'const req = createRequire(new URL("./sub/entry.js", import.meta.url));',
    'req("./dep.js"); import("./async.js"); new URL("./asset.bin", import.meta.url);',
    'path.resolve(__dirname, "src", "index.js"); path.join(__dirname, "part.js");',
  ].join('\n');
  const extract = refs.createModuleRefExtractor();
  for (let i = 0; i < 23; i++) {
    const base = 'qa/run' + i + '/';
    const found = extract(src, base + 'main.js');
    const paths = found.map((r) => r.static);
    for (const name of ['sub/dep.js', 'async.js', 'asset.bin', 'src/index.js', 'part.js']) {
      assert.ok(paths.includes(base + name), JSON.stringify(paths));
    }
    found[0].static = 'mutated';
    found.useCounts.clear();
  }
  assert.equal(parse.mock.callCount(), 1);
  extract(src, 'qa/run0/main.cjs');
  assert.equal(parse.mock.callCount(), 2);
  const ts = 'import type { T } from "./type.ts"; const value: T = require("./typed");';
  for (const dir of ['a', 'b']) {
    const paths = extract(ts, dir + '/typed.ts').map((r) => r.static);
    assert.ok(paths.includes(dir + '/type.ts'));
    assert.ok(paths.includes(dir + '/typed'));
  }
});

test('병렬 검사도 같은 본문의 상대 경로를 파일별로 풀고 모든 고객 파일을 센다', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-source-batch-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const pkg = path.join(root, 'packages/atlas');
  fs.mkdirSync(path.join(pkg, 'inner'), { recursive: true });
  // inner의 파일들은 packages/tools, 바로 위 파일은 루트 tools를 참조한다.
  const source = 'import "../../tools/assimilation-gate/ledgers.mjs";';
  for (let i = 0; i < 260; i++) fs.writeFileSync(path.join(pkg, 'inner', i + '.mjs'), source);
  fs.writeFileSync(path.join(pkg, 'outer.mjs'), source);
  const r = checkSolioIsolation({ repoRoot: root });
  assert.equal(r.scannedSourceFiles, 261);
  assert.equal(r.code, EXIT_VIOLATION);
  assert.deepEqual([...new Set(r.violations.map((v) => v.file))], ['packages/atlas/outer.mjs']);
  assert.ok(r.violations.some((v) => v.rule === 'hard_forbidden_reference'));
});

// 작은 ZIP을 메모리에서 만든다. 압축 데이터와 선언 크기를 분리해 거짓 크기도 시험한다.
function zip(entries) {
  const records = [], central = [];
  let offset = 0;
  for (const { name, raw = Buffer.alloc(0), packed = raw, crc = crc32(raw), size = raw.length,
    flags = 0, localFlags = flags, method = 0, localMethod = method } of entries) {
    const n = Buffer.from(name);
    const local = Buffer.alloc(30), cd = Buffer.alloc(46);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(localFlags, 6);
    local.writeUInt16LE(localMethod, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(size, 22);
    local.writeUInt16LE(n.length, 26);
    cd.writeUInt32LE(0x02014b50);
    local.copy(cd, 6, 4, 30);
    cd.writeUInt16LE(flags, 8);
    cd.writeUInt16LE(method, 10);
    cd.writeUInt32LE(offset, 42);
    records.push(local, n, packed);
    central.push(cd, n);
    offset += local.length + n.length + packed.length;
  }
  const end = Buffer.alloc(22), directory = Buffer.concat(central);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...records, directory, end]);
}

function asar(files) {
  const json = Buffer.from(JSON.stringify({ files }));
  const header = Buffer.alloc(16 + Math.ceil(json.length / 4) * 4);
  header.writeUInt32LE(4);
  header.writeUInt32LE(header.length - 8, 4);
  header.writeUInt32LE(header.length - 12, 8);
  header.writeUInt32LE(json.length, 12);
  json.copy(header, 16);
  return header;
}

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-ca6-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return (buf, rule, name = 'app.zip') => {
    const file = path.join(dir, name);
    fs.writeFileSync(file, buf);
    const r = checkSolioIsolation({ skipSource: true, bundlePaths: [file] });
    assert.equal(r.code, rule ? EXIT_VIOLATION : 0, JSON.stringify(r.violations.slice(0, 2)));
    assert.equal(r.ok, !rule);
    if (rule) assert.equal(r.violations[0].rule, rule, JSON.stringify(r.violations[0]));
    return file;
  };
}

function compressed(size) {
  const raw = Buffer.alloc(size);
  return { method: 8, name: 'data.bin', size, crc: crc32(raw), packed: deflateRawSync(raw, { level: 1 }) };
}

test('B1, CB1 고객 런타임, 시험과 개발 도구에서 worker-loop 하위 참조를 모두 차단한다', (t) => {
  const root = tempDir(t);
  const files = ['src/app.js', 'tests/cli.test.cjs', 'scripts/build.mjs'].map(f => 'packages/atlas/' + f);
  for (const file of files) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), "require('../../../tools/worker-loop/runner.cjs')");
  }
  const result = checkSolioIsolation({ repoRoot: root });
  assert.equal(result.code, EXIT_VIOLATION);
  assert.deepEqual(result.violations.filter(v => v.rule === 'hard_forbidden_reference').map(v => v.file).sort(), files.sort());
  fixture(t)(zip([{ name: 'main.js', raw: Buffer.from("require('tools/worker-loop/cli.cjs')") }]), 'bundle_forbidden_content');
});

test('CB2 읽지 않는 ASAR 외부 바이너리도 개수, 존재 여부와 선언 크기는 검사한다', (t) => {
  const n = MAX_ARCHIVE_ENTRY_BYTES + 1;
  const dir = tempDir(t), file = path.join(dir, 'app.asar');
  fs.mkdirSync(file + '.unpacked');
  const binary = path.join(file + '.unpacked', 'large.node');
  fs.writeFileSync(file, asar({ 'large.node': { unpacked: true, size: n } }));
  const scan = () => checkSolioIsolation({ skipSource: true, bundlePaths: [file] });
  assert.equal(scan().violations[0].rule, 'corrupt_asar_missing_unpacked');
  fs.writeFileSync(binary, '');
  assert.equal(scan().violations[0].rule, 'corrupt_asar_entry');
  fs.truncateSync(binary, n);
  assert.deepEqual(scan().violations, []);
  const external = (count) => asar(Object.fromEntries(Array.from({ length: count },
    (_, i) => [i + '.node', { unpacked: true, size: MAX_ARCHIVE_ENTRY_BYTES }])));
  assert.equal(readAsarEntries(external(9)).length, 9);
  assert.throws(() => readAsarEntries(external(MAX_ARCHIVE_ENTRIES + 1)), { rule: 'archive_too_many_entries' });
  fixture(t)(asar({ 'nested.zip': { unpacked: true, size: n } }), 'archive_entry_too_large', 'nested.asar');
});

test('CA6 단일 항목 32 MiB 경계와 선언보다 큰 실제 해제 크기를 모두 검사한다', (t) => {
  const scan = fixture(t);
  const n = 32 * 1024 * 1024;
  assert.equal(MAX_ARCHIVE_ENTRY_BYTES, n);
  const full = compressed(n);
  scan(zip([full]));
  scan(zip([{ ...full, size: n + 1 }]), 'archive_entry_too_large');
  const local = zip([full]);
  local.writeUInt32LE(n + 1, 22);
  scan(local, 'archive_entry_too_large');
  scan(zip([{ ...compressed(n + 1), size: n }]), 'archive_entry_too_large');
  scan(zip([{ ...compressed(n + 2), size: n }]), 'corrupt_archive');
  scan(asar({ data: { offset: '0', size: n + 1 } }), 'archive_entry_too_large', 'app.asar');
  scan(asar({ 'data.js': { unpacked: true, size: n + 1 } }), 'archive_entry_too_large', 'other.asar');
});

test('CA6 누적 256 MiB 경계는 중첩 ZIP과 ASAR에 걸쳐 번들별로 적용한다', (t) => {
  const scan = fixture(t);
  const full = compressed(32 * 1024 * 1024);
  const eight = Array.from({ length: 8 }, (_, i) => ({ ...full, name: i + '.bin' }));
  assert.equal(MAX_ARCHIVE_TOTAL_BYTES, 8 * full.size);
  assert.equal(readZipEntries(zip(eight)).length, 8);
  scan(zip([...eight, { name: 'extra.bin', raw: Buffer.from([1]) }]), 'archive_total_too_large');
  scan(zip([{ name: 'inner.zip', raw: zip(eight) }]), 'archive_total_too_large');
  const files = Object.fromEntries(eight.map((e) => [e.name + '.js', { unpacked: true, size: e.size }]));
  scan(zip([{ name: 'inner.asar', raw: asar(files) }]), 'archive_total_too_large');
});

test('CA6 20,000개까지 디렉터리를 포함해 세고 묶음 사이에서만 한도를 초기화한다', (t) => {
  const scan = fixture(t);
  assert.equal(MAX_ARCHIVE_ENTRIES, 20_000);
  const many = Array.from({ length: 19_999 }, (_, i) => ({ name: 'd' + i + '/' }));
  many.push({ name: 'main.js', raw: Buffer.from('export {}') });
  const full = zip(many);
  const file = scan(full);
  assert.equal(checkSolioIsolation({ skipSource: true, bundlePaths: [file, file] }).code, 0);
  scan(zip([...many, { name: 'last' }]), 'archive_too_many_entries');
  scan(zip([{ name: 'inner.zip', raw: full }]), 'archive_too_many_entries');
  const undercounted = zip([{ name: 'first' }, { name: 'second' }]);
  undercounted.writeUInt16LE(1, undercounted.length - 14);
  undercounted.writeUInt16LE(1, undercounted.length - 12);
  scan(undercounted, 'corrupt_archive');
});

test('CA6 깊이 4, 암호화 비트와 미지원 압축 코덱을 로컬 및 중앙 헤더에서 확인한다', (t) => {
  const scan = fixture(t);
  assert.equal(MAX_ARCHIVE_DEPTH, 4);
  const wrap = (raw) => zip([{ name: 'nested.zip', raw }]);
  let nested = zip([{ name: 'main.js' }]);
  for (let i = 0; i < 4; i++) nested = wrap(nested);
  scan(nested);
  scan(wrap(nested), 'corrupt_archive');
  for (const props of [{ flags: 1 }, { localFlags: 1 }, { flags: 64, localFlags: 0 }, { localMethod: 93 },
    ...[12, 14, 93, 99].map((method) => ({ method }))]) {
    scan(zip([{ name: 'data.bin', ...props }]), 'corrupt_archive');
  }
  for (const ext of ['zstd', 'lzma', 'bz2']) {
    scan(zip([{ name: 'archive.' + ext }]), 'unsupported_archive_bundle');
  }
});

test('A1 늦게 확정된 회차 안 시각을 병합 순서와 무관하게 한 번만 센다', () => {
  const evaluate = (observations) => assimilation.canaryEvaluate({
    status: 'CANARY_DRAINING', previous_champion_ref: 'champ', canary_session_id: 's',
    canaryStartedAtMs: 100, inFlightCount: 0, observations,
  }, 300);
  const first = { traceId: 'late', finalized: true, ok: true, sessionId: 's' };
  const timed = { ...first, observedAtMs: 150 };
  const others = Array.from({ length: 100 }, (_, i) => ({ ...first, traceId: String(i), observedAtMs: 160 + i }));
  assert.equal(evaluate([first, ...others]).reason, 'ORDER_UNVERIFIED');
  for (const pair of [[first, timed], [timed, first], [{ ...first, observedAtMs: 301 }, timed]]) {
    const r = evaluate(assimilation.mergeCanaryObservations([pair[0], ...others], [pair[1]]));
    assert.deepEqual([r.status, r.total, r.unorderedSuccessCount], ['ACTIVE_ASSIMILATED', 101, 0]);
  }
  assert.equal(evaluate([first, { ...timed, observedAtMs: 99 }, ...others]).reason, 'ORDER_UNVERIFIED');
  assert.equal(evaluate([timed, { ...timed, ok: false }, ...others]).status, 'ROLLED_BACK');
});

test('A2 현행 봉인의 벤치 불일치는 비종결 거절로 처리하고 관측 롤백은 우선한다', () => {
  const c = { assimilation_id: 'candidate', baseline_champion_id: 'champ', distillation_allowed: true };
  const metrics = v => ({ scores: Object.fromEntries(AXES.map(a => [a, v])), highRiskFnCount: 0, highRiskFnRate: 0, evalHighRiskTotal: 100 });
  const bench = { challenger: metrics(0.95), champion: metrics(0.9), sampleCount: 100, benchmarkSha256: 'a'.repeat(64) };
  const open = assimilation.stage4Route(c, bench, evaluateParetoGate(bench), { currentChampionId: 'champ', championVersion: 'v1', now: 100 });
  assert.equal(open.status, 'CANARY_ASSIMILATED');
  const activeCanary = { ...open, canary_seal: canarySealOf(c, open, true) };
  const run = (b, observations = []) => assimilation.evaluateCandidate(c, {
    activeCanary, canary: { ...open, observations }, bench: b, currentChampionId: 'champ', currentChampionVersion: 'v1', now: 200,
  });
  assert.equal(run(bench).status, 'CANARY_ASSIMILATED');
  const wrong = { ...bench, benchmarkSha256: 'b'.repeat(64) };
  const r = run(wrong);
  assert.deepEqual([r.status, r.reason, r.distillation_allowed], ['CANARY_STATE_INVALID', 'CANARY_BUNDLE_MISMATCH', false]);
  const failures = Array.from({ length: 5 }, (_, seq) => ({
    seq, traceId: String(seq), ok: false, finalized: true, sessionId: open.canary_session_id,
  }));
  assert.equal(run(wrong, failures).status, 'ROLLED_BACK');
  delete activeCanary.canary_seal;
  assert.match(run(wrong).reason, /^LEGACY_CANARY_BUNDLE_INCOMPATIBLE/);
});

test('A3 후보 식별자가 양쪽에서 함께 빠지거나 비어도 카나리 기록은 무효다', () => {
  const row = { canary_session_id: 'session', canaryStartedAtMs: 100, canary_bundle_sha256: 'a'.repeat(64), status: 'CANARY_DRAINING' };
  assert.equal(assimilation.validCanaryRecord(row, undefined), false);
  for (const id of [null, '', '  ', 7]) assert.equal(assimilation.validCanaryRecord({ ...row, assimilation_id: id }, id), false);
  assert.equal(assimilation.validCanaryRecord({ ...row, assimilation_id: 'one' }, 'two'), false);
  assert.equal(assimilation.validCanaryRecord({ ...row, assimilation_id: 'one' }, 'one'), true);
});

test('B2 최초 후보의 승인 대기부터 서명 확인까지 챔피언 없음 판본을 유지한다', () => {
  const c = { assimilation_id: 'first', baseline_champion_id: assimilation.INITIAL_BASELINE, requires_paid_contract: true };
  const bench = { baselineChampionVersion: assimilation.INITIAL_NO_CHAMPION_VERSION };
  const opts = { registeredChampions: [], currentChampionId: null, now: 100 };
  const pending = assimilation.stage4Route(c, bench, {}, opts);
  assert.equal(pending.status, 'APPROVAL_REQUIRED');
  assert.equal(pending.baseline_champion_version, assimilation.INITIAL_NO_CHAMPION_VERSION);
  const approval = { approvedBy: 'test', bundleSha256: pending.approval_bundle_sha256,
    candidateId: c.assimilation_id, baselineChampionId: c.baseline_champion_id };
  const ownerSecret = 'test-only';
  const opened = assimilation.verifyPendingApproval(pending, { ...opts, ownerSecret, approvedBundleSha256: approval.bundleSha256,
    ownerApproval: { ...approval, signature: assimilation.ownerAssimilationSignature(approval, ownerSecret) } });
  assert.equal(opened.status, 'CANARY_ASSIMILATED');
  assert.equal(opened.baseline_champion_version, assimilation.INITIAL_NO_CHAMPION_VERSION);
});

test('CB4 존재하는 상위 폴더의 짧은 이름을 풀고 아직 없는 파일도 성역으로 판정한다', (t) => {
  const root = fs.realpathSync.native(tempDir(t));
  fs.mkdirSync(path.join(root, 'packages/synk-core'), { recursive: true });
  // 8.3 이름 생성이 꺼진 볼륨에서도 같은 별칭을 재현한다.
  const alias = path.join(root, 'PACKAG~1');
  const actual = path.join(root, 'packages');
  const native = fs.realpathSync.native, lstat = fs.lstatSync;
  t.mock.method(fs, 'lstatSync', (p, ...args) => lstat(p === alias ? actual : p, ...args));
  t.mock.method(fs.realpathSync, 'native', (p, ...args) => native(p === alias ? actual : p, ...args));
  const target = 'PACKAG~1/synk-core/new.js';
  assert.equal(assimilation.resolveTargetRealRel(target, root).realRel, 'packages/synk-core/new.js');
  assert.equal(assimilation.targetTouchesSanctuary(target, root), true);
  if (process.platform === 'win32') {
    assert.equal(assimilation.resolveTargetRealRel('PACKAGES/SYNK-CORE/new.js', root).realRel, 'packages/synk-core/new.js');
  }
});

test('B3 기동 전 시간 초과만 변경 명령을 대체 실행하며 비정상 시간 값으로 즉시 만료되지 않는다', async (t) => {
  const binDir = tempDir(t), pinsPath = path.join(binDir, 'pins.json');
  const sha256 = createHash('sha256').update('stub').digest('hex');
  fs.writeFileSync(path.join(binDir, bridge.hashedBinaryName(sha256)), 'stub');
  fs.writeFileSync(pinsPath, JSON.stringify({ schema: 'synk-cortex-native-pins/v1', protocolVersion: 1,
    binaries: { [bridge.platformKey()]: { sha256, size: 4 } } }));
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let child, sent = [], fallbacks = 0;
  const run = (timeoutMs, mode = 'auto') => bridge.runNativeCommand({
    cmd: 'wal-commit', binDir, pinsPath, timeoutMs, env: { SYNK_CORTEX_NATIVE: mode }, jsFallback: () => ++fallbacks,
    spawnImpl() {
      child = new EventEmitter();
      child.kill = t.mock.fn();
      child.stdin = Object.assign(new EventEmitter(), { end: s => sent.push(JSON.parse(s).timeoutMs) });
      child.stdout = new EventEmitter();
      return child;
    },
  });
  for (const ms of [0, -1]) await assert.rejects(run(ms), /CORTEX_NATIVE_TIMEOUT_INVALID/);
  assert.equal(child, undefined);
  const pre = run(10);
  t.mock.timers.tick(10);
  assert.equal((await pre).meta.reason, 'native_start_failed');
  assert.equal(child.kill.mock.callCount(), 1);
  child.emit('spawn');
  assert.deepEqual(sent, []);
  const required = run(10, 'require');
  t.mock.timers.tick(10);
  await assert.rejects(required, /CORTEX_NATIVE_TIMEOUT/);
  for (const ms of [undefined, NaN, Infinity, 'invalid', 2 ** 31]) {
    const post = run(ms);
    child.emit('spawn');
    assert.equal(sent.at(-1), 30_000);
    t.mock.timers.tick(29_999);
    assert.equal(child.kill.mock.callCount(), 0);
    t.mock.timers.tick(1);
    await assert.rejects(post, { code: 'CORTEX_NATIVE_MUTATING_CRASH_RECOVERY_REQUIRED' });
  }
  assert.equal(fallbacks, 1);
});

test('경량 검색은 짧은 글, URL 목록과 검색 문서의 언급과 인용을 따로 센다', async () => {
  const result = 경량검색읽기([{ 제목: 'SYNK', 요약: '유학 안내', 주소: 'https://go.synk.im/info' }]);
  assert.equal(result.언급, true);
  assert.equal(result.인용, true);
  assert.deepEqual(result.사용, { 입력: 0, 출력: 0, 검색: 1 });
  assert.equal(경량검색읽기(['https://synk.im.evil.example/']).인용, false);
  assert.equal(경량검색읽기('링크 https://synk.im/guide').인용, true);
  assert.equal(경량검색읽기([]).답없음, true);
  const q = { id: 'Q1', 글: '유학 서비스' };
  const link = await 경량검색묻기(q, { 검색하기: (글) => {
    assert.equal(글, q.글);
    return [{ 주소: 'https://synk.im/' }];
  } });
  assert.equal(link.인용, true);
  assert.equal(link.언급, false);
  assert.equal(link.답없음, false);
});

test('경량 공급자와 환경변수는 생성 호출을 하지 않고 정적 결과는 TTL 안에서만 이월한다', async (t) => {
  const key = 'SYNK_SITE_CHECK_MODE', old = process.env[key];
  t.after(() => { if (old === undefined) delete process.env[key]; else process.env[key] = old; });
  delete process.env[key];
  let searched = 0, generated = 0;
  const generate = () => { generated++; throw Error('생성 호출'); };
  const options = {
    날: '2026-12-01', 현재시각: Date.parse('2026-12-01'), 정적TTL일: 3, 사이ms: 0,
    질문들: [{ id: 'Q1', 글: '유학 정보', 정적: true }],
    묻기: { Claude: generate, Gemini: generate },
  };
  const search = () => { searched++; return [{ 제목: 'SYNK', 주소: 'https://synk.im' }]; };
  const first = await 회차재기({ ...options, 경량검색: search });
  assert.deepEqual(first.서비스.map((s) => s.이름), ['경량검색']);
  const [r] = first.서비스[0].판정들;
  assert.ok(r.언급 && r.인용 && !r.답없음);
  process.env[key] = 'light_search';
  const run = (date) => 회차재기({ ...options, 현재시각: Date.parse(date), 이전결과: first, 검색하기: search });
  const reused = (await run('2026-12-03')).서비스[0].판정들[0];
  assert.equal(reused.재사용, true);
  assert.equal(reused.사용.검색, 0);
  assert.equal(searched, 1);
  assert.equal((await run('2026-12-04')).서비스[0].판정들[0].사용.검색, 1);
  assert.equal(searched, 2);
  assert.equal(generated, 0);
});

test('경량 공급자가 이미 읽은 답과 문항에 저장한 결과도 생성 없이 판정한다', async (t) => {
  const key = 'SYNK_SITE_CHECK_MODE', old = process.env[key];
  t.after(() => { if (old === undefined) delete process.env[key]; else process.env[key] = old; });
  process.env[key] = 'light_search';
  const 질문들 = [{ id: 'Q1', 글: '한국 유학', 검색결과: [{ 요약: 'SYNK', 주소: 'https://synk.im/guide' }] }];
  const opts = { 질문들, 묻기: { Claude: () => assert.fail('생성 호출') } };
  for (const 경량검색 of [undefined, (q) => 경량검색묻기(q)]) {
    const r = await 회차재기({ ...opts, 경량검색 });
    const [ans] = r.서비스[0].판정들;
    assert.equal(ans.인용, true);
    assert.equal(ans.언급, true);
    assert.equal(ans.사용.출력, 0);
  }
});

const localOptions = {
  언어이름: '영어', 문법모델: 'grammar', 역모델: 'reverse', 선필터: true,
  줄들: [{ id: 'clear', 글: 'This is clear.' }, { id: 'weak', 글: 'This sounds odd.' }],
};
const L1옵션 = (tryDecideScore) => ({ 언어코드: 'en', 연결: { PUBLIC: 'public_non_pii', tryDecideScore } });

test('L0 파손 줄은 두 층에서 제외하고 L1 2.5점 이상은 역번역만 받는다', async () => {
  const calls = [];
  const r = await 대조하기({
    ...localOptions,
    줄들: [
      { id: 'a', 글: '' }, { id: 'b', 글: 'broken\u0001' }, { id: 'c', 글: 'Hi {{name}}' },
      ...localOptions.줄들,
    ],
    L1옵션: L1옵션(async ({ questions }) => {
      assert.deepEqual(Object.keys(questions), ['l0', 'l1']);
      return { ok: true, provider: 'local-test', answers: { l0: { score: 2.5 }, l1: { score: 2.49 } } };
    }),
    부름: async (model, prompt) => {
      calls.push([model, prompt]);
      return JSON.stringify({ 줄: model === 'grammar'
        ? [{ id: 'weak', 판정: '정상' }]
        : [{ id: 'clear', 직역: '확실하다' }, { id: 'weak', 직역: '어색하다' }] });
    },
  });
  assert.deepEqual(r.호출오류, []);
  assert.deepEqual(calls.map(([m]) => m), ['grammar', 'reverse']);
  for (const [, prompt] of calls) assert.doesNotMatch(prompt, /broken|\{\{name\}\}/);
  assert.doesNotMatch(calls[0][1], /This is clear/);
  assert.match(calls[0][1], /This sounds odd/);
  assert.match(calls[1][1], /This is clear/);
  for (const z of r.줄.slice(0, 3)) {
    assert.equal(z.문법, '파손');
    assert.match(z.문제, /^L0 기계 파손: /);
    assert.equal(z.판정, '검수 필요');
    assert.equal(z.문법모델, null);
    assert.equal(z.역모델, null);
  }
  const [, , , clear, weak] = r.줄;
  assert.equal(clear.문법, '정상');
  assert.equal(clear.문법모델, 'local-test');
  assert.equal(clear.L1점수, 2.5);
  assert.equal(clear.직역, '확실하다');
  assert.equal(clear.판정, '거름망 통과');
  assert.equal(weak.문법모델, 'grammar');
  assert.equal(weak.역모델, 'reverse');
});

test('CL1 금기가 있으면 앞 판 L1 통과 줄까지 문법 질문에 포함하고 불편 판정을 보존한다', async () => {
  const calls = [];
  const options = {
    ...localOptions, 금기: '손짓에 주의', 줄들: [...localOptions.줄들, { id: 'broken', 글: '{{name}}' }],
    L1옵션: L1옵션(async () => ({ ok: true, answers: { l0: { score: 3 }, l1: { score: 3 } } })),
    부름: async (model, prompt) => {
      calls.push([model, prompt]);
      return JSON.stringify({ 줄: localOptions.줄들.map(({ id }) => model === 'grammar'
        ? { id, 판정: '정상', 불편: '무례한 손짓' } : { id, 직역: '직역' }) });
    },
  };
  const prior = { 문법: '자연', L1점수: 3, 판정: '거름망 통과', 직역: '직역', 번역: options.줄들[0].글, id: 'clear' };
  const r = await 대조하기({ ...options, 이전결과: new Map([['clear', prior]]) });
  assert.deepEqual(calls.map(([model]) => model), ['grammar', 'reverse']);
  assert.match(calls[0][1], /손짓에 주의/);
  for (const [, prompt] of calls) {
    assert.match(prompt, /This is clear/);
    assert.match(prompt, /This sounds odd/);
    assert.doesNotMatch(prompt, /\{\{name\}\}/);
  }
  assert.deepEqual([r.문법묶음수, r.역묶음수, r.이은줄], [1, 1, 0]);
  for (const row of r.줄.slice(0, 2)) {
    assert.equal(row.판정, '검수 필요');
    assert.equal(row.불편, '무례한 손짓');
    assert.equal(row.문법모델, 'grammar');
    assert.equal(row.L1점수, undefined);
  }
  assert.equal(r.줄[2].문법, '파손');
  const only = await 대조하기({ ...options, 문법만: true });
  assert.deepEqual([only.문법묶음수, only.역묶음수], [1, 0]);
});

test('CL2, CL4, CL5 일반 및 판본 검사에서 ISO 코드를 보내고 역번역만 부른 경우의 출처를 보존한다', async (t) => {
  const dir = tempDir(t), input = path.join(dir, 'in.json'), caller = path.join(dir, 'caller.cjs');
  const prev = process.env.SYNK_LOCALCHECK_CALLER;
  t.after(() => { if (prev === undefined) delete process.env.SYNK_LOCALCHECK_CALLER; else process.env.SYNK_LOCALCHECK_CALLER = prev; });
  process.env.SYNK_LOCALCHECK_CALLER = caller;
  fs.writeFileSync(caller, 'exports.부르기 = () => ({ text: JSON.stringify({ 줄: [{ id: "line", 직역: "안녕" }] }) });');
  fs.writeFileSync(input, JSON.stringify({ 꼴: '판본글/1', 언어: 'th', 줄: [{ id: 'line', 글: 'สวัสดี' }] }));
  fs.mkdirSync(path.join(dir, '게시'));
  fs.writeFileSync(path.join(dir, '게시/준비.json'), JSON.stringify({ 돌림: { 판본: { th: { 글: 'in.json' } } } }));
  const profile = require('../tools/lib/현지화프로필.js');
  t.mock.method(profile, '언어', () => ({ 코드: 'th', 이름: 'Thai', 나라: [] }));
  t.mock.method(profile, '금기요약', () => '  ');
  const log = t.mock.method(console, 'log', () => {});
  const states = [];
  t.mock.method(require('../tools/lib/판단모델연결.js'), 'tryDecideScore', async ({ state }) => {
    states.push(state);
    // 출처 이름이 비어 있어도 호출하지 않은 문법 모델로 메우지 않는다.
    return { ok: true, provider: ' ', answers: { l0: { score: 3 } } };
  });
  const answer = path.join(dir, 'answer.json');
  fs.writeFileSync(answer, JSON.stringify({ 줄: [{ id: 'line', 직역: '인사' }] }));
  for (const args of [['--파일', input, '--언어', 'Thai'], ['--판본', dir, '--키', 'th']]) {
    const output = path.join(dir, args[0] + '.json');
    assert.equal(await main([...args, '--선필터', '--밖', output]), 0);
    const report = () => JSON.parse(fs.readFileSync(output, 'utf8'));
    const r = report(), [row] = r.줄;
    assert.deepEqual([r.묶음수, r.문법묶음수, r.역묶음수, r.문법모델], [1, 0, 1, null]);
    assert.deepEqual([row.문법, row.L1점수, row.직역], ['정상', 3, '안녕']);
    assert.equal(이을수있나(row), true);
    assert.equal(줄판정({ ...row, 문법: '자연' }).판정, '거름망 통과');
    assert.equal(판본판정(r.줄, { 뜻대조: '모든 줄의 직역과 원문을 확인했습니다' }).결과, '통과');
    assert.equal(await main(['--대조표', output, '--역번역답', answer]), 0);
    assert.equal(report().줄[0].직역Opus, '인사');
  }
  assert.equal(states.length, 2);
  for (const state of states) assert.match(state, /\(th\)/);
  assert.ok(log.mock.calls.some(c => c.arguments[0].includes('문법: 정상')));
});

test('문법만 모드에서 L1 확신 줄은 추가 호출이 없고 L1 오류는 기존 채점으로 돌아간다', async (t) => {
  const key = 'SYNK_ENABLE_L1_LOCALCHECK', old = process.env[key];
  t.after(() => { if (old === undefined) delete process.env[key]; else process.env[key] = old; });
  process.env[key] = '1';
  const calls = [];
  const run = (decide) => 대조하기({
    ...localOptions, 선필터: undefined, 줄들: localOptions.줄들.slice(0, 1), 문법만: true,
    L1옵션: L1옵션(decide),
    부름: async (m) => { calls.push(m); return '{"줄":[{"id":"clear","판정":"정상"}]}'; },
  });
  const high = await run(async () => ({ ok: true, answers: { l0: { score: 3 } } }));
  assert.equal(high.줄[0].문법모델, 'L1-decision');
  assert.equal(high.줄[0].역모델, null);
  assert.equal(high.묶음수, 0);
  assert.deepEqual([high.문법묶음수, high.역묶음수], [0, 0]);
  assert.deepEqual(calls, []);
  const fallback = await run(async () => { throw Error('unavailable'); });
  assert.equal(fallback.줄[0].문법, '정상');
  assert.deepEqual(calls, ['grammar']);
});

test('현지어대조 CLI의 --선필터는 비어 있는 판본 글을 누락하지 않고 검수 필요로 기록한다', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-localcheck-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const input = path.join(dir, 'input.json'), output = path.join(dir, 'report.json');
  const caller = path.join(dir, 'unused.cjs');
  fs.writeFileSync(caller, 'exports.부르기 = () => { throw Error("파손 줄 모델 호출"); };');
  fs.writeFileSync(input, JSON.stringify({
    꼴: '판본글/1', 편: '연습', 줄: [
      { id: 'ko', 칸: '한국어', 글: '원문' },
      { id: 'empty', 칸: '번역', 글: '' },
      { id: 'blank', 칸: '번역', 글: ' \n ' },
      { id: 'var', 칸: '번역', 글: 'Hello {{name}}' },
    ],
  }));
  const run = spawnSync(process.execPath, [
    require.resolve('../tools/현지어대조.js'), '--선필터', '--언어', '영어', '--파일', input, '--밖', output,
  ], { encoding: 'utf8', env: { ...process.env, SYNK_ENABLE_L1_LOCALCHECK: '0', SYNK_LOCALCHECK_CALLER: caller } });
  assert.equal(run.status, 2, run.stderr);
  const result = JSON.parse(fs.readFileSync(output, 'utf8'));
  assert.equal(result.묶음수, 0);
  assert.deepEqual(result.호출오류, []);
  assert.deepEqual(result.줄.map((r) => r.id), ['empty', 'blank', 'var']);
  assert.ok(result.줄.every((r) => r.판정 === '검수 필요' && r.문법 === '파손' && r.문법모델 === null && r.역모델 === null));
});

function findPython(candidates, probe = spawnSync) {
  return candidates.find(exe => {
    const r = probe(exe, ['--version'], { windowsHide: true, timeout: 5000, stdio: 'ignore' });
    return !r.error && r.status === 0;
  });
}

test('A4, CA1 Python 실행 별칭의 9009 종료와 없는 후보를 지나 실제 인터프리터를 찾는다', () => {
  const probe = (exe, args) => {
    assert.deepEqual(args, ['--version']);
    if (exe === 'missing') return { error: { code: 'ENOENT' }, status: null };
    return { status: exe === 'python' ? 9009 : 0 };
  };
  assert.equal(findPython(['python', 'missing', 'py'], probe), 'py');
  assert.equal(findPython(['python', 'missing'], probe), undefined);
});

test('노래 검수는 구판 귀 설정도 Scribe 한 번으로 정리하고 자모 편집 거리로 채점한다', (t) => {
  const file = new URL('../tools/노래검수.py', import.meta.url);
  assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /generativelanguage\.googleapis\.com|ear_gemini|GEMINI_(?:PROMPT|MODELS)|_gemini_dead/);
  const script = [
    'import runpy, sys',
    'from unittest.mock import MagicMock',
    // 이 시험은 오디오 입출력 없이 자모 계산과 귀 선택만 실행한다.
    'for name in ("numpy", "scipy", "scipy.ndimage", "scipy.signal"): sys.modules[name] = MagicMock()',
    'm = runpy.run_path(sys.argv[1])',
    'assert m["EARS"] == {"scribe": m["ear_scribe"]}',
    'for ears in ["gemini", ("scribe", "gemini"), "scribe,gemini", ("scribe",)]:',
    '    assert m["normalize_ears"](ears) == ("scribe",)',
    'score = m["jamo_similarity"]',
    'assert score("한글", "한 글") == 1',
    'assert score("강", "간") == 1 - 1/3',
    'assert score("한글", "") == 0',
  ].join('\n');
  const installed = process.platform === 'win32' ? ['python', 'py'] : ['python3', 'python'];
  const bundled = path.join(os.homedir(), '.cache', 'codex-runtimes', 'codex-primary-runtime',
    'dependencies', 'python', process.platform === 'win32' ? 'python.exe' : 'bin/python3');
  const python = findPython([...new Set([process.env.PYTHON, ...installed, bundled].filter(Boolean))]);
  if (!python) return t.skip('실행 가능한 Python 인터프리터가 없다');
  const run = spawnSync(python, ['-B', '-X', 'utf8', '-c', script, fileURLToPath(file)], { encoding: 'utf8', windowsHide: true });
  assert.ifError(run.error);
  assert.equal(run.status, 0, run.stderr);
});
