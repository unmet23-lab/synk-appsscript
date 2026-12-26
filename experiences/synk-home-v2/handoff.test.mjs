// node --test experiences/synk-home-v2/handoff.test.mjs
// /ai/ 와 /shift/solio/ 의 60초 진단 이어받기(public/assets/v13/diag-handoff.js) 전수 시험.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { UI as BOOK, PLANS as BOOK_PLANS } from '../synk-ai-book/src/ko/text.mjs';

const HERE = import.meta.dirname;
const ROOT = path.resolve(HERE, '../..');
const PUBLIC = path.join(HERE, 'public');
const FILE = path.join(PUBLIC, 'assets/v13/diag-handoff.js');
const require = createRequire(import.meta.url);
const H = require(FILE);
const SERVER_DIR = path.join(ROOT, 'docs/마케팅/온라인마케팅지도/engagement/company');

const NOW = Date.parse('2026-12-09T03:00:00.000Z');
const CODE = 'SYNK-ABCD-EF23';

function memStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } };
}
const tabWith = (rec) => memStorage({ [H.DIAGNOSIS_HANDOFF_KEY]: JSON.stringify(rec) });
const revokedWith = (...codes) => memStorage({ [H.HANDOFF_REVOKED_KEY]: JSON.stringify(codes.map((code) => ({ code, at: '2026-12-09T00:00:00.000Z' }))) });
const PAYLOAD = { role: 'store', bottleneck: 'ad', mode: 'recommend', budget: 'zero', path: 'academy', nextStep: 'academy-curriculum' };

/** 서버 흉내: status와 몸통을 정해 돌려주고 받은 요청을 기록한다 */
function fakeFetch(status, json, calls = []) {
  return async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    return { ok: status >= 200 && status < 300, status, json: async () => { if (json instanceof Error) throw json; return json; } };
  };
}

/* ── 상수와 금지 글자 ── */

test('상수: 서버 주소, 저장 열쇠, 경로별 같은 탭 열쇠가 글자 그대로', () => {
  assert.equal(H.HANDOFF_ENDPOINT, 'https://workspace.synk.im/api/public/handoff');
  assert.equal(H.HANDOFF_REDEEM_URL, 'https://workspace.synk.im/api/public/handoff/redeem');
  assert.equal(H.HANDOFF_REVOKED_KEY, 'synk.handoff.revoked.v1');
  assert.equal(H.DIAGNOSIS_HANDOFF_KEY, 'synk.handoff.v1');
  assert.deepEqual(H.TARGET_STORE_KEYS, { academy: 'synk.aiHandoff.v1', shift: 'synk.solioHandoff.v1' });
});

test('파일 위생: 가운뎃점, 줄표, AI 도구 이름, innerHTML 0건이고 화면 글은 textContent로만 넣는다', () => {
  const src = fs.readFileSync(FILE, 'utf8');
  for (const c of ['\u00b7', '\u2014', '\u2013']) assert.ok(!src.includes(c), c);
  assert.ok(!/chatgpt|claude|gpt|gemini|opus|sonnet|codex|클로드|제미나이|챗GPT/i.test(src));
  assert.ok(!/innerHTML|insertAdjacentHTML|outerHTML|document\.write/.test(src));
  assert.match(src, /textContent = text/);
  assert.match(src, /addEventListener\('storage'/);
});

/* ── 주소 읽기와 정리 ── */

test('readHandoffCode: #handoff= 먼저, 없으면 ?handoff=, 모양이 맞는 코드만', () => {
  assert.deepEqual(H.readHandoffCode({ hash: '', search: '' }), { present: false, code: '', from: '' });
  assert.deepEqual(H.readHandoffCode({ hash: '#handoff=' + CODE }), { present: true, code: CODE, from: 'hash' });
  assert.deepEqual(H.readHandoffCode({ hash: '#handoff=' + CODE, search: '?handoff=SYNK-ZZZZ-ZZZZ' }).code, CODE);
  assert.deepEqual(H.readHandoffCode({ search: '?utm_source=x&handoff=synk-abcd-ef23' }), { present: true, code: CODE, from: 'search' });
  assert.equal(H.readHandoffCode({ hash: '#handoff=LOCAL-0A1B2C' }).code, 'LOCAL-0A1B2C');
  for (const bad of ['SYNK-ABCD-EF2I', 'SYNK-ABC-EF23', 'LOCAL-XYZ', 'LOCAL-0123456789ABC', '<script>', 'SYNK-ABCD-EF23x', '']) {
    const r = H.readHandoffCode({ hash: '#handoff=' + encodeURIComponent(bad) });
    assert.equal(r.present, true, bad);
    assert.equal(r.code, '', bad);
  }
});

test('cleanHandoffUrl: handoff 칸만 지우고 utm_*, askKind, askLabel, 다른 조각은 글자 그대로', () => {
  assert.equal(H.cleanHandoffUrl({ pathname: '/ai/', search: '', hash: '#handoff=' + CODE }), '/ai/');
  assert.equal(H.cleanHandoffUrl({ pathname: '/ai/', search: '?utm_source=ig&utm_campaign=w4&askKind=%EA%B3%BC%EC%A0%95&askLabel=AI%20%EB%AC%B8%EC%84%9C', hash: '#handoff=' + CODE }),
    '/ai/?utm_source=ig&utm_campaign=w4&askKind=%EA%B3%BC%EC%A0%95&askLabel=AI%20%EB%AC%B8%EC%84%9C');
  assert.equal(H.cleanHandoffUrl({ pathname: '/shift/solio/', search: '?handoff=' + CODE + '&from=diagnosis&utm_medium=x', hash: '#platform' }), '/shift/solio/?from=diagnosis&utm_medium=x#platform');
  assert.equal(H.cleanHandoffUrl({ pathname: '/ai/', search: '?a=1', hash: '#handoff=' + CODE + '&ask' }), '/ai/?a=1#ask');
});

/* ── 1회 소비 규칙 ── */

test('인계 칸이 없으면 null, 모양이 틀린 코드는 invalid로 확정(settled)', async () => {
  assert.equal(await H.redeemPageHandoff({ targetService: 'academy', hash: '', search: '?utm_source=x' }), null);
  assert.deepEqual(await H.redeemPageHandoff({ targetService: 'academy', hash: '#handoff=nope' }),
    { code: '', status: 'invalid', source: 'none', payload: null, settled: true });
});

test('LOCAL 코드: 같은 탭 기록과 맞으면 한 번 쓰고 바로 지운다, 두 번째는 local-missing', async () => {
  const tab = tabWith({ code: 'LOCAL-0A1B2C', savedAt: '2026-12-08T00:00:00.000Z', expiresAt: '2026-12-15T00:00:00.000Z', payload: { ...PAYLOAD, extra: '<img onerror=1>' } });
  const calls = [];
  const first = await H.redeemPageHandoff({ targetService: 'academy', hash: '#handoff=LOCAL-0A1B2C', storage: tab, clock: NOW, fetchImpl: fakeFetch(200, {}, calls) });
  assert.deepEqual(first, { code: 'LOCAL-0A1B2C', status: 'local', source: 'storage', payload: PAYLOAD, settled: true });
  assert.equal(tab.getItem(H.DIAGNOSIS_HANDOFF_KEY), null, '쓰자마자 지운다');
  assert.equal(calls.length, 0, 'LOCAL 코드는 서버에 묻지 않는다');
  const second = await H.redeemPageHandoff({ targetService: 'academy', hash: '#handoff=LOCAL-0A1B2C', storage: tab, clock: NOW });
  assert.equal(second.status, 'local-missing');
  assert.equal(second.payload, null);
});

test('LOCAL 코드: 기한이 지났거나(expiresAt, savedAt + 7일) 코드가 다르거나 추천 경로가 다르면 거부하고 기록을 지운다', async () => {
  const expired = tabWith({ code: 'LOCAL-0A1B2C', expiresAt: '2026-12-09T02:59:59.000Z', payload: PAYLOAD });
  assert.equal((await H.redeemPageHandoff({ targetService: 'academy', hash: '#handoff=LOCAL-0A1B2C', storage: expired, clock: NOW })).status, 'local-missing');
  assert.equal(expired.getItem(H.DIAGNOSIS_HANDOFF_KEY), null);
  const oldSaved = tabWith({ code: 'LOCAL-0A1B2C', savedAt: '2026-12-02T02:00:00.000Z', payload: PAYLOAD });
  assert.equal((await H.redeemPageHandoff({ targetService: 'academy', hash: '#handoff=LOCAL-0A1B2C', storage: oldSaved, clock: NOW })).status, 'local-missing');
  const freshSaved = tabWith({ code: 'LOCAL-0A1B2C', savedAt: '2026-12-03T04:00:00.000Z', payload: PAYLOAD });
  assert.equal((await H.redeemPageHandoff({ targetService: 'academy', hash: '#handoff=LOCAL-0A1B2C', storage: freshSaved, clock: NOW })).status, 'local');
  const other = tabWith({ code: 'LOCAL-FFFF', expiresAt: '2026-12-15T00:00:00.000Z', payload: PAYLOAD });
  assert.equal((await H.redeemPageHandoff({ targetService: 'academy', hash: '#handoff=LOCAL-0A1B2C', storage: other, clock: NOW })).status, 'local-missing');
  assert.notEqual(other.getItem(H.DIAGNOSIS_HANDOFF_KEY), null, '다른 코드의 기록은 건드리지 않는다');
  for (const [target, path] of [['academy', 'shift'], ['academy', undefined], ['academy', 'marketing'], ['shift', 'academy'], ['shift', undefined]]) {
    const tab = tabWith({ code: 'LOCAL-0A1B2C', expiresAt: '2026-12-15T00:00:00.000Z', payload: { ...PAYLOAD, path } });
    const out = await H.redeemPageHandoff({ targetService: target, hash: '#handoff=LOCAL-0A1B2C', storage: tab, clock: NOW });
    assert.equal(out.status, 'local-missing', `${target} ← ${path}`);
    assert.equal(tab.getItem(H.DIAGNOSIS_HANDOFF_KEY), null);
  }
  const shiftTab = tabWith({ code: 'LOCAL-0A1B2C', expiresAt: '2026-12-15T00:00:00.000Z', payload: { ...PAYLOAD, path: 'shift', nextStep: 'solio-setup' } });
  assert.equal((await H.redeemPageHandoff({ targetService: 'shift', hash: '#handoff=LOCAL-0A1B2C', storage: shiftTab, clock: NOW })).status, 'local');
});

test('SYNK 코드: 서버에서 1회 꺼내고(credentials omit, no-referrer, 받는 서비스) 거른 값만 돌려주며 같은 탭 기록을 지운다', async () => {
  const tab = tabWith({ code: CODE, savedAt: '2026-12-08T00:00:00.000Z' });
  const calls = [];
  const out = await H.redeemPageHandoff({
    targetService: 'shift', hash: '#handoff=' + CODE, storage: tab,
    fetchImpl: fakeFetch(200, { ok: true, payload: { ...PAYLOAD, path: 'shift', role: 'org', email: 'a@b.c', budget: 'lots' } }, calls),
  });
  assert.deepEqual(out, { code: CODE, status: 'redeemed', source: 'server', payload: { role: 'org', bottleneck: 'ad', mode: 'recommend', path: 'shift', nextStep: 'academy-curriculum' }, settled: true });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, H.HANDOFF_REDEEM_URL);
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.credentials, 'omit');
  assert.equal(calls[0].init.referrerPolicy, 'no-referrer');
  assert.deepEqual(calls[0].body, { handoffCode: CODE, targetService: 'shift' });
  assert.equal(tab.getItem(H.DIAGNOSIS_HANDOFF_KEY), null);
});

