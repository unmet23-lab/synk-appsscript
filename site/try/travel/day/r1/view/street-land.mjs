/* 골목 지도의 바탕. 필요한 조각을 부르고 땅, 물, 길, 건물을 한 장에 찍는다.
   한 장에 수십 밀리초가 들어 손끝을 붙잡으므로 Worker에서 돌린다(street-worker.mjs). 창에서 바로 써도 똑같이 돈다.
   듣는 말: { open: 자료 폴더 }, { print: 찍을 자리 }, { want: [네모] }, { shut: true }
   하는 말: { open, name }, { tile, name, step, left }, { left }(조각 하나를 못 불렀다), { sheet, no } */
import { COL, EAST, FAR, MX, MY, ROW, SOUTH, eachShape } from './street-pack.mjs';

const WIDE = COL * MX, HIGH = ROW * MY;
/* 길의 너비. [땅에서 몇 미터, 아무리 멀어도 몇 픽셀] */
const WAY = {
  yard: [3.2, .5], foot: [2.4, .5], step: [2.4, .5], lane: [5.5, .8], third: [9, 1.2], second: [13, 1.8], first: [15, 2.4], trunk: [15, 2.4],
};
/* 자료의 끝이 땅의 색으로 스며드는 너비(픽셀) */
const VERGE = 72;
/* 못 부른 조각을 다시 부르기까지의 초 */
const AGAIN = [2, 6, 18, 60];

const clip = v => Math.max(0, Math.min(1, v));
const rise = (a, b, v) => { const f = clip((v - a) / (b - a)); return f * f * (3 - 2 * f); };
/* 화면에 담긴 땅의 넓이(㎢) */
const span = ({ w, h, k }) => w * h / k / k / 1e6;
/* 건물은 다가갈수록 짙어진다. 넓게 볼 때는 집이 한두 픽셀이라 얼룩으로만 보인다 */
const solid = v => Math.min(rise(54, 38, span(v)), rise(.07, .11, v.k));
/* 골목은 건물보다 조금 먼저 나온다 */
const close = v => span(v) < 56 && v.k > .062;

const rgb = s => s[0] === '#' ? [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)) : s.match(/\d+/g).map(Number);
function blend(a, b, f) {
  const p = rgb(a), q = rgb(b);
  return `rgb(${p.map((v, i) => Math.round(v + (q[i] - v) * f)).join()})`;
}

function drawn(text, shut, unit = 1) {
  const p = new Path2D(), sx = MX * unit, sy = MY * unit;
  if (text) eachShape(text, a => {
    p.moveTo(a[0] * sx, a[1] * sy);
    for (let i = 2; i < a.length; i += 2) p.lineTo(a[i] * sx, a[i + 1] * sy);
    if (shut) p.closePath();
  });
  return p;
}
/* 높낮이 줄은 30미터 눈금에서 와 모가 나므로 점과 점의 가운데를 지나는 곡선으로 편다 */
function curved(text, unit = 1) {
  const p = new Path2D(), sx = MX * unit, sy = MY * unit;
  if (text) eachShape(text, a => {
    p.moveTo(a[0] * sx, a[1] * sy);
    for (let i = 2; i < a.length - 2; i += 2) {
      const x = a[i] * sx, y = a[i + 1] * sy;
      p.quadraticCurveTo(x, y, (x + a[i + 2] * sx) / 2, (y + a[i + 3] * sy) / 2);
    }
    p.lineTo(a.at(-2) * sx, a.at(-1) * sy);
  });
  return p;
}

/* 조각 하나. 그릴 때 처음 한 번 Path2D로 바꿔 두고 다시 쓴다 */
class Tile {
  constructor(key, [x0, y0, x1, y1]) {
    const [c, r] = key.split('-').map(Number), x = this.x = c * WIDE, y = this.y = r * HIGH;
    /* 경계를 넘어 나간 집까지 담는 네모 */
    this.box = [x + Math.min(0, x0 * MX), y + Math.min(0, y0 * MY), x + Math.max(WIDE, x1 * MX), y + Math.max(HIGH, y1 * MY)];
    this.state = 'none';
    this.tries = 0;
    this.kept = {};
  }
  path(kind, at) {
    const id = at === undefined ? kind : `${kind}/${at}`, text = at === undefined ? this.data[kind] : this.data[kind][at];
    return this.kept[id] ||= kind === 'hill' ? curved(text) : drawn(text, kind !== 'way');
  }
}
const meets = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];

