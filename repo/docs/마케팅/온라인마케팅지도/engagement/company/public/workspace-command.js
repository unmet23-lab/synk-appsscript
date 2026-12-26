'use strict';

// SYNK Workspace 전사 통합 빠른 검색 + 빠른 실행 (Ctrl+K · 2026-12-07)

const wscmdState = {
  query: '',
  kind: 'all',
  loading: false,
  error: '',
  serverItems: [],
  request: 0,
  timer: null,
};

const WSCMD_KIND_LABELS = {
  all: '전체',
  action: '빠른 실행',
  customer: '고객',
  project: '프로젝트',
  inquiry: '문의 접수',
  path: '유학 일정',
  lecture: '강의 일정',
  member: '사람',
  channel: '채널',
};

// 회사 안내 문서는 모두 LAB 학원 핸드북과 커리큘럼이라 2026-12-16에 오프라인 학원과 함께 걷어 냈다. 명령창에도 그 갈래가 없다.

// 명령창 줄 앞의 종류 그림(여섯째 판, 한 줄 40px). 제목 글자로 고르지 않는다(이름에 「운영」, 「강의」가 들어 있으면 엉뚱한 그림이 붙었다).
// 메뉴는 탭 이름으로 사이드바와 같은 그림을, 검색 결과는 종류로, 빠른 실행은 할 일 이름으로 고르고, 없으면 여는 그림이다
const WSCMD_TAB_GLYPHS = { home: 'office', crm: 'people', messenger: 'chat', social: 'sns', workroom: 'make', members: 'person', research: 'collect', path: 'flag', lectures: 'lecture', trainers: 'trainer', admin: 'admin', 'ops-approvals': 'approvals', 'origin-board': 'board', 'ops-health': 'health', settings: 'settings' };
const WSCMD_KIND_GLYPHS = { customer: 'people', project: 'film', inquiry: 'web', path: 'flag', lecture: 'lecture', member: 'person', channel: 'chat' };
const WSCMD_ACTION_GLYPHS = { 'daily-wrapup': 'wrap', 'crm-customers': 'people', 'crm-reminders': 'clock', 'new-project': 'film', 'origin-directive': 'flag', 'origin-board': 'board', 'ops-health': 'health', 'research-hub': 'collect', 'trainers-roster': 'trainer', 'trainers-postings': 'collect', 'trainers-new': 'trainer', 'my-stories': 'make', 'pulse-deep-search': 'search' };
function wscmdGlyph(name) {
  if (typeof workspaceShellGlyph !== 'function') return '';
  return `<span class="v6-cmd-g" aria-hidden="true">${workspaceShellGlyph(name || 'open')}</span>`;
}

