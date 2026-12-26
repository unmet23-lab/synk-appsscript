// /entertainment/, /en/entertainment/: 이름 부르기와 열리는 줄. 영상과 멈춤 단추, 소리와 함께 보는 창은 홈과 같은 home-daynight.js가 맡는다

// 줄과 칸: 가리키거나 초점이 오면 그 하나만 열린다. 손가락은 처음 한 번은 열고, 열린 것을 다시 누르면 들어간다
(() => {
  const touch = matchMedia('(hover:none)');
  document.querySelectorAll('.reel,.walk').forEach((box) => {
    const items = [...box.querySelectorAll(':scope > a')], reel = box.classList.contains('reel');
    const on = (a) => items.forEach((x) => x.classList.toggle('on', x === a));
    items.forEach((a) => {
      a.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') on(a); });
      a.addEventListener('focus', () => { if (a.matches(':focus-visible')) on(a); });
      a.addEventListener('click', (e) => { if (reel && touch.matches && !a.classList.contains('on')) { e.preventDefault(); e.stopPropagation(); on(a); } }, true);
    });
    if (!reel) box.addEventListener('pointerleave', () => on(null));
  });
})();

// 전원 출연: 그룹을 차례로 부르고, 사람을 가리키면 그 사람을 부른다
(() => {
  const root = document.documentElement, box = document.querySelector('.cast');
  if (!box) return;
  const say = box.querySelector('.foot .fact'), calls = [...box.querySelectorAll('[data-call]')], who = [...box.querySelectorAll('.who')], bigs = [...box.querySelectorAll('.big')], one = box.querySelector('[data-big=one]');
  const order = [null, 'rivet', 'noctin', 'pals'], stopped = () => root.classList.contains('stopped');
  let at = 0, timer = 0, held = stopped(), busy = false, seen = true;
  // 휴대폰의 단체 사진에서 그룹마다 몇 번째인지
  const nth = {};
  who.forEach((a) => { const g = a.dataset.g; nth[g] = (nth[g] ?? -1) + 1; a.style.setProperty('--j', nth[g]); });
  const show = (g, a) => {
    if (g) box.dataset.on = g; else delete box.dataset.on;
    who.forEach((x) => x.classList.toggle('on', a ? x === a : x.dataset.g === g));
    calls.forEach((x) => x.classList.toggle('on', x.dataset.call === g));
    if (a) { one.textContent = a.dataset.n; one.style.setProperty('--len', a.dataset.n.length); one.classList.toggle('l3', a.dataset.n.length > 2); }
    bigs.forEach((x) => x.classList.toggle('on', a ? x === one : x.dataset.big === g));
    const c = calls.find((x) => x.dataset.call === g);
    say.textContent = a ? a.dataset.f : c ? c.dataset.f : say.dataset.say;
  };
  const next = () => {
    clearTimeout(timer);
    timer = setTimeout(() => { if (!held && !busy && seen) { at = (at + 1) % order.length; show(order[at]); } next(); }, order[at] ? 3600 : 4600);
  };
  const call = (g, a) => { busy = true; show(g, a); };
  const free = () => { busy = false; at = 0; show(null); next(); };
  for (const a of [...who, ...calls]) {
    const go = () => (a.dataset.call ? call(a.dataset.call) : call(a.dataset.g, a));
    a.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') go(); });
    a.addEventListener('focus', () => { if (a.matches(':focus-visible')) go(); });
  }
  // 초점이 이 칸 밖으로 나가면 모두 서 있는 처음으로 돌아간다. 멈춤 단추로 옮길 때는 그대로 둔다.
  // 손가락으로 빈 곳을 눌러 초점만 풀린 것은 아래의 누름이 맡는다. 여기서 먼저 풀면 숨어 있던 사람이 그 누름에 불린다
  const touch = matchMedia('(hover:none)');
  box.addEventListener('focusout', (e) => { if (busy && !box.contains(e.relatedTarget) && (e.relatedTarget || !touch.matches)) free(); });
  // 손가락은 처음 한 번은 부르기만 하고, 부른 이름을 다시 누르면 들어간다
  let rest = 0;
  // 겹쳐 선 사진에서는 네모 칸이 아니라 누른 점에 실제로 그려진 사람을 부른다
  const dot = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  const drawn = (a, x, y) => {
    const i = a.querySelector('img'), r = i.getBoundingClientRect(), u = (x - r.left) / r.width, v = (y - r.top) / r.height;
    if (!(u >= 0 && v >= 0 && u < 1 && v < 1) || !i.naturalWidth) return false;
    dot.clearRect(0, 0, 1, 1); dot.drawImage(i, Math.floor(u * i.naturalWidth), Math.floor(v * i.naturalHeight), 1, 1, 0, 0, 1, 1);
    return dot.getImageData(0, 0, 1, 1).data[3] > 127;
  };
  const front = (a) => +getComputedStyle(a).zIndex || 0;
  const whom = (e) => e.detail ? [...who].reverse().sort((a, b) => front(b) - front(a)).find((a) => (!box.dataset.on || a.classList.contains('on')) && drawn(a, e.clientX, e.clientY)) : null;
  box.addEventListener('click', (e) => {
    if (!touch.matches) return;
    const hit = e.target.closest('a,button'), a = hit && !hit.classList.contains('who') ? hit : whom(e) || hit;
    if (a ? !(who.includes(a) || a.dataset.call) : !busy) return;
    if (a && (a.dataset.call ? a.classList.contains('on') : one.classList.contains('on') && one.textContent === a.dataset.n)) { if (!hit) location.href = a.href; return; }
    e.preventDefault(); clearTimeout(rest);
    if (!a) { free(); return; }      // 부른 뒤에 빈 자리를 누르면 모두 다시 선다
    if (a.dataset.call) call(a.dataset.call); else call(a.dataset.g, a);
    rest = setTimeout(free, 6000);
  });
  const leave = (e) => { if (e.pointerType === 'mouse') free(); };
  box.querySelector('.crowd').addEventListener('pointerleave', leave);
  calls.forEach((a) => a.addEventListener('pointerleave', leave));
  // 멈춤 단추 하나가 이름 부르기와 아래 영상을 함께 멈춘다. 상태는 home-daynight.js가 쥐고(html의 stopped) 여기서는 따라간다
  new MutationObserver(() => {
    if (held === stopped()) return;
    held = !held;
    if (!held && !busy) { at = (at + 1) % order.length; show(order[at]); }
    next();
  }).observe(root, { attributes: true, attributeFilter: ['class'] });
  new IntersectionObserver((es) => { const e = es.pop(); seen = e.isIntersecting; }, { threshold: 0.4 }).observe(box);
  next();
})();
