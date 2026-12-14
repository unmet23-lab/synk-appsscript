// SYNK PARK 설명 쪽 휴대폰 메뉴. 새 대표 홈(synk-home-v2 assets/v13/site.js)의 메뉴와 같이 움직인다:
// 단추로 열고 닫고, 열면 첫 갈 곳에 초점, ESC와 링크 누름으로 닫고, 넓은 화면으로 바뀌면 닫는다
(() => {
  const top = document.querySelector('.top');
  const btn = top && top.querySelector('.menu');
  const nav = top && top.querySelector('nav');
  if (!btn || !nav) return;
  const set = (open, focusBack) => {
    top.classList.toggle('open', open);
    document.documentElement.classList.toggle('nav-open', open);
    btn.setAttribute('aria-expanded', String(open));
    btn.textContent = open ? '닫기' : '메뉴';
    if (open) { const first = nav.querySelector('a'); if (first) first.focus({ preventScroll: true }); }
    else if (focusBack) btn.focus({ preventScroll: true });
  };
  btn.addEventListener('click', () => set(btn.getAttribute('aria-expanded') !== 'true'));
  nav.addEventListener('click', (e) => { if (e.target.closest('a')) set(false); });
  document.addEventListener('keydown', (e) => {
    if (btn.getAttribute('aria-expanded') !== 'true') return;
    if (e.key === 'Escape') { set(false, true); return; }
    if (e.key === 'Tab') {
      const list = [btn, ...nav.querySelectorAll('a[href]')];
      const first = list[0], last = list[list.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });
  const wide = matchMedia('(min-width: 861px)');
  const onWide = () => { if (wide.matches && btn.getAttribute('aria-expanded') === 'true') set(false); };
  if (wide.addEventListener) wide.addEventListener('change', onWide); else if (wide.addListener) wide.addListener(onWide);
})();

// 첫 화면 큰 무대: 아래 줄에서 구역을 누르면 무대 그림, 본문, 단추가 함께 그 구역으로 바뀐다(그림은 0.4초 투명도 교차, brief.css).
// 본문과 단추 글은 각 버튼의 data-lead, data-cta(네온 확정본)에 있다. 본문은 aria-live라 화면 낭독기가 바뀐 소개를 읽는다.
// 좌우 화살표로 옆 구역, Home과 End로 처음과 끝 구역. 처음 열 때는 아무것도 움직이지 않는다
(() => {
  const show = document.querySelector('.show');
  if (!show) return;
  const btns = [...show.querySelectorAll('.rail button')];
  const imgs = [...show.querySelectorAll('.show-img')];
  const stage = show.querySelector('.show-stage'), go = document.querySelector('[data-go]'), lead = document.querySelector('.say .lead');
  // 처음 보이는 마을 그림만 바로 받고, 나머지 세 구역 그림은 쪽이 다 뜬 뒤에 받는다(손을 올리거나 고르면 그 자리에서 바로 받는다)
  const fill = (im) => {
    if (!im.dataset.src) return;
    if (im.dataset.srcset) im.srcset = im.dataset.srcset;
    im.src = im.dataset.src;
    delete im.dataset.src; delete im.dataset.srcset;
  };
  const fillLand = (land) => imgs.forEach((im) => { if (im.dataset.land === land) fill(im); });
  const later = () => setTimeout(() => imgs.forEach(fill), 300);
  if (document.readyState === 'complete') later(); else addEventListener('load', later, { once: true });
  const pick = (i, focus) => {
    const b = btns[i], land = b.dataset.land, href = land === 'village' ? './' : './#' + land;
    if (b.getAttribute('aria-pressed') === 'true') { if (focus) b.focus(); return; }
    fillLand(land);
    btns.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    imgs.forEach((im) => im.classList.toggle('is-on', im.dataset.land === land));
    if (stage) stage.href = href;
    if (go) { go.href = href; if (b.dataset.cta) go.textContent = b.dataset.cta; }
    if (lead && b.dataset.lead) lead.textContent = b.dataset.lead;
    if (focus) b.focus();
  };
  // 본문 칸은 네 구역 본문 가운데 가장 긴 것의 높이를 늘 잡아 두어, 구역을 바꿔도 단추가 들썩이지 않는다(휴대폰에서 일터만 세 줄이라
  // 단추가 25px 내려갔다, Fable 18). 화면 낭독기가 읽지 않게 aria-live 없는 숨은 사본으로 잰다. 스크립트가 없으면 brief.css의 세 줄 자리가 남는다
  const fitLead = () => {
    if (!lead || !lead.parentNode) return;
    const w = lead.getBoundingClientRect().width;
    if (!w) return;
    const probe = lead.cloneNode(false);
    probe.removeAttribute('aria-live');
    probe.setAttribute('aria-hidden', 'true');
    probe.style.cssText = `position:absolute;left:-9999px;top:0;visibility:hidden;width:${w}px;max-width:none;min-height:0`;
    lead.parentNode.append(probe);
    let max = 0;
    btns.forEach((b) => { probe.textContent = b.dataset.lead || ''; max = Math.max(max, probe.getBoundingClientRect().height); });
    probe.remove();
    if (max) lead.style.minHeight = Math.ceil(max) + 'px';
  };
  let fitting = 0;
  const fitSoon = () => { cancelAnimationFrame(fitting); fitting = requestAnimationFrame(fitLead); };
  fitLead();
  addEventListener('resize', fitSoon);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitSoon);
  btns.forEach((b, i) => {
    b.addEventListener('pointerenter', () => fillLand(b.dataset.land), { once: true });
    b.addEventListener('click', () => pick(i));
    b.addEventListener('keydown', (e) => {
      const n = btns.length;
      const to = e.key === 'ArrowRight' ? (i + 1) % n : e.key === 'ArrowLeft' ? (i + n - 1) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
      if (to < 0) return;
      e.preventDefault();
      pick(to, true);
    });
  });
})();

// 첫 화면을 지나면 위에 얇은 띠가 붙는다: 지금 읽는 절의 번호와 제목, 누르면 일곱 절 목차, 공원 들어가기.
// 목차는 절 제목에서 만든다. 목차는 ESC, 바깥 누름, 링크 누름, 초점이 띠 밖으로 나가면 닫고, 위아래 화살표로 오르내린다.
// 절로 뛸 때는 화면을 미끄러뜨리지 않고 바로 간다(멀미 규칙)
(() => {
  const bar = document.querySelector('[data-bar]');
  const hero = document.querySelector('.say');
  const secs = [...document.querySelectorAll('main .sec[id]')];
  if (!bar || !hero || !secs.length) return;
  const tocBtn = bar.querySelector('.bar-toc'), toc = bar.querySelector('.toc'), list = toc && toc.querySelector('ol');
  const noEl = bar.querySelector('.bar-no'), tEl = bar.querySelector('.bar-t');
  if (!tocBtn || !toc || !list || !noEl || !tEl) return;
  const items = secs.map((s) => {
    const h = s.querySelector('h2'), n = s.querySelector('.sec-head .no');
    const li = document.createElement('li'), a = document.createElement('a'), sn = document.createElement('span');
    a.href = '#' + s.id;
    sn.className = 'no'; sn.textContent = n ? n.textContent.trim() : '';
    a.append(sn, document.createTextNode(h ? h.textContent.trim() : ''));
    li.append(a); list.append(li);
    return { s, a, no: sn.textContent, title: h ? h.textContent.trim() : '' };
  });
  const links = items.map((x) => x.a);
  const open = (on, focusBack) => {
    toc.hidden = !on;
    tocBtn.setAttribute('aria-expanded', String(on));
    if (on) { const a = list.querySelector('[aria-current="true"]') || links[0]; a.focus({ preventScroll: true }); }
    else if (focusBack) tocBtn.focus({ preventScroll: true });
  };
  const isOpen = () => tocBtn.getAttribute('aria-expanded') === 'true';
  bar.hidden = false;
  bar.inert = true;
  let cur = null;
  // 지금 읽는 절(목차로 뛰었으면 고른 절)의 제목으로 초점을 옮긴다(화면은 움직이지 않는다). 다음 Tab은 그 절 안의 다음 링크로 간다
  const toSection = (it = cur) => {
    const h = it && it.s.querySelector('h2');
    if (!h) return;
    if (!h.hasAttribute('tabindex')) h.setAttribute('tabindex', '-1');
    h.focus({ preventScroll: true });
  };
  const shown = (on) => {
    if (bar.classList.contains('is-on') === on) return;
    const had = !on && bar.contains(document.activeElement);
    if (!on && isOpen()) open(false);
    bar.classList.toggle('is-on', on);
    bar.inert = !on;
    if (had) toSection();
  };
  const setCur = (it) => {
    if (!it || it === cur) return;
    cur = it;
    noEl.textContent = it.no;
    tEl.textContent = it.title;
    links.forEach((a) => { if (a === it.a) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
  };
  // 띠는 첫 화면 아래끝이 화면 위 64px을 지나면 붙는다. 윗머리가 판정 선(화면 높이의 40%, 많아야 160px)을 지난 절 가운데 마지막 것이
  // 지금 읽는 절이다. 선을 160px에서 멈추는 까닭: 키 큰 창(2560×1440, 1080×1920)에서는 목차로 뛴 절 아래의 짧은 다음 절까지 40% 선을
  // 넘어 띠가 다음 절을 짚었다(Fable 18). 맨 아래 배웅 판은 윗머리가 화면 높이의 40%(많아야 360px)를 지나거나 판 전체가 화면에 들면
  // 띠가 다시 숨는다: 배웅 판에 공원 들어가기와 맨 위로가 따로 있고, 「07」이 배웅 사진 위에 남지 않게 한다(맹검 17). 키 큰 창에서는
  // 끝까지 내려도 배웅 판이 40% 선에 못 닿아 띠가 남았다(Fable 18). 배웅 판에 들어서면 마지막 절까지 읽은 것으로 보고, 띠를 숨기기
  // 전에 지금 절을 마지막 절로 둔다. 띠 안에 초점이 있던 채 숨으면 초점이 그 절 제목으로 간다(Fable 19: 키 큰 창에서는 끝까지 내려도
  // 지금 절이 05나 06에 머물러, 숨을 때 초점이 화면 위쪽 앞 절로 갈 수 있었다). 스크롤마다 사각형 아홉 개만 재므로 바로 잰다
  const bye = document.querySelector('.bye');
  const measure = () => {
    const b = bye && bye.getBoundingClientRect();
    const atBye = !!b && (b.top <= Math.min(innerHeight * 0.4, 360) || b.bottom <= innerHeight + 1);
    const line = Math.min(innerHeight * 0.4, 160);
    let it = items[0];
    for (const x of items) { if (x.s.getBoundingClientRect().top <= line) it = x; else break; }
    if (atBye) it = items[items.length - 1];
    setCur(it);
    shown(hero.getBoundingClientRect().bottom < 64 && !atBye);
  };
  measure();
  addEventListener('scroll', measure, { passive: true });
  addEventListener('resize', measure);
  tocBtn.addEventListener('click', () => open(!isOpen()));
  // 목차에서 절을 고르면 그 절 제목으로 초점을 옮긴다. 키 큰 창에서 06처럼 고른 절이 맨 아래에 걸려 띠가 바로 숨어도 초점과 다음 Tab은
  // 고른 절에서 이어진다(Fable 19). 뛴 뒤 스크롤을 잰 다음 그림 차례에 옮겨, 띠가 숨으며 옮긴 초점을 다시 고른 절로 둔다
  list.addEventListener('click', (e) => {
    const a = e.target.closest('a');
    if (!a) return;
    open(false);
    const it = items.find((x) => x.a === a);
    if (it) requestAnimationFrame(() => toSection(it));
  });
  list.addEventListener('keydown', (e) => {
    const i = links.indexOf(document.activeElement);
    if (i < 0) return;
    const to = e.key === 'ArrowDown' ? Math.min(i + 1, links.length - 1) : e.key === 'ArrowUp' ? Math.max(i - 1, 0) : e.key === 'Home' ? 0 : e.key === 'End' ? links.length - 1 : -1;
    if (to < 0) return;
    e.preventDefault();
    links[to].focus();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOpen()) open(false, true); });
  document.addEventListener('pointerdown', (e) => { if (isOpen() && !bar.contains(e.target)) open(false); });
  // 목차 밖으로 초점이 나가면 닫는다(띠 안의 공원 들어가기로 넘어가도 닫는다, Fable 18). 목차 단추로 돌아갈 때는 열어 둔다
  bar.addEventListener('focusout', (e) => {
    const to = e.relatedTarget;
    if (isOpen() && to && !toc.contains(to) && to !== tocBtn) open(false);
  });
  // 띠는 DOM에서 본문 앞에 있어, 띠 끝에서 Tab을 누르면 01 절 첫 링크로 가며 화면이 맨 앞 절로 되돌아갔다(Fable 18).
  // 띠의 마지막 단추에서 Tab을 누르면 지금 읽는 절의 제목으로 보낸다
  const barBtn = bar.querySelector('.bar-btn');
  if (barBtn) barBtn.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab' || e.shiftKey || !cur) return;
    e.preventDefault();
    if (isOpen()) open(false);
    toSection();
  });
})();

