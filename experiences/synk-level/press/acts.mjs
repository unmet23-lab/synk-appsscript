// 찍힌 문장이 제 뜻대로 움직인다. 글자를 한 자씩 종이에서 떼어 내 moves.mjs가 정한 자세로 그리고, 끝나면 찍힌 자리에 그대로 돌려놓는다.
// 글자가 사라지거나 멀리 떠난 자리에만 옅은 자국이 남고, 떠오른 글자 밑에는 그림자가 진다. 윗줄과 아랫줄에 닿기 전에 멈추고, 그래도 겹치면 가만히 있던 글자가 옅어져 비켜 준다. 글은 DOM에 그대로 있어 낭독기에는 아무 일도 없다.
import { h } from '../dom.mjs';
import WORDS from './acts.json';
import { actOf, backOf, cuesOf, longOf, MOVES, pose, rest, sceneOf } from './moves.mjs';
import { BASE, FACE, spread, widthOf } from './stage.mjs';
import { dots, rectOf } from './view.mjs';

const BLANK = /[\s\u00a0\u2060\u200b]/;
const CELL = { side: .24, up: 1.06, down: .36 }, INK = '#0a0a0a';       // 글자 칸의 여백(글자 크기의 배). 그림자가 번질 자리까지 넣는다

/** 한 줄을 글자로 가른다. 답: 글자들과, 띄어쓰기까지 든 글과 그 자리표 */
function cut(line) {
  const base = rectOf(line), glyphs = [], text = [], tall = parseFloat(getComputedStyle(line).lineHeight); let ascent = null;
  const probe = h('span', { vars: { display: 'inline-block', width: '0', height: '0' } }); line.prepend(probe); const floor = rectOf(probe).bottom; probe.remove(); // 글줄의 바닥을 잰다
  const fonts = new Map(), fontOf = (el) => { if (!fonts.has(el)) { const c = getComputedStyle(el); fonts.set(el, { px: parseFloat(c.fontSize), font: `${c.fontWeight} ${c.fontSize} ${c.fontFamily}` }); } return fonts.get(el); };
  const range = document.createRange(), walk = (node, bold) => {
    if (node.nodeType === 3) {
      const { px, font } = fontOf(node.parentElement); let at = 0;
      for (const ch of node.data) {
        const from = at; at += ch.length; if (BLANK.test(ch)) { if (ch !== '\u2060' && ch !== '\u200b') text.push([' ', -1]); continue; }
        range.setStart(node, from); range.setEnd(node, at); const r = range.getBoundingClientRect(), { left, top, width } = rectOf({ getBoundingClientRect: () => r });
        ascent ??= (((floor - top) % tall) + tall) % tall; text.push([ch, glyphs.length]); glyphs.push({ ch, x: left - base.left, y: top + ascent - base.top, w: width, px, font, bold });
      }
      return;
    }
    if (node.nodeType !== 1 || node.classList.contains('vh') || node.classList.contains('ghost') || node.classList.contains('act') || node.hasAttribute('data-still')) return; // 칸 밑의 이름처럼 가만히 있을 글은 그대로 둔다
    if (node.glyphs) { // 포스터의 한 줄: 어느 글자가 어디에 찍혔는지 저가 안다
      const r = rectOf(node), art = node.querySelector('canvas'), res = art.width / r.width, top = r.top - base.top; if (text.length && !node.glue) text.push([' ', -1]);
      for (const g of node.glyphs) { if (BLANK.test(g.ch)) { text.push([' ', -1]); continue; } text.push([g.ch, glyphs.length]); glyphs.push({ ch: g.ch, x: r.left - base.left + g.x, y: top + g.y, w: g.w, px: g.px, bold: g.hot, ink: g.hot, face: g.font, art, wet: null, dry: 1, sx0: g.x * res, res, top }); }
      return;
    }
    if (node.classList.contains('print')) { // 찍힌 자국은 캔버스라 글자의 자리를 다시 셈해 자른다
      const word = node.parentElement.querySelector('.vh')?.textContent ?? '', px = Number(node.dataset.px) || parseFloat(getComputedStyle(node.parentElement).fontSize), r = rectOf(node), [art, wet] = node.querySelectorAll('canvas'), from = r.left - base.left + (r.width - widthOf(word) * px) / 2, k = art.width / r.width, dry = wet ? 1 - Number(getComputedStyle(wet).opacity) : 1;
      for (const [ch, at, w] of spread(word, px)) { if (BLANK.test(ch)) { text.push([' ', -1]); continue; } text.push([ch, glyphs.length]); glyphs.push({ ch, x: from + at, y: r.top - base.top + r.height / 2 + px * BASE, w, px, bold: true, ink: true, face: FACE, art, wet: dry < 1 ? wet : null, dry, sx0: (from + at - (r.left - base.left)) * k, res: k, top: r.top - base.top }); }
      return;
    }
    for (const kid of node.childNodes) walk(kid, bold || node.tagName === 'B');
  };
  walk(line, false);
  // 글줄: 바닥이 비슷한 것끼리 한 줄이다
  const rows = []; for (const g of glyphs) { let n = rows.findIndex((y) => Math.abs(y - g.y) < g.px * .5); if (n < 0) { n = rows.length; rows.push(g.y); } g.row = n; }
  return { glyphs, text };
}
/** 움직일 글자들. on이 없으면 찍힌 말, 찍힌 것이 없으면 굵은 말이다 */
function pickOf({ glyphs, text }, on) {
  if (on) { const at = text.map(([ch]) => ch).join('').indexOf(on); if (at >= 0) { const got = text.slice(at, at + on.length).map(([, n]) => n).filter((n) => n >= 0); if (got.length) return got; } }
  const all = glyphs.map((g, i) => [g, i]), ink = all.filter(([g]) => g.ink), bold = all.filter(([g]) => g.bold), got = (ink.length ? ink : bold.length ? bold : all).map(([, i]) => i); return got;
}

