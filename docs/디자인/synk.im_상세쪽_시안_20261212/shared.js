// synk.im 상세쪽 시안 공통 동작 (2026-12-12): 모바일 메뉴, 화면에 들어온 영상만 재생
(() => {
  const top = document.querySelector('.top');
  const btn = top && top.querySelector('.menu');
  const nav = top && top.querySelector('nav');
  if (btn && nav) {
    const set = (open, back) => {
      top.classList.toggle('open', open);
      document.documentElement.classList.toggle('nav-open', open);
      btn.setAttribute('aria-expanded', String(open));
      btn.textContent = open ? '닫기' : '메뉴';
      if (!open && back) btn.focus();
    };
    btn.addEventListener('click', () => set(btn.getAttribute('aria-expanded') !== 'true'));
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && top.classList.contains('open')) set(false, true); });
    nav.addEventListener('click', e => { if (e.target.closest('a')) set(false); });
  }

  // data-inview-play가 붙은 영상은 화면에 보일 때만 재생한다. 움직임을 줄인 기기에서는 첫 장면에 멈춘다.
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const vids = [...document.querySelectorAll('video[data-inview-play]')];
  if (vids.length && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver(es => es.forEach(e => {
      const v = e.target;
      if (still) return;
      if (e.isIntersecting) { const p = v.play(); if (p && p.catch) p.catch(() => {}); } else v.pause();
    }), { threshold: 0.35 });
    vids.forEach(v => { v.muted = true; v.playsInline = true; v.addEventListener('playing', () => v.classList.add('on')); io.observe(v); });
  }
})();
