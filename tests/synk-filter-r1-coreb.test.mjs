// SYNK Filter 검토 1회차 코어 B 회귀 시험: intake · dedupe · cap3-selector · handoff · budget
// 실행: node --test tests/synk-filter-r1-coreb.test.mjs   (네트워크 0, 가짜 시계 · 저장소)
import test from 'node:test';
import assert from 'node:assert/strict';

import { splitInput, normalizeGoals, applyMetaResult, dedupeKeyOf, trimUrlTail } from '../experiences/synk-filter/core/intake.mjs';
import { dedupe, promoRules, isAffiliateUrl, titleHash, titleSim } from '../experiences/synk-filter/core/dedupe.mjs';
import { select, normalizeStoredMains, rebuildState, CAP } from '../experiences/synk-filter/core/cap3-selector.mjs';
import { handoffToThink, takeHandoff, cleanupExpired, removeFilterItems, copyTodo, HANDOFF } from '../experiences/synk-filter/core/handoff.mjs';
import { dateHitOf, extractFeatures, PASTE_TITLE } from '../experiences/synk-filter/core/extract.mjs';
import { dayKeyOf, refineAllowance } from '../experiences/synk-filter/core/budget.mjs';

const NOW = Date.parse('2026-12-09T03:00:00Z');
const TODAY = dayKeyOf(NOW);
const seeded = (seed = 1) => { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; };

// ── intake ──
test('GA9: 신원 번호가 붙은 주소는 입력 단계에서 blocked(url_pii_or_token), 평문 경로 · 질의 · 열쇠 0', () => {
  const { items: [a] } = splitInput('신청자 900101-1234567 확인\nhttps://a.example.com/news/77?q=secretword', { now: NOW, rng: seeded(1) });
  assert.equal(a.fetchState, 'blocked');
  assert.equal(a.reasonCode, 'url_pii_or_token');
  assert.equal(a.sensitivity, 'sensitive_raw');
  assert.equal(a.fetchUrl, null);
  assert.match(a.dedupeKey, /^blocked:[0-9a-f]{16}$/);
  assert.equal(a.sourceKey, a.dedupeKey);
  assert.equal(a.displayUrl, 'https://a.example.com/[보안상 가려진 경로]');
  const json = JSON.stringify(a);
  for (const bad of ['news/77', 'secretword', '900101-1234567']) assert.ok(!json.includes(bad), bad);
  // 주소 자체에 신원 번호가 있어도 같다
  const { items: [b] } = splitInput('https://b.example.com/form?rrn=900101%2D1234567', { now: NOW, rng: seeded(2) });
  assert.equal(b.fetchState, 'blocked');
  assert.ok(!JSON.stringify(b).includes('1234567'));
  // 안전 검사에서 막힌 주소도 열쇠에 평문 호스트가 없다
  const { items: [c] } = splitInput('https://169.254.169.254/latest/meta-data', { now: NOW, rng: seeded(3) });
  assert.equal(c.fetchState, 'blocked');
  assert.match(c.dedupeKey, /^blocked:/);
  assert.ok(!JSON.stringify(c).includes('meta-data'));
});

test('GA7/A9: applyMetaResult blocked는 주소 칸 · dedupeKey · sourceKey · canonicalKey를 가린 값으로 덮는다', () => {
  const { items: [it] } = splitInput('https://news.example.co.kr/article/123?id=9', { now: NOW, rng: seeded(4) });
  const withCanon = { ...it, canonicalKey: 'news.example.co.kr/article/123' };
  const r = applyMetaResult(withCanon, { fetchState: 'blocked', reasonCode: 'redirect_blocked', displayUrl: 'https://evil.example.net/[보안상 가려진 경로]' });
  assert.equal(r.fetchState, 'blocked');
  assert.equal(r.fetchUrl, null);
  assert.match(r.dedupeKey, /^blocked:[0-9a-f]{16}$/);
  assert.equal(r.sourceKey, r.dedupeKey);
  assert.ok(!('canonicalKey' in r));
  const json = JSON.stringify(r);
  for (const bad of ['article/123', 'id=9', 'example.co.kr']) assert.ok(!json.includes(bad), bad);
});

