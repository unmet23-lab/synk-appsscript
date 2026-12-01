'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const cp = require('node:child_process');
const { createHash } = require('node:crypto');
const { performance } = require('node:perf_hooks');
const { parseArgs } = require('node:util');

const { values } = parseArgs({ options: {
  binary: { type: 'string' }, output: { type: 'string' }, pairs: { type: 'string', default: '6' },
  revision: { type: 'string', default: 'HEAD' }, priority: { type: 'string', default: 'below' },
}});
if (!values.binary || !values.output) throw Error('--binary와 --output을 지정하세요.');
const pairs = Number(values.pairs);
if (!Number.isSafeInteger(pairs) || pairs < 2 || pairs % 2) throw Error('--pairs는 2 이상의 짝수여야 합니다.');
if (!['below', 'normal'].includes(values.priority)) throw Error('--priority는 below 또는 normal입니다.');
if (values.priority === 'below') os.setPriority(0, os.constants.priority.PRIORITY_BELOW_NORMAL);
const binary = path.resolve(values.binary);
const output = path.resolve(values.output);
if (fs.existsSync(output)) throw Error('새 결과 파일 이름을 지정하세요.');
const source = path.resolve(__dirname, '../..');
const preload = path.join(__dirname, 'preload.cjs');
const hook = path.join(source, 'tools/지금상태.js');
const sha = input => createHash('sha256').update(input).digest('hex');
const binaryHash = sha(fs.readFileSync(binary));
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) =>
  !/^(?:GIT_|SYNK_|NODE_OPTIONS$|NODE_TEST_CONTEXT$)/i.test(k)));
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-now-go-'));
const repo = path.join(scratch, 'SYNK-appsscript');
const clock = path.join(scratch, 'clock.cjs');
const result = { pairs, priority: values.priority, actualPriority: os.getPriority(), node: process.version,
  binaryHash, samples: [], checks: [] };

