import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SETTLE_KEY, MAX_TASKS, MAX_TASK_TEXT, MAX_HALVES, PAST_DAYS, FUTURE_DAYS, GUEST_OWNER,
  isDay, seoulDay, addDays, daysLeft, weekStart, inRange, cleanText, createSettle, normalizeSettle, isEmptySettle,
  setDate, workNow, setCap, addWork, clearWork, addTask, toggleTask, removeTask, tidySettle,
  ddayText, toneOf, hoursText, settleRows, nearestKey, taskList, settleIcs, createSettleStore
} from './settle-shape.mjs';
import { renderSettle, renderSettleEntry, heroKey, QUICK_TASKS, SETTLE_ERRORS } from './settle-ui.mjs';
import { createSettleController } from './settle-app.mjs';

const TODAY = '2026-11-30'; // 월요일
const NOW = new Date('2026-11-30T12:00:00+09:00');
const HIKOREA = [{ title: { ko: '하이코리아', en: 'HiKorea' }, url: 'https://www.hikorea.go.kr/' }];
const textOf = (html) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
const memory = () => ({ data: {}, getItem(k) { return Object.hasOwn(this.data, k) ? this.data[k] : null; }, setItem(k, v) { this.data[k] = String(v); }, removeItem(k) { delete this.data[k]; } });
const view = (settle, extra = {}) => ({ lang: 'ko', settle: normalizeSettle(settle), now: NOW, persisted: true, links: HIKOREA, ui: {}, ...extra });
const filled = () => ({ ...createSettle(), topikEnd: '2027-01-10', stayEnd: '2027-06-30', work: { cap: 25, week: TODAY, halves: 24 } });
const BAD = /\sstyle=|undefined|NaN|\[object/;

test('서울 날짜: 기기 시간대와 상관없이 서울 자정에 날이 바뀐다', () => {
  assert.equal(seoulDay(new Date('2026-11-30T14:59:59Z')), '2026-11-30');
  assert.equal(seoulDay(new Date('2026-11-30T15:00:00Z')), '2026-12-01');
  assert.equal(seoulDay(new Date('2026-12-31T15:00:00Z')), '2027-01-01');
  assert.equal(seoulDay(Date.parse('2026-11-30T03:00:00Z')), '2026-11-30', '숫자 시각도 받는다');
});

test('날짜 셈: 남은 날, 윤년, 주의 월요일', () => {
  assert.equal(daysLeft('2027-01-10', TODAY), 41);
  assert.equal(daysLeft('2027-06-30', TODAY), 212);
  assert.equal(daysLeft(TODAY, TODAY), 0);
  assert.equal(daysLeft('2026-11-29', TODAY), -1);
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(addDays('2027-02-28', 1), '2027-03-01');
  assert.equal(weekStart('2026-11-30'), '2026-11-30');
  assert.equal(weekStart('2026-12-06'), '2026-11-30', '일요일은 그 주의 끝');
  assert.equal(weekStart('2027-01-01'), '2026-12-28', '해가 바뀌는 주');
  assert.equal(isDay('2026-02-30'), false);
  assert.equal(isDay('2026-2-3'), false);
  assert.equal(inRange(addDays(TODAY, -PAST_DAYS), TODAY), true);
  assert.equal(inRange(addDays(TODAY, -PAST_DAYS - 1), TODAY), false);
  assert.equal(inRange(addDays(TODAY, FUTURE_DAYS + 1), TODAY), false);
  assert.equal(inRange('1026-01-10', TODAY), false, '잘못 넣은 해');
});

test('읽기: 깨진 저장값은 틀린 칸만 비우고 던지지 않는다', () => {
  assert.deepEqual(normalizeSettle(null), createSettle());
  assert.deepEqual(normalizeSettle({ v: 2, topikEnd: '2027-01-10' }), createSettle(), '다른 판');
  const got = normalizeSettle({ v: 1, topikEnd: '2027-02-30', stayEnd: '2027-06-30', work: { cap: 999, week: '2026-12-01', halves: 5 },
    tasks: [{ id: 't1', text: '  외국인등록증\n찾기  ', day: 'x', done: null }, { id: 't1', text: '같은 id', day: null, done: null }, { id: 'bad', text: 'x' }, { id: 't2', text: '   ', day: null }] });
  assert.equal(got.topikEnd, null, '없는 날');
  assert.equal(got.stayEnd, '2027-06-30');
  assert.deepEqual(got.work, { cap: null, week: null, halves: 0 }, '범위 밖 허가 시간, 월요일이 아닌 주');
  assert.deepEqual(got.tasks, [{ id: 't1', text: '외국인등록증 찾기', day: null, done: null }]);
  const many = { v: 1, tasks: Array.from({ length: 30 }, (_, i) => ({ id: 't' + (i + 1), text: '일 ' + i, day: null, done: null })) };
  assert.equal(normalizeSettle(many).tasks.length, MAX_TASKS);
});

test('할 일 글: 제어 문자와 줄바꿈을 지우고 60자에서 글자를 가운데서 자르지 않는다', () => {
  assert.equal(cleanText('a\u0000b\tc d'), 'a b c d');
  assert.equal([...cleanText('가'.repeat(80))].length, MAX_TASK_TEXT);
  const emoji = '😀'.repeat(70);
  assert.equal([...cleanText(emoji)].length, MAX_TASK_TEXT);
  assert.equal(cleanText(emoji).length, MAX_TASK_TEXT * 2, '짝 문자를 반으로 자르지 않는다');
});

test('날짜 넣기: 범위 밖과 없는 날은 던지고, null은 지운다', () => {
  let s = setDate(createSettle(), 'topikEnd', '2027-01-10', TODAY);
  assert.equal(s.topikEnd, '2027-01-10');
  assert.throws(() => setDate(s, 'topikEnd', '2027-02-30', TODAY), RangeError);
  assert.throws(() => setDate(s, 'topikEnd', '1026-01-10', TODAY), RangeError);
  assert.throws(() => setDate(s, 'other', '2027-01-10', TODAY), RangeError);
  s = setDate(s, 'topikEnd', null, TODAY);
  assert.equal(s.topikEnd, null);
  assert.equal(setDate(createSettle(), 'stayEnd', '2026-11-01', TODAY).stayEnd, '2026-11-01', '지난 날도 넣을 수 있다');
});

test('시간제: 30분 단위로 세고, 주가 바뀌면 0으로 읽고, 0 아래와 한 주 위로 가지 않는다', () => {
  let s = setCap(createSettle(), 25);
  s = addWork(s, 2, TODAY); s = addWork(s, 1, TODAY);
  assert.deepEqual(workNow(s, TODAY), { cap: 25, week: TODAY, halves: 3 });
  assert.equal(hoursText(3), '1.5');
  assert.equal(hoursText(24), '12');
  assert.equal(workNow(s, '2026-12-06').halves, 3, '같은 주 일요일');
  assert.deepEqual(workNow(s, '2026-12-07'), { cap: 25, week: '2026-12-07', halves: 0 }, '다음 주 월요일');
  assert.deepEqual(addWork(s, 2, '2026-12-07').work, { cap: 25, week: '2026-12-07', halves: 2 }, '새 주는 0에서 센다');
  assert.equal(workNow({ ...s, work: { cap: 25, week: '2026-12-07', halves: 9 } }, TODAY).halves, 0, '앞선 주(시계가 뒤로 간 기기)의 값도 이번 주 것이 아니다');
  assert.equal(addWork(createSettle(), -1, TODAY).work.halves, 0);
  assert.equal(addWork(addWork(createSettle(), MAX_HALVES, TODAY), 2, TODAY).work.halves, MAX_HALVES);
  assert.throws(() => setCap(s, 0), RangeError);
  assert.throws(() => setCap(s, 12.5), RangeError);
  assert.throws(() => addWork(s, 0.5, TODAY), RangeError);
  assert.deepEqual(clearWork(s).work, { cap: null, week: null, halves: 0 });
  assert.equal(setCap(s, null).work.cap, null);
});

test('할 일: 넣기, 스무 개 한도, 끝냄, 지우기, 지난 주에 끝낸 일 치우기', () => {
  let r = addTask(createSettle(), { text: ' 외국인등록증 찾기 ', day: '2026-12-01' }, TODAY);
  assert.equal(r.added, true); assert.equal(r.id, 't1');
  r = addTask(r.settle, { text: '보험 확인', day: '' }, TODAY);
  assert.deepEqual(r.settle.tasks.map((t) => [t.id, t.text, t.day]), [['t1', '외국인등록증 찾기', '2026-12-01'], ['t2', '보험 확인', null]]);
  assert.throws(() => addTask(r.settle, { text: '   ' }, TODAY), /text/);
  assert.throws(() => addTask(r.settle, { text: '일', day: '2026-02-30' }, TODAY), /day/);
  let s = toggleTask(r.settle, 't1', TODAY);
  assert.equal(s.tasks[0].done, TODAY);
  assert.equal(toggleTask(s, 't1', TODAY).tasks[0].done, null, '체크는 다시 풀 수 있다');
  s = removeTask(s, 't2');
  assert.deepEqual(s.tasks.map((t) => t.id), ['t1']);
  assert.equal(addTask(s, { text: '다음', day: null }, TODAY).id, 't2');
  let full = createSettle();
  for (let i = 0; i < MAX_TASKS; i++) full = addTask(full, { text: '일 ' + i }, TODAY).settle;
  const over = addTask(full, { text: '하나 더' }, TODAY);
  assert.equal(over.added, false); assert.equal(over.full, true); assert.equal(over.settle.tasks.length, MAX_TASKS);
  const old = { ...createSettle(), tasks: [{ id: 't1', text: '지난 주에 끝냄', day: null, done: '2026-11-29' }, { id: 't2', text: '이번 주에 끝냄', day: null, done: '2026-11-30' }, { id: 't3', text: '안 끝낸 옛 일', day: '2026-11-20', done: null }] };
  assert.deepEqual(tidySettle(old, TODAY).tasks.map((t) => t.id), ['t2', 't3']);
});

test('표시 기준: 지남 · 30일 안 · 그 밖. 「괜찮다」는 뜻의 표시는 없다', () => {
  assert.equal(ddayText(41), 'D-41'); assert.equal(ddayText(0), 'D-DAY'); assert.equal(ddayText(-3), 'D+3');
  assert.deepEqual([-1, 0, 30, 31].map(toneOf), ['past', 'soon', 'soon', 'plain']);
  const rows = settleRows(filled(), TODAY);
  assert.deepEqual(rows.map((r) => [r.key, r.set, r.tone, r.bar]), [['topikEnd', true, 'plain', 324], ['stayEnd', true, 'plain', 153], ['work', true, 'plain', 24]]);
  assert.equal(settleRows({ ...filled(), stayEnd: '2029-01-01' }, TODAY)[1].bar, 0, '1년 넘게 남으면 막대가 비어 있다');
  assert.equal(settleRows({ ...filled(), stayEnd: TODAY }, TODAY)[1].bar, 365, '그 날에 꽉 찬다');
  assert.equal(settleRows({ ...filled(), stayEnd: '2026-11-01' }, TODAY)[1].bar, 365, '지난 날도 꽉 찬 채');
  const over = settleRows({ ...filled(), work: { cap: 10, week: TODAY, halves: 21 } }, TODAY)[2];
  assert.deepEqual([over.over, over.tone, over.bar], [true, 'over', 20]);
  assert.equal(settleRows({ ...filled(), work: { cap: 10, week: TODAY, halves: 20 } }, TODAY)[2].over, false, '딱 맞으면 넘은 것이 아니다');
});

test('큰 숫자의 첫 차례: 지난 날 → 가까운 앞날 → 시간제만 → 없음', () => {
  assert.equal(nearestKey(filled(), TODAY), 'topikEnd');
  assert.equal(nearestKey({ ...filled(), stayEnd: '2026-11-20' }, TODAY), 'stayEnd', '지난 체류일이 먼 TOPIK 날짜에 가리지 않는다');
  assert.equal(nearestKey({ ...createSettle(), work: { cap: 25, week: null, halves: 0 } }, TODAY), 'work');
  assert.equal(nearestKey({ ...createSettle(), work: { cap: null, week: TODAY, halves: 3 } }, TODAY), 'work', '적은 시간만 있어도');
  assert.equal(nearestKey(createSettle(), TODAY), null);
  assert.equal(isEmptySettle({ ...createSettle(), work: { cap: null, week: '2026-11-23', halves: 6 } }, TODAY), true, '지난 주에 적은 시간만 있으면 빈 것');
});

test('할 일 순서: 지났는데 안 끝낸 일 → 날짜 있는 일(가까운 순) → 날짜 없는 일', () => {
  const s = { ...createSettle(), tasks: [
    { id: 't1', text: '날짜 없음', day: null, done: null }, { id: 't2', text: '목요일', day: '2026-12-03', done: null },
    { id: 't3', text: '지난 일', day: '2026-11-27', done: null }, { id: 't4', text: '오늘', day: TODAY, done: null },
    { id: 't5', text: '지났지만 끝냄', day: '2026-11-28', done: TODAY }] };
  const list = taskList(s, TODAY);
  assert.deepEqual(list.map((t) => t.id), ['t3', 't5', 't4', 't2', 't1']);
  assert.deepEqual(list.map((t) => t.overdue), [true, false, false, false, false]);
  assert.equal(list[2].isToday, true);
  assert.equal(list[3].thisWeek, true);
});

test('.ics: 그 날과 30일 전 날에 종일 일정을 두고, 알림에 기대지 않는다', () => {
  const ics = settleIcs('stayEnd', '2027-06-30', 'ko', new Date('2026-11-30T03:00:00Z'), HIKOREA[0].url);
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n') && ics.endsWith('END:VCALENDAR\r\n'));
  assert.ok(!/[^\r]\n/.test(ics), '줄 끝은 모두 CRLF');
  assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 2);
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20270630\r\nDTEND;VALUE=DATE:20270701\r\n'));
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20270531\r\nDTEND;VALUE=DATE:20270601\r\n'), '30일 전 날의 일정');
  assert.ok(ics.includes('UID:settle-stayEnd-20270630@path.synk.im') && ics.includes('UID:settle-stayEnd-20270630-ahead@path.synk.im'), 'UID에 날짜가 들어가 고친 날은 새 일정이 된다');
  assert.ok(ics.includes('DTSTAMP:20261130T030000Z'));
  assert.ok(ics.includes('SUMMARY:체류 기간 만료일(내가 넣은 날)') && ics.includes('SUMMARY:30일 전: 체류 기간 만료일(내가 넣은 날)'));
  assert.ok(ics.replace(/\r\n /g, '').includes('https://www.hikorea.go.kr/'));
  assert.ok(ics.includes('BEGIN:VALARM\r\nACTION:DISPLAY\r\n') && ics.includes('TRIGGER:-PT15H\r\nEND:VALARM'));
  for (const line of ics.split('\r\n')) assert.ok(new TextEncoder().encode(line).length <= 75, '한 줄 75바이트 안: ' + line);
  const soon = settleIcs('topikEnd', '2026-12-20', 'en', new Date('2026-11-30T03:00:00Z'));
  assert.equal((soon.match(/BEGIN:VEVENT/g) || []).length, 1, '30일 전 날이 이미 지났으면 그 일정은 뺀다');
  assert.ok(soon.includes('SUMMARY:TOPIK score validity: last day (date I entered)') && !/https?:/.test(soon.replace(/\r\n /g, '')), 'TOPIK에는 주소를 싣지 않는다');
  assert.equal((settleIcs('topikEnd', '2026-12-30', 'ko', new Date('2026-11-30T03:00:00Z')).match(/BEGIN:VEVENT/g) || []).length, 1, '30일 전 날이 오늘이면 뺀다');
  assert.equal((settleIcs('topikEnd', '2026-12-31', 'ko', new Date('2026-11-30T03:00:00Z')).match(/BEGIN:VEVENT/g) || []).length, 2);
  assert.throws(() => settleIcs('work', '2027-01-10', 'ko'), RangeError);
  assert.throws(() => settleIcs('stayEnd', '2027-02-30', 'ko'), RangeError);
});