test('GA19/A9: 일반 주소는 finalUrl이 유효하면 그 출처로 sourceKey를 바꾼다', () => {
  const { items: [it] } = splitInput('https://a.example.com/go/1', { now: NOW, rng: seeded(5) });
  assert.equal(it.sourceKey, 'example.com');
  const r = applyMetaResult(it, { fetchState: 'ok', title: '제목', finalUrl: 'https://www.other.co.kr/news/9' });
  assert.equal(r.sourceKey, 'other.co.kr');
  const bad = applyMetaResult(it, { fetchState: 'ok', title: '제목', finalUrl: 'not a url' });
  assert.equal(bad.sourceKey, 'example.com');
});

test('GA16: normalizeGoals는 유효한 기존 goalId를 지키고 없는 목표만 빈 칸을 채운다', () => {
  const r = normalizeGoals([{ goalId: 'g3', text: '구독 전환' }, { text: '결제 개선' }, { goalId: 'g3', text: '광고 줄이기' }], { now: NOW });
  assert.deepEqual(r.goals.map((g) => g.goalId), ['g3', 'g1', 'g2']);
  const r2 = normalizeGoals([{ goalId: 'g2', text: '구독 전환' }, { goalId: 'g9', text: '결제 개선' }], { now: NOW });
  assert.deepEqual(r2.goals.map((g) => g.goalId), ['g2', 'g1']);
});

test('GA17: 질의 정규화는 이름과 값을 다시 부호화해 & · = 섞인 값이 다른 주소와 겹치지 않는다', () => {
  const a = dedupeKeyOf('https://a.com/p?b=x%26c%3Dy');
  const b = dedupeKeyOf('https://a.com/p?b=x&c=y');
  assert.notEqual(a, b);
  assert.equal(a, 'a.com/p?b=x%26c%3Dy');
  assert.equal(b, 'a.com/p?b=x&c=y');
});

test('GA20: 끝 문장부호를 떼되 짝이 있는 닫는 괄호는 남긴다', () => {
  assert.equal(trimUrlTail('https://en.wikipedia.org/wiki/Foo_(bar)).'), 'https://en.wikipedia.org/wiki/Foo_(bar)');
  assert.equal(trimUrlTail('https://a.com/x),'), 'https://a.com/x');
  const { items: [it] } = splitInput('참고 (https://en.wikipedia.org/wiki/Foo_(bar)).', { now: NOW, rng: seeded(6) });
  assert.match(it.fetchUrl, /Foo_\(bar\)$/);
});

// ── dedupe ──
const mk = (id, title, extra = {}) => ({
  itemId: id, kind: 'url', title, lede: '', publishedAt: '2026-12-09T00:00:00Z', sourceKey: `${id}.test`, url: `https://${id}.example.com/a`, dedupeKey: `${id}.example.com/a`, fetchState: 'ok', dayKey: TODAY, enteredAt: NOW,
  scoreTerms: { terms: [{ term: 't', zones: ['title'] }], signals: { sentenceActionTerms: [], dateHit: null, has3Entities: true }, stats: { chars: 600, uniq3Ratio: 0.8, fillerPer1k: 0, hasByline: true, hasDate: true, citations: 1, promoFlags: { inTitle: false, inLead: false, inTail: false } }, ledeSimHash: null },
  cardPreview: { kind: 'none', facts: [] }, ...extra,
});

test('GA18: 열쇠가 기존 두 묶음에 걸치면 한 묶음으로 합친다', () => {
  const A = mk('it_a', '서울 시내 버스 노선 개편 안내', { dedupeKey: 'k1' });
  const B = mk('it_b', '지방 선거 사전 투표율 집계 결과', { dedupeKey: 'k2' });
  const C = mk('it_c', '반도체 수출 실적 전월 대비 증가', { dedupeKey: 'k1', canonicalKey: 'k2' });
  const r = dedupe([C, B, A], { now: NOW });
  assert.equal(r.keep.length, 1);
  assert.deepEqual(r.drops.filter((d) => d.reasonCode === 'dup_url').map((d) => d.itemId).sort(), ['it_b', 'it_c']);
});

