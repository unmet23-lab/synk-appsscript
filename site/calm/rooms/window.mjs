// 서린 창. 하얗게 서린 밤 창에 손끝으로 적으면 그 자리로 밖이 비치고, 손을 떼면 위에서부터 천천히 걷힌다. 꾹 누르면 입김처럼 다시 서린다.
// 숨을 이끌지 않는 방이라 되풀이와 손끝과 글을 스스로 갖는다. 들고 나기와 소리 장치는 room/own.mjs가 맡는다.
// 적은 말은 그림판 위의 김으로만 있다. 저장하지도, 보내지도, 읽지도 않고, 다른 앱에 다녀오면 곧바로 지운다.
import { clamp, mix, near } from '../room/math.mjs';
import { PaneSound, prepare } from '../sound/pane.mjs';
import { fine, pause } from './gl.mjs';
import { artOf, readView, seats } from './seats.mjs';
import { Pane, SHADERS, warm } from './window-gl.mjs';
import { drip, trace } from './window-script.mjs';

const LABEL = '하얗게 서린 창. 손끝으로 적으면 김이 걷히고 창밖의 밤이 보여요. 스페이스 막대를 꾹 누르면 김이 다시 서려요';
const HELP = '지금 많이 힘드시면';
const HINT = {
  sound: '창을 톡 건드리면 소리가 켜져요',
  first: '적은 말은 어디에도 남지 않아요',
  hand: '창에 손끝으로 적어 보세요',
  mouse: '마우스를 누른 채 적어 보세요',
  again: '창을 꾹 누르면 김이 다시 서려요',
  flat: '이 기기에서는 멈춘 그림만 보여요',
};
// 손을 뗀 뒤 흐른 시간(초)과 걷힌 데(0 위, 1 아래). 풍경은 7초쯤, 불 켜진 창은 20초쯤 드러나고 38초면 끝난다
const CLEAR = [[0, -0.06], [3, 0.26], [7, 0.58], [13, 0.8], [21, 1], [30, 1.21], [38, 1.6]];
const END = CLEAR.at(-1)[0];
const HOLD_SEC = 0.42; // 이만큼 가만히 누르면 입김이다
const WET_PX = 40; // 이만큼 문지른 획에는 물이 모여 한 줄기 흘러내린다
const MIST_SEC = 0.35; // 보이는 채로 적은 것을 지울 때는 이만큼에 걸쳐 하얗게 덮는다
const GAZE_SEC = 60; // 다 걷힌 밤을 바라보는 동안 화면이 꺼지지 않게 둔다
const FOG = ['#383a42', '#42444a']; // 김이 서린 화면의 위아래 끝 빛깔과, 다 걷힌 밤의 것
const NIGHT = ['#07060c', '#131217'];

/** 0에서 1로 부드럽게. x가 a면 0, b면 1 */
const rise = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** 적어 둔 점들 사이를 잇는다 */
function along(rows, x) {
  const i = rows.findIndex(([at]) => x <= at);
  if (i < 1) return i ? rows.at(-1)[1] : rows[0][1];
  const [[a, u], [b, v]] = [rows[i - 1], rows[i]];
  return mix(u, v, (x - a) / (b - a));
}

