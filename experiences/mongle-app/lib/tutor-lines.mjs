// 몽글의 하루 튜터 문장 표(tutor/lines.json)를 고르는 길과 표 검사 (2026-12-08)
//
// 장: docs/오리진/판/261207-ACADEMY-mongle-first-three-weeks.md 「데이터와 파일의 짜임」의 「튜터의 말」, 완료 조건 3
// 자리를 Vellum이 아니라 제품에 둔 까닭: experiences/mongle-app/tutor/README.md
//
// 고르는 길은 (까닭, 화면 언어, 튜터, 이미 쓴 줄 기록, 근거 칸) → 줄 하나인 순수 함수다.
//   - 같은 까닭 · 같은 튜터의 줄을 모두 한 번씩 쓴 뒤에야 처음 줄로 돌아온다(줄 id는 언어와 상관없이 같다).
//   - 칸이 비었거나 그 언어 줄이 없으면 기본 줄로 물러서지 않고 TutorLineError를 던진다.
//   - 손님 기록(성향, 진도, 틀린 수)에 따라 말투를 바꾸는 분기는 없다. 받는 것은 위 다섯뿐이다.
//   - LLM을 부르지 않는다. 문장은 미리 쓰고 근거 칸만 끼운다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const TUTOR_LINES_PATH = path.resolve(HERE, '../tutor/lines.json');
export const SCHEMA = 'mongle-tutor-lines/1';

// 화면 언어. ko는 말투의 원문(혼잣말검사가 읽는 줄)이고 화면에는 내지 않는다.
export const LANGS = Object.freeze(['mn', 'en']);
export const SOURCE_LANG = 'ko';
export const TUTORS = Object.freeze(['kkamong', 'marin']);
// 엔진(packages/atlas/src/reason/index.mjs)이 이미 내는 까닭의 이름 그대로.
export const ENGINE_REASONS = Object.freeze(['unit.retry', 'unit.shaky', 'unit.due', 'unit.new', 'pace.breather', 'idle']);
// 제품의 진도에서 고르는 넷.
export const PRODUCT_REASONS = Object.freeze(['day.open', 'day.close', 'day.return', 'week.card']);
export const REASONS = Object.freeze([...ENGINE_REASONS, ...PRODUCT_REASONS]);
// 날마다 나오는 두 까닭은 튜터 · 언어마다 15줄 이상(장: 14줄 넘게), 나머지는 5줄 이상(장: 4줄 넘게).
export const DAILY_REASONS = Object.freeze(['day.open', 'day.close']);
export const FLOOR = Object.freeze({ daily: 15, other: 5 });
export const floorOf = (reason) => (DAILY_REASONS.includes(reason) ? FLOOR.daily : FLOOR.other);

const PLACEHOLDER = /\{([a-z]+)\}/g;
export const placeholdersOf = (text) => [...String(text).matchAll(PLACEHOLDER)].map((m) => m[1]).sort();

export class TutorLineError extends Error {
  constructor(message) {
    super(message);
    this.name = 'TutorLineError';
  }
}

export function loadTutorLines(file = TUTOR_LINES_PATH) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

let cached = null;
const defaultTable = () => (cached ??= loadTutorLines());

const own = (o, k) => (o != null && typeof o === 'object' && typeof k === 'string' && Object.hasOwn(o, k) ? o[k] : undefined);

// 근거 칸을 한 번에 끼운다. 값 안의 「{…}」는 다시 풀지 않는다.
export function fillSlots(text, slots, reason) {
  return text.replace(PLACEHOLDER, (_, key) => {
    const value = own(slots, key);
    if (typeof value !== 'string' || !value.trim())
      throw new TutorLineError(`${reason}: 근거 칸 「${key}」가 비었다`);
    return value.trim();
  });
}

// { reason, lang, tutor, used, slots } → { id, text }
//   used: 이 손님에게 이미 보인 줄 id의 배열(보인 차례대로). 다른 까닭 · 튜터의 id와 표에 없는 id는 건너뛴다.
export function pickTutorLine({ reason, lang, tutor, used = [], slots = {} } = {}, table = defaultTable()) {
  if (!REASONS.includes(reason)) throw new TutorLineError(`없는 까닭: ${String(reason)}`);
  if (!LANGS.includes(lang)) throw new TutorLineError(`없는 화면 언어: ${String(lang)}`);
  if (!TUTORS.includes(tutor)) throw new TutorLineError(`없는 튜터: ${String(tutor)}`);
  if (used == null) used = [];
  if (!Array.isArray(used)) throw new TutorLineError('이미 쓴 줄 기록은 배열이어야 한다');
  const cell = own(own(own(table, 'lines'), reason), tutor);
  if (!Array.isArray(cell) || !cell.length) throw new TutorLineError(`빈 칸: ${reason} · ${tutor}`);
  const need = own(own(own(table, 'reasons'), reason), 'slots') ?? [];
  for (const key of need) {
    const value = own(slots, key);
    if (typeof value !== 'string' || !value.trim()) throw new TutorLineError(`${reason}: 근거 칸 「${key}」가 비었다`);
  }
  const ids = cell.map((l) => l.id);
  const idSet = new Set(ids);
  let seen = new Set();
  for (const id of used) {
    if (!idSet.has(id)) continue;
    seen.add(id);
    if (seen.size === ids.length) seen = new Set();
  }
  const line = cell.find((l) => !seen.has(l.id));
  const text = own(line, lang);
  if (typeof text !== 'string' || !text.trim()) throw new TutorLineError(`빈 칸: ${reason} · ${tutor} · ${lang} (${line.id})`);
  return { id: line.id, text: fillSlots(text, slots, reason) };
}

