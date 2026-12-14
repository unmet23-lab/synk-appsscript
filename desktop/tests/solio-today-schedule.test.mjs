// 매일 정한 시각 점검의 셈(docs/SHIFT/솔리오_메뉴정리_2단계_구현설계_20261214.md 2절, 3회차 멈춤 뒤 Fable 설계 검토의 줄 장부)
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TODAY_SCHEDULE_TIMING as T, parseTime, normalizeSchedule, slotAt, isDue, canTry, firstDay, shouldAutoRun,
  noteAutoStart, noteRunDone, justSaid, retryRows, nextRetryAt, timeWords, clockWords, scheduleWords,
} from '../renderer/solio-today-schedule.mjs';

const at = (d, h, m = 0) => new Date(2026, 11, d, h, m, 0, 0).getTime();
const MIN = 60_000;
const base = (over = {}) => ({ ...normalizeSchedule(null, at(10, 8)), ...over });
const NAMES = { todo: '일감과 문의', backup: '업무 파일 백업', site: '내 사이트', sns: 'SNS 계정' };
const ALL = ['pc', 'backup', 'update', 'ai', 'runtime', 'todo', 'site', 'sns'];
/* 저절로 띄우고 끝까지 돈 회차 하나. unread 밖의 줄은 모두 읽었다(skip으로 빠진 줄은 not에) */
const autoRun = (s, start, end, unread = [], { not = [], why = {} } = {}) => noteRunDone(noteAutoStart(s, start), {
  startedAt: start, doneAt: end, auto: true, read: ALL.filter(k => !unread.includes(k) && !not.includes(k)), unread, why,
});
const manualRun = (s, start, end, unread = [], { not = [] } = {}) => noteRunDone(s, {
  startedAt: start, doneAt: end, auto: false, read: ALL.filter(k => !unread.includes(k) && !not.includes(k)), unread,
});

test('시각 글: 틀린 글은 받지 않고, 오전 오후로 읽는다', () => {
  assert.deepEqual(parseTime('09:00'), { h: 9, m: 0 });
  assert.equal(parseTime('9:00'), null);
  assert.equal(parseTime('24:00'), null);
  assert.equal(timeWords('09:00'), '오전 9시');
  assert.equal(timeWords('15:30'), '오후 3시 30분');
  assert.equal(timeWords('00:00'), '오전 12시');
  assert.equal(timeWords('12:05'), '오후 12시 5분');
});

test('저장값: 깨졌거나 모르는 값은 기본값, 시계가 앞서 있던 때 저장한 미래 값은 버린다', () => {
  const now = at(14, 10);
  assert.deepEqual(normalizeSchedule('{깨짐', now), { v: 1, on: true, time: '09:00', since: now, last: null, tries: null, book: null });
  const kept = normalizeSchedule({
    on: false, time: '07:30', since: at(1, 9),
    last: { startedAt: at(14, 9), doneAt: at(14, 9, 2), auto: true },
    book: { slot: at(14, 7, 30), said: true, rows: {
      todo: { n: 1, at: at(14, 9, 2), why: 'timeout' }, backup: { n: 2, at: null, why: 'error' },
      'BAD KEY': { n: 1, at: at(14, 9) }, sns: { n: 1, at: at(20, 9) }, site: { n: 1, at: 'x' }, ai: { n: 1, at: at(14, 9), why: '모름' },
    } },
  }, now);
  assert.equal(kept.on, false);
  assert.equal(kept.time, '07:30');
  assert.equal(kept.since, at(1, 9));
  assert.deepEqual(kept.last, { startedAt: at(14, 9), doneAt: at(14, 9, 2), auto: true });
  // 깨진 열쇠, 미래 때, 깨진 때의 줄만 지우고 나머지는 지킨다. 모르는 까닭은 「답 없음」이다
  assert.deepEqual(kept.book, { slot: at(14, 7, 30), said: true, rows: {
    todo: { n: 1, at: at(14, 9, 2), why: 'timeout' }, backup: { n: 2, at: null, why: 'error' }, ai: { n: 1, at: at(14, 9), why: 'none' },
  } });
  // 한 달 앞선 시계로 끝난 회차와 장부: 바로잡은 뒤에는 버려서 매일 점검이 다시 선다
  const ahead = normalizeSchedule({ last: { startedAt: at(30, 9), doneAt: at(30, 9, 1) }, tries: { slot: at(30, 9), n: 3, at: at(30, 9) }, book: { slot: at(30, 9), rows: {} }, since: at(31, 1) }, now);
  assert.equal(ahead.last, null);
  assert.equal(ahead.tries, null);
  assert.equal(ahead.book, null);
  assert.equal(ahead.since, now);
  assert.equal(isDue(ahead, now), true);
});

