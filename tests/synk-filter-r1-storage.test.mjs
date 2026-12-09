// SYNK Filter 저장 r1 회귀 시험: CA1 · B6 · GB1~GB5 · B7 · GB26 · GB27 · GB28 · B4 · GB33
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { splitInput, normalizeGoals, applyMetaResult } from '../experiences/synk-filter/core/intake.mjs';
import { extractFeatures } from '../experiences/synk-filter/core/extract.mjs';
import { titleHash } from '../experiences/synk-filter/core/dedupe.mjs';
import { rescue, discardCard, markUseful } from '../experiences/synk-filter/core/cap3-selector.mjs';
import { runFilter, storableDecisions, seenEntriesOf } from '../experiences/synk-filter/core/pipeline.mjs';
import { createStorage, createReporter, mergeBundles, bundleKey, STORE, validateBundle, stripSensitiveForDisk, pruneBundle, emptyBundle, profileOf, withProfile, REPORT_CODES } from '../experiences/synk-filter/core/storage.mjs';
import { METRIC_CODES } from '../experiences/synk-filter/server/metrics-endpoint.mjs';
import { dayKeyOf } from '../experiences/synk-filter/core/budget.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FX = JSON.parse(readFileSync(path.join(HERE, 'fixtures/synk-filter/set30.json'), 'utf8'));
const NOW = Date.parse(FX.now);
const TODAY = dayKeyOf(NOW);
const GOALS = normalizeGoals(FX.goals, { now: NOW }).goals;

function seeded(seed = 1) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function loadSet30() {
  return FX.items.map((f, i) => {
    const { items: [it] } = splitInput(f.url, { now: NOW, rng: seeded(i + 1) });
    it.itemId = `it_${String(i + 1).padStart(12, '0')}`;
    if (it.fetchState !== 'pending') return it;
    if (f.fetch === 'timeout') return applyMetaResult(it, { fetchState: 'unreadable', reasonCode: 'fetch_timeout' });
    const e = extractFeatures({ html: f.html, url: it.fetchUrl, kind: it.kind, now: NOW });
    return applyMetaResult(it, { ...e, fetchState: 'ok', urlVerdict: it.urlVerdict });
  });
}
/** 표준 Storage 모양(length · key(i))의 가짜 localStorage */
function stdLocal(init = {}) {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); },
    get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null, map: m,
  };
}
const fakeLocks = () => { const names = []; return { names, request: async (name, fn) => { names.push(name); return fn(); } }; };
const disk = (ls, sid) => JSON.parse(ls.getItem(bundleKey(sid)));
const seenOf = (h) => ({ hash: h, dayKey: TODAY });

/** 화면(app.mjs persist)과 같은 경로로 하루치 번들을 만든다: 거르기 → 버리기 → 살리기 → 쓸모 있음 → mainLog */
function realRun() {
  const r = runFilter({ items: loadSet30(), goals: GOALS, now: NOW });
  let state = r.result, profile = {};
  const dis = discardCard(state, state.main[2].itemId, { goals: GOALS, profile, now: NOW }); state = dis.state; profile = dis.profile;
  const promo = state.drawer.promo_lowq.find((d) => d.reasonCode === 'promo_wire');
  const y = rescue(state, promo.itemId, { goals: GOALS, profile, now: NOW + 1 }); state = y.state; profile = y.profile;
  const u = markUseful(state, state.main[0].itemId, { goals: GOALS, profile, now: NOW + 2 }); state = u.state; profile = u.profile;
  profile = { ...profile, mainLog: [{ dayKey: TODAY, goalId: 'g1', count: 2 }] };
  return { state, profile };
}

test('GB4: 실제 화면 경로의 번들(결정 · 피드백 · 예외 · mainLog · n)은 재귀 닫힌 모양을 통과한다', async () => {
  const { state, profile } = realRun();
  const s = createStorage({ localStorage: stdLocal(), locks: fakeLocks(), now: () => NOW, rng: seeded(1) });
  assert.ok((await s.enablePersist()).ok);
  const decisions = storableDecisions(state);
  assert.ok(Object.values(decisions).some((d) => Number.isFinite(d.n)), 'dup_title · seen_before의 n이 숫자로 남는다');
  const out = await s.save((b) => withProfile({ ...b, days: { ...b.days, [TODAY]: { decisions } }, seen: [...(b.seen || []), ...seenEntriesOf(state, TODAY)] }, { ...profile, goals: GOALS }));
  assert.deepEqual(out, { ok: true, rev: 1 });
  const p = profileOf(s.load());
  assert.ok(p.feedback.length >= 2 && p.ruleExceptions.length === 1);
});

