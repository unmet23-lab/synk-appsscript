// SYNK Filter r1 회귀: egress · brief-script · extract 검수 지적(GA1~GA31, A1~A12)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createEgress, cleanMetric } from '../experiences/synk-filter/core/egress.mjs';
import { canRefineCard, buildRefinePayload, factLockCard, verifyRefined, numbersOf, checkBridge, slicePreservingNonces } from '../experiences/synk-filter/core/brief-script.mjs';
import { readHtmlMeta, readParagraphs, decodeEntities, isHighRisk, extractFeatures } from '../experiences/synk-filter/core/extract.mjs';

const NOW = Date.UTC(2026, 11, 9, 3);
const DAY = 86400000;
function fakeFetch(handler) {
  const calls = [];
  const f = async (url, init) => { calls.push({ url, init }); const r = await handler(url, init, calls.length); if (r instanceof Error) throw r; return { ok: r.status === 200, status: r.status, headers: { get: (k) => (r.headers || {})[k] ?? null }, json: async () => r.body }; };
  f.calls = calls;
  return f;
}
const tokenOk = { status: 200, body: { token: 't', expiresAt: new Date(NOW + DAY).toISOString() } };
const metaItem = (i, host) => ({ itemId: `it_${String(i).padStart(12, '0')}`, kind: 'url', fetchState: 'pending', url: `https://${host}/n/${i}`, fetchUrl: `https://${host}/n/${i}`, sensitivity: 'daily_taste', thirdParty: false });
const G = { subjectId: 'a', wipeEpoch: 0, dayKey: 'd' };

// ── egress ──
test('GA1: fetchMeta는 시작 세대 한 번만 잡고, 뒤 배치가 시작될 때 세대가 바뀌었으면 버린다', async () => {
  let gen = { ...G };
  const f = fakeFetch((url, init) => {
    if (url.endsWith('meta-token')) return tokenOk;
    gen = { ...gen, wipeEpoch: gen.wipeEpoch + 1 }; // 첫 배치 도중 세대가 바뀐다
    return { status: 200, body: { results: JSON.parse(init.body).urls.map((u) => ({ url: u, fetchState: 'ok' })) } };
  });
  const e = createEgress({ fetchImpl: f, now: () => NOW, sleep: async () => {}, getGeneration: () => gen });
  const items = Array.from({ length: 15 }, (_, i) => metaItem(i, `h${i}.test`));
  const got = [], gone = [];
  await e.fetchMeta(items, { onResult: (id) => got.push(id), onDiscard: (id) => gone.push(id) });
  assert.equal(got.length, 0);
  assert.equal(gone.length, 15);
});

test('A8: refine은 세대가 바뀌면 AUTH_CHANGED, 네트워크 예외는 FETCH_FAILED', async () => {
  let gen = { ...G };
  const card = { sid: 'cd_1', sensitivity: 'daily_taste', thirdParty: false, facts: [] };
  const f1 = fakeFetch(() => { gen = { ...gen, subjectId: 'b' }; return { status: 200, body: { cards: [] } }; });
  const e1 = createEgress({ fetchImpl: f1, getGeneration: () => gen });
  assert.deepEqual(await e1.refine({ idempotencyKey: 'rf_x', cards: [card] }), { ok: false, code: 'AUTH_CHANGED' });
  const f2 = fakeFetch(() => new TypeError('network'));
  const e2 = createEgress({ fetchImpl: f2, getGeneration: () => G });
  assert.deepEqual(await e2.refine({ idempotencyKey: 'rf_x', cards: [card] }), { ok: false, code: 'FETCH_FAILED' });
});

