// 매일 점검의 셈과 글(docs/SHIFT/솔리오_오늘_한목록_구현설계_20261215.md 5절과 8절 「매일 점검」, 첫 판은 솔리오_메뉴정리_2단계_구현설계_20261214.md 2절)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  TODAY_SCHEDULE_TIMING as T, parseTime, normalizeSchedule, slotOf, isDue, canTry, firstDay, shouldAutoRun,
  noteAutoStart, noteRunDone, justSaid, retryRows, nextRetryAt, timeWords, clockWords, scheduleLine, scheduleWords,
  saveSettings, answerAsk, askWords, neverRan, nextSlotWords,
  EXTRA_TIMING, scheduleLevel, saveLevel, extraGap, extraDue, noteExtraDone, guardNextAt, guardSlotNextAt,
} from '../renderer/solio-today-schedule.mjs';

const at = (d, h, m = 0) => new Date(2026, 11, d, h, m, 0, 0).getTime();
const MIN = 60_000;
/* 12월 10일 아침부터 이 PC에서 본 계정. 시각을 주면 사람이 고른 시각이고, 주지 않으면 기본값(밤 11시)이다 */
const acct = (time, over = {}) => ({ ...normalizeSchedule({ v: 2, on: true, ...(time ? { time, picked: true } : {}), since: at(10, 8) }, at(10, 8)), ...over });
const nine = over => acct('09:00', over);
const night = over => acct(null, over);
const fields = s => [s.time, s.picked, s.ask, s.timeAt];
const NAMES = { todo: '일감과 문의', backup: '업무 파일 백업', site: '내 사이트', sns: 'SNS 계정' };
const ALL = ['pc', 'backup', 'update', 'ai', 'runtime', 'todo', 'site', 'sns'];
/* 저절로 띄우고 끝까지 돈 회차 하나. unread 밖의 줄은 모두 읽었다(skip으로 빠진 줄은 not에) */
const autoRun = (s, start, end, unread = [], { not = [], why = {} } = {}) => noteRunDone(noteAutoStart(s, start), {
  startedAt: start, doneAt: end, auto: true, read: ALL.filter(k => !unread.includes(k) && !not.includes(k)), unread, why,
});
const manualRun = (s, start, end, unread = [], { not = [] } = {}) => noteRunDone(s, {
  startedAt: start, doneAt: end, auto: false, read: ALL.filter(k => !unread.includes(k) && !not.includes(k)), unread,
});

test('시각 글: 틀린 글은 받지 않고, 21시부터 23시는 밤, 0시부터 4시는 새벽, 나머지는 오전 오후로 읽는다(5-3)', () => {
  assert.deepEqual(parseTime('09:00'), { h: 9, m: 0 });
  assert.equal(parseTime('9:00'), null);
  assert.equal(parseTime('24:00'), null);
  assert.deepEqual(['23:00', '21:00', '20:59', '15:30', '12:05', '09:00', '05:00', '04:30', '00:00'].map(timeWords),
    ['밤 11시', '밤 9시', '오후 8시 59분', '오후 3시 30분', '오후 12시 5분', '오전 9시', '오전 5시', '새벽 4시 30분', '새벽 12시']);
});

test('옮기기: 저장값이 없거나 깨졌으면 밤 11시이고 사람이 고르지 않은 것이다(5-1)', () => {
  const now = at(14, 10);
  const fresh = { v: 2, on: true, time: '23:00', picked: false, ask: false, since: now, timeAt: null, last: null, tries: null, book: null };
  assert.deepEqual(normalizeSchedule(null, now), fresh);
  assert.deepEqual(normalizeSchedule('{깨짐', now), fresh);
  assert.deepEqual(normalizeSchedule([1, 2], now), fresh);
  // 시각이 깨진 v1은 시각만 기본값이고 고르지 않은 것이다
  const badTime = normalizeSchedule({ v: 1, on: false, time: '7시', since: at(1, 9) }, now);
  assert.deepEqual([badTime.on, ...fields(badTime), badTime.since], [false, '23:00', false, false, null, at(1, 9)]);
});

test('옮기기: v1의 9시가 아닌 시각은 사람이 고른 것이라 그대로 둔다(5-1)', () => {
  const s = normalizeSchedule({ v: 1, on: true, time: '07:30', since: at(1, 9), last: { startedAt: at(14, 7, 30), doneAt: at(14, 7, 32), auto: true } }, at(14, 10));
  assert.deepEqual([s.v, ...fields(s), s.since], [2, '07:30', true, false, null, at(1, 9)]);
  assert.deepEqual(s.last, { startedAt: at(14, 7, 30), doneAt: at(14, 7, 32), auto: true });
  assert.equal(askWords(s), null);
});

test('옮기기: v1의 9시는 그대로 두고 켜져 있는 동안 옮길지 묻는다. 「그대로」는 바꾼 때를 적지 않고 「옮기기」만 적는다(5-1)', () => {
  const s = normalizeSchedule({ v: 1, on: true, time: '09:00', since: at(1, 9) }, at(14, 8));
  assert.deepEqual(fields(s), ['09:00', false, true, null]);
  assert.deepEqual(askWords(s), { say: '매일 점검을 밤 11시로 옮길까요? 아침에 열면 목록이 정리돼 있습니다.', move: '밤 11시로 옮기기', keep: '9시 그대로' });
  assert.equal(normalizeSchedule(JSON.stringify(s), at(14, 8)).ask, true, 'v2로 저장한 뒤에도 답할 때까지 묻는다');
  // 묻는 동안 9시 점검은 지금처럼 돈다. 9시에 PC가 꺼져 있었으면 열 때 그 몫을 돈다
  assert.equal(isDue(s, at(14, 8, 30)), false, '9시가 한 시간 안이면 9시를 기다린다');
  assert.equal(isDue(s, at(14, 9)), true);
  assert.equal(isDue(s, at(14, 10)), true);
  const keep = answerAsk(s, 'keep', at(14, 10));
  assert.deepEqual(fields(keep), ['09:00', true, false, null]);
  assert.equal(isDue(keep, at(14, 10)), true, '「9시 그대로」는 오늘 아침 몫을 건드리지 않는다');
  assert.equal(askWords(keep), null);
  const move = answerAsk(s, 'move', at(14, 10));
  assert.deepEqual(fields(move), ['23:00', true, false, at(14, 10)]);
  assert.equal(isDue(move, at(14, 10, 1)), false, '낮에 옮겨도 어젯밤 몫을 곧바로 돌지 않는다');
  assert.equal(isDue(move, at(14, 23)), true);
  assert.deepEqual(fields(normalizeSchedule(JSON.stringify(move), at(14, 11))), ['23:00', true, false, at(14, 10)]);
  assert.equal(answerAsk(move, 'keep', at(14, 12)), move, '이미 답한 계정은 바꾸지 않는다');
  assert.equal(answerAsk(s, 'later', at(14, 12)), s, '모르는 답은 바꾸지 않는다');
  // 꺼 둔 v1 9시 계정에는 묻지 않는다
  const off = normalizeSchedule({ v: 1, on: false, time: '09:00', since: at(1, 9) }, at(14, 8));
  assert.deepEqual([off.on, ...fields(off)], [false, '09:00', false, false, null]);
  assert.equal(askWords(off), null);
  assert.equal(answerAsk(off, 'move', at(14, 10)), off);
});

