// 미리 서울 — 제품이 따로 갖는 진도와 선언 시험 (2026-12-09)
// 장: docs/오리진/판/261207-ACADEMY-mongle-first-three-weeks.md 손님 흐름 2~6, 완료 조건 2 · 3 · 6
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  STORAGE_KEY, SCHEMA, ORDERS, REQUIRED, LAST_DAY, DEFAULT_PREFS, PREF_CHOICES,
  dayKey, nextDayStart, addDays, weekdayOf, freshState, ordersFor, requiredFor,
  progressStatus, completeOrder, setPrefs, restDelayDays,
  loadRecord, saveRecord, clearPracticeRecords, freshRecord, ProgressError, ProgressStoreError,
} from '../experiences/mongle-app/lib/progress.mjs';
import { ORDERS as DAY_ORDERS, readDays } from '../experiences/mongle-app/lib/days.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const UB = { offsetMinutes: 480 }; // 울란바토르
// 울란바토르 현지 시각 → ms
const at = (key, hh = 12, mm = 0, off = 480) => {
  const [y, m, d] = key.split('-').map(Number);
  return Date.UTC(y, m - 1, d, hh, mm) - off * 60_000;
};
const START = '2027-02-01'; // 월요일

export function memoryStorage(init = {}) {
  const data = new Map(Object.entries(init));
  const log = [];
  return {
    log, data,
    getItem(k) { log.push(['get', k]); return data.has(k) ? data.get(k) : null; },
    setItem(k, v) { log.push(['set', k]); data.set(k, String(v)); },
    removeItem(k) { log.push(['remove', k]); data.delete(k); },
  };
}

// 지금 열린 것을 모두 마친다(돌아온 날이면 돌아온 날, Day면 그 Day의 차례 모두)
function playToday(state, now) {
  let s = state; const closes = [];
  for (let guard = 0; guard < 6; guard++) {
    const st = progressStatus(s, now, UB);
    if (st.open === 'return') { s = completeOrder(s, 'return', now, UB).state; continue; }
    if (st.open !== 'day') break;
    const left = st.orders.filter((o) => !st.done.includes(o));
    for (const o of left) {
      const r = completeOrder(s, o, now, UB);
      s = r.state;
      if (r.closedDay) closes.push(r);
    }
  }
  return { state: s, closes };
}

// Day 1부터 n번 Day를 하루씩 닫는다(쉬지 않은 손님)
function closeDays(n, startKey = START) {
  let s = freshState(); const all = [];
  for (let i = 0; i < n; i++) {
    const r = playToday(s, at(addDays(startKey, i), 20));
    s = r.state; all.push(...r.closes);
  }
  return { state: s, closes: all };
}

test('새벽 4시 경계: 03:59는 전날, 04:00은 그날', () => {
  assert.equal(dayKey(at('2027-02-02', 3, 59), UB), '2027-02-01');
  assert.equal(dayKey(at('2027-02-02', 4, 0), UB), '2027-02-02');
  assert.equal(dayKey(at('2027-02-02', 0, 0), UB), '2027-02-01');
  assert.equal(dayKey(at('2027-02-01', 23, 59), UB), '2027-02-01');
  // 같은 순간도 시간대가 다르면 다른 하루다: UTC 20:30 = 울란바토르 04:30(그날) = 서울 05:30 = 뉴욕 15:30(전날)
  const ms = Date.UTC(2027, 1, 1, 20, 30);
  assert.equal(dayKey(ms, { offsetMinutes: 480 }), '2027-02-02');
  assert.equal(dayKey(ms, { offsetMinutes: 540 }), '2027-02-02');
  assert.equal(dayKey(ms, { offsetMinutes: -300 }), '2027-02-01');
  // 울란바토르 03:59와 04:00 사이(UTC 19:59 / 20:00)
  assert.equal(dayKey(Date.UTC(2027, 1, 1, 19, 59), UB), '2027-02-01');
  assert.equal(dayKey(Date.UTC(2027, 1, 1, 20, 0), UB), '2027-02-02');
  // 해 바뀜과 윤달
  assert.equal(dayKey(at('2028-01-01', 3, 0), UB), '2027-12-31');
  assert.equal(dayKey(at('2028-03-01', 3, 0), UB), '2028-02-29');
  assert.equal(nextDayStart(at('2027-02-01', 23, 0), UB), at('2027-02-02', 4, 0));
  assert.equal(nextDayStart(at('2027-02-02', 3, 59), UB), at('2027-02-02', 4, 0));
  assert.equal(nextDayStart(at('2027-02-02', 4, 0), UB), at('2027-02-03', 4, 0));
});

