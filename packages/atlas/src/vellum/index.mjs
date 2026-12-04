// Vellum 문장 표(설계 §7 「문장 표 한 곳」 · 단계 4 계획 §4). 이유 { code, slots }를 화면 언어 · 눈높이 · 말하는 사람에 맞는 문장으로 그린다.
//   표: 종류(code) → 화면 언어 → 눈높이 → 말하는 사람 → 문장 틀들. 실행 중에 모델을 부르지 않는다 — 문장은 미리 쓰고 빈칸만 끼운다.
//   물러서기: 말하는 사람 → default, 눈높이 → 같은 언어의 standard. **언어는 물러서지 않는다** — 그 언어 줄이 없으면 null
//            (제품은 이유 줄을 비운다. 한국어를 못 읽는 사람에게 한국어 문장을 보이지 않는다).
//   이름: 문장이 가리키는 단위 · 능력 · 주제의 화면 이름은 제품이 label(id)로 준다. 이름이 있어야 하는 문장에 이름이 없으면 null.
//   고르기: 틀이 여럿이면 (날짜 열쇠, 가리키는 id)로 정한다 — 같은 날 같은 것에는 같은 말, 기기 언어 · 시각 순서를 타지 않는다.
import { EN } from './en.mjs';
import { josa } from './josa.mjs';
import { KO } from './ko.mjs';
import { MN } from './mn.mjs';
import { DESCRIBE_SLOTS, describeSlots, SCENE_SLOTS, sceneSlots } from './slots.mjs';

export const LANGS = Object.freeze(['ko', 'en', 'mn']);
export const LEVELS = Object.freeze(['word', 'easy', 'standard']);
// fan은 서울행 「내 팬」의 팬 한마디다(팬설계.md §12-2). 그 줄은 장면 사실(scene.*)에만 있고, 다른 종류는 default로 물러선다.
export const SPEAKERS = Object.freeze(['default', 'marin', 'kkamong', 'mongle', 'fan']);

// 언어마다 줄 묶음. 영어 · 몽골어는 그 화면이 열릴 때 세 겹 대조를 거쳐 들어온다(단계 4 계획 §4) — 영어는 WORLD 짧은 연습(4-1)의 종류부터.
const TABLE = Object.freeze({ ko: KO, en: EN, mn: MN });
// 표의 제 열쇠만 읽는다 — 상속한 열쇠(constructor · toString …)로 함수 · 접근자를 건드려 던지지 않게(카본 끝 판 둘째 G1).
const own = (object, key) =>
  object != null && typeof key === 'string' && Object.hasOwn(object, key) ? object[key] : undefined;

// 문장에 드는 수 칸과 그 하한 — 정수가 그 하한 이상일 때만 짓는다. 없거나 음수 · 정수가 아니면 null(날 수가 빠져 「오늘」로 읽히거나
// 「undefined번」 · 「-1일」이 박히던 것, 카본 끝 판 둘째 G2). 고르기(reason/index.mjs)는 늘 채워 내므로 바뀌는 것은 꼴이 깨진 이유뿐이다.
const COUNTS = Object.freeze({
  'unit.shaky': Object.freeze({ days: 0, reviews: 1, misses: 1 }),
  'unit.due': Object.freeze({ days: 0 }),
  'skill.up': Object.freeze({ streak: 1 }),
  'pace.breather': Object.freeze({ misses: 1 }),
  // 30일째 문장은 말하는 조건의 하한 아래면 짓지 않는다 — memory/lookback.mjs의 MONTH_FLOOR와 같다(시험이 맞댄다, 단계 4 §21-7).
  'progress.month': Object.freeze({ misses: 2, reviews: 3 }),
});
// 설명 문장(점검 칸의 쓰기 · 말하기 — 4-4d)의 칸은 slots.mjs 표 한 곳이 정한다(열거값 · 정수 하한 · 상한). 두뇌가 같은 표로 먼저 거르고,
// 여기서 한 번 더 본다 — 표에 맞지 않는 칸이면 문장을 짓지 않는다(null). 그 코드들의 하한은 COUNTS가 아니라 그 표에 있다.
// 1 · 7 · 30일 확인 칸(unit.due의 check · since — reason/index.mjs dueReason): 확인의 날은 셋 가운데 하나이고, 혼자 맞힌 지 하루 이상이다.
const CHECK_STEPS = new Set([1, 7, 30]);
const checked = slots =>
  slots?.check == null ||
  (CHECK_STEPS.has(slots.check) && Number.isInteger(slots.since) && slots.since >= 1);
