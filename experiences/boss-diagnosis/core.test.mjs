// node --test experiences/boss-diagnosis/core.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import {
  cleanPick, isComplete, firstOpenStep, recommendLadder, buildDeliverable, buildHandoffPayload, makeStore, restoreState, freshState,
  sha256Hex, canonicalJson, fitPickOf, nextUrlOf, idempotencyKeyOf, marketingPlan, labelOf, KEYS, deliverableMailHref, clipText, MAIL_SUMMARY_MAX, MAILTO_URL_MAX,
  newNonce, withdrawnState, cleanOrphans, addOrphan, dropOrphan, ORPHAN_LIMIT,
} from './core.mjs';
import {
  requestHandoff, withdrawHandoff, localTokenOf, validIssue, clearSessionIfMatchCode, markRevoked, readRevoked, writeSessionRecord,
  HANDOFF_REVOKED_KEY, handoffRequestBody,
} from './handoff-client.mjs';
import * as DATA from './data.mjs';

const { COPY, QUESTIONS, PATHS, LADDER, HANDOFF_FIELDS, DELIVERABLE_TITLES, HANDOFF_SESSION_KEY, STORE_KEY, CONSENT_VERSION } = DATA;
const HERE = import.meta.dirname;
const ROOT = path.resolve(HERE, '../..');
const SERVER_DIR = path.join(ROOT, 'docs/마케팅/온라인마케팅지도/engagement/company');

/** 모든 고른 값 조합(4 × 4 × 4 × 4 = 256) */
function allPicks() {
  const out = [];
  const [a, b, c, d] = QUESTIONS.map((q) => q.list.map((o) => o.id));
  for (const role of a) for (const bottleneck of b) for (const mode of c) for (const budget of d) out.push({ role, bottleneck, mode, budget });
  return out;
}

/** 결정 규칙을 core.mjs와 따로 글로 옮긴 기대값(서로 대조한다) */
function expectedPrimary({ role, bottleneck, mode, budget }) {
  if (mode === 'learn') return 'academy';
  if (mode === 'diy') return 'shift';
  if (mode === 'delegate') return 'marketing';
  if (bottleneck === 'skill') return 'academy';
  if (bottleneck === 'workflow') return role === 'org' && budget === 'high' ? 'academy' : 'shift';
  if (bottleneck === 'ad') return budget === 'zero' ? 'shift' : 'marketing';
  if (budget === 'high') return 'marketing';
  return role === 'org' ? 'academy' : 'shift';
}

function memStorage() {
  const m = new Map();
  return {
    m,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
  };
}

/* ── 확정 문구 ── */

test('확정 문구표가 글자 그대로 들어 있다(화면 · 메타 · 버튼 · 이어받기)', () => {
  const html = fs.readFileSync(path.join(HERE, 'index.html'), 'utf8');
  assert.ok(html.includes('<title>60초 AI·마케팅 진단 | SYNK</title>'));
  assert.ok(html.includes('content="네 가지 질문에 답하면 지금 사업에 가장 맞는 실행 경로와 바로 쓸 수 있는 실물 준비서 1장을 60초 안에 받아 볼 수 있습니다."'));
  assert.equal(COPY.h1, '지금 사업에 맞는 실행 경로를 60초 안에 찾습니다');
  assert.equal(COPY.lead, '로그인 없이 네 가지만 선택하면, 직접 배울지·도구로 돌릴지·전문가에게 맡길지 기준과 함께 바로 쓸 수 있는 실물 문서 1장을 만들어 드립니다.');
  assert.deepEqual([COPY.prev, COPY.next, COPY.finish, COPY.restart], ['이전', '다음', '진단 결과 보기', '처음부터 다시 고르기']);
  assert.deepEqual(QUESTIONS.map((q) => q.title), [
    '어떤 일을 운영하고 계십니까?', '지금 가장 먼저 풀고 싶은 병목은 무엇입니까?', '어떤 방식으로 진행하는 편이 맞습니까?', '현재 예산과 착수 일정은 어느 정도입니까?']);
  assert.deepEqual(QUESTIONS.map((q) => q.key), ['role', 'bottleneck', 'mode', 'budget']);
  assert.deepEqual(QUESTIONS[3].list.map((o) => o.label), ['월 10만원 미만 · 바로 시작', '10만~150만원 미만 · 이번 달 착수', '150만원 이상 · 집중 구축', '아직 정하지 않음']);
  assert.equal(QUESTIONS[3].list[1].sub, '실무 워크숍·15~30초 광고·도구 도입');
  assert.equal(PATHS.academy.badge, '1순위 추천 · 배우기 (SYNK 아카데미)');
  assert.equal(PATHS.shift.cta.href, '/shift/solio/');
  assert.equal(PATHS.shift.sub.href, '/ai/book/');
  assert.equal(PATHS.marketing.cta.label, '60초 광고 견적·구성에 이어서 넣기');
  assert.equal(PATHS.marketing.sub.href, '/studio/');
  assert.equal(COPY.ladderTitle, 'SYNK 사장님 사다리 — 다음 단계까지 한 번에 이어집니다');
  assert.deepEqual(LADDER.map((s) => s.label), ['1단계 · 배우기 (아카데미)', '2단계 · 직접 하기 (SHIFT)', '3단계 · 맡기기 (마케팅)']);
  assert.deepEqual(HANDOFF_FIELDS.map((f) => f.label), ['업종', '핵심 병목', '선호 방식', '예산 범위', '추천 경로', '다음 단계']);
  assert.equal(COPY.consent, '위 항목을 선택한 SYNK 서비스로 1회 전달하고 7일간 보관하는 데 동의합니다.');
  assert.ok(!COPY.consent.includes(CONSENT_VERSION), '동의 버전은 서버로 보내는 값에만 두고 손님 글에는 드러내지 않는다');
  assert.equal(CONSENT_VERSION, '2026-12-07-v1');
  assert.equal(COPY.withdrawn, '동의가 철회되었고 전송된 진단 데이터가 즉시 삭제되었습니다.');
  assert.equal(COPY.localOpen, '저장된 내용으로 바로 이어서 열기');
  const app = fs.readFileSync(path.join(HERE, 'app.js'), 'utf8');
  assert.match(app, /h\('a', \{ class: 'brand', href: COPY\.homeHref, 'aria-label': 'SYNK' \}/);
  assert.equal(COPY.homeHref, '/');
  assert.match(app, /synk-master-dark\.svg/);
  assert.match(app, /h\('a', \{ class: 'top-link', href: COPY\.quoteHref \}, COPY\.quoteLink\)/);
  assert.equal(COPY.quoteHref, '/studio/fit/');
  assert.match(app, /h\('a', \{ class: 'top-link lang', href: COPY\.langHref, hreflang: COPY\.langCode, lang: COPY\.langCode \}, COPY\.langLink\)/);
  assert.deepEqual([COPY.langHref, COPY.langCode, COPY.langLink], ['/en/diagnosis/', 'en', 'EN']);
});

/* ── 추천 ── */

test('추천 매트릭스: 256개 조합 모두 결정적 1순위 · 2순위 · 까닭이 나오고 기대 규칙과 같다', () => {
  const seen = { academy: 0, shift: 0, marketing: 0 };
  for (const pick of allPicks()) {
    const r = recommendLadder(pick);
    assert.ok(r, JSON.stringify(pick));
    assert.equal(r.primary, expectedPrimary(pick), JSON.stringify(pick));
    assert.ok(PATHS[r.secondary] && r.secondary !== r.primary, `2순위: ${JSON.stringify(pick)}`);
    assert.ok(r.reason && r.secondReason, '까닭 두 줄');
    assert.deepEqual(recommendLadder({ ...pick }), r, '같은 입력이면 같은 결과');
    assert.equal(r.badge, PATHS[r.primary].badge);
    assert.deepEqual(r.ladder.map((s) => s.rank).sort(), [1, 2, 3]);
    seen[r.primary] += 1;
  }
  for (const k of Object.keys(seen)) assert.ok(seen[k] > 0, k);
  // 추천받기에서 병목이 같은 경로를 가리키면 사다리 이웃이 2순위
  assert.equal(recommendLadder({ role: 'store', bottleneck: 'skill', mode: 'recommend', budget: 'mid' }).secondary, 'shift');
  assert.equal(recommendLadder({ role: 'store', bottleneck: 'workflow', mode: 'recommend', budget: 'zero' }).secondary, 'academy');
  assert.equal(recommendLadder({ role: 'brand', bottleneck: 'ad', mode: 'learn', budget: 'mid' }).secondary, 'marketing');
});

test('고른 값 정리: 모르는 값은 버리고, 다 고르기 전에는 결과가 없다', () => {
  assert.deepEqual(cleanPick({ role: 'store', bottleneck: 'rocket', mode: 'diy', budget: 'zero', extra: 1 }), { role: 'store', bottleneck: null, mode: 'diy', budget: 'zero' });
  assert.deepEqual(cleanPick(null), { role: null, bottleneck: null, mode: null, budget: null });
  assert.equal(isComplete(cleanPick({ role: 'store' })), false);
  assert.equal(recommendLadder({ role: 'store', bottleneck: 'ad', mode: 'diy' }), null);
  assert.equal(firstOpenStep({ role: 'store', bottleneck: null }), 1);
  assert.equal(firstOpenStep({ role: 'store', bottleneck: 'ad', mode: 'diy', budget: 'mid' }), 4);
  assert.deepEqual(KEYS, ['role', 'bottleneck', 'mode', 'budget']);
});

/* ── 실물 준비서 ── */

test('실물 준비서: 경로마다 정해진 문서가 256개 조합 모두에서 결정적으로 나온다', () => {
  const ALLOWED_PRICES = ['9.9', '29', '59', '129', '250'];
  for (const pick of allPicks()) {
    const r = recommendLadder(pick);
    const d = buildDeliverable(r);
    assert.equal(d.kind, r.primary);
    assert.equal(d.title, DELIVERABLE_TITLES[r.primary]);
    assert.ok(d.text.startsWith(d.title));
    assert.deepEqual(buildDeliverable(pick), d, '고른 값만 넣어도 같은 문서');
    for (const [, v] of d.facts) assert.ok(v, '빈 칸 없음');
    if (r.primary === 'academy') {
      assert.equal(d.sections[0].items.length, 7);
      assert.ok(d.sections[0].items[6].startsWith('7일차:'));
      assert.ok(d.sections[1].items.some((x) => x.includes('수정 시간')), '수정 시간 포함 지표');
      assert.ok(d.sections[2].block && d.sections[2].items[0].startsWith('너는 '), '바로 붙여 쓰는 요청문');
      assert.ok(!d.sections[2].items[0].includes('(를)'), '조사는 받침에 맞춰 하나만 쓴다');
    }
    if (r.primary === 'shift') {
      assert.equal(d.sections[0].items.length, 3, '첫 자동화 대상 3개');
      // 솔리오 미리보기판에서 지금 되는 일만 적는다. 음성 대화, 모티프, 가게 짧은 영상은 아직 쓸 수 없다
      assert.ok(d.text.includes('솔리오') && d.text.includes('답장 초안') && d.text.includes('견적'));
      assert.doesNotMatch(d.text + PATHS.shift.title + PATHS.shift.desc, /모티프|마스코트|음성|숏폼/);
    }
    if (r.primary === 'marketing') {
      assert.equal(d.sections[1].items.length, 3, '필수 준비물 3종');
      assert.ok(d.sections[3].heading.includes('14일'));
    }
    for (const m of d.text.matchAll(/([\d.]+)만원부터/g)) assert.ok(ALLOWED_PRICES.includes(m[1]), m[0]);
  }
  // 예산별 광고 상품
  assert.equal(marketingPlan({ role: 'brand', budget: 'zero' }).main.code, 'photo');
  assert.equal(marketingPlan({ role: 'store', budget: 'zero' }).main.code, 's15');
  assert.notEqual(marketingPlan({ role: 'store', budget: 'zero' }).alt.code, 'photo', '사진은 제품 브랜드에만');
  assert.equal(marketingPlan({ role: 'org', budget: 'high' }).main.code, 'corp');
  assert.equal(marketingPlan({ role: 'solo', budget: 'high' }).main.code, 'p60');
  assert.ok(marketingPlan({ role: 'solo', budget: 'undecided' }).note.startsWith('범위별 기준'));
});

/* ── SHA-256 · 스냅숏 해시 ── */

test('순수 JS SHA-256: 표준 값과 node:crypto 값이 같다(한글 · 이모지 · 블록 경계 길이 포함)', () => {
  assert.equal(sha256Hex(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  assert.equal(sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(sha256Hex('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq'), '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1');
  const samples = ['사장님 사다리', '😀 emoji 𝄞', 'a'.repeat(55), 'a'.repeat(56), 'a'.repeat(63), 'a'.repeat(64), 'a'.repeat(65), '가'.repeat(1000)];
  for (const s of samples) assert.equal(sha256Hex(s), createHash('sha256').update(s).digest('hex'), s.slice(0, 10));
  assert.equal(sha256Hex([0, 255, 1]), createHash('sha256').update(Buffer.from([0, 255, 1])).digest('hex'));
});

test('스냅숏 해시: 전송 칸만 담고, 키 순서와 상관없이 서버 canonicalSnapshotHash와 같은 값', async () => {
  const { canonicalSnapshotHash } = await import(pathToFileURL(path.join(SERVER_DIR, 'customer-handoff.mjs')).href);
  for (const pick of allPicks()) {
    const hp = buildHandoffPayload(recommendLadder(pick));
    assert.deepEqual(Object.keys(hp.payload).sort(), [...hp.allowedFields].sort());
    assert.equal(hp.snapshotHash, canonicalSnapshotHash(hp.payload));
    assert.match(hp.snapshotHash, /^[a-f0-9]{64}$/);
  }
  assert.equal(canonicalJson({ b: 1, a: [2, { d: 3, c: undefined }] }), '{"a":[2,{"c":null,"d":3}],"b":1}');
  const hp = buildHandoffPayload({ role: 'brand', bottleneck: 'ad', mode: 'delegate', budget: 'mid' });
  assert.deepEqual(hp.payload, { role: 'brand', bottleneck: 'ad', mode: 'delegate', budget: 'mid', path: 'marketing', nextStep: 'studio-fit-quote' });
  assert.deepEqual(hp.preview.map((p) => p.label), HANDOFF_FIELDS.map((f) => f.label));
  assert.equal(hp.preview[0].value, '제품·커머스 브랜드');
  assert.equal(hp.targetService, 'studio-fit');
  assert.equal(hp.purpose, 'quote-prefill');
  assert.deepEqual(hp.fitPick, { cat: 'product', place: 'short', budget: 'b29' });
  // 개인정보 칸은 없다
  for (const k of Object.keys(hp.payload)) assert.ok(!/email|phone|name|contact|address/i.test(k), k);
});

test('다음 화면 주소: 마케팅은 주소 조각(#handoff=)으로만 코드를 넘기고, 검색 칸(?)에는 코드도 고른 값도 싣지 않는다', () => {
  const m = recommendLadder({ role: 'store', bottleneck: 'growth', mode: 'delegate', budget: 'zero' });
  const url = new URL(nextUrlOf(m, 'SYNK-ABCD-EF23'), 'https://synk.im');
  assert.equal(url.pathname, '/studio/fit/');
  assert.equal(url.search, '', 'HTTP 요청 주소 · Referer에 아무것도 싣지 않는다');
  assert.equal(url.hash, '#handoff=SYNK-ABCD-EF23');
  assert.equal(nextUrlOf(m), '/studio/fit/');
  assert.equal(nextUrlOf(m, 'LOCAL-0A1B2C'), '/studio/fit/#handoff=LOCAL-0A1B2C');
  // 아카데미 · SHIFT도 받는 화면(/ai/ · /shift/solio/)이 주소 조각에서 코드를 꺼낸다
  const academy = recommendLadder({ role: 'org', bottleneck: 'skill', mode: 'learn', budget: 'high' });
  const shift = recommendLadder({ role: 'solo', bottleneck: 'workflow', mode: 'diy', budget: 'mid' });
  assert.equal(nextUrlOf(academy, 'SYNK-ABCD-EF23'), '/ai/#handoff=SYNK-ABCD-EF23');
  assert.equal(nextUrlOf(shift, 'LOCAL-ABC'), '/shift/solio/#handoff=LOCAL-ABC');
  assert.equal(nextUrlOf(academy), '/ai/');
  assert.equal(nextUrlOf(shift), '/shift/solio/');
  for (const pick of allPicks()) {
    const r = recommendLadder(pick);
    const u = new URL(nextUrlOf(r, 'SYNK-ABCD-EF23'), 'https://synk.im');
    assert.equal(u.search, '', JSON.stringify(pick));
    for (const k of ['handoff', 'cat', 'place', 'budget', 'from', 'goal']) assert.equal(u.searchParams.get(k), null);
  }
  assert.deepEqual(fitPickOf({ role: 'brand', bottleneck: 'workflow', budget: 'zero' }), { cat: 'product', place: 'short', budget: 'b99' });
  assert.match(idempotencyKeyOf('a'.repeat(64), 'x9!'), /^[a-zA-Z0-9_-]{8,128}$/);
});

/* ── 이어받기 통신 ── */

const HP = () => buildHandoffPayload({ role: 'brand', bottleneck: 'ad', mode: 'delegate', budget: 'mid' });
const reqArgs = (hp, extra = {}) => ({
  payload: hp.payload, allowedFields: hp.allowedFields, snapshotHash: hp.snapshotHash, sourceService: hp.sourceService,
  targetService: hp.targetService, purpose: hp.purpose, consentVersion: hp.consentVersion, idempotencyKey: idempotencyKeyOf(hp.snapshotHash, 'n1'), ...extra,
});

test('이어받기: 서버가 코드를 주면 server 모드, 보낸 칸은 서버 허용 칸뿐이고 같은 탭 기록을 남긴다', async () => {
  const hp = HP();
  const calls = [];
  const storage = memStorage();
  const fetchImpl = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    return { ok: true, status: 201, json: async () => ({ ok: true, handoffCode: 'SYNK-ABCD-EF23', withdrawToken: 'f'.repeat(64), expiresAt: '2026-12-14T00:00:00.000Z', consentId: 'consent-x' }) };
  };
  const out = await requestHandoff(reqArgs(hp, { fetchImpl, storage, clock: () => '2026-12-07T00:00:00.000Z', endpoint: 'https://example.test/api/public/handoff' }));
  assert.deepEqual(out, { mode: 'server', savedAt: '2026-12-07T00:00:00.000Z', handoffCode: 'SYNK-ABCD-EF23', withdrawToken: 'f'.repeat(64), expiresAt: '2026-12-14T00:00:00.000Z', consentId: 'consent-x', sessionSaved: true });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://example.test/api/public/handoff');
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.credentials, 'omit');
  const SERVER_INPUT_KEYS = ['sourceService', 'targetService', 'purpose', 'locale', 'allowedFields', 'payload', 'snapshotHash', 'consentAccepted', 'consentVersion', 'expiresAt', 'idempotencyKey', 'minorSafeTrack', 'customerKey'];
  for (const k of Object.keys(calls[0].body)) assert.ok(SERVER_INPUT_KEYS.includes(k), k);
  assert.equal(calls[0].body.consentAccepted, true);
  assert.equal(calls[0].body.consentVersion, '2026-12-07-v1');
  assert.equal(JSON.parse(storage.getItem(HANDOFF_SESSION_KEY)).code, 'SYNK-ABCD-EF23');
});

test('이어받기: 네트워크 오류 · 시간 초과 · 5xx · 오프라인 · 거절 · 이상한 답이면 예외 없이 local-fallback', async () => {
  const hp = HP();
  const cases = [
    ['network', async () => { throw new TypeError('Failed to fetch'); }],
    ['server-error', async () => ({ ok: false, status: 503, json: async () => ({ ok: false }) })],
    ['rejected', async () => ({ ok: false, status: 400, json: async () => ({ ok: false, code: 'CONSENT_REQUIRED' }) })],
    ['bad-response', async () => ({ ok: true, status: 200, json: async () => ({ ok: true, handoffCode: '<b>x</b>' }) })],
    ['bad-response', async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('html'); } })],
    ['network', (url, init) => new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted'))))],
    ['network', undefined],
  ];
  for (const [reason, fetchImpl] of cases) {
    const storage = memStorage();
    const out = await requestHandoff(reqArgs(hp, { fetchImpl: fetchImpl ?? null, storage, timeoutMs: 20, clock: () => '2026-12-07T01:00:00.000Z' }));
    assert.equal(out.mode, 'local-fallback', reason);
    assert.equal(out.reason, reason);
    assert.equal(out.localToken, localTokenOf(hp.snapshotHash));
    assert.equal(out.savedAt, '2026-12-07T01:00:00.000Z');
    assert.deepEqual(out.payload, hp.payload);
    const rec = JSON.parse(storage.getItem(HANDOFF_SESSION_KEY));
    assert.equal(rec.code, out.localToken);
    assert.deepEqual(rec.payload, hp.payload);
  }
  let called = false;
  const off = await requestHandoff(reqArgs(hp, { online: false, fetchImpl: async () => { called = true; } }));
  assert.equal(off.mode, 'local-fallback');
  assert.equal(off.reason, 'offline');
  assert.equal(called, false, '오프라인이면 요청하지 않는다');
  // 저장소까지 막혀도 던지지 않는다
  const blocked = { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); }, removeItem() { throw new Error('x'); } };
  assert.equal((await requestHandoff(reqArgs(hp, { online: false, storage: blocked }))).mode, 'local-fallback');
});