test('시각과 시간대가 아닌 값은 이름 붙은 오류로 던진다', () => {
  for (const bad of [NaN, Infinity, 'x', null, undefined, {}]) assert.throws(() => dayKey(bad, UB), ProgressError);
  for (const off of [NaN, 10_000, '480']) assert.throws(() => dayKey(0, { offsetMinutes: off }), ProgressError);
});

test('차례 이름은 days.mjs의 ORDERS 그대로이고 Day 1은 Day 자료의 order와 같다', () => {
  assert.deepEqual([...ORDERS], DAY_ORDERS);
  const days = readDays();
  for (const d of days) assert.deepEqual(ordersFor(d.day), d.order, `Day ${d.day}`);
  for (let n = 2; n <= 20; n++) assert.deepEqual(ordersFor(n), ['morning', 'scene', 'homework', 'night']);
  assert.deepEqual(ordersFor(21), ['check']);
  assert.deepEqual(requiredFor(1), ['scene', 'homework']);
  assert.deepEqual(requiredFor(20), ['scene', 'homework']);
  assert.deepEqual(requiredFor(21), ['check']);
  for (const n of [0, -1, 22, 999, 1.5, NaN]) { assert.deepEqual(ordersFor(n), []); assert.deepEqual(requiredFor(n), []); }
});

test('처음 온 사람: Day 1이 열리고 아침 길 없이 장면 · 숙제 · 밤 정리', () => {
  const st = progressStatus(freshState(), at(START), UB);
  assert.equal(st.open, 'day');
  assert.equal(st.day, 1);
  assert.deepEqual(st.orders, ['scene', 'homework', 'night']);
  assert.equal(st.closedDays, 0);
  assert.equal(st.pickTutor, false);
  assert.equal(st.week.length, 7);
  assert.ok(st.week.every((d) => d.studied === false));
});

test('Day는 오늘 장면과 꼭 할 숙제를 마치면 닫히고, 쉬었다가 이어도 된다', () => {
  let s = freshState();
  let r = completeOrder(s, 'scene', at(START, 9), UB);
  assert.equal(r.closedDay, null);
  s = r.state;
  // 이튿날 숙제를 마쳐도 Day 1이 기다리고 있다가 닫힌다
  r = completeOrder(s, 'homework', at(addDays(START, 1), 9), UB);
  assert.equal(r.closedDay, 1);
  assert.deepEqual(r.state.closed, [{ day: 1, key: addDays(START, 1) }]);
  assert.deepEqual(r.state.opened, [{ day: 1, key: START }]);
  assert.deepEqual(r.state.studied, [START, addDays(START, 1)]);
  assert.equal(r.notices.pickTutor, true);
  // 밤 정리는 닫힌 뒤에도 할 수 있다(「더 하기」로 센다)
  const n = completeOrder(r.state, 'night', at(addDays(START, 1), 21), UB);
  assert.equal(n.closedDay, null);
  assert.equal(n.state.closed.length, 1);
  // 아침 길과 밤 정리만으로는 닫히지 않는다
  let t = freshState();
  t = playToday(t, at(START, 20)).state;
  t = completeOrder(t, 'morning', at(addDays(START, 1), 9), UB).state;
  t = completeOrder(t, 'night', at(addDays(START, 1), 9), UB).state;
  assert.equal(t.closed.length, 1);
  assert.equal(progressStatus(t, at(addDays(START, 1), 10), UB).open, 'day');
});

