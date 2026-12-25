/* 세로로 선 사진 칸이 한 줄로 붙은 벽. 칸 너비와 어두움이 용수철처럼 움직인다.
   사진은 캔버스에 그리고, 같은 자리에 진짜 단추를 얹어 손끝과 글쇠와 읽어 주는 기계가 모두 닿게 한다 */
export const spring = (x = 0, k = 11) => ({ x, v: 0, to: x, k });
export function tick(s, dt) {
  if (s.x === s.to && !s.v) return false; const d = s.x - s.to, c = s.v + s.k * d, e = Math.exp(-s.k * dt);
  s.x = s.to + (d + c * dt) * e; s.v = (s.v - s.k * c * dt) * e; if (Math.abs(s.x - s.to) < 4e-4 && Math.abs(s.v) < 4e-3) { s.x = s.to; s.v = 0; } return true;
}
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };

export class Row {
  constructor(wall, { y = 0, h = 1, id = '' } = {}) { this.wall = wall; this.id = id; this.y = spring(y); this.h = spring(h); this.panes = []; }
  /* 칸 하나: key 이름, pic 그림, mode 'own'(가운데를 건다) 'stage'(벽 전체에 건 한 장의 제자리 조각), w 너비 몫, dim 어두움 */
  pane({ key, pic = null, mode = 'own', w = 1, dim = 0, from = null, fy = .5, blank = false }) { return { key, pic, mode, fy, blank, w: spring(from === null ? w : from), dim: spring(dim), zoom: spring(1, 7), mix: spring(1, 6), was: null, roll: spring(0, 9), next: null, to: w, x0: 0, x1: 0, el: null }; }
  set(list, delay = 0) { this.panes = list; if (delay) this.wait = delay; }
  sum() { let n = 0; for (const p of this.panes) n += Math.max(0, p.w.x); return n || 1; }
}