test('GA23: 출처 예외는 적힌 저품질 규칙만 빼고 남은 규칙은 같은 기준(2개 이상)으로 본다', () => {
  const it = mk('it_q', '충격 이게 정말 뭘까?', { scoreTerms: { terms: [], signals: {}, stats: { chars: 500, hasByline: true, hasDate: true, uniq3Ratio: 0.8 } } });
  assert.deepEqual(promoRules(it).lq.sort(), ['LQ_CLICKBAIT', 'LQ_TEASER', 'LQ_THIN']);
  const one = promoRules(it, { exceptions: [{ sourceKey: 'it_q.test', ruleId: 'LQ_CLICKBAIT' }] });
  assert.deepEqual(one.lq.sort(), ['LQ_TEASER', 'LQ_THIN'], '예외 하나로 나머지 둘까지 풀리면 안 된다');
  const two = promoRules(it, { exceptions: [{ sourceKey: 'it_q.test', ruleId: 'LQ_CLICKBAIT' }, { sourceKey: 'it_q.test', ruleId: 'LQ_TEASER' }] });
  assert.deepEqual(two.lq, []);
  assert.ok(two.soft.includes('LQ_CLICKBAIT') && two.soft.includes('LQ_TEASER'));
  const other = promoRules(it, { exceptions: [{ sourceKey: 'else.test', ruleId: 'LQ_CLICKBAIT' }] });
  assert.equal(other.lq.length, 3);
});

test('A14: 제휴 호스트는 도메인 경계로만 맞추고, 깨진 주소에서도 던지지 않는다', () => {
  assert.equal(isAffiliateUrl('https://amzn.to/abc'), true);
  assert.equal(isAffiliateUrl('https://x.amzn.to/abc'), true);
  assert.equal(isAffiliateUrl('https://evilamzn.to/abc'), false);
  assert.equal(isAffiliateUrl('https://amzn.to.evil.com/abc'), false);
  assert.equal(isAffiliateUrl('https://shopping.naver.com/affiliate/1'), true);
  assert.equal(isAffiliateUrl('https://shopping.naver.com/affiliatex'), false);
  assert.equal(isAffiliateUrl('::not a url::'), false);
  assert.doesNotThrow(() => promoRules(mk('it_z', '제목', { url: '::not a url::' })));
  assert.ok(!promoRules(mk('it_y', '제목', { url: 'https://evilamzn.to/x' })).hard.includes('PR_AFFILIATE'));
});

// ── cap3-selector ──
const sc = (id, S, extra = {}) => ({ itemId: id, item: mk(id, `제목 ${id} ${'가나다라마바사'.slice(0, (id.length % 5) + 1)}`, extra), goalId: 'g1', kind: 'opportunity', pre: 'candidate', perGoal: { g1: 0.9 }, score: { S, G: 0.9, G_base: 0.9, A: 0.5, U: 0.5, N: 1 }, explain: { goalTerms: [], actionTerms: [], topTerms: [], dateHit: null } });

test('GA8/A2: 앞서 pending · unreadable이던 글이 이번에 읽히면 버림으로 묶지 않고 정상 채점 · 선택한다', () => {
  for (const prevDecision of ['pending', 'unreadable']) {
    const prev = { it_r: { dayKey: TODAY, decision: prevDecision, reasonCode: prevDecision === 'pending' ? 'pending' : 'fetch_failed' } };
    const r = select([sc('it_r', 0.8)], [], { now: NOW, prevDecisions: prev });
    assert.deepEqual(r.main.map((d) => d.itemId), ['it_r'], prevDecision);
  }
  const frozen = select([sc('it_r', 0.8)], [], { now: NOW, prevDecisions: { it_r: { dayKey: TODAY, decision: 'over_cap', reasonCode: 'over_cap_score' } } });
  assert.equal(frozen.main.length, 0, '진짜 버림함 글은 그대로 동결');
});

test('A15: normalizeStoredMains · rebuildState도 출처당 2장 상한을 지키고 rebuildState는 분할 검사를 다시 한다', () => {
  const same = { sourceKey: 'same.test' };
  const ds = Object.fromEntries(['it_1', 'it_2', 'it_3'].map((id, i) => [id, { itemId: id, decision: 'main', reasonCode: 'kept', sourceKey: 'same.test', pinnedByUser: false, score: { S: 0.9 - i * 0.1, U: 0.5 }, ...same }]));
  const n = normalizeStoredMains(ds);
  assert.equal(Object.values(n).filter((d) => d.decision === 'main').length, 2);
  assert.equal(n.it_3.decision, 'over_cap');
  assert.equal(n.it_3.reasonCode, 'over_cap_source');
  const st = rebuildState({}, ds);
  assert.equal(st.main.length, 2);
  assert.ok(st.main.every((d) => d.sourceKey === 'same.test'));
  assert.equal(st.drawer.over_cap[0].reasonCode, 'over_cap_source');
  assert.equal(st.check.ok, true);
  assert.equal(ds.it_3.decision, 'main', '받은 decisions 객체는 바꾸지 않는다');
  assert.ok(CAP.PER_SOURCE_MAX === 2);
});

