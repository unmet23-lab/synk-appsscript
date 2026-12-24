/* 두 놀이가 함께 쓰는 소리. 소리 파일 없이 그 자리에서 만든다 */
export class Sound {
  on = true;

  /* 소리 기계는 처음 한 번 만드는 데 시간이 걸려, 화면을 불러온 뒤 미리 만들어 둔다 */
  warm() {
    const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext; if (this.ctx || !Ctx) return;
    const c = this.ctx = new Ctx({ latencyHint: 'interactive' }), n = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i += 1) d[i] = Math.random() * 2 - 1; this.noise = n;
    const lid = c.createDynamicsCompressor(), half = c.createGain(), soft = c.createWaveShaper(); lid.threshold.value = -12; lid.ratio.value = 6; half.gain.value = .5;
    soft.curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh((i / 512 - 1) * 2)); lid.connect(half).connect(soft).connect(c.destination);   // 셔터의 첫 순간이 넘쳐 찌그러지지 않게 둥글린다
    [this.glass, this.camera] = [1, 1.9].map(v => { const g = c.createGain(); g.gain.value = v; g.connect(lid); return g; });
  }
  /* 브라우저는 손님이 한 번 누른 뒤에만 소리를 허락한다. 누르는 순간마다 부른다. 전화를 받고 오면 아이폰은 소리를 끊어 두니 그때도 다시 깨운다 */
  wake() {
    if (!this.on) return null; this.warm(); if (!this.ctx) return null;
    if (this.ctx.state !== 'running') this.ctx.resume()?.catch?.(() => {}); return this.ctx;
  }

  #tone(out, at, { type = 'sine', from, to = from, gain, attack = .002, decay }) { const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(from, at); if (to !== from) o.frequency.exponentialRampToValueAtTime(to, at + decay); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(gain, at + attack); g.gain.exponentialRampToValueAtTime(1e-4, at + attack + decay); o.connect(g).connect(out); o.start(at); o.stop(at + attack + decay + .02); }
  #burst(at, { type = 'bandpass', freq, q = .9, gain, attack = .0008, decay }) {
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; f.type = type; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(gain, at + attack); g.gain.exponentialRampToValueAtTime(1e-4, at + attack + decay);
    s.connect(f).connect(g).connect(this.camera); s.start(at, Math.random() * 1.6, attack + decay + .02);
  }

  /* ── 한 잔 ── 따르기: 잔이 찰수록 빈 자리가 짧아져 소리가 높아진다. 선을 보지 않아도 귀로 안다 */
  pour(strength = .5) {
    const c = this.wake(); if (!c) return; this.stop(true); const t = c.currentTime, s = c.createBufferSource(); s.buffer = this.noise; s.loop = true;
    const body = c.createBiquadFilter(), air = c.createBiquadFilter(), hiss = c.createBiquadFilter(), g1 = c.createGain(), g2 = c.createGain(), g3 = c.createGain(), all = c.createGain(), lfo = c.createOscillator(), depth = c.createGain();
    body.type = 'lowpass'; body.frequency.value = 520; g1.gain.value = .10 + .10 * strength; air.type = 'bandpass'; air.Q.value = 5.5; air.frequency.value = 420; g2.gain.value = .55 + .3 * strength; hiss.type = 'highpass'; hiss.frequency.value = 5200; g3.gain.value = .012 + .02 * strength;
    s.connect(body).connect(g1).connect(all); s.connect(air).connect(g2).connect(all); s.connect(hiss).connect(g3).connect(all); lfo.frequency.value = 9 + 5 * strength; depth.gain.value = .13; lfo.connect(depth).connect(g2.gain);
    all.gain.setValueAtTime(0, t); all.gain.linearRampToValueAtTime(.42, t + .09); all.connect(this.glass); s.start(t, Math.random()); lfo.start(t); this.run = { s, lfo, all, air };
  }
  fill(f) { if (this.run) this.run.air.frequency.setTargetAtTime(430 + 1750 * Math.max(0, f) ** 1.7, this.ctx.currentTime, .04); }
  stop(now = false) { const r = this.run; if (!r) return; this.run = null; const t = this.ctx.currentTime, d = now ? .01 : .09; r.all.gain.cancelScheduledValues(t); r.all.gain.setTargetAtTime(0, t, d / 3); r.s.stop(t + d * 2); r.lfo.stop(t + d * 2); }
  /* 선에 맞았다: 얇은 유리를 한 번 튕긴다 */
  ring() { if (!this.wake()) return; const t = this.ctx.currentTime; for (const [f, g, d] of [[1864, .16, .9], [3729, .05, .5], [5210, .035, .32], [7040, .015, .16]]) this.#tone(this.glass, t, { from: f, gain: g, decay: d }); }
  /* 새 잔이 탁자에 놓인다 */
  set() { if (!this.wake()) return; const t = this.ctx.currentTime; this.#tone(this.glass, t, { from: 150, to: 82, gain: .30, decay: .07 }); this.#tone(this.glass, t, { type: 'triangle', from: 2480, to: 2300, gain: .045, decay: .05 }); this.#tone(this.glass, t + .012, { from: 4100, gain: .02, decay: .06 }); }

  /* ── 한 컷 ── 막이 닫히고(낮고 두껍게) 다시 열린다(얇고 밝게) */
  shutter() {
    if (!this.wake()) return; const t = this.ctx.currentTime + .002, o = this.camera;
    this.#burst(t, { freq: 1900, q: .7, gain: .95, decay: .034 }); this.#burst(t, { type: 'highpass', freq: 5200, gain: .16, decay: .012 }); this.#tone(o, t, { from: 190, to: 74, gain: .52, attack: .001, decay: .06 });
    this.#burst(t + .074, { freq: 2900, q: .8, gain: .42, decay: .024 }); this.#burst(t + .074, { type: 'highpass', freq: 6400, gain: .14, decay: .010 }); this.#tone(o, t + .074, { from: 240, to: 110, gain: .2, attack: .001, decay: .035 });
    this.#tone(o, t + .086, { type: 'triangle', from: 3150, gain: .018, attack: .001, decay: .05 });
  }
  /* 링이 마디를 지날 때. 멈추는 마지막 마디만 묵직하게 */
  click(last = false) {
    if (!this.wake()) return; const t = this.ctx.currentTime, o = this.camera;
    this.#burst(t, { type: 'highpass', freq: last ? 2600 : 4200, gain: last ? .34 : .11, decay: last ? .012 : .006 });
    this.#tone(o, t, { type: 'triangle', from: last ? 1500 : 2300, to: last ? 620 : 1500, gain: last ? .17 : .035, attack: .001, decay: last ? .022 : .010 });
    if (last) this.#tone(o, t, { from: 210, to: 120, gain: .16, attack: .001, decay: .03 });
  }
  /* 눈에 맞았을 때 카메라가 내는 아주 작은 두 번 신호 */
  confirm() { if (!this.wake()) return; const t = this.ctx.currentTime + .10; for (const d of [0, .085]) this.#tone(this.camera, t + d, { from: 2637, gain: .042, attack: .003, decay: .042 }); }
  /* 사진이 필름 칸으로 미끄러질 때 */
  slide() { if (!this.wake()) return; const t = this.ctx.currentTime; this.#burst(t, { freq: 1500, q: .4, gain: .035, attack: .05, decay: .16 }); }
}