test('닫은 뒤 다음 새벽 4시 전에는 다음 Day가 열리지 않고 「더 하기」만 열린다', () => {
  let s = playToday(freshState(), at(START, 10)).state;
  const before = progressStatus(s, at(addDays(START, 1), 3, 59), UB);
  assert.equal(before.open, 'more');
  assert.equal(before.more, true);
  assert.deepEqual(before.orders, []);
  assert.equal(before.nextOpensAt, at(addDays(START, 1), 4, 0));
  assert.throws(() => completeOrder(s, 'morning', at(addDays(START, 1), 3, 59), UB), ProgressError);
  // 닫은 Day 1의 장면을 다시 하는 것은 「더 하기」로 센다(Day 2를 당겨 열지 않는다)
  const again = completeOrder(s, 'scene', at(START, 23), UB);
  assert.equal(again.closedDay, null);
  assert.equal(again.state.day, 2);
  s = completeOrder(s, 'more', at(START, 23), UB).state;
  assert.equal(s.closed.length, 1);
  const after = progressStatus(s, at(addDays(START, 1), 4, 0), UB);
  assert.equal(after.open, 'day');
  assert.equal(after.day, 2);
  assert.deepEqual(after.orders, ['morning', 'scene', 'homework', 'night']);
});

test('같은 순간 두 번 닫아도 한 번만 닫히고 알림도 한 번이다', () => {
  let s = closeDays(2).state;
  const now = at(addDays(START, 2), 20);
  s = completeOrder(s, 'scene', now, UB).state;
  const a = completeOrder(s, 'homework', now, UB);
  assert.equal(a.closedDay, 3);
  assert.equal(a.notices.accountInvite, true);
  const b = completeOrder(a.state, 'homework', now, UB);
  assert.equal(b.closedDay, null);
  assert.equal(b.notices.accountInvite, false);
  assert.equal(b.state.closed.length, 3);
  assert.equal(b.state.day, 4);
  // 아직 닫지 않은 Day에서 같은 차례를 두 번 해도 done이 겹치지 않는다
  let t = completeOrder(freshState(), 'scene', at(START), UB).state;
  t = completeOrder(t, 'scene', at(START), UB).state;
  assert.deepEqual(t.done[1], ['scene']);
  // 이미 보인 표가 남아 있으면(옮겨 온 기록 등) 다시 보이지 않는다
  const pre = { ...closeDays(2).state, shown: ['tutor:pick', 'invite:3'] };
  const c = playToday(pre, at(addDays(START, 2), 20)).closes[0];
  assert.equal(c.closedDay, 3);
  assert.equal(c.notices.accountInvite, false);
});

test('쉬지 않은 가상 손님은 21일째에 Day 21을 닫고, Day 21은 확인 하나로 닫힌다', () => {
  const { state, closes } = closeDays(20);
  assert.equal(state.closed.length, 20);
  const day21 = addDays(START, 20);
  const st = progressStatus(state, at(day21, 9), UB);
  assert.equal(st.day, 21);
  assert.deepEqual(st.orders, ['check']);
  for (const o of ['morning', 'scene', 'homework', 'night']) assert.throws(() => completeOrder(state, o, at(day21, 9), UB), ProgressError);
  const r = completeOrder(state, 'check', at(day21, 9), UB);
  assert.equal(r.closedDay, 21);
  assert.equal(r.state.closed.at(-1).key, day21);
  assert.equal(r.state.closed.length, 21);
  assert.equal(closes.length, 20);
  // 끝난 뒤에는 Day 22가 없고 「더 하기」만
  const end = progressStatus(r.state, at(addDays(START, 25)), UB);
  assert.equal(end.open, 'end');
  assert.equal(end.day, null);
  assert.throws(() => completeOrder(r.state, 'scene', at(addDays(START, 25)), UB), ProgressError);
  assert.equal(completeOrder(r.state, 'check', at(day21, 9), UB).closedDay, null);
  // 끝난 뒤 오래 쉬었다 와도 돌아온 날이 아니라 끝(Day 22는 이 장에 없다)
  assert.equal(progressStatus(r.state, at(addDays(START, 40)), UB).open, 'end');
});

test('계정 권유는 Day 3 · 7 · 21에서만, 주에 한 장은 7 · 14 · 21에서만, 튜터 고르기는 Day 1 뒤', () => {
  let s = freshState(); const invites = []; const weeks = []; const picks = [];
  for (let i = 0; i < 21; i++) {
    const played = playToday(s, at(addDays(START, i), 20));
    for (const r of played.closes) {
      if (r.notices.accountInvite) invites.push(r.closedDay);
      if (r.notices.weekCard) weeks.push(r.closedDay);
      if (r.notices.pickTutor) picks.push(r.closedDay);
    }
    s = played.state;
  }
  assert.deepEqual(invites, [3, 7, 21]);
  assert.deepEqual(weeks, [7, 14, 21]);
  assert.deepEqual(picks, [1]);
  assert.deepEqual(s.shown.filter((x) => x.startsWith('invite:')).sort(), ['invite:21', 'invite:3', 'invite:7']);
});

