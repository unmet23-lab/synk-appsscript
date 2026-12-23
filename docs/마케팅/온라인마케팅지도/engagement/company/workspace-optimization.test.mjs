import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { createCompanyApp } from './server.mjs';
import { createStaticResponder } from './static-response.mjs';
import { createStudioService } from './studio-service.mjs';
import { createPublicationLearningService } from './publication-learning.mjs';
import { createWeeklySummaryService } from './weekly-summary.mjs';

const AT = '2026-12-07T00:00:00.000Z';

async function fixture(t, { clock = () => AT, ...appOptions } = {}) {
  const nativeFetch = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', (url, ...args) => {
    const parsed = new URL(typeof url === 'string' || url instanceof URL ? url : url.url);
    assert.equal(parsed.hostname, '127.0.0.1', 'No external fetch in optimization tests');
    return nativeFetch(url, ...args);
  });
  const dir = await mkdtemp(join(tmpdir(), 'synk-ws-opt-'));
  const app = createCompanyApp({
    dataDir: dir,
    port: 0,
    allowTestHost: true,
    schedule: false,
    backgroundJobsEnabled: false,
    automationHealthSchedule: false,
    synkIdentityConfig: null,
    synkCustomerIdentityConfig: null,
    teachingConfig: null,
    clock,
    ...appOptions,
  });
  t.after(async () => {
    await app.stop();
    assert.equal(dirname(resolve(dir)), resolve(tmpdir()));
    assert.ok(dir.includes('synk-ws-opt-'));
    await rm(dir, { recursive: true, force: true });
  });
  const admin = app.store.createUser({ name: '관리자', email: 'admin@ws-opt.test', role: 'admin' });
  const member = app.store.createUser({ name: '직원', email: 'member@ws-opt.test', role: 'member', teamId: 't1' });
  const viewer = app.store.createUser({ name: '열람', email: 'viewer@ws-opt.test', role: 'viewer', teamId: 't1' });
  const cookieOf = user => 'synk_company_session=' + app.store.mint('session', user.id, { csrfToken: 'csrf-' + user.id }, 30);
  await app.start();
  return {
    app,
    dir,
    admin,
    member,
    viewer,
    adminCookie: cookieOf(admin),
    memberCookie: cookieOf(member),
    viewerCookie: cookieOf(viewer),
    base: 'http://127.0.0.1:' + app.server.address().port,
  };
}

test('postPerformance.list({ comparisons: false }) omits comparisons and yields identical learning/weekly/health outputs', async t => {
  const f = await fixture(t);
  const { app, admin } = f;
  app.store.put('channels', 'ch-opt', {
    id: 'ch-opt',
    platform: 'youtube',
    displayName: '합성 유튜브',
    canonicalUrl: 'https://www.youtube.com/@syntheticopt',
    active: true,
    ownerIds: [admin.id],
    teamId: null,
  });
  const seeds = [
    ['opt00000001', '2026-11-02T01:00:00.000Z', 100],
    ['opt00000002', '2026-11-09T01:00:00.000Z', 150],
    ['opt00000003', '2026-11-16T01:00:00.000Z', 200],
    ['opt00000004', '2026-12-01T01:00:00.000Z', 420],
  ];
  for (const [vid, publishedAt, views] of seeds) {
    const entry = app.postPerformance.register(admin, {
      channelId: 'ch-opt',
      url: `https://www.youtube.com/watch?v=${vid}`,
      publishedAt,
      title: '합성 게시물 ' + vid,
    }).entry;
    app.store.put('postPerformanceEntries', entry.id, {
      ...app.store.get('postPerformanceEntries', entry.id),
      publicationFormat: 'youtube-video',
    });
    app.postPerformance.manualCheckpoint(admin, entry.id, 72, {
      measuredAt: new Date(Date.parse(publishedAt) + 72 * 3600000).toISOString(),
      metrics: { views, likes: Math.round(views / 10) },
    });
  }
  const template = app.store.get('postPerformanceEntries', app.store.all('postPerformanceEntries')[0].id);
  app.store.transaction(() => {
    for (let n = 5; n <= 120; n++) {
      const id = createHash('sha256').update('opt-' + n).digest('hex');
      const day = String((n % 28) + 1).padStart(2, '0');
      app.store.put('postPerformanceEntries', id, {
        ...template,
        id,
        title: '합성 게시물 ' + n,
        publishedAt: `2026-10-${day}T00:00:00.000Z`,
        url: `https://www.youtube.com/watch?v=opt${String(n).padStart(8, '0')}`,
        postIdentity: `youtube:opt${String(n).padStart(8, '0')}`,
      });
    }
  });

  const full = app.postPerformance.list(admin);
  const light = app.postPerformance.list(admin, { comparisons: false });

  assert.equal(light.entries.length, full.entries.length);
  assert.equal(light.entries.length, 120);
  assert.deepEqual(light.channels, full.channels);
  assert.equal(light.canWrite, full.canWrite);
  assert.equal(light.entries[0].id, full.entries[0].id);
  assert.equal(light.entries[0].channelName, full.entries[0].channelName);
  assert.equal(light.entries[0].canEdit, full.entries[0].canEdit);
  assert.equal(Object.hasOwn(full.entries[0].checkpoints[0], 'comparison'), true);
  assert.equal(Object.hasOwn(light.entries[0].checkpoints[0], 'comparison'), false);
  assert.equal(light.entries[0].checkpoints[0].hours, full.entries[0].checkpoints[0].hours);
  assert.equal(light.entries[0].checkpoints[0].status, full.entries[0].checkpoints[0].status);

  // Deterministic equivalence: publicationLearning & weeklySummary produce identical outputs
  // whether backed by full comparisons or comparisons:false (CA3 + CA5).
  let lightCalls = 0;
  const fullOnlyPerf = { list: u => app.postPerformance.list(u, { comparisons: true }) };
  const lightTrackedPerf = { list: (u, opts) => { if (opts?.comparisons === false) lightCalls++; return app.postPerformance.list(u, opts); } };
  const noPkg = { get() { throw Object.assign(new Error('not found'), { status: 404 }); } };
  const studio = createStudioService({ store: app.store, clock: () => AT });
  const learnFull = createPublicationLearningService({ store: app.store, studio, publicationPackages: noPkg, postPerformance: fullOnlyPerf, clock: () => AT });
  const learnLight = createPublicationLearningService({ store: app.store, studio, publicationPackages: noPkg, postPerformance: lightTrackedPerf, clock: () => AT });
  assert.deepEqual(learnLight.workspace(admin), learnFull.workspace(admin));
  assert.equal(lightCalls, 1, 'publicationLearning must invoke postPerformance.list with { comparisons: false }');

  const weeklyFull = createWeeklySummaryService({ store: app.store, postPerformance: fullOnlyPerf, publicationLearning: learnFull, clock: () => AT });
  const weeklyLight = createWeeklySummaryService({ store: app.store, postPerformance: lightTrackedPerf, publicationLearning: learnLight, clock: () => AT });
  assert.deepEqual(weeklyLight.get(admin), weeklyFull.get(admin));
  assert.equal(lightCalls, 3, 'weeklySummary + its publicationLearning call both use { comparisons: false }');

  // HTTP /api/automation-health stays consistent with readScope + gzip
  const healthRes = await fetch(f.base + '/api/automation-health', { headers: { Cookie: f.adminCookie, 'Accept-Encoding': 'gzip' } });
  assert.equal(healthRes.status, 200);
  assert.equal(healthRes.headers.get('content-encoding'), 'gzip');
  assert.equal(healthRes.headers.get('vary'), 'Accept-Encoding');
  assert.equal(healthRes.headers.get('cache-control'), 'no-store');
  const health = await healthRes.json();
  assert.equal(health.cards.find(c => c.id === 'performance').counts.targets, 120);
});