test('탭 저장: 주인을 함께 적고, 주인 표시가 깨졌으면 버리고, 막힌 저장소에서도 메모리로 돈다', () => {
  const st = memory(), store = createSettleStore(st);
  assert.equal(store.owner(), GUEST_OWNER); assert.equal(store.hasData(), false);
  store.setOwner('acct-1');
  assert.equal(st.getItem(SETTLE_KEY), null, '넣은 것이 없으면 저장소를 건드리지 않는다');
  store.set(setDate(createSettle(), 'stayEnd', '2027-06-30', TODAY));
  assert.equal(JSON.parse(st.getItem(SETTLE_KEY)).owner, 'acct-1');
  const again = createSettleStore(st);
  assert.equal(again.owner(), 'acct-1'); assert.equal(again.get().stayEnd, '2027-06-30');
  st.setItem(SETTLE_KEY, JSON.stringify({ ...again.get(), owner: '<bad owner>' }));
  assert.deepEqual(createSettleStore(st).get(), createSettle(), '주인을 알 수 없는 값은 버린다');
  st.setItem(SETTLE_KEY, '{깨진 글');
  const broken = createSettleStore(st);
  assert.equal(broken.persisted(), false); assert.deepEqual(broken.get(), createSettle());
  assert.equal(again.clear(), true); assert.equal(st.getItem(SETTLE_KEY), null); assert.equal(again.owner(), GUEST_OWNER);
  const blocked = createSettleStore({ getItem() { return null; }, setItem() { throw new Error('quota'); }, removeItem() {} });
  blocked.set(setDate(createSettle(), 'stayEnd', '2027-06-30', TODAY));
  assert.equal(blocked.persisted(), false); assert.equal(blocked.get().stayEnd, '2027-06-30', '화면은 메모리로 돈다');
  const none = createSettleStore(null);
  assert.equal(none.persisted(), false); none.set(filled()); assert.equal(none.get().topikEnd, '2027-01-10');
});

