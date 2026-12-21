// EXPERIENCE 선행 관문 엔진 시험: 환불 경계, 40% 인건비 중단 상한, 출시 전 보안 잠금(t2_locked),
// 개인정보 0건 1회용 티켓 · 재방문 3분류 집계.
// 실행: node --test tests/exp-prelaunch-engine.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';
import { 큰견줌 } from './lib/큰견줌.cjs';
import http from 'node:http';
import path from 'node:path';
import { mkdtempSync, rmSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import os from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { createHash, createHmac } from 'node:crypto';
import { createBookingServer, resolveTicketDataFile, DEFAULT_TICKET_DATA_FILE } from '../experiences/exp-booking/server.mjs';
import {
  calculateRefund, evaluateLaborCap, getPrelaunchGateStatus, assertPaymentAdapterAllowed, PAYMENT_MODE,
  openTicketStore, PII_FORBIDDEN_KEYS, CODE_ALPHABET, makeTicketCode,
} from '../experiences/exp-booking/src/prelaunch-engine.mjs';
import { QuoteError } from '../experiences/exp-booking/src/quote-engine.mjs';

// ───────────── 도우미 ─────────────

const isErr = (status, code) => (e) => e instanceof QuoteError && e.status === status && e.code === code;

async function rejectsWith(promise, status, code) {
  await assert.rejects(promise, isErr(status, code));
}

function withTempDir(fn) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'exp-prelaunch-'));
  return Promise.resolve().then(() => fn(dir)).finally(() => rmSync(dir, { recursive: true, force: true }));
}

async function withServer(fn, options = { dataFile: null }) {
  const server = createBookingServer(options);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    await fn({ server, port });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

function send(port, method, urlPath, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? null : Buffer.from(JSON.stringify(body));
    const req = http.request({
      host: '127.0.0.1', port, method, path: urlPath,
      headers: { ...(data ? { 'Content-Type': 'application/json', 'Content-Length': data.length } : {}), ...headers },
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null; try { json = JSON.parse(text); } catch { /* 본문이 JSON이 아님 */ }
        resolve({ status: res.statusCode, json, text, headers: res.headers });
      });
    });
    req.on('error', reject);
    req.end(data);
  });
}

/** 운영자 키를 붙인 요청(티켓 API 4종 전용) */
const opSend = (server, port, method, urlPath, body) => send(port, method, urlPath, body, { 'X-Operator-Token': server.operatorToken });

// ───────────── A. 환불 ─────────────

test('환불 경계: 48.0h 100% · 47.99h 50% · 24.0h 50% · 23.99h 0% · 0h 0%', () => {
  const base = { product: 'orbit04', paidAmount: 35_000 };
  const cases = [
    [48, 100, 35_000, 'before_48h_100'],
    [1000, 100, 35_000, 'before_48h_100'],
    [47.99, 50, 17_500, 'between_24h_48h_50'],
    [24, 50, 17_500, 'between_24h_48h_50'],
    [23.99, 0, 0, 'under_24h_0'],
    [0, 0, 0, 'under_24h_0'],
  ];
  for (const [h, rate, amount, band] of cases) {
    const r = calculateRefund({ ...base, hoursBeforeStart: h });
    assert.equal(r.refundRate, rate, `${h}h`);
    assert.equal(r.refundAmount, amount, `${h}h`);
    assert.equal(r.retainedAmount, 35_000 - amount, `${h}h`);
    assert.equal(r.band, band, `${h}h`);
    assert.equal(r.reason, 'customer_cancel');
    assert.equal(r.isIncidentRefund, false);
    assert.equal(r.hoursBeforeStart, h);
    assert.equal(typeof r.ruleSummary, 'string');
  }
  // 50%는 원 단위 반올림
  assert.equal(calculateRefund({ product: 'team_talk', paidAmount: 3, hoursBeforeStart: 30 }).refundAmount, 2);
  assert.equal(calculateRefund({ product: 'team_talk', paidAmount: 1_000_001, hoursBeforeStart: 30 }).refundAmount, 500_001);
});

test('환불: 주최 측 사유 5종은 시각과 상관없이 100%, 안전 중단과 인건비 40% 초과 중단만 사고 환불로 표시', () => {
  for (const reason of ['host_safety_stop', 'host_labor_cap_stop', 'host_equipment_fault', 'host_min_unmet', 'host_venue_cancel']) {
    for (const extra of [{}, { hoursBeforeStart: 0 }, { hoursBeforeStart: 10 }]) {
      const r = calculateRefund({ product: 'team_talk', paidAmount: 1_920_000, reason, ...extra });
      assert.equal(r.refundRate, 100, reason);
      assert.equal(r.refundAmount, 1_920_000);
      assert.equal(r.retainedAmount, 0);
      assert.equal(r.band, 'host_fault_100');
      assert.equal(r.isIncidentRefund, reason === 'host_safety_stop' || reason === 'host_labor_cap_stop');
      assert.equal(r.hoursBeforeStart, extra.hoursBeforeStart ?? null);
    }
  }
});

test('환불: 잘못된 입력은 400', () => {
  const ok = { product: 'orbit04', paidAmount: 35_000, hoursBeforeStart: 50 };
  const bad = [
    [{ ...ok, extra: 1 }, 'unknown_field'],
    [{ ...ok, email: 'a@b.c' }, 'unknown_field'],
    [{ ...ok, product: 'vr' }, 'invalid_product'],
    [{ paidAmount: 35_000, hoursBeforeStart: 50 }, 'invalid_product'],
    [{ ...ok, paidAmount: 0 }, 'invalid_paidAmount'],
    [{ ...ok, paidAmount: -1 }, 'invalid_paidAmount'],
    [{ ...ok, paidAmount: 1.5 }, 'invalid_paidAmount'],
    [{ ...ok, paidAmount: '35000' }, 'invalid_paidAmount'],
    [{ ...ok, paidAmount: 100_000_001 }, 'invalid_paidAmount'],
    [{ ...ok, hoursBeforeStart: -0.01 }, 'invalid_hoursBeforeStart'],
    [{ ...ok, hoursBeforeStart: Infinity }, 'invalid_hoursBeforeStart'],
    [{ ...ok, hoursBeforeStart: NaN }, 'invalid_hoursBeforeStart'],
    [{ ...ok, hoursBeforeStart: '48' }, 'invalid_hoursBeforeStart'],
    [{ product: 'orbit04', paidAmount: 35_000 }, 'invalid_hoursBeforeStart'],
    [{ ...ok, reason: 'whatever' }, 'invalid_reason'],
    [{ ...ok, reason: 'host_safety_stop', hoursBeforeStart: -1 }, 'invalid_hoursBeforeStart'],
  ];
  for (const [input, code] of bad) assert.throws(() => calculateRefund(input), isErr(400, code), JSON.stringify(input));
  assert.throws(() => calculateRefund(null), isErr(400, 'invalid_body'));
  assert.throws(() => calculateRefund([]), isErr(400, 'invalid_body'));
  assert.equal(calculateRefund({ ...ok, paidAmount: 100_000_000 }).refundAmount, 100_000_000);
});

// ───────────── B. 40% 상한 ─────────────

test('40% 상한: 정확히 40.0%는 통과, 40.001%는 중단', () => {
  const at = evaluateLaborCap({ confirmedNetRevenue: 100_000, laborCost: 40_000 });
  assert.equal(at.exceeded, false);
  assert.equal(at.stopRequired, false);
  assert.equal(at.action, 'proceed');
  assert.equal(at.laborRatioPct, 40);
  assert.equal(at.capPct, 40);
  const over = evaluateLaborCap({ confirmedNetRevenue: 100_000, laborCost: 40_001 });
  assert.equal(over.exceeded, true);
  assert.equal(over.stopRequired, true);
  assert.equal(over.action, 'stop_immediately');
  assert.equal(over.laborRatioPct, 40, '표시는 소수 한 자리로 반올림되지만 판정은 정수 비교');
  // 부동소수로는 0.4가 경계에서 흔들릴 수 있는 값: 3 × 0.4 = 1.2000000000000002
  assert.equal(evaluateLaborCap({ confirmedNetRevenue: 3, laborCost: 1 }).exceeded, false);
  assert.equal(evaluateLaborCap({ confirmedNetRevenue: 5, laborCost: 2 }).exceeded, false);
  assert.equal(evaluateLaborCap({ confirmedNetRevenue: 2_565_000, laborCost: 1_026_000 }).exceeded, false);
  assert.equal(evaluateLaborCap({ confirmedNetRevenue: 2_565_000, laborCost: 1_026_001 }).exceeded, true);
  assert.equal(evaluateLaborCap({ confirmedNetRevenue: 1, laborCost: 0 }).laborRatioPct, 0);
  // 아주 큰 금액에서도 정확
  assert.equal(evaluateLaborCap({ confirmedNetRevenue: 9_000_000_000_000_000, laborCost: 3_600_000_000_000_000 }).exceeded, false);
  assert.equal(evaluateLaborCap({ confirmedNetRevenue: 9_000_000_000_000_000, laborCost: 3_600_000_000_000_001 }).exceeded, true);
});

test('40% 상한: 사고 환불액은 분모에서 빼지 않고 incidentLoss로 분리', () => {
  // 순매출 1,000,000 · 인건비 380,000(38%) · 안전 중단 환불 100,000.
  // 분모에서 뺐다면 380,000 / 900,000 = 42.2%로 잘못 중단됐을 것이다.
  const r = evaluateLaborCap({ confirmedNetRevenue: 1_000_000, laborCost: 380_000, incidentRefundAmount: 100_000, stage: 'in_progress' });
  assert.equal(r.confirmedNetRevenue, 1_000_000);
  assert.equal(r.incidentLoss, 100_000);
  assert.equal(r.laborRatioPct, 38);
  assert.equal(r.exceeded, false);
  assert.equal(r.action, 'proceed');
  assert.match(r.note, /분모/);
  assert.equal(evaluateLaborCap({ confirmedNetRevenue: 1_000_000, laborCost: 0 }).incidentLoss, 0);
});