function wscmdQuickActions() {
  const list = [];
  list.push({ id: 'daily-wrapup', title: '오늘 하루 마감 10초 요약', subtitle: '오늘 완료한 일과 내일 최우선 3건을 한 장으로 정리해요', badge: '실행' });
  if (typeof crmCanAccess === 'function' && crmCanAccess()) {
    list.push({ id: 'crm-customers', title: '고객 열기', subtitle: '통합 고객, 문의, 유학 상담, 광고 프로젝트', badge: '이동' });
    list.push({ id: 'crm-reminders', title: '방치 및 마감 리마인더 확인', subtitle: '72시간 무응답 시안, 24시간 지연 문의, 기한 임박 건', badge: '이동' });
  }
  if (typeof waFeature === 'function' && waFeature('clients') && !(typeof isViewer === 'function' && isViewer())) {
    list.push({ id: 'new-project', title: '새 광고 프로젝트 만들기', subtitle: '고객 탭의 광고 프로젝트 화면에서 새 의뢰를 접수해요', badge: '실행' });
  }
  const canOps = typeof waViewAllowed === 'function'
    ? waViewAllowed('ops-health')
    : (typeof isAdmin === 'function' && isAdmin() && !(typeof isDemoMode === 'function' && isDemoMode()));
  // 오리진 직통(12-07): 관리자 전용, 체험에는 없다. 화면 파일(origin-command.js)이 있을 때만 보인다.
  const canOrigin = typeof isAdmin === 'function' && isAdmin() && !(typeof isDemoMode === 'function' && isDemoMode())
    && (typeof waViewAllowed !== 'function' || waViewAllowed('origin-board'));
  if (canOrigin && typeof openOriginDirectiveModal === 'function') {
    list.push({ id: 'origin-directive', title: '오리진에 바로 지시하기', subtitle: '대표 지시를 오리진 요청함에 바로 등록해요', badge: '실행', keywords: '오리진 지시 요청 대표 지시 origin directive' });
  }
  if (canOrigin && typeof originBoardPage === 'function') {
    list.push({ id: 'origin-board', title: '오리진 현황판 열기', subtitle: '모바일과 웹에서 보낸 지시와 오리진 기획, 구현, 검수 진행 상황을 한눈에 봐요', badge: '이동', keywords: '오리진 현황판 판 기획 설계 구현 검수 origin board' });
  }
  if (canOps) {
    list.push({ id: 'ops-health', title: '운영 현황 열기', subtitle: '자동화, 워크플로우, 시스템 건강 이상 항목을 한눈에 봐요', badge: '이동' });
  }
  const canResearch = typeof opsrCanResearch === 'function'
    ? opsrCanResearch()
    : (typeof waViewAllowed === 'function' && waViewAllowed('research'));
  if (canResearch) {
    list.push({ id: 'research-hub', title: '수집함 열기', subtitle: '공유한 게시물, 수집 자료, 오늘 트렌드 통합 보기', badge: '이동' });
  }
  // ACADEMY 강사(12-18): 관리자만, 체험 화면에는 없다. 화면 파일(shift-trainers.js)이 있을 때만 보인다
  const canTrainers = typeof isAdmin === 'function' && isAdmin() && !(typeof isDemoMode === 'function' && isDemoMode())
    && typeof trainersPage === 'function' && (typeof waViewAllowed !== 'function' || waViewAllowed('trainers'));
  if (canTrainers) {
    list.push({ id: 'trainers-roster', title: '강사 명부 열기', subtitle: '출강할 강사의 과목, 지역, 강사료, 다음 할 일을 봐요', badge: '이동', keywords: '강사 명부 아카데미 강사 academy shift 시프트 출강' });
    list.push({ id: 'trainers-postings', title: '강사 모집 공고 열기', subtitle: '매일 모은 외부 강사 모집 공고와 우리 강사를 견줘 봐요', badge: '이동', keywords: '강사 모집 공고 출강 강사 채용 아카데미' });
    list.push({ id: 'trainers-new', title: '새 강사 추가', subtitle: '강사 명부에 새 강사를 적어요', badge: '실행', keywords: '강사 추가 새 강사 등록 명부' });
  }
  if (typeof waViewAllowed === 'function' && waViewAllowed('workroom', 'stories')) {
    list.push({ id: 'my-stories', title: '내 글감과 제보 열기', subtitle: '직접 올릴 소재와 독자 제보를 정리하는 화면으로 이동해요', badge: '이동' });
  }
  const night = typeof document !== 'undefined' && document.documentElement?.dataset?.lobbyTheme !== 'paper';
  list.push({ id: 'toggle-theme', glyph: night ? 'sun' : 'moon', title: night ? '흰 판(밝은 화면)으로 바꾸기' : '검정 판(어두운 화면)으로 바꾸기', subtitle: '워크스페이스 전체와 메신저 바탕 색을 바꿔요', badge: '설정' });
  if (typeof waFeature === 'function' && waFeature('clients') && typeof clientSearchOpen === 'function') {
    list.push({ id: 'pulse-deep-search', title: '광고 프로젝트 전체 본문 상세 검색', subtitle: '시안, 대화, 자료 파일명까지 깊게 찾아봐요', badge: '상세 검색' });
  }
  return list;
}