class Frost {
  constructor(place, tools) {
    Object.assign(this, { place, tools, over: false, held: true, lostAt: -Infinity }); // held인 동안에는 그리지도, 손길과 글쇠를 받지도 않는다. 첫 장을 그리면 풀린다
    this.mouse = tools.root.classList.contains('has-fine-pointer');
    this.hands = new Map(); // 지금 창에 닿아 있는 손끝들. 떼면 곧바로 잊는다
    this.S = {
      t: 0, now: 0, // 처음 그린 뒤, 그리고 창이 다 드러난 뒤 흐른 초
      light: tools.grown ? 1 : 0, shut: 1,
      used: false, wrote: false, went: 0, rest: 0, clear: 0, quiet: 0, gaze: 0, again: false, mist: 0, // used는 적거나 입김을 불어 처음 글이 덮였는지, went는 적은 길이
      breath: null, blown: false, wet: [], drips: [], trail: [], dripped: 0, drawn: [],
      bell: false, turn: [0, 0], lean: [0, 0], sway: [0, 0], greeted: false, tried: false, deaf: false, begged: 0,
    };
    place.innerHTML = `<p class="hint" role="status" aria-live="polite"></p><button type="button" class="key help" data-open-sheet="near" aria-haspopup="dialog"><span data-label="${HELP}">${HELP}</span></button>`;
    this.hint = place.querySelector('.hint');
    this.said = '';
    this.pacing = { grain: 1, gaps: [], slow: 0, easy: 0, was: 0, bound: false };
    this.edges = '';
    this.up = (e) => { if (e.key === ' ' || e.key === 'Enter') this.exhale(); };
    this.away = () => this.see(false, true);
    this.turned = () => {
      if (this.held) return;
      this.canvas.classList.toggle('is-away', artOf(readView(tools.root)) !== this.pane?.art);
      clearTimeout(this.waiting);
      this.waiting = setTimeout(() => this.fit().catch((e) => { if (!this.over) tools.fail(e); }), 160);
    };
    this.ready = this.light();
  }

  // ---------------------------------------------------------------- 그림판
  plate() {
    const c = document.createElement('canvas');
    c.tabIndex = 0;
    c.setAttribute('role', 'img');
    c.setAttribute('aria-label', LABEL);
    c.addEventListener('pointerdown', (e) => this.down(e));
    c.addEventListener('pointermove', (e) => {
      if (!this.hands.has(e.pointerId)) return;
      const all = e.getCoalescedEvents?.() ?? [];
      for (const one of all.length ? all : [e]) this.drag(e.pointerId, ...this.spot(one));
    });
    c.addEventListener('pointerup', (e) => this.lift(e.pointerId));
    for (const name of ['pointercancel', 'lostpointercapture']) c.addEventListener(name, (e) => this.lift(e.pointerId, true));
    for (const name of ['contextmenu', 'dragstart', 'selectstart']) c.addEventListener(name, (e) => e.preventDefault()); // touchstart는 막지 않는다. 막으면 아이폰에서 화면 왼쪽 끝을 밀어 뒤로 갈 수 없다. 밀림과 확대는 touch-action이 막는다
    c.addEventListener('webglcontextlost', (e) => {
      if (c !== this.canvas || this.over) return; // 방을 나오며 스스로 놓은 그림판
      e.preventDefault();
      this.relight();
    });
    this.canvas?.remove();
    this.canvas = c;
    this.place.prepend(c);
    return c;
  }

  async light() {
    const pane = new Pane(this.plate());
    this.pane = pane;
    await pane.build();
    if (this.over) { pane.destroy(); return; }
    await this.fit();
    if (this.over || pane !== this.pane) return;
    this.step(1e-4);
    this.draw();
    this.held = false;
    if (this.raf) return;
    window.addEventListener('resize', this.turned);
    window.addEventListener('keyup', this.up);
    window.addEventListener('blur', this.away); // 창이 보이는 채 다른 앱으로 간다. 누른 채 가면 떼는 소식도 오지 않는다
    this.before = 0;
    this.raf = requestAnimationFrame((now) => this.frame(now));
  }

  /** 그림 장치가 끊겼다. 한 번 다시 열고, 잇달아 끊기면 멈춘 그림으로 바꾼다. 적어 둔 것은 그림판과 함께 사라진다 */
  async relight() {
    const often = performance.now() - this.lostAt < 20000;
    this.lostAt = performance.now();
    this.held = true;
    this.free();
    this.pane = null; // 옛 그림판을 맞추던 일이 뒤늦게 끝나도 쓰지 않는다
    try {
      if (often) throw new Error('그림 장치가 잇달아 끊겼습니다');
      await pause(250);
      if (this.over) return;
      this.wipe();
      await this.light();
    } catch (error) { if (!this.over) this.tools.fail(error); }
  }

