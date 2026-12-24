// The cinema room of the Incheon Airport Terminal 2 check-in desk (monitor, passport tray, baggage tag printer, gate intercom phone).
// Room, film and headset code: path-vr-shared/cinema_stage.mjs. Only the colours and switches of this workplace are here.
import * as THREE from '../vendor/three.module.js';
import { defineCinemaStage } from '../../path-vr-shared/cinema_stage.mjs?v=1';

export {
  FRONT_Z, HALO_Z, propSpanHalfWidth, fitVerticalFov, horizontalFov, lookStepDeg, fitFontSize, planPosterSwap
} from '../../path-vr-shared/cinema_stage.mjs?v=1';

const stage = defineCinemaStage(THREE, {
  halo: ['#85C8FF', '#F2CB7A', 0.14],
  tension: [1.04, 0.89, 0.78],
  background: 0x0f121e,
  floor: {
    base: '#162235',
    tiles: ['rgba(214, 238, 255, 0.03)', 'rgba(8, 14, 26, 0.08)'],
    grain: ['#85c8ff', '#a9bdd8'],
    grainAlpha: 0.09,
    grid: 'rgba(10, 18, 32, 0.55)'
  },
  ceiling: { color: 0xd8e6f4, roughness: 0.9 },
  trim: { color: 0x628db8, roughness: 0.32, metalness: 0.72 },
  sky: [0xeaf4ff, 0x162235],
  lamp: 0xdceeff,
  panel: {
    fill: 'rgba(12, 20, 34, 0.94)',
    line: 'rgba(133, 200, 255, 0.58)',
    title: '#eef4fc',
    text: '#c5d3e8',
    gold: 'rgba(133, 200, 255, 0.94)',
    button: 'rgba(255,255,255,0.11)',
    buttonLine: 'rgba(242, 203, 122, 0.52)',
    goldText: '#0c1422',
    mutedText: '#a9bdd8',
    buttonText: '#eef4fc'
  },
  caption: { fill: 'rgba(10, 17, 30, 0.80)', sub: '#fbe5b4' },
  ray: 0x85c8ff,
  // A line that returns to the same film pauses first, then plays from the start.
  pauseBeforeReplay: true,
  muteOutgoing: true
});

export const { ROOM, CAMERA_POS, uvToWorld } = stage;
export const createAirportStage = stage.createStage;