function wscmdLocalMenus(q) {
  const lower = q.trim().toLowerCase();
  const aliases = {
    // 메뉴 이름이 부서 이름으로 바뀐 뒤에도 손에 익은 옛 이름과 한글 발음으로 찾아지게 한다(2026-12-15 부서 이름)
    path: 'path 패스 라이프 상담 정착 유학 유학생',
    lectures: 'shift 시프트 아카데미 강의 특강',
    trainers: '강사 명부 강사 모집 공고 아카데미 강사 academy shift 시프트 출강 trainers',
    members: '사람 조직 직원',
    crm: '고객 고객관리 통합함 문의 유학 상담 프로젝트',
    research: '수집함 공유한 게시물 수집 자료 오늘 트렌드 팁 공모전',
    'ops-health': '운영 현황 자동화 워크플로우 계기판 시스템 건강 자기개선 rsi',
    'ops-approvals': '운영 승인함 승인 릴스 댓글 dm 패치 영업 팔로업 시안 헤르메스 텔레그램',
    'origin-board': '오리진 현황판 판 기획 설계 구현 검수 origin board 오리진 지시 요청 대표 지시 origin directive',
    admin: '관리자 권한 초대 계정',
    settings: '설정 비밀번호 알림',
  };
  const menus = [];
  if (typeof workspaceAvailableTabs === 'function') {
    for (const [id, rawLabel] of workspaceAvailableTabs()) {
      const label = typeof workspaceNavDisplayLabel === 'function' ? workspaceNavDisplayLabel(id, rawLabel) : rawLabel;
      menus.push({ id, title: label, subtitle: '주요 메뉴로 이동', badge: '메뉴' });
    }
  }
  if (typeof workspaceUtilityTabs === 'function') {
    for (const [id, label] of workspaceUtilityTabs()) {
      menus.push({ id, title: label, subtitle: '관리 및 안내 화면으로 이동', badge: '메뉴' });
    }
  }
  if (!lower) return menus.slice(0, 6);
  return menus.filter(m => `${m.title} ${m.id} ${aliases[m.id] || ''}`.toLowerCase().includes(lower)).slice(0, 8);
}

// 결과 칸 하나를 가리키는 열쇠: 빠른 실행 · 메뉴 · 검색 결과 주소 가운데 하나.
function wscmdItemKey(node) {
  if (!node?.dataset) return '';
  if (node.dataset.wscmdExec) return 'exec:' + node.dataset.wscmdExec;
  if (node.dataset.wscmdTab) return 'tab:' + node.dataset.wscmdTab;
  if (node.dataset.wscmdHref) return 'href:' + node.dataset.wscmdHref;
  return '';
}

