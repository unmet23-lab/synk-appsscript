// 7일 AI 숙제의 계산과 기기 저장(장 261214-ACADEMY-seven-day-ai-homework 「시험 계획」).
// 여는 쪽, 지난 숙제, 8일째, 시각 지남, 줄어든 시간 경계(0, 29, 30분), 한 달과 돈, 달력 링크와 .ics, 앱 안 브라우저, 입구의 일 이름을 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as C from '../experiences/synk-home-v2/public/shift/ai-homework/core.mjs';
import { COPY } from '../experiences/synk-home-v2/public/shift/ai-homework/data.mjs';
import { ROLES, TASKS } from '../experiences/ai-one-task/data.mjs';
import { readSheetText } from '../packages/shop-sheet/shop-sheet.mjs';

const read = (rel) => fs.readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

test('입구 「내 일 하나」의 직업과 일 이름이 원본과 같다', () => {
  assert.deepEqual([...C.ROLE_IDS], ROLES.map((r) => r.id));
  assert.deepEqual({ ...C.TASK_TITLES }, Object.fromEntries(Object.entries(TASKS).map(([id, t]) => [id, t.title])));
  assert.deepEqual(C.taskFromSearch('?role=shop&task=promo'), { task: 'promo', role: 'shop', title: '가게 홍보 글' });
  assert.deepEqual(C.taskFromSearch('?task=promo&role=pirate'), { task: 'promo', role: null, title: '가게 홍보 글' });
  for (const q of ['', '?task=', '?task=toString', '?task=__proto__', '?task=nope']) assert.equal(C.taskFromSearch(q), null, q);
});

test('시작일은 실제 날짜만 받고, 주소가 이기며, 없으면 시작 쪽을 연다', () => {
  assert.equal(C.parseStart('2026-12-17'), '2026-12-17');
  for (const v of ['2026-02-30', '2026-13-01', '1999-12-31', '3000-01-01', '2026-1-1', '20261217', '', null, 7]) assert.equal(C.parseStart(v), null, String(v));
  assert.deepEqual(C.resolveStart('2026-12-17', '2026-12-01'), { start: '2026-12-17', from: 'url' });
  assert.deepEqual(C.resolveStart(null, '2026-12-01'), { start: '2026-12-01', from: 'store' }, 's를 생략하면 이 기기의 시작일');
  assert.deepEqual(C.resolveStart('bad', '2026-12-01'), { start: null, from: null }, 's를 잘못 적으면 옛 과정 대신 시작 쪽');
  for (const s of ['2026-12-22.', '2026-12-2', '20261222', '2026-02-29', '']) assert.deepEqual(C.pageFor(`?s=${s}`, '2026-12-17', '2026-12-23'), { name: 'start' }, s);
  assert.equal(C.pageFor('?role=shop&task=promo', '2026-12-17', '2026-12-23').view, 7);
  assert.deepEqual(C.resolveStart(null, 'bad'), { start: null, from: null });
  assert.deepEqual(C.pageFor('', null, '2026-12-17'), { name: 'start' });
  assert.deepEqual(C.pageFor('?s=2026-02-30', null, '2026-12-17'), { name: 'start' });
});

test('날 수: 시작 전은 1일, 8일째부터는 7일, 지난 숙제는 앞 날만 연다', () => {
  const at = (today, search = '?s=2026-12-17') => C.pageFor(search, null, today);
  assert.equal(at('2026-12-16').current, 1, '시작 전');
  assert.equal(at('2026-12-17').current, 1);
  assert.equal(at('2026-12-23').current, 7);
  assert.equal(at('2026-12-24').current, 7, '8일째');
  assert.equal(at('2027-03-01').current, 7);
  assert.equal(C.rawDay('2026-12-28', '2027-01-03'), 7, '해 넘김');
  assert.equal(C.rawDay('2028-02-28', '2028-03-01'), 3, '윤년');
  assert.equal(at('2026-12-20', '?s=2026-12-17&d=2').view, 2);
  assert.equal(at('2026-12-20', '?s=2026-12-17&d=4').view, 4, '오늘');
  assert.equal(at('2026-12-20', '?s=2026-12-17&d=6').view, 4, '앞으로 올 날은 열지 않는다');
  assert.equal(at('2026-12-20', '?s=2026-12-17&d=0').view, 4);
  assert.equal(at('2026-12-20', '?s=2026-12-17&d=2x').view, 4);
  assert.deepEqual(C.pastDays(4), [1, 2, 3]);
  assert.deepEqual(C.pastDays(1), []);
});

