// SYNK Filter r1 검수 반영(가드 B 묶음): pii-rules GB23, url-guard B1 · B2 · GB12 · GB13 · GB21 · GB22, relevance-scorer B8 · GB24 · B10 · GB25 · B11
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { anonymize, hasPlainPii } from '../packages/synk-pii-rules/index.mjs';
import * as orig from '../desktop/renderer/solio-mentor-model.mjs';
import { guardUrl, registrableDomain, hasUrlText } from '../experiences/synk-filter/core/url-guard.mjs';
import { scoreSingle, replayProfile, applyFeedback, revertFeedback, massDiscardState, SCORE } from '../experiences/synk-filter/core/relevance-scorer.mjs';
import { dayKeyOf } from '../experiences/synk-filter/core/budget.mjs';
import { createEgress } from '../experiences/synk-filter/core/egress.mjs';

const NOW = Date.parse('2026-12-09T03:00:00Z');
const DAY = 86400000;
const reason = (u) => guardUrl(u).reasonCode;

// ── GB23 ──
test('GB23: 쌍점 없는 공동대표 칸에서 과 · 와 · 및 · 쉼표로 이은 두 번째 이름도 가린다', () => {
  for (const t of ['공동대표 김가람과 이나래', '공동대표 김가람 및 이나래', '공동대표 김가람, 이나래', '공동대표 김가람와 이나래가 설립했습니다']) {
    const r = anonymize({ text: t });
    assert.ok(!r.packet.includes('김가람') && !r.packet.includes('이나래'), `${t} → ${r.packet}`);
  }
  // 보통 말은 잇지 않는다
  assert.equal(anonymize({ text: '대표 홍길동과 회의했다' }).packet, '대표 [대표 1]과 회의했다');
  assert.equal(anonymize({ text: '대표 홍길동과 이번에 만났다' }).packet, '대표 [대표 1]과 이번에 만났다');
  assert.equal(anonymize({ text: '대표 홍길동, 그리고 직원들' }).packet, '대표 [대표 1], 그리고 직원들');
});

test('GB23: 쌍점 있는 기존 사례는 solio-mentor-model.mjs와 그대로 같고 vendor 사본은 바이트 일치', () => {
  for (const text of ['공동대표: 김민수, 박지훈', '대표자: 홍길동 / 연락처: 010-9876-5432', '공동대표: 김민수 및 박지훈', '담당자 김하은이 맡습니다.']) {
    assert.equal(JSON.stringify(anonymize({ text })), JSON.stringify(orig.anonymize({ text })), text);
  }
  assert.ok(readFileSync(new URL('../packages/synk-pii-rules/index.mjs', import.meta.url)).equals(readFileSync(new URL('../experiences/synk-filter/vendor/synk-pii-rules.mjs', import.meta.url))));
});

// ── url-guard ──
test('B1: 외톨이 %가 있어도 올바른 %XX만 골라 풀어 메일을 잡는다', () => {
  assert.equal(reason('https://a.example.com/50%/user%40gmail.com'), 'url_pii_or_token');
  assert.equal(reason('https://a.example.com/50%/x%E0%A4%A/user%40gmail.com'), 'url_pii_or_token');
  assert.equal(reason('https://a.example.com/100%25-sale/%ED%95%9C%EA%B8%80%'), null);
});

test('B2: 퍼센트 부호 · 전각으로 감싼 8 · 10 · 16진 IP도 nonstandard_ip', () => {
  for (const u of ['https://%30x7f.1/', 'https://０ｘ７ｆ.1/', 'https://0177%2e0.0.1/', 'https://２１３０７０６４３３/', 'https://０１７７.０.０.１/']) assert.equal(reason(u), 'nonstandard_ip', u);
  assert.equal(guardUrl('https://8.8.8.8/').ok, true);
});

