// 협업 지도, 커뮤니티, 허브, 커스텀, 하위 탭, 자리, 가게, 알림함과 덧서는 창들.
// 조립: ../orb-face-view.mjs
import { mountFeatureTour } from '../solio-feature-tour.mjs';
import { mountWorkflowMap } from '../solio-workflow-map-view.mjs';
import { mountSolioBizplan } from '../solio-bizplan-view.mjs';
import { mountSolioFirstrun } from '../solio-firstrun-view.mjs';
import { mountSolioInbox } from '../solio-inbox-view.mjs';
import { createSolioCommunityRoom } from '../solio-community-room.mjs';
import { createSolioCommunityView } from '../solio-community-view.mjs';
import { mountSolioFeedback } from '../solio-feedback-view.mjs';
import { mountSolioBooks } from '../solio-books-view.mjs';
import { mountSolioExport } from '../solio-export-view.mjs';
import { mountSolioMotif } from '../solio-motif-view.mjs';
import { mountPickRoom } from '../solio-pick-arena.mjs';
import { SOLIO_PICK_MENU_ITEM } from '../solio-custom-menu.mjs';
import { mountSolioChief } from '../solio-chief-view.mjs';
import { mountSolioShortform } from '../solio-shortform-view.mjs';
import { createCommandPaletteView } from '../solio-oneclick-hub-view.mjs';
import { createTodayListView } from '../solio-today-list-view.mjs';
import { createTodayDeckView } from '../solio-today-deck-view.mjs';
import { createReplyView } from '../solio-today-reply-view.mjs';
import { noteOwnCopies } from '../solio-copy-ask.mjs';
import { createCustomMenuView } from '../solio-custom-menu-view.mjs';
import { mountSolioDesign } from '../solio-design-view.mjs';
import { createShopView } from '../solio-shop-view.mjs';
import { createTaxBookView } from '../solio-tax-book-view.mjs';
import { createOfficeView } from '../solio-office-view.mjs';
import { createWorkRoom } from '../solio-work-room.mjs';
import { BOARD_TOP_MAX, isVisible } from './view-markup.mjs';

