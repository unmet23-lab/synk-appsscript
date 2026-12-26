// 숨을 이끄는 셈. 손이 먼저 간다: 몸 쪽으로 기울이면 물이 밀려오고(들숨) 되돌리면 빠져나간다(날숨).
// 처음 두 숨은 손을 그대로 따라가며 지금 숨을 읽는다. 그다음부터는 물이 손보다 10분의 1씩만 더 오래 와서 숨이 저절로 길어진다.
// 손이 먼저 돌아서면 물도 그 자리에서 함께 돌아서고, 손이 아직 가고 있으면 물이 기다린다. 재촉하거나 손과 거꾸로 가지 않는다. 화면과 떨어져 있어 node에서 그대로 시험한다.
export const STEP = 1.1;                             // 한 번에 길어지는 만큼. SYNK Calm의 다른 방과 같다(experiences/synk-calm/core/course.mjs)
export const GOAL = { inn: 4.2, out: 6.3 };          // 닿을 숨(초). 지금 숨이 이미 이보다 길면 줄이지 않는다
export const FIRST = { inn: 2.1, out: 2.5 };         // 손에서 숨을 읽지 못했을 때 출발하는 숨
const MOST = { inn: 8, out: 12 };                    // 이보다 길게는 이끌지 않는다
const LEAST = 0.7;                                   // 이보다 빨리 돌아선 손은 숨이 아니라 놀이로 본다(초)
const BRISK = 1.8;                                   // 다녀오는 데 이만큼도 안 걸리면 역시 놀이다(초). 그릇의 물을 재미로 찰랑이면 이쯤 빠르다. 숨으로 따라가면 글이 1초에 한 번 넘게 바뀐다
const LOST = 5;                                      // 읽는 동안 손이 이만큼 꼼짝하지 않으면 멈춘 것이다. 물이 먼저 간다(초). 느린 숨은 오래 걸려도 손이 조금씩 간다
const LONG = 12;                                     // 읽는 동안 이만큼 지나도 숨이 갈리지 않으면(줄곧 흔들거나 한쪽으로만 가면) 물이 먼저 간다(초)
const HEAR = 2.2;                                    // 물이 먼저 돌아섰을 때 함께 오던 손이 듣고 따라 돌아설 틈(초). 숨이 이보다 짧아도 물이 혼자 또 돌아서지 않는다
const SMALL = 0.045;                                 // 이보다 작게(2.6도) 오간 것은 숨으로 치지 않는다. 가만히 든 손도 그쯤은 천천히 흔들린다(라디안)
const GUESS = 4.2;                                   // 맨 처음 들숨은 얼마나 길지 모른다. 물소리가 손보다 먼저 잦아들지 않게 넉넉히 잡는다(초)

/** 손이 가던 쪽에서 돌아선 때를 읽는다. 권하는 글대로 앞뒤로 읽고 몸 쪽이 들숨이다. 손이 뚜렷이 옆으로만 오가면 옆으로 읽고, 그때는 처음 기울인 쪽이 들숨이다 */
export class Swing {
  constructor(need = 0.020) { Object.assign(this, { need, across: true, ax: 0, ay: -1, xx: 0, yy: 0, sx: null, sy: null, lx: 0, ly: 0, p: 0, v: 0, fast: 0, far: 0, was: 0, dir: 0, size: 0.10, t: 0, left: 0, since: 0, took: 0, trip: 0, went: 0, began: 0, top: 0, seen: 0, peak: 0, mark: 0, idle: 0, hx: 0, hy: 0, tx: 0, ty: 0 }); }

