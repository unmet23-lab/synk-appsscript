// 솔리오 「오늘」 첫 화면의 조정기 흐름(docs/SHIFT/솔리오_메뉴정리_구현설계_20261213.md 6절, 솔리오_오늘_한목록_구현설계_20261215.md 3절과 4절).
// 회차를 줄 차례로 잇기, 다시 누르기, 계정 바뀜과 로그아웃, 답장 초안, 자세히에서 고치고 돌아오기, 열리지 않는 곳의 이유 한 줄, 더 보기, Esc 차례,
// 내 가게의 작은 탭과 안쪽 방의 돌아가기, 펼침, 옛 이름을 본다. 점검 단계 하나하나의 판정과 누른 순간의 백업 약속(promised),
// 옛 열쇠 별칭은 solio-4axis-nav.test.mjs가, 커스텀 목록 저장값은 solio-custom-menu.test.mjs가 본다. 화면은 기록용 가짜 화면이고 자료는 모두 합성이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createOrbFaceController } from '../renderer/orb-face.mjs';
import { officeState } from '../renderer/office-model.mjs';
import { buildCommandPalette } from '../renderer/solio-oneclick-hub.mjs';
import { INBOX_KEY } from '../renderer/solio-inbox.mjs';
import { FIRSTRUN_KEY } from '../renderer/solio-firstrun.mjs';
import { TODAY_SCHEDULE_KEY } from '../renderer/solio-today-schedule.mjs';
import { snap as taxSnap } from './helpers/solio-tax-snap.mjs';

const ACCOUNT = '40000000-0000-4000-8000-000000000004';
const OTHER = '40000000-0000-4000-8000-000000000005';
const NOW = Date.now();
const MIN = 60e3, D = 864e5, GB = 1024 ** 3;
const tick = () => new Promise(resolve => setImmediate(resolve));
const pause = () => new Promise(resolve => setTimeout(resolve, 2));
async function settle(n = 12) { for (let i = 0; i < n; i++) { await tick(); if (i % 3 === 2) await pause(); } }
async function until(check, what, tries = 600) { for (let i = 0; i < tries; i++) { const got = check(); if (got) return got; await tick(); await pause(); } assert.fail(typeof what === 'function' ? what() : what); }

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
/* 처음 안내를 마친 계정들의 저장소. 오늘에 처음 안내 줄이 서지 않는다 */
const greeted = (seed = {}) => memoryStorage({ ...Object.fromEntries([ACCOUNT, OTHER].map(a => [FIRSTRUN_KEY + a, JSON.stringify({ v: 1, at: NOW - 3 * D, plan: 'skip' })])), ...seed });
/* 오늘 목록의 누름은 모두 지금 장면의 단추 열쇠 하나로 간다(한 목록 설계 3-5) */
const tap = (h, id) => h.face.handle('today-list', { act: 'c', id });
const rowsOf = h => Object.values(h.room().today.bands).flatMap(b => b.rows);
const fixed = (h, id) => h.room().today.controls.find(c => c.slot === 'fixed' && c.id === id)?.label ?? null;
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
  const box = { audit: async () => audit, visits: null };
  // 방문자 숫자. 최신화 단계가 다시 읽을 때(두 번째부터) 시험이 붙잡을 수 있다. 새로 모은 숫자라 늘 최신이다
  const visitsRead = async () => { calls.push('visits.read'); return { ok: true, available: true, version: 3, summary: { 만든때: new Date().toISOString() } }; };
  return {
    calls, box, audit,
    options: {
      pcAudit: { snapshot: async () => audit, run: async arg => { calls.push('audit.run:' + arg?.scope); return box.audit(); }, onChanged: () => () => {} },
      solioBackup: { snapshot: async () => snap,
        oneClick: async () => { calls.push('backup.oneClick'); const at = new Date().toISOString(); snap = { ...snap, oneclick: { stage: 'answered', result: 'done', at, answeredAt: at }, status: { ...snap.status, lastBackupAt: at } }; return { ok: true }; },
        onChanged: () => () => {} },
      subscriptions: { snapshot: async () => ({ ok: true, rows: [WEEKLY(72)], check: { at: NOW } }), check: async () => { calls.push('subs.check'); return { ok: true, rows: [WEEKLY(72)], check: { at: NOW } }; }, onChanged: () => () => {} },
      oneclickInspect: inspectFake(calls),
      siteVisits: { snapshot: () => (box.visits ? box.visits(visitsRead) : visitsRead()) },
      // 솔리오 표준의 다리. 사람이 누른 점검이면 본체의 기능도 함께 본다
      std: { look: async id => (id === '*' ? { ok: true, faces: [] } : { ok: false }), turn: async id => { calls.push('std.turn:' + id); return { ok: true, did: [] }; }, edit: async () => ({ ok: false }), onChanged: () => () => {}, setKey() {}, dispose() {} },
      rooms: {
        updates: { status: async () => update, check: async () => { calls.push('updates.check'); return update; }, download: async () => ({ ok: true }), install: async () => ({ ok: true }) },
        pcProfile: { snapshot: async () => ({ ok: true, profile: null }), again: async () => { calls.push('pc.again'); return { ok: true, profile: null }; }, seen: async () => ({ ok: true }), openStorage: async () => ({ ok: true }) },
      },
    },
  };
}
/* 끝난 오늘 회차의 수: 장면이 「점검하는 중」에서 돌아온 횟수다(끝난 뒤 머무는 단계가 없다) */
function runsDone(h) { let n = 0, on = false; for (const x of h.view.scenes) { const p = x.room?.today?.phase; if (p === 'running') on = true; else if (p === 'idle' && on) { on = false; n++; } } return n; }
/* 아직 기다리지 않은 오늘 회차 하나가 모두 끝날 때까지 기다린다. 점검 단계만 끝난 때는 최신화 단계가 도는 중이라 끝이 아니다 */
async function todayDone(h, tries = 800) {
  const want = (h.ran || 0) + 1;
  await until(() => { const r = h.room(); return runsDone(h) >= want && r.today.phase === 'idle' && r.cockpit?.phase !== 'running' && r.officeCockpit?.phase !== 'running'; },
    () => '오늘 회차가 끝나지 않았습니다: ' + JSON.stringify([runsDone(h), h.room()?.today?.phase, h.room()?.cockpit?.phase, h.room()?.officeCockpit?.phase]), tries);
  h.ran = want;
  return h.room().today;
}
/* 붙잡은 단계가 실제로 불릴 때까지 기다린다 */
const called = (b, what) => until(() => b.calls.includes(what), what + '이 불리지 않았습니다');
/* Ctrl K 찾기 목록: 화면(orb-face-view.mjs)이 회원 장면으로 만드는 것과 같은 입력이다 */
const palette = (h, query = '') => {
  const r = h.room();
  return buildCommandPalette({ query, checkupSubnav: r.checkupSubnav, officeSubnav: r.officeSubnav, place: r.place, calmOn: r.calmOn, subsOn: r.subsOn, shortformOn: r.shortformOn, workOn: r.workOn, ledgerOn: r.ledgerOn,
    motifable: r.motifable, exportable: r.exportOn, booksOn: !!r.more?.items?.some(i => i.key === 'books'), accountOn: !!r.more?.items?.some(i => i.key === 'account'), inboxCount: r.more?.count || 0 }).items;
};
/* 도는 동안 「지금」으로 선 줄의 차례 */
const runOrder = scenes => [...new Set(scenes.map(x => x.room?.today?.run?.steps?.find(p => p.state === 'now')?.key).filter(Boolean))];