test('GB12: 하이픈 없는 휴대폰과 유선 번호도 url_pii_or_token, 기사 숫자 ID는 통과', () => {
  for (const u of ['https://a.example.com/u/01012345678', 'https://a.example.com/c/0212345678', 'https://a.example.com/c/031-123-4567', 'https://a.example.com/c/0311234567', 'https://a.example.com/x?n=0101234567']) assert.equal(reason(u), 'url_pii_or_token', u);
  assert.equal(guardUrl('https://n.news.naver.com/article/001/0015012345').ok, true);
});

test('GB13: 한 번 쓰는 동작 경로 바로 뒤 토큰은 UUID · 슬러그 예외보다 먼저 막는다', () => {
  for (const u of ['https://a.example.com/verify/550e8400-e29b-41d4-a716-446655440000', 'https://a.example.com/reset/ab12-cd34-ef56', 'https://a.example.com/activate/9f8e7d6c5b4a',
    'https://a.example.com/unsubscribe/u-1234-abcd-ef', 'https://a.example.com/approve/req-2026-12-09-0001', 'https://a.example.com/delete/acct-77aa88bb', 'https://a.example.com/logout/s-3f9a1c2d']) {
    assert.equal(guardUrl(u).ok, false, u);
  }
  for (const slug of ['password-reset-policy-update-2026', 'how-to-unsubscribe-from-newsletters-guide']) assert.equal(guardUrl(`https://blog.example.com/posts/${slug}`).ok, true, slug);
  assert.equal(guardUrl('https://docs.example.com/confirm/overview').ok, false, '기존 직전 세그먼트 규칙 유지');
});

test('GB21: 여러 사람이 나눠 쓰는 호스팅은 세 마디가 사이트 단위', () => {
  assert.equal(registrableDomain('kim.github.io'), 'kim.github.io');
  assert.equal(registrableDomain('a.b.tistory.com'), 'b.tistory.com');
  assert.equal(registrableDomain('proj.pages.dev'), 'proj.pages.dev');
  assert.equal(registrableDomain('writer.substack.com'), 'writer.substack.com');
  assert.equal(registrableDomain('foo.medium.com'), 'foo.medium.com');
  assert.equal(registrableDomain('github.io'), 'github.io');
  assert.equal(registrableDomain('a.b.example.com'), 'example.com');
  assert.equal(registrableDomain('news.hankyung.co.kr'), 'hankyung.co.kr');
});

test('GB22: 공식이 아닌 호스트의 이름 마디가 보호 상표와 같고 최상위 도메인만 다르면 caution', () => {
  for (const u of ['https://kbstar.net/', 'https://naver.github.io/', 'https://shinhan.co/', 'https://coupang.shop/']) assert.equal(guardUrl(u).verdict, 'caution', u);
  for (const u of ['https://www.kbstar.com/', 'https://www.google.co.kr/', 'https://news.naver.com/']) assert.equal(guardUrl(u).verdict, 'safe', u);
});

// ── relevance-scorer ──
const terms = (m) => new Map(Object.entries(m).map(([t, [base, weight]]) => [t, { base, weight, origin: 'declared' }]));

test('B8: 목표마다 위험 바닥선을 먼저 적용한 최종 G로 목표를 고른다', () => {
  const goals = [{ goalId: 'g1' }, { goalId: 'g2' }];
  const model = { goals: { g1: { terms: terms({ 규제: [1.0, 0.5] }), excludeTerms: [] }, g2: { terms: terms({ 구독: [1.0, 1.0] }), excludeTerms: [] } }, sourceBias: {}, combo: {} };
  const risk = { kind: 'risk', coTerms: ['규제'] };
  const item = { itemId: 'it_1', title: 'x', publishedAt: new Date(NOW - 3600000).toISOString(),
    scoreTerms: { terms: [{ term: '규제', zones: ['title', 'lede'] }, { term: '구독', zones: ['title'] }], signals: { sentenceActionTerms: [risk, risk, risk] } } };
  const r = scoreSingle(item, { goals, model, now: NOW });
  assert.equal(r.goalId, 'g1', '바닥선 G_base 0.72가 g2의 0.55보다 크다');
  assert.equal(r.riskFloor, true);
  assert.ok(r.score.G > r.perGoal.g2);
  assert.equal(r.score.G, r.score.G_base);
});

