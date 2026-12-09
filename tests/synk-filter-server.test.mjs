// SYNK Filter 서버 시험: 무쿠키 메타 페처(실제 로컬 루프백 소켓, lookup 고정), 다듬기 관문(원자 원가 장부), 비식별 지표, 배치 매니페스트.
// 외부 네트워크 0: 가짜 기사 서버는 127.0.0.1, 이름 해석은 가짜 resolver, 시계는 가짜 시계. DB 파일은 os.tmpdir()에만 만들고 지운다.
// 모든 임시 HTTP 서버는 serve(t, handler)로 열어 t.after에서 닫는다(중간 단언이 실패해도 소켓 누수 0, D9/GD16).
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { createMetaService, safeFetch, META_LIMITS, USER_AGENT, ALLOWED_ORIGINS as META_ORIGINS } from '../experiences/synk-filter/server/meta-fetcher.mjs';
import { createRefineGateway, createMemoryLedgerDb, createSqliteLedgerDb, purgeMemberCostLedger } from '../experiences/synk-filter/server/refine-gateway.mjs';
import { createMetricsEndpoint, createSqliteMetricsStore, SAMPLE_SHORT, METRICS_LIMITS } from '../experiences/synk-filter/server/metrics-endpoint.mjs';
import { isGlobalUnicastIp } from '../experiences/synk-filter/core/url-guard.mjs';
import { nextDayBoundary, BUDGET } from '../experiences/synk-filter/core/budget.mjs';
import { mergeRefined } from '../experiences/synk-filter/core/brief-script.mjs';

const T0 = Date.UTC(2026, 11, 9, 3, 0, 0); // KST 12:00
const DAY = 24 * 3600 * 1000;
const LONG_PARA = '솔리오 구독 전환을 높이려는 팀을 위한 새 결제 API가 공개되었습니다. 신청은 12월 12일까지 받습니다. 이번 조사에 따르면 유료 전환율이 3.5% 올랐다고 회사는 밝혔다.';
const SECRET_SENTENCE = '이 문장은 본문 깊은 곳에만 있는 아주 긴 원문 문장이라서 어떤 응답 필드에도 그대로 나오면 안 되는 표식 문장입니다 정말로 길게 씁니다';
const DEFAULT_PARAS = [LONG_PARA, '세부 내용은 공식 블로그에서 확인할 수 있습니다. 팀 규모와 상관없이 쓸 수 있다고 회사는 밝혔다. '.repeat(3), SECRET_SENTENCE];
const LONG_PARAS = [LONG_PARA.repeat(3), ...Array.from({ length: 10 }, (_, i) => `${i + 1}번째 문단입니다. ${LONG_PARA}`)];
const PAYWALL_PARAS = ['유료회원전용 독점분석 문단입니다. 반도체 수출 물량이 크게 늘었다고 관계자가 말했다. '.repeat(4), '해저케이블 증설 계획과 위성통신 요금 인하 소식도 함께 실렸다. '.repeat(4)];
const html = ({ title = '결제 API 공개, 구독 전환 도구 신청 시작', paras = DEFAULT_PARAS, extraHead = '' } = {}) =>
  `<html><head><meta property="og:title" content="${title}"><meta property="og:site_name" content="테스트 뉴스"><meta property="article:published_time" content="2026-12-09T01:00:00Z">${extraHead}</head><body><article>${paras.map((p) => `<p>${p}</p>`).join('')}</article></body></html>`;
const canonicalHtml = (href) => html({ extraHead: `<link rel="canonical" href="${href}">` });
const EUC_TITLE = Buffer.from('c7d1b1b9beee20b1e2bbe720c1a6b8f120bdc3c7e8', 'hex'); // 「한국어 기사 제목 시험」 euc-kr
/** 시험 코드가 직접 센 본문 글자 수(공백 제외) */
const bodyLenOf = (paras) => paras.join('\n').replace(/\s+/g, '').length;

let origin; // 가짜 기사 서버
const seen = [];
let conns = 0; // 가짜 기사 서버가 받은 실제 TCP 연결 수
async function startOrigin() {
  const server = http.createServer((req, res) => {
    const host = String(req.headers.host || '');
    const path = req.url;
    seen.push({ host, path, headers: { ...req.headers } });
    const htmlOut = (body, extra = {}) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', ...extra }); res.end(body); };
    const redirect = (location) => { res.writeHead(302, { location }); res.end(); };
    const m = /^\/r\/(\d+)$/.exec(path.split('?')[0]);
    if (m) {
      const k = Number(m[1]);
      return redirect(k > 0 ? `https://news.example.test/r/${k - 1}` : 'https://news.example.test/article');
    }
    switch (path.split('?')[0]) {
      case '/article': return htmlOut(html());
      case '/long': return htmlOut(html({ paras: LONG_PARAS }));
      case '/canonical': return htmlOut(canonicalHtml('https://news.example.test/article'));
      case '/canonical-rel': return htmlOut(canonicalHtml('/article'));
      case '/canonical-sub': return htmlOut(canonicalHtml('https://www.example.test/article'));
      case '/canonical-other': return htmlOut(canonicalHtml('https://other.example.org/x'));
      case '/canonical-gh-other': return htmlOut(canonicalHtml('https://other.github.io/x'));
      case '/canonical-gh-same': return htmlOut(canonicalHtml('https://kim.github.io/post'));
      case '/canonical-token': return htmlOut(canonicalHtml('https://news.example.test/a?token=CANONSECRET123'));
      case '/canonical-private': return htmlOut(canonicalHtml('https://10.0.0.1/admin'));
      case '/canonical-loopback': return htmlOut(canonicalHtml('https://127.0.0.1/article'));
      case '/canonical-meta': return htmlOut(canonicalHtml('https://169.254.169.254/latest/meta-data'));
      case '/canonical-http': return htmlOut(canonicalHtml('http://news.example.test/article'));
      case '/canonical-js': return htmlOut(canonicalHtml('javascript:alert(1)'));
      case '/to-meta': return redirect('https://169.254.169.254/latest/meta-data?token=abc');
      case '/to-meta-secret': return redirect('https://169.254.169.254/latest/SECRETH0?token=SECRETH0');
      case '/to-http': return redirect('http://news.example.test/article');
      case '/to-caution': return redirect('https://naverr.com/article');
      case '/nosnippet': return htmlOut(html({ extraHead: '<meta name="robots" content="nosnippet">' }));
      case '/xrobots': return htmlOut(html(), { 'x-robots-tag': 'nosnippet' });
      case '/paywall': return htmlOut(html({ extraHead: '<script type="application/ld+json">{"@type":"NewsArticle","headline":"유료 기사","isAccessibleForFree":false}</script>' }));
      case '/paywall-long': return htmlOut(html({ title: '유료 기사 제목', paras: PAYWALL_PARAS, extraHead: '<script type="application/ld+json">{"@type":"NewsArticle","headline":"유료 기사 제목","isAccessibleForFree":false}</script>' }));
      case '/short': return htmlOut(html({ paras: ['짧은 단문 기사 본문입니다. 12월 12일까지 신청.'] }));
      case '/pii': return htmlOut(html({ title: '문의 010-1234-5678 주민번호 900101-1234567 사건' }));
      case '/image': res.writeHead(200, { 'content-type': 'image/png' }); return res.end('x');
      case '/euc': res.writeHead(200, { 'content-type': 'text/html; charset=EUC-KR' }); return res.end(Buffer.concat([Buffer.from('<html><head><meta property="og:title" content="'), EUC_TITLE, Buffer.from('"></head><body></body></html>')]));
      case '/oembed': res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ title: 'AI 영상 정책 변화 정리', author_name: '테스트 채널' }));
      case '/slow': return; // 응답하지 않는다(시간 초과 시험)
      default: res.writeHead(404); return res.end();
    }
  });
  server.on('connection', () => { conns += 1; });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return server;
}