export class Wall {
  constructor(box, { calm = false } = {}) {
    this.box = box; this.calm = calm; this.canvas = el('canvas'); this.canvas.setAttribute('aria-hidden', 'true'); this.layer = el('div', 'panes'); box.append(this.canvas, this.layer); this.ctx = this.canvas.getContext('2d', { alpha: false });
    this.rows = []; this.later = []; this.shade = spring(1, 6); this.lid = spring(0, 6); this.lines = spring(1, 7); this.W = this.H = 0; new ResizeObserver(() => this.size()).observe(box); this.size();
  }
  size() { const r = this.box.getBoundingClientRect(), d = Math.min(3, devicePixelRatio || 1); if (!r.width) return; this.W = r.width; this.H = r.height; this.dpr = d; this.canvas.width = Math.round(r.width * d); this.canvas.height = Math.round(r.height * d); this.onsize?.(); this.draw(); }
  row(opt) { const r = new Row(this, opt); this.rows.push(r); return r; }
  /* 조금 뒤에 할 일. 화면이 멈춰 있어도 순서가 어긋나지 않게 그리는 시계로 센다 */
  after(ms, fn) { this.later.push({ at: performance.now() + (this.calm ? Math.min(ms, 60) : ms), fn }); this.go(); }
  go() { if (this.busy) return; this.busy = true; this.last = performance.now(); requestAnimationFrame(t => this.frame(t)); }
  frame(now) {
    const dt = Math.min(.034, Math.max(.001, (now - this.last) / 1000)); this.last = now; let on = false;
    for (const job of this.later.filter(j => j.at <= now)) { this.later.splice(this.later.indexOf(job), 1); job.fn(); }
    const move = s => { if (this.calm) { const m = s.x !== s.to; s.x = s.to; s.v = 0; return m; } return tick(s, dt); };
    for (const r of this.rows) { on = move(r.y) || on; on = move(r.h) || on; for (const p of r.panes) for (const s of [p.w, p.dim, p.zoom, p.mix, p.roll]) on = move(s) || on; }
    on = move(this.shade) || on; on = move(this.lid) || on; on = move(this.lines) || on; this.draw(); this.onframe?.();
    if (on || this.later.length) requestAnimationFrame(t => this.frame(t)); else { this.busy = false; this.onrest?.(); }
  }
  #hang(pic, mode, x0, x1, y, h, zoom, fy) {
    if (!pic?.ready || x1 - x0 < .5 || h < 1) return; const { w: iw, h: ih, img } = pic, W = this.W;
    if (mode === 'stage') { const s = Math.max(W / iw, h / ih), ox = (W - iw * s) / 2, oy = (h - ih * s) * fy; this.ctx.drawImage(img, (x0 - ox) / s, -oy / s, (x1 - x0) / s, h / s, x0, y, x1 - x0, h); return; }
    const w = x1 - x0, s = Math.max(h / ih, w / iw) * zoom, sw = w / s, sh = h / s; this.ctx.drawImage(img, (iw - sw) / 2, (ih - sh) * fy, sw, sh, x0, y, w, h);
  }
  draw() {
    const { ctx, W, H, dpr } = this; if (!W) return; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = '#0a0a0a'; ctx.fillRect(0, 0, W, H); ctx.imageSmoothingQuality = 'high';
    for (const r of this.rows) {
      const y = r.y.x * H, h = r.h.x * H, sum = r.sum(); let x = 0; if (h < .5) continue; ctx.save(); ctx.beginPath(); ctx.rect(0, y, W, h); ctx.clip();
      for (const p of r.panes) {
        const w = Math.max(0, p.w.x) / sum * W, a = x, b = x + w; p.x0 = a; p.x1 = b; x = b; if (w < .5) continue;
        if (p.blank) { ctx.fillStyle = '#fff'; ctx.fillRect(a, y, w + .5, h); }
        else if (p.next) { const up = p.roll.x * h; this.#hang(p.pic, p.mode, a, b, y - up, h, p.zoom.x, p.fy); this.#hang(p.next, 'own', a, b, y + (p.way || 1) * h - up, h, p.zoom.x, p.fy); ctx.fillStyle = '#fff'; ctx.fillRect(a, y + (p.way > 0 ? h : 0) - up - .5, w, 1); }
        else { if (p.was && p.mix.x < 1) this.#hang(p.was.pic, p.was.mode, a, b, y, h, 1, p.was.fy); ctx.globalAlpha = p.was ? Math.min(1, Math.max(0, p.mix.x)) : 1; this.#hang(p.pic, p.mode, a, b, y, h, p.zoom.x, p.fy); ctx.globalAlpha = 1; }
        if (p.dim.x > .003 && !p.blank) { ctx.fillStyle = `rgba(10,10,10,${p.dim.x})`; ctx.fillRect(a, y, w, h); }
      }
      const s = this.shade.x * (r.shade ?? 1); if (s > .01) { const g = ctx.createLinearGradient(0, y + h * .5, 0, y + h); g.addColorStop(0, 'rgba(10,10,10,0)'); g.addColorStop(1, `rgba(10,10,10,${.62 * s})`); ctx.fillStyle = g; for (const p of r.panes) if (!p.blank && p.x1 - p.x0 > .5) ctx.fillRect(p.x0, y + h * .5, p.x1 - p.x0, h * .5 + 1); }
      if (this.lid.x > .01 && h > 200) { const g = ctx.createLinearGradient(0, y, 0, y + 96); g.addColorStop(0, `rgba(10,10,10,${.5 * this.lid.x})`); g.addColorStop(1, 'rgba(10,10,10,0)'); ctx.fillStyle = g; for (const p of r.panes) if (!p.blank && p.x1 - p.x0 > .5) ctx.fillRect(p.x0, y, p.x1 - p.x0, 96); }
      /* 칸 사이의 1픽셀 선. 위에서 아래로 내려온다 */
      ctx.fillStyle = '#fff'; const n = this.lines.x; for (let i = 1; i < r.panes.length; i += 1) { const p = r.panes[i]; if (p.x0 < .5 || p.x0 > W - .5) continue; ctx.fillRect(Math.round(p.x0 * dpr) / dpr - .5, y, 1, h * n); }
      ctx.restore();
      for (const p of r.panes) if (p.el) { const w = p.x1 - p.x0; p.el.style.transform = `translate3d(${p.x0}px,${y}px,0)`; p.el.style.width = `${w}px`; p.el.style.height = `${h}px`; p.el.style.setProperty('--w', w.toFixed(1)); p.el.classList.toggle('slim', w < 34); p.el.classList.toggle('lean', w < 40); p.el.classList.toggle('open', w > 132 && w > W * .27); }
    }
    for (let i = 1; i < this.rows.length; i += 1) { const y = this.rows[i].y.x * H; if (y > 0 && y < H) { ctx.fillStyle = '#0a0a0a'; ctx.fillRect(0, y - 1, W, 2); } }
  }
  /* 손끝이 있는 칸과, 칸 사이 선을 잡았는지 */
  at(clientX, clientY, grip = 14) {
    const b = this.box.getBoundingClientRect(), x = clientX - b.left, y = clientY - b.top, r = this.rows.find(q => y >= q.y.x * this.H && y < (q.y.x + q.h.x) * this.H); if (!r) return null;
    let i = r.panes.findIndex(p => x >= p.x0 && x < p.x1); if (i < 0) i = x < 0 ? 0 : r.panes.length - 1; let edge = -1;
    for (let k = 1; k < r.panes.length; k += 1) if (Math.abs(r.panes[k].x0 - x) <= grip) { edge = k; break; } return { row: r, i, edge, x, y };
  }
}
