// 로봇 둘. 손은 똑같이 정확하다. 아는 로봇은 들은 대로 넣고, 모르는 로봇은 무엇을 얼마나 넣을지를 아무렇게나 고른다.
import { ITEMS } from './words.mjs';
import { Night } from './night.mjs';

export const rng = (seed) => { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };
const need = (w, rnd) => w.n ?? (w.amt === 'many' ? ITEMS[w.item].many + Math.floor(rnd() * 2) : w.amt === 'few' ? 1 : w.amt === 'none' ? 0 : 2);

/** knows가 참이면 말을 아는 로봇. shelf는 그날 열린 통이다 */
export function play(orders, { knows, seed = 1, shelf = Object.keys(ITEMS), deck = null, limit = 900 }) {
  const rnd = rng(seed); let plan = [], last = 0, end = null; const heard = [];
  let apart = false, told = 0, light = 9e9;
  // 들은 만큼이 되게 맞춘다. 「두 개 말고 네 개」처럼 바뀌면 이미 넣은 것을 빼고 셈한다
  const aim = (item, k) => { plan = plan.filter((p) => p[0] !== item); const d = k - night.count(item); if (d) plan.push([item, d]); };
  const night = new Night({ orders, deck, hints: false, emit: (type, d) => {
    if (type === 'end') end = d;
    if (type === 'arrive') { light = 9e9; plan = []; heard.length = 0; apart = knows ? d.order.want.some((w) => w.amt === 'apart') : rnd() < 0.5; }
    if (type === 'say') {
      const g = night.g; if (d.fire) { light = night.t + 0.5; return; }
      if (d.ask?.length && !d.again) {
        for (const i of d.ask) { const w = g.now.want[i]; if (w?.item === 'soup') continue;
          if (knows) { if (w) aim(w.item, need(w, rnd)); else { const k = g.order.free === true ? 2 : g.order.free; aim('tteok', Math.ceil(k / 2)); aim('eomuk', Math.floor(k / 2)); } }
          // 모르는 로봇도 손님이 무언가 바란다는 것과, 통에서 집어 넣는다는 것까지는 안다
          else { const item = shelf[Math.floor(rnd() * shelf.length)], k = ITEMS[item]; plan.push([item, 1 + Math.floor(rnd() * (k.many + 1))]); } }
      } else if (d.fix) plan.push(knows ? [d.fix, Number(/-(\d)$/.exec(d.line)?.[1] ?? 0) || (d.fix === 'any' ? 0 : 3)] : [shelf[Math.floor(rnd() * shelf.length)], 1 + Math.floor(rnd() * 3)]);
      if (d.fix === 'any') plan.push(['tteok', 2]);
    }
  } });
  night.open();
  for (let i = 0; i < limit * 20 && !night.over; i++) {
    night.tick(0.05); const g = night.g; if (!g) continue; if (g.talk > 0) told = night.t; if (g.phase === 'thirst') { night.water(); continue; } if (g.phase === 'ring') { night.pick(); continue; }
    if (night.t - last < 0.3) continue;
    if (plan.length) { const p = plan[0]; last = night.t; if (p[1] > 0) { if (!night.add(p[0])) p[1] = 1; p[1]--; } else if (p[1] < 0) { night.take(p[0]); p[1]++; } if (!p[1]) plan.shift(); }
    // 넣을 것을 다 넣고 손님의 말이 끝나면 불을 켠다
    else if (!night.fire && g.talk <= 0 && (night.t > light || ((g.phase === 'cook' || g.phase === 'fix') && g.idle > 0.7 && Object.values(night.pot).some((n) => n > 0)))) { last = night.t; night.knob(true); }
    else if (g.talk <= 0 && g.idle > 0.7 && night.ready()) { if (apart && !g.bowl.soup) night.soup(); night.serve(); }
    else if (g.talk <= 0 && g.idle > 6 && night.t - told > 4) { last = night.t; night.add(shelf[Math.floor(rnd() * shelf.length)]); }
  }
  return { score: night.scores.reduce((a, b) => a + b, 0) / Math.max(1, night.scores.length), clean: night.scores.filter((x) => x === 1).length, seconds: night.t, end, over: night.over, scores: night.scores };
}