  /** 화면의 크기에 맞춘다. 세로와 가로는 밤의 그림이 다르다 */
  async fit() {
    const { pane, canvas, tools } = this;
    const view = readView(tools.root);
    try { await pane.load(artOf(view)); } catch (error) { if (pane === this.pane && artOf(readView(tools.root)) === artOf(view)) throw error; } // 그사이 돌려서 쓰지 않게 된 그림이거나 그림판이 바뀌었으면 괜찮다
    if (this.over || pane !== this.pane) return;
    const { w, h, phone } = readView(tools.root);
    if (w !== view.w || h !== view.h) { await this.fit(); return; } // 받는 사이에 창이 또 바뀌었다
    this.best = Math.min(window.devicePixelRatio || 1, Math.max(w, h) > 1100 ? 1.6 : 2.4);
    Object.assign(this, { w, h, short: Math.min(w, h) });
    fine(canvas, w, h, this.best);
    pane.fit(w, h, artOf(view), seats.window(view), clamp(this.best, 1, 1.6));
    // 처음부터 적혀 있는 한마디
    const size = phone ? Math.min(w * 0.222, h * 0.125) : Math.min(h * 0.142, w * 0.1);
    const [x, y] = phone ? [(w - size * 3.16) / 2, h * 0.222] : [Math.max(48, w * 0.105), Math.max(58, h * 0.168)]; // 납작한 창에서도 위 줄 아래에 적는다
    const r = clamp(size * 0.066, 4.6, 11);
    pane.write([...trace(['적으면', '걷혀요'], { x, y, size, r }), ...drip(x + size * 3.08, y + size * 2.26, size * 0.62, r * 0.3, 4)]);
    if (this.raf) this.draw(); // 크기를 고친 그림판은 비어 있다. 다음 장을 기다리지 않는다
    canvas.classList.remove('is-away');
  }

  // ---------------------------------------------------------------- 손
  get tip() { return clamp(this.short * 0.0235, 8.2, 12); } // 손끝이 닿는 너비의 반

  spot(e) {
    const b = this.canvas.getBoundingClientRect();
    return [(e.clientX - b.left) * this.w / b.width, (e.clientY - b.top) * this.h / b.height];
  }

  down(e) {
    if (e.button || this.held) return;
    e.preventDefault();
    this.canvas.focus({ preventScroll: true });
    try { this.canvas.setPointerCapture(e.pointerId); } catch (_) { /* 이미 놓인 손가락 */ }
    this.touch(e.pointerId, ...this.spot(e));
    if (e.pointerType !== 'touch') this.tools.stir(); // 마우스는 누르는 순간에 소리를 열 수 있다. 손가락은 떼는 순간이고 calm.mjs의 revive가 연다
  }

  /** way: touch 닿기만 했다, write 적는다, breath 꾹 누르고 있다 */
  touch(id, x, y) {
    this.hands.set(id, { x, y, mx: x, my: y, low: [x, y], far: 0, held: 0, speed: 0, went: 0, r: this.tip * 0.72, way: 'touch' });
    Object.assign(this.S, { rest: 0, tried: true });
  }