test('A8b: 서버 응답 키 metaToken · errorCode를 읽는다', async () => {
  const f = fakeFetch((url, init) => url.endsWith('meta-token') ? { status: 200, body: { metaToken: 'mt', expiresAt: new Date(NOW + DAY).toISOString() } } : { status: 200, body: { results: JSON.parse(init.body).urls.map((u) => ({ url: u, fetchState: 'ok' })) } });
  await createEgress({ fetchImpl: f, now: () => NOW, sleep: async () => {}, getGeneration: () => G }).fetchMeta([metaItem(1, 'h.test')], { onResult: () => {} });
  assert.equal(f.calls.find((c) => c.url.endsWith('/filter/meta')).init.headers.Authorization, 'Bearer mt');
  const card = { sid: 'cd_1', sensitivity: 'daily_taste', thirdParty: false, facts: [] };
  const f2 = fakeFetch(() => ({ status: 429, body: { errorCode: 'REFINE_RATE_LIMIT' } }));
  assert.deepEqual(await createEgress({ fetchImpl: f2, getGeneration: () => G }).refine({ idempotencyKey: 'rf_x', cards: [card] }), { ok: false, code: 'REFINE_RATE_LIMIT', status: 429 });
});

test('GA4: sendMetrics는 eventId · eventCode · 유한 숫자만 직렬화한다(글자 0)', async () => {
  const f = fakeFetch(() => ({ status: 200, body: {} }));
  const e = createEgress({ fetchImpl: f, getGeneration: () => G });
  const r = await e.sendMetrics([
    { eventId: 'mv_0123456789abcdef', eventCode: 'card_useful', numbers: { n: 1, bad: 'secret text', obj: { a: 1 }, arr: [1], inf: Infinity }, extra: '홍길동' },
    { eventId: 'mv_1', eventCode: 'unknown_code', numbers: {} },
    { eventId: 'x'.repeat(200), eventCode: 'card_useful', numbers: {} },
    { eventId: 42, eventCode: 'card_useful' },
  ]);
  assert.equal(r.sent, 1);
  const body = JSON.parse(f.calls[0].init.body);
  assert.deepEqual(body, { events: [{ eventId: 'mv_0123456789abcdef', eventCode: 'card_useful', numbers: { n: 1 } }] });
  assert.equal(cleanMetric(null), null);
  const none = await createEgress({ fetchImpl: f, getGeneration: () => G }).sendMetrics([{ eventId: 'a', eventCode: 'nope' }]);
  assert.equal(none.sent, 0);
  assert.equal(f.calls.length, 1);
});

test('GA9/A3: 보낼 수 없는 pending(sensitive_raw)은 SENSITIVE_BLOCKED + 가린 주소의 blocked 결과', async () => {
  const f = fakeFetch(() => tokenOk);
  const e = createEgress({ fetchImpl: f, getGeneration: () => G, now: () => NOW });
  const it = { ...metaItem(1, 'bank.test'), url: 'https://bank.test/reset?token=abcdef123456', sensitivity: 'sensitive_raw' };
  const got = [], gone = [];
  await e.fetchMeta([it], { onResult: (id, r) => got.push([id, r]), onDiscard: (id, code) => gone.push([id, code]) });
  assert.equal(f.calls.length, 0);
  assert.deepEqual(gone, [[it.itemId, 'SENSITIVE_BLOCKED']]);
  assert.equal(got[0][1].fetchState, 'blocked');
  assert.equal(got[0][1].reasonCode, 'url_pii_or_token');
  assert.ok(!got[0][1].displayUrl.includes('token=') && got[0][1].displayUrl.startsWith('https://bank.test/'));
});

test('GA30: 배치 결과는 url이 같은 것만 받고 위치로 짝짓지 않는다', async () => {
  const f = fakeFetch((url) => (url.endsWith('meta-token') ? tokenOk : { status: 200, body: { results: [{ url: 'https://other.test/x', fetchState: 'ok', title: '남의 결과' }] } }));
  const e = createEgress({ fetchImpl: f, getGeneration: () => G, now: () => NOW, sleep: async () => {} });
  const got = [];
  await e.fetchMeta([metaItem(1, 'a.test')], { onResult: (id, r) => got.push(r) });
  assert.equal(got[0].fetchState, 'unreadable');
  assert.equal(got[0].reasonCode, 'fetch_failed');
  assert.ok(!got[0].title);
});

