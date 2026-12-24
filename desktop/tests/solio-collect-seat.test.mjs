// 솔리오가 사업계획서 정본으로 모은 자리(solio)의 화면 길(docs/SHIFT/솔리오_메뉴정리_2단계_구현설계_20261214.md 3-8절, 7절 「가상 자리 화면」).
// 부서가 0개인 계정에서도 오늘의 사업 줄이 솔리오 자리의 판을 세는지, 그 줄과 할 일 카드와 알림함 줄이 정본 방의 「모은 자료」를 열고 실제 부서를 열지 않는지,
// AI 직원 방과 곁줄과 할 일에 솔리오 자리의 업무가 서지 않는지, 사람이 누른 점검만 「한 번 더 모으기」를 부르는지 본다.
// 화면은 기록용 가짜 화면이고 자료는 모두 합성이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createOrbFaceController } from '../renderer/orb-face.mjs';
import { officeState } from '../renderer/office-model.mjs';
import { inboxFacts, inboxRows, inboxMemoRead } from '../renderer/solio-inbox.mjs';
import { officeDone } from '../renderer/solio-finished.mjs';
import { solioTaskItem } from '../renderer/solio-queue.mjs';
import { officeResearch } from '../renderer/solio-oneclick-hub.mjs';
import { FIRSTRUN_KEY } from '../renderer/solio-firstrun.mjs';
import { TODAY_SCHEDULE_KEY } from '../renderer/solio-today-schedule.mjs';

const ACCOUNT = '40000000-0000-4000-8000-000000000064';
const NOW = Date.now();
const D = 864e5, GB = 1024 ** 3;
const tick = () => new Promise(resolve => setImmediate(resolve));
const pause = () => new Promise(resolve => setTimeout(resolve, 2));
async function settle(n = 12) { for (let i = 0; i < n; i++) { await tick(); if (i % 3 === 2) await pause(); } }
async function until(check, what, tries = 600) { for (let i = 0; i < tries; i++) { const got = check(); if (got) return got; await tick(); await pause(); } assert.fail(what); }
/* 마감일은 서울 날짜로 적는다. 모델이 서울 날짜로 남은 날을 세므로, 시험이 도는 곳의 시간대와 상관없이 같은 날이 나온다 */
const ymd = t => new Date(t + 9 * 3600e3).toISOString().slice(0, 10);

function fakeView() {
  const view = {
    root: { dataset: {} }, scenes: [], log: [],
    render(scene) { view.scenes.push(scene); },
    intro: () => Promise.resolve(), hurryIntro() {}, move: () => Promise.resolve(), dive: () => Promise.resolve(), arrive: () => Promise.resolve(),
    getInviteValue: () => '', setInviteValue() {}, isHidden: () => false, prefersReducedMotion: () => true, emitState() {}, dispose() {},
    openPalette() { return true; }, toggleTheme() { return true; }, openCommunity() { return true; }, closeCommunity() { return false; }, communityOpen: () => false,
    openMotif() { return true; }, closeMotif() {}, openExport() { return true; }, closeExport() {}, openBooks() { return true; }, closeBooks() {}, closeFeedback() {},
    last: () => view.scenes.at(-1),
  };
  return view;
}
function memoryStorage(seed = {}) { const m = new Map(Object.entries(seed)); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; }

/* 솔리오 자리에 모은 판(엔진 판 그대로). 공모전 둘은 마감 사흘 앞, 오픈소스 하나는 안 봤고, 경쟁사 값 하나가 바뀌었다.
   공모전의 회차와 공고 번호는 본체가 짓는 꼴과 같다(원문 열기는 이 꼴의 번호만 다리를 건넌다) */
const RC = '20261215T010000Z-00000000-0000-4000-8000-0000000000c1', PID = i => 'aaaaaaaaaaaaaaa' + i;
const contestsSnap = deptId => ({ ok: true, departmentId: deptId, unseen: true, sourcesReady: true, list: { effective: { work: '도자기 구독' } },
  read: { id: RC, picks: [0, 1].map(i => ({ id: PID(i), title: `예비창업 지원 ${i + 1}`, url: `https://www.k-startup.go.kr/p${i}`, fit: 90 - i, deadline: ymd(NOW + 3 * D), organizer: '창업진흥원' })) } });
