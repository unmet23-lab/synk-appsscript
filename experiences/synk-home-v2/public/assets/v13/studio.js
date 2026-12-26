// /studio/, /en/studio/ 전용: 세 장면, 저절로 채워지는 초안, 얼굴 고르기, 세 번 보기, 의견 남기기, 수상작
// 멈춤 단추와 전체 보기 창은 홈과 같은 home-daynight.js가 맡고, 여기서는 그 상태(html의 stopped, watching)를 따른다
(() => {
  const root = document.documentElement, $ = (s, el = document) => el.querySelector(s), all = (s, el = document) => [...el.querySelectorAll(s)];
  const phone = matchMedia('(max-width:560px),(orientation:portrait)'), touch = matchMedia('(hover:none)');
  const halted = () => document.hidden || root.classList.contains('stopped') || root.classList.contains('watching');
  // 멈춰 두었던 움직임을 다시 켜면(again) 손으로 고른 장면에서도 저절로 넘어가기가 이어진다
  let was = root.classList.contains('stopped');
  const follow = [], again = [], tell = () => { const now = root.classList.contains('stopped'); if (was && !now) again.forEach((f) => f()); was = now; follow.forEach((f) => f()); };
  new MutationObserver(tell).observe(root, { attributes: true, attributeFilter: ['class'] });
  document.addEventListener('visibilitychange', tell);
  // 화면 가운데를 지나는 구역만 움직인다
  const onStage = (el, fn, margin = '-38% 0px -38% 0px') => new IntersectionObserver((es) => fn(es.pop().isIntersecting), { rootMargin: margin }).observe(el);
  // 차례 띠에 가려 다 사라지면 나간 것으로 친다. 띠의 높이는 화면을 따라 달라 그때그때 잰다
  const onSight = (el, fn) => {
    const nav = $('.pnav');
    let io = null, high = -1;
    const set = () => {
      const h = nav ? Math.ceil(nav.getBoundingClientRect().height) : 0;
      if (h === high) return;
      high = h;
      if (io) io.disconnect();
      io = new IntersectionObserver((es) => fn(es.pop().isIntersecting), { rootMargin: `-${h + 2}px 0px 0px 0px` });
      io.observe(el);
    };
    set(); addEventListener('resize', set);
  };
  const url = (v) => (phone.matches && v.dataset.vM) || v.dataset.v;
  // 한 번 못 받은 영상은 다음에 틀 때 다시 받는다
  const load = (v) => {
    if (v.dataset.now === url(v) && !v.error) return;
    v.dataset.now = url(v); v.classList.remove('on'); v.muted = true; v.preload = 'auto'; v.src = v.dataset.now;
  };
  // 멈추거나 다시 받느라 끊긴 것(AbortError)이 아니면 fail에 알린다
  const play = (v, fail) => { if (!v) return; load(v); v.play().catch((e) => { if (fail && e.name !== 'AbortError') fail(); }); };
  all('video[data-v]').forEach((v) => v.addEventListener('playing', () => v.classList.add('on')));

  /* ── 1. 병은 그 자리에 서고 사람과 빛이 바뀐다 ── */
  const one = $('.one');
  if (one) {
    const names = all('.w', one).map((w) => w.dataset.w), stay = { photo: 2600, morning: 7800, night: 7800 }, row = $('.thumbs', one);
    const layer = (n) => $('.w[data-w="' + n + '"]', one), film = (n) => $('video', layer(n)), set = all('[data-go]', one);
    let at = names.indexOf(one.dataset.at), timer = 0, here = false, auto = true, ready = document.readyState === 'complete';
    const show = (i) => {
      at = i;
      const n = names[i];
      one.dataset.at = n;
      row.style.setProperty('--n', set.findIndex((b) => b.dataset.go === n));
      names.forEach((x) => layer(x).classList.toggle('on', x === n));
      set.forEach((b) => b.setAttribute('aria-pressed', b.dataset.go === n));
      run();
    };
    const run = () => {
      clearTimeout(timer);
      const go = here && ready && !halted();
      names.forEach((n, i) => { const v = film(n); if (v && (!go || i !== at)) v.pause(); });
      if (!go) return;
      play(film(names[at]));
      const next = film(names[(at + 1) % names.length]);
      if (next) load(next);
      if (auto) timer = setTimeout(() => show((at + 1) % names.length), stay[names[at]]);
    };
    set.forEach((b) => b.addEventListener('click', () => { auto = false; show(names.indexOf(b.dataset.go)); }));
    onStage(one, (on) => { here = on; if (!on) auto = true; run(); });
    phone.addEventListener('change', run);
    again.push(() => { auto = true; });
    follow.push(run);
    if (!ready) addEventListener('load', () => { ready = true; run(); });
  }

  /* ── 2. 주소 한 줄이 일곱 칸으로 채워진다 ── */
  const draft = $('.draft');
  if (draft) {
    const cells = all('.cells [data-c]', draft), sound = $('.sound', draft), film = $('.film video', draft), pics = all('.pics [data-p]', draft), line = $('.url', draft), typed = $('[data-type]', draft), full = typed.textContent, list = $('.cells', draft);
    let here = false, done = false, timers = [], loud = false, now = 1, stood = root.classList.contains('stopped');
    // 「소리」 줄에서는 이 광고의 연주를 그 자리에서 들어 본다
    const voice = (on) => { loud = on; film.muted = !on; sound.setAttribute('aria-pressed', on); sound.textContent = on ? sound.dataset.on : sound.dataset.off; };
    // 영상의 on은 load()가 지웠다가 돌기 시작하면 다시 켜니, 고른 칸은 따로 적어 둔다
    const chosen = (p) => p.dataset.p.split(' ').includes(String(now));
    const pick = (i) => {
      if (i !== 5) voice(false);
      now = i;
      cells.forEach((c, k) => c.classList.toggle('on', k === i));
      pics.forEach((p) => p.classList.toggle('on', chosen(p)));
      run();
    };
    const run = () => pics.forEach((p) => { if (p.tagName !== 'VIDEO') return; if (chosen(p) && (loud ? !document.hidden && !root.classList.contains('watching') : here && !halted())) play(p, () => { if (loud) { voice(false); run(); } }); else p.pause(); });
    const finish = () => { timers.forEach(clearTimeout); timers = []; done = true; typed.textContent = full; line.classList.remove('typing'); list.classList.remove('wait'); };
    const start = () => {
      done = true;
      list.classList.add('wait'); line.classList.add('typing'); typed.textContent = ''; pick(-1); pics[0].classList.add('on');
      const later = (t, f) => timers.push(setTimeout(f, t));
      [...full].forEach((c, i) => later(260 + i * 38, () => { typed.textContent += c; }));
      const base = 260 + full.length * 38 + 380;
      cells.forEach((c, i) => later(base + i * 620, () => { line.classList.remove('typing'); c.parentNode.classList.add('in'); pick(i); }));
      later(base + cells.length * 620 + 900, () => { finish(); pick(1); });
    };
    cells.forEach((c, i) => {
      const go = () => { finish(); pick(i); };                 // 시연이 시작되기 전에 골라도, 뒤늦게 시작해 고른 것을 지우지 않는다
      c.addEventListener('click', go);
      c.addEventListener('focus', () => { if (c.matches(':focus-visible')) go(); });
      c.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' && !timers.length && !loud) pick(i); });
    });
    sound.addEventListener('click', () => { const on = !loud; finish(); if (on) { pick(5); load(film); } voice(on); run(); });
    film.addEventListener('error', () => { if (loud) { voice(false); delete film.dataset.now; run(); } });
    pick(1);
    onStage(draft, (on) => { here = on; if (on && !done && !halted()) start(); run(); });
    // 소리는 이 구역이 화면에서 다 사라지거나 움직임을 멈출 때 함께 꺼진다
    onSight(draft, (on) => { if (!on && loud) { voice(false); run(); } });
    follow.push(() => { const h = root.classList.contains('stopped'); if (h && !stood) voice(false); stood = h; if (halted() && timers.length) { finish(); pick(1); } run(); });
  }

  /* ── 4. 열 명의 얼굴 ── */
  const faces = $('.rowf');
  if (faces) {
    // 휴대폰에서는 누른 얼굴이 위에 크게 열리고, 한 번 더 누르면 캐스팅북으로 간다
    const row = all('a:not(.book)', faces), on = (a) => row.forEach((x) => x.classList.toggle('on', x === a));
    row.forEach((a) => a.addEventListener('click', (e) => { if (phone.matches && !a.classList.contains('on')) { e.preventDefault(); on(a); } }));
  }

  /* ── 5. 같은 여섯 칸이 방향, 글, 장면으로 바뀐다 ── */
  const steps = $('.steps');
  if (steps) {
    const set = all('[data-look]', steps).filter((b) => b.tagName === 'BUTTON'), films = all('video', steps);
    let timer = 0, here = false, auto = true;
    const run = () => {
      clearTimeout(timer);
      const go = here && !halted(), n = +steps.dataset.look;
      films.forEach((v) => { if (go && n === 3) play(v); else { if (go) load(v); v.pause(); } });
      if (go && auto && n < 3) timer = setTimeout(() => look(n + 1), n === 1 ? 3400 : 3000);
    };
    const look = (n) => { steps.dataset.look = n; set.forEach((b) => b.setAttribute('aria-pressed', +b.dataset.look === n)); run(); };
    set.forEach((b) => b.addEventListener('click', () => { auto = false; look(+b.dataset.look); }));
    onStage(steps, (on) => { here = on; run(); });
    again.push(() => { auto = true; });
    follow.push(run);
  }

  /* ── 6. 의견을 남긴 순간부터 그림이 바뀐다. 한 파일의 왼쪽은 처음 판, 오른쪽은 고친 판이다 ── */
  const room = $('.room');
  if (room) {
    const film = $('video', room), notes = all('[data-n]', room), track = $('.track i', room), tag = $('.tag', room), sound = $('.sound', room);
    // [의견이 걸린 장면의 시작, 고친 판으로 넘어가는 때, 장면의 끝]
    const span = [[0, 1.04, 2.06], [4.125, 5.5, 8.27], [10.33, 11.03, 15]];
    const halt = () => root.classList.contains('stopped');
    // here: 방이 화면 가운데에 있다. asked: 손님이 직접 켰다(방이 조금이라도 보이는 동안 이어진다). leg: 움직임을 멈춰 둔 손님에게는 고른 의견의 장면까지만 보인다
    let here = false, asked = false, loud = false, leg = null, stood = halt(), pick = -1;
    const voice = (on) => { loud = on; film.muted = !on; if (sound) { sound.setAttribute('aria-pressed', on); sound.textContent = on ? sound.dataset.on : sound.dataset.off; } };
    const run = () => {
      if (document.hidden || root.classList.contains('watching') || !(asked || (here && !halt()))) { film.pause(); return; }
      load(film); film.muted = !loud;
      // 소리를 켠 채로 틀지 못하면 까닭이 무엇이든 단추를 되돌리고 소리 없이 잇는다
      film.play().catch((e) => { if (loud && e.name !== 'AbortError') { voice(false); film.play().catch(() => {}); } });
    };
    const quit = () => { asked = false; leg = null; voice(false); run(); };
    const mark = (i) => notes.forEach((b, k) => b.classList.toggle('on', k === i));
    const paint = (t) => {
      // 누른 의견은 영상이 그 장면에 닿기 전부터 켜 두고, 닿은 뒤부터 다시 영상을 따라간다
      if (pick >= 0 && (t < span[pick][0] || t >= span[pick][2])) return;
      pick = -1;
      const i = span.findIndex(([a, , c]) => t >= a && t < c), fresh = i < 0 || t >= span[i][1];
      film.classList.toggle('new', fresh);
      tag.textContent = i < 0 ? '' : fresh ? tag.dataset.new : tag.dataset.old;
      mark(i); notes.forEach((b, k) => b.classList.toggle('done', t >= span[k][1]));
      track.style.setProperty('--p', film.duration ? t / film.duration : 0);
      if (leg && !film.seeking && (t < leg[0] - 0.1 || t > leg[1] - 0.05)) quit();
    };
    if (film.requestVideoFrameCallback) { const tick = (_, f) => { paint(f.mediaTime); film.requestVideoFrameCallback(tick); }; film.requestVideoFrameCallback(tick); } else film.addEventListener('timeupdate', () => paint(film.currentTime));
    for (const e of ['seeked', 'loadedmetadata']) film.addEventListener(e, () => paint(film.currentTime));
    notes.forEach((b, i) => b.addEventListener('click', () => {
      leg = null; asked = true; pick = i; mark(i);
      if (i === 2) voice(true);
      run();
      // 자리를 옮긴 다음에 끝낼 때를 건다. 먼저 걸면 첫 장(0초)에서 바로 끝난 것으로 읽는다
      const go = () => { film.currentTime = span[i][0] + 0.02; leg = halt() ? [span[i][0], Math.min(span[i][2], 14.8)] : null; run(); };
      if (film.readyState) go(); else film.addEventListener('loadedmetadata', go, { once: true });
    }));
    if (sound) sound.addEventListener('click', () => {
      if (loud) { if (halt()) quit(); else voice(false); return; }
      asked = true; leg = null; voice(true); run();
    });
    onStage(room, (on) => { here = on; run(); });
    // 소리 장치가 말을 듣지 않는 컴퓨터에서는 보던 자리에서 소리 없이 잇는다
    film.addEventListener('error', () => {
      if (!loud) return;
      const t = film.currentTime;
      voice(false); delete film.dataset.now;
      film.addEventListener('loadedmetadata', () => { film.currentTime = t; }, { once: true });
      run();
    });
    // 소리는 방이 화면에서 다 사라질 때 함께 꺼진다
    onSight(room, (on) => { if (!on) quit(); });
    follow.push(() => { const h = halt(); if (h && !stood) quit(); else run(); stood = h; });
  }

  /* ── 7. 수상작 두 편이 보이는 동안 흐른다 ── */
  all('.prize .cut').forEach((cut) => {
    const v = $('video', cut);
    let here = false;
    const run = () => { if (here && !halted()) play(v); else v.pause(); };
    onStage(cut, (on) => { here = on; run(); }, '-12% 0px -12% 0px');
    follow.push(run);
  });

  /* ── 광고를 보고 온 손님이면 그 광고 이름(from, utm)을 의뢰서까지 들고 간다 ── */
  const from = [...new URLSearchParams(location.search)].filter(([k, v]) => /^utm_(source|medium|campaign|content|term)$/.test(k) || (k === 'from' && /^[a-z0-9_-]{2,60}$/.test(v)));
  if (from.length) all('a[href^="https://workspace.synk.im/pulse-app/"]').forEach((a) => { const u = new URL(a.href); from.forEach(([k, v]) => u.searchParams.set(k, v.slice(0, 80))); a.href = u; });
})();
