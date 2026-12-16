// 미리 서울 Day 자료(days/<번호>.json) 검사기 (2026-12-08)
//
// 장: docs/오리진/판/261207-ACADEMY-mongle-first-three-weeks.md 「데이터와 파일의 짜임」
// 읽기만 하는 것: strata/hangul.json(한글 지도의 49글자와 by_ear 짝),
//                packages/atlas/map/units.json · words.json(엔진 단위 이름).
// 한글 단계의 자체 간격표와 로컬 진도는 읽지도 쓰지도 않는다(시험이 지킨다).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, '../../..');
export const DAYS_DIR = path.resolve(HERE, '../days');

export const SCHEMA = 'mongle-day/1';
export const ORDERS = ['morning', 'scene', 'homework', 'night'];
export const SCENE_KINDS = ['sign_tap', 'meet', 'build', 'trace', 'listen_pick', 'fix_story', 'errand', 'sign_read', 'dictation'];
// 소리만으로 묻는 꼴(받아쓰기와 듣고 고르기). cue가 'sound'면 그림이나 글 단서가 없다
const BY_EAR_KINDS = new Set(['dictation', 'listen_pick']);

// 12-07 설계(한글 3주)의 글자 차례. 옛 Day 1~3(index.html)만 이 표를 쓴다. 한글 한 주(week.html)의 차례는 week-days.mjs에 있다
export const FIRST_DAY = {
  1: ['v-a', 'c-g', 'c-n'],
  2: ['c-b', 'c-pp', 'f-ng'],
  3: ['v-o', 'c-kk'],
  4: ['v-eo', 'c-k', 'c-p', 'v-i'],
  5: ['v-yeo', 'c-r', 'c-m', 'f-n'],
  6: ['v-ae', 'c-ch', 'f-g'],
  7: ['v-yo', 'c-h'],
  8: ['c-s', 'v-eu'],
  9: ['v-u', 'v-yu', 'c-ng'],
  10: ['c-j'],
  11: ['v-ya'],
  12: ['v-e'],
  13: ['c-t', 'v-wa'],
  14: ['c-d', 'v-wo'],
  15: ['c-tt', 'v-wi', 'f-m'],
  16: ['c-ss', 'v-ye', 'f-r'],
  17: ['c-jj', 'f-s', 'f-b'],
  18: ['v-ui', 'v-oe'],
  19: ['v-we', 'v-wae', 'f-d'],
  20: ['v-yae', 'f-j'],
};

const HANGUL = 'ko.hangul.';

export function loadAtlasMap(root = ROOT) {
  const hangul = JSON.parse(fs.readFileSync(path.join(root, 'strata/hangul.json'), 'utf8'));
  const unitsFile = JSON.parse(fs.readFileSync(path.join(root, 'packages/atlas/map/units.json'), 'utf8'));
  const wordsFile = JSON.parse(fs.readFileSync(path.join(root, 'packages/atlas/map/words.json'), 'utf8'));
  const units = new Set(unitsFile.units.map((u) => u[0]));
  const prefix = wordsFile.prefix || 'ko.word.';
  const words = new Map();
  for (const u of wordsFile.units) {
    units.add(prefix + u[0]);
    if (!words.has(u[1])) words.set(u[1], prefix + u[0]);
  }
  const initial = new Map(); const medial = new Map(); const final = new Map();
  for (const [id, ch, role, n] of hangul.letters) {
    const table = role === 'consonant' ? initial : role === 'vowel' ? medial : final;
    table.set(n, { id: HANGUL + id, ch });
  }
  const noEar = hangul.pairs.filter((p) => p.by_ear === false).map((p) => p.letters.map((x) => HANGUL + x));
  return { units, words, initial, medial, final, noEar, letterCount: hangul.letters.length };
}

const FINAL_CH = [null, 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];

// 낱말을 지도의 글자 단위로 푼다. 지도에 따로 없는 받침(꽃의 ㅊ 같은 것)은 unmapped로 돌려준다
export function lettersOf(word, map) {
  const units = []; const unmapped = []; const bad = [];
  for (const ch of String(word)) {
    if (ch === ' ') continue;
    const c = ch.codePointAt(0) - 0xac00;
    if (c < 0 || c > 11171) { bad.push(ch); continue; }
    const i = Math.floor(c / 588); const v = Math.floor((c % 588) / 28); const f = c % 28;
    units.push(map.initial.get(i).id, map.medial.get(v).id);
    if (f) {
      const u = map.final.get(f);
      if (u) units.push(u.id); else unmapped.push(FINAL_CH[f]);
    }
  }
  return { units, unmapped, bad };
}

const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);
const nonEmptyArr = (x) => Array.isArray(x) && x.length > 0;