const ossSnap = deptId => ({ ok: true, departmentId: deptId, unseen: true, list: { hidden: [], about: { work: '도자기 구독' } },
  read: { id: 'r-oss', at: NOW - 3600e3, fit: [{ id: 'gh:o/booking', name: 'booking', url: 'https://github.com/o/booking', where: '예약 관리에 씁니다', plan: 'ok' }] } });
const competitorsSnap = deptId => ({ ok: true, departmentId: deptId, reads: ['ref-1'], state: { unseen: ['ref-1'] },
  list: { rivals: [{ id: 'r1', name: '라이벌 공방', pages: [{ id: 'p1', label: '가격표', url: 'https://rival.example/price' }] }] },
  read: { readAt: new Date(NOW - 3600e3).toISOString(), changes: [{ owner: 'r1', page: 'p1', field: 'price', was: 30000, now: 25000 }], pages: [{ owner: 'r1', page: 'p1', finalUrl: 'https://rival.example/price', status: 'ok' }] } });
const SEAT_SNAPS = { contests: contestsSnap, oss: ossSnap, competitors: competitorsSnap };
/* 솔리오 자리의 업무 행(본체가 부서 번호 solio로 업무 줄에 올린 것) */
const seatTask = (over = {}) => ({ id: 'tseat001', departmentId: 'solio', departmentName: '솔리오', feature: 'contests', provider: 'claude', status: 'running', trigger: 'collect',
  createdAt: new Date(NOW - 60e3).toISOString(), updatedAt: new Date(NOW - 30e3).toISOString(), ...over });

const board = (extra = {}) => ({
  ok: true, available: true, state: officeState(), departments: [], assignments: {}, settings: { view: 'tilted', manualCap: null },
  roots: { claude: [], codex: [], added: [] }, pc: { cores: 8, totalMemGb: 16, freeMemGb: 8, cpuPercent: 10 }, hooks: { on: false, available: false }, readAt: Date.now(),
  tasking: { tasks: [], used: ['contests/solio', 'oss/solio', 'competitors/solio'] }, ...extra,
});
function officeApi(answer, calls, snaps = SEAT_SNAPS) {
  return {
    snapshot: async () => answer(), watch: async () => ({ ok: true }), seen: async () => ({ ok: true }), onChanged: () => () => {},
    featureSnapshot: async (feature, deptId) => { calls.push(`feature:${feature}/${deptId}`); const f = snaps[feature]; return f ? f(deptId) : { ok: true, departmentId: deptId }; },
    featureAction: async (feature, deptId, action, args) => { calls.push(`action:${feature}/${deptId}/${action}` + (action === 'open' ? ':' + JSON.stringify(args) : '')); return { ok: true }; },
    collectSnapshot: async () => { calls.push('collect.snapshot'); return { ok: true, on: true, consent: { needed: false, fields: [] }, provider: { last: 'claude', reason: null }, engines: [] }; },
    collectAct: async (action, args) => { calls.push(`collect.${action}:${args?.accountKey || ''}`); return { ok: true }; },
  };
}
const WEEKLY = left => ({ id: 'c1', service: 'claude', source: 'auto', kind: 'weekly', email: 'qa@example.com', live: { readAt: NOW - 60000, weekly: { usedPercent: 100 - left, resetsAt: NOW + 3 * D } } });
const BACKUP_SAFE = { ok: true, available: true, view: 'status', status: { state: 'safe', writer: true, folders: 3, spaceFree: 'on', lastBackupAt: new Date(NOW - 3600e3).toISOString() },
  space: { createdAt: new Date(NOW - 3600e3).toISOString(), drives: [{ letter: 'C', size: 512 * GB, free: 128 * GB }], groups: [] }, engine: { version: '1.4.0' }, feed: { version: '1.4.0' } };
