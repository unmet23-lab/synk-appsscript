// 명주실을 손끝으로 뜯는 소리를 셈으로 짓는다. 배음을 하나씩 따로 울리고 따로 잦아들게 한다.
// 명주실은 속이 무르다. 그래서 높은 배음은 순식간에 사라지고 낮은 배음만 남는데, 이것이 쇠줄(하프, 피아노)과 가장 크게 다른 점이다.
const seeded = (seed) => { let s = seed; return () => { s = (s * 48271) % 2147483647; return s / 2147483647; }; };

// 오동나무 통 [진동수, 폭, 세기]. 어떤 음은 잘 울리고 어떤 음은 덜 울려서 줄마다 소리가 다르다
const BODY = [[112, 26, 0.8], [205, 34, 1.5], [282, 30, 0.5], [410, 60, 1.3], [640, 80, 0.55], [905, 130, 0.9], [1450, 260, 0.45], [2300, 500, 0.3]];
const body = (f) => BODY.reduce((g, [c, w, a]) => g + a / (1 + ((f - c) / w) ** 2), 0.42) * f / (f + 60) / (1 + (f / 3400) ** 2);

const KIND = { spot: 0.115, flesh: 4300, hold: 4.4, loss: 0.82, knock: 0.1, nail: 0.045, spread: 2.4e-4 };

/** 소리 하나. sr은 1초의 점 수, f는 음의 높이, secs는 길이(초) */
export function pluckWave(sr, f, { secs = 5, seed = 7, kind = {} } = {}) {
  const K = { ...KIND, ...kind };
  const n = Math.round(sr * secs);
  const hi = Math.min(1, Math.max(0, Math.log2(f / 90) / 2.8));
  const r = seeded(seed);
  const g = () => (r() + r() + r() - 1.5) / 1.5;
  for (let i = 0; i < 5; i += 1) r();
  const o = new Float32Array(n);
  const hold = K.hold * (1 - 0.42 * hi);
  const spot = K.spot * (1 + 0.35 * hi);

  for (let k = 1; k < 80; k += 1) {
    const fk = k * f * Math.sqrt(1 + 3.2e-5 * k * k);
    if (fk > Math.min(7000, sr * 0.44)) break;
    const x = fk / 1000;
    const a = Math.sin(Math.PI * k * spot) / k / (1 + (fk / K.flesh) ** 2) * body(fk) * (1 + 0.22 * g());
    if (Math.abs(a) < 2e-4) continue;
    const t60 = 1 / (1 / hold + K.loss * (0.62 * x + 0.42 * x * x));
    // 줄은 위아래와 옆으로 함께 떤다. 위아래는 세고 빨리 잦아들고, 옆은 여리고 오래간다
    for (const [amp, life, side] of [[0.68, 0.86, 1], [0.4, 1.45, -1]]) {
      const w = 2 * Math.PI * fk * (1 + side * K.spread * (1 + 0.6 * g())) / sr;
      const d = 10 ** (-3 / (t60 * life * sr));
      const c = Math.cos(w) * d;
      const s = Math.sin(w) * d;
      const phase = 0.25 * g();
      let re = Math.cos(phase) * a * amp;
      let im = Math.sin(phase) * a * amp;
      const end = Math.min(n, Math.ceil(t60 * life * 1.25 * sr));
      for (let i = 0; i < end; i += 1) {
        o[i] += re;
        const q = re * c - im * s;
        im = re * s + im * c;
        re = q;
      }
    }
  }

  let m = 0;
  for (let i = 0; i < Math.round(sr * 0.03); i += 1) m = Math.max(m, Math.abs(o[i]));
  // 뜯는 순간 통이 툭 울리고, 살이 줄에서 미끄러진다
  for (const [fr, w, a] of BODY.slice(0, 6)) {
    const t = 1.9 / w * (1 + 0.3 * g());
    const amp = m * K.knock * a * 0.5 * (1 + 0.3 * g());
    const phase = r() * 6.28;
    const F = fr * (1 + 0.04 * g());
    for (let i = 0; i < sr * t * 5 && i < n; i += 1) o[i] += amp * Math.exp(-i / sr / t) * Math.sin(2 * Math.PI * F * i / sr + phase);
  }
  let lp = 0;
  let hp = 0;
  for (let i = 0; i < sr * 0.05; i += 1) {
    lp += ((r() * 2 - 1) - lp) * 0.55;
    hp += (lp - hp) * 0.18;
    o[i] += (lp - hp) * m * K.nail * 4 * Math.exp(-i / sr / 0.007);
  }
  for (let i = 0; i < sr * 0.004; i += 1) o[i] *= 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, i / sr / 0.0013));

  const look = Math.round(sr * 0.35);
  const tail = Math.round(sr * 0.4);
  let e = 0;
  for (let i = 0; i < look; i += 1) e += o[i] * o[i];
  const level = 0.17 / Math.sqrt(e / look);
  for (let i = 0; i < n; i += 1) o[i] *= level * Math.min(1, (n - i) / tail);
  return o;
}
