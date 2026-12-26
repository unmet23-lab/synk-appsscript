// 그릇에 담긴 물의 셈. 얕은 물의 식을 격자에서 푼다: 기울이면 물이 낮은 쪽으로 쏠리고, 벽을 타고 올랐다가 되돌아와 출렁이며 잦아든다.
// 물이 닿지 않은 벽은 마른 채로 두고, 물이 지나간 자리는 젖어 있다가 천천히 마른다. 화면과 떨어져 있어 node에서 그대로 시험한다.
import { bed } from './bowl.mjs';

export const FEEL = {
  gravity: 72,       // 물이 되돌아오는 힘. 클수록 출렁임이 빠르고 가볍다. 지금은 긴 쪽으로 1.8초, 옆으로 0.7초에 한 번 오간다
  still: 1.05,       // 깊은 물이 스스로 잦아드는 빠르기(1초에)
  cling: 8,          // 얇은 물이 벽에 붙어 늦게 따라오는 정도
  film: 0.0032,      // 얇다고 보는 두께
  smooth: 2.4e-4,    // 잔물결을 먼저 눕히는 끈기
  yield: 5.5e-4,     // 물마루가 가파르게 설 때 앞을 눅이는 정도. 없으면 세게 기울였을 때 마루가 톱니로 갈라진다
  crest: 1.0e-3,     // 물마루가 빨리 설수록 더 눅인다. 너무 크면 깊은 데서 셈이 튄다
  edge: 0.10,        // 얕은 물가에서 옆줄끼리 함께 움직이는 정도. 없으면 물이 한 줄 건너 한 줄씩 먼저 빠진다
  dry: 3.2,          // 젖은 자리가 마르는 데 걸리는 초
};
const THIN = 0.0016;  // 이보다 얇으면 보이는 물이 아니라 벽에 남은 물기로 본다
const SHOW = [0.0028, 0.0115];   // 얇은 물막은 물낯으로 그리지 않고 젖은 유약으로 넘긴다. 두 두께 사이에서 천천히 넘어가 가장자리가 점이나 계단으로 갈라지지 않는다
const LOW = 0.03;      // 이보다 얕아진 칸은 마른 바닥과 얇은 물을 다루는 길로 셈한다

/** 러스트로 지은 같은 셈(water.wasm)을 연다. 주소나 파일의 내용을 받고, 못 열면 null을 돌려준다. 그때는 아래의 자바스크립트가 셈한다 */
export async function quick(from) {
  try {
    const bytes = typeof from === 'string' ? await (await fetch(from)).arrayBuffer() : from;
    return (await WebAssembly.instantiate(bytes)).instance.exports;
  } catch { return null; }
}

export class Water {
  /** shape: bowl.mjs의 size()가 준 그릇, cells: 짧은 변의 칸 수, core: quick()이 연 빠른 셈 */
  constructor(shape, cells = 76, core = null) {
    const d = 1 / cells, hx = shape.dx, hy = shape.dy;
    const nx = Math.round(2 * hx / d), ny = Math.round(2 * hy / d), n = nx * ny;
    Object.assign(this, { hx, hy, nx, ny, d, n, t: 0, stir: 0, flowX: 0, flowY: 0, lap: 0, leanX: 0, leanY: 0, meanX: 0, meanY: 0, left: 0 });
    if (core && n <= core.most() && nx < 1000) {             // 빠른 셈이 있으면 그쪽의 자리를 함께 쓴다
      this.core = core; core.size(nx, ny);
      const seat = (i, m) => new Float32Array(core.memory.buffer, core.at(i), m);
      ['b', 'h', 'e', 'u', 'v', 'top', 'wet', 'was'].forEach((k, i) => { this[k] = seat(i, n).fill(0); });
      this.out = seat(9, n * 2).fill(0); this.feel = seat(10, 16); this.say = seat(11, 8);
    } else for (const k of ['b', 'h', 'e', 'u', 'v', 'top', 'wet', 'was']) this[k] = new Float32Array(n);
    this.line = new Float32Array(nx);            // 아랫줄에서 올라온 물의 양
    this.out ||= new Float32Array(n * 2);        // 그림에 넘길 것: 물낯의 높이, 젖은 정도
    this.inside = new Uint8Array(n);
    this.near = new Int32Array(n * 4);           // 네 이웃(왼쪽, 오른쪽, 아래, 위). 끝에서는 안쪽을 되비춘다
    this.low = new Int32Array(n); this.thin = new Int32Array(n); this.even = new Float32Array(n);
    const { b, inside, near } = this;
    for (let j = 0, k = 0; j < ny; j++) for (let i = 0; i < nx; i++, k++) {
      b[k] = bed(((i + 0.5) / nx * 2 - 1) * hx, ((j + 0.5) / ny * 2 - 1) * hy, shape);
      inside[k] = i > 0 && j > 0 && i < nx - 1 && j < ny - 1 ? 1 : 0;
      near[4 * k] = i ? k - 1 : k + 1; near[4 * k + 1] = i < nx - 1 ? k + 1 : k - 1;
      near[4 * k + 2] = j ? k - nx : k + nx; near[4 * k + 3] = j < ny - 1 ? k + nx : k - nx;
    }
    this.dt = 0.58 * d / Math.sqrt(FEEL.gravity * 0.21);   // 한 걸음의 길이: 가장 깊은 데의 물결이 한 칸을 넘지 않게
    this.fast = 0.24 * d / this.dt;              // 한 칸의 물은 네 쪽으로 나가므로 한쪽으로 나가는 몫을 넷에 하나 아래로 묶는다. 넘으면 없는 물이 생겨나 셈이 깨진다
    this.reset();
    this.feel?.set([FEEL.gravity, FEEL.still, FEEL.cling, FEEL.film, FEEL.smooth, FEEL.yield, FEEL.crest, FEEL.edge, FEEL.dry, THIN, SHOW[0], SHOW[1], LOW, d, this.fast, this.full]);
  }