const TOOLS_OK = [['claude', 'Claude', '2.1.3'], ['codex', 'Codex', '0.60.1'], ['node', 'Node.js', '22.11.0']].map(([id, label, version]) => ({ id, label, version, status: 'ok' }));
function sweepOptions(calls) {
  const audit = { ok: true, platform: 'win32', security: { checks: [{ id: 'firewall', status: 'ok' }] }, startup: { items: [] } };
  const inspect = { ok: true, aiRuntime: { status: 'idle', tools: [] }, pcHygiene: { secrets: { status: 'idle', reposChecked: 0, failedRepos: 0, riskCount: 0, items: [] }, aiCaches: null }, checkedAt: { aiRuntime: null, pcHygiene: null }, running: [] };
  return {
    pcAudit: { snapshot: async () => audit, run: async () => audit, onChanged: () => () => {} },
    solioBackup: { snapshot: async () => BACKUP_SAFE, oneClick: async () => { calls.push('backup.oneClick'); return { ok: true }; }, onChanged: () => () => {} },
    subscriptions: { snapshot: async () => ({ ok: true, rows: [WEEKLY(72)], check: { at: NOW } }), check: async () => ({ ok: true, rows: [WEEKLY(72)], check: { at: NOW } }), onChanged: () => () => {} },
    oneclickInspect: {
      snapshot: async () => structuredClone(inspect),
      run: async () => { const at = Date.now(); inspect.aiRuntime = { status: 'ok', tools: TOOLS_OK }; inspect.checkedAt.aiRuntime = at; inspect.pcHygiene = { secrets: { status: 'ok', reposChecked: 1, failedRepos: 0, riskCount: 0, items: [] }, aiCaches: { totalBytes: 0, capped: false, items: [] } }; inspect.checkedAt.pcHygiene = at; return structuredClone(inspect); },
      refreshOffice: async () => ({ ok: true, skipped: true, reason: 'NOT_ALLOWED' }), onChanged: () => () => {},
    },
    rooms: {
      updates: { status: async () => ({ state: 'current', currentVersion: '0.6.2' }), check: async () => ({ state: 'current', currentVersion: '0.6.2' }), download: async () => ({ ok: true }), install: async () => ({ ok: true }) },
      pcProfile: { snapshot: async () => ({ ok: true, profile: null }), again: async () => ({ ok: true, profile: null }), seen: async () => ({ ok: true }), openStorage: async () => ({ ok: true }) },
    },
  };
}
/* clock을 주면 시각을 그 손 시계에서 재고 1분 시계를 받아 둔다(매일 정한 시각 점검을 돌려 보는 시험) */
async function enter(t, answer, { seed = {}, clock = null, snaps = SEAT_SNAPS } = {}) {
  const calls = [];
  const intervals = [];
  const view = fakeView();
  const ids = [];
  t.after(() => ids.forEach(clearTimeout));
  const opts = {
    initialState: { status: 'restoring' },
    onSignIn() {}, onSignUp() {}, onCancelSignIn() {}, onRetry() {}, onSwitchAccount() {}, onEnterDefault() {}, onSelectWorkspace() {}, onRetryWorkspace() {},
    onEnter: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }), onContinuePersonal: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }),
    onInvite() {}, onCancelInvite() {}, onOpenSpace: dest => ({ ok: true, destination: dest }), onOpenLegacy() {}, onSignOut() {},
    ...sweepOptions(calls), office: officeApi(answer, calls, snaps),
  };
  const storage = memoryStorage(seed);
  const env = { storage, setTimeout: (fn, ms) => { const id = setTimeout(fn, ms > 5000 ? 60000 : 0); ids.push(id); return id; }, clearTimeout: id => clearTimeout(id),
    ...(clock ? { now: () => clock.t, setInterval: (fn, ms) => { intervals.push({ fn, ms }); return intervals.length; }, clearInterval: id => { if (intervals[id - 1]) intervals[id - 1].fn = () => {}; } } : { setInterval: () => 0, clearInterval: () => {} }) };
  const face = createOrbFaceController({ view, options: opts, env });
  t.after(() => face.dispose());
  await settle();
  face.setState({ status: 'signed-in', accountKey: ACCOUNT, generation: 1 });
  await settle(30);
  return { face, view, calls, storage, room: () => view.last().room };
}
/* 오늘 점검의 사업 줄(원클릭 판)과, 오늘 목록의 줄(한 목록 설계 3-3) */
const bizRow = h => (h.room()?.officeCockpit?.rows || []).find(r => r.key === 'biz');
const tap = (h, id) => h.face.handle('today-list', { act: 'c', id });
const rowsOf = h => Object.values(h.room()?.today?.bands || {}).flatMap(b => b.rows);
/* 끝난 오늘 회차의 수: 장면이 「점검하는 중」에서 돌아온 횟수다(끝난 뒤 머무는 단계가 없다) */
function runsDone(h) { let n = 0, on = false; for (const x of h.view.scenes) { const p = x.room?.today?.phase; if (p === 'running') on = true; else if (p === 'idle' && on) { on = false; n++; } } return n; }
/* 아직 기다리지 않은 오늘 회차 하나가 모두 끝날 때까지 기다린다 */
async function todayDone(h) {
  const want = (h.ran || 0) + 1;
  await until(() => { const r = h.room(); return runsDone(h) >= want && r.today.phase === 'idle' && r.cockpit?.phase !== 'running' && r.officeCockpit?.phase !== 'running'; }, '오늘 회차가 끝나지 않았습니다', 900);
  h.ran = want;
  return h.room().today;
}

