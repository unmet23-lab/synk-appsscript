// /shift/, /en/shift/ 전용 동작: 차례로 눌리는 자판, Shift 키로 흑백 바꾸기, 모티프의 두 문장, 아카데미 무대.
// 화면에 뜨는 글은 모두 html과 data- 속성에 있어 한국어와 영어가 이 파일을 함께 쓴다.
(() => {
  const box = document.querySelector('.keys');
  if (!box) return;
  const root = document.documentElement, still = matchMedia('(prefers-reduced-motion:reduce)');
  const say = box.querySelector('.foot .fact'), calls = [...box.querySelectorAll('.foot [data-call]')], bigs = [...box.querySelectorAll('.word')], hold = box.querySelector('.pause');
  const caps = [...box.querySelectorAll('.cap')];
  const order = [null, 's', 'm', 'a'], where = { s: 'products', m: 'labs', a: 'academy' };
  let at = 0, timer = 0, held = still.matches, busy = false, seen = true;

  // 차례로 누르기: 키가 눌리면 그 이름이 크게 뜬다
  const show = (k) => {
    if (k) { box.dataset.on = k; box.dataset.press = k; } else { delete box.dataset.on; delete box.dataset.press; }
    calls.forEach((x) => x.classList.toggle('on', x.dataset.call === k));
    bigs.forEach((x) => x.classList.toggle('on', x.dataset.big === k));
    const c = calls.find((x) => x.dataset.call === k);
    say.textContent = c ? c.dataset.f : say.dataset.n;
  };
  const next = () => {
    clearTimeout(timer);
    timer = setTimeout(() => { if (!held && !busy && seen && !document.hidden) { at = (at + 1) % order.length; show(order[at]); } next(); }, order[at] ? 3000 : 5200);
  };
  const call = (k) => { busy = true; show(k); };
  const free = () => { busy = false; at = 0; show(null); next(); };
  for (const a of [...calls, ...caps.filter((x) => x.dataset.call)]) {
    a.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') call(a.dataset.call); });
    a.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') free(); });
    a.addEventListener('focus', () => { if (a.matches(':focus-visible')) call(a.dataset.call); });
    a.addEventListener('blur', free);
  }
  hold.hidden = false;
  const mark = () => { box.classList.toggle('held', held); hold.setAttribute('aria-label', held ? hold.dataset.play : hold.dataset.stop); };
  hold.addEventListener('click', () => { held = !held; mark(); if (!held) { at = (at + 1) % order.length; show(order[at]); } next(); });
  new IntersectionObserver((es) => { const e = es.pop(); seen = e.isIntersecting; }, { threshold: 0.4 }).observe(box);
  mark(); next();

  // Shift: 누른 자리에서 원이 번지며 쪽 전체의 검은색과 흰색이 바뀐다
  const keys = caps.filter((x) => x.classList.contains('shift'));
  const put = (on) => { root.classList.toggle('shifted', on); keys.forEach((x) => x.setAttribute('aria-pressed', on)); document.querySelectorAll('.fold .sf').forEach((x) => { x.dataset.tone = on ? 'dark' : 'light'; }); };
  // 앞 제목이 새 화면에 흐리게 남지 않게 제목만 바로 바꾼다
  const putNow = (on) => {
    root.classList.add('snap'); put(on);
    document.querySelectorAll('.ttl,.word').forEach((x) => getComputedStyle(x).opacity);
    root.classList.remove('snap');
  };
  let turning = false, again = null, lone = false;
  const down = () => { if (!box.dataset.on || !busy) { show(null); at = 0; next(); } box.dataset.press = 'shift'; };
  const up = () => { if (box.dataset.press === 'shift') { if (box.dataset.on) box.dataset.press = box.dataset.on; else delete box.dataset.press; } };
  const flip = (x, y) => {
    if (turning) { again = again ? null : [x, y]; up(); return; }      // 번지는 동안 또 누르면, 다 번진 뒤에 이어서 바뀐다
    const on = !root.classList.contains('shifted');
    down();
    if (still.matches || !document.startViewTransition) { putNow(on); setTimeout(up, 160); return; }
    turning = true;
    const t = document.startViewTransition(() => putNow(on));
    const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    t.ready.then(() => {
      root.animate({ clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] }, { duration: 620, easing: 'cubic-bezier(.45,0,.1,1)', pseudoElement: '::view-transition-new(root)' });
      setTimeout(up, 150);
    }).catch(up);
    t.finished.finally(() => { turning = false; const p = again; again = null; if (p) flip(p[0], p[1]); else if (!lone) up(); });
  };
  // 화면에 자판이 보이면 그 키에서, 아니면 자판의 Shift 키처럼 화면 아래 구석에서 번진다
  const from = (right) => {
    const k = keys.find((x) => x.offsetParent), r = k && k.getBoundingClientRect();
    if (r && r.bottom > 0 && r.top < innerHeight) return [r.left + r.width / 2, r.top + r.height * 0.4];
    return [right ? innerWidth : 0, innerHeight];
  };
  for (const k of keys) {
    k.addEventListener('pointerdown', (e) => { if (!e.button) down(); });
    k.addEventListener('pointerleave', () => { if (!turning) up(); });
    k.addEventListener('click', (e) => { const p = e.detail ? [e.clientX, e.clientY] : from(); flip(p[0], p[1]); });
  }
  // 실제 자판의 Shift 하나만 눌렀다 떼면 바뀐다. 다른 키나 마우스와 함께 쓴 Shift, 글을 쓰는 칸은 건드리지 않는다
  const typing = (e) => { const t = e.target; return !!(t && t.closest && t.closest('input,textarea,select,[contenteditable]')); };
  addEventListener('keydown', (e) => {
    if (typing(e)) return;
    if (e.key === 'Shift') { if (!e.repeat && !e.ctrlKey && !e.altKey && !e.metaKey) { lone = true; down(); } return; }
    lone = false; up();
    const k = { KeyS: 's', KeyM: 'm', KeyA: 'a' }[e.code];
    if (k && e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
      e.preventDefault(); show(k);
      const to = document.getElementById(where[k]);
      setTimeout(() => { to.scrollIntoView({ behavior: still.matches ? 'auto' : 'smooth' }); free(); }, still.matches ? 0 : 260);
    }
  });
  addEventListener('keyup', (e) => { if (e.key === 'Shift') { if (lone) flip(...from(e.location === 2)); else up(); lone = false; } });
  for (const t of ['pointerdown', 'wheel', 'blur']) addEventListener(t, () => { if (lone) { lone = false; up(); } }, { passive: true });

  // 모티프: 두 문장의 순서를 바꾼다
  const two = document.querySelector('.two'), [sorry, time] = two.children, pick = document.querySelector('.motif .pick'), [first, second] = pick.querySelectorAll('button'), name = pick.querySelector('.fact'), read = two.previousElementSibling;
  let swapped = false, touched = false;
  const look = () => [sorry, time].map((p) => { const s = getComputedStyle(p); return { transform: s.transform, fontWeight: s.fontWeight }; });
  const swap = (on) => {
    if (on === swapped) return;
    const a = look();
    [sorry, time].forEach((p) => p.getAnimations().forEach((x) => x.cancel()));
    swapped = on;
    two.classList.toggle('swap', on);
    first.setAttribute('aria-pressed', !on); second.setAttribute('aria-pressed', on);
    for (const x of [name, read]) x.textContent = on ? x.dataset.y : x.dataset.n;
    if (still.matches) return;
    const b = look();
    const y = (m) => new DOMMatrix(m).m42, ease = 'cubic-bezier(.5,0,.1,1)';
    // 먼저 온 문장이 옆으로 비켜서고, 다른 문장이 그 자리를 채운 뒤 뒤로 들어간다
    sorry.animate([
      { transform: `translate(0,${y(a[0].transform)}px)`, opacity: 1, fontWeight: a[0].fontWeight, easing: 'cubic-bezier(.5,0,.9,.4)' },
      { transform: `translate(.55em,${y(a[0].transform)}px)`, opacity: 0, fontWeight: a[0].fontWeight, offset: 0.3, easing: 'steps(1,end)' },
      { transform: `translate(-.4em,${y(b[0].transform)}px)`, opacity: 0, fontWeight: b[0].fontWeight, offset: 0.58, easing: 'cubic-bezier(.1,.6,.2,1)' },
      { transform: `translate(0,${y(b[0].transform)}px)`, opacity: 1, fontWeight: b[0].fontWeight }
    ], { duration: 1050 });
    time.animate([
      { transform: `translate(0,${y(a[1].transform)}px)`, fontWeight: a[1].fontWeight, offset: 0 },
      { transform: `translate(0,${y(a[1].transform)}px)`, fontWeight: a[1].fontWeight, offset: 0.14, easing: ease },
      { transform: `translate(0,${y(b[1].transform)}px)`, fontWeight: b[1].fontWeight, offset: 0.8 },
      { transform: `translate(0,${y(b[1].transform)}px)`, fontWeight: b[1].fontWeight }
    ], { duration: 1050 });
  };
  first.addEventListener('click', () => { touched = true; swap(false); });
  second.addEventListener('click', () => { touched = true; swap(true); });
  // 처음 보일 때 한 번 저절로 바뀌어 무엇이 달라지는지 보인다
  new IntersectionObserver((es, io) => { const e = es.pop(); if (e.isIntersecting) { io.disconnect(); setTimeout(() => { if (!touched) swap(true); }, still.matches ? 0 : 1300); } }, { threshold: 0.6 }).observe(two);

  // 아카데미: 이름을 가리키면 무대가 바뀐다. 손가락으로는 한 번 누르면 바뀌고, 한 번 더 누르면 그 쪽으로 간다
  const stage = document.querySelector('.stage'), rows = [...document.querySelectorAll('.rows a')], info = stage.querySelector('.fact'), touch = matchMedia('(hover:none)');
  const open = (a) => { rows.forEach((x) => x.classList.toggle('on', x === a)); stage.dataset.at = a.dataset.at; info.textContent = a.dataset.f; };
  rows.forEach((a) => {
    a.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') open(a); });
    a.addEventListener('focus', () => { if (a.matches(':focus-visible')) open(a); });
    a.addEventListener('click', (e) => { if (touch.matches && !a.classList.contains('on')) { e.preventDefault(); open(a); } });
  });
})();
