// 가야금 소리 한 벌. 뜯은 음, 손끝이 줄을 스치는 소리, 숨이 차면 열리는 옅은 울림.
// 뜯은 음은 국립국악원의 산조가야금 녹음이다(국악기 디지털 음원, 공공누리 제1유형). 열두 줄을 여리게, 보통으로, 세게 뜯은 서른여섯 음이 한 파일에 이어져 있다.
import { Parts, baked, seeded } from './parts.mjs';
import { pluckWave } from './pluck.mjs';
import { decode, once } from './take.mjs';

const RATE = 32000;
const OPEN = [98, 130.81, 146.83, 196, 220, 261.63, 293.66, 329.63, 392, 440, 523.25, 587.33]; // 녹음한 열두 줄의 음
const LONG = [ // 음마다의 길이(초). 여리게, 보통으로, 세게
  [3.52, 4.44, 3.21, 3.76, 2.47, 2.62, 2.2, 2.02, 2.13, 1.89, 1.05, 1.38],
  [3.33, 3.32, 3.82, 3.65, 2.84, 2.8, 2.96, 2.14, 1.89, 1.95, 1.05, 1.11],
  [2.76, 3.16, 3.47, 3.75, 3.08, 2.52, 2.77, 1.88, 1.97, 1.75, 0.86, 1.33],
];
const REST = 0.12; // 음 앞마다 둔 빈 자리(초)
const FIRST = 0.12216; // 첫 음이 처음으로 커지는 때(초)
const WHOLE = LONG.flat().reduce((a, secs) => a + secs + REST, -REST); // 첫 음에서 마지막 음까지(초)

const hold = (wave) => {
  const b = new AudioBuffer({ length: wave.length, sampleRate: RATE });
  b.copyToChannel(wave, 0);
  return b;
};
/** 이어진 녹음을 음마다 떼어 낸다. 푸는 기기마다 맨 앞에 붙는 빈 자리가 달라서 첫 음이 커지는 곳을 찾아 자리를 맞춘다 */
async function part(url) {
  const x = (await decode(url, 1, RATE)).getChannelData(0);
  const up = x.findIndex((v) => Math.abs(v) > 0.1);
  let from = Math.max(0, up - Math.round((FIRST - REST) * RATE));
  if (up < 0 || x.length < from + WHOLE * RATE) throw new Error('소리가 비었거나 잘렸습니다');
  return LONG.map((row) => row.map((secs) => {
    const n = Math.round(secs * RATE);
    const b = hold(x.subarray(from, from + n));
    from += n + Math.round(REST * RATE);
    return b;
  }));
}
const takes = once(new URL('../assets/strings/plucks.mp3', import.meta.url), part);

// 녹음이 오기 전에 손이 먼저 닿으면 셈으로 지은 소리가 대답한다. 음 하나를 짓는 데 몇십 분의 1초가 걸려서 화면이 멈칫하지 않게 다른 일꾼에게 맡긴다
const spare = [];
let helper = null;
let built = false; // 한 번만 짓는다
const recipe = (i) => [RATE, OPEN[i], { secs: 5.2 - i * 0.16, seed: 11 + i * 7 }];
function dismiss() {
  helper?.terminate();
  helper = null;
}
/** 일꾼을 못 부르는 기기에서는 틈틈이 하나씩 짓는다 */
function alone() {
  dismiss();
  OPEN.forEach((_, i) => setTimeout(() => { if (!takes.got) spare[i] ||= hold(pluckWave(...recipe(i))); }, 30 + i * 70));
}
function build() {
  if (built) return;
  built = true;
  try {
    helper = new Worker(new URL('./pluck-worker.mjs', import.meta.url), { type: 'module' });
    helper.onmessage = ({ data: { i, wave } }) => { spare[i] ||= hold(wave); if (i === OPEN.length - 1) dismiss(); };
    helper.onerror = alone;
    OPEN.forEach((_, i) => helper.postMessage({ i, job: recipe(i) }));
  } catch (_) { alone(); }
}