function wscmdRenderResults() {
  const host = document.querySelector('#overlay [data-wscmd-results]');
  if (!host) return;
  // 늦게 온 검색 응답으로 다시 그려도 ↓로 옮긴 초점을 지킨다(검수 GD1): 같은 결과가 있으면 그 칸에, 없으면 같은 자리 칸에 초점을 돌려준다.
  const focused = document.activeElement && host.contains?.(document.activeElement) ? document.activeElement.closest?.('.wscmd-item') : null;
  const focusKey = focused ? wscmdItemKey(focused) : '';
  const focusIndex = focused ? [...host.querySelectorAll('.wscmd-item')].indexOf(focused) : -1;
  const q = wscmdState.query.trim();
  const kind = wscmdState.kind;
  const sections = [];

  if (kind === 'all' || kind === 'action') {
    const actions = wscmdQuickActions().filter(a => !q || `${a.title} ${a.subtitle} ${a.keywords || ''}`.toLowerCase().includes(q.toLowerCase()));
    if (actions.length) {
      sections.push(`<div class="wscmd-group">빠른 실행</div>` + actions.map(a =>
        `<button type="button" class="wscmd-item" data-wscmd-exec="${escape(a.id)}">${wscmdGlyph(a.glyph || WSCMD_ACTION_GLYPHS[a.id])}<span class="wscmd-item-main"><span class="wscmd-item-title">${escape(a.title)}</span><span class="wscmd-item-sub">${escape(a.subtitle)}</span></span><span class="wscmd-badge">${escape(a.badge)}</span></button>`
      ).join(''));
    }
    const menus = wscmdLocalMenus(q);
    if (menus.length) {
      sections.push(`<div class="wscmd-group">메뉴 이동</div>` + menus.map(m =>
        `<button type="button" class="wscmd-item" data-wscmd-tab="${escape(m.id)}">${wscmdGlyph(WSCMD_TAB_GLYPHS[m.id])}<span class="wscmd-item-main"><span class="wscmd-item-title">${escape(m.title)}</span><span class="wscmd-item-sub">${escape(m.subtitle)}</span></span><span class="wscmd-badge">${escape(m.badge)}</span></button>`
      ).join(''));
    }
  }

  if (q.length >= 1 && kind !== 'action') {
    const serverItems = wscmdState.serverItems.filter(item => item.kind !== 'guide');
    if (wscmdState.loading) {
      sections.push('<p class="wscmd-empty" role="status">워크스페이스 전체에서 찾고 있어요…</p>');
    } else if (wscmdState.error) {
      sections.push(`<p class="wscmd-empty" role="alert" data-ws-state="error">${escape(wscmdState.error)}</p>`);
    } else if (serverItems.length) {
      const grouped = new Map();
      for (const item of serverItems) {
        if (!grouped.has(item.kind)) grouped.set(item.kind, []);
        grouped.get(item.kind).push(item);
      }
      for (const [k, items] of grouped) {
        sections.push(`<div class="wscmd-group">${escape(WSCMD_KIND_LABELS[k] || k)}<span class="v6-gn">${items.length}</span></div>` + items.map(item =>
          `<button type="button" class="wscmd-item" data-wscmd-href="${escape(item.href || '/?tab=home')}">${wscmdGlyph(WSCMD_KIND_GLYPHS[k])}<span class="wscmd-item-main"><span class="wscmd-item-title">${escape(item.title || '')}</span>${item.subtitle ? `<span class="wscmd-item-sub">${escape(item.subtitle)}</span>` : ''}</span><span class="wscmd-badge">${escape(item.badge || WSCMD_KIND_LABELS[k] || '')}</span></button>`
        ).join(''));
      }
    } else {
      sections.push('<p class="wscmd-empty" data-ws-state="empty">일치하는 고객, 프로젝트, 문의, 동료 기록이 없어요.</p>');
    }
  }

  host.innerHTML = sections.join('') || '<p class="wscmd-empty">검색어를 입력하거나 위 빠른 실행을 골라 주세요.</p>';
  if (focused) {
    const items = [...host.querySelectorAll('.wscmd-item')];
    const again = items.find(node => wscmdItemKey(node) === focusKey) || (focusIndex >= 0 ? items[Math.min(focusIndex, items.length - 1)] : null);
    if (again) again.focus({ preventScroll: true });
    else document.querySelector('#overlay .wscmd-input input, #overlay [data-wscmd-input]')?.focus?.({ preventScroll: true });
  }
}

