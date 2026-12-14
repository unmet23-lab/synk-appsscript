// 솔리오 「오늘」 첫 화면의 조정기 흐름(docs/SHIFT/솔리오_메뉴정리_구현설계_20261213.md 6절의 조정기 시험).
// 회차를 묶음 차례로 잇기, 다시 누르기, 계정 바뀜과 로그아웃, 답장 초안, 자세히에서 고치고 돌아오기, 묶음 시트와 이유 한 줄, 더 보기, Esc 차례,
// 내 AI 세팅과 사업계획서와 일감 카드의 「‹ 오늘」, 펼침, 옛 이름을 본다. 점검 단계 하나하나의 판정과 누른 순간의 백업 약속(promised),
// 옛 열쇠 별칭은 solio-4axis-nav.test.mjs가, 커스텀 목록 저장값은 solio-custom-menu.test.mjs가 본다. 화면은 기록용 가짜 화면이고 자료는 모두 합성이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createOrbFaceController } from '../renderer/orb-face.mjs';
import { officeState } from '../renderer/office-model.mjs';
import { buildCommandPalette } from '../renderer/solio-oneclick-hub.mjs';
import { INBOX_KEY } from '../renderer/solio-inbox.mjs';

const ACCOUNT = '40000000-0000-4000-8000-000000000004';
const OTHER = '40000000-0000-4000-8000-000000000005';
const NOW = Date.now();
const MIN = 60e3, D = 864e5, GB = 1024 ** 3;
const tick = () => new Promise(resolve => setImmediate(resolve));
const pause = () => new Promise(resolve => setTimeout(resolve, 2));
async function settle(n = 12) { for (let i = 0; i < n; i++) { await tick(); if (i % 3 === 2) await pause(); } }
async function until(check, what, tries = 600) { for (let i = 0; i < tries; i++) { const got = check(); if (got) return got; await tick(); await pause(); } assert.fail(what); }

function fakeView() {
  const view = {
    root: { dataset: {} }, scenes: [], log: [],
    render(scene) { view.scenes.push(scene); },
    intro: () => Promise.resolve(), hurryIntro() {}, move: () => Promise.resolve(), dive: () => Promise.resolve(), arrive: () => Promise.resolve(),
    getInviteValue: () => '', setInviteValue() {}, isHidden: () => false, prefersReducedMotion: () => false, emitState() {}, dispose() {},
    openPalette() { view.log.push('palette'); view.atPalette = view.scenes.at(-1); return true; },
    toggleTheme() { view.log.push('theme'); return true; },
    openCommunity() { view.log.push('community'); view.cmOpen = true; return true; },
    closeCommunity() { const was = !!view.cmOpen; view.cmOpen = false; return was; },
    communityOpen: () => !!view.cmOpen,
    openMotif() { view.log.push('motif'); return true; }, closeMotif() {},
    openExport() { view.log.push('export'); return true; }, closeExport() {},
    openBooks() { view.log.push('books'); return true; }, closeBooks() {}, closeFeedback() {},
    last: () => view.scenes.at(-1),
  };
  return view;
}
function memoryStorage(seed = {}) { const m = new Map(Object.entries(seed)); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; }
function harness(t, options = {}, envOver = {}) {
  const view = fakeView();
  const opts = {
    initialState: { status: 'restoring' },
    onSignIn() {}, onSignUp() {}, onCancelSignIn() {}, onRetry() {}, onSwitchAccount() {}, onEnterDefault() {}, onSelectWorkspace() {}, onRetryWorkspace() {},
    onEnter: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }), onContinuePersonal: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }),
    onInvite() {}, onCancelInvite() {}, onOpenSpace: dest => ({ ok: true, destination: dest }), onOpenLegacy() {}, onSignOut() {},
    ...options,
  };
  const env = { storage: memoryStorage(), setTimeout: fn => setTimeout(fn, 0), clearTimeout: id => clearTimeout(id), setInterval: () => 0, clearInterval: () => {}, ...envOver };
  const face = createOrbFaceController({ view, options: opts, env });
  t.after(() => face.dispose());
  return { face, view, room: () => view.last().room };
}
const signedIn = (accountKey = ACCOUNT, generation = 1) => ({ status: 'signed-in', accountKey, generation });
async function enter(t, options = {}, envOver = {}) {
  const h = harness(t, options, envOver);
  await settle();
  h.face.setState(signedIn());
  await settle(24);
  return h;
}
/* 끝 시간(5초 넘는 타이머)은 60초로 미루고 나머지는 바로 부른다. 시험이 끝나면 남은 타이머를 지운다 */
function slowTimeout(t) {
  const ids = [];
  t.after(() => ids.forEach(clearTimeout));
  return (fn, ms) => { const id = setTimeout(fn, ms > 5000 ? 60000 : 0); ids.push(id); return id; };
}
/* 사무실 판. 읽을 때마다 새 판(새 객체)을 준다. 자세히에서 고치고 돌아와 다시 읽은 판이 앞 판과 다르다는 것을 조정기가 알아본다 */
const board = (extra = {}) => ({
  ok: true, available: true, state: officeState(), departments: [{ id: 'ddev', name: '개발부', folder: 'C:\\qa\\dev' }], assignments: {}, settings: { view: 'tilted', manualCap: null },
  roots: { claude: [], codex: [], added: [] }, pc: { cores: 8, totalMemGb: 16, freeMemGb: 8, cpuPercent: 10 }, hooks: { on: false, available: false }, readAt: Date.now(), tasking: { tasks: [] }, ...extra,
});
function officeApi(answer, extra = {}) {
  return { snapshot: async () => answer(), watch: async () => ({ ok: true }), seen: async () => ({ ok: true }), onChanged: () => () => {}, ...extra };
}