test('GA31/A11: 재발급 실패 때 만료 토큰을 쓰지 않고 429는 백오프 재시도, 곁창은 주소마다 따로 받는다', async () => {
  let t = NOW;
  let tokenCalls = 0;
  const f = fakeFetch((url, init) => {
    if (url.endsWith('meta-token')) { tokenCalls += 1; return tokenCalls === 1 ? { status: 200, body: { token: 'old', expiresAt: new Date(NOW + 1000).toISOString() } } : tokenCalls === 2 ? { status: 429, body: {} } : { status: 200, body: { token: 'new', expiresAt: new Date(NOW + DAY).toISOString() } }; }
    return { status: 200, body: { results: JSON.parse(init.body).urls.map((u) => ({ url: u, fetchState: 'ok' })) } };
  });
  const sleeps = [];
  const e = createEgress({ fetchImpl: f, now: () => t, sleep: async (ms) => { sleeps.push(ms); }, getGeneration: () => G });
  assert.equal(await e.ensureToken(), 'old');
  t = NOW + 5000; // 만료
  await assert.rejects(e.ensureToken(), (err) => err.code === 'FETCH_RATE_LIMIT_MINUTE');
  const got = [];
  tokenCalls = 1; // 다음 재발급: 429 → 그다음 성공
  await e.fetchMeta([metaItem(1, 'a.test')], { onResult: (id, r) => got.push(r) });
  assert.deepEqual(sleeps, [15000]);
  assert.equal(got[0].fetchState, 'ok');
  const metaCalls = f.calls.filter((c) => c.url.endsWith('/filter/meta'));
  assert.ok(metaCalls.every((c) => c.init.headers.Authorization === 'Bearer new'));

  const bridge = { web: { read: async ({ url }) => { if (url.includes('/n/2')) throw new Error('boom'); return { url, fetchState: 'ok', title: 't' }; } } };
  const eb = createEgress({ bridge, getGeneration: () => G, sleep: async () => {} });
  const res = {};
  await eb.fetchMeta([metaItem(1, 'a.test'), metaItem(2, 'b.test'), metaItem(3, 'c.test')], { onResult: (id, r) => { res[id] = r.fetchState; } });
  assert.deepEqual(Object.values(res).sort(), ['ok', 'ok', 'unreadable']);
});

// ── brief-script ──
const GOAL = { goalId: 'g1', text: '솔리오 구독 전환 높이기', sensitivity: 'daily_taste', thirdParty: false };
const cardOf = (over = {}) => ({ cardId: 'cd_000000000001', goalId: 'g1', kind: 'opportunity', title: '구독 결제 API 공개', siteName: '에이원', facts: ['베타 신청은 12월 12일까지 받습니다.'], sensitivity: 'daily_taste', goalSensitivity: 'daily_taste', thirdParty: false, ...over });

test('GA2/GA3/A1: sensitive_derived 카드 · 목표, 지금 목표의 민감 · 제3자 표시는 다듬기 금지', () => {
  assert.equal(canRefineCard(cardOf()), true);
  assert.equal(canRefineCard(cardOf({ sensitivity: 'sensitive_derived' })), false);
  assert.equal(canRefineCard(cardOf({ goalSensitivity: 'sensitive_derived' })), false);
  assert.equal(canRefineCard(cardOf({ thirdParty: true })), false);
  const run = (goal) => buildRefinePayload({ cards: [cardOf()], goals: [goal], rng: () => 0.3 });
  assert.equal(run(GOAL).payload.cards.length, 1);
  for (const g of [{ ...GOAL, sensitive: true }, { ...GOAL, sensitivity: 'work_strength' }, { ...GOAL, sensitivity: 'sensitive_raw' }, { ...GOAL, thirdParty: true }]) {
    const r = run(g);
    assert.equal(r.payload.cards.length, 0);
    assert.deepEqual(r.skipped, [{ cardId: 'cd_000000000001', code: 'SENSITIVE_BLOCKED' }]);
  }
  // 목표가 지워졌으면 보내지 않는다
  assert.equal(buildRefinePayload({ cards: [cardOf()], goals: [], rng: () => 0.3 }).payload.cards.length, 0);
});

