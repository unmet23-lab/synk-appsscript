// 젤리 고르는 줄: 홈 하나 안에서 고른 칸만 말랑한 알약이 뜨고, 옮길 때 앞쪽 끝이 먼저 닿는다.
// 정본 움직임은 synk.im /ai/ 솔리오 단락(2026-11-27, 0.48초, 닿기까지 약 0.2초)이다.
// 겉(홈 색, 알약 색)은 시안마다 CSS로 정하고, 여기서는 움직임과 키보드만 맡는다.
//
// 쓰는 법: <div class="jl" role="tablist"><span class="jl-pill" aria-hidden="true"></span><button role="tab" data-v="a">…</button>…</div>
//   mountJelly(el, { onPick(value, button) {}, value: '처음 값' })

export const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function mountJelly(bar, { onPick, value } = {}) {
  const pill = bar.querySelector('.jl-pill');
  const tabs = () => [...bar.querySelectorAll('[role=tab],[role=radio]')];
  let at = null;
  const place = (b, move) => {
    if (!b || !pill) return;
    const to = { x: b.offsetLeft, y: b.offsetTop, w: b.offsetWidth, h: b.offsetHeight };
    const end = `translate(${to.x}px,${to.y}px)`;
    if (move && at && !reduced() && pill.animate && (at.x !== to.x || at.w !== to.w) && at.y === to.y) {
      const r = to.x > at.x, L = (a, c, t) => a + (c - a) * t;
      const l = r ? L(at.x, to.x, 0.22) : L(at.x, to.x, 0.78);
      const rr = r ? L(at.x + at.w, to.x + to.w, 0.78) : L(at.x + at.w, to.x + to.w, 0.22);
      pill.animate([
        { transform: `translate(${at.x}px,${to.y}px) scaleY(1)`, width: at.w + 'px' },
        { transform: `translate(${l}px,${to.y}px) scaleY(.88)`, width: rr - l + 'px', offset: 0.45 },
        { transform: `translate(${to.x}px,${to.y}px) scaleY(1.05)`, width: to.w + 'px', offset: 0.78 },
        { transform: `translate(${to.x}px,${to.y}px) scaleY(1)`, width: to.w + 'px' },
      ], { duration: 480, easing: 'cubic-bezier(.3,.7,.25,1)' });
    }
    pill.style.transform = end; pill.style.width = to.w + 'px'; pill.style.height = to.h + 'px';
    at = to;
  };
  const pick = (b, { focus = false, silent = false, move = true } = {}) => {
    if (!b) return;
    tabs().forEach((t) => {
      const on = t === b;
      t.setAttribute(t.getAttribute('role') === 'radio' ? 'aria-checked' : 'aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
    });
    place(b, move);
    if (focus) b.focus();
    if (bar.scrollWidth > bar.clientWidth) {
      const left = b.offsetLeft - (bar.clientWidth - b.offsetWidth) / 2;
      bar.scrollTo({ left, behavior: reduced() ? 'auto' : 'smooth' });
    }
    if (!silent && onPick) onPick(b.dataset.v, b);
  };
  bar.addEventListener('click', (e) => { const b = e.target.closest('[role=tab],[role=radio]'); if (b && bar.contains(b)) pick(b); });
  bar.addEventListener('keydown', (e) => {
    const list = tabs(), i = list.indexOf(document.activeElement);
    if (i < 0) return;
    const k = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (k) { e.preventDefault(); pick(list[(i + k + list.length) % list.length], { focus: true }); }
    if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); pick(list[e.key === 'Home' ? 0 : list.length - 1], { focus: true }); }
  });
  const first = tabs().find((t) => t.dataset.v === value) || tabs()[0];
  bar.classList.add('on');
  requestAnimationFrame(() => pick(first, { silent: true, move: false }));
  const refit = () => { const cur = tabs().find((t) => t.getAttribute('aria-selected') === 'true' || t.getAttribute('aria-checked') === 'true'); if (cur) place(cur, false); };
  addEventListener('resize', refit);
  document.fonts?.ready.then(refit);
  return { pick: (v, o) => pick(tabs().find((t) => t.dataset.v === v), o), refit };
}

/** 글 복사. 클립보드가 막히면 숨긴 글 칸으로 한 번 더 해 본다. */
export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* 아래로 */ }
  const ta = Object.assign(document.createElement('textarea'), { value: text });
  ta.style.cssText = 'position:fixed;left:-9999px;top:0';
  document.body.append(ta); ta.select();
  let ok = false; try { ok = document.execCommand('copy'); } catch { ok = false; }
  ta.remove(); return ok;
}

/** 화면에 들어올 때 한 번 떠오르는 등장. 움직임 줄이기면 바로 보인다. */
export function reveal(sel = '[data-reveal]') {
  const els = [...document.querySelectorAll(sel)];
  if (reduced() || !('IntersectionObserver' in window)) { els.forEach((e) => e.classList.add('in')); return; }
  const io = new IntersectionObserver((es) => es.forEach((x) => { if (x.isIntersecting) { x.target.classList.add('in'); io.unobserve(x.target); } }), { rootMargin: '0px 0px -8% 0px' });
  els.forEach((e) => io.observe(e));
}

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
