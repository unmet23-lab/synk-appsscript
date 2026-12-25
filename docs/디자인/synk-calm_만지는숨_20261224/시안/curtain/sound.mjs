// 창가의 소리. 나무를 지나온 바람 한 녹음을 셋으로 나눠 쓴다: 방으로 밀려드는 낮은 숨, 천을 지나는 바람, 멀리서 잎이 스치는 소리.
// 숨이 갈릴 때는 유리잔처럼 맑게 번지는 한 음이 울린다.
import { take } from '../lib/take.mjs';
const rnd = (seed) => { let s = seed; return () => { s = (s * 48271) % 2147483647; return s / 2147483647; }; };
let kept = null; export const prepare = () => { kept ||= take(new URL('./art/wind.mp3', import.meta.url)); return kept; };
export class Sound {
  constructor(ctx) { const A = window.AudioContext || window.webkitAudioContext; this.ac = ctx || new A({ latencyHint: 'interactive' }); this.build(); }
  build() {
    const ac = this.ac, sr = ac.sampleRate; const g = (v) => { const n = ac.createGain(); n.gain.value = v; return n; }; const bq = (type, f, q = .5) => { const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; }; const pan = (v) => { if (!ac.createStereoPanner) return g(1); const p = ac.createStereoPanner(); p.pan.value = v; return p; };
    this.out = g(1); const lim = ac.createDynamicsCompressor(); lim.threshold.value = -10; lim.ratio.value = 3; lim.attack.value = .03; lim.release.value = .4; this.out.connect(lim); lim.connect(ac.destination); if (ac.createAnalyser) { this.tap = ac.createAnalyser(); this.tap.fftSize = 2048; lim.connect(this.tap); }
    const len = Math.round(sr * 3), ir = ac.createBuffer(2, len, sr); for (let c = 0; c < 2; c += 1) { const d = ir.getChannelData(c), r = rnd(51 + c * 19); let lp = 0; for (let i = 0; i < len; i += 1) { const t = i / sr; lp += ((r() * 2 - 1) - lp) * (.08 + .34 * Math.exp(-t * 2.4)); d[i] = lp * Math.exp(-t * 6.9 / 2.8) * Math.min(1, t / .03); } } this.room = ac.createConvolver(); this.room.buffer = ir; const wet = g(.8); this.room.connect(wet); wet.connect(this.out);
    this.lowF = bq('lowpass', 520); this.low = g(0); this.wind = g(.52); this.wind.connect(this.out); this.lowF.connect(this.low); this.low.connect(this.wind);
    this.airF = bq('lowpass', 1200); this.air = g(0); const ap = pan(-.12); this.airF.connect(this.air); this.air.connect(ap); ap.connect(this.wind);
    const hi = bq('highpass', 1500), soft = bq('lowpass', 4600); this.leaf = g(0); const lp = pan(.38); hi.connect(soft); soft.connect(this.leaf); this.leaf.connect(lp); lp.connect(this.wind); const far = g(.4); lp.connect(far); far.connect(this.room);
    this.rubF = bq('bandpass', 900); this.rubV = g(0); this.rubP = pan(0); this.rubF.connect(this.rubV); this.rubV.connect(this.rubP); this.rubP.connect(this.out);
    this.ready = prepare().then((b) => { for (const [to, rate, at] of [[this.lowF, .74, 3.1], [this.airF, .96, 8.6], [hi, 1.12, 13.2], [this.rubF, 1.3, 5.5]]) { const s = ac.createBufferSource(); s.buffer = b; s.loop = true; s.playbackRate.value = rate; s.connect(to); s.start(0, at); } });
  }
  get on() { return this.ac.state === 'running'; }
  resume() { return this.ac.resume(); }
  mute(v) { this.muted = v; this.out.gain.setTargetAtTime(v ? 0 : 1, this.ac.currentTime, .1); }
  // amount는 숨의 찬 정도, flow는 드나드는 세기, rising은 들숨인지. 들숨은 바람이 다가오며 밝아지고, 날숨은 멀어지며 잎을 쓸고 간다
  breath({ rising, amount, flow, level = 1 }) {
    const T = this.ac.currentTime, set = (p, v, tau = .28) => p.setTargetAtTime(v, T, tau); set(this.low.gain, level * (.10 + flow * (rising ? .70 : .52))); set(this.air.gain, level * (.05 + flow * (rising ? .62 : .50))); set(this.airF.frequency, 900 + (rising ? 1500 : 1000) * amount, .3); set(this.leaf.gain, level * (.03 + flow * (rising ? .14 : .34) * (.4 + .6 * amount)), .35);
  }
  rub(speed, x) { const T = this.ac.currentTime; this.rubV.gain.setTargetAtTime(Math.min(1, speed / 700) ** .8 * .22, T, .08); this.rubF.frequency.setTargetAtTime(600 + Math.min(700, speed * .8), T, .1); this.rubP.pan?.setTargetAtTime((x - .5) * 1.1, T, .08); }
  touch() { const ac = this.ac, t = ac.currentTime, o = ac.createOscillator(), v = ac.createGain(); o.frequency.setValueAtTime(104, t); o.frequency.exponentialRampToValueAtTime(58, t + .2); v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(.16, t + .02); v.gain.exponentialRampToValueAtTime(.0006, t + .36); o.connect(v); v.connect(this.out); o.start(t); o.stop(t + .4); }
  // 유리잔 가장자리를 스친 듯 천천히 피어나는 한 음. 날숨이 시작되는 때를 알려 준다
  chime(f = 523.25, vel = .1, when = 0) { const ac = this.ac, t = ac.currentTime + when; const p = ac.createStereoPanner ? ac.createStereoPanner() : ac.createGain(); if (p.pan) p.pan.value = .15; for (const [m, a, up, d] of [[1, 1, .10, 3.4], [1.003, .5, .16, 3.0], [2.0, .13, .07, 1.8], [3.01, .035, .05, 1.0]]) { const o = ac.createOscillator(), v = ac.createGain(); o.frequency.value = f * m; v.gain.setValueAtTime(0, t); v.gain.setTargetAtTime(vel * a, t, up / 2); v.gain.setTargetAtTime(0, t + up * 2, d / 5); o.connect(v); v.connect(p); o.start(t); o.stop(t + d * 1.5); } const dry = ac.createGain(); dry.gain.value = .55; p.connect(dry); dry.connect(this.out); const send = ac.createGain(); send.gain.value = 1.1; p.connect(send); send.connect(this.room); }
}
