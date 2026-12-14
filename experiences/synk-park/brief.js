// SYNK PARK 설명 쪽 휴대폰 메뉴. 새 대표 홈(synk-home-v2 assets/v13/site.js)의 메뉴와 같이 움직인다:
// 단추로 열고 닫고, 열면 첫 갈 곳에 초점, ESC와 링크 누름으로 닫고, 넓은 화면으로 바뀌면 닫는다
(() => {
  const top = document.querySelector('.top');
  const btn = top && top.querySelector('.menu');
  const nav = top && top.querySelector('nav');
  if (!btn || !nav) return;
  const set = (open, focusBack) => {
    top.classList.toggle('open', open);
    document.documentElement.classList.toggle('nav-open', open);
    btn.setAttribute('aria-expanded', String(open));
    btn.textContent = open ? '닫기' : '메뉴';
    if (open) { const first = nav.querySelector('a'); if (first) first.focus({ preventScroll: true }); }
    else if (focusBack) btn.focus({ preventScroll: true });
  };
  btn.addEventListener('click', () => set(btn.getAttribute('aria-expanded') !== 'true'));
  nav.addEventListener('click', (e) => { if (e.target.closest('a')) set(false); });
  document.addEventListener('keydown', (e) => {
    if (btn.getAttribute('aria-expanded') !== 'true') return;
    if (e.key === 'Escape') { set(false, true); return; }
    if (e.key === 'Tab') {
      const list = [btn, ...nav.querySelectorAll('a[href]')];
      const first = list[0], last = list[list.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });
  const wide = matchMedia('(min-width: 861px)');
  const onWide = () => { if (wide.matches && btn.getAttribute('aria-expanded') === 'true') set(false); };
  if (wide.addEventListener) wide.addEventListener('change', onWide); else if (wide.addListener) wide.addListener(onWide);
})();

// 휴대폰 첫 화면: 옆으로 미는 구역 카드의 높이를 첫 판 아래 남은 높이에 맞춘다(brief.css의 --hero-h).
// 글꼴이 늦게 와 첫 판 높이가 바뀌거나 창 크기가 바뀌면 다시 잰다
(() => {
  const sig = document.querySelector('.say-sig');
  const lands = document.querySelector('.lands');
  if (!sig || !lands) return;
  const set = () => lands.style.setProperty('--hero-h', `${Math.round(sig.getBoundingClientRect().height)}px`);
  set();
  addEventListener('resize', set);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(set);
})();
