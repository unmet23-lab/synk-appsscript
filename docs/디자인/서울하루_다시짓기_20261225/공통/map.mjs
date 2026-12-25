/* 서울 지도. 땅 모양 위에 강과 큰길을 얹고, 내 하루의 길을 선 하나로 잇는다.
   자료: 길과 강은 OpenStreetMap 기여자(ODbL), 땅 높이는 AWS Terrain Tiles */
import { PLACE } from './places.mjs';
const W = 126.84, N = 37.665, KX = 88.2, KY = 110.98, SIZE = [28.665, 23.306], here = u => new URL(u, import.meta.url).href;
export const spot = p => [(p.lon - W) * KX, (N - p.lat) * KY];
let kept; const data = () => kept ||= fetch(here('seoul-map.json')).then(r => r.json()).then(j => Object.fromEntries(Object.entries(j).map(([k, list]) => { const path = new Path2D(); for (const a of list) { let x = a[0], y = a[1]; path.moveTo(x / 200, y / 200); for (let i = 2; i < a.length; i += 2) { x += a[i]; y += a[i + 1]; path.lineTo(x / 200, y / 200); } if (k === 'river') path.closePath(); } return [k, path]; })));
const image = name => { const i = new Image(); i.src = here(`../그림/${name}.webp`); return i.decode().then(() => i).catch(() => null); };

