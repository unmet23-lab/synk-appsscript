/* 우유 따르는 소리, 잔 놓는 소리, 선에 맞았을 때 유리 울림. 소리 파일 없이 그 자리에서 만든다 */
export class Sound {
  on = true;

  /* 소리 기계는 처음 한 번 만드는 데 시간이 걸려, 화면을 불러올 때 미리 만들어 둔다 */
  warm() {
    const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext; if (this.ctx || !Ctx) return;
    const c = this.ctx = new Ctx({ latencyHint: 'interactive' }), n = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i += 1) d[i] = Math.random() * 2 - 1; this.noise = n;
    this.out = c.createGain(); this.out.gain.value = 1; const lid = c.createDynamicsCompressor(); lid.threshold.value = -12; lid.ratio.value = 6; this.out.connect(lid).connect(c.destination);
  }
  wake() {
    if (!this.on) return null; this.warm(); if (!this.ctx) return null;
    if (this.ctx.state === 'suspended') this.ctx.resume(); return this.ctx;
  }

  /* 따르기: 잔이 찰수록 빈 자리가 짧아져 소리가 높아진다. 선을 보지 않아도 귀로 안다 */
  pour(strength = .5) {
    const c = this.wake(); if (!c) return; this.stop(true); const t = c.currentTime, s = c.createBufferSource(); s.buffer = this.noise; s.loop = true;
    const body = c.createBiquadFilter(), air = c.createBiquadFilter(), hiss = c.createBiquadFilter(), g1 = c.createGain(), g2 = c.createGain(), g3 = c.createGain(), all = c.createGain(), lfo = c.createOscillator(), depth = c.createGain();
    body.type = 'lowpass'; body.frequency.value = 520; g1.gain.value = .10 + .10 * strength; air.type = 'bandpass'; air.Q.value = 5.5; air.frequency.value = 420; g2.gain.value = .55 + .3 * strength; hiss.type = 'highpass'; hiss.frequency.value = 5200; g3.gain.value = .012 + .02 * strength;
    s.connect(body).connect(g1).connect(all); s.connect(air).connect(g2).connect(all); s.connect(hiss).connect(g3).connect(all); lfo.frequency.value = 9 + 5 * strength; depth.gain.value = .13; lfo.connect(depth).connect(g2.gain);
    all.gain.setValueAtTime(0, t); all.gain.linearRampToValueAtTime(.42, t + .09); all.connect(this.out); s.start(t, Math.random()); lfo.start(t); this.run = { s, lfo, all, air };
  }
  fill(f) { if (this.run) this.run.air.frequency.setTargetAtTime(430 + 1750 * Math.max(0, f) ** 1.7, this.ctx.currentTime, .04); }
  stop(now = false) { const r = this.run; if (!r) return; this.run = null; const t = this.ctx.currentTime, d = now ? .01 : .09; r.all.gain.cancelScheduledValues(t); r.all.gain.setTargetAtTime(0, t, d / 3); r.s.stop(t + d * 2); r.lfo.stop(t + d * 2); }

  #tone(at, { type = 'sine', from, to = from, gain, attack = .002, decay }) { const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(from, at); if (to !== from) o.frequency.exponentialRampToValueAtTime(to, at + decay); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(gain, at + attack); g.gain.exponentialRampToValueAtTime(1e-4, at + attack + decay); o.connect(g).connect(this.out); o.start(at); o.stop(at + attack + decay + .02); }
  /* 선에 맞았다: 얇은 유리를 한 번 튕긴다 */
  ring() { if (!this.wake()) return; const t = this.ctx.currentTime; for (const [f, g, d] of [[1864, .16, .9], [3729, .05, .5], [5210, .035, .32], [7040, .015, .16]]) this.#tone(t, { from: f, gain: g, decay: d }); }
  /* 새 잔이 탁자에 놓인다 */
  set() { if (!this.wake()) return; const t = this.ctx.currentTime; this.#tone(t, { from: 150, to: 82, gain: .30, decay: .07 }); this.#tone(t, { type: 'triangle', from: 2480, to: 2300, gain: .045, decay: .05 }); this.#tone(t + .012, { from: 4100, gain: .02, decay: .06 }); }
}
