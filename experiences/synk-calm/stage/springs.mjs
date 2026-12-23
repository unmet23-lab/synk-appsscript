// 젤리의 움직임. 모든 탄성은 여기의 용수철 하나에서 나온다(시간 간격이 들쭉날쭉해도 같은 모양으로 멎는다).
export const STEP = 1 / 120;

/** 감쇠 용수철. hz = 1초에 출렁이는 횟수, zeta = 멎는 세기(1이면 넘치지 않고 멎는다). */
export function createSpring(value = 0, { hz = 2, zeta = 0.3 } = {}) {
  const s = { x: value, v: 0, to: value, hz, zeta };
  s.step = (dt) => {
    const w = 2 * Math.PI * s.hz;
    s.v += (w * w * (s.to - s.x) - 2 * s.zeta * w * s.v) * dt;
    s.x += s.v * dt;
  };
  s.jump = (v) => { s.x = v; s.to = v; s.v = 0; };
  s.resting = (eps = 1e-3) => Math.abs(s.x - s.to) < eps && Math.abs(s.v) < eps * 8;
  return s;
}

/** 윤곽을 따라 이어진 용수철 줄. 한 곳을 치면 옆이 따라 출렁이다 멎는다. */
export function createSkin(nodes = 97) {
  const x = new Float32Array(nodes);
  const v = new Float32Array(nodes);
  const K = (2 * Math.PI * 2.5) ** 2;
  const C = 2 * 0.15 * 2 * Math.PI * 2.5;
  const T = 760;
  let energy = 0;
  return {
    nodes,
    x,
    get energy() { return energy; },
    /** u = 0..1 자리에 폭 w로 속도 a를 준다 */
    kick(u, w, a) {
      for (let i = 0; i < nodes; i += 1) {
        const d = (i / (nodes - 1) - u) / w;
        v[i] += a * (1 - 0.6 * d * d) * Math.exp(-d * d);
      }
      energy = 1;
    },
    step(dt) {
      let e = 0;
      for (let i = 0; i < nodes; i += 1) {
        const l = x[i ? i - 1 : 0];
        const r = x[i < nodes - 1 ? i + 1 : nodes - 1];
        v[i] += (-K * x[i] - C * v[i] + T * (l + r - 2 * x[i])) * dt;
      }
      for (let i = 0; i < nodes; i += 1) { x[i] += v[i] * dt; e += x[i] * x[i] + v[i] * v[i] * 0.004; }
      energy = e;
    },
    at(u) {
      const f = Math.min(nodes - 1.001, Math.max(0, u * (nodes - 1)));
      const i = Math.floor(f);
      return x[i] + (x[i + 1] - x[i]) * (f - i);
    },
    still() { x.fill(0); v.fill(0); energy = 0; },
  };
}
