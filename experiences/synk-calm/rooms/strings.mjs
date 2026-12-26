// 열두 줄(귀로). 숨에 맞춰 가야금을 천천히 쓸어 올리고 내린다. 숨이 깊어질수록 뜯는 음이 줄어들어 소리 사이가 넓어진다.
import { clamp, ease, mix, near, smooth } from '../room/math.mjs';
import { Meter } from '../core/course.mjs';
import { StringSound, prepare, warm } from '../sound/gayageum.mjs';
import { phrase, topOf } from '../sound/phrase.mjs';
import { SHADERS, Strings } from './strings-gl.mjs';

const ART = new URL('../assets/strings/', import.meta.url).href;

// 네 장면은 네 가지 조율이다. 산조가야금 열두 줄(청흥둥당동징땅지찡칭쫑쨍)의 짜임을 두고 높이와 결만 옮긴다
const by = (k) => [98, 130.81, 146.83, 196, 220, 261.63, 293.66, 329.63, 392, 440, 523.25, 587.33].map((f) => f * 2 ** (k / 12));
const TUNE = {
  reset: { notes: by(0), grade: [0.88, 1, 1.16], light: 1 },
  focus: { notes: by(2), grade: [1.04, 1.01, 0.97], light: 1.24 },
  recover: { notes: [87.31, 116.54, 130.81, 174.61, 207.65, 233.08, 261.63, 311.13, 349.23, 415.3, 466.16, 523.25], grade: [1.09, 0.98, 0.94], light: 0.96 },
  sleep: { notes: by(-3), grade: [0.9, 0.98, 1.1], light: 0.66 },
};
const LAST = 11;