test('이틀 쉰 손님은 다음 Day, 꼭 사흘과 나흘 쉰 손님은 돌아온 날', () => {
  const s = closeDays(3).state; // 마지막 공부: START+2
  const last = addDays(START, 2);
  const come = (empty) => progressStatus(s, at(addDays(last, empty + 1), 9), UB);
  assert.equal(come(0).open, 'day');
  assert.equal(come(1).open, 'day');
  assert.equal(come(2).open, 'day');
  assert.equal(come(2).day, 4);
  assert.equal(come(3).open, 'return');
  assert.equal(come(4).open, 'return');
  assert.equal(come(30).open, 'return');
  // 4시 경계로 센다: 사흘째 밤 03:59에 오면 아직 이틀 쉰 것이다
  assert.equal(progressStatus(s, at(addDays(last, 4), 3, 59), UB).open, 'day');
  assert.equal(progressStatus(s, at(addDays(last, 4), 4, 0), UB).open, 'return');
  // 「더 하기」만 한 날도 공부한 날이다: 사이에 복습만 하면 돌아온 날이 아니다
  const t = completeOrder(s, 'more', at(addDays(last, 2), 22), UB).state;
  assert.equal(progressStatus(t, at(addDays(last, 4), 9), UB).open, 'day');
  // 아무것도 안 한 처음 온 사람은 오래 지나도 돌아온 날이 아니다
  assert.equal(progressStatus(freshState(), at(addDays(START, 99)), UB).open, 'day');
});

test('돌아온 날을 마치면 다음 Day가 바로 열리고, 닫지 않은 Day는 그대로 기다린다', () => {
  const s = closeDays(3).state;
  const back = addDays(START, 2 + 4);
  assert.throws(() => completeOrder(s, 'scene', at(back, 9), UB), ProgressError);
  const r = completeOrder(s, 'return', at(back, 9), UB);
  assert.equal(r.closedDay, null);
  assert.deepEqual(r.state.returns, [back]);
  const st = progressStatus(r.state, at(back, 9, 10), UB);
  assert.equal(st.open, 'day');
  assert.equal(st.day, 4);
  assert.equal(completeOrder(r.state, 'return', at(back, 9, 10), UB).closedDay, null); // 두 번 눌러도 된다
  // 그날 Day 4를 닫으면 다음 Day는 다음 새벽 4시
  const p = playToday(r.state, at(back, 10)).state;
  assert.equal(p.closed.at(-1).day, 4);
  assert.equal(progressStatus(p, at(back, 23), UB).open, 'more');
  assert.equal(progressStatus(p, at(addDays(back, 1), 5), UB).day, 5);
  // 장면만 하고 떠난 Day 5는 돌아온 날 뒤에 그 자리에서 이어진다
  const half = completeOrder(p, 'scene', at(addDays(back, 1), 9), UB).state;
  const back2 = addDays(back, 5);
  assert.equal(progressStatus(half, at(back2), UB).open, 'return');
  const after = completeOrder(half, 'return', at(back2), UB).state;
  const st2 = progressStatus(after, at(back2, 12, 5), UB);
  assert.equal(st2.day, 5);
  assert.deepEqual(st2.done, ['scene']);
});

test('상태와 내보내는 값 어디에도 밀린 개수와 연속 수가 없다', () => {
  const BANNED = /streak|in_?a_?row|missed|backlog|overdue|behind|gap|absen|skipped|late|(^|[^c])count|연속|밀린/i;
  const walk = (x, where) => {
    if (Array.isArray(x)) x.forEach((v, i) => walk(v, `${where}[${i}]`));
    else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) { assert.ok(!BANNED.test(k), `${where}.${k}`); walk(v, `${where}.${k}`); }
  };
  const s = closeDays(5).state;
  const last = addDays(START, 4);
  const a = progressStatus(s, at(addDays(last, 4)), UB); // 사흘 쉼
  const b = progressStatus(s, at(addDays(last, 31)), UB); // 서른 날 쉼
  for (const x of [s, a, b, completeOrder(s, 'return', at(addDays(last, 4)), UB)]) walk(x, 'out');
  // 얼마나 쉬었는지는 달력의 날짜 말고는 어떤 값으로도 갈리지 않는다
  const strip = ({ today, week, ...rest }) => rest;
  assert.deepEqual(strip(a), strip(b));
  // 닫은 Day 수는 끊겨도 줄지 않는다
  assert.equal(a.closedDays, 5);
  assert.equal(b.closedDays, 5);
  // 7일 달력은 날마다 공부했는지만 보인다
  assert.deepEqual(a.week.map((d) => d.studied), [true, true, true, false, false, false, false]);
  for (const d of a.week) assert.deepEqual(Object.keys(d).sort(), ['key', 'studied']);
});