test('GA32: 입력에 없던 itemId 복구는 숫자 · 알림 계산 전에 끝나 N = K + D, drawerTotal이 버림함과 맞는다', () => {
  const r = select([], [], { now: NOW, allItemIds: ['it_lost'] });
  assert.equal(r.drawer.over_cap.length, 1);
  assert.equal(r.stats.drawerTotal, 1);
  assert.equal(r.stats.N, r.stats.K + r.stats.D);
  assert.ok(r.notices.some((x) => x.code === 'NONE_WITH_DRAWER'));
  assert.ok(!r.notices.some((x) => x.code === 'EMPTY' || x.code === 'NOTHING_READABLE'));
  assert.equal(r.check.ok, true);
});

// ── handoff ──
function fakeLocal(init = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), map: m };
}
const fakeLocks = () => ({ request: async (_n, fn) => fn() });
const cardFor = (extra = {}) => ({ title: '구독 결제 API 공개', why: '구독 전환에 쓸 수 있습니다.', facts: ['베타는 12월 12일까지'], siteName: '에이원', sourceUrl: 'https://a1.example.com/n/1', kind: 'opportunity', sensitivity: 'daily_taste', thirdParty: false, action: { code: 'todo', line: '쓸지 말지 정해 보세요.' }, ...extra });
const entry = (id, extra = {}) => ({ v: 1, source: 'filter', handoffId: id, subjectId: 'a-1', expiresAt: new Date(NOW + 60000).toISOString(), thirdParty: false, ...extra });
const on = (ls, extra = {}) => ({ subjectId: 'a-1', persistLocal: true, enabled: true, storage: ls, locks: fakeLocks(), now: NOW, clipboard: { writeText: async () => {} }, ...extra });

test('GA24: takeHandoff는 판본 · ID · 만료 · 주체가 모두 맞을 때만 그 항목을 지운다', async () => {
  const other = { v: 1, source: 'think', handoffId: 'x_other', subjectId: 'b-2', expiresAt: new Date(NOW + 60000).toISOString(), thirdParty: false };
  const list = [entry('h_aaaaaaaaaaaa'), entry('h_bbbbbbbbbbbb', { subjectId: 'z-9' }), entry('h_cccccccccccc', { v: 2 }), other];
  const ls = fakeLocal({ [HANDOFF.KEY]: JSON.stringify(list) });
  const locks = fakeLocks();
  const before = ls.getItem(HANDOFF.KEY);
  assert.equal((await takeHandoff({ storage: ls, locks, handoffId: 'h_bbbbbbbbbbbb', subjectId: 'a-1', now: NOW })).code, 'VALUE');
  assert.equal((await takeHandoff({ storage: ls, locks, handoffId: 'h_cccccccccccc', subjectId: 'a-1', now: NOW })).code, 'VALUE');
  assert.equal(ls.getItem(HANDOFF.KEY), before, '주체 · 판본이 안 맞는 꺼내기는 아무것도 지우지 않는다');
  // GC15: 만료된 그 항목만 takeHandoff 직후 바로 지우고, 다른 유효 항목 셋은 그대로 둔다
  assert.equal((await takeHandoff({ storage: ls, locks, handoffId: 'h_aaaaaaaaaaaa', subjectId: 'a-1', now: NOW + 120000 })).code, 'RELAY_EXPIRED');
  assert.deepEqual(JSON.parse(ls.getItem(HANDOFF.KEY)).map((x) => x.handoffId), ['h_bbbbbbbbbbbb', 'h_cccccccccccc', 'x_other']);
  assert.equal((await takeHandoff({ storage: ls, locks, handoffId: 'h_aaaaaaaaaaaa', subjectId: 'a-1', now: NOW })).code, 'RELAY_EXPIRED', '지워진 항목은 다시 꺼낼 수 없다');
  // 모두 맞으면 그 항목만 지운다
  const ls2 = fakeLocal({ [HANDOFF.KEY]: JSON.stringify(list) });
  const ok = await takeHandoff({ storage: ls2, locks, handoffId: 'h_aaaaaaaaaaaa', subjectId: 'a-1', now: NOW });
  assert.equal(ok.ok, true);
  assert.deepEqual(JSON.parse(ls2.getItem(HANDOFF.KEY)).map((x) => x.handoffId), ['h_bbbbbbbbbbbb', 'h_cccccccccccc', 'x_other']);
});