/* 점검 단계의 가짜 다리(solio-4axis-nav.test.mjs의 sweepBridges와 같은 판). 모두 양호한 PC다 */
const TOOLS_OK = [['claude', 'Claude', '2.1.3'], ['codex', 'Codex', '0.60.1'], ['node', 'Node.js', '22.11.0']].map(([id, label, version]) => ({ id, label, version, status: 'ok' }));
function inspectFake(calls) {
  const state = { ok: true, aiRuntime: { status: 'idle', tools: [] }, pcHygiene: { secrets: { status: 'idle', reposChecked: 0, failedRepos: 0, riskCount: 0, items: [] }, aiCaches: null }, checkedAt: { aiRuntime: null, pcHygiene: null }, running: [] };
  return {
    snapshot: async () => structuredClone(state),
    run: async ({ scope = 'all' } = {}) => {
      calls.push('inspect.run:' + scope);
      const at = Date.now();
      if (scope !== 'pc-hygiene') { state.aiRuntime = { status: 'ok', tools: TOOLS_OK }; state.checkedAt.aiRuntime = at; }
      if (scope !== 'ai-runtime') { state.pcHygiene = { secrets: { status: 'ok', reposChecked: 1, failedRepos: 0, riskCount: 0, items: [] }, aiCaches: { totalBytes: 0, capped: false, items: [] } }; state.checkedAt.pcHygiene = at; }
      return structuredClone(state);
    },
    refreshOffice: async ({ target } = {}) => { calls.push('inspect.refresh:' + target); return { ok: true, skipped: true, reason: 'NOT_ALLOWED' }; },
    onChanged: () => () => {},
  };
}
const WEEKLY = left => ({ id: 'c1', service: 'claude', source: 'auto', kind: 'weekly', email: 'qa@example.com', live: { readAt: NOW - 60000, weekly: { usedPercent: 100 - left, resetsAt: NOW + 3 * D } } });
const BACKUP_SAFE = { ok: true, available: true, view: 'status', status: { state: 'safe', writer: true, folders: 3, spaceFree: 'on', lastBackupAt: new Date(NOW - 3600e3).toISOString() }, space: { createdAt: new Date(NOW - 3600e3).toISOString(), drives: [{ letter: 'C', size: 512 * GB, free: 128 * GB }], groups: [] }, engine: { version: '1.4.0' }, feed: { version: '1.4.0' } };
function sweepBridges({ update = { state: 'current', currentVersion: '0.6.2' } } = {}) {
  const calls = [];
  const audit = { ok: true, platform: 'win32', security: { checks: [{ id: 'firewall', status: 'ok' }] }, startup: { items: [] } };
  let snap = BACKUP_SAFE;
  const box = { audit: async () => audit, site: null };
  const items = [{ id: 'ushop0001', url: 'https://shop.example.com/', label: '쇼핑몰' }];
  let siteResult = null, siteAt = null;
  const siteRun = async () => { calls.push('site.run'); siteAt = Date.now(); siteResult = { id: 'ushop0001', status: 'ok', http: 200, ms: 120, sslDaysLeft: 60, reason: null }; return { ok: true, checkedAt: siteAt, items: [{ ...siteResult, url: items[0].url, label: items[0].label }] }; };
  return {
    calls, box, audit,
    options: {
      pcAudit: { snapshot: async () => audit, run: async arg => { calls.push('audit.run:' + arg?.scope); return box.audit(); }, onChanged: () => () => {} },
      solioBackup: { snapshot: async () => snap,
        oneClick: async () => { calls.push('backup.oneClick'); const at = new Date().toISOString(); snap = { ...snap, oneclick: { stage: 'answered', result: 'done', at, answeredAt: at }, status: { ...snap.status, lastBackupAt: at } }; return { ok: true }; },
        onChanged: () => () => {} },
      subscriptions: { snapshot: async () => ({ ok: true, rows: [WEEKLY(72)], check: { at: NOW } }), check: async () => { calls.push('subs.check'); return { ok: true, rows: [WEEKLY(72)], check: { at: NOW } }; }, onChanged: () => () => {} },
      oneclickInspect: inspectFake(calls),
      siteProbe: {
        snapshot: async () => ({ ok: true, limit: 10, checkedAt: siteAt, running: false, items: items.map(i => ({ ...i, result: siteResult })) }),
        run: () => (box.site ? box.site(siteRun) : siteRun()),
        add: async () => ({ ok: false, code: 'LIMIT' }), remove: async () => ({ ok: false, code: 'NOT_FOUND' }), onChanged: () => () => {},
      },
      rooms: {
        updates: { status: async () => update, check: async () => { calls.push('updates.check'); return update; }, download: async () => ({ ok: true }), install: async () => ({ ok: true }) },
        pcProfile: { snapshot: async () => ({ ok: true, profile: null }), again: async () => { calls.push('pc.again'); return { ok: true, profile: null }; }, seen: async () => ({ ok: true }), openStorage: async () => ({ ok: true }) },
      },
    },
  };
}
/* 오늘 회차가 모두 끝날 때까지 기다린다. 점검 단계만 끝난 때는 최신화 단계가 도는 중이라 끝이 아니다 */
async function todayDone(h, tries = 800) {
  return until(() => { const r = h.room(); return r?.today?.phase === 'done' && r.cockpit?.phase !== 'running' && r.officeCockpit?.phase !== 'running' ? r.today : null; },
    '오늘 회차가 끝나지 않았습니다: ' + JSON.stringify([h.room()?.today?.phase, h.room()?.cockpit?.phase, h.room()?.officeCockpit?.phase]), tries);
}
/* 붙잡은 단계가 실제로 불릴 때까지 기다린다 */
const called = (b, what) => until(() => b.calls.includes(what), what + '이 불리지 않았습니다');
/* Ctrl K 찾기 목록: 화면(orb-face-view.mjs)이 회원 장면으로 만드는 것과 같은 입력이다 */
const palette = (h, query = '') => {
  const r = h.room();
  return buildCommandPalette({ query, checkupSubnav: r.checkupSubnav, officeSubnav: r.officeSubnav, place: r.place, calmOn: r.calmOn, subsOn: r.subsOn, shortformOn: r.shortformOn,
    motifable: r.motifable, exportable: r.exportOn, booksOn: !!r.more?.items?.some(i => i.key === 'books'), accountOn: !!r.more?.items?.some(i => i.key === 'account'), inboxCount: r.more?.count || 0 }).items;
};
const runOrder = scenes => [...new Set(scenes.map(s => s.room?.today?.groups?.find(g => g.state === 'run')?.key).filter(Boolean))];

