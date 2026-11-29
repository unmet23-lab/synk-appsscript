/* 시안 A · 걷는 한 사람
   처음 들어오면: 지금 쪽에 서 있다가 다음 정거장으로 걸어가고, 설 때마다 그곳의 모습으로 바뀌며 아래 줄에 그곳의 한 줄이 뜬다.
   모임 다음은 다시 한국어다(길 오른쪽 끝으로 나가 왼쪽 끝에서 들어온다). 한 바퀴 돌아 지금 쪽에 오면 멈추고, 아래 줄은 다음 정거장 링크가 된다.
   같은 창에서 다른 정거장을 눌러 넘어오면 한 바퀴 대신 앞 쪽 자리에서 이 쪽까지 한 번만 걸어온다. 움직임 줄이기면 지금 쪽에 서 있기만 한다.
   그림띠 칸: 정거장마다 [서 있기, 걷기 왼발, 걷기 오른발](한국어 · 교실은 뒷모습, 유학 · 취업 · 모임은 앞모습), 칸의 사람은 화면 왼쪽을 향한다. */
(() => {
  const nav = document.querySelector('.loop-a');
  if (!nav) return;
  const q = new URLSearchParams(location.search);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches || q.has('still');
  const ol = nav.querySelector('ol'), lis = [...nav.querySelectorAll('li')], N = lis.length, cur = +nav.dataset.cur;
  const me = nav.querySelector('.la-me'), [now, was] = me.children, say = nav.querySelector('.lp-say');
  const CELL = lis.map(li => +li.dataset.cell), INVITE = say.innerHTML;
  const KEY = 'synk-loop-a';
  let mem = {};
  try { mem = JSON.parse(sessionStorage.getItem(KEY) || '{}'); } catch (e) { /* 저장소가 막혀도 그대로 돈다 */ }
  try { sessionStorage.setItem(KEY, JSON.stringify({ lap: 1, at: cur })); } catch (e) { /* 다음 쪽에서는 다시 한 바퀴 돈다 */ }

  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const W = () => ol.clientWidth, X = u => (u + 0.5) / N * W();

  // 걸음 계획: [시작 ms, 끝 ms]. 서기(i) 또는 걷기(a → b, 모습 look)
  const FIRST = 520, STAND = 800, LEG = 600, WRAP = 0.62;
  const plan = [];
  let T = 0;
  const stand = (i, ms, from) => { plan.push({ t0: T, t1: T + ms, i, from }); T += ms; };
  const walk = (a, b, look, fade) => { const ms = LEG * Math.abs(b - a); plan.push({ t0: T, t1: T + ms, a, b, look, fade }); T += ms; };
  let mode = 'still';
  if (!still && (q.has('lap') || !mem.lap)) {
    mode = 'lap';
    stand(cur, FIRST);
    let p = cur;
    for (let k = 1; k <= N; k++) {
      const n = (cur + k) % N;
      if (p === N - 1 && n === 0) { walk(p, p + WRAP, p, 'out'); walk(-WRAP, 0, 0, 'in'); }
      else walk(p, n, p);
      stand(n, k === N ? Infinity : STAND, { look: p === N - 1 && n === 0 ? 0 : p, dir: 1 });
      p = n;
    }
  } else if (!still && Number.isInteger(mem.at) && mem.at !== cur && mem.at >= 0 && mem.at < N) {
    mode = 'hop';
    stand(mem.at, 380);
    walk(mem.at, cur, null);
    stand(cur, Infinity, { look: mem.at < cur ? cur - 1 : cur + 1, dir: Math.sign(cur - mem.at) });
  } else stand(cur, Infinity);
  const END = (plan.length > 1 ? plan[plan.length - 1].t0 : 0) + 450;

  const STEP = () => me.offsetHeight * 0.5;    // 한 걸음 길이(화면 화소). 걸음이 너무 잦으면 다리가 떨려 보인다
  let lastStep = 0;
  function pose(t) {
    const s = plan.find(p => t < p.t1) || plan[plan.length - 1];
    if (s.i !== undefined) {
      const fade = s.from ? 1 - clamp((t - s.t0) / 380) : 0;
      const pop = s.from ? 1 + 0.04 * Math.sin(Math.PI * clamp((t - s.t0) / 280)) : 1;
      return { u: s.i, cell: CELL[s.i], flip: 1, bob: 0, op: 1, here: s.i, pop, fade,
        was: s.from ? CELL[s.from.look] + 1 + (lastStep % 2) : 0, wasFlip: s.from ? -s.from.dir || 1 : 1 };
    }
    const k = clamp((t - s.t0) / (s.t1 - s.t0)), e = 0.5 * k + 0.5 * k * k * (3 - 2 * k);
    const u = s.a + (s.b - s.a) * e, dir = Math.sign(s.b - s.a), dist = Math.abs(u - s.a) * W() / N, step = Math.floor(dist / STEP());
    lastStep = step;
    const look = s.look ?? clamp(dir > 0 ? Math.floor(u + 1e-6) : Math.ceil(u - 1e-6), 0, N - 1);
    const op = s.fade === 'out' ? 1 - smooth(0.25, 1, k) : s.fade === 'in' ? smooth(0, 0.7, k) : 1;
    return { u, cell: CELL[look] + 1 + (step % 2), flip: dir > 0 ? -1 : 1, bob: 1.3 * Math.abs(Math.sin(Math.PI * dist / STEP())), op, here: -1, pop: 1, fade: 0 };
  }
  const paint = (el, k, flip) => { el.style.backgroundPosition = `${k / 15 * 100}% 0`; el.style.transform = flip < 0 ? 'scaleX(-1)' : ''; };

  let shown = null, hover = -1;
  const peek = i => `<span class="lp-peek"><b>${lis[i].dataset.name}</b> ${lis[i].dataset.line}</span>`;
  function setSay(html, imm) {
    if (html === shown) return;
    shown = html;
    if (still || imm) { say.innerHTML = html; say.classList.remove('swap'); return; }
    say.classList.add('swap');
    setTimeout(() => { if (shown === html) { say.innerHTML = html; say.classList.remove('swap'); } }, 140);
  }
  let here = -1, done = mode === 'still';
  function draw(st, imm) {
    me.style.transform = `translate(${X(st.u) - me.offsetWidth / 2}px, ${-st.bob}px) scale(${st.pop})`;
    me.style.transformOrigin = '50% 100%';
    me.style.opacity = st.op;
    paint(now, st.cell, st.flip);
    if (st.fade > 0) { paint(was, st.was, st.wasFlip); was.style.opacity = st.fade; now.style.opacity = 1 - st.fade * 0.6; }
    else { was.style.opacity = 0; now.style.opacity = 1; }
    here = st.here;
    lis.forEach((li, i) => li.classList.toggle('here', !done && i === here && i !== cur));
    if (hover < 0) { if (done) setSay(INVITE, imm); else if (here >= 0 && here !== cur) setSay(peek(here), imm); }
  }

  let t0 = 0, raf = 0, lastT = 0;
  function frame(nowT) {
    lastT = nowT - t0;
    if (lastT >= END) { done = true; draw(pose(END)); raf = 0; return; }
    draw(pose(lastT));
    raf = requestAnimationFrame(frame);
  }
  function start() { if (raf || done) return; t0 = performance.now(); raf = requestAnimationFrame(frame); }
  draw(pose(0));
  if (!done) {
    const go = () => new IntersectionObserver((es, o) => { if (es.some(e => e.isIntersecting)) { o.disconnect(); setTimeout(start, 250); } }, { threshold: 0.6 }).observe(nav);
    const img = new Image();
    img.src = 'https://synk.im/assets/v11/walk.webp';
    (img.decode ? img.decode() : Promise.resolve()).then(go, go);
  }

  // 정거장에 마우스를 올리거나 키보드로 닿으면 아래 줄에 그곳의 한 줄을 보인다(누르면 그 쪽으로 간다)
  lis.forEach((li, i) => {
    const a = li.querySelector('a');
    const on = () => { hover = i; setSay(peek(i)); };
    const off = () => { hover = -1; setSay(!done && here >= 0 && here !== cur ? peek(here) : INVITE); };
    a.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') on(); });
    a.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') off(); });
    a.addEventListener('focus', on);
    a.addEventListener('blur', off);
  });
  addEventListener('resize', () => draw(pose(done ? END : lastT)));

  // 메뉴가 예전 줄보다 높아서, 창이 낮으면 쪽 머리 글이 메뉴 밑으로 내려가게 자리를 잰다(컴퓨터 폭만 — CSS가 쓴다)
  const room = () => { const h = nav.closest('.hero'); if (h) h.style.setProperty('--loop-room', Math.ceil(nav.offsetTop + nav.offsetHeight + 40) + 'px'); };
  room(); addEventListener('resize', room); document.fonts && document.fonts.ready.then(room);

  // 확인용: 그 시각의 모습으로 멈춘다
  const keys = plan.map((p, k) => p.i !== undefined
    ? [k === plan.length - 1 ? END : p.t0 + (k ? 420 : 200), k === plan.length - 1 ? `${lis[p.i].dataset.name}에서 멈춤` : `${lis[p.i].dataset.name}에 섬`]
    : [p.t0 + (p.t1 - p.t0) * 0.5, p.fade === 'out' ? '오른쪽 끝으로 나감' : p.fade === 'in' ? '왼쪽 끝에서 들어옴' : '걷는 중']);
  window.__loop = { end: END, mode, keys, at(ms) { cancelAnimationFrame(raf); raf = 0; done = ms >= END; lastT = ms; shown = null; say.innerHTML = INVITE; say.classList.remove('swap');
    draw(pose(Math.min(ms, END)), true);
    const st = plan.filter((p, k) => k > 0 && p.i !== undefined && p.i !== cur && p.t0 <= ms).pop();
    if (!done && st) setSay(peek(st.i), true);
  } };
})();