test('끝난 과정은 7일째 다음 날부터 over, cal=1은 시작일을 지닌 채 시작 쪽을 연다', () => {
  const at = (today, search = '?s=2026-12-17') => C.pageFor(search, null, today);
  assert.equal(at('2026-12-23').over, false, '7일째');
  assert.equal(at('2026-12-24').over, true, '8일째');
  assert.equal(at('2026-12-24').current, 7, '알림 주소로 열면 여전히 7일째 쪽');
  const stored = C.pageFor('?role=shop&task=promo', '2026-12-17', '2026-12-24');
  assert.equal(stored.from, 'store');
  assert.equal(stored.over, true);
  assert.deepEqual(C.pageFor('?s=2026-12-17&cal=1', null, '2026-12-17'), { name: 'start', start: '2026-12-17' });
  assert.deepEqual(C.pageFor('?cal=1', null, '2026-12-17'), { name: 'start' });
  assert.deepEqual(C.pageFor('?cal=1&task=reply', '2026-12-16', '2026-12-17'), { name: 'start', anew: true }, '앱에서 옮겨 온 주소는 하던 과정이 있어도 시작 쪽');
});

test('줄어든 시간: 고치고 확인한 시간까지 빼고, 경계는 0, 29, 30분', () => {
  const one = (run, fix) => [{ run, fix }];
  assert.equal(C.weeklySaved({ before: 30, runs: one(2, 5), perWeek: 3 }), 69);
  assert.equal(C.bandOf(C.weeklySaved({ before: 10, runs: one(5, 5), perWeek: 4 })), 'none', '0분');
  assert.equal(C.bandOf(C.weeklySaved({ before: 10, runs: one(5, 8), perWeek: 2 })), 'none', '음수');
  assert.equal(C.bandOf(29), 'under30');
  assert.equal(C.bandOf(1), 'under30');
  assert.equal(C.bandOf(30), '30plus');
  assert.equal(C.bandOf(null), null);
  assert.equal(C.weeklySaved({ before: 30, runs: [], perWeek: 3 }), null, '써 본 기록이 없음');
  assert.equal(C.weeklySaved({ runs: one(2, 5), perWeek: 3 }), null, '전에 걸리던 시간이 없음');
  assert.equal(C.summary({ before: 30, runs: [], perWeek: 3 }), null);
});

test('써 본 기록이 여럿이면 평균으로 셈하고, 반올림은 마지막에 한 번만 한다', () => {
  const runs = [{ run: 2, fix: 5 }, { run: 3, fix: 4.5 }, { run: 2.5, fix: 4 }];
  assert.deepEqual(C.averageRuns(runs), { n: 3, run: 2.5, fix: 4.5 });
  assert.equal(C.weeklySaved({ before: 30, runs, perWeek: 3 }), 69);
  // 한 번 줄어든 시간의 평균은 3.333…분. 먼저 3으로 자르면 일곱 번에 21분이 된다
  assert.equal(C.weeklySaved({ before: 10, runs: [{ run: 1, fix: 5 }, { run: 1, fix: 6 }, { run: 1, fix: 6 }], perWeek: 7 }), 23);
  assert.ok(Object.is(C.weeklySaved({ before: 6, runs: [{ run: 1, fix: 5 }], perWeek: 3 }), 0), '0은 -0이 아니다');
  assert.equal(C.averageRuns([]), null);
  assert.equal(C.formatShort(2.5), '2.5분');
  assert.equal(C.formatShort(10 / 3), '3.3분');
  assert.equal(C.formatShort(90), '1시간 30분');
  assert.equal(C.formatShort(60.5), '1시간 0.5분');
  assert.equal(C.formatShort(59.96), '1시간');
  assert.equal(C.formatShort(0), '0분');
});

