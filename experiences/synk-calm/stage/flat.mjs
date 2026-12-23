// 납작한 붓. WebGL2가 없는 기기에서 젤리 붓(painter.mjs)과 같은 자료를 받아 2D 그림판에 그린다.
// 같은 그림을 세로로 얇게 썰어 휜 몸에 붙인다. 눌린 자리의 명암만 빠지고 모양과 색, 구슬은 그대로다.
import { FLOOR_ROWS, SHEET_ROWS } from './shape.mjs';
import { picture } from './art.mjs';

const ROWS = 640;
const wrap = (u) => u - Math.floor(u);

export function createFlatPainter(canvas, { art, background = [10, 10, 10], onPicture = null }) {
  const pen = canvas.getContext('2d', { alpha: false });
  if (!pen) return null;
  const rows = new Float32Array(ROWS * 16);
  let names = [];
  let w = 1;
  let images = new Map();
  let ball = null;
  const cell = (row, i, k) => rows[row * ROWS * 4 + i * 4 + k];
  const pool = document.createElement('canvas'); // 바닥 빛은 작은 판에 모아 그린 뒤 한 번에 펼친다
  pool.width = 256; pool.height = 24;
  const dip = pool.getContext('2d');
  const fade = dip.createLinearGradient(0, 0, 0, 24);
  for (const [at, v] of [[0, 0], [0.1, 0.81], [0.25, 0.56], [0.5, 0.25], [0.75, 0.06], [1, 0]]) fade.addColorStop(at, `rgb(${v * 255} ${v * 255} ${v * 255})`);

  /** 바닥에 고인 빛. 젤리에서 멀어질수록 빨리 스러진다 */
  function puddle(b, floor, power) {
    const x0 = cell(0, b.from, 0);
    const span = cell(0, b.to - 1, 0) - x0;
    if (span < 1) return;
    const k = pool.width / span;
    dip.globalCompositeOperation = 'source-over';
    dip.globalAlpha = 1;
    dip.fillStyle = '#000';
    dip.fillRect(0, 0, 256, 24);
    for (const slot of [1, 2]) {
      for (let i = b.from; i < b.to - 1; i += 1) {
        const im = images.get(names[cell(slot, i, 3)]);
        const mix = cell(3, i, 0);
        const show = slot === 2 ? mix : mix > 0.999 ? 0 : 1;
        if (!im || show < 0.004) continue;
        const u0 = Math.min(wrap(cell(slot, i, 0)) * w, w - 1);
        const du = Math.max(0.5, Math.min((cell(slot, i + 1, 0) - cell(slot, i, 0)) * w, w - u0));
        dip.globalAlpha = show * cell(3, i, 1);
        dip.drawImage(im, u0, FLOOR_ROWS[0] * SHEET_ROWS, du, 55, (cell(0, i, 0) - x0) * k, 0, (cell(0, i + 1, 0) - cell(0, i, 0)) * k + 1, 24);
      }
    }
    dip.globalAlpha = 1;
    dip.globalCompositeOperation = 'multiply';
    dip.fillStyle = fade;
    dip.fillRect(0, 0, 256, 24);
    pen.globalCompositeOperation = 'lighter';
    pen.globalAlpha = Math.min(1, power * (b.alpha ?? 1) * (b.light ?? 1));
    pen.drawImage(pool, x0, floor[0], span, floor[1] - floor[0]);
    pen.globalCompositeOperation = 'source-over';
    pen.globalAlpha = 1;
  }

  /** 몸 하나를 썰어 붙인다. slot = 그림 A(1)나 B(2) */
  function slices(b, slot) {
    for (let i = b.from; i < b.to - 1; i += 1) {
      const im = images.get(names[cell(slot, i, 3)]);
      const mix = (cell(3, i, 0) + cell(3, i + 1, 0)) / 2;
      const show = slot === 2 ? mix : mix > 0.999 ? 0 : 1;
      if (!im || show < 0.004) continue;
      const x = cell(0, i, 0);
      const wide = cell(0, i + 1, 0) - x;
      const u0 = wrap(cell(slot, i, 0)) * w;
      const du = Math.max(0.5, (cell(slot, i + 1, 0) - cell(slot, i, 0)) * w);
      pen.globalAlpha = show * (b.alpha ?? 1);
      const top = Math.min(cell(0, i, 1), cell(0, i + 1, 1));
      const bottom = Math.max(cell(0, i, 2), cell(0, i + 1, 2));
      const v0 = Math.min(cell(slot, i, 1), cell(slot, i + 1, 1)) * SHEET_ROWS;
      const v1 = Math.max(cell(slot, i, 2), cell(slot, i + 1, 2)) * SHEET_ROWS;
      if (bottom - top > 0.2) pen.drawImage(im, Math.min(u0, w - 1), v0, Math.min(du, Math.max(0.5, w - u0)), Math.max(1, v1 - v0), x + cell(0, i, 3) * 0.5, top, wide + 0.6, bottom - top);
    }
    pen.globalAlpha = 1;
  }

  return {
    rows,
    lost: false,
    has: (name) => images.has(name),
    sheet: (name) => Math.max(0, names.indexOf(name)),
    pearls: () => picture(art, 'ball', 0, (im) => { ball = im; onPicture?.(); }),
    open(list, width) { names = list; w = width; images = new Map(); },
    load: (name, patient) => picture(art, name, w, (im) => { if (names.includes(name)) images.set(name, im); onPicture?.(); }, patient),
    size(w, h, q = 1) {
      const wide = Math.max(1, Math.round(w * q));
      const high = Math.max(1, Math.round(h * q));
      if (canvas.width !== wide || canvas.height !== high) { canvas.width = wide; canvas.height = high; }
      return wide;
    },
    draw({ dpr, count, bodies, floor, glowOn = 1, dusk = [0, 1, 0], well = [0, 1, 9, 0], beads, cell: pearl, background: bg = background }) {
      pen.setTransform(dpr, 0, 0, dpr, 0, 0);
      pen.globalAlpha = 1;
      pen.fillStyle = `rgb(${bg.join(' ')})`;
      pen.fillRect(0, 0, canvas.width / dpr, canvas.height / dpr);
      if (count > 1) {
        for (const b of bodies) if (b.to - b.from > 1) puddle(b, b.floor || floor, glowOn);
        for (const b of bodies) {
          const from = b.from + (b.bareL ?? b.bare ?? 0);
          const to = b.to - (b.bareR ?? b.bare ?? 0);
          if (to - from < 2) continue;
          pen.save();
          pen.beginPath();
          for (let i = from; i < to; i += 1) pen.lineTo(cell(0, i, 0) + cell(0, i, 3), cell(0, i, 1));
          for (let i = to - 1; i >= from; i -= 1) pen.lineTo(cell(0, i, 0), cell(0, i, 2));
          pen.closePath();
          pen.clip();
          slices({ ...b, from, to }, 1);
          slices({ ...b, from, to }, 2);
          const [y, unit, high, thick] = b.well || well;
          if (thick > 0.01) { // 밑동에 고인 빛이 위로 갈수록 깊어진다
            const veil = pen.createLinearGradient(0, y - (high - 1.7) * unit, 0, y - (high + 1.7) * unit);
            veil.addColorStop(0, 'rgb(0 0 0 / 0)'); veil.addColorStop(0.5, `rgb(0 0 0 / ${0.4 * thick})`); veil.addColorStop(1, `rgb(0 0 0 / ${0.72 * thick})`);
            pen.fillStyle = veil;
            pen.fillRect(cell(0, from, 0), 0, cell(0, to - 1, 0) - cell(0, from, 0), canvas.height / dpr);
          }
          if (dusk[2] > 0.01) {
            const veil = pen.createLinearGradient(dusk[0], 0, dusk[1], 0);
            veil.addColorStop(0, `rgb(${bg.join(' ')} / 0)`); veil.addColorStop(1, `rgb(${bg.join(' ')} / ${0.62 * dusk[2]})`);
            pen.fillStyle = veil;
            pen.fillRect(cell(0, from, 0), 0, cell(0, to - 1, 0) - cell(0, from, 0), canvas.height / dpr);
          }
          pen.restore();
        }
      }
      for (const b of beads) {
        if ((b.seen ?? 1) < 0.004 || b.r < 0.5 || !ball) continue;
        pen.save();
        pen.globalAlpha = b.seen ?? 1;
        pen.translate(b.x, b.y);
        pen.scale(b.sx ?? 1, b.sy ?? 1);
        pen.beginPath();
        pen.arc(0, 0, b.r, 0, Math.PI * 2);
        pen.clip();
        const s = b.r * 1.06;
        const at = Math.round(pearl[2] > 0.5 ? pearl[1] : pearl[0]);
        pen.drawImage(ball, at * 256, 0, 256, 256, -s, -s, 2 * s, 2 * s);
        pen.restore();
      }
    },
    destroy() {},
  };
}
