/* 시안 B · 다섯 모습
   처음 들어오면: 젤리가 지금 쪽에서 출발해 다음 칸으로 차례로 옮겨 가고(모임 다음은 홈 오른쪽 끝으로 나가 왼쪽 끝에서 들어온다),
   젤리가 닿은 사람은 한 번 살짝 뛰어오르며 아래 줄에 그곳의 한 줄이 뜬다. 한 바퀴 돌아 지금 쪽에 오면 멈추고 아래 줄은 다음 정거장 링크가 된다.
   같은 창에서 다른 정거장을 눌러 넘어오면 젤리가 앞 쪽 칸에서 이 쪽 칸으로 한 번만 옮겨 온다. 움직임 줄이기면 젤리는 지금 칸에 있다.
   모든 움직임은 시각의 함수(pose)라서 확인용 __loop.at(ms)로 그 순간을 그대로 찍을 수 있다. */
(() => {
  const nav = document.querySelector('.loop-b');
  if (!nav) return;
  const q = new URLSearchParams(location.search);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches || q.has('still');
  const lis = [...nav.querySelectorAll('li')], N = lis.length, cur = +nav.dataset.cur;
  const jelly = nav.querySelector('.lb-jelly'), say = nav.querySelector('.lp-say'), INVITE = say.innerHTML;
  const figs = lis.map(li => li.querySelector('.lb-fig'));
  const KEY = 'synk-loop-b';
  let mem = {};
  try { mem = JSON.parse(sessionStorage.getItem(KEY) || '{}'); } catch (e) { /* 저장소가 막혀도 그대로 돈다 */ }
  try { sessionStorage.setItem(KEY, JSON.stringify({ lap: 1, at: cur })); } catch (e) { /* 다음 쪽에서는 다시 한 바퀴 돈다 */ }

  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const L = (a, b, t) => a + (b - a) * t;
  function bezier(x1, y1, x2, y2) {           // CSS cubic-bezier와 같은 곡선
    const f = (t, a, b) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
    return x => { let lo = 0, hi = 1, t = x; for (let k = 0; k < 24; k++) { const v = f(t, x1, x2); if (Math.abs(v - x) < 1e-4) break; if (v < x) lo = t; else hi = t; t = (lo + hi) / 2; } return f(t, y1, y2); };
  }
  const EJ = bezier(0.3, 0.7, 0.25, 1), EW = bezier(0.45, 0, 0.3, 1), EH = bezier(0.3, 0.7, 0.3, 1);
  const X = i => lis[i].offsetLeft + 5, colW = () => lis[0].offsetWidth;   // 홈 안에서 칸의 왼쪽 끝(홈 안쪽 여백 5px)

  // 일정: 젤리 옮기기(slide · wrap), 뛰어오르기(hop), 아래 줄(mark)
  const ev = [];
  const SLIDE = 480, WRAPMS = 600, HOP = 380, TURN = 540;
  let mode = 'still', start = cur, T = 0;
  if (!still && (q.has('lap') || !mem.lap)) {
    mode = 'lap';
    T = 450;
    let p = cur;
    for (let k = 1; k <= N; k++) {
      const n = (cur + k) % N, w = p === N - 1 && n === 0, last = k === N;
      ev.push({ t: T, kind: w ? 'wrap' : 'slide', from: p, to: n, d: w ? WRAPMS : SLIDE });
      const land = T + (w ? WRAPMS : SLIDE) * 0.62;
      ev.push({ t: land, kind: 'hop', i: n, d: HOP });
      ev.push({ t: land, kind: 'mark', i: last ? -1 : n });
      T += (w ? WRAPMS - 40 : 0) + TURN;
      p = n;
    }
    T += 300;
  } else if (!still && Number.isInteger(mem.at) && mem.at !== cur && mem.at >= 0 && mem.at < N) {
    mode = 'hop';
    start = mem.at;
    const d = 420 + 90 * Math.abs(cur - mem.at);
    ev.push({ t: 300, kind: 'slide', from: mem.at, to: cur, d });
    ev.push({ t: 300 + d * 0.62, kind: 'hop', i: cur, d: HOP });
    T = 300 + d + 200;
  }
  const END = T;

  function jellyAt(t) {
    const w = colW();
    let s = null;
    for (const e of ev) if ((e.kind === 'slide' || e.kind === 'wrap') && e.t <= t) s = e;
    if (!s) return { x: X(start), w, sy: 1 };
    const k = clamp((t - s.t) / s.d), a = X(s.from), b = X(s.to);
    if (k >= 1) return { x: b, w, sy: 1 };
    if (s.kind === 'wrap') {                    // 홈 오른쪽 끝으로 나가 왼쪽 끝에서 들어온다(홈이 가린다)
      const p = EW(k), out = a + w + 16, inn = b - w - 16;
      return p < 0.5 ? { x: L(a, out, p / 0.5), w, sy: 1 } : { x: L(inn, b, (p - 0.5) / 0.5), w, sy: 1 };
    }
    // 앞쪽 끝이 먼저 닿고 뒤쪽 끝이 따라온다(솔리오 단락의 젤리와 같은 네 장면)
    const p = EJ(k), r = b > a;
    const l = r ? L(a, b, 0.22) : L(a, b, 0.78), rr = r ? L(a + w, b + w, 0.78) : L(a + w, b + w, 0.22);
    const K = [[0, a, w, 1], [0.45, l, rr - l, 0.88], [0.78, b, w, 1.05], [1, b, w, 1]];
    let j = 0; while (j < K.length - 2 && p > K[j + 1][0]) j++;
    const [p0, x0, w0, s0] = K[j], [p1, x1, w1, s1] = K[j + 1], u = clamp((p - p0) / (p1 - p0));
    return { x: L(x0, x1, u), w: L(w0, w1, u), sy: L(s0, s1, u) };
  }
  function hopAt(i, t) {
    let y = 0;
    for (const e of ev) if (e.kind === 'hop' && e.i === i && t >= e.t && t < e.t + e.d) {
      const k = (t - e.t) / e.d, p = EH(k);
      y = p < 0.42 ? L(0, 1, p / 0.42) : L(1, 0, (p - 0.42) / 0.58);
    }
    return y;
  }
  function hereAt(t) { let h = -1; for (const e of ev) if (e.kind === 'mark' && e.t <= t) h = e.i; return h; }

  let shown = null, hover = -1, done = !ev.length, here = -1, lastT = 0;
  const peek = i => `<span class="lp-peek"><b>${lis[i].dataset.name}</b> ${lis[i].dataset.line}</span>`;
  function setSay(html, now) {
    if (html === shown) return;
    shown = html;
    if (still || now) { say.innerHTML = html; say.classList.remove('swap'); return; }
    say.classList.add('swap');
    setTimeout(() => { if (shown === html) { say.innerHTML = html; say.classList.remove('swap'); } }, 140);
  }
  function draw(t, now) {
    const j = jellyAt(t);
    jelly.style.transform = `translateX(${j.x}px) scaleY(${j.sy})`;
    jelly.style.width = j.w + 'px';
    figs.forEach((f, i) => { const y = hopAt(i, t); f.style.transform = y ? `translateY(${-9 * y}px) scale(${1 + 0.04 * y})` : ''; });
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
    const img = new Image();
    img.src = 'https://synk.im/assets/v11/walk.webp';
    (img.decode ? img.decode() : Promise.resolve()).then(go, go);
  }

  lis.forEach((li, i) => {
    const a = li.querySelector('a');
    const on = () => { hover = i; setSay(peek(i)); };
    const off = () => { hover = -1; setSay(!done && here >= 0 ? peek(here) : INVITE); };
    a.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') on(); });
    a.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') off(); });
    a.addEventListener('focus', on);
    a.addEventListener('blur', off);
  });
  addEventListener('resize', () => draw(done ? END : lastT));

  // 메뉴가 예전 줄보다 높아서, 창이 낮으면 쪽 머리 글이 메뉴 밑으로 내려가게 자리를 잰다(컴퓨터 폭만 — CSS가 쓴다)
  const room = () => { const h = nav.closest('.hero'); if (h) h.style.setProperty('--loop-room', Math.ceil(nav.offsetTop + nav.offsetHeight + 40) + 'px'); };
  room(); addEventListener('resize', room); document.fonts && document.fonts.ready.then(room);

  // 확인용: 그 시각의 모습으로 멈춘다
  const keys = [[0, '처음']];
  ev.forEach(e => { if (e.kind === 'slide' || e.kind === 'wrap') keys.push([e.t + e.d * 0.4, e.kind === 'wrap' ? '젤리가 오른쪽 끝으로 나가 왼쪽에서 들어옴' : '젤리가 옮겨 감']); if (e.kind === 'hop') keys.push([e.t + e.d * 0.42, `${lis[e.i].dataset.name} 사람이 뛰어오름`]); });
  keys.push([END, '지금 쪽에서 멈춤']);
  window.__loop = { end: END, mode, keys, at(ms) { cancelAnimationFrame(raf); raf = 0; done = ms >= END; lastT = ms; shown = null; say.innerHTML = INVITE; say.classList.remove('swap'); draw(Math.min(ms, END), true); } };
})();