test('오늘: 들어오면 오늘이 서고, 주 단추와 찾기가 넘기는 점검(sweep) 모두 같은 오늘 회차를 돌려 점검 다음에 최신화가 겹치지 않고 묶음 차례로 이어진다(설계 3-2절)', async t => {
  const b = sweepBridges();
  const h = await enter(t, b.options);
  let r = h.room();
  assert.deepEqual([r.prog, r.place, r.today.phase, r.today.step, r.more.open, r.todaySheet], ['oneclick', { place: 'oneclick', room: null }, 'idle', 0, false, null]);
  for (const [name, press] of [['주 단추', () => h.face.handle('oneclick-sweep')], ['찾기의 점검', () => h.face.handle('oneclick-run', { kind: 'sweep' })]]) {
    const before = h.view.scenes.length;
    assert.equal(press(), true, name);
    const d = await todayDone(h);
    const scenes = h.view.scenes.slice(before);
    assert.ok(!scenes.some(s => s.room?.cockpit?.phase === 'running' && s.room?.officeCockpit?.phase === 'running'), name + ': 두 회차가 겹쳐 돌지 않는다');
    assert.deepEqual(runOrder(scenes), ['pc', 'ai', 'work', 'biz'], name + ': 묶음이 위에서 아래로 한 번씩 돈다');
    // 경고는 없고, 조사를 한 번도 돌리지 않은 사업 줄만 「처음 한 번」으로 선다(메뉴 정리 2단계 4-2절)
    assert.deepEqual([d.step, d.percent, d.warn, d.picks.map(p => [p.key, p.rank, p.word]), d.cta.label, d.chief], [d.total, 100, 0, [['biz', '처음 한 번', '조사 전']], '다시 점검하고 백업하기', '마지막 점검 방금'], name);
  }
  assert.ok(b.calls.filter(x => x === 'site.run').length === 2, '최신화 단계도 두 번 돌았다');
});

test('오늘: 다시 누르면 점검 단계 동안 지난 최신화 결과를 대기로 보이고, 셈과 게이지를 0부터 다시 센다(설계 3-2절 「오늘 회차 한 장」)', async t => {
  const b = sweepBridges();
  const h = await enter(t, b.options, { setTimeout: slowTimeout(t) });
  assert.equal(h.face.handle('oneclick-sweep'), true);
  await todayDone(h);
  assert.ok(h.room().officeCockpit.rows.some(x => x.key === 'site' && x.tone === 'ok'), '지난 최신화의 사이트 결과가 남아 있다');
  // 이번에는 PC 진단을 붙잡아 점검 단계 첫 줄에 머문다
  let release = null;
  b.box.audit = () => new Promise(resolve => { release = () => resolve(b.audit); });
  assert.equal(h.face.handle('oneclick-sweep'), true);
  await until(() => release, 'PC 진단이 불리지 않았습니다');
  const d = h.room().today;
  assert.deepEqual([d.phase, d.step, d.percent, d.cta.label, d.cta.disabled, d.picks], ['running', 0, 0, `점검 중 1/${d.total}`, true, []]);
  assert.deepEqual(d.groups.map(g => [g.key, g.state, g.st]), [['pc', 'run', '점검 중 1/3'], ['ai', 'wait', '대기'], ['work', 'wait', '대기'], ['biz', 'wait', '대기']], '지난 결과를 들고 있어도 이번 회차에서는 대기다');
  assert.equal(h.face.handle('oneclick-sweep'), false, '도는 동안 다시 누르면 받지 않는다');
  release();
  const e = await todayDone(h);
  assert.deepEqual([e.step, e.percent, e.cta.label], [e.total, 100, '다시 점검하고 백업하기']);
});

