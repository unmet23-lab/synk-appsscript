// EXPERIENCE 가견적 · 팝업 사전 알림(experiences/exp-booking)과 인쇄 키트 자동 시험.
// 실행: node --test tests/exp-booking.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import { performance } from 'node:perf_hooks';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  calculateTeamTalkQuote, calculateOrbitPopupQuote, buildInquiryDraft, splitIntoGroups, headsetPlan, QuoteError, WAITLIST_MESSAGES,
} from '../experiences/exp-booking/src/quote-engine.mjs';
import {
  createBookingServer, BODY_LIMIT_BYTES, parseArgs, withBusyRetry, WAITLIST_NOTICE, WAITLIST_RETENTION_MS,
} from '../experiences/exp-booking/server.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const KIT = path.join(ROOT, 'docs', '오리진', 'EXPERIENCE', '키트');
const PROPOSAL = readFileSync(path.join(KIT, '기업_반나절_소개서.html'), 'utf8');
const PRINT_PACK = readFileSync(path.join(KIT, '현장_인쇄팩.html'), 'utf8');

// ───────────── 도우미 ─────────────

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

function request(port, { method = 'GET', path: urlPath = '/', body, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: urlPath, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const buffer = Buffer.concat(chunks);
        const text = buffer.toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch { /* 정적 파일 */ }
        resolve({ status: res.statusCode, headers: res.headers, text, json, size: buffer.length });
      });
    });
    req.on('error', reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}

function send(port, method, urlPath, payload) {
  const body = JSON.stringify(payload);
  return request(port, {
    method, path: urlPath, body,
    headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
  });
}

function withTempDir(fn) {
  const dir = mkdtempSync(path.join(tmpdir(), 'exp-booking-'));
  return Promise.resolve()
    .then(() => fn(dir, path.join(dir, 'booking-store.sqlite')))
    .finally(() => rmSync(dir, { recursive: true, force: true }));
}

const WAIT_OK = Object.freeze({ teamSize: 3, ageOver14: 'yes', consentOnce: true });
const DAY_MS = 24 * 60 * 60 * 1000;

const visible = (html) => html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ');

// ───────────── 기업 반나절 견적 ─────────────

test('세 조 분배와 헤드셋 대여 대수가 설계서 1절 표와 같다', () => {
  assert.deepEqual(splitIntoGroups(12), [4, 4, 4]);
  assert.deepEqual(splitIntoGroups(13), [5, 4, 4]);
  assert.deepEqual(splitIntoGroups(14), [5, 5, 4]);
  assert.deepEqual(splitIntoGroups(20), [7, 7, 6]);
  assert.deepEqual(splitIntoGroups(30), [10, 10, 10]);
  const expected = { 12: [4, 5], 13: [6, 7], 14: [6, 7], 15: [6, 7], 20: [8, 9], 30: [10, 12] };
  for (const [n, [operating, rent]] of Object.entries(expected)) {
    const plan = headsetPlan(Number(n));
    assert.equal(plan.operating, operating, `${n}명 운영 대수`);
    assert.equal(plan.rentUnits, rent, `${n}명 대여 대수`);
  }
});

test('보수 상한 원가의 영업이익과 마진율이 설계서 5절과 1원 단위로 같다', () => {
  const table = {
    12: { supply: 1_000_000, headset: 205_000, total: 928_000, profit: 72_000, margin: 7.2, prep: 27.5 },
    14: { supply: 1_120_000, headset: 275_000, total: 1_006_000, profit: 114_000, margin: 10.2, prep: 24.6 },
    15: { supply: 1_200_000, headset: 275_000, total: 1_010_000, profit: 190_000, margin: 15.8, prep: 22.9 },
    20: { supply: 1_600_000, headset: 345_000, total: 1_100_000, profit: 500_000, margin: 31.3, prep: 17.2 },
    30: { supply: 2_400_000, headset: 450_000, total: 1_270_000, profit: 1_130_000, margin: 47.1, prep: 12.5 },
  };
  for (const [n, row] of Object.entries(table)) {
    const q = calculateTeamTalkQuote({ headcount: Number(n), pricingBasis: 'conservative' });
    assert.equal(q.pricing.programSupply, row.supply, `${n}명 공급가`);
    assert.equal(q.internalEconomics.headsetCost, row.headset, `${n}명 헤드셋`);
    assert.equal(q.internalEconomics.totalCost, row.total, `${n}명 총원가`);
    assert.equal(q.internalEconomics.profit, row.profit, `${n}명 영업이익`);
    assert.equal(q.internalEconomics.marginPct, row.margin, `${n}명 마진율`);
    assert.equal(q.internalEconomics.prepRatioPct, row.prep, `${n}명 준비 비중`);
    assert.equal(q.internalEconomics.prepCapPassed, true);
  }
});

test('12-15 실측 원가의 영업이익이 설계서 5절과 같다(12명 +84,500 · 15명 +207,500 · 30명 +1,190,000)', () => {
  const expect = { 12: [84_500, 8.5, 192_500], 15: [207_500, 17.3, 257_500], 30: [1_190_000, 49.6, 390_000] };
  for (const [n, [profit, margin, headset]] of Object.entries(expect)) {
    const e = calculateTeamTalkQuote({ headcount: Number(n), pricingBasis: 'actual' }).internalEconomics;
    assert.equal(e.profit, profit, `${n}명 실측 이익`);
    assert.equal(e.marginPct, margin, `${n}명 실측 마진율`);
    assert.equal(e.headsetCost, headset, `${n}명 실측 대여비(10대 이상 배송 무료)`);
  }
  // 14명 실측도 계산식대로: 7대 × 32,500 + 배송 30,000
  assert.equal(calculateTeamTalkQuote({ headcount: 14, pricingBasis: 'actual' }).internalEconomics.profit, 131_500);
});

test('준비 · 수습 40% 중단 상한을 판정하고 12~30명 전 구간이 통과한다', () => {
  for (let n = 12; n <= 30; n += 1) {
    const e = calculateTeamTalkQuote({ headcount: n }).internalEconomics;
    assert.equal(e.prepCapPassed, e.prepCost / Math.max(1_000_000, n * 80_000) <= 0.4);
    assert.ok(e.prepRatioPct <= 40, `${n}명 준비 비중 ${e.prepRatioPct}%`);
  }
});

test('대관 · 지역 옵션은 별도 항목이고 부가세는 프로그램비에만 붙는다', () => {
  const fees = { onsite: 0, gongchae: 300_000, yourspace: 400_000, alligreen: 150_000 };
  for (const [venue, fee] of Object.entries(fees)) {
    const q = calculateTeamTalkQuote({ headcount: 20, venue });
    assert.equal(q.pricing.venueFee, fee);
    assert.equal(q.pricing.vat, 160_000);
    assert.equal(q.pricing.estimateMin, 1_600_000 + 160_000 + fee);
    assert.equal(q.internalEconomics.totalCost, 1_100_000, '대관료는 원가 손익에 섞지 않는다');
  }
  const outside = calculateTeamTalkQuote({ headcount: 12, region: 'outside' });
  assert.equal(outside.pricing.travelMin, 150_000);
  assert.equal(outside.pricing.travelMax, 300_000);
  assert.equal(outside.pricing.minimumApplied, true);
  assert.equal(calculateTeamTalkQuote({ headcount: 13 }).pricing.programSupply, 1_040_000);
});

test('인원 범위 밖과 모르는 값은 400 오류다', () => {
  for (const bad of [11, 31, 12.5, '20', null]) {
    assert.throws(() => calculateTeamTalkQuote({ headcount: bad }), (e) => e instanceof QuoteError && e.status === 400);
  }
  assert.throws(() => calculateTeamTalkQuote({ headcount: 20, venue: 'moon' }), (e) => e.status === 400);
  assert.throws(() => calculateTeamTalkQuote({ headcount: 20, pricingBasis: 'cheap' }), (e) => e.status === 400);
  assert.throws(() => calculateTeamTalkQuote({ headcount: 20, extra: 1 }), (e) => e.code === 'unknown_field');
});

test('GA7: toString이 없는 객체 값도 500이 아니라 400 invalid_<칸>이다', () => {
  const poison = { toString: null };
  assert.throws(() => calculateTeamTalkQuote({ headcount: 20, venue: poison }), (e) => e instanceof QuoteError && e.status === 400 && e.code === 'invalid_venue');
  assert.throws(() => calculateTeamTalkQuote({ headcount: 20, region: Object.create(null) }), (e) => e.status === 400 && e.code === 'invalid_region');
  assert.throws(() => calculateOrbitPopupQuote({ rental: poison }), (e) => e.status === 400 && e.code === 'invalid_rental');
  assert.throws(() => calculateTeamTalkQuote({ headcount: 20, venue: [1] }), (e) => e.status === 400 && /object/.test(e.message));
});

test('GA12: 서울 대관(공채 · 유어스페이스 · 올리그린)과 수도권 외 조합은 400 invalid_region_for_venue', () => {
  for (const venue of ['gongchae', 'yourspace', 'alligreen']) {
    assert.throws(
      () => calculateTeamTalkQuote({ headcount: 20, venue, region: 'outside' }),
      (e) => e instanceof QuoteError && e.status === 400 && e.code === 'invalid_region_for_venue'
        && e.message === '서울 대관 옵션을 선택한 경우 지역은 수도권으로 고정됩니다.',
      venue,
    );
    assert.equal(calculateTeamTalkQuote({ headcount: 20, venue, region: 'metro' }).input.region, 'metro');
  }
  assert.equal(calculateTeamTalkQuote({ headcount: 20, venue: 'onsite', region: 'outside' }).pricing.travelMax, 300_000);
});

test('문의 초안은 회사명과 희망일, 금액을 담은 한국어 문장이다', () => {
  const q = calculateTeamTalkQuote({ headcount: 14, venue: 'gongchae', region: 'metro' });
  const draft = buildInquiryDraft(q, { company: '가나다 주식회사', date: '1월 셋째 주' });
  assert.match(draft, /회사명: 가나다 주식회사/);
  assert.match(draft, /희망일: 1월 셋째 주/);
  assert.match(draft, /참가 인원: 14명/);
  assert.match(draft, /1,120,000원/);
  assert.match(draft, /대관료\(장소 실비 별도\): 300,000원/);
  const outside = buildInquiryDraft(calculateTeamTalkQuote({ headcount: 14, venue: 'onsite', region: 'outside' }));
  assert.match(outside, /150,000원 ~ 300,000원 협의/);
  assert.match(buildInquiryDraft(calculateTeamTalkQuote({ headcount: 12 })), /최소 진행비 적용/);
});

// ───────────── 팝업 손익 ─────────────

test('팝업 보수안은 고정비 3,230,000원 · 손익분기 109명, 60% -382,335원 · 80% +566,887원', () => {
  const base = { venue: 'conservative', rental: 'conservative', ticketPrice: 35_000 };
  const q60 = calculateOrbitPopupQuote({ ...base, expectedGuests: 96 });
  assert.equal(q60.fixedCost, 3_230_000);
  assert.equal(q60.variablePerGuest, 2_155);
  assert.equal(q60.breakEvenGuests, 109);
  assert.equal(q60.breakEvenRatePct, 68.1);
  assert.equal(q60.profit, -382_335);
  assert.equal(q60.salesRatePct, 60);
  assert.equal(calculateOrbitPopupQuote({ ...base, expectedGuests: 128 }).profit, 566_887);
  assert.equal(calculateOrbitPopupQuote({ ...base, expectedGuests: 0 }).profit, -3_230_000);
});

test('팝업 실측(공채 + 포인트렌탈)은 고정비 2,875,000원 · 손익분기 97명(60.6%)', () => {
  const q = calculateOrbitPopupQuote({ venue: 'gongchae', rental: 'actual', ticketPrice: 35_000, expectedGuests: 96 });
  assert.equal(q.fixedCost, 2_875_000);
  assert.equal(q.breakEvenGuests, 97);
  assert.equal(q.breakEvenRatePct, 60.6);
  assert.equal(q.profit, -27_335);
  assert.equal(calculateOrbitPopupQuote({ venue: 'gongchae', rental: 'actual', expectedGuests: 128 }).profit, 921_887);
  const discount = calculateOrbitPopupQuote({ venue: 'gongchae', rental: 'actual_discount' });
  assert.equal(discount.fixedCost, 2_810_000);
  assert.equal(discount.breakEvenGuests, 95);
  const ys = calculateOrbitPopupQuote({ venue: 'yourspace', rental: 'actual' });
  assert.equal(ys.fixedCost, 3_075_000);
  assert.equal(ys.breakEvenGuests, 104);
  assert.equal(ys.breakEvenRatePct, 65);
});

