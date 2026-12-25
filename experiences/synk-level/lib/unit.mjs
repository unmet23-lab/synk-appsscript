// 단원 하나(한 주, 여섯 날)에서 공부 스물넷의 차례와 되살리기 스물네 물음을 고른다(순수 셈).
// 내용의 꼴은 content/단원_작성기준.md에 적혀 있고, 지킨 것인지는 tools/check-unit.mjs가 본다.
//   하루는 공부 넷이다: recall 되살리기, learn 새로 배우기, take 읽고 듣기, make 쓰고 말하기
import { weekday } from './plan.mjs';

export const PARTS = Object.freeze(['recall', 'learn', 'take', 'make']);
export const BLOCKS = 24, RECALL = 24, DAYS = 6;
export const blockId = (unit, n) => `${unit}-${String(n).padStart(2, '0')}`;
export function placeOf(id) {
  const n = Number(id.slice(4));
  return { unit: id.slice(0, 3), n, day: Math.ceil(n / 4), part: PARTS[(n - 1) % 4] };
}

/** 열린 단원(차례대로 'u13', 'u14')에서 아직 안 끝낸 공부 */
export function leftOf(units, done) {
  const has = new Set(done);
  return units.flatMap((u) => Array.from({ length: BLOCKS }, (_, i) => blockId(u, i + 1))).filter((id) => !has.has(id));
}

/**
 * 오늘의 칸. blocks는 고른 하루 분량, day는 { on: 날짜, left: 그날 처음 연 때 남아 있던 공부의 수 }다.
 * 남은 것이 하루 분량보다 적은 날에는 남은 수만큼만 칸을 둔다. 답의 day는 그대로 기록에 남긴다. did는 오늘 끝낸 공부의 수다.
 * 일요일은 쉬는 날(rest)이라 칸이 없다. 하루 분량을 일요일을 빼고 나눴기 때문이다. 일요일에 처음 온 사람에게는 보통 날과 같다.
 */
export function todayOf({ units, done, blocks, day, now }) {
  const left = leftOf(units, done);
  const from = day?.on === now && day.left >= left.length ? day : { on: now, left: left.length };
  const did = from.left - left.length, rest = weekday(now) === 0 && units.length * BLOCKS - left.length > did;
  const cells = rest ? 0 : Math.min(blocks, from.left), filled = Math.min(cells, did);
  return { day: from, cells, filled, did, rest, next: left[0] ?? null, over: filled >= cells };
}

const naturally = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
/** 되살리기를 하는 차례(단원의 차례, 날)마다 무엇을 물을지 처음부터 짚어 온다. 그래서 끝낸 공부의 모음만 있으면 어느 기기에서나 같은 물음이 나온다 */
function walk(units, unit, day, onlyUnit) {
  const last = new Map(), known = []; // 물음 → 마지막으로 물은 차례, 지금까지 배운 항목의 물음
  let turn = 0;
  for (const u of units) {
    const fill = [...(u.fill ?? [])];
    for (let d = 1; d <= DAYS; d += 1) {
      turn += 1;
      const fresh = d === 1 ? [] : u.items.filter((x) => x.day === d - 1).flatMap((x) => u.recall.filter((q) => q.item === x.id));
      const mine = new Set(u.recall.map((q) => q.id));
      const old = known.filter((q) => !(onlyUnit && u.unit === unit && d === day) || mine.has(q.id))
        .sort((a, b) => (last.get(a.id) ?? 0) - (last.get(b.id) ?? 0) || a.step - b.step || naturally(a.id, b.id));
      const picks = [...fresh, ...fill.splice(0, Math.max(0, RECALL - fresh.length)), ...old].slice(0, RECALL);
      for (const q of picks) last.set(q.id, turn);
      known.push(...fresh);
      if (u.unit === unit && d === day) return { picks, known };
    }
  }
  return { picks: [], known };
}

const wordOf = (q) => q.item ?? q.id;
/** 같은 낱말의 물음 사이에 다른 물음을 둘 이상 끼운다. 나란히 서면 앞의 풀이가 뒤의 답을 알려 준다. 차례는 되도록 그대로 둔다 */
export function apart(list) {
  const rest = [...list], out = [];
  while (rest.length) {
    const near = out.slice(-2).map(wordOf), at = rest.findIndex((q) => !near.includes(wordOf(q)));
    out.push(...rest.splice(Math.max(at, 0), 1));
  }
  return out;
}
/**
 * 되살리기 스물네 물음. units는 과정의 첫 단원부터 이 단원까지의 내용, missed는 틀린 채로 남은 물음의 id다.
 * 틀린 것이 맨 앞에 서고, 모자란 만큼 새로 배운 것과 본 지 오래된 것으로 채운다. 여섯째 날은 이 단원에서 틀린 것부터 이 단원의 물음으로만 채운다.
 * 틀린 것끼리도 나머지끼리도 쉬운 꼴(뜻)부터 어려운 꼴(쓰기)로 늘어놓고, 같은 낱말의 물음은 서로 떼어 놓는다.
 */
export function recallOf(units, id, missed = []) {
  const { unit, day, part } = placeOf(id);
  if (part !== 'recall') return [];
  const { picks, known } = walk(units, unit, day, day === DAYS);
  const wrong = new Set(missed), inUnit = (q) => day !== DAYS || q.id.startsWith(`${unit}-`);
  const first = [...known, ...units.flatMap((u) => u.fill ?? [])].filter((q) => wrong.has(q.id) && inUnit(q)).slice(0, RECALL);
  const taken = new Set(first.map((q) => q.id)), easy = (list) => list.map((q, i) => [q, i]).sort(([a, i], [b, j]) => a.step - b.step || i - j).map(([q]) => q);
  return apart([...easy(first), ...easy(picks.filter((q) => !taken.has(q.id)).slice(0, RECALL - first.length))]);
}

/** 넣은 글이 답과 같은지. 띄어쓰기와 끝의 문장 부호는 보지 않는다 */
export const plain = (text) => String(text ?? '').normalize('NFC').replace(/[\s.,!?~'"“”‘’「」]/g, '');
export const accepts = (question, text) => question.accept.some((a) => plain(a) === plain(text));
