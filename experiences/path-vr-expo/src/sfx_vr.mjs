// Procedural WebAudio 5-star hotel sound engine (zero external files, zero device TTS).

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
    return masterGain || ctx?.destination;
  }

  function startAmbience() {
    ambienceWanted = true;
    const c = ensureCtx();
    if (!c || ambientNodes) return;
    // Ultra-subtle warm 5-star hotel lobby harmonic pad (quiet, never intrusive)
    const master = c.createGain();
    master.gain.value = 0.018;
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 340;
    filter.connect(master);
    master.connect(outNode());

    const oscs = [130.81, 196.0, 246.94].map((freq, idx) => {
      const o = c.createOscillator();
      o.type = idx === 0 ? 'sine' : 'triangle';
      o.frequency.value = freq;
      const g = c.createGain();
      g.gain.value = idx === 0 ? 0.55 : 0.22;
      o.connect(g);
      g.connect(filter);
      o.start();
      return o;
    });
    ambientNodes = { master, oscs };
  }

  function stopAmbience() {
    if (!ambientNodes) return;
    try {
      for (const o of ambientNodes.oscs) o.stop();
      ambientNodes.master.disconnect();
    } catch {}
    ambientNodes = null;
  }

  function setMuted(next) {
    muted = Boolean(next);
    if (muted) {
      if (masterGain && ctx) {
        masterGain.gain.setTargetAtTime(0.0, ctx.currentTime, 0.008);
      }
      stopAmbience();
    } else {
      if (masterGain && ctx) {
        masterGain.gain.setTargetAtTime(1.0, ctx.currentTime, 0.01);
      }
      if (ambienceWanted) startAmbience();
    }
    return muted;
  }

  function playBell() {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime;
    // Authentic solid brass reception desk bell partials
    const partials = [
      { f: 2093, g: 0.22, d: 1.85 },
      { f: 4186, g: 0.11, d: 1.15 },
      { f: 5620, g: 0.06, d: 0.72 },
      { f: 7340, g: 0.03, d: 0.35 }
    ];
    for (const p of partials) {
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(p.f, now);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(p.g, now + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, now + p.d);
      o.connect(g);
      g.connect(outNode());
      o.start(now);
      o.stop(now + p.d + 0.02);
    }
  }

  function playTap() {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(620, now);
    o.frequency.exponentialRampToValueAtTime(280, now + 0.045);
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
    o.connect(g);
    g.connect(outNode());
    o.start(now);
    o.stop(now + 0.06);
  }

  function playPassport() {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime;
    const len = Math.floor(c.sampleRate * 0.14);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.sin((i / len) * Math.PI);
    }
    const src = c.createBufferSource();
    src.buffer = buf;
    const filt = c.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.value = 1400;
    filt.Q.value = 1.2;
    const g = c.createGain();
    g.gain.value = 0.08;
    src.connect(filt);
    filt.connect(g);
    g.connect(outNode());
    src.start(now);
  }

  function playEncode() {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime;
    const notes = [880, 1174.66, 1567.98];
    notes.forEach((f, idx) => {
      const t = now + idx * 0.11;
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.11, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
      o.connect(g);
      g.connect(outNode());
      o.start(t);
      o.stop(t + 0.26);
    });
  }

  function playRadio() {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime;
    // Crisp walkie-talkie chirp + short squelch
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = 'square';
    o.frequency.setValueAtTime(1480, now);
    o.frequency.setValueAtTime(1760, now + 0.055);
    g.gain.setValueAtTime(0.055, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);
    o.connect(g);
    g.connect(outNode());
    o.start(now);
    o.stop(now + 0.14);

    const len = Math.floor(c.sampleRate * 0.12);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * 0.5;
    const n = c.createBufferSource();
    n.buffer = buf;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 2600;
    const ng = c.createGain();
    ng.gain.setValueAtTime(0.03, now + 0.11);
    ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.23);
    n.connect(f);
    f.connect(ng);
    ng.connect(outNode());
    n.start(now + 0.11);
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

  // A front desk phone ringing softly across the lobby: two low double rings, quiet under dialogue.
  function playPhoneSoft() {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime;
    [0, 1.15].forEach((offset) => {
      [0, 0.32].forEach((inner) => {
        const t = now + offset + inner;
        const g = c.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.022, t + 0.03);
        g.gain.setValueAtTime(0.022, t + 0.22);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
        const lp = c.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 1300;
        lp.connect(g);
        g.connect(outNode());
        [440, 480].forEach((f) => {
          const o = c.createOscillator();
          o.type = 'sine';
          o.frequency.setValueAtTime(f, t);
          // A gentle 20 Hz warble like a real bell ringer, far from a shrill beep.
          const mod = c.createOscillator();
          const modGain = c.createGain();
          mod.frequency.value = 20;
          modGain.gain.value = 6;
          mod.connect(modGain);
          modGain.connect(o.frequency);
          o.connect(lp);
          o.start(t);
          mod.start(t);
          o.stop(t + 0.3);
          mod.stop(t + 0.3);
        });
      });
    });
  }

  // One faint low heartbeat with a clock tick, once, when a guest's patience runs low.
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

  // Champagne gold chime for a new badge: a soft major ninth arpeggio with shimmering partials.
  function playBadge() {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime;
    [783.99, 1174.66, 1567.98, 1760].forEach((f, idx) => {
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
    playBell,
    playTap,
    playPassport,
    playEncode,
    playRadio,
    playWarn,
    playSuccess,
    playPhoneSoft,
    playTensionPulse,
    playBadge
  };
}
