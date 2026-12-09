// SYNK Filter 코어 시험 (WaveC v0.6 6.1~6.2절): 입력 · 중복 · 채점 · 학습 · 상한 · 버림함 · 카드 · 대본 · 다듬기 · 출구 · 저장 · 넘김
// 실행: node --test tests/synk-filter-core.test.mjs   (네트워크 0, 가짜 시계 · 난수 · 저장소)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { splitInput, normalizeGoals, normalizeGoal, applyMetaResult, dedupeKeyOf, sourceKeyOf, goalVersionOf, textItem, INTAKE_LIMITS } from '../experiences/synk-filter/core/intake.mjs';
import { extractFeatures, toScoreTerms, simHash64 } from '../experiences/synk-filter/core/extract.mjs';
import { dedupe, titleHash, titleSim } from '../experiences/synk-filter/core/dedupe.mjs';
import { score, scoreSingle, replayProfile, applyFeedback, revertFeedback, massDiscardState, SCORE } from '../experiences/synk-filter/core/relevance-scorer.mjs';
import { select, rescue, discardCard, markUseful, normalizeStoredMains, checkPartition, CAP } from '../experiences/synk-filter/core/cap3-selector.mjs';
import { buildCard, buildScript, buildRefinePayload, verifyRefined, mergeRefined, factLockCard, checkBridge, syllables, BRIEF } from '../experiences/synk-filter/core/brief-script.mjs';
import { runFilter, storableDecisions, seenEntriesOf } from '../experiences/synk-filter/core/pipeline.mjs';
import { createEgress, planBatches, EGRESS } from '../experiences/synk-filter/core/egress.mjs';
import { ERROR_TO_REASON, REASON_TO_ERROR, FILTER_COPY, reasonLine } from '../experiences/synk-filter/core/copy.mjs';
import { createStorage, createReporter, bundleKey, STORE, validateBundle, profileOf, withProfile } from '../experiences/synk-filter/core/storage.mjs';
import { handoffToThink, takeHandoff, removeFilterItems, cleanupExpired, copyTodo, sendToTasks, HANDOFF, ENABLE_THINK_HANDOFF } from '../experiences/synk-filter/core/handoff.mjs';
import { dayKeyOf, refineAllowance } from '../experiences/synk-filter/core/budget.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FX = JSON.parse(readFileSync(path.join(HERE, 'fixtures/synk-filter/set30.json'), 'utf8'));
const NOW = Date.parse(FX.now);
const DAY = 86400000;

function seeded(seed = 1) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const GOALS = normalizeGoals(FX.goals, { now: NOW }).goals;

/** 고정 표본을 항목으로 만든다(가짜 받기: extractFeatures, 시간 초과는 unreadable, 막음은 요청 0) */
function loadSet30({ order = null } = {}) {
  const items = [];
  const byId = {};
  let requests = 0;
  FX.items.forEach((f, i) => {
    const { items: [it] } = splitInput(f.url, { now: NOW, rng: seeded(i + 1) });
    it.itemId = `it_${String(i + 1).padStart(12, '0')}`;
    let x = it;
    if (it.fetchState === 'pending') {
      requests += 1;
      if (f.fetch === 'timeout') x = applyMetaResult(it, { fetchState: 'unreadable', reasonCode: 'fetch_timeout' });
      else { const e = extractFeatures({ html: f.html, url: it.fetchUrl, kind: it.kind, now: NOW }); x = applyMetaResult(it, { ...e, fetchState: 'ok', urlVerdict: it.urlVerdict }); }
    }
    items.push(x); byId[x.itemId] = f;
  });
  if (order) items.sort(order);
  return { items, byId, requests };
}
const groupCounts = (result) => ({ main: result.main.length, ...Object.fromEntries(Object.entries(result.drawer).map(([g, l]) => [g, l.length])) });

// ── 입력 정규화 ──
test('주소 정규화: 추적 인자 제거와 m. · www. · AMP가 같은 dedupeKey', () => {
  const keys = ['https://www.news.example.com/a/1?utm_source=x&fbclid=y', 'https://m.news.example.com/a/1/amp', 'https://news.example.com/a/1#top', 'http://news.example.com/a/1?gclid=1&igshid=2']
    .map((u) => splitInput(u, { now: NOW, rng: seeded(1) }).items[0].dedupeKey);
  assert.equal(new Set(keys).size, 1);
  assert.equal(keys[0], 'news.example.com/a/1');
  const it = splitInput('https://news.example.com/a/1?utm_medium=a&id=3', { now: NOW }).items[0];
  assert.equal(it.fetchUrl, 'https://news.example.com/a/1?id=3');
});

test('유튜브 세 꼴(youtu.be, watch?v=, /shorts/)이 같은 yt: 열쇠', () => {
  const k = ['https://youtu.be/abcDEF12345?si=zz', 'https://www.youtube.com/watch?v=abcDEF12345&t=30', 'https://www.youtube.com/shorts/abcDEF12345'].map((u) => splitInput(u, { now: NOW }).items[0]);
  assert.deepEqual(k.map((x) => x.dedupeKey), ['yt:abcDEF12345', 'yt:abcDEF12345', 'yt:abcDEF12345']);
  assert.ok(k.every((x) => x.kind === 'youtube'));
  assert.equal(dedupeKeyOf('https://m.youtube.com/watch?v=abcDEF12345'), 'yt:abcDEF12345');
});

test('sourceKey: eTLD+1 · 네이버 언론사 ID · 유튜브 채널 · text는 null', () => {
  assert.equal(sourceKeyOf({ url: 'https://news.hankyung.co.kr/article/1' }), 'hankyung.co.kr');
  assert.equal(sourceKeyOf({ url: 'https://n.news.naver.com/article/001/0015012345' }), 'naver:001');
  assert.equal(sourceKeyOf({ url: 'https://news.naver.com/main/read.naver?oid=023&aid=1' }), 'naver:023');
  assert.equal(sourceKeyOf({ kind: 'youtube', url: 'https://youtu.be/x', author: 'SYNK  Channel' }), 'ytch:synk channel');
  assert.equal(sourceKeyOf({ kind: 'text' }), null);
  const yt = applyMetaResult(splitInput('https://youtu.be/abcDEF12345', { now: NOW }).items[0], { fetchState: 'ok', title: '영상', siteName: 'Example Ch', features: null });
  assert.equal(yt.sourceKey, 'ytch:example ch');
});

test('나누기: titleHint, 80자 미만 잡담 제외, 붙여 넣은 글 기본 thirdParty: true, 공개 링크는 daily_taste · false', () => {
  const memo = '이번 주에 구독 전환 화면을 바꿔 보기로 했습니다. 결제 단계에서 이탈하는 사람이 많아 문구를 줄이고 무료 체험 안내를 앞쪽으로 옮길 생각입니다. 다음 주 수요일까지 시안을 만듭니다.';
  const raw = `ㅋㅋ 이거 봐\n오늘 볼 기사\nhttps://a.example.com/n/1\n\n${memo}\n짧은 말`;
  const r = splitInput(raw, { now: NOW, rng: seeded(3) });
  assert.equal(r.items.length, 2);
  const [u, t] = r.items;
  assert.equal(u.titleHint, '오늘 볼 기사');
  assert.equal(u.sensitivity, 'daily_taste');
  assert.equal(u.thirdParty, false);
  assert.equal(t.kind, 'text');
  assert.equal(t.thirdParty, true);
  assert.equal(t.sourceKey, null);
  assert.equal('pastedText' in t, false);
  const mine = splitInput(memo, { now: NOW, mine: true }).items[0];
  assert.equal(mine.thirdParty, false);
});

test('상한: 한 번 50건 TOO_MANY_ITEMS, 하루 100건 DAILY_LIMIT, 2,048자 넘는 주소 거절', () => {
  const many = Array.from({ length: 55 }, (_, i) => `https://e${i}.example.com/a`).join('\n');
  const r = splitInput(many, { now: NOW });
  assert.equal(r.items.length, 50);
  assert.ok(r.errors.includes('TOO_MANY_ITEMS'));
  const d = splitInput(Array.from({ length: 10 }, (_, i) => `https://d${i}.example.com/a`).join('\n'), { now: NOW, todayCount: 95 });
  assert.equal(d.items.length, 5);
  assert.ok(d.errors.includes('DAILY_LIMIT'));
  const long = splitInput(`https://example.com/${'a'.repeat(2100)}`, { now: NOW });
  assert.equal(long.items.length, 0);
  assert.ok(long.errors.includes('VALUE'));
  assert.equal(INTAKE_LIMITS.chars, 20000);
});

test('목표 입력: 개인정보 가림, 신원 번호면 sensitive_raw 승격, 0개 NO_GOALS · 4개 TOO_MANY_GOALS', () => {
  const g = normalizeGoal({ text: '김민수 010-1234-5678 연락 관리', keywords: ['구독'] }, { now: NOW });
  assert.ok(!g.goal.text.includes('010-1234-5678'));
  assert.match(g.goal.text, /\[연락처 1\]/);
  assert.equal(g.goal.sensitivity, 'daily_taste');
  const raw = normalizeGoal({ text: '900101-1234567 서류', keywords: [] }, { now: NOW });
  assert.equal(raw.goal.sensitivity, 'sensitive_raw');
  assert.ok(!/900101-1234567/.test(JSON.stringify(raw.goal)));
  assert.equal(normalizeGoals([], { now: NOW }).error, 'NO_GOALS');
  assert.equal(normalizeGoals([{ text: '하나 둘' }, { text: '셋 넷' }, { text: '다섯 여섯' }, { text: '일곱 여덟' }], { now: NOW }).error, 'TOO_MANY_GOALS');
  const t = textItem('주민번호 900101-1234567 이 든 붙여 넣은 글입니다. 이 글은 여든 자를 넘기려고 조금 더 길게 적은 메모입니다. 내용은 시험용입니다.', { now: NOW });
  assert.equal(t.sensitivity, 'sensitive_raw');
});

// ── 30건 고정 세트 ──
test('30건 고정 세트: 메인 3 + 버림 25 + 읽지 못함 1 + 막음 1 (요청 0회 막음, 집합 분할 불변식)', () => {
  const { items, byId, requests } = loadSet30();
  assert.equal(items.length, 30);
  assert.equal(requests, 29, '막은 주소는 한 번도 요청하지 않는다');
  const r = runFilter({ items, goals: GOALS, now: NOW });
  const c = groupCounts(r.result);
  for (const [k, v] of Object.entries(FX.expected)) if (k !== 'drawer') assert.equal(c[k], v, k);
  assert.equal(c.over_cap + c.off_goal + c.duplicate + c.promo_lowq + c.user_discard, FX.expected.drawer);
  for (const d of Object.values(r.result.decisions)) {
    const f = byId[d.itemId];
    assert.equal(d.decision, f.expect, `${f.id} ${d.decision}/${d.reasonCode}`);
    if (f.reason) assert.equal(d.reasonCode, f.reason, f.id);
  }
  assert.ok(r.result.check.ok);
  assert.equal(r.result.stats.N, r.result.stats.D + r.result.stats.K);
  const blocked = r.result.drawer.blocked[0];
  assert.equal(blocked.url, 'https://169.254.169.254/[보안상 가려진 경로]');
});

/** set30 고정 표본을 실제 출구(egress.fetchMeta)로 읽는다. 가짜 메타 서버는 고정 표본의 HTML로 특징을 뽑아 돌려준다. */
async function loadSet30ViaEgress() {
  const pending = [];
  const fxByFetchUrl = new Map();
  const items = FX.items.map((f, i) => {
    const { items: [it] } = splitInput(f.url, { now: NOW, rng: seeded(i + 1) });
    it.itemId = `it_${String(i + 1).padStart(12, '0')}`;
    if (it.fetchUrl) fxByFetchUrl.set(it.fetchUrl, f);
    pending.push(it);
    return it;
  });
  const f = fakeFetch((url, init) => {
    if (url.endsWith('/filter/meta-token')) return { status: 200, body: { token: 'tok-gc1', expiresAt: new Date(NOW + DAY).toISOString() } };
    const results = JSON.parse(init.body).urls.map((u) => {
      const fx = fxByFetchUrl.get(u);
      const it = items.find((x) => x.fetchUrl === u);
      if (fx.fetch === 'timeout') return { url: u, fetchState: 'unreadable', reasonCode: 'fetch_timeout' };
      const e = extractFeatures({ html: fx.html, url: u, kind: it.kind, now: NOW });
      return JSON.parse(JSON.stringify({ url: u, ...e, fetchState: 'ok', urlVerdict: it.urlVerdict }));
    });
    return { status: 200, body: { results } };
  });
  const e = createEgress({ fetchImpl: f, now: () => NOW, sleep: async () => {}, getGeneration: () => ({ subjectId: 'a-gc1', wipeEpoch: 0, dayKey: dayKeyOf(NOW) }) });
  const byId = new Map(items.map((it) => [it.itemId, it]));
  await e.fetchMeta(pending, { onResult: (id, r) => byId.set(id, applyMetaResult(byId.get(id), r)) });
  return { items: [...byId.values()], fetch: f, egress: e };
}

test('[GC1] 막은 주소(X2)는 실제 전송 계층(fetchImpl)에 0회 나간다: 30건 전부를 egress.fetchMeta로 읽어도 결과는 같다', async () => {
  const x2 = FX.items.find((f) => f.id === 'X2');
  const blockedHost = new URL(x2.url).hostname;
  const { items, fetch: f, egress } = await loadSet30ViaEgress();
  assert.ok(f.calls.length > 0, '가짜 fetchImpl이 실제로 불렸다');
  const sentUrls = f.calls.filter((c) => c.path === '/filter/meta').flatMap((c) => JSON.parse(c.init.body).urls);
  assert.equal(sentUrls.length, 29, '막지 않은 29건만 메타 서버로 나간다');
  assert.equal(new Set(sentUrls).size, 29);
  for (const c of f.calls) {
    assert.ok(!c.url.includes(blockedHost), `막은 호스트로 직접 요청 0회: ${c.url}`);
    assert.ok(!String(c.init?.body ?? '').includes(blockedHost), '막은 주소가 요청 본문에도 실리지 않는다');
  }
  assert.equal(egress.calls.blocked, 1);
  // 막은 주소만 따로 넘기면 토큰 요청조차 하지 않는다(fetchImpl 0회).
  const only = fakeFetch(() => ({ status: 200, body: { token: 't', results: [] } }));
  const e2 = createEgress({ fetchImpl: only, now: () => NOW, sleep: async () => {}, getGeneration: () => ({ subjectId: 'a', wipeEpoch: 0, dayKey: 'd' }) });
  const blockedItem = splitInput(x2.url, { now: NOW, rng: seeded(30) }).items[0];
  assert.equal(blockedItem.fetchState, 'blocked');
  const got = [];
  await e2.fetchMeta([blockedItem], { onResult: (id) => got.push(id) });
  assert.equal(only.calls.length, 0, '차단 대상에는 fetchImpl 호출 0회');
  assert.equal(got.length, 0);
  // 실제 출구를 거친 결과가 고정 표본 기대값과 같다.
  const r = runFilter({ items, goals: GOALS, now: NOW });
  const c = groupCounts(r.result);
  for (const [k, v] of Object.entries(FX.expected)) if (k !== 'drawer') assert.equal(c[k], v, k);
  const x2Dec = Object.values(r.result.decisions).find((d) => d.itemId === `it_${String(FX.items.indexOf(x2) + 1).padStart(12, '0')}`);
  assert.equal(x2Dec.decision, 'blocked');
  assert.equal(x2Dec.reasonCode, 'private_network');
});