let sheets = null, stencil = null;                                                     // 글자를 모아 둔 그림(또렷한 것, 번진 것). 몸짓마다 다시 쓴다
/** 찍힌 글자 하나를 제 모양대로 오려 낸다. 바짝 붙은 옆 글자의 획이 딸려 오지 않는다 */
function lifted(g, ratio) {
  stencil ??= document.createElement('canvas'); stencil.width = g.cw; stencil.height = g.ch0; const x = stencil.getContext('2d'), s = ratio / g.res, side = CELL.side * g.px * g.res, from = Math.max(0, g.sx0 - side), wide = Math.min(g.art.width - from, g.w * g.res + side * 2), lay = (art) => x.drawImage(art, from, 0, wide, art.height, g.fx - (g.sx0 - from) * s, g.fy - (g.y - g.top) * ratio, wide * s, art.height * s);
  x.font = g.face.replace('1px', `${g.px * ratio}px`); x.textBaseline = 'alphabetic'; x.lineJoin = 'round'; x.lineWidth = .05 * g.px * ratio; x.fillText(g.ch, g.fx, g.fy); x.strokeText(g.ch, g.fx, g.fy);
  x.globalCompositeOperation = 'source-in'; lay(g.art); if (g.wet) { x.globalCompositeOperation = 'source-atop'; x.globalAlpha = 1 - g.dry; lay(g.wet); } return stencil;
}
/** 글자마다 칸을 나눠 한 장에 그려 둔다. 쉬는 자세로 옮겨 그리면 종이의 글자와 같은 점에 앉는다 */
function draw(glyphs, box, ratio) {
  sheets ??= [0, 1].map(() => document.createElement('canvas')); const [sharp, soft] = sheets, most = 2048; let x = 0, y = 0, tall = 0;
  for (const g of glyphs) {
    const X = (g.x - box.left) * ratio, Y = (g.y - box.top) * ratio, left = Math.floor(X - CELL.side * g.px * ratio), top = Math.floor(Y - CELL.up * g.px * ratio), w = Math.ceil((g.w + CELL.side * 2 * g.px) * ratio) + 2, hgt = Math.ceil((CELL.up + CELL.down) * g.px * ratio) + 2;
    if (x + w > most) { x = 0; y += tall; tall = 0; } Object.assign(g, { X, Y, cx0: x, cy0: y, cw: w, ch0: hgt, fx: X - left, fy: Y - top }); x += w; tall = Math.max(tall, hgt);
  }
  for (const c of [sharp, soft]) { c.width = most; c.height = y + tall; }
  const a = sharp.getContext('2d'), b = soft.getContext('2d'); a.textBaseline = 'alphabetic'; a.textAlign = 'left'; a.fillStyle = INK;
  for (const g of glyphs) {
    const ox = g.cx0 + g.fx, oy = g.cy0 + g.fy; if (!g.art) { a.font = g.font.replace(/[\d.]+px/, `${g.px * ratio}px`); a.fillText(g.ch, ox, oy); continue; }
    a.drawImage(lifted(g, ratio), g.cx0, g.cy0);
  }
  const blur = Math.max(1, glyphs[0].px * .055 * ratio); b.shadowColor = INK; b.shadowBlur = blur * 2; b.shadowOffsetX = most * 2; b.drawImage(sharp, -most * 2, 0);
  return { sharp, soft };
}
const clear = (x) => { x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.clearRect(0, 0, x.canvas.width, x.canvas.height); };
/** 글자 하나를 자세대로 놓는다 */
function place(x, g, art, ratio, { alpha, dx = 0, dy = 0, more = null, from = 0, to = 1 }) {
  if (alpha <= .004) return;
  const em = g.px * ratio, r = g.r + (more?.r ?? 0), c = Math.cos(r), n = Math.sin(r), grow = 1 + g.z * .055, sx = g.sx * grow, sy = g.sy * grow, half = g.w * ratio / 2, y0 = Math.round(g.ch0 * from), y1 = Math.round(g.ch0 * to); if (y1 <= y0 || Math.abs(sy) < .004) return;
  const px = g.X + half + (g.dx + dx + (more?.dx ?? 0)) * em, py = g.Y + (g.dy + dy + (more?.dy ?? 0)) * em, k = -g.k; // k는 윗부분을 옆으로 민다
  x.setTransform(c * sx, n * sx, (c * k - n) * sy, (n * k + c) * sy, px, py); x.globalAlpha = Math.min(1, alpha); x.drawImage(art, g.cx0, g.cy0 + y0, g.cw, y1 - y0, -(g.fx + half), -g.fy + y0, g.cw, y1 - y0);
}
/** 제자리를 떠난 만큼(0~1). 조금 흔들리는 글자에는 자국을 두지 않는다. 두 겹으로 번져 보인다 */
const left = (g) => Math.min(1, Math.max(0, (Math.hypot(g.dx, g.dy) - .75) / .5) + (1 - g.o) * 1.1);
const TOP = .80, LOW = .13;                                          // 글줄의 바닥에서 글자의 꼭대기와 발끝까지(글자 크기의 배)
const GIVE = .38;                                                    // 윗줄과 아랫줄의 글자가 납작하게 눌려 내줄 수 있는 몫(제 키의 배)
/** 줄마다 위아래로 움직여도 되는 틈(글자 크기의 배)을 글자에 적는다. 윗줄과 아랫줄이 눌려 내줄 몫까지 넣는다. below는 문장 바로 아래에 놓인 글의 윗선(px)이고, 그 글은 비켜 주지 않는다 */
function roomsOf(glyphs, below) {
  const rows = new Map(); for (const g of glyphs) { const r = rows.get(g.row) ?? { y: g.y, px: 0 }; r.px = Math.max(r.px, g.px); r.y = Math.max(r.y, g.y); rows.set(g.row, r); }
  const all = [...rows.values()], give = (r) => GIVE * TOP * r.px; for (const g of glyphs) { const own = rows.get(g.row), above = Math.max(-Infinity, ...all.filter((r) => r.y < own.y - 2).map((r) => r.y + LOW * r.px - give(r))), under = Math.min(below, ...all.filter((r) => r.y > own.y + 2).map((r) => r.y - TOP * r.px + give(r))); g.roomUp = (g.y - TOP * g.px - above) / g.px; g.roomDown = (under - g.y - LOW * g.px) / g.px; }
}
/** 틈에 다가갈수록 천천히 멈춘다 */
const soft = (v, room) => (room > 3 ? v : Math.max(.12, room) * (1 - Math.exp(-v / Math.max(.12, room))));
/** 떠오르고 커진 글자가 위아래 틈 안에 머물게 한다 */
function hold(g) {
  const tall = Math.max(0, TOP * (g.sy - 1)), up = tall + Math.max(0, -g.dy); if (up > 0) { const q = soft(up, g.roomUp) / up; if (g.dy < 0) g.dy *= q; if (tall) { if (g.sx > 1) g.sx = 1 + (g.sx - 1) * (1 + q) / 2; g.sy = 1 + (g.sy - 1) * q; } }
  if (g.dy > 0) g.dy = soft(g.dy, g.roomDown);
}
const boxOf = (g) => { const w = Math.abs(g.sx) * g.w * (1 + g.z * .055) / 2, x = g.cx + g.dx * g.px, y = g.y + g.dy * g.px; return [x - w, x + w, y - TOP * g.px * g.sy, y + LOW * g.px]; };
/** 기울고 커진 글자의 왼쪽 끝과 오른쪽 끝(px) */
function sidesOf(g) { const c = g.cx + g.dx * g.px, grow = 1 + g.z * .055, w = Math.abs(g.sx * Math.cos(g.r)) * g.w * grow / 2, lean = TOP * g.px * g.sy * grow * (Math.sin(g.r) + g.k * Math.cos(g.r)); return [c - w + Math.min(0, lean), c + w + Math.max(0, lean)]; }
/** 칸에 든 말은 제 칸 안에서 움직인다. 종이 가장자리의 칸은 종이 끝까지가 제 자리다 */
function cellOf(cell, page) { const r = rectOf(cell), all = rectOf(cell.parentElement), left = r.left - all.left < 2 ? page.left : r.left, right = all.right - r.right < 2 ? page.right : r.right; return { top: page.top, bottom: page.bottom, left, width: right - left }; }
const OUTSIDE = new Set(['arrive', 'absent']);                         // 종이 밖에서 들어오는 몸짓은 끝에서 잘려도 된다
/** 종이의 양 끝에 닿은 글자는 거기서 멈추고, 옆에 붙은 글자도 그만큼 덜 간다. 벌어져 있던 틈부터 줄어들고, 그래도 넘치면 줄이 고르게 좁아진다 */
function fence(row, lo, hi) {
  const list = row.filter((g) => g.o > .15), at = list.map(sidesOf); if (!list.length) return; const L = Math.min(...at.map(([a]) => a)), R = Math.max(...at.map(([, b]) => b)); if (L >= lo && R <= hi) return;
  if (R - L > hi - lo) { const f = (hi - lo) / (R - L); for (const g of list) { g.dx += (lo + (g.cx + g.dx * g.px - L) * f - g.cx) / g.px - g.dx; g.sx *= f; } return; }
  const push = (order, over, gap) => { let by = 0; order.forEach((i, n) => { by = Math.max(0, by - (n ? Math.max(0, gap(i, order[n - 1])) : 0), over(i)); list[i].fix += by; }); }, all = [...list.keys()]; for (const g of list) g.fix = 0;
  push(all, (i) => lo - at[i][0], (i, was) => at[i][0] - at[was][1]); for (const g of list) g.fix *= -1; push(all.reverse(), (i) => at[i][1] - hi, (i, was) => at[was][0] - at[i][1]); for (const g of list) g.dx -= g.fix / g.px;
}
/** 말이 위아래 줄로 밀고 들어오면 그 줄의 글자가 들어온 만큼 납작하게 눌려 자리를 내준다. 꼭대기나 바닥은 제자리에 붙어 있다 */
function makeWay(words, all) {
  const on = new Set(words), over = words.filter((g) => g.o > .2).map((g) => [g, boxOf(g)]);
  for (const g of all) {
    if (on.has(g)) continue; let need = 0, up = false;
    for (const [w, [a, b, top, foot]] of over) { if (w.row === g.row) continue; const under = w.y > g.y, gap = Math.max(0, g.x - b, a - g.x - g.w), by = (under ? g.y + LOW * g.px - top : foot - g.y + TOP * g.px) * Math.exp(-((gap / (.5 * g.px)) ** 2)); if (by > need) { need = by; up = under; } }
    if (need > 0) { const k = Math.min(GIVE + .10, need / (TOP * g.px)); g.sy *= 1 - k; if (up) g.dy -= k * TOP; }
  }
}
/** 말끝에 붙은 마침표와 쉼표. 답: [[부호, 따라갈 글자], …] */
const TAIL = /[.,?!]/;
function tailsOf({ glyphs, text }, words) { const n = glyphs.indexOf(words.at(-1)), at = text.findIndex(([, i]) => i === n), out = []; for (let i = at + 1; at >= 0 && i < text.length && text[i][1] >= 0 && TAIL.test(text[i][0]); i += 1) out.push([glyphs[text[i][1]], glyphs[n]]); return out; }
/** 부호가 앞 글자의 오른쪽 아래에 붙은 채 함께 움직인다 */
function follow(p, g) { const by = (p.cx - g.cx) / g.px; Object.assign(p, { dx: g.dx + by * (g.sx * Math.cos(g.r) - 1), dy: g.dy + by * g.sx * Math.sin(g.r), r: g.r, k: 0, sx: g.sx, sy: g.sy, z: g.z, o: g.o }); }
/** 움직이는 말이 가만히 있던 글자를 그래도 덮으면 덮인 만큼 그 글자가 옅어진다 */
function yieldTo(words, all) {
  const on = new Set(words), over = words.filter((g) => g.o > .2 && (Math.abs(g.dy) > .1 || Math.abs(g.dx) > .1 || g.sy > 1.1 || g.sx > 1.1 || g.z > .3)).map(boxOf); if (!over.length) return;
  for (const g of all) { if (on.has(g)) continue; const [a, b, c, d] = boxOf(g); let most = 0; for (const [e, f, p, q] of over) { const x = Math.min(b, f) - Math.max(a, e), y = Math.min(d, q) - Math.max(c, p); if (x > 0 && y > 0) most = Math.max(most, Math.min(1, x / (b - a)) * Math.min(1, y / (d - c))); } if (most > .06) g.o *= 1 - .86 * Math.min(1, (most - .06) / .28); }
}
const cutAt = (g, at) => { const top = CELL.up - .82, all = CELL.up + CELL.down; return (top + at * .94) / all; }; // 글자의 꼭대기 0, 바닥 1을 칸의 자리로
function paint(x, s, arts, ratio) {
  clear(x);
  for (const g of s.all) { const v = left(g); if (v < .02) continue; x.globalAlpha = .07 * v; x.drawImage(arts.sharp, g.cx0, g.cy0, g.cw, g.ch0, g.X - g.fx, g.Y - g.fy, g.cw, g.ch0); } // 종이에 남은 자국
  const list = [...s.others, ...s.w]; for (const g of list) if (g.z > .03) place(x, g, arts.soft, ratio, { alpha: .34 * Math.min(1, g.z * 1.4) * g.o, dx: .05 * g.z, dy: .11 * g.z });
  for (const g of list) { if (g.cut === null || g.cut === undefined) { place(x, g, arts.sharp, ratio, { alpha: g.o }); continue; } const at = cutAt(g, g.cut); place(x, g, arts.sharp, ratio, { alpha: g.o, from: at }); place(x, g, arts.sharp, ratio, { alpha: g.o * g.up.o, to: at, more: g.up }); }
}

