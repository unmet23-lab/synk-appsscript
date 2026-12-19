// 작품 영상: 맨 위 한 편은 보일 때 저절로 돌고, 세로 세 편은 올린 칸(휴대폰은 화면 가운데 온 칸)만 돈다.
// 움직임 줄이기나 데이터 절약을 켠 손님에게는 대표 장면만 보인다.
(() => {
  const films = [...document.querySelectorAll('.wkf')];
  const toggle = document.querySelector('.wk-toggle');
  const reduce = matchMedia('(prefers-reduced-motion:reduce)');
  const hover = matchMedia('(hover:hover) and (pointer:fine)');
  const save = !!(navigator.connection && navigator.connection.saveData);
  let off = reduce.matches || save;
  const seen = new Map(films.map((f) => [f, 0]));
  let over = null;

  const set = (film, on) => {
    const v = film.querySelector('video');
    if (!v) return;
    if (on) {
      if (!v.src) v.src = v.dataset.src;
      v.muted = true;
      const p = v.play();
      if (p) p.then(() => film.classList.add('on')).catch(() => film.classList.remove('on'));
    } else if (!v.paused || film.classList.contains('on')) {
      v.pause();
      if (!film.classList.contains('wkf--wide')) film.classList.remove('on');
    }
  };
  const draw = () => {
    const small = !hover.matches;
    const best = small ? films.reduce((a, b) => (seen.get(b) > seen.get(a) ? b : a)) : null;
    for (const f of films) {
      const wide = f.classList.contains('wkf--wide');
      const on = !off && !document.hidden && (small ? f === best && seen.get(f) > 0.55 : wide ? seen.get(f) > 0.2 : f === over);
      set(f, on);
    }
    if (toggle) {
      toggle.dataset.playing = off ? 'false' : 'true';
      toggle.setAttribute('aria-label', off ? '작품 영상 재생' : '작품 영상 멈춤');
    }
  };
  for (const f of films) {
    f.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') { over = f; draw(); } });
    f.addEventListener('pointerleave', () => { if (over === f) { over = null; draw(); } });
    f.addEventListener('focus', () => { over = f; draw(); });
    f.addEventListener('blur', () => { if (over === f) { over = null; draw(); } });
  }
  if (toggle) {
    toggle.hidden = false;
    toggle.addEventListener('click', () => { off = !off; draw(); });
  }
  const io = new IntersectionObserver((es) => {
    for (const e of es) seen.set(e.target, e.intersectionRatio);
    draw();
  }, { threshold: [0, 0.2, 0.4, 0.55, 0.7, 0.85, 1] });
  films.forEach((f) => io.observe(f));
  document.addEventListener('visibilitychange', draw);
  reduce.addEventListener('change', () => { off = reduce.matches || save; draw(); });
})();
