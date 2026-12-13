// synk.im 상세쪽 다섯의 공용 동작 (2026-12-13): 화면에 들어온 영상만 재생, 라이프 단계 목록 표시, 콘텐츠 숏폼 선반, 마케팅 재생기.
// 휴대폰 메뉴와 탭은 site.js가 맡는다. 쪽에 해당 요소가 없으면 아무것도 하지 않는다.
(() => {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const seen = 'IntersectionObserver' in window;

  // data-inview-play가 붙은 영상은 화면에 보일 때만 소리 없이 재생한다. 움직임을 줄인 기기에서는 첫 장면에 멈춘다.
  const vids = [...document.querySelectorAll('video[data-inview-play]')];
  if (vids.length && seen) {
    const io = new IntersectionObserver((es) => es.forEach((e) => {
      const v = e.target;
      if (still) return;
      if (e.isIntersecting) { const p = v.play(); if (p && p.catch) p.catch(() => {}); } else v.pause();
    }), { threshold: 0.35 });
    vids.forEach((v) => { v.muted = true; v.playsInline = true; io.observe(v); });
  }

  // 라이프: 지금 보고 있는 단계만 왼쪽 목록에서 진하게
  const items = [...document.querySelectorAll('#idx li')];
  const panels = [...document.querySelectorAll('.panel[data-i]')];
  if (items.length && panels.length && seen) {
    const io = new IntersectionObserver((es) => es.forEach((e) => {
      if (!e.isIntersecting) return;
      const i = Number(e.target.dataset.i);
      items.forEach((li, n) => {
        li.classList.toggle('on', n === i);
        const a = li.querySelector('a');
        if (n === i) a.setAttribute('aria-current', 'step'); else a.removeAttribute('aria-current');
      });
    }), { rootMargin: '-45% 0px -45% 0px' });
    panels.forEach((p) => io.observe(p));
  }

  // 콘텐츠: 고른 카드 하나만 재생한다. 재생 중인 카드를 다시 누르면 멈추고(❚❚), 한 번 더 누르면 이어서 재생한다(▶).
  // 움직임을 줄인 기기에서는 저절로 재생하지 않고, 손님이 직접 누른 카드만 재생한다.
  const box = document.getElementById('shelf');
  const cards = box ? [...box.querySelectorAll('.card')] : [];
  if (cards.length) {
    const hover = matchMedia('(hover:hover) and (min-width:861px)').matches;
    let cur = -1;
    let on = false; // 고른 카드를 재생하려는 상태인지(손님이 멈추면 false)
    let shown = !seen; // 선반이 화면에 보이는지
    let pointer = false; // 손가락이나 마우스로 누르는 중인지(누르며 생기는 focus로 먼저 재생하지 않게)
    const btn = (c) => c.querySelector('.play');
    const play = (c) => {
      const v = c.querySelector('video');
      if (!v.src) v.src = c.dataset.src;
      const p = v.play();
      if (p && p.then) p.then(() => c.classList.add('playing')).catch(() => {});
      else c.classList.add('playing');
    };
    const stop = (c) => { c.querySelector('video').pause(); c.classList.remove('playing'); };
    const select = (i, asked) => {
      if (still && !asked) return;
      cards.forEach((c, n) => { if (n !== i) { btn(c).setAttribute('aria-pressed', 'false'); stop(c); } });
      cur = i; on = true;
      btn(cards[i]).setAttribute('aria-pressed', 'true');
      play(cards[i]);
    };
    const hold = () => { on = false; btn(cards[cur]).setAttribute('aria-pressed', 'false'); stop(cards[cur]); };
    // 휴대폰: 옆으로 넘긴 뒤 선반 앞머리에 가장 가까운 카드
    const nearest = () => {
      const x0 = box.getBoundingClientRect().left + (parseFloat(getComputedStyle(box).paddingLeft) || 0);
      let best = 0, d = Infinity;
      cards.forEach((c, n) => { const dd = Math.abs(c.getBoundingClientRect().left - x0); if (dd < d) { d = dd; best = n; } });
      return best;
    };
    addEventListener('keydown', () => { pointer = false; }, true);
    cards.forEach((c, i) => {
      const b = btn(c);
      b.addEventListener('pointerdown', () => { pointer = true; });
      b.addEventListener('pointercancel', () => { pointer = false; });
      b.addEventListener('click', () => { pointer = false; if (i === cur && on) hold(); else select(i, true); });
      b.addEventListener('focus', () => { if (!pointer && i !== cur) select(i, false); });
      if (hover) b.addEventListener('mouseenter', () => { if (i !== cur) select(i, false); });
    });
    // 선반이 화면에 들어오면 앞에 보이는 카드를 재생하고, 벗어나면 멈춘다(손님이 멈춘 카드는 그대로 둔다)
    if (seen) {
      new IntersectionObserver((es) => es.forEach((e) => {
        shown = e.isIntersecting;
        if (shown) { if (cur < 0) select(hover ? 0 : nearest(), false); else if (on) play(cards[cur]); } else if (cur >= 0) stop(cards[cur]);
      }), { threshold: 0.3 }).observe(box);
    } else select(0, false);
    if (!hover) {
      let t = 0;
      box.addEventListener('scroll', () => {
        clearTimeout(t);
        t = setTimeout(() => { if (!shown) return; const n = nearest(); if (n !== cur) select(n, false); }, 140);
      }, { passive: true });
    }
  }

  // 마케팅: 재생 단추를 누를 때만 실제 영상을 불러 그 자리에서 소리와 함께 재생한다(자동 재생 없음).
  // 재생이 시작되면 단추는 겉과 탭 순서에서 빠지고(.playing), 재생이 막히면 단추를 되살려 다시 누를 수 있게 한다.
  const reel = document.querySelector('.d-reel[data-src]');
  if (reel) {
    const v = reel.querySelector('video');
    const b = reel.querySelector('.play');
    b.addEventListener('click', () => {
      if (!v.src) v.src = reel.dataset.src;
      v.controls = true;
      reel.classList.add('playing');
      v.focus();
      const p = v.play();
      if (p && p.catch) p.catch(() => { reel.classList.remove('playing'); v.controls = false; b.focus(); });
    });
  }
})();
