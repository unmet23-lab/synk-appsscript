// 자는 노야(손으로). 잠든 고양이의 벨벳 등을 숨에 맞춰 쓰다듬는다. 손이 느려질수록 노야의 숨도 내 숨도 깊어진다.
import { clamp, mix, near, smooth } from '../room/math.mjs';
import { Meter } from '../core/course.mjs';
import { PurrSound, prepare, warm } from '../sound/purr.mjs';
import { Noya, SHADERS } from './noya-gl.mjs';
import { seats } from './seats.mjs';

const ART = new URL('../assets/noya/', import.meta.url).href;

// 네 장면은 어둠 속에 드는 네 가지 빛이다. chord는 고르릉 아래에 깔리는 화음
const LIGHT = {
  reset: { light: 1.06, grade: [0.8, 1, 1.24], tint: [0.72, 0.92, 1.3], chord: [110, 164.81, 220, 329.63, 493.88] },
  focus: { light: 1.45, grade: [1, 1, 1], tint: [1, 1, 1], chord: [98, 146.83, 196, 293.66, 440] },
  recover: { light: 1.2, grade: [1.24, 0.95, 0.92], tint: [1.2, 0.9, 0.9], chord: [87.31, 130.81, 220, 261.63, 392] },
  sleep: { light: 0.66, grade: [0.92, 0.98, 1.1], tint: [0.8, 0.92, 1.2], chord: [73.42, 110, 174.61, 220, 329.63] },
};

/** 용수철 하나. 끌려가다가 놓으면 살짝 되튄다 */
const spring = (o, to, dt, stiff, damp) => { o.v += ((to - o.a) * stiff - o.v * damp) * dt; o.a += o.v * dt; };
const still = () => ({ a: 0, v: 0 });

