/* 모형 앞에 서는 사진 병풍. 칸마다 너비와 키가 따로 움직이고, 모두 같은 바닥을 딛고 오르내린다.
   캔버스가 화면 전체를 맑게 덮고 있어, 사진이 서지 않은 자리로는 모형이 그대로 보인다.
   사진은 캔버스에 그리고 같은 자리에 진짜 단추를 얹어, 손끝과 글쇠와 화면 읽기가 모두 닿게 한다 */
import { spring, tick, snap } from './spring.mjs';

const make = (tag, cls) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  return n;
};

export class Screen {
  constructor(box) {
    Object.assign(this, {
      box, calm: false, canvas: make('canvas'), layer: make('div', 'panes'), rows: [], later: [], left: 0, right: 0, sw: 0, sh: 0, dpr: 1,
    });
    this.canvas.setAttribute('aria-hidden', 'true');
    box.append(this.canvas, this.layer);
    this.ctx = this.canvas.getContext('2d');
    /* tall 병풍의 키, foot 바닥이 화면 아래 끝에서 떨어진 만큼. 둘 다 픽셀이다. shade와 lid는 아래위 글자를 받치는 어두움 */
    this.tall = spring(0, 6.4);
    this.foot = spring(0, 8);
    this.shade = spring(1, 6);
    this.lid = spring(0, 6);
    new ResizeObserver(() => this.size()).observe(box);
    this.size();
  }
  size() {
    const r = this.box.getBoundingClientRect();
    if (!r.width) return;
    const d = Math.min(2.5, devicePixelRatio || 1);
    /* 글자를 키우시면 이름과 시각이 서는 데 드는 너비도 그만큼 는다 */
    const type = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 || 1;
    Object.assign(this, { sw: r.width, sh: r.height, dpr: d, type });
    this.canvas.width = Math.round(r.width * d);
    this.canvas.height = Math.round(r.height * d);
    this.onsize?.();
    this.draw();
    this.onframe?.();
  }
  get W() { return this.sw - this.left - this.right; }
  get floor() { return this.sh - this.foot.x; }

  row({ y = 0, h = 1 } = {}) {
    const r = { y: spring(y), h: spring(h), panes: [] };
    this.rows.push(r);
    return r;
  }
  /* 칸 하나. w 너비 몫, up 키(1이 병풍의 키), dim 어두움, tone 색이 빠진 정도, see 사진이 떠오른 정도.
     mode는 own(가운데를 건다)이나 stage(병풍 전체에 건 한 장의 제자리 조각). from과 low는 처음 값이다.
     rise는 바닥에서 이름의 머리까지의 픽셀이다 */
  pane({ key, pic = null, mode = 'own', w = 1, from = w, low = 1, dim = 0 }) {
    return {
      key, pic, mode, to: w, was: null, next: null, x0: 0, x1: 0, y0: 0, y1: 0, el: null, rise: 0,
      w: spring(from), up: spring(low, 7), dim: spring(dim), tone: spring(0, 5), zoom: spring(1, 7),
      mix: spring(1, 6), roll: spring(0, 9), see: spring(pic?.ready ? 1 : 0, 7),
    };
  }

