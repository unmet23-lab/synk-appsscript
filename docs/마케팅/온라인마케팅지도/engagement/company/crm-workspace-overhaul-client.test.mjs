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

test('crmLoadCustomerDetail normalizes a legacy or merged customer key to the canonical crm:<uuid> in state and URL', async () => {
  const legacyKey = 'email:0123456789abcdef01234567';
  const canonicalKey = 'crm:550e8400-e29b-41d4-a716-446655440000';
  const replaced = [];
  const { context } = makeBaseContext({
    location: new URL('http://localhost:4191/?tab=crm&section=customers&customer=' + encodeURIComponent(legacyKey)),
    history: { replaceState: (_s, _t, url) => replaced.push(url) },
    onApi: async path => {
      if (path === '/api/crm/customers/' + encodeURIComponent(legacyKey)) return { customer: { key: canonicalKey, displayName: '정규 고객', timeline: [], counts: {} } };
      return {};
    },
  });
  vm.runInContext(readPublic('crm-hub.js'), context);
  vm.runInContext(`
    crmHubState.userId = 'admin-1';
    crmHubState.identity = 'admin-1:admin';
    crmHubState.selectedKey = '${legacyKey}';
  `, context);
  await vm.runInContext(`crmLoadCustomerDetail('${legacyKey}', { quiet: true })`, context);
  assert.equal(vm.runInContext('crmHubState.selectedKey', context), canonicalKey);
  assert.equal(vm.runInContext('crmHubState.detail && crmHubState.detail.key', context), canonicalKey);
  assert.equal(replaced.length, 1);
  assert.equal(new URLSearchParams(replaced[0].split('?')[1]).get('customer'), canonicalKey);
});

function crmFormEvent(dataset, values, checks = {}, inputs = {}) {
  const form = {
    dataset,
    _values: values,
    querySelector: sel => {
      const m = /\[name="([^"]+)"\]/.exec(sel);
      if (m && m[1] in inputs) return inputs[m[1]];
      return m && m[1] in checks ? { checked: checks[m[1]] } : null;
    },
    // 여러 개인 입력(쉼표 태그 유지 체크박스 keepTag 등)은 inputs[name]에 배열로 넘긴다
    querySelectorAll: sel => {
      const m = /\[name="([^"]+)"\]/.exec(sel);
      return m && Array.isArray(inputs[m[1]]) ? inputs[m[1]] : [];
    },
  };
  return { target: { closest: sel => (sel === 'form[data-crm-form]' ? form : null) }, preventDefault() {} };
}

const unesc = value => String(value)
  .replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&');

// 렌더된 HTML에서 양식 여는 태그의 data-* 속성을 브라우저 dataset처럼 읽는다
function renderedDataset(html, selectorRe) {
  const tag = (html.match(selectorRe) || [])[0];
  assert.ok(tag, '렌더된 양식 태그를 찾지 못함: ' + selectorRe);
  const dataset = {};
  for (const [, name, value] of tag.matchAll(/data-([a-z-]+)="([^"]*)"/g)) {
    dataset[name.replace(/-([a-z])/g, (_m, c) => c.toUpperCase())] = unesc(value);
  }
  return dataset;
}

