// 창가의 소리. 나무를 지나온 바람 한 녹음을 셋으로 나눠 쓴다: 방으로 밀려드는 낮은 숨, 천을 지나는 바람, 멀리서 잎이 스치는 소리.
// 숨이 갈릴 때는 유리잔처럼 맑게 번지는 한 음이 울린다.
import { Parts, baked, seeded } from './parts.mjs';
import { once } from './take.mjs';

export const prepare = once(new URL('../assets/curtain/wind.mp3', import.meta.url));

const echo = (ac) => baked(ac, '창가', 3, (d, sr, c) => {
  const r = seeded(51 + c * 19);
  let lp = 0;
  for (let i = 0; i < d.length; i += 1) {
    const t = i / sr;
    lp += ((r() * 2 - 1) - lp) * (0.08 + 0.34 * Math.exp(-t * 2.4));
    d[i] = lp * Math.exp(-t * 6.9 / 2.8) * Math.min(1, t / 0.03);
  }
});
/** 방에 들기 전에 울림을 셈해 둔다 */
export const warm = (ac) => { echo(ac); };

export class WindSound extends Parts {
  constructor(ac, out) {
    super(ac, out, 1);
    this.room = this.space(echo(ac), 0.8);
    this.wind = this.gain(0);
    this.wind.connect(this.out);

    this.lowF = this.filter('lowpass', 520, 0.5);
    this.low = this.gain(0);
    this.lowF.connect(this.low);
    this.low.connect(this.wind);

    this.airF = this.filter('lowpass', 1200, 0.5);
    this.air = this.gain(0);
    const left = this.pan(-0.12);
    this.airF.connect(this.air);
    this.air.connect(left);
    left.connect(this.wind);

    const bright = this.filter('highpass', 1500, 0.5);
    const soft = this.filter('lowpass', 4600, 0.5);
    this.leaf = this.gain(0);
    const right = this.pan(0.38);
    const far = this.gain(0.4);
    bright.connect(soft);
    soft.connect(this.leaf);
    this.leaf.connect(right);
    this.led.push(this.low.gain, this.air.gain, this.airF.frequency, this.leaf.gain);
    right.connect(this.wind);
    right.connect(far);
    far.connect(this.room);

    this.rubF = this.band(900, 0.5);
    this.rubV = this.gain(0);
    this.rubP = this.pan(0);
    this.rubF.output.connect(this.rubV);
    this.rubV.connect(this.rubP);
    this.rubP.connect(this.out);

    this.bright = bright;
    this.ready = prepare().then(() => this.fill());
  }

  /** 받아 둔 녹음을 방에 잇는다. 방이 열릴 때 받지 못했어도 숨이 흐르는 사이에 받아지면 그때 이어진다 */
  fill() {
    const b = prepare.got;
    if (this.full || this.over || !b) return;
    this.full = true;
    this.loop(b, this.lowF, { rate: 0.74, at: 3.1 });
    this.loop(b, this.airF, { rate: 0.96, at: 8.6 });
    this.loop(b, this.bright, { rate: 1.12, at: 13.2 });
    this.loop(b, this.rubF.input, { rate: 1.3, at: 5.5 });
    this.wind.gain.setTargetAtTime(0.52, this.now, 0.3);
  }

  /**
   * amount는 숨의 찬 정도, flow는 드나드는 세기, rising은 들숨인지. when초 뒤의 크기를 미리 적을 수 있다.
   * 들숨은 바람이 다가오며 밝아지고, 날숨은 멀어지며 잎을 쓸고 간다
   */
  breath({ rising, amount, flow, level = 1 }, when = 0) {
    this.fill();
    const t = this.now + when;
    this.low.gain.setTargetAtTime(level * (0.1 + flow * (rising ? 0.7 : 0.52)), t, 0.28);
    this.air.gain.setTargetAtTime(level * (0.05 + flow * (rising ? 0.62 : 0.5)), t, 0.28);
    this.airF.frequency.setTargetAtTime(900 + (rising ? 1500 : 1000) * amount, t, 0.3);
    this.leaf.gain.setTargetAtTime(level * (0.03 + flow * (rising ? 0.14 : 0.34) * (0.4 + 0.6 * amount)), t, 0.35);
  }

  /** 손끝이 천을 스치는 소리. speed는 1초에 간 거리(px), x는 화면 왼쪽(0)에서 오른쪽(1) */
  rub(speed, x) {
    const t = this.now;
    this.rubV.gain.setTargetAtTime(Math.min(1, speed / 700) ** 0.8 * 0.22, t, 0.08);
    this.rubF.to(600 + Math.min(700, speed * 0.8), t, 0.1);
    this.lean(this.rubP, x);
  }

  touch() { this.tap(104, 58, 0.16, 0.36); }

  /** 유리잔 가장자리를 스친 듯 천천히 피어나는 한 음 */
  chime(f = 523.25, level = 0.1, when = 0) {
    const { ac } = this;
    const t = this.now + when;
    const p = this.pan(0.15);
    const dry = this.gain(0.55);
    const wet = this.gain(1.1);
    p.connect(dry);
    dry.connect(this.out);
    p.connect(wet);
    wet.connect(this.room);
    for (const [m, a, up, down] of [[1, 1, 0.1, 3.4], [1.003, 0.5, 0.16, 3], [2, 0.13, 0.07, 1.8], [3.01, 0.035, 0.05, 1]]) {
      const o = ac.createOscillator();
      const v = ac.createGain();
      o.frequency.value = f * m;
      v.gain.setValueAtTime(0, t);
      v.gain.setTargetAtTime(level * a, t, up / 2);
      v.gain.setTargetAtTime(0, t + up * 2, down / 5);
      o.connect(v);
      v.connect(p);
      this.book(o, t);
      o.stop(t + down * 1.5);
    }
  }
}