/** 사라졌던 글자가 모두 다시 보이는 때(초). 사라지는 글자가 없으면 0이다 */
const seenOf = (list) => Math.max(0, ...list.map(([name, , at]) => { const back = backOf(name); return back ? (at || 0) + back : 0; }));
/** 이어지는 몸짓이 다 끝나는 때(초) */
const spanOf = (list) => Math.max(0, ...list.map(([name, , at]) => (at || 0) + longOf(name)));

export function createActs({ sound, paper, calm, buzz }) {
  let now = null;
  /** 몸짓을 놓을 채비. 답: 때(초)를 주면 그 순간을 그리는 손잡이 */
  function stageOf(line, list) {
    const got = cut(line); if (!got.glyphs.length) return null;
    const base = rectOf(line), page = rectOf((line.matches('.poster') ? line.parentElement : line.closest('.in, .sheet')) ?? line), cell = line.closest('.proofs li'), inn = cell ? cellOf(cell, page) : page, em = Math.max(...got.glyphs.map((g) => g.px)), area = got.glyphs.reduce((sum, g) => sum + (g.w + CELL.side * 2 * g.px) * (CELL.up + CELL.down) * g.px, 0) * 1.35, ratio = Math.min(dots(), Math.max(1, Math.sqrt(5e6 / area))), snap = (v) => Math.floor(v * ratio) / ratio, y = got.glyphs.map((g) => g.y), top = Math.max(inn.top, base.top + Math.min(...y) - 2.9 * em), bottom = Math.min(inn.bottom, base.top + Math.max(...y) + 2.4 * em);
    const box = { left: snap(inn.left) - base.left, top: snap(top) - base.top, w: inn.width, h: bottom - top }, c = h('canvas', { class: 'act', 'aria-hidden': 'true' }); c.width = Math.ceil(box.w * ratio); c.height = Math.ceil(box.h * ratio); Object.assign(c.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${c.width / ratio}px`, height: `${c.height / ratio}px` });
    const next = [...(line.parentElement?.children ?? [])].find((el) => el !== line && el.compareDocumentPosition(line) & 2 && el.offsetHeight > 4 && el.textContent.trim() && getComputedStyle(el).opacity > .1); roomsOf(got.glyphs, cell ? rectOf(cell).bottom - base.top : next ? rectOf(next).top - base.top : Infinity);
    const scenes = list.map(([name, on, at]) => ({ name, at, s: sceneOf(got.glyphs, pickOf(got, on), { min: box.left + 6, max: box.left + box.w - 6 }) })), arts = draw(got.glyphs, box, ratio), x = c.getContext('2d'), long = Math.max(...scenes.map(({ name, at }) => at + longOf(name)));
    const tails = scenes.flatMap(({ s }) => tailsOf(got, s.w)), busy = [...new Set([...scenes.flatMap(({ s }) => s.w), ...tails.map(([p]) => p)])], open = new Set(scenes.filter(({ name }) => OUTSIDE.has(name)).map(({ s }) => s.row)), rows = [...new Set(got.glyphs.map((g) => g.row))].filter((r) => !open.has(r)).map((r) => got.glyphs.filter((g) => g.row === r)), ends = got.glyphs.map((g) => sidesOf(rest(g) ?? g)), lo = Math.min(box.left + 6, ...ends.map(([a]) => a)), hi = Math.max(box.left + box.w - 6, ...ends.map(([, b]) => b)); // 제자리가 이미 끝에 붙은 글자는 제자리까지는 간다
    const show = (t) => { got.glyphs.forEach(rest); for (const { name, at, s } of scenes) pose(s, name, t - at); got.glyphs.forEach(hold); for (const [p, g] of tails) follow(p, g); for (const row of rows) fence(row, lo, hi); makeWay(busy, got.glyphs); yieldTo(busy, got.glyphs); paint(x, scenes[0].s, arts, ratio); };
    return { canvas: c, long, show, cues: scenes.flatMap(({ name, at, s }) => cuesOf(s, name).map(([t, ...rest_]) => [t + at, ...rest_])).sort((a, b) => a[0] - b[0]) };
  }
  const cue = ([, name, gain = 1, rate = 1], soft) => { if (name === 'note') sound.note(gain, 0); else if (name === 'jolt') paper.jolt(gain); else if (name === 'buzz') buzz(gain); else sound.play(name, { gain: gain * soft, rate }); };
  return {
    of: (q) => actOf(q, WORDS),
    /** 줄 하나를 움직인다. late초 뒤에 시작하고, soft는 소리의 크기(말소리와 겹칠 때 줄인다). 답: long(끝나는 때, 초), back(사라졌던 글자가 다 돌아오는 때, 초), done(끝나면 풀린다), end(바로 제자리로), hush(그림은 두고 소리만 그친다) */
    play(line, list, { late = 0, soft = 1 } = {}) {
      now?.end(); if (calm() || !line?.isConnected || !list?.length) return { long: 0, back: 0, done: Promise.resolve(), end() {}, hush() {} };
      let raf = 0, timer = 0, stage = null, mute = false, free; const done = new Promise((r) => { free = r; }), size = [line.offsetWidth, line.offsetHeight];
      const end = () => { if (now === me) now = null; cancelAnimationFrame(raf); clearTimeout(timer); delete line.dataset.act; stage?.canvas.remove(); stage = null; free(); }, gone = seenOf(list), me = { long: late + spanOf(list), back: gone ? late + gone : 0, done, end, hush() { mute = true; } }; now = me;
      timer = setTimeout(() => {
        if (!line.isConnected || !(stage = stageOf(line, list))) { end(); return; }
        const t0 = performance.now(), cues = [...stage.cues]; stage.show(0); line.append(stage.canvas); line.dataset.act = '1'; timer = setTimeout(end, stage.long * 1000 + 900); // 화면이 가려져 그림이 멎어도 기다림은 풀린다
        const tick = () => { const t = (performance.now() - t0) / 1000; if (!stage) return; if (t >= stage.long || !line.isConnected || line.offsetWidth !== size[0] || line.offsetHeight !== size[1]) { end(); return; } while (cues.length && cues[0][0] <= t) { const c = cues.shift(); if (!mute) cue(c, soft); } stage.show(t); raf = requestAnimationFrame(tick); };
        raf = requestAnimationFrame(tick);
      }, late * 1000);
      return me;
    },
    /** 점검용: 한 순간에 멈춰 세운다 */
    freeze(line, list, t) { line.querySelector('canvas.act')?.remove(); delete line.dataset.act; const stage = stageOf(line, list); if (!stage) return 0; stage.show(t); line.append(stage.canvas); line.dataset.act = '1'; return stage.long; },
    names: Object.keys(MOVES),
  };
}
