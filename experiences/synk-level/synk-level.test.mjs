// node --test experiences/synk-level/synk-level.test.mjs
// 문(성적표, 10분 확인, 시험 계획)의 셈과 이 기기의 기록, 이어 하기 주소, 행동 보내기를 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { readPoint, scoreOf } from './lib/score.mjs';
import { addDays, choicesOf, localDay, planOf, startDay, studyDays, today, weekday } from './lib/plan.mjs';
import { answer, begin, canResume, lineup, loseSound, readSet, where } from './lib/check.mjs';
import { clean, homeOf, KEY, openStore } from './lib/store.mjs';
import { splitAfter } from './lib/text.mjs';
import { ACTIONS, atCheck, linkOf, merge, open, pack, readHash } from './lib/carry.mjs';
import { createReporter, dueOf, PAGE, send, VISIT_ASSET } from './lib/level-action.mjs';
import visit from '../../tools/사이트방문/방문셈.js';
import actions from '../../tools/사이트방문/핵심행동목록.json' with { type: 'json' };
import scope from '../../tools/사이트방문/site-visit-scope.json' with { type: 'json' };

const two = (listening, writing, reading) => scoreOf(2, { listening, writing, reading });
const one = (listening, reading) => scoreOf(1, { listening, reading });

test('토픽 II 합격선은 경계에서 갈린다', () => {
  // 합이 딱 그 점수가 되게 세 칸으로 나눈다
  const at = (n) => { const a = Math.min(100, n), b = Math.min(100, n - a); return two(a, n - a - b, b); };
  for (const [total, level, goto] of [[0, 0, 'check'], [119, 0, 'check'], [120, 3, 'plan'], [149, 3, 'plan'], [150, 4, 'expiry'], [189, 4, 'expiry'], [190, 5, 'expiry'], [229, 5, 'expiry'], [230, 6, 'expiry'], [300, 6, 'expiry']]) {
    const r = at(total);
    assert.deepEqual([r.total, r.level, r.goto, r.left], [total, level, goto, Math.max(0, 150 - total)], `${total}점`);
  }
});

test('토픽 I은 급과 시작할 자리만 낸다', () => {
  for (const [l, r, level, goto, seat] of [[40, 39, 0, 'check', null], [40, 40, 1, 'seat', 2], [70, 69, 1, 'seat', 2], [70, 70, 2, 'seat', 3], [100, 100, 2, 'seat', 3]]) {
    const s = one(l, r);
    assert.deepEqual([s.level, s.goto, s.seat, s.left, s.weakest], [level, goto, seat, null, null], `${l + r}점`);
  }
});

test('가장 모자란 영역은 50점에서 가장 많이 모자란 곳이다', () => {
  const r = two(58, 22, 52);
  assert.deepEqual([r.total, r.level, r.left, r.weakest, r.gap, r.seat], [132, 3, 18, 'writing', 28, 4]);
  assert.equal(two(90, 20, 30).weakest, 'writing', '한 영역이 50점을 넘어도 넘은 곳은 셈에 넣지 않는다');
  assert.equal(two(60, 100, 55).weakest, null, '셋 다 50점 이상이면 짚지 않는다');
  assert.equal(two(50, 50, 50).weakest, null);
  assert.equal(two(49, 50, 50).weakest, 'listening', '1점만 모자라도 짚는다');
  assert.equal(two(40, 40, 40).weakest, 'writing', '똑같이 모자라면 쓰기 먼저');
  assert.equal(two(40, 60, 40).weakest, 'reading', '쓰기가 아니면 읽기 먼저');
});