test('GA25: 공용 열쇠가 깨졌거나 배열이 아니면 [ ]로 덮지 않고 STORAGE_LOCKED', async () => {
  for (const bad of ['{broken', '{"a":1}']) {
    const ls = fakeLocal({ [HANDOFF.KEY]: bad });
    const locks = fakeLocks();
    assert.equal((await takeHandoff({ storage: ls, locks, handoffId: 'h_aaaaaaaaaaaa', subjectId: 'a-1', now: NOW })).code, 'STORAGE_LOCKED');
    assert.equal((await cleanupExpired({ storage: ls, locks, now: NOW })).code, 'STORAGE_LOCKED');
    assert.equal((await removeFilterItems({ storage: ls, locks, subjectId: 'a-1' })).code, 'STORAGE_LOCKED');
    let opened = 0;
    const r = await handoffToThink({ card: cardFor(), ...on(ls), openWindow: () => { opened += 1; return {}; }, rng: seeded(7) });
    assert.equal(r.mode, 'copy');
    assert.equal(r.code, 'STORAGE_LOCKED');
    assert.equal(opened, 0);
    assert.equal(ls.getItem(HANDOFF.KEY), bad);
  }
});

test('GA26: 팝업 차단이면 기존 대기 3건이 줄지 않고, 오래된 항목 덜기는 창이 열린 뒤에만', async () => {
  const three = [entry('h_000000000001'), entry('h_000000000002'), entry('h_000000000003')];
  const ls = fakeLocal({ [HANDOFF.KEY]: JSON.stringify(three) });
  const before = ls.getItem(HANDOFF.KEY);
  // r3: 쓰기 잠금 안에서 세대가 바뀌어 있으면 저장하지 않는다
  let epoch = 0;
  const moved = await handoffToThink({ card: cardFor(), ...on(ls), getGeneration: () => ({ subjectId: on(ls).subjectId, wipeEpoch: epoch++, dayKey: 'd' }), openWindow: () => ({}), rng: seeded(6) });
  assert.equal(moved.code, 'AUTH_CHANGED');
  const blocked = await handoffToThink({ card: cardFor(), ...on(ls), openWindow: () => null, rng: seeded(8) });
  assert.equal(blocked.code, 'POPUP_BLOCKED');
  assert.equal(ls.getItem(HANDOFF.KEY), before);
  const ok = await handoffToThink({ card: cardFor(), ...on(ls), openWindow: () => ({}), rng: seeded(9) });
  assert.equal(ok.mode, 'handoff');
  const ids = JSON.parse(ls.getItem(HANDOFF.KEY)).map((x) => x.handoffId);
  assert.deepEqual(ids, ['h_000000000002', 'h_000000000003', ok.handoffId]);
});

test('GA27/A13: expiresAt이 읽히지 않으면 RELAY_EXPIRED', async () => {
  const ls = fakeLocal({ [HANDOFF.KEY]: JSON.stringify([entry('h_aaaaaaaaaaaa', { expiresAt: 'garbage' })]) });
  const r = await takeHandoff({ storage: ls, locks: fakeLocks(), handoffId: 'h_aaaaaaaaaaaa', subjectId: 'a-1', now: NOW });
  assert.deepEqual(r, { ok: false, code: 'RELAY_EXPIRED' });
  const ls2 = fakeLocal({ [HANDOFF.KEY]: JSON.stringify([entry('h_aaaaaaaaaaaa', { expiresAt: undefined })]) });
  assert.equal((await takeHandoff({ storage: ls2, locks: fakeLocks(), handoffId: 'h_aaaaaaaaaaaa', subjectId: 'a-1', now: NOW })).code, 'RELAY_EXPIRED');
});

test('GA28: 클립보드가 없거나 거절하면 복사 경로와 copyTodo 모두 ok: false', async () => {
  const reject = { writeText: async () => { throw new Error('denied'); } };
  for (const clipboard of [null, {}, reject]) {
    const r = await handoffToThink({ card: cardFor(), subjectId: 'a-1', clipboard, now: NOW });
    assert.equal(r.mode, 'copy');
    assert.equal(r.ok, false);
    const t = await copyTodo(cardFor(), clipboard);
    assert.equal(t.ok, false);
  }
  const clip = [];
  assert.equal((await handoffToThink({ card: cardFor(), subjectId: 'a-1', clipboard: { writeText: async (x) => clip.push(x) }, now: NOW })).ok, true);
  assert.equal((await copyTodo(cardFor(), { writeText: async (x) => clip.push(x) })).ok, true);
  assert.equal(clip.length, 2);
});