test('40% 상한: 단계별 행동(진행 전 · 도중 즉시 멈춤, 종료 뒤 다음 진행 막기)', () => {
  const over = { confirmedNetRevenue: 1_000_000, laborCost: 500_000 };
  assert.equal(evaluateLaborCap(over).action, 'stop_immediately');
  assert.equal(evaluateLaborCap({ ...over, stage: 'pre_event' }).action, 'stop_immediately');
  assert.equal(evaluateLaborCap({ ...over, stage: 'in_progress' }).action, 'stop_immediately');
  assert.equal(evaluateLaborCap({ ...over, stage: 'post_event' }).action, 'block_next_run');
  assert.equal(evaluateLaborCap({ ...over, laborCost: 100, stage: 'post_event' }).action, 'proceed');
  const bad = [
    [{ ...over, confirmedNetRevenue: 0 }, 'invalid_confirmedNetRevenue'],
    [{ ...over, confirmedNetRevenue: 10.5 }, 'invalid_confirmedNetRevenue'],
    [{ ...over, laborCost: -1 }, 'invalid_laborCost'],
    [{ ...over, incidentRefundAmount: -5 }, 'invalid_incidentRefundAmount'],
    [{ ...over, stage: 'later' }, 'invalid_stage'],
    [{ ...over, vat: 1 }, 'unknown_field'],
  ];
  for (const [input, code] of bad) assert.throws(() => evaluateLaborCap(input), isErr(400, code), JSON.stringify(input));
});

// ───────────── C. 출시 전 보안 잠금 ─────────────

test('잠금: 상태표 5종, 결제 모드 prelaunch_stub, 실결제 어댑터는 403 t2_locked', () => {
  const s = getPrelaunchGateStatus();
  assert.equal(s.paymentMode, 'prelaunch_stub');
  assert.equal(PAYMENT_MODE, 'prelaunch_stub');
  assert.equal(s.salesOpen, false);
  assert.deepEqual(s.gates.map((g) => g.id), ['t2_security_lock', 'live_pg_payment', 'revisit_ticket_engine', 'refund_and_40pct_cap', 'lan_8player_rehearsal']);
  assert.deepEqual(s.gates.map((g) => g.status), ['pending', 'locked', 'verified', 'verified', 'tool_ready']);
  for (const g of s.gates) assert.doesNotMatch(`${g.label} ${g.detail}`, /T2/, '화면 문구에는 내부 조어를 쓰지 않는다');
  assert.deepEqual(assertPaymentAdapterAllowed({ adapter: 'prelaunch_stub' }), { allowed: true, adapter: 'prelaunch_stub', charged: false });
  assert.deepEqual(assertPaymentAdapterAllowed(), { allowed: true, adapter: 'prelaunch_stub', charged: false });
  for (const adapter of ['live_pg', 'toss', 'PRELAUNCH_STUB', '', null, 1]) {
    assert.throws(() => assertPaymentAdapterAllowed({ adapter }), isErr(403, 't2_locked'), String(adapter));
  }
});

test('HTTP: 선행 관문 라우트와 payment-switch 항상 403, 순수 계산 모듈 정적 제공', async () => {
  await withServer(async ({ port }) => {
    const status = await send(port, 'GET', '/api/prelaunch/status');
    assert.equal(status.status, 200);
    assert.equal(status.json.paymentMode, 'prelaunch_stub');
    assert.equal(status.json.gates.length, 5);

    for (const body of [{}, { adapter: 'live_pg' }, { adapter: 'prelaunch_stub' }, { mode: 'live', confirm: true }]) {
      const sw = await send(port, 'POST', '/api/prelaunch/payment-switch', body);
      assert.equal(sw.status, 403);
      assert.equal(sw.json.error, 't2_locked');
      assert.doesNotMatch(sw.json.message, /T2/);
    }
    assert.equal((await send(port, 'GET', '/api/prelaunch/payment-switch')).status, 405);

    const refund = await send(port, 'POST', '/api/prelaunch/refund', { product: 'orbit04', paidAmount: 35_000, hoursBeforeStart: 47.99 });
    assert.equal(refund.status, 200);
    assert.equal(refund.json.refundAmount, 17_500);
    const refundBad = await send(port, 'POST', '/api/prelaunch/refund', { product: 'orbit04', paidAmount: 35_000, hoursBeforeStart: 1, x: 1 });
    assert.equal(refundBad.status, 400);
    assert.equal(refundBad.json.error, 'unknown_field');

    const cap = await send(port, 'POST', '/api/prelaunch/labor-cap', { confirmedNetRevenue: 1_000_000, laborCost: 400_001, stage: 'post_event' });
    assert.equal(cap.status, 200);
    assert.equal(cap.json.action, 'block_next_run');

    const mod = await send(port, 'GET', '/src/prelaunch-calc.mjs');
    assert.equal(mod.status, 200);
    assert.match(mod.headers['content-type'], /javascript/);
    assert.match(mod.text, /export function calculateRefund/);
    assert.doesNotMatch(mod.text, /node:/, '브라우저에서 import할 수 있게 Node 전용 모듈을 쓰지 않는다');
    for (const p of ['/src/ticket-store.mjs', '/src/prelaunch-engine.mjs', '/.data/ticket-revisit.sqlite']) {
      assert.equal((await send(port, 'GET', p)).status, 404, p);
    }
  });
});

test('브라우저용 순수 계산 모듈을 그대로 import하면 서버와 같은 값', async () => {
  const calc = await import('../experiences/exp-booking/src/prelaunch-calc.mjs');
  assert.deepEqual(calc.calculateRefund({ product: 'orbit04', paidAmount: 30_000, hoursBeforeStart: 24 }),
    calculateRefund({ product: 'orbit04', paidAmount: 30_000, hoursBeforeStart: 24 }));
});