test('오늘: 점검 단계 도중 계정이 바뀌면 최신화 단계가 시작되지 않고, 새 계정에는 앞 회차와 묶음 시트가 보이지 않는다', async t => {
  const b = sweepBridges();
  let release = null;
  b.box.audit = () => new Promise(resolve => { release = () => resolve(b.audit); });
  const h = await enter(t, b.options, { setTimeout: slowTimeout(t) });
  assert.equal(h.face.handle('oneclick-sweep'), true);
  await until(() => release, 'PC 진단이 불리지 않았습니다');
  assert.equal(h.face.handle('today-sheet', 'pc'), true, '도는 동안에도 묶음 시트는 열린다');
  await settle();
  assert.equal(h.room().todaySheet, 'pc');
  h.face.setState(signedIn(OTHER, 2));
  await settle(30);
  b.box.audit = async () => b.audit;
  release();
  await settle(60);
  const r = h.room();
  assert.deepEqual([r.account, r.today.phase, r.today.step, r.today.picks, r.today.chief, r.todaySheet, r.more.open, r.cockpit.phase, r.officeCockpit.phase],
    [OTHER, 'idle', 0, [], '이 PC와 계정에서 쓰는 것만 골라 점검합니다.', null, false, 'idle', 'idle']);
  assert.ok(!b.calls.includes('site.run'), '앞 계정의 늦은 답이 최신화 단계를 시작하지 않는다');
  assert.equal(h.face.handle('oneclick-sweep'), true, '새 계정은 바로 누를 수 있다');
  await todayDone(h);
});

test('오늘: 최신화 단계 도중 로그인이 잠깐 끊기면 그 회차를 끝낸 것으로 세지 않고, 같은 계정으로 돌아오면 다시 눌러 처음부터 돈다', async t => {
  const b = sweepBridges();
  let letGo = null;
  b.box.site = run => new Promise(resolve => { letGo = () => resolve(run()); });
  const h = await enter(t, b.options, { setTimeout: slowTimeout(t) });
  assert.equal(h.face.handle('oneclick-sweep'), true);
  await until(() => letGo, '사이트 확인이 불리지 않았습니다');
  assert.deepEqual([h.room().cockpit.phase, h.room().officeCockpit.stepKey, h.room().today.phase], ['done', 'site', 'running']);
  // 다시 시도할 수 없는 로그인 오류: 회원 판정만 잠깐 꺼지고 같은 계정으로 돌아온다
  h.face.setState({ status: 'error', accountKey: null, generation: 1 });
  await settle(30);
  letGo();
  await settle(30);
  h.face.setState(signedIn(ACCOUNT, 2));
  await settle(40);
  const d = h.room().today;
  const officeKeys = h.room().officeCockpit.rows.filter(x => x.tone !== 'off').map(x => x.key);
  assert.deepEqual([d.phase, d.say[0], d.chief], ['done', '점검이 중간에 멈췄습니다.', '점검이 중간에 멈췄습니다. 다시 점검하면 남은 것을 확인합니다.'], '끊긴 회차가 「점검 중」을 쥐지 않고, 끝냈다고 말하지 않는다');
  // 끊긴 최신화 단계의 줄 가운데 처음 설정이 붙은 줄은 「처음 한 번」으로 서고, 나머지는 확인하지 못한 것이다(메뉴 정리 2단계 4-2절, 한 줄을 두 번 세지 않는다)
  assert.deepEqual([d.ok, d.unsettled + d.setup, d.ok + d.warn + d.setup + d.unsettled, d.picks.filter(p => p.setup).map(p => p.key)], [d.total - officeKeys.length, officeKeys.length, d.total, ['biz']], '다 마친 점검 단계의 줄만 세고 끊긴 최신화 단계의 줄은 확인하지 못한 것이다');
  assert.equal(d.cta.disabled, false);
  b.box.site = null;
  const before = b.calls.length;
  assert.equal(h.face.handle('oneclick-sweep'), true, '같은 계정으로 돌아오면 다시 누를 수 있다');
  const e = await todayDone(h);
  assert.ok(b.calls.slice(before).includes('audit.run:all') && b.calls.slice(before).includes('site.run'), '점검 단계부터 다시 돈다');
  assert.deepEqual([e.step, e.chief], [e.total, '마지막 점검 방금']);
});

test('오늘: 들어온 직후 보내기 전 답장 초안이 있으면 누르기 전에도 일감 줄이 양호가 아니고, 그 부서의 답장 화면에서 처리한 뒤 「‹ 오늘」로 오면 다시 읽어 챙길 것이 줄어든다', async t => {
  const b = sweepBridges();
  const box = { drafts: [{ id: 'x', status: 'pending', channel: 'mail' }] };
  const office = officeApi(() => board({ tasking: { tasks: [], used: ['auto-reply/ddev'] } }), {
    featureSnapshot: async (feature, deptId) => (feature === 'auto-reply' ? { ok: true, departmentId: deptId, drafts: structuredClone(box.drafts) } : { ok: true, departmentId: deptId }),
  });
  const h = await enter(t, { ...b.options, office }, { setTimeout: slowTimeout(t) });
  await settle(30);
  const todoRow = () => h.room().today.groups.find(g => g.key === 'work').rows.find(x => x.key === 'todo');
  let row = todoRow();
  assert.equal(h.room().today.phase, 'idle');
  assert.deepEqual([row.tone, row.word], ['warn', '확인 필요'], '누르기 전에도 양호가 아니다');
  assert.match(row.line, /보내기 전 답장 초안 1건/);
  assert.equal(h.face.handle('oneclick-sweep'), true);
  let d = await todayDone(h);
  const pick = d.picks.find(p => p.key === 'todo');
  assert.ok(pick, '직접 챙길 것에 일감이 선다');
  assert.deepEqual([pick.open?.kind, pick.open?.feature, pick.open?.deptId, pick.label], ['office-feature', 'auto-reply', 'ddev', '답장 초안 보기']);
  const warnBefore = d.warn;
  // 자세히(그 부서의 답장 화면)로 가서 처리한다
  assert.equal(h.face.handle('today-run', pick.open), true);
  await settle(20);
  assert.deepEqual([h.room().prog, h.room().office.feature?.kind, h.room().place], ['office', 'auto-reply', { place: 'oneclick', room: 'office' }]);
  assert.equal(h.room().subnav.back.label, '오늘');
  box.drafts = [];
  // 「‹ 오늘」로 돌아오면 두 갈래의 판을 다시 읽어 챙길 것이 줄어든다
  assert.equal(h.face.handle('subnav', 'oneclick'), true);
  await until(() => h.room().today.warn < warnBefore, '다시 읽어도 챙길 것이 줄지 않았습니다: ' + JSON.stringify(todoRow()));
  d = h.room().today;
  assert.deepEqual([h.room().place, d.phase], [{ place: 'oneclick', room: null }, 'done']);
  assert.ok(!d.picks.some(p => p.key === 'todo'), '처리한 일감은 직접 챙길 것에서 빠진다');
  row = todoRow();
  assert.notEqual(row.tone, 'warn');
});

