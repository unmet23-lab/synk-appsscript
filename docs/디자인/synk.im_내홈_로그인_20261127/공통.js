// synk.im 내 홈 · 로그인 시안 공통: 로고 · 젤리 홈 · 구의 눈
const Q = new URLSearchParams(location.search);
const STILL = matchMedia('(prefers-reduced-motion: reduce)').matches || Q.has('still');
if (Q.has('shot')) document.body.classList.add('shot');
if (STILL) document.documentElement.classList.add('still');
const LOGO = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-8 -2 169 116" role="img" aria-label="SYNK"><path d="M35.8 57.9 25.9 58.5Q25.5 56.6 23.8 55.3Q22.1 53.9 19.3 53.9Q16.7 53.9 15.0 55.0Q13.3 56.0 13.3 57.8Q13.3 59.2 14.4 60.2Q15.5 61.2 18.2 61.8L25.4 63.2Q31.1 64.3 33.9 66.9Q36.7 69.5 36.7 73.8Q36.7 77.7 34.5 80.6Q32.2 83.5 28.3 85.1Q24.4 86.8 19.3 86.8Q11.5 86.8 6.8 83.5Q2.2 80.2 1.4 74.6L12.1 74.1Q12.6 76.5 14.5 77.7Q16.3 78.9 19.3 78.9Q22.1 78.9 23.9 77.8Q25.7 76.7 25.7 75.0Q25.7 72.0 20.6 71.0L13.8 69.6Q8.1 68.5 5.3 65.6Q2.5 62.8 2.5 58.4Q2.5 54.6 4.5 51.9Q6.6 49.2 10.4 47.7Q14.1 46.2 19.1 46.2Q26.6 46.2 30.8 49.3Q35.1 52.5 35.8 57.9Z M44.0 100.7Q41.9 100.7 40.1 100.4Q38.3 100.1 37.1 99.6L39.6 91.5L39.9 91.6Q42.7 92.4 44.6 91.9Q46.6 91.5 47.6 88.8L48.2 87.1L34.1 46.7H45.6L53.7 75.6H54.1L62.3 46.7H73.8L58.6 90.3Q57.5 93.4 55.6 95.8Q53.7 98.1 50.9 99.4Q48.0 100.7 44.0 100.7Z M84.0 63.3V86.0H73.1V46.7H83.8V53.7H84.2Q85.5 50.2 88.4 48.2Q91.4 46.2 95.7 46.2Q99.8 46.2 102.9 48.0Q105.9 49.8 107.6 53.1Q109.3 56.4 109.3 61.0V86.0H98.4V62.9Q98.4 59.4 96.6 57.3Q94.7 55.2 91.4 55.2Q89.2 55.2 87.6 56.2Q85.9 57.2 84.9 59.0Q84.0 60.8 84.0 63.3Z"/><path d="M117.3046875 86.0V33.6171875H126.55078125V62.48046875H127.21875L141.31640625 46.6953125H152.14453125L136.91339111328125 63.68389129638672L153.0234375 86.0H141.94921875L129.9180908203125 69.20931243896484L126.55078125 72.82667541503906V86.0Z"/></svg>';
document.querySelectorAll('.logo').forEach(e => { e.innerHTML = LOGO; });
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const wait = ms => new Promise(r => setTimeout(r, STILL ? 0 : ms));