export class SeoulMap {
  constructor(box, { dark = true, calm = false, pin } = {}) {
    Object.assign(this, { box, dark, calm, pin, stops: [], pts: [], legs: [], drawn: 1, view: null, to: null }); this.canvas = document.createElement('canvas'); this.canvas.setAttribute('aria-hidden', 'true'); box.append(this.canvas); this.ctx = this.canvas.getContext('2d');
    this.ready = Promise.all([data(), image(dark ? 'map-dark' : 'map-light')]).then(([d, i]) => { this.data = d; this.land = i; this.size(); }); this.watch = new ResizeObserver(() => this.size()); this.watch.observe(box);
  }
  size() { const r = this.box.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1); if (!r.width) return; this.w = r.width; this.h = r.height; this.d = d; this.canvas.width = Math.round(r.width * d); this.canvas.height = Math.round(r.height * d); if (this.focus) this.look(this.focus, true); else this.paint(); }
  /* 하루를 건다. 핀은 부르는 쪽이 만든 단추를 쓴다 */
  set(stops) { this.pins?.forEach(n => n.remove()); this.stops = stops.filter(s => s.id); this.pts = this.stops.map(s => spot(PLACE[s.id])); this.legs = this.stops.slice(1).map(s => s.go?.how === 'walk'); this.pins = this.pin ? this.stops.map((s, i) => { const n = this.pin(s, i); this.box.append(n); return n; }) : []; this.look(this.pts); }
  /* 이 점들이 다 보이게. pad는 [위, 오른쪽, 아래, 왼쪽] */
  look(pts, now = false) {
    this.focus = pts; if (!this.w || !pts.length) return; const [t, r, b, l] = this.pad || [70, 110, 40, 40], xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), k = Math.min((this.w - l - r) / Math.max(1.1, x1 - x0), (this.h - t - b) / Math.max(.8, y1 - y0), 520);
    this.to = { k, x: (x0 + x1) / 2 + (r - l) / 2 / k, y: (y0 + y1) / 2 + (b - t) / 2 / k }; if (!this.view || now || this.calm) { this.view = { ...this.to }; this.paint(); } else this.go();
  }
  travel() { this.drawn = this.calm ? 1 : 0; this.go(); }
  go() { if (this.on) return; this.on = true; let last = performance.now(); const step = t => { const dt = Math.min(.05, (t - last) / 1000); last = t; let more = false; if (this.view && this.to) { const e = 1 - Math.exp(-dt * 5.5); for (const k of ['x', 'y']) { this.view[k] += (this.to[k] - this.view[k]) * e; } this.view.k *= (this.to.k / this.view.k) ** e; more = Math.abs(this.to.k / this.view.k - 1) > .001 || Math.hypot(this.to.x - this.view.x, this.to.y - this.view.y) * this.view.k > .3; } if (this.drawn < 1) { this.drawn = Math.min(1, this.drawn + dt / 1.9); more = true; } this.paint(); this.on = more; if (more) requestAnimationFrame(step); }; requestAnimationFrame(step); }
  at([x, y]) { return [(x - this.view.x) * this.view.k + this.w / 2, (y - this.view.y) * this.view.k + this.h / 2]; }
  paint() {
    const { ctx, view, w, h, d } = this; if (!view || !this.data) return; const dark = this.dark, k = view.k, ink = dark ? '255,255,255' : '10,10,10'; ctx.setTransform(d, 0, 0, d, 0, 0); ctx.fillStyle = dark ? '#111' : '#fafafa'; ctx.fillRect(0, 0, w, h);
    const [ox, oy] = this.at([0, 0]); ctx.imageSmoothingQuality = 'high'; if (this.land) ctx.drawImage(this.land, ox, oy, SIZE[0] * k, SIZE[1] * k);
    ctx.setTransform(d * k, 0, 0, d * k, d * ox, d * oy); ctx.lineJoin = ctx.lineCap = 'round'; ctx.fillStyle = dark ? '#000' : '#dedede'; ctx.fill(this.data.river); ctx.strokeStyle = `rgba(${ink},${dark ? .1 : .1})`; ctx.lineWidth = Math.max(.7, k * .009) / k; ctx.stroke(this.data.b); ctx.strokeStyle = `rgba(${ink},${dark ? .2 : .17})`; ctx.lineWidth = Math.max(1, k * .016) / k; ctx.stroke(this.data.a);
    ctx.setTransform(d, 0, 0, d, 0, 0); const pts = this.pts.map(p => this.at(p)), total = pts.length - 1, done = this.drawn * total;
    for (let i = 0; i < total; i += 1) { const f = Math.min(1, done - i); if (f <= 0) break; const [ax, ay] = pts[i], [bx, by] = pts[i + 1], walk = this.legs[i]; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(ax + (bx - ax) * f, ay + (by - ay) * f); ctx.strokeStyle = `rgba(${ink},${walk ? 1 : .85})`; ctx.lineWidth = walk ? 3 : 1.4; ctx.setLineDash(walk ? [] : [9, 7]); ctx.stroke(); } ctx.setLineDash([]);
    this.place(pts, done);
  }
  /* 핀끼리 겹치지 않게. 제자리가 붐비면 조금 물러나 서고, 가는 선으로 제자리를 가리킨다 */
  place(pts, done) {
    const { ctx, w, h } = this, used = [], ink = this.dark ? '255,255,255' : '10,10,10', OFF = [[0, 0], [26, -34], [-26, -34], [26, 34], [-26, 34], [56, -70], [-56, -70], [56, 70], [-56, 70], [0, -96], [96, 0], [-96, 0], [0, 96], [110, -110], [-110, -110], [110, 110], [-110, 110]];
    const box = this.pins?.map(n => [n.offsetWidth, n.offsetHeight, n.firstChild.offsetWidth]) || [], key = pts.map(p => p.map(v => Math.round(v / 6))).join() + box.join(); if (key !== this.key) {
      this.key = key; this.spots = []; const legs = pts.slice(1).map((p, i) => [pts[i], p]);
      pts.forEach(([x, y], i) => { const [bw, bh] = box[i] || [0, 0]; let best = null;
        for (const [ox, oy] of OFF) for (const [cls, l, t] of [['', x + ox, y + oy - bh], ['left', x + ox - bw, y + oy - bh], ['down', x + ox, y + oy], ['left down', x + ox - bw, y + oy]]) {
          const r = [l, t, l + bw, t + bh]; let bad = Math.hypot(ox, oy) * .9; for (const u of used) { const a = Math.min(r[2], u[2]) - Math.max(r[0], u[0]) + 8, b = Math.min(r[3], u[3]) - Math.max(r[1], u[1]) + 6; if (a > 0 && b > 0) bad += 60 + a * b * .12; }
          pts.forEach((p, k) => { if (k !== i && p[0] > r[0] - 4 && p[0] < r[2] + 4 && p[1] > r[1] - 4 && p[1] < r[3] + 4) bad += 34; }); for (const [a, b] of legs) for (let f = .1; f < 1; f += .1) { const px = a[0] + (b[0] - a[0]) * f, py = a[1] + (b[1] - a[1]) * f; if (px > r[0] && px < r[2] && py > r[1] && py < r[3]) bad += 3; }
          bad += (Math.max(0, 12 - r[0]) + Math.max(0, r[2] - w + 12) + Math.max(0, 12 - r[1]) + Math.max(0, r[3] - h + 12)) * 22; if (!best || bad < best.bad - .5) best = { bad, cls, l, t, ox, oy }; }
        used.push([best.l, best.t, best.l + bw, best.t + bh]); this.spots.push(best); });
    }
    this.pins?.forEach((n, i) => { const s = this.spots[i], on = done >= i - .02; n.classList.toggle('left', s.cls.includes('left')); n.classList.toggle('down', s.cls.includes('down')); n.style.transform = `translate3d(${s.l}px,${s.t}px,0)`; n.classList.toggle('on', on); if (on && (s.ox || s.oy)) { ctx.beginPath(); ctx.moveTo(pts[i][0], pts[i][1]); ctx.lineTo(pts[i][0] + s.ox, pts[i][1] + s.oy); ctx.strokeStyle = `rgba(${ink},.75)`; ctx.lineWidth = 1; ctx.stroke(); } });
  }
  close() { this.watch.disconnect(); this.box.replaceChildren(); }
}