test('오늘: 묶음 시트는 오늘에서만 열리고 같은 묶음을 다시 누르거나 Esc로 닫히며, 초점은 시트와 누른 묶음 줄을 오간다. 열리지 않는 줄은 이유 한 줄을 남긴다', async t => {
  const b = sweepBridges();
  const h = await enter(t, b.options);
  assert.equal(h.face.handle('today-sheet', 'pc'), true, '누르기 전에도 열린다');
  assert.deepEqual([h.room().todaySheet, h.view.last().focus], ['pc', 'today-sheet']);
  assert.equal(h.face.handle('today-sheet', 'pc'), true, '같은 묶음을 다시 누르면 닫힌다');
  assert.deepEqual([h.room().todaySheet, h.view.last().focus], [null, 'today-group:pc']);
  h.face.handle('today-sheet', 'ai');
  assert.equal(h.face.handle('today-sheet', 'work'), true, '다른 묶음을 누르면 그 묶음으로 바뀐다');
  assert.equal(h.room().todaySheet, 'work');
  assert.equal(h.face.handle('escape'), true);
  assert.deepEqual([h.room().todaySheet, h.view.last().focus], [null, 'today-group:work']);
  assert.equal(h.face.handle('today-sheet', 'nope'), false);
  assert.equal(h.face.handle('today-sheet', 'close'), false, '닫힌 시트를 닫으라는 말은 받지 않는다');
  // 열리지 않는 곳: 이유 한 줄. 부서가 사라진 기능은 다른 부서로 대신 열지 않는다
  assert.equal(h.face.handle('today-run', { kind: 'room', key: 'nope' }), false);
  assert.equal(h.room().today.note, '지금은 그곳을 열 수 없습니다. 잠시 뒤 다시 눌러 주세요.');
  assert.equal(h.face.handle('today-run', { kind: 'office-feature', feature: 'contests', deptId: 'gone', strict: true }), false);
  assert.equal(h.room().today.note, '그 일을 맡던 부서를 찾지 못했습니다. AI 직원에서 부서를 확인해 주세요.');
  // 열리면 이유 줄을 지운다. 자세히에서는 묶음 시트가 서지 않는다
  assert.equal(h.face.handle('today-run', { kind: 'aside', key: 'pc' }), true);
  await settle();
  assert.deepEqual([h.view.last().aside, h.room().place, h.room().today.note], ['pc', { place: 'oneclick', room: 'pc' }, '']);
  assert.equal(h.face.handle('today-sheet', 'pc'), false);
  assert.equal(h.face.handle('escape'), true);
  await settle();
  assert.deepEqual([h.view.last().aside, h.room().place, h.room().todaySheet], [null, { place: 'oneclick', room: null }, null]);
});

