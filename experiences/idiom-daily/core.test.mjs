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

/* 2026-12-09 슬라이스 1: 3일 뒤 다시 확인(recheck)과 성취 카드(PNG) */

test('3일 뒤 확인: 다시 나온 말을 맞히면 review에서 빠지고 recheck에 3일 뒤로 들어간다', () => {
  const day1 = '2026-12-02', day2 = '2026-12-03';
  let s = play(emptyState(), day1, [true, false, true]);
  const missed = s.days[day1].q[1];
  assert.deepEqual(s.recheck, []);
  s = ensureToday(items, s, day2);
  const first = s.days[day2].q[0];
  assert.equal(first.review, 'yesterday');
  s = answer(s, day2, 0, true);
  assert.equal(s.review.length, 0);
  assert.deepEqual(s.recheck, [{ id: missed.id, from: day2, due: '2026-12-06', format: first.format }]);
  // 「지난번」(earlier)으로 다시 나온 말도 같다
  let e = play(emptyState(), '2026-12-02', [false, true, true]);
  const id = e.days['2026-12-02'].q[0].id;
  e = ensureToday(items, e, '2026-12-05');
  assert.equal(e.days['2026-12-05'].q[0].review, 'earlier');
  e = answer(e, '2026-12-05', 0, true);
  assert.deepEqual(e.recheck.map((r) => [r.id, r.due]), [[id, '2026-12-08']]);
  // 처음 나온 문제를 맞히면 recheck에 넣지 않는다
  assert.deepEqual(play(emptyState(), '2026-12-02', [true, true, true]).recheck, []);
});

test('3일 뒤 확인: 날이 되면 헷갈린 말이 없을 때 첫 문제로 다른 꼴로 나오고, 맞히면 완전히 빠진다', () => {
  let s = play(emptyState(), '2026-12-02', [true, false, true]);
  const missedId = s.days['2026-12-02'].q[1].id;
  s = play(s, '2026-12-03', [true, true, true]);
  const recheck = s.recheck[0];
  assert.equal(recheck.id, missedId);
  // 아직 날이 안 됐으면 나오지 않는다
  for (const day of ['2026-12-04', '2026-12-05']) {
    s = play(s, day, [true, true, true]);
    assert.ok(s.days[day].q.every((q) => q.review === null), day);
  }
  s = ensureToday(items, s, '2026-12-06');
  const q = s.days['2026-12-06'].q[0];
  assert.equal(q.id, missedId);
  assert.equal(q.review, 'recheck');
  assert.notEqual(q.format, recheck.format);
  assert.equal(new Set(s.days['2026-12-06'].q.map((x) => x.format)).size, 3);
  assert.equal(new Set(s.days['2026-12-06'].q.map((x) => x.id)).size, 3);
  s = answer(s, '2026-12-06', 0, true);
  assert.deepEqual(s.recheck, []);
  assert.deepEqual(s.review, []);
  s = ensureToday(items, s, '2026-12-07');
  assert.equal(s.days['2026-12-07'].q[0].review, null);
});

test('3일 뒤 확인: 틀리면 review로 되돌려 내일 다시 내고, 헷갈린 말이 있으면 그 말이 먼저다', () => {
  let s = play(emptyState(), '2026-12-02', [true, false, true]);
  const missedId = s.days['2026-12-02'].q[1].id;
  s = play(s, '2026-12-03', [true, true, true]);
  for (const day of ['2026-12-04', '2026-12-05']) s = play(s, day, [true, true, true]);
  s = ensureToday(items, s, '2026-12-06');
  s = answer(s, '2026-12-06', 0, false);
  assert.deepEqual(s.recheck, []);
  assert.deepEqual(s.review.map((r) => [r.id, r.from]), [[missedId, '2026-12-06']]);
  s = ensureToday(items, s, '2026-12-07');
  assert.equal(s.days['2026-12-07'].q[0].id, missedId);
  assert.equal(s.days['2026-12-07'].q[0].review, 'yesterday');
  // 헷갈린 말(review)이 있으면 날이 된 recheck는 기다린다
  const base = dailyIds(items, '2026-12-10');
  const wait = { v: 1, days: {}, review: [{ id: base[2], from: '2026-12-09', format: 'meaning' }], recheck: [{ id: base[1], from: '2026-12-06', due: '2026-12-09', format: 'blank' }] };
  const plan = planToday(items, '2026-12-10', wait);
  assert.equal(plan[0].id, base[2]);
  assert.equal(plan[0].review, 'yesterday');
  const next = planToday(items, '2026-12-10', { ...wait, review: [] });
  assert.equal(next[0].id, base[1]);
  assert.equal(next[0].review, 'recheck');
  assert.equal(next[0].format, 'literal');
});

