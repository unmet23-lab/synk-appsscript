// 노야에게서 나는 소리 셋. 고르릉(숨을 알려 준다), 손끝이 벨벳을 스치는 소리(내 손의 빠르기 그대로), 숨이 차면 열리는 옅은 화음.
import { Parts, baked, seeded } from './parts.mjs';
import { once } from './take.mjs';

export const prepare = once(new URL('../assets/noya/purr.mp3', import.meta.url));

const LAP = 0.05;
/** 숨결과 털 스치는 소리의 바탕 */
const airOf = (ac) => baked(ac, '숨결', 5, (d, sr, c) => {
  const r = seeded(7 + c * 5);
  let b0 = 0; let b1 = 0; let b2 = 0; let env = 0; let to = 0.5;
  for (let i = 0; i < d.length; i += 1) {
    const w = r() * 2 - 1;
    b0 = 0.997 * b0 + w * 0.029;
    b1 = 0.985 * b1 + w * 0.032;
    b2 = 0.95 * b2 + w * 0.048;
    if (i % 97 === 0) to = 0.62 + 0.42 * r() ** 2;
    env += (to - env) * 0.008;
    d[i] = (b0 + b1 + b2 + w * 0.06) * env;
  }
  const lap = Math.round(sr * LAP);
  for (let i = 0; i < lap; i += 1) { const k = i / lap; d[i] = d[i] * k + d[d.length - lap + i] * (1 - k); }
});
/** 이불 속처럼 가깝고 작은 방 */
const echo = (ac) => baked(ac, '이불속', 2.6, (d, sr, c) => {
  const r = seeded(31 + c * 17);
  let lp = 0;
  for (let i = 0; i < d.length; i += 1) {
    const t = i / sr;
    lp += ((r() * 2 - 1) - lp) * 0.42 * Math.exp(-t * 2.4);
    d[i] = lp * Math.exp(-t * 6.9 / 2.3) * Math.min(1, t / 0.012);
  }
});
/** 방에 들기 전에 울림과 숨결을 셈해 둔다 */
export const warm = (ac) => { echo(ac); airOf(ac); };

export class PurrSound extends Parts {
  constructor(ac, out) {
    super(ac, out, 0.46);
    this.room = this.space(echo(ac), 0.8);
    const toRoom = (node, level) => { const s = this.gain(level); node.connect(s); s.connect(this.room); };

    // 고르릉: 한 녹음의 서로 다른 자리를 들숨과 날숨에 나눠 쓴다. 들숨은 조금 높고 밝게, 날숨은 낮고 따뜻하게
    const bus = this.gain(1);
    const warm = this.filter('lowshelf', 130, 0.7, 1.5);
    const soft = this.filter('lowpass', 4200, 0.5);
    bus.connect(warm);
    warm.connect(soft);
    soft.connect(this.out);
    toRoom(soft, 0.07);
    this.purrs = [0, 1].map(() => {
      const lp = this.filter('lowpass', 1800, 0.5);
      const v = this.gain(0);
      lp.connect(v);
      v.connect(bus);
      return { lp, v, source: null };
    });
    this.ready = prepare().then(() => this.fill());

    // 노야의 숨결: 코끝에서 나는 작은 바람
    const air = airOf(ac);
    const lap = { end: air.duration - LAP };
    this.airF = this.band(700, 0.9);
    this.air = this.gain(0);
    const nose = this.pan(-0.25);
    this.loop(air, this.airF.input, { ...lap, at: 1.7 });
    this.airF.output.connect(this.air);
    this.air.connect(nose);
    nose.connect(this.out);
    toRoom(nose, 0.25);

    // 올이 스치는 소리. 첫째는 손님의 손, 둘째는 보이지 않는 손이다
    this.hands = [0, 1].map((i) => {
      const hi = this.band(2600, 0.55);
      const mid = this.band(700, 0.7);
      const low = this.filter('lowpass', 190);
      const [vh, vm, vl] = [this.gain(0), this.gain(0), this.gain(0)];
      const p = this.pan(0);
      const source = this.loop(air, hi.input, { ...lap, at: 0.4 + i * 2.1 });
      source.connect(mid.input);
      source.connect(low);
      hi.output.connect(vh);
      mid.output.connect(vm);
      low.connect(vl);
      for (const v of [vh, vm, vl]) v.connect(p);
      p.connect(this.out);
      toRoom(p, 0.12);
      return { hi, mid, vh, vm, vl, p };
    });

    // 숨이 차오를수록 위의 음이 열리는 화음
    this.lp = this.filter('lowpass', 300, 0.4);
    this.pad = this.gain(0);
    this.lp.connect(this.pad);
    this.pad.connect(this.out);
    toRoom(this.pad, 0.8);
    this.tones = [0.26, 0.2, 0.16, 0.1, 0.06].map((level, i) => {
      const v = this.gain(level);
      v.connect(this.lp);
      return [this.tone(i < 2 ? 'triangle' : 'sine', v), this.tone('sine', v, 5 + i)];
    });
    this.led.push(...this.purrs.flatMap((p) => [p.v.gain, p.lp.frequency]), this.air.gain, ...this.airF.params, this.pad.gain, this.lp.frequency);
  }

