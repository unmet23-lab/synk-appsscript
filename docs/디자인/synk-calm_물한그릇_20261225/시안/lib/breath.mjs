// 숨을 이끄는 셈. 손이 먼저 간다: 몸 쪽으로 기울이면 물이 밀려오고(들숨) 되돌리면 빠져나간다(날숨).
// 처음 두 숨은 손을 그대로 따라가며 지금 숨을 읽는다. 그다음부터는 물이 손보다 10분의 1씩만 더 오래 와서 숨이 저절로 길어진다.
// 손이 먼저 돌아서면 물도 그 자리에서 함께 돌아서고, 손이 아직 가고 있으면 물이 기다린다. 재촉하거나 손과 거꾸로 가지 않는다. 화면과 떨어져 있어 node에서 그대로 시험한다.
export const STEP = 1.1;                             // 한 번에 길어지는 만큼. SYNK Calm의 다른 방과 같다(experiences/synk-calm/core/course.mjs)
export const GOAL = { inn: 4.2, out: 6.3 };          // 닿을 숨(초). 지금 숨이 이미 이보다 길면 줄이지 않는다
export const FIRST = { inn: 2.1, out: 2.5 };         // 손에서 숨을 읽지 못했을 때 출발하는 숨
const MOST = { inn: 8, out: 12 };                    // 이보다 길게는 이끌지 않는다
const LEAST = 0.7;                                   // 이보다 빨리 돌아선 손은 숨이 아니라 놀이로 본다(초)
const LOST = 5;                                      // 읽는 동안 손이 이만큼 꼼짝하지 않으면 멈춘 것이다. 물이 먼저 간다(초). 느린 숨은 오래 걸려도 손이 조금씩 간다
const NEAR = 0.88;                                   // 이만큼 온 뒤에 돌아선 손은 제때 돌아선 것으로 친다

/** 손이 가던 쪽에서 돌아선 때를 읽는다. 앞뒤로든 옆으로든 많이 움직이는 쪽 하나로 모아 읽고, 처음 기울인 쪽을 들숨으로 삼는다 */
export class Swing {
  constructor(need = 0.020) { Object.assign(this, { need, ax: 0, ay: -1, xx: 0, xy: 0, yy: 0, sx: null, sy: null, p: 0, v: 0, fast: 0, far: 0, was: 0, dir: 0, size: 0.10, t: 0, left: 0, since: 0, mark: 0, idle: 0 }); }

  /** 기운 정도(라디안)를 받아, 돌아섰으면 새로 가는 쪽(들숨 1, 날숨 -1)을, 아니면 0을 돌려준다. since는 정말 돌아선 때가 몇 초 전인지다 */
  read(x, y, dt) {
    this.t += dt;
    if (this.sx === null) { this.sx = x; this.sy = y; }
    const k = 1 - Math.exp(-dt / 0.06), dx = (x - this.sx) * k, dy = (y - this.sy) * k;      // 잔떨림을 거른다
    this.sx += dx; this.sy += dy;
    this.lie(dx, dy, dt);
    const by = dx * this.ax + dy * this.ay;
    this.p += by; this.v += (by / dt - this.v) * (1 - Math.exp(-dt / 0.10));
    this.fast = Math.max(Math.abs(this.v), this.fast * Math.exp(-dt / 6));
    if (Math.abs(this.p - this.mark) > this.need) { this.mark = this.p; this.idle = 0; } else this.idle += dt;
    if (!this.dir) {                                       // 아직 어느 쪽으로도 가지 않았다
      this.far += (this.p - this.far) * (1 - Math.exp(-dt / 1.5));
      const gone = this.p - this.far;
      if (Math.abs(gone) < this.need * 0.3) this.left = this.t;
      if (Math.abs(gone) < this.need * 1.6) return 0;
      if (gone < 0) for (const n of ['ax', 'ay', 'p', 'v', 'far', 'mark']) this[n] = -this[n];
      return this.turn(1);
    }
    const back = (this.far - this.p) * this.dir, quick = -this.v * this.dir;
    if (back <= 0) this.far = this.p;
    if (back < this.need * 0.3) this.left = this.t;        // 돌아선 곳에 머물던 동안은 다음 숨으로 치지 않는다
    const sure = back > Math.max(this.need, this.size * 0.18), soon = back > Math.max(this.need * 0.6, this.size * 0.06) && quick > Math.max(0.03, this.fast * 0.45);   // 뚜렷하게 되짚어 왔거나, 조금 왔어도 제 빠르기로 오고 있다
    if (!sure && !soon) return 0;
    this.size += (Math.abs(this.far - this.was) - this.size) * 0.5;
    return this.turn(-this.dir);
  }
  turn(dir) { this.was = this.far; this.far = this.p; this.dir = dir; this.since = this.t - this.left; return dir; }