test('오늘: 들어오면 오늘이 서고, 점검 단추와 찾기가 넘기는 점검(sweep) 모두 같은 오늘 회차를 돌려 점검 다음에 최신화가 겹치지 않고 위에서 아래로 이어진다(메뉴 정리 3-2절, 한 목록 3-1)', async t => {
  const b = sweepBridges();
  const h = await enter(t, b.options, { storage: greeted(), setTimeout: slowTimeout(t) });
  const r = h.room();
  assert.deepEqual([r.prog, r.place, r.today.phase, r.today.run, fixed(h, 'sweep')], ['oneclick', { place: 'oneclick', room: null }, 'idle', null, '점검하고 백업하기']);
  let turned = 0;
  for (const [name, press] of [['점검 단추', () => tap(h, 'sweep')], ['찾기의 점검', () => h.face.handle('oneclick-run', { kind: 'sweep' })]]) {
    const before = h.view.scenes.length;
    assert.equal(press(), true, name);
    const d = await todayDone(h);
    const scenes = h.view.scenes.slice(before);
    assert.ok(!scenes.some(x => x.room?.cockpit?.phase === 'running' && x.room?.officeCockpit?.phase === 'running'), name + ': 두 회차가 겹쳐 돌지 않는다');
    assert.deepEqual(runOrder(scenes), ['pc', 'backup', 'update', 'ai', 'runtime', 'todo', 'site', 'biz'], name + ': 줄이 위에서 아래로 한 번씩 돈다');
    // 경고는 없고, 심사를 한 번도 받지 않은 사업계획서만 「처음 할 일」로 선다. 나머지는 괜찮은 것으로 센다
    assert.deepEqual([d.run, rowsOf(h).map(x => x.title), [d.fine.ok, d.fine.unsure], fixed(h, 'sweep')], [null, ['사업계획서 심사받기'], [7, 0], '다시 점검하고 백업하기'], name);
    assert.equal(b.calls.filter(x => x === 'std.turn:*').length, ++turned, name + ': 솔리오 표준의 기능도 함께 한 번 본다');
    assert.match(d.foot.line, /^마지막 점검 오늘 /, name);
  }
  assert.equal(b.calls.filter(x => x === 'visits.read').length, 3, '들어올 때 한 번, 최신화 단계가 두 번 읽었다');
});

test('오늘: 다시 누르면 지난 결과를 들고 있어도 도는 차례와 셈을 0부터 다시 센다(메뉴 정리 3-2절 「오늘 회차 한 장」)', async t => {
  const b = sweepBridges();
  const h = await enter(t, b.options, { storage: greeted(), setTimeout: slowTimeout(t) });
  assert.equal(tap(h, 'sweep'), true);
  await todayDone(h);
  assert.ok(h.room().officeCockpit.rows.some(x => x.key === 'site' && x.tone === 'ok'), '지난 최신화의 방문자 결과가 남아 있다');
  // 이번에는 PC 진단을 붙잡아 점검 단계 첫 줄에 머문다
  let release = null;
  b.box.audit = () => new Promise(resolve => { release = () => resolve(b.audit); });
  assert.equal(tap(h, 'sweep'), true);
  await until(() => release, 'PC 진단이 불리지 않았습니다');
  const d = h.room().today;
  assert.deepEqual([d.phase, d.head.l1, d.head.l2, d.run.step, d.run.percent, d.foot.progress.label], ['running', '오늘 할 일을', '점검하는 중입니다.', 0, 0, '점검 중 1 / 8']);
  assert.deepEqual(d.run.steps.map(x => x.state), ['now', '', '', '', '', '', '', ''], '지난 결과를 들고 있어도 이번 회차에서는 대기다');
  // 도는 동안에는 점검 단추가 없고, 다른 길로 눌러도 받지 않는다
  assert.deepEqual([fixed(h, 'sweep'), tap(h, 'sweep'), h.face.handle('oneclick-sweep')], [null, false, false]);
  release();
  const e = await todayDone(h);
  assert.deepEqual([e.run, e.foot.progress, fixed(h, 'sweep')], [null, null, '다시 점검하고 백업하기']);
});

test('오늘: 점검 단계 도중 계정이 바뀌면 최신화 단계가 시작되지 않고, 새 계정에는 앞 회차와 앞 계정이 고른 자리가 보이지 않는다', async t => {
  const b = sweepBridges();
  let release = null;
  b.box.audit = () => new Promise(resolve => { release = () => resolve(b.audit); });
  const h = await enter(t, b.options, { storage: greeted(), setTimeout: slowTimeout(t) });
  assert.equal(tap(h, 'sweep'), true);
  await until(() => release, 'PC 진단이 불리지 않았습니다');
  assert.equal(tap(h, 'fine'), true, '도는 동안에도 괜찮은 것을 열어 본다');
  await settle();
  assert.equal(h.room().today.sel, 'fine');
  h.face.setState(signedIn(OTHER, 2));
  await settle(30);
  b.box.audit = async () => b.audit;
  release();
  await settle(60);
  const r = h.room(), d = r.today;
  assert.deepEqual([r.account, d.phase, d.run, d.sel, d.foot.progress, d.foot.line, r.cockpit.phase, r.officeCockpit.phase],
    [OTHER, 'idle', null, rowsOf(h)[0].id, null, '매일 밤 11시에 저절로 점검합니다.', 'idle', 'idle']);
  assert.ok(h.view.scenes.every(x => x.room?.officeCockpit?.phase !== 'running'), '앞 계정의 늦은 답이 최신화 단계를 시작하지 않는다');
  assert.equal(tap(h, 'sweep'), true, '새 계정은 바로 누를 수 있다');
  h.ran = runsDone(h);
  await todayDone(h);
});

test('오늘: 최신화 단계 도중 로그인이 잠깐 끊기면 그 회차를 끝낸 것으로 세지 않고, 같은 계정으로 돌아오면 다시 눌러 처음부터 돈다', async t => {
  const b = sweepBridges();
  let letGo = null;
  const h = await enter(t, b.options, { storage: greeted(), setTimeout: slowTimeout(t) });
  b.box.visits = run => new Promise(resolve => { letGo = () => resolve(run()); });
  assert.equal(tap(h, 'sweep'), true);
  await until(() => letGo, '방문자 숫자를 다시 읽지 않았습니다');
  assert.deepEqual([h.room().cockpit.phase, h.room().officeCockpit.stepKey, h.room().today.phase], ['done', 'site', 'running']);
  // 다시 시도할 수 없는 로그인 오류: 회원 판정만 잠깐 꺼지고 같은 계정으로 돌아온다
  h.face.setState({ status: 'error', accountKey: null, generation: 1 });
  await settle(30);
  letGo();
  await settle(30);
  h.face.setState(signedIn(ACCOUNT, 2));
  await settle(40);
  let d = h.room().today;
  assert.deepEqual([d.phase, d.run, d.foot.line], ['idle', null, '점검이 중간에 멈췄습니다. 다시 점검하면 남은 것을 확인합니다.'], '끊긴 회차가 「점검 중」을 쥐지 않고, 끝냈다고 말하지 않는다');
  // 다 마친 점검 단계의 다섯 줄만 세고, 끊긴 최신화 단계의 줄은 확인하지 못한 것이다. 처음 할 일로 선 사업 줄은 어느 쪽으로도 세지 않고,
  // 방문자 줄은 볼 수 있는 계정인지 다시 알기 전이라 아직 서지 않는다
  assert.equal(tap(h, 'fine'), true);
  d = h.room().today;
  assert.deepEqual([d.fine.ok, d.fine.unsure, d.detail.groups.flatMap(g => g.rows).filter(x => x.state === 'unsure').map(x => x.key)], [5, 1, ['todo']]);
  b.box.visits = null;
  letGo(); // 돌아온 로그인이 시작해 둔 방문자 읽기가 이제 끝난다
  await settle(30);
  const before = b.calls.length;
  h.ran = runsDone(h);
  assert.equal(tap(h, 'sweep'), true, '같은 계정으로 돌아오면 다시 누를 수 있다');
  const e = await todayDone(h);
  assert.ok(b.calls.slice(before).includes('audit.run:all') && b.calls.slice(before).includes('visits.read'), '점검 단계부터 다시 돈다');
  assert.match(e.foot.line, /^마지막 점검 오늘 /);
  assert.deepEqual([e.fine.ok, e.fine.unsure], [7, 0]);
});