test('빈 칸과 범위를 벗어난 점수', () => {
  assert.equal(readPoint(''), null);
  assert.equal(readPoint(' 58 '), 58);
  assert.equal(readPoint('0'), 0);
  assert.equal(readPoint('100'), 100);
  for (const bad of ['101', '-1', '58.5', '5e1', '육십', '0x10', '1000']) assert.ok(Number.isNaN(readPoint(bad)), bad);
  const half = two(58, null, 52);
  assert.deepEqual([half.complete, half.total, half.left, half.level, half.weakest, half.goto], [false, 110, 40, null, null, null], '다 채우기 전에는 합과 남은 점수만');
  assert.deepEqual([one(null, null).total, one(null, null).goto], [0, null]);
  assert.throws(() => scoreOf(3, {}), RangeError);
});

test('공부하는 날은 시험 전날까지 일요일을 뺀 날이다', () => {
  assert.equal(studyDays('2027-01-18', '2027-04-11'), 72);
  assert.equal(studyDays('2027-01-18', '2027-05-16'), 102);
  assert.equal(studyDays('2027-01-18', '2027-07-04'), 144);
  assert.equal(studyDays('2027-04-11', '2027-04-11'), 0);
  assert.equal(weekday('2027-04-11'), 0);
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(today(Date.UTC(2026, 11, 22, 15, 0)), '2026-12-23', '한국 날짜는 세계 표준시 15시에 바뀐다');
  assert.equal(startDay('2026-12-22', '2027-01-18'), '2027-01-18');
  assert.equal(startDay('2027-02-01', '2027-01-18'), '2027-02-01');
});

test('시작한 날과 시험이 하루 분량을 정한다', () => {
  const E = { 111: '2027-04-11', 112: '2027-05-16', 113: '2027-07-04' };
  const blocks = (start) => Object.values(E).map((e) => { const p = planOf(start, e); return p.fits ? p.blocks : `권하지 않음 ${p.blocks}`; });
  assert.deepEqual(blocks('2027-01-18'), [4, 3, 2]);
  assert.deepEqual(blocks('2027-02-01'), [5, 4, 3]);
  assert.deepEqual(blocks('2027-02-04'), [6, 4, 3]);
  assert.deepEqual(blocks('2027-02-15'), [6, 4, 3]);
  assert.deepEqual(blocks('2027-02-16'), ['권하지 않음 7', 4, 3]);
  assert.deepEqual(blocks('2027-03-01'), ['권하지 않음 8', 5, 3]);
  assert.equal(planOf('2027-01-18', E[111]).full, '2027-04-10');
  assert.equal(planOf('2027-01-18', E[112]).full, '2027-05-08');
  assert.equal(planOf('2027-01-18', E[113]).full, '2027-07-03');
  assert.equal(planOf('2027-01-18', '2028-04-09').blocks, 2, '아무리 멀어도 하루 두 개부터');
  assert.equal(planOf('2027-04-11', E[111]).fits, false);
  assert.equal(planOf('2027-01-18', E[111], 48).blocks, 2, '남은 것이 적으면 남은 것으로 센다');
});

test('고를 시험 셋과 권하는 시험', () => {
  const rounds = [[110, '2027-01-10'], [111, '2027-04-11'], [112, '2027-05-16'], [113, '2027-07-04'], [114, '2027-10-17']].map(([round, exam]) => ({ round, exam, registerStart: '2027-01-26', registerEnd: '2027-02-01' }));
  const before = choicesOf({ now: '2026-12-22', opens: '2027-01-18', rounds });
  assert.deepEqual([before.start, before.pick, before.list.map((r) => r.round)], ['2027-01-18', 111, [111, 112, 113]], '여는 날보다 앞선 시험은 고르지 않는다');
  const late = choicesOf({ now: '2027-02-16', opens: '2027-01-18', rounds });
  assert.deepEqual([late.pick, late.list[0].fits, late.list[1].blocks], [112, false, 4]);
  assert.deepEqual(choicesOf({ now: '2028-01-01', opens: '2027-01-18', rounds }), { start: '2028-01-01', list: [], pick: null });
});

