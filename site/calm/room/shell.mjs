// 숨을 이끄는 방의 껍데기. 커튼과 가야금과 노야가 함께 쓰는 흐름이다: 고르기 -> 손에서 지금 숨 읽기 -> 이끌기 -> 끝. 유리창은 제 흐름으로 돈다(room/own.mjs).
// 되풀이, 손끝, 글, 소리 단추는 여기 하나뿐이고 방(rooms/)은 그림과 손의 대답과 소리만 안다. 시계는 세션 셈(core/session-engine.mjs)이 갖는다.
import { LIGHT_COPY, PROTOCOLS, SESSION_STATUS, UI_COPY, at, turnAt, turns } from '../core/index.mjs';
import { curtain } from '../rooms/curtain.mjs';
import { strings } from '../rooms/strings.mjs';
import { noya } from '../rooms/noya.mjs';
import { fine, pause, rehearse } from '../rooms/gl.mjs';
import { artOf, hang, readView } from '../rooms/seats.mjs';
import { put } from '../ui/dom.mjs';
import { clamp, ease, mix, near } from './math.mjs';
import { createWords } from './words.mjs';
import { Ear } from './ear.mjs';
import { Pace } from './pace.mjs';
import { mountEnd } from './end.mjs';
import { mountTomorrow } from './tomorrow.mjs';

const KINDS = { curtain, strings, noya };
const VIEW = { pick: 'room', learn: 'room', lead: 'session', end: 'done' };
const SWATCH = [104, 68]; // 고르는 칸의 작은 그림(px)
const STEP_SEC = 0.034; // 한 걸음에 셈하는 가장 긴 틈
const GAP_SEC = 0.4; // 한 장이 늦게 와도 여기까지만 따라간다
const FRAME_SEC = 0.0102; // 1초에 100장 넘게 그리는 화면에서는 한 장씩 거른다
const AHEAD_SEC = 2.5; // 화면이 보이지 않을 때 미리 적어 둘 소리
const REST_MS = { pick: 180000, learn: 180000, end: 20000 }; // 손이 없으면 소리를 거두고 장치를 재우기까지
const TAP = '화면을 톡 건드리면 소리가 켜집니다';
/** 지금까지 바뀐 것이 화면에 나간 뒤. 숨은 화면에는 장이 나가지 않으니 오래 기다리지 않는다 */
const shown = () => Promise.race([new Promise((done) => { requestAnimationFrame(() => setTimeout(done)); }), pause(150)]);