function make(host) {
  const { S, finger, view } = host;
  const tone = { light: 1, grade: [1, 1, 1], tint: [1, 1, 1] };
  const ears = { L: still(), R: still() };
  const nod = { x: still(), y: still() }; // 얼굴을 쓰다듬으면 기대는 머리
  const skin = { x: still(), y: still() }; // 손끝에 딸려 오는 살
  const dent = still(); // 손끝에 눌린 자리
  const palm = { last: null, x: 0, y: 0, on: 0, speed: 0, beat: 0 }; // 보이지 않는 손
  const hand = { p: [0, 0], body: false, who: 0, ear: '', last: null, far: 0 }; // 손님의 손이 닿은 자리
  let engine = null;
  let plate = null;
  let cam = [0, 0, 1];
  let meter = new Meter();
  let asked = false; // 톡 건드려 보라고 여쭌 뒤인지
  let follow = 0.2;
  let purr = 0;
  let startle = 0;
  let rush = 0;
  let mine = 0;
  let sync = 0.4;
  let twitch = 5;
  let low = host.low ? 1 : 0; // 등을 낮춘 정도
  let lull = 0; // 등을 만진 뒤 고르릉거리는 때까지

  const place = (step) => seats.noya(view, step, plate);
  function look(at) {
    cam = at;
    engine.put(...cam);
  }

  // ── 손끝 ──
  const flick = (e, v) => { ears[e].v += v; };
  function locate() {
    hand.p = engine.rest(...engine.at(finger.x, finger.y));
    const { body, who, earL, earR } = engine.what(...hand.p);
    const was = hand.ear;
    hand.body = body;
    hand.who = who;
    hand.ear = earL ? 'L' : earR ? 'R' : '';
    if (hand.ear && hand.ear !== was && finger.over) flick(hand.ear, hand.ear === 'L' ? -3.4 : 3.2);
    host.canvas.classList.toggle('touching', body);
  }
  // 손끝은 한가운데가 깊고 가장자리로 갈수록 옅게 닿는다. 그래야 자국이 띠처럼 잘리지 않는다
  function pat(a, b, radius, strength, who) {
    const rings = who === 2 ? [[1.5, 0.3], [1.05, 0.42], [0.66, 0.5]] : [[1.46, 0.34], [1.02, 0.56], [0.62, 0.74]];
    for (const [w, v] of rings) engine.stroke(...a, ...b, radius * w, { strength: v * strength, seed: 104.4 + w * 3, who });
  }

  // ── 보이지 않는 손 ── 숨의 찬 정도 k(0~1)를 따라 옆구리에서 등으로 오르내린다. 네 손가락 폭의 부드러운 손바닥이다.
  // 숨 한 번 동안은 오르내리는 길이 같고 내려올 때 조금 넓게 덮는다. 길이 어긋나면 덜 덮인 가장자리가 긁힌 줄처럼 남는다
  const path = (k) => plate.hand[0].map((_, i) => { const u = 1 - k; const [a, b, c] = plate.hand; return u * u * a[i] + 2 * u * k * b[i] + k * k * c[i]; });
  function sweep(k, dt, power) {
    const p = path(k);
    const a = path(clamp(k - 0.01, -0.02, 1));
    const b = path(clamp(k + 0.01, 0, 1.02));
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const [tx, ty] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    const R = plate.finger * 1.9;
    if (k < 0.04 || !palm.last) palm.beat = S.t;
    const wide = S.rising ? 1 : 1.16;
    const sway = Math.sin(palm.beat * 0.37) * R * 0.5;
    const now = [-1.5, -0.5, 0.5, 1.5].map((f, j) => {
      const o = f * R * 1.02 + sway + Math.sin(k * 5.2 + j * 1.9 + palm.beat * 0.21) * R * 0.2;
      const led = [0.05, 0.7, 0.52, -0.25][j] * R;
      return [p[0] - ty * o + tx * led, p[1] + tx * o + ty * led];
    });
    now.push(now[1].map((v, i) => (v + now[2][i]) / 2)); // 손바닥 한가운데
    palm.speed = palm.last ? Math.hypot(p[0] - palm.x, p[1] - palm.y) / dt * cam[2] : 0;
    // 손바닥 전체가 넓고 옅게 닿은 위에 손가락 넷이 조금 더 깊게 지나간다. 가장자리는 바탕이 번져서 잘린 띠로 보이지 않는다
    if (palm.last && power > 0.03) {
      for (const [j, r, v] of [[4, 3.5, 0.3], [4, 2.7, 0.3], [0, 1.2, 0.26], [3, 1.24, 0.24], [1, 1.12, 0.52], [2, 1.08, 0.5]]) {
        engine.stroke(...palm.last[j], ...now[j], R * r * wide, { seed: j * 7.3 + r, strength: v * power });
      }
    }
    palm.last = now;
    [palm.x, palm.y] = p;
  }

  const live = () => finger.seen > 1 && (finger.down || (finger.over && !view.phone));
  /** 손이 움직인 때로 숨을 잰다. 등에 닿기 전부터 재 두어야 첫 들숨이 온전하다 */
  function heed() {
    if (S.step !== 'pick' && S.step !== 'learn') return;
    const turn = meter.move(finger.y, finger.at);
    if (!turn || S.step === 'pick') return;
    S.rising = turn > 0;
    if (!asked) host.cue(S.rising);
  }
  /** 손이 노야에 닿았다 */
  function meet() {
    host.voice?.touch(0.26);
    host.buzz(12);
    flick(Math.random() < 0.5 ? 'L' : 'R', 2.2);
    if (S.step === 'pick') host.learn();
  }
  const pad = () => ({ lead: 1, learn: 0.5, end: Math.max(0, 1 - (S.t - S.since) / 9) }[S.step] ?? 0.15);
  const note = (i, level, when = 0) => host.voice?.note(LIGHT[host.scene].chord[i], level, when);

  return {
    async open(canvas, art) {
      engine = new Noya(canvas);
      await Promise.all([engine.build(), engine.load(ART, art)]);
      plate = engine.plate;
    },
    async load(art) {
      await engine.load(ART, art);
      plate = engine.plate;
    },
    fit() {
      engine.resize(view.w, view.h, view.dpr);
      look(place(S.step));
      palm.last = null;
      hand.last = null;
    },
    settle() {},
    tint(id) {
      const { light, grade, tint } = LIGHT[id];
      Object.assign(tone, { light, grade: [...grade], tint: [...tint] });
    },
    /** 그 장면의 빛을 노야의 등에 실제로 비춰 본 작은 그림 */
    swatch(id, w, h, k) {
      const box = view.phone ? [455, 672, 395] : [900, 172, 470];
      const s = w / box[2];
      engine.corner(w, h, k);
      engine.put(-box[0] * s, -box[1] * s, s);
      const { light, grade, tint } = LIGHT[id];
      Object.assign(engine.look, { breath: 0.3, light: light * 1.5, grade, tint });
      engine.render(0);
    },

    // ── 손에서 숨 읽기 ── 쓸어 올리는 동안이 들숨, 쓸어 내리는 동안이 날숨이다
    begin() {
      asked = false;
      S.rising = meter.dir >= 0;
      host.cue(S.rising);
    },
    read: () => meter.read(),
    wait: () => (S.rising ? 0.2 : 0.9),
    lead() { palm.last = null; },
    learn(dt) {
      const on = live();
      let want = S.breath * 0.5;
      let tau = 0.9;
      if (on) {
        // 주소로 바로 들어온 휴대폰은 톡 건드려야 소리를 낼 수 있다. 그 순간을 노야가 대답하는 순간으로 쓴다
        if (finger.touch && finger.down && host.silent && !asked && S.t - S.since > 2.2) {
          asked = true;
          host.say('손을 떼고 톡 건드려 보세요', '노야가 대답할 거예요');
        }
        if (Math.hypot(finger.vx, finger.vy) > 14) S.going = S.t;
        const [, low] = engine.to(...path(0));
        const [, high] = engine.to(...path(1));
        want = clamp((low + 14 - finger.y) / (low - high));
        tau = 0.17;
      }
      S.flow = mix(S.flow, on ? clamp(Math.abs(finger.vy) / 90) ** 0.5 : 0.66, near(dt, on ? 0.12 : 0.4));
      const { n } = meter.read();
      if ((n >= 2 && !asked) || S.t - S.going > (n ? 3 : 4.2)) host.lead();
      return [want, tau];
    },
    down() {
      if (S.step === 'pick') meter = new Meter();
      heed();
      locate();
      if (hand.body) meet();
    },
    move(fresh) {
      if (fresh) hand.last = null;
      if (live()) heed();
      locate();
      if (S.step === 'pick' && finger.down && hand.body) meet(); // 밖에서 쓸어 들어와도 닿은 것이다
    },
    up() {
      if (finger.touch) hand.last = null;
      if (finger.touch) meter.lift(finger.at);
      if (S.step === 'learn' && finger.touch) S.rising = false;
      const quiet = host.silent;
      return () => {
        if (!quiet || host.silent || S.step !== 'learn' || !asked) return;
        host.say('노야가 고르릉거려요', '이어서 쓸어 주세요');
        asked = false;
        S.going = S.t + 1.6;
      };
    },
    leave() { hand.last = null; hand.body = false; },

    // ── 소리 ──
    turn(b, when) { if (when > -0.35) note(b.rising ? 2 : 1, 0.045, Math.max(0, when)); },
    hum({ rising, amount, flow }, when) {
      host.voice?.breath({ rising, amount, flow, level: when ? 1 : purr, near: S.step === 'lead' ? sync : 0.4, pad: pad() }, when);
    },
    ring() { note(2, 0.05); },
    /** 등을 낮추거나 되돌렸다. 노야가 귀를 움찔하고 고르릉거린다 */
    lamp(on) {
      flick('L', -2);
      flick('R', 1.7);
      lull = S.t + 3;
      note(on ? 0 : 2, 0.06);
    },
    bell() { [0, 0.7, 1.5].forEach((d, i) => note(3 - i, 0.1 - i * 0.02, d)); },
    swell(dt) {
      const level = { pick: (live() && hand.body) || S.t < lull ? 0.5 : 0, learn: 0.85, lead: host.paused ? 0 : 1, end: Math.max(0.16, 1 - (S.t - S.since) / 7) }[S.step];
      purr = mix(purr, level * (1 - 0.8 * startle), near(dt, 0.5));
    },

    step(dt) {
      const { t } = S;
      const { phone } = view;
      const since = t - S.since;
      const on = live() && hand.body;
      const speed = Math.hypot(finger.vx, finger.vy);
      const z = cam[2];
      spring(dent, on ? (finger.down ? 1 : 0.32) : 0, dt, 210, 15); // 탄력 있게 들어가고 놓으면 살짝 되튄다

      // 너무 빠르면 귀를 쫑긋하고 고르릉을 멈칫한다
      rush = on && speed > (phone ? 1500 : 2300) ? rush + dt : Math.max(0, rush - dt * 2);
      if (rush > 0.28) {
        rush = -1.2;
        startle = 1;
        flick('L', -4.2);
        flick('R', 4.2);
        if (S.step !== 'end') host.say('조금 더 천천히', '', 2);
      }
      startle = Math.max(0, startle - dt / 2.2);
      follow = mix(follow, S.seen, near(dt, 0.36));
      if (S.step === 'lead') {
        const go = Math.abs(finger.vy) > 22 && on;
        sync = mix(sync, go ? ((finger.vy < 0) === S.rising ? 1 : 0) : 0.4, near(dt, go ? 0.9 : 1.6));
      }

      // 잠든 고양이의 귀는 가끔 혼자 움찔한다
      if (t > twitch && !host.still) {
        const e = Math.random() < 0.5 ? 'L' : 'R';
        const way = e === 'L' ? -1 : 1;
        flick(e, 2.4 * way);
        setTimeout(() => flick(e, 1.7 * way), 150);
        twitch = t + 6 + Math.random() * 7;
      }
      for (const e of [ears.L, ears.R]) spring(e, 0, dt, 250, 13);

      // 얼굴을 쓰다듬으면 손이 있는 쪽으로 머리를 기대고, 쓸리는 쪽으로 살짝 딸려 온다
      const lean = on && hand.who === 2 ? (finger.down ? 1 : 0.4) : 0;
      spring(nod.x, clamp((hand.p[0] - plate.brow[0]) * 0.06 + finger.vx / z * 0.008, -14, 14) * lean, dt, 42, 10);
      spring(nod.y, clamp((hand.p[1] - plate.brow[1]) * 0.05 + finger.vy / z * 0.01, -15, 11) * lean, dt, 42, 10);
      // 짧은 털 아래의 살이 손끝에 조금 딸려 왔다가 놓으면 되돌아간다
      const pull = on && finger.down && hand.who !== 2 ? 0.02 / z : 0;
      spring(skin.x, clamp(finger.vx * pull, -11, 11), dt, 150, 15);
      spring(skin.y, clamp(finger.vy * pull, -11, 11), dt, 150, 15);

      // 보이지 않는 손과 손님의 손. 손님의 손이 닿으면 안내하던 손은 물러나고, 지나온 길은 천천히 되살아난다.
      // 고르는 화면에서는 숨 한 번 걸러 한 번씩만 쓰다듬어 보인다
      mine = mix(mine, on && finger.down ? 1 : 0, near(dt, on && finger.down ? 0.22 : 1.4));
      const guide = S.step === 'lead' ? (S.u > 0 && !host.paused ? smooth(S.u / 1.2) : 0) : S.step === 'pick' && !host.still && !live() && S.round % 2 === 0 && since > 1.2 ? 0.7 : 0;
      palm.on = mix(palm.on, guide * (1 - 0.85 * mine), near(dt, 0.35));
      if (palm.on > 0.02 && (S.step === 'pick' || S.step === 'lead')) sweep(S.k, dt, palm.on); else palm.last = null;
      if (live()) {
        const { p, last } = hand;
        const far = last ? Math.hypot(p[0] - last[0], p[1] - last[1]) : 0;
        if (last && hand.body && far > 0.4) {
          pat(last, p, plate.finger * (finger.touch ? 3.5 : finger.down ? 2.75 : 2.2), finger.down ? 1 : 0.62, hand.who);
          hand.far += far;
          if (finger.down && hand.far > 34) { hand.far = 0; host.buzz(4); }
        }
        hand.last = hand.body ? [...p] : null;
      }
    },

    draw(dt) {
      const t = S.air;
      const L = engine.look;
      const to = LIGHT[host.scene];
      const m = near(dt, host.dawn ? 1.1 : 0.5);
      tone.light = mix(tone.light, to.light, m);
      for (const key of ['grade', 'tint']) tone[key] = tone[key].map((v, i) => mix(v, to[key][i], m));
      low = mix(low, host.low ? 1 : 0, near(dt, 0.7));
      const goal = place(S.step);
      const z = host.still ? 1 : near(dt, S.step === 'pick' ? 0.55 : 0.9);
      look(cam.map((v, i) => mix(v, goal[i], z)));

      const calm = host.still;
      const wag = 0.35 + 0.65 * sync; // 손이 숨과 맞으면 꼬리 끝이 크게 흔들린다
      const touch = dent.a * (1 + 0.5 * sync);
      Object.assign(L, {
        breath: S.seen, follow,
        lean: calm ? [0, 0] : [nod.x.a, nod.y.a],
        drag: calm ? [0, 0] : [skin.x.a, skin.y.a],
        tip: calm ? [0, 0] : [Math.sin(t * 0.62) * 5 * wag, Math.sin(t * 0.83 + 1) * 3.4 * wag - 1.5],
        earL: clamp(ears.L.a, -0.3, 0.3) * 0.46, earR: clamp(ears.R.a, -0.3, 0.3) * 0.46,
        light: tone.light * smooth(S.rise) * (S.step === 'end' ? 0.82 : 1) * (1 - 0.62 * low), grade: tone.grade, tint: tone.tint,
        press: [[...hand.p, plate.finger * 3.3, clamp(dent.a, -0.3, 1.25) * 0.95], [palm.x, palm.y, plate.finger * 5, palm.on * 0.34]],
        lamp: [[hand.p[0], hand.p[1] - 10, 120, 1.5 * Math.max(0, touch)], [palm.x, palm.y - 14, 200, palm.on * (0.66 + 0.66 * S.seen)]],
      });
      engine.settle(dt, mix(S.step === 'pick' ? 6 : S.step === 'lead' ? 11 : 24, 5.6, mine)); // 쓸린 결이 되살아나는 빠르기(초)
      const { voice } = host;
      if (voice) {
        const speed = Math.hypot(finger.vx, finger.vy);
        voice.hand(0, { speed: hand.body && finger.seen > 1 ? speed * (finger.down ? 1 : 0.35) : 0, up: clamp(-finger.vy / 260, -1, 1), x: finger.x / view.w, press: finger.down ? 1 : 0.5 });
        voice.hand(1, { speed: palm.last ? palm.speed * palm.on : 0, up: S.rising ? 1 : -1, x: engine.to(palm.x, palm.y)[0] / view.w, press: 0.55 });
      }
      engine.render(S.air);
    },

    destroy() { engine?.destroy(); engine = null; },
  };
}