test('팝업 9일 전 취소 판단선과 입력 검증', () => {
  const low = calculateOrbitPopupQuote({ expectedGuests: 40 });
  assert.equal(low.cancelRule.decisionDaysBefore, 9);
  assert.equal(low.cancelRule.venueFullRefundDaysBefore, 8);
  assert.equal(low.cancelRule.minimumGuests, 48);
  assert.equal(low.cancelRule.belowMinimum, true);
  assert.equal(calculateOrbitPopupQuote({ expectedGuests: 48 }).cancelRule.belowMinimum, false);
  const q30 = calculateOrbitPopupQuote({ ticketPrice: 30_000, expectedGuests: 96 });
  assert.equal(q30.variablePerGuest, 1_990);
  for (const bad of [{ expectedGuests: 161 }, { expectedGuests: -1 }, { ticketPrice: 40_000 }, { rental: 'free' }, { venue: 'x' }, { other: 1 }]) {
    assert.throws(() => calculateOrbitPopupQuote(bad), (e) => e.status === 400);
  }
});

// ───────────── API ─────────────

test('견적 API는 계산 결과를 돌려주고 허용 키 밖의 항목은 400으로 막는다', async () => {
  await withServer(async ({ port }) => {
    const ok = await send(port, 'POST', '/api/quote/team-talk', { headcount: 30, pricingBasis: 'actual' });
    assert.equal(ok.status, 200);
    assert.equal(ok.json.internalEconomics.profit, 1_190_000);
    const extra = await send(port, 'POST', '/api/quote/team-talk', { headcount: 20, email: 'a@b.co' });
    assert.equal(extra.status, 400);
    assert.equal(extra.json.error, 'unknown_field');
    const range = await send(port, 'POST', '/api/quote/team-talk', { headcount: 40 });
    assert.equal(range.status, 400);
    const orbit = await send(port, 'POST', '/api/quote/orbit04', { venue: 'gongchae', rental: 'actual', expectedGuests: 96 });
    assert.equal(orbit.status, 200);
    assert.equal(orbit.json.breakEvenGuests, 97);
    const orbitBad = await send(port, 'POST', '/api/quote/orbit04', { phone: '010' });
    assert.equal(orbitBad.status, 400);
    const method = await request(port, { path: '/api/quote/team-talk' });
    assert.equal(method.status, 405);
    const broken = await request(port, { method: 'POST', path: '/api/quote/team-talk', body: '{nope', headers: { 'Content-Type': 'application/json' } });
    assert.equal(broken.status, 400);
  });
});

test('견적 API도 객체 값 400(GA7)과 대관 + 수도권 외 400(GA12)을 그대로 돌려준다', async () => {
  await withServer(async ({ port }) => {
    const poison = await send(port, 'POST', '/api/quote/team-talk', { headcount: 20, venue: { toString: null } });
    assert.equal(poison.status, 400);
    assert.equal(poison.json.error, 'invalid_venue');
    const combo = await send(port, 'POST', '/api/quote/team-talk', { headcount: 20, venue: 'gongchae', region: 'outside' });
    assert.equal(combo.status, 400);
    assert.equal(combo.json.error, 'invalid_region_for_venue');
  });
});

test('사전 알림: 만 14세 미만은 403으로 막고 저장하지 않는다', async () => {
  await withServer(async ({ port, server }) => {
    const res = await send(port, 'POST', '/api/waitlist/orbit04', { email: 'kid@example.com', teamSize: 3, ageOver14: 'no', consentOnce: true });
    assert.equal(res.status, 403);
    assert.equal(res.json.message, WAITLIST_MESSAGES.underAge);
    assert.equal(res.json.message, '만 14세 미만은 법정대리인 동의 없이 사전 알림을 신청할 수 없습니다. 보호자 동반 현장 안내를 확인해 주세요.');
    assert.equal((await server.store.summary()).totalCount, 0);
  });
});

test('사전 알림: 파기 동의가 없으면 400, 금지 식별자와 모르는 키도 400', async () => {
  await withServer(async ({ port, server }) => {
    const base = { email: 'a@example.com', teamSize: 2, ageOver14: 'yes', consentOnce: true };
    const noConsent = await send(port, 'POST', '/api/waitlist/orbit04', { ...base, consentOnce: false });
    assert.equal(noConsent.status, 400);
    assert.equal(noConsent.json.message, WAITLIST_MESSAGES.noConsent);
    assert.equal(WAITLIST_MESSAGES.noConsent, '사전 검증판 익명 수요 집계 안내 확인에 동의해 주세요.');
    const stringConsent = await send(port, 'POST', '/api/waitlist/orbit04', { ...base, consentOnce: 'true' });
    assert.equal(stringConsent.status, 400);
    for (const key of ['name', 'phone', 'birth', 'address']) {
      const res = await send(port, 'POST', '/api/waitlist/orbit04', { ...base, [key]: 'x' });
      assert.equal(res.status, 400, key);
      assert.equal(res.json.error, 'forbidden_field', key);
    }
    const unknown = await send(port, 'POST', '/api/waitlist/orbit04', { ...base, memo: 'x' });
    assert.equal(unknown.json.error, 'unknown_field');
    for (const bad of [{ teamSize: 5 }, { teamSize: '3' }, { email: 'not-an-email' }, { ageOver14: true }]) {
      const res = await send(port, 'POST', '/api/waitlist/orbit04', { ...base, ...bad });
      assert.equal(res.status, 400, JSON.stringify(bad));
    }
    assert.equal((await server.store.summary()).totalCount, 0);
  });
});

test('GA6: 로컬 파트의 연속 · 시작 · 끝 마침표는 400 invalid_email', async () => {
  await withServer(async ({ port, server }) => {
    for (const email of ['a..b@example.com', '.user@example.com', 'user.@example.com']) {
      const res = await send(port, 'POST', '/api/waitlist/orbit04', { ...WAIT_OK, email });
      assert.equal(res.status, 400, email);
      assert.equal(res.json.error, 'invalid_email', email);
    }
    const ok = await send(port, 'POST', '/api/waitlist/orbit04', { ...WAIT_OK, email: 'first.last@example.com' });
    assert.equal(ok.status, 200);
    assert.equal((await server.store.summary()).totalCount, 1);
  });
});

test('GA1 · GA2 · GA3: 이메일은 저장하지 않고 인원별 수요만 센다(같은 이메일도 409 없이 따로 집계)', async () => {
  const start = Date.UTC(2026, 11, 15, 3, 0, 0);
  await withServer(async ({ port }) => {
    const first = await send(port, 'POST', '/api/waitlist/orbit04', { ...WAIT_OK, email: '  Orbit.Fan@Example.COM ', teamSize: 4 });
    assert.equal(first.status, 200);
    assert.equal(first.json.ok, true);
    assert.equal(first.json.saved, true);
    assert.equal(first.json.emailStored, false);
    assert.equal(first.json.teamSize, 4);
    assert.match(first.json.cancelToken, /^[0-9a-f-]{36}$/);
    assert.equal(first.json.expiresAt, new Date(start + 10 * DAY_MS).toISOString());
    assert.equal(first.json.notice, WAITLIST_NOTICE);
    assert.equal(first.json.notice, '사전 검증판에서는 이메일을 서버에 저장하지 않고 인원별 희망 수요만 익명 집계합니다(10일 뒤 자동 삭제). 정식 알림 접수는 이메일 본인 확인 기능을 연 뒤 새로 받습니다.');
    assert.equal('unsubscribeToken' in first.json, false);
    assert.equal(/orbit\.fan/i.test(first.text), false, '응답에 이메일을 되돌려 주지 않는다');
    // 같은 이메일이 다시 와도 누구의 신청 여부도 드러나지 않는다(409 없음).
    const again = await send(port, 'POST', '/api/waitlist/orbit04', { ...WAIT_OK, email: 'orbit.fan@example.com', teamSize: 2 });
    assert.equal(again.status, 200);
    assert.notEqual(again.json.cancelToken, first.json.cancelToken);
    const summary = await request(port, { path: '/api/waitlist/orbit04/summary' });
    assert.equal(summary.status, 200);
    assert.deepEqual(summary.json, { ok: true, totalCount: 2, byTeamSize: { '2': 1, '3': 0, '4': 1 } });
    assert.equal(/@|example/i.test(summary.text), false);
  }, { dataFile: null, now: () => start });
});

test('GA1 · GA5: 접수 뒤 SQLite 표와 디스크 바이트(본 파일 · WAL · SHM) 어디에도 이메일 원문이 없다', async () => {
  await withTempDir(async (dir, dataFile) => {
    const email = 'Zeta.Unique-Probe+orbit@Mail-Test.example';
    const needles = [email, email.toLowerCase(), 'zeta.unique-probe', 'mail-test.example'];
    const scanDisk = () => {
      for (const name of readdirSync(dir)) {
        const bytes = readFileSync(path.join(dir, name));
        for (const needle of needles) {
          assert.equal(bytes.includes(Buffer.from(needle, 'utf8')), false, `${name}에 ${needle}이 남았다`);
        }
      }
    };
    await withServer(async ({ port, server }) => {
      const res = await send(port, 'POST', '/api/waitlist/orbit04', { ...WAIT_OK, email });
      assert.equal(res.status, 200);
      assert.equal(res.json.emailStored, false);
      const db = server.store.db;
      const columns = db.prepare('PRAGMA table_info(waitlist_demand)').all().map((c) => c.name);
      assert.deepEqual(columns, ['id', 'team_size', 'cancel_token_hash', 'created_at_ms', 'expires_at_ms']);
      const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all().map((t) => t.name);
      assert.deepEqual(tables, ['waitlist_demand']);
      const rows = db.prepare('SELECT * FROM waitlist_demand').all();
      assert.equal(rows.length, 1);
      assert.equal(rows[0].team_size, 3);
      assert.equal(rows[0].expires_at_ms - rows[0].created_at_ms, WAITLIST_RETENTION_MS);
      assert.notEqual(rows[0].cancel_token_hash, res.json.cancelToken, '철회 번호는 해시로만 남긴다');
      assert.match(rows[0].cancel_token_hash, /^[0-9a-f]{64}$/);
      for (const value of Object.values(rows[0])) assert.equal(String(value).includes('@'), false);
      scanDisk();
    }, { dataFile });
    scanDisk();
  });
});

test('GA4: cancelToken 하나만으로 단일 DELETE가 지우고, 다시 지우면 404, email 키는 받지 않는다', async () => {
  await withServer(async ({ port, server }) => {
    const saved = await send(port, 'POST', '/api/waitlist/orbit04', { ...WAIT_OK, email: 'leave@example.com' });
    const token = saved.json.cancelToken;
    const wrong = await send(port, 'DELETE', '/api/waitlist/orbit04', { token: '00000000-0000-4000-8000-000000000000' });
    assert.equal(wrong.status, 404);
    assert.deepEqual([wrong.json.ok, wrong.json.error], [false, 'not_found']);
    assert.equal((await server.store.summary()).totalCount, 1);
    const badShape = await send(port, 'DELETE', '/api/waitlist/orbit04', { token: 'x' });
    assert.equal(badShape.status, 400);
    const withEmail = await send(port, 'DELETE', '/api/waitlist/orbit04', { email: 'leave@example.com', token });
    assert.equal(withEmail.status, 400);
    assert.equal(withEmail.json.error, 'unknown_field');
    assert.equal((await server.store.summary()).totalCount, 1);
    const ok = await send(port, 'DELETE', '/api/waitlist/orbit04', { token: token.toUpperCase() });
    assert.equal(ok.status, 200);
    assert.deepEqual(ok.json, { ok: true, deleted: true });
    assert.equal((await server.store.summary()).totalCount, 0);
    const again = await send(port, 'DELETE', '/api/waitlist/orbit04', { token });
    assert.equal(again.status, 404);
    assert.equal(again.json.error, 'not_found');
  });
});

