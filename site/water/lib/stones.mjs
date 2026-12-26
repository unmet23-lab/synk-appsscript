// 오늘의 조약돌. 숨을 끝까지 따라온 날마다 그릇 바닥에 하나씩 놓이고, 일곱 날이 모이면 북두칠성이 된다.
// 날짜와 그날의 숨만 이 기기에 적는다. 보내지 않고, 며칠을 걸러도 지우거나 세지 않는다
import { FULL } from './bowl.mjs';

export const KEY = 'synk.calm.stones';                     // synk.im/calm과 같은 저장소를 쓴다. 이 방이 앱에 들어가도 모은 돌이 그대로 이어진다
export const SEVEN = 7, KINDS = 8;                         // 자리는 일곱, 돌의 생김새는 여덟이라 다음 이레에는 같은 자리에 다른 돌이 온다
const TURN = 4;                                            // 하루는 새벽 네 시에 바뀐다. 자정을 넘겨 쉰 날 밤에 다시 와도 그날의 돌이 따로 놓인다. 자정을 넘긴 돌은 night를 달아 「12월 26일 밤」이라고 말한다

/** 북두칠성: 손잡이 끝(알카이드)부터 국자의 입(두베)까지, 하늘을 올려다본 모습. 별의 적경과 적위를 평면에 편 값이고 가운데가 0이다 */
const STAR = [[-13.73, -5.29], [-8.60, -0.65], [-4.19, -0.31], [1.18, 0.55], [4.48, -2.57], [11.36, 1.59], [9.52, 6.76]];
const DIM = 3;                                             // 네 번째 별(메그레즈)만 어둡다. 그 자리의 돌은 조금 작게 놓는다
const ORDER = [2, 3, 1, 4, 0, 5, 6];                       // 놓는 차례. 첫 돌은 한가운데에서 시작해 두 손의 엄지에 가리지 않고, 일곱째 돌이 국자의 입을 닫는다

export const dayOf = (now = new Date()) => { const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (now.getHours() < TURN ? 1 : 0), 12), two = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };
const sane = (v, low, high) => (Number.isFinite(v) && v >= low && v <= high ? v : null);
/** 적힌 것 하나를 읽는다. 날짜가 아니면 버리고, 숨의 값이 이상하면 값만 버린다. 돌은 남긴다 */
function read(row) {
  if (!row || typeof row.d !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(row.d)) return null;
  const [y, m, d] = row.d.split('-').map(Number); if (new Date(Date.UTC(y, m - 1, d)).getUTCDate() !== d) return null;      // 2월 31일 같은 날은 없다
  const from = sane(row.from, 1, 60), to = sane(row.to, 1, 60), n = sane(row.n, 1, 999);
  return { d: row.d, ...(from && to ? { from, to } : {}), ...(n ? { n: Math.round(n) } : {}), ...(row.night === true ? { night: true } : {}) };
}

export class Stones {
  constructor(box = null) { this.box = box; this.days = []; this.stuck = false; this.load(); }      // stuck: 자리가 없어 적지 못한 것이 있다
  /** 다른 창에서 놓은 돌도 있을 수 있으니 쓰기 직전마다 다시 읽어 합친다. 저장이 막힌 기기에서는 창을 닫을 때까지만 기억한다 */
  load() {
    let rows = [], text = null; this.deaf = false;
    try { text = this.box?.getItem(KEY); } catch { this.deaf = true; }      // 묻는 것부터 막혔다. 전에 모은 돌이 있을지도 모르니 그 위에 덮어쓰지 않는다
    try { const got = JSON.parse(text || 'null'); if (Array.isArray(got?.days)) rows = got.days.map(read).filter(Boolean); } catch { /* 못 읽으면 지금 아는 돌만 쓴다 */ }
    const all = new Map((this.stuck ? [...rows, ...this.days] : [...this.days, ...rows]).map((r) => [r.d, r]));      // 적지 못한 것이 있으면 아는 쪽이 새것이다
    this.days = [...all.values()].sort((a, b) => (a.d < b.d ? -1 : 1));
    return this;
  }
  /** 숨을 끝까지 마쳤다. 오늘의 돌이 처음 놓이면 참을 돌려준다. 같은 날 또 하면 돌은 그대로 두고, 숨이 길어졌으면 그날의 숨만 새로 적는다 */
  add(breath, now = new Date()) {
    this.load();
    const row = read({ d: dayOf(now), night: now.getHours() < TURN, ...breath }), was = row && this.days.find((r) => r.d === row.d);
    if (!row || (was && !row.to)) return false;
    if (was) this.days[this.days.indexOf(was)] = row; else { this.days.push(row); this.days.sort((a, b) => (a.d < b.d ? -1 : 1)); }
    if (!this.deaf) try { this.box?.setItem(KEY, JSON.stringify({ v: 1, days: this.days })); this.stuck = false; } catch { this.stuck = true; /* 저장이 막혀 있어도 방은 그대로 돈다 */ }
    return !was;
  }
  /** 그릇에 보이는 돌. 가장 가까운 일곱 날이고, 몇 번째 돌이냐에 따라 자리와 생김새가 정해져 날이 지나도 옮겨 다니지 않는다 */
  shown() { const { length: n } = this.days, from = Math.max(0, n - SEVEN); return this.days.slice(from).map((r, i) => ({ ...r, seat: ORDER[(from + i) % SEVEN], kind: (from + i) % KINDS })); }
}