  reset() {
    const { n, b, h, e, top, wet } = this;
    this.u.fill(0); this.v.fill(0);
    let sum = 0;
    for (let k = 0; k < n; k++) { h[k] = Math.max(0, -b[k]); e[k] = b[k] + h[k]; top[k] = 0; wet[k] = h[k] > THIN ? 1 : 0; sum += h[k]; }
    this.full = sum;
    this.leanX = this.leanY = this.left = 0;
  }

  /** 담긴 물을 따로 적어 둔다. 빠른 셈은 새 그릇도 같은 자리를 쓰므로 새로 짜기 전에 부른다 */
  keep() {
    const { nx, ny, t, stir, flowX, flowY, meanX, meanY, leanX, leanY } = this;
    return { nx, ny, top: this.top.slice(), u: this.u.slice(), v: this.v.slice(), wet: this.wet.slice(), now: { t, stir, flowX, flowY, meanX, meanY, leanX, leanY } };
  }

  /** 크기가 바뀐 그릇에 물을 그대로 옮겨 담는다. 넘치거나 모자란 만큼은 다음 셈에서 고르게 되돌린다 */
  take(was) {
    const { nx, ny, b, h, e, u, v, top, wet } = this, seat = (i, n, m) => { const p = Math.min(m - 1, Math.max(0, (i + 0.5) / n * m - 0.5)), a = Math.min(m - 2, Math.floor(p)); return [a, p - a]; };
    for (let j = 0, k = 0; j < ny; j++) {
      const [y, q] = seat(j, ny, was.ny);
      for (let i = 0; i < nx; i++, k++) {
        const [x, p] = seat(i, nx, was.nx), o = y * was.nx + x, up = o + was.nx;
        const mix = (a) => (a[o] * (1 - p) + a[o + 1] * p) * (1 - q) + (a[up] * (1 - p) + a[up + 1] * p) * q;
        top[k] = mix(was.top); u[k] = mix(was.u); v[k] = mix(was.v);
        h[k] = Math.max(0, top[k] - b[k]); e[k] = b[k] + h[k]; wet[k] = h[k] > THIN ? 1 : mix(was.wet);
      }
    }
    Object.assign(this, was.now);
    this.flow(this.dt * 1.01, this.leanX, this.leanY);         // 한 걸음 흘려 그림에 넘길 물낯까지 채운다
  }

