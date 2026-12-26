// /ai/, /en/ai/ 전용: 강의실의 슬라이드, 사무실의 하루, 여섯 역할, 긴 책상
// 멈춤 단추와 전체 보기 창은 홈과 같은 home-daynight.js가 맡고, 여기서는 그 상태(html의 stopped, watching)를 따른다
(() => {
  const root = document.documentElement, $ = (s, el = document) => el.querySelector(s), all = (s, el = document) => [...el.querySelectorAll(s)];
  const phone = matchMedia('(max-width:560px),(orientation:portrait)');
  const calm = matchMedia('(prefers-reduced-motion:reduce)');
  const halted = () => document.hidden || root.classList.contains('stopped') || root.classList.contains('watching');
  // 멈춰 두었던 움직임을 다시 켜면(again) 손으로 고른 장면에서도 저절로 넘어가기가 이어진다
  let was = root.classList.contains('stopped');
  const follow = [], again = [], tell = () => { const now = root.classList.contains('stopped'); if (was && !now) again.forEach((f) => f()); was = now; follow.forEach((f) => f()); };
  new MutationObserver(tell).observe(root, { attributes: true, attributeFilter: ['class'] });
  document.addEventListener('visibilitychange', tell);
  const onStage = (el, fn, margin = '-38% 0px -38% 0px') => new IntersectionObserver((es) => fn(es.pop().isIntersecting), { rootMargin: margin }).observe(el);
  const two = (n) => String(n).padStart(2, '0');
  // 서울은 한 해 내내 세계 표준시보다 아홉 시간 빠르다
  const seoul = () => { const d = new Date(Date.now() + 324e5); return d.getUTCHours() * 60 + d.getUTCMinutes(); };
  const jobs = all('.ticks i').map((i) => ({ at: +i.dataset.t, name: i.dataset.n }));
  const turn = (m) => { let k = jobs.length - 1; for (let i = 0; i < jobs.length; i++) if (jobs[i].at <= m) k = i; return [jobs[k], jobs[(k + 1) % jobs.length]]; };

  const hhmm = (m) => two(Math.floor(m / 60)) + ':' + two(Math.floor(m % 60));

  /* ── 1. 강의실의 스크린에 슬라이드 세 장이 넘어간다. 검은 장이 뜨면 방도 어두워진다 ── */
  const hall = $('.hall');
  if (hall) {
    const set = all('[data-go]', hall), clock = $('time', hall), job = $('[data-h]', hall), stay = [0, 5200, 6200, 5600];
    let at = 1, timer = 0, here = false, auto = true, ready = document.readyState === 'complete';
    const run = () => { clearTimeout(timer); if (auto && here && ready && !halted()) timer = setTimeout(() => show(at % 3 + 1), stay[at]); };
    const show = (n) => { at = n; hall.dataset.at = n; set.forEach((b) => b.setAttribute('aria-pressed', +b.dataset.go === n)); run(); };
    set.forEach((b) => b.addEventListener('click', () => { auto = false; show(+b.dataset.go); }));
    const tick = () => { const m = seoul(); clock.textContent = hhmm(m); if (jobs.length) job.textContent = turn(m)[0].name; };
    tick(); setInterval(tick, 5000);
    onStage(hall, (on) => { here = on; if (!on) auto = true; run(); });
    again.push(() => { auto = true; });
    follow.push(run);
    if (!ready) addEventListener('load', () => { ready = true; run(); });
  }

  /* ── 1-2. 사무실의 하루. 영상 한 장이 10분이고(24시간 144장, 초당 24장), 멈춘 자리에는 같은 순간의 큰 그림이 선다.
        아래 여섯 칸을 누르면 그 시각의 책상으로 다가간다 ── */
  const wall = $('.wall');
  if (wall && jobs.length) {
    const stage = $('.stage', wall), sky = $('.sky', wall), still = $('img.now', sky), film = $('video', sky), bar = $('input', wall), day = $('.day', wall), clock = $('.cap time', wall), name = $('.cap b', wall), back = $('.back', wall), zone = $('.cap .vh', wall);
    const six = all('.six button', wall), near = all('.near', wall);
    const DAY = 1440, SEC = 6, FRAMES = 144;
    // phase: 0 멈춤, 1 재생을 기다림, 2 떠날 칸의 장을 기다림, 3 하루를 도는 중
    // home은 떠난 10분 칸, far는 거기서 앞으로 간 장의 수, held는 손님이 고른 칸
    let phase = 0, turnNo = 0, here = false, toured = false, kicks = 0, held = null, home = 0, far = 0, shown = -1, wait = 0, want = '';
    const place = (i) => (i + 0.3) / FRAMES * SEC;      // 그 10분 칸의 장이 서 있는 시각
    const slotOf = (t) => Math.floor(t / SEC * FRAMES + 0.05) % FRAMES;      // 장의 시각은 백만분의 1초에서 잘려 온다
    const kind = () => (phone.matches ? 't' : 'w');
    // 그림마다 폴더가 다르다: data-h에 가로 144장, 세로 144장의 폴더 이름이 열여섯 글자씩 이어져 있다
    const file = (i) => { const k = kind(), h = sky.dataset.h; return sky.dataset.day + (h ? h.substr(((k === 't' ? 144 : 0) + i) * 16, 16) + '/' : '') + k + '-' + String(i).padStart(3, '0') + '.webp'; };
    // 시각, 눈금, 지금 하는 일을 한꺼번에 맞춘다. 고른 책상이 있으면 그 이름을 쓴다
    const paint = (m, pick) => {
      const slot = Math.floor(m / 10), n = pick ? pick.dataset.n : turn(m)[0].name;
      day.style.setProperty('--at', (m / DAY).toFixed(4));
      clock.textContent = pick ? pick.dataset.c : hhmm(m);
      zone.hidden = !!pick && !/^\d\d:\d\d$/.test(pick.dataset.c);      // 「30분마다」 앞에는 「서울 시각」을 붙여 읽지 않는다
      if (name.textContent !== n) name.textContent = n;
      if (slot !== shown || +bar.value !== slot) { shown = slot; bar.value = slot; bar.setAttribute('aria-valuetext', (document.documentElement.lang === 'en' ? String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(Math.floor(m % 60)).padStart(2, '0') + ', ' : Math.floor(m / 60) + '시 ' + Math.floor(m % 60) + '분, ') + n); }
    };
    const closer = (k) => { stage.dataset.k = k; near.forEach((p) => p.classList.toggle('on', +p.dataset.k === k)); six.forEach((b) => b.setAttribute('aria-pressed', +b.dataset.k === k)); };
    const lit = (m) => six.forEach((b) => b.classList.toggle('lit', m !== null && Math.abs(+b.dataset.t - m) < 45));

    // 큰 그림. 마지막에 부탁한 것만 세우고, 서면 그 위의 멈춘 영상을 거둔다
    const picture = (i) => {
      const u = want = file(i);
      const done = () => { if (!phase && (held === null || held === i)) film.classList.remove('on'); };
      if (still.getAttribute('src') === u && still.naturalWidth) { done(); return; }
      const im = new Image();
      im.onload = () => { if (want !== u) return; still.src = u; done(); };
      // 그림을 받지 못하면 멈춘 영상을 그 시각의 장으로 맞춰 두고, 다음 눈금에서 다시 받는다
      im.onerror = () => { if (want === u && !phase && film.readyState && film.classList.contains('on')) film.currentTime = place(i); };
      im.src = u;
    };
    const now = () => { const m = seoul(); paint(m); picture(Math.floor(m / 10)); };

    // 영상. 지금 시각에서 떠나 하루를 한 바퀴 돌고 지금으로 돌아와 멈춘다
    const load = () => { const u = film.dataset[kind() === 't' ? 'dayT' : 'dayW']; if (film.dataset.now !== u || film.error) { film.dataset.now = u; film.classList.remove('on'); film.muted = true; film.preload = 'auto'; film.src = u; } };
    const tour = () => {
      if (phase || toured || held !== null || !here || halted()) return;
      load(); phase = 1; kicks = 0;
      const my = ++turnNo, mine = () => my === turnNo && phase === 1;
      // 아이폰은 재생을 부르기 전에는 영상을 받지 않는다. 그래서 가려 둔 채 먼저 틀고, 받아지면 지금 시각의 자리로 옮긴다
      film.play().then(() => {
        if (!mine()) return;
        home = Math.floor(seoul() / 10); far = 0; phase = 2; film.playbackRate = 0.6; film.currentTime = place(home);
      }, () => { if (mine()) phase = 0; });
    };
    // 멈추고 지금 시각의 그림으로 돌아온다. 반도 못 보고 멎었으면 다시 왔을 때 처음부터 돈다
    const end = () => { if (phase === 3 && far < FRAMES / 2) toured = false; phase = 0; lit(null); film.pause(); if (held === null) now(); };
    const begin = () => { phase = 3; toured = true; film.classList.add('on'); paint(seoul()); };
    // 화면에 그려진 장(drawn)이나 재생 위치를 받아 시계를 맞춘다. 진행은 떠난 칸에서 앞으로 간 장의 수(n)로만 세므로,
    // 알림이 빠지거나 겹쳐 와도, 자정을 넘어도 어긋나지 않는다
    const step = (t, drawn) => {
      if (phase < 2 || film.seeking) return;
      const i = slotOf(t), n = (i - home + FRAMES) % FRAMES;
      if (phase === 2) {
        // 떠날 칸의 장이 그려지면 연다. 그 장의 알림을 놓쳤거나 가려 둔 영상의 장을 알려 주지 않는 브라우저에서는, 그 칸을 막 지났을 때 되감아 연다
        if (drawn ? i >= home && n < 6 : n && n < FRAMES / 2) { if (n) film.currentTime = place(home); begin(); }
        return;
      }
      if (n < far - FRAMES / 2) { end(); return; }      // 떠난 칸으로 돌아왔다
      if (n > far) { far = n; paint(i * 10); lit(i * 10); }      // 늦게 온 앞 장은 버린다
    };
    if (film.requestVideoFrameCallback) { const tick = (_, f) => { step(f.mediaTime, true); film.requestVideoFrameCallback(tick); }; film.requestVideoFrameCallback(tick); }
    film.addEventListener('timeupdate', () => step(film.currentTime));
    // 영상이 스스로 멎으면(자정에서 되풀이하지 않는 브라우저, 걸려 온 전화) 이어서 틀고, 그래도 멎으면 지금 시각의 그림으로 돌아온다
    film.addEventListener('pause', () => {
      if (phase < 2 || !film.paused) return;
      if (halted() || ++kicks > 3) { end(); return; }
      const my = turnNo;
      film.play().catch(() => { if (my === turnNo && phase > 1) end(); });
    });

    // 눈금과 책상. 고르면 영상은 멈추고, 앞서 부탁한 그림은 늦게 와도 쓰지 않는다
    const hold = (i) => { phase = 0; toured = true; lit(null); held = i; want = ''; back.hidden = false; film.pause(); };
    const peek = () => { if (held !== null && film.readyState) film.currentTime = place(held); };
    const seek = () => {
      hold(+bar.value); closer(0); load(); paint(held * 10); peek();
      if (!film.readyState) film.play().then(() => { if (!phase) film.pause(); }, () => {});
    };
    film.addEventListener('loadedmetadata', peek);
    // 그 시각의 큰 그림이 먼저 섰으면, 늦게 도착한 영상 장으로 덮지 않는다
    film.addEventListener('seeked', () => { if (held !== null && stage.dataset.k === '0' && still.getAttribute('src') !== file(held)) film.classList.add('on'); });
    bar.addEventListener('input', seek);
    bar.addEventListener('change', () => { if (held !== null) picture(held); });
    // 손잡이 위를 누르거나 아이폰에서 줄을 누르면 값이 따라오지 않는다. 그때는 누른 자리의 시각으로 옮긴다.
    // 손가락은 끌지 않고 떼었을 때 맞춘다. 쪽을 밀어 내리는 손가락은 떼기 전에 신호가 끊겨 여기로 오지 않는다
    let press = [0, 0];
    const put = (x) => {
      const r = day.getBoundingClientRect(), i = Math.max(0, Math.min(FRAMES - 1, Math.round((x - r.left) / r.width * FRAMES)));
      if (i !== +bar.value) { bar.value = i; seek(); picture(i); }
    };
    bar.addEventListener('pointerdown', (e) => { press = [e.clientX, e.clientY]; });
    bar.addEventListener('pointerup', (e) => { if (e.pointerType === 'touch' && Math.hypot(e.clientX - press[0], e.clientY - press[1]) < 10) put(e.clientX); });
    bar.addEventListener('click', (e) => { if (e.detail) put(e.clientX); });
    const leave = () => { held = null; back.hidden = true; closer(0); end(); };
    six.forEach((b) => b.addEventListener('click', () => {
      if (stage.dataset.k === b.dataset.k) { leave(); return; }      // 켜 둔 칸을 다시 누르면 사무실 전체로 돌아간다
      const i = Math.floor(+b.dataset.t / 10);
      hold(i); paint(+b.dataset.t, b); closer(+b.dataset.k); picture(i);
      // 휴대폰처럼 무대가 화면 위로 지나가 있으면 다가간 책상이 보이는 자리로 올린다
      const r = stage.getBoundingClientRect(), nav = $('.pnav'), top = nav ? nav.offsetHeight : 0;
      if (Math.min(r.bottom, innerHeight) - Math.max(r.top, top) < Math.min(r.height, innerHeight - top) * 0.7) stage.scrollIntoView({ block: 'start', behavior: calm.matches ? 'auto' : 'smooth' });
    }));
    back.addEventListener('click', () => { bar.focus({ preventScroll: true }); leave(); });

    // 5초마다 시계를 지금에 맞춘다. 도는 중이면 나아가는지 보고, 한 칸도 못 갔으면(연결이 끊긴 때) 지금 시각의 그림으로 돌아온다
    let seen = -1;
    setInterval(() => {
      if (phase < 2 || document.hidden) seen = -1; else if (seen === far) end(); else seen = far;
      if (phase > 1 || document.hidden) return;
      if (held === null) now(); else picture(held);
    }, 5000);
    // 기기를 돌리면 그림과 영상을 그 비율의 것으로 바꾸고, 보던 하루는 처음부터 다시 돈다
    phone.addEventListener('change', () => { end(); film.classList.remove('on'); if (held !== null) picture(held); tour(); });
    const stop = () => { if (phase) end(); };
    // 뒤로 돌아온 쪽에서 사파리는 눈금 값만 한 박자 늦게 처음으로 되돌린다. 그 뒤에 보이는 시각의 칸으로 다시 맞춘다
    addEventListener('pageshow', () => setTimeout(() => { bar.value = shown; }, 60));
    follow.push(() => { if (halted()) stop(); else tour(); });
    onStage(wall, (on) => { here = on; clearTimeout(wait); if (on) wait = setTimeout(tour, 450); else stop(); });
    paint(seoul());
  }

  /* ── 2. 한 편이 조사부터 회고까지 지나가는 여섯 단계 ── */
  const crew = $('.crew');
  if (crew) {
    const set = all('[data-go]', crew), stay = [0, 4200, 4600, 5400, 8200, 6400, 4800], films = { 3: $('.try video', crew), 5: $('.post video', crew) };
    let timer = 0, swap = 0, here = false, auto = true;
    const load = (v) => { if (!v.src || v.error) { v.muted = true; v.preload = 'auto'; v.src = v.dataset.v; } };
    Object.values(films).forEach((v) => v.addEventListener('playing', () => v.classList.add('on')));
    const run = () => {
      clearTimeout(timer);
      const go = here && !halted(), n = +crew.dataset.at;
      for (const k in films) { const v = films[k]; if (go && +k === n) { load(v); v.play().catch(() => {}); } else { if (go && +k === n + 1) load(v); v.pause(); } }
      if (go && auto) timer = setTimeout(() => show(n % 6 + 1), stay[n]);
    };
    const show = (n) => {
      if (films[n] && films[n].readyState) films[n].currentTime = 0;
      crew.dataset.at = n;
      set.forEach((b) => b.setAttribute('aria-pressed', +b.dataset.go === n));
      // 움직임을 줄인 손님에게도 처음 그림과 지적한 자리를 먼저 보인 뒤에 고친 그림으로 바꾼다
      clearTimeout(swap); crew.classList.toggle('old', calm.matches && n === 4);
      if (calm.matches && n === 4) swap = setTimeout(() => crew.classList.remove('old'), 4600);
      run();
    };
    set.forEach((b) => b.addEventListener('click', () => { auto = false; show(+b.dataset.go); }));
    // 키보드로 이 구역에 들어온 손님이 읽는 동안에는 저절로 넘기지 않는다
    crew.addEventListener('focusin', (e) => { if (auto && e.target.matches(':focus-visible')) { auto = false; run(); } });
    onStage(crew, (on) => { here = on; if (on) crew.classList.add('seen'); else auto = true; run(); });
    again.push(() => { auto = true; });
    follow.push(run);
  }

  /* ── 3. 고른 수업의 자리로 책상이 미끄러진다 ── */
  const study = $('.study');
  if (study) {
    const rows = all('.cur-row', study), spots = all('.long i', study);
    // 책상의 자리는 여섯 수업의 차례(--k), 굵은 표시의 자리는 지금 보이는 이름의 차례(--c)다
    const slide = () => {
      const k = rows.findIndex((r) => r.getAttribute('aria-current') === 'true'), seen = rows.filter((r) => !r.parentNode.hidden);
      if (k >= 0) { study.style.setProperty('--k', k); study.style.setProperty('--c', Math.max(0, seen.indexOf(rows[k]))); }
      rows.forEach((r) => { const i = seen.indexOf(r); r.parentNode.classList.toggle('first', i === 0); r.parentNode.classList.toggle('edge', i >= 0 && i % 3 === 0); });
    };
    const eye = new MutationObserver(slide);
    rows.forEach((r) => { eye.observe(r, { attributes: true, attributeFilter: ['aria-current'] }); eye.observe(r.parentNode, { attributes: true, attributeFilter: ['hidden'] }); });
    slide();
    // 책상 위의 물건을 눌러도 그 수업이 열린다. 지금 고른 대상에 없는 수업이면 전체로 넓힌 뒤에 연다
    spots.forEach((s, k) => s.addEventListener('click', () => { if (!rows[k]) return; if (rows[k].parentNode.hidden) $('#cur-tab-all').click(); rows[k].click(); }));
  }
})();