test('GB4: 중첩 객체의 모르는 칸(articleText 등)과 잘못된 n은 VALUE', () => {
  const base = () => emptyBundle();
  const dec = { itemId: 'it_1', decision: 'main', title: '제목', n: 2, scoreTerms: { terms: [{ term: '구독', zones: ['title'] }], signals: { sentenceActionTerms: [], dateHit: null, has3Entities: false }, stats: null, ledeSimHash: null }, cardPreview: { kind: 'none', facts: [] } };
  assert.equal(validateBundle({ ...base(), days: { [TODAY]: { decisions: { it_1: dec } } } }), null);
  const bad = [
    { ...base(), profile: { ...base().profile, articleText: '본문' } },
    { ...base(), profile: { ...base().profile, goals: [{ goalId: 'g1', text: 'a', articleText: '본문' }] } },
    { ...base(), days: { [TODAY]: { decisions: { it_1: { ...dec, articleText: '본문' } } } } },
    { ...base(), days: { [TODAY]: { decisions: { it_1: { ...dec, scoreTerms: { ...dec.scoreTerms, articleText: '본문' } } } } } },
    { ...base(), days: { [TODAY]: { decisions: { it_1: { ...dec, cardPreview: { kind: 'none', facts: [], articleText: 'x' } } } } } },
    { ...base(), days: { [TODAY]: { decisions: { it_1: { ...dec, n: '3' } } } } },
    { ...base(), days: { [TODAY]: { decisions: {}, articleText: 'x' } } },
    { ...base(), days: { 'not-a-day': { decisions: {} } } },
    { ...base(), seen: [{ hash: 'a', dayKey: TODAY, articleText: 'x' }] },
    { ...base(), feedback: [{ eventId: 'ev_1', articleText: 'x' }] },
    { ...base(), ruleExceptions: [{ sourceKey: 's', ruleId: 'r', ts: 1, note: 'x' }] },
    { ...base(), profile: { ...base().profile, mainLog: [{ dayKey: TODAY, goalId: 'g1', count: 1, title: 'x' }] } },
    { ...base(), seen: [{ hash: { deep: 1 }, dayKey: TODAY }] },
  ];
  for (const [i, b] of bad.entries()) assert.equal(validateBundle(b), 'VALUE', `bad[${i}]`);
});

test('GB5: 평문 신원 번호는 문자열 하나하나(값 · 열쇠)에서 찾고, 떨어진 두 문자열은 막지 않는다', () => {
  const b = emptyBundle();
  assert.equal(validateBundle({ ...b, days: { [TODAY]: { decisions: { it_1: { itemId: 'it_1', cardPreview: { kind: 'none', facts: ['연락 900101-1234567'] } } } } } }), 'VALUE');
  assert.equal(validateBundle({ ...b, profile: { ...b.profile, pairCounts: { '900101-1234567': 1 } } }), 'VALUE');
  assert.equal(validateBundle({ ...b, profile: { ...b.profile, goals: [{ goalId: 'g1', text: 'a', keywords: ['900101', '1234567'] }] } }), null);
});

test('CA1: 기기 번들은 민감 목표 · 민감 항목 · 제3자 항목과 그 결정 · 본 기록 · 피드백을 뺀 사본, 메모리는 전부', async () => {
  const goals = [
    { goalId: 'g1', text: '구독 전환', keywords: [], excludeTerms: [], sensitivity: 'daily_taste', thirdParty: false, goalVersion: 'v1', updatedAt: 'x' },
    { goalId: 'g2', text: '건강 검진 결과', keywords: [], excludeTerms: [], sensitivity: 'sensitive_derived', thirdParty: false, goalVersion: 'v2', updatedAt: 'x' },
  ];
  const d = (id, extra) => ({ itemId: id, decision: 'main', reasonCode: 'kept', goalId: 'g1', title: `제목 ${id} 소식 알림`, sensitivity: 'daily_taste', thirdParty: false, perGoal: { g1: 0.5, g2: 0.4 }, ...extra });
  const decisions = { it_a: d('it_a'), it_raw: d('it_raw', { sensitivity: 'sensitive_raw' }), it_3p: d('it_3p', { thirdParty: true }), it_g2: d('it_g2', { goalId: 'g2' }) };
  const seen = Object.values(decisions).map((x) => seenOf(titleHash(x.title)));
  const feedback = ['it_a', 'it_raw', 'it_3p', 'it_g2'].map((id, i) => ({ eventId: `ev_${i}`, ts: NOW, dayKey: TODAY, kind: 'useful', itemId: id, goalId: decisions[id].goalId }));
  const ls = stdLocal(), locks = fakeLocks();
  const s = createStorage({ localStorage: ls, locks, now: () => NOW, rng: seeded(2) });
  await s.enablePersist();
  assert.ok((await s.save((b) => ({ ...b, profile: { ...b.profile, goals, mainLog: [{ dayKey: TODAY, goalId: 'g2', count: 1 }] }, days: { [TODAY]: { decisions } }, seen, feedback, rescuedPairs: [{ pairKey: 'it_a|it_raw', ts: NOW, until: NOW + 1, sources: null }] }))).ok);
  const onDisk = disk(ls, s.meta.subjectId);
  assert.deepEqual(onDisk.profile.goals.map((g) => g.goalId), ['g1']);
  assert.deepEqual(Object.keys(onDisk.days[TODAY].decisions), ['it_a']);
  assert.deepEqual(Object.keys(onDisk.days[TODAY].decisions.it_a.perGoal), ['g1']);
  assert.deepEqual(onDisk.seen.map((x) => x.hash), [titleHash(decisions.it_a.title)]);
  assert.deepEqual(onDisk.feedback.map((e) => e.itemId), ['it_a']);
  assert.deepEqual([onDisk.profile.mainLog.length, onDisk.rescuedPairs.length], [0, 0]);
  assert.ok(!ls.getItem(bundleKey(s.meta.subjectId)).includes('건강'));
  const mem = s.load();
  assert.equal(Object.keys(mem.days[TODAY].decisions).length, 4, '세션 안 load()는 메모리 전부');
  assert.equal(mem.profile.goals.length, 2);
  assert.equal(mem.feedback.length, 4);
  // 같은 세션에서 다시 저장해도 민감 자료는 메모리에 남는다(기기 사본을 바탕으로 덮지 않음)
  await s.save((b) => ({ ...b, seen: [...b.seen, seenOf('f'.repeat(16))] }));
  assert.equal(Object.keys(s.load().days[TODAY].decisions).length, 4);
  // 다른 탭이 기기 번들을 고쳐 판이 달라져도 이 탭의 민감 자료는 되살아난다
  const other = disk(ls, s.meta.subjectId); other.rev += 5; other.seen.push(seenOf('e'.repeat(16)));
  ls.setItem(bundleKey(s.meta.subjectId), JSON.stringify(other));
  await s.save((b) => b);
  const after = s.load();
  assert.equal(Object.keys(after.days[TODAY].decisions).length, 4);
  assert.ok(after.seen.some((x) => x.hash === 'e'.repeat(16)));
  assert.equal(Object.keys(disk(ls, s.meta.subjectId).days[TODAY].decisions).length, 1);
  // 새로 열면 기기 사본만 보인다
  const s2 = createStorage({ localStorage: ls, locks, now: () => NOW });
  s2.open();
  assert.equal(Object.keys(s2.load().days[TODAY].decisions).length, 1);
  assert.equal(stripSensitiveForDisk(mem).profile.goals.length, 1);
  assert.equal(mem.profile.goals.length, 2, 'strip은 원본을 바꾸지 않는다');
});

