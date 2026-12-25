// 노야에게서 나는 소리 셋. 고르릉(숨을 알려 준다), 손끝이 벨벳을 스치는 소리(내 손의 빠르기 그대로), 숨이 차면 열리는 옅은 화음.
import { take } from '../lib/take.mjs';
// 고르릉 녹음은 손이 닿기 전에 미리 받아 둔다
let kept = null; export const prepare = () => { kept ||= take(new URL('./art/purr.mp3', import.meta.url)); return kept; };
const rnd = (seed) => { let s = seed; return () => { s = (s * 48271) % 2147483647; return s / 2147483647; }; };
export class Sound {
  constructor(ctx) { const A = window.AudioContext || window.webkitAudioContext; this.ac = ctx || new A({ latencyHint: 'interactive' }); this.build(); }
  build() {
    const ac = this.ac, sr = ac.sampleRate; const g = (v) => { const n = ac.createGain(); n.gain.value = v; return n; }; const bq = (type, f, q = .7, gain = 0) => { const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = gain; return b; }; const pan = (v) => { if (!ac.createStereoPanner) return g(1); const p = ac.createStereoPanner(); p.pan.value = v; return p; };
    this.out = g(.46); const lim = ac.createDynamicsCompressor(); lim.threshold.value = -7; lim.ratio.value = 3; lim.attack.value = .06; lim.release.value = .5; this.out.connect(lim); lim.connect(ac.destination); this.master = this.out;
    if (ac.createAnalyser) { this.tap = ac.createAnalyser(); this.tap.fftSize = 2048; lim.connect(this.tap); }
    // 이불 속처럼 가깝고 작은 방
    const len = Math.round(sr * 2.6), ir = ac.createBuffer(2, len, sr); for (let c = 0; c < 2; c += 1) { const d = ir.getChannelData(c), r = rnd(31 + c * 17); let lp = 0; for (let i = 0; i < len; i += 1) { const t = i / sr; lp += ((r() * 2 - 1) - lp) * .42 * Math.exp(-t * 2.4); d[i] = lp * Math.exp(-t * 6.9 / 2.3) * Math.min(1, t / .012); } }
    this.room = ac.createConvolver(); this.room.buffer = ir; const wet = g(.8); this.room.connect(wet); wet.connect(this.out);
    // 고르릉: 한 녹음의 서로 다른 자리를 들숨과 날숨에 나눠 쓴다. 들숨은 조금 높고 밝게, 날숨은 낮고 따뜻하게
    this.purrBus = g(1); const warm = bq('lowshelf', 130, .7, 1.5), soft = bq('lowpass', 4200, .5); this.purrBus.connect(warm); warm.connect(soft); soft.connect(this.out); const ps = g(.07); soft.connect(ps); ps.connect(this.room);
    this.purrs = [0, 1].map(() => { const lp = bq('lowpass', 1800, .5), v = g(0); lp.connect(v); v.connect(this.purrBus); return { lp, v, src: [] }; }); this.ready = prepare().then((b) => this.purrs.forEach((p, i) => { const s = ac.createBufferSource(); s.buffer = b; s.loop = true; s.playbackRate.value = i ? .97 : 1.04; s.connect(p.lp); s.start(0, 2.4 + i * 9.3); p.src.push(s); }));
    // 노야의 숨결: 코끝에서 나는 작은 바람
    const nl = sr * 5, nb = ac.createBuffer(2, nl, sr); for (let c = 0; c < 2; c += 1) { const d = nb.getChannelData(c), r = rnd(7 + c * 5); let b0 = 0, b1 = 0, b2 = 0, env = 0, tgt = .5; for (let i = 0; i < nl; i += 1) { const w = r() * 2 - 1; b0 = .997 * b0 + w * .029; b1 = .985 * b1 + w * .032; b2 = .95 * b2 + w * .048; if (i % 97 === 0) tgt = .62 + .42 * r() ** 2; env += (tgt - env) * .008; d[i] = (b0 + b1 + b2 + w * .06) * env; } const f = Math.round(sr * .05); for (let i = 0; i < f; i += 1) { const k = i / f; d[i] = d[i] * k + d[nl - f + i] * (1 - k); } }
    const loop = (at) => { const s = ac.createBufferSource(); s.buffer = nb; s.loop = true; s.loopEnd = (nl - sr * .05) / sr; s.start(0, at); return s; };
    { const s = loop(1.7); this.airF = bq('bandpass', 700, .9); this.air = g(0); const p = pan(-.25); s.connect(this.airF); this.airF.connect(this.air); this.air.connect(p); p.connect(this.out); const send = g(.25); p.connect(send); send.connect(this.room); }
    // 올이 스치는 소리
    this.voices = [0, 1].map((i) => { const s = loop(.4 + i * 2.1); const hi = bq('bandpass', 2600, .55), mid = bq('bandpass', 700, .7), low = bq('lowpass', 190); const gh = g(0), gm = g(0), gl = g(0), p = pan(0); s.connect(hi); hi.connect(gh); s.connect(mid); mid.connect(gm); s.connect(low); low.connect(gl); for (const x of [gh, gm, gl]) x.connect(p); p.connect(this.out); const send = g(.12); p.connect(send); send.connect(this.room); return { hi, mid, gh, gm, gl, pan: p }; });
    // 숨이 차오를수록 위의 음이 열리는 화음
    this.lp = bq('lowpass', 300, .4); this.pad = g(0); this.lp.connect(this.pad); this.pad.connect(this.out); const pr = g(.8); this.pad.connect(pr); pr.connect(this.room); this.tones = []; this.setChord([98, 146.83, 196, 293.66, 440]);
  }
  setChord(f) {
    const ac = this.ac, t = ac.currentTime; if (!this.tones.length) this.tones = f.map((_, i) => { const o = ac.createOscillator(), o2 = ac.createOscillator(), g = ac.createGain(); o.type = i < 2 ? 'triangle' : 'sine'; o2.type = 'sine'; o2.detune.value = 5 + i; g.gain.value = [.26, .20, .16, .10, .06][i]; o.connect(g); o2.connect(g); g.connect(this.lp); o.start(); o2.start(); return { o, o2, g }; });
    f.forEach((x, i) => { for (const o of [this.tones[i].o, this.tones[i].o2]) o.frequency.setTargetAtTime(x, t, .6); }); this.chord = f;
  }
  get on() { return this.ac.state === 'running'; }
  resume() { return this.ac.resume(); }
  mute(v) { this.muted = v; this.out.gain.setTargetAtTime(v ? 0 : .46, this.ac.currentTime, .08); }
  // 손 하나의 움직임. speed는 1초에 간 거리(px), up은 위로 가는 몫(-1~1), press는 누른 힘(0~1)
  hand(i, { speed = 0, up = 0, x = .5, press = 1 }) {
    const v = this.voices[i], t = this.ac.currentTime; const s = Math.min(1, speed / 420) ** .62 * press * (i ? .10 : .17); const k = .5 + .5 * up;
    v.gh.gain.setTargetAtTime(s * (.08 + .15 * k), t, .035); v.gm.gain.setTargetAtTime(s * (.52 - .08 * k), t, .05); v.gl.gain.setTargetAtTime(s * .55 * press, t, .06);
    v.hi.frequency.setTargetAtTime(1500 + 2000 * k + 1000 * Math.min(1, speed / 900), t, .05); v.mid.frequency.setTargetAtTime(380 + 420 * k + 320 * Math.min(1, speed / 900), t, .06); if (v.pan.pan) v.pan.pan.setTargetAtTime((x - .5) * 1.1, t, .08);
  }
  // 노야의 숨. rising은 들숨인지, amount는 찬 정도, flow는 드나드는 바람의 세기, level은 고르릉의 크기, near는 손과 숨이 맞은 정도(맞을수록 따뜻하고 가깝다)
  breath({ rising, amount, flow, level = 1, near = 0, pad = 1 }) {
    const t = this.ac.currentTime, [a, b] = this.purrs; const L = 1.30 * level * (.05 + .95 * flow) * (.88 + .24 * near);
    a.v.gain.setTargetAtTime(rising ? L * .86 : 0, t, .15); b.v.gain.setTargetAtTime(rising ? 0 : L, t, .15);
    // 들숨은 차오르며 밝아지고 날숨은 내려앉으며 어두워진다. 눈을 감아도 지금이 어디쯤인지 들린다
    a.lp.frequency.setTargetAtTime(1500 + 1400 * amount + 300 * near, t, .12); b.lp.frequency.setTargetAtTime(1000 + 900 * amount + 300 * near, t, .12); for (const s of a.src) s.playbackRate.setTargetAtTime(1.025 + .03 * amount, t, .25); for (const s of b.src) s.playbackRate.setTargetAtTime(.955 + .03 * amount, t, .25);
    this.air.gain.setTargetAtTime(level * flow ** 2.2 * (rising ? .016 : .014), t, .2); this.airF.frequency.setTargetAtTime(rising ? 700 + 900 * amount : 420 + 420 * amount, t, .12);
    this.pad.gain.setTargetAtTime(pad * (.002 + .011 * amount), t, .16); this.lp.frequency.setTargetAtTime(230 + 1250 * amount ** 1.6, t, .16);
  }
  // 펠트로 감싼 채로 두드린 나무 한 음
  note(f, vel = .3, when = 0) { const ac = this.ac, t = ac.currentTime + when; for (const [m, a, d] of [[1, 1, 2.6], [2.01, .22, 1.2], [3.98, .08, .5]]) { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f * m; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel * a, t + .016 + .01 / m); g.gain.exponentialRampToValueAtTime(vel * a * .001, t + d); o.connect(g); g.connect(this.out); const s = ac.createGain(); s.gain.value = .7; g.connect(s); s.connect(this.room); o.start(t); o.stop(t + d + .05); } }
  // 손끝이 폭 닿는 소리
  touch(v = .3) { const ac = this.ac, t = ac.currentTime; const o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(132, t); o.frequency.exponentialRampToValueAtTime(74, t + .14); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .012); g.gain.exponentialRampToValueAtTime(.0008, t + .30); o.connect(g); g.connect(this.out); o.start(t); o.stop(t + .34); }
  level() { const d = new Float32Array(this.tap.fftSize); this.tap.getFloatTimeDomainData(d); return Math.sqrt(d.reduce((s, x) => s + x * x, 0) / d.length); }
}