// 젤리 홈: 고른 칸으로 옮겨 갈 때만 늘었다 줄어든다(앞쪽 끝이 먼저 닿고 뒤쪽 끝이 따라온다). 움직임 줄이기면 바로 옮긴다
function jelly(bar, onPick) {
  const j = document.createElement('span'); j.className = 'jelly'; j.setAttribute('aria-hidden', 'true'); bar.prepend(j);
  const tabs = $$('button,a', bar), attr = bar.dataset.attr || 'aria-selected', onv = attr === 'aria-current' ? 'page' : 'true'; let at = null;
  const place = (b, move) => {
    const to = { x: b.offsetLeft, w: b.offsetWidth };
    if (move && at && !STILL && j.animate && (at.x !== to.x || at.w !== to.w)) {
      const r = to.x > at.x, L = (a, c, t) => a + (c - a) * t;
      const l = r ? L(at.x, to.x, .22) : L(at.x, to.x, .78), rr = r ? L(at.x + at.w, to.x + to.w, .78) : L(at.x + at.w, to.x + to.w, .22);
      j.animate([{ transform: `translateX(${at.x}px) scaleY(1)`, width: at.w + 'px' }, { transform: `translateX(${l}px) scaleY(.88)`, width: (rr - l) + 'px', offset: .45 },
        { transform: `translateX(${to.x}px) scaleY(1.05)`, width: to.w + 'px', offset: .78 }, { transform: `translateX(${to.x}px) scaleY(1)`, width: to.w + 'px' }], { duration: 480, easing: 'cubic-bezier(.3,.7,.25,1)' });
    }
    j.style.transform = `translateX(${to.x}px)`; j.style.width = to.w + 'px'; at = to;
  };
  const cur = () => tabs.find(t => t.getAttribute(attr) === onv) || tabs[0];
  const pick = (b, quiet) => {
    tabs.forEach(t => { if (t === b) t.setAttribute(attr, onv); else if (attr === 'aria-current') t.removeAttribute(attr); else t.setAttribute(attr, 'false'); });
    place(b, true); if (!quiet && onPick) onPick(b.dataset.v, b);
  };
  tabs.forEach(t => t.addEventListener('click', e => { if (t.tagName === 'A') e.preventDefault(); pick(t); }));
  bar.addEventListener('keydown', e => {
    const i = tabs.indexOf(document.activeElement); if (i < 0) return;
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!d) return;
    e.preventDefault(); const n = tabs[(i + d + tabs.length) % tabs.length]; n.focus(); pick(n);
  });
  const fit = () => { at = null; place(cur(), false); };
  fit(); if (document.fonts) document.fonts.ready.then(fit); addEventListener('resize', fit);
  return { pick: v => { const b = tabs.find(t => t.dataset.v === v); if (b) pick(b, true); }, fit };
}

// 구의 눈: 가끔 깜빡이고, 손이나 지금 다루는 칸을 본다. 몸은 움직이지 않는다
function orbFace(orb) {
  if (!orb.querySelector('.eyes')) { const e = document.createElement('span'); e.className = 'eyes'; e.innerHTML = '<i></i><i></i>'; orb.append(e); }
  let lock = null, raf = 0;
  const aim = (x, y) => {
    const r = orb.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height * .41, dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy) || 1, m = r.width * .085, k = Math.min(1, d / 260);
    orb.style.setProperty('--gx', (dx / d * m * k).toFixed(1) + 'px'); orb.style.setProperty('--gy', (dy / d * m * .7 * k).toFixed(1) + 'px');
  };
  const toEl = el => { const r = el.getBoundingClientRect(); aim(r.left + r.width / 2, r.top + r.height / 2); };
  addEventListener('pointermove', e => { if (lock || STILL || e.pointerType === 'touch') return; cancelAnimationFrame(raf); raf = requestAnimationFrame(() => aim(e.clientX, e.clientY)); }, { passive: true });
  if (!STILL) (function loop() { setTimeout(() => { if (!orb.dataset.eyes) { orb.classList.add('blink'); setTimeout(() => orb.classList.remove('blink'), 130); } loop(); }, 3200 + Math.random() * 3600); })();
  return {
    look(el) { lock = el; if (el) toEl(el); else { orb.style.setProperty('--gx', '0px'); orb.style.setProperty('--gy', '0px'); } },
    glance(el, ms = 900) { lock = el; toEl(el); setTimeout(() => { if (lock === el) lock = null; }, ms); },
    eyes(v) { if (v && v !== 'idle') orb.dataset.eyes = v; else delete orb.dataset.eyes; },
  };
}
