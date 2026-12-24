// Procedural WebAudio sound engine for every live VR workplace (no external files, no device voice).
// Every sound goes through one master gain, so the sound button mutes all of it at once.

/**
 * ambience: { gain, cutoff, notes, partGain } of the quiet room bed; tap: [from, to] Hz; paper: { seconds, freq, q };
 * ring: soft phone ring shape; badge: the four chime notes.
 * extras(tools): workplace-only sounds built on the same master gain, merged into the returned set.
 */
export function createSfxEngine({
  ambience,
  tap = [620, 280],
  paper = { seconds: 0.18, freq: 1700, q: 1.1 },
  ring = { gap: 1.1, inner: 0.3, gain: 0.026, hold: 0.2, fade: 0.26, end: 0.28, cutoff: 1500, notes: [480, 620], warble: 18, depth: 5 },
  badge = [698.46, 1046.5, 1396.91, 1567.98],
  // Asking for silence also forgets the room bed, so unmuting later does not bring it back.
  stopForgets = true,
  extras = () => ({})
}) {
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
    // A quiet room bed: low hum under a soft open fifth, never in the way of speech.
    const master = c.createGain();
    master.gain.value = ambience.gain;
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = ambience.cutoff;
    filter.connect(master);
    master.connect(outNode());
    const oscs = ambience.notes.map((freq, idx) => {
      const o = c.createOscillator();
      o.type = idx === 0 ? 'sine' : 'triangle';
      o.frequency.value = freq;
      const g = c.createGain();
      g.gain.value = idx === 0 ? 0.55 : ambience.partGain;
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
    if (stopForgets) ambienceWanted = false;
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
    o.frequency.setValueAtTime(tap[0], now);
    o.frequency.exponentialRampToValueAtTime(tap[1], now + 0.045);
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
    o.connect(g);
    g.connect(outNode());
    o.start(now);
    o.stop(now + 0.06);
  }

  // Papers sliding across the desk.
  function playPaper() {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime;
    const src = c.createBufferSource();
    src.buffer = noiseBuffer(c, paper.seconds, (x) => Math.sin(x * Math.PI));
    const filt = c.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.value = paper.freq;
    filt.Q.value = paper.q;
    const g = c.createGain();
    g.gain.value = 0.08;
    src.connect(filt);
    filt.connect(g);
    g.connect(outNode());
    src.start(now);
  }

  // The desk phone handset: a plastic double click and a short line tone.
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

  // A line ringing once on a nearby desk during the rush: two short double rings, quiet under dialogue.
  function playPhoneRing() {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime;
    [0, ring.gap].forEach((offset) => {
      [0, ring.inner].forEach((inner) => {
        const t = now + offset + inner;
        const g = c.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(ring.gain, t + 0.03);
        g.gain.setValueAtTime(ring.gain, t + ring.hold);
        g.gain.exponentialRampToValueAtTime(0.0001, t + ring.fade);
        const lp = c.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = ring.cutoff;
        lp.connect(g);
        g.connect(outNode());
        ring.notes.forEach((f) => {
          const o = c.createOscillator();
          o.type = 'sine';
          o.frequency.setValueAtTime(f, t);
          const mod = c.createOscillator();
          const modGain = c.createGain();
          mod.frequency.value = ring.warble;
          modGain.gain.value = ring.depth;
          mod.connect(modGain);
          modGain.connect(o.frequency);
          o.connect(lp);
          o.start(t);
          mod.start(t);
          o.stop(t + ring.end);
          mod.stop(t + ring.end);
        });
      });
    });
  }

  // One faint low heartbeat with a clock tick, once, when the waiting person's patience runs low.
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

  // Warm chime for a new badge: a soft rising arpeggio with light partials.
  function playBadge() {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime;
    badge.forEach((f, idx) => {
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
    playWarn,
    playSuccess,
    playPhoneRing,
    playTensionPulse,
    playBadge,
    ...extras({ ensureCtx, outNode, noiseBuffer })
  };
}

// A card handed across the desk: a soft card slide and a clear two note glass chime.
export function cardChime({ ensureCtx, outNode, noiseBuffer }) {
  return function playCardChime() {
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
  };
}
