// 오늘의 사진. 처음에는 먹 한 판으로만 찍혀 있고, 공부 한 번을 마칠 때마다 아래에서부터 색이 조금씩 배어 오른다. 하루의 칸을 다 찍는 순간 온 사진이 제 색을 찾는다.
// 스미는 모양은 사진마다 정해져 있어 멈춘 자리에서 다음에 그대로 이어진다. 색이 닿기 바로 앞에는 찍은 젤리의 노랑이 먼저 스친다.
import { h } from '../dom.mjs';
import { dots } from './view.mjs';
import { clamp, mix, orderOf, tonesOf } from './soak.mjs';

const SOFT = .06, FRONT = .05, SUN = [254, 208, 39];                   // 번지는 가장자리의 너비, 노랑이 앞서가는 만큼(모두 사진 높이의 배)
/** 사진 한 장. src 그림, lit 이미 색이 밴 몫, dir 색이 들어오는 쪽, focus 잘라 쓸 때 남길 가운데(0~1). 답: el과 lay(자리를 잡은 뒤 그린다), pour(그만큼까지 물들인다) */
export function plateOf(src, { lit = 0, dir = [.18, 1], focus = [.5, .82], seed = 1, calm = false } = {}) {
  const el = h('canvas', { class: 'plate', 'aria-hidden': 'true' }), image = new Image(); let now = lit, set = null, raf = 0; image.src = src; const loaded = image.decode().then(() => true, () => false);
  const page = (W, H) => { const c = document.createElement('canvas'); c.width = W; c.height = H; return [c, c.getContext('2d', { willReadFrequently: false })]; };
  /** pic을 색이 스민 만큼만 덮는다 */
  function over(pic, reach, soft, alpha) {
    const { order, mask, mx, data, veil, vx, x, W, H } = set, to = reach * (1 + 2 * soft) - soft; for (let i = 0; i < order.at.length; i += 1) data.data[i * 4 + 3] = 255 * clamp((to - order.at[i]) / (2 * soft) + .5);
    mx.putImageData(data, 0, 0); vx.globalCompositeOperation = 'copy'; vx.imageSmoothingQuality = 'high'; vx.drawImage(mask, 0, 0, W, H); vx.globalCompositeOperation = 'source-in'; vx.drawImage(pic, 0, 0); x.globalAlpha = alpha; x.drawImage(veil, 0, 0); x.globalAlpha = 1;
  }
  /** 자리의 크기가 바뀌면 새 크기로 다시 깐다 */
  let was = '', soon = 0; const size = new ResizeObserver(() => { if (!el.isConnected) { size.disconnect(); return; } const is = `${el.clientWidth}x${el.clientHeight}`; if (!set || is === was) return; clearTimeout(soon); soon = setTimeout(() => self.lay(), 140); });
  function draw(reach, sun = 0) { const { x, mono, sunny, own } = set; x.globalCompositeOperation = 'copy'; x.drawImage(reach >= 1 && !sun ? own : mono, 0, 0); x.globalCompositeOperation = 'source-over'; if (reach >= 1 && !sun) return; if (sun > .01) over(sunny, Math.min(1, reach + FRONT), SOFT * .8, sun); if (reach > 0) over(own, reach, SOFT, 1); }
  const self = {
    el, get lit() { return now; },
    async lay() {
      if (!await loaded || !el.isConnected) return; const w = el.clientWidth, hgt = el.clientHeight; if (w < 8 || hgt < 8) return; if (!was) size.observe(el); was = `${w}x${hgt}`; cancelAnimationFrame(raf); const ratio = Math.min(dots(2), Math.sqrt(1.5e6 / (w * hgt))), W = el.width = Math.round(w * ratio), H = el.height = Math.round(hgt * ratio), k = Math.max(W / image.naturalWidth, H / image.naturalHeight), iw = image.naturalWidth * k, ih = image.naturalHeight * k;
      const [mono, m] = page(W, H), [own, o] = page(W, H), [sunny, s] = page(W, H), [veil, vx] = page(W, H); o.imageSmoothingQuality = 'high'; o.drawImage(image, (W - iw) * focus[0], (H - ih) * focus[1], iw, ih);
      const a = o.getImageData(0, 0, W, H), b = m.createImageData(W, H), c = s.createImageData(W, H), p = a.data, q = b.data, r = c.data;
      for (let i = 0; i < p.length; i += 4) { const [v, tone] = tonesOf(p[i], p[i + 1], p[i + 2]); p[i] = tone[0]; p[i + 1] = tone[1]; p[i + 2] = tone[2]; q[i] = q[i + 1] = q[i + 2] = v; r[i] = v * SUN[0] / 255; r[i + 1] = v * SUN[1] / 255; r[i + 2] = v * SUN[2] / 255; q[i + 3] = r[i + 3] = 255; }
      o.putImageData(a, 0, 0); m.putImageData(b, 0, 0); s.putImageData(c, 0, 0); const order = orderOf(w, hgt, dir, seed), [mask, mx] = page(order.cols, order.rows);
      set = { x: el.getContext('2d'), W, H, mono, own, sunny, veil, vx, order, mask, mx, data: mx.createImageData(order.cols, order.rows) }; draw(now); el.dataset.on = '1';
    },
    /** 색을 to까지 물들인다. 다 되면 풀린다 */
    pour(to, ms = 1300) {
      const from = now; now = to; cancelAnimationFrame(raf); if (!set) return Promise.resolve(); if (calm) { draw(to); return Promise.resolve(); }
      return new Promise((done) => { const t0 = performance.now(), go = () => { const t = Math.min(1, (performance.now() - t0) / ms), u = 1 - (1 - t) ** 1.5, sun = .82 * Math.min(1, t / .08) * (1 - clamp((t - .58) / .30)); if (!el.isConnected) { done(); return; } draw(mix(from, to, u), sun); if (t < 1) raf = requestAnimationFrame(go); else { draw(to); done(); } }; go(); });
    },
  };
  return self;
}