test('저장값: v2는 그대로 읽고, 깨졌거나 미래로 저장된 칸만 버린다', () => {
  const now = at(14, 10);
  const kept = normalizeSchedule({
    v: 2, on: false, time: '07:30', picked: true, since: at(1, 9), timeAt: at(5, 12),
    last: { startedAt: at(14, 9), doneAt: at(14, 9, 2), auto: true },
    book: { slot: at(14, 7, 30), said: true, rows: {
      todo: { n: 1, at: at(14, 9, 2), why: 'timeout' }, backup: { n: 2, at: null, why: 'error' },
      'BAD KEY': { n: 1, at: at(14, 9) }, sns: { n: 1, at: at(20, 9) }, site: { n: 1, at: 'x' }, ai: { n: 1, at: at(14, 9), why: '모름' },
    } },
  }, now);
  assert.deepEqual([kept.v, kept.on, ...fields(kept), kept.since], [2, false, '07:30', true, false, at(5, 12), at(1, 9)]);
  assert.deepEqual(kept.last, { startedAt: at(14, 9), doneAt: at(14, 9, 2), auto: true });
  // 깨진 열쇠, 미래 때, 깨진 때의 줄만 지우고 나머지는 지킨다. 모르는 까닭은 「답 없음」이다
  assert.deepEqual(kept.book, { slot: at(14, 7, 30), said: true, rows: {
    todo: { n: 1, at: at(14, 9, 2), why: 'timeout' }, backup: { n: 2, at: null, why: 'error' }, ai: { n: 1, at: at(14, 9), why: 'none' },
  } });
  // 9시가 아닌 시각에 남은 묻기와 깨진 시각에 남은 고름은 버린다
  assert.deepEqual(fields(normalizeSchedule({ v: 2, time: '07:30', ask: true }, now)), ['07:30', false, false, null]);
  assert.deepEqual(fields(normalizeSchedule({ v: 2, time: '7시', picked: true }, now)), ['23:00', false, false, null]);
  // 한 달 앞선 시계로 적힌 값은 버린다. 처음 본 때를 지금으로 바로잡았으니 지난 몫은 돌지 않고 다음 정한 시각에 다시 선다
  const ahead = normalizeSchedule({ v: 2, time: '09:00', picked: true, timeAt: at(30, 9), since: at(31, 1),
    last: { startedAt: at(30, 9), doneAt: at(30, 9, 1) }, tries: { slot: at(30, 9), n: 3, at: at(30, 9) }, book: { slot: at(30, 9), rows: {} } }, now);
  assert.deepEqual([ahead.last, ahead.tries, ahead.book, ahead.since, ahead.timeAt], [null, null, null, now, null]);
  assert.equal(isDue(ahead, now), false);
  assert.equal(isDue(ahead, at(15, 9)), true);
});

test('몫은 지금보다 앞선 가장 가까운 정한 시각이다: 오늘의 시각이 지났으면 오늘 것, 아니면 어제 것(5-2)', () => {
  assert.equal(slotOf('23:00', at(14, 8)), at(13, 23));
  assert.equal(slotOf('23:00', at(14, 22, 30)), at(13, 23));
  assert.equal(slotOf('23:00', at(14, 23, 30)), at(14, 23));
  assert.equal(slotOf('23:00', at(14, 23)), at(14, 23), '정한 시각 그 순간은 오늘 것');
  assert.equal(slotOf('09:00', at(14, 8, 59)), at(13, 9));
  assert.equal(slotOf('23:00', new Date(2026, 11, 1, 8).getTime()), new Date(2026, 10, 30, 23).getTime(), '달이 바뀌어도 어제 것');
});

test('처음 본 때보다 앞선 몫은 몫이 아니다: 낮에 처음 본 계정은 곧바로 돌지 않고 그날 밤 11시에 첫 점검을 한다(5-2)', () => {
  const s = normalizeSchedule(null, at(14, 10));
  assert.equal(neverRan(s), true);
  assert.deepEqual(nextSlotWords(s, at(14, 10)), { kind: 'at', words: '오늘 밤 11시에' });
  assert.deepEqual(scheduleLine(s, at(14, 10, 5)), { kind: 'wait', text: '매일 밤 11시에 저절로 점검합니다.', last: false });
  for (const t of [at(14, 10, 5), at(14, 15), at(14, 22, 59)]) assert.equal(shouldAutoRun(s, t), false);
  assert.equal(shouldAutoRun(s, at(14, 23)), true);
  // 그 사이 사람이 누른 회차는 적는다. 읽지 못한 줄은 그 전에 저절로 다시 보지 않고 첫 몫의 회차가 함께 본다
  const manual = manualRun(s, at(14, 10, 5), at(14, 10, 6), ['todo']);
  assert.equal(neverRan(manual), false);
  assert.deepEqual(scheduleLine(manual, at(14, 10, 7), { names: NAMES }), { kind: 'unread', text: '일감과 문의를 읽지 못해 밤 11시 점검 때 다시 봅니다.', last: false });
  assert.deepEqual(retryRows(manual, at(14, 11, 6)), []);
  assert.equal(isDue(manual, at(14, 11, 6)), false);
  assert.equal(isDue(manual, at(14, 23)), true);
  assert.equal(scheduleWords(manualRun(s, at(14, 10, 5), at(14, 10, 6)), at(14, 10, 7)), '마지막 점검 오늘 오전 10:06');
  // 밤 11시 넘어 처음 본 계정은 다음 날 밤 11시가 첫 몫이다
  const late = normalizeSchedule(null, at(14, 23, 30));
  assert.equal(isDue(late, at(14, 23, 31)), false);
  assert.deepEqual(nextSlotWords(late, at(14, 23, 31)), { kind: 'at', words: '내일 밤 11시에' });
  assert.equal(isDue(late, at(15, 23)), true);
});