export function installViewWindows(core) {
  const { root, options, onAction, doc, win, $, stageEl, ask, app } = core;

  function renderWorkflowMap(v) {
    const on = !!(v && v.visible && v.map);
    app.workflows.classList.toggle('wf-map-on', on && v.tab === 'map');
    app.workflows.classList.toggle('wf-tabs-on', on && !!v.tabs);
    // 계기판 탭에서는 방을 내린 채로 두지 않는다(탭 줄이 제자리에 있어야 계기판이 그 아래에 선다)
    if (on && v.tabs && v.tab === 'board' && app.workflows.scrollTop > 0) app.workflows.scrollTop = 0;
    core.wfMapView.render(on ? { tabs: !!v.tabs, tab: v.tab, map: v.map, tour: v.tour || null } : null);
    placeWfTabs();
  }
  /* 두 탭의 위끝. 머리 줄 아래에 두되, 탭 줄 아래끝이 본체가 받는 160px 안에 들게 한다 */
  function placeWfTabs() {
    if (!app.workflows.classList.contains('wf-tabs-on')) return;
    const t = core.boardBounds()?.top, high = core.wfMapView.tabsHeight();
    if (Number.isFinite(t)) app.workflows.style.setProperty?.('--wf-top', Math.max(0, Math.min(t, BOARD_TOP_MAX - 4 - (high || 40))) + 'px');
  }
  let biz = null, bizAccount = null, bizOpen = false, bizFocusSeq = 0;
  function dropBizplan() {
    if (!biz) return;
    try { biz.dispose(); } catch { /* 방의 일이다 */ }
    biz = null; bizAccount = null; bizOpen = false;
  }
  /* b: 장면의 room.bizplan. null이면 회원이 아니거나 로그아웃이라 세운 방을 버리고, undefined(다른 공간)면 닫기만 한다 */
  function renderBizplan(b, show) {
    if (biz && b !== undefined && (!b || b.account !== bizAccount)) dropBizplan();
    if (core.bizRoom.hidden !== !show) core.bizRoom.hidden = !show;
    if (show) { if (stageEl.dataset.bizplan !== '1') stageEl.dataset.bizplan = '1'; } else if ('bizplan' in stageEl.dataset) delete stageEl.dataset.bizplan;
    if (!show) { if (biz && bizOpen) { bizOpen = false; try { biz.close(); } catch { /* 방의 일이다 */ } } return; }
    if (!biz) {
      // 「사업계획서 정본 편집」은 디자인실의 사업계획서 정본 방으로 바로 간다(2026-12-08)
      biz = mountSolioBizplan(core.bizHost, { api: options.solioBizplan || null, onBack: () => onAction('bizplan-back'), onOpenCanon: () => onAction('room-go', 'design-canon'), doc });
      bizAccount = b.account;
    }
    if (!bizOpen) { bizOpen = true; biz.open(); }
    // 「한 번에 처리」 카드에서 온 줄은 한 번만 따른다
    if (b.focus && b.focus.seq !== bizFocusSeq) { bizFocusSeq = b.focus.seq; biz.focus(b.focus.key); }
    // 카드에서 온 줄로 방이 내려갔을 수 있다. 스크롤 사건을 기다리지 않고 위 끝 흐림을 지금 자리에 맞춘다
    const down = core.bizHost.scrollTop > 0;
    if (core.bizRoom.classList.contains('scrolled') !== down) core.bizRoom.classList.toggle('scrolled', down);
  }
  let ibWidth = ''; core.ibCovered = []; core.ibLook = 0;
  /* 그 줄이 방 안에 들게 바로 내린다(미끄러지지 않는다). 줄 안쪽이 다 펴진 뒤 한 번 더 맞추되, 그사이 사람이 내렸으면 그대로 둔다 */
  function lookAtRow(b) {
    const r = b?.closest?.('.room');
    if (!r) return;
    const put = () => { if (core.disposed || !b.isConnected || r.hidden) return -1; r.scrollTop = Math.max(0, b.offsetTop - 44); return r.scrollTop; };
    win.setTimeout?.(() => { const at = put(); if (at >= 0) win.setTimeout?.(() => { if (Math.abs(r.scrollTop - at) < 2) put(); }, 460); }, 60);
  }
  let cmShown = false, cmWidth = '', cmPainting = false, cmCovering = false, cmAccount;
  function paintCommunity() {
    if (core.disposed || cmPainting) return;
    cmPainting = true;
    try {
      const sc = core.cmRoom.scene(), open = !!sc;
      core.cmView.render(sc);
      if (core.cmBtn.getAttribute('aria-expanded') !== String(open)) core.cmBtn.setAttribute('aria-expanded', String(open));
      if (open !== ('community' in stageEl.dataset)) { if (open) stageEl.dataset.community = '1'; else delete stageEl.dataset.community; core.syncLobby(); syncSubnav(); }
    } finally { cmPainting = false; }
    // 커뮤니티 방이 서거나 내려가면 컨트롤러가 네이티브 화면 자리를 다시 보낸다(GPT 검수 GA3)
    const covering = core.cmRoom.isOpen();
    if (covering !== cmCovering) { cmCovering = covering; onAction('native-cover', covering); }
  }
  function openCommunity(postId = null) {
    if (core.disposed || !core.cmApi || !cmShown) return false;
    // 알림함이 서 있으면 먼저 닫는다(한 번에 한 장만 선다)
    if ('inbox' in stageEl.dataset) onAction('inbox', 'close');
    const was = core.cmRoom.isOpen();
    core.cmRoom.open({ postId: typeof postId === 'string' && postId ? postId : null });
    paintCommunity();
    if (!was) { try { core.cmEl.scrollTop = 0; core.cmView.focusHead(); } catch { /* 초점은 사람이 옮길 수 있다 */ } }
    return true;
  }
  function closeCommunity({ focus = false, force = true } = {}) {
    if (!core.cmRoom.isOpen()) return false;
    if (!core.cmRoom.close({ force })) return false;
    paintCommunity();
    // 커뮤니티는 더 보기의 줄이나 찾기에서 연다. 닫으면 초점은 보이는 그 줄로, 3D 사무실이면 그 줄이 접혀 있는 「다른 메뉴」로 간다. 갈 곳이 없으면 머리의 「커뮤니티」 단추로 먼저 보내 보고,
    // 초점을 받지 못했으면 지금 탭으로 보낸다. 자리 셋이 선 동안 그 단추는 hidden 없이 그려지지 않아, 거기로만 보내면 초점이 문서 몸통으로 빠졌다(Fable 최종 검수 F3)
    if (focus) {
      try {
        if (!core.focusEl(core.targetFor('more-row:community'))) {
          if (!core.cmBtn.hidden) core.cmBtn.focus({ preventScroll: true });
          if (doc.activeElement !== core.cmBtn) placeHome().focus({ preventScroll: true });
        }
      } catch { /* 초점은 사람이 옮길 수 있다 */ }
    }
    return true;
  }
  /* 알림 단추가 서는 자리(솔리오 앱 층)에서만 함께 선다. 자리가 사라지면 방도 닫는다 */
  function placeCommunity(sc) {
    const show = !!sc && !!core.cmApi;
    cmShown = show;
    if (core.cmBtn.hidden !== !show) core.cmBtn.hidden = !show;
    if (!show) closeCommunity({ force: true });
    else if (sc.open && core.cmRoom.isOpen()) closeCommunity({ force: false });
    const w = show && core.cmBtn.offsetWidth ? core.cmBtn.offsetWidth + 4 + 'px' : '';
    if (w !== cmWidth) { cmWidth = w; if (w) stageEl.style.setProperty('--cm-w', w); else stageEl.style.removeProperty('--cm-w'); }
  }
  let listPhase = '';
  function renderCustom(room, shown) {
    const sc = shown && room?.custom ? room.custom : null;
    core.cuEl.hidden = !sc;
    if (sc) { if (stageEl.dataset.custom !== '1') stageEl.dataset.custom = '1'; } else if ('custom' in stageEl.dataset) delete stageEl.dataset.custom;
    core.cuView.render(sc);
  }
  core.ds = null; let dsAccount = null;
  const desktopBridge = name => options[name] || globalThis.window?.synkDesktop?.[name] || null;
  function dropDesign() {
    if (!core.ds) return;
    try { core.ds.dispose(); } catch { /* 방의 일이다 */ }
    core.ds = null; dsAccount = null;
  }
  /* d: 장면의 room.design. null이면 회원이 아니거나 로그아웃이라 세운 방을 버리고, undefined(다른 공간)면 숨기기만 한다 */
  function renderDesign(d, show) {
    if (core.ds && d !== undefined && (!d || d.account !== dsAccount)) dropDesign();
    if (core.dsEl.hidden !== !show) core.dsEl.hidden = !show;
    if (show) { if (stageEl.dataset.design !== '1') stageEl.dataset.design = '1'; } else if ('design' in stageEl.dataset) delete stageEl.dataset.design;
    if (!show) { core.ds?.hide(); return; }
    if (!core.ds) {
      // 계정 열쇠는 조정기가 쥔 값을 넘긴다. 본체의 정본 판에는 계정 열쇠가 없다(Fable 화면 검수 F1)
      core.ds = mountSolioDesign(core.dsEl, { doc, canonApi: desktopBridge('solioCanon'), designApi: desktopBridge('solioDesign'), collectApi: desktopBridge('office'), accountKey: d.account,
        onNav: key => { onAction('room-go', key); }, onOpenBizplan: () => { onAction('room-go', 'bizplan'); } });
      dsAccount = d.account;
    }
    // focus: 오늘, 할 일, 알림함이 「모은 자료」를 열어 달라고 한 표(메뉴 정리 2단계 3-8절). 같은 표는 방이 한 번만 받는다
    core.ds.show(d.room, { focus: d.focus || null });
  }
  let ocRoom = null; core.pkShown = false; let pkWidth = '', setWidth = '';
  /* Ctrl+K 찾기에 「Solio Pick」을 원클릭 도구 한 줄로 더한다(본체 다리가 있을 때만) */
  function pickHub(hub, on) {
    if (!on) return hub;
    const it = SOLIO_PICK_MENU_ITEM;
    return { ...(hub || {}), groups: [...(Array.isArray(hub?.groups) ? hub.groups : []), { key: 'pick', items: [{ key: it.key, name: it.label, desc: it.desc, status: '', run: { ...it.run }, keywords: [...it.keywords] }] }] };
  }
  /* 명세로 붙은 제품도 Ctrl+K에 한 줄씩 선다(등록부가 지금 열 수 있다고 본 것만) */
  function productHub(hub, list) {
    if (!Array.isArray(list) || !list.length) return hub;
    return { ...(hub || {}), groups: [...(Array.isArray(hub?.groups) ? hub.groups : []), { key: 'products', items: list.map(m => ({ key: m.key, name: m.label, desc: m.desc, status: '', run: { kind: 'product', key: m.product }, keywords: [...m.keywords] })) }] };
  }
  function openPalette() {
    // 매출 관리처럼 화면 안에 뜬 창이 있으면 찾기를 그 뒤에서 열지 않는다. 단축키, 머리의 단추, 트레이, 방 안의 「모든 곳 찾기」가 모두 이 길로 온다
    if (core.disposed || !core.pkShown || core.cmRoom.isImportBusy() || doc.querySelector?.('dialog[open]')) return false;
    if ('inbox' in stageEl.dataset) onAction('inbox', 'close');
    return core.pkView.open();
  }
  /* 오늘 한 장(prog oneclick). 다크(기본)에서는 솔리오 순흑 무대 위에 바로 서고, 라이트에서만 로비 바탕(data-lobby="oneclick")을 쓴다 */
  function renderOneclick(room, shown) {
    ocRoom = room || null;
    // 앞 계정 값이 있었는데 다른 계정으로 바뀌거나 로그아웃(null)했을 때만 커뮤니티를 닫는다(첫 로딩 null → 계정 전환은 닫지 않는다)
    const acct = room ? (room.account ?? room.bizplan?.account ?? null) : null;
    if (cmAccount && acct !== cmAccount && core.cmRoom.isOpen()) closeCommunity({ force: true });
    cmAccount = acct;
    const sc = shown && room?.today?.visible ? room.today : null;
    core.ocEl.hidden = !sc;
    if (sc) { if (stageEl.dataset.oneclick !== '1') stageEl.dataset.oneclick = '1'; } else if ('oneclick' in stageEl.dataset) delete stageEl.dataset.oneclick;
    const deck = sc ? room.deck || null : null;
    core.dkView.before(deck);
    core.ocView.render(sc);
    core.dkView.render(deck, sc);
    // 점검이 실제로 끝난 한 번에 소리와 눈길로 답한다(2026-12-15, handleTodaySweepDone). 오늘을 떠났다 오면 다시 센다
    if (sc && listPhase === 'running' && sc.phase === 'idle') core.handleTodaySweepDone(sc.count);
    listPhase = sc ? sc.phase : '';
    core.pkView.refresh?.();
  }
  /* 머리 아래 한 줄(한 목록 설계 4절). 내 가게에서는 방 다섯과 창 둘의 작은 탭, 안쪽 방에서는 연 곳(오늘, 더 보기, 처음 안내)으로 돌아가는 단추와 그 방의 이름이다.
     창(내 모티프, 설정 내보내기)은 지금 방 위에 뜨는 덮개라 고른 표시 없이 여는 단추다 */
  let subnavKey = ''; core.setOn = false;
  /* 돌아가기의 왼쪽 꺾쇠와 더 보기 줄 끝의 오른쪽 꺾쇠. 글자가 아닌 그림이라 마크업 문자열 없이 요소로 짓는다 */
  function chevron(d, cls = '') {
    if (typeof doc.createElementNS !== 'function') return Object.assign(doc.createElement('span'), { className: cls || 'subnav-chev' });
    const NS = 'http://www.w3.org/2000/svg', svg = doc.createElementNS(NS, 'svg'), path = doc.createElementNS(NS, 'path');
    svg.setAttribute('viewBox', '0 0 6 10'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
    if (cls) svg.setAttribute('class', cls);
    path.setAttribute('d', d);
    svg.append(path);
    return svg;
  }
  function renderSubnav(nav) {
    const on = !!nav, wasHidden = core.subnavEl.hidden;
    core.subnavEl.hidden = !on;
    if (on) { if (stageEl.dataset.subnav !== '1') stageEl.dataset.subnav = '1'; } else if ('subnav' in stageEl.dataset) delete stageEl.dataset.subnav;
    if (!on) { subnavKey = ''; core.subnavEl.classList.remove('enter'); return; }
    // 숨었던 줄이 설 때만 한 번 내려앉는다(2026-12-15 안쪽 전환). 같은 줄을 다시 그릴 때는 움직이지 않는다
    if (wasHidden) {
      core.subnavEl.classList.remove('enter');
      if (!core.reduced()) { void core.subnavEl.offsetWidth; core.subnavEl.classList.add('enter'); }
    }
    const items = Array.isArray(nav.items) ? nav.items : [];
    const navLabel = [items.length ? `${nav.here}의 방` : nav.here, nav.back ? `${nav.back.label}로 돌아가기` : ''].filter(Boolean).join(', ');
    if (core.subnavEl.getAttribute('aria-label') !== navLabel) core.subnavEl.setAttribute('aria-label', navLabel);
    core.subnavEl.dataset.axis = nav.axis || 'detail';
    const key = JSON.stringify([nav.axis || '', nav.back || null, nav.here || '', items.map(i => [i.key, i.label, i.kind]), nav.on]);
    if (key === subnavKey) return;
    const fa = doc.activeElement, had = fa && core.subnavEl.contains(fa) ? fa.dataset.orbArg : null;
    subnavKey = key;
    const kids = [];
    if (nav.back) {
      const back = core.button('subnav-back', '', { 'data-orb-act': 'subnav', 'data-orb-arg': nav.back.key });
      back.append(chevron('M5 1L1 5l4 4'), doc.createTextNode(nav.back.label));
      back.setAttribute('aria-label', `${nav.back.label}로 돌아가기`);
      kids.push(back, Object.assign(doc.createElement('span'), { className: 'subnav-sep' }));
    }
    if (nav.here && !items.length) kids.push(Object.assign(doc.createElement('span'), { className: 'subnav-here', textContent: nav.here }));
    let winSep = false;
    for (const i of items) {
      if (i.kind === 'window' && !winSep) { winSep = true; kids.push(Object.assign(doc.createElement('span'), { className: 'subnav-sep' })); }
      const b = core.button('subnav-tab' + (i.kind === 'window' ? ' win' : ''), i.label, { 'data-orb-act': 'subnav', 'data-orb-arg': i.key });
      if (i.kind === 'window') b.setAttribute('aria-haspopup', 'dialog'); else b.setAttribute('aria-current', i.key === nav.on ? 'page' : 'false');
      kids.push(b);
    }
    for (const k of kids) if (k.className === 'subnav-sep') k.setAttribute('aria-hidden', 'true');
    core.subnavEl.replaceChildren(...kids);
    if (had) core.subnavEl.querySelector(`[data-orb-arg="${had}"]`)?.focus?.({ preventScroll: true });
  }
  /* 커뮤니티는 화면이 지금 방 위에 열어 컨트롤러의 장면에 없다. 서 있는 동안 머리 아래 한 줄은 「‹ 밑에 있는 것 | 커뮤니티」다(한 목록 설계 4-3 판 2) */
  core.navNow = null; core.navUnder = '';
  function syncSubnav() { const under = core.navNow?.here || core.navUnder; renderSubnav(under && core.cmRoom.isOpen() ? { back: { key: 'community', label: under }, here: '커뮤니티' } : core.navNow); }
  const placeBtns = new Map();
  function renderPlaces(list) {
    const on = Array.isArray(list) && list.length > 0;
    if (on) { if (stageEl.dataset.places !== '1') stageEl.dataset.places = '1'; } else if ('places' in stageEl.dataset) delete stageEl.dataset.places;
    if (core.placesEl.hidden !== !on) core.placesEl.hidden = !on;
    if (!on) return;
    for (const p of list) {
      let b = placeBtns.get(p.key);
      if (!b) {
        b = core.button('place', '', { 'data-orb-act': 'place', 'data-orb-arg': p.key, 'aria-keyshortcuts': `Control+${placeBtns.size + 1}` });
        b.append(doc.createElement('span'), doc.createElement('b'));
        placeBtns.set(p.key, b);
        core.placesEl.append(b);
      }
      const [name, n] = b.children;
      core.setText(name, p.label);
      core.setText(n, p.count ? String(p.count) : '');
      if (n.hidden !== !p.count) n.hidden = !p.count;
      if (p.current) { if (b.getAttribute('aria-current') !== 'page') b.setAttribute('aria-current', 'page'); } else if (b.hasAttribute('aria-current')) b.removeAttribute('aria-current');
      if (b.getAttribute('aria-label') !== p.name) b.setAttribute('aria-label', p.name);
    }
  }
  /* 열린 것을 닫은 뒤 초점이 돌아갈 머리의 자리: 지금 탭, 탭이 없으면 구 */
  const placeHome = () => [...placeBtns.values()].find(b => b.hasAttribute('aria-current') && isVisible(b)) || app.orbBtn;
  let moreKey = '', officeDrawn = false, officeAccount = null;
  const moreRowEl = key => (core.moreRoom.hidden ? null : [...core.moreList.querySelectorAll('button')].find(b => b.dataset.orbArg === key) || null);
  function moreRowOf(i) {
    const li = doc.createElement('li'), b = core.button(i.count ? 'mo-row new' : 'mo-row', '', { 'data-orb-act': 'more', 'data-orb-arg': i.key });
    const t = doc.createElement('span');
    t.append(Object.assign(doc.createElement('b'), { textContent: i.label }), Object.assign(doc.createElement('small'), { textContent: i.line }));
    b.append(t, i.keys ? Object.assign(doc.createElement('kbd'), { textContent: i.keys }) : chevron('M1 1l4 4-4 4', 'mo-chev'));
    b.setAttribute('aria-label', `${i.label}, ${i.line}`);
    li.append(b);
    return li;
  }
  function renderMore(m, account = null) {
    const open = !!m && m.open === true;
    if (open) { if (stageEl.dataset.more !== '1') stageEl.dataset.more = '1'; } else if ('more' in stageEl.dataset) delete stageEl.dataset.more;
    if (core.moreRoom.hidden !== !open) { core.moreRoom.hidden = !open; if (!open) core.officeView.away(); }
    // 사무실 장면이 걷히거나(로그아웃, 다른 층), 열렸는데 장면이 없거나, 계정이 바뀌면 앞 계정의 사무실 글을 숨긴 채 남기지 않고 지운다(카본 검수 B1)
    if (officeDrawn && (!m || (open && !m.office) || account !== officeAccount)) { core.officeView.clear(); officeDrawn = false; }
    officeAccount = account;
    if (!m) { if (moreKey) { moreKey = ''; core.moreList.replaceChildren(); } return; }
    // 사무실 장면은 방이 열렸을 때만 온다(조정기가 닫힌 방의 장면을 짓지 않는다)
    if (open && m.office) { core.officeView.render(m.office); officeDrawn = true; }
    const items = [...(m.items || []), { key: 'palette', label: '모든 곳 찾기', line: '이름이나 할 일로 찾기', count: 0, keys: 'Ctrl K' }];
    const key = JSON.stringify(items.map(i => [i.key, i.label, i.line, i.count]));
    if (key === moreKey) return;
    moreKey = key;
    // 열린 채 알림 수나 설명이 바뀌어 줄을 다시 지어도 자판 초점은 같은 줄에 남는다(카본 검수 A2)
    const fa = doc.activeElement, had = fa && core.moreList.contains(fa) ? fa.dataset.orbArg : null;
    core.moreList.replaceChildren(...items.map(moreRowOf));
    if (had) moreRowEl(had)?.focus?.({ preventScroll: true });
  }
  let shopAccount = null;
  function renderShop(sc, account = null) {
    const open = !!sc;
    if (account !== shopAccount) { shopAccount = account; core.shopView.clear(); }
    if (open) { if (stageEl.dataset.shop !== '1') stageEl.dataset.shop = '1'; } else if ('shop' in stageEl.dataset) delete stageEl.dataset.shop;
    if (core.shopRoom.hidden !== !open) core.shopRoom.hidden = !open;
    if (open) core.shopView.render(sc);
  }
  /* 가게 업무 한 자리(2026-12-22, solio-work-room.mjs). 읽고 적는 일은 방이 본체와 직접 한다. 로그인이 바뀌면(null 포함) 앞 계정의 주문과 적던 글을 먼저 지우고,
     다른 공간에 다녀오는 동안(undefined)에는 적던 견적을 그대로 둔다 */
  let workAccount = null;
  function renderWork(sc, account) {
    const open = !!sc;
    if (account !== undefined && account !== workAccount) { workAccount = account; core.workRoom.clear(); }
    if (open) { if (stageEl.dataset.work !== '1') stageEl.dataset.work = '1'; } else if ('work' in stageEl.dataset) delete stageEl.dataset.work;
    if (core.workEl.hidden !== !open) core.workEl.hidden = !open;
    if (open) core.workRoom.show({ account: workAccount, target: sc.target, data: sc.data }); else core.workRoom.hide();
  }
  /* 장부 한 자리(2026-12-19, solio-tax-book-view.mjs). 방은 움직이지 않고 안의 칸이 따로 스크롤한다. 계정이 바뀌면 앞 계정의 거래를 먼저 지운다 */
  let ledgerAccount = null;
  function renderLedger(sc, account = null) {
    const open = !!sc;
    if (account !== ledgerAccount) { ledgerAccount = account; core.ledgerView.clear(); }
    if (open) { if (stageEl.dataset.ledger !== '1') stageEl.dataset.ledger = '1'; } else if ('ledger' in stageEl.dataset) delete stageEl.dataset.ledger;
    if (core.ledgerRoom.hidden !== !open) core.ledgerRoom.hidden = !open;
    if (open) core.ledgerView.render(sc);
  }
  let statusKey = '';
  function renderStatus(sc) {
    const room = sc ? { health: app.health, visits: app.visits, rsi: app.rsi }[sc.on] : null;
    core.statusEl.hidden = !room;
    if (!room) return;
    const fa = doc.activeElement, had = fa && core.statusEl.contains(fa) ? fa.dataset.orbArg : null, moved = core.statusEl.parentNode !== room;
    if (moved) room.prepend(core.statusEl);
    const key = JSON.stringify([sc.on, sc.cells.map(c => [c.key, c.label, c.word, c.tone])]);
    if (key !== statusKey) {
      statusKey = key;
      core.statusEl.replaceChildren(...sc.cells.map(c => {
        const b = core.button('status-cell', '', { 'data-orb-act': 'status-cell', 'data-orb-arg': c.key, 'data-tone': c.tone });
        const name = doc.createElement('span'), word = doc.createElement('span');
        name.className = 'status-name'; name.textContent = c.label;
        word.className = 'status-word'; word.textContent = c.word;
        b.append(name, word);
        b.setAttribute('aria-current', c.key === sc.on ? 'true' : 'false');
        return b;
      }));
    } else if (!moved) return;
    if (had) core.statusEl.querySelector(`[data-orb-arg="${had}"]`)?.focus?.({ preventScroll: true });
  }
  function renderInbox(sc) {
    placeCommunity(sc);
    // 「찾기 (Ctrl+K)」 단추는 알림 단추와 같은 자리(솔리오 회원 앱 층)에서 선다. 그 폭만큼 「다음 일」 줄이 물러난다
    core.pkShown = !!sc;
    if (core.pkBtn.hidden !== !sc) core.pkBtn.hidden = !sc;
    if (!core.pkShown) core.pkView.close({ restore: false });
    const pw = core.pkShown && core.pkBtn.offsetWidth ? core.pkBtn.offsetWidth + 4 + 'px' : '';
    if (pw !== pkWidth) { pkWidth = pw; if (pw) stageEl.style.setProperty('--pk-w', pw); else stageEl.style.removeProperty('--pk-w'); }
    // 머리의 테마 전환 단추는 2026-12-06부터 세우지 않는다(머리가 붐비지 않게). 테마는 설정의 화면 테마와 Ctrl+K 팔레트에서 바꾼다
    if (!app.themeBtn.hidden) app.themeBtn.hidden = true;
    // 오른쪽 맨 끝의 「설정」: 솔리오 회원 앱 층에서 늘 선다. 설정 곁방이 열려 있으면 눌린 채로 보인다. 그 폭만큼 알림 · 커뮤니티 · 찾기가 물러난다
    if (core.setBtn.hidden !== !sc) core.setBtn.hidden = !sc;
    const setOpen = !!sc && core.setOn;
    if (core.setBtn.getAttribute('aria-expanded') !== String(setOpen)) core.setBtn.setAttribute('aria-expanded', String(setOpen));
    const sw = sc && core.setBtn.offsetWidth ? core.setBtn.offsetWidth + 6 + 'px' : '';
    if (sw !== setWidth) { setWidth = sw; if (sw) stageEl.style.setProperty('--set-w', sw); else stageEl.style.removeProperty('--set-w'); }
    const open = core.ibView.render(sc);
    if (open) { if (stageEl.dataset.inbox !== '1') stageEl.dataset.inbox = '1'; } else if ('inbox' in stageEl.dataset) {
      delete stageEl.dataset.inbox;
      // 가렸던 방을 바로 풀어 둔다. 이어서 서는 방(알림 설정 따위)이 이번 그리기에서 초점을 받을 수 있다
      if (stageEl.dataset.fan !== '1') for (const x of core.ibCovered) x.inert = false;
      core.ibCovered = [];
    }
    // 「할 일 N」 줄이 이 단추만큼 왼쪽으로 물러난다(solio-inbox.css)
    const w = sc && core.ibBtn.offsetWidth ? core.ibBtn.offsetWidth + 12 + 'px' : '';
    if (w !== ibWidth) { ibWidth = w; if (w) stageEl.style.setProperty('--ib-w', w); else stageEl.style.removeProperty('--ib-w'); }
  }
  /* 솔리오 「피드백 · 문의」 창(solio-feedback-view.mjs). 처음 열 때 세운다. 펼침과 알림함은 여는 쪽(orb-face.mjs openTalk)이 먼저 닫는다 */
  core.fbView = null;
  function openFeedback() {
    if (core.disposed || !options.solioFeedback) return false;
    let storage = null;
    try { storage = win.localStorage || null; } catch { storage = null; }
    // settle: 창이 이 앱 화면을 찍기 전에, 메뉴가 닫히며 줄어드는 구를 서둘러 끝내고(0.32초 안) 멎기를 기다린다(화면 사진, 12-18)
    if (!core.fbView) core.fbView = mountSolioFeedback({ doc, api: options.solioFeedback, storage, reduced: () => core.reduced(), onClose: () => onAction('feedback-closed'),
      settle: () => { if (!core.stage.moving) return null; core.stage.hurry(core.stage.pose); return new Promise(resolve => { const t0 = Date.now(), tick = () => (!core.stage.moving || Date.now() - t0 > 900 ? resolve() : win.setTimeout(tick, 30)); tick(); }); } });
    return core.fbView.open();
  }
  core.exTourDlg = null; core.exTourView = null;
  function renderExportTour(sc) {
    if (!sc) { if (core.exTourDlg?.open) core.exTourDlg.close(); core.exTourView?.render(null); return; }
    if (!core.exTourDlg) {
      core.exTourDlg = doc.createElement('dialog'); core.exTourDlg.className = 'ftour-dlg';
      const box = doc.createElement('div'); box.className = 'ftour-host'; core.exTourDlg.append(box);
      // Esc는 저장하지 않고 닫는다(다음에 열 때 다시 선다). 건너뛰기 단추는 두지 않는다
      core.exTourDlg.addEventListener('cancel', e => { e.preventDefault(); onAction('feature-tour', { act: 'tour-close' }); });
      root.append(core.exTourDlg);
      core.exTourView = mountFeatureTour(box, { doc, send: p => onAction('feature-tour', p) });
      core.exTourDlg.setAttribute('aria-labelledby', core.exTourView.titleId);
    }
    core.exTourView.render(sc);
    if (!core.exTourDlg.open) { try { core.exTourDlg.showModal(); } catch { core.exTourDlg.setAttribute('open', ''); } core.exTourView.focusHead(); }
  }
  /* 「솔리오 없이 이어 하기」 창(solio-export-view.mjs). 여닫는 차례는 피드백 창과 같다 */
  core.exView = null;
  function openExport() {
    if (core.disposed || !options.solioExport) return false;
    if (!core.exView) core.exView = mountSolioExport({ doc, api: options.solioExport, onClose: () => onAction('feedback-closed') });
    return core.exView.open();
  }
  /* 「내 모티프」 창(solio-motif-view.mjs). 여닫는 차례는 피드백 · 내보내기 창과 같다 */
  core.mtView = null;
  function openMotif() {
    if (core.disposed || !options.solioMotif) return false;
    if (!core.mtView) core.mtView = mountSolioMotif({ doc, api: options.solioMotif, onClose: () => onAction('feedback-closed') });
    return core.mtView.open();
  }
  /* 「Solio Pick」 창(solio-pick-arena.mjs mountPickRoom). 여닫는 차례는 모티프 창과 같다 */
  core.pkRoom = null;
  function openPick() {
    const api = desktopBridge('solioPick');
    if (core.disposed || !api) return false;
    // 로그인 계정이 바뀌어 닫히면 솔리오 상태 줄과 보이는 알림 줄에 닫힘 문구를 남긴다
    if (!core.pkRoom) core.pkRoom = mountPickRoom({ doc, api, onClose: () => onAction('feedback-closed'), onAuthClosed: msg => { if (msg) { core.setText(app.solioStatus, msg); if (ask?.note) core.setText(ask.note, msg); } } });
    return core.pkRoom.open();
  }
  /* 「솔리오 치프」 창(solio-chief-view.mjs). 여닫는 차례는 모티프 창과 같다. 산출물 방 이동은 컨트롤러가 맡는다 */
  core.chView = null;
  function openChief() {
    if (core.disposed || !options.solioChief) return false;
    if (!core.chView) core.chView = mountSolioChief({ doc, api: options.solioChief, onClose: () => onAction('feedback-closed'), onNavigateFeature: nav => onAction('chief-navigate', nav) });
    return core.chView.open();
  }
  /* 「가게 숏폼 제작」 창(solio-shortform-view.mjs). 여닫는 차례는 치프 창과 같다 */
  core.sfView = null;
  function openShortform() {
    if (core.disposed || !options.solioShortform) return false;
    if (!core.sfView) core.sfView = mountSolioShortform({ doc, api: options.solioShortform, onClose: () => onAction('feedback-closed') });
    return core.sfView.open();
  }
  /* 「SYNK 서재」 창(solio-books-view.mjs). 여닫는 차례는 피드백 창과 같다 */
  core.sbView = null;
  function openBooks() {
    if (core.disposed || !options.solioBooks) return false;
    // 「AI 직원에게 바로 실행」은 컨트롤러(orb-face.mjs booksRunRecipe)가 사무실로 옮긴다. 못 옮기면 서재 창이 요청문을 클립보드에 넣는다
    if (!core.sbView) core.sbView = mountSolioBooks({ doc, api: options.solioBooks, onClose: () => onAction('feedback-closed'), onRunRecipe: recipe => onAction('books-run-recipe', recipe) });
    return core.sbView.open();
  }

  // 다른 조각이 부르는 이름
  Object.assign(core, {
    renderWorkflowMap, placeWfTabs, dropBizplan, renderBizplan, lookAtRow, openCommunity, closeCommunity, renderCustom, dropDesign,
    renderDesign, openPalette, renderOneclick, syncSubnav, placeBtns, renderPlaces, placeHome, moreRowEl, renderMore, renderShop, renderLedger, renderWork,
    renderStatus, renderInbox, openFeedback, renderExportTour, openExport, openMotif, openPick, openChief, openShortform, openBooks,
  });

  // 다리를 잇고 하위 화면이나 조종기를 세우는 문장. 모든 조각의 이름이 실린 뒤 원래 차례로 돈다
  return function init() {
    /* 솔리오 유료 9(12-04): 워크플로우 방의 AI 협업 흐름 지도. 지도 탭이면 방의 예전 글(계기판 안내)을 가리고 지도를 보인다 */
    core.wfMapView = mountWorkflowMap($('[data-solio-workflow-map]'), { doc, send: payload => onAction('workflow-map', payload), topSlot: $('[data-runtime-bar="workflows"]') });
    /* 솔리오 「사업계획서 원클릭」 방(솔리오_사업계획서_원클릭_20261201 가 한 장). 처음 보일 때 solio-bizplan-view.mjs로 세우고, 보이면 열고 숨으면 닫는다.
       계정이 바뀌거나 회원이 아니게 되면 세운 방을 버린다(앞 계정의 판이 다음 계정의 첫 장에 남지 않게). 「‹ 솔리오」는 첫 화면(카드)으로 간다 */
    core.bizRoom = $('[data-room="solio-bizplan"]'); core.bizHost = $('[data-bizplan-host]'); core.todoWrap = $('[data-todo-wrap]');

    /* 솔리오 「처음 안내」(solio-firstrun-view.mjs). 처음 한 번만 카드 더미 맨 앞에 앞 카드 대신 선다. 끌어 놓은 계획서 파일만 컨트롤러로 넘긴다 */
    core.frEl = $('[data-firstrun]');
    /* 솔리오 「알림함」(solio-inbox-view.mjs). 머리 오른쪽 글자 단추와, 지금 방 위에 크게 서는 한 장이다. 뒤 방은 숨기지 않고 가린다(내린 자리와 펼친 것이 남게) */
    core.ibEl = $('[data-room="solio-inbox"]'); core.ibBtn = $('[data-inbox-btn]');
    core.ibView = mountSolioInbox(core.ibEl, core.ibBtn, { doc });
    /* 솔리오 「커뮤니티」(solio-community-view.mjs, 상태는 solio-community-room.mjs). 「알림」 바로 왼쪽의 글자 단추와, 지금 방 위에 서는 검정 방 한 장이다.
       알림함처럼 뒤 방은 숨기지 않고 가리며(내린 자리와 쓰던 글이 남게), Esc와 「돌아가기」로 돌아간다. 직원 규칙의 「커뮤니티에서 보기」도 이 방의 글로 바로 연다(openCommunity) */
    core.cmEl = $('[data-room="solio-community"]'); core.cmBtn = $('[data-community-btn]');
    core.cmApi = options.solioCommunity && typeof options.solioCommunity.readFeed === 'function' ? options.solioCommunity : null;
    core.cmRoom = createSolioCommunityRoom({ api: core.cmApi, changed: () => paintCommunity(),
      copy: text => { try { return Promise.resolve(win.navigator?.clipboard?.writeText?.(text)).then(() => true, () => false); } catch { return false; } },
      // 규칙 글의 「내 부서에 넣기」: 이미 검증된 직원 규칙 다리와 사무실 판을 그대로 쓴다(새 IPC 없음)
      rulesApi: options.officeRules && typeof options.officeRules.snapshot === 'function' ? options.officeRules : null,
      getDepartments: () => (Array.isArray(ocRoom?.office?.departments) ? ocRoom.office.departments : []),
      fetchDepartments: options.office && typeof options.office.snapshot === 'function' ? () => options.office.snapshot() : null,
      openRules: async (deptId, opts = {}) => {
        const idBefore = core.cmRoom.scene()?.modal?.modalId ?? null;
        const stillValid = () => !core.disposed && idBefore !== null && core.cmRoom.isOpen() && core.cmRoom.scene()?.modal?.modalId === idBefore;
        const ok = (await onAction('community-open-office', { kind: 'rules', deptId, tab: opts.tab, file: opts.file, stillValid })) === true;
        if (ok && core.cmRoom.isOpen()) closeCommunity({ focus: false, force: true });
        return ok;
      },
      openAddDepartment: async () => {
        const idBefore = core.cmRoom.scene()?.modal?.modalId ?? null;
        const stillValid = () => !core.disposed && idBefore !== null && core.cmRoom.isOpen() && core.cmRoom.scene()?.modal?.modalId === idBefore;
        const ok = (await onAction('community-open-office', { kind: 'add', stillValid })) === true;
        if (ok && core.cmRoom.isOpen()) closeCommunity({ focus: false, force: true });
        return ok;
      } });
    core.cmView = createSolioCommunityView(core.cmEl, payload => { if (payload?.act === 'cm-close') { closeCommunity({ focus: true, force: false }); return; } void core.cmRoom.handle(payload); }, doc);
    /* ── 원클릭 통합 허브(data-room="solio-oneclick")와 전역 명령 팔레트(Ctrl+K, solio-oneclick-hub-view.mjs). 솔리오_로비리디자인_20261206 설계 4절 ── */
    core.ocEl = $('[data-room="solio-oneclick"]'); core.pkEl = $('[data-command-palette]'); core.pkBtn = $('[data-palette-btn]'); core.subnavEl = $('[data-office-subnav]');
    // 이 자리는 「오늘」 한 목록(solio-today-list-view.mjs, 2026-12-15)이다. 왼쪽 줄과 오른쪽 자세히이고, 누름은 모두 조정기(solio-today-list-ctl.mjs)로 간다
    core.ocView = createTodayListView(core.ocEl, msg => { onAction('today-list', msg); }, doc, { reduced: () => core.reduced(), writer: createReplyView });
    // 같은 판 위에 얹히는 한 장씩 보기(solio-today-deck-view.mjs). 목록 자리에는 3D 방이 서고, 자세히가 카드가 된다
    core.dkView = createTodayDeckView(core.ocEl, msg => { onAction('today-list', msg); }, doc, { reduced: () => core.reduced() });
    // 이 창에서 복사하거나 붙여 넣은 글은 「복사한 글 알아서 넣기」가 받은 문의로 다시 열지 않는다(solio-copy-turn.mjs)
    core.copyNotes = noteOwnCopies(win, text => { onAction('own-copy', text); });
    // 글을 적고 계신 칸이 있는지. 받은 문의 카드의 칸은 세지 않는다: 비었으면 거기에 넣어 드리고, 적던 것이 있으면 카드가 마칠 때까지 기다린다
    core.typing = () => { const a = doc.activeElement; return !!a?.matches?.('textarea,select,[contenteditable="true"],input:not([type="checkbox"],[type="radio"],[type="button"],[type="file"],[type="range"])') && !a.closest('.tk'); };
    /* 셋째 축 「커스텀」의 목록 한 장(solio-custom-menu-view.mjs). 커스텀 목록(prog custom)이 열린 동안만 선다 */
    core.cuEl = $('[data-room="solio-custom"]');
    core.cuView = createCustomMenuView(core.cuEl, p => { onAction('custom-menu', p); }, doc, { reduced: () => core.reduced() });
    /* 넷째 축 앞 칸 「디자인실」(2026-12-08, solio-design-view.mjs). 다섯 방 가운데 하나가 열린 동안만 선다.
       계정이 바뀌거나 회원이 아니게 되면 세운 방을 버린다(앞 계정의 정본과 시안이 다음 계정에 남지 않게).
       판은 화면이 본체(solioCanon, solioDesign)에서 직접 읽는다. 다리를 넘겨받지 못한 옛 시작 화면이면 window.synkDesktop의 다리를 쓴다 */
    core.dsEl = $('[data-room="solio-design"]');
    core.setBtn = $('[data-settings-btn]');
    core.pkView = createCommandPaletteView(core.pkEl, { doc,
      model: () => ({ hub: productHub(pickHub(ocRoom?.oneclick || null, ocRoom?.pickOn === true), ocRoom?.productItems), checkupSubnav: ocRoom?.checkupSubnav || null, officeSubnav: ocRoom?.officeSubnav || null,
        place: ocRoom?.place || null, communityOn: cmShown, theme: core.lobbyTheme(), motifable: ocRoom?.motifable === true, exportable: ocRoom?.exportOn === true, shortformOn: ocRoom?.shortformOn === true,
        calmOn: ocRoom?.calmOn === true, subsOn: ocRoom?.subsOn === true, booksOn: !!ocRoom?.more?.items?.some(i => i.key === 'books'), workOn: ocRoom?.workOn === true, ledgerOn: ocRoom?.ledgerOn === true, revenueOn: ocRoom?.revenueOn === true, estimateOn: ocRoom?.estimateOn === true, accountOn: !!ocRoom?.more?.items?.some(i => i.key === 'account'),
        inboxCount: Number.isSafeInteger(ocRoom?.more?.count) ? ocRoom.more.count : 0, officeBots: !!ocRoom?.more, devCaps: ocRoom?.more?.bots?.caps || null }),
      run: r => onAction('oneclick-run', r) === true,
      // 팔레트가 열린 동안 네이티브 화면(워크플로우 계기판, 백업 엔진)을 내리고, 닫히면 곧바로 되돌린다(GPT 검수 GA3)
      onToggle: open => { if (!core.disposed) onAction('native-cover', open); },
      reduced: () => core.reduced() });
    /* 머리의 탭 셋(한 목록 설계 4-1). 지금 자리는 굵게와 아래 선, 오늘이 아닌 곳에서는 「오늘」 옆에 남은 할 일 수가 선다.
       단추는 한 번 지어 두고 글과 표시만 바꾼다(누른 탭의 초점이 남는다) */
    core.placesEl = $('[data-places-nav]');
    /* 사무실 방(봇 여섯, 2026-12-17 사무실 설계 4절). 본문은 사무실 뷰가 그리고, 옛 더 보기 줄 목록(이름과 한 줄 설명, 맨 아래 모든 곳 찾기)은
       목록 칸 맨 아래 발치로 옮겨 앉는다. 사무실 뷰의 누름과 키는 조정기의 office 처리기로 간다 */
    core.moreRoom = $('[data-room="solio-more"]'); core.moreList = $('[data-more-list]');
    core.officeView = createOfficeView($('[data-office-host]'), msg => { onAction('office', msg); }, doc, { reduced: () => core.reduced(), foot: core.moreList });
    /* 내 가게의 요약 한 장(한 목록 설계 4-2 판 2, solio-shop-view.mjs). 계정이 바뀌면 앞 계정의 글을 먼저 지운다 */
    core.shopRoom = $('[data-room="solio-shop"]');
    core.workEl = $('[data-room="solio-work"]');
    core.workRoom = createWorkRoom(core.workEl, { api: () => options.productBridges?.solioOps || null, onAction: (name, p) => onAction(name, p), doc });
    core.shopView = createShopView(core.shopRoom, (arg, values) => onAction('shop', values ? { arg, values } : arg), doc, { reduced: () => core.reduced() });
    core.ledgerRoom = $('[data-room="solio-ledger"]');
    core.ledgerView = createTaxBookView(core.ledgerRoom, msg => onAction('ledger', msg), doc, { reduced: () => core.reduced() });
    /* 사무실 「현황」의 세 칸(SNS 상태 · 방문자와 사이트 · 시스템 건강). 방의 본문은 예전 세 방 그대로이고, 이 줄이 지금 칸의 방 맨 위로 옮겨 앉는다.
       누른 칸의 방으로 줄이 옮겨 가도 초점은 누른 칸에 남는다 */
    core.statusEl = $('[data-status-cells]');
    /* 기능별 첫 진입 안내: 내 PC 진단 판 위와 작업 지침 내보내기 창 앞. 누르면 컨트롤러(feature-tour)가 저장한다 */
    core.pcTourView = mountFeatureTour($('[data-pc-tour]'), { doc, send: p => onAction('feature-tour', p) });
    core.frView = mountSolioFirstrun(core.frEl, { doc, onDrop: files => onAction('firstrun-drop', files), reduced: () => core.reduced() });
  };
}
