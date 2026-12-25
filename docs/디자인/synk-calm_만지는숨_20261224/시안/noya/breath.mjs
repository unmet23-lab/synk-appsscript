// 숨의 차례. 손님이 쓰다듬은 지금 숨에서 출발해 한 번에 10분의 1씩만 길어진다.
// 네 장면은 네 가지 빛이다. grade는 빛의 색, light는 세기, chord는 고르릉 아래 아주 옅게 깔리는 화음이다
export const SCENES = [
  { id: 'reset', name: '과열 식히기', when: '머리가 뜨겁고 팽팽할 때', light: 1.06, grade: [.80, 1.0, 1.24], tint: [.72, .92, 1.3], inn: 3.6, out: 5.9, chord: [110, 164.81, 220, 329.63, 493.88] },
  { id: 'focus', name: '초점 모으기', when: '생각이 여러 갈래로 흩어질 때', light: 1.75, grade: [1.10, 1.03, .93], tint: [1.05, 1.0, .95], inn: 5, out: 7, chord: [98, 146.83, 196, 293.66, 440] },
  { id: 'recover', name: '깊은 이완', when: '눈과 머리가 묵직하게 지쳤을 때', light: 1.20, grade: [1.24, .95, .92], tint: [1.2, .90, .90], inn: 5, out: 5, chord: [87.31, 130.81, 220, 261.63, 392] },
  { id: 'sleep', name: '밤의 전환', when: '잠들기 전 머리가 깨어 있을 때', light: .66, grade: [.92, .98, 1.10], tint: [.8, .92, 1.2], inn: 4, out: 7, chord: [73.42, 110, 174.61, 220, 329.63] },
];
export const sceneNow = (h = new Date().getHours()) => (h >= 21 || h < 5 ? 3 : h < 12 ? 1 : h < 17 ? 0 : 2);
const STEP = 1.1;

// 처음 숨(초)과 들숨의 몫에서 시작해 장면의 숨에 닿을 때까지의 차례. 마지막 날숨이 끝나는 때에 맞춰 닫는다
export function plan(scene, first = 4.6, share = .45, total = 180) {
  const goal = scene.inn + scene.out, gs = scene.inn / goal; const list = []; let t = 0, p = Math.min(goal, Math.max(3, first)), s = share, n = 0;
  while (t < total - p * .5) { list.push({ at: t, inn: p * s, out: p * (1 - s), n }); t += p; n += 1; p = Math.min(goal, p * STEP); s += (gs - s) * .22; }
  const k = total / t; for (const b of list) { b.at *= k; b.inn *= k; b.out *= k; } return { list, total, first: list[0].inn + list[0].out, last: list.at(-1).inn + list.at(-1).out };
}
const ease = (x) => .5 - .5 * Math.cos(Math.PI * Math.min(1, Math.max(0, x)));
export function at(pl, t) {
  const L = pl.list; let i = L.length - 1; while (i > 0 && L[i].at > t) i -= 1; const b = L[i], u = Math.max(0, t - b.at); const rising = u < b.inn; const k = Math.min(1, rising ? u / b.inn : (u - b.inn) / b.out);
  // flow는 드나드는 바람의 세기(0~1). 들숨은 차오르고, 날숨은 앞에서 터져 나와 끝에서 잦아들며 잠깐 쉰다
  return { i, rising, k, amount: rising ? ease(k) : 1 - ease(k), flow: rising ? Math.sin(Math.PI * k ** .8) ** .5 : Math.min(1, k / .10) ** .8 * (1 - ((x) => x * x * (3 - 2 * x))(Math.min(1, Math.max(0, (k - .55) / .45)))), length: b.inn + b.out };
}

// 손끝이 오르내리는 때를 재어 지금 숨의 길이를 안다
export class Meter {
  constructor() { this.turns = []; this.dir = 0; this.far = 0; this.y = null; }
  move(y, t) {
    if (this.y === null) { this.y = y; this.far = y; this.t0 = this.ft = t; return null; }
    this.y = y; if (this.dir === 0) { if (Math.abs(y - this.far) > 14) { this.dir = y < this.far ? 1 : -1; this.turns.push({ t: this.t0, up: this.dir > 0 }); this.far = y; this.ft = t; return this.dir; } return null; }
    if ((this.dir > 0 && y <= this.far) || (this.dir < 0 && y >= this.far)) { this.far = y; this.ft = t; return null; }
    if (Math.abs(y - this.far) > 22) { this.dir = -this.dir; this.turns.push({ t: this.ft, up: this.dir > 0 }); this.far = y; this.ft = t; return this.dir; } return null;
  }
  // 위로 쓸고 손을 떼는 사람도 많다. 뗀 때부터 다시 댈 때까지를 날숨으로 읽는다
  lift(t) { if (this.y === null) return; this.y = null; if (this.dir > 0) { this.turns.push({ t, up: false }); this.dir = -1; } }
  // 온전한 숨(오르내림 한 번)이 몇 번 있었고 얼마나 길었는지
  read() { const u = this.turns; const full = []; for (let i = 0; i + 2 < u.length; i += 1) if (u[i].up && !u[i + 1].up && u[i + 2].up) full.push({ inn: u[i + 1].t - u[i].t, out: u[i + 2].t - u[i + 1].t }); const ok = full.filter((b) => b.inn + b.out > 1.6 && b.inn + b.out < 16); if (!ok.length) return { n: 0 }; const last = ok.slice(-2); const inn = last.reduce((s, b) => s + b.inn, 0) / last.length, out = last.reduce((s, b) => s + b.out, 0) / last.length; return { n: ok.length, period: inn + out, share: Math.min(.56, Math.max(.36, inn / (inn + out))) }; }
}