test('부서가 0개인 계정: 사업 줄이 솔리오 자리의 판을 지금 규칙으로 세고, 오늘 목록의 새 소식과 공고 줄은 실제 부서 대신 「모은 자료」를 연다', async t => {
  const h = await enter(t, () => board());
  const row = await until(() => { const r = bizRow(h); return r && r.value === '4' ? r : null; }, '사업 줄이 솔리오 자리의 판을 세지 않았습니다: ' + JSON.stringify(bizRow(h)));
  assert.equal(row.tone, 'warn');
  assert.match(row.line, /경쟁사 변동 1건/);
  assert.match(row.line, /마감 7일 안 공모전 2건/);
  assert.match(row.line, /새 오픈소스 후보 1개/);
  assert.doesNotMatch(row.line, /돌리지 않은 조사관|멈춘 조사/, '돌리지 않음과 실패는 솔리오 자리에서 세지 않는다');
  assert.deepEqual(row.open, { kind: 'collect' });
  assert.ok(h.calls.filter(c => c.startsWith('feature:')).every(c => c.endsWith('/solio')), '실제 부서는 없으니 솔리오 자리만 읽는다');
  // 오늘 목록: 새 소식 둘은 직접 하실 일에, 마감이 가까운 공고는 「이번 주 안에」에 접혀 선다. 사업 줄의 경고를 따로 한 줄 더 세우지 않는다
  assert.deepEqual(rowsOf(h).filter(x => x.id.startsWith('queue:')).map(x => x.title), ['경쟁 가게에서 바뀐 것 확인하기', '쓸 만한 오픈소스 읽어 보기']);
  assert.deepEqual([h.room().today.bands.week.n, h.room().today.bands.week.rows.length, rowsOf(h).some(x => x.id === 'check:biz')], [2, 0, false]);
  assert.equal(tap(h, 'week'), true);
  const row0 = 'collect:' + PID(0);
  assert.deepEqual(h.room().today.bands.week.rows.map(x => [x.id, x.title, x.line, x.meta]), [0, 1].map(i => ['collect:' + PID(i), `예비창업 지원 ${i + 1}`, '창업진흥원', '3일 남음']));
  assert.equal(tap(h, 'row:' + row0), true);
  // 노란 단추는 모은 자료, 둘째 단추는 공고 원문이다(본체가 출처 목록의 도메인일 때만 기본 브라우저로 연다, 12-16)
  assert.deepEqual(h.room().today.detail.acts.map(a => [a.id, a.label, a.go]), [[row0 + ':look', '모은 자료에서 보기', true], [row0 + ':source', '원문 열기', false], [row0 + ':skip', '이번 공고는 넘기기', false]]);
  const prog = h.room().prog;
  assert.equal(tap(h, 'act:' + row0 + ':source'), true);
  await settle(10);
  assert.ok(h.calls.includes('action:contests/solio/open:' + JSON.stringify({ readId: RC, contestId: PID(0) })), '번호 둘만 솔리오 자리로 보낸다');
  assert.ok(h.calls.includes('action:contests/solio/seen'), '열었으면 본 표시를 보낸다');
  assert.equal(h.room().prog, prog, '원문을 열어도 방을 옮기지 않는다');
  assert.equal(h.room().today.detail.acts.find(a => a.id === row0 + ':source')?.label, '원문 열기');
  assert.ok(rowsOf(h).some(x => x.id === row0), '원문을 열어도 줄은 남는다');
  assert.equal(tap(h, 'act:' + row0 + ':look'), true);
  await settle(10);
  const r = h.room();
  assert.equal(r.prog, 'design-canon', '내 가게 정보 방이 열린다');
  assert.equal(r.design?.open, true);
  assert.match(String(r.design?.focus), /^collect:\d+$/, '그 방에 모은 자료로 옮겨 달라는 새 표가 간다');
  assert.equal(r.office?.feature ?? null, null, 'AI 직원의 기능 화면은 열리지 않는다');
});

