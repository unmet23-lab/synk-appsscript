// 종이와 자국. 글은 DOM이라 낭독기가 읽고, 찍힌 자국만 작은 캔버스로 그린다. 자국은 가장자리가 살짝 번지고 농담이 고르지 않으며 막 찍혔을 때 잠깐 젖어 있다.
import { h } from '../dom.mjs';
import { glue } from '../copy.mjs';
import { bundled } from '../lib/text.mjs';
import { fileAt } from './files.mjs';
import { BASE, FACE, spread, widthOf, write } from './stage.mjs';
import { dots, rectOf } from './view.mjs';

export const EASE = 'cubic-bezier(.22,1,.36,1)';
const N = 256;
let spots = null;                                                      // 잉크의 얼룩(빨강 넓은 얼룩, 초록 가장자리 잡음, 파랑 덜 묻은 점)
const pixels = (img, w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, w, h); return x.getImageData(0, 0, w, h).data; };
const picture = (src) => { const img = new Image(); img.src = src; return img.decode().then(() => img); };

/** 잉크로 찍은 모양을 그리기 전에 얼룩을 읽어 둔다. 종이 결은 구울 때 종이색을 입혀 두어 CSS가 바로 깐다(paper/make-paper.py) */
export async function prepare() { spots = pixels(await picture(fileAt('/art/ink.webp')), N, N); }

const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** 그린 모양을 잉크로 찍은 것처럼 바꾼다. draw(x)는 지금 칠색으로 모양을 그린다. blur는 가장자리가 번지는 너비(css px) */
function pressed(w, hgt, blur, draw, { wet = true, dark = .97, force = 0, even = 1 } = {}) {
  const ratio = dots(), W = Math.ceil(w * ratio), H = Math.ceil(hgt * ratio), c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d', { willReadFrequently: true }), far = W * 3 + 40; x.fillStyle = '#000'; x.fillRect(0, 0, W, H); x.globalCompositeOperation = 'lighter';
  for (const [color, r] of [['#0f0', blur], ['#00f', blur * 5]]) { x.shadowColor = color; x.shadowBlur = r * ratio * 2; x.shadowOffsetX = far; x.fillStyle = color; x.save(); x.translate(-far, 0); x.scale(ratio, ratio); draw(x); x.restore(); }
  const d = x.getImageData(0, 0, W, H), p = d.data, gloss = wet ? x.createImageData(W, H) : null, ox = Math.floor(Math.random() * N), oy = Math.floor(Math.random() * N), k = 1.5 / ratio;
  for (let j = 0; j < H; j += 1) for (let i = 0; i < W; i += 1) {
    const at = (j * W + i) * 4, near = p[at + 1] / 255; if (near < .02) { p[at + 3] = 0; continue; }
    const q = ((((j * k + oy) | 0) & 255) * N + (((i * k + ox) | 0) & 255)) * 4, inside = smooth(.72, 1, p[at + 2] / 255);
    const a = smooth(.36, .60, near + (spots[q + 1] / 255 - .5) * .42), body = dark + force * .03 - ((spots[q] / 255 - .5) * .20 * even + inside * .05 + smooth(.60, .80, spots[q + 2] / 255) * (.10 + inside * .22) * (.3 + .7 * even)) * (1 - force * .7);
    p[at] = 9; p[at + 1] = 9; p[at + 2] = 10; p[at + 3] = 255 * a * Math.max(0, Math.min(1, body));
    if (gloss) gloss.data[at + 3] = p[at + 3];
  }
  if (gloss) { // 젖은 잉크의 윤기: 왼쪽 위를 보는 가장자리만 빛난다
    const g = gloss.data, al = (i, j) => p[(Math.max(0, Math.min(H - 1, j)) * W + Math.max(0, Math.min(W - 1, i))) * 4 + 3], s = Math.max(1, Math.round(ratio * .8));
    for (let j = 0; j < H; j += 1) for (let i = 0; i < W; i += 1) { const at = (j * W + i) * 4, own = p[at + 3]; g[at] = g[at + 1] = g[at + 2] = 255; g[at + 3] = own ? Math.max(0, own - al(i - s, j - s)) * .62 : 0; }
  }
  x.globalCompositeOperation = 'source-over'; x.putImageData(d, 0, 0);
  const box = h('span', { class: 'print', 'aria-hidden': 'true', vars: { width: `${w}px`, height: `${hgt}px` } }); box.append(c);
  if (gloss) { const shine = document.createElement('canvas'); shine.width = W; shine.height = H; shine.getContext('2d').putImageData(gloss, 0, 0); shine.className = 'wet'; box.append(shine); }
  return box;
}
/** 말 하나의 자국. 가운데가 글자의 가운데다 */
export function inkWord(text, px, opts = {}) { const font = opts.font ?? FACE, w = (widthOf(text, font) + .5) * px, hgt = px * 1.5; return pressed(w, hgt, Math.max(.32, Math.min(1.05, px * .017)), (x) => write(x, text, w / 2, hgt / 2, px, font), { even: Math.min(1, 62 / px), ...opts }); }
/** 한 줄을 덮는 잉크. 글은 그 위에 희게 남는다 */
export function inkBlock(w, hgt, r = 9) { return pressed(w, hgt, .75, (x) => { x.beginPath(); x.moveTo(r + 2, 2); x.arcTo(w - 2, 2, w - 2, hgt - 2, r); x.arcTo(w - 2, hgt - 2, 2, hgt - 2, r); x.arcTo(2, hgt - 2, 2, 2, r); x.arcTo(2, 2, w - 2, 2, r); x.closePath(); x.fill(); }, { dark: .99, even: .12, force: .5 }); } // 넓은 잉크는 덜 묻은 점이 별처럼 보여 고르게 먹인다