test('선언: 출시분 열둘과 기본값이 1년 설계 표 그대로다', () => {
  assert.deepEqual(Object.keys(DEFAULT_PREFS).sort(), Object.keys(PREF_CHOICES).sort());
  assert.deepEqual(freshState().prefs, {
    restDays: [], tutor: null, tutorTalk: 'morning_night', reminders: 'up_to_twice_weekly', reminderTime: null,
    language: null, fingerGuide: 'once_per_new_frame', reduceMotion: 'system', speechRecording: 'off',
    calendar: 'shown', shareCard: 'on_tap', prefetchTomorrow: 'wifi', studyDayMeasure: 'unasked',
  });
  // 1급 장 이후의 설정(길, 빠른 걸음, 시험 회차, 모의 시간 제한, 낱말 담기)은 두지 않는다
  for (const k of Object.keys(DEFAULT_PREFS)) assert.ok(!/route|pace|fast|exam|mock|collect/i.test(k), k);
  let s = setPrefs(freshState(), { tutor: 'marin', restDays: [6, 0], language: 'mn', reminderTime: '07:30' });
  assert.equal(s.prefs.tutor, 'marin');
  assert.deepEqual(s.prefs.restDays, [0, 6]);
  s = setPrefs(s, { tutor: 'kkamong' });
  assert.equal(s.prefs.tutor, 'kkamong');
  for (const bad of [{ tutor: 'gpt' }, { restDays: [0, 1, 2] }, { restDays: [7] }, { restDays: [1, 1] }, { restDays: 'sun' },
    { reminderTime: '25:00' }, { streak: true }, { language: 'ko' }, null, []]) {
    assert.throws(() => setPrefs(freshState(), bad), ProgressError, JSON.stringify(bad));
  }
  // 튜터를 아직 안 고른 채 Day 1을 닫으면 고를 차례가 보인다
  const one = closeDays(1).state;
  assert.equal(progressStatus(one, at(addDays(START, 1)), UB).pickTutor, true);
  assert.equal(progressStatus(setPrefs(one, { tutor: 'marin' }), at(addDays(START, 1)), UB).pickTutor, false);
});

test('쉬는 요일을 고르면 Day 21에 닿는 날이 며칠 늦어지는지 센다', () => {
  assert.equal(weekdayOf(START), 1);
  assert.equal(restDelayDays({ restDays: [], start: START }), 0);
  // 월요일에 시작해 21개 Day를 하는 동안 일요일은 세 번 온다
  assert.equal(restDelayDays({ restDays: [0], start: START }), 3);
  assert.equal(restDelayDays({ restDays: [0, 6], start: START }), 8); // 주 닷새씩: 넷째 주 월요일까지 28일
  // 쉬는 요일에 시작하면 첫날부터 하루 늦다
  assert.equal(restDelayDays({ restDays: [1], start: START }), 4);
  assert.equal(restDelayDays({ restDays: [0], start: START, fromDay: 20 }), 0);
  assert.equal(restDelayDays({ restDays: [0], start: at(START, 2), offsetMinutes: 480 }), 4); // 월 02:00은 아직 일요일 — 쉬는 날에 시작해 하루 더
  for (const bad of [{ restDays: [0, 1, 2, 3, 4, 5, 6], start: START }, { start: START, fromDay: 0 }, { start: START, toDay: 22 },
    { start: START, fromDay: 5, toDay: 4 }, { start: 'nope' }]) {
    assert.throws(() => restDelayDays(bad), ProgressError, JSON.stringify(bad));
  }
});

