// 남색 천 한 장: 가방 속(만든 것과 아직 못 찾은 것의 그림자)과 장면 고르기.
// 그림은 골목과 같은 빛으로 그리고, 그 위에 투명한 단추를 겹쳐 자판과 읽어 주는 기계도 함께 쓴다.
import { spring, clamp, mix } from './motion.mjs';
import { toScreen } from './layout.mjs';
import { WORDS, SHELF } from './words.mjs';
import { lit, SELF, FLAME } from './stage.mjs';

/** 장면 넷: [이름, 한국어, 몽골어, 영어] */
export const SCENES = [['first', '첫날', '1 дэх өдөр', 'Day 1'], ['play', '마음대로', 'Чөлөөтэй тоглох', 'Free play'], ['particle', '둘째 주', '2 дахь долоо хоног', 'Week 2'], ['tail', '4급', '4-р түвшин', 'Level 4']];
const DARK = [0.004, 0.006, 0.016], PLAIN = [1, 1, 1];
const el = (tag, cls, label) => { const e = document.createElement(tag); if (cls) e.className = cls; if (tag === 'button') e.type = 'button'; if (label) e.setAttribute('aria-label', label); return e; };
/** 큰 그림이 이미 올라와 있으면 그것으로 일렁인다 */
const LIVE = new Set(['fire', 'water']);

