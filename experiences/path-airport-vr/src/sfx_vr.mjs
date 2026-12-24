// Sounds of a soft airy airport concourse (no external files, no device voice). The engine lives in path-vr-shared/sfx_engine.mjs.
import { createSfxEngine, cardChime } from '../../path-vr-shared/sfx_engine.mjs?v=1';

export const createVrSfx = () => createSfxEngine({
  ambience: { gain: 0.015, cutoff: 340, notes: [130.81, 196.0, 261.63], partGain: 0.18 },
  tap: [640, 300],
  paper: { seconds: 0.18, freq: 1750, q: 1.1 },
  extras: (tools) => ({ playTag: cardChime(tools) })
});