/** 목소리의 먹줄: 말이 커지면 굵어지고 쉬면 가늘어지는 붓 자국. levels는 0~1 */
export function inkRibbon(levels, w, hgt) {
  const n = levels.length, soft = levels.map((v, i) => (v * 2 + (levels[i - 1] ?? 0) + (levels[i + 1] ?? 0)) / 4), y = (i, side) => hgt / 2 + side * Math.max(.75, soft[i] * (hgt / 2 - 2)), x_ = (i) => 1.5 + i * (w - 3) / Math.max(1, n - 1);
  const box = pressed(w, hgt, .42, (x) => { x.beginPath(); x.moveTo(x_(0), y(0, -1)); for (const [side, order] of [[-1, soft.keys()], [1, [...soft.keys()].reverse()]]) for (const i of order) { const j = i + (side < 0 ? 1 : -1); if (j < 0 || j >= n) { x.lineTo(x_(i), y(i, side)); continue; } x.quadraticCurveTo(x_(i), y(i, side), (x_(i) + x_(j)) / 2, (y(i, side) + y(j, side)) / 2); } x.closePath(); x.fill(); }, { wet: false, even: .5 });
  box.classList.add('strip'); return box;
}

/** 튄 잉크 한 방울. 튀어 나간 쪽으로 길쭉하다 */
export function inkDrop(d, turn, long) { const s = d * long + 6; return pressed(s, s, .34, (x) => { x.beginPath(); x.ellipse(s / 2, s / 2, d * long / 2, d / 2, turn, 0, 7); x.fill(); }, { wet: false, even: .4 }); }
/** 확인 표시 하나 */
export function inkCheck(px) { return pressed(px * 1.2, px * 1.2, .5, (x) => { x.strokeStyle = x.fillStyle; x.lineWidth = px * .17; x.lineCap = 'butt'; x.lineJoin = 'miter'; x.beginPath(); x.moveTo(px * .22, px * .62); x.lineTo(px * .50, px * .90); x.lineTo(px * 1.02, px * .26); x.stroke(); }); }
/** 포스터의 한 줄. bits는 [{ text, font, x, hot }]이고 x는 줄 처음에서의 자리(px). 글자마다의 자리를 함께 남겨 나중에 한 자씩 움직일 수 있다 */
export function inkLine(bits, px, W, tall, opts = {}) {
  const pad = px * .10, base = pad + tall / 2 + px * (.012 + BASE), glyphs = bits.flatMap((b, i) => [...(i && b.gap ? [{ ch: ' ', x: 0, w: 0 }] : []), ...spread(b.text, px, b.font).map(([ch, at, w]) => ({ ch, x: pad + b.x + at, y: base, w, px, hot: b.hot, font: b.font }))]);
  const box = pressed(W + pad * 2, tall + pad * 2, Math.max(.36, Math.min(1.05, px * .012)), (x) => { for (const b of bits) write(x, b.text, pad + b.x + widthOf(b.text, b.font) * px / 2, pad + tall / 2 + px * .012, px, b.font); }, { wet: false, ...opts });
  box.classList.add('strip'); box.style.marginLeft = `${-pad}px`; box.style.marginTop = `${-pad}px`; box.glyphs = glyphs; return box;
}