// 01 공원 지도의 번호 표와 아래 구역 줄은 서로 짚는다: 어느 쪽에 손을 올리거나 초점이 가면 같은 구역의 번호 표가 이름까지 펼쳐지고 줄 끝 화살표가 나선다
(() => {
  const els = [...document.querySelectorAll('.map .pin[data-land], .rows .row[data-land]')];
  if (!els.length) return;
  const hot = (land, on) => els.forEach((el) => { if (el.dataset.land === land) el.classList.toggle('is-hot', on); });
  els.forEach((el) => {
    el.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch') hot(el.dataset.land, true); });
    // 키보드 초점이 같은 구역의 표나 줄에 있으면 마우스가 스쳐 나가도 펼침을 끄지 않는다(Fable 18)
    const focused = (land) => els.some((x) => x.dataset.land === land && x === document.activeElement);
    el.addEventListener('pointerleave', () => { if (!focused(el.dataset.land)) hot(el.dataset.land, false); });
    el.addEventListener('focus', () => hot(el.dataset.land, true));
    el.addEventListener('blur', () => hot(el.dataset.land, false));
  });
})();

// 새 창으로 열리는 근거 링크에 화면 낭독기 덧말(네온 확정본 「새 창에서 열림」)을 붙이고,
// 아래쪽 사진은 뜨기 전에는 바탕색만 두었다가 뜨면 천천히 보인다(이미 받은 사진은 건드리지 않는다)
(() => {
  document.querySelectorAll('a[target="_blank"]').forEach((a) => {
    if (a.querySelector('.sr')) return;
    const s = document.createElement('span');
    s.className = 'sr';
    s.textContent = ' (새 창에서 열림)';
    a.append(s);
  });
  document.querySelectorAll('.map-pic img, .bye-pic img').forEach((im) => {
    // 이미 받았거나 이미 실패한 사진은 건드리지 않는다(실패한 사진에 is-wait를 붙이면 load도 error도 다시 오지 않아 대체 글까지 투명하게 남는다, Fable 18)
    if (im.complete) return;
    im.classList.add('is-wait');
    const done = () => im.classList.remove('is-wait');
    im.addEventListener('load', done, { once: true });
    im.addEventListener('error', done, { once: true });
  });
})();

