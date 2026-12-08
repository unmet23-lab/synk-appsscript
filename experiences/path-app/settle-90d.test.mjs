import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ARRIVAL_KEY, ARRIVAL_GROUPS, addCalendarMonths, subCalendarMonths, ARRIVAL_MILESTONES, createArrivalPlan, createArrivalChecklistStore, setArrivalDate, toggleArrival, normalizeArrival, createArrival, arrivalTaskState } from './settle-90d.mjs';
import { renderArrival, renderArrivalEntry, createArrivalController, ARRIVAL_NOTICE } from './settle-90d-ui.mjs';
import { MAX_TASK_TEXT, SETTLE_KEY, ARRIVAL_ORIGIN, createSettle, addTask, normalizeSettle } from './settle-shape.mjs';
import { createSettleController } from './settle-app.mjs';

const TODAY = '2026-12-04', NOW = new Date('2026-12-04T12:00:00+09:00');
const memory = () => ({ data: {}, getItem(k) { return this.data[k] ?? null; }, setItem(k, v) { this.data[k] = v; }, removeItem(k) { delete this.data[k]; } });
const of = (plan, id) => plan.items.find((i) => i.id === id);

test('정본 일곱 항목: 두 말, 공식 주소, 확인일이 있고 제목이 할 일 글자 수 안이다', () => {
  assert.deepEqual(ARRIVAL_MILESTONES.map((m) => m.id), ['sim-bank-prep', 'address-report', 'bank-account', 'arc-apply', 'nhis-check', 'part-time-permit', 'topik-validity']);
  for (const m of ARRIVAL_MILESTONES) {
    for (const k of ['title', 'prep', 'note']) assert.ok(m[k].ko && m[k].en);
    assert.match(m.source.url, /^https:\/\//); assert.equal(m.checkedAt, '2026-12-04');
    assert.ok(m.title.ko.length <= MAX_TASK_TEXT && m.title.en.length <= MAX_TASK_TEXT);
  }
});
test('입국일에서 목표일 · 남은 날 · 상태 · 완료 수를 센다', () => {
  const p = createArrivalPlan({ arrivalDate: '2026-11-20', completedIds: ['sim-bank-prep', 'nope'], today: TODAY });
  assert.deepEqual([of(p, 'address-report').kind, of(p, 'address-report').dueDate, of(p, 'address-report').status], ['event', null, 'unscheduled']);
  assert.equal(of(p, 'sim-bank-prep').status, 'done');
  assert.deepEqual([of(p, 'arc-apply').dueDate, of(p, 'arc-apply').status], ['2027-02-18', 'upcoming']);
  assert.deepEqual([of(p, 'nhis-check').refDate, of(p, 'nhis-check').dueDate, of(p, 'nhis-check').status], ['2027-05-20', null, 'unscheduled']);
  assert.equal(of(p, 'part-time-permit').status, 'unscheduled');
  assert.deepEqual([p.doneCount, p.totalCount, p.nextLegal.id], [1, 7, 'arc-apply']);
  const edge = (d) => of(createArrivalPlan({ arrivalDate: d, today: TODAY }), 'arc-apply').status;
  assert.deepEqual([edge('2026-09-04'), edge('2026-09-05'), edge('2026-09-21')], ['overdue', 'urgent', 'upcoming']);
  assert.equal(of(createArrivalPlan({ arrivalDate: '2027-12-01', today: TODAY }), 'arc-apply').dueDate, '2028-02-29', '윤년');
});
test('달력 달 셈: 말일로 맞추고 해를 넘긴다', () => {
  assert.deepEqual([addCalendarMonths('2026-08-01', 6), addCalendarMonths('2026-08-31', 6), subCalendarMonths('2026-11-30', 1), subCalendarMonths('2026-03-31', 1), subCalendarMonths('2028-03-31', 1), subCalendarMonths('2027-01-15', 1)],
    ['2027-02-01', '2027-02-28', '2026-10-30', '2026-02-28', '2028-02-29', '2026-12-15']);
});
test('묶음 셋은 일곱 항목을 한 번씩 담고, 모든 항목이 과거 날짜여도 내 날짜에 들어간다', () => {
  assert.deepEqual(ARRIVAL_GROUPS.flatMap((g) => g.ids).sort(), ARRIVAL_MILESTONES.map((m) => m.id).sort());
  const p = createArrivalPlan({ arrivalDate: '2024-12-05', today: TODAY });
  for (const m of p.items) {
    const r = addTask(createSettle(), { text: m.title.ko, day: m.dueDate }, TODAY);
    assert.equal(r.added, true); assert.equal(r.settle.tasks[0].day, m.dueDate);
    assert.equal(arrivalTaskState(m, r.settle.tasks).act, 'in');
  }
  assert.equal(of(p, 'arc-apply').status, 'overdue');
});
test('없는 날은 받지 않는다', () => {
  for (const d of ['2026-02-30', 'x', '2026-1-1', 20261201]) {
    const p = createArrivalPlan({ arrivalDate: d, today: TODAY });
    assert.equal(p.valid, false); assert.equal(p.error, 'arrivalDate'); assert.ok(p.items.every((i) => i.status === 'unscheduled'));
  }
  assert.throws(() => createArrivalPlan({ arrivalDate: TODAY, today: 'x' }), RangeError);
  assert.throws(() => setArrivalDate(createArrival(), '2020-01-01', TODAY), RangeError);
  assert.throws(() => toggleArrival(createArrival(), 'nope'), RangeError);
  assert.deepEqual(normalizeArrival({ v: 1, arrivalDate: '2026-02-30', done: ['x', 'arc-apply'] }), { v: 1, arrivalDate: null, done: ['arc-apply'] });
});
test('저장소: 주인을 함께 적고, 주인이 깨지면 버리고, 막힌 저장소에서도 돈다', () => {
  const m = memory(), s = createArrivalChecklistStore(m);
  s.setOwner('acct-1'); s.set(setArrivalDate(s.get(), TODAY, TODAY));
  assert.equal(createArrivalChecklistStore(m).owner(), 'acct-1');
  assert.equal(createArrivalChecklistStore(m).get().arrivalDate, TODAY);
  m.data[ARRIVAL_KEY] = JSON.stringify({ v: 1, arrivalDate: TODAY, done: [], owner: '<x>' });
  assert.equal(createArrivalChecklistStore(m).hasData(), false);
  m.data[ARRIVAL_KEY] = '{'; assert.equal(createArrivalChecklistStore(m).hasData(), false);
  const bad = createArrivalChecklistStore(null); bad.set({ v: 1, arrivalDate: TODAY, done: [] });
  assert.equal(bad.persisted(), false); assert.equal(bad.get().arrivalDate, TODAY);
  s.clear(); assert.equal(m.data[ARRIVAL_KEY], undefined);
});
test('같은 할 일은 어느 말로 넣었든 찾는다', () => {
  const item = ARRIVAL_MILESTONES[3];
  for (const text of [item.title.en, item.title.ko]) assert.equal(arrivalTaskState(item, [{ text }]).act, 'in');
  assert.equal(arrivalTaskState(item, []).act, 'add');
});
const deps = (m, status) => ({ root: { querySelector: () => null, querySelectorAll: () => [] }, session: { status }, storage: m, render() {}, go() {}, say() {}, lang: () => 'ko', confirm: () => true, now: () => NOW, signedOut: () => false, tasks: () => [], addTask: () => 'added', updateTaskDay: () => 'updated' });
test('임시 자료 초기화: 계정 확인 중에도 계정 기록은 남기고 손님 기록만 지운다', () => {
  const key = { [ARRIVAL_KEY]: { v: 1, arrivalDate: '2026-11-01', done: [] }, [SETTLE_KEY]: { ...createSettle(), stayEnd: '2027-03-01' } };
  for (const [k, make] of [[ARRIVAL_KEY, createArrivalController], [SETTLE_KEY, createSettleController]]) for (const [owner, kept] of [['acct-1', true], ['guest', false]]) {
    const m = memory(); m.data[k] = JSON.stringify({ ...key[k], owner });
    make(deps(m, () => ({ accountId: null }))).clearGuest();
    assert.equal(m.data[k] !== undefined, kept, `${k} ${owner}`);
  }
});
test('날짜가 다른 할 일은 「있음」이라 하지 않고 기한을 맞춘다', () => {
  const view = (tasks, lang = 'ko') => renderArrival({ lang, now: NOW, arrival: { v: 1, arrivalDate: '2026-11-01', done: [] }, tasks, persisted: true, ui: {} });
  const btn = (html) => html.match(/id="sd-arr-add-arc-apply"[^>]*>([^<]+)/)[1];
  const text = ARRIVAL_MILESTONES[3].title.ko, mark = { origin: ARRIVAL_ORIGIN, itemId: 'arc-apply' }, t = (day) => [{ id: 't1', text, day, done: null, ...mark }];
  assert.equal(btn(view([])), '내 날짜 할 일에 넣기'); assert.equal(btn(view([], 'en')), 'Add to My dates tasks');
  assert.equal(btn(view(t('2027-02-28'))), '내 날짜 기한 맞추기'); assert.equal(btn(view(t(null), 'en')), 'Update date in My dates');
  assert.equal(btn(view(t('2027-01-30'))), '내 날짜에 있음');
  assert.equal(btn(view([...t('2027-02-28'), { id: 't2', text, day: '2027-01-30', done: null, ...mark }])), '내 날짜에 있음', '날짜까지 같은 것이 있으면 있음');
  assert.equal(arrivalTaskState({ ...ARRIVAL_MILESTONES[6], dueDate: null }, [{ text: ARRIVAL_MILESTONES[6].title.ko, day: '2026-12-10' }]).act, 'in', '계산한 날이 없으면 직접 넣은 날짜를 건드리지 않는다');
  const m = memory(), ctl = createSettleController(deps(m, () => ({ accountId: null })));
  ctl.addTask({ text, day: '2027-02-28', ...mark });
  assert.equal(ctl.updateTaskDay({ id: 't1', day: '2027-01-30' }), 'updated');
  assert.deepEqual(ctl.tasks().map((x) => [x.text, x.day]), [[text, '2027-01-30']]);
  for (const bad of [{ id: 't9', day: '2027-01-30' }, { id: 't1', day: '2027-02-30' }]) assert.equal(ctl.updateTaskDay(bad), 'fail');
});
test('쉬운 말: 남은 날, 마친 일, 법 예외, 자동 가입', () => {
  const view = (arrivalDate, done = [], lang = 'ko') => renderArrival({ lang, now: NOW, arrival: { v: 1, arrivalDate, done }, tasks: [], persisted: true, ui: {} });
  assert.match(view('2026-11-20'), /7일 지남/); assert.match(view('2026-12-04'), /7일 남음/); assert.match(view('2026-11-27'), /<b class="sd-arr-left">오늘<\/b>/); assert.doesNotMatch(view('2026-11-26'), /<b class="sd-arr-left">오늘</);
  assert.match(view('2026-11-20', [], 'en'), /7 days past/); assert.match(view('2026-12-04', [], 'en'), /7 days left/);
  for (const d of ['2026-11-20', '2026-12-04']) assert.doesNotMatch(view(d), />D[+-]\d|D-DAY|체류·만료일/);
  assert.match(view('2026-11-20', ['arc-apply']), /외국인등록 신청을 마쳤어요/); assert.match(view('2026-11-20', ['arc-apply'], 'en'), /Residence card application marked done/);
  assert.match(view(null), /체류자격 변경·부여 허가를 받아/); assert.match(view(null), /따로 신청하지 않아도 자동으로 가입돼요/); assert.match(view(null, [], 'en'), /register when that permission is granted/);
});
test('화면: 두 말, 인라인 스타일 없음, 이스케이프, 가리는 중에는 값을 내지 않는다', () => {
  for (const lang of ['ko', 'en']) for (const arrivalDate of [null, '2026-11-20']) {
    const view = { lang, now: NOW, arrival: { v: 1, arrivalDate, done: ['arc-apply'] }, tasks: [], persisted: true, workPost: 'jobs', ui: { draft: '"><script>', error: true, note: 'added' } };
    const html = renderArrival(view) + renderArrivalEntry(view);
    assert.doesNotMatch(html, /\sstyle=|undefined|NaN|\[object|<script/);
    assert.match(html, /aria-pressed="true"/); assert.match(html, /<progress/); assert.match(html, /rel="noopener noreferrer"/);
    assert.ok(html.includes(ARRIVAL_NOTICE[lang]));
    if (lang === 'en') assert.doesNotMatch(html, /[가-힣]/);
  }
  assert.doesNotMatch(renderArrival({ lang: 'ko', now: NOW, waiting: true, arrival: { v: 1, arrivalDate: TODAY, done: [] }, tasks: [] }), /2026/);
});
test('사용자가 직접 적은 같은 제목의 할 일은 덮어쓰지 않고 새로 넣는다', () => {
  const m = memory(), settle = createSettleController(deps(m, () => ({ accountId: null }))), item = ARRIVAL_MILESTONES[3], text = item.title.ko;
  settle.addTask({ text, day: '2026-12-14' });
  assert.equal(settle.updateTaskDay({ id: 't1', day: '2027-01-30' }), 'fail', '표시 없는 할 일은 고치지 않는다');
  m.data[ARRIVAL_KEY] = JSON.stringify({ v: 1, arrivalDate: '2026-11-01', done: [], owner: 'guest' });
  const make = () => createArrivalController({ ...deps(m, () => ({ accountId: null })), tasks: () => settle.tasks(), addTask: (x) => settle.addTask(x), updateTaskDay: (x) => settle.updateTaskDay(x) });
  const ctl = make(), press = (c) => c.actions.arrivalAdd({ id: 'x', dataset: { id: 'arc-apply' } }), days = () => settle.tasks().map((x) => x.day);
  assert.match(ctl.page(), /내 날짜에 다른 날짜 일정이 있어요/); assert.doesNotMatch(ctl.page(), /내 날짜 기한 맞추기/);
  press(ctl); assert.deepEqual(days(), ['2026-12-14', '2027-01-30']);
  press(ctl); assert.deepEqual(days(), ['2026-12-14', '2027-01-30'], '두 번 넣지 않는다');
  // 입국일을 고치면 이 화면이 넣은 것만 따라온다. 저장했다 다시 읽어도 표시가 남는다.
  m.data[ARRIVAL_KEY] = JSON.stringify({ v: 1, arrivalDate: '2026-11-10', done: [], owner: 'guest' });
  const again = make(); assert.match(again.page(), /내 날짜 기한 맞추기/);
  press(again); assert.deepEqual(days(), ['2026-12-14', '2027-02-08']);
  assert.deepEqual(normalizeSettle(JSON.parse(m.data[SETTLE_KEY])).tasks.map((x) => x.itemId), [undefined, 'arc-apply']);
  assert.equal(normalizeSettle({ ...createSettle(), tasks: [{ id: 't1', text: 'a', origin: ARRIVAL_ORIGIN, itemId: '<x>' }] }).tasks[0].origin, undefined);
});
test('상단 요약은 모든 사람의 기한으로 단정하지 않고, 영어는 residence card로만 쓴다', () => {
  const view = (lang, done = []) => renderArrival({ lang, now: NOW, arrival: { v: 1, arrivalDate: '2026-11-20', done }, tasks: [], persisted: true, ui: {} });
  assert.match(view('ko'), /입국일 기준 90일 기한 \(장기 체류 입국 시\)/); assert.match(view('ko'), /허가로 90일을 넘겨 머문다면 허가를 받는 날 바로 등록해요\./); assert.doesNotMatch(view('ko'), /가장 가까운 법정 기한/);
  assert.match(view('en'), /90-day deadline from arrival \(long-term entry\)/); assert.match(view('en'), /If you change or obtain a long-term status after entry, register when permission is granted\./);
  for (const done of [[], ['arc-apply']]) assert.doesNotMatch(view('en', done), /\bARC\b|[Aa]lien registration/);
  assert.match(view('en'), /residence card registration date/);
});
test('급한 법정 배지는 글자색을 따로 정한다', () => {
  const css = readFileSync(new URL('styles.css', import.meta.url), 'utf8');
  assert.match(css, /\[data-group=legal\] \.sd-arr-item\[data-tone=soon\] \.sd-arr-top>span:first-child\{background:var\(--sd-urgent-ink\);color:#0b0b0b\}/);
});