// 10분 확인: 급마다 듣기 둘(L), 읽기 둘(R), 예비 읽기 둘(S)
const RAW = { rev: 't1', levels: {}, items: [] };
for (const n of [1, 2, 3, 4]) {
  RAW.levels[n] = { main: [`${n}L1`, `${n}R1`, `${n}L2`, `${n}R2`], spare: [`${n}S1`, `${n}S2`] };
  for (const id of [...RAW.levels[n].main, ...RAW.levels[n].spare]) RAW.items.push({ id, choices: ['가', '나', '다', '라'], answer: 1, ...(id[1] === 'L' ? { audio: { file: `${id}.mp3` } } : {}) });
}
const SET = readSet(RAW);
/** 급마다 맞힐지 정해 끝까지 푼다. sound: 'on' 소리 남, 'off' 처음부터 안 들림, 'cut' 듣기를 만날 때마다 파일을 못 받음 */
function run(pass, sound, stops = false) {
  let r = begin(SET, sound !== 'off');
  const seen = [];
  for (let i = 0; i < 40; i += 1) {
    if (stops) r = clean({ check: JSON.parse(JSON.stringify(r)) }).check ?? r; // 문항마다 닫았다 연 것과 같다
    let at = where(SET, r);
    if (at.over) return { ...at, seen, r };
    if (sound === 'cut' && SET.items.get(at.id).audio) { r = loseSound(SET, r); at = where(SET, r); }
    assert.equal(at.step, seen.length + 1, '몇 번째 문항인지 맞다');
    assert.ok(at.of >= at.step && at.of <= 12);
    seen.push(at.id);
    const right = pass[at.level] ? at.index !== 0 : at.index > 1; // 통과는 셋, 막힘은 둘을 맞힌다
    r = answer(SET, r, right ? 1 : at.index % 2 ? null : 0);
  }
  throw new Error('끝나지 않았다');
}
test('10분 확인은 소리가 나든 안 나든 여덟이나 열두 문항에서 자리 하나로 끝난다', () => {
  const cases = [[{ 1: false, 2: false }, 1, 8], [{ 1: true, 2: false }, 2, 8], [{ 2: true, 3: false }, 3, 8], [{ 2: true, 3: true, 4: false }, 4, 12], [{ 2: true, 3: true, 4: true }, 5, 12]];
  for (const [pass, seat, count] of cases) for (const sound of ['on', 'off', 'cut']) for (const stops of [false, true]) {
    const end = run(pass, sound, stops);
    assert.deepEqual([end.seat, end.seen.length], [seat, count], `${JSON.stringify(pass)} ${sound}`);
    assert.equal(new Set(end.seen).size, count, '같은 문항이 두 번 나오지 않는다');
    assert.equal(end.unheard, sound === 'on' ? 0 : count / 2, '못 잰 듣기 수');
    assert.equal(end.seen.filter((id) => id[1] === 'L').length, sound === 'on' ? count / 2 : 0);
  }
});
test('소리를 한 번만 못 받으면 그 문항만 바뀐다', () => {
  let r = loseSound(SET, begin(SET, true));
  assert.deepEqual(lineup(SET, r, 2).map((x) => x.id), ['2S1', '2R1', '2L2', '2R2']);
  r = answer(SET, answer(SET, r, 1), 1);
  assert.equal(where(SET, r).id, '2L2', '다음 듣기는 그대로 듣는다');
  assert.equal(loseSound(SET, answer(SET, r, 1)).lost.length, 1, '읽기 문항에서는 바뀌지 않는다');
});
test('닫았다 열면 그 문항부터 잇고, 문항이 바뀐 판이면 처음부터 한다', () => {
  let r = begin(SET, true);
  assert.equal(canResume(SET, r), false, '한 문항도 안 풀었으면 이을 것이 없다');
  for (let i = 0; i < 5; i += 1) r = answer(SET, r, 1);
  const back = clean(JSON.parse(JSON.stringify({ check: r }))).check;
  assert.deepEqual(where(SET, back), where(SET, r));
  assert.equal(canResume(SET, back), true);
  assert.equal(canResume(SET, { ...back, rev: 't0' }), false);
  assert.equal(canResume(SET, null), false);
  assert.equal(readSet({ ...RAW, levels: { ...RAW.levels, 4: { main: RAW.levels[4].main, spare: ['4S1'] } } }), null, '예비가 모자란 문항표는 쓰지 않는다');
});