export class Land {
  constructor(tell) {
    this.tell = tell;
    this.tiles = new Map();
    this.wait = new Set();
    this.off = new AbortController();
    this.left = 0;
    /* 끊겼던 연결이 돌아오면 기다리지 않고 바로 부른다 */
    globalThis.addEventListener?.('online', () => this.#retry(), { signal: this.off.signal });
  }
  hear(m) {
    if (m.open) { this.base = m.open; this.#open(); }
    if (m.want) m.want.forEach(b => this.#want(b));
    if (m.print) this.#print(m.print);
    if (m.shut) { this.off.abort(); this.wait.forEach(clearTimeout); }
  }

  /* ---------- 자료 부르기 ---------- */
  async #get(name) {
    const r = await fetch(`${this.base}${name}.json`, { signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw Error(r.status);
    return r.json();
  }
  #later(tries, run) {
    if (this.off.signal.aborted) return;
    const id = setTimeout(() => { this.wait.delete(id); run(); }, (AGAIN[tries] || AGAIN.at(-1)) * 1000);
    this.wait.add(id);
  }
  async #open(tries = 0) {
    try {
      this.far = await this.#get('seoul');
      for (const key in this.far.tiles) this.tiles.set(key, new Tile(key, this.far.tiles[key]));
      this.kept = {};
      this.tell({ open: true, name: this.far.name });
    } catch {
      if (!tries) this.tell({ open: false });
      this.#later(tries, () => this.#open(tries + 1));
    }
  }
  /* 손님이 보는 한가운데부터 부른다 */
  #want(box) {
    const far = t => Math.hypot(t.x + WIDE / 2 - (box[0] + box[2]) / 2, t.y + HIGH / 2 - (box[1] + box[3]) / 2);
    const list = [...this.tiles].filter(([, t]) => t.state === 'none' && meets(t.box, box)).sort((a, b) => far(a[1]) - far(b[1]));
    for (const [key, t] of list) this.#load(key, t);
  }
  async #load(key, t) {
    t.state = 'busy';
    this.left += 1;
    try {
      t.data = await this.#get(key);
      t.state = 'here';
      this.left -= 1;
      this.tell({ tile: key, name: t.data.name, step: t.data.way.step, left: this.left });
    } catch {
      t.state = 'lost';
      this.left -= 1;
      this.tell({ left: this.left });
      this.#later(t.tries, () => { if (t.state === 'lost') this.#load(key, t); });
      t.tries += 1;
    }
  }
  #retry() {
    if (!this.far) return;
    for (const [key, t] of this.tiles) if (t.state === 'lost') this.#load(key, t);
  }

  /* ---------- 찍기 ---------- */
  /* at은 { x, y, k, w, h, d, tone, no, inner }. 가운데가 (x, y)미터이고 1미터가 k픽셀인 w×h 한 장이다.
     d는 픽셀 하나에 찍는 점의 수, inner는 그림 가운데 손님에게 보이는 크기다(없으면 전부) */
  #print(at) {
    const { w, h, d, no } = at, W = Math.round(w * d), H = Math.round(h * d), off = typeof OffscreenCanvas === 'function';
    if (!off) this.canvas = document.createElement('canvas');
    this.canvas ||= new OffscreenCanvas(W, H);
    if (this.canvas.width !== W || this.canvas.height !== H) Object.assign(this.canvas, { width: W, height: H });
    /* 집이 만 채가 넘어 그래픽 카드로 넘기면 오히려 화면이 끊긴다. 이 일꾼 안에서 칠한다 */
    this.#paint(this.canvas.getContext('2d', { alpha: false, willReadFrequently: true }), at);
    const sheet = off ? this.canvas.transferToImageBitmap() : this.canvas;
    this.tell({ sheet, no }, off ? [sheet] : []);
  }
  #paint(g, { x, y, k, w, h, d, tone, inner = { w, h } }) {
    const s = d * k, left = x - w / 2 / k, top = y - h / 2 / k, eye = { ...inner, k }, seen = [left, top, left + w / k, top + h / k];
    /* 땅의 (ox, oy)를 자의 처음으로 삼는다. by는 거기서 동남쪽으로 비키는 픽셀이다 */
    const seat = (ox, oy, by = 0) => g.setTransform(s, 0, 0, s, (ox - left) * s + by * d, (oy - top) * s + by * d);
    /* 건물이 옅어지는 만큼 땅을 짙게 해 멀리서도 흰 길이 읽히고 화면의 밝기가 고르게 이어진다 */
    const detail = close(eye), f = detail ? solid(eye) : 0, ground = blend(tone.far, tone.ground, f);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = ground;
    g.fillRect(0, 0, g.canvas.width, g.canvas.height);
    if (!this.far) return;
    g.lineJoin = g.lineCap = 'round';
    const all = detail ? [...this.tiles.values()].filter(t => meets(t.box, seen)) : [];
    /* 보이는 데에 닿는 조각만 부른다. 그림은 그보다 넓지만 미리 다 부르면 자료가 무거워진다 */
    if (detail) this.#want([x - inner.w * .52 / k, y - inner.h * .52 / k, x + inner.w * .52 / k, y + inner.h * .52 / k]);
    const here = all.filter(t => t.state === 'here');
    /* 조각이 다 있으면 멀리 보는 한 장은 가려지므로 그리지 않는다 */
    if (!detail || !this.#covers(here, seen)) { seat(0, 0); this.#afar(g, tone, k); }
    const each = run => { for (const t of here) { seat(t.x, t.y); run(t); } };
    g.fillStyle = ground;
    each(() => g.fillRect(-.6 / k, -.6 / k, WIDE + 1.2 / k, HIGH + 1.2 / k));
    for (const kind of ['park', 'wood']) { g.fillStyle = tone[kind]; each(t => g.fill(t.path(kind))); }
    this.#slopes(g, tone, k, each);
    g.fillStyle = tone.water;
    each(t => g.fill(t.path('water')));
    g.strokeStyle = tone.road;
    for (const [rank, [wide, least]] of Object.entries(WAY)) {
      g.lineWidth = Math.max(wide, least / k);
      each(t => { if (t.data.way[rank]) g.stroke(t.path('way', rank)); });
    }
    /* 멀리서는 집 사이의 틈이 섞여 옅어 보이므로 그만큼 짙게 칠한다 */
    if (f > 0) this.#houses(g, [blend(ground, tone.edge, f), blend(ground, tone.house, f * (1.3 - .3 * rise(.2, .6, k)))], k, here, seen, seat);
    seat(0, 0);
    this.#verge(g, ground, VERGE / k, seen);
  }
  /* 끝까지 물러나면 자료의 네 끝이 화면에 든다. 강과 길이 칼로 자른 듯 끊기지 않게 땅의 색으로 스며들며 끝나게 한다 */
  #verge(g, ground, soft, [x0, y0, x1, y1]) {
    const e = EAST - soft, s = SOUTH - soft, wash = a => ground.replace('rgb', 'rgba').replace(')', `,${a})`);
    for (const [near, line, x, y, w, h] of [
      [x0 < soft, [0, 0, soft, 0], x0, y0, soft - x0, y1 - y0], [x1 > e, [EAST, 0, e, 0], e, y0, x1 - e, y1 - y0],
      [y0 < soft, [0, 0, 0, soft], x0, y0, x1 - x0, soft - y0], [y1 > s, [0, SOUTH, 0, s], x0, s, x1 - x0, y1 - s],
    ]) {
      if (!near) continue;
      const fade = g.createLinearGradient(...line);
      for (const f of [0, .25, .5, .75, 1]) fade.addColorStop(f, wash(1 - rise(0, 1, f)));
      g.fillStyle = fade;
      g.fillRect(x, y, w, h);
    }
  }
  #covers(here, [x0, y0, x1, y1]) {
    const shared = (a, b, c, d) => Math.max(0, Math.min(b, d) - Math.max(a, c));
    const all = here.reduce((n, t) => n + shared(x0, x1, t.x, t.x + WIDE) * shared(y0, y1, t.y, t.y + HIGH), 0);
    return all > (x1 - x0) * (y1 - y0) * .9999;
  }
  #afar(g, tone, k) {
    const path = (kind, text, shut) => this.kept[kind] ||= kind === 'hill' ? curved(text, FAR) : drawn(text, shut, FAR);
    for (const kind of ['park', 'wood']) { g.fillStyle = tone[kind]; g.fill(path(kind, this.far[kind], true)); }
    g.strokeStyle = tone.hill;
    g.lineWidth = .8 / k;
    g.stroke(path('hill', this.far.hill));
    g.fillStyle = tone.water;
    g.fill(path('water', this.far.water, true));
    g.strokeStyle = tone.road;
    for (const rank in this.far.way) {
      g.lineWidth = Math.max(WAY[rank][0], WAY[rank][1] / k);
      g.stroke(path(rank, this.far.way[rank]));
    }
  }
  /* 20미터마다의 줄은 늘, 그 사이의 10미터 줄은 가까이서만 새긴다 */
  #slopes(g, tone, k, each) {
    g.strokeStyle = tone.hill;
    g.lineWidth = .8 / k;
    each(t => { g.stroke(t.path('hill', 0)); if (k > .5) g.stroke(t.path('hill', 1)); });
  }
  /* 건물은 두 번 찍는다. 동남쪽으로 조금 비킨 짙은 판 위에 밝은 판을 얹으면 가장자리에 가는 선이 남아 덩어리가 솟아 보인다.
     높은 건물은 더 많이 비켜 그만큼 높아 보인다. 작은 집은 멀리서 두세 픽셀이라 선까지 두르면 낟알처럼 어지러워, 다가갈수록 조금씩 솟는다 */
  #houses(g, [edge, house], k, here, seen, seat) {
    const wide = WIDE / 4, high = HIGH / 4, more = 160, low = [], tall = here.filter(t => t.data.tall);
    for (const t of here) t.data.house.forEach((text, i) => {
      const x = t.x + i % 4 * wide, y = t.y + Math.floor(i / 4) * high;
      if (text && meets([x - more, y - more, x + wide + more, y + high + more], seen)) low.push([t, i]);
    });
    const stamp = by => { for (const [t, i] of low) { seat(t.x, t.y, by); g.fill(t.path('house', i)); } };
    const raise = by => { for (const t of tall) { seat(t.x, t.y, by); g.fill(t.path('tall')); } };
    const lift = Math.min(1.05, .35 + k * 1.3), slight = Math.min(1.05, (k - .2) * 2);
    g.fillStyle = edge;
    if (slight > 0) stamp(slight);
    if (k > .13) for (const by of [1, 1.7, 2.4]) raise(lift * by);
    g.fillStyle = house;
    stamp(0);
    raise(0);
  }
}
