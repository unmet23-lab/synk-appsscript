// SYNK Filter 서버 1차 검토 반영 회귀 시험(다듬기 관문 · 메타 페처 · 지표 종점 · 배치 매니페스트).
// 외부 네트워크 0: 가짜 기사 서버는 127.0.0.1, 이름 해석은 가짜 resolver, 시계는 가짜 시계. DB 파일은 os.tmpdir()에만 만든다.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHmac, randomUUID } from 'node:crypto';
import * as metaMod from '../experiences/synk-filter/server/meta-fetcher.mjs';
import * as refineMod from '../experiences/synk-filter/server/refine-gateway.mjs';
import * as metricsMod from '../experiences/synk-filter/server/metrics-endpoint.mjs';
import { isGlobalUnicastIp } from '../experiences/synk-filter/core/url-guard.mjs';

const { createMetaService, safeFetch, META_LIMITS, trustedClientIp, decodeHtml, redirectTarget } = metaMod;
const { createRefineGateway, createMemoryLedgerDb, createSqliteLedgerDb, purgeMemberCostLedger, hasUrl, hasPlainPii, createSessionVerifier, createHttpProvider } = refineMod;
const { createMetricsEndpoint, createSqliteMetricsStore, METRIC_CODES, SAMPLE_SHORT, validateMetrics } = metricsMod;

const T0 = Date.UTC(2026, 11, 9, 3, 0, 0); // KST 12:00
const DAY = 24 * 3600 * 1000;
const SERVER_DIR = fileURLToPath(new URL('../experiences/synk-filter/server/', import.meta.url));
const EUC_TITLE = Buffer.from('c7d1b1b9beee20b1e2bbe720c1a6b8f120bdc3c7e8', 'hex'); // 「한국어 기사 제목 시험」 euc-kr
const EUC_TITLE2 = Buffer.from('b9ddb5b5c3bc20bcf6c3e220bcd2bdc4', 'hex'); // 「반도체 수출 소식」 euc-kr
const tmpDirs = [];
const tmpDb = (name) => { const d = mkdtempSync(join(tmpdir(), 'synk-filter-r1-')); tmpDirs.push(d); return join(d, name); };
/** 임시 폴더 지우기: 실패(Windows EPERM 등)해도 뒤 정리를 막지 않는다 */
const safeRm = (d) => { try { rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); } catch { /* 정리 실패는 무시 */ } };