test('더 보기: 여섯 줄은 다리가 있을 때만 서고, 새 알림 수는 단추 이름과 알림 줄에 실리며, 알림함을 닫으면 초점이 더 보기로 온다(설계 3-4절)', async t => {
  const plain = await enter(t);
  assert.deepEqual([plain.room().more.items.map(i => i.key), plain.room().more.label, plain.room().more.count], [['inbox', 'settings'], '더 보기', 0]);
  plain.face.dispose();
  const rich = await enter(t, {
    solioBooks: { snapshot: async () => ({ ok: true }) }, solioCommunity: { readFeed: async () => ({ ok: true, posts: [] }) }, onOpenCalm: async () => ({ ok: true }),
    rooms: { account: { request: async () => ({ ok: false }), identity: async () => ({ ok: false }) } },
  });
  assert.deepEqual(rich.room().more.items.map(i => [i.key, i.label]), [['inbox', '알림'], ['books', 'SYNK 서재'], ['community', '커뮤니티'], ['calm', 'SYNK Calm'], ['settings', '설정'], ['account', '내 계정']]);
  rich.face.dispose();
  // 새 알림: 끝난 사업계획서 심사 하나(solio-inbox.test.mjs와 같은 판)
  const t0 = Date.now();
  const CRIT = ['시장', '팀'];
  const scores = { at: t0 - 30e3, kind: 'read', status: 'ok', criteria: CRIT, rubric: [], sum: null, prev: null, judges: [{ id: 'opus', status: 'ok', name: '첫째', scores: CRIT.map((crit, i) => ({ crit, score: i ? 5 : 1, strong: '', why: '근거가 없습니다.' })) }] };
  const plan = { ok: true, consent: null, free: { limit: 3, used: 1, left: 2 }, busy: null, pending: null, notice: null, saved: null,
    view: { read: { id: 'read-1', at: t0 - MIN, status: 'ok', plan: { name: '창업계획서.docx', kind: 'docx' }, notes: [], items: [], empty: [], sections: [] }, scores, drafts: {} } };
  const storage = memoryStorage({ [INBOX_KEY + ACCOUNT]: JSON.stringify({ v: 1, base: t0 - 3 * D, log: [], on: {}, read: {}, ver: '0.5.22' }) });
  const h = await enter(t, {
    solioBizplan: { snapshot: async () => plan, act: async () => ({ ok: true }), dropFiles: async () => ({ ok: true }), onChanged: () => () => {} },
    rooms: { environment: () => ({ version: '0.5.22' }), notices: { get: () => ({ banners: true, schedule: false, mutedUntil: 0, start: '22:00', end: '08:00', weekdays: false }), set: p => p }, updates: null },
  }, { storage });
  await until(() => h.room().more?.count === 1, '새 알림 수가 더 보기에 실리지 않았습니다: ' + JSON.stringify(h.room().more));
  const m = h.room().more;
  assert.deepEqual([m.label, m.items[0].line, m.items[0].count], ['더 보기, 새 알림 1건', '새 알림 1건', 1]);
  assert.equal(h.face.handle('more', 'toggle'), true);
  assert.deepEqual([h.room().more.open, h.view.last().focus], [true, 'more']);
  assert.equal(h.face.handle('more', 'inbox'), true);
  await settle();
  assert.deepEqual([h.room().more.open, h.room().inbox.open], [false, true], '시트를 닫고 알림함이 선다');
  assert.equal(h.face.handle('escape'), true);
  await settle();
  assert.deepEqual([h.room().inbox.open, h.view.last().focus], [false, 'more-btn']);
  assert.equal(h.face.handle('more', 'inbox'), false, '닫힌 시트의 줄은 받지 않는다');
});

test('더 보기의 「모든 곳 찾기」는 시트를 먼저 닫고 초점을 더 보기에 둔 뒤 찾기를 연다(카본 검수 A6)', async t => {
  const b = sweepBridges();
  const h = await enter(t, b.options);
  h.face.handle('more', 'toggle');
  assert.equal(h.room().more.open, true);
  assert.equal(h.face.handle('more', 'palette'), true);
  assert.equal(h.view.log.at(-1), 'palette');
  assert.deepEqual([h.view.atPalette.room.more.open, h.view.atPalette.focus], [false, 'more-btn'], '찾기가 열리는 순간 시트는 이미 닫혔고 초점은 더 보기다');
  assert.equal(h.face.handle('more', 'palette'), false, '닫힌 시트의 찾기 줄은 받지 않는다');
});

test('Esc 차례: 펼침, 더 보기, 알림함, 묶음 시트, 곁방 순으로 맨 위의 하나만 닫고, 오늘 한 장에서는 받지 않는다', async t => {
  const b = sweepBridges();
  const h = await enter(t, b.options);
  // 묶음 시트 위에 펼침: 펼침부터
  h.face.handle('today-sheet', 'pc');
  h.face.handle('open-switch');
  await settle();
  assert.deepEqual([h.view.last().fan.open, h.room().todaySheet], [true, null], '펼침이 서면 묶음 시트는 접힌다(한 번에 하나)');
  assert.equal(h.face.handle('escape'), true);
  assert.equal(h.view.last().fan.open, false, '펼침이 먼저 닫힌다');
  h.face.handle('today-sheet', 'pc');
  assert.equal(h.face.handle('escape'), true);
  assert.equal(h.room().todaySheet, null, '그다음 Esc가 묶음 시트를 닫는다');
  // 더 보기
  h.face.handle('more', 'toggle');
  assert.equal(h.face.handle('escape'), true);
  assert.deepEqual([h.room().more.open, h.view.last().focus], [false, 'more-btn']);
  // 알림함
  h.face.handle('more', 'toggle');
  h.face.handle('more', 'inbox');
  await settle();
  assert.equal(h.room().inbox.open, true);
  assert.equal(h.face.handle('escape'), true);
  assert.equal(h.room().inbox.open, false);
  // 곁방(내 PC 진단)
  h.face.handle('today-run', { kind: 'aside', key: 'pc' });
  await settle();
  assert.equal(h.view.last().aside, 'pc');
  assert.equal(h.face.handle('escape'), true);
  await settle();
  assert.deepEqual([h.view.last().aside, h.room().place], [null, { place: 'oneclick', room: null }]);
  assert.equal(h.face.handle('escape'), false, '오늘 한 장에서는 Esc로 닫을 것이 없다');
});