test('시각을 바꾼 때보다 앞선 몫은 몫이 아니다: 바꾸자마자 돌지 않고 다음 정한 시각에 돈다. 같은 시각을 저장하면 고른 것으로만 적는다(5-1, 5-2)', () => {
  const s = autoRun(nine(), at(14, 9), at(14, 9, 5), ['todo']);
  const same = saveSettings(s, { time: '09:00' }, at(14, 10));
  assert.deepEqual([same.picked, same.timeAt, same.book], [true, null, s.book]);
  const earlier = saveSettings(s, { time: '09:30' }, at(14, 10));
  assert.deepEqual([...fields(earlier), earlier.book, earlier.tries], ['09:30', true, false, at(14, 10), null, null]);
  assert.equal(isDue(earlier, at(14, 10, 1)), false, '오늘 이미 지난 9시 30분 몫을 곧바로 돌지 않는다');
  assert.deepEqual(scheduleLine(earlier, at(14, 10, 1)), { kind: 'wait', text: '매일 오전 9시 30분에 저절로 점검합니다. 마지막 점검은 오늘 오전 9:05입니다.', last: true });
  assert.deepEqual(nextSlotWords(earlier, at(14, 10, 1)), { kind: 'at', words: '내일 오전 9시 30분에' });
  assert.equal(isDue(earlier, at(15, 9, 30)), true);
  const tonight = saveSettings(s, { time: '23:00' }, at(14, 10));
  assert.equal(isDue(tonight, at(14, 10, 1)), false, '밤 11시로 옮기면 어젯밤 몫도 돌지 않는다');
  assert.deepEqual(nextSlotWords(tonight, at(14, 10, 1)), { kind: 'at', words: '오늘 밤 11시에' });
  assert.equal(isDue(tonight, at(14, 23)), true);
  // 바꾸기 전에 시작해 바꾼 뒤 끝난 회차는 마지막 점검으로만 적고 바꾼 시각의 장부에 섞지 않는다
  const mixed = noteRunDone(tonight, { startedAt: at(14, 9, 59), doneAt: at(14, 10, 2), auto: false, read: [], unread: ['site'] });
  assert.deepEqual([mixed.last.doneAt, mixed.book], [at(14, 10, 2), null]);
  assert.equal(saveSettings(s, { time: '7시' }, at(14, 10)), null, '틀린 시각은 받지 않는다');
});

test('꺼 둔 것을 낮에 다시 켜면 켠 때를 바닥으로 적어 어젯밤 몫을 곧바로 돌지 않는다. 끌 때는 적지 않고, 처음 본 날 규칙은 처음 본 때를 쓴다', () => {
  const off = night({ on: false, last: { startedAt: at(12, 23), doneAt: at(12, 23, 2), auto: true } });
  const on = saveSettings(off, { on: true }, at(14, 10));
  assert.deepEqual([on.on, ...fields(on), on.since], [true, '23:00', true, false, at(14, 10), at(10, 8)]);
  assert.equal(isDue(on, at(14, 10, 1)), false, '어젯밤 몫은 켜기 전의 몫이다');
  assert.deepEqual(nextSlotWords(on, at(14, 10, 1)), { kind: 'at', words: '오늘 밤 11시에' });
  assert.equal(isDue(on, at(14, 23)), true);
  // 끌 때와 켜져 있는데 켬을 다시 저장할 때는 바닥을 옮기지 않는다
  const offAgain = saveSettings(on, { on: false }, at(14, 12));
  assert.deepEqual([offAgain.on, offAgain.timeAt], [false, at(14, 10)]);
  assert.equal(saveSettings(on, { on: true }, at(14, 12)).timeAt, at(14, 10));
  assert.equal(saveSettings(on, {}, at(14, 12)), on, '준 것이 없으면 그대로');
  // 처음 본 날 규칙은 켠 때가 아니라 처음 본 때로 정한다
  assert.equal(firstDay(on, at(14, 11), true), false);
  const fresh = saveSettings(saveSettings(normalizeSchedule(null, at(14, 9)), { on: false }, at(14, 9, 5)), { on: true }, at(14, 10));
  assert.deepEqual([fresh.since, fresh.timeAt, firstDay(fresh, at(14, 11), true)], [at(14, 9), at(14, 10), true]);
});

test('설정에서 켬이나 시각을 저장하면 고른 것으로 적고 묻기를 지운다. 그 뒤 늦게 온 「9시 그대로」가 시각을 되돌리지 않는다(5-1)', () => {
  const asked = normalizeSchedule({ v: 1, on: true, time: '09:00', since: at(1, 9) }, at(14, 10));
  const saved = saveSettings(asked, { time: '23:00' }, at(14, 10));
  assert.deepEqual(fields(saved), ['23:00', true, false, at(14, 10)]);
  assert.equal(answerAsk(saved, 'keep', at(14, 11)), saved);
  assert.equal(askWords(saved), null);
  // 켬만 저장해도 고른 것이다. 시각은 9시 그대로다
  const toggled = saveSettings(asked, { on: false }, at(14, 10));
  assert.deepEqual([toggled.on, ...fields(toggled)], [false, '09:00', true, false, null]);
  assert.equal(answerAsk(toggled, 'move', at(14, 11)), toggled);
});

test('다음 시각까지 한 시간이 남지 않았으면 지난 몫도 다시 보기도 돌리지 않고 그 시각을 기다린다(5-2)', () => {
  // 어젯밤(13일) 11시에 PC가 꺼져 있었다. 마지막 점검은 12일 밤이다
  const s = night({ last: { startedAt: at(12, 23), doneAt: at(12, 23, 2), auto: true } });
  assert.equal(shouldAutoRun(s, at(14, 8)), true, '아침에 열면 지난밤 몫을 돈다');
  assert.deepEqual(nextSlotWords(s, at(14, 8)), { kind: 'soon', words: '잠시 뒤' });
  assert.equal(isDue(s, at(14, 22)), true, '한 시간이 남았으면 아직 돈다');
  assert.equal(isDue(s, at(14, 22, 1)), false);
  assert.equal(isDue(s, at(14, 22, 30)), false, '밤 10시 반에 열어 11시에 다시 돌지 않는다');
  assert.deepEqual(nextSlotWords(s, at(14, 22, 30)), { kind: 'at', words: '오늘 밤 11시에' });
  assert.equal(scheduleWords(s, at(14, 22, 30)), '매일 밤 11시에 저절로 점검합니다. 마지막 점검은 12월 12일 오후 11:02입니다.');
  assert.equal(isDue(s, at(14, 23)), true);
  // 오후 9시에 따라잡다 읽지 못한 줄은 한 시간 뒤가 다음 시각 한 시간 전을 넘어, 다시 보지 않고 11시 회차가 함께 본다
  const late = autoRun(s, at(14, 21), at(14, 21, 5), ['todo']);
  assert.deepEqual(retryRows(late, at(14, 21, 6)), []);
  assert.deepEqual(scheduleLine(late, at(14, 21, 6), { names: NAMES }), { kind: 'unread', text: '일감과 문의를 읽지 못해 밤 11시 점검 때 다시 봅니다.', last: false });
  assert.equal(isDue(late, at(14, 22, 5)), false);
  assert.equal(isDue(late, at(14, 23)), true);
  // 오후 8시 반에 읽지 못한 줄은 9시 반에 다시 본다. 그때 PC가 잠들어 10시를 넘기면 약속을 바꿔 11시 회차가 함께 본다
  const early = autoRun(s, at(14, 20, 25), at(14, 20, 30), ['todo']);
  assert.equal(scheduleWords(early, at(14, 20, 31), { names: NAMES }), '일감과 문의를 읽지 못해 오후 9:30에 다시 봅니다.');
  assert.equal(isDue(early, at(14, 21, 30)), true);
  assert.equal(isDue(early, at(14, 22, 10)), false);
  assert.equal(scheduleWords(early, at(14, 22, 10), { names: NAMES }), '일감과 문의를 읽지 못해 밤 11시 점검 때 다시 봅니다.');
});