/** 돌 일곱의 자리를 고른다. 달, 글, 단추, 화면 끝, 서로에게서 떨어진 자리 가운데 가장 크고 넉넉하게 펴지는 것이다.
 *  box는 피할 네모들 [왼, 아래, 오른, 위], 모두 짧은 변이 1이고 가운데가 0인 자리다 */
export function seats(shape, moon, boxes) {
  let best = null;                                         // 짧은 휴대폰에서는 넉넉한 자리가 날 때까지 돌을 조금씩 줄여 본다
  for (const less of [1, 0.88, 0.77, 0.68]) { const got = seek(shape, moon, boxes, less); if (!best || got?.gap > best.gap) best = got; if (best?.gap > 0.008) break; }
  return best;
}
function seek(shape, moon, boxes, less) {
  const { hx, hy } = shape, wide = hx > hy * 1.1, long = Math.min(1, Math.max(0, (hy - 0.72) / 0.34)), r = (wide ? 0.050 : 0.049 + 0.013 * long) * less, thin = Math.min(shape.sx, shape.sy);
  const turns = wide ? [-28, -20, -12, -4, 4] : [-108, -96, -84, -72, -60, -48, -36];
  let best = null;
  for (const turn of turns) {
    const c = Math.cos(turn * Math.PI / 180), n = Math.sin(turn * Math.PI / 180), star = STAR.map(([x, y]) => [x * c - y * n, x * n + y * c]);
    for (let k = 0.024 * less; k <= (wide ? 0.0345 : 0.0401); k += 0.002) {
      const at = star.map(([x, y]) => [x * k, y * k]), xs = at.map((p) => p[0]), ys = at.map((p) => p[1]);
      const near = Math.min(...at.map((p, i) => Math.min(...at.slice(i + 1).map((q) => Math.hypot(p[0] - q[0], p[1] - q[1])), 9))) - 2 * r;
      if (near < 0) continue;
      const x0 = -hx + r - Math.min(...xs), x1 = hx - r - Math.max(...xs), y0 = -hy + r - Math.min(...ys), y1 = hy - r - Math.max(...ys);
      for (let i = 0; i <= 15; i++) for (let j = 0; j <= 15; j++) {
        const ox = x0 + (x1 - x0) * i / 15, oy = y0 + (y1 - y0) * j / 15; if (x1 < x0 || y1 < y0) continue;
        let gap = Math.min(near, ox - x0 + 0.004, x1 - ox + 0.004, oy - y0, y1 - oy);
        for (const [x, y] of at) {
          const X = x + ox, Y = y + oy;
          const out = ((Math.abs(X) / shape.sx) ** FULL + (Math.abs(Y - shape.up) / shape.sy) ** FULL) ** (1 / FULL);
          gap = Math.min(gap, Math.hypot(X - moon[0], Y - moon[1]) - moon[2] - r, thin * (1 - out) - r - 0.01);      // 돌은 물속에 둔다
          for (const b of boxes) gap = Math.min(gap, Math.hypot(Math.max(b[0] - X, X - b[2], 0), Math.max(b[1] - Y, Y - b[3], 0)) - r);
          if (gap < 0 && best?.gap >= 0) break;
        }
        if (gap < 0 && best?.gap >= 0) continue;
        // 닿지 않는 것이 먼저다. 0.03만큼 떨어지면 넉넉하고, 그다음은 크게 펴지고 달 가까이 모이는 자리가 낫다
        const score = Math.min(gap, 0.03) * 12 + k * 6 - 0.10 * Math.hypot(ox - moon[0], oy - moon[1]);
        if (!best || score > best.score) best = { score, gap, r, at: at.map(([x, y], q) => [x + ox, y + oy, q === DIM ? r * 0.84 : r]) };
      }
    }
  }
  return best;
}