test('실제 부서의 소식이 있으면 사업 줄은 지금처럼 그 부서를 열고, 솔리오 자리는 뒤에서 더해 센다', () => {
  const research = [
    { feature: 'competitors', deptId: 'ddev00000001', snap: competitorsSnap('ddev00000001') },
    { feature: 'competitors', deptId: 'solio', snap: competitorsSnap('solio') },
    { feature: 'contests', deptId: 'solio', snap: { ok: true, departmentId: 'solio', last: { status: 'failed' } } },
    { feature: 'oss', deptId: 'solio', snap: { ok: true, departmentId: 'solio', broken: true } },
  ];
  const r = officeResearch(research, NOW);
  assert.deepEqual([r.competitors, r.competitorsDept, r.failed, r.notRan], [2, 'ddev00000001', 0, 0], '솔리오 자리의 돌리지 않음, 실패, 깨짐은 세지 않는다');
  const only = officeResearch([research[1]], NOW);
  assert.deepEqual([only.competitors, only.competitorsDept], [1, 'solio']);
});

test('오늘 목록: 솔리오 자리의 새 결과는 한 줄로 서고 「모은 자료에서 보기」가 내 가게 정보 방을 연다. 솔리오 자리의 업무는 줄이나 일하는 중으로 서지 않는다', async t => {
  const h = await enter(t, () => board({ tasking: { tasks: [seatTask(), seatTask({ id: 'tseat002', status: 'failed', reason: 'PROVIDER' })], used: ['oss/solio'] } }));
  await until(() => rowsOf(h).some(x => x.id.startsWith('queue:')), '오늘 목록에 줄이 서지 않았습니다: ' + JSON.stringify(rowsOf(h)));
  const id = 'queue:oss:solio:read:r-oss';
  assert.deepEqual(rowsOf(h).filter(x => x.id.startsWith('queue:')).map(x => [x.id, x.title, x.line]), [[id, '쓸 만한 오픈소스 읽어 보기', '우리 일에 쓸 만한 것을 솔리오가 하나 모았습니다.']], '솔리오 자리의 실패한 업무는 줄로 서지 않는다');
  assert.ok(!h.room().todo.ai, '솔리오 자리의 도는 업무는 AI 직원이 일하는 중으로 세지 않는다');
  assert.equal(tap(h, 'row:' + id), true);
  assert.deepEqual(h.room().today.detail.acts.map(a => [a.id, a.label]), [[id + ':open', '모은 자료에서 보기'], [id + ':done', '봤어요'], ['queue:oss:solio:read:r-oss:skip', '오늘은 넘기기']]);
  assert.equal(tap(h, `act:${id}:open`), true);
  await settle(10);
  assert.equal(h.room().prog, 'design-canon');
  assert.match(String(h.room().design?.focus), /^collect:\d+$/);
});