test('밤 11시 몫은 자정을 넘겨도 이어져, 밤에 읽지 못한 줄을 새벽에 다시 본다(5-2, 카본 화면 검수 F1의 약속)', () => {
  const s = autoRun(night(), at(14, 23), at(14, 23, 5), ['todo']);
  assert.equal(scheduleWords(s, at(14, 23, 6), { names: NAMES }), '일감과 문의를 읽지 못해 오전 12:05에 다시 봅니다.');
  assert.equal(isDue(s, at(15, 0, 4)), false);
  assert.equal(shouldAutoRun(s, at(15, 0, 5)), true);
  const again = autoRun(s, at(15, 0, 5), at(15, 0, 6));
  assert.deepEqual(again.book.rows.todo, { n: 1, at: null, why: 'none' });
  assert.equal(justSaid(s, again), true, '다시 보아 다 읽으면 그 몫의 「마쳤습니다」를 한 번 남긴다');
  assert.equal(scheduleWords(again, at(15, 8)), '오늘 오전 12:06에 저절로 점검했습니다.');
  assert.equal(isDue(again, at(15, 22, 59)), false);
  assert.equal(isDue(again, at(15, 23)), true);
});

test('어젯밤 저절로 돈 뒤 사람이 다음 날 아침에 다시 돌린 회차도 마지막 점검으로 적고, 끝난 때 그대로 말한다(5-2, 5-3)', () => {
  const nightRun = autoRun(night(), at(14, 23), at(14, 23, 2));
  assert.deepEqual(scheduleLine(nightRun, at(15, 8)), { kind: 'auto', text: '어젯밤 11:02에 저절로 점검했습니다.', last: true });
  assert.deepEqual(nextSlotWords(nightRun, at(15, 8)), { kind: 'at', words: '오늘 밤 11시에' });
  const morning = manualRun(nightRun, at(15, 9, 11), at(15, 9, 12));
  assert.deepEqual(morning.last, { startedAt: at(15, 9, 11), doneAt: at(15, 9, 12), auto: false });
  assert.equal(justSaid(nightRun, morning), false);
  assert.deepEqual(scheduleLine(morning, at(15, 10)), { kind: 'manual', text: '마지막 점검 오늘 오전 9:12', last: true });
  assert.equal(isDue(morning, at(15, 12)), false);
  // 밤 11시에 꺼져 있었고 아침에 열어 지난밤 몫을 따라잡았으면 그때를 말한다
  const caught = autoRun(night({ last: nightRun.last }), at(16, 8, 8), at(16, 8, 10));
  assert.equal(scheduleWords(caught, at(16, 9)), '오늘 오전 8:10에 저절로 점검했습니다.');
});

test('정한 시각이 15:30이면 모든 글이 그 시각으로 말한다(5-3)', () => {
  const s = normalizeSchedule({ v: 2, on: true, time: '15:30', picked: true, since: at(14, 16) }, at(14, 16));
  assert.equal(timeWords(s.time), '오후 3시 30분');
  assert.equal(scheduleWords(s, at(14, 16, 5)), '매일 오후 3시 30분에 저절로 점검합니다.');
  assert.deepEqual(scheduleLine(s, at(14, 16, 5), { firstrun: true }), { kind: 'firstrun', text: '처음 안내를 마치면 매일 오후 3시 30분에 저절로 점검합니다.', last: false });
  assert.deepEqual(nextSlotWords(s, at(14, 16, 5)), { kind: 'at', words: '내일 오후 3시 30분에' });
  assert.deepEqual(nextSlotWords(s, at(15, 15)), { kind: 'at', words: '오늘 오후 3시 30분에' });
  assert.deepEqual(nextSlotWords(s, at(15, 15, 30)), { kind: 'soon', words: '잠시 뒤' });
  // 다음 날 오후 1시 40분에 지난 몫을 따라잡다가 읽지 못한 줄은 3시 30분 회차가 함께 본다
  const caught = autoRun(s, at(16, 13, 40), at(16, 13, 45), ['todo']);
  assert.equal(scheduleWords(caught, at(16, 13, 46), { names: NAMES }), '일감과 문의를 읽지 못해 오후 3시 30분 점검 때 다시 봅니다.');
});

test('머리의 몫 말은 세 갈래다: 따라잡을 몫이 서 있으면 「잠시 뒤」, 아니면 앞으로 올 시각, 꺼졌으면 빈 글. 지난 시각은 말하지 않는다(3-1)', () => {
  const s = night();
  assert.deepEqual(nextSlotWords(s, at(14, 8)), { kind: 'soon', words: '잠시 뒤' });
  assert.deepEqual(nextSlotWords({ ...s, on: false }, at(14, 8)), { kind: 'off', words: '' });
  // 세 번 버려진 몫과 처음 본 날 처음 안내에 막힌 몫은 곧 돌지 않으므로 앞으로 올 시각으로 말한다
  let stop = s;
  for (const m of [0, 15, 30]) stop = noteAutoStart(stop, at(14, 8, m));
  assert.deepEqual(nextSlotWords(stop, at(14, 9)), { kind: 'at', words: '오늘 밤 11시에' });
  const first = normalizeSchedule({ v: 2, on: true, time: '15:30', picked: true, since: at(14, 9) }, at(14, 9));
  assert.equal(nextSlotWords(first, at(14, 16)).kind, 'soon');
  assert.equal(nextSlotWords(first, at(14, 16), { firstrun: true }).kind, 'at');
  // 앞으로 올 시각은 늘 지금 뒤다
  for (const t of [at(14, 0, 30), at(14, 8), at(14, 22, 30), at(14, 23), at(14, 23, 59)]) {
    const w = nextSlotWords(night({ last: { startedAt: t, doneAt: t, auto: true } }), t);
    assert.equal(w.kind, 'at');
    assert.match(w.words, /^(오늘|내일) 밤 11시에$/);
  }
  assert.equal(nextSlotWords(night({ last: { startedAt: at(14, 23, 30), doneAt: at(14, 23, 31), auto: true } }), at(14, 23, 40)).words, '내일 밤 11시에');
});