test('오늘: 자동 답장 비서가 써 둔 초안이 있으면 누르기 전에도 한 줄로 서고, 그 부서의 답장 화면에서 처리한 뒤 「오늘」로 오면 다시 읽어 줄이 빠진다', async t => {
  const b = sweepBridges();
  const box = { drafts: [{ id: 'x', status: 'pending', channel: 'mail' }] };
  const office = officeApi(() => board({ tasking: { tasks: [], used: ['auto-reply/ddev'] } }), {
    featureSnapshot: async (feature, deptId) => (feature === 'auto-reply' ? { ok: true, departmentId: deptId, drafts: structuredClone(box.drafts) } : { ok: true, departmentId: deptId }),
  });
  const h = await enter(t, { ...b.options, office }, { storage: greeted(), setTimeout: slowTimeout(t) });
  await settle(30);
  const row = () => rowsOf(h).find(x => x.id === 'check:todo') || null;
  assert.deepEqual([h.room().today.phase, row()?.title], ['idle', '답장 초안 1건 확인하고 보내기'], '누르기 전에도 보낼 답장이 묻히지 않는다');
  assert.equal(tap(h, 'sweep'), true);
  await todayDone(h);
  const countBefore = h.room().today.count;
  assert.equal(tap(h, 'row:check:todo'), true);
  assert.deepEqual(h.room().today.detail.acts.map(x => [x.id, x.label, x.go]), [['check:todo:open', '답장 초안 보기', true], ['check:todo:skip', '오늘은 넘기기', false]]);
  // 자세히(그 부서의 답장 화면)로 가서 처리한다
  assert.equal(tap(h, 'act:check:todo:open'), true);
  await settle(20);
  assert.deepEqual([h.room().prog, h.room().office.feature?.kind, h.room().place, h.room().subnav.back.label], ['office', 'auto-reply', { place: 'oneclick', room: 'office' }, '오늘']);
  box.drafts = [];
  // 「오늘」로 돌아오면 두 갈래의 판을 다시 읽어 할 일이 줄어든다
  assert.equal(h.face.handle('subnav', 'oneclick'), true);
  await until(() => !row(), '다시 읽어도 할 일이 줄지 않았습니다: ' + JSON.stringify(row()));
  assert.deepEqual([h.room().place, h.room().today.phase, h.room().today.count], [{ place: 'oneclick', room: null }, 'idle', countBefore - 1]);
});

test('오늘: 열리지 않는 곳은 이유 한 줄을 남기고, 다른 곳을 열면 그 줄을 지운다. 부서가 사라진 기능은 다른 부서로 대신 열지 않는다', async t => {
  const b = sweepBridges();
  const h = await enter(t, b.options);
  assert.equal(h.face.handle('today-run', { kind: 'room', key: 'nope' }), false);
  assert.equal(h.room().today.note, '지금은 그곳을 열 수 없습니다. 잠시 뒤 다시 눌러 주세요.');
  assert.equal(h.face.handle('today-run', { kind: 'office-feature', feature: 'contests', deptId: 'gone', strict: true }), false);
  assert.equal(h.room().today.note, '그 일을 맡던 부서를 찾지 못했습니다. AI 직원에서 부서를 확인해 주세요.');
  // 괜찮은 것의 「열기」도 같은 길이다. 열리면 이유 줄을 지운다
  assert.equal(tap(h, 'fine'), true);
  assert.equal(tap(h, 'open:pc'), true);
  await settle();
  assert.deepEqual([h.view.last().aside, h.room().place, h.room().today.note], ['pc', { place: 'oneclick', room: 'pc' }, '']);
  assert.equal(h.face.handle('escape'), true);
  await settle();
  assert.deepEqual([h.view.last().aside, h.room().place, h.room().today.sel], [null, { place: 'oneclick', room: null }, 'fine'], '돌아오면 고르던 자리 그대로다');
});

test('오늘: AI 직원 판이 답하지 않으면 스스로 다시 읽다 멈추고, 모으는 중에 머물지 않고 한 곳을 읽지 못했다고 말한다. 다시 읽기로 답을 받으면 그 말이 사라진다', async t => {
  let answer = null, asked = 0;
  const h = await enter(t, { office: officeApi(() => { asked++; return answer; }) }, { storage: greeted() });
  await settle(40);
  const stopped = asked;
  await settle(80);
  assert.equal(asked, stopped, '답이 없는 읽기를 끝없이 되풀이하지 않는다');
  const words = () => { const { head, foot } = h.room().today; return [/모으는 중/.test(head.l1 + head.l2), foot.failLine, fixed(h, 'reread')]; };
  assert.deepEqual(words(), [false, '한 곳을 읽지 못했습니다.', '다시 읽기']);
  answer = board();
  assert.equal(tap(h, 'reread'), true);
  await until(() => !h.room().today.foot.failLine, '다시 읽은 뒤에도 읽지 못했다고 합니다');
  assert.deepEqual(words(), [false, '', null]);
});

test('오늘에서 연 방의 돌아가기는 앞서 더 보기에서 연 자리가 남아 있어도 오늘이다', async t => {
  const h = await enter(t, { ...sweepBridges().options, office: officeApi(() => board()) }, { storage: greeted() });
  h.face.handle('place', 'more');
  await settle();
  assert.equal(h.face.handle('more', 'office'), true);
  await settle();
  assert.deepEqual([h.room().prog, h.room().subnav.back], ['office', { key: 'more', label: '사무실' }]);
  h.face.handle('place', 'oneclick');
  await settle();
  assert.equal(h.face.handle('prog', 'backup'), true);
  await settle();
  assert.deepEqual([h.room().prog, h.room().place, h.room().subnav.back], ['backup', { place: 'oneclick', room: 'backup' }, { key: 'oneclick', label: '오늘' }]);
});

test('더 보기: 줄은 다리가 있을 때만 서고, 새 알림 수는 알림 줄에 실리며, 알림함을 닫으면 초점이 그 줄로 온다(한 목록 4-3)', async t => {
  const plain = await enter(t);
  assert.deepEqual([plain.room().more.items.map(i => i.key), plain.room().more.count], [['inbox', 'settings'], 0]);
  plain.face.dispose();
  const rich = await enter(t, {
    solioBooks: { snapshot: async () => ({ ok: true }) }, solioCommunity: { readFeed: async () => ({ ok: true, posts: [] }) }, onOpenCalm: async () => ({ ok: true }), solioShortform: { snapshot: async () => ({ ok: true }) },
    rooms: { account: { request: async () => ({ ok: false }), identity: async () => ({ ok: false }) } },
  });
  assert.deepEqual(rich.room().more.items.map(i => [i.key, i.label]), [['shortform', '가게 숏폼'], ['inbox', '알림 모두 보기'], ['books', 'SYNK 서재'], ['community', '커뮤니티'], ['calm', 'SYNK Calm'], ['settings', '설정'], ['account', '내 계정']]);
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
  const m = h.room().more, inbox = m.items.find(i => i.key === 'inbox');
  assert.deepEqual([m.count, inbox.line, inbox.count], [1, '새 알림 1건', 1]);
  assert.equal(h.face.handle('more', 'inbox'), false, '더 보기가 서 있지 않으면 그 줄을 받지 않는다');
  assert.equal(h.face.handle('place', 'more'), true);
  await settle();
  assert.deepEqual([h.room().prog, h.room().place, h.view.last().focus], ['more', { place: 'more', room: null }, 'more']);
  assert.equal(h.face.handle('more', 'inbox'), true);
  await settle();
  assert.deepEqual([h.room().prog, h.room().inbox.open], ['more', true], '더 보기 위에 알림함이 선다');
  assert.equal(h.face.handle('more', 'settings'), false, '알림함이 덮은 줄은 받지 않는다');
  assert.equal(h.face.handle('escape'), true);
  await settle();
  assert.deepEqual([h.room().prog, h.room().inbox.open, h.view.last().focus], ['more', false, 'more-row:inbox']);
});

test('더 보기의 「모든 곳 찾기」는 더 보기가 서 있을 때만 찾기를 열고 자리를 옮기지 않는다', async t => {
  const b = sweepBridges();
  const h = await enter(t, b.options);
  assert.equal(h.face.handle('more', 'palette'), false, '오늘에서는 그 줄이 없다');
  h.face.handle('place', 'more');
  await settle();
  assert.equal(h.face.handle('more', 'palette'), true);
  assert.equal(h.view.log.at(-1), 'palette');
  assert.deepEqual([h.view.atPalette.room.prog, h.room().prog], ['more', 'more']);
});

