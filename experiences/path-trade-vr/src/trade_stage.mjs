// The cinema room of the export trade desk.
// Room, film and headset code: path-vr-shared/cinema_stage.mjs. Only the colours and switches of this workplace are here.
import * as THREE from '../vendor/three.module.js';
import { defineCinemaStage } from '../../path-vr-shared/cinema_stage.mjs?v=1';

export {
  FRONT_Z, HALO_Z, propSpanHalfWidth, fitVerticalFov, horizontalFov, lookStepDeg, fitFontSize, planPosterSwap
} from '../../path-vr-shared/cinema_stage.mjs?v=1';

const stage = defineCinemaStage(THREE, {
  halo: ['#E2C078'],
  tension: [1.03, 0.9, 0.7],
  background: 0x0e1520,
  floor: {
    base: '#1f2833',
    tiles: ['rgba(255, 255, 255, 0.025)', 'rgba(0, 0, 0, 0.06)'],
    grain: ['#e2c078', '#8a96a6'],
    grainAlpha: 0.08,
    grid: 'rgba(10, 14, 20, 0.5)'
  },
  ceiling: { color: 0xcfc9bc, roughness: 0.9 },
  trim: { color: 0x9c7c45, roughness: 0.34, metalness: 0.78 },
  sky: [0xf6f2e9, 0x1a2230],
  lamp: 0xffe2b4,
  panel: {
    fill: 'rgba(14, 21, 32, 0.9)',
    line: 'rgba(226, 192, 120, 0.55)',
    title: '#f6f2e9',
    text: '#c9cfd8',
    gold: 'rgba(226, 192, 120, 0.92)',
    button: 'rgba(255,255,255,0.1)',
    buttonLine: 'rgba(226, 192, 120, 0.45)',
    goldText: '#0e1520',
    mutedText: '#a3acb9',
    buttonText: '#f6f2e9'
  },
  caption: { fill: 'rgba(0, 0, 0, 0.66)' },
  ray: 0xe2c078
});

export const { ROOM, CAMERA_POS, uvToWorld } = stage;
export const createTradeStage = stage.createStage;