  /** 기운 정도(라디안)를 받아, 돌아섰으면 새로 가는 쪽(들숨 1, 날숨 -1)을, 아니면 0을 돌려준다. since는 정말 돌아선 때가 몇 초 전인지다 */
  read(x, y, dt) {
    this.t += dt;
    if (this.sx === null) { this.sx = this.lx = this.hx = x; this.sy = this.ly = this.hy = y; }
    const k = 1 - Math.exp(-dt / 0.06), dx = (x - this.sx) * k, dy = (y - this.sy) * k;      // 잔떨림을 거른다
    this.sx += dx; this.sy += dy;
    if (!this.dir) {                                       // 시작하기 전에 들고 있던 자세. 천천히 달라지는 것은 따라간다
      const h = 1 - Math.exp(-dt / 5); this.hx += (this.sx - this.hx) * h; this.hy += (this.sy - this.hy) * h;
      if (Math.abs(this.sx - this.hx) < this.need * 0.3) this.tx = this.t;
      if (Math.abs(this.sy - this.hy) < this.need * 0.3) this.ty = this.t;
    }
    this.lie(dt);
    const by = dx * this.ax + dy * this.ay;
    this.p += by; this.v += (by / dt - this.v) * (1 - Math.exp(-dt / 0.10));
    this.fast = Math.max(Math.abs(this.v), this.fast * Math.exp(-dt / 6)); this.peak = Math.max(this.peak, this.v * this.dir);      // 요즘 가장 빨랐던 것과, 이번에 가는 동안 가장 빨랐던 것
    if (Math.abs(this.p - this.mark) > Math.min(this.need, Math.max(0.012, this.went * 0.2))) { this.mark = this.p; this.idle = 0; } else this.idle += dt;      // 얼마나 꼼짝하지 않았나(초). 작게 기울이는 손은 천천히 갈 때도 작게 가므로 방금 오간 폭에 견주어 본다
    if (!this.dir) {                                       // 아직 어느 쪽으로도 가지 않았다
      const out = this.p < this.far && !this.ax;            // 바깥으로 먼저 민 손이다. 몸 쪽으로 돌아설 때부터 들숨으로 읽는다
      this.far = out ? this.p : this.far + (this.p - this.far) * (1 - Math.exp(-dt / 5));      // 든 자세가 천천히 달라지는 것은 따라가되, 아주 느린 숨까지 놓치지는 않을 만큼만 따라간다
      const gone = this.p - this.far;
      if (Math.abs(gone) < this.need * 0.3) this.left = this.t;
      if (Math.abs(gone) < SMALL * 0.85) return 0;
      if (gone < 0) for (const n of ['ax', 'p', 'v', 'far', 'mark']) this[n] = -this[n];
      return this.turn(1);
    }
    if (this.t - this.seen > 4) this.size *= Math.exp(-dt / 3);      // 한참 돌아서지 않았다. 크게 기울이다 작게 기울이는 손일 수 있으니 폭의 어림을 줄여 간다
    const back = (this.far - this.p) * this.dir, quick = -this.v * this.dir;
    if (back <= 0) { this.far = this.p; this.top = this.t; }      // top은 끝에 다다른 때다. 그 뒤로 머문 동안은 간 것이 아니다
    if (back < this.need * 0.3) this.left = this.t;        // 돌아선 곳에 머물던 동안은 다음 숨으로 치지 않는다
    const sure = back > Math.max(this.need, this.size * 0.18), soon = back > Math.max(this.need * 0.6, this.size * 0.06) && quick > Math.max(0.03, this.fast * 0.45);   // 뚜렷하게 되짚어 왔거나, 조금 왔어도 제 빠르기로 오고 있다
    if (!sure && !soon) return 0;
    this.size += (Math.abs(this.far - this.was) - this.size) * 0.5;
    return this.turn(-this.dir);
  }
  /** took과 went는 앞에서 돌아선 때부터 이번에 돌아선 때까지 걸린 초와 옮겨 간 폭이다. 맨 처음 움직인 것은 폭을 가리지 않는다(1).
   *  trip은 다녀오는 데 걸린 초다. 앞의 손짓이 없거나, 이번 것의 절반도 못 간 망설임이었으면 이번 것의 곱절로 어림한다 */
  turn(dir) {
    const went = this.dir ? Math.abs(this.far - this.was) : 1, took = this.left - this.began, back = this.went < 1 && this.went > went / 2 ? this.took : took;
    Object.assign(this, { went, took, trip: took + back, was: this.far, far: this.p, dir, peak: 0, seen: this.t, since: this.t - this.left, began: this.left });
    return dir;
  }