const G1 = { goalId: 'g1', goalVersion: 'v1', text: '솔리오 구독 전환', keywords: ['구독'] };
const promo = (itemId) => ({ kind: 'rescue', itemId, goalId: 'g1', sourceKey: 'ads.test', terms: [], newTerms: [], prevDecision: 'promo_lowq', ruleIds: ['PR_WIRE'] });
const dup = (itemId, pairKey) => ({ kind: 'rescue', itemId, goalId: 'g1', sourceKey: 'a.test', terms: [], prevDecision: 'duplicate', pairKey, pairSources: ['b.test', 'a.test'] });

test('GB24 · B10: 다시 눌러 취소하거나 revertFeedback하면 ruleExceptions도 걷힌다', () => {
  const p = applyFeedback({}, promo('it_pr'), { now: NOW, goals: [G1] }).profile;
  assert.equal(p.ruleExceptions.length, 1);
  const toggled = applyFeedback(p, promo('it_pr'), { now: NOW + 1, goals: [G1] });
  assert.equal(toggled.reverted, true);
  assert.deepEqual(toggled.profile.ruleExceptions, []);
  const rv = revertFeedback(p, { itemId: 'it_pr', kind: 'rescue', dayKey: dayKeyOf(NOW), now: NOW + 1 });
  assert.equal(rv.reverted, true);
  assert.deepEqual(rv.profile.ruleExceptions, []);
  // 같은 예외를 받치는 다른 유효 사건이 있으면 남긴다
  const two = applyFeedback(p, promo('it_pr2'), { now: NOW + 2, goals: [G1] }).profile;
  assert.equal(revertFeedback(two, { itemId: 'it_pr', kind: 'rescue', dayKey: dayKeyOf(NOW), now: NOW + 3 }).profile.ruleExceptions.length, 1);
});

test('GB24 · B10: 분리 쌍 · 쌍 횟수 · 가산을 유효 사건에서 다시 맞추고, 같은 쌍은 두 번 세지 않는다', () => {
  let p = {};
  p = applyFeedback(p, dup('it_1', 'k1'), { now: NOW, goals: [G1] }).profile;
  p = applyFeedback(p, dup('it_1b', 'k1'), { now: NOW + 1, goals: [G1] }).profile;
  assert.equal(p.pairCounts['a.test|b.test'], 1, '같은 pairKey는 한 번만');
  p = applyFeedback(p, dup('it_2', 'k2'), { now: NOW + 2, goals: [G1] }).profile;
  p = applyFeedback(p, dup('it_3', 'k3'), { now: NOW + 3, goals: [G1] }).profile;
  assert.equal(p.pairCounts['a.test|b.test'], 3);
  assert.equal(p.pairBumps['a.test|b.test'], 0.1);
  assert.deepEqual(p.rescuedPairs.map((x) => x.pairKey).sort(), ['k1', 'k2', 'k3']);
  const r = revertFeedback(p, { itemId: 'it_3', kind: 'rescue', dayKey: dayKeyOf(NOW), now: NOW + 4 }).profile;
  assert.equal(r.pairCounts['a.test|b.test'], 2);
  assert.equal(r.pairBumps['a.test|b.test'], undefined);
  assert.deepEqual(r.rescuedPairs.map((x) => x.pairKey).sort(), ['k1', 'k2']);
  const t = applyFeedback(p, dup('it_3', 'k3'), { now: NOW + 5, goals: [G1] });
  assert.equal(t.reverted, true);
  assert.deepEqual(t.profile.pairCounts, r.pairCounts);
  assert.deepEqual(t.profile.rescuedPairs, r.rescuedPairs);
  // 하나만 되돌리면 같은 pairKey를 받치는 다른 사건이 남아 쌍이 유지된다
  const k1 = revertFeedback(p, { itemId: 'it_1', kind: 'rescue', dayKey: dayKeyOf(NOW), now: NOW + 6 }).profile;
  assert.ok(k1.rescuedPairs.some((x) => x.pairKey === 'k1'));
  assert.equal(k1.pairCounts['a.test|b.test'], 3);
});