function checkUnitList(where, list, map, errors) {
  if (!Array.isArray(list)) { errors.push(`${where}: units가 배열이 아니다`); return; }
  for (const u of list) {
    if (typeof u !== 'string' || !/^ko\.(hangul|word)\./.test(u)) errors.push(`${where}: 엔진 단위 이름 꼴이 아니다 ${JSON.stringify(u)}`);
    else if (!map.units.has(u)) errors.push(`${where}: 엔진 지도에 없는 단위 ${u}`);
  }
}

// 소리만으로 가를 수 없는 짝(by_ear:false)을 소리만으로 묻는지
export function byEarProblems(item, map) {
  if (!BY_EAR_KINDS.has(item.kind) || item.cue !== 'sound') return [];
  const out = [];
  if (item.kind === 'dictation') {
    const pieces = new Set(item.pieces || []);
    for (const [a, b] of map.noEar) if (pieces.has(a) && pieces.has(b)) out.push(`${a}와 ${b}를 소리만으로 가르게 한다`);
  } else {
    const opts = (item.options || []).map((w) => lettersOf(w, map).units);
    for (let x = 0; x < opts.length; x++) for (let y = x + 1; y < opts.length; y++) {
      const A = opts[x]; const B = opts[y];
      if (A.length !== B.length) continue;
      const diff = A.map((u, k) => [u, B[k]]).filter(([u, w]) => u !== w);
      if (diff.length && diff.every(([u, w]) => map.noEar.some(([p, q]) => (p === u && q === w) || (p === w && q === u)))) {
        out.push(`${item.options[x]}와 ${item.options[y]}는 소리로 가를 수 없다`);
      }
    }
  }
  return out;
}

function checkWordItem(where, item, map, known, dayUnits, errors) {
  if (!isObj(item) || typeof item.word !== 'string' || !item.word.trim()) { errors.push(`${where}: word가 없다`); return; }
  if (typeof item.where !== 'string' || !item.where.trim()) errors.push(`${where} ${item.word}: 어디서 읽는지(where)가 없다`);
  const { units, unmapped, bad } = lettersOf(item.word, map);
  if (bad.length) errors.push(`${where} ${item.word}: 한글 음절이 아닌 글자 ${bad.join('')}`);
  const notYet = [...new Set(units.filter((u) => !known.has(u)))];
  if (notYet.length) errors.push(`${where} ${item.word}: 그날까지 배우지 않은 글자 ${notYet.join(', ')}`);
  const declared = new Set(item.read_only_finals || []);
  const undeclared = unmapped.filter((ch) => !declared.has(ch));
  if (undeclared.length) errors.push(`${where} ${item.word}: 지도에 없는 받침 ${undeclared.join('')}을 read_only_finals에 적지 않았다`);
  checkUnitList(`${where} ${item.word}`, item.units, map, errors);
  const have = new Set(item.units || []);
  const missing = [...new Set(units)].filter((u) => !have.has(u));
  if (missing.length) errors.push(`${where} ${item.word}: units에 글자 단위가 빠졌다 ${missing.join(', ')}`);
  const wu = map.words.get(item.word);
  if (wu && !have.has(wu)) errors.push(`${where} ${item.word}: 지도에 있는 낱말 단위 ${wu}가 units에 없다`);
  for (const u of item.units || []) if (!dayUnits.has(u)) errors.push(`${where} ${item.word}: ${u}가 그날 units에 없다`);
}