export function createShell(app) {
  const { root, sound, session, now } = app;
  const $ = (id) => root.querySelector(`#${id}`);
  const stage = $('stage');
  const words = createWords($('say'));
  const ear = new Ear($('mute'));
  const end = mountEnd(app);
  const tomorrow = mountTomorrow(app, {
    asks: () => { const hour = new Date().getHours(); return Boolean(kind.tomorrow) && (S.scene === 'sleep' || hour >= 18 || hour < 4); },
    answer([head, tail], on) {
      app.device.buzz(on ? [14, 70, 9] : 8);
      say(head, tail, 5);
      stir().then(() => room?.lamp?.(on));
    },
  });
  const pictures = new Map(); // 고르는 칸의 그림은 한 번만 비춰 본다

  /** 지금의 방. t는 방에 든 뒤의 초, u는 이끌기 시작한 뒤의 초 */
  const S = {};
  const finger = { id: null, down: false, over: false, touch: false, x: 0, y: 0, vx: 0, vy: 0, at: 0, seen: 0, from: [0, 0, 0], far: 0 };
  const view = { w: 1, h: 1, phone: true, sb: 0, dpr: 1 };
  let kind = null;
  let room = null;
  let canvas = null;
  let drawn = ''; // 올려 둔 그림의 이름(ph, pc)
  let pace = new Pace();
  let natural = null; // 손에서 읽은 지금 숨
  let live = null; // 이번 장의 세션
  let visit = 0; // 방에 든 차례. 늦게 온 그림이 다른 방에 놓이지 않게 한다
  let ready = false;
  let fitting = false;
  let lostAt = -Infinity;
  let raf = 0;
  let before = 0;
  let beat = 0;
  let frames = 0;
  let hummed = 0;
  let steady = []; // 잠깐 띄운 글이 물러나면 돌아올 글

  const fresh = () => ({
    step: 'pick', scene: PROTOCOLS[0].id, t: 0, air: 0, since: 0, rise: 0, dawn: 0, dusk: 0,
    breath: 0.1, seen: 0.1, rising: true, flow: 0.3, k: 0, round: 0,
    b: null, u: 0, far: 0, phase: -1, turn: 0, sung: 0, left: -1,
    going: 0, hold: 0, eyes: 0, awake: 0, hush: 0, touched: 0, deaf: 0, paused: false, flat: false,
    only: false, // 방 하나만 놓은 날. 장면과 길이를 고르게 하지 않는다
  });
  Object.assign(S, fresh());

  /** 손님이 소리를 껐는지. 방의 소리만 0으로 내려도 눈을 감고는 따라올 수 없다 */
  const hushed = () => sound.muted || !(sound.getMix().layers.breathWave > 0);
  /** 눈을 감고도 따라올 소리가 나는지 */
  const audible = () => sound.on && !hushed();
  const silent = () => !sound.on && !sound.muted;

  // ---------------------------------------------------------------- 글
  function say(head = '', tail = '', sec = 0, quick = false) {
    words.say(head, tail, quick);
    S.hush = sec ? S.t + sec : 0;
  }
  /** 그 단계에 머무는 동안 서 있을 글 */
  function stay(...lines) {
    steady = lines;
    say(...lines);
  }
  /** 소리가 아직 열리지 않은 휴대폰에는 톡 건드려 보라고 알린다. 몇 번 이끌어도 안 열리면 더 조르지 않는다 */
  const hint = (tail) => (S.deaf > 0 && S.deaf < 6 && silent() ? TAP : tail);
  const cue = (rising, tail = '') => say(rising ? kind.words.inn : kind.words.out, hint(tail), 0, true);

  /** 이끄는 글. 처음 세 숨은 글이 함께 이끌고 물러난다. 소리를 껐거나 방금 화면을 톡 건드렸으면 다시 나온다 */
  function prompt() {
    const { b } = S;
    if (S.step !== 'lead' || S.paused || !b || S.t < S.hold) return;
    if (b.i < 3 || !audible() || S.t < S.awake) cue(b.rising, b.i === 3 && hushed() ? '소리를 켜면 눈을 감고도 따라올 수 있어요' : '');
    else if (live?.nsdrGuide) say('', live.nsdrGuide);
    else say();
  }

  // ---------------------------------------------------------------- 방이 쓰는 것
  const host = {
    S, finger, view, say, cue, learn, lead,
    get still() { return app.still; },
    buzz: (ms) => app.device.buzz(ms),
    get canvas() { return canvas; },
    get scene() { return S.scene; },
    get idle() { return kind.idle[S.step]; },
    get paused() { return S.paused; },
    get dawn() { return S.t < S.dawn; }, // 첫 화면의 아침 빛에서 고른 장면의 빛으로 천천히 넘어가는 동안
    get voice() { return sound.on && !sound.resting ? sound.room : null; },
    get silent() { return silent(); },
    get low() { return tomorrow.on; }, // 내일은 가볍게를 눌러 등을 낮췄다
  };

  // ---------------------------------------------------------------- 단계
  /** 멈춤 단추는 멈춘 동안 이어 가는 단추가 된다 */
  function name(paused) {
    const word = $('pause').firstElementChild;
    word.dataset.label = paused ? UI_COPY.resume : UI_COPY.pause;
    put(word, word.dataset.label);
    $('pause').classList.toggle('solid', paused);
  }

  function go(step) {
    S.step = step;
    S.since = S.t;
    S.awake = 0;
    S.paused = false;
    steady = [];
    name(false);
    root.dataset.step = step;
    if (S.flat && !canvas) hangStill(true);
    app.setView(VIEW[step]);
  }

  /** 고르는 화면 */
  function pick() {
    natural = null;
    S.b = null;
    S.round = 0;
    go('pick');
    sound.room?.flush();
    sound.engage(false);
    if (document.hidden) sound.rest(0); else sound.rest(REST_MS.pick);
    if (S.flat) stay('소리와 글로 이끌어 드릴게요', '이 기기에서는 움직이는 그림을 그릴 수 없어요. 화면을 누르면 시작합니다'); else stay(...kind.words.pick);
    label();
  }

  /** 손을 댔다. 쓸거나 누르는 대로 지금 숨을 읽는다 */
  function learn() {
    if (!ready || S.step !== 'pick') return;
    go('learn');
    stock(S.scene);
    S.going = S.t + kind.patience;
    sound.engage(true);
    room.begin();
  }

  /** 이끌기 시작한다. 손에서 읽은 숨이 있으면 거기서 출발한다 */
  function lead(known = null) {
    if (S.step === 'lead') return;
    const read = known || room.read();
    natural = read.n ? read : null;
    const lull = room.wait();
    go('lead');
    Object.assign(S, { b: null, u: -lull, far: 0, phase: -1, turn: 0, sung: 0, hold: S.t + 4.6, eyes: 0, awake: S.t + 6.5 });
    if (silent()) S.deaf ||= 1; // 손길 없이 시작한 숨에도 소리를 켜는 길을 알린다
    room.lead?.();
    live = session.start({ first: natural, wait: lull, room: kind.id });
    if (!natural) say(...kind.words.follow, 4.6);
    else {
      const { inn, out } = live.protocol.goal;
      say(`지금 숨은 <span class="num">${natural.period.toFixed(1)}</span>초`, natural.period < inn + out - 0.1 ? kind.words.grow : '이 숨을 그대로 이어 가 볼게요', 4.6);
    }
  }

  /** 그만둔다. 끝까지 쉰 숨이 없으면 끝 화면 없이 고르는 화면으로 돌아간다(render) */
  function finish() { if (S.step === 'lead') session.stop(); }

  function close(state) {
    const { lastResult: r, protocol } = state;
    sound.room?.flush(); // 잠금 화면에서 그만해도 미리 적어 둔 안내음이 끝 음에 섞이지 않는다
    go('end');
    S.b = null;
    const [x, y] = [r.first, r.last];
    stay(r.completed ? kind.words.done : kind.words.half, y - x > 0.25
      ? `숨이 <span class="num">${x.toFixed(1)}</span>초에서 <b><span class="num">${y.toFixed(1)}</span>초</b>로 길어졌습니다`
      : `<b><span class="num">${y.toFixed(1)}</span>초</b> 숨을 고르게 이어 갔습니다`);
    end.open(state);
    tomorrow.sync();
    // 밤의 전환은 잦아든 채로 끝난다. 잠든 손님을 끝 음으로 깨우지 않는다
    if (protocol.fades && r.completed) { sound.rest(0); return; }
    const mine = visit;
    sound.wake().then(() => {
      if (mine !== visit || S.step !== 'end') return;
      room.bell(r.completed);
      sound.rest(document.hidden ? 5000 : REST_MS.end);
    });
  }

  /** 멈췄거나 이어 간다. 손님이 눌렀거나, 전화나 잠금 화면이 소리를 세웠을 때다 */
  function halt(on) {
    S.paused = on;
    name(on);
    if (on) {
      sound.room?.flush();
      S.awake = Infinity;
      if (sound.blocked) say('지금은 소리를 낼 수 없어요', '소리가 돌아오면 쉬던 숨부터 이어집니다');
      else say('잠시 멈췄어요', '이어서 하기를 누르면 쉬던 숨부터 이어집니다');
      return;
    }
    // 미리 적어 둔 소리는 거뒀으니 멈춘 자리부터 다시 적는다
    const state = session.getState();
    const { clockSec, course } = state;
    for (S.turn = 0; S.turn < turns(course) && turnAt(course, S.turn).at < clockSec; S.turn += 1);
    room.resume?.(clockSec, S.turn < turns(course) ? turnAt(course, S.turn).at : course.total);
    S.sung = clockSec;
    if (document.hidden) sing(state, AHEAD_SEC);
    S.hold = S.eyes = 0;
    S.awake = S.t + 3;
    prompt();
  }

  /** 뒤로 가기. 이끄는 중이면 숨을 마치고(30초를 넘겼으면 기록에 남는다) 고르는 화면으로 간다 */
  function back() {
    if (S.step === 'pick') return false;
    pick();
    session.stop();
    session.reset();
    return true;
  }

  /** 세션 셈에서 일이 났다 */
  function render(state) {
    if (!room || S.step !== 'lead') return;
    if (state.status === SESSION_STATUS.COMPLETED) close(state);
    else if (state.status === SESSION_STATUS.IDLE) pick();
    else if ((state.status === SESSION_STATUS.PAUSED) !== S.paused) halt(!S.paused);
  }

  // ---------------------------------------------------------------- 고르는 칸
  const check = (box, on) => {
    for (const b of box.children) {
      const yes = on(b);
      b.setAttribute('aria-checked', String(yes));
      b.tabIndex = yes ? 0 : -1;
    }
  };

  /** 지금 고른 장면과 길이를 글과 칸과 글자 빛깔에 비춘다 */
  function label() {
    const { protocol, chosenSec } = session.getState();
    put($('name'), S.only ? LIGHT_COPY.title : protocol.cardTitle);
    put($('when'), S.only ? LIGHT_COPY.why : protocol.cardFeeling);
    tomorrow.sync();
    const len = $('len');
    const key = protocol.durationsSec.join();
    if (len.dataset.of !== key) {
      len.dataset.of = key;
      len.innerHTML = protocol.durationsSec.map((s) => `<button type="button" role="radio" data-sec="${s}" data-label="${s / 60}분">${s / 60}분</button>`).join('');
    }
    check(len, (b) => Number(b.dataset.sec) === chosenSec);
    check($('scenes'), (b) => b.dataset.id === protocol.id);
    const light = S.flat || S.dusk ? 'focus' : protocol.id;
    const ink = kind.text(light); // 밝은 천 위의 글은 짙고, 어두운 방의 글은 희다
    root.dataset.tone = ink ? 'light' : 'dark';
    for (const [name, a] of [['--fg', 1], ['--soft', 0.96], ['--faint', 0.84]]) {
      if (ink) root.style.setProperty(name, `rgba(${ink},${a})`); else root.style.removeProperty(name);
    }
    app.paint(kind.edge(light));
  }

  /** 고르는 칸을 채운다. rest가 있으면 그림 하나를 비춰 볼 때마다 쉬어 간다(그동안 그림판에는 작은 그림이 있다) */
  async function gallery(rest = null) {
    const key = `${kind.id} ${drawn}`;
    if (kind.swatches && !S.flat && !pictures.has(key)) {
      const mine = visit;
      const [w, h] = SWATCH;
      const k = Math.min(3, canvas.width / w, canvas.height / h);
      const c = document.createElement('canvas');
      [c.width, c.height] = [Math.round(w * k), Math.round(h * k)];
      const paper = c.getContext('2d');
      const got = {};
      for (const { id } of PROTOCOLS) {
        room.swatch(id, w, h, k);
        paper.drawImage(canvas, 0, 0);
        got[id] = c.toDataURL('image/webp', 0.9);
        if (rest) await rest();
        if (mine !== visit) return;
      }
      pictures.set(key, got);
    }
    const got = S.flat ? null : pictures.get(key);
    const box = $('scenes');
    box.classList.toggle('is-words', !got);
    box.innerHTML = PROTOCOLS.map((p) => `<button type="button" role="radio" data-id="${p.id}" data-label="${p.cardTitle}" aria-label="${p.cardTitle}, ${p.cardFeeling}"${got ? ` style="background-image:url(${got[p.id]})"` : ''}>${got ? '' : p.cardTitle}</button>`).join('');
  }

  function choose(id) {
    if (S.step !== 'pick' || id === S.scene) return;
    session.selectMode(id, app.lengthOf(id));
    dress(id);
    app.remember({ scene: { [kind.id]: id } });
    room.ring();
  }
  /** 그 장면의 소리를 미리 받아 둔다. 못 받았으면 손을 댈 때 다시 해 본다 */
  const stock = (id) => { Promise.resolve(kind.prepare(id)).catch(() => {}); };

  /** 장면을 바꾼다. 그림의 빛은 다음 장부터 천천히 따라온다 */
  function dress(id) {
    S.scene = id;
    if (sound.room) kind.dress?.(sound.room, id);
    stock(id);
    label();
  }
  function stretch(sec) {
    session.setDuration(sec);
    app.remember({ length: { [S.scene]: sec } });
    label();
  }
  function group(box, apply) {
    box.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      app.device.buzz(8);
      stir().then(() => apply(b));
    });
    box.addEventListener('keydown', (e) => {
      const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!d) return;
      e.preventDefault();
      const list = [...box.children];
      const next = list[(list.indexOf(document.activeElement) + d + list.length) % list.length];
      apply(next);
      next.focus();
    });
  }
  group($('scenes'), (b) => choose(b.dataset.id));
  group($('len'), (b) => stretch(Number(b.dataset.sec)));

  // ---------------------------------------------------------------- 소리
  /** 손길마다 쉬던 소리를 깨우고, 다시 쉬기까지의 때를 새로 잰다. 열리지 않는 소리를 하염없이 기다리지 않는다 */
  function stir() {
    S.touched = S.t;
    const opened = sound.wake();
    if (REST_MS[S.step]) sound.rest(REST_MS[S.step]);
    return Promise.race([opened, pause(160)]);
  }

  /** 지금부터 ahead초 앞까지 숨의 소리를 적는다. 이미 적은 자리는 다시 적지 않는다 */
  function sing(state, ahead = 0) {
    const { heard } = sound;
    if (heard && !heard.on) return; // 소리 장치가 아직 깨어나는 중이다. 숨도 서 있으니, 지금 적으면 소리 없이 지나간다
    const { course, clockSec } = state;
    const until = Math.min(clockSec + ahead, course.total);
    for (; S.turn < turns(course); S.turn += 1) {
      const b = turnAt(course, S.turn);
      if (b.at > until) break;
      room.play?.(clockSec, b.at);
      if (b.at + b.length > clockSec) room.turn(b, b.at - clockSec, b.at / course.total); // 오래 멎어 있다 돌아왔으면 지나간 숨은 건너뛴다
    }
    room.play?.(clockSec, until);
    for (S.sung = Math.max(S.sung, clockSec); ahead && S.sung < until; S.sung += 0.1) room.hum(at(course, S.sung), S.sung - clockSec);
  }

  // ---------------------------------------------------------------- 한 걸음
  /** 고르는 화면과 끝 화면에서 방이 혼자 쉬는 숨 */
  function idle() {
    const [period, share, size] = kind.idle[S.step];
    const c = (S.t - S.since) / period;
    S.round = Math.floor(c);
    const x = c - S.round;
    S.rising = x < share;
    const u = S.rising ? x / share : (x - share) / (1 - share);
    S.k = S.rising ? ease(u) : 1 - ease(u);
    S.flow = Math.sin(Math.PI * u) ** kind.idle.flow;
    return [S.k * size, kind.idle.tau];
  }

  /** 차례표의 숨을 따라간다 */
  function follow() {
    const { breath: b, clockSec, course } = live;
    S.b = b;
    S.u = clockSec;
    S.far = clamp(clockSec / course.total);
    S.k = b.amount;
    S.rising = b.rising;
    if (S.paused) { S.flow *= 0.94; return [S.breath, 1]; }
    S.flow = b.flow;
    const phase = b.i * 2 + (b.rising ? 0 : 1);
    if (clockSec >= 0 && phase !== S.phase) {
      S.phase = phase;
      if (finger.down) app.device.buzz(b.rising ? 16 : [9, 70, 9]);
      if (phase === 6 && audible()) {
        say('이제 눈을 감아도 됩니다', kind.words.eyes, 6);
        S.hold = S.eyes = S.t + 6;
      } else prompt();
    }
    return [clockSec < 0 ? S.breath * 0.97 : b.amount, clockSec < 0.8 ? kind.chase[0] : kind.chase[1]];
  }

  function step(dt) {
    S.t += dt;
    if (!app.still) S.air += dt; // 바람과 그림자가 따르는 시계. 움직임 줄이기에서는 선다
    S.rise = Math.min(1, S.rise + dt / kind.rise);
    if (S.dusk && S.t > S.dusk) { S.dusk = 0; label(); }
    if (performance.now() / 1000 - finger.at > 0.05) {
      const f = Math.exp(-dt / kind.coast);
      finger.vx *= f;
      finger.vy *= f;
    }
    let want = S.breath;
    let tau = 1;
    if (S.step === 'lead') { live ||= session.getState(); [want, tau] = follow(); } else if (S.step === 'learn') {
      if (!S.flat) [want, tau] = room.learn(dt);
      if (S.step === 'learn' && S.t - S.since > 24) lead(); // 숨으로 읽히지 않는 손길이 오래 이어지면 먼저 이끈다
    } else [want, tau] = idle();
    S.breath = mix(S.breath, want, near(dt, tau));
    // 그림이 따라갈 숨. 움직임 줄이기를 켠 손님에게는 숨을 시작하기 전과 마친 뒤의 그림이 멈춰 있고, 소리만 숨을 쉰다
    S.seen = app.still ? mix(S.seen, S.step === 'pick' || S.step === 'end' ? 0 : S.breath, near(dt, 0.2)) : S.breath;
    if (S.eyes && !audible()) { S.eyes = S.hold = 0; prompt(); } // 눈을 감아도 된다고 알리는 사이에 소리를 껐다
    if (S.t > S.eyes) S.eyes = 0;
    room.swell?.(dt); // 소리의 크기는 그림을 못 그리는 기기에서도 숨을 따라간다
    if (!S.flat) room.step(dt);
    if (S.hush && S.t > S.hush) { S.hush = 0; if (S.step === 'lead' && S.t >= S.hold) prompt(); else words.say(...steady); }
  }

  /** 한 장을 그린다 */
  function paint(dt) {
    if (!S.flat) room.draw(dt);
    const { thin, wave } = kind.type;
    if (S.step === 'learn' || S.step === 'lead') words.ride({ k: S.b ? S.b.k : S.rising ? S.breath : 1 - S.breath, rising: S.rising, amount: S.breath, thin, wave });
    else words.ride({ amount: S.step === 'pick' ? S.seen / kind.idle.pick[2] : 1, thin });
    ear.draw(dt, sound.on && !app.still ? sound.tap : null, sound.muted);
    const awake = String(S.t < S.awake);
    if (root.dataset.awake !== awake) root.dataset.awake = awake;
    if (live) {
      const left = Math.min(live.chosenSec, Math.ceil(live.remainingSec)); // 마지막 날숨에 맞춰 닫느라 고른 시간보다 몇 초 길 수 있다. 10분을 고르고 10:06을 보지 않게 한다
      if (left === S.left) return;
      S.left = left;
      put($('left'), `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} 남음`);
      app.device.sync(live); // 잠금 화면의 남은 시간
    }
  }

  function frame() {
    raf = requestAnimationFrame(frame);
    if (!ready) return;
    const real = now() / 1000;
    const gap = real - before;
    if (gap < FRAME_SEC) return;
    // 눈을 감은 동안과 자리를 비운 동안에는 그림을 드물게 그려 배터리를 아낀다
    const alone = S.t - S.touched;
    const every = S.step === 'lead' ? (alone > 40 ? 2 : 1) : alone > 180 ? 3 : 1;
    beat = (beat + 1) % every;
    if (beat) return;
    before = real;
    live = S.step === 'lead' ? session.tick() : null; // 시간이 다 됐으면 이때 끝 화면으로 넘어간다
    if (S.step !== 'lead') live = null;
    const dt = clamp(gap, 0.001, GAP_SEC);
    for (let left = dt; left > 0.0005; left -= STEP_SEC) step(Math.min(left, STEP_SEC));
    if (live && !S.paused) sing(live);
    if (real - hummed > 0.033 && !S.paused) { hummed = real; room.hum({ rising: S.rising, amount: S.breath, flow: S.flow }, 0); }
    paint(dt);
    frames += 1;
    // 첫 화면의 그림이 자라는 동안에는 두 화면이 함께 돌아 느리다. 다 걷힌 뒤부터 이 기기의 빠르기를 잰다
    if (!S.flat && !app.fast && !app.home.covered && pace.tick(gap / every)) { measure(); room.fit(); }
  }

  // ---------------------------------------------------------------- 자리
  const art = () => artOf(view);
  function measure() {
    Object.assign(view, readView(root));
    const { sharp } = kind;
    view.dpr = Math.max(1, Math.min(view.phone ? sharp.phone : sharp.wide, window.devicePixelRatio || 1) * pace.quality);
  }
  /** 창의 크기가 바뀌었다. 세로와 가로는 그림이 다르다 */
  async function fit() {
    if (!room) return;
    measure();
    end.redraw();
    if (S.flat && !canvas) hangStill();
    if (S.flat || !ready || fitting) return;
    fitting = true;
    const mine = visit;
    try {
      // 거는 사이에 창이 또 바뀌었으면 처음부터 다시 건다
      for (let hung = ''; hung !== `${view.w} ${view.h}`;) {
        hung = `${view.w} ${view.h}`;
        if (drawn !== art()) {
          canvas.classList.add('is-away');
          const name = art();
          await room.load(name);
          if (mine !== visit) return;
          drawn = name;
          measure();
        }
        room.fit();
        if (S.step === 'pick') { await gallery(); if (mine !== visit) return; room.fit(); label(); }
      }
      room.draw(0.001); // 다음 장이 오기 전에 작은 그림이나 빈 그림판이 비치지 않게 바로 그린다
      canvas.classList.remove('is-away');
    } catch (error) { if (mine === visit) flatten(error); } finally { fitting = false; }
  }

  // ---------------------------------------------------------------- 그림판
  /** 지금 보이는 그림 한 장. 다른 방으로 곧바로 건너갈 때, 새 그림이 떠오르는 동안 밑에 깔아 둔다 */
  function snap() {
    if (!ready || S.flat || app.view === 'home') return null;
    room.draw(0.001);
    const c = document.createElement('canvas');
    [c.width, c.height] = [canvas.width, canvas.height];
    c.getContext('2d').drawImage(canvas, 0, 0);
    return c;
  }

  function plate() {
    const c = document.createElement('canvas');
    fine(c, view.w, view.h, view.dpr); // 그림 장치를 붙이기 전에 크기부터 정해 두면 자리를 한 번만 잡는다
    c.setAttribute('role', 'img');
    c.setAttribute('aria-label', kind.label);
    c.addEventListener('webglcontextlost', (e) => {
      if (c !== canvas) return; // 방을 나오며 스스로 놓은 그림판
      e.preventDefault();
      relight();
    });
    canvas = c;
    stage.replaceChildren(c);
    return c;
  }

  /** 그림 장치가 끊겼다. 숨과 소리는 그대로 두고 그림만 한 번 다시 연다 */
  async function relight() {
    const mine = visit;
    const often = performance.now() - lostAt < 20000;
    lostAt = performance.now();
    S.flat = true;
    try {
      if (often) throw new Error('그림 장치가 잇달아 끊겼습니다');
      await pause(250);
      await room.open(plate(), art());
      if (mine !== visit) return;
      drawn = art();
      measure();
      room.fit();
      S.flat = false;
    } catch (error) { if (mine === visit) flatten(error); }
  }

  /** 멈춘 그림을 건다. 단계가 바뀔 때만 미끄러지고, 처음 걸거나 창이 바뀌면 곧바로 앉는다 */
  function hangStill(slide = false) {
    stage.classList.toggle('is-sliding', slide);
    const { left, top, width, height } = hang(kind.id, view, S.step);
    Object.assign(stage.style, { backgroundImage: `url(${app.home.stillOf(kind.id)})`, backgroundPosition: `${left}px ${top}px`, backgroundSize: `${width}px ${height}px` });
  }

  /** 끝내 그리지 못하는 기기에서는 멈춘 그림 위에서 글과 소리로 이끈다 */
  function flatten(error) {
    console.error(error);
    S.flat = true;
    canvas?.remove();
    canvas = null;
    hangStill();
    stage.classList.add('is-flat');
    gallery();
    label();
    if (S.step === 'pick') pick();
  }

  function drop() {
    visit += 1;
    ready = false;
    root.dataset.ready = 'false';
    cancelAnimationFrame(raf);
    raf = 0;
    canvas = null; // 이제부터 끊기는 그림판은 스스로 놓은 것이다
    room?.destroy();
    room = null;
    live = null;
    stage.replaceChildren();
    stage.classList.remove('is-flat', 'is-sliding');
    stage.style.backgroundImage = '';
  }

  // ---------------------------------------------------------------- 들고 나기
  /** 첫 화면이 한가할 때 하나씩 해 둘 일. 울림을 셈하고 셰이더를 지어 두면 방을 처음 여는 손님도 기다리지 않는다 */
  const chores = () => Object.values(KINDS).flatMap((k) => [() => sound.prime(k.warm), () => rehearse(k.shaders)]);

  /**
   * 방에 들어선다. 소리를 열 수 있는 것은 손님이 누른 그 순간뿐이라, 첫 await 앞에서 소리 길부터 연다.
   * 그 다음에는 자라는 그림이 먼저 움직이게 두고, 무거운 일은 그 뒤에서 잘게 나눠 한다.
   * grown은 첫 화면의 그림이 자라며 들어올 때다. 그 그림이 아침 빛이라 같은 빛에서 시작해 고른 장면으로 넘어간다
   */
  async function enter(id, { scene, length = null, grown = false, only = false } = {}) {
    sound.open();
    drop();
    const mine = visit;
    kind = KINDS[id];
    pace = new Pace();
    measure();
    session.reset();
    session.selectMode(scene, length);
    const { protocol, mix: layers } = session.getState();
    Object.assign(S, fresh(), { scene, only, rise: grown ? 1 : 0, dawn: grown ? 2.6 : 0, dusk: grown && kind.text('focus') && !kind.text(scene) ? 1.2 : 0 });
    root.dataset.room = id;
    root.dataset.only = String(only);
    $('others').hidden = !only;
    tomorrow.sync();
    room = kind.make(host);
    ear.shape(kind.ear);
    $('pick').setAttribute('aria-label', only ? LIGHT_COPY.title : kind.picking);
    $('begin').textContent = kind.begin;
    words.say();
    go('pick');
    let hung = ''; // 그림을 건 화면의 크기
    await shown();
    if (mine !== visit) return false;
    const voice = sound.enter(kind.voice, protocol, layers);
    if (voice) { kind.dress?.(voice, scene); voice.ready?.catch(() => {}); }
    await pause();
    if (mine !== visit) return false;
    try {
      const name = art();
      await room.open(plate(), name);
      if (mine !== visit) return false;
      drawn = name;
      room.tint(grown ? 'focus' : scene);
      await gallery(pause);
      if (mine !== visit) return false;
      measure();
      room.fit();
      hung = `${view.w} ${view.h}`;
      await room.settle();
    } catch (error) {
      if (mine !== visit) return false;
      flatten(error);
    }
    await Promise.race([document.fonts?.load('750 34px "SUIT Variable"', kind.words.pick[0]), pause(600)]).catch(() => {});
    if (mine !== visit) return false;
    pick();
    ready = true;
    root.dataset.ready = 'true';
    before = now() / 1000 - 0.016;
    frames = 0;
    raf = requestAnimationFrame(frame);
    while (frames < 5 && mine === visit) await new Promise((done) => { requestAnimationFrame(done); });
    if (mine !== visit) return false;
    if (!S.flat && (drawn !== art() || hung !== `${view.w} ${view.h}`)) await fit(); // 여는 사이에 창이 바뀌었다
    if (mine !== visit) return false;
    setTimeout(() => { if (mine === visit) { app.paint(); stock(S.scene); } }, 600);
    return true;
  }

  /** 방을 나선다. 소리는 물러나며 닫히고 그림판은 첫 화면이 다시 덮은 뒤 놓는다 */
  function leave() {
    visit += 1; // 아직 열리던 방은 여기서 멈춘다
    cancelAnimationFrame(raf); // 물러나는 그림은 있던 자리에 서 있다. 고르는 자리로 움직이면 줄어드는 그림과 어긋나 둘로 보인다
    finger.down = false;
    session.reset();
    sound.leave();
    S.step = 'pick';
    words.say();
    const mine = visit;
    setTimeout(() => { if (mine === visit && app.view === 'home') drop(); }, 600);
  }

  // ---------------------------------------------------------------- 손끝 ── 먼저 닿은 손가락 하나만 따른다
  const others = (e) => finger.down && e.pointerId !== finger.id;
  const when = (e) => (e.timeStamp || performance.now()) / 1000;

  function point(e) {
    const t = when(e);
    const isNew = !finger.seen;
    if (isNew) Object.assign(finger, { x: e.clientX, y: e.clientY, vx: 0, vy: 0, at: t - 0.016 });
    const dt = Math.max(0.004, t - finger.at);
    const a = near(dt, 0.045);
    finger.vx = mix(finger.vx, (e.clientX - finger.x) / dt, a);
    finger.vy = mix(finger.vy, (e.clientY - finger.y) / dt, a);
    finger.x = e.clientX;
    finger.y = e.clientY;
    finger.at = t;
    finger.seen += 1;
    finger.over = true;
    return [isNew, dt];
  }

  function press(e) {
    finger.id = e.pointerId;
    finger.touch = e.pointerType === 'touch';
    finger.seen = 0;
    point(e);
    finger.from = [e.clientX, e.clientY, when(e)];
    finger.far = 0;
    finger.down = true;
    S.touched = S.t;
    if (!finger.touch) stir(); // 마우스와 자판은 누르는 순간에 소리를 열 수 있다
    if (!S.flat) room.down();
  }

  function lift(e) {
    if (!finger.down || e.pointerId !== finger.id) return;
    const tapped = e.type === 'pointerup' && when(e) - finger.from[2] < 0.3 && finger.far < 10; // 멀리 갔다가 제자리로 돌아온 손길은 톡이 아니다
    finger.down = false;
    finger.at = when(e);
    finger.vx = finger.vy = 0;
    if (finger.touch) finger.over = false;
    const after = S.flat ? null : room.up(e.type === 'pointercancel');
    if (S.flat && S.step === 'pick') begin(); else if (tapped) peek();
    stir().then(() => {
      S.deaf = silent() ? S.deaf + 1 : 0;
      after?.();
    });
  }

  /** 짧게 톡 건드린 때만 남은 시간과 단추를 보인다. 숨에 맞춰 만지는 동안에는 화면이 조용하다 */
  function peek() {
    if (S.step !== 'lead' || S.paused) return;
    S.awake = S.t < S.awake ? S.t : S.t + 4.5;
    prompt();
  }

  /** 만지지 않고 시작하기 */
  function begin() {
    stir();
    if (!ready || S.step !== 'pick') return;
    learn();
    lead({ n: 0 });
  }

  stage.addEventListener('pointerdown', (e) => {
    if (!ready || others(e) || e.button > 0) return;
    try { stage.setPointerCapture(e.pointerId); } catch (_) { /* 이미 놓인 손가락 */ }
    press(e);
  });
  stage.addEventListener('pointermove', (e) => {
    if (!ready || others(e)) return;
    const all = e.getCoalescedEvents?.() ?? [];
    for (const v of all.length ? all : [e]) {
      if (finger.down) finger.far = Math.max(finger.far, Math.hypot(v.clientX - finger.from[0], v.clientY - finger.from[1]));
      if (!S.flat) room.move?.(...point(v));
    }
  });
  stage.addEventListener('pointerup', lift);
  stage.addEventListener('pointercancel', lift);
  stage.addEventListener('pointerleave', (e) => {
    if (others(e)) return;
    finger.over = false;
    finger.seen = 0;
    room?.leave?.();
  });
  stage.addEventListener('click', () => { if (ready) stir(); });

  $('begin').addEventListener('click', begin);
  $('others').addEventListener('click', () => app.goHome());
  $('stop').addEventListener('click', finish);
  $('pause').addEventListener('click', () => session.togglePause());
  $('mute').addEventListener('click', () => app.mute(!sound.muted));
  $('again').addEventListener('click', () => { stir(); if (S.step === 'end') lead(natural || { n: 0 }); });

  let resizing = 0;
  window.addEventListener('resize', () => {
    // 세로와 가로는 그림이 다르다. 새 그림이 올 때까지 옛 그림을 감춘다
    if (ready && !S.flat) canvas.classList.toggle('is-away', artOf(readView(root)) !== drawn);
    clearTimeout(resizing);
    resizing = setTimeout(fit, 160);
  });

  /** 자판. 커튼은 스페이스를 누르고 있는 동안이 들숨이고, 다른 방은 스페이스로 시작하고 멈춘다 */
  function key(e) {
    if (!ready) return;
    if (e.key === 'Tab' && S.step === 'lead') {
      if (S.t >= S.awake) { e.preventDefault(); setTimeout(() => $('pause').focus(), 80); }
      if (!S.paused) S.awake = S.t + 6;
      return;
    }
    if (e.key === 'Escape') { if (S.step === 'lead') finish(); else app.goBack(); return; }
    if (e.key !== ' ' || e.target.closest?.('button, a, input')) return;
    e.preventDefault();
    if (e.repeat) return;
    if (kind.id === 'curtain' && !S.flat && !S.paused && S.step !== 'end') {
      if (!finger.down) press({ pointerId: 'key', clientX: view.w * 0.6, clientY: view.h * 0.5, timeStamp: e.timeStamp });
    } else if (S.step === 'pick') begin(); else if (S.step === 'lead') session.togglePause();
  }
  const raise = (e) => lift({ pointerId: 'key', type: 'keyup', timeStamp: e.timeStamp });
  window.addEventListener('keyup', (e) => { if (e.key === ' ') raise(e); });
  window.addEventListener('blur', raise); // 누른 채 다른 창으로 가면 떼는 소식이 오지 않는다

  return {
    S, finger, view, end, words, ear,
    enter, leave, pick, lead, begin, choose, finish, back, render, key, label, fit, stir, prompt, chores, snap,
    /** 숨을 이끌지 않는 방(room/own.mjs)이 들어온다. 이 껍데기의 방을 곧바로 놓는다 */
    clear() {
      visit += 1;
      if (!room) return;
      S.step = 'pick';
      session.reset();
      drop();
    },
    /** 메뉴나 시트를 여는 동안에는 이끄는 중에도 조작을 거두지 않는다. 고르는 화면에서 닫으면 소리를 섞느라 잡아 둔 스피커를 놓는다 */
    keep(on) {
      if (S.step === 'lead') { if (!S.paused) S.awake = on ? Infinity : S.t + 3; } else if (!on && S.step === 'pick') { sound.engage(false); stir(); }
    },
    /** 화면이 꺼졌거나 다른 앱에 가 있는 동안 1초에 한 번 부른다 */
    unseen() {
      if (S.step !== 'lead' || S.paused) return;
      const state = session.tick();
      if (S.step !== 'lead') return; // 숨을 다 마쳤다
      sing(state, AHEAD_SEC);
      app.device.sync(state);
    },
    /** 화면이 숨거나 다시 보인다. 숨을 시작하지 않은 소리는 곧바로 물러난다 */
    seen(yes) {
      if (!room) return;
      if (yes) { before = now() / 1000 - 0.016; if (S.step !== 'lead') stir(); } else if (S.step !== 'lead') sound.rest(S.step === 'end' ? 3000 : 0);
    },
    muted(on) { ear.mute(on); if (S.step === 'lead') prompt(); },
    /** 견본 끝 화면(주소의 view=done). 기록에는 남지 않는다 */
    sample() {
      const state = session.getState();
      const { goal } = state.protocol;
      close({ ...state, lastResult: { completed: true, first: 4.6, last: goal.inn + goal.out, firstBreath: { inn: 2.1, out: 2.5 }, lastBreath: { ...goal } } });
    },
    get kind() { return kind; },
    get room() { return room; },
    get ready() { return ready; },
    get frames() { return frames; },
    get natural() { return natural; },
    get pace() { return pace; },
    destroy() { drop(); },
  };
}