test('[GC2 · C2] redirect_blocked · phishing_listed: pending 항목 → applyMetaResult → runFilter → storableDecisions 어디에도 평문 경로 · 질의가 남지 않는다', () => {
  const MASK_PATH = '[보안상 가려진 경로]';
  const cases = [
    { raw: 'https://short.example.com/r/Secret-Path-77?ref=campX42&lang=kor', reasonCode: 'redirect_blocked', displayUrl: 'https://landing-evil.example.net/drop/payload-99?sid=SESSION9' },
    { raw: 'https://bank-login.example.org/check/account-88?next=wallet&step=ZZ77', reasonCode: 'phishing_listed', displayUrl: null },
  ];
  const secrets = ['Secret-Path-77', 'campX42', 'lang=', 'ref=', 'payload-99', 'SESSION9', 'sid=', '/check/', 'account-88', 'wallet', 'ZZ77', 'step=', '/r/', '/drop/', 'next='];
  const hostsRaw = ['short.example.com', 'landing-evil.example.net', 'bank-login.example.org'];
  const { items: base } = loadSet30();
  const blockedItems = [];
  cases.forEach((c, i) => {
    const it = splitInput(c.raw, { now: NOW, rng: seeded(500 + i) }).items[0];
    it.itemId = `it_b10c0000000${i}`;
    assert.equal(it.fetchState, 'pending', '처음엔 읽을 수 있는 주소로 들어온다');
    assert.ok(it.fetchUrl && it.dedupeKey.includes(new URL(c.raw).hostname.replace(/^www\./, '')));
    const out = applyMetaResult(it, { fetchState: 'blocked', reasonCode: c.reasonCode, ...(c.displayUrl ? { displayUrl: c.displayUrl } : {}) });
    assert.equal(out.fetchState, 'blocked');
    assert.equal(out.reasonCode, c.reasonCode);
    assert.equal(out.fetchUrl, null, 'fetchUrl 없음');
    assert.match(out.dedupeKey, /^blocked:[0-9a-f]{16}$/, 'dedupeKey는 해시');
    assert.match(out.sourceKey, /^blocked:[0-9a-f]{16}$/, 'sourceKey는 해시');
    const shownHost = new URL(c.displayUrl || c.raw).hostname;
    assert.equal(out.url, `https://${shownHost}/${MASK_PATH}`, 'url은 호스트 + 가린 경로 꼴만');
    assert.equal(out.displayUrl, out.url);
    assert.equal(out.canonicalUrl, null);
    assert.equal('canonicalKey' in out, false);
    assert.equal(out.features, null);
    assert.equal(out.lede, '');
    for (const k of ['url', 'displayUrl', 'fetchUrl', 'dedupeKey', 'sourceKey']) {
      for (const sec of secrets) assert.ok(!String(out[k] ?? '').includes(sec), `${c.reasonCode} ${k}에 ${sec}`);
    }
    for (const k of ['fetchUrl', 'dedupeKey', 'sourceKey']) for (const h of hostsRaw) assert.ok(!String(out[k] ?? '').includes(h), `${k}에 평문 호스트 ${h}`);
    blockedItems.push(out);
  });
  const r = runFilter({ items: [...base, ...blockedItems], goals: GOALS, now: NOW });
  assert.ok(r.result.check.ok);
  const stored = storableDecisions(r.result);
  for (const [i, it] of blockedItems.entries()) {
    const d = stored[it.itemId];
    assert.equal(d.decision, 'blocked');
    assert.equal(d.reasonCode, cases[i].reasonCode);
    assert.equal(d.sourceKey, it.sourceKey);
    assert.ok(r.result.drawer.blocked.some((x) => x.itemId === it.itemId));
  }
  // 저장 표 전체(JSON)에서 가린 url 꼴을 빼면 막은 주소의 호스트 · 경로 · 질의가 0바이트
  let json = JSON.stringify(stored);
  for (const it of blockedItems) json = json.split(JSON.stringify(it.url)).join('""');
  for (const sec of [...secrets, ...hostsRaw]) assert.ok(!json.includes(sec), `storableDecisions에 ${sec}`);
  // 저장 검사도 통과한다(실제로 저장 가능한 꼴).
  assert.equal(validateBundle({ rev: 1, profile: { goals: [] }, ruleExceptions: [], rescuedPairs: [], days: { [dayKeyOf(NOW)]: { decisions: stored } }, seen: [], feedback: [] }), null);
});

