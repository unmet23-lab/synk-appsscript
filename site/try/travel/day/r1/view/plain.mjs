/* 해 비추는 그림이 다 오기 전과 그래픽 카드를 못 쓸 때의 모형. 구워 둔 하늘빛 그림 한 장으로 흐린 날의 종이 서울을 그린다.
   해는 움직이지 않지만 자리, 동네, 밤과 불은 똑같이 된다 */
import { SKY, encode, lightAt } from './light.mjs';

const GRAY_DAY = lightAt({ alt: 20, az: 180 }, 1);
/* 흐린 날의 책상 색 */
export const PAPER = GRAY_DAY.paper;
/* 하늘빛 그림의 밝기를 화면의 밝기로. 해가 있을 때와 같은 곡선이다 */
const CURVE = Array.from({ length: 256 }, (_, v) => {
  const x = (v / 255) ** 2 / SKY, W = GRAY_DAY.white;
  return 255 * encode(x <= 1 ? W * x : W + (.995 - W) * (1 - Math.exp(-(x - 1) * 1.25)));
});
/* 한꺼번에 고치는 줄 수. 휴대폰에서 큰 그림을 통째로 들지 않는다 */
const ROWS = 128;

export class Plain {
  /* load(이름, 살아 있는지)는 그림을 부르고, done은 하나 올 때마다 불린다 */
  constructor(load, done) {
    Object.assign(this, { load, done, pics: {}, closed: false });
  }
  /* 큰 그림이 차지한 자리를 곧바로 내놓는다 */
  close() {
    this.closed = true;
    for (const { pic } of Object.values(this.pics)) {
      if (pic?.close) pic.close();
      else if (pic) pic.width = 0;
    }
    this.pics = {};
  }
  /* 아직 안 왔으면 부르고 빈손으로 돌아온다 */
  get(name, make) {
    if (!this.pics[name]) {
      const slot = this.pics[name] = { pic: null };
      slot.ready = this.load(name, () => !this.closed).then(p => {
        if (this.closed) p?.close?.();
        if (!p || this.closed) return;
        slot.pic = make ? make(p) : p;
        this.done();
      });
    }
    return this.pics[name];
  }
  day(name) { return this.get(`${name}-s`, p => this.develop(p)); }
  night(name) { return this.get(name); }
  develop(p) {
    const c = document.createElement('canvas'), ctx = c.getContext('2d', { willReadFrequently: true });
    c.width = p.width;
    c.height = p.height;
    ctx.drawImage(p, 0, 0);
    p.close?.();
    for (let y = 0; y < c.height; y += ROWS) {
      const image = ctx.getImageData(0, y, c.width, Math.min(ROWS, c.height - y)), { data } = image;
      for (let i = 0; i < data.length; i += 4) data[i] = data[i + 1] = data[i + 2] = CURVE[data[i]];
      ctx.putImageData(image, 0, y);
    }
    return c;
  }
  /* 이 장면에 드는 그림의 이름들. 뒤의 것이 위에 덮인다 */
  layers({ all, towns, close, night, lamp, open }) {
    const list = [{ slot: this.day('all'), tile: all, alpha: 1 }];
    if (close) for (const t of towns) list.push({ slot: this.day(t.name), tile: t.tile, alpha: close });
    if (night <= .004) return list;
    list.push({ slot: this.night('night'), tile: all, alpha: night });
    for (const a in lamp) {
      const alpha = lamp[a] * open * night;
      if (alpha > .004) list.push({ slot: this.night(`lamp-${a}`), tile: all, alpha, how: 'lighter' });
    }
    if (close) for (const t of towns) list.push({ slot: this.night(`${t.name}-night`), tile: t.tile, alpha: night * close });
    return list;
  }
  ready(scene) { return this.layers(scene).every(l => l.slot.pic); }
  draw(ctx, scene) {
    const { w, h, scale, put, paper } = scene;
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = `rgb(${paper})`;
    ctx.fillRect(0, 0, w, h);
    for (const { slot, tile, alpha, how = 'source-over' } of this.layers(scene)) {
      if (!slot.pic || alpha <= .004) continue;
      const wide = tile.span * scale, tall = wide / tile.ratio, [x, y] = put(tile.x, tile.y);
      ctx.globalAlpha = Math.min(1, alpha);
      ctx.globalCompositeOperation = how;
      ctx.drawImage(slot.pic, x - wide / 2, y - tall / 2, wide, tall);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    this.feather(ctx, scene);
  }
  /* 책상에 길게 누운 그늘이 그림 끝에서 뚝 끊기지 않게 가장자리를 책상 색으로 풀어 준다 */
  feather(ctx, { w, h, scale, put, all, paper: [r, g, b] }) {
    const wide = all.span * scale, tall = wide / all.ratio, [x, y] = put(all.x, all.y), f = 3.4 * scale;
    const L = x - wide / 2, R = x + wide / 2, T = y - tall / 2, B = y + tall / 2;
    const band = (x0, y0, x1, y1, box) => {
      const fade = ctx.createLinearGradient(x0, y0, x1, y1);
      for (const [at, a] of [[0, 1], [.35, .62], [1, 0]]) fade.addColorStop(at, `rgba(${r},${g},${b},${a})`);
      ctx.fillStyle = fade;
      ctx.fillRect(...box);
    };
    if (L > -f) band(L, 0, L + f, 0, [L - 1, T - 1, f + 1, tall + 2]);
    if (R < w + f) band(R, 0, R - f, 0, [R - f, T - 1, f + 1, tall + 2]);
    if (T > -f) band(0, T, 0, T + f * .7, [L - 1, T - 1, wide + 2, f * .7 + 1]);
    if (B < h + f) band(0, B, 0, B - f * .8, [L - 1, B - f * .8, wide + 2, f * .8 + 1]);
  }
}