test('Esc 차례: 펼침, 알림함, 곁방, 줄 메뉴 순으로 맨 위의 하나만 닫고, 닫을 것이 없는 자리에서는 받지 않는다', async t => {
  const b = sweepBridges();
  const h = await enter(t, b.options);
  // 알림함 위에 펼침: 펼침부터
  h.face.handle('place', 'more');
  await settle();
  h.face.handle('more', 'inbox');
  await settle();
  h.face.handle('open-switch');
  await settle();
  assert.deepEqual([h.view.last().fan.open, h.room().inbox.open], [true, true]);
  assert.equal(h.face.handle('escape'), true);
  assert.deepEqual([h.view.last().fan.open, h.room().inbox.open], [false, true], '펼침이 먼저 닫힌다');
  assert.equal(h.face.handle('escape'), true);
  assert.deepEqual([h.room().inbox.open, h.room().prog], [false, 'more'], '그다음 Esc가 알림함을 닫는다');
  assert.equal(h.face.handle('escape'), false, '더 보기는 머리의 탭이라 닫을 것이 없다');
  // 곁방(내 PC 진단)
  h.face.handle('place', 'oneclick');
  await settle();
  h.face.handle('today-run', { kind: 'aside', key: 'pc' });
  await settle();
  assert.equal(h.view.last().aside, 'pc');
  assert.equal(h.face.handle('escape'), true);
  await settle();
  assert.deepEqual([h.view.last().aside, h.room().place], [null, { place: 'oneclick', room: null }]);
  // 오늘의 줄 메뉴는 목록이 먼저 닫는다(화면이 Esc를 목록에 먼저 묻는다)
  const key = k => h.face.handle('today-list', { act: 'key', ...k });
  assert.equal(key({ key: 'menu', id: 'row:' + rowsOf(h)[0].id }), true);
  assert.equal(h.room().today.menu?.id, rowsOf(h)[0].id);
  assert.equal(key({ key: 'esc' }), true);
  assert.deepEqual([h.room().today.menu, key({ key: 'esc' })], [null, false]);
  assert.equal(h.face.handle('escape'), false, '오늘 한 장에서는 Esc로 닫을 것이 없다');
});

test('내 가게(판 2): 머리 탭은 내 가게 판을 열고, 판의 「더 손보기」에는 다리가 있으면 창 둘이 더 선다. 안쪽 방은 연 곳으로 돌아가는 단추가 서고, 옛 일감 열쇠는 오늘로 온다(한 목록 4-2, 4-4)', async t => {
  const plain = await enter(t);
  plain.face.handle('room-go', 'design');
  await settle();
  let r = plain.room();
  assert.deepEqual([r.prog, r.place, r.subnav, r.shop.more.rows.map(i => i.label)], ['shop', { place: 'setup', room: null }, null, ['브랜드 키트', '참고 디자인', '외부 도구 연결']]);
  plain.face.dispose();
  const h = await enter(t, { solioMotif: { snapshot: async () => ({ ok: true }) }, solioExport: { preview: async () => ({ ok: true }) }, solioShortform: { snapshot: async () => ({ ok: true }) } });
  h.face.handle('place', 'setup');
  await settle();
  assert.deepEqual(h.room().shop.more.rows.map(i => i.label), ['브랜드 키트', '참고 디자인', '외부 도구 연결', '내 모티프', '설정 내보내기'], '모티프와 내보내기 다리가 있으면 창 둘이 더 선다');
  // AI 심사도 내 가게 판에서 여는 방이다. 머리 탭으로 나갔다 오면 판에서 다시 시작한다
  assert.equal(h.face.handle('shop', 'review'), true);
  await settle();
  assert.deepEqual([h.room().prog, h.room().place, h.room().subnav], ['bizplan', { place: 'setup', room: 'bizplan' }, { back: { key: 'setup', label: '내 가게' }, here: 'AI 심사' }]);
  h.face.handle('place', 'oneclick');
  await settle();
  assert.deepEqual([h.room().prog, h.room().place, h.room().subnav], ['oneclick', { place: 'oneclick', room: null }, null]);
  h.face.handle('place', 'setup');
  await settle();
  assert.equal(h.room().prog, 'shop', '내 가게는 늘 판에서 시작한다');
  // 안쪽 방: 오늘에서 열면 오늘로, 더 보기에서 열면 더 보기로 돌아간다
  h.face.handle('place', 'oneclick');
  await settle();
  assert.equal(h.face.handle('room-go', 'subs'), true);
  await settle();
  assert.deepEqual([h.room().place, h.room().subnav.back, h.room().subnav.here], [{ place: 'oneclick', room: 'subs' }, { key: 'oneclick', label: '오늘' }, '구독과 정산']);
  assert.equal(h.face.handle('subnav', 'oneclick'), true);
  await settle();
  assert.equal(h.room().prog, 'oneclick');
  // 옛 일감 열쇠: 겹창을 열지 않고 오늘이다
  h.face.handle('place', 'setup');
  await settle();
  assert.equal(h.face.handle('room-go', 'todo'), true);
  await settle();
  assert.deepEqual([h.room().todo.open, h.room().prog, h.room().place], [false, 'oneclick', { place: 'oneclick', room: null }]);
});

test('펼침: 오늘, 내 가게, 더 보기 셋을 세우고 지금 자리를 표시한다. 안쪽 방에 있으면 그 방을 연 자리다', async t => {
  const h = await enter(t, { solioShortform: { snapshot: async () => ({ ok: true }) } });
  const fan = async () => { h.face.handle('open-switch'); await settle(); const rooms = h.view.last().fan.rooms; h.face.handle('close-switch'); await settle(); return rooms; };
  let rooms = await fan();
  assert.deepEqual(rooms.map(x => [x.key, x.go, x.label, x.current]), [['oneclick', 'oneclick', '오늘', true], ['more', 'more', '사무실', false], ['setup', 'setup', '내 가게', false]]);
  for (const [go, here] of [['design', 'setup'], ['bizplan', 'setup'], ['todo', 'oneclick'], ['subs', 'oneclick'], ['more', 'more']]) {
    assert.equal(h.face.handle('room-go', go), true, go);
    await settle();
    rooms = await fan();
    assert.deepEqual(rooms.filter(x => x.current).map(x => x.key), [here], go);
  }
});

