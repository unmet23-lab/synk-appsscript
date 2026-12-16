// 미리 서울 — 낱자마다 색과 움직임을 따로 주는 펠트 글자 (2026-12-15)
//
// 글자 모양은 assets/glyph/의 두 파일(SUIT의 획 윤곽선을 낱자마다 묶은 것, build/glyph_paths.py)에서 오고,
// 펠트 결은 옛 앱과 같은 glyphs.mjs의 felted()가 입힌다. 그림에는 글자를 굽지 않으므로 낱말이 바뀌어도 그림은 그대로 쓴다.
import { DPR, felS, felted } from './glyphs.mjs';
import { isSyllable, split } from './lib/compose.mjs';

const EM = 1000;
const ADV = 874; // SUIT 한글 한 글자의 너비
const MID = 515; // 글자 잉크의 세로 가운데
let PATHS = {};
export async function loadPaths(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`글자 모양을 받지 못했다: ${r.status}`);
  PATHS = { ...PATHS, ...(await r.json()) };
}
// 앱을 열 때는 한 주에 나오는 글자만 받는다(100KB). 이름처럼 무엇이 올지 모르는 글자는 첫 화면이 선 뒤에 한꺼번에 받는다(1MB)
let whole = null;
export const loadAllPaths = () => (whole ??= loadPaths('assets/glyph/paths-all.json').catch((e) => { whole = null; console.warn(e); }));
export const hasPaths = (ch) => Boolean(PATHS[ch]);
const LATIN = { 0: 653, 1: 436, 2: 583, 3: 597, 4: 621, 5: 608, 6: 608, 7: 570, 8: 599, 9: 608, ',': 304, '.': 283, ':': 303, '?': 569, '!': 355, ' ': 300 }; // SUIT 굵기 760의 너비
const advance = (ch) => (isSyllable(ch) || /[ㄱ-ㅣ]/.test(ch) ? ADV : LATIN[ch] ?? 600);
export const widthOf = (text, px) => ([...text].reduce((a, ch) => a + advance(ch), 0) * px) / EM;

function canvasOf(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * DPR)); c.height = Math.max(1, Math.round(h * DPR));
  c.style.width = `${w}px`; c.style.height = `${h}px`;
  return c;
}
// 글자 하나의 낱자들을 (x, y)를 왼쪽 위로 하는 px 크기 네모에 칠한다. pick이 있으면 그 낱자만
function paint(g, ch, x, y, px, colorOf, pick = null) {
  const d = PATHS[ch];
  if (!d) {
    if (pick != null && pick !== 0) return;
    const color = colorOf(0);
    if (!color) return;
    g.font = `760 ${px}px "SUIT Variable"`; g.textBaseline = 'middle'; g.fillStyle = color;
    g.fillText(ch, x, y + px / 2 + px * .03);
    return;
  }
  d.forEach((path, i) => {
    if (pick != null && pick !== i) return;
    const color = colorOf(i);
    if (!color) return;
    g.save(); g.translate(x, y + px / 2 - (MID * px) / EM); g.scale(px / EM, px / EM);
    g.fillStyle = color; g.fill(new Path2D(path)); g.restore();
  });
}

// 한 줄 글자의 결 세기는 글자 크기를 넘지 않게 한다. 캔버스 너비로만 재면 긴 줄의 작은 글자에 가장 센 흐림이 걸려 가로획과 ㅇ이 사라졌다(12-16)
const lineFelt = (c, px) => Math.min(felS(c), px / 50);

// 멈춰 있는 글자 한 줄. color: 색 하나, 또는 (몇째 글자, 몇째 낱자, 낱자) → 색
// s: 펠트 결의 크기. 주지 않으면 줄 너비를 따른다(lineFelt). 낱말 여럿을 나란히 둘 때는 같은 값을 주어 긴 낱말만 흐려지지 않게 한다
export function ink(text, px, color, { felt = true, k = .55, pad = Math.ceil(px * .08), s = null } = {}) {
  const w = widthOf(text, px) + pad * 2, h = px + pad * 2;
  const c = canvasOf(w, h);
  const g = c.getContext('2d', { willReadFrequently: false });
  g.scale(DPR, DPR);
  let x = pad;
  [...text].forEach((ch, i) => {
    const parts = split(ch);
    paint(g, ch, x, pad, px, (p) => (typeof color === 'function' ? color(i, p, parts[p]) : color));
    x += (advance(ch) * px) / EM;
  });
  g.setTransform(1, 0, 0, 1, 0, 0);
  if (felt) felted(c, k, s ?? lineFelt(c, px));
  c.setAttribute('aria-hidden', 'true');
  return c;
}