test('오늘 몫: 정한 시각 전에는 아니고, 시각 뒤에 시작해 끝까지 돈 회차가 있으면 끝이다', () => {
  const s = base();
  assert.equal(isDue(s, at(14, 8, 59)), false);
  assert.equal(isDue(s, at(14, 9)), true);
  const done = manualRun(s, at(14, 9, 1), at(14, 9, 2));
  assert.equal(isDue(done, at(14, 12)), false);
  assert.equal(isDue(done, at(15, 9)), true, '다음 날 정한 시각에는 다시');
  assert.equal(isDue({ ...s, on: false }, at(14, 12)), false);
});

test('정한 시각 전에 시작해 뒤에 끝난 수동 점검은 오늘 몫으로 치지 않고 장부도 고치지 않는다(GPT GA9)', () => {
  const s = manualRun(base(), at(14, 8, 59), at(14, 9, 1), ['todo']);
  assert.equal(isDue(s, at(14, 9, 2)), true);
  assert.equal(s.book, null);
});

test('자정을 넘기면 어제 몫은 따로 돌리지 않고 오늘 정한 시각을 기다린다. 어제 장부의 다시 보기도 넘어오지 않는다', () => {
  const s = autoRun(base(), at(13, 23, 0), at(13, 23, 1), ['todo'], { not: [] });
  assert.equal(isDue(s, at(14, 0, 10)), false);
  assert.equal(isDue(s, at(14, 8, 59)), false);
  assert.equal(isDue(s, at(14, 9)), true);
  assert.deepEqual(retryRows(s, at(14, 10)), []);
});

test('버려진 회차는 15분 뒤 다시, 연달아 세 번까지. 끝까지 돈 회차가 셈을 0으로 되돌린다(Fable CA8, 설계 검토 고칠 것 4)', () => {
  let s = base();
  const t0 = at(14, 9, 0);
  assert.equal(shouldAutoRun(s, t0), true);
  s = noteAutoStart(s, t0);
  assert.equal(canTry(s, t0 + 14 * MIN), false);
  assert.equal(canTry(s, t0 + 15 * MIN), true);
  s = noteAutoStart(s, t0 + 15 * MIN);
  s = noteAutoStart(s, t0 + 30 * MIN);
  assert.equal(s.tries.n, 3);
  assert.equal(shouldAutoRun(s, t0 + 120 * MIN), false, '세 번 버려지면 그날은 멈춘다');
  assert.equal(scheduleWords(s, t0 + 120 * MIN), '오늘 저절로 점검을 마치지 못했습니다. 한 번 직접 점검해 주세요.');
  assert.equal(shouldAutoRun(s, at(15, 9)), true, '다음 날 시각 몫은 새로 센다');
  // 사람이 눌러 끝까지 돌면 셈이 0이 되고, 읽지 못한 줄이 남았으면 다시 보기가 이어진다
  const after = manualRun(s, t0 + 121 * MIN, t0 + 122 * MIN, ['todo']);
  assert.equal(after.tries.n, 0);
  assert.equal(shouldAutoRun(after, t0 + 182 * MIN), true);
});

test('읽지 못한 줄은 한 시간 뒤 저절로 다시 보고, 줄마다 저절로 회차에서 세 번까지(GPT GA3 · GA7, 설계 검토 고칠 것 1)', () => {
  let s = autoRun(base(), at(14, 9), at(14, 9, 5), ['todo'], { why: { todo: 'timeout' } });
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
  assert.equal(scheduleWords(s, at(14, 15), { names: NAMES }), '업무 파일 백업을 읽지 못했습니다. 다시 점검하면 한 번 더 봅니다.');
});