test('써 본 기록은 일곱 칸까지 쌓이고, 보태거나 지우면 골라 둔 구간을 다시 고르게 비운다', () => {
  let s = { ...C.fresh(), band: '30plus' };
  for (let i = 0; i < 9; i++) s = C.addRun(s, { run: i, fix: 1 });
  assert.equal(s.runs.length, 7);
  assert.equal(s.band, null);
  s = C.dropRun({ ...s, band: 'none' }, 0);
  assert.deepEqual([s.runs.length, s.runs[0].run, s.band], [6, 1, null]);
});

test('한 달은 네 주로 치고, 돈은 한 시간의 값을 적었을 때만 100원 단위로', () => {
  assert.equal(C.monthlyMinutes(69), 276);
  assert.equal(C.monthlyMinutes(-6), 0);
  assert.equal(C.monthlyWon(69, 20000), 92000);
  assert.equal(C.monthlyWon(69, null), null);
  assert.equal(C.monthlyWon(0, 20000), null);
  assert.deepEqual(C.summary({ before: 30, runs: [{ run: 2, fix: 5 }], perWeek: 3, hourly: 20000 }), { weekly: 69, band: '30plus', monthly: 276, won: 92000, average: { n: 1, run: 2, fix: 5 } });
  assert.equal(C.formatMinutes(69), '1시간 9분');
  assert.equal(C.formatMinutes(120), '2시간');
  assert.equal(C.formatMinutes(0), '0분');
  assert.equal(C.formatWon(99700), '99,700원');
});

test('숫자 칸은 쉼표, 띄어쓰기, 전각 숫자를 받고 범위 밖과 숫자가 아닌 값은 버린다', () => {
  assert.equal(C.parseNumber('20,000', C.LIMITS.hourly), 20000);
  assert.equal(C.parseNumber(' ３０ ', C.LIMITS.minutes), 30);
  assert.equal(C.parseNumber('0', C.LIMITS.fix), 0);
  assert.equal(C.parseNumber('1.5', C.LIMITS.run), 1.5, '분은 0.5 단위까지');
  assert.equal(C.parseNumber('０．５', C.LIMITS.minutes), 0.5);
  for (const [v, lim] of [['0', C.LIMITS.minutes], ['601', C.LIMITS.minutes], ['71', C.LIMITS.perWeek], ['-3', C.LIMITS.run], ['1.3', C.LIMITS.run], ['600.5', C.LIMITS.run], ['1.5', C.LIMITS.perWeek], ['.5', C.LIMITS.run], ['30분', C.LIMITS.minutes], ['', C.LIMITS.run], ['999', C.LIMITS.hourly]]) {
    assert.equal(C.parseNumber(v, lim), null, v);
  }
});

test('달력: 오늘부터 넣고, 고른 시각이 지났으면 1일을 바로 연다', () => {
  assert.deepEqual(C.calendarPlan(new Date(2026, 11, 17, 8, 59), '09:00'), { start: '2026-12-17', passed: false });
  assert.deepEqual(C.calendarPlan(new Date(2026, 11, 17, 9, 0), '09:00'), { start: '2026-12-17', passed: true });
  assert.deepEqual(C.calendarPlan(new Date(2026, 11, 17, 23, 50), '22:00'), { start: '2026-12-17', passed: true });
  assert.equal(C.timeOptions()[0], '06:00');
  assert.equal(C.timeOptions().at(-1), '22:00');
  assert.equal(C.timeLabel('00:30'), '오전 12:30');
  assert.equal(C.timeLabel('12:00'), '오후 12:00');
  assert.equal(C.timeLabel('21:30'), '오후 9:30');
});