  /** 받아 둔 고르릉을 방에 잇는다. 방이 열릴 때 받지 못했어도 숨이 흐르는 사이에 받아지면 그때 이어진다 */
  fill() {
    const b = prepare.got;
    if (this.full || this.over || !b) return;
    this.full = true;
    this.purrs.forEach((p, i) => {
      p.source = this.loop(b, p.lp, { rate: i ? 0.97 : 1.04, at: 2.4 + i * 9.3 });
      this.led.push(p.source.playbackRate);
    });
  }

  setChord(chord) {
    const first = !this.chord;
    this.chord = chord;
    this.tones.forEach((pair, i) => { for (const o of pair) { if (first) o.frequency.value = chord[i]; else o.frequency.setTargetAtTime(chord[i], this.now, 0.6); } });
  }

  /** 손 하나의 움직임. speed는 1초에 간 거리(px), up은 위로 가는 몫(-1~1), press는 누른 힘(0~1) */
  hand(i, { speed = 0, up = 0, x = 0.5, press = 1 }) {
    const h = this.hands[i];
    const t = this.now;
    const s = Math.min(1, speed / 420) ** 0.62 * press * (i ? 0.1 : 0.17);
    const k = 0.5 + 0.5 * up;
    const quick = Math.min(1, speed / 900);
    h.vh.gain.setTargetAtTime(s * (0.08 + 0.15 * k), t, 0.035);
    h.vm.gain.setTargetAtTime(s * (0.52 - 0.08 * k), t, 0.05);
    h.vl.gain.setTargetAtTime(s * 0.55 * press, t, 0.06);
    h.hi.to(1500 + 2000 * k + 1000 * quick, t, 0.05);
    h.mid.to(380 + 420 * k + 320 * quick, t, 0.06);
    this.lean(h.p, x);
  }

  /**
   * 노야의 숨. rising은 들숨인지, amount는 찬 정도, flow는 드나드는 바람의 세기, level은 고르릉의 크기,
   * near는 손과 숨이 맞은 정도(맞을수록 따뜻하고 가깝다). when초 뒤의 크기를 미리 적을 수 있다.
   * 들숨은 차오르며 밝아지고 날숨은 내려앉으며 어두워진다. 눈을 감아도 지금이 어디쯤인지 들린다
   */
  breath({ rising, amount, flow, level = 1, near = 0, pad = 1 }, when = 0) {
    this.fill();
    const t = this.now + when;
    const [a, b] = this.purrs;
    const loud = 1.3 * level * (0.05 + 0.95 * flow) * (0.88 + 0.24 * near);
    a.v.gain.setTargetAtTime(rising ? loud * 0.86 : 0, t, 0.15);
    b.v.gain.setTargetAtTime(rising ? 0 : loud, t, 0.15);
    a.lp.frequency.setTargetAtTime(1500 + 1400 * amount + 300 * near, t, 0.12);
    b.lp.frequency.setTargetAtTime(1000 + 900 * amount + 300 * near, t, 0.12);
    a.source?.playbackRate.setTargetAtTime(1.025 + 0.03 * amount, t, 0.25);
    b.source?.playbackRate.setTargetAtTime(0.955 + 0.03 * amount, t, 0.25);
    this.air.gain.setTargetAtTime(level * flow ** 2.2 * (rising ? 0.016 : 0.014), t, 0.2);
    this.airF.to(rising ? 700 + 900 * amount : 420 + 420 * amount, t, 0.12);
    this.pad.gain.setTargetAtTime(pad * (0.002 + 0.011 * amount), t, 0.16);
    this.lp.frequency.setTargetAtTime(230 + 1250 * amount ** 1.6, t, 0.16);
  }

  /** 펠트로 감싼 채로 두드린 나무 한 음 */
  note(f, level = 0.3, when = 0) {
    const { ac } = this;
    const t = this.now + when;
    const wet = this.gain(0.7);
    wet.connect(this.room);
    for (const [m, a, d] of [[1, 1, 2.6], [2.01, 0.22, 1.2], [3.98, 0.08, 0.5]]) {
      const o = ac.createOscillator();
      const v = ac.createGain();
      o.frequency.value = f * m;
      v.gain.setValueAtTime(0, t);
      v.gain.linearRampToValueAtTime(level * a, t + 0.016 + 0.01 / m);
      v.gain.exponentialRampToValueAtTime(level * a * 0.001, t + d);
      o.connect(v);
      v.connect(this.out);
      v.connect(wet);
      this.book(o, t);
      o.stop(t + d + 0.05);
    }
  }

  touch(level = 0.3) { this.tap(132, 74, level, 0.3); }
}
