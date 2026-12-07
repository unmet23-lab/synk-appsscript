/* SYNK PULSE 캐스팅북 리디자인 — 2026-12-08
   뷰: #roster(기본) · #all · #lineup · #m-<code> · #pkg · #pkg-inq · #p-<share>
   판단(추천 · 문의 글 · 공유 코드 · 조사)은 casting-logic.js(전역 CastingLogic)만 쓴다. 이 파일은 화면만 그린다. */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const smooth = still ? 'auto' : 'smooth';
  const KEY = 'pulse-casting-redesign-v1';
  const L = window.CastingLogic;
  const E = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const P = (p) => (p ? './' + String(p).replace(/^\.?\//, '') : '');
  const pad2 = (n) => String(n).padStart(2, '0');
  const noDot = (s) => String(s ?? '').replace(/\s*·\s*/g, ', ');
  const hasKo = (s) => /[가-힣ㄱ-ㅎ]/.test(String(s));
  const mono = (s) => (hasKo(s) ? E(s) : `<span class="num">${E(s)}</span>`);

  const PHOTO_KEYS = ['hero', 'look-1', 'exp-smile', 'look-2', 'fullbody', 'context', 'hands', 'skin'];
  const DIGI_KEYS = ['angle-front', 'angle-left', 'angle-right', 'angle-back', 'exp-smile', 'exp-angry', 'exp-surprised', 'hair-2', 'hair-3'];
  const CMP_KEYS = ['hero', 'exp-smile', 'fullbody', 'look-1', 'look-2', 'angle-front'];
  const CMP_KO = { hero: '기본', 'exp-smile': '웃음', fullbody: '전신', 'look-1': '룩 1', 'look-2': '룩 2', 'angle-front': '정면' };
  const TICKS = [150, 160, 170, 180, 190];
  const BES_TYPES = ['브랜드 전용 AI 모델', '가게 전용 마스코트', '대표 직원 디지털 모델'];

  // 문의 보낼 곳 — 기존 캐스팅북(site-src/app.js)과 같은 양식 · 칸 번호
  const CONTACT = { email: 'hello@synk.im', form: 'https://docs.google.com/forms/d/e/1FAIpQLSc4Z1BdhPxMi0bWP7enSganI4xCIsTcCxRJ8EpxiWRxyVfsIg/viewform',
    type: ['entry.1425474537', 'PULSE · 제작 협업·작품 이용·광고'], text: 'entry.1372278933' };
  const FORM_MAX = 6000, MAIL_MAX = 1800;
  const fitUrl = (base, key, text, max) => { const full = `${base}&${key}=${encodeURIComponent(text)}`; return full.length <= max ? full : base; };
  const formUrl = (text) => fitUrl(`${CONTACT.form}?usp=pp_url&${CONTACT.type[0]}=${encodeURIComponent(CONTACT.type[1])}`, CONTACT.text, text, FORM_MAX);
  const mailUrl = (subject, text) => fitUrl(`mailto:${CONTACT.email}?subject=${encodeURIComponent(subject)}`, 'body', text, MAIL_MAX);

  /* ───── 상태 ───── */
  let D = null, TAX = null;
  const state = (() => {
    let v = null;
    try { v = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { v = null; }
    return Object.assign({ pkg: [], sel: {}, q: '', lead: '', team: '', inqMode: 'artist', besType: BES_TYPES[0], allF: 'all', pkgMode: 'cards', cmpShot: 'hero', luF: 'all' }, v && typeof v === 'object' ? v : {});
  })();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* 저장 안 됨 */ } };
  const byCode = (c) => D.models.find((m) => m.code === c);
  const groupOf = (id) => D.groups.find((g) => g.id === id);
  const teamMembers = (g) => g.members.map((x) => byCode(x.code)).filter(Boolean);
  const inPkg = (c) => state.pkg.includes(c);
  const selOf = (c) => (state.sel[c] = Object.assign({ hair: 0, memo: '' }, state.sel[c] || {}));
  const myItems = () => state.pkg.map((c) => { const s = selOf(c); return { code: c, hair: Number(s.hair) || 0, memo: s.memo || '' }; });
  const pick = (name, a, b) => name + L.josa(name, a, b);

  /* ───── 토스트 · 복사 ───── */
  let toastT = 0;
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('on');
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2600);
  }
  function copy(text, done) {
    const fallback = () => {
      const ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.append(ta); ta.select();
      try { document.execCommand('copy'); toast(done); } catch { /* 복사 불가 */ }
      ta.remove();
    };
    try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(() => toast(done), fallback); else fallback(); } catch { fallback(); }
  }

  /* ───── 각진 에디토리얼 세그먼트 탭 ───── */
  function jelly(bar, onPick) {
    const btns = $$('button', bar), tab = bar.getAttribute('role') === 'tablist';
    const A = tab ? 'aria-selected' : 'aria-pressed';
    const ind = $('.seg-ind', bar);
    const cur = () => btns.find((b) => b.getAttribute(A) === 'true') || btns[0];
    const place = (b) => {
      if (!b || !b.offsetWidth || !ind) return;
      ind.style.transform = `translateX(${b.offsetLeft}px)`;
      ind.style.width = b.offsetWidth + 'px';
    };
    const edge = () => { const m = bar.scrollWidth - bar.clientWidth; bar.classList.toggle('more-l', m > 2 && bar.scrollLeft > 2); bar.classList.toggle('more-r', m > 2 && bar.scrollLeft < m - 2); };
    const fit = () => { place(cur()); edge(); };
    const go = (b) => {
      place(b);
      const m = bar.scrollWidth - bar.clientWidth;
      if (m > 2) {
        const l = b.offsetLeft - 36, r = b.offsetLeft + b.offsetWidth + 36 - bar.clientWidth;
        if (bar.scrollLeft > l) bar.scrollTo({ left: Math.max(0, l), behavior: smooth });
        else if (bar.scrollLeft < r) bar.scrollTo({ left: Math.min(m, r), behavior: smooth });
      }
    };
    const set = (b, opt = {}) => {
      if (!b || b.disabled) return;
      btns.forEach((x) => { const on = x === b; x.setAttribute(A, String(on)); if (tab) x.tabIndex = on ? 0 : -1; });
      go(b);
      if (opt.focus) b.focus({ preventScroll: true });
      if (!opt.silent && onPick) onPick(b.dataset.v, b);
    };
    btns.forEach((b, i) => {
      b.addEventListener('click', () => set(b));
      if (tab) b.addEventListener('keydown', (e) => {
        if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); set(btns[e.key === 'Home' ? 0 : btns.length - 1], { focus: true }); return; }
        const k = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (k) { e.preventDefault(); set(btns[(i + k + btns.length) % btns.length], { focus: true }); }
      });
    });
    bar.classList.add('on'); bar._fit = fit;
    bar.addEventListener('scroll', edge, { passive: true });
    requestAnimationFrame(fit);
    return { set, by: (v) => btns.find((b) => b.dataset.v === v), btns, fit };
  }
  const fitAll = () => requestAnimationFrame(() => $$('.seg-bar.on').forEach((b) => b._fit && b._fit()));
  addEventListener('resize', fitAll);
  if (document.fonts) document.fonts.ready.then(fitAll);
  const bar = (v, items, opt = {}) => `<div class="seg-bar${opt.cls ? ' ' + opt.cls : ''}"${opt.role ? ` data-role="${opt.role}"` : ''}${opt.label ? ` aria-label="${E(opt.label)}"` : ''}><span class="seg-ind" aria-hidden="true"></span>${items.map(([val, html, dis]) => `<button type="button" data-v="${E(val)}" aria-pressed="${val === v}"${dis ? ' disabled' : ''}>${html}</button>`).join('')}</div>`;

  /* ───── 키 눈금(실측 stand.webp 같은 눈금) ───── */
  function lineupHTML(list, opts = {}) {
    const lu = `<div class="lu${opts.cols ? ' cols' : ''}" data-lu data-max="${opts.maxH || 360}"${opts.minK ? ` data-mink="${opts.minK}"` : ''} style="--n:${list.length}">
      <div class="lu-ticks" aria-hidden="true">${TICKS.map((cm) => `<span class="lu-tick" style="--cm:${cm}"><i class="num">${cm}</i></span>`).join('')}</div>
      <div class="lu-row">${list.map((m) => {
        const cls = opts.current ? (m.code === opts.current ? ' on' : ' dim') : '';
        return `<a class="lu-fig${cls}" href="#m-${E(m.code)}" style="--cm:${Number(m.height) || 160};--r:${m.stand ? m.stand.ratio : 0.36}" aria-label="${E(m.name)} ${E(m.height)}cm">${m.stand ? `<img src="${E(P(m.stand.src))}" alt="" loading="lazy">` : ''}<span class="lu-cap"><b>${E(m.name)}</b><span class="num">${E(m.height)}</span></span></a>`;
      }).join('')}</div>
    </div>`;
    return opts.minK ? `<div class="lu-scroll">${lu}</div>` : lu;
  }
  function fitLineup(lu) {
    const row = lu && $('.lu-row', lu), figs = row ? $$('.lu-fig', row) : [];
    if (!figs.length) return;
    const minK = Number(lu.dataset.mink || 0);
    if (minK) lu.style.width = '';
    if (!row.clientWidth) return;
    const gap = parseFloat(getComputedStyle(row).columnGap) || 12;
    const w = (f) => Number(f.style.getPropertyValue('--cm')) * Number(f.style.getPropertyValue('--r'));
    const room = row.clientWidth - gap * (figs.length - 1);
    const byWidth = lu.classList.contains('cols') ? (room / figs.length) * 0.9 / Math.max(...figs.map(w)) : room / figs.reduce((t, f) => t + w(f), 0);
    let k = Math.min(Number(lu.dataset.max) / 196, byWidth);
    if (minK && k < minK) {
      k = minK;
      const padL = parseFloat(getComputedStyle(lu).paddingLeft) || 0;
      lu.style.width = Math.ceil(figs.reduce((t, f) => t + w(f), 0) * k + gap * (figs.length - 1) + padL + 24) + 'px';
    }
    lu.style.setProperty('--k', Math.max(0.3, k).toFixed(4));
    lu.classList.toggle('dense', k * 10 < 16);
    const on = minK && $('.lu-fig.on', lu), sc = lu.parentElement;
    if (on && sc.classList.contains('lu-scroll')) sc.scrollLeft = on.offsetLeft + on.offsetWidth / 2 - sc.clientWidth / 2;
  }
  const luRO = typeof ResizeObserver === 'function' ? new ResizeObserver((es) => es.forEach((e) => fitLineup(e.target.closest('[data-lu]')))) : null;
  function watchLineups(scope) {
    $$('[data-lu]', scope).forEach(fitLineup);
    if (luRO) $$('[data-lu] .lu-row', scope).forEach((r) => luRO.observe(r));
  }

  /* ───── 초상 한 칸 ───── */
  function pfHTML(m, opt = {}) {
    const on = inPkg(m.code);
    return `<li class="pf${opt.dim ? ' dim' : ''}" data-code="${E(m.code)}">
      <a class="pf-a" href="#m-${E(m.code)}">
        <div class="pf-ph"><img src="${E(P(m.hero.s))}" alt="${E(m.name)} ${E(m.nameEn)}" loading="lazy">${m.alt && m.alt.s ? `<img class="alt" src="${E(P(m.alt.s))}" alt="" loading="lazy">` : ''}</div>
        <div class="pf-cap"><b>${E(m.name)}</b><span class="num">${E(m.height)}cm</span><span class="pf-pos">${opt.group ? `<span class="lat">${E(m.group)}</span>` : ''}${E(m.positionClean)}</span>${opt.why ? `<span class="pf-why">${E(opt.why)}</span>` : ''}</div>
      </a>
      <button type="button" class="pf-tag${on ? ' in' : ''}" data-act="toggle" data-code="${E(m.code)}" aria-pressed="${on}" aria-label="${E(m.name)} ${on ? '담김' : '+ 담기'}">${on ? '담김' : '+ 담기'}</button>
    </li>`;
  }

  /* ───── 쇼트리스트 담기 · 빼기 ───── */
  function toggle(code, quiet) {
    const m = byCode(code); if (!m) return;
    if (inPkg(code)) { state.pkg = state.pkg.filter((c) => c !== code); if (!quiet) toast(`${pick(m.name, '을', '를')} 담은 목록에서 뺐습니다.`); }
    else { state.pkg.push(code); selOf(code); if (!quiet) toast(`${pick(m.name, '을', '를')} 담은 모델에 넣었습니다.`); }
    state.inqMode = 'artist';
    save(); syncPkg();
  }
  function addTeam(g) {
    const fresh = teamMembers(g).map((m) => m.code).filter((c) => !inPkg(c));
    fresh.forEach((c) => { state.pkg.push(c); selOf(c); });
    state.inqMode = 'artist';
    save(); syncPkg();
    if (fresh.length) toast(`${g.nameKo} 4명을 담은 모델에 넣었습니다.`);
    return fresh.length;
  }
  function syncPkg() {
    const n = state.pkg.length, badge = $('#sl-count');
    badge.textContent = n; badge.classList.toggle('has', n > 0);
    $$('.pf-tag[data-code]').forEach((b) => {
      const on = inPkg(b.dataset.code), m = byCode(b.dataset.code);
      b.classList.toggle('in', on); b.setAttribute('aria-pressed', String(on));
      b.textContent = on ? '담김' : '+ 담기'; b.setAttribute('aria-label', `${m ? m.name : ''} ${on ? '담김' : '+ 담기'}`);
    });
    $$('.mb-toggle[data-code]').forEach((b) => {
      const on = inPkg(b.dataset.code);
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
      b.textContent = on ? '후보에 담김' : '후보에 담기';
    });
    const g = groupOf(state.team), ta = $('[data-act="team-add"]');
    if (g && ta) ta.textContent = teamMembers(g).every((m) => inPkg(m.code)) ? '담은 모델에서 비교' : '팀 4명 한 번에 담기';
  }

  /* ═════════ 뷰 A: 로스터 ═════════ */
  let cutBar = null, cutNow = 0, filterBar = null;
  function buildRoster() {
    $('#teams').innerHTML = D.groups.map((g) => `<button type="button" class="team" data-team="${E(g.id)}" aria-pressed="false">${E(g.name)}</button>`).join('');
    const pics = $('#stage-pics');
    D.groups.forEach((g) => g.cuts.forEach((c, i) => {
      const img = new Image();
      img.className = 'stage-ph'; img.dataset.g = g.id; img.dataset.i = i;
      img.alt = `${g.nameKo} ${noDot(c.label)}`; img.decoding = 'async';
      img.style.objectPosition = g.stagePos || '50% 22%';
      img.src = P(c.l);
      pics.insertBefore(img, $('.stage-scrim', pics));
    }));
    cutBar = jelly($('#cut-pick'), (v) => stageCut(Number(v)));
    filterBar = jelly($('.m-filter'), (v) => {
      if (v === 'all') { filterBar.set(filterBar.by($('#view-roster').dataset.filter), { silent: true, move: false }); location.hash = '#all'; return; }
      $('#view-roster').dataset.filter = v; fitAll();
      const top = $('.r-main').getBoundingClientRect().top + scrollY - 70;
      if (scrollY > top) scrollTo({ top, behavior: 'auto' });
    });
    $('#teams').addEventListener('click', (e) => { const b = e.target.closest('.team'); if (b) showTeam(b.dataset.team); });
    const besBar = jelly($('.bes-pick'), (v, b) => {
      state.besType = v; save();
      $$('.bes-dl').forEach((p) => { p.hidden = p.id !== b.getAttribute('aria-controls'); });
    });
    const bb = besBar.by(state.besType);
    if (bb) besBar.set(bb, { move: false });
    showTeam(groupOf(state.team) ? state.team : D.groups[0].id, true);
    // 레일: 화면에 지금 보이는 구역 표시
    let railLock = 0;
    const spy = [['idol', 'idol'], ['character', 'character'], ['bespoke', 'bespoke'], ['guide', 'guide']];
    let ticking = false;
    const onScroll = () => {
      if (ticking) return; ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        if (document.body.dataset.view !== 'roster' || Date.now() < railLock) return;
        let now = 'idol';
        for (const [id, k] of spy) { const el = document.getElementById(id); if (el && el.offsetParent && el.getBoundingClientRect().top <= 160) now = k; }
        if (innerHeight + scrollY >= document.documentElement.scrollHeight - 4) now = 'guide';
        markRail(now);
      });
    };
    addEventListener('scroll', onScroll, { passive: true });
    $$('.rail [data-rail]').forEach((b) => b.addEventListener('click', () => {
      if (b.dataset.team) showTeam(b.dataset.team);
      railLock = Date.now() + 1000; markRail(b.dataset.rail);
      const el = document.getElementById(b.dataset.target || 'idol');
      if (el) el.scrollIntoView({ behavior: smooth, block: 'start' });
    }));
    markRail('idol');
  }
  let railNow = 'idol';
  function markRail(k) {
    railNow = k || railNow;
    $$('.rail [data-rail]').forEach((b) => {
      const on = b.dataset.rail === railNow && (!b.dataset.team || b.dataset.team === state.team);
      if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
    });
  }
  function stageCut(i) {
    cutNow = i;
    $$('.stage-ph').forEach((p) => p.classList.toggle('on', p.dataset.g === state.team && Number(p.dataset.i) === i));
  }
  function showTeam(id, first) {
    const g = groupOf(id); if (!g) return;
    state.team = id; save();
    $$('#teams .team').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.team === id)));
    cutBar.set(cutBar.by('0'), { silent: true, move: !first });
    stageCut(0);
    const noct = id === 'NOCTIN' ? ' noctin' : '';
    $('#stage-cap').innerHTML = `<div class="cap-id">
        <img class="cap-logo${noct}" src="${E(P(g.logo))}" alt="${E(g.name)}">
        <p class="cap-word">${E(g.name)}</p>
        <p class="cap-kind">${E(g.nameKo)} / ${E(g.kind)}</p>
        <p class="cap-line">${E(noDot(g.line))}</p>
      </div>
      <div class="cap-acts">
        <button type="button" class="cap-btn" data-act="team-add">팀 4명 한 번에 담기</button>
        <button type="button" class="cap-btn" data-act="team-inq">이 팀으로 문의 <span aria-hidden="true">→</span></button>
      </div>`;
    $('#team-grid').innerHTML = teamMembers(g).map((m) => pfHTML(m)).join('');
    $('#team-concept').innerHTML = `<div><p class="k">CONCEPT<span>콘셉트 방향</span></p><p>${E(noDot(g.why))}</p></div><div><p class="k">STYLING<span>무대 스타일</span></p><p>${E(noDot(g.look))}</p></div>`;
    syncPkg(); markRail();
  }

  /* ═════════ 브리프 찾기 ═════════ */
  function briefRun() {
    const q = String(state.q || '').trim();
    if (!q) return { q, recs: [], words: '' };
    const brief = { product: q, industry: '', moods: [] };
    const recs = L.recommend(D.models, brief, TAX, D.models.length);
    const rb = L.readBrief(brief, TAX);
    const ws = [...rb.inds.values(), ...rb.moods.values()].flatMap((v) => v.words);
    rb.subWords.forEach((list) => list.forEach((w) => ws.push(w.word)));
    const words = [...new Set(ws)].join(', ') || q;
    return { q, recs, words };
  }
  const briefMsg = (b) => (!b.q ? '' : b.recs.length ? `「${b.words}」 분위기에 어울리는 ${b.recs.length}명을 먼저 정렬했습니다.` : '입력하신 내용과 정확히 겹치는 아티스트가 없습니다. 브랜드 맞춤 제작으로 새 얼굴을 설계할 수 있습니다.');
  const reasonText = (r) => noDot(String(r.text).replace(/ 광고에 어울려요$/, ' 광고').replace(/ 인상이에요$/, ' 인상').replace(/ 콘셉트예요$/, ' 콘셉트'));
  function briefSync() {
    const b = briefRun();
    $('#brief-res').textContent = briefMsg(b);
    $$('.chip').forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.chip === b.q)));
    return b;
  }
  let briefT = 0;
  function briefGo(now) {
    clearTimeout(briefT);
    briefT = setTimeout(() => {
      save(); briefSync();
      if (state.q.trim()) {
        if (document.body.dataset.view !== 'all') location.hash = '#all'; else renderAll();
      } else if (document.body.dataset.view === 'all') renderAll();
    }, now ? 0 : 180);
  }
  function openBrief(open) {
    const el = $('#brief'), t = $('#find-toggle');
    el.classList.toggle('open', open);
    if (open) el.removeAttribute('inert'); else el.setAttribute('inert', '');
    t.setAttribute('aria-expanded', String(open));
    if (open) setTimeout(() => $('#brief-q').focus({ preventScroll: true }), still ? 0 : 120);
    else if (el.contains(document.activeElement)) t.focus({ preventScroll: true });
  }

  /* ═════════ 뷰 B: 전체 아티스트 ═════════ */
  function renderAll() {
    const v = $('#view-all');
    const girls = D.models.filter((m) => m.gender === '여').length, boys = D.models.filter((m) => m.gender === '남').length;
    const F = [['all', `전체 <span class="num">${D.models.length}</span>`], ['girl', `걸그룹 <span class="num">${girls}</span>`], ['boy', `보이그룹 <span class="num">${boys}</span>`], ...D.groups.map((g) => [g.id, `<span class="lat">${E(g.name)}</span>`])];
    const f = F.some(([k]) => k === state.allF) ? state.allF : 'all';
    const list = D.models.filter((m) => f === 'all' || (f === 'girl' ? m.gender === '여' : f === 'boy' ? m.gender === '남' : m.group === f));
    const b = briefRun();
    const recOf = new Map(b.recs.map((r) => [r.model.code, r]));
    const order = b.q ? [...list.filter((m) => recOf.has(m.code)).sort((x, y) => b.recs.indexOf(recOf.get(x.code)) - b.recs.indexOf(recOf.get(y.code))), ...list.filter((m) => !recOf.has(m.code))] : list;
    v.innerHTML = `<div class="v-head"><div class="sec-head"><p class="sec-k">ALL ARTISTS</p><h1 class="sec-h">전체 아티스트</h1></div>${bar(f, F, { role: 'all-f', label: '전체 아티스트' })}</div>
      ${b.q ? `<p class="v-note" aria-live="polite">${E(briefMsg(b))}</p>` : ''}
      <ul class="grid g4">${order.map((m) => { const r = recOf.get(m.code); return pfHTML(m, { group: true, dim: b.q && !r, why: r ? r.reasons.map(reasonText).join(' / ') : '' }); }).join('')}</ul>`;
    jelly($('[data-role="all-f"]', v), (val) => { state.allF = val; save(); renderAll(); });
  }

  /* ═════════ 뷰 C: 아티스트 상세 북 ═════════ */
  const vw = { code: '', tab: 'photo', i: 0, mode: 'one', lu: 'team' };
  const shotsOf = (m, tab) => (tab === 'digital' ? DIGI_KEYS : PHOTO_KEYS).filter((k) => m.shots[k]).map((k) => Object.assign({ key: k }, m.shots[k]));
  function specHTML(m, g) {
    const col = (label) => (m.colors || []).find((c) => c.label === label);
    const sw = (label) => { const c = col(label); return c ? `<span class="sw"><i style="background:${E(c.hex)}"></i><span class="num">${E(String(c.hex).toUpperCase())}</span></span>` : ''; };
    const topShort = String(m.sizes.top || '').split(' ')[0];
    const rows = [
      ['소속', `<span class="lat">${E(g.name)}</span> ${E(g.nameKo)}`],
      ['포지션', E(m.positionClean)],
      ['체형', E(noDot(m.build))],
      ['하의 / 신발', `${E(m.sizes.bottom)} / ${E(m.sizes.shoe)}mm`],
    ];
    return `<dl class="spec-hero">
        <div><dt>키</dt><dd>${E(m.height)}<small>cm</small></dd></div>
        <div><dt>등신</dt><dd>${E(m.body && m.body.heads)}</dd></div>
        <div><dt>상의</dt><dd>${E(topShort)}</dd></div>
      </dl>
      <dl class="spec">${rows.map(([k, val]) => `<div><dt>${k}</dt><dd>${val}</dd></div>`).join('')}</dl>
      <dl class="spec-tones">
        <div><dt>피부 톤</dt><dd>${sw('피부')}</dd></div>
        <div><dt>헤어</dt><dd>${sw('머리')}</dd></div>
        <div><dt>입술</dt><dd>${sw('입술')}</dd></div>
      </dl>
      <div class="spec-blk"><h3>어울리는 협업</h3><ul>${(m.fitsClean || []).map((x) => `<li>${E(noDot(x))}</li>`).join('')}</ul></div>
      ${m.direction && m.direction.fit ? `<div class="spec-blk"><h3>연출 포인트</h3><ul>${m.direction.fit.map((x) => `<li>${E(noDot(x))}</li>`).join('')}</ul></div>` : ''}
      <p class="spec-code">모델 번호 <span class="num">${E(m.code)}</span></p>`;
  }
  function renderModel(code) {
    const m = byCode(code), g = groupOf(m.group), v = $('#view-model');
    if (vw.code !== code) Object.assign(vw, { code, tab: 'photo', i: 0, mode: 'one', lu: 'team' });
    const on = inPkg(code);
    const nP = shotsOf(m, 'photo').length, nD = shotsOf(m, 'digital').length;
    const tabs = [['photo', `화보<span class="num">${nP}</span>`], ['digital', `표정과 각도<span class="num">${nD}</span>`], ['hair', `헤어 시안<span class="num">${m.hair.length}</span>`], ['height', '키 비교']];
    v.innerHTML = `<div class="mb-bar"><a class="mb-back" href="#roster" data-team="${E(g.id)}">← ${E(g.name)} 전체 보기</a>
        <div class="mb-acts"><button type="button" class="btn line mb-toggle${on ? ' on' : ''}" data-act="toggle" data-code="${E(code)}" aria-pressed="${on}">${on ? '후보에 담김' : '후보에 담기'}</button><button type="button" class="btn ink" data-act="artist-inq" data-code="${E(code)}">이 모델로 문의 <span aria-hidden="true">→</span></button></div></div>
      <header class="mb-head"><div class="mb-id"><div class="mb-title-row"><h1 class="mb-name">${E(m.name)}</h1><span class="mb-en">${E(m.nameEn)}</span></div><p class="mb-tag">${E(noDot(m.tagline))}</p></div>
        <div class="mb-tabs seg-bar" role="tablist" aria-label="${E(m.name)}"><span class="seg-ind" aria-hidden="true"></span>${tabs.map(([k, html]) => `<button type="button" role="tab" id="mbt-${k}" data-v="${k}" aria-controls="mb-panel" aria-selected="${vw.tab === k}" tabindex="${vw.tab === k ? 0 : -1}">${html}</button>`).join('')}</div></header>
      <div id="mb-panel" role="tabpanel" aria-labelledby="mbt-${vw.tab}"></div>`;
    jelly($('.mb-tabs', v), (k) => { vw.tab = k; vw.i = 0; renderPanel(); });
    renderPanel();
  }
  function renderPanel() {
    const m = byCode(vw.code), g = groupOf(m.group), el = $('#mb-panel');
    el.setAttribute('aria-labelledby', 'mbt-' + vw.tab);
    if (vw.tab === 'photo' || vw.tab === 'digital') {
      el.innerHTML = `<div class="mb-split"><aside>${specHTML(m, g)}</aside><div class="vw" id="vw"></div></div>`;
      renderViewer();
    } else if (vw.tab === 'hair') {
      const s = selOf(m.code);
      el.innerHTML = `<h2 class="hair-h">헤어 시안 선택</h2><p class="hair-p">원하는 헤어를 선택해 두면 컴프 카드와 문의 글에 함께 반영됩니다.</p>
        <div class="hair-grid">${m.hair.map((h, i) => { const sh = m.shots['hair-' + (i + 1)] || m.hero; return `<button type="button" class="hair-opt" data-act="hair" data-i="${i}" aria-pressed="${Number(s.hair) === i}"><span class="ph"><img src="${E(P(sh.s))}" alt="" loading="lazy"></span><span><span class="num">${pad2(i + 1)}</span>${E(noDot(h.label))}</span></button>`; }).join('')}</div>
        <div class="hair-more"><div><label class="field-lab" for="memo">연출 메모 (선택)</label><textarea id="memo" rows="4" placeholder="예: 2번 헤어에서 앞머리를 조금 더 가볍게">${E(s.memo)}</textarea></div>
        <div class="voice"><p class="field-lab">목소리 연출</p><p>목소리는 캠페인 장면과 언어에 맞춰 연기로 제작하며 시안 단계에서 직접 확인하실 수 있습니다.</p></div></div>`;
      $('#memo', el).addEventListener('input', (e) => { selOf(m.code).memo = e.target.value; save(); });
    } else {
      const list = vw.lu === 'all' ? D.models : teamMembers(g);
      el.innerHTML = `<div class="lu-head"><div><h2 class="lu-h">실측 키 비교</h2><p class="lu-p">정수리부터 신발 바닥까지 같은 눈금으로 정렬한 실측 비율입니다. 아티스트를 누르면 상세 북으로 이동합니다.</p></div>
        ${bar(vw.lu, [['team', '같은 팀 4명'], ['all', '전체 아티스트 16명']], { role: 'mb-lu', label: '실측 키 비교' })}</div>
        <div id="mb-lu">${lineupHTML(list, { current: m.code, maxH: 350, minK: vw.lu === 'all' ? 1 : 0 })}</div>`;
      jelly($('[data-role="mb-lu"]', el), (k) => { vw.lu = k; renderPanel(); });
      watchLineups(el);
    }
  }
  function renderViewer() {
    const m = byCode(vw.code), list = shotsOf(m, vw.tab), el = $('#vw');
    if (!el || !list.length) return;
    vw.i = Math.max(0, Math.min(vw.i, list.length - 1));
    const s = list[vw.i];
    const nextIdx = list.length > 1 ? (vw.i + 1) % list.length : -1;
    const s2 = nextIdx >= 0 ? list[nextIdx] : null;
    if (vw.mode === 'grid') {
      el.innerHTML = `<div class="vw-ctl" style="margin:0 0 18px;border:0;padding:0"><p class="vw-label"><span class="num">${pad2(list.length)}</span>장</p><button type="button" class="btn line sm" data-act="vw-mode">화보 펼침 보기</button></div>
        <div class="vw-grid">${list.map((x, i) => `<button type="button" data-act="vw-pick" data-i="${i}"><span class="ph"><img src="${E(P(x.s))}" alt="${E(m.name)} ${E(noDot(x.label))}" loading="lazy"></span><span><span class="lat">${E(x.en)}</span>${E(noDot(x.label))}</span></button>`).join('')}</div>`;
      return;
    }
    el.innerHTML = `<div class="vw-spread${s2 ? '' : ' single'}">
        <button type="button" class="vw-frame" data-act="vw-open" data-i="${vw.i}" aria-label="${E(m.name)} ${E(noDot(s.label))} 크게 보기">
          <img id="vw-img" src="${E(P(s.l))}" alt="${E(m.name)} ${E(noDot(s.label))}">
        </button>
        ${s2 ? `<button type="button" class="vw-frame" data-act="vw-open" data-i="${nextIdx}" aria-label="${E(m.name)} ${E(noDot(s2.label))} 크게 보기">
          <img id="vw-img-2" src="${E(P(s2.l))}" alt="${E(m.name)} ${E(noDot(s2.label))}">
        </button>` : ''}
      </div>
      <div class="vw-ctl"><p class="vw-label" id="vw-label"><span class="sp1">${E(noDot(s.label))}</span>${s2 ? `<span class="sp2"> / ${E(noDot(s2.label))}</span>` : ''}</p>
        <div class="vw-nav"><button type="button" class="vw-arrow" data-act="vw-prev" aria-label="이전">←</button><span class="vw-count num" id="vw-count" aria-live="polite">${pad2(vw.i + 1)} / ${pad2(list.length)}</span><button type="button" class="vw-arrow" data-act="vw-next" aria-label="다음">→</button></div>
        <button type="button" class="btn line sm" data-act="vw-open">원본 보기</button><button type="button" class="btn line sm" data-act="vw-mode">한눈에 보기</button></div>
      <div class="vw-strip" id="vw-strip">${list.map((x, i) => `<button type="button" data-act="vw-go" data-i="${i}" aria-label="${E(noDot(x.label))}" aria-current="${i === vw.i}"><img src="${E(P(x.s))}" alt="" loading="lazy"></button>`).join('')}</div>`;
    list.forEach((x) => { const i = new Image(); i.src = P(x.l); });
  }
  function vwGo(i) {
    const m = byCode(vw.code), list = shotsOf(m, vw.tab), img = $('#vw-img');
    if (!list.length) return;
    vw.i = (i + list.length) % list.length;
    if (!img) { renderViewer(); return; }
    const s = list[vw.i], nextIdx = list.length > 1 ? (vw.i + 1) % list.length : -1, s2 = nextIdx >= 0 ? list[nextIdx] : null;
    const img2 = $('#vw-img-2');
    $('#vw-label').innerHTML = `<span class="sp1">${E(noDot(s.label))}</span>${s2 ? `<span class="sp2"> / ${E(noDot(s2.label))}</span>` : ''}`;
    $('#vw-count').textContent = `${pad2(vw.i + 1)} / ${pad2(list.length)}`;
    const f1 = img.closest('.vw-frame'), f2 = img2 && img2.closest('.vw-frame');
    if (f1) f1.dataset.i = String(vw.i);
    if (f2 && s2) f2.dataset.i = String(nextIdx);
    $$('#vw-strip button').forEach((b, j) => { b.setAttribute('aria-current', String(j === vw.i)); if (j === vw.i) b.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: smooth }); });
    const swap = () => {
      img.src = P(s.l); img.alt = `${m.name} ${noDot(s.label)}`;
      if (img2 && s2) { img2.src = P(s2.l); img2.alt = `${m.name} ${noDot(s2.label)}`; }
      requestAnimationFrame(() => { img.classList.remove('fade'); if (img2) img2.classList.remove('fade'); });
    };
    if (still) { swap(); return; }
    img.classList.add('fade'); if (img2) img2.classList.add('fade');
    setTimeout(swap, 100);
  }

  /* ═════════ 뷰 D: 전체 실측 키 비교 ═════════ */
  function renderLineup() {
    const v = $('#view-lineup');
    const F = [['all', `전체 <span class="num">${D.models.length}</span>`], ...D.groups.map((g) => [g.id, `<span class="lat">${E(g.name)}</span>`])];
    const f = F.some(([k]) => k === state.luF) ? state.luF : 'all';
    const list = f === 'all' ? D.models : D.models.filter((m) => m.group === f);
    v.innerHTML = `<div class="lu-head"><div class="sec-head" style="margin:0"><p class="sec-k">ARCHIVE</p><h1 class="sec-h">실측 키 비교</h1><p class="lu-p">정수리부터 신발 바닥까지 같은 눈금으로 정렬한 실측 비율입니다. 아티스트를 누르면 상세 북으로 이동합니다.</p></div>
      ${bar(f, F, { role: 'lu-f', label: '실측 키 비교' })}</div>
      ${lineupHTML(list, { maxH: 440, minK: f === 'all' ? 1 : 0 })}`;
    jelly($('[data-role="lu-f"]', v), (k) => { state.luF = k; save(); renderLineup(); });
    watchLineups(v);
  }

  /* ═════════ 뷰 E: 쇼트리스트 ═════════ */
  let shared = null, sharedCode = '', sharedLead = '';
  function readShare(s) {
    return String(s || '').split('~').map((t) => { const [code, h] = t.split('.'); const m = byCode(code); return m && { code, hair: Math.max(0, Math.min(Number(h) || 0, m.hair.length - 1)), memo: '' }; }).filter(Boolean)
      .filter((x, i, a) => a.findIndex((y) => y.code === x.code) === i);
  }
  const itemsNow = () => shared || myItems();
  const leadNow = () => { const items = itemsNow(), l = shared ? sharedLead : state.lead; return items.some((x) => x.code === l) ? l : ''; };
  const hairLabel = (m, x) => `${pad2(x.hair + 1)} ${noDot((m.hair[x.hair] || m.hair[0]).label)}`;
  function ccHTML(x) {
    const m = byCode(x.code), g = groupOf(m.group);
    const main = m.shots['hair-' + (x.hair + 1)] || m.hero;
    const side = [m.shots['exp-smile'] || m.shots['look-1'], m.shots.fullbody || m.shots['look-2']].filter(Boolean);
    const col = (label) => (m.colors || []).find((c) => c.label === label);
    const sw = (label) => { const c = col(label); return c ? `<span class="sw"><i style="background:${E(c.hex)}"></i><span class="num">${E(String(c.hex).toUpperCase())}</span></span>` : ''; };
    const cells = [['소속', `<span class="lat">${E(g.name)}</span>`], ['포지션', E(m.positionClean)], ['키', `<span class="num">${E(m.height)}cm</span>`], ['등신', `<span class="num">${E(m.body.heads)}</span>`],
      ['상의', mono(m.sizes.top)], ['하의', mono(m.sizes.bottom)], ['신발', mono(m.sizes.shoe)], ['피부', sw('피부')], ['헤어', sw('머리')], ['입술', sw('입술')], ['체형', E(noDot(m.build))]];
    return `<article class="cc" data-code="${E(m.code)}">
      <div class="cc-photos"><img src="${E(P(main.l))}" alt="${E(m.name)} ${E(noDot(main.label))}" loading="lazy">${side.map((s) => `<img src="${E(P(s.s))}" alt="" loading="lazy">`).join('')}</div>
      <div class="cc-body">
        <div class="cc-top"><h2 class="cc-name">${E(m.name)}</h2><span class="cc-en">${E(m.nameEn)}</span><span class="num">${E(m.code)}</span></div>
        <p class="cc-line">${E(noDot(m.tagline))}</p>
        <dl class="cc-spec">${cells.map(([k, val]) => `<div><dt>${k}</dt><dd>${val}</dd></div>`).join('')}</dl>
        <dl class="cc-pick"><div><dt>헤어 시안</dt><dd>${E(hairLabel(m, x))}</dd></div><div><dt>어울리는 협업</dt><dd>${E((m.fitsClean || []).slice(0, 3).join(', '))}</dd></div>${x.memo ? `<div><dt>연출 메모</dt><dd>${E(x.memo)}</dd></div>` : ''}</dl>
        <div class="cc-acts"><a class="btn line sm" href="#m-${E(m.code)}">상세 북</a><button type="button" class="btn line sm" data-act="save-card" data-code="${E(m.code)}">PNG 저장</button>${shared ? '' : `<button type="button" class="btn line sm" data-act="remove" data-code="${E(m.code)}">빼기</button>`}</div>
      </div>
    </article>`;
  }
  function compareHTML(items) {
    const ms = items.map((x) => byCode(x.code)), n = ms.length;
    const key = CMP_KEYS.includes(state.cmpShot) ? state.cmpShot : 'hero';
    const cuts = CMP_KEYS.filter((k) => ms.some((m) => m.shots[k])).map((k) => [k, E(CMP_KO[k] || k)]);
    const rows = [['키', (m) => `<span class="num">${E(m.height)}cm</span>`], ['등신', (m) => `<span class="num">${E(m.body.heads)}</span>`], ['체형', (m) => E(noDot(m.build))], ['상의', (m) => mono(m.sizes.top)], ['하의', (m) => mono(m.sizes.bottom)], ['신발', (m) => mono(m.sizes.shoe)], ['포지션', (m) => E(m.positionClean)]];
    return `<div class="cmp-pick"><span class="lab">같은 컷으로 비교</span>${bar(key, cuts, { role: 'cmp-shot', label: '같은 컷으로 비교' })}</div>
      <div class="cmp-scroll"><div class="cmp-in" style="--n:${n}">
        <div class="cmp-row">${ms.map((m) => { const s = m.shots[key] || m.hero; return `<div><a class="cmp-ph" href="#m-${E(m.code)}" style="display:block"><img src="${E(P(s.s))}" alt="${E(m.name)} ${E(noDot(s.label))}" loading="lazy"></a><p class="cmp-name"><b>${E(m.name)}</b><span class="num">${E(m.code)}</span></p></div>`; }).join('')}</div>
        <div class="cmp-lu">${lineupHTML(ms, { cols: true, maxH: 360 })}</div>
        <div class="cmp-spec">${rows.map(([k, f]) => `<div class="row" style="--n:${n}"><span>${k}</span>${ms.map((m) => `<span>${f(m)}</span>`).join('')}</div>`).join('')}</div>
      </div></div>`;
  }
  function renderPkg(opt = {}) {
    const v = $('#view-pkg');
    shared = opt.share ? readShare(opt.share) : null;
    if (shared && !shared.length) shared = null;
    if (shared && sharedCode !== opt.share) { sharedCode = opt.share; sharedLead = ''; }
    const items = itemsNow(), n = items.length;
    const inqHref = shared ? `#p-${sharedCode}-inq` : '#pkg-inq';
    let body = '';
    if (!n) {
      body = `<section class="pk-head"><div><h1 class="pk-h">담은 모델<span class="num">0</span></h1><p class="pk-sub">선택한 아티스트를 한 장짜리 컴프 카드로 저장하거나 나란히 비교하고, 정리된 문의 글로 바로 전달할 수 있습니다.</p></div></section>
        <section class="empty"><h2>아직 담은 아티스트가 없습니다</h2><p>아티스트 목록이나 상세 북에서 담기를 누르면 이곳에서 컴프 카드 저장, 나란히 비교, 문의 글 작성을 한 번에 진행할 수 있습니다.</p>
          <div class="pk-acts"><a class="btn line" href="#roster">아티스트 둘러보기 <span aria-hidden="true">→</span></a><a class="btn line" href="#bespoke">브랜드 맞춤 제작 보기 <span aria-hidden="true">→</span></a></div></section>`;
    } else {
      const mode = state.pkgMode === 'compare' && n > 1 ? 'compare' : 'cards';
      body = `<section class="pk-head"><div><h1 class="pk-h">담은 모델<span class="num">${n}</span></h1>
          <p class="pk-sub">${shared ? '공유받은 아티스트 조합입니다. 내 목록으로 가져와 수정하거나 이대로 문의할 수 있습니다.' : '선택한 아티스트를 한 장짜리 컴프 카드로 저장하거나 나란히 비교하고, 정리된 문의 글로 바로 전달할 수 있습니다.'}</p></div>
        <div class="pk-acts">${shared ? '<button type="button" class="btn line" data-act="take-share">내 목록으로 가져오기</button>' : ''}<button type="button" class="btn line" data-act="save-sheet">한 장으로 저장</button><button type="button" class="btn line" data-act="share-link">공유 링크 복사</button><a class="btn line" href="${E(inqHref)}" data-inq="artist">문의 글로 이동 <span aria-hidden="true">→</span></a></div></section>
        <div class="pk-mode">${bar(mode, [['cards', '컴프 카드'], ['compare', '나란히 비교', n < 2]], { role: 'pk-mode', label: '담은 모델' })}</div>
        <div id="pk-body">${mode === 'compare' ? compareHTML(items) : items.map(ccHTML).join('')}</div>`;
    }
    v.innerHTML = body + inqHTML(items);
    const pm = $('[data-role="pk-mode"]', v);
    if (pm) jelly(pm, (k) => { state.pkgMode = k; save(); renderPkg(opt); });
    wireCompare(items);
    watchLineups(v);
    wireInq();
  }
  function wireCompare(items) {
    const cs = $('[data-role="cmp-shot"]');
    if (cs) jelly(cs, (k) => { state.cmpShot = k; save(); const pb = $('#pk-body'); pb.innerHTML = compareHTML(items); wireCompare(items); watchLineups(pb); });
  }
  function inqHTML(items) {
    const mode = state.inqMode, lead = leadNow();
    const leadBlock = mode === 'artist' && items.length ? `<div class="lead"><p class="lead-k" id="lead-k">우선 진행할 아티스트</p><div class="lead-list" role="group" aria-labelledby="lead-k">
        ${items.map((x) => { const m = byCode(x.code); return `<button type="button" class="lead-opt" data-act="lead" data-code="${E(m.code)}" aria-pressed="${lead === m.code}"><span class="ph"><img src="${E(P(m.hero.s))}" alt="" loading="lazy"></span><span>${E(m.name)}</span></button>`; }).join('')}
        <button type="button" class="lead-opt none" data-act="lead" data-code="" aria-pressed="${!lead}"><span class="ph"></span><span>상담에서 결정</span></button></div></div>` : '';
    return `<section class="inq" id="inq" aria-labelledby="inq-h"><div><h2 class="inq-h" id="inq-h">캐스팅 문의</h2>
        <p class="inq-p">담은 아티스트와 선택한 헤어, 메모를 바탕으로 문의 글을 자동으로 정리했습니다. 아래 양식이나 이메일로 보내 주시면 같은 조합으로 제작을 준비합니다.</p>${leadBlock}</div>
      <div><textarea id="inq-text" rows="12" readonly aria-labelledby="inq-h"></textarea>
        <div class="inq-acts"><a class="btn ink" id="inq-form" href="${E(CONTACT.form)}" target="_blank" rel="noopener" data-act="send-form">문의 양식으로 보내기 <span aria-hidden="true">↗</span></a><a class="btn line" id="inq-mail" href="mailto:${CONTACT.email}" data-act="send-mail">이메일로 보내기</a><button type="button" class="btn line" data-act="copy-inq">문의 글 복사</button></div>
        <p class="inq-note">문의 양식은 아래 글이 채워진 채 새 창으로 열립니다. 이메일은 hello@synk.im으로 연결됩니다.</p></div></section>`;
  }
  const HELLO = '안녕하세요. SYNK PULSE 캐스팅북을 보고 문의합니다.';
  function inquiryText() {
    const items = itemsNow();
    if (state.inqMode === 'mongle') return [HELLO, '[몽글 협업 문의]\n캐릭터: 몽글 MONGLE', '상담에서 함께 정하고 싶은 것: 협업 분야와 사용 매체, 기간, 제작 수량'].join('\n\n');
    if (state.inqMode === 'bespoke') return [HELLO, `[브랜드 맞춤 전속 제작]\n유형: ${BES_TYPES.includes(state.besType) ? state.besType : BES_TYPES[0]}`, '상담에서 함께 정하고 싶은 것: 브랜드 분위기와 매체, 원하는 인상, 사용 기간'].join('\n\n');
    const q = String(state.q || '').trim();
    const brief = { product: q, industry: '', moods: [], touched: !!q };
    if (!items.length) return [HELLO, ...(q ? [`[광고 내용]\n제품, 서비스: ${q}`] : []), '상담에서 함께 정하고 싶은 것: 사용 매체와 기간, 업종 전속 여부, 사진, 영상 수량'].join('\n\n');
    return L.inquiryText({ picks: items, models: D.models, brief, compare: [], taxonomy: TAX, format: 'kmong', lead: leadNow() });
  }
  function subjectOf() {
    if (state.inqMode === 'mongle') return '[SYNK PULSE] 몽글 협업 문의';
    if (state.inqMode === 'bespoke') return '[SYNK PULSE] 브랜드 맞춤 전속 제작 문의';
    const items = itemsNow(), first = byCode(leadNow() || (items[0] && items[0].code));
    return first ? `[SYNK PULSE] 캐스팅 문의 ${first.name}${items.length > 1 ? ` 외 ${items.length - 1}명` : ''}` : '[SYNK PULSE] 캐스팅 문의';
  }
  function wireInq() {
    const ta = $('#inq-text'); if (!ta) return;
    const text = inquiryText();
    ta.value = text;
    const fa = $('#inq-form'), ma = $('#inq-mail');
    const f = formUrl(text), mu = mailUrl(subjectOf(), text);
    fa.href = f; fa.dataset.full = f.includes(`&${CONTACT.text}=`) ? '1' : '';
    ma.href = mu; ma.dataset.full = mu.includes('&body=') ? '1' : '';
  }

  /* ═════════ 그림판: 컴프 카드 · 한 장 시트 PNG ═════════ */
  const F_SANS = "'SYNK Sans','SUIT',system-ui,sans-serif", F_SERIF = "'SYNK Serif','Noto Serif KR',serif", F_LAT = "'SYNK Latin','SYNK Sans',sans-serif", F_MONO = "'DM Mono',ui-monospace,monospace";
  function loadImg(src) { return new Promise((ok) => { const i = new Image(); i.decoding = 'async'; i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; }); }
  const fontsReady = () => (document.fonts ? Promise.all([`300 40px ${F_SERIF}`, `500 20px ${F_SANS}`, `600 20px ${F_SANS}`, `600 20px ${F_LAT}`, `400 20px ${F_MONO}`].map((f) => document.fonts.load(f, '가A1').catch(() => {}))) : Promise.resolve());
  function cover(ctx, img, x, y, w, h, fy = 0.2) {
    ctx.fillStyle = '#F4F4F1'; ctx.fillRect(x, y, w, h);
    if (!img) return;
    const r = Math.max(w / img.width, h / img.height), sw = w / r, sh = h / r;
    ctx.drawImage(img, (img.width - sw) / 2, Math.max(0, (img.height - sh) * fy), sw, sh, x, y, w, h);
  }
  function txt(ctx, s, x, y, font, color = '#0F0F0F', maxW = 0, align = 'left') {
    ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'alphabetic';
    let t = String(s);
    if (maxW) while (t.length > 1 && ctx.measureText(t).width > maxW) t = t.slice(0, -2) + '…';
    ctx.fillText(t, x, y); ctx.textAlign = 'left';
    return ctx.measureText(t).width;
  }
  function wrap(ctx, s, x, y, font, maxW, lh, color = '#454540', maxLines = 2) {
    ctx.font = font;
    const words = String(s).split(' '); let line = '', n = 0;
    for (const w of words) {
      const t = line ? line + ' ' + w : w;
      if (ctx.measureText(t).width > maxW && line) { txt(ctx, line, x, y + n * lh, font, color); line = w; n++; if (n >= maxLines) return n; } else line = t;
    }
    if (line) { txt(ctx, line, x, y + n * lh, font, color, maxW); n++; }
    return n;
  }
  const line = (ctx, x, y, w, h = 1, c = '#E4E4DF') => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };
  async function drawCard(x) {
    const m = byCode(x.code), g = groupOf(m.group), W = 1800, H = 1200, PD = 64;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, W, H);
    const main = m.shots['hair-' + (x.hair + 1)] || m.hero;
    const sides = [m.shots['exp-smile'] || m.shots['look-1'], m.shots.fullbody || m.shots['look-2']].filter(Boolean);
    const [big, ...rest] = await Promise.all([loadImg(P(main.l)), ...sides.map((s) => loadImg(P(s.l)))]);
    await fontsReady();
    const bigW = 760, smW = 360, ph = H - PD * 2;
    cover(ctx, big, PD, PD, bigW, ph);
    rest.forEach((img, i) => cover(ctx, img, PD + bigW + 12, PD + i * ((ph - 12) / 2 + 12), smW, (ph - 12) / 2, i === 1 ? 0.1 : 0.2));
    const X = PD + bigW + 12 + smW + 56, R = W - PD, TW = R - X;
    txt(ctx, 'SYNK PULSE', X, PD + 18, `600 17px ${F_LAT}`, '#76766E');
    txt(ctx, m.code, R, PD + 18, `400 17px ${F_MONO}`, '#76766E', 0, 'right');
    txt(ctx, m.name, X - 2, PD + 128, `300 92px ${F_SERIF}`, '#0F0F0F', TW);
    txt(ctx, m.nameEn, X, PD + 172, `600 19px ${F_LAT}`, '#454540');
    let y = PD + 214;
    y += 30 * wrap(ctx, noDot(m.tagline), X, y, `500 21px ${F_SANS}`, TW, 30, '#454540', 2);
    y += 10; line(ctx, X, y, TW, 1, '#1C1C1A');
    const col = (label) => ((m.colors || []).find((cc) => cc.label === label) || {}).hex;
    const cells = [['소속', g.name], ['키', `${m.height}cm`], ['등신', String(m.body.heads)], ['상의', m.sizes.top], ['하의', m.sizes.bottom], ['신발', m.sizes.shoe], ['피부', col('피부')], ['헤어', col('머리')], ['입술', col('입술')]];
    const cw = TW / 3;
    cells.forEach(([k, val], i) => {
      const cx = X + (i % 3) * cw, cy = y + Math.floor(i / 3) * 84;
      txt(ctx, k, cx, cy + 34, `500 16px ${F_SANS}`, '#76766E');
      let vx = cx;
      if (['피부', '헤어', '입술'].includes(k) && val) { ctx.fillStyle = val; ctx.beginPath(); ctx.arc(vx + 9, cy + 62, 9, 0, Math.PI * 2); ctx.fill(); vx += 26; }
      txt(ctx, val || '', vx, cy + 70, hasKo(val) ? `600 21px ${F_SANS}` : `400 21px ${F_MONO}`, '#0F0F0F', cw - 30);
      if (i % 3 === 2) line(ctx, X, cy + 84, TW);
    });
    y += 3 * 84 + 44;
    const rows = [['포지션', m.positionClean], ['체형', noDot(m.build)], ['헤어 시안', hairLabel(m, x)], ['어울리는 협업', (m.fitsClean || []).slice(0, 3).join(', ')], x.memo && ['연출 메모', x.memo]].filter(Boolean);
    for (const [k, val] of rows) {
      if (y > H - PD - 110) break;
      txt(ctx, k, X, y, `500 16px ${F_SANS}`, '#76766E');
      const nl = wrap(ctx, val, X + 132, y, `600 19px ${F_SANS}`, TW - 132, 28, '#0F0F0F', 2);
      y += 28 * nl + 14; line(ctx, X, y - 18, TW);
      y += 12;
    }
    wrap(ctx, '이 페이지의 아티스트와 캐릭터는 모두 AI로 제작한 가상인물입니다.', X, H - PD - 10, `500 15px ${F_SANS}`, TW, 22, '#76766E', 2);
    return c;
  }
  async function drawSheet(items) {
    const n = items.length, colW = 480, gap = 24, PD = 64, W = Math.min(PD * 2 + n * colW + (n - 1) * gap, 8000);
    const imgH = colW * 4 / 3, H = PD + 70 + imgH + 64 + 34 + 24 + 3 * 42 + 70 + PD;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, W, H);
    const imgs = await Promise.all(items.map((x) => { const m = byCode(x.code); return loadImg(P((m.shots['hair-' + (x.hair + 1)] || m.hero).l)); }));
    await fontsReady();
    txt(ctx, 'SYNK PULSE  CASTING BOOK', PD, PD + 24, `600 22px ${F_LAT}`, '#0F0F0F');
    txt(ctx, pad2(n), W - PD, PD + 24, `400 22px ${F_MONO}`, '#76766E', 0, 'right');
    items.forEach((x, i) => {
      const m = byCode(x.code), X = PD + i * (colW + gap), Y = PD + 70;
      cover(ctx, imgs[i], X, Y, colW, imgH);
      let y = Y + imgH + 64;
      txt(ctx, m.name, X, y, `300 52px ${F_SERIF}`, '#0F0F0F', colW - 90);
      txt(ctx, m.code, X + colW, y, `400 18px ${F_MONO}`, '#76766E', 0, 'right');
      y += 34; txt(ctx, `${m.nameEn}  ${m.group}`, X, y, `600 16px ${F_LAT}`, '#454540', colW);
      y += 24; line(ctx, X, y, colW, 1, '#1C1C1A');
      const rows = [['키', `${m.height}cm`], ['헤어 시안', hairLabel(m, x)], ['어울리는 협업', (m.fitsClean || []).slice(0, 2).join(', ')]];
      rows.forEach(([k, val], j) => {
        const ry = y + 32 + j * 42;
        txt(ctx, k, X, ry, `500 15px ${F_SANS}`, '#76766E');
        txt(ctx, val, X + 120, ry, hasKo(val) ? `600 18px ${F_SANS}` : `400 18px ${F_MONO}`, '#0F0F0F', colW - 120);
        line(ctx, X, ry + 14, colW);
      });
    });
    txt(ctx, '이 페이지의 아티스트와 캐릭터는 모두 AI로 제작한 가상인물입니다.', PD, H - PD + 10, `500 15px ${F_SANS}`, '#76766E', W - PD * 2);
    return c;
  }
  async function exportPng(make, name) {
    toast('컴프 카드 이미지를 준비하고 있습니다.');
    try {
      const c = await make();
      const blob = await new Promise((ok) => c.toBlob(ok, 'image/png'));
      if (!blob) return;
      const url = URL.createObjectURL(blob), a = document.createElement('a');
      a.href = url; a.download = `${name}.png`; document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch { /* 그림판을 만들 수 없는 환경 */ }
  }

  /* ═════════ 라이트박스 ═════════ */
  const lb = { list: [], i: 0, title: '' };
  function openLb(list, i, title) {
    Object.assign(lb, { list, i, title });
    drawLb();
    const d = $('#lightbox');
    if (!d.open) { if (d.showModal) d.showModal(); else d.setAttribute('open', ''); }
  }
  function drawLb() {
    const s = lb.list[lb.i], d = $('#lightbox');
    d.innerHTML = `<div class="lb-top"><span class="t">${E(lb.title)} ${E(noDot(s.label))}</span><button type="button" class="vw-arrow" data-act="lb-prev" aria-label="이전">←</button><span class="vw-count num">${pad2(lb.i + 1)} / ${pad2(lb.list.length)}</span><button type="button" class="vw-arrow" data-act="lb-next" aria-label="다음">→</button><button type="button" class="btn line sm" data-act="lb-close">닫기</button></div>
      <div class="lb-body"><img src="${E(P(s.l))}" alt="${E(lb.title)} ${E(noDot(s.label))}"></div>`;
  }
  const lbStep = (k) => { lb.i = (lb.i + k + lb.list.length) % lb.list.length; drawLb(); };
  const closeLb = () => { const d = $('#lightbox'); if (d.open) { if (d.close) d.close(); else d.removeAttribute('open'); } };

  /* ═════════ 라우팅 ═════════ */
  const VIEWS = ['roster', 'all', 'model', 'lineup', 'pkg'];
  const ROSTER_ANCHORS = { idol: 'idol', character: 'character', 'next-ip': 'character', bespoke: 'bespoke', guide: '' };
  function show(view, opt = {}) {
    const prev = document.body.dataset.view;
    VIEWS.forEach((k) => { $('#view-' + k).hidden = k !== view; });
    document.body.dataset.view = view;
    const navKey = view === 'roster' && opt.anchor === 'guide' ? 'guide' : view;
    $$('.hd-nav a').forEach((a) => { if (a.dataset.nav === navKey) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    const sl = $('#sl-link'); if (view === 'pkg') sl.setAttribute('aria-current', 'page'); else sl.removeAttribute('aria-current');
    if (view === 'roster') {
      const f = opt.anchor ? ROSTER_ANCHORS[opt.anchor] : 'idol';
      if (f && filterBar) { $('#view-roster').dataset.filter = f; filterBar.set(filterBar.by(f), { silent: true, move: false }); }
      if (opt.team && groupOf(opt.team)) showTeam(opt.team);
      syncPkg();
    }
    if (view === 'all') renderAll();
    if (view === 'model') renderModel(opt.code);
    if (view === 'lineup') renderLineup();
    if (view === 'pkg') renderPkg(opt);
    fitAll();
    requestAnimationFrame(() => {
      const el = opt.anchor && document.getElementById(opt.anchor === 'inq' ? 'inq' : opt.anchor);
      if (el) { if (view === 'roster' && ROSTER_ANCHORS[opt.anchor] !== undefined) markRail(opt.anchor === 'next-ip' ? 'next' : opt.anchor); el.scrollIntoView({ behavior: prev === view ? smooth : 'auto', block: 'start' }); }
      else if (!opt.keep) scrollTo({ top: 0, behavior: 'auto' });
      if (prev !== view && !$('#brief').contains(document.activeElement)) $('#main').focus({ preventScroll: true });
    });
  }
  let nextTeam = '';
  function route() {
    const h = decodeURIComponent(location.hash.slice(1));
    const team = nextTeam; nextTeam = '';
    if (!h || h === 'roster' || h === 'main') return show('roster', { team });
    if (h in ROSTER_ANCHORS) return show('roster', { anchor: h });
    if (h === 'all' || h === 'lineup' || h === 'pkg') return show(h);
    if (h === 'pkg-inq' || h === 'inq') return show('pkg', { anchor: 'inq' });
    let m = h.match(/^m-([A-Z]\d\d)$/);
    if (m && byCode(m[1])) return show('model', { code: m[1] });
    m = h.match(/^p-(.+?)(-inq)?$/);
    if (m) return show('pkg', { share: m[1], anchor: m[2] ? 'inq' : '' });
    return show('roster');
  }
  const goInq = () => { const h = shared && document.body.dataset.view === 'pkg' ? `#p-${sharedCode}-inq` : '#pkg-inq'; if (location.hash === h) route(); else location.hash = h; };

  /* ═════════ 이벤트 ═════════ */
  function bind() {
    $('#find-toggle').addEventListener('click', () => openBrief(!$('#brief').classList.contains('open')));
    $('#intro-find')?.addEventListener('click', () => openBrief(true));
    $('#brief-close').addEventListener('click', () => openBrief(false));
    $('#brief-clear').addEventListener('click', () => { $('#brief-q').value = ''; state.q = ''; briefGo(true); $('#brief-q').focus(); });
    $('#brief-q').value = state.q || '';
    $('#brief-q').addEventListener('input', (e) => { state.q = e.target.value; state.allF = 'all'; briefGo(false); });
    $$('.chip').forEach((c) => c.addEventListener('click', () => { $('#brief-q').value = c.dataset.chip; state.q = c.dataset.chip; state.allF = 'all'; briefGo(true); }));
    briefSync();

    document.addEventListener('click', (e) => {
      const inq = e.target.closest('[data-inq]');
      if (inq) {
        state.inqMode = inq.dataset.inq; save();
        if (inq.tagName !== 'A') { goInq(); return; }
      }
      const back = e.target.closest('.mb-back[data-team]');
      if (back) nextTeam = back.dataset.team;
      const a = e.target.closest('a[href^="#"]');
      if (a && a.getAttribute('href') === location.hash && !e.metaKey && !e.ctrlKey) { e.preventDefault(); route(); return; }
      const t = e.target.closest('[data-act]');
      if (!t) return;
      const act = t.dataset.act, code = t.dataset.code;
      switch (act) {
        case 'toggle': toggle(code); break;
        case 'team-add': {
          const g = groupOf(state.team);
          if (teamMembers(g).every((m) => inPkg(m.code))) { state.pkgMode = 'compare'; save(); location.hash = '#pkg'; } else addTeam(g);
          break;
        }
        case 'team-inq': addTeam(groupOf(state.team)); state.lead = ''; state.inqMode = 'artist'; save(); location.hash = '#pkg-inq'; break;
        case 'artist-inq': if (!inPkg(code)) toggle(code); state.lead = code; state.inqMode = 'artist'; save(); location.hash = '#pkg-inq'; break;
        case 'vw-prev': vwGo(vw.i - 1); break;
        case 'vw-next': vwGo(vw.i + 1); break;
        case 'vw-go': vwGo(Number(t.dataset.i)); break;
        case 'vw-pick': vw.i = Number(t.dataset.i); vw.mode = 'one'; renderViewer(); break;
        case 'vw-mode': vw.mode = vw.mode === 'one' ? 'grid' : 'one'; renderViewer(); break;
        case 'vw-open': { const m = byCode(vw.code); const idx = t.dataset.i !== undefined ? Number(t.dataset.i) : vw.i; openLb(shotsOf(m, vw.tab), idx, m.name); break; }
        case 'hair': {
          selOf(vw.code).hair = Number(t.dataset.i); save();
          $$('.hair-opt').forEach((b) => b.setAttribute('aria-pressed', String(b === t)));
          break;
        }
        case 'lead': {
          if (shared) sharedLead = code; else { state.lead = code; save(); }
          $$('.lead-opt').forEach((b) => b.setAttribute('aria-pressed', String(b === t)));
          wireInq(); break;
        }
        case 'remove': toggle(code); renderPkg(shared ? { share: sharedCode } : {}); break;
        case 'save-card': { const x = itemsNow().find((y) => y.code === code); const m = byCode(code); if (x) exportPng(() => drawCard(x), `SYNK-PULSE-${m.code}-${m.nameEn}`); break; }
        case 'save-sheet': { const items = itemsNow(); if (items.length) exportPng(() => drawSheet(items), `SYNK-PULSE-SHORTLIST-${pad2(items.length)}`); break; }
        case 'share-link': {
          const items = itemsNow(), cc = L.castingCode(items);
          if (cc) copy(`${location.href.split('#')[0]}#p-${cc}`, '공유 링크를 복사했습니다.');
          break;
        }
        case 'take-share': {
          (shared || []).forEach((x) => { if (!inPkg(x.code)) state.pkg.push(x.code); selOf(x.code).hair = x.hair; });
          state.inqMode = 'artist'; save(); syncPkg(); location.hash = '#pkg'; break;
        }
        case 'copy-inq': copy($('#inq-text').value, '문의 글을 복사했습니다.'); break;
        case 'send-form': if (!t.dataset.full) copy($('#inq-text').value, '문의 글을 복사했습니다.'); break;
        case 'send-mail': if (!t.dataset.full) copy($('#inq-text').value, '문의 글을 복사했습니다.'); break;
        case 'lb-prev': lbStep(-1); break;
        case 'lb-next': lbStep(1); break;
        case 'lb-close': closeLb(); break;
        default: break;
      }
    });

    document.addEventListener('keydown', (e) => {
      const d = $('#lightbox');
      if (d.open) {
        if (e.key === 'ArrowLeft') { e.preventDefault(); lbStep(-1); }
        else if (e.key === 'ArrowRight') { e.preventDefault(); lbStep(1); }
        return;
      }
      if (e.key === 'Escape' && $('#brief').classList.contains('open')) { openBrief(false); return; }
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      if (document.body.dataset.view !== 'model' || vw.mode !== 'one' || (vw.tab !== 'photo' && vw.tab !== 'digital')) return;
      const tg = e.target;
      if (tg.closest && (tg.closest('input,textarea,select,[role="tablist"],.jelly-bar') || tg.isContentEditable)) return;
      e.preventDefault(); vwGo(vw.i + (e.key === 'ArrowRight' ? 1 : -1));
    });
    $('#lightbox').addEventListener('click', (e) => { if (e.target === e.currentTarget) closeLb(); });
    addEventListener('hashchange', route);
    addEventListener('storage', (e) => {
      if (e.key !== KEY || !e.newValue) return;
      try { Object.assign(state, JSON.parse(e.newValue)); syncPkg(); } catch { /* 무시 */ }
    });
    matchMedia('(max-width: 900px)').addEventListener?.('change', fitAll);
  }

  /* ═════════ 시작 ═════════ */
  fetch('./data.json').then((r) => r.json()).then((d) => {
    D = d; TAX = { industries: d.industries, moods: d.moods, genderWords: d.genderWords };
    state.pkg = (Array.isArray(state.pkg) ? state.pkg : []).filter((c, i, a) => byCode(c) && a.indexOf(c) === i);
    if (!state.sel || typeof state.sel !== 'object') state.sel = {};
    buildRoster();
    bind();
    syncPkg();
    route();
  });
})();