  drag(id, x, y) {
    const { S } = this;
    const h = this.hands.get(id);
    if (!h?.low) return;
    if (h.way === 'breath') { // 대고 있던 손끝을 움직이면 입김을 멈추고 그 자리부터 적는다
      if (Math.hypot(x - h.x, y - h.y) < (S.breath?.t > 1.2 ? 34 : 14)) return;
      if (S.breath?.id === id) this.hush();
      S.went += Math.hypot(x - h.x, y - h.y); // 여기서 바로 떼어도 자국 하나는 남는다. 적은 것으로 친다
      Object.assign(h, { way: 'write', x, y, mx: x, my: y, low: [x, y], far: 0 });
      this.begin();
      return;
    }
    const d = Math.hypot(x - h.x, y - h.y);
    if (d < (h.way === 'write' ? 0.4 : S.wrote ? 5 : 10)) return; // 가만히 누른 손끝도 조금씩 떨리고, 처음 톡 건드린 손은 조금 미끄러진다
    if (h.way === 'touch') { h.way = 'write'; this.begin(); }
    h.far += d;
    h.went += d;
    S.went += d;
    if (y > h.low[1]) h.low = [x, y];
    // 손끝이 지난 점들의 가운데를 잇는 부드러운 곡선으로 문지른다
    const [mx, my] = [(h.x + x) / 2, (h.y + y) / 2];
    const n = Math.max(1, Math.ceil(Math.hypot(mx - h.mx, my - h.my) / 5));
    let [px, py] = [h.mx, h.my];
    for (let i = 1; i <= n; i += 1) {
      const t = i / n;
      const [a, b, c] = [(1 - t) ** 2, 2 * t * (1 - t), t * t];
      const [qx, qy] = [h.mx * a + h.x * b + mx * c, h.my * a + h.y * b + my * c];
      const { r } = h;
      h.r += (this.tip * (1.06 - 0.24 * clamp(h.speed / 5)) - h.r) * 0.16; // 빠르게 그은 획은 조금 가늘다
      S.drawn.push(px, py, qx, qy, r, h.r);
      [px, py] = [qx, qy];
    }
    Object.assign(h, { x, y, mx, my });
  }

  /** cut이면 손님이 뗀 것이 아니라 끊긴 손길이다. 점을 찍지도, 풍경을 건드리지도 않는다 */
  lift(id, cut = false) {
    const { S } = this;
    const h = this.hands.get(id);
    if (!h) return;
    this.hands.delete(id);
    this.tools.voice?.lift(id);
    if (h.way === 'touch' && !cut && !this.chime(h) && S.wrote && (S.went || S.blown)) S.drawn.push(h.x, h.y, h.x + 0.01, h.y, h.r * 1.2, h.r * 1.2); // 톡 찍은 점. 다녀와서 창을 깨우느라 누른 것은 점이 아니다
    if (h.way === 'write') {
      S.drawn.push(h.mx, h.my, h.x, h.y, h.r, h.r * 0.9);
      if (h.far > WET_PX) S.wet.push([...h.low, h.r]);
    }
    if (S.breath?.id === id) this.hush();
    S.rest = 0;
  }

  /** 닿아 있던 손끝을 모두 놓는다. 스치던 소리와 입김도 함께 멎는다 */
  free() { for (const id of [...this.hands.keys()]) this.lift(id, true); }

  /** 첫 획이면 적혀 있던 한마디가 김에 덮이고 안내도 물러난다 */
  begin() {
    const { S, tools } = this;
    tools.buzz(6);
    tools.claim();
    if (S.breath && !S.breath.end) { this.hands.delete(S.breath.id); this.hush(); } // 다른 손끝이 적기 시작했다. 불고 있던 것은 휴대폰을 쥔 엄지다
    for (const h of this.hands.values()) if (h.way === 'touch') h.grip = true; // 아직 불지 않은 엄지도 여기서 가려 둔다. 짧은 획은 다음 장이 오기 전에 끝난다
    if (S.mist) { S.mist = 0; this.pane.forget(1); } // 앞의 글을 덮던 중이면 먼저 다 덮는다. 새 획까지 덮이지 않는다
    if (S.clear > 26) S.again = true; // 김이 거의 걷힌 데는 적어도 보이지 않는다
    S.used = S.wrote = true;
    S.quiet = 0;
  }

  /** 꾹 누르면 입김이 닿은 자리부터 다시 서린다 */
  blow(id, x, y) {
    const { S, tools } = this;
    tools.claim();
    Object.assign(S, { breath: { id, x, y, t: 0, out: 1, end: false }, clear: 0, went: 0, used: true, blown: true, bell: false, again: false, quiet: 0, wet: [], drips: [], trail: [], dripped: 0 });
    if (tools.live) tools.voice.blow(x / this.w);
    tools.buzz(10);
  }

  hush() {
    if (this.S.breath) this.S.breath.end = true;
    this.tools.voice?.hush();
  }

