// 가야금 소리 한 벌. 뜯은 음, 손끝이 줄을 스치는 소리, 숨이 차면 열리는 옅은 울림.
import { pluckWave } from './pluck.mjs';
const PS = 32000; const kept = new Map();
// 음은 짓는 데 한 줄에 몇십 분의 1초가 걸리니 손이 닿기 전에 틈틈이 지어 둔다
// 같은 줄도 뜯는 자리가 조금만 달라지면 소리가 달라진다. 줄마다 둘씩 지어 번갈아 쓴다
export const wave = (f, i, turn = 0) => { const k = f.toFixed(2) + turn; if (!kept.has(k)) kept.set(k, pluckWave(PS, f, { secs: 5.2 - i * .16, seed: 11 + i * 7 + turn * 101, kind: { spot: turn ? .142 : .108 } })); return kept.get(k); };
export const prepare = (notes = []) => [0, 1].forEach((turn) => notes.forEach((f, i) => { if (!kept.has(f.toFixed(2) + turn)) setTimeout(() => wave(f, i, turn), 30 + (i + turn * 12) * 70); }));
const rnd = (seed) => { let s = seed; return () => { s = (s * 48271) % 2147483647; return s / 2147483647; }; };
export class Sound {
  constructor(ctx) { const A = window.AudioContext || window.webkitAudioContext; this.ac = ctx || new A({ latencyHint: 'interactive' }); this.live = []; this.bufs = new Map(); this.build(); }
  build() {
    const ac = this.ac, sr = ac.sampleRate; const g = (v) => { const n = ac.createGain(); n.gain.value = v; return n; }; const bq = (type, f, q = .7) => { const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
    this.out = g(1.02); const lim = ac.createDynamicsCompressor(); lim.threshold.value = -12; lim.ratio.value = 5; lim.attack.value = .003; lim.release.value = .3; this.out.connect(lim); lim.connect(ac.destination); if (ac.createAnalyser) { this.tap = ac.createAnalyser(); this.tap.fftSize = 2048; lim.connect(this.tap); }
    // 마루가 있는 조용한 방
    const len = Math.round(sr * 3.4), ir = ac.createBuffer(2, len, sr); for (let c = 0; c < 2; c += 1) { const d = ir.getChannelData(c), r = rnd(41 + c * 23); let lp = 0; for (let i = 0; i < len; i += 1) { const t = i / sr; lp += ((r() * 2 - 1) - lp) * (.10 + .50 * Math.exp(-t * 2.2)); d[i] = lp * Math.exp(-t * 6.9 / 1.9) * Math.min(1, t / .020) * .8; } for (const [t, a] of [[.013, .32], [.021, .24], [.034, .20], [.049, .14]]) d[Math.round((t + c * .0031) * sr)] += a; }
    this.room = ac.createConvolver(); this.room.buffer = ir; const wet = g(.42); this.room.connect(wet); wet.connect(this.out); this.dry = g(1); this.dry.connect(this.out);
    // 손끝이 줄 위를 스치는 소리
    const nl = sr * 3, nb = ac.createBuffer(1, nl, sr), d = nb.getChannelData(0), r = rnd(9); let b1 = 0; for (let i = 0; i < nl; i += 1) { const w = r() * 2 - 1; b1 = .93 * b1 + w * .09; d[i] = b1 + w * .05; } const s = ac.createBufferSource(); s.buffer = nb; s.loop = true; s.start(); this.rubF = bq('bandpass', 1500, .8); this.rubG = g(0); s.connect(this.rubF); this.rubF.connect(this.rubG); this.rubG.connect(this.dry); const rs = g(.3); this.rubG.connect(rs); rs.connect(this.room);
    // 통이 품고 있는 옅은 울림
    this.lp = bq('lowpass', 320, .4); this.pad = g(0); this.lp.connect(this.pad); this.pad.connect(this.out); const pr = g(.8); this.pad.connect(pr); pr.connect(this.room);
  }
  setNotes(f) {
    this.notes = f; const ac = this.ac, t = ac.currentTime, base = [f[1] / (f[1] > 160 ? 2 : 1), f[3] / 1, f[5]]; if (!this.tones) this.tones = base.map((x, i) => { const o = ac.createOscillator(), o2 = ac.createOscillator(), v = ac.createGain(); o.type = i ? 'sine' : 'triangle'; o2.detune.value = 6 + i * 2; v.gain.value = [.22, .14, .07][i]; o.connect(v); o2.connect(v); v.connect(this.lp); o.start(); o2.start(); return [o, o2]; }); this.tones.forEach((p, i) => p.forEach((o) => o.frequency.setTargetAtTime(base[i], t, .5)));
  }
  get on() { return this.ac.state === 'running'; }
  resume() { return this.ac.resume(); }
  mute(v) { this.muted = v; this.out.gain.setTargetAtTime(v ? 0 : 1.02, this.ac.currentTime, .08); }
  buffer(i) { const f = this.notes[i], turn = (this.turns ||= [])[i] = 1 - ((this.turns || [])[i] ?? 1), k = f.toFixed(2) + turn; if (!this.bufs.has(k)) { const w = wave(f, i, turn), b = this.ac.createBuffer(1, w.length, PS); b.copyToChannel(w, 0); this.bufs.set(k, b); } return this.bufs.get(k); }
  // 줄 하나를 뜯는다. i는 낮은 음부터 0~11, vel은 세기, x는 화면 왼쪽(0)에서 오른쪽(1), wave는 뒤에 얹는 농현(음을 살짝 흔드는 것)
  pluck(i, vel = .4, { x = .5, when = 0, sway = 0, slide = false } = {}) {
    const ac = this.ac, t = ac.currentTime + when; const old = this.live[i]; if (old) { old.v.gain.cancelScheduledValues(t); old.v.gain.setTargetAtTime(0, t, .018); try { old.s.stop(t + .2); } catch { /* 이미 끝난 음 */ } }
    const s = ac.createBufferSource(), lp = ac.createBiquadFilter(), v = ac.createGain(), p = ac.createStereoPanner ? ac.createStereoPanner() : ac.createGain(); s.buffer = this.buffer(i); lp.type = 'lowpass'; lp.Q.value = .5; const top = (2600 + 8200 * vel) * (.86 + .28 * Math.random()), off = 1 + (Math.random() - .5) * .0036; lp.frequency.setValueAtTime(top, t); lp.frequency.setTargetAtTime(top * .7, t + .05, .5); if (p.pan) p.pan.value = Math.max(-.7, Math.min(.7, (x - .5) * .8 + (i - 5.5) * .035));
    // 세게 당긴 줄은 놓이는 순간 음이 살짝 높다가 제자리로 내려앉는다
    s.playbackRate.setValueAtTime(off * (1.006 + .020 * vel), t); s.playbackRate.setTargetAtTime(off, t + .004, .085); // 왼손으로 줄을 누르면 음이 올라가기만 한다. 그래서 떠는 소리는 제 음에서 위로 물결친다
    if (sway && s.detune) { const o = ac.createOscillator(), og = ac.createGain(); o.frequency.setValueAtTime(4.4, t); o.frequency.linearRampToValueAtTime(5.6, t + 2.4); og.gain.setValueAtTime(0, t + .28); og.gain.linearRampToValueAtTime(sway / 2, t + .8); og.gain.linearRampToValueAtTime(sway * .35, t + 2); og.gain.linearRampToValueAtTime(0, t + 3.4); s.detune.setValueAtTime(0, t + .28); s.detune.linearRampToValueAtTime(sway / 2, t + .8); s.detune.linearRampToValueAtTime(0, t + 3.4); o.connect(og); og.connect(s.detune); o.start(t); o.stop(t + 3.6); }
    // 전성: 뜯은 뒤 줄을 한 번 꾹 눌렀다 놓아 음을 굴린다
    else if (slide && s.detune) { s.detune.setValueAtTime(0, t + .16); s.detune.linearRampToValueAtTime(150, t + .27); s.detune.setTargetAtTime(0, t + .30, .05); }
    v.gain.setValueAtTime(vel ** 1.25 * (1.12 - i * .022), t); s.connect(lp); lp.connect(v); v.connect(p); p.connect(this.dry); const send = ac.createGain(); send.gain.value = .46; p.connect(send); send.connect(this.room); s.start(t); this.live[i] = { s, v };
  }
  // 떨리는 줄에 손이 닿으면 소리가 잠긴다
  damp(i) { const o = this.live[i]; if (o) o.v.gain.setTargetAtTime(0, this.ac.currentTime, .05); }
  // 걸린 줄을 끌면 음이 휜다(반음 안쪽)
  bend(i, cents) { const o = this.live[i]; if (o?.s.detune) o.s.detune.setTargetAtTime(cents, this.ac.currentTime, .03); }
  rub(speed) { this.rubG.gain.setTargetAtTime(Math.min(1, speed / 700) ** .8 * .05, this.ac.currentTime, .04); this.rubF.frequency.setTargetAtTime(1100 + Math.min(1800, speed * 1.6), this.ac.currentTime, .06); }
  breath({ amount, pad = 1 }) { const t = this.ac.currentTime; this.pad.gain.setTargetAtTime(pad * (.010 + .055 * amount), t, .18); this.lp.frequency.setTargetAtTime(240 + 900 * amount ** 1.5, t, .18); }
}