test('AI 직원 방과 곁줄에는 솔리오 자리의 업무가 없다', async t => {
  const real = { id: 'treal001', departmentId: 'ddev00000001', departmentName: '개발부', provider: 'claude', status: 'running', title: '홈페이지 고치기', createdAt: new Date(NOW - 60e3).toISOString(), updatedAt: new Date(NOW - 30e3).toISOString() };
  const h = await enter(t, () => board({ departments: [{ id: 'ddev00000001', name: '개발부', folder: 'C:\\qa\\dev' }], tasking: { tasks: [seatTask(), real], used: [] } }));
  h.face.handle('room-go', 'office');
  await settle(20);
  const text = JSON.stringify(h.room().office || {});
  assert.ok(!text.includes('tseat001'), 'AI 직원 방의 장면에 솔리오 자리의 업무가 없다');
  assert.ok(text.includes('treal001'), '실제 부서의 업무는 그대로 선다');
});

test('알림함과 끝낸 일: 솔리오 자리의 모은 회차는 「솔리오」 줄로 남고 「모은 자료 보기」로 열린다. 실패와 다 읽지 못한 회차는 남기지 않는다', () => {
  const y = NOW - D;
  const snap = { ok: true, available: true, departments: [], tasking: { tasks: [
    seatTask({ id: 'tdone001', status: 'completed', updatedAt: new Date(y).toISOString(), feature: 'contests', featureCounted: true }),
    seatTask({ id: 'tdone003', status: 'completed', updatedAt: new Date(y + 90e3).toISOString(), feature: 'competitors' }),
    seatTask({ id: 'tdone002', status: 'completed', updatedAt: new Date(y + 60e3).toISOString(), feature: 'oss', featureCounted: false }),
    seatTask({ id: 'tfail001', status: 'failed', reason: 'PROVIDER', updatedAt: new Date(y + 120e3).toISOString() }),
  ] } };
  const done = officeDone(snap, NOW, () => true);
  assert.deepEqual(done.map(x => [x.key, x.where, x.say, x.go?.room]), [['task:tdone001', '솔리오', '지원사업과 공모전을 모았습니다.', 'collect']]);
  const facts = inboxFacts({ office: snap }, NOW);
  assert.ok(!facts.timed.some(e => e.key.includes('tfail001')), '솔리오 자리의 실패는 알림함에 쌓지 않는다');
  assert.ok(!facts.timed.some(e => e.key === 'task:tdone002' || e.key === 'task:tdone003'), '셈 표시가 참이 아닌 회차는 알림함에도 쌓지 않는다(GPT 화면 검수 GD1)');
  const mine = facts.timed.filter(e => e.key === 'task:tdone001');
  assert.equal(mine.length, 1);
  assert.deepEqual(mine[0].go, { room: 'collect' });
  const memo = inboxMemoRead(null, NOW - 2 * D);
  const rows = inboxRows({ memo, facts, rooms: ['collect'] }, NOW);
  const line = rows.find(r => r.key === 'task:tdone001');
  assert.deepEqual([line.where, line.act?.label, line.act?.room], ['솔리오', '모은 자료 보기', 'collect']);
  const none = inboxRows({ memo, facts, rooms: [] }, NOW).find(r => r.key === 'task:tdone001');
  assert.equal(none.act, null, '수집 다리가 없는 판에서는 여는 단추를 세우지 않는다');
  assert.equal(solioTaskItem(seatTask({ status: 'failed', reason: 'PROVIDER' }), NOW), null);
  assert.equal(solioTaskItem(seatTask({ status: 'terminal' }), NOW), null);
});

test('사람이 누른 오늘 점검은 「한 번 더 모으기」를 화면이 본 계정 열쇠와 함께 한 번 부른다', async t => {
  const h = await enter(t, () => board());
  assert.equal(h.face.handle('oneclick-sweep'), true);
  await todayDone(h);
  assert.deepEqual(h.calls.filter(c => c.startsWith('collect.nudge')), ['collect.nudge:' + ACCOUNT]);
});

/* 오늘 10:00 손 시계. 처음 안내가 남은 계정이라 저절로 돌지 않고, 사람이 누른 회차가 장부에 줄을 적는다 */
const at10 = () => { const d = new Date(NOW); d.setHours(10, 0, 0, 0); return d.getTime(); };
const book = h => JSON.parse(h.storage.getItem(TODAY_SCHEDULE_KEY + ACCOUNT) || 'null')?.book?.rows || {};

