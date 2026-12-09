// 몽글의 하루 — 튜터가 권한 것과 그 뒤 시험 (2026-12-09)
// 장: docs/오리진/판/261207-ACADEMY-mongle-first-three-weeks.md 「튜터가 권한 것과 그 뒤」, 완료 조건 3
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RECOMMEND_REASONS, RecommendError, addRecommendation, linkSet, outcomeOf, summarizeRecs, cleanRecs,
  recordRecommendation, recordOpenedSet, readRecommendations,
} from '../experiences/mongle-app/lib/recommend.mjs';
import { STORAGE_KEY, loadRecord, saveRecord, clearPracticeRecords, freshRecord, freshState, completeOrder } from '../experiences/mongle-app/lib/progress.mjs';
import { loadTutorLines } from '../experiences/mongle-app/lib/tutor-lines.mjs';

const UB = { offsetMinutes: 480 };
const at = (key, hh = 12, mm = 0, off = 480) => {
  const [y, m, d] = key.split('-').map(Number);
  return Date.UTC(y, m - 1, d, hh, mm) - off * 60_000;
};
const D = '2027-02-01';
const D2 = '2027-02-02';
const empty = { seq: 0, list: [] };

function memoryStorage(init = {}) {
  const data = new Map(Object.entries(init));
  const log = [];
  return {
    log, data,
    getItem(k) { log.push(['get', k]); return data.has(k) ? data.get(k) : null; },
    setItem(k, v) { log.push(['set', k]); data.set(k, String(v)); },
    removeItem(k) { log.push(['remove', k]); data.delete(k); },
  };
}

test('까닭의 종류는 tutor/lines.json의 reasons 이름 그대로다', () => {
  assert.deepEqual([...RECOMMEND_REASONS].sort(), Object.keys(loadTutorLines().reasons).sort());
});

test('권함 하나는 권함 번호 · 까닭 · 보인 때 · 그 하루의 끝을 남긴다', () => {
  const shown = at(D, 9);
  const { recs, id } = addRecommendation(empty, { reason: 'unit.due' }, shown, UB);
  assert.equal(recs.list.length, 1);
  assert.deepEqual(recs.list[0], { id, reason: 'unit.due', shownAt: shown, until: at(D2, 4, 0), setId: null, openedAt: null });
  const two = addRecommendation(recs, { reason: 'unit.new' }, shown, UB);
  assert.notEqual(two.id, id);
  for (const bad of ['streak', '', null, undefined, 'unit.DUE']) assert.throws(() => addRecommendation(empty, { reason: bad }, shown, UB), RecommendError);
  assert.throws(() => addRecommendation(empty, { reason: 'idle' }, NaN, UB), RecommendError);
  // 새벽 2시에 권한 것은 전날의 하루에 속하니 그날 4시가 끝이다
  const late = addRecommendation(empty, { reason: 'idle' }, at(D2, 2), UB);
  assert.equal(late.recs.list[0].until, at(D2, 4, 0));
});

test('새벽 4시 전에 연 판은 같은 권함 번호에 이어진다', () => {
  const { recs, id } = addRecommendation(empty, { reason: 'unit.retry' }, at(D, 21), UB);
  assert.equal(outcomeOf(recs.list[0], at(D, 22)), 'pending');
  const r = linkSet(recs, { recId: id, setId: 'set-abc' }, at(D2, 3, 59));
  assert.equal(r.linked, true);
  assert.equal(r.recs.list[0].setId, 'set-abc');
  assert.equal(r.recs.list[0].openedAt, at(D2, 3, 59));
  assert.equal(outcomeOf(r.recs.list[0], at(D2, 9)), 'opened');
  // 같은 판을 두 번 이어도 그대로, 다른 판은 처음 판을 지킨다
  assert.equal(linkSet(r.recs, { recId: id, setId: 'set-abc' }, at(D2, 3, 59)).linked, true);
  const other = linkSet(r.recs, { recId: id, setId: 'set-zzz' }, at(D2, 3, 59));
  assert.equal(other.linked, false);
  assert.equal(other.recs.list[0].setId, 'set-abc');
});

test('새벽 4시가 지나도록 이어진 판이 없으면 그때 안 연 것이고, 그 뒤에는 잇지 않는다', () => {
  const { recs, id } = addRecommendation(empty, { reason: 'unit.shaky' }, at(D, 9), UB);
  assert.equal(outcomeOf(recs.list[0], at(D2, 3, 59)), 'pending');
  assert.equal(outcomeOf(recs.list[0], at(D2, 4, 0)), 'not_opened');
  const late = linkSet(recs, { recId: id, setId: 'set-late' }, at(D2, 4, 0));
  assert.equal(late.linked, false);
  assert.equal(late.recs.list[0].setId, null);
  assert.equal(outcomeOf(late.recs.list[0], at(D2, 5)), 'not_opened');
  // 거꾸로 간 시계(보인 때보다 앞)로도 잇지 않는다
  assert.equal(linkSet(recs, { recId: id, setId: 's' }, at(D, 8)).linked, false);
  for (const bad of [{ recId: 'nope', setId: 's' }, { recId: id, setId: '' }, { recId: id, setId: '   ' }, { recId: id, setId: 7 }, { recId: id, setId: 'x'.repeat(201) }]) {
    assert.throws(() => linkSet(recs, bad, at(D, 10)), RecommendError, JSON.stringify(bad).slice(0, 60));
  }
  const second = addRecommendation(recs, { reason: 'idle' }, at(D, 9), UB);
  const both = linkSet(second.recs, { recId: second.id, setId: 'k' }, at(D, 10)).recs;
  assert.deepEqual(summarizeRecs(both, at(D, 11)), { opened: 1, not_opened: 0, pending: 1 });
  assert.deepEqual(summarizeRecs(both, at(D2, 5)), { opened: 1, not_opened: 1, pending: 0 });
});

