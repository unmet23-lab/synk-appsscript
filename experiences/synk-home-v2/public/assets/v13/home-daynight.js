// synk.im 홈(/, /en/): 보일 때만 도는 영상, 컷에 맞춰 바뀌는 글자 색, 멈춤 단추, 소리와 함께 보는 창
(() => {
  const root = document.documentElement;
  // 휴대폰 글자 크기 설정이 글자를 키운 배율(--tz). 화면 너비에 맞춘 큰 글자는 이 값으로 나눈다(상세 쪽의 pagenav.js와 같은 방법)
  {
    const s = document.createElement('span'), c = document.createElement('canvas').getContext('2d');
    s.textContent = '0000000000'; s.setAttribute('aria-hidden', 'true');
    s.style.cssText = 'position:absolute;left:0;top:-999px;visibility:hidden;white-space:nowrap;letter-spacing:normal;font:100px/1 sans-serif';
    document.body.append(s); c.font = '100px sans-serif';
    const z = s.getBoundingClientRect().width / c.measureText(s.textContent).width;
    s.remove();
    if (z > 1.02) root.style.setProperty('--tz', z.toFixed(3));
  }
  const all = (s, el = document) => [...el.querySelectorAll(s)];
  const phone = matchMedia('(max-width:560px),(max-width:1100px) and (orientation:portrait)');
  const loops = all('video[data-src]'), buttons = all('.pause');
  const near = new Set(), seen = new Set();
  // 움직임 줄이기나 데이터 절약을 켠 손님에게는 그림만 보이고, 단추를 누르면 그때 받는다
  let stopped = matchMedia('(prefers-reduced-motion:reduce)').matches || !!(navigator.connection && navigator.connection.saveData);
  let watching = false, moved = false;

  /* ── 저절로 도는 영상 ── */
  const load = (v) => {
    const url = (phone.matches && v.dataset.srcM) || v.dataset.src;
    if (v.dataset.now === url) return;
    const at = v.currentTime;
    v.dataset.now = url;
    v.classList.remove('on');
    v.muted = true;
    v.preload = 'auto';
    v.src = url;
    if (at) v.addEventListener('loadedmetadata', () => { v.currentTime = at % v.duration; }, { once: true });
  };
  const run = (v) => {
    if (stopped || watching || !seen.has(v)) { v.pause(); return; }
    load(v);
    // 절전 모드처럼 브라우저가 저절로 도는 것을 막으면 단추를 재생으로 바꿔, 누르면 돌게 한다
    v.play().catch((e) => { if (e.name === 'NotAllowedError' && loops.every((x) => x.paused)) stop(true); });
  };
  // 다음 칸의 영상은 손님이 내려가기 시작할 때부터 미리 받는다
  const ahead = (v) => { if (moved && !stopped && near.has(v)) load(v); };
  const stop = (on) => {
    stopped = on;
    root.classList.toggle('stopped', on);
    buttons.forEach((b) => b.setAttribute('aria-label', on ? b.dataset.play : b.dataset.stop));
    loops.forEach((v) => { ahead(v); run(v); });
  };
  const watch = (set, rootMargin, then) => {
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) set.add(e.target); else set.delete(e.target); then(e.target); }), { rootMargin });
    loops.forEach((v) => io.observe(v));
  };
  loops.forEach((v) => v.addEventListener('playing', () => v.classList.add('on')));
  watch(near, '80% 0px', ahead);
  // 맞닿기만 한 다음 칸은 아직 보이는 것이 아니다
  watch(seen, '-1px 0px', run);
  addEventListener('scroll', () => { moved = true; loops.forEach(ahead); }, { once: true, passive: true });
  buttons.forEach((b) => { b.hidden = false; b.addEventListener('click', () => stop(!stopped)); });
  if (stopped) stop(true);
  // 화면을 돌리면 보이거나 곧 보일 영상만 그 크기에 맞는 판으로 바꾼다. 멈춰 둔 화면은 그대로 둔다
  phone.addEventListener('change', () => loops.forEach((v) => { if (!watching) ahead(v); run(v); }));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) loops.forEach(run); });
  addEventListener('pageshow', (e) => { if (e.persisted) loops.forEach(run); });

  /* ── 컷이 바뀌는 순간 글자 색도 함께 바뀐다. data-cues='[[시작 초, "클래스"], …]' ── */
  all('[data-cues]').forEach((box) => {
    // 글자가 얹힌 칸의 영상을 따른다
    const v = box.querySelector('.day video[data-src]') || box.querySelector('video[data-src]'), cues = JSON.parse(box.dataset.cues);
    const names = [...new Set(cues.flatMap((c) => c[1].split(' ')))];
    let last = -1;
    const paint = (t) => {
      let i = cues.length - 1;
      // 영상이 아직 안 보일 때는 밑에 깔린 첫 장에 맞춘다
      while (i && (cues[i][0] > t + 0.012 || !v.classList.contains('on'))) i--;
      if (i === last) return;
      last = i;
      box.classList.remove(...names);
      box.classList.add(...cues[i][1].split(' '));
    };
    paint(0);
    if (v.requestVideoFrameCallback) {
      const tick = (_, frame) => { paint(frame.mediaTime); v.requestVideoFrameCallback(tick); };
      v.requestVideoFrameCallback(tick);
    } else {
      const tick = () => { paint(v.currentTime); if (!v.paused) requestAnimationFrame(tick); };
      v.addEventListener('playing', tick);
    }
    for (const e of ['seeked', 'emptied']) v.addEventListener(e, () => paint(v.currentTime));
  });

  /* ── 나란히 도는 두 영상은 같은 순간에 컷이 바뀐다. 조금 어긋나면 빠르기로, 많이 어긋나면 자리로 맞춘다 ── */
  all('[data-pair]').forEach((box) => {
    const [a, b] = all('video[data-src]', box);
    setInterval(() => {
      if (a.paused || b.paused || a.seeking || b.seeking || a.readyState < 3 || b.readyState < 3) return;
      let gap = a.currentTime - b.currentTime;
      if (gap > a.duration / 2) gap -= a.duration; else if (gap < -a.duration / 2) gap += a.duration;
      if (Math.abs(gap) > 0.5) { b.playbackRate = 1; b.currentTime = a.currentTime; }
      else b.playbackRate = Math.abs(gap) < 0.02 ? 1 : 1 + Math.max(-0.12, Math.min(0.12, gap));
    }, 400);
  });

  /* ── 소리와 함께 전체 보기. 스크립트가 없거나 새 탭으로 열면 링크 그대로 작품 쪽으로 간다 ── */
  const box = document.querySelector('.player');
  if (!box || !box.showModal) return;
  const film = box.querySelector('video'), bar = box.querySelector('.bar'), fill = bar.querySelector('i'), name = box.querySelector('.name'), hold = box.querySelector('.hold');
  let from = null, drag = false, timer = 0, woke = false;
  const clock = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
  const show = () => {
    const d = film.duration || 0, t = film.currentTime;
    fill.style.transform = 'scaleX(' + (d ? t / d : 0) + ')';
    bar.setAttribute('aria-valuemax', Math.round(d) || 1);
    bar.setAttribute('aria-valuenow', Math.round(t));
    bar.setAttribute('aria-valuetext', clock(t) + ' / ' + clock(d));
  };
  const toggle = () => { if (film.paused) film.play().catch(mark); else film.pause(); };
  const mark = () => { box.classList.toggle('still', film.paused); hold.setAttribute('aria-label', film.paused ? hold.dataset.play : hold.dataset.stop); };
  // 보는 동안에는 이름과 단추가 물러나고, 손을 대거나 멈추면 돌아온다
  const wake = () => {
    box.classList.remove('rest');
    clearTimeout(timer);
    timer = setTimeout(() => { if (watching && !film.paused && !drag) box.classList.add('rest'); }, 2600);
  };
  const jump = (t) => { if (film.duration) { film.currentTime = Math.max(0, Math.min(film.duration - 0.2, t)); show(); } };
  const open = (a) => {
    // 그림 위의 이름표를 눌러도, 닫은 뒤 초점은 같은 작품의 큰 칸으로 돌아간다
    from = all('[data-film]').find((x) => x.dataset.film === a.dataset.film && !x.closest('[aria-hidden="true"]')) || a;
    watching = true;
    loops.forEach((v) => v.pause());
    root.classList.add('watching');
    name.textContent = a.dataset.title;
    box.setAttribute('aria-label', a.dataset.title);
    film.poster = a.dataset.still;
    film.src = a.dataset.film;
    show();
    box.showModal();
    box.focus();
    wake();
    film.muted = false;
    film.volume = 0.8;
    film.play().catch(mark);
    mark();
  };
  const drop = () => { drag = false; bar.classList.remove('drag'); };
  const close = () => {
    if (!watching) return;
    watching = false;
    drop();
    film.pause();
    film.removeAttribute('src');
    film.removeAttribute('poster');
    film.load();
    if (box.open) box.close();
    root.classList.remove('watching');
    loops.forEach(run);
    if (from) from.focus({ preventScroll: true });
    from = null;
  };
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-film]');
    if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    open(a);
  });
  // 물러난 단추는 눌리지 않는다. 손가락으로 처음 댄 한 번은 단추를 불러오기만 한다
  box.addEventListener('pointerdown', (e) => {
    woke = e.pointerType !== 'mouse' && box.classList.contains('rest');
    if (woke) { wake(); e.stopPropagation(); }
  }, true);
  box.addEventListener('click', (e) => { if (woke) { woke = false; e.stopPropagation(); } }, true);
  for (const e of ['pointermove', 'pointerdown', 'keydown', 'focusin']) box.addEventListener(e, wake);
  for (const e of ['play', 'pause']) film.addEventListener(e, () => { mark(); wake(); });
  film.addEventListener('click', toggle);
  hold.addEventListener('click', toggle);
  film.addEventListener('timeupdate', show);
  film.addEventListener('loadedmetadata', show);
  film.addEventListener('ended', close);
  film.addEventListener('error', () => { if (watching && film.hasAttribute('src') && from) location.href = from.href; });
  const seek = (e) => { const r = bar.getBoundingClientRect(); jump((e.clientX - r.left) / r.width * film.duration); };
  bar.addEventListener('pointerdown', (e) => { if (e.button) return; drag = true; bar.classList.add('drag'); bar.setPointerCapture(e.pointerId); seek(e); });
  bar.addEventListener('pointermove', (e) => { if (drag) seek(e); });
  for (const end of ['pointerup', 'pointercancel', 'lostpointercapture']) bar.addEventListener(end, drop);
  box.addEventListener('keydown', (e) => {
    const on = e.target === bar, step = { ArrowLeft: -5, ArrowRight: 5, ArrowDown: on && -5, ArrowUp: on && 5 }[e.key];
    if (step) jump(film.currentTime + step);
    else if (on && e.key === 'Home') jump(0);
    else if (on && e.key === 'End') jump(film.duration);
    else if (e.key === ' ' && !e.target.closest('button')) toggle();
    else return;
    e.preventDefault();
  });
  box.querySelector('.close').addEventListener('click', close);
  box.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  box.addEventListener('close', close);
})();