const SENT = { sid: 'cd_1', kind: 'opportunity', goalName: '솔리오 구독 전환 높이기', title: '구독료 1,500,000원 지원, 이용자 5% 증가', siteName: '에이원', facts: ['지원금은 서울시 예산입니다.'], sensitivity: 'daily_taste', thirdParty: false };
const WHY = '솔리오 구독 전환 높이기에 바로 쓸 수 있는 소식입니다.';

test('A5/GA15: facts가 배열이 아니면 invalid_facts, verifyRefined는 검증한 배열만 남긴다', () => {
  assert.equal(factLockCard(SENT, { sid: 'cd_1', why: WHY }).reason, 'invalid_facts');
  assert.equal(factLockCard(SENT, { sid: 'cd_1', why: WHY, facts: '문자열' }).reason, 'invalid_facts');
  assert.equal(factLockCard(SENT, { sid: 'cd_1', why: WHY, facts: [{ x: 1 }] }).reason, 'invalid_facts');
  const v = verifyRefined({ cards: [SENT] }, { cards: [{ sid: 'cd_1', why: WHY, facts: [] }], bridges: 'not array' });
  assert.equal(v.cards.cd_1.ok, true);
  assert.deepEqual(v.cards.cd_1.facts, []);
  assert.deepEqual(v.bridges, []);
});

test('A6/GA10: 수치는 쉼표 · 부호 · 통화/비율 단위를 보존하고 같은 단위 환산만 통과', () => {
  assert.deepEqual([...numbersOf('1,500,000원')], ['1500000:원']);
  assert.deepEqual([...numbersOf('150만 원')], ['1500000:원']);
  assert.deepEqual([...numbersOf('1,234,567')], ['1234567']);
  assert.notDeepEqual([...numbersOf('10달러')], [...numbersOf('10원')]);
  assert.notDeepEqual([...numbersOf('-5%')], [...numbersOf('5%')]);
  assert.notDeepEqual([...numbersOf('5%p')], [...numbersOf('5%')]);
  assert.deepEqual([...numbersOf('$10')], [...numbersOf('10달러')]);
  const ok = (facts) => factLockCard(SENT, { sid: 'cd_1', why: WHY, facts });
  assert.equal(ok(['구독료 150만 원을 지원합니다.']).ok, true);
  assert.equal(ok(['구독료 150만 달러를 지원합니다.']).reason, 'number');
  assert.equal(ok(['이용자가 -5% 변했습니다.']).reason, 'number');
});

test('A7/GA11: 늘다 · 줄다는 활용형만, 방향 낱말 뒤 부정은 방향을 뒤집는다', () => {
  const s = { ...SENT, title: '이용자 수가 늘었다', facts: ['오늘 혜택을 줄 수 있다.'] };
  const fl = (facts) => factLockCard(s, { sid: 'cd_1', why: WHY, facts });
  assert.equal(fl(['오늘 혜택을 줄 수 있는 소식입니다.']).ok, true);
  assert.equal(factLockCard({ ...s, facts: [] }, { sid: 'cd_1', why: WHY, facts: ['오늘 혜택을 줄 수 있는 소식입니다.'] }).reason, 'new_fact');
  assert.equal(fl(['이용자 수가 줄었습니다.']).reason, 'direction');
  const s2 = { ...SENT, title: '이용자 증가했습니다', facts: [] };
  assert.equal(factLockCard(s2, { sid: 'cd_1', why: WHY, facts: ['이용자가 증가하지 않았습니다.'] }).reason, 'direction');
  assert.equal(factLockCard(s2, { sid: 'cd_1', why: WHY, facts: ['이용자가 증가했습니다.'] }).ok, true);
});

