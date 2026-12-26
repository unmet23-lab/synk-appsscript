// 창가의 커튼(눈으로). 누르고 있는 동안 들이쉬면 바람이 들어와 천이 부풀고, 떼면서 내쉬면 천이 창으로 천천히 물러난다.
import { clamp, mix, near, smooth } from '../room/math.mjs';
import { readBreaths } from '../core/course.mjs';
import { WindSound, prepare, warm } from '../sound/wind.mjs';
import { pause } from './gl.mjs';
import { Cloth, SHADERS } from './cloth.mjs';

const ART = new URL('../assets/curtain/', import.meta.url).href;

// 네 장면은 창밖의 네 때다. bright는 천에 드는 빛, ink는 그림자의 빛깔, sun은 해가 오는 쪽, sharp는 그림자의 흐린 정도, bell은 숨이 갈릴 때의 맑은 소리, edge는 화면 위아래 끝에 닿는 천의 색이다
const TIME = {
  reset: { bright: [0.825, 0.862, 0.9], dim: [0.76, 0.81, 0.87], lamp: [1.13, 1.12, 1.1], ink: [0.6, 0.66, 0.72], sun: [0.3, -0.42, 0.86], sharp: 0.62, shade: 0.85, bell: 587.33, text: '14,31,44', edge: '#b0c5dd' },
  focus: { bright: [0.925, 0.928, 0.935], dim: [0.8, 0.825, 0.865], lamp: [1.055, 1.045, 1.025], ink: [0.44, 0.47, 0.52], sun: [0.44, -0.34, 0.83], sharp: 0.06, shade: 1, bell: 659.26, text: '20,23,29', edge: '#cdd5e2' },
  recover: { bright: [0.905, 0.858, 0.822], dim: [0.755, 0.728, 0.745], lamp: [1.13, 1.035, 0.93], ink: [0.52, 0.5, 0.52], sun: [0.66, -0.14, 0.74], sharp: 0.3, shade: 1.15, bell: 523.25, text: '33,18,11', edge: '#c3b1ae' },
  sleep: { bright: [0.15, 0.172, 0.212], dim: [0.62, 0.64, 0.7], lamp: [1.95, 1.98, 2], ink: [0.34, 0.37, 0.44], sun: [0.5, -0.42, 0.76], sharp: 0.22, shade: 1.25, bell: 440, edge: '#1a1f2a' },
};
const COLORS = ['bright', 'ink', 'sun', 'dim', 'lamp'];