test('이웃 입력: 큰 Day, 음수, 모르는 차례, 날짜 거꾸로', () => {
  const s = freshState();
  for (const o of ['check', 'return', 'morning', 'sing', '', null, 5]) assert.throws(() => completeOrder(s, o, at(START), UB), ProgressError, String(o));
  // 날짜가 거꾸로 가도(기기 시계를 되돌림) 앞서 닫은 날보다 앞이면 「더 하기」만이고, 닫은 날이 뒤섞이지 않는다
  const one = closeDays(3).state;
  const back = progressStatus(one, at(START, 9), UB);
  assert.equal(back.open, 'more');
  assert.equal(completeOrder(one, 'more', at(addDays(START, -10)), UB).state.studied[0], addDays(START, -10));
  // 거꾸로 간 시계로 오래 쉰 것처럼 보이지 않는다
  assert.notEqual(progressStatus(one, at(addDays(START, -30)), UB).open, 'return');
});

test('저장: 칸은 하나이고, 읽고 쓴 뒤 그대로 돌아온다', () => {
  const store = memoryStorage();
  let rec = loadRecord(store);
  assert.deepEqual(rec, freshRecord());
  const s = setPrefs(closeDays(8).state, { tutor: 'marin', restDays: [0] });
  saveRecord(store, { ...rec, state: s });
  rec = loadRecord(store);
  assert.deepEqual(rec.state, s);
  assert.deepEqual([...store.data.keys()], [STORAGE_KEY]);
  assert.equal(JSON.parse(store.data.get(STORAGE_KEY)).schema, SCHEMA);
  assert.ok(store.log.every(([, k]) => k === STORAGE_KEY));
});

test('한글 단계의 로컬 진도 칸을 읽지도 쓰지도 않는다(저장소 기록과 코드)', () => {
  const HANGUL_KEY = ['synk', 'hangul-stage', 'v1'].join('.');
  const store = memoryStorage({ [HANGUL_KEY]: JSON.stringify({ unlocked: 99 }) });
  let rec = loadRecord(store);
  rec = { ...rec, state: closeDays(4).state };
  saveRecord(store, rec);
  loadRecord(store);
  clearPracticeRecords(store);
  assert.ok(store.log.length > 0);
  assert.ok(store.log.every(([, k]) => k !== HANGUL_KEY), JSON.stringify(store.log));
  assert.equal(store.data.get(HANGUL_KEY), JSON.stringify({ unlocked: 99 }));
  // 몽글 앱 코드 전체에 그 칸 이름과 한글 단계 간격표를 가져오는 줄이 없다
  const files = [];
  const walkDir = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walkDir(p); else if (/\.(mjs|js|cjs|html|json)$/.test(e.name)) files.push(p); } };
  walkDir(path.join(ROOT, 'experiences/mongle-app'));
  assert.ok(files.some((f) => f.endsWith('progress.mjs')));
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8');
    assert.ok(!src.includes(HANGUL_KEY), `${f}에 한글 단계 진도 칸 이름이 있다`);
    assert.ok(!/(import|require)[^\n]*hangul-stage/.test(src), `${f}가 한글 단계 코드를 가져온다`);
    assert.ok(!/(import|require)[^\n]*\bSTEPS\b|\bSTEPS\b[^\n]*from/.test(src), `${f}가 STEPS를 가져온다`);
  }
});