test('GA5: 10일이 지나면 요약 · 새 접수 때 자동 삭제되고, 만료된 번호로는 지울 것이 없다(404)', async () => {
  let clock = Date.UTC(2026, 11, 15, 0, 0, 0);
  await withServer(async ({ port, server }) => {
    const a = await send(port, 'POST', '/api/waitlist/orbit04', { ...WAIT_OK, email: 'a@example.com', teamSize: 2 });
    clock += 3 * DAY_MS;
    const b = await send(port, 'POST', '/api/waitlist/orbit04', { ...WAIT_OK, email: 'b@example.com', teamSize: 4 });
    assert.equal(b.json.expiresAt, new Date(clock + 10 * DAY_MS).toISOString());
    const count = () => server.store.db.prepare('SELECT COUNT(*) AS n FROM waitlist_demand').get().n;

    clock = Date.UTC(2026, 11, 15) + 10 * DAY_MS - 1; // a 만료 1ms 전
    assert.equal((await request(port, { path: '/api/waitlist/orbit04/summary' })).json.totalCount, 2);

    clock += 1; // a 정확히 만료
    assert.equal(count(), 2);
    // 철회는 같은 트랜잭션에서 만료 행부터 지우므로 만료된 번호는 지울 것이 없고(404), 만료 행도 이때 사라진다.
    const expiredDelete = await send(port, 'DELETE', '/api/waitlist/orbit04', { token: a.json.cancelToken });
    assert.equal(expiredDelete.status, 404);
    assert.equal(count(), 1, '철회 요청이 만료 행을 함께 정리한다');
    const summary = await request(port, { path: '/api/waitlist/orbit04/summary' });
    assert.deepEqual(summary.json, { ok: true, totalCount: 1, byTeamSize: { '2': 0, '3': 0, '4': 1 } });
    assert.equal(count(), 1, '만료 행은 표에서 실제로 지워진다');

    clock += 3 * DAY_MS; // b도 만료. 새 접수가 먼저 정리한다.
    const c = await send(port, 'POST', '/api/waitlist/orbit04', { ...WAIT_OK, email: 'c@example.com', teamSize: 3 });
    assert.equal(c.status, 200);
    assert.equal(count(), 1);
    assert.deepEqual(server.store.db.prepare('SELECT team_size FROM waitlist_demand').all().map((r) => r.team_size), [3]);
  }, { dataFile: null, now: () => clock });
});

