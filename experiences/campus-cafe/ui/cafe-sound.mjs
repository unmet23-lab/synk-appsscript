// 소리 파일 없이 Web Audio로 만드는 작은 효과음(설계 13-11): 문 종, 컵 놓기, 종이 넘김, 비 오는 날 옅은 빗소리.
// 소리 문맥은 사용자가 처음 누른 뒤에만 만든다(자동 재생 막힘을 피한다). 위 띠에서 끌 수 있다.

export function createSound({ on = true } = {}) {
  let ctx = null;
  let enabled = on;
  let rainWanted = false;
  let rainNode = null;
  let noiseBuf = null;
  let master = null; // 모든 소리가 지나는 마지막 음량. 끄면 이미 예약된 음까지 함께 줄인다.

  function context(create) {
    if (!enabled) return null;
    if (!ctx && create) {
      const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!AC) return null;
      try {
        ctx = new AC();
        master = ctx.createGain();
        master.connect(ctx.destination);
      } catch {
        return null;
      }
    }
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }

  function noise(c) {
    if (noiseBuf) return noiseBuf;
    const len = c.sampleRate * 2;
    noiseBuf = c.createBuffer(1, len, c.sampleRate);
    const d = noiseBuf.getChannelData(0);
    let seed = 1234567;
    for (let i = 0; i < len; i++) {
      seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; // 32비트 곱(그냥 곱하면 정밀도를 잃어 짧은 주기가 생긴다)
      d[i] = (seed / 4294967296) * 2 - 1;
    }
    return noiseBuf;
  }

  function tone(c, freq, t, dur, gain, type = 'sine') {
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(master || c.destination);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  function burst(c, t, dur, gain, f1, f2 = f1) {
    const src = c.createBufferSource();
    src.buffer = noise(c);
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.2;
    bp.frequency.setValueAtTime(f1, t);
    bp.frequency.linearRampToValueAtTime(f2, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(bp).connect(g).connect(master || c.destination);
    src.start(t, Math.random() * 1.5);
    src.stop(t + dur + 0.05);
  }

  function startRain() {
    const c = context(false);
    if (!c || rainNode) return;
    const src = c.createBufferSource();
    src.buffer = noise(c);
    src.loop = true;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1400;
    const hp = c.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 260;
    const g = c.createGain();
    g.gain.setValueAtTime(0, c.currentTime);
    g.gain.linearRampToValueAtTime(0.016, c.currentTime + 1.2);
    src.connect(lp).connect(hp).connect(g).connect(master || c.destination);
    src.start();
    rainNode = { src, g };
  }

  function stopRain() {
    if (!rainNode || !ctx) return;
    const { src, g } = rainNode;
    rainNode = null;
    try {
      g.gain.cancelScheduledValues(ctx.currentTime);
      g.gain.setValueAtTime(g.gain.value, ctx.currentTime);
      g.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.6);
      src.stop(ctx.currentTime + 0.7);
    } catch {
      /* 이미 멈췄다 */
    }
  }

  return {
    get on() {
      return enabled;
    },
    set(v) {
      enabled = !!v;
      if (master && ctx) {
        master.gain.cancelScheduledValues(ctx.currentTime);
        master.gain.setValueAtTime(enabled ? 1 : 0, ctx.currentTime);
      }
      if (!enabled) stopRain();
      else {
        context(true);
        if (rainWanted) startRain();
      }
    },
    /** 사용자가 누른 직후에 부른다. */
    wake() {
      if (!context(true)) return;
      if (rainWanted) startRain();
    },
    chime() {
      const c = context(false);
      if (!c) return;
      const t = c.currentTime + 0.02;
      tone(c, 1318.5, t, 1.1, 0.045);
      tone(c, 987.8, t + 0.16, 1.3, 0.04);
    },
    cup() {
      const c = context(false);
      if (!c) return;
      const t = c.currentTime + 0.01;
      tone(c, 170, t, 0.12, 0.08, 'triangle');
      burst(c, t, 0.05, 0.05, 2600);
    },
    paper() {
      const c = context(false);
      if (!c) return;
      burst(c, c.currentTime + 0.01, 0.26, 0.03, 1800, 4200);
    },
    rain(want) {
      rainWanted = !!want;
      if (rainWanted) startRain();
      else stopRain();
    },
  };
}