function git(dir, ...args) {
  return cp.execFileSync('git', ['-C', dir, ...args], { env, encoding: 'utf8', windowsHide: true, timeout: 30000 }).trim();
}
function setup() {
  env.GIT_CONFIG_GLOBAL = path.join(scratch, 'empty-gitconfig');
  env.GIT_CONFIG_NOSYSTEM = '1';
  result.head = git(source, 'rev-parse', '--verify', values.revision + '^{commit}');
  result.sourceHashes = {};
  for (const rel of ['tools/지금상태.js', 'tools/lib/지금상태기록.js', 'tools/lib/지금상태판.js', 'tools/lib/표.js']) {
    const expected = git(source, 'rev-parse', result.head + ':' + rel);
    assert.equal(git(source, 'hash-object', '--path=' + rel, rel), expected, rel + ' 버전 불일치');
    result.sourceHashes[rel] = expected;
  }
  result.preloadHash = sha(fs.readFileSync(preload));
  fs.mkdirSync(repo);
  git(repo, 'init', '-q');
  const objects = git(source, 'rev-parse', '--path-format=absolute', '--git-path', 'objects');
  fs.writeFileSync(path.join(repo, '.git/objects/info/alternates'), objects + '\n');
  git(repo, 'update-ref', '--no-deref', 'HEAD', result.head);
  fs.writeFileSync(path.join(repo, '.git/FETCH_HEAD'), result.head + '\n');
  fs.writeFileSync(clock, 'Date.now = () => Number(process.env.BENCH_NOW_MS);\n');
  const editTime = Number(git(source, 'log', '-1', '--format=%ct', result.head, '--', 'tools/지금상태.js'));
  assert.ok(editTime > 0);
  return new Date((editTime - 1) * 1000).toISOString();
}
const jsonl = object => JSON.stringify(object) + '\n';
function sampleRow(i, started) {
  return jsonl({ type: 'user', sample: i, timestamp: started, message: { content: '고정된 여기까지의 기록. '.repeat(145) } });
}
function toolRow(name, started) {
  return jsonl({ type: 'assistant', timestamp: started, cwd: repo, message: { content: [
    { type: 'tool_use', name, input: { file_path: 'tools/지금상태.js' } },
  ] } });
}
function run(which, dir, input, now, missing, referenceOnly) {
  const optimized = which === 'go' && !referenceOnly;
  const args = optimized ? ['--require', clock, '--require', preload, hook] : ['--require', clock, hook];
  const childEnv = { ...env, BENCH_NOW_MS: String(now), SYNK_지금상태폴더: dir, SYNK_지금상태뿌리: repo,
    SYNK_지금상태_받은때검사: '1', SYNK_HOOK_GO_TRACE: '1',
    SYNK_HOOK_GO_BINARY: missing ? path.join(scratch, 'no-such-helper') : binary };
  const start = performance.now();
  const child = cp.spawnSync(process.execPath, args, { env: childEnv, input: JSON.stringify(input), cwd: repo,
    windowsHide: true, timeout: 30000, maxBuffer: 4 * 1024 * 1024 });
  const wallMs = performance.now() - start;
  if (child.error) throw child.error;
  if (child.status !== 0) throw Error('훅 종료 ' + child.status + ' ' + child.stderr.toString().slice(-350));
  const trace = child.stderr.toString().trim().split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line))
    .filter(row => row.phase === 'transcript');
  const log = JSON.parse(fs.readFileSync(path.join(dir, '기록.jsonl'), 'utf8').trimEnd().split('\n').at(-1));
  assert.ok(!log.오류, String(log.오류));
  const stateFile = path.join(dir, input.session_id + '.json');
  const indexFile = path.join(dir, '.기록색인-' + input.session_id + '.json');
  return { bytes: child.stdout, wallMs, trace, log, state: fs.readFileSync(stateFile), index: fs.readFileSync(indexFile) };
}
function compare(label, pair, input, options = {}) {
  const { expectedOutput, route, missing = false, referenceOnly = false, measured = false } = options;
  const now = Date.now();
  const both = {};
  const order = pair % 2 ? ['go', 'node'] : ['node', 'go'];
  for (const who of order) both[who] = run(who, path.join(scratch, who), input, now, missing, referenceOnly);
  const a = both.node, b = both.go;
  const row = { label, pair: pair + 1, order, nodeMs: a.wallMs, goMs: b.wallMs, bytes: a.bytes.length,
    outputHash: sha(a.bytes), stateHash: sha(a.state), indexHash: sha(a.index), trace: b.trace, reason: a.log.까닭,
    timeoutNode: a.log.git시간초과 || 0, timeoutGo: b.log.git시간초과 || 0 };
  (measured ? result.samples : result.checks).push(row);
  assert.equal(a.bytes.length > 0, expectedOutput, label + ' 기준 출력 유무');
  assert.ok(a.bytes.equals(b.bytes), label + ' 표준출력 불일치');
  assert.ok(a.state.equals(b.state), label + ' 세션 상태 불일치');
  assert.ok(a.index.equals(b.index), label + ' 후속 실행용 기록 색인 불일치');
  assert.equal(a.log.까닭, b.log.까닭, label + ' 판정 불일치');
  assert.ok(!row.timeoutNode && !row.timeoutGo, label + ' Git 조회 시간 초과');
  if (route) assert.ok(b.trace.some(r => r.route === route), label + ' 실행 경로 ' + JSON.stringify(b.trace));
  return row;
}
function percentile(values, p) {
  const sorted = [...values].sort((a, b) => a - b);
  if (p === 0.5 && sorted.length % 2 === 0) return (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2;
  return sorted[Math.ceil(sorted.length * p) - 1];
}
function summarize() {
  result.summary = {};
  for (const label of new Set(result.samples.map(row => row.label))) {
    const rows = result.samples.filter(row => row.label === label);
    const node = percentile(rows.map(row => row.nodeMs), 0.5), go = percentile(rows.map(row => row.goMs), 0.5);
    result.summary[label] = { pairs: rows.length, node, go, savedPct: 100 * (node - go) / node,
      pairedMedianMs: percentile(rows.map(row => row.nodeMs - row.goMs), 0.5),
      wins: rows.filter(row => row.goMs < row.nodeMs).length };
  }
}
try {
  const started = setup();
  const big = Array.from({ length: 3840 }, (_, i) => sampleRow(i, started)).join('');
  const append = Array.from({ length: 160 }, (_, i) => sampleRow(3840 + i, started)).join('');
  result.baseBytes = Buffer.byteLength(big);
  result.appendBytes = Buffer.byteLength(append);
  const transcript = path.join(scratch, 'session.jsonl');
  const inputFor = id => ({ cwd: repo, session_id: id, transcript_path: transcript, hook_event_name: 'SessionStart', source: 'resume' });
  for (let i = 0; i < pairs; i++) {
    for (const edited of i % 2 ? [true, false] : [false, true]) {
      const kind = edited ? 'edit' : 'read';
      const input = inputFor(kind + '-' + i);
      fs.writeFileSync(transcript, big + toolRow(edited ? 'Edit' : 'Read', started));
      compare(kind + '-cold', i, input, { route: 'go', expectedOutput: edited, measured: true });
      fs.appendFileSync(transcript, jsonl({ type: 'user', timestamp: started, message: { content: '다음 기록' } }));
      compare(kind + '-small', i, input, { route: 'node-small', expectedOutput: edited, measured: true });
      fs.appendFileSync(transcript, append);
      compare(kind + '-large', i, input, { route: 'go', expectedOutput: edited, measured: true });
    }
  }

  // 기존 색인과 Go가 쓴 색인을 일반 Node 훅이 다음 회차에 실제로 다시 사용한다.
  const input = inputFor('replace');
  const first = big + toolRow('Edit', started);
  const second = big + toolRow('Read', started);
  assert.equal(Buffer.byteLength(first), Buffer.byteLength(second));
  fs.writeFileSync(transcript, first);
  compare('replacement-initial', 0, input, { route: 'go', expectedOutput: true });
  fs.writeFileSync(transcript, second);
  compare('same-length-overwrite', 1, input, { route: 'go', expectedOutput: false });
  fs.renameSync(transcript, transcript + '.old');
  fs.writeFileSync(transcript, first);
  compare('same-length-replace', 0, input, { route: 'go', expectedOutput: true });
  fs.appendFileSync(transcript, sampleRow(4200, started));
  compare('node-reads-go-index', 1, input, { referenceOnly: true, expectedOutput: true });
  fs.writeFileSync(transcript, first);
  compare('unavailable-helper', 0, inputFor('offline'), { missing: true, route: 'node-fallback', expectedOutput: true });
  const mixed = [
    sampleRow(0, started), '{"malformed":\n', // 손상 행과 아직 LF가 없는 끝줄
    jsonl({ type: 'system', subtype: 'compact_boundary' }),
    jsonl({ type: 'attachment', timestamp: started, attachment: { type: 'hook_additional_context' }, message: '〔지금 상태〕' }),
    jsonl({ type: 'assistant', isSidechain: true, cwd: repo, message: { content: [
      { type: 'tool_use', name: 'Edit', input: { file_path: 'experiences/분리/README.md' } },
    ] } }),
    jsonl({ type: 'user', message: { content: '한글😀'.repeat(12000) } }).replace(/\n$/, '\r\n'),
    toolRow('Edit', started).trimEnd(),
  ].join('');
  fs.writeFileSync(transcript, mixed);
  compare('mixed-compact', 1, { ...inputFor('mixed'), source: 'compact' }, { route: 'go', expectedOutput: true });
  fs.appendFileSync(transcript, '\n' + sampleRow(4400, started));
  compare('mixed-incomplete-append', 0, inputFor('mixed'), { expectedOutput: true });
  assert.equal(sha(fs.readFileSync(binary)), binaryHash);
  assert.equal(sha(fs.readFileSync(preload)), result.preloadHash);
  summarize();
  result.ok = true;
} catch (error) {
  result.ok = false;
  result.error = error.message;
  process.exitCode = 1;
} finally {
  fs.writeFileSync(output, JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ ok: result.ok, error: result.error, summary: result.summary, checks: result.checks.length }, null, 2));
  fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
}
