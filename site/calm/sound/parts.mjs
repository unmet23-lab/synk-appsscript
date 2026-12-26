// 방들의 소리가 함께 쓰는 부품. 소리 장치(ac)는 앱에 하나뿐이고, 방은 들어올 때 제 소리를 꽂고 나갈 때 뽑는다.
export const seeded = (seed) => { let s = seed; return () => { s = (s * 48271) % 2147483647; return s / 2147483647; }; };

const kept = new Map();
/** 몇 초짜리 소리를 난수로 한 번만 셈해 두고 다시 쓴다. fill(칸, 1초의 칸 수, 왼쪽인지 오른쪽인지) */
export function baked(ac, name, seconds, fill, sides = 2) {
  const key = `${name}@${ac.sampleRate}`;
  if (!kept.has(key)) {
    const b = ac.createBuffer(sides, Math.round(ac.sampleRate * seconds), ac.sampleRate);
    for (let c = 0; c < sides; c += 1) fill(b.getChannelData(c), ac.sampleRate, c);
    kept.set(key, b);
  }
  return kept.get(key);
}

export class Parts {
  constructor(ac, out, level = 1) {
    this.ac = ac;
    this.over = false;
    this.running = [];
    this.waiting = []; // 때를 적어 둔 소리
    this.led = []; // 숨을 따라 움직이는 값
    this.out = this.gain(level);
    this.out.connect(out);
  }

  get now() { return this.ac.currentTime; }

  gain(v = 1) {
    const n = this.ac.createGain();
    n.gain.value = v;
    return n;
  }

  filter(type, f, q = 0.7, gain = 0) {
    const n = this.ac.createBiquadFilter();
    n.type = type;
    n.frequency.value = f;
    n.Q.value = q;
    n.gain.value = gain;
    return n;
  }

  pan(v = 0) {
    if (!this.ac.createStereoPanner) return this.gain(1);
    const n = this.ac.createStereoPanner();
    n.pan.value = v;
    return n;
  }

  /** 소리를 화면의 자리(왼쪽 0, 오른쪽 1)로 옮긴다. 손이 창 밖으로 나가도 끝에 머문다 */
  lean(node, x) { node.pan?.setTargetAtTime((Math.min(1, Math.max(0, x)) - 0.5) * 1.1, this.now, 0.08); }

  /** 가운데 높이 f 둘레만 지나가게 한다. 아래를 깎는 것과 위를 깎는 것 한 쌍이고, q가 클수록 폭이 좁다 */
  band(f, q) {
    const half = 1 / (2 * q);
    const mid = Math.sqrt(1 + half * half);
    const low = this.filter('highpass', f * (mid - half), -6);
    const high = this.filter('lowpass', f * (mid + half), -6);
    low.connect(high);
    return {
      input: low,
      output: high,
      params: [low.frequency, high.frequency],
      to: (next, t, tau) => {
        low.frequency.setTargetAtTime(next * (mid - half), t, tau);
        high.frequency.setTargetAtTime(next * (mid + half), t, tau);
      },
    };
  }

  /** 방의 울림. echo는 baked로 셈해 둔 울림이다 */
  space(echo, wet) {
    const room = this.ac.createConvolver();
    room.buffer = echo;
    const v = this.gain(wet);
    room.connect(v);
    v.connect(this.out);
    return room;
  }

  /** 끝없이 되풀이하는 소리 */
  loop(buffer, to, { rate = 1, at = 0, end = 0 } = {}) {
    const s = this.ac.createBufferSource();
    s.buffer = buffer;
    s.loop = true;
    if (end) s.loopEnd = end;
    s.playbackRate.value = rate;
    s.connect(to);
    s.start(0, at);
    this.running.push(s);
    return s;
  }

  tone(type, to, detune = 0) {
    const o = this.ac.createOscillator();
    o.type = type;
    o.detune.value = detune;
    o.connect(to);
    o.start();
    this.running.push(o);
    return o;
  }

  /** t초에 나게 적은 소리. 나기 전에 숨을 멈추면 거둔다 */
  book(node, t) {
    if (this.waiting.length > 60) this.waiting = this.waiting.filter((w) => w.t > this.now);
    this.waiting.push({ node, t });
    node.start(t);
  }

  /** 아직 나지 않은 소리를 거둔다. 미리 적어 둔 소리가 멈춘 사이에 숨보다 앞서 가지 않게 한다 */
  flush() {
    const t = this.now;
    for (const w of this.waiting) if (w.t > t) { try { w.node.stop(); } catch (_) { /* 이미 끝난 소리 */ } }
    this.waiting = [];
    for (const p of this.led) p.cancelScheduledValues(t + 0.001);
    return t;
  }

  /** 손끝이 닿는 낮고 폭신한 소리 */
  tap(from, to, level, seconds) {
    const { ac, now: t } = this;
    const o = ac.createOscillator();
    const v = ac.createGain();
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + seconds * 0.5);
    v.gain.setValueAtTime(0, t);
    v.gain.linearRampToValueAtTime(level, t + 0.016);
    v.gain.exponentialRampToValueAtTime(0.0007, t + seconds);
    o.connect(v);
    v.connect(this.out);
    o.start(t);
    o.stop(t + seconds + 0.04);
  }

  /** 방을 나갔다. 되풀이하던 소리를 끝내고 장치에서 뽑는다 */
  stop() {
    if (this.over) return;
    this.over = true;
    for (const s of this.running) { try { s.stop(); s.disconnect(); } catch (_) { /* 이미 끝난 소리 */ } }
    this.running = [];
    this.out.disconnect();
  }
}
