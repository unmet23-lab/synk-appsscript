// 하루를 마친 뒤의 벽: 끈에 그 밤의 사진이 하나씩 집히고, 마지막 집게에는 내일의 쪽지가 달린다. 종이와 집게와 끈은 구운 그림이다(bake/wall.py).
import { ALWAYS, grab, spoil } from '../net.mjs';
import { isWide } from './wide.mjs';

const PEN_ = '"KT Pen","SUIT Variable",sans-serif', INK = '"SUIT Variable","SUIT","Inter Tight Variable","Inter Tight",sans-serif';
/** 편지의 글씨: [밤의 굵기, 글꼴, 손글씨 곁에 설 때의 크기, 흰 부엌의 굵기]. 여기 없는 것은 화면 글꼴의 이름들이다. 기기의 글꼴(plain)은 한 이름이 한 글꼴로 적히도록, 베트남과 중국과 인도 글자를 온전히 갖춘 것부터 부른다 */
const FACE = { pen: ['', '"KT Pen","KT Name","SUIT Variable",sans-serif', 1], suit: ['800 ', INK, 1, '800 '], plain: ['400 ', '"Segoe UI","Microsoft YaHei UI","Nirmala UI",system-ui,sans-serif', 0.76, '700 '] };
/** 그림 하나. 주소는 다 읽으면 바로 놓아준다 */
const image = async (url, get) => { const u = URL.createObjectURL(await get(url, 'blob', ALWAYS)), i = new Image(); try { await new Promise((ok, no) => { i.onload = ok; i.onerror = () => { spoil(url); no(new Error('못 읽었다: ' + url)); }; i.src = u; }); } finally { URL.revokeObjectURL(u); } return i; };

/** 칸을 줄로 나눈다: 사진이 가장 커지는 줄 수를 고른다. 마지막 칸은 쪽지다 */
export function plan(n, W, H, { top = 46, foot = 22, tall = 1.24, note = 0.92, peg = 0.30 } = {}) {
  let best = null; const m = n + 1;
  for (let r = 1; r <= Math.min(5, m); r++) {
    const cols = Math.ceil(m / r), rows = []; let left = m; for (let i = 0; i < r; i++) { const k = Math.ceil(left / (r - i)); rows.push(k); left -= k; }
    const solo = rows.at(-1) === 1, units = (r - 1) * (tall + peg) + (solo ? note : tall) + peg * 0.9, cw = Math.min((W - 20) / cols / 1.10, (H - top - foot) / units, 292); if (!best || cw > best.cw + 0.5) best = { cw, rows, units };
  }
  const { cw, rows, units } = best, y0 = top + Math.max(0, (H - top - foot - units * cw) * 0.42), out = []; let i = 0;
  rows.forEach((k, r) => { const step = Math.min((W - 20) / k, cw * 1.22); for (let c = 0; c < k; c++, i++) out.push({ i, r, x: W / 2 + (c - (k - 1) / 2) * step, y: y0 + cw * (peg * 0.9 + r * (tall + peg)), note: i === m - 1 }); });
  return { cw, slots: out, rows: rows.map((_, r) => y0 + cw * (peg * 0.9 + r * (tall + peg))) };
}

export class Wall {
  constructor(root, { base, calm = false, ink = false, on = () => {}, get = grab }) {
    this.get = get; this.ink = ink; this.root = root; this.base = base; this.calm = calm; this.on = on; this.cards = []; this.open = false; this.t = 0;
    const d = this.el = document.createElement('div'); d.className = ink ? 'kt-wall day' : 'kt-wall'; d.innerHTML = '<canvas></canvas>'; root.append(d); this.cv = d.firstChild; this.c = this.cv.getContext('2d');
    d.addEventListener('pointerdown', (e) => this.down(e)); d.addEventListener('pointermove', (e) => this.move(e)); d.addEventListener('pointerup', () => this.up()); d.addEventListener('pointercancel', () => this.up(true));
  }
  /** 그림을 받는다. 끝내 못 받았으면 다음에 부를 때 처음부터 다시 받는다 */
  load() { return this.ready ??= this.fetch().catch((e) => { this.ready = null; throw e; }); }
  fetch() { const name = this.ink ? 'wallw' : 'wall', u = (n) => image(`${this.base}/${name}_${n}.webp`, this.get); if (this.ink && !this.day) u('day').then((i) => { this.day = i; i.alt = ''; i.className = 'kt-day'; this.el.prepend(i); }).catch(() => {}); return Promise.all([this.get(`${this.base}/${name}.json`, 'json', ALWAYS), u('card'), u('gloss'), u('note'), u('cord'), u('peg')]).then(([meta, card, gloss, note, cord, peg]) => { this.a = { meta, card, gloss, note, cord, peg }; }); }

