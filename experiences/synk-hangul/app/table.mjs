// 손이 닿는 자리를 그린다: 바지랑대, 자수틀, 실땀 자리, 빨랫줄과 집게, 양모 글자.
import { clamp, mix, smooth } from './motion.mjs';
import { isFlat, isVowel } from './hangul.mjs';
import { seatAt, GLYPH as NAME } from './letters.mjs';
import { lit } from './stage.mjs';

const ROPE = [0.62, 0.50, 0.34], LINEN = [1.55, 1.08, 0.60], WARM = [1.05, 1.0, 0.93];          // 쪽빛 천은 조금 재우고, 글자는 조금 데운다

export function drawTable(gl, view, v, art, L, stage, t) {
  const { hoop } = L, { D } = hoop, set = art.sets, hy = hoop.y + hoop.dip.x * 0.02 * D, turn = hoop.turn.x, screw = hoop.screw ?? 0;
  const one = (name, q, light, o) => { const s = set[name]; if (s) gl.sprite(view, s, s.f[0], q, light, o); };
  gl.dot(view, hoop.x, hy - D * 0.05, D * 0.66, D * 0.62, [0, 0, 0], 0.72, 0.8, 0);                       // 틀이 돌바닥에 드리운 그늘
  one('pole', { x: hoop.x, y: hy, sx: D * 1.05, sy: D * (v.side ? 0.9 : 1.25) }, stage.tableLight(0, 0.62));
  // 줄은 글자 뒤로 지나간다
  for (const q of L.lines) { gl.rope(view, q.pts.map(([x, y]) => [x + 0.004, y - 0.022]), 0.012, [0, 0, 0], lit(0, []), 0, 0.28); gl.rope(view, q.pts, 0.0085, ROPE, stage.tableLight(0), 52); }

  // 천이 울리는 물결은 앉은 자리에서 번진다
  const w = hoop.wave, amp = 0.014 * w.k * Math.exp(-w.t * 5.2), c = Math.cos(-screw), s = Math.sin(-screw), wave = [amp, 27, w.t * 46, 3.4, w.x * c - w.y * s, w.x * s + w.y * c];
  one('hoop', { x: hoop.x, y: hy, sx: D, sy: D, turn: turn + screw, wave }, stage.tableLight(turn + screw), { tint: LINEN });

  // 빈자리는 글자 모양 그대로의 실땀
  const vowel = L.slots.v?.ch ?? (L.held && isVowel(L.held.ch) && L.held.pull > 0.02 ? L.held.ch : L.want.find((q) => q.slot === 'v')?.ch), tall = vowel && !isFlat(vowel);
  const outline = (slot, ch, a, hot) => {
    const [x, y] = seatAt(slot, ch, slot === 'v' ? ch : vowel), p = L.global(x, y), base = stage.tableLight(turn, 1.25), k = hot;
    one((slot === 'a' && tall ? 'sl_' : 's_') + NAME[ch], { x: p[0], y: p[1], sx: D, sy: D, turn }, base, { alpha: a, flash: [k * 1.3, k * 1.05, k * 0.7] });
  };
  const drag = L.held && L.held.pull > 0.02 ? L.held : null, first = ['a', 'v', 'b'].find((q) => !L.slots[q] && L.want.some((o) => o.slot === q));
  for (const { slot, ch } of L.want) if (!L.slots[slot] && !(drag && drag.over === slot)) outline(slot, ch, 0.86, slot === first ? 0.24 + 0.22 * Math.sin(t * 3.1) : 0);
  if (drag) outline(drag.over, drag.ch, clamp(0.25 + drag.pull * 1.6), drag.pull * 0.9);

  // 글자
  const paint = (l) => {
    const seated = l.state === 'seat' && l.land, low = seated && l.slot === 'a' && tall && set['l_' + NAME[l.art]], name = (low ? 'l_' : 'j_') + NAME[l.art], k = D * l.s.x, q = clamp(l.q.x * 0.020, -0.24, 0.24), fade = l.born > 0 ? 0 : 1;
    const shake = L.loose && L.loose === l.slot && seated ? [Math.sin(t * 31) * 0.0030 * D, Math.abs(Math.sin(t * 7.3)) * 0.006 * D, Math.sin(t * 27) * 0.035] : [0, 0, 0];
    const at = { x: l.at[0] + shake[0], y: l.at[1] + shake[1], sx: k * (low ? 1 : l.sx.x) * (1 + q), sy: k * (low ? 1 : l.sy.x) * (1 + q * (seated ? 1 : -0.7)), turn: l.turn + shake[2] };
    const up = l.state === 'held' ? 1 : l.state === 'seat' && !l.land ? 0.4 : l.state === 'home' ? 0.6 : 0, on = L.lines[l.line] && l.state === 'line';
    if (fade && !on) one(name, { ...at, x: at.x + D * mix(0.006, 0.030, up), y: at.y - D * mix(0.012, 0.075, up) }, lit(0, []), { blur: mix(1.0, 2.9, up), tint: [0, 0, 0], alpha: mix(0.62, 0.40, up) });
    one(name, at, stage.tableLight(at.turn, seated ? 1.24 : 1.14), { alpha: fade, tint: l.state === 'line' ? WARM.map((c) => c * l.lit.x) : WARM, flash: l.glow > 0 ? [l.glow * 1.5, l.glow * 0.62, l.glow * 0.16] : undefined });
  };
  const order = { seat: 0, line: 1, home: 2, held: 3 }, all = [...L.list].sort((a, b) => order[a.state] - order[b.state]);
  for (const l of all) {
    if (l.state === 'line' || (l.state === 'home' && !l.twin && l.pegAt)) {
      const p = l.pegAt, open = clamp(l.peg.x - 1, 0, 1);
      if (l.state === 'line') paint(l);
      if (p && l.born <= 0) one('peg', { x: p[0], y: p[1] - 0.014, sx: D * 0.70 * (1 + open * 0.2), sy: D * 0.70, turn: p[2] + (l.state === 'line' ? l.swing * 0.45 : 0) }, stage.tableLight(p[2]));
    }
  }
  // 떼어 간 자리에는 빈 집게가 남는다
  for (const l of all) if ((l.state === 'seat' || l.state === 'held') && !l.away && L.lines[l.line] && !(L.refill && L.list.some((o) => o !== l && o.ch === l.ch && o.state === 'line'))) { const p = L.lines[l.line].at(l.t.x); one('peg', { x: p[0], y: p[1] - 0.012, sx: D * 0.66, sy: D * 0.66, turn: p[2] }, stage.tableLight(p[2])); }
  for (const l of all) if (l.state !== 'line') paint(l);
}
export const smoothIn = smooth;
