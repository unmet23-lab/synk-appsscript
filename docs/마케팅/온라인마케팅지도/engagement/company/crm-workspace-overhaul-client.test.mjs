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
    journey: { track: 'business', stages: [{ id: 'inquiry', label: '문의 접수', done: true }, { id: 'marketing', label: 'PULSE 광고', done: false }] },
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
  assert.match(html, /crm-stage is-todo">PULSE 광고/);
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

test('member-organization renders the seven departments (2026-12-15), absence badge, and 4-tab admin side sheet with handoff/restore', () => {
  const { context, modals } = makeBaseContext();
  context.state.tab = 'members';
  vm.runInContext(readPublic('member-organization.js'), context);
  const pageHtml = vm.runInContext('organizationPage()', context);
  for (const department of ['STUDIOS', 'PULSE', 'LIFE', 'EXPERIENCE', 'PRODUCTS', 'LABS', 'ACADEMY']) assert.match(pageHtml, new RegExp(`data-department="${department}"`));
  assert.match(pageHtml, /title="SYNK SHIFT ACADEMY"/);
  // 부서 칸이 없는 옛 응답도 회사 권한에서 처음 값을 채운다(PATH는 LIFE, PULSE와 SHIFT를 겸하면 PULSE)
  assert.match(pageHtml, /data-id="staff-2" data-co="LIFE"/);
  assert.match(pageHtml, /data-id="admin-1" data-co="PULSE"/);
  assert.doesNotMatch(pageHtml, /아카데미|엔터 마케팅|라이프|>SHIFT<|>PATH</);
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

// 회사 권한이 없어 부서가 빈 직원의 업무 역할만 적어도 빈 부서가 함께 가면 「부서 없음」을 고른 것이 되어, 나중에 권한을 줘도 처음 값이 채워지지 않았다
test('saving only the job of a person whose department nobody has picked leaves the department unpicked (2026-12-15)', async () => {
  const save = async (value, base) => {
    const { context, listeners, apiCalls } = makeBaseContext({ FormData: class { constructor(form) { this.form = form; } get(key) { return this.form.values[key]; } }, onApi: () => ({ organization: { department: value, departmentChosen: true, revision: 'r2' } }) });
    vm.runInContext(readPublic('member-organization.js'), context);
    const parts = { '[type="submit"]': { disabled: false }, '.form-error': { textContent: '' } };
    const form = { values: { department: value, jobTitle: '유학 상담', responsibilities: '' }, dataset: { id: 'staff-2' }, isConnected: true, elements: Object.assign([], { namedItem: name => (name === 'department' ? {} : null) }), querySelector: selector => parts[selector] || null, _organizationBase: { ...base, jobTitle: '', responsibilities: '', revision: null }, _organizationRevision: null, _organizationAuth: context.companyAuthSnapshot() };
    for (const listener of listeners.submit) await listener({ target: { closest: selector => (selector === '[data-org-form]' ? form : null) }, preventDefault() {} });
    const call = apiCalls.find(entry => entry.path === '/api/members/staff-2/organization');
    assert.ok(call, parts['.form-error'].textContent || '저장 요청이 나간다');
    assert.equal(call.body.jobTitle, '유학 상담');
    return Object.hasOwn(call.body, 'department') ? call.body.department : undefined;
  };
  assert.equal(await save('', { department: '', departmentChosen: false }), undefined, '고르지 않은 빈 부서는 보내지 않는다');
  assert.equal(await save('LIFE', { department: '', departmentChosen: false }), 'LIFE', '고르면 보낸다');
  assert.equal(await save('LIFE', { department: 'LIFE', departmentChosen: false }), 'LIFE', '채워진 값은 안내대로 저장하면 정해진다');
  assert.equal(await save('', { department: 'LIFE', departmentChosen: false }), '', '채워진 값을 「부서 없음」으로 바꾸면 그것도 고른 것이다');
  assert.equal(await save('', { department: '', departmentChosen: true }), '', '이미 고른 「부서 없음」은 그대로');

  const { context, modals } = makeBaseContext();
  vm.runInContext(readPublic('member-organization.js'), context);
  const sheet = organization => { context.state.data.members[1].organization = organization; vm.runInContext('organizationDetail("staff-2", { tab: "work" })', context); return modals.at(-1).body; };
  assert.match(sheet({ brands: [] }), /id="org-dept-note">아직 부서를 고르지 않았어요\. 회사 권한을 주면 그에 맞는 부서로 채워져요\.</);
  assert.match(sheet({ brands: ['PATH'] }), /id="org-dept-note">아직 부서를 고르지 않아 회사 권한에서 채운 값이에요\. 저장하면 이 부서로 정해져요\.</);
  assert.doesNotMatch(sheet({ brands: ['PATH'], department: '', departmentChosen: true }), /org-dept-note/);
  context.state.tab = 'members';
  vm.runInContext('organizationPage(); organizationView.query = "없는 사람"', context);
  assert.match(vm.runInContext('organizationPage()', context), /이 조건에 맞는 직원이 없어요<\/h3><p>검색어나 부서, 이용 상태를 바꿔 보세요\.</);
});

// 업무 정보 창을 연 동안 벽은 잠겨 있어(inert) 바퀴를 투명한 바탕이 받는다. 새 틀에서는 본문 칸이 구르는데 창 전체를 굴리려 해서 벽이 멈춰 있고 고른 사원증도 화면 밖에 남았다
test('while the work-information sheet is open the wheel and a finger still roll the wall, and the picked badge comes into view (2026-12-15)', () => {
  const main = { id: 'main', scrollTop: 300, scrollHeight: 3000, clientHeight: 800, calls: [], scrollTo(to) { this.calls.push(to); }, scrollBy(by) { this.calls.push(by); }, getBoundingClientRect: () => ({ top: 41, bottom: 841 }) };
  const heading = { getBoundingClientRect: () => ({ bottom: 89 }) }, picked = { getBoundingClientRect: () => picked.box };
  const wide = { value: true }, calm = { value: false }, clock = { now: 1000 };
  const base = makeBaseContext({
    matchMedia: query => ({ matches: query.includes('min-width') ? wide.value : query.includes('reduced-motion') ? calm.value : false }),
    getComputedStyle: () => ({ overflowY: 'auto' }), performance: { now: () => clock.now }
  });
  const { context, listeners } = base;
  context.document.getElementById = id => (id === 'main' ? main : null);
  context.document.querySelector = selector => (selector.includes('.org-tag[data-picked]') ? picked : selector.includes('.org-heading') ? heading : null);
  Object.assign(context.window, { innerHeight: 900, matchMedia: context.matchMedia, scrollBy: () => assert.fail('창 전체가 아니라 본문 칸을 굴린다') });
  vm.runInContext(readPublic('member-organization.js'), context);
  const under = { classList: { contains: name => name === 'org-sheet-backdrop' } }, inside = { classList: { contains: () => false } };
  const fire = (type, event) => { for (const listener of listeners[type]) listener({ target: under, ...event }); };

  fire('wheel', { deltaY: 12 }); assert.equal(main.scrollTop, 312, '트랙패드의 잔걸음은 그대로 따라간다');
  fire('wheel', { deltaY: 100 }); assert.equal(main.calls.at(-1).top, 412); assert.equal(main.calls.at(-1).behavior, 'smooth');
  clock.now += 100; fire('wheel', { deltaY: 100 }); assert.equal(main.calls.at(-1).top, 512, '이어 굴리면 앞 칸이 가려던 자리에서 잇는다');
  clock.now += 100; fire('wheel', { deltaY: 9000 }); assert.equal(main.calls.at(-1).top, 2200, '벽 끝을 넘지 않는다');
  clock.now += 1000; fire('wheel', { deltaY: 3, deltaMode: 1 }); assert.equal(main.calls.at(-1).top, 360, '줄 단위 바퀴는 한 줄 16px');
  const count = main.calls.length;
  fire('wheel', { deltaY: 100, ctrlKey: true }); fire('wheel', { deltaY: 0, deltaX: 80 }); fire('wheel', { deltaY: 100, target: inside });
  assert.equal(main.calls.length, count, '확대와 가로 굴림, 창 안의 바퀴는 벽을 움직이지 않는다');
  calm.value = true; fire('wheel', { deltaY: 100 }); assert.equal(main.calls.length, count); assert.equal(main.scrollTop, 412, '움직임 줄이기에서는 바로 옮긴다'); calm.value = false;
  fire('touchstart', { touches: [{ clientY: 500 }] }); fire('touchmove', { touches: [{ clientY: 460 }] }); assert.equal(main.scrollTop, 452, '손가락으로 끈 만큼 구른다');
  fire('touchstart', { touches: [{ clientY: 500 }, { clientY: 520 }] }); fire('touchmove', { touches: [{ clientY: 400 }, { clientY: 620 }] }); assert.equal(main.scrollTop, 452, '두 손가락 확대는 건드리지 않는다');
  wide.value = false; fire('wheel', { deltaY: 100 }); assert.equal(main.calls.length, count, '휴대폰에서는 바탕이 벽을 굴리지 않는다'); wide.value = true;

  const reveal = box => { picked.box = box; main.calls.length = 0; vm.runInContext('organizationRevealPicked()', context); return main.calls.at(-1)?.top ?? 0; };
  assert.equal(reveal({ top: 200, bottom: 500 }), 0, '이미 보이면 그대로 둔다');
  assert.equal(reveal({ top: 700, bottom: 1000 }), 183, '아래로 밀렸으면 그 줄까지만 내린다');
  assert.equal(reveal({ top: 60, bottom: 360 }), -45, '붙박이 제목줄에 가렸으면 그 아래로 내린다');
});

test('screens print the department name, not the saved company code, wherever a code reaches the page (2026-12-15)', () => {
  // 값(data-*, value)과 거르기 키는 코드 그대로 두고, 사람이 읽는 글 자리에 코드가 그대로 나가면 걸린다
  const rawText = /(?:[>`]|<\/i>)\$\{(?:escape\(|ssEsc\(|mmEsc\()?(?:item|row|m|mb|g|a|company)(?:\.(?:company|brand))(?: \|\| '')?\)?\}/;
  const rawList = /\.map\((\w+)=>\1\.company\)\.join\(|companies \|\| \[\]\)\.join\(/;
  const gluedText = /['"`]\s*\+\s*\(?\s*(?!form\b)\w+\??\.(?:company|brand)\b/;
  const oldWord = /(?<!===)[>'"`](?:LAB|SHIFT|PATH) [가-힣]/;
  for (const name of ['admin-hub.js', 'admin-workspace.js', 'client-projects.js', 'creative-research.js', 'crm-hub.js', 'marin-home.js', 'marketing-map.js', 'member-organization.js', 'social-simple.js', 'workspace-access.js', 'workspace.js']) {
    const source = readPublic(name).split('\n').filter(line => !line.trimStart().startsWith('//')).join('\n');
    assert.doesNotMatch(source, rawText, `${name}: 글 자리에 회사 코드`);
    assert.doesNotMatch(source, rawList, `${name}: 이어 붙인 회사 코드`);
    assert.doesNotMatch(source, gluedText, `${name}: 글에 더해 붙인 회사 코드`);
    assert.doesNotMatch(source, /SHIFT와 PATH|\$\{company\} 책임자/, `${name}: 옛 부서 이름`);
    // PATH 상담함과 그 할 일 이름은 LIFE 부서의 앱 이름이라 그대로 둔다(서버 path-cases.mjs와 같은 글)
    assert.doesNotMatch(source.replace(/PATH (?:상담 할 일|상담 끝내기 확인|상담 답하기|급함 상담|상담함)/g, ''), oldWord, `${name}: 글 첫머리의 옛 부서 이름`);
  }
  assert.match(`<b>${'${'}escape(row.company)}</b>`, rawText, '이 잣대가 고치기 전 꼴을 잡는지');
  assert.match('row.memberships.map(item=>item.company).join(", ")', rawList);
  assert.match("'아직 해 보지 않은 제안 · '+(application.brand||'SYNK')+': '", gluedText);
  assert.match("isPath?'PATH 상담·정착 지원':'SHIFT 강의'", oldWord);
  // 문장 한가운데의 옛 이름: 한글에 붙은 LAB, SHIFT, PATH. 온전한 서비스 이름(SYNK LAB), 앱 이름(PATH 상담함), 서재 이름, 이름표의 코드 열쇠, 자료 비교값은 뺀다
  const oldNames = source => {
    const body = source.split('\n').filter(line => !/^\s*(?:\/\/|\*|\/\*)/.test(line)).join('\n')
      .replace(/\/\*.*?\*\//g, '').replace(/(?<![:"'`])\/\/\s.*$/gm, '')
      .replace(/SYNK (?:SHIFT|LAB|PATH)|서재 PATH|===\s*'PATH 상담'|PATH (?:상담 할 일|상담 끝내기 확인|상담 답하기|급함 상담|상담함)/g, '')
      .replace(/\b(?:LAB|SHIFT|PATH):/g, '');
    return [...body.matchAll(/(?<![A-Za-z_@./-])(?:LAB|SHIFT|PATH)(?![A-Za-z_/-])/g)]
      .filter(m => /[가-힣]/.test(body.slice(Math.max(0, m.index - 2), m.index) + body.slice(m.index + m[0].length, m.index + m[0].length + 3)))
      .map(m => body.slice(Math.max(0, m.index - 30), m.index + 30));
  };
  for (const name of ['admin-hub.js', 'admin-workspace.js', 'client-projects.js', 'creative-research.js', 'crm-hub.js', 'marin-home.js', 'marketing-map.js', 'member-organization.js', 'social-simple.js', 'staff-stories.js', 'workspace-access.js', 'workspace.js']) assert.deepEqual(oldNames(readPublic(name)), [], `${name}: 문장 속 옛 부서 이름`);
  for (const name of ['admin-workspace.mjs', 'member-organization.mjs', 'workspace-access.mjs', 'workspace-ops.mjs']) assert.deepEqual(oldNames(readFileSync(new URL(`./${name}`, import.meta.url), 'utf8')), [], `${name}: 문장 속 옛 부서 이름`);
  assert.equal(oldNames("note:'본 LAB 계정은 아래 LAB 목록에 따로 있고'").length, 2, '이 잣대가 고치기 전 꼴을 잡는지');
  assert.equal(oldNames("const A={LAB:'한국어 수업',PATH:'LIFE'};// LAB 교육\nt('SYNK LAB 반')").length, 0);
  const catalog = JSON.parse(readFileSync(new URL('./content-catalog.json', import.meta.url), 'utf8'));
  for (const series of catalog.series) assert.doesNotMatch(series.name, /^(LAB|SHIFT|PATH)\b/, `시리즈 이름: ${series.id}`);
});

// 메뉴 이름만 ACADEMY, LIFE로 바꾸면 shift, 라이프, 아카데미를 치던 사람은 빈 결과를 본다(2026-12-15 부서 이름)
test('the command window still opens the renamed menus by their old names and Korean readings', () => {
  const { context } = makeBaseContext({ workspaceAvailableTabs: () => [['path', 'LIFE 유학 상담'], ['lectures', 'ACADEMY AI 강의'], ['social', 'SNS']], workspaceNavDisplayLabel: (id, label) => label, workspaceUtilityTabs: () => [] });
  const source = readPublic('workspace-command.js');
  vm.runInContext(source, context);
  const ids = query => [...vm.runInContext(`wscmdLocalMenus(${JSON.stringify(query)})`, context)].map(menu => menu.id);
  for (const [query, id] of [['shift', 'lectures'], ['시프트', 'lectures'], ['아카데미', 'lectures'], ['academy', 'lectures'], ['path', 'path'], ['패스', 'path'], ['라이프', 'path'], ['life', 'path'], ['유학', 'path']]) assert.deepEqual(ids(query), [id], query);
  // 예비로 남은 app.js의 빠른 검색도 같은 말로 찾는다
  const app = readPublic('app.js');
  for (const id of ['path', 'lectures']) {
    const words = text => text.match(new RegExp(`\\b${id}: ?'([^']*)'`))[1].split(' ');
    for (const word of words(source.slice(source.indexOf('const aliases =')))) assert.ok(words(app.slice(app.indexOf('const menuAliases='))).includes(word), `${id}: ${word}`);
  }
});

// 학생 관리를 걷은 뒤 「학생」은 고객 화면이 아니라 유학생 일을 맡는 LIFE 유학 상담을 찾는다(2026-12-16 최종 검수 F5)
test('searching for students finds the LIFE study-abroad desk, not the customer hub', () => {
  const { context } = makeBaseContext({ workspaceAvailableTabs: () => [['path', 'LIFE 유학 상담'], ['crm', '고객']], workspaceNavDisplayLabel: (id, label) => label, workspaceUtilityTabs: () => [] });
  vm.runInContext(readPublic('workspace-command.js'), context);
  assert.deepEqual([...vm.runInContext("wscmdLocalMenus('학생')", context)].map(menu => menu.id), ['path']);
  const app = readPublic('app.js'), aliases = app.slice(app.indexOf('const menuAliases='));
  assert.doesNotMatch(aliases.match(/\bcrm: ?'([^']*)'/)[1], /학생/);
  assert.match(aliases.match(/\bpath: ?'([^']*)'/)[1], /유학생/);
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
        id: 'shift-automation-1',
        name: '자동화 담당',
        role: 'member',
        workspaceAccess: {
          configured: true,
          admin: false,
          legacy: false,
          features: [],
          memberships: [{ company: 'SHIFT', role: 'automation' }],
          duties: [],
          companies: ['SHIFT'],
        },
      },
      data: { workspaceCatalog: { companies: [{ id: 'SHIFT', name: 'ACADEMY (AI 강의)', features: ['lectures'], roles: [['automation', '자동화']] }], duties: [], classification: [] } },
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

  // B안 일관성: 작업실 핵심 기능이 없는 직원(ACADEMY 자동화)도 로그인 상태면 waWorkroomViews()=['stories'], waViewAllowed('workroom','')=true, waViewAllowed('workroom','stories')=true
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

test('답장 보내기 창은 넘겨받은 확인할 것과 함께 답하는 다른 문의 수를 보이고, 고른 때에만 함께 답변 완료로 바꾸며, 나가면 승인함도 다시 읽게 한다', async () => {
  const { context, listeners, modals, notices, apiCalls } = makeBaseContext({
    FormData: class { constructor(form) { this.form = form; } entries() { return Object.entries(this.form.fields)[Symbol.iterator](); } [Symbol.iterator]() { return this.entries(); } },
    websiteInquiryState: { data: { items: [] } },
    onApi: async path => { if (reply instanceof Error) throw reply; return path.endsWith('/send-reply') ? reply : {}; },
  });
  let refreshed = 0, reply = { ok: true, relayOff: false, sentAt: '2026-12-25T04:00:00.000Z', message: '고객에게 답변 메일을 보냈어요.' };
  context.opsApprovalsReplySent = () => { refreshed++; };
  vm.runInContext(readPublic('crm-hub.js'), context);
  const row = { id: 'inq-7', email: 'made-up@example.test', revision: 4 };
  const open = given => { vm.runInContext('crmOpenInquirySendModal', context)('inq-7', { row, subject: '[SYNK] 답변드립니다', body: '초안 <글>', ...given }); return modals.at(-1).body; };
  const card = { id: 'act:1', fingerprint: 'fp-1' }, rows = [{ id: 'inq-8', revision: 1 }, { id: 'inq-9', revision: 3 }];
  const full = open({ checks: ['80만원은 <정해 둔 값>에 없어요.', ' ', 3], card, together: rows });
  assert.match(full, /<strong>보내기 전에 확인할 것<\/strong><p>80만원은 &lt;정해 둔 값&gt;에 없어요\.<\/p><\/div><\/div>/);
  assert.match(full, /<textarea name="body"[^>]*>초안 &lt;글&gt;<\/textarea>/);
  assert.match(full, /<input type="checkbox" name="together" checked><span>이 답장으로 이 분의 다른 문의 2건에도 답했어요\. 함께 답변 완료로 바꿀게요<\/span>/);
  assert.match(full, /<input type="checkbox" name="confirmSend" required>/, '실제로 보낸다는 확인은 늘 직접 고른다');
  for (const given of [{}, { checks: [], together: [] }, { checks: '글', together: 2 }]) assert.doesNotMatch(open(given), /확인할 것|name="together"/, JSON.stringify(given));
  // 글을 고치는 사이 답이 먼저 나갔으면 한 통이 더 나간다고 알리고, 보낸다는 확인도 그렇게 적는다
  const answered = open({ row: { ...row, status: 'replied' } });
  assert.match(answered, /<strong>이미 답한 문의예요<\/strong><p>지금 보내면 이 분께 메일이 한 통 더 나가요\.<\/p>/);assert.match(answered, /메일을 한 통 더 보낼게요/);
  assert.match(open({ row: { ...row, status: 'closed' } }), /이미 종결한 문의예요/);
  for (const status of ['new', 'reviewing', undefined]) assert.doesNotMatch(open({ row: { ...row, status } }), /이미|한 통 더/);
  // 창을 열 때 받은 카드와 문의 목록을 폼에 적어 두었다가 보낼 때 그대로 돌려준다
  const given = / data-given="([^"]*)"/.exec(full)[1].replaceAll('&quot;', '"');
  const send = async (together, more = {}) => {
    const boxes = { confirmSend: { checked: true }, ...(together === undefined ? {} : { together: { checked: together } }) };
    const form = { isConnected: true, ...more, dataset: { crmForm: 'send-inquiry-reply', id: row.id, revision: '4', given, ...more.dataset }, fields: { subject: '[SYNK] 답변드립니다', body: '고친 글' },
      matches: () => true, closest: () => form, querySelector: selector => selector === 'input[readonly]' ? { value: row.email } : selector === '.form-error' ? more.error || null : boxes[/\[name="(\w+)"\]/.exec(selector)?.[1]] || null, querySelectorAll: () => [], reportValidity: () => true, checkValidity: () => true };
    for (const fn of listeners.submit || []) await fn({ target: form, preventDefault() {}, submitter: null });
    await new Promise(done => setImmediate(done));
    return apiCalls.filter(call => call.path === '/api/website-inquiries/inq-7/send-reply').at(-1)?.body;
  };
  const base = { confirmSend: true, subject: '[SYNK] 답변드립니다', body: '고친 글', revision: 4 }, plainBody = value => JSON.parse(JSON.stringify(value));
  assert.deepEqual(plainBody(await send(true)), { ...base, card, together: rows });
  assert.deepEqual(plainBody(await send(false)), { ...base, card });
  assert.deepEqual(plainBody(await send(undefined, { dataset: { given: '{"together":[]}' } })), base, '초안이 없던 답장에는 아무것도 싣지 않는다');
  assert.equal(refreshed, 3);
  assert.equal(notices.at(-1), '고객에게 답변 메일을 보냈어요.');

  // 보내는 동안 창을 닫고 다른 분께 쓰고 있으면 그 창은 닫지 않는다
  const closed = async open => { const before = modals.length; context.document.querySelector = () => open && { dataset: { id: open } }; await send(true); return modals.slice(before).filter(m => m.closed).length; };
  assert.deepEqual([await closed('inq-9'), await closed(null), await closed('inq-7')], [0, 0, 1]);
  context.document.querySelector = () => null;
  // 보내지 못하면 창 안에 까닭을 적고, 창을 이미 닫았으면 누구께 보내던 답장인지와 함께 알린다
  const done = reply, told = notices.length, error = { isConnected: true, textContent: '' };
  reply = Object.assign(new Error('메일이 나갔는지 확인하지 못했어요.'), { status: 502 });
  await send(true, { error });
  assert.deepEqual([error.textContent, notices.length], ['메일이 나갔는지 확인하지 못했어요.', told]);
  await send(true, { error: { isConnected: false }, isConnected: false });
  assert.equal(notices.at(-1), 'made-up@example.test 님께 보내던 답장이에요. 메일이 나갔는지 확인하지 못했어요.');
  // 인터넷이 끊기면 브라우저의 영어 오류 대신, 나갔는지 모른다는 것과 할 일을 알린다
  reply = new TypeError('Failed to fetch');
  await send(true, { error });
  assert.equal(error.textContent, '연결이 끊겨 메일이 나갔는지 확인하지 못했어요. 인터넷 연결을 확인하고 그대로 한 번 더 눌러 주세요. 이미 나간 메일은 다시 나가지 않아요.');
  // 답이 비었거나 잘렸으면 보냈다고 하지 않고 창도 닫지 않는다
  const shut = modals.filter(m => m.closed).length, said = notices.length;
  for (const broken of [{}, { ok: false }]) { reply = broken; error.textContent = ''; await send(true, { error }); assert.match(error.textContent, /^메일이 나갔는지 확인하지 못했어요\. .*그대로 한 번 더 눌러 주세요/); }
  assert.deepEqual([modals.filter(m => m.closed).length, notices.length], [shut, said]);
  reply = { ok: false, relayOff: true, message: '메일 중계가 꺼져 있어 직접 보내지 못했어요.' };
  await send(true, { isConnected: false });
  assert.equal(notices.at(-1), 'made-up@example.test 님께 보내던 답장이에요. 메일 중계가 꺼져 있어 직접 보내지 못했어요.');
  reply = done;

  // 고치던 글은 창을 실수로 닫아도 남아, 같은 답장을 다시 열면 이어서 쓴다
  const fields = { subject: { name: 'subject', value: '[SYNK] 답변드립니다' }, body: { name: 'body', value: '초안 <글>', focus() { this.focused = true; } } };
  const editing = { dataset: { crmForm: 'send-inquiry-reply', id: row.id }, querySelector: selector => fields[/\[name="(\w+)"\]/.exec(selector)?.[1]] || null };
  const type = (name, value) => { fields[name].value = value; for (const fn of listeners.input || []) fn({ target: Object.assign(fields[name], { matches: () => false, closest: selector => selector.includes('send-inquiry-reply') ? editing : null }) }); };
  const textOf = html => /<textarea name="body"[^>]*>([^<]*)<\/textarea>/.exec(html)[1], KEPT = /고치시던 글을 이어서 열었어요/;
  assert.doesNotMatch(open({}), KEPT);
  type('body', '고친 <글>');type('subject', '[SYNK] 고친 제목');
  const again = open({ checks: ['80만원'] });
  assert.match(again, KEPT);assert.equal(textOf(again), '고친 &lt;글&gt;');assert.match(again, /name="subject"[^>]*value="\[SYNK\] 고친 제목"/);assert.match(again, /확인할 것/);
  // 처음 글이 바뀌었거나 다른 문의면 새 글로 연다. 다른 분이 들어와도 앞사람의 글을 보이지 않는다
  const olderOf = html => [...html.matchAll(/<div class="crm-send-older-text">([^<]*)<\/div>/g)].map(m => m[1]);
  const renewed = open({ body: '다시 쓴 초안' });
  assert.equal(textOf(renewed), '다시 쓴 초안');
  // 앞서 고치던 글은 새 글을 고쳐도 덮이지 않고 창 안에 따로 남는다. 같은 분의 다른 문의와 묶인 새 초안에도 보인다
  assert.deepEqual(olderOf(renewed), ['고친 &lt;글&gt;']);assert.match(renewed, /제목: \[SYNK\] 고친 제목</);
  type('body', '새 글도 고침');
  const both = open({ body: '다시 쓴 초안' });
  assert.deepEqual([textOf(both), olderOf(both)], ['새 글도 고침', ['고친 &lt;글&gt;']]);
  assert.deepEqual(olderOf(open({ row: { ...row, id: 'inq-10' }, body: '묶은 초안', together: [{ id: 'inq-7', revision: 4 }] })).length, 2);
  // 이어 쓰면 두 글이 자리만 바꾸고, 지우면 그 글만 사라진다
  open({ body: '다시 쓴 초안' });fields.body.value = '새 글도 고침';
  const older = async (crmAction, text) => { const box = { remove() {}, querySelector: () => ({ textContent: text }) }, press = { hasAttribute: () => false, dataset: { crmAction }, closest: selector => selector === 'form' ? editing : selector === '.crm-send-older' ? box : press };
    for (const fn of listeners.click || []) await fn({ target: press, preventDefault() {} }); return modals.at(-1).body; };
  const swapped = await older('inquiry-send-older-use', '고친 <글>');
  assert.deepEqual([textOf(swapped), olderOf(swapped)], ['고친 &lt;글&gt;', ['새 글도 고침']]);assert.match(swapped, KEPT);
  await older('inquiry-send-older-drop', '새 글도 고침');
  assert.deepEqual(olderOf(open({ body: '다시 쓴 초안' })), []);
  type('body', '다시 쓴 초안');open({});type('body', '고친 <글>');type('subject', '[SYNK] 고친 제목');
  assert.doesNotMatch(open({ row: { ...row, id: 'inq-8' } }), KEPT);
  const me = context.state.user;context.state.user = { ...me, id: 'someone-else' };
  assert.doesNotMatch(open({}), KEPT);
  context.state.user = me;
  assert.match(open({}), KEPT);
  // 처음 글로 되돌리면 기억도 지운다. 손으로 처음 글과 같게 고쳐도 고친 것이 없다
  let removed = 0;const button = { hasAttribute: () => false, dataset: { crmAction: 'inquiry-send-first' }, closest: selector => selector === 'form' ? editing : selector === '.note-box' ? { remove() { removed++; } } : button };
  for (const fn of listeners.click || []) await fn({ target: button, preventDefault() {} });
  assert.deepEqual([fields.subject.value, fields.body.value, fields.body.focused, removed], ['[SYNK] 답변드립니다', '초안 <글>', true, 1]);
  assert.doesNotMatch(open({}), KEPT);
  type('body', '또 고침');type('body', '초안 <글>');assert.doesNotMatch(open({}), KEPT);
  // 「함께 답변 완료」를 꺼 두고 창을 닫아도 꺼진 채 열린다. 글은 고치지 않았으니 이어서 열었다는 말은 없고, 글을 되돌려도 고른 것은 남는다
  const box = () => /name="together"( checked)?>/.exec(open({ card, together: rows }))[1];
  assert.equal(box(), ' checked');
  fields.together = { name: 'together', checked: false };type('together', 'on');
  assert.equal(box(), undefined);assert.doesNotMatch(open({ together: rows }), KEPT);
  type('body', '또 고침');for (const fn of listeners.click || []) await fn({ target: button, preventDefault() {} });
  assert.equal(box(), undefined);
  fields.together.checked = true;type('together', 'on');assert.equal(box(), ' checked');
  // 그사이 답한 문의면 한 통 더 나간다고 알리고, 옛 목록의 다른 문의는 함께 싣지 않는다(실으면 서버가 계속 막는다). 막힌 까닭은 누른 단추 바로 위에 보인다
  const twice = open({ row: { ...row, status: 'replied' }, card, together: rows });
  assert.match(twice, /메일이 한 통 더 나가요/);assert.doesNotMatch(twice, /name="together"/);assert.match(twice, /data-given="[^"]*&quot;together&quot;:\[\]/);
  assert.match(twice, /<div class="form-error" role="alert"><\/div>\s*<div class="modal-actions">/);
  // 메일이 나간 뒤에는 남기지 않는다
  type('body', '보낼 글');assert.match(open({}), KEPT);
  await send(true);assert.doesNotMatch(open({}), KEPT);
  // 제목만 고치고 닫았어도 새 초안이 오면 그 제목이 따로 남고, 이어 쓰면 제목만 옮긴다
  const set = (subject, body) => { fields.subject.value = subject;fields.body.value = body; };
  set('[SYNK] 답변드립니다', '초안 <글>');type('subject', '[SYNK] 제목만 고침');
  const titled = open({ body: '다시 쓴 초안' });
  assert.deepEqual(olderOf(titled), ['[SYNK] 제목만 고침']);assert.match(titled, /앞서 고치시던 제목/);
  set('[SYNK] 답변드립니다', '다시 쓴 초안');
  const used = await older('inquiry-send-older-use', '[SYNK] 제목만 고침');
  assert.equal(textOf(used), '다시 쓴 초안');assert.match(used, /name="subject"[^>]*value="\[SYNK\] 제목만 고침"/);assert.deepEqual(olderOf(used), []);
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
    { name: 'admin', role: 'admin', demo: false, features: ['production', 'clients', 'path', 'lectures', 'social', 'pages'], allow: { crm: true, research: true, 'ops-health': true, tips: true, 'workroom:stories': true, 'workroom:desk': true } },
    { name: 'producer', role: 'member', demo: false, features: ['production', 'clients'], allow: { crm: true, research: true, 'ops-health': false, tips: false, 'workroom:stories': true, 'workroom:desk': true } },
    { name: 'lectures-only', role: 'member', demo: false, features: ['lectures'], allow: { crm: true, research: false, 'ops-health': false, tips: false, 'workroom:stories': true, 'workroom:desk': false } },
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
test('못 불러온 고객 목록, 상세, 리마인더, 문의 표시는 다시 그려도 30초 동안 되묻지 않고 「다시 불러오기」는 바로 다시 받는다 (2026-12-15)', async () => {
  let now = Date.parse('2026-12-15T12:00:00Z'), listFails = true;
  class FakeDate extends Date { static now() { return now; } }
  const { context, apiCalls, listeners } = makeBaseContext({
    Date: FakeDate,
    onApi: async path => {
      if (path === '/api/crm/customers' && !listFails) return { items: [{ key: 'crm:a', displayName: '합성 고객' }] };
      throw new Error('합성 연결 실패');
    },
  });
  vm.runInContext(readPublic('crm-hub.js'), context);
  // 앱처럼 그릴 때마다 crmHubEnsure를 부른다(app.js shell). 되풀이가 생겨도 시험이 멈추지 않게 200번에서 끊는다
  context.render = () => { context.renders = (context.renders || 0) + 1; if (context.renders < 200) context.crmHubEnsure(); };
  const settle = async () => { for (let i = 0; i < 20; i++) await new Promise(resolve => setImmediate(resolve)); };
  const count = path => apiCalls.filter(call => call.path === path).length;
  context.crmHubEnsure();
  await settle();
  assert.equal(count('/api/crm/customers'), 1, 'a failed list is asked once, not on every render');
  assert.equal(count('/api/crm/reminders'), 1, 'failed reminders are asked once');
  context.render(); context.render(); await settle();
  assert.equal(count('/api/crm/customers'), 1);
  assert.equal(count('/api/crm/reminders'), 1);
  now += 31000; context.render(); await settle();
  assert.equal(count('/api/crm/customers'), 2, 'after the rest it asks again by itself');
  assert.equal(count('/api/crm/reminders'), 2);
  // 쉬는 중이어도 단추는 바로 다시 받는다. 목록이 오면 고른 고객의 상세를 묻고, 상세가 실패해도 그리기마다 되묻지 않는다
  listFails = false;
  const button = { hasAttribute: name => name === 'data-crm-action', dataset: { crmAction: 'reload-customers' }, matches: () => false, closest: () => null };
  for (const listener of listeners.click) await listener({ target: { closest: () => button }, preventDefault() {} });
  await settle();
  assert.equal(count('/api/crm/customers'), 3, 'the reload button does not wait for the rest');
  assert.equal(count('/api/crm/customers/crm%3Aa'), 1, 'the picked customer is asked once');
  context.render(); context.render(); await settle();
  assert.equal(count('/api/crm/customers/crm%3Aa'), 1, 'a failed detail is not asked again on every render');
  // 문의 표시는 받는 중에도, 실패한 뒤에도 그리기마다 묻지 않는다
  context.location = new URL('http://localhost:4191/?tab=crm&section=inquiries');
  context.render(); await settle(); context.render(); context.render(); await settle();
  assert.equal(count('/api/crm/inquiry-meta'), 1, 'inquiry marks are asked once while failing');
  assert.ok(context.renders < 200, 'renders settle instead of looping');
});
