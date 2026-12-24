// Procedural WebAudio 5-star hotel sounds (zero external files, zero device TTS). The engine lives in
// path-vr-shared/sfx_engine.mjs; the desk bell, the key encoder and the radio belong to the hotel only.
import { createSfxEngine } from '../../path-vr-shared/sfx_engine.mjs?v=1';

function hotelSounds({ ensureCtx, outNode }) {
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

  return { playBell, playEncode, playRadio };
}

export function createVrSfx() {
  const engine = createSfxEngine({
    ambience: { gain: 0.018, cutoff: 340, notes: [130.81, 196.0, 246.94], partGain: 0.22 },
    paper: { seconds: 0.14, freq: 1400, q: 1.2 },
    ring: { gap: 1.15, inner: 0.32, gain: 0.022, hold: 0.22, fade: 0.28, end: 0.3, cutoff: 1300, notes: [440, 480], warble: 20, depth: 6 },
    badge: [783.99, 1174.66, 1567.98, 1760],
    stopForgets: false,
    extras: hotelSounds
  });
  // A passport slides across the counter; the lobby phone rings softly under the dialogue.
  // The engine object is extended in place: `muted` is a live getter that a spread would freeze.
  return Object.assign(engine, { playPassport: engine.playPaper, playPhoneSoft: engine.playPhoneRing });
}