  /* 조금 뒤에 할 일. 화면이 쉬고 있어도 순서가 어긋나지 않게 그리는 시계로 센다 */
  after(ms, fn, tag) {
    this.later.push({ at: performance.now() + (this.calm ? Math.min(ms, 40) : ms), fn, tag });
    this.go();
  }
  forget(tag) { this.later = this.later.filter(j => j.tag !== tag); }
  go() {
    if (this.busy) return;
    this.busy = true;
    this.last = performance.now();
    requestAnimationFrame(t => this.frame(t));
  }
  frame(now) {
    const dt = Math.min(.034, Math.max(.001, (now - this.last) / 1000));
    this.last = now;
    for (const job of this.later.filter(j => j.at <= now)) {
      const i = this.later.indexOf(job);
      if (i < 0) continue;
      this.later.splice(i, 1);
      job.fn();
    }
    let on = false;
    const move = s => { on = (this.calm ? snap(s) : tick(s, dt)) || on; };
    for (const s of [this.tall, this.foot, this.shade, this.lid]) move(s);
    for (const r of this.rows) {
      move(r.y);
      move(r.h);
      for (const p of r.panes) {
        if (p.pic?.ready) p.see.to = 1;
        for (const s of [p.w, p.up, p.dim, p.tone, p.zoom, p.mix, p.roll, p.see]) move(s);
      }
    }
    this.draw();
    this.onframe?.();
    if (on || this.later.length) requestAnimationFrame(t => this.frame(t));
    else this.busy = false;
  }