  /** 자판으로는 창 가운데에 입김을 분다 */
  key(e) {
    if ((e.key !== ' ' && e.key !== 'Enter') || e.target.closest?.('button, a, input')) return;
    e.preventDefault();
    if (e.repeat || this.S.breath || this.held) return;
    if (!this.S.wrote) this.begin();
    this.hands.set('key', { x: this.w / 2, y: this.h * 0.55, way: 'breath', speed: 0, went: 0 });
    this.blow('key', this.w / 2, this.h * 0.55);
  }

  exhale() {
    if (!this.hands.has('key')) return;
    this.lift('key');
    this.S.went = 1; // 글쇠로는 적을 수 없으니 입김이 걷히는 것까지 바로 이어진다
  }

  // ---------------------------------------------------------------- 시간
  /**
   * 꾹 누르고 있나. 그린 장마다 많아야 30분의 1초씩 센다. 첫 손끝에 소리를 켜느라 화면이 멈칫한 시간까지 세면, 적으려던 손이 꾹 누른 것이 된다.
   * 다른 손끝이 적는 동안 가만히 얹혀만 있는 것은 휴대폰을 쥔 엄지다. 입김으로 치지 않고 잊는다
   */
  press(dt) {
    const { S, hands } = this;
    const writing = [...hands.values()].some((h) => h.way === 'write');
    for (const [id, h] of hands) {
      if (h.way !== 'touch' || S.breath) continue;
      h.grip ||= writing;
      h.held += Math.min(dt, 1 / 30);
      if (h.held <= HOLD_SEC) continue;
      if (h.grip) hands.delete(id); else { h.way = 'breath'; this.blow(id, h.x, h.y); }
    }
  }

  step(dt) {
    const { S, tools, pane } = this;
    S.t += dt;
    S.now += dt;
    S.quiet += dt;
    if (S.light < 1) S.light = rise(0, 1.3, S.t);
    S.shut = S.used ? Math.min(1, S.shut + dt / 1.5) : 1 - rise(0.5, 2.3, S.now);
    for (const [id, h] of this.hands) {
      h.speed += (h.went / dt / this.short - h.speed) * near(dt, 0.05);
      h.went = 0;
      if (h.way === 'write' && tools.live) tools.voice.slide(id, h.speed, h.x / this.w, S.clear > 0 && h.y / this.h < along(CLEAR, S.clear) - 0.2 ? 0.1 : 1);
    }
    this.weep(dt);
    let breath = this.breathe(dt);
    const misting = S.mist > 0;
    if (misting) { // 창 전체에 한꺼번에 서린다
      S.mist = Math.max(0, S.mist - dt);
      breath = [this.w / 2, this.h / 2, (this.w + this.h) * 9, 5 / MIST_SEC];
    }
    S.rest = this.hands.size ? 0 : S.rest + dt;
    // 적었으면 1.2초 뒤에, 입김만 불었으면 진짜 입김처럼 한참 뒤에 저절로 걷힌다
    const wait = S.went ? 1.2 : S.clear ? 0 : S.blown ? 24 : Infinity;
    if (!this.hands.size && S.rest > wait && !S.breath && S.clear < END) S.clear = Math.min(END, S.clear + dt);
    const front = S.breath || !S.clear ? -0.6 : along(CLEAR, S.clear);
    pane.step(dt, { hand: S.drawn, front, breath });
    S.drawn.length = 0;
    if (misting && !S.mist) pane.forget(1); // 끝에는 남은 테두리까지 지운다
    // 풍경은 김이 걷혀 드러날 때 바람 한 자락에 흔들리며 한 번 운다
    if (!S.bell && S.clear && front > (pane.bell[1] + pane.bell[2] * 0.6) / this.h + 0.25) { S.bell = true; this.ring(0.055, 1); }
    this.swing(dt);
    this.greet();
    this.say(this.tell(dt));
    // 김이 걷히는 데 38초가 걸린다. 그사이 손을 대지 않아도 화면이 꺼지지 않게 하고, 화면 끝의 빛깔도 김을 따라 바꾼다
    S.gaze = S.clear < END ? 0 : S.gaze + dt;
    tools.awake(this.hands.size > 0 || Boolean(S.breath) || (S.clear > 0 && S.gaze < GAZE_SEC));
    const edges = `${front > 0.2 ? NIGHT[0] : FOG[0]} ${front > 1.2 ? NIGHT[1] : FOG[1]}`;
    if (edges !== this.edges) { this.edges = edges; tools.edge(...edges.split(' ')); }
  }

