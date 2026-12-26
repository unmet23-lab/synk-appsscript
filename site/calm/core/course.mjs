// 숨의 차례표. 손님의 지금 숨에서 출발해 장면의 숨에 닿을 때까지 한 번에 10분의 1씩만 길어진다.
// DOM, 소리, 시계에 기대지 않는 순수한 셈이다.
export const STEP = 1.1;
export const SHORTEST = 2.4; // 이보다 빠르게 오르내린 손은 숨보다 쓰다듬기에 가깝다. 여기까지만 읽는다(초)
export const FIRST = Object.freeze({ period: 4.6, share: 0.45 }); // 손에서 숨을 읽지 못했을 때 출발하는 숨
export const SLEEP_FADE_MAX_SEC = 90;

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const ease = (x) => 0.5 - 0.5 * Math.cos(Math.PI * clamp01(x));
const smooth = (x) => { const v = clamp01(x); return v * v * (3 - 2 * v); };

/**
 * goal은 닿을 숨 { inn, out }(초), from은 지금 숨 { period, share }(한 숨의 초, 들숨의 몫).
 * 지금 숨이 닿을 숨보다 이미 길면 줄이지 않고 그 길이를 지킨다.
 * 시간에 맞추려고 숨을 늘이거나 줄이지 않는다. 마지막 날숨이 끝나는 때에 닫으므로 전체는 고른 길이와 반 숨까지 다르다
 */
export function plan(goal, from = FIRST, total = 180) {
  const list = [];
  let t = 0;
  let period = Math.max(SHORTEST, from.period || FIRST.period);
  let share = from.share || FIRST.share;
  const far = Math.max(goal.inn + goal.out, period);
  const lean = goal.inn / (goal.inn + goal.out);
  while (!list.length || t < total - period * 0.5) {
    list.push({ at: t, inn: period * share, out: period * (1 - share), n: list.length });
    t += period;
    period = Math.min(far, period * STEP);
    share += (lean - share) * 0.22;
  }
  return { list, total: t };
}

/**
 * 시작한 뒤 t초의 숨.
 * amount는 숨의 찬 정도, k는 이번 들숨이나 날숨이 간 만큼, flow는 드나드는 바람의 세기(0~1)다.
 * 들숨은 차오르고, 날숨은 앞에서 터져 나와 끝에서 잦아들며 잠깐 쉰다
 */
export function at(course, t) {
  const { list } = course;
  let i = list.length - 1;
  while (i > 0 && list[i].at > t) i -= 1;
  const b = list[i];
  const u = Math.max(0, t - b.at);
  const rising = u < b.inn;
  const k = Math.min(1, rising ? u / b.inn : (u - b.inn) / b.out);
  return {
    i,
    rising,
    k,
    amount: rising ? ease(k) : 1 - ease(k),
    flow: rising ? Math.sin(Math.PI * k ** 0.8) ** 0.5 : Math.min(1, k / 0.1) ** 0.8 * (1 - smooth((k - 0.55) / 0.45)),
    length: b.inn + b.out,
  };
}

/** 숨이 갈리는 때를 차례로 센다. 짝수는 들숨, 홀수는 날숨의 시작이다 */
export const turns = (course) => course.list.length * 2;
export function turnAt(course, j) {
  const b = course.list[j >> 1];
  const rising = j % 2 === 0;
  return { i: j >> 1, rising, at: rising ? b.at : b.at + b.inn, length: rising ? b.inn : b.out };
}

/** 지난 시간까지 끝까지 쉰 숨. 마지막 날숨을 거의 다 내쉬었으면 쉰 것으로 친다 */
export const wholeBreaths = (course, t) => course.list.filter((b) => b.at + b.inn + b.out <= t + 0.3);

/** 밤의 전환만 끝나기 전에 소리가 잦아든다. 다른 장면은 끝까지 이끌고 끝 음을 낸다 */
export function fadeAt(fades, remaining, total) {
  if (!fades) return 1;
  const span = Math.min(SLEEP_FADE_MAX_SEC, total * 0.25);
  return remaining >= span ? 1 : ease(remaining / span);
}

/** 손끝이 오르내리는 때를 재어 지금 숨의 길이를 읽는다. 화면의 점과, 손이 실제로 움직인 때(초)로 잰다 */
export class Meter {
  constructor() { this.turns = []; this.dir = 0; this.far = 0; this.y = null; this.beat = 0; }

  /** 돌아선 곳(far)을 떠난 때(ft)가 숨이 갈린 때다. 대거나 돌아선 채 가만히 있던 동안은 다음 숨으로 치지 않는다 */
  move(y, t) {
    if (this.y === null) { this.y = this.far = y; this.ft = this.last = t; return 0; }
    const gap = t - this.last;
    if (gap > 0.2) { // 손끝이 쉬는 동안에는 기기가 아무것도 알리지 않는다
      // 알림이 드문 기기는 손이 가는 동안에도 이만큼 빈다. 바로 앞까지 훨씬 자주 알렸거나, 그사이 거의 가지 않았을 때만 거기서 쉰 것으로 본다
      if ((this.beat && gap > 3 * this.beat) || (!this.dir && Math.abs(y - this.y) < 14 * gap)) this.far = this.y;
      if (Math.abs(this.y - this.far) <= 3) this.ft = Math.max(this.last, t - 0.12);
    }
    if (y !== this.y) this.beat = Math.max(gap, this.beat * 0.7); // 두셋씩 묶어 알리는 기기도 있다. 묶음 안의 짧은 틈으로 재지 않는다
    this.y = y;
    this.last = t;
    const gone = y - this.far;
    const on = gone * this.dir < 0; // 가던 쪽으로 더 갔다
    if (on) this.far = y;
    if (on || Math.abs(gone) <= 3) { this.ft = t; return 0; }
    if (Math.abs(gone) <= (this.dir ? 22 : 14)) return 0;
    this.dir = gone < 0 ? 1 : -1;
    this.turns.push({ t: this.ft, up: this.dir > 0 });
    this.far = y;
    this.ft = t;
    return this.dir;
  }

  /** 위로 쓸고 손을 떼는 사람도 많다. 뗀 때부터 다시 댈 때까지를 날숨으로 읽는다 */
  lift(t) {
    if (this.y === null) return;
    this.y = null;
    if (this.dir > 0) { this.turns.push({ t, up: false }); this.dir = -1; }
  }

  /** 온전한 숨(오르내림 한 번)이 몇 번 있었고 얼마나 길었는지 */
  read() {
    const u = this.turns;
    const full = [];
    for (let i = 0; i + 2 < u.length; i += 1) if (u[i].up && !u[i + 1].up && u[i + 2].up) full.push({ inn: u[i + 1].t - u[i].t, out: u[i + 2].t - u[i + 1].t });
    return readBreaths(full, 1.6);
  }
}

/** 손에서 잰 숨들 가운데 사람의 숨 같은 것만 추려 마지막 둘을 고르게 섞는다 */
export function readBreaths(list, shortest = 1.8) {
  const ok = list.filter((b) => b.inn && b.out && b.inn + b.out > shortest && b.inn + b.out < 16);
  if (!ok.length) return { n: 0 };
  const last = ok.slice(-2);
  const inn = last.reduce((s, b) => s + b.inn, 0) / last.length;
  const out = last.reduce((s, b) => s + b.out, 0) / last.length;
  return { n: ok.length, period: Math.max(SHORTEST, inn + out), share: Math.min(0.56, Math.max(0.36, inn / (inn + out))) };
}
