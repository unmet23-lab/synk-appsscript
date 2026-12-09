// 미리 서울 튜터 문장 표(tutor/lines.json)에서 줄 하나를 고르는 길 (2026-12-08, 12-10에 화면이 함께 쓰도록 나눔)
//
// 브라우저에서도 돌도록 node: 모듈을 가져오지 않는다. 표를 읽고 검사하는 것은 tutor-lines.mjs에 있다.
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
export function pickTutorLine({ reason, lang, tutor, used = [], slots = {} } = {}, table) {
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

// 이미 보인 줄을 그 번호로 다시 찾는다(같은 날 같은 자리에서는 같은 말을 보인다). 없으면 null.
export function tutorLineById(id, { reason, lang, tutor, slots = {} }, table) {
  const line = (own(own(own(table, 'lines'), reason), tutor) ?? []).find((l) => l.id === id);
  const text = own(line, lang);
  return typeof text === 'string' && text.trim() ? { id, text: fillSlots(text, slots, reason) } : null;
}