export const noya = {
  id: 'noya',
  label: '어둠 속에 웅크려 자는 고양이 노야. 손끝으로 등을 쓰다듬을 수 있습니다',
  picking: '빛과 길이 고르기',
  begin: '쓰다듬지 않고 숨 시작하기',
  words: {
    pick: ['노야가 자고 있어요', '등을 천천히 쓸어 보세요'],
    inn: '들이쉬며|쓸어 올려요',
    out: '내쉬며|쓸어 내려요',
    follow: ['빛을 따라 쉬어 보세요', '노야의 숨이 조금씩 길어집니다'],
    grow: '노야와 함께 조금씩 늘려 볼게요',
    eyes: '고르릉 소리가 숨을 알려 드려요',
    done: '노야가 깊이 잠들었어요',
    half: '노야는 계속 자고 있어요',
  },
  idle: { pick: [5.6, 0.44, 0.74], end: [8.4, 0.44, 0.62], tau: 0.14, flow: 0.42 },
  chase: [0.22, 0.06],
  type: { thin: 420 },
  ear: { waves: 3, rate: 2.2 },
  sharp: { phone: 2.4, wide: 2 },
  coast: 0.05,
  rise: 3,
  patience: 0,
  swatches: true,
  tomorrow: true, // 밤에 「내일은 가볍게」를 여쭙는 방
  text: () => null,
  edge: () => '#000000',
  prepare,
  shaders: SHADERS,
  warm,
  voice: (ac, out) => new PurrSound(ac, out),
  dress: (voice, scene) => voice.setChord(LIGHT[scene].chord),
  make,
};