test('깨진 저장 값, 빈 값, 모르는 판에서 던지지 않고 처음 온 사람으로 시작한다', () => {
  const good = JSON.parse(JSON.stringify({ schema: SCHEMA, progress: (({ prefs, ...p }) => p)(closeDays(3).state), prefs: DEFAULT_PREFS, recs: { seq: 0, list: [] } }));
  const variants = [
    null, '', '{', 'null', '[]', '42', '"x"', 'undefined',
    JSON.stringify({ schema: 'mongle-day-progress/2', progress: good.progress }),
    JSON.stringify({ ...good, schema: undefined }),
    JSON.stringify({ ...good, progress: { ...good.progress, day: -1 } }),
    JSON.stringify({ ...good, progress: { ...good.progress, day: 999 } }),
    JSON.stringify({ ...good, progress: { ...good.progress, day: 1.5 } }),
    JSON.stringify({ ...good, progress: { ...good.progress, day: 10 } }), // 닫은 학습일과 안 맞음
    JSON.stringify({ ...good, progress: { ...good.progress, closed: [{ day: 1, key: '2027-02-30' }, ...good.progress.closed.slice(1)] } }),
    JSON.stringify({ ...good, progress: { ...good.progress, closed: [...good.progress.closed].reverse().map((c, i) => ({ ...c, day: i + 1 })) } }),
    JSON.stringify({ ...good, progress: { ...good.progress, studied: ['어제'] } }),
    JSON.stringify({ ...good, progress: { ...good.progress, done: { 2: ['dance'] } } }),
    JSON.stringify({ ...good, progress: { ...good.progress, done: { '-1': [] } } }),
    JSON.stringify({ ...good, progress: { ...good.progress, done: { 2: ['scene'] } } }).replace('"2":', '"__proto__":'),
    JSON.stringify({ ...good, progress: 'x' }),
  ];
  for (const v of variants) {
    const store = memoryStorage(v == null ? {} : { [STORAGE_KEY]: v });
    let rec;
    assert.doesNotThrow(() => { rec = loadRecord(store); }, String(v));
    assert.deepEqual(rec, freshRecord(), String(v).slice(0, 80));
  }
  // 저장소가 없거나 getItem이 던져도
  assert.deepEqual(loadRecord(null), freshRecord());
  assert.deepEqual(loadRecord({ getItem() { throw new Error('SecurityError'); } }), freshRecord());
  // 선언 하나가 깨졌으면 그 설정만 기본값으로(진도는 지킨다)
  const store = memoryStorage({ [STORAGE_KEY]: JSON.stringify({ ...good, prefs: { ...DEFAULT_PREFS, tutor: 'gpt', language: 'mn', calendar: 7 } }) });
  const rec = loadRecord(store);
  assert.equal(rec.state.closed.length, 3);
  assert.equal(rec.state.prefs.tutor, null);
  assert.equal(rec.state.prefs.language, 'mn');
  assert.equal(rec.state.prefs.calendar, 'shown');
  // 제대로 된 값은 그대로 읽힌다(위 변형들이 「다 버림」 때문에 지나간 것이 아님을 확인)
  assert.equal(loadRecord(memoryStorage({ [STORAGE_KEY]: JSON.stringify(good) })).state.closed.length, 3);
});

test('저장 중간에 실패하면 앞 값이 그대로 남고 이름 붙은 오류가 난다', () => {
  const store = memoryStorage();
  const three = { ...freshRecord(), state: closeDays(3).state };
  saveRecord(store, three);
  const before = store.data.get(STORAGE_KEY);
  const broken = { ...store, setItem() { throw new Error('QuotaExceededError'); }, removeItem() { throw new Error('nope'); } };
  assert.throws(() => saveRecord(broken, { ...three, state: closeDays(5).state }), (e) => e instanceof ProgressStoreError && e.cause?.message === 'QuotaExceededError');
  assert.equal(store.data.get(STORAGE_KEY), before);
  assert.equal(loadRecord(store).state.closed.length, 3);
  assert.throws(() => clearPracticeRecords(broken), ProgressStoreError);
  assert.equal(store.data.get(STORAGE_KEY), before);
});

test('연습 기록 비우기: 진도 · 선언 · 권함이 함께 지워지고 처음 온 사람과 같다', () => {
  const store = memoryStorage();
  saveRecord(store, { state: setPrefs(closeDays(9).state, { tutor: 'kkamong', restDays: [3] }), recs: { seq: 2, list: [{ id: 'a' }, { id: 'b' }] } });
  const fresh = clearPracticeRecords(store);
  assert.equal(store.data.size, 0);
  assert.deepEqual(fresh, freshRecord());
  assert.deepEqual(loadRecord(store), freshRecord());
  const st = progressStatus(loadRecord(store).state, at(addDays(START, 40)), UB);
  assert.deepEqual({ ...st, today: null, week: null }, { ...progressStatus(freshState(), at(addDays(START, 40)), UB), today: null, week: null });
  assert.equal(st.open, 'day');
  assert.equal(st.day, 1);
});

test('하루가 시작한 순간은 그날 새벽 4시다: 03:59는 앞날, 04:00부터 그날', async () => {
  const { dayStart, dayKey } = await import('../experiences/mongle-app/lib/progress.mjs');
  const ms = dayStart('2026-12-16');
  assert.equal(dayKey(ms), '2026-12-16');
  assert.equal(dayKey(ms - 1), '2026-12-15');
});
