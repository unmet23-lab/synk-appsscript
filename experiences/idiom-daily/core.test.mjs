import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  FORMATS, localDateKey, addDays, weekday, dailyIds, emptyState, planToday, ensureToday, answer,
  isDone, nextIndex, score, weekStamps, streak, choices, exampleParts, literalDiffers, makeStore,
} from './core.mjs';

const data = JSON.parse(readFileSync(new URL('./data.json', import.meta.url), 'utf8'));
const items = data.items;
const fake = (n) => Array.from({ length: n }, (_, i) => ({
  id: `q${i}`, idiom: `관용구${i}`, literal: `글자${i}`, answer: `뜻${i}`, wrong: [`아님${i}a`, `아님${i}b`], blankWrong: ['x', 'y'],
}));

function play(state, key, results, list = items) {
  let s = ensureToday(list, state, key);
  results.forEach((ok, i) => { s = answer(s, key, i, ok); });
  return s;
}

test('data.json: 문제마다 화면이 쓰는 칸이 다 있다', () => {
  assert.ok(items.length >= 3);
  const ids = new Set();
  for (const it of items) {
    assert.ok(!ids.has(it.id), `겹친 id ${it.id}`); ids.add(it.id);
    assert.ok(it.idiom && it.literal && it.answer);
    assert.equal(it.wrong.length, 2);
    assert.equal(it.blankWrong.length, 2);
    assert.ok(!it.blankWrong.includes(it.idiom));
    assert.match(it.dict.url, /^https:\/\/stdict\.korean\.go\.kr\//);
    assert.ok(it.dict.sense && !it.dict.sense.includes('≒'));
    assert.match(it.example.ko, /\[[^\]]+\]/);
    assert.ok(it.example.say);
  }
});

test('날짜: 기기의 현지 날짜와 날짜 더하기', () => {
  assert.equal(localDateKey(new Date(2026, 11, 2, 23, 59)), '2026-12-02');
  assert.equal(localDateKey(new Date(2027, 0, 1, 0, 1)), '2027-01-01');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2027-03-01', -1), '2027-02-28');
  assert.equal(weekday('2026-12-02'), 3); // 수요일
});

test('오늘 문제: 날짜만으로 정해져 누구에게나 같고, 서로 다른 셋이다', () => {
  const a = dailyIds(items, '2026-12-02');
  assert.deepEqual(a, dailyIds(items, '2026-12-02'));
  assert.equal(new Set(a).size, 3);
  assert.notDeepEqual(a, dailyIds(items, '2026-12-03'));
  assert.deepEqual(dailyIds(items, '2026-12-01'), items.slice(0, 3).map((x) => x.id));
});

test('순환: 문제를 다 돌면 처음부터 다시 돈다(36개면 12일)', () => {
  const list = fake(36);
  const seen = new Set();
  for (let i = 0; i < 12; i += 1) dailyIds(list, addDays('2026-12-01', i)).forEach((id) => seen.add(id));
  assert.equal(seen.size, 36);
  assert.deepEqual(dailyIds(list, addDays('2026-12-01', 12)), dailyIds(list, '2026-12-01'));
  // 기준일 앞 날짜도 순환 안에 있다
  assert.equal(new Set(dailyIds(list, '2026-11-01')).size, 3);
  // 지금 data.json의 문제 수로도 한 바퀴에 모두 나온다
  const all = new Set();
  for (let i = 0; i < items.length; i += 1) dailyIds(items, addDays('2026-12-01', i)).forEach((id) => all.add(id));
  assert.equal(all.size, items.length);
});

test('세 문제의 꼴은 날마다 서로 다르다', () => {
  const plan = planToday(items, '2026-12-02', emptyState());
  assert.deepEqual(plan.map((q) => q.format), FORMATS);
  assert.ok(plan.every((q) => q.review === null));
});

test('어제 틀린 말이 오늘 첫 문제로, 틀렸던 꼴과 다른 꼴로 다시 나온다', () => {
  const day1 = '2026-12-02', day2 = '2026-12-03';
  let s = play(emptyState(), day1, [true, false, true]);
  const missed = s.days[day1].q[1];
  assert.deepEqual(s.review.map((r) => r.id), [missed.id]);
  s = ensureToday(items, s, day2);
  const first = s.days[day2].q[0];
  assert.equal(first.id, missed.id);
  assert.equal(first.review, 'yesterday');
  assert.notEqual(first.format, missed.format);
  assert.equal(new Set(s.days[day2].q.map((q) => q.format)).size, 3);
  assert.equal(new Set(s.days[day2].q.map((q) => q.id)).size, 3);
  // 원래 오늘의 둘째, 셋째 문제는 그대로 남는다
  const base = dailyIds(items, day2);
  assert.deepEqual(s.days[day2].q.slice(1).map((q) => q.id), base.slice(1));
  // 다시 맞히면 다시 볼 말에서 빠진다
  s = answer(s, day2, 0, true);
  assert.equal(s.review.length, 0);
});