function make(host) {
  const { S, finger, view } = host;
  // 그림에서 위에서 아래로 0~11. 맨 위가 가장 가늘고 높은 줄, 맨 아래가 가장 굵고 낮은 줄이다. 음은 낮은 것부터 0~11로 센다
  const line = Array.from({ length: 12 }, () => ({ a: 0, r: 1, l: 0.3, two: 0, glow: 0, dir: 0, d: 0, x: 0, user: -9, on: 1, use: true, seed: Math.random() * 9 }));
  const tone = { grade: [1, 1, 1], light: 1 };
  let engine = null;
  let meter = new Meter();
  let cam = [0, 0, 1];
  let point = [0, 0]; // 손끝이 닿은 그림의 자리
  let lit = 0;
  let calm = 0;
  let dim = 0.2;
  let queue = []; // 아직 뜯지 않은 음
  let sheet = []; // 요즘 짠 음 모두. 잠금 화면에서는 몇 초 앞까지 미리 뜯어 두니, 멈추며 거둔 음을 여기서 되찾는다
  let top = LAST;
  let loud = 0.2;
  let turned = '';

  // ── 자리 ── 줄은 늘 화면 양끝을 지나고, 글과 단추는 그 위와 아래의 검은 자리에 놓인다
  function place(step) {
    const { w, h, phone, sb } = view;
    const [wide] = engine.size;
    const play = step === 'learn' || step === 'lead';
    const low = !phone && h < 560; // 눕힌 휴대폰에서는 줄이 글을 지나지 않게 조금 물러선다
    const short = h < 740;
    const slate = phone && w >= 700; // 세워 든 태블릿은 글이 커서 첫 줄이 더 내려온다
    const grow = phone ? (play ? clamp((h - 330) / (780 * w / wide), 1, 1.24) : step === 'end' ? 1 : 1.04) : play ? 1.01 : 1;
    const small = !phone && !low && w < (step === 'end' ? 800 : 640); // 작은 창에서는 아래의 글과 단추가 두 줄이고, 끝의 언덕은 글 아래에 놓인다
    const back = low ? 0.83 : small && step === 'end' ? 0.88 : 1; // 줄이 물러서는 만큼. 이보다 작으면 뒤집어 이은 나무에서 안족 하나가 오른쪽 끝에 비친다
    const s = w / wide * grow * back;
    const middle = phone ? 1080 : 601;
    const head = phone ? (step === 'end' ? (short ? 214 : 282) : slate ? 214 : short ? 118 : 158) : low ? 134 : small && step === 'end' ? 256 : 214;
    const foot = phone ? (short ? 112 : 134) + (step === 'end' ? 60 : 0) + sb : low ? (w < 560 ? 92 : 74) : 116 + (small ? (step === 'end' ? 84 : 36) : 0);
    const under = (h < 800 ? 245 : 294) + (middle - engine.y(0, wide * 0.1)) * s; // 넓은 화면에서는 맨 위 줄이 글 아래에 놓인다
    const y = play ? (phone ? h * (slate ? 0.58 : 0.565) : low ? h * 0.6 : Math.max(h * 0.55, under)) : (head + h - foot) / 2;
    return [(w - wide * s) * (phone ? 0.5 : back < 1 ? 0 : 0.62), y - middle * s, s];
  }
  function look(at) {
    cam = at;
    engine.put(...cam);
  }

  // ── 줄 ──
  const side = (i, x) => (x > engine.d.bridge[i] ? 1 : 0); // 안족의 오른쪽이 뜯는 자리다
  const gap = (i) => { const x = engine.size[0] * 0.5; const k = Math.min(i, LAST - 1); return engine.y(k + 1, x) - engine.y(k, x); };
  const slip = (i) => Math.min(gap(i) * 0.52, 20 / cam[2]); // 손끝에 걸린 줄은 틈의 절반까지 딸려 오다가 놓인다

  /** 음 n을 울린다. level은 0~1, x는 뜯은 자리(그림 픽셀), when은 몇 초 뒤인지 */
  function ring(n, level, { x = null, when = 0, sway = 0, slide = false } = {}) {
    let at = 0.6;
    if (engine?.d) { // 그림을 못 받은 기기에서는 소리만 낸다
      const i = LAST - n;
      const L = line[i];
      const px = x ?? engine.d.bridge[i] + (engine.size[0] - engine.d.bridge[i]) * 0.42;
      const right = side(i, px);
      const shake = () => {
        const big = gap(i) * (0.1 + 0.29 * level);
        L.a = Math.max(L.a * 0.4, big);
        L.r = right ? 1 : 0.42;
        L.l = right ? 0.2 : 1;
        L.two = L.a * 0.52;
        L.glow = Math.max(L.glow, 0.35 + level * 0.9);
        for (const k of [i - 1, i + 1]) if (line[k]) line[k].a = Math.max(line[k].a, big * 0.07);
      };
      if (when) setTimeout(shake, when * 1000); else shake();
      at = engine.to(px, 0)[0] / view.w;
    }
    host.voice?.pluck(n, level, { x: at, when, sway, slide });
  }

  /** 손끝이 줄을 지난다. 줄마다 걸려서 딸려 오다가 놓일 때 울린다 */
  function strum([x0, y0], [x1, y1], dt) {
    const level = clamp(0.17 + 0.5 * (Math.hypot(finger.vx, finger.vy) / 1000) ** 0.6, 0.17, 0.82);
    const cut = [];
    line.forEach((L, i) => {
      const reach = slip(i);
      const d0 = y0 - engine.y(i, x0);
      const d1 = y1 - engine.y(i, x1);
      if (L.dir) {
        if (d1 * L.dir <= 0) { L.dir = 0; L.d = 0; } else if (Math.abs(d1) > reach) cut.push([i, 0.5]); else {
          L.d = d1;
          L.x = x1;
          if (!side(i, x1) && L.a > 1.2) host.voice?.bend(LAST - i, 130 * Math.abs(d1) / reach);
        }
      } else if (d0 * d1 < 0) {
        if (Math.abs(d1) > reach) cut.push([i, Math.abs(d0) / (Math.abs(d0) + Math.abs(d1))]); else {
          L.dir = Math.sign(d1);
          L.d = d1;
          L.x = x1;
          if (side(i, x1) || L.a < 1.2) { L.a *= 0.25; host.voice?.damp(LAST - i); }
        }
      }
    });
    if (!cut.length) return;
    for (const [i, k] of cut.sort((a, b) => a[1] - b[1])) {
      Object.assign(line[i], { dir: 0, d: 0, user: S.t });
      ring(LAST - i, level * (0.92 + Math.random() * 0.16), { x: x1, when: cut.length > 1 ? k * dt : 0 });
    }
    host.buzz(cut.length > 2 ? 9 : 6);
    if (S.step === 'pick') host.learn();
  }

  /** 손이 움직인 때로 숨을 잰다. 첫 줄에 닿기 전부터 재 두어야 첫 들숨이 온전하다 */
  function heed() {
    if (S.step !== 'pick' && S.step !== 'learn') return;
    const turn = meter.move(finger.y, finger.at);
    if (!turn || S.step === 'pick') return;
    S.rising = turn > 0;
    host.cue(S.rising);
  }

  /** 손끝에 걸려 있던 줄을 놓는다 */
  function release() {
    let any = false;
    line.forEach((L, i) => {
      if (!L.dir) return;
      const level = 0.22 + 0.32 * clamp(Math.abs(L.d) / slip(i));
      Object.assign(L, { dir: 0, d: 0, user: S.t });
      ring(LAST - i, level, { x: L.x });
      any = true;
    });
    if (!any) return;
    host.buzz(7);
    if (S.step === 'pick') host.learn();
  }

  // ── 보이지 않는 손 ── 들숨은 가장 낮은 줄에서 시작해 올라가고, 날숨은 가장 높은 줄에서 시작해 내려온다. 숨이 갈리는 순간이 늘 한 음으로 들린다
  /** 들숨이나 날숨 하나에 뜯을 음을 n개로 짠다. start는 그 숨이 시작하는 때, length는 길이(초) */
  function deal(rising, n, start, length) {
    if (rising) top = topOf(n);
    queue = phrase(rising, n, top).map((p) => ({ ...p, t: start + Math.acos(1 - 2 * clamp(p.at)) / Math.PI * length }));
    sheet = sheet.filter((p) => p.t > start - 3 && p.t < start).concat(queue); // 멈췄다 이으면 같은 숨을 다시 짠다
    const now = new Set(queue.map((p) => p.k));
    if (rising) now.add(top);
    line.forEach((L, i) => { L.use = S.step !== 'lead' || now.has(LAST - i); });
  }
  /** clock은 지금, until까지의 음을 뜯는다. 방금 손님이 뜯은 줄은 겹쳐 울리지 않는다 */
  function play(clock, until) {
    const led = S.step === 'lead';
    while (queue.length && queue[0].t <= until) {
      const p = queue.shift();
      const when = p.t - clock;
      if (when < -0.35 || S.t - line[LAST - p.k].user < 0.7) continue;
      ring(p.k, loud * p.level, { when: Math.max(0, when), sway: led ? p.sway : 0, slide: led && p.slide });
    }
  }

  const pad = () => ({ lead: 1, learn: 0.6, end: Math.max(0, 1 - (S.t - S.since) / 9) }[S.step] ?? 0.2);

  return {
    async open(canvas, art) {
      engine = new Strings(canvas);
      await Promise.all([engine.build(), engine.load(ART, art)]);
    },
    load: (art) => engine.load(ART, art),
    fit() {
      engine.resize(view.w, view.h, view.dpr);
      look(place(S.step));
    },
    settle() {},
    tint(id) { tone.grade = [...TUNE[id].grade]; tone.light = TUNE[id].light; },

    // ── 손에서 숨 읽기 ── 쓸어 올리는 동안이 들숨, 쓸어 내리는 동안이 날숨이다
    begin() {
      queue = [];
      line.forEach((L) => { L.use = true; });
      S.rising = meter.dir >= 0;
      host.cue(S.rising);
    },
    read: () => meter.read(),
    wait: () => (S.rising ? 0.3 : 1),
    lead() { queue = sheet = []; },
    learn() {
      let want = S.breath * 0.6;
      let tau = 1;
      if (finger.down && finger.seen > 1) {
        if (Math.hypot(finger.vx, finger.vy) > 14) S.going = S.t;
        const low = engine.to(0, engine.y(LAST, 0))[1];
        const high = engine.to(0, engine.y(0, 0))[1];
        want = clamp((low - finger.y) / (low - high));
        tau = 0.16;
      }
      const { n } = meter.read();
      if (n >= 2 || S.t - S.going > (n ? 3 : 4.6)) host.lead();
      return [want, tau];
    },
    down() {
      if (S.step === 'pick') meter = new Meter();
      heed();
      point = engine.at(finger.x, finger.y);
      const [x, y] = point;
      const i = line.findIndex((_, k) => Math.abs(y - engine.y(k, x)) < 8 / cam[2]);
      if (i < 0) return;
      const d = y - engine.y(i, x);
      Object.assign(line[i], { dir: Math.sign(d) || 1, d, x, a: line[i].a * 0.3 });
      host.voice?.damp(LAST - i);
      host.buzz(5);
    },
    move(fresh, dt) {
      const from = point;
      point = engine.at(finger.x, finger.y);
      if (!finger.down) return;
      heed();
      if (!fresh) strum(from, point, Math.min(0.05, dt));
    },
    up(cancelled) {
      meter.lift(finger.at);
      if (cancelled) { for (const L of line) { L.dir = 0; L.d = 0; } return null; }
      return line.some((L) => L.dir) ? release : null; // 소리가 열린 뒤에 놓는다
    },

    // ── 소리 ──
    turn(b, when, far) {
      loud = mix(0.36, 0.24, far);
      deal(b.rising, Math.round(mix(12, 4, smooth((far - 0.06) / 0.8))), b.at, b.length);
    },
    play,
    /** 멈췄다 이어 간다. clock부터 다음에 숨이 갈리는 end까지 남은 음을 되찾는다 */
    resume(clock, end) { queue = sheet.filter((p) => p.t > clock && p.t < end); },
    hum({ amount }, when) { host.voice?.breath({ amount, pad: pad() }, when); },
    ring() { [0, 3, 5, 8].forEach((k, j) => ring(k, 0.22, { when: j * 0.16 })); },
    bell() { ring(0, 0.34, { sway: 40 }); },

    step(dt) {
      const since = S.t - S.since;
      dim = mix(dim, { pick: 0.2, learn: 0.26, lead: mix(0.17, 0.1, calm), end: 0.13 }[S.step], near(dt, 0.8));
      calm = S.step === 'lead' ? S.far : mix(calm, S.step === 'end' ? 1 : 0, near(dt, 1));
      if (S.step === 'pick' && since > 0.9 && !(finger.down && finger.seen > 1)) {
        // 고르는 화면에서는 보이지 않는 손이 숨을 따라 줄을 뜯어 보인다
        const [period, share] = host.idle;
        const key = `${S.round}${S.rising}`;
        loud = 0.2;
        if (turned !== key) {
          turned = key;
          deal(S.rising, 7, S.since + (S.round + (S.rising ? 0 : share)) * period, period * (S.rising ? share : 1 - share));
        }
        play(S.t, S.t);
      }
      line.forEach((L, i) => {
        L.a *= Math.exp(-dt / mix(0.62, 1.35, i / LAST));
        if (L.a < 0.12) L.a = 0;
        L.two *= Math.exp(-dt / 0.42);
        L.glow *= Math.exp(-dt / 0.85);
        L.on = mix(L.on, S.step !== 'lead' || L.use || S.t - L.user < 2 ? 1 : 0, near(dt, 1.1));
      });
      lit = mix(lit, finger.over && finger.seen > 1 ? (finger.down ? 1 : 0.35) : 0, near(dt, 0.12));
    },

    draw(time, dt) {
      const { t } = S;
      const { w, h, phone } = view;
      const L = engine.look;
      const { bridge } = engine.d;
      const m = near(dt, host.dawn ? 1.1 : 0.6);
      tone.light = mix(tone.light, TUNE[host.scene].light, m);
      tone.grade = tone.grade.map((v, i) => mix(v, TUNE[host.scene].grade[i], m));
      const z = host.still ? 1 : near(dt, 0.9);
      const to = place(S.step);
      look(cam.map((v, i) => mix(v, to[i], z)));

      // 빛은 안족이 늘어선 비스듬한 길을 따라 오르내린다
      const f = (1 - S.breath) * LAST;
      const i0 = Math.min(LAST - 1, Math.floor(f));
      const k = f - i0;
      const x = mix(bridge[i0], bridge[i0 + 1], k);
      L.lamp = [x + engine.size[0] * 0.06, mix(engine.y(i0, x), engine.y(i0 + 1, x), k), phone ? 330 : 400, (0.95 - 0.25 * calm) * smooth(S.rise)];
      L.tip = [...point, phone ? 110 : 120, lit * 0.85];
      L.grade = tone.grade;
      L.light = tone.light * smooth(S.rise) * (S.step === 'end' ? 0.9 : 1);
      L.dim = dim;
      // 창밖의 가지는 숨이 깊을수록 크게 흔들리고, 들이쉬면 창빛이 차오른다
      const g = host.still ? 0 : (0.45 + 0.55 * S.breath) * (phone ? 9 : 11);
      L.wind = [g * (Math.sin(t * 0.47) * 0.7 + Math.sin(t * 1.13 + 1.4) * 0.3), g * 0.62 * (Math.sin(t * 0.39 + 2) * 0.7 + Math.sin(t * 0.97) * 0.3)];
      L.sun = mix(0.05, 0.75, S.breath) * (1 - 0.5 * calm);
      L.quiet = phone ? [h < 740 ? 128 : 172, S.step === 'pick' ? 140 : 96, 9999, 0.46] : [h < 560 ? 110 : S.step === 'pick' ? 200 : 240, 110, w * 0.46, 0.52];
      line.forEach((v, i) => {
        const beat = v.a * (0.93 + 0.07 * Math.sin(t * 21 + v.seed));
        engine.vib.set([beat * v.r * 1.3, beat * v.l, v.two, v.on], i * 4);
        engine.hold[i * 4] = v.x;
        engine.hold[i * 4 + 1] = v.dir ? v.d : 0;
        engine.body[i * 4 + 2] = v.glow;
      });
      host.voice?.rub(finger.down ? Math.hypot(finger.vx, finger.vy) : 0);
      engine.render(time);
    },

    destroy() { engine?.destroy(); engine = null; },
  };
}