// 저장 칸 흉내
const box = (seed = {}, broken = false) => { const m = new Map(Object.entries(seed)); return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem(k, v) { if (broken) throw new Error('막힘'); m.set(k, String(v)); }, removeItem: (k) => m.delete(k) }; };
const T = Date.UTC(2026, 11, 22);

test('이 기기의 기록은 어긋난 칸만 비우고 끝낸 공부는 줄지 않는다', () => {
  const c = clean({ done: ['u13-01', 'u13-25', 'x', 'u13-01', 3], plan: { round: 111, start: '2027-01-18', blocks: 9, at: T }, seat: { at: 4, from: 'score', when: T }, scores: { exam: 2, listening: 58, writing: 101, reading: 52 }, missed: { u13: ['a', 'a'], bad: ['b'] }, sent: ['level_seat'] });
  assert.deepEqual(c, { v: 1, done: ['u13-01'], plan: null, seat: { at: 4, from: 'score', when: T }, scores: { exam: 2, listening: 58, writing: null, reading: 52 }, check: null, missed: { u13: ['a'] }, day: null, now: null, moved: null, going: false, sent: ['level_seat'] });
  for (const junk of [null, 3, 'x', [], undefined]) assert.equal(clean(junk).done.length, 0);
  // 다른 앱에서 정하신 시험 날에 맞춰 골라만 둔 계획은 그렇게 표시해 둔다
  const plan = { round: 111, start: '2027-01-18', blocks: 4, at: T };
  assert.deepEqual([clean({ plan: { ...plan, given: true } }).plan, clean({ plan: { ...plan, given: 'x' } }).plan], [{ ...plan, given: true }, plan]);
  const b = box();
  const a1 = openStore(b), a2 = openStore(b);
  a1.set({ done: ['u13-01'] });
  a2.set({ done: ['u13-02'] });
  assert.deepEqual([...openStore(b).get().done].sort(), ['u13-01', 'u13-02'], '다른 창이 끝낸 공부를 지우지 않는다');
  assert.equal(openStore(box({ [KEY]: '{깨짐' })).get().done.length, 0);
  a1.set({ sent: ['level_first_block'] });
  a1.clear();
  assert.deepEqual(openStore(b).get(), clean({ sent: ['level_first_block'] }), '지워도 이미 보낸 익명 행동의 이름은 남아 다시 세지 않는다');
});
test('창이 둘이어도 나중에 적은 창이 다른 창의 쓰던 글, 틀린 기록, 고른 시험을 옛 값으로 덮지 않는다', () => {
  const b = box(), a1 = openStore(b), a2 = openStore(b), plan = { round: 112, start: '2027-01-18', blocks: 3, at: T };
  a2.set({ plan, missed: { u13: ['u13-w01-1'] }, now: { id: 'u13-04', at: 1, asked: 0, right: 0, words: { w: '쓰던 글' } } });
  a1.set({ seat: { at: 4, from: 'score', when: T } });
  const kept = openStore(b).get();
  assert.deepEqual([kept.plan, kept.missed, kept.now.words.w, kept.seat.at], [plan, { u13: ['u13-w01-1'] }, '쓰던 글', 4]);
  assert.equal(a2.refresh(), true, '다시 읽으면 바뀐 것을 안다');
  assert.equal(a2.get().seat.at, 4);
  assert.equal(a2.refresh(), false);
  const shut = openStore(box({}, true)); shut.set({ done: ['u13-01'] });
  assert.deepEqual([shut.refresh(), shut.get().done], [false, ['u13-01']], '저장이 막혔으면 이 창의 것을 그대로 쓴다');
});
test('다시 왔을 때 공부를 시작한 사람은 하다 만 10분 확인이 있어도 오늘부터 선다', () => {
  const check = { rev: 'r1', sound: true, lost: [], answers: [] }, plan = { round: 111, start: '2027-01-18', blocks: 4, at: T }, seat = (at) => ({ at, from: 'score', when: T }), now = { id: 'u13-01', at: 3, asked: 3, right: 2 };
  const at = (record, opened = true) => homeOf(clean(record), opened);
  assert.deepEqual([at({}), at({ check }), at({ seat: seat(3) }), at({ seat: seat(4) }), at({ seat: seat(4), plan })], ['ask', 'check', 'seat', 'seat', 'plan']);
  for (const record of [{ done: ['u13-01'] }, { now }, { done: ['u13-01'], check, plan, seat: seat(4) }, { now, check }]) assert.equal(at(record), 'today', JSON.stringify(record));
  assert.equal(at({ done: ['u13-01'], plan }, false), 'plan', '열린 단원이 없으면 오늘 화면도 없다');
});
test('하루는 기기의 날짜로 센다', () => {
  assert.deepEqual([localDay(new Date(2026, 11, 24, 0, 0)), localDay(new Date(2026, 11, 24, 23, 59)), localDay(new Date(2027, 0, 3, 12))], ['2026-12-24', '2026-12-24', '2027-01-03']);
});
test('iOS 15의 사파리가 읽지 못하는 뒤돌아보는 정규식을 화면 코드에 쓰지 않는다', () => {
  const at = (rel) => new URL(rel, import.meta.url), files = ['app.mjs', 'study.mjs', 'copy.mjs', 'dom.mjs', ...fs.readdirSync(at('./lib/')).map((name) => `lib/${name}`)];
  for (const name of files) assert.ok(!/\(\?<[=!]/.test(fs.readFileSync(at(`./${name}`), 'utf8')), name);
  assert.deepEqual(splitAfter('하나. 둘? 셋', /([.?!])\s+/g), ['하나.', '둘?', '셋']);
  assert.deepEqual(splitAfter('비율은 4.5%다', /([.?!])\s+/g), ['비율은 4.5%다']);
});
test('저장이 막힌 브라우저에서도 화면은 돈다', () => {
  for (const s of [box({}, true), null]) {
    const st = openStore(s);
    assert.equal(st.kept, false);
    st.set({ done: ['u13-01'] });
    st.set({ done: [...st.get().done, 'u13-02'] });
    assert.deepEqual(st.get().done, ['u13-01', 'u13-02']);
  }
});

test('이어 하기 주소는 넣은 그대로 돌아오고 점수와 답은 싣지 않는다', () => {
  const done = ['u13-01', 'u13-07', 'u13-24', 'u14-12', 'u14-13'];
  const plan = { round: 111, start: '2027-01-18', blocks: 4, at: T }, seat = { at: 4, from: 'score', when: T };
  const data = clean({ done, plan, seat, scores: { exam: 2, listening: 77, writing: 88, reading: 99 }, check: { rev: 'secret', sound: true, lost: [], answers: [] }, missed: { u13: ['wrong-one'] }, sent: [ACTIONS[0], ACTIONS[2]] });
  const back = open(pack(data));
  assert.deepEqual(back, { done, plan, seat: { ...seat, from: 'carry' }, sent: [ACTIONS[0], ACTIONS[2]] });
  const link = linkOf('https://synk.im/level/?lang=mn', data);
  assert.ok(link.startsWith('https://synk.im/level/?lang=mn#c='));
  assert.ok(link.length < 120, `주소가 길다: ${link.length}`);
  assert.ok(!/secret|wrong-one/.test(link));
  assert.deepEqual(readHash(new URL(link).hash), back);
  assert.equal(readHash(''), undefined);
  assert.equal(readHash('#map'), undefined);
  // 10분 확인에 서서 옮기면 그 표가 붙는다. 표는 기록에 섞이지 않고, 잘려도 기록은 읽힌다
  const there = new URL(linkOf('https://synk.im/level/?lang=mn', data, true)).hash;
  assert.deepEqual([there.endsWith('&check'), readHash(there), atCheck(there)], [true, back, true]);
  assert.deepEqual([readHash(there.slice(0, -2)), atCheck(there.slice(0, -2)), atCheck(new URL(link).hash), atCheck('#x&check'), atCheck('')], [back, false, false, false, false]);
  const all = Array.from({ length: 24 }, (_, i) => `u13-${String(i + 1).padStart(2, '0')}`);
  assert.deepEqual(open(pack({ done: all })).done, all);
  assert.deepEqual(open(pack({})), { done: [], plan: null, seat: null, sent: [] });
});
test('깨진 이어 하기 주소는 아무것도 바꾸지 않는다', () => {
  const good = pack({ done: ['u13-01'], plan: { round: 111, start: '2027-01-18', blocks: 4, at: T } });
  for (const bad of ['', '1', good.slice(0, -1), good.slice(1), good.replace('111', '112'), `${good}x`, '2.....0', '<script>']) assert.equal(open(bad), null, bad);
  assert.equal(readHash('#c=망가짐'), null);
});
test('합칠 때 끝낸 공부는 더하기만 하고 계획과 자리는 늦은 쪽이 남는다', () => {
  const mine = clean({ done: ['u13-01', 'u13-02'], plan: { round: 111, start: '2027-01-18', blocks: 4, at: T + 5 }, sent: ['level_seat'] });
  const theirs = open(pack({ done: ['u13-02', 'u13-03'], plan: { round: 112, start: '2027-01-20', blocks: 3, at: T }, seat: { at: 4, from: 'score', when: T }, sent: ['level_first_block'] }));
  const m = merge(mine, theirs);
  assert.equal(m.news, true);
  assert.deepEqual([m.data.done, m.data.plan.round, m.data.seat.at, m.data.sent], [['u13-01', 'u13-02', 'u13-03'], 111, 4, ['level_seat', 'level_first_block']]);
  assert.equal(merge(clean(m.data), theirs).news, false, '이미 다 있는 기록이면 묻지 않는다');
  assert.equal(merge(clean(null), theirs).news, true, '기록이 없는 기기에서도 묻는다');
});
test('골라만 둔 시험은 이어 하기 주소에 싣지 않고, 받은 계획보다 앞서지도 않는다', () => {
  const given = { round: 113, start: '2027-01-25', blocks: 3, at: T + 9, given: true }, set = { round: 111, start: '2027-01-18', blocks: 4, at: T };
  assert.equal(open(pack(clean({ plan: given }))).plan, null);
  assert.equal(open(pack(clean({ plan: given, done: ['u13-01'] }))).plan.round, 113, '공부를 시작하셨으면 정하신 시험이다');
  const came = merge(clean({ plan: given }), open(pack(clean({ plan: set })))), none = merge(clean({ plan: given }), open(pack({})));
  assert.deepEqual([came.data.plan.round, came.news, none.data.plan.round, none.news], [111, true, 113, false]);
});

const VISIT = { FORM: { action: 'https://collect.example/form', record: 'entry.1' }, pageOf: (h) => new URL(h).pathname, counting: () => true };
const wire = (over = {}) => { const sentTo = []; return { sentTo, opts: { load: async () => VISIT, fetch: async (url, init) => { sentTo.push({ url, body: init.body.get('entry.1'), init }); }, win: {}, doc: {}, href: 'https://synk.im/level/?lang=mn#c=1.비밀', ...over } }; };
test('쪽, 행동 이름, 방문을 세는 파일이 사이트 측정 도구와 같다', () => {
  assert.deepEqual(actions[PAGE], [...ACTIONS]);
  assert.equal(visit.대표행동[PAGE], 'level_seat');
  assert.ok(scope.measured.includes(PAGE));
  const read = (rel) => fs.readFileSync(new URL(rel, import.meta.url), 'utf8');
  assert.ok(read('../../tools/사이트방문/행동송신.mjs').includes(`import("${VISIT_ASSET}")`));
  assert.ok(read('./index.html').includes(`<script type="module" src="${VISIT_ASSET}"></script>`));
});
test('행동은 쪽과 이름만 보내고 주소의 # 뒤는 싣지 않는다', async () => {
  const w = wire();
  assert.equal(await send('level_seat', w.opts), 'sent');
  assert.deepEqual(JSON.parse(w.sentTo[0].body), { 판: 'action-v1', 쪽: PAGE, 행동: 'level_seat' });
  assert.ok(!JSON.stringify(w.sentTo[0]).includes('비밀'));
  assert.equal(w.sentTo[0].init.referrerPolicy, 'no-referrer');
  for (const over of [{ href: 'http://127.0.0.1:5500/level/' }, { href: 'https://synk.im/world/' }, { doc: { prerendering: true } }, { load: async () => ({ ...VISIT, counting: () => false }) }]) {
    const x = wire(over);
    assert.equal(await send('level_seat', x.opts), 'skip');
    assert.equal(x.sentTo.length, 0);
  }
  assert.equal(await send('level_other', wire().opts), 'skip');
  assert.equal(await send('level_seat', wire({ load: async () => { throw new Error('끊김'); } }).opts), 'retry');
});
test('행동마다 한 브라우저에서 한 번만 보낸다', async () => {
  const w = wire(), st = openStore(box()), report = createReporter(st, w.opts);
  await report();
  assert.equal(w.sentTo.length, 0, '아직 한 일이 없다');
  st.set({ seat: { at: 4, from: 'score', when: T } });
  await Promise.all([report(), report()]);
  st.set({ done: ['u13-01'] });
  await report(); await report();
  st.set({ done: ['u13-01', 'u14-01'] });
  st.set({ going: true });
  await report(); await report();
  assert.deepEqual(w.sentTo.map((x) => JSON.parse(x.body).행동), ['level_seat', 'level_first_block', 'level_second_unit', 'level_keep_going']);
  assert.deepEqual(st.get().sent, [...ACTIONS]);
  assert.equal(clean({ moved: 'u13' }).moved, 'u13'); assert.equal(clean({ moved: true }).moved, null);
  assert.equal('moved' in open(pack({ ...st.get(), moved: 'u13' })), false, '옮겨 왔다는 표는 이 기기에서만 쓴다');
  // 옮긴 기기에서는 이미 보낸 이름이 함께 와서 다시 보내지 않는다
  const w2 = wire(), st2 = openStore(box());
  st2.set(merge(st2.get(), open(pack(st.get()))).data);
  await createReporter(st2, w2.opts)();
  assert.equal(w2.sentTo.length, 0);
  assert.deepEqual(dueOf(clean({ done: ['u14-01'] })), ['level_first_block', 'level_second_unit']);
});
test('끊겨서 못 보낸 행동은 다음에 열 때 보낸다', async () => {
  assert.deepEqual(dueOf(clean({ going: true })), ['level_keep_going'], '「계속하고 싶어요」를 누른 것도 기록에 남아 다음에 간다');
  const st = openStore(box());
  st.set({ seat: { at: 2, from: 'check', when: T } });
  await createReporter(st, wire({ fetch: async () => { throw new Error('끊김'); } }).opts)();
  assert.deepEqual(st.get().sent, []);
  const w = wire();
  await createReporter(st, w.opts)();
  assert.equal(w.sentTo.length, 1);
});