async function wscmdFetch() {
  const q = wscmdState.query.trim();
  const req = ++wscmdState.request;
  if (q.length < 1 || wscmdState.kind === 'action') {
    wscmdState.serverItems = [];
    wscmdState.loading = false;
    wscmdState.error = '';
    wscmdRenderResults();
    return;
  }
  wscmdState.loading = true;
  wscmdState.error = '';
  wscmdRenderResults();
  try {
    const qs = new URLSearchParams({ q, kind: wscmdState.kind === 'all' ? 'all' : wscmdState.kind });
    const data = await api('/api/workspace/search?' + qs.toString());
    if (req !== wscmdState.request) return;
    wscmdState.serverItems = Array.isArray(data.items) ? data.items : [];
  } catch (error) {
    if (error?.code === 'SESSION_CHANGED' || req !== wscmdState.request) return;
    wscmdState.error = error.message || '검색하지 못했어요.';
    wscmdState.serverItems = [];
  } finally {
    if (req === wscmdState.request) {
      wscmdState.loading = false;
      wscmdRenderResults();
    }
  }
}

function openWorkspaceCommand() {
  wscmdState.query = '';
  wscmdState.kind = 'all';
  wscmdState.serverItems = [];
  wscmdState.loading = false;
  wscmdState.error = '';
  wscmdState.request++;
  clearTimeout(wscmdState.timer);

  const filterTabs = [
    ['all', '전체'],
    ['action', '빠른 실행'],
    ['customer', '고객'],
    ['project', '프로젝트'],
    ['inquiry', '문의'],
    ['path', '유학 일정'],
    ['lecture', '강의 일정'],
    ['member', '사람'],
    ['channel', '채널'],
  ];

  modal('통합 빠른 검색', '고객, 프로젝트, 문의, 동료, 빠른 실행을 한 번에 찾아요.', `<div class="wscmd-wrap">
    <label class="wscmd-input">${typeof searchIcon === 'function' ? searchIcon() : ''}<input type="search" data-wscmd-input aria-label="전사 통합 검색" placeholder="고객 이름, 이메일, 프로젝트, 동료, 메뉴 검색…" autocomplete="off"></label>
    <div class="wscmd-filters" role="group" aria-label="검색 범위">${filterTabs.map(([id, label]) => `<button type="button" class="wscmd-pill${id === 'all' ? ' is-on' : ''}" aria-pressed="${id === 'all'}" data-wscmd-kind="${id}">${label}</button>`).join('')}</div>
    <div class="wscmd-results" data-wscmd-results aria-live="polite"></div>
    <div class="wscmd-foot">
      <span><kbd>↑</kbd><kbd>↓</kbd> 이동 <kbd>Enter</kbd> 열기 <kbd>Esc</kbd> 닫기</span>
      ${typeof waFeature === 'function' && waFeature('clients') && typeof clientSearchOpen === 'function' ? '<button type="button" class="text-button" data-wscmd-exec="pulse-deep-search">광고 프로젝트 상세 검색</button>' : ''}
    </div>
  </div>`, true);
  wscmdRenderResults();
}

function wscmdRunAction(actionId) {
  closeModal();
  if (actionId === 'daily-wrapup' && typeof crmOpenDailyWrapupModal === 'function') { void crmOpenDailyWrapupModal(); return; }
  if (actionId === 'crm-customers' && typeof crmOpen === 'function') { crmOpen('customers'); return; }
  if (actionId === 'crm-reminders' && typeof crmOpen === 'function') { crmOpen('reminders'); return; }
  if (actionId === 'new-project') {
    if (typeof clientDesk !== 'undefined') clientDesk.id = 'new';
    if (typeof crmOpen === 'function') crmOpen('projects');
    else { selectWorkspaceView('workroom', 'clients'); render(); }
    return;
  }
  if (actionId === 'origin-directive') { if (typeof openOriginDirectiveModal === 'function') openOriginDirectiveModal(); return; }
  if (actionId === 'origin-board') { selectWorkspaceView('origin-board'); render(); window.scrollTo(0, 0); return; }
  if (actionId === 'ops-health') { selectWorkspaceView('ops-health'); render(); return; }
  if (actionId === 'research-hub') { selectWorkspaceView('research'); render(); return; }
  if (actionId === 'trainers-roster' || actionId === 'trainers-postings') { selectWorkspaceView('trainers', actionId === 'trainers-postings' ? 'postings' : 'roster'); render(); return; }
  if (actionId === 'trainers-new') { if (typeof trainersNew === 'function') trainersNew(); return; }
  if (actionId === 'my-stories') { selectWorkspaceView('workroom', 'stories'); render(); return; }
  if (actionId === 'toggle-theme') {
    const cur = document.documentElement?.dataset?.lobbyTheme === 'paper' ? 'paper' : 'night';
    const next = cur === 'night' ? 'paper' : 'night';
    if (window.SynkLobbyTheme?.apply) window.SynkLobbyTheme.apply(next);
    else if (window.SynkLobbyTheme?.set) window.SynkLobbyTheme.set(next);
    else { document.documentElement.dataset.lobbyTheme = next; try { localStorage.setItem('synk.lobby.theme', next); } catch {} window.dispatchEvent(new CustomEvent('synk:lobby-theme', { detail: { theme: next } })); }
    notify(next === 'night' ? '검정 판으로 바꿨습니다.' : '흰 판으로 바꿨습니다.');
    return;
  }
  if (actionId === 'pulse-deep-search' && typeof clientSearchOpen === 'function') {
    clientSearchOpen();
  }
}