test('GA12: 원문에 없는 한국어 고유명사(기관 · 지명)는 proper_noun', () => {
  const fl = (facts) => factLockCard(SENT, { sid: 'cd_1', why: WHY, facts });
  assert.equal(fl(['지원금은 서울시 예산입니다.']).ok, true);
  assert.equal(fl(['지원금은 부산시 예산입니다.']).reason, 'proper_noun');
  assert.equal(fl(['금융위원회가 지원합니다.']).reason, 'proper_noun');
});

test('GA13: 이음말은 구조 전환만, 새 사건 낱말 금지, 40자 이내', () => {
  for (const ok of ['다음 소식입니다.', '이어서 다음 소식으로 넘어갑니다.', '먼저 보겠습니다.', '마지막으로 정리합니다.']) assert.equal(checkBridge(ok).ok, true, ok);
  for (const bad of ['다음 소식은 행사 취소입니다.', '일정이 연기되었습니다.', '신청이 마감되었습니다.', '정부가 발표했습니다.', '이어서 놀라운 반전이 기다립니다.', '다음 소식입니다 '.repeat(6)]) assert.equal(checkBridge(bad).ok, false, bad);
});

test('A10: 다듬기 꾸러미 자르기는 넌스 토큰 한가운데를 자르지 않는다', () => {
  const tok = '⟪PII_abcdef01:phone:1⟫';
  const s = `${'가'.repeat(150)}${tok}뒤`;
  const cut = slicePreservingNonces(s, 160);
  assert.equal(cut, '가'.repeat(150));
  assert.equal(slicePreservingNonces(`${tok}abc`, 40), `${tok}abc`);
  const long = cardOf({ title: `${'제목'.repeat(76)} [연락처 1] 끝` });
  const { payload } = buildRefinePayload({ cards: [long], goals: [GOAL], rng: () => 0.3 });
  const t = payload.cards[0].title;
  assert.ok(t.length <= 160);
  assert.ok(!/⟪[^⟫]*$/.test(t), t.slice(-30));
});

// ── extract ──
test('GA5/A4: robots 여러 태그를 합치고, data-name 같은 속성에 걸리지 않는다', () => {
  const html = '<meta name="robots" content="index,follow"><meta name="robots" content="nosnippet">';
  assert.equal(readHtmlMeta(html).nosnippet, true);
  assert.equal(readHtmlMeta('<meta name="robots" content="all"><meta name="googlebot" content="none">').nosnippet, true);
  const m = readHtmlMeta('<meta data-name="og:title" name="description" content="설명"><meta property="og:title" content="진짜 제목">');
  assert.equal(m.title, '진짜 제목');
  assert.equal(m.description, '설명');
});

test('GA6: JSON-LD 어느 노드든 isAccessibleForFree false면 유료 벽(meta_only)', () => {
  const ld = (o) => `<script type="application/ld+json">${JSON.stringify(o)}</script>`;
  assert.equal(readHtmlMeta(ld({ '@type': 'WebPage', isAccessibleForFree: 'FALSE' })).isAccessibleForFree, false);
  assert.equal(readHtmlMeta(ld({ '@graph': [{ '@type': 'Organization' }, { '@type': 'WebPage', isAccessibleForFree: false }] })).isAccessibleForFree, false);
  assert.equal(readHtmlMeta(ld([{ '@type': 'NewsArticle', headline: 'h', hasPart: { '@type': 'WebPageElement', isAccessibleForFree: 'False' } }])).isAccessibleForFree, false);
  assert.equal(readHtmlMeta(ld({ '@type': 'NewsArticle', isAccessibleForFree: true })).isAccessibleForFree, true);
  const body = `<p>${'유료 기사 본문 문장입니다. '.repeat(30)}</p>`;
  const x = extractFeatures({ html: `<html><head>${ld({ '@type': 'WebPage', isAccessibleForFree: 'false' })}</head><body><article>${body}</article></body></html>`, url: 'https://a.test/x', now: NOW });
  assert.equal(x.bodyUsed, false);
});

