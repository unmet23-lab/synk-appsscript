// 다섯째 판 시안 층의 화면 조각(미리보기 전용). 넷째 판 맹검(6, 6, 4, 5점)의 공통 지적을 고친다.
// 기계적으로 반복되는 그림과 이름표는 덜고, 위계는 홈페이지 바닥선의 굵기 대비(800 대 300)로 세운다.
// 답장 칸은 메일 작성기로 읽히게 받는 사람과 제목 줄을 둔다(Superhuman, Front의 답장 칸).
(() => {
  const g = n => workspaceShellGlyph(n);
  // 1) 목록 줄 앞 그림과 이름표를 없앤다(Superhuman 받은편지함처럼 글로 읽는 줄)
  window.wsRowLead = () => '';
  const day = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', weekday: 'long' }).format(new Date());
  let adminOpen = false;
  const emails = new Map();
  const emailFor = id => {
    if (!emails.has(id)) emails.set(id, Promise.resolve().then(() => api('/api/website-inquiries/' + encodeURIComponent(id))).then(r => String((r?.item && typeof r.item === 'object' ? r.item : r)?.email || '')).catch(() => ''));
    return emails.get(id);
  };
  const MORE = '<svg class="ws-glyph" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4.5 11h3v3h-3zM10.5 11h3v3h-3zM16.5 11h3v3h-3z" fill="currentColor" stroke="none"/></svg>';
  const patch = () => {
    // 줄에 머무르면 바로가기 둘(넷째 판과 같다)
    document.querySelectorAll('.ws-row:not(.is-qd) .ws-r1').forEach(r1 => {
      if (r1.querySelector('.ws-rhov')) return;
      const s = document.createElement('span');
      s.className = 'ws-rhov'; s.setAttribute('aria-hidden', 'true');
      const key = r1.closest('.ws-row')?.dataset.key || '', it = typeof wsFindItem === 'function' ? wsFindItem(key) : null;
      const second = it?.kind === 'crm' && it.crm?.draftReply ? ['copy', '답장 복사 (R)'] : it?.kind === 'chat' ? ['chat', '대화 열기 (R)'] : it?.kind === 'client' ? ['check', '완료 (Ctrl Enter)'] : ['open', '열기'];
      s.innerHTML = `<span title="나중에 (H)">${g('clock')}</span><span title="${second[1]}">${g(second[0])}</span>`;
      r1.appendChild(s);
    });
    // 휴대폰 제목 위 오늘 날짜(App Store 「투데이」 탭의 날짜 머리)
    const big = document.querySelector('.ws-o-big>span');
    if (big && !big.querySelector('.v4-day')) { const d = document.createElement('span'); d.className = 'v4-day'; d.textContent = day; big.appendChild(d); }
    // 답장 칸 머리: 받는 사람과 제목
    document.querySelectorAll('.ws-dock>.ws-reply:not([data-v5])').forEach(rep => {
      rep.dataset.v5 = '1';
      const key = rep.querySelector('textarea')?.dataset.key || '', it = typeof wsFindItem === 'function' ? wsFindItem(key) : null;
      if (!it || it.kind !== 'crm') return;
      const name = typeof wsRowWho === 'function' ? wsRowWho(it) : '';
      const head = document.createElement('div');
      head.className = 'v5-mh';
      // 받는 사람은 이름만(Superhuman, Gmail의 받는 사람 칸). 주소는 머무르면 보인다
      head.innerHTML = `<div class="v5-mh-r"><span class="v5-mh-k">받는 사람</span><span class="v5-mh-v"><b>${escape(name)}</b></span></div><div class="v5-mh-r"><span class="v5-mh-k">제목</span><span class="v5-mh-v">Re: ${escape(it.title || '')}</span></div>`;
      rep.insertBefore(head, rep.firstChild);
      const id = typeof wsCrmInquiryId === 'function' ? wsCrmInquiryId(it.crm) : '';
      if (id) emailFor(id).then(e => { const el = head.querySelector('.v5-mh-v b'); if (el && e) el.title = e; });
    });
    // 「관리」 묶음은 접어 둔다(대표만 가끔 쓰는 칸). 지금 보는 쪽이 그 안이면 펼친다. 고른 상태는 이번 접속 동안 기억한다
    document.querySelectorAll('p.ws-side-head').forEach(h => {
      if (h.textContent.trim() !== '관리') return;
      const list = h.nextElementSibling;
      if (!list || !list.classList.contains('ws-side-list')) return;
      const here = Boolean(list.querySelector('[aria-current="page"]'));
      const open = here || adminOpen;
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'ws-side-head v5-fold'; b.setAttribute('aria-expanded', String(open));
      b.innerHTML = `<span>관리</span>${g('chev')}`;
      b.addEventListener('click', () => { adminOpen = b.getAttribute('aria-expanded') !== 'true'; b.setAttribute('aria-expanded', String(adminOpen)); list.hidden = !adminOpen; });
      list.hidden = !open;
      h.replaceWith(b);
    });
    // 기록이 받은 일 하나뿐이면(받은 글 머리의 때와 같다) 기록 줄을 숨긴다
    document.querySelectorAll('.ws-hist-inline').forEach(sec => {
      const real = [...sec.querySelectorAll('.ws-hist>li')].filter(li => !li.querySelector(':scope>.is-now')).length;
      sec.classList.toggle('v5-solo', real < 2);
    });
    // 목록 머리의 이름 없는 달력 그림은 글 단추 「오늘 마감」으로
    document.querySelectorAll('.ws-ib[data-crm-action="daily-wrapup"]:not([data-v5])').forEach(b => { b.dataset.v5 = '1'; b.classList.add('v5-tb'); b.textContent = '오늘 마감'; });
    // 시험 계정의 이름(「검증 …」)은 실제처럼 사람 이름으로 보인다(미리보기 자료만)
    document.querySelectorAll('.ws-tb-me .ws-av:not([data-v5])').forEach(a => { a.dataset.v5 = '1'; if (/^검증/.test(a.textContent.trim())) a.textContent = '지우'; });
    // 휴대폰 위 막대의 「나중에」 「다음 일」은 그림 단추로(이름은 화면 읽기용으로 남긴다)
    document.querySelectorAll('.ws-dbar .ws-btn-text:not([aria-label])').forEach(b => b.setAttribute('aria-label', b.textContent.trim()));
    document.querySelectorAll('.ws-dock>.ws-acts .ws-btn[data-action="ws-crm-copy"]:not([aria-label])').forEach(b => b.setAttribute('aria-label', b.textContent.trim()));
    // 아래 탭 「더보기」: 줄 셋 대신 iOS 탭 막대의 더보기와 같은 점 셋(네모 끝)
    const more = document.querySelector('#ws-tools-toggle>.ws-glyph');
    if (more && !more.dataset.v5) { more.outerHTML = MORE.replace('class="ws-glyph"', 'class="ws-glyph" data-v5="1"'); }
    // ─── d판 ───
    // 속성 줄마다 이름을 달아 둔다(상태, 고객, 출처, 기한, 관련). 1280 아래에서는 겹치는 고객과 출처를 뺀다
    document.querySelectorAll('.ws-props-inline .ws-pr:not([data-k])').forEach(pr => { pr.dataset.k = pr.querySelector('dt')?.textContent.trim() || ''; });
    // 속성 띠는 제목 아래 한 줄로 옮긴다(제목이 먼저 읽히게. App Store 투데이의 큰 제목, Linear 이슈 머리의 속성 줄)
    document.querySelectorAll('.ws-dscroll').forEach(sc => {
      const props = sc.querySelector(':scope>.ws-props-inline'), title = sc.querySelector('.ws-dpad>.ws-d-title');
      if (props && title) title.after(props);
    });
    // 결재 줄 끝의 열기 표시(누르는 줄이라는 단서)
    document.querySelectorAll('.ws-qd-pin .ws-r-main:not([data-v5])').forEach(m => {
      m.dataset.v5 = '1';
      const s = document.createElement('span'); s.className = 'v5-go'; s.setAttribute('aria-hidden', 'true'); s.innerHTML = g('chev'); m.appendChild(s);
    });
  };
  new MutationObserver(patch).observe(document.body, { childList: true, subtree: true });
  if (typeof render === 'function') render();
  patch();
})();
// 다섯째 판 e(d판 위에 덧씌움, 미리보기 전용). d판 맹검(6, 6, 7, 6점, 기각 없음)의 공통 지적을 고친다.
// 그림은 SF Symbols 계층 렌더링처럼 몸통 면과 세부 획의 두 층, 고른 칸은 꽉 찬 그림(iOS 탭 막대의 채운 기호).
// 이름표는 한 글자, 사이드바 머리는 로고 아래 회사 범위 단추, 찾기 칸은 목록 칸 위에 맞춘다.
(() => {
  // 1) 그림 두 층. gb는 몸통(옅은 면과 획), gk는 몸통 안 세부(고른 칸에서는 바탕색으로 뚫린다), gd는 몸통 밖 세부
  Object.assign(WORKSPACE_SHELL_GLYPHS, {
    office: '<path class="gb" d="M4 4.5h11.5L20 9v10.5H4z"/><path class="gk" d="M5 14h3.5l1.5 2.2h4l1.5-2.2H19"/>',
    inbox: '<path class="gb" d="M4 4.5h11.5L20 9v10.5H4z"/><path class="gk" d="M5 14h3.5l1.5 2.2h4l1.5-2.2H19"/>',
    chat: '<path class="gb" d="M4 5h11.5L20 9.5V16h-9.5L6 19.5V16H4z"/><path class="gk" d="M8 9.5h7M8 12.5h4.5"/>',
    sns: '<path class="gb" d="M4 9.5v5h3.5l7.5 4.5V5L7.5 9.5z"/><path class="gd g-wave" d="M18.5 9v6"/>',
    make: '<path class="gb" d="M5 19l.8-4.2L15.5 5 19 8.5l-9.7 9.7z"/><path class="gk" d="M13 7.5l3.5 3.5"/>',
    people: '<path class="gb" d="M3.5 19.5v-2.8l2.7-2.7h6.6l2.7 2.7v2.8z"/><path class="gb" d="M9.5 11a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4z"/><path class="gd" d="M15.5 4.8a3.2 3.2 0 0 1 0 6"/><path class="gd" d="M18 14l2.5 2.5v3"/>',
    person: '<path class="gb" d="M5 19.5v-2.8L7.7 14h8.6l2.7 2.7v2.8z"/><path class="gb" d="M12 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z"/>',
    collect: '<path class="gb" d="M4 13.5h4.5l1.5 2h4l1.5-2H20V20H4z"/><path class="gd g-drop" d="M12 3.5v8.5M8.5 8.5l3.5 3.5 3.5-3.5"/>',
    clock: '<path class="gb" d="M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16z"/><path class="gk g-hands" d="M12 7.5V12l3 2"/>',
    copy: '<path class="gd g-back" d="M15.5 8.5v-4h-11v11h4"/><path class="gb" d="M8.5 8.5h8l3 3v8h-11z"/>',
    open: '<path class="gb" d="M4.5 4.5h9l4 4v11h-13z"/><path class="gk" d="M8 12h7M12 9l3 3-3 3"/>',
    search: '<path class="gb" d="M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13z"/><path class="gd" d="M15.5 15.5L20 20"/>',
    sidebar: '<path class="gb2" d="M3.5 5h6v14h-6z"/><path d="M3.5 5h13l4 4v10h-17z"/><path d="M9.5 5v14"/>',
    admin: '<path class="gb" d="M12 3.5l7 2.6v5.6c0 4.2-2.9 7.3-7 8.8-4.1-1.5-7-4.6-7-8.8V6.1z"/><path class="gk" d="M9 12l2.2 2.2L15.5 10"/>',
    student: '<path class="gb" d="M2.5 9.5L12 5l9.5 4.5L12 14z"/><path class="gd" d="M6.5 11.8v4.7l5.5 3 5.5-3v-4.7"/><path class="gd" d="M21.5 9.5v5"/>',
    flag: '<path class="gd" d="M5.5 20.5V3.5"/><path class="gb" d="M5.5 4.5h12.5l-3 4.25 3 4.25H5.5z"/>',
    tip: '<path class="gb" d="M12 3.5l2.2 5.3 5.3 2.2-5.3 2.2-2.2 5.3-2.2-5.3L4.5 11l5.3-2.2z"/>',
    approvals: '<path class="gb" d="M5 3.5h10l4 4v13H5z"/><path class="gk" d="M8.5 13.2l2.5 2.5 4.5-5"/>',
    feedback: '<path class="gb" d="M20 5H8.5L4 9.5V16h9.5l4.5 3.5V16h2z"/><path class="gk" d="M8.5 10.5h7"/>'
  });
  const glyph = n => workspaceShellGlyph(n);
  const UD = '<svg class="ws-glyph v5e-ud" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M8.5 9.5L12 6l3.5 3.5M8.5 14.5L12 18l3.5-3.5"/></svg>';
  // 고른 그림의 뚫린 세부는 그 자리의 실제 바탕색(반투명 바탕을 겹쳐 계산)
  const parse = s => { const n = (String(s).match(/[\d.]+/g) || []).map(Number); return { r: n[0] || 0, g: n[1] || 0, b: n[2] || 0, a: n.length > 3 ? n[3] : (n.length ? 1 : 0) }; };
  const solidBg = el => {
    const layers = [];
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c.a > 0) { layers.push(c); if (c.a >= 1) break; } }
    let o = { r: 10, g: 10, b: 10 };
    for (let i = layers.length - 1; i >= 0; i--) { const c = layers[i]; o = { r: c.r * c.a + o.r * (1 - c.a), g: c.g * c.a + o.g * (1 - c.a), b: c.b * c.a + o.b * (1 - c.a) }; }
    return `rgb(${Math.round(o.r)},${Math.round(o.g)},${Math.round(o.b)})`;
  };
  // 찾기 칸은 목록 칸 위에 맞춘다(목록 칸의 세로선과 같은 축)
  const alignSearch = () => {
    const tbc = document.querySelector('.ws-titlebar .ws-tb-c');
    if (!tbc) return;
    const list = document.querySelector('.ws-inbox')?.firstElementChild;
    if (!list || innerWidth <= 760 || !list.getBoundingClientRect().width) { tbc.classList.remove('v5e-al'); return; }
    const a = tbc.getBoundingClientRect(), b = list.getBoundingClientRect();
    tbc.classList.add('v5e-al');
    tbc.style.setProperty('--v5e-sx', Math.round(b.left - a.left + 8) + 'px');
    tbc.style.setProperty('--v5e-sw', Math.round(b.width - 16) + 'px');
  };
  const COMPANY = [[/학생/, 'student'], [/유학|정착/, 'flag'], [/강의/, 'tip'], [/의견/, 'feedback'], [/안내|규칙|핸드북/, 'file']];
  const patchE = () => {
    // 사이드바 머리: 로고 한 줄, 그 아래 회사 범위 단추
    const head = document.querySelector('.ws-side-brand')?.parentElement;
    if (head && !head.classList.contains('v5e-head')) head.classList.add('v5e-head');
    const scope = document.querySelector('.ws-side-scope');
    if (scope && !scope.querySelector('.v5e-ud')) scope.insertAdjacentHTML('beforeend', UD);
    // 「회사」 묶음도 다른 칸처럼 뜻을 가진 그림
    document.querySelectorAll('p.ws-side-head').forEach(h => {
      if (h.textContent.trim() !== '회사') return;
      const list = h.nextElementSibling;
      if (!list) return;
      list.querySelectorAll('.ws-side-ic:not([data-v5e])').forEach(ic => {
        const label = ic.parentElement?.textContent.trim() || '', hit = COMPANY.find(([re]) => re.test(label));
        ic.dataset.v5e = '1';
        if (hit) ic.innerHTML = glyph(hit[1]);
      });
    });
    // 이름표는 한 글자(작은 원에 두 글자를 넣지 않는다)
    document.querySelectorAll('.ws-av:not([data-v5e])').forEach(a => {
      a.dataset.v5e = '1';
      if (a.querySelector('svg')) return;
      if (/^검증/.test(a.textContent.trim())) a.textContent = '지우';
      const t = [...a.textContent.trim()];
      if (t.length === 2 && /^[가-힣]+$/.test(t.join(''))) { a.textContent = t[0]; a.classList.remove('is-2'); }
    });
    // 답장 칸 머리 오른쪽: AI가 쓴 초안(반짝이 그림은 AI 표시)
    document.querySelectorAll('.v5-mh:not([data-v5e])').forEach(mh => {
      mh.dataset.v5e = '1';
      const r = mh.querySelector('.v5-mh-r');
      if (r) r.insertAdjacentHTML('beforeend', `<span class="v5e-ai">${glyph('tip')}<span>AI가 쓴 초안</span></span>`);
    });
    // 고른 칸 그림의 뚫린 세부 색
    document.querySelectorAll('.ws-side-link[aria-current="page"],.ws-tab[aria-current="page"]').forEach(el => el.style.setProperty('--v5e-knock', solidBg(el)));
    alignSearch();
  };
  new MutationObserver(patchE).observe(document.body, { childList: true, subtree: true });
  addEventListener('resize', () => requestAnimationFrame(alignSearch));
  new MutationObserver(() => requestAnimationFrame(patchE)).observe(document.documentElement, { attributes: true, attributeFilter: ['data-lobby-theme'] });
  if (typeof render === 'function') render();
  patchE();
})();
// 다섯째 판 f(e판 위에 덧씌움, 미리보기 전용). e판 맹검(6, 7, 6, 6점, 기각 없음)의 공통 지적을 고친다.
// 같은 두 사람 그림을 세 뜻에 돌려 쓰지 않는다: 사이드바 고객은 두 사람, 위 막대 출처는 홈페이지 창, 고객 기록은 한 사람.
// 휴대폰 아래 탭은 채운 그림(Apple HIG 탭 막대), 자세히는 머리 층을 하나 줄여 고객 기록을 보낸 사람 줄 끝으로 옮긴다.
(() => {
  Object.assign(WORKSPACE_SHELL_GLYPHS, {
    // 홈페이지에서 온 문의: 깎인 모서리 창과 머리 띠(회사 그림 결)
    web: '<path class="gb" d="M3.5 5h13l4 4v10h-17z"/><path class="gk" d="M3.5 9.5h17"/>',
    // 오늘 마감: 달력 몸통과 맺음 표시
    wrap: '<path class="gb" d="M4 6h16v14H4z"/><path class="gd" d="M8 3.5V7M16 3.5V7"/><path class="gk" d="M8.5 14l2.5 2.5 4.5-5"/>'
  });
  const glyph = n => workspaceShellGlyph(n);
  const parse = s => { const n = (String(s).match(/[\d.]+/g) || []).map(Number); return { r: n[0] || 0, g: n[1] || 0, b: n[2] || 0, a: n.length > 3 ? n[3] : (n.length ? 1 : 0) }; };
  const solidBg = el => {
    const layers = [];
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c.a > 0) { layers.push(c); if (c.a >= 1) break; } }
    let o = { r: 10, g: 10, b: 10 };
    for (let i = layers.length - 1; i >= 0; i--) { const c = layers[i]; o = { r: c.r * c.a + o.r * (1 - c.a), g: c.g * c.a + o.g * (1 - c.a), b: c.b * c.a + o.b * (1 - c.a) }; }
    return `rgb(${Math.round(o.r)},${Math.round(o.g)},${Math.round(o.b)})`;
  };
  const patchF = () => {
    // 위 막대 출처 그림은 출처의 뜻으로(홈페이지 문의는 창)
    document.querySelectorAll('.ws-dbar .ws-crumb:not([data-v5f])').forEach(c => {
      c.dataset.v5f = '1';
      const label = c.querySelector('span')?.textContent || '', svg = c.querySelector(':scope>svg');
      if (svg && /홈페이지/.test(label)) svg.outerHTML = glyph('web');
    });
    // 고객 기록 단추는 한 사람 그림
    document.querySelectorAll('.ws-rl-a[data-action="ws-crm-open"]:not([data-v5f])').forEach(a => {
      a.dataset.v5f = '1';
      const svg = a.querySelector(':scope>svg');
      if (svg) svg.outerHTML = glyph('person');
    });
    // 오늘 마감 단추도 뜻을 가진 그림
    document.querySelectorAll('.ws-ib.v5-tb[data-crm-action="daily-wrapup"]:not([data-v5f])').forEach(b => {
      b.dataset.v5f = '1';
      b.insertAdjacentHTML('afterbegin', glyph('wrap'));
    });
    // 넓은 화면 속성 칸에도 줄 이름을 달아 둔다(가운데에 이미 보이는 고객, 출처는 CSS에서 뺀다)
    document.querySelectorAll('.ws-inbox-props .ws-pr:not([data-k])').forEach(pr => { pr.dataset.k = pr.querySelector('dt')?.textContent.trim() || ''; });
    // 휴대폰: 고객 기록을 보낸 사람 줄 끝의 작은 연결로(머리 층 하나 줄임)
    document.querySelectorAll('#ws-inbox-detail .ws-said:not(.is-note) .ws-said-h:not([data-v5f])').forEach(h => {
      const src = h.closest('.ws-dpad')?.querySelector('.ws-props-inline [data-k="관련"] .ws-rl-a[data-action="ws-crm-open"]');
      if (!src) return;
      h.dataset.v5f = '1';
      const a = document.createElement('button');
      a.type = 'button'; a.className = 'v5f-rec'; a.dataset.action = 'ws-crm-open'; a.dataset.key = src.dataset.key || '';
      a.innerHTML = `<span>고객 기록</span>${glyph('chev')}`;
      h.appendChild(a);
    });
    // 채운 탭 그림의 뚫린 세부는 탭 막대의 실제 바탕색
    const bar = document.querySelector('.ws-tabbar');
    if (bar && getComputedStyle(bar).display !== 'none') bar.style.setProperty('--v5f-knock', solidBg(bar));
  };
  let queued = false;
  const schedule = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; patchF(); }); };
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
  new MutationObserver(schedule).observe(document.documentElement, { attributes: true, attributeFilter: ['data-lobby-theme'] });
  addEventListener('resize', schedule);
  if (typeof render === 'function') render();
  patchF();
})();
// 다섯째 판 g(f판 위에 덧씌움, 미리보기 전용). f판 맹검(6, 7, 6, 6점, 기각 없음)의 공통 지적을 고친다.
// 네 갈래 별표(AI 상투 그림)를 쓰지 않는다: 강의는 글 줄이 적힌 화면, AI가 쓴 초안 표시는 그림 없이 글만(단추로 읽히지 않게).
// 상태줄 글쇠 안내는 단추 안에 이미 보이는 글쇠 표(R, Ctrl Enter)를 되풀이하지 않는다.
(() => {
  Object.assign(WORKSPACE_SHELL_GLYPHS, {
    lecture: '<path class="gb" d="M3.5 4.5h17v11h-17z"/><path class="gk" d="M7.5 8.5h7M7.5 11.5h4.5"/><path class="gd" d="M12 15.5v4M8.5 19.5h7"/>'
  });
  const glyph = n => workspaceShellGlyph(n);
  const origKeys = workspaceOfficeKeyRows;
  workspaceOfficeKeyRows = function () {
    const rows = origKeys.apply(this, arguments);
    if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return rows;
    const shown = new Set([...document.querySelectorAll('[data-kbd]')].filter(el => el.getClientRects().length).map(el => String(el.dataset.kbd || '').trim()));
    return rows.filter(([keys]) => !shown.has(keys.join(' ')));
  };
  const patchG = () => {
    document.querySelectorAll('.ws-side-link').forEach(a => {
      if (a.dataset.v5g || !/강의/.test(a.textContent || '')) return;
      const svg = a.querySelector('svg.ws-glyph');
      if (!svg) return;
      a.dataset.v5g = '1';
      svg.outerHTML = glyph('lecture');
    });
    document.querySelectorAll('.v5e-ai').forEach(t => {
      if (t.dataset.v5g) return;
      const svg = t.querySelector('svg');
      if (!svg) return;
      t.dataset.v5g = '1';
      svg.remove();
    });
    if (typeof workspaceStatusKeysPaint === 'function') workspaceStatusKeysPaint();
  };
  let queued = false;
  const schedule = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; patchG(); }); };
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
  addEventListener('resize', schedule);
  if (typeof render === 'function') render();
  patchG();
})();