/** 녹음을 받는다. 오기 전까지 쓸 소리도 함께 짓다가, 녹음이 오면 그만둔다 */
export function prepare() {
  const asked = takes();
  if (!takes.got) build();
  return asked.then(() => { dismiss(); spare.length = 0; });
}

/** 마루가 있는 조용한 방 */
const echo = (ac) => baked(ac, '마루', 3.4, (d, sr, c) => {
  const r = seeded(41 + c * 23);
  let lp = 0;
  for (let i = 0; i < d.length; i += 1) {
    const t = i / sr;
    lp += ((r() * 2 - 1) - lp) * (0.1 + 0.5 * Math.exp(-t * 2.2));
    d[i] = lp * Math.exp(-t * 6.9 / 1.9) * Math.min(1, t / 0.02) * 0.8;
  }
  for (const [t, a] of [[0.013, 0.32], [0.021, 0.24], [0.034, 0.2], [0.049, 0.14]]) d[Math.round((t + c * 0.0031) * sr)] += a;
});
/** 손끝이 줄 위를 스치는 소리의 바탕 */
const hissOf = (ac) => baked(ac, '스침', 3, (d) => {
  const r = seeded(9);
  let b1 = 0;
  for (let i = 0; i < d.length; i += 1) { const w = r() * 2 - 1; b1 = 0.93 * b1 + w * 0.09; d[i] = b1 + w * 0.05; }
}, 1);
/** 방에 들기 전에 울림과 스침을 셈해 둔다 */
export const warm = (ac) => { echo(ac); hissOf(ac); };

export class StringSound extends Parts {
  constructor(ac, out) {
    super(ac, out, 1.25);
    this.live = [];
    this.room = this.space(echo(ac), 0.42);
    this.dry = this.gain(1);
    this.dry.connect(this.out);

    // 손끝이 줄 위를 스치는 소리
    this.rubF = this.band(1500, 0.8);
    this.rubV = this.gain(0);
    const rubWet = this.gain(0.3);
    this.loop(hissOf(ac), this.rubF.input);
    this.rubF.output.connect(this.rubV);
    this.rubV.connect(this.dry);
    this.rubV.connect(rubWet);
    rubWet.connect(this.room);

    // 통이 품고 있는 옅은 울림
    this.lp = this.filter('lowpass', 320, 0.4);
    this.pad = this.gain(0);
    const padWet = this.gain(0.8);
    this.lp.connect(this.pad);
    this.pad.connect(this.out);
    this.pad.connect(padWet);
    padWet.connect(this.room);
    this.tones = [0.22, 0.14, 0.07].map((level, i) => {
      const v = this.gain(level);
      v.connect(this.lp);
      return [this.tone(i ? 'sine' : 'triangle', v), this.tone('sine', v, 6 + i * 2)];
    });
    this.led.push(this.pad.gain, this.lp.frequency);
    this.ready = prepare();
  }

  setNotes(notes) {
    const first = !this.notes;
    this.notes = notes;
    const base = [notes[1] / (notes[1] > 160 ? 2 : 1), notes[3], notes[5]];
    this.tones.forEach((pair, i) => { for (const o of pair) { if (first) o.frequency.value = base[i]; else o.frequency.setTargetAtTime(base[i], this.now, 0.5); } });
  }

  /** 세기에 맞는 녹음. 고르는 세기를 조금씩 흔들어서 같은 줄을 되풀이해 뜯어도 똑같이 들리지 않는다 */
  clip(i, level) {
    const got = takes.got;
    if (!got) return spare[i] ||= hold(pluckWave(...recipe(i)));
    const force = level * (0.88 + 0.24 * Math.random());
    return got[force < 0.27 ? 0 : force < 0.68 ? 1 : 2][i];
  }