test('사람이 누른 회차는 줄의 세 번을 쓰지 않고, 저절로 다시 보기를 없애지 않는다(GPT GA2 · GA4, 설계 검토 A-2)', () => {
  let s = autoRun(base(), at(14, 9), at(14, 9, 2), ['todo']);
  s = manualRun(s, at(14, 9, 5), at(14, 9, 6), ['todo']);
  s = manualRun(s, at(14, 9, 7), at(14, 9, 8), ['todo']);
  assert.equal(s.last.auto, false);
  assert.deepEqual(s.book.rows.todo, { n: 1, at: at(14, 9, 8), why: 'none' }, '때와 까닭만 고친다');
  assert.equal(isDue(s, at(14, 10, 7)), false);
  assert.equal(shouldAutoRun(s, at(14, 10, 8)), true);
  // 사람이 누른 회차에서 처음 읽지 못한 줄도 0번으로 장부에 들어 한 시간 뒤 저절로 다시 본다(한계 6)
  const fresh = manualRun(base(), at(14, 9, 30), at(14, 9, 31), ['site']);
  assert.deepEqual(fresh.book.rows.site, { n: 0, at: at(14, 9, 31), why: 'none' });
  assert.equal(scheduleWords(fresh, at(14, 9, 32), { names: NAMES }), '내 사이트를 읽지 못해 오전 10:31에 다시 봅니다.');
  assert.equal(shouldAutoRun(fresh, at(14, 10, 31)), true);
  // 사람이 눌러 읽으면 그 줄은 닫힌다
  const closed = manualRun(s, at(14, 9, 40), at(14, 9, 41));
  assert.equal(closed.book.rows.todo.at, null);
  assert.equal(isDue(closed, at(14, 13)), false);
});

test('끝까지 돈 회차는 장부의 모든 줄을 옮긴다: 이번에 돌지 않은 줄은 지워 1분마다 다시 돌지 않는다(설계 검토 A-1)', () => {
  let s = autoRun(base(), at(14, 9), at(14, 9, 2), ['sns']);
  // 그 사이 SNS 연결을 끊어 다음 회차에서 SNS 줄이 빠진다
  s = autoRun(s, at(14, 10, 2), at(14, 10, 4), [], { not: ['sns'] });
  assert.equal(s.book.rows.sns, undefined);
  for (const m of [5, 6, 30, 90, 600]) assert.equal(isDue(s, at(14, 10, 4) + m * MIN), false, `${m}분 뒤`);
  // 끝까지 돈 저절로 회차 뒤에는 읽지 못한 줄의 때가 모두 그 회차의 끝이다(같은 때로 다시 때가 되는 줄이 없다)
  const mixed = autoRun(autoRun(base(), at(14, 9), at(14, 9, 2), ['todo', 'site']), at(14, 10, 2), at(14, 10, 6), ['site'], { not: ['todo'] });
  const open = Object.values(mixed.book.rows).filter(r => r.at !== null);
  assert.ok(open.length > 0 && open.every(r => r.at === at(14, 10, 6)));
  assert.equal(nextRetryAt(mixed, at(14, 10, 7)), at(14, 11, 6));
});

test('번갈아 실패하는 줄도 같은 몫에서 이어 세어 세 번에서 멈춘다(설계 검토 A-3)', () => {
  let s = autoRun(base(), at(14, 9), at(14, 9, 1), ['todo']);
  s = autoRun(s, at(14, 10, 1), at(14, 10, 2), ['site']);
  s = autoRun(s, at(14, 11, 2), at(14, 11, 3), ['todo']);
  assert.equal(s.book.rows.todo.n, 2);
  assert.equal(s.book.rows.site.n, 1);
  s = autoRun(s, at(14, 12, 3), at(14, 12, 4), ['todo']);
  assert.equal(s.book.rows.todo.n, 3);
  assert.equal(shouldAutoRun(s, at(14, 16)), false);
});

test('「매일 점검을 마쳤습니다.」는 한 몫에 한 번(설계 검토 A-4)', () => {
  const s0 = base();
  const s1 = autoRun(s0, at(14, 9), at(14, 9, 2));
  assert.equal(justSaid(s0, s1), true);
  const s2 = manualRun(s1, at(14, 11), at(14, 11, 1), ['todo']);
  assert.equal(justSaid(s1, s2), false);
  const s3 = autoRun(s2, at(14, 12, 1), at(14, 12, 2));
  assert.equal(justSaid(s2, s3), false, '같은 몫에서 다시 깨끗이 끝나도 다시 남기지 않는다');
  const s4 = autoRun(s3, at(15, 9), at(15, 9, 2));
  assert.equal(justSaid(s3, s4), true, '다음 날 몫은 새로');
  // 읽지 못한 줄이 있거나 사람이 누른 회차는 남기지 않는다
  assert.equal(justSaid(s0, autoRun(s0, at(14, 9), at(14, 9, 2), ['todo'])), false);
  assert.equal(justSaid(s0, manualRun(s0, at(14, 9), at(14, 9, 2))), false);
});