test('SYNK 코드: 409 consumed, 410 gone, 403과 그 밖의 4xx rejected(같은 탭 기록 지움, settled)', async () => {
  for (const [status, want] of [[409, 'consumed'], [410, 'gone'], [403, 'rejected'], [400, 'rejected'], [404, 'rejected']]) {
    const tab = tabWith({ code: CODE, payload: PAYLOAD, expiresAt: '2026-12-15T00:00:00.000Z' });
    const out = await H.redeemPageHandoff({ targetService: 'academy', hash: '#handoff=' + CODE, storage: tab, clock: NOW, fetchImpl: fakeFetch(status, { ok: false }) });
    assert.deepEqual(out, { code: CODE, status: want, source: 'none', payload: null, settled: true }, String(status));
    assert.equal(tab.getItem(H.DIAGNOSIS_HANDOFF_KEY), null, String(status));
  }
});

test('SYNK 코드: 네트워크 오류, 시간 초과, 5xx, 408, 429, JSON 아닌 200, 요청 함수 없음은 network-error(settled false), 같은 탭 기록으로 채우지 않고 지우지도 않는다', async () => {
  const cases = [
    ['throw', async () => { throw new TypeError('offline'); }],
    ['500', fakeFetch(500, { ok: false })],
    ['503', fakeFetch(503, new Error('html'))],
    ['408', fakeFetch(408, {})],
    ['429', fakeFetch(429, {})],
    ['html200', fakeFetch(200, new Error('not json'))],
    ['ok-false-200', fakeFetch(200, { ok: false })],
    ['none', null],
    ['timeout', (url, init) => new Promise((_, no) => init.signal.addEventListener('abort', () => no(new Error('abort'))))],
  ];
  for (const [name, fetchImpl] of cases) {
    const rec = JSON.stringify({ code: CODE, payload: PAYLOAD, expiresAt: '2026-12-15T00:00:00.000Z' });
    const tab = memStorage({ [H.DIAGNOSIS_HANDOFF_KEY]: rec });
    const out = await H.redeemPageHandoff({ targetService: 'academy', hash: '#handoff=' + CODE, storage: tab, clock: NOW, fetchImpl, timeoutMs: 20 });
    assert.deepEqual(out, { code: CODE, status: 'network-error', source: 'none', payload: null, settled: false }, name);
    assert.equal(tab.getItem(H.DIAGNOSIS_HANDOFF_KEY), rec, `${name}: 기록을 그대로 둔다(연결된 뒤 서버에서 다시 꺼낸다)`);
  }
});

test('철회 기록(synk.handoff.revoked.v1)에 있는 코드는 서버에 묻지 않고 gone, 같은 탭 기록도 지운다', async () => {
  const revoked = revokedWith(CODE, 'LOCAL-0A1B2C');
  assert.equal(H.isRevokedCode(revoked, CODE), true);
  assert.equal(H.isRevokedCode(revoked, 'SYNK-ZZZZ-ZZZZ'), false);
  assert.equal(H.isRevokedCode(memStorage({ [H.HANDOFF_REVOKED_KEY]: '{bad' }), CODE), false);
  assert.equal(H.isRevokedCode(null, CODE), false);
  const calls = [];
  const tab = tabWith({ code: CODE, payload: PAYLOAD });
  const out = await H.redeemPageHandoff({ targetService: 'academy', hash: '#handoff=' + CODE, storage: tab, revokedStorage: revoked, fetchImpl: fakeFetch(200, { ok: true, payload: PAYLOAD }, calls) });
  assert.deepEqual(out, { code: CODE, status: 'gone', source: 'none', payload: null, settled: true });
  assert.equal(calls.length, 0);
  assert.equal(tab.getItem(H.DIAGNOSIS_HANDOFF_KEY), null);
  const local = tabWith({ code: 'LOCAL-0A1B2C', expiresAt: '2026-12-15T00:00:00.000Z', payload: PAYLOAD });
  assert.equal((await H.redeemPageHandoff({ targetService: 'academy', hash: '#handoff=LOCAL-0A1B2C', storage: local, revokedStorage: revoked, clock: NOW })).status, 'gone');
  assert.equal(local.getItem(H.DIAGNOSIS_HANDOFF_KEY), null);
});

test('sanitizePayload: 허용 키의 알려진 값만, 글 조각과 배열과 모르는 키는 모두 버린다', () => {
  assert.deepEqual(H.sanitizePayload(null), {});
  assert.deepEqual(H.sanitizePayload([1]), {});
  assert.deepEqual(H.sanitizePayload({ role: '<b>x</b>', bottleneck: 'ad', budget: ['zero'], mode: 'diy', path: 'shift', nextStep: 'javascript:alert(1)', __proto__: { role: 'org' }, phone: '010' }),
    { bottleneck: 'ad', mode: 'diy', path: 'shift' });
  assert.deepEqual(H.sanitizePayload(PAYLOAD), PAYLOAD);
});

/* ── 결정적 추천 ── */

const ROLES = ['store', 'brand', 'solo', 'org'];
const NECKS = ['ad', 'workflow', 'skill', 'growth'];
const ACADEMY_WANT = {
  'store:ad': ['cur-tab-shop', 'promo', '/shift/ai-one-task/?role=shop&task=adCopy'],
  'brand:ad': ['cur-tab-shop', 'video', '/shift/ai-one-task/?role=shop&task=adCopy'],
  'solo:ad': ['cur-tab-all', 'video', '/shift/ai-one-task/?role=shop&task=adCopy'],
  'org:ad': ['cur-tab-all', 'video', '/shift/ai-one-task/?role=shop&task=adCopy'],
  'store:workflow': ['cur-tab-all', 'automation', '/shift/ai-one-task/?role=shop&task=reply'],
  'brand:workflow': ['cur-tab-all', 'automation', '/shift/ai-one-task/?role=office&task=table'],
  'solo:workflow': ['cur-tab-all', 'automation', '/shift/ai-one-task/?role=office&task=table'],
  'org:workflow': ['cur-tab-company', 'automation', '/shift/ai-one-task/?role=office&task=table'],
  'store:skill': ['cur-tab-all', 'talk', '/shift/ai-one-task/?role=office&task=report'],
  'brand:skill': ['cur-tab-all', 'talk', '/shift/ai-one-task/?role=office&task=report'],
  'solo:skill': ['cur-tab-all', 'talk', '/shift/ai-one-task/?role=office&task=report'],
  'org:skill': ['cur-tab-company', 'report', '/shift/ai-one-task/?role=office&task=report'],
  'store:growth': ['cur-tab-shop', 'promo', '/shift/ai-one-task/?role=shop&task=promo'],
  'brand:growth': ['cur-tab-shop', 'promo', '/shift/ai-one-task/?role=shop&task=promo'],
  'solo:growth': ['cur-tab-all', 'maker', '/shift/ai-one-task/?role=office&task=email'],
  'org:growth': ['cur-tab-all', 'maker', '/shift/ai-one-task/?role=office&task=email'],
};