test('GA14: 고위험 활용형(매수 추천 · 투자 권유 · 복용 권장 · 승소 확실)', () => {
  for (const s of ['이 종목 매수를 적극 추천합니다', '지금 매도해야 합니다', '해당 상품 투자를 권유합니다', '이 약 복용을 권장합니다', '처방을 추천드립니다', '이 소송은 승소가 확실합니다', '패소를 단정할 수 있습니다']) assert.equal(isHighRisk(s), true, s);
  assert.equal(isHighRisk('투자 시장 규모가 커졌습니다'), false);
});

test('GA21: article · main이 없으면 body의 p, 그것도 없으면 머리 · 탐색 · 꼬리를 뺀 글', () => {
  assert.deepEqual(readParagraphs('<html><body><nav><p>메뉴</p></nav><p>첫 문단</p><div><p>둘째 문단</p></div><footer><p>꼬리</p></footer></body></html>'), ['첫 문단', '둘째 문단']);
  assert.deepEqual(readParagraphs('<html><head><title>t</title></head><body><header>머리</header><div>본문 한 줄</div><div>본문 두 줄</div><aside>곁</aside><script>x()</script></body></html>'), ['본문 한 줄', '본문 두 줄']);
});

test('GA22: 마침표 없는 두 줄은 한 문장으로 합치지 않는다', () => {
  const memo = '오늘 정리한 메모\n신청은 12월 12일까지 받습니다\n수수료는 3% 인하됩니다\n' + '추가 설명 문장이 길게 이어집니다. '.repeat(4);
  const x = extractFeatures({ text: memo, kind: 'text', thirdParty: false, now: NOW });
  assert.ok(x.features.factSentences.includes('신청은 12월 12일까지 받습니다'), JSON.stringify(x.features.factSentences));
  assert.ok(x.features.factSentences.every((f) => !f.includes('\n')));
});

test('A12: 잘못된 숫자 문자 참조는 던지지 않고, text 제목은 가린 뒤에 자른다', () => {
  assert.doesNotThrow(() => decodeEntities('&#1114112;&#xD800;&#x110000;'));
  assert.equal(decodeEntities('&#xD800;'), '�');
  assert.equal(decodeEntities('&#65;&#x1F600;'), 'A😀');
  const title = `${'가'.repeat(50)} 010-1234-5678 연락`;
  const x = extractFeatures({ text: `${title}\n본문입니다.`, kind: 'text', thirdParty: false, now: NOW });
  assert.ok(!/\d{3,}/.test(x.title), x.title);
  assert.ok(x.title.length <= 60);
});

// ── r3 마감: Fact-Lock · 출구 · 넘김 ──
const flr = (sent, why, facts) => factLockCard({ ...SENT, ...sent }, { sid: 'cd_1', why, facts });

