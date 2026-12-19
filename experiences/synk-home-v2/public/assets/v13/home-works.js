// 홈 작품 칸(#works) 영상. 맨 위 한 편은 보일 때 저절로 돌고, 세로 세 편은 올린 칸(터치 화면은 가운데 온 칸, 나란히 놓였으면 그 줄)만 돈다.
// 움직임 줄이기나 데이터 절약을 켠 손님에게는 대표 장면만 보이고, 멈춤 단추로 네 편을 한꺼번에 멈추고 잇는다.
(() => {
  const films = [...document.querySelectorAll('#works .wkf')];
  if (!films.length || !('IntersectionObserver' in window)) return;
  const toggle = document.querySelector('#works .wk-toggle');
  const reduce = matchMedia('(prefers-reduced-motion:reduce)');
  const hover = matchMedia('(hover:hover) and (pointer:fine)');
  const save = !!(navigator.connection && navigator.connection.saveData);
  const seen = new Map(films.map((f) => [f, 0]));
  let off = reduce.matches || save;
  let over = null;

  const set = (film, on) => {
    const v = film.querySelector('video');
    if (!v) return;
    if (on) {
      if (!v.src) v.src = v.dataset.src;
      v.muted = true;
      if (!v.paused) return;
      const p = v.play();
      if (p) p.then(() => film.classList.add('on')).catch(() => film.classList.remove('on'));
    } else if (!v.paused || film.classList.contains('on')) {
      v.pause();
      // 전면 한 편은 멈춘 장면을 그대로 두고, 세로 칸은 대표 장면으로 돌아간다
      if (!film.classList.contains('wkf--wide')) film.classList.remove('on');
    }
  };
  const draw = () => {
    const touch = !hover.matches;
    const best = touch ? films.reduce((a, b) => (seen.get(b) > seen.get(a) ? b : a)) : null;
    // 태블릿처럼 세 칸이 나란하면 보이는 넓이가 같아 첫 칸만 뽑히므로, 같은 줄의 칸은 함께 돌린다
    const line = best && best.getBoundingClientRect().top;
    for (const f of films) {
      const wide = f.classList.contains('wkf--wide');
      set(f, !off && !document.hidden && (touch ? Math.abs(f.getBoundingClientRect().top - line) < 2 && seen.get(f) > 0.55 : wide ? seen.get(f) > 0.2 : f === over && seen.get(f) > 0));
    }
    if (toggle) {
      toggle.dataset.playing = off ? 'false' : 'true';
      toggle.setAttribute('aria-label', off ? toggle.dataset.play : toggle.dataset.stop);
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