test('recommendAcademy: 업종 4 × 병목 4 = 16조합 전수 결정적 매핑, 고른 과정은 그 탭에서 보이고 과정 제목은 ai-courses.js와 같다', () => {
  const courses = require(path.join(PUBLIC, 'assets/v13/ai-courses.js')).C;
  const tabAud = { 'cur-tab-all': '', 'cur-tab-company': 'company', 'cur-tab-shop': 'shop' };
  const html = fs.readFileSync(path.join(PUBLIC, 'ai/index.html'), 'utf8');
  let n = 0;
  for (const role of ROLES) for (const bottleneck of NECKS) {
    const r = H.recommendAcademy({ role, bottleneck, budget: 'mid' });
    const [tabId, courseId, oneTaskHref] = ACADEMY_WANT[`${role}:${bottleneck}`];
    assert.deepEqual([r.tabId, r.courseId, r.oneTaskHref], [tabId, courseId, oneTaskHref], `${role}:${bottleneck}`);
    const c = courses.find((x) => x.id === courseId);
    assert.ok(c, courseId);
    assert.equal(r.courseTitle, c.title);
    assert.ok(!tabAud[tabId] || c.aud.includes(tabAud[tabId]), `${courseId}가 ${tabId}에서 보인다`);
    assert.ok(html.includes(`id="${tabId}"`), tabId);
    assert.deepEqual(r.labels, { role: H.LABELS.role[role], bottleneck: H.LABELS.bottleneck[bottleneck], budget: '10만~150만원 미만' });
    assert.deepEqual(H.recommendAcademy({ role, bottleneck, budget: 'mid' }), r, '같은 값이면 늘 같은 결과');
    n++;
  }
  assert.equal(n, 16);
});

test('recommendSolio: 16조합 전수 결정적 매핑(기능 단추, 첫 자동화 대상 3개, 3분 체험 주소), 단추는 /shift/solio/에 있다', () => {
  const html = fs.readFileSync(path.join(PUBLIC, 'shift/solio/index.html'), 'utf8');
  const TARGETS = {
    store: ['예약과 문의 답장 초안', '오늘의 메뉴나 공지 글', '주문과 받은 돈 정리'],
    brand: ['상세페이지 문구 초안', '고객 후기 정리와 답글', '주문 견적과 날짜 안내 글'],
    solo: ['제안서와 견적서 초안', '상담 기록 정리', '받은 돈과 남은 돈 정리'],
    org: ['회의록과 할 일 정리', '자료 조사 요약 보고', '사내 공지와 교육 안내 글'],
  };
  const TAB = { ad: 'st-tab-2', skill: 'st-tab-3', workflow: 'st-tab-1', growth: 'st-tab-1' };
  const ONE = { store: '/shift/ai-one-task/?role=shop&task=reply', brand: '/shift/ai-one-task/?role=shop&task=promo', solo: '/shift/ai-one-task/?role=office&task=report', org: '/shift/ai-one-task/?role=office&task=report' };
  let n = 0;
  for (const role of ROLES) for (const bottleneck of NECKS) {
    const r = H.recommendSolio({ role, bottleneck, budget: 'high' });
    assert.deepEqual(r, { tabId: TAB[bottleneck], targets: TARGETS[role], oneTaskHref: ONE[role], labels: { role: H.LABELS.role[role], bottleneck: H.LABELS.bottleneck[bottleneck], budget: '150만원 이상' } }, `${role}:${bottleneck}`);
    assert.ok(html.includes(`id="${r.tabId}"`));
    n++;
  }
  assert.equal(n, 16);
  // 진단 쪽 준비서의 대상 3개와 같은 표
  return import(pathToFileURL(path.join(ROOT, 'experiences/boss-diagnosis/data.mjs')).href).then((d) => assert.deepEqual(H.SHIFT_TARGETS, d.SHIFT_TARGETS));
});

test('라벨 표: 가운뎃점 없이 확정 문구 그대로', () => {
  assert.deepEqual(H.LABELS.role, { store: '매장 및 오프라인 사업', brand: '제품 및 커머스 브랜드', solo: '1인 기업 및 프리랜서', org: '기업 및 기관 실무 팀' });
  assert.deepEqual(H.LABELS.bottleneck, { ad: '광고와 홍보 콘텐츠 제작', workflow: '반복 업무와 고객 응대 자동화', skill: 'AI 실무 역량 강화', growth: '유입 구조와 판매 전환 개선' });
  assert.deepEqual(H.LABELS.budget, { zero: '월 10만원 미만', mid: '10만~150만원 미만', high: '150만원 이상', undecided: '아직 정하지 않음' });
});

test('쪽 연결: /ai/ 와 /shift/solio/ 가 배너 자리와 받는 경로, 해시가 맞는 스크립트를 싣는다', async () => {
  const { createHash } = await import('node:crypto');
  const shas = (f) => {
    const lf = fs.readFileSync(path.join(PUBLIC, 'assets/v13', f), 'utf8').replace(/\r\n/g, '\n');
    const crlf = lf.replace(/\n/g, '\r\n');
    return [lf, crlf].map((s) => createHash('sha256').update(s, 'utf8').digest('hex').slice(0, 12));
  };
  const ai = fs.readFileSync(path.join(PUBLIC, 'ai/index.html'), 'utf8');
  const solio = fs.readFileSync(path.join(PUBLIC, 'shift/solio/index.html'), 'utf8');
  assert.match(ai, /<main id="main" data-handoff-target="academy">/);
  assert.match(solio, /<main id="main" data-handoff-target="shift">/);
  for (const s of [ai, solio]) {
    assert.ok(s.includes('<div class="diag-bar" id="diagBanner" role="status" hidden></div>'));
    assert.ok(shas('diag-handoff.js').some((h) => s.includes(`<script defer src="/assets/v13/diag-handoff.js?v=${h}"></script>`)));
  }
  // 솔리오 쪽은 2026-12-23부터, 강의 쪽은 2026-12-25부터 전용 모양 파일을 쓴다
  for (const f of ['pages.css', 'pagenav.css', 'ai.css']) assert.ok(shas(f).some((h) => ai.includes(`/assets/v13/${f}?v=${h}`)), f);
  for (const f of ['pages.css', 'pagenav.css', 'solio.css', 'solio-story.css']) assert.ok(shas(f).some((h) => solio.includes(`/assets/v13/${f}?v=${h}`)), f);
  assert.ok(ai.indexOf('ai-courses.js?v=') < ai.indexOf('diag-handoff.js?v='), 'ai-courses.js 뒤에 싣는다');
  assert.ok(shas('ai-courses.js').some((h) => ai.includes(`/assets/v13/ai-courses.js?v=${h}`)));
  assert.ok(solio.indexOf('site.js?v=') < solio.indexOf('diag-handoff.js?v='), 'site.js 뒤에 싣는다');
  assert.match(solio, /<script defer src="\/desktop\/releases\/client\.js\?v=b41a73f06e57"><\/script>\r?\n<\/body>/);
  // 배너는 #curriculum 머리 바로 위, #tour 제목 바로 뒤
  assert.match(ai, /id="curriculum"[^>]*>\s*<div class="wrap">\s*<div class="diag-bar" id="diagBanner"/);
  assert.match(solio, /<h2 id="tr-t" class="sr">[^<]*<\/h2>\s*<div class="diag-bar" id="diagBanner"/);
  // 진단 쪽 다음 화면 주소가 이 쪽들이다
  const d = await import(pathToFileURL(path.join(ROOT, 'experiences/boss-diagnosis/data.mjs')).href);
  assert.equal(d.PATHS.academy.cta.href, '/ai/');
  assert.equal(d.PATHS.shift.cta.href, '/shift/solio/');
  assert.equal(d.AI_HANDOFF_STORE_KEY, H.TARGET_STORE_KEYS.academy);
  assert.equal(d.SOLIO_HANDOFF_STORE_KEY, H.TARGET_STORE_KEYS.shift);
});