test('3일 뒤 확인: 저장해 다시 열어도 이어지고, 깨진 recheck 항목은 버린다', () => {
  const box = new Map();
  const storage = { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, String(v)), removeItem: (k) => box.delete(k) };
  const store = makeStore(() => storage);
  let s = play(emptyState(), '2026-12-02', [true, false, true]);
  s = play(s, '2026-12-03', [true, true, true]);
  store.save(s);
  assert.deepEqual(makeStore(() => storage).load().recheck, s.recheck);
  box.set('synk.idiomDaily.v1', JSON.stringify({ days: {}, review: [], recheck: [null, { id: 'x', from: '2026-12-01' }, { id: 'y', from: '2026-12-01', due: '2026-12-04', format: 'blank' }] }));
  assert.deepEqual(makeStore(() => storage).load().recheck, [{ id: 'y', from: '2026-12-01', due: '2026-12-04', format: 'blank' }]);
  // recheck 칸이 없는 옛 기록도 그대로 열린다
  box.set('synk.idiomDaily.v1', JSON.stringify({ days: {}, review: [] }));
  assert.deepEqual(makeStore(() => storage).load(), emptyState());
});

test('복습 배지: recheck는 「3일 뒤 다시 확인」(3-day check)으로 보이고 관용구 공개 사본 주입 계약(pick · top · questionHead)은 그대로다', () => {
  const app = readFileSync(new URL('./app.js', import.meta.url), 'utf8');
  assert.match(app, /if \(q\.review === 'recheck'\) \{[\s\S]*?`3일 뒤 다시 확인\. \$\{koWay\}`, en\(`3-day check\. \$\{enWay\}`\)/);
  assert.ok(app.includes("  state = answer(state, today, index, opt.correct);\n  store.save(state);"));
  assert.ok(app.includes('  const day = state.days[today];\n  const last = isDone(day);'));
  assert.match(app, /if \(q\.format === 'blank'\) \{\n {4}const parts = exampleParts\(item\.example\.ko\);\n {4}head\.push\(h\('p', \{ class: 'ask' \}, ko, en\(english\)\)\);/);
});

const fakeMeasure = (font, s) => {
  const size = Number(/(\d+)px/.exec(font)[1]);
  let w = 0;
  for (const ch of Array.from(s)) w += /[ㄱ-힣]/.test(ch) ? size : /[A-Z0-9]/.test(ch) ? size * 0.68 : size * 0.56;
  return w;
};
const wideMeasure = (font, s) => Number(/(\d+)px/.exec(font)[1]) * 1.25 * Array.from(s).length;

test('성취 카드: 확정 문구, 자리(공유 단추 바로 아래 보조 단추), 파일 이름과 글꼴', async () => {
  const card = await import('./share-card.mjs');
  assert.equal(card.CARD_FILE_NAME, 'synk-korean-idioms-card.png');
  assert.equal(card.CARD_LABEL, 'SYNK KOREAN / 하루 3문제 관용구');
  assert.equal(card.CARD_URL, 'synk.im/korean/idioms/');
  assert.deepEqual([card.CARD_WIDTH, card.CARD_HEIGHT], [1080, 1350]);
  assert.deepEqual({ ...card.CARD_COLORS }, { bg: '#0B0B0B', ink: '#FFFFFF', gold: '#FED027', muted: '#A8A8A8', hair: 'rgba(255,255,255,0.18)' });
  assert.equal(card.CARD_FONT_FAMILY, '"SUIT Variable", SUIT, "Inter Tight", sans-serif');
  const app = readFileSync(new URL('./app.js', import.meta.url), 'utf8');
  assert.ok(app.includes("'성취 카드 저장하기', h('span', { class: 'en', lang: 'en' }, 'Save achievement card')"));
  assert.ok(app.includes("note.replaceChildren('성취 카드(PNG)를 저장했습니다.', en('Achievement card saved.'))"));
  assert.ok(app.includes("note.replaceChildren('성취 카드를 공유했습니다.', en('Achievement card shared.'))"));
  assert.ok(app.includes("note.replaceChildren('이 브라우저에서는 카드 이미지를 저장하지 못했습니다.', en('Could not save the card image here.'))"));
  assert.match(app, /    shareBtn,\n    cardBtn,\n    shareNote,/);
  assert.match(app, /const cardBtn = h\('button', \{ type: 'button', class: 'secondary',/);
});

test('끝 화면의 토픽 공부 단추: 내일 안내 아래에서 레벨 앱을 열고 온 곳만 꼬리표로 남긴다(말은 기기가 고른다)', () => {
  const read = (name) => readFileSync(new URL(`./${name}`, import.meta.url), 'utf8');
  const app = read('app.js');
  const links = [...app.matchAll(/h\('a', \{ class: 'secondary', href: '(\/level\/[^']*)' \},\s+'([^']+)'/g)];
  assert.equal(links.length, 1);
  const url = new URL(links[0][1], 'https://synk.im');
  assert.equal(url.pathname, '/level/');
  assert.deepEqual([...url.searchParams], [['from', 'idiom-daily']]);
  assert.equal(links[0][2], '토픽 4급 공부 먼저 해 보기');
  const tomorrow = app.indexOf("h('p', { class: 'tomorrow' }");
  assert.ok(tomorrow > 0 && links[0].index > tomorrow, '공유와 카드 저장, 내일 안내보다 뒤에 둔다');
  // 단추 꼴을 링크에도 쓰므로 밑줄을 지워 둔다
  assert.match(read('style.css'), /\.secondary\{[^}]*text-decoration:none/);
});

test('성취 카드 모델: 점수, 연속 기록 또는 7일 도장, 오늘 배운 관용구 셋만 싣고 캔버스 밖으로 넘치지 않는다', async () => {
  const card = await import('./share-card.mjs');
  let s = play(emptyState(), '2026-12-01', [true, false, true]);
  s = play(s, '2026-12-02', [true, true, false]);
  const week = weekStamps(s, '2026-12-02');
  const learned = s.days['2026-12-02'].q.map((q) => { const it = items.find((x) => x.id === q.id); return { idiom: it.idiom, meaning: it.answer, audio: it.example.audio }; });
  const m = card.buildShareCardModel({ score: score(s.days['2026-12-02']), run: streak(s, '2026-12-02'), week, learned, recording: 'blob:mine' });
  assert.deepEqual(Object.keys(m), ['width', 'height', 'fileName', 'label', 'head', 'streak', 'week', 'learned', 'url', 'note']);
  assert.equal(m.head, '2 / 3 정답');
  assert.equal(m.streak, '2일 연속 학습 중');
  assert.equal(m.week.length, 7);
  assert.deepEqual(m.week.filter((d) => d.done).map((d) => d.day), [1, 2]);
  assert.deepEqual(m.learned.map((x) => Object.keys(x)), [['idiom', 'meaning'], ['idiom', 'meaning'], ['idiom', 'meaning']]);
  assert.ok(!JSON.stringify(m).includes('blob:') && !JSON.stringify(m).includes('mp3'));
  assert.equal(card.buildShareCardModel({ score: 3, run: 1, week }).streak, '최근 7일 도장 2개');
  assert.equal(card.buildShareCardModel({ score: 0, run: 0, week: [] }).head, '0 / 3 정답');
  // 끝낸 날은 금색 칸, 아닌 날은 1px 테두리
  const { ops, bottom } = card.layoutShareCard(m, fakeMeasure);
  assert.equal(ops.filter((o) => o.kind === 'rect' && o.color === '#FED027' && o.w === o.h).length, 2);
  assert.equal(ops.filter((o) => o.kind === 'box').length, 5);
  assert.ok(bottom <= card.CONTENT_BOTTOM);
  // 모든 관용구 셋 조합(오늘 문제 순환)에서 넘침 0
  for (let i = 0; i < items.length; i += 1) {
    const day = addDays('2026-12-01', i);
    const ids = dailyIds(items, day);
    const l = ids.map((id) => { const it = items.find((x) => x.id === id); return { idiom: it.idiom, meaning: it.answer }; });
    const mm = card.buildShareCardModel({ score: 3, run: 365, week, learned: l });
    for (const measure of [fakeMeasure, wideMeasure]) {
      const lay = card.layoutShareCard(mm, measure);
      assert.ok(lay.bottom <= card.CONTENT_BOTTOM, `${day}: ${lay.bottom}`);
      for (const op of lay.ops) {
        if (op.kind !== 'text') { assert.ok(op.x >= 0 && op.x + op.w <= 1080 && op.y + op.h <= 1350); continue; }
        const width = op.box.width ?? 1080 - card.CARD_PAD * 2;
        assert.ok(measure(op.font, op.text) <= width + 0.01, op.text);
        assert.ok(op.box.x >= card.CARD_PAD && op.box.x + width <= 1080 - card.CARD_PAD + 0.01, op.text);
      }
    }
  }
});

test('성취 카드 글자는 모두 화면 글꼴(build-idiom-daily.js --fonts가 굽는 글자)에 들어 있다', async () => {
  const card = await import('./share-card.mjs');
  const have = new Set('「」…·✓✗→↗←');
  for (const f of ['data.json', 'index.html', 'app.js']) for (const ch of readFileSync(new URL(`./${f}`, import.meta.url), 'utf8')) have.add(ch);
  for (let c = 0x20; c < 0x7f; c += 1) have.add(String.fromCharCode(c));
  const texts = [card.CARD_LABEL, card.CARD_URL, card.CARD_NOTE, '일월화수목금토', '…'];
  for (const run of [0, 2]) {
    const m = card.buildShareCardModel({ score: 3, run, week: weekStamps(emptyState(), '2026-12-09'), learned: items.slice(0, 3).map((x) => ({ idiom: x.idiom, meaning: x.answer })) });
    texts.push(m.head, m.streak);
  }
  const missing = [...new Set(texts.join('').split(''))].filter((ch) => !have.has(ch));
  assert.deepEqual(missing, []);
});