test('B6: 같은 계정으로 다시 로그인해도 자기 기록을 지우지 않는다(메모리 · Opt-in 모두)', async () => {
  const mem = createStorage({ now: () => NOW, rng: seeded(3) });
  await mem.login('abcdef12', 'import');
  await mem.save((b) => ({ ...b, seen: [seenOf('a'.repeat(16))] }));
  for (const choice of ['wipe', 'import']) {
    const r = await mem.login('abcdef12', choice);
    assert.ok(r.ok && r.same, choice);
    assert.equal(mem.load().seen.length, 1, choice);
  }
  const ls = stdLocal(), locks = fakeLocks();
  const s = createStorage({ localStorage: ls, locks, now: () => NOW, rng: seeded(4) });
  await s.enablePersist();
  await s.login('abcdef12', 'wipe');
  await s.save((b) => ({ ...b, seen: [seenOf('b'.repeat(16))] }));
  const e = s.meta.wipeEpoch;
  assert.ok((await s.login('abcdef12', 'wipe')).same);
  assert.ok(ls.getItem(bundleKey('m-abcdef12')));
  assert.equal(s.meta.wipeEpoch, e);
});

test('GB1: 다른 계정(m-…)에서 바로 로그인하면 어느 기록도 옮기거나 지우지 않는다', async () => {
  const ls = stdLocal(), locks = fakeLocks();
  const s = createStorage({ localStorage: ls, locks, now: () => NOW, rng: seeded(5) });
  await s.enablePersist();
  await s.login('aaaaaaa1', 'wipe');
  await s.save((b) => ({ ...b, seen: [seenOf('c'.repeat(16))] }));
  const e = s.meta.wipeEpoch;
  await s.login('bbbbbbb2', 'import');
  assert.equal(s.meta.subjectId, 'm-bbbbbbb2');
  assert.equal(s.meta.wipeEpoch, e + 1);
  assert.equal(s.load().seen.length, 0, 'A의 기록을 B로 옮기지 않는다');
  assert.equal(disk(ls, 'm-aaaaaaa1').seen.length, 1, 'A의 기기 번들은 그대로');
  await s.login('aaaaaaa1', 'wipe');
  assert.equal(s.load().seen.length, 1);
  assert.equal(disk(ls, 'm-bbbbbbb2') === null || disk(ls, 'm-bbbbbbb2').seen.length === 0, true);
});

test('GB2: import 때 기기에 계정 번들이 이미 있으면 덮어쓰지 않고 합친다, 손상이면 STORAGE_LOCKED로 거절', async () => {
  const ls = stdLocal(), locks = fakeLocks();
  const existing = { ...emptyBundle(), rev: 4, seen: [seenOf('1'.repeat(16))], profile: { ...emptyBundle().profile, goals: [{ goalId: 'g1', text: '계정 목표', keywords: [], excludeTerms: [], sensitivity: 'daily_taste', thirdParty: false, goalVersion: 'v', updatedAt: 'x' }] } };
  ls.setItem(bundleKey('m-abcdef77'), JSON.stringify(existing));
  const s = createStorage({ localStorage: ls, locks, now: () => NOW, rng: seeded(6) });
  await s.enablePersist();
  await s.save((b) => ({ ...b, seen: [seenOf('2'.repeat(16))] }));
  const anon = s.meta.subjectId;
  assert.ok((await s.login('abcdef77', 'import')).ok);
  const d = disk(ls, 'm-abcdef77');
  assert.deepEqual(d.seen.map((x) => x.hash).sort(), ['1'.repeat(16), '2'.repeat(16)]);
  assert.equal(d.profile.goals[0].text, '계정 목표');
  assert.ok(d.rev > 4);
  assert.equal(ls.getItem(bundleKey(anon)), null);
  assert.equal(s.load().seen.length, 2);
  // 빈 익명 번들로 import해도 계정 번들은 남는다
  await s.logout({ explicit: false });
  assert.ok((await s.login('abcdef77', 'import')).ok);
  assert.equal(disk(ls, 'm-abcdef77').seen.length, 2);
  // 손상된 계정 번들은 덮어쓰지 않는다
  const ls2 = stdLocal({ [bundleKey('m-abcdef88')]: '{"rev":1,"oops":true}' });
  const s2 = createStorage({ localStorage: ls2, locks: fakeLocks(), now: () => NOW, rng: seeded(7) });
  await s2.enablePersist();
  assert.equal((await s2.login('abcdef88', 'import')).code, 'STORAGE_LOCKED');
  assert.equal(ls2.getItem(bundleKey('m-abcdef88')), '{"rev":1,"oops":true}');
  assert.ok(s2.meta.subjectId.startsWith('a-'));
});