test('Google 캘린더 링크: 15분 일정, 매일 7회, 과정 주소와 시작일만 담는다', () => {
  const url = C.courseUrl('https://synk.im/anything?x=1#h', '2026-12-17');
  assert.equal(url, 'https://synk.im/shift/ai-homework/?s=2026-12-17');
  const g = new URL(C.googleCalendarUrl({ start: '2026-12-17', time: '23:50', title: COPY.start.event_title, details: url, tz: 'Asia/Seoul' }));
  assert.equal(g.origin + g.pathname, 'https://calendar.google.com/calendar/render');
  assert.equal(g.searchParams.get('action'), 'TEMPLATE');
  assert.equal(g.searchParams.get('dates'), '20261217T235000/20261218T000500', '자정 넘김');
  assert.equal(g.searchParams.get('recur'), 'RRULE:FREQ=DAILY;COUNT=7');
  assert.equal(g.searchParams.get('ctz'), 'Asia/Seoul');
  assert.equal(g.searchParams.get('details'), url);
  const noTz = new URL(C.googleCalendarUrl({ start: '2026-12-17', time: '09:00', title: 't', details: 'd', tz: '../etc' }));
  assert.equal(noTz.searchParams.has('ctz'), false);
});

test('.ics: CRLF, 75바이트 접기, 매일 7회, 일정 시작 때 울리는 알림 하나', () => {
  const url = 'https://synk.im/shift/ai-homework/?s=2026-12-17';
  const ics = C.buildIcs({ start: '2026-12-17', time: '09:00', title: COPY.start.event_title, description: COPY.start.event_details.replace('{url}', url), url, now: new Date(Date.UTC(2026, 11, 16, 23, 0, 0)) });
  assert.ok(ics.endsWith('\r\n'));
  assert.equal(ics.split('\r\n').filter((l) => l && !l.startsWith(' ')).some((l) => /[^\r]\n/.test(l)), false);
  for (const line of ics.split('\r\n')) assert.ok(new TextEncoder().encode(line).length <= 75, line);
  const unfolded = ics.replace(/\r\n /g, '');
  for (const part of ['BEGIN:VCALENDAR', 'DTSTART:20261217T090000', 'DTEND:20261217T091500', 'RRULE:FREQ=DAILY;COUNT=7', 'TRIGGER:PT0M', 'DTSTAMP:20261216T230000Z',
    `URL:${url}`, 'UID:ai-homework-2026-12-17-0900@synk.im', `SUMMARY:${COPY.start.event_title}`, 'END:VCALENDAR']) {
    assert.ok(unfolded.includes(part), part);
  }
  assert.ok(unfolded.includes('\\n'), '메모의 줄바꿈은 \\n으로');
  assert.equal(C.buildIcs({ start: '2026-12-17', time: '09:00', title: 'a,b;c', description: 'x', url, now: new Date(0) }).includes('SUMMARY:a\\,b\\;c'), true);
});

test('앱 안 브라우저는 이름 문자열로만 가린다', () => {
  for (const ua of ['Mozilla/5.0 (iPhone) Mobile/15E148 Instagram 360.0', 'Mozilla/5.0 (Linux; Android 14) KAKAOTALK 10.9', 'Mozilla/5.0 (iPhone) [FBAN/FBIOS;FBAV/450]', 'Mozilla/5.0 NAVER(inapp; search; 1)']) {
    assert.equal(C.inAppBrowser(ua), true, ua);
  }
  for (const ua of ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) Version/18.1 Mobile/15E148 Safari/604.1', 'Mozilla/5.0 (Windows NT 10.0) Chrome/131.0 Safari/537.36', '']) {
    assert.equal(C.inAppBrowser(ua), false, ua);
  }
  assert.equal(C.isIOS('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1)'), true);
});