const counted = why => {
  if (why.code === 'unit.due' && !checked(why.slots)) return false;
  if (Object.hasOwn(DESCRIBE_SLOTS, why.code))
    return describeSlots(why.code, why.slots ?? {}) !== null;
  // 장면 사실(scene.*)도 같은 꼴의 표(slots.mjs SCENE_SLOTS)로 본다 — 줄 수가 0 · 음수 · 글자이거나, 모르는 단계 · 상태, 빠지거나 더한 칸이면 짓지 않는다.
  if (Object.hasOwn(SCENE_SLOTS, why.code)) return sceneSlots(why.code, why.slots ?? {}) !== null;
  const need = own(COUNTS, why.code);
  if (!need) return true;
  return Object.entries(need).every(
    ([slot, min]) => Number.isInteger(why.slots?.[slot]) && why.slots[slot] >= min,
  );
};

// 문장이 가리키는 것의 id가 든 근거 칸.
const SUBJECT_SLOT = Object.freeze({
  'skill.up': 'skill',
  'skill.ease': 'skill',
  'goal.match': 'topic',
  'host.homework': 'skill',
});
// 말하지 않는 종류 — 이유 종류이지만 문장이 없다(제품 순서 문항, 코치 fields.mjs). 모든 종류가 문장이 되는지 보는 시험은 이것을 뺀다(설계 검토 H17).
export const SILENT_CODES = Object.freeze(['host.order']);
// 가리키는 것이 없는 종류 — 말하지 않는 종류도 든다(빠지면 기본 칸 unit으로 가 이름을 가리킨다 — 카본 엔진급 끝 판 C1).
const NAMELESS = new Set([
  'idle',
  'goal.linked',
  'day.capped',
  'pace.stubborn',
  'host.resume',
  'host.prerequisite',
  'host.form',
  'host.recheck',
  'host.start',
  'host.next',
  'host.writing',
  'host.writing.start',
  'host.speaking',
  'host.speaking.again',
  'scene.lines',
  'scene.step',
  ...SILENT_CODES,
]);
// 이름이 없어도 되는 종류 — 이름(단위)을 모르면 이름 없는 틀로 짓는다(생활 단위가 없는 복습 · 이름이 실리지 않은 단위, §20-6의 5).
const NAME_OPTIONAL = new Set(['host.missed', 'host.bridge']);

// 이름 없는 종류 · 빈 이유에는 가리키는 것이 없다(null) — 슬롯 열쇠는 표의 제 열쇠만(카본 끝 판 C2).
export const subjectOf = why => {
  if (!why?.code || NAMELESS.has(why.code)) return null;
  const slot = Object.hasOwn(SUBJECT_SLOT, why.code) ? SUBJECT_SLOT[why.code] : 'unit';
  return why.slots?.[slot] ?? null;
};

const hash = text => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};

// 물러서기 차례: 그 눈높이의 그 말하는 사람 → 그 눈높이의 default → standard의 그 말하는 사람 → standard의 default. 빈 목록도 없는 것으로
// 본다 — 한 눈높이에 다른 말하는 사람 줄만 있어도 standard로 물러선다(카본 끝 판 C1). 언어는 물러서지 않는다.
function templatesOf(code, { lang, level, speaker }) {
  const row = own(own(TABLE, lang), code);
  if (!row) return null;
  const at = own(row, level);
  const standard = own(row, 'standard');
  const tries = [
    own(at, speaker),
    own(at, 'default'),
    own(standard, speaker),
    own(standard, 'default'),
  ];
  return tries.find(list => Array.isArray(list) && list.length) ?? null;
}

function nameOf(why, label) {
  if (NAMELESS.has(why.code)) return '';
  const missing = NAME_OPTIONAL.has(why.code) ? '' : null;
  const id = subjectOf(why);
  if (id == null) return missing;
  const name = label(id);
  return typeof name === 'string' && name.trim() ? name.trim() : missing;
}

// why = { code, slots, tail? } → 문장 | null. tail은 이유 뒤에 붙는 꼬리 문장의 이유다(고른 목표와 이어짐 — select/plan.mjs). 꼬리는
// 이유 문장이 선 때만 붙고, 꼬리를 짓지 못하면 이유 문장만 낸다(꼬리 때문에 이유 줄이 비지 않는다).
export function render(why, options = {}) {
  const line = renderOne(why, options);
  if (line == null || !why.tail?.code) return line;
  const tail = renderOne(why.tail, options);
  return tail ? `${line} ${tail}` : line;
}

function renderOne(
  why,
  { lang = 'ko', level = 'standard', speaker = 'default', label = id => id, day = 0 } = {},
) {
  if (!why?.code) return null;
  if (!counted(why)) return null;
  const list = templatesOf(why.code, { lang, level, speaker });
  if (!list) return null;
  const name = nameOf(why, label);
  if (name === null) return null;
  const pick = list.length === 1 ? 0 : hash(`${day}|${subjectOf(why) ?? ''}`) % list.length;
  return list[pick](why.slots ?? {}, name, josa);
}