// 하루치 하나를 본다. known은 그날까지(그날 포함) 배운 글자 단위의 집합
export function validateDay(day, { map, known }) {
  const errors = [];
  if (!isObj(day)) return ['Day 자료가 객체가 아니다'];
  const n = day.day;
  const tag = `Day ${n}`;
  if (day.schema !== SCHEMA) errors.push(`${tag}: schema가 ${SCHEMA}가 아니다`);
  if (!Number.isInteger(n) || n < 1 || n > 21) errors.push(`${tag}: day 번호는 1~21의 정수다`);
  if (!isObj(day.place) || !day.place.ko) errors.push(`${tag}: place.ko가 없다`);
  if (!isObj(day.sign) || !day.sign.word || !day.sign.read) errors.push(`${tag}: sign.word와 sign.read가 없다`);

  if (!nonEmptyArr(day.units)) errors.push(`${tag}: units가 비었다`);
  checkUnitList(`${tag} units`, day.units || [], map, errors);
  const dayUnits = new Set(day.units || []);

  if (n >= 1 && n <= 20) {
    if (!nonEmptyArr(day.new_letters)) errors.push(`${tag}: new_letters가 비었다`);
    const want = (FIRST_DAY[n] || []).map((x) => HANGUL + x).sort();
    const got = [...(day.new_letters || [])].sort();
    if (JSON.stringify(want) !== JSON.stringify(got)) errors.push(`${tag}: new_letters가 부록 대조표와 다르다 (대조표 ${want.join(', ')})`);
    for (const u of day.new_letters || []) if (!dayUnits.has(u)) errors.push(`${tag}: 새 글자 ${u}가 units에 없다`);
    const order = n === 1 ? ['scene', 'homework', 'night'] : ORDERS;
    if (JSON.stringify(day.order) !== JSON.stringify(order)) errors.push(`${tag}: order는 ${order.join(' > ')}여야 한다`);
    if (n === 1 && day.morning != null) errors.push(`${tag}: Day 1에는 아침 길이 없다`);
    if (n >= 2 && (!isObj(day.morning) || day.morning.chosen_by !== 'engine')) errors.push(`${tag}: 아침 길은 엔진이 고른다(morning.chosen_by: engine)`);
  }

  if (!nonEmptyArr(day.scene)) errors.push(`${tag}: scene이 비었다`);
  for (const [k, st] of (day.scene || []).entries()) {
    const w = `${tag} scene ${k + 1}`;
    if (!isObj(st)) { errors.push(`${w}: 객체가 아니다`); continue; }
    if (!SCENE_KINDS.includes(st.kind)) errors.push(`${w}: 모르는 kind ${st.kind}`);
    if (st.arm !== 'host') errors.push(`${w}: 장면 문항은 arm:'host'로 싣는다`);
    if (!nonEmptyArr(st.units)) errors.push(`${w}: units가 비었다`);
    checkUnitList(w, st.units || [], map, errors);
    for (const u of st.units || []) {
      if (!dayUnits.has(u)) errors.push(`${w}: ${u}가 그날 units에 없다`);
      if (u.startsWith(HANGUL) && !known.has(u)) errors.push(`${w}: 아직 안 배운 글자 ${u}`);
    }
    for (const p of byEarProblems(st, map)) errors.push(`${w}: ${p}`);
  }

  const hw = day.homework;
  if (n <= 20) {
    if (!isObj(hw)) errors.push(`${tag}: homework가 없다`);
    const must = hw?.must;
    const floor = n <= 2 ? 3 : 5;
    if (!Array.isArray(must) || must.length < floor) errors.push(`${tag}: 꼭 할 숙제 낱말이 ${floor}개보다 적다 (${Array.isArray(must) ? must.length : '없음'})`);
    for (const [k, it] of (must || []).entries()) {
      checkWordItem(`${tag} 꼭 할 숙제 ${k + 1}`, it, map, known, dayUnits, errors);
      for (const p of byEarProblems(it, map)) errors.push(`${tag} 꼭 할 숙제 ${k + 1}: ${p}`);
    }
    const words = (must || []).map((x) => x?.word);
    if (new Set(words).size !== words.length) errors.push(`${tag}: 꼭 할 숙제 낱말이 겹친다`);
    if (!Array.isArray(hw?.more)) errors.push(`${tag}: homework.more가 배열이 아니다`);
    for (const [k, it] of (hw?.more || []).entries()) {
      if (it?.word) checkWordItem(`${tag} 더 할 숙제 ${k + 1}`, it, map, known, dayUnits, errors);
      for (const p of byEarProblems(it || {}, map)) errors.push(`${tag} 더 할 숙제 ${k + 1}: ${p}`);
    }
  }

  const pv = day.night?.preview;
  if (!isObj(day.night) || day.night.missed_from !== 'engine') errors.push(`${tag}: 밤 정리의 놓친 것은 엔진이 고른다(night.missed_from: engine)`);
  if (!isObj(pv) || pv.next_day !== n + 1 || !pv.mn_draft) errors.push(`${tag}: 밤 정리의 내일 예고(next_day ${n + 1}, mn_draft)가 없다`);
  return errors;
}

// Day 1부터 차례로 본다. 그날까지 배운 글자는 앞 Day들의 new_letters를 쌓아 셈한다
export function validateDays(days, map = loadAtlasMap()) {
  const errors = [];
  if (!nonEmptyArr(days)) return ['Day 자료가 없다'];
  const known = new Set();
  days.forEach((d, i) => {
    if (d?.day !== i + 1) errors.push(`${i + 1}번째 자료의 day가 ${d?.day}다(1부터 빠짐없이)`);
    for (const u of d?.new_letters || []) known.add(u);
    errors.push(...validateDay(d, { map, known: new Set(known) }));
  });
  return errors;
}

export function readDays(dir = DAYS_DIR) {
  return fs.readdirSync(dir).filter((f) => /^\d{2}\.json$/.test(f)).sort()
    .map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const errs = validateDays(readDays());
  for (const e of errs) console.log(e);
  console.log(errs.length ? `걸림 ${errs.length}` : '걸림 0');
  process.exit(errs.length ? 1 : 0);
}