test('GB25 · B11: 정지 시각은 되돌린 버림을 빼고 정한다', () => {
  const d1 = dayKeyOf(NOW - 2 * DAY), d2 = dayKeyOf(NOW - DAY);
  const ev = (ts, dayKey, extra = {}) => ({ eventId: `e${ts}`, ts, dayKey, kind: 'discard', goalId: 'g1', goalVersion: 'v1', applied: true, reverted: false, terms: [], ...extra });
  const t1 = NOW - 2 * DAY, t2 = NOW - DAY, t3 = NOW - DAY + 3600000;
  const profile = { mainLog: [{ goalId: 'g1', dayKey: d1, count: 1 }, { goalId: 'g1', dayKey: d2, count: 1 }],
    feedback: [ev(t1, d1), ev(t2, d2), ev(t3, d2, { reverted: true })] };
  const s = massDiscardState(profile, [{ goalId: 'g1', updatedAt: new Date(NOW - 10 * DAY).toISOString() }], NOW);
  assert.equal(s.g1.triggerTs, t2);
  assert.equal(s.g1.frozen, true);
});

test('GB25 · B11: 출처 편향은 유용함 · 버림을 모두 더한 뒤 한 번만 ±0.10으로 자른다', () => {
  const fb = [];
  const add = (kind, i) => fb.push({ eventId: `${kind}${i}`, ts: NOW - (i + 1) * 3600000 - (kind === 'discard' ? 5 * DAY : 0), dayKey: dayKeyOf(NOW - (kind === 'discard' ? 5 * DAY + i * DAY : i * DAY)),
    kind, goalId: 'g1', goalVersion: 'v1', applied: true, reverted: false, sourceKey: 'mix.test', terms: [] });
  for (let i = 0; i < 5; i += 1) add('discard', i);
  for (let i = 0; i < 4; i += 1) add('useful', i);
  const m = replayProfile({ feedback: fb }, [], NOW);
  const DAYMS = 86400000;
  const raw = fb.reduce((n, e) => n + (e.kind === 'useful' ? SCORE.SOURCE.useful : -SCORE.SOURCE.discard) * 0.5 ** (((NOW - e.ts) / DAYMS) / SCORE.HALF_LIFE_DAYS), 0);
  assert.ok(Math.abs(m.sourceBias['mix.test'] - Math.max(-0.1, Math.min(0.1, raw))) < 1e-6, `${m.sourceBias['mix.test']} vs ${raw}`);
  assert.ok(m.sourceBias['mix.test'] < -0.05, '버림 몫을 먼저 −0.10에 잘랐다면 −0.02 근처가 된다');
});

test('r3 공용 규칙: 빈 authority · 호스트 속 개인정보 · 표기된 주소는 막고, 기술명 · 매체명은 지나간다', () => {
  for (const u of ['https:///evil.com/a', 'https://010-1234-5678.example.com/a', 'https://example.com/?action=delete']) assert.equal(guardUrl(u).ok, false, u);
  assert.equal(guardUrl('https://example.com/news/how-to-cancel-sub').ok, true);
  assert.equal(registrableDomain('a.b.co.nz'), 'b.co.nz');
  for (const s of ['_https://a.com/x_', 'example.academy/invite/x', '한글.com/x']) assert.equal(hasUrlText(s), true, s);
  for (const s of ['Node.js/Bun', 'Next.js/React', 'UI/UX', '3.5/5']) assert.equal(hasUrlText(s), false, s);
  for (const s of ['010-1234-5678', 'a.b@mail.test', '1234-5678-9012-3456', '주민번호 900101-1234567']) assert.equal(hasPlainPii(s), true, s);
  for (const s of ['Kakao Corp.', '대표 리더십']) assert.equal(hasPlainPii(s), false, s);
});

