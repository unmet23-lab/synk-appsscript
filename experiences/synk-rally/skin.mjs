// 옷 한 벌: SYNK HANGUL 365의 펠트 서울. 게임(game.mjs)은 길과 시간과 손만 맡고, 무엇을 보이고 무엇을 말할지는 옷이 정한다.
// SYNK LEVEL의 옷(level/skin.mjs)도 같은 이름의 문을 갖는다.
import { buildLap, clamp } from './road.mjs';
import { plan } from './calls.mjs';
import { WORDS, dictionary } from './words.mjs';
import { taker, wordAt } from './say.mjs';
import { CREW, rivals } from './rivals.mjs';

export { hud } from './hud.mjs';
export { stage } from './view/stage.mjs';
export { art, faces, lend, style } from './view/art.mjs';
export { load, sound } from './sound.mjs';
export { ending } from './end.mjs';
export { coach } from './coach.mjs';
export { HAND } from './sim.mjs';
export { dictionary, taker, CREW };

export const FACE = '"SUIT Rally"';
const WAY = (p) => (p.kind === 'turn' || p.kind === 'fork' ? (p.dir < 0 ? 'L' : 'R') : p.kind), POSE = { L: 'left', R: 'right', slow: 'slow', fast: 'fast' };

/** 오늘 밤의 길 */
export const road = (deck, { seed, rung }) => Object.assign(buildLap(plan({ seed, rung, weak: (deck?.items ?? []).filter((i) => deck.weak?.includes(i.id)).map((i) => i.ko) })), { seed, rung });
/** 이 자리의 말이 녹음의 어느 때에 들리는가. 고른 녹음과 그 길이도 적어 둔다 */
export function heard(D, take, call, part, g) { const line = D?.vm[(g.talk.take ??= take(g, call))]; g.talk.long = line?.d; return wordAt(line, call, part); }
/** 함께 달리는 친구들. 같은 길을 다시 달리면 지난번의 내가 종이등으로 함께 달린다 */
export function crew(lap, g, keep) { const again = keep.ghost?.length && keep.time && keep.at === lap.id && keep.seed === lap.seed && keep.rung === lap.rung; return rivals(lap, { at: g.s, mean: keep.mean ? clamp(keep.mean, 25, 38) : 31, learn: !keep.mean, ghost: again ? keep.ghost : null }); }
/** 온 동네에 불을 켰으면 다음 밤으로 넘어간다 */
export const onward = (keep) => { keep.seed += 1; keep.rung = Math.min(2, keep.rung + 1); };
export const items = (log, dict) => log.map((q) => ({ id: dict.item(WORDS[q.key].ko)?.id, right: q.right, first: q.first, how: q.how, ...(q.ms ? { ms: q.ms } : {}) })).filter((q) => q.id);

/** 앱에서 이미 배운 말인가. 이런 말은 뜻부터 보이지 않고 먼저 들려준다 */
export const taught = (deck, dict) => { const ids = new Set(deck?.known ?? []); return (key) => ids.has(dict.item(WORDS[key].ko)?.id); };

/** 도움과 화면을 잇는다. 한 장마다 불러, 무대가 알아야 할 것(길잡이의 몸짓, 하늘에 글이 떠 있는가)을 돌려준다 */
export function prompter({ hud: H, dict }) {
  const hands = new Set(); let dimmed = 0, praised = 0;
  return {
    deal() { dimmed = praised = 0; },
    step({ coach: C, now: c, g, bag, T }) {
      let pose = 'sit';
      if (C.left) { H.word(C.left.keys.map((k) => ({ key: k, mean: dict.mean(k) })), T, { arrow: WAY(C.left.part), dim: true }); dimmed = T + 2.1; }          // 놓친 자리: 길이 휘는 바로 그때 말과 뜻을 함께 보인다
      if (c?.show && !c.done) { H.word(c.keys.map((k) => ({ key: k, mean: c.asked || (c.mean && c.lv[k] === c.top) ? dict.mean(k) : '' })), T, { arrow: c.arrow || c.asked ? WAY(c.part) : null }); dimmed = 0; }
      else if (c?.done) { if (!c.gone) { c.gone = T; H.fly(WAY(c.part), T); hands.add(WAY(c.part)); dimmed = 0; } } else if (dimmed ? T > dimmed : H.showing) { H.hide(T); dimmed = 0; }
      H.guide(c && !c.done && ((c.how && c.told) || (c.show && c.top === 2 && !hands.has(WAY(c.part)))) ? WAY(c.part) : null, T); if (c && !c.done && (c.arrow || c.asked)) pose = POSE[WAY(c.part)]; else if (c?.done && T - c.gone < 0.55) pose = POSE[WAY(c.part)]; else if (T < praised) pose = 'fast';
      for (const e of bag) if (e.type === 'kept' && e.level > 0.99 && g.streak % 4 === 0) praised = T + 0.8;
      return { pose, said: H.showing };
    },
  };
}