document.addEventListener('input', event => {
  if (!event.target.matches?.('[data-wscmd-input]')) return;
  wscmdState.query = event.target.value;
  wscmdState.request++;
  wscmdState.serverItems = [];
  wscmdState.error = '';
  const needsServer = wscmdState.query.trim().length >= 1 && wscmdState.kind !== 'action';
  wscmdState.loading = needsServer;
  wscmdRenderResults();
  clearTimeout(wscmdState.timer);
  if (needsServer) {
    wscmdState.timer = setTimeout(() => { void wscmdFetch(); }, 200);
  }
});

document.addEventListener('click', event => {
  const target = event.target.closest?.('[data-wscmd-kind],[data-wscmd-exec],[data-wscmd-tab],[data-wscmd-href]');
  if (!target || typeof state === 'undefined' || !state.user) return;
  if (target.hasAttribute('data-wscmd-kind')) {
    wscmdState.kind = target.dataset.wscmdKind || 'all';
    document.querySelectorAll('#overlay [data-wscmd-kind]').forEach(btn => {
      const on = btn.dataset.wscmdKind === wscmdState.kind;
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-pressed', String(on));
    });
    wscmdState.request++;
    wscmdState.serverItems = [];
    wscmdState.error = '';
    clearTimeout(wscmdState.timer);
    wscmdRenderResults();
    void wscmdFetch();
    return;
  }
  if (target.hasAttribute('data-wscmd-exec')) {
    wscmdRunAction(target.dataset.wscmdExec);
    return;
  }
  if (target.hasAttribute('data-wscmd-tab')) {
    closeModal();
    selectWorkspaceView(target.dataset.wscmdTab);
    render();
    window.scrollTo(0, 0);
    return;
  }
  if (target.hasAttribute('data-wscmd-href')) {
    const href = target.dataset.wscmdHref;
    closeModal();
    if (typeof crmNavigateHref === 'function') crmNavigateHref(href);
    else location.assign(href);
  }
});

document.addEventListener('keydown', event => {
  if (event.isComposing || event.keyCode === 229) return;
  const input = document.querySelector('#overlay [data-wscmd-input]');
  if (!input) return;
  if (!['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key)) return;
  const items = [...document.querySelectorAll('#overlay .wscmd-item')];
  if (!items.length) return;
  const idx = items.indexOf(document.activeElement);
  if (event.key === 'Enter' && document.activeElement === input) {
    if (wscmdState.loading) return;
    event.preventDefault();
    items[0].click();
    return;
  }
  if (event.key !== 'Enter') {
    event.preventDefault();
    const next = idx < 0 ? (event.key === 'ArrowDown' ? 0 : items.length - 1) : (idx + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    items[next].focus();
  }
});