test('[C4] 입력 순서를 바꿔도 같은 결과: 반대칭 역순 비교자와 X1 · X2를 맨 앞 · 가운데에 둔 결정적 섞기', () => {
  const sig = (r) => Object.values(r.result.decisions).map((d) => `${d.itemId}:${d.decision}:${d.reasonCode}:${d.score ? JSON.stringify(d.score) : '-'}`).sort().join(',');
  const base = loadSet30();
  const a = runFilter({ items: base.items, goals: GOALS, now: NOW });
  const reverse = (x, y) => String(y.itemId).localeCompare(String(x.itemId));
  // 비교자 반대칭성: cmp(x, y) === -cmp(y, x), 같은 항목은 0
  for (const x of base.items) for (const y of base.items) {
    assert.equal(Math.sign(reverse(x, y)), -Math.sign(reverse(y, x)) || 0);
    if (x === y) assert.equal(reverse(x, y), 0);
  }
  const rev = loadSet30({ order: reverse }).items;
  assert.notDeepEqual(rev.map((x) => x.itemId), base.items.map((x) => x.itemId), '실제로 순서가 바뀌었다');
  const b = runFilter({ items: rev, goals: GOALS, now: NOW });
  assert.equal(sig(a), sig(b));
  // 결정적 섞기: X1을 맨 앞, X2를 가운데, 나머지는 시드 고정 피셔-예이츠
  const idOf = (fid) => `it_${String(FX.items.findIndex((f) => f.id === fid) + 1).padStart(12, '0')}`;
  for (const seed of [1, 7, 42]) {
    const rest = base.items.filter((x) => x.itemId !== idOf('X1') && x.itemId !== idOf('X2'));
    const rng = seeded(seed);
    for (let i = rest.length - 1; i > 0; i -= 1) { const j = Math.floor(rng() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
    const x1 = base.items.find((x) => x.itemId === idOf('X1')), x2 = base.items.find((x) => x.itemId === idOf('X2'));
    const mid = Math.floor(rest.length / 2);
    const shuffled = [x1, ...rest.slice(0, mid), x2, ...rest.slice(mid)];
    assert.equal(shuffled[0].itemId, idOf('X1'));
    assert.equal(shuffled[mid + 1].itemId, idOf('X2'));
    assert.equal(shuffled.length, 30);
    assert.equal(sig(runFilter({ items: shuffled, goals: GOALS, now: NOW })), sig(a), `seed ${seed}`);
    // X1 · X2를 맨 앞 두 칸에 둔 순서
    assert.equal(sig(runFilter({ items: [x2, x1, ...rest], goals: GOALS, now: NOW })), sig(a), `front seed ${seed}`);
  }
});

// ── 중복 ──
function mk(id, title, { lede = '', hash = null, pub = '2026-12-09T00:00:00Z', source = null, extra = {} } = {}) {
  const st = { terms: [{ term: 't', zones: ['title'] }], signals: { sentenceActionTerms: [], dateHit: null, has3Entities: true }, stats: { chars: 600, uniq3Ratio: 0.8, fillerPer1k: 0, hasByline: true, hasDate: true, citations: 1, isAccessibleForFree: true, nosnippet: false, promoFlags: { inTitle: false, inLead: false, inTail: false } }, ledeSimHash: hash };
  return { itemId: id, kind: 'url', title, lede, publishedAt: pub, sourceKey: source, url: `https://${id}.example.com/a`, dedupeKey: `${id}.example.com/a`, fetchState: 'ok', dayKey: '2026-12-09', enteredAt: NOW, scoreTerms: st, cardPreview: { kind: 'none', facts: [] }, ...extra };
}

test('[GC13] 완전 연결: A~B, B~C, A≁C 사슬은 A · B만 묶이고 C는 따로, canonical + url 교차 묶음은 하나로 합친다(GA18)', () => {
  const A = mk('it_a', '서울 겨울 축제 개막 소식 정리');
  const B = mk('it_b', '서울 겨울 축제 개막 소식 정리와 교통 통제 안내');
  const C = mk('it_c', '겨울 축제 개막 소식 정리와 교통 통제 안내 자세히');
  // 전제: 실제로 A~B, B~C는 문턱 이상, A~C는 문턱 미만
  assert.ok(titleSim(A.title, B.title) >= 0.55, `A~B ${titleSim(A.title, B.title)}`);
  assert.ok(titleSim(B.title, C.title) >= 0.55, `B~C ${titleSim(B.title, C.title)}`);
  assert.ok(titleSim(A.title, C.title) < 0.55, `A~C ${titleSim(A.title, C.title)}`);
  for (const order of [[A, B, C], [C, B, A], [B, C, A]]) {
    const r = dedupe(order, { now: NOW });
    assert.deepEqual(r.clusters, [{ clusterId: 'it_a', members: ['it_a', 'it_b'] }], 'A · B만 한 묶음');
    assert.deepEqual(r.keep.map((x) => x.itemId).sort(), ['it_a', 'it_c']);
    assert.deepEqual(r.drops.map((d) => [d.itemId, d.reasonCode, d.clusterRef, d.n]), [['it_b', 'dup_title', 'it_a', 2]]);
    assert.ok(r.clusters.every((c) => !(c.members.includes('it_a') && c.members.includes('it_c'))));
  }
  // GA18: 실제 applyMetaResult의 canonicalUrl로 만든 canonicalKey와 주소 dedupeKey가 엇갈려도 한 묶음
  const urls = ['https://p.example.com/story/1', 'https://q.example.org/mirror/77', 'https://r.example.net/amp-copy/9', 'https://s.example.io/other/5'];
  const its = urls.map((u, i) => { const it = splitInput(u, { now: NOW, rng: seeded(700 + i) }).items[0]; it.itemId = `it_ca000000000${i}`; return it; });
  const titles = ['가 첫째 전혀 다른 제목', '나 둘째 상관없는 글귀', '다 셋째 별개의 문장', '라 넷째 무관한 기사'];
  // 특징은 본문 저품질 규칙에 걸리지 않는 표준 꾸러미(mk)를 쓴다. 열쇠(dedupeKey · canonicalKey)는 실제 applyMetaResult가 만든다.
  const ok = (it, i, canonicalUrl) => ({ ...applyMetaResult(it, { fetchState: 'ok', title: titles[i], publishedAt: '2026-12-09T00:00:00Z', canonicalUrl, features: null }), scoreTerms: mk('x', 'x').scoreTerms });
  // P(주소 p) · Q(canonical → p) · R(canonical → q 주소) : P~Q는 canonical=url, Q~R은 url=canonical → 세 개가 하나로. S는 무관.
  const P = ok(its[0], 0, null), Q = ok(its[1], 1, urls[0]), R = ok(its[2], 2, urls[1]), S = ok(its[3], 3, null);
  assert.equal(Q.canonicalKey, P.dedupeKey);
  assert.equal(R.canonicalKey, Q.dedupeKey);
  for (const order of [[P, Q, R, S], [S, R, Q, P], [R, S, P, Q]]) {
    const r = dedupe(order, { now: NOW });
    const dupUrl = r.drops.filter((d) => d.reasonCode === 'dup_url');
    assert.equal(dupUrl.length, 2, '세 항목 묶음에서 대표 하나만 남는다');
    const rep = r.keep.find((x) => [P.itemId, Q.itemId, R.itemId].includes(x.itemId));
    assert.ok(rep);
    assert.ok(dupUrl.every((d) => d.clusterRef === rep.itemId), '모든 중복이 같은 대표를 가리킨다');
    assert.deepEqual(r.keep.map((x) => x.itemId).sort(), [rep.itemId, S.itemId].sort());
  }
});

test('48시간 넘게 떨어진 같은 제목과 사용자 분리 쌍은 묶지 않는다', () => {
  const A = mk('it_a', '프로야구 올스타전 고척돔에서 열린다', { pub: '2026-12-01T00:00:00Z' });
  const B = mk('it_b', '프로야구 올스타전 고척돔에서 열린다', { pub: '2026-12-09T00:00:00Z' });
  assert.equal(dedupe([A, B], { now: NOW }).keep.length, 2);
  const C = mk('it_c', '프로야구 올스타전 고척돔에서 열린다');
  const D = mk('it_d', '프로야구 올스타전 고척돔에서 열린다');
  assert.equal(dedupe([C, D], { now: NOW }).keep.length, 1);
  assert.equal(dedupe([C, D], { now: NOW, profile: { rescuedPairs: [{ pairKey: 'it_c|it_d', until: NOW + DAY }] } }).keep.length, 2);
});

test('ledeSimHash로 새로고침 뒤(lede 없이)도 같은 소식을 다시 묶는다', () => {
  const h = simHash64('정부가 생성 영상의 저작권 표시 의무를 정한 규정을 확정했다');
  const A = mk('it_a', '전혀 다른 제목 하나', { hash: h });
  const B = mk('it_b', '완전히 새로운 제목 둘', { hash: h });
  const r = dedupe([A, B], { now: NOW });
  assert.equal(r.keep.length, 1);
  assert.equal(r.drops[0].reasonCode, 'dup_title');
});

test('대표 고르기: 오늘 피드백 → 오늘 메인(wasMainToday) 우선, user_discard 부활 0', () => {
  const A = mk('it_a', '프로야구 올스타전 고척돔에서 열린다', { pub: '2026-12-08T20:00:00Z' });
  const B = mk('it_b', '프로야구 올스타전 고척돔에서 열린다', { pub: '2026-12-09T01:00:00Z' });
  const today = dayKeyOf(NOW);
  assert.equal(dedupe([A, B], { now: NOW }).keep[0].itemId, 'it_a');
  assert.equal(dedupe([A, B], { now: NOW, prevDecisions: { it_b: { dayKey: today, wasMainToday: true } } }).keep[0].itemId, 'it_b');
  const r = dedupe([A, B], { now: NOW, prevDecisions: { it_a: { dayKey: today, userAction: 'user_discard' }, it_b: { dayKey: today, wasMainToday: true } } });
  assert.equal(r.keep[0].itemId, 'it_a');
  const sel = select([], [], { now: NOW, prevDecisions: { it_a: { dayKey: today, userAction: 'user_discard' } } });
  assert.equal(sel.main.length, 0);
});

test('[GC12 · C1] 중복 묶음 안 user_discard 항목은 dedupe → select(r.keep, r.drops) 실제 경로에서 메인에 절대 올라오지 않는다', () => {
  const { items } = loadSet30();
  const readable = items.filter((it) => !['blocked', 'unreadable', 'pending'].includes(it.fetchState));
  const idOf = (fid) => `it_${String(FX.items.findIndex((f) => f.id === fid) + 1).padStart(12, '0')}`;
  const today = dayKeyOf(NOW);
  const live = runFilter({ items, goals: GOALS, now: NOW });
  const mainIds = live.result.main.map((d) => d.itemId);
  assert.ok(mainIds.includes(idOf('A1')) && mainIds.includes(idOf('A2')), '대조군: 피드백이 없으면 A1 · A2가 메인');
  const scenarios = [
    { discard: ['A1'], extra: { [idOf('D1')]: { dayKey: today, wasMainToday: true } } }, // URL 묶음(A1 · D1 · D2)의 대표를 치움
    { discard: ['D1'], extra: {} }, // URL 묶음의 비대표를 치움(피드백이 대표 고르기 0순위)
    { discard: ['A2'], extra: { [idOf('S1')]: { dayKey: today, wasMainToday: true } } }, // 제목 묶음(A2 · S1~S3)의 대표를 치움
    { discard: ['A1', 'A2', 'S2'], extra: {} },
  ];
  for (const sc of scenarios) {
    const prevDecisions = { ...sc.extra };
    for (const fid of sc.discard) prevDecisions[idOf(fid)] = { dayKey: today, userAction: 'user_discard', decision: 'user_discard' };
    const r = dedupe(readable, { now: NOW, today, prevDecisions });
    const s = score(r.keep, { goals: GOALS, now: NOW, penalties: r.penalties });
    const sel = select(s.scored, r.drops, { now: NOW, today, prevDecisions, allItemIds: readable.map((x) => x.itemId) });
    assert.ok(sel.check.ok, JSON.stringify(sel.check));
    for (const fid of sc.discard) {
      const id = idOf(fid);
      assert.ok(!sel.main.some((d) => d.itemId === id), `${sc.discard}: ${fid} 메인 부활 0`);
      assert.equal(sel.decisions[id].decision, 'user_discard', `${fid}는 직접 치운 글 묶음`);
      assert.ok(sel.drawer.user_discard.some((d) => d.itemId === id));
    }
    assert.ok(sel.main.every((d) => prevDecisions[d.itemId]?.userAction !== 'user_discard'));
    assert.ok(sel.main.length <= 3);
  }
});

test('youtube · meta_only · nosnippet은 본문 저품질 규칙 면제, 본문 끝 광고 고지는 탈락', () => {
  const base = { fillerPer1k: 9, uniq3Ratio: 0.1, chars: 0, hasByline: false, hasDate: false, citations: 0 };
  const yt = mk('it_y', '한 줄 제목만 있는 영상', { extra: { kind: 'youtube' } }); Object.assign(yt.scoreTerms.stats, base);
  const mo = mk('it_m', '유료 기사 제목만 남은 글', { extra: { fetchState: 'meta_only' } }); Object.assign(mo.scoreTerms.stats, base);
  const ns = mk('it_n', '스니펫 금지 기사 제목만'); Object.assign(ns.scoreTerms.stats, base, { nosnippet: true });
  const r = dedupe([yt, mo, ns], { now: NOW });
  assert.equal(r.keep.length, 3);
  const ad = mk('it_ad', '새 결제 도구 써 본 후기'); ad.scoreTerms.stats.promoFlags.inTail = true;
  const r2 = dedupe([ad], { now: NOW });
  assert.equal(r2.drops[0].reasonCode, 'promo_disclosure');
});

test('drops 항목도 scoreTerms · stats · ledeSimHash · cardPreview를 보존하고 원문 문장은 없다', () => {
  const { items } = loadSet30();
  const r = dedupe(items.filter((i) => !['blocked', 'unreadable'].includes(i.fetchState)), { now: NOW });
  assert.ok(r.drops.length >= 14);
  for (const d of r.drops) {
    assert.ok(d.scoreTerms && Array.isArray(d.scoreTerms.terms) && d.scoreTerms.terms.length);
    assert.ok(d.stats && 'chars' in d.stats);
    assert.ok('ledeSimHash' in d && d.cardPreview && Array.isArray(d.cardPreview.facts));
    assert.ok(d.scoreTerms.terms.every((t) => !('firstPos' in t) && !('count' in t)));
  }
  const keys = [];
  const walk = (o) => { if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) { keys.push(k); walk(v); } };
  walk(storableDecisions(runFilter({ items, goals: GOALS, now: NOW }).result));
  assert.ok(!keys.includes('lede') && !keys.includes('features') && !keys.includes('body') && !keys.includes('html'));
});

test('이미 본 소식: 전날 메인 고리만 seen_before, 당일 다시 거르기에서는 오탐 0', () => {
  const A = mk('it_a', '프로야구 올스타전 고척돔에서 열린다');
  const today = dayKeyOf(NOW);
  const seenYesterday = [{ hash: titleHash(A.title), dayKey: '2026-12-08' }];
  const r = dedupe([A], { now: NOW, seen: seenYesterday });
  assert.equal(r.drops[0].reasonCode, 'seen_before');
  assert.equal(r.drops[0].n, 1);
  assert.equal(dedupe([A], { now: NOW, seen: [{ hash: titleHash(A.title), dayKey: today }] }).keep.length, 1);
});

// ── 채점 ──
const stItem = (id, terms, signals = {}, extra = {}) => ({ itemId: id, title: extra.title || id, publishedAt: extra.pub ?? '2026-12-09T00:00:00Z', sourceKey: extra.source ?? 'src.test',
  scoreTerms: { terms: terms.map(([term, zones]) => ({ term, zones })), signals: { sentenceActionTerms: [], dateHit: null, has3Entities: false, ...signals }, stats: null, ledeSimHash: null } });

test('목표 0개는 NO_GOALS를 돌려주고 거르기를 시작하지 않는다', () => {
  assert.equal(score([stItem('it_1', [['구독', ['title']]])], { goals: [], now: NOW }).error, 'NO_GOALS');
  assert.equal(runFilter({ items: loadSet30().items, goals: [], now: NOW }).error, 'NO_GOALS');
});

test('G 관문: 다중 구역 합산(제목 2.0 + 첫 문단 1.2 + 본문 0.6), 제외 낱말 제목 ×0.2 · 본문 ×0.7', () => {
  const g = [GOALS[0]];
  const all = scoreSingle(stItem('it_1', [['구독', ['title', 'lede', 'body']]]), { goals: g, now: NOW });
  assert.equal(all.score.G, Math.round((1 - Math.exp(-(1.0 * 3.8) / 2.5)) * 1e9) / 1e9);
  const ex = normalizeGoals([{ text: '구독 전환 높이기', keywords: ['구독'], excludeTerms: ['코인'] }], { now: NOW }).goals;
  const t = scoreSingle(stItem('it_2', [['구독', ['title']], ['코인', ['title']]]), { goals: ex, now: NOW });
  const b = scoreSingle(stItem('it_3', [['구독', ['title']], ['코인', ['body']]]), { goals: ex, now: NOW });
  const base = scoreSingle(stItem('it_4', [['구독', ['title']]]), { goals: ex, now: NOW });
  assert.ok(Math.abs(t.score.G - base.score.G * 0.2) < 1e-6);
  assert.ok(Math.abs(b.score.G - base.score.G * 0.7) < 1e-6);
  assert.equal(scoreSingle(stItem('it_5', [['날씨', ['title']]]), { goals: g, now: NOW }).pre, 'off_goal');
});

test('문장 공출현: 같은 문장(마침표 구분)의 coTerms는 온전히, 쉼표만 다른 다른 문장은 절반', () => {
  const memoSame = '구독 전환 도구가 오늘 출시되었습니다. 다른 이야기도 있습니다.';
  const memoSplit = '오늘 새 도구가 출시되었습니다. 구독 전환 이야기는 따로 있습니다.';
  const fa = extractFeatures({ text: memoSame + ' '.repeat(1) + '덧붙인 문장으로 길이를 채웁니다 '.repeat(6), kind: 'text', thirdParty: false, now: NOW });
  const fb = extractFeatures({ text: memoSplit + ' '.repeat(1) + '덧붙인 문장으로 길이를 채웁니다 '.repeat(6), kind: 'text', thirdParty: false, now: NOW });
  const comma = extractFeatures({ text: '구독 전환, 새 도구 출시 소식입니다. ' + '덧붙인 문장으로 길이를 채웁니다 '.repeat(6), kind: 'text', thirdParty: false, now: NOW });
  const g = [GOALS[0]];
  const A = (f) => scoreSingle({ itemId: 'it_x', title: 'x', scoreTerms: toScoreTerms(f.features) }, { goals: g, now: NOW }).score.A;
  assert.ok(A(fa) > A(fb));
  assert.ok(A(comma) >= A(fa) - 1e-9, '쉼표는 문장을 나누지 않는다');
  assert.ok(fa.features.signals.sentenceActionTerms.every((s) => s.coTerms.length <= 32));
});

test('위험 바닥선: risk && G_base ≥ 0.40 && U ≥ 0.70이면 학습 음수(출처 편향 · 조합 감점 · 낮아진 가중)를 쓰지 않는다', () => {
  const g = GOALS[0];
  const fb = [];
  for (let d = 1; d <= 3; d += 1) fb.push({ eventId: `ev_${d}`, ts: NOW - d * DAY, dayKey: dayKeyOf(NOW - d * DAY), kind: 'discard', applied: true, reverted: false, itemId: `it_old${d}`, goalId: 'g1', goalVersion: g.goalVersion, sourceKey: 'src.test', terms: ['구독', '전환', '결제'], cardKind: 'risk' });
  const profile = { feedback: fb };
  const risky = stItem('it_r', [['구독', ['title']], ['전환', ['title']]], { sentenceActionTerms: [{ kind: 'risk', coTerms: ['구독'] }], dateHit: { iso: '2026-12-11', daysDiff: 2, kind: 'effective' } });
  const r = scoreSingle(risky, { goals: [g], profile, now: NOW });
  assert.equal(r.kind, 'risk');
  assert.ok(r.riskFloor);
  assert.equal(r.score.G, r.score.G_base);
  assert.ok(r.parts.b >= 0 && r.parts.p === 0);
  const opp = stItem('it_o', [['구독', ['title']], ['전환', ['title']]], { sentenceActionTerms: [{ kind: 'opportunity', coTerms: ['구독'] }], dateHit: { iso: '2026-12-11', daysDiff: 2, kind: 'deadline' } });
  const o = scoreSingle(opp, { goals: [g], profile, now: NOW });
  assert.ok(!o.riskFloor && o.score.G < o.score.G_base && o.parts.b < 0);
});

test('사건 로그: 내용 해시 goalVersion, 목표를 되돌리면 옛 사건이 다시 산다', () => {
  const g = GOALS[0];
  let p = applyFeedback({}, { kind: 'useful', itemId: 'it_1', goalId: 'g1', sourceKey: 's.test', terms: ['구독'] }, { now: NOW, goals: [g] }).profile;
  const w = (goal) => replayProfile(p, [goal], NOW).goals.g1.terms.get('구독').weight;
  assert.equal(w(g), 1.04);
  const edited = normalizeGoal({ ...g, text: '솔리오 구독 전환 크게 높이기' }, { now: NOW + 1000 }).goal;
  assert.notEqual(edited.goalVersion, g.goalVersion);
  assert.equal(w(edited), 1.0);
  const back = normalizeGoal({ text: g.text, keywords: g.keywords, excludeTerms: g.excludeTerms }, { now: NOW + 2000 }).goal;
  assert.equal(back.goalVersion, g.goalVersion);
  assert.equal(w(back), 1.04);
  assert.equal(goalVersionOf({ text: 'A', keywords: ['b', 'a'] }), goalVersionOf({ text: 'a', keywords: ['a', 'b'] }));
});

test('rate_capped: 하루 0.80을 넘는 사건은 applied: false로 영구 고정, 어떤 차례로 되돌려도 오차 0', () => {
  const g = GOALS[0];
  const ev = (id, kind, terms) => ({ kind, itemId: id, goalId: 'g1', sourceKey: null, terms });
  let p = {};
  p = applyFeedback(p, ev('it_1', 'rescue', ['구독', '전환', '결제']), { now: NOW, goals: [g] }).profile;
  p = applyFeedback(p, ev('it_2', 'rescue', ['구독', '전환', '결제']), { now: NOW + 1, goals: [g] }).profile;
  const third = applyFeedback(p, ev('it_3', 'useful', ['구독', '전환', '결제']), { now: NOW + 2, goals: [g] });
  assert.equal(third.applied, false);
  assert.equal(third.skipReason, 'rate_capped');
  p = third.profile;
  const weights = (pp) => [...replayProfile(pp, [g], NOW + 10).goals.g1.terms.entries()].map(([t, x]) => `${t}=${x.weight}`).join(',');
  const a = revertFeedback(revertFeedback(p, { itemId: 'it_1', kind: 'rescue', dayKey: dayKeyOf(NOW) }).profile, { itemId: 'it_2', kind: 'rescue', dayKey: dayKeyOf(NOW) }).profile;
  const b = revertFeedback(revertFeedback(p, { itemId: 'it_2', kind: 'rescue', dayKey: dayKeyOf(NOW) }).profile, { itemId: 'it_1', kind: 'rescue', dayKey: dayKeyOf(NOW) }).profile;
  assert.equal(weights(a), weights(b));
  assert.equal(weights(a), weights({}));
  assert.equal(a.feedback.find((e) => e.itemId === 'it_3').applied, false, '건너뛴 사건은 소급 적용되지 않는다');
  // 하한: 선언 낱말은 0.5 밑으로 내려가지 않는다
  let q = {};
  for (let d = 0; d < 12; d += 1) q = applyFeedback(q, ev(`it_d${d}`, 'discard', ['구독']), { now: NOW + d * DAY, goals: [g] }).profile;
  assert.equal(replayProfile(q, [g], NOW + 12 * DAY).goals.g1.terms.get('구독').weight, 0.5);
});

test('전용 예외 50개 · 분리 쌍 200쌍 배열은 일반 피드백 500건을 넘어도 살아 있다', () => {
  const g = GOALS[0];
  let p = applyFeedback({}, { kind: 'rescue', itemId: 'it_pr', goalId: 'g1', sourceKey: 'ads.test', terms: [], newTerms: [], prevDecision: 'promo_lowq', ruleIds: ['PR_DISCLOSURE'] }, { now: NOW, goals: [g] }).profile;
  p = applyFeedback(p, { kind: 'rescue', itemId: 'it_dp', goalId: 'g1', sourceKey: 'a.test', terms: [], prevDecision: 'duplicate', pairKey: 'it_dp|it_rep' }, { now: NOW + 1, goals: [g] }).profile;
  for (let i = 0; i < 520; i += 1) p = applyFeedback(p, { kind: 'useful', itemId: `it_u${i}`, goalId: 'g2', sourceKey: null, terms: [] }, { now: NOW + 10 + i, goals: GOALS }).profile;
  assert.equal(p.feedback.length, 500);
  assert.equal(p.ruleExceptions.length, 1);
  assert.equal(p.rescuedPairs.length, 1);
  const ad = mk('it_ad2', '광고 표시가 있는 글', { source: 'ads.test' }); ad.scoreTerms.stats.promoFlags.inTitle = true;
  const r = dedupe([ad], { now: NOW, profile: p });
  assert.equal(r.keep.length, 1, '살린 (출처, ruleId)는 hard 대신 soft');
  assert.equal(r.penalties.it_ad2.soft, 0.15);
});

test('결정적 지수 감쇠: 학습 낱말 0.20 → 30일 0.10 → 31일 삭제, 재생할 때마다 중복 감쇠 없음', () => {
  const g = GOALS[0];
  const p = applyFeedback({}, { kind: 'rescue', itemId: 'it_1', goalId: 'g1', sourceKey: null, terms: [], newTerms: ['올스타전', '고척돔'] }, { now: NOW, goals: [g] }).profile;
  const at = (dt) => replayProfile(p, [g], NOW + dt).goals.g1.terms.get('올스타전')?.weight;
  assert.equal(at(0), 0.2);
  assert.equal(at(0), 0.2);
  assert.equal(at(30 * DAY), 0.1);
  assert.equal(at(31 * DAY), undefined);
});

test('p_조합 −0.10은 같은 출처 · 종류를 서로 다른 날 3번 버렸을 때 b_출처와 따로 붙는다', () => {
  const g = GOALS[0];
  let p = {};
  for (let d = 0; d < 3; d += 1) p = applyFeedback(p, { kind: 'discard', itemId: `it_${d}`, goalId: 'g1', sourceKey: 'same.test', terms: ['결제'], cardKind: 'opportunity' }, { now: NOW - (3 - d) * DAY, goals: [g] }).profile;
  const m = replayProfile(p, [g], NOW);
  assert.equal(m.combo['same.test|opportunity'], -0.1);
  assert.ok(m.sourceBias['same.test'] < 0 && m.sourceBias['same.test'] >= -0.1);
  const two = replayProfile({ feedback: p.feedback.slice(0, 2) }, [g], NOW);
  assert.equal(two.combo['same.test|opportunity'], undefined);
});

test('대량 버림 가드: 목표 메인 카드를 2일 연속 전부 버리면 음수 학습 정지, 유용함 · 목표 고침 · 7일로 해제', () => {
  const g = { ...GOALS[0], updatedAt: new Date(NOW - 10 * DAY).toISOString() };
  const d1 = NOW - 2 * DAY, d2 = NOW - DAY;
  let p = { mainLog: [{ dayKey: dayKeyOf(d1), goalId: 'g1', count: 1 }, { dayKey: dayKeyOf(d2), goalId: 'g1', count: 1 }] };
  p = applyFeedback(p, { kind: 'discard', itemId: 'it_1', goalId: 'g1', terms: ['구독'] }, { now: d1, goals: [g] }).profile;
  p = applyFeedback(p, { kind: 'discard', itemId: 'it_2', goalId: 'g1', terms: ['구독'] }, { now: d2, goals: [g] }).profile;
  assert.equal(massDiscardState(p, [g], NOW).g1.frozen, true);
  assert.equal(massDiscardState(p, [{ ...GOALS[1], updatedAt: g.updatedAt }], NOW).g2.frozen, false);
  const before = replayProfile(p, [g], NOW).goals.g1.terms.get('구독').weight;
  const p3 = applyFeedback(p, { kind: 'discard', itemId: 'it_3', goalId: 'g1', terms: ['구독'] }, { now: NOW, goals: [g] }).profile;
  assert.equal(replayProfile(p3, [g], NOW).goals.g1.terms.get('구독').weight, before, '정지 중 음수 학습 0');
  const u = applyFeedback(p3, { kind: 'useful', itemId: 'it_4', goalId: 'g1', terms: [] }, { now: NOW + 1000, goals: [g] }).profile;
  assert.equal(massDiscardState(u, [g], NOW + 2000).g1.frozen, false);
  assert.equal(massDiscardState(p, [{ ...g, updatedAt: new Date(NOW).toISOString() }], NOW + 1).g1.frozen, false);
  assert.equal(massDiscardState(p, [g], d2 + 8 * DAY).g1.frozen, false);
});

test('피드백 순서(유용함 0.12 → 버리기 0.24 → 신규 2낱말 살리기 0.40 = 0.76)와 이튿날 살린 종류가 G ≥ 0.20을 넘는다', () => {
  const { items } = loadSet30();
  const r = runFilter({ items, goals: GOALS, now: NOW });
  let state = r.result, profile = {};
  const [c1, , c3] = state.main;
  let x = markUseful(state, c1.itemId, { goals: GOALS, profile, now: NOW }); state = x.state; profile = x.profile;
  assert.ok(x.applied);
  x = discardCard(state, c3.itemId, { goals: GOALS, profile, now: NOW + 1 }); state = x.state; profile = x.profile;
  assert.ok(x.applied);
  assert.equal(state.main.length, 2, '버린 빈자리는 기존 버림함에서 채우지 않는다');
  const off = state.drawer.off_goal.find((d) => d.reasonCode === 'off_goal' && /올스타전/.test(d.title));
  const ask = rescue(state, off.itemId, { goals: GOALS, profile, now: NOW + 2 });
  assert.equal(ask.needGoalChoice, true);
  x = rescue(state, off.itemId, { goals: GOALS, profile, now: NOW + 2, targetGoalId: 'g1' }); state = x.state; profile = x.profile;
  assert.equal(x.event.applied, true);
  assert.equal(x.event.newTerms.length, 2);
  const used = profile.feedback.filter((e) => e.applied && !e.reverted).reduce((n, e) => n + (e.kind === 'useful' ? 0.04 * e.terms.length : e.kind === 'discard' ? 0.08 * e.terms.length : 0.12 * e.terms.length + 0.2 * (e.newTerms || []).length), 0);
  assert.ok(used <= SCORE.DAY_CAP + 1e-9);
  const tomorrow = NOW + DAY;
  const next = extractFeatures({ html: FX.items.find((f) => f.id === 'B1').html.replace(/2026-12-09/g, '2026-12-10').replace('프로야구 올스타전 12월 14일 고척돔에서 열린다', '프로야구 올스타전 고척돔 팬 투표 결과'), kind: 'url', now: tomorrow });
  const s = scoreSingle({ itemId: 'it_next', title: next.title, publishedAt: next.publishedAt, sourceKey: 'sports9.test', scoreTerms: toScoreTerms(next.features) }, { goals: GOALS, profile, now: tomorrow });
  assert.ok(s.perGoal.g1 >= 0.2, `G=${s.perGoal.g1}`);
});

// ── 상한과 버림함 ──
/**
 * [GC14] 제품의 checkPartition을 쓰지 않는 독립 집합 분할 검사.
 * - result.main과 result.drawer의 모든 칸(묶음 이름을 제품 상수에서 가져오지 않고 객체에 있는 그대로)을 훑어 각 입력 itemId가 정확히 1번 나오는지
 * - 입력에 없는 itemId 0개, 메인 ≤ 3, 출처(sourceKey null 제외)당 메인 ≤ 2, 오늘 user_discard 항목의 메인 0건
 * - decisions 표와 실제 배치가 일치(메인 칸의 decision === 'main', 버림 칸 이름 === decision)
 */
function independentPartition(result, items, prev = {}) {
  const problems = [];
  const where = new Map();
  const put = (id, slot) => { if (!where.has(id)) where.set(id, []); where.get(id).push(slot); };
  for (const d of result.main) put(d.itemId, 'main');
  for (const [slot, list] of Object.entries(result.drawer)) for (const d of list) put(d.itemId, slot);
  const ids = items.map((x) => x.itemId);
  const want = new Set(ids);
  for (const id of ids) {
    const n = (where.get(id) || []).length;
    if (n !== 1) problems.push(`${id}:${n}회`);
  }
  for (const id of where.keys()) if (!want.has(id)) problems.push(`${id}:입력에 없음`);
  if (result.main.length > 3) problems.push(`main ${result.main.length}`);
  const per = {};
  for (const d of result.main) if (d.sourceKey != null) per[d.sourceKey] = (per[d.sourceKey] || 0) + 1;
  for (const [k, n] of Object.entries(per)) if (n > 2) problems.push(`source ${k}:${n}`);
  for (const d of result.main) if (prev[d.itemId]?.userAction === 'user_discard') problems.push(`${d.itemId}:user_discard 메인`);
  for (const d of result.main) if (result.decisions[d.itemId]?.decision !== 'main') problems.push(`${d.itemId}:메인 decision 불일치`);
  for (const [slot, list] of Object.entries(result.drawer)) for (const d of list) if (result.decisions[d.itemId]?.decision !== slot) problems.push(`${d.itemId}:${slot}≠${result.decisions[d.itemId]?.decision}`);
  if (Object.keys(result.decisions).length !== ids.length) problems.push(`decisions ${Object.keys(result.decisions).length}≠${ids.length}`);
  return { problems };
}

test('[GC14] 시드 고정 무작위 0~200건 1,000회: main ≤ 3, 출처당 2장(text 제외), pending 포함 집합 분할 불변식(제품 검사 + 독립 검사)', () => {
  // 독립 검사기 자체가 위반을 잡는지 먼저 확인한다(빈 검사 방지).
  const fake = { main: [{ itemId: 'x1', sourceKey: 's' }, { itemId: 'x2', sourceKey: 's' }, { itemId: 'x3', sourceKey: 's' }, { itemId: 'x4', sourceKey: null }], drawer: { over_cap: [{ itemId: 'x1' }] }, decisions: {} };
  const bad = independentPartition(fake, [{ itemId: 'x1' }, { itemId: 'x2' }, { itemId: 'x3' }, { itemId: 'x4' }, { itemId: 'x5' }], { x2: { userAction: 'user_discard' } }).problems.join(' ');
  for (const frag of ['x1:2회', 'x5:0회', 'main 4', 'source s:3', 'x2:user_discard 메인']) assert.ok(bad.includes(frag), frag);
  let totalChecked = 0;
  const rng = seeded(2026);
  const words = ['구독', '전환', '결제', '정책', '규제', '저작권', '투자', '리스크', '금리', '날씨', '야구', '감귤', '여행', '도서관', '빵집'];
  const sources = ['a.test', 'b.test', 'c.test', null];
  for (let run = 0; run < 1000; run += 1) {
    const n = Math.floor(rng() * 201);
    const items = [];
    const prev = {};
    for (let i = 0; i < n; i += 1) {
      const id = `it_${String(run).padStart(4, '0')}${String(i).padStart(8, '0')}`;
      const w = Array.from({ length: 3 }, () => words[Math.floor(rng() * words.length)]);
      const fs = rng();
      const fetchState = fs < 0.05 ? 'blocked' : fs < 0.1 ? 'unreadable' : fs < 0.14 ? 'pending' : 'ok';
      const it = mk(id, `${w.join(' ')} 소식 ${Math.floor(rng() * 50)}`, { source: sources[Math.floor(rng() * sources.length)], extra: { fetchState, reasonCode: fetchState === 'blocked' ? 'private_network' : fetchState === 'unreadable' ? 'fetch_failed' : null, kind: rng() < 0.1 ? 'text' : 'url' } });
      it.scoreTerms.terms = w.map((t) => ({ term: t, zones: rng() < 0.5 ? ['title'] : ['title', 'body'] }));
      it.scoreTerms.signals.sentenceActionTerms = rng() < 0.6 ? [{ kind: ['opportunity', 'risk', 'evidence'][Math.floor(rng() * 3)], coTerms: w }] : [];
      if (it.kind === 'text') it.sourceKey = null;
      items.push(it);
      const pr = rng();
      if (pr < 0.03) prev[id] = { dayKey: '2026-12-09', pinnedByUser: true, decision: 'main' };
      else if (pr < 0.06 && fetchState === 'ok') prev[id] = { dayKey: '2026-12-09', userAction: 'user_discard', decision: 'user_discard' };
      else if (pr < 0.09) prev[id] = { dayKey: '2026-12-09', decision: 'main', wasMainToday: true };
    }
    const r = runFilter({ items, goals: GOALS, now: NOW, prevDecisions: prev, goalsChanged: rng() < 0.3 });
    const c = checkPartition(r.result, items.map((x) => x.itemId));
    assert.ok(c.ok, `run ${run}: ${JSON.stringify(c)}`);
    const mine = independentPartition(r.result, items, prev);
    assert.deepEqual(mine.problems, [], `run ${run} 독립 검사`);
    assert.equal(c.ok, mine.problems.length === 0, '제품 checkPartition과 독립 검사가 같은 판정');
    totalChecked += items.length;
    assert.ok(r.result.main.length <= CAP.MAIN_CAP);
    for (const d of Object.values(r.result.decisions)) if (prev[d.itemId]?.userAction === 'user_discard') assert.equal(d.decision, 'user_discard');
  }
  assert.ok(totalChecked > 50000, `독립 검사한 항목 수 ${totalChecked}`);
});

test('직접 치운 글 살리기는 discard 사건을 reverted: true로 원복하고 가중치 급등 0', () => {
  const { items } = loadSet30();
  const r = runFilter({ items, goals: GOALS, now: NOW });
  const target = r.result.main[0];
  const before = replayProfile({}, GOALS, NOW).goals[target.goalId].terms;
  const x = discardCard(r.result, target.itemId, { goals: GOALS, profile: {}, now: NOW });
  const y = rescue(x.state, target.itemId, { goals: GOALS, profile: x.profile, now: NOW + 5 });
  assert.equal(y.event.reverted, true);
  assert.equal(y.profile.feedback.filter((e) => e.kind === 'rescue').length, 0);
  const after = replayProfile(y.profile, GOALS, NOW + 5).goals[target.goalId].terms;
  for (const [t, v] of before) assert.equal(after.get(t).weight, v.weight);
  assert.equal(y.state.decisions[target.itemId].decision, 'main');
  assert.equal(y.state.decisions[target.itemId].pinnedByUser, true);
});

test('3 · 4묶음 살리기는 저장된 scoreTerms로 단건 채점 복원, pinnedByUser는 다시 거르기에서도 유지', () => {
  const { items } = loadSet30();
  const r = runFilter({ items, goals: GOALS, now: NOW });
  const promo = r.result.drawer.promo_lowq.find((d) => d.reasonCode === 'promo_wire');
  const dis = discardCard(r.result, r.result.main[2].itemId, { goals: GOALS, profile: {}, now: NOW });
  const y = rescue(dis.state, promo.itemId, { goals: GOALS, profile: dis.profile, now: NOW + 1 });
  assert.equal(y.needChoice, false);
  const card = y.state.decisions[promo.itemId];
  assert.equal(card.decision, 'main');
  assert.ok(card.score && card.goalId === 'g1' && card.explain.goalTerms.length);
  assert.equal(y.profile.ruleExceptions[0].ruleId, 'PR_WIRE');
  const prev = {};
  for (const d of Object.values(y.state.decisions)) prev[d.itemId] = { ...d, dayKey: dayKeyOf(NOW) };
  const again = runFilter({ items, goals: GOALS, now: NOW + 10, prevDecisions: prev, profile: y.profile });
  assert.equal(again.result.decisions[promo.itemId].decision, 'main');
  assert.equal(again.result.decisions[r.result.main[2].itemId].decision, 'user_discard');
});

test('살리기 고르기: 메인 3장이면 needChoice(가장 낮은 카드 미리 고름), 교체된 카드는 swapped_by_rescue', () => {
  const { items } = loadSet30();
  const r = runFilter({ items, goals: GOALS, now: NOW });
  const a4 = r.result.drawer.over_cap[0];
  const ask = rescue(r.result, a4.itemId, { goals: GOALS, profile: {}, now: NOW });
  assert.equal(ask.needChoice, true);
  assert.equal(ask.candidates.length, 3);
  const lowest = [...r.result.main].sort((a, b) => a.score.S - b.score.S)[0].itemId;
  assert.equal(ask.preselect, lowest);
  const done = rescue(r.result, a4.itemId, { goals: GOALS, profile: {}, now: NOW, replaceCardId: lowest });
  assert.equal(done.state.decisions[lowest].reasonCode, 'swapped_by_rescue');
  assert.equal(done.state.main.length, 3);
  assert.equal(done.profile.feedback.filter((e) => e.kind === 'discard').length, 0, '밀려난 카드에는 부정 학습 0');
});

test('같은 출처 2장이 메인이면 세 번째 살리기는 그 두 장만 교체 후보(메인 2장이어도)', () => {
  const g = [GOALS[0]];
  const items = ['it_a1', 'it_a2', 'it_a3'].map((id, i) => {
    const it = mk(id, `구독 전환 소식 ${['가', '나', '다'][i]} 결제 도구 ${i}번`, { source: 'same.test' });
    it.scoreTerms.terms = [{ term: '구독', zones: ['title', 'body'] }, { term: '전환', zones: ['title'] }, { term: `고유${i}`, zones: ['title'] }];
    it.scoreTerms.signals.sentenceActionTerms = [{ kind: 'opportunity', coTerms: ['구독'] }];
    return it;
  });
  const r = runFilter({ items, goals: g, now: NOW });
  assert.equal(r.result.main.length, 2);
  const third = r.result.drawer.over_cap[0];
  assert.equal(third.reasonCode, 'over_cap_source');
  const ask = rescue(r.result, third.itemId, { goals: g, profile: {}, now: NOW });
  assert.equal(ask.needChoice, true);
  assert.equal(ask.reason, 'source');
  assert.deepEqual([...ask.candidates].sort(), r.result.main.map((m) => m.itemId).sort());
});

test('기존 카드는 새 후보가 0.10 넘게 높을 때만 바뀐다(흔들림 방지), 저장값 4장은 3장으로', () => {
  const g = [GOALS[0]];
  const base = (id, sc) => ({ itemId: id, item: mk(id, `제목 ${id}`, { source: `${id}.test` }), goalId: 'g1', kind: 'opportunity', pre: 'candidate', perGoal: { g1: 0.9 }, score: { S: sc, G: 0.9, G_base: 0.9, A: 0.5, U: 0.5, N: 1 }, explain: { goalTerms: [], actionTerms: [], topTerms: [], dateHit: null } });
  const today = dayKeyOf(NOW);
  const prev = { it_1: { dayKey: today, decision: 'main', wasMainToday: true }, it_2: { dayKey: today, decision: 'main', wasMainToday: true }, it_3: { dayKey: today, decision: 'main', wasMainToday: true } };
  const keep = select([base('it_1', 0.70), base('it_2', 0.65), base('it_3', 0.60), base('it_4', 0.69)], [], { now: NOW, prevDecisions: prev });
  assert.ok(keep.main.map((d) => d.itemId).includes('it_3'));
  const swap = select([base('it_1', 0.70), base('it_2', 0.65), base('it_3', 0.60), base('it_5', 0.75)], [], { now: NOW, prevDecisions: prev });
  assert.ok(swap.main.map((d) => d.itemId).includes('it_5'));
  assert.equal(swap.decisions.it_3.reasonCode, 'swapped_out');
  const stored = normalizeStoredMains(Object.fromEntries(['a', 'b', 'c', 'd'].map((k, i) => [`it_${k}`, { itemId: `it_${k}`, decision: 'main', reasonCode: 'kept', pinnedByUser: false, score: { S: 0.9 - i / 10, U: 0.5 } }])));
  assert.equal(Object.values(stored).filter((d) => d.decision === 'main').length, 3);
  assert.equal(stored.it_d.reasonCode, 'over_cap_score');
  const big = select([base('it_1', 0.9), base('it_2', 0.8), base('it_3', 0.7), base('it_4', 0.6)], [], { now: NOW, cap: 10 });
  assert.equal(big.main.length, 3, 'options.cap은 쓰지 않는다');
  assert.throws(() => { 'use strict'; CAP.MAIN_CAP = 5; });
});

test('새로고침 뒤 scoreTerms만으로 목표를 바꿔 다시 거르기: 본문이 있을 때와 점수 0오차', () => {
  const { items } = loadSet30();
  const newGoals = normalizeGoals([{ text: 'AI 영상 저작권 대응', keywords: ['저작권', '표시'] }, { text: '구독 결제 개선', keywords: ['결제', '구독'] }], { now: NOW }).goals;
  const live = runFilter({ items, goals: newGoals, now: NOW, goalsChanged: true });
  const reloaded = JSON.parse(JSON.stringify(items.map(({ lede, features, ...rest }) => rest)));
  const again = runFilter({ items: reloaded, goals: newGoals, now: NOW, goalsChanged: true });
  for (const [id, d] of Object.entries(live.result.decisions)) {
    assert.equal(again.result.decisions[id].decision, d.decision, id);
    assert.deepEqual(again.result.decisions[id].score, d.score, id);
  }
});

test('[GC11] 새로고침 재채점: storableDecisions → storage.save() → 새 저장소 open() · load() 실제 직렬화를 거쳐도 재채점 점수 0오차', async () => {
  const { items } = loadSet30();
  const today = dayKeyOf(NOW);
  const first = runFilter({ items, goals: GOALS, now: NOW });
  const decisions = storableDecisions(first.result);
  const ls = fakeLocal(), locks = fakeLocks();
  const s1 = createStorage({ localStorage: ls, locks, now: () => NOW, rng: seeded(21) });
  assert.ok((await s1.enablePersist()).ok);
  const saved = await s1.save((b) => ({ ...b, days: { ...b.days, [today]: { decisions } } }));
  assert.equal(saved.ok, true, JSON.stringify(saved));
  const raw = ls.getItem(bundleKey(s1.meta.subjectId));
  assert.equal(typeof raw, 'string');
  const keysDeep = (v, out = new Set()) => { if (Array.isArray(v)) v.forEach((x) => keysDeep(x, out)); else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { out.add(k); keysDeep(x, out); } return out; };
  const diskKeys = keysDeep(JSON.parse(raw));
  assert.ok(!diskKeys.has('lede') && !diskKeys.has('features'), '기기에 lede · features 칸 0개');
  // 새 저장소 인스턴스(새로고침)
  const s2 = createStorage({ localStorage: ls, locks: fakeLocks(), now: () => NOW, rng: seeded(22) });
  const opened = s2.open();
  assert.equal(opened.persistLocal, true);
  assert.equal(s2.meta.subjectId, s1.meta.subjectId);
  const restored = s2.load().days[today].decisions;
  assert.deepEqual(Object.keys(restored).sort(), Object.keys(decisions).sort());
  // 재채점: 목표를 바꿔 원본(본문 포함) 항목과, 저장소에서 되살린 결정(scoreTerms만)을 같은 채점기로 매긴다.
  const newGoals = normalizeGoals([{ text: 'AI 영상 저작권 대응', keywords: ['저작권', '표시'] }, { text: '구독 결제 개선', keywords: ['결제', '구독'] }], { now: NOW }).goals;
  let compared = 0;
  for (const it of items) {
    const d = restored[it.itemId];
    if (!d.scoreTerms) { assert.ok(['blocked', 'unreadable'].includes(d.decision), it.itemId); continue; }
    const fromLive = scoreSingle(it, { goals: newGoals, now: NOW });
    const fromDisk = scoreSingle({ itemId: d.itemId, title: d.title, publishedAt: d.publishedAt, sourceKey: d.sourceKey, scoreTerms: d.scoreTerms }, { goals: newGoals, now: NOW });
    assert.deepEqual(fromDisk.score, fromLive.score, it.itemId);
    assert.deepEqual(fromDisk.perGoal, fromLive.perGoal, it.itemId);
    assert.equal(fromDisk.goalId, fromLive.goalId, it.itemId);
    assert.equal(fromDisk.kind, fromLive.kind, it.itemId);
    compared += 1;
  }
  assert.equal(compared, 28, '읽힌 28건 모두 비교');
  // 거르기 전체로도: 되살린 결정에서 만든 항목으로 다시 거르면 같은 항목의 점수가 같다.
  const reItems = Object.values(restored).filter((d) => d.scoreTerms).map((d) => ({ itemId: d.itemId, kind: d.itemKind, title: d.title, siteName: d.siteName, url: d.url, displayUrl: d.displayUrl, publishedAt: d.publishedAt, sourceKey: d.sourceKey, sensitivity: d.sensitivity, thirdParty: d.thirdParty, urlVerdict: d.urlVerdict, fetchState: d.fetchState, dayKey: d.dayKey, enteredAt: d.enteredAt, scoreTerms: d.scoreTerms, cardPreview: d.cardPreview }));
  const liveAll = runFilter({ items: items.filter((it) => reItems.some((x) => x.itemId === it.itemId)), goals: newGoals, now: NOW, goalsChanged: true });
  const again = runFilter({ items: reItems, goals: newGoals, now: NOW, goalsChanged: true });
  for (const [id, d] of Object.entries(again.result.decisions)) if (d.score && liveAll.result.decisions[id].score) assert.deepEqual(d.score, liveAll.result.decisions[id].score, id);
});

test('메인 노출 고리: seenEntriesOf는 해시와 날짜만 담는다', () => {
  const r = runFilter({ items: loadSet30().items, goals: GOALS, now: NOW });
  const seen = seenEntriesOf(r.result, dayKeyOf(NOW));
  assert.equal(seen.length, 3);
  assert.ok(seen.every((s) => Object.keys(s).sort().join() === 'dayKey,hash' && /^[0-9a-f]{16}$/.test(s.hash)));
});

// ── 카드 · 대본 · 다듬기 ──
test('카드 4줄: 외부 단문 · 유튜브 · nosnippet · thirdParty 단문 text는 사실 0줄, 직접 메모 80~249자는 요약 유지, why ≤ 90자, none 종류', () => {
  const memo = '다음 주 화요일 12월 15일까지 결제 화면 시안 2종을 만들고 구독 전환 수치를 비교한다. 팀 회의는 수요일에 열고 결과는 금요일 오전에 함께 정리해 모두에게 공유한다. 반응이 좋으면 다음 달부터 바로 적용한다.';
  const mine = textItem(memo, { mine: true, now: NOW });
  const theirs = textItem(memo, { mine: false, now: NOW });
  assert.ok(mine.features.factSentences.length >= 1);
  assert.equal(theirs.features.factSentences.length, 0);
  assert.equal(theirs.lede, '');
  const yt = extractFeatures({ kind: 'youtube', meta: { title: '구독 전환 강의', siteName: '채널' }, now: NOW });
  assert.equal(yt.features.factSentences.length, 0);
  const d = { itemId: 'it_000000000001', title: '구독 전환 강의', siteName: '채널', url: 'https://www.youtube.com/watch?v=abc', itemKind: 'youtube', kind: 'none', goalId: 'g1', explain: { dateHit: null }, cardPreview: { kind: 'none', facts: [] } };
  const card = buildCard(d, { goals: GOALS });
  assert.equal(card.facts.length, 0);
  assert.equal(card.noFactsLine, '출처 원문에서 자세한 내용을 확인해 주세요.');
  assert.equal(card.why, '솔리오 구독 전환 높이기와 관련해 참고할 만한 소식입니다.');
  const longGoal = normalizeGoals([{ text: '아주 길게 적은 목표 이름으로 카드 왜 줄 길이 상한을 시험합니다', keywords: [] }], { now: NOW }).goals;
  const c2 = buildCard({ ...d, kind: 'opportunity', explain: { dateHit: { iso: '2026-12-12', daysDiff: 3, kind: 'deadline' } } }, { goals: longGoal });
  assert.ok(c2.why.length <= 90);
  const tcard = buildCard({ ...d, itemKind: 'text', url: null }, { goals: GOALS });
  assert.equal(tcard.noFactsLine, '직접 붙여 넣은 글입니다.');
});

test('[GC9 · C8] nosnippet · 유료 장벽(WebPage) · 250자 미만 외부 본문은 lede · ledeSimHash · 사실 · 본문 날짜 · 본문 낱말 0', () => {
  const BODY_WORD = '쿼카물류센터';
  const DESC_WORD = '펭귄요약문';
  const longBody = `<p>${BODY_WORD}가 새 결제 연동을 공개했다. 신청은 12월 10일까지 받는다고 밝혔다.</p><p>${'관계자는 순서대로 안내할 계획이라고 말했다. 참가 단체 14곳이 다시 모이기로 했다. '.repeat(6)}</p>`;
  const shortBody = `<p>${BODY_WORD}가 결제 연동을 공개했다. 신청은 12월 10일까지 받는다.</p>`;
  const page = ({ head = '', body = longBody }) => `<!doctype html><html><head><title>알림 페이지</title><meta property="og:title" content="결제 연동 안내"><meta property="og:description" content="${DESC_WORD} 설명 12월 10일까지 신청"><meta name="description" content="${DESC_WORD} 메타 설명 12월 10일까지"><meta property="og:site_name" content="테스트 뉴스">${head}</head><body><article>${body}</article></body></html>`;
  const ROBOTS = '<meta name="robots" content="index,follow"><meta name="robots" content="nosnippet">';
  const PAYWALL = '<script type="application/ld+json">{"@context":"https://schema.org","@type":"WebPage","isAccessibleForFree":false,"name":"결제 연동 안내"}</script>';
  // 대조군: 막는 조건이 없으면 같은 본문이 실제로 쓰인다(빈 검사 방지).
  const ctl = extractFeatures({ html: page({}), kind: 'url', now: NOW });
  assert.equal(ctl.bodyUsed, true);
  assert.ok(ctl.lede.length > 0);
  assert.ok(ctl.features.ledeSimHash);
  assert.ok(ctl.features.signals.dateHit, '대조군은 본문 날짜를 잡는다');
  assert.ok(ctl.features.terms.some((t) => t.term.includes('쿼카')));
  const variants = {
    all: page({ head: ROBOTS + PAYWALL, body: shortBody }),
    nosnippet: page({ head: ROBOTS }),
    paywall: page({ head: PAYWALL }),
    short: page({ body: shortBody }),
  };
  for (const [name, html] of Object.entries(variants)) {
    const x = extractFeatures({ html, kind: 'url', now: NOW });
    assert.equal(x.bodyUsed, false, name);
    assert.equal(x.lede, '', `${name} lede === ''`);
    assert.equal(x.features.ledeSimHash, null, `${name} ledeSimHash 비어 있음`);
    assert.deepEqual(x.features.factSentences, [], `${name} factSentences: []`);
    // 제품은 날짜를 못 찾으면 dateHit: null을 쓴다(스펙의 false 대신). 본문 · 설명 날짜를 잡지 않았다는 뜻으로 null 또는 false만 허용한다.
    assert.ok(x.features.signals.dateHit === null || x.features.signals.dateHit === false, `${name} dateHit 없음: ${JSON.stringify(x.features.signals.dateHit)}`);
    assert.ok(!x.features.signals.dateHit, `${name} dateHit 거짓`);
    const termText = JSON.stringify(x.features.terms);
    for (const w of ['쿼카', '물류', '센터', '펭귄', '요약문', '12월', '10일', '14곳', '관계자']) assert.ok(!termText.includes(w), `${name}: 본문 · 설명 전용 낱말 ${w} 0건`);
    assert.equal(x.features.terms.filter((t) => t.zones.some((z) => z !== 'title')).length, 0, `${name}: 제목 밖 구역 낱말 0건`);
    const json = JSON.stringify(x);
    assert.ok(!json.includes(BODY_WORD) && !json.includes(DESC_WORD), `${name}: 본문 · 설명 문장 0바이트`);
    assert.equal(x.title, '결제 연동 안내');
    if (name === 'all' || name === 'nosnippet') assert.equal(x.features.stats.nosnippet, true, `${name} 복수 robots 태그의 nosnippet`);
    if (name === 'all' || name === 'paywall') assert.equal(x.features.stats.isAccessibleForFree, false, `${name} WebPage 유료 장벽`);
  }
});

test('로컬 사실 문장의 고위험 조언(매수 · 복용 · 처방 · 소송 단정)은 빠진다', () => {
  const d = { itemId: 'it_000000000002', title: 't', siteName: 's', url: 'https://a.example.com', itemKind: 'url', kind: 'evidence', goalId: 'g3', explain: { dateHit: null }, cardPreview: { kind: 'evidence', facts: ['지금 바로 매수하세요.', '이 약을 하루 두 번 복용하세요.', '이번 소송은 승소가 확실합니다.', '응답자 38%가 분산을 늘렸다.'] } };
  const c = buildCard(d, { goals: GOALS });
  assert.deepEqual(c.facts, ['응답자 38%가 분산을 늘렸다.']);
  const x = extractFeatures({ text: `지금 바로 매수하세요 1번. ${'금리 상승기 투자 리스크를 정리한 메모입니다 2026년 12월 기준. '.repeat(6)}`, kind: 'text', thirdParty: false, now: NOW });
  assert.ok(x.features.factSentences.every((f) => !/매수하세요/.test(f)));
});

test('3분 대본: N = D + K, 최대 1,000음절 · 182초, 사실 0줄 섞이면 하한 없이 짧게, K=0이면 없음', () => {
  const r = runFilter({ items: loadSet30().items, goals: GOALS, now: NOW });
  const s = r.script;
  assert.equal(s.segments[0].text, `오늘 들어온 ${r.result.stats.N}건 가운데 3건만 골랐습니다.`);
  assert.equal(s.segments.at(-1).text, `나머지 ${r.result.stats.D}건은 걸러 낸 목록에 있습니다.`);
  assert.ok(s.totalSyllables <= 1000 && s.estSec <= 182);
  const fat = r.cards.map((c) => ({ ...c, title: '가'.repeat(150), facts: ['나'.repeat(60), '다'.repeat(60)] }));
  const f = buildScript({ cards: fat, N: 28, D: 25, dayKey: '2026-12-09' });
  assert.ok(f.totalSyllables <= 1000, String(f.totalSyllables));
  assert.ok(f.segments.filter((x) => x.kind === 'item').every((x) => x.syllables <= BRIEF.BLOCK_SYL));
  const thin = buildScript({ cards: r.cards.map((c) => ({ ...c, facts: [] })), N: 28, D: 25 });
  assert.ok(thin.totalSyllables < s.totalSyllables);
  assert.equal(buildScript({ cards: [], N: 5, D: 5 }), null);
  assert.throws(() => buildScript({ cards: r.cards, N: 10, D: 3 }));
  assert.equal(syllables('AI 영상 15억'), 1 + 2 + 2 + 1);
});

test('다듬기 꾸러미: idempotencyKey, URL 미포함, 카드당 450자 · 합계 1,350자, 카드별 고유 넌스, 민감 · 제3자 제외', () => {
  const r = runFilter({ items: loadSet30().items, goals: GOALS, now: NOW });
  const cards = r.cards.map((c, i) => ({ ...c, title: `${c.title} 담당 010-1234-567${i} 문의`.replace(/010-1234-567\d/, '[연락처 1]'), facts: [...c.facts, '가'.repeat(60)] }));
  cards[2] = { ...cards[2], thirdParty: true };
  const { payload, skipped, restore } = buildRefinePayload({ cards, goals: GOALS, rng: seeded(9) });
  assert.match(payload.idempotencyKey, /^rf_[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(payload.cards.length, 2);
  assert.deepEqual(skipped, [{ cardId: cards[2].cardId, code: 'SENSITIVE_BLOCKED' }]);
  const json = JSON.stringify(payload);
  assert.ok(!/https?:\/\//.test(json) && !/"url"|"sourceUrl"/.test(json));
  for (const c of payload.cards) assert.ok(c.goalName.length + c.title.length + c.siteName.length + c.facts.join('').length <= 450);
  const nonces = payload.cards.map((c) => /⟪PII_([0-9a-f]{8}):phone:1⟫/.exec(c.title)?.[1]);
  assert.ok(nonces[0] && nonces[1] && nonces[0] !== nonces[1]);
  assert.ok(Object.keys(restore).length === 2);
});

test('Fact-Lock: 목표 이름 · 수치 · 방향(연장↔단축) · 타 카드 넌스 · 고위험 · 금지 기호를 거절하고 영한 단위는 정규화', () => {
  const sent = { sid: 'cd_1', kind: 'opportunity', goalName: '솔리오 구독 전환 높이기', title: '신청 기간 12일→20일 연장, 시장 규모 1.5 billion', siteName: 'Example News', facts: ['신청 기간이 12일에서 20일로 연장되었습니다.'], sensitivity: 'daily_taste', thirdParty: false };
  const ok = { sid: 'cd_1', why: '솔리오 구독 전환 높이기에 바로 쓸 수 있는 소식입니다.', facts: ['신청 기간이 12일에서 20일로 연장되었고 시장 규모는 15억입니다.'] };
  assert.deepEqual(factLockCard(sent, ok), { ok: true, reason: null });
  assert.equal(factLockCard(sent, { ...ok, why: '구독에 바로 쓸 수 있는 소식입니다.' }).reason, 'goal_name');
  assert.equal(factLockCard(sent, { ...ok, facts: ['신청 기간이 20일에서 12일로 단축되었습니다.'] }).reason, 'direction');
  assert.equal(factLockCard(sent, { ...ok, facts: ['신청은 30일까지입니다.'] }).reason, 'number');
  assert.equal(factLockCard(sent, { ...ok, facts: ['지금 바로 매수하세요.'] }).reason, 'high_risk');
  assert.equal(factLockCard(sent, { ...ok, facts: ['좋은 소식입니다!'] }).reason, 'copy_rule');
  assert.equal(factLockCard(sent, { ...ok, facts: ['Google 발표입니다.'] }).reason, 'proper_noun');
  const a = { ...sent, sid: 'cd_a', title: '담당 ⟪PII_aaaaaaaa:phone:1⟫ 안내' };
  const b = { ...sent, sid: 'cd_b', title: '담당 ⟪PII_bbbbbbbb:phone:1⟫ 안내' };
  const v = verifyRefined({ cards: [a, b] }, { cards: [{ sid: 'cd_a', why: ok.why, facts: ['담당 ⟪PII_bbbbbbbb:phone:1⟫ 안내'] }, { sid: 'cd_b', why: ok.why, facts: ['담당 ⟪PII_bbbbbbbb:phone:1⟫ 안내'] }], bridges: ['다음 소식입니다.', '2027년에도 이어집니다.'] });
  assert.equal(v.cards.cd_a.reason, 'foreign_nonce');
  assert.equal(v.cards.cd_b.ok, true);
  assert.deepEqual(v.bridges, ['다음 소식입니다.']);
  assert.equal(checkBridge('Apple 소식으로 넘어갑니다.').ok, false);
  const merged = mergeRefined([{ cardId: 'cd_a', why: 'local', facts: [] }, { cardId: 'cd_b', why: 'local', facts: [] }], v, { cd_b: { table: { '⟪PII_bbbbbbbb:phone:1⟫': '[연락처 1]' } } });
  assert.equal(merged[0].factLock, 'reverted');
  assert.equal(merged[0].why, 'local');
  assert.equal(merged[1].facts[0], '담당 [연락처 1] 안내');
  assert.equal(merged[1].composedBy, 'refined');
});

// ── 출구 ──
/**
 * 가짜 메타 · API 서버(fetchImpl). 정해진 오리진 + 경로(/filter/meta-token, /filter/meta, 허용 시 /filter/refine)만 handler로 넘기고,
 * 그 밖의 경로는 404를 돌려준다(stray에 기록). calls[i] = { url, path, init }
 */
function fakeFetch(handler, { refine = false } = {}) {
  const calls = [];
  const stray = [];
  const routes = new Set([`${EGRESS.META_BASE}/filter/meta-token`, `${EGRESS.META_BASE}/filter/meta`, ...(refine ? [`${EGRESS.API_BASE}/filter/refine`] : [])]);
  const f = async (url, init) => {
    let path = null;
    try { const u = new URL(url); path = u.pathname; if (!routes.has(`${u.origin}${u.pathname}`) || u.search) path = null; } catch { path = null; }
    calls.push({ url, path, init });
    if (!path) { stray.push(url); return { ok: false, status: 404, headers: { get: () => null }, json: async () => ({ code: 'NOT_FOUND' }) }; }
    const r = await handler(url, init, calls.length);
    return { ok: r.status === 200, status: r.status, headers: { get: (k) => (r.headers || {})[k] ?? null }, json: async () => r.body };
  };
  f.calls = calls;
  f.stray = stray;
  f.metaCalls = () => calls.filter((c) => c.path === '/filter/meta');
  return f;
}
/** [GC7] 경로 · 인증 엄격 검사: 모르는 경로 0회, /filter/meta 1회 이상, 모든 /filter/meta에 Bearer 토큰 */
function assertStrictMeta(f, token, label = '') {
  assert.deepEqual(f.stray, [], `${label} 정해진 경로 밖 요청 0회`);
  const metas = f.metaCalls();
  assert.ok(metas.length >= 1, `${label} /filter/meta 1회 이상`);
  for (const c of metas) {
    assert.match(String(c.init?.headers?.Authorization ?? ''), /^Bearer \S+$/, `${label} Authorization: Bearer 헤더`);
    if (token) assert.equal(c.init.headers.Authorization, `Bearer ${token}`);
    assert.equal(c.init.method, 'POST');
    assert.equal(c.init.credentials, 'omit');
  }
  for (const c of f.calls.filter((x) => x.path === '/filter/meta-token')) assert.equal(c.init?.headers?.Authorization, undefined, `${label} 토큰 발급 요청에는 Bearer 없음`);
}
const TOKEN_OK = { status: 200, body: { token: 't', expiresAt: new Date(NOW + DAY).toISOString() } };
const metaItem = (i, host) => ({ itemId: `it_${String(i).padStart(12, '0')}`, kind: 'url', fetchState: 'pending', fetchUrl: `https://${host}/n/${i}`, sensitivity: 'daily_taste', thirdParty: false });

test('[GC7] 출구: 같은 호스트를 흩은 5건 소배치, 쿠키 없음(credentials: omit), sensitive_raw · thirdParty 0건, 경로 · Bearer 엄격', async () => {
  const items = [...Array.from({ length: 8 }, (_, i) => metaItem(i, 'n.news.naver.com')), metaItem(20, 'a.test'), metaItem(21, 'b.test')];
  const b = planBatches(items);
  assert.equal(b.length, 2);
  assert.ok(b.every((x) => x.length <= 5));
  assert.ok(new Set(b[0].map((x) => new URL(x.fetchUrl).hostname)).size >= 3);
  const f = fakeFetch((url, init) => (url.endsWith('meta-token') ? TOKEN_OK : { status: 200, body: { results: JSON.parse(init.body).urls.map((u) => ({ url: u, fetchState: 'ok', title: 'x' })) } }));
  const e = createEgress({ fetchImpl: f, now: () => NOW, sleep: async () => {}, getGeneration: () => ({ subjectId: 'a-1', wipeEpoch: 0, dayKey: '2026-12-09' }) });
  const got = [];
  await e.fetchMeta([...items, { ...metaItem(30, 'c.test'), sensitivity: 'sensitive_raw' }, { ...metaItem(31, 'd.test'), thirdParty: true }], { onResult: (id) => got.push(id) });
  // 보낼 수 없는 pending 2건(sensitive_raw · thirdParty)도 외부 호출 없이 결과로 끝난다(pending에 묶이지 않음).
  assert.equal(got.length, 12);
  assert.ok(f.calls.every((c) => c.init.credentials === 'omit'));
  assertStrictMeta(f, 't');
  assert.equal(f.metaCalls().length, 2);
  const tokenCalls = f.calls.filter((c) => c.path === '/filter/meta-token').length;
  assert.ok(tokenCalls >= 1 && tokenCalls <= EGRESS.CONCURRENT_BATCHES, `토큰은 동시 배치 수 이하로만 받는다: ${tokenCalls}`);
  assert.ok(f.metaCalls().every((c) => !JSON.parse(c.init.body).urls.some((u) => /c\.test|d\.test/.test(u))));
  const r = await e.refine({ idempotencyKey: 'rf_x', cards: [{ sid: 'cd', sensitivity: 'sensitive_raw', thirdParty: false, facts: [] }] });
  assert.equal(r.code, 'EGRESS_BLOCKED');
  assert.equal(e.calls.refine, 0);
  // 가짜 서버 자체도 정해진 경로 밖이면 404를 준다(엄격 검사가 실제로 걸리는지 확인).
  const g = fakeFetch(() => TOKEN_OK);
  const stray = await g(`${EGRESS.META_BASE}/filter/other`, { headers: {} });
  assert.equal(stray.status, 404);
  assert.equal((await g('https://evil.test/filter/meta', { headers: {} })).status, 404);
  assert.throws(() => assertStrictMeta(g, null));
  // 다른 메타 호스트(metaBase)로 바꾸면 이 가짜 서버에서는 전부 404 → 읽기 실패로 끝나고 엄격 검사가 걸린다.
  const h = fakeFetch(() => TOKEN_OK);
  const e3 = createEgress({ fetchImpl: h, now: () => NOW, sleep: async () => {}, metaBase: 'https://wrong-meta.test', getGeneration: () => ({ subjectId: 'a', wipeEpoch: 0, dayKey: 'd' }) });
  const res3 = [];
  await e3.fetchMeta([metaItem(40, 'a.test')], { onResult: (id, x) => res3.push(x) });
  assert.equal(res3[0].fetchState, 'unreadable');
  assert.equal(h.stray.length, 1);
});

test('[GC7] 출구: 분당 한도는 pending 유지 뒤 15초 → 30초 백오프 2회 재시도, 그래도 막히면 rate_limited', async () => {
  const sleeps = [];
  const f = fakeFetch((url) => (url.endsWith('meta-token') ? TOKEN_OK : { status: 429, headers: { 'Retry-After': '15' }, body: {} }));
  const e = createEgress({ fetchImpl: f, now: () => NOW, sleep: async (ms) => { sleeps.push(ms); }, getGeneration: () => ({ subjectId: 'a', wipeEpoch: 0, dayKey: 'd' }) });
  const res = [];
  await e.fetchMeta([metaItem(1, 'a.test')], { onResult: (id, r) => res.push(r) });
  assert.deepEqual(sleeps, [15000, 30000]);
  assert.equal(f.metaCalls().length, 3);
  assertStrictMeta(f, 't');
  assert.equal(res[0].reasonCode, 'rate_limited');
});

test('[GC8] 세대 펜스 3요소: wipeEpoch · dayKey(KST 04:00 경계) · 재시도 응답 대기 중 subjectId가 바뀌면 결과를 버린다', async () => {
  const okBody = (init) => ({ status: 200, body: { results: JSON.parse(init.body).urls.map((u) => ({ url: u, fetchState: 'ok', title: '제목' })) } });
  const run = async ({ fetchHandler, getGeneration, sleep = async () => {} }) => {
    const f = fakeFetch(async (url, init, n) => (url.endsWith('meta-token') ? TOKEN_OK : fetchHandler(init, n)));
    const e = createEgress({ fetchImpl: f, now: () => NOW, sleep, getGeneration });
    const got = [], gone = [];
    await e.fetchMeta([metaItem(1, 'a.test')], { onResult: (id) => got.push(id), onDiscard: (id) => gone.push(id) });
    return { got, gone, f, e };
  };
  // 대조군: 세대가 그대로면 결과를 받는다.
  {
    const gen = { subjectId: 'a', wipeEpoch: 0, dayKey: '2026-12-09' };
    const r = await run({ fetchHandler: (init) => okBody(init), getGeneration: () => gen });
    assert.deepEqual([r.got.length, r.gone.length], [1, 0]);
  }
  // ① wipeEpoch: 응답이 오는 사이 기록 모두 지우기
  {
    let gen = { subjectId: 'a', wipeEpoch: 0, dayKey: '2026-12-09' };
    const r = await run({ fetchHandler: (init) => { gen = { ...gen, wipeEpoch: 1 }; return okBody(init); }, getGeneration: () => gen });
    assert.deepEqual([r.got.length, r.gone.length], [0, 1], 'wipeEpoch');
    assert.equal(r.e.calls.discarded, 1);
    assertStrictMeta(r.f, 't', 'wipeEpoch');
  }
  // ② dayKey: 실제 저장소 generation()과 시계로, 응답 대기 중 KST 04:00(UTC 19:00) 경계를 지난다.
  {
    let clock = Date.parse('2026-12-09T18:59:59.000Z');
    const st = createStorage({ now: () => clock, rng: seeded(11) });
    const g0 = st.generation();
    const r = await run({ fetchHandler: (init) => { clock = Date.parse('2026-12-09T19:00:00.500Z'); return okBody(init); }, getGeneration: () => st.generation() });
    const g1 = st.generation();
    assert.equal(g0.dayKey, '2026-12-09');
    assert.equal(g1.dayKey, '2026-12-10');
    assert.deepEqual([g1.subjectId, g1.wipeEpoch], [g0.subjectId, g0.wipeEpoch], 'dayKey만 바뀌었다');
    assert.deepEqual([r.got.length, r.gone.length], [0, 1], 'dayKey');
  }
  // ③ subjectId: 첫 요청 429 → 재시도 요청을 이미 보낸 뒤, 그 응답을 기다리는 사이 계정이 바뀐다.
  {
    let gen = { subjectId: 'a', wipeEpoch: 0, dayKey: '2026-12-09' };
    const sent = [];
    const r = await run({
      fetchHandler: async (init, n) => {
        sent.push(n);
        if (sent.length === 1) return { status: 429, headers: { 'Retry-After': '15' }, body: {} };
        gen = { ...gen, subjectId: 'm-other' };
        return okBody(init);
      },
      getGeneration: () => gen,
    });
    assert.equal(r.f.metaCalls().length, 2, '재시도 요청은 실제로 전송됐다');
    assert.deepEqual([r.got.length, r.gone.length], [0, 1], 'subjectId');
    assertStrictMeta(r.f, 't', 'subjectId');
  }
  // ③' 실제 저장소 login으로 subjectId를 바꾼다(재시도 대기 중).
  {
    const st = createStorage({ now: () => NOW, rng: seeded(12) });
    let n = 0;
    const r = await run({
      fetchHandler: async (init) => { n += 1; if (n === 1) return { status: 429, body: {} }; await st.login('abcdef01', 'import'); return okBody(init); },
      getGeneration: () => st.generation(),
    });
    assert.equal(st.meta.subjectId, 'm-abcdef01');
    assert.deepEqual([r.got.length, r.gone.length], [0, 1], 'login');
  }
});

test('[GC8 · GA1] 11번째 이후 배치 중 세대가 바뀌면 그 배치와 뒤 배치 모두 버리고, 이후 요청은 보내지 않는다', async () => {
  const items = Array.from({ length: 70 }, (_, i) => metaItem(i, `h${i % 14}.test`));
  assert.equal(planBatches(items).length, 14);
  let gen = { subjectId: 'a', wipeEpoch: 0, dayKey: '2026-12-09' };
  let changed = false;
  let batch11 = null;
  const f = fakeFetch(async (url, init) => {
    if (url.endsWith('meta-token')) return TOKEN_OK;
    const urls = JSON.parse(init.body).urls;
    if (f.metaCalls().length === 11) { batch11 = urls; gen = { ...gen, wipeEpoch: gen.wipeEpoch + 1 }; changed = true; }
    return { status: 200, body: { results: urls.map((u) => ({ url: u, fetchState: 'ok', title: 't' })) } };
  });
  const e = createEgress({ fetchImpl: f, now: () => NOW, sleep: async () => {}, getGeneration: () => gen });
  const got = [], gone = [];
  let lateResults = 0;
  await e.fetchMeta(items, { onResult: (id) => { if (changed) lateResults += 1; got.push(id); }, onDiscard: (id) => gone.push(id) });
  assert.ok(batch11, '11번째 배치가 실제로 전송됐다');
  // 세대가 바뀐 뒤 새로 시작하는 배치는 보내지 않는다. 바뀌기 전에 이미 출발 검사를 지난 동시 배치(최대 CONCURRENT_BATCHES - 1개)만 나갈 수 있다.
  const metaN = f.metaCalls().length;
  assert.ok(metaN >= 11 && metaN <= 11 + EGRESS.CONCURRENT_BATCHES - 1, `meta 요청 ${metaN}회`);
  for (const c of f.metaCalls().slice(10)) for (const u of JSON.parse(c.init.body).urls) assert.ok(gone.includes(items.find((it) => it.fetchUrl === u).itemId), `11번째 이후 전송분 ${u}는 버린다`);
  assert.equal(lateResults, 0, '세대 변경 뒤 반영 0건');
  assert.equal(got.length + gone.length, 70);
  assert.equal(new Set([...got, ...gone]).size, 70);
  const goneSet = new Set(gone);
  for (const u of batch11) assert.ok(goneSet.has(items.find((it) => it.fetchUrl === u).itemId), `11번째 배치 ${u}는 버린다`);
  assert.ok(gone.length >= 70 - 50, `뒤 배치 3개 이상이 버려진다: ${gone.length}`);
  assertStrictMeta(f, 't');
});

test('[GC8 · A8] 다듬기(refine) 응답 대기 중 세대가 바뀌면 AUTH_CHANGED로 버린다', async () => {
  const card = { sid: 'cd_1', kind: 'opportunity', goalName: '솔리오 구독 전환 높이기', title: '구독 결제 API 공개', siteName: '에이원 뉴스', facts: [], sensitivity: 'daily_taste', thirdParty: false };
  for (const field of ['subjectId', 'wipeEpoch', 'dayKey', null]) {
    let gen = { subjectId: 'm-1', wipeEpoch: 3, dayKey: '2026-12-09' };
    const f = fakeFetch(async () => {
      if (field) gen = { ...gen, [field]: field === 'wipeEpoch' ? 4 : `${gen[field]}-x` };
      return { status: 200, body: { cards: [{ sid: 'cd_1', why: '바뀐 문장' }] } };
    }, { refine: true });
    const e = createEgress({ fetchImpl: f, now: () => NOW, sleep: async () => {}, getGeneration: () => gen });
    const r = await e.refine({ idempotencyKey: 'rf_1', cards: [card] });
    assert.equal(f.calls.filter((c) => c.path === '/filter/refine').length, 1, `${field}: 요청은 실제로 나갔다`);
    assert.deepEqual(f.stray, []);
    if (field) assert.deepEqual(r, { ok: false, code: 'AUTH_CHANGED' }, field);
    else assert.equal(r.ok, true, '세대가 그대로면 응답을 쓴다');
  }
});

test('[GC10] ERROR_TO_REASON 14종 1:1: 정확한 reasonCode와 서로 다른 비어 있지 않은 사유 문장, 출구 경로로도 같은 매핑', async () => {
  const EXPECTED = {
    URL_BLOCKED_SCHEME: 'scheme_blocked', URL_BLOCKED_PORT: 'port_blocked', URL_BLOCKED_PRIVATE: 'private_network', URL_BLOCKED_CREDENTIALS: 'credentials_in_url',
    URL_BLOCKED_IP: 'nonstandard_ip', URL_BLOCKED_PII: 'url_pii_or_token', URL_BLOCKED_ACTION: 'one_shot_action_url', URL_BLOCKED_REDIRECT: 'redirect_blocked',
    URL_BLOCKED_PHISHING: 'phishing_listed', FETCH_FAILED: 'fetch_failed', TIMEOUT: 'fetch_timeout', RATE_LIMIT: 'rate_limited', EMPTY_TEXT: 'empty_text', TOO_LARGE: 'too_large',
  };
  assert.equal(Object.keys(ERROR_TO_REASON).length, 14);
  assert.deepEqual({ ...ERROR_TO_REASON }, EXPECTED);
  for (const [code, reason] of Object.entries(EXPECTED)) {
    assert.equal(ERROR_TO_REASON[code], reason, code);
    assert.equal(REASON_TO_ERROR[reason], code, `역방향 ${reason}`);
  }
  const reasons = Object.values(EXPECTED);
  assert.equal(new Set(reasons).size, 14, 'reasonCode 14종이 서로 다르다');
  const lines = reasons.map((rc) => FILTER_COPY.reasons[rc]);
  for (const [i, line] of lines.entries()) {
    assert.equal(typeof line, 'string', reasons[i]);
    assert.ok(line.trim().length > 0, reasons[i]);
    assert.equal(reasonLine(reasons[i]), line);
    assert.notEqual(line, FILTER_COPY.errors.VALUE, `${reasons[i]}는 기본 오류 문장으로 떨어지지 않는다`);
  }
  assert.equal(new Set(lines).size, 14, '사유 문장 14개가 서로 다르다');
  // 실제 출구 경로: 서버가 errorCode만 주면 egress가 같은 reasonCode를 채운다.
  const codes = Object.keys(EXPECTED);
  const items = codes.map((c, i) => metaItem(100 + i, `e${i}.test`));
  const f = fakeFetch((url, init) => (url.endsWith('meta-token') ? TOKEN_OK : { status: 200, body: { results: JSON.parse(init.body).urls.map((u) => { const i = items.findIndex((x) => x.fetchUrl === u); return { url: u, fetchState: 'unreadable', errorCode: codes[i] }; }) } }));
  const e = createEgress({ fetchImpl: f, now: () => NOW, sleep: async () => {}, getGeneration: () => ({ subjectId: 'a', wipeEpoch: 0, dayKey: 'd' }) });
  const got = {};
  await e.fetchMeta(items, { onResult: (id, r) => { got[id] = r.reasonCode; } });
  for (const [i, c] of codes.entries()) assert.equal(got[items[i].itemId], EXPECTED[c], c);
  assertStrictMeta(f, 't');
});

// ── 저장 ──
/**
 * [GC6 · C3] 표준 Storage 인터페이스 대역: getItem · setItem · removeItem · clear · key(index) · get length() 만 공개한다(비표준 keys() 없음).
 * 시험 관찰용 log · bytes · map은 열거되지 않는 속성으로 둔다. locks를 주면 쓰기마다 잠금 안이었는지(held)를 기록한다.
 */
function fakeLocal(init = {}, locks = null) {
  const m = new Map(Object.entries(init));
  const log = [];
  const held = () => (locks ? locks.depth > 0 : null);
  const ls = {
    getItem: (k) => (m.has(String(k)) ? m.get(String(k)) : null),
    setItem: (k, v) => { log.push(['set', String(k), held()]); m.set(String(k), String(v)); },
    removeItem: (k) => { log.push(['remove', String(k), held()]); m.delete(String(k)); },
    clear: () => { log.push(['clear', null, held()]); m.clear(); },
    key: (i) => (Number.isInteger(i) && i >= 0 && i < m.size ? [...m.keys()][i] : null),
    get length() { return m.size; },
  };
  Object.defineProperties(ls, {
    log: { value: log, enumerable: false },
    map: { value: m, enumerable: false },
    bytes: { value: () => [...m.entries()].reduce((n, [k, v]) => n + k.length + v.length, 0), enumerable: false },
  });
  return ls;
}
/** 표준 length · key(i)로만 열쇠를 모은다. */
const storageKeys = (ls) => Array.from({ length: ls.length }, (_, i) => ls.key(i));
/** Web Locks 대역: 이름을 기록하고, 잠금 안 깊이(depth)를 센다. */
const fakeLocks = () => {
  let depth = 0;
  const names = [];
  return { names, get depth() { return depth; }, request: async (name, fn) => { names.push(name); depth += 1; try { return await fn(); } finally { depth -= 1; } } };
};
const fakeWin = () => { const h = {}; return { addEventListener: (t, f) => { h[t] = f; }, fire: (t) => h[t]?.() }; };

test('저장: 기본은 순수 메모리(localStorage 0바이트), pagehide에 즉시 0바이트', async () => {
  const ls = fakeLocal(), locks = fakeLocks(), win = fakeWin();
  const s = createStorage({ localStorage: ls, locks, win, now: () => NOW, rng: seeded(1) });
  s.open();
  assert.ok((await s.save((b) => ({ ...b, seen: [{ hash: 'a'.repeat(16), dayKey: '2026-12-09' }] }))).ok);
  assert.equal(s.load().seen.length, 1);
  assert.equal(ls.bytes(), 0);
  assert.equal(ls.log.length, 0);
  assert.equal(locks.names.length, 0);
  win.fire('pagehide');
  assert.equal(s.load().seen.length, 0);
  assert.equal(s._memorySize(), 0);
});

test('저장: Opt-in은 Web Locks 안 단일 번들로 synk.filter.v1.* 열쇠만, 락 없으면 NO_LOCKS 임시 모드', async () => {
  const ls = fakeLocal({ 'synk-think:v1:weekly': '{"n":1}' }), locks = fakeLocks();
  const s = createStorage({ localStorage: ls, locks, now: () => NOW, rng: seeded(2) });
  assert.deepEqual(await createStorage({ localStorage: ls, locks: null }).enablePersist(), { ok: false, code: 'NO_LOCKS' });
  assert.ok((await s.enablePersist()).ok);
  await s.save((b) => ({ ...b, seen: [{ hash: 'b'.repeat(16), dayKey: '2026-12-09' }] }));
  assert.ok(locks.names.length > 0, 'locks.request가 실제로 불렸다');
  assert.ok(locks.names.every((n) => n === STORE.LOCK));
  const keys = storageKeys(ls).filter((k) => k !== 'synk-think:v1:weekly');
  assert.deepEqual(keys.sort(), [STORE.META_KEY, bundleKey(s.meta.subjectId)].sort());
  assert.ok(keys.every((k) => k.startsWith('synk.filter.v1.')));
  const s2 = createStorage({ localStorage: ls, locks, now: () => NOW });
  s2.open();
  assert.equal(s2.load().seen.length, 1);
  assert.equal(ls.getItem('synk-think:v1:weekly'), '{"n":1}');
});

test('[GC5] locks.request 실제 호출: save · enablePersist · handoffToThink · takeHandoff 각각 잠금을 잡고, 기기 쓰기는 모두 잠금 안에서', async () => {
  const locks = fakeLocks();
  const ls = fakeLocal({}, locks);
  const s = createStorage({ localStorage: ls, locks, now: () => NOW, rng: seeded(51) });
  const step = async (label, lockName, fn) => {
    const n0 = locks.names.length, w0 = ls.log.length;
    const out = await fn();
    const taken = locks.names.slice(n0);
    assert.ok(taken.length > 0, `${label}: locks.request 호출`);
    assert.ok(taken.every((n) => n === lockName), `${label}: ${taken}`);
    const writes = ls.log.slice(w0);
    assert.ok(writes.length > 0, `${label}: 실제로 기기에 썼다`);
    assert.ok(writes.every(([, , held]) => held === true), `${label}: 쓰기는 잠금 안에서 ${JSON.stringify(writes)}`);
    assert.equal(locks.depth, 0, `${label}: 잠금을 풀었다`);
    return out;
  };
  assert.equal((await step('enablePersist', STORE.LOCK, () => s.enablePersist())).ok, true);
  assert.equal((await step('save', STORE.LOCK, () => s.save((b) => ({ ...b, seen: [{ hash: '9'.repeat(16), dayKey: '2026-12-09' }] })))).ok, true);
  const h = await step('handoffToThink', HANDOFF.LOCK, () => handoffToThink({ card: cardFor(), subjectId: s.meta.subjectId, persistLocal: true, enabled: true, storage: ls, locks, openWindow: () => ({}), now: NOW, rng: seeded(52) }));
  assert.equal(h.mode, 'handoff');
  const t = await step('takeHandoff', HANDOFF.LOCK, () => takeHandoff({ storage: ls, locks, handoffId: h.handoffId, subjectId: s.meta.subjectId, now: NOW }));
  assert.equal(t.ok, true);
  assert.ok(locks.names.length >= 5, `전체 잠금 호출 ${locks.names.length}회`);
  assert.ok(locks.names.includes(STORE.LOCK) && locks.names.includes(HANDOFF.LOCK));
  // 잠금이 실제로 직렬화하는지: 잠금 안에서 쓰기를 늦춰도 두 save가 겹치지 않고 rev가 차례로 오른다.
  const order = [];
  const serial = (() => { let tail = Promise.resolve(); let depth = 0; const names = []; return { names, get depth() { return depth; }, request: (name, fn) => { names.push(name); const run = tail.then(async () => { depth += 1; try { return await fn(); } finally { depth -= 1; } }); tail = run.catch(() => {}); return run; } }; })();
  const ls2 = fakeLocal({}, serial);
  const s2 = createStorage({ localStorage: ls2, locks: serial, now: () => NOW, rng: seeded(53) });
  await s2.enablePersist();
  const [r1, r2] = await Promise.all([
    s2.save((b) => { order.push('a'); return { ...b, seen: [...b.seen, { hash: 'a'.repeat(16), dayKey: '2026-12-09' }] }; }),
    s2.save((b) => { order.push('b'); return { ...b, seen: [...b.seen, { hash: 'b'.repeat(16), dayKey: '2026-12-09' }] }; }),
  ]);
  assert.deepEqual([r1.rev, r2.rev], [1, 2]);
  assert.deepEqual(s2.load().seen.map((x) => x.hash[0]), ['a', 'b'], '둘째 save는 첫째 결과 위에서 실행됐다');
  assert.ok(serial.names.length >= 3);
});

test('저장 전 닫힌 모양 검사와 R3: lede · features · pastedText · 모르는 필드 · 평문 신원 번호는 VALUE', async () => {
  const s = createStorage({ now: () => NOW });
  assert.equal((await s.save((b) => ({ ...b, days: { '2026-12-09': { decisions: { it_1: { lede: '본문 첫 문단' } } } } }))).code, 'VALUE');
  assert.equal((await s.save((b) => ({ ...b, days: { '2026-12-09': { items: [{ features: { terms: [] } }] } } }))).code, 'VALUE');
  assert.equal((await s.save((b) => ({ ...b, pastedText: 'x' }))).code, 'VALUE');
  assert.equal((await s.save((b) => ({ ...b, extra: 1 }))).code, 'VALUE');
  assert.equal((await s.save((b) => ({ ...b, profile: { ...b.profile, goals: [{ text: '900101-1234567' }] } }))).code, 'VALUE');
  assert.equal(validateBundle({ rev: 1, profile: {}, ruleExceptions: [], rescuedPairs: [], days: {}, seen: [], feedback: [] }), null);
  const p = profileOf(withProfile({ rev: 0, profile: {}, ruleExceptions: [], rescuedPairs: [], days: {}, seen: [], feedback: [] }, { feedback: [{ a: 1 }], ruleExceptions: [1], rescuedPairs: [2], mainLog: [] }));
  assert.deepEqual([p.feedback.length, p.ruleExceptions.length, p.rescuedPairs.length], [1, 1, 1]);
});

test('저장: 손상된 기록은 덮어쓰지 않고 STORAGE_LOCKED 읽기 전용', async () => {
  const meta = { subjectId: 'a-1', anonSubjectId: null, persistLocal: true, createdAt: 'x', wipeEpoch: 0, activeCompartment: 'personal' };
  const ls = fakeLocal({ [STORE.META_KEY]: JSON.stringify(meta), [bundleKey('a-1')]: '{"rev":1,"unknown":true}' });
  const s = createStorage({ localStorage: ls, locks: fakeLocks(), now: () => NOW });
  assert.equal(s.open().code, 'STORAGE_LOCKED');
  assert.equal((await s.save((b) => b)).code, 'STORAGE_LOCKED');
  assert.equal(ls.getItem(bundleKey('a-1')), '{"rev":1,"unknown":true}');
});

test('익명 → 로그인: Opt-in 3선택(keep이면 anonSubjectId 보존, 로그아웃 뒤 복귀), 메모리 모드는 2선택', async () => {
  const mem = createStorage({ now: () => NOW, rng: seeded(4) });
  assert.deepEqual(mem.loginChoices(), ['import', 'wipe']);
  assert.equal((await mem.login('abcdef12', 'keep')).code, 'VALUE');
  const ls = fakeLocal(), locks = fakeLocks();
  const s = createStorage({ localStorage: ls, locks, now: () => NOW, rng: seeded(5) });
  await s.enablePersist();
  assert.deepEqual(s.loginChoices(), ['import', 'keep', 'wipe']);
  await s.save((b) => ({ ...b, seen: [{ hash: 'c'.repeat(16), dayKey: '2026-12-09' }] }));
  const anon = s.meta.subjectId;
  const e0 = s.meta.wipeEpoch;
  await s.login('abcdef12', 'keep');
  assert.equal(s.meta.subjectId, 'm-abcdef12');
  assert.equal(s.meta.anonSubjectId, anon);
  assert.equal(s.meta.wipeEpoch, e0 + 1);
  assert.ok(ls.getItem(bundleKey(anon)));
  const out = await s.logout({ explicit: true, wipeDevice: true });
  assert.ok(out.restoredAnon);
  assert.equal(s.meta.subjectId, anon);
  assert.equal(s.load().seen.length, 1);
  const s2 = createStorage({ localStorage: fakeLocal(), locks: fakeLocks(), now: () => NOW, rng: seeded(6) });
  await s2.enablePersist();
  await s2.save((b) => ({ ...b, seen: [{ hash: 'd'.repeat(16), dayKey: '2026-12-09' }] }));
  await s2.login('abcdef13', 'import');
  assert.equal(s2.load().seen.length, 1);
  assert.equal(s2.meta.anonSubjectId, null);
});

test('[GC4 · GB1 · B6] login keep은 익명 번들을 회원 번들로 복사하지 않고, 빈 익명으로 import해도 기존 회원 번들을 덮어쓰지 않는다', async () => {
  const member = 'abcdef42';
  const mKey = bundleKey(`m-${member}`);
  // ① 회원 번들이 없을 때 keep: 회원 번들은 비어 있고, 익명 기록은 익명 열쇠에만 남는다.
  {
    const ls = fakeLocal(), locks = fakeLocks();
    const s = createStorage({ localStorage: ls, locks, now: () => NOW, rng: seeded(41) });
    await s.enablePersist();
    await s.save((b) => ({ ...b, seen: [{ hash: '1'.repeat(16), dayKey: '2026-12-09' }] }));
    const anon = s.meta.subjectId;
    const anonRaw = ls.getItem(bundleKey(anon));
    assert.ok((await s.login(member, 'keep')).ok);
    assert.deepEqual(s.load().seen, [], 'keep: 회원 쪽 메모리 번들은 비어 있다');
    assert.equal(s.load().rev, 0);
    assert.equal(ls.getItem(mKey), null, 'keep: 기기에 회원 번들을 만들지 않는다(복사 0)');
    assert.equal(ls.getItem(bundleKey(anon)), anonRaw, '익명 번들은 그대로');
    await s.save((b) => ({ ...b, seen: [...b.seen, { hash: '2'.repeat(16), dayKey: '2026-12-09' }] }));
    assert.deepEqual(JSON.parse(ls.getItem(mKey)).seen.map((x) => x.hash), ['2'.repeat(16)], '회원 번들에는 회원으로 쓴 것만');
  }
  // ② 기존 회원 번들이 있을 때 keep: 기존 값 유지, 익명 기록 섞이지 않음
  {
    const ls = fakeLocal(), locks = fakeLocks();
    const s = createStorage({ localStorage: ls, locks, now: () => NOW, rng: seeded(42) });
    await s.enablePersist();
    await s.login(member, 'wipe');
    await s.save((b) => ({ ...b, seen: [{ hash: 'a'.repeat(16), dayKey: '2026-12-09' }] }));
    const memberRaw = ls.getItem(mKey);
    await s.logout({ explicit: true, wipeDevice: false });
    assert.equal(ls.getItem(mKey), memberRaw);
    await s.save((b) => ({ ...b, seen: [{ hash: 'b'.repeat(16), dayKey: '2026-12-09' }] }));
    assert.ok((await s.login(member, 'keep')).ok);
    assert.deepEqual(s.load().seen.map((x) => x.hash), ['a'.repeat(16)], 'keep: 기존 회원 값 유지');
    assert.equal(ls.getItem(mKey), memberRaw, 'keep: 기기 회원 번들 바이트 그대로');
  }
  // ③ 기존 회원 번들이 있을 때 빈 익명으로 import: 덮어쓰지 않는다.
  {
    const ls = fakeLocal(), locks = fakeLocks();
    const s = createStorage({ localStorage: ls, locks, now: () => NOW, rng: seeded(43) });
    await s.enablePersist();
    await s.login(member, 'wipe');
    await s.save((b) => ({ ...b, seen: [{ hash: 'c'.repeat(16), dayKey: '2026-12-09' }], feedback: [] }));
    const memberBefore = JSON.parse(ls.getItem(mKey));
    await s.logout({ explicit: true, wipeDevice: false });
    assert.ok(s.meta.subjectId.startsWith('a-'));
    assert.deepEqual(s.load().seen, [], '새 익명은 비어 있다');
    assert.ok((await s.login(member, 'import')).ok);
    assert.deepEqual(s.load().seen.map((x) => x.hash), ['c'.repeat(16)], 'import: 기존 회원 기록 유지');
    const memberAfter = JSON.parse(ls.getItem(mKey));
    assert.deepEqual(memberAfter.seen, memberBefore.seen, '기기 회원 번들의 기록이 빈 익명으로 덮이지 않는다');
    assert.ok(memberAfter.rev >= memberBefore.rev, 'rev가 뒤로 가지 않는다');
    // 비어 있지 않은 익명으로 import하면 합쳐진다(계정 쪽 유지 + 익명 추가)
    await s.logout({ explicit: true, wipeDevice: false });
    await s.save((b) => ({ ...b, seen: [{ hash: 'd'.repeat(16), dayKey: '2026-12-09' }] }));
    await s.login(member, 'import');
    assert.deepEqual(s.load().seen.map((x) => x.hash).sort(), ['c'.repeat(16), 'd'.repeat(16)]);
  }
  // ④ 메모리 모드: keep은 선택지에 없고, 빈 익명 import도 기존 회원 메모리를 덮지 않는다.
  {
    const s = createStorage({ now: () => NOW, rng: seeded(44) });
    assert.equal((await s.login(member, 'keep')).code, 'VALUE');
    assert.equal(s.meta.subjectId.startsWith('a-'), true, 'keep 거절 뒤 주체 그대로');
  }
});

test('로그아웃: 명시적 로그아웃의 「이 기기 기록 함께 지우기」 선택 vs 세션 만료 비삭제', async () => {
  const ls = fakeLocal(), locks = fakeLocks();
  const s = createStorage({ localStorage: ls, locks, now: () => NOW, rng: seeded(7) });
  await s.enablePersist();
  await s.login('abcdef99', 'wipe');
  await s.save((b) => ({ ...b, seen: [{ hash: 'e'.repeat(16), dayKey: '2026-12-09' }] }));
  const k = bundleKey('m-abcdef99');
  const e = s.meta.wipeEpoch;
  await s.logout({ explicit: false });
  assert.ok(ls.getItem(k));
  assert.equal(s.meta.wipeEpoch, e + 1, '세션 만료도 익명 주체로 갈라 놓고 세대를 올린다');
  assert.ok(s.meta.subjectId.startsWith('a-'));
  await s.login('abcdef99', 'import');
  assert.equal(s.load().seen.length, 1, '만료 뒤 다시 로그인하면 기기의 계정 번들이 그대로');
  const e2 = s.meta.wipeEpoch;
  await s.logout({ explicit: true, wipeDevice: false });
  assert.ok(ls.getItem(k), '체크 해제면 계정 번들은 기기에 남는다');
  assert.equal(s.meta.wipeEpoch, e2 + 1);
  await s.login('abcdef99', 'wipe');
  await s.logout({ explicit: true, wipeDevice: true });
  assert.equal(ls.getItem(k), null);
});

test('[GC6 · C3] 기록 모두 지우기: 표준 Storage(length · key)로 열거해 다른 계정 번들까지 synk.filter.v1.* 전부 삭제, 비관련 키 · 넘김 칸의 남 항목 보존, wipeEpoch + 1', async () => {
  const unrelated = {
    'synk-think:v1:weekly': '{"n":2}', 'synk.world.tutor.v1:x': '1', 'synk.filter.v2.future': 'keep-me', 'xsynk.filter.v1.lookalike': 'keep-too', 'synk.filterv1.nodot': 'keep-3',
  };
  const otherFilter = {
    [bundleKey('m-0123456789abcdef')]: JSON.stringify({ rev: 3, profile: { goals: [] }, ruleExceptions: [], rescuedPairs: [], days: {}, seen: [], feedback: [] }),
    [bundleKey('a-ffffffffffffffff')]: '{"rev":1}',
    'synk.filter.v1.m-feedfacefeedface.personal.bundle': 'corrupt{',
    'synk.filter.v1.misc': 'x',
  };
  const handoffList = [{ v: 1, source: 'think', handoffId: 'h_000000000000', subjectId: 'z' }];
  const locks = fakeLocks();
  const ls = fakeLocal({ ...unrelated, ...otherFilter, [HANDOFF.KEY]: JSON.stringify(handoffList) }, locks);
  assert.equal(typeof ls.keys, 'undefined', '비표준 keys() 없음');
  assert.deepEqual(Object.keys(ls).sort(), ['clear', 'getItem', 'key', 'length', 'removeItem', 'setItem']);
  assert.equal(ls.key(ls.length), null);
  const s = createStorage({ localStorage: ls, locks, now: () => NOW, rng: seeded(8), onWipeHandoff: (sid) => removeFilterItems({ storage: ls, locks, subjectId: sid }) });
  await s.enablePersist();
  await s.save((b) => ({ ...b, seen: [{ hash: 'f'.repeat(16), dayKey: '2026-12-09' }] }));
  const list = JSON.parse(ls.getItem(HANDOFF.KEY));
  list.push({ v: 1, source: 'filter', handoffId: 'h_111111111111', subjectId: s.meta.subjectId, expiresAt: new Date(NOW + 1000).toISOString() });
  list.push({ v: 1, source: 'filter', handoffId: 'h_222222222222', subjectId: 'a-someone-else', expiresAt: new Date(NOW + 1000).toISOString() });
  ls.setItem(HANDOFF.KEY, JSON.stringify(list));
  const before = storageKeys(ls).filter((k) => k.startsWith(STORE.PREFIX));
  assert.ok(before.length >= 6, `지우기 전 Filter 열쇠 ${before.length}개`);
  const e = s.meta.wipeEpoch;
  const res = await s.wipeAll();
  assert.equal(res.ok, true);
  assert.equal(s.meta.wipeEpoch, e + 1);
  // 앞서 있던 synk.filter.v1.* 열쇠(내 번들 · 다른 계정 번들 · 깨진 번들 · 기타)는 하나도 남지 않는다.
  for (const k of before) {
    if (k === STORE.META_KEY) continue;
    assert.equal(ls.getItem(k), null, `${k} 삭제`);
  }
  for (const k of Object.keys(otherFilter)) assert.equal(ls.getItem(k), null, `다른 계정 ${k} 삭제`);
  // 남은 Filter 열쇠는 지우기 뒤 새 세대로 다시 쓴 meta 하나뿐(옛 meta 값은 지워졌다)
  const after = storageKeys(ls).filter((k) => k.startsWith(STORE.PREFIX));
  assert.ok(after.every((k) => k === STORE.META_KEY), JSON.stringify(after));
  if (after.length) assert.equal(JSON.parse(ls.getItem(STORE.META_KEY)).wipeEpoch, e + 1);
  assert.ok(ls.log.some(([op, k]) => op === 'remove' && k === STORE.META_KEY), '옛 meta도 한 번 지웠다');
  for (const [k, v] of Object.entries(unrelated)) assert.equal(ls.getItem(k), v, `비관련 ${k} 보존`);
  assert.deepEqual(JSON.parse(ls.getItem(HANDOFF.KEY)).map((x) => x.handoffId), ['h_000000000000', 'h_222222222222'], '넘김 칸은 내 filter 항목만 지운다');
  assert.ok(locks.names.includes(STORE.LOCK) && locks.names.includes(HANDOFF.LOCK));
  assert.ok(ls.log.filter(([op]) => op === 'remove').every(([, , held]) => held === true), '지우기는 모두 잠금 안에서');
});

test('report(code, numbers): 닫힌 코드와 숫자만, 문자열 인자는 VALUE, 기본 꺼짐', async () => {
  const sent = [];
  let on = false;
  const r = createReporter({ enabled: () => on, send: async (b) => sent.push(...b), rng: seeded(1) });
  assert.equal(r.report('rescue', { url: 'https://a.test' }).code, 'VALUE');
  assert.equal(r.report('rescue', '제목').code, 'VALUE');
  assert.equal(r.report('unknown_code', { n: 1 }).code, 'VALUE');
  assert.deepEqual(r.report('rescue', { n: 1 }), { ok: true, queued: false });
  on = true;
  r.report('card_useful', { n: 1 });
  await r.flush();
  assert.equal(sent.length, 1);
  assert.ok(sent.every((e) => Object.values(e.numbers).every((v) => typeof v === 'number')));
});

// ── 넘김 ──
const cardFor = (extra = {}) => ({ cardId: 'cd_1', title: '구독 결제 API 공개', why: '솔리오 구독 전환 높이기에 바로 쓸 수 있는 소식입니다.', facts: ['베타 신청은 12월 12일까지 받습니다.'], siteName: '에이원 뉴스', sourceUrl: 'https://a1.example.com/n/1', kind: 'opportunity', sensitivity: 'daily_taste', thirdParty: false, action: { code: 'todo', line: '쓸지 말지 오늘 정해 보세요.' }, ...extra });

test('넘김: 기본 메모리 모드와 Think 미배포 기간에는 localStorage 0바이트 · 복사 폴백', async () => {
  assert.equal(ENABLE_THINK_HANDOFF, false);
  const ls = fakeLocal(), locks = fakeLocks(), clip = [];
  const clipboard = { writeText: async (t) => clip.push(t) };
  const a = await handoffToThink({ card: cardFor(), subjectId: 'a-1', persistLocal: false, enabled: true, storage: ls, locks, openWindow: () => ({}), clipboard, now: NOW });
  const b = await handoffToThink({ card: cardFor(), subjectId: 'a-1', persistLocal: true, storage: ls, locks, openWindow: () => ({}), clipboard, now: NOW });
  assert.equal(a.mode, 'copy');
  assert.equal(b.mode, 'copy');
  assert.equal(a.notice, '정리할 내용을 복사했습니다. Think에서 바로 붙여 넣어 주세요.');
  assert.equal(ls.bytes(), 0);
  assert.equal(clip.length, 2);
  assert.match(clip[0], /구독 결제 API 공개/);
});

test('넘김: Opt-in 개통 뒤 공용 락 · 2KB · sources 1건 · 512자 넘는 URL 미절단 생략 · thirdParty 실제 값 · sensitive_raw 차단 · 팝업 차단 롤백', async () => {
  const ls = fakeLocal(), locks = fakeLocks();
  const ok = await handoffToThink({ card: cardFor({ thirdParty: true }), subjectId: 'a-1', persistLocal: true, enabled: true, storage: ls, locks, openWindow: () => ({}), now: NOW, rng: seeded(3) });
  assert.equal(ok.mode, 'handoff');
  assert.ok(locks.names.length > 0, 'locks.request가 실제로 불렸다');
  assert.ok(locks.names.every((n) => n === HANDOFF.LOCK));
  const [pkg] = JSON.parse(ls.getItem(HANDOFF.KEY));
  assert.equal(pkg.thirdParty, true);
  assert.equal(pkg.sources.length, 1);
  assert.ok(new TextEncoder().encode(JSON.stringify(pkg)).length <= 2048);
  assert.equal(pkg.compartmentId, 'personal');
  const longUrl = `https://a.example.com/${'x'.repeat(600)}`;
  await handoffToThink({ card: cardFor({ sourceUrl: longUrl }), subjectId: 'a-1', persistLocal: true, enabled: true, storage: ls, locks, openWindow: () => ({}), now: NOW, rng: seeded(4) });
  const second = JSON.parse(ls.getItem(HANDOFF.KEY))[1];
  assert.deepEqual(second.sources, [{ url: null, siteName: '에이원 뉴스', urlOmittedTooLong: true }]);
  const before = ls.getItem(HANDOFF.KEY);
  const blocked = await handoffToThink({ card: cardFor(), subjectId: 'a-1', persistLocal: true, enabled: true, storage: ls, locks, openWindow: () => null, now: NOW, rng: seeded(5) });
  assert.equal(blocked.mode, 'copy');
  assert.equal(ls.getItem(HANDOFF.KEY), before, '팝업 차단이면 방금 쓴 항목을 즉시 지운다');
  const sens = await handoffToThink({ card: cardFor({ sensitivity: 'sensitive_raw' }), subjectId: 'a-1', persistLocal: true, enabled: true, storage: ls, locks, openWindow: () => ({}), now: NOW });
  assert.equal(sens.code, 'SENSITIVE_BLOCKED');
  assert.equal(ls.getItem(HANDOFF.KEY), before);
});

test('[GC3] 넘김 칸 내 항목만 지우기: 내 filter 항목만 지우고 다른 사용자의 filter · think 항목은 모두 보존', async () => {
  const exp = new Date(NOW + 60000).toISOString();
  const mine = { v: 1, source: 'filter', kind: 'filter_card', handoffId: 'h_aaaaaaaaaaaa', subjectId: 'm-me', expiresAt: exp, thirdParty: false };
  const mine2 = { ...mine, handoffId: 'h_aaaaaaaaaaab' };
  const otherFilter = { v: 1, source: 'filter', kind: 'filter_card', handoffId: 'h_bbbbbbbbbbbb', subjectId: 'm-other', expiresAt: exp, thirdParty: false };
  const otherThink = { v: 1, source: 'think', kind: 'think_note', handoffId: 'h_cccccccccccc', subjectId: 'm-other', expiresAt: exp, thirdParty: false };
  const myThink = { v: 1, source: 'think', kind: 'think_note', handoffId: 'h_dddddddddddd', subjectId: 'm-me', expiresAt: exp, thirdParty: false };
  const locks = fakeLocks();
  const ls = fakeLocal({ [HANDOFF.KEY]: JSON.stringify([mine, otherFilter, mine2, otherThink, myThink]), 'synk-think:v1:weekly': '{"n":1}' }, locks);
  const r = await removeFilterItems({ storage: ls, locks, subjectId: 'm-me' });
  assert.equal(r.removed, 2);
  const left = JSON.parse(ls.getItem(HANDOFF.KEY));
  assert.deepEqual(left, [otherFilter, otherThink, myThink], '다른 사용자의 filter · think 항목과 Think가 쓴 내 항목은 바이트까지 그대로');
  assert.equal(ls.getItem('synk-think:v1:weekly'), '{"n":1}');
  assert.deepEqual(locks.names, [HANDOFF.LOCK]);
  assert.ok(ls.log.every(([, , held]) => held === true));
  // 다른 사용자로 지우면 내 항목은 남는다(대칭)
  await removeFilterItems({ storage: ls, locks, subjectId: 'm-other' });
  assert.deepEqual(JSON.parse(ls.getItem(HANDOFF.KEY)), [otherThink, myThink]);
  // 깨진 공용 열쇠는 덮어쓰지 않는다
  const bad = fakeLocal({ [HANDOFF.KEY]: '{not-json' });
  assert.equal((await removeFilterItems({ storage: bad, locks: fakeLocks(), subjectId: 'm-me' })).code, 'STORAGE_LOCKED');
  assert.equal(bad.getItem(HANDOFF.KEY), '{not-json');
});

test('[GC15 · C7] 넘김 받기: subjectId 불일치 · 만료 · 깨진 만료 시각은 미노출, 타인 항목 비삭제(GA24), 손상 키 비덮어쓰기(GA25), 할 일 문장 복사 · 실패', async () => {
  const locks = fakeLocks();
  const ls = fakeLocal({}, locks);
  const r = await handoffToThink({ card: cardFor(), subjectId: 'a-1', persistLocal: true, enabled: true, storage: ls, locks, openWindow: () => ({}), now: NOW, rng: seeded(6) });
  const wrong = await takeHandoff({ storage: ls, locks, handoffId: r.handoffId, subjectId: 'a-2', now: NOW });
  assert.equal(wrong.ok, false);
  assert.equal(wrong.item, undefined, '불일치면 내용을 내주지 않는다');
  assert.equal(JSON.parse(ls.getItem(HANDOFF.KEY)).length, 1, '불일치면 꺼내지 않고 남의 항목도 지우지 않는다(GA24)');
  ls.removeItem(HANDOFF.KEY);
  const r2 = await handoffToThink({ card: cardFor(), subjectId: 'a-1', persistLocal: true, enabled: true, storage: ls, locks, openWindow: () => ({}), now: NOW, rng: seeded(7) });
  const t = await takeHandoff({ storage: ls, locks, handoffId: r2.handoffId, subjectId: 'a-1', now: NOW + 1000 });
  assert.equal(t.ok, true);
  assert.equal(t.item.thirdParty, false);
  assert.equal(ls.getItem(HANDOFF.KEY), null, '꺼낸 항목은 지운다');
  // 만료된 항목에 cleanupExpired 전에 takeHandoff를 직접 부른다.
  const exp = await handoffToThink({ card: cardFor(), subjectId: 'a-1', persistLocal: true, enabled: true, storage: ls, locks, openWindow: () => ({}), now: NOW, rng: seeded(8) });
  const late = NOW + HANDOFF.TTL_MS + 1;
  const te = await takeHandoff({ storage: ls, locks, handoffId: exp.handoffId, subjectId: 'a-1', now: late });
  assert.deepEqual(te, { ok: false, code: 'RELAY_EXPIRED' }, '만료는 미노출');
  // 만료 항목은 cleanupExpired 없이도 takeHandoff 직후 저장소에서 바로 사라진다.
  assert.equal(ls.getItem(HANDOFF.KEY), null, '만료 항목 즉시 삭제');
  assert.equal((await cleanupExpired({ storage: ls, locks, now: late })).removed, 0, '청소할 것이 남지 않는다');
  // expiresAt: 'bad-date'(NaN)는 만료로 보고 내주지 않는다. 같은 칸의 타인 항목은 건드리지 않는다.
  const badDate = { v: 1, source: 'filter', kind: 'filter_card', handoffId: 'h_0123456789ab', subjectId: 'a-1', expiresAt: 'bad-date', thirdParty: false };
  const others = { v: 1, source: 'filter', kind: 'filter_card', handoffId: 'h_ba9876543210', subjectId: 'a-9', expiresAt: new Date(NOW + 60000).toISOString(), thirdParty: false };
  const thinkItem = { v: 1, source: 'think', handoffId: 'h_cccccccccccc', subjectId: 'a-9', expiresAt: new Date(NOW + 60000).toISOString(), thirdParty: false };
  ls.setItem(HANDOFF.KEY, JSON.stringify([badDate, others, thinkItem]));
  assert.deepEqual(await takeHandoff({ storage: ls, locks, handoffId: badDate.handoffId, subjectId: 'a-1', now: NOW }), { ok: false, code: 'RELAY_EXPIRED' });
  let list = JSON.parse(ls.getItem(HANDOFF.KEY));
  assert.deepEqual(list.map((x) => x.handoffId), [others.handoffId, thinkItem.handoffId], 'bad-date 항목은 cleanupExpired 없이 즉시 삭제, GA24: 타인 항목 보존');
  assert.equal((await takeHandoff({ storage: ls, locks, handoffId: others.handoffId, subjectId: 'a-1', now: NOW })).ok, false, '남의 항목은 내 주체로 못 꺼낸다');
  assert.equal((await takeHandoff({ storage: ls, locks, handoffId: 'h_ffffffffffff', subjectId: 'a-1', now: NOW })).code, 'RELAY_EXPIRED', '없는 항목');
  assert.equal((await cleanupExpired({ storage: ls, locks, now: NOW })).removed, 0, 'bad-date 항목은 이미 지워져 청소할 것이 없다');
  list = JSON.parse(ls.getItem(HANDOFF.KEY));
  assert.deepEqual(list.map((x) => x.handoffId), [others.handoffId, thinkItem.handoffId], '청소도 타인 · think 항목은 남긴다');
  // GA25: 손상된 공용 열쇠는 어떤 경로로도 덮어쓰지 않는다.
  for (const broken of ['{broken', '{"not":"array"}', 'null-ish[']) {
    const bl = fakeLocal({ [HANDOFF.KEY]: broken });
    const bk = fakeLocks();
    assert.equal((await takeHandoff({ storage: bl, locks: bk, handoffId: 'h_0123456789ab', subjectId: 'a-1', now: NOW })).code, 'STORAGE_LOCKED', broken);
    assert.equal((await cleanupExpired({ storage: bl, locks: bk, now: NOW })).code, 'STORAGE_LOCKED', broken);
    const clip = [];
    const ho = await handoffToThink({ card: cardFor(), subjectId: 'a-1', persistLocal: true, enabled: true, storage: bl, locks: bk, openWindow: () => ({}), clipboard: { writeText: async (x) => { clip.push(x); } }, now: NOW, rng: seeded(9) });
    assert.equal(ho.mode, 'copy');
    assert.equal(ho.code, 'STORAGE_LOCKED');
    assert.equal(bl.getItem(HANDOFF.KEY), broken, `${broken} 그대로`);
    assert.deepEqual(bl.log, [], `${broken}: 쓰기 · 지우기 0회`);
    assert.equal(clip.length, 1, '손상이면 복사 폴백');
  }
  // 할 일 문장 복사: 가짜 클립보드에 실제 문장이 기록된다.
  const clip = [];
  const c = await copyTodo(cardFor(), { writeText: async (x) => { clip.push(x); } });
  assert.deepEqual(c, { ok: true, line: '구독 결제 API 공개 쓸지 말지 오늘 정해 보세요.' });
  assert.deepEqual(clip, ['구독 결제 API 공개 쓸지 말지 오늘 정해 보세요.']);
  // 클립보드 실패: 거절(throw) · writeText 없음 · 클립보드 없음 모두 { ok: false }
  const rejected = await copyTodo(cardFor(), { writeText: async () => { throw new Error('denied'); } });
  assert.equal(rejected.ok, false);
  assert.equal((await copyTodo(cardFor(), {})).ok, false);
  assert.equal((await copyTodo(cardFor(), null)).ok, false);
  assert.equal(sendToTasks().code, 'RELAY_ROUTE');
});

test('원가 표시: KST 04:00 dayKey 경계와 1단계 다듬기 상한', () => {
  assert.equal(dayKeyOf(Date.parse('2026-12-09T18:59:59Z')), '2026-12-09');
  assert.equal(dayKeyOf(Date.parse('2026-12-09T19:00:00Z')), '2026-12-10');
  assert.equal(refineAllowance({ loggedIn: false }).code, 'LOGIN_REQUIRED');
  assert.equal(refineAllowance({ loggedIn: true, used: 2 }).code, 'BUDGET_DAILY_LIMIT');
  assert.equal(refineAllowance({ loggedIn: true, used: 0, spentMonthKrw: 1480 }).code, 'BUDGET_MONTHLY_LIMIT');
  assert.equal(refineAllowance({ loggedIn: true, used: 1, spentDayKrw: 50 }).canRefine, true);
});