// ── 공용 도우미 ──
function call(port, path, { method = 'POST', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const data = body == null ? null : typeof body === 'string' ? body : JSON.stringify(body);
    const req = http.request({ host: '127.0.0.1', port, path, method, headers: { 'content-type': 'application/json', ...(data ? { 'content-length': Buffer.byteLength(data) } : {}), ...headers } }, (res) => {
      const chunks = [];
      res.on('data', (d) => chunks.push(d));
      res.on('end', () => { const t = Buffer.concat(chunks).toString('utf8'); let json = null; try { json = JSON.parse(t); } catch { /* 빈 응답 */ } resolve({ status: res.statusCode, headers: res.headers, json }); });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}
const closeServer = (s) => new Promise((r) => { s.closeAllConnections?.(); s.close(() => r()); });
/** 임시 HTTP 서버: 시험이 끝나면(성공 · 실패 무관) t.after로 반드시 닫는다 */
async function serve(t, handler) {
  const s = http.createServer((q, r) => {
    Promise.resolve().then(() => handler(q, r)).catch(() => { if (!r.headersSent) r.writeHead(500); r.end(); });
  });
  t.after(() => closeServer(s));
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  return s;
}

let origin;
const seen = [];
async function startOrigin() {
  const page = (title) => `<html><head><meta property="og:title" content="${title}"><meta property="og:site_name" content="시험 뉴스"></head><body><p>본문입니다.</p></body></html>`;
  const server = http.createServer((req, res) => {
    const host = String(req.headers.host || '');
    const path = req.url.split('?')[0];
    seen.push({ host, path });
    const m = /^\/slowhop\/(\d+)$/.exec(path);
    if (m) { setTimeout(() => { res.writeHead(302, { location: `/slowhop/${Number(m[1]) + 1}` }); res.end(); }, 150); return; }
    switch (path) {
      case '/article': res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(page('결제 API 공개 소식'));
      case '/to-hexip': res.writeHead(302, { location: 'https://0x08080808/x' }); return res.end();
      case '/to-intip': res.writeHead(302, { location: 'https://134744072/x' }); return res.end();
      case '/to-backslash': res.writeHead(302, { location: '/\\evil.example.test/x' }); return res.end();
      case '/to-other': res.writeHead(302, { location: 'https://other.example.test/article' }); return res.end();
      case '/to-yt': res.writeHead(302, { location: 'https://www.youtube.com/watch?v=abcdEFGhijk' }); return res.end();
      case '/to-ytch': res.writeHead(302, { location: 'https://www.youtube.com/@ch' }); return res.end();
      case '/to-self': res.writeHead(302, { location: '/article' }); return res.end();
      case '/oembed': res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"title":"AI 영상 정책 변화 정리","author_name":"테스트 채널"}');
      case '/to-hang': res.writeHead(302, { location: 'https://hang.example.test/article' }); return res.end();
      case '/euc-header': res.writeHead(200, { 'content-type': 'text/html; charset=EUC-KR' }); return res.end(Buffer.concat([Buffer.from('<html><head><meta property="og:title" content="'), EUC_TITLE, Buffer.from('"></head><body></body></html>')]));
      case '/euc-meta': res.writeHead(200, { 'content-type': 'text/html' }); return res.end(Buffer.concat([Buffer.from('<html><head><meta charset="cp949"><meta property="og:title" content="'), EUC_TITLE2, Buffer.from('"></head><body></body></html>')]));
      default: res.writeHead(404); return res.end();
    }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return server;
}
function fakeResolver(map = {}) {
  const calls = [];
  const fn = async (host) => { calls.push(host); const v = map[host]; return typeof v === 'function' ? v() : v || ['127.0.0.1']; };
  fn.calls = calls;
  return fn;
}
const loopbackPolicy = (ip) => ip === '127.0.0.1' || isGlobalUnicastIp(ip);
function makeService(extra = {}) {
  const env = { clock: extra.start ?? T0, lookups: [] };
  const base = { request: http.request, port: origin.address().port, secure: false };
  const transport = extra.transport ? extra.transport(env, base) : base;
  env.svc = createMetaService({
    secret: Buffer.from('test-secret-key-0123456789abcdef'), resolver: extra.resolver || fakeResolver(), ipPolicy: loopbackPolicy, transport,
    now: () => env.clock, sleepUntil: async (t) => { env.clock = Math.max(env.clock, t); }, onLookup: (h) => env.lookups.push(h), limits: extra.limits || META_LIMITS,
    ...(extra.ipOf ? { ipOf: extra.ipOf } : {}), dbPath: extra.dbPath,
  });
  return env;
}

test.before(async () => { origin = await startOrigin(); });
test.after(async () => { try { await closeServer(origin); } finally { for (const d of tmpDirs) safeRm(d); } });

// ═════════════ 다듬기 관문 ═════════════
const GOOD_CARD = { sid: 'cd_0123456789ab', kind: 'opportunity', goalName: '솔리오 구독 전환 높이기', title: '결제 API 공개 12월 12일까지 신청', siteName: '테스트 뉴스', facts: ['신청은 12월 12일까지 받습니다.'], sensitivity: 'daily_taste', thirdParty: false };
const payload = (cards = [GOOD_CARD], key = `rf_${randomUUID()}`) => ({ idempotencyKey: key, cards });
const goodProvider = () => {
  const p = async ({ cards }) => { p.calls += 1; return { cards: cards.map((c) => ({ sid: c.sid, why: `${c.goalName}에 바로 쓸 수 있는 소식입니다. 12월 12일까지 신청할 수 있습니다.`, facts: c.facts })), bridges: ['다음 소식입니다.'] }; };
  p.calls = 0;
  return p;
};
const sessionOf = async (req) => (req.headers['x-test-member'] ? { memberHash: String(req.headers['x-test-member']) } : null);

test('GB6/B3: sensitive_derived는 422 SENSITIVE_BLOCKED, 닫힌 목록 밖 민감도는 400', async () => {
  const provider = goodProvider();
  const db = createMemoryLedgerDb();
  const gw = createRefineGateway({ db, provider, now: () => T0 });
  await assert.rejects(gw.refine({ memberHash: 'm1', body: payload([{ ...GOOD_CARD, sensitivity: 'sensitive_derived' }]) }), (e) => e.status === 422 && e.errorCode === 'SENSITIVE_BLOCKED');
  for (const bad of ['', 'secret', 'DAILY_TASTE']) {
    await assert.rejects(gw.refine({ memberHash: 'm1', body: payload([{ ...GOOD_CARD, sensitivity: bad }]) }), (e) => e.status === 400 && e.errorCode === 'VALUE', bad);
  }
  assert.equal((await gw.refine({ memberHash: 'm1', body: payload([{ ...GOOD_CARD, sensitivity: 'work_strength' }]) })).status, 200);
  assert.equal(provider.calls, 1);
});

test('GB9: 카드 글(목표 · 제목 · 사이트 · 사실)에 평문 개인정보 · 신원 번호가 있으면 422, 공급자 0 · 과금 0', async () => {
  const provider = goodProvider();
  const db = createMemoryLedgerDb();
  const gw = createRefineGateway({ db, provider, now: () => T0 });
  const cases = [
    { goalName: '문의 010-1234-5678 연락' },
    { title: '주민번호 900101-1234567 유출 사건' },
    { siteName: 'a.b@mail.test' },
    { facts: ['계좌 110-123-456789로 입금'] },
    { facts: ['정상 사실', '9001011234567 주민등록번호: 9001011234567'] },
  ];
  for (const c of cases) {
    await assert.rejects(gw.refine({ memberHash: 'm2', body: payload([{ ...GOOD_CARD, ...c }]) }), (e) => e.status === 422 && e.errorCode === 'SENSITIVE_BLOCKED', JSON.stringify(c));
  }
  assert.equal(provider.calls, 0);
  assert.equal(db.rows.size, 0);
});

test('GB6: hasUrl은 스킴 없는 도메인/경로와 //host/path도 잡는다', async () => {
  for (const s of ['자세히 example.com/news', 'news.naver.com/main?x=1', '//evil.example.test/path', '출처 //cdn.test', 'see www.example.com', 'http://a.test', 'HTTPS://A.TEST/x']) assert.equal(hasUrl(s), true, s);
  for (const s of ['신청은 12월 12일까지 받습니다.', '유료 전환율 3.5% 상승', '1/2 분기 실적', 'A // B 비교', '⟪PII_ab12cd:phone:1⟫ 연락', '버전 2.0 출시']) assert.equal(hasUrl(s), false, s);
  const provider = goodProvider();
  const gw = createRefineGateway({ provider, now: () => T0 });
  for (const facts of [['기사 example.com/news 참고'], ['//evil.example.test/a 참고']]) {
    await assert.rejects(gw.refine({ memberHash: 'm3', body: payload([{ ...GOOD_CARD, facts }]) }), (e) => e.status === 400);
  }
  assert.equal(provider.calls, 0);
});

test('r1-2 보정: hasUrl은 알려진 TLD · www. · //host/path · IPv4/포트만 주소로 보고 Node.js/Bun 같은 기술명은 통과시킨다', async () => {
  for (const s of ['Node.js/Bun 비교', 'Next.js/React로 옮김', 'Vue.js/Nuxt 전환', 'Express.js/Koa', 'socket.io는 별개', '버전 1.2.3.4 출시', 'A.B/C 분할']) assert.equal(hasUrl(s), false, s);
  for (const s of ['example.com/news', '자세히 example.com/news 참고', '//evil.com/x', 'news.example.co.kr/a?b=1', 'a.github.io/x', 'shop.example.store#top', 'example.com:8443', '127.0.0.1:8080', '10.0.0.1/admin', 'www.naver.com']) assert.equal(hasUrl(s), true, s);
  const provider = goodProvider();
  const gw = createRefineGateway({ provider, now: () => T0 });
  const ok = await gw.refine({ memberHash: 'm_tech', body: payload([{ ...GOOD_CARD, facts: ['Node.js/Bun 런타임 비교 글입니다.'] }]) });
  assert.equal(ok.status, 200, '기술명 사실은 400이 아니다');
  const callsAfterOk = provider.calls;
  for (const facts of [['기사 example.com/news 참고'], ['//evil.com/x 참고']]) {
    await assert.rejects(gw.refine({ memberHash: 'm_tech', body: payload([{ ...GOOD_CARD, facts }]) }), (e) => e.status === 400 && e.errorCode === 'VALUE');
  }
  assert.equal(provider.calls, callsAfterOk, '주소 사실은 공급자 0회');
});

test('GB10: sid(≤32 · 영숫자_-) · kind 4종 · sensitivity 닫힌 목록 검사, 글자 수에 sid · kind · sensitivity 포함', async () => {
  const gw = createRefineGateway({ provider: goodProvider(), now: () => T0 });
  const bad = [{ sid: 'a'.repeat(33) }, { sid: 'cd 1' }, { sid: 'cd/1' }, { sid: '' }, { sid: 'cd_한글' }, { kind: 'news' }, { kind: 'OPPORTUNITY' }, { sensitivity: 'raw' }];
  for (const b of bad) await assert.rejects(gw.refine({ memberHash: 'm4', body: payload([{ ...GOOD_CARD, ...b }]) }), (e) => e.status === 400 && e.errorCode === 'VALUE', JSON.stringify(b));
  for (const kind of ['opportunity', 'risk', 'evidence', 'none']) assert.equal((await createRefineGateway({ provider: goodProvider(), now: () => T0 }).refine({ memberHash: 'm4', body: payload([{ ...GOOD_CARD, kind }]) })).status, 200, kind);
  // 같은 sid 두 장도 거절
  await assert.rejects(gw.refine({ memberHash: 'm4', body: payload([GOOD_CARD, GOOD_CARD]) }), (e) => e.status === 400);
  // 본문 글자만 450자 이하지만 sid · kind · sensitivity를 더하면 넘는 카드
  const sid = 'cd_' + 'a'.repeat(29);
  const base = GOOD_CARD.goalName.length + GOOD_CARD.siteName.length + GOOD_CARD.facts.join('').length;
  const title = '가'.repeat(450 - base);
  await assert.rejects(gw.refine({ memberHash: 'm4', body: payload([{ ...GOOD_CARD, sid, title }]) }), (e) => e.status === 400);
  const fits = '가'.repeat(450 - base - sid.length - 'opportunity'.length - 'daily_taste'.length);
  assert.equal((await gw.refine({ memberHash: 'm4b', body: payload([{ ...GOOD_CARD, sid, title: fits }]) })).status, 200);
});

test('GB7: createSqliteLedgerDb는 표를 만들고, 다시 열어도 장부가 남고, fn이 던지면 되돌린다', async () => {
  const file = tmpDb('ledger.sqlite');
  let db, again;
  try {
  db = createSqliteLedgerDb(file);
  const gw = createRefineGateway({ db, provider: goodProvider(), now: () => T0 });
  assert.equal((await gw.refine({ memberHash: 'mq1', body: payload() })).status, 200);
  await assert.rejects(db.transaction((tx) => { tx.set('g:d:2026-12-09', { krw: 99999 }); throw new Error('boom'); }));
  assert.equal(db.rows.get('g:d:2026-12-09').krw, 50);
  db.close();
  again = createSqliteLedgerDb(file);
  assert.equal(again.rows.get('m:mq1:d:2026-12-09').count, 1);
  assert.equal(again.rows.get('g:d:2026-12-09').krw, 50);
  const gw2 = createRefineGateway({ db: again, provider: goodProvider(), now: () => T0 });
  assert.equal((await gw2.refine({ memberHash: 'mq1', body: payload() })).status, 200);
  assert.equal((await gw2.refine({ memberHash: 'mq1', body: payload() })).body.errorCode, 'BUDGET_DAILY_LIMIT');
  } finally {
    for (const x of [db, again]) { try { x?.close(); } catch { /* 이미 닫힘 */ } }
  }
});

test('GB7: SQLite 장부도 동시 경쟁에서 전체 ₩5,000을 넘지 않는다(원자 선점)', async () => {
  const db = createSqliteLedgerDb(tmpDb('race.sqlite'));
  try {
  const provider = goodProvider();
  const gw = createRefineGateway({ db, provider, now: () => T0 });
  const rs = await Promise.all(Array.from({ length: 130 }, (_, i) => gw.refine({ memberHash: `mr${i}`, body: payload() })));
  assert.equal(rs.filter((r) => r.status === 200).length, 100);
  assert.ok(rs.filter((r) => r.status === 429).every((r) => r.body.errorCode === 'BUDGET_GLOBAL_LIMIT'));
  assert.equal(db.rows.get('g:d:2026-12-09').krw, 5000);
  assert.equal(provider.calls, 100);
  } finally { try { db.close(); } catch { /* 이미 닫힘 */ } }
});

test('GB8: 진행 중 예약이 있는 회원이 탈퇴해도, 그 뒤 5xx · 연결 거절 환불은 전체 합계를 정확히 돌려준다', async () => {
  for (const failure of [{ kind: 'http', status: 503 }, { kind: 'connect_refused' }]) {
    const db = createMemoryLedgerDb();
    let rejectCall;
    const provider = () => new Promise((_, rej) => { rejectCall = rej; });
    const gw = createRefineGateway({ db, provider, now: () => T0 });
    const member = 'abcdef0123456789';
    await createRefineGateway({ db, provider: goodProvider(), now: () => T0 }).refine({ memberHash: 'other0123456789a', body: payload() });
    const pending = gw.refine({ memberHash: member, body: payload() });
    while (!rejectCall) await new Promise((r) => setImmediate(r));
    assert.equal(db.rows.get('g:d:2026-12-09').krw, 100);
    await purgeMemberCostLedger(db, member);
    assert.ok(![...db.rows.keys()].some((k) => k.includes(member)));
    assert.ok(![...db.rows.values()].some((v) => v && v.memberHash === member));
    rejectCall(Object.assign(new Error('x'), failure));
    const out = await pending;
    assert.equal(out.status, 502);
    assert.equal(out.body.refunded, true);
    assert.equal(db.rows.get('g:d:2026-12-09').krw, 50, JSON.stringify(failure));
    assert.ok(![...db.rows.values()].some((v) => v && v.memberHash === member));
  }
});

test('B12/GD3: 멱등 열쇠는 회원 범위, 환불된 실패와 429는 같은 열쇠로 다시 시도할 수 있다', async () => {
  const provider = goodProvider();
  const gw = createRefineGateway({ provider, now: () => T0 });
  const key = `rf_${randomUUID()}`;
  await gw.refine({ memberHash: 'ma', body: payload([GOOD_CARD], key) });
  await gw.refine({ memberHash: 'mb', body: payload([GOOD_CARD], key) });
  assert.equal(provider.calls, 2);

  let fails = 1;
  const flaky = async (x) => { if (fails-- > 0) throw Object.assign(new Error('x'), { kind: 'http', status: 503 }); return goodProvider()(x); };
  const db = createMemoryLedgerDb();
  const gw2 = createRefineGateway({ db, provider: flaky, now: () => T0 });
  const k2 = `rf_${randomUUID()}`;
  const first = await gw2.refine({ memberHash: 'mc', body: payload([GOOD_CARD], k2) });
  assert.equal(first.status, 502); assert.equal(first.body.refunded, true);
  const retry = await gw2.refine({ memberHash: 'mc', body: payload([GOOD_CARD], k2) });
  assert.equal(retry.status, 200);
  assert.equal(db.rows.get('m:mc:d:2026-12-09').count, 1);

  // 타임아웃(비환불)은 표에 남아 다시 과금하지 않는다
  const hang = createRefineGateway({ provider: () => new Promise(() => {}), now: () => T0, providerTimeoutMs: 20 });
  const k3 = `rf_${randomUUID()}`;
  const t1 = await hang.refine({ memberHash: 'md', body: payload([GOOD_CARD], k3) });
  assert.equal(t1.status, 504);
  assert.deepEqual(await hang.refine({ memberHash: 'md', body: payload([GOOD_CARD], k3) }), t1);

  // 429는 다음 날 같은 열쇠로 다시 된다
  let clock = T0;
  const gw3 = createRefineGateway({ provider: goodProvider(), now: () => clock });
  await gw3.refine({ memberHash: 'me', body: payload() });
  await gw3.refine({ memberHash: 'me', body: payload() });
  const k4 = `rf_${randomUUID()}`;
  assert.equal((await gw3.refine({ memberHash: 'me', body: payload([GOOD_CARD], k4) })).status, 429);
  clock = T0 + DAY;
  assert.equal((await gw3.refine({ memberHash: 'me', body: payload([GOOD_CARD], k4) })).status, 200);
});

test('B14/GB35: 단일 handle이 /filter/refine · /internal/account-deleted를 나누고 CORS 사전 요청은 204', async (t) => {
  const db = createMemoryLedgerDb();
  const gw = createRefineGateway({ db, provider: goodProvider(), verifySession: sessionOf, now: () => T0, internalSecret: 'hook-secret-1234' });
  const s = await serve(t, (q, r) => gw.handle(q, r));
  const port = s.address().port;
  const pre = await call(port, '/filter/refine', { method: 'OPTIONS', headers: { origin: 'https://filter.synk.im', 'access-control-request-method': 'POST' } });
  assert.equal(pre.status, 204);
  assert.equal(pre.headers['access-control-allow-origin'], 'https://filter.synk.im');
  assert.equal(pre.headers['access-control-allow-credentials'], 'true');
  assert.match(pre.headers['access-control-allow-headers'], /X-SYNK-Filter-Client/i);
  const evilPre = await call(port, '/filter/refine', { method: 'OPTIONS', headers: { origin: 'https://evil.example.test' } });
  assert.equal(evilPre.headers['access-control-allow-origin'], undefined);
  const member = 'a1b2c3d4e5f60718';
  for (const o of ['https://filter.synk.im', 'https://synk.im']) {
    const r = await call(port, '/filter/refine', { headers: { origin: o, 'x-synk-filter-client': '1', 'x-test-member': member }, body: payload() });
    assert.equal(r.status, 200, o);
    assert.equal(r.headers['access-control-allow-origin'], o);
  }
  const del = await call(port, '/internal/account-deleted', { headers: { 'x-synk-internal': 'hook-secret-1234' }, body: { memberHash: member } });
  assert.equal(del.status, 200);
  assert.ok(del.json.deleted > 0);
  assert.equal(gw.idemSize(), 0);
  assert.equal((await call(port, '/nope', { body: {} })).status, 404);
});

// ── 단독 실행 입구(pathToFileURL) ──
async function freePort() {
  const s = net.createServer();
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const { port } = s.address();
  await new Promise((r) => s.close(r));
  return port;
}
async function runStandalone(file, env, path, headers) {
  const port = await freePort();
  const child = spawn(process.execPath, [join(SERVER_DIR, file)], { env: { ...process.env, ...env, PORT: String(port) }, stdio: 'ignore' });
  try {
    for (let i = 0; i < 100; i += 1) {
      try { return await call(port, path, { method: 'OPTIONS', headers }); } catch { await new Promise((r) => setTimeout(r, 50)); }
    }
    throw new Error(`${file} did not listen`);
  } finally { child.kill(); await new Promise((r) => (child.exitCode != null || child.signalCode ? r() : child.once('exit', r))); }
}
test('B14/GB35: 세 서버는 node <파일>로 단독 실행하면 듣는다(pathToFileURL 입구)', async () => {
  for (const f of ['refine-gateway.mjs', 'meta-fetcher.mjs', 'metrics-endpoint.mjs']) {
    const src = readFileSync(join(SERVER_DIR, f), 'utf8');
    assert.match(src, /import\.meta\.url === pathToFileURL\(process\.argv\[1\]\)\.href/, f);
  }
  const headers = { origin: 'https://filter.synk.im' };
  const r1 = await runStandalone('refine-gateway.mjs', { LEDGER_DB_PATH: tmpDb('standalone-ledger.sqlite'), SYNK_SESSION_SECRET: 's'.repeat(32), SYNK_INTERNAL_SECRET: 'i'.repeat(32), REFINE_PROVIDER_URL: 'http://127.0.0.1:9/' }, '/filter/refine', headers);
  assert.equal(r1.status, 204);
  const r2 = await runStandalone('meta-fetcher.mjs', { META_TOKEN_SECRET: Buffer.alloc(32, 7).toString('base64') }, '/filter/meta', headers);
  assert.equal(r2.status, 204);
  assert.equal(r2.headers['access-control-allow-origin'], 'https://filter.synk.im');
  const r3 = await runStandalone('metrics-endpoint.mjs', { METRICS_DB_PATH: tmpDb('standalone-metrics.sqlite') }, '/filter/metrics', headers);
  assert.equal(r3.status, 204);
  // GB27 · GC1: 필수 환경변수가 없거나 짧으면 듣지 않고 1로 끝난다
  for (const [f, env] of [['meta-fetcher.mjs', { META_TOKEN_SECRET: '' }], ['meta-fetcher.mjs', { META_TOKEN_SECRET: 'c2hvcnQ=' }], ['refine-gateway.mjs', { SYNK_SESSION_SECRET: '' }]]) {
    const child = spawn(process.execPath, [join(SERVER_DIR, f)], { env: { ...process.env, ...env, PORT: '0' }, stdio: 'ignore' });
    assert.equal(await new Promise((ok) => child.once('exit', ok)), 1, f);
  }
});

// ═════════════ r3 회귀: 다듬기 관문 ═════════════
const MEMBER = 'a1b2c3d4e5f60718';
const signed = (p, secret = 's'.repeat(32)) => { const b = Buffer.from(JSON.stringify(p)).toString('base64url'); return `synk_session=${b}.${createHmac('sha256', secret).update(b).digest('base64url')}`; };
test('GC1: 세션 쿠키는 서명 · 만료를 검사하고, HTTP 공급자는 실패 종류를 나눈다', async (t) => {
  const v = createSessionVerifier({ secret: 's'.repeat(32), now: () => T0 });
  const ask = (cookie) => v({ headers: { cookie } });
  assert.deepEqual(await ask(`a=1; ${signed({ memberHash: MEMBER, exp: T0 + 1000 })}`), { memberHash: MEMBER });
  for (const bad of ['', signed({ memberHash: MEMBER, exp: T0 }), signed({ memberHash: MEMBER, exp: T0 + 1000 }, 'x'.repeat(32)), signed({ memberHash: MEMBER, exp: T0 + 31 * DAY })]) assert.equal(await ask(bad), null, bad);
  const s = await serve(t, (q, r) => { r.writeHead(q.url === '/ok' ? 200 : 503, { 'content-type': 'application/json' }); r.end('{"cards":[]}'); });
  const at = (p) => createHttpProvider(`http://127.0.0.1:${s.address().port}${p}`)({ cards: [] });
  assert.deepEqual(await at('/ok'), { cards: [] });
  await assert.rejects(at('/x'), (e) => e.kind === 'http' && e.status === 503);
  await assert.rejects(createHttpProvider(`http://127.0.0.1:${await freePort()}/`)({ cards: [] }), (e) => e.kind === 'connect_refused');
});

test('GC2: 두 연결이 같은 장부를 써도 갱신을 잃지 않고, 비동기 트랜잭션은 거절한다', async () => {
  const file = tmpDb('two.sqlite'), a = createSqliteLedgerDb(file), b = createSqliteLedgerDb(file);
  try {
    const gws = [a, b].map((db) => createRefineGateway({ db, provider: goodProvider(), now: () => T0 }));
    const rs = await Promise.all(Array.from({ length: 8 }, (_, i) => gws[i % 2].refine({ memberHash: 'same', body: payload() })));
    assert.equal(rs.filter((r) => r.status === 200).length, 2);
    assert.equal(a.rows.get('g:d:2026-12-09').krw, 100);
    await assert.rejects(a.transaction(async () => {}), TypeError);
    // 첫 조회 시점에 이미 쓰기 잠금을 쥔다
    await a.transaction(() => { assert.throws(() => { const { DatabaseSync } = process.getBuiltinModule('node:sqlite'); const c = new DatabaseSync(file); try { c.exec('BEGIN IMMEDIATE'); } finally { c.close(); } }, /locked/); });
  } finally { a.close(); b.close(); }
});

test('GC3/GC4: 대문자 memberHash도 같은 회원이고, 탈퇴한 회원의 옛 세션 예약은 401 · 과금 0', async (t) => {
  const db = createMemoryLedgerDb(), provider = goodProvider();
  const gw = createRefineGateway({ db, provider, verifySession: sessionOf, now: () => T0, internalSecret: 'hook-secret-1234' });
  const port = (await serve(t, (q, r) => gw.handle(q, r))).address().port;
  const ask = (m) => call(port, '/filter/refine', { headers: { origin: 'https://synk.im', 'x-synk-filter-client': '1', 'x-test-member': m }, body: payload() });
  assert.equal((await ask(MEMBER.toUpperCase())).status, 200);
  assert.equal(db.rows.get(`m:${MEMBER}:d:2026-12-09`).count, 1);
  assert.equal((await ask('short')).status, 401);
  assert.equal((await call(port, '/internal/account-deleted', { headers: { 'x-synk-internal': 'hook-secret-1234' }, body: { memberHash: MEMBER.toUpperCase() } })).status, 200);
  assert.equal((await ask(MEMBER)).status, 401);
  assert.equal(provider.calls, 1);
  assert.ok(![...db.rows.keys()].some((k) => k.includes(MEMBER) || k.startsWith('r:')));
});

test('GC5~GC7: 일반 매체 · 목표는 통과, 민감 주제 위조 · 강조 표시 속 주소는 차단, 공급자에는 임시 sid만', async () => {
  for (const s of ['Kakao Corp.', '대표 리더십']) assert.equal(hasPlainPii(s), false, s);
  const seenSids = [];
  const provider = async (x) => { seenSids.push(...x.cards.map((c) => c.sid)); return goodProvider()(x); };
  const gw = createRefineGateway({ provider, now: () => T0 });
  for (const title of ['우울증 진료 기록 정리', '병가 신청 안내', '계좌 비밀번호 메모']) await assert.rejects(gw.refine({ memberHash: 'n1', body: payload([{ ...GOOD_CARD, title }]) }), (e) => e.status === 422, title);
  for (const s of ['_https://a.test/x_', '_www.example.com/a_', '_example.com/reset_', 'example.academy/invite/sample']) assert.equal(hasUrl(s), true, s);
  const r = await gw.refine({ memberHash: 'n1', body: payload([{ ...GOOD_CARD, sid: '010-1234-5678', siteName: 'Kakao Corp.' }]) });
  assert.equal(r.body.cards[0].sid, '010-1234-5678');
  assert.equal(r.body.cards[0].factLock, 'ok');
  assert.deepEqual(seenSids, ['c1']);
});

test('GC12/GC13/GC19: 공급자 504는 비환불 · 멱등 유지, 같은 열쇠 다른 본문은 409, 502에도 CORS', async (t) => {
  let calls = 0;
  const gw = createRefineGateway({ provider: async () => { calls += 1; throw Object.assign(new Error('x'), { kind: 'http', status: 504 }); }, verifySession: sessionOf, now: () => T0 });
  const port = (await serve(t, (q, r) => gw.handle(q, r))).address().port;
  const key = `rf_${randomUUID()}`;
  const ask = (card) => call(port, '/filter/refine', { headers: { origin: 'https://filter.synk.im', 'x-synk-filter-client': '1', 'x-test-member': MEMBER }, body: payload([card], key) });
  const first = await ask(GOOD_CARD);
  assert.equal(first.status, 502);
  assert.equal(first.json.refunded, false);
  assert.equal(first.headers['access-control-allow-origin'], 'https://filter.synk.im');
  assert.deepEqual((await ask(GOOD_CARD)).json, first.json);
  const clash = await ask({ ...GOOD_CARD, title: '다른 제목' });
  assert.equal(clash.status, 409);
  assert.deepEqual(clash.json, { errorCode: 'VALUE' });
  assert.equal(calls, 1);
});

// ═════════════ 메타 페처 ═════════════
test('GB22: dbPath를 주면 일일 한도가 재시작 뒤에도 이어진다', async () => {
  const dbPath = tmpDb('meta.sqlite'), limits = { ...META_LIMITS, tokenPerDay: 1 };
  const run = async (n) => { const env = makeService({ dbPath, limits }); try { return (await env.svc.fetchBatch([`https://news.example.test/article?id=${n}`], { tokenId: 't', ip: '1.1.1.1' }))[0].errorCode; } finally { env.svc.close(); } };
  assert.equal(await run(1), null);
  assert.equal(await run(2), 'FETCH_RATE_LIMIT_DAILY');
});

test('GB23/GB24/B2: 요청 동시성 대기는 호스트 6초에 넣지 않고, 같은 호스트 리다이렉트도 버킷을 쓴다', async () => {
  // 서로 다른 호스트 3곳을 한 번에 하나씩, 읽기마다 7초: 뒤 주소도 rate_limited가 아니다
  const env = makeService({ limits: { ...META_LIMITS, perRequestConcurrency: 1 }, transport: (e, base) => ({ ...base, request: (o, cb) => { e.clock += 7000; return base.request(o, cb); } }) });
  const rs = await env.svc.fetchBatch(['a', 'b', 'c'].map((h) => `https://${h}.example.test/article`), { tokenId: 't', ip: '1.1.1.1' });
  assert.ok(rs.every((r) => r.fetchState === 'ok'), JSON.stringify(rs.map((r) => r.errorCode)));
  const tight = makeService({ limits: { ...META_LIMITS, hostBurst: 1, hostRatePerSec: 0.1 } });
  const [r] = await tight.svc.fetchBatch(['https://news.example.test/to-self'], { tokenId: 't', ip: '1.1.1.1' });
  assert.equal(r.reasonCode, 'rate_limited');
  assert.equal(tight.svc.usage('t').day, 0);
});

test('GB25: 호스트 칸을 못 잡으면 시간 안에 기다림을 풀고 차감하지 않는다(실제 시계)', async () => {
  let hold;
  const env = makeService({ limits: { ...META_LIMITS, hostConcurrency: 1, hostMaxWaitMs: 60 }, resolver: fakeResolver({ 'news.example.test': () => new Promise((r) => { hold = () => r(['127.0.0.1']); }) }) });
  const first = env.svc.fetchBatch(['https://news.example.test/article'], { tokenId: 'a', ip: '1.1.1.1' });
  const [late] = await env.svc.fetchBatch(['https://news.example.test/article?id=2'], { tokenId: 'b', ip: '1.1.1.2' });
  assert.equal(late.reasonCode, 'rate_limited');
  assert.equal(env.svc.usage('b').day, 0);
  assert.equal(env.svc.sweepNow().hostWaiters, 0);
  hold();
  assert.equal((await first)[0].fetchState, 'ok');
  assert.equal(env.svc.sweepNow().hostActive, 0);
});

test('GB26: 리다이렉트 목적지가 유튜브면 영상은 oEmbed만, 채널은 읽지 않는다', async () => {
  const env = makeService();
  seen.length = 0;
  const [v, c] = await env.svc.fetchBatch(['https://news.example.test/to-yt', 'https://news.example.test/to-ytch'], { tokenId: 't', ip: '1.1.1.1' });
  assert.equal(v.title, 'AI 영상 정책 변화 정리');
  assert.equal(v.finalUrl, 'https://www.youtube.com/watch?v=abcdEFGhijk');
  assert.equal(c.fetchState, 'unreadable');
  assert.equal(c.errorCode, 'FETCH_FAILED');
  assert.deepEqual(seen.filter((x) => x.host === 'www.youtube.com').map((x) => x.path), ['/oembed']);
});

test('GB14: 리다이렉트 Location 원문(16진 · 정수 IP)을 정규화 전에 guardUrl로 막는다, 연결 0', async () => {
  for (const p of ['/to-hexip', '/to-intip']) {
    const env = makeService();
    seen.length = 0;
    const [r] = await env.svc.fetchBatch([`https://news.example.test${p}`], { tokenId: 't', ip: '1.1.1.1' });
    assert.equal(r.fetchState, 'blocked', p);
    assert.equal(r.reasonCode, 'redirect_blocked', p);
    assert.equal(r.finalUrl, null);
    assert.deepEqual(env.lookups, ['news.example.test'], p); // 8.8.8.8 쪽 연결 0
    assert.equal(seen.length, 1);
  }
  assert.equal(redirectTarget('https://0x08080808/x', new URL('https://a.test/b')), 'https://0x08080808/x');
  assert.equal(redirectTarget('/\\evil.test/x', new URL('https://a.test/b')), 'https://evil.test/x');
  assert.equal(redirectTarget('next?p=2', new URL('https://a.test/dir/b')), 'https://a.test/dir/next?p=2');
  // 상대 경로처럼 보이지만 호스트를 바꾸는 /\host 는 새 호스트로 다시 검사(사설 IP면 막힘)
  const env = makeService({ resolver: fakeResolver({ 'evil.example.test': ['10.0.0.5'] }) });
  const [b] = await env.svc.fetchBatch(['https://news.example.test/to-backslash'], { tokenId: 't', ip: '1.1.1.1' });
  assert.equal(b.reasonCode, 'redirect_blocked');
});

test('GB15/B13: DNS 해석과 모든 홉이 하나의 마감을 나눠 쓴다', async () => {
  const transport = { request: http.request, port: origin.address().port, secure: false };
  // 홉마다 150ms 걸리는 리다이렉트 사슬: 홉당 마감이면 통과하지만 전체 마감 400ms에서 끊긴다
  const t0 = Date.now();
  await assert.rejects(safeFetch('https://news.example.test/slowhop/0', { resolver: fakeResolver(), ipPolicy: loopbackPolicy, transport, limits: { ...META_LIMITS, totalMs: 400, idleMs: 400 } }), (e) => e.code === 'TIMEOUT');
  assert.ok(Date.now() - t0 < 900, `elapsed ${Date.now() - t0}`);
  // 리다이렉트 뒤 DNS가 멈추면 같은 마감으로 TIMEOUT
  const hangResolver = fakeResolver({ 'hang.example.test': () => new Promise(() => {}) });
  const t1 = Date.now();
  await assert.rejects(safeFetch('https://news.example.test/to-hang', { resolver: hangResolver, ipPolicy: loopbackPolicy, transport, limits: { ...META_LIMITS, totalMs: 300, idleMs: 300 } }), (e) => e.code === 'TIMEOUT');
  assert.ok(Date.now() - t1 < 800);
});

test('B13: IPv6 리터럴 Host 머리말은 [주소] 괄호를 유지한다', async () => {
  const hosts = [];
  const port = origin.address().port;
  const transport = { secure: false, port, request: (opts, cb) => { hosts.push(opts.headers.Host); return http.request({ ...opts, host: '127.0.0.1', lookup: undefined }, cb); } };
  const r = await safeFetch('https://[2606:4700::1111]/article', { resolver: fakeResolver(), ipPolicy: () => true, transport });
  assert.equal(r.finalUrl, 'https://[2606:4700::1111]/article');
  assert.deepEqual(hosts, ['[2606:4700::1111]']);
});

test('GB16: 리다이렉트로 바뀐 최종 호스트에도 같은 호스트 초당 칸이 걸린다', async () => {
  const limits = { ...META_LIMITS, hostBurst: 1, hostRatePerSec: 0.1 };
  const env = makeService({ limits });
  const [direct] = await env.svc.fetchBatch(['https://other.example.test/article'], { tokenId: 't', ip: '1.1.1.1' });
  assert.equal(direct.fetchState, 'ok');
  seen.length = 0;
  const [r] = await env.svc.fetchBatch(['https://news.example.test/to-other'], { tokenId: 't', ip: '1.1.1.1' });
  assert.equal(r.fetchState, 'unreadable');
  assert.equal(r.reasonCode, 'rate_limited');
  assert.ok(r.retryAfterSec >= 1);
  assert.ok(!seen.some((x) => x.host === 'other.example.test'));
});

test('GB16: 리다이렉트 호스트의 동시 칸도 잡는다(서로 기다림 없이 끝난다)', async () => {
  const limits = { ...META_LIMITS, hostConcurrency: 1 };
  const env = makeService({ limits });
  const rs = await Promise.all([
    env.svc.fetchBatch(['https://news.example.test/to-other'], { tokenId: 'x', ip: '1.1.1.1' }),
    env.svc.fetchBatch(['https://other.example.test/article?x=1'], { tokenId: 'y', ip: '1.1.1.2' }),
    env.svc.fetchBatch(['https://other.example.test/to-other'], { tokenId: 'z', ip: '1.1.1.3' }),
  ]);
  assert.ok(rs.flat().every((r) => r.fetchState === 'ok'), JSON.stringify(rs.flat().map((r) => r.errorCode)));
  const left = env.svc.sweepNow();
  assert.equal(left.hostActive, 0);
  assert.equal(left.hostWaiters, 0);
});

test('GB17: 실제 대기(동시 칸 포함)가 6초를 넘으면 차감 전에 rate_limited로 끝낸다', async () => {
  const limits = { ...META_LIMITS, hostConcurrency: 1, perRequestHostConcurrency: 1 };
  // 읽기 한 번에 7초가 걸리는 느린 호스트(가짜 시계)
  const env = makeService({ limits, transport: (e, base) => ({ ...base, request: (o, cb) => { e.clock += 7000; return base.request(o, cb); } }) });
  const [a, b] = await Promise.all([
    env.svc.fetchBatch(['https://news.example.test/article'], { tokenId: 'first', ip: '1.1.1.1' }),
    env.svc.fetchBatch(['https://news.example.test/article?id=2'], { tokenId: 'second', ip: '1.1.1.2' }),
  ]);
  assert.equal(a[0].fetchState, 'ok');
  assert.equal(b[0].fetchState, 'unreadable');
  assert.equal(b[0].reasonCode, 'rate_limited');
  assert.equal(b[0].errorCode, 'FETCH_RATE_LIMIT_MINUTE');
  assert.ok(b[0].retryAfterSec >= 1);
  assert.equal(env.svc.usage('first').day, 1);
  assert.equal(env.svc.usage('second').day, 0);
  assert.equal(env.svc.usage('first').global, 1);
});

test('GB18/B9: 신뢰 IP는 X-Forwarded-For 오른쪽에서 TRUST_PROXY_HOPS번째, 0이면 소켓 주소', async (t) => {
  const req = (xff, sock = '10.9.9.9') => ({ headers: xff == null ? {} : { 'x-forwarded-for': xff }, socket: { remoteAddress: sock } });
  assert.equal(trustedClientIp(req('6.6.6.6, 1.1.1.1, 2.2.2.2'), 1), '2.2.2.2');
  assert.equal(trustedClientIp(req('6.6.6.6, 1.1.1.1, 2.2.2.2'), 2), '1.1.1.1');
  assert.equal(trustedClientIp(req('6.6.6.6, 1.1.1.1, 2.2.2.2'), 0), '10.9.9.9');
  assert.equal(trustedClientIp(req(null), 1), '10.9.9.9');
  assert.equal(trustedClientIp(req('1.1.1.1'), 5), '1.1.1.1');
  assert.equal(trustedClientIp(req('1.1.1.1')), '10.9.9.9'); // 기본 0단
  // 프록시 1단: 왼쪽 값을 바꿔치기해도 같은 IP로 센다
  const env = makeService({ ipOf: (q) => trustedClientIp(q, 1) });
  const s = await serve(t, (q, r) => env.svc.handle(q, r));
  const port = s.address().port;
  const codes = [];
  for (let i = 0; i < 11; i += 1) codes.push((await call(port, '/filter/meta-token', { headers: { 'x-forwarded-for': `9.9.9.${i}, 3.3.3.3` } })).status);
  assert.deepEqual(codes, [...Array(10).fill(200), 429]);
  assert.equal((await call(port, '/filter/meta-token', { headers: { 'x-forwarded-for': '3.3.3.3, 4.4.4.4' } })).status, 200);
});

test('GB19: 영상 번호 없는 유튜브(채널 · 재생목록)는 HTML을 읽지 않고 unreadable, 차감 0', async () => {
  const env = makeService();
  seen.length = 0;
  const rs = await env.svc.fetchBatch(['https://www.youtube.com/@somechannel', 'https://www.youtube.com/playlist?list=PL0123456789abcdef', 'https://m.youtube.com/', 'https://youtu.be/'], { tokenId: 'yt', ip: '1.1.1.1' });
  assert.ok(rs.every((r) => r.fetchState === 'unreadable' && r.reasonCode === 'fetch_failed'), JSON.stringify(rs.map((r) => r.fetchState)));
  assert.equal(seen.length, 0);
  assert.equal(env.lookups.length, 0);
  assert.equal(env.svc.usage('yt').day, 0);
});

test('GB20: Content-Type · <meta charset>가 euc-kr · cp949면 euc-kr로 푼다', async () => {
  const env = makeService();
  const [h, m] = await env.svc.fetchBatch(['https://news.example.test/euc-header', 'https://news.example.test/euc-meta'], { tokenId: 't', ip: '1.1.1.1' });
  assert.equal(h.title, '한국어 기사 제목 시험');
  assert.equal(m.title, '반도체 수출 소식');
  assert.equal(decodeHtml(EUC_TITLE, 'text/html; charset=ks_c_5601-1987'), '한국어 기사 제목 시험');
  assert.equal(decodeHtml(Buffer.from('<meta http-equiv="Content-Type" content="text/html; charset=x-windows-949">'), ''), '<meta http-equiv="Content-Type" content="text/html; charset=x-windows-949">');
  assert.equal(decodeHtml(Buffer.from('한글', 'utf8'), 'text/html; charset=utf-8'), '한글');
});

test('GB34: 지난 카운터와 쉬는 호스트 버킷은 치워진다(타이머 없이)', async () => {
  const env = makeService();
  await env.svc.fetchBatch(['https://news.example.test/article', 'https://other.example.test/article'], { tokenId: 't', ip: '1.1.1.1' });
  env.svc.issueToken();
  assert.ok(env.svc.counterKeys().length > 0);
  env.clock += 2 * DAY;
  const left = env.svc.sweepNow();
  assert.deepEqual(left, { buckets: 0, hostActive: 0, hostWaiters: 0, minute: 0, day: 0, issue: 0 });
  // 요청이 들어오면 저절로 청소한다
  await env.svc.fetchBatch(['https://news.example.test/article'], { tokenId: 't2', ip: '1.1.1.1' });
  env.clock += 2 * DAY;
  await env.svc.fetchBatch(['javascript:alert(1)'], { tokenId: 't3', ip: '1.1.1.1' });
  assert.equal(env.svc.counterKeys().length, 0);
});

test('CORS: 메타 페처는 filter.synk.im · synk.im만 허용하고 credentials는 주지 않는다', async (t) => {
  const env = makeService();
  const s = await serve(t, (q, r) => env.svc.handle(q, r));
  const port = s.address().port;
  for (const o of ['https://filter.synk.im', 'https://synk.im']) {
    const pre = await call(port, '/filter/meta', { method: 'OPTIONS', headers: { origin: o } });
    assert.equal(pre.status, 204);
    assert.equal(pre.headers['access-control-allow-origin'], o);
    assert.equal(pre.headers['access-control-allow-credentials'], undefined);
  }
  assert.equal((await call(port, '/filter/meta-token', { headers: { origin: 'https://filter.synk.im.evil.test' } })).headers['access-control-allow-origin'], undefined);
});

// ═════════════ 지표 종점 ═════════════
const sessionEv = (i, numbers = { totalItems: 30, read: 30, kept: 3, dropped: 27, rescued: 1, useful: 2, cardsWithFeedback: 3, digestSec: 200 + i }) => ({ eventId: `sess_${String(i).padStart(8, '0')}`, eventCode: 'session_summary', numbers });

test('GB29/B5: 지표 OPTIONS 204 사전 요청과 허용 출처 Access-Control-Allow-Origin', async (t) => {
  const m = createMetricsEndpoint({ now: () => T0 });
  const s = await serve(t, (q, r) => m.handle(q, r));
  const port = s.address().port;
  for (const o of ['https://filter.synk.im', 'https://synk.im']) {
    const pre = await call(port, '/filter/metrics', { method: 'OPTIONS', headers: { origin: o, 'access-control-request-method': 'POST' } });
    assert.equal(pre.status, 204);
    assert.equal(pre.headers['access-control-allow-origin'], o);
    assert.match(pre.headers['access-control-allow-methods'], /POST/);
    const post = await call(port, '/filter/metrics', { headers: { origin: o }, body: { events: [{ eventId: `evt_${o.length}000001`, eventCode: 'brief_open', numbers: { count: 1 } }] } });
    assert.equal(post.status, 200);
    assert.equal(post.headers['access-control-allow-origin'], o);
  }
  const evil = await call(port, '/filter/metrics', { method: 'OPTIONS', headers: { origin: 'https://evil.example.test' } });
  assert.equal(evil.headers['access-control-allow-origin'], undefined);
});

test('GB30: createSqliteMetricsStore는 다시 열어도 사건과 중복 표를 지킨다', () => {
  const file = tmpDb('metrics.sqlite');
  let st, st2;
  try {
  st = createSqliteMetricsStore(file);
  const m = createMetricsEndpoint({ now: () => T0, store: st });
  assert.deepEqual(m.ingest(Array.from({ length: 30 }, (_, i) => sessionEv(i))), { accepted: 30, duplicates: 0 });
  st.close();
  st2 = createSqliteMetricsStore(file);
  const m2 = createMetricsEndpoint({ now: () => T0 + 1000, store: st2 });
  assert.equal(m2.stored(), 30);
  assert.deepEqual(m2.ingest([sessionEv(0)]), { accepted: 0, duplicates: 1 });
  assert.equal(m2.report().verdict, 'ok');
  assert.equal(m2.report().medianDigestSec, 214.5);
  } finally {
    for (const x of [st, st2]) { try { x?.close(); } catch { /* 이미 닫힘 */ } }
  }
});

test('GB31: report()는 지금부터 30일 밖 사건을 뺀다', () => {
  let clock = T0;
  const m = createMetricsEndpoint({ now: () => clock });
  m.ingest(Array.from({ length: 30 }, (_, i) => sessionEv(i)));
  assert.equal(m.report().verdict, 'ok');
  clock = T0 + 31 * DAY;
  const r = m.report();
  assert.equal(r.verdict, SAMPLE_SHORT);
  assert.equal(r.sessions, 0);
  clock = T0 + 20 * DAY;
  m.ingest(Array.from({ length: 10 }, (_, i) => sessionEv(100 + i)));
  clock = T0 + 31 * DAY;
  assert.equal(m.report().sessions, 10);
});

test('GB32: session_summary는 totalItems · keptCards 중 하나가 있어야 하고, 지표 코드 목록은 그대로', () => {
  assert.deepEqual([...METRIC_CODES], ['session_summary', 'card_useful', 'card_discard', 'rescue', 'brief_open', 'refine_used']);
  assert.throws(() => validateMetrics({ events: [sessionEv(1, { read: 3, kept: 1 })] }), (e) => e.status === 400 && e.errorCode === 'VALUE');
  assert.throws(() => validateMetrics({ events: [sessionEv(1, { totalItems: '3' })] }), (e) => e.status === 400);
  assert.equal(validateMetrics({ events: [sessionEv(1, { totalItems: 3 })] }).length, 1);
  assert.equal(validateMetrics({ events: [sessionEv(1, { keptCards: 0 })] }).length, 1);
  assert.equal(validateMetrics({ events: [{ eventId: 'evt_00000001', eventCode: 'card_useful', numbers: { count: 1 } }] }).length, 1);
});

test('GB32: 화면(app.mjs · storage createReporter) 모양 배치를 그대로 받는다: session_summary { totalItems, keptCards } · 나머지 { n: 1 }', async (t) => {
  const m = createMetricsEndpoint({ now: () => T0 });
  const s = await serve(t, (q, r) => m.handle(q, r));
  const port = s.address().port;
  const id = (i) => `mv_${i.toString(16).padStart(16, '0')}`;
  const events = [
    { eventId: id(1), eventCode: 'session_summary', numbers: { totalItems: 12, keptCards: 3 } },
    { eventId: id(2), eventCode: 'session_summary', numbers: { totalItems: 0 } },
    { eventId: id(3), eventCode: 'session_summary', numbers: { keptCards: 0 } },
    ...['card_useful', 'card_discard', 'rescue', 'brief_open', 'refine_used'].map((c, i) => ({ eventId: id(10 + i), eventCode: c, numbers: { n: 1 } })),
  ];
  const r = await call(port, '/filter/metrics', { headers: { origin: 'https://filter.synk.im' }, body: { events } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual(r.json, { accepted: events.length, duplicates: 0 });
  assert.equal(m.stored(), events.length);
});

test('GC14~GC18: 사건 번호는 불투명 형식 · HMAC 저장, 한도는 파일에 남고, 출처 · 형식은 차감 전 거절, 분모 0은 null', async (t) => {
  for (const eventId of ['010-1234-5678', 'ev_01012345678', '01012345678', 'ev_010-1234-5678']) assert.throws(() => validateMetrics({ events: [{ eventId, eventCode: 'rescue', numbers: { n: 1 } }] }), (e) => e.status === 400, eventId);
  const file = tmpDb('limit.sqlite');
  let st = createSqliteMetricsStore(file);
  t.after(() => { try { st.close(); } catch { /* 이미 닫힘 */ } });
  const open = async () => { const m = createMetricsEndpoint({ now: () => T0, store: st }); const { port } = (await serve(t, (q, r) => m.handle(q, r))).address(); return (headers = {}) => call(port, '/filter/metrics', { headers, body: { events: [{ eventId: 'ev_0123456789abcdef', eventCode: 'rescue', numbers: { n: 1 } }] } }); };
  let post = await open();
  assert.equal((await post({ origin: 'https://evil.example.test' })).status, 403);
  assert.equal((await post({ 'content-type': 'text/plain' })).status, 415);
  assert.equal(st.minute.keys().length, 0);
  for (let i = 0; i < 30; i += 1) assert.equal((await post()).status, 200);
  assert.equal(st.hasSeen('ev_0123456789abcdef'), false);
  st.close(); st = createSqliteMetricsStore(file); post = await open();
  assert.equal((await post()).status, 429);
  const rep = (numbers) => { const m = createMetricsEndpoint({ now: () => T0 }); m.ingest(Array.from({ length: 30 }, (_, i) => sessionEv(i, numbers))); return m.report().dropRate; };
  assert.equal(rep({ totalItems: 0, keptCards: 0 }), null);
  assert.equal(rep({ totalItems: 12 }), null);
  assert.equal(rep({ totalItems: 12, keptCards: 3 }), 0.75);
});

// ═════════════ 배치 매니페스트 ═════════════
test('매니페스트: synk-filter-web은 filter.synk.im 독립 출처 정적 웹, CORS 출처는 서비스와 코드에서 한 목록', () => {
  const m = JSON.parse(readFileSync(join(SERVER_DIR, 'deploy-manifest.json'), 'utf8'));
  const want = ['https://filter.synk.im', 'https://synk.im'];
  assert.deepEqual(m.corsOrigins, want);
  const web = m.services.find((s) => s.name === 'synk-filter-web');
  assert.ok(web);
  assert.equal(web.host, 'filter.synk.im');
  assert.equal(web.kind, 'static-web');
  assert.equal(web.independentOrigin, true);
  assert.equal(web.cookieAllowed, false);
  for (const name of ['synk-filter-meta', 'synk-filter-refine', 'synk-filter-metrics']) {
    const s = m.services.find((x) => x.name === name);
    assert.deepEqual(s.cors.allowOrigins, want, name);
  }
  assert.equal(m.services.find((s) => s.name === 'synk-filter-meta').cors.allowCredentials, false);
  assert.equal(m.services.find((s) => s.name === 'synk-filter-metrics').cors.allowCredentials, false);
  assert.equal(m.services.find((s) => s.name === 'synk-filter-refine').cors.allowCredentials, true);
  assert.ok(m.services.find((s) => s.name === 'synk-filter-refine').env.includes('LEDGER_DB_PATH'));
  assert.ok(m.services.find((s) => s.name === 'synk-filter-metrics').env.includes('METRICS_DB_PATH'));
  for (const k of refineMod.REQUIRED_ENV.concat('META_TOKEN_SECRET', 'METRICS_DB_PATH')) assert.ok(m.requiredEnvVars.includes(k), k);
  assert.equal(m.persistentStorage.containerLocalPathIsPersistent, false);
  assert.deepEqual([...metaMod.ALLOWED_ORIGINS], want);
  assert.deepEqual([...refineMod.ALLOWED_ORIGINS], want);
  assert.deepEqual([...metricsMod.ALLOWED_ORIGINS], want);
});

// ═════════════ r3 마감 ═════════════
test('r3 GA1 · GA40: 탈퇴는 대소문자까지 같은 회원만 지우고, 16진 회원 번호는 대소문자를 맞춘다', async () => {
  const { normalizeMemberHash } = refineMod;
  assert.equal(normalizeMemberHash('ABCDEF0123456789'), 'abcdef0123456789');
  assert.equal(normalizeMemberHash('AbCdEfGhIjKlMnOp'), 'AbCdEfGhIjKlMnOp');
  const db = createMemoryLedgerDb(), gw = createRefineGateway({ db, provider: goodProvider(), now: () => T0 });
  for (const m of ['AbCdEfGhIjKlMnOp', 'abcdefghijklmnop', 'abcdef0123456789']) assert.equal((await gw.refine({ memberHash: m, body: payload() })).status, 200, m);
  await purgeMemberCostLedger(db, 'AbCdEfGhIjKlMnOp', T0);
  const keys = () => [...db.rows.keys()];
  assert.ok(!keys().some((k) => k.startsWith('m:AbCdEfGhIjKlMnOp:')));
  assert.ok(keys().some((k) => k.startsWith('m:abcdefghijklmnop:')), '대소문자만 다른 회원은 남는다');
  await purgeMemberCostLedger(db, 'ABCDEF0123456789', T0);
  assert.ok(!keys().some((k) => k.startsWith('m:abcdef0123456789:')));
  assert.equal(db.rows.get('g:d:2026-12-09').krw, 150, '전체 합계는 그대로');
});

test('r3 GA7: 두 장부 모두 끝난 트랜잭션의 tx를 뒤늦게 쓰면 던지고 아무것도 남기지 않는다', async () => {
  for (const db of [createMemoryLedgerDb(), createSqliteLedgerDb(tmpDb('closed.sqlite'))]) {
    let late, rolled;
    await db.transaction((tx) => { late = tx; tx.set('a', { krw: 1 }); });
    await assert.rejects(db.transaction((tx) => { rolled = tx; throw new Error('x'); }));
    for (const tx of [late, rolled]) for (const f of [() => tx.set('b', { krw: 1 }), () => tx.get('a'), () => tx.delete('a'), () => tx.keys()]) assert.throws(f, /transaction closed/);
    assert.deepEqual([...db.rows.keys()], ['a']);
    db.close();
  }
});

test('r3 GA8: 앞 판이 평문으로 적은 사건 번호도 중복으로 본다', () => {
  const st = createSqliteMetricsStore(tmpDb('plain.sqlite'));
  try {
    const m = createMetricsEndpoint({ now: () => T0, store: st }), ev = sessionEv(0);
    st.markSeen(ev.eventId, T0 - 1000);
    assert.deepEqual(m.ingest([ev]), { accepted: 0, duplicates: 1 });
    assert.deepEqual(m.ingest([sessionEv(1)]), { accepted: 1, duplicates: 0 });
  } finally { st.close(); }
});