// 말투의 거울 검사(영어 · 몽골어). 한국어 원문은 tools/혼잣말검사.js가 직접 본다.
//   까몽은 자기를 말한다: 영어 I · me · my · dragon, 몽골어 би · миний · над · намайг · луу로 시작하는 낱말.
//   마린은 보고한다: 물음표 · 느낌표 · 물결 0.
const KKAMONG_SELF = {
  en: /\b(?:I|I’m|I’ll|I’ve|I’d|me|Me|my|My|myself|dragon|dragons|Dragon|Dragons)\b/,
  mn: /(?:^|[^\p{L}])(?:би|миний|над|намайг|луу)/iu,
};
// 칭찬 과잉 · 재촉 · 끊긴 기록 · 밀린 개수. 숫자는 어느 언어에도 두지 않는다(혼잣말검사 ③과 같다).
const BANNED = {
  ko: /[0-9]|연속|밀린|밀렸|쌓인|서둘|빨리|어서 해|최고야|천재야|완벽해|대단해|굉장해|끊겼|끊어졌/,
  en: /[0-9]|streak|in a row|backlog|overdue|pile|hurry|quick|amazing|awesome|genius|perfect|incredible|brilliant|you missed \w+ days/i,
  mn: /[0-9]|дараалан|хуримтлагдсан|хоцорсон|яар|хурдан|гайхалтай|төгс|суут|тасарсан/i,
};
const EMOJI = /[\u{1F000}-\u{1FAFF}☀-➿]/u;

export function validateTutorLines(table) {
  const errors = [];
  if (own(table, 'schema') !== SCHEMA) errors.push(`schema가 ${SCHEMA}가 아니다`);
  const reasons = own(table, 'reasons') ?? {};
  const lines = own(table, 'lines') ?? {};
  for (const r of Object.keys(lines)) if (!REASONS.includes(r)) errors.push(`표에 모르는 까닭 ${r}`);
  const allIds = new Set();
  for (const reason of REASONS) {
    const meta = own(reasons, reason);
    if (!meta) { errors.push(`${reason}: reasons 칸이 없다`); continue; }
    const want = [...(meta.slots ?? [])].sort();
    for (const tutor of TUTORS) {
      const cell = own(own(lines, reason), tutor);
      if (!Array.isArray(cell)) { errors.push(`${reason} · ${tutor}: 칸이 없다`); continue; }
      for (const lang of [SOURCE_LANG, ...LANGS]) {
        const filled = cell.filter((l) => typeof own(l, lang) === 'string' && own(l, lang).trim()).length;
        if (filled < floorOf(reason))
          errors.push(`${reason} · ${tutor} · ${lang}: ${filled}줄, 바닥 ${floorOf(reason)}줄보다 적다`);
      }
      for (const l of cell) {
        const tag = `${reason} · ${tutor} · ${l?.id}`;
        if (!l?.id || allIds.has(l.id)) errors.push(`${tag}: id가 없거나 겹친다`);
        allIds.add(l?.id);
        for (const lang of [SOURCE_LANG, ...LANGS]) {
          const t = own(l, lang);
          if (typeof t !== 'string' || !t.trim()) { errors.push(`${tag} · ${lang}: 줄이 비었다`); continue; }
          const got = placeholdersOf(t);
          if (got.join() !== want.join()) errors.push(`${tag} · ${lang}: 근거 자리 ${JSON.stringify(got)}가 ${JSON.stringify(want)}와 다르다`);
          if (BANNED[lang].test(t)) errors.push(`${tag} · ${lang}: 쓰지 않는 말(숫자 · 재촉 · 칭찬 과잉 · 끊긴 기록 · 밀린 개수) 「${t}」`);
          if (EMOJI.test(t)) errors.push(`${tag} · ${lang}: 이모지 「${t}」`);
          if (lang === SOURCE_LANG) continue;
          if (tutor === 'marin' && /[!?~]/.test(t)) errors.push(`${tag} · ${lang}: 마린은 물음표 · 느낌표 없이 보고한다 「${t}」`);
          if (tutor === 'kkamong' && !KKAMONG_SELF[lang].test(t)) errors.push(`${tag} · ${lang}: 까몽은 자기를 말한다 「${t}」`);
          if (/[가-힣]/.test(t.replace(PLACEHOLDER, '').replace(/몽글|까몽/g, ''))) errors.push(`${tag} · ${lang}: 화면 언어 줄에 한글이 섞였다 「${t}」`);
        }
      }
    }
  }
  return errors;
}

// 혼잣말검사(tools/혼잣말검사.js)의 정본 꼴로 한국어 원문을 옮긴다. sample은 근거 칸에 끼울 보기 값.
const CHARACTER = { kkamong: '까몽', marin: '마린' };
export function toMonologueRows(table, sample = { name: '가방' }) {
  const rows = [];
  for (const reason of REASONS) {
    const meta = table.reasons[reason];
    for (const tutor of TUTORS)
      for (const l of table.lines[reason]?.[tutor] ?? [])
        rows.push({ id: `튜터.${l.id}`, 캐릭터: CHARACTER[tutor], 자리: meta.place, 소재: ['공부'], 급수: 1, 갈래: '긴', 문구: fillSlots(l.ko, sample, reason) });
  }
  return rows;
}