test('large JSON APIs negotiate gzip compression while 204 responses omit Content-Length', async t => {
  const f = await fixture(t);
  const { app, admin } = f;
  const workflows = Array.from({ length: 40 }, (_, i) => ({
    id: 'wf-' + i,
    name: '합성 자동화 작업 ' + i,
    stage: '운영',
    actor: '서버',
    status: i % 10 === 0 ? 'attention' : 'active',
    summary: '반복 설명 문구 '.repeat(12),
  }));
  app.store.put('workflowBoardSnapshot', 'latest', {
    version: 1,
    revision: 3,
    generatedAt: AT,
    generatedAtExact: AT,
    syncedAt: AT,
    syncedBy: admin.id,
    snapshot: { version: 1, generatedAt: AT, summary: { total: workflows.length }, workflows, github: [], huggingface: [] },
  });

  const plainRes = await fetch(f.base + '/api/workflow-board', { headers: { Cookie: f.adminCookie, 'Accept-Encoding': 'identity' } });
  assert.equal(plainRes.status, 200);
  assert.equal(plainRes.headers.get('content-encoding'), null);
  assert.equal(plainRes.headers.get('vary'), 'Accept-Encoding');
  assert.equal(plainRes.headers.get('cache-control'), 'no-store');
  const expected = await plainRes.json();

  const gzipRes = await fetch(f.base + '/api/workflow-board', { headers: { Cookie: f.adminCookie, 'Accept-Encoding': 'gzip, deflate' } });
  assert.equal(gzipRes.status, 200);
  assert.equal(gzipRes.headers.get('content-encoding'), 'gzip');
  assert.equal(gzipRes.headers.get('vary'), 'Accept-Encoding');
  assert.equal(gzipRes.headers.get('cache-control'), 'no-store');
  assert.ok(Number(gzipRes.headers.get('content-length')) < Buffer.byteLength(JSON.stringify(expected)) / 2);
  assert.deepEqual(await gzipRes.json(), expected);

  const refusedRes = await fetch(f.base + '/api/workflow-board', { headers: { Cookie: f.adminCookie, 'Accept-Encoding': 'gzip;q=0, *;q=1' } });
  assert.equal(refusedRes.status, 200);
  assert.equal(refusedRes.headers.get('content-encoding'), null);
  assert.deepEqual(await refusedRes.json(), expected);

  // GA5: 204 No Content must NOT attach Content-Length
  const preflight = await fetch(f.base + '/api/customer/entry/destinations', {
    method: 'OPTIONS',
    headers: {
      Origin: 'https://synk.im',
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'content-type',
    },
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('content-length'), null);
  assert.equal((await preflight.arrayBuffer()).byteLength, 0);
});

test('/api/workspace-summary adminBadges match all 5 full admin APIs and stay hidden for non-admins/demo', async t => {
  const f = await fixture(t);
  const { app, admin } = f;

  app.store.put('opsApprovals', 'latest', {
    version: 1,
    revision: 1,
    generatedAt: AT,
    syncedAt: AT,
    syncedBy: admin.id,
    channel: 'workspace',
    serverHandoff: [],
    items: [
      { id: 'reels:1', kind: 'reels-dm', title: '릴스 1', summary: '', detail: '', status: 'pending', fingerprint: 'fp-1', createdAt: AT, updatedAt: AT, okLabel: '승인', noLabel: '건너뛰기', url: '', meta: {} },
      { id: 'reels:2', kind: 'reels-dm', title: '릴스 2', summary: '', detail: '', status: 'pending', fingerprint: 'fp-2', createdAt: AT, updatedAt: AT, okLabel: '승인', noLabel: '건너뛰기', url: '', meta: {} },
      { id: 'patch:1', kind: 'auto-patch', title: '패치 1', summary: '', detail: '', status: 'done', fingerprint: 'fp-3', createdAt: AT, updatedAt: AT, okLabel: '승인', noLabel: '건너뛰기', url: '', meta: {} },
    ],
  });
  app.store.put('opsApprovalDecisions', 'reels:2', {
    decisionId: '00000000-0000-4000-8000-000000000001',
    id: 'reels:2',
    kind: 'reels-dm',
    title: '릴스 2',
    fingerprint: 'fp-2',
    decision: 'approve',
    choiceIndex: null,
    feedback: '',
    decidedAt: AT,
    decidedBy: admin.id,
  });

  app.store.put('tipShares', 'snapshot', {
    version: 1,
    generatedAt: AT,
    receivedAt: AT,
    rows: [
      { row: 1, postId: 'p1', verdict: '시안', stage: '시안 나옴', status: '새로', title: '팁 1', draft: { summary: '시안 1' } },
      { row: 2, postId: 'p2', verdict: '시안', stage: '시안 나옴', status: '새로', title: '팁 2', draft: { summary: '시안 2' } },
      { row: 3, postId: 'p3', verdict: '기록', stage: '보류', status: '보류', title: '팁 3', draft: null },
    ],
  });
  app.store.put('tipShareRequests', '2:p2', { id: '2:p2', row: 2, postId: 'p2', to: '적용 중', requestedAt: AT, requestedBy: admin.id });

  app.store.put('collectedItems', 'contest', {
    version: 2,
    section: 'contest',
    generatedAt: AT,
    receivedAt: AT,
    rows: [
      { id: 'c1', title: '공모 1' },
      { id: 'c2', title: '공모 2', screen: { status: 'filtered' } },
      { id: 'c3', title: '공모 3' },
    ],
  });
  app.store.put('collectedItems', 'info', {
    version: 2,
    section: 'info',
    generatedAt: AT,
    receivedAt: AT,
    rows: [{ id: 'i1', title: '정보 1' }],
  });
  app.store.put('collectedDecisions', 'contest:c3', { section: 'contest', id: 'c3', status: '보류', note: '', decidedAt: AT, decidedBy: admin.id });

  const oldIso = '2026-12-05T22:00:00.000Z';
  app.store.put('workflowBoardSnapshot', 'latest', {
    version: 1,
    revision: 2,
    generatedAt: oldIso,
    generatedAtExact: oldIso,
    syncedAt: AT,
    syncedBy: admin.id,
    snapshot: {
      version: 1,
      generatedAt: oldIso,
      summary: {},
      workflows: [
        { id: 'w1', status: 'active' },
        { id: 'w2', status: 'attention' },
        { id: 'w3', status: 'unknown-future' },
      ],
      github: [],
      huggingface: [],
    },
  });

  app.store.put('rsiHealth', 'snapshot', {
    version: 1,
    generatedAt: AT,
    receivedAt: AT,
    status: '정상',
    proposals: [{ id: 'r1' }, { id: 'r2' }, { id: 'r3' }],
    runs: [],
    trend: [],
    candidates: [],
    lessons: [],
  });
  app.store.put('rsiHealthDecisions', 'r1', { id: 'r1', status: '승인', note: '', decidedAt: AT, decidedBy: admin.id });

  const getJson = async path => {
    const res = await fetch(f.base + path, { headers: { Cookie: f.adminCookie } });
    assert.equal(res.status, 200, path);
    return res.json();
  };

  // CA4: Cross-check adminBadges directly against all 5 full admin endpoints
  const [summaryBody, opsBody, tipBody, colBody, wfBody, rsiBody] = await Promise.all([
    getJson('/api/workspace-summary'),
    getJson('/api/ops-approvals'),
    getJson('/api/tip-shares'),
    getJson('/api/collected'),
    getJson('/api/workflow-board'),
    getJson('/api/rsi-health'),
  ]);

  const knownWf = new Set(['active', 'running', 'attention', 'paused', 'one_off']);
  const wfAttention = (wfBody.snapshot?.workflows || []).filter(w => !knownWf.has(w?.status) || w.status === 'attention').length;
  const wfBasis = Math.min(...[wfBody.snapshot?.generatedAt, wfBody.syncedAt].map(v => Date.parse(v || '')).filter(Number.isFinite));
  const wfStale = Number.isFinite(wfBasis) && Date.parse(AT) - wfBasis > 24 * 3600000;
  const colUndecided = (colBody.sections || []).reduce((sum, s) => sum + (Number(s.undecided) || 0), 0);

  assert.deepEqual(summaryBody.adminBadges, {
    opsApprovals: { pending: opsBody.counts.pending },
    tips: { waiting: tipBody.waiting },
    collected: { undecided: colUndecided },
    workflowBoard: { attention: wfAttention, stale: wfStale },
    rsiHealth: { undecided: rsiBody.undecided },
  });
  assert.deepEqual(summaryBody.adminBadges, {
    opsApprovals: { pending: 1 },
    tips: { waiting: 1 },
    collected: { undecided: 2 },
    workflowBoard: { attention: 2, stale: true },
    rsiHealth: { undecided: 2 },
  });

  for (const [label, headers] of [
    ['member', { Cookie: f.memberCookie }],
    ['viewer', { Cookie: f.viewerCookie }],
    ['demo', { Cookie: f.adminCookie, 'X-SYNK-Demo': '1' }],
  ]) {
    const res = await fetch(f.base + '/api/workspace-summary', { headers });
    assert.equal(res.status, 200, label);
    const body = await res.json();
    assert.equal(Object.hasOwn(body, 'adminBadges'), false, `${label} must not see adminBadges`);
  }
});

test('static-response versionHTML runs digest lookups in parallel and preserves exact full-document order', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'synk-static-par-'));
  t.after(async () => {
    assert.equal(dirname(resolve(dir)), resolve(tmpdir()));
    await rm(dir, { recursive: true, force: true });
  });
  const count = 24;
  const tags = [];
  for (let i = 0; i < count; i++) {
    const name = `mod-${i}.js`;
    await writeFile(join(dir, name), `console.log(${i});\n`);
    tags.push(`<script src="/${name}"></script>`);
  }
  const html = Buffer.from(`<!doctype html><html><head>\n${tags.join('\n')}\n</head><body></body></html>`);
  // GA6: Verify actual concurrency (maxInFlight === count) AND exact full HTML string equality
  let inFlight = 0, maxInFlight = 0;
  const respond = createStaticResponder({
    maxEntries: 128,
    maxDigestEntries: 256,
    inspect: async (p, opts) => {
      inFlight++;
      if (inFlight > maxInFlight) maxInFlight = inFlight;
      try { return await stat(p, opts); } finally { inFlight--; }
    },
  });
  const versioned = (await respond.versionHTML(html, {
    documentPath: '/',
    resolveAsset: p => join(dir, p.slice(1)),
  })).toString('utf8');

  assert.equal(maxInFlight, count, `expected all ${count} stat lookups launched concurrently, got maxInFlight=${maxInFlight}`);
  const expectedTags = [];
  for (let i = 0; i < count; i++) {
    const digest = await respond.version(join(dir, `mod-${i}.js`));
    expectedTags.push(`<script src="/mod-${i}.js?v=${digest}"></script>`);
  }
  assert.equal(versioned, `<!doctype html><html><head>\n${expectedTags.join('\n')}\n</head><body></body></html>`);
});

