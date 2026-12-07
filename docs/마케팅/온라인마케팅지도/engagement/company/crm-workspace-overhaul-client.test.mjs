import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const baseUrl = new URL('./public/', import.meta.url);
const readPublic = name => readFileSync(new URL(name, baseUrl), 'utf8');

function esc(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function makeBaseContext(overrides = {}) {
  const listeners = {};
  const modals = [];
  const notices = [];
  const apiCalls = [];
  const context = vm.createContext({
    console, Date, Intl, URL, URLSearchParams, Map, Set, Array, Object, Promise, JSON, Number, String, Boolean, Math, RegExp, Error, structuredClone,
    setTimeout: (fn) => { fn._t = 1; return 1; },
    clearTimeout() {},
    requestAnimationFrame(fn) { fn(); },
    queueMicrotask(fn) { Promise.resolve().then(fn); },
    escape: esc,
    icon: name => `<svg data-icon="${name}"></svg>`,
    button: (label, action, _ic = '', cls = '', attrs = '') => `<button type="button" class="btn ${cls}" data-action="${action}" ${attrs}>${esc(label)}</button>`,
    roleLabel: role => ({ admin: '관리자', manager: '팀장', member: '직원', viewer: '보기 전용' }[role] || role),
    isAdmin: () => context.state.user?.role === 'admin',
    isViewer: () => context.state.user?.role === 'viewer',
    canManageTeam: () => ['admin', 'manager'].includes(context.state.user?.role),
    companyAuthSnapshot: () => ({ userId: context.state.user?.id || null, generation: 1 }),
    companyAuthCurrent: snap => snap?.userId === context.state.user?.id,
    companyAuthChanged: () => Object.assign(new Error('session changed'), { code: 'SESSION_CHANGED' }),
    waFeature: () => true,
    waViewAllowed: () => true,
    waMembershipText: () => '관리자 전체 회사',
    waFields: () => '<div data-wa-fields>소속 필드</div>',
    waMemberModal: () => {},
    selectWorkspaceView: (tab, section) => { context.state.tab = tab; context.lastSection = section; },
    render: () => { context.renders = (context.renders || 0) + 1; },
    notify: msg => notices.push(msg),
    modal: (title, subtitle, body) => { context.state.modalRequest++; modals.push({ title, subtitle, body }); },
    closeModal: () => { modals.push({ closed: true }); },
    loadState: async () => {},
    api: async (path, body) => {
      apiCalls.push({ path, body });
      if (typeof overrides.onApi === 'function') return overrides.onApi(path, body);
      return {};
    },
    location: new URL('http://localhost:4191/?tab=crm&section=customers'),
    history: { replaceState() {} },
    navigator: { clipboard: { writeText: async () => {} } },
    window: { scrollX: 0, scrollY: 0, scrollTo() {}, addEventListener() {} },
    overlay: { querySelector: () => null },
    document: {
      activeElement: null,
      visibilityState: 'visible',
      body: { classList: { toggle() {} } },
      documentElement: { style: { setProperty() {}, removeProperty() {} }, dataset: {} },
      addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => [],
    },
    state: {
      user: { id: 'admin-1', name: '대표', role: 'admin', teamId: 't1' },
      tab: 'crm',
      modalRequest: 0,
      data: {
        members: [
          { id: 'admin-1', name: '대표', role: 'admin', active: true, teamId: 't1', organization: { brands: ['PULSE', 'SHIFT'], jobTitle: '총괄', responsibilities: '기획, 운영' } },
          { id: 'staff-2', name: '김민수', role: 'member', active: true, teamId: 't1', organization: { brands: ['PATH'], jobTitle: '유학 상담', responsibilities: '비자 안내' }, absence: { active: true, backupUserId: 'admin-1', backupName: '대표', returnDate: '2026-12-20', reason: '연차 휴가', counts: { projects: 2, reviewerProjects: 0, pathCases: 1, companyWork: 1, channels: 0 } } }
        ],
        teams: [{ id: 't1', name: '운영팀', active: true, memberCount: 2 }]
      }
    },
    ...overrides
  });
  return { context, listeners, modals, notices, apiCalls };
}

test('crm-hub renders 360 customer card, multilingual reminders, AI assist bar and messenger clip modal', async () => {
  const hashedKey = 'email:0123456789abcdef01234567';
  const { context, modals } = makeBaseContext({
    onApi: async path => {
      if (path === '/api/crm/customers') return { items: [{ key: hashedKey, displayName: '성수카페 사장님', email: 'boss@cafe.kr' }] };
      return {};
    }
  });
  vm.runInContext(readPublic('crm-hub.js'), context);
  context._seedCustomer = {
    key: hashedKey,
    displayName: '성수카페 <사장님>',
    email: 'boss@cafe.kr',
    waitingSince: '2026-12-06T03:00:00Z',
    waitingHours: 5,
    counts: { inquiries: 1, projects: 1, pathCases: 0, notes: 0 },
    tags: ['단골'],
    journey: { track: 'business', stages: [{ id: 'inquiry', label: '문의 접수', done: true }, { id: 'marketing', label: '엔터 마케팅 광고', done: false }] },
    brandKit: { consented: true, brandName: '성수카페', toneNote: '친근하고 깔끔한 톤', colors: ['#1C1B18', '#FED027'] },
    timeline: [{ id: 'inq:1', source: '홈페이지 문의', kind: 'inquiry', title: '홍보 영상 문의', summary: '숏폼 3편 문의드립니다', at: '2026-12-06T03:00:00Z' }]
  };
  vm.runInContext(`
    crmHubState.userId = 'admin-1';
    crmHubState.identity = 'admin-1:admin';
    crmHubState.customersLoaded = true;
    crmHubState.customers = [_seedCustomer];
    crmHubState.selectedKey = '${hashedKey}';
    crmHubState.detail = _seedCustomer;
  `, context);

  const html = vm.runInContext('crmHubPage()', context);
  assert.match(html, /성수카페 &lt;사장님&gt;/);
  assert.doesNotMatch(html, /성수카페 <사장님>/);
  assert.match(html, /crm-stage is-done">문의 접수/);
  assert.match(html, /crm-stage is-todo">엔터 마케팅 광고/);
  assert.match(html, /aria-pressed="true"/);
  assert.doesNotMatch(html, /data-crm-assist="polish" data-crm-target="customer-summary"/);
  assert.match(html, /5시간 대기/);
  assert.match(html, /친근하고 깔끔한 톤/);
  assert.match(html, /AI 빠른 도우미/);

  // Multilingual reminder switching
  vm.runInContext(`
    crmHubState.section = 'reminders';
    crmHubState.remindersLoaded = true;
    crmHubState.reminders = [{
      id: 'rem-1', kind: 'pulse_preview_idle', title: '시안 확인 리마인더', reason: '3일 경과',
      customerName: '성수카페', drafts: { ko: '안녕하세요 시안 확인 부탁드려요', mn: 'Сайн байна уу', en: 'Hello preview ready' }
    }];
  `, context);
  const remKo = vm.runInContext('crmHubPage()', context);
  assert.match(remKo, /안녕하세요 시안 확인 부탁드려요/);
  vm.runInContext('crmHubState.reminderLangs["rem-1"] = "mn";', context);
  const remMn = vm.runInContext('crmHubPage()', context);
  assert.match(remMn, /Сайн байна уу/);

  // Messenger clip modal opens cleanly
  await vm.runInContext('crmOpenMessengerClipModal({ id:"m1", channelId:"c1", channelName:"영업방", authorName:"민수", body:"성수카페 로고 수정 요청" })', context);
  assert.equal(modals.at(-1).title, '고객 기록에 대화 붙이기');
  assert.match(modals.at(-1).body, /성수카페 로고 수정 요청/);
});

test('ops-research unifies admin ops health and research hub while blocking non-admins from ops health', () => {
  const { context } = makeBaseContext({
    automationHealthPanel: () => '<div data-hosted="automation">자동화</div>',
    workflowBoardPage: () => '<div data-hosted="workflows">워크플로우</div>',
    rsiHealthPage: () => '<div data-hosted="rsi">시스템건강</div>',
    tipSharesPage: () => '<div data-hosted="tips">공유게시물</div>',
    collectedPage: () => '<div data-hosted="collected">수집자료</div>',
    wrTrends: () => '<div data-hosted="trends">오늘트렌드</div>',
  });
  vm.runInContext(readPublic('ops-research.js'), context);
  context.state.tab = 'ops-health';
  const adminOps = vm.runInContext('opsHealthPage()', context);
  assert.match(adminOps, /운영 현황/);
  assert.match(adminOps, /한눈에 \(이상 먼저\)/);
  vm.runInContext('opsResearchState.opsSection = "automation";', context);
  const adminAuto = vm.runInContext('opsHealthPage()', context);
  assert.match(adminAuto, /data-hosted="automation"/);

  context.state.user.role = 'member';
  const memberOps = vm.runInContext('opsHealthPage()', context);
  assert.match(memberOps, /관리자만 볼 수 있어요/);
  assert.doesNotMatch(memberOps, /data-hosted="automation"/);

  context.state.tab = 'research';
  const researchHtml = vm.runInContext('researchHubPage()', context);
  assert.match(researchHtml, /수집함/);
  assert.match(researchHtml, /data-hosted="trends"/);
});

test('member-organization renders 2026-12-07 brand names, absence badge, and 4-tab admin side sheet with handoff/restore', () => {
  const { context, modals } = makeBaseContext();
  context.state.tab = 'members';
  vm.runInContext(readPublic('member-organization.js'), context);
  const pageHtml = vm.runInContext('organizationPage()', context);
  assert.match(pageHtml, /아카데미/);
  assert.match(pageHtml, /엔터 마케팅/);
  assert.match(pageHtml, /라이프/);
  assert.match(pageHtml, /부재 중 \(대리 대표\)/);

  // Open side sheet on absent member -> 4 tabs + active handoff tab
  vm.runInContext('organizationDetail("staff-2", { tab: "handoff" })', context);
  const sheet = modals.at(-1);
  assert.match(sheet.body, /업무 정보/);
  assert.match(sheet.body, /소속 권한/);
  assert.match(sheet.body, /성과 담당/);
  assert.match(sheet.body, /복귀 완료 및 담당 일괄 원복/);

  // Open side sheet on active member -> bulk handoff form
  vm.runInContext('organizationDetail("admin-1", { tab: "handoff" })', context);
  const activeSheet = modals.at(-1);
  assert.match(activeSheet.body, /data-org-handoff-form/);
  assert.match(activeSheet.body, /부재 설정 및 담당 일괄 인계/);
});

test('maker-tools slims primary switch to core tools with collapsible auxiliary checks and moved-tool banner', () => {
  const { context } = makeBaseContext({
    studioPage: () => '<div>제작상황판</div>',
    creatorSourcesPanel: () => '<div>승인자료</div>',
    publishCheckPanel: () => '<div>게시전점검</div>',
    websiteInquiriesPanel: () => '<div>문의접수</div>',
  });
  vm.runInContext(readPublic('maker-tools.js'), context);
  const defaultSwitch = vm.runInContext('mtSwitch("productions")', context);
  assert.match(defaultSwitch, /data-maker-tool="productions"/);
  assert.match(defaultSwitch, /data-maker-tool="sources"/);
  assert.match(defaultSwitch, /보조 점검 도구 \+4/);
  assert.doesNotMatch(defaultSwitch, /data-maker-tool="subtitles"/);

  // Opening an auxiliary tool keeps active auxiliary tab visible even while collapsed, and toggling expands all
  const auxSwitch = vm.runInContext('mtSwitch("subtitles")', context);
  assert.match(auxSwitch, /data-maker-tool="subtitles"/);
  assert.match(auxSwitch, /보조 점검 도구 \+4/);
  const expandedSwitch = vm.runInContext('makerTools.showAux = true; mtSwitch("subtitles")', context);
  assert.match(expandedSwitch, /보조 점검 접기/);

  // Opening a moved tool shows friendly redirect banner to new home
  const movedSwitch = vm.runInContext('mtSwitch("inquiries")', context);
  assert.match(movedSwitch, /문의 접수 열기/);
});

test('client-projects renders inline AI assist and performance 1-page share card inside compressed ship tab', () => {
  const { context } = makeBaseContext({
    wr: { view: 'clients' },
    crmAssistBarHtml: ({ target }) => `<div data-mock-assist="${target}">AI 빠른 도우미</div>`
  });
  context.state.tab = 'crm';
  context.crmHubState = { section: 'projects' };
  vm.runInContext(readPublic('client-project-screen-plan.js'), context);
  vm.runInContext(readPublic('client-project-screen.js'), context);
  vm.runInContext(readPublic('client-projects.js'), context);

  const pid = '11111111-1111-4111-8111-111111111111';
  context._pid = pid;
  vm.runInContext(`
    clientDesk.userId = 'admin-1';
    clientDesk.id = _pid;
    clientDesk.workflowLoaded = true;
    clientDesk.data = {
      canWrite: true,
      members: [{ id: 'admin-1', name: '대표' }],
      reviewers: [],
      stages: { delivered: '납품', archived: '보관' },
      projects: [{ id: _pid, revision: 1, title: '카페 홍보 숏폼', customerName: '성수카페', ownerId: 'admin-1', ownerName: '대표', stage: 'delivered', messages: [], versions: [] }]
    };
  `, context);
  const html = vm.runInContext('cdDetail(clientDesk.data.projects[0], clientDesk.data)', context);
  assert.match(html, /data-mock-assist="client-reply"/);
  assert.match(html, /고객에게 성과 한 장 공유/);
  assert.match(html, /data-client-form="perf-share"/);
  assert.match(html, /data-cps-tab="ship"/);
});

test('workspaceToolsDrawer renders positive crmNavBadgeCount without ReferenceError and non-production staff can access workroom stories', () => {
  const { context } = makeBaseContext({
    state: {
      user: {
        id: 'lab-1',
        name: '교사',
        role: 'member',
        workspaceAccess: {
          configured: true,
          admin: false,
          legacy: false,
          features: ['teaching'],
          memberships: [{ company: 'LAB', role: 'teacher' }],
          duties: [],
          companies: ['LAB'],
        },
      },
      data: { workspaceCatalog: { companies: [{ id: 'LAB', name: 'LAB', features: ['teaching'], roles: [['teacher', '강사']] }], duties: [], classification: [] } },
      tab: 'home',
      workspaceToolsOpen: false,
      reportRequest: 0,
      loading: false,
    },
    isAdmin: () => false,
    isViewer: () => false,
    isDemoMode: () => false,
    staffStoriesSection: () => '<section data-staff-stories>내 글감 목록</section>',
    pageHeading: (_k, title) => `<h1>${title}</h1>`,
    crmNavBadgeCount: () => 5,
    crmCanAccess: () => true,
  });
  vm.runInContext(readPublic('workspace-access.js'), context);
  vm.runInContext(readPublic('workspace.js'), context);
  vm.runInContext(readPublic('workroom.js'), context);

  // crmNavBadgeCount > 0 시 ReferenceError 없이 서랍 배지 렌더
  const drawerHtml = vm.runInContext('workspaceToolsDrawer(false)', context);
  assert.match(drawerHtml, /data-crm-nav-count[^>]*>5<\/b>/);
  assert.match(drawerHtml, /긴급 5건/);

  // B안 일관성: 작업실 핵심 기능이 없는 LAB 강사도 로그인 상태면 waWorkroomViews()=['stories'], waViewAllowed('workroom','')=true, waViewAllowed('workroom','stories')=true
  assert.deepEqual(Array.from(vm.runInContext('waWorkroomViews()', context)), ['stories']);
  assert.equal(vm.runInContext("waViewAllowed('workroom', '')", context), true);
  assert.equal(vm.runInContext("waViewAllowed('workroom', 'stories')", context), true);
  assert.equal(vm.runInContext("waWorkroomViewAllowed('desk')", context), false);
  vm.runInContext("state.tab = 'workroom'; wr.view = 'desk'; waNormalizeView()", context);
  assert.equal(context.state.tab, 'workroom');
  assert.equal(vm.runInContext('wr.view', context), 'stories');
  vm.runInContext("selectWorkspaceView('workroom', 'stories')", context);
  assert.equal(context.state.tab, 'workroom');
  assert.equal(vm.runInContext('wr.view', context), 'stories');
  assert.match(vm.runInContext('contentWorkroomPage()', context), /data-staff-stories/);

  // clients 전용 직원은 waWorkroomViews에 ['clients','stories']가 함께 열리고, 초기 desk나 임의 section 상태여도 clients로 보정돼 home으로 튕기지 않음
  context.state.user.workspaceAccess.features = ['clients'];
  assert.deepEqual(Array.from(vm.runInContext('waWorkroomViews()', context)), ['clients', 'stories']);
  assert.equal(vm.runInContext("waViewAllowed('workroom', '')", context), true);
  assert.equal(vm.runInContext("waViewAllowed('workroom', 'stories')", context), true);
  vm.runInContext("state.tab = 'workroom'; wr.view = 'unknown-section'; waNormalizeView()", context);
  assert.equal(context.state.tab, 'workroom');
  assert.equal(vm.runInContext('wr.view', context), 'clients');
  vm.runInContext("state.tab = 'workroom'; wr.view = 'desk'; waNormalizeView()", context);
  assert.equal(context.state.tab, 'workroom');
  assert.equal(vm.runInContext('wr.view', context), 'clients');
  vm.runInContext("selectWorkspaceView('workroom', 'stories')", context);
  assert.equal(context.state.tab, 'workroom');
  assert.equal(vm.runInContext('wr.view', context), 'stories');
  assert.match(vm.runInContext('contentWorkroomPage()', context), /data-staff-stories/);
});

test('crmNavBadgeCount honors urgentLoaded=true with zero count and crmAssistBarHtml scopes result to active itemKey', () => {
  const { context } = makeBaseContext({
    websiteInquiryState: { selected: 'inq-1', data: { items: [] } },
  });
  vm.runInContext(readPublic('crm-hub.js'), context);
  vm.runInContext(`
    crmSyncIdentity();
    crmHubState.reminders = [{ id: 'r1' }, { id: 'r2' }];
    crmHubState.remindersLoaded = true;
    crmHubState.urgentLoaded = false;
    crmHubState.urgentCount = 0;
  `, context);
  assert.equal(vm.runInContext('crmNavBadgeCount()', context), 2);
  vm.runInContext('crmHubState.urgentLoaded = true; crmHubState.urgentCount = 0;', context);
  assert.equal(vm.runInContext('crmNavBadgeCount()', context), 0, 'urgentLoaded 이후 urgentCount=0이면 reminders.length로 폴백하지 않음');

  vm.runInContext(`
    crmHubState.assistResult = { target: 'inquiry-draft', itemKey: 'inq-1', identity: crmHubState.identity, text: '문의 1 요약', note: '' };
  `, context);
  assert.match(vm.runInContext("crmAssistBarHtml({ target: 'inquiry-draft' })", context), /문의 1 요약/);
  context.websiteInquiryState.selected = 'inq-2';
  assert.doesNotMatch(vm.runInContext("crmAssistBarHtml({ target: 'inquiry-draft' })", context), /문의 1 요약/, '다른 문의 선택 시 이전 항목 요약이 노출되면 안 됨');
});

test('role x tab/section access matrix aligns waViewAllowed, selectWorkspaceView, and single workspaceCrmBadge across side/tabbar/drawer', () => {
  const cases = [
    { name: 'admin', role: 'admin', demo: false, features: ['production', 'clients', 'teaching', 'path', 'lectures', 'social', 'pages'], allow: { crm: true, research: true, 'ops-health': true, tips: true, 'workroom:stories': true, 'workroom:desk': true } },
    { name: 'producer', role: 'member', demo: false, features: ['production', 'clients'], allow: { crm: true, research: true, 'ops-health': false, tips: false, 'workroom:stories': true, 'workroom:desk': true } },
    { name: 'lab-only', role: 'member', demo: false, features: ['teaching'], allow: { crm: true, research: false, 'ops-health': false, tips: false, 'workroom:stories': true, 'workroom:desk': false } },
    { name: 'clients-only', role: 'member', demo: false, features: ['clients'], allow: { crm: true, research: false, 'ops-health': false, tips: false, 'workroom:stories': true, 'workroom:desk': false } },
    { name: 'demo-admin', role: 'admin', demo: true, features: ['production', 'clients'], allow: { crm: false, research: false, 'ops-health': false, tips: false, 'workroom:stories': false, 'workroom:desk': true } },
  ];
  for (const c of cases) {
    const { context } = makeBaseContext({
      state: {
        user: {
          id: `u-${c.name}`,
          name: c.name,
          role: c.role,
          workspaceAccess: { configured: true, admin: c.role === 'admin', legacy: false, features: c.features, memberships: [], duties: [], companies: [] },
        },
        data: { workspaceCatalog: { companies: [], duties: [], classification: [] } },
        tab: 'home',
        workspaceToolsOpen: false,
        reportRequest: 0,
        loading: false,
      },
      isAdmin: () => c.role === 'admin',
      isViewer: () => false,
      isDemoMode: () => c.demo,
    });
    vm.runInContext(readPublic('workspace-access.js'), context);
    vm.runInContext(readPublic('ops-research.js'), context);
    vm.runInContext(readPublic('crm-hub.js'), context);
    vm.runInContext(readPublic('workroom.js'), context);
    vm.runInContext(readPublic('workspace.js'), context);
    vm.runInContext('crmSyncIdentity(); crmHubState.urgentLoaded = true; crmHubState.urgentCount = 12;', context);
    for (const [key, expected] of Object.entries(c.allow)) {
      const [view, sec = ''] = key.split(':');
      assert.equal(vm.runInContext(`waViewAllowed(${JSON.stringify(view)}, ${JSON.stringify(sec)})`, context), expected, `${c.name} ${key} waViewAllowed`);
      vm.runInContext(`state.tab='home'; selectWorkspaceView(${JSON.stringify(view)}, ${JSON.stringify(sec)})`, context);
      if (expected) {
        assert.equal(context.state.tab, view, `${c.name} ${key} tab`);
        if (view === 'workroom' && sec) assert.equal(vm.runInContext('wr.view', context), sec, `${c.name} ${key} wr.view`);
      } else {
        assert.equal(context.state.tab, 'home', `${c.name} ${key} blocked -> home`);
      }
    }
    if (!c.demo) {
      for (const html of [vm.runInContext('workspaceSideNav(false)', context), vm.runInContext('workspaceTabBar(false)', context), vm.runInContext('workspaceToolsDrawer(false)', context)]) {
        assert.match(html, /data-crm-nav-count[^>]*>12<\/b>/, `${c.name} unified CRM badge`);
        assert.match(html, /긴급 12건/, `${c.name} unified CRM sr badge`);
      }
    }
  }
});