test('쪽: 빈 상태는 넣으라는 안내와 「날짜 넣기」, 예시 숫자와 기능 없는 단추가 없다', () => {
  const html = renderSettle(view(createSettle())), text = textOf(html);
  assert.ok(text.includes('아직 넣은 날짜가 없어요') && text.includes('날짜 넣기'));
  assert.equal((html.match(/아직 안 넣었어요/g) || []).length, 3);
  assert.ok(!/D-\d|D\+\d|D-DAY/.test(text), '값이 없으면 남은 날을 지어내지 않는다');
  assert.ok(!html.includes('data-action="settleIcs"') && !html.includes('data-action="settleClear"'));
  assert.ok(text.includes('이 탭에만 있어요') && text.includes('판정하지 않아요') && text.includes('규칙이 아니에요'));
  assert.ok(!/간바타르|멘토|모임|선배/.test(text), '시안의 예시와 아직 없는 기능은 싣지 않는다');
  assert.ok(html.includes('<h1 class="sd-title page-title" id="sd-title" tabindex="-1">내 날짜</h1>'), '쪽 제목은 숫자가 아니다');
});

test('쪽: 값이 있으면 가장 가까운 날이 큰 숫자, 줄을 고르면 그 줄, 막대는 progress', () => {
  const html = renderSettle(view(filled())), text = textOf(html);
  assert.equal(heroKey(view(filled())), 'topikEnd');
  assert.ok(html.includes('<p class="sd-hero-n"><span aria-hidden="true">D-41</span><span class="sr-only">41일 남음</span></p>'));
  assert.ok(text.includes('2027년 1월 10일까지 41일 남았어요.'));
  assert.ok(html.includes('id="sd-pick-topikEnd" data-action="settlePick" data-id="topikEnd" aria-pressed="true"'));
  assert.ok(html.includes('id="sd-pick-stayEnd" data-action="settlePick" data-id="stayEnd" aria-pressed="false"'));
  assert.ok(html.includes('<progress class="sd-bar" max="365" value="324" aria-hidden="true">') && html.includes('<progress class="sd-bar" max="50" value="24" aria-hidden="true">'));
  assert.ok(text.includes('12 / 25시간') && text.includes('D-212') && text.includes('2027.06.30'));
  assert.ok(html.includes('data-action="settleIcs" data-id="topikEnd"'));
  assert.ok(!html.includes('data-pop'));
  const picked = renderSettle(view(filled(), { ui: { hero: 'work', pop: true } }));
  assert.match(picked, /<p class="sd-hero-n">12<small> \/ 25시간<\/small><\/p>/);
  assert.ok(picked.includes('id="sd-hero-go" data-action="settleWork" data-value="2"') && picked.includes('data-tone="plain" data-pop'));
  assert.equal(heroKey(view({ ...filled(), topikEnd: null }, { ui: { hero: 'topikEnd' } })), 'stayEnd', '고른 줄의 값이 지워졌으면 가장 가까운 날로');
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length, 'id가 겹치지 않는다');
  assert.ok(!/<button[^>]*>(?:(?!<\/button>)[\s\S])*<button/.test(html), '단추 안에 단추가 없다');
});

test('쪽: 사실만 말한다 — 초록 · 「여유」 · 판정하는 말이 없고, 지난 날은 달력에 넣지 않는다', () => {
  const calm = renderSettle(view(filled()));
  assert.ok(!/data-tone="calm"|여유|넉넉|괜찮/.test(calm), '먼 날을 「괜찮다」로 보이지 않는다');
  assert.ok(textOf(calm).includes('색이 그대로라고 미뤄도 된다는 뜻이 아니에요'));
  const soon = renderSettle(view({ ...filled(), topikEnd: '2026-12-30' }));
  assert.ok(soon.includes('<div class="sd-hero" data-tone="soon">') && soon.includes('<li class="sd-row" data-tone="soon">'));
  const pastHtml = renderSettle(view({ ...filled(), stayEnd: '2026-11-20' })), past = textOf(pastHtml);
  assert.ok(past.includes('D+10') && past.includes('넣은 날짜가 10일 지났어요(2026년 11월 20일). 공식 안내를 확인하세요.'));
  assert.ok(pastHtml.includes('<span class="sr-only">10일 지남</span>') && pastHtml.includes('<div class="sd-hero" data-tone="past">'));
  assert.ok(!pastHtml.includes('data-action="settleIcs"') && pastHtml.includes('id="sd-hero-go" data-action="settleEdit" data-id="stayEnd"'), '지난 날에는 「날짜 고치기」');
  const last = textOf(renderSettle(view({ ...filled(), topikEnd: TODAY })));
  assert.ok(last.includes('D-DAY') && last.includes('오늘이 마지막 날이에요'));
  const overHtml = renderSettle(view({ ...filled(), work: { cap: 10, week: TODAY, halves: 21 } }, { ui: { hero: 'work' } })), over = textOf(overHtml);
  assert.ok(over.includes('내가 넣은 10시간보다 많아요.') && over.includes('주말 · 방학 · 일하는 곳의 조건은 허가서와 하이코리아에서 확인하세요.'));
  assert.ok(overHtml.includes('<div class="sd-hero" data-tone="over">'));
  assert.ok(!/불법|위반|안 돼요|할 수 없어요|가능해요|넘었어요/.test(over + past), '판정하는 말이 없다');
});