function fakeResolver(map = {}) {
  const calls = [];
  const fn = async (host) => { calls.push(host); const v = map[host]; return typeof v === 'function' ? v(calls.filter((h) => h === host).length) : v || ['127.0.0.1']; };
  fn.calls = calls;
  return fn;
}
/** 실제 연결 감시: 바깥으로 나가는 모든 요청(host · path)을 적는 transport */
function spyTransport() {
  const calls = [];
  return { calls, request: (opts, cb) => { calls.push({ host: opts.host, path: opts.path, headers: { ...opts.headers } }); return http.request(opts, cb); }, port: origin.address().port, secure: false };
}
const loopbackPolicy = (ip) => ip === '127.0.0.1' || isGlobalUnicastIp(ip);
const TEST_SECRET = Buffer.from('test-secret-key-0123456789abcdef');
function makeService(extra = {}) {
  let clock = extra.start ?? T0;
  const lookups = [];
  const transport = extra.transport || { request: http.request, port: origin.address().port, secure: false };
  const svc = createMetaService({
    secret: TEST_SECRET, resolver: extra.resolver || fakeResolver(), ipPolicy: loopbackPolicy,
    transport, now: () => clock, sleepUntil: async (t) => { clock = Math.max(clock, t); },
    onLookup: (h) => lookups.push(h), limits: extra.limits || META_LIMITS, ...(extra.hostKeySecret ? { hostKeySecret: extra.hostKeySecret } : {}),
  });
  return { svc, lookups, transport, clock: () => clock, setClock: (t) => { clock = t; } };
}
function call(port, path, { method = 'POST', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const data = body == null ? null : typeof body === 'string' ? body : JSON.stringify(body);
    const req = http.request({ host: '127.0.0.1', port, path, method, agent: false, headers: { 'content-type': 'application/json', ...(data ? { 'content-length': Buffer.byteLength(data) } : {}), ...headers } }, (res) => {
      const chunks = [];
      res.on('data', (d) => chunks.push(d));
      res.on('end', () => { const text = Buffer.concat(chunks).toString('utf8'); let json = null; try { json = JSON.parse(text); } catch { /* 빈 응답 */ } resolve({ status: res.statusCode, headers: res.headers, json, text }); });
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
  return { server: s, port: s.address().port };
}
/** 임시 폴더: t.after로 지운다. SQLite 파일은 시험 본문의 finally에서 먼저 닫고, 지우기 실패(Windows EPERM 등)는 뒤 훅을 막지 않게 삼킨다. */
function tmpFile(t, name) {
  const d = mkdtempSync(join(tmpdir(), 'synk-filter-server-'));
  t.after(() => { try { rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); } catch { /* 정리 실패는 무시 */ } });
  return join(d, name);
}
/** 제품 타이머와 독립된 시험 쪽 상한: ms 안에 끝나지 않으면 실패(멈춤 0) */
function within(promise, ms, label) {
  const signal = AbortSignal.timeout(ms);
  return Promise.race([promise, new Promise((_, rej) => signal.addEventListener('abort', () => rej(new Error(`${label}: ${ms}ms 안에 끝나지 않음`)), { once: true }))]);
}
const RESULT_KEYS = ['canonicalUrl', 'displayUrl', 'errorCode', 'features', 'fetchState', 'finalUrl', 'lede', 'publishedAt', 'reasonCode', 'sensitivity', 'siteName', 'title', 'url', 'urlVerdict'];

test.before(async () => { origin = await startOrigin(); });
test.after(() => closeServer(origin));

// ── 소켓 lookup 고정과 SSRF ──
test('lookup 고정: 검증한 IP로 직접 연결하고 Host는 원래 이름, DNS는 홉당 1회', async () => {
  const resolver = fakeResolver();
  const { svc, lookups } = makeService({ resolver });
  seen.length = 0;
  const [r] = await svc.fetchBatch(['https://news.example.test/article'], { tokenId: 't', ip: '1.1.1.1' });
  assert.equal(r.fetchState, 'ok');
  assert.deepEqual(resolver.calls, ['news.example.test']);
  assert.deepEqual(lookups, ['news.example.test']);
  assert.equal(seen[0].host, 'news.example.test');
});

test('DNS 리바인딩: 두 번째 질의라면 사설 IP를 주는 해석기에도 2차 질의 0회', async () => {
  const resolver = fakeResolver({ 'news.example.test': (n) => (n === 1 ? ['127.0.0.1'] : ['10.0.0.9']) });
  const { svc } = makeService({ resolver });
  const [r] = await svc.fetchBatch(['https://news.example.test/article'], { tokenId: 't', ip: '1.1.1.1' });
  assert.equal(r.fetchState, 'ok');
  assert.equal(resolver.calls.length, 1);
});

test('해석 결과가 사설 IP면 연결 0회로 막는다', async () => {
  const resolver = fakeResolver({ 'evil.example.test': ['10.0.0.5'] });
  const { svc, lookups } = makeService({ resolver });
  seen.length = 0;
  const [r] = await svc.fetchBatch(['https://evil.example.test/article'], { tokenId: 't', ip: '1.1.1.1' });
  assert.equal(r.fetchState, 'blocked');
  assert.equal(r.reasonCode, 'private_network');
  assert.equal(r.finalUrl, null);
  assert.equal(lookups.length, 0);
  assert.equal(seen.length, 0);
});

test('첫 판정이 막음이면 요청 0회, 9종 마스킹(169.254.169.254, javascript:)', async () => {
  const { svc } = makeService();
  seen.length = 0;
  const rs = await svc.fetchBatch(['http://169.254.169.254/latest/meta-data', 'javascript:alert(1)', 'https://news.example.test/u?token=secret'], { tokenId: 't', ip: '1.1.1.1' });
  assert.equal(seen.length, 0);
  assert.equal(rs[0].displayUrl, 'http://169.254.169.254/[보안상 가려진 경로]'.replace('http:', 'https:'));
  assert.equal(rs[1].displayUrl, 'javascript://[보안상 가려진 주소]');
  assert.equal(rs[2].reasonCode, 'url_pii_or_token');
  assert.ok(!JSON.stringify(rs).includes('secret'));
  assert.ok(rs.every((r) => r.fetchState === 'blocked' && r.finalUrl === null && r.canonicalUrl === null));
});

test('리다이렉트 5홉은 통과하고 6홉째는 redirect_blocked', async () => {
  const { svc } = makeService();
  const [ok] = await svc.fetchBatch(['https://news.example.test/r/4'], { tokenId: 't', ip: '1.1.1.1' });
  assert.equal(ok.fetchState, 'ok');
  assert.equal(ok.finalUrl, 'https://news.example.test/article');
  const [bad] = await svc.fetchBatch(['https://news.example.test/r/5'], { tokenId: 't', ip: '1.1.1.1' });
  assert.equal(bad.fetchState, 'blocked');
  assert.equal(bad.reasonCode, 'redirect_blocked');
  assert.equal(bad.finalUrl, null);
});

test('중간 홉이 메타데이터 주소면 즉시 끊고 마스킹, https→http 내려감도 차단', async () => {
  const { svc } = makeService();
  seen.length = 0;
  const [r] = await svc.fetchBatch(['https://news.example.test/to-meta'], { tokenId: 't', ip: '1.1.1.1' });
  assert.equal(r.reasonCode, 'redirect_blocked');
  assert.equal(r.finalUrl, null);
  assert.equal(r.displayUrl, 'https://169.254.169.254/[보안상 가려진 경로]');
  assert.ok(!JSON.stringify(r).includes('token'));
  assert.ok(seen.every((s) => !s.host.startsWith('169.254')));
  const [d] = await svc.fetchBatch(['https://news.example.test/to-http'], { tokenId: 't', ip: '1.1.1.1' });
  assert.equal(d.reasonCode, 'redirect_blocked');
});

test('리다이렉트 홉이 유사 도메인이면 urlVerdict caution으로 올린다', async () => {
  const { svc } = makeService();
  const [r] = await svc.fetchBatch(['https://news.example.test/to-caution'], { tokenId: 't', ip: '1.1.1.1' });
  assert.equal(r.fetchState, 'ok');
  assert.equal(r.urlVerdict, 'caution');
});

test('safeFetch 단독: 허용 형식 밖(image/png)은 읽지 않는다, 시간 초과는 TIMEOUT', async () => {
  const resolver = fakeResolver();
  const transport = { request: http.request, port: origin.address().port, secure: false };
  await assert.rejects(safeFetch('https://news.example.test/slow', { resolver, ipPolicy: loopbackPolicy, transport, limits: { ...META_LIMITS, totalMs: 300, idleMs: 200 } }), (e) => e.code === 'TIMEOUT');
  const { svc } = makeService();
  const [img] = await svc.fetchBatch(['https://news.example.test/image'], { tokenId: 't', ip: '1.1.1.1' });
  assert.equal(img.fetchState, 'unreadable');
  assert.equal(img.reasonCode, 'fetch_failed');
});

// ── 본문 미추출과 응답 모양 ──
test('nosnippet(meta와 X-Robots-Tag)은 본문 미추출: lede "" factSentences [] 본문 terms 0', async () => {
  const { svc } = makeService();
  for (const p of ['/nosnippet', '/xrobots']) {
    const [r] = await svc.fetchBatch([`https://news.example.test${p}`], { tokenId: 't', ip: '1.1.1.1' });
    assert.equal(r.lede, '');
    assert.deepEqual(r.features.factSentences, []);
    assert.ok(r.features.terms.every((t) => t.zones.length === 1 && t.zones[0] === 'title'), p);
    assert.equal(r.features.stats.chars, 0);
  }
});

test('유료 장벽은 meta_only, 250자 미만 외부 단문은 본문 미추출', async () => {
  const { svc } = makeService();
  const [pay, short] = await svc.fetchBatch(['https://news.example.test/paywall', 'https://news.example.test/short'], { tokenId: 't', ip: '1.1.1.1' });
  assert.equal(pay.fetchState, 'meta_only');
  assert.equal(pay.lede, '');
  assert.deepEqual(pay.features.factSentences, []);
  assert.equal(short.lede, '');
  assert.deepEqual(short.features.factSentences, []);
  assert.ok(short.features.terms.every((t) => !t.zones.includes('body')));
});

test('응답은 닫힌 모양이고 본문 원문 필드 0, lede ≤ min(160, 15%)', async () => {
  const { svc } = makeService();
  const [r] = await svc.fetchBatch(['https://news.example.test/article'], { tokenId: 't', ip: '1.1.1.1' });
  assert.deepEqual(Object.keys(r).sort(), RESULT_KEYS);
  assert.ok(!JSON.stringify(r).includes(SECRET_SENTENCE));
  assert.ok(r.lede.length > 0 && r.lede.length <= 160);
  assert.ok(r.features.terms.length <= 120 && r.features.terms.every((t) => !('firstPos' in t)));
  assert.ok(r.features.factSentences.every((f) => f.length <= 60));
});

test('제목 개인정보는 사람 표기로 가리고 신원 번호면 sensitive_raw', async () => {
  const { svc } = makeService();
  const [r] = await svc.fetchBatch(['https://news.example.test/pii'], { tokenId: 't', ip: '1.1.1.1' });
  assert.match(r.title, /\[연락처 1\]/);
  assert.ok(!/010-1234-5678|900101-1234567/.test(JSON.stringify(r)));
  assert.equal(r.sensitivity, 'sensitive_raw');
});

test('유튜브는 oEmbed 한 경로만 읽고 제목과 채널명만 돌려준다', async () => {
  const { svc } = makeService();
  seen.length = 0;
  const [r] = await svc.fetchBatch(['https://www.youtube.com/watch?v=abcdEFGhijk'], { tokenId: 't', ip: '1.1.1.1' });
  assert.equal(r.fetchState, 'ok');
  assert.equal(r.title, 'AI 영상 정책 변화 정리');
  assert.equal(r.siteName, '테스트 채널');
  assert.equal(r.lede, '');
  assert.deepEqual(r.features.factSentences, []);
  assert.deepEqual(seen.map((s) => s.path.split('?')[0]), ['/oembed']);
  assert.equal(seen[0].host, 'www.youtube.com');
});

test('canonical은 같은 사이트일 때만 guardUrl을 거쳐 돌려준다', async () => {
  const { svc } = makeService();
  const [r] = await svc.fetchBatch(['https://news.example.test/canonical'], { tokenId: 't', ip: '1.1.1.1' });
  assert.equal(r.canonicalUrl, 'https://news.example.test/article');
});

// ── 대기열과 상한 ──
test('같은 포털 호스트 20건은 5건 소배치로 6초 대기열을 지나 모두 읽힌다(가짜 시계)', async () => {
  const { svc, clock } = makeService();
  const results = [];
  for (let b = 0; b < 4; b += 1) results.push(...await svc.fetchBatch(Array.from({ length: 5 }, (_, i) => `https://news.example.test/article?id=${b * 5 + i}`), { tokenId: 'tk', ip: '2.2.2.2' }));
  assert.equal(results.length, 20);
  assert.ok(results.every((r) => r.fetchState === 'ok'), JSON.stringify(results.map((r) => r.errorCode)));
  assert.ok(clock() - T0 > 0 && clock() - T0 <= 20000);
});

test('대기 6초를 넘는 분만 FETCH_RATE_LIMIT_MINUTE + retryAfterSec, 일일 카운터 미차감', async () => {
  const { svc } = makeService();
  const urls = Array.from({ length: 20 }, (_, i) => `https://news.example.test/article?id=${i}`);
  const rs = await svc.fetchBatch(urls, { tokenId: 'tk2', ip: '3.3.3.3' });
  const limited = rs.filter((r) => r.errorCode === 'FETCH_RATE_LIMIT_MINUTE');
  assert.equal(limited.length, 4);
  assert.ok(limited.every((r) => r.fetchState === 'unreadable' && r.reasonCode === 'rate_limited' && r.retryAfterSec >= 7));
  assert.equal(svc.usage('tk2').day, 16);
});

test('토큰 하루 100건을 넘으면 FETCH_RATE_LIMIT_DAILY(재시도 시간 없음)', async () => {
  const { svc, setClock, clock } = makeService();
  let ok = 0;
  for (let b = 0; b < 21; b += 1) {
    const rs = await svc.fetchBatch(Array.from({ length: 5 }, (_, i) => `https://h${b}x${i}.example.test/article`), { tokenId: 'daily', ip: `4.4.${b}.1` });
    ok += rs.filter((r) => r.fetchState === 'ok').length;
    setClock(clock() + 61000);
    if (b === 20) assert.ok(rs.every((r) => r.errorCode === 'FETCH_RATE_LIMIT_DAILY' && r.retryAfterSec === undefined));
  }
  assert.equal(ok, 100);
});

test('호스트 카운터 열쇠는 HMAC이라 평문 호스트 · IP가 0', async () => {
  const { svc } = makeService();
  await svc.fetchBatch(['https://news.example.test/article'], { tokenId: 't', ip: '5.5.5.5' });
  const keys = svc.counterKeys().join(' ');
  assert.ok(keys.length > 0);
  assert.ok(!/example\.test|news|5\.5\.5\.5/.test(keys));
  assert.equal(svc.hostKey('news.example.test').length, 64);
});

// ── HTTP 관문 (무쿠키, 토큰, CORS) ──
test('HTTP: Cookie 헤더는 400, 응답은 no-store, CORS credentials 미허용', async (t) => {
  const { svc } = makeService();
  const { port } = await serve(t, (q, r) => svc.handle(q, r));
  const c = await call(port, '/filter/meta-token', { headers: { cookie: 'sid=1', origin: 'https://synk.im' } });
  assert.equal(c.status, 400);
  const tk = await call(port, '/filter/meta-token', { headers: { origin: 'https://synk.im' } });
  assert.equal(tk.status, 200);
  assert.equal(tk.headers['cache-control'], 'no-store');
  assert.equal(tk.headers['access-control-allow-origin'], 'https://synk.im');
  assert.equal(tk.headers['access-control-allow-credentials'], undefined);
  const evil = await call(port, '/filter/meta-token', { headers: { origin: 'https://evil.example.test' } });
  assert.equal(evil.headers['access-control-allow-origin'], undefined);
  const m = await call(port, '/filter/meta', { headers: { authorization: `Bearer ${tk.json.metaToken}` }, body: { urls: ['https://news.example.test/article'] } });
  assert.equal(m.status, 200);
  assert.equal(m.headers['cache-control'], 'no-store');
  assert.equal(m.json.results[0].fetchState, 'ok');
});

test('HTTP: 토큰 없음 · 위조 · 만료(다음 04:00 경계)는 401', async (t) => {
  const env = makeService();
  const { port } = await serve(t, (q, r) => env.svc.handle(q, r));
  const body = { urls: ['https://news.example.test/article'] };
  assert.equal((await call(port, '/filter/meta', { body })).status, 401);
  const tk = (await call(port, '/filter/meta-token')).json.metaToken;
  const forged = tk.slice(0, -2) + (tk.endsWith('AA') ? 'BB' : 'AA');
  assert.equal((await call(port, '/filter/meta', { headers: { authorization: `Bearer ${forged}` }, body })).status, 401);
  assert.ok(Date.parse(env.svc.issueToken().expiresAt) <= nextDayBoundary(T0));
  env.setClock(nextDayBoundary(T0) + 1);
  assert.equal((await call(port, '/filter/meta', { headers: { authorization: `Bearer ${tk}` }, body })).status, 401);
});

test('HTTP: 토큰 발급은 IP당 분당 10회, 11번째 429', async (t) => {
  const { svc } = makeService();
  const { port } = await serve(t, (q, r) => svc.handle(q, r));
  const codes = [];
  for (let i = 0; i < 11; i += 1) codes.push((await call(port, '/filter/meta-token')).status);
  assert.deepEqual(codes, [...Array(10).fill(200), 429]);
});

// ── 다듬기 관문 ──
const GOOD_CARD = { sid: 'cd_1', kind: 'opportunity', goalName: '솔리오 구독 전환 높이기', title: '결제 API 공개 12월 12일까지 신청', siteName: '테스트 뉴스', facts: ['신청은 12월 12일까지 받습니다.'], sensitivity: 'daily_taste', thirdParty: false };
const payload = (cards = [GOOD_CARD], key = `rf_${randomUUID()}`) => ({ idempotencyKey: key, cards });
const goodProvider = () => {
  const p = async ({ cards }) => { p.calls += 1; return { cards: cards.map((c) => ({ sid: c.sid, why: `${c.goalName}에 바로 쓸 수 있는 소식입니다. 12월 12일까지 신청할 수 있습니다.`, facts: c.facts })), bridges: ['다음 소식입니다.'] }; };
  p.calls = 0;
  return p;
};
const sessionOf = async (req) => (req.headers['x-test-member'] ? { memberHash: String(req.headers['x-test-member']) } : null);
const okHeaders = (member = 'a1b2c3d4e5f60718') => ({ origin: 'https://synk.im', 'x-synk-filter-client': '1', 'x-test-member': member });

test('다듬기: Origin · 커스텀 헤더가 없으면 403, 비로그인 401, URL 필드 400', async (t) => {
  const provider = goodProvider();
  const gw = createRefineGateway({ provider, verifySession: sessionOf, now: () => T0 });
  const { port } = await serve(t, (q, r) => gw.handleRefine(q, r));
  assert.equal((await call(port, '/filter/refine', { headers: { 'x-test-member': 'a1b2c3d4e5f60718', 'x-synk-filter-client': '1' }, body: payload() })).status, 403);
  assert.equal((await call(port, '/filter/refine', { headers: { origin: 'https://evil.example.test', 'x-synk-filter-client': '1', 'x-test-member': 'a1b2c3d4e5f60718' }, body: payload() })).status, 403);
  assert.equal((await call(port, '/filter/refine', { headers: { origin: 'https://synk.im', 'x-test-member': 'a1b2c3d4e5f60718' }, body: payload() })).status, 403);
  assert.equal((await call(port, '/filter/refine', { headers: { origin: 'https://synk.im', 'x-synk-filter-client': '1' }, body: payload() })).status, 401);
  const withUrl = payload([{ ...GOOD_CARD, facts: ['자세한 내용 https://news.example.test/a'] }]);
  assert.equal((await call(port, '/filter/refine', { headers: okHeaders(), body: withUrl })).status, 400);
  const urlKey = { ...payload(), url: 'x' };
  assert.equal((await call(port, '/filter/refine', { headers: okHeaders(), body: urlKey })).status, 400);
  assert.equal(provider.calls, 0);
  const ok = await call(port, '/filter/refine', { headers: okHeaders(), body: payload() });
  assert.equal(ok.status, 200);
  assert.equal(ok.json.cards[0].factLock, 'ok');
  assert.equal(ok.headers['cache-control'], 'no-store');
});

test('다듬기: sensitive_raw · thirdParty 카드는 SENSITIVE_BLOCKED, 공급자 호출 0, 과금 0', async () => {
  const provider = goodProvider();
  const db = createMemoryLedgerDb();
  const gw = createRefineGateway({ db, provider, verifySession: sessionOf, now: () => T0 });
  for (const bad of [{ ...GOOD_CARD, sensitivity: 'sensitive_raw' }, { ...GOOD_CARD, thirdParty: true }]) {
    await assert.rejects(gw.refine({ memberHash: 'm1', body: payload([bad]) }), (e) => e.errorCode === 'SENSITIVE_BLOCKED');
  }
  assert.equal(provider.calls, 0);
  assert.equal(db.rows.size, 0);
});

test('다듬기: 같은 idempotencyKey 재전송은 1회만 과금, 하루 2회 넘으면 BUDGET_DAILY_LIMIT', async () => {
  const provider = goodProvider();
  const db = createMemoryLedgerDb();
  const gw = createRefineGateway({ db, provider, verifySession: sessionOf, now: () => T0 });
  const body = payload();
  const [a, b] = await Promise.all([gw.refine({ memberHash: 'm1', body }), gw.refine({ memberHash: 'm1', body })]);
  const again = await gw.refine({ memberHash: 'm1', body });
  assert.equal(a.status, 200); assert.deepEqual(a, b); assert.deepEqual(a, again);
  assert.equal(provider.calls, 1);
  assert.equal(db.rows.get('m:m1:d:2026-12-09').count, 1);
  assert.equal((await gw.refine({ memberHash: 'm1', body: payload() })).status, 200);
  const third = await gw.refine({ memberHash: 'm1', body: payload() });
  assert.equal(third.status, 429);
  assert.equal(third.body.errorCode, 'BUDGET_DAILY_LIMIT');
  assert.equal(provider.calls, 2);
});

test('다듬기: 200건 동시 경쟁에도 서비스 전체 ₩5,000을 넘지 않는다(원자 선점)', async () => {
  const provider = goodProvider();
  const db = createMemoryLedgerDb();
  const gw = createRefineGateway({ db, provider, verifySession: sessionOf, now: () => T0 });
  const rs = await Promise.all(Array.from({ length: 200 }, (_, i) => gw.refine({ memberHash: `mm${i}`, body: payload() })));
  assert.equal(rs.filter((r) => r.status === 200).length, 100);
  assert.equal(rs.filter((r) => r.status === 429).length, 100);
  assert.equal(rs.filter((r) => r.status === 429 && r.body.errorCode === 'BUDGET_GLOBAL_LIMIT').length, 100);
  assert.equal(db.rows.get('g:d:2026-12-09').krw, 5000);
  assert.equal(provider.calls, 100);
});

test('다듬기: 5xx · 연결 거절은 1회 멱등 환불, 타임아웃은 환불하지 않는다', async () => {
  const db = createMemoryLedgerDb();
  const failing = async () => { throw Object.assign(new Error('x'), { kind: 'http', status: 503 }); };
  const gw = createRefineGateway({ db, provider: failing, verifySession: sessionOf, now: () => T0, newId: () => 'fixed' });
  const r = await gw.refine({ memberHash: 'm5', body: payload() });
  assert.equal(r.status, 502); assert.equal(r.body.refunded, true);
  assert.equal(db.rows.get('m:m5:d:2026-12-09').krw, 0);
  assert.equal(db.rows.get('g:d:2026-12-09').krw, 0);
  assert.ok(![...db.rows.keys()].some((k) => k.startsWith('r:'))); // 끝난 예약 행은 남지 않는다
  assert.equal((await gw.refund('rs_fixed')).refunded, false);
  assert.equal(db.rows.get('g:d:2026-12-09').krw, 0);
  const refused = createRefineGateway({ db, provider: async () => { throw Object.assign(new Error('x'), { kind: 'connect_refused' }); }, verifySession: sessionOf, now: () => T0 });
  assert.equal((await refused.refine({ memberHash: 'm6', body: payload() })).body.refunded, true);
  const hang = createRefineGateway({ db, provider: () => new Promise(() => {}), verifySession: sessionOf, now: () => T0, providerTimeoutMs: 50 });
  const t = await hang.refine({ memberHash: 'm7', body: payload() });
  assert.equal(t.status, 504); assert.equal(t.body.refunded, false);
  assert.equal(db.rows.get('m:m7:d:2026-12-09').krw, 50);
});

test('다듬기: 서버 Fact-Lock에 걸린 카드는 reverted로 표시한다', async () => {
  const bad = async ({ cards }) => ({ cards: cards.map((c) => ({ sid: c.sid, why: `${c.goalName}에 바로 쓸 수 있는 소식입니다. 12월 20일까지 신청할 수 있습니다.`, facts: [] })), bridges: ['3건을 더 보겠습니다.'] });
  const gw = createRefineGateway({ provider: bad, verifySession: sessionOf, now: () => T0 });
  const r = await gw.refine({ memberHash: 'm8', body: payload() });
  assert.equal(r.status, 200);
  assert.equal(r.body.cards[0].factLock, 'reverted');
  assert.deepEqual(r.body.bridges, []);
});

test('계정 탈퇴 훅: memberHash 행 즉시 삭제, 당일 전체 합계는 비식별로 유지', async (t) => {
  const db = createMemoryLedgerDb();
  const gw = createRefineGateway({ db, provider: goodProvider(), verifySession: sessionOf, now: () => T0, internalSecret: 'hook-secret-1234' });
  const member = 'a1b2c3d4e5f60718';
  await gw.refine({ memberHash: member, body: payload() });
  await gw.refine({ memberHash: 'b1b2c3d4e5f60718', body: payload() });
  const { port } = await serve(t, (q, r) => gw.handleAccountDeleted(q, r));
  assert.equal((await call(port, '/internal/account-deleted', { headers: { 'x-synk-internal': 'wrong-secret-xxxx' }, body: { memberHash: member } })).status, 403);
  const ok = await call(port, '/internal/account-deleted', { headers: { 'x-synk-internal': 'hook-secret-1234' }, body: { memberHash: member } });
  assert.equal(ok.status, 200);
  const keys = [...db.rows.keys()];
  assert.ok(!keys.some((k) => k.includes(member)));
  assert.ok(![...db.rows.values()].some((v) => v && v.memberHash === member));
  assert.equal(db.rows.get('g:d:2026-12-09').krw, 100);
  assert.deepEqual(await purgeMemberCostLedger(db, member), { deleted: 0 });
});

// ── 비식별 지표 ──
test('지표: 문자열 인자 · 모르는 필드 · 21건 배치는 400 VALUE', async (t) => {
  const m = createMetricsEndpoint({ now: () => T0 });
  const { port } = await serve(t, (q, r) => m.handle(q, r));
  const ev = (i, numbers = { count: 1 }) => ({ eventId: `evt_${String(i).padStart(8, '0')}`, eventCode: 'card_useful', numbers });
  assert.equal((await call(port, '/filter/metrics', { body: { events: [ev(1, { count: '1' })] } })).status, 400);
  assert.equal((await call(port, '/filter/metrics', { body: { events: [ev(1, { title: 3 })] } })).status, 400);
  assert.equal((await call(port, '/filter/metrics', { body: { events: [{ ...ev(1), url: 'https://x' }] } })).status, 400);
  assert.equal((await call(port, '/filter/metrics', { body: { events: Array.from({ length: 21 }, (_, i) => ev(i)) } })).status, 400);
  assert.equal((await call(port, '/filter/metrics', { body: { events: Array.from({ length: 20 }, (_, i) => ev(i)) } })).status, 200);
  assert.equal(m.stored(), 20);
});

test('지표: IP 해시 분당 30회 상한(31번째 429), eventId 24시간 중복 무시, IP 평문 0', async (t) => {
  const m = createMetricsEndpoint({ now: () => T0 });
  const { port } = await serve(t, (q, r) => m.handle(q, r));
  const body = { events: [{ eventId: 'evt_dup_0001', eventCode: 'brief_open', numbers: { count: 1 } }] };
  const codes = [];
  const dup = [];
  for (let i = 0; i < 31; i += 1) { const r = await call(port, '/filter/metrics', { body }); codes.push(r.status); if (r.json?.duplicates != null) dup.push(r.json.duplicates); }
  assert.deepEqual(codes, [...Array(30).fill(200), 429]);
  assert.equal(m.stored(), 1);
  assert.equal(dup[1], 1);
  assert.ok(!m.counterKeys().join(' ').includes('127.0.0.1'));
});

test('지표 리포트: 30세션 미만은 「판정 보류 · 표본 부족」, 이상이면 비율과 중앙값', () => {
  const m = createMetricsEndpoint({ now: () => T0 });
  const sess = (i) => ({ eventId: `sess_${String(i).padStart(8, '0')}`, eventCode: 'session_summary', numbers: { read: 30, kept: 3, dropped: 27, rescued: 1, useful: 2, cardsWithFeedback: 3, digestSec: 200 + i } });
  m.ingest(Array.from({ length: 29 }, (_, i) => sess(i)));
  assert.equal(m.report().verdict, SAMPLE_SHORT);
  assert.equal(SAMPLE_SHORT, '판정 보류 · 표본 부족');
  m.ingest([sess(29)]);
  const r = m.report();
  assert.equal(r.verdict, 'ok');
  assert.ok(Math.abs(r.rescueRate - 1 / 27) < 1e-9);
  assert.ok(Math.abs(r.usefulRate - 2 / 3) < 1e-9);
  assert.equal(r.medianDigestSec, 214.5);
});

// ── 배치 매니페스트 ──
test('배치 매니페스트: max-instances 1, VPC 없음, 무쿠키, AI 키 · 로그인 비밀 0건', () => {
  const raw = readFileSync(new URL('../experiences/synk-filter/server/deploy-manifest.json', import.meta.url), 'utf8');
  const m = JSON.parse(raw);
  assert.equal(m.maxInstances, 1);
  assert.equal(m.vpcConnector, null);
  assert.equal(m.cookieAllowed, false);
  assert.equal(m.serviceAccount, 'synk-filter-meta-minimal');
  assert.deepEqual(m.forbiddenEnvVars, ['AI_API_KEY', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'GEMINI_API_KEY', 'SESSION_SECRET']);
  for (const s of m.services) {
    assert.equal(s.maxInstances, 1, s.name);
    assert.equal(s.vpcConnector, null, s.name);
    const names = [...(s.env || []), ...Object.keys(s.secrets || {})];
    for (const f of m.forbiddenEnvVars) assert.ok(!names.includes(f), `${s.name} ${f}`);
  }
  const meta = m.services.find((s) => s.name === 'synk-filter-meta');
  assert.equal(meta.host, 'filter-meta.synk.im');
  assert.equal(meta.cookieAllowed, false);
  assert.equal(meta.cors.allowCredentials, false);
  const withoutList = raw.replace(/"forbiddenEnvVars":\s*\[[^\]]*\]/, '');
  for (const f of m.forbiddenEnvVars) assert.ok(!new RegExp(`(?<![A-Z_])${f}`).test(withoutList), f);
  // 메타 페처 코드는 AI 키 · 로그인 비밀을 읽지 않는다
  const src = readFileSync(new URL('../experiences/synk-filter/server/meta-fetcher.mjs', import.meta.url), 'utf8');
  for (const f of m.forbiddenEnvVars) assert.ok(!src.includes(f), f);
});

// ═════════════ 보강 시험(D1~D9 · GD1~GD17) ═════════════

// ── D1: 기본 ipPolicy(옵션 생략) 운영 정책 직접 검증 ──
const SSRF_IPS = ['127.0.0.1', '169.254.169.254', '::1'];

test('D1: ipPolicy를 생략한 기본 createMetaService는 127.0.0.1 · 169.254.169.254 · ::1로 해석되는 호스트를 연결 0회로 막는다', async () => {
  for (const ip of [...SSRF_IPS, ['93.184.216.34', '127.0.0.1']]) {
    const answer = Array.isArray(ip) ? ip : [ip];
    const resolver = fakeResolver({ 'victim.example.test': answer });
    const transport = spyTransport();
    const lookups = [];
    // ipPolicy 옵션 없음: 운영 기본값(isGlobalUnicastIp)이 그대로 쓰인다
    const svc = createMetaService({ secret: TEST_SECRET, resolver, transport, now: () => T0, sleepUntil: async () => {}, onLookup: (h) => lookups.push(h) });
    seen.length = 0;
    const before = conns;
    const [r] = await svc.fetchBatch(['https://victim.example.test/latest/meta-data?id=1'], { tokenId: 't', ip: '1.1.1.1' });
    assert.equal(r.fetchState, 'blocked', String(answer));
    assert.equal(r.reasonCode, 'private_network', String(answer));
    assert.equal(r.errorCode, 'URL_BLOCKED_PRIVATE');
    assert.equal(r.finalUrl, null);
    assert.equal(r.displayUrl, 'https://victim.example.test/[보안상 가려진 경로]');
    assert.deepEqual(resolver.calls, ['victim.example.test']);
    assert.equal(transport.calls.length, 0, String(answer));
    assert.equal(lookups.length, 0);
    assert.equal(seen.length, 0);
    assert.equal(conns, before);
  }
  // 리터럴 주소도 기본 정책에서 막힌다(해석기 호출 0)
  const resolver = fakeResolver();
  const transport = spyTransport();
  const svc = createMetaService({ secret: TEST_SECRET, resolver, transport, now: () => T0 });
  const before = conns;
  const rs = await svc.fetchBatch(['https://127.0.0.1/article', 'https://169.254.169.254/latest/meta-data', 'https://[::1]/article'], { tokenId: 't', ip: '1.1.1.1' });
  assert.deepEqual(rs.map((r) => r.reasonCode), ['private_network', 'private_network', 'private_network']);
  assert.equal(resolver.calls.length, 0);
  assert.equal(transport.calls.length, 0);
  assert.equal(conns, before);
});

test('D1: ipPolicy를 생략한 기본 safeFetch도 127.0.0.1 · 169.254.169.254 · ::1을 URL_BLOCKED_PRIVATE로 막는다(연결 0)', async () => {
  for (const ip of SSRF_IPS) {
    const transport = spyTransport();
    const before = conns;
    await assert.rejects(
      safeFetch('https://victim.example.test/article', { resolver: fakeResolver({ 'victim.example.test': [ip] }), transport }),
      (e) => e.code === 'URL_BLOCKED_PRIVATE' && e.reasonCode === 'private_network' && e.displayUrl === 'https://victim.example.test/[보안상 가려진 경로]',
      ip,
    );
    assert.equal(transport.calls.length, 0, ip);
    assert.equal(conns, before, ip);
  }
  for (const raw of ['https://127.0.0.1/x', 'https://169.254.169.254/latest/meta-data', 'https://[::1]/x']) {
    const transport = spyTransport();
    const resolver = fakeResolver();
    await assert.rejects(safeFetch(raw, { resolver, transport }), (e) => e.code === 'URL_BLOCKED_PRIVATE' && e.reasonCode === 'private_network', raw);
    assert.equal(transport.calls.length + resolver.calls.length, 0, raw);
  }
});

// ── D2 / GD6: CORS 사전 요청 · Origin · Cookie 400 · 업스트림 머리말 격리 ──
test('D2/GD6: 메타 페처 OPTIONS 사전 요청은 두 허용 출처 모두 204 + Access-Control-Allow-Origin, 그 밖 출처는 ACAO 없음', async (t) => {
  const { svc } = makeService();
  const { port } = await serve(t, (q, r) => svc.handle(q, r));
  assert.deepEqual([...META_ORIGINS], ['https://filter.synk.im', 'https://synk.im']);
  for (const o of ['https://filter.synk.im', 'https://synk.im']) {
    for (const path of ['/filter/meta', '/filter/meta-token']) {
      const r = await call(port, path, { method: 'OPTIONS', headers: { origin: o, 'access-control-request-method': 'POST', 'access-control-request-headers': 'authorization, content-type' } });
      assert.equal(r.status, 204, `${o} ${path}`);
      assert.equal(r.headers['access-control-allow-origin'], o);
      assert.equal(r.headers['access-control-allow-methods'], 'POST');
      assert.match(r.headers['access-control-allow-headers'], /Authorization/);
      assert.match(r.headers['access-control-allow-headers'], /Content-Type/);
      assert.equal(r.headers['access-control-allow-credentials'], undefined);
      assert.match(r.headers.vary, /Origin/);
      assert.equal(r.headers['cache-control'], 'no-store');
      assert.equal(r.text, '');
    }
  }
  for (const o of ['https://evil.example.test', 'https://filter.synk.im.evil.test', 'http://synk.im', 'null']) {
    const r = await call(port, '/filter/meta', { method: 'OPTIONS', headers: { origin: o, 'access-control-request-method': 'POST' } });
    assert.equal(r.headers['access-control-allow-origin'], undefined, o);
    assert.equal(r.headers['access-control-allow-methods'], undefined, o);
  }
});

test('D2/GD6: 다듬기 관문 OPTIONS 사전 요청도 두 허용 출처 모두 204 + ACAO(로그인 쿠키용 credentials true)', async (t) => {
  const gw = createRefineGateway({ provider: goodProvider(), verifySession: sessionOf, now: () => T0 });
  const { port } = await serve(t, (q, r) => gw.handle(q, r));
  for (const o of ['https://filter.synk.im', 'https://synk.im']) {
    const r = await call(port, '/filter/refine', { method: 'OPTIONS', headers: { origin: o, 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type, x-synk-filter-client' } });
    assert.equal(r.status, 204, o);
    assert.equal(r.headers['access-control-allow-origin'], o);
    assert.equal(r.headers['access-control-allow-credentials'], 'true');
    assert.match(r.headers['access-control-allow-headers'], /X-SYNK-Filter-Client/);
  }
  const evil = await call(port, '/filter/refine', { method: 'OPTIONS', headers: { origin: 'https://evil.example.test' } });
  assert.equal(evil.headers['access-control-allow-origin'], undefined);
  assert.equal(evil.headers['access-control-allow-credentials'], undefined);
});

test('D2/GD6: /filter/meta에 Cookie가 오면(유효 토큰이 있어도) 400 VALUE, 업스트림 연결 0', async (t) => {
  const { svc } = makeService();
  const { port } = await serve(t, (q, r) => svc.handle(q, r));
  const tok = (await call(port, '/filter/meta-token', { headers: { origin: 'https://filter.synk.im' } })).json.metaToken;
  seen.length = 0;
  const before = conns;
  for (const cookie of ['sid=1', '', '__Host-session=abc; other=2']) {
    const r = await call(port, '/filter/meta', { headers: { origin: 'https://filter.synk.im', authorization: `Bearer ${tok}`, cookie }, body: { urls: ['https://news.example.test/article'] } });
    assert.equal(r.status, 400, JSON.stringify(cookie));
    assert.equal(r.json.errorCode, 'VALUE');
    assert.equal(r.headers['cache-control'], 'no-store');
  }
  assert.equal(seen.length, 0);
  assert.equal(conns, before);
  assert.equal(svc.usage(svc.verifyToken(tok).id).day, 0);
});

test('D2/GD6: 가짜 기사 서버가 받은 요청 머리말에 authorization · cookie · origin이 전혀 없다', async (t) => {
  const transport = spyTransport();
  const { svc } = makeService({ transport });
  const { port } = await serve(t, (q, r) => svc.handle(q, r));
  const tok = (await call(port, '/filter/meta-token', { headers: { origin: 'https://synk.im' } })).json.metaToken;
  seen.length = 0;
  const r = await call(port, '/filter/meta', {
    headers: { origin: 'https://synk.im', authorization: `Bearer ${tok}`, referer: 'https://synk.im/filter/', 'x-forwarded-for': '6.6.6.6', 'x-secret-probe': 'PROBE' },
    body: { urls: ['https://news.example.test/article', 'https://news.example.test/r/1', 'https://www.youtube.com/watch?v=abcdEFGhijk'] },
  });
  assert.equal(r.status, 200);
  assert.ok(r.json.results.every((x) => x.fetchState === 'ok'), JSON.stringify(r.json.results.map((x) => x.errorCode)));
  assert.ok(seen.length >= 4);
  for (const s of seen) {
    const names = Object.keys(s.headers).map((k) => k.toLowerCase());
    for (const bad of ['authorization', 'cookie', 'origin', 'referer', 'x-forwarded-for', 'x-secret-probe']) assert.ok(!names.includes(bad), `${s.path} ${bad}`);
    assert.equal(s.headers['user-agent'], USER_AGENT);
    assert.ok(!JSON.stringify(s.headers).includes(tok));
  }
  for (const c of transport.calls) assert.ok(!Object.keys(c.headers).some((k) => /^(authorization|cookie)$/i.test(k)));
});

// ── D3 / GD11: canonicalUrl 교차 출처 · 위험 URL 거부 ──
test('D3/GD11: 같은 사이트 canonical(절대 · 상대 · 하위 도메인 · 같은 github.io 사이트)은 허용한다', async () => {
  const { svc } = makeService();
  const rs = await svc.fetchBatch([
    'https://news.example.test/canonical', 'https://news.example.test/canonical-rel', 'https://news.example.test/canonical-sub', 'https://kim.github.io/canonical-gh-same',
  ], { tokenId: 't', ip: '1.1.1.1' });
  assert.deepEqual(rs.map((r) => r.canonicalUrl), ['https://news.example.test/article', 'https://news.example.test/article', 'https://www.example.test/article', 'https://kim.github.io/post']);
  assert.ok(rs.every((r) => r.fetchState === 'ok'));
});

test('D3/GD11: 다른 사이트(other.example.org · other.github.io) · 토큰 · 사설 IP · http · javascript canonical은 거부(null)하고 원문을 흘리지 않는다', async () => {
  const { svc } = makeService();
  const cases = [
    ['https://news.example.test/canonical-other', 'other.example.org'],
    ['https://kim.github.io/canonical-gh-other', 'other.github.io'],
    ['https://news.example.test/canonical-token', 'CANONSECRET123'],
    ['https://news.example.test/canonical-private', '10.0.0.1'],
    ['https://news.example.test/canonical-loopback', '127.0.0.1'],
    ['https://news.example.test/canonical-meta', '169.254.169.254'],
    ['https://news.example.test/canonical-http', 'http://news.example.test'],
    ['https://news.example.test/canonical-js', 'javascript'],
  ];
  const rs = await svc.fetchBatch(cases.map(([u]) => u), { tokenId: 't', ip: '1.1.1.1' });
  rs.forEach((r, i) => {
    assert.equal(r.fetchState, 'ok', cases[i][0]);
    assert.equal(r.canonicalUrl, null, cases[i][0]);
    assert.ok(!JSON.stringify(r).includes(cases[i][1]), cases[i][0]);
  });
  // 사설 IP canonical을 따라가 연결하지 않는다
  assert.ok(!seen.some((s) => /^(10\.|127\.0\.0\.1$|169\.254)/.test(s.host)));
});

// ── D4 / GD2: HTTP handleRefine 혼합 배치 ──
test('D4/GD2: 일반 카드 뒤에 민감 · 제3자 · 평문 주민번호 카드가 섞인 2장 배치는 HTTP 422 SENSITIVE_BLOCKED, 스킴 없는 URL 카드는 400 VALUE, 공급자 0회 · 과금 0원', async (t) => {
  const provider = goodProvider();
  const db = createMemoryLedgerDb();
  const gw = createRefineGateway({ db, provider, verifySession: sessionOf, now: () => T0 });
  const { port } = await serve(t, (q, r) => gw.handleRefine(q, r));
  const second = { ...GOOD_CARD, sid: 'cd_2', title: '두 번째 카드 소식' };
  const blocked = [
    { ...second, sensitivity: 'sensitive_raw' },
    { ...second, sensitivity: 'sensitive_derived' },
    { ...second, thirdParty: true },
    { ...second, facts: ['주민번호 900101-1234567 확인'] },
    { ...second, title: '문의 주민등록번호 900101-1234567' },
  ];
  for (const bad of blocked) {
    const r = await call(port, '/filter/refine', { headers: okHeaders(), body: payload([GOOD_CARD, bad]) });
    assert.equal(r.status, 422, JSON.stringify(bad));
    assert.deepEqual(r.json, { errorCode: 'SENSITIVE_BLOCKED' });
    assert.ok(!r.text.includes('900101'));
  }
  for (const urlFact of ['자세히 example.com/news', 'news.naver.com/main?x=1', '출처 //cdn.example.test/a', 'see www.example.com']) {
    const r = await call(port, '/filter/refine', { headers: okHeaders(), body: payload([GOOD_CARD, { ...second, facts: [urlFact] }]) });
    assert.equal(r.status, 400, urlFact);
    assert.deepEqual(r.json, { errorCode: 'VALUE' });
  }
  assert.equal(provider.calls, 0);
  assert.equal(db.rows.size, 0);
  // 대조: 같은 두 장이 모두 정상이면 200 · 1회 과금
  const ok = await call(port, '/filter/refine', { headers: okHeaders(), body: payload([GOOD_CARD, second]) });
  assert.equal(ok.status, 200);
  assert.equal(provider.calls, 1);
  assert.equal(db.rows.get('g:d:2026-12-09').krw, BUDGET.refineCostKrw);
});

// ── D5: 환불 시 krw · count 동시 0 + 같은 열쇠 재시도(B12) ──
test('D5/B12: 503 · 연결 거절 환불 뒤 당일 krw와 count가 모두 0으로 돌아오고, 같은 idempotencyKey 재시도가 성공한다', async () => {
  const db = createMemoryLedgerDb();
  let mode = 'http503';
  let calls = 0;
  const provider = async (x) => {
    calls += 1;
    if (mode === 'http503') throw Object.assign(new Error('x'), { kind: 'http', status: 503 });
    if (mode === 'refused') throw Object.assign(new Error('x'), { kind: 'connect_refused' });
    return goodProvider()(x);
  };
  const gw = createRefineGateway({ db, provider, now: () => T0 });
  const member = 'm5';
  const k1 = `rf_${randomUUID()}`, k2 = `rf_${randomUUID()}`;
  const r1 = await gw.refine({ memberHash: member, body: payload([GOOD_CARD], k1) });
  assert.equal(r1.status, 502); assert.equal(r1.body.refunded, true);
  assert.deepEqual(db.rows.get(`m:${member}:d:2026-12-09`), { krw: 0, count: 0 });
  assert.deepEqual(db.rows.get(`m:${member}:mo:2026-12`), { krw: 0 });
  assert.deepEqual(db.rows.get('g:d:2026-12-09'), { krw: 0 });
  mode = 'refused';
  const r2 = await gw.refine({ memberHash: member, body: payload([GOOD_CARD], k2) });
  assert.equal(r2.status, 502); assert.equal(r2.body.refunded, true);
  assert.deepEqual(db.rows.get(`m:${member}:d:2026-12-09`), { krw: 0, count: 0 });
  // 환불 두 번 뒤에도 하루 2회가 그대로 남아 있다(count가 남았다면 여기서 429)
  mode = 'ok';
  const again1 = await gw.refine({ memberHash: member, body: payload([GOOD_CARD], k1) });
  assert.equal(again1.status, 200);
  assert.equal(again1.body.idempotencyKey, k1);
  assert.deepEqual(db.rows.get(`m:${member}:d:2026-12-09`), { krw: 50, count: 1 });
  const again2 = await gw.refine({ memberHash: member, body: payload([GOOD_CARD], k2) });
  assert.equal(again2.status, 200);
  assert.deepEqual(db.rows.get(`m:${member}:d:2026-12-09`), { krw: 100, count: 2 });
  assert.equal(calls, 4);
  const third = await gw.refine({ memberHash: member, body: payload() });
  assert.equal(third.status, 429);
  assert.equal(third.body.errorCode, 'BUDGET_DAILY_LIMIT');
  assert.equal(calls, 4);
});

// ── D6 / GD5: Fact-Lock reverted 시 로컬 복귀 ──
test('D6/GD5: Fact-Lock reverted 카드는 응답 본문 why · facts 어디에도 위반 문자열(12월 20일)이 없고, 로컬 원문 문장으로 복귀한다', async (t) => {
  const bad = async ({ cards }) => ({ cards: cards.map((c) => ({ sid: c.sid, why: `${c.goalName}에 바로 쓸 수 있는 소식입니다. 12월 20일까지 신청할 수 있습니다.`, facts: ['신청은 12월 20일까지 받습니다.'] })), bridges: ['12월 20일 소식을 더 보겠습니다.'] });
  const gw = createRefineGateway({ provider: bad, verifySession: sessionOf, now: () => T0 });
  const { port } = await serve(t, (q, r) => gw.handleRefine(q, r));
  const r = await call(port, '/filter/refine', { headers: okHeaders(), body: payload() });
  assert.equal(r.status, 200);
  const card = r.json.cards[0];
  assert.equal(card.factLock, 'reverted');
  assert.equal(card.sid, GOOD_CARD.sid);
  assert.ok(!String(card.why ?? '').includes('12월 20일'));
  assert.ok(!(card.facts ?? []).some((f) => String(f).includes('12월 20일')));
  assert.ok(!r.text.includes('12월 20일'));
  assert.deepEqual(r.json.bridges, []);
  // 로컬 카드에 합치면(화면 mergeRefined) 원문 로컬 문장 그대로 남는다
  const local = { cardId: GOOD_CARD.sid, why: '로컬에서 만든 이유 문장입니다.', facts: [...GOOD_CARD.facts], composedBy: 'local' };
  const verified = { cards: Object.fromEntries(r.json.cards.map((c) => [c.sid, { ok: c.factLock === 'ok', why: c.why, facts: c.facts }])) };
  const [merged] = mergeRefined([local], verified, {});
  assert.equal(merged.factLock, 'reverted');
  assert.equal(merged.composedBy, 'local');
  assert.equal(merged.why, local.why);
  assert.deepEqual(merged.facts, GOOD_CARD.facts);
  assert.ok(!JSON.stringify(merged).includes('12월 20일'));
});

// ── D7 / GD1 / GB8: 탈퇴 훅 ──
test('D7/GD1/GB8: 잘못된 비밀값 · 머리말 누락 · 비밀 미설정은 403이고 장부 무손상, 정상 탈퇴는 타 회원 행 보존 + 진행 중 예약 환불', async (t) => {
  const db = createMemoryLedgerDb();
  const A = 'a1b2c3d4e5f60718', B = 'b1b2c3d4e5f60718';
  let hold = null; let started = null;
  const provider = async (x) => {
    if (hold) { started?.(); await hold.promise; throw Object.assign(new Error('x'), { kind: 'http', status: 503 }); }
    return goodProvider()(x);
  };
  const gw = createRefineGateway({ db, provider, verifySession: sessionOf, now: () => T0, internalSecret: 'hook-secret-1234' });
  const unset = createRefineGateway({ db, provider, verifySession: sessionOf, now: () => T0 }); // internalSecret 미설정
  assert.equal((await gw.refine({ memberHash: A, body: payload() })).status, 200);
  assert.equal((await gw.refine({ memberHash: B, body: payload() })).status, 200);
  const snap = () => JSON.stringify([...db.rows.entries()].sort(([a], [b]) => (a < b ? -1 : 1)));
  const before = snap();
  const { port } = await serve(t, (q, r) => gw.handleAccountDeleted(q, r));
  const { port: unsetPort } = await serve(t, (q, r) => unset.handleAccountDeleted(q, r));
  const deny = [
    [port, { 'x-synk-internal': 'wrong-secret-xxxx' }],
    [port, { 'x-synk-internal': 'hook-secret-123' }],
    [port, { 'x-synk-internal': 'hook-secret-12345' }],
    [port, {}],
    [port, { 'x-synk-internal': '' }],
    [unsetPort, {}],
    [unsetPort, { 'x-synk-internal': '' }],
    [unsetPort, { 'x-synk-internal': 'hook-secret-1234' }],
  ];
  for (const [p, headers] of deny) {
    for (const memberHash of [A, B]) {
      const r = await call(p, '/internal/account-deleted', { headers, body: { memberHash } });
      assert.equal(r.status, 403, `${p === port ? 'set' : 'unset'} ${JSON.stringify(headers)}`);
      assert.equal(r.headers['access-control-allow-origin'], undefined);
    }
  }
  assert.equal(snap(), before);

  // 진행 중 예약: A의 두 번째 다듬기가 공급자를 기다리는 동안 탈퇴
  hold = Promise.withResolvers();
  const startedP = new Promise((r) => { started = r; });
  const pending = gw.refine({ memberHash: A, body: payload() });
  await within(startedP, 2000, '공급자 호출 시작');
  assert.equal(db.rows.get('g:d:2026-12-09').krw, 150);
  const bRows = Object.fromEntries([...db.rows.entries()].filter(([k, v]) => k.includes(B) || v?.memberHash === B));
  assert.ok(Object.keys(bRows).length >= 2);
  const ok = await call(port, '/internal/account-deleted', { headers: { 'x-synk-internal': 'hook-secret-1234' }, body: { memberHash: A } });
  assert.equal(ok.status, 200);
  assert.equal(ok.json.ok, true);
  assert.ok(![...db.rows.keys()].some((k) => k.includes(A)));
  assert.ok(![...db.rows.values()].some((v) => v && v.memberHash === A));
  // 타 회원(b1b2...) 행은 그대로
  for (const [k, v] of Object.entries(bRows)) assert.deepEqual(db.rows.get(k), v, k);
  assert.deepEqual(db.rows.get(`m:${B}:d:2026-12-09`), { krw: 50, count: 1 });
  assert.equal(db.rows.get('g:d:2026-12-09').krw, 150);
  // 공급자 503 → 진행 중 예약 환불은 전체 합계만 정확히 돌려준다
  hold.resolve();
  const out = await within(pending, 2000, '진행 중 다듬기');
  assert.equal(out.status, 502);
  assert.equal(out.body.refunded, true);
  assert.equal(db.rows.get('g:d:2026-12-09').krw, 100);
  assert.ok(![...db.rows.keys()].some((k) => k.includes(A)));
  assert.ok(![...db.rows.values()].some((v) => v && v.memberHash === A));
  for (const [k, v] of Object.entries(bRows)) assert.deepEqual(db.rows.get(k), v, k);
  // B는 그대로 하루 한 번 더 쓸 수 있다
  hold = null;
  assert.equal((await gw.refine({ memberHash: B, body: payload() })).status, 200);
  assert.deepEqual(db.rows.get(`m:${B}:d:2026-12-09`), { krw: 100, count: 2 });
});

// ── D8 / GD15: 지표 종점 시간 경과 ──
test('D8/GD15: 지표 분당 상한은 가상 시계 +61초에 풀린다', async (t) => {
  let clock = T0;
  const m = createMetricsEndpoint({ now: () => clock });
  const { port } = await serve(t, (q, r) => m.handle(q, r));
  const ev = (i) => ({ events: [{ eventId: `evt_min_${String(i).padStart(6, '0')}`, eventCode: 'brief_open', numbers: { count: 1 } }] });
  const codes = [];
  for (let i = 0; i < METRICS_LIMITS.perMinute + 1; i += 1) codes.push((await call(port, '/filter/metrics', { body: ev(i) })).status);
  assert.deepEqual(codes, [...Array(30).fill(200), 429]);
  clock += 30000;
  assert.equal((await call(port, '/filter/metrics', { body: ev(100) })).status, 429);
  clock = T0 + 61000;
  const r = await call(port, '/filter/metrics', { body: ev(101) });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, { accepted: 1, duplicates: 0 });
  assert.equal(m.stored(), 31);
});

test('D8/GD15: eventId 중복 제거는 24시간 동안 유지되고 +24시간+1ms에 만료된다', async (t) => {
  let clock = T0;
  const m = createMetricsEndpoint({ now: () => clock });
  const { port } = await serve(t, (q, r) => m.handle(q, r));
  const body = { events: [{ eventId: 'evt_ttl_000001', eventCode: 'card_useful', numbers: { count: 1 } }] };
  assert.deepEqual((await call(port, '/filter/metrics', { body })).json, { accepted: 1, duplicates: 0 });
  clock = T0 + 3600 * 1000;
  assert.deepEqual((await call(port, '/filter/metrics', { body })).json, { accepted: 0, duplicates: 1 });
  clock = T0 + DAY;
  assert.deepEqual((await call(port, '/filter/metrics', { body })).json, { accepted: 0, duplicates: 1 });
  clock = T0 + DAY + 1;
  assert.deepEqual((await call(port, '/filter/metrics', { body })).json, { accepted: 1, duplicates: 0 });
  assert.equal(m.stored(), 2);
});

test('D8/GD15/GB31: 30일 롤링 리포트는 +31일에 지난 사건을 빼고 저장소도 정리한다', () => {
  let clock = T0;
  const m = createMetricsEndpoint({ now: () => clock });
  const sess = (i) => ({ eventId: `sess_roll_${String(i).padStart(6, '0')}`, eventCode: 'session_summary', numbers: { read: 30, kept: 3, dropped: 27, rescued: 1, useful: 2, cardsWithFeedback: 3, digestSec: 200 + i } });
  m.ingest(Array.from({ length: 30 }, (_, i) => sess(i)));
  assert.equal(m.report().verdict, 'ok');
  clock = T0 + 29 * DAY;
  assert.equal(m.report().sessions, 30);
  clock = T0 + 30 * DAY + 1;
  assert.deepEqual(m.report(), { verdict: SAMPLE_SHORT, sessions: 0 });
  clock = T0 + 31 * DAY;
  assert.deepEqual(m.report(), { verdict: SAMPLE_SHORT, sessions: 0 });
  m.ingest([sess(1000)]);
  assert.equal(m.stored(), 1);
  assert.equal(m.report().sessions, 1);
});

test('D8/B5/GB29: 지표 OPTIONS 204 사전 요청은 두 허용 출처에만 ACAO, credentials 미허용, Cookie POST는 400', async (t) => {
  const m = createMetricsEndpoint({ now: () => T0 });
  const { port } = await serve(t, (q, r) => m.handle(q, r));
  for (const o of ['https://filter.synk.im', 'https://synk.im']) {
    const r = await call(port, '/filter/metrics', { method: 'OPTIONS', headers: { origin: o, 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type' } });
    assert.equal(r.status, 204);
    assert.equal(r.headers['access-control-allow-origin'], o);
    assert.equal(r.headers['access-control-allow-methods'], 'POST');
    assert.match(r.headers['access-control-allow-headers'], /Content-Type/);
    assert.equal(r.headers['access-control-allow-credentials'], undefined);
  }
  const evil = await call(port, '/filter/metrics', { method: 'OPTIONS', headers: { origin: 'https://evil.example.test' } });
  assert.equal(evil.status, 204);
  assert.equal(evil.headers['access-control-allow-origin'], undefined);
  const ck = await call(port, '/filter/metrics', { headers: { origin: 'https://synk.im', cookie: 'sid=1' }, body: { events: [{ eventId: 'evt_cookie_01', eventCode: 'brief_open', numbers: { count: 1 } }] } });
  assert.equal(ck.status, 400);
  assert.equal(m.stored(), 0);
});

test('D8/GB30: createSqliteMetricsStore는 다시 열어도 사건 · 중복 표를 지키고, 시간 경과 정리도 파일에 반영된다', async (t) => {
  const file = tmpFile(t, 'metrics.sqlite');
  let clock = T0;
  let st, st2, st3;
  try {
  st = createSqliteMetricsStore(file);
  const m = createMetricsEndpoint({ now: () => clock, store: st });
  const { port } = await serve(t, (q, r) => m.handle(q, r));
  const sess = (i) => ({ eventId: `sess_sql_${String(i).padStart(6, '0')}`, eventCode: 'session_summary', numbers: { totalItems: 10, keptCards: 3, digestSec: 100 + i } });
  for (let b = 0; b < 3; b += 1) {
    const r = await call(port, '/filter/metrics', { body: { events: Array.from({ length: 10 }, (_, i) => sess(b * 10 + i)) } });
    assert.deepEqual(r.json, { accepted: 10, duplicates: 0 });
  }
  st.close();
  st2 = createSqliteMetricsStore(file);
  clock = T0 + 1000;
  const m2 = createMetricsEndpoint({ now: () => clock, store: st2 });
  assert.equal(m2.stored(), 30);
  assert.equal(m2.report().verdict, 'ok');
  assert.deepEqual(m2.ingest([sess(0)]), { accepted: 0, duplicates: 1 });
  clock = T0 + DAY + 1;
  assert.deepEqual(m2.ingest([sess(0)]), { accepted: 1, duplicates: 0 });
  clock = T0 + 31 * DAY;
  m2.ingest([sess(999)]);
  // T0에 들어온 30건은 30일 밖이라 파일에서도 지워지고, +24시간+1ms · +31일 사건 2건만 남는다
  assert.equal(m2.stored(), 2);
  assert.deepEqual(m2.report(), { verdict: SAMPLE_SHORT, sessions: 2 });
  st2.close();
  st3 = createSqliteMetricsStore(file);
  assert.equal(st3.count(), 2);
  } finally {
    // tmpFile의 t.after(폴더 지우기)보다 먼저 닫아야 Windows에서 EPERM이 나지 않는다
    for (const x of [st, st2, st3]) { try { x?.close(); } catch { /* 이미 닫힘 */ } }
  }
});

// ── GD3: 멱등 키 회원 격리 ──
test('GD3: 서로 다른 회원(m1 · m2)이 같은 idempotencyKey를 보내도 응답 · 과금을 공유하지 않는다', async (t) => {
  const db = createMemoryLedgerDb();
  let n = 0;
  const provider = async (x) => { n += 1; if (n === 2) throw Object.assign(new Error('x'), { kind: 'http', status: 503 }); return goodProvider()(x); };
  const gw = createRefineGateway({ db, provider, verifySession: sessionOf, now: () => T0 });
  const { port } = await serve(t, (q, r) => gw.handleRefine(q, r));
  const key = `rf_${randomUUID()}`;
  const body = payload([GOOD_CARD], key);
  const a = await call(port, '/filter/refine', { headers: okHeaders('m1aaaaaaaaaaaaaa'), body });
  const b = await call(port, '/filter/refine', { headers: okHeaders('m2aaaaaaaaaaaaaa'), body });
  assert.equal(a.status, 200);
  assert.equal(b.status, 502); // m1의 200을 돌려받지 않고 m2 몫으로 공급자를 따로 불렀다
  assert.equal(b.json.refunded, true);
  assert.equal(n, 2);
  assert.deepEqual(db.rows.get('m:m1aaaaaaaaaaaaaa:d:2026-12-09'), { krw: 50, count: 1 });
  assert.deepEqual(db.rows.get('m:m2aaaaaaaaaaaaaa:d:2026-12-09'), { krw: 0, count: 0 });
  // m1 재전송은 m1 응답 그대로(공급자 추가 호출 0), m2 재전송은 m2 몫으로 새로 처리
  const a2 = await call(port, '/filter/refine', { headers: okHeaders('m1aaaaaaaaaaaaaa'), body });
  assert.deepEqual(a2.json, a.json);
  assert.equal(n, 2);
  const b2 = await call(port, '/filter/refine', { headers: okHeaders('m2aaaaaaaaaaaaaa'), body });
  assert.equal(b2.status, 200);
  assert.equal(n, 3);
  assert.deepEqual(db.rows.get('m:m2aaaaaaaaaaaaaa:d:2026-12-09'), { krw: 50, count: 1 });
  // 동시에 보내도 회원마다 따로 1회씩
  const provider2 = goodProvider();
  const gw2 = createRefineGateway({ provider: provider2, now: () => T0 });
  const key2 = `rf_${randomUUID()}`;
  const rs = await Promise.all(['m1', 'm2', 'm1', 'm2'].map((memberHash) => gw2.refine({ memberHash, body: payload([GOOD_CARD], key2) })));
  assert.ok(rs.every((r) => r.status === 200));
  assert.equal(provider2.calls, 2);
});

// ── GD4: 전역 한도 200건 동시 정확 단언 ──
test('GD4: HTTP 200건 동시 다듬기는 정확히 100건 200, 정확히 100건 429 BUDGET_GLOBAL_LIMIT', { timeout: 30000 }, async (t) => {
  assert.equal(BUDGET.globalDayKrw / BUDGET.refineCostKrw, 100);
  const provider = goodProvider();
  const db = createMemoryLedgerDb();
  const gw = createRefineGateway({ db, provider, verifySession: sessionOf, now: () => T0 });
  const { port } = await serve(t, (q, r) => gw.handleRefine(q, r));
  const rs = await within(Promise.all(Array.from({ length: 200 }, (_, i) => call(port, '/filter/refine', { headers: okHeaders(`g${String(i).padStart(15, '0')}`), body: payload() }))), 20000, '200건 동시');
  const ok = rs.filter((r) => r.status === 200);
  const limited = rs.filter((r) => r.status === 429);
  assert.equal(ok.length, 100);
  assert.equal(limited.length, 100);
  assert.ok(limited.every((r) => r.json.errorCode === 'BUDGET_GLOBAL_LIMIT'));
  assert.ok(ok.every((r) => r.json.cards[0].factLock === 'ok'));
  assert.deepEqual(db.rows.get('g:d:2026-12-09'), { krw: 5000 });
  assert.equal(provider.calls, 100);
  assert.equal([...db.rows.keys()].filter((k) => k.startsWith('r:')).length, 0);
});

// ── GD7 / GD8: 차단 대상 실제 연결 0 + 9종 사유 마스킹 · 응답 평문 0 ──
const BLOCK_CASES = [
  ['scheme_blocked', 'ftp://files.example.test/SECRETA01?token=SECRETA01', 'https://files.example.test/[보안상 가려진 경로]'],
  ['scheme_blocked', 'javascript:fetch("SECRETA02")', 'javascript://[보안상 가려진 주소]'],
  ['credentials_in_url', 'https://user:SECRETB01@news.example.test/a', 'https://news.example.test/[보안상 가려진 경로]'],
  ['port_blocked', 'https://news.example.test:8443/SECRETC01?q=SECRETC01', 'https://news.example.test/[보안상 가려진 경로]'],
  ['nonstandard_ip', 'https://0x7f.1/SECRETD01', 'https://0x7f.1/[보안상 가려진 경로]'],
  ['private_network', 'https://10.0.0.1/SECRETE01?x=SECRETE01', 'https://10.0.0.1/[보안상 가려진 경로]'],
  ['url_pii_or_token', 'https://news.example.test/u?token=SECRETF01', 'https://news.example.test/[보안상 가려진 경로]'],
  ['one_shot_action_url', 'https://news.example.test/reset-password/SECRETG01abc', 'https://news.example.test/[보안상 가려진 경로]'],
];
const SECRET_MARKERS = ['SECRETA01', 'SECRETA02', 'SECRETB01', 'SECRETC01', 'SECRETD01', 'SECRETE01', 'SECRETF01', 'SECRETG01', 'SECRETH0', 'user:', 'token=', 'reset-password', 'meta-data', 'latest'];

test('GD7/GD8: 첫 판정 차단 8종은 실제 연결 0 · DNS 0, 응답 전체 JSON에 비밀 평문 0건', async (t) => {
  const transport = spyTransport();
  const resolver = fakeResolver();
  const { svc } = makeService({ transport, resolver });
  const { port } = await serve(t, (q, r) => svc.handle(q, r));
  const tok = (await call(port, '/filter/meta-token')).json.metaToken;
  seen.length = 0;
  const before = conns;
  const r = await call(port, '/filter/meta', { headers: { authorization: `Bearer ${tok}` }, body: { urls: BLOCK_CASES.map(([, u]) => u) } });
  assert.equal(r.status, 200);
  assert.equal(conns, before);
  assert.equal(seen.length, 0);
  assert.equal(transport.calls.length, 0);
  assert.equal(resolver.calls.length, 0);
  r.json.results.forEach((x, i) => {
    const [reason, , shown] = BLOCK_CASES[i];
    assert.equal(x.fetchState, 'blocked', reason);
    assert.equal(x.reasonCode, reason, BLOCK_CASES[i][1]);
    assert.equal(x.urlVerdict, 'block');
    assert.equal(x.finalUrl, null); assert.equal(x.canonicalUrl, null); assert.equal(x.features, null);
    assert.equal(x.url, x.displayUrl);
    assert.ok(x.displayUrl.startsWith(shown), `${reason} ${x.displayUrl}`);
  });
  for (const s of SECRET_MARKERS) assert.ok(!r.text.includes(s), s);
  assert.equal(svc.usage(svc.verifyToken(tok).id).day, 0);
});

test('GD7/GD8: 9번째 사유 redirect_blocked도 메타데이터 주소에 연결 0, 마스킹, 응답 평문 0건', async (t) => {
  const transport = spyTransport();
  const { svc } = makeService({ transport });
  const { port } = await serve(t, (q, r) => svc.handle(q, r));
  const tok = (await call(port, '/filter/meta-token')).json.metaToken;
  seen.length = 0;
  const before = conns;
  const r = await call(port, '/filter/meta', { headers: { authorization: `Bearer ${tok}` }, body: { urls: ['https://news.example.test/to-meta-secret'] } });
  const [x] = r.json.results;
  assert.equal(x.reasonCode, 'redirect_blocked');
  assert.equal(x.errorCode, 'URL_BLOCKED_REDIRECT');
  assert.equal(x.displayUrl, 'https://169.254.169.254/[보안상 가려진 경로]');
  assert.equal(conns - before, 1); // 첫 홉 한 번만
  assert.deepEqual(transport.calls.map((c) => c.path), ['/to-meta-secret']);
  assert.ok(transport.calls.every((c) => c.host === 'news.example.test'));
  assert.ok(seen.every((s) => !s.host.includes('169.254')));
  for (const s of SECRET_MARKERS) assert.ok(!r.text.includes(s), s);
});

// ── GD9 / GD10: 유료 기사 terms · lede 길이 ──
test('GD9: 유료 기사(isAccessibleForFree:false)는 features.terms에 본문 낱말 0건(제목 구역만)', async () => {
  const { svc } = makeService();
  const [r] = await svc.fetchBatch(['https://news.example.test/paywall-long'], { tokenId: 't', ip: '1.1.1.1' });
  assert.equal(r.fetchState, 'meta_only');
  assert.equal(r.lede, '');
  assert.deepEqual(r.features.factSentences, []);
  assert.ok(r.features.terms.length > 0);
  assert.ok(r.features.terms.every((x) => x.zones.length === 1 && x.zones[0] === 'title'), JSON.stringify(r.features.terms));
  const title = r.title.toLowerCase();
  assert.ok(r.features.terms.every((x) => title.includes(x.term.toLowerCase())), JSON.stringify(r.features.terms));
  const json = JSON.stringify(r);
  for (const w of ['유료회원전용', '독점분석', '반도체', '해저케이블', '위성통신', '관계자']) assert.ok(!json.includes(w), w);
});

test('GD10: lede 길이 ≤ Math.min(160, Math.floor(본문 글자 수 × 0.15)) (시험 쪽 독립 계산)', async () => {
  const { svc } = makeService();
  const [a, l] = await svc.fetchBatch(['https://news.example.test/article', 'https://news.example.test/long'], { tokenId: 't', ip: '1.1.1.1' });
  for (const [r, paras] of [[a, DEFAULT_PARAS], [l, LONG_PARAS]]) {
    const cap = Math.min(160, Math.floor(bodyLenOf(paras) * 0.15));
    assert.ok(r.lede.length > 0, r.url);
    assert.ok(r.lede.length <= cap, `${r.url} ${r.lede.length} > ${cap}`);
  }
  assert.ok(bodyLenOf(LONG_PARAS) * 0.15 > 160); // 긴 글은 160자 상한이 걸리는 경우
  assert.ok(bodyLenOf(DEFAULT_PARAS) * 0.15 < 160); // 짧은 글은 15% 상한이 걸리는 경우
});

// ── GD12: 유튜브 oEmbed 쿼리 · 채널 차단 · EUC-KR ──
test('GD12: 유튜브 oEmbed 요청의 url 파라미터가 표준 watch 주소와 정확히 같다(watch · youtu.be · shorts)', async () => {
  const { svc } = makeService();
  for (const u of ['https://www.youtube.com/watch?v=abcdEFGhijk&t=30', 'https://youtu.be/abcdEFGhijk', 'https://www.youtube.com/shorts/abcdEFGhijk', 'https://m.youtube.com/watch?v=abcdEFGhijk']) {
    seen.length = 0;
    const [r] = await svc.fetchBatch([u], { tokenId: 't', ip: '1.1.1.1' });
    assert.equal(r.fetchState, 'ok', u);
    assert.equal(seen.length, 1, u);
    const q = new URL(seen[0].path, 'https://www.youtube.com');
    assert.equal(seen[0].host, 'www.youtube.com');
    assert.equal(q.pathname, '/oembed');
    assert.equal(q.searchParams.get('url'), 'https://www.youtube.com/watch?v=abcdEFGhijk', u);
    assert.equal(q.searchParams.get('format'), 'json');
    assert.deepEqual([...q.searchParams.keys()].sort(), ['format', 'url']);
  }
});

test('GD12/GB19: 영상 번호 없는 유튜브 채널 · 재생목록 · 홈은 HTML 직접 요청 0, 연결 0, 차감 0', async () => {
  const transport = spyTransport();
  const { svc } = makeService({ transport });
  seen.length = 0;
  const before = conns;
  const urls = ['https://www.youtube.com/@testchannel', 'https://www.youtube.com/channel/UCabcdefghijk', 'https://www.youtube.com/playlist?list=PLabcdefghijk', 'https://m.youtube.com/c/test', 'https://www.youtube.com/'];
  const rs = await svc.fetchBatch(urls, { tokenId: 'ytc', ip: '1.1.1.1' });
  assert.ok(rs.every((r) => r.fetchState === 'unreadable' && r.reasonCode === 'fetch_failed'), JSON.stringify(rs.map((r) => r.reasonCode)));
  assert.equal(seen.length, 0);
  assert.equal(transport.calls.length, 0);
  assert.equal(conns, before);
  assert.equal(svc.usage('ytc').day, 0);
});

test('GD12/GB20: Content-Type charset=EUC-KR 기사는 euc-kr로 풀어 제목이 깨지지 않는다', async () => {
  const { svc } = makeService();
  const [r] = await svc.fetchBatch(['https://news.example.test/euc'], { tokenId: 't', ip: '1.1.1.1' });
  assert.equal(r.title, '한국어 기사 제목 시험');
  assert.ok(!r.title.includes('�'));
});

// ── GD13: hostKey HMAC 비밀키 의존 ──
test('GD13: hostKey는 비밀키에 의존한다(다른 secret → 다른 64자 해시, 같은 secret → 같은 해시)', () => {
  const k1 = Buffer.alloc(32, 1), k2 = Buffer.alloc(32, 2);
  const a = makeService({ hostKeySecret: k1 }).svc, b = makeService({ hostKeySecret: k2 }).svc, a2 = makeService({ hostKeySecret: Buffer.from(k1) }).svc;
  for (const host of ['news.example.test', 'www.youtube.com']) {
    const ha = a.hostKey(host), hb = b.hostKey(host);
    assert.match(ha, /^[0-9a-f]{64}$/);
    assert.match(hb, /^[0-9a-f]{64}$/);
    assert.notEqual(ha, hb, host);
    assert.equal(a2.hostKey(host), ha);
    assert.ok(!ha.includes(host) && !hb.includes(host));
  }
  // 기본값(부팅 난수)도 인스턴스마다 다르다
  const d1 = createMetaService(), d2 = createMetaService();
  assert.notEqual(d1.hostKey('news.example.test'), d2.hostKey('news.example.test'));
});

// ── GD14: KST 04:00 토큰 만료(독립 시각) ──
const KST_0400_DEC10 = Date.UTC(2026, 11, 9, 19, 0, 0); // 2026-12-10 04:00:00 KST (제품 nextDayBoundary를 쓰지 않는다)
test('GD14: 12-09 12:00 KST 발급 토큰은 12-10 03:59:59 KST에 유효, 04:00:00 KST에 만료(독립 상수)', async (t) => {
  assert.equal(new Date(KST_0400_DEC10 + 9 * 3600 * 1000).toISOString(), '2026-12-10T04:00:00.000Z');
  const env = makeService();
  const { port } = await serve(t, (q, r) => env.svc.handle(q, r));
  const issued = (await call(port, '/filter/meta-token')).json;
  assert.equal(issued.expiresAt, new Date(KST_0400_DEC10).toISOString());
  const body = { urls: ['https://news.example.test/article'] };
  env.setClock(KST_0400_DEC10 - 1000); // 03:59:59 KST
  assert.ok(env.svc.verifyToken(issued.metaToken));
  assert.equal((await call(port, '/filter/meta', { headers: { authorization: `Bearer ${issued.metaToken}` }, body })).status, 200);
  env.setClock(KST_0400_DEC10 - 1); // 03:59:59.999
  assert.ok(env.svc.verifyToken(issued.metaToken));
  env.setClock(KST_0400_DEC10); // 04:00:00 KST
  assert.equal(env.svc.verifyToken(issued.metaToken), null);
  const late = await call(port, '/filter/meta', { headers: { authorization: `Bearer ${issued.metaToken}` }, body });
  assert.equal(late.status, 401);
  assert.equal(late.json.errorCode, 'META_TOKEN');
  // 03:59:59에 발급한 토큰은 1초 뒤 만료, 04:00에 새로 받은 토큰은 다음 날 04:00까지
  env.setClock(KST_0400_DEC10 - 1000);
  const tLast = env.svc.issueToken();
  assert.equal(Date.parse(tLast.expiresAt), KST_0400_DEC10);
  env.setClock(KST_0400_DEC10);
  assert.equal(env.svc.verifyToken(tLast.metaToken), null);
  const tNew = env.svc.issueToken();
  assert.equal(Date.parse(tNew.expiresAt), KST_0400_DEC10 + DAY);
  assert.ok(env.svc.verifyToken(tNew.metaToken));
});

// ── GD17: /slow 타임아웃 · 미완료 공급자 독립 상한 ──
test('GD17: /slow 응답 없음은 제품 totalMs 안에 TIMEOUT으로 끝난다(시험 쪽 AbortSignal.timeout 독립 상한)', { timeout: 10000 }, async () => {
  const transport = { request: http.request, port: origin.address().port, secure: false };
  const t0 = performance.now();
  await within(assert.rejects(safeFetch('https://news.example.test/slow', { resolver: fakeResolver(), ipPolicy: loopbackPolicy, transport, limits: { ...META_LIMITS, totalMs: 300, idleMs: 200 } }), (e) => e.code === 'TIMEOUT'), 3000, 'safeFetch /slow');
  const ms = performance.now() - t0;
  assert.ok(ms >= 150 && ms < 2000, `${ms}ms`);
  // 서비스 경로도 같은 상한 안에서 fetch_timeout
  let clock = T0;
  const svc = createMetaService({ secret: TEST_SECRET, resolver: fakeResolver(), ipPolicy: loopbackPolicy, transport, now: () => clock, limits: { ...META_LIMITS, totalMs: 300, idleMs: 200 } });
  const t1 = performance.now();
  const [r] = await within(svc.fetchBatch(['https://news.example.test/slow'], { tokenId: 't', ip: '1.1.1.1' }), 3000, 'fetchBatch /slow');
  assert.ok(performance.now() - t1 < 2000);
  assert.equal(r.fetchState, 'unreadable');
  assert.equal(r.reasonCode, 'fetch_timeout');
  assert.equal(r.errorCode, 'TIMEOUT');
});

test('GD17: 끝나지 않는 공급자 Promise는 providerTimeoutMs에 504로 끊기고 AbortSignal이 중단된다(독립 상한, 비환불)', { timeout: 10000 }, async (t) => {
  const db = createMemoryLedgerDb();
  let signal = null;
  const provider = (x) => { signal = x.signal; return new Promise(() => {}); };
  const gw = createRefineGateway({ db, provider, verifySession: sessionOf, now: () => T0, providerTimeoutMs: 80 });
  const { port } = await serve(t, (q, r) => gw.handleRefine(q, r));
  const t0 = performance.now();
  const r = await within(call(port, '/filter/refine', { headers: okHeaders('m7aaaaaaaaaaaaaa'), body: payload() }), 3000, '미완료 공급자');
  const ms = performance.now() - t0;
  assert.equal(r.status, 504);
  assert.deepEqual(r.json, { errorCode: 'TIMEOUT', refunded: false });
  assert.ok(ms >= 60 && ms < 2000, `${ms}ms`);
  assert.ok(signal instanceof AbortSignal);
  assert.equal(signal.aborted, true);
  assert.deepEqual(db.rows.get('m:m7aaaaaaaaaaaaaa:d:2026-12-09'), { krw: 50, count: 1 });
});

// ── SQLite 영속 장부 재시작 보존 + X-Forwarded-For 스푸핑 차단(GB18/B9) ──
test('GB7: createSqliteLedgerDb 장부는 관문 재시작(파일 다시 열기) 뒤에도 하루 2회 · 전체 합계를 지킨다', async (t) => {
  const file = tmpFile(t, 'ledger.sqlite');
  let db, db2, db3;
  try {
  db = createSqliteLedgerDb(file);
  const gw = createRefineGateway({ db, provider: goodProvider(), verifySession: sessionOf, now: () => T0 });
  const { port } = await serve(t, (q, r) => gw.handleRefine(q, r));
  assert.equal((await call(port, '/filter/refine', { headers: okHeaders('c1c2c3d4e5f60718'), body: payload() })).status, 200);
  assert.equal((await call(port, '/filter/refine', { headers: okHeaders('c1c2c3d4e5f60718'), body: payload() })).status, 200);
  assert.equal((await call(port, '/filter/refine', { headers: okHeaders('d1d2c3d4e5f60718'), body: payload() })).status, 200);
  db.close();
  db2 = createSqliteLedgerDb(file);
  assert.deepEqual(db2.rows.get('m:c1c2c3d4e5f60718:d:2026-12-09'), { krw: 100, count: 2 });
  assert.deepEqual(db2.rows.get('g:d:2026-12-09'), { krw: 150 });
  const gw2 = createRefineGateway({ db: db2, provider: goodProvider(), verifySession: sessionOf, now: () => T0, internalSecret: 'hook-secret-1234' });
  const { port: p2 } = await serve(t, (q, r) => gw2.handle(q, r));
  const third = await call(p2, '/filter/refine', { headers: okHeaders('c1c2c3d4e5f60718'), body: payload() });
  assert.equal(third.status, 429);
  assert.equal(third.json.errorCode, 'BUDGET_DAILY_LIMIT');
  assert.equal((await call(p2, '/filter/refine', { headers: okHeaders('d1d2c3d4e5f60718'), body: payload() })).status, 200);
  // 재시작 뒤 탈퇴 훅도 파일 장부에서 해당 회원 행만 지운다
  assert.equal((await call(p2, '/internal/account-deleted', { headers: { 'x-synk-internal': 'hook-secret-1234' }, body: { memberHash: 'c1c2c3d4e5f60718' } })).status, 200);
  db2.close();
  db3 = createSqliteLedgerDb(file);
  assert.ok(![...db3.rows.keys()].some((k) => k.includes('c1c2c3d4e5f60718')));
  assert.deepEqual(db3.rows.get('m:d1d2c3d4e5f60718:d:2026-12-09'), { krw: 100, count: 2 });
  assert.deepEqual(db3.rows.get('g:d:2026-12-09'), { krw: 200 });
  } finally {
    for (const x of [db, db2, db3]) { try { x?.close(); } catch { /* 이미 닫힘 */ } }
  }
});

test('GB18/B9: X-Forwarded-For 왼쪽 값 바꿔치기로 토큰 발급 · 지표 상한을 피할 수 없다', async (t) => {
  const saved = process.env.TRUST_PROXY_HOPS;
  t.after(() => { if (saved === undefined) delete process.env.TRUST_PROXY_HOPS; else process.env.TRUST_PROXY_HOPS = saved; });
  // 프록시 1단(기본): 오른쪽 끝(프록시가 붙인 값)만 믿는다
  process.env.TRUST_PROXY_HOPS = '1';
  const env = makeService();
  const { port } = await serve(t, (q, r) => env.svc.handle(q, r));
  const codes = [];
  for (let i = 0; i < 11; i += 1) codes.push((await call(port, '/filter/meta-token', { headers: { 'x-forwarded-for': `${i}.${i}.${i}.${i}, 7.7.${i}.1, 198.51.100.7` } })).status);
  assert.deepEqual(codes, [...Array(10).fill(200), 429]);
  assert.equal((await call(port, '/filter/meta-token', { headers: { 'x-forwarded-for': '198.51.100.7' } })).status, 429);
  assert.equal((await call(port, '/filter/meta-token', { headers: { 'x-forwarded-for': '198.51.100.7, 198.51.100.8' } })).status, 200);
  // 프록시 0단: X-Forwarded-For를 통째로 무시하고 소켓 주소로 센다
  process.env.TRUST_PROXY_HOPS = '0';
  const env0 = makeService();
  const { port: p0 } = await serve(t, (q, r) => env0.svc.handle(q, r));
  const codes0 = [];
  for (let i = 0; i < 11; i += 1) codes0.push((await call(p0, '/filter/meta-token', { headers: { 'x-forwarded-for': `203.0.113.${i}` } })).status);
  assert.deepEqual(codes0, [...Array(10).fill(200), 429]);
  // 지표 종점 기본 ipOf는 소켓 주소: 바꿔치기한 X-Forwarded-For로 분당 30회를 넘지 못한다
  const m = createMetricsEndpoint({ now: () => T0 });
  const { port: pm } = await serve(t, (q, r) => m.handle(q, r));
  const mc = [];
  for (let i = 0; i < 31; i += 1) mc.push((await call(pm, '/filter/metrics', { headers: { 'x-forwarded-for': `9.9.${i}.9` }, body: { events: [{ eventId: `evt_xff_${String(i).padStart(6, '0')}`, eventCode: 'brief_open', numbers: { count: 1 } }] } })).status);
  assert.deepEqual(mc, [...Array(30).fill(200), 429]);
  assert.ok(!m.counterKeys().join(' ').includes('9.9.'));
  assert.ok(!env.svc.counterKeys().join(' ').includes('198.51.100'));
});
