import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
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

async function fixture(t, { clock = () => AT } = {}) {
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

test('workspace shell badges, delayed summary race (GA1), fallback (GA2/CA1), non-destructive office row (GA3/CA2), and Ctrl+K aliases (GA4)', async () => {
  const readPub = name => readFileSync(new URL('./public/' + name, import.meta.url), 'utf8');
  const apiCalls = [];
  let apiHandler = async path => { apiCalls.push(path); return {}; };
  const microtasks = [];
  const overlayResults = { innerHTML: '' };
  const adminBadgeEl = { hidden: true, textContent: '', classList: { toggle() {} } };
  const adminSrEl = { textContent: '' };

  // Realistic mini-DOM for .wj-more so we can prove existing sibling nodes are NEVER replaced (GA3/CA2)
  const existingLinkNode = { id: 'existing-inbox-row', intact: true };
  let opsRowEl = null;
  let hostWrites = 0;
  const officeMore = {
    querySelector(sel) {
      if (sel === '[data-ws-ops-approval]') return opsRowEl;
      return null;
    },
    insertAdjacentHTML(pos, html) {
      assert.equal(pos, 'afterbegin');
      hostWrites++;
      const m = /data-ws-ops-pending="(\d+)"/.exec(html);
      const numEl = { textContent: m ? m[1] : '' };
      opsRowEl = {
        dataset: { wsOpsPending: m ? m[1] : '' },
        html,
        querySelector: s => (s === '.ws-num' ? numEl : null),
        remove() { hostWrites++; opsRowEl = null; },
      };
    },
    children: [existingLinkNode],
  };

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
  const officeRestNode = { id: 'ws-office-rest', innerHTML: '<li>ops</li>', _wjHtml: '<li>ops</li>', querySelectorAll: () => [], contains: () => false };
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
    workspaceTurnPaint: () => { turnPaintCount++; context.wjSet('ws-office-rest', '<li>updated-after-release</li>', false); },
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
      getElementById: id => (id === 'ws-office-rest' ? officeRestNode : null),
      querySelector(sel) {
        if (sel === '.wj-office .wj-more') return officeMore;
        return null;
      },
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
  const jelly = readPub('workspace-jelly.js');
  vm.runInContext(jelly.slice(jelly.indexOf('function wjSet('), jelly.indexOf('function wjFrag(')), context, { filename: 'workspace-jelly-slice.js' });
  const marin = readPub('marin-home.js');
  vm.runInContext(marin.slice(marin.indexOf('function wsOfficeOpsApprovalLine()'), marin.indexOf('function wsOfficeTurnHtml(')), context, { filename: 'marin-home-slice.js' });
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
  assert.equal(opsRowEl, null, 'GA1: office shortcut must not resurrect from stale summary');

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
  assert.equal(opsRowEl.dataset.wsOpsPending, '5');
  assert.equal(hostWrites, 1);
  const firstOpsRowRef = opsRowEl;

  // Repeat 20s poll with unchanged pending=5 -> ZERO DOM writes, existing node & sibling untouched!
  fakeNow += 20000;
  await vm.runInContext('refreshWorkspaceSummary()', context);
  assert.equal(hostWrites, 1, 'GA3/CA2: unchanged pending count causes zero DOM rewrites');
  assert.equal(opsRowEl, firstOpsRowRef, 'GA3/CA2: same ops row element preserved');
  assert.equal(officeMore.children[0], existingLinkNode, 'GA3/CA2: existing sibling link untouched');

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
  assert.equal(opsRowEl, firstOpsRowRef, 'GA3: in-place count update preserves link element & focus');
  assert.equal(opsRowEl.querySelector('.ws-num').textContent, '3');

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
  assert.equal(opsRowEl, null, 'r2 GA1: office shortcut clears when newer summary has 0 pending');

  // 8) r2 GA2: Pointer pressed on office ops shortcut defers removal until pointerup so click is never cancelled
  apiHandler = async () => ({
    messenger: { unread: 0 },
    adminBadges: { opsApprovals: { pending: 2 }, tips: { waiting: 0 }, collected: { undecided: 0 }, workflowBoard: { attention: 0, stale: false }, rsiHealth: { undecided: 0 } },
  });
  await vm.runInContext('refreshWorkspaceSummary()', context);
  assert.ok(opsRowEl, 'office ops shortcut present before press');
  fireListener(docListeners, 'pointerdown');
  apiHandler = async () => ({
    messenger: { unread: 0 },
    adminBadges: { opsApprovals: { pending: 0 }, tips: { waiting: 0 }, collected: { undecided: 0 }, workflowBoard: { attention: 0, stale: false }, rsiHealth: { undecided: 0 } },
  });
  await vm.runInContext('refreshWorkspaceSummary()', context);
  assert.ok(opsRowEl, 'r2 GA2: link stays mounted while pointer is pressed');
  fireListener(docListeners, 'pointerup');
  assert.ok(opsRowEl, 'r2 GA2: link stays mounted synchronously through pointerup/click dispatch');
  await flush();
  assert.equal(opsRowEl, null, 'r2 GA2: link is removed cleanly right after pointerup turn completes');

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

  // 13) r3 GA5: wjSet('ws-office-rest', ...) defers innerHTML replacement while pointer is pressed, then applies after pointerup
  officeRestNode.innerHTML = '<li>ops-pressed</li>';
  officeRestNode._wjHtml = '<li>ops-pressed</li>';
  turnPaintCount = 0;
  fireListener(docListeners, 'pointerdown');
  vm.runInContext('wjSet("ws-office-rest", "<li>wiped-during-press</li>", false)', context);
  assert.equal(officeRestNode.innerHTML, '<li>ops-pressed</li>', 'r3 GA5: wjSet must not wipe ws-office-rest while pointer is pressed');
  fireListener(docListeners, 'pointerup');
  assert.equal(officeRestNode.innerHTML, '<li>ops-pressed</li>', 'r3 GA5: ws-office-rest stays intact through pointerup/click turn');
  await flush();
  assert.equal(turnPaintCount > 0, true, 'r3 GA5: deferred office repaint runs right after pointerup');
  assert.equal(officeRestNode.innerHTML, '<li>updated-after-release</li>', 'r3 GA5: ws-office-rest updates cleanly after release');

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

  // 15) r4 GA2: wsOfficeSyncAdminRow (1 -> 2 -> 1) keeps _wjHtml synchronized so subsequent wjSet does NOT replace the DOM and drop keyboard focus
  const initialLine1 = vm.runInContext('wsOfficeOpsApprovalLine()', context);
  const restWithLine1 = '<li data-ws-ops-approval data-ws-ops-pending="1"><a class="wj-row is-ops-approval" href="/?tab=ops-approvals" data-action="tab" data-tab="ops-approvals"><span class="wj-row-k">운영 승인함</span><span class="wj-row-t">지금 결정할 항목 <span class="ws-num">1</span>건이 기다리고 있어요</span><span class="wj-go">열기</span></a></li><li>sibling</li>';
  assert.equal(initialLine1, '');
  officeMore._wjHtml = '<li>sibling</li>';
  apiHandler = async () => withVer({ messenger: { unread: 0 }, adminBadges: { ...badgeZero, opsApprovals: { pending: 1 } } }, 'boot-A:51:105');
  await vm.runInContext('refreshWorkspaceSummary({ force: true })', context);
  assert.equal(officeMore._wjHtml, restWithLine1, 'r4 GA2: 0->1 syncs _wjHtml prefix accurately');
  apiHandler = async () => withVer({ messenger: { unread: 0 }, adminBadges: { ...badgeZero, opsApprovals: { pending: 2 } } }, 'boot-A:52:106');
  await vm.runInContext('refreshWorkspaceSummary({ force: true })', context);
  apiHandler = async () => withVer({ messenger: { unread: 0 }, adminBadges: { ...badgeZero, opsApprovals: { pending: 1 } } }, 'boot-A:53:107');
  await vm.runInContext('refreshWorkspaceSummary({ force: true })', context);
  assert.equal(officeMore._wjHtml, restWithLine1, 'r4 GA2: 1->2->1 keeps _wjHtml exact so wjSet skips innerHTML replacement');
  officeRestNode.innerHTML = restWithLine1;
  officeRestNode._wjHtml = officeMore._wjHtml;
  let restWrites = 0;
  const origDesc = Object.getOwnPropertyDescriptor(officeRestNode, 'innerHTML');
  Object.defineProperty(officeRestNode, 'innerHTML', {
    get: () => restWithLine1,
    set: () => { restWrites++; },
    configurable: true,
  });
  vm.runInContext(`wjSet("ws-office-rest", ${JSON.stringify(restWithLine1)}, false)`, context);
  Object.defineProperty(officeRestNode, 'innerHTML', origDesc);
  assert.equal(restWrites, 0, 'r4 GA2: wjSet performs 0 innerHTML writes when content matches after 1->2->1');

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