test('옛 이름: 오늘, 펼침, 찾기, 머리 아래 줄, 더 보기의 보이는 글에 점검실, 디자인실, 커스텀, 사무실 원클릭, 일감 확인, 내 AI 세팅, 사업계획서 정본과 가운뎃점, 줄표가 없다(메뉴 정리 6절, 한 목록 4절)', async t => {
  const b = sweepBridges();
  const h = await enter(t, { ...b.options, solioMotif: { snapshot: async () => ({ ok: true }) }, solioExport: { preview: async () => ({ ok: true }) }, solioShortform: { snapshot: async () => ({ ok: true }) },
    solioBooks: { snapshot: async () => ({ ok: true }) }, onOpenCalm: async () => ({ ok: true }) });
  const OLD = /점검실|디자인실|커스텀|사무실 원클릭|일감 확인|내 AI 세팅|사업계획서 정본|[·—]/;
  const strings = v => (typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(strings) : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : []);
  const texts = [];
  const take = () => {
    const r = h.room(), d = r.today;
    texts.push(...strings([d.head, d.note, d.bands, d.fine, d.detail, d.run, d.foot, d.controls.map(c => c.label), r.places, r.more.items.map(i => [i.label, i.line]), r.status]));
    if (r.subnav) texts.push(r.subnav.here, r.subnav.back?.label || '');
    if (r.shop) texts.push(...strings([r.shop.head, r.shop.say, r.shop.nav, r.shop.more]));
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
  tap(h, 'fine');
  take();
  await todayDone(h);
  take();
  for (const go of ['design', 'bizplan', 'todo', 'subs', 'office', 'more']) { h.face.handle('room-go', go); await settle(); take(); }
  const bad = texts.filter(x => typeof x === 'string' && OLD.test(x));
  assert.deepEqual(bad, []);
  assert.ok(texts.length > 60, '읽은 글이 충분하다');
  // 옛 낱말로 찾으면 오늘이나 내 가게가 나온다
  h.face.handle('place', 'oneclick');
  await settle();
  for (const word of ['점검실', '원클릭', '사무실', '커스텀']) assert.ok(palette(h, word).some(i => i.run?.kind === 'nav' && i.run?.target === 'oneclick'), word);
  assert.ok(palette(h, '디자인실').some(i => i.run?.kind === 'nav' && i.run?.target === 'design'), '디자인실');
});

/* 가게 업무의 줄(ops:)과 처음 설정 줄 */
const opsRows = h => rowsOf(h).filter(r => r.id.startsWith('ops:') || r.id === 'setup:ops-folder').map(r => r.id);
const owed = id => ({ id, kind: 'balance', title: `${id} 잔금 안내`, detail: '잔금 15만 원', draft: '잔금 안내 초안' });
test('가게 업무는 다리가 있는 회원의 오늘에만 줄로 서며 앞 계정의 늦은 응답은 버린다', async t => {
  const old = await enter(t, {}, { storage: greeted() });
  assert.deepEqual(opsRows(old), []);
  let resolve, reads = 0;
  const first = new Promise(done => { resolve = done; });
  const api = { snapshot: async () => (++reads === 1 ? first : { ok: true, data: { source: '새 계정', cards: [owed('b1')] } }) };
  const h = await enter(t, { productBridges: { solioOps: api } }, { storage: greeted() });
  assert.deepEqual([reads, opsRows(h)], [1, []]);
  h.face.setState(signedIn(OTHER, 2));
  await settle(28);
  assert.deepEqual(opsRows(h), ['ops:b1']);
  resolve({ ok: true, data: { source: '이전 계정', cards: [owed('b8'), owed('b9')] } });
  await settle(18);
  assert.deepEqual([opsRows(h), reads], [['ops:b1'], 2]);
});

test('가게 업무를 읽지 못하면 상태줄이 한 곳을 읽지 못했다고 말하고, 「다시 읽기」로 읽으면 줄이 선다', async t => {
  let reads = 0;
  const api = { snapshot: async () => (++reads === 1 ? { ok: false } : { ok: true, data: { source: '자료', cards: [owed('b1')] } }) };
  const h = await enter(t, { productBridges: { solioOps: api } }, { storage: greeted() });
  assert.deepEqual([h.room().today.foot.failLine, opsRows(h), fixed(h, 'reread')], ['한 곳을 읽지 못했습니다.', [], '다시 읽기']);
  assert.equal(tap(h, 'reread'), true);
  await until(() => opsRows(h).includes('ops:b1'), '다시 읽어도 줄이 서지 않았습니다.');
  assert.deepEqual([reads, h.room().today.foot.failLine, fixed(h, 'reread')], [2, '', null]);
});

test('업무 폴더 줄의 「새 폴더 만들기」는 본체가 알려 준 다음 일을 알림으로 말한다(Fable 화면 검수 F3)', async t => {
  const NEXT = '사업자료.xlsx를 만들었습니다. 필요한 시트에 입력하고 저장한 뒤 다시 읽어 주세요.';
  const runs = [];
  const api = {
    snapshot: async () => ({ ok: true, data: { source: '', revision: 'r1', cards: [] } }),
    run: async input => { runs.push(input.action); return { ok: true, data: { source: '사업 자료', revision: 'r2', cards: [], message: input.action === 'setup' ? NEXT : '업무 폴더를 연결했습니다.' } }; },
  };
  const h = await enter(t, { productBridges: { solioOps: api } }, { storage: greeted() });
  await until(() => rowsOf(h).some(r => r.id === 'setup:ops-folder'), '업무 폴더 줄이 서지 않았습니다.');
  assert.equal(tap(h, 'row:setup:ops-folder'), true);
  assert.equal(tap(h, 'act:setup:ops-folder:create'), true);
  await until(() => runs.length > 0, '본체에 새 폴더를 부르지 않았습니다.');
  await settle(20);
  // 이 시험 틀은 타이머를 바로 돌려 알림이 곧 사라진다. 지나간 장면에서 찾는다
  assert.ok(h.view.scenes.some(x => x.room?.today?.toast?.text === NEXT), '새 폴더의 다음 일을 알림으로 말한다');
  assert.deepEqual([runs, rowsOf(h).some(r => r.id === 'setup:ops-folder')], [['setup'], false]);
});

test('업무 폴더를 잇지 못하면 본체가 말한 까닭을 그 자리에 보이고, 빈 폴더면 「새 폴더 만들기」를 일러 준다', async t => {
  const WHY = '폴더 안의 파일이 너무 많습니다.', answers = [{ ok: false, code: 'EMPTY', message: '사용할 자료가 없습니다.' }, { ok: false, code: 'LIMIT', message: WHY }, { ok: false, code: 'CANCELLED', message: '취소했습니다.' }, null];
  const api = { snapshot: async () => ({ ok: true, data: { source: '', revision: 'r1', cards: [] } }), run: async () => answers.shift() };
  const h = await enter(t, { productBridges: { solioOps: api } }, { storage: greeted() });
  await until(() => rowsOf(h).some(r => r.id === 'setup:ops-folder'), '업무 폴더 줄이 서지 않았습니다.');
  tap(h, 'row:setup:ops-folder');
  const said = [];
  while (answers.length) { assert.equal(tap(h, 'act:setup:ops-folder:connect'), true); await settle(20); const d = h.room().today.detail; said.push([d.fail === true, d.note || '']); }
  assert.deepEqual(said, [
    [true, '읽을 자료가 없는 폴더입니다. 「새 폴더 만들기」를 누르면 바로 적을 수 있는 양식을 만들어 드립니다.'], [true, WHY], [false, ''], [true, '적지 못했습니다. 가게 업무를 열어 확인해 주세요.'],
  ]);
  assert.ok(h.room().today.detail.acts.some(a => a.label === '새 폴더 만들기'), '일러 준 단추가 그 줄에 있다');
});

/* 가게 업무(2026-12-22, solio-work-room.mjs). 오늘의 줄, 내 가게, 찾기가 같은 방을 열고 연 자리로 돌아간다. 방 안의 일은 solio-work-room.test.mjs가 본다 */
const dayRow = (name, open, title) => ({ id: `day-${name}-20261222`, kind: 'lead', title, detail: '한 줄 설명\n도시락 20개  12월 24일', label: '주문 보기', open });
const QUIET = 'ops:day-quiet-20261222';
const workBridge = (seed = {}) => {
  const x = { reads: 0, answer: null, data: { revision: 'r1', source: '자료', orders: 2, recipes: [], cards: [dayRow('quiet', { tab: 'orders', id: 'o7' }, '답이 없는 견적 다시 연락하기'), owed('b1')], ...seed } };
  x.api = { snapshot: async () => { x.reads += 1; return x.answer || { ok: true, data: x.data }; }, run: async () => ({ ok: true, data: x.data }) };
  return x;
};
const at = h => [h.room().prog, h.room().subnav?.back.key ?? null, h.room().subnav?.here ?? null];

/* 앱을 켜 둔 하루. go(날, 시, 분, 초)는 그때까지 시계를 옮기고 [가게를 읽은 횟수, 서 있는 줄]을 준다 */
async function daylong(t, x) {
  const clock = { at: new Date(2026, 11, 22, 9).getTime() }, beats = new Set();
  // 저절로 도는 점검도 끝나면 다시 읽는다. 여기서는 꺼 두고 시계만 본다
  const off = { [TODAY_SCHEDULE_KEY + ACCOUNT]: JSON.stringify({ v: 2, on: false, time: '09:00', picked: true, since: clock.at - 3 * D }) };
  const h = await enter(t, { productBridges: { solioOps: x.api } }, { storage: greeted(off), now: () => clock.at, setInterval: fn => { beats.add(fn); return fn; }, clearInterval: fn => { beats.delete(fn); } });
  assert.ok(beats.size > 0);
  return { h, go: async (day, hour, min = 0, sec = 0) => { clock.at = new Date(2026, 11, day, hour, min, sec).getTime(); for (const f of [...beats]) f(); await settle(18); return [x.reads, opsRows(h).length]; } };
}
test('처음에 가게의 줄을 읽지 못했으면 다음 반나절에 저절로 다시 읽는다. 그때도 읽지 못하면 1분마다 다시 읽는다', async t => {
  const x = workBridge();
  x.answer = { ok: false };
  const { h, go } = await daylong(t, x);
  assert.deepEqual([x.reads, opsRows(h).length, await go(22, 9, 5), await go(22, 11, 59)], [1, 0, [1, 0], [1, 0]], '그 반나절에는 다시 누르실 때까지 기다린다');
  assert.deepEqual([await go(22, 12), await go(22, 12, 0, 30)], [[2, 0], [2, 0]]);
  x.answer = null;
  assert.deepEqual([await go(22, 12, 1), await go(22, 12, 2), await go(22, 23, 59)], [[3, 2], [3, 2], [3, 2]]);
});
test('앱을 켜 둔 채 낮 12시나 날이 바뀌는 때를 지나면 가게의 줄을 저절로 한 번 다시 읽는다. 읽지 못하면 서 있던 줄을 그대로 두고 1분 뒤에 다시 읽는다', async t => {
  const x = workBridge(), { h, go } = await daylong(t, x);
  assert.deepEqual([x.reads, opsRows(h).length], [1, 2]);
  assert.deepEqual([await go(22, 10), await go(22, 11, 59)], [[1, 2], [1, 2]]);
  x.data = { ...x.data, revision: 'r2', cards: [owed('b1')] };
  assert.deepEqual([await go(22, 12), await go(22, 12, 1), await go(22, 23, 59)], [[2, 1], [2, 1], [2, 1]], '낮에 선 줄이 그 자리에서 바뀌고, 저녁까지 다시 읽지 않는다');
  x.answer = { ok: false };
  assert.deepEqual([await go(23, 0), await go(23, 0, 0, 30), h.room().today.foot.failLine], [[3, 1], [3, 1], ''], '읽지 못해도 서 있던 줄은 그대로다');
  x.answer = { get ok() { throw new Error('끊김'); } };
  assert.deepEqual(await go(23, 0, 1), [4, 1]);
  x.answer = null;
  assert.deepEqual([await go(23, 0, 2), await go(23, 0, 3), await go(23, 11)], [[5, 1], [5, 1], [5, 1]]);
});
test('저절로 다시 읽을 때 업무 폴더가 잠시 끊겨 주문이 빠진 답이면 서 있던 줄을 지키고 1분 뒤에 다시 읽는다. 로그인이 풀렸거나 계정이 바뀌었다는 답이면 거둔다', async t => {
  const x = workBridge(), full = x.data;
  full.cards[1].choices = [{ id: 'sent', label: '직접 연락했어요' }];
  const { h, go } = await daylong(t, x);
  x.data = { ...full, revision: 'r2', orders: null, cards: [] };
  assert.deepEqual([await go(22, 12), await go(22, 12, 0, 30), await go(22, 12, 1)], [[2, 2], [2, 2], [3, 2]]);
  // 그사이 서 있던 줄을 누르셔서 지금 자료로 바뀌어도, 폴더가 돌아올 때까지 다시 읽는 것은 멈추지 않는다
  x.api.run = async () => ({ ok: false, code: 'STALE', message: '자료가 바뀌었습니다.' });
  tap(h, 'row:ops:b1'); assert.equal(tap(h, 'act:ops:b1:ch0'), true); await settle();
  assert.deepEqual([x.reads, opsRows(h).length], [4, 0]);
  x.data = full;
  assert.deepEqual([await go(22, 12, 2), await go(22, 12, 3)], [[5, 2], [5, 2]]);
  x.data = { ...full, revision: 'r3', orders: 0, cards: [] };
  assert.deepEqual([await go(23, 0), await go(23, 0, 1)], [[6, 0], [6, 0]], '주문이 정말 없는 것은 그대로 받는다');
  let day = 24, reads = 6;
  for (const code of ['SIGN_IN_REQUIRED', 'AUTH_CHANGED']) {
    x.data = full; x.answer = null;
    assert.deepEqual(await go(day, 0), [++reads, 2]);
    x.answer = { ok: false, code };
    assert.deepEqual(await go(day, 12), [++reads, 0], code);
    x.answer = null;
    assert.deepEqual(await go(day, 12, 1), [++reads, 2], '다시 로그인되면 1분 뒤에 읽는다');
    day += 1;
  }
  assert.equal(h.room().today.foot.failLine, '');
});
test('답장이 막 나가 자료의 판만 바뀌었으면 누르신 일을 한 번에 끝낸다. 메일을 먼저 읽어 두는 동의는 보신 판 그대로일 때만 켠다', async t => {
  const x = workBridge(), runs = [];
  x.data.mail = { reading: false, on: false };
  x.data.cards[1].choices = [{ id: 'sent', label: '직접 연락했어요' }];
  x.data.cards.push({ id: 'order-watch', kind: 'work', title: '메일 문의 먼저 읽어 두기', choices: [{ id: 'on', label: '켜 두기' }] });
  x.api.run = async input => {
    runs.push([input.id, input.revision]);
    if (input.revision !== x.data.revision) return { ok: false, code: 'STALE', message: '자료가 바뀌었습니다.' };
    x.data = { ...x.data, revision: x.data.revision + '+', cards: x.data.cards.filter(c => c.id !== input.id) };
    return { ok: true, data: x.data };
  };
  const { h } = await daylong(t, x);
  x.data = { ...x.data, revision: 'r2' };
  tap(h, 'row:ops:b1'); assert.equal(tap(h, 'act:ops:b1:ch0'), true); await settle();
  assert.deepEqual([runs, opsRows(h)], [[['b1', 'r1'], ['b1', 'r2']], ['ops:day-quiet-20261222']]);
  runs.length = 0; x.data = { ...x.data, revision: 'r3' };
  tap(h, 'row:setup:mail'); assert.equal(tap(h, 'act:setup:mail:on'), true); await settle();
  assert.deepEqual(runs, [['order-watch', 'r2+']], '메일함이 달라졌을 수 있어 다시 보고 누르시게 한다');
});
test('켤 때부터 업무 폴더가 끊겨 있었으면, 낮 12시에 저절로 읽은 뒤로 이어질 때까지 1분마다 다시 읽는다', async t => {
  const full = workBridge().data, x = workBridge({ orders: null, cards: [] }), { h, go } = await daylong(t, x);
  assert.deepEqual([x.reads, opsRows(h).length, await go(22, 11, 59)], [1, 0, [1, 0]]);
  assert.deepEqual([await go(22, 12), await go(22, 12, 0, 30), await go(22, 12, 1)], [[2, 0], [2, 0], [3, 0]]);
  x.data = full;
  assert.deepEqual([await go(22, 12, 2), await go(22, 12, 3), await go(22, 23, 59)], [[4, 2], [4, 2], [4, 2]]);
});

test('가게 업무: 오늘의 줄은 그 탭의 그 주문을 골라 열고 「‹ 오늘」로 돌아오며, 같은 줄을 다시 눌러도 새 부탁으로 간다', async t => {
  const x = workBridge();
  const h = await enter(t, { productBridges: { solioOps: x.api } }, { storage: greeted() });
  assert.deepEqual([h.room().work, h.room().workOn], [null, true]);
  tap(h, 'row:' + QUIET);
  assert.equal(tap(h, `act:${QUIET}:panel`), true);
  await settle();
  assert.deepEqual(at(h), ['work', 'oneclick', '가게 업무']);
  const first = h.room().work.target;
  assert.deepEqual([first.tab, first.id, h.view.last().focus, h.room().work.data.revision], ['orders', 'o7', 'work', 'r1']);
  h.face.handle('subnav', 'oneclick');
  await settle();
  assert.deepEqual([h.room().prog, h.room().work, h.room().today.sel], ['oneclick', null, QUIET], '누른 줄이 그대로 골라져 있다');
  tap(h, `act:${QUIET}:panel`);
  await settle();
  assert.ok(h.room().work.target.seq > first.seq, '방은 같은 번호의 부탁을 한 번만 받는다');
  // 주문이 아닌 점검 결과는 자료 탭의 그 결과로 간다
  h.face.handle('subnav', 'oneclick');
  await settle();
  tap(h, 'row:ops:b1');
  assert.equal(tap(h, 'act:ops:b1:panel'), true);
  await settle();
  assert.deepEqual([h.room().work.target.tab, h.room().work.target.id], ['data', 'card:b1']);
});

test('메일 답장을 고쳐 적자마자 창이 닫히면 0.9초를 기다리지 않고 본체에 남긴다', async t => {
  const x = workBridge(), sent = [], mark = 'a'.repeat(24), text = '45,000원입니다. 초도 챙겨 드릴게요.';
  x.data.cards = [{ id: 'inbox-1', kind: 'lead', title: '메일 문의', reply: { mark, title: '문의', kind: 'offer', state: 'ready', to: { address: 'guest1@example.com', name: '김서연' }, from: 'shop@example.com', provider: 'naver', said: '딸기 케이크 1호 한 개 얼마예요?', at: NOW - 36e5, files: 0,
    text: '45,000원입니다.', edited: false, late: false, quote: null, first: false, why: [], open: [], need: '', item: '', can: 'send', where: '네이버 메일', reason: null } }];
  x.api.run = async input => { sent.push(input); return { ok: true, data: x.data }; };
  const h = await enter(t, { productBridges: { solioOps: x.api } }, { storage: greeted(), setTimeout: () => 0 });
  assert.equal(h.face.handle('today-list', { act: 'field', key: 'reply:text:ops:inbox-1', value: text }), true);
  await settle();
  assert.deepEqual(sent, [], '아직 저장할 때가 아니다');
  assert.equal(h.face.handle('pagehide'), true);
  await settle();
  assert.deepEqual(sent.map(i => [i.action, i.op, i.mark, i.text]), [['reply', 'draft', mark, text]]);
});

test('가게 업무: 내 가게의 「새 견적」과 「열기」는 「‹ 내 가게」로 돌아오고, 초점은 누른 단추로 간다', async t => {
  const x = workBridge();
  const h = await enter(t, { productBridges: { solioOps: x.api } }, { storage: greeted() });
  h.face.handle('place', 'setup');
  await settle();
  const order = h.room().shop.secs.find(s => s.key === 'order');
  assert.deepEqual([order.title, order.rows[0].text, order.also.arg, order.act.arg], ['가게 업무', '2건', 'work:new', 'work']);
  assert.equal(h.face.handle('shop', 'work:new'), true);
  await settle();
  assert.deepEqual([at(h), h.room().work.target.tab, h.room().work.target.id], [['work', 'setup', '가게 업무'], 'orders', 'new']);
  h.face.handle('subnav', 'setup');
  await settle();
  assert.deepEqual([h.room().prog, h.view.last().focus], ['shop', 'shop-arg:work:new']);
  assert.equal(h.face.handle('shop', 'work'), true);
  await settle();
  h.face.handle('subnav', 'setup');
  await settle();
  assert.deepEqual([h.room().prog, h.view.last().focus], ['shop', 'shop-arg:work']);
});

test('내 가게의 「가게 돈」에서 받을 돈은 그 주문을, 예상 잔액은 돈 탭을 바로 열고, 돌아오면 누른 단추로 간다', async t => {
  const x = workBridge({ asOf: '2026-12-21', money: { owed: { count: 1, sum: 30000, blank: 0, id: 'o7' }, cash: null, orders: 2 } });
  // 매출 관리의 판도 내 가게에 들어올 때 함께 읽는다
  let reads = 0, down = false;
  const billingAssistant = { snapshot: async () => ({ ok: true, totals: [], alerts: [], subscriptions: [] }),
    revenue: async () => (reads++, down) ? { ok: false, code: 'UNAVAILABLE', message: '장부를 열지 못했습니다.' } : ({ ok: true, today: '2026-12-21', broken: false, due: [{ ref: 'A1', currency: 'KRW', amount: '450000', due: '2026-12-20', late: true, days: 1, deal: null }], dueMore: 0, receipts: null, ahead: null, close: null, vat: null }) };
  const h = await enter(t, { productBridges: { solioOps: x.api }, billingAssistant }, { storage: greeted() });
  h.face.handle('place', 'setup');
  await settle();
  const money = await until(() => { const s = h.room().shop?.secs.find(c => c.key === 'money'); return s?.rows[0]?.text.includes('매출 관리') ? s : null; }, '두 곳의 받을 돈이 함께 서지 않는다');
  assert.deepEqual(money.rows.map(r => [r.text, r.go?.arg]), [['주문 1건 30,000원, 매출 관리 1건 450,000원', 'work:owed'], ['지금 통장 잔액을 적으면 모자라는 날을 미리 알려 드립니다.', 'work:cash']]);
  for (const [arg, tab, id] of [['work:owed', 'orders', 'o7'], ['work:cash', 'money', 'cash']]) {
    assert.equal(h.face.handle('shop', arg), true);
    await settle();
    assert.deepEqual([at(h), h.room().work.target.tab, h.room().work.target.id], [['work', 'setup', '가게 업무'], tab, id]);
    h.face.handle('subnav', 'setup');
    await settle();
    assert.deepEqual([h.room().prog, h.view.last().focus], ['shop', 'shop-arg:' + arg]);
  }
  // 돌아올 때마다 주문과 함께 다시 읽는다
  const was = reads;
  h.face.handle('shop', 'work:owed'); await settle();
  h.face.handle('subnav', 'setup'); await settle();
  assert.ok(reads > was, '매출 관리도 다시 읽는다');
  // 장부를 열지 못한 앱에서는 받을 돈이 없다고도, 주문 쪽만 있다고도 하지 않는다
  down = true;
  const lost = await enter(t, { productBridges: { solioOps: x.api }, billingAssistant }, { storage: greeted() });
  lost.face.handle('place', 'setup');
  await settle();
  const said = await until(() => { const s = lost.room().shop?.secs.find(c => c.key === 'money'); return /읽지 못/.test(s?.rows[0]?.text) ? s.rows[0].text : null; }, '읽지 못했다고 말하지 않는다');
  assert.equal(said, '주문 1건 30,000원. 매출 관리는 읽지 못했습니다.');
});

test('가게 업무: 찾기에서 바로 열고, 다리가 없으면 줄도 구역도 서지 않고 열리지 않는다', async t => {
  const x = workBridge();
  const h = await enter(t, { productBridges: { solioOps: x.api } }, { storage: greeted() });
  const run = palette(h, '새 견적').find(i => i.id === 'work:new')?.run;
  assert.equal(h.face.handle('oneclick-run', run), true);
  await settle();
  assert.deepEqual([at(h), h.room().work.target.id], [['work', 'oneclick', '가게 업무'], 'new']);
  assert.equal(palette(h, '가게 업무').find(i => i.id === 'sub:work').hint, '지금 여기');
  const none = await enter(t, {}, { storage: greeted() });
  assert.deepEqual([none.room().workOn, palette(none, '가게 업무').some(i => i.id === 'sub:work')], [false, false]);
  assert.notEqual(none.face.handle('oneclick-run', { kind: 'work', target: { tab: 'orders', id: 'new' } }), true);
  assert.equal(none.room().prog, 'oneclick');
  none.face.handle('place', 'setup');
  await settle();
  assert.equal(none.room().shop.secs.some(s => s.key === 'order'), false);
});

test('가게 업무: 방이 새로 읽은 판은 다시 읽지 않고 오늘 목록에 바로 비치고, 방이 스스로 비우면 연 자리로 나가 새로 읽는다', async t => {
  const x = workBridge();
  const h = await enter(t, { productBridges: { solioOps: x.api } }, { storage: greeted() });
  tap(h, 'row:' + QUIET);
  tap(h, `act:${QUIET}:panel`);
  await settle();
  const reads = x.reads;
  const fresh = { act: 'data', data: { ...x.data, revision: 'r2', orders: 1, cards: [owed('b1')] } };
  assert.equal(h.face.handle('work', { ...fresh, account: '앞 계정' }), false, '앞 계정의 늦은 답은 받지 않는다');
  assert.equal(h.face.handle('work', { ...fresh, account: h.room().account }), true);
  h.face.handle('subnav', 'oneclick');
  await settle();
  assert.deepEqual([opsRows(h), x.reads], [['ops:b1'], reads], '방에서 끝낸 줄이 빠지고, 본체를 다시 부르지 않는다');
  // 로그인이 바뀐 것을 방이 먼저 알았을 때
  h.face.handle('place', 'setup');
  await settle();
  h.face.handle('shop', 'work');
  await settle();
  x.data = { ...x.data, revision: 'r9', cards: [owed('b9')] };
  assert.equal(h.face.handle('work', { act: 'gone' }), true);
  assert.equal(h.room().prog, 'shop');
  await until(() => x.reads > reads, '새로 읽지 않았습니다.');
  await settle();
  h.face.handle('place', 'oneclick');
  await settle();
  assert.deepEqual(opsRows(h), ['ops:b9'], '앞 판의 줄이 남지 않는다');
});

test('가게 업무: 로그인이 바뀌면 앞 계정이 열려던 주문과 판을 버린다', async t => {
  const x = workBridge();
  const h = await enter(t, { productBridges: { solioOps: x.api } }, { storage: greeted() });
  tap(h, 'row:' + QUIET);
  tap(h, `act:${QUIET}:panel`);
  await settle();
  x.data = { revision: 'n1', source: '새 가게', orders: 0, recipes: [], cards: [] };
  h.face.setState(signedIn(OTHER, 2));
  await settle(28);
  assert.equal(h.room().work, null, '방에서 나온다');
  assert.equal(h.face.handle('oneclick-run', { kind: 'room', key: 'work' }), true);
  await settle();
  assert.deepEqual([h.room().work.target, h.room().work.data.revision], [null, 'n1']);
});

test('매출 관리: 내 가게와 찾기, 오늘의 돈 줄 어디에서 열어도 방을 옮기지 않고 그 자리에서 열린다', async t => {
  let ready = true, fixed = false;
  const billingAssistant = { snapshot: async () => ({ ok: true, totals: [], alerts: [], subscriptions: [] }),
    revenue: async action => (action === 'today' ? { ok: true, today: '2026-12-23', broken: false, due: [], dueMore: 0, receipts: null, ahead: null, close: null, vat: null, unread: fixed ? [] : ['입금.csv 2행 금액을 확인해 주세요.'], unreadCount: fixed ? 0 : 1 } : { ok: true }) };
  const h = await enter(t, { billingAssistant }, { storage: greeted() });
  h.view.openRevenue = () => { if (!ready) return false; h.view.log.push('revenue'); return true; };
  assert.equal(h.room().revenueOn, true);
  const row = await until(() => rowsOf(h).find(r => /money-files/.test(r.id)), '돈 줄이 서지 않는다');
  tap(h, 'row:' + row.id);
  await settle();
  const open = h.room().today.controls.find(c => c.id?.startsWith(`act:${row.id}:`));
  assert.ok(open, JSON.stringify(h.room().today.controls.map(c => c.id)));
  tap(h, open.id);
  await settle();
  assert.deepEqual([h.view.log.filter(x => x === 'revenue').length, h.room().prog], [1, 'oneclick']);
  // 창에서 고치고 닫으면 방을 옮기지 않아도 그 줄이 바로 빠진다
  fixed = true;
  assert.equal(h.face.handle('revenue-closed'), true);
  await until(() => !rowsOf(h).some(r => /money-files/.test(r.id)), '창에서 고친 줄이 그대로 남아 있다');
  h.face.handle('place', 'setup');
  await settle();
  assert.equal(h.room().shop.secs.find(s => s.key === 'money').act.arg, 'revenue');
  assert.deepEqual([h.face.handle('shop', 'revenue'), h.face.handle('oneclick-run', { kind: 'revenue' }), h.room().prog], [true, true, 'shop']);
  assert.equal(h.view.log.filter(x => x === 'revenue').length, 3);
  ready = false;
  assert.deepEqual([h.face.handle('shop', 'revenue'), h.face.handle('oneclick-run', { kind: 'revenue' })], [false, false]);
  const none = await enter(t, {}, { storage: greeted() });
  none.face.handle('place', 'setup');
  await settle();
  assert.deepEqual([none.room().revenueOn, none.room().shop.secs.some(s => s.key === 'money')], [false, false]);
});

test('견적 비서: 내 가게의 「메일로 온 문의」와 가게 업무 방에서 열고, 방은 열렸는지를 답으로 받는다', async t => {
  const x = workBridge();
  let ok = true, opened = 0;
  const h = await enter(t, { productBridges: { solioOps: x.api }, onOpenEstimate: async () => { opened += 1; return { ok }; } }, { storage: greeted() });
  h.face.handle('place', 'setup');
  await settle();
  assert.equal(h.room().shop.secs.find(s => s.key === 'order').rows.find(r => r.k === 'mail').go.arg, 'estimate');
  assert.equal(h.face.handle('shop', 'estimate'), true);
  await settle();
  assert.deepEqual([opened, h.room().prog], [1, 'shop']);
  assert.equal(await h.face.handle('work', { act: 'estimate' }), true);
  ok = false;
  assert.equal(await h.face.handle('work', { act: 'estimate' }), false);
  assert.equal(opened, 3);
  const none = await enter(t, { productBridges: { solioOps: workBridge().api } }, { storage: greeted() });
  assert.equal(await none.face.handle('work', { act: 'estimate' }), false);
  assert.equal(none.face.handle('shop', 'estimate'), false);
});

/* 장부(2026-12-19, solio-tax-ctl.mjs)와 가게 업무는 나란한 두 방이다. 어느 쪽을 먼저 열었든 처음 연 자리로 돌아간다 */
const taxBridge = () => ({ snapshot: async () => taxSnap(), act: async () => ({ ok: true, snap: taxSnap() }), onChanged: () => () => {},
  ledger: async () => ({ ok: true, year: '2026', years: ['2026'], today: '2026-12-19', wageRate: 3, kind: 'normal', months: [], asks: {}, rows: [] }) });
test('장부와 가게 업무를 오가도 처음 연 자리로 돌아간다', async t => {
  const h = await enter(t, { productBridges: { solioOps: workBridge().api }, solioTax: taxBridge() }, { storage: greeted() });
  await until(() => h.room().ledgerOn, '장부가 서지 않았습니다.');
  const open = key => h.face.handle('oneclick-run', palette(h, key === 'work' ? '가게 업무' : '장부').find(i => i.id === 'sub:' + key).run);
  assert.equal(open('ledger'), true); await settle();
  assert.deepEqual([at(h), !!h.room().ledger, h.room().work], [['ledger', 'oneclick', '장부'], true, null]);
  assert.equal(open('work'), true); await settle();
  assert.deepEqual([at(h), h.room().ledger, !!h.room().work], [['work', 'oneclick', '가게 업무'], null, true]);
  h.face.handle('subnav', 'oneclick'); await settle();
  h.face.handle('place', 'setup'); await settle();
  assert.equal(h.face.handle('shop', 'work'), true); await settle();
  assert.equal(open('ledger'), true); await settle();
  assert.deepEqual(at(h), ['ledger', 'setup', '장부'], '내 가게에서 연 가게 업무를 거쳐도 내 가게로 돌아간다');
  assert.equal(open('work'), true); await settle();
  assert.deepEqual(at(h), ['work', 'setup', '가게 업무']);
  h.face.handle('subnav', 'setup'); await settle();
  assert.equal(h.room().prog, 'shop');
});
test('내 가게의 「가게 돈」은 장부를 열고 돌아오면 그 단추로 초점이 간다', async t => {
  const h = await enter(t, { solioTax: taxBridge() }, { storage: greeted() });
  await until(() => h.room().ledgerOn, '장부가 서지 않았습니다.');
  h.face.handle('place', 'setup'); await settle();
  const keys = h.room().shop.secs.map(s => s.key), money = h.room().shop.secs.find(s => s.key === 'money');
  assert.deepEqual([keys.indexOf('biz') - keys.indexOf('money'), money.act.arg], [1, 'room:ledger']);
  assert.equal(h.face.handle('shop', 'room:ledger'), true); await settle();
  assert.deepEqual(at(h), ['ledger', 'setup', '장부']);
  h.face.handle('subnav', 'setup'); await settle();
  assert.deepEqual([h.room().prog, h.view.last().focus], ['shop', 'shop-arg:room:ledger']);
});
