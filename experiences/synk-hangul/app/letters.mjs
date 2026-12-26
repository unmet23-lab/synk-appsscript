// 손맛: 빨랫줄에 매달린 양모 글자를 떼어 자수틀에 앉히고, 바꿔 끼우고, 틀째 돌린다.
import { spring, rope, turning, dice, clamp, mix, smooth, TAU } from './motion.mjs';
import { isVowel, isFlat, join, split, spin, spinWord } from './hangul.mjs';
import { TAILS_ONLY, REAL } from './words.mjs';

export const HALF = 0.36;                                    // 글자 네모의 반너비(틀 지름을 1로)
/** 낱자가 앉는 자리: [가로, 세로, 폭 배율, 키 배율] */
const SEATS = {
  flat: { a: [0, 0.635, 1, 1], v: { ㅜ: [0, -0.06], ㅗ: [0, 0.06], ㅡ: [0, 0] }, b: [0, -0.635, 1, 1] },
  tall: { a: [-0.28, 0.50, 0.727, 1.103], v: { ㅏ: [0.64, 0.34], ㅓ: [0.51, 0.34], ㅣ: [0.58, 0.34] }, b: [0, -0.635, 1, 1] },
};
export function seatAt(slot, ch, vowel) {
  const kind = SEATS[!vowel || isFlat(vowel) ? 'flat' : 'tall'];
  const s = slot === 'v' ? kind.v[ch] ?? [0, 0] : kind[slot];
  return [s[0] * HALF, s[1] * HALF, s[2] ?? 1, s[3] ?? 1];
}
/** 낱자의 그림 이름 */
export const GLYPH = { ㄱ: 'g', ㄴ: 'n', ㄷ: 'd', ㄹ: 'r', ㅁ: 'm', ㅂ: 'b', ㅅ: 's', ㅇ: 'ng', ㅈ: 'j', ㅏ: 'a', ㅓ: 'eo', ㅗ: 'o', ㅜ: 'u', ㅡ: 'eu', ㅣ: 'i' };
/** 모아쓴 한 글자를 그릴 조각들. 자리는 틀 지름을 1로 잰 값이고, low는 세로 모음 옆에 서는 첫소리의 그림이다 */
export const glyphs = (word) => { const [a, v, b] = split(word); return [['a', a], ['v', v], ['b', b]].filter(([, ch]) => ch).map(([slot, ch]) => { const [x, y, sx, sy] = seatAt(slot, ch, v); return { slot, ch, name: `j_${GLYPH[ch]}`, low: slot === 'a' && !isFlat(v) ? `l_${GLYPH[ch]}` : null, x, y: b ? y : y - 0.10, sx, sy }; }); };
const WIDE = { ㅜ: [0.65, 0.18], ㅗ: [0.65, 0.18], ㅏ: [0.19, 0.41], ㅓ: [0.19, 0.41], ㅣ: [0.09, 0.41] };
export const sizeOf = (ch) => WIDE[ch] ?? [0.46, 0.27];            // 만질 수 있는 넓이
/** 집게가 무는 자리(틀 지름을 1로 잰 가로와 세로). 적지 않은 낱자는 한가운데 위를 문다. ㅗ는 짧은 세로획이 집게에 가리면 ㅡ로 읽히고, ㅂ과 ㄴ은 한가운데 위가 비어 있어 왼쪽의 살을 문다 */
const BITE = { ㅗ: [-0.27, -0.02], ㅂ: [-0.205, 0.14], ㄴ: [-0.205, 0.135], ㅏ: [-0.05, 0.205] };
/** 톡 누른 닿소리가 앉을 자리. 말이 되는 빈자리가 먼저고, 받침을 채워 진짜 있는 말이 되면 받침이고, 첫소리를 바꿔야만 말이 되면 바꾼다. 밝히는 글자(play의 heatOf)도 이 셈을 쓴다 */
export function tapSeat(p, ch, known) {
  if (TAILS_ONLY.has(ch)) return 'b';
  const make = (s) => { const a = s === 'a' ? ch : p.a; return a && p.v ? join(a, p.v, (s === 'b' ? ch : p.b) ?? '') : null; };
  for (const s of ['a', 'b']) if (!p[s] && known(make(s))) return s;
  if (p.a && !p.b && p.a !== ch && !REAL[make('b')] && (known(make('a')) || REAL[make('a')])) return 'a';
  if (!p.a) return 'a'; if (!p.b) return 'b';
  for (const s of ['b', 'a']) if (p[s] !== ch && known(make(s))) return s;      // 북에서 ㄱ을 누르면 받침이 아니라 첫소리가 바뀌어 국이 된다
  for (const s of ['b', 'a']) if (p[s] !== ch && REAL[make(s)]) return s;      // 돌에서 ㄱ을 누르면 골, 밥에서 ㄷ을 누르면 답
  return p.b === ch ? 'a' : 'b';
}