test('기기 저장: 틀린 칸은 버리고, 저장이 막혀도 던지지 않는다', () => {
  const n = C.normalize({ s: '2026-12-17', time: '25:00', task: 'x'.repeat(200), done: [3, 1, 1, 9, 'a'], d1: { minutes: 30, perWeek: 999, hourly: 20000 }, runs: [{ run: 2, fix: 5 }, { run: -1, fix: 5 }, { run: 2.3, fix: 5 }, { run: '2', fix: 5 }, null, { run: 1.5, fix: 0 }], path: 'boat', answer: 'applied', band: '30plus' });
  assert.equal(n.s, '2026-12-17'); assert.equal(n.time, null); assert.equal(n.task.length, 80);
  assert.deepEqual(n.done, [1, 3]); assert.deepEqual(n.d1, { minutes: 30, hourly: 20000 }); assert.deepEqual(n.runs, [{ run: 2, fix: 5 }, { run: 1.5, fix: 0 }]);
  assert.equal(n.path, null); assert.equal(n.answer, 'applied'); assert.equal(n.band, '30plus');
  assert.deepEqual(C.normalize('junk'), C.fresh());
  // 앞 판에서 4일에 한 번 잰 값(d4)은 첫 칸으로 옮기고, 한쪽만 적은 것은 빈 칸을 채울 값(half)으로 들고 있는다
  assert.deepEqual(C.normalize({ d4: { run: 2, fix: 5 } }).runs, [{ run: 2, fix: 5 }]);
  assert.deepEqual(C.normalize({ d4: { fix: 5 } }).runs, []);
  assert.deepEqual(C.normalize({ d4: { fix: 5 } }).half, { fix: 5 });
  assert.deepEqual(C.normalize(C.normalize({ d4: { fix: 5 } })).half, { fix: 5 }, '다시 저장하고 열어도 남는다');
  assert.deepEqual(C.normalize({ d4: { run: 2, fix: 5 } }).half, {});
  assert.deepEqual(C.addRun(C.normalize({ d4: { fix: 5 } }), { run: 2, fix: 5 }).half, {});
  assert.equal(C.normalize({ runs: Array.from({ length: 9 }, () => ({ run: 1, fix: 1 })) }).runs.length, 7);

  const shut = C.makeStore(() => { throw new DOMException('no', 'SecurityError'); });
  assert.equal(shut.ok, false);
  shut.save({ ...C.fresh(), s: '2026-12-17' });
  assert.equal(shut.load().s, '2026-12-17', '쪽을 연 동안은 기억한다');
  const m = new Map();
  const ok = C.makeStore(() => ({ getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }));
  assert.equal(ok.ok, true);
  ok.save(C.markDone({ ...C.fresh(), s: '2026-12-17' }, 2));
  assert.deepEqual(ok.load().done, [2]);
  m.set(C.STORE_KEY, '{broken');
  assert.deepEqual(ok.load(), C.fresh());

  // C1: 처음 시험 저장은 됐는데 본 저장에서 다 차면, 그 뒤로는 쪽을 연 동안 기억한 것을 읽고 ok도 내린다
  const full = new Map([[C.STORE_KEY, JSON.stringify({ ...C.fresh(), s: '2026-12-01' })]]);
  const quota = C.makeStore(() => ({
    getItem: (k) => full.get(k) ?? null,
    setItem: (k, v) => { if (k === C.STORE_KEY) throw new DOMException('가득 참', 'QuotaExceededError'); full.set(k, v); },
    removeItem: (k) => full.delete(k),
  }));
  assert.equal(quota.ok, true);
  quota.save(C.markDone({ ...C.fresh(), s: '2026-12-17' }, 1));
  assert.equal(quota.ok, false, '다 찬 뒤에는 저장되지 않는다고 알린다');
  assert.deepEqual([quota.load().s, quota.load().done], ['2026-12-17', [1]], '옛 저장값 대신 방금 기억한 것을 읽는다');
});

