// 명주실을 손끝으로 뜯는 소리를 셈으로 짓는다. 배음을 하나씩 따로 울리고 따로 잦아들게 한다.
// 명주실은 속이 무르다. 그래서 높은 배음은 순식간에 사라지고 낮은 배음만 남는데, 이것이 쇠줄(하프, 피아노)과 가장 크게 다른 점이다.
const rnd = (seed) => { let s = seed; return () => { s = (s * 48271) % 2147483647; return s / 2147483647; }; };
// 오동나무 통. [진동수, 폭, 세기]. 어떤 음은 잘 울리고 어떤 음은 덜 울려서 줄마다 소리가 다르다
const BODY = [[112, 26, .8], [205, 34, 1.5], [282, 30, .5], [410, 60, 1.3], [640, 80, .55], [905, 130, .9], [1450, 260, .45], [2300, 500, .30]];
const body = (f) => { let g = .42; for (const [c, w, a] of BODY) g += a / (1 + ((f - c) / w) ** 2); return g * f / (f + 60) / (1 + (f / 3400) ** 2); };
export const KIND = { spot: .115, flesh: 4300, hold: 4.4, loss: .82, knock: .10, nail: .045, spread: 2.4e-4 };
export function pluckWave(sr, f, { secs = 5, seed = 7, kind = {} } = {}) {
  const K = { ...KIND, ...kind }; const n = Math.round(sr * secs), hi = Math.min(1, Math.max(0, Math.log2(f / 90) / 2.8)), r = rnd(seed), g = () => (r() + r() + r() - 1.5) / 1.5; for (let i = 0; i < 5; i += 1) r();
  const o = new Float32Array(n), hold = K.hold * (1 - .42 * hi), spot = K.spot * (1 + .35 * hi);
  for (let k = 1; k < 80; k += 1) {
    const fk = k * f * Math.sqrt(1 + 3.2e-5 * k * k); if (fk > Math.min(7000, sr * .44)) break; const x = fk / 1000; const a = Math.sin(Math.PI * k * spot) / k / (1 + (fk / K.flesh) ** 2) * body(fk) * (1 + .22 * g()); if (Math.abs(a) < 2e-4) continue;
    // 줄은 위아래와 옆으로 함께 떤다. 위아래는 세고 빨리 잦아들고, 옆은 여리고 오래간다
    const t60 = 1 / (1 / hold + K.loss * (.62 * x + .42 * x * x)); for (const [amp, life, off] of [[.68, .86, 1], [.40, 1.45, -1]]) { const w = 2 * Math.PI * fk * (1 + off * K.spread * (1 + .6 * g())) / sr, d = 10 ** (-3 / (t60 * life * sr)), c = Math.cos(w) * d, s = Math.sin(w) * d; const ph = .25 * g(); let re = Math.cos(ph) * a * amp, im = Math.sin(ph) * a * amp; const end = Math.min(n, Math.ceil(t60 * life * 1.25 * sr)); for (let i = 0; i < end; i += 1) { o[i] += re; const q = re * c - im * s; im = re * s + im * c; re = q; } }
  }
  let m = 0; const look = Math.round(sr * .03); for (let i = 0; i < look; i += 1) m = Math.max(m, Math.abs(o[i]));
  // 뜯는 순간 통이 툭 울리고, 살이 줄에서 미끄러진다
  for (const [fr, w, a] of BODY.slice(0, 6)) { const t = 1.9 / w * (1 + .3 * g()), A = m * K.knock * a * .5 * (1 + .3 * g()), ph = r() * 6.28, F = fr * (1 + .04 * g()); for (let i = 0; i < sr * t * 5 && i < n; i += 1) o[i] += A * Math.exp(-i / sr / t) * Math.sin(2 * Math.PI * F * i / sr + ph); }
  let lp = 0, hp = 0; for (let i = 0; i < sr * .05; i += 1) { lp += ((r() * 2 - 1) - lp) * .55; hp += (lp - hp) * .18; o[i] += (lp - hp) * m * K.nail * 4 * Math.exp(-i / sr / .007); }
  for (let i = 0; i < sr * .004; i += 1) o[i] *= .5 - .5 * Math.cos(Math.PI * Math.min(1, i / sr / .0013));
  let e = 0; const q = Math.round(sr * .35); for (let i = 0; i < q; i += 1) e += o[i] * o[i]; const k = .17 / Math.sqrt(e / q), tail = Math.round(sr * .4); for (let i = 0; i < n; i += 1) o[i] *= k * Math.min(1, (n - i) / tail); return o;
}