test('철회: 서버 철회 + 같은 탭 기록 즉시 삭제, 서버가 막히면 failed로 알린다', async () => {
  const storage = memStorage();
  storage.setItem(HANDOFF_SESSION_KEY, '{"code":"SYNK-ABCD-EF23"}');
  const calls = [];
  const ok = await withdrawHandoff({
    endpoint: 'https://example.test/api/public/handoff', handoffCode: 'SYNK-ABCD-EF23', withdrawToken: 'a'.repeat(64), storage,
    fetchImpl: async (url, init) => { calls.push([url, JSON.parse(init.body)]); return { ok: true, status: 200, json: async () => ({ ok: true, withdrawn: true }) }; },
  });
  assert.deepEqual(ok, { localCleared: true, server: 'withdrawn' });
  assert.deepEqual(calls, [['https://example.test/api/public/handoff/withdraw', { handoffCode: 'SYNK-ABCD-EF23', withdrawToken: 'a'.repeat(64) }]]);
  assert.equal(storage.getItem(HANDOFF_SESSION_KEY), null);
  // 임시 기록만 있을 때: 서버에 보내지 않고 지운다
  storage.setItem(HANDOFF_SESSION_KEY, '{"code":"LOCAL-AB"}');
  let hit = false;
  const local = await withdrawHandoff({ handoffCode: undefined, localToken: 'LOCAL-AB', storage, fetchImpl: async () => { hit = true; } });
  assert.deepEqual(local, { localCleared: true, server: 'skipped' });
  assert.equal(hit, false);
  assert.equal(storage.getItem(HANDOFF_SESSION_KEY), null);
  const down = await withdrawHandoff({ handoffCode: 'SYNK-ABCD-EF23', withdrawToken: 'a'.repeat(64), storage, fetchImpl: async () => { throw new Error('offline'); } });
  assert.equal(down.server, 'failed');
  // 404 · 410: 서버에 남은 기록이 없으므로 무한 오류에 갇히지 않고 already_gone으로 정리한다
  for (const status of [404, 410]) {
    const gone = await withdrawHandoff({ handoffCode: 'SYNK-ABCD-EF23', withdrawToken: 'a'.repeat(64), storage, fetchImpl: async () => ({ ok: false, status, json: async () => ({}) }) });
    assert.equal(gone.server, 'already_gone', String(status));
  }
  // 403(철회 확인 값 불일치): 서버 기록이 살아 있을 수 있으므로 already_gone이 아니라 failed
  const forbidden = await withdrawHandoff({ handoffCode: 'SYNK-ABCD-EF23', withdrawToken: 'a'.repeat(64), storage, fetchImpl: async () => ({ ok: false, status: 403, json: async () => ({}) }) });
  assert.equal(forbidden.server, 'failed');
  const busy = await withdrawHandoff({ handoffCode: 'SYNK-ABCD-EF23', withdrawToken: 'a'.repeat(64), storage, fetchImpl: async () => ({ ok: false, status: 503, json: async () => ({}) }) });
  assert.equal(busy.server, 'failed');
});