  /** 다 적고 나면 획의 가장 낮은 자리에 모인 물이 한 줄기 흘러내린다. 한 번 적는 동안 많아야 둘이고, 서로 떨어진 데서 가다 서다 하며 천천히 간다 */
  weep(dt) {
    const { S, short } = this;
    if (S.wet.length && S.rest > (S.dripped ? 1.7 : 0.6) && S.dripped < 2 && !S.breath) {
      const [at] = S.wet.filter(([x, y]) => y < this.h * 0.9 && S.trail.every((b) => Math.abs(x - b) > short * 0.17)).sort((a, b) => b[1] - a[1]);
      if (S.dripped || !at) S.wet = [];
      S.dripped += 1;
      if (at) {
        S.trail.push(at[0]);
        S.drips.push({ x: at[0], y: at[1] + at[2] * 0.5, r: at[2] * 0.27, left: short * (0.09 + 0.09 * Math.random()), t: Math.random() * 9 });
      }
    }
    for (const d of S.drips) {
      d.t += dt;
      const go = Math.min(d.left, short * dt * (0.035 + 0.12 * Math.max(0, Math.sin(d.t * 2.3)) ** 2));
      const [x, y] = [d.x + Math.sin(d.t * 3.1) * go * 0.1, d.y + go];
      const r = d.r * (d.left < short * 0.02 ? 1.35 : 1);
      S.drawn.push(d.x, d.y, x, y, r, r);
      Object.assign(d, { x, y, left: d.left - go });
    }
    if (S.drips.length) S.drips = S.drips.filter((d) => d.left > 0.3 && !S.breath);
  }

  /** 입김이 닿는 자리와 너비와 세기. 떼고 반 초 동안 잦아든다 */
  breathe(dt) {
    const { S, w, h } = this;
    const b = S.breath;
    if (!b) return [0, 0, 1, 0];
    if (b.end) b.out -= dt / 0.5; else b.t += dt;
    if (b.out <= 0) { S.breath = null; return [0, 0, 1, 0]; }
    const most = Math.hypot(Math.max(b.x, w - b.x), Math.max(b.y, h - b.y));
    return [b.x, b.y, this.short * 0.3 + most * 2.1 * clamp(b.t / 6.4, 0, 1.3) ** 1.3, 1.7 * b.out * rise(0, 0.6, b.t)];
  }

  /** 풍경의 종과 물고기. 줄 하나에 매달린 두 토막이 저마다의 빠르기로 흔들리다 멎는다 */
  swing(dt) {
    const { S } = this;
    for (const [i, k, c, pull] of [[0, 15, 0.62, 0], [1, 21, 0.55, 0.72]]) {
      S.turn[i] += (-k * (S.lean[i] - pull * S.lean[0]) - c * S.turn[i]) * dt;
      S.lean[i] += S.turn[i] * dt;
    }
    const calmer = this.tools.still ? 0.3 : 1;
    S.sway = [(S.lean[0] + 0.004 * Math.sin(S.t * 0.9)) * calmer, (S.lean[1] + 0.006 * Math.sin(S.t * 0.9 - 0.7)) * calmer];
  }

  ring(push, level) {
    const { S, tools, pane } = this;
    S.turn[0] += push * 9;
    S.turn[1] += push * 14;
    if (tools.live) tools.voice.ring(level, pane.bell[0] / this.w);
    tools.buzz(12);
  }

  /** 드러난 풍경을 톡 건드렸으면 운다 */
  chime({ x, y }) {
    const [bx, by, long, half] = this.pane.bell;
    if (!this.S.bell || Math.abs(x - bx) > Math.max(26, half * 1.4) || y < by - long * 0.2 || y > by + long * 1.15) return false;
    this.ring(x < bx ? 0.05 : -0.05, 0.8);
    return true;
  }

