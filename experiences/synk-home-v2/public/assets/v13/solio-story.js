// 솔리오 쪽의 이야기 구역: 돌아가며 한마디씩 하는 단체 사진, 보일 때만 도는 친구들, 펼쳐 읽는 편지, 받은 돈, 물감 네 색, 밤 점검, 갈아입히는 방
// 첫 화면과 앱 화면은 solio.js가 맡는다. 이 대본이 없어도 그림과 글은 모두 그대로 보인다
(() => {
  const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const still = matchMedia('(prefers-reduced-motion:reduce)'), phone = matchMedia('(max-width:560px),(max-width:1100px) and (orientation:portrait)');
  const save = !!(navigator.connection && navigator.connection.saveData);
  const tale = $('.tale');
  if (!tale) return;

  /* ── 보일 때만 도는 영상. 멈춤 단추 하나로 이야기 구역이 모두 멈춘다 ── */
  const loops = $$('.loop[data-v]', tale), holds = $$('.pause', tale), seen = new Set(), onHold = [];
  let stopped = still.matches || save, moved = false;
  const url = (v) => (phone.matches ? v.dataset.m : v.dataset.v) || '';
  const load = (v) => {
    const u = url(v);
    if (v.dataset.now === u) return !!u;
    v.dataset.now = u; v.classList.remove('on'); v.muted = true;
    if (u) { v.preload = 'auto'; v.src = u; } else v.removeAttribute('src');
    return !!u;
  };
  const run = (v) => {
    if (stopped || document.hidden || !seen.has(v) || $('dialog[open]')) { v.pause(); return; }
    if (load(v)) v.play().catch((e) => { if (e.name === 'NotAllowedError' && loops.every((x) => x.paused)) hold(true); });
  };
  const hold = (on) => {
    stopped = on;
    holds.forEach((b) => { b.classList.toggle('held', on); b.setAttribute('aria-label', on ? b.dataset.play : b.dataset.stop); });
    loops.forEach(run);
    onHold.forEach((f) => f(on));
  };
  loops.forEach((v) => v.addEventListener('playing', () => v.classList.add('on')));
  const near = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting && moved && !stopped) load(e.target); }), { rootMargin: '70% 0px' });
  const here = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) seen.add(e.target); else seen.delete(e.target); run(e.target); }), { threshold: 0.2 });
  loops.forEach((v) => { near.observe(v); here.observe(v); });
  addEventListener('scroll', () => { moved = true; loops.forEach((v) => { near.unobserve(v); near.observe(v); }); }, { once: true, passive: true });
  holds.forEach((b) => { b.hidden = false; b.addEventListener('click', () => hold(!stopped)); });
  phone.addEventListener('change', () => loops.forEach(run));
  document.addEventListener('visibilitychange', () => loops.forEach(run));

  /* ── 친구의 말풍선: 그 장면이 화면에 들어오면 한 번 톡 나온다 ── */
  document.documentElement.classList.add('js-talk');
  const once = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { once.unobserve(e.target); setTimeout(() => e.target.classList.add('say-it'), still.matches ? 0 : 260); } }), { rootMargin: '0px 0px -22% 0px' });
  $$('.sc .talk,.purse .talk', tale).forEach((t) => once.observe(t));

  /* ── 단체 사진: 여섯이 돌아가며 한마디씩 한다. 가리킨 친구가 있으면 그 친구가 말한다 ── */
  const team = $('.team'), chat = team && $('.talk', team), doors = team ? $$('.door', team) : [];
  if (chat) {
    let at = -1, wait = 0, shown = false, held = false;
    const put = (i) => {
      const d = doors[i], s = getComputedStyle(d);
      at = i; chat.classList.remove('say-it');
      clearTimeout(wait);
      wait = setTimeout(() => {
        chat.textContent = d.dataset.say;
        for (const k of ['tx', 'ty', 'o']) chat.style.setProperty('--' + k, s.getPropertyValue((phone.matches ? '--m' : '--') + k));
        void chat.offsetWidth;
        chat.classList.add('say-it');
        turn();
      }, still.matches ? 0 : 190);
    };
    const turn = () => { clearTimeout(wait); if (shown && !held && !stopped && !document.hidden) wait = setTimeout(() => put((at + 1) % doors.length), 2700); };
    new IntersectionObserver(([e]) => { shown = e.isIntersecting; if (shown && at < 0) put(0); else turn(); }, { threshold: 0.35 }).observe($('.set', team));
    doors.forEach((d, i) => {
      const on = () => { held = true; if (at !== i || !chat.classList.contains('say-it')) put(i); else clearTimeout(wait); }, off = () => { held = false; turn(); };
      d.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') on(); }); d.addEventListener('pointerleave', off);
      d.addEventListener('focus', () => { if (d.matches(':focus-visible')) on(); }); d.addEventListener('blur', off);
    });
    onHold.push(turn);
    document.addEventListener('visibilitychange', turn);
    phone.addEventListener('change', () => { if (at >= 0) put(at); });
  }
  if (stopped) hold(true);

  /* ── 몽글의 편지 두 통. 첫 편지는 책상 위에 놓인 자리에서 커진다 ── */
  const mail = $('.mailbox');
  if (mail && mail.showModal) {
    const first = $('article', mail), spot = $('#mongle .hot');
    let from = null, fly = null;
    const path = () => {
      const a = spot.getBoundingClientRect(), b = first.getBoundingClientRect();
      return a.width ? { transform: `translate(${a.left - b.left}px,${a.top - b.top}px) scale(${a.width / b.width},${a.height / b.height})` } : { opacity: 0 };
    };
    const open = (b) => {
      from = b.closest('.set') ? $('.txt [data-letters]') : b;
      mail.showModal();
      document.documentElement.classList.add('watching');
      loops.forEach(run);
      $('.x', mail).focus({ preventScroll: true });
      mail.scrollTop = 0;
      if (!still.matches) fly = first.animate([path(), { transform: 'none' }], { duration: 520, easing: 'cubic-bezier(.2,.8,.2,1)' });
    };
    const shut = () => {
      document.documentElement.classList.remove('watching');
      loops.forEach(run);
      if (fly) fly.cancel();
      if (from) from.focus({ preventScroll: true });
      from = null;
    };
    $$('[data-letters]').forEach((b) => b.addEventListener('click', () => open(b)));
    $('.x', mail).addEventListener('click', () => mail.close());
    mail.addEventListener('click', (e) => { if (!e.target.closest('article,.x,.came')) mail.close(); });
    mail.addEventListener('close', shut);
  }

  /* ── 유주: 받았다고 누르면 숫자가 오르고, 동전 한 닢이 떨어져 더미에 얹힌다 ── */
  const purse = $('.purse');
  if (purse) {
    const won = $('.won', purse), vat = $('[data-vat]', purse), heard = $('[data-heard]', purse), say = $('[data-say]', purse), gets = $$('.get1', purse), joys = $$('.loop[data-once]', purse), calm = $('.loop[data-v]', purse), hello = say.innerHTML;
    const f = (n) => n.toLocaleString('ko-KR') + '원', base = 138000, tax0 = +vat.dataset.vat, count = () => gets.filter((x) => x.getAttribute('aria-pressed') === 'true').length;
    let shown = base, owed = tax0, tick = 0;
    const to = (n, v) => {                                    // n은 받은 돈, v는 그 안에 든 부가세
      const a = shown, b = owed, t0 = performance.now(), put = () => { won.textContent = f(shown); vat.textContent = f(owed); };
      heard.textContent = `12월에 받은 돈 ${f(n)}, 그 안에 든 부가세 ${f(v)}`;
      cancelAnimationFrame(tick);
      if (still.matches) { shown = n; owed = v; put(); return; }
      const step = (t) => { const k = Math.min(1, (t - t0) / 620), e = 1 - (1 - k) ** 3; shown = k < 1 ? Math.round((a + (n - a) * e) / 100) * 100 : n; owed = k < 1 ? Math.round(b + (v - b) * e) : v; put(); if (k < 1) tick = requestAnimationFrame(step); };
      tick = requestAnimationFrame(step);
    };
    const src = (v) => { const u = phone.matches ? v.dataset.m : v.dataset.once; if (u && v.dataset.now !== u) { v.dataset.now = u; v.preload = 'auto'; v.src = u; } return !!u; };
    const settle = () => { purse.dataset.n = count(); joys.forEach((v) => { v.classList.remove('on'); v.pause(); }); };
    const cheer = (n) => {                                    // n번째 동전이 떨어지는 몸짓. 끝나면 그 수만큼 얹힌 그림이 남는다
      const v = joys[n - 1];
      joys.forEach((x) => { if (x !== v) { x.classList.remove('on'); x.pause(); } });
      if (!v || stopped || still.matches || !src(v)) { settle(); return; }
      purse.dataset.n = n - 1;
      v.currentTime = 0;
      v.play().catch(settle);
    };
    joys.forEach((v) => {
      v.addEventListener('playing', () => v.classList.add('on'));
      v.addEventListener('ended', () => { if (calm && calm.readyState > 1) calm.currentTime = 0; settle(); });
      v.addEventListener('error', settle);
    });
    onHold.push((on) => { if (on) settle(); });
    gets.forEach((b) => {
      b.setAttribute('aria-pressed', 'false');
      b.addEventListener('click', () => {
        const on = b.getAttribute('aria-pressed') !== 'true';
        b.setAttribute('aria-pressed', on);
        $('span', b).textContent = on ? '받음' : '입금 확인';
        const got = gets.filter((x) => x.getAttribute('aria-pressed') === 'true').map((x) => +x.dataset.won);
        to(got.reduce((n, x) => n + x, base), got.reduce((n, x) => n + Math.round(x / 11), tax0));   // 부가세는 앱과 같이 한 건마다 11로 나눠 반올림한다
        if (on) say.innerHTML = '<span class="l">받았어요!</span> <span class="l">장부에도 적어 두었어요.</span>'; else say.innerHTML = hello;
        if (on) cheer(count()); else settle();
      });
    });
    new IntersectionObserver(([e], io) => { if (e.isIntersecting) { io.disconnect(); $$('.coin', purse).forEach((i) => { i.loading = 'eager'; }); if (!still.matches && !save) joys.forEach(src); } }, { rootMargin: '40% 0px' }).observe(purse);
  }

  /* ── 모루: 색이나 글꼴을 고르면 간판과 상자, 종이 가방이 함께 바뀐다 ── */
  const moru = $('#moru');
  if (moru) {
    const pics = $$('.tint', moru), set = $$('.paints button', moru), now = { c: 'navy', f: 'serif' };
    const get = (p) => { if (p && !p.src) p.src = p.dataset.src; return p; };
    const ready = () => { if (!save) pics.forEach((p) => { const [c, f] = p.dataset.k.split('-'); if (c === now.c || f === now.f) get(p); }); };   // 다음에 누를 수 있는 그림만 미리 받는다
    const pick = (part) => {
      Object.assign(now, part);
      const k = now.c + '-' + now.f, p = get(pics.find((x) => x.dataset.k === k));
      set.forEach((b) => b.setAttribute('aria-pressed', b.dataset.c === now.c || b.dataset.f === now.f));
      moru.dataset.k = k;
      const turn = () => { if (moru.dataset.k === k) { pics.forEach((x) => x.classList.toggle('on', x === p)); ready(); } };
      if (p) p.decode().then(turn, turn); else turn();
    };
    $$('button[data-c]', moru).forEach((b) => b.addEventListener('click', () => pick({ c: b.dataset.c })));
    $$('button[data-f]', moru).forEach((b) => b.addEventListener('click', () => pick({ f: b.dataset.f })));
    new IntersectionObserver(([e], io) => { if (e.isIntersecting) { io.disconnect(); ready(); } }, { rootMargin: '30% 0px' }).observe(moru);
  }

  /* ── 밤 점검: 솔리오가 등을 켜는 차례대로 아래의 네 갈래가 굵어진다 ── */
  const night = $('#solio-night'), watch = night && $('.loop', night);
  if (watch) {
    const four = $$('.four>div', night), at = JSON.parse(watch.dataset.lit || '[]'), word = $('.talk', night);
    const light = () => {
      const k = watch.duration ? watch.currentTime / watch.duration : 1;
      four.forEach((d, i) => { const [a, b] = at[i] || [2, 2]; d.classList.toggle('lit', a < b ? k >= a && k < b : k >= a || k < b); });
      if (night.classList.contains('checking')) word.classList.toggle('say-it', four.every((d) => d.classList.contains('lit')));   // 네 등이 다 켜진 다음에만 말한다
    };
    watch.addEventListener('timeupdate', light);
    watch.addEventListener('playing', () => night.classList.add('checking'));
    watch.addEventListener('pause', () => { night.classList.remove('checking'); word.classList.add('say-it'); });   // 등이 켜지는 도중에 멈춰도 말은 남는다
  }

  /* ── 준비하고 있는 방 ── */
  const next = $('.next');
  if (next) {
    const pics = $$('.rooms picture', next), set = $$('.doors3 button', next);
    set.forEach((b) => b.addEventListener('click', () => {
      const p = pics.find((x) => x.dataset.r === b.dataset.r), i = $('img', p);
      next.dataset.r = b.dataset.r;
      set.forEach((x) => x.setAttribute('aria-pressed', x === b));
      const turn = () => { if (next.dataset.r === b.dataset.r) pics.forEach((x) => { x.classList.toggle('on', x === p); }); };
      i.loading = 'eager';
      i.decode().then(turn, turn);
    }));
    new IntersectionObserver(([e], io) => { if (e.isIntersecting) { io.disconnect(); $$('img', next).forEach((i) => { i.loading = 'eager'; }); } }, { rootMargin: '30% 0px' }).observe(next);
  }
})();