  /**
   * 줄 하나를 뜯는다. i는 낮은 음부터 0~11, level은 세기, x는 화면 왼쪽(0)에서 오른쪽(1), when은 몇 초 뒤인지,
   * sway는 뒤에 얹는 농현(음을 살짝 흔드는 것), slide는 한 번 꾹 눌렀다 놓는 전성
   */
  pluck(i, level = 0.4, { x = 0.5, when = 0, sway = 0, slide = false } = {}) {
    const { ac } = this;
    const t = this.now + when;
    const old = this.live[i];
    if (old && old.at <= t) {
      old.v.gain.cancelScheduledValues(t);
      old.v.gain.setTargetAtTime(0, t, 0.018);
      try { old.s.stop(t + 0.2); } catch (_) { /* 이미 끝난 음 */ }
    }
    const s = ac.createBufferSource();
    const lp = this.filter('lowpass', 8000, 0.5);
    const v = this.gain(level ** 1.25 * (1.12 - i * 0.022));
    const p = this.pan(Math.max(-0.7, Math.min(0.7, (x - 0.5) * 0.8 + (i - 5.5) * 0.035)));
    const wet = this.gain(0.46);
    const top = (2100 + 4200 * level) * (0.86 + 0.28 * Math.random());
    const off = 1 + (Math.random() - 0.5) * 0.0036;
    s.buffer = this.clip(i, level);
    s.playbackRate.value = off * this.notes[i] / OPEN[i];
    lp.frequency.setValueAtTime(top, t);
    lp.frequency.setTargetAtTime(top * 0.7, t + 0.05, 0.5);
    // 왼손으로 줄을 누르면 음이 올라가기만 한다. 그래서 떠는 소리는 제 음에서 위로 물결친다
    if (sway && s.detune) {
      const o = ac.createOscillator();
      const deep = ac.createGain();
      o.frequency.setValueAtTime(4.4, t);
      o.frequency.linearRampToValueAtTime(5.6, t + 2.4);
      deep.gain.setValueAtTime(0, t + 0.28);
      deep.gain.linearRampToValueAtTime(sway / 2, t + 0.8);
      deep.gain.linearRampToValueAtTime(sway * 0.35, t + 2);
      deep.gain.linearRampToValueAtTime(0, t + 3.4);
      s.detune.setValueAtTime(0, t + 0.28);
      s.detune.linearRampToValueAtTime(sway / 2, t + 0.8);
      s.detune.linearRampToValueAtTime(0, t + 3.4);
      o.connect(deep);
      deep.connect(s.detune);
      o.start(t);
      o.stop(t + 3.6);
    } else if (slide && s.detune) {
      s.detune.setValueAtTime(0, t + 0.16);
      s.detune.linearRampToValueAtTime(150, t + 0.27);
      s.detune.setTargetAtTime(0, t + 0.3, 0.05);
    }
    s.connect(lp);
    lp.connect(v);
    v.connect(p);
    p.connect(this.dry);
    p.connect(wet);
    wet.connect(this.room);
    this.book(s, t);
    this.live[i] = { s, v, at: t };
  }

  /** 거둔 음은 잊는다. 기억해 두면 같은 줄을 다시 뜯을 때 거둔 음의 끝을 늦춰 되살리고, 둘이 겹쳐 울린다 */
  flush() {
    const t = super.flush();
    this.live = this.live.map((o) => (o?.at > t ? null : o));
    return t;
  }

  /** 떨리는 줄에 손이 닿으면 소리가 잠긴다 */
  damp(i) { this.live[i]?.v.gain.setTargetAtTime(0, this.now, 0.05); }

  /** 걸린 줄을 끌면 음이 휜다(반음 안쪽) */
  bend(i, cents) { this.live[i]?.s.detune?.setTargetAtTime(cents, this.now, 0.03); }

  rub(speed) {
    this.rubV.gain.setTargetAtTime(Math.min(1, speed / 700) ** 0.8 * 0.05, this.now, 0.04);
    this.rubF.to(1100 + Math.min(1800, speed * 1.6), this.now, 0.06);
  }

  breath({ amount, pad = 1 }, when = 0) {
    const t = this.now + when;
    this.pad.gain.setTargetAtTime(pad * (0.01 + 0.055 * amount), t, 0.18);
    this.lp.frequency.setTargetAtTime(240 + 900 * amount ** 1.5, t, 0.18);
  }
}
