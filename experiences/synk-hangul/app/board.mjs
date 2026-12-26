// 천 조각 문장판: 빨랫줄에 걸린 말 조각을 끌어 바꿔 건다. 두 주 뒤의 힘(조사)과 4급의 힘(꼬리)이 함께 쓴다.
import { spring, rope, clamp, mix, smooth } from './motion.mjs';
import { lit } from './stage.mjs';

const ROPE = [0.62, 0.50, 0.34], GAP = 0.055, WARM = [1.10, 1.02, 0.90];

/**
 * rows: 문장 줄 하나와 여분 줄들. 조각은 { set, kind, word } — 같은 kind끼리만 자리를 바꾼다.
 * on: { pick, drop, change(문장 줄), near(조각, 0~1), twang }
 */
export function createBoard({ art, on = {}, most = 1.7 }) {
  const B = { row: [], racks: [], lines: [], held: null, scale: 1, v: null, locked: false, hint: 0 };
  const dims = (t) => { const f = art.sets[t.set]?.f[0]; return f ? [f[5] - f[4] - 0.012, f[7] - f[6] - 0.012] : [0.23, 0.23]; };
  B.tile = (o) => ({ x: spring(0, 5, 0.66), y: spring(0, 6, 0.62), s: spring(1, 8, 0.45), r: spring(0, 4.5, 0.26), q: spring(0, 9, 0.30), k: spring(1, 4, 0.8), glow: 0, line: 0, ...o });
  const all = () => [...B.row, ...B.racks.flat()];
  B.all = all;
  /** 줄마다 조각의 자리를 정한다. glue가 붙은 조각(조사, 꼬리)은 앞말에 딱 붙는다 */
  function lay(now = false) {
    const { v } = B; if (!v) return; const lists = [B.row, ...B.racks];
    lists.forEach((list, i) => {
      const one = list.reduce((p, t, n) => p + dims(t)[0] + (n && !t.glue ? (i ? 0.07 : GAP) : 0), 0), k = Math.min(B.scale * (i ? 0.94 : 1), (v.w - 0.09) / one), wide = one * k, q = B.lines[i]; let x = B.cx - wide / 2;
      list.forEach((t, n) => { const w = dims(t)[0] * k; if (n && !t.glue) x += (i ? 0.07 : GAP) * k; t.home = x + w / 2; x += w; t.line = i; t.k.to = k; if (t !== B.held) { if (now) { t.k.jump(k); t.x.jump(t.home); t.y.jump(at(i, t.home)); } else t.x.to = t.home; } });
      if (q) q.hang = list.filter((t) => t !== B.held).map((t) => ({ get at() { return clamp((t.x.x - q.from[0]) / (q.to[0] - q.from[0])); }, load: 1.6 }));
    });
  }
  const at = (i, x) => { const q = B.lines[i]; return q.at(clamp((x - q.from[0]) / (q.to[0] - q.from[0])))[1] + (q.off ?? 0) - 0.105 * B.scale; };
  B.lay = lay; let hop = 0.02;      // 조각을 떼거나 바꿔 걸 때 줄이 튀는 힘
  B.place = (v) => {
    B.v = v; hop = v.side ? 0.004 : 0.02;      // 넓은 화면의 줄은 길고 느슨해서 힘이 같으면 조각이 자막을 덮었다가 화면 밖까지 처진다
    const n = B.racks.length + 1; B.scale = clamp((v.w - (v.side ? 2.2 : 0.10)) / most, 0.9, v.side ? 1.5 : 1.34); B.cx = v.side ? 0.22 : v.left + v.w / 2;
    // 자막 밑에서 화면 끝까지를 나눠 쓴다. 줄은 가운데가 조금 처지고, 조각은 줄에서 한 뼘 아래에 매달린다
    const tall = 0.24 * B.scale, hang = 0.105 * B.scale, first = v.side ? -0.45 - hang : -0.51 - tall / 2, last = v.top - v.h + (v.side ? 0.07 : 0.24) + tall / 2, step = Math.min((first - last) / Math.max(1, n - 1), v.side ? 0.56 : 0.62), y0 = first - Math.max(0, first - last - step * (n - 1)) * (v.side ? 0.6 : 0.5), L = v.left - 0.2, R = v.left + v.w + 0.2, sag = 0.085, end = hang + sag * 0.8;
    B.lines = Array.from({ length: n }, (_, i) => rope({ from: [L, y0 - i * step + end], to: [R, y0 - i * step + end + 0.02], slack: 1 + 8 / 3 * (sag / (R - L)) ** 2, n: 30, gravity: v.side ? -3 : -7 })); lay(true);
    // 조각의 무게로 처진 만큼 줄을 들어 올려 제 높이를 지킨다
    B.lines.forEach((q, i) => { q.y0 = y0 - i * step; q.off = 0; for (let n = 0; n < 160; n += 1) q.step(1 / 90); q.off = q.y0 - at(i, B.cx); }); lay(true);
  };
  /** 조각이 잡히는 자리: 지금 보이는 곳, 그리고 시범을 보이느라 잠깐 비운 제자리. 조금 전에 본 곳을 눌러도 그 조각이 잡힌다 */
  const spots = (t) => { const now = [t.x.x, t.y.x], rest = [t.home, at(t.line, t.home)]; return Math.hypot(now[0] - rest[0], now[1] - rest[1]) < 0.02 ? [now] : [now, rest]; };
  function grab(x, y, touch) {
    if (!B.v || B.lines.length <= B.racks.length) return null; const pad = touch ? 0.06 : 0.02; let best = null, near = 1e9;      // 줄이 아직 덜 걸렸으면 쥐지 않는다
    for (const t of all()) { const [w, h] = dims(t), k = t.k.x; for (const p of spots(t)) { const d = Math.hypot(x - p[0], y - p[1]); if (d < near && Math.abs(x - p[0]) < w * k / 2 + pad && Math.abs(y - p[1]) < h * k / 2 + pad) { near = d; best = [t, p]; } } } return best;
  }
  B.hit = (x, y, touch) => grab(x, y, touch)?.[0] ?? null;
  const listOf = (t) => [B.row, ...B.racks].find((l) => l.includes(t));
  /** 두 조각의 자리를 맞바꾼다 */
  B.swap = (a, b, quiet) => {
    const la = listOf(a), lb = listOf(b), i = la.indexOf(a), j = lb.indexOf(b); la[i] = b; lb[j] = a; [a.glue, b.glue] = [b.glue, a.glue]; for (const t of [a, b]) { t.q.kick(6); t.r.kick(t === a ? 3 : -3); } B.on?.fit?.(); lay(); for (const q of B.lines) q.pluck(0.5, hop, 5); if (!quiet) on.change?.(B.row, a, b);
  };
  const mate = (t) => (B.row.includes(t) ? B.row.find((o) => o !== t && o.kind === t.kind) : null);
  B.down = (x, y, touch) => {
    if (B.locked) return false; const [t, p] = grab(x, y, touch) ?? [];
    if (!t) return false; B.held = t; B.grip = { x0: x, y0: y, dx: p[0] - x, dy: p[1] - y, x, y, t: 0, far: 0, touch }; t.s.to = 1.10; t.q.kick(5); lay(); B.lines[t.line].pluck(clamp((t.x.x - B.lines[t.line].from[0]) / (B.lines[t.line].to[0] - B.lines[t.line].from[0])), hop, 3); on.pick?.(t); return true;
  };
  /** 끌고 가는 조각 밑의, 바꿀 수 있는 자리 */
  const under = (t) => { const x = t.x.x, y = t.y.x; let best = null, near = 1e9; for (const o of all()) { if (o === t || o.kind !== t.kind) continue; const [w] = dims(o), dx = Math.max(0, Math.abs(x - o.home) - w * B.scale / 2), dy = Math.abs(y - at(o.line, o.home)), d = Math.hypot(dx, dy); if (d < 0.24 * B.scale && d < near) { near = d; best = o; } } return best; };
  B.move = (x, y) => { const g = B.grip; if (!B.held) return; g.x = x; g.y = y; g.far = Math.max(g.far, Math.hypot(x - g.x0, y - g.y0)); };
  B.up = () => {
    const t = B.held, g = B.grip; if (!t) return; B.held = null; t.s.to = 1; const tap = g.far < 9 / B.v.k * 1.4 && g.t < 0.4; let to = tap ? null : under(t); if (tap) to = mate(t) ?? B.row.filter((o) => o.kind === t.kind).sort((a, b) => (a.last ?? 0) - (b.last ?? 0))[0] ?? null; if (tap && B.row.includes(t) && !mate(t)) to = null; for (const o of all()) o.near = 0;
    if (to && !(listOf(to) === listOf(t) && !B.row.includes(t))) { B.count = (B.count ?? 0) + 1; (B.row.includes(to) ? t : to).last = B.count; B.swap(t, to); on.drop?.(t, true); } else { lay(); on.drop?.(t, false); if (tap) on.tap?.(t); }
  };
  /** 쥔 조각을 아무 일 없이 제자리로 보낸다 */
  B.let = () => { const t = B.held; if (!t) return; B.held = null; t.s.to = 1; for (const o of all()) o.near = 0; lay(); };
  /** 귀띔: 두 조각이 서로의 자리로 조금 다가갔다가 돌아온다 */
  B.tease = (a, b) => { if (B.held || !a || !b) return; a.lure = { to: b, t: 0 }; b.lure = { to: a, t: 0 }; for (const t of [a, b]) t.q.kick(3); };
  B.step = (dt) => {
    if (!B.v) return; B.lines.forEach((q, i) => { q.off += (q.y0 - at(i, B.cx)) * (1 - Math.exp(-dt * 1.6)); }); for (const q of B.lines) { const n = Math.max(1, Math.round(dt / 0.0085)); for (let i = 0; i < n; i += 1) q.step(dt / n); }
    for (const t of all()) {
      for (const s of [t.s, t.r, t.q, t.k]) s.step(dt); if (t.glow > 0) t.glow = Math.max(0, t.glow - dt * 0.8);
      if (t === B.held) { const g = B.grip; g.t += dt; const e = smooth(0, 0.12, g.t), up = g.touch ? 0.13 : 0.05, vx = t.x.x; t.x.jump(mix(t.x.x, g.x + g.dx * (1 - e * 0.4), 1 - Math.exp(-dt * 24))); t.y.jump(mix(t.y.x, g.y + g.dy * (1 - e * 0.4) + up * e, 1 - Math.exp(-dt * 24))); t.r.to = clamp((vx - t.x.x) / Math.max(dt, 0.004) * 0.10, -0.35, 0.35); const o = g.far > 0.05 ? under(t) : null; for (const q of all()) q.near = q === o ? 1 : 0; on.near?.(t, o); } else { t.r.to = t.near ? 0.10 * Math.sin(g0 += dt * 14) : 0; let y = 0; t.x.to = t.home;
        if (t.lure) { const q = t.lure; q.t += dt; const k = q.t / 0.95; if (k >= 1 || B.held) t.lure = null; else { const e = Math.sin(Math.PI * smooth(0, 1, k)), up = B.row.includes(t) && B.row.includes(q.to) ? (t.home < q.to.home ? 0.15 : -0.11) : 0; t.x.to = mix(t.home, q.to.home, 0.24 * e); y = mix(0, at(q.to.line, q.to.home) - at(t.line, t.home), 0.34 * e) + up * e; t.r.to = -0.10 * e; } }
        t.x.step(dt); t.y.to = at(t.line, t.x.x) + (t.near ? 0.05 : 0) + y; t.y.step(dt); }
    }
  };
  let g0 = 0;
  /** 여분의 조각을 줄의 같은 구실 자리(없으면 마지막)에 바꿔 건다. 시험하는 로봇과 자판이 쓴다 */
  B.put = (word, to = null) => { const t = B.racks.flat().find((o) => o.word === word), o = to ? B.row.find((q) => q.word === to) : B.row.filter((q) => q.kind === t?.kind).at(-1); if (!t || !o || B.held) return false; B.swap(t, o); return true; };
  B.draw = (gl, view, stage) => {
    const peg = art.sets.peg;
    for (const q of B.lines) { gl.rope(view, q.pts.map(([x, y]) => [x + 0.004, y + q.off - 0.022]), 0.012, [0, 0, 0], lit(0, []), 0, 0.28); gl.rope(view, q.pts.map(([x, y]) => [x, y + q.off]), 0.0085, ROPE, stage.tableLight(0), 52); }
    const paint = (t) => { const s = art.sets[t.set]; if (!s) return; const held = t === B.held, k = t.k.x, z = k * t.s.x, q = clamp(t.q.x * 0.018, -0.2, 0.2), [w, h] = dims(t), y = t.y.x + (held ? 0 : h / 2 * k), pivot = [0, held ? 0 : h / 2];      // 걸린 조각은 윗변이 집게에 물려 거기서 흔들린다
      gl.sprite(view, s, s.f[0], { x: t.x.x + (held ? 0.035 : 0.012), y: y - (held ? 0.075 : 0.022), sx: z, sy: z, turn: t.r.x, pivot }, lit(0, []), { blur: held ? 2.7 : 1.4, tint: [0, 0, 0], alpha: held ? 0.42 : 0.55 });
      gl.sprite(view, s, s.f[0], { x: t.x.x, y, sx: z * (1 + q), sy: z * (1 - q), turn: t.r.x, pivot }, stage.tableLight(t.r.x, 1.34), { tint: WARM, flash: t.glow > 0 ? [t.glow * 0.5, t.glow * 0.28, t.glow * 0.1] : t.near ? [0.12, 0.10, 0.07] : undefined });
      if (peg && !held) for (const dx of w > 0.40 ? [-w * 0.32, w * 0.32] : [0]) gl.sprite(view, peg, peg.f[0], { x: t.x.x + dx * z * Math.cos(t.r.x), y: y + 0.004 + dx * z * Math.sin(t.r.x), sx: 0.72, sy: 0.72, turn: t.r.x * 0.5 }, stage.tableLight(0)); };
    for (const t of all()) if (t !== B.held) paint(t); if (B.held) paint(B.held);
  };
  B.on = on;
  return B;
}