test('내 AI 세팅의 작은 탭은 다리에 따라 넷에서 여섯이고 맨 앞에 「‹ 오늘」이 서며, 사업계획서와 일감 카드에서도 「‹ 오늘」이 오늘로 돌아온다', async t => {
  const plain = await enter(t);
  plain.face.handle('room-go', 'design');
  await settle();
  let s = plain.room().subnav;
  assert.deepEqual([plain.room().place.place, s.axis, s.back.label, s.here, s.items.map(i => i.kind)], ['setup', 'setup', '오늘', '내 AI 세팅', ['room', 'room', 'room', 'room']]);
  plain.face.dispose();
  const h = await enter(t, { solioMotif: { snapshot: async () => ({ ok: true }) }, solioExport: { preview: async () => ({ ok: true }) } });
  h.face.handle('room-go', 'design');
  await settle();
  s = h.room().subnav;
  assert.deepEqual(s.items.map(i => i.kind), ['room', 'room', 'room', 'room', 'window', 'window'], '모티프와 내보내기 다리가 있으면 창 둘이 더 선다');
  assert.equal(h.face.handle('subnav', 'oneclick'), true);
  await settle();
  assert.deepEqual([h.room().prog, h.room().place, h.room().subnav], ['oneclick', { place: 'oneclick', room: null }, null]);
  // 사업계획서
  h.face.handle('room-go', 'bizplan');
  await settle();
  s = h.room().subnav;
  assert.deepEqual([h.room().place, s.axis, s.back.label, s.here, s.items], [{ place: 'bizplan', room: null }, 'bizplan', '오늘', '사업계획서', []]);
  assert.equal(h.face.handle('subnav', 'oneclick'), true);
  await settle();
  assert.deepEqual([h.room().prog, h.room().place], ['oneclick', { place: 'oneclick', room: null }]);
  // 일감 카드: 오늘의 자세히이고, 「‹ 오늘」이 카드를 접는다. 카드 뒤는 오늘이다
  h.face.handle('room-go', 'todo');
  await settle();
  s = h.room().subnav;
  assert.deepEqual([h.room().todo.open, h.room().place, s.here], [true, { place: 'oneclick', room: 'todo' }, '일감 확인']);
  assert.equal(h.face.handle('subnav', 'oneclick'), true);
  await settle();
  assert.deepEqual([h.room().todo.open, h.room().prog, h.room().place], [false, 'oneclick', { place: 'oneclick', room: null }]);
});

test('펼침: 오늘, 내 AI 세팅, 가게 숏폼(열 수 있을 때), 사업계획서를 세우고 지금 자리를 표시한다. 자세히에 있으면 지금 자리는 오늘이다', async t => {
  const plain = await enter(t);
  plain.face.handle('open-switch');
  await settle();
  assert.deepEqual(plain.view.last().fan.rooms.map(x => [x.key, x.current]), [['oneclick', true], ['setup', false], ['bizplan', false]]);
  plain.face.dispose();
  const h = await enter(t, { solioShortform: { snapshot: async () => ({ ok: true }) } });
  const fan = async () => { h.face.handle('open-switch'); await settle(); const rooms = h.view.last().fan.rooms; h.face.handle('close-switch'); await settle(); return rooms; };
  let rooms = await fan();
  assert.deepEqual(rooms.map(x => [x.key, x.go, x.label]), [['oneclick', 'oneclick', '오늘'], ['setup', 'design', '내 AI 세팅'], ['shortform', 'shortform', '가게 숏폼'], ['bizplan', 'bizplan', '사업계획서']]);
  for (const [go, here] of [['design', 'setup'], ['bizplan', 'bizplan'], ['todo', 'oneclick'], ['subs', 'oneclick']]) {
    assert.equal(h.face.handle('room-go', go), true, go);
    await settle();
    rooms = await fan();
    assert.deepEqual(rooms.filter(x => x.current).map(x => x.key), [here], go);
  }
});

test('옛 이름: 오늘, 펼침, 찾기, 머리 아래 줄, 더 보기의 보이는 글에 점검실, 디자인실, 커스텀, 사무실 원클릭과 가운뎃점, 줄표가 없다(설계 6절)', async t => {
  const b = sweepBridges();
  const h = await enter(t, { ...b.options, solioMotif: { snapshot: async () => ({ ok: true }) }, solioExport: { preview: async () => ({ ok: true }) }, solioShortform: { snapshot: async () => ({ ok: true }) },
    solioBooks: { snapshot: async () => ({ ok: true }) }, onOpenCalm: async () => ({ ok: true }) });
  const OLD = /점검실|디자인실|커스텀|사무실 원클릭|[·—]/;
  const texts = [];
  const take = () => {
    const r = h.room(), d = r.today;
    texts.push(...d.say, d.sub, d.chief, d.head.title, d.head.count, d.cta.label, d.moreLine, d.note || '',
      ...d.groups.flatMap(g => [g.name, g.st, g.line, g.lead, ...g.rows.flatMap(x => [x.name, x.title, x.word, x.line, x.label])]),
      ...d.picks.flatMap(p => [p.rank, p.word, p.title, p.line, p.label]), ...d.spots.flatMap(x => [x.label, x.line]),
      r.more.label, ...r.more.items.flatMap(i => [i.label, i.line]));
    if (r.subnav) texts.push(r.subnav.here, r.subnav.back.label, ...r.subnav.items.map(i => i.label));
    for (const it of palette(h)) texts.push(it.section, it.label, it.hint);
  };
  take();
  h.face.handle('open-switch');
  await settle();
  texts.push(...h.view.last().fan.rooms.flatMap(x => [x.label, x.desc]));
  h.face.handle('close-switch');
  h.face.handle('oneclick-sweep');
  await settle();
  take();
  await todayDone(h);
  take();
  for (const go of ['design', 'bizplan', 'todo', 'subs', 'office']) { h.face.handle('room-go', go); await settle(); take(); }
  const bad = texts.filter(x => typeof x === 'string' && OLD.test(x));
  assert.deepEqual(bad, []);
  assert.ok(texts.length > 60, '읽은 글이 충분하다');
  // 옛 낱말로 찾으면 오늘이나 내 AI 세팅이 나온다
  h.face.handle('subnav', 'oneclick');
  await settle();
  for (const word of ['점검실', '원클릭', '사무실', '커스텀']) assert.ok(palette(h, word).some(i => i.run?.kind === 'nav' && i.run?.target === 'oneclick'), word);
  assert.ok(palette(h, '디자인실').some(i => i.run?.kind === 'nav' && i.run?.target === 'design'), '디자인실');
});