  /** 정말 기울이고 있나. 방금 오간 폭도 지금 가고 있는 폭도 작으면 가만히 든 손이 저절로 흔들리는 것이다 */
  get wide() { return Math.max(this.went, (this.p - this.was) * this.dir) > SMALL; }

  /** 손이 아직 그쪽(1 들숨, -1 날숨)으로 뚜렷이 가고 있나. 끝에 다다라 느려진 것은 다 간 것으로 본다 */
  going(way) { return this.dir === way && this.v * way > Math.max(0.018, this.peak * 0.3) && (this.p - this.was) * way > SMALL * 0.6; }

  /** across: 옆으로 기울이는 것도 읽나. 마우스와 손끝에게는 아래로 당기라고 하므로 앞뒤만 읽는다.
   *  요 몇 초 동안 앞뒤로 간 길과 옆으로 간 길을 견주어 어느 쪽으로 읽을지 정한다. 빠르기가 아니라 길이로 견주므로, 옆으로 한 번 크게 다녀온 손도 앞뒤로 당기기 시작하면 바로 앞뒤로 읽힌다 */
  lie(dt) {
    const k = 1 - Math.exp(-dt / 0.25), dx = (this.sx - this.lx) * k, dy = (this.sy - this.ly) * k, d = Math.hypot(dx, dy) + 1e-9, f = Math.exp(-dt / 4);
    this.lx += dx; this.ly += dy; this.xx = this.xx * f + dx * dx / d; this.yy = this.yy * f + dy * dy / d;
    const was = this.ax !== 0, side = this.across && this.yy < this.xx * (was ? 0.4 : 0.2) && (was || this.xx > 0.012);
    if (side === was) return;
    if (!this.dir) {                                       // 아직 시작하지 않은 손이다. 어느 쪽으로 읽을지 알아채기 전에 이미 간 만큼을 쳐 준다. 버리면 조금만 기울이는 손은 되돌아올 때부터 읽혀 들숨과 날숨이 뒤바뀐다
      const gone = side ? this.sx - this.hx : this.hy - this.sy;
      this.ax = side ? Math.sign(gone) || 1 : 0; this.ay = side ? 0 : -1; this.p = side ? Math.abs(gone) : gone; this.left = side ? this.tx : this.ty;
      this.far = this.was = this.mark = 0; return;
    }
    this.ax = side ? Math.sign(dx) * this.dir : 0; this.ay = side ? 0 : -1;      // 도중에 옆으로 바꾸면 지금 가는 쪽을 그대로 잇는다
    this.far = this.was = this.mark = this.p;
  }
}

