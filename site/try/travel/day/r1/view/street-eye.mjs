/* 골목 지도를 보는 눈. view의 x와 y는 화면 한가운데에 놓인 땅의 자리(m), k는 1미터가 몇 픽셀인가이다.
   손끝, 휠, 자판, 다가가기가 모두 이 눈 하나를 움직인다. 화면을 모르는 셈이라 시험에서도 그대로 부른다 */
import { clamp, mix, soft } from './spring.mjs';
import { EAST, SOUTH } from './street-pack.mjs';

/* 서울이 다 보이는 데서 골목 하나까지 */
export const LEAST = .014, MOST = 4;
/* 손을 놓은 뒤 미끄러지는 빠르기가 줄어드는 데 걸리는 초 */
const SLOW = .32;

/* 물러났다가 다가가는 길(van Wijk와 Nuij, 2003). 먼 데로 옮겨도 어디서 어디로 가는지 눈이 따라간다 */
function flight(a, b, W) {
  const R = 1.35, w0 = W / a.k, w1 = W / b.k, dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
  if (d < 1 / b.k) {
    const S = Math.log(w1 / w0);
    return { size: Math.abs(S) / R, at: f => ({ x: a.x + dx * f, y: a.y + dy * f, k: a.k / Math.exp(S * f) }) };
  }
  const turn = (w, sign) => {
    const q = (w1 * w1 - w0 * w0 + sign * R ** 4 * d * d) / (2 * w * R * R * d);
    return Math.log(Math.sqrt(q * q + 1) - q);
  };
  const r0 = turn(w0, 1), r1 = turn(w1, -1);
  return {
    size: (r1 - r0) / R,
    at: f => {
      const s = r0 + (r1 - r0) * f, u = w0 / (R * R * d) * (Math.cosh(r0) * Math.tanh(s) - Math.sinh(r0));
      return { x: a.x + dx * u, y: a.y + dy * u, k: a.k * Math.cosh(s) / Math.cosh(r0) };
    },
  };
}
const bound = ({ x, y, k }) => ({ x: clamp(0, EAST, x), y: clamp(0, SOUTH, y), k });

export class Eye {
  constructor(calm) {
    this.calm = calm;
    this.W = this.H = 0;
    /* 손님이 물러날 수 있는 데까지의 배율. 부른 쪽이 화면 크기와 하루의 넓이에 맞춘다 */
    this.least = LEAST;
    this.look({ x: 0, y: 0, k: .1 });
  }
  screen([x, y]) { const v = this.view; return [(x - v.x) * v.k + this.W / 2, (y - v.y) * v.k + this.H / 2]; }
  ground([x, y]) { const v = this.view; return [v.x + (x - this.W / 2) / v.k, v.y + (y - this.H / 2) / v.k]; }
  /* 땅의 자리가 화면 안에 있는가 */
  sees(p) { const [x, y] = this.screen(p); return x > -4 && y > -4 && x < this.W + 4 && y < this.H + 4; }

  /* 눈을 잠깐 v에 두고 셈한다 */
  peek(v, run) {
    const now = this.view;
    this.view = v;
    run();
    this.view = now;
  }
  /* 점들이 다 들어오는 자리. room은 둘레에 비울 픽셀 [왼쪽, 위, 오른쪽, 아래], most는 가장 가까이 다가갈 배율이다 */
  frame(pts, [left, top, right, low], most) {
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const k = clamp(LEAST, most, Math.min((this.W - left - right) / (x1 - x0 || 1), (this.H - top - low) / (y1 - y0 || 1)));
    return { x: (x0 + x1) / 2 + (right - left) / 2 / k, y: (y0 + y1) / 2 + (low - top) / 2 / k, k };
  }