test('r3 다듬기 출구: 주소 · 개인정보 카드와 세대가 바뀐 꾸러미는 호출 0', async () => {
  let calls = 0, epoch = 0;
  const eg = createEgress({ fetchImpl: async () => { calls += 1; return { ok: true, status: 200, json: async () => ({ cards: [] }) }; }, getGeneration: () => ({ subjectId: 'a-1', wipeEpoch: epoch, dayKey: 'd' }), now: () => NOW });
  const card = { sid: 'cd_1', kind: 'evidence', goalName: '목표', title: '소식', siteName: '매체', facts: [], sensitivity: 'daily_taste', thirdParty: false };
  for (const title of ['_example.com/reset_', '문의 010-1234-5678']) assert.equal((await eg.refine({ idempotencyKey: 'k', cards: [{ ...card, title }] })).code, 'EGRESS_BLOCKED', title);
  epoch = 1;
  assert.equal((await eg.refine({ idempotencyKey: 'k', cards: [card], gen: { subjectId: 'a-1', wipeEpoch: 0, dayKey: 'd' } })).code, 'AUTH_CHANGED');
  assert.equal(calls, 0);
});

// ── r3 마감 ──
test('r3 GA2 · GA3 · GA43: 이름 칸 라틴 이름과 다음 줄 값을 가리고, 회사 · 매체 이름과 다른 칸은 남긴다', () => {
  const out = (t) => anonymize({ text: t }).packet;
  for (const [t, secret] of [['담당자: JANE DOE', 'JANE DOE'], ['담당자\n김가람', '김가람'], ['담당자:\n김가람', '김가람'], ['고객사\n한빛상점', '한빛상점'], ['외국인등록번호:\n900101-5234567', '900101-5234567']]) {
    assert.ok(!out(t).includes(secret), `${t} → ${out(t)}`);
    if (!t.startsWith('고객사')) assert.equal(hasPlainPii(t), true, t);
    assert.equal(hasPlainPii(out(t)), false, out(t));
  }
  assert.equal(hasPlainPii('담당자: 한국일보'), false);
  const mixed = out('고객사\n외국인등록번호: 900101-5234567');
  assert.ok(mixed.includes('외국인등록번호') && !mixed.includes('5234567'), mixed);
});

test('r3 GA9 · GA34: 값 전체가 일회성 행동일 때만 막고, 로그인이 낱말인 일반 글은 지나간다', () => {
  for (const u of ['https://a.example.com/view?mode=login-history', 'https://a.example.com/login/how-to-fix-2024', 'https://a.example.com/news/magic-kingdom', 'https://a.example.com/a?type=verify-email-guide']) assert.equal(guardUrl(u).ok, true, `${u} ${reason(u)}`);
  for (const u of ['https://a.example.com/reset-password/abc123def456', 'https://a.example.com/verify/abc123def456ghi', 'https://a.example.com/magic/9f8e7d6c5b4a3210']) assert.equal(guardUrl(u).ok, false, u);
});

test('r3 GA15 · GA42: 붙어 쓴 www와 한글 도메인 주소도 주소로 보고, 이어 쓴 문장은 주소가 아니다', () => {
  for (const t of ['123www.example.com', '가www.example.com', '한글.한국/안내', 'https://a.example.com']) assert.equal(hasUrlText(t), true, t);
  for (const t of ['어제 발표했다.서울/부산 동시 시행', '3.5배 늘었습니다.', '가격은 1/2로 줄었습니다.']) assert.equal(hasUrlText(t), false, t);
});