  /** 물낯을 기운 판판한 면으로 놓는다. 방금 내려놓은 그릇처럼 첫 출렁임을 여기서 만든다 */
  tilt(sx, sy) {
    const { nx, ny, hx, hy, b, h, e, top, wet } = this;
    const flat = (i, j) => sx * ((i + 0.5) / nx * 2 - 1) * hx + sy * ((j + 0.5) / ny * 2 - 1) * hy;
    let lo = -0.2, hi = 0.2;
    for (let it = 0; it < 26; it++) {
      const c = (lo + hi) / 2;
      let sum = 0;
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) sum += Math.max(0, c + flat(i, j) - b[j * nx + i]);
      if (sum > this.full) hi = c; else lo = c;
    }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      top[k] = (lo + hi) / 2 + flat(i, j);
      h[k] = Math.max(0, top[k] - b[k]);
      e[k] = b[k] + h[k];
      if (h[k] > THIN) wet[k] = 1;
    }
    this.u.fill(0); this.v.fill(0);
    this.leanX = sx; this.leanY = sy;
  }

  /** dt초만큼 흐르게 한다. sx, sy는 물낯이 눕고 싶어 하는 기울기(오른쪽과 위쪽이 양수) */
  flow(dt, sx, sy) {
    this.left = Math.min(this.left + dt, 0.05);
    const steps = Math.floor(this.left / this.dt), fromX = this.leanX, fromY = this.leanY;
    for (let s = 1; s <= steps; s++) {           // 손의 기울기를 한 번에 옮기지 않고 걸음마다 나눠 따라간다
      this.leanX = fromX + (sx - fromX) * s / steps;
      this.leanY = fromY + (sy - fromY) * s / steps;
      if (this.core) this.core.step(this.dt, this.leanX, this.leanY); else this.step(this.dt, this.leanX, this.leanY);
    }
    this.left -= steps * this.dt;
    if (steps) this.look(steps * this.dt);
    return steps;
  }

  step(dt, sx, sy) {
    const { nx, ny, d, b, h, e, u, v, inside, line, fast } = this;
    const { gravity: g, still, cling, film, smooth, yield: soft, crest, edge } = FEEL;
    const gd = dt * g / d, ax = dt * g * sx, ay = dt * g * sy, nu = smooth * dt / (d * d), r = dt / d;
    const last = nx - 1, end = ny - 1, slow = dt * still, drag = dt * cling * film, calm = 1 / (1 + slow + drag / (0.1 + film));
    for (let j = 0, k = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++, k++) {
        const ek = e[k], uk = u[k], vk = v[k], hk = h[k];
        if (hk > LOW && inside[k] && h[k + 1] > LOW && h[k + nx] > LOW) {
          const x = (uk + ax - gd * (e[k + 1] - ek) + nu * (u[k - 1] + u[k + 1] + u[k - nx] + u[k + nx] - 4 * uk)) * calm;
          const y = (vk + ay - gd * (e[k + nx] - ek) + nu * (v[k - 1] + v[k + 1] + v[k - nx] + v[k + nx] - 4 * vk)) * calm;
          u[k] = x > fast ? fast : x < -fast ? -fast : x;
          v[k] = y > fast ? fast : y < -fast ? -fast : y;
          continue;
        }
        if (i < last) {
          const o = k + 1, ho = h[o], eo = e[o];
          let w = 0;
          if ((hk > 0 || eo > ek) && (ho > 0 || ek > eo)) {
            const round = (i > 0 ? u[k - 1] : uk) + u[o] + (j > 0 ? u[k - nx] : uk) + (j < end ? u[k + nx] : uk) - 4 * uk;
            w = (uk + ax - gd * (eo - ek) + (nu + edge) * round) / (1 + slow + drag / ((hk + ho) * 0.5 + film));
            w = w > fast ? fast : w < -fast ? -fast : w;
          }
          u[k] = w;
        }
        if (j < end) {
          const o = k + nx, ho = h[o], eo = e[o];
          let w = 0;
          if ((hk > 0 || eo > ek) && (ho > 0 || ek > eo)) {
            const round = (i > 0 ? v[k - 1] : vk) + (i < last ? v[k + 1] : vk) + (j > 0 ? v[k - nx] : vk) + v[o] - 4 * vk;
            w = (vk + ay - gd * (eo - ek) + (nu + edge) * round) / (1 + slow + drag / ((hk + ho) * 0.5 + film));
            w = w > fast ? fast : w < -fast ? -fast : w;
          }
          v[k] = w;
        }
      }
    }
    line.fill(0);
    for (let j = 0, k = 0; j < ny; j++) {
      let from = 0;
      for (let i = 0; i < nx; i++, k++) {
        const uk = u[k], vk = v[k], hk = h[k];
        const right = i < last ? uk * (uk > 0 ? hk : h[k + 1]) : 0;
        const up = j < end ? vk * (vk > 0 ? hk : h[k + nx]) : 0;
        const now = hk + r * (from - right + line[i] - up);
        from = right; line[i] = up;
        const rise = (now - hk) / dt;
        h[k] = now > 1e-6 ? now : 0;                 // 벽에 남은 아주 얇은 물은 마른 것으로 친다
        const thick = h[k] < 0.03 ? h[k] / 0.03 : 1;  // 얇은 물막에서는 눅임도 얇게
        e[k] = b[k] + h[k] + rise * thick * thick * (soft + crest * (rise > 0.75 ? 0.75 : rise > 0 ? rise : 0));
      }
    }
  }

  /** 그림에 넘길 물낯과, 소리에 넘길 물살의 크기를 고른다. 마른 벽 위로는 물낯을 매끈하게 이어 물가가 칸을 타지 않게 한다 */
  look(dt) {
    if (this.core) {
      if (!this.core.look(dt, Math.exp(-dt / FEEL.dry))) { this.reset(); return; }
      [this.stir, this.flowX, this.flowY, this.lap, this.meanX, this.meanY] = this.say;
      this.t += dt;
      return;
    }
    const { nx, n, b, h, e, u, v, top, wet, was, out, near, low, thin, even, inside } = this;
    let sum = 0, area = 0;
    for (let k = 0; k < n; k++) { sum += h[k]; if (h[k] > THIN) area++; }
    if (!(sum > 0.2 * this.full && sum < 5 * this.full)) { this.reset(); return; }   // 셈이 깨지면 잔잔한 물로 되돌린다
    const mend = (this.full - sum) / (area || 1);   // 셈이 흘린 물을 되돌려 넘치거나 줄지 않게 한다
    let speed = 0, mass = 0, mx = 0, my = 0, lap = 0, lows = 0, thins = 0;
    const fade = Math.exp(-dt / FEEL.dry), cut = SHOW[1] - SHOW[0];
    for (let k = 0; k < n; k++) {
      let m = h[k];
      if (m > THIN) { m = h[k] = Math.max(0, m + mend); e[k] = b[k] + m; }
      wet[k] *= fade;
      if (m > LOW) { top[k] = e[k]; wet[k] = 1; speed += (u[k] * u[k] + v[k] * v[k]) * m; mass += m; mx += u[k] * m; my += v[k] * m; }
      else { low[lows++] = k; lap += Math.abs(m - was[k]); }
      was[k] = m;
    }
    // 얕은 물의 두께를 이웃과 고르게 섞는다. 한 칸 걸러 한 칸씩 먼저 빠지는 무늬가 여기서 지워진다
    for (let q = 0; q < lows; q++) {
      const k = low[q];
      even[k] = inside[k]
        ? h[k] * 0.25 + (h[k - 1] + h[k + 1] + h[k - nx] + h[k + nx]) * 0.125 + (h[k - nx - 1] + h[k - nx + 1] + h[k + nx - 1] + h[k + nx + 1]) * 0.0625
        : h[k];
      const damp = even[k] / 0.0045;
      if (damp > wet[k]) wet[k] = damp > 1 ? 1 : damp;
      if (even[k] >= SHOW[1]) top[k] = b[k] + even[k]; else thin[thins++] = k;
    }
    // 마른 벽과 얇은 물막 위로는 둘레의 물낯을 매끈하게 이어 간다
    for (let it = 0; it < 8; it++) for (let q = 0; q < thins; q++) {
      const k = thin[it & 1 ? thins - 1 - q : q], c = 4 * k, m = even[k];
      const round = (top[near[c]] + top[near[c + 1]] + top[near[c + 2]] + top[near[c + 3]]) * 0.25;
      const w = m > SHOW[0] ? (m - SHOW[0]) / cut : 0;
      top[k] = round + (b[k] + m - round) * w * w * (3 - 2 * w);
    }
    for (let k = 0; k < n; k++) {                    // 가파른 물마루가 칸을 타고 톱니로 보이지 않게 이웃과 한 번 섞는다
      out[2 * k + 1] = wet[k];
      out[2 * k] = inside[k]
        ? top[k] * 0.25 + (top[k - 1] + top[k + 1] + top[k - nx] + top[k + nx]) * 0.125 + (top[k - nx - 1] + top[k - nx + 1] + top[k + nx - 1] + top[k + nx + 1]) * 0.0625
        : top[k];
    }
    for (let it = 0; it < 3; it++) for (let q = 0; q < lows; q++) {                // 물가의 물낯만 한 번 더 고른다
      const k = low[q], c = 4 * k;
      out[2 * k] = out[2 * k] * 0.4 + (out[2 * near[c]] + out[2 * near[c + 1]] + out[2 * near[c + 2]] + out[2 * near[c + 3]]) * 0.15;
    }
    let tx = 0, ty = 0, wide = 0;                   // 물낯 전체가 기운 정도. 달을 옮기는 몫과 흩뜨리는 잔물결의 몫을 여기서 가른다
    for (let k = 0; k < n; k += 3) if (inside[k] && h[k] > LOW) { tx += out[2 * k + 2] - out[2 * k - 2]; ty += out[2 * (k + nx)] - out[2 * (k - nx)]; wide++; }
    const span = 1 / (2 * this.d * (wide || 1));
    this.meanX = tx * span; this.meanY = ty * span;
    this.t += dt;
    this.stir = Math.sqrt(speed / (mass || 1));       // 물살의 빠르기(짧은 변/초)
    this.flowX = mx / (mass || 1); this.flowY = my / (mass || 1);
    this.lap = lap / dt * this.d * this.d;            // 물가가 벽을 핥는 양
  }

  /** 한 자리의 물낯 높이(시험과 소리의 좌우에 쓴다) */
  at(x, y) {
    const i = Math.min(this.nx - 1, Math.max(0, Math.floor((x / this.hx * 0.5 + 0.5) * this.nx)));
    const j = Math.min(this.ny - 1, Math.max(0, Math.floor((y / this.hy * 0.5 + 0.5) * this.ny)));
    return this.top[j * this.nx + i];
  }
}
