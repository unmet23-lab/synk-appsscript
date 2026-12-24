// The cinema room of the Seoul Gangnam international clinic (patient chart monitor, intake form, care card, extension phone).
// Room, film and headset code: path-vr-shared/cinema_stage.mjs. Only the colours and switches of this workplace are here.
import * as THREE from '../vendor/three.module.js';
import { defineCinemaStage } from '../../path-vr-shared/cinema_stage.mjs?v=1';

export {
  FRONT_Z, HALO_Z, propSpanHalfWidth, fitVerticalFov, horizontalFov, lookStepDeg, fitFontSize, planPosterSwap
} from '../../path-vr-shared/cinema_stage.mjs?v=1';

const stage = defineCinemaStage(THREE, {
  halo: ['#E4C78A', '#7FD1C6', 0.18],
  tension: [1.03, 0.9, 0.7],
  background: 0x0c181c,
  floor: {
    base: '#1b2a2c',
    tiles: ['rgba(255, 255, 255, 0.025)', 'rgba(0, 0, 0, 0.06)'],
    grain: ['#e4c78a', '#7fa9a3'],
    grainAlpha: 0.08,
    grid: 'rgba(8, 16, 18, 0.5)'
  },
  ceiling: { color: 0xd3d6cc, roughness: 0.9 },
  trim: { color: 0xa88f5c, roughness: 0.32, metalness: 0.76 },
  sky: [0xf4f1e8, 0x16282b],
  lamp: 0xffe2b4,
  panel: {
    fill: 'rgba(12, 24, 28, 0.9)',
    line: 'rgba(228, 199, 138, 0.55)',
    title: '#f4f1e8',
    text: '#c8d6d3',
    gold: 'rgba(228, 199, 138, 0.92)',
    button: 'rgba(255,255,255,0.1)',
    buttonLine: 'rgba(127, 209, 198, 0.45)',
    goldText: '#0c181c',
    mutedText: '#a7b8b5',
    buttonText: '#f4f1e8'
  },
  caption: { fill: 'rgba(0, 0, 0, 0.66)', sub: '#bfe9e3' },
  ray: 0x7fd1c6
});

export const { ROOM, CAMERA_POS, uvToWorld } = stage;
export const createMedicalStage = stage.createStage;
