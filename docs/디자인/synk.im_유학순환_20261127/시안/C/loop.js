/* 시안 C · 다섯 장면
   처음 들어오면: 지금 쪽 창이 열려 있다가, 열린 창이 다음 창으로 차례로 옮겨 가며 아래 줄에 그곳의 한 줄이 뜬다.
   모임 다음은 다시 한국어 창이 열린다. 한 바퀴 돌아 지금 쪽 창이 다시 열리면 멈추고, 아래 줄은 다음 정거장 링크가 된다.
   같은 창에서 다른 정거장을 눌러 넘어오면 앞 쪽 창이 닫히고 이 쪽 창이 열리는 한 번만 움직인다. 움직임 줄이기면 지금 쪽 창이 열려 있다.
   모든 움직임은 시각의 함수(draw)라서 확인용 __loop.at(ms)로 그 순간을 그대로 찍을 수 있다. */
(() => {
  const nav = document.querySelector('.loop-c');
  if (!nav) return;
  const q = new URLSearchParams(location.search);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches || q.has('still');
  const lis = [...nav.querySelectorAll('li')], N = lis.length, cur = +nav.dataset.cur;
  const say = nav.querySelector('.lp-say'), INVITE = say.innerHTML;
  const KEY = 'synk-loop-c';
  let mem = {};
  try { mem = JSON.parse(sessionStorage.getItem(KEY) || '{}'); } catch (e) { /* 저장소가 막혀도 그대로 돈다 */ }
  try { sessionStorage.setItem(KEY, JSON.stringify({ lap: 1, at: cur })); } catch (e) { /* 다음 쪽에서는 다시 한 바퀴 돈다 */ }

  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const E = k => 1 - (1 - k) ** 3;                 // 열고 닫기는 빨리 시작해 천천히 멈춘다
  const G = () => (matchMedia('(max-width:900px)').matches ? 1.9 : 2.5);

  // 일정: [ms, 여는 창, 닫는 창]
  const ev = [], D = 560, STEP = 600;
  let mode = 'still', first = cur, T = 0;
  if (!still && (q.has('lap') || !mem.lap)) {
    mode = 'lap';
    T = 450;
    let p = cur;
    for (let k = 1; k <= N; k++) { const n = (cur + k) % N; ev.push({ t: T, open: n, close: p, mark: k === N ? -1 : n }); T += STEP; p = n; }
    T += 200;
  } else if (!still && Number.isInteger(mem.at) && mem.at !== cur && mem.at >= 0 && mem.at < N) {
    mode = 'hop';
    first = mem.at;
    ev.push({ t: 300, open: cur, close: mem.at, mark: -1 });
    T = 300 + D + 100;
  }
  const END = T;

  function growAt(i, t) {
    const g = G();
    let e = null;
    for (const x of ev) if (x.t <= t && (x.open === i || x.close === i)) e = x;
    if (!e) return i === first ? g : 1;
    const k = E(clamp((t - e.t) / D));
    return e.open === i ? 1 + (g - 1) * k : g - (g - 1) * k;
  }
  function hereAt(t) { let h = -1; for (const x of ev) if (x.t + D * 0.35 <= t) h = x.mark; return h; }

  let shown = null, hover = -1, done = !ev.length, here = -1, lastT = 0;
  const peek = i => `<span class="lp-peek"><b>${lis[i].dataset.name}</b> ${lis[i].dataset.line}</span>`;
  function setSay(html, now) {
    if (html === shown) return;
    shown = html;
    if (still || now) { say.innerHTML = html; say.classList.remove('swap'); return; }
    say.classList.add('swap');
    setTimeout(() => { if (shown === html) { say.innerHTML = html; say.classList.remove('swap'); } }, 140);
  }
  const openOnly = i => lis.forEach((li, k) => li.classList.toggle('open', k === i));
  function draw(t, now) {
    if (done) {
      lis.forEach(li => { li.style.flexGrow = ''; });
      if (hover < 0) openOnly(cur);
      nav.classList.add('ready');
    } else {
      nav.classList.remove('ready');
      lis.forEach((li, i) => { li.classList.remove('open'); li.style.flexGrow = growAt(i, t).toFixed(4); });
    }
    here = done ? -1 : hereAt(t);
    lis.forEach((li, k) => li.classList.toggle('here', k === here && k !== cur));
    if (hover < 0) { if (done) setSay(INVITE, now); else if (here >= 0) setSay(peek(here), now); }
  }

  let t0 = 0, raf = 0;
  function frame(nowT) {
    lastT = nowT - t0;
    if (lastT >= END) { done = true; draw(END); raf = 0; return; }
    draw(lastT);
    raf = requestAnimationFrame(frame);
  }
  function run() { if (raf || done) return; t0 = performance.now(); raf = requestAnimationFrame(frame); }
  draw(0);
  if (!done) {
    const go = () => new IntersectionObserver((es, o) => { if (es.some(e => e.isIntersecting)) { o.disconnect(); setTimeout(run, 250); } }, { threshold: 0.6 }).observe(nav);
    Promise.all([...nav.querySelectorAll('img')].map(im => (im.decode ? im.decode().catch(() => 0) : 0))).then(go, go);
  }

  // 마우스를 올리면 그 창이 넓어진다(잠깐 머물 때만 — 지나가는 마우스에 창이 흔들리지 않게). 줄에서 나가면 지금 쪽 창으로 돌아온다
  let intent = 0;
  lis.forEach((li, i) => {
    const a = li.querySelector('a');
    const on = () => { hover = i; setSay(peek(i)); if (done) openOnly(i); };
    a.addEventListener('pointerenter', e => { if (e.pointerType !== 'mouse') return; clearTimeout(intent); intent = setTimeout(on, 90); });
    a.addEventListener('focus', on);
    a.addEventListener('blur', () => { hover = -1; if (done) openOnly(cur); setSay(done ? INVITE : here >= 0 ? peek(here) : INVITE); });
  });
  nav.querySelector('ol').addEventListener('pointerleave', e => {
    if (e.pointerType !== 'mouse') return;
    clearTimeout(intent); hover = -1; if (done) openOnly(cur); setSay(!done && here >= 0 ? peek(here) : INVITE);
  });
  addEventListener('resize', () => draw(done ? END : lastT));

  // 메뉴가 예전 줄보다 높아서, 창이 낮으면 쪽 머리 글이 메뉴 밑으로 내려가게 자리를 잰다(컴퓨터 폭만 — CSS가 쓴다)
  const room = () => { const h = nav.closest('.hero'); if (h) h.style.setProperty('--loop-room', Math.ceil(nav.offsetTop + nav.offsetHeight + 40) + 'px'); };
  room(); addEventListener('resize', room); document.fonts && document.fonts.ready.then(room);

  // 확인용: 그 시각의 모습으로 멈춘다
  const keys = [[0, '처음']];
  ev.forEach(e => { keys.push([e.t + D * 0.3, `${lis[e.open].dataset.name} 창이 열리는 중`]); keys.push([e.t + D + 20, `${lis[e.open].dataset.name} 창이 열림`]); });
  keys.push([END, '지금 쪽에서 멈춤']);
  window.__loop = { end: END, mode, keys, at(ms) { cancelAnimationFrame(raf); raf = 0; done = ms >= END; lastT = ms; shown = null; say.innerHTML = INVITE; say.classList.remove('swap'); draw(Math.min(ms, END), true); } };
})();