/**
 * on: { pick, drop, seat, unseat, change, turn, tick, flip, tap, spun, home } — 소리와 무대가 받는다.
 * known(word): 말이 되는가
 */
export function createLetters({ view, on, known }) {
  let v = view, seq = 0;
  const rnd = dice(7), list = [], lines = [], slots = { a: null, v: null, b: null };
  const hoop = { x: v.hoop.x, y: v.hoop.y, D: v.hoop.D, turn: spring(0, 3.4, 0.36), base: 0, hold: null, dip: spring(0, 7, 0.34), wave: { x: 0, y: 0, t: 9, k: 0 }, puff: spring(0, 7, 0.55), nudge: 0, show: null, free: false, tick: 0 };
  const S = { hoop, list, slots, lines, held: null, press: null, busy: false, want: [], hint: 0, refill: false, calm: false, locked: false, hot: null, wave: null };

  function hang() {
    lines.length = 0;      // 세로 배치의 줄은 창이 넓어져도 휴대폰에서만큼만 처진다. 폭을 따라 처지면 아랫줄의 글자가 화면 밑으로 나간다
    v.ropes.forEach((r, i) => { const long = Math.hypot(r.to[0] - r.from[0], r.to[1] - r.from[1]), q = rope({ from: r.from, to: r.to, slack: v.side ? 1.012 : 1 + 0.008 * Math.min(1, 2.28 / long) ** 2, n: 30, gravity: v.side ? -7 : -7 * Math.min(1, 2.28 / long) ** 2 }); q.span = v.span[i]; lines.push(q); });
    spread(true);
  }
  /** 줄마다 매달린 글자를 제 너비만큼 띄워 벌린다 */
  function spread(now = false) {
    const spare = (l) => S.refill && (l.state === 'seat' || l.state === 'held') && list.some((o) => o !== l && o.ch === l.ch && o.state === 'line');      // 같은 글자가 다시 걸렸으면 틀에 간 것의 자리는 비워 두지 않는다
    lines.forEach((line, i) => {
      const all = list.filter((l) => l.line === i && l.state !== 'gone' && !(l.state === 'home' && l.twin) && !spare(l)).sort((a, b) => a.order - b.order), [a, b] = line.span, long = Math.hypot(line.to[0] - line.from[0], line.to[1] - line.from[1]);
      const lay = (set) => { const wide = set.map((l) => sizeOf(l.ch)[0] * hoop.D * v.scale / long), sum = wide.reduce((p, w) => p + w, 0), room = b - a + (wide[0] ?? 0) / 2 + (wide.at(-1) ?? 0) / 2; return { wide, sum, gap: set.length > 1 ? Math.min((v.side ? 0.13 : 0.12) / long, (room - sum) / (set.length - 1)) : 0 }; };
      let mine = all, at = lay(all); if (at.gap < 0.045 / long) { mine = all.filter((l) => l.state !== 'seat' && l.state !== 'held'); at = lay(mine); }      // 비좁으면 틀에 가 있는 글자의 빈 집게부터 거둔다
      const { wide, sum, gap } = at; for (const l of all) l.away = !mine.includes(l);
      let t = (a + b) / 2 - (sum + gap * (mine.length - 1)) / 2;
      mine.forEach((l, k) => { const to = t + wide[k] / 2; t += wide[k] + gap; if (now) l.t.jump(to); else l.t.to = to; });
      line.hang = mine.filter((l) => l.state === 'line').map((l) => ({ get at() { return l.t.x; }, load: 2.6 }));
    });
  }
  /** 줄에서 그 글자의 집게가 선 곳(p)과, 집게에서 글자 한가운데까지의 팔 */
  const hook = (l, t = l.t.x, s = l.s.x) => { const q = lines[l.line], [gx, gy] = BITE[l.ch] ?? [0, sizeOf(l.ch)[1] / 2], k = hoop.D * s; return { p: q.at(clamp(t + gx * k / Math.hypot(q.to[0] - q.from[0], q.to[1] - q.from[1]))), arm: [-gx * k, -gy * k - 0.034] }; }; S.hook = hook;
  /** 글자를 줄에 건다. from이 있으면 그쪽에서 도르래를 타고 들어온다 */
  function add(ch, { line = 0, order = seq, from = null } = {}) {
    const l = { id: seq += 1, ch, art: ch, want: line, line: Math.min(line, lines.length - 1), order, state: 'line', slot: null, t: spring(0.5, 1.5, 0.72), x: spring(0, 11, 0.62), y: spring(0, 11, 0.62), s: spring(v.scale, 8, 0.42), sx: spring(1, 9, 0.5), sy: spring(1, 9, 0.5), r: spring(0, 5.5, 0.38), q: spring(0, 9, 0.30), peg: spring(1, 14, 0.5), swing: 0, swingV: 0, last: null, trail: [], glow: 0, lean: spring(0, 3, 0.5), lit: spring(1, 2.4, 0.8), born: 0, shy: 0 };
    list.push(l); spread(false);
    if (from) l.t.jump(from === 'right' ? 1.12 : -0.12), l.t.to = l.t.to; else l.t.jump(l.t.to);
    if (from) spread(false);
    const { p } = hook(l); l.at = [p[0], p[1] - 0.1]; l.turn = 0; l.pegAt = p;
    return l;
  }
  const isTurned = () => Math.abs(hoop.base % TAU) > 1;
  /** 다 내려앉은 낱자만 센다 */
  const parts = () => Object.fromEntries(['a', 'v', 'b'].map((k) => [k, slots[k]?.land ? slots[k].ch : undefined]));
  const word = () => { const p = parts(); return p.a && p.v ? join(p.a, p.v, p.b ?? '') : null; };
  const vowel = () => slots.v?.ch ?? S.want.find?.((w) => w.slot === 'v')?.ch ?? null;
  const local = (x, y) => { const c = Math.cos(-hoop.turn.x), s = Math.sin(-hoop.turn.x), dx = (x - hoop.x) / hoop.D, dy = (y - hoop.y) / hoop.D; return [dx * c - dy * s, dx * s + dy * c]; };
  const global = (x, y) => { const c = Math.cos(hoop.turn.x), s = Math.sin(hoop.turn.x); return [hoop.x + (x * c - y * s) * hoop.D, hoop.y + (x * s + y * c) * hoop.D + hoop.dip.x]; };

  /** 이 글자가 앉을 자리. 손으로 놓으면 손 밑의 자리, 톡 누르면 말이 되는 자리 */
  function slotFor(l, x, y) {
    if (isVowel(l.ch)) return 'v';
    if (x !== undefined) return local(x, y)[1] > 0 ? 'a' : 'b';
    const w = S.want.find((q) => q.ch === l.ch && slots[q.slot]?.ch !== l.ch); if (w) return w.slot;
    return tapSeat({ a: slots.a?.ch, v: slots.v?.ch, b: slots.b?.ch }, l.ch, known);
  }
  /** 뒤집히는 동안 글자나 틀에 손을 대면 뒤집기를 거두고 틀을 제자리로 돌린다 */
  function unflip() { if (!hoop.flip && !hoop.show) return; hoop.flip = hoop.show = null; hoop.turn.to = hoop.base; }
  function leave(l) {                                         // 자리에서 일어난다
    if (l.slot) unflip();
    if (l.slot && slots[l.slot] === l) slots[l.slot] = null;
    const was = l.slot; l.slot = null; return was;
  }
  function goHome(l, how = 'back') {
    leave(l); l.state = 'home'; l.s.to = v.scale; l.r.to = 0; l.lift = 0;
    const twin = S.refill && list.find((o) => o !== l && o.ch === l.ch && o.state === 'line'); l.twin = twin || null; l.fast = 0;
    if (!twin) { const line = lines[l.line]; line.hang = line.hang.filter(Boolean); }
    on.home?.(l, how); spread();
  }
  function seat(l, slot) {
    unflip();
    const old = slots[slot]; if (old && old !== l) { leave(old); old.y.kick(1.2); goHome(old, 'pushed'); on.unseat?.(old, slot); }
    const was = l.slot; if (was && was !== slot) slots[was] = null;
    slots[slot] = l; l.slot = slot; l.state = 'seat'; l.land = 0; l.s.to = 1; l.r.hz = 5.5;
    if (S.refill && !list.some((o) => o !== l && o.ch === l.ch && (o.state === 'line' || o.state === 'home'))) { const n = add(l.home ?? l.ch, { line: l.want, order: l.order }); n.t.jump(l.t.x); n.s.jump(0.01); n.s.to = v.scale; n.born = 0.28; }
  }
  /** 자리에 다 내려앉은 순간. tell이 거짓이면 말이 바뀐 것은 아직 알리지 않는다 */
  function landed(l, tell = true) {
    l.land = 1; l.q.kick(-9); const [sx, sy] = seatAt(l.slot, l.ch, vowel());
    hoop.dip.kick(-0.62); hoop.wave = { x: sx, y: sy, t: 0, k: 1 };
    on.seat?.(l, l.slot, parts(), word()); if (tell) on.change?.(word(), parts(), 'seat');
  }

  /** 톡 친 자리에서 천이 울린다 */
  const ring = () => { hoop.dip.kick(-0.5); hoop.wave = { x: 0, y: 0, t: 0, k: 0.7 }; on.tap?.(); };
  // ── 손: 틀은 어디를 눌러도 말을 다시 부르고, 글자는 끌어야 빠진다 ──
  const reach = (touch) => (touch ? 26 : 12) / v.k;
  function hit(x, y, touch) {
    const pad = reach(touch); let best = null, near = 1e9;
    for (const l of list) {
      if (l.state === 'held' || l.state === 'gone' || l.born > 0.05) continue;
      const [w, h] = sizeOf(l.ch), k = hoop.D * Math.max(l.s.x, 0.4), c = Math.cos(-l.turn || 0), s = Math.sin(-l.turn || 0), room = l.state === 'seat' ? pad * 0.25 : pad;
      for (const p of l.state === 'line' && l.rest ? [l.at, l.rest, l.seen ?? l.at, ...l.trail] : [l.at]) {       // 폴짝 다녀오는 글자는 줄 위의 제자리와 방금 지나온 자리(trail)에서도, 줄이 출렁일 때는 조금 전까지 있던 자리에서도 잡힌다
        const dx0 = x - p[0], dy0 = y - p[1], dx = Math.abs(dx0 * c - dy0 * s), dy = Math.abs(dx0 * s + dy0 * c), d = Math.hypot(Math.max(0, dx - w * k / 2), Math.max(0, dy - h * k / 2));
        const cost = d + Math.hypot(dx, dy) * 0.2 + (p[2] ?? 0) * 0.03; if (d < room && cost < near) { near = cost; best = l; }      // 지나온 지 오래된 자리일수록 그 자리에 걸린 글자에게 양보한다
      }
    }
    if (best) return { letter: best };
    const r = Math.hypot(x - hoop.x, y - hoop.y) / hoop.D; if (r < 0.60) return { hoop: true, r };
    for (const [i, q] of lines.entries()) { const t = clamp((x - q.from[0]) / (q.to[0] - q.from[0])), p = q.at(t); if (Math.abs(p[1] - y) < pad * 0.9 && t > 0 && t < 1) return { line: i, t }; }
    return null;
  }
  function down(x, y, touch) {
    if (S.locked) return false;
    const h = hit(x, y, touch); if (!h) return false;
    S.hint = 0; if (h.letter && hoop.show) unflip();
    if (h.letter) {
      const l = h.letter; if (l.state === 'seat') { if (!S.busy) { S.press = { l, x, y, touch }; l.q.kick(6); } return true; } lift(l, x, y, touch); return true;
    }
    if (h.hoop) { unflip(); hoop.hold = { turn: turning(hoop.x, hoop.y, x, y), from: hoop.turn.x, last: 0, moved: 0, slip: Math.abs(h.r) < 0.12 }; hoop.nudge = 0; on.grip?.(); return true; }
    lines[h.line].pull = { at: h.t, x, y }; S.pull = h.line; on.pull?.(); return true;
  }
  /** 글자를 집어 든다 */
  function lift(l, x, y, touch) {
    const from = l.state; l.x.jump(l.at[0]); l.y.jump(l.at[1]); if (from === 'line') { l.r.jump(l.swing); const q = lines[l.line]; l.state = 'held'; spread(); q.pluck(l.t.x, 0.030, 2.4); l.peg.kick(26); } else l.r.jump(Math.atan2(Math.sin(l.turn || 0), Math.cos(l.turn || 0)));
    const slot = leave(l); l.state = 'held'; l.shy = 0; l.grip = { x0: x, y0: y, t: 0, far: 0, touch, dx: l.at[0] - x, dy: l.at[1] - y, from, slot }; l.to = [x, y]; l.s.to = 1.07; l.q.kick(7); l.lift = 1; l.x.hz = l.y.hz = 13; l.x.zeta = l.y.zeta = 0.78;
    S.held = l; list.splice(list.indexOf(l), 1); list.push(l);
    on.pick?.(l, from); if (slot) on.change?.(word(), parts(), 'lifted');
  }
  function move(x, y) {
    const p = S.press; if (p) { if (p.l.state !== 'seat') { S.press = null; return; } if (Math.hypot(x - p.x, y - p.y) < 9 / v.k) return; S.press = null; lift(p.l, p.x, p.y, p.touch); }
    const l = S.held;
    if (l) { l.to = [x, y]; l.grip.far = Math.max(l.grip.far, Math.hypot(x - l.grip.x0, y - l.grip.y0)); return; }
    if (hoop.hold) {
      const a = hoop.hold.turn(x, y); hoop.hold.moved = Math.max(hoop.hold.moved, Math.abs(a)); hoop.turn.x = hoop.turn.to = hoop.hold.from + a; hoop.turn.v = 0;
      const n = Math.round(hoop.turn.x / (TAU / 12)); if (n !== hoop.tick) { hoop.tick = n; on.tick?.(n); } on.turn?.(hoop.turn.x - hoop.base);
      return;
    }
    if (lines[S.pull]) lines[S.pull].pull = { ...lines[S.pull].pull, x, y };
  }
  function up() {
    const p = S.press; if (p) { S.press = null; if (p.l.state === 'seat' && S.loose === p.l.slot) { lift(p.l, p.x, p.y, p.touch); S.held = null; goHome(p.l, 'tap'); } else ring(); return; }      // 들썩이며 떼어 달라는 글자만 톡 눌러도 빠진다
    const l = S.held;
    if (l) {
      S.held = null; l.lift = 0; l.x.hz = l.y.hz = 11; l.x.zeta = l.y.zeta = 0.62;
      const tap = l.grip.far < 9 / v.k && l.grip.t < 0.35, finger = Math.hypot(l.to[0] - hoop.x, l.to[1] - hoop.y) + hoop.D * 0.06, over = (l.grip.from === 'seat' ? finger : Math.min(Math.hypot(l.x.x - hoop.x, l.y.x - hoop.y), finger)) < hoop.D * 0.70;      // 틀에서 휙 빼면 글자가 손을 다 따라오기 전이라도 빠진다
      if (tap || over) { seat(l, tap ? slotFor(l) : slotFor(l, l.x.x, l.y.x)); on.drop?.(l, true); } else { goHome(l, 'miss'); on.drop?.(l, false); }
      return;
    }
    if (hoop.hold) { const moved = hoop.hold.moved; hoop.hold = null; settle(moved); return; }
    if (S.pull !== undefined) { if (lines[S.pull]) lines[S.pull].pull = null; S.pull = undefined; on.twang?.(); }
  }
  /** 돌리다 놓으면: 뒤집어도 말이 되면 반 바퀴에서 딱 멎고, 아니면 제자리로 돌아온다 */
  function settle(moved) {
    const d = hoop.turn.x - hoop.base, half = Math.round(d / Math.PI), odd = Math.abs(half % 2) === 1, next = odd && word() ? spinWord(word()) : null;
    if (moved < 0.06) { ring(); hoop.turn.to = hoop.base; return; }
    if (odd && next && hoop.free && known(next)) { hoop.turn.to = hoop.base + half * Math.PI; hoop.flip = { to: hoop.turn.to, word: next }; return; }
    hoop.turn.to = hoop.base + (odd ? 0 : half * Math.PI); if (!odd) { hoop.base = hoop.turn.to; } on.spun?.(odd, word());
  }
  /** 뒤집힌 셋을 그 자리에서 새 낱자로 읽는다. 그림은 이미 그 꼴이라 겉은 그대로다 */
  function flipped() {
    const { word: w } = hoop.flip; hoop.flip = null; hoop.base = hoop.turn.to; const s = spin([slots.a.ch, slots.v.ch, slots.b.ch]), old = { ...slots };
    slots.a = old.b; slots.v = old.v; slots.b = old.a; [['a', s[0]], ['v', s[1]], ['b', s[2]]].forEach(([k, ch]) => { slots[k].ch = slots[k].art = ch; slots[k].slot = k; });
    hoop.turn.x -= hoop.base; hoop.turn.to = 0; hoop.screw = ((hoop.screw ?? 0) + hoop.base) % TAU; hoop.base = 0; hoop.tick = 0; hoop.dip.kick(-0.7); hoop.wave = { x: 0, y: 0, t: 0, k: 1 };
    on.flip?.(w); on.change?.(w, parts(), 'flip');
  }
  /** 지금 놓으면 말이 되는 글자들. hot은 { 낱자: 세기 }, 비우면 모두 같은 밝기다. 몽글이 떠올린 말로 이끄는 글자(2.5)가 있으면 그것만 환하고 나머지는 한 걸음 물러선다. 바뀐 순간 왼쪽부터 물결처럼 한 번 들썩인다 */
  S.heat = (hot) => { const key = (o) => (o ? Object.entries(o).map((e) => e.join('')).sort().join() : ''), new_ = key(hot) !== key(S.hot); S.hot = hot; const lead = hot && Object.values(hot).some((k) => k >= 2.5); for (const l of list) l.lit.to = !hot ? 1 : !hot[l.ch] ? 0.50 : !lead ? 1.16 : hot[l.ch] >= 2.5 ? 1.32 : 0.84; if (new_ && hot) S.ripple(); };
  S.ripple = () => { S.wave = { t: -0.12, done: new Set() }; };
  function ripple(dt) { const w = S.wave; if (!w) return; w.t += dt; const mine = list.filter((l) => l.state === 'line' && S.hot?.[l.ch]).sort((a, b) => a.at[0] - b.at[0]); mine.forEach((l, i) => { if (w.t < i * 0.085 || w.done.has(l.id)) return; w.done.add(l.id); const k = S.hot[l.ch]; l.s.kick(2.6 * k); l.swingV += (i % 2 ? 1.6 : -1.6) * k; l.glow = Math.max(l.glow, 0.34 * k); lines[l.line]?.pluck(l.t.x, 0.0035 * k, 1.8); on.ripple?.(l, i, k); }); if (w.t > 1.6) S.wave = null; }
  /** 저 혼자 하는 손짓: 글자가 스스로 틀 쪽으로 폴짝 갔다 온다 */
  function beckon(ch) { const l = list.find((o) => o.ch === ch && o.state === 'line'); if (l) l.shy = 1.25; return Boolean(l); }

  /** 시범: 틀이 저 혼자 a만큼 돌아가다가 부들부들 버티고, 힘이 모자라 도로 떨어진다. 손이 닿으면 그 자리에서 손에 맡긴다 */
  function heaving(dt) {
    const q = hoop.show, was = hoop.turn.x; if (hoop.hold || hoop.flip) { hoop.show = null; return; } q.t += dt;
    const up = clamp(q.t / q.up), fall = clamp((q.t - q.up - q.stay) / q.down), shake = smooth(0.55, 1, up) * (fall > 0 ? 0 : 1);
    hoop.turn.x = hoop.turn.to = hoop.base + (q.a * (1 - (1 - up) ** 2.4) + Math.sin(q.t * 44) * 0.045 * shake) * (1 - fall * fall); hoop.turn.v = (hoop.turn.x - was) / dt;
    if (fall >= 1) { hoop.show = null; hoop.turn.x = hoop.turn.to = hoop.base; hoop.turn.v = -Math.sign(q.a) * 1.6; hoop.dip.kick(-1.1); hoop.wave = { x: 0, y: 0, t: 0, k: 1 }; }
  }
  function step(dt) {
    if (dt <= 0) return; ripple(dt);
    for (const q of lines) { const n = Math.max(1, Math.round(dt / 0.0085)); for (let i = 0; i < n; i += 1) q.step(dt / n); }
    hoop.turn.step(dt); hoop.dip.step(dt); hoop.puff.step(dt); hoop.wave.t += dt;
    if (hoop.nudge > 0) { hoop.nudge = Math.max(0, hoop.nudge - dt); const t = hoop.nudge; if (!hoop.hold && !hoop.flip) hoop.turn.to = hoop.base + (t > 0 ? -Math.sin(t * 9) * 0.30 * (hoop.sway ?? 1) * smooth(0, 0.5, t) : 0); on.turn?.(hoop.turn.x - hoop.base); }
    if (hoop.show) heaving(dt);
    if (!hoop.hold && Math.abs(hoop.turn.v) > 0.02) { const n = Math.round(hoop.turn.x / (TAU / 12)); if (n !== hoop.tick) { hoop.tick = n; if (Math.abs(hoop.turn.v) > 0.8) on.tick?.(n); } on.turn?.(hoop.turn.x - hoop.base); }
    if (hoop.flip && Math.abs(hoop.turn.x - hoop.flip.to) < 0.09) flipped();
    let over = 0;
    for (const l of [...list]) {
      l.t.step(dt); l.r.step(dt); l.s.step(dt); l.q.step(dt); l.peg.step(dt); l.sx.step(dt); l.sy.step(dt); l.lean.step(dt); l.lit.step(dt); if (l.glow > 0) l.glow = Math.max(0, l.glow - dt * 0.9); if (l.born > 0) l.born = Math.max(0, l.born - dt);
      if (l.state === 'line') {
        const q = lines[l.line]; if (!q) continue; const { p, arm } = hook(l);
        // 줄이 흔들리면 매달린 글자도 흔들린다
        const ax = l.last ? (p[0] - l.last[0]) / dt : 0, acc = clamp((ax - (l.ax ?? 0)) / dt, -60, 60); l.ax = ax; l.last = [p[0], p[1]];
        l.swingV += (-46 * Math.sin(l.swing - l.lean.x) - 3.0 * l.swingV - acc * 1.5) * dt; l.swing = clamp(l.swing + l.swingV * dt, -1.1, 1.1);
        const c = Math.cos(l.swing), s = Math.sin(l.swing); let x = p[0] + arm[0] * c - arm[1] * s, y = p[1] + arm[0] * s + arm[1] * c;
        const e0 = l.seen ? 1 - Math.exp(-dt * 3.2) : 1; l.seen = l.seen ? [mix(l.seen[0], x, e0), mix(l.seen[1], y, e0)] : [x, y]; l.rest = [x, y];
        if (l.shy > 0) { l.shy -= dt; const u = clamp(1 - l.shy / 1.25), k = smooth(0, 0.40, u) * (1 - smooth(0.62, 1, u)), w = S.want.find((o) => o.ch === l.ch), g = w ? global(...seatAt(w.slot, l.ch, vowel())) : [hoop.x, hoop.y]; const e = k * (w ? 0.96 : 0.62); x = mix(x, g[0], e); y = mix(y, g[1], e) + Math.sin(k * Math.PI) * 0.04; l.s.to = mix(v.scale, 0.95, e); l.trail.push([x, y, 0]); if (l.shy <= 0) { l.s.to = v.scale; q.pluck(l.t.x, 0.02, 2); on.shy?.(l); } }
        if (l.trail.length) { for (const o of l.trail) o[2] += dt; l.trail = l.trail.filter((o) => o[2] < 0.6); }
        l.at = [x, y]; l.turn = l.swing; l.x.jump(x); l.y.jump(y); l.pegAt = [p[0], p[1], p[2]];
      } else if (l.state === 'held') {
        l.seen = null; l.trail = []; l.grip.t += dt; const lift = l.grip.touch ? v.lift : v.lift * 0.5, g = smooth(0, 0.13, l.grip.t); let tx = l.to[0] + l.grip.dx * (1 - g), ty = l.to[1] + l.grip.dy * (1 - g) + lift * g;
        const slot = slotFor(l, tx, ty), [sx, sy, wx, wy] = seatAt(slot, l.ch, isVowel(l.ch) ? l.ch : vowel()), p = global(sx, sy), d = Math.hypot(tx - p[0], ty - p[1]), pull = smooth(0.42 * hoop.D, 0.05, d) * 0.62;
        tx = mix(tx, p[0], pull); ty = mix(ty, p[1], pull); over = Math.max(over, smooth(0.62 * hoop.D, 0.2 * hoop.D, Math.hypot(tx - hoop.x, ty - hoop.y)));
        l.x.to = tx; l.y.to = ty; l.x.step(dt); l.y.step(dt); l.r.to = clamp(-l.x.v * 0.16, -0.5, 0.5) * (1 - pull) + (pull > 0.3 ? hoop.turn.x : 0); l.sx.to = mix(1, wx, pull); l.sy.to = mix(1, wy, pull);
        l.over = slot; l.pull = pull; l.at = [l.x.x, l.y.x]; l.turn = l.r.x;
      } else if (l.state === 'seat') {
        const [sx, sy, wx, wy] = seatAt(l.slot, l.ch, vowel()), p = global(sx, sy);
        if (!l.land) { l.x.hz = l.y.hz = 9.5; l.x.zeta = l.y.zeta = 0.74; l.x.to = p[0]; l.y.to = p[1]; l.x.step(dt); l.y.step(dt); l.r.to = hoop.turn.x; l.sx.to = wx; l.sy.to = wy; if (Math.hypot(l.x.x - p[0], l.y.x - p[1]) < 0.022 * hoop.D) landed(l); l.turn = l.r.x; } else { const e = 1 - Math.exp(-dt * 26); l.x.jump(mix(l.x.x, p[0], e)); l.y.jump(mix(l.y.x, p[1], e)); l.sx.to = wx; l.sy.to = wy; l.turn = hoop.turn.x; l.r.jump(hoop.turn.x); }
        if (hoop.hold || Math.abs(hoop.turn.v) > 0.5) { l.x.jump(p[0]); l.y.jump(p[1]); }
        l.at = [l.x.x, l.y.x];
      } else if (l.state === 'home') {
        if (l.twin && l.twin.state !== 'line') { l.twin = null; spread(); }      // 돌아가는 사이 줄에 있던 쌍둥이가 틀로 갔으면 제가 그 자리에 걸린다
        const q = lines[l.line], twin = l.twin ?? (S.refill && list.find((o) => o !== l && o.ch === l.ch && o.state === 'line')) ?? null, t = twin ? twin.t.x : l.t.to, { p: pin, arm } = hook(l, t, v.scale), p = [pin[0] + arm[0], pin[1]], ty = pin[1] + arm[1]; l.fast += dt; l.x.hz = l.y.hz = 2.9; l.x.zeta = 0.86; l.y.zeta = 0.70; l.x.to = p[0]; l.y.to = ty; l.x.step(dt); l.y.step(dt); l.r.to = clamp(-l.x.v * 0.18, -0.7, 0.7); l.sx.to = l.sy.to = 1;
        l.at = [l.x.x, l.y.x]; l.turn = l.r.x;
        if (Math.hypot(l.x.x - p[0], l.y.x - ty) < 0.035 || l.fast > 1.4) { if (twin) { twin.q.kick(5); list.splice(list.indexOf(l), 1); spread(); } else { l.state = 'line'; l.t.jump(t); l.swing = clamp(-l.x.v * 0.35, -0.7, 0.7); l.swingV = 0; l.last = null; l.peg.jump(1.5); l.peg.to = 1; spread(); } q.pluck(t, 0.018, 2.2); on.home?.(l, 'hung'); }
      }
    }
    hoop.puff.to = over;
  }
  /** 화면이 바뀌면 자리를 다시 잡는다 */
  function relayout(next) { v = next; hoop.x = v.hoop.x; hoop.y = v.hoop.y; hoop.D = v.hoop.D; for (const l of list) { l.line = Math.min(l.want ?? l.line, v.ropes.length - 1); if (l.state !== 'seat') l.s.to = v.scale; } hang(); for (const l of list) { l.last = null; if (l.state === 'line') { const p = lines[l.line].at(l.t.x); l.at = [p[0], p[1]]; l.pegAt = p; l.s.jump(v.scale); l.seen = null; l.trail = []; } if (l.state === 'seat') { const p = global(...seatAt(l.slot, l.ch, vowel())); l.x.jump(p[0]); l.y.jump(p[1]); l.at = p; } } }
  hang();
  Object.assign(S, { add, down, move, up, step, hit, relayout, word, parts, vowel, local, global, beckon, seat, slotFor, goHome, spread, isTurned, rnd,
    /** 글자를 스스로 앉힌다(자판, 로봇, 시험) */
    send(ch) { const l = list.find((o) => o.ch === ch && o.state === 'line') ?? list.find((o) => o.ch === ch && o.state === 'home'); if (!l || S.locked) return false; l.shy = 0; const q = lines[l.line]; q?.pluck(l.t.x, 0.03, 2.4); l.x.jump(l.at[0]); l.y.jump(l.at[1]); l.r.jump(l.turn); on.pick?.(l, 'line'); seat(l, slotFor(l)); spread(); return true; },
    /** 처음부터 앉아 있던 글자로 둔다 */
    put(ch, slot, o = {}) { const l = add(ch, o); l.state = 'seat'; l.slot = slot; l.land = 1; l.s.jump(1); slots[slot] = l; const w = seatAt(slot, ch, vowel()); l.sx.jump(w[2]); l.sy.jump(w[3]); const p = global(w[0], w[1]); l.x.jump(p[0]); l.y.jump(p[1]); l.at = p; spread(true); return l; },
    /** 앉으러 가던 글자들을 바로 앉히고, 말이 바뀐 것은 한 번만 알린다 */
    land() { const all = list.filter((l) => l.state === 'seat' && !l.land); all.forEach((l, i) => landed(l, i === all.length - 1)); },
    remove(l) { leave(l); const i = list.indexOf(l); if (i >= 0) list.splice(i, 1); spread(); },
    clear() { for (const s of ['a', 'v', 'b']) if (slots[s]) goHome(slots[s], 'back'); },
    /** 말이 되었다: 앉은 글자들이 환해지며 들썩인다 */
    cheer(k = 1) { hoop.dip.kick(0.55 * k); hoop.wave = { x: 0, y: 0, t: 0, k }; for (const s of ['a', 'v', 'b']) { const l = slots[s]; if (l) { l.glow = Math.max(l.glow, 0.8 * k); l.q.kick(8 * k); } } },
    /** 틀을 저 혼자 까딱인다. k가 크면 골목의 물건까지 크게 기운다 */
    nudge(k = 1) { hoop.nudge = 1.5; hoop.sway = k; },
    /** 틀을 a만큼 들어 돌리려다 도로 떨어뜨린다(돌려 보라는 시범) */
    heave(a, { up = 0.85, stay = 0.45, down = 0.26 } = {}) { if (hoop.hold || hoop.flip) return false; hoop.nudge = 0; hoop.show = { a, up, stay, down, t: 0 }; return true; },
    /** 틀을 스스로 반 바퀴 돌린다(시험, 자판) */
    spinNow() { const w = word() && spinWord(word()); if (!w || !known(w)) return false; hoop.show = null; hoop.turn.to = hoop.base + Math.PI; hoop.flip = { to: hoop.turn.to, word: w }; return true; },
  });
  return S;
}
