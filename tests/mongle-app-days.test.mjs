// 몽글의 하루 Day 자료 검사기 시험 (2026-12-08)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadAtlasMap, lettersOf, validateDays, validateDay, readDays, FIRST_DAY, byEarProblems, ROOT } from '../experiences/mongle-app/lib/days.mjs';

const map = loadAtlasMap();
const days = readDays();
const clone = (x) => JSON.parse(JSON.stringify(x));
const has = (errs, re) => errs.some((e) => re.test(e));
const knownThrough = (n) => new Set(days.slice(0, n).flatMap((d) => d.new_letters));

test('Day 1~3 자료가 모든 규칙을 지난다', () => {
  assert.equal(days.length, 3);
  assert.deepEqual(validateDays(days, map), []);
});

test('부록 대조표는 한글 지도의 49글자를 Day 20까지 한 번씩 낸다', () => {
  const all = Object.values(FIRST_DAY).flat();
  assert.equal(map.letterCount, 49);
  assert.equal(all.length, 49);
  assert.equal(new Set(all).size, 49);
  for (const id of all) assert.ok(map.units.has('ko.hangul.' + id), id);
});

test('낱말을 지도의 글자 단위로 푼다(받침과 소리 없는 ㅇ을 가른다)', () => {
  assert.deepEqual(lettersOf('빵', map).units, ['ko.hangul.c-pp', 'ko.hangul.v-a', 'ko.hangul.f-ng']);
  assert.deepEqual(lettersOf('우', map).units, ['ko.hangul.c-ng', 'ko.hangul.v-u']);
  assert.deepEqual(lettersOf('꽃', map).unmapped, ['ㅊ']);
});

test('꼴: 빈 배열과 빠진 칸을 거른다', () => {
  const d = clone(days[2]);
  d.units = []; d.scene = []; d.homework.must = [];
  const e = validateDay(d, { map, known: knownThrough(3) });
  assert.ok(has(e, /units가 비었다/));
  assert.ok(has(e, /scene이 비었다/));
  assert.ok(has(e, /꼭 할 숙제 낱말이 5개보다 적다/));
  const d1 = clone(days[0]); d1.new_letters = [];
  assert.ok(has(validateDays([d1, days[1], days[2]], map), /new_letters가 비었다/));
  const d2 = clone(days[1]); delete d2.night.preview;
  assert.ok(has(validateDay(d2, { map, known: knownThrough(2) }), /내일 예고/));
});

test('꼭 할 숙제의 바닥: Day 1과 2는 셋, Day 3부터 다섯', () => {
  const d1 = clone(days[0]); d1.homework.must = d1.homework.must.slice(0, 2);
  assert.ok(has(validateDay(d1, { map, known: knownThrough(1) }), /3개보다 적다/));
  const d3 = clone(days[2]); d3.homework.must = d3.homework.must.slice(0, 4);
  assert.ok(has(validateDay(d3, { map, known: knownThrough(3) }), /5개보다 적다/));
});

test('units: 엔진 지도에 없는 이름과 꼴이 틀린 이름을 거른다', () => {
  const d = clone(days[1]);
  d.units.push('ko.hangul.x-zz', 'ko.word.w9999999', 'hangul.v-a');
  const e = validateDay(d, { map, known: knownThrough(2) });
  assert.ok(has(e, /지도에 없는 단위 ko\.hangul\.x-zz/));
  assert.ok(has(e, /지도에 없는 단위 ko\.word\.w9999999/));
  assert.ok(has(e, /꼴이 아니다 "hangul\.v-a"/));
});

test('숙제 낱말: 그날까지 안 배운 글자가 든 낱말을 거른다', () => {
  const d = clone(days[0]);
  d.homework.must[0] = { word: '가방', where: '간판', units: [...new Set(lettersOf('가방', map).units)] };
  const e = validateDay(d, { map, known: knownThrough(1) });
  assert.ok(has(e, /배우지 않은 글자 .*ko\.hangul\.c-b/));
  // Day 3에 커피(ㅋ, ㅍ, ㅓ, ㅣ는 Day 4)
  const d3 = clone(days[2]);
  d3.homework.must.push({ word: '커피', where: '카페', units: [...new Set(lettersOf('커피', map).units)] });
  assert.ok(has(validateDay(d3, { map, known: knownThrough(3) }), /커피: 그날까지 배우지 않은 글자/));
});