test('r3 카본1: 목표 이름으로 원문 사실을 뒤집지 못하고, 목표 이름이 낱말 속에 있어도 사실 줄은 그대로 견준다', () => {
  const rate = { goalName: '금리 인하', title: '한은 금리 인상', facts: ['기준 금리 인상을 결정했습니다.'] };
  const why = '금리 인하에 영향을 줄 수 있는 변화입니다.';
  assert.equal(flr(rate, why, ['기준 금리 인상을 결정했습니다.']).ok, true);
  assert.equal(flr(rate, why, ['기준 금리 인하를 결정했습니다.']).reason, 'direction');
  assert.equal(flr({ ...rate, title: '한은 금리 동결', facts: [] }, why, ['금리 인하입니다.']).ok, false, '목표에만 있는 낱말은 사실이 아니다');
  assert.equal(flr({ ...rate, title: '한은 금리 동결', facts: [] }, '금리 인하에 영향을 주는 금리 인하 소식입니다.', []).reason, 'direction');
  const usd = { goalName: '달러', title: '수수료 20달러 할인', facts: [] };
  assert.equal(flr(usd, '달러에 바로 쓸 수 있는 소식입니다.', ['수수료 20달러 할인입니다.']).ok, true);
  assert.equal(flr(usd, '수수료 20달러 할인은 달러에 쓸 수 있는 소식입니다.', []).ok, true);
  assert.equal(flr(usd, '달러에 바로 쓸 수 있는 소식입니다.', ['수수료 30달러 할인입니다.']).reason, 'number');
});

test('r3 GA10: 같은 방향의 동의어는 통과하고, 뒤집은 동의어 · 오르내림이 섞인 원문의 바꿔 말하기는 거절한다', () => {
  for (const [a, b] of [['이용자 증가', '이용자가 늘었습니다.'], ['이용자가 늘었다', '이용자가 증가했습니다.'], ['이용자 감소', '이용자가 줄었습니다.'], ['요금 인상', '요금이 올랐습니다.'], ['요금 인하', '요금을 내렸습니다.'],
    ['요금이 내렸다', '요금 인하입니다.'], ['대상 확대', '대상을 넓혔습니다.'], ['대상 축소', '대상을 줄였습니다.'], ['기간 연장', '기간을 늘렸습니다.'], ['기간 단축', '기간을 앞당겼습니다.']]) {
    assert.deepEqual(flr({ title: a, facts: [] }, WHY, [b]), { ok: true, reason: null }, `${a} → ${b}`);
  }
  for (const [a, b] of [['이용자 증가', '이용자가 줄었습니다.'], ['요금 인상, 내년 시행', '요금을 내렸습니다.'], ['기간 단축', '기간을 늘렸습니다.'], ['요금 인하되지 않았다', '요금을 내렸습니다.'],
    ['요금 인상 결정을 내렸다', '요금 인하입니다.'], ['매출 증가, 비용 감소', '비용이 늘었습니다.'], ['비용을 줄였다. 매출이 늘었다', '매출 감소입니다.'], ['요금 안내', '요금이 올랐습니다.']]) {
    assert.equal(flr({ title: a, facts: [] }, WHY, [b]).ok, false, `${a} → ${b}`);
  }
});

test('r3 GA13 · GA20: 민감 파생 항목은 네트워크 0회, 추적 질의는 떼고 보낸다', async () => {
  const bodies = [];
  const f = fakeFetch((url, init) => {
    if (url.endsWith('meta-token')) return { status: 200, body: { metaToken: 'mt', expiresAt: new Date(NOW + DAY).toISOString() } };
    bodies.push(JSON.parse(init.body).urls);
    return { status: 200, body: { results: JSON.parse(init.body).urls.map((u) => ({ url: u, fetchState: 'ok' })) } };
  });
  const e = createEgress({ fetchImpl: f, now: () => NOW, sleep: async () => {}, getGeneration: () => G });
  const got = {};
  await e.fetchMeta([{ ...metaItem(1, 'a.test'), sensitivity: 'sensitive_derived' }], { onResult: (id, r) => { got[id] = r.fetchState; } });
  assert.equal(f.calls.length, 0);
  assert.deepEqual(Object.values(got), ['unreadable'], '읽는 중에 묶이지 않는다');
  const it = { ...metaItem(2, 'b.test'), fetchUrl: 'https://b.test/x?id=7&utm_source=kakao&fbclid=abc' };
  await e.fetchMeta([it], { onResult: (id, r) => { got[id] = r.fetchState; } });
  assert.deepEqual(bodies, [['https://b.test/x?id=7']]);
  assert.equal(got[it.itemId], 'ok');
});