const ease = (k) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, k))), clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export class Breath {
  /** total: 이끄는 길이(초), patience: 손을 기다려 보는 시간(초) */
  constructor({ total = 100, goal = GOAL, first = FIRST, patience = 9 } = {}) {
    Object.assign(this, { total, goal, first, patience, step: 'wait', t: 0, u: 0, rising: false, by: '', len: 0, amount: 0, from: 0, inn: 0, gone: 0, stood: 0, led: 0, guided: false, along: false, both: true, self: 0, list: [], joined: 0, turns: 0, natural: null, plan: { ...first }, swing: new Swing() });
  }

  /** 지금까지 온전히 쉰 숨의 수 */
  get n() { return this.list.length; }
  /** 이번 들숨이나 날숨이 얼마나 갔나(0~1) */
  get k() { return this.len ? Math.min(1, this.u / this.len) : 0; }
  /** 손이 함께 가고 있나. 가만히 듣기만 하는 손이면 물이 조금 더 크게 숨 쉬어 보인다 */
  get held() { return this.swing.dir !== 0 && this.swing.wide && this.swing.idle < 4; }
  /** 한 숨의 길이(초). 처음 읽은 것과, 손이 함께 간 마지막 숨. 끝의 두 숨을 물이 혼자 쉬었으면 읽은 것이 없으니 말하지 않는다.
   *  처음에 까딱이며 놀다가 곧 제 힘으로 훨씬 길게 쉰 손이면 그것이 지금 숨이다. 논 것에서부터 길어졌다고 말하지 않는다 */
  get grew() {
    const b = this.list.slice(-2).reverse().find((v) => v.mine); if (!this.natural || !b) return null;
    const read = this.natural.inn + this.natural.out, calm = this.list.slice(0, 5).filter((v) => v.mine && v.own > read * 1.3).map((v) => v.inn + v.out);      // 물을 따라 1할씩 늘린 손은 다섯째 숨에도 1.3배에 못 미친다
    return { from: Math.max(read, ...calm), to: b.inn + b.out };
  }
  /** 이끄는 동안 손도 함께 오갔나 */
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
      this.u += dt; this.gone += dt; if (this.step === 'lead') this.led += dt;
      const way = this.rising ? 1 : -1, back = Math.abs(swing.p - swing.was) / swing.size, since = swing.t - swing.began, at = this.u - since;      // 손이 정말 돌아선 때(at, 이 숨의 몇 초째)와 거기서 되짚어 온 만큼(back)
      const against = swing.dir === -way && swing.took > LEAST && swing.trip > BRISK && swing.went > SMALL;      // 물이 다 오기 전에 손이 먼저 돌아섰다. 너무 빨리 오간 손은 놀이이고, 아주 조금 오간 손은 가만히 든 것이다. 빨리 들이쉬고 길게 내쉬는 숨은 다녀온 데 걸린 초로 보므로 놓치지 않는다
      if (this.step === 'read') {
        const steady = swing.top - swing.began > BRISK / 2, { gone } = this;       // 지금 손짓이 놀이라기에는 길게 가고 있다
        if (against && at > LEAST) news = this.flip(!this.rising, 'hand', since);
        else if (swing.dir === -way && steady && Math.abs(swing.p - swing.was) > SMALL) { news = this.flip(!this.rising, 'hand', since); this.gone = gone; }      // 앞의 손짓은 짧게 스친 것이었고(소리 단추에 다녀온 마우스처럼) 지금은 반대쪽으로 뚜렷이 가고 있다. 놀이가 이어지는 것일 수도 있으니 기다린 시간은 그대로 둔다
        else if (turned === way) { this.u = ago; this.from = this.amount; }        // 잘게 흔들다가 다시 그쪽으로 간다. 앞의 손짓은 버리고 숨은 여기서부터 센다
        else if (swing.idle > LOST || (gone > LONG && (!steady || since > LONG))) { this.step = 'lead'; news = this.flip(!this.rising, 'water', 0); }      // 오래 놀다가 막 숨을 쉬기 시작한 손이면 그 손짓이 끝날 때까지 둔다
      } else if (against && at > Math.max(0.8, this.len * 0.3) && (at > this.len * 0.7 || back > 0.35)) news = this.flip(!this.rising, 'hand', since);      // 숨이 한창일 때 돌아선 것은 뚜렷해야(폭의 3분의 1 넘게 되짚어 와야) 듣는다. 손이 조금 떨린 것일 수 있다
      else if (swing.dir === -way && swing.going(-way) && Math.min(this.u, since) > 1.2) news = this.flip(!this.rising, 'hand', 0.3);   // 어긋난 채로 손이 줄곧 거꾸로 가고 있다. 손에 맞춘다
      else if (this.u >= this.len) {
        const still = swing.going(way) && this.u < MOST[this.rising ? 'inn' : 'out'], late = swing.dir === -way && at <= 0 && this.along && this.u < HEAR;      // 손이 아직 가고 있거나, 함께 오던 손이 아직 따라 돌아서지 않았다. 물이 손을 두고 혼자 또 돌아서지 않게 기다린다
        if (!still && !late) news = this.flip(!this.rising, 'water', 0);
      }
    }
    if (this.step !== 'wait' && this.step !== 'over') { const e = ease(this.u / this.len); this.amount = this.rising ? this.from + (1 - this.from) * e : this.from * (1 - e); }
    return news;
  }

  /** 숨이 갈린다. ago는 정말 갈린 때가 몇 초 전인지다 */
  flip(rising, by, ago) {
    if (this.len) {
      const { swing } = this, took = this.u - ago, way = this.rising ? 1 : -1, since = swing.t - swing.began, own = swing.dir === way ? Math.min(took, since) : this.u > since ? Math.min(took, swing.took) : 0;      // own: 이 숨에서 손이 제 힘으로 간 시간. 물소리를 듣고 늦게 따라온 틈은 뺀다
      const moved = (swing.p - this.stood) * way, mine = this.step === 'read' || (swing.wide && moved > Math.max(0.012, swing.size * 0.3));      // 이 숨 동안 손도 정말 그쪽으로 옮겨 갔나. 숨 끝에서 손이 조금 떨리는 것은 상관없고, 가만히 들고만 있어 작게 흔들리는 손은 함께 간 것이 아니다
      if (this.guided) { this.turns++; if (mine) this.joined++; this.grow(this.rising ? 'inn' : 'out', took, own); }      // 읽다가 손이 멈춰 물이 넘겨받은 숨은 이끈 것으로 치지 않는다. 멈춰 있던 동안이 숨의 길이가 되어 버린다
      this.along = mine;
      const blip = this.step === 'read' && took < LEAST;   // 짧게 스친 것은 숨으로 적지 않는다
      if (this.rising) { this.inn = blip ? 0 : took; this.both = mine; this.self = own; }
      else {
        if (this.inn && !blip) this.list.push({ inn: this.inn, out: took, mine: this.both && mine, own: this.self + own });      // mine은 들숨과 날숨을 모두 손이 함께 갔나, own은 그 가운데 손이 제 힘으로 간 시간
        if (this.step === 'read') this.know();
        else if (this.led >= this.total - (this.plan.inn + this.plan.out) * 0.5) { this.step = 'over'; this.amount = 0; return { over: true }; }
      }
    }
    Object.assign(this, { rising, by, u: ago, from: this.amount, gone: 0, stood: this.swing.p, guided: this.step === 'lead' });
    this.len = this.step === 'lead' ? this.plan[rising ? 'inn' : 'out'] : clamp((rising ? this.list.at(-1)?.inn : this.list.at(-1)?.out || this.inn * 1.2) || GUESS, 1.2, 8);      // 읽는 동안에는 앞의 숨만큼 가리라 어림한다
    return { rising, sec: Math.max(0.6, this.len - ago), by };
  }

  /** 두 숨을 읽었으면 지금 숨으로 삼고 거기서부터 이끈다. 숨이라기에 너무 빠른 손짓은 세지 않는다 */
  know() {
    const ok = this.list.filter((b) => b.inn + b.out > BRISK).slice(-2);
    if (ok.length < 2 && (this.t < 22 || this.n < 2)) return;      // 까딱이던 것이 섞여 두 숨을 못 채웠어도 22초가 지나면 읽은 것으로 간다. 느린 숨은 오래 걸려도 둘까지 읽는다
    const mid = (key) => ok.reduce((s, b) => s + b[key], 0) / ok.length;
    if (ok.length) this.natural = { inn: Math.min(MOST.inn, mid('inn')), out: Math.min(MOST.out, mid('out')) };
    this.plan = { ...(this.natural || this.first) }; this.step = 'lead';
  }

  /** 다음 들숨이나 날숨의 길이. 방금 정말 쉰 만큼에서 10분의 1만 늘린다. 손이 먼저 돌아섰으면 그만큼 물러나되 처음 읽은 숨보다 빨라지지는 않는다. 손이 제 힘으로 더 오래 갔으면 그 길이를 그대로 받아들인다. 물이 늘린 것이 아니라 손이 그렇게 쉰 것이다 */
  grow(key, took, own) {
    const was = this.len, real = Math.min(took, was), kept = Math.max(own, real);
    const next = Math.max(real * STEP, was * 0.75, 0.9 * (this.natural || this.first)[key]);
    this.plan[key] = Math.min(MOST[key], Math.max(kept, Math.min(this.goal[key], next)));
  }
}