test('GA8: 실제로 서빙된 /src/prelaunch-calc.mjs는 브라우저 독립 ESM이고, 그 계산값이 서버 HTTP 응답과 같다', async () => {
  await withServer(async ({ port }) => {
    // prelaunch-calc.mjs와 그것이 부르는 모듈을 HTTP로 받아, 서빙된 것끼리만 닫혀 있는지(node: · 외부 경로 없음) 본다.
    const IMPORT_RE = /\bimport\s*(?:[\w*{][^;]*?from\s*)?['"]([^'"]+)['"]/g;
    const fetched = new Map();
    const queue = ['prelaunch-calc.mjs'];
    while (queue.length) {
      const name = queue.shift();
      if (fetched.has(name)) continue;
      const mod = await send(port, 'GET', `/src/${name}`);
      assert.equal(mod.status, 200, name);
      assert.match(mod.headers['content-type'], /javascript/, name);
      assert.doesNotMatch(mod.text, /['"]node:/, `${name}: node: 내장 모듈을 쓰지 않는다`);
      assert.doesNotMatch(mod.text, /\bimport\s*\(/, `${name}: 동적 import가 없다`);
      assert.doesNotMatch(mod.text, /\brequire\s*\(|\bprocess\.|\bBuffer\b/, `${name}: Node 전역을 쓰지 않는다`);
      fetched.set(name, mod.text);
      for (const [, spec] of mod.text.matchAll(IMPORT_RE)) {
        assert.match(spec, /^\.\/[a-z-]+\.mjs$/, `${name}: 같은 /src/ 안의 상대 경로만 import한다(${spec})`);
        queue.push(spec.slice(2));
      }
    }
    assert.ok(fetched.has('quote-engine.mjs'));
    // 받은 바이트 그대로를 임시 폴더에 적어 불러 계산한다(저장소 파일이 아니라 서빙된 소스를 시험)
    const dir = mkdtempSync(path.join(os.tmpdir(), 'exp-served-calc-'));
    let served;
    try {
      for (const [name, text] of fetched) writeFileSync(path.join(dir, name), text);
      served = await import(pathToFileURL(path.join(dir, 'prelaunch-calc.mjs')).href);
    } finally { rmSync(dir, { recursive: true, force: true }); }
    const refundCases = [
      { product: 'orbit04', paidAmount: 35_000, hoursBeforeStart: 48 },
      { product: 'orbit04', paidAmount: 35_000, hoursBeforeStart: 47.99 },
      { product: 'team_talk', paidAmount: 1_000_001, hoursBeforeStart: 30 },
      { product: 'team_talk', paidAmount: 1_920_000, hoursBeforeStart: 0, reason: 'host_safety_stop' },
      { product: 'orbit04', paidAmount: 30_000, hoursBeforeStart: 23.99 },
    ];
    for (const input of refundCases) {
      const http = await send(port, 'POST', '/api/prelaunch/refund', input);
      assert.equal(http.status, 200, JSON.stringify(input));
      const { ok, ...body } = http.json;
      assert.equal(ok, true);
      assert.deepEqual(body, served.calculateRefund(input), JSON.stringify(input));
    }
    const laborCases = [
      { confirmedNetRevenue: 100_000, laborCost: 40_000 },
      { confirmedNetRevenue: 100_000, laborCost: 40_001, stage: 'in_progress' },
      { confirmedNetRevenue: 1_000_000, laborCost: 400_001, stage: 'post_event' },
      { confirmedNetRevenue: 1_000_000, laborCost: 380_000, incidentRefundAmount: 100_000 },
      { confirmedNetRevenue: 3, laborCost: 1 },
    ];
    for (const input of laborCases) {
      const http = await send(port, 'POST', '/api/prelaunch/labor-cap', input);
      assert.equal(http.status, 200, JSON.stringify(input));
      const { ok, ...body } = http.json;
      assert.equal(ok, true);
      assert.deepEqual(body, served.evaluateLaborCap(input), JSON.stringify(input));
    }
  });
});

// ───────────── 티켓 · 재방문 ─────────────

const CODE_RE = new RegExp(`^ORB4-[${CODE_ALPHABET}]{8}-[${CODE_ALPHABET}]{4}$`);

test('티켓: 개인정보 키 11종은 400 pii_forbidden(대소문자 무관), 아무것도 저장하지 않는다', async () => {
  assert.equal(PII_FORBIDDEN_KEYS.length, 11);
  const store = openTicketStore(null);
  try {
    const base = { eventId: 'orbit04-ep1', teamSize: 2, paidAmount: 70_000 };
    for (const key of PII_FORBIDDEN_KEYS) {
      await rejectsWith(store.issueTicket({ ...base, [key]: 'x' }), 400, 'pii_forbidden');
      await rejectsWith(store.checkInTicket({ code: 'ORB4-AAAAAAAA-AAAA', eventId: 'orbit04-ep1', [key]: 'x' }), 400, 'pii_forbidden');
      await rejectsWith(store.markRefunded({ code: 'ORB4-AAAAAAAA-AAAA', eventId: 'orbit04-ep1', [key]: 'x' }), 400, 'pii_forbidden');
    }
    await rejectsWith(store.issueTicket({ ...base, Email: 'a@b.c' }), 400, 'pii_forbidden');
    await rejectsWith(store.issueTicket({ ...base, PHONE: '010' }), 400, 'pii_forbidden');
    await rejectsWith(store.issueTicket({ ...base, memo: 'x' }), 400, 'unknown_field');
    assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM tickets').get().n, 0);
    const cols = store.db.prepare('PRAGMA table_info(tickets)').all().map((c) => c.name);
    assert.deepEqual(cols, ['id', 'event_id', 'code_hash', 'code_prefix', 'team_size', 'paid_amount', 'status', 'prior_ticket_id', 'revisit_status', 'created_at_ms', 'checked_in_at_ms', 'idempotency_key', 'refund_incident']);
  } finally { store.close(); }

  await withServer(async ({ port, server }) => {
    for (const key of PII_FORBIDDEN_KEYS) {
      const r = await opSend(server, port, 'POST', '/api/tickets/issue', { eventId: 'orbit04-ep1', teamSize: 2, paidAmount: 70_000, [key]: 'x' });
      assert.equal(r.status, 400, key);
      assert.equal(r.json.error, 'pii_forbidden', key);
    }
  });
});

test('티켓: 발급 → 체크인 → 중복 체크인 409, 위조 코드 400, 원문 코드는 DB에 없다', async () => {
  const store = openTicketStore(null);
  try {
    const t = await store.issueTicket({ eventId: 'orbit04-ep1', teamSize: 4, paidAmount: 140_000, revisitChoice: 'first_event' });
    assert.match(t.code, CODE_RE);
    assert.equal(t.revisitStatus, 'first_event');
    assert.equal(t.personalDataStored, false);
    const row = store.db.prepare('SELECT * FROM tickets').get();
    assert.equal(row.code_hash.length, 64);
    assert.notEqual(row.code_hash, t.code);
    assert.equal(row.code_prefix, t.code.slice(0, 7));
    assert.equal(Object.values(row).some((v) => v === t.code), false);

    // 소문자 · 공백 입력도 정규화
    const ci = await store.checkInTicket({ code: `  ${t.code.toLowerCase()} `, eventId: 'orbit04-ep1' });
    assert.equal(ci.checkedIn, true);
    await rejectsWith(store.checkInTicket({ code: t.code, eventId: 'orbit04-ep1' }), 409, 'already_checked_in');

    // 위조: 체크섬 한 글자 바꾸기, 형식 틀림, 헷갈리는 글자(0 · O · 1 · I)
    const last = t.code.at(-1);
    const forged = t.code.slice(0, -1) + (last === 'Z' ? 'Y' : 'Z');
    await rejectsWith(store.checkInTicket({ code: forged, eventId: 'orbit04-ep1' }), 400, 'invalid_ticket_code');
    for (const bad of ['ORB4-AAAA', 'XXX4-AAAAAAAA-AAAA', 'ORB4-0OOOOOOO-AAAA', 'ORB4-1IIIIIII-AAAA', 42, '', 'ORB4-' + 'A'.repeat(80)]) {
      await rejectsWith(store.checkInTicket({ code: bad, eventId: 'orbit04-ep1' }), 400, 'invalid_ticket_code');
    }
    // 다른 저장소(다른 비밀키)가 발급한 진짜 코드도 이 저장소에서는 받지 않는다.
    // 20비트 체크섬이 우연히(약 1/104만) 맞으면 400 대신 404가 되므로 둘 중 하나면 거부로 본다.
    const other = openTicketStore(null);
    try {
      const foreign = await other.issueTicket({ eventId: 'orbit04-ep1', teamSize: 2, paidAmount: 1 });
      await assert.rejects(store.checkInTicket({ code: foreign.code, eventId: 'orbit04-ep1' }),
        (e) => e instanceof QuoteError && ((e.status === 400 && e.code === 'invalid_ticket_code') || (e.status === 404 && e.code === 'ticket_not_found')));
      // 체크섬 1글자를 의도적으로 바꾼 코드는 결정론적으로 400 invalid_ticket_code
      const tail = foreign.code.at(-1);
      const tampered = foreign.code.slice(0, -1) + CODE_ALPHABET[(CODE_ALPHABET.indexOf(tail) + 1) % CODE_ALPHABET.length];
      await rejectsWith(other.checkInTicket({ code: tampered, eventId: 'orbit04-ep1' }), 400, 'invalid_ticket_code');
    } finally { other.close(); }
    // 체크섬은 맞지만(같은 비밀키) 발급 기록에 없는 코드는 404
    const secret = Buffer.from(store.db.prepare("SELECT value FROM meta WHERE key = 'hmac_secret'").get().value, 'hex');
    await rejectsWith(store.checkInTicket({ code: makeTicketCode(secret), eventId: 'orbit04-ep1' }), 404, 'ticket_not_found');

    const t2 = await store.issueTicket({ eventId: 'orbit04-ep1', teamSize: 2, paidAmount: 70_000 });
    await rejectsWith(store.checkInTicket({ code: t2.code, eventId: 'orbit04-ep2' }), 409, 'event_mismatch');
    await rejectsWith(store.issueTicket({ eventId: 'Orbit04', teamSize: 2, paidAmount: 1 }), 400, 'invalid_eventId');
    await rejectsWith(store.issueTicket({ eventId: 'orbit04-ep1', teamSize: 5, paidAmount: 1 }), 400, 'invalid_teamSize');
    await rejectsWith(store.issueTicket({ eventId: 'orbit04-ep1', teamSize: 2, paidAmount: 0 }), 400, 'invalid_paidAmount');
  } finally { store.close(); }
});

test('티켓 환불: 발급 상태만 환불, 입장 뒤에는 주최 측 사고 중단(forceIncident)일 때만', async () => {
  const store = openTicketStore(null);
  try {
    const a = await store.issueTicket({ eventId: 'orbit04-ep1', teamSize: 2, paidAmount: 70_000 });
    assert.deepEqual(await store.markRefunded({ code: a.code, eventId: 'orbit04-ep1' }), { refunded: true, eventId: 'orbit04-ep1', previousStatus: 'issued', incident: false, revisitsDemotedToUnknown: 0 });
    await rejectsWith(store.markRefunded({ code: a.code, eventId: 'orbit04-ep1' }), 409, 'ticket_refunded');
    await rejectsWith(store.checkInTicket({ code: a.code, eventId: 'orbit04-ep1' }), 409, 'ticket_refunded');

    const b = await store.issueTicket({ eventId: 'orbit04-ep1', teamSize: 2, paidAmount: 70_000 });
    await store.checkInTicket({ code: b.code, eventId: 'orbit04-ep1' });
    await rejectsWith(store.markRefunded({ code: b.code, eventId: 'orbit04-ep1' }), 409, 'already_checked_in');
    await rejectsWith(store.markRefunded({ code: b.code, eventId: 'orbit04-ep1', forceIncident: 'yes' }), 400, 'invalid_forceIncident');
    const r = await store.markRefunded({ code: b.code, eventId: 'orbit04-ep1', forceIncident: true });
    assert.equal(r.incident, true);
    assert.equal(r.previousStatus, 'checked_in');
    // GA3: 입장 전(issued) 티켓도 주최 측 안전 중단 사유면 incident: true
    const c = await store.issueTicket({ eventId: 'orbit04-ep1', teamSize: 2, paidAmount: 70_000 });
    const rc = await store.markRefunded({ code: c.code, eventId: 'orbit04-ep1', forceIncident: true });
    assert.equal(rc.previousStatus, 'issued');
    assert.equal(rc.incident, true);
    const d = await store.issueTicket({ eventId: 'orbit04-ep1', teamSize: 2, paidAmount: 70_000 });
    assert.equal((await store.markRefunded({ code: d.code, eventId: 'orbit04-ep1', forceIncident: false })).incident, false);
    const s = await store.summarizeEvent('orbit04-ep1');
    assert.equal(s.issuedCount, 4);
    assert.equal(s.refundedCount, 4);
    assert.equal(s.checkedInCount, 0);
    assert.equal(s.revisitVerdict, 'no_checkins');
  } finally { store.close(); }
});

test('재방문: 미체크인 · 동일 행사 · 없는 코드 · 중복 대조는 거부, 2차 행사 3분류와 판정 4가지', async () => {
  const store = openTicketStore(null);
  try {
    const ep1 = 'orbit04-ep1';
    const ep2 = 'orbit04-ep2';
    const issue = (eventId, extra = {}) => store.issueTicket({ eventId, teamSize: 2, paidAmount: 70_000, ...extra });
    const checkIn = (code, eventId) => store.checkInTicket({ code, eventId });

    assert.equal((await store.summarizeEvent(ep2)).revisitVerdict, 'no_checkins');

    const first = { revisitChoice: 'first_event' };
    const p1 = await issue(ep1, first);
    const p2 = await issue(ep1, first);
    const notCheckedIn = await issue(ep1, first);
    await checkIn(p1.code, ep1);
    await checkIn(p2.code, ep1);

    // 1차 행사 요약: 첫 발급만 → 비교 대상이 없으므로 재방문 0건으로 단정하지 않고 unverifiable(수치는 firstEventCount)
    const s1 = await store.summarizeEvent(ep1);
    assert.equal(s1.checkedInCount, 2);
    assert.equal(s1.firstEventCount, 2);
    assert.equal(s1.confirmedNoneCount, 0);
    assert.equal(s1.revisitVerdict, 'unverifiable');

    await rejectsWith(issue(ep2, { priorCode: notCheckedIn.code }), 409, 'prior_code_not_checked_in');
    await rejectsWith(issue(ep1, { priorCode: p1.code }), 409, 'prior_code_same_event');
    await rejectsWith(issue(ep2, { priorCode: p1.code.slice(0, -1) + (p1.code.at(-1) === 'Z' ? 'Y' : 'Z') }), 400, 'invalid_ticket_code');
    await rejectsWith(issue(ep2, { revisitChoice: 'present_prior_code' }), 400, 'prior_code_required');
    await rejectsWith(issue(ep2, { priorCode: p1.code, revisitChoice: 'no_prior_visit' }), 400, 'invalid_revisitChoice');
    await rejectsWith(issue(ep2, { revisitChoice: 'maybe' }), 400, 'invalid_revisitChoice');

    // 2차 행사: 1차 코드 하나로 2명 재방문 부풀리기 시도 → 두 번째는 409
    const r1 = await issue(ep2, { priorCode: p1.code.toLowerCase() });
    assert.equal(r1.revisitStatus, 'confirmed_revisit');
    await rejectsWith(issue(ep2, { priorCode: p1.code }), 409, 'prior_code_already_matched');
    await rejectsWith(store.issueTicket({ eventId: 'orbit04-ep3', teamSize: 2, paidAmount: 1, priorCode: p1.code }), 409, 'prior_code_already_matched');

    // 발급만 하고 입장하지 않은 재방문은 집계하지 않는다
    let s2 = await store.summarizeEvent(ep2);
    assert.equal(s2.issuedCount, 1);
    assert.equal(s2.confirmedRevisitCount, 0);
    assert.equal(s2.revisitVerdict, 'no_checkins');

    const none = await issue(ep2, { revisitChoice: 'no_prior_visit' });
    await checkIn(none.code, ep2);
    s2 = await store.summarizeEvent(ep2);
    assert.equal(s2.revisitVerdict, 'confirmed_zero', '전원 확인 완료 · 재방문 0건');

    const unknown = await issue(ep2, { revisitChoice: 'unknown_unpresented' });
    await checkIn(unknown.code, ep2);
    s2 = await store.summarizeEvent(ep2);
    assert.equal(s2.revisitVerdict, 'unverifiable', '재방문 0건이지만 확인 불가가 있다');

    await checkIn(r1.code, ep2);
    s2 = await store.summarizeEvent(ep2);
    assert.equal(s2.revisitVerdict, 'confirmed_revisit');
    assert.equal(s2.checkedInCount, 3);
    assert.equal(s2.confirmedRevisitCount, 1);
    assert.equal(s2.unknownUnpresentedCount, 1);
    assert.equal(s2.confirmedNoneCount, 1);
    assert.equal(s2.firstEventCount, 0);

    // UNIQUE 제약 자체도 막는다(코드 경로 우회 대비)
    const priorId = store.db.prepare('SELECT prior_ticket_id AS p FROM tickets WHERE prior_ticket_id IS NOT NULL').get().p;
    assert.throws(() => store.db.prepare(`INSERT INTO tickets (event_id, code_hash, code_prefix, team_size, paid_amount, status, prior_ticket_id, revisit_status, created_at_ms)
      VALUES ('orbit04-ep2', 'x', 'ORB4-XX', 2, 1, 'issued', ?, 'confirmed_revisit', 0)`).run(priorId), /UNIQUE/);

    // 재방문 티켓을 입장 전에 환불하면 1차 코드는 다시 쓸 수 있다
    const p2r = await issue(ep2, { priorCode: p2.code });
    await store.markRefunded({ code: p2r.code, eventId: ep2 });
    const p2again = await issue(ep2, { priorCode: p2.code });
    assert.equal(p2again.revisitStatus, 'confirmed_revisit');

    const list = await store.listEvents();
    assert.deepEqual(list.events.map((e) => e.eventId), [ep1, ep2]);
    assert.equal(list.eventCount, 2);
  } finally { store.close(); }
});

test('재방문: HTTP 요약은 eventId 하나 또는 전체 목록', async () => {
  await withServer(async ({ port, server }) => {
    const a = await opSend(server, port, 'POST', '/api/tickets/issue', { eventId: 'orbit04-ep1', teamSize: 3, paidAmount: 105_000 });
    assert.equal(a.status, 200);
    assert.match(a.json.code, CODE_RE);
    assert.equal((await opSend(server, port, 'POST', '/api/tickets/checkin', { code: a.json.code, eventId: 'orbit04-ep1' })).status, 200);
    const dup = await opSend(server, port, 'POST', '/api/tickets/checkin', { code: a.json.code, eventId: 'orbit04-ep1' });
    assert.equal(dup.status, 409);
    assert.equal(dup.json.error, 'already_checked_in');
    const b = await opSend(server, port, 'POST', '/api/tickets/issue', { eventId: 'orbit04-ep2', teamSize: 2, paidAmount: 70_000, priorCode: a.json.code });
    assert.equal(b.json.revisitStatus, 'confirmed_revisit');
    const c = await opSend(server, port, 'POST', '/api/tickets/issue', { eventId: 'orbit04-ep2', teamSize: 2, paidAmount: 70_000, priorCode: a.json.code });
    assert.equal(c.status, 409);
    assert.equal(c.json.error, 'prior_code_already_matched');
    await opSend(server, port, 'POST', '/api/tickets/checkin', { code: b.json.code, eventId: 'orbit04-ep2' });
    const refund = await opSend(server, port, 'POST', '/api/tickets/refund', { code: b.json.code, eventId: 'orbit04-ep2' });
    assert.equal(refund.status, 409);

    const one = await opSend(server, port, 'GET', '/api/tickets/summary?eventId=orbit04-ep2');
    assert.equal(one.status, 200);
    assert.equal(one.json.summary.revisitVerdict, 'confirmed_revisit');
    assert.equal(one.json.paymentMode, 'prelaunch_stub');
    const all = await opSend(server, port, 'GET', '/api/tickets/summary');
    assert.deepEqual(all.json.events.map((e) => e.eventId), ['orbit04-ep1', 'orbit04-ep2']);
    const bad = await opSend(server, port, 'GET', '/api/tickets/summary?eventId=../x');
    assert.equal(bad.status, 400);
    assert.equal(bad.json.error, 'invalid_eventId');
    // 응답에 원문 코드는 발급 때 한 번만
    assert.equal(all.text.includes(a.json.code), false);
  });
});

test('저장소: 별도 파일 · user_version 1 · WAL · secure_delete, 다시 열어도 HMAC 검증 유지, booking-store는 그대로', async () => {
  await withTempDir(async (dir) => {
    const file = path.join(dir, 'ticket-revisit.sqlite');
    let code;
    {
      const store = openTicketStore(file);
      code = (await store.issueTicket({ eventId: 'orbit04-ep1', teamSize: 2, paidAmount: 70_000 })).code;
      assert.equal(store.db.prepare('PRAGMA user_version').get().user_version, 3);
      assert.equal(store.db.prepare('PRAGMA journal_mode').get().journal_mode, 'wal');
      assert.equal(store.db.prepare('PRAGMA secure_delete').get().secure_delete, 1);
      assert.equal(store.db.prepare('PRAGMA busy_timeout').get().timeout, 0);
      store.close();
    }
    {
      const store = openTicketStore(file);
      const r = await store.checkInTicket({ code, eventId: 'orbit04-ep1' });
      assert.equal(r.checkedIn, true);
      const ep2 = await store.issueTicket({ eventId: 'orbit04-ep2', teamSize: 2, paidAmount: 70_000, priorCode: code });
      assert.equal(ep2.revisitStatus, 'confirmed_revisit');
      store.close();
    }
    // 디스크 어디에도 원문 코드가 없다
    for (const name of readdirSync(dir)) {
      assert.equal(readFileSync(path.join(dir, name)).includes(Buffer.from(code)), false, name);
    }
    // 모르는 스키마 파일은 덮어쓰지 않는다
    const strange = path.join(dir, 'strange.sqlite');
    const db = new DatabaseSync(strange);
    db.exec('CREATE TABLE other (x INTEGER); PRAGMA user_version = 7;');
    db.close();
    assert.throws(() => openTicketStore(strange), (e) => e.code === 'incompatible_schema');
  });

  // 서버: dataFile을 따로 주면 티켓 파일은 같은 폴더에, booking-store에는 표 하나와 user_version 1만
  await withTempDir(async (dir) => {
    const dataFile = path.join(dir, 'booking-store.sqlite');
    await withServer(async ({ port, server }) => {
      const r = await opSend(server, port, 'POST', '/api/tickets/issue', { eventId: 'orbit04-ep1', teamSize: 2, paidAmount: 70_000 });
      assert.equal(r.status, 200);
      assert.equal(server.ticketStore.location, path.join(dir, 'ticket-revisit.sqlite'));
      const tables = server.store.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all().map((t) => t.name);
      assert.deepEqual(tables, ['waitlist_demand']);
      assert.equal(server.store.db.prepare('PRAGMA user_version').get().user_version, 1);
    }, { dataFile });
  });

  assert.equal(resolveTicketDataFile({ dataFile: null }), null);
  assert.equal(resolveTicketDataFile({}), DEFAULT_TICKET_DATA_FILE);
  assert.equal(resolveTicketDataFile({ dataFile: null, ticketDataFile: '/x/y.sqlite' }), '/x/y.sqlite');
  await withServer(async ({ server }) => {
    assert.equal(server.ticketStore.location, ':memory:');
  });
});

// ───────────── r1 교차 검수 반영(A1 · GA1~GA4 · GA7) ─────────────

test('A1: 운영자 전용 티켓 API 4종은 X-Operator-Token 없이 · 틀리면 401, 맞으면 통과. 상태표는 키를 노출하지 않는다', async () => {
  const token = 'op-test-token-0123456789abcdef';
  await withServer(async ({ port, server }) => {
    assert.equal(server.operatorToken, token);
    const issueBody = { eventId: 'orbit04-ep1', teamSize: 2, paidAmount: 70_000, revisitChoice: 'first_event' };
    const routes = [
      ['POST', '/api/tickets/issue', issueBody],
      ['POST', '/api/tickets/checkin', { code: 'ORB4-AAAAAAAA-AAAA', eventId: 'orbit04-ep1' }],
      ['POST', '/api/tickets/refund', { code: 'ORB4-AAAAAAAA-AAAA', eventId: 'orbit04-ep1' }],
      ['GET', '/api/tickets/summary', undefined],
      ['GET', '/api/tickets/summary?eventId=orbit04-ep1', undefined],
    ];
    for (const [method, url, body] of routes) {
      for (const headers of [{}, { 'X-Operator-Token': '' }, { 'X-Operator-Token': 'wrong-token' }, { 'X-Operator-Token': `${token}x` }, { 'X-Operator-Token': token.slice(0, -1) }]) {
        const r = await send(port, method, url, body, headers);
        assert.equal(r.status, 401, `${method} ${url} ${JSON.stringify(headers)}`);
        assert.deepEqual(r.json, { ok: false, error: 'operator_auth_required', message: '운영자 인증 키가 필요합니다.' });
      }
    }
    // 인증이 없으면 개인정보 키가 있어도 본문을 보기 전에 401(아무것도 저장하지 않음)
    assert.equal((await send(port, 'POST', '/api/tickets/issue', { ...issueBody, email: 'a@b.c' })).status, 401);
    assert.equal(server.ticketStore.db.prepare('SELECT COUNT(*) AS n FROM tickets').get().n, 0);

    const ok = await send(port, 'POST', '/api/tickets/issue', issueBody, { 'X-Operator-Token': token });
    assert.equal(ok.status, 200);
    assert.match(ok.json.code, CODE_RE);
    const ci = await send(port, 'POST', '/api/tickets/checkin', { code: ok.json.code, eventId: 'orbit04-ep1' }, { 'X-Operator-Token': token });
    assert.equal(ci.status, 200);
    const sum = await send(port, 'GET', '/api/tickets/summary?eventId=orbit04-ep1', undefined, { 'X-Operator-Token': token });
    assert.equal(sum.status, 200);
    assert.equal(sum.json.summary.checkedInCount, 1);
    const rf = await send(port, 'POST', '/api/tickets/refund', { code: ok.json.code, eventId: 'orbit04-ep1', forceIncident: true }, { 'X-Operator-Token': token });
    assert.equal(rf.status, 200);

    // 계산 · 조회 · 차단 확인 주소는 인증 없이 동작하고, 상태표에 키는 없다
    const status = await send(port, 'GET', '/api/prelaunch/status');
    assert.equal(status.status, 200);
    assert.equal(status.json.operatorAuthRequired, true);
    assert.equal(Object.hasOwn(status.json, 'operatorToken'), false);
    assert.equal(status.text.includes(token), false);
    assert.equal((await send(port, 'POST', '/api/prelaunch/refund', { product: 'orbit04', paidAmount: 35_000, hoursBeforeStart: 50 })).status, 200);
    assert.equal((await send(port, 'POST', '/api/prelaunch/labor-cap', { confirmedNetRevenue: 100, laborCost: 40 })).status, 200);
    assert.equal((await send(port, 'POST', '/api/prelaunch/payment-switch', {})).status, 403);
  }, { dataFile: null, operatorToken: token });

  // 키를 주지 않으면 기동마다 새 32바이트 hex 키
  await withServer(async ({ server: a }) => {
    await withServer(async ({ server: b }) => {
      assert.match(a.operatorToken, /^[0-9a-f]{64}$/);
      assert.match(b.operatorToken, /^[0-9a-f]{64}$/);
      assert.notEqual(a.operatorToken, b.operatorToken);
    });
  });
  assert.throws(() => createBookingServer({ dataFile: null, operatorToken: 'short' }), TypeError);
});

test('A1: --operator-token CLI 옵션과 화면 배선(해시 즉시 제거 · 저장소 미사용 · 헤더)', async () => {
  const { parseArgs } = await import('../experiences/exp-booking/server.mjs');
  assert.deepEqual(parseArgs(['--operator-token', 'abcdefghijklmnop']), { port: 4175, host: '127.0.0.1', operatorToken: 'abcdefghijklmnop' });
  assert.throws(() => parseArgs(['--operator-token', 'short']));
  assert.throws(() => parseArgs(['--operator-token']));
  const pub = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'experiences', 'exp-booking', 'public');
  const html = readFileSync(path.join(pub, 'index.html'), 'utf8');
  const js = readFileSync(path.join(pub, 'app.mjs'), 'utf8');
  assert.match(html, /<input id="op-token" type="password" autocomplete="off"/);
  assert.match(js, /history\.replaceState\(null, '', location\.pathname \+ location\.search\)/);
  assert.match(js, /'X-Operator-Token': operatorToken/);
  assert.equal(/(?:localStorage|sessionStorage)[^\n]*operatorToken|operatorToken[^\n]*(?:localStorage|sessionStorage)/.test(js), false, '운영자 키를 저장소에 남기지 않는다');
  for (const url of ['/api/tickets/issue', '/api/tickets/checkin', '/api/tickets/refund', '/api/tickets/summary']) {
    assert.equal(new RegExp(`\\bapi\\('[A-Z]+', [^\\n]*'${url.replace(/\//g, '\\/')}`).test(js), false, `${url}는 operatorApi로만 부른다`);
  }
});

test('GA1: 1차 티켓을 사고 환불하면 그 코드로 확정한 2차 재방문은 확인 불가로 내려간다', async () => {
  const store = openTicketStore(null);
  try {
    const a = await store.issueTicket({ eventId: 'orbit04-ep1', teamSize: 2, paidAmount: 70_000, revisitChoice: 'first_event' });
    await store.checkInTicket({ code: a.code, eventId: 'orbit04-ep1' });
    const b = await store.issueTicket({ eventId: 'orbit04-ep2', teamSize: 2, paidAmount: 70_000, priorCode: a.code });
    assert.equal(b.revisitStatus, 'confirmed_revisit');
    const rf = await store.markRefunded({ code: a.code, eventId: 'orbit04-ep1', forceIncident: true });
    assert.equal(rf.incident, true);
    assert.equal(rf.revisitsDemotedToUnknown, 1);
    const ci = await store.checkInTicket({ code: b.code, eventId: 'orbit04-ep2' });
    assert.equal(ci.revisitStatus, 'unknown_unpresented');
    const s2 = await store.summarizeEvent('orbit04-ep2');
    assert.equal(s2.checkedInCount, 1);
    assert.equal(s2.confirmedRevisitCount, 0);
    assert.equal(s2.unknownUnpresentedCount, 1);
    assert.equal(s2.revisitVerdict, 'unverifiable');
    const row = store.db.prepare("SELECT prior_ticket_id AS p, revisit_status AS r FROM tickets WHERE event_id = 'orbit04-ep2'").get();
    assert.deepEqual({ ...row }, { p: null, r: 'unknown_unpresented' });

    // 이중 방어: 저장소를 우회해 1차 티켓만 환불 상태로 바꿔도 재방문으로 세지 않는다
    const c = await store.issueTicket({ eventId: 'orbit04-ep1', teamSize: 2, paidAmount: 70_000, revisitChoice: 'first_event' });
    await store.checkInTicket({ code: c.code, eventId: 'orbit04-ep1' });
    const d = await store.issueTicket({ eventId: 'orbit04-ep3', teamSize: 2, paidAmount: 70_000, priorCode: c.code });
    await store.checkInTicket({ code: d.code, eventId: 'orbit04-ep3' });
    assert.equal((await store.summarizeEvent('orbit04-ep3')).confirmedRevisitCount, 1);
    store.db.prepare("UPDATE tickets SET status = 'refunded' WHERE event_id = 'orbit04-ep1' AND status = 'checked_in'").run();
    const s3 = await store.summarizeEvent('orbit04-ep3');
    assert.equal(s3.confirmedRevisitCount, 0);
    assert.equal(s3.unknownUnpresentedCount, 1);
    assert.equal(s3.revisitVerdict, 'unverifiable');
  } finally { store.close(); }
});

test('GA2: priorCode · revisitChoice를 모두 빼면 확인 불가, 명시한 경우만 first_event · confirmed_none', async () => {
  const store = openTicketStore(null);
  try {
    const base = { teamSize: 2, paidAmount: 70_000 };
    const omitted = await store.issueTicket({ ...base, eventId: 'orbit04-ep2' });
    assert.equal(omitted.revisitStatus, 'unknown_unpresented');
    await store.checkInTicket({ code: omitted.code, eventId: 'orbit04-ep2' });
    let s = await store.summarizeEvent('orbit04-ep2');
    assert.equal(s.confirmedNoneCount, 0);
    assert.equal(s.unknownUnpresentedCount, 1);
    assert.equal(s.revisitVerdict, 'unverifiable', '묻지 않은 관객을 확인된 0건으로 세지 않는다');

    // 2차 행사에서 전원 no_prior_visit으로 확인됐을 때만 confirmed_zero
    for (let i = 0; i < 2; i += 1) {
      const t = await store.issueTicket({ ...base, eventId: 'orbit04-ep3', revisitChoice: 'no_prior_visit' });
      assert.equal(t.revisitStatus, 'confirmed_none');
      await store.checkInTicket({ code: t.code, eventId: 'orbit04-ep3' });
    }
    s = await store.summarizeEvent('orbit04-ep3');
    assert.equal(s.confirmedNoneCount, 2);
    assert.equal(s.firstEventCount, 0);
    assert.equal(s.revisitVerdict, 'confirmed_zero');

    // 1차 행사 첫 발급만 있는 행사는 unverifiable(확인된 0건으로 단정하지 않는다)
    const f = await store.issueTicket({ ...base, eventId: 'orbit04-ep1', revisitChoice: 'first_event' });
    assert.equal(f.revisitStatus, 'first_event');
    await store.checkInTicket({ code: f.code, eventId: 'orbit04-ep1' });
    s = await store.summarizeEvent('orbit04-ep1');
    assert.equal(s.firstEventCount, 1);
    assert.equal(s.confirmedNoneCount, 0);
    assert.equal(s.revisitVerdict, 'unverifiable');

    // first_event와 no_prior_visit이 섞이면 확인된 0건으로 단정하지 않는다
    const mixed = await store.issueTicket({ ...base, eventId: 'orbit04-ep3', revisitChoice: 'first_event' });
    await store.checkInTicket({ code: mixed.code, eventId: 'orbit04-ep3' });
    assert.equal((await store.summarizeEvent('orbit04-ep3')).revisitVerdict, 'unverifiable');
  } finally { store.close(); }
});

test('GA4: 멱등성 키 재시도는 새 행 없이 재생 응답(원문 코드 미노출), 파라미터가 다르면 409 idempotency_conflict', async () => {
  const store = openTicketStore(null);
  const count = () => store.db.prepare('SELECT COUNT(*) AS n FROM tickets').get().n;
  try {
    // 이전 코드 없는 발급
    const body = { eventId: 'orbit04-ep1', teamSize: 3, paidAmount: 105_000, revisitChoice: 'first_event', idempotencyKey: 'req-1:abc_DEF.9' };
    const first = await store.issueTicket(body);
    assert.equal(first.issued, true);
    assert.equal(first.idempotentReplay, false);
    assert.match(first.code, CODE_RE);
    const again = await store.issueTicket(body);
    assert.equal(again.codeRotated, true, '미사용 티켓의 재시도는 새 코드로 회전');
    assert.match(again.code, CODE_RE);
    assert.notEqual(again.code, first.code);
    assert.deepEqual({ ...again, notice: undefined, code: undefined }, {
      issued: false, idempotentReplay: true, codeRotated: true, code: undefined, codePrefix: again.code.slice(0, 7), codeShownOnce: true,
      eventId: 'orbit04-ep1', teamSize: 3, paidAmount: 105_000,
      status: 'issued', revisitStatus: 'first_event', personalDataStored: false, notice: undefined,
    });
    assert.equal(count(), 1);
    first.code = again.code; // 이후 시험은 살아 있는 새 코드로 이어 간다
    for (const diff of [{ eventId: 'orbit04-ep9' }, { teamSize: 2 }, { paidAmount: 105_001 }]) {
      await rejectsWith(store.issueTicket({ ...body, ...diff }), 409, 'idempotency_conflict');
    }
    assert.equal(count(), 1);
    // DB에 원문 코드가 없다
    assert.equal(Object.values(store.db.prepare('SELECT * FROM tickets').get()).some((v) => v === first.code), false);

    // 이전 코드가 있는 발급: 재시도가 prior_code_already_matched로 막히지 않는다
    await store.checkInTicket({ code: first.code, eventId: 'orbit04-ep1' });
    const revisit = { eventId: 'orbit04-ep2', teamSize: 2, paidAmount: 70_000, priorCode: first.code, idempotencyKey: 'req-2' };
    const r1 = await store.issueTicket(revisit);
    assert.equal(r1.revisitStatus, 'confirmed_revisit');
    const r2 = await store.issueTicket(revisit);
    assert.equal(r2.idempotentReplay, true);
    assert.equal(r2.codeRotated, true, '아직 입장하지 않은 재방문 티켓이라 새 코드로 회전');
    assert.notEqual(r2.code, r1.code);
    assert.equal(r2.revisitStatus, 'confirmed_revisit');
    assert.equal(count(), 2);
    // 같은 1차 코드를 다른 키로 쓰면 여전히 409 prior_code_already_matched
    await rejectsWith(store.issueTicket({ ...revisit, idempotencyKey: 'req-3' }), 409, 'prior_code_already_matched');
    // 동시에 같은 키로 두 번 와도 한 행만
    const [c1, c2] = await Promise.all([
      store.issueTicket({ eventId: 'orbit04-ep2', teamSize: 2, paidAmount: 1, idempotencyKey: 'same' }),
      store.issueTicket({ eventId: 'orbit04-ep2', teamSize: 2, paidAmount: 1, idempotencyKey: 'same' }),
    ]);
    assert.equal([c1, c2].filter((r) => r.issued).length, 1);
    assert.equal(count(), 3);

    for (const bad of ['', 'a'.repeat(65), 'has space', '한글', 12, null]) {
      await rejectsWith(store.issueTicket({ ...body, idempotencyKey: bad }), 400, 'invalid_idempotencyKey');
    }
    assert.equal(await store.issueTicket({ ...body, idempotencyKey: 'k'.repeat(64), eventId: 'orbit04-ep5' }).then((r) => r.issued), true);
  } finally { store.close(); }

  // HTTP에서도 같은 규칙
  await withServer(async ({ port, server }) => {
    const body = { eventId: 'orbit04-ep1', teamSize: 2, paidAmount: 70_000, idempotencyKey: 'http-1' };
    const a = await opSend(server, port, 'POST', '/api/tickets/issue', body);
    const b = await opSend(server, port, 'POST', '/api/tickets/issue', body);
    assert.equal(a.status, 200);
    assert.equal(b.status, 200);
    assert.equal(b.json.idempotentReplay, true);
    assert.equal(b.json.codeRotated, true);
    assert.notEqual(b.json.code, a.json.code);
    assert.equal(b.text.includes(a.json.code), false);
    const c = await opSend(server, port, 'POST', '/api/tickets/issue', { ...body, paidAmount: 1 });
    assert.equal(c.status, 409);
    assert.equal(c.json.error, 'idempotency_conflict');
  });
});

const V1_SQL = `
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE tickets (
  id INTEGER PRIMARY KEY AUTOINCREMENT, event_id TEXT NOT NULL, code_hash TEXT NOT NULL UNIQUE, code_prefix TEXT NOT NULL,
  team_size INTEGER NOT NULL CHECK (team_size IN (2, 3, 4)), paid_amount INTEGER NOT NULL CHECK (paid_amount > 0),
  status TEXT NOT NULL CHECK (status IN ('issued', 'checked_in', 'refunded')), prior_ticket_id INTEGER UNIQUE REFERENCES tickets(id),
  revisit_status TEXT NOT NULL CHECK (revisit_status IN ('first_event', 'confirmed_revisit', 'unknown_unpresented', 'confirmed_none')),
  created_at_ms INTEGER NOT NULL, checked_in_at_ms INTEGER
);
CREATE INDEX tickets_event ON tickets(event_id);
INSERT INTO meta (key, value) VALUES ('hmac_secret', '${'ab'.repeat(32)}');
PRAGMA user_version = 1;`;

test('GA7: 맞지 않는 기존 파일은 WAL 전환도 없이 1바이트도 바꾸지 않고, 버전 1은 검사 뒤 버전 3으로 올린다', async () => {
  await withTempDir(async (dir) => {
    const cases = {
      future: 'CREATE TABLE other (x INTEGER); PRAGMA user_version = 7;',
      noIdempotency: V1_SQL.replace('PRAGMA user_version = 1;', 'PRAGMA user_version = 2;'),
      noRefundIncident: V1_SQL.replace('checked_in_at_ms INTEGER', 'checked_in_at_ms INTEGER, idempotency_key TEXT UNIQUE').replace('PRAGMA user_version = 1;', 'PRAGMA user_version = 3;'),
      v2WithRefundIncident: V1_SQL.replace('checked_in_at_ms INTEGER', 'checked_in_at_ms INTEGER, idempotency_key TEXT UNIQUE, refund_incident INTEGER NOT NULL DEFAULT 0').replace('PRAGMA user_version = 1;', 'PRAGMA user_version = 2;'),
      badSecret: V1_SQL.replace(`'${'ab'.repeat(32)}'`, "'not-hex'"),
      noSecret: V1_SQL.replace(/INSERT INTO meta[^;]*;/, ''),
      missingColumn: V1_SQL.replace(', checked_in_at_ms INTEGER', ''),
      unknownTablesV0: 'CREATE TABLE tickets (x INTEGER);',
    };
    for (const [name, sql] of Object.entries(cases)) {
      const file = path.join(dir, `${name}.sqlite`);
      const db = new DatabaseSync(file);
      db.exec(sql);
      db.close();
      const before = readFileSync(file);
      assert.throws(() => openTicketStore(file), (e) => e.code === 'incompatible_schema', name);
      큰견줌(readFileSync(file), before, `${name}: 원본 바이트 그대로`);
      assert.deepEqual(readdirSync(dir).filter((f) => f.startsWith(`${name}.sqlite-`)), [], `${name}: -wal · -shm을 만들지 않는다`);
      const check = new DatabaseSync(file, { readOnly: true });
      assert.equal(check.prepare('PRAGMA journal_mode').get().journal_mode, 'delete', `${name}: WAL로 바꾸지 않는다`);
      check.close();
      rmSync(file); // 파일 핸들이 남아 있지 않다(Windows에서도 지워진다)
    }

    // 버전 1 → 3: 기존 티켓과 비밀키를 그대로 두고 멱등성 키 · 환불 사유 칸만 더한다
    const v1 = path.join(dir, 'v1.sqlite');
    const db = new DatabaseSync(v1);
    db.exec(V1_SQL);
    db.close();
    const store = openTicketStore(v1);
    try {
      assert.equal(store.db.prepare('PRAGMA user_version').get().user_version, 3);
      assert.equal(store.db.prepare('PRAGMA journal_mode').get().journal_mode, 'wal');
      assert.ok(store.db.prepare('PRAGMA table_info(tickets)').all().some((c) => c.name === 'idempotency_key'));
      assert.ok(store.db.prepare('PRAGMA table_info(tickets)').all().some((c) => c.name === 'refund_incident'));
      assert.equal(store.db.prepare("SELECT value FROM meta WHERE key = 'hmac_secret'").get().value, 'ab'.repeat(32));
      const t = await store.issueTicket({ eventId: 'orbit04-ep1', teamSize: 2, paidAmount: 1, idempotencyKey: 'mig' });
      assert.equal((await store.issueTicket({ eventId: 'orbit04-ep1', teamSize: 2, paidAmount: 1, idempotencyKey: 'mig' })).idempotentReplay, true);
      assert.match(t.code, CODE_RE);
    } finally { store.close(); }
    // 다시 열어도 그대로 버전 3
    const again = openTicketStore(v1);
    assert.equal(again.db.prepare('PRAGMA user_version').get().user_version, 3);
    again.close();
  });
});

test('GA7: 다른 프로세스가 잠깐 잠근 파일(SQLITE_BUSY)도 기동 때 짧게 다시 시도해 연다', async () => {
  await withTempDir(async (dir) => {
    const file = path.join(dir, 'locked.sqlite');
    const db = new DatabaseSync(file);
    db.exec(V1_SQL);
    db.close();
    const holder = spawn(process.execPath, ['-e', `
      const { DatabaseSync } = require('node:sqlite');
      const db = new DatabaseSync(process.argv[1]);
      db.exec('BEGIN EXCLUSIVE');
      db.prepare('SELECT COUNT(*) FROM tickets').get();
      process.stdout.write('locked\\n');
      setTimeout(() => { db.exec('COMMIT'); db.close(); process.stdout.write('released\\n'); }, 150);
    `, file], { stdio: ['ignore', 'pipe', 'inherit'] });
    let out = '';
    const exited = new Promise((resolve) => holder.on('exit', resolve));
    await new Promise((resolve, reject) => {
      holder.stdout.on('data', (c) => { out += c; if (out.includes('locked')) resolve(); });
      holder.on('exit', () => reject(new Error(`잠금 프로세스가 먼저 끝났습니다: ${out}`)));
    });
    const startedAt = Date.now();
    const store = openTicketStore(file);
    try {
      assert.ok(Date.now() - startedAt >= 50, '잠금이 풀릴 때까지 기다렸다');
      assert.equal(store.db.prepare('PRAGMA user_version').get().user_version, 3);
    } finally { store.close(); }
    await exited;
  });
});

// ───────────── r2 재검수: GA1 · GA2 · GA4 · GA5 · A3 ─────────────

const sha256 = (v) => createHash('sha256').update(v).digest('hex');
const diskHas = (dir, needle) => readdirSync(dir).filter((name) => readFileSync(path.join(dir, name)).includes(Buffer.from(needle)));

test('GA1: 멱등성 키는 HMAC 해시로만 저장하고, 본 파일 · WAL · SHM 어디에도 원문이 없다', async () => {
  await withTempDir(async (dir) => {
    const file = path.join(dir, 'ticket-revisit.sqlite');
    const store = openTicketStore(file);
    const raw = '010-9999-8888';
    try {
      const t = await store.issueTicket({ eventId: 'orbit04-ep1', teamSize: 2, paidAmount: 70_000, revisitChoice: 'first_event', idempotencyKey: raw });
      assert.equal(t.issued, true);
      const secret = Buffer.from(store.db.prepare("SELECT value FROM meta WHERE key = 'hmac_secret'").get().value, 'hex');
      const stored = store.db.prepare('SELECT idempotency_key AS k FROM tickets').get().k;
      assert.equal(stored, createHmac('sha256', secret).update(`idem:${raw}`).digest('hex'));
      assert.equal((await store.issueTicket({ eventId: 'orbit04-ep1', teamSize: 2, paidAmount: 70_000, revisitChoice: 'first_event', idempotencyKey: raw })).idempotentReplay, true);
      // 열려 있는 동안(WAL · SHM 존재)에도, 닫은 뒤에도 원문 0바이트
      assert.ok(readdirSync(dir).some((n) => n.endsWith('-wal')), 'WAL 파일까지 검사한다');
      assert.deepEqual(diskHas(dir, raw), []);
      assert.deepEqual(diskHas(dir, '01099998888'), []);
    } finally { store.close(); }
    assert.deepEqual(diskHas(dir, raw), []);
  });
});

test('GA1: 버전 2 파일의 원문 멱등성 키는 버전 3으로 올릴 때 해시로 바뀌고 재시도도 그대로 알아본다', async () => {
  await withTempDir(async (dir) => {
    const file = path.join(dir, 'v2.sqlite');
    const db = new DatabaseSync(file);
    db.exec(V1_SQL.replace('checked_in_at_ms INTEGER', 'checked_in_at_ms INTEGER, idempotency_key TEXT UNIQUE').replace('PRAGMA user_version = 1;', 'PRAGMA user_version = 2;'));
    const secret = Buffer.from('ab'.repeat(32), 'hex');
    const code = makeTicketCode(secret);
    db.prepare(`INSERT INTO tickets (event_id, code_hash, code_prefix, team_size, paid_amount, status, prior_ticket_id, revisit_status, created_at_ms, idempotency_key)
      VALUES ('orbit04-ep1', ?, ?, 2, 70000, 'issued', NULL, 'first_event', 1, 'legacy-raw-key-777')`).run(sha256(code), code.slice(0, 7));
    db.close();
    const store = openTicketStore(file);
    try {
      assert.equal(store.db.prepare('PRAGMA user_version').get().user_version, 3);
      assert.equal(store.db.prepare('SELECT idempotency_key AS k FROM tickets').get().k, createHmac('sha256', secret).update('idem:legacy-raw-key-777').digest('hex'));
      const r = await store.issueTicket({ eventId: 'orbit04-ep1', teamSize: 2, paidAmount: 70_000, revisitChoice: 'first_event', idempotencyKey: 'legacy-raw-key-777' });
      assert.equal(r.idempotentReplay, true);
      assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM tickets').get().n, 1);
      store.db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    } finally { store.close(); }
    assert.deepEqual(diskHas(dir, 'legacy-raw-key-777'), []);
  });
});

test('GA2: 같은 멱등성 키라도 revisitStatus · priorTicketId가 다르면 409 idempotency_conflict', async () => {
  const store = openTicketStore(null);
  const count = () => store.db.prepare('SELECT COUNT(*) AS n FROM tickets').get().n;
  try {
    const base = { teamSize: 2, paidAmount: 70_000 };
    const p1 = await store.issueTicket({ ...base, eventId: 'orbit04-ep1', revisitChoice: 'first_event' });
    const p2 = await store.issueTicket({ ...base, eventId: 'orbit04-ep1', revisitChoice: 'first_event' });
    await store.checkInTicket({ code: p1.code, eventId: 'orbit04-ep1' });
    await store.checkInTicket({ code: p2.code, eventId: 'orbit04-ep1' });

    // 재방문 대조 방식이 다르면 충돌
    const none = { ...base, eventId: 'orbit04-ep2', revisitChoice: 'no_prior_visit', idempotencyKey: 'ga2-a' };
    await store.issueTicket(none);
    for (const choice of ['first_event', 'unknown_unpresented']) {
      await rejectsWith(store.issueTicket({ ...none, revisitChoice: choice }), 409, 'idempotency_conflict');
    }
    await rejectsWith(store.issueTicket({ ...base, eventId: 'orbit04-ep2', priorCode: p1.code, idempotencyKey: 'ga2-a' }), 409, 'idempotency_conflict');

    // 근거 티켓(priorTicketId)이 다르면 충돌, 같은 근거면 재생
    const rev = { ...base, eventId: 'orbit04-ep2', priorCode: p1.code, idempotencyKey: 'ga2-b' };
    await store.issueTicket(rev);
    await rejectsWith(store.issueTicket({ ...rev, priorCode: p2.code }), 409, 'idempotency_conflict');
    await rejectsWith(store.issueTicket({ ...rev, priorCode: undefined, revisitChoice: 'no_prior_visit' }), 409, 'idempotency_conflict');
    // 체크섬은 맞지만 발급 기록에 없는 이전 코드도 충돌
    const secret = Buffer.from(store.db.prepare("SELECT value FROM meta WHERE key = 'hmac_secret'").get().value, 'hex');
    await rejectsWith(store.issueTicket({ ...rev, priorCode: makeTicketCode(secret) }), 409, 'idempotency_conflict');
    const replay = await store.issueTicket({ ...rev, priorCode: p1.code.toLowerCase() });
    assert.equal(replay.idempotentReplay, true);
    assert.equal(replay.revisitStatus, 'confirmed_revisit');
    assert.equal(count(), 4);
    // p2는 충돌한 요청에 쓰이지 않았으므로 다른 키로 정상 대조된다
    assert.equal((await store.issueTicket({ ...base, eventId: 'orbit04-ep2', priorCode: p2.code, idempotencyKey: 'ga2-c' })).revisitStatus, 'confirmed_revisit');
  } finally { store.close(); }
});

test('GA5: 환불 사유(일반 / 주최 측 안전 중단)를 refund_incident 0/1로 영구 기록하고 요약에서 나눠 센다', async () => {
  await withTempDir(async (dir) => {
    const file = path.join(dir, 'ticket-revisit.sqlite');
    let normal; let incident;
    {
      const store = openTicketStore(file);
      normal = await store.issueTicket({ eventId: 'orbit04-ep1', teamSize: 2, paidAmount: 70_000 });
      incident = await store.issueTicket({ eventId: 'orbit04-ep1', teamSize: 2, paidAmount: 70_000 });
      assert.equal((await store.markRefunded({ code: normal.code, eventId: 'orbit04-ep1', forceIncident: false })).incident, false);
      assert.equal((await store.markRefunded({ code: incident.code, eventId: 'orbit04-ep1', forceIncident: true })).incident, true);
      store.close();
    }
    // 다시 열어도(재기동) 사유가 남는다
    const store = openTicketStore(file);
    try {
      const flag = (code) => store.db.prepare('SELECT status, refund_incident AS f FROM tickets WHERE code_hash = ?').get(sha256(code));
      assert.deepEqual({ ...flag(normal.code) }, { status: 'refunded', f: 0 });
      assert.deepEqual({ ...flag(incident.code) }, { status: 'refunded', f: 1 });
      const s = await store.summarizeEvent('orbit04-ep1');
      assert.equal(s.refundedCount, 2);
      assert.equal(s.normalRefundCount, 1);
      assert.equal(s.incidentRefundCount, 1);
      // 발급 상태 티켓은 0, CHECK 제약이 0/1 외 값을 막는다
      const fresh = await store.issueTicket({ eventId: 'orbit04-ep1', teamSize: 2, paidAmount: 70_000 });
      assert.equal(flag(fresh.code).f, 0);
      assert.throws(() => store.db.prepare('UPDATE tickets SET refund_incident = 2 WHERE code_hash = ?').run(sha256(fresh.code)), /CHECK constraint failed/);
    } finally { store.close(); }
  });
});

test('GA4: 실제 티켓 2건(1차 체크인 + 2차 재방문 연결)이 있는 버전 1 파일을 올려도 티켓 · 재방문 연결이 그대로 남고 체크인 · 요약이 동작한다', async () => {
  await withTempDir(async (dir) => {
    const file = path.join(dir, 'v1-rows.sqlite');
    const secret = Buffer.from('ab'.repeat(32), 'hex');
    const c1 = makeTicketCode(secret);
    const c2 = makeTicketCode(secret);
    const db = new DatabaseSync(file);
    db.exec(V1_SQL);
    db.prepare(`INSERT INTO tickets (id, event_id, code_hash, code_prefix, team_size, paid_amount, status, prior_ticket_id, revisit_status, created_at_ms, checked_in_at_ms)
      VALUES (1, 'orbit04-ep1', ?, ?, 3, 105000, 'checked_in', NULL, 'first_event', 1000, 2000)`).run(sha256(c1), c1.slice(0, 7));
    db.prepare(`INSERT INTO tickets (id, event_id, code_hash, code_prefix, team_size, paid_amount, status, prior_ticket_id, revisit_status, created_at_ms, checked_in_at_ms)
      VALUES (2, 'orbit04-ep2', ?, ?, 2, 70000, 'issued', 1, 'confirmed_revisit', 3000, NULL)`).run(sha256(c2), c2.slice(0, 7));
    const before = db.prepare('SELECT * FROM tickets ORDER BY id').all().map((r) => ({ ...r }));
    db.close();

    const store = openTicketStore(file);
    try {
      assert.equal(store.db.prepare('PRAGMA user_version').get().user_version, 3);
      const after = store.db.prepare('SELECT * FROM tickets ORDER BY id').all().map((r) => ({ ...r }));
      assert.deepEqual(after, before.map((r) => ({ ...r, idempotency_key: null, refund_incident: 0 })), '기존 행 · 재방문 연결 100% 보존');
      // 1차 행사 요약은 그대로
      const s1 = await store.summarizeEvent('orbit04-ep1');
      assert.equal(s1.checkedInCount, 1);
      assert.equal(s1.firstEventCount, 1);
      // 옛 코드(같은 비밀키)로 2차 체크인
      const r = await store.checkInTicket({ code: c2.toLowerCase(), eventId: 'orbit04-ep2' });
      assert.equal(r.revisitStatus, 'confirmed_revisit');
      const s2 = await store.summarizeEvent('orbit04-ep2');
      assert.equal(s2.confirmedRevisitCount, 1);
      assert.equal(s2.revisitVerdict, 'confirmed_revisit');
      // 이미 연결된 1차 코드는 여전히 다른 재방문에 쓸 수 없다
      await rejectsWith(store.issueTicket({ eventId: 'orbit04-ep3', teamSize: 2, paidAmount: 1, priorCode: c1 }), 409, 'prior_code_already_matched');
      await rejectsWith(store.checkInTicket({ code: c1, eventId: 'orbit04-ep1' }), 409, 'already_checked_in');
    } finally { store.close(); }
  });
});

test('A3 · GA6: 같은 멱등성 키 재시도는 미사용 티켓의 코드를 회전(옛 코드 무효)하고, 쓴 뒤에는 코드를 주지 않는다', async () => {
  await withTempDir(async (dir) => {
    const store = openTicketStore(path.join(dir, 'ticket-revisit.sqlite'));
    const count = () => store.db.prepare('SELECT COUNT(*) AS n FROM tickets').get().n;
    const seen = [];
    try {
      const body = { eventId: 'orbit04-ep1', teamSize: 2, paidAmount: 70_000, revisitChoice: 'first_event', idempotencyKey: 'a3-retry' };
      const first = await store.issueTicket(body);
      const c1 = first.code;
      assert.equal(first.issued, true);
      const retry = await store.issueTicket(body);
      const c2 = retry.code;
      assert.equal(retry.issued, false);
      assert.equal(retry.idempotentReplay, true);
      assert.equal(retry.codeRotated, true);
      assert.match(c2, CODE_RE);
      assert.notEqual(c2, c1);
      assert.equal(retry.codePrefix, c2.slice(0, 7));
      seen.push(c1, c2);
      assert.equal(count(), 1, '행은 여전히 1건');
      const row = store.db.prepare('SELECT code_hash, code_prefix FROM tickets').get();
      assert.equal(row.code_hash, sha256(c2));
      assert.equal(row.code_prefix, c2.slice(0, 7));

      await rejectsWith(store.checkInTicket({ code: c1, eventId: 'orbit04-ep1' }), 404, 'ticket_not_found');
      assert.equal((await store.checkInTicket({ code: c2, eventId: 'orbit04-ep1' })).checkedIn, true);

      const afterUse = await store.issueTicket(body);
      assert.equal(afterUse.idempotentReplay, true);
      assert.equal(afterUse.codeRotated, false);
      assert.equal(afterUse.code, null);
      assert.equal(afterUse.status, 'checked_in');
      assert.equal(count(), 1);
      await rejectsWith(store.checkInTicket({ code: c2, eventId: 'orbit04-ep1' }), 409, 'already_checked_in');

      // 환불된 티켓도 회전하지 않는다
      const rb = { ...body, idempotencyKey: 'a3-refund' };
      const r1 = await store.issueTicket(rb);
      await store.markRefunded({ code: r1.code, eventId: 'orbit04-ep1' });
      const r2 = await store.issueTicket(rb);
      assert.deepEqual([r2.codeRotated, r2.code, r2.status], [false, null, 'refunded']);
      store.db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    } finally { store.close(); }
    // 디스크 어디에도 원문 코드(옛 코드 · 새 코드)가 없다
    for (const name of readdirSync(dir)) {
      const bytes = readFileSync(path.join(dir, name));
      assert.equal(seen.length, 2);
      for (const needle of [...seen, 'a3-retry']) assert.equal(bytes.includes(Buffer.from(needle)), false, `${name}: ${needle}`);
    }
  });
});
