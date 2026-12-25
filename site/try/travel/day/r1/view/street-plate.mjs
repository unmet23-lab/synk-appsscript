/* 골목 지도의 바탕 그림. 일꾼에게 화면보다 넓은 한 장을 찍어 달라고 맡기고, 움직이는 동안은 받은 그림을 옮기기만 한다.
   그래서 집이 만 채가 넘는 동네에서도 손끝을 놓치지 않는다 */
import { Land } from './street-land.mjs';
import { EAST, SOUTH } from './street-pack.mjs';

/* 화면 밖으로 더 찍는 너비(화면의 몇 배)와 새 그림이 떠오르는 시간(ms) */
const MARGIN = .2, FADE = 170;
/* 훌쩍 물러나거나 세게 밀면 새 그림이 오기 전에 화면 끝이 빈다. 그동안을 메우려고 두 장을 맨 밑에 깔아 둔다.
   하나는 서울 전체, 하나는 하루 전체를 보는 화면의 FLOOR배다 */
const CITY = { x: EAST / 2, y: SOUTH / 2, k: .05, w: EAST * .05, h: SOUTH * .05 }, FLOOR = 2.1;
/* 보이는 그림과 깔아 두는 그림의 픽셀 수. 이보다 크면 성기게 찍는다 */
const LIMIT = 7e6, ROUGH = 3e6;

export class Plates {
  /* hear는 일꾼이 전하는 이름과 계단을 듣는 쪽, stir는 다음 장을 그리라는 부름이다 */
  constructor(box, { base, calm, hear, stir }) {
    Object.assign(this, { base, calm, hear, stir, no: 0, printed: 0, stale: true, late: false });
    const all = [0, 1, 2, 3].map(() => ({ el: document.createElement('canvas') }));
    for (const { el } of all) { el.className = 'plate'; box.append(el); }
    [this.city, this.day, ...this.list] = all;
    this.city.at = CITY;
  }
  /* 첫 그림이 놓였는가 */
  get shown() { return !!this.list[0].view; }

