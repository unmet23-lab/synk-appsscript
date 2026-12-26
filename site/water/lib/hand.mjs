// 손의 기울기를 읽는다. 처음 든 자세를 반듯한 자리로 삼아서, 눕히지 않고 보던 각도 그대로 들어도 물이 가운데에 고인다.
// 기울기를 못 읽는 기기에서는 손끝이나 마우스가 있는 쪽으로 그릇이 기운다.
const RAD = Math.PI / 180;
const REACH = 0.22;          // 이만큼(약 12.6도) 기울이면 물이 거의 끝까지 쏠린다
export const LEAN = [0.135, 0.062];   // 물낯이 눕는 가장 큰 기울기(옆, 위아래). 휴대폰 그릇의 값이고, 넓은 그릇에서는 fit()이 그릇에 맞춰 준다
// 손떨림 거르개. 손이 느릴 때는 깊게 걸러 떨림을 지우고, 빠를 때는 얕게 걸러 늦지 않게 따라간다
const CALM = 0.5, QUICK = 16;          // 가만히 있을 때 거르는 자리(헤르츠), 손 빠르기 1라디안/초마다 올리는 만큼
const REST = 0.010;                    // 반듯한 자리에서 이만큼(약 0.6도) 안쪽의 흔들림은 물에 거의 전하지 않는다

/** 기기가 알려 준 각도를 화면에서 본 중력의 쪽으로 바꾼다: 오른쪽, 위, 화면 밖이 양수 */
export function down(beta, gamma, turn = 0) {
  const b = beta * RAD, g = gamma * RAD, a = turn * RAD;
  const x = Math.cos(b) * Math.sin(g), y = -Math.sin(b), z = -Math.cos(b) * Math.cos(g);
  return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a), z];
}

/** 처음 자세 from에서 지금 to까지 그릇이 어느 쪽으로 얼마나 기울었나(라디안에 가까운 값) */
export function lean(from, to) {
  const s = from[2] > 0.25 ? 1 : -1;                       // 누워서 올려다볼 때는 화면이 아래를 본다
  const c = from[2] * s;
  // from을 (0,0,s)로 돌리는 가장 짧은 회전을 to에 그대로 건다
  const vx = from[1] * s, vy = -from[0] * s;
  const wx = vy * to[2], wy = -vx * to[2], wz = vx * to[1] - vy * to[0];
  const k = 1 / (1 + Math.max(-0.98, c));
  return [to[0] + wx + (vy * wz) * k, to[1] + wy + (-vx * wz) * k];
}

export class Hand {
  /** heed가 거짓이면 기울기를 듣지 않는다(마우스가 주인인 화면) */
  constructor(el, view = window, heed = true) {
    Object.assign(this, { el, view, kind: 'none', x: 0, y: 0, rawX: 0, rawY: 0, home: null, now: null, events: 0, last: 0, first: 0, point: null, seen: [], speed: 0, settle: 9, most: LEAN, pull: false });
    this.can = heed && typeof view.DeviceOrientationEvent?.requestPermission === 'function';
    this.onTilt = (e) => this.tilt(e);
    if (heed) this.listen();                                // 묻지 않아도 들려주는 기기가 많다. 안 들리면 첫 손끝에서 묻는다
    const tips = new Map();                                 // 닿아 있는 손끝들. 하나를 떼어도 남은 손끝으로 계속 기울인다
    el.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') { if (this.pull) e.home = [e.clientX, e.clientY]; tips.set(e.pointerId, e); this.touch(e); } });      // 숨을 따라갈 때(pull)는 닿은 자리가 반듯한 자리다. 화면 어디에 대든 아래로 당기면 들숨이다
    el.addEventListener('pointermove', (e) => { const was = tips.get(e.pointerId); if (was) { e.home = was.home; tips.set(e.pointerId, e); } else if (e.pointerType !== 'mouse') return; this.touch(e); });
    for (const n of ['pointerup', 'pointercancel']) el.addEventListener(n, (e) => { if (!tips.delete(e.pointerId)) return; const left = [...tips.values()].at(-1); if (left) this.touch(left); else this.point = null; });
    el.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') this.point = null; });
  }

  listen() { this.view.addEventListener('deviceorientation', this.onTilt, { passive: true }); }

