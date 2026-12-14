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
// 여섯째 판(h판, 다섯째 판 g 위에 덧씌움, 미리보기 전용). 실제 화면으로 옮기기 전에 유호님께 보이는 시안이다.
// Fable과 카본이 따로 본 진단이 같은 곳을 짚었다: 자세히 칸의 3분의 2가 비어 있고, 판단에 쓸 맥락은 단추 뒤에 숨어 있다.
// 그래서 자세히를 세 부분으로 나눈다. 가운데는 대화 흐름(받은 글, 첨부, 답글, 조용한 기록 줄), 바닥에는 붙어 있는 작성기,
// 오른쪽에는 늘 보이는 맥락 칸(고객이나 프로젝트, 속성 표, 지난 기록). Front의 대화 화면, Attio의 기록 화면, Intercom 받은편지함의 짜임이다.
// 판은 순흑 한 면과 1px 선으로만 가른다(대표 홈페이지 바닥선). 둥근 상자를 띄우지 않고, 위계는 굵기 대비(700 대 400, 큰 숫자는 300)로 세운다.
// 덧붙는 자료(문의 전문, 메일 주소, 고객 기록, 버전과 의견, 첨부와 답글)는 찍기 대본의 합성 응답에서 온다. 옮길 때 읽을 실제 주소는 시안 README의 자료 출처 표에 있다.
(() => {
  document.documentElement.classList.add('v6');
  const g = n => workspaceShellGlyph(n);
  const esc = v => escape(String(v ?? ''));
  // 기다린 시간은 「지연」 대신 「째 대기」로 쓴다. 「1일 6시간 지연」이 기한을 넘긴 시간처럼 읽혀서다(빨강이 늦음을 그대로 알린다)
  if (typeof wsWaitLabel === 'function') {
    wsWaitLabel = function (hours) {
      const h = Math.floor(Number(hours || 0));
      if (!Number.isFinite(h) || h <= 0) return '';
      if (h >= 24) { const d = Math.floor(h / 24), rem = h % 24; return rem ? `${d}일 ${rem}시간째 대기` : `${d}일째 대기`; }
      return `${h}시간째 대기`;
    };
  }
  // 검토: 의견 표시를 누르면 재생 머리, 막대, 화면 위 시각, 흰 표시가 함께 그 의견 자리로 간다(Frame.io)
  const jumpByKey = new Map();
  const setHead = pin => {
    const sc = pin.closest('.v6-scrub');
    if (!sc) return;
    const l = pin.dataset.l, t = Number(pin.dataset.t), total = Number(sc.dataset.total);
    const fill = sc.querySelector('.v6-scrub-in'), head = sc.querySelector('.v6-head');
    if (fill) { fill.dataset.w = l; fill.style.width = `${l}%`; }
    if (head) { head.dataset.l = l; head.style.left = `${l}%`; }
    const tc = sc.closest('.v6-player')?.querySelector('.v6-frame-tc');
    if (tc && Number.isFinite(t) && Number.isFinite(total)) { const txt = `${tcf(t)} / ${tcf(total)}`; if (tc.textContent !== txt) tc.textContent = txt; }
    sc.querySelectorAll('.v6-pin').forEach(x => { const on = x === pin; if (x.classList.contains('is-on') !== on) x.classList.toggle('is-on', on); x.setAttribute('aria-pressed', on ? 'true' : 'false'); });
  };
  // 자세히를 내려 읽어 제목이 머리줄 밑으로 지나가면, 머리줄에 이 일의 제목을 올린다(Linear 이슈 화면)
  const headTitle = ds => {
    const det = ds.closest('#ws-inbox-detail'), title = ds.querySelector('.ws-d-title'), crumb = det?.querySelector('.ws-dbar .ws-crumb');
    if (!det || !crumb) return;
    const text = (title?.textContent || '').trim();
    let tb = crumb.querySelector('.v6-crumb-t');
    if (!tb && text) { crumb.insertAdjacentHTML('beforeend', '<b class="v6-crumb-t" aria-hidden="true"></b>'); tb = crumb.querySelector('.v6-crumb-t'); }
    if (tb && tb.textContent !== text) tb.textContent = text;
    const past = Boolean(title) && title.getBoundingClientRect().bottom < ds.getBoundingClientRect().top + 4;
    if (det.classList.contains('v6-past') !== past) det.classList.toggle('v6-past', past);
  };
  Object.assign(WORKSPACE_SHELL_GLYPHS, {
    // 고객: 명함(사람 아이콘과 겉모양부터 다르게). 몸통은 고른 칸에서 채워지고 안쪽 선은 바탕색으로 뚫린다
    people: '<path class="gb" d="M3.5 5.5h17v13h-17z"/><path class="gk" d="M8.75 12.2a1.9 1.9 0 1 0 0-3.8 1.9 1.9 0 0 0 0 3.8zM5.9 15.6c.5-1.3 1.6-2 2.85-2s2.35.7 2.85 2M14 10.2h3.6M14 13.6h3.6"/>',
    // 영상 일: 화면 판과 재생 삼각(고리 없이)
    film: '<path class="gb" d="M3.5 5.5h17v13h-17z"/><path class="gk" d="M10.5 9.5v5l4-2.5z"/>',
    // 그림 첨부: 판과 산 선 하나(해 동그라미 없이)
    image: '<path class="gb" d="M3.5 5.5h17v13h-17z"/><path class="gk" d="M6.5 15.5l4-4.5 3 3 2-2 2.5 3"/>'
  });
  const PLAY = '<svg class="v6-play-g" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M8 5.5v13l10.5-6.5z"/></svg>';

  // 칸 폭: 맥락 칸은 1360 이상에서 296px, 목록은 340px. 옮길 때 workspace.js의 WS_CLIENT_BANDS에 그대로 적는다
  try {
    WS_CLIENT_BANDS.splice(0, WS_CLIENT_BANDS.length,
      { min: 1360, list: [340, 280, 440], prop: [296, 264, 340], detail: 520 },
      { min: 1024, list: [340, 280, 420], prop: null, detail: 400 },
      { min: 761, list: [320, 280, 360], prop: null, detail: 360 });
    if (typeof wsClientClamp === 'function') wsClientClamp();
  } catch (e) { console.warn('v6 폭', e); }

  const today = () => (typeof wsKstDate === 'function' ? wsKstDate() : '');
  const when = at => { try { return at ? wsHistTime(at, today()) : ''; } catch { return ''; } };
  const day = at => { try { return at ? wsAtText(at, today()) : ''; } catch { return ''; } };
  const dur = h => { const d = Math.floor(h / 24), r = h % 24; return d ? `${d}일${r ? ` ${r}시간` : ''}` : `${h}시간`; };
  const tcf = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  const paras = (t, lead = '') => String(t || '').trim().split(/\n{2,}/).map((p, i) => `<p>${i === 0 ? lead : ''}${esc(p).replace(/\n/g, '<br>')}</p>`).join('');

  // ── 목록 줄 맨 앞: 일의 종류 그림 하나(16px, 옅은 색). 이름표 원은 다시 두지 않는다 ──
  const kindGlyph = it => it.kind === 'crm' ? (it.crm?.kind === 'path_case' ? 'student' : it.crm?.kind === 'reminder' ? 'calendar' : 'web')
    : it.kind === 'client' ? 'film' : it.kind === 'chat' ? 'chat' : it.kind === 'schedule' ? 'calendar' : it.kind === 'tip' ? 'tip' : it.kind === 'sns' ? 'sns' : 'inbox';
  window.wsRowLead = it => `<span class="v6-kind" aria-hidden="true">${g(kindGlyph(it))}</span>`;

  // ── 가운데 대화 흐름 ──
  const msg = ({ name, sub = '', at = '', body = '', tag = '', tc = '', att = '', cls = '', attrs = '', more = false }) =>
    `<article class="v6-msg${cls ? ' ' + cls : ''}"${attrs}><header class="v6-msg-h"><b>${esc(name || '보낸 사람')}</b>${tag ? `<span class="v6-msg-tag">${esc(tag)}</span>` : ''}${sub ? `<span class="v6-msg-sub">${esc(sub)}</span>` : ''}${at ? `<time datetime="${esc(at)}">${esc(when(at))}</time>` : ''}</header><div class="v6-msg-b">${paras(body, tc ? `<span class="v6-tc">${esc(tc)}</span>` : '')}</div>${more ? '<button type="button" class="v6-more" data-v6-more aria-expanded="false">전문 보기</button>' : ''}${att}</article>`;
  const sys = (glyph, html, at = '', { now = false, late = false } = {}) =>
    `<p class="v6-sys">${g(glyph)}<span class="v6-sys-x">${html}${late ? ' <span class="v6-late">늦음</span>' : ''}</span>${now ? '<span class="v6-sys-t">지금</span>' : at ? `<time class="v6-sys-t" datetime="${esc(at)}">${esc(when(at))}</time>` : ''}</p>`;

  // 그림 후보: 크게 보는 무대 하나와 고르는 줄(Frame.io 검토 화면의 짜임). 누르면 그 자리에서 무대가 바뀌고, 「…안으로 답하기」는 답글 칸을 채운다
  const dims = f => Number(f.w) > 1 && Number(f.h) > 1 ? `${Number(f.w)}×${Number(f.h)}` : '';
  const fileName = f => `${f.tag || ''} ${f.label || f.name || ''}`.trim();
  const goLabel = tag => tag ? `${tag}안으로 답글 쓰기` : '이 그림으로 답글 쓰기';
  const pickByKey = new Map(); // 일마다 고른 후보(앱이 자세히를 새로 그려도 그대로 둔다)
  const pickHtml = (files, key, canReply) => {
    const at = 0, f = files[0], tag = f.tag || ''; // 고른 후보는 patchH가 그린 뒤에 입힌다
    return `<div class="v6-pick" data-v6-pick="${esc(key)}"><div class="v6-stage"><img class="v6-stage-img" src="${esc(f.url)}" alt="${esc(`표지 ${fileName(f)}`)}" decoding="async"></div>`
      + `<div class="v6-stage-bar"><p class="v6-stage-cap"><b>${esc(tag)}</b><span class="v6-stage-l">${esc(f.label || f.name || '')}</span><span class="v6-stage-d">${esc(dims(f))}</span></p>`
      + `${canReply ? `<button type="button" class="ws-btn v6-pick-go" data-v6-go>${g('reply')}<span class="v6-pick-go-t">${esc(goLabel(tag))}</span></button>` : ''}</div>`
      + `<div class="v6-strip" role="listbox" aria-label="후보 ${files.length}장">${files.map((x, i) => `<button type="button" class="v6-thumb${i === at ? ' is-on' : ''}" role="option" aria-selected="${i === at ? 'true' : 'false'}" data-v6-show="${i}" data-url="${esc(x.url)}" data-tag="${esc(x.tag || '')}" data-label="${esc(x.label || x.name || '')}" data-dim="${esc(dims(x))}" aria-label="${esc(fileName(x))}"><img src="${esc(x.url)}" alt="" loading="lazy" decoding="async" data-ar="${Number(x.w) || 1}/${Number(x.h) || 1}"><span>${esc(x.tag || '')}</span></button>`).join('')}</div></div>`;
  };
  // 보낸 답글: 서버 자료에 실릴 때까지 화면에 이어 둔다(할 일 자료는 건드리지 않는다, 같은 글 번호가 오면 뺀다)
  const sentByKey = new Map();
  const repliesOf = (key, base) => { const ids = new Set(base.map(r => r.id).filter(Boolean)); return [...base, ...(sentByKey.get(key) || []).filter(r => !r.id || !ids.has(r.id))]; };
  const threadHtml = replies => replies.length ? `<section class="v6-thread" aria-label="답글"><p class="v6-thread-h">답글 ${replies.length}개</p>${replies.map(r => msg({ name: r.user?.name, at: r.createdAt, body: r.body, cls: 'is-reply' })).join('')}</section>` : '';

  const flowHtml = (item, model) => {
    const out = [], late = (() => { try { return wsIsLate(item, model?.today || today()); } catch { return false; } })();
    if (item.kind === 'crm') {
      const c = item.crm || {}, name = String(c.customerName || '').trim();
      if (c.kind === 'inquiry') {
        out.push(msg({ name: name || '고객', sub: c.email || '', at: c.waitingSince, body: c.message || c.summary, cls: `is-src${c.email ? ' has-mail' : ''}`, more: Boolean(c.message) }));
        if (c.draftReply) out.push(sys('make', `AI가 ${c.inquiryType ? `<b>${esc(c.inquiryType)}</b> 문의로 나누고 ` : ''}답장 초안을 써 두었습니다.`, c.classifiedAt || ''));
        const h = Math.floor(Number(c.waitingHours || 0));
        if (h > 0) out.push(sys('clock', `${esc(name || '고객')} 님이 ${dur(h)}째 답을 기다리고 있습니다.`, '', { now: true, late }));
      } else {
        const label = c.kind === 'path_case' ? '상담 알림' : '다시 챙길 일';
        if (c.message) out.push(msg({ name: name || label, at: c.waitingSince, body: c.message }));
        out.push(sys(c.kind === 'path_case' ? 'student' : 'calendar', esc(c.summary || label), c.message ? '' : c.waitingSince, { now: Boolean(c.message), late }));
      }
    } else if (item.kind === 'chat') {
      const t = item.task || {}, m = t.message || {}, who = m.user || t.createdBy || {};
      const files = Array.isArray(m.files) ? m.files : [];
      const att = files.length ? pickHtml(files, item.key, Boolean(t.channelId)) : '';
      out.push(msg({ name: who.name, at: m.createdAt || t.createdAt, body: m.body, att }));
      out.push(sys('chat', `<b>${esc(t.createdBy?.name || '')}</b> 님이 이 글을 할 일로 맡겼습니다.`, t.createdAt));
      out.push(threadHtml(repliesOf(item.key, Array.isArray(t.replies) ? t.replies : [])));
    } else if (item.kind === 'client') {
      const d = item.data || {}, v = d.version || null, list = Array.isArray(d.comments) ? d.comments : [];
      if (v?.poster) {
        const total = Number(v.duration || 0), pct = t => total ? Math.max(0, Math.min(100, t / total * 100)) : 0, first = list[0]?.t ?? 0;
        const open = d.href ? ` type="button" data-action="ws-client-open" data-key="${esc(item.key)}" aria-label="${esc(`${d.actionLabel || '고객 화면에서 열기'}, ${v.name || ''} 재생`)}"` : '', tagF = d.href ? 'button' : 'div';
        out.push(`<figure class="v6-player"><${tagF} class="v6-frame"${open}><img src="${esc(v.poster)}" alt="${esc(`${d.projectTitle || ''} ${v.name || ''}`.trim())}" decoding="async"></${tagF}><div class="v6-ctrl">${d.href ? `<button type="button" class="v6-ctrl-play" data-action="ws-client-open" data-key="${esc(item.key)}" tabindex="-1" aria-hidden="true" title="고객 화면에서 재생">${PLAY}</button>` : ''}<div class="v6-scrub" data-total="${total}" data-key="${esc(item.key)}"><span class="v6-scrub-in" data-w="${pct(first)}"></span><span class="v6-head" data-l="${pct(first)}" aria-hidden="true"></span>${list.map((c, i) => `<button type="button" class="v6-pin${c.t === first ? ' is-on' : ''}" aria-pressed="${c.t === first ? 'true' : 'false'}" data-l="${pct(c.t)}" data-t="${Number(c.t) || 0}" data-v6-jump="${i}" title="${esc(`${tcf(c.t)} ${c.text || ''}`)}" aria-label="${esc(`${tcf(c.t)} 의견으로 가기`)}"></button>`).join('')}</div><span class="v6-frame-tc">${tcf(first)} / ${tcf(total)}</span></div><figcaption class="v6-ver"><b>${esc(v.label || '')}</b><span>${esc(v.name || '')}</span><span class="v6-ver-m">${esc(v.by || '')} 님이 올렸습니다</span><time datetime="${esc(v.uploadedAt || '')}">${esc(when(v.uploadedAt))}</time></figcaption></figure>`);
      }
      if (list.length) list.forEach((c, i) => out.push(msg({ name: c.by || d.customerName, tag: '고객', at: c.at, body: c.text, tc: tcf(c.t), attrs: ` data-c="${i}"` })));
      else if (d.text) out.push(msg({ name: d.customerName, tag: '고객', at: d.createdAt, body: d.text }));
      out.push(sys('film', '검토할 차례가 왔습니다.', d.updatedAt || ''));
    }
    return out.join('');
  };

  // 앱이 그린 자세히를 받아 흐름을 끼우고 작성기를 손본다. 동작 단추, 아이디, data-action, 단축키는 그대로 둔다
  const reshape = (item, model, html) => {
    const t = document.createElement('template');
    t.innerHTML = html;
    const pad = t.content.querySelector('.ws-dpad');
    if (!pad) return html;
    pad.classList.add('v6-pad');
    pad.dataset.v6 = item.kind === 'crm' ? (item.crm?.kind || 'crm') : item.kind;
    pad.querySelectorAll(':scope>.ws-said,:scope>.ws-hist-inline,:scope>.ws-d-lead,:scope>dl.ws-meta').forEach(n => n.remove());
    const flow = document.createElement('div');
    flow.className = 'v6-flow';
    flow.innerHTML = flowHtml(item, model);
    const title = pad.querySelector(':scope>.ws-d-title');
    if (title) title.after(flow); else pad.prepend(flow);
    const dock = pad.querySelector(':scope>.ws-dock');
    if (dock && item.kind === 'crm') {
      const rep = dock.querySelector(':scope>.ws-reply'), c = item.crm || {};
      if (rep) {
        rep.dataset.v5 = '1'; // 다섯째 판 머리 대신 한 줄 머리
        const name = String(c.customerName || '').trim();
        rep.insertAdjacentHTML('afterbegin', `<div class="v6-to"><span class="v6-to-r"><span class="v6-to-k">받는 사람</span><b>${esc(name)}</b>${c.email ? `<span class="v6-to-a">${esc(c.email)}</span>` : ''}</span><span class="v6-to-r"><span class="v6-to-k">제목</span><span class="v6-to-s">Re: ${esc(item.title)}</span></span>${c.draftReply ? '<span class="v6-to-ai">AI 초안</span>' : ''}</div>`);
        const acts = dock.querySelector(':scope>.ws-acts');
        if (acts && c.draftReply) acts.insertAdjacentHTML('afterbegin', `<button type="button" class="ws-btn ws-btn-text v6-reset" data-v6-reset="${esc(item.key)}">초안으로 되돌리기</button>`);
        if (c.draftReply) rep.insertAdjacentHTML('beforeend', `<div class="v6-draft"><span class="v6-draft-k">AI 초안</span><button type="button" class="v6-draft-reset" data-v6-reset="${esc(item.key)}">${g('undo')}<span>초안으로 되돌리기</span></button></div>`);
      }
    }
    if (dock && item.kind === 'chat') {
      const tk = item.task || {}, to = String(tk.createdBy?.name || '').trim(), acts = dock.querySelector(':scope>.ws-acts');
      if (acts && tk.channelId) acts.insertAdjacentHTML('beforebegin', `<label class="v6-quick"><span class="sr-only">${esc(to ? `${to} 님에게 답글` : '답글')}</span><input type="text" class="v6-quick-in" data-key="${esc(item.key)}" maxlength="2000" autocomplete="off" placeholder="${esc(to ? `${to} 님에게 답글` : '답글')}"></label>`);
    }
    return t.innerHTML;
  };
  const origBody = wsDetailBodyHtml;
  window.wsDetailBodyHtml = function (item, model) {
    const html = origBody.apply(this, arguments);
    if (!item || !['crm', 'client', 'chat'].includes(item.kind)) return html;
    try { return reshape(item, model, html); } catch (e) { console.warn('v6 자세히', e); return html; }
  };

  // ── 오른쪽 맥락 칸 ──
  const nums = list => { const l = list.filter(([, v]) => v !== '' && v != null); return l.length ? `<dl class="v6-nums">${l.map(([k, v, u = '']) => `<div><dt>${esc(k)}</dt><dd><span class="v6-n">${esc(v)}</span>${u ? `<span class="v6-u">${esc(u)}</span>` : ''}</dd></div>`).join('')}</dl>` : ''; };
  const table = rows => { const l = rows.filter(([, v]) => v); return l.length ? `<dl class="v6-pt">${l.map(([k, v]) => `<div class="v6-pr" data-k="${esc(k)}"><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join('')}</dl>` : ''; };
  const sec = (h, body, cls = '') => body ? `<section class="v6-sec${cls ? ' ' + cls : ''}"><h3 class="v6-h">${esc(h)}</h3>${body}</section>` : '';
  const ent = (k, name, sub, extra = '', item = null) => { let l = []; try { l = item ? wsRelatedLinks(item) : []; } catch {} const go = String(l[0] || '').replace(/<span>[^<]*고객 기록<\/span>/, '<span>고객 기록 열기</span>'); return `<header class="v6-ph"><h3 class="v6-h">${esc(k)}</h3>${go}</header><section class="v6-ent"><p class="v6-ent-n">${esc(name)}</p>${sub ? `<p class="v6-ent-s">${esc(sub)}</p>` : ''}${extra}</section>`; };
  const lines = list => list.length ? `<ul class="v6-list">${list.map(r => `<li${r.now ? ' class="is-now"' : ''}><span class="v6-list-g">${r.mark ? `<span class="v6-list-m">${esc(r.mark)}</span>` : g(r.glyph || 'file')}</span><span class="v6-list-t">${esc(r.title)}</span><span class="v6-list-d">${esc(r.date || '')}</span></li>`).join('')}</ul>` : '';
  const fileRows = (files, key) => {
    if (!files.length) return '';
    const at = 0; // 무대와 같은 후보를 굵게 하는 일은 patchH가 한다
    return `<ul class="v6-list v6-files">${files.map((f, i) => `<li${i === at ? ' class="is-now"' : ''}><button type="button" class="v6-file" data-v6-file="${i}" aria-pressed="${i === at ? 'true' : 'false'}" title="${esc(`${fileName(f)} 크게 보기`)}"><span class="v6-list-g">${g('image')}</span><span class="v6-list-t">${esc(fileName(f))}</span><span class="v6-list-d">${esc(dims(f))}</span></button></li>`).join('')}</ul>`;
  };
  const ctxHtml = (item, model) => {
    let base = [];
    try { base = wsPropRows(item, model); } catch {}
    const pick = k => base.find(r => r[0] === k)?.[1] || '';
    if (item.kind === 'crm') {
      const c = item.crm || {}, cu = c.customer || {};
      if (c.kind !== 'inquiry') return ent(c.kind === 'path_case' ? '학생' : '고객', c.customerName || '', '', '', item) + sec('속성', table([['상태', pick('상태')], ['출처', pick('출처')], ['기한', pick('기한')]]));
      const head = ent('고객', c.customerName || '', c.email || '', nums([['문의', cu.inquiries ?? '', '건'], ['프로젝트', cu.projects ?? '', '건'], ['함께한 지', cu.sinceDays ?? '', '일']]), item);
      const props = table([['상태', pick('상태')], ['기한', pick('기한')], ['받은 곳', esc(c.channel || '')], ['유형', esc(c.inquiryType || '')], ['접수', c.waitingSince ? `<span class="ws-num">${esc(when(c.waitingSince))}</span>` : ''], ['담당', esc(cu.ownerName || '')]]);
      const past = lines((cu.history || []).map(h => ({ glyph: h.kind === 'project' ? 'file' : 'web', title: h.title, date: h.date })));
      return head + sec('속성', props) + sec('지난 기록', past);
    }
    if (item.kind === 'chat') {
      const tk = item.task || {}, files = tk.message?.files || [], replies = repliesOf(item.key, Array.isArray(tk.replies) ? tk.replies : []);
      return ent('대화방', tk.room?.name || '메신저', [tk.room?.team, tk.room?.members ? `${tk.room.members}명` : ''].filter(Boolean).join(' '), '', item)
        + sec('속성', table([['상태', pick('상태')], ['단계', pick('단계')], ['기한', pick('기한')], ['맡긴 사람', pick('맡긴 사람')], ['담당', pick('담당')], ['검토', pick('검토')]]))
        + sec('첨부', fileRows(files, item.key));
    }
    if (item.kind === 'client') {
      const d = item.data || {}, vers = Array.isArray(d.versions) ? d.versions : [], com = Array.isArray(d.comments) ? d.comments : [];
      return ent('프로젝트', d.projectTitle || '', d.customerName || '', '', item)
        + sec('속성', table([['상태', pick('상태')], ['단계', pick('단계')], ['기한', pick('기한')], ['내 몫', pick('내 몫')], ['담당', esc(d.ownerName || '')]]))
        + sec('버전', lines(vers.map(v => ({ mark: v.label, title: v.name, date: v.now ? '지금 보는 판' : day(v.at), now: v.now }))));
    }
    return '';
  };
  const origProps = wsPropsHtml;
  window.wsPropsHtml = function (item, opts = {}) {
    if (!item || opts.inline) return origProps.apply(this, arguments);
    try { return ctxHtml(item, opts.model || null) || origProps.apply(this, arguments); } catch (e) { console.warn('v6 맥락', e); return origProps.apply(this, arguments); }
  };

  // 초안 표시: 답장이 AI 초안 그대로면 「AI 초안」, 고쳤으면 「고친 초안」이라 적고 되돌리기 단추를 보인다
  const draftState = () => {
    const f = document.getElementById('ws-reply'), dock = f?.closest('.ws-dock'), b = dock?.querySelector('[data-v6-reset]');
    if (!f || !dock || !b) return;
    const it = typeof wsFindItem === 'function' ? wsFindItem(b.dataset.v6Reset) : null, d = String(it?.crm?.draftReply || '');
    const on = d && f.value.trim() !== d.trim() ? '1' : '0', t = on === '1' ? '고친 초안' : 'AI 초안';
    if (dock.dataset.v6Edit !== on) dock.dataset.v6Edit = on;
    dock.querySelectorAll('.v6-to-ai,.v6-draft-k').forEach(n => { if (n.textContent !== t) n.textContent = t; });
  };
  document.addEventListener('input', e => { if (e.target?.id === 'ws-reply') draftState(); });

  // 초안으로 되돌리기: 고쳐 쓴 답장을 AI 초안으로 돌린다(화면 안에서만 바뀌고 저장된 고친 글도 함께 바뀐다)
  document.addEventListener('click', e => {
    const b = e.target.closest?.('[data-v6-reset]');
    if (!b) return;
    const it = typeof wsFindItem === 'function' ? wsFindItem(b.dataset.v6Reset) : null, f = document.getElementById('ws-reply');
    if (!it || !f) return;
    f.value = it.crm?.draftReply || '';
    if (typeof wsOfficeSaveReply === 'function') wsOfficeSaveReply(f);
    f.focus();
    f.setSelectionRange(f.value.length, f.value.length);
    draftState();
  });

  // 그림 후보 고르기: 누르거나 화살표로 옮기면 무대가 바뀐다
  const showPick = btn => {
    const pick = btn.closest('.v6-pick');
    if (!pick) return;
    pickByKey.set(pick.dataset.v6Pick || '', Number(btn.dataset.v6Show) || 0);
    pick.querySelectorAll('.v6-thumb').forEach(b => { const on = b === btn; b.classList.toggle('is-on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); });
    const d = btn.dataset, img = pick.querySelector('.v6-stage-img'), set = (sel, v) => { const n = pick.querySelector(sel); if (n) n.textContent = v; };
    if (img && img.getAttribute('src') !== d.url) { img.src = d.url; img.alt = `표지 ${btn.getAttribute('aria-label') || ''}`.trim(); }
    set('.v6-stage-cap b', d.tag || ''); set('.v6-stage-l', d.label || ''); set('.v6-stage-d', d.dim || ''); set('.v6-pick-go-t', goLabel(d.tag || ''));
    const idx = String(Number(d.v6Show) || 0);
    document.querySelectorAll('[data-v6-file]').forEach(b => { const on = b.dataset.v6File === idx; b.closest('li')?.classList.toggle('is-now', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
  };
  document.addEventListener('click', e => {
    const more = e.target.closest?.('[data-v6-more]');
    if (more) { const m = more.closest('.v6-msg'), open = !m.classList.contains('is-open'); m.classList.toggle('is-open', open); more.setAttribute('aria-expanded', String(open)); more.textContent = open ? '접기' : '전문 보기'; return; }
    const jump = e.target.closest?.('[data-v6-jump]');
    if (jump) {
      const m = jump.closest('.v6-pad')?.querySelector(`.v6-msg[data-c="${jump.dataset.v6Jump}"]`);
      if (!m) return;
      setHead(jump);
      const sk = jump.closest('.v6-scrub')?.dataset.key;
      if (sk) jumpByKey.set(sk, jump.dataset.v6Jump);
      m.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      m.classList.remove('is-flash'); void m.offsetWidth; m.classList.add('is-flash');
      setTimeout(() => m.classList.remove('is-flash'), 1400);
      return;
    }
    const th = e.target.closest?.('[data-v6-show]');
    if (th) { showPick(th); return; }
    const fb = e.target.closest?.('[data-v6-file]');
    if (fb) {
      const t2 = document.querySelector(`.v6-pad .v6-pick .v6-thumb[data-v6-show="${fb.dataset.v6File}"]`);
      if (t2) { showPick(t2); t2.closest('.v6-pick')?.scrollIntoView({ block: 'nearest' }); }
      return;
    }
    const go = e.target.closest?.('[data-v6-go]');
    if (!go) return;
    const inp = go.closest('.v6-pad')?.querySelector('.v6-quick-in'), tag = go.closest('.v6-pick')?.querySelector('.v6-thumb.is-on')?.dataset.tag || '';
    if (!inp) return;
    inp.value = tag ? `${tag}안으로 하겠습니다.` : '이 그림으로 하겠습니다.';
    inp.focus();
    inp.setSelectionRange(inp.value.length, inp.value.length);
  });

  // 답글 칸: Enter로 실제 메신저에 답글을 보낸다(같은 출처, 회사 로그인의 CSRF 값, 원래 글에 다는 답글). 보낸 뒤 5초 안에는 되돌릴 수 있다
  const mapi = (path, { method = 'GET', body = null } = {}) => fetch(`/messenger/api${path}`, {
    method, credentials: 'same-origin',
    headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}), ...(typeof state !== 'undefined' && state?.csrf ? { 'X-CSRF-Token': state.csrf } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  const toast = (text, opt) => { if (typeof wsOfficeToast === 'function') wsOfficeToast(text, opt); };
  const quickFor = key => [...document.querySelectorAll('.v6-quick-in')].find(n => n.dataset.key === key) || null;
  // 보낸 직후 2초 동안은 앱이 자세히를 새로 그려도 방금 보낸 글이 보이게 내린다
  let lastSent = null;
  const showLast = key => { const sc = quickFor(key)?.closest('.ws-dscroll'); if (sc) sc.scrollTop = sc.scrollHeight; }; // 새 답글은 늘 작성기 바로 위라 맨 아래로 내린다
  const putThread = (key, replies) => {
    const flow = quickFor(key)?.closest('.v6-pad')?.querySelector('.v6-flow');
    if (!flow) return;
    const old = flow.querySelector('.v6-thread'), html = threadHtml(replies);
    if (old) old.outerHTML = html; else if (html) flow.insertAdjacentHTML('beforeend', html);
    // 맥락 칸의 답글 수도 함께 바꾸고, 방금 보낸 글이 보이게 내린다
    document.querySelectorAll('#ws-inbox-props .v6-nums>div').forEach(d => { if (d.querySelector('dt')?.textContent === '답글') { const n = d.querySelector('.v6-n'); if (n) n.textContent = String(replies.length); } });
    showLast(key);
    lastSent = { key, until: Date.now() + 2000 };
  };
  const sendQuick = async inp => {
    const body = inp.value.trim(), key = inp.dataset.key || '';
    if (!body || inp.dataset.busy) return;
    const tk = (typeof wsFindItem === 'function' ? wsFindItem(key) : null)?.task;
    if (!tk?.channelId) return;
    inp.dataset.busy = '1';
    inp.setAttribute('aria-busy', 'true');
    try {
      const r = await mapi(`/channels/${encodeURIComponent(tk.channelId)}/messages`, { method: 'POST', body: { body, fileIds: [], replyToId: tk.messageId || null, clientMessageId: globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}` } });
      if (!r.ok) throw new Error(String(r.status));
      const sent = (await r.json().catch(() => ({}))).message || null;
      const baseReplies = () => { const r = (typeof wsFindItem === 'function' ? wsFindItem(key) : null)?.task?.replies; return Array.isArray(r) ? r : []; };
      const mine = sentByKey.get(key) || [], row = { id: sent?.id || '', user: sent?.user || { name: '나' }, createdAt: sent?.createdAt || new Date().toISOString(), body: sent?.body || body };
      mine.push(row);
      sentByKey.set(key, mine);
      inp.value = '';
      putThread(key, repliesOf(key, baseReplies()));
      toast('답글을 보냈습니다.', sent?.id ? { label: '되돌리기', run: async () => {
        try { const d = await mapi(`/messages/${encodeURIComponent(sent.id)}`, { method: 'DELETE' }); if (!d.ok) throw new Error(String(d.status)); }
        catch { toast('답글을 되돌리지 못했습니다.'); return; }
        const k = mine.indexOf(row);
        if (k >= 0) mine.splice(k, 1);
        putThread(key, repliesOf(key, baseReplies()));
        const again = quickFor(key);
        if (again && !again.value) { again.value = body; again.focus(); }
      } } : undefined);
    } catch {
      toast('답글을 보내지 못했습니다. 잠시 뒤 다시 보내 주세요.');
    } finally {
      delete inp.dataset.busy;
      inp.removeAttribute('aria-busy');
    }
  };
  document.addEventListener('keydown', e => {
    const inp = e.target.closest?.('.v6-quick-in');
    if (inp) {
      if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229 || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      e.stopPropagation();
      sendQuick(inp);
      return;
    }
    const th = e.target.closest?.('.v6-thumb');
    if (!th || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    const all = [...th.parentElement.querySelectorAll('.v6-thumb')], i = all.indexOf(th);
    const n = e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : Math.max(0, Math.min(all.length - 1, i + (e.key === 'ArrowRight' ? 1 : -1)));
    e.preventDefault();
    e.stopPropagation();
    all[n].focus();
    showPick(all[n]);
  }, true);

  // 빈 답글 칸에 초점만 있으면 바깥 새로 그리기(60초 갱신, 늦게 온 자료)를 막지 않는다. 잃을 글이 없으니 새 내용으로 그리고 초점만 돌려준다
  let refocusKey = '';
  const origEditing = typeof wsOfficeEditing === 'function' ? wsOfficeEditing : null;
  if (origEditing) window.wsOfficeEditing = function (detail, key) {
    const a = document.activeElement;
    if (a?.classList?.contains('v6-quick-in') && !a.value.trim() && detail?.contains?.(a) && !(typeof workspaceInbox !== 'undefined' && (workspaceInbox.noteFor === key || workspaceInbox.chatConfirm === key))) {
      const others = [...(detail.querySelectorAll?.('textarea,input:not([type="hidden"])') || [])].some(f => f !== a && f.id !== 'ws-reply' && String(f.value || '').trim());
      if (!others) { refocusKey = a.dataset.key || ''; return false; }
    }
    return origEditing.apply(this, arguments);
  };

  // 명령창: 한 줄 40px, 앞에 종류 그림, 설명은 고른 줄에만(입력으로 거르므로 갈래 탭은 숨긴다)
  const CMD = [[/마감|요약/, 'wrap'], [/고객/, 'person'], [/리마인더|방치|기한/, 'clock'], [/광고|프로젝트/, 'film'], [/지시|오리진/, 'make'], [/현황|운영/, 'board'], [/문의/, 'web'], [/일정|강의/, 'calendar'], [/채널|대화/, 'chat'], [/사람|동료/, 'people']];
  const patchH = () => {
    if (lastSent) { if (Date.now() < lastSent.until) showLast(lastSent.key); else lastSent = null; }
    if (refocusKey) { const q = quickFor(refocusKey); if (q && document.activeElement !== q) q.focus({ preventScroll: true }); refocusKey = ''; }
    draftState();
    document.querySelectorAll('.v6-pad [data-ar]').forEach(f => { if (f.style.getPropertyValue('--ar') !== f.dataset.ar) f.style.setProperty('--ar', f.dataset.ar); });
    document.querySelectorAll('.v6-scrub-in[data-w]').forEach(e => { e.style.width = `${e.dataset.w}%`; });
    document.querySelectorAll('.v6-scrub [data-l]').forEach(e => { e.style.left = `${e.dataset.l}%`; });
    document.querySelectorAll('.ws-dbar .ws-crumb>.ws-co').forEach(co => { co.outerHTML = g('film'); });
    // 작성기 옆 한 글자 단축키는 글을 치는 칸 바로 옆이라 단추에서 빼고, 머무르면 뜨는 안내로 옮긴다
    document.querySelectorAll('.ws-dock .ws-btn[data-kbd]:not([data-kbd*=" "]):not([title])').forEach(b => { b.title = `${b.textContent.trim()} (${b.dataset.kbd})`; });
    document.querySelectorAll('.ws-o-lh .ws-ib.v5-tb:not([title])').forEach(b => { const t = b.textContent.trim(); if (t) b.title = t; });
    // 고른 후보는 그린 글에 넣지 않고 그린 뒤에 입힌다(고르기만으로 자세히가 바뀐 내용이 되어 「이 일의 내용이 바뀌었습니다」가 뜨지 않게)
    document.querySelectorAll('.v6-pick[data-v6-pick]').forEach(pk => {
      const want = String(Number(pickByKey.get(pk.dataset.v6Pick || '')) || 0), t = pk.querySelector(`.v6-thumb[data-v6-show="${want}"]`);
      if (t && !t.classList.contains('is-on')) showPick(t);
      const cur = pk.querySelector('.v6-thumb.is-on')?.dataset.v6Show || '0';
      document.querySelectorAll('[data-v6-file]').forEach(b => { const on = b.dataset.v6File === cur, li = b.closest('li'); if (li && li.classList.contains('is-now') !== on) { li.classList.toggle('is-now', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); } });
    });
    document.querySelectorAll('.synk-workspace .ws-kbd:not([data-v6])').forEach(k => {
      k.dataset.v6 = '1';
      const keys = (k.textContent || '').trim().split(/\s+/).filter(Boolean);
      if (keys.length < 2) return;
      k.textContent = keys[0];
      k.insertAdjacentHTML('afterend', keys.slice(1).map(x => `<kbd class="ws-kbd" data-v6="1">${esc(x)}</kbd>`).join(''));
    });
    document.querySelectorAll('.synk-workspace .ws-btn[data-kbd]').forEach(b => {
      const keys = (b.dataset.kbd || '').trim().split(/\s+/).filter(Boolean);
      if (keys.length === 2 && (b.dataset.v6k1 !== keys[0] || b.dataset.v6k2 !== keys[1])) { b.dataset.v6k1 = keys[0]; b.dataset.v6k2 = keys[1]; }
    });
    // 검토: 의견으로 간 자리를 다시 그린 뒤에도 입힌다
    document.querySelectorAll('.v6-scrub[data-key]').forEach(sc => {
      const want = jumpByKey.get(sc.dataset.key);
      if (want == null) return;
      const pin = sc.querySelector(`.v6-pin[data-v6-jump="${want}"]`);
      if (pin && !pin.classList.contains('is-on')) setHead(pin);
    });
    // 결재판: 설명은 「~습니다」 한 문장, 단추 글 끝의 (Y)(N)(S)는 다른 화면과 같은 키 칩으로
    document.querySelectorAll('.qd-root .qd-sub:not([data-v6])').forEach(x => { x.dataset.v6 = '1'; x.textContent = '결재가 필요한 안건만 모았습니다.'; });
    document.querySelectorAll('.qd-root .qd-btn:not([data-v6k])').forEach(b => {
      const m = /^(.*?)\s*\(([A-Z])\)\s*$/.exec(b.textContent || '');
      b.dataset.v6k = m ? m[2] : '-';
      if (!m) return;
      b.textContent = m[1];
      b.dataset.v6key = m[2]; // 칩은 CSS가 그린다(단추 글은 이름만 남아 상태줄과 읽기 도구가 그대로 읽는다)
    });
    // 명령창: 묶음 제목의 괄호 수는 목록 머리처럼 맨 숫자로
    document.querySelectorAll('.wscmd-group:not([data-v6])').forEach(h => {
      h.dataset.v6 = '1';
      const m = /^(.*?)\s*\((\d+)\)\s*$/.exec(h.textContent || '');
      if (m) h.innerHTML = `${esc(m[1])}<span class="v6-gn">${m[2]}</span>`;
    });
    // 자세히를 내려 읽으면 머리줄에 제목
    const ds = document.querySelector('#ws-inbox-detail .ws-dscroll');
    if (ds) {
      if (!ds.dataset.v6s) { ds.dataset.v6s = '1'; ds.addEventListener('scroll', () => headTitle(ds), { passive: true }); }
      headTitle(ds);
    }
    document.querySelectorAll('.wscmd-item:not([data-v6])').forEach(it => {
      it.dataset.v6 = '1';
      const title = it.querySelector('.wscmd-item-title')?.textContent || '', hit = CMD.find(([re]) => re.test(title));
      it.insertAdjacentHTML('afterbegin', `<span class="v6-cmd-g" aria-hidden="true">${g(hit ? hit[1] : 'open')}</span>`);
    });
  };
  let queued = false;
  const schedule = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; patchH(); }); };
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
  if (typeof render === 'function') render();
  patchH();
})();