test('세션 만료 logout({ explicit: false })는 비삭제지만 곧바로 익명 주체로 바꾸고 wipeEpoch + 1', async () => {
  for (const persist of [false, true]) {
    const ls = stdLocal(), locks = fakeLocks();
    const s = createStorage({ localStorage: persist ? ls : null, locks: persist ? locks : null, now: () => NOW, rng: seeded(8) });
    if (persist) await s.enablePersist();
    await s.login('abcdef55', 'wipe');
    await s.save((b) => ({ ...b, seen: [seenOf('3'.repeat(16))] }));
    const e = s.meta.wipeEpoch;
    const r = await s.logout({ explicit: false });
    assert.equal(r.wiped, false);
    assert.ok(s.meta.subjectId.startsWith('a-'), String(persist));
    assert.equal(s.meta.wipeEpoch, e + 1);
    assert.equal(s.load().seen.length, 0, '계정 A의 기록과 즉시 분리');
    if (persist) { assert.equal(disk(ls, 'm-abcdef55').seen.length, 1); assert.equal(JSON.parse(ls.getItem(STORE.META_KEY)).subjectId, s.meta.subjectId); }
    await s.login('abcdef55', 'import');
    assert.equal(s.load().seen.length, 1, '다시 로그인하면 계정 기록이 돌아온다');
  }
});

test('GB3: 잠금 안에서 최신 meta를 다시 읽어, 다른 탭이 끄거나 주체를 바꿨으면 쓰지 않는다', async () => {
  const ls = stdLocal(), locks = fakeLocks();
  const s = createStorage({ localStorage: ls, locks, now: () => NOW, rng: seeded(9) });
  await s.enablePersist();
  await s.save((b) => ({ ...b, seen: [seenOf('4'.repeat(16))] }));
  const sid = s.meta.subjectId;
  // 다른 탭이 기록 남기기를 껐다
  ls.removeItem(bundleKey(sid)); ls.removeItem(STORE.META_KEY);
  const r = await s.save((b) => ({ ...b, seen: [...b.seen, seenOf('5'.repeat(16))] }));
  assert.equal(r.code, 'STALE_META');
  assert.equal(ls.getItem(STORE.META_KEY), null, '낡은 meta를 되살리지 않는다');
  assert.equal(ls.getItem(bundleKey(sid)), null);
  assert.equal(s.meta.persistLocal, false);
  assert.ok((await s.save((b) => b)).ok, '이후에는 메모리 모드로 계속');
  assert.equal(ls.map.size, 0);
  // 다른 탭이 주체를 바꿨다
  const t = createStorage({ localStorage: ls, locks, now: () => NOW, rng: seeded(10) });
  await t.enablePersist();
  const meta = JSON.parse(ls.getItem(STORE.META_KEY));
  ls.setItem(STORE.META_KEY, JSON.stringify({ ...meta, subjectId: 'm-ffffffff', wipeEpoch: meta.wipeEpoch + 1 }));
  assert.equal((await t.save((b) => ({ ...b, seen: [seenOf('6'.repeat(16))] }))).code, 'STALE_META');
  assert.equal((await t.login('abcdef12', 'wipe')).code, 'STALE_META');
  assert.equal(JSON.parse(ls.getItem(STORE.META_KEY)).subjectId, 'm-ffffffff');
});

test('B7 · GB27: 잠김이면 save · enablePersist · login · logout 거절, 손상 값은 메모리에 넣지 않음, wipeAll은 접두 열쇠를 모두 지우고 잠김을 푼다', async () => {
  const meta = { subjectId: 'a-1', anonSubjectId: null, persistLocal: true, createdAt: 'x', wipeEpoch: 0, activeCompartment: 'personal' };
  const ls = stdLocal({
    [STORE.META_KEY]: JSON.stringify(meta), [bundleKey('a-1')]: JSON.stringify({ ...emptyBundle(), seen: [{ hash: 'x', dayKey: TODAY, articleText: '본문' }] }),
    [bundleKey('m-old')]: '{}', 'synk.filter.v1.stray': '1', 'synk-think:v1:weekly': '{"n":1}', 'synk.filterx': 'keep',
  });
  const s = createStorage({ localStorage: ls, locks: fakeLocks(), now: () => NOW, rng: seeded(11) });
  assert.equal(s.open().code, 'STORAGE_LOCKED');
  assert.deepEqual(s.load(), emptyBundle(), '손상 값은 메모리에 없다');
  assert.equal(s._memorySize(), 0);
  assert.equal((await s.save((b) => b)).code, 'STORAGE_LOCKED');
  assert.equal((await s.enablePersist()).code, 'STORAGE_LOCKED');
  assert.equal((await s.login('abcdef12', 'import')).code, 'STORAGE_LOCKED');
  assert.equal((await s.logout({ explicit: true })).code, 'STORAGE_LOCKED');
  assert.equal((await s.logout({ explicit: false })).code, 'STORAGE_LOCKED');
  assert.ok(ls.getItem(bundleKey('a-1')).includes('articleText'), '거절 중에는 덮어쓰지 않는다');
  assert.ok((await s.wipeAll()).ok);
  assert.equal(s.locked, false);
  assert.deepEqual([...ls.map.keys()].sort(), ['synk-think:v1:weekly', 'synk.filterx']);
  // 기록 남기기 꺼짐 + meta 손상(잠김)에서도 지운다
  const ls2 = stdLocal({ [STORE.META_KEY]: '{bad', [bundleKey('a-9')]: '{}', 'other.k': '1' });
  const s2 = createStorage({ localStorage: ls2, locks: fakeLocks(), now: () => NOW, rng: seeded(12) });
  assert.equal(s2.open().code, 'STORAGE_LOCKED');
  assert.equal(s2.meta.persistLocal, false);
  await s2.wipeAll();
  assert.deepEqual([...ls2.map.keys()], ['other.k']);
  assert.ok((await s2.save((b) => b)).ok, '풀린 뒤 저장 가능');
  assert.deepEqual([...ls2.map.keys()], ['other.k'], '꺼짐이면 저장은 메모리만');
  // Web Locks가 없는 브라우저 + 기록 남기기 꺼짐에서도 남은 접두 열쇠를 지운다
  const ls3 = stdLocal({ [bundleKey('a-7')]: '{}', [STORE.META_KEY]: '{}', 'other.k': '1' });
  await createStorage({ localStorage: ls3, locks: null, now: () => NOW }).wipeAll();
  assert.deepEqual([...ls3.map.keys()], ['other.k']);
});