test('한 줄의 종류: off, firstrun, stop, wait, unread, auto, manual. 묻는 계정이어도 한 줄은 제 종류를 낸다', () => {
  const s = night();
  const kind = (x, t, o) => scheduleLine(x, t, o).kind;
  assert.deepEqual(scheduleLine({ ...s, on: false }, at(14, 8)), { kind: 'off', text: '', last: false });
  assert.equal(kind(normalizeSchedule(null, at(14, 10)), at(14, 11), { firstrun: true }), 'firstrun');
  assert.equal(kind(s, at(14, 8)), 'wait');
  let stop = s;
  for (const m of [0, 15, 30]) stop = noteAutoStart(stop, at(14, 8, m));
  assert.equal(kind(stop, at(14, 9)), 'stop');
  assert.equal(kind(autoRun(s, at(14, 8), at(14, 8, 2), ['todo']), at(14, 8, 3)), 'unread');
  assert.equal(kind(autoRun(s, at(14, 8), at(14, 8, 2)), at(14, 9)), 'auto');
  assert.equal(kind(manualRun(s, at(14, 8), at(14, 8, 2)), at(14, 9)), 'manual');
  const asked = normalizeSchedule({ v: 1, on: true, time: '09:00', since: at(1, 9) }, at(14, 10));
  assert.equal(kind(asked, at(14, 10)), 'wait');
  assert.ok(askWords(asked));
  // 켜진 채 켬을 다시 저장하면 멈춤 그대로다. 꺼 둔 뒤 다시 켜 바닥을 옮기면 앞 몫의 시도 수로 멈춤을 말하지 않는다
  assert.equal(kind(saveSettings(stop, { on: true }, at(14, 10)), at(14, 10, 1)), 'stop');
  assert.equal(kind(saveSettings({ ...stop, on: false }, { on: true }, at(14, 10)), at(14, 10, 1)), 'wait');
});

test('정한 시각 전에 시작해 뒤에 끝난 수동 점검은 앞 몫의 것이라 새 몫을 끝내지 않는다(GPT GA9)', () => {
  const s = manualRun(nine(), at(14, 8, 59), at(14, 9, 1), ['todo']);
  assert.equal(s.book.slot, at(13, 9));
  assert.equal(isDue(s, at(14, 9, 2)), true);
  assert.deepEqual(retryRows(s, at(14, 9, 2)), []);
});

test('버려진 회차는 15분 뒤 다시, 연달아 세 번까지. 끝까지 돈 회차가 셈을 0으로 되돌린다(Fable CA8, 설계 검토 고칠 것 4)', () => {
  let s = nine();
  const t0 = at(14, 9, 0);
  assert.equal(shouldAutoRun(s, t0), true);
  s = noteAutoStart(s, t0);
  assert.equal(canTry(s, t0 + 14 * MIN), false);
  assert.equal(canTry(s, t0 + 15 * MIN), true);
  s = noteAutoStart(s, t0 + 15 * MIN);
  s = noteAutoStart(s, t0 + 30 * MIN);
  assert.equal(s.tries.n, 3);
  assert.equal(shouldAutoRun(s, t0 + 120 * MIN), false, '세 번 버려지면 그 몫은 멈춘다');
  assert.equal(scheduleWords(s, t0 + 120 * MIN), '저절로 점검을 마치지 못했습니다. 한 번 직접 점검해 주세요.');
  assert.equal(scheduleWords(s, at(15, 7)), '저절로 점검을 마치지 못했습니다. 한 번 직접 점검해 주세요.', '다음 날 아침에도 그 몫이라 날 말 없이 말한다');
  assert.deepEqual(nextSlotWords(s, at(15, 7)), { kind: 'at', words: '오늘 오전 9시에' });
  assert.equal(shouldAutoRun(s, at(15, 9)), true, '다음 시각 몫은 새로 센다');
  // 사람이 눌러 끝까지 돌면 셈이 0이 되고, 읽지 못한 줄이 남았으면 다시 보기가 이어진다
  const after = manualRun(s, t0 + 121 * MIN, t0 + 122 * MIN, ['todo']);
  assert.equal(after.tries.n, 0);
  assert.equal(shouldAutoRun(after, t0 + 182 * MIN), true);
});

test('읽지 못한 줄의 이름은 둘까지 대고, 셋부터는 첫 이름과 남은 수로 줄인다(상태줄이 두 줄을 넘지 않는다)', () => {
  const say = rows => scheduleWords(autoRun(nine(), at(14, 9), at(14, 9, 5), rows), at(14, 9, 6), { names: NAMES });
  assert.equal(say(['todo', 'site']), '일감과 문의, 내 사이트를 읽지 못해 오전 10:05에 다시 봅니다.');
  assert.equal(say(['todo', 'backup', 'site', 'sns']), '일감과 문의 외 3가지를 읽지 못해 오전 10:05에 다시 봅니다.');
});

test('읽지 못한 줄은 한 시간 뒤 저절로 다시 보고, 줄마다 저절로 회차에서 세 번까지(GPT GA3, GA7, 설계 검토 고칠 것 1)', () => {
  let s = autoRun(nine(), at(14, 9), at(14, 9, 5), ['todo'], { why: { todo: 'timeout' } });
  assert.deepEqual(s.book.rows.todo, { n: 1, at: at(14, 9, 5), why: 'timeout' });
  assert.equal(isDue(s, at(14, 10, 4)), false);
  assert.equal(scheduleWords(s, at(14, 9, 6), { names: NAMES }), '일감과 문의를 읽지 못해 오전 10:05에 다시 봅니다.');
  assert.equal(shouldAutoRun(s, at(14, 10, 5)), true);
  // 다시 돈 회차에서 일감은 읽고, 늦게 백업이 실패한다. 백업은 제 몫의 세 번을 처음부터 받는다
  s = autoRun(s, at(14, 10, 5), at(14, 10, 8), ['backup']);
  assert.deepEqual(s.book.rows.todo, { n: 1, at: null, why: 'timeout' }, '읽은 줄은 시도 수를 지킨 채 닫는다');
  assert.equal(s.book.rows.backup.n, 1);
  s = autoRun(s, at(14, 11, 8), at(14, 11, 9), ['backup']);
  assert.equal(shouldAutoRun(s, at(14, 12, 9)), true, '백업은 아직 두 번째');
  s = autoRun(s, at(14, 12, 9), at(14, 12, 10), ['backup']);
  assert.equal(s.book.rows.backup.n, 3);
  assert.equal(shouldAutoRun(s, at(14, 15)), false, '세 번을 채운 줄은 다시 보지 않는다');
  assert.deepEqual(scheduleLine(s, at(14, 15), { names: NAMES }), { kind: 'unread', text: '업무 파일 백업을 읽지 못했습니다. 다시 점검하면 한 번 더 봅니다.', last: false });
});