// ── budget ──
test('GA29: 남은 다듬기는 오늘 횟수와 이번 달 남은 원가로 살 수 있는 횟수 가운데 작은 값', () => {
  assert.equal(refineAllowance({ loggedIn: true, used: 0 }).remaining, 2);
  assert.equal(refineAllowance({ loggedIn: true, used: 0, spentMonthKrw: 1440 }).remaining, 1);
  assert.equal(refineAllowance({ loggedIn: true, used: 0, spentMonthKrw: 1450 }).remaining, 1);
  assert.equal(refineAllowance({ loggedIn: true, used: 0, spentMonthKrw: 1460 }).canRefine, false);
  assert.equal(refineAllowance({ loggedIn: true, used: 1, spentMonthKrw: 0 }).remaining, 1);
});

// ── r3 마감 ──
test('r3 GA23: 80자 미만 제3자 붙여 넣기는 원문을 한 글자도 제목에 싣지 않고, 다른 글끼리 합치지 않는다', () => {
  const mk = (text) => extractFeatures({ text, kind: 'text', thirdParty: true, now: NOW });
  const a = mk('안녕하세요 이번 주 회식은 목요일 저녁 일곱 시입니다'), b = mk('안녕하세요 다음 달 보고서 초안을 먼저 보내 드립니다');
  for (const x of [a, b]) { assert.equal(x.title, PASTE_TITLE); assert.ok(!JSON.stringify(x.cardPreview ?? {}).includes('안녕')); }
  const item = (f) => ({ title: f.title, thirdParty: true, kind: 'text', features: f.features, siteName: '', url: null });
  assert.equal(titleSim(item(a), item(b)), 0);
  assert.notEqual(titleHash(a.title, item(a)), titleHash(b.title, item(b)));
});

test('r3 GA25: 한 문장에 시작과 마감이 섞이면 날짜에 가까운 낱말로 가리고 시작일은 마감으로 쓰지 않는다', () => {
  for (const t of ['접수는 12월 11일에 시작해 마감일은 12월 30일입니다.', '12월 11일 시작, 12월 30일 마감입니다.', '신청은 12월 11일부터 12월 30일까지입니다.']) {
    const h = dateHitOf(t, NOW);
    assert.deepEqual([h?.iso, h?.kind], ['2026-12-30', 'deadline'], t);
  }
  assert.equal(dateHitOf('접수 시작은 12월 11일이고 마감은 추후 안내합니다.', NOW), null);
});

test('r3 GA27: 언론사 이름이 비교 대상이면 제목에 남기고, 그 글의 실제 매체 꼬리만 뗀다', () => {
  const t = (title, siteName, url) => ({ title, siteName, url });
  const a = t('신문 구독료 비교 - 한국일보', '가격비교', 'https://price.example.com/1'), b = t('신문 구독료 비교 - 동아일보', '가격비교', 'https://price.example.com/2');
  assert.notEqual(titleHash(a.title, a), titleHash(b.title, b));
  assert.ok(titleSim(a, b) < 1);
  const c = t('결제 수수료 인하 발표 - 한국일보', '한국일보', 'https://news.example.com/1'), d = t('결제 수수료 인하 발표', '다른매체', 'https://other.example.com/1');
  assert.equal(titleHash(c.title, c), titleHash(d.title, d));
});

test('r3 GA11 · GA38: 앞 목표를 안 주면 모두 새 목표, 주면 바뀐 목표만 갱신한다', () => {
  const raw = [{ text: '결제 기능' }, { text: '채용 소식' }];
  const first = normalizeGoals(raw, { now: NOW }).goals;
  assert.equal(first.length, 2);
  const second = normalizeGoals([{ ...first[0] }, { ...first[1], text: '채용 공고' }], { now: NOW + 5000, prev: first }).goals;
  assert.equal(second[0].updatedAt, first[0].updatedAt);
  assert.notEqual(second[1].goalVersion, first[1].goalVersion);
});

test('r3 GA33: 주소에 신원 번호가 있으면 글은 멀쩡해도 sensitive_raw로 올린다', () => {
  const { items } = splitInput('https://a.example.com/form?rrn=900101%2D1234567', { now: NOW, rng: seeded(3) });
  assert.equal(items[0].sensitivity, 'sensitive_raw');
  assert.ok(!JSON.stringify(items).includes('1234567'));
});