  /* ---------- 일꾼 ---------- */
  open() {
    const start = land => { this.land = land; this.asked = null; land.postMessage({ open: this.base }); };
    const plain = () => {
      const land = new Land(m => this.#told(m));
      return { postMessage: m => { setTimeout(() => land.hear(m)); }, terminate: () => land.hear({ shut: true }) };
    };
    if (typeof Worker !== 'function' || typeof OffscreenCanvas !== 'function') return void start(plain());
    const w = new Worker(new URL('./street-worker.mjs', import.meta.url), { type: 'module' });
    w.onmessage = e => this.#told(e.data);
    /* 일꾼이 서지 못하는 창에서는 이 자리에서 찍는다 */
    w.onerror = () => {
      w.terminate();
      if (this.land === w) { start(plain()); this.stir(); }
    };
    start(w);
  }
  close() {
    this.land?.terminate();
    this.land = null;
  }
  want(boxes) { this.land?.postMessage({ want: boxes }); }
  #told(m) {
    if (!this.land) return;
    if (m.sheet) return void this.#lay(m);
    if (m.open) this.stale = this.city.due = true;
    /* 조각이 줄지어 올 때마다 새로 찍지 않고, 다 왔거나 잠시 모였을 때 찍는다 */
    if (m.tile) this.late = true;
    if (!m.left || performance.now() - this.printed > 420) this.#renew();
    this.hear(m);
    this.stir();
  }
  /* 새로 온 조각이 있으면 다시 찍는다 */
  #renew() {
    if (this.late) this.stale = this.day.due = true;
    this.late = false;
  }

  /* ---------- 찍어 달라고 하기 ---------- */
  size(eye, D) {
    this.D = D;
    this.fine = Math.min(D, 3, Math.sqrt(LIMIT / (eye.W * eye.H * (1 + 2 * MARGIN) ** 2)));
    this.stale = true;
  }
  tint(tone) {
    this.tone = tone;
    this.stale = this.city.due = this.day.due = true;
  }
  /* 하루 전체를 보는 자리가 정해졌다 */
  under(view, { W, H }) {
    this.day.at = { ...view, w: W * FLOOR, h: H * FLOOR, inner: { w: W, h: H } };
    this.day.due = true;
  }
  /* 지금 그림으로 모자라면 새로 맡긴다. 한 번에 한 장씩만 맡긴다 */
  ask(eye, still) {
    if (this.asked || this.fading || !this.land) return;
    const { D } = this, { W, H } = eye, v = still ? eye.view : eye.ahead(.16), top = this.list[0].view, ratio = top ? v.k / top.k : 0;
    if (!this.stale && !this.#short(v, eye, still) && !this.#blurred(ratio, still)) {
      const under = still && [this.day, this.city].find(p => p.due);
      if (under) this.#order(under, { ...under.at, d: Math.min(this.fine, Math.sqrt(ROUGH / under.at.w / under.at.h)) });
      return;
    }
    /* 벌리는 동안은 곧 다시 찍으므로 성기게 찍어 빨리 받는다 */
    const zooming = !still && Math.abs(ratio - 1) > .001, d = zooming ? Math.max(1, this.fine * .6) : this.fine;
    const wide = s => s + Math.round(s * MARGIN * D) / D * 2;
    /* 배율이 같으면 앞 그림과 픽셀을 맞춘다. 어긋나면 얹을 때 집들이 떨려 보인다 */
    const fit = (a, b) => top && ratio === 1 ? b + Math.round((a - b) * v.k * D) / D / v.k : a;
    this.stale = false;
    this.#order(this.list[1], { x: fit(v.x, top?.x), y: fit(v.y, top?.y), k: v.k, w: wide(W), h: wide(H), d, inner: { w: W, h: H } });
  }
  /* 판 p에 놓을 그림을 맡긴다 */
  #order(p, at) {
    p.due = false;
    this.asked = { p, at, no: this.no += 1 };
    this.land.postMessage({ print: { ...at, tone: this.tone, no: this.no } });
  }
  /* 그림의 끝이 화면 안으로 들어오는가. 움직이는 동안은 조금 먼저 안다 */
  #short(v, { W, H }, still) {
    const p = this.list[0].view, room = still ? 0 : 24;
    if (!p) return true;
    const gap = (a, b, side, all) => Math.abs(a - b) * v.k + side / 2 + room - all / 2 * v.k / p.k;
    return Math.max(gap(v.x, p.x, W, p.w), gap(v.y, p.y, H, p.h)) > .5;
  }
  #blurred(ratio, still) {
    return still ? Math.abs(ratio - 1) > 1e-6 || this.list[0].view.d < this.fine : ratio > 1.3 || ratio < .8;
  }

  /* ---------- 놓기 ---------- */
  /* 새 그림을 위에 얹는다. 옛 그림은 밑에 남아 새 그림이 덮지 못한 데를 메운다 */
  #lay({ sheet, no }) {
    if (no !== this.asked?.no) return void sheet.close?.();
    const { p, at } = this.asked, first = !this.shown;
    if (sheet instanceof HTMLCanvasElement) {
      sheet.className = 'plate';
      p.el.replaceWith(sheet);
      p.el = sheet;
    } else (p.pen ||= p.el.getContext('bitmaprenderer')).transferFromImageBitmap(sheet);
    p.view = at;
    p.el.style.cssText = `width:${at.w}px;height:${at.h}px`;
    this.asked = null;
    this.stir();
    if (p !== this.list[1]) return;
    this.list.reverse();
    this.list.forEach(({ el }, i) => { el.style.zIndex = 1 - i; });
    this.printed = performance.now();
    this.#renew();
    if (!this.calm) {
      this.fading = p.el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: first ? 260 : FADE, easing: 'ease-out' });
      this.fading.onfinish = () => { this.fading = null; this.stir(); };
    }
  }
  /* 배율이 같은 채 멈추면 다시 찍지 않고 눈을 그림의 픽셀에 맞춘다 */
  align(eye) {
    const p = this.list[0].view, v = eye.view;
    if (!p || Math.abs(p.k / v.k - 1) > 1e-6) return;
    const fit = (a, b) => b - Math.round((b - a) * v.k * this.D) / this.D / v.k;
    eye.view = { x: fit(v.x, p.x), y: fit(v.y, p.y), k: p.k };
  }
  seat(eye) {
    for (const { el, view: p } of [this.city, this.day, ...this.list]) {
      if (!p) continue;
      const s = eye.view.k / p.k, [x, y] = eye.screen([p.x, p.y]);
      el.style.transform = `translate3d(${x - p.w / 2 * s}px,${y - p.h / 2 * s}px,0) scale(${s})`;
    }
  }
}