test('사업 점검은 다리가 있는 회원 화면에만 보이며 앞 계정의 늦은 응답은 버린다',async t=>{
  const old=await enter(t);
  assert.equal(old.room().today.ops,undefined);
  let resolve,reads=0;
  const first=new Promise(done=>{resolve=done;});
  const api={snapshot:async()=>++reads===1?first:{ok:true,data:{source:'새 계정',cards:[{canExport:true}]}}};
  const h=await enter(t,{productBridges:{solioOps:api}});
  assert.equal(reads,1);
  h.face.setState(signedIn(OTHER,2));
  await settle(28);
  const current=h.room().today.ops;
  assert.match(current,/1건/);
  resolve({ok:true,data:{source:'이전 계정',cards:[{blocked:true},{blocked:true}]}});
  await settle(18);
  assert.equal(h.room().today.ops,current);
  assert.equal(reads,2);
});
test('사업 점검을 다시 읽으면 첫 오류를 해소하고 급한 응답만 함께 표시한다',async t=>{
  let reads=0;
  const api={snapshot:async()=>++reads===1?{ok:false}:{ok:true,data:{source:'자료',cards:[{choices:[{id:'check'}]}]}}};
  const h=await enter(t,{productBridges:{solioOps:api}});
  assert.match(h.room().today.ops,/다시/);
  assert.equal(h.face.handle('oneclick-sweep'),true);
  await until(()=>/1건/.test(h.room().today.ops),'점검이 끝나도 첫 오류가 남았습니다.');
  assert.equal(reads,2);
});

test('사업 점검 안에서만 Tab과 Shift+Tab이 돌고 필터 변경과 닫기 뒤에도 초점을 잃지 않는다', async t => {
  const { createMiniWindow, MiniKeyboardEvent } = await import('./fixtures/mini-dom.mjs');
  const { mountOpsPanelForTest } = await import('../renderer/solio-ops-panel.mjs');
  const { document: doc } = createMiniWindow();
  const trigger = doc.createElement('button');
  doc.body.appendChild(trigger);
  trigger.focus();
  const data = { source:'연습', month:'2026-12', asOf:'2026-12-14', cards:[
    {id:'c1', kind:'lead', title:'문의'},
    {id:'c2', kind:'tax', title:'정산'}
  ] };
  const panel = mountOpsPanelForTest({ data }, doc.body);
  t.after(() => panel.destroy());
  const key = (name, shiftKey = false) => {
    const event = new MiniKeyboardEvent('keydown', { key:name, shiftKey, bubbles:true, cancelable:true });
    doc.activeElement.dispatchEvent(event);
    return event.defaultPrevented;
  };
  const first = doc.activeElement;
  assert.ok(panel.root.contains(first));
  assert.ok(key('Tab', true));
  assert.ok(panel.root.contains(doc.activeElement) && first !== doc.activeElement);
  assert.ok(key('Tab'));
  assert.ok(first === doc.activeElement);
  const tax = () => panel.root.querySelector('[data-filter-kind="tax"]');
  tax().focus();
  tax().click();
  assert.ok(doc.activeElement === tax());
  const held = new MiniKeyboardEvent('keydown', { key:'Enter', repeat:true, bubbles:true, cancelable:true });
  doc.activeElement.dispatchEvent(held);
  assert.equal(held.defaultPrevented,true);
  assert.equal(panel.root.querySelector('.sops-detail-pane').dataset.cardId, 'c2');
  assert.ok(panel.root.contains(doc.activeElement));
  key('Escape');
  assert.ok(!doc.body.contains(panel.root));
  assert.ok(trigger === doc.activeElement);
  assert.equal(key('Tab'), false);
});

test('정산 월을 이번 달로 되돌리고 확인이 필요한 항목을 목록에서 알 수 있다', async t => {
  const { createMiniWindow } = await import('./fixtures/mini-dom.mjs');
  const { mountOpsPanelForTest } = await import('../renderer/solio-ops-panel.mjs');
  const { document: doc } = createMiniWindow();
  const data = { revision:'before', source:'연습', month:'2026-11', asOf:'2026-12-14', cards:[
    {id:'tx', kind:'tax', title:'영수증 대조', blocked:true, detail:'파일 이름을 확인하세요.'},
  ] };
  const sent = [];
  const api = {
    snapshot: async () => ({ok:true, data}),
    run: async input => {
      sent.push(input);
      return {ok:true, data:{...data, month:input.month, revision:'after'}};
    },
  };
  const panel = mountOpsPanelForTest({ data, api }, doc.body);
  t.after(() => panel.destroy());
  assert.match(panel.root.querySelector('.sops-card-row').textContent, /확인 필요/);
  assert.doesNotMatch(panel.root.textContent, /선행 확인 항목/);
  const reset = () => panel.root.querySelector('[data-ops-action="monthReset"]');
  reset().click();
  await tick();
  assert.deepEqual(sent, [{action:'month', revision:'before', month:'2026-12'}]);
  assert.equal(reset().disabled, true);
  assert.equal(panel.root.querySelector('.sops-month-input').value, '2026-12');
});
