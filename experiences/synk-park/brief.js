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

// 첫 화면 큰 무대: 아래 줄에서 구역을 누르면 무대 그림이 그 구역으로 바뀌고(0.4초 투명도 교차, brief.css), 지금 상태 한 줄과
// 단추, 무대의 갈 곳이 그 구역 쪽으로 열린다. 좌우 화살표로 옆 구역, Home과 End로 처음과 끝 구역. 처음 열 때는 아무것도 움직이지 않는다
(() => {
  const show = document.querySelector('.show');
  if (!show) return;
  const btns = [...show.querySelectorAll('.rail button')];
  const imgs = [...show.querySelectorAll('.show-img')];
  const stage = show.querySelector('.show-stage'), go = document.querySelector('[data-go]');
  const nowT = document.querySelector('.say-now-t'), nowD = document.querySelector('.say-now-d');
  // 처음 보이는 마을 그림만 바로 받고, 나머지 세 구역 그림은 쪽이 다 뜬 뒤에 받는다(고르면 그 자리에서 바로 받는다)
  const fill = (im) => {
    if (!im.dataset.src) return;
    if (im.dataset.srcset) im.srcset = im.dataset.srcset;
    im.src = im.dataset.src;
    delete im.dataset.src; delete im.dataset.srcset;
  };
  const later = () => setTimeout(() => imgs.forEach(fill), 300);
  if (document.readyState === 'complete') later(); else addEventListener('load', later, { once: true });
  const pick = (i, focus) => {
    const b = btns[i], land = b.dataset.land, href = land === 'village' ? './' : './#' + land;
    imgs.forEach((im) => { if (im.dataset.land === land) fill(im); });
    btns.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    imgs.forEach((im) => im.classList.toggle('is-on', im.dataset.land === land));
    if (stage) stage.href = href;
    if (go) go.href = href;
    if (nowT) nowT.textContent = b.querySelector('.rt').textContent;
    if (nowD) nowD.textContent = b.dataset.now;
    if (focus) b.focus();
  };
  btns.forEach((b, i) => {
    b.addEventListener('click', () => pick(i));
    b.addEventListener('keydown', (e) => {
      const n = btns.length;
      const to = e.key === 'ArrowRight' ? (i + 1) % n : e.key === 'ArrowLeft' ? (i + n - 1) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
      if (to < 0) return;
      e.preventDefault();
      pick(to, true);
    });
  });
})();
