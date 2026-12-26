// 방의 글. 큰 글 한 줄과 작은 글 한 줄이다.
// 숨을 이끄는 글은 「들이쉬며|쓸어 올려요」처럼 줄을 나눠 넣는다. 들숨에는 왼쪽부터 굵고 또렷해지고, 날숨에는 왼쪽부터 가늘고 옅어진다.
// 지금 숨이 어디쯤이고 얼마나 남았는지를 글이 스스로 보여 준다. SUIT는 굵기가 달라져도 글자 너비가 같아 자리가 흔들리지 않는다.
import { clamp } from './math.mjs';

// 읽어 주는 기기는 나뉜 글자 대신 온전한 한 문장을 읽는다
const letters = (line) => [...line].map((c) => (c === ' ' ? ' ' : `<i>${c}</i>`)).join('');
const dress = (text) => (text.includes('|')
  ? `<span class="whole">${text.replace('|', ' ')}</span><span class="wave" aria-hidden="true">${text.split('|').map((l) => `<span class="ln">${letters(l)}</span>`).join('')}</span>`
  : text);

/** 글자가 들숨에 두꺼워지고 날숨에 가늘어진다. 굵기를 열씩 끊으면 눈에는 이어져 보이고, 한 번 그린 글자를 다시 쓸 수 있어 가볍다 */
function swell(el, amount, thin, thick) {
  const w = Math.round((thin + (thick - thin) * clamp(amount)) / 10) * 10;
  if (el.weight === w) return;
  el.weight = w;
  el.style.fontWeight = w;
}

/** 숨이 지나간 글자부터 차오른다. 굵기는 옆 글자와 차이가 눈에 띄지 않게 넓게 번지고, 밝기는 줄 전체에 걸친 한 겹의 빛으로 흐른다 */
function wave(el, k, rising, { thin = 500, thick = 720, low = 0.58 } = {}) {
  const melt = 0.9;
  const box = el.querySelector('.wave');
  if (!box) return false;
  const rows = (box.rows ||= [...box.querySelectorAll('.ln')].map((ln) => ({ ln, l: [...ln.querySelectorAll('i')] })));
  const n = rows.reduce((s, r) => s + r.l.length, 0);
  let j = 0;
  for (const r of rows) {
    const m = r.l.length;
    const a = ((k * (1 + melt) - melt) * n - j) / m * 100;
    const b = (k * (1 + melt) * n - j) / m * 100;
    const [on, off] = rising ? [1, low] : [low, 1];
    const at = (t, p) => `rgba(0,0,0,${(on * (1 - t) + off * t).toFixed(3)}) ${(a * (1 - p) + b * p).toFixed(1)}%`;
    const mask = `linear-gradient(90deg,${at(0, 0)},${at(0.16, 0.25)},${at(0.84, 0.75)},${at(1, 1)})`;
    if (r.mask !== mask) {
      r.mask = mask;
      r.ln.style.webkitMaskImage = mask;
      r.ln.style.maskImage = mask;
    }
    for (const i of r.l) {
      const u = clamp(k * 2 - (j + 0.5) / n);
      const s = u * u * (3 - 2 * u);
      const w = Math.round((thin + (thick - thin) * (rising ? s : 1 - s)) / 20) * 20;
      if (i.weight !== w) { i.weight = w; i.style.fontWeight = w; }
      j += 1;
    }
  }
  return true;
}

export function createWords(el) {
  const [big, small] = el.children;
  let shown = '';
  let swap = 0;

  return {
    get shown() { return shown; },

    /** 글을 갈아 끼운다. quick은 숨이 바뀔 때 제자리에서 빠르게 바꾸는 글이다. 둘 다 비면 물러난다 */
    say(head = '', tail = '', quick = false) {
      const key = head || tail ? `${head}|${tail}` : '';
      if (key === shown) return;
      const had = el.classList.contains('on');
      clearTimeout(swap);
      shown = key;
      el.classList.remove('on');
      if (!key) return;
      el.classList.toggle('quick', quick);
      swap = setTimeout(() => {
        big.innerHTML = dress(head);
        big.weight = null;
        small.innerHTML = tail;
        el.classList.add('on');
      }, had ? (quick ? 150 : 300) : 20);
    },

    /** 숨을 따라 글이 움직인다. k는 지금 들숨이나 날숨이 지나간 몫, amount는 숨의 찬 정도 */
    ride({ k = null, rising = true, amount = 1, thin = 420, wave: shape } = {}) {
      if (k === null || !wave(big, clamp(k), rising, shape)) swell(big, amount, thin, 680);
    },
  };
}
