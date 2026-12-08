// Procedural WebAudio sound engine for the Incheon International Airport Terminal 2 check-in counter
// (no external files, no device voice). Every sound goes through one master gain.

export function createVrSfx() {
  let ctx = null;
  let masterGain = null;
  let muted = false;
  let ambientNodes = null;
  let ambienceWanted = false;

  function ensureCtx() {
    if (muted) return null;
    if (!ctx && typeof window !== 'undefined') {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        ctx = new AC();
        masterGain = ctx.createGain();
        masterGain.gain.value = 1.0;
        masterGain.connect(ctx.destination);
      }
    }
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    if (masterGain && ctx) {
      masterGain.gain.setTargetAtTime(1.0, ctx.currentTime, 0.01);
    }
    return ctx;
  }

  function outNode() {
    return masterGain;
  }

  function noiseBuffer(c, seconds, shape = () => 1) {
    const len = Math.max(1, Math.floor(c.sampleRate * seconds));
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * shape(i / len);
    return buf;
  }

  function startAmbience() {
    ambienceWanted = true;
    const c = ensureCtx();
    if (!c || ambientNodes) return;
    // Soft airy airport concourse bed, quiet enough to stay under speech.
    const master = c.createGain();
    master.gain.value = 0.015;
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 340;
    filter.connect(master);
    master.connect(outNode());
    const oscs = [130.81, 196.0, 261.63].map((freq, idx) => {
      const o = c.createOscillator();
      o.type = idx === 0 ? 'sine' : 'triangle';
      o.frequency.value = freq;
      const g = c.createGain();
      g.gain.value = idx === 0 ? 0.55 : 0.18;
      o.connect(g);
      g.connect(filter);
      o.start();
      return o;
    });
    ambientNodes = { master, oscs };
  }

  function teardownAmbience() {
    if (!ambientNodes) return;
    try {
      for (const o of ambientNodes.oscs) o.stop();
      ambientNodes.master.disconnect();
    } catch {}
    ambientNodes = null;
  }

  function stopAmbience() {
    ambienceWanted = false;
    teardownAmbience();
  }

  function setMuted(next) {
    muted = Boolean(next);
    if (muted) {
      if (masterGain && ctx) masterGain.gain.setTargetAtTime(0.0, ctx.currentTime, 0.008);
      teardownAmbience();
    } else {
      if (masterGain && ctx) masterGain.gain.setTargetAtTime(1.0, ctx.currentTime, 0.01);
      if (ambienceWanted) startAmbience();
    }
    return muted;
  }

  function playTap() {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(640, now);
    o.frequency.exponentialRampToValueAtTime(300, now + 0.045);
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
    o.connect(g);
    g.connect(outNode());
    o.start(now);
    o.stop(now + 0.06);
  }

  function playPaper() {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime;
    const src = c.createBufferSource();
    src.buffer = noiseBuffer(c, 0.18, (x) => Math.sin(x * Math.PI));
    const filt = c.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.value = 1750;
    filt.Q.value = 1.1;
    const g = c.createGain();
    g.gain.value = 0.08;
    src.connect(filt);
    filt.connect(g);
    g.connect(outNode());
    src.start(now);
  }

  function playPhoneClick() {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime;
    [0, 0.07].forEach((offset, idx) => {
      const t = now + offset;
      const src = c.createBufferSource();
      src.buffer = noiseBuffer(c, 0.025, (x) => 1 - x);
      const hp = c.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = idx === 0 ? 2200 : 1600;
      const g = c.createGain();
      g.gain.setValueAtTime(0.12, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
      src.connect(hp);
      hp.connect(g);
      g.connect(outNode());
      src.start(t);
    });
    const t = now + 0.16;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(1046.5, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.05, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    o.connect(g);
    g.connect(outNode());
    o.start(t);
    o.stop(t + 0.18);
  }

  function playTag() {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime;
    const slide = c.createBufferSource();
    slide.buffer = noiseBuffer(c, 0.16, (x) => Math.sin(x * Math.PI) * (1 - x * 0.4));
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2600;
    bp.Q.value = 0.9;
    const sg = c.createGain();
    sg.gain.value = 0.07;
    slide.connect(bp);
    bp.connect(sg);
    sg.connect(outNode());
    slide.start(now);

    [1318.5, 1975.5].forEach((f, idx) => {
      const t = now + 0.12 + idx * 0.09;
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(idx === 0 ? 0.05 : 0.035, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
      o.connect(g);
      g.connect(outNode());
      o.start(t);
      o.stop(t + 0.52);
    });
  }

  function playWarn() {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime;
    [320, 260].forEach((f, idx) => {
      const t = now + idx * 0.1;
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.1, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
      o.connect(g);
      g.connect(outNode());
      o.start(t);
      o.stop(t + 0.15);
    });
  }

  function playSuccess() {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
      const t = now + idx * 0.08;
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.09, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
      o.connect(g);
      g.connect(outNode());
      o.start(t);
      o.stop(t + 0.48);
    });
  }

  function playPhoneRing() {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime;
    [0, 1.1].forEach((offset) => {
      [0, 0.3].forEach((inner) => {
        const t = now + offset + inner;
        const g = c.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.026, t + 0.03);
        g.gain.setValueAtTime(0.026, t + 0.2);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
        const lp = c.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 1500;
        lp.connect(g);
        g.connect(outNode());
        [480, 620].forEach((f) => {
          const o = c.createOscillator();
          o.type = 'sine';
          o.frequency.setValueAtTime(f, t);
          const mod = c.createOscillator();
          const modGain = c.createGain();
          mod.frequency.value = 18;
          modGain.gain.value = 5;
          mod.connect(modGain);
          modGain.connect(o.frequency);
          o.connect(lp);
          o.start(t);
          mod.start(t);
          o.stop(t + 0.28);
          mod.stop(t + 0.28);
        });
      });
    });
  }

  function playTensionPulse() {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime;
    [0, 0.22].forEach((offset, idx) => {
      const t = now + offset;
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(idx === 0 ? 62 : 54, t);
      o.frequency.exponentialRampToValueAtTime(40, t + 0.16);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(idx === 0 ? 0.11 : 0.07, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
      o.connect(g);
      g.connect(outNode());
      o.start(t);
      o.stop(t + 0.22);
    });
    const tick = c.createOscillator();
    const tg = c.createGain();
    tick.type = 'triangle';
    tick.frequency.setValueAtTime(2400, now + 0.5);
    tg.gain.setValueAtTime(0.0001, now + 0.5);
    tg.gain.exponentialRampToValueAtTime(0.018, now + 0.502);
    tg.gain.exponentialRampToValueAtTime(0.0001, now + 0.53);
    tick.connect(tg);
    tg.connect(outNode());
    tick.start(now + 0.5);
    tick.stop(now + 0.55);
  }

  function playBadge() {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime;
    [698.46, 1046.5, 1396.91, 1567.98].forEach((f, idx) => {
      const t = now + idx * 0.07;
      [1, 2.01].forEach((mult, k) => {
        const o = c.createOscillator();
        const g = c.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(f * mult, t);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(k === 0 ? 0.06 : 0.014, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
        o.connect(g);
        g.connect(outNode());
        o.start(t);
        o.stop(t + 0.95);
      });
    });
  }

  return {
    get muted() { return muted; },
    setMuted,
    startAmbience,
    stopAmbience,
    playTap,
    playPaper,
    playPhoneClick,
    playTag,
    playWarn,
    playSuccess,
    playPhoneRing,
    playTensionPulse,
    playBadge
  };
}