// 달력 알림은 날마다 새 탭을 연다. 탭 둘이 같은 저장소를 쓴다
const sharedStores = (n = 2) => {
  const m = new Map();
  const ls = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
  return Array.from({ length: n }, () => C.makeStore(() => ls));
};

test('옛 탭에서 눌러도 다른 탭에서 적은 칸은 남고 바꾼 칸만 얹힌다', () => {
  const [a, b] = sharedStores();
  a.save({ ...C.fresh(), s: '2026-12-17' });
  const old = a.load();
  b.edit(b.load(), (s) => C.markDone(C.addRun(s, { run: 2, fix: 5 }), 4));
  const next = a.edit(old, (s) => ({ ...s, path: 'scheduled' }));
  assert.deepEqual([next.runs, next.done, next.path], [[{ run: 2, fix: 5 }], [4], 'scheduled']);
  assert.deepEqual(b.load(), next);
});

test('다른 시작일의 과정은 섞이지 않고, 비켜 둔 과정은 그 주소로 다시 열면 이어진다', () => {
  const [a, b] = sharedStores();
  a.save({ ...C.fresh(), s: '2026-12-10', task: '지난주 주문 정리', band: '30plus' });
  const old = a.load();
  const now = b.open('2026-12-17');
  assert.deepEqual([now.s, now.task, now.band], ['2026-12-17', '', null]);
  // 비켜 둔 과정을 보고 있던 탭에서 적은 것은 그 과정에 남고 지금 과정은 그대로다
  a.edit(old, (s) => C.markDone(s, 7));
  assert.deepEqual([b.load().s, b.load().done, b.course('2026-12-10').done], ['2026-12-17', [], [7]]);
  assert.equal(b.open('2026-12-10').task, '지난주 주문 정리');
  assert.equal(b.course('2026-12-17').s, '2026-12-17');
  assert.equal(b.course('2026-12-01'), null);
  // 연 적 없는 앞선 시작일은 비운 과정이 아니다
  assert.equal(b.gone('2026-12-01'), false);
});

test('비우고 새로 시작하면 그 과정만 없어지고, 옛 탭이 되살리지 못하고, 같은 날 다시 시작할 수 있다', () => {
  const [a, b] = sharedStores();
  a.save(C.markDone({ ...C.fresh(), s: '2026-12-17', task: '재고 조사' }, 1));
  const old = a.load();
  b.open('2026-12-18');
  b.edit(b.load(), (s) => C.markDone(s, 2));
  // 12-17을 보던 탭에서 비운다. 그사이 다른 탭이 연 12-18은 남는다
  a.clear('2026-12-17', '자주 오는 문의 답장');
  assert.deepEqual(a.load(), { ...C.fresh(), task: '자주 오는 문의 답장' });
  assert.deepEqual([a.gone('2026-12-17'), a.course('2026-12-17'), a.course('2026-12-18').done], [true, null, [2]]);
  b.edit(old, (s) => C.markDone(s, 3));
  assert.deepEqual([a.load().s, a.course('2026-12-17')], [null, null]);
  assert.deepEqual([a.open('2026-12-17').done, a.gone('2026-12-17')], [[], false]);
});

test('과정을 바꾸다 저장 공간이 차도 기기에 남은 두 과정의 기록은 지우지 않는다', () => {
  const m = new Map();
  let full = false;
  const ls = { getItem: (k) => m.get(k) ?? null, removeItem: (k) => m.delete(k), setItem: (k, v) => { if (full && v.length > 15) throw new DOMException('가득 참', 'QuotaExceededError'); m.set(k, v); } };
  const store = C.makeStore(() => ls);
  store.save({ ...C.fresh(), s: '2026-12-17', task: '가' });
  store.open('2026-12-21');
  full = true;
  assert.equal(store.open('2026-12-17').task, '가');
  assert.equal(store.ok, false);
  const again = C.makeStore(() => ls);
  assert.deepEqual([again.course('2026-12-17')?.task, again.course('2026-12-21')?.s], ['가', '2026-12-21']);
});