test('쪽: 고치기 칸은 연 줄에만, 오류는 칸에 이어지고, 치던 값이 다시 그려도 남는다', () => {
  const html = renderSettle(view(filled(), { ui: { edit: 'stayEnd', errors: { stayEnd: 'badDay' }, draft: { stayEnd: '2099-01-01' } } }));
  assert.ok(html.includes('id="sd-edit-stayEnd" data-action="settleEdit" data-id="stayEnd" aria-expanded="true" aria-controls="sd-ed-stayEnd"'));
  assert.ok(html.includes('id="sd-edit-topikEnd" data-action="settleEdit" data-id="topikEnd" aria-expanded="false"'));
  assert.ok(html.includes(`value="2099-01-01" min="${addDays(TODAY, -PAST_DAYS)}" max="${addDays(TODAY, FUTURE_DAYS)}" aria-invalid="true" aria-describedby="sd-err-stayEnd"`));
  assert.ok(textOf(html).includes(SETTLE_ERRORS.badDay.ko) && textOf(html).includes('이 탭에만 있어요. 저장한 뒤 「달력에 넣기」'));
  assert.equal((html.match(/class="sd-ed"/g) || []).length, 1);
  const work = renderSettle(view(createSettle(), { ui: { edit: 'work', draft: { work: '2' } } }));
  assert.ok(work.includes('id="sd-work-m1" data-action="settleWork" data-value="-1" disabled'), '0시간에서는 빼기를 못 누른다');
  assert.ok(work.includes('id="sd-in-work" data-action="settleDraft" data-id="work" value="2"'));
  assert.ok(!work.includes('id="sd-unset-work"'), '넣은 값이 없으면 지우기가 없다');
  assert.ok(textOf(work).includes('이 칸은 내가 적는 메모이고 이 탭에만 있어요.'));
  const typing = renderSettle(view(filled(), { ui: { taskText: '통장 <만들기>', taskDay: '2026-12-03' } }));
  assert.ok(typing.includes('value="통장 &lt;만들기&gt;"') && typing.includes('id="sd-task-day" data-action="settleTaskDay" value="2026-12-03"'));
});

