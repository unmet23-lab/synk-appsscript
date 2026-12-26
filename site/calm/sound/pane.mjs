// 서린 창의 소리 셋: 손끝이 젖은 유리를 스치는 소리, 입김이 서리는 소리, 처마 끝 풍경. 셋 다 소리 파일 한 벌씩이고 셈으로 지어내지 않는다.
// 손이 움직이는 동안만 나고 멈추면 함께 멎는다. 바탕에 끝없이 도는 소리는 없다.
import { clamp } from '../room/math.mjs';
import { Parts } from './parts.mjs';

const FILES = { rub: './assets/window/rub.mp3', breath: './assets/window/breath.mp3', bell: './assets/window/bell.mp3' };
const LEVEL = { rub: 0.525, breath: 0.625, bell: 0.775 };
let asked = null;
let got = null; // 풀어 둔 소리

async function fetchOne(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`소리를 받지 못했습니다(${res.status})`);
  const Offline = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext; // 소리를 내지 않는 셈판이라 손이 닿기 전에도 풀 수 있다
  return new Offline(2, 1, 44100).decodeAudioData(await res.arrayBuffer());
}
/** 소리를 받아 풀어 둔다. 못 받았으면 다음에 다시 받는다 */
export function prepare() {
  asked ||= Promise.all(Object.entries(FILES).map(async ([name, url]) => [name, await fetchOne(url)]))
    .then((all) => { got = Object.fromEntries(all); return got; }, (error) => { asked = null; throw error; });
  return asked;
}

/** 화면의 왼쪽 끝 0, 오른쪽 끝 1을 좌우의 소리 자리로 */
const side = (x) => clamp((x - 0.5) * 0.9, -0.45, 0.45);

export class PaneSound extends Parts {
  constructor(ac, out) {
    super(ac, out);
    this.hands = new Map(); // 지금 스치고 있는 손끝
    this.air = null;
    this.last = null;
    this.rung = 0; // 풍경이 운 횟수
  }

  get full() { return Boolean(got); }

  play(buffer, level, x, loop = false) {
    const [v, p] = [this.gain(0), this.pan(side(x))];
    const src = this.ac.createBufferSource();
    src.buffer = buffer;
    src.loop = loop;
    src.connect(v);
    v.connect(p);
    p.connect(this.out);
    src.onended = () => p.disconnect();
    return { src, v, p, level };
  }

  /** 손끝 하나. speed는 화면 짧은 변의 길이를 1로 본 1초의 빠르기, x는 0(왼쪽)에서 1(오른쪽), fog는 거기 서린 김(맑은 데서는 거의 소리가 없다) */
  slide(id, speed, x, fog = 1) {
    if (!got) return;
    const { now: t } = this;
    let h = this.hands.get(id);
    if (!h) {
      h = { ...this.play(got.rub, LEVEL.rub, x, true), loud: 0 };
      h.src.start(t, Math.random() * Math.max(0.1, got.rub.duration - 0.5));
      this.hands.set(id, h);
    }
    const loud = clamp(speed / 2.6) ** 0.62 * (0.18 + 0.82 * fog);
    h.v.gain.setTargetAtTime(loud * h.level, t, loud > h.loud ? 0.03 : 0.075);
    h.src.playbackRate.setTargetAtTime(0.9 + 0.16 * clamp(speed / 3.4), t, 0.09);
    h.p.pan?.setTargetAtTime(side(x), t, 0.06);
    h.loud = loud;
  }

  /** 손끝을 뗐다. 장치가 잠든 사이에 떼었어도, 깨어났을 때 스치던 소리가 남지 않는다 */
  lift(id) {
    const h = this.hands.get(id);
    if (!h) return;
    this.hands.delete(id);
    const { now: t } = this;
    h.v.gain.cancelScheduledValues(t);
    h.v.gain.setTargetAtTime(0, t, 0.05);
    h.src.stop(t + 0.5);
  }

  /** 입김. 손을 대고 있는 동안 이어지고, 떼면 그 자리에서 잦아든다 */
  blow(x = 0.5) {
    if (!got || this.air) return;
    const { now: t } = this;
    const air = this.play(got.breath, LEVEL.breath, x);
    air.v.gain.setValueAtTime(0, t);
    air.v.gain.linearRampToValueAtTime(air.level, t + 0.25);
    air.src.start(t);
    this.air = air;
  }

  hush() {
    if (!this.air) return;
    const { now: t } = this;
    const { v, src } = this.air;
    this.air = null;
    v.gain.cancelScheduledValues(t);
    v.gain.setTargetAtTime(0, t, 0.22);
    src.stop(t + 1.4);
  }

  /** 풍경 한 번. far면 서린 창 너머에서 우는 것처럼 높은 소리가 유리에 막힌다 */
  ring(level = 1, x = 0.65, far = false) {
    if (!got) return;
    const { now: t } = this;
    const bell = this.play(got.bell, LEVEL.bell * level, x);
    if (far) {
      const wall = this.filter('lowpass', 1500, 0.4);
      bell.src.disconnect();
      bell.src.connect(wall);
      wall.connect(bell.v);
    }
    bell.v.gain.setValueAtTime(0, t);
    bell.v.gain.linearRampToValueAtTime(bell.level, t + 0.004);
    this.last?.v.gain.setTargetAtTime(0, t, 0.12); // 앞에 운 풍경은 물러난다
    this.last = bell;
    bell.src.start(t);
    this.rung += 1;
  }

  stop() {
    for (const { src } of [...this.hands.values(), this.air, this.last].filter(Boolean)) { try { src.stop(); } catch (_) { /* 이미 끝난 소리 */ } }
    this.hands.clear();
    this.air = this.last = null;
    super.stop();
  }
}