test('1일의 시간을 고쳐 계산한 구간이 달라지면 골라 둔 구간을 비우고, 같으면 둔다', () => {
  const s = { ...C.fresh(), task: 'x', d1: { minutes: 10, perWeek: 3, hourly: 20000 }, runs: [{ run: 5, fix: 5 }], band: 'none' };
  assert.equal(C.setTimes(s, { minutes: 30 }).band, null);
  assert.equal(C.setTimes(s, { perWeek: 5 }).band, 'none');
  assert.deepEqual(C.setTimes(s, { hourly: undefined }).d1, { minutes: 10, perWeek: 3 });
  assert.deepEqual(C.setTimes(s, {}).d1, s.d1);
});

test('지울 기록은 최신 줄에서 다시 찾는다', () => {
  const [x, y] = [{ run: 1, fix: 1 }, { run: 2, fix: 2 }];
  assert.equal(C.findRun([x, y], [x, y], 1), 1);
  assert.equal(C.findRun([y], [x, y], 1), 0, '다른 탭에서 앞줄을 지웠다');
  assert.equal(C.findRun([x], [x, y], 1), -1);
  assert.equal(C.findRun([{ ...x }], [x, x], 0), -1, '같은 시간의 두 줄 가운데 하나를 다른 탭에서 지웠다');
  assert.equal(C.findRun([x, y, x], [x, x], 1), 2);
});

test('앱 안에서 옮길 주소는 달력 단추가 있는 시작 쪽이고 들고 온 일을 지닌다', () => {
  const entry = C.taskFromSearch('?role=shop&task=reply');
  assert.equal(C.startUrl('https://synk.im/x?y=1', { entry }), 'https://synk.im/shift/ai-homework/?cal=1&role=shop&task=reply');
  assert.equal(C.startUrl('https://synk.im'), 'https://synk.im/shift/ai-homework/?cal=1');
  assert.deepEqual([C.entryOf('자주 오는 문의 답장')?.task, C.entryOf('우리 가게만의 일')], ['reply', null], '직접 적은 일 이름은 주소에 싣지 않는다');
  const kept = C.startUrl('https://synk.im', { keep: '2026-12-17', entry });
  assert.deepEqual(C.pageFor(new URL(kept).search, null, '2026-12-18'), { name: 'start', start: '2026-12-17' });
});

test('4일 요청문: 홍보 글이 아닌 일은 그 일 이름이 든 요청문을 쓴다', () => {
  assert.deepEqual(Object.entries(C.TASK_TITLES).filter(([, t]) => C.isPromoTask(t)).map(([id]) => id), ['promo']);
  for (const t of ['', '인스타그램 가게 홍보 글 쓰기', '신메뉴 홍보글', '홍보 문구 쓰기']) assert.equal(C.isPromoTask(t), true, t);
  for (const t of ['월별 홍보비 정산', '홍보 문의 답장', '홍보팀 회의록 요약', '홍보 글 조회수 집계', '가게 홍보 말고 재고 정리']) assert.equal(C.isPromoTask(t), false, t);
  assert.equal(COPY.days[3].template_any.split('{task}').length, 2);
  assert.ok(!COPY.days[3].template_any.includes('홍보'));
});

test('7일째 빵집 예시의 숫자는 화면 계산과 같다', () => {
  const sum = C.summary({ before: 30, perWeek: 3, hourly: 20000, runs: [{ run: 2, fix: 5 }, { run: 3, fix: 4.5 }, { run: 2.5, fix: 4 }] });
  for (const part of [C.formatShort(sum.average.run), C.formatShort(sum.average.fix), C.formatMinutes(sum.weekly), C.formatMinutes(sum.monthly), C.formatWon(sum.won)]) assert.ok(COPY.day7.example.includes(part), part);
});

