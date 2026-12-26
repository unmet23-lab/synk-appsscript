// 솔리오 쪽의 이야기 구역: 돌아가며 한마디씩 하는 단체 사진, 보일 때만 도는 친구들, 펼쳐 보는 편지와 홍보 밑그림, 받은 돈, 한 해 세금, 물감 네 색, 밤 점검, 갈아입히는 방
// 첫 화면과 앱 화면은 solio.js가 맡는다. 이 대본이 없어도 그림과 글은 모두 그대로 보인다
(() => {
  const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const still = matchMedia('(prefers-reduced-motion:reduce)'), phone = matchMedia('(max-width:560px),(orientation:portrait)');
  const save = !!(navigator.connection && navigator.connection.saveData);
  const tale = $('.tale');
  if (!tale) return;

  /* ── 보일 때만 도는 영상. 멈춤 단추 하나로 이야기 구역이 모두 멈춘다 ── */
  const loops = $$('.loop[data-v]', tale), holds = $$('.pause', tale), seen = new Set(), onHold = [];
  let stopped = still.matches || save, moved = false;
  const url = (v) => (phone.matches ? v.dataset.m : v.dataset.v) || '';
  const load = (v) => {
    const u = url(v);
    if (v.dataset.now === u && !v.error) return !!u;                          // 한 번 못 받은 영상은 다음에 틀 때 다시 받는다
    v.dataset.now = u; v.classList.remove('on'); v.muted = true;
    if (u) { v.preload = 'auto'; v.src = u; } else { v.pause(); v.removeAttribute('src'); v.load(); }   // 주소만 지우면 숨은 채로 계속 돈다
    return !!u;
  };
  const run = (v) => {
    if (stopped || document.hidden || !seen.has(v) || $('dialog[open]') || v.closest('.wait')) { v.pause(); return; }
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
  still.addEventListener('change', () => { if (still.matches) hold(true); });   // 보는 도중에 기기의 움직임 줄이기를 켠 손님
  document.addEventListener('visibilitychange', () => loops.forEach(run));

  /* ── 친구의 말풍선: 그 장면이 화면에 들어오면 한 번 톡 나온다 ── */
  document.documentElement.classList.add('js-talk');
  const once = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { once.unobserve(e.target); setTimeout(() => e.target.classList.add('say-it'), still.matches ? 0 : 260); } }), { rootMargin: '0px 0px -22% 0px' });
  // 밤 점검의 말은 영상이 네 등을 다 켠 뒤에, 한 해 세금의 말은 동전이 다 쌓인 뒤에 나온다(아래). 움직임을 멈춰 두었을 때만 여기서 보인다
  $$('.sc .talk,.purse .talk', tale).forEach((t) => { if (stopped || !t.closest('#solio-night,.year')) once.observe(t); });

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
    new IntersectionObserver((es) => { const e = es.pop(); shown = e.isIntersecting; if (shown && at < 0) put(0); else turn(); }, { threshold: 0.35 }).observe($('.set', team));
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

  /* ── 펼쳐 보는 창. 그림 속 물건이나 단추를 누르면 열리고, 닫으면 단추로 돌아온다. grow는 물건이 제자리에서 날아오는 움직임, rest는 닫힐 때 할 일 ── */
  const sheet = (box, opens, stay, grow, rest) => {
    let from = null, fly = [], since = 0;
    opens.forEach((b) => b.addEventListener('click', () => {
      from = b.closest('.set') ? opens.find((x) => x.classList.contains('cta')) : b;
      box.showModal(); since = performance.now();
      document.documentElement.classList.add('watching');
      loops.forEach(run);
      $('.x', box).focus({ preventScroll: true });
      box.scrollTop = 0;
      fly = grow() || [];
    }));
    $('.x', box).addEventListener('click', () => box.close());
    // 바탕을 누르면 닫는다. 물건을 두 번 빨리 눌러 연 손님의 둘째 누름은 닫는 것으로 치지 않는다
    box.addEventListener('click', (e) => { if (performance.now() - since > 500 && !e.target.closest(stay)) box.close(); });
    box.addEventListener('close', () => {
      document.documentElement.classList.remove('watching');
      loops.forEach(run);
      fly.forEach((x) => x.cancel());
      if (rest) rest();
      if (from) from.focus({ preventScroll: true });
      from = null;
    });
  };
  const EASE = 'cubic-bezier(.2,.8,.2,1)';

  /* ── 몽글의 편지 두 통. 첫 편지는 책상 위에 놓인 자리에서 커진다 ── */
  const mail = $('.mailbox');
  if (mail && mail.showModal) {
    const first = $('article', mail), spot = $('#mongle .hot');
    sheet(mail, $$('[data-letters]'), 'article,.x,.came,.note', () => {
      if (stopped || still.matches) return [];
      const a = spot.getBoundingClientRect(), b = first.getBoundingClientRect();
      const path = a.width ? { transform: `translate(${a.left - b.left}px,${a.top - b.top}px) scale(${a.width / b.width},${a.height / b.height})` } : { opacity: 0 };
      return [first.animate([path, { transform: 'none' }], { duration: 520, easing: EASE })];
    });
  }

  /* ── 노야의 홍보 밑그림. 넣은 사진 한 장이 카드 석 장과 시안으로 날아가 붙고, 문장이 그 아래 나타난다 ── */
  const drafts = $('.drafts');
  if (drafts && drafts.showModal) {
    const clip = $('video', drafts), key = $('.pause', drafts), photo = $('.give img', drafts), made = $$('.cards img,.clip', drafts);
    const play = (on) => {
      key.classList.toggle('held', !on); key.setAttribute('aria-label', on ? key.dataset.stop : key.dataset.play);
      if (!on) { clip.pause(); return; }
      if (clip.error) clip.load();                               // 한 번 못 받은 시안은 다시 틀 때 새로 받는다
      clip.play().catch(() => { if (drafts.open) play(false); });
    };
    key.hidden = false;
    key.addEventListener('click', () => play(clip.paused));
    onHold.push((on) => { if (on) play(false); });               // 창을 연 채로 기기의 움직임 줄이기를 켠 손님
    sheet(drafts, $$('[data-drafts]'), '.src,.out,.x', () => {
      const calm = stopped || still.matches;
      if (!clip.src) { clip.poster = clip.dataset.poster; clip.src = clip.dataset.v; }
      $$('img', drafts).forEach((i) => { if (i.complete && !i.naturalWidth) i.src = i.src; });   // 한 번 못 받은 사진도 다시 받는다
      clip.currentTime = 0;
      play(!calm);
      if (calm || phone.matches || !$$('img', drafts).every((i) => i.complete && i.naturalWidth)) return [];   // 사진이 아직 안 왔으면 날리지 않고 제자리에 뜬다
      const a = photo.getBoundingClientRect();
      return made.map((x, i) => {
        const b = x.getBoundingClientRect(), s = x.style;
        const go = x.animate([{ transform: `translate(${a.left - b.left}px,${a.top - b.top}px) scale(${a.width / b.width})` }, { transform: 'none' }], { duration: 640, delay: 90 * i, easing: EASE, fill: 'backwards' });
        const tidy = () => { s.clipPath = s.transition = ''; };
        s.clipPath = 'inset(-30px -30px 38% -30px)';             // 나는 동안에는 사진만 보이고, 닿은 뒤에 글 자리가 펼쳐진다
        go.onfinish = () => { s.transition = `clip-path .3s ${EASE}`; s.clipPath = 'inset(-30px)'; x.addEventListener('transitionend', tidy, { once: true }); };
        return { cancel: () => { go.cancel(); tidy(); } };
      });
    }, () => clip.pause());
    new IntersectionObserver((es, io) => { const e = es.pop(); if (e.isIntersecting) { io.disconnect(); $$('img', drafts).forEach((i) => { i.loading = 'eager'; }); } }, { rootMargin: '30% 0px' }).observe($('#noya'));
  }

  /* ── 유주: 받았다고 누르면 숫자가 오르고, 동전 한 닢이 떨어져 더미에 얹힌다 ── */
  const purse = $('.purse');
  if (purse) {
    const won = $('.won', purse), vat = $('[data-vat]', purse), heard = $('[data-heard]', purse), say = $('[data-say]', purse), gets = $$('.get1', purse), joys = $$('.loop[data-once]', purse), calm = $('.loop[data-v]', purse), hello = say.innerHTML;
    const f = (n) => n.toLocaleString('ko-KR') + '원', base = 138000, tax0 = +vat.dataset.vat, count = () => gets.filter((x) => x.getAttribute('aria-pressed') === 'true').length;
    let shown = base, owed = tax0, tick = 0, seat = false;   // seat는 유주의 장면이 화면에 보이는가
    const to = (n, v) => {                                    // n은 받은 돈, v는 그 안에 든 부가세
      const a = shown, b = owed, t0 = performance.now(), put = () => { won.textContent = f(shown); vat.textContent = f(owed); };
      heard.textContent = `오늘 받은 돈 ${f(n)}, 그 안에 든 부가세 ${f(v)}`;
      cancelAnimationFrame(tick);
      if (still.matches) { shown = n; owed = v; put(); return; }
      const step = (t) => { const k = Math.min(1, (t - t0) / 620), e = 1 - (1 - k) ** 3; shown = k < 1 ? Math.round((a + (n - a) * e) / 100) * 100 : n; owed = k < 1 ? Math.round(b + (v - b) * e) : v; put(); if (k < 1) tick = requestAnimationFrame(step); };
      tick = requestAnimationFrame(step);
    };
    const src = (v) => { const u = phone.matches ? v.dataset.m : v.dataset.once; if (u && (v.dataset.now !== u || v.error)) { v.dataset.now = u; v.preload = 'auto'; v.src = u; } return !!u; };
    const settle = () => { purse.dataset.n = count(); joys.forEach((v) => { v.classList.remove('on'); v.pause(); }); };
    const cheer = (n) => {                                    // n번째 동전이 떨어지는 몸짓. 끝나면 그 수만큼 얹힌 그림이 남는다
      const v = joys[n - 1];
      joys.forEach((x) => { if (x !== v) { x.classList.remove('on'); x.pause(); } });
      if (!v || !seat || stopped || still.matches || !src(v)) { settle(); return; }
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
    // 유주의 장면이 화면을 벗어나면 떨어지던 동전도 멈추고, 받은 수만큼 얹힌 그림이 남는다
    new IntersectionObserver((es) => { const e = es.pop(); seat = e.isIntersecting; if (!seat) settle(); }, { threshold: 0.2 }).observe($('.set', purse));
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
    new IntersectionObserver((es, io) => { const e = es.pop(); if (e.isIntersecting) { io.disconnect(); $$('.coin', purse).forEach((i) => { i.loading = 'eager'; }); if (!still.matches && !save) joys.forEach(src); } }, { rootMargin: '40% 0px' }).observe(purse);
  }

  /* ── 한 해 세금: 처음 보일 때 1월, 4월, 5월을 차례로 짚으며 동전이 쌓인다. 달을 고르면 벽의 날짜와 금액이 그달 것으로 바뀌고 동전이 다시 쌓인다 ── */
  const year = $('.year');
  if (year) {
    const BEAT = 26;                                           // 동전 한 닢(10만 원)이 얹히는 시간
    const mons = $$('.mon', year), hits = mons.map((x) => $('input', x)), won = $('.y-won', year), by = $('.wall [data-by]', year), tax = $('.wall [data-tax]', year), say = $('.talk', year), line = $('[data-say]', say);
    const pile = (m) => $(`.bare[data-m="${m}"]`, year);
    let tick = 0, hush = 0, tour = [], at = 5;                 // at은 벽에 적힌 달
    const rise = (m) => {                                      // 빈 벽 조각을 아래부터 한 닢씩 걷는다
      const p = pile(m), n = +p.dataset.n, s = getComputedStyle(p), [a, z] = ['--from', '--to'].map((k) => `inset(0 0 ${s.getPropertyValue(k).trim()} 0)`);
      p.classList.add('up'); mons[m - 1].classList.add('up');
      p.animate([{ visibility: 'visible', clipPath: a }, { visibility: 'visible', clipPath: z }], { duration: n * BEAT, easing: `steps(${n})` });
      return n * BEAT;
    };
    const put = (m, now) => {                                  // now면 세는 움직임 없이 바로 적는다
      const d = mons[m - 1].dataset, n = +d.won || 0;
      at = m; hits[m - 1].checked = true;
      by.textContent = d.by; tax.textContent = d.tax || '다음 납부까지 여유 있습니다.';
      won.classList.toggle('w', !n);
      clearInterval(tick);
      if (!n) { won.textContent = d.tax ? '아직 계산 전' : '낼 세금 없음'; return 0; }
      if (now) { won.textContent = n + '만 원'; return 0; }
      let k = 0;
      const step = () => { k += 10; won.textContent = Math.min(k, n) + '만 원'; if (k >= n) clearInterval(tick); };
      step(); tick = setInterval(step, BEAT);
      return rise(m);
    };
    const speak = (m) => {
      const words = (mons[m - 1].dataset.say || '세금 없는 달이에요.|안심해요.').split('|');
      say.classList.remove('say-it');
      clearTimeout(hush);
      hush = setTimeout(() => { line.innerHTML = words.map((x) => `<span class="l">${x}</span>`).join(' '); void say.offsetWidth; say.classList.add('say-it'); }, still.matches ? 0 : 190);
    };
    const done = () => { tour.forEach(clearTimeout); tour = []; if (year.classList.contains('wait')) { year.classList.remove('wait'); loops.forEach(run); } };   // 남은 동전은 한꺼번에 보이고, 유주가 움직이기 시작한다
    const may = () => { done(); put(5, true); speak(5); };
    hits.forEach((x, i) => {
      const pick = () => { done(); put(i + 1, stopped || still.matches); speak(i + 1); };
      x.addEventListener('change', pick);
      x.addEventListener('click', () => { if (year.classList.contains('wait') && at === i + 1) pick(); });   // 이미 골라져 있던 달을 누르면 change가 오지 않는다. 쌓기를 기다리는 동안에도 고른 것으로 친다
    });
    // 멈추면 세던 금액과 쌓이던 동전도 그 자리에서 끝난 모습으로 선다
    onHold.push((on) => {
      if (!on) return;
      if (year.classList.contains('wait')) may(); else put(at, true);
      $$('.bare', year).forEach((p) => p.getAnimations().forEach((a) => a.finish()));
    });
    new IntersectionObserver((es, io) => { const e = es.pop(); if (e.isIntersecting) { io.disconnect(); year.classList.add('near'); $$('.bare img', year).forEach((i) => { i.loading = 'eager'; }); const ink = new Image(); ink.onerror = () => year.classList.add('noink'); ink.src = getComputedStyle($('i', mons[0])).backgroundImage.replace(/^url\(["']?|["']?\)$/g, ''); } }, { rootMargin: '160% 0px' }).observe(year);
    if (!stopped) {
      year.classList.add('wait');
      new IntersectionObserver((es, io) => {
        if (!es.pop().isIntersecting) return;
        io.disconnect();
        if (!year.classList.contains('wait')) return;          // 여기 오기 전에 이미 움직임을 멈췄다
        // 그림이 1.5초 안에 다 오면 쌓기 시작하고, 못 오면 다 쌓인 채로 보인다
        const pics = $$('.stage img', year).map((i) => i.decode().catch(() => { if (!i.naturalWidth) throw i; })), late = new Promise((ok, no) => setTimeout(no, 1500));
        Promise.race([Promise.all(pics), late]).then(() => true, () => false).then((ready) => {
          if (!year.classList.contains('wait')) return;        // 그사이 손님이 달을 골랐거나 움직임을 멈췄다
          if (!ready) return may();
          year.classList.add('begun');
          let t = 0;
          for (const m of [1, 4, 5]) { tour.push(setTimeout(put, t, m)); t += pile(m).dataset.n * BEAT + 260; }
          tour.push(setTimeout(rise, t - 200, 11), setTimeout(() => { done(); speak(5); }, t + 260));
        });
      }, { threshold: 0.45 }).observe($('.stage', year));
    }
  }

  /* ── 모루: 색이나 글꼴을 고르면 간판과 상자, 종이 가방이 함께 바뀐다 ── */
  const moru = $('#moru');
  if (moru) {
    const pics = $$('.tint', moru), set = $$('.paints button', moru), now = { c: 'navy', f: 'serif' };
    const get = (p) => { if (p && !p.src) p.src = p.dataset.src; return p; };
    const ready = () => { if (!save) pics.forEach((p) => { const [c, f] = p.dataset.k.split('-'); if (c === now.c || f === now.f) get(p); }); };   // 다음에 누를 수 있는 그림만 미리 받는다
    let good = { ...now };                                                       // 그림이 보이는 마지막 색과 글꼴
    const pick = (part) => {
      Object.assign(now, part);
      const k = now.c + '-' + now.f, mine = { ...now }, p = get(pics.find((x) => x.dataset.k === k));
      const press = () => set.forEach((b) => b.setAttribute('aria-pressed', b.dataset.c === now.c || b.dataset.f === now.f));
      press();
      moru.dataset.k = k;
      const turn = () => { if (moru.dataset.k === k) { good = mine; pics.forEach((x) => x.classList.toggle('on', x === p)); ready(); } };
      // 그림을 받지 못하면 보이던 간판과 단추로 되돌린다
      const miss = () => { if (p.naturalWidth) turn(); else if (moru.dataset.k === k) { p.removeAttribute('src'); Object.assign(now, good); moru.dataset.k = now.c + '-' + now.f; press(); } };
      if (p) p.decode().then(turn, miss); else turn();
    };
    $$('button[data-c]', moru).forEach((b) => b.addEventListener('click', () => pick({ c: b.dataset.c })));
    $$('button[data-f]', moru).forEach((b) => b.addEventListener('click', () => pick({ f: b.dataset.f })));
    new IntersectionObserver((es, io) => { const e = es.pop(); if (e.isIntersecting) { io.disconnect(); ready(); } }, { rootMargin: '30% 0px' }).observe(moru);
  }

  /* ── 밤 점검: 솔리오가 등을 켜는 차례대로 아래의 네 갈래가 굵어진다 ── */
  const night = $('#solio-night'), watch = night && $('.loop', night);
  if (watch) {
    const four = $$('.four>div', night), at = JSON.parse(watch.dataset.lit || '[]'), word = $('.talk', night);
    let round = false, before = 0;
    const light = () => {
      const k = watch.duration ? watch.currentTime / watch.duration : 1;
      if (k < before - 0.5) round = true;                                        // 한 바퀴를 돌았다. 첫 바퀴의 첫머리는 앞 바퀴에서 이어진 불이 아니다
      before = k;
      four.forEach((d, i) => { const [a, b] = at[i] || [2, 2]; d.classList.toggle('lit', a < b ? k >= a && k < b : k >= a || (round && k < b)); });
      if (night.classList.contains('checking')) word.classList.toggle('say-it', four.every((d) => d.classList.contains('lit')));   // 네 등이 다 켜진 다음에만 말한다
    };
    watch.addEventListener('timeupdate', light);
    watch.addEventListener('playing', () => night.classList.add('checking'));
    const rest = () => { night.classList.remove('checking'); word.classList.add('say-it'); };
    watch.addEventListener('error', rest); onHold.push((on) => { if (on) rest(); });
    watch.addEventListener('pause', rest);   // 등이 켜지는 도중에 멈춰도 말은 남는다
  }

  /* ── 준비하고 있는 방 ── */
  const next = $('.next');
  if (next) {
    const pics = $$('.rooms picture', next), set = $$('.doors3 button', next);
    const press = (r) => { next.dataset.r = r; set.forEach((x) => x.setAttribute('aria-pressed', x.dataset.r === r)); };
    set.forEach((b) => b.addEventListener('click', () => {
      const p = pics.find((x) => x.dataset.r === b.dataset.r), i = $('img', p);
      press(b.dataset.r);
      const turn = () => { if (next.dataset.r === b.dataset.r) pics.forEach((x) => { x.classList.toggle('on', x === p); }); };
      i.loading = 'eager';
      if (i.complete && !i.naturalWidth) i.setAttribute('srcset', i.getAttribute('srcset'));   // 한 번 못 받은 그림은 주소를 다시 넣어야 새로 받는다
      // 새 방의 그림을 받지 못하면 보이던 방과 단추로 되돌린다
      i.decode().then(turn, () => { if (i.naturalWidth) turn(); else if (next.dataset.r === b.dataset.r) press(pics.find((x) => x.classList.contains('on')).dataset.r); });
    }));
    new IntersectionObserver((es, io) => { const e = es.pop(); if (e.isIntersecting) { io.disconnect(); $$('img', next).forEach((i) => { i.loading = 'eager'; }); } }, { rootMargin: '30% 0px' }).observe(next);
  }
})();
