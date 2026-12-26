// The cinema room of the hotel front desk.
// Room, film and headset code: path-vr-shared/cinema_stage.mjs. Only the colours and switches of this workplace are here.
import * as THREE from '../vendor/three.module.js';
import { defineCinemaStage } from '../../path-vr-shared/cinema_stage.mjs?v=2';

export {
  FRONT_Z, HALO_Z, propSpanHalfWidth, fitVerticalFov, horizontalFov, lookStepDeg, fitFontSize, planPosterSwap
} from '../../path-vr-shared/cinema_stage.mjs?v=2';

function paintMarble(g) {
  g.fillStyle = '#3b3530';
  g.fillRect(0, 0, 512, 512);
  g.globalAlpha = 0.16;
  for (let i = 0; i < 26; i++) {
    g.strokeStyle = i % 3 === 0 ? '#d8ccb9' : '#8e8173';
    g.lineWidth = 0.6 + Math.random() * 1.8;
    g.beginPath();
    let x = Math.random() * 512;
    let y = 0;
    g.moveTo(x, y);
    while (y < 512) {
      x += (Math.random() - 0.5) * 34;
      y += 18 + Math.random() * 22;
      g.lineTo(x, y);
    }
    g.stroke();
  }
}

const stage = defineCinemaStage(THREE, {
  cy: 1.5,
  halo: ['#E8C680'],
  tension: [1.02, 0.9, 0.72],
  background: 0x0b0907,
  floor: { paint: paintMarble, roughness: 0.35, metalness: 0.05 },
  ceiling: { color: 0xb9a98f, roughness: 0.92 },
  trim: { color: 0x6b4a2c, roughness: 0.38, metalness: 0.72 },
  sky: [0xfff1dc, 0x2a2118],
  lamp: 0xffd9a6,
  panel: {
    fill: 'rgba(18, 14, 10, 0.86)',
    line: 'rgba(232, 198, 128, 0.55)',
    title: '#f6efe2',
    text: '#cbbfae',
    gold: 'rgba(232, 198, 128, 0.92)',
    button: 'rgba(255,255,255,0.1)',
    buttonLine: 'rgba(232, 198, 128, 0.45)',
    goldText: '#1a140d',
    mutedText: '#9c917f',
    buttonText: '#f6efe2'
  },
  caption: { fill: 'rgba(0, 0, 0, 0.66)' },
  ray: 0xe8c680,
  minLabel: 20,
  squeezeText: false
});

export const { ROOM, CAMERA_POS, uvToWorld } = stage;
export const createCinemaStage = stage.createStage;