  /* ---------- 움직이기 ---------- */
  rest() { this.fly = this.pull = this.glide = this.speed = null; }
  get still() { return !(this.fly || this.pull || this.glide || this.speed); }
  look(v) {
    this.rest();
    this.view = v;
  }
  go(v, pace) {
    if (this.calm) return void this.look(v);
    const { size, at } = flight(this.view, v, this.W);
    if (size < .01) return void this.look(v);
    this.rest();
    this.fly = { at, to: v, f: 0, pace: pace || 1 / clamp(.4, 1.3, .3 + size * .42) };
  }
  /* 날아가던 중에 멈춰 이미 끝보다 물러나 있으면 거기까지는 봐준다. 그러지 않으면 손을 대는 순간 튄다 */
  #scale(k) { return clamp(Math.min(this.least, this.view.k), MOST, k); }
  /* 화면의 (px, py)에 놓인 땅을 붙잡은 채 배율만 바꾼 자리 */
  #scaled(k, px, py) {
    const v = this.view, to = this.#scale(k), dx = px - this.W / 2, dy = py - this.H / 2;
    return bound({ x: v.x + dx / v.k - dx / to, y: v.y + dy / v.k - dy / to, k: to });
  }
  /* 다가가거나 물러난다. spot은 붙잡을 화면의 자리이고, 그 땅이 제자리에 있게 미끄러지던 것은 멈춘다. 없으면 한가운데다 */
  zoom(by, spot) {
    if (spot) this.glide = null;
    const [x, y] = spot || [this.W / 2, this.H / 2], k = this.#scale((this.pull?.k || this.view.k) * by);
    if (this.calm) return void this.look(this.#scaled(k, x, y));
    this.fly = this.speed = null;
    this.pull = { k, x, y };
  }
  /* 화면으로 dx, dy픽셀만큼 옮겨 간다. 다가가던 중이면 다가가면서 옮긴다 */
  push(dx, dy) {
    const v = this.view, [gx, gy] = this.glide || [0, 0];
    if (this.calm) return void this.look(bound({ ...v, x: v.x + dx / v.k, y: v.y + dy / v.k }));
    this.fly = this.speed = null;
    this.glide = [gx + dx / SLOW, gy + dy / SLOW];
  }
  /* 손끝이 잡은 땅이 손끝을 따라온다. from은 잡을 때의 눈, a는 그때의 손끝, b는 지금의 손끝이다 */
  drag(from, a, b, k) {
    const { W, H } = this, to = this.#scale(k);
    const x = from.x + (a[0] - W / 2) / from.k - (b[0] - W / 2) / to, y = from.y + (a[1] - H / 2) / from.k - (b[1] - H / 2) / to;
    this.view = bound({ x, y, k: to });
  }

  /* s초 뒤의 자리. 그때 쓸 그림을 미리 찍어 둔다 */
  ahead(s) {
    const { view: v, fly, pull } = this, by = this.glide || this.speed;
    if (fly) return fly.at(soft(Math.min(1, fly.f + s * fly.pace)));
    if (pull) return this.#scaled(mix(v.k, pull.k, .7), pull.x, pull.y);
    return by ? { ...v, x: v.x + by[0] * s / v.k, y: v.y + by[1] * s / v.k } : v;
  }
  /* dt초만큼 움직인다. 움직이는 중이면 참이다 */
  tick(dt) {
    const { fly, pull, glide } = this;
    if (!fly && !pull && !glide) return false;
    if (fly) {
      fly.f = Math.min(1, fly.f + dt * fly.pace);
      this.view = fly.at(soft(fly.f));
      if (fly.f === 1) this.fly = null;
    }
    if (pull) {
      const k = Math.exp(mix(Math.log(this.view.k), Math.log(pull.k), 1 - Math.exp(-dt * 13))), near = Math.abs(k / pull.k - 1) < .002;
      this.view = this.#scaled(near ? pull.k : k, pull.x, pull.y);
      if (near) this.pull = null;
    }
    if (glide) {
      const v = this.view, e = Math.exp(-dt / SLOW), far = SLOW * (1 - e);
      this.view = bound({ ...v, x: v.x + glide[0] * far / v.k, y: v.y + glide[1] * far / v.k });
      this.glide = Math.hypot(...glide) * e < 14 ? null : [glide[0] * e, glide[1] * e];
    }
    return true;
  }
}