function make(host) {
  const { S, finger, view } = host;
  const tone = { haze: 0 };
  let engine = null;
  let holds = []; // 누른 때와 뗀 때로 잰 숨
  let level = 0;
  let press = 0;

  const reading = () => readBreaths(holds);
  const bell = (rising, size, when) => host.voice?.chime(TIME[host.scene].bell * (rising ? 0.75 : 1), size, when);

  return {
    async open(canvas, art) {
      engine = new Cloth(canvas);
      await Promise.all([engine.build(), engine.load(ART, art)]);
    },
    load: (art) => engine.load(ART, art),
    fit() { engine.resize(view.w, view.h, view.dpr); },

    /** 처음 보이기 전에 천을 몇 초 흔들어 자리를 잡아 둔다. 열 걸음마다 쉬어 간다 */
    async settle() {
      for (let i = 0; i < 90; i += 1) {
        if (i % 10 === 9) await pause();
        engine?.step(0.03, i * 0.03 - 2.7, { swell: 0.1, gust: 0.4 });
      }
    },

    /** 이 장면의 빛으로 곧바로 맞춘다 */
    tint(id) {
      for (const key of COLORS) tone[key] = [...TIME[id][key]];
      tone.sharp = TIME[id].sharp;
      tone.shade = TIME[id].shade;
    },

    /** 그 때의 빛을 천에 실제로 비춰 본 작은 그림 */
    swatch(id, w, h, k) {
      engine.corner(w, h, k);
      engine.fold = 62;
      const s = 0.2;
      engine.place = view.phone ? [-330 * s, -470 * s, s] : [-900 * s, -190 * s, s];
      const { sharp, shade, sun, bright, ink, dim, lamp } = TIME[id];
      Object.assign(engine.look, { swell: 0.3, wind: 0, sharp, shade, sun, bright, ink, dim, lamp });
      engine.render(0);
    },

    // ── 손에서 숨 읽기 ── 누르고 있는 동안이 들숨, 떼고 있는 동안이 날숨이다
    begin() { holds = []; },
    read: () => reading(),
    wait: () => (finger.down ? 0 : 0.5),
    learn(dt) {
      S.rising = finger.down;
      S.flow = mix(S.flow, finger.down ? 1 - S.breath * 0.5 : clamp(S.breath * 1.6), near(dt, 0.25));
      if (!finger.down && S.t - S.going > (holds.length > 1 ? 4.5 : 6)) host.lead();
      return finger.down ? [1, 0.95] : [0, 1.25];
    },
    down() {
      host.voice?.touch();
      host.buzz(12);
      if (S.step === 'pick') host.learn();
      if (S.step !== 'learn') return;
      const last = holds.at(-1);
      if (last && !last.out) last.out = finger.at - last.off; // 그림이 아니라 손이 움직인 때로 재야 느린 기기에서도 맞는다
      holds.push({ on: finger.at });
      S.going = S.t;
      host.cue(true);
      if (reading().n >= 2) host.lead();
    },
    up() {
      host.buzz([8, 60, 8]);
      if (S.step !== 'learn') return;
      const last = holds.at(-1);
      S.going = S.t;
      if (last && finger.at - last.on < 0.5) {
        holds.pop();
        if (holds.length) holds.at(-1).out = 0;
        host.say('꾹 누르고 들이쉬어 보세요', '천이 다 부풀면 손을 떼고 내쉽니다');
        return;
      }
      if (last) { last.off = finger.at; last.inn = finger.at - last.on; }
      host.cue(false, holds.length < 2 ? '숨이 다 나가면 다시 눌러 주세요' : '');
    },

    // ── 소리 ──
    turn(b, when) { if (when > -0.35) bell(b.rising, b.rising ? 0.022 : 0.045, Math.max(0, when)); },
    hum({ rising, amount, flow }, when) { host.voice?.breath({ rising, amount, flow, level: when ? 1 : level }, when); },
    ring() { bell(false, 0.055, 0); },
    bell() { bell(false, 0.09, 0); bell(true, 0.07, 1.1); },

    swell(dt) {
      const want = { pick: 0.5, end: Math.max(0.12, 0.7 - (S.t - S.since) / 12) }[S.step] ?? (host.paused ? 0 : 1);
      level = mix(level, want, near(dt, 0.6));
    },
    step(dt) { press = mix(press, finger.down ? 1 : 0, near(dt, finger.down ? 0.06 : 0.1)); },

    draw(dt) {
      const L = engine.look;
      const to = TIME[host.scene];
      const m = near(dt, host.dawn ? 1.1 : 0.55);
      for (const key of COLORS) tone[key] = tone[key].map((v, i) => mix(v, to[key][i], m));
      tone.sharp = mix(tone.sharp, to.sharp, m);
      tone.shade = mix(tone.shade, to.shade, m);
      tone.haze = mix(tone.haze, S.step === 'end' ? 1 : 0, near(dt, 0.9));
      const { still } = host;
      const { w, h, phone } = view;
      engine.step(Math.min(0.034, dt), S.air, {
        swell: S.seen,
        gust: still ? 0.1 : 0.34 + 0.55 * S.flow,
        tips: press > 0.01 ? [[finger.x, finger.y, press, finger.vx, finger.vy]] : [],
      });
      Object.assign(L, {
        swell: S.seen,
        wind: still ? 0.1 : 0.3 + 0.75 * S.flow,
        sharp: tone.sharp, shade: tone.shade, sun: tone.sun, ink: tone.ink, dim: tone.dim, lamp: tone.lamp, haze: tone.haze,
        bright: tone.bright.map((v) => v * smooth(S.rise)),
        poke: [finger.x, finger.y, press, 58 * Math.min(1.5, Math.min(w, h) / 390) ** 0.5],
        // 글이 놓이는 자리는 그늘과 주름을 옅게 둔다
        quiet: phone ? (S.step === 'pick' ? [170, 190, 9999] : [185, 100, 9999])
          : S.step === 'pick' ? [300, 290, w * 0.48] : [330, S.step === 'end' ? 330 : 130, w * 0.48],
      });
      host.voice?.rub(finger.down ? Math.hypot(finger.vx, finger.vy) : 0, finger.x / w);
      engine.render(S.air);
    },

    destroy() { engine?.destroy(); engine = null; },
  };
}

export const curtain = {
  id: 'curtain',
  label: '창가에 걸린 얇은 흰 커튼과 나뭇잎 그림자. 누르고 있으면 바람이 들어와 부풉니다',
  picking: '창밖의 때와 길이 고르기',
  begin: '누르지 않고 숨 시작하기',
  words: {
    pick: ['커튼이 숨을 쉬고 있어요', '들이쉬며 천을 지그시 누르고, 내쉬며 손을 떼세요'],
    inn: '들이쉬며|지그시 눌러요',
    out: '내쉬며|손을 떼요',
    follow: ['천을 따라 쉬어 보세요', '바람이 조금씩 길어집니다'],
    grow: '바람과 함께 조금씩 늘려 볼게요',
    eyes: '맑은 소리가 나면 천천히 내쉬세요',
    done: '바람이 잦아들었어요',
    half: '여기까지 쉬었습니다',
  },
  // 고르는 화면과 끝 화면에서 혼자 쉬는 숨: 주기(초), 들숨의 몫, 크기
  idle: { pick: [6.4, 0.45, 0.8], end: [10, 0.45, 0.5], tau: 0.15, flow: 1 },
  chase: [0.2, 0.05], // 이끌기 시작한 순간과 그 뒤에 숨을 따라가는 빠르기
  type: { thin: 460, wave: { thin: 340, thick: 680, low: 0.84 } },
  ear: { waves: 1.5, rate: 0.55 },
  sharp: { phone: 2.6, wide: 2 },
  coast: 0.08,
  rise: 1.8,
  patience: 0,
  swatches: true,
  /** 밝은 천 위의 글은 그 장면의 짙은 빛깔이고, 밤에는 희다 */
  text: (scene) => TIME[scene].text || null,
  /** 주소창과 상태 줄에 칠할 색. 천이 화면 끝에서 끊기지 않고 이어져 보인다 */
  edge: (scene) => TIME[scene].edge,
  prepare,
  shaders: SHADERS,
  warm,
  voice: (ac, out) => new WindSound(ac, out),
  make,
};
