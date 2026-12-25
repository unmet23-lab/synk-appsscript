/* 미닫이가 밀리고, 문틀에 닿고, 손끝이 칸을 지나는 소리. 소리 파일 없이 그 자리에서 만든다 */
export class Sound {
  on = true;

  /* 바람 소리의 바탕. 첫 손길에 멈칫하지 않도록 미리 만들어 둔다 */
  warm() {
    if (this.wind) return;
    const d = this.wind = new Float32Array(48000);
    let low = 0;
    for (let i = 0; i < d.length; i += 1) { low = low * .72 + (Math.random() * 2 - 1) * .28; d[i] = low * 1.9; }
  }
  #open() {
    const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Ctx) return;
    this.warm();
    const c = this.ctx = new Ctx({ latencyHint: 'interactive' }), lid = c.createDynamicsCompressor();
    this.noise = c.createBuffer(1, this.wind.length, 48000);
    this.noise.copyToChannel(this.wind, 0);
    this.out = c.createGain();
    this.out.gain.value = 1.5;
    lid.threshold.value = -14;
    lid.ratio.value = 5;
    this.out.connect(lid).connect(c.destination);
  }
  /* 브라우저는 손님이 한 번 누른 뒤에만 소리를 허락한다. 전화를 받고 돌아오면 멈춰 있기도 하다 */
  wake() {
    if (!this.on || document.hidden || navigator.userActivation?.hasBeenActive === false) return null;
    if (!this.ctx) this.#open();
    if (this.ctx && this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  #burst(at, { type = 'bandpass', freq, to = freq, q = .9, gain, attack = .001, hold = 0, decay }) {
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), end = attack + hold + decay;
    s.buffer = this.noise;
    s.loop = true;
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(freq, at);
    if (to !== freq) f.frequency.exponentialRampToValueAtTime(to, at + end);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(gain, at + attack);
    g.gain.setValueAtTime(gain, at + attack + hold);
    g.gain.exponentialRampToValueAtTime(1e-4, at + end);
    s.connect(f).connect(g).connect(this.out);
    s.start(at, Math.random() * .5);
    s.stop(at + end + .02);
  }
  #tone(at, { type = 'sine', from, to = from, gain, attack = .001, decay }) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(from, at);
    if (to !== from) o.frequency.exponentialRampToValueAtTime(to, at + decay);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(gain, at + attack);
    g.gain.exponentialRampToValueAtTime(1e-4, at + attack + decay);
    o.connect(g).connect(this.out);
    o.start(at);
    o.stop(at + attack + decay + .02);
  }

  /* 문이 홈을 타고 밀린다 */
  slide(len = .34, at = 0) {
    if (!this.wake()) return;
    const t = this.ctx.currentTime + at;
    this.#burst(t, { freq: 420, to: 760, q: .8, gain: .20, attack: len * .28, hold: len * .3, decay: len * .42 });
    this.#burst(t, { type: 'highpass', freq: 2600, q: .4, gain: .018, attack: len * .3, hold: len * .2, decay: len * .4 });
  }
  /* 문틀에 닿는 나무 소리 */
  tok(weight = 1, at = 0) {
    if (!this.wake()) return;
    const t = this.ctx.currentTime + at;
    this.#tone(t, { from: 318, to: 236, gain: .26 * weight, decay: .055 });
    this.#tone(t, { type: 'triangle', from: 742, to: 610, gain: .10 * weight, decay: .028 });
    this.#burst(t, { freq: 1500, q: .7, gain: .20 * weight, decay: .014 });
    this.#tone(t, { from: 118, to: 82, gain: .16 * weight, decay: .07 });
  }
  /* 손끝이 칸을 하나 지날 때 */
  tick() {
    if (!this.wake()) return;
    const t = this.ctx.currentTime;
    this.#tone(t, { type: 'triangle', from: 980, to: 760, gain: .045, decay: .014 });
    this.#burst(t, { freq: 2300, q: 1.2, gain: .035, decay: .007 });
  }
  /* 종이가 한 장 넘어간다 */
  page() {
    if (!this.wake()) return;
    this.#burst(this.ctx.currentTime, { type: 'highpass', freq: 1700, to: 3600, q: .5, gain: .07, attack: .03, hold: .02, decay: .11 });
  }
}
