// 가야금 소리 한 벌. 뜯은 음, 손끝이 줄을 스치는 소리, 숨이 차면 열리는 옅은 울림.
import { Parts, baked, seeded } from './parts.mjs';
import { pluckWave } from './pluck.mjs';

const RATE = 32000;
const KEEP = 48; // 조율 두 벌. 넷을 다 쥐고 있으면 휴대폰의 자리를 많이 먹는다
const kept = new Map(); // 지어 둔 음. 뒤에 있는 것이 요즘 쓴 것이다

// 같은 줄도 뜯는 자리가 조금만 달라지면 소리가 달라진다. 줄마다 둘씩 지어 번갈아 쓴다
const keyOf = (f, turn) => f.toFixed(2) + turn;
const recipe = (f, i, turn) => [RATE, f, { secs: 5.2 - i * 0.16, seed: 11 + i * 7 + turn * 101, kind: { spot: turn ? 0.142 : 0.108 } }];

function put(key, b) {
  kept.delete(key);
  kept.set(key, b);
  while (kept.size > KEEP) kept.delete(kept.keys().next().value);
  return b;
}
function keep(key, wave) {
  const b = new AudioBuffer({ length: wave.length, sampleRate: RATE });
  b.copyToChannel(wave, 0);
  return put(key, b);
}

// 음 하나를 짓는 데 몇십 분의 1초가 걸린다. 화면이 멈칫하지 않게 다른 일꾼에게 맡기고, 못 맡기는 기기에서는 틈틈이 짓는다
let asked = new Map(); // 짓고 있는 음
let helper = null;
let alone = false; // 일꾼을 부를 수 없는 기기
const done = (key, wave) => { asked.delete(key); if (!kept.has(key)) keep(key, wave); };
function dismiss() {
  helper?.terminate();
  helper = null;
}
function build() {
  const jobs = [...asked];
  if (!alone) {
    try {
      helper = new Worker(new URL('./pluck-worker.mjs', import.meta.url), { type: 'module' });
      helper.onmessage = ({ data: { key, wave } }) => { done(key, wave); if (!asked.size) dismiss(); };
      helper.onerror = () => { alone = true; dismiss(); build(); };
      for (const [key, job] of jobs) helper.postMessage({ key, job });
      return;
    } catch (_) { alone = true; }
  }
  jobs.forEach(([key, job], n) => setTimeout(() => { if (asked.get(key) === job) done(key, pluckWave(...job)); }, 30 + n * 70));
}

/** 조율 하나의 음을 미리 짓는다. 다른 조율로 넘어갔거나 다 지어 둔 조율로 돌아왔으면 앞에 짓던 것은 그만둔다 */
export function prepare(notes) {
  const jobs = new Map();
  for (const turn of [0, 1]) {
    notes.forEach((f, i) => {
      const key = keyOf(f, turn);
      if (kept.has(key)) put(key, kept.get(key)); else jobs.set(key, asked.get(key) ?? recipe(f, i, turn));
    });
  }
  if (jobs.size && [...jobs.keys()].every((key) => asked.has(key))) return; // 이미 짓고 있다
  dismiss();
  asked = jobs;
  if (jobs.size) build();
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
    this.turn = [];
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
  }

  setNotes(notes) {
    const first = !this.notes;
    this.notes = notes;
    prepare(notes);
    const base = [notes[1] / (notes[1] > 160 ? 2 : 1), notes[3], notes[5]];
    this.tones.forEach((pair, i) => { for (const o of pair) { if (first) o.frequency.value = base[i]; else o.frequency.setTargetAtTime(base[i], this.now, 0.5); } });
  }

  buffer(i) {
    const turn = this.turn[i] = this.turn[i] ? 0 : 1;
    const f = this.notes[i];
    // 아직 짓는 중이면 다른 자리에서 뜯은 같은 음을 쓰고, 그것도 없으면 지금 짓는다
    return kept.get(keyOf(f, turn)) || kept.get(keyOf(f, 1 - turn)) || keep(keyOf(f, turn), pluckWave(...recipe(f, i, turn)));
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
    const top = (2600 + 8200 * level) * (0.86 + 0.28 * Math.random());
    const off = 1 + (Math.random() - 0.5) * 0.0036;
    s.buffer = this.buffer(i);
    lp.frequency.setValueAtTime(top, t);
    lp.frequency.setTargetAtTime(top * 0.7, t + 0.05, 0.5);
    // 세게 당긴 줄은 놓이는 순간 음이 살짝 높다가 제자리로 내려앉는다
    s.playbackRate.setValueAtTime(off * (1.006 + 0.02 * level), t);
    s.playbackRate.setTargetAtTime(off, t + 0.004, 0.085);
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