test('GB2/R3 GA14/GA15: 렌더된 양식의 data-revision · data-initial-tags로 저장한다(그사이 상세가 바뀌어도 화면이 본 revision 전송, 쉼표 든 태그 보존)', async () => {
  const key = 'crm:550e8400-e29b-41d4-a716-446655440000';
  const otherKey = 'crm:11111111-2222-4333-8444-555555555555';
  const { context, listeners, apiCalls } = makeBaseContext({ FormData: function FormData(form) { return Object.entries(form._values); } });
  vm.runInContext(readPublic('crm-hub.js'), context);
  vm.runInContext(`
    crmHubState.userId = 'admin-1';
    crmHubState.identity = 'admin-1:admin';
    crmHubState.selectedKey = '${key}';
    crmHubState.detail = { key: '${key}', revision: 7, tags: ['A, B', '카페'], brandKit: { consented: true, brandName: '성수카페', colors: [] }, timeline: [], counts: {} };
  `, context);
  const html = vm.runInContext('crmCustomersTabHtml()', context);
  // 실제 렌더 HTML에 양식별 revision과 태그 원문이 박혀 있어야 한다
  assert.match(html, /<form data-crm-form="note" data-key="[^"]+" data-revision="7">/);
  assert.match(html, /<form data-crm-form="brand-kit" data-key="[^"]+" data-revision="7" data-brand-kit-id="">/);
  // GA12(R4): 쉼표 든 태그('A, B')는 유지 체크박스 칩으로, 텍스트 칸에는 쉼표 없는 태그만
  assert.match(html, /<input type="checkbox" name="keepTag" value="A, B" checked><span>#A, B<\/span>/);
  assert.match(html, /name="tags" value="카페" data-initial-tags="카페" data-initial-keep-tags="\[&quot;A, B&quot;\]"/);
  const noteDataset = renderedDataset(html, /<form data-crm-form="note"[^>]*>/);
  const kitDataset = renderedDataset(html, /<form data-crm-form="brand-kit"[^>]*>/);
  const tagsDataset = renderedDataset(html, /<input type="text" name="tags"[^>]*>/);
  assert.equal(noteDataset.key, key);
  assert.equal(noteDataset.revision, '7');
  assert.equal(tagsDataset.initialTags, '카페');
  assert.equal(tagsDataset.initialKeepTags, '["A, B"]');
  const tagsInput = { dataset: { initialTags: tagsDataset.initialTags, initialKeepTags: tagsDataset.initialKeepTags } };
  const keepAB = (checked = true) => [{ value: 'A, B', checked }];

  const submit = async (...args) => { for (const fn of listeners.submit) await fn(crmFormEvent(...args)); };
  const posts = () => apiCalls.filter(c => c.body !== undefined);

  // GA15: 렌더 뒤 같은 고객의 상세가 새 revision으로 바뀌어도 양식은 자기가 그려진 시점의 revision을 보낸다
  vm.runInContext(`crmHubState.detail = { key: '${key}', revision: 8, tags: ['A, B', '카페'], timeline: [], counts: {} };`, context);
  // GA14 (a): 쉼표가 든 기존 태그('A, B')가 있어도 태그 칸 · 유지 칩을 손대지 않으면 tags를 보내지 않는다(원래 태그 보존)
  await submit(noteDataset, { text: '그대로 태그', tags: '카페' }, {}, { tags: tagsInput, keepTag: keepAB() });
  let body = posts().at(-1).body;
  assert.equal(posts().at(-1).path, `/api/crm/customers/${encodeURIComponent(key)}/notes`);
  assert.equal(body.revision, 7, '양식이 그려진 시점의 revision');
  assert.equal('tags' in body, false, '바뀌지 않은 태그(쉼표 포함)는 보내지 않음');

  // GA12 (b): 텍스트 칸에 새 태그를 더하면 'A, B'는 쪼개지지 않고 그대로, 새 태그와 함께 보낸다
  await submit(noteDataset, { text: '태그 변경', tags: '카페, 숏폼' }, {}, { tags: tagsInput, keepTag: keepAB() });
  body = posts().at(-1).body;
  assert.equal(body.revision, 7);
  assert.deepEqual([...body.tags], ['A, B', '카페', '숏폼'], '쉼표 든 기존 태그 보존 + 새 태그 추가');

  // GA12 (c): '#A, B' 유지 칩을 해제하면 그 태그만 빠진다
  await submit(noteDataset, { text: '쉼표 태그 빼기', tags: '카페' }, {}, { tags: tagsInput, keepTag: keepAB(false) });
  body = posts().at(-1).body;
  assert.deepEqual([...body.tags], ['카페'], '유지 해제한 쉼표 태그만 제외');

  // GA15: 다른 고객 상세로 바뀌어도 브랜드 킷 양식은 자기 revision(7)을 보낸다(다른 고객 revision을 섞지 않음)
  vm.runInContext(`crmHubState.detail = { key: '${otherKey}', revision: 3, tags: [], timeline: [], counts: {} };`, context);
  await submit(kitDataset, { brandName: '성수카페', colors: '#112233' }, { consented: true });
  body = posts().at(-1).body;
  assert.equal(posts().at(-1).path, `/api/crm/customers/${encodeURIComponent(key)}/brand-kit`);
  assert.equal(body.revision, 7);
  assert.equal(body.consented, true);
  assert.equal(body.brandKitId, '', 'id 없는 킷을 그린 양식은 빈 brandKitId를 보낸다');

  // revision이 박히지 않은 양식은 revision을 보내지 않는다(상태의 revision을 추측해 섞지 않음)
  vm.runInContext(`crmHubState.detail = { key: '${key}', revision: 9, tags: [], timeline: [], counts: {} };`, context);
  await submit({ crmForm: 'note', key }, { text: 'revision 없는 양식', tags: '' }, {}, { tags: { dataset: { initialTags: '' } } });
  body = posts().at(-1).body;
  assert.equal('revision' in body, false);
  assert.equal('tags' in body, false);
});

test('R4 GA2/GA3: 브랜드 킷 양식은 표시하던 동의 킷 id를 data-brand-kit-id로 박아 저장 · 철회 요청에 그대로 싣는다(철회 상태 킷 id는 싣지 않음)', async () => {
  const key = 'crm:550e8400-e29b-41d4-a716-446655440000';
  const { context, listeners, apiCalls } = makeBaseContext({ FormData: function FormData(form) { return Object.entries(form._values); } });
  vm.runInContext(readPublic('crm-hub.js'), context);
  const renderWith = brandKit => {
    vm.runInContext(`
      crmHubState.userId = 'admin-1';
      crmHubState.identity = 'admin-1:admin';
      crmHubState.selectedKey = '${key}';
      crmHubState.detail = ${JSON.stringify({ key, revision: 4, tags: [], brandKit, timeline: [], counts: {} })};
    `, context);
    return vm.runInContext('crmCustomersTabHtml()', context);
  };
  const submit = async (...args) => { for (const fn of listeners.submit) await fn(crmFormEvent(...args)); };

  const html = renderWith({ consented: true, id: 'kit-<"P1">', brandName: '팀A킷', colors: [] });
  const kitDataset = renderedDataset(html, /<form data-crm-form="brand-kit"[^>]*>/);
  assert.equal(kitDataset.brandKitId, 'kit-<"P1">', 'id는 이스케이프되어 박히고 그대로 복원된다');
  await submit(kitDataset, { brandName: '' }, { consented: false });
  const body = apiCalls.filter(c => c.body !== undefined).at(-1).body;
  assert.equal(body.consented, false);
  assert.equal(body.brandKitId, 'kit-<"P1">', '철회 요청은 화면에 보이던 킷 하나만 가리킨다');

  // 철회 상태(동의 아님)의 킷은 id가 있어도 빈 값으로 박는다(대상 없음 = 빈 양식)
  const withdrawnHtml = renderWith({ consented: false, id: 'kit-old', withdrawnAt: '2026-12-01T00:00:00.000Z', colors: [] });
  assert.equal(renderedDataset(withdrawnHtml, /<form data-crm-form="brand-kit"[^>]*>/).brandKitId, '');
});

test('R3 GA6: A 상세 응답 전 주소가 B로 바뀌면 늦게 온 A 응답은 선택 키 · 상세 · 주소를 건드리지 않고 버려진다', async () => {
  const aKey = 'crm:550e8400-e29b-41d4-a716-446655440000';
  const legacyA = 'email:0123456789abcdef01234567';
  const bKey = 'crm:11111111-2222-4333-8444-555555555555';
  const replaced = [];
  const gates = [];
  const { context } = makeBaseContext({
    location: new URL('http://localhost:4191/?tab=crm&section=customers&customer=' + encodeURIComponent(aKey)),
    history: { state: null, replaceState: (s, _t, url) => replaced.push({ s, url }) },
    onApi: async path => {
      if (path === '/api/crm/customers/' + encodeURIComponent(aKey) || path === '/api/crm/customers/' + encodeURIComponent(legacyA)) {
        await new Promise(resolve => gates.push(resolve));
        return { customer: { key: aKey, displayName: 'A 고객', revision: 4, timeline: [], counts: {} } };
      }
      return {};
    },
  });
  vm.runInContext(readPublic('crm-hub.js'), context);
  vm.runInContext(`
    crmHubState.userId = 'admin-1';
    crmHubState.identity = 'admin-1:admin';
    crmHubState.selectedKey = '${aKey}';
    crmHubState.detail = null;
  `, context);
  // 정규 키 A 그대로 요청한 경우
  let pending = vm.runInContext(`crmLoadCustomerDetail('${aKey}', { quiet: true })`, context);
  await Promise.resolve();
  context.location = new URL('http://localhost:4191/?tab=crm&section=customers&customer=' + encodeURIComponent(bKey));
  gates.shift()();
  await pending;
  assert.equal(vm.runInContext('crmHubState.detail', context), null, '늦게 온 A 상세가 B 화면 상태를 오염시키면 안 됨');
  assert.equal(vm.runInContext('crmHubState.selectedKey', context), aKey, '선택 키를 A 응답으로 다시 쓰지 않음');
  assert.equal(replaced.length, 0, '주소도 A로 되돌리지 않음');

  // 구 키(email:)로 요청한 경우에도 정규 A로 선택 키 · 주소를 바꾸지 않는다
  context.location = new URL('http://localhost:4191/?tab=crm&section=customers&customer=' + encodeURIComponent(legacyA));
  vm.runInContext(`crmHubState.selectedKey = '${legacyA}'; crmHubState.detail = null;`, context);
  pending = vm.runInContext(`crmLoadCustomerDetail('${legacyA}', { quiet: true })`, context);
  await Promise.resolve();
  context.location = new URL('http://localhost:4191/?tab=crm&section=customers&customer=' + encodeURIComponent(bKey));
  gates.shift()();
  await pending;
  assert.equal(vm.runInContext('crmHubState.selectedKey', context), legacyA);
  assert.equal(vm.runInContext('crmHubState.detail', context), null);
  assert.equal(replaced.length, 0);

  // 주소가 그대로 A면 정상 반영된다
  context.location = new URL('http://localhost:4191/?tab=crm&section=customers&customer=' + encodeURIComponent(aKey));
  vm.runInContext(`crmHubState.selectedKey = '${aKey}';`, context);
  pending = vm.runInContext(`crmLoadCustomerDetail('${aKey}', { quiet: true })`, context);
  await Promise.resolve();
  gates.shift()();
  await pending;
  assert.equal(vm.runInContext('crmHubState.detail && crmHubState.detail.key', context), aKey);
  assert.equal(vm.runInContext('crmHubState.detail.revision', context), 4);
});

test('GB3/GB4: 늦게 온 상세 응답은 바뀐 주소를 덮지 않고, 주소를 고칠 때는 history.state와 #해시를 보존한다', async () => {
  const legacyKey = 'email:0123456789abcdef01234567';
  const canonicalKey = 'crm:550e8400-e29b-41d4-a716-446655440000';
  const otherKey = 'crm:11111111-2222-4333-8444-555555555555';
  const replaced = [];
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const { context } = makeBaseContext({
    location: new URL('http://localhost:4191/?tab=crm&section=customers&customer=' + encodeURIComponent(legacyKey)),
    history: { state: { crmScroll: 42 }, replaceState: (s, _t, url) => replaced.push({ s, url }) },
    onApi: async path => {
      if (path === '/api/crm/customers/' + encodeURIComponent(legacyKey)) {
        await gate;
        return { customer: { key: canonicalKey, displayName: '정규 고객', timeline: [], counts: {} } };
      }
      return {};
    },
  });
  vm.runInContext(readPublic('crm-hub.js'), context);
  vm.runInContext(`
    crmHubState.userId = 'admin-1';
    crmHubState.identity = 'admin-1:admin';
    crmHubState.selectedKey = '${legacyKey}';
  `, context);
  // GB3: 응답이 오기 전에 주소가 다른 고객 B로 바뀌었다
  const pending = vm.runInContext(`crmLoadCustomerDetail('${legacyKey}', { quiet: true })`, context);
  context.location = new URL('http://localhost:4191/?tab=crm&section=customers&customer=' + encodeURIComponent(otherKey));
  release();
  await pending;
  assert.equal(replaced.length, 0, '다른 고객 B의 주소를 늦게 온 A 응답이 덮으면 안 됨');

  // GB4: 같은 고객 주소면 정규 키로 고치되 history.state와 #해시를 보존한다
  context.location = new URL('http://localhost:4191/?tab=crm&section=customers&customer=' + encodeURIComponent(legacyKey) + '#crm-notes');
  vm.runInContext(`crmHubState.selectedKey = '${legacyKey}';`, context);
  await vm.runInContext(`crmLoadCustomerDetail('${legacyKey}', { quiet: true })`, context);
  assert.equal(replaced.length, 1);
  assert.deepEqual(replaced[0].s, { crmScroll: 42 }, 'history.state 보존');
  assert.equal(replaced[0].url.endsWith('#crm-notes'), true, '#해시 보존');
  assert.equal(new URLSearchParams(replaced[0].url.split('?')[1].split('#')[0]).get('customer'), canonicalKey);
});