  /** 소리가 처음 들리게 되면 풍경이 한 번 울어 알린다. 아직 서린 창이면 유리 너머에서 작게 운다. 적으면서 이미 듣고 있으면 울지 않는다 */
  greet() {
    const { S, tools } = this;
    if (S.greeted || S.now < 1.1 || !tools.live || !tools.voice.full) return;
    if (!tools.grown && !S.tried && !S.wrote) return; // 주소로 바로 열렸다. 소리를 그냥 내주는 브라우저에서도 손이 닿기 전에는 조용하다
    const on = [...this.hands.values()];
    if (on.length && on.every((h) => h.way === 'touch')) return; // 톡 건드린 손을 뗀 뒤에 운다
    S.greeted = true;
    if (on.length) return;
    if (S.bell) this.ring(0.04, 0.7); else tools.voice.ring(0.7, this.pane.bell[0] / this.w, true);
  }

  /** 지금 아래에 띄울 한 줄 */
  tell(dt) {
    const { S, tools, mouse } = this;
    // 손을 뗐는데도 소리가 나지 않으면 톡 건드려 보라고 한 줄로 알린다. 한참 알려도 안 되면 더 조르지 않는다
    if (!tools.silent || !tools.voice?.full || S.begged > 16) S.deaf = false; else if (S.tried && !this.hands.size && S.rest > 0.8) S.deaf = true;
    if (S.deaf) { S.begged += dt; return HINT.sound; }
    const [a, b] = mouse ? [1.8, 6.5] : [2.6, 7.6];
    if (S.again || (S.clear >= END - 1 && S.quiet > 6)) return HINT.again;
    if (S.wrote || S.clear) return '';
    return S.now < a ? '' : S.now < b ? HINT.first : mouse ? HINT.mouse : HINT.hand;
  }

  say(text) {
    if (text === this.said) return;
    this.said = text;
    clearTimeout(this.saying);
    const had = this.hint.classList.contains('on');
    this.hint.classList.remove('on');
    if (text) this.saying = setTimeout(() => { this.hint.textContent = text; this.hint.classList.add('on'); }, had ? 620 : 20);
  }

  draw() {
    const { S, tools, pane, pacing } = this;
    pane.draw({ light: S.light, shut: S.shut, sway: S.sway, snow: tools.still ? 0 : 1, time: S.t }, pacing.grain);
  }

  // ---------------------------------------------------------------- 되풀이
  frame(now) {
    this.raf = requestAnimationFrame((next) => this.frame(next));
    if (this.held || this.over) return;
    if (this.tools.covered) { this.before = 0; return; } // 첫 화면의 그림이 자라며 덮고 있다. 다 걷히기 시작한 때부터 센다
    const { S, hands, pacing } = this;
    const still = S.t > 3 && !hands.size && !S.breath && !S.drips.length && !S.mist && (S.used ? S.shut === 1 : S.now > 3) && (!S.clear || S.clear === END) && Math.abs(S.turn[0]) + Math.abs(S.turn[1]) < 0.02;
    const gap = now - (this.before || now);
    // 손끝이 닿아 있을 때는 120장까지, 눈만 내릴 때는 30장, 오래 손이 없으면 20장만 그린다
    if (this.before && gap < (hands.size ? 6 : !still ? 10.5 : S.rest > 180 ? 45 : 28)) return;
    this.before = now;
    if (still !== pacing.still) { pacing.still = still; pacing.gaps.length = 0; }
    this.press(gap / 1000);
    for (let left = clamp(gap / 1000, 1e-4, 0.25); left > 0; left -= 1 / 30) this.step(Math.min(1 / 30, left));
    if (!still) this.pace(gap);
    this.draw();
  }