// 맨 끝 배웅: 끝까지 내리면 사진과 인사 줄이 한 화면에 함께 들도록 인사 줄 높이를 CSS 변수(--bye-foot)로 알린다.
// 사진 높이는 brief.css가 이 값으로 정한다(맹검 18: 끝 화면에서 사진 위가 화면 위로 밀려 대문 지붕 끝이 잘렸다).
// 사진을 위아래로 자르는 자리도 여기서 정한다. img의 data-keep(사진 높이 비율 「위,아래」)이 남길 띠다. 배웅 사진은 대문 용마루
// 조금 위부터 친구들 발치와 그림자까지다. 끝 화면에 띠 전체가 들면 남는 여백을 위아래로 나누고, 다 들지 않으면 친구들 발치를
// 남기고 지붕 쪽을 내준다. 고정 비율 하나로는 1440×900에서 맞추면 1920×1080에서 발치가 잘렸다. 사진은 한 걸음 물러선 구도라
// 남길 띠가 사진 높이의 64%쯤이고, 브라우저 틀을 뺀 흔한 창(1440×780, 1920×950, 1366×650, 1280×600)에서도 띠가 다 든다(Fable 19)
(() => {
  const bye = document.querySelector('.bye');
  const foot = bye && bye.querySelector('.bye-in');
  if (!foot) return;
  const im = bye.querySelector('.bye-pic img');
  const fit = () => {
    const f = foot.getBoundingClientRect().height + (parseFloat(getComputedStyle(bye).paddingBottom) || 0);
    if (!f) return;
    document.documentElement.style.setProperty('--bye-foot', Math.ceil(f) + 'px');
    if (!im) return;
    const [top, bot] = (im.dataset.keep || '0,1').split(',').map(Number);
    const box = im.getBoundingClientRect();
    const ar = im.naturalWidth && im.naturalHeight ? im.naturalHeight / im.naturalWidth : 9 / 16;
    const H = box.width * ar; // 폭에 맞춘 사진 높이
    const c = H - box.height; // 위아래로 잘리는 높이(휴대폰 3:2 칸은 옆이 잘려 0 아래)
    if (c <= 1) { im.style.objectPosition = ''; return; }
    const d = Math.max(0, box.height + f - innerHeight); // 끝 화면에서 사진 위가 화면 밖으로 밀리는 높이
    const lo = Math.max(0, bot * H - box.height); // 이만큼은 위를 잘라야 발치가 남는다
    const hi = Math.min(c, top * H - d); // 이보다 더 자르면 지붕이 화면 밖으로 나간다
    const t = Math.min(c, lo <= hi ? (lo + hi) / 2 : lo);
    im.style.objectPosition = `50% ${Math.round((t / c) * 1000) / 10}%`;
  };
  fit();
  let raf = 0;
  addEventListener('resize', () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(fit); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
})();