  /** items: [{ pic, line, label }](편지는 { name, tail, text, from, hand, label }), next: { top, word, label, plain, hand }, more: { text, go } 쪽지 아래의 작은 글 단추. 벽의 그림을 끝내 못 받았으면 사진 없이 쪽지만 글 단추로 세운다 */
  async show(items, next, more = null) {
    const mine = this.turn = {}, ok = await this.load().then(() => true, () => false); if (this.turn !== mine) return; if (!ok) items = []; this.items = items; this.next = next; this.more = more; this.open = true; this.touched = false; this.t = 0; this.el.classList.add('on'); this.made = [];
    for (const b of [...this.el.querySelectorAll('button')]) b.remove();
    if (!ok) { const b = document.createElement('button'); b.type = 'button'; b.className = 'kt-note'; if (next.top) b.append(Object.assign(document.createElement('small'), { textContent: next.top })); b.append(next.word); b.onclick = () => this.on('next', next); this.el.append(b); }
    this.cards = (ok ? [...items, next] : []).map((it, i) => { const b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-label', it.label); b.tabIndex = 0; b.onclick = (e) => { if (e.detail === 0) this.tap(this.cards[i]); }; this.el.append(b); return { it, i, b, a: 0, v: 0, rest: ((i * 37) % 7 - 3) * 0.0065, in: 0, wait: 0.35 + i * (this.calm ? 0.02 : 0.27), up: 0 }; });
    if (more) { const b = document.createElement('button'); b.type = 'button'; b.className = 'kt-more'; b.textContent = more.text; b.style.animationDelay = `${(0.5 + items.length * 0.27).toFixed(2)}s`; b.onclick = () => more.go(); this.el.append(b); }
    this.dip = [0, 0, 0, 0, 0]; this.dv = [0, 0, 0, 0, 0]; this.size();
  }
  hide() { this.open = false; this.turn = null; this.el.classList.remove('on'); this.cards = []; }

  size() {
    if (!this.open || !this.a) return; const W = this.W = this.root.clientWidth, H = this.H = this.root.clientHeight, d = this.d = Math.min(2, devicePixelRatio || 1); this.cv.width = Math.round(W * d); this.cv.height = Math.round(H * d);
    const wide = isWide(W, H), low = this.more ? 40 : 0, p = this.p = plan(this.items.length, W, H, this.ink ? { top: wide ? H * 0.27 : H * 0.265, foot: 30 + low } : wide ? { top: 40, foot: 30 + low } : { foot: 22 + low }); for (const s of p.slots) { const c = this.cards[s.i]; Object.assign(c, { x: s.x, y: s.y, r: s.r }); const [w, h] = s.note ? this.a.meta.note : [1, this.a.meta.tall]; c.b.style.cssText = `left:${s.x - p.cw * w / 2}px;top:${s.y - p.cw * 0.2}px;width:${p.cw * w}px;height:${p.cw * (h + 0.2)}px`; }
    this.made = this.cards.map((c) => this.print(c));
  }
  /** 끈의 처짐(px) */
  sag(r, x) { const u = x / this.W * 2 - 1; return (1 - u * u) * (this.p.cw * 0.055 + this.dip[r]); }

  /** 종이 한 장을 만든다: 구운 종이에 사진을 곱하고, 윤기를 더하고, 손글씨를 적는다 */
  print(c) {
    const { meta, card, gloss, note, peg } = this.a, isNote = c === this.cards.at(-1), im = isNote ? note : card, k = this.p.cw * this.d, [x0, z0, x1, z1] = meta.box, cv = document.createElement('canvas'); cv.width = Math.ceil((x1 - x0) * k); cv.height = Math.ceil((z1 - z0) * k);
    const g = cv.getContext('2d'), X = (x) => (x - x0) * k, Y = (z) => (z1 - z) * k; g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, cv.width, cv.height); g.globalCompositeOperation = 'multiply';
    if (isNote && c.it.plain) {
      const w = (c.it.hand ? 0.78 : 0.74) * k, face = (n) => (c.it.hand ? `${n}px ${FACE.pen[1]}` : `800 ${n}px "Inter Tight Variable","SUIT Variable",sans-serif`); let f = (c.it.hand ? 0.30 : 0.24) * k; g.fillStyle = c.it.hand ? '#23200f' : '#0a0a0a'; g.textAlign = 'center'; g.textBaseline = 'middle'; if ('letterSpacing' in g) g.letterSpacing = c.it.hand ? '0em' : '-0.02em'; g.font = face(f); f *= Math.min(1, w / g.measureText(c.it.word).width); g.font = face(f); g.fillText(c.it.word, X(0), Y(-0.46)); if (c.it.hand) { g.lineJoin = 'round'; g.strokeStyle = g.fillStyle; g.lineWidth = f * 0.052; g.strokeText(c.it.word, X(0), Y(-0.46)); }          // 다음으로 가는 문이라 굵은 펜으로 적는다
    } else if (isNote) {
      g.fillStyle = '#23200f'; g.textAlign = 'center'; const w = 0.70 * k, face = (n) => (this.ink ? `700 ${n}px "Inter Tight Variable","SUIT Variable",sans-serif` : `${n}px ${PEN_}`); let f = (this.ink ? 0.115 : 0.165) * k; g.font = face(f); f *= Math.min(1, w / g.measureText(c.it.top).width); g.font = face(f); g.fillText(c.it.top, X(0), Y(this.ink ? -0.265 : -0.245));
      this.write(g, c.it.word, X(0), Y(-0.545), w, (this.ink ? 0.165 : 0.27) * k, 2, (this.ink ? 0.19 : 0.225) * k);
    } else if (c.it.from) this.letter(g, c.it, k, X, Y);
    else {
      const [a, b, cc, d] = meta.pic; g.drawImage(c.it.pic, X(a), Y(d), (cc - a) * k, (d - b) * k); g.save(); g.beginPath(); g.rect(X(a), Y(d), (cc - a) * k, (d - b) * k); g.clip(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.55; g.drawImage(gloss, 0, 0, cv.width, cv.height); g.restore(); g.globalCompositeOperation = 'source-over'; g.drawImage(peg, 0, 0, cv.width, cv.height); g.globalCompositeOperation = 'multiply'; g.fillStyle = this.ink ? '#0a0a0a' : '#17181d'; if (this.ink) this.write(g, c.it.dish, X(0), Y(-1.098), 0.86 * k, 0.105 * k, 1, 0.1 * k); else this.write(g, c.it.line, X(0), Y(-1.098), 0.90 * k, 0.185 * k, 2, 0.120 * k, (b + meta.tall) * k * 0.86);
    }
    return cv;
  }
  /** 편지 한 장: 왼쪽 위에 받는 이, 가운데에 말, 오른쪽 아래에 보낸 이. type이면 활자로 적는다(흰 부엌, 또는 손글씨 글꼴이 끝내 오지 않은 밤) */
  letter(g, it, k, X, Y) {
    const ink = it.type, own = ink ? 'suit' : 'pen', L = -0.405, R = 0.405, W = (R - L) * k; g.fillStyle = ink ? '#0a0a0a' : '#17181d'; g.textBaseline = 'middle'; g.textAlign = 'left';
    const font = (f, s, t) => { const [w, name, n, fat] = FACE[f] ?? ['', `${f},${INK}`, 1, '800 ']; g.font = `${ink ? fat : w}${(s * (ink ? 1 : n)).toFixed(2)}px ${name}`; if ('letterSpacing' in g) g.letterSpacing = ink ? `${((/[가-힣]/.test(t) ? -0.035 : -0.02) * s).toFixed(2)}px` : '0px'; }, wide = (runs, s) => runs.reduce((a, [t, f]) => (font(f, s, t), a + g.measureText(t).width), 0);
    /** 글씨가 다른 토막을 한 줄에 잇는다. side가 1이면 오른쪽 끝에 맞춘다 */
    const row = (runs, y, s, side = 0) => { let x = side ? X(R) - wide(runs, s) : X(L); for (const [t, f] of runs) { font(f, s, t); g.fillText(t, x, Y(y)); x += g.measureText(t).width; } };
    // 이름이 길어 글씨가 너무 작아지면 가운데에 가까운 빈칸에서 두 줄로 나눈다
    const s0 = (ink ? 0.130 : 0.225) * k, to = [[it.name, it.hand], [it.tail, own]], cut = W / wide(to, s0) < 0.72 ? [...it.name.matchAll(/ /g)].map((m) => m.index).sort((a, b) => Math.abs(a - it.name.length / 2) - Math.abs(b - it.name.length / 2))[0] : 0;
    const head = cut ? [[[it.name.slice(0, cut), it.hand]], [[it.name.slice(cut + 1), it.hand], [it.tail, own]]] : [to], fit = (rows, s) => s * Math.min(1, ...rows.map((r) => W / wide(r, s))), sn = fit(head, cut ? s0 * 0.84 : s0), step = sn / k * (ink ? 1.24 : 1.0); head.forEach((r, i) => row(r, cut ? -0.245 - i * step : -0.285, sn));
    const body = it.text.map((t) => [[t, own]]), s1 = fit(body, (ink ? 0.104 : 0.225) * k), gap = ink ? 0.145 : 0.205; body.forEach((r, i) => row(r, (cut ? -0.735 : -0.665) - (i - (body.length - 1) / 2) * gap, s1)); row([[it.from, own]], -1.075, (ink ? 0.092 : 0.165) * k, 1);
  }
  /** 손글씨 한두 줄을 자리에 맞춘다. y는 글 덩이의 가운데, room은 두 줄이 차지해도 되는 높이다 */
  write(g, text, x, y, w, size, lines, pitch, room = 0) {
    const PEN = this.ink ? INK : PEN_, fat = this.ink ? '800 ' : ''; if (this.ink && 'letterSpacing' in g) g.letterSpacing = `${(-0.035 * size).toFixed(2)}px`; g.textAlign = 'center'; g.textBaseline = 'middle'; const W = (s, f) => { g.font = `${fat}${f}px ${PEN}`; return g.measureText(s).width; }, one = W(text, size); if (one <= w) { g.fillText(text, x, y); return; }
    // 두 줄: 문장이 끝나는 자리를 먼저, 없으면 가운데에 가까운 빈칸에서 나눈다
    const cut = [...text].map((ch, i) => (ch === ' ' ? i : -1)).filter((i) => i > 0); if (!cut.length || lines < 2) { g.font = `${fat}${size * w / one}px ${PEN}`; g.fillText(text, x, y); return; }
    const cost = (i) => Math.max(W(text.slice(0, i), size), W(text.slice(i + 1), size)) * (/[.!?…]$/.test(text.slice(0, i)) ? 0.80 : 1), at = cut.reduce((a, b) => (cost(b) < cost(a) ? b : a)), A = text.slice(0, at), B = text.slice(at + 1); let f = size * Math.min(lines > 1 && size < pitch * 1.6 ? 0.82 : 0.92, w / Math.max(W(A, size), W(B, size))), h = Math.min(pitch, f * (this.ink ? 1.14 : 0.98)), top = y - h / 2;
    // 손글씨는 글자마다 키가 다르다. 잉크가 찍히는 위아래를 재서 종이 끝에 닿으면 줄이고, 그 잉크를 가운데에 놓는다
    if (room) { W(A, f); const a = g.measureText(A).actualBoundingBoxAscent; W(B, f); const d = g.measureText(B).actualBoundingBoxDescent, t = Math.min(1, room / (a + h + d)); f *= t; h *= t; top = y - (h + (d - a) * t) / 2; }
    g.font = `${fat}${f}px ${PEN}`; g.fillText(A, x, top); g.fillText(B, x, top + h); g.textBaseline = 'alphabetic';
  }

  // ───── 손: 누르면 그 말을 다시 들려주고, 밀면 사진이 흔들린다
  find(x, y) { return this.cards.findLast((c) => { const dx = x - c.x, dy = y - c.y - this.sag(c.r, c.x), n = c === this.cards.at(-1), h = this.p.cw * (n ? this.a.meta.note[1] : this.a.meta.tall), w = this.p.cw * (n ? this.a.meta.note[0] : 1); const s = Math.sin(-c.a), k = Math.cos(-c.a), u = dx * k - dy * s, v = dx * s + dy * k; return Math.abs(u) < w / 2 && v > -this.p.cw * 0.28 && v < h; }); }
  at(e) { const r = this.el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  down(e) { if (!this.open || !this.p) return; const [x, y] = this.at(e), c = this.find(x, y); if (!c || c.in < 1) return; this.touched = true; e.preventDefault(); this.hold = { c, x, y, a0: c.a, moved: false, lx: x, t: performance.now(), v: 0 }; this.el.setPointerCapture?.(e.pointerId); c.v += (x < c.x ? 1 : -1) * 0.5; }
  move(e) { const h = this.hold; if (!h) return; const [x, y] = this.at(e), now = performance.now(); if (Math.hypot(x - h.x, y - h.y) > 8) h.moved = true; if (h.moved) { const arm = Math.max(30, h.y - h.c.y); const a = Math.max(-0.9, Math.min(0.9, h.a0 - Math.atan((x - h.x) / arm))); h.v = 0.5 * h.v + 0.5 * (a - h.c.a) / Math.max(0.008, (now - h.t) / 1000); h.c.a = a; h.c.v = 0; h.t = now; } }
  up(off = false) { const h = this.hold; this.hold = null; if (!h) return; if (h.moved) h.c.v = Math.max(-9, Math.min(9, h.v)); else if (!off) this.tap(h.c); }
  tap(c) { if (!c || c.in < 1) return; c.v += (c.i % 2 ? 1 : -1) * 1.7; this.on(c === this.cards.at(-1) ? 'next' : c.it.from ? 'letter' : 'photo', c.it); }

  tick(dt) {
    if (!this.open || !this.p) return; this.t += dt;
    for (const c of this.cards) { if (this.t < c.wait) continue; if (!c.in) { this.on('clip', { i: c.i, note: c === this.cards.at(-1) }); c.v = (c.i % 2 ? 1 : -1) * (this.calm ? 0 : 2.6); this.dv[c.r] += this.calm ? 0 : this.p.cw * 0.55; } c.in = Math.min(1, c.in + dt / (this.calm ? 0.01 : 0.16)); }
    // 쪽지는 바람에 가끔 팔랑인다: 눌러 보라는 몸짓
    const n = this.cards.at(-1); if (n?.in === 1 && !this.calm && this.t - (n.last ?? this.t - 2.4) > 3.4) { n.last = this.t; n.v += 1.5; } if (n?.in === 1) n.last ??= this.t - 2.4;
    for (let s = 0; s < 2; s++) { const h = dt / 2; for (const c of this.cards) if (this.hold?.c !== c || !this.hold.moved) { c.v += (-34 * c.a - 2.1 * c.v) * h; c.a += c.v * h; } for (let r = 0; r < 5; r++) { this.dv[r] += (-210 * this.dip[r] - 9 * this.dv[r]) * h; this.dip[r] += this.dv[r] * h; } }
  }
  draw() {
    if (!this.open || !this.p) return; const { c, d, W, H, p } = this, { cord, meta } = this.a; c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, W, H); c.imageSmoothingQuality = 'high';
    // 끈: 이어 붙는 그림을 가늘게 잘라 처진 자리에 놓는다
    const k = Math.max(p.cw, 150), ch = meta.cord[1] * k, cw = meta.cord[0] * k, sx = cord.width / cw, STEP = 6; p.rows.forEach((y, r) => { for (let x = -2; x < W + 2; x += STEP) { const u = ((x + 1000) % cw), n = Math.min(STEP, cw - u), dy = this.sag(r, x + STEP / 2); const slope = (this.sag(r, x + STEP) - this.sag(r, x)) / STEP; c.setTransform(d, slope * d, 0, d, x * d, (y + dy) * d); c.drawImage(cord, u * sx, 0, n * sx, cord.height, 0, -ch / 2, n + 0.4, ch); if (n < STEP) c.drawImage(cord, 0, 0, (STEP - n) * sx, cord.height, n, -ch / 2, STEP - n + 0.4, ch); } });
    const [x0, , x1, z1] = meta.box; this.cards.forEach((q, i) => { if (!q.in) return; const e = 1 - (1 - q.in) ** 3, y = q.y + this.sag(q.r, q.x) - (1 - e) * p.cw * 0.16, a = q.a + q.rest; c.setTransform(d * Math.cos(a), d * Math.sin(a), -d * Math.sin(a), d * Math.cos(a), q.x * d, y * d); c.globalAlpha = Math.min(1, q.in * 1.6); c.drawImage(this.made[i], x0 * p.cw, -z1 * p.cw, (x1 - x0) * p.cw, this.made[i].height / d); c.globalAlpha = 1; });
  }
}