test('ai-courses.js 진단 훅: 진단 조건이 없으면 문의 메일 주소가 예전과 1바이트도 같고, 있으면 본문 끝에 한 줄만 붙는다', () => {
  const { mailHref } = require(path.join(PUBLIC, 'assets/v13/ai-courses.js'));
  const base = '대상:\r\n희망 시간:\r\n예상 인원:\r\n일정:\r\n';
  const old = (sel) => 'mailto:hello@synk.im?subject=' + encodeURIComponent(sel ? 'AI 출강 문의: ' + sel.label : 'AI 출강 문의')
    + '&body=' + encodeURIComponent(sel ? '선택한 ' + sel.kind + ': ' + sel.label + '\r\n\r\n' + base : base);
  const sel = { kind: '과정', label: 'AI 문서와 보고서' };
  assert.equal(mailHref(null), old(null));
  assert.equal(mailHref(sel), old(sel));
  assert.equal(mailHref(sel, ''), old(sel));
  const note = '60초 진단 조건: 기업 및 기관 실무 팀, AI 실무 역량 강화, 예산 150만원 이상';
  assert.equal(mailHref(sel, note), old(sel).replace(/$/, encodeURIComponent('\r\n' + note)));
  const src = fs.readFileSync(path.join(PUBLIC, 'assets/v13/ai-courses.js'), 'utf8');
  assert.match(src, /window\.__synkAi = \{/);
  for (const k of ['selectCourse(tabId, courseId)', 'setDiagNote(text)', 'askCourse(title)']) assert.ok(src.includes(k), k);
});

/* ── 실제 서버 서비스와 연동 ── */

test('실제 customer-handoff 서비스: 진단 발급 → /ai/ redeem 1회 → 2차 409 consumed, /shift/solio/ redeem 1회, 철회 뒤 410 gone', async (t) => {
  const { Store } = await import(pathToFileURL(path.join(SERVER_DIR, 'store.mjs')).href);
  const { createCustomerHandoffService } = await import(pathToFileURL(path.join(SERVER_DIR, 'customer-handoff.mjs')).href);
  const { requestHandoff, withdrawHandoff } = await import(pathToFileURL(path.join(ROOT, 'experiences/boss-diagnosis/handoff-client.mjs')).href);
  const core = await import(pathToFileURL(path.join(ROOT, 'experiences/boss-diagnosis/core.mjs')).href);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-home-handoff-'));
  const store = new Store(dir);
  t.after(() => { store.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const service = createCustomerHandoffService({ store, clock: () => new Date().toISOString() });
  const ROUTES = { '': 'create', '/withdraw': 'withdraw', '/redeem': 'redeem' };
  const serverFetch = async (url, init) => {
    const action = ROUTES[url.slice(H.HANDOFF_ENDPOINT.length)];
    try {
      const result = service[action](JSON.parse(init.body), { client: 'test' });
      return { ok: true, status: 200, json: async () => result };
    } catch (e) { return { ok: false, status: e.status || 500, json: async () => ({ ok: false, code: e.code }) }; }
  };
  const issue = async (pick, nonce) => {
    const r = core.recommendLadder(pick);
    const hp = core.buildHandoffPayload(r);
    const out = await requestHandoff({
      payload: hp.payload, allowedFields: hp.allowedFields, snapshotHash: hp.snapshotHash, sourceService: hp.sourceService,
      targetService: hp.targetService, purpose: hp.purpose, consentVersion: hp.consentVersion,
      idempotencyKey: core.idempotencyKeyOf(hp.snapshotHash, nonce), fetchImpl: serverFetch,
    });
    assert.equal(out.mode, 'server');
    return { r, hp, out, hash: new URL(core.nextUrlOf(r, out.handoffCode), 'https://synk.im').hash };
  };

  // 아카데미: 발급 → 1회 꺼냄 → 다시 열면 409
  const a = await issue({ role: 'org', bottleneck: 'skill', mode: 'learn', budget: 'high' }, 'w4a');
  assert.equal(a.hp.targetService, 'academy');
  assert.equal(a.hash, '#handoff=' + a.out.handoffCode);
  const a1 = await H.redeemPageHandoff({ targetService: 'academy', hash: a.hash, fetchImpl: serverFetch });
  assert.equal(a1.status, 'redeemed');
  assert.deepEqual(a1.payload, a.hp.payload);
  assert.deepEqual(H.recommendAcademy(a1.payload).courseId, 'report');
  const a2 = await H.redeemPageHandoff({ targetService: 'academy', hash: a.hash, fetchImpl: serverFetch });
  assert.equal(a2.status, 'consumed');
  assert.equal(a2.payload, null);

  // 다른 화면 코드(아카데미 코드를 솔리오에서): 403 rejected
  const x = await issue({ role: 'store', bottleneck: 'skill', mode: 'learn', budget: 'mid' }, 'w4x');
  assert.equal((await H.redeemPageHandoff({ targetService: 'shift', hash: x.hash, fetchImpl: serverFetch })).status, 'rejected');

  // SHIFT: 발급 → 1회 꺼냄 → 다시 열면 409
  const s = await issue({ role: 'store', bottleneck: 'workflow', mode: 'diy', budget: 'mid' }, 'w4s');
  assert.equal(s.hp.targetService, 'shift');
  assert.equal(s.hash, '#handoff=' + s.out.handoffCode);
  const s1 = await H.redeemPageHandoff({ targetService: 'shift', hash: s.hash, fetchImpl: serverFetch });
  assert.equal(s1.status, 'redeemed');
  assert.equal(H.recommendSolio(s1.payload).tabId, 'st-tab-1');
  assert.equal((await H.redeemPageHandoff({ targetService: 'shift', hash: s.hash, fetchImpl: serverFetch })).status, 'consumed');

  // 철회한 코드: 410 gone(공용 철회 기록이 없어도 서버가 막는다)
  const w = await issue({ role: 'brand', bottleneck: 'skill', mode: 'learn', budget: 'zero' }, 'w4w');
  assert.equal((await withdrawHandoff({ handoffCode: w.out.handoffCode, withdrawToken: w.out.withdrawToken, fetchImpl: serverFetch })).server, 'withdrawn');
  const gone = await H.redeemPageHandoff({ targetService: 'academy', hash: w.hash, fetchImpl: serverFetch });
  assert.equal(gone.status, 'gone');
  assert.equal(gone.payload, null);
});

test('카본 검수 반영(B1, B2, B3, B5, B6): 6종 확정 오류 문구, 예산 포함 배너와 솔리오 3목록, 비동기 철회 재확인, CSS 방어 규칙', () => {
  const src = fs.readFileSync(FILE, 'utf8');
  const css = fs.readFileSync(path.join(PUBLIC, 'assets/v13/lando.css'), 'utf8');
  for (const line of [
    '이미 사용한 진단 이어받기 코드입니다. 다시 진단하시려면 60초 맞춤 진단을 열어 주시기 바랍니다.',
    '만료되었거나 동의가 철회된 코드입니다. 필요하시면 60초 맞춤 진단에서 새로 받으실 수 있습니다.',
    '이 페이지에서 사용할 수 없는 이어받기 코드입니다.',
    '이어받기 코드 형식을 확인하지 못했습니다.',
    '임시 저장된 진단 기록을 찾지 못했습니다. 60초 맞춤 진단에서 다시 진행해 주시기 바랍니다.',
    '지금은 서버에 연결할 수 없어 진단 내용을 불러오지 못했습니다. 연결된 뒤 새로 고침해 주시기 바랍니다.',
  ]) assert.ok(src.includes(line), line);
  assert.match(src, /parts\.push\('예산: ' \+ labels\.budget\)/);
  assert.match(src, /el\('ul', \{ class: 'diag-list' \}\)/);
  assert.match(src, /에 맞춘 첫 자동화 추천 3가지입니다\./);
  assert.match(src, /if \(isRevokedCode\(sharedStore, out\.code\)\) \{\s*revoke\(\);\s*showError\('gone'\);\s*return;\s*\}/);
  assert.match(src, /const stored = readSaved\(\);\s*if \(\(active && isRevokedCode\(sharedStore, active\)\) \|\| \(stored && isRevokedCode\(sharedStore, stored\.code\)\)\) revoke\(\);/);
  assert.ok(css.includes('.diag-bar[hidden]{display:none}'));
  assert.ok(css.includes('.diag-bar .btn.ghost{color:#fff;border-color:rgba(255,255,255,.32)}'));
  assert.ok(css.includes('.diag-bar .diag-list{'));
});

/* ── Wave 4B: 영문 3쪽, 아티스트와 콘텐츠 재방문 허브, 라이프 첫 72시간 입구 ── */

const page = (route) => fs.readFileSync(path.join(PUBLIC, route.replace(/^\//, ''), 'index.html'), 'utf8');
const ldGraph = (s) => [...s.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].flatMap((m) => JSON.parse(m[1])['@graph']);
const sectionOf = (s, id) => { const i = s.indexOf(`id="${id}"`); assert.ok(i > 0, id + ' 구역 없음'); const a = s.lastIndexOf('<section', i); return s.slice(a, s.indexOf('</section>', i) + 10); };
// /entertainment/academy/는 2026-12-12 아카데미를 SHIFT로 옮기며 검색 제외 안내 쪽이 되어 뺐다(아래 「옛 아카데미 주소」 시험이 지킨다).
const W4_ROUTES = ['/studio/', '/ai/', '/shift/solio/', '/entertainment/marketing/', '/en/studio/', '/en/ai/', '/en/shift/', '/entertainment/artist/', '/entertainment/contents/', '/entertainment/life/'];

test('옛 아카데미 주소: 지우지 않고 검색 제외 안내 쪽으로 남아 SHIFT 아카데미와 라이프 어학 준비로 잇는다', () => {
  for (const [r, ai, ko] of [['/entertainment/academy/', '/ai/', '/korean/'], ['/en/entertainment/academy/', '/en/ai/', '/en/korean/']]) {
    const s = page(r);
    assert.match(s, /<meta name="robots" content="noindex">/, r + ' noindex');
    assert.match(s, /<meta name="synk-visit-scope" content="excluded">/, r + ' 방문 측정 제외');
    assert.ok(!s.includes('visit-count.js') && !s.includes('application/ld+json'), r + ' 측정 태그와 구조화 데이터 없음');
    const btns = s.slice(s.indexOf('<div class="btns">'), s.indexOf('</div>', s.indexOf('<div class="btns">')));
    assert.deepEqual([...btns.matchAll(/href="([^"]+)"/g)].map((m) => m[1]), [ai, ko], r + ' 두 갈래');
  }
});

test('Wave 4B JSON-LD 11쪽: JSON.parse 통과, inLanguage는 WebPage, FAQPage, SoftwareApplication에만, Service와 EducationalOrganization에는 inLanguage와 hasPart 없음', () => {
  for (const r of W4_ROUTES) {
    const s = page(r);
    const lang = r.startsWith('/en/') ? 'en' : 'ko';
    const g = ldGraph(s);
    assert.ok(g.length >= 2, r + ' @graph');
    assert.ok(g.some((n) => n['@type'] === 'Organization' && n['@id'] === 'https://synk.im/#org'), r + ' Organization');
    for (const n of g) {
      if (['Service', 'EducationalOrganization'].includes(n['@type'])) {
        assert.ok(!('inLanguage' in n) && !('hasPart' in n), `${r} ${n['@type']}에 inLanguage 또는 hasPart`);
      } else if (['WebPage', 'FAQPage', 'SoftwareApplication'].includes(n['@type'])) {
        assert.equal(n.inLanguage, lang, `${r} ${n['@type']} inLanguage`);
      } else assert.ok(!('inLanguage' in n), `${r} ${n['@type']}에 inLanguage`);
      if (n['@type'] === 'FAQPage') {
        // 보이는 FAQ와 같은 건수여야 한다(qa 1-8). 12-14 솔리오 익명 집계 문답이 보이는 FAQ에 더해져 /shift/solio/와 /en/shift/는 4건이다.
        assert.equal(n.mainEntity.length, (s.match(/<details class="faq-item"/g) || []).length, r + ' FAQ가 보이는 문답과 같은 건수');
        assert.ok(n.mainEntity.length >= 3, r + ' FAQ 3건 이상');
        for (const q of n.mainEntity) assert.ok(q['@type'] === 'Question' && q.name && q.acceptedAnswer['@type'] === 'Answer' && q.acceptedAnswer.text);
      }
    }
    assert.ok(!/[\u00b7\u2014\u2013]/.test(JSON.stringify(g)), r + ' JSON-LD 금지 문자');
  }
});

test('Wave 4B JSON-LD 계약: 영문 3쪽과 허브 3쪽의 @id, 이름, 정가, 목록 건수', () => {
  const by = (r, t) => ldGraph(page(r)).filter((n) => n['@type'] === t);
  const [svc] = by('/en/studio/', 'Service');
  assert.equal(svc['@id'], 'https://synk.im/en/studio/#service');
  assert.equal(svc.name, 'SYNK PULSE Advertising Studio');
  assert.equal(svc.serviceType, 'AI Model Video & Brand Advertising');
  assert.deepEqual(svc.provider, { '@id': 'https://synk.im/#org' });
  assert.ok(svc.description);
  // 앞의 네 상품은 정가(price)이고, 기업 홍보영상만 상담으로 정하는 시작가(minPrice)다
  const won = [[99000], [290000], [590000], [1290000], [undefined, 2500000]].map(([price, from]) => [price, from, 'KRW']);
  for (const r of ['/studio/', '/en/studio/']) assert.deepEqual(by(r, 'Service')[0].offers.map(({ priceSpecification: p }) => [p.price, p.minPrice, p.priceCurrency]), won, r);
  assert.equal(by('/en/studio/', 'FAQPage').length, 1);
  const [edu] = by('/en/ai/', 'EducationalOrganization');
  assert.equal(edu['@id'], 'https://synk.im/en/ai/#academy');
  assert.equal(edu.name, 'SYNK SHIFT Academy AI Training');
  assert.equal(edu.url, 'https://synk.im/en/ai/');
  assert.deepEqual(edu.parentOrganization, { '@id': 'https://synk.im/#org' });
  assert.equal(edu.hasOfferCatalog.itemListElement.length, 4);
  const [app] = by('/en/shift/', 'SoftwareApplication');
  assert.equal(app['@id'], 'https://synk.im/en/shift/#solio');
  assert.equal(app.name, 'SOLIO');
  assert.equal(app.url, 'https://synk.im/en/shift/');
  assert.equal(app.applicationCategory, 'BusinessApplication');
  assert.equal(app.operatingSystem, 'Windows 64-bit, macOS 13 or later');
  assert.deepEqual(app.offers, { '@type': 'Offer', price: '0', priceCurrency: 'KRW', description: 'Free member preview' });
  assert.ok(!page('/en/shift/').match(/<script type="application\/ld\+json">[^<]*0\.5\.\d+/), 'planSite가 바꾸는 판 번호를 JSON-LD에 넣지 않는다');
  for (const [r, name, list, items] of [
    ['/entertainment/artist/', 'STUDIOS 아티스트 | SYNK 엔터테인먼트', 'SYNK 엔터테인먼트 아티스트 로스터', ['RIVET', 'NOCTIN', '전속 솔로 모델 2인']],
    ['/entertainment/contents/', 'STUDIOS 콘텐츠 | SYNK 엔터테인먼트', 'SYNK 엔터테인먼트 연재 시리즈', ['한국어 이야기 숏폼', '버추얼 아이돌 시리즈', 'SYNK LEVEL 회화', 'AI 실무 라이브']],
  ]) {
    const [wp] = by(r, 'WebPage');
    assert.equal(wp['@id'], `https://synk.im${r}#page`);
    assert.equal(wp.name, name);
    assert.equal(wp.url, `https://synk.im${r}`);
    const [il] = by(r, 'ItemList');
    assert.equal(il.name, list);
    assert.deepEqual(il.itemListElement.map((x) => x.name), items);
    assert.deepEqual(il.itemListElement.map((x) => x.position), items.map((_, i) => i + 1));
  }
  const [lp] = by('/entertainment/life/', 'WebPage');
  assert.equal(lp['@id'], 'https://synk.im/entertainment/life/#page');
  assert.equal(lp.name, 'LIFE 한국 생활 | SYNK 엔터테인먼트');
  assert.equal(by('/entertainment/life/', 'FAQPage').length, 1);
});

test('Wave 4B 구역 자리와 탭 계약: 새 구역이 정해진 두 구역 사이에, 탭과 패널 번호와 aria가 짝을 이룬다', () => {
  for (const [r, id, before, after, prefix, n, cls] of [
    ['/entertainment/artist/', 'follow-hub', 'idols', 'characters', 'ar', 3, 'c3'],
    ['/entertainment/contents/', 'series-hub', 'shorts', 'formats', 'ct', 4, 'c4'],
  ]) {
    const s = page(r);
    const at = (x) => s.indexOf(`id="${x}"`);
    assert.ok(at(before) < at(id) && at(id) < at(after), `${r} #${id}는 #${before}와 #${after} 사이`);
    const sec = sectionOf(s, id);
    assert.ok(sec.includes('data-tour'), r + ' data-tour');
    assert.ok(sec.includes(`<div class="tour-tabs ${cls}" role="tablist"`), r + ' ' + cls);
    for (let i = 1; i <= n; i++) {
      assert.ok(sec.includes(`id="${prefix}-tab-${i}" aria-controls="${prefix}-panel-${i}" aria-selected="${i === 1}"`), `${r} ${prefix}-tab-${i}`);
      assert.ok(new RegExp(`id="${prefix}-panel-${i}" role="tabpanel" aria-labelledby="${prefix}-tab-${i}"${i === 1 ? '>' : ' hidden>'}`).test(sec), `${r} ${prefix}-panel-${i}`);
    }
    assert.equal((sec.match(/class="ba-col before"/g) || []).length, n);
    assert.equal((sec.match(/class="ba-col after"/g) || []).length, n);
  }
  // 2026-12-25 광고 제작과 AI 활용 강의는 두 말이 같은 구역을 같은 차례로 놓고, 붙박이 차례의 줄마다 가는 구역이 있다
  for (const [r, ids] of [['/studio/', ['app', 'faces', 'steps', 'room', 'director', 'works', 'rates', 'faq']],
    ['/ai/', ['automation', 'agents', 'to-solio', 'curriculum', 'deep-cases', 'formats', 'instructors', 'book', 'ask', 'faq']]]) {
    for (const pre of ['', '/en']) {
      const s = page(pre + r);
      assert.deepEqual([...s.matchAll(/<section\b[^>]*\sid="([^"]+)"/g)].map((m) => m[1]).filter((id) => ids.includes(id)), ids, pre + r);
      const nav = s.match(/<div class="pnav"[\s\S]*?<\/nav>/)?.[0] || '';
      const to = [...nav.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]);
      assert.ok(to.length >= 7, pre + r + ' 붙박이 차례 ' + to.length);
      for (const id of to) assert.ok(s.includes(`id="${id}"`), `${pre}${r} 차례의 #${id}`);
    }
  }
  const life = page('/entertainment/life/');
  assert.ok(life.indexOf('id="workplaces"') < life.indexOf('id="first-72h"') && life.indexOf('id="first-72h"') < life.indexOf('id="settle"'));
  const f72 = sectionOf(life, 'first-72h');
  assert.ok(f72.includes('<div class="arch text-only" style="--c:4">'));
  assert.equal((f72.match(/<span class="no">0\d<\/span>/g) || []).length, 4);
  assert.ok(f72.includes('href="/path/app/#arrival72"') && f72.includes('href="/study-abroad/check/"'));
  // 12월 13일 이후 교육과 제품을 나누고, 광고는 엔터테인먼트에서 안내한다.
  const shift = page('/en/shift/');
  const academy = shift.match(/<section\b[^>]*id="academy"[^>]*>([\s\S]*?)<\/section>/)?.[1];
  assert.ok(academy, '영문 교육 칸에는 #academy가 있어야 한다');
  const lessons = [...academy.matchAll(/<a [^>]*href="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(lessons.includes('/en/ai/') && lessons.every((href) => /^\/(?:en\/ai|ai\/book\/en)\/(?:#[a-z-]+)?$/.test(href)), '교육 칸은 강의와 책으로만 이어진다: ' + lessons);
  assert.ok(shift.includes('href="/shift/ai-one-task/"') && shift.includes('href="#platform"'));
  assert.ok(page('/en/entertainment/').includes('href="/en/entertainment/marketing/"'));
  const arrival = page('/community/').match(/<div class="arv-actions">([\s\S]*?)<\/div>/)?.[1] || '';
  const actions = [...arrival.matchAll(/<a href="([^"]+)">([\s\S]*?)<\/a>/g)];
  assert.deepEqual(actions.map((a) => a[1]), ['/path/app/#arrival72', '/path/app/', '/study-abroad/']);
  assert.match(actions[0][2], /첫 72시간 체크리스트/);
  assert.match(actions[1][2], /PATH 앱/);
});

test('Wave 4B 허브 바로가기: 탭마다 정해진 주소 그대로, 바깥 주소는 새 창과 noopener, 다크 칸 대비 규칙', () => {
  const rivetLinks = [
    'https://www.youtube.com/shorts/3JVbj0AX_0M',
    'https://www.youtube.com/shorts/kITN5g1bSzE',
    'https://www.youtube.com/shorts/TkDD40_K2MM',
    'https://www.youtube.com/shorts/5jrws4hPc8I',
    'https://www.youtube.com/shorts/6Hg5DJkRpZw',
    'https://www.youtube.com/@rivet_synk',
    'https://www.instagram.com/synkpulse/',
    'https://x.com/synk_pulse',
  ];
  const noctinLinks = [
    'https://www.youtube.com/shorts/fDB0m2jKcf0',
    'https://www.youtube.com/shorts/FFbko86dlc4',
    'https://www.youtube.com/shorts/MRGULAwHVDQ',
    'https://www.youtube.com/shorts/MlTE8_gVjm0',
    'https://www.youtube.com/shorts/1oS3Ci_kfgE',
    'https://www.youtube.com/@noctin_synk',
    'https://www.instagram.com/synkpulse/',
    'https://www.facebook.com/synkpulse',
  ];
  const want = {
    '/entertainment/artist/': [
      ['/pulse/casting/#g-RIVET', ...rivetLinks],
      ['/pulse/casting/#g-NOCTIN', ...noctinLinks],
      ['/pulse/casting/#solo', '/pulse/casting/#character', 'https://www.youtube.com/@synkoriginals', 'https://www.youtube.com/shorts/YiGj2c9YRok', 'https://www.instagram.com/synk.mn/', '/level/'],
    ],
    '/en/entertainment/artist/': [
      ['/en/pulse/casting/#g-RIVET', ...rivetLinks],
      ['/en/pulse/casting/#g-NOCTIN', ...noctinLinks],
      ['/en/pulse/casting/#solo', '/en/pulse/casting/#character', 'https://www.instagram.com/synk.mn/', '/level/?lang=en'],
    ],
    '/entertainment/contents/': [
      ['/korean/idioms/', 'https://www.instagram.com/synk.mn/', 'https://www.facebook.com/synkworld'],
      ['/entertainment/artist/#follow-hub', '/pulse/casting/', 'https://www.youtube.com/@synkpulse', 'https://www.youtube.com/@rivet_synk', 'https://www.youtube.com/@noctin_synk', 'https://www.youtube.com/@synkoriginals'],
      ['/world/', '/korean/'],
      ['/shift/ai-one-task/', '/ai/', 'https://www.youtube.com/@yuhobuilds'],
    ],
  };
  for (const [r, panels] of Object.entries(want)) {
    const s = page(r);
    const hubs = [...s.matchAll(/<div class="ba-col after">[\s\S]*?<div class="hub-links">([\s\S]*?)<\/div>/g)].map((m) => m[1]);
    assert.equal(hubs.length, panels.length, r + ' 허브 수');
    hubs.forEach((h, i) => {
      const as = [...h.matchAll(/<a href="([^"]+)"([^>]*)>/g)];
      assert.deepEqual(as.map((m) => m[1]), panels[i], `${r} ${i + 1}번 탭 주소`);
      for (const [, href, rest] of as) if (/^https?:/.test(href)) assert.equal(rest, ' target="_blank" rel="noopener"', href);
    });
  }
  const css = fs.readFileSync(path.join(PUBLIC, 'assets/v13/lando.css'), 'utf8');
  assert.match(css, /\.hub-links a\{[^}]*border:1px solid rgba\(255,255,255,\.28\)[^}]*color:#fff/);
  assert.ok(css.includes('.hub-links a:hover{background:var(--solio);color:#0b0b0b;border-color:var(--solio)}'));
  assert.match(css, /--solio:#fed027;/);
  assert.ok(!/box-shadow|text-shadow|drop-shadow/.test(css.slice(css.indexOf('/* Wave 4B'))), 'Wave 4B 규칙에 그림자 없음');
});

test('Wave 4B lando.css 해시: 스타일을 쓰는 모든 쪽에서 같은 ?v=가 lando.css의 CRLF SHA-256 앞 12자(교실 두 쪽은 2026-12-12 넘김 쪽)', async () => {
  const { createHash } = await import('node:crypto');
  const lf = fs.readFileSync(path.join(PUBLIC, 'assets/v13/lando.css'), 'utf8').replace(/\r\n/g, '\n');
  const h = createHash('sha256').update(lf.replace(/\n/g, '\r\n'), 'utf8').digest('hex').slice(0, 12);
  const files = [];
  (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name === 'index.html') files.push(p); } })(PUBLIC);
  const linked = files.filter((f) => fs.readFileSync(f, 'utf8').includes('/assets/v13/lando.css?v='));
  // 45쪽에 2026-12-13 관용구 말 쪽 88개와 목록 쪽 하나(/en/korean/idioms/w/)가 더해져 134쪽이고,
  // 2026-12-15 솔리오 쓰임별 쪽 셋(/shift/solio/quotes/, /business-plan/, /grants/)이 더해져 137쪽이다
  // 2026-12-17 몽골어 유학 안내 목록, 주간 변경과 다섯 과정도 같은 스타일을 쓴다.
  const mn = ['', 'this-week', 'jbnu-lang', 'jbnu-ug', 'jj-ug', 'wku-lang', 'wku-ug'];
  const dir = path.join(PUBLIC, 'study-abroad', 'mn');
  for (const slug of mn) assert.ok(linked.includes(path.join(dir, slug, 'index.html')), '유학 안내 스타일 누락: ' + (slug || '목록'));
  // 2026-12-22 홈 둘(/, /en/)은 전용 스타일(home-daynight.css)만 써서 137쪽에서 두 쪽이 빠진다
  // 2026-12-23 두 사업부 쪽(한영)과 솔리오 쪽도 전용 스타일(pages.css)로 옮겨 다섯 쪽이 더 빠진다
  // 2026-12-25 광고 제작 쪽과 AI 활용 강의 쪽(한영)도 pages.css로 옮겨 네 쪽이 더 빠진다
  assert.equal(linked.length, 126 + mn.length);
  for (const f of linked) assert.ok(fs.readFileSync(f, 'utf8').includes(`/assets/v13/lando.css?v=${h}"`), path.relative(PUBLIC, f));
});

test('홈 끝에서 광고 제작과 AI 강의로 이동하고 메뉴에서 두 사업부와 회사를 찾는다', () => {
  for (const base of ['/', '/en/']) {
    const home = page(base);
    const links = (html) => [...html.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g)].map((m) => m[1]);
    const menu = home.match(/<nav id="gnb"[^>]*>([\s\S]*?)<\/nav>/)?.[1] || '';
    assert.deepEqual(links(menu).slice(0, 3), ['entertainment/', 'shift/', 'founder/'].map((r) => base + r));
    const end = home.match(/<footer class="end">[\s\S]*?<\/footer>/)?.[0] || '';
    const services = [...end.matchAll(/<a class="(?:[kw] )?service"[\s\S]*?<\/a>/g)].map((m) => m[0]);
    assert.deepEqual(services.flatMap(links), ['studio/', 'ai/'].map((r) => base + r));
    const names = base === '/' ? [/^광고 제작$/, /^AI 활용 강의$/] : [/^Ad Production$/, /^AI Training$/];
    services.forEach((a, i) => {
      assert.match(a.match(/<h2 class="big">([^<]+)/)?.[1] || '', names[i]);
      assert.match(a, /<p class="fact">\s*[^<\s]/);
    });
    // 한국어 홈의 강의 칸 아래에는 책 한 칸이 있고, 이름과 값은 책 판매 쪽과 같다. 영어 홈에는 없다
    const book = [...end.matchAll(/<a class="bk" href="([^"]+)"><b>([^<]+)<\/b><span>([^<]+)<\/span><\/a>/g)].map((m) => m.slice(1));
    assert.deepEqual(book, base === '/' ? [['/ai/book/', BOOK.bookTitle.replace('&', '&amp;'), `전자책 ${BOOK_PLANS[0].price.toLocaleString('ko-KR')}원, 1년간 매주 새 글`]] : []);
    // 문의는 메일 주소와 양식으로 바로 이어진다
    assert.ok(links(end).includes('mailto:hello@synk.im'));
    assert.ok(links(end).some((href) => href.startsWith('https://docs.google.com/forms/')));
    const about = page(base + 'founder/');
    const teams = [...about.matchAll(/<a href="([^"]+)"[^>]*>\s*<span class="pf-team">([^<]+)<\/span>/g)].map((m) => [m[2], m[1]]);
    assert.deepEqual(teams, [
      ['STUDIOS', base + 'entertainment/artist/'], ['PULSE', base + 'entertainment/marketing/'],
      ['LIFE', base + 'entertainment/life/'], ['PRODUCTS', base === '/' ? '/shift/solio/' : '/en/shift/#platform'],
      ['LABS', '/shift/motif/'], ['ACADEMY', base + 'ai/'],
    ]);
    for (const html of [home, about]) assert.doesNotMatch(html, /href="\/shift\/shortform\/"/);
  }
  assert.match(page('/shift/solio/'), /href="\/shift\/shortform\/"/);
  assert.match(page('/shift/shortform/'), /href="\/shift\/solio\/#platform"/);
});

test('예전 LIFE 주소와 작품별 바로가기가 한영 화면에서 알맞은 곳으로 이어진다', () => {
  for (const base of ['/', '/en/']) {
    const life = page(base + 'entertainment/life/');
    const links = [...life.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)];
    for (const [id, route] of [['s2', 'korean/'], ['s3', 'study-abroad/'], ['s4', 'community/'], ['s5', 'job/']]) {
      const anchors = links.filter(([a]) => a.includes('id="' + id + '"'));
      assert.equal(anchors.length, 1, base + '#' + id);
      assert.equal(anchors[0][1].match(/href="([^"]+)"/)?.[1], base + route);
    }
    const jump = page(base + 'entertainment/contents/').match(/<nav class="s-jump"[^>]*>([\s\S]*?)<\/nav>/)[1];
    const targets = new Map([...jump.matchAll(/<a href="([^"]+)">([^<]+)<\/a>/g)].map(([, href, title]) => [title, href]));
    const artist = base + 'entertainment/artist/';
    for (const name of ['RIVET', 'NOCTIN']) {
      const id = name.toLowerCase();
      assert.equal(targets.get(name), artist + '#' + id);
      assert.ok(page(artist).includes('id="' + id + '"'));
    }
    assert.equal(targets.get(base === '/' ? 'SYNK LEVEL' : 'SYNK LEVEL'), base === '/' ? '/world/' : '/world/?lang=en');
    assert.ok(page(base + 'entertainment/marketing/').includes('href="' + base + 'pulse/casting/"'));
  }
});

test('한영 홈의 되풀이 영상은 소리 없이 돌고, 누르면 스튜디오에 걸린 그 작품의 전체 영상이 열린다', async () => {
  const { createHash } = await import('node:crypto');
  const file = (src) => path.join(PUBLIC, src.replace(/\?.*$/, ''));
  const VIDEO = (name) => new RegExp('^https://cdn\\.synk\\.im/site/v1/home/[0-9a-f]{16}/home-' + name + '-\\d{8}[a-z]?\\.mp4$');
  const attr = (tag, name) => tag.match(new RegExp('\\s' + name + '="([^"]*)"'))?.[1];
  for (const base of ['/', '/en/']) {
    const home = page(base), studio = page(base + 'studio/'), office = base === '/' ? 'office' : 'office-en';
    // 첫 화면의 두 그룹은 큰 칸과 이름표가 같은 작품을 가리킨다
    for (const [cls, id, loop] of [['half night', 'noctin', 'night'], ['half day', 'rivet', 'day'], ['cine k', 'bridge', 'bridge-band'], ['tall', 'jamkkan', 'jamkkan-band']]) {
      const card = home.match(new RegExp('<a\\b[^>]*class="' + cls + '"[\\s\\S]*?</a>'))?.[0] || '';
      const open = card.match(/^<a\b[^>]*>/)?.[0] || '';
      assert.equal(attr(open, 'href'), base + 'studio/#work-' + id);
      // 보는 창에 뜨는 전체 영상은 스튜디오 쪽에서 재생하는 바로 그 파일이다. 한쪽만 새 판으로 바뀌면 여기서 걸린다
      assert.ok(attr(open, 'data-film') && ['src', 'data-film'].some((k) => studio.includes(k + '="' + attr(open, 'data-film') + '"')), base + id + ' 전체 영상');
      assert.ok(attr(open, 'data-title'), base + id);
      assert.ok(fs.existsSync(file(attr(open, 'data-still'))), attr(open, 'data-still'));
      assert.match(attr(card.match(/<video\b[^>]*>/)?.[0] || '', 'data-src') || '', VIDEO(loop));
      if (cls.startsWith('half')) {
        const tag = home.match(new RegExp('<a class="[nd] fact play"[^>]*href="[^"]*#work-' + id + '"[^>]*>'))?.[0] || '';
        for (const key of ['data-film', 'data-title', 'data-still']) assert.equal(attr(tag, key), attr(open, key), base + id + ' ' + key);
      }
    }
    const videos = [...home.matchAll(/<video\b[^>]*data-src=[^>]*>/g)].map((m) => m[0]);
    assert.deepEqual(videos.map((v) => attr(v, 'data-src').match(/home-(.+)-\d{8}[a-z]?\.mp4$/)?.[1]), ['night', 'day', office, 'bridge-band', 'jamkkan-band']);
    for (const v of videos) {
      for (const key of ['muted', 'loop', 'playsinline']) assert.match(v, new RegExp('\\s' + key + '(?:\\s|>)'), v);
      assert.match(v, /\spreload="none"/);
      assert.doesNotMatch(v, /\s(?:controls|autoplay|src|poster)[=\s>]/, '보이기 전에는 받지 않는다');
      if (attr(v, 'data-src-m')) assert.match(attr(v, 'data-src-m'), VIDEO(attr(v, 'data-src').match(/home-(.+)-\d{8}/)[1] + '-m'));
    }
    // 영상 밑에 깔린 첫 장 그림이 모두 있다
    for (const m of home.matchAll(/(?:src|srcset)="(\/assets\/v13\/img\/[^"]+)"/g)) assert.ok(fs.existsSync(file(m[1])), m[1]);
    // 홈 전용 스타일과 동작 파일은 내용이 바뀌면 주소도 바뀐다
    for (const name of ['home-daynight.css', 'home-daynight.js']) {
      const text = fs.readFileSync(path.join(PUBLIC, 'assets/v13', name), 'utf8').replace(/\r\n/g, '\n');
      assert.ok(home.includes('/assets/v13/' + name + '?v=' + createHash('sha256').update(text).digest('hex').slice(0, 12) + '"'), base + name + ' ?v=');
    }
    assert.doesNotMatch(home, /lando\.css|home\.css|hall-live\.js|home-works\.js/);
  }
});

test('한국어 스튜디오에서만 가격 다섯 줄 바로 아래에 견적 진단과 크몽 안전결제 링크를 표시한다', () => {
  const rates = sectionOf(page('/studio/'), 'rates');
  const url = 'https://kmong.com/gig/898976';
  const more = rates.split('</ul>')[1] || '';
  // 누른 상품이 의뢰서의 초안에 그대로 서야 한다. 상품을 붙이지 않으면 129만 원을 눌러도 15초 한 편으로 시작한다(2026-12-26)
  for (const [url, lang] of [['/studio/', ''], ['/en/studio/', '&amp;lang=en']]) {
    const rows = [...sectionOf(page(url), 'rates').matchAll(/<li><a href="https:\/\/workspace\.synk\.im\/pulse-app\/\?start=request([^"]*)">/g)].map((m) => m[1]);
    assert.deepEqual(rows, ['photo', 's15', 's30', 's60', 'corp'].map((id) => lang + '&amp;fit_pkg=' + id), url + ' 가격 다섯 줄이 누른 상품으로 의뢰서를 연다');
  }
  assert.deepEqual([...more.matchAll(/<a class="go" href="([^"]+)"/g)].map((m) => m[1]), ['/studio/fit/', url]);
  assert.ok(more.includes(`<a class="go" href="${url}" target="_blank" rel="noopener">크몽 안전결제로 의뢰하기</a>`));
  assert.ok(!page('/en/studio/').includes(url));
});

test('강의 쪽의 하루: 눈금에 뜨는 일은 펼친 하루 일정에도 같은 시각으로 있다', () => {
  for (const url of ['/ai/', '/en/ai/']) {
    const html = page(url);
    const ticks = [...html.matchAll(/<i style="[^"]*" data-t="(\d+)" data-n="[^"]+"/g)].map((m) => String(Math.floor(m[1] / 60)).padStart(2, '0') + ':' + String(m[1] % 60).padStart(2, '0'));
    const list = html.slice(html.indexOf('<ol class="names">'), html.indexOf('</ol>', html.indexOf('<ol class="names">')));
    assert.ok(ticks.length > 20, url + ' 눈금');
    assert.deepEqual(ticks.filter((at) => !list.includes(`<time datetime="${at}">`)), [], url);
  }
});

test('광고의 네 상품은 정해진 값이고 기업 홍보영상만 「부터」다(2026-12-25)', () => {
  // 더하는 돈인 외국어판만 9.9만 원부터가 맞다
  const read = (rel) => fs.readFileSync(path.join(PUBLIC, rel), 'utf8').replace(/<[^>]+>/g, '').replace(/외국어판은[^.]*(?:9\.9만)?[^.]*원부터 더합니다/g, '');
  for (const rel of ['studio/index.html', 'entertainment/marketing/index.html', 'guides/ai-video-ad-cost/index.html', 'llms.txt', 'rss.xml']) assert.doesNotMatch(read(rel), /(?:9\.9만|9만 9천|29만|59만|129만)\s?원\s?부터/, rel);
  for (const rel of ['en/studio/index.html', 'en/entertainment/marketing/index.html', 'en/guides/ai-video-ad-cost/index.html', 'llms.txt']) assert.doesNotMatch(read(rel), /starting (?:at|price|rate)|KRW\s+(?:99,000|290,000|590,000|1,290,000)\s*(?:\+|and up)/i, rel);
  assert.match(read('studio/index.html'), /250만\s?원\s?부터/);
});

test('새로 지은 광고와 강의 쪽은 지금 내용의 번호로 스타일과 동작 파일을 부른다', async () => {
  const { createHash } = await import('node:crypto');
  const tag = (name) => createHash('sha256').update(fs.readFileSync(path.join(PUBLIC, 'assets/v13', name), 'utf8').replace(/\r\n/g, '\n')).digest('hex').slice(0, 12);
  for (const [url, names] of [['/studio/', ['studio.css', 'studio.js']], ['/en/studio/', ['studio.css', 'studio.js']], ['/ai/', ['ai.css', 'ai.js', 'ai-courses.js']], ['/en/ai/', ['ai.css', 'ai.js', 'ai-courses-en.js']]]) {
    for (const name of [...names, 'pagenav.css', 'pagenav.js']) assert.ok(page(url).includes('/assets/v13/' + name + '?v=' + tag(name) + '"'), url + ' ' + name);
  }
});

test('대표 영상 자리는 수상작과 현역 아이돌의 최근 영상으로 들고, 작품은 스튜디오에서 그대로 재생된다', () => {
  // 12-15 결정: 수상작(다리가 기억하는 것, 잠깐)과 RIVET, NOCTIN 최근 영상. 옛 가상 브랜드 광고와 현역이 아닌 그룹은 대표 자리에서 뺀다.
  // 서울로 본편은 16:9로 다시 편집한 판이고, 한국어 쪽은 한국어 자막 판, 영어 쪽은 자막 없는 판을 튼다
  const seoullo = (pre) => 'https://cdn\\.synk\\.im/site/v1/studio/[0-9a-f]{16}/pulse-film-seoullo-169' + (pre ? '' : '-ko') + '-20261215\\.mp4';
  const ids = ['jamkkan', 'noctin', 'rivet'];
  const exists = (src) => assert.ok(fs.existsSync(path.join(PUBLIC, src)), src);
  for (const pre of ['', '/en']) {
    for (const r of ['/', '/entertainment/', '/entertainment/marketing/', '/studio/', '/founder/']) {
      assert.doesNotMatch(page(pre + r), /dodam|opalin|kkenoni|도담|오팔린|시스루|See-Through|깨노니/i, pre + r);
    }
    const studio = page(pre + '/studio/');
    {
      // 2026-12-25 광고 제작 쪽은 수상작 둘을 크게, 두 그룹의 영상을 그 아래 작은 칸으로 두고 누르면 같은 쪽의 전체 보기 창이 열린다
      const wall = sectionOf(studio, 'works');
      const cards = [...wall.matchAll(/<a class="(?:cut tall|cut wide|mv)" id="work-([a-z]+)"[^>]*>/g)];
      assert.deepEqual(cards.map((m) => m[1]), ['jamkkan', 'bridge', 'noctin', 'rivet']);
      for (const [tag, id] of cards) {
        const at = (k) => tag.match(new RegExp(`\\s${k}="([^"]+)"`))?.[1] || '';
        const name = { jamkkan: 'works-jamkkan-20261215', bridge: 'pulse-film-seoullo-169' + (pre ? '' : '-ko') + '-20261215' }[id] || `works-${id}-ep05-20261223`;
        assert.match(at('data-film'), new RegExp(`^https://cdn\\.synk\\.im/site/v1/studio/[0-9a-f]{16}/${name}\\.mp4$`), id);
        assert.equal(at('href'), at('data-film'), id + ': 스크립트가 없어도 영상이 열린다');
        assert.ok(at('data-title'), id);
        exists(at('data-still'));
      }
      for (const re of pre ? [/<h3>Grand Prize<\/h3><p><b>Just a Moment<\/b>[^]*?Shorts/, /<h3>Winner<\/h3><p><b>What the Bridge Remembers<\/b>/, /<h3>Selected<\/h3><p><b>At the Door<\/b>[^]*?2027 release/]
        : [/<h3>대상<\/h3><p><b>잠깐<\/b>[^]*?숏츠 부문/, /<h3>당선<\/h3><p><b>다리가 기억하는 것<\/b>/, /<h3>선정<\/h3><p><b>문 밖에 서서<\/b>[^]*?2027년 공개/]) assert.match(wall, re);
      assert.ok(/<script defer src="\/assets\/v13\/home-daynight\.js\?v=[0-9a-f]{12}"/.test(studio) && studio.includes('<dialog class="player"'), '전체 보기 창');
    }
    // PULSE 목록과 회사 소개는 스튜디오의 그 작품으로 간다
    const pulse = page(pre + '/entertainment/marketing/');
    const list = pulse.match(/<div class="list">([\s\S]*?)<\/div>/)?.[1] || '';
    assert.deepEqual([...list.matchAll(/<a href="([^"]+)"/g)].map((m) => m[1]), ids.map((id) => pre + '/studio/#work-' + id));
    const films = page(pre + '/founder/').match(/<ul class="films"[^>]*>([\s\S]*?)<\/ul>/)?.[1] || '';
    assert.deepEqual([...films.matchAll(/<b><a href="([^"]+)"/g)].map((m) => m[1]), ['bridge', ...ids].map((id) => pre + '/studio/#work-' + id));
    for (const m of (list + films).matchAll(/<img\b[^>]*src="(\/assets\/v13\/[^"]+)"/g)) exists(m[1]);
    // 공개 전인 선정작은 이력만 적는다.
    if (pre) {
      assert.match(pulse, /<p class="ps-after">"At the Door"[^<]*2027[^<]*<\/p>/);
    } else {
      assert.match(pulse, /<p class="ps-after">[^<]*「문 밖에 서서」[^<]*2027년[^<]*<\/p>/);
    }
    const reel = pulse.match(/<figure class="d-reel"[^>]*>/)?.[0] || '';
    assert.match(reel, new RegExp('data-src="' + seoullo(pre) + '"'));
    // 12-08에 만들었다 내린 23초 영상(성수 옥상 인사)을 RIVET 데뷔 필름으로 소개하지 않는다
    for (const r of ['/entertainment/marketing/', '/studio/', '/founder/']) assert.doesNotMatch(page(pre + r), /성수 옥상|Seongsu rooftop|23초|\b23s\b/, pre + r);
  }
  // PULSE 칸 영상이 뜨기 전 밑의 표지 그림이 비치지 않는다
  const cinema = fs.readFileSync(path.join(PUBLIC, 'assets/v13/cinema.css'), 'utf8');
  assert.match(cinema, /\.dp-marketing \.d-reel video\.wide\{[^}]*background:#[0-9a-f]{3,6}/i);
  // 대표 필름 칸은 두 쪽 모두 영상과 같은 16:9라, 재생해도 위아래가 비거나 자막이 잘리지 않는다
  assert.match(cinema, /\.ps-film video\.wide\{aspect-ratio:16\/9;object-fit:cover\}/);
  assert.match(cinema, /\.dp-marketing \.d-reel \.screen\{aspect-ratio:16\/9\}/);
  assert.doesNotMatch(cinema, /1600\s*\/\s*440/);
  // 전체화면에서는 화면 비율이 16:9가 아니어도 영상 가장자리와 한국어 자막이 잘리지 않는다
  assert.match(cinema, /\.ps-film video\.wide:fullscreen\{object-fit:contain\}/);
  assert.match(cinema, /\.dp-marketing \.d-reel video\.wide:fullscreen\{object-fit:contain\}/);
});

test('새로 지은 광고, 강의, 솔리오 쪽은 스타일과 동작이 같은 조건에서 세로 배치로 바뀐다', () => {
  // 한쪽만 폭 1100px까지로 두면 세로로 세운 모니터에서 글이 화면 밖으로 밀려난다(2026-12-25)
  for (const name of ['ai.css', 'ai.js', 'studio.css', 'studio.js', 'pagenav.css', 'solio-story.css', 'solio-story.js']) {
    const text = fs.readFileSync(new URL(`./public/assets/v13/${name}`, import.meta.url), 'utf8');
    assert.match(text, /\(max-width:560px\),\(orientation:portrait\)/, name);
    assert.doesNotMatch(text, /max-width:1100px\) and \(orientation:portrait/, name);
  }
});

test('회사와 두 사업부에서 인물과 작품을 보기 전에 사업과 팀을 알 수 있다', () => {
  const text = (s) => s.replace(/<(script|style|header)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<!--[\s\S]*?-->|<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const body = (route) => page(route).match(/<main\b[^>]*>([\s\S]*?)<\/main>/)?.[1] || '';
  for (const base of ['/', '/en/']) {
    const ent = body(base + 'entertainment/');
    const shift = body(base + 'shift/');
    const about = body(base + 'founder/');
    for (const [division, names] of [[ent, ['STUDIOS', 'PULSE', 'LIFE']], [shift, ['PRODUCTS', 'LABS', 'ACADEMY']]]) {
      assert.equal((division.match(/<h1\b/g) || []).length, 1);
      for (const team of names) {
        for (const area of [division, about]) {
          assert.match(text(area), new RegExp('\\b' + team + '\\b', 'i'), base + team);
        }
      }
    }
    const early = text(ent).split(/RIVET|리벳/i)[0];
    assert.match(early, /광고|브랜드|commercial|brand|advertising|campaign/i);
    // 12-19 유호님 「대놓고 대표 있으니까 이상해」: 첫 화면과 회사 소개에는 대표를 내세우지 않고,
    // 경력이 손님 판단에 필요한 강의(강사 소개)와 광고(연출과 캐스팅)에서만 보인다. 회사 소개에는 수상작이 회사 작품으로 남는다.
    assert.doesNotMatch(about, /yuho-founder|class="profile"/);
    assert.doesNotMatch(text(about), /양유호|창업자|Yuho|Yu Ho|founder Yuho/i);
    assert.doesNotMatch(page(base), /founder\/#who"|>대표 소개|>Founder </);
    assert.match(text(about), /서울로미디어캔버스|Seoullo Media Canvas/);
    assert.match(text(body(base + 'ai/')), /양유호|Yuho/);
    assert.match(text(body(base + 'studio/')), /유호|Yuho/);
    assert.doesNotMatch(about.split('</h1>')[0], /group-noctin|group-rivet/);
    assert.match(text(shift), /연구|research/i);
    assert.match(text(body(base + 'ai/')), /2027/);
    assert.doesNotMatch(text(body(base + 'entertainment/life/')).match(/^.{0,95}/)[0], /왜 이 학과를 골랐나요/);
  }
});
