// 시안 셋이 함께 쓰는 동작: 보일 때만 도는 영상, 컷에 맞춘 글자 색, 멈춤, 소리와 함께 보는 창
const still = matchMedia('(prefers-reduced-motion:reduce)').matches;
const stage = document.documentElement;
let stopped = still;
if (stopped) stage.classList.add('stopped');

const loops = [...document.querySelectorAll('video[data-loop]')];
const seen = new Set();
const run = v => { if (!stopped && seen.has(v)) v.play().catch(() => {}); else v.pause(); };
const io = new IntersectionObserver(es => es.forEach(e => { e.isIntersecting ? seen.add(e.target) : seen.delete(e.target); run(e.target); }), { rootMargin: '15% 0px' });
loops.forEach(v => { v.muted = true; io.observe(v); });
document.querySelectorAll('.pause').forEach(b => b.addEventListener('click', () => {
  stopped = !stopped; stage.classList.toggle('stopped', stopped); loops.forEach(run);
  document.querySelectorAll('.pause').forEach(x => x.setAttribute('aria-label', stopped ? '화면 속 영상 재생' : '화면 속 영상 멈춤'));
}));

// 컷이 바뀌는 순간 글자 색도 함께 바뀐다. data-cues='[[시작 초, "클래스"], …]'
document.querySelectorAll('[data-cues]').forEach(box => {
  const v = box.querySelector(box.dataset.clock || 'video'), cues = JSON.parse(box.dataset.cues), all = [...new Set(cues.flatMap(c => c[1].split(' ').filter(Boolean)))];
  let last = -1;
  const set = t => {
    let i = cues.length - 1; while (i > 0 && cues[i][0] > t + .012) i--;
    if (i === last) return; last = i;
    box.classList.remove(...all); box.classList.add(...cues[i][1].split(' ').filter(Boolean)); box.dataset.cue = i;
  };
  set(0);
  if (v.requestVideoFrameCallback) { const f = (_, m) => { set(m.mediaTime); v.requestVideoFrameCallback(f); }; v.requestVideoFrameCallback(f); }
  else v.addEventListener('timeupdate', () => set(v.currentTime));
  v.addEventListener('seeked', () => set(v.currentTime));
});

// 나란히 도는 두 영상은 같은 순간에 컷이 바뀌게 맞춘다
document.querySelectorAll('[data-pair]').forEach(box => {
  setInterval(() => { const [a, b] = [...box.querySelectorAll('video[data-loop]')].filter(v => v.getClientRects().length); if (!b || a.paused || b.paused || a.readyState < 3 || b.readyState < 3) return; let d = a.currentTime - b.currentTime; if (Math.abs(d) > a.duration / 2) return; if (Math.abs(d) > .045) b.currentTime = a.currentTime + .02; }, 700);
});

// 소리와 함께 전체 보기
const pl = document.querySelector('.player');
if (pl) {
  const v = pl.querySelector('video'), bar = pl.querySelector('.bar'), fill = bar.querySelector('i'), name = pl.querySelector('.name');
  let from = null, drag = false;
  const close = () => { v.pause(); v.removeAttribute('src'); v.load(); pl.close(); loops.forEach(run); from?.focus({ preventScroll: true }); };
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-film]'); if (!b) return;
    e.preventDefault(); from = b; name.textContent = b.dataset.name || ''; v.src = b.dataset.film; pl.showModal(); loops.forEach(x => x.pause()); v.muted = false; v.volume = .8; v.play().catch(() => {});
  });
  v.addEventListener('click', () => v.paused ? v.play() : v.pause());
  v.addEventListener('timeupdate', () => { if (v.duration) { fill.style.width = v.currentTime / v.duration * 100 + '%'; bar.setAttribute('aria-valuenow', Math.round(v.currentTime / v.duration * 100)); } });
  v.addEventListener('ended', close);
  const seek = e => { const r = bar.getBoundingClientRect(); if (v.duration) v.currentTime = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * v.duration; };
  bar.addEventListener('pointerdown', e => { drag = true; bar.setPointerCapture(e.pointerId); seek(e); });
  bar.addEventListener('pointermove', e => drag && seek(e));
  bar.addEventListener('pointerup', () => drag = false);
  bar.addEventListener('keydown', e => { const d = { ArrowLeft: -3, ArrowRight: 3 }[e.key]; if (d) { e.preventDefault(); v.currentTime = Math.max(0, v.currentTime + d); } });
  pl.querySelector('.close').addEventListener('click', close);
  pl.addEventListener('cancel', e => { e.preventDefault(); close(); });
}