test('헷갈린 말이 오늘 셋 안에 이미 있으면 앞으로 당기기만 한다', () => {
  const day = '2026-12-05';
  const base = dailyIds(items, day);
  const s = { v: 1, days: {}, review: [{ id: base[2], from: '2026-12-04', format: 'meaning' }] };
  const plan = planToday(items, day, s);
  assert.deepEqual(plan.map((q) => q.id), [base[2], base[0], base[1]]);
  assert.equal(plan[0].format, 'blank');
});

test('여러 날 쉬고 와도 헷갈린 말이 나오고, 표시는 「지난번」이다. 다시 틀리면 내일 또 나온다', () => {
  let s = play(emptyState(), '2026-12-02', [false, true, true]);
  const id = s.days['2026-12-02'].q[0].id;
  s = ensureToday(items, s, '2026-12-06');
  assert.equal(s.days['2026-12-06'].q[0].id, id);
  assert.equal(s.days['2026-12-06'].q[0].review, 'earlier');
  s = answer(s, '2026-12-06', 0, false);
  assert.deepEqual(s.review.map((r) => [r.id, r.from]), [[id, '2026-12-06']]);
  s = ensureToday(items, s, '2026-12-07');
  assert.equal(s.days['2026-12-07'].q[0].id, id);
  assert.equal(s.days['2026-12-07'].q[0].review, 'yesterday');
});

test('오늘 틀린 말은 오늘 다시 나오지 않고, 한 날에 하나씩 차례로 나온다', () => {
  let s = play(emptyState(), '2026-12-02', [false, false, true]);
  assert.equal(s.review.length, 2);
  const [first, second] = s.review.map((r) => r.id);
  assert.equal(planToday(items, '2026-12-02', s)[0].review, null);
  s = play(s, '2026-12-03', [true, true, true]);
  assert.equal(s.days['2026-12-03'].q[0].id, first);
  s = ensureToday(items, s, '2026-12-04');
  assert.equal(s.days['2026-12-04'].q[0].id, second);
});

test('한번 정한 오늘 계획은 다시 열어도 바뀌지 않고, 이어서 푼다', () => {
  let s = ensureToday(items, emptyState(), '2026-12-02');
  s = answer(s, '2026-12-02', 0, false);
  const again = ensureToday(items, s, '2026-12-02');
  assert.deepEqual(again.days['2026-12-02'].q, s.days['2026-12-02'].q);
  assert.equal(nextIndex(again.days['2026-12-02']), 1);
  // 같은 문제에 두 번 답할 수 없다
  const twice = answer(again, '2026-12-02', 0, true);
  assert.equal(twice.days['2026-12-02'].a[0], false);
});

test('도장 달력: 세 문제를 끝낸 날은 맞힌 수와 상관없이 도장이 찍힌다', () => {
  let s = play(emptyState(), '2026-12-01', [false, false, false]);
  s = play(s, '2026-12-03', [true, false, true]);
  let today = ensureToday(items, s, '2026-12-04');
  today = answer(today, '2026-12-04', 0, true);
  const week = weekStamps(today, '2026-12-04');
  assert.equal(week.length, 7);
  assert.equal(week[6].date, '2026-12-04');
  assert.ok(week[6].today && !week[6].done);
  assert.deepEqual(week.filter((d) => d.done).map((d) => d.date), ['2026-12-01', '2026-12-03']);
  assert.equal(score(s.days['2026-12-01']), 0);
  assert.ok(isDone(s.days['2026-12-01']));
});

test('연속 도장: 오늘을 아직 안 끝냈으면 어제까지 센다. 빠진 날이 있으면 다시 센다', () => {
  let s = emptyState();
  for (const d of ['2026-12-01', '2026-12-02', '2026-12-04', '2026-12-05']) s = play(s, d, [true, true, false]);
  assert.equal(streak(s, '2026-12-05'), 2);
  assert.equal(streak(s, '2026-12-06'), 2);
  assert.equal(streak(s, '2026-12-07'), 0);
  assert.equal(streak(s, '2026-12-02'), 2);
});

test('보기: 꼴마다 수가 맞고, 정답은 하나, 같은 날 같은 문제면 같은 차례', () => {
  const it = items[0];
  const m = choices(it, 'meaning', '2026-12-02');
  assert.equal(m.length, 3);
  assert.equal(m.filter((c) => c.correct).length, 1);
  assert.equal(m.find((c) => c.correct).text, it.answer);
  assert.deepEqual(m, choices(it, 'meaning', '2026-12-02'));
  const b = choices(it, 'blank', '2026-12-02');
  assert.equal(b.length, 3);
  assert.equal(b.find((c) => c.correct).text, it.idiom);
  const l = choices(it, 'literal', '2026-12-02');
  assert.equal(l.length, 2);
  assert.ok(it.wrong.includes(l.find((c) => !c.correct).text));
  // 여러 날에 걸쳐 정답 자리가 한 곳에 몰리지 않는다
  const where = new Set();
  for (let i = 0; i < 12; i += 1) where.add(choices(it, 'meaning', addDays('2026-12-01', i)).findIndex((c) => c.correct));
  assert.ok(where.size >= 2);
});