test('사람이 누른 회차는 줄의 세 번을 쓰지 않고, 저절로 다시 보기를 없애지 않는다(GPT GA2, GA4, 설계 검토 A-2)', () => {
  let s = autoRun(nine(), at(14, 9), at(14, 9, 2), ['todo']);
  s = manualRun(s, at(14, 9, 5), at(14, 9, 6), ['todo']);
  s = manualRun(s, at(14, 9, 7), at(14, 9, 8), ['todo']);
  assert.equal(s.last.auto, false);
  assert.deepEqual(s.book.rows.todo, { n: 1, at: at(14, 9, 8), why: 'none' }, '때와 까닭만 고친다');
  assert.equal(isDue(s, at(14, 10, 7)), false);
  assert.equal(shouldAutoRun(s, at(14, 10, 8)), true);
  // 사람이 누른 회차에서 처음 읽지 못한 줄도 0번으로 장부에 들어 한 시간 뒤 저절로 다시 본다(한계 6)
  const fresh = manualRun(nine(), at(14, 9, 30), at(14, 9, 31), ['site']);
  assert.deepEqual(fresh.book.rows.site, { n: 0, at: at(14, 9, 31), why: 'none' });
  assert.equal(scheduleWords(fresh, at(14, 9, 32), { names: NAMES }), '내 사이트를 읽지 못해 오전 10:31에 다시 봅니다.');
  assert.equal(shouldAutoRun(fresh, at(14, 10, 31)), true);
  // 사람이 눌러 읽으면 그 줄은 닫힌다
  const closed = manualRun(s, at(14, 9, 40), at(14, 9, 41));
  assert.equal(closed.book.rows.todo.at, null);
  assert.equal(isDue(closed, at(14, 13)), false);
});

test('끝까지 돈 회차는 장부의 모든 줄을 옮긴다: 이번에 돌지 않은 줄은 지워 1분마다 다시 돌지 않는다(설계 검토 A-1)', () => {
  let s = autoRun(nine(), at(14, 9), at(14, 9, 2), ['sns']);
  // 그 사이 SNS 연결을 끊어 다음 회차에서 SNS 줄이 빠진다
  s = autoRun(s, at(14, 10, 2), at(14, 10, 4), [], { not: ['sns'] });
  assert.equal(s.book.rows.sns, undefined);
  for (const m of [5, 6, 30, 90, 600]) assert.equal(isDue(s, at(14, 10, 4) + m * MIN), false, `${m}분 뒤`);
  // 끝까지 돈 저절로 회차 뒤에는 읽지 못한 줄의 때가 모두 그 회차의 끝이다(같은 때로 다시 때가 되는 줄이 없다)
  const mixed = autoRun(autoRun(nine(), at(14, 9), at(14, 9, 2), ['todo', 'site']), at(14, 10, 2), at(14, 10, 6), ['site'], { not: ['todo'] });
  const open = Object.values(mixed.book.rows).filter(r => r.at !== null);
  assert.ok(open.length > 0 && open.every(r => r.at === at(14, 10, 6)));
  assert.equal(nextRetryAt(mixed, at(14, 10, 7)), at(14, 11, 6));
});

test('번갈아 실패하는 줄도 같은 몫에서 이어 세어 세 번에서 멈춘다(설계 검토 A-3)', () => {
  let s = autoRun(nine(), at(14, 9), at(14, 9, 1), ['todo']);
  s = autoRun(s, at(14, 10, 1), at(14, 10, 2), ['site']);
  s = autoRun(s, at(14, 11, 2), at(14, 11, 3), ['todo']);
  assert.equal(s.book.rows.todo.n, 2);
  assert.equal(s.book.rows.site.n, 1);
  s = autoRun(s, at(14, 12, 3), at(14, 12, 4), ['todo']);
  assert.equal(s.book.rows.todo.n, 3);
  assert.equal(shouldAutoRun(s, at(14, 16)), false);
});

test('「매일 점검을 마쳤습니다.」는 한 몫에 한 번(설계 검토 A-4)', () => {
  const s0 = nine();
  const s1 = autoRun(s0, at(14, 9), at(14, 9, 2));
  assert.equal(justSaid(s0, s1), true);
  const s2 = manualRun(s1, at(14, 11), at(14, 11, 1), ['todo']);
  assert.equal(justSaid(s1, s2), false);
  const s3 = autoRun(s2, at(14, 12, 1), at(14, 12, 2));
  assert.equal(justSaid(s2, s3), false, '같은 몫에서 다시 깨끗이 끝나도 다시 남기지 않는다');
  const s4 = autoRun(s3, at(15, 9), at(15, 9, 2));
  assert.equal(justSaid(s3, s4), true, '다음 몫은 새로');
  // 읽지 못한 줄이 있거나 사람이 누른 회차는 남기지 않는다
  assert.equal(justSaid(s0, autoRun(s0, at(14, 9), at(14, 9, 2), ['todo'])), false);
  assert.equal(justSaid(s0, manualRun(s0, at(14, 9), at(14, 9, 2))), false);
});

test('한 줄의 차례: 버려져 멈춤, 다음 때가 있는 읽지 못함, 세 번을 채운 읽지 못함, 끝남(설계 검토 A-5)', () => {
  let s = autoRun(nine(), at(14, 9), at(14, 9, 2), ['todo']);
  assert.equal(scheduleWords(s, at(14, 9, 3), { names: NAMES }), '일감과 문의를 읽지 못해 오전 10:02에 다시 봅니다.');
  assert.equal(scheduleWords(s, at(14, 10, 30), { names: NAMES }), '일감과 문의를 읽지 못해 곧 다시 봅니다.', '때가 지났는데 아직 못 돌았으면 곧');
  for (const m of [2, 17, 32]) s = noteAutoStart(s, at(14, 10, m));
  assert.equal(shouldAutoRun(s, at(14, 12)), false);
  assert.deepEqual(scheduleLine(s, at(14, 12), { names: NAMES }), { kind: 'stop', text: '저절로 점검을 마치지 못했습니다. 한 번 직접 점검해 주세요.', last: false });
  // 이름을 모르는 줄은 「몇 가지를」로 말한다
  const unknown = autoRun(nine(), at(14, 9), at(14, 9, 2), ['update']);
  assert.equal(scheduleWords(unknown, at(14, 9, 3)), '몇 가지를 읽지 못해 오전 10:02에 다시 봅니다.');
});