test('r3 GA19 · GA46: 꾸러미 세대(gen · _gen · expectedGen)가 다르면 전송 0회, 오류에는 status와 refunded를 싣는다', async () => {
  let gen = { ...G };
  const f = fakeFetch(() => ({ status: 200, body: { cards: [] } }));
  const e = createEgress({ fetchImpl: f, getGeneration: () => gen });
  const built = (g) => buildRefinePayload({ cards: [cardOf()], goals: [GOAL], rng: () => 0.3, gen: g }).payload;
  const bound = built(G), bare = built(null);
  assert.deepEqual(Object.keys(bound), ['idempotencyKey', 'cards'], '세대는 직렬화되지 않는다');
  assert.equal((await e.refine(bound)).ok, true);
  assert.equal((await e.refine(bare, { expectedGen: G })).ok, true);
  const sent = f.calls.length;
  gen = { ...G, subjectId: 'm-other' };
  for (const r of [await e.refine(bound), await e.refine(bare, { expectedGen: G }), await e.refine({ ...bare, _gen: G })]) assert.equal(r.code, 'AUTH_CHANGED');
  assert.equal(f.calls.length, sent);
  const err = async (status, body) => createEgress({ fetchImpl: fakeFetch(() => ({ status, body })), getGeneration: () => gen }).refine(bare);
  assert.deepEqual(await err(503, { errorCode: 'FETCH_FAILED', refunded: true }), { ok: false, code: 'FETCH_FAILED', status: 503, refunded: true });
  assert.deepEqual(await err(504, { errorCode: 'TIMEOUT', refunded: false }), { ok: false, code: 'TIMEOUT', status: 504, refunded: false });
});

test('r3 GA21 · GA22: 다른 탭이 지우거나 주체를 바꾸면 넘김을 쓰지 않고, 글자가 아닌 만료 시각은 지우지 않고 잠근다', async () => {
  const { handoffToThink, cleanupExpired, HANDOFF } = await import('../experiences/synk-filter/core/handoff.mjs');
  const { STORE } = await import('../experiences/synk-filter/core/storage.mjs');
  const mk = (init = {}) => { const m = new Map(Object.entries(init)); return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
  const locks = { request: async (_n, fn) => fn() };
  const meta = (o = {}) => JSON.stringify({ subjectId: 'a-me00', wipeEpoch: 3, ...o });
  const run = (storage, onOpen) => handoffToThink({ card: cardOf({ why: 'x', sourceUrl: null }), subjectId: 'a-me00', persistLocal: true, enabled: true, storage, locks, openWindow: () => { onOpen?.(); return {}; }, clipboard: null, now: NOW,
    getGeneration: () => ({ subjectId: 'a-me00', wipeEpoch: 3 }) });
  const ok = mk({ [STORE.META_KEY]: meta() });
  assert.equal((await run(ok)).mode, 'handoff');
  for (const change of [(s) => s.setItem(STORE.META_KEY, meta({ wipeEpoch: 4 })), (s) => s.setItem(STORE.META_KEY, meta({ subjectId: 'm-b' })), (s) => s.removeItem(STORE.META_KEY)]) {
    const s = mk({ [STORE.META_KEY]: meta() });
    assert.equal((await run(s, () => change(s))).code, 'AUTH_CHANGED');
    assert.equal(s.getItem(HANDOFF.KEY), null);
  }
  const broken = JSON.stringify([{ source: 'think', expiresAt: [1] }]);
  const s = mk({ [HANDOFF.KEY]: broken });
  assert.equal((await cleanupExpired({ storage: s, locks, now: NOW })).code, 'STORAGE_LOCKED');
  assert.equal(s.getItem(HANDOFF.KEY), broken);
});