test('답장 초안 판을 읽지 못하면 일감 줄이 다시 볼 줄로 장부에 남는다. 사업 줄은 답장 판을 보지 않는다(GPT 화면 검수 GB1)', async t => {
  const snaps = { ...SEAT_SNAPS, 'auto-reply': () => ({ ok: false, code: 'FAILED' }) };
  const h = await enter(t, () => board({ departments: [{ id: 'dmkt00000001', name: '마케팅부', folder: 'C:\\qa\\mkt' }] }), { clock: { t: at10() }, snaps });
  assert.equal(h.face.handle('oneclick-sweep'), true);
  await todayDone(h);
  assert.ok(h.calls.includes('feature:auto-reply/dmkt00000001'), '답장 판을 읽었다');
  assert.equal(book(h).todo?.why, 'error', '답장 판을 읽지 못한 일감 줄은 다시 볼 줄이다');
  assert.equal(book(h).biz, undefined, '사업 줄은 답장 판 때문에 읽지 못한 줄이 되지 않는다');
});

test('사업 줄은 깨진 판을 만나도 뒤의 판까지 보고, 뒤에서 읽지 못한 판을 다시 볼 줄로 남긴다(GPT 화면 검수 GB2)', async t => {
  const snaps = { ...SEAT_SNAPS, oss: id => (id === 'solio' ? ossSnap(id) : { ...ossSnap(id), broken: true }), contests: id => (id === 'solio' ? { ok: false, code: 'FAILED' } : contestsSnap(id)) };
  const h = await enter(t, () => board({ departments: [{ id: 'ddev00000001', name: '개발부', folder: 'C:\\qa\\dev' }] }), { clock: { t: at10() }, snaps });
  assert.equal(h.face.handle('oneclick-sweep'), true);
  await todayDone(h);
  assert.ok(h.calls.includes('feature:contests/solio'));
  assert.equal(book(h).biz?.why, 'error', '앞의 깨진 판에서 멈추지 않고 뒤의 읽지 못한 판을 적는다');
  assert.equal(bizRow(h)?.tone, 'warn');
});

test('매일 정한 시각에 저절로 도는 점검은 「한 번 더 모으기」를 부르지 않는다. 그 뒤 사람이 누르면 한 번 부른다(설계 3-5절)', async t => {
  const at10 = (() => { const d = new Date(NOW); d.setHours(10, 0, 0, 0); return d.getTime(); })();
  const clock = { t: at10 };
  // 사흘 전부터 이 PC에서 본 계정이라 어젯밤 11시 몫이 남아 있다(솔리오_오늘_한목록_구현설계_20261215.md 5-2)
  const seed = { [FIRSTRUN_KEY + ACCOUNT]: JSON.stringify({ v: 1, at: NOW - 3 * D, plan: 'skip' }),
    [TODAY_SCHEDULE_KEY + ACCOUNT]: JSON.stringify({ v: 2, on: true, time: '23:00', picked: false, since: NOW - 3 * D }) };
  const h = await enter(t, () => board(), { seed, clock });
  await todayDone(h);
  const sched = JSON.parse(h.storage.getItem(TODAY_SCHEDULE_KEY + ACCOUNT) || 'null');
  assert.equal(sched?.last?.auto, true, '들어오자마자 어젯밤 몫이 저절로 돌았다');
  assert.deepEqual(h.calls.filter(c => c.startsWith('collect.nudge')), [], '저절로 도는 회차는 모으기를 앞당기지 않는다');
  assert.ok(!h.calls.includes('backup.oneClick'));
  clock.t = at10 + 30 * 60e3;
  assert.equal(h.face.handle('oneclick-sweep'), true);
  await until(() => h.calls.includes('backup.oneClick'), '사람이 누른 회차가 백업을 부탁하지 않았습니다');
  await todayDone(h);
  assert.deepEqual(h.calls.filter(c => c.startsWith('collect.nudge')), ['collect.nudge:' + ACCOUNT]);
});