test('장부는 그 몫에만 쓴다: 시각이 바뀐 값에서는 앞 시각 몫의 장부를 쓰지 않는다(한계 5)', () => {
  const s = autoRun(nine(), at(14, 9), at(14, 9, 5), ['todo']);
  const earlier = { ...s, time: '08:00' };
  assert.equal(isDue(earlier, at(14, 10, 30)), false);
  assert.deepEqual(retryRows(earlier, at(14, 10, 30)), []);
  assert.equal(scheduleWords(earlier, at(14, 10, 30), { names: NAMES }), '오늘 오전 9:05에 저절로 점검했습니다.');
  const later = { ...s, time: '13:00' };
  assert.equal(isDue(later, at(14, 12, 59)), false);
  assert.equal(isDue(later, at(14, 13)), true);
});

test('처음 안내가 남은 계정은 이 PC에서 처음 본 날만 건너뛴다(Fable CA7, 카본 A8)', () => {
  const s = normalizeSchedule(null, at(14, 10));
  assert.equal(firstDay(s, at(14, 11), true), true);
  assert.equal(shouldAutoRun(s, at(14, 23), { firstrun: true }), false);
  assert.equal(scheduleWords(s, at(14, 11), { firstrun: true }), '처음 안내를 마치면 매일 밤 11시에 저절로 점검합니다.');
  assert.equal(shouldAutoRun(s, at(14, 23), { firstrun: false }), true, '처음 안내를 마쳤으면 그날 밤 11시에 첫 점검을 한다');
  assert.equal(shouldAutoRun(s, at(15, 9), { firstrun: true }), true, '다음 날에는 처음 안내가 남아 있어도 첫날 밤 몫을 돈다');
});

test('오늘 한 줄: 기다림, 저절로 끝남, 사람이 누름, 지난 몫의 마지막 점검(5-3)', () => {
  const s = night();
  assert.equal(scheduleWords(s, at(14, 8)), '매일 밤 11시에 저절로 점검합니다.');
  const auto = autoRun(s, at(14, 23), at(14, 23, 2));
  assert.equal(scheduleWords(auto, at(15, 12)), '어젯밤 11:02에 저절로 점검했습니다.');
  const manual = manualRun(s, at(14, 15, 9), at(14, 15, 10));
  assert.equal(scheduleWords(manual, at(14, 16)), '마지막 점검 오늘 오후 3:10');
  assert.deepEqual(scheduleLine(manual, at(15, 8)), { kind: 'wait', text: '매일 밤 11시에 저절로 점검합니다. 마지막 점검은 어제 오후 3:10입니다.', last: true });
  assert.equal(scheduleWords({ ...s, on: false }, at(14, 12)), '');
});

test('때 글: 오늘, 어젯밤(어제 21시 뒤), 어제, 그 전(5-3)', () => {
  const now = at(14, 12);
  assert.equal(clockWords(at(14, 0, 5), now), '오늘 오전 12:05');
  assert.equal(clockWords(at(13, 23, 2), now), '어젯밤 11:02');
  assert.equal(clockWords(at(13, 21), now), '어젯밤 9:00');
  assert.equal(clockWords(at(13, 20, 59), now), '어제 오후 8:59');
  assert.equal(clockWords(at(13, 15, 10), now), '어제 오후 3:10');
  assert.equal(clockWords(at(12, 23, 2), now), '12월 12일 오후 11:02');
  assert.equal(clockWords(at(12, 9), now), '12월 12일 오전 9:00');
  assert.equal(clockWords(null, now), '');
  assert.equal(T.tries, 3);
  assert.equal(T.rowTries, 3);
  assert.equal(T.near, 60 * MIN);
});

/* ── 점검 봇의 업무 강도와 더하는 회차(사무실 설계 6-2) ── */
test('업무 강도: 옛 판은 하로 읽고, 하와 빈 더하는 회차는 칸을 두지 않으며, 고르면 낮춘 표시를 지운다', () => {
  const old = night();
  assert.equal(scheduleLevel(old), 0);
  assert.ok(!('lv' in old) && !('extra' in old) && !('slow' in old));
  const read = raw => normalizeSchedule({ v: 2, on: true, since: at(10, 8), ...raw }, at(11, 12));
  const full = read({ lv: 2, slow: true, extra: { startedAt: at(11, 9), doneAt: at(11, 9, 1) } });
  assert.deepEqual([full.lv, full.slow, full.extra], [2, true, { startedAt: at(11, 9), doneAt: at(11, 9, 1) }]);
  // 모르는 강도는 하, 상이 아닌 낮춘 표시는 버린다. 미래이거나 끝이 시작보다 이른 더하는 회차도 버린다
  assert.ok(!('lv' in read({ lv: 7 })));
  assert.ok(!('slow' in read({ lv: 1, slow: true })));
  assert.ok(!('extra' in read({ extra: { startedAt: at(11, 13), doneAt: at(11, 14) } })));
  assert.ok(!('extra' in read({ extra: { startedAt: at(11, 9, 2), doneAt: at(11, 9) } })));
  assert.equal(saveLevel(old, 3), null);
  assert.equal(saveLevel(old, '1'), null);
  assert.equal(saveLevel(full, 2), full);
  const mid = saveLevel(full, 1);
  assert.deepEqual([mid.lv, 'slow' in mid, mid.extra.doneAt, mid.time], [1, false, at(11, 9, 1), full.time]);
  assert.ok(!('lv' in saveLevel(mid, 0)));
  assert.deepEqual([extraGap(old), extraGap(mid), extraGap(saveLevel(old, 2)), extraGap(full)], [null, EXTRA_TIMING.mid, EXTRA_TIMING.high, EXTRA_TIMING.slow]);
});