  /** 손이 아직 그쪽(1 들숨, -1 날숨)으로 뚜렷이 가고 있나. 끝에 다다라 느려진 것은 다 간 것으로 본다 */
  going(way) { return this.v * way > Math.max(0.018, this.fast * 0.3); }

  /** 요 몇 초 동안 가장 많이 움직인 쪽으로 읽는 길을 천천히 돌린다 */
  lie(dx, dy, dt) {
    const f = Math.exp(-dt / 4);
    this.xx = this.xx * f + dx * dx; this.xy = this.xy * f + dx * dy; this.yy = this.yy * f + dy * dy;
    if (this.xx + this.yy < 2e-5) return;                  // 가만히 든 손의 떨림에는 돌리지 않는다
    const a = 0.5 * Math.atan2(2 * this.xy, this.xx - this.yy);
    let x = Math.cos(a), y = Math.sin(a), same = x * this.ax + y * this.ay;
    if (Math.abs(same) < 0.35) same = (dx * x + dy * y) * (this.dir || 1);      // 앞뒤로 하다가 옆으로 바꿨다. 지금 가는 쪽을 그대로 잇는다
    if (same < 0) { x = -x; y = -y; }
    this.ax = x; this.ay = y;
  }
}

const ease = (k) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, k))), clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export class Breath {
  /** total: 이끄는 길이(초), patience: 손을 기다려 보는 시간(초) */
  constructor({ total = 100, goal = GOAL, first = FIRST, patience = 9 } = {}) {
    Object.assign(this, { total, goal, first, patience, step: 'wait', t: 0, u: 0, led: 0, rising: false, by: '', len: 0, amount: 0, from: 0, inn: 0, list: [], joined: 0, turns: 0, natural: null, plan: { ...first }, swing: new Swing() });
  }

  /** 지금까지 온전히 쉰 숨의 수 */
  get n() { return this.list.length; }
  /** 이번 들숨이나 날숨이 얼마나 갔나(0~1) */
  get k() { return this.len ? Math.min(1, this.u / this.len) : 0; }
  /** 손이 함께 가고 있나. 가만히 듣기만 하는 손이면 물이 조금 더 크게 숨 쉬어 보인다 */
  get held() { return this.swing.dir !== 0 && this.swing.idle < 4; }
  /** 한 숨의 길이(초). 처음 읽은 것과 마지막에 쉰 것 */
  get grew() { const b = this.list.at(-1); return this.natural && b ? { from: this.natural.inn + this.natural.out, to: b.inn + b.out } : null; }
  /** 이끄는 동안 숨이 갈릴 때마다 손도 함께 돌아섰나 */
  get together() { return this.turns > 3 && this.joined / this.turns > 0.6; }

  /** 한 걸음. 숨이 갈렸으면 { rising, sec, by }를, 다 마쳤으면 { over: true }를 돌려준다. sec은 이번 들숨이나 날숨에 남은 시간이다 */
  read(x, y, dt) {
    const { swing } = this, turned = swing.read(x, y, dt), ago = swing.since;
    if (this.step === 'over') return null;
    this.t += dt;
    let news = null;
    if (this.step === 'wait') {
      if (turned) { this.step = 'read'; news = this.flip(true, 'hand', ago); }
      else if (this.t > this.patience) { this.step = 'lead'; news = this.flip(true, 'water', 0); }
    } else {
      this.u += dt; if (this.step === 'lead') this.led += dt;
      const way = this.rising ? 1 : -1, early = turned === -way;                   // 물이 다 오기 전에 손이 먼저 돌아섰다
      if (turned === way) this.joined++;                                           // 물이 돌아서는 것을 듣고 손이 따라 돌아섰다
      if (this.step === 'read') {
        if (early && this.u - ago > LEAST) news = this.flip(!this.rising, 'hand', ago);
        else if (swing.idle > LOST) { this.step = 'lead'; news = this.flip(!this.rising, 'water', 0); }
      } else if (early && this.u - ago > Math.max(0.8, this.len * 0.3)) news = this.flip(!this.rising, 'hand', ago);
      else if (swing.dir === -way && swing.going(-way) && Math.min(this.u, swing.t - swing.left) > 1.2) news = this.flip(!this.rising, 'hand', 0.3);   // 어긋난 채로 손이 줄곧 거꾸로 가고 있다. 손에 맞춘다
      else if (this.u >= this.len && (!swing.going(way) || this.u > MOST[this.rising ? 'inn' : 'out'])) news = this.flip(!this.rising, 'water', 0);
    }
    if (this.step !== 'wait' && this.step !== 'over') { const e = ease(this.u / this.len); this.amount = this.rising ? this.from + (1 - this.from) * e : this.from * (1 - e); }
    return news;
  }

  /** 숨이 갈린다. ago는 정말 갈린 때가 몇 초 전인지다 */
  flip(rising, by, ago) {
    if (this.len) {
      const took = this.u - ago;
      if (this.step === 'lead') { this.turns++; if (by === 'hand') this.joined++; this.grow(this.rising ? 'inn' : 'out', took); }
      if (this.rising) this.inn = took;
      else {
        this.list.push({ inn: this.inn, out: took });
        if (this.step === 'read') this.know();
        else if (this.led >= this.total - (this.plan.inn + this.plan.out) * 0.5) { this.step = 'over'; this.amount = 0; return { over: true }; }
      }
    }
    Object.assign(this, { rising, by, u: ago, from: this.amount });
    this.len = this.step === 'lead' ? this.plan[rising ? 'inn' : 'out'] : clamp((rising ? this.list.at(-1)?.inn : this.list.at(-1)?.out || this.inn * 1.2) || 2.4, 1.2, 8);      // 읽는 동안에는 앞의 숨만큼 가리라 어림한다
    return { rising, sec: Math.max(0.6, this.len - ago), by };
  }

  /** 두 숨을 읽었으면 지금 숨으로 삼고 거기서부터 이끈다. 숨이라기에 너무 빠른 손짓은 세지 않는다 */
  know() {
    const ok = this.list.filter((b) => b.inn + b.out > 1.8).slice(-2);
    if (ok.length < 2 && this.t < 22) return;
    const mid = (key) => ok.reduce((s, b) => s + b[key], 0) / ok.length;
    if (ok.length) this.natural = { inn: Math.min(MOST.inn, mid('inn')), out: Math.min(MOST.out, mid('out')) };
    this.plan = { ...(this.natural || this.first) }; this.step = 'lead';
  }

  /** 다음 들숨이나 날숨의 길이. 방금 쉰 만큼에서 10분의 1만 늘린다. 손이 먼저 돌아섰으면 그만큼 물러나되 처음 읽은 숨보다 빨라지지는 않고, 손이 더 오래 갔으면 그 길이를 받아들인다 */
  grow(key, took) {
    const was = this.len, real = took < was * NEAR ? took : clamp(took, was, was * 1.25);
    const next = Math.max(real, Math.min(real, was) * STEP, was * 0.75, 0.9 * (this.natural || this.first)[key]);
    this.plan[key] = Math.min(MOST[key], Math.max(real, Math.min(this.goal[key], next)));
  }
}