/** 「[[안건]]」은 굵게, 「[[ ]]」은 파인 자리로. 자리에 붙은 조사와 마침표는 떨어지지 않는다. wide는 자리의 폭(em) */
export function sentence(text, { wide = 3, lang = 'ko' } = {}) {
  const slots = [], parts = bundled(glue(lang, text).split(/(\[\[[^\]]*\]\])/).filter(Boolean).map((x) => { const held = /^\[\[\s*(.*?)\s*\]\]$/.exec(x); return held ? [held[1] || '\0', true] : [x, false]; }));
  const kids = parts.map((x) => {
    if (!Array.isArray(x)) return x;
    const [before, word, after] = x; let mid;
    if (word === '\0' || /^\d$/.test(word)) { mid = slotOf(wide); slots.push(mid); } else mid = h('b', {}, word);
    return h('span', { class: 'held' }, before || null, mid, after || null);
  });
  return { kids, slots };
}
/** 이야기가 벌어지는 곳의 사진. 다 받은 뒤에 잉크 밀대가 지나가듯 위에서부터 찍힌다 */
export const photo = (place) => h('img', { src: fileAt(`/img/room-${place}-1200.webp`), alt: '', onload: (e) => { e.currentTarget.dataset.on = '1'; } });
/** 종이가 눌려 파인 자리. 찍기 전에는 비어 있고, 찍으면 말의 폭으로 오므라든다 */
export const slotOf = (wide) => h('span', { class: 'slot', role: 'img', 'aria-label': '빈칸', vars: { '--w': `${wide}em` } });
export const middle = (el) => { const r = rectOf(el); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
/** 글줄을 지금 나뉜 그대로 붙든다. 찍는 순간 빈자리가 오므라들어도 뒤의 낱말이 윗줄로 튀어 오르지 않는다 */
export function pin(line) {
  if (!line || line.dataset.pinned) return; const bits = [], put = (node, at, r) => { if (r?.width) bits.push({ node, at, y: r.top + r.height / 2 }); };
  const walk = (el) => {
    for (const node of el.childNodes) {
      if (node.nodeType === 3) for (const m of node.data.matchAll(/[^ ]+/g)) { const r = document.createRange(); r.setStart(node, m.index); r.setEnd(node, m.index + m[0].length); put(node, m.index, r.getClientRects()[0]); }
      else if (node.nodeType === 1) { if (node.matches('.held, .tick, .slot, b')) put(node, 0, node.getClientRects()[0]); else walk(node); }
    }
  }; walk(line); const far = .6 * parseFloat(getComputedStyle(line).fontSize);
  for (let i = bits.length - 1; i > 0; i -= 1) if (bits[i].y - bits[i - 1].y > far) (bits[i].at ? bits[i].node.splitText(bits[i].at) : bits[i].node).before(h('br', { 'data-pin': '1' }));
  line.dataset.pinned = '1';
}
/** 말을 찍고 나면 글자가 설 자리. 빈자리는 찍히는 순간 말의 폭으로 오므라드니, 미리 오므려 재고 되돌린다. 젤리가 이리로 떨어져야 뗐을 때 글자가 튀지 않는다 */
export function landing(slot, word) {
  pin(slot.closest('.line, .ko')); const css = slot.style, was = css.getPropertyValue('--w'), full = slot.dataset.full; delete slot.dataset.slide; css.setProperty('--w', `${widthOf(word) + .06}em`); slot.dataset.full = '1'; const r = rectOf(slot);
  if (was) css.setProperty('--w', was); else css.removeProperty('--w'); if (!full) delete slot.dataset.full; void slot.offsetWidth; slot.dataset.slide = '1'; return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
}
/** 자리에 말을 찍는다 */
export function printIn(slot, word, opts = {}) {
  const px = opts.px ?? parseFloat(getComputedStyle(slot).fontSize), ink = opts.ink ?? inkWord(word, px, opts);
  slot.replaceChildren(ink, h('span', { class: 'vh' }, word)); slot.style.setProperty('--w', `${widthOf(word, opts.font ?? FACE) * px / parseFloat(getComputedStyle(slot).fontSize) + .06}em`);
  slot.removeAttribute('role'); slot.removeAttribute('aria-label'); slot.dataset.full = '1';
  setTimeout(() => ink.querySelector('.wet')?.remove(), 1500);
  return ink;
}

/** 두루마리처럼 위로 밀려 올라가는 종이. sheet는 한 화면 몫이다 */
export function createPaper(root, { sound, calm }) {
  let now = null, veil = 0;
  const paper = {
    get now() { return now; },
    /** 다음 장을 아래에서 밀어 올린다. over를 주면 새 장이 앞 장 바로 밑에 놓이고, over.leave()를 부를 때 앞 장이 옅어지며 걷힌다 */
    feed(sheet, { edge, quiet = false, over = null } = {}) {
      const was = now, tall = root.clientHeight;
      // 큰 화면에서 사진이 맨 위까지 찍힌 장은 위 띠 아래를 가리지 않는다
      const cover = (...list) => { root.toggleAttribute('data-photo', list.some((s) => s?.matches('.s-scene, .s-today, .sided'))); root.toggleAttribute('data-dark', list.some((s) => s?.matches('.s-wall'))); root.toggleAttribute('data-full', list.some((s) => s?.matches('.s-way'))); }; now = sheet; sheet.classList.add('sheet'); cover(was, sheet); if (edge) sheet.style.setProperty('--edge', `${edge}px`);
      root.append(sheet); if (!was) return Promise.resolve(); setTimeout(() => cover(now), calm() ? 0 : 400);
      was.inert = true;
      if (over) { root.insertBefore(sheet, was); over.leave = () => { was.toggleAttribute('data-leaving', true); was.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 230, easing: 'ease-out', fill: 'both' }).finished.then(() => was.remove(), () => was.remove()); }; return Promise.resolve(); }
      if (calm()) { was.remove(); return Promise.resolve(); }
      if (!quiet) sound('slide', { gain: .55 });
      root.toggleAttribute('data-feed', true); clearTimeout(veil); veil = setTimeout(() => root.toggleAttribute('data-feed', false), 210); // 앞 장의 글이 위 띠에 닿으며 옅어진다
      const by = Math.min(tall, parseFloat(was.style.getPropertyValue('--edge')) || tall), move = { duration: 380, easing: EASE, fill: 'both' };
      was.animate([{ transform: 'none' }, { transform: `translate3d(0,${-by}px,0)` }], move).finished.then(() => was.remove(), () => was.remove());
      const into = sheet.animate([{ transform: `translate3d(0,${by}px,0)` }, { transform: 'none' }], move);
      return into.finished.then(() => into.cancel(), () => {});
    },
    /** 끝까지 꾹 눌러 찍거나 잇달아 맞히면 잉크가 몇 방울 튄다. 드문드문, 크기는 저마다 다르다 */
    splash(at, w, hgt, many = 4 + Math.floor(Math.random() * 3)) {
      const box = now?.querySelector('.in'); if (!box || calm() || now.matches('.s-poster')) return; // 포스터에서는 글 사이에 떨어진 방울이 마침표로 보인다
      const r = rectOf(box), n = many; let turn = Math.random() * 6.28;
      for (let i = 0; i < n; i += 1) {
        turn += 6.28 / n * (.62 + Math.random() * .76); const far = 5 + Math.random() ** 1.5 * 40, x = at.x + Math.cos(turn) * (w / 2 + far) - r.left, y = at.y + Math.sin(turn) * (hgt / 2 + far * .8) - r.top; if (x < 6 || x > r.width - 6 || y < 60 || y > r.height - 8) continue;
        const drop = inkDrop(1.7 + Math.random() ** 2 * 5.4, turn, 1.05 + Math.random() * .7); drop.classList.add('drop'); Object.assign(drop.style, { left: `${x + box.scrollLeft}px`, top: `${y + box.scrollTop}px` }); box.append(drop);
        drop.animate([{ transform: `translate(calc(-50% - ${Math.cos(turn) * far * .7}px), calc(-50% - ${Math.sin(turn) * far * .6}px)) scale(.5)` }, { transform: 'translate(-50%, -50%)' }], { duration: 95, easing: 'cubic-bezier(.1,.7,.3,1)' });
      }
    },
    /** 찍는 순간 종이가 상에 눌린다 */
    jolt(power = 1) { if (!calm() && now) now.animate([{ transform: 'none' }, { transform: `translate3d(0,${2.6 * power}px,0) scale(${1 - .0022 * power})` }, { transform: `translate3d(0,${-.7 * power}px,0)` }, { transform: 'none' }], { duration: 190, easing: 'cubic-bezier(.2,.8,.3,1)' }); },
  };
  return paper;
}
/** 말이 지나가는 대로 낱말이 하나씩 찍혀 나온다. keep에 든 말은 굵다. 답: show(0~1) */
export function ticker(el, text, lang = 'ko', keep = []) {
  const thick = keep.map((w) => [text.indexOf(w), w.length]).filter(([at]) => at >= 0);
  const words = glue(lang, text).split(/( )/).filter(Boolean), all = [...text].length; let at = 0;
  const bits = words.map((w) => { const span = w === ' ' ? null : h('span', { class: thick.some(([a, n]) => at < a + n && at + w.length > a) ? 'tick keep' : 'tick' }, w), from = at / all; at += [...w.replaceAll('\u2060', '')].length; return [span ?? ' ', from]; });
  el.replaceChildren(...bits.map(([b]) => b));
  const spans = bits.filter(([b]) => b !== ' ');
  return (t) => { for (const [b, from] of spans) if (t >= from * .97 && !b.dataset.on) b.dataset.on = '1'; };
}
