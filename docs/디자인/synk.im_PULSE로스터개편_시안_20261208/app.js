/* SYNK PULSE 로스터 개편 시안 v4 — 뷰 전환 · 젤리 탭 · 살아있는 로스터 무대 · 캐스팅북 레일/팀/화보/유형 전환 (2026-12-08) */
(() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const smooth = still ? 'auto' : 'smooth';
  const mobile = matchMedia('(max-width: 900px)');

  /* 젤리 탭: 광고.js jellyBar 그대로. 앞쪽 끝이 먼저 닿고 뒤쪽 끝이 따라오며 살짝 눌렸다 돌아온다(0.48초). */
  const bars = [];
  const fitAll = () => requestAnimationFrame(() => bars.forEach(b => b.fit()));
  function jellyBar(bar, now) {
    const jelly = $('.jelly', bar); let at = null;
    const place = (b, move) => {
      if (!b || !b.offsetWidth) return;
      const to = { x: b.offsetLeft, w: b.offsetWidth };
      if (move && at && !still && jelly.animate && (at.x !== to.x || at.w !== to.w)) {
        const r = to.x > at.x, L = (a, c, t) => a + (c - a) * t;
        const l = r ? L(at.x, to.x, .22) : L(at.x, to.x, .78), rr = r ? L(at.x + at.w, to.x + to.w, .78) : L(at.x + at.w, to.x + to.w, .22);
        jelly.animate([{ transform: `translateX(${at.x}px) scaleY(1)`, width: at.w + 'px' }, { transform: `translateX(${l}px) scaleY(.88)`, width: (rr - l) + 'px', offset: .45 },
          { transform: `translateX(${to.x}px) scaleY(1.05)`, width: to.w + 'px', offset: .78 }, { transform: `translateX(${to.x}px) scaleY(1)`, width: to.w + 'px' }], { duration: 480, easing: 'cubic-bezier(.3,.7,.25,1)' });
      }
      jelly.style.transform = `translateX(${to.x}px)`; jelly.style.width = to.w + 'px'; at = to;
    };
    const edge = () => { const m = bar.scrollWidth - bar.clientWidth; bar.classList.toggle('more-l', m > 2 && bar.scrollLeft > 2); bar.classList.toggle('more-r', m > 2 && bar.scrollLeft < m - 2); };
    const fit = () => { place(now(), false); edge(); };
    bar.classList.add('on'); fit(); bar.addEventListener('scroll', edge, { passive: true });
    addEventListener('resize', fit); if (document.fonts) document.fonts.ready.then(fit);
    const btns = $$('button', bar);
    if (window.ResizeObserver && btns.length) new ResizeObserver(fit).observe(btns[btns.length - 1]);
    const api = {
      fit,
      go: (b, move) => {
        place(b, move);
        const m = bar.scrollWidth - bar.clientWidth; // 줄 안에서만 옆으로 민다
        if (m > 2) {
          const l = b.offsetLeft - 48, r = b.offsetLeft + b.offsetWidth + 48 - bar.clientWidth;
          if (bar.scrollLeft > l) bar.scrollTo({ left: Math.max(0, l), behavior: smooth });
          else if (bar.scrollLeft < r) bar.scrollTo({ left: Math.min(m, r), behavior: smooth });
        }
      },
    };
    bars.push(api);
    return api;
  }

  /* 고르는 줄 하나. role=tablist면 aria-selected + 화살표 · Home · End, 아니면 aria-pressed. */
  function seg(bar, onPick) {
    const btns = $$('button', bar), tab = bar.getAttribute('role') === 'tablist';
    const A = tab ? 'aria-selected' : 'aria-pressed';
    const cur = () => btns.find(b => b.getAttribute(A) === 'true') || btns[0];
    const jb = jellyBar(bar, cur);
    const pick = (b, opt = {}) => {
      if (!b) return;
      btns.forEach(x => { const on = x === b; x.setAttribute(A, String(on)); if (tab) x.tabIndex = on ? 0 : -1; });
      jb.go(b, opt.move !== false);
      if (opt.focus) b.focus({ preventScroll: true });
      if (!opt.silent) onPick(b.dataset.v ?? b.id, b);
    };
    btns.forEach((b, i) => {
      b.addEventListener('click', () => pick(b));
      if (tab) b.addEventListener('keydown', e => {
        if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); pick(btns[e.key === 'Home' ? 0 : btns.length - 1], { focus: true }); return; }
        const k = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (k) { e.preventDefault(); pick(btns[(i + k + btns.length) % btns.length], { focus: true }); }
      });
    });
    return { pick, btns, by: v => btns.find(b => (b.dataset.v ?? b.id) === v), fit: jb.fit };
  }

  /* 그림 바꾸기: 살짝 흐렸다가 새 그림이 다 읽히면 다시 보인다(깜빡임 없이) */
  function swapImg(img, src, alt) {
    if (img.getAttribute('src') === src) { img.alt = alt; return; }
    if (still) { img.src = src; img.alt = alt; return; }
    img.classList.add('swap');
    const pre = new Image(); pre.src = src;
    const done = () => { img.src = src; img.alt = alt; requestAnimationFrame(() => img.classList.remove('swap')); };
    (pre.decode ? pre.decode().catch(() => {}) : Promise.resolve()).then(() => setTimeout(done, 150));
  }
  const warm = srcs => srcs.forEach(s => { const i = new Image(); i.src = s; });

  /* ───── 세 뷰 ───── */
  const views = { studio: $('#view-studio'), casting: $('#view-casting'), compare: $('#view-compare') };
  let viewNow = 'studio';
  const topBar = seg($('.top-tabs'), v => showView(v));
  topBar.btns.forEach(b => { b.dataset.v = b.dataset.view; });
  function setView(v, move) {
    Object.entries(views).forEach(([k, el]) => { el.hidden = k !== v; });
    document.body.dataset.view = v; viewNow = v;
    topBar.pick(topBar.btns.find(b => b.dataset.view === v), { silent: true, move });
    fitAll();
  }
  function showView(v, target) {
    if (!views[v]) v = 'studio';
    setView(v, true);
    if (location.hash.slice(1) !== v) {
      if (history.replaceState) history.replaceState(null, '', '#' + v); else location.hash = v;
    }
    requestAnimationFrame(() => {
      const el = target && document.getElementById(target);
      if (el) el.scrollIntoView({ behavior: smooth, block: 'start' });
      else scrollTo({ top: 0, behavior: 'auto' });
    });
  }

  /* ───── 뷰 1: 살아있는 로스터 무대 ───── */
  const stagePh = $$('.stage-ph'), stageCap = $$('.stage-cap');
  const idx = $$('.stage-index [role="tab"]');
  let itemNow = 'swell';
  function stageTo(item, focus) {
    if (item === itemNow && !focus) return;
    itemNow = item;
    stagePh.forEach(p => p.classList.toggle('is-on', p.dataset.item === item));
    stageCap.forEach(c => c.classList.toggle('is-on', c.dataset.item === item));
    idx.forEach(b => { const on = b.dataset.item === item; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; if (on && focus) b.focus({ preventScroll: true }); });
  }
  idx.forEach((b, i) => {
    const go = () => stageTo(b.dataset.item);
    b.addEventListener('mouseenter', go);
    b.addEventListener('focus', go);
    b.addEventListener('click', go);
    b.addEventListener('keydown', e => {
      let j = null;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') j = (i + 1) % idx.length;
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') j = (i - 1 + idx.length) % idx.length;
      else if (e.key === 'Home') j = 0; else if (e.key === 'End') j = idx.length - 1;
      if (j !== null) { e.preventDefault(); stageTo(idx[j].dataset.item, true); }
    });
  });

  /* ───── 뷰 2: 버추얼 아이돌 3팀 ───── */
  const TEAMS = {
    opalin: { en: 'OPALIN', ko: '오팔린', logo: 'logo-OPALIN', w: 1400, h: 334, concept: '네 파장이 한 빛으로 모이는 오팔 세계관', note: true,
      m: [['윤슬', '리더 · 메인보컬', '단독 활동: 카페·음료, 앱·통신, 여행 브랜드', 'opalin-f08'],
          ['로하', '비주얼', '단독 활동: 하이엔드 뷰티, 패션, 주얼리 화보', 'opalin-f09'],
          ['새봄', '막내 · 메인댄서', '단독 활동: 디저트, 게임·앱, 스포티 캠페인', 'opalin-f10'],
          ['해인', '리드보컬', '단독 활동: 스킨케어, 글로벌 캠페인, 보컬·라디오', 'opalin-f11']] },
    swell: { en: 'SWELL', ko: '스웰', logo: 'logo-SWELL', w: 2284, h: 700, concept: '청량한 햇살과 자유로운 에너지를 담은 영 팝 크루',
      m: [['노아', '리드보컬 · 올라운더', '단독 활동: 글로벌 영어 캠페인, 하이틴 패션, 음료', 'swell-m07'],
          ['시우', '비주얼 센터', '단독 활동: 럭셔리 스킨케어, 향수, 에디토리얼 화보', 'swell-m08'],
          ['재윤', '메인래퍼 · 퍼포머', '단독 활동: 스트리트 패션, 스포츠, 숏폼 퍼포먼스', 'swell-m09'],
          ['유찬', '막내 · 프로듀서', '단독 활동: 테크·오디오, AI 라디오 DJ, 대학생 라이프', 'swell-m10']] },
    noctin: { en: 'NOCTIN', ko: '녹틴', logo: 'logo-NOCTIN', w: 2222, h: 482, concept: '깊은 밤의 푸른 빛을 입은 하이패션 퍼포먼스 팀',
      m: [['태혁', '리더 · 보컬', '단독 활동: 수트·명품 패션, 자동차, 브랜드필름 주연', 'noctin-m11'],
          ['카일', '비주얼 센터 · 글로벌', '단독 활동: 글로벌 수출 광고, 향수, 하이패션 캠페인', 'noctin-m12'],
          ['제이든', '메인래퍼 · 퍼포머', '단독 활동: 애슬레저, 스트리트 웨어, 에너지 드링크', 'noctin-m13'],
          ['도하', '리드보컬 · 프로듀서', '단독 활동: 아이웨어·테크, 금융·IT, 심야 라디오 진행', 'noctin-m14']] },
  };
  // 모든 팀 화보와 멤버 사진은 미리 읽어 둔다(전환 때 빈 칸 없이)
  warm(Object.entries(TEAMS).flatMap(([t, T]) => [`./img/${t}-group-1.webp`, `./img/${t}-group-2.webp`, ...T.m.map(m => `./img/${m[3]}.webp`)]));

  const td = { logo: $('#td-logo'), ko: $('#td-ko'), concept: $('#td-concept'), note: $('#td-note'), group: $('#td-group'), members: $('#td-members') };
  const teamBtns = $$('.c-team'), railTeams = $$('.c-rl[data-team]');
  let teamNow = 'swell';
  const groupSrc = (t, n) => `./img/${t}-group-${n}.webp`;
  const groupAlt = (t, n) => `${TEAMS[t].ko} 단체 화보 ${n}`;
  const shotBar = seg($('.shot-pick'), v => swapImg(td.group, groupSrc(teamNow, v), groupAlt(teamNow, v)));

  function memberLi([name, pos, solo, file], t) {
    const li = document.createElement('li'), op = t === 'opalin';
    li.innerHTML = `<figure><img src="./img/${file}.webp" width="${op ? 538 : 720}" height="${op ? 720 : 960}" alt=""></figure><div class="c-mcap"><b></b><span class="pos"></span><span class="solo"></span></div>`;
    $('img', li).alt = `${TEAMS[t].ko} ${name} 단독 프로필 화보`;
    $('b', li).textContent = name; $('.pos', li).textContent = pos; $('.solo', li).textContent = solo;
    return li;
  }
  function showTeam(t, first) {
    if (!TEAMS[t]) return;
    const T = TEAMS[t];
    const same = t === teamNow && !first;
    teamNow = t;
    teamBtns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.team === t)));
    railTeams.forEach(b => b.classList.toggle('is-team', b.dataset.team === t));
    if (same) return;
    td.logo.src = `./img/${T.logo}.webp`; td.logo.width = T.w; td.logo.height = T.h; td.logo.alt = T.en;
    td.ko.textContent = T.ko; td.concept.textContent = T.concept;
    td.note.hidden = !T.note;
    shotBar.pick(shotBar.by('1'), { silent: true, move: !first });
    if (first) { td.group.src = groupSrc(t, 1); td.group.alt = groupAlt(t, 1); }
    else swapImg(td.group, groupSrc(t, 1), groupAlt(t, 1));
    td.members.replaceChildren(...T.m.map(m => memberLi(m, t)));
    markRail();
  }
  teamBtns.forEach(b => b.addEventListener('click', () => showTeam(b.dataset.team)));

  /* ───── 캐스팅북 거르기(모바일 전용 젤리 탭) ───── */
  const casting = views.casting;
  const filterBar = seg($('.c-filter'), v => { casting.dataset.filter = v; fitAll(); });
  // 다른 곳에서 특정 칸으로 올 때, 거르기에 가려져 있으면 「전체」로 돌린다
  function ensureVisible(id) {
    const el = document.getElementById(id);
    if (el && casting.dataset.filter !== 'all' && el.dataset.cat !== casting.dataset.filter) {
      filterBar.pick(filterBar.by('all'), { silent: true, move: false }); casting.dataset.filter = 'all';
    }
  }

  /* ───── 좌측 레일: 지금 보는 칸 표시 ───── */
  const rails = $$('.c-rl');
  let secNow = 'idol', railLock = 0;
  function markRail() {
    rails.forEach(b => {
      const on = b.dataset.rail === secNow && (b.dataset.team ? b.dataset.team === teamNow : b === rails.find(r => r.dataset.rail === secNow));
      if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
    });
  }
  const secMap = { 'c-idol': 'idol', 'c-character': 'character', 'c-bespoke': 'bespoke', 'c-guide': 'guide' };
  if (window.IntersectionObserver) {
    const seen = new Map();
    const io = new IntersectionObserver(es => {
      es.forEach(e => seen.set(e.target.id, e.isIntersecting ? e.boundingClientRect.top : null));
      const vis = [...seen].filter(([, v]) => v !== null).sort((a, b) => a[1] - b[1]);
      if (vis.length && Date.now() > railLock) { secNow = secMap[vis[0][0]]; markRail(); }
    }, { rootMargin: '-90px 0px -55% 0px' });
    Object.keys(secMap).forEach(id => { const el = document.getElementById(id); if (el) io.observe(el); });
  }
  rails.forEach(b => b.addEventListener('click', () => {
    if (b.dataset.team) showTeam(b.dataset.team);
    const id = b.dataset.target || 'c-idol';
    secNow = secMap[id]; markRail(); railLock = Date.now() + 1200;
    document.getElementById(id).scrollIntoView({ behavior: smooth, block: 'start' });
  }));

  /* ───── 맞춤 제작 유형 ───── */
  seg($('.bes-pick'), id => { $$('.c-bes-panel').forEach(p => { p.hidden = p.getAttribute('aria-labelledby') !== id; }); });

  /* ───── 이동 단추 ───── */
  $$('[data-go]').forEach(b => b.addEventListener('click', () => {
    const v = b.dataset.go, target = b.dataset.target;
    if (v === 'casting') { setView('casting', true); if (target) ensureVisible(target); }
    showView(v, target);
  }));
  $$('.cap-go[data-team]').forEach(b => b.addEventListener('click', () => {
    showTeam(b.dataset.team);
    setView('casting', true); ensureVisible('c-idol');
    showView('casting', 'c-idol');
  }));

  /* 주소의 #studio · #casting · #compare 와 맞춘다 */
  function syncHash() {
    const h = location.hash.slice(1);
    if (views[h] && h !== viewNow) setView(h, false);
  }
  showTeam('swell', true);
  syncHash();
  addEventListener('hashchange', syncHash);
  mobile.addEventListener?.('change', () => { if (!mobile.matches) { casting.dataset.filter = 'all'; filterBar.pick(filterBar.by('all'), { silent: true, move: false }); } fitAll(); });
})();