export function createMenu({ host, canvas, stage, art, sound, lang = 'en', on = {} }) {
  const Q = { open: null, k: spring(0, 1.9, 0.82), here: 'first', lit: new Set(['first', 'play']), made: new Set(), badges: false }, g = lang === 'mn' ? 2 : 3;
  const bar = host.appendChild(el('nav', 'ui')), sheet = host.appendChild(el('section', 'cloth')); sheet.hidden = true; sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-modal', 'true');
  const badge = (set, label, act) => { const b = bar.appendChild(el('button', 'hit', label)), q = { set, b, s: spring(1, 6, 0.32), y: spring(0, 3, 0.28), in: spring(0, 2.6, 0.5), x: 0, at: 0 }; b.addEventListener('click', () => { sound.open(true); q.s.kick(-3.4); act(q); }); return q; };
  const map = badge('u_map', '장면 고르기', () => (Q.open === 'map' ? Q.close() : Q.show('map'))), snd = badge(sound.muted ? 'u_off' : 'u_snd', '소리', () => { const off = !sound.muted; sound.mute(off); snd.set = off ? 'u_off' : 'u_snd'; snd.b.setAttribute('aria-pressed', String(!off)); if (!off) sound.play('pop'); }); snd.b.setAttribute('aria-pressed', String(!sound.muted));
  let v = null, cells = [], box = null, shut = null, t = 0, back = null, call = 0;
  const pin = (b, x, y, w, h) => { const [px, py] = toScreen(v, x, y); Object.assign(b.style, { left: `${px + off[0]}px`, top: `${py + off[1]}px`, width: `${w * v.k}px`, height: `${h * v.k}px` }); }; let off = [0, 0];

  /** 화면이 바뀌면 단추와 천의 자리를 다시 잡는다 */
  Q.place = (view) => {
    v = view; const r = canvas.getBoundingClientRect(), h = host.getBoundingClientRect(); off = [r.left - h.left, r.top - h.top]; const d = Math.max(0.20, 40 / v.k), right = v.left + v.w * (r.width < h.width - 2 ? 0.925 : 1) - 0.055 - d / 2, y = v.top - 0.045 - d / 2, tap = Math.max(d, 44 / v.k), tall = v.side && y - d / 2 < 1.62;      // 넓고 낮은 화면에서는 두 단추를 위아래로 놓아 「옷」 간판을 가리지 않는다
    for (const [i, q] of [snd, map].entries()) { q.x = right - (tall ? 0 : i * (d + 0.05)); q.at = y - (tall ? i * (d + 0.05) : 0); q.d = d; pin(q.b, q.x, q.at, tap, tap); } if (Q.open) build(Q.open);
  };
  /** 천에 놓일 것들의 자리 */
  function build(kind) {
    const wide = v.side, floor = v.top - v.h, set = wide ? 'cloth_w' : 'cloth_t', w = wide ? 4.26 : 1.84, h = wide ? 1.16 : 1.84, room = -0.13 - floor, z = Math.min((v.w - 0.06) / w, room / h, 1.12), cx = wide ? clamp(0.22, v.left + w * z / 2 + 0.03, v.left + v.w - w * z / 2 - 0.03) : v.left + v.w / 2, cy = floor + room / 2;
    box = { set, z, x: cx, y: cy, w: w * z, h: h * z }; sheet.replaceChildren(); cells = []; sheet.setAttribute('aria-label', kind === 'bag' ? '가방 속' : '장면 고르기'); sheet.style.setProperty('--cell', `${clamp(v.k * z * 0.062, 11, 17)}px`);
    const put = (c, x, y, cw, ch) => { c.x = x; c.y = y; c.w = cw; c.h = ch; c.s = spring(0, 5, 0.42); c.late = cells.length * (kind === 'bag' ? 0.011 : 0.05); c.b = sheet.appendChild(el('button', `hit cell${kind === 'map' ? ' card' : ''}`, c.label)); pin(c.b, x, y, cw, ch); if (c.ko) { const s = c.b.appendChild(el('span', 'n')); s.append(Object.assign(document.createElement('b'), { textContent: c.ko, lang: 'ko' })); if (c.sub) s.append(Object.assign(document.createElement('i'), { textContent: c.sub })); if (c.scene) { s.style.top = `${(ch / 2 - 0.065 + 0.315 * cardZ(c)) * v.k + 2}px`; s.style.bottom = 'auto'; } } c.b.addEventListener('click', () => { sound.open(true); c.s.kick(-5); c.act(); }); c.b.addEventListener('pointerdown', () => c.s.kick(3)); cells.push(c); };
    if (kind === 'bag') {
      const cols = wide ? 10 : 5, rows = SHELF.length / cols, cw = (box.w - 0.20 * z) / cols, ch = (box.h - 0.18 * z) / rows;
      SHELF.forEach((word, i) => { const has = Q.made.has(word); put({ word, has, label: has ? word : '아직 못 만난 말', ko: has ? word : null, act: () => { Q.close(); on.take?.(word, has); } }, box.x + ((i % cols) - (cols - 1) / 2) * cw, box.y - (Math.floor(i / cols) - (rows - 1) / 2) * ch, cw, ch); });
    } else {
      const cols = wide ? 4 : 2, rows = 4 / cols, cw = (box.w - 0.16 * z) / cols, ch = (box.h - 0.12 * z) / rows;
      SCENES.forEach((q, i) => put({ scene: q[0], label: `${q[1]}, ${q[g]}`, ko: q[1], sub: q[g], act: () => { Q.close(true); on.go?.(q[0]); } }, box.x + ((i % cols) - (cols - 1) / 2) * cw, box.y - (Math.floor(i / cols) - (rows - 1) / 2) * ch, cw, ch));
    }
    const b = el('button', 'hit shut', '닫기'); shut = { b, x: box.x + box.w / 2 - 0.045, y: box.y + box.h / 2 - 0.045, s: spring(0, 5, 0.4), d: Math.max(0.19, 38 / v.k) }; const tap = Math.max(shut.d, 46 / v.k); sheet.appendChild(b); pin(b, shut.x, shut.y, tap, tap); b.addEventListener('click', () => { sound.open(true); Q.close(); });
  }
  Q.show = (kind) => {
    if (!v || Q.open === kind) return; Q.open = kind; back = document.activeElement; for (const n of ['ui', 'icons', 'tiles', v.side ? 'cloth-w' : 'cloth-t']) art.sheet(n).catch(() => {}); build(kind); sheet.hidden = false; void sheet.offsetWidth; sheet.classList.add('on'); Q.k.to = 1; t = 0; sound.play('brush', { rate: 0.8, gain: 0.8 }); on.open?.(kind); if (kind === 'map') { call = 0; } if (back?.matches?.(':focus-visible')) cells[0]?.b.focus();
  };
  Q.close = (quiet) => { if (!Q.open) return; Q.open = null; Q.k.to = 0; sheet.classList.remove('on'); sheet.hidden = true; if (!quiet) sound.play('brush', { rate: 1.1, gain: 0.5 }); if (back?.isConnected && back !== document.body) back.focus?.({ preventScroll: true }); on.shut?.(); };
  /** 다음 장면이 열렸다: 그 카드에 불이 켜지고, 눌러 볼 때까지 이따금 배지가 뛴다 */
  Q.call = (scene) => { Q.badges = true; if (Q.lit.has(scene)) return; Q.lit.add(scene); call = 1.2; };
  /** 천 밖을 누르면 닫힌다 */
  Q.down = (x, y) => { if (!Q.open) return false; if (!box || Math.abs(x - box.x) > box.w / 2 || Math.abs(y - box.y) > box.h / 2) Q.close(); return true; };
  Q.step = (dt) => {
    t += dt; Q.k.step(dt); snd.in.to = 1; map.in.to = Q.badges ? 1 : 0; map.b.hidden = !Q.badges; for (const q of [snd, map]) for (const s of [q.s, q.y, q.in]) s.step(dt); if (call && !Q.open) { call -= dt; if (call <= 0) { call = 7; map.y.kick(-17); map.s.kick(5); sound.play('pop', { gain: 0.45, rate: 1.2 }); } }
    for (const c of cells) { c.s.to = Q.open && t > 0.10 + c.late ? 1 : Q.open ? 0 : c.s.to; c.s.step(dt); } if (shut) { shut.s.to = Q.open && t > 0.22 ? 1 : 0; shut.s.step(dt); }
  };

  // ── 그리기 ──
  const shadow = (gl, view, s, f, q, a = 0.5, blur = 1.6) => gl.sprite(view, s, f, { ...q, x: q.x + 0.008, y: q.y - 0.018 }, lit(0, []), { blur, tint: [0, 0, 0], alpha: a });
  /** 물건 하나를 네모 안에 앉힌다: 밑동을 바닥에 맞춘다 */
  function item(gl, view, set, i, x, y, w, h, k, o = {}) {
    const small = art.where(`i_${set}`) ? `i_${set}` : set, s = (LIVE.has(set) && art.sets[set]) || art.sets[small]; if (!s) { art.want(small); return; } const f = s.f[i % s.n], z = Math.min(w / (f[5] - f[4]), h / (f[7] - f[6])) * k, at = { x: x - (f[4] + f[5]) / 2 * z * (o.face ?? 1), y: y - h / 2 - f[6] * z + (o.lift ?? 0), sx: z * (o.face ?? 1), sy: z, turn: o.turn ?? 0 }, fire = /^fire/.test(set);
    if (o.dark) { gl.sprite(view, s, f, at, lit(0, []), { blur: 0.9, tint: DARK, alpha: 0.62 * Math.min(1, k) }); return; }
    if (!fire) shadow(gl, view, s, f, at, 0.45 * Math.min(1, k)); gl.sprite(view, s, f, at, fire ? lit(0, [], SELF.fire) : lit(0, [...LIGHT], s.self ? PLAIN : null), { wash: fire ? [...FLAME, 0.62] : null, tint: o.tint ?? PLAIN, alpha: Math.min(1, k * 1.4) }); if (fire) gl.dot(view, x, y, w * 0.8, h * 0.8, [1, 0.43, 0.12], 0.10 * k, 2.2, 1);
  }
  let LIGHT = []; const cardZ = (c) => Math.min(c.w * 0.92 / 0.80, (c.h - 0.16) / 0.62);
  /** 장면 카드에 얹는 그림. put(그림, 장, 가로, 세로, 너비, 높이)는 카드 크기에 맞춰 줄고 는다 */
  const PIC = {
    first: (put, b) => { put('fire', Math.floor(b) % 12, 0, 0.01, 0.46, 0.44); },
    play: (put, b) => { put('dal', 0, -0.22, 0.10, 0.22, 0.22); put('bear', 0, 0, -0.01, 0.44, 0.44); put('ball', 0, 0.23, -0.12, 0.19, 0.19, { lift: 0.05 * Math.abs(Math.sin(b * 0.26)) }); },
    particle: (put) => { put('fish', 0, 0.02, 0.10, 0.44, 0.28); put('p_i', 0, -0.14, -0.13, 0.19, 0.21, { turn: 0.10 }); put('p_eul', 0, 0.14, -0.13, 0.19, 0.21, { turn: -0.10 }); },
    tail: (put, b) => { const r = 0.05 * Math.sin(b * 0.4); put('bito', 0, 0, -0.10, 0.40, 0.34); for (let n = 0; n < 4; n += 1) put('bowl', 0, 0.012 + r * (n + 1) * 0.35, 0.095 + n * 0.038, 0.17, 0.065, { turn: r * (n + 1) }); },
  };
  Q.draw = (gl, view) => {
    LIGHT = [[-0.6, 0.8, 0.5, [0.42, 0.60, 1.0], 0.55], [-0.35, 0.94, 0.62, [1.0, 0.90, 0.78], 1.05], [0.6, 0.7, 0.4, [1, 0.72, 0.42], 0.35]]; const cloth = lit(0, LIGHT), k = Q.k.x, u = art.sets, beats = stage.beats();
    if (Q.open && box && !u[box.set]) art.want(box.set);      // 연 채로 창의 꼴이 바뀌면 그 꼴의 천을 부른다
    if (k > 0.004 && box && u[box.set]) {
      const s = u[box.set], y = box.y - (1 - k) * (box.h + 0.5), at = { x: box.x, y, sx: box.z, sy: box.z, turn: (1 - k) * 0.05 }; gl.sprite(view, s, s.f[0], { ...at, y: y - 0.03 }, lit(0, []), { blur: 4.2, tint: [0, 0, 0], alpha: 0.55 }); gl.sprite(view, s, s.f[0], at, cloth, { tint: [0.82, 0.84, 0.92] });
      const dy = y - box.y; for (const c of cells) { const q = Math.max(0, c.s.x); if (q < 0.01) continue; if (c.word) { const W = WORDS[c.word], h = c.h * 0.68, i = c.word === '불' || c.word === '물' ? beats : 0; item(gl, view, W.set, i, c.x, c.y + dy + c.h * (c.has ? 0.13 : 0.06), c.w * 0.80, h, q, { dark: !c.has }); } else {
        const s2 = u.card, here = c.scene === Q.here, dim = Q.lit.has(c.scene) ? PLAIN : [0.62, 0.64, 0.72], z = cardZ(c) * mix(0.8, 1, q), yy = c.y + dy + 0.065; if (s2) { const p = { x: c.x, y: yy, sx: z, sy: z, turn: here ? 0 : 0 }; shadow(gl, view, s2, s2.f[0], p, 0.6, 2.2); gl.sprite(view, s2, s2.f[0], p, cloth, { tint: dim, flash: here ? [0.16, 0.12, 0.06] : undefined }); }
        gl.dot(view, c.x, yy, 0.42 * z, 0.34 * z, [1, 0.62, 0.30], Q.lit.has(c.scene) ? 0.05 : 0.0, 1.8, 1); PIC[c.scene]?.((set, i, dx, dy, w, h, o) => item(gl, view, set, i, c.x + dx * z, yy + dy * z, w * z, h * z, Math.min(1.1, q), o), beats); if (here && u.mongle) item(gl, view, 'mongle', Math.max(0, u.mongle.poses.indexOf(beats % 40 < 2 ? 'frontblink' : 'front')), c.x - 0.33 * z, yy - 0.20 * z, 0.20 * z, 0.22 * z, q); } }
      const e = shut; if (e && e.s.x > 0.02 && u.u_shut) { const z = e.d / 0.26 * e.s.x, p = { x: e.x, y: e.y + dy, sx: z, sy: z }; shadow(gl, view, u.u_shut, u.u_shut.f[0], p, 0.6); gl.sprite(view, u.u_shut, u.u_shut.f[0], p, cloth); }
    }
    for (const q of [snd, map]) { const s = u[q.set], a = clamp(q.in.x, 0, 1.2); if (!s || a < 0.02) continue; const z = q.d / 0.26 * a, w = clamp(q.s.x - 1, -0.3, 0.3), p = { x: q.x, y: q.at + q.y.x * 0.05 + (1 - a) * 0.3, sx: z * (1 + w), sy: z * (1 - w), turn: q.y.v * 0.02 }; shadow(gl, view, s, s.f[0], p, 0.55); gl.sprite(view, s, s.f[0], p, cloth, { flash: q === map && call ? [0.10, 0.08, 0.04] : undefined }); }
  };
  Object.defineProperties(Q, { cells: { get: () => cells }, box: { get: () => box }, calling: { get: () => call > 0 } });
  return Q;
}