  /**
   * 기기가 버거우면 화면을 성기게 그린다. 김의 셈은 그대로 둔다.
   * 성기게 그려도 빨라지지 않으면 버거운 것이 아니라 30장으로 묶인 것이다(절전 모드의 아이폰). 되돌리고 그만둔다
   */
  pace(gap) {
    const p = this.pacing;
    if (p.bound || gap <= 0 || gap > 3000 || this.S.now < 0.9) return; // 덮은 그림이 걷히는 동안에는 두 화면이 함께 돌아 느리다
    p.gaps.push(gap);
    if (p.gaps.length < (this.S.now < 5 ? 12 : 45)) return;
    const mid = p.gaps.sort((a, b) => a - b)[p.gaps.length >> 1];
    const least = this.best > 1.5 ? 1.15 / this.best : 0.75;
    p.gaps.length = 0;
    if (p.was) {
      p.bound = mid > p.was * 0.86;
      p.was = 0;
      if (p.bound) { p.grain = 1; return; }
    }
    if (mid > 21 && p.grain > least) {
      p.was = mid;
      p.grain = Math.max(least, p.grain * Math.min(0.85, Math.sqrt(15 / mid)));
      p.slow += 1;
      p.easy = 0;
    } else if (mid < 17.6 && p.grain < 1 && p.slow < 2 && (p.easy += 1) > 5) {
      p.grain = Math.min(1, p.grain * 1.25);
      p.easy = 0;
    }
  }

  // ---------------------------------------------------------------- 들고 나기
  /** 적은 자국을 지우고 처음처럼 하얗게 서린 창으로 돌린다. soft면 단번에 바뀌지 않고 하얗게 덮이며 사라진다 */
  wipe(soft = false) {
    this.free();
    if (!soft) this.pane?.forget(1);
    Object.assign(this.S, { mist: soft ? MIST_SEC : 0, clear: 0, went: 0, gaze: 0, again: false, bell: false, shut: this.S.used ? 1 : this.S.shut, breath: null, blown: false, wet: [], drips: [], trail: [], dripped: 0, drawn: [] });
  }

  /** 다른 앱으로 가면 적은 자국을 곧바로 지운다. 다 걷힌 밤이면 밤은 두고 남은 물자국만 지운다. soft는 창이 아직 보이는 채 간 때다 */
  see(yes, soft = false) {
    if (yes) { this.before = 0; return; }
    this.free();
    const { S } = this;
    if (!this.raf || this.held || !S.wrote) return;
    if (S.clear < END) this.wipe(soft); else { this.pane.forget(0); Object.assign(S, { wet: [], drips: [], trail: [], drawn: [] }); }
    if (!soft) this.draw();
  }

  /** 그리지 못하는 기기. 멈춘 그림은 껍데기가 깔고 여기서는 까닭과 도움 단추만 남긴다. 적던 그림판은 놓아 자국도 남기지 않는다 */
  flat() {
    this.held = true;
    clearTimeout(this.waiting);
    this.free();
    this.canvas?.remove();
    this.pane?.destroy();
    this.canvas = this.pane = null;
    this.tools.awake(false);
    this.say(HINT.flat);
  }

  /** 글쇠로 온 손님이 설 자리 */
  focus() { (this.canvas?.isConnected ? this.canvas : this.place.querySelector('.help')).focus({ preventScroll: true }); }

  /** 방을 나선다. 물러나는 그림은 있던 자리에 서 있다 */
  leave() {
    this.held = true;
    clearTimeout(this.saying);
    this.place.classList.add('is-leaving');
  }

  close() {
    this.over = true;
    cancelAnimationFrame(this.raf);
    clearTimeout(this.saying);
    clearTimeout(this.waiting);
    window.removeEventListener('resize', this.turned);
    window.removeEventListener('keyup', this.up);
    window.removeEventListener('blur', this.away);
    this.pane?.destroy();
  }
}

export const frost = {
  id: 'window',
  edge: FOG,
  ear: { waves: 2, rate: 1.2 },
  shaders: SHADERS,
  warm,
  prepare,
  voice: (ac, out) => new PaneSound(ac, out),
  open: (place, tools) => new Frost(place, tools),
};