test('workspace shell badges, delayed summary race (GA1), fallback (GA2/CA1), office approvals line repaint (GA3/CA2), and Ctrl+K aliases (GA4)', async () => {
  const readPub = name => readFileSync(new URL('./public/' + name, import.meta.url), 'utf8');
  const apiCalls = [];
  let apiHandler = async path => { apiCalls.push(path); return {}; };
  const microtasks = [];
  const overlayResults = { innerHTML: '' };
  const adminBadgeEl = { hidden: true, textContent: '', classList: { toggle() {} } };
  const adminSrEl = { textContent: '' };

  // 12-13 클라이언트 사무실: 운영 승인함 바로가기는 사무실 목록 끝의 한 줄이다. 요약이 오면 wsOfficeSyncAdminRow가 사무실 칠하기를 부르고,
  // 칠하기는 칸마다 마지막으로 넣은 글과 견줘 바뀐 칸만 간다(wsOfficeSet). 누르는 동안에는 뗀 뒤로 미룬다(wsOfficePressed, wsOfficeDefer).
  // 처음 화면 그리기가 빈 목록 끝을 넣어 두었다(wsOfficeAfterRender가 넣은 글을 기억한다).
  const officeBody = { id: 'ws-inbox-body', _wsHtml: '', html: '', writes: 0, get innerHTML() { return this.html; }, set innerHTML(value) { this.html = value; this.writes++; } };

  let fakeNow = 1000000;
  const docListeners = new Map();
  const winListeners = new Map();
  const addListener = (map, type, fn) => { const list = map.get(type) || []; list.push(fn); map.set(type, list); };
  const removeListener = (map, type, fn) => { const list = map.get(type); if (list) map.set(type, list.filter(item => item !== fn)); };
  const fireListener = (map, type, event = {}) => { for (const fn of [...(map.get(type) || [])]) fn(event); };
  let intervalCallback = null;
  class FakeDate extends Date {
    constructor(...args) { super(...(args.length ? args : [fakeNow])); }
    static now() { return fakeNow; }
  }

  const apiResponseVersions = new WeakMap();
  const withVer = (obj, ver) => { if (ver && obj && typeof obj === 'object') apiResponseVersions.set(obj, ver); return obj; };
  let turnPaintCount = 0;

  const context = vm.createContext({
    console,
    Date: FakeDate,
    Intl,
    URL,
    URLSearchParams,
    Math,
    Number,
    String,
    Array,
    Object,
    Map,
    Set,
    WeakMap,
    Boolean,
    JSON,
    Promise,
    AbortController,
    apiResponseVersions,
    escape: v => String(v ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;'),
    icon: name => `<i data-icon="${name}"></i>`,
    platformMark: p => `<i>${p}</i>`,
    channelName: c => c.displayName || c.id,
    channelSearchText: c => (c.displayName || '').toLowerCase(),
    searchIcon: () => '',
    isAdmin: () => context.state.user?.role === 'admin',
    isViewer: () => context.state.user?.role === 'viewer',
    isDemoMode: () => context.demoMode === true,
    waFeature: () => true,
    waViewAllowed: () => true,
    waAccess: () => ({ companies: ['synk'] }),
    waCatalog: () => ({ companies: [{ id: 'synk', name: 'SYNK' }] }),
    waMembershipText: () => '관리자',
    waWorkroomViews: () => ['desk', 'clients'],
    workspaceAvailableTabs: () => [['home', '오늘', 'sun'], ['messenger', '메신저', 'chat'], ['path', 'PATH 업무', 'compass'], ['members', '사람·조직', 'users']],
    workspaceTurnTotal: () => 0,
    workspaceTurnModel: () => ({ total: 0, items: [], notes: [], groups: { sns: 'hidden' }, today: '2026-12-07' }),
    workspaceTurnPaint: () => {
      turnPaintCount++;
      if (vm.runInContext('wsOfficePressed()', context)) { vm.runInContext('wsOfficeDefer()', context); return; }
      vm.runInContext('wsOfficeSet("ws-inbox-body", wsOfficeOpsApprovalLine())', context);
    },
    wsDeckItems: () => [],
    wsTurnState: () => ({ failed: [], loading: [] }),
    wsOfficeRoom: () => context.selectedRoom || '',
    wsOfficeSnsLine: () => '',
    WS_GROUPS: { sns: 'SNS' },
    WS_DECK_BACK: 3,
    WS_ROOM_GROUPS: {},
    WS_TURN_GROUPS: [],
    state: { user: { id: 'admin-1', name: '유호', role: 'admin' }, tab: 'home', data: { channels: [] }, workspaceToolsOpen: false },
    demoMode: false,
    selectedRoom: '',
    overlay: {},
    $: () => overlayResults,
    location: new URL('https://workspace.synk.im/?tab=home'),
    history: { replaceState() {}, pushState() {}, back() {} },
    crypto: { randomUUID: () => '00000000-0000-4000-8000-000000000099' },
    setTimeout: fn => { microtasks.push(fn); return microtasks.length; },
    clearTimeout() {},
    setInterval: fn => { intervalCallback = fn; return 1; },
    clearInterval() {},
    requestAnimationFrame: fn => fn(),
    queueMicrotask: fn => microtasks.push(fn),
    api: async (path, body, method, opts) => apiHandler(path, body, method, opts),
    notify() {},
    document: {
      hidden: false,
      visibilityState: 'visible',
      documentElement: { dataset: {} },
      activeElement: null,
      addEventListener(type, fn) { addListener(docListeners, type, fn); },
      removeEventListener(type, fn) { removeListener(docListeners, type, fn); },
      getElementById: id => (id === 'ws-inbox-body' ? officeBody : null),
      querySelector() { return null; },
      querySelectorAll(sel) {
        if (sel === '[data-ws-admin-count]') return [adminBadgeEl];
        if (sel === '[data-ws-admin-sr]') return [adminSrEl];
        return [];
      },
    },
    window: {
      addEventListener(type, fn) { addListener(winListeners, type, fn); },
      removeEventListener(type, fn) { removeListener(winListeners, type, fn); },
      scrollTo() {},
    },
  });

  for (const file of ['workspace.js', 'ops-approvals.js', 'workflow-board.js', 'rsi-health.js', 'collected.js', 'tip-shares.js']) {
    vm.runInContext(readPub(file), context, { filename: file });
  }
  const marin = readPub('marin-home.js');
  const marinFn = name => {
    const start = marin.search(new RegExp('^function ' + name + '\\(', 'm'));
    assert.ok(start >= 0, name);
    let source = '';
    for (const line of marin.slice(start).split(/\r?\n/)) {
      source += (source ? '\n' : '') + line;
      try { new vm.Script('(' + source + ')'); return source; } catch (error) { if (!(error instanceof SyntaxError)) throw error; }
    }
    throw new Error('incomplete ' + name);
  };
  const marinDecl = name => { const line = marin.split(/\r?\n/).find(row => row.startsWith(`const ${name}=`)); assert.ok(line, name); return line; };
  vm.runInContext([marinDecl('wsO'), marinDecl('wsDemo'), ...['wsOfficeOpsApprovalLine', 'wsOfficeSyncAdminRow', 'wsOfficePressed', 'wsOfficeDefer', 'wsOfficeSet'].map(marinFn)].join('\n'), context, { filename: 'marin-home-office.js' });
  // 진짜 칠하기도 다른 일보다 먼저 누름을 본다
  assert.match(marinFn('wsOfficePaint'), /const root=document\.getElementById\('ws-inbox'\);if\(!root\)return;\s*if\(!model\)\{try\{model=workspaceTurnModel\(\);\}catch\{return;\}\}\s*if\(!user&&wsOfficePressed\(\)\)\{wsOfficeDefer\(\);return;\}/);
  const officePending = () => (/data-ws-ops-pending="(\d+)"/.exec(officeBody.html) || [])[1] || null;
  const appSrc = readPub('app.js');
  vm.runInContext(appSrc.slice(appSrc.indexOf('function renderCommandResults('), appSrc.indexOf("document.addEventListener('input',event=>{if(event.target.matches('[data-command-search]'))")), context, { filename: 'app-cmd-slice.js' });

  const flush = async () => {
    for (let i = 0; i < 6; i++) {
      while (microtasks.length) microtasks.shift()();
      await Promise.resolve();
    }
  };

  // 1) Initial sidebar render before summary arrives does NOT eagerly fetch 5 heavy admin APIs
  vm.runInContext('workspaceSideNav(false); workspaceTabBar(false);', context);
  await flush();
  assert.deepEqual(apiCalls, [], 'no eager individual admin API calls before workspace-summary');

  // 2) GA1: Delayed summary (started at t=1000000 with pending=1) arrives AFTER detail load (at t=1001000 with pending=0)
  let resolveDelayedSummary;
  apiHandler = path => {
    apiCalls.push(path);
    if (path === '/api/workspace-summary') return new Promise(r => { resolveDelayedSummary = r; });
    if (path === '/api/ops-approvals') return Promise.resolve({ hasSnapshot: true, counts: { pending: 0 }, items: [] });
    return Promise.resolve({});
  };
  const summaryTask = vm.runInContext('refreshWorkspaceSummary()', context);
  fakeNow += 1000;
  await vm.runInContext('opsApprovalsLoad({ quiet: true })', context);
  assert.equal(vm.runInContext('opsApprovalsPendingCount()', context), 0);
  fakeNow += 1000;
  resolveDelayedSummary({
    messenger: { unread: 0 },
    adminBadges: { opsApprovals: { pending: 1 }, tips: { waiting: 0 }, collected: { undecided: 0 }, workflowBoard: { attention: 0, stale: false }, rsiHealth: { undecided: 0 } },
  });
  await summaryTask;
  assert.equal(vm.runInContext('opsApprovalsPendingCount()', context), 0, 'GA1: stale delayed summary must not overwrite newer detail load');
  assert.equal(adminBadgeEl.hidden, true, 'GA1: aggregate badge stays hidden at 0');
  assert.equal(vm.runInContext('wsOfficeOpsApprovalLine()', context), '', 'GA1: office shortcut must not resurrect from stale summary');
  assert.equal(officeBody.html, '', 'GA1: nothing painted for the stale summary');

  // 3) Newer summary (started after detail load) updates pending to 5 & patches .wj-more non-destructively (GA3/CA2)
  fakeNow += 5000;
  apiHandler = async path => {
    apiCalls.push(path);
    return {
      messenger: { unread: 2 },
      adminBadges: { opsApprovals: { pending: 5 }, tips: { waiting: 1 }, collected: { undecided: 2 }, workflowBoard: { attention: 1, stale: false }, rsiHealth: { undecided: 3 } },
    };
  };
  await vm.runInContext('refreshWorkspaceSummary()', context);
  assert.equal(adminBadgeEl.textContent, '12');
  assert.equal(officePending(), '5', 'GA3: the office line shows the new count');
  assert.equal(officeBody.writes, 1);
  // Repeat 20s poll with unchanged pending=5 -> the office is repainted but the list part is not written again
  fakeNow += 20000;
  const paintsBeforePoll = turnPaintCount;
  await vm.runInContext('refreshWorkspaceSummary()', context);
  assert.ok(turnPaintCount > paintsBeforePoll, 'GA3/CA2: the summary asks the office to repaint');
  assert.equal(officeBody.writes, 1, 'GA3/CA2: unchanged pending count causes zero DOM rewrites');

  // Pending changes 5 -> 3 -> updates only .ws-num textContent in place (same element reference!)
  fakeNow += 20000;
  apiHandler = async path => {
    apiCalls.push(path);
    return {
      messenger: { unread: 0 },
      adminBadges: { opsApprovals: { pending: 3 }, tips: { waiting: 0 }, collected: { undecided: 0 }, workflowBoard: { attention: 0, stale: false }, rsiHealth: { undecided: 0 } },
    };
  };
  await vm.runInContext('refreshWorkspaceSummary()', context);
  assert.equal(officePending(), '3', 'GA3: a changed count rewrites only that part');
  assert.equal(officeBody.writes, 2);

  // 4) GA4: Ctrl+K menu search preserves legacy '상담·정착' and '사람·조직' plus new aliases & badges
  for (const [q, expectedTab] of [['상담·정착', 'path'], ['사람·조직', 'members'], ['릴스', 'ops-approvals'], ['계기판', 'workflow-board'], ['자기개선', 'rsi']]) {
    vm.runInContext(`renderCommandResults(${JSON.stringify(q)})`, context);
    assert.match(overlayResults.innerHTML, new RegExp(`data-tab="${expectedTab}"`), `Ctrl+K query "${q}"`);
  }
  vm.runInContext('renderCommandResults("릴스")', context);
  assert.match(overlayResults.innerHTML, /command-badge[^>]*>3<\/b>/);

  // 5) CA1: Partial adminBadges (missing workflowBoard) triggers fallback ONLY for missing key
  apiCalls.length = 0;
  fakeNow += 15 * 60000;
  apiHandler = async path => {
    apiCalls.push(path);
    if (path === '/api/workspace-summary') {
      return { messenger: { unread: 0 }, adminBadges: { opsApprovals: { pending: 2 }, tips: { waiting: 0 }, collected: { undecided: 0 }, rsiHealth: { undecided: 0 } } };
    }
    return { hasSnapshot: false };
  };
  await vm.runInContext('refreshWorkspaceSummary()', context);
  await flush();
  assert.equal(apiCalls.includes('/api/workflow-board'), true, 'CA1: missing key immediately falls back to /api/workflow-board');
  assert.equal(apiCalls.includes('/api/ops-approvals'), false, 'CA1: present key does not redundantly fetch /api/ops-approvals');

  // 6) GA2: Legacy server without adminBadges immediately triggers fallback reads without needing dock rerender
  apiCalls.length = 0;
  vm.runInContext('resetWorkspaceModule(); opsApprovals.loadedAt=0; opsApprovals.triedAt=0; opsApprovals.badgeOrder=0;', context);
  fakeNow += 15 * 60000;
  apiHandler = async path => {
    apiCalls.push(path);
    if (path === '/api/workspace-summary') return { messenger: { unread: 0 } };
    if (path === '/api/ops-approvals') return { hasSnapshot: true, counts: { pending: 4 }, items: [] };
    return {};
  };
  await vm.runInContext('refreshWorkspaceSummary()', context);
  await flush();
  assert.equal(apiCalls.includes('/api/ops-approvals'), true, 'GA2: legacy server triggers immediate fallback for ops-approvals');
  assert.equal(vm.runInContext('opsApprovalsPendingCount()', context), 4, 'GA2: badge reflects fallback count immediately');

  // 7) r2 GA1/GA4: Reverse order — older detail (started first, pending=1) arrives AFTER newer summary started (pending=0)
  // Both use logical readOrder from request start, so newer summary(0) MUST win over older detail(1)!
  let resolveOldDetail, resolveNewSummary;
  apiHandler = path => {
    apiCalls.push(path);
    if (path === '/api/ops-approvals') return new Promise(r => { resolveOldDetail = r; });
    if (path === '/api/workspace-summary') return new Promise(r => { resolveNewSummary = r; });
    return Promise.resolve({});
  };
  const oldDetailTask = vm.runInContext('opsApprovalsLoad({ quiet: true })', context);
  fakeNow += 500;
  const newSummaryTask = vm.runInContext('refreshWorkspaceSummary()', context);
  fakeNow += 500;
  resolveOldDetail({ hasSnapshot: true, counts: { pending: 1 }, items: [] });
  await oldDetailTask;
  fakeNow += 500;
  resolveNewSummary({
    messenger: { unread: 0 },
    adminBadges: { opsApprovals: { pending: 0 }, tips: { waiting: 0 }, collected: { undecided: 0 }, workflowBoard: { attention: 0, stale: false }, rsiHealth: { undecided: 0 } },
  });
  await newSummaryTask;
  assert.equal(vm.runInContext('opsApprovalsPendingCount()', context), 0, 'r2 GA1: newer summary(0) overrides older detail(1)');
  assert.equal(officePending(), null, 'r2 GA1: office shortcut clears when newer summary has 0 pending');

  // 8) r2 GA2: Pointer pressed on office ops shortcut defers removal until pointerup so click is never cancelled
  apiHandler = async () => ({
    messenger: { unread: 0 },
    adminBadges: { opsApprovals: { pending: 2 }, tips: { waiting: 0 }, collected: { undecided: 0 }, workflowBoard: { attention: 0, stale: false }, rsiHealth: { undecided: 0 } },
  });
  await vm.runInContext('refreshWorkspaceSummary()', context);
  assert.equal(officePending(), '2', 'office ops shortcut present before press');
  fireListener(docListeners, 'pointerdown');
  apiHandler = async () => ({
    messenger: { unread: 0 },
    adminBadges: { opsApprovals: { pending: 0 }, tips: { waiting: 0 }, collected: { undecided: 0 }, workflowBoard: { attention: 0, stale: false }, rsiHealth: { undecided: 0 } },
  });
  await vm.runInContext('refreshWorkspaceSummary()', context);
  assert.equal(officePending(), '2', 'r2 GA2: link stays mounted while pointer is pressed');
  fireListener(docListeners, 'pointerup');
  assert.equal(officePending(), '2', 'r2 GA2: link stays mounted synchronously through pointerup/click dispatch');
  await flush();
  assert.equal(officePending(), null, 'r2 GA2: link is removed cleanly right after pointerup turn completes');

  // 9) r2 GA3 + r3 GA3: Slow 21s response still applies, short duplicates skip within 15s, AND a hung request never blocks the 20s poll
  vm.runInContext('resetWorkspaceModule();', context);
  const slowResolvers = [];
  apiHandler = path => {
    apiCalls.push(path);
    if (path === '/api/workspace-summary') return new Promise(r => slowResolvers.push(r));
    return Promise.resolve({});
  };
  vm.runInContext('startWorkspaceSummary()', context);
  assert.equal(slowResolvers.length, 1, 'initial summary request sent');
  // Duplicate call within 15s window is skipped
  fakeNow += 5000;
  vm.runInContext('refreshWorkspaceSummary()', context);
  assert.equal(slowResolvers.length, 1, 'short duplicate within 15s skips');
  // 20s tick fires while first request is still pending (e.g. hung or slow 21s) -> MUST fire req2 so polling never freezes!
  fakeNow += 15000;
  intervalCallback();
  assert.equal(slowResolvers.length, 2, 'r3 GA3: 20s tick fires even when previous request hangs');
  // Even if req1 finishes at 21s (before req2), req1 is NOT discarded because summaryOrder has not advanced yet!
  slowResolvers[0](withVer({
    messenger: { unread: 3 },
    adminBadges: { opsApprovals: { pending: 6 }, tips: { waiting: 0 }, collected: { undecided: 0 }, workflowBoard: { attention: 0, stale: false }, rsiHealth: { undecided: 0 } },
  }, 'boot-A:10'));
  await flush();
  assert.equal(vm.runInContext('workspaceModule.summary?.messenger?.unread', context), 3, 'r2 GA3: slow 21s response applies cleanly');
  assert.equal(adminBadgeEl.textContent, '6', 'r2 GA3: admin badge reflects slow 21s response');
  // And req2 arriving with newer server version advances cleanly; older out-of-order version is rejected
  slowResolvers[1](withVer({
    messenger: { unread: 4 },
    adminBadges: { opsApprovals: { pending: 2 }, tips: { waiting: 0 }, collected: { undecided: 0 }, workflowBoard: { attention: 0, stale: false }, rsiHealth: { undecided: 0 } },
  }, 'boot-A:11'));
  await flush();
  assert.equal(vm.runInContext('workspaceModule.summary?.messenger?.unread', context), 4, 'r3 GA3: newer poll updates cleanly');
  assert.equal(adminBadgeEl.textContent, '2');

  // 10) r3 GA4/GA6: Server X-SYNK-Data-Version linearizes network reordering in BOTH directions
  // Direction A: summary started FIRST but read DB LATER (seq 21, pending=0); detail started LATER but read DB EARLIER (seq 20, pending=1)
  let rSumA, rDetA;
  apiHandler = path => {
    if (path === '/api/workspace-summary') return new Promise(r => { rSumA = r; });
    if (path === '/api/ops-approvals') return new Promise(r => { rDetA = r; });
    return Promise.resolve({});
  };
  fakeNow += 20000;
  const pSumA = vm.runInContext('refreshWorkspaceSummary()', context);
  const pDetA = vm.runInContext('opsApprovalsLoad({ quiet: true })', context);
  rDetA(withVer({ hasSnapshot: true, counts: { pending: 1 }, items: [{ id: 'a', status: 'pending' }] }, 'boot-A:20'));
  await pDetA;
  rSumA(withVer({
    messenger: { unread: 0 },
    adminBadges: { opsApprovals: { pending: 0 }, tips: { waiting: 0 }, collected: { undecided: 0 }, workflowBoard: { attention: 0, stale: false }, rsiHealth: { undecided: 0 } },
  }, 'boot-A:21'));
  await pSumA;
  assert.equal(vm.runInContext('opsApprovalsPendingCount()', context), 0, 'r3 GA4/GA6: higher server seq on summary(21) beats higher client order on detail(20)');

  // Direction B: detail started FIRST but read DB LATER (seq 23, pending=0); summary started LATER but read DB EARLIER (seq 22, pending=2)
  let rDetB, rSumB;
  apiHandler = path => {
    if (path === '/api/ops-approvals') return new Promise(r => { rDetB = r; });
    if (path === '/api/workspace-summary') return new Promise(r => { rSumB = r; });
    return Promise.resolve({});
  };
  fakeNow += 20000;
  const pDetB = vm.runInContext('opsApprovalsLoad({ quiet: true })', context);
  const pSumB = vm.runInContext('refreshWorkspaceSummary()', context);
  rSumB(withVer({
    messenger: { unread: 0 },
    adminBadges: { opsApprovals: { pending: 2 }, tips: { waiting: 0 }, collected: { undecided: 0 }, workflowBoard: { attention: 0, stale: false }, rsiHealth: { undecided: 0 } },
  }, 'boot-A:22'));
  await pSumB;
  rDetB(withVer({ hasSnapshot: true, counts: { pending: 0 }, items: [] }, 'boot-A:23'));
  await pDetB;
  assert.equal(vm.runInContext('opsApprovalsPendingCount()', context), 0, 'r3 GA4/GA6: higher server seq on detail(23) beats higher client order on summary(22)');

  // 11) r3 GA1: Optimistic opsApprovalsDecide does NOT fake-bump badgeOrder to override a fresher 0-pending summary
  apiHandler = async path => {
    if (path === '/api/ops-approvals') {
      return withVer({
        hasSnapshot: true,
        counts: { pending: 2 },
        items: [
          { id: 'a', kind: 'reels-dm', fingerprint: 'fp-a', status: 'pending', title: 'A', meta: {} },
          { id: 'b', kind: 'reels-dm', fingerprint: 'fp-b', status: 'pending', title: 'B', meta: {} },
        ],
      }, 'boot-A:30');
    }
    return {};
  };
  await vm.runInContext('opsApprovalsLoad({ quiet: true })', context);
  assert.equal(vm.runInContext('opsApprovalsPendingCount()', context), 2);
  // Another admin already decided 'b' (seq 31); now we decide 'a' (seq 32), while reload is still pending
  let holdReload;
  apiHandler = path => {
    if (path === '/api/ops-approvals/decide') {
      return Promise.resolve(withVer({ ok: true, decision: { decisionId: 'dec-a', decision: 'approve', decidedAt: AT, decidedBy: 'admin-1' } }, 'boot-A:32'));
    }
    if (path === '/api/ops-approvals') return new Promise(r => { holdReload = r; });
    if (path === '/api/workspace-summary') {
      return Promise.resolve(withVer({
        messenger: { unread: 0 },
        adminBadges: { opsApprovals: { pending: 0 }, tips: { waiting: 0 }, collected: { undecided: 0 }, workflowBoard: { attention: 0, stale: false }, rsiHealth: { undecided: 0 } },
      }, 'boot-A:32'));
    }
    return Promise.resolve({});
  };
  await vm.runInContext('opsApprovalsDecide(opsApprovals.data.items[0], "approve")', context);
  fakeNow += 20000;
  await vm.runInContext('refreshWorkspaceSummary()', context);
  assert.equal(vm.runInContext('opsApprovalsPendingCount()', context), 0, 'r3 GA1: stale local item b must not resurrect pending=1 over fresh summary(seq 32, pending=0)');
  holdReload?.(withVer({ hasSnapshot: true, counts: { pending: 0 }, items: [] }, 'boot-A:32'));
  await flush();

  // 12) r3 GA2: rsiHealthDecide and tipSharesMutate update badgeOrder & version so counts drop immediately
  apiHandler = async path => {
    if (path === '/api/workspace-summary') {
      return withVer({
        messenger: { unread: 0 },
        adminBadges: { opsApprovals: { pending: 0 }, tips: { waiting: 1 }, collected: { undecided: 0 }, workflowBoard: { attention: 0, stale: false }, rsiHealth: { undecided: 1 } },
      }, 'boot-A:40');
    }
    if (path === '/api/rsi-health/decision') return withVer({ status: '정상', undecided: 0, proposals: [] }, 'boot-A:41');
    if (path === '/api/tip-shares/request') return withVer({ waiting: 0, rows: [] }, 'boot-A:42');
    return {};
  };
  fakeNow += 20000;
  await vm.runInContext('refreshWorkspaceSummary()', context);
  assert.equal(vm.runInContext('rsiHealthUndecided()', context), 1);
  assert.equal(vm.runInContext('tipSharesWaitingCount()', context), 1);
  await vm.runInContext('rsiHealthDecide({ id: "p1", status: "" }, "승인", "")', context);
  assert.equal(vm.runInContext('rsiHealthUndecided()', context), 0, 'r3 GA2: rsiHealthDecide immediately drops badge to 0');
  await vm.runInContext('tipSharesMutate("/api/tip-shares/request", { row: 1, postId: "p1", to: "적용 중" }, { row: 1, postId: "p1" }, "")', context);
  assert.equal(vm.runInContext('tipSharesWaitingCount()', context), 0, 'r3 GA2: tipSharesMutate immediately drops badge to 0');

  // 13) r3 GA5: repaints that arrive while the pointer is pressed wait for one release, then paint once
  apiHandler = async () => ({ messenger: { unread: 0 }, adminBadges: { opsApprovals: { pending: 4 }, tips: { waiting: 0 }, collected: { undecided: 0 }, workflowBoard: { attention: 0, stale: false }, rsiHealth: { undecided: 0 } } });
  fireListener(docListeners, 'pointerdown');
  const releaseHooks = (docListeners.get('pointerup') || []).length;
  await vm.runInContext('refreshWorkspaceSummary({ force: true })', context);
  vm.runInContext('wsOfficeSyncAdminRow()', context);
  assert.equal(officePending(), null, 'r3 GA5: the office is not written while the pointer is pressed');
  assert.equal((docListeners.get('pointerup') || []).length, releaseHooks + 1, 'r3 GA5: one release hook, however many repaints wait');
  fireListener(docListeners, 'pointerup');
  assert.equal(officePending(), null, 'r3 GA5: the click on release still lands on the old line');
  turnPaintCount = 0;
  await flush();
  assert.equal(turnPaintCount, 1, 'r3 GA5: deferred office repaint runs once right after pointerup');
  assert.equal(officePending(), '4', 'r3 GA5: the office updates cleanly after release');
  assert.equal((docListeners.get('pointerup') || []).length, releaseHooks, 'r3 GA5: the release hook is removed');

  // 14) r5 GA1 & GA3: Server responseSeq linearizes messenger separate-SQLite unread changes in BOTH arrival orders even when company writeSeq is identical
  const badgeZero = { opsApprovals: { pending: 0 }, tips: { waiting: 0 }, collected: { undecided: 0 }, workflowBoard: { attention: 0, stale: false }, rsiHealth: { undecided: 0 } };
  // Case A: started FIRST, read server LATER (resp 102, unread=0) vs started LATER, read server EARLIER (resp 101, unread=1); resp 101 arrives first, then resp 102
  let rMsgA1, rMsgA2;
  apiHandler = path => {
    if (path === '/api/workspace-summary') {
      if (!rMsgA1) return new Promise(r => { rMsgA1 = r; });
      return new Promise(r => { rMsgA2 = r; });
    }
    return Promise.resolve({});
  };
  fakeNow += 20000;
  const pMsgA1 = vm.runInContext('refreshWorkspaceSummary({ force: true })', context);
  const pMsgA2 = vm.runInContext('refreshWorkspaceSummary({ force: true })', context);
  rMsgA2(withVer({ messenger: { unread: 1 }, adminBadges: badgeZero }, 'boot-A:50:101'));
  await pMsgA2;
  assert.equal(vm.runInContext('workspaceModule.summary?.messenger?.unread', context), 1);
  rMsgA1(withVer({ messenger: { unread: 0 }, adminBadges: badgeZero }, 'boot-A:50:102'));
  await pMsgA1;
  assert.equal(vm.runInContext('workspaceModule.summary?.messenger?.unread', context), 0, 'r5 GA1: earlier-started request with newer server respSeq(102) wins over later-started older respSeq(101)');

  // Case B: started FIRST, read server LATER (resp 104, unread=0) arrives FIRST; then started LATER, read server EARLIER (resp 103, unread=1) arrives AFTER
  let rMsgB1, rMsgB2;
  apiHandler = path => {
    if (path === '/api/workspace-summary') {
      if (!rMsgB1) return new Promise(r => { rMsgB1 = r; });
      return new Promise(r => { rMsgB2 = r; });
    }
    return Promise.resolve({});
  };
  fakeNow += 20000;
  const pMsgB1 = vm.runInContext('refreshWorkspaceSummary({ force: true })', context);
  const pMsgB2 = vm.runInContext('refreshWorkspaceSummary({ force: true })', context);
  rMsgB1(withVer({ messenger: { unread: 0 }, adminBadges: badgeZero }, 'boot-A:50:104'));
  await pMsgB1;
  assert.equal(vm.runInContext('workspaceModule.summary?.messenger?.unread', context), 0);
  rMsgB2(withVer({ messenger: { unread: 1 }, adminBadges: badgeZero }, 'boot-A:50:103'));
  await pMsgB2;
  assert.equal(vm.runInContext('workspaceModule.summary?.messenger?.unread', context), 0, 'r5 GA3: later-started request with older server respSeq(103) cannot resurrect unread=1 over respSeq(104)');

  // 15) r4 GA2: 0 -> 1 -> 2 -> 1 writes the list part only when the line changes, and a same-text repaint writes nothing
  apiHandler = async () => withVer({ messenger: { unread: 0 }, adminBadges: badgeZero }, 'boot-A:51:104');
  await vm.runInContext('refreshWorkspaceSummary({ force: true })', context);
  assert.equal(vm.runInContext('wsOfficeOpsApprovalLine()', context), '');
  const writesAtZero = officeBody.writes;
  apiHandler = async () => withVer({ messenger: { unread: 0 }, adminBadges: { ...badgeZero, opsApprovals: { pending: 1 } } }, 'boot-A:51:105');
  await vm.runInContext('refreshWorkspaceSummary({ force: true })', context);
  const line1 = officeBody.html;
  assert.match(line1, /^<a class="ws-o-ops" href="\/\?tab=ops-approvals" data-action="tab" data-tab="ops-approvals" data-ws-ops-approval data-ws-ops-pending="1">/, 'r4 GA2: 0->1 paints the line');
  assert.match(line1, /운영 승인함에 결정할 항목 <b class="ws-num">1<\/b>건/);
  apiHandler = async () => withVer({ messenger: { unread: 0 }, adminBadges: { ...badgeZero, opsApprovals: { pending: 2 } } }, 'boot-A:52:106');
  await vm.runInContext('refreshWorkspaceSummary({ force: true })', context);
  apiHandler = async () => withVer({ messenger: { unread: 0 }, adminBadges: { ...badgeZero, opsApprovals: { pending: 1 } } }, 'boot-A:53:107');
  await vm.runInContext('refreshWorkspaceSummary({ force: true })', context);
  assert.equal(officeBody.html, line1, 'r4 GA2: 1->2->1 paints the same line again');
  assert.equal(officeBody.writes, writesAtZero + 3, 'r4 GA2: one write per change');
  vm.runInContext('workspaceTurnPaint()', context);
  assert.equal(officeBody.writes, writesAtZero + 3, 'r4 GA2: a same-text repaint performs 0 innerHTML writes');
  // 카본 M1: 같은 글이면 쓰기를 건너뛰니, 사무실 밖에서 승인 수를 실제로 바꾼 뒤에도 그리지 않는지 보고
  // 사무실로 돌아오면 바뀐 수가 한 번 그려지는 대조로 갈래가 진짜 갈리는지 확인한다
  vm.runInContext("state.tab='messenger'", context);
  apiHandler = async () => withVer({ messenger: { unread: 0 }, adminBadges: { ...badgeZero, opsApprovals: { pending: 2 } } }, 'boot-A:54:108');
  await vm.runInContext('refreshWorkspaceSummary({ force: true })', context);
  vm.runInContext('wsOfficeSyncAdminRow()', context);
  assert.equal(officeBody.writes, writesAtZero + 3, 'off the office the summary never paints it');
  assert.equal(officeBody.html, line1, 'off the office the line stays as it was');
  vm.runInContext("state.tab='home';wsOfficeSyncAdminRow()", context);
  assert.equal(officeBody.writes, writesAtZero + 4, 'back in the office the changed count paints once');
  assert.match(officeBody.html, /결정할 항목 <b class="ws-num">2<\/b>건/);

  // 16) r5 GA2 + r6 GA1/GA2: Rapid force refreshes (both 2.5s/8x and slow 21s/31x) abort 0 healthy requests and apply every completion to workspaceModule.summary
  vm.runInContext('resetWorkspaceModule();', context);
  const runBurst = async (ticks, latencyMs) => {
    const pendingForce = [];
    let aborts = 0, respSeq = 200, nextUnread = 0, applied = 0, prevSummary = null;
    apiHandler = (path, _body, _method, opts) => {
      if (path === '/api/workspace-summary') {
        const startAt = fakeNow;
        let done = false;
        return new Promise((resolve, reject) => {
          const item = { finishAt: startAt + latencyMs, resolve: v => { if (!done) { done = true; resolve(v); } } };
          pendingForce.push(item);
          opts?.signal?.addEventListener('abort', () => {
            if (!done) {
              done = true;
              aborts++;
              reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
            }
          });
        });
      }
      return Promise.resolve({});
    };
    for (let s = 0; s < ticks; s++) {
      vm.runInContext('refreshWorkspaceSummary({ force: true })', context);
      fakeNow += 1000;
      for (const item of [...pendingForce]) {
        if (item.finishAt <= fakeNow) {
          pendingForce.splice(pendingForce.indexOf(item), 1);
          const payload = withVer({ messenger: { unread: ++nextUnread }, adminBadges: badgeZero }, `boot-A:60:${++respSeq}`);
          item.resolve(payload);
          await flush();
          const cur = vm.runInContext('workspaceModule.summary', context);
          if (cur !== prevSummary && cur?.messenger?.unread === nextUnread) {
            applied++;
            prevSummary = cur;
          }
        }
      }
      await flush();
    }
    return { aborts, applied, unread: vm.runInContext('workspaceModule.summary?.messenger?.unread', context) };
  };
  const burstFast = await runBurst(8, 2500);
  assert.equal(burstFast.aborts, 0, 'r5 GA2: 1s-spaced force refreshes with 2.5s latency abort 0 healthy requests');
  assert.equal(burstFast.applied, 6, 'r6 GA1: verify all 6 completions actually updated workspaceModule.summary');
  assert.equal(burstFast.unread, 6);

  vm.runInContext('resetWorkspaceModule();', context);
  const burstSlow = await runBurst(31, 21000);
  assert.equal(burstSlow.aborts, 0, 'r6 GA2: 1s-spaced 31 force refreshes with 21s latency abort 0 healthy requests');
  assert.equal(burstSlow.applied, 11, 'r6 GA2: all 11 completions within 31s actually update workspaceModule.summary');
  assert.equal(burstSlow.unread, 11);

  // 17) r4 GA3: Repeated 20s polls on hung requests abort requests older than 35s and cap active fetches at 2
  vm.runInContext('resetWorkspaceModule();', context);
  let activeFetches = 0, abortedFetches = 0;
  apiHandler = (path, _body, _method, opts) => {
    if (path === '/api/workspace-summary') {
      activeFetches++;
      return new Promise((_resolve, reject) => {
        opts?.signal?.addEventListener('abort', () => {
          activeFetches--;
          abortedFetches++;
          reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
        });
      });
    }
    return Promise.resolve({});
  };
  vm.runInContext('startWorkspaceSummary()', context);
  for (let i = 0; i < 6; i++) {
    fakeNow += 20000;
    intervalCallback();
  }
  await flush();
  assert.equal(activeFetches, 2, 'r4 GA3: hung summary polls older than 35s are aborted so active fetches stay capped at 2');
  assert.equal(abortedFetches, 5, 'r4 GA3: 5 stale hung requests are aborted cleanly');
  assert.equal(vm.runInContext('workspaceModule.summaryFailed', context), false, 'r4 GA3: aborted polls do not mark summaryFailed');
});

test('HTTP JSON APIs emit monotonic X-SYNK-Data-Version header on writes and omit it on 204', async t => {
  const f = await fixture(t);
  const { app, admin } = f;
  app.store.put('opsApprovals', 'latest', {
    version: 1,
    revision: 1,
    generatedAt: AT,
    syncedAt: AT,
    syncedBy: admin.id,
    channel: 'workspace',
    serverHandoff: [],
    items: [
      { id: 'reels:v1', kind: 'reels-dm', title: '릴스 v1', summary: '', detail: '', status: 'pending', fingerprint: 'fp-v1', createdAt: AT, updatedAt: AT, okLabel: '승인', noLabel: '건너뛰기', url: '', meta: {} },
    ],
  });

  const parseVer = header => {
    assert.match(String(header || ''), /^[0-9a-f-]+:\d+:\d+$/i, 'valid bootId:writeSeq:respSeq format');
    const [boot, s, r] = header.split(':');
    return { boot, seq: Number(s), resp: Number(r) };
  };

  const r1 = await fetch(f.base + '/api/workspace-summary', { headers: { Cookie: f.adminCookie } });
  assert.equal(r1.status, 200);
  const v1 = parseVer(r1.headers.get('x-synk-data-version'));
  const b1 = await r1.json();
  assert.equal(b1.adminBadges.opsApprovals.pending, 1);

  const r1b = await fetch(f.base + '/api/workspace-summary', { headers: { Cookie: f.adminCookie } });
  assert.equal(r1b.status, 200);
  const v1b = parseVer(r1b.headers.get('x-synk-data-version'));
  assert.equal(v1b.boot, v1.boot);
  assert.equal(v1b.seq, v1.seq);
  assert.ok(v1b.resp > v1.resp, `even without company store writes, respSeq strictly advances (${v1.resp} -> ${v1b.resp})`);

  const decideRes = await fetch(f.base + '/api/ops-approvals/decide', {
    method: 'POST',
    headers: { Cookie: f.adminCookie, Origin: 'http://127.0.0.1:0', 'Content-Type': 'application/json', 'X-CSRF-Token': 'csrf-' + admin.id },
    body: JSON.stringify({ id: 'reels:v1', fingerprint: 'fp-v1', decision: 'approve' }),
  });
  assert.equal(decideRes.status, 200);
  const v2 = parseVer(decideRes.headers.get('x-synk-data-version'));
  assert.equal(v2.boot, v1.boot);
  assert.ok(v2.seq > v1.seq, `write must advance X-SYNK-Data-Version (${v1.seq} -> ${v2.seq})`);

  const r3 = await fetch(f.base + '/api/workspace-summary', { headers: { Cookie: f.adminCookie } });
  assert.equal(r3.status, 200);
  const v3 = parseVer(r3.headers.get('x-synk-data-version'));
  assert.equal(v3.boot, v1.boot);
  assert.ok(v3.seq >= v2.seq);
  const b3 = await r3.json();
  assert.equal(b3.adminBadges.opsApprovals.pending, 0);

  const preflight = await fetch(f.base + '/api/customer/entry/destinations', {
    method: 'OPTIONS',
    headers: { Origin: 'https://synk.im', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type' },
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('x-synk-data-version'), null);

  // Anonymous/public JSON responses must NOT expose internal bootId/writeSeq
  const healthRes = await fetch(f.base + '/api/health');
  assert.equal(healthRes.status, 200);
  assert.equal(healthRes.headers.get('x-synk-data-version'), null);
});

test('postPerformance snapshot cache skips repeat SQLite scans while invalidating on writes, rollbacks, permission changes, and external SQLite commits including inside readScope (GA1/A1/CA2)', async t => {
  // Hook DatabaseSync.prototype.prepare BEFORE fixture creation so every SQLite read of postPerformanceEntries is counted accurately
  let perfSqlAll = 0, perfSqlGet = 0;
  const origPrepare = DatabaseSync.prototype.prepare;
  t.mock.method(DatabaseSync.prototype, 'prepare', function (sql) {
    const stmt = origPrepare.call(this, sql);
    if (/FROM documents WHERE kind=\?/i.test(sql)) {
      const nativeAll = stmt.all;
      const nativeIterate = stmt.iterate;
      const nativeGet = stmt.get;
      stmt.all = function (...args) {
        if (args[0] === 'postPerformanceEntries') perfSqlAll++;
        return nativeAll.apply(this, args);
      };
      stmt.iterate = function (...args) {
        if (args[0] === 'postPerformanceEntries') perfSqlAll++;
        return nativeIterate.apply(this, args);
      };
      stmt.get = function (...args) {
        if (args[0] === 'postPerformanceEntries') perfSqlGet++;
        return nativeGet.apply(this, args);
      };
    }
    return stmt;
  });

  const f = await fixture(t);
  const { app, dir, admin, member, viewer } = f;
  app.store.put('channels', 'ch-cache', {
    id: 'ch-cache',
    platform: 'youtube',
    displayName: '캐시 채널',
    canonicalUrl: 'https://www.youtube.com/@cachetest',
    active: true,
    ownerIds: [admin.id],
    teamId: 't1',
  });
  const first = app.postPerformance.register(admin, {
    channelId: 'ch-cache',
    url: 'https://www.youtube.com/watch?v=cache000001',
    publishedAt: '2026-11-10T00:00:00.000Z',
    title: '초기 제목',
  }).entry;
  const tpl = app.store.get('postPerformanceEntries', first.id);
  app.store.transaction(() => {
    for (let i = 2; i <= 50; i++) {
      const id = createHash('sha256').update('cache-' + i).digest('hex');
      app.store.put('postPerformanceEntries', id, {
        ...tpl,
        id,
        title: '캐시 게시물 ' + i,
        publishedAt: `2026-11-${String((i % 25) + 1).padStart(2, '0')}T00:00:00.000Z`,
        url: `https://www.youtube.com/watch?v=cache${String(i).padStart(6, '0')}`,
        postIdentity: `youtube:cache${String(i).padStart(6, '0')}`,
      });
    }
  });

  // Reset counters right before warm-up: rows already kept in memory by store.view need no scan, a cold store needs one;
  // repeat reads hit the snapshot (0 more SQLite scans)
  perfSqlAll = 0; perfSqlGet = 0;
  const list1 = app.postPerformance.list(admin, { comparisons: false });
  assert.equal(list1.entries.length, 50);
  const cold = perfSqlAll;
  assert.ok(cold <= 1, 'first read performs at most 1 SQLite scan of postPerformanceEntries, got ' + cold);
  const list2 = app.postPerformance.list(admin, { comparisons: false });
  const obs = app.postPerformance.observations(admin);
  const ls1 = app.postPerformance.linkSource(admin, first.id);
  const lsMany = app.postPerformance.linkSources(admin, [first.id, 'missing-id']);
  assert.equal(list2.entries.length, 50);
  assert.equal(obs.entries.length, 50);
  assert.equal(ls1.url, first.url);
  assert.equal(lsMany[0].ok, true);
  assert.equal(lsMany[0].entry.url, first.url);
  assert.equal(lsMany[1].ok, false);
  assert.equal(lsMany[1].error.status, 404);
  assert.equal(perfSqlAll, cold, 'warm snapshot serves repeat list/observations/linkSources with 0 extra SQLite scans');
  assert.equal(perfSqlGet, 0, 'warm snapshot serves linkSource with 0 SQLite row reads');

  // Permission and channel changes are reflected live even while entry snapshot stays warm
  app.store.put('teams', 't1', { id: 't1', name: '팀1', active: true });
  app.store.put('channels', 'ch-cache', { ...app.store.get('channels', 'ch-cache'), ownerIds: [admin.id, member.id] });
  const viewerList = app.postPerformance.list(viewer, { comparisons: false });
  assert.equal(viewerList.entries.length, 50);
  assert.equal(viewerList.entries[0].canEdit, false, 'viewer can read team channel but cannot edit');
  assert.equal(app.postPerformance.list(member, { comparisons: false }).entries[0].canEdit, true, 'member owner can edit');
  app.store.put('channels', 'ch-cache', { ...app.store.get('channels', 'ch-cache'), ownerIds: [admin.id] });
  assert.equal(app.postPerformance.list(member, { comparisons: false }).entries.length, 0, 'ownerIds removal immediately revokes member read access');
  app.store.put('channels', 'ch-cache', { ...app.store.get('channels', 'ch-cache'), active: false });
  assert.equal(app.postPerformance.list(admin, { comparisons: false }).entries.length, 0, 'deactivated channel hides entries immediately');
  app.store.put('channels', 'ch-cache', { ...app.store.get('channels', 'ch-cache'), active: true });
  assert.equal(app.postPerformance.list(admin, { comparisons: false }).entries.length, 50);
  assert.equal(perfSqlAll, cold, 'channel permission checks never rescan postPerformanceEntries in SQLite');

  // Rolled-back transaction must NEVER poison the snapshot cache
  assert.throws(() => {
    app.store.transaction(() => {
      app.store.put('postPerformanceEntries', first.id, { ...tpl, title: '롤백될 제목' });
      const inside = app.postPerformance.list(admin, { comparisons: false }).entries.find(e => e.id === first.id);
      assert.equal(inside.title, '롤백될 제목');
      throw new Error('force rollback');
    });
  }, /force rollback/);
  const afterRollback = app.postPerformance.list(admin, { comparisons: false }).entries.find(e => e.id === first.id);
  assert.equal(afterRollback.title, '초기 제목', 'rolled-back write must never leak into snapshot cache');

  // Same-process write invalidates snapshot immediately
  app.postPerformance.setActive(admin, first.id, false);
  assert.equal(app.postPerformance.list(admin, { comparisons: false }).entries.find(e => e.id === first.id).active, false);
  assert.throws(() => app.postPerformance.linkSource(admin, first.id), { status: 404 });
  app.postPerformance.setActive(admin, first.id, true);

  // External SQLite connection commit invalidates snapshot AND subsequent read re-warms and hits the new generation (A1)
  perfSqlAll = 0;
  app.postPerformance.list(admin, { comparisons: false }); // warm current generation
  const scansBeforeExt = perfSqlAll;
  const extDb = new DatabaseSync(join(dir, 'company.sqlite'));
  try {
    const updatedBody = JSON.stringify({ ...app.store.get('postPerformanceEntries', first.id), title: '외부 프로세스 제목' });
    extDb.prepare("UPDATE documents SET body=? WHERE kind='postPerformanceEntries' AND id=?").run(updatedBody, first.id);
    const afterExternal = app.postPerformance.list(admin, { comparisons: false }).entries.find(e => e.id === first.id);
    assert.equal(afterExternal.title, '외부 프로세스 제목', 'PRAGMA data_version invalidates snapshot after external SQLite commit');
    assert.equal(perfSqlAll, scansBeforeExt + 1, 'external commit triggers exactly 1 SQLite rescan');
    // Immediately following read hits the newly cached generation (0 additional SQLite scans)
    const afterExternalRepeat = app.postPerformance.list(admin, { comparisons: false }).entries.find(e => e.id === first.id);
    assert.equal(afterExternalRepeat.title, '외부 프로세스 제목');
    assert.equal(perfSqlAll, scansBeforeExt + 1, 'A1: repeat read after external commit hits re-warmed snapshot');

    // GA1 regression: external SQLite commit between two reads INSIDE the same store.readScope must NEVER tag stale readScope JSON with the new data_version
    app.store.readScope(() => {
      // Prime store.readScope#all with pre-update JSON, then commit external update & deactivation before second read
      const primed = app.store.all('postPerformanceEntries').find(e => e.id === first.id);
      assert.equal(primed.title, '외부 프로세스 제목');
      const deactivatedBody = JSON.stringify({ ...primed, title: '스코프중 외부변경', active: false });
      extDb.prepare("UPDATE documents SET body=? WHERE kind='postPerformanceEntries' AND id=?").run(deactivatedBody, first.id);
      const midRead = app.postPerformance.list(admin, { comparisons: false }).entries.find(e => e.id === first.id);
      assert.equal(midRead.title, '스코프중 외부변경');
      assert.equal(midRead.active, false);
    });
    // Next independent request must see the external title and get 404 on linkSource (no poisoned cache!)
    const nextReqRow = app.postPerformance.list(admin, { comparisons: false }).entries.find(e => e.id === first.id);
    assert.equal(nextReqRow.title, '스코프중 외부변경', 'GA1: next request sees updated title after mid-readScope external commit');
    assert.equal(nextReqRow.active, false);
    assert.throws(() => app.postPerformance.linkSource(admin, first.id), { status: 404 }, 'GA1: deactivated entry linkSource returns 404');
  } finally {
    extDb.close();
  }
});

test('publicationLinks.getMany matches single get across all statuses, reads no rows from SQLite once they are in memory, and returns only the requested links (GA2/CA5)', async t => {
  let linkCheckQueries = 0, linkCheckRowsRead = 0, linkCheckFullScans = 0;
  const origPrepare = DatabaseSync.prototype.prepare;
  t.mock.method(DatabaseSync.prototype, 'prepare', function (sql) {
    const stmt = origPrepare.call(this, sql);
    if (/FROM documents WHERE kind=\?/i.test(sql)) {
      const isBulkIn = /json_each/i.test(sql);
      const isFullScan = !/id\s*(=|IN)/i.test(sql);
      const nativeAll = stmt.all;
      const nativeIterate = stmt.iterate;
      const nativeGet = stmt.get;
      stmt.iterate = function (...args) {
        if (args[0] !== 'publicationLinkChecks') return nativeIterate.apply(this, args);
        const res = [...nativeIterate.apply(this, args)];
        linkCheckQueries++;
        linkCheckRowsRead += res.length;
        if (isFullScan && !isBulkIn) linkCheckFullScans++;
        return res.values();
      };
      stmt.all = function (...args) {
        const res = nativeAll.apply(this, args);
        if (args[0] === 'publicationLinkChecks') {
          linkCheckQueries++;
          linkCheckRowsRead += res.length;
          if (isFullScan && !isBulkIn) linkCheckFullScans++;
        }
        return res;
      };
      stmt.get = function (...args) {
        const res = nativeGet.apply(this, args);
        if (args[0] === 'publicationLinkChecks') {
          linkCheckQueries++;
          if (res) linkCheckRowsRead++;
        }
        return res;
      };
    }
    return stmt;
  });

  const f = await fixture(t, {
    publicationLinkProbe: async url => ({ status: 'reachable', reason: 'http-ok', detail: '정상 응답', httpStatus: 200, finalUrl: url }),
  });
  const { app, admin, member, viewer } = f;
  app.store.put('channels', 'ch-mine', { id: 'ch-mine', platform: 'youtube', displayName: '내 채널', active: true, ownerIds: [admin.id], teamId: null });
  app.store.put('channels', 'ch-other', { id: 'ch-other', platform: 'youtube', displayName: '남의 채널', active: true, ownerIds: [member.id], teamId: null });

  const postIds = [];
  for (let i = 0; i < 30; i++) {
    const entry = app.postPerformance.register(admin, {
      channelId: 'ch-mine',
      url: `https://www.youtube.com/watch?v=lnk${String(i).padStart(8, '0')}`,
      publishedAt: `2026-11-${String((i % 20) + 1).padStart(2, '0')}T00:00:00.000Z`,
      title: '링크 게시물 ' + i,
    }).entry;
    postIds.push(entry.id);
  }
  const otherEntry = app.postPerformance.register(member, {
    channelId: 'ch-other',
    url: 'https://www.youtube.com/watch?v=other000001',
    publishedAt: '2026-11-15T00:00:00.000Z',
    title: '타인 게시물',
  }).entry;
  const inactiveEntry = app.postPerformance.register(admin, {
    channelId: 'ch-mine',
    url: 'https://www.youtube.com/watch?v=inact000001',
    publishedAt: '2026-11-16T00:00:00.000Z',
    title: '비활성 게시물',
  }).entry;
  app.postPerformance.setActive(admin, inactiveEntry.id, false);

  // CA5: Exercise real check() write path for postIds[0] and otherEntry (not only manually seeded records)
  await app.publicationLinks.check(admin, { kind: 'post', id: postIds[0] });
  await app.publicationLinks.check(member, { kind: 'post', id: otherEntry.id });

  // Seed error / manual-required link check records + extra records on admin's other posts
  for (const [idx, status, code] of [[1, 'error', 404], [2, 'manual-required', 403], [3, 'reachable', 200], [4, 'reachable', 200]]) {
    const row = app.store.get('postPerformanceEntries', postIds[idx]);
    const fp = createHash('sha256').update(row.url).digest('hex');
    app.store.put('publicationLinkChecks', `post:${row.id}:${fp}`, {
      kind: 'post', id: row.id, url: row.url, fingerprint: fp, status, reason: 'test-' + status,
      detail: '테스트 상세 ' + idx, checkedAt: AT, httpStatus: code, finalUrl: row.url, revision: 1,
      nextCheckAt: '2026-12-07T06:00:00.000Z', cooldownUntil: '2026-12-07T00:01:00.000Z',
    });
  }

  // GA2: rows stay in memory (store.view), so a request never reads or parses the stored link check rows again
  app.store.view('publicationLinkChecks');
  linkCheckQueries = 0; linkCheckRowsRead = 0; linkCheckFullScans = 0;
  const memberSingle = app.publicationLinks.getMany(member, [{ kind: 'post', id: otherEntry.id }]);
  assert.equal(memberSingle.length, 1);
  assert.equal(memberSingle[0].ok, true);
  assert.equal(memberSingle[0].check.status, 'reachable');
  assert.equal(linkCheckFullScans, 0, 'GA2: getMany never performs full table scan of publicationLinkChecks');
  assert.equal(linkCheckRowsRead, 0, 'GA2: getMany reads no link check row from SQLite');

  const targets = [
    ...postIds.map(id => ({ kind: 'post', id })),
    { kind: 'post', id: otherEntry.id },
    { kind: 'post', id: inactiveEntry.id },
    { kind: 'post', id: 'does-not-exist' },
  ];

  // Compare getMany against single get for admin, member, viewer + verify large target sets need no SQL either
  const viewReads = { viewOne: 0, viewMany: 0 };
  for (const read of Object.keys(viewReads)) {
    const real = app.store[read].bind(app.store);
    app.store[read] = (kind, ...rest) => { if (kind === 'publicationLinkChecks') viewReads[read]++; return real(kind, ...rest); };
  }
  for (const user of [admin, member, viewer]) {
    linkCheckQueries = 0; linkCheckFullScans = 0; viewReads.viewOne = 0; viewReads.viewMany = 0;
    const bulk = app.publicationLinks.getMany(user, targets);
    assert.deepEqual(viewReads, { viewOne: 0, viewMany: 1 }, 'one response reads its link checks once, from one moment');
    assert.equal(linkCheckFullScans, 0, 'GA2: bulk getMany never full-scans publicationLinkChecks');
    assert.equal(linkCheckQueries, 0, 'GA2: bulk getMany runs no SQL for link check rows');
    assert.equal(bulk.length, targets.length);
    for (let i = 0; i < targets.length; i++) {
      let expected;
      try { expected = { ok: true, check: app.publicationLinks.get(user, targets[i]).check }; }
      catch (error) { expected = { ok: false, status: error.status }; }
      if (expected.ok) {
        assert.equal(bulk[i].ok, true, `user=${user.role} target=${i}`);
        assert.deepEqual(bulk[i].check, expected.check);
      } else {
        assert.equal(bulk[i].ok, false, `user=${user.role} target=${i}`);
        assert.equal(bulk[i].error?.status, expected.status);
      }
    }
  }

  // HTTP /api/publication-workflow returns link-error item and /api/automation-health surfaces manual-required check
  const wfRes = await fetch(f.base + '/api/publication-workflow', { headers: { Cookie: f.adminCookie } });
  assert.equal(wfRes.status, 200);
  const wf = await wfRes.json();
  assert.ok(wf.items.some(item => item.kind === 'publication_link' && item.entryId === postIds[1] && item.status === 'link-error'));
  const healthRes = await fetch(f.base + '/api/automation-health', { headers: { Cookie: f.adminCookie } });
  assert.equal(healthRes.status, 200);
  const health = await healthRes.json();
  assert.ok(health.manual.some(item => item.automationId === 'links' && item.id === `links:open:post:${postIds[2]}`));
});

test('publicationLearning { comparisons: false } and { entryIds } match full workspace exactly including ties, duplicate postIdentity ordering (CA3), auto-observed provenance (CA7), and package format fallback (CA8)', async t => {
  const f = await fixture(t);
  const { app, admin } = f;
  app.store.put('channels', 'ch-learn', { id: 'ch-learn', platform: 'youtube', displayName: '학습 채널', active: true, ownerIds: [admin.id], teamId: null });
  const studio = createStudioService({ store: app.store, clock: () => AT });
  // CA8: Provide a prepared package stub for package-derived format fallback (entry.publicationFormat === null)
  const pkgStub = {
    get(_user, id) {
      if (id === 'pkg-shorts') return { package: { id: 'pkg-shorts', state: 'prepared', productionId: 'prod-1', versionId: 'ver-1', title: '패키지 원본', channels: ['youtube-shorts'] } };
      throw Object.assign(new Error('not found'), { status: 404 });
    },
  };
  const studioWithPkg = {
    production: (u, id) => id === 'prod-1' ? { production: { id: 'prod-1', title: '제작본', versions: [{ id: 'ver-1', kind: 'video', mediaId: 'med-1', label: 'v1' }] } } : studio.production(u, id),
    readableMedia: (_u, id) => id === 'med-1' ? { productionId: 'prod-1' } : null,
  };
  const learning = createPublicationLearningService({ store: app.store, studio: studioWithPkg, publicationPackages: pkgStub, postPerformance: app.postPerformance, clock: () => AT });

  const seed = [
    ['lrn00000001', '2026-11-01T00:00:00.000Z', null, 100, 'pkg-shorts'], // CA8: format derived from package!
    ['lrn00000002', '2026-11-05T00:00:00.000Z', 'youtube-shorts', 200, null],
    ['lrn00000003', '2026-11-10T00:00:00.000Z', 'youtube-shorts', 300, null],
    ['lrn00000004', '2026-11-15T00:00:00.000Z', 'youtube-shorts', 400, null],
    ['lrn00000005', '2026-11-15T00:00:00.000Z', 'youtube-shorts', 450, null], // tie publishedAt with lrn00000004
    ['lrn00000006', '2026-11-20T00:00:00.000Z', 'youtube-video', 999, null],  // different format on same channel
    ['lrn00000007', '2026-12-02T00:00:00.000Z', 'youtube-shorts', 800, null], // target in last week
  ];
  const ids = [];
  for (const [vid, publishedAt, format, views, pkgId] of seed) {
    const entry = app.postPerformance.register(admin, {
      channelId: 'ch-learn',
      url: `https://www.youtube.com/watch?v=${vid}`,
      publishedAt,
      title: '학습 ' + vid,
    }).entry;
    app.store.put('postPerformanceEntries', entry.id, {
      ...app.store.get('postPerformanceEntries', entry.id),
      publicationFormat: format,
      publicationPackageId: pkgId,
    });
    app.postPerformance.manualCheckpoint(admin, entry.id, 72, {
      measuredAt: new Date(Date.parse(publishedAt) + 72 * 3600000).toISOString(),
      metrics: { views, shares: Math.round(views / 10), saves: Math.round(views / 20) },
    });
    ids.push(entry.id);
  }
  // CA7: Add an entry where checkpoint.observedAt is null while metricProvenance has observedAt
  const provOnly = app.postPerformance.register(admin, {
    channelId: 'ch-learn',
    url: 'https://www.youtube.com/watch?v=lrn00000008',
    publishedAt: '2026-11-22T00:00:00.000Z',
    title: '프로비넌스 전용',
  }).entry;
  const provRow = app.store.get('postPerformanceEntries', provOnly.id);
  app.store.put('postPerformanceEntries', provOnly.id, {
    ...provRow,
    publicationFormat: 'youtube-video',
    checkpoints: provRow.checkpoints.map(cp => cp.hours === 72 ? { ...cp, status: 'missed', observedAt: null, metrics: { ...cp.metrics, averageViewPct: 55 }, metricProvenance: { averageViewPct: { kind: 'window', lagged: true, unit: 'percent', source: 'api:youtube', timeZone: 'America/Los_Angeles', days: 3, startDate: '2026-11-22', endDate: '2026-11-24', observedAt: '2026-11-27T00:00:00.000Z' } } } : cp),
  });

  // CA3: Insert an older synthetic row sharing postIdentity with lrn00000002 with views=5000!
  // Newest-first keeps 200 -> values [450,400,300,200,100] -> median 300.
  // Reversed order would pick 5000 -> values [5000,450,400,300,100] -> median 400 (immediate failure!).
  const row2 = app.store.get('postPerformanceEntries', ids[1]);
  app.store.put('postPerformanceEntries', 'dup-older-id', {
    ...row2,
    id: 'dup-older-id',
    publishedAt: '2026-11-02T00:00:00.000Z',
    checkpoints: row2.checkpoints.map(cp => cp.hours === 72 ? { ...cp, dueAt: '2026-11-05T00:00:00.000Z', closesAt: '2026-11-05T06:00:00.000Z', observedAt: '2026-11-05T00:00:00.000Z', metrics: { ...cp.metrics, views: 5000 }, metricProvenance: Object.fromEntries(Object.entries(cp.metricProvenance || {}).map(([k, v]) => [k, { ...v, observedAt: '2026-11-05T00:00:00.000Z' }])) } : cp),
  });

  const full = learning.workspace(admin);
  const light = learning.workspace(admin, { comparisons: false });
  assert.deepEqual(light.cards.map(c => ({ entryId: c.entryId, observedAt: c.observedAt })), full.cards.map(c => ({ entryId: c.entryId, observedAt: c.observedAt })));
  assert.equal(light.cards.find(c => c.entryId === provOnly.id).observedAt, null);

  const targetId = ids[6];
  const filtered = learning.workspace(admin, { entryIds: [targetId, ids[4]] });
  const expectedFiltered = full.cards.filter(c => [targetId, ids[4]].includes(c.entryId));
  assert.deepEqual(filtered.cards, expectedFiltered, '{ entryIds } cards must match full workspace cards identically including package-derived prior formats');
  assert.equal(filtered.cards[0].status, 'ready');
  assert.equal(filtered.cards[0].facts.find(x => x.id === 'views').comparison.sampleCount, 5);
  assert.equal(filtered.cards[0].facts.find(x => x.id === 'views').comparison.median, 300, 'CA3: duplicate postIdentity must keep newest row (200 -> median 300), not older dup (5000 -> median 400)');

  assert.deepEqual(learning.workspace(admin, { entryIds: [] }).cards, []);
  const planned = learning.plan(admin, targetId, { experimentId: filtered.cards[0].experiments[0].id });
  assert.equal(planned.card.entryId, targetId);
});

test('messenger HTTP bootstrap, notifications, and read-all run inside company readScope, avoid full health fallback (CA1), and project/clear real performance+links automation alerts (GA3)', async t => {
  let docReads = 0, weeklySqlReads = 0;
  const origPrepare = DatabaseSync.prototype.prepare;
  t.mock.method(DatabaseSync.prototype, 'prepare', function (sql) {
    const stmt = origPrepare.call(this, sql);
    if (/FROM documents/i.test(sql)) {
      for (const m of ['all', 'get']) {
        const native = stmt[m];
        stmt[m] = function (...args) {
          docReads++;
          if (args[0] === 'weeklyWorkSummaries') weeklySqlReads++;
          return native.apply(this, args);
        };
      }
    }
    return stmt;
  });

  // Enable performance + links runtime schedules (with missed posts and future nextCheckAt so no external I/O occurs)
  const f = await fixture(t, {
    publicationPerformanceSchedule: true,
    publicationLinkSchedule: true,
    publicationLinkProbe: async () => { throw new Error('Probe must not run during read test'); },
  });
  const { app, admin } = f;
  app.store.put('channels', 'ch-msg', { id: 'ch-msg', platform: 'youtube', displayName: '메신저 테스트', active: true, ownerIds: [admin.id], teamId: null });
  const first = app.postPerformance.register(admin, {
    channelId: 'ch-msg',
    url: 'https://www.youtube.com/watch?v=msg00000001',
    publishedAt: '2026-11-01T00:00:00.000Z',
    title: '메신저 게시물',
  }).entry;
  const tpl = app.store.get('postPerformanceEntries', first.id);
  app.store.transaction(() => {
    for (let i = 2; i <= 80; i++) {
      const id = createHash('sha256').update('msg-' + i).digest('hex');
      app.store.put('postPerformanceEntries', id, {
        ...tpl,
        id,
        url: `https://www.youtube.com/watch?v=msg${String(i).padStart(8, '0')}`,
        postIdentity: `youtube:msg${String(i).padStart(8, '0')}`,
      });
    }
  });
  // Seed a real failing link check (future nextCheckAt) and run real automationNotifications.scan() to generate genuine SHA-256 keyed performance + links alerts (GA3)
  const fp = createHash('sha256').update(first.url).digest('hex');
  app.store.put('publicationLinkChecks', `post:${first.id}:${fp}`, {
    kind: 'post', id: first.id, url: first.url, fingerprint: fp,
    status: 'error', reason: 'http-404', detail: '404', checkedAt: AT, httpStatus: 404, finalUrl: first.url, revision: 1,
    nextCheckAt: '2026-12-07T06:00:00.000Z', cooldownUntil: '2026-12-07T00:01:00.000Z',
  });
  const scanRes = app.automationNotifications.scan();
  assert.ok(scanRes.created >= 2, 'GA3: real scan creates genuine performance + links alerts');
  const liveAuto = app.automationNotifications.list(admin).notifications;
  assert.ok(liveAuto.some(n => n.automationId === 'performance'), 'GA3: genuine performance alert projected');
  assert.ok(liveAuto.some(n => n.automationId === 'links'), 'GA3: genuine links alert projected');

  // Warm postPerformance snapshot once
  app.postPerformance.list(admin, { comparisons: false });

  // Verify our SQL spy actually catches full automationHealth.get() reading weeklyWorkSummaries (r2 GA1)
  weeklySqlReads = 0;
  app.automationHealth.get(admin);
  assert.ok(weeklySqlReads > 0, 'r2 GA1: full automationHealth.get() must query weeklyWorkSummaries');

  // Unscoped direct messenger.summary vs readScope-backed HTTP bootstrap & notifications
  docReads = 0; weeklySqlReads = 0;
  const unscoped = t.mock.method(app.store, 'readScope', read => read()); // 견줄 기준: 읽기를 다시 쓰지 않을 때의 횟수
  const directSummary = app.messenger.summary({ headers: { cookie: f.adminCookie } });
  const unscopedReads = docReads;
  unscoped.mock.restore();
  assert.equal(weeklySqlReads, 0, 'CA1: performance+links scoped projection must never query weeklyWorkSummaries');

  docReads = 0;
  const bootRes = await fetch(f.base + '/messenger/api/bootstrap', { headers: { Cookie: f.adminCookie } });
  assert.equal(bootRes.status, 200);
  const boot = await bootRes.json();
  const bootReads = docReads;

  docReads = 0;
  const notifRes = await fetch(f.base + '/messenger/api/notifications?unread=1&limit=5', { headers: { Cookie: f.adminCookie } });
  assert.equal(notifRes.status, 200);
  const notif = await notifRes.json();
  const notifReads = docReads;

  assert.equal(weeklySqlReads, 0, 'CA1: HTTP bootstrap & notifications stayed scoped without full-health fallback');
  assert.equal(boot.notificationUnread, liveAuto.length, 'GA3: bootstrap unread matches genuine performance+links alerts with no ownerAlerts');
  assert.equal(boot.notificationUnread, directSummary.notificationUnread);
  assert.equal(notif.unreadCount, liveAuto.length);
  assert.ok(unscopedReads > 250, `expected unscoped reads > 250, got ${unscopedReads}`);
  assert.ok(bootReads < unscopedReads / 3, `bootstrap SQL reads should drop sharply (${unscopedReads} -> ${bootReads})`);
  assert.ok(notifReads < unscopedReads / 3, `notifications SQL reads should drop sharply (${unscopedReads} -> ${notifReads})`);

  // POST /messenger/api/notifications/read-all runs inside readScope yet reflects writes immediately on unreadCount (GA3)
  const readAllRes = await fetch(f.base + '/messenger/api/notifications/read-all', {
    method: 'POST',
    headers: { Cookie: f.adminCookie, Origin: 'http://127.0.0.1:0', 'Content-Type': 'application/json', 'X-CSRF-Token': 'csrf-' + admin.id },
    body: '{}',
  });
  assert.equal(readAllRes.status, 200);
  const readAll = await readAllRes.json();
  assert.equal(readAll.ok, true);
  assert.equal(readAll.unreadCount, 0, 'GA3: read-all inside readScope immediately clears all genuine performance+links alerts to 0');
  assert.equal(weeklySqlReads, 0, 'CA1: read-all stayed scoped without full-health fallback');
});

test('r7 GA1: coalesced messenger:unread bursts cap concurrent summary fetches and trailing refresh converges to latest unread count (GA4)', async () => {
  const readPub = name => readFileSync(new URL('./public/' + name, import.meta.url), 'utf8');
  let fakeNow = 1000000;
  class FakeDate extends Date {
    constructor(...args) { super(...(args.length ? args : [fakeNow])); }
    static now() { return fakeNow; }
  }
  const winListeners = new Map();
  const timers = [];
  let apiHandler = async () => ({});
  const apiResponseVersions = new WeakMap();
  const withVer = (obj, ver) => { apiResponseVersions.set(obj, ver); return obj; };
  const frameWindow = {};
  const badgeZero = { opsApprovals: { pending: 0 }, tips: { waiting: 0 }, collected: { undecided: 0 }, workflowBoard: { attention: 0, stale: false }, rsiHealth: { undecided: 0 } };

  const context = vm.createContext({
    console, Date: FakeDate, Intl, URL, URLSearchParams, Math, Number, String, Array, Object, Map, Set, WeakMap, Boolean, JSON, Promise, AbortController,
    apiResponseVersions,
    escape: v => String(v ?? ''),
    icon: () => '',
    isAdmin: () => true,
    isViewer: () => false,
    isDemoMode: () => false,
    waFeature: () => true,
    waViewAllowed: () => true,
    state: { user: { id: 'admin-1', name: '유호', role: 'admin' }, tab: 'home', data: { channels: [] }, workspaceToolsOpen: false },
    location: new URL('https://workspace.synk.im/?tab=home'),
    history: { replaceState() {} },
    crypto: { randomUUID: () => '00000000-0000-4000-8000-000000000011' },
    setTimeout: fn => { const t = { fn, cleared: false }; timers.push(t); return t; },
    clearTimeout: t => { if (t) t.cleared = true; },
    setInterval: () => 1,
    clearInterval() {},
    requestAnimationFrame: fn => fn(),
    queueMicrotask: fn => Promise.resolve().then(fn),
    api: (path, body, method, opts) => apiHandler(path, body, method, opts),
    notify() {},
    document: { hidden: false, documentElement: { dataset: {} }, addEventListener() {}, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] },
    window: { addEventListener: (type, fn) => { const list = winListeners.get(type) || []; list.push(fn); winListeners.set(type, list); }, scrollTo() {} },
  });
  vm.runInContext(readPub('workspace.js'), context, { filename: 'workspace.js' });
  context.__frameWindow = frameWindow;
  vm.runInContext('workspaceModule.frame = { contentWindow: __frameWindow };', context);

  const flushTimers = async () => {
    for (let i = 0; i < 6; i++) {
      while (timers.length) { const t = timers.shift(); if (!t.cleared) t.fn(); }
      await Promise.resolve();
    }
  };
  const fireUnread = () => {
    for (const fn of winListeners.get('message') || []) {
      fn({ origin: 'https://workspace.synk.im', source: frameWindow, data: { type: 'messenger:unread' } });
    }
  };

  // Case 1 (GA4): Capture serverUnread at request START time so ONLY the coalesced trailing refresh can observe unread=31!
  let active = 0, maxActive = 0, aborts = 0, respSeq = 10, serverUnread = 0, totalReq = 0;
  const inFlight = [];
  apiHandler = (path, _b, _m, opts) => {
    if (path !== '/api/workspace-summary') return Promise.resolve({});
    totalReq++;
    active++;
    if (active > maxActive) maxActive = active;
    const snapshotUnread = serverUnread; // GA4: frozen at request start time!
    const finishAt = fakeNow + 21000;
    let settled = false;
    return new Promise((resolve, reject) => {
      const rec = {
        snapshotUnread,
        finishAt,
        finish() {
          if (settled) return;
          settled = true; active--;
          resolve(withVer({ messenger: { unread: snapshotUnread }, adminBadges: badgeZero }, `boot-C:1:${++respSeq}`));
        },
      };
      inFlight.push(rec);
      opts?.signal?.addEventListener('abort', () => {
        if (settled) return;
        settled = true; active--; aborts++;
        reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
      });
    });
  };

  for (let s = 0; s < 32; s++) {
    serverUnread = s + 1;
    fireUnread();
    await flushTimers();
    fakeNow += 1000;
    for (const rec of [...inFlight]) {
      if (rec.finishAt <= fakeNow) {
        inFlight.splice(inFlight.indexOf(rec), 1);
        rec.finish();
        await flushTimers();
      }
    }
  }
  const reqCountAtBurstEnd = totalReq;
  assert.ok(vm.runInContext('workspaceModule.summary?.messenger?.unread || 0', context) < 32, 'GA4: before trailing refresh completes, in-flight responses only saw older snapshots (< 32)');

  // Drain remaining in-flight + coalesced trailing refresh (which starts AFTER s=31 when serverUnread===32)
  for (let extra = 0; extra < 60 && inFlight.length; extra++) {
    fakeNow += 1000;
    for (const rec of [...inFlight]) {
      if (rec.finishAt <= fakeNow) {
        inFlight.splice(inFlight.indexOf(rec), 1);
        rec.finish();
        await flushTimers();
      }
    }
  }
  assert.ok(maxActive <= 2, `r7 GA1: expected concurrent in-flight <= 2, got ${maxActive}`);
  assert.equal(aborts, 0, 'r7 GA1: healthy 21s responses must not be aborted');
  assert.ok(totalReq > reqCountAtBurstEnd, 'GA4: coalesced trailing refresh MUST launch after final in-flight finishes');
  assert.equal(vm.runInContext('workspaceModule.summary?.messenger?.unread', context), 32, 'GA4: trailing refresh converges to latest unread=32');

  // Case 2: Permanent hang + 1s-spaced 40 unread events -> active capped at <= 3, and logout cancels pending coalesced flag
  vm.runInContext('resetWorkspaceModule(); workspaceModule.frame = { contentWindow: __frameWindow };', context);
  active = 0; maxActive = 0; aborts = 0;
  let totalStarted = 0;
  apiHandler = (path, _b, _m, opts) => {
    if (path !== '/api/workspace-summary') return Promise.resolve({});
    totalStarted++; active++;
    if (active > maxActive) maxActive = active;
    let settled = false;
    return new Promise((_resolve, reject) => {
      opts?.signal?.addEventListener('abort', () => {
        if (settled) return;
        settled = true; active--; aborts++;
        reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
      });
    });
  };
  for (let s = 0; s < 40; s++) {
    fireUnread();
    await flushTimers();
    fakeNow += 1000;
  }
  assert.ok(maxActive <= 3, `r7 GA1 hang: max concurrent fetches capped <= 3 (got ${maxActive})`);
  assert.ok(totalStarted <= 4, `r7 GA1 hang: total fetches coalesced to <= 4 instead of 40 (got ${totalStarted})`);
  assert.equal(vm.runInContext('workspaceModule.summaryCoalescedForce', context), true);
  // Logout clears pending coalesced flag and aborts hung fetches without launching any post-logout fetch
  const startedBeforeReset = totalStarted;
  vm.runInContext('state.user = null; resetWorkspaceModule();', context);
  await flushTimers();
  assert.equal(active, 0, 'resetWorkspaceModule aborts all hung fetches');
  assert.equal(totalStarted, startedBeforeReset, 'no ghost fetch after logout');
});