test('GA3: 주기 정리 타이머(purgeMs: 20)는 추가 HTTP 요청 없이도 10일 지난 행을 DB에서 지운다', async () => {
  let clock = Date.UTC(2026, 11, 15, 0, 0, 0);
  await withServer(async ({ port, server }) => {
    const count = () => server.store.db.prepare('SELECT COUNT(*) AS n FROM waitlist_demand').get().n;
    await send(port, 'POST', '/api/waitlist/orbit04', { ...WAIT_OK, email: 'a@example.com', teamSize: 2 });
    await send(port, 'POST', '/api/waitlist/orbit04', { ...WAIT_OK, email: 'b@example.com', teamSize: 4 });
    await new Promise((resolve) => setTimeout(resolve, 80));
    assert.equal(count(), 2, '만료 전에는 타이머가 지우지 않는다');

    clock += 10 * DAY_MS; // 이후 HTTP 요청은 보내지 않는다.
    const deadline = performance.now() + 2000;
    while (count() > 0 && performance.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.equal(count(), 0, '주기 정리 타이머만으로 만료 행이 지워진다');
  }, { dataFile: null, now: () => clock, purgeMs: 20 });
});

test('GA6: 2건 중 1건의 cancelToken으로 지우면 나머지 1건은 그대로 남는다', async () => {
  await withServer(async ({ port, server }) => {
    const a = await send(port, 'POST', '/api/waitlist/orbit04', { ...WAIT_OK, email: 'a@example.com', teamSize: 2 });
    const b = await send(port, 'POST', '/api/waitlist/orbit04', { ...WAIT_OK, email: 'b@example.com', teamSize: 4 });
    assert.deepEqual([a.status, b.status], [200, 200]);
    const del = await send(port, 'DELETE', '/api/waitlist/orbit04', { token: a.json.cancelToken });
    assert.equal(del.status, 200);
    const summary = await request(port, { path: '/api/waitlist/orbit04/summary' });
    assert.equal(summary.json.totalCount, 1);
    assert.deepEqual(summary.json.byTeamSize, { '2': 0, '3': 0, '4': 1 });
    const rows = server.store.db.prepare('SELECT team_size FROM waitlist_demand').all();
    assert.deepEqual(rows.map((r) => r.team_size), [4]);
    const again = await send(port, 'DELETE', '/api/waitlist/orbit04', { token: b.json.cancelToken });
    assert.equal(again.status, 200, '남은 1건은 자기 번호로 그대로 지울 수 있다');
  });
});

test('GA7: 만료 직후 DELETE 없이 요약만 불러도 만료 행을 지우고 totalCount 0을 돌려준다', async () => {
  let clock = Date.UTC(2026, 11, 15, 0, 0, 0);
  await withServer(async ({ port, server }) => {
    const count = () => server.store.db.prepare('SELECT COUNT(*) AS n FROM waitlist_demand').get().n;
    await send(port, 'POST', '/api/waitlist/orbit04', { ...WAIT_OK, email: 'a@example.com', teamSize: 2 });
    clock += WAITLIST_RETENTION_MS;
    assert.equal(count(), 1, '요약을 부르기 전에는 행이 남아 있다');
    const summary = await request(port, { path: '/api/waitlist/orbit04/summary' });
    assert.deepEqual(summary.json, { ok: true, totalCount: 0, byTeamSize: { '2': 0, '3': 0, '4': 0 } });
    assert.equal(count(), 0, '요약 경로가 만료 행을 실제로 지운다');
  }, { dataFile: null, now: () => clock });
});

test('GA3: 접수 뒤 서버를 끄고 10일이 지나 다시 켜면 API 호출 · 주기 타이머 전에 만료 행이 이미 0건이다', async () => {
  await withTempDir(async (dir, dataFile) => {
    let clock = Date.UTC(2026, 11, 15, 0, 0, 0);
    await withServer(async ({ port }) => {
      const res = await send(port, 'POST', '/api/waitlist/orbit04', { ...WAIT_OK, email: 'a@example.com', teamSize: 3 });
      assert.equal(res.status, 200);
    }, { dataFile, now: () => clock });
    clock += WAITLIST_RETENTION_MS;
    const server = createBookingServer({ dataFile, now: () => clock });
    try {
      assert.equal(server.store.db.prepare('SELECT COUNT(*) AS n FROM waitlist_demand').get().n, 0);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});

test('GA2: user_version 2(미래 스키마)나 모르는 표가 있는 DB는 덮어쓰지 않고 incompatible_schema로 거부한다', async () => {
  await withTempDir(async (dir) => {
    const future = path.join(dir, 'future.sqlite');
    let db = new DatabaseSync(future);
    db.exec('CREATE TABLE waitlist_demand (id INTEGER PRIMARY KEY, team_size INTEGER, cancel_token_hash TEXT, created_at_ms INTEGER, expires_at_ms INTEGER, extra TEXT);');
    db.exec("INSERT INTO waitlist_demand VALUES (1, 3, 'h', 0, 0, 'keep');");
    db.exec('PRAGMA user_version = 2;');
    db.close();
    assert.throws(() => createBookingServer({ dataFile: future }), (error) => error.code === 'incompatible_schema');
    db = new DatabaseSync(future);
    assert.equal(db.prepare('PRAGMA user_version').get().user_version, 2, 'user_version을 1로 덮어쓰지 않는다');
    assert.deepEqual(db.prepare('SELECT id, extra FROM waitlist_demand').all().map((r) => ({ ...r })), [{ id: 1, extra: 'keep' }], '만료 행도 지우지 않고 원본을 그대로 둔다');
    assert.notEqual(db.prepare('PRAGMA journal_mode').get().journal_mode, 'wal', '저널 방식도 바꾸지 않는다');
    db.close();

    const stranger = path.join(dir, 'stranger.sqlite');
    db = new DatabaseSync(stranger);
    db.exec('CREATE TABLE other_app (x TEXT);');
    db.close();
    assert.throws(() => createBookingServer({ dataFile: stranger }), (error) => error.code === 'incompatible_schema');
    db = new DatabaseSync(stranger);
    assert.equal(db.prepare('PRAGMA user_version').get().user_version, 0);
    assert.deepEqual(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((t) => t.name), ['other_app']);
    db.close();

    const broken = path.join(dir, 'broken.sqlite');
    db = new DatabaseSync(broken);
    db.exec('CREATE TABLE waitlist_demand (id INTEGER PRIMARY KEY, team_size INTEGER);');
    db.exec('PRAGMA user_version = 1;');
    db.close();
    assert.throws(() => createBookingServer({ dataFile: broken }), (error) => error.code === 'incompatible_schema' && /cancel_token_hash/.test(error.message));
  });
});

test('GA2 r2: 사용자 표 sqlite3_cache만 있는 버전 0 DB는 빈 DB로 오판하지 않고 incompatible_schema로 거부한다', async () => {
  await withTempDir(async (dir) => {
    const file = path.join(dir, 'cache.sqlite');
    let db = new DatabaseSync(file);
    db.exec('CREATE TABLE sqlite3_cache (k TEXT);');
    db.exec("INSERT INTO sqlite3_cache VALUES ('keep');");
    db.close();
    assert.throws(() => createBookingServer({ dataFile: file }), (error) => error.code === 'incompatible_schema' && /sqlite3_cache/.test(error.message));
    db = new DatabaseSync(file);
    assert.equal(db.prepare('PRAGMA user_version').get().user_version, 0);
    assert.deepEqual(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((t) => t.name), ['sqlite3_cache']);
    assert.deepEqual(db.prepare('SELECT k FROM sqlite3_cache').all().map((r) => r.k), ['keep']);
    assert.notEqual(db.prepare('PRAGMA journal_mode').get().journal_mode, 'wal');
    db.close();
  });
});

test('GA1 r2: 기동 뒤 다른 연결이 user_version 2로 올리면 정리 · 요약 · 접수 · 철회가 행을 건드리지 않고 incompatible_schema로 거부한다', async () => {
  await withTempDir(async (dir, dataFile) => {
    let clock = Date.now();
    const server = createBookingServer({ dataFile, now: () => clock, purgeMs: 60 * 60 * 1000 });
    try {
      const { cancelToken } = await server.store.add({ teamSize: 3 });
      const other = new DatabaseSync(dataFile);
      other.exec('PRAGMA user_version = 2;');
      other.close();
      clock += WAITLIST_RETENTION_MS + DAY_MS; // 버전 1이었다면 지워질 만료 행
      const incompatible = (error) => error.code === 'incompatible_schema';
      await assert.rejects(server.store.purgeExpired(), incompatible);
      await assert.rejects(server.store.summary(), incompatible);
      await assert.rejects(server.store.add({ teamSize: 2 }), incompatible);
      await assert.rejects(server.store.remove(cancelToken), incompatible);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
    const db = new DatabaseSync(dataFile);
    assert.equal(db.prepare('PRAGMA user_version').get().user_version, 2);
    assert.deepEqual(db.prepare('SELECT team_size FROM waitlist_demand').all().map((r) => r.team_size), [3], '만료 행도 지우지 않고 새 행도 넣지 않는다');
    db.close();
  });
});

test('GA1 r3: 기동 직후 정리 시점에 다른 연결이 user_version 2로 올리면 기동 자체를 incompatible_schema로 거부하고 만료 행을 지우지 않는다', async () => {
  await withTempDir(async (dir, dataFile) => {
    let clock = Date.UTC(2026, 11, 15, 0, 0, 0);
    await withServer(async ({ server }) => {
      await server.store.add({ teamSize: 3 });
    }, { dataFile, now: () => clock });
    clock += WAITLIST_RETENTION_MS + DAY_MS; // 버전 1이었다면 기동 정리에서 지워질 만료 행
    let raced = false;
    const now = () => {
      if (!raced) {
        raced = true; // 스키마 준비는 끝났고, 기동 정리 트랜잭션 직전에 다른 연결이 버전을 올린다.
        const other = new DatabaseSync(dataFile);
        other.exec('PRAGMA user_version = 2;');
        other.close();
      }
      return clock;
    };
    assert.throws(() => createBookingServer({ dataFile, now, purgeMs: 60 * 60 * 1000 }), (error) => error.code === 'incompatible_schema');
    assert.ok(raced, '기동 정리에서 now()를 불렀다');
    const db = new DatabaseSync(dataFile);
    assert.equal(db.prepare('PRAGMA user_version').get().user_version, 2);
    assert.deepEqual(db.prepare('SELECT team_size FROM waitlist_demand').all().map((r) => r.team_size), [3], '만료 행을 지우지 않는다');
    db.close();
  });
});

test('SQLite 파일은 WAL로 열리고 서버를 다시 켜도 수요 집계와 철회 번호가 남는다', async () => {
  await withTempDir(async (dir, dataFile) => {
    let token;
    await withServer(async ({ port }) => {
      const res = await send(port, 'POST', '/api/waitlist/orbit04', { ...WAIT_OK, email: 'restart@example.com', teamSize: 2 });
      token = res.json.cancelToken;
    }, { dataFile });
    await withServer(async ({ port, server }) => {
      assert.equal(server.store.location, dataFile);
      const summary = await request(port, { path: '/api/waitlist/orbit04/summary' });
      assert.equal(summary.json.totalCount, 1);
      const del = await send(port, 'DELETE', '/api/waitlist/orbit04', { token });
      assert.equal(del.status, 200);
    }, { dataFile });
    const db = new DatabaseSync(dataFile);
    assert.equal(db.prepare('PRAGMA journal_mode').get().journal_mode, 'wal');
    assert.equal(db.prepare('PRAGMA user_version').get().user_version, 1);
    assert.deepEqual(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all().map((t) => t.name), ['waitlist_demand']);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM waitlist_demand').get().n, 0);
    db.close();
  });
});

test('BUSY는 비동기로 물러났다가 다시 시도하고, 끝내 막히면 503이다', async () => {
  let calls = 0;
  const value = await withBusyRetry(() => {
    calls += 1;
    if (calls < 3) { const e = new Error('database is locked'); e.errcode = 5; throw e; }
    return 'done';
  }, { baseDelayMs: 1 });
  assert.equal(value, 'done');
  assert.equal(calls, 3);
  await assert.rejects(
    withBusyRetry(() => { const e = new Error('database is locked'); e.errcode = 5; throw e; }, { attempts: 2, baseDelayMs: 1 }),
    (e) => e.status === 503,
  );
});

function watchEventLoop() {
  let maxLag = 0;
  let last = performance.now();
  const timer = setInterval(() => {
    const t = performance.now();
    maxLag = Math.max(maxLag, t - last - 5);
    last = t;
  }, 5);
  return () => { clearInterval(timer); return maxLag; };
}

test('GA9: 두 번째 SQLite 연결이 BEGIN EXCLUSIVE로 60ms 잠갔다 풀면 이벤트 루프를 막지 않고 물러났다가 저장한다', async () => {
  await withTempDir(async (dir, dataFile) => {
    await withServer(async ({ port, server }) => {
      const locker = new DatabaseSync(dataFile);
      let stopWatch = null;
      let release = null;
      try {
        locker.exec('BEGIN EXCLUSIVE');
        stopWatch = watchEventLoop();
        const started = performance.now();
        release = setTimeout(() => { if (locker.isOpen && locker.isTransaction) locker.exec('ROLLBACK'); }, 60);
        const res = await send(port, 'POST', '/api/waitlist/orbit04', { ...WAIT_OK, email: 'lock@example.com' });
        const elapsed = performance.now() - started;
        const maxLag = stopWatch();
        assert.equal(res.status, 200, res.text);
        assert.ok(elapsed >= 55, `잠금이 풀릴 때까지 실제로 기다렸다(${elapsed.toFixed(1)}ms)`);
        assert.ok(maxLag < 50, `이벤트 루프 지연 ${maxLag.toFixed(1)}ms`);
        assert.equal(locker.isTransaction, false);
        assert.equal((await server.store.summary()).totalCount, 1);
      } finally {
        clearTimeout(release);
        stopWatch?.();
        if (locker.isTransaction) locker.exec('ROLLBACK');
        locker.close();
      }
    }, { dataFile });
  });
});

test('GA9: 잠금이 끝내 풀리지 않으면 503 store_busy이고, 풀린 뒤에는 다시 받는다', async () => {
  await withTempDir(async (dir, dataFile) => {
    await withServer(async ({ port, server }) => {
      const locker = new DatabaseSync(dataFile);
      let stopWatch = null;
      try {
        locker.exec('BEGIN EXCLUSIVE');
        stopWatch = watchEventLoop();
        const res = await send(port, 'POST', '/api/waitlist/orbit04', { ...WAIT_OK, email: 'stuck@example.com' });
        const maxLag = stopWatch();
        assert.equal(res.status, 503);
        assert.equal(res.json.error, 'store_busy');
        assert.ok(maxLag < 50, `이벤트 루프 지연 ${maxLag.toFixed(1)}ms`);
        locker.exec('ROLLBACK');
        const after = await send(port, 'POST', '/api/waitlist/orbit04', { ...WAIT_OK, email: 'stuck@example.com' });
        assert.equal(after.status, 200);
        assert.equal((await server.store.summary()).totalCount, 1);
      } finally {
        stopWatch?.();
        if (locker.isTransaction) locker.exec('ROLLBACK');
        locker.close();
      }
    }, { dataFile });
  });
});

// ───────────── 정적 파일과 경로 ─────────────

test('앱 · 글꼴 · 소개서 · 인쇄 키트가 200으로 나오고 경로 탈출은 404다', async () => {
  await withServer(async ({ port }) => {
    for (const [p, type] of [['/', 'text/html'], ['/styles.css', 'text/css'], ['/app.mjs', 'text/javascript'], ['/src/quote-engine.mjs', 'text/javascript'],
      ['/shared-fonts/SUIT.woff2', 'font/woff2'], ['/shared-fonts/InterTight.woff2', 'font/woff2'],
      ['/experiences/synk-park/assets/fonts/SUIT.woff2', 'font/woff2'],
      ['/kit/proposal', 'text/html'], ['/kit/print-pack', 'text/html']]) {
      const res = await request(port, { path: p });
      assert.equal(res.status, 200, p);
      assert.ok(res.headers['content-type'].startsWith(type), `${p} ${res.headers['content-type']}`);
      assert.match(res.headers['content-security-policy'], /default-src 'self'/);
    }
    const index = await request(port, { path: '/' });
    assert.match(index.text, /사전 검증판 · 결제 미연동/);
    const head = await request(port, { method: 'HEAD', path: '/kit/proposal' });
    assert.equal(head.status, 200);
    for (const p of ['/../server.mjs', '/%2e%2e/server.mjs', '/%252e%252e/server.mjs', '/shared-fonts/..%2fSUIT.woff2',
      '/shared-fonts/../../../package.json', '/kit/../server.mjs', '/server.mjs', '/.data/booking-store.sqlite', '/src/../server.mjs',
      '/public/index.html', '/kit/proposal/..', '/shared-fonts/SUIT-OFL.txt', '/..%5cserver.mjs']) {
      const res = await request(port, { path: p });
      assert.equal(res.status, 404, p);
    }
  });
});

test('잘못된 URL은 400, 16KiB를 넘는 본문은 413과 Connection: close', async () => {
  await withServer(async ({ port }) => {
    for (const p of ['//evil.example/x', 'http://evil.example/', '/%E0%A4%A']) {
      const res = await request(port, { path: p });
      assert.equal(res.status, 400, p);
      assert.equal(res.json.error, 'invalid_url');
    }
    const big = JSON.stringify({ email: 'x'.repeat(BODY_LIMIT_BYTES), teamSize: 2 });
    const res = await request(port, { method: 'POST', path: '/api/waitlist/orbit04', body: big, headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(big) } });
    assert.equal(res.status, 413);
    assert.equal(res.json.error, 'body_too_large');
    assert.equal(res.headers.connection, 'close');
    // 막힌 뒤에도 서버는 계속 받는다.
    const after = await send(port, 'POST', '/api/quote/team-talk', { headcount: 12 });
    assert.equal(after.status, 200);
  });
});

/** 날 소켓으로 머리와 본문 일부만 보내고 멈춘다. 응답 전체와 소켓이 닫힐 때까지 걸린 시간을 돌려준다. */
function stalledUpload(port, { head, bodyBytes }) {
  return new Promise((resolve, reject) => {
    const started = performance.now();
    const socket = net.connect(port, '127.0.0.1');
    const chunks = [];
    let answeredAt = null;
    const guard = setTimeout(() => { socket.destroy(); reject(new Error('3초 안에 응답이 없다')); }, 3000);
    socket.on('connect', () => {
      socket.write(head);
      socket.write(Buffer.alloc(bodyBytes, 0x61));
      // 일부러 나머지를 보내지 않는다.
    });
    socket.on('data', (c) => {
      if (answeredAt === null) answeredAt = performance.now() - started;
      chunks.push(c);
    });
    socket.on('error', () => { /* 서버가 끊으면 RST가 올 수 있다 */ });
    socket.on('close', () => {
      clearTimeout(guard);
      const text = Buffer.concat(chunks).toString('utf8');
      const [headPart, ...rest] = text.split('\r\n\r\n');
      const lines = headPart.split('\r\n');
      const headers = {};
      for (const line of lines.slice(1)) {
        const i = line.indexOf(':');
        if (i > 0) headers[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim();
      }
      let json = null;
      try { json = JSON.parse(rest.join('\r\n\r\n')); } catch { /* 빈 본문 */ }
      resolve({ status: Number(lines[0].split(' ')[1]), headers, json, answeredAt, closedAt: performance.now() - started });
    });
  });
}

test('GA8: Content-Length 20000에 17KiB만 보내고 멈춰도 1초 안에 413 + Connection: close로 끊는다', async () => {
  await withServer(async ({ port }) => {
    const head = [
      'POST /api/waitlist/orbit04 HTTP/1.1', 'Host: 127.0.0.1', 'Content-Type: application/json', 'Content-Length: 20000', '', '',
    ].join('\r\n');
    const res = await stalledUpload(port, { head, bodyBytes: 17 * 1024 });
    assert.equal(res.status, 413);
    assert.equal(res.json?.error, 'body_too_large');
    assert.equal(res.headers.connection, 'close');
    assert.ok(res.answeredAt < 1000, `응답까지 ${res.answeredAt?.toFixed(1)}ms`);
    assert.ok(res.closedAt < 1000, `소켓 닫힘까지 ${res.closedAt.toFixed(1)}ms`);

    // 선언 길이 없이(청크 전송) 16KiB를 넘긴 채 멈춰도 같은 규칙으로 끊는다.
    const size = 17 * 1024;
    const chunkedHead = [
      'POST /api/waitlist/orbit04 HTTP/1.1', 'Host: 127.0.0.1', 'Content-Type: application/json', 'Transfer-Encoding: chunked', '',
      size.toString(16), '',
    ].join('\r\n');
    const chunked = await stalledUpload(port, { head: chunkedHead, bodyBytes: size });
    assert.equal(chunked.status, 413);
    assert.equal(chunked.headers.connection, 'close');
    assert.ok(chunked.closedAt < 1000, `청크 전송 소켓 닫힘까지 ${chunked.closedAt.toFixed(1)}ms`);

    const after = await send(port, 'POST', '/api/quote/team-talk', { headcount: 12 });
    assert.equal(after.status, 200);
  });
});

test('포트 · 호스트 인자는 기본 127.0.0.1:4175이고 --port, --host를 받는다', () => {
  assert.deepEqual(parseArgs([]), { port: 4175, host: '127.0.0.1' });
  assert.deepEqual(parseArgs(['--port', '5000', '--host', '0.0.0.0']), { port: 5000, host: '0.0.0.0' });
  assert.throws(() => parseArgs(['--port', 'abc']));
});

test('카본 A2: --port · --host 값이 비었거나 빠지면 기본값이나 포트 0으로 넘기지 않고 오류다', () => {
  for (const argv of [['--port'], ['--port', ''], ['--port', ' '], ['--host'], ['--host', ''], ['--host', ' '], ['--host', '--port', '5000'], ['--port', '--host', '::1']]) {
    assert.throws(() => parseArgs(argv), Error, JSON.stringify(argv));
  }
  assert.deepEqual(parseArgs(['--port', '0']), { port: 0, host: '127.0.0.1' }, '명시한 0은 그대로 받는다');
  assert.deepEqual(parseArgs(['--host', '::1']), { port: 4175, host: '::1' });
});

// ───────────── 화면과 인쇄물 ─────────────

test('클라이언트는 외부 주소로 요청하지 않고 결제 미연동을 표시한다', () => {
  const dir = path.join(ROOT, 'experiences', 'exp-booking', 'public');
  const files = ['index.html', 'styles.css', 'app.mjs'].map((f) => readFileSync(path.join(dir, f), 'utf8'));
  const sources = { 'index.html': files[0], 'styles.css': files[1], 'app.mjs': files[2], '소개서': PROPOSAL, '인쇄팩': PRINT_PACK };
  for (const [name, text] of Object.entries(sources)) {
    assert.equal(/\b(?:https?|wss?|ftp):\/\//i.test(text), false, `${name}: 절대 외부 주소가 없어야 한다`);
    // 프로토콜 상대 주소(//host/…)도 외부 요청이다. 따옴표 · 괄호 · = · : · , 바로 뒤의 //를 잡는다(JS 줄 주석은 제외).
    assert.equal(/(?:["'`(=:,]|url\()\s*\/\/(?!\/)/i.test(text), false, `${name}: 프로토콜 상대 주소가 없어야 한다`);
  }
  // 검사식이 실제로 잡는지 스스로 확인한다.
  for (const probe of ['fetch("//evil.example/x")', "src='//cdn.example/a.js'", 'url(//font.example/a.woff2)', '<a href=//x.example>', 'https://x.example']) {
    assert.ok(/\b(?:https?|wss?|ftp):\/\//i.test(probe) || /(?:["'`(=:,]|url\()\s*\/\/(?!\/)/i.test(probe), probe);
  }
  assert.match(files[0], /사전 검증판에서는 이메일을 서버에 저장하지 않고 인원별 희망 수요만 익명 집계합니다\(10일 뒤 자동 삭제\)\. 정식 알림 접수는 이메일 본인 확인 기능을 연 뒤 새로 받습니다\./);
  assert.equal(files[0].includes('id="wd-email"'), false, '철회는 번호만 받는다');
  assert.match(files[2], /api\('DELETE', '\/api\/waitlist\/orbit04', \{ token: /);
  assert.match(files[0], /서울 대관 옵션을 선택한 경우 지역은 수도권으로 고정됩니다\./);
  assert.match(files[0], /사전 검증판 · 온라인 결제 및 외부 발송 미연동/);
  for (const label of ['기업 반나절 가견적 계산기', '궤도 04 팝업 사전 알림', '팝업 손익 시뮬레이터(운영자)', '소개서 · 현장 인쇄 키트', 'Ctrl+K 명령창 · C 초안 복사 · P 인쇄']) {
    assert.ok(files[0].includes(label), label);
  }
  assert.match(files[1], /--title-h:48px/);
  assert.match(files[1], /--status-h:28px/);
  assert.match(files[1], /--side-w:220px/);
  assert.equal(/backdrop-filter|linear-gradient|radial-gradient/.test(files[1]), false, '유리 카드와 그라데이션이 없다');
  const gitignore = readFileSync(path.join(ROOT, 'experiences', 'exp-booking', '.gitignore'), 'utf8');
  assert.match(gitignore, /^\.data\/$/m);
});

test('소개서에 네온 확정 문구와 A4 1쪽 인쇄 규칙이 그대로 있다', () => {
  assert.match(PROPOSAL, /@page\s*\{\s*size:\s*A4 portrait;\s*margin:\s*12mm;?\s*\}/);
  assert.match(PROPOSAL, /url\('\.\.\/\.\.\/\.\.\/\.\.\/experiences\/synk-park\/assets\/fonts\/SUIT\.woff2'\)/);
  assert.match(PROPOSAL, /url\('\.\.\/\.\.\/\.\.\/\.\.\/experiences\/synk-park\/assets\/fonts\/InterTight\.woff2'\)/);
  assert.equal((PROPOSAL.match(/class="sheet"/g) || []).length, 1);
  const text = visible(PROPOSAL);
  const phrases = [
    'SYNK EXPERIENCE · 기업 팀 소통 워크숍 안내',
    '말로 맞추고 자리 바꿔 듣는 3시간 팀 소통 XR 워크숍',
    '듣고 끝나는 강의가 아니라, 팀원 전원이 직접 부딪혀 보고 다음 주 회의 말투를 바꾸는 반나절 체험입니다.',
    '혼합 현실(MR) 협동 미션 「끊긴 인수인계」',
    '착용자는 보드만 보고, 안내자는 규칙서만 봅니다. 서로의 화면이 안 보이는 상황에서 말로 용어를 맞추고 30초 안에 우선순위를 합의합니다.',
    '가상 현실(VR) 역할 바꾸기 면담 방',
    '팀장과 팀원, 요청 부서와 수행 부서의 자리를 바꿉니다. 동의한 참가자는 방금 자신의 목소리를 상대 자리에서 다시 듣고, 녹음은 교대 전 기기 안에서 즉시 삭제됩니다.',
    '실전 말하기 연습과 7일 약속',
    '체험에서 찾은 한 문장을 실제 팀 업무 대화에 맞춰 다듬고, 7일 뒤 익명 설문으로 현업 적용 변화를 확인합니다.',
    '00:00~00:15 안내와 안전 확인(15분)', '00:15~00:55 1회전(40분)', '00:55~01:05 휴식(10분)',
    '01:05~01:45 2회전(40분)', '01:45~02:25 3회전(40분)', '02:25~03:00 전체 정리와 7일 약속(35분)',
    '인원별 예상 가견적 (부가세 별도, 수도권 귀사 방문 기준)',
    '12~13명', '헤드셋 5~7대 · 진행자 1명 · 보조 2명', '1,000,000 ~ 1,040,000원', '최소 진행비 100만 원',
    '14~15명', '헤드셋 7대 · 진행자 1명 · 보조 2명', '1,120,000 ~ 1,200,000원',
    '20명', '헤드셋 9대 · 진행자 1명 · 보조 2명', '1,600,000원', '1인 80,000원',
    '30명', '헤드셋 12대 · 진행자 1명 · 보조 2명', '2,400,000원',
    'XR 헤드셋 대여와 사전 세팅, 1인 2매 일회용 위생 안면 커버와 소독 용품, 주 진행자 1명과 보조 진행자 2명, 현장 워크시트, 7일 뒤 익명 적용률 요약 보고',
    '부가가치세 10% 별도 · 수도권 외 출장 실비 협의 · 별도 대관 시 장소비 실비',
    '어지러움이나 불편함을 느끼면 한 손만 들어도 즉시 중단합니다.',
    'VR 목소리 녹음은 동의하신 분만 기기 메모리 안에서 재생하고 교대 전 자동 삭제하며 외부 서버로 보내지 않습니다. 비동의 시 기본 샘플 대사로 동일하게 체험합니다.',
    '모든 설문은 익명 묶음 집계(유효 5명 이상 그리고 참가자의 30% 이상일 때만 공개)로 제공하며, 심리 상담이나 의학적 치료, 직원 개인 평가 용도로 쓰지 않습니다.',
    '주식회사 SYNK · SYNK EXPERIENCE (사전 검토본 · 발송 전 금액 최종 확인)',
  ];
  for (const phrase of phrases) assert.ok(text.includes(phrase), `소개서 문구 누락: ${phrase}`);
  assert.match(PROPOSAL, /\.promise\{[^}]*border:1px solid/);
});

test('현장 인쇄 키트는 A4 4쪽(.sheet 4장)이고 각 쪽의 필수 내용이 그 쪽 안에 있다', () => {
  assert.match(PRINT_PACK, /@page\s*\{\s*size:\s*A4 portrait;\s*margin:\s*12mm;?\s*\}/);
  assert.match(PRINT_PACK, /\.sheet\{[^}]*break-after:page/);
  const sheets = PRINT_PACK.match(/<section class="sheet"[\s\S]*?<\/section>/g) || [];
  assert.equal(sheets.length, 4);
  const pages = [
    // 1쪽 큐시트
    ['기업 반나절 180분 진행자 큐시트 및 안전 체크리스트', 'A조', 'B조', 'C조', '1회전', '2회전', '3회전',
      '① VR 로컬 녹음 삭제 확인', '② 5분 위생 커버 교체·알코올 소독', '③ 멀미·불편 신고 유무 확인', '④ 3단계 비상 연장·관찰지 기록'],
    // 2쪽 MR 안내자 지침서
    ['구역 1 MR 협동 「끊긴 인수인계」 안내자 종이 지침서', 'C3', 'C5', 'C1', '우선 1', '우선 2', '우선 3',
      '긴급 표시가 있어도 빨간 테두리가 아니면 보류',
      '104', '긴급배포', '209', '고객답변', '315', '일정조정', '422', '재고확인',
      '30초 제한 안에 버릴 1가지 합의 · 초과 시 경고음과 비상 연장 15초 1회 · 누적 3회 오답 시 보드 잠금'],
    // 3쪽 궤도 04 절취 카드
    ['전력실', '산소실', '궤도실', '통신실', '6P3 차단기', '산소 확인 밸브', '3축 추진력 한도', '상하', '좌우', '기울기',
      '#1', '#2', '#3', '#4', '2.0초'],
    // 4쪽 보호자 동의서
    ['SYNK EXPERIENCE 만 14세 미만 참가자 보호자 현장 동의서', '체험 일시', '궤도 04', '참가자 성명 (출생연도)', '보호자 성명', '관계',
      '비상 연락처', '(현장 안전 확인용)', '작성일', '보호자 서명'],
  ];
  pages.forEach((phrases, i) => {
    const text = visible(sheets[i]);
    for (const phrase of phrases) assert.ok(text.includes(phrase), `${i + 1}쪽 문구 누락: ${phrase}`);
  });
  assert.match(sheets[0], /aria-label="1쪽/);
  assert.match(sheets[1], /aria-label="2쪽/);
  assert.match(sheets[2], /aria-label="3쪽/);
  assert.match(sheets[3], /aria-label="4쪽/);
  assert.equal((sheets[2].match(/<article class="card">/g) || []).length, 4, '3쪽 절취 카드 4장');
  assert.match(PRINT_PACK, /\.card\{[^}]*dashed/, '절취 카드 테두리는 점선');
  assert.ok(visible(sheets[2]).includes('점선을 따라 자르세요'), '3쪽 절취 안내');
  assert.equal((PRINT_PACK.match(/<article class="card">/g) || []).length, 4, '절취 카드는 3쪽에만 있다');
  assert.equal((sheets[3].match(/<ol class="notice">[\s\S]*?<\/ol>/)[0].match(/<li>/g) || []).length, 4, '4쪽 안내 4항');
  assert.equal((sheets[3].match(/<ul class="agree">[\s\S]*?<\/ul>/)[0].match(/class="box"/g) || []).length, 3, '4쪽 동의 체크박스 3개');
});

// ───────────── 카본 UI r1 지적(A1~A10) 회귀 방지 ─────────────

const PUBLIC_DIR = path.join(ROOT, 'experiences', 'exp-booking', 'public');
const APP_HTML = readFileSync(path.join(PUBLIC_DIR, 'index.html'), 'utf8');
const APP_CSS = readFileSync(path.join(PUBLIC_DIR, 'styles.css'), 'utf8');
const APP_JS = readFileSync(path.join(PUBLIC_DIR, 'app.mjs'), 'utf8');

/** app.mjs에서 이름 붙은 함수 선언 하나를 소스 그대로 떼어 낸다(DOM 없이 순수 함수만 시험한다). */
function extractFunction(source, name) {
  const start = source.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name} 함수가 있어야 한다`);
  let depth = 0;
  for (let i = source.indexOf('{', start); i < source.length; i += 1) {
    if (source[i] === '{') depth += 1;
    if (source[i] === '}') { depth -= 1; if (depth === 0) return source.slice(start, i + 1); }
  }
  throw new Error(`${name} 함수의 끝을 찾지 못했다`);
}

/** CSS에서 @media (max-width:860px) 블록 본문만 꺼낸다. */
function mediaBlock(css, query) {
  const start = css.indexOf(query);
  assert.ok(start >= 0, query);
  let depth = 0;
  for (let i = css.indexOf('{', start); i < css.length; i += 1) {
    if (css[i] === '{') depth += 1;
    if (css[i] === '}') { depth -= 1; if (depth === 0) return css.slice(start, i + 1); }
  }
  throw new Error(query);
}

test('A1: 모바일 하단 줄은 어느 화면에서나 요약 열기 · 닫기를 주고, 가견적 화면에서 대관 · 출장 실비 별도를 함께 적는다', () => {
  assert.match(APP_HTML, /id="dock-btn"[^>]*aria-controls="summary"/);
  assert.match(APP_HTML, /id="dock-copy"[^>]*>초안 복사</);
  assert.match(APP_HTML, /id="dock-main"/);
  assert.match(APP_HTML, /id="dock-extra"/);
  assert.match(APP_JS, /\$\('dock-btn'\)\.textContent = open \? '요약 닫기' : '요약 보기'/);
  assert.match(APP_JS, /\$\('dock-btn'\)\.addEventListener\('click', toggleSummary\)/);
  assert.match(APP_JS, /\$\('dock-copy'\)\.addEventListener\('click', copyDraft\)/);
  assert.equal(/dock-btn'\)\.textContent = state\.view === 'team' \? '초안 복사'/.test(APP_JS), false, '가견적 화면에서 요약 버튼이 초안 복사로 바뀌지 않는다');
  assert.match(APP_JS, /if \(p\.venueFee > 0\) extras\.push\('대관 별도'\)/);
  assert.match(APP_JS, /if \(p\.travelMax > 0\) extras\.push\('출장 실비 별도'\)/);
  // 별도 항목이 실제로 계산 결과에 따라 켜지는지 엔진 값으로도 확인한다.
  assert.ok(calculateTeamTalkQuote({ headcount: 14, venue: 'gongchae', region: 'metro' }).pricing.venueFee > 0);
  assert.ok(calculateTeamTalkQuote({ headcount: 14, venue: 'onsite', region: 'outside' }).pricing.travelMax > 0);
  assert.equal(calculateTeamTalkQuote({ headcount: 14, venue: 'onsite', region: 'metro' }).pricing.venueFee, 0);
});

test('A2: Ctrl+P · Cmd+P는 수정키 차단보다 먼저 가로채 printNow로 보낸다(키트 탭 빈 페이지 방지)', () => {
  const ctrlP = APP_JS.indexOf("if (mod && (e.key === 'p' || e.key === 'P')) { e.preventDefault();");
  const modReturn = APP_JS.indexOf('if (mod || e.altKey) return;');
  const typingReturn = APP_JS.indexOf("if (typing || !$('palette').hidden) return;");
  assert.ok(ctrlP > 0 && modReturn > 0 && ctrlP < modReturn, 'Ctrl+P 처리가 mod 차단 앞에 있어야 한다');
  assert.ok(ctrlP < typingReturn, '입력칸에 있어도 Ctrl+P는 앱 인쇄로 간다');
  assert.match(APP_JS.slice(ctrlP, ctrlP + 200), /printNow\(\); return;/);
  assert.match(extractFunction(APP_JS, 'printNow'), /frame\.contentWindow\.print\(\)/);
});

test('A3: 토스트는 분류명 대신 고른 값 이름에 받침 맞춘 「로 · 으로」를 붙인다', () => {
  assert.equal(APP_JS.includes('(으)로 바꿨습니다'), false, '(으)로를 그대로 붙이지 않는다');
  // eslint-disable-next-line no-new-func
  const digitTable = APP_JS.match(/^const DIGIT_HAS_FINAL = \{[^}]*\};/m);
  assert.ok(digitTable, 'APP_JS 안에 실제 DIGIT_HAS_FINAL 정의가 있다');
  // eslint-disable-next-line no-new-func
  const withRo = new Function(`${digitTable[0]}\n${extractFunction(APP_JS, 'withRo')}\nreturn withRo;`)();
  for (const [digit, ro] of [['0', '으로'], ['1', '로'], ['2', '로'], ['3', '으로'], ['4', '로'], ['5', '로'], ['6', '으로'], ['7', '로'], ['8', '로'], ['9', '로']]) {
    assert.equal(withRo(`인원 ${digit}`), `인원 ${digit}${ro}`, `숫자 ${digit}`);
  }
  assert.equal(withRo('홍대·상수 공채 대관'), '홍대·상수 공채 대관으로');
  assert.equal(withRo('수도권'), '수도권으로');
  assert.equal(withRo('포인트렌탈 실측 원가'), '포인트렌탈 실측 원가로');
  assert.equal(withRo('귀사 방문'), '귀사 방문으로');
  assert.equal(withRo('인원 20명'), '인원 20명으로');
  assert.equal(withRo('보수 가정치 대관'), '보수 가정치 대관으로');
  assert.equal(withRo('예상 96명'), '예상 96명으로');
  assert.equal(withRo('서울'), '서울로', 'ㄹ 받침은 「로」');
  assert.equal(withRo('B1'), 'B1로', '숫자 1(일)은 「로」');
  assert.equal(withRo('A3'), 'A3으로', '숫자 3(삼)은 「으로」');
  assert.match(APP_JS, /venue: \{ onsite: '귀사 방문', alligreen: '홍대·연희 올리그린 대관', gongchae: '홍대·상수 공채 대관', yourspace: '성수 유어스페이스성수 대관' \}/);
  assert.match(APP_JS, /region: \{ metro: '수도권'/);
  assert.match(APP_JS, /pricingBasis: \{ actual: '포인트렌탈 실측 원가'/);
  assert.match(APP_JS, /toast\(label \?\? changeToast\(key, patch\[key\]\), \{ undo: true \}\)/);
});

test('A4: 현장 인쇄팩 3쪽은 화면 1열에서 세로 점선을 지우고 1~3번 카드 아래에만 가로 절취선, 인쇄 2×2는 그대로', () => {
  const screen = mediaBlock(PRINT_PACK, '@media screen and (max-width:820px)');
  assert.match(screen, /\.cards\{grid-template-columns:1fr !important/);
  assert.match(screen, /\.cards \.card\{border-right:0 !important;border-bottom:1px dashed #666 !important\}/);
  assert.match(screen, /\.cards \.card:last-child\{border-bottom:0 !important\}/);
  const print = mediaBlock(PRINT_PACK, '@media print');
  assert.equal(/\.card/.test(print), false, '인쇄 규칙은 카드 격자를 건드리지 않는다');
  assert.match(PRINT_PACK, /\.cards\{flex:1;display:grid;grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr/);
  assert.match(PRINT_PACK, /\.card:nth-child\(1\)\{border-right-width:1px;border-bottom-width:1px\}/);
});

test('A5: 모바일 요약 칸은 아래 72px을 비워 하단 줄에 가리지 않는다', () => {
  const mobile = mediaBlock(APP_CSS, '@media (max-width:860px)');
  assert.match(mobile, /\.app\.show-summary \.summary\{[^}]*padding-bottom:72px/);
});

test('A6: 밝은 바탕 초점은 순흑 2px(오프셋 2px), 어두운 바탕은 노랑 안쪽 테두리이고 메뉴 초점을 지우지 않는다', () => {
  assert.match(APP_CSS, /--ink:#0a0a0a/);
  assert.match(APP_CSS, /(?:^|\r?\n):focus-visible\{outline:2px solid var\(--ink\);outline-offset:2px\}/);
  const dark = APP_CSS.match(/([^{}]+)\{outline:2px solid var\(--point\);outline-offset:-2px\}/);
  assert.ok(dark, '어두운 바탕 초점 규칙');
  for (const sel of ['.titlebar :focus-visible', '.sidebar :focus-visible', '.statusbar :focus-visible', '.ctx :focus-visible', '.primary:focus-visible']) {
    assert.ok(dark[1].includes(sel), sel);
  }
  assert.equal(/\.ctx button:focus-visible\{[^}]*outline:none/.test(APP_CSS), false, '메뉴 초점 테두리를 지우지 않는다');
  assert.equal(/:focus-visible\{outline:2px solid var\(--point\);outline-offset:1px\}/.test(APP_CSS), false, '흰 바탕 노랑 초점은 쓰지 않는다');
});

test('A7: 첫 렌더부터 함께 올 인원 라디오의 aria-checked와 로빙 tabIndex를 맞춘다', () => {
  assert.match(extractFunction(APP_JS, 'render'), /setSeg\('teamSize', state\.teamSize\)/);
  assert.match(extractFunction(APP_JS, 'setSeg'), /btn\.tabIndex = on \|\| \(!value && btn === group\.firstElementChild\) \? 0 : -1/);
  // 본문을 실제로 돌려 aria-checked와 tabIndex가 함께 바뀌는지 본다.
  const makeGroup = (values) => {
    const buttons = values.map((value) => ({
      dataset: { value }, tabIndex: 99, attrs: {},
      setAttribute(name, v) { this.attrs[name] = v; },
    }));
    return { firstElementChild: buttons[0], querySelectorAll: () => buttons, buttons };
  };
  const group = makeGroup(['2', '3', '4']);
  const queries = [];
  const fakeDocument = { querySelectorAll: (sel) => { queries.push(sel); return [group]; } };
  // eslint-disable-next-line no-new-func
  const setSeg = new Function('document', `${extractFunction(APP_JS, 'setSeg')}\nreturn setSeg;`)(fakeDocument);
  setSeg('teamSize', 3);
  assert.deepEqual(queries, ['.seg[data-name="teamSize"]']);
  assert.deepEqual(group.buttons.map((b) => [b.attrs['aria-checked'], b.tabIndex]), [['false', -1], ['true', 0], ['false', -1]]);
  setSeg('teamSize', '');
  assert.deepEqual(group.buttons.map((b) => [b.attrs['aria-checked'], b.tabIndex]), [['false', 0], ['false', -1], ['false', -1]], '고른 값이 없으면 첫 칸만 Tab으로 들어온다');
});

test('A8: 명령창은 입력 · 목록에 이름이 있고 Tab을 가두며 닫으면 직전 초점으로 돌아간다', () => {
  assert.match(APP_HTML, /id="palette-input"[^>]*aria-label="명령 검색"/);
  assert.match(APP_HTML, /id="palette-list"[^>]*aria-label="명령 목록"/);
  assert.match(APP_JS, /else if \(e\.key === 'Tab'\) \{ e\.preventDefault\(\); \$\('palette-input'\)\.focus\(\); \}/);
  assert.match(APP_JS, /document\.addEventListener\('focusin', \(e\) => \{\r?\n\s+if \(!\$\('palette'\)\.hidden && !\$\('palette'\)\.contains\(e\.target\)\) \$\('palette-input'\)\.focus\(\);/);
  assert.match(extractFunction(APP_JS, 'openPalette'), /paletteReturn = document\.activeElement/);
  assert.match(extractFunction(APP_JS, 'closePalette'), /paletteReturn\?\.focus\?\.\(\)/);
});

test('A9: 원가 기준을 바꾸면 가견적 화면으로 가고 휴대폰에서는 요약 칸도 연다', () => {
  const body = extractFunction(APP_JS, 'toggleBasis');
  assert.match(body, /if \(state\.view !== 'team'\) setView\('team'\)/);
  assert.match(body, /if \(isNarrow\(\)\) setSummary\(true\)/);
  assert.ok(body.indexOf("setView('team')") < body.indexOf('setSummary(true)'), 'setView가 요약을 닫은 뒤에 연다');
  assert.match(APP_JS, /const isNarrow = \(\) => window\.matchMedia\('\(max-width: 860px\)'\)\.matches/);
});

test('A10: 12-15 실측 약어 대신 포인트렌탈 실측, 네온 확정 제목 · 동의 문구, 비활성 칸 흐림', () => {
  for (const [name, text] of [['index.html', APP_HTML], ['app.mjs', APP_JS]]) {
    assert.equal(text.includes('12-15'), false, `${name}: 내부 날짜 약어가 남지 않는다`);
  }
  assert.match(APP_HTML, /data-value="actual">포인트렌탈 실측<\/button>/);
  assert.match(APP_JS, /'포인트렌탈 실측' : '보수 상한'/);
  assert.ok(APP_HTML.includes('<h1 id="h-wait">팝업 사전 수요를 미리 확인합니다 (사전 검증판)</h1>'));
  assert.ok(APP_HTML.includes('사전 검증판에서 이메일을 저장하지 않고 인원별 희망 수요만 10일간 익명 집계하는 안내를 확인했습니다.'));
  assert.match(APP_CSS, /\.seg button:disabled\{opacity:\.38;cursor:not-allowed\}/);
});

// ───────────── Fable 5.2 지적(F1~F6) 회귀 방지 ─────────────

test('F1: 인쇄팩 3쪽 카드 4장에 예비 세트 A 값이 있고 1쪽 아래에 진행자 정답 확인 한 줄이 있다', () => {
  const sheets = PRINT_PACK.match(/<section class="sheet"[\s\S]*?<\/section>/g) || [];
  const cards = sheets[2].match(/<article class="card">[\s\S]*?<\/article>/g) || [];
  assert.equal(cards.length, 4);
  const [power, oxygen, orbit, comms] = cards.map(visible);
  assert.ok(power.includes('전력실') && oxygen.includes('산소실') && orbit.includes('궤도실') && comms.includes('통신실'), '카드 순서: 전력실 · 산소실 · 궤도실 · 통신실');
  for (const phrase of ['A1 노랑 ● 동그라미', 'A2 파랑 ■ 네모', 'A3 빨강 ▲ 세모', 'B1 초록 ★ 별', 'B2 흰색 ◆ 마름모', 'B3 주황 ✚ 십자',
    '30초', '상하 ±8', '좌우 ±6', '#1 자리 = 4']) {
    assert.ok(power.includes(phrase), `전력실 카드: ${phrase}`);
  }
  for (const phrase of ['첫째 ● 동그라미', '둘째 ★ 별', '산소실 확인 밸브 열기', '기울기 ±5', '#2 자리 = 7']) {
    assert.ok(oxygen.includes(phrase), `산소실 카드: ${phrase}`);
  }
  for (const phrase of ['7분', '상하 +24', '좌우 −18', '기울기 +15', '±5 안', '도킹 잠금', '#3 자리 = 2']) {
    assert.ok(orbit.includes(phrase), `궤도실 카드: ${phrase}`);
  }
  for (const phrase of ['셋째 ▲ 세모', '0 근처(±5)', '#4 자리 = 9', '#1 → #2 → #3 → #4', '90초 안에', '2.0초 안에']) {
    assert.ok(comms.includes(phrase), `통신실 카드: ${phrase}`);
  }
  // 정답 네 자리는 참가자 카드에 적지 않고 1쪽 진행자 큐시트에만 둔다.
  assert.equal(visible(sheets[2]).includes('4729'), false, '3쪽 카드에는 정답 네 자리가 없다');
  assert.ok(visible(sheets[0]).includes('궤도 04 종이 대체 카드 예비 세트 A 진행자 정답 확인: 1단계 ●(A1)→★(B1)→▲(A3)+산소 밸브 · 2단계 상하±8/좌우±6/기울기±5 → 전 축 ±5 · 3단계 암호 4729 + 90초 내 2.0초 동시 스위치'));
  const answerAt = sheets[0].indexOf('class="answer"');
  const footAt = sheets[0].indexOf('class="foot"');
  assert.ok(answerAt >= 0, '1쪽에 정답 확인 줄이 있다');
  assert.ok(footAt >= 0, '1쪽에 꼬리말이 있다');
  assert.ok(answerAt < footAt, '정답 확인은 1쪽 꼬리말 위에 있다');
  // A4 4쪽 · 2×2 절취 격자는 그대로다.
  assert.match(PRINT_PACK, /\.cards\{flex:1;display:grid;grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr/);
  assert.match(PRINT_PACK, /\.sheet\{[^}]*height:297mm[^}]*overflow:hidden/);
});

test('F2: 소개서는 820px 이하 화면에서 두 칸과 핵심 줄을 세로로 쌓고 인쇄 규칙은 건드리지 않는다', () => {
  const blocks = [...PROPOSAL.matchAll(/@media screen and \(max-width:820px\)/g)].map((m) => mediaBlock(PROPOSAL.slice(m.index), '@media screen and (max-width:820px)'));
  const mobile = blocks.find((b) => b.includes('.split'));
  assert.ok(mobile, '820px 블록에 .split 규칙이 있다');
  assert.match(mobile, /\.split\{grid-template-columns:1fr\}/);
  assert.match(mobile, /\.core li\{grid-template-columns:1fr;gap:4px\}/);
  // 같은 선택자가 뒤에서 다시 덮지 않도록 모바일 규칙이 기본 규칙보다 뒤에 있어야 한다.
  const mobileAt = PROPOSAL.indexOf(mobile);
  const splitAt = PROPOSAL.indexOf('.split{display:grid;grid-template-columns:1fr 1fr');
  const coreAt = PROPOSAL.indexOf('.core li{display:grid');
  assert.ok(mobileAt >= 0, '모바일 블록이 원문에 있다');
  assert.ok(splitAt >= 0, '.split 기본 규칙이 있다');
  assert.ok(coreAt >= 0, '.core li 기본 규칙이 있다');
  assert.ok(mobileAt > splitAt, '.split 기본 규칙 뒤');
  assert.ok(mobileAt > coreAt, '.core li 기본 규칙 뒤');
  const print = mediaBlock(PROPOSAL, '@media print');
  assert.equal(/\.split|\.core/.test(print), false, '인쇄 A4 1쪽 규칙은 그대로');
});

test('F3: 토스트는 내용 폭을 쓰고 화면 폭 - 24px을 넘지 않는다', () => {
  assert.match(APP_CSS, /\.toast\{[^}]*width:max-content;max-width:calc\(100vw - 24px\)/);
});

test('F4: printNow는 키트 화면만 iframe으로 인쇄하고 나머지 화면은 그대로 window.print()', () => {
  const body = extractFunction(APP_JS, 'printNow');
  assert.match(body, /if \(state\.view === 'kit'\) \{/);
  assert.match(body, /window\.print\(\)/);
  assert.equal(/view: 'team'|setView\(/.test(body), false, '인쇄 때 가견적 화면으로 바꾸지 않는다');
  // 키트가 아닌 세 화면에서 실제로 화면을 바꾸지 않고 window.print를 부르는지 돌려 본다.
  for (const view of ['team', 'orbit', 'waitlist']) {
    const calls = [];
    // eslint-disable-next-line no-new-func
    const run = new Function('state', 'window', 'update', 'setView', '$', 'openKit', `${body}\nreturn printNow;`);
    const printNow = run({ view, kit: 'proposal' }, { print: () => calls.push('print') }, () => calls.push('update'), () => calls.push('setView'), () => null, () => calls.push('open'));
    printNow();
    assert.deepEqual(calls, ['print'], view);
  }
});

test('F5: 내부 조어 T2가 서버 · 화면 어디에도 없고 네온 확정 문구로 통일된다', () => {
  const SERVER = readFileSync(path.join(ROOT, 'experiences', 'exp-booking', 'server.mjs'), 'utf8');
  for (const [name, text] of [['server.mjs', SERVER], ['index.html', APP_HTML], ['app.mjs', APP_JS], ['styles.css', APP_CSS], ['소개서', PROPOSAL], ['인쇄팩', PRINT_PACK]]) {
    assert.equal(/T2/.test(text), false, `${name}: T2 문자열이 없어야 한다`);
  }
  for (const dir of [path.join(ROOT, 'experiences', 'exp-booking', 'src'), KIT]) {
    for (const name of readdirSync(dir).filter((f) => /\.(mjs|html|css|md)$/.test(f))) assert.equal(/T2/.test(readFileSync(path.join(dir, name), 'utf8')), false, `${name}: T2 문자열이 없어야 한다`);
  }
  const notice = '사전 검증판에서는 이메일을 서버에 저장하지 않고 인원별 희망 수요만 익명 집계합니다(10일 뒤 자동 삭제). 정식 알림 접수는 이메일 본인 확인 기능을 연 뒤 새로 받습니다.';
  assert.ok(SERVER.includes(`export const WAITLIST_NOTICE = '${notice}';`));
  assert.ok(APP_HTML.includes(`<p class="help" id="wait-notice">${notice}</p>`));
  assert.ok(APP_HTML.includes('<span>사전 검증판에서 이메일을 저장하지 않고 인원별 희망 수요만 10일간 익명 집계하는 안내를 확인했습니다.</span>'));
});

test('F6: 나이 확인은 처음에 비어 있는 두 선택지이고, 미선택과 만 14세 미만을 다르게 안내한다', () => {
  const radios = APP_HTML.match(/<input type="radio" name="wait-age"[^>]*>/g) || [];
  assert.equal(radios.length, 2, '만 14세 이상 · 미만 두 선택지');
  assert.equal(radios.some((r) => /\bchecked\b/.test(r)), false, '처음에는 아무것도 고르지 않은 상태');
  assert.match(APP_HTML, /value="yes"><span>만 14세 이상<\/span>/);
  assert.match(APP_HTML, /value="no"><span>만 14세 미만<\/span>/);
  assert.match(APP_HTML, /role="radiogroup" aria-label="신청하는 본인의 나이"/);
  assert.equal(APP_HTML.includes('id="wait-age"'), false, '예전 체크박스 하나는 없다');
  assert.match(APP_JS, /ageOver14: document\.querySelector\('input\[name="wait-age"\]:checked'\)\?\.value \?\? ''/);
  const missing = APP_JS.indexOf("if (!payload.ageOver14) { formMsg('wait-msg', '만 14세 이상 여부를 선택해 주세요.', 'error');");
  const under = APP_JS.indexOf("if (payload.ageOver14 !== 'yes') { formMsg('wait-msg', WAITLIST_MESSAGES.underAge, 'error'); return; }");
  const post = APP_JS.indexOf("api('POST', '/api/waitlist/orbit04', payload)");
  assert.ok(missing > 0 && under > missing && post > under, '미선택 안내 → 만 14세 미만 거절 → 전송 순서');
  assert.match(WAITLIST_MESSAGES.underAge, /^만 14세 미만은 법정대리인 동의 없이/);
});

// ───────────── 셋째 인쇄 키트: 실견적 질문지 · 현장 매뉴얼 ─────────────

test('실견적 질문지 · 현장 매뉴얼: /kit/ops-manual이 200이고 A4 2쪽에 대관 3곳 · 포인트렌탈 · D-9~D-1 · 비상 환불이 있으며 T2가 없다', async () => {
  const OPS = readFileSync(path.join(KIT, '실견적_현장매뉴얼.html'), 'utf8');
  await withServer(async ({ port }) => {
    const res = await request(port, { path: '/kit/ops-manual' });
    assert.equal(res.status, 200);
    assert.ok(res.headers['content-type'].startsWith('text/html'));
    assert.match(res.headers['content-security-policy'], /default-src 'self'/);
    assert.equal(res.text, OPS);
    assert.equal((await request(port, { method: 'HEAD', path: '/kit/ops-manual' })).status, 200);
    for (const p of ['/kit/ops-manual/..', '/kit/ops-manual/../server.mjs', `/kit/${encodeURIComponent('실견적_현장매뉴얼.html')}`]) assert.equal((await request(port, { path: p })).status, 404, p);
  });
  assert.match(OPS, /@page\s*\{\s*size:\s*A4 portrait;\s*margin:\s*12mm;?\s*\}/);
  assert.match(OPS, /\.sheet\{width:210mm;height:297mm;[^}]*break-after:page/);
  assert.match(OPS, /@media print\{/);
  assert.match(OPS, /@media screen and \(max-width:820px\)/);
  assert.equal((OPS.match(/<section class="sheet"/g) || []).length, 2, 'A4 정확히 2쪽');
  const sheets = OPS.match(/<section class="sheet"[\s\S]*?<\/section>/g) || [];
  assert.equal(sheets.length, 2);
  assert.match(sheets[0], /aria-label="1쪽 대관 및 장비 실견적 확인 질문지"/);
  assert.match(sheets[1], /aria-label="2쪽 현장 운영 타임라인 및 비상 환불 체크리스트"/);
  for (const s of ['공채', '유어스페이스성수', '올리그린', '포인트렌탈', '동시 체류', '동시 12명 이하 면제 특약', '토 19시~일 11시', '8일 전 100% 환불', '직계약에도 동일 적용',
    '보증금', '세금계산서', '3일권', '20% 할인', 'VAT', '자기부담금 상한', '로컬 HTTPS 접속과 로컬 루트 인증서 설치', '안경 스페이서', '스트랩', '충전기', '무료 취소 시한',
    '900,000원', '380,000원', 'class="box"', 'class="write"']) {
    assert.ok(sheets[0].includes(s), `1쪽: ${s}`);
  }
  for (const s of ['D-9', '48명(160석의 30%) 미만', '40% 이하', 'D-7', '1.3배', 'D-1', '5GHz 공유기', 'LAN IPv4가 SAN에 들어간 로컬 TLS 인증서', '200ms',
    '10:00~11:00', '00~05분 (5분)', '05~30분 (25분)', '30~35분 (5분)', '35~40분 (5분)', '14:20~15:20', '3분 이상', '종이 대체 카드',
    '전체 즉시 중단 (검은 막)', '그날 남은 회차도 모두 멈춥니다', '100% 전액 환불', '사고·안전 중단 환불', '내부 안전 리허설 1회를 사고 없이 통과하기 전까지']) {
    assert.ok(sheets[1].includes(s), `2쪽: ${s}`);
  }
  assert.equal(/T2/i.test(OPS), false, '실견적 질문지에도 T2 문자열이 없다');
  assert.equal(/<script\b/i.test(OPS), false, '인쇄물은 스크립트 없이 열린다(CSP script-src self)');
  assert.equal(/https?:\/\/(?!192\.168)/.test(OPS), false, '외부 주소를 부르지 않는다');
  // 화면 연결: 서버 경로, 키트 목록, 미리 보기 주소
  const SERVER = readFileSync(path.join(ROOT, 'experiences', 'exp-booking', 'server.mjs'), 'utf8');
  assert.match(SERVER, /'\/kit\/ops-manual': path\.join\(KIT_DIR, '실견적_현장매뉴얼\.html'\)/);
  assert.match(APP_HTML, /<button type="button" class="kit-item" role="option" data-kit="ops-manual" aria-selected="false"><b>실견적 질문지 · 현장 매뉴얼<\/b><span>A4 2쪽 · 대관 3곳과 장비 대여 확인표, 당일 타임라인과 비상 환불<\/span><\/button>/);
  assert.ok(APP_HTML.includes('네 문서 모두 A4 세로입니다.'));
  assert.ok(OPS.includes('시니어 쉼 여행 5대(운영 4 + 예비 1)'));
  assert.ok(OPS.includes('<link rel="icon" href="data:,">'));
  assert.match(mediaBlock(OPS, '@media screen and (max-width:820px)'), /\.rental tr\{display:grid/, '좁은 화면에서 포인트렌탈 표를 편다');
  assert.equal(/rental/.test(mediaBlock(OPS, '@media print')), false, '인쇄 조판은 그대로');
  assert.match(APP_JS, /'ops-manual': '\/kit\/ops-manual'/);
  assert.equal(/T2/.test(APP_JS) || /T2/.test(APP_HTML) || /T2/.test(SERVER), false);
});

test('?view=waitlist처럼 주소로 들어오면 허용된 화면만 저장된 화면보다 먼저 연다', () => {
  // 줄바꿈이 CRLF인 작업 사본에서도 같은 함수와 실제 화면 목록을 꺼낸다
  for (const src of [APP_JS.replace(/\r\n/g, '\n'), APP_JS.replace(/\r?\n/g, '\r\n')]) {
    const views = src.match(/^const VIEWS = \{[^}]*\};/m);
    assert.ok(views, 'APP_JS 안에 실제 VIEWS 정의가 있다');
    // eslint-disable-next-line no-new-func
    const { viewFromQuery, VIEWS } = new Function(`${views[0]}\n${extractFunction(src, 'viewFromQuery')}\nreturn { viewFromQuery, VIEWS };`)();
    assert.deepEqual(Object.keys(VIEWS), ['team', 'waitlist', 'orbit', 'kit', 'prelaunch']);
    for (const name of Object.keys(VIEWS)) {
      assert.equal(viewFromQuery(`?view=${name}`), name);
      assert.ok(APP_HTML.includes(`data-view="${name}"`), `${name} 화면이 실제로 있다`);
    }
    assert.equal(viewFromQuery('?from=orbit04&view=kit'), 'kit');
    for (const bad of ['', '?view=', '?view=__proto__', '?view=constructor', '?view=toString', '?view=evil', '?views=waitlist']) assert.equal(viewFromQuery(bad), null, bad);
  }
  // 저장된 화면을 읽은 다음 주소 쿼리로 덮는다
  const load = APP_JS.indexOf('let state = loadState();');
  const apply = APP_JS.indexOf('const queryView = viewFromQuery(location.search);');
  assert.ok(load > 0 && apply > load, 'loadState 뒤에 쿼리를 우선한다');
  assert.match(APP_JS, /if \(queryView\) state = \{ \.\.\.state, view: queryView \};/);
});

// ───────────── 넷째 인쇄 키트: 기억의 소풍 기관 · 현장 키트 ─────────────

const REST_TRIP_NOTICE = '이 프로그램은 어르신의 여가와 정서적 쉼을 돕는 문화 체험이며, 치매 예방이나 인지 재활, 우울증 치료 등 의학적 진단이나 치료를 목적으로 하지 않습니다.';
const MEDICAL_BANNED = ['치매 예방', '치매 치료', '인지 기능 개선', '인지 재활', '경도인지장애', '우울증 치료', '뇌 건강 회복', '신경 자극 치료', '임상 효능'];

test('기억의 소풍 기관 키트: /kit/rest-trip이 200 text/html이고 A4 정확히 4쪽에 고정 면책 고지와 출처 고지가 있다', async () => {
  const REST = readFileSync(path.join(KIT, '기억의소풍_기관키트.html'), 'utf8');
  await withServer(async ({ port }) => {
    const res = await request(port, { path: '/kit/rest-trip' });
    assert.equal(res.status, 200);
    assert.equal(res.headers['content-type'], 'text/html; charset=utf-8');
    assert.match(res.headers['content-security-policy'], /default-src 'self'/);
    assert.equal(res.text, REST);
    assert.equal((await request(port, { method: 'HEAD', path: '/kit/rest-trip' })).status, 200);
    for (const p of ['/kit/rest-trip/..', '/kit/rest-trip/../server.mjs', `/kit/${encodeURIComponent('기억의소풍_기관키트.html')}`]) assert.equal((await request(port, { path: p })).status, 404, p);
  });
  // 조판: 다른 키트와 같은 A4 바닥선
  assert.match(REST, /@page\s*\{\s*size:\s*A4 portrait;\s*margin:\s*12mm;?\s*\}/);
  assert.match(REST, /\.sheet\{width:210mm;height:297mm;[^}]*break-after:page;break-inside:avoid\}/);
  assert.match(mediaBlock(REST, '@media print'), /\.sheet\{width:auto;height:273mm;/);
  assert.match(REST, /@media screen and \(max-width:820px\)/);
  assert.ok(REST.includes("url('../../../../experiences/synk-park/assets/fonts/SUIT.woff2')"));
  assert.ok(REST.includes("url('../../../../experiences/synk-park/assets/fonts/InterTight.woff2')"));
  assert.equal((REST.match(/<section class="sheet"/g) || []).length, 4, 'A4 정확히 4쪽');
  const sheets = REST.match(/<section class="sheet"[\s\S]*?<\/section>/g) || [];
  assert.equal(sheets.length, 4);
  sheets.forEach((s, i) => assert.ok(s.includes(`<span class="page">${i + 1} / 4</span>`), `${i + 1}쪽 쪽표시`));
  // 고정 면책 고지: 글자 그대로, 1쪽과 4쪽
  assert.ok(sheets[0].includes(REST_TRIP_NOTICE), '1쪽 하단 고정 면책 고지');
  assert.ok(sheets[3].includes(REST_TRIP_NOTICE), '4쪽 필수 고지');
  const rest = REST.split(REST_TRIP_NOTICE).join('');
  for (const w of MEDICAL_BANNED) assert.equal(rest.includes(w), false, `고정 고지 밖에 의학 금지어 「${w}」가 없어야 한다`);
  assert.equal(new RegExp('t' + '2', 'i').test(REST), false, '내부 등급 문자열이 없다');
  assert.ok(sheets[0].includes('사전 검증판(출시 전 보안 잠금)'));
  assert.equal(/[·—]/.test(REST), false, '키트 문구에 가운뎃점과 줄표를 쓰지 않는다');
  // AI 가상 배우와 사진 출처 고지
  assert.ok(sheets[0].includes('소풍 길동무 시우는 SYNK 엔터테인먼트가 AI로 만든 가상 배우입니다.'));
  for (const s of ['Basile Morin (CC BY-SA 4.0)', 'Frank Schulenburg (CC BY-SA 4.0)', 'Matt Kieffer (CC BY-SA 2.0)', 'Wikimedia Commons']) assert.ok(sheets[0].includes(s), `출처: ${s}`);
  // 1쪽 가격표와 환불
  for (const s of ['850,000원', '1,030,000원', '1,210,000원', '1,300,000원 (회당 650,000원)', '12명 초과 인당 45,000원 추가', '시작 48시간 전 100%', '24시간 미만 0%']) assert.ok(sheets[0].includes(s), `1쪽: ${s}`);
  // 2쪽 큐시트와 40% 상한
  for (const s of ['00:15~00:33 (18분)', '01:09~01:30 (21분)', '총 재생 8분(480초)', '× 50,000원', '× 25,000원', '40% 이하 통과', '어르신 성함, 연락처, 병력, 자유 발언은 어떤 관찰지에도 적지 않습니다.']) assert.ok(sheets[1].includes(s), `2쪽: ${s}`);
  // 3쪽 큰 글씨 무기명 카드 2매(같은 내용)
  assert.equal((sheets[2].match(/<article class="qcard"/g) || []).length, 2, '절취 카드 2매');
  assert.match(REST, /\.qcard:first-child\{border-bottom:1\.5px dashed #0a0a0a\}/);
  assert.match(REST, /\.cut\{[^}]*grid-template-rows:1fr 1fr/, '정확히 반으로 나눈다');
  for (const s of ['오늘 기억의 소풍은 어떠셨나요? (이름을 쓰지 않습니다)', '1. 최근 60일(두 달) 안에 이 기억의 소풍 질문지에 이미 답하신 적이 있으신가요?',
    '2. 소풍 풍경을 보고 이야기를 나눈 뒤 마음이 한결 편안해지셨나요?', '3. 화면을 보시는 동안 어지럽거나 눈이나 마음이 불편한 순간이 있으셨나요?',
    '동의하신 분만 표시해 주세요. 숫자만 집계한 뒤 이 종이 카드는 오늘 현장에서 바로 파쇄하며 밖으로 가져가지 않습니다.']) {
    assert.equal(sheets[2].split(s).length - 1, 2, `3쪽 두 카드 모두: ${s}`);
  }
  const pt = (sel) => Number((REST.match(new RegExp(`\\${sel}\\{[^}]*font-size:([\\d.]+)pt`)) || [])[1]);
  assert.ok(pt('.qtitle') >= 17, '카드 제목 17pt 이상');
  assert.ok(pt('.q') >= 13.5 && pt('.q') <= 16, '문항 13.5~16pt');
  assert.ok(pt('.opts') >= 13.5 && pt('.opts') <= 16, '보기 13.5~16pt');
  // 4쪽 착용 제외 6항목과 서명
  assert.equal((sheets[3].match(/<ol class="excl">[\s\S]*?<\/ol>/)?.[0].match(/<li>/g) || []).length, 6, '착용 제외 6항목');
  for (const s of ['어르신 본인이 헤드셋 착용을 원하지 않는 경우', '기관명 및 담당자 확인 (서명)', '방문 예정 일시 및 인원']) assert.ok(sheets[3].includes(s), `4쪽: ${s}`);
  assert.equal(/<script\b/i.test(REST), false, '인쇄물은 스크립트 없이 열린다');
  assert.equal(/https?:\/\//.test(REST), false, '외부 주소를 부르지 않는다');
  // 화면 연결: 서버 경로, 키트 목록, 미리 보기 주소, 명령창
  const SERVER = readFileSync(path.join(ROOT, 'experiences', 'exp-booking', 'server.mjs'), 'utf8');
  assert.match(SERVER, /'\/kit\/rest-trip': path\.join\(KIT_DIR, '기억의소풍_기관키트\.html'\)/);
  assert.ok(APP_HTML.includes('<button type="button" class="kit-item" role="option" data-kit="rest-trip" aria-selected="false"><b>기억의 소풍 기관·현장 키트</b><span>A4 4쪽 · 시니어 기관 소개서, 큐시트, 큰 글씨 카드, 준비 확인서</span></button>'));
  assert.equal((APP_HTML.match(/class="kit-item"/g) || []).length, 4);
  assert.match(APP_JS, /'rest-trip': '\/kit\/rest-trip'/);
  assert.match(APP_JS, /'rest-trip': '기억의 소풍 기관·현장 키트 A4 4쪽'/);
  assert.match(APP_JS, /\{ id: 'open-rest-trip', title: '기억의 소풍 기관·현장 키트 새 창에서 열기', hint: 'A4 4쪽', run: \(\) => openKit\('rest-trip'\) \}/);
  // 데스크톱 2×2 격자, 좁은 화면 1열
  assert.match(APP_CSS, /\.kit-list\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(APP_CSS, /\.kit-item:nth-child\(odd\)\{border-right:1px solid var\(--line\)\}/);
  assert.match(APP_CSS, /\.kit-item:nth-child\(-n\+2\)\{border-bottom:1px solid var\(--line\)\}/);
  assert.match(mediaBlock(APP_CSS, '@media (max-width:860px)'), /\.kit-list\{grid-template-columns:1fr\}/);
});
