import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ARRIVAL_KEY, ARRIVAL_CHECKED, FIRST72_IDS, first72Summary, ARRIVAL_GROUPS, addCalendarMonths, subCalendarMonths, ARRIVAL_MILESTONES, createArrivalPlan, createArrivalChecklistStore, setArrivalDate, toggleArrival, normalizeArrival, createArrival, arrivalTaskState } from './settle-90d.mjs';
import { renderArrival, renderArrivalEntry, createArrivalController, ARRIVAL_NOTICE } from './settle-90d-ui.mjs';
import { MAX_TASK_TEXT, MAX_TASKS, SETTLE_KEY, ARRIVAL_ORIGIN, createSettle, addTask, normalizeSettle } from './settle-shape.mjs';
import { createSettleController } from './settle-app.mjs';

const TODAY = '2026-12-04', NOW = new Date('2026-12-04T12:00:00+09:00');
const memory = () => ({ data: {}, getItem(k) { return this.data[k] ?? null; }, setItem(k, v) { this.data[k] = v; }, removeItem(k) { delete this.data[k]; } });
const of = (plan, id) => plan.items.find((i) => i.id === id);
const M = (id) => ARRIVAL_MILESTONES.find((m) => m.id === id);

test('정본 열한 항목: 첫 72시간 넷이 맨 앞이고 기존 일곱은 그대로, 두 말, 공식 주소, 확인일이 있고 제목이 할 일 글자 수 안이다', () => {
  assert.deepEqual(ARRIVAL_MILESTONES.map((m) => m.id), [...FIRST72_IDS, 'sim-bank-prep', 'address-report', 'bank-account', 'arc-apply', 'nhis-check', 'part-time-permit', 'topik-validity']);
  assert.deepEqual(FIRST72_IDS, ['arr-airport-sim', 'arr-emergency-stay', 'arr-school-checkin', 'arr-hikorea-book']);
  assert.equal(ARRIVAL_CHECKED, '2026-12-09');
  for (const m of ARRIVAL_MILESTONES) {
    for (const k of ['title', 'prep', 'note']) assert.ok(m[k].ko && m[k].en);
    assert.match(m.source.url, /^https:\/\//); assert.equal(m.checkedAt, FIRST72_IDS.includes(m.id) ? '2026-12-09' : '2026-12-04');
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
  assert.deepEqual([p.doneCount, p.totalCount, p.nextLegal.id], [1, 11, 'arc-apply']);
  const edge = (d) => of(createArrivalPlan({ arrivalDate: d, today: TODAY }), 'arc-apply').status;
  assert.deepEqual([edge('2026-09-04'), edge('2026-09-05'), edge('2026-09-21')], ['overdue', 'urgent', 'upcoming']);
  assert.equal(of(createArrivalPlan({ arrivalDate: '2027-12-01', today: TODAY }), 'arc-apply').dueDate, '2028-02-29', '윤년');
});
test('달력 달 셈: 말일로 맞추고 해를 넘긴다', () => {
  assert.deepEqual([addCalendarMonths('2026-08-01', 6), addCalendarMonths('2026-08-31', 6), subCalendarMonths('2026-11-30', 1), subCalendarMonths('2026-03-31', 1), subCalendarMonths('2028-03-31', 1), subCalendarMonths('2027-01-15', 1)],
    ['2027-02-01', '2027-02-28', '2026-10-30', '2026-02-28', '2028-02-29', '2026-12-15']);
});
test('묶음 넷은 열한 항목을 한 번씩 담고, 모든 항목이 과거 날짜여도 내 날짜에 들어간다', () => {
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
  const item = M('arc-apply');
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
  const text = M('arc-apply').title.ko, mark = { origin: ARRIVAL_ORIGIN, itemId: 'arc-apply' }, t = (day) => [{ id: 't1', text, day, done: null, ...mark }];
  assert.equal(btn(view([])), '내 날짜 할 일에 넣기'); assert.equal(btn(view([], 'en')), 'Add to My dates tasks');
  assert.equal(btn(view(t('2027-02-28'))), '내 날짜 기한 맞추기'); assert.equal(btn(view(t(null), 'en')), 'Update date in My dates');
  assert.equal(btn(view(t('2027-01-30'))), '내 날짜에 있음');
  assert.equal(btn(view([...t('2027-02-28'), { id: 't2', text, day: '2027-01-30', done: null, ...mark }])), '내 날짜에 있음', '날짜까지 같은 것이 있으면 있음');
  assert.equal(arrivalTaskState({ ...M('topik-validity'), dueDate: null }, [{ text: M('topik-validity').title.ko, day: '2026-12-10' }]).act, 'in', '계산한 날이 없으면 직접 넣은 날짜를 건드리지 않는다');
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
  const m = memory(), settle = createSettleController(deps(m, () => ({ accountId: null }))), item = M('arc-apply'), text = item.title.ko;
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

/* ── 도착 첫 72시간: 네 항목, 묶음, 요약, 한 번에 넣기 ── */
const arrivalSeed = (m, arrivalDate) => { m.data[ARRIVAL_KEY] = JSON.stringify({ v: 1, arrivalDate, done: [], owner: 'guest' }); };
function wired(m, says = []) {
  const settle = createSettleController(deps(m, () => ({ accountId: null })));
  const make = () => createArrivalController({ ...deps(m, () => ({ accountId: null })), say: (x) => says.push(x), tasks: () => settle.tasks(), addTask: (x) => settle.addTask(x), updateTaskDay: (x) => settle.updateTaskDay(x) });
  return { settle, make, says, f72: () => settle.tasks().filter((x) => FIRST72_IDS.includes(x.itemId)).map((x) => [x.itemId, x.day]) };
}
test('첫 72시간 넷: 맨 앞 묶음, 권장 항목, 입국일에서 1일 · 3일 뒤, 긴급번호와 출처', () => {
  assert.deepEqual(ARRIVAL_GROUPS[0], { id: 'first72', ids: [...FIRST72_IDS], ko: '도착 첫 72시간 (1~3일)', en: 'First 72 hours (Days 1 to 3)' });
  assert.deepEqual(FIRST72_IDS.map((id) => [M(id).kind, M(id).offset, M(id).source.url]), [['advice', 1, 'https://www.studyinkorea.go.kr/'], ['advice', 1, 'https://www.hikorea.go.kr/'], ['advice', 3, 'https://www.studyinkorea.go.kr/'], ['advice', 3, 'https://www.hikorea.go.kr/']]);
  assert.equal(M('arr-emergency-stay').title.ko, '숙소 확인서 챙기고 긴급번호(112, 119, 1345) 저장하기');
  assert.equal(M('arr-hikorea-book').title.en, 'Check HiKorea visit reservation slots early');
  const p = createArrivalPlan({ arrivalDate: '2026-12-01', today: TODAY });
  assert.deepEqual(FIRST72_IDS.map((id) => of(p, id).dueDate), ['2026-12-02', '2026-12-02', '2026-12-04', '2026-12-04']);
  assert.equal(p.nextLegal.id, 'arc-apply', '권장 항목은 법정 기한 요약을 가로채지 않는다');
  for (const m of FIRST72_IDS.map(M)) for (const k of ['title', 'prep', 'note']) for (const l of ['ko', 'en']) assert.doesNotMatch(m[k][l], /[·—–]|여권번호|외국인등록번호|passport number/i);
});
test('first72Summary: 입국일이 없으면 동기화로 보지 않고, 있음 · 넣을 것 · 맞출 것을 나눈다', () => {
  const none = first72Summary(createArrivalPlan({ arrivalDate: null, today: TODAY }), []);
  assert.deepEqual(none, { total: 4, inMyDates: 0, pendingIds: [...FIRST72_IDS], updateIds: [], allSynced: false });
  const p = createArrivalPlan({ arrivalDate: '2026-12-01', today: TODAY });
  const mark = (id, day) => ({ id: 't-' + id, text: M(id).title.ko, day, done: null, origin: ARRIVAL_ORIGIN, itemId: id });
  const s = first72Summary(p, [mark('arr-airport-sim', '2026-12-02'), mark('arr-school-checkin', '2026-11-30'), { id: 'u1', text: M('arr-hikorea-book').title.en, day: '2026-12-04' }]);
  assert.deepEqual(s, { total: 4, inMyDates: 2, pendingIds: ['arr-emergency-stay'], updateIds: ['arr-school-checkin'], allSynced: false });
  assert.equal(first72Summary(p, FIRST72_IDS.map((id) => mark(id, of(p, id).dueDate))).allSynced, true);
});
test('한 번에 넣기: 입국일이 없으면 단추를 막고 까닭을 알리며 눌러도 넣지 않는다', () => {
  const m = memory(), w = wired(m), ctl = w.make();
  for (const lang of ['ko', 'en']) {
    const html = renderArrival({ lang, now: NOW, arrival: { v: 1, arrivalDate: null, done: [] }, tasks: [], persisted: true, ui: {} });
    assert.match(html, /<button type="button" class="sd-btn" id="sd-arr-add72" data-action="arrivalAdd72" disabled aria-describedby="sd-arr-add72-hint">/);
    assert.match(html, lang === 'ko' ? /위에서 입국일\(또는 오늘 입국\)을 고르면 첫 72시간 4가지를 날짜와 함께 한 번에 넣을 수 있어요\./ : /Pick your arrival date \(or Today\) above to add all 4 first-72h steps with dates at once\./);
    assert.ok(html.indexOf('id="sd-arr-g-first72"') < html.indexOf('sd-arr-batch') && html.indexOf('sd-arr-batch') < html.indexOf('id="sd-arr-add-arr-airport-sim"'), '묶음 머리글 바로 아래');
  }
  ctl.actions.arrivalAdd72();
  assert.deepEqual(w.settle.tasks(), []); assert.equal(m.data[ARRIVAL_KEY], undefined, '입국일을 채우지 않는다');
});
test('한 번에 넣기: 네 가지를 날짜와 함께 넣고, 다시 눌러도 두 번 넣지 않고, 입국일을 바꾸면 기한을 함께 맞춘다', () => {
  const m = memory(); arrivalSeed(m, '2026-12-01');
  const w = wired(m), ctl = w.make();
  assert.match(ctl.page(), /id="sd-arr-add72" data-action="arrivalAdd72">첫 72시간 4가지 한 번에 내 날짜에 넣기</);
  ctl.actions.arrivalAdd72();
  assert.deepEqual(w.f72(), [['arr-airport-sim', '2026-12-02'], ['arr-emergency-stay', '2026-12-02'], ['arr-school-checkin', '2026-12-04'], ['arr-hikorea-book', '2026-12-04']]);
  assert.deepEqual(w.settle.tasks().map((x) => x.text), FIRST72_IDS.map((id) => M(id).title.ko));
  assert.match(ctl.page(), /첫 72시간 4가지를 내 날짜 할 일에 넣었어요\./);
  assert.match(ctl.page(), /id="sd-arr-add72" data-action="arrivalAdd72" aria-disabled="true">첫 72시간 4가지 모두 내 날짜에 있음</);
  assert.equal(w.says.at(-1), '첫 72시간 4가지를 내 날짜 할 일에 넣었어요.');
  ctl.actions.arrivalAdd72();
  assert.equal(w.settle.tasks().length, 4, '멱등'); assert.equal(w.says.at(-1), '이미 내 날짜 할 일에 있어요.');
  // 개별 단추로 이미 넣은 것과 섞여도 빠진 것만 넣는다.
  arrivalSeed(m, '2026-11-30');
  const again = w.make();
  assert.match(again.page(), /첫 72시간 4가지 한 번에 내 날짜에 넣기/);
  again.actions.arrivalAdd72();
  assert.deepEqual(w.f72(), [['arr-airport-sim', '2026-12-01'], ['arr-emergency-stay', '2026-12-01'], ['arr-school-checkin', '2026-12-03'], ['arr-hikorea-book', '2026-12-03']]);
  assert.equal(w.settle.tasks().length, 4, '날짜만 맞추고 새로 넣지 않는다');
  assert.equal(w.says.at(-1), '첫 72시간 할 일을 내 날짜에 맞췄어요. 새로 넣은 것 0가지, 날짜를 맞춘 것 4가지예요.');
});
test('한 번에 넣기: 할 일이 가득 차면 거기서 멈추고 넣은 수를 정직하게 알린다', () => {
  const m = memory(); arrivalSeed(m, '2026-12-01');
  const w = wired(m);
  for (let i = 0; i < MAX_TASKS - 2; i++) w.settle.addTask({ text: '할 일 ' + i });
  w.make().actions.arrivalAdd72();
  assert.equal(w.settle.tasks().length, MAX_TASKS);
  assert.deepEqual(w.f72().map((x) => x[0]), ['arr-airport-sim', 'arr-emergency-stay']);
  assert.equal(w.says.at(-1), '할 일이 가득 차서 2가지만 넣었어요. 내 날짜에서 끝낸 일을 지운 뒤 다시 눌러 주세요.');
  const ctl = w.make();
  assert.match(ctl.page(), /첫 72시간 4가지 한 번에 내 날짜에 넣기/, '남은 둘이 있어 단추가 살아 있다');
  ctl.actions.arrivalAdd72();
  assert.equal(w.says.at(-1), '할 일이 가득 찼어요. 내 날짜에서 끝낸 일을 지워 주세요.');
  const en = createArrivalController({ ...deps(m, () => ({ accountId: null })), lang: () => 'en', say: (x) => w.says.push(x), tasks: () => [], addTask: () => 'full', updateTaskDay: () => 'fail' });
  en.actions.arrivalAdd72(); assert.equal(w.says.at(-1), 'Your list is full. Remove finished tasks in My dates.');
});