test('숙제 낱말: 지도에 없는 받침은 read_only_finals로 밝혀야 하고, units가 글자와 낱말 단위를 다 싣는다', () => {
  const d = clone(days[2]);
  delete d.homework.must[0].read_only_finals; // 꽃빵
  assert.ok(has(validateDay(d, { map, known: knownThrough(3) }), /지도에 없는 받침 ㅊ/));
  const d2 = clone(days[1]);
  d2.homework.must[0].units = d2.homework.must[0].units.filter((u) => u !== map.words.get('가방'));
  assert.ok(has(validateDay(d2, { map, known: knownThrough(2) }), /낱말 단위 ko\.word\.w0023가 units에 없다/));
});

test('새 글자는 부록 대조표와 같아야 한다', () => {
  const d = clone(days[2]); d.new_letters = ['ko.hangul.v-o'];
  assert.ok(has(validateDay(d, { map, known: knownThrough(3) }), /대조표와 다르다/));
});

test('Day 번호는 1부터 빠짐없이 이어진다', () => {
  assert.ok(has(validateDays([days[0], days[2]], map), /2번째 자료의 day가 3/));
  assert.deepEqual(validateDays([], map), ['Day 자료가 없다']);
});

test('장면 문항은 arm:host, 아침 길과 밤 정리의 놓친 것은 엔진이 고른다', () => {
  const d = clone(days[1]);
  d.scene[0].arm = 'review'; d.morning.chosen_by = 'product'; d.night.missed_from = 'product';
  const e = validateDay(d, { map, known: knownThrough(2) });
  assert.ok(has(e, /arm:'host'/));
  assert.ok(has(e, /아침 길은 엔진이 고른다/));
  assert.ok(has(e, /놓친 것은 엔진이 고른다/));
});

test('받아쓰기: by_ear:false 짝을 소리만으로 묻지 않는다', () => {
  const pieces = (...ids) => ids.map((x) => 'ko.hangul.' + x);
  // ㅐ와 ㅔ를 소리만 듣고 고르게 한다 → 걸린다
  assert.equal(byEarProblems({ kind: 'dictation', cue: 'sound', pieces: pieces('c-g', 'v-ae', 'v-e') }, map).length, 1);
  // 받침 ㄷ, ㅅ, ㅈ 셋이 함께 → 세 짝 모두 걸린다
  assert.equal(byEarProblems({ kind: 'dictation', cue: 'sound', pieces: pieces('f-d', 'f-s', 'f-j') }, map).length, 3);
  // 그림 단서가 있으면 소리만은 아니다
  assert.equal(byEarProblems({ kind: 'dictation', cue: 'sound+picture', pieces: pieces('v-ae', 'v-e') }, map).length, 0);
  // 소리로 가를 수 있는 짝(ㅂ, ㅃ)은 된다
  assert.equal(byEarProblems({ kind: 'dictation', cue: 'sound', pieces: pieces('c-b', 'c-pp') }, map).length, 0);
  // 듣고 고르기에서 개와 게(ㅐ, ㅔ만 다르다) → 걸린다. 방과 빵은 된다
  assert.equal(byEarProblems({ kind: 'listen_pick', cue: 'sound', options: ['개', '게'] }, map).length, 1);
  assert.equal(byEarProblems({ kind: 'listen_pick', cue: 'sound', options: ['방', '빵'] }, map).length, 0);
  // 하루 자료 안에서도 걸린다
  const d = clone(days[1]);
  d.scene.push({ kind: 'dictation', arm: 'host', cue: 'sound', pieces: pieces('f-d', 'f-s'), units: ['ko.hangul.f-ng'] });
  assert.ok(has(validateDay(d, { map, known: knownThrough(2) }), /소리만으로 가르게 한다/));
});

test('몽글 앱 코드는 한글 단계의 STEPS와 로컬 진도를 읽지 않는다', () => {
  const dir = path.join(ROOT, 'experiences/mongle-app');
  const files = fs.readdirSync(dir, { recursive: true }).filter((f) => /\.(m?js|json)$/.test(f));
  for (const f of files) {
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    assert.ok(!/hangul-stage\/core|synk\.hangul-stage\.v1|\bSTEPS\b/.test(src), f);
  }
});