test('서버 계약: 실제 핸드오프 서비스에 그대로 넣으면 코드가 나오고, 같은 요청 번호는 같은 코드, 철회하면 지워진다', async (t) => {
  let Store; let createCustomerHandoffService;
  try {
    ({ Store } = await import(pathToFileURL(path.join(SERVER_DIR, 'store.mjs')).href));
    ({ createCustomerHandoffService } = await import(pathToFileURL(path.join(SERVER_DIR, 'customer-handoff.mjs')).href));
  } catch (e) { t.skip(`서버 모듈을 읽지 못함: ${e.message}`); return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-boss-diagnosis-'));
  const store = new Store(dir);
  t.after(() => { store.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const clock = () => '2026-12-07T01:00:00.000Z';
  const service = createCustomerHandoffService({ store, clock });
  const asFetch = (action) => async (url, init) => {
    try {
      const result = service[action](JSON.parse(init.body), { client: 'test' });
      return { ok: true, status: 201, json: async () => result };
    } catch (e) { return { ok: false, status: e.status || 500, json: async () => ({ ok: false, code: e.code }) }; }
  };
  for (const pick of [
    { role: 'store', bottleneck: 'ad', mode: 'delegate', budget: 'mid' },
    { role: 'org', bottleneck: 'skill', mode: 'learn', budget: 'high' },
    { role: 'solo', bottleneck: 'workflow', mode: 'diy', budget: 'zero' },
  ]) {
    const hp = buildHandoffPayload(pick);
    const out = await requestHandoff(reqArgs(hp, { fetchImpl: asFetch('create'), clock }));
    assert.equal(out.mode, 'server', JSON.stringify(pick));
    assert.match(out.handoffCode, /^SYNK-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    assert.equal(out.expiresAt, '2026-12-14T01:00:00.000Z', '7일 뒤 만료');
    const again = await requestHandoff(reqArgs(hp, { fetchImpl: asFetch('create'), clock }));
    assert.equal(again.handoffCode, out.handoffCode, '같은 요청 번호면 코드가 두 번 생기지 않는다');
    const w = await withdrawHandoff({ handoffCode: out.handoffCode, withdrawToken: out.withdrawToken, fetchImpl: asFetch('withdraw') });
    assert.equal(w.server, 'withdrawn');
    assert.equal(service.preview({ handoffCode: out.handoffCode }, { client: 'test' }).status, 'withdrawn');
  }
});

/* ── 저장 · 복구 ── */

test('저장: localStorage가 막히면 sessionStorage, 둘 다 막히면 메모리로 이어 가고 다시 고를 일이 없다', () => {
  const pick = { role: 'store', bottleneck: 'ad', mode: 'diy', budget: 'zero' };
  const state = { ...freshState(), pick, step: 3, screen: 'result', consent: true };
  const local = memStorage();
  const s1 = makeStore(() => local, STORE_KEY);
  assert.equal(s1.ok, true);
  assert.equal(s1.save(state), true);
  assert.deepEqual(makeStore(() => local, STORE_KEY).load().pick, pick, '다시 접속해도 그대로');
  assert.equal(makeStore(() => local, STORE_KEY).load().screen, 'result');
  // 사생활 보호 모드: 접근부터 막힘 → 둘째 저장소
  const session = memStorage();
  const s2 = makeStore(() => { throw new Error('SecurityError'); }, STORE_KEY, () => session);
  assert.equal(s2.ok, true);
  s2.save(state);
  assert.ok(session.getItem(STORE_KEY));
  // 쓰기 막힘(용량 0) 두 곳 모두 → 메모리
  const full = { getItem: () => null, setItem: () => { throw new Error('QuotaExceeded'); }, removeItem: () => {} };
  const s3 = makeStore(() => full, STORE_KEY, () => full);
  assert.equal(s3.ok, false);
  assert.equal(s3.save(state), false);
  assert.deepEqual(s3.load().pick, pick);
  assert.equal(s3.load().screen, 'result');
  // 저장 중 갑자기 막혀도 메모리 값은 남는다
  let fail = false;
  const flaky = { m: new Map(), getItem(k) { return this.m.get(k) ?? null; }, setItem(k, v) { if (fail) throw new Error('x'); this.m.set(k, v); }, removeItem(k) { this.m.delete(k); } };
  const s4 = makeStore(() => flaky, STORE_KEY);
  fail = true;
  assert.equal(s4.save(state), false);
  assert.deepEqual(s4.load().pick, pick);
  // 깨진 기록 · 이상한 값
  local.setItem(STORE_KEY, '{깨짐');
  assert.deepEqual(makeStore(() => local, STORE_KEY).load(), freshState());
});

test('복구: 고른 값이 바뀌어 해시가 달라진 코드는 버리고, 덜 고른 상태는 결과 화면으로 열지 않는다', () => {
  const pick = { role: 'store', bottleneck: 'ad', mode: 'diy', budget: 'zero' };
  const hash = buildHandoffPayload(pick).snapshotHash;
  const server = { mode: 'server', handoffCode: 'SYNK-ABCD-EF23', withdrawToken: 'a'.repeat(64), expiresAt: '2999-01-01T00:00:00.000Z', snapshotHash: hash };
  assert.equal(restoreState({ pick, screen: 'result', handoff: server }).handoff.handoffCode, 'SYNK-ABCD-EF23');
  assert.equal(restoreState({ pick: { ...pick, budget: 'high' }, screen: 'result', handoff: server }).handoff, null);
  assert.equal(restoreState({ pick, screen: 'result', handoff: { ...server, handoffCode: 'nope' } }).handoff, null);
  assert.equal(restoreState({ pick, handoff: { mode: 'local-fallback', localToken: 'LOCAL-1', savedAt: new Date().toISOString(), snapshotHash: hash } }).handoff.mode, 'local-fallback');
  const half = restoreState({ pick: { role: 'store' }, screen: 'result', step: 3, consent: true });
  assert.equal(half.screen, 'pick');
  assert.equal(half.step, 1, '첫 빈 물음으로');
  assert.equal(half.consent, false);
  assert.equal(restoreState({ pick, screen: 'result', step: 99 }).step, 3);
});

/* ── 말투 · 디자인 ── */

/** 화면과 문서에 나가는 모든 글: 데이터 문자열 전부 + 256개 조합의 결과 · 준비서 */
function allPublicText() {
  const parts = [];
  const walk = (v) => {
    if (typeof v === 'string') parts.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(DATA);
  for (const pick of allPicks()) {
    const r = recommendLadder(pick);
    parts.push(r.reason, r.secondReason, buildDeliverable(r).text);
    buildHandoffPayload(r).preview.forEach((p) => parts.push(p.value));
  }
  parts.push(fs.readFileSync(path.join(HERE, 'index.html'), 'utf8'));
  // app.js 안의 한글 문자열 리터럴
  const app = fs.readFileSync(path.join(HERE, 'app.js'), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '');
  for (const m of app.matchAll(/'([^'\n]*[가-힣][^'\n]*)'/g)) parts.push(m[1]);
  return parts.join('\n');
}

test('금지 말투: 과잉 해요체 · AI 말투 · 억지 순우리말이 0건', () => {
  const text = allPublicText();
  const banned = [
    /해요/, /드려요/, /봐요/, /[가-힣]+(어|아|여)요[.!?\s]/, /에요/, /예요/, /세요/, /할게요/, /줄게요/, /까요\?/,
    /혁신/, /획기적/, /완벽/, /놀라운/, /극대화/, /시너지/, /레버리지/, /여정/, /잠재력/, /한 단계 더/, /차원이 다른/, /게임 체인저/,
    /원활/, /손쉽게/, /손쉬운/, /단 하나의/, /마법/, /새로운 시대/, /지금 바로 경험/, /최고의/, /압도적/, /무한한/,
    /누리집/, /갈무리/, /톺아/, /쪽글/, /나들목/, /길라잡이/, /셈틀/, /누리꾼/, /알림판/, /글눈/, /두루누리/, /짜임새판/,
    /인공지능/, /보장/, /무제한/,
  ];
  for (const re of banned) {
    const m = re.exec(text);
    assert.equal(m, null, `${re} → ${m && text.slice(Math.max(0, m.index - 20), m.index + 20)}`);
  }
});

test('디자인 제약: 순백 · 순흑 · 1px 헤어라인, 외부 CDN · 크림색 · 글로우 · 고정 띠 · 어중간한 모서리 없음', () => {
  const css = fs.readFileSync(path.join(HERE, 'style.css'), 'utf8');
  const html = fs.readFileSync(path.join(HERE, 'index.html'), 'utf8');
  for (const v of ['#FFFFFF', '#0A0A0A', '#F5F5F5', 'rgba(10, 10, 10, .14)', '#FED027']) assert.ok(css.includes(v), v);
  assert.ok(css.includes('SUIT, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif'));
  assert.ok(css.includes('"DM Mono", ui-monospace, monospace'));
  for (const f of ['index.html', 'style.css', 'app.js', 'core.mjs', 'data.mjs', 'handoff-client.mjs']) {
    const t = fs.readFileSync(path.join(HERE, f), 'utf8');
    assert.ok(!/(fonts\.googleapis|cdn\.|unpkg|jsdelivr|cdnjs)/i.test(t), `${f}: 외부 CDN`);
  }
  assert.ok(!/position:\s*(fixed|sticky)/.test(css), '고정 띠');
  assert.ok(!/box-shadow/.test(css), '그림자 · 글로우');
  assert.ok(!/border-radius:\s*(1[4-9]|2[0-2])px/.test(css), '14~22px 모서리');
  assert.ok(!/#(F5F0E6|FAF7F0|FFF8E7|F5EBDD|FDF6EC|EFE6D8)/i.test(css), '크림 · 베이지');
  assert.ok(!/double/.test(css), '이중 테두리');
  assert.ok(!/text-decoration:\s*underline/.test(css));
  assert.ok(/<html lang="ko">/.test(html));
  assert.ok(/@media print/.test(css));
  // 가로 스크롤 0: 고정 너비 칸이 화면보다 넓지 않다
  for (const m of css.matchAll(/(?:^|[;{\s])(?:min-)?width:\s*(\d+)px/g)) assert.ok(Number(m[1]) <= 360, m[0]);
});

test('화면 접근성: 진행 표시 aria · 라디오 키보드 이동 · 상태 aria-live · 동의는 미리 체크하지 않음', () => {
  const app = fs.readFileSync(path.join(HERE, 'app.js'), 'utf8');
  assert.match(app, /role: 'radiogroup'/);
  assert.match(app, /role: 'radio', 'aria-checked'/);
  assert.match(app, /onkeydown: gridKey/);
  assert.match(app, /role: 'progressbar'/);
  assert.match(app, /`\$\{state\.step \+ 1\} \/ \$\{QUESTIONS\.length\}`/);
  assert.match(app, /'aria-live': 'polite'/);
  assert.match(app, /box\.checked = state\.consent === true;/);
  assert.match(app, /if \(busy \|\| !state\.consent\) return;/);
  assert.match(app, /makeStore\(safeStorage\('localStorage'\), STORE_KEY, sessionStore\)/);
  // 서버로 보내는 곳은 이어받기 두 주소뿐: app.js가 handoff-client.mjs의 주소 상수로 직접 부른다(공개 사본 허용API 규칙)
  assert.deepEqual([...app.matchAll(/fetch\(([^,)]*)/g)].map((m) => m[1]), ['HANDOFF_WITHDRAW_URL', 'HANDOFF_ENDPOINT']);
  // 화면이 불러오는 모듈은 모두 같은 판(?v=5)이다
  for (const f of ['app.js', 'core.mjs', 'handoff-client.mjs', 'share-card.mjs']) {
    const t = fs.readFileSync(path.join(HERE, f), 'utf8');
    for (const m of t.matchAll(/from '(\.\/[^']+)'/g)) assert.match(m[1], /\?v=5$/, `${f}: ${m[1]}`);
    assert.ok(!/innerHTML/.test(t), `${f}: innerHTML`);
  }
});

test('labelOf: 칸 이름을 돌려주고 모르면 빈 글', () => {
  assert.equal(labelOf('mode', 'recommend'), '현재 상황에 맞춰 추천받기');
  assert.equal(labelOf('mode', 'nope'), '');
});

/* ════════ Wave 3B 교차 검수 보완(아스트라 P1 11 · P2 4 + 페이블 P1 3 · P2 5) ════════ */

const STUDIO_DIR = path.join(ROOT, 'experiences/studio-fit');
const importStudio = (f) => import(pathToFileURL(path.join(STUDIO_DIR, f)).href);
const FUTURE = '2999-01-01T00:00:00.000Z';
const TOKEN = 'b'.repeat(64);
const okIssue = (extra = {}) => ({ ok: true, status: 201, json: async () => ({ ok: true, handoffCode: 'SYNK-ABCD-EF23', withdrawToken: TOKEN, expiresAt: FUTURE, consentId: 'c', ...extra }) });

test('승계 일치: 80개 마케팅 1순위 조합 전부 준비서 1순위 상품 · 정가 === /studio/fit/ recommend(fitPickOf) (불일치 0건)', async () => {
  const { recommend } = await importStudio('core.mjs');
  const marketing = allPicks().filter((p) => recommendLadder(p).primary === 'marketing');
  assert.equal(marketing.length, 80);
  const bad = [];
  for (const pick of marketing) {
    const plan = marketingPlan(pick);
    const fit = recommend(fitPickOf(pick));
    assert.ok(fit, `studio-fit이 결과를 내지 못함: ${JSON.stringify(pick)}`);
    if (plan.main.code !== fit.main.code || plan.main.name !== fit.main.name || plan.main.price !== fit.main.price) bad.push(pick);
    // 준비서 글에도 같은 1순위가 적힌다
    assert.ok(buildDeliverable(pick).text.includes(`추천: ${fit.main.name}, ${fit.main.price}`), JSON.stringify(pick));
  }
  assert.deepEqual(bad, [], `불일치 ${bad.length}건`);
});

test('승계 일치: 256개 전체 조합에서도 준비서 1순위 · 대안 === studio-fit 결정표, fitPickOf는 늘 세 칸을 채운다', async () => {
  const { recommend } = await importStudio('core.mjs');
  for (const pick of allPicks()) {
    const f = fitPickOf(pick);
    assert.ok(f.cat && f.place && f.budget, JSON.stringify(pick));
    const fit = recommend(f);
    const plan = marketingPlan(pick);
    assert.equal(plan.main.code, fit.main.code, JSON.stringify(pick));
    assert.equal(plan.alt.code, fit.alt.code, JSON.stringify(pick));
    assert.equal(plan.main.price, fit.main.price);
    assert.deepEqual(fit.notices, [], `사진 전용 안내가 뜨는 조합으로 넘기지 않는다: ${JSON.stringify(pick)}`);
  }
});

test('승계 일치: 어긋났던 4패턴(zero+growth · mid · high+org · unknown+ad+auto)을 하나씩 못 박는다', async () => {
  const { recommend } = await importStudio('core.mjs');
  const same = (pick, code) => {
    assert.equal(marketingPlan(pick).main.code, code, JSON.stringify(pick));
    assert.equal(recommend(fitPickOf(pick)).main.code, code, JSON.stringify(pick));
  };
  for (const role of ['store', 'solo', 'org']) same({ role, bottleneck: 'growth', mode: 'delegate', budget: 'zero' }, 's15');
  same({ role: 'brand', bottleneck: 'growth', mode: 'delegate', budget: 'zero' }, 'photo');
  for (const role of ['store', 'brand', 'solo', 'org']) for (const bottleneck of ['ad', 'workflow', 'skill', 'growth']) same({ role, bottleneck, mode: 'delegate', budget: 'mid' }, 's15');
  same({ role: 'org', bottleneck: 'growth', mode: 'recommend', budget: 'high' }, 'corp');
  assert.equal(marketingPlan({ role: 'org', bottleneck: 'ad', mode: 'delegate', budget: 'high' }).main.price, '250만원부터');
  same({ role: 'store', bottleneck: 'ad', mode: 'delegate', budget: 'high' }, 'p60');
  for (const role of ['store', 'brand', 'solo', 'org']) same({ role, bottleneck: 'ad', mode: 'recommend', budget: 'undecided' }, 's15');
  // 예산 미정인데 「예산이 있으면」이라고 쓰지 않는다
  const r = recommendLadder({ role: 'store', bottleneck: 'ad', mode: 'recommend', budget: 'undecided' });
  assert.equal(r.reasonKey, 'adUndecided');
  assert.ok(!r.reason.includes('예산이 있으면'));
  assert.ok(r.reason.startsWith('바로 매출과 문의에 연결할 광고 제작이 목적이면'));
  assert.equal(recommendLadder({ role: 'store', bottleneck: 'ad', mode: 'recommend', budget: 'mid' }).reasonKey, 'adPaid');
});

test('예산 선택지: 0원부터 끝까지 빈 구간 없이 이어지고(10만 · 150만 경계) 미정까지 네 칸', () => {
  const labels = QUESTIONS[3].list.map((o) => o.label);
  assert.equal(labels.length, 4);
  assert.ok(labels[0].startsWith('월 10만원 미만'));
  assert.ok(labels[1].startsWith('10만~150만원 미만'));
  assert.ok(labels[2].startsWith('150만원 이상'));
  assert.equal(labels[3], '아직 정하지 않음');
  assert.ok(!labels.join(' ').includes('30만~100만원'), '20만 · 120만 같은 빈 구간이 없다');
  assert.ok(DATA.BUDGET_NOTES.zero.startsWith('월 10만원 미만'));
});

test('승계 표: 진단 data.mjs와 studio-fit handoff.mjs의 대응표 · 변환 결과가 256개 조합 모두 같다', async () => {
  const H = await importStudio('handoff.mjs');
  for (const k of ['FIT_CAT', 'FIT_PLACE', 'FIT_BUDGET', 'FIT_BUDGET_BY_ROLE']) assert.deepEqual(H[k], DATA[k], k);
  for (const pick of allPicks()) assert.deepEqual(H.fitPickOf(buildHandoffPayload(pick).payload), fitPickOf(pick), JSON.stringify(pick));
  assert.equal(DATA.STUDIO_FIT_STORE_KEY, (await importStudio('data.mjs')).STORE_KEY);
});

test('기본 서버 주소: 두 승계 파일 모두 상수 https://workspace.synk.im/api/public/handoff 글자 그대로(미리보기 서버 치환용)', async () => {
  const LIVE = 'https://workspace.synk.im/api/public/handoff';
  for (const f of [path.join(HERE, 'handoff-client.mjs'), path.join(STUDIO_DIR, 'handoff.mjs')]) {
    assert.ok(fs.readFileSync(f, 'utf8').includes(`export const HANDOFF_ENDPOINT = '${LIVE}';`), f);
  }
  const C = await import('./handoff-client.mjs');
  assert.equal(C.HANDOFF_ENDPOINT, LIVE);
  assert.equal((await importStudio('handoff.mjs')).HANDOFF_ENDPOINT, LIVE);
});

test('서버 답 엄격 검증: 코드 + 64자 철회 토큰 + ok가 모두 있어야 server, HTML 200 · 토큰 빠짐은 local-fallback(+멱등 복구 값)', async () => {
  const hp = HP();
  const cases = [
    ['토큰 빠짐', async () => ({ ok: true, status: 201, json: async () => ({ ok: true, handoffCode: 'SYNK-ABCD-EF23' }) })],
    ['토큰 모양 틀림', async () => okIssue({ withdrawToken: 'xyz' })],
    ['ok 아님', async () => okIssue({ ok: false })],
    ['HTML 200', async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('Unexpected token <'); } })],
    ['res.ok 거짓', async () => ({ ok: false, status: 302, json: async () => ({ ok: true, handoffCode: 'SYNK-ABCD-EF23', withdrawToken: TOKEN }) })],
  ];
  for (const [name, fetchImpl] of cases) {
    const out = await requestHandoff(reqArgs(hp, { fetchImpl, storage: memStorage() }));
    assert.equal(out.mode, 'local-fallback', name);
    assert.ok(out.pendingRecovery, `${name}: 서버에 생겼을지 모르므로 복구 값을 남긴다`);
    assert.equal(out.pendingRecovery.idempotencyKey, idempotencyKeyOf(hp.snapshotHash, 'n1'));
    assert.equal(out.pendingRecovery.requestBody.idempotencyKey, out.pendingRecovery.idempotencyKey);
    assert.ok(Date.parse(out.expiresAt) > Date.parse(out.savedAt), '임시 기록에도 만료 시각');
  }
  const net = await requestHandoff(reqArgs(hp, { fetchImpl: async () => { throw new TypeError('Failed to fetch'); } }));
  assert.equal(net.reason, 'network');
  assert.ok(net.pendingRecovery, '응답 유실(network)이면 복구 값');
  const rej = await requestHandoff(reqArgs(hp, { fetchImpl: async () => ({ ok: false, status: 400, json: async () => ({ ok: false }) }) }));
  assert.equal(rej.pendingRecovery, undefined, '4xx 거절은 서버에 남은 것이 없다');
  const off = await requestHandoff(reqArgs(hp, { online: false }));
  assert.equal(off.pendingRecovery, undefined, '보내지 않았으면 복구할 것도 없다');
  const good = await requestHandoff(reqArgs(hp, { fetchImpl: async () => okIssue() }));
  assert.equal(good.mode, 'server');
});

test('철회 답 엄격 검증: ok · withdrawn이 모두 참일 때만 withdrawn, 200 HTML · withdrawn 빠짐은 failed', async () => {
  const args = { handoffCode: 'SYNK-ABCD-EF23', withdrawToken: TOKEN };
  const html = await withdrawHandoff({ ...args, fetchImpl: async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('<html>'); } }) });
  assert.equal(html.server, 'failed');
  const half = await withdrawHandoff({ ...args, fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ ok: true }) }) });
  assert.equal(half.server, 'failed');
  const lie = await withdrawHandoff({ ...args, fetchImpl: async () => ({ ok: false, status: 200, json: async () => ({ ok: true, withdrawn: true }) }) });
  assert.equal(lie.server, 'failed');
  const ok = await withdrawHandoff({ ...args, fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ ok: true, withdrawn: true }) }) });
  assert.equal(ok.server, 'withdrawn');
});

test('응답 유실 복구 철회: 같은 요청 번호로 다시 물어 코드 · 토큰을 되찾고 곧바로 /withdraw, 서버가 여전히 꺼져 있으면 failed', async () => {
  const hp = HP();
  const lost = await requestHandoff(reqArgs(hp, { fetchImpl: async () => { throw new TypeError('응답 유실'); } }));
  const calls = [];
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push([url, body]);
    if (url.endsWith('/withdraw')) return { ok: true, status: 200, json: async () => ({ ok: true, withdrawn: true }) };
    return okIssue({ duplicate: true });
  };
  const out = await withdrawHandoff({ endpoint: 'https://example.test/api/public/handoff', pendingRecovery: lost.pendingRecovery, fetchImpl, storage: memStorage() });
  assert.deepEqual(out, { localCleared: true, server: 'withdrawn', recovered: true, handoffCode: 'SYNK-ABCD-EF23' });
  assert.equal(calls[0][0], 'https://example.test/api/public/handoff');
  assert.equal(calls[0][1].idempotencyKey, lost.pendingRecovery.idempotencyKey, '같은 요청 번호로 멱등 재시도');
  assert.deepEqual(calls[1], ['https://example.test/api/public/handoff/withdraw', { handoffCode: 'SYNK-ABCD-EF23', withdrawToken: TOKEN }]);
  const still = await withdrawHandoff({ pendingRecovery: lost.pendingRecovery, fetchImpl: async () => { throw new TypeError('offline'); } });
  assert.equal(still.server, 'failed', '허위로 삭제 완료를 알리지 않는다');
  const limited = await withdrawHandoff({ pendingRecovery: lost.pendingRecovery, fetchImpl: async () => ({ ok: false, status: 429, json: async () => ({}) }) });
  assert.equal(limited.server, 'failed');
});