  /* 사진을 칸에 꽉 차게 건다. full은 다 섰을 때의 키이고, 덜 올라온 칸은 바닥 아래가 잘려 보인다 */
  #hang(pic, mode, x, y, w, h, full, zoom) {
    if (!pic?.ready || w < .5 || h < .5) return;
    const { w: iw, h: ih, img, fx = .5, fy = .5 } = pic;
    if (mode === 'stage') {
      const s = Math.max(this.W / iw, full / ih), ox = this.left + (this.W - iw * s) / 2, oy = (full - ih * s) * fy;
      this.ctx.drawImage(img, (x - ox) / s, -oy / s, w / s, h / s, x, y, w, h);
      return;
    }
    const s = Math.max(full / ih, w / iw) * zoom, sw = w / s, sh = full / s;
    const sx = Math.max(0, Math.min(iw - sw, iw * fx - sw / 2)), sy = Math.max(0, Math.min(ih - sh, ih * fy - sh / 2));
    this.ctx.drawImage(img, sx, sy, sw, h / s, x, y, w, h);
  }
  draw() {
    const { ctx, dpr } = this;
    if (!this.sw) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, this.sw, this.sh);
    ctx.imageSmoothingQuality = 'high';
    const H = Math.max(0, this.tall.x), top = this.floor - H;
    for (const r of this.rows) this.#row(r, top + r.y.x * H, r.h.x * H);
    /* 여러 하루를 위아래로 놓을 때의 줄 사이 */
    ctx.fillStyle = '#0a0a0a';
    for (const r of this.rows.slice(1)) {
      const y = top + r.y.x * H;
      if (y > top + 1 && y < this.floor - 1) ctx.fillRect(this.left, y - 1, this.W, 2);
    }
  }
  #row(r, y, h) {
    const end = y + h, edge = this.sw - this.right, sum = r.panes.reduce((n, p) => n + Math.max(0, p.w.x), 0) || 1;
    let x = this.left;
    for (const p of r.panes) {
      const w = Math.max(0, p.w.x) / sum * this.W, up = Math.max(0, p.up.x), hp = h * up;
      Object.assign(p, { x0: x, x1: x + w, y0: end - hp, y1: end });
      x += w;
      if (w >= .5 && hp >= .5) this.#pane(p, w, hp, h, up);
    }
    /* 칸 사이의 1픽셀 선. 둘 다 서 있는 높이까지만 */
    this.ctx.fillStyle = '#fff';
    for (let i = 1; i < r.panes.length; i += 1) {
      const a = r.panes[i - 1], b = r.panes[i], t = Math.max(a.y0, b.y0);
      if (b.x0 < this.left + .5 || b.x0 > edge - .5 || end - t < 1) continue;
      this.ctx.fillRect(Math.round(b.x0 * this.dpr) / this.dpr - .5, t, 1, end - t);
    }
    for (const p of r.panes) if (p.el) this.#seat(p);
  }
  #pane(p, w, hp, h, up) {
    const { ctx } = this, a = p.x0, t = p.y0, end = p.y1, full = h * Math.max(1, up), s = this.shade.x, l = this.lid.x, rise = this.flat ? 0 : p.rise;
    if (p.next) {
      const go = p.roll.x * hp;
      ctx.save();
      ctx.beginPath();
      ctx.rect(a, t, w, hp);
      ctx.clip();
      this.#hang(p.pic, p.mode, a, t - go, w, hp, full, p.zoom.x);
      this.#hang(p.next, 'own', a, t + (p.way || 1) * hp - go, w, hp, full, p.zoom.x);
      ctx.fillStyle = '#fff';
      ctx.fillRect(a, t + (p.way > 0 ? hp : 0) - go - .5, w, 1);
      ctx.restore();
    } else {
      if (p.see.x < 1) { ctx.fillStyle = '#161617'; ctx.fillRect(a, t, w, hp); }
      if (p.was && p.mix.x < 1) this.#hang(p.was.pic, p.was.mode, a, t, w, hp, full, 1);
      ctx.globalAlpha = Math.min(1, Math.max(0, (p.was ? p.mix.x : 1) * p.see.x));
      this.#hang(p.pic, p.mode, a, t, w, hp, full, p.zoom.x);
      ctx.globalAlpha = 1;
    }
    if (p.tone.x > .003) {
      ctx.globalCompositeOperation = 'saturation';
      ctx.globalAlpha = Math.min(1, p.tone.x);
      ctx.fillStyle = '#808080';
      ctx.fillRect(a, t, w, hp);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }
    if (s > .01) {
      /* 이름이 길면 그 머리까지 어두움이 올라간다. 밝은 하늘이나 눈밭 위에서도 첫 글자가 읽히게 */
      const deep = Math.max(h * .52, rise * 1.3 + 24), g = ctx.createLinearGradient(0, end - deep, 0, end), from = Math.max(t, end - deep);
      g.addColorStop(0, 'rgba(10,10,10,0)');
      if (rise) g.addColorStop(1 - rise / deep, `rgba(10,10,10,${.46 * s})`);
      g.addColorStop(1, `rgba(10,10,10,${.66 * s})`);
      ctx.fillStyle = g;
      ctx.fillRect(a, from, w, end - from);
    }
    if (l > .01) {
      const d = Math.min(96, h * .34), g = ctx.createLinearGradient(0, t, 0, t + d);
      g.addColorStop(0, `rgba(10,10,10,${.66 * l})`);
      g.addColorStop(.34, `rgba(10,10,10,${.58 * l})`);
      g.addColorStop(1, 'rgba(10,10,10,0)');
      ctx.fillStyle = g;
      ctx.fillRect(a, t, w, Math.min(d, hp));
    }
    if (p.dim.x > .003) { ctx.fillStyle = `rgba(10,10,10,${Math.min(1, p.dim.x)})`; ctx.fillRect(a, t, w, hp); }
  }
  /* 사진 위의 진짜 단추를 칸 자리에 맞춘다. 좁아지면 글자를 줄이고 넓어지면 보기를 편다 */
  #seat(p) {
    const w = p.x1 - p.x0, s = p.el.style, is = p.el.classList;
    s.transform = `translate3d(${p.x0}px,${p.y0}px,0)`;
    s.width = `${w}px`;
    s.height = `${p.y1 - p.y0}px`;
    s.setProperty('--w', w.toFixed(1));
    is.toggle('slim', w < 30 * this.type);
    is.toggle('lean', w < 40 * this.type);
    is.toggle('open', w > (p.need || 132) && w > this.W * .25);
  }
  /* 손끝이 놓인 칸 */
  at(cx, cy) {
    const b = this.box.getBoundingClientRect(), x = cx - b.left, y = cy - b.top;
    for (const row of this.rows) {
      const i = row.panes.findIndex(p => x >= p.x0 && x < p.x1 && y >= p.y0 && y < p.y1);
      if (i >= 0) return { row, i, x, y };
    }
    return null;
  }
}
