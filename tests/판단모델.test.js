'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const { DatabaseSync } = require('node:sqlite');
const decision = require('../tools/lib/판단모델.js');
const industry = require('../tools/업종브리핑/나누기.js');
const comments = require('../tools/sns댓글소통/lib/생성.js');
const { syncSovereignManifest } = require('../tools/lib/원장스풀러.js');
const { loadPersonas } = require('../tools/sns댓글소통/lib/페르소나.js');
const ledgerPath = require.resolve('../tools/판단예산발급.mjs');
const budget = import(pathToFileURL(ledgerPath).href);
const NOW = Date.parse('2026-12-10T05:00:00Z');
const A = 'a0000000-0000-4000-8000-000000000001';
const B = 'b0000000-0000-7000-9000-000000000002';
const hash = 'ab'.repeat(32);
const rollback = { code: 'BUDGET_LEDGER_ROLLBACK_OR_SPLIT_BRAIN', exitCode: 2 };
const halted = { code: 'DECISION_CIRCUIT_HALTED', exitCode: 2 };

async function fixture(t, hostCapUsd = 2.75) {
  const ledger = await budget;
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-decision-test-'));
  t.after(() => fs.rmSync(stateDir, { recursive: true, force: true }));
  const opts = { stateDir, nowMs: NOW };
  const lease = hostCapUsd === null ? {} : ledger.registerHostLease({ ...opts, machineUuid: A, hostCapUsd });
  const reserve = (reqId, expectedPrevSeq = 0, extra = {}) => ledger.reserveDecisionBudget({
    ...opts, machineUuid: A, leaseVersion: lease.leaseVersion, provider: 'snap', worstCaseUsd: 0.05, reqId, expectedPrevSeq, ...extra,
  });
  const audit = (month = '2026-12') => fs.readFileSync(path.join(stateDir, '판단장부-' + month + '.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
  return { ...ledger, opts, lease, reserve, audit, stateDir, stopFile: path.join(stateDir, '판단멈춤.json'),
    input: { ...opts, machineUuid: A, state: { text: '겨울 코트 할인' }, questions: { topic: '할인인가?' },
      dataClass: 'public_non_pii', apiKey: 'test-key-local', providerMeta: { paid: true } } };
}

function env(t, name, value) {
  const prev = process.env[name];
  if (value === undefined) delete process.env[name]; else process.env[name] = value;
  t.after(() => { if (prev === undefined) delete process.env[name]; else process.env[name] = prev; });
}

const yes = (score = 0.9, usage = { input_tokens: 100, output_tokens: 0 }) => ({
  answers: { topic: { type: 'noul', noul: score } }, usage,
});
const response = (value, status = 200, headers) => new Response(JSON.stringify(value), { status, headers });
const shouldNotFetch = () => assert.fail('네트워크가 호출됨');

test('시험 환경에서는 명시한 격리 상태가 없으면 장부를 열지 않는다', async (t) => {
  env(t, 'SYNK_DECISION_STATE_DIR');
  const l = await budget;
  assert.throws(() => l.inspectDecisionBudget(), { code: 'DECISION_TEST_STATE_DIR_REQUIRED' });
});

test('등록은 로컬 UUID와 서명된 월 리스를 만들고 같은 등록은 멱등이다', async (t) => {
  const s = await fixture(t, null);
  const a = s.registerHostLease({ ...s.opts, hostCapUsd: 1.25 });
  assert.equal(fs.readFileSync(path.join(s.stateDir, '기기식별자.txt'), 'utf8').trim(), a.machineUuid);
  assert.match(a.machineUuid, /^[a-f\d-]{36}$/);
  assert.match(a.signature, /^[a-f\d]{64}$/);
  assert.deepEqual(s.getHostLease(s.opts), a);
  assert.deepEqual(s.registerHostLease({ ...s.opts, hostCapUsd: 1.25 }), a);
  assert.equal(s.audit().length, 1);
});

test('기본 상태 폴더를 명시해도 같은 상위 기기식별자를 읽는다', async (t) => {
  const s = await fixture(t, null);
  t.mock.method(os, 'homedir', () => s.stateDir);
  env(t, 'NODE_TEST_CONTEXT');
  env(t, 'SYNK_DECISION_STATE_DIR');
  const stateDir = path.join(s.stateDir, 'SYNK_보안', '판단예산');
  const options = { nowMs: NOW };
  const lease = s.registerHostLease({ ...options, hostCapUsd: 1 });
  assert.equal(fs.readFileSync(path.join(path.dirname(stateDir), '기기식별자.txt'), 'utf8').trim(), lease.machineUuid);
  assert.deepEqual(s.getHostLease({ ...options, stateDir }), lease);
  process.env.SYNK_DECISION_STATE_DIR = stateDir;
  assert.deepEqual(s.getHostLease(options), lease);
});

test('두 기기의 발급 합은 $2.75에서 멈추고 월중 변경이나 회수는 막힌다', async (t) => {
  const s = await fixture(t, 1);
  assert.throws(() => s.registerHostLease({ ...s.opts, machineUuid: B, hostCapUsd: 1.76 }), { code: 'BUDGET_CAP_EXCEEDED' });
  assert.equal(s.registerHostLease({ ...s.opts, machineUuid: B, hostCapUsd: 1.75 }).hostCapUsd, 1.75);
  for (const extra of [{ hostCapUsd: 0.9 }, { leaseVersion: 2 }, { revoke: true }, { reallocate: true }]) {
    assert.throws(() => s.registerHostLease({ ...s.opts, machineUuid: A, hostCapUsd: 1, ...extra }), { code: 'MID_MONTH_REALLOCATION_FORBIDDEN' });
  }
  assert.equal(s.inspectDecisionBudget(s.opts).sumIssuedThisMonthUsd, 2.75);
  assert.equal(s.inspectDecisionBudget(s.opts).providerHardCapUsd, 3);
});

test('KST 자정에 월을 바꾸되 기기 시퀀스는 계속 증가한다', async (t) => {
  const s = await fixture(t);
  s.reserve('old');
  const opts = { ...s.opts, nowMs: Date.parse('2026-12-31T15:00:00Z'), machineUuid: A, hostCapUsd: 2.75 };
  assert.throws(() => s.getHostLease(opts), { code: 'DECISION_UNREGISTERED_HOST' });
  const lease = s.registerHostLease(opts);
  assert.equal(lease.month, '2027-01');
  assert.equal(lease.lastSeq, 1);
  assert.equal(s.reserve('new', 1, { nowMs: opts.nowMs, leaseVersion: lease.leaseVersion }).seq, 2);
  assert.equal(s.audit().at(-1).type, 'expire');
});

test('미등록 기기, 잘못된 리스와 위조된 서명을 거부한다', async (t) => {
  const s = await fixture(t);
  assert.throws(() => s.reserve('unknown', 0, { machineUuid: B }), { code: 'DECISION_UNREGISTERED_HOST' });
  assert.throws(() => s.reserve('stale-lease', 0, { leaseVersion: 'wrong' }), { code: 'DECISION_UNREGISTERED_HOST' });
  const db = new DatabaseSync(path.join(s.stateDir, '판단예산.sqlite'));
  db.prepare('UPDATE leases SET signature = ?').run(hash);
  db.close();
  assert.throws(() => s.reserve('signature', 0), { code: 'DECISION_UNREGISTERED_HOST' });
});

test('CAS 불일치는 다음 요청과 프로세스까지 영구 정지한다', async (t) => {
  const s = await fixture(t);
  assert.equal(s.reserve('first').seq, 1);
  assert.throws(() => s.reserve('restored'), rollback);
  assert.equal(JSON.parse(fs.readFileSync(s.stopFile)).reason, rollback.code);
  fs.unlinkSync(s.stopFile);
  assert.throws(() => s.reserve('third', 1), halted);
});

test('독립 Node 두 개의 동일 CAS 중 하나만 예약을 발급받는다', async (t) => {
  const s = await fixture(t);
  const script = 'const l = await import(process.argv[1]); try { const r = l.reserveDecisionBudget(JSON.parse(process.argv[2])); console.log(r.seq); } catch(e) { console.log(e.code); process.exitCode = e.exitCode; }';
  const workers = ['one', 'two'].map((reqId) => new Promise((resolve, reject) => {
    const arg = JSON.stringify({ ...s.opts, machineUuid: A, leaseVersion: s.lease.leaseVersion, reqId, provider: 'snap', worstCaseUsd: 0.01, expectedPrevSeq: 0 });
    const child = spawn(process.execPath, ['--input-type=module', '-e', script, pathToFileURL(ledgerPath).href, arg]);
    let output = '';
    child.stdout.on('data', (data) => { output += data; });
    child.on('error', reject);
    child.on('close', (code) => resolve([code, output.trim()]));
  }));
  assert.deepEqual((await Promise.all(workers)).sort(), [[0, '1'], [2, rollback.code]]);
  assert.equal(s.audit().filter((line) => line.type === 'reserve').length, 1);
});

test('일반 판단 호출을 하는 독립 Node 두 개는 같은 기기의 시퀀스를 직렬화한다', async (t) => {
  const s = await fixture(t);
  const script = `
    const decision = require(process.argv[1]);
    const input = JSON.parse(process.argv[2]);
    process.send('ready');
    process.on('message', async () => {
      try {
        const result = await decision.decideYesNoBatch({ ...input, fetchImpl: async () =>
          new Response(JSON.stringify({ answers: { topic: { noul: 0.9 } }, usage: { input_tokens: 100, output_tokens: 0 } })) });
        console.log(result.ok);
      } catch (e) {
        console.log(e.code);
        process.exitCode = 2;
      } finally {
        process.disconnect();
      }
    });
  `;
  const workers = ['industry', 'comments'].map((reqId) => {
    const worker = spawn(process.execPath, ['-e', script, require.resolve('../tools/lib/판단모델.js'),
      JSON.stringify({ ...s.input, reqId })], { stdio: ['ignore', 'pipe', 'inherit', 'ipc'] });
    t.after(() => { if (worker.exitCode === null) worker.kill(); });
    const ready = new Promise((resolve, reject) => {
      worker.once('message', resolve);
      worker.once('error', reject);
      worker.once('exit', (code) => reject(new Error('worker exited before ready: ' + code)));
    });
    let output = '';
    worker.stdout.on('data', data => { output += data; });
    const done = new Promise(resolve => worker.once('close', code => resolve([code, output.trim()])));
    return { worker, ready, done };
  });
  await Promise.all(workers.map(({ ready }) => ready));
  for (const { worker } of workers) worker.send('start');
  assert.deepEqual(await Promise.all(workers.map(({ done }) => done)), [[0, 'true'], [0, 'true']]);
  assert.deepEqual(s.audit().filter(row => row.type === 'reserve').map(row => row.seq), [1, 2]);
  assert.equal(s.inspectDecisionBudget(s.opts).halted, false);
});

test('SQLite 백업이 돌아가도 남아 있는 감사 기록에서 역행을 검출한다', async (t) => {
  const s = await fixture(t);
  const file = path.join(s.stateDir, '판단예산.sqlite');
  const backup = fs.readFileSync(file);
  s.reserve('sent');
  fs.writeFileSync(file, backup);
  assert.throws(() => s.reserve('restored'), rollback);
});

test('커밋된 감사 줄이 일부만 쓰인 경우 재생해 중복 없이 복구한다', async (t) => {
  const s = await fixture(t);
  s.reserve('one');
  const file = path.join(s.stateDir, '판단장부-2026-12.jsonl');
  const body = fs.readFileSync(file);
  fs.truncateSync(file, body.length - 4);
  s.inspectDecisionBudget(s.opts);
  assert.deepEqual(fs.readFileSync(file), body);
});

test('이전 달 감사 파일은 다시 읽지 않다가 수정되면 역행을 검출한다', async (t) => {
  const s = await fixture(t);
  const oldFile = path.join(s.stateDir, '판단장부-2026-12.jsonl');
  const next = { ...s.opts, nowMs: Date.parse('2026-12-31T15:00:00Z') };
  s.registerHostLease({ ...next, machineUuid: A, hostCapUsd: 2.75 });
  const read = fs.readFileSync;
  let oldReads = 0;
  t.mock.method(fs, 'readFileSync', (file, ...args) => {
    if (file === oldFile) oldReads++;
    return read(file, ...args);
  });
  s.getHostLease(next);
  s.inspectDecisionBudget(next);
  assert.equal(oldReads, 0);
  fs.appendFileSync(oldFile, '{}\n');
  assert.throws(() => s.getHostLease(next), rollback);
  assert.equal(oldReads, 1);
});

test('감사 파일 추가 실패는 예약과 시퀀스를 되돌리고 원장을 정지한다', async (t) => {
  const s = await fixture(t);
  const append = t.mock.method(fs, 'appendFileSync', () => { throw Object.assign(new Error('disk full'), { code: 'ENOSPC' }); });
  try {
    assert.throws(() => s.reserve('no-token'), { code: 'DECISION_AUDIT_IO_FAILED' });
  } finally {
    append.mock.restore();
  }
  assert.equal(JSON.parse(fs.readFileSync(s.stopFile)).reason, 'DECISION_AUDIT_IO_FAILED');
  assert.equal(s.inspectDecisionBudget(s.opts).sumBilledThisMonthUsd, 0);
  assert.deepEqual(s.audit().map(row => row.type), ['issue']);
  assert.throws(() => s.reserve('blocked'), halted);
  s.resumeDecisionCircuit({ ...s.opts, reason: '디스크 확인' });
  assert.equal(s.reserve('no-token').seq, 1);
});

test('슬롯은 정확히 5분에 회수되고 예약 상한으로 만료 정산한다', async (t) => {
  const s = await fixture(t);
  for (let i = 0; i < 4; i++) s.reserve('r' + i, i);
  assert.throws(() => s.reserve('r4', 4, { nowMs: NOW + 299_999 }), { code: 'DECISION_CONCURRENCY_EXCEEDED' });
  assert.equal(s.reserve('r4', 4, { nowMs: NOW + 300_000 }).seq, 5);
  assert.deepEqual(s.audit().filter((r) => r.type === 'expire').map((r) => r.billedUsd), [0.05, 0.05, 0.05, 0.05]);
  const late = { ...s.opts, nowMs: NOW + 300_000, reqId: 'r0' };
  assert.deepEqual(s.settleDecisionBudget({ ...late, actualUsd: 0.01 }), { noop: true, status: 'expired' });
  assert.deepEqual(s.cancelDecisionBudget({ ...late, beforeSend: true }), { noop: true, status: 'expired' });
});

test('기기 상한에 그 기기의 예약·정산·만료를 함께 넣는다', async (t) => {
  const s = await fixture(t, 0.10);
  const b = s.registerHostLease({ ...s.opts, machineUuid: B, hostCapUsd: 1 });
  s.reserve('settled');
  s.settleDecisionBudget({ ...s.opts, reqId: 'settled', actualUsd: 0.05 });
  s.reserve('expiring', 0, { machineUuid: B, leaseVersion: b.leaseVersion, provider: 'jev' });
  s.reserve('last', 1, { nowMs: NOW + 300_000, provider: 'gemini-decision' });
  assert.throws(() => s.reserve('over', 2, { nowMs: NOW + 300_000, worstCaseUsd: 0.0001 }), { code: 'DECISION_BUDGET_EXHAUSTED' });
  assert.equal(s.inspectDecisionBudget({ ...s.opts, nowMs: NOW + 300_000 }).sumBilledThisMonthUsd, 0.15);
});

test('분할 리스는 기기별 $1.50과 $1.25를 모두 쓸 수 있고 전사 합계는 $2.75다', async (t) => {
  const s = await fixture(t, 1.50);
  const b = s.registerHostLease({ ...s.opts, machineUuid: B, hostCapUsd: 1.25 });
  for (const [machineUuid, leaseVersion, count] of [[A, s.lease.leaseVersion, 30], [B, b.leaseVersion, 25]]) {
    for (let i = 0; i < count; i++) {
      const r = s.reserve(machineUuid + ':' + i, i, { machineUuid, leaseVersion });
      s.settleDecisionBudget({ ...s.opts, ...r, actualUsd: 0.05 });
    }
    assert.throws(() => s.reserve('over:' + machineUuid, count, { machineUuid, leaseVersion, worstCaseUsd: 0.000000001 }),
      { code: 'DECISION_BUDGET_EXHAUSTED' });
  }
  assert.equal(s.inspectDecisionBudget(s.opts).sumBilledThisMonthUsd, 2.75);
});

test('실비 초과분 때문에 전사 상한에 닿으면 잔액이 남은 다른 기기도 막힌다', async (t) => {
  const s = await fixture(t, 1.50);
  const b = s.registerHostLease({ ...s.opts, machineUuid: B, hostCapUsd: 1.25 });
  const r = s.reserve('overrun');
  s.settleDecisionBudget({ ...s.opts, ...r, actualUsd: 2.74 });
  s.resumeDecisionCircuit({ ...s.opts, reason: '실비 확인' });
  const second = s.reserve('last-cent', 0, { machineUuid: B, leaseVersion: b.leaseVersion, worstCaseUsd: 0.01 });
  assert.throws(() => s.reserve('over-cap', 1, { machineUuid: B, leaseVersion: b.leaseVersion, worstCaseUsd: 0.000000001 }),
    { code: 'DECISION_BUDGET_EXHAUSTED' });
  assert.equal(second.reservedWorstCaseUsd, 0.01);
  assert.equal(s.inspectDecisionBudget(s.opts).sumBilledThisMonthUsd, 2.75);
});

test('요청별 $0.05 상한은 기기 리스 잔액과 따로 적용한다', async (t) => {
  const s = await fixture(t, 0.25);
  assert.throws(() => s.reserve('too-much', 0, { worstCaseUsd: 0.050000000001 }), { code: 'DECISION_BUDGET_EXHAUSTED' });
  assert.equal(s.reserve('allowed', 0, { worstCaseUsd: 0.05 }).reservedWorstCaseUsd, 0.05);
  for (const worstCaseUsd of [NaN, Infinity, -0.01, '0.01']) {
    assert.throws(() => s.reserve('invalid', 0, { worstCaseUsd }), { code: 'DECISION_BUDGET_INVALID_ARGUMENT' });
  }
});

test('네트워크 전 취소는 0원이며 전송 표시 뒤 취소와 중복 정산은 불가하다', async (t) => {
  const s = await fixture(t);
  const canceled = s.reserve('cancel');
  assert.equal(s.cancelDecisionBudget({ ...s.opts, ...canceled, beforeSend: true }).billedUsd, 0);
  assert.equal(s.inspectDecisionBudget(s.opts).sumBilledThisMonthUsd, 0);
  assert.equal(s.settleDecisionBudget({ ...s.opts, ...canceled, actualUsd: 9 }).noop, true);
  const sent = s.reserve('send', 1);
  s.markDecisionBudgetDispatched({ ...s.opts, ...sent });
  assert.throws(() => s.cancelDecisionBudget({ ...s.opts, ...sent, beforeSend: true }), { code: 'DECISION_CANNOT_CANCEL_AFTER_SEND' });
  assert.throws(() => s.reserve('send', 2), { code: 'DECISION_DUPLICATE_REQUEST' });
  assert.equal(s.settleDecisionBudget({ ...s.opts, ...sent, actualUsd: 0.01 }).billedUsd, 0.01);
  assert.equal(s.settleDecisionBudget({ ...s.opts, ...sent, actualUsd: 9 }).noop, true);
  assert.equal(s.cancelDecisionBudget({ ...s.opts, ...sent, beforeSend: true }).noop, true);
});

test('예측보다 큰 실비를 그대로 기록하고 영구 정지한다', async (t) => {
  const s = await fixture(t);
  s.reserve('overrun');
  assert.equal(s.settleDecisionBudget({ ...s.opts, reqId: 'overrun', actualUsd: 0.06 }).halted, true);
  assert.equal(s.inspectDecisionBudget(s.opts).sumBilledThisMonthUsd, 0.06);
  assert.throws(() => s.reserve('next', 1), halted);
});

test('소수 합산 오차로 같은 비용을 초과 정산하지 않는다', async (t) => {
  const s = await fixture(t);
  const r = s.reserve('decimal', 0, { worstCaseUsd: 0.013 });
  const settled = s.settleDecisionBudget({ ...s.opts, ...r, actualUsd: 0.006 + 0.007 });
  assert.equal(settled.billedUsd, 0.013);
  assert.equal(settled.halted, false);
});

test('만료 뒤 도착한 초과 실비는 원장과 감사 파일에 한 번 반영하고 정지한다', async (t) => {
  const s = await fixture(t);
  const r = s.reserve('late');
  const opts = { ...s.opts, ...r, nowMs: NOW + 300_000, actualUsd: 0.06 };
  assert.equal(s.inspectDecisionBudget(opts).sumBilledThisMonthUsd, 0.05);
  const result = s.settleDecisionBudget(opts);
  assert.equal(result.billedUsd, 0.06);
  assert.equal(result.halted, true);
  assert.equal(s.settleDecisionBudget(opts).noop, true);
  assert.deepEqual(s.audit().slice(-2).map(row => [row.type, row.billedUsd]), [['expire', 0.05], ['settle', 0.06]]);
  assert.equal(s.inspectDecisionBudget(opts).sumBilledThisMonthUsd, 0.06);
  assert.equal(JSON.parse(fs.readFileSync(s.stopFile)).reason, 'DECISION_COST_ESTIMATE_EXCEEDED');
});

test('정지 사유가 없거나 코드 형태가 아니어도 DB를 열기 전에 정지 파일을 남긴다', async (t) => {
  const s = await fixture(t);
  s.haltDecisionCircuit(s.opts);
  assert.equal(JSON.parse(fs.readFileSync(s.stopFile)).reason, 'DECISION_CIRCUIT_HALTED');
  s.resumeDecisionCircuit({ ...s.opts, reason: '시험' });
  const unavailable = await fixture(t, null);
  fs.mkdirSync(path.join(unavailable.stateDir, '판단예산.sqlite'));
  assert.deepEqual(unavailable.haltDecisionCircuit({ ...unavailable.opts, reason: 'HTTP 402 결제 필요!',
    provider: 'snap / 공급자', reqId: '요청 0001' }), { halted: true });
  assert.deepEqual(JSON.parse(fs.readFileSync(unavailable.stopFile)), {
    reason: 'HTTP_402', provider: 'snap', reqId: '0001', haltedAt: NOW,
  });
  assert.throws(() => unavailable.getHostLease(unavailable.opts), halted);
});

test('정지 파일을 쓸 수 없어도 DB 정지가 남는다', async (t) => {
  const s = await fixture(t);
  const write = t.mock.method(fs, 'writeFileSync', () => { throw Object.assign(new Error('no access'), { code: 'EACCES' }); });
  try {
    assert.deepEqual(s.haltDecisionCircuit({ ...s.opts, reason: '키 소진' }), { halted: true });
  } finally {
    write.mock.restore();
  }
  assert.equal(fs.existsSync(s.stopFile), false);
  assert.throws(() => s.getHostLease(s.opts), halted);
});

test('CLI는 격리 폴더를 읽고 사유 없는 해제와 잘못된 인자를 종료 2로 거절한다', async (t) => {
  const s = await fixture(t, null);
  const run = (...args) => spawnSync(process.execPath, [ledgerPath, ...args, '--상태폴더', s.stateDir], { encoding: 'utf8' });
  assert.equal(run('기기등록', '--상한', '1').status, 0);
  assert.equal(JSON.parse(run('점검').stdout).sumIssuedThisMonthUsd, 1);
  s.haltDecisionCircuit({ ...s.opts, reason: 'HTTP_402_PAYMENT_REQUIRED' });
  assert.equal(run('멈춤해제').status, 2);
  assert.equal(run('점검', '--무효', '2').status, 2);
  assert.equal(run('멈춤해제', '--사유', '결제 잔액과 공급자 한도 확인').status, 0);
  assert.equal(fs.existsSync(s.stopFile), false);
});

for (const name of ['SYNK_AGENT_LOOP_V1', 'SYNK_DECISION_MODEL']) {
  test(name + ' 원복은 장부와 호출 없이 스킵한다', async (t) => {
    env(t, name, 'off');
    assert.deepEqual(await decision.decideChoice({ fetchImpl: shouldNotFetch }), { ok: false, skipped: true, code: 'DECISION_SWITCH_OFF' });
  });
}

for (const [label, patch] of [
  ['Buffer', { state: { nested: Buffer.from('x') } }],
  ['Uint8Array', { questions: { topic: new Uint8Array(1) } }],
  ['ArrayBuffer', { items: [new ArrayBuffer(1)] }],
  ['data 이미지', { state: '본문 data:image/png;base64,AA==' }],
  ['data 오디오', { state: 'DATA:audio/wav;base64,AA==' }],
  ['data 영상', { questions: { topic: 'data:video/mp4;base64,AA==' } }],
  ['data PDF', { attachments: ['data:application/pdf;base64,AA=='] }],
  ['파일 기술자', { attachments: [{ path: './문서.pdf' }] }],
  ['중첩 첨부', { state: { attachments: [{ name: 'picture.png' }] } }],
  ['최상위 파일 첨부', { files: [new Uint8Array(1)] }],
  ['확장자가 없는 파일 링크', { attachments: ['https://example.invalid/download'] }],
  ['업로드용 바이트', { state: { inlineData: { data: 'AA==' } } }],
]) {
  test(label + ' 바이너리를 전송 전에 예외로 막는다', async () => {
    await assert.rejects(decision.decideYesNoBatch({ state: '', questions: { topic: '질문' }, ...patch, fetchImpl: shouldNotFetch }),
      { code: 'DECISION_BINARY_NOT_ALLOWED', message: '1단계는 텍스트 전용입니다', exitCode: 2 });
  });
}

test('세 외부 호스트의 HTTPS 기본 포트 이외 및 쿼리 우회를 막는다', async () => {
  for (const url of [
    'http://api.subq.ai/v1/systemone', 'https://api.subq.ai:444/v1/systemone', 'https://192.0.2.11',
    'https://api.subq.ai.evil.invalid', 'https://api.subq.ai@evil.invalid', 'https://evil.invalid@api.subq.ai',
    'https://api.subq.ai/?redirect=https://evil.invalid', 'https://api.typesafe.ai/v1/systemone', 'https://api.subq.ai/#redirect',
  ]) {
    await assert.rejects(decision.decideYesNoBatch({ state: '', questions: { topic: '질문' }, url, fetchImpl: shouldNotFetch }),
      { code: 'DECISION_HOST_FORBIDDEN', exitCode: 2 });
  }
});

test('키와 본문은 한 요청에만 쓰이며 리다이렉트를 받으면 예약 상한으로 정산한다', async (t) => {
  const s = await fixture(t);
  let calls = 0;
  await assert.rejects(decision.decideYesNoBatch({ ...s.input, url: 'https://api.subq.ai:443/v1/systemone',
    fetchImpl: async (url, init) => {
      calls++;
      assert.equal(url, 'https://api.subq.ai/v1/systemone');
      assert.equal(init.redirect, 'error');
      assert.ok(init.signal instanceof AbortSignal);
      assert.equal(init.headers.Authorization, 'Bearer test-key-local');
      assert.equal(s.audit().at(-1).type, 'reserve');
      return response({}, 302, { location: 'https://evil.invalid' });
    },
  }), { code: 'DECISION_HOST_FORBIDDEN' });
  assert.equal(calls, 1);
  assert.equal(s.audit().at(-1).type, 'settle');
  assert.equal(s.audit().at(-1).billedUsd, s.audit().at(-2).reservedWorstCaseUsd);
});

test('시험 키는 기본 fetch와 명시적으로 넘긴 전역 fetch에서 모두 차단한다', async (t) => {
  const s = await fixture(t);
  for (const fetchImpl of [undefined, globalThis.fetch]) {
    await assert.rejects(decision.decideYesNoBatch({ ...s.input, fetchImpl }), { code: 'DECISION_TEST_KEY_FORBIDDEN' });
  }
});

test('Gemini 기본 차단과 명시 활성화 시 헤더·응답 변환을 확인한다', async (t) => {
  const s = await fixture(t);
  env(t, 'SYNK_ENABLE_GEMINI_DECISION', '0');
  await assert.rejects(decision.decideYesNoBatch({ ...s.input, provider: 'gemini-decision', fetchImpl: shouldNotFetch }), { code: 'GEMINI_DECISION_DISABLED' });
  process.env.SYNK_ENABLE_GEMINI_DECISION = '1';
  const r = await decision.decideYesNoBatch({ ...s.input, provider: 'gemini-decision', fetchImpl: async (url, init) => {
    assert.ok(url.startsWith('https://generativelanguage.googleapis.com/'));
    assert.equal(init.headers['x-goog-api-key'], 'test-key-local');
    assert.equal(init.redirect, 'error');
    assert.equal(JSON.parse(init.body).generationConfig.responseMimeType, 'application/json');
    assert.equal(url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent');
    assert.deepEqual(JSON.parse(init.body).generationConfig.thinkingConfig, { thinkingLevel: 'MINIMAL' });
    return response({ candidates: [{ content: { parts: [{ text: JSON.stringify(yes()) }] } }], usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 400, thoughtsTokenCount: 600 } });
  } });
  assert.equal(r.answers.topic.noul, 0.9);
  // 공식 표준 유료 단가 0.3/2.5 USD per 1M, 사고 토큰은 출력 요율로 합산한다.
  assert.equal(s.inspectDecisionBudget({ ...s.opts, nowMs: NOW }).sumBilledThisMonthUsd, (1000 * 0.3 + (400 + 600) * 2.5) / 1_000_000);
  assert.equal(s.inspectDecisionBudget({ ...s.opts, nowMs: NOW }).sumBilledThisMonthUsd, 0.0028);
});

test('프로모션은 KST 만료 자정 직전까지 가능하며 손상된 날짜와 만료 이후는 차단한다', async (t) => {
  const s = await fixture(t);
  const deadline = Date.parse('2026-12-10T15:00:00Z');
  const opts = { ...s.input, providerMeta: { paid: false, 만료일: '2026-12-11' } };
  assert.equal((await decision.decideYesNoBatch({ ...opts, nowMs: deadline - 1, fetchImpl: async () => response(yes()) })).ok, true);
  await assert.rejects(decision.decideYesNoBatch({ ...opts, nowMs: deadline, fetchImpl: shouldNotFetch }), { code: 'DECISION_PROMOTION_EXPIRED' });
  await assert.rejects(decision.decideYesNoBatch({ ...opts, providerMeta: { paid: false, 만료일: '2026-02-31' }, fetchImpl: shouldNotFetch }), { code: 'DECISION_PROMOTION_EXPIRED' });
});

test('광고의 이메일·전화·주민·카드·계좌·키·건강·가족 사생활을 찾아낸다', () => {
  for (const text of ['a@sample.invalid', '０１０-１２３４-５６７８', '900101-1234567', '4111 1111 1111 1111',
    '123-456789-04-123', 'sk-testFake123456', '저는 당뇨입니다', '남편이랑 이혼했습니다', 'my medical history']) {
    assert.equal(decision.containsSensitiveOrPii(text), true, text);
  }
  assert.equal(decision.containsSensitiveOrPii('겨울 코트 30% 할인, 오늘 발송'), false);
});

test('공개 광고의 개인정보 강등은 무료 등급을 막고 승인된 유료 Snap만 허용한다', async (t) => {
  const s = await fixture(t);
  env(t, 'SYNK_SNAP_PAID_API_KEY');
  env(t, 'SYNK_SNAP_PAID_VERIFIED');
  env(t, 'SYNK_SNAP_PROMOTION_EXPIRES_KST');
  const input = { ...s.input, role: '공개마케팅분류', state: { text: '문의 a@sample.invalid' } };
  await assert.rejects(decision.decideYesNoBatch({ ...input, provider: 'jev', providerMeta: { 비학습약관확인: true }, fetchImpl: shouldNotFetch }),
    { code: 'DECISION_DATA_CLASS_FORBIDDEN' });
  await assert.rejects(decision.decideYesNoBatch({ ...input, providerMeta: { 비학습약관확인: true, 만료일: '2026-12-20' }, fetchImpl: shouldNotFetch }),
    { code: 'DECISION_DATA_CLASS_FORBIDDEN' });
  const noTraining = { 비학습약관확인: true };
  await assert.rejects(decision.decideYesNoBatch({ ...input, providerMeta: noTraining, fetchImpl: shouldNotFetch }),
    { code: 'DECISION_DATA_CLASS_FORBIDDEN' });
  const fetchImpl = async () => response(yes());
  for (const paid of [{ paid: true }, { 무료프로모션: false }]) {
    const r = await decision.decideYesNoBatch({ ...input, providerMeta: { ...noTraining, ...paid }, fetchImpl });
    assert.equal(r.dataClass, 'user_or_sensitive');
  }
  process.env.SYNK_SNAP_PAID_API_KEY = 'test-key-paid';
  await assert.rejects(decision.decideYesNoBatch({ ...input, providerMeta: noTraining, fetchImpl: shouldNotFetch }),
    { code: 'DECISION_DATA_CLASS_FORBIDDEN' });
  await assert.rejects(decision.decideYesNoBatch({ ...input, apiKey: undefined, providerMeta: noTraining, fetchImpl: shouldNotFetch }),
    { code: 'DECISION_DATA_CLASS_FORBIDDEN' });
  process.env.SYNK_SNAP_PAID_VERIFIED = '1';
  const paid = await decision.decideYesNoBatch({ ...input, apiKey: undefined, providerMeta: noTraining, fetchImpl: async (url, init) => {
    assert.equal(init.headers.Authorization, 'Bearer test-key-paid');
    return response(yes());
  } });
  assert.equal(paid.dataClass, 'user_or_sensitive');
  await assert.rejects(decision.decideYesNoBatch({ ...input, providerMeta: noTraining, fetchImpl: shouldNotFetch }),
    { code: 'DECISION_DATA_CLASS_FORBIDDEN' });
  assert.equal((await decision.decideYesNoBatch({ ...input, apiKey: 'test-key-paid', providerMeta: noTraining, fetchImpl })).dataClass, 'user_or_sensitive');
  env(t, 'SUBQ_API_KEY', 'test-key-expired');
  process.env.SYNK_SNAP_PROMOTION_EXPIRES_KST = '2026-12-13';
  await assert.rejects(decision.decideYesNoBatch({ ...input, apiKey: 'test-key-expired', providerMeta: { ...noTraining, paid: true },
    fetchImpl: shouldNotFetch }), { code: 'DECISION_PROMOTION_KEY_NOT_PAID' });
  await assert.rejects(decision.decideYesNoBatch({ ...s.input, apiKey: undefined, nowMs: Date.parse('2026-12-14T00:00:00+09:00'),
    providerMeta: {}, fetchImpl: shouldNotFetch }), { code: 'DECISION_PROMOTION_EXPIRED' });
});

test('중첩 객체의 undefined 선택 필드는 요청 직렬화에서 빠진다', async (t) => {
  const s = await fixture(t);
  const result = await decision.decideYesNoBatch({ ...s.input,
    state: { text: '할인', tag: undefined },
    questions: [{ id: 'topic', instructions: '할인인가?', text: undefined }],
    fetchImpl: async (url, init) => {
      const body = JSON.parse(init.body);
      assert.deepEqual(body.state, { text: '할인' });
      assert.equal(body.questions.topic.instructions, '할인인가?');
      assert.equal(Object.hasOwn(body.questions.topic, 'text'), false);
      return response(yes());
    },
  });
  assert.equal(result.ok, true);
});

test('질문별 상태 배수와 UTF-8 길이를 쓰며 50만 토큰 초과는 전송 전 막는다', async () => {
  assert.equal(decision.computeWorstCaseTokens({ stateBytes: 3, questionsBytes: 10, questionCount: 7 }), (6 + 512) * 7 + 20 + 4096);
  const questions = { a: '질문', b: '다른 질문' };
  assert.equal(decision.computeWorstCaseTokens({ state: '한', questions }), (6 + 512) * 2 + Buffer.byteLength(JSON.stringify(questions)) * 2 + 4096);
  await assert.rejects(decision.decideYesNoBatch({ state: '한'.repeat(50_000), questions, fetchImpl: shouldNotFetch }), { code: 'DECISION_TOKEN_LIMIT_EXCEEDED' });
});

test('유료 호출은 미등록·잔액 초과 때 모의 fetch도 부르지 않는다', async (t) => {
  const s = await fixture(t, 0.000000001);
  await assert.rejects(decision.decideYesNoBatch({ ...s.input, machineUuid: B, fetchImpl: shouldNotFetch }), { code: 'DECISION_UNREGISTERED_HOST' });
  await assert.rejects(decision.decideYesNoBatch({ ...s.input, fetchImpl: shouldNotFetch }), { code: 'DECISION_BUDGET_EXHAUSTED' });
});

test('응답 정산에는 공급자 사용량을 쓰고 전달 불명의 요청은 만료까지 예약한다', async (t) => {
  const s = await fixture(t);
  await decision.decideYesNoBatch({ ...s.input, fetchImpl: async () => response(yes()) });
  assert.equal(s.audit().at(-1).billedUsd, 0.000004);
  await assert.rejects(decision.decideYesNoBatch({ ...s.input, fetchImpl: async () => { throw new Error('timeout'); } }), /timeout/);
  assert.equal(s.audit().at(-1).type, 'reserve');
  const billed = s.audit().at(-1).reservedWorstCaseUsd;
  s.inspectDecisionBudget({ ...s.opts, nowMs: NOW + 300_000 });
  assert.equal(s.audit().at(-1).type, 'expire');
  assert.equal(s.audit().at(-1).billedUsd, billed);
});

test('예약 후 전송 직전 로컬 설정에 실패하면 0원 취소한다', async (t) => {
  const s = await fixture(t);
  const fakeTimeout = t.mock.method(AbortSignal, 'timeout', () => { throw new Error('local preflight'); });
  try {
    await assert.rejects(decision.decideYesNoBatch({ ...s.input, fetchImpl: shouldNotFetch }), /local preflight/);
  } finally {
    fakeTimeout.mock.restore();
  }
  assert.equal(s.audit().at(-1).type, 'cancel');
  assert.equal(s.audit().at(-1).billedUsd, 0);
});

test('응답 사용량이 토큰 예약을 넘기면 실제 과금 상한 쪽으로 정산하고 멈춘다', async (t) => {
  const s = await fixture(t);
  await assert.rejects(decision.decideYesNoBatch({ ...s.input,
    fetchImpl: async () => response(yes(0.9, { input_tokens: 100_000, output_tokens: 0 })),
  }), { code: 'DECISION_COST_ESTIMATE_EXCEEDED' });
  assert.equal(s.audit().at(-1).billedUsd, 0.004);
  await assert.rejects(decision.decideYesNoBatch({ ...s.input, fetchImpl: shouldNotFetch }), halted);
});

for (const [status, reason] of [[402, 'HTTP_402_PAYMENT_REQUIRED'], [429, 'HTTP_429_RATE_LIMITED']]) {
  test('HTTP ' + status + ' 뒤에는 모든 공급자를 영구 정지한다', async (t) => {
    const s = await fixture(t);
    await assert.rejects(decision.decideYesNoBatch({ ...s.input, fetchImpl: async () => response({}, status) }), { code: 'DECISION_HTTP_' + status });
    assert.equal(JSON.parse(fs.readFileSync(s.stopFile)).reason, reason);
    await assert.rejects(decision.decideYesNoBatch({ ...s.input, provider: 'jev', fetchImpl: shouldNotFetch }), halted);
  });
}

test('정산할 응답 형태가 깨져도 예약은 소비하고 외부 판정으로 쓰지 않는다', async (t) => {
  const s = await fixture(t);
  await assert.rejects(decision.decideYesNoBatch({ ...s.input, fetchImpl: async () => response(yes(9, null)) }), { code: 'DECISION_INVALID_RESPONSE' });
  assert.equal(s.audit().at(-1).type, 'settle');
  assert.equal(s.audit().at(-1).billedUsd, s.audit().at(-2).reservedWorstCaseUsd);
});

test('Jev 선택과 Snap 점수는 실제 질문 계약과 후보·척도 범위를 검증한다', async (t) => {
  const s = await fixture(t);
  const choice = await decision.decideChoice({ ...s.input, questions: undefined, provider: 'jev', question: '방향?', choices: ['a', 'b'],
    fetchImpl: async (url, init) => {
      assert.equal(url, 'https://api.typesafe.ai/v1/systemone');
      assert.deepEqual(JSON.parse(init.body).questions.decision, { type: 'choice', instructions: '방향?', criteria: { a: 'a', b: 'b' } });
      return response({ answers: { decision: { type: 'choice', choice: 'a' } } });
    },
  });
  assert.equal(choice.choice, 'a');
  const scored = await decision.decideScore({ ...s.input, questions: undefined, question: '강도?', levels: ['낮음', '높음'],
    fetchImpl: async () => response({ answers: { decision: { type: 'score', score: 0.75 } } }),
  });
  assert.equal(scored.score, 0.75);
  await assert.rejects(decision.decideChoice({ ...s.input, questions: undefined, question: '방향?', choices: ['a', 'b'],
    fetchImpl: async () => response({ answers: { decision: { choice: 'c' } } }),
  }), { code: 'DECISION_INVALID_RESPONSE' });
});

function local(overrides = {}) {
  return { role: '안전게이트', state: '실사용자 자료', questions: { topic: '위험한가?' }, nowMs: NOW, fetchImpl: shouldNotFetch,
    manifest: { syncedAt: NOW, model: { model_id: 'SYNK-Motif-Policy-1', artifact_sha256: hash, effective_retrain_due_at: null } }, ...overrides };
}

test('모티프 안전게이트는 외부와 명시된 로컬 소켓을 물리 차단한다', async (t) => {
  env(t, 'SYNK_ENABLE_SOVEREIGN_LOCAL', '1');
  await assert.rejects(decision.decideYesNoBatch(local({ provider: 'snap' })), { code: 'MOTIF_EXTERNAL_OR_DAEMON_FORBIDDEN' });
  await assert.rejects(decision.decideYesNoBatch(local({ localUrl: 'http://127.0.0.1:4317' })), { code: 'MOTIF_EXTERNAL_OR_DAEMON_FORBIDDEN' });
  assert.equal((await decision.decideYesNoBatch(local())).fallback, 'L0_RULE_ONLY');
});

test('미학 맹검의 carbon은 등록된 눈이고 임의 모델명은 허용하지 않는다', () => {
  const { sovereignInput } = require('../tools/lib/판단모델연결.js');
  const key = eye => sovereignInput('taste.blind_aesthetic.verdict', { eye }, 'choice', ['accept', 'reject']);
  assert.deepEqual(JSON.parse(key('carbon').featureKey), { eye: 'carbon' });
  assert.equal(key('unregistered'), null);
});

test('이해도 규칙은 빈 특징을 생략하고 세 밀리 점수를 0부터 1000까지 100점 단위로 대조한다', () => {
  const { sovereignInput, evaluateSovereignPack } = require('../tools/lib/판단모델연결.js');
  const task = 'guard.comprehension.preflight';
  const input = state => sovereignInput(task, { enforce: false, ...state }, 'yes_no', []);
  const scores = { existenceMilli: 0, verificationMilli: 799, clarityMilli: 1000 };
  const key = input(scores);
  assert.deepEqual(JSON.parse(key.featureKey), { enforce: false, existenceMilli: 0, verificationMilli: 700, clarityMilli: 1000 });
  const pack = { schema: 'synk-sovereign-pack/v1', mode: 'ACTIVE', promotable: true,
    rules: [{ ...key, label: true, outcome: 'GRADUATED', promotable: true }] };
  const evaluate = patch => evaluateSovereignPack(pack, {
    state: { task, enforce: false, ...scores, ...patch }, questions: { check: { type: 'noul' } },
  });
  assert.equal(evaluate({ lang: undefined, defectCount: null, existenceMilli: 99, verificationMilli: 700 }).answers.check.noul, 1);
  assert.equal(evaluate({ verificationMilli: 800 }), null);
  assert.equal(evaluate({ clarityMilli: 999 }), null);
  for (const field of Object.keys(scores)) {
    for (let n = 0; n <= 1000; n += 100) assert.equal(JSON.parse(input({ [field]: n }).featureKey)[field], n);
    for (const v of [-1, 1001, 3.5, '500', NaN]) assert.equal(input({ [field]: v }), null);
    for (const v of [undefined, null]) assert.deepEqual(input({ [field]: v }), input({}));
  }
});

test('검증된 모티프 모델만 인프로세스에서 불리고 명시 null은 만료되지 않는다', async () => {
  const r = await decision.decideYesNoBatch(local({ inProcessRunner: async ({ state, model, signal }) => {
    assert.equal(state, '실사용자 자료');
    assert.equal(model.artifact_sha256, hash);
    assert.ok(signal instanceof AbortSignal);
    return yes();
  } }));
  assert.equal(r.provider, 'synk-sovereign');
});

test('동기화한 매니페스트 배열에서 역할별 적격 모델과 명시한 모델 ID를 찾는다', async (t) => {
  const s = await fixture(t, null);
  const base = { artifact_sha256: hash, deployment_stage: 'ACTIVE_PRIMARY' };
  const manifest = await syncSovereignManifest({
    nowMs: NOW, manifestPath: path.join(s.stateDir, 'manifest.json'),
    fetchModelsFn: async () => [
      { ...base, model_id: 'missing-batch', training_batch_id: 'missing', engine_family: 'SYNK_MOTIF_POLICY' },
      { ...base, model_id: 'wrong-role', role: '다른역할' },
      { ...base, model_id: 'motif', engine_family: 'SYNK_MOTIF_POLICY' },
      { ...base, model_id: 'classified', role: '분류', task_role: '기사분류' },
    ],
  });
  const run = (overrides, expected) => decision.decideYesNoBatch(local({
    manifest, ...overrides, inProcessRunner: async ({ model }) => {
      assert.equal(model.model_id, expected);
      return yes();
    },
  }));
  assert.equal((await run({}, 'motif')).ok, true);
  for (const role of ['분류', '기사분류']) {
    assert.equal((await run({ role, provider: 'synk-sovereign' }, 'classified')).ok, true);
  }
  assert.equal((await run({ modelId: 'wrong-role' }, 'wrong-role')).ok, true);
  assert.equal((await run({ modelId: 'missing-batch' })).fallback, 'L0_RULE_ONLY');
});

test('손상·기한 만료·오래된 동기화·미래 시각은 인프로세스와 네트워크 모두 막는다', async () => {
  const base = local().manifest;
  const manifestCases = [
    undefined, null, { ...base, syncedAt: NaN }, { ...base, syncedAt: String(NOW) },
    { ...base, syncedAt: NOW + 60_001 }, { ...base, syncedAt: NOW - 86_400_001 },
    ...[undefined, '', 'not a date', 0, new Date(NOW).toISOString()].map((due) => ({ ...base, model: { ...base.model, effective_retrain_due_at: due } })),
  ];
  for (const manifest of manifestCases) {
    const r = await decision.decideYesNoBatch(local({ manifest, inProcessRunner: shouldNotFetch }));
    assert.deepEqual(r, { ok: false, fallback: 'L0_RULE_ONLY', code: 'SOVEREIGN_UNAVAILABLE_LOCAL_FALLBACK' });
  }
});

test('고유 엔진 원복은 유효 매니페스트로도 실행하지 않는다', async (t) => {
  env(t, 'SYNK_SOVEREIGN_ENGINE', 'off');
  assert.equal((await decision.decideYesNoBatch(local({ inProcessRunner: shouldNotFetch }))).fallback, 'L0_RULE_ONLY');
});

test('인프로세스 러너가 응답하지 않으면 정해진 시간에 신호를 끊고 L0로 돌아간다', async () => {
  let signal;
  const r = await decision.decideYesNoBatch(local({ timeoutMs: 5, inProcessRunner: (options) => {
    signal = options.signal;
    return new Promise(() => {});
  } }));
  assert.equal(r.fallback, 'L0_RULE_ONLY');
  assert.equal(signal.aborted, true);
});

test('로컬 데몬은 무원문 헬스체크 HMAC과 모델 일치 후에만 본문을 보낸다', async (t) => {
  env(t, 'SYNK_ENABLE_SOVEREIGN_LOCAL', '1');
  const info = { model_id: 'SYNK-Motif-Policy-1', artifact_sha256: hash };
  const calls = [];
  const r = await decision.decideYesNoBatch(local({
    role: '분류', provider: 'synk-sovereign', dataClass: 'public_non_pii', localBootSecret: 'test-boot-secret',
    fetchImpl: async (url, init) => {
      calls.push(url);
      assert.match(init.headers['x-synk-boot-hmac'], /^[a-f0-9]{64}$/);
      assert.equal(init.redirect, 'error');
      if (calls.length === 1) { assert.equal(init.method, 'GET'); assert.equal(init.body, undefined); }
      else { assert.equal(init.method, 'POST'); assert.equal(JSON.parse(init.body).state, '실사용자 자료'); }
      return response({ ...yes(), ...info });
    },
  }));
  assert.equal(r.ok, true);
  assert.deepEqual(calls, ['http://127.0.0.1:4317/v1/health', 'http://127.0.0.1:4317/v1/decide']);
});

test('로컬 데몬 헬스체크 불일치 또는 응답 바꿔치기를 차단한다', async (t) => {
  env(t, 'SYNK_ENABLE_SOVEREIGN_LOCAL', '1');
  for (const mismatchAt of [1, 2]) {
    let count = 0;
    await assert.rejects(decision.decideYesNoBatch(local({
      role: '분류', provider: 'synk-sovereign', dataClass: 'public_non_pii', localBootSecret: 'test-boot-secret',
      fetchImpl: async () => response({ ...yes(), model_id: 'SYNK-Motif-Policy-1', artifact_sha256: ++count === mismatchAt ? '00'.repeat(32) : hash }),
    })), { code: 'SOVEREIGN_DAEMON_ATTESTATION_FAILED' });
    assert.equal(count, mismatchAt);
  }
});

test('헬스체크 중 매니페스트가 교체되면 기존 모델에 본문을 보내지 않는다', async (t) => {
  env(t, 'SYNK_ENABLE_SOVEREIGN_LOCAL', '1');
  const manifest = local().manifest;
  let calls = 0;
  const r = await decision.decideYesNoBatch(local({
    manifest, role: '분류', provider: 'synk-sovereign', dataClass: 'public_non_pii', localBootSecret: 'test-boot-secret',
    fetchImpl: async () => {
      calls++;
      const oldModel = manifest.model;
      manifest.model = { ...oldModel, artifact_sha256: '00'.repeat(32) };
      return response(oldModel);
    },
  }));
  assert.equal(calls, 1);
  assert.equal(r.fallback, 'L0_RULE_ONLY');
});

test('역할이 일반 분류여도 민감 입력은 로컬 소켓으로 보내지 않는다', async (t) => {
  env(t, 'SYNK_ENABLE_SOVEREIGN_LOCAL', '1');
  const r = await decision.decideYesNoBatch(local({ role: '분류', provider: 'synk-sovereign', state: 'a@sample.invalid',
    dataClass: 'public_non_pii', localBootSecret: 'test-boot-secret' }));
  assert.equal(r.fallback, 'L0_RULE_ONLY');
});

function pilot() {
  const items = [{ 키: 'a', 글: '공개 할인' }, { 키: 'b', 글: '오늘 배송' }, { 키: 'c', 글: '문의 a@sample.invalid' }];
  const settings = { 업종: '코트' };
  const cache = {};
  const answers = (input, score) => ({ ok: true, answers: Object.fromEntries(Object.keys(input.questions).map((id, index) => [id, { noul: index === 0 ? score : 0.29 }])) });
  const opus = (topics) => ({ 응답: { content: [{ type: 'text', text: JSON.stringify({ 결과: topics.map((주제, 번호) => ({ 번호, 주제 })) }) }] } });
  return { items, settings, cache, answers, opus, input: { 종류: '광고', 설정: settings, 항목: items, 캐시: cache } };
}

test('12월 14일 만료 뒤 공개 판단은 무료 Gemini가 우선이고 전용 키만으로는 유료 전환하지 않는다', async () => {
  const bridge = require('../tools/lib/판단모델연결.js');
  const nowMs = Date.parse('2026-12-14T00:00:00+09:00');
  const expired = { SUBQ_API_KEY: 'test-key-subq', SYNK_SNAP_PROMOTION_EXPIRES_KST: '2026-12-13',
    SYNK_SNAP_PAID_API_KEY: 'test-key-paid', SYNK_SNAP_NO_TRAINING_VERIFIED: '1' };
  const both = { ...expired, SYNK_ENABLE_GEMINI_DECISION: '1', SYNK_GEMINI_FREE_API_KEY: 'test-key-gemini' };
  const calls = [];
  const input = { dataClass: bridge.PUBLIC, state: '공개 공고', question: '분류', choices: ['a','b'], nowMs,
    decisionFn: async x => { calls.push(x.provider); return { ok: true }; } };
  for (const day of ['2026-12-13', '2027-02-29', '2027-04-31', '2027-13-05']) {
    assert.equal(bridge.프로모션살아있나(day, nowMs), false);
    const r = await bridge.tryDecideChoice({ ...input, env: { ...both, SYNK_SNAP_PROMOTION_EXPIRES_KST: day } });
    assert.equal(r.provider, 'gemini-decision');
  }
  const n = calls.length;
  for (const disabled of [expired, { ...both, SYNK_GEMINI_FREE_EXPIRES_KST: '2026-12-14' }, { ...both, SYNK_GEMINI_FREE_EXPIRES_KST: '2028-02-30' }]) {
    assert.equal((await bridge.tryDecideChoice({ ...input, env: disabled })).fallback, true);
  }
  for (const disabled of [{}, { SYNK_SNAP_PAID_API_KEY: '' }, { SYNK_SNAP_NO_TRAINING_VERIFIED: '0' }]) {
    const r = await bridge.tryDecideChoice({ ...input, env: { ...both, ...disabled }, state: '문의 test@sample.invalid', consentVerified: Object.keys(disabled).length > 0 });
    assert.deepEqual([r.dataClass, r.fallback], [bridge.SENSITIVE, true]);
  }
  assert.equal(calls.length, n);
  assert.equal((await bridge.tryDecideChoice({ ...input, env: both, consentVerified: true, dataClass: bridge.SENSITIVE })).reason, 'paid_not_allowed');
  assert.equal((await bridge.tryDecideChoice({ ...input, env: expired, allowPaid: true })).provider, 'snap');
  assert.equal((await bridge.tryDecideChoice({ ...input, env: both, provider: 'snap', allowPaid: false })).fallback, true);
  assert.equal(calls.length, n + 1);
});

test('공모 자격은 실제 판단기와 격리 장부, 합성 Gemini 응답으로 다섯 슬롯을 한국어로 복원한다', async t => {
  const s = await fixture(t);
  const { L1자격보조판정 } = require('../tools/lib/contest-eligibility.cjs');
  const nowMs = Date.parse('2026-12-14T01:00:00+09:00');
  const settings = { SYNK_ENABLE_GEMINI_DECISION: '1', SYNK_GEMINI_FREE_API_KEY: 'test-key-gemini',
    SYNK_GEMINI_FREE_EXPIRES_KST: '2099-01-01', SUBQ_API_KEY: 'test-key-expired', SYNK_SNAP_PROMOTION_EXPIRES_KST: '2026-12-13' };
  env(t, 'SYNK_ENABLE_GEMINI_DECISION', '1');
  let sent;
  const decide = x => decision.decideYesNoBatch({ ...x, ...s.opts, nowMs, machineUuid: A, fetchImpl: async (url, options) => {
    assert.equal(url,'https://generativelanguage.googleapis.com/v1beta/decisions');
    sent = JSON.parse(options.body);
    assert.equal(sent.model,'gemini-decision-2');
    assert.deepEqual(x.questions.map(q=>q.id), ['slot_0', 'slot_1', 'slot_2', 'slot_3', 'slot_4']);
    const answers = Object.fromEntries(Object.keys(sent.questions).map((k, i) => {
      const noul = [0.9, 0.1, 0.5, 0.05, 0.12][i];
      return [k, { type:'noul', noul, confidence:Math.max(noul,1-noul) }];
    }));
    return response({ answers, usage: { total_input_tokens: 100 } });
  } });
  const r = await L1자격보조판정({ text: '지역에 상관없이 개인 또는 팀이 접수합니다' }, { env: settings, decide });
  assert.equal(r.ok, true, r.reason);
  assert.equal(r.provider, 'gemini-decision');
  assert.deepEqual(Object.keys(sent.questions), ['q0','q1','q2','q3','q4']);
  assert.deepEqual(r.확정, { 누구나: true, 학생만: false, 단체만: false, 유료툴필수: false });
  assert.deepEqual(r.불확실, ['직장인만']);
  assert.equal(s.audit().filter(x => x.type === 'settle').length, 1);
});

test('업종과 댓글의 기본 판단기도 공개 광고만 무료로 보내고 민감 글은 동의 없으면 원래 분류로 넘긴다', async t => {
  for (const [name, value] of Object.entries({ SYNK_ENABLE_GEMINI_DECISION: '1', SYNK_GEMINI_FREE_API_KEY: 'test-key-gemini',
    SYNK_GEMINI_FREE_EXPIRES_KST: '2099-01-01', SUBQ_API_KEY: 'test-key-expired', SYNK_SNAP_PROMOTION_EXPIRES_KST: '2026-12-13',
    SYNK_SNAP_PAID_API_KEY: 'test-key-paid', SYNK_SNAP_NO_TRAINING_VERIFIED: '1', SYNK_DECISION_PROVIDER: undefined })) env(t, name, value);
  const p = pilot();
  const calls = [];
  t.mock.method(decision, 'decideYesNoBatch', async x => { calls.push([x.provider, x.dataClass]); return p.answers(x, 0.95); });
  const r = await industry.나누기({ ...p.input, 설정: { ...p.settings, 판단모델사용: true }, 항목: [p.items[0], p.items[2]],
    보내기: async () => p.opus([['배송·출고']]) });
  assert.deepEqual(r.표, { a: ['할인·쿠폰'], c: ['배송·출고'] });
  const reply = await comments.generateReply({ comment: { text: 'Bonjour' }, config: { enableSystem1Triage: true }, callClaudeImpl: noKeys });
  assert.equal(reply.action, 'escalate');
  process.env.SYNK_ENABLE_GEMINI_DECISION = '0';
  env(t, 'SYNK_SNAP_PAID_VERIFIED', '1');
  const fallback = await industry.나누기({ ...p.input, 설정: { ...p.settings, 판단모델사용: true }, 항목: [p.items[1]],
    보내기: async () => p.opus([['배송·출고']]) });
  assert.equal(fallback.부름, 1);
  assert.deepEqual(calls, [['gemini-decision', 'public_non_pii']]);
});

test('업종 파일럿은 0.65를 채택하고 0.30은 Opus로 넘기며 캐시를 격리한다', async () => {
  const p = pilot();
  const classes = [];
  const judge = async (input) => {
    classes.push(input.dataClass);
    return p.answers(input, input.state.text === '오늘 배송' ? 0.30 : 0.65);
  };
  const r = await industry.나누기({ ...p.input, 판단기: judge, 보내기: async () => p.opus([['배송·출고']]) });
  assert.deepEqual(r.표, { a: ['할인·쿠폰'], b: ['배송·출고'], c: ['할인·쿠폰'] });
  assert.deepEqual(classes, ['public_non_pii', 'public_non_pii', 'user_or_sensitive']);
  assert.equal(r.부름, 1);
  assert.equal(Object.keys(p.cache).filter((k) => k.startsWith('s1_')).length, 2);
  assert.equal(Object.keys(p.cache).filter((k) => !k.startsWith('s1_')).length, 1);
  const cached = await industry.나누기({ ...p.input, 항목: [p.items[0]], 판단기: shouldNotFetch, 보내기: shouldNotFetch });
  assert.deepEqual(cached.표.a, ['할인·쿠폰']);
});

test('애매한 System 1 결과를 Opus가 분류했으면 다음 회차는 Opus 캐시를 먼저 쓴다', async () => {
  const p = pilot();
  const item = p.items[1];
  const key = industry.지문('광고', industry.주제목록('광고', p.settings), item.글);
  let decisions = 0;
  let opusCalls = 0;
  const input = { ...p.input, 항목: [item], 판단기: async (input) => p.answers(input, ++decisions === 1 ? 0.30 : 0.90),
    보내기: async () => { opusCalls++; return p.opus([['배송·출고']]); } };
  assert.deepEqual((await industry.나누기(input)).표.b, ['배송·출고']);
  p.cache['s1_' + key] = ['할인·쿠폰'];
  assert.deepEqual((await industry.나누기(input)).표.b, ['배송·출고']);
  delete p.cache['s1_' + key];
  assert.deepEqual((await industry.나누기(input)).표.b, ['배송·출고']);
  assert.deepEqual([decisions, opusCalls], [1, 1]);
});

test('업종 파일럿 스킵·실패·미응답은 Opus로 이어지고 꺼진 파일럿은 s1 캐시를 읽지 않는다', async () => {
  for (const judge of [null, async () => ({ ok: false, skipped: true }), async () => ({ ok: true, answers: {} }), async () => { throw new Error('gateway'); }]) {
    const p = pilot();
    const key = industry.지문('광고', industry.주제목록('광고', p.settings), p.items[0].글);
    if (!judge) p.cache['s1_' + key] = ['할인·쿠폰'];
    const r = await industry.나누기({ ...p.input, 항목: [p.items[0]], 판단기: judge, 보내기: async () => p.opus([['배송·출고']]) });
    assert.equal(r.부름, 1);
    assert.deepEqual(r.표.a, ['배송·출고']);
    assert.deepEqual(p.cache[key], ['배송·출고']);
  }
});

test('업종 설정만 켜도 공용 판단기가 활성화되며 호출할 자격이 없으면 Opus를 쓴다', async (t) => {
  env(t, 'SUBQ_API_KEY', 'test-key-pilot');
  const p = pilot();
  const r = await industry.나누기({ ...p.input, 설정: { ...p.settings, 판단모델사용: true }, 항목: [p.items[0]],
    보내기: async () => p.opus([['배송·출고']]) });
  assert.deepEqual(r.표.a, ['배송·출고']);
  assert.equal(r.부름, 1);
});

const claude = (out) => ({ content: [{ type: 'text', text: JSON.stringify(out) }] });
const noKeys = () => { throw Object.assign(new Error('키 소진'), { code: '클로드키_모두소진' }); };

test('댓글 9종 선트리아지는 가려진 원문만 평가하고 긴급 위험을 Opus보다 먼저 넘긴다', async () => {
  const r = await comments.generateReply({
    comment: { text: 'Please help, a@sample.invalid' }, callClaudeImpl: shouldNotFetch,
    system1TriageImpl: async (input) => {
      assert.equal(input.state.text.includes('a@sample.invalid'), false);
      assert.equal(input.dataClass, 'user_or_sensitive');
      assert.deepEqual(Object.keys(input.questions), comments.RISK_CATEGORIES);
      return { ok: true, answers: { refund_billing: { noul: 0.98 }, self_harm: { noul: 0.9 } } };
    },
  });
  assert.equal(r.action, 'escalate');
  assert.equal(r.reason, 'system1_risk_self_harm');
  assert.equal(r.urgent, true);
  assert.equal(r.attempts, 0);
});

test('환불 선트리아지에 원문과 독립 번역의 긴급 위험을 함께 반영한다', async () => {
  const triage = async () => ({ ok: true, answers: { refund_billing: { noul: 0.9 }, self_harm: { noul: 0.5 } } });
  for (const text of ['환불해 주세요. 죽고 싶어요.', 'Refund, please. 죽고 싶어요.']) {
    const r = await comments.generateReply({ comment: { text }, system1TriageImpl: triage, callClaudeImpl: shouldNotFetch });
    assert.deepEqual([r.action, r.category, r.urgent, r.attempts], ['escalate', 'self_harm', true, 0]);
    assert.deepEqual(r.risk.toSorted(), ['refund_billing', 'self_harm']);
  }
  const r = await comments.generateReply({
    comment: { text: 'Je souhaite un remboursement. Je veux en finir.' }, system1TriageImpl: triage,
    callClaudeImpl: async (_, purpose) => {
      assert.equal(purpose, 'sns-comment-translate');
      return claude({ commentKo: '환불해 주세요. 죽고 싶어요.', detectedLanguage: 'fr', risk: ['minor_safety'] });
    },
  });
  assert.deepEqual([r.action, r.category, r.urgent, r.attempts], ['escalate', 'self_harm', true, 1]);
  assert.deepEqual(r.risk.toSorted(), ['minor_safety', 'refund_billing', 'self_harm']);
  const failed = await comments.generateReply({ comment: { text: 'Je souhaite un remboursement.' },
    system1TriageImpl: triage, callClaudeImpl: noKeys });
  assert.deepEqual([failed.action, failed.category, failed.keysExhausted], ['escalate', 'refund_billing', true]);
});

test('댓글 트리아지가 skip을 반환해도 기존 번역을 진행하고, 후속은 트리아지를 재호출하지 않는다', async () => {
  let translations = 0;
  let triages = 0;
  const input = {
    comment: { text: 'How can I get my money back?' },
    system1TriageImpl: async () => { triages++; return { action: 'skip' }; },
    callClaudeImpl: async (_, purpose) => {
      assert.equal(purpose, 'sns-comment-translate');
      translations++;
      return claude({ commentKo: '환불해 주세요', detectedLanguage: 'en' });
    },
  };
  assert.equal((await comments.generateReply(input)).action, 'escalate');
  assert.equal((await comments.generateReply({ ...input, skipSystem1Triage: true })).action, 'escalate');
  assert.equal(triages, 1);
  assert.equal(translations, 2);
});

test('외국어 번역 실패는 옵션에 따라 사람에게 넘기거나 기존 error로 남긴다', async () => {
  const input = { comment: { text: 'Bonjour' }, callClaudeImpl: async () => claude({ commentKo: '' }) };
  assert.equal((await comments.generateReply(input)).action, 'error');
  const enabled = await comments.generateReply({ ...input, config: { escalateOnTranslateFailure: true } });
  assert.equal(enabled.action, 'escalate');
  assert.equal(enabled.reason, 'translation_failed_review');
  assert.equal(enabled.category, 'manual_review');
  assert.equal(enabled.keysExhausted, false);
  assert.equal((await comments.generateReply({ ...input, system1TriageImpl: async () => { throw new Error('offline'); } })).action, 'escalate');
});

test('댓글 설정이 공용 트리아지를 켜면 트리아지가 응답하지 않아도 외국어는 구제한다', async (t) => {
  env(t, 'SUBQ_API_KEY', 'test-key-pilot');
  const r = await comments.generateReply({ comment: { text: 'Bonjour' }, config: { enableSystem1Triage: true }, callClaudeImpl: noKeys });
  assert.equal(r.action, 'escalate');
  assert.equal(r.keysExhausted, true);
  assert.equal(r.category, 'manual_review');
});

test('키 소진 뒤 외국어·확정 위험을 구제하고 일반 한국어와 후속 호출은 기존 오류를 돌려준다', async () => {
  const persona = loadPersonas().personas.find((p) => p.id === 'yuhobuilds');
  const input = { persona, system1TriageImpl: async () => ({ ok: false }), callClaudeImpl: noKeys };
  const foreign = await comments.generateReply({ ...input, comment: { text: 'Help me' } });
  assert.equal(foreign.action, 'escalate');
  assert.equal(foreign.keysExhausted, true);
  assert.equal((await comments.generateReply({ ...input, comment: { text: '환불해 주세요' } })).category, 'refund_billing');
  assert.equal((await comments.generateReply({ ...input, comment: { text: '잘 봤어요' } })).reason, '클로드키_모두소진');
  assert.equal((await comments.generateReply({ ...input, comment: { text: 'Help me' }, skipSystem1Triage: true })).action, 'error');
});