test('오늘 한 줄의 차례: 버려져 멈춤, 다음 때가 있는 읽지 못함, 세 번을 채운 읽지 못함, 끝남(설계 검토 A-5)', () => {
  let s = autoRun(base(), at(14, 9), at(14, 9, 2), ['todo']);
  assert.equal(scheduleWords(s, at(14, 9, 3), { names: NAMES }), '일감과 문의를 읽지 못해 오전 10:02에 다시 봅니다.');
  assert.equal(scheduleWords(s, at(14, 10, 30), { names: NAMES }), '일감과 문의를 읽지 못해 곧 다시 봅니다.', '때가 지났는데 아직 못 돌았으면 곧');
  for (const m of [2, 17, 32]) s = noteAutoStart(s, at(14, 10, m));
  assert.equal(shouldAutoRun(s, at(14, 12)), false);
  assert.equal(scheduleWords(s, at(14, 12), { names: NAMES }), '오늘 저절로 점검을 마치지 못했습니다. 한 번 직접 점검해 주세요.');
  // 이름을 모르는 줄은 「몇 가지를」로 말한다
  const unknown = autoRun(base(), at(14, 9), at(14, 9, 2), ['update']);
  assert.equal(scheduleWords(unknown, at(14, 9, 3)), '몇 가지를 읽지 못해 오전 10:02에 다시 봅니다.');
});

test('밤 11시 넘어 읽지 못한 줄은 한 시간 뒤가 다음 날이라 다시 본다고 약속하지 않는다. 그날 몫의 장부는 자정에 끝난다(카본 화면 검수 F1)', () => {
  // 밤에 앱을 처음 열어 놓친 점검이 오후 11:10에 끝났고 일감을 읽지 못했다
  const s = autoRun(base(), at(14, 23, 5), at(14, 23, 10), ['todo']);
  assert.deepEqual(retryRows(s, at(14, 23, 20)), []);
  assert.equal(nextRetryAt(s, at(14, 23, 20)), null);
  assert.equal(isDue(s, at(14, 23, 59)), false);
  assert.equal(scheduleWords(s, at(14, 23, 20), { names: NAMES }), '일감과 문의를 읽지 못했습니다. 다시 점검하면 한 번 더 봅니다.');
  // 한 시간 뒤가 그날 안이면 지금처럼 그때 다시 본다
  const late = autoRun(base(), at(14, 22, 40), at(14, 22, 45), ['todo']);
  assert.equal(scheduleWords(late, at(14, 22, 50), { names: NAMES }), '일감과 문의를 읽지 못해 오후 11:45에 다시 봅니다.');
  assert.equal(isDue(late, at(14, 23, 45)), true);
});

test('하루 가운데 시각을 바꾸면 앞 시각 몫의 장부는 쓰지 않는다(한계 5)', () => {
  const s = autoRun(base(), at(14, 9), at(14, 9, 5), ['todo']);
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
  assert.equal(shouldAutoRun(s, at(14, 11), { firstrun: true }), false);
  assert.equal(scheduleWords(s, at(14, 11), { firstrun: true }), '내일부터 매일 오전 9시에 저절로 점검합니다.');
  assert.equal(shouldAutoRun(s, at(15, 9), { firstrun: true }), true, '다음 날에는 처음 안내가 남아 있어도 돈다');
  assert.equal(shouldAutoRun(s, at(14, 11), { firstrun: false }), true);
});

test('오늘 한 줄: 저절로 끝남, 사람이 누름, 아직, 어제', () => {
  const s = base();
  assert.equal(scheduleWords(s, at(14, 8)), '매일 오전 9시에 저절로 점검합니다.');
  const auto = autoRun(s, at(14, 9), at(14, 9, 2));
  assert.equal(scheduleWords(auto, at(14, 12)), '오늘 오전 9:02에 저절로 점검했습니다.');
  const manual = manualRun(s, at(14, 15, 9), at(14, 15, 10));
  assert.equal(scheduleWords(manual, at(14, 16)), '마지막 점검 오늘 오후 3:10');
  assert.equal(scheduleWords(manual, at(15, 8)), '매일 오전 9시에 저절로 점검합니다. 마지막 점검은 어제 오후 3:10입니다.');
  assert.equal(scheduleWords({ ...s, on: false }, at(14, 12)), '');
});

test('시각 글: 오늘, 어제, 그 전', () => {
  const now = at(14, 12);
  assert.equal(clockWords(at(14, 0, 5), now), '오늘 오전 12:05');
  assert.equal(clockWords(at(13, 15, 10), now), '어제 오후 3:10');
  assert.equal(clockWords(at(12, 9), now), '12월 12일 오전 9:00');
  assert.equal(clockWords(null, now), '');
  assert.equal(slotAt('07:30', now), at(14, 7, 30));
  assert.equal(T.tries, 3);
  assert.equal(T.rowTries, 3);
});
