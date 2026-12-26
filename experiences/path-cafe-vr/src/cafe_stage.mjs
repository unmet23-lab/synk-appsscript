// The cinema room of the Yeonnam-dong specialty cafe.
// Room, film and headset code: path-vr-shared/cinema_stage.mjs. Only the colours and switches of this workplace are here.
import * as THREE from '../vendor/three.module.js';
import { defineCinemaStage } from '../../path-vr-shared/cinema_stage.mjs?v=2';

export {
  FRONT_Z, HALO_Z, propSpanHalfWidth, fitVerticalFov, horizontalFov, lookStepDeg, fitFontSize, planPosterSwap
} from '../../path-vr-shared/cinema_stage.mjs?v=2';

const stage = defineCinemaStage(THREE, {
  halo: ['#E2A86B', '#8FC7AD', 0.14],
  tension: [1.04, 0.89, 0.78],
  background: 0x16110e,
  floor: {
    base: '#33242b',
    tiles: ['rgba(255, 240, 232, 0.03)', 'rgba(18, 10, 16, 0.07)'],
    grain: ['#e2a86b', '#c9a989'],
    grainAlpha: 0.09,
    grid: 'rgba(20, 12, 18, 0.5)'
  },
  ceiling: { color: 0xe3d6ce, roughness: 0.9 },
  trim: { color: 0xc2937b, roughness: 0.3, metalness: 0.78 },
  sky: [0xf8f2ee, 0x2a1a25],
  lamp: 0xffdfc8,
  panel: {
    fill: 'rgba(26, 17, 24, 0.92)',
    line: 'rgba(238, 191, 163, 0.58)',
    title: '#f8f2ee',
    text: '#dfd0ca',
    gold: 'rgba(238, 191, 163, 0.94)',
    button: 'rgba(255,255,255,0.11)',
    buttonLine: 'rgba(156, 219, 209, 0.48)',
    goldText: '#16110e',
    mutedText: '#b8a8a4',
    buttonText: '#f8f2ee'
  },
  caption: { fill: 'rgba(16, 10, 15, 0.72)', sub: '#cef0ea' },
  ray: 0x8fc7ad,
  // A line that returns to the same film pauses first, then plays from the start.
  pauseBeforeReplay: true
});

export const { ROOM, CAMERA_POS, uvToWorld } = stage;
export const createCafeStage = stage.createStage;