test('쪽: 할 일의 글은 바꿔 쓰고, 지남 · 오늘 · 끝냄이 보이고, 넣은 빠른 일은 다시 권하지 않는다', () => {
  const s = { ...createSettle(), tasks: [
    { id: 't1', text: '<script>alert(1)</script>', day: '2026-11-27', done: null },
    { id: 't2', text: QUICK_TASKS[0].ko, day: TODAY, done: TODAY }, { id: 't3', text: '"따옴표"', day: '2027-01-04', done: null }] };
  const html = renderSettle(view(s)), text = textOf(html);
  assert.ok(!html.includes('<script>alert') && html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(html.includes('aria-label="「&quot;따옴표&quot;」 지우기"'));
  assert.ok(text.includes('지남 · 금 11.27') && text.includes('오늘') && text.includes('2027.01.04') && text.includes('3개 가운데 1개 끝냄'));
  assert.ok(html.includes('id="sd-chk-t2" data-action="settleTaskToggle" data-id="t2" checked'));
  assert.ok(!html.includes('id="sd-quick-0"') && html.includes('id="sd-quick-1"'));
  assert.ok(html.includes('data-action="settleClear"'));
  assert.ok(textOf(renderSettle(view(s, { ui: { taskError: 'full' } }))).includes(SETTLE_ERRORS.full.ko));
});

test('쪽: 영어 판, 저장이 막힌 브라우저, 공식 링크, 깨진 글자 없음', () => {
  const enHtml = renderSettle(view(filled(), { lang: 'en' })), en = textOf(enHtml);
  assert.ok(en.includes('My dates') && en.includes('41 days left until Jan 10, 2027.') && en.includes('12 / 25 h') && en.includes('TOPIK validity'));
  assert.ok(enHtml.includes('<p class="sd-hero-n"><span aria-hidden="true">41<small> days left</small></span><span class="sr-only">41 days left</span></p>'), '영어는 D-day 꼴을 쓰지 않는다');
  assert.ok(!/[가-힣]/.test(en) && !/D-\d/.test(en), '영어 판에 한글과 D- 꼴이 남지 않는다');
  assert.ok(textOf(renderSettle(view({ ...filled(), topikEnd: '2026-12-01' }, { lang: 'en' }))).includes('1 day left until Dec 1, 2026.'));
  assert.ok(textOf(renderSettle(view({ ...filled(), topikEnd: '2026-11-29' }, { lang: 'en' }))).includes('1 day past'));
  const blocked = textOf(renderSettle(view(filled(), { persisted: false })));
  assert.ok(blocked.includes('지금 화면에서만 기억해요') && !blocked.includes('넣은 값은 이 탭에만 있어요'));
  assert.ok(enHtml.includes('<a href="https://www.hikorea.go.kr/" target="_blank" rel="noopener noreferrer">HiKorea'));
  assert.ok(!renderSettle(view(filled(), { links: [{ title: { ko: 'x', en: 'x' }, url: 'javascript:alert(1)' }] })).includes('sd-links'), 'https가 아닌 주소는 싣지 않는다');
  const states = [createSettle(), filled(), { ...filled(), stayEnd: '2026-11-20' }, { ...createSettle(), work: { cap: null, week: TODAY, halves: 3 } }];
  for (const lang of ['ko', 'en']) for (const s of states) for (const ui of [{}, { edit: 'work' }, { edit: 'stayEnd' }, { hero: 'work' }, { inherited: true }]) {
    assert.ok(!BAD.test(renderSettle(view(s, { lang, ui }))), `${lang} ${JSON.stringify(ui)}`);
    assert.ok(!BAD.test(renderSettleEntry(view(s, { lang }))));
  }
});

test('쪽: 계정을 확인하는 동안에는 가리고 칸을 내지 않는다. 이어받은 값은 한 번 알린다', () => {
  const html = renderSettle(view(createSettle(), { waiting: true }));
  assert.ok(textOf(html).includes('계정을 확인하는 중이에요') && !html.includes('data-action="settleEdit"') && !html.includes('sd-task-text'));
  assert.ok(textOf(renderSettleEntry(view(createSettle(), { waiting: true }))).includes('계정을 확인하는 중이에요'));
  const carried = renderSettle(view(filled(), { ui: { inherited: true } }));
  assert.ok(textOf(carried).includes('로그인하기 전에 이 탭에서 넣은 날짜와 할 일을 이어받았어요.') && carried.includes('id="sd-carry-ok"') && carried.includes('id="sd-carry-clear" data-action="settleClear"'));
  assert.ok(!renderSettle(view(createSettle(), { ui: { inherited: true } })).includes('sd-carry'), '이어받은 것이 없으면 알리지 않는다');
});

test('입구 카드: 빈 상태, 가장 가까운 날, 남은 할 일, 내가 넣은 날이라는 표시', () => {
  const empty = renderSettleEntry(view(createSettle()));
  assert.ok(empty.includes('id="sd-entry" data-action="settleOpen"') && textOf(empty).includes('체류 기간과 TOPIK 유효기간을 넣어 보세요') && textOf(empty).includes('넣은 값은 이 탭에만 있어요'));
  const s = { ...filled(), tasks: [{ id: 't1', text: '일', day: null, done: null }, { id: 't2', text: '끝', day: null, done: TODAY }] };
  const text = textOf(renderSettleEntry(view(s)));
  assert.ok(text.includes('내 날짜 · 내가 직접 넣은 날') && text.includes('TOPIK 유효기간 D-41') && text.includes('체류 기간 D-212 · 할 일 1개'));
  assert.ok(renderSettleEntry(view({ ...filled(), topikEnd: '2026-12-05' })).includes('data-tone="soon"'));
  assert.ok(textOf(renderSettleEntry(view({ ...filled(), stayEnd: '2026-11-20' }))).includes('체류 기간 D+10'), '지난 날이 먼저');
  assert.ok(textOf(renderSettleEntry(view({ ...createSettle(), tasks: s.tasks }))).includes('할 일 1개가 남았어요'));
  assert.ok(textOf(renderSettleEntry(view(filled(), { lang: 'en' }))).includes('TOPIK validity: 41 days left'));
});

/* ── 조정자: 가짜 화면으로 동작을 본다 ── */

function harness({ storage = memory(), accountId = null, signedOut = true, confirm = () => true } = {}) {
  const state = { accountId, signedOut, lang: 'ko', page: 'today', now: NOW.getTime(), said: [], renders: 0, downloads: [], els: {}, focused: null, failDownload: false };
  const el = (id, extra = {}) => (state.els[id] = { id, disabled: false, dataset: {}, value: '', focus() { state.focused = id; }, removeAttribute() {}, remove() {}, ...extra });
  const root = { querySelector: (sel) => (sel.startsWith('#') ? state.els[sel.slice(1)] || null : null), querySelectorAll: () => [] };
  const ctl = createSettleController({
    root, storage, session: { status: () => ({ accountId: state.accountId }) },
    render: () => { state.renders++; }, go: (p) => { state.page = p; }, say: (m) => state.said.push(m), lang: () => state.lang,
    confirm, now: () => state.now, signedOut: () => state.signedOut, links: () => HIKOREA,
    download: (text, name, type) => { if (state.failDownload) throw new Error('blocked'); state.downloads.push({ text, name, type }); }
  });
  return { ctl, state, el, storage, saved: () => (storage.getItem(SETTLE_KEY) ? JSON.parse(storage.getItem(SETTLE_KEY)) : null) };
}

test('조정자: 입구 → 날짜 넣기 → 큰 숫자가 그 줄 → 달력 파일 → 지우기', () => {
  const h = harness();
  h.ctl.actions.settleOpen();
  assert.equal(h.state.page, 'settle');
  h.ctl.actions.settleEdit({ dataset: { id: 'stayEnd' } });
  assert.ok(h.ctl.page().includes('id="sd-in-stayEnd"'));
  h.el('sd-in-stayEnd', { value: '' });
  h.ctl.actions.settleSave({ dataset: { id: 'stayEnd' } });
  assert.ok(textOf(h.ctl.page()).includes(SETTLE_ERRORS.needDay.ko), '빈 채 저장은 지우기가 아니라 오류'); assert.equal(h.saved(), null);
  h.state.els['sd-in-stayEnd'].value = '1026-06-30';
  h.ctl.actions.settleSave({ dataset: { id: 'stayEnd' } });
  assert.ok(textOf(h.ctl.page()).includes(SETTLE_ERRORS.badDay.ko)); assert.ok(h.ctl.page().includes('value="1026-06-30"'), '틀린 값이 칸에 남는다');
  h.state.els['sd-in-stayEnd'].value = '2027-06-30';
  h.ctl.actions.settleSave({ dataset: { id: 'stayEnd' } });
  assert.equal(h.saved().stayEnd, '2027-06-30'); assert.equal(h.saved().owner, GUEST_OWNER);
  const first = h.ctl.page();
  assert.ok(first.includes('<span aria-hidden="true">D-212</span>') && first.includes('data-pop'), '저장한 그 한 번만 떠오른다');
  assert.ok(!h.ctl.page().includes('data-pop'), '다른 일로 다시 그릴 때는 떠오르지 않는다');
  assert.ok(!first.includes('class="sd-ed"'), '저장하면 칸이 닫힌다');
  assert.ok(textOf(h.ctl.cardHtml()).includes('체류 기간 D-212'));
  h.ctl.actions.settleIcs({ dataset: { id: 'stayEnd' } });
  assert.equal(h.state.downloads.length, 1);
  assert.equal(h.state.downloads[0].name, 'path-stay-2027-06-30.ics'); assert.ok(h.state.downloads[0].text.includes('DTSTART;VALUE=DATE:20270630'));
  assert.ok(textOf(h.ctl.page()).includes('달력 파일 내려받기를 시작했어요.') && !/알림이 (붙|울)/.test(textOf(h.ctl.page())), '알림을 약속하지 않는다');
  h.state.failDownload = true;
  h.ctl.actions.settleIcs({ dataset: { id: 'stayEnd' } });
  assert.ok(textOf(h.ctl.page()).includes('달력 파일을 내려받지 못했어요. 날짜를 직접 적어 두세요.'));
  h.ctl.actions.settleUnset({ dataset: { id: 'stayEnd' } });
  assert.equal(h.saved().stayEnd, null);
  assert.ok(textOf(h.ctl.page()).includes('아직 넣은 날짜가 없어요'));
});

test('조정자: 지난 날은 달력 파일을 만들지 않는다', () => {
  const h = harness();
  h.el('sd-in-stayEnd', { value: '2026-11-20' });
  h.ctl.actions.settleSave({ dataset: { id: 'stayEnd' } });
  h.ctl.actions.settleIcs({ dataset: { id: 'stayEnd' } });
  assert.equal(h.state.downloads.length, 0);
});

test('조정자: 시간제 — 허가 시간 저장, 더하기 · 빼기, 틀린 숫자, 주가 바뀐 뒤 더하기', () => {
  const h = harness();
  h.ctl.actions.settleEdit({ dataset: { id: 'work' } });
  h.el('sd-in-work', { value: '25.5' });
  h.ctl.actions.settleSave({ dataset: { id: 'work' } });
  assert.ok(textOf(h.ctl.page()).includes('1부터 168까지의 숫자로 넣어 주세요.'));
  h.state.els['sd-in-work'].value = '25';
  h.ctl.actions.settleSave({ dataset: { id: 'work' } });
  assert.equal(h.saved().work.cap, 25);
  h.ctl.actions.settleWork({ id: 'sd-work-p2', dataset: { value: '2' } });
  h.ctl.actions.settleWork({ id: 'sd-work-p1', dataset: { value: '1' } });
  h.ctl.actions.settleWork({ id: 'sd-work-p1', dataset: { value: '7' } });
  assert.deepEqual(h.saved().work, { cap: 25, week: TODAY, halves: 3 }, '정한 걸음 말고는 받지 않는다');
  assert.match(h.ctl.page(), /<p class="sd-hero-n">1\.5<small> \/ 25시간<\/small><\/p>/);
  assert.ok(h.state.said.at(-1).includes('1.5시간'));
  h.state.now = Date.parse('2026-12-07T09:00:00+09:00');
  assert.equal(h.ctl.dayChanged(), true, '탭으로 돌아왔을 때 날이 바뀌었으면 다시 그린다');
  assert.match(h.ctl.page(), /<p class="sd-hero-n">0<small> \/ 25시간<\/small><\/p>/);
  assert.equal(h.ctl.dayChanged(), false);
  h.ctl.actions.settleWork({ id: 'sd-work-p1', dataset: { value: '1' } });
  assert.deepEqual(h.saved().work, { cap: 25, week: '2026-12-07', halves: 1 }, '새 주는 0에서 더한다');
  h.ctl.actions.settleUnset({ dataset: { id: 'work' } });
  assert.deepEqual(h.saved().work, { cap: null, week: null, halves: 0 });
});

test('조정자: 할 일 — 글 넣기, 빠른 넣기, 체크, 지우기, 빈 글과 Enter, 스무 개', () => {
  const h = harness();
  h.el('sd-task-text', { value: '   ' }); h.el('sd-task-day', { value: '' });
  h.ctl.actions.settleTaskAdd();
  assert.ok(textOf(h.ctl.page()).includes(SETTLE_ERRORS.needText.ko)); assert.equal(h.saved(), null);
  h.state.els['sd-task-text'].value = '통장 만들기'; h.state.els['sd-task-day'].value = '2026-12-03';
  assert.equal(h.ctl.input({ dataset: { action: 'settleTaskText' }, value: '통장 만들기', removeAttribute() {} }), true);
  assert.ok(h.ctl.page().includes('value="통장 만들기"'), '치던 글은 다시 그려도 남는다');
  let prevented = false;
  assert.equal(h.ctl.key({ key: 'Enter', isComposing: true, target: { dataset: { action: 'settleTaskText' } }, preventDefault() { prevented = true; } }), false, '한글을 고르는 Enter는 넣지 않는다');
  assert.equal(h.saved(), null);
  assert.equal(h.ctl.key({ key: 'Enter', isComposing: false, target: { dataset: { action: 'settleTaskText' } }, preventDefault() { prevented = true; } }), true);
  assert.equal(prevented, true);
  assert.deepEqual(h.saved().tasks, [{ id: 't1', text: '통장 만들기', day: '2026-12-03', done: null }]);
  assert.ok(h.ctl.page().includes('placeholder="할 일을 적어요" value=""'), '넣은 뒤 칸이 빈다');
  h.ctl.actions.settleQuick({ id: 'sd-quick-1', dataset: { value: '1' } });
  assert.equal(h.saved().tasks[1].text, QUICK_TASKS[1].ko);
  h.el('sd-chk-t1');
  assert.equal(h.ctl.change({ dataset: { action: 'settleTaskToggle', id: 't1' } }), true);
  assert.equal(h.saved().tasks[0].done, TODAY);
  assert.equal(h.state.focused, 'sd-chk-t1');
  h.ctl.actions.settleTaskRemove({ dataset: { id: 't1' } });
  assert.deepEqual(h.saved().tasks.map((t) => t.id), ['t2']);
  assert.equal(h.ctl.change({ dataset: { action: 'other' } }), false);
  assert.equal(h.ctl.input({ dataset: { action: 'body' } }), false);
  for (let i = 0; i < MAX_TASKS; i++) { h.state.els['sd-task-text'].value = '일 ' + i; h.state.els['sd-task-day'].value = ''; h.ctl.actions.settleTaskAdd(); }
  assert.equal(h.saved().tasks.length, MAX_TASKS);
  assert.ok(textOf(h.ctl.page()).includes(SETTLE_ERRORS.full.ko), '스무 개째에는 까닭을 보인다');
});

test('조정자: 주인 — 손님 값은 로그인한 계정이 이어받고 한 번 알린다. 다른 계정이나 확실한 로그아웃이면 지운다', () => {
  const h = harness();
  h.el('sd-in-stayEnd', { value: '2027-06-30' });
  h.ctl.actions.settleSave({ dataset: { id: 'stayEnd' } });
  h.ctl.actions.settleEdit({ dataset: { id: 'stayEnd' } });
  h.state.accountId = 'acct-1';
  assert.equal(h.ctl.sync(), false);
  assert.equal(h.saved().owner, 'acct-1');
  assert.ok(textOf(h.ctl.page()).includes('D-212') && textOf(h.ctl.page()).includes('이어받았어요'), '이어받고 알린다');
  h.ctl.actions.settleCarryOk();
  assert.ok(!h.ctl.page().includes('sd-carry'));
  h.state.accountId = 'acct-2';
  assert.equal(h.ctl.sync(), true);
  assert.equal(h.saved(), null);
  const other = h.ctl.page();
  assert.ok(textOf(other).includes('아직 넣은 날짜가 없어요') && !other.includes('2027-06-30') && !other.includes('class="sd-ed"'), '다른 계정에는 값도, 열어 둔 칸의 값도 안 보인다');
  h.state.els['sd-in-stayEnd'].value = '2028-01-01';
  h.ctl.actions.settleSave({ dataset: { id: 'stayEnd' } });
  assert.equal(h.saved().owner, 'acct-2');
  h.state.accountId = null; h.state.signedOut = true;
  assert.equal(h.ctl.sync(), true, '로그아웃이 확실하면 지운다');
  assert.equal(h.saved(), null);
});

test('조정자: 시작 직후나 계정 확인이 실패한 동안에는 가리기만 하고, 지우지도 덮지도 않는다', () => {
  const storage = memory();
  storage.setItem(SETTLE_KEY, JSON.stringify({ ...filled(), owner: 'acct-1' }));
  const h = harness({ storage, signedOut: false });
  assert.equal(h.ctl.sync(), false);
  assert.ok(textOf(h.ctl.page()).includes('계정을 확인하는 중이에요'), '가린다');
  assert.ok(textOf(h.ctl.cardHtml()).includes('계정을 확인하는 중이에요'));
  h.el('sd-in-stayEnd', { value: '2028-01-01' });
  h.ctl.actions.settleSave({ dataset: { id: 'stayEnd' } });
  h.ctl.actions.settleWork({ id: 'sd-work-p1', dataset: { value: '1' } });
  h.el('sd-task-text', { value: '일' }); h.ctl.actions.settleTaskAdd();
  h.ctl.actions.settleClear();
  assert.deepEqual([h.saved().stayEnd, h.saved().owner, h.saved().work.halves, h.saved().tasks.length], ['2027-06-30', 'acct-1', 24, 0], '덮지 않는다');
  assert.equal(h.ctl.sync(), false, '계정 확인이 실패해 손님으로 보여도 지우지 않는다');
  h.state.accountId = 'acct-1';
  assert.equal(h.ctl.sync(), false);
  assert.ok(textOf(h.ctl.page()).includes('D-41'), '같은 계정으로 정해지면 다시 보인다');
});

test('조정자: 모두 지우기는 확인을 받고, 「이 탭의 PATH 데이터 지우기」도 함께 지운다', () => {
  let ask = 0;
  const h = harness({ confirm: () => { ask++; return ask > 1; } });
  h.el('sd-in-topikEnd', { value: '2027-01-10' });
  h.ctl.actions.settleSave({ dataset: { id: 'topikEnd' } });
  h.ctl.actions.settleClear();
  assert.equal(h.saved().topikEnd, '2027-01-10', '취소하면 그대로');
  h.ctl.actions.settleClear();
  assert.equal(h.saved(), null); assert.equal(ask, 2);
  h.ctl.actions.settleClear();
  assert.equal(ask, 2, '빈 상태에서는 묻지 않는다');
  h.ctl.actions.settleSave({ dataset: { id: 'topikEnd' } });
  h.ctl.clear();
  assert.equal(h.saved(), null);
});

test('조정자: 언어를 바꿔도 열어 둔 칸과 치던 값이 남는다', () => {
  const h = harness();
  h.ctl.actions.settleEdit({ dataset: { id: 'work' } });
  assert.equal(h.ctl.input({ dataset: { action: 'settleDraft', id: 'work' }, value: '20' }), true);
  h.state.lang = 'en';
  const en = h.ctl.page();
  assert.ok(en.includes('id="sd-in-work" data-action="settleDraft" data-id="work" value="20"') && en.includes('Weekly hours on your permit'));
});

/* ── 카본 화면 검수(path-settle-dates-20261130)에서 고친 것 ── */

test('쪽: 할 일 오류는 틀린 칸에만 표시한다 — 빈 글은 글 칸, 날짜는 날짜 칸, 스무 개 한도는 알림 글만', () => {
  const need = renderSettle(view(filled(), { ui: { taskError: 'needText' } }));
  assert.match(need, /id="sd-task-text"[^>]*aria-invalid="true" aria-describedby="sd-task-err"/);
  assert.doesNotMatch(need, /id="sd-task-day"[^>]*aria-invalid/);
  const day = renderSettle(view(filled(), { ui: { taskError: 'badDay', taskDay: '2099-01-01' } }));
  assert.match(day, /id="sd-task-day"[^>]*aria-invalid="true" aria-describedby="sd-task-err"/);
  assert.doesNotMatch(day, /id="sd-task-text"[^>]*aria-invalid/);
  assert.ok(textOf(day).includes(SETTLE_ERRORS.badDay.ko));
  const full = renderSettle(view(filled(), { ui: { taskError: 'full' } }));
  assert.ok(!full.includes('aria-invalid') && full.includes('id="sd-task-err" role="alert"'));
});

test('조정자: 브라우저가 못 읽은 값(빈 글로 오는 틀린 숫자 · 없는 날)은 지우기나 빈칸으로 보지 않는다', () => {
  const h = harness();
  h.el('sd-in-work', { value: '25' });
  h.ctl.actions.settleSave({ dataset: { id: 'work' } });
  h.state.els['sd-in-work'] = { ...h.state.els['sd-in-work'], value: '', validity: { badInput: true } };
  h.ctl.actions.settleSave({ dataset: { id: 'work' } });
  assert.equal(h.saved().work.cap, 25, '「20-」처럼 틀린 값은 허가 시간을 지우지 않는다');
  h.ctl.actions.settleEdit({ dataset: { id: 'work' } });
  h.ctl.actions.settleSave({ dataset: { id: 'work' } });
  assert.ok(textOf(h.ctl.page()).includes(SETTLE_ERRORS.badCap.ko));
  h.el('sd-in-stayEnd', { value: '', validity: { badInput: true } });
  h.ctl.actions.settleEdit({ dataset: { id: 'stayEnd' } });
  h.ctl.actions.settleSave({ dataset: { id: 'stayEnd' } });
  assert.ok(textOf(h.ctl.page()).includes(SETTLE_ERRORS.badDay.ko), '없는 날은 「날짜를 골라 주세요」가 아니라 틀린 날짜');
  h.el('sd-task-text', { value: '통장 만들기' }); h.el('sd-task-day', { value: '', validity: { badInput: true }, removeAttribute() {} });
  h.ctl.actions.settleTaskAdd();
  assert.deepEqual(h.saved().tasks, [], '틀린 날짜를 날짜 없는 일로 넣지 않는다');
  assert.equal(h.state.focused, 'sd-task-day');
  assert.match(h.ctl.page(), /id="sd-task-day"[^>]*aria-invalid="true"/);
  assert.equal(h.ctl.input({ dataset: { action: 'settleTaskDay' }, value: '2026-12-03', removeAttribute() {} }), true);
  assert.doesNotMatch(h.ctl.page(), /id="sd-task-day"[^>]*aria-invalid/, '날짜를 고치면 오류 표시가 걷힌다');
});

test('조정자: 이어받기 알림은 보이는 값이 있을 때만 켜지고, 이어받은 값을 다 지우면 다시 뜨지 않는다', () => {
  // 0으로 되돌린 시간만 남은 손님 탭: 화면은 비어 있다.
  const zero = harness();
  zero.ctl.actions.settleWork({ id: 'sd-work-p1', dataset: { value: '1' } });
  zero.ctl.actions.settleWork({ id: 'sd-work-m1', dataset: { value: '-1' } });
  zero.state.accountId = 'acct-1';
  zero.ctl.sync();
  zero.el('sd-in-stayEnd', { value: '2027-06-30' });
  zero.ctl.actions.settleSave({ dataset: { id: 'stayEnd' } });
  assert.ok(!zero.ctl.page().includes('sd-carry'), '이어받은 것이 없으면 본인이 넣은 값에 알림이 뜨지 않는다');
  // 지난 주 기록만 남은 손님 탭도 같다.
  const storage = memory();
  storage.setItem(SETTLE_KEY, JSON.stringify({ ...createSettle(), work: { cap: null, week: '2026-11-23', halves: 6 }, tasks: [{ id: 't1', text: '지난 주에 끝냄', day: null, done: '2026-11-27' }], owner: GUEST_OWNER }));
  const old = harness({ storage });
  old.state.accountId = 'acct-1';
  old.ctl.sync();
  old.el('sd-task-text', { value: '새 일' }); old.el('sd-task-day', { value: '' });
  old.ctl.actions.settleTaskAdd();
  assert.ok(!old.ctl.page().includes('sd-carry'));
  // 이어받은 값을 줄의 「지우기」로 지운 뒤 본인 값을 넣어도 다시 뜨지 않는다.
  const h = harness();
  h.el('sd-in-stayEnd', { value: '2027-06-30' });
  h.ctl.actions.settleSave({ dataset: { id: 'stayEnd' } });
  h.state.accountId = 'acct-1';
  h.ctl.sync();
  assert.ok(h.ctl.page().includes('sd-carry'));
  h.ctl.actions.settleUnset({ dataset: { id: 'stayEnd' } });
  assert.ok(!h.ctl.page().includes('sd-carry'));
  h.state.els['sd-in-stayEnd'].value = '2028-01-01';
  h.ctl.actions.settleSave({ dataset: { id: 'stayEnd' } });
  assert.ok(!h.ctl.page().includes('sd-carry'), '다 지운 뒤 넣은 본인 값에는 알림이 없다');
});

test('조정자: 보이는 값이 없는 남의 기록은 가리지 않고, 쓰면 지금 사람의 것으로 새로 시작한다', () => {
  const storage = memory();
  storage.setItem(SETTLE_KEY, JSON.stringify({ ...createSettle(), work: { cap: null, week: '2026-11-23', halves: 6 }, owner: 'acct-1' }));
  const h = harness({ storage, signedOut: false });
  assert.ok(!textOf(h.ctl.page()).includes('계정을 확인하는 중이에요'), '보이는 값이 없으면 가릴 것도 없다');
  h.el('sd-in-stayEnd', { value: '2027-06-30' });
  h.ctl.actions.settleSave({ dataset: { id: 'stayEnd' } });
  assert.deepEqual([h.saved().owner, h.saved().stayEnd, h.saved().work.halves], [GUEST_OWNER, '2027-06-30', 0], '앞 사람의 지난 기록은 넘어오지 않는다');
});

test('조정자: 「이 탭의 PATH 데이터 지우기」 뒤에도 다음 그리기에서 주인이 지금 계정으로 맞춰진다', () => {
  const h = harness({ accountId: 'acct-1' });
  h.ctl.sync();
  h.el('sd-in-stayEnd', { value: '2027-06-30' });
  h.ctl.actions.settleSave({ dataset: { id: 'stayEnd' } });
  assert.equal(h.saved().owner, 'acct-1');
  h.ctl.clear();
  h.ctl.sync(); // app.mjs의 render()가 그릴 때마다 부른다
  h.ctl.actions.settleSave({ dataset: { id: 'stayEnd' } });
  assert.equal(h.saved().owner, 'acct-1');
});

/* ── Fable 최종 검수(path-settle-dates-20261130)에서 고친 것 ── */

test('쪽: 넣은 빠른 일은 어느 말로 넣었든 다시 권하지 않고, 영어 줄의 값은 짧게 쓴다', () => {
  const s = { ...filled(), topikEnd: TODAY, tasks: [{ id: 't1', text: QUICK_TASKS[1].ko, day: null, done: null }, { id: 't2', text: QUICK_TASKS[2].en, day: null, done: null }] };
  for (const lang of ['ko', 'en']) {
    const html = renderSettle(view(s, { lang }));
    assert.ok(html.includes('id="sd-quick-0"') && !html.includes('id="sd-quick-1"') && !html.includes('id="sd-quick-2"') && html.includes('id="sd-quick-3"'), lang);
  }
  const en = renderSettle(view(s, { lang: 'en' }));
  assert.ok(en.includes('<b class="sd-row-v"><span aria-hidden="true">Today</span><span class="sr-only">Last day is today</span></b>'), '줄의 값은 「Today」, 화면 읽기에는 풀어 쓴 글');
  assert.ok(en.includes('<span class="sd-row-top"><span class="sd-row-main">'), '이름과 값은 한 묶음이라 좁으면 값이 아래로 내려간다');
  assert.ok(renderSettle(view(s)).includes('<label class="sd-lab sd-add-lab" for="sd-task-day">날짜(안 넣어도 돼요)</label>'), '날짜 칸에 보이는 이름표');
});

test('조정자: 빠른 일을 넣은 뒤 초점은 글 칸이 아니라 남은 빠른 일 단추나 「넣기」에 둔다', () => {
  const h = harness();
  for (const id of ['sd-task-text', 'sd-task-add', 'sd-quick-0', 'sd-quick-2', 'sd-quick-3']) h.el(id);
  h.ctl.actions.settleQuick({ id: 'sd-quick-1', dataset: { value: '1' } });
  assert.equal(h.state.focused, 'sd-quick-2', '다음 빠른 일 단추');
  delete h.state.els['sd-quick-0']; delete h.state.els['sd-quick-2']; delete h.state.els['sd-quick-3'];
  h.ctl.actions.settleQuick({ id: 'sd-quick-3', dataset: { value: '3' } });
  assert.equal(h.state.focused, 'sd-task-add', '남은 단추가 없으면 「넣기」');
});

/* ── styles.css: 다른 덩어리와 합칠 때 중괄호가 겹쳐 「내 날짜」 규칙이 남의 @media 안에 들어간 적이 있다(2026-12-01) ── */

test('styles.css: 중괄호가 맞고, 「내 날짜」 규칙(.sd)은 다른 @media 안에 들어 있지 않다', async () => {
  const { readFile } = await import('node:fs/promises');
  const css = (await readFile(new URL('./styles.css', import.meta.url), 'utf8')).replace(/\/\*[\s\S]*?\*\//g, (c) => ' '.repeat(c.length));
  let depth = 0;
  const at = css.indexOf('.sd,.sd-entry{');
  assert.ok(at > 0, '.sd 뿌리 규칙이 있다');
  for (let i = 0; i < css.length; i++) {
    if (i === at) assert.equal(depth, 0, '.sd 뿌리 규칙은 맨 바깥에 있다');
    if (css[i] === '{') depth++;
    else if (css[i] === '}') { depth--; assert.ok(depth >= 0, '닫는 중괄호가 남는다'); }
  }
  assert.equal(depth, 0, '여닫는 중괄호 수가 같다');
});

/* ── 카본 화면 검수 둘째 사슬(path-settle-dates-20261201)에서 고친 것 ── */

test('입구 카드: 영어의 오늘 글은 이름 뒤에 쌍점으로 잇고, 시간제만 있으면 넣은 주당 시간을 나란히 보인다', () => {
  const en = textOf(renderSettleEntry(view({ ...createSettle(), stayEnd: TODAY }, { lang: 'en' })));
  assert.ok(en.includes('Period of stay: last day is today') && !en.includes('stay Last'), en);
  const ko = textOf(renderSettleEntry(view({ ...createSettle(), work: { cap: 20, week: TODAY, halves: 0 } })));
  assert.ok(ko.includes('이번 주 시간제 0 / 20시간') && !ko.includes('0시간을 적었어요'), ko);
  assert.ok(textOf(renderSettleEntry(view({ ...createSettle(), work: { cap: 20, week: TODAY, halves: 0 } }, { lang: 'en' }))).includes('Part-time this week: 0 / 20 h'));
  assert.ok(textOf(renderSettleEntry(view({ ...createSettle(), work: { cap: null, week: TODAY, halves: 3 } }))).includes('이번 주 1.5시간을 적었어요'), '주당 시간이 없으면 옛 글');
});

test('조정자: 큰 판의 「날짜 넣기」 · 「날짜 고치기」는 열기만 한다 — 이미 열린 칸은 닫지 않고 치던 값을 둔다', () => {
  const h = harness();
  const empty = h.ctl.page();
  assert.ok(empty.includes('id="sd-hero-go" data-action="settleEdit" data-id="stayEnd" data-open="1"'));
  h.ctl.actions.settleEdit({ dataset: { id: 'stayEnd', open: '1' } });
  assert.ok(h.ctl.page().includes('id="sd-in-stayEnd"'));
  h.ctl.input({ dataset: { action: 'settleDraft', id: 'stayEnd' }, value: '2027-06-30' });
  h.el('sd-in-stayEnd', { value: '2027-06-30' });
  h.state.focused = null;
  h.ctl.actions.settleEdit({ dataset: { id: 'stayEnd', open: '1' } });
  const again = h.ctl.page();
  assert.ok(again.includes('id="sd-in-stayEnd"') && again.includes('value="2027-06-30"'), '칸과 치던 값이 남는다');
  assert.equal(h.state.focused, 'sd-in-stayEnd', '초점은 칸으로');
  h.ctl.actions.settleEdit({ dataset: { id: 'stayEnd' } });
  assert.ok(!h.ctl.page().includes('id="sd-in-stayEnd"'), '줄 옆 단추는 여닫는다');
  const pastStore = memory(); pastStore.setItem(SETTLE_KEY, JSON.stringify({ ...createSettle(), owner: GUEST_OWNER, stayEnd: '2026-11-20' }));
  const past = harness({ storage: pastStore });
  assert.ok(textOf(past.ctl.page()).includes('날짜 고치기') && past.ctl.page().includes('id="sd-hero-go" data-action="settleEdit" data-id="stayEnd" data-open="1"'), '지난 날의 「날짜 고치기」도 열기만');
});

/* ── Fable 최종 검수(path-settle-dates-20261201)에서 고친 것 ── */

test('.ics: 주소는 넘겨받은 것만 쓰고, TOPIK에는 주소를 싣지 않는다', () => {
  const topik = settleIcs('topikEnd', '2027-01-10', 'ko', new Date('2026-11-30T03:00:00Z')).replace(/\r\n /g, '');
  assert.ok(!/https?:/.test(topik) && topik.includes('공식 기한과 조건은 공식 안내에서 확인하세요.'), '주소 없이 쓴다');
  assert.ok(!/https?:/.test(settleIcs('stayEnd', '2027-06-30', 'en', new Date('2026-11-30T03:00:00Z'), 'javascript:alert(1)')), 'https가 아닌 주소는 버린다');
  const pre = memory(); pre.setItem(SETTLE_KEY, JSON.stringify({ ...filled(), owner: GUEST_OWNER }));
  const h = harness({ storage: pre });
  h.ctl.actions.settleIcs({ dataset: { id: 'stayEnd' } });
  h.ctl.actions.settleIcs({ dataset: { id: 'topikEnd' } });
  assert.ok(h.state.downloads[0].text.replace(/\r\n /g, '').includes(HIKOREA[0].url), '체류 기간은 넘겨받은 하이코리아 주소');
  assert.ok(!/https?:/.test(h.state.downloads[1].text.replace(/\r\n /g, '')), 'TOPIK은 주소 없음');
});

test('조정자: 넣은 적 없는 허가 시간을 빈칸으로 저장하면 「비웠어요」가 아니라 오류를 보인다', () => {
  const h = harness();
  h.ctl.actions.settleEdit({ dataset: { id: 'work' } });
  h.el('sd-in-work', { value: '' });
  h.ctl.actions.settleSave({ dataset: { id: 'work' } });
  assert.ok(textOf(h.ctl.page()).includes(SETTLE_ERRORS.needCap.ko) && !h.state.said.some((m) => m.includes('비웠어요')));
  assert.equal(h.state.focused, 'sd-in-work');
  h.state.els['sd-in-work'].value = '20';
  h.ctl.actions.settleSave({ dataset: { id: 'work' } });
  assert.equal(h.saved().work.cap, 20);
  h.ctl.actions.settleEdit({ dataset: { id: 'work' } });
  h.el('sd-in-work', { value: '' });
  h.ctl.actions.settleSave({ dataset: { id: 'work' } });
  assert.equal(h.saved().work.cap, null, '있던 값은 빈칸 저장으로 지운다');
  assert.ok(h.state.said.some((m) => m.includes('허가 시간을 비웠어요')));
});
