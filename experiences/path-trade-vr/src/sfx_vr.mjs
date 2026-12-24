// Sounds of a quiet export office (no external files, no device voice). The engine lives in path-vr-shared/sfx_engine.mjs.
import { createSfxEngine } from '../../path-vr-shared/sfx_engine.mjs?v=1';

function officeSounds({ ensureCtx, outNode, noiseBuffer }) {
  // A heavy brass approval stamp landing on paper: low body thump, paper slap and a small metal ring.
  function playStamp() {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime;
    const body = c.createOscillator();
    const bg = c.createGain();
    body.type = 'sine';
    body.frequency.setValueAtTime(120, now);
    body.frequency.exponentialRampToValueAtTime(42, now + 0.18);
    bg.gain.setValueAtTime(0.0001, now);
    bg.gain.exponentialRampToValueAtTime(0.32, now + 0.006);
    bg.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
    body.connect(bg);
    bg.connect(outNode());
    body.start(now);
    body.stop(now + 0.28);

    const slap = c.createBufferSource();
    slap.buffer = noiseBuffer(c, 0.09, (x) => Math.pow(1 - x, 3));
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 900;
    const sg = c.createGain();
    sg.gain.value = 0.22;
    slap.connect(lp);
    lp.connect(sg);
    sg.connect(outNode());
    slap.start(now);

    [1880, 2930].forEach((f, idx) => {
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(f, now + 0.01);
      g.gain.setValueAtTime(0.0001, now + 0.01);
      g.gain.exponentialRampToValueAtTime(idx === 0 ? 0.03 : 0.015, now + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
      o.connect(g);
      g.connect(outNode());
      o.start(now + 0.01);
      o.stop(now + 0.45);
    });
  }

  return { playStamp };
}

export const createVrSfx = () => createSfxEngine({
  ambience: { gain: 0.016, cutoff: 360, notes: [110.0, 164.81, 220.0], partGain: 0.2 },
  stopForgets: false,
  extras: officeSounds
});