test('7일째 묻는 차례: 길, 시간, 썼는지, 아직이에요, 구간, 카드', () => {
  const s = { ...C.fresh(), s: '2026-12-11' };
  assert.equal(C.day7Step(s), 'path');
  const p = { ...s, path: 'calendar' };
  assert.equal(C.day7Step(p), 'times');
  assert.equal(C.day7Step({ ...p, d1: { minutes: 30, perWeek: 3 } }), 'times', '써 본 기록이 없으면 시간을 묻는다');
  const t = { ...p, d1: { minutes: 30, perWeek: 3 }, runs: [{ run: 2, fix: 0 }] };
  assert.equal(C.day7Step(t), 'ask');
  assert.equal(C.day7Step({ ...t, answer: 'not_yet' }), 'not_yet');
  assert.equal(C.day7Step({ ...t, answer: 'applied' }), 'band');
  assert.equal(C.day7Step({ ...t, answer: 'applied', band: 'none' }), 'card');
});

test('화면 글: 고정 문구가 장과 같고, 시작 쪽 원문(index.html)이 화면 글과 같다', () => {
  assert.equal(COPY.start.google_note, 'Google 캘린더는 내 기본 알림 설정대로 울립니다');
  assert.equal(COPY.day7.q_scheduled, '시키지 않았는데 결과가 준비돼 있었나요');
  assert.equal(COPY.day7.q_calendar, '알림이 왔을 때 붙여 둔 요청문으로 바로 끝냈나요');
  assert.equal(COPY.day7.card_zero, '아직 줄지 않았어요');
  assert.deepEqual([COPY.day7.band_none, COPY.day7.band_under30, COPY.day7.band_30plus], ['줄지 않음', '일주일 30분 미만', '일주일 30분 이상']);
  for (const text of [COPY.days[3].homework, COPY.day7.intro]) assert.ok(text.includes('AI 답을 고치고 확인한 시간까지 넣어'), text);
  assert.equal(COPY.days.length, 6);
  assert.deepEqual(COPY.days.map((d) => d.company_source), ['R1', 'R2', 'R3', 'R4', 'R5', 'R7']);
  assert.equal(COPY.day7.company_source, 'R8');
  const walk = (o, out = []) => { if (typeof o === 'string') out.push(o); else if (o && typeof o === 'object') for (const v of Object.values(o)) walk(v, out); return out; };
  for (const s of walk(COPY)) assert.equal(/[·—→]/.test(s), false, s);

  const html = read('experiences/synk-home-v2/public/shift/ai-homework/index.html');
  const text = (s) => s.replace(/<br>/g, '\n').replace(/<[^>]+>/g, '').trim();
  assert.equal(text(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)[1]), COPY.start.title);
  assert.equal(html.match(/<title>([^<]+)<\/title>/)[1], COPY.meta.title);
  assert.ok(html.includes(`<meta name="description" content="${COPY.meta.description}">`));
  for (const s of [COPY.start.kicker, COPY.start.lead, COPY.start.calendar_head, COPY.start.calendar_help, COPY.start.gets_head, ...COPY.start.gets, COPY.start.privacy, COPY.common.noscript]) {
    assert.ok(html.includes(s), s);
  }
});

test('둘째 날에 적은 가게 한 장을 「우리 가게 한 장」의 붙이기가 읽는다', () => {
  const { template, example } = COPY.days[1], left = [], got = readSheetText(example, left);
  assert.deepEqual(Object.keys(got).sort(), ['goods', 'line', 'name', 'price', 'terms', 'way', 'who']);
  assert.equal(got.name, COPY.example_shop);
  assert.deepEqual(left, [example.split('\n')[2]], '열여섯 줄에 없는 「지금 가장 모자란 손」만 남은 글이다');
  assert.deepEqual(readSheetText(template), {}, '빈 틀');
});
