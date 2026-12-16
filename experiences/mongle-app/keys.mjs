// 미리 서울 — 앱 안 한글 자판 (2026-12-15)
//
// 휴대폰의 두벌식 자판과 자리가 같다. 배운 글자의 글쇠만 켜져 있어, 날마다 켜진 글쇠가 늘어난다.
// 된소리와 ㅒ ㅖ는 ⇧을 먼저 누른다. 겹모음은 두 글쇠를 잇달아 누른다(ㅘ = ㅗ 다음 ㅏ).
import { unshift } from './lib/compose.mjs';

const ROWS = ['ㅂㅈㄷㄱㅅㅛㅕㅑㅐㅔ', 'ㅁㄴㅇㄹㅎㅗㅓㅏㅣ', 'ㅋㅌㅊㅍㅠㅜㅡ'].map((r) => [...r]);
const UP = { ㅂ: 'ㅃ', ㅈ: 'ㅉ', ㄷ: 'ㄸ', ㄱ: 'ㄲ', ㅅ: 'ㅆ', ㅐ: 'ㅒ', ㅔ: 'ㅖ' };
export const KEYS = Object.freeze(ROWS.flat());
export const liftOf = (j) => UP[j] ?? null; // ⇧과 함께 누르면 나오는 글자

// on: 켜 둘 글쇠(낱자) 모음. onKey(글쇠, 단추)는 '⇧'도 받는다
export function keyboard({ on, onKey, erase = null, label = (j) => j }) {
  const el = document.createElement('div');
  el.className = 'kb';
  const lit = new Set([...on].flatMap((j) => (unshift(j) ? [unshift(j), j] : [j])));
  const shiftable = [...lit].some((j) => unshift(j));
  let up = false;
  const buttons = new Map();
  const row = (list) => { const r = document.createElement('div'); r.className = 'kr'; el.appendChild(r); list.forEach((b) => r.appendChild(b)); };
  const make = (j, cls = '') => {
    const b = document.createElement('button');
    b.className = `key ${cls}`; b.dataset.k = j; b.setAttribute('aria-label', label(j));
    b.onclick = () => { if (!b.disabled) onKey(b.dataset.k, b); };
    return b;
  };
  ROWS.forEach((r, i) => {
    const list = r.map((j) => { const b = make(j); buttons.set(j, b); return b; });
    if (i === 2) {
      const s = make('⇧', 'fn'); s.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4l8 8.6h-4.4V20H8.4v-7.4H4z" fill="currentColor"/></svg>'; s.disabled = !shiftable; buttons.set('⇧', s); list.unshift(s);
      const d = make('⌫', 'fn'); d.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5h11.5v14H9l-6-7z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M11.8 9.2l5 5.6M16.8 9.2l-5 5.6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>'; d.disabled = !erase; d.onclick = () => erase?.(); buttons.set('⌫', d); list.push(d);
    }
    row(list);
  });
  function draw() {
    for (const [j, b] of buttons) {
      if (j === '⇧') { b.classList.toggle('down', up); b.setAttribute('aria-pressed', String(up)); continue; }
      if (j === '⌫') continue;
      const now = up && UP[j] ? UP[j] : j;
      b.dataset.k = now; b.setAttribute('aria-label', label(now));
      if (b.textContent !== now) b.textContent = now;
      b.disabled = !lit.has(now);
    }
  }
  draw();
  const at = (j) => (j === '⇧' ? buttons.get('⇧') : buttons.get(unshift(j) ?? j));
  return {
    el,
    at,
    // 다음에 누를 글쇠를 짚어 준다(코랄 = 지금 배우는 글자)
    want(j) { el.querySelectorAll('.want').forEach((b) => b.classList.remove('want')); if (j) at(j)?.classList.add('want'); },
    shift(next) { up = next; draw(); },
    get up() { return up; },
  };
}