test('예문 조각과 글자 그대로 줄', () => {
  assert.deepEqual(exampleParts('체육 시간에 오래 달려서 [파김치가 됐어요].'), [
    { text: '체육 시간에 오래 달려서 ' }, { text: '파김치가 됐어요', key: true }, { text: '.' },
  ]);
  assert.deepEqual(exampleParts('괄호 없음'), [{ text: '괄호 없음' }]);
  assert.equal(literalDiffers({ idiom: '엉덩이가 무겁다', literal: '엉덩이가 무겁다' }), false);
  assert.equal(literalDiffers({ idiom: '바람을 넣다', literal: '바람(공기)을 넣다' }), true);
  assert.equal(literalDiffers({ idiom: '파김치가 되다', literal: '파로 담근 김치가 되다' }), true);
});

test('저장: 기록이 남고, 다시 열면 이어진다', () => {
  const box = new Map();
  const storage = { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, String(v)), removeItem: (k) => box.delete(k) };
  const store = makeStore(() => storage);
  assert.equal(store.ok, true);
  const s = play(store.load(), '2026-12-02', [true, false, true]);
  assert.equal(store.save(s), true);
  const back = makeStore(() => storage).load();
  assert.ok(isDone(back.days['2026-12-02']));
  assert.equal(back.review.length, 1);
});

test('저장 실패: 막힌 브라우저에서도 문제를 풀 수 있고, 기록은 이 화면에만 남는다', () => {
  const blocked = { getItem() { throw new Error('SecurityError'); }, setItem() { throw new Error('QuotaExceededError'); }, removeItem() {} };
  const store = makeStore(() => blocked);
  assert.equal(store.ok, false);
  let s = ensureToday(items, store.load(), '2026-12-02');
  s = answer(s, '2026-12-02', 0, true);
  assert.equal(store.save(s), false);
  assert.equal(store.load().days['2026-12-02'].a[0], true);
  // localStorage를 꺼내는 것조차 던지는 브라우저
  const none = makeStore(() => { throw new Error('denied'); });
  assert.equal(none.ok, false);
  assert.deepEqual(none.load(), emptyState());
  // 처음엔 되다가 저장 중에 꽉 찬 경우
  let full = false;
  const box = new Map();
  const flaky = { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => { if (full) throw new Error('full'); box.set(k, v); }, removeItem: (k) => box.delete(k) };
  const store2 = makeStore(() => flaky);
  full = true;
  assert.equal(store2.save(s), false);
  assert.equal(store2.ok, false);
  assert.equal(store2.load().days['2026-12-02'].a[0], true);
});

test('깨진 기록은 버리고 새로 시작한다', () => {
  const box = new Map([['synk.idiomDaily.v1', '{not json']]);
  const storage = { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, v), removeItem: (k) => box.delete(k) };
  assert.deepEqual(makeStore(() => storage).load(), emptyState());
  box.set('synk.idiomDaily.v1', JSON.stringify({ days: { bad: 1, '2026-12-02': { q: [], a: [] } }, review: [null, { id: 'x', from: '2026-12-01' }] }));
  const s = makeStore(() => storage).load();
  assert.deepEqual(Object.keys(s.days), ['2026-12-02']);
  assert.equal(s.review.length, 1);
});

test('오래된 날은 정리하고, 없는 문제의 헷갈린 말은 건너뛴다', () => {
  let s = play(emptyState(), '2026-09-01', [true, true, true]);
  s.review.push({ id: '없는 문제', from: '2026-09-01', format: 'meaning' });
  s = ensureToday(items, s, '2026-12-02');
  assert.ok(!s.days['2026-09-01']);
  assert.equal(s.days['2026-12-02'].q[0].review, null);
});

test('소리: 문제마다 보통과 천천히 소리 주소가 있고, 소리 칸이 없는 옛 data.json으로도 세 문제가 풀린다', () => {
  for (const it of items) {
    assert.match(it.example.audio.normal, /^assets\/say\/[0-9a-f]{10}\.mp3$/, it.idiom);
    // 천천히는 따로 구운 소리라 이름(굽기 설정의 해시)이 보통과 다르다
    assert.match(it.example.audio.slow, /^assets\/say\/[0-9a-f]{10}-slow\.mp3$/, it.idiom);
    assert.notEqual(it.example.audio.slow.replace('-slow', ''), it.example.audio.normal, it.idiom);
  }
  // 같은 글이면 같은 열쇠, 다른 글이면 다른 열쇠
  const bySay = new Map();
  for (const it of items) {
    const seen = bySay.get(it.example.say);
    if (seen) assert.equal(seen, it.example.audio.normal);
    bySay.set(it.example.say, it.example.audio.normal);
  }
  assert.equal(new Set(bySay.values()).size, bySay.size);
  const old = items.map(({ example, ...rest }) => ({ ...rest, example: { ko: example.ko, say: example.say } }));
  const day = '2026-12-05';
  let s = ensureToday(old, null, day);
  for (let i = 0; i < 3; i += 1) {
    const q = s.days[day].q[i];
    const item = old.find((x) => x.id === q.id);
    assert.ok(choices(item, q.format, day).some((o) => o.correct));
    s = answer(s, day, i, true);
  }
  assert.ok(isDone(s.days[day]));
});