// 낱자마다 따로 불이 들어오는 글자 한 줄. 판(host)의 가운데에 선다
//   set(글자 번호, 낱자 번호, 색, { pop }) 로 낱자 하나의 색을 바꾼다
export function liveWord(text, px, { color, shadow = 'dark', k = .55 } = {}) {
  const pad = Math.ceil(px * .12);
  const root = document.createElement('span');
  root.className = `lw ${shadow}`;
  root.style.width = `${widthOf(text, px)}px`;
  root.style.height = `${px}px`;
  const slots = [];
  let x = 0;
  [...text].forEach((ch, i) => {
    const n = Math.max(1, PATHS[ch]?.length ?? 1);
    const row = [];
    for (let p = 0; p < n; p += 1) {
      const s = document.createElement('span');
      s.className = 'pc';
      s.style.left = `${x - pad}px`; s.style.top = `${-pad}px`; s.style.width = s.style.height = `${px + pad * 2}px`;
      root.appendChild(s);
      row.push({ el: s, color: null });
    }
    slots.push(row);
    x += (advance(ch) * px) / EM;
  });
  function set(i, p, next, { pop = false, quiet = false } = {}) {
    const slot = slots[i]?.[p];
    if (!slot || slot.color === next) return;
    const c = canvasOf(px + pad * 2, px + pad * 2);
    const g = c.getContext('2d');
    g.scale(DPR, DPR);
    paint(g, [...text][i], pad, pad, px, () => next, slots[i].length === 1 ? null : p); // 조각이 하나뿐인 글자는 늘 통째로 그린다: 글자 모양을 나중에 받아도 사라지지 않는다
    g.setTransform(1, 0, 0, 1, 0, 0);
    felted(c, k);
    const old = slot.el.firstChild;
    slot.el.appendChild(c);
    slot.color = next;
    if (quiet || !old) { old?.remove(); } else {
      c.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' });
      setTimeout(() => old.remove(), 270);
    }
    if (pop && !quiet) slot.el.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.09)', offset: .4 }, { transform: 'scale(1)' }], { duration: 360, easing: 'cubic-bezier(.3,1,.4,1)' });
  }
  [...text].forEach((_, i) => slots[i].forEach((__, p) => set(i, p, typeof color === 'function' ? color(i, p) : color, { quiet: true })));
  return {
    el: root, text, px, set,
    slot: (i, p) => slots[i]?.[p]?.el, // 글자 모양을 못 받은 글자는 조각이 하나뿐이라 없는 자리일 수 있다
    all(next, opt) { slots.forEach((row, i) => row.forEach((__, p) => set(i, p, typeof next === 'function' ? next(i, p) : next, opt))); },
    count: slots.map((r) => r.length),
  };
}

// 글자판에 꽂는 조각 하나: 크림색 펠트 판에 짙은 글자. 같은 조각은 한 번만 그려 두고 베껴 쓴다
const TILES = new Map();
export function tile(text, w, h, { base = '#F1E6D2', color = '#2A1F19', px = h * .62 } = {}) {
  const key = [text, w, h, base, color, px].join('|');
  if (!TILES.has(key)) {
    const c = canvasOf(w, h);
    const g = c.getContext('2d');
    g.scale(DPR, DPR); g.fillStyle = base; g.beginPath(); g.roundRect(1.5, 1.5, w - 3, h - 3, Math.min(10, h * .16)); g.fill();
    g.setTransform(1, 0, 0, 1, 0, 0);
    felted(c, .42);
    const letters = ink(text, px, color, { pad: 2, k: .5 });
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(letters, Math.round((c.width - letters.width) / 2), Math.round((c.height - letters.height) / 2));
    TILES.set(key, c);
  }
  const src = TILES.get(key);
  const c = canvasOf(w, h);
  c.getContext('2d').drawImage(src, 0, 0);
  c.setAttribute('aria-hidden', 'true');
  return c;
}
