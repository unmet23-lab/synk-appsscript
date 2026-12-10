// synk.im 다중 시안 공통 동작: 모바일 메뉴, 탭 전환(키보드 포함)
(() => {
  const top = document.querySelector('.top');
  const btn = top && top.querySelector('.menu');
  const nav = top && top.querySelector('nav');
  if (btn && nav) {
    const set = (open, back) => {
      top.classList.toggle('open', open);
      document.documentElement.classList.toggle('nav-open', open);
      btn.setAttribute('aria-expanded', String(open));
      btn.textContent = open ? '닫기' : '메뉴';
      if (!open && back) btn.focus();
    };
    btn.addEventListener('click', () => set(btn.getAttribute('aria-expanded') !== 'true'));
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && top.classList.contains('open')) set(false, true); });
    nav.addEventListener('click', e => { if (e.target.closest('a')) set(false); });
  }
})();

// 탭 목록 하나를 고르면 onSelect(index)를 부른다. 화살표, Home, End로 옮긴다.
// hover:true면 마우스를 올려도 고른다(포인터가 있는 기기에서만).
window.synkTabs = function (list, onSelect, opts = {}) {
  const tabs = [...list.querySelectorAll('[role=tab]')];
  const pick = (i, focus) => {
    tabs.forEach((t, n) => {
      const on = n === i;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      const p = t.getAttribute('aria-controls') && document.getElementById(t.getAttribute('aria-controls'));
      if (p && opts.panels !== false) p.hidden = !on;
    });
    if (focus) tabs[i].focus();
    onSelect && onSelect(i, tabs[i]);
  };
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => pick(i));
    if (opts.hover && matchMedia('(hover:hover)').matches) t.addEventListener('mouseenter', () => pick(i));
    t.addEventListener('keydown', e => {
      const k = e.key, last = tabs.length - 1;
      const v = opts.vertical;
      let n = null;
      if (k === (v ? 'ArrowDown' : 'ArrowRight') || (!v && k === 'ArrowDown')) n = i === last ? 0 : i + 1;
      if (k === (v ? 'ArrowUp' : 'ArrowLeft') || (!v && k === 'ArrowUp')) n = i === 0 ? last : i - 1;
      if (k === 'Home') n = 0;
      if (k === 'End') n = last;
      if (n !== null) { e.preventDefault(); pick(n, true); }
    });
  });
  return pick;
};

// 겹쳐 둔 두 장의 그림을 번갈아 써서 부드럽게 넘긴다.
window.synkFade = function (box, src, alt, pos) {
  const layers = box.querySelectorAll('img.fade');
  const front = [...layers].find(l => l.classList.contains('on')) || layers[0];
  const back = front === layers[0] ? layers[1] : layers[0];
  if (front.getAttribute('src') === src) { front.alt = alt; return; }
  back.alt = alt;
  if (pos) back.style.objectPosition = pos;
  const show = () => { back.classList.add('on'); front.classList.remove('on'); front.setAttribute('aria-hidden', 'true'); back.removeAttribute('aria-hidden'); };
  back.onload = show;
  back.src = src;
  if (back.complete && back.naturalWidth) show();
};
