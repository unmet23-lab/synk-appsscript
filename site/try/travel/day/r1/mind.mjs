/* 셈하는 심부름꾼, 저장 책, 취향, 날씨. 장면들이 함께 쓰는 것을 여기서 하나씩만 만든다 */
import { Brain } from './core/brain.mjs';
import { open as openKeep } from './core/keep.mjs';
import { open as openTaste, partsOf } from './core/taste.mjs';
import { open as openWeather } from './core/weather.mjs';
import { read as readOld } from './core/legacy.mjs';
import { blank } from './core/engine.mjs';
import { S } from './stage.mjs';
import * as synk from './synk.mjs';

/* 저장이 막힌 창에서는 만지는 것만으로도 오류가 난다 */
const box = name => { try { return globalThis[name]; } catch { return null; } }, store = box('localStorage');
export const brain = new Brain();
export const keep = openKeep({ store, tab: box('sessionStorage') });
export const taste = openTaste({ store });
export const weather = openWeather({ store });

/* 옛 앱에서 기억해 달라고 하신 것은 처음 한 번만 옮긴다. 그 뒤로는 여기서 고치고 지우신 것이 맞다 */
const old = taste.fresh ? readOld({ store }) : null;
if (old) {
  for (const id in old.been) keep.visit(id, old.been[id]);
  for (const group of ['do', 'food', 'sub']) for (const word in old.likes[group]) taste.always(group, word);
  if (old.likes.mood !== null) taste.always('mood', 'quiet');
  for (const word in old.avoid) taste.never(word);
}

/* 이번 하루에서 이분의 취향으로 볼 답. 받은 하루에 담겨 온 답은 보낸 분의 것이라, 여기서 직접 고치신 묶음만 본다 */
const PARTS = { area: ['area'], do: ['do'], food: ['food', 'sub'], mood: ['mood'] };
export function told() {
  if (S.from !== 'link') return S.t;
  const mine = S.own.flatMap(q => PARTS[q] || []), empty = { area: {}, do: {}, food: {}, sub: {}, mood: null };
  return { ...S.t, ...empty, ...Object.fromEntries(mine.map(k => [k, S.t[k]])) };
}

/* 하루를 다 짠 순간에 한 번 부른다. 취향은 여기에 적고, 다른 SYNK 앱도 참고할 것은 함께 쓰는 상자에도 적는다 */
export function learn() {
  const t = told(), words = taste.day(t);
  if (words) synk.made(words, Object.keys(t.area));
}

/* 「내 취향」에서 하신 말씀. 이 앱에 적고, 다른 SYNK 앱도 참고할 상자에 같은 말씀을 잇는다. 넷 다 되돌리는 함수를 돌려준다.
   words는 지우신 낱말이다. 그 낱말이 든 칸은 다시 적어야 전에 한 번 본 것이 다른 앱에서 되살아나지 않는다 */
function tellAll(back, ...words) {
  const gone = words.flatMap(partsOf), send = () => synk.told(taste.said(), gone);
  send();
  return () => { back(); send(); };
}
export const say = {
  always: (group, word, on) => tellAll(taste.always(group, word, on)),
  never: (word, on) => tellAll(taste.never(word, on)),
  forget: (x, given) => tellAll(taste.forget(x, given), x.what),
  clear(given) {
    const back = taste.clear(given);
    synk.wipe(taste.said());
    return () => { back(); synk.told(taste.said()); };
  },
};
synk.told(taste.said());

/* 오늘의 답이 아니라 이분께 늘 맞는 것. 다녀온 곳, 못 드시는 것, 늘 피하시는 것이다 */
const always = () => ({ been: Object.keys(keep.been), avoid: taste.avoid(), hide: taste.hidden() });
/* 새 답지. since는 만든 때다. 그 뒤에 지우신 취향은 답에 남아 있어도 되살리지 않는다 */
export const sheet = (date, from, to) => ({ ...blank(date, from, to), ...always(), since: Date.now() });
/* 늘 맞는 것을 고치시면 지금 답지와 되돌아갈 답지를 모두 고친다. 지금 것만 고치면 「이전」을 누르는 순간 잊는다 */
export function sync() {
  const now = always();
  S.t = { ...S.t, ...now };
  for (const x of [...S.past, S.edit, S.back]) if (x) x.t = { ...x.t, ...now };
}