test('깨진 권함 기록은 던지지 않고 꼴이 맞는 것만 남긴다', () => {
  for (const bad of [null, 'x', [], { seq: -1, list: [] }, { seq: 1.5, list: [] }, { seq: 0, list: 'x' }]) assert.deepEqual(cleanRecs(bad), empty);
  const ok = addRecommendation(empty, { reason: 'idle' }, at(D, 9), UB).recs;
  const mixed = { seq: 1, list: [null, 5, { id: 'a', reason: 'nope', shownAt: 1, until: 2 }, { id: 'b', reason: 'idle', shownAt: 5, until: 2 },
    { id: 'c', reason: 'idle', shownAt: 1, until: 9, setId: 'x', openedAt: 99 }, ...ok.list, ...ok.list] };
  const c = cleanRecs(mixed);
  assert.deepEqual(c.list, ok.list);
  // 남은 번호보다 seq가 작아도 새 번호가 겹치지 않는다
  const next = addRecommendation({ seq: 0, list: ok.list }, { reason: 'idle' }, at(D, 9), UB);
  assert.equal(new Set(next.recs.list.map((r) => r.id)).size, 2);
  const forged = { seq: 0, list: [{ ...ok.list[0], id: `rec-${D}-1` }, { ...ok.list[0], id: `rec-${D}-2` }] };
  const n2 = addRecommendation(forged, { reason: 'idle' }, at(D, 9), UB);
  assert.equal(new Set(n2.recs.list.map((r) => r.id)).size, 3);
});

test('저장: 진도와 같은 칸 하나에 두고, 진도를 저장해도 권함이 남는다', () => {
  const store = memoryStorage();
  const id = recordRecommendation(store, { reason: 'unit.due' }, at(D, 9), UB);
  assert.equal(recordOpenedSet(store, { recId: id, setId: 'set-1' }, at(D, 10)), true);
  const rec = loadRecord(store);
  saveRecord(store, { ...rec, state: completeOrder(rec.state, 'scene', at(D, 11), UB).state });
  const list = readRecommendations(store, at(D2, 5));
  assert.equal(list.length, 1);
  assert.equal(list[0].outcome, 'opened');
  assert.equal(list[0].setId, 'set-1');
  assert.deepEqual(loadRecord(store).state.done, { 1: ['scene'] });
  assert.deepEqual([...store.data.keys()], [STORAGE_KEY]);
  assert.ok(store.log.every(([, k]) => k === STORAGE_KEY));
});

test('연습 기록 비우기 뒤에 남는 권함은 0이다', () => {
  const store = memoryStorage();
  const a = recordRecommendation(store, { reason: 'unit.due' }, at(D, 9), UB);
  recordRecommendation(store, { reason: 'day.open' }, at(D, 9), UB);
  recordOpenedSet(store, { recId: a, setId: 'set-1' }, at(D, 10));
  assert.equal(readRecommendations(store, at(D, 11)).length, 2);
  clearPracticeRecords(store);
  assert.equal(readRecommendations(store, at(D, 11)).length, 0);
  assert.deepEqual(loadRecord(store), freshRecord());
  assert.equal(store.data.size, 0);
  // 지운 뒤 예전 권함 번호로 이으려 하면 없는 번호다
  assert.throws(() => recordOpenedSet(store, { recId: a, setId: 'set-2' }, at(D, 12)), RecommendError);
  assert.deepEqual(freshRecord().state, freshState());
});

test('저장 중 실패하면 앞 권함 기록이 그대로 남는다', () => {
  const store = memoryStorage();
  recordRecommendation(store, { reason: 'unit.due' }, at(D, 9), UB);
  const before = store.data.get(STORAGE_KEY);
  const broken = { getItem: (k) => store.getItem(k), setItem() { throw new Error('QuotaExceededError'); }, removeItem() {} };
  assert.throws(() => recordRecommendation(broken, { reason: 'idle' }, at(D, 10), UB), { name: 'ProgressStoreError' });
  assert.equal(store.data.get(STORAGE_KEY), before);
  assert.equal(readRecommendations(store, at(D, 10)).length, 1);
});