export const strings = {
  id: 'strings',
  label: '검은 옻칠 위에 놓인 가야금의 열두 줄. 손끝으로 쓸어 소리를 낼 수 있습니다',
  picking: '조율과 길이 고르기',
  begin: '줄을 뜯지 않고 숨 시작하기',
  words: {
    pick: ['줄을 하나 튕겨 보세요', '튕기면 숨 고르기가 시작됩니다'],
    inn: '들이쉬며|쓸어 올려요',
    out: '내쉬며|쓸어 내려요',
    follow: ['빛을 따라 쉬어 보세요', '소리 사이가 조금씩 넓어집니다'],
    grow: '음을 하나씩 덜어 내며 늘려 볼게요',
    eyes: '올라가면 들이쉬고 내려오면 내쉽니다',
    done: '열두 줄이 고요해졌어요',
    half: '여기까지 쉬었습니다',
  },
  idle: { pick: [6.6, 0.46, 1], end: [9.5, 0.46, 1], tau: 0.12, flow: 1 },
  chase: [0.2, 0.05],
  type: { thin: 420 },
  ear: { waves: 1.5, rate: 3.2 },
  sharp: { phone: 2.6, wide: 2 },
  coast: 0.05,
  rise: 2.6,
  patience: 2, // 줄을 하나 튕긴 손님이 쓸어 보기까지 더 기다리는 초
  swatches: false,
  text: () => null,
  edge: () => '#000000',
  prepare: (scene) => prepare(TUNE[scene].notes),
  shaders: SHADERS,
  warm,
  voice: (ac, out) => new StringSound(ac, out),
  dress: (voice, scene) => voice.setNotes(TUNE[scene].notes),
  make,
};