test('GB26: 7일 보관은 dayKey >= 오늘 - 6일만(빈 날이 있어도 8일 전은 버린다)', () => {
  const shift = (n) => new Date(Date.parse(`${TODAY}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const days = Object.fromEntries([0, -1, -6, -7, -20, 1].map((n) => [shift(n), { decisions: {} }]));
  const kept = Object.keys(pruneBundle({ ...emptyBundle(), days }, NOW).days).sort();
  assert.deepEqual(kept, [shift(-6), shift(-1), shift(0)]);
});

test('GB28 · B4: REPORT_CODES는 서버 METRIC_CODES와 정확히 같고, session_summary는 totalItems · keptCards 중 하나가 필요', () => {
  assert.deepEqual([...REPORT_CODES], [...METRIC_CODES]);
  const r = createReporter({ enabled: () => true, rng: seeded(1) });
  for (const old of ['session_start', 'filter_run', 'first_feedback_ms', 'error']) assert.equal(r.report(old, { n: 1 }).code, 'VALUE');
  assert.equal(r.report('session_summary', { digestSec: 3 }).code, 'VALUE');
  assert.ok(r.report('session_summary', { totalItems: 5, keptCards: 2 }).queued);
  assert.ok(r.report('session_summary', { keptCards: 0 }).queued);
});

test('GB33: flush는 send 성공 뒤에만 큐에서 빼고, 실패 · { ok: false }면 남긴다, 큐 상한', async () => {
  let mode = 'throw';
  const sent = [];
  const r = createReporter({ enabled: () => true, rng: seeded(2), send: async (batch) => { if (mode === 'throw') throw new Error('net'); if (mode === 'no') return { ok: false }; sent.push(...batch); return { ok: true }; } });
  for (let i = 0; i < 25; i += 1) r.report('card_useful', { count: 1 });
  assert.equal((await r.flush()).ok, false);
  assert.equal(r.size, 25);
  mode = 'no';
  assert.equal((await r.flush()).ok, false);
  assert.equal(r.size, 25);
  mode = 'ok';
  assert.deepEqual(await r.flush(), { ok: true, sent: 20 });
  assert.equal(r.size, 5);
  await r.flush();
  assert.equal(r.size, 0);
  assert.equal(new Set(sent.map((e) => e.eventId)).size, 25, '중복 · 유실 없이 25건');
  for (let i = 0; i < 500; i += 1) r.report('rescue', { count: i });
  assert.equal(r.size, 200);
});

test('r1-2 보정: work_strength 일반 업무 목표는 Opt-in 시 기기에 저장 · 복원되고, sensitive_raw · sensitive_derived · sensitive 목표만 메모리 전용', async () => {
  const goals = [
    { goalId: 'g1', text: '구독 전환', keywords: [], excludeTerms: [], sensitivity: 'daily_taste', thirdParty: false, goalVersion: 'v1', updatedAt: 'x' },
    { goalId: 'g2', text: '분기 영업 보고 준비', keywords: [], excludeTerms: [], sensitivity: 'work_strength', thirdParty: false, goalVersion: 'v2', updatedAt: 'x' },
    { goalId: 'g3', text: '건강 검진 결과', keywords: [], excludeTerms: [], sensitivity: 'sensitive_derived', thirdParty: false, goalVersion: 'v3', updatedAt: 'x' },
    { goalId: 'g4', text: '진료 기록 원문', keywords: [], excludeTerms: [], sensitivity: 'sensitive_raw', thirdParty: false, goalVersion: 'v4', updatedAt: 'x' },
    { goalId: 'g5', text: '개인 상담 메모', keywords: [], excludeTerms: [], sensitivity: 'work_strength', sensitive: true, thirdParty: false, goalVersion: 'v5', updatedAt: 'x' },
  ];
  const d = (id, goalId, extra) => ({ itemId: id, decision: 'main', reasonCode: 'kept', goalId, title: `제목 ${id} 업무 소식`, sensitivity: 'daily_taste', thirdParty: false, ...extra });
  const decisions = { it_w: d('it_w', 'g2', { sensitivity: 'work_strength' }), it_s3: d('it_s3', 'g3'), it_raw: d('it_raw', 'g1', { sensitivity: 'sensitive_raw' }) };
  const ls = stdLocal(), locks = fakeLocks();
  const s = createStorage({ localStorage: ls, locks, now: () => NOW, rng: seeded(31) });
  await s.enablePersist();
  assert.ok((await s.save((b) => ({ ...b, profile: { ...b.profile, goals }, days: { [TODAY]: { decisions } } }))).ok);
  const onDisk = disk(ls, s.meta.subjectId);
  assert.deepEqual(onDisk.profile.goals.map((g) => g.goalId), ['g1', 'g2'], 'work_strength 목표는 기기에 남는다');
  assert.deepEqual(Object.keys(onDisk.days[TODAY].decisions), ['it_w'], 'work_strength 항목은 기기에 남고 민감 항목은 빠진다');
  const raw = ls.getItem(bundleKey(s.meta.subjectId));
  for (const w of ['건강', '진료', '상담']) assert.ok(!raw.includes(w), `민감 목표 글 ${w}은 기기 0바이트`);
  // 새 탭(새 인스턴스)에서 복원: 일반 업무 목표 · 항목은 되살아나고 민감 목표는 없다
  const s2 = createStorage({ localStorage: ls, locks: fakeLocks(), now: () => NOW, rng: seeded(32) });
  await s2.open?.();
  const back = s2.load();
  assert.deepEqual(back.profile.goals.map((g) => g.goalId), ['g1', 'g2']);
  assert.equal(back.profile.goals[1].sensitivity, 'work_strength');
  assert.deepEqual(Object.keys(back.days[TODAY].decisions), ['it_w']);
  // 민감 목표만 있으면 기기 사본에 목표 0개
  const only = stripSensitiveForDisk({ ...emptyBundle(), profile: { ...emptyBundle().profile, goals: goals.slice(2) } });
  assert.deepEqual(only.profile.goals, []);
});

test('r3 저장: 지운 민감 목표의 기록은 기기에 되살아나지 않고, 낡은 탭 · 지우기 실패 · 목표 병합을 지킨다', async () => {
  const ls = stdLocal(), opt = { localStorage: ls, locks: fakeLocks(), now: () => NOW };
  const s = createStorage({ ...opt, rng: seeded(3) });
  await s.enablePersist();
  const secret = { ...GOALS[0], goalId: 'g3', text: '이직 준비', sensitive: true, sensitivity: 'sensitive_derived' };
  const dec = { itemId: 'it_s', decision: 'main', title: '비밀 주제 제목', goalId: 'g3', sensitivity: 'daily_taste' };
  await s.save((b) => withProfile({ ...b, days: { [TODAY]: { decisions: { it_s: dec } } }, seen: [seenOf(titleHash(dec.title, dec))] }, { ...profileOf(b), goals: [GOALS[0], secret] }));
  assert.equal((await s.save((b) => withProfile(b, { ...profileOf(b), goals: [GOALS[0]] }))).ok, true); // 목표만 지운다
  const raw = ls.getItem(bundleKey(s.meta.subjectId));
  assert.ok(!/비밀 주제|이직 준비/.test(raw) && JSON.parse(raw).seen.length === 0, raw);
  assert.ok(JSON.stringify(s.load()).includes('비밀 주제'));
  // 다른 탭이 모두 지우면 낡은 탭은 쓰지 못하고 남은 기록도 비운다
  const other = createStorage({ ...opt, rng: seeded(4) });
  other.open();
  assert.equal((await other.wipeAll()).ok, true);
  assert.equal((await s.save((b) => b)).ok, false);
  assert.ok(![...ls.map.keys()].some((k) => k.endsWith('.bundle')));
  // 지우기가 하나라도 실패하면 잠근 채로 남는다
  const stuck = stdLocal(), t = createStorage({ localStorage: stuck, locks: fakeLocks(), now: () => NOW, rng: seeded(5) });
  await t.enablePersist();
  stuck.removeItem = () => { throw new Error('denied'); };
  assert.equal((await t.wipeAll()).code, 'STORAGE_LOCKED');
  assert.equal((await t.save((b) => b)).code, 'STORAGE_LOCKED');
  // 가져오기: 번호가 겹친 다른 목표도 둘 다 남고 결정의 goalId가 따라간다
  const m = mergeBundles(withProfile(emptyBundle(), { goals: [GOALS[0]] }), withProfile({ ...emptyBundle(), days: { [TODAY]: { decisions: { it_1: { itemId: 'it_1', goalId: GOALS[0].goalId } } } } }, { goals: [{ ...GOALS[0], text: '다른 목표', goalVersion: 'zz' }] }));
  assert.equal(m.profile.goals.length, 2);
  assert.equal(m.days[TODAY].decisions.it_1.goalId, m.profile.goals[1].goalId);
  assert.notEqual(m.profile.goals[0].goalId, m.profile.goals[1].goalId);
});

// ── r3 마감 ──
const mkGoal = (n, o = {}) => ({ goalId: `g${n}`, text: `목표 ${n}`, keywords: [], excludeTerms: [], sensitivity: 'daily_taste', thirdParty: false, goalVersion: `v${n}`, updatedAt: 'x', ...o });
const withGoals = (goals, o = {}) => ({ ...emptyBundle(), ...o, profile: { ...emptyBundle().profile, goals, ...(o.profile || {}) } });
const rescueEv = (i, o = {}) => ({ eventId: `ev_r${i}`, ts: NOW + i, dayKey: TODAY, kind: 'rescue', prevDecision: 'duplicate', applied: true, reverted: false, itemId: `it_${i}`, goalId: 'g1', pairKey: `it_${i}|it_x${i}`, pairSources: ['a.com', 'b.com'], ...o });

test('r3 카본2 · GA4 · GA29: 합친 목표는 g1~g3 최대 3개, 빠진 목표의 기록은 다른 목표 번호와 섞이지 않는다', () => {
  const dec = { it_9: { itemId: 'it_9', decision: 'main', goalId: 'g2', title: '새 소식', perGoal: { g1: 0.1, g2: 0.9 } } };
  const m = mergeBundles(withGoals([mkGoal(1), mkGoal(2)]), withGoals([mkGoal(1, { text: '새 하나', goalVersion: 'n1' }), mkGoal(2, { text: '새 둘', goalVersion: 'n2' })], { days: { [TODAY]: { decisions: dec } } }));
  assert.deepEqual(m.profile.goals.map((g) => g.goalId), ['g1', 'g2', 'g3']);
  assert.equal(m.profile.goals[2].text, '새 하나');
  const d = m.days[TODAY].decisions.it_9;
  assert.match(d.goalId, /^old-n2-/);
  assert.deepEqual(d.perGoal, { g3: 0.1 });
  assert.equal(validateBundle(m), null);
});

test('r3 GA5 · GA31: anonSubjectId가 글자가 아니면 손상으로 잠근다', () => {
  for (const anonSubjectId of [['a-abcd1234'], 7, {}]) {
    const ls = stdLocal({ [STORE.META_KEY]: JSON.stringify({ subjectId: 'm-aaaaaaaa', anonSubjectId, persistLocal: true, createdAt: 'x', wipeEpoch: 0, activeCompartment: 'personal' }) });
    assert.equal(createStorage({ localStorage: ls, locks: fakeLocks(), now: () => NOW }).open().code, 'STORAGE_LOCKED');
  }
});

test('r3 GA17 · GA30: 기기 사본에는 민감 목표 점수와 민감 피드백에서 센 출처 쌍이 남지 않는다', () => {
  const b = withGoals([mkGoal(1), mkGoal(2, { sensitivity: 'sensitive_derived' })], {
    days: { [TODAY]: { decisions: { it_1: { itemId: 'it_1', decision: 'main', goalId: 'g1', title: '소식', sensitivity: 'daily_taste', thirdParty: false, perGoal: { g1: 0.5, g2: 0.7 } } } } },
    feedback: [rescueEv(1), rescueEv(2, { goalId: 'g2' }), rescueEv(3, { goalId: 'g2' })],
    profile: { pairCounts: { 'a.com|b.com': 3, 'secret.com|b.com': 2 }, pairBumps: { 'a.com|b.com': 0.1 } },
  });
  const d = stripSensitiveForDisk(b);
  assert.deepEqual(d.days[TODAY].decisions.it_1.perGoal, { g1: 0.5 });
  assert.ok(!Object.hasOwn(d.days[TODAY].decisions.it_1, 'sensitiveGoalIds'));
  assert.deepEqual(d.profile.pairCounts, { 'a.com|b.com': 1 });
  assert.deepEqual(d.profile.pairBumps, {});
  assert.deepEqual(b.days[TODAY].decisions.it_1.perGoal, { g1: 0.5, g2: 0.7 }, '원본은 그대로');
});

test('r3 GA12: 다른 탭의 로그인을 기다린 기록 모두 지우기는 로그인한 계정 기록까지 지우고 새 익명 주체로 시작한다', async () => {
  const ls = stdLocal(), locks = fakeLocks();
  const a = createStorage({ localStorage: ls, locks, now: () => NOW, rng: seeded(1) });
  await a.enablePersist();
  await a.save(() => withGoals([mkGoal(1)]));
  const old = a.generation().subjectId;
  const b = createStorage({ localStorage: ls, locks, now: () => NOW, rng: seeded(2) });
  b.open();
  assert.ok((await b.login('aaaaaaaa', 'import')).ok);
  const epoch = b.generation().wipeEpoch;
  assert.ok((await a.wipeAll()).ok);
  const g = a.generation();
  assert.ok(g.subjectId.startsWith('a-') && g.subjectId !== old);
  assert.ok(g.wipeEpoch > epoch);
  assert.equal(ls.getItem(bundleKey('m-aaaaaaaa')), null);
  assert.ok(!JSON.stringify([...ls.map]).includes('목표 1'));
  assert.deepEqual(b.load().profile.goals, [], '낡은 탭도 앞선 기록을 보이지 않는다');
  assert.equal((await b.save((x) => x)).ok, false);
});

test('r3 GA12 보정: 로그인한 탭의 기록 모두 지우기는 회원 번호를 두고 기록 · 넘김 항목만 지운다', async () => {
  const ls = stdLocal(), locks = fakeLocks(), handoff = [];
  const a = createStorage({ localStorage: ls, locks, now: () => NOW, rng: seeded(1), onWipeHandoff: async (sid) => { handoff.push(sid); } });
  await a.enablePersist();
  assert.ok((await a.login('aaaaaaaa', 'import')).ok);
  // 기기에는 남지 않는 민감 목표까지 넣어 메모리 삭제도 함께 본다
  assert.ok((await a.save(() => withGoals([mkGoal(1), mkGoal(2, { sensitivity: 'sensitive_derived' })]))).ok);
  const b = createStorage({ localStorage: ls, locks, now: () => NOW, rng: seeded(2) });
  b.open();
  assert.equal(b.load().profile.goals.length, 1);
  const before = a.generation();
  assert.equal(before.subjectId, 'm-aaaaaaaa');
  assert.notEqual(ls.getItem(bundleKey('m-aaaaaaaa')), null);

  assert.ok((await a.wipeAll()).ok);
  const g = a.generation();
  assert.equal(g.subjectId, 'm-aaaaaaaa', '로그인 회원 번호는 그대로');
  assert.equal(g.wipeEpoch, before.wipeEpoch + 1);
  assert.equal(a._memorySize(), 0);
  assert.deepEqual(a.load(), emptyBundle());
  assert.deepEqual([...ls.map.keys()], [STORE.META_KEY], '기기에는 새 세대 meta만 남는다');
  const m = JSON.parse(ls.getItem(STORE.META_KEY));
  assert.equal(m.subjectId, 'm-aaaaaaaa');
  assert.equal(m.wipeEpoch, g.wipeEpoch);
  assert.deepEqual(handoff, ['m-aaaaaaaa']);

  // 회원 번호가 같아도 세대가 달라 낡은 탭은 앞선 기록을 보이거나 되살리지 못한다
  assert.deepEqual(b.load().profile.goals, []);
  assert.equal((await b.save(() => withGoals([mkGoal(1)]))).code, 'STALE_META');
  assert.equal(ls.getItem(bundleKey('m-aaaaaaaa')), null);
  // 지운 뒤에도 같은 계정으로 이어 쓴다
  assert.ok((await a.save(() => withGoals([mkGoal(3)]))).ok);
  assert.deepEqual(disk(ls, 'm-aaaaaaaa').profile.goals.map((x) => x.text), ['목표 3']);

  // 기록 남기기를 켜지 않은 메모리 모드도 같다
  const c = createStorage({ now: () => NOW, rng: seeded(3) });
  await c.login('bbbbbbbb', 'import');
  await c.save(() => withGoals([mkGoal(1)]));
  const e = c.generation().wipeEpoch;
  assert.ok((await c.wipeAll()).ok);
  assert.equal(c.generation().subjectId, 'm-bbbbbbbb');
  assert.equal(c.generation().wipeEpoch, e + 1);
  assert.deepEqual(c.load(), emptyBundle());
});

test('r3 GA12 보정: 다른 탭이 로그아웃한 뒤 낡은 로그인 탭이 지우면 회원 번호를 되살리지 않고 새 익명 주체로 시작한다', async () => {
  const ls = stdLocal(), locks = fakeLocks();
  const a = createStorage({ localStorage: ls, locks, now: () => NOW, rng: seeded(1) });
  await a.enablePersist();
  assert.ok((await a.login('aaaaaaaa', 'import')).ok);
  assert.ok((await a.save(() => withGoals([mkGoal(1)]))).ok);
  const b = createStorage({ localStorage: ls, locks, now: () => NOW, rng: seeded(2) });
  b.open();
  assert.ok((await b.logout()).ok);
  const epoch = b.generation().wipeEpoch;
  assert.equal(a.generation().subjectId, 'm-aaaaaaaa', 'A 탭은 아직 로그인 상태로 안다');

  assert.ok((await a.wipeAll()).ok);
  const g = a.generation();
  assert.ok(g.subjectId.startsWith('a-'));
  assert.ok(g.wipeEpoch > epoch);
  assert.equal(JSON.parse(ls.getItem(STORE.META_KEY)).subjectId, g.subjectId);
  assert.ok(!JSON.stringify([...ls.map]).includes('m-aaaaaaaa'), '기기에 로그아웃한 회원 번호가 남지 않는다');
});

test('r3 GA12 보정: 로그인한 탭이라도 손상 잠금을 푸는 지우기는 새 익명 주체로 시작한다', async () => {
  const ls = stdLocal();
  const s = createStorage({ localStorage: ls, locks: fakeLocks(), now: () => NOW, rng: seeded(1) });
  await s.enablePersist();
  await s.login('aaaaaaaa', 'import');
  ls.setItem(STORE.META_KEY, '{깨짐');
  assert.ok((await s.wipeAll()).ok);
  assert.ok(s.generation().subjectId.startsWith('a-'));
  assert.equal(s.locked, false);
  assert.equal(ls.map.size, 0);
});

test('r3 GA28 · GA32: 다른 탭이 끄거나 지웠으면 낡은 탭의 메모리를 비우고 되살리지 않는다', async () => {
  const ls = stdLocal(), locks = fakeLocks();
  const a = createStorage({ localStorage: ls, locks, now: () => NOW, rng: seeded(1) });
  await a.enablePersist();
  await a.save(() => withGoals([mkGoal(1)]));
  const b = createStorage({ localStorage: ls, locks, now: () => NOW, rng: seeded(2) });
  b.open();
  assert.equal(b.load().profile.goals.length, 1);
  assert.ok((await a.disablePersist()).ok);
  assert.equal((await b.enablePersist()).ok, false);
  assert.deepEqual(b.load().profile.goals, []);
  assert.equal(ls.map.size, 0);
});

test('r3 GA39: 열 때 정리한 오래된 기록은 기기 원본에서도 바로 빠진다', async () => {
  const ls = stdLocal(), locks = fakeLocks();
  const a = createStorage({ localStorage: ls, locks, now: () => NOW, rng: seeded(1) });
  await a.enablePersist();
  await a.save(() => withGoals([mkGoal(1)], { feedback: [{ eventId: 'ev_old', ts: NOW, dayKey: TODAY, kind: 'useful', itemId: 'it_1', goalId: 'g1' }] }));
  const sid = a.generation().subjectId;
  assert.equal(disk(ls, sid).feedback.length, 1);
  createStorage({ localStorage: ls, locks, now: () => NOW + 181 * 86400000, rng: seeded(2) }).open();
  assert.equal(disk(ls, sid).feedback.length, 0);
  assert.equal(disk(ls, sid).profile.goals.length, 1);
});

test('r3 GA18: 계정을 바로 바꾸면 앞 계정의 메모리 기록(민감 자료 포함)이 남지 않는다', async () => {
  const s = createStorage({ now: () => NOW, rng: seeded(1) });
  await s.login('aaaaaaaa', 'import');
  await s.save(() => withGoals([mkGoal(1, { sensitivity: 'sensitive_derived' })]));
  assert.ok((await s.login('bbbbbbbb', 'import')).ok);
  assert.deepEqual(s.load().profile.goals, []);
  await s.login('aaaaaaaa', 'import');
  assert.deepEqual(s.load().profile.goals, []);
});