  /** 지금 든 자세를 반듯한 자리로 삼는다. 움직일 때만 신호를 주는 기기도 있어, 새로 모으지 않고 마지막에 들은 자세를 쓴다 */
  rest() { if (this.home) this.home = this.now = this.got; }

  /** 기울기가 안 들리고 물어볼 길이 있으면 참. 아이폰이 그렇고, 묻는 기능만 있고 그냥 들려주는 크롬은 아니다 */
  get asks() { return this.can && !this.events; }

  /** 아이폰은 톡 누른 순간에만 물어볼 수 있다. 밀었다 뗀 손길에는 묻는 것부터 막히므로(again) 다음 손길에서 다시 묻는다 */
  async ask() {
    if (!this.asks) return this.events ? 'granted' : 'none';
    try { return await this.view.DeviceOrientationEvent.requestPermission(); } catch { return 'again'; }
  }

  tilt(e) {
    if (e.beta === null || e.gamma === null) return;
    const turn = this.view.screen?.orientation?.angle ?? this.view.orientation ?? 0;
    const at = performance.now();
    if (turn !== this.turn) { this.turn = turn; this.home = null; this.seen = []; this.first = 0; }   // 눕히는 도중의 한 장이 아니라, 처음 들 때처럼 0.25초를 모아 새 자리를 잡는다
    const got = down(e.beta, e.gamma, turn);
    if (this.now && this.home) {
      const dt = Math.min(0.1, Math.max(0.004, (at - this.last) / 1000));
      const fast = Math.hypot(...got.map((v, i) => v - this.got[i])) / dt;
      this.speed += (fast - this.speed) * (1 - Math.exp(-dt / 0.10));
      const k = 1 - Math.exp(-2 * Math.PI * (CALM + QUICK * this.speed) * dt);
      this.now = this.now.map((v, i) => v + (got[i] - v) * k);
    } else this.now = got;
    this.got = got;
    this.events++; this.last = at; this.first ||= at; this.stamp = e.timeStamp;
    if (!this.home) {                                       // 0.25초쯤의 자세를 모아 반듯한 자리로 삼는다
      this.seen.push(this.now);
      if (at - this.first < 250 && this.seen.length < 14) return;
      const m = [0, 1, 2].map((i) => this.seen.reduce((s, v) => s + v[i], 0) / this.seen.length), n = Math.hypot(...m) || 1;
      this.home = m.map((v) => v / n);
    }
    this.kind = 'tilt';
  }

  touch(e) {
    if (this.kind === 'tilt' && performance.now() - this.last < 600) return;   // 기울기가 살아 있으면 화면에 닿은 엄지는 무시한다
    const r = this.el.getBoundingClientRect(), s = Math.min(r.width, r.height) / 2, [x, y] = e.home || [r.left + r.width / 2, r.top + r.height / 2];
    this.point = [(e.clientX - x) / s, -(e.clientY - y) / s];
    this.kind = e.pointerType === 'mouse' ? 'mouse' : 'touch';
  }

  /** 지금 손이 기운 만큼을 물낯의 기울기로 바꿔 준다 */
  read(dt) {
    let x = 0, y = 0, tau = 0.03;
    if (this.kind === 'tilt' && this.home) {
      [x, y] = lean(this.home, this.now);
      const r = x * x + y * y, soft = r / (r + REST * REST);
      x *= soft; y *= soft;
      tau = 0.016;
      // 반듯한 자리는 손이 가만히 있을 때만 지금 자세를 천천히 따라온다. 어떤 각도로 들어도 멈추면 물이 가운데로 돌아온다
      const k = 1 - Math.exp(-dt / (this.speed > 0.12 ? 40 : this.settle));
      const h = this.home.map((v, i) => v + (this.now[i] - v) * k), n = Math.hypot(...h) || 1;
      this.home = h.map((v) => v / n);
    } else if (this.point) { x = this.point[0] * 0.19; y = this.point[1] * 0.15; tau = 0.16; } else tau = 0.35;
    const k = 1 - Math.exp(-dt / tau);
    this.rawX += (x - this.rawX) * k; this.rawY += (y - this.rawY) * k;
    this.x = this.most[0] * Math.tanh(this.rawX / REACH);
    this.y = this.most[1] * Math.tanh(this.rawY / REACH);
    return this;
  }
}