test('상: 마지막 회차의 끝에서 한 시간마다 돌고, 정한 시각 회차가 남았거나 한 시간 안에 오면 그 회차에 맡긴다', () => {
  const s = saveLevel(night(), 2);
  // 아직 돌지 않은 지난 몫이 있으면 정한 시각 회차가 먼저다
  assert.equal(isDue(s, at(11, 12)), true);
  assert.equal(extraDue(s, at(11, 12)), false);
  const ran = autoRun(s, at(10, 23), at(10, 23, 5));
  assert.equal(extraDue(ran, at(11, 0, 4)), false);
  assert.equal(extraDue(ran, at(11, 0, 5)), true);
  const more = noteExtraDone(ran, { startedAt: at(11, 0, 5), doneAt: at(11, 0, 6) });
  assert.equal(extraDue(more, at(11, 1, 5)), false);
  assert.equal(extraDue(more, at(11, 1, 6)), true);
  // 다음 정한 시각(밤 11시)이 한 시간 안이면 기다린다
  assert.equal(extraDue(more, at(11, 21, 59)), true);
  assert.equal(extraDue(more, at(11, 22, 1)), false);
  // 꺼져 있거나, 하이거나, 처음 안내가 남은 첫날에는 돌지 않는다
  assert.equal(extraDue({ ...more, on: false }, at(11, 12)), false);
  assert.equal(extraDue(saveLevel(more, 0), at(11, 12)), false);
  assert.equal(extraDue(s, at(10, 12), { firstrun: true }), false);
  // 더하는 회차는 몫 장부와 last, 오늘 상태줄과 다음 점검 때를 바꾸지 않는다
  assert.deepEqual([more.last, more.book, more.tries], [ran.last, ran.book, ran.tries]);
  assert.deepEqual(scheduleLine(more, at(11, 12)), scheduleLine(ran, at(11, 12)));
  assert.deepEqual(nextSlotWords(more, at(11, 12)), nextSlotWords(ran, at(11, 12)));
});

test('상: 시각을 바꾼 직후의 막음은 더하는 회차를 막지 않고, 무거운 회차 뒤에는 세 시간마다로 낮춘다', () => {
  const ran = autoRun(saveLevel(night(), 2), at(10, 23), at(10, 23, 5));
  const moved = saveSettings(ran, { time: '15:00' }, at(11, 10));
  assert.equal(isDue(moved, at(11, 10, 30)), false);
  assert.equal(extraDue(moved, at(11, 10, 30)), true);
  const heavy = noteExtraDone(moved, { startedAt: at(11, 10, 30), doneAt: at(11, 10, 32), heavy: true });
  assert.equal(heavy.slow, true);
  assert.equal(extraDue(heavy, at(11, 11, 40)), false);
  assert.equal(extraDue(heavy, at(11, 13, 32)), true);
  // 중은 무거워도 낮추지 않고, 다시 고르면 한 시간마다로 돌아간다
  assert.ok(!('slow' in noteExtraDone(saveLevel(moved, 1), { startedAt: at(11, 10, 30), doneAt: at(11, 10, 32), heavy: true })));
  assert.equal(extraGap(saveLevel(saveLevel(heavy, 1), 2)), EXTRA_TIMING.high);
  // 틀린 때는 적지 않는다
  assert.equal(noteExtraDone(moved, { startedAt: at(11, 11), doneAt: at(11, 10) }), moved);
});

test('중: 앱을 켠 뒤 처음 살피는 때에만, 마지막 회차의 끝에서 여섯 시간이 지났으면 돈다', () => {
  const ran = saveLevel(autoRun(night(), at(10, 23), at(10, 23, 5)), 1);
  assert.equal(extraDue(ran, at(11, 6), { boot: true }), true);
  assert.equal(extraDue(ran, at(11, 6)), false);
  assert.equal(extraDue(ran, at(11, 4), { boot: true }), false);
  assert.equal(extraDue(noteExtraDone(ran, { startedAt: at(11, 6), doneAt: at(11, 6, 1) }), at(11, 9), { boot: true }), false);
});

test('점검 봇의 다음 때: 정한 시각과 상의 다음 더하는 회차 가운데 이른 것이고, 곧 도는 회차나 지난 때는 말하지 않는다', () => {
  assert.equal(guardNextAt({ ...night(), on: false }, at(11, 12)), null);
  // 아직 돌지 않은 지난 몫은 「잠시 뒤」라 때를 말하지 않는다
  assert.equal(guardNextAt(night(), at(11, 12)), null);
  const ran = autoRun(night(), at(10, 23), at(10, 23, 5));
  assert.equal(guardNextAt(ran, at(11, 12)), at(11, 23));
  assert.equal(guardNextAt(saveLevel(ran, 1), at(11, 12)), at(11, 23));
  const high = saveLevel(ran, 2);
  assert.equal(guardNextAt(high, at(11, 0)), at(11, 0, 5));
  assert.equal(guardNextAt(high, at(11, 12)), null);
  assert.equal(guardNextAt(noteExtraDone(high, { startedAt: at(11, 12), doneAt: at(11, 12, 1) }), at(11, 12, 30)), at(11, 13, 1));
  assert.equal(guardNextAt(noteExtraDone(high, { startedAt: at(11, 21, 30), doneAt: at(11, 21, 31) }), at(11, 21, 40)), at(11, 23));
  // 정한 시각 한 시간 안쪽에서 켜면 밀린 더하는 회차는 돌지 않으니 정한 시각을 말한다. 그보다 앞이면 밀린 회차가 곧 돌아 때를 말하지 않는다(카본 검수 G1)
  const longAgo = noteExtraDone(high, { startedAt: at(11, 17, 30), doneAt: at(11, 17, 31) });
  assert.equal(extraDue(longAgo, at(11, 22, 15)), false);
  assert.equal(guardNextAt(longAgo, at(11, 22, 15)), at(11, 23));
  assert.equal(guardNextAt(longAgo, at(11, 22)), null);
  assert.equal(extraDue(longAgo, at(11, 22)), true);
  assert.equal(guardNextAt(longAgo, at(11, 20)), null);
  assert.equal(extraDue(longAgo, at(11, 20)), true);
});

test('정한 시각 회차의 다음 때: 더하는 회차와 상관없이 정한 시각이고, 꺼졌거나 곧 도는 회차면 말하지 않는다(Fable 검수 F2)', () => {
  assert.equal(guardSlotNextAt({ ...night(), on: false }, at(11, 12)), null);
  assert.equal(guardSlotNextAt(night(), at(11, 12)), null);
  const high = saveLevel(autoRun(night(), at(10, 23), at(10, 23, 5)), 2);
  const done = noteExtraDone(high, { startedAt: at(11, 12), doneAt: at(11, 12, 1) });
  assert.equal(guardNextAt(done, at(11, 12, 30)), at(11, 13, 1));
  assert.equal(guardSlotNextAt(done, at(11, 12, 30)), at(11, 23));
});

test('모듈의 글에는 가운뎃점과 줄표가 없다', async () => {
  const src = await readFile(new URL('../renderer/solio-today-schedule.mjs', import.meta.url), 'utf8');
  assert.ok(!/[·—]/.test(src));
});