test('발급 중 멈춤: 바깥 신호(다시 고르기 · 동의 해제)로 멈추면 aborted + 복구 값, 화면에 쓸 결과를 돌려주지 않는다', async () => {
  const hp = HP();
  const ctrl = new AbortController();
  const storage = memStorage();
  const pending = requestHandoff(reqArgs(hp, {
    storage, signal: ctrl.signal,
    fetchImpl: (url, init) => new Promise((resolve, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted')))),
  }));
  ctrl.abort();
  const out = await pending;
  assert.equal(out.mode, 'aborted');
  assert.ok(out.pendingRecovery);
  assert.equal(storage.getItem(HANDOFF_SESSION_KEY), null, '멈춘 요청은 같은 탭 기록을 남기지 않는다');
  // 늦게 온 성공 답도 멈춘 뒤라면 버린다
  const ctrl2 = new AbortController();
  const late = requestHandoff(reqArgs(hp, { signal: ctrl2.signal, fetchImpl: async () => { ctrl2.abort(); return okIssue(); } }));
  assert.equal((await late).mode, 'aborted');
});

test('실제 서비스: 답을 잃은 발급도 복구 철회로 서버 기록이 지워지고, 철회한 코드는 /studio/fit/ redeem에서 410으로 거부된다', async (t) => {
  let Store; let createCustomerHandoffService;
  try {
    ({ Store } = await import(pathToFileURL(path.join(SERVER_DIR, 'store.mjs')).href));
    ({ createCustomerHandoffService } = await import(pathToFileURL(path.join(SERVER_DIR, 'customer-handoff.mjs')).href));
  } catch (e) { assert.fail(`서버 모듈을 읽지 못함: ${e.message}`); }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-boss-diagnosis-'));
  const store = new Store(dir);
  t.after(() => { store.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const service = createCustomerHandoffService({ store, clock: () => new Date().toISOString() });
  const ROUTES = { '': 'create', '/withdraw': 'withdraw', '/redeem': 'redeem', '/preview': 'preview' };
  const EP = 'https://workspace.synk.im/api/public/handoff';
  const serverFetch = (opts = {}) => async (url, init) => {
    const action = ROUTES[url.slice(EP.length)];
    try {
      const result = service[action](JSON.parse(init.body), { client: 'test' });
      if (opts.lose && action === 'create') throw Object.assign(new TypeError('응답 유실'), { lost: true });
      return { ok: true, status: action === 'create' && !result.duplicate ? 201 : 200, json: async () => result };
    } catch (e) {
      if (e.lost) throw e;
      return { ok: false, status: e.status || 500, json: async () => ({ ok: false, code: e.code }) };
    }
  };
  const H = await importStudio('handoff.mjs');
  const pick = { role: 'store', bottleneck: 'ad', mode: 'delegate', budget: 'mid' };
  const hp = buildHandoffPayload(pick);

  // 1) 서버는 만들었는데 답을 잃음 → 복구 철회
  const lost = await requestHandoff(reqArgs(hp, { fetchImpl: serverFetch({ lose: true }) }));
  assert.equal(lost.mode, 'local-fallback');
  const w = await withdrawHandoff({ pendingRecovery: lost.pendingRecovery, fetchImpl: serverFetch() });
  assert.equal(w.server, 'withdrawn');
  assert.equal(w.recovered, true);

  // 2) 정상 발급 → studio-fit이 1회 꺼냄 → 같은 코드 재사용은 409, 값은 채우지 않음
  const hp2 = buildHandoffPayload({ ...pick, budget: 'high' });
  const issued = await requestHandoff(reqArgs(hp2, { fetchImpl: serverFetch() }));
  assert.equal(issued.mode, 'server');
  const url = nextUrlOf(recommendLadder({ ...pick, budget: 'high' }), issued.handoffCode);
  const hash = new URL(url, 'https://synk.im').hash;
  const first = await H.redeemDiagnosisHandoff({ hash, fetchImpl: serverFetch() });
  assert.equal(first.status, 'redeemed');
  const { recommend } = await importStudio('core.mjs');
  assert.equal(recommend(first.pick).main.price, marketingPlan({ ...pick, budget: 'high' }).main.price, '넘어간 값으로 같은 1순위 정가');
  const again = await H.redeemDiagnosisHandoff({ hash, fetchImpl: serverFetch() });
  assert.equal(again.status, 'consumed');
  assert.deepEqual(again.pick, {});

  // 3) 발급 → 철회 → 그 링크를 열면 410, 같은 탭 기록이 있어도 채우지 않음
  const hp3 = buildHandoffPayload({ ...pick, role: 'brand' });
  const tab = memStorage();
  const issued3 = await requestHandoff(reqArgs(hp3, { fetchImpl: serverFetch(), storage: tab, extra: { fit: hp3.fitPick } }));
  const snapshot = tab.getItem(HANDOFF_SESSION_KEY);
  assert.equal((await withdrawHandoff({ handoffCode: issued3.handoffCode, withdrawToken: issued3.withdrawToken, fetchImpl: serverFetch(), storage: tab })).server, 'withdrawn');
  tab.setItem(HANDOFF_SESSION_KEY, snapshot); // 일부러 같은 탭 기록을 되살려도
  const revoked = await H.redeemDiagnosisHandoff({ hash: `#handoff=${issued3.handoffCode}`, fetchImpl: serverFetch(), storage: tab });
  assert.equal(revoked.status, 'gone');
  assert.deepEqual(revoked.pick, {});
  assert.equal(tab.getItem(HANDOFF_SESSION_KEY), null, '거부된 코드의 같은 탭 기록도 지운다');
  // 이미 철회된 코드를 다시 철회하면 서버가 already로 답해 withdrawn, 토큰이 틀리면(403) 서버 기록을 확인하지 못했으므로 failed
  assert.equal((await withdrawHandoff({ handoffCode: issued3.handoffCode, withdrawToken: issued3.withdrawToken, fetchImpl: serverFetch() })).server, 'withdrawn');
  assert.equal((await withdrawHandoff({ handoffCode: issued3.handoffCode, withdrawToken: 'c'.repeat(64), fetchImpl: serverFetch() })).server, 'failed');
});

test('복원: 기한이 지난 코드는 버리고, 동의 체크는 저장 · 복원하지 않으며, 깨진 step은 범위 안으로 맞춘다', () => {
  const pick = { role: 'store', bottleneck: 'ad', mode: 'delegate', budget: 'mid' };
  const hash = buildHandoffPayload(pick).snapshotHash;
  const now = Date.parse('2026-12-10T00:00:00.000Z');
  const server = { mode: 'server', handoffCode: 'SYNK-ABCD-EF23', withdrawToken: TOKEN, snapshotHash: hash };
  assert.equal(restoreState({ pick, screen: 'result', handoff: { ...server, expiresAt: '2026-12-09T23:59:59.000Z' } }, () => now).handoff, null, '만료');
  assert.equal(restoreState({ pick, screen: 'result', handoff: { ...server, expiresAt: '2026-12-10T00:00:00.000Z' } }, () => now).handoff, null, '경계(같은 시각)도 만료');
  assert.equal(restoreState({ pick, screen: 'result', handoff: { ...server, expiresAt: '2026-12-14T00:00:00.000Z' } }, () => now).handoff.handoffCode, 'SYNK-ABCD-EF23');
  const local = { mode: 'local-fallback', localToken: 'LOCAL-0A1B', snapshotHash: hash, savedAt: '2026-12-01T00:00:00.000Z' };
  assert.equal(restoreState({ pick, handoff: local }, () => now).handoff, null, '임시 기록도 7일이 지나면 버린다');
  assert.equal(restoreState({ pick, handoff: { ...local, savedAt: '2026-12-09T00:00:00.000Z' } }, () => now).handoff.expiresAt, '2026-12-16T00:00:00.000Z');
  // 동의는 늘 꺼진 채
  assert.equal(restoreState({ pick, screen: 'result', consent: true, consentAccepted: true }).consent, false);
  const mem = memStorage();
  const st = makeStore(() => mem, STORE_KEY);
  st.save({ ...freshState(), pick, screen: 'result', consent: true });
  assert.equal(JSON.parse(mem.getItem(STORE_KEY)).consent, false, '저장할 때도 빼고 쓴다');
  assert.equal(st.load().consent, false);
  // 깨진 step: 다 고른 pick 화면인데 step이 없거나 범위 밖
  for (const step of [undefined, null, 'x', 4, 99, -3, 1.5]) {
    const s = restoreState({ pick, screen: 'pick', step });
    assert.ok(Number.isInteger(s.step) && s.step >= 0 && s.step <= QUESTIONS.length - 1, String(step));
    assert.ok(QUESTIONS[s.step], `QUESTIONS[${s.step}]가 있어야 한다`);
  }
  assert.equal(restoreState({ pick, screen: 'pick' }).step, QUESTIONS.length - 1);
  // 철회하지 못한 이전 코드 목록은 토큰 모양 · 기한을 거른다
  const orphans = restoreState({ orphans: [{ handoffCode: 'SYNK-ABCD-EF23', withdrawToken: TOKEN, expiresAt: '2026-12-14T00:00:00.000Z' }, { handoffCode: 'nope' }, { handoffCode: 'SYNK-ABCD-EF24', withdrawToken: TOKEN, expiresAt: '2026-12-01T00:00:00.000Z' }] }, () => now).orphans;
  assert.deepEqual(orphans.map((o) => o.handoffCode), ['SYNK-ABCD-EF23']);
});

test('저장 정직성: makeStore는 local · session · memory와 persistent를 알려 주고, 메모리뿐이면 정직한 안내 문구를 쓴다', () => {
  const pick = { role: 'store', bottleneck: 'ad', mode: 'delegate', budget: 'mid' };
  const a = makeStore(() => memStorage(), STORE_KEY);
  assert.equal(a.kind, 'local'); assert.equal(a.persistent, true);
  const b = makeStore(() => null, STORE_KEY, () => memStorage());
  assert.equal(b.kind, 'session'); assert.equal(b.persistent, true);
  const blocked = { getItem: () => null, setItem: () => { throw new Error('x'); }, removeItem: () => {} };
  const c = makeStore(() => blocked, STORE_KEY, () => blocked);
  assert.equal(c.kind, 'memory'); assert.equal(c.persistent, false);
  c.save({ ...freshState(), pick });
  assert.deepEqual(c.load().pick, pick);
  // 쓰다가 막히면 memory로 바뀐다
  let fail = false;
  const flaky = { m: new Map(), getItem(k) { return this.m.get(k) ?? null; }, setItem(k, v) { if (fail) throw new Error('x'); this.m.set(k, v); }, removeItem(k) { this.m.delete(k); } };
  const d = makeStore(() => flaky, STORE_KEY);
  fail = true; d.save(freshState());
  assert.equal(d.persistent, false); assert.equal(d.kind, 'memory');
  assert.equal(COPY.memoryOnly, '브라우저 저장이 제한되어 이 화면을 닫으면 내용이 사라집니다. 준비서를 복사해 두시기 바랍니다.');
  const app = fs.readFileSync(path.join(HERE, 'app.js'), 'utf8');
  assert.match(app, /store\.persistent \? COPY\.localSaved : COPY\.memoryOnly/);
});

/** app.js에서 함수 하나의 본문만 잘라 본다 */
function fnBody(src, name) {
  const at = src.search(new RegExp(`(async )?function ${name}\\(`));
  assert.ok(at >= 0, name);
  let i = src.indexOf('{', at); let depth = 0;
  for (let j = i; j < src.length; j += 1) {
    if (src[j] === '{') depth += 1;
    else if (src[j] === '}') { depth -= 1; if (depth === 0) return src.slice(at, j + 1); }
  }
  return src.slice(at);
}

test('화면 흐름(app.js): 대표 버튼 승계 · 발급 레이스 차단 · 다시 고르기 철회 · 즉시 삭제 완전 초기화 · 화살표 선택', () => {
  const app = fs.readFileSync(path.join(HERE, 'app.js'), 'utf8');
  // 대표 버튼: 코드가 있으면 nextUrlOf(r, code), 없으면 동의 칸으로 스크롤 + 초점
  const hero = fnBody(app, 'heroCta');
  assert.match(hero, /nextUrlOf\(r, code\)/);
  assert.match(hero, /href: '#handoff-title'/);
  assert.match(hero, /e\.preventDefault\(\)/);
  assert.match(hero, /scrollIntoView\(/);
  assert.match(hero, /getElementById\(pending \? 'withdraw-retry' : 'consent'\)/);
  assert.match(fnBody(app, 'renderResult'), /heroCta\(r, p, localReady\)/);
  assert.ok(!/h\('a', \{ class: 'primary', href: p\.cta\.href \}, p\.cta\.label\),\n\s*r\.sub/.test(app), '마케팅도 고정 주소 버튼을 쓰지 않는다');
  // 발급: AbortController + 시퀀스 비교 + 늦은 답 철회, 철회 안내 줄 비우기
  const issue = fnBody(app, 'issue');
  assert.match(issue, /new AbortController\(\)/);
  assert.match(issue, /signal: ctrl\?\.signal/);
  assert.match(issue, /withdrawMsg = '';/);
  assert.match(issue, /if \(my !== seq \|\| out\.mode === 'aborted' \|\| ctrl\?\.signal\.aborted\) \{ discardLate\(out\); return; \}/);
  assert.match(fnBody(app, 'discardLate'), /out\?\.mode === 'server'[\s\S]*withdrawToken[\s\S]*pendingRecovery/);
  // 다시 고르기 · 다른 값 고르기: 요청 멈춤 + 활성 코드 철회(토큰을 버리지 않고 목록에 남김)
  for (const name of ['restart', 'choose']) {
    const body = fnBody(app, name);
    assert.match(body, /stopInflight\(\);/, name);
    assert.match(body, /retireHandoff\(/, name);
  }
  assert.match(fnBody(app, 'stopInflight'), /inflight\.abort\(\)/);
  assert.match(fnBody(app, 'retireHandoff'), /keepOrphan\(orphanOf\(hnd, pick\)\);/);
  assert.match(fnBody(app, 'orphanOf'), /\{ handoffCode: hnd\.handoffCode, withdrawToken: hnd\.withdrawToken, expiresAt: hnd\.expiresAt \}/);
  assert.match(fnBody(app, 'start'), /flushOrphans\(\);/);
  // 동의 해제 · 발급 중 잠금
  const section = fnBody(app, 'handoffSection');
  const consentRow = fnBody(app, 'consentRow');
  assert.match(consentRow, /if \(!box\.checked && busy\) \{[\s\S]*stopInflight\(\);/);
  assert.match(consentRow, /btn\.setAttribute\('aria-disabled', box\.checked && !busy \? 'false' : 'true'\)/);
  // 철회: 성공이면 세 저장값을 모두 지우고, 실패면 기록을 되살리지 않는다
  const wipe = fnBody(app, 'wipeBrowserRecords');
  for (const k of ['HANDOFF_SESSION_KEY', 'AI_HANDOFF_STORE_KEY', 'SOLIO_HANDOFF_STORE_KEY', 'STORE_KEY']) assert.match(wipe, new RegExp(`removeKey\\(tab, ${k}\\)`), k);
  assert.match(wipe, /for \(const key of FLOW\.fitStoreKeys\) \{\s*if \(FLOW\.keepOwnFit\) removeFitStoreIfMatched\(tab, key, codes\);\s*else removeKey\(tab, key\);/);
  assert.deepEqual(DATA.FLOW.fitStoreKeys, [DATA.STUDIO_FIT_STORE_KEY]);
  assert.equal(DATA.FLOW.keepOwnFit, false, '한국어 화면은 견적 화면 값을 늘 함께 지운다');
  assert.match(wipe, /store\.clear\(\);/);
  const withdraw = fnBody(app, 'withdraw');
  assert.match(withdraw, /handoff: \{ \.\.\.hnd, cleared: true \}/);
  assert.match(withdraw, /const pendingRecovery = recoveryOf\(hnd, state\.pick\);/);
  assert.match(withdraw, /if \(out\.server === 'failed'\) \{[\s\S]*?return;\s*\}/);
  assert.ok(withdraw.indexOf('wipeBrowserRecords(codes)') > withdraw.indexOf("out.server === 'failed'"), '실패 분기 뒤에서만 지운다');
  assert.match(withdraw, /COPY\.alreadyGone : out\.server === 'skipped' \? COPY\.withdrawnPick : COPY\.withdrawn/);
  // 같은 탭 기록: 발급 때 시각을 그대로 쓰고, 이미 있거나 철회를 시도했거나 넘긴 코드면 다시 쓰지 않는다
  const client = fs.readFileSync(path.join(HERE, 'handoff-client.mjs'), 'utf8');
  const rec = fnBody(client, 'writeSessionRecord');
  assert.match(rec, /if \(!hnd \|\| hnd\.cleared \|\| hnd\.used \|\| !hp\) return \{ sessionSaved: false \};/);
  assert.match(rec, /savedAt: hnd\.savedAt, expiresAt: hnd\.expiresAt/);
  assert.ok(!/new Date\(\)/.test(rec), '다시 그릴 때마다 시각을 덮지 않는다');
  // 라디오 화살표: 옮기면 그 칸을 바로 고른다
  const key = fnBody(app, 'gridKey');
  assert.match(key, /if \(key && id\) choose\(key, id\);/);
  assert.match(app, /const MOVE = \{ ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 \};/);
  // 1화면은 step이 깨져도 물음을 찾는다
  assert.match(fnBody(app, 'renderPick'), /QUESTIONS\[Math\.min\(Math\.max\(state\.step, 0\), QUESTIONS\.length - 1\)\]/);
  // 코드 상자에는 세 경로 모두 자동 전달 안내
  assert.match(section, /h\('p', \{ class: 'code-hint' \}, COPY\.codeHint\)/);
  assert.ok(!/marketing \? null/.test(section));
});

// ── Wave 3B 2차 교차 검수(아스트라 P1 15 · P2 3 + 페이블 P1 3 · P2 2) 최종 마감 ──

const W_PICK = { role: 'store', bottleneck: 'ad', mode: 'delegate', budget: 'mid' };
const W_NOW = Date.parse('2026-12-07T00:00:00.000Z');
const blockedStorage = () => ({ getItem: () => null, setItem: () => { throw new Error('막힘'); }, removeItem: () => { throw new Error('막힘'); } });

test('1. 철회 403은 already_gone이 아니라 failed, 404 · 410만 already_gone, 서버 코드인데 토큰이 없거나 틀린 모양이면 요청 없이 failed', async () => {
  const calls = [];
  const answer = (status) => async (url) => { calls.push(url); return { ok: false, status, json: async () => ({ ok: false }) }; };
  assert.equal((await withdrawHandoff({ handoffCode: 'SYNK-ABCD-EF23', withdrawToken: TOKEN, fetchImpl: answer(403) })).server, 'failed');
  assert.equal((await withdrawHandoff({ handoffCode: 'SYNK-ABCD-EF23', withdrawToken: TOKEN, fetchImpl: answer(404) })).server, 'already_gone');
  assert.equal((await withdrawHandoff({ handoffCode: 'SYNK-ABCD-EF23', withdrawToken: TOKEN, fetchImpl: answer(410) })).server, 'already_gone');
  calls.length = 0;
  for (const withdrawToken of ['', undefined, 'xyz', 'g'.repeat(64), 'a'.repeat(63)]) {
    const out = await withdrawHandoff({ handoffCode: 'SYNK-ABCD-EF23', withdrawToken, fetchImpl: answer(200) });
    assert.equal(out.server, 'failed', String(withdrawToken));
    assert.equal(out.reason, 'missing-token');
  }
  assert.equal(calls.length, 0, '토큰 없는 서버 코드는 성공으로 꾸미지도, 요청을 보내지도 않는다');
  // 복원 기록에서 토큰이 빠진 서버 코드
  const pick = W_PICK;
  const hash = buildHandoffPayload(pick).snapshotHash;
  const back = restoreState({ pick, screen: 'result', handoff: { mode: 'server', handoffCode: 'SYNK-ABCD-EF23', withdrawToken: '', expiresAt: FUTURE, snapshotHash: hash } });
  assert.equal(back.handoff.withdrawToken, '');
  assert.equal((await withdrawHandoff({ handoffCode: back.handoff.handoffCode, withdrawToken: back.handoff.withdrawToken, fetchImpl: answer(200) })).server, 'failed');
  // 화면: 403 · 토큰 없음 모두 실패 분기(이동 막힘 + 다시 시도)
  const app = fs.readFileSync(path.join(HERE, 'app.js'), 'utf8');
  assert.match(fnBody(app, 'withdraw'), /if \(out\.server === 'failed'\) \{[\s\S]*?renderResult\(false, 'withdraw-retry'\);\s*return;\s*\}/);
});

test('2. 철회 성공: 메모리 상태 완전 초기화(pick · handoff · 동의 · 화면 · step) + 새 시도 번호, 늦은 save()가 이전 답변을 되살리지 않는다', () => {
  const orphans = [{ handoffCode: 'SYNK-ABCD-EF24', withdrawToken: TOKEN, expiresAt: FUTURE }];
  const before = { ...freshState(), pick: W_PICK, step: 3, screen: 'result', consent: true, nonce: 'abc', handoff: { mode: 'server', handoffCode: 'SYNK-ABCD-EF23' }, orphans };
  const after = withdrawnState(before);
  assert.deepEqual(after.pick, cleanPick(null));
  assert.equal(after.handoff, null);
  assert.equal(after.consent, false);
  assert.equal(after.screen, 'pick');
  assert.equal(after.step, 0);
  assert.ok(after.nonce && after.nonce !== 'abc', '철회한 코드의 요청 번호를 다시 쓰지 않는다');
  assert.deepEqual(after.orphans, orphans, '아직 거두지 못한 대기 목록만 남긴다');
  // 늦게 끝난 대기 목록 정리가 지금 상태로 save()해도 이전 네 답변은 저장되지 않는다
  const mem = memStorage();
  const st = makeStore(() => mem, STORE_KEY);
  st.save({ ...after, orphans: dropOrphan(after.orphans, orphans[0]) });
  const saved = JSON.parse(mem.getItem(STORE_KEY));
  assert.deepEqual(saved.pick, cleanPick(null));
  assert.equal(saved.handoff, null);
  assert.ok(!JSON.stringify(saved).includes('"store"'), '이전 답변 글자가 남지 않는다');
  const app = fs.readFileSync(path.join(HERE, 'app.js'), 'utf8');
  const withdraw = fnBody(app, 'withdraw');
  assert.match(withdraw, /state = withdrawnState\(\{ orphans \}\);\s*wipeBrowserRecords\(codes\);\s*renderPick\(/);
  // flushOrphans는 지금 상태에서 대기 목록만 빼고 고른 값은 건드리지 않는다
  assert.match(fnBody(app, 'flushOrphans'), /state = \{ \.\.\.state, orphans: dropOrphan\(state\.orphans, o\) \};/);
  assert.ok(!/pick/.test(fnBody(app, 'flushOrphans').replace(/고른 값/g, '')), 'flushOrphans는 pick을 다루지 않는다');
});

test('2. 다른 탭 견적 동기화: 철회한 코드를 공용 기록(synk.handoff.revoked.v1)에 남기고 /studio/fit/이 그 코드로 채운 값을 지운다', async () => {
  assert.equal(HANDOFF_REVOKED_KEY, 'synk.handoff.revoked.v1');
  const H = await importStudio('handoff.mjs');
  assert.equal(H.HANDOFF_REVOKED_KEY, HANDOFF_REVOKED_KEY, '두 화면이 같은 열쇠');
  const shared = memStorage();
  assert.equal(markRevoked(shared, ['SYNK-ABCD-EF23', 'LOCAL-0A1B'], () => W_NOW), true);
  assert.deepEqual(readRevoked(shared, W_NOW).map((x) => x.code), ['SYNK-ABCD-EF23', 'LOCAL-0A1B']);
  assert.ok(!shared.getItem(HANDOFF_REVOKED_KEY).includes('role'), '코드만 담고 답변은 담지 않는다');
  assert.equal(H.isRevokedCode(shared, 'SYNK-ABCD-EF23'), true);
  assert.equal(H.isRevokedCode(shared, 'SYNK-ZZZZ-ZZZZ'), false);
  assert.equal(H.handoffRevoked({ pick: {}, sourceHandoffCode: 'SYNK-ABCD-EF23' }, shared), true);
  assert.equal(H.handoffRevoked({ pick: {}, sourceHandoffCode: 'SYNK-ZZZZ-ZZZZ' }, shared), false);
  assert.equal(H.handoffRevoked({ pick: {} }, shared), false, '직접 고른 값은 지우지 않는다');
  // 상한 50건 · 같은 코드는 한 번만
  for (let i = 0; i < 60; i += 1) markRevoked(shared, `SYNK-ABCD-${String(i).padStart(4, '2').replace(/[01]/g, 'A')}`, () => W_NOW);
  assert.ok(readRevoked(shared, W_NOW).length <= 50);
  // 진단 화면: 철회 성공 때 공용 기록을 남긴다
  const app = fs.readFileSync(path.join(HERE, 'app.js'), 'utf8');
  assert.match(fnBody(app, 'wipeBrowserRecords'), /markRevoked\(localStore\(\), codes\);/);
  assert.match(fnBody(app, 'withdraw'), /const codes = \[hnd\.handoffCode, hnd\.localToken, out\.handoffCode\]\.filter\(Boolean\);/);
  // /studio/fit/: 인계로 채운 값에 sourceHandoffCode를 남기고, 로드 · storage 이벤트 때 철회 목록을 본다
  const fit = fs.readFileSync(path.join(STUDIO_DIR, 'app.js'), 'utf8');
  assert.match(fit, /state = \{ \.\.\.state, sourceHandoffCode: handoff\.code \};/);
  assert.match(fit, /window\.addEventListener\('storage', \(e\) => \{[\s\S]*HANDOFF_REVOKED_KEY[\s\S]*dropRevokedHandoff\(\)/);
  assert.match(fit, /state = store\.load\(\);\s*dropRevokedHandoff\(\);/);
  const { makeStore: fitStore } = await importStudio('core.mjs');
  const tab = memStorage();
  const fs1 = fitStore(() => tab, 'synk.studioFit.v1');
  fs1.save({ pick: { cat: 'space', place: 'short', budget: 'b29', feel: 'calm' }, screen: 'pick', sourceHandoffCode: 'SYNK-ABCD-EF23' });
  assert.equal(fs1.load().sourceHandoffCode, 'SYNK-ABCD-EF23', '다시 열어도 어느 코드에서 온 값인지 남는다');
  fs1.save({ pick: {}, screen: 'pick', sourceHandoffCode: '<x>' });
  assert.equal(fs1.load().sourceHandoffCode, undefined);
  // 철회된 코드로 다시 열면 서버에 묻지 않고 gone
  let hit = false;
  const gone = await H.redeemDiagnosisHandoff({ hash: '#handoff=SYNK-ABCD-EF23', revokedStorage: shared, fetchImpl: async () => { hit = true; } });
  assert.equal(gone.status, 'gone');
  assert.equal(hit, false);
});

test('3. 철회 대기 목록: 코드 + 토큰과 응답 유실 복구 값(pendingRecovery)을 함께 영구 저장, 만료만 정리하고 최대 50건', () => {
  const hp = HP();
  const key = idempotencyKeyOf(hp.snapshotHash, 'lost1');
  const pendingRecovery = { idempotencyKey: key, requestBody: handoffRequestBody({ ...hp, idempotencyKey: key }) };
  const list = [
    { handoffCode: 'SYNK-ABCD-EF23', withdrawToken: TOKEN, expiresAt: FUTURE },
    { pendingRecovery, expiresAt: FUTURE },
    { pendingRecovery: { idempotencyKey: 'x', requestBody: {} }, expiresAt: FUTURE },
    { pendingRecovery, expiresAt: '2026-12-01T00:00:00.000Z' },
    { handoffCode: 'nope', withdrawToken: TOKEN, expiresAt: FUTURE },
  ];
  const clean = cleanOrphans(list, W_NOW);
  assert.equal(clean.length, 2);
  assert.deepEqual(clean[1].pendingRecovery.idempotencyKey, key);
  assert.equal(clean[1].pendingRecovery.requestBody.idempotencyKey, key);
  // 다시 열어도(저장 → 복원) 복구 값이 남는다
  const mem = memStorage();
  const st = makeStore(() => mem, STORE_KEY, null, () => W_NOW);
  st.save({ ...freshState(), orphans: clean });
  const back = makeStore(() => mem, STORE_KEY, null, () => W_NOW).load();
  assert.deepEqual(back.orphans, clean);
  // 유효한 대기 기록은 5개로 자르지 않는다(최대 50, 넘치면 오래된 것부터)
  assert.equal(ORPHAN_LIMIT, 50);
  const many = Array.from({ length: 60 }, (_, i) => ({ pendingRecovery: { idempotencyKey: `bd_${'a'.repeat(32)}_${i}`, requestBody: { a: 1 } }, expiresAt: FUTURE }));
  const kept = cleanOrphans(many, W_NOW);
  assert.equal(kept.length, 50);
  assert.equal(kept[49].pendingRecovery.idempotencyKey, `bd_${'a'.repeat(32)}_59`);
  assert.equal(cleanOrphans(many.slice(0, 12), W_NOW).length, 12, '예전 상한 5건에 걸려 버리지 않는다');
  assert.equal(addOrphan(clean, clean[0], W_NOW).length, 2, '같은 코드는 하나로');
  assert.equal(dropOrphan(clean, { pendingRecovery: { idempotencyKey: key } }).length, 1);
});

test('3. 재시작 후 재접속: 저장된 pendingRecovery 대기 항목만으로 멱등 재조회 → 즉시 /withdraw까지 끝난다', async () => {
  const hp = HP();
  const lost = await requestHandoff(reqArgs(hp, { fetchImpl: async () => { throw new TypeError('응답 유실'); } }));
  const mem = memStorage();
  makeStore(() => mem, STORE_KEY).save({ ...freshState(), orphans: addOrphan([], { pendingRecovery: lost.pendingRecovery, expiresAt: lost.expiresAt }) });
  const restored = makeStore(() => mem, STORE_KEY).load();
  assert.equal(restored.orphans.length, 1);
  const calls = [];
  const out = await withdrawHandoff({
    pendingRecovery: restored.orphans[0].pendingRecovery,
    fetchImpl: async (url, init) => { calls.push([url, JSON.parse(init.body)]); return url.endsWith('/withdraw') ? { ok: true, status: 200, json: async () => ({ ok: true, withdrawn: true }) } : okIssue({ duplicate: true }); },
  });
  assert.equal(out.server, 'withdrawn');
  assert.equal(calls[0][1].idempotencyKey, lost.pendingRecovery.idempotencyKey);
  assert.ok(calls[1][0].endsWith('/withdraw'));
  const app = fs.readFileSync(path.join(HERE, 'app.js'), 'utf8');
  assert.match(fnBody(app, 'flushOrphans'), /quietWithdraw\(\{ pendingRecovery: o\.pendingRecovery \}\)/);
  assert.match(fnBody(app, 'issue'), /if \(pendingRecovery\) state = \{ \.\.\.state, orphans: addOrphan\(state\.orphans, \{ pendingRecovery, expiresAt: out\.expiresAt \}\) \};/);
  assert.match(fnBody(app, 'start'), /window\.addEventListener\('online', \(\) => \{ flushOrphans\(\); \}\);/);
});

test('3. 공용 같은 탭 기록 보호: 이전 코드를 백그라운드로 철회할 때 지금 기록(LOCAL · 새 코드)은 지우지 않는다', async () => {
  const tab = memStorage();
  tab.setItem(HANDOFF_SESSION_KEY, JSON.stringify({ code: 'LOCAL-0A1B' }));
  const ok = async () => ({ ok: true, status: 200, json: async () => ({ ok: true, withdrawn: true }) });
  await withdrawHandoff({ handoffCode: 'SYNK-ABCD-EF23', withdrawToken: TOKEN, storage: tab, fetchImpl: ok });
  assert.equal(JSON.parse(tab.getItem(HANDOFF_SESSION_KEY)).code, 'LOCAL-0A1B', '다른 코드의 기록은 그대로');
  tab.setItem(HANDOFF_SESSION_KEY, JSON.stringify({ code: 'SYNK-ZZZZ-ZZZZ' }));
  await withdrawHandoff({ handoffCode: 'SYNK-ABCD-EF23', withdrawToken: TOKEN, storage: tab, fetchImpl: ok });
  assert.equal(JSON.parse(tab.getItem(HANDOFF_SESSION_KEY)).code, 'SYNK-ZZZZ-ZZZZ', '새 코드 기록은 그대로');
  await withdrawHandoff({ handoffCode: 'SYNK-ZZZZ-ZZZZ', withdrawToken: TOKEN, storage: tab, fetchImpl: ok });
  assert.equal(tab.getItem(HANDOFF_SESSION_KEY), null, '정확히 같은 코드일 때만 지운다');
  tab.setItem(HANDOFF_SESSION_KEY, JSON.stringify({ code: 'LOCAL-0A1B' }));
  assert.equal(clearSessionIfMatchCode(tab, ['SYNK-ABCD-EF23', '']), true);
  assert.ok(tab.getItem(HANDOFF_SESSION_KEY));
  assert.equal(clearSessionIfMatchCode(tab, 'LOCAL-0A1B'), true);
  assert.equal(tab.getItem(HANDOFF_SESSION_KEY), null);
  // 복구 철회로 되찾은 코드의 기록도 그 코드일 때만 지운다
  tab.setItem(HANDOFF_SESSION_KEY, JSON.stringify({ code: 'LOCAL-0A1B' }));
  const hp = HP();
  const key = idempotencyKeyOf(hp.snapshotHash, 'r1');
  await withdrawHandoff({
    pendingRecovery: { idempotencyKey: key, requestBody: handoffRequestBody({ ...hp, idempotencyKey: key }) }, storage: tab,
    fetchImpl: async (url) => (url.endsWith('/withdraw') ? ok() : okIssue()),
  });
  assert.equal(JSON.parse(tab.getItem(HANDOFF_SESSION_KEY)).code, 'LOCAL-0A1B');
  const app = fs.readFileSync(path.join(HERE, 'app.js'), 'utf8');
  assert.match(fnBody(app, 'retireHandoff'), /if \(cur && cur\.code === code\) removeKey\(tab, HANDOFF_SESSION_KEY\);/);
});

test('4. 철회 실패(cleared) 뒤에는 대표 버튼 · 「이 코드로 바로 이동」을 그리지 않고 「동의 철회 다시 시도」와 정직한 안내만 둔다', () => {
  assert.equal(COPY.withdrawRetry, '동의 철회 다시 시도');
  const app = fs.readFileSync(path.join(HERE, 'app.js'), 'utf8');
  const section = fnBody(app, 'handoffSection');
  const failedBranch = section.slice(section.indexOf('if (withdrawFailed) {'), section.indexOf('} else if (hnd?.used) {'));
  assert.match(section, /const withdrawFailed = hnd\?\.cleared === true;/);
  assert.ok(section.indexOf('if (withdrawFailed) {') < section.indexOf("} else if (hnd?.mode === 'server') {"), '실패 분기를 가장 먼저 본다');
  assert.match(failedBranch, /COPY\.withdrawRetry/);
  assert.match(failedBranch, /onclick: \(\) => withdraw\(r, hp\)/);
  for (const banned of ['nextUrlOf', 'goWithCode', 'localOpen', "h('a'", 'copyCode']) assert.ok(!failedBranch.includes(banned), banned);
  const hero = fnBody(app, 'heroCta');
  assert.match(hero, /if \(code && !hnd\.cleared && !hnd\.used\) \{/);
  assert.match(hero, /'data-cta': pending \? 'withdraw-pending' : 'consent'/);
  assert.match(fnBody(app, 'issue'), /if \(state\.handoff\?\.cleared\) return;/);
  // 실패하면 서버 기록이 살아 있을 수 있으므로 대기 목록에도 남긴다
  assert.match(fnBody(app, 'withdraw'), /if \(entry\) state = \{ \.\.\.state, orphans: addOrphan\(state\.orphans, entry\) \};/);
});

test('5. 죽은 요청 번호 재사용 차단: status가 있으면 active이고 기한 안일 때만 새 코드, withdrawn · expired · consumed는 stale', async () => {
  const res = (json) => ({ ok: true, status: 200, json: { ok: true, handoffCode: 'SYNK-ABCD-EF23', withdrawToken: TOKEN, ...json } });
  assert.equal(validIssue(res({ status: 'active', expiresAt: FUTURE }), W_NOW), true);
  for (const status of ['withdrawn', 'expired', 'consumed', 'ACTIVE', '']) assert.equal(validIssue(res({ status, expiresAt: FUTURE }), W_NOW), false, status);
  assert.equal(validIssue(res({ status: 'active', expiresAt: '2026-12-06T00:00:00.000Z' }), W_NOW), false, '기한 지남');
  assert.equal(validIssue(res({ status: 'active' }), W_NOW), false, 'status가 있으면 기한도 있어야 한다');
  assert.equal(validIssue(res({ expiresAt: '2026-12-06T00:00:00.000Z' }), W_NOW), false);
  assert.equal(validIssue(res({}), W_NOW), true, '예전 서버 답(상태 · 기한 없음)');
  const hp = HP();
  for (const status of ['withdrawn', 'expired', 'consumed']) {
    const out = await requestHandoff(reqArgs(hp, { clock: () => W_NOW, fetchImpl: async () => okIssue({ duplicate: true, status }) }));
    assert.equal(out.mode, 'local-fallback', status);
    assert.equal(out.reason, 'stale', status);
    assert.equal(out.pendingRecovery, undefined, `${status}: 살아 있는 기록이 아니므로 복구 값도 없다`);
  }
  assert.equal((await requestHandoff(reqArgs(hp, { clock: () => W_NOW, fetchImpl: async () => okIssue({ status: 'active' }) }))).mode, 'server');
  // 화면: stale이면 새 요청 번호로 한 번만 다시 받는다
  const app = fs.readFileSync(path.join(HERE, 'app.js'), 'utf8');
  const issue = fnBody(app, 'issue');
  assert.match(issue, /out\.reason === 'stale'[\s\S]*nonce = newNonce\(\);[\s\S]*idempotencyKey = idempotencyKeyOf\(hp\.snapshotHash, nonce\);\s*out = await ask\(idempotencyKey\);/);
});

test('5. 시도 번호 교체: 동의 해제 · 다시 고르기 · 만료 코드 폐기 · 철회 완료 · 코드 사용 때 nonce를 새 값으로', () => {
  const a = newNonce(); const b = newNonce();
  assert.match(a, /^[a-zA-Z0-9]{8,16}$/);
  assert.notEqual(a, b);
  const pick = W_PICK;
  const hash = buildHandoffPayload(pick).snapshotHash;
  const now = Date.parse('2026-12-10T00:00:00.000Z');
  const server = { mode: 'server', handoffCode: 'SYNK-ABCD-EF23', withdrawToken: TOKEN, snapshotHash: hash };
  const expiredBack = restoreState({ pick, screen: 'result', nonce: 'old1', handoff: { ...server, expiresAt: '2026-12-09T00:00:00.000Z' } }, () => now);
  assert.equal(expiredBack.handoff, null);
  assert.ok(expiredBack.nonce && expiredBack.nonce !== 'old1', '만료 코드를 버리면 그 요청 번호도 버린다');
  const liveBack = restoreState({ pick, screen: 'result', nonce: 'old1', handoff: { ...server, expiresAt: '2026-12-14T00:00:00.000Z' } }, () => now);
  assert.equal(liveBack.nonce, 'old1', '살아 있는 코드면 그대로');
  const app = fs.readFileSync(path.join(HERE, 'app.js'), 'utf8');
  assert.match(fnBody(app, 'stopInflight'), /state = \{ \.\.\.state, nonce: newNonce\(\) \};/);
  assert.match(fnBody(app, 'choose'), /nonce: newNonce\(\)/);
  assert.match(fnBody(app, 'restart'), /nonce: newNonce\(\)/);
  assert.match(fnBody(app, 'markUsed'), /handoff: \{ \.\.\.hnd, used: true \}, consent: false, nonce: newNonce\(\)/);
  assert.ok(!/nonce: ''/.test(app), '빈 시도 번호로 되돌리지 않는다');
});

test('5. 코드 사용 표시(used): 이동 링크를 누르면 used, 돌아와도 같은 탭 기록을 다시 쓰지 않고 「새 이어받기 코드 발급하기」를 연다', () => {
  assert.equal(COPY.issueAgain, '새 이어받기 코드 발급하기');
  const pick = W_PICK;
  const hp = buildHandoffPayload(pick);
  const back = restoreState({ pick, screen: 'result', handoff: { mode: 'server', handoffCode: 'SYNK-ABCD-EF23', withdrawToken: TOKEN, expiresAt: FUTURE, snapshotHash: hp.snapshotHash, used: true } });
  assert.equal(back.handoff.used, true, 'used는 저장 · 복원된다');
  const tab = memStorage();
  assert.deepEqual(writeSessionRecord(tab, back.handoff, hp), { sessionSaved: false });
  assert.equal(tab.getItem(HANDOFF_SESSION_KEY), null, '넘긴 코드의 같은 탭 기록을 되살리지 않는다');
  assert.deepEqual(writeSessionRecord(tab, { ...back.handoff, used: false }, hp), { sessionSaved: true });
  const app = fs.readFileSync(path.join(HERE, 'app.js'), 'utf8');
  const hero = fnBody(app, 'heroCta');
  assert.match(hero, /'data-cta': 'handoff', onclick: markUsed/);
  const section = fnBody(app, 'handoffSection');
  assert.match(section, /h\('a', \{ class: 'primary', href: nextUrlOf\(r, hnd\.handoffCode\), onclick: markUsed \}, COPY\.goWithCode\)/);
  const usedBranch = section.slice(section.indexOf('} else if (hnd?.used) {'), section.indexOf("} else if (hnd?.mode === 'server') {"));
  assert.match(usedBranch, /consentRow\(r, hp, statusLine, COPY\.issueAgain\)/);
  assert.ok(!/sessionRecord\(/.test(usedBranch));
  // 새로 받을 때 이전 코드는 대기 목록으로 거두고 공용 철회 기록은 남기지 않는다(다른 탭 견적 값을 지우지 않게)
  const issue = fnBody(app, 'issue');
  assert.match(issue, /if \(state\.handoff\?\.used\) \{[\s\S]*keepOrphan\(orphanOf\(old, state\.pick\)\);/);
  assert.ok(!/markRevoked/.test(issue));
  assert.match(fnBody(app, 'start'), /window\.addEventListener\('pageshow', \(e\) => \{[\s\S]*state = store\.load\(\);/);
});

test('5. 실제 서비스: 철회한 코드의 요청 번호로 다시 받으면 서버가 withdrawn 기록을 돌려주고, 새 코드로 오인하지 않는다(stale)', async (t) => {
  const { Store } = await import(pathToFileURL(path.join(SERVER_DIR, 'store.mjs')).href);
  const { createCustomerHandoffService } = await import(pathToFileURL(path.join(SERVER_DIR, 'customer-handoff.mjs')).href);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-boss-stale-'));
  const store = new Store(dir);
  t.after(() => { store.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const service = createCustomerHandoffService({ store, clock: () => new Date().toISOString() });
  const EP = 'https://workspace.synk.im/api/public/handoff';
  const ROUTES = { '': 'create', '/withdraw': 'withdraw', '/redeem': 'redeem' };
  const serverFetch = async (url, init) => {
    try {
      const result = service[ROUTES[url.slice(EP.length)]](JSON.parse(init.body), { client: 'test' });
      return { ok: true, status: 200, json: async () => result };
    } catch (e) { return { ok: false, status: e.status || 500, json: async () => ({ ok: false }) }; }
  };
  const hp = buildHandoffPayload({ ...W_PICK, budget: 'high' });
  const first = await requestHandoff(reqArgs(hp, { fetchImpl: serverFetch }));
  assert.equal(first.mode, 'server');
  assert.equal((await withdrawHandoff({ handoffCode: first.handoffCode, withdrawToken: first.withdrawToken, fetchImpl: serverFetch })).server, 'withdrawn');
  const again = await requestHandoff(reqArgs(hp, { fetchImpl: serverFetch }));
  assert.equal(again.mode, 'local-fallback');
  assert.equal(again.reason, 'stale', '죽은 코드를 새 코드로 다시 내주지 않는다');
  const fresh = await requestHandoff(reqArgs(hp, { fetchImpl: serverFetch, idempotencyKey: idempotencyKeyOf(hp.snapshotHash, newNonce()) }));
  assert.equal(fresh.mode, 'server');
  assert.notEqual(fresh.handoffCode, first.handoffCode);
});

test('7. sessionStorage만 막혀도 정직하게: sessionSaved=false면 「안전하게 저장했습니다」 대신 자동 전달 불가 안내', async () => {
  assert.equal(COPY.sessionBlocked, '브라우저 임시 저장이 차단되어 다음 화면으로 자동 전달되지 않습니다. 위 준비서를 복사해 두시기 바랍니다.');
  const hp = HP();
  const hnd = { mode: 'local-fallback', localToken: 'LOCAL-0A1B', savedAt: '2026-12-07T00:00:00.000Z', expiresAt: FUTURE };
  assert.deepEqual(writeSessionRecord(blockedStorage(), hnd, hp), { sessionSaved: false });
  assert.deepEqual(writeSessionRecord(null, hnd, hp), { sessionSaved: false });
  // 쓰기는 조용히 무시되고 읽으면 비어 있는 저장소(일부 앱 안 브라우저)
  const silent = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  assert.deepEqual(writeSessionRecord(silent, hnd, hp), { sessionSaved: false }, '실제로 남았는지 다시 읽어 확인한다');
  const tab = memStorage();
  assert.deepEqual(writeSessionRecord(tab, hnd, hp), { sessionSaved: true });
  assert.equal(JSON.parse(tab.getItem(HANDOFF_SESSION_KEY)).code, 'LOCAL-0A1B');
  const off = await requestHandoff(reqArgs(hp, { online: false, storage: blockedStorage() }));
  assert.equal(off.sessionSaved, false);
  assert.equal((await requestHandoff(reqArgs(hp, { online: false, storage: memStorage() }))).sessionSaved, true);
  const app = fs.readFileSync(path.join(HERE, 'app.js'), 'utf8');
  assert.match(fnBody(app, 'handoffSection'), /const honest = !sessionSaved \? COPY\.sessionBlocked : store\.persistent \? COPY\.localSaved : COPY\.memoryOnly;/);
  assert.match(fnBody(app, 'handoffSection'), /onclick: sessionSaved \? markUsed : null/);
});

test('9. 예산 미정 3조합(매장 · 브랜드 · 1인 + 유입 개선 + 추천받기): 「예산이 크지 않으면」 대신 예산 미정 근거', () => {
  const want = '예산을 아직 정하지 않으셨다면 부담이 적은 시작점부터 단계별로 확장하는 구성을 먼저 검토합니다.';
  for (const role of ['store', 'brand', 'solo']) {
    const r = recommendLadder({ role, bottleneck: 'growth', mode: 'recommend', budget: 'undecided' });
    assert.equal(r.reason, want, role);
    assert.equal(r.reasonKey, 'growthUndecided');
    assert.equal(r.primary, 'shift', '1순위 경로는 그대로');
    assert.ok(!r.reason.includes('예산이 크지 않으면'));
  }
  // 그 밖의 조합은 그대로
  assert.equal(recommendLadder({ role: 'store', bottleneck: 'growth', mode: 'recommend', budget: 'zero' }).reasonKey, 'growthLow');
  assert.equal(recommendLadder({ role: 'org', bottleneck: 'growth', mode: 'recommend', budget: 'undecided' }).reasonKey, 'growthOrg');
  const n = allPicks().filter((p) => recommendLadder(p).reasonKey === 'growthUndecided').length;
  assert.equal(n, 3);
});

test('9. 오프라인 임시 기록의 이동 단추: 저장 성공이면 LOCAL 코드로 이어서 열기, 저장 차단이면 #handoff= · markUsed 없이 기본 경로로 연다', () => {
  assert.equal(COPY.localOpen, '저장된 내용으로 바로 이어서 열기');
  const app = fs.readFileSync(path.join(HERE, 'app.js'), 'utf8');
  assert.ok(!/LOCAL_OPEN/.test(app));
  const section = fnBody(app, 'handoffSection');
  assert.match(section, /href: sessionSaved \? nextUrlOf\(r, hnd\.localToken\) : nextUrlOf\(r\),\s*onclick: sessionSaved \? markUsed : null,\s*\}, sessionSaved \? COPY\.localOpen : r\.primary === 'marketing' \? COPY\.localOpenMarketingFallback : PATHS\[r\.primary\]\.cta\.label\)/);
  const hero = fnBody(app, 'heroCta');
  assert.match(hero, /hnd\?\.mode === 'local-fallback' && localReady \? hnd\.localToken : ''/);
  assert.match(hero, /if \(!pending && hnd\?\.mode === 'local-fallback' && !localReady && !hnd\.used\) \{\s*(?:\/\/[^\n]*\n\s*)?return h\('a', \{ class: 'primary', href: nextUrlOf\(r\) \}, r\.primary === 'marketing' \? COPY\.localOpenMarketingFallback : p\.cta\.label\);/);
  assert.equal(nextUrlOf(recommendLadder({ role: 'store', bottleneck: 'skill', mode: 'learn', budget: 'mid' }), 'LOCAL-0A1B'), '/ai/#handoff=LOCAL-0A1B');
  assert.equal(nextUrlOf(recommendLadder({ role: 'store', bottleneck: 'workflow', mode: 'diy', budget: 'mid' }), 'LOCAL-0A1B'), '/shift/solio/#handoff=LOCAL-0A1B');
});

// ── Wave 4: 세 경로 자동 이어받기 · 준비서 상담 메일 ──

test('W4. 세 경로 모두 #handoff=로만 코드를 넘기고(검색 칸 0건), 받는 화면 주소는 /studio/fit/ · /ai/ · /shift/solio/', () => {
  const seen = new Set();
  for (const pick of allPicks()) {
    const r = recommendLadder(pick);
    for (const code of ['SYNK-ABCD-EF23', 'LOCAL-0A1B2C']) {
      const raw = nextUrlOf(r, code);
      assert.ok(!raw.includes('?'), raw);
      const u = new URL(raw, 'https://synk.im');
      assert.equal(u.hash, `#handoff=${code}`);
      assert.equal(u.pathname, { marketing: '/studio/fit/', academy: '/ai/', shift: '/shift/solio/' }[r.primary]);
      seen.add(r.primary);
    }
    assert.ok(!nextUrlOf(r).includes('#'), '코드가 없으면 조각도 없다');
  }
  assert.deepEqual([...seen].sort(), ['academy', 'marketing', 'shift']);
  assert.equal(DATA.AI_HANDOFF_STORE_KEY, 'synk.aiHandoff.v1');
  assert.equal(DATA.SOLIO_HANDOFF_STORE_KEY, 'synk.solioHandoff.v1');
});

test('W4. 바뀐 안내 문구(usedNote · needConsent · codeHint)와 새 문구(mailDeliverable · auditLink)', () => {
  assert.equal(COPY.usedNote, '이 코드는 이미 다음 화면으로 전달되었습니다. 다시 이어받으려면 동의한 뒤 새 코드를 받아 주시기 바랍니다.');
  assert.equal(COPY.needConsent, '아래 전송 항목을 확인하고 동의한 뒤 코드를 받으면, 다시 입력하지 않고 다음 화면으로 이어집니다.');
  assert.equal(COPY.codeHint, '아래 버튼으로 이동하면 이 코드가 자동으로 전달되어 진단 조건이 바로 반영됩니다. 상담 메일에 붙여 넣으실 수도 있습니다.');
  assert.equal(COPY.mailDeliverable, '준비서로 상담 메일 쓰기');
  assert.equal(COPY.auditLink, '무료 광고 진단서 메일로 받기');
  assert.equal(PATHS.shift.cta.label, '솔리오 안내와 내려받기');
  const html = fs.readFileSync(path.join(HERE, 'index.html'), 'utf8');
  assert.ok(html.includes('<link rel="stylesheet" href="./style.css?v=7">'));
  assert.ok(html.includes('<script type="module" src="./app.js?v=6"></script>'));
});

test('W4. deliverableMailHref: 256개 조합 모두 개인정보 없이 본문 1200자 · 전체 mailto 1900자 안, 서버 SYNK 코드만 싣고 LOCAL 토큰은 제외', () => {
  for (const pick of allPicks()) {
    const r = recommendLadder(pick);
    const d = buildDeliverable(r);
    const href = deliverableMailHref(r, d);
    assert.match(href, /^mailto:hello@synk\.im\?subject=[^&]+&body=/);
    assert.ok(href.length <= MAILTO_URL_MAX, `${JSON.stringify(pick)}: href.length=${href.length}`);
    const u = new URL(href);
    const body = u.searchParams.get('body');
    const subject = u.searchParams.get('subject');
    assert.ok(subject.includes(PATHS[r.primary].short));
    for (const [k, v] of d.facts.filter(([k]) => k !== '선호 방식')) assert.ok(body.includes(`${k}: ${v}`), `${k}`);
    assert.ok(body.includes('\r\n'), '메일 줄바꿈은 CRLF');
    assert.ok(!/이어받기 코드/.test(body), '코드를 주지 않으면 싣지 않는다');
    assert.ok(!/@|010-|전화|이메일:|이름:/.test(body), '개인정보 칸 없음');
    const plainBody = body.replace(/\r\n/g, '\n');
    assert.ok(Array.from(plainBody).length <= MAIL_SUMMARY_MAX, `${JSON.stringify(pick)}: ${Array.from(plainBody).length}`);
    const summary = plainBody.slice(plainBody.indexOf('준비서 요약\n') + '준비서 요약\n'.length);
    assert.ok(summary.startsWith(d.title));
    assert.equal(deliverableMailHref(r, d), deliverableMailHref(pick), '결과 없이 고른 값만 줘도 같다');
    const hrefWithCode = deliverableMailHref(r, d, 'SYNK-ABCD-EF23');
    assert.ok(hrefWithCode.length <= MAILTO_URL_MAX, `${JSON.stringify(pick)} + code: href.length=${hrefWithCode.length}`);
  }
  const r = recommendLadder({ role: 'store', bottleneck: 'skill', mode: 'learn', budget: 'mid' });
  const withCode = new URL(deliverableMailHref(r, buildDeliverable(r), 'SYNK-ABCD-EF23')).searchParams.get('body');
  assert.ok(withCode.includes('이어받기 코드: SYNK-ABCD-EF23'));
  assert.ok(Array.from(withCode.replace(/\r\n/g, '\n')).length <= MAIL_SUMMARY_MAX, '코드를 실어도 본문 전체 1200자 안');
  const withLocal = new URL(deliverableMailHref(r, buildDeliverable(r), 'LOCAL-0A1B2C')).searchParams.get('body');
  assert.ok(!withLocal.includes('LOCAL-'), '브라우저 임시 토큰(LOCAL-)은 상담 메일에 싣지 않는다');
  const junk = new URL(deliverableMailHref(r, buildDeliverable(r), 'x\r\nBcc: a@b.c')).searchParams.get('body');
  assert.ok(!junk.includes('Bcc'), '모양이 틀린 코드는 싣지 않는다');
});

test('W4. clipText: 1200자 안으로 줄 단위에서 자르고 서로게이트 쌍을 가르지 않는다', () => {
  assert.equal(clipText('짧은 글'), '짧은 글');
  const long = Array.from({ length: 200 }, (_, i) => `${i}번째 줄 😀 내용`).join('\n');
  const out = clipText(long);
  assert.ok(Array.from(out).length <= MAIL_SUMMARY_MAX);
  assert.ok(out.endsWith('(이하 생략: 전체 준비서는 화면에서 복사해 붙여 넣어 주시기 바랍니다)'));
  assert.ok(!/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(out), '깨진 서로게이트 없음');
  const one = '가'.repeat(5000);
  assert.ok(Array.from(clipText(one)).length <= MAIL_SUMMARY_MAX);
});

test('W4. 화면 흐름: 대표 버튼 세 경로 승계 · 코드 없을 때 아카데미/SHIFT 바로 열기 · 준비서 메일과 무료 진단서 링크', () => {
  const app = fs.readFileSync(path.join(HERE, 'app.js'), 'utf8');
  const hero = fnBody(app, 'heroCta');
  assert.ok(!/if \(r\.primary !== 'marketing'\) return h\('a', \{ class: 'primary', href: p\.cta\.href \}/.test(hero.split('const pending')[0]), '코드 확인이 먼저');
  assert.ok(hero.indexOf("'data-cta': 'handoff', onclick: markUsed") < hero.indexOf('const pending'));
  assert.match(hero, /if \(!pending && r\.primary !== 'marketing'\) return h\('a', \{ class: 'primary', href: p\.cta\.href \}, p\.cta\.label\);/);
  const deliv = fnBody(app, 'deliverableSection');
  assert.match(deliv, /const mailHref = code \? deliverableMailHref\(r, d, code\) : deliverableMailHref\(r, d\);/);
  assert.match(deliv, /h\('a', \{ class: 'ghost', href: mailHref \}, COPY\.mailDeliverable\)/);
  assert.match(deliv, /r\.primary === 'marketing' \? h\('p', \{ class: 'deliv-follow' \}, h\('a', \{ class: 'sub-link', href: COPY\.auditHref \}, `\$\{COPY\.auditLink\} →`\)\) : null/);
  assert.equal(COPY.auditHref, '/studio/fit/#audit');
  assert.match(fnBody(app, 'activeCode'), /const code = hnd\?\.mode === 'server' \? hnd\.handoffCode : '';\s*return code && !hnd\.cleared && !hnd\.used \? code : '';/);
  assert.match(fnBody(app, 'renderResult'), /deliverableSection\(r, d\)/);
  const css = fs.readFileSync(path.join(HERE, 'style.css'), 'utf8');
  assert.match(css, /\.deliv-follow \{ margin: 18px 0 0; \}/);
});

/* ── 2026-12-09 슬라이스 1: 결과 카드 PNG · F1 P2 마감 · 메타 · 허용API ── */

/** 시험용 글자 너비: 한글은 글자 크기만큼, 그 밖은 좁게(실제 화면은 measureText를 쓴다) */
const fakeMeasure = (font, s) => {
  const size = Number(/(\d+)px/.exec(font)[1]);
  let w = 0;
  for (const ch of Array.from(s)) w += /[ㄱ-힣]/.test(ch) ? size : /[A-Z0-9]/.test(ch) ? size * 0.68 : size * 0.56;
  return w;
};
/** 모든 글자를 넓게 잰다(줄이 가장 많이 나뉘는 경우의 세로 넘침을 본다) */
const wideMeasure = (font, s) => Number(/(\d+)px/.exec(font)[1]) * 1.25 * Array.from(s).length;

function assertInside(card, layout, measure) {
  const { CARD_WIDTH, CARD_HEIGHT, CARD_PAD, CONTENT_BOTTOM } = card;
  assert.ok(layout.bottom <= CONTENT_BOTTOM, `본문 아래 끝 ${layout.bottom} <= ${CONTENT_BOTTOM}`);
  for (const op of layout.ops) {
    if (op.kind === 'text') {
      assert.ok(measure(op.font, op.text) <= op.box.width + 0.01 || op.box.width === undefined, `${op.text}: 칸 너비`);
      assert.ok(op.box.x >= CARD_PAD && op.box.x + (op.box.width ?? 0) <= CARD_WIDTH - CARD_PAD + 0.01, `${op.text}: 가로`);
      assert.ok(op.y >= 0 && op.y + op.box.height <= CARD_HEIGHT - CARD_PAD + 8, `${op.text}: 세로 ${op.y}`);
    } else {
      assert.ok(op.x >= 0 && op.y >= 0 && op.x + op.w <= CARD_WIDTH && op.y + op.h <= CARD_HEIGHT, JSON.stringify(op));
    }
  }
}

test('결과 카드: 확정 문구와 위치(.deliv-actions의 네 번째 단추), 파일 이름', async () => {
  assert.equal(COPY.saveCard, '결과 카드 저장하기');
  assert.equal(COPY.cardSaved, '진단 결과 카드(PNG)를 저장했습니다.');
  assert.equal(COPY.cardShared, '진단 결과 카드를 공유했습니다.');
  assert.equal(COPY.cardFailed, '이 브라우저에서는 카드 이미지를 저장하지 못했습니다. 위 문서 전체 복사를 이용해 주시기 바랍니다.');
  const card = await import('./share-card.mjs');
  assert.equal(card.CARD_FILE_NAME, 'synk-diagnosis-result.png');
  assert.equal(card.CARD_LABEL, 'SYNK 60초 맞춤 진단');
  assert.equal(card.CARD_URL, 'synk.im/diagnosis/');
  assert.deepEqual([card.CARD_WIDTH, card.CARD_HEIGHT], [1080, 1350]);
  assert.deepEqual({ ...card.CARD_COLORS }, { bg: '#0B0B0B', ink: '#FFFFFF', gold: '#FED027', muted: '#A8A8A8', hair: 'rgba(255,255,255,0.18)' });
  assert.equal(card.CARD_FONT_FAMILY, 'SUIT, "Inter Tight", sans-serif');
  const app = fs.readFileSync(path.join(HERE, 'app.js'), 'utf8');
  const deliv = fnBody(app, 'deliverableSection');
  assert.match(deliv, /h\('a', \{ class: 'ghost', href: mailHref \}, COPY\.mailDeliverable\),\s*cardBtn\)\)/);
  assert.match(deliv, /const cardBtn = h\('button', \{ type: 'button', class: 'ghost', onclick: \(\) => saveCard\(cardBtn, status, r, d\) \}, COPY\.saveCard\);/);
  assert.match(fnBody(app, 'saveCard'), /out === 'shared' \? COPY\.cardShared : out === 'saved' \? COPY\.cardSaved : out === 'cancelled' \? '' : COPY\.cardFailed/);
});

test('결과 카드 모델: 256개 조합 모두 1순위 · 2순위 · 업종 · 핵심 병목 · 예산 범위 · 준비서 제목만 싣고 개인 값과 이어받기 코드는 없다', async () => {
  const card = await import('./share-card.mjs');
  const allowed = ['width', 'height', 'fileName', 'label', 'title', 'subtitle', 'facts', 'docLabel', 'docTitle', 'url', 'note'];
  for (const pick of allPicks()) {
    const r = recommendLadder(pick);
    const d = buildDeliverable(r);
    const m = card.buildShareCardModel({ ...r, handoff: { handoffCode: 'SYNK-ABCD-EF23', withdrawToken: TOKEN } }, d);
    assert.deepEqual(Object.keys(m), allowed);
    assert.equal(m.title, PATHS[r.primary].short);
    assert.equal(m.subtitle, `2순위 ${PATHS[r.secondary].short}`);
    assert.deepEqual(m.facts.map(([k]) => k), ['업종', '핵심 병목', '예산 범위']);
    assert.deepEqual(m.facts, d.facts.filter(([k]) => ['업종', '핵심 병목', '예산 범위'].includes(k)).map(([k, v]) => [k, String(v).replace(/\s*·\s*/g, ', ').replace(/\s*[—–]\s*/g, ', ').trim()]));
    assert.equal(m.docTitle, DELIVERABLE_TITLES[r.primary].replace(/\s*·\s*/g, ', ').replace(/\s*[—–]\s*/g, ', ').trim());
    const json = JSON.stringify(m);
    assert.ok(!/SYNK-[A-Z0-9]{4}-|LOCAL-|@|010-|withdraw|handoff/i.test(json), json);
    assert.ok(!json.includes(TOKEN));
    for (const measure of [fakeMeasure, wideMeasure]) assertInside(card, card.layoutShareCard(m, measure), measure);
  }
  assert.equal(card.buildShareCardModel(null, null), null);
});

test('카드 줄바꿈: 띄어쓰기에서 먼저 나누고 긴 낱말만 글자 단위로, 넘치면 말줄임표로 줄 수 안에 맞춘다', async () => {
  const { wrapText, fitText, cardFont } = await import('./share-card.mjs');
  const one = (s) => Array.from(s).length * 10;
  assert.deepEqual(wrapText('가나 다라마 바', 50, one), ['가나', '다라마 바']);
  assert.deepEqual(wrapText('가나다라마바사아', 30, one), ['가나다', '라마바', '사아']);
  assert.deepEqual(wrapText('첫 줄\n둘째', 100, one), ['첫 줄', '둘째']);
  assert.deepEqual(wrapText('😀😀😀', 20, one), ['😀😀', '😀']);
  const fit = fitText('아주 긴 제목이 여러 줄로 나뉘는 경우', { width: 60, sizes: [20, 10], maxLines: 2 }, (f, s) => Array.from(s).length * Number(/(\d+)px/.exec(f)[1]));
  assert.equal(fit.size, 10);
  assert.equal(fit.lines.length, 2);
  assert.ok(fit.lines[1].endsWith('…'));
  for (const line of fit.lines) assert.ok(Array.from(line).length * 10 <= 60, line);
  assert.equal(cardFont(32, 700), '700 32px SUIT, "Inter Tight", sans-serif');
});

test('카드 그리기와 저장: 단색 사각형과 글만 그리고(그림자 0), 휴대폰은 공유 시트, 데스크톱은 a[download]로 PNG를 내려받으며 서버로 보내지 않는다', async () => {
  const card = await import('./share-card.mjs');
  const calls = [];
  const ctx = {
    set font(v) { this._font = v; }, get font() { return this._font; },
    measureText: (s) => ({ width: fakeMeasure(ctx._font || '10px', s) }),
    fillRect: (...a) => calls.push(['fillRect', ctx.fillStyle, ...a]),
    strokeRect: (...a) => calls.push(['strokeRect', ...a]),
    fillText: (t) => calls.push(['fillText', t]),
  };
  const blob = new Blob(['png'], { type: 'image/png' });
  const canvas = { getContext: () => ctx, toBlob: (cb, type) => { calls.push(['toBlob', type]); cb(blob); } };
  const clicks = [];
  const body = { append: (el) => clicks.push(['append', el.download]) };
  const doc = { createElement: (tag) => (tag === 'canvas' ? canvas : { tagName: 'A', style: {}, click() { clicks.push(['click', this.download, this.href]); }, remove() {} }), body, fonts: { load: async () => [], ready: Promise.resolve() } };
  const revoked = [];
  const win = { URL: { createObjectURL: () => 'blob:card', revokeObjectURL: (u) => revoked.push(u) } };
  const r = recommendLadder({ role: 'store', bottleneck: 'ad', mode: 'delegate', budget: 'mid' });
  const model = card.buildShareCardModel(r, buildDeliverable(r));
  const desk = { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131', canShare: () => true, share: async () => { throw new Error('데스크톱에서 공유 시트를 열면 안 된다'); } };
  assert.equal(await card.downloadShareCard(model, { doc, nav: desk, win }), 'saved');
  assert.deepEqual(clicks.find((c) => c[0] === 'click'), ['click', 'synk-diagnosis-result.png', 'blob:card']);
  assert.equal(ctx.shadowBlur, 0);
  assert.equal(ctx.shadowColor, 'transparent');
  assert.deepEqual(calls.find((c) => c[0] === 'fillRect'), ['fillRect', '#0B0B0B', 0, 0, 1080, 1350]);
  assert.ok(calls.some((c) => c[0] === 'fillText' && c[1] === 'SYNK 60초 맞춤 진단'));
  assert.ok(calls.some((c) => c[0] === 'fillText' && c[1] === 'synk.im/diagnosis/'));
  assert.ok(calls.some((c) => c[0] === 'toBlob' && c[1] === 'image/png'));
  const shared = [];
  const phone = { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148', canShare: ({ files }) => files.length === 1, share: async (data) => { shared.push(data.files[0].name); } };
  assert.equal(await card.downloadShareCard(model, { doc, nav: phone, win }), 'shared');
  assert.deepEqual(shared, ['synk-diagnosis-result.png']);
  const closed = { ...phone, share: async () => { const e = new Error('닫음'); e.name = 'AbortError'; throw e; } };
  assert.equal(await card.downloadShareCard(model, { doc, nav: closed, win }), 'cancelled');
  const noFiles = { ...phone, canShare: () => false };
  assert.equal(await card.downloadShareCard(model, { doc, nav: noFiles, win }), 'saved');
  const broken = { ...doc, createElement: (tag) => (tag === 'canvas' ? { getContext: () => null } : doc.createElement(tag)) };
  assert.equal(await card.downloadShareCard(model, { doc: broken, nav: desk, win }), 'failed');
  const src = fs.readFileSync(path.join(HERE, 'share-card.mjs'), 'utf8');
  assert.ok(!/fetch|XMLHttpRequest|sendBeacon|WebSocket|createLinearGradient|createRadialGradient|shadowBlur = [1-9]/.test(src), '서버 전송 · 그러데이션 · 그림자 없음');
});

test('F1 P2: 서버 장애와 sessionStorage 차단이 겹친 마케팅 경로는 「60초 광고 견적 진단 열기」로 빈 견적 화면을 연다', () => {
  assert.equal(COPY.localOpenMarketingFallback, '60초 광고 견적 진단 열기');
  const app = fs.readFileSync(path.join(HERE, 'app.js'), 'utf8');
  assert.match(fnBody(app, 'heroCta'), /href: nextUrlOf\(r\) \}, r\.primary === 'marketing' \? COPY\.localOpenMarketingFallback : p\.cta\.label\)/);
  assert.match(fnBody(app, 'handoffSection'), /sessionSaved \? COPY\.localOpen : r\.primary === 'marketing' \? COPY\.localOpenMarketingFallback : PATHS\[r\.primary\]\.cta\.label/);
  assert.equal(nextUrlOf(recommendLadder({ role: 'store', bottleneck: 'ad', mode: 'delegate', budget: 'mid' })), '/studio/fit/');
});

test('이어받기 요청: handoff-client.mjs는 전역 fetch를 기본값으로 쓰지 않고, 화면이 허용 주소 상수로 직접 부르는 함수를 넘긴다', async () => {
  const C = await import('./handoff-client.mjs');
  assert.equal(C.HANDOFF_WITHDRAW_URL, 'https://workspace.synk.im/api/public/handoff/withdraw');
  assert.equal(C.HANDOFF_WITHDRAW_URL, `${C.HANDOFF_ENDPOINT}/withdraw`);
  const src = fs.readFileSync(path.join(HERE, 'handoff-client.mjs'), 'utf8');
  assert.ok(!/globalThis\.fetch|\bfetch\(/.test(src));
  // fetchImpl을 주지 않으면 보내지 않는다(전역 fetch를 몰래 부르지 않는다)
  const hp = HP();
  let hit = false;
  const saved = globalThis.fetch;
  globalThis.fetch = async () => { hit = true; throw new Error('부르면 안 된다'); };
  try {
    const out = await requestHandoff(reqArgs(hp, { storage: memStorage() }));
    assert.equal(out.mode, 'local-fallback');
    assert.equal(out.reason, 'network');
    assert.equal(out.pendingRecovery, undefined, '보낸 적이 없으면 되찾을 것도 없다');
    const w = await withdrawHandoff({ handoffCode: 'SYNK-ABCD-EF23', withdrawToken: TOKEN });
    assert.equal(w.server, 'failed');
  } finally { globalThis.fetch = saved; }
  assert.equal(hit, false);
  // 화면의 handoffFetch: 철회 주소면 HANDOFF_WITHDRAW_URL, 그 밖은 HANDOFF_ENDPOINT로만 보낸다
  const app = fs.readFileSync(path.join(HERE, 'app.js'), 'utf8');
  assert.ok(app.includes("const handoffFetch = (url, init) => (url === HANDOFF_WITHDRAW_URL ? fetch(HANDOFF_WITHDRAW_URL, init) : fetch(HANDOFF_ENDPOINT, init));"));
  assert.equal((app.match(/fetchImpl: handoffFetch/g) || []).length, 3, '발급 · 철회 · 대기 목록 철회 세 곳');
  const sent = [];
  const handoffFetch = (url, init) => (url === C.HANDOFF_WITHDRAW_URL ? fake(C.HANDOFF_WITHDRAW_URL, init) : fake(C.HANDOFF_ENDPOINT, init));
  const fake = async (url, init) => { sent.push([url, JSON.parse(init.body)]); return okIssue(); };
  await requestHandoff(reqArgs(hp, { fetchImpl: handoffFetch, storage: memStorage() }));
  await withdrawHandoff({ handoffCode: 'SYNK-ABCD-EF23', withdrawToken: TOKEN, fetchImpl: handoffFetch });
  assert.deepEqual(sent.map(([u]) => u), [C.HANDOFF_ENDPOINT, C.HANDOFF_WITHDRAW_URL]);
  // 공개 사본 AST 계약: deliverableSection 안의 doCopy가 복사 결과 바로 뒤에 성공 · 실패 두 갈래를 둔다
  assert.match(fnBody(app, 'deliverableSection'), /async function doCopy\(\) \{\r?\n {4}const ok = await copyText\(d\.text\);\r?\n {4}if \(ok\) \{[^\n]*\} else \{/);
  assert.match(app, /const safeStorage = \(name\) => \(\) => \{\r?\n {2}try \{ return name === 'sessionStorage' \? window\.sessionStorage : window\.localStorage; \} catch \{ return null; \}\r?\n\};/);
});

test('메타: canonical · og:url · schema.org JSON-LD(Organization + WebApplication, 무료 KRW)와 캐시 판', () => {
  const html = fs.readFileSync(path.join(HERE, 'index.html'), 'utf8');
  assert.ok(html.includes('<link rel="canonical" href="https://synk.im/diagnosis/">'));
  assert.ok(html.includes('<meta property="og:url" content="https://synk.im/diagnosis/">'));
  const m = /<script type="application\/ld\+json">\r?\n([\s\S]*?)\r?\n<\/script>/.exec(html);
  assert.ok(m, 'JSON-LD');
  const ld = JSON.parse(m[1]);
  assert.equal(ld['@context'], 'https://schema.org');
  const org = ld['@graph'].find((x) => x['@type'] === 'Organization');
  const app = ld['@graph'].find((x) => x['@type'] === 'WebApplication');
  assert.equal(org.name, 'SYNK');
  assert.equal(app.name, '60초 AI 마케팅 맞춤 진단');
  assert.equal(app.url, 'https://synk.im/diagnosis/');
  assert.equal(app.applicationCategory, 'BusinessApplication');
  assert.equal(app.inLanguage, 'ko');
  assert.deepEqual(app.offers, { '@type': 'Offer', price: '0', priceCurrency: 'KRW' });
  assert.equal(app.publisher['@id'], org['@id']);
  assert.ok(!/[·—–]|ChatGPT|Claude|GPT|Gemini/.test(m[1]), 'JSON-LD 금지 문자 · 외부 AI 이름 없음');
  for (const v of ['./style.css?v=7', './app.js?v=6']) assert.ok(html.includes(v), v);
});

test('이번에 더한 대외 문구에 가운뎃점 · 줄표 · 외부 AI 도구 이름이 없다', async () => {
  const card = await import('./share-card.mjs');
  const added = [COPY.localOpenMarketingFallback, COPY.saveCard, COPY.cardSaved, COPY.cardShared, COPY.cardFailed,
    card.CARD_LABEL, card.CARD_URL];
  for (const pick of allPicks()) {
    const r = recommendLadder(pick);
    const m = card.buildShareCardModel(r, buildDeliverable(r));
    added.push(m.title, m.subtitle, m.note, m.docLabel, m.docTitle, ...m.facts.flat());
  }
  for (const s of added) assert.ok(!/[·—–]|ChatGPT|Claude|GPT|Gemini/.test(s), s);
});

/* ── 한국어와 영문이 함께 쓰는 정본 ── */

test('영문 폴더의 엔진 다섯 파일은 정본과 같고, 화면 글은 정본이 아니라 data.mjs에만 있다', async () => {
  const { SHARED_FILES, driftedFiles } = await import('./sync-en.mjs');
  assert.deepEqual(driftedFiles(), [], 'node experiences/boss-diagnosis/sync-en.mjs로 옮긴다');
  const EN = await import('../boss-diagnosis-en/data.mjs');
  assert.deepEqual(Object.keys(COPY).sort(), Object.keys(EN.COPY).sort());
  for (const name of ['FLOW', 'DOC', 'CARD']) assert.deepEqual(Object.keys(DATA[name]).sort(), Object.keys(EN[name]).sort(), name);
  for (const f of SHARED_FILES.filter((x) => x !== 'style.css')) {
    const code = fs.readFileSync(path.join(HERE, f), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '');
    assert.ok(!/[가-힣]/.test(code), `${f}: 화면 글`);
  }
});

test('진단 동기화는 양쪽과 한쪽 누락을 모두 찾고 정본이 없으면 복사 전에 실패한다', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-boss-sync-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const ko = path.join(root, 'boss-diagnosis'), en = path.join(root, 'boss-diagnosis-en');
  fs.mkdirSync(ko);
  fs.mkdirSync(en);
  const script = path.join(ko, 'sync-en.mjs');
  fs.copyFileSync(path.join(HERE, 'sync-en.mjs'), script);
  const { SHARED_FILES, driftedFiles } = await import(pathToFileURL(script).href);
  const [enMissing, bothMissing, koMissing, ...same] = SHARED_FILES;
  for (const name of [enMissing, ...same]) fs.writeFileSync(path.join(ko, name), 'ok\r\n');
  for (const name of [koMissing, ...same]) fs.writeFileSync(path.join(en, name), 'ok\n');
  assert.deepEqual(driftedFiles(), [enMissing, bothMissing, koMissing]);
  const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', windowsHide: true });
  const check = run('--check');
  assert.equal(check.status, 1);
  assert.ok(check.stderr.includes(bothMissing));
  const current = path.join(root, 'current');
  fs.symlinkSync(ko, current, process.platform === 'win32' ? 'junction' : 'dir');
  const linked = spawnSync(process.execPath, [path.join(current, 'sync-en.mjs'), '--check'], { encoding: 'utf8', windowsHide: true });
  assert.equal(linked.status, 1);
  assert.equal(linked.stderr, check.stderr);
  const sync = run();
  assert.equal(sync.status, 1);
  assert.match(sync.stderr, /정본/);
  assert.ok(sync.stderr.includes(bothMissing) && sync.stderr.includes(koMissing));
  assert.equal(fs.existsSync(path.join(en, enMissing)), false);
  for (const name of [bothMissing, koMissing]) fs.writeFileSync(path.join(ko, name), 'ok\n');
  assert.equal(run().status, 0);
  assert.deepEqual(driftedFiles(), []);
});

test('두 화면이 다르게 하기로 한 값: 되찾기 거절(403)을 한국어는 기록 없음으로, 영문은 실패로 본다', async () => {
  const EN = await import('../boss-diagnosis-en/handoff-client.mjs');
  const { FLOW } = await import('../boss-diagnosis-en/data.mjs');
  assert.deepEqual([DATA.FLOW.anyRejectIsGone, DATA.FLOW.singleStatus], [true, false]);
  assert.deepEqual([FLOW.anyRejectIsGone, FLOW.singleStatus, FLOW.keepOwnFit], [false, true, true]);
  const ask = (fn, status) => fn({
    pendingRecovery: { idempotencyKey: 'bd_test_1', requestBody: {} }, fetchImpl: async () => ({ ok: false, status, json: async () => ({ ok: false }) }),
  });
  for (const status of [400, 404, 410, 422]) for (const fn of [withdrawHandoff, EN.withdrawHandoff]) assert.equal((await ask(fn, status)).server, 'already_gone', String(status));
  for (const status of [403, 408, 409]) {
    assert.equal((await ask(withdrawHandoff, status)).server, 'already_gone', String(status));
    assert.equal((await ask(EN.withdrawHandoff, status)).server, 'failed', String(status));
  }
});
