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
  const onStage = (el, fn, margin = '-38% 0px -38% 0px') => new IntersectionObserver(([e]) => fn(e.isIntersecting), { rootMargin: margin }).observe(el);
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
    // phase: 0 멈춤, 1 재생을 기다림, 2 지금 시각의 장을 기다림, 3 하루를 도는 중
    let phase = 0, turnNo = 0, here = false, toured = false, held = null, aim = 0, was = 0, last = 0, gone = 0, dawn = false, shown = -1, wait = 0, want = '';
    const place = (i) => (i + 0.3) / FRAMES * SEC;                         // 그 10분 칸의 장이 서 있는 시각
    const slotOf = (t) => Math.floor(t / SEC * FRAMES + 0.05) % FRAMES;    // 장의 시각은 백만분의 1초에서 잘려 온다
    const ahead = (a, b) => ((a - b) % SEC + SEC) % SEC;                   // b에서 a까지 앞으로 간 시간. 자정을 넘어도 이어진다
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
      if (slot !== shown) { shown = slot; bar.value = slot; bar.setAttribute('aria-valuetext', (document.documentElement.lang === 'en' ? String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(Math.floor(m % 60)).padStart(2, '0') + ', ' : Math.floor(m / 60) + '시 ' + Math.floor(m % 60) + '분, ') + n); }
    };
    const closer = (k) => { stage.dataset.k = k; near.forEach((p) => p.classList.toggle('on', +p.dataset.k === k)); six.forEach((b) => b.setAttribute('aria-pressed', +b.dataset.k === k)); };
    const picture = (i) => {
      const u = want = file(i);
      // 큰 그림이 서면 그 위의 멈춘 영상을 거둔다
      const done = () => { if (!phase && (held === null || held === i)) rest(); };
      if (still.getAttribute('src') === u && still.naturalWidth) { done(); return; }
      const im = new Image();
      // 시각을 이어서 옮기면 앞에 부른 그림이 늦게 올 수 있다. 마지막에 고른 그림만 세운다
      im.onload = () => { if (want !== u) return; still.src = u; done(); };
      // 그림을 받지 못하면 멈춘 영상을 그 시각의 장으로 맞춰 두고, 다음 눈금에서 다시 받는다
      im.onerror = () => { if (want === u && !phase && film.readyState && film.classList.contains('on')) film.currentTime = place(i); };
      im.src = u;
    };
    const load = () => { const u = film.dataset[kind() === 't' ? 'dayT' : 'dayW']; if (film.dataset.now !== u || film.error) { film.dataset.now = u; film.classList.remove('on'); film.muted = true; film.preload = 'auto'; film.src = u; } };
    const rest = () => { phase = 0; film.pause(); film.classList.remove('on'); };
    const lit = (m) => six.forEach((b) => b.classList.toggle('lit', m !== null && Math.abs(+b.dataset.t - m) < 45));
    // 지금 시각에서 출발해 하루를 한 바퀴 돌고 지금으로 돌아와 멈춘다
    const begin = (t) => { phase = 3; toured = true; dawn = false; gone = 0; last = t; film.classList.add('on'); paint(seoul()); };
    const step = (t) => {
      if (film.seeking) return;
      // 출발할 칸의 장이 그려지면 연다. 자리를 옮기기 전(was)에 그려진 장은 늦게 와도 쓰지 않는다
      if (phase === 2 && (slotOf(t) === slotOf(aim) || (ahead(t, aim) < 0.5 && ahead(was, t) > 0.5))) { begin(t); return; }
      if (phase !== 3) return;
      const d = ahead(t, last);
      if (d > SEC / 2) return;      // 늦게 온 앞 장은 버린다
      gone += d; last = t;
      if (gone > SEC - 0.02) { end(); return; }
      const m = Math.min(DAY - 1, (t + 0.001) / SEC * DAY);
      paint(m); lit(m);
    };
    const now = () => { const m = seoul(); paint(m); picture(Math.floor(m / 10)); };
    // 영상을 바로 멈추고 지금 시각의 그림으로 바꾼다. 반도 못 보고 멎었으면 다시 왔을 때 처음부터 돈다
    const end = () => { if (phase === 3 && gone < SEC / 2) toured = false; phase = 0; lit(null); film.pause(); now(); };
    const tour = () => {
      if (phase || toured || held !== null || !here || halted()) return;
      load();
      phase = 1;
      const my = ++turnNo;
      // 아이폰은 재생을 부르기 전에는 영상을 받지 않는다. 그래서 가려 둔 채 먼저 틀고, 받아지면 지금 시각의 자리로 옮긴다
      film.play().then(() => {
        if (my !== turnNo || phase !== 1) return;
        was = film.currentTime; aim = place(Math.floor(seoul() / 10)); dawn = false; phase = 2;
        film.playbackRate = 0.6; film.currentTime = aim;
      }, () => { if (my === turnNo && phase === 1) phase = 0; });
    };
    // 영상이 스스로 멎으면 지금 시각의 그림으로 돌아온다. 자정에서 되풀이하지 않고 멎는 브라우저에서는 새벽으로 한 번 잇는다
    film.addEventListener('pause', () => {
      if (phase < 2) return;
      const midnight = phase === 2 ? slotOf(aim) > FRAMES - 3 : gone < SEC - 0.1 && (last > SEC - 0.6 || last < 0.3), my = turnNo;
      if (dawn || !midnight || halted()) { end(); return; }
      if (phase === 2) begin(aim);
      dawn = true;
      film.play().catch(() => { if (my === turnNo && phase === 3) end(); });
    });
    const frames = !!film.requestVideoFrameCallback, tick = (_, f) => { step(f.mediaTime); film.requestVideoFrameCallback(tick); };
    if (frames) film.requestVideoFrameCallback(tick);
    // 가려 둔 영상의 장은 알려 주지 않는 브라우저도 있다. 그때는 출발할 자리를 지나 흐르기 시작한 것을 보고 연다
    film.addEventListener('timeupdate', () => {
      const t = film.currentTime, on = ahead(t, aim);
      if (phase === 2 && !film.seeking && on > 0.02 && on < SEC / 2) begin(t); else if (!frames) step(t);
    });
    const stop = () => { if (phase === 3) end(); else if (phase) rest(); };
    // 눈금을 밀면 그 시각으로 간다. 놓으면 큰 그림으로 바꾼다
    const hold = (i) => { phase = 0; toured = true; lit(null); held = i; back.hidden = false; film.pause(); };
    const seek = () => {
      hold(+bar.value); closer(0); load(); paint(held * 10);
      const at = () => { if (held !== null) film.currentTime = place(held); };
      if (film.readyState) at(); else { film.addEventListener('loadedmetadata', at, { once: true }); film.play().then(() => { if (!phase) film.pause(); }).catch(() => {}); }
    };
    // 그 시각의 큰 그림이 먼저 섰으면, 늦게 도착한 영상 장으로 덮지 않는다
    film.addEventListener('seeked', () => { if (held !== null && stage.dataset.k === '0' && still.getAttribute('src') !== file(held)) film.classList.add('on'); });
    bar.addEventListener('input', seek);
    bar.addEventListener('change', () => { if (held !== null) picture(held); });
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
    setInterval(() => { if (phase === 3 || document.hidden) return; if (held === null) now(); else picture(held); }, 5000);
    phone.addEventListener('change', () => { rest(); lit(null); if (held === null) now(); else picture(held); });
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
