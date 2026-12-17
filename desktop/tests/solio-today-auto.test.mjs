// 솔리오 「오늘」 매일 정한 시각 점검의 조정기 흐름(docs/SHIFT/솔리오_메뉴정리_2단계_구현설계_20261214.md 2절, 솔리오_오늘_한목록_구현설계_20261215.md 5절).
// 지난 몫이 남았으면 첫 읽기가 답한 뒤 저절로 돌고 읽기만 하는지, 끝나면 장부와 「오늘 솔리오가 끝낸 일」을 한 번 적는지,
// 읽지 못한 줄이 한 시간 뒤 다시 돌아 닫히는지, 처음 본 날과 꺼짐과 처음 본 때 앞의 몫은 돌지 않는지,
// 오늘 목록의 아래 줄과 점검 단추가 그 결과를 말하는지,
// 설정의 시각 저장이 고른 것과 바꾼 때를 적는지, 「시각 바꾸기」가 설정의 그 줄을 여는지 본다.
// 화면은 기록용 가짜 화면이고 자료는 모두 합성이다. 시계는 env.now로 쥐고, 1분 시계는 setInterval로 받은 것을 손으로 부른다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createOrbFaceController, SOLIO_TODO_KEY } from '../renderer/orb-face.mjs';
import { FIRSTRUN_KEY } from '../renderer/solio-firstrun.mjs';
import { TODAY_SCHEDULE_KEY } from '../renderer/solio-today-schedule.mjs';
import { officeState } from '../renderer/office-model.mjs';

const ACCOUNT = '40000000-0000-4000-8000-000000000044';
const NOW = Date.now();
const D = 864e5;
const tick = () => new Promise(resolve => setImmediate(resolve));
const pause = () => new Promise(resolve => setTimeout(resolve, 2));
async function settle(n = 12) { for (let i = 0; i < n; i++) { await tick(); if (i % 3 === 2) await pause(); } }
async function until(check, what, tries = 800) { for (let i = 0; i < tries; i++) { const got = check(); if (got) return got; await tick(); await pause(); } assert.fail(typeof what === 'function' ? what() : what); }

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

/* 점검 단계의 가짜 다리. 모두 양호한 PC이고, box.backupFail을 켜면 백업 판 읽기가 오류로 답한다.
   시각은 모두 손 시계(clock.t)에서 잰다. 시험을 돌리는 실제 시각에 따라 갈리지 않게 한다 */
const TOOLS_OK = [['claude', 'Claude', '2.1.3'], ['codex', 'Codex', '0.60.1'], ['node', 'Node.js', '22.11.0']].map(([id, label, version]) => ({ id, label, version, status: 'ok' }));
const WEEKLY = (left, t0) => ({ id: 'c1', service: 'claude', source: 'auto', kind: 'weekly', email: 'qa@example.com', live: { readAt: t0 - 60000, weekly: { usedPercent: 100 - left, resetsAt: t0 + 3 * D } } });
const backupSafe = t0 => ({ ok: true, available: true, view: 'status', status: { state: 'safe', writer: true, folders: 3, spaceFree: 'on', lastBackupAt: new Date(t0 - 3600e3).toISOString() }, space: { createdAt: new Date(t0 - 3600e3).toISOString(), drives: [] } });
function bridges(clock) {
  const calls = [];
  const box = { backupFail: false };
  const audit = { ok: true, platform: 'win32', security: { checks: [{ id: 'firewall', status: 'ok' }] }, startup: { items: [] } };
  const inspect = { ok: true, aiRuntime: { status: 'idle', tools: [] }, pcHygiene: { secrets: { status: 'idle', reposChecked: 0, failedRepos: 0, riskCount: 0, items: [] }, aiCaches: null }, checkedAt: { aiRuntime: null, pcHygiene: null }, running: [] };
  return {
    calls, box,
    options: {
      pcAudit: { snapshot: async () => audit, run: async arg => { calls.push('audit.run:' + arg?.scope); return audit; }, onChanged: () => () => {} },
      solioBackup: {
        snapshot: async () => { calls.push('backup.snapshot'); return box.backupFail ? { ok: false, code: 'BROKEN' } : backupSafe(clock.t); },
        oneClick: async () => { calls.push('backup.oneClick'); return { ok: true }; },
        onChanged: () => () => {},
      },
      subscriptions: { snapshot: async () => ({ ok: true, rows: [WEEKLY(72, clock.t)], check: { at: clock.t } }), check: async () => { calls.push('subs.check'); return { ok: true, rows: [WEEKLY(72, clock.t)], check: { at: clock.t } }; }, onChanged: () => () => {} },
      oneclickInspect: {
        snapshot: async () => structuredClone(inspect),
        run: async ({ scope = 'all' } = {}) => {
          calls.push('inspect.run:' + scope);
          const at = clock.t;
          if (scope !== 'pc-hygiene') { inspect.aiRuntime = { status: 'ok', tools: TOOLS_OK }; inspect.checkedAt.aiRuntime = at; }
          if (scope !== 'ai-runtime') { inspect.pcHygiene = { secrets: { status: 'ok', reposChecked: 1, failedRepos: 0, riskCount: 0, items: [] }, aiCaches: { totalBytes: 0, capped: false, items: [] } }; inspect.checkedAt.pcHygiene = at; }
          return structuredClone(inspect);
        },
        refreshOffice: async () => ({ ok: true, skipped: true, reason: 'NOT_ALLOWED' }),
        onChanged: () => () => {},
      },
      rooms: {
        updates: { status: async () => ({ state: 'current', currentVersion: '0.6.2' }), check: async () => ({ state: 'current', currentVersion: '0.6.2' }), download: async () => ({ ok: true }), install: async () => ({ ok: true }) },
        pcProfile: { snapshot: async () => ({ ok: true, profile: null }), again: async () => ({ ok: true, profile: null }), seen: async () => ({ ok: true }), openStorage: async () => ({ ok: true }) },
      },
    },
  };
}

/* 오늘 10:00(이 PC 지역 시각)에서 시작하는 손 시계 */
const at = (h, m = 0) => { const d = new Date(NOW); d.setHours(h, m, 0, 0); return d.getTime(); };
function harness(t, { options = {}, seed = {}, clock = { t: at(10) } } = {}) {
  const view = fakeView();
  const storage = memoryStorage(seed);
  const intervals = [];
  const opts = {
    initialState: { status: 'restoring' },
    onSignIn() {}, onSignUp() {}, onCancelSignIn() {}, onRetry() {}, onSwitchAccount() {}, onEnterDefault() {}, onSelectWorkspace() {}, onRetryWorkspace() {},
    onEnter: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }), onContinuePersonal: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }),
    onInvite() {}, onCancelInvite() {}, onOpenSpace: dest => ({ ok: true, destination: dest }), onOpenLegacy() {}, onSignOut() {},
    ...options,
  };
  const ids = [];
  t.after(() => ids.forEach(clearTimeout));
  const env = {
    storage, now: () => clock.t,
    // 끝 시간(5초 넘는 타이머)은 60초로 미루고 나머지는 바로 부른다
    setTimeout: (fn, ms) => { const id = setTimeout(fn, ms > 5000 ? 60000 : 0); ids.push(id); return id; },
    clearTimeout: id => clearTimeout(id),
    setInterval: (fn, ms) => { intervals.push({ fn, ms }); return intervals.length; },
    clearInterval: id => { if (intervals[id - 1]) intervals[id - 1].fn = () => {}; },
  };
  const face = createOrbFaceController({ view, options: opts, env });
  t.after(() => face.dispose());
  const fireMinute = () => intervals.filter(x => x.ms === 60_000).forEach(x => x.fn());
  const sched = () => JSON.parse(storage.getItem(TODAY_SCHEDULE_KEY + ACCOUNT) || 'null');
  const fins = () => (JSON.parse(storage.getItem(SOLIO_TODO_KEY + ACCOUNT) || '{}').fin || []).filter(f => f.where === '오늘 점검');
  return { face, view, storage, clock, fireMinute, sched, fins, room: () => view.last()?.room };
}
const doneFirstrun = { [FIRSTRUN_KEY + ACCOUNT]: JSON.stringify({ v: 1, at: NOW - 3 * D, plan: 'skip' }) };
/* 사흘 전부터 이 PC에서 본 계정의 매일 점검(기본값 밤 11시). 오늘 10시에는 어젯밤 11시 몫이 남아 있다 */
const seenSched = (over = {}) => ({ [TODAY_SCHEDULE_KEY + ACCOUNT]: JSON.stringify({ v: 2, on: true, time: '23:00', picked: false, since: NOW - 3 * D, ...over }) });
async function enter(h) {
  await settle();
  h.face.setState({ status: 'signed-in', accountKey: ACCOUNT, generation: 1 });
  await settle(24);
}
/* 끝난 오늘 회차의 수: 장면이 「점검하는 중」에서 돌아온 횟수다(한 목록 설계 3-1, 끝난 뒤 머무는 단계가 없다) */
function runsDone(h) { let n = 0, on = false; for (const s of h.view.scenes) { const p = s.room?.today?.phase; if (p === 'running') on = true; else if (p === 'idle' && on) { on = false; n++; } } return n; }
/* 아직 기다리지 않은 회차 하나가 끝날 때까지 기다려 오늘 장면을 준다 */
async function todayDone(h) {
  const want = (h.ran || 0) + 1;
  await until(() => { const r = h.room(); return runsDone(h) >= want && r.today.phase === 'idle' && r.cockpit?.phase !== 'running' && r.officeCockpit?.phase !== 'running'; },
    () => '오늘 회차가 끝나지 않았습니다: ' + JSON.stringify([runsDone(h), h.room()?.today?.phase, h.room()?.cockpit?.phase]));
  h.ran = want;
  return h.room().today;
}
/* 아래 상태줄의 단추 글(점검 단추, 「시각 바꾸기」) */
const fixed = (today, id) => today.controls.find(c => c.slot === 'fixed' && c.id === id)?.label ?? null;

test('어젯밤 몫이 남았으면 첫 읽기가 답한 뒤 저절로 돌고, 읽기만 하며, 끝나면 장부와 끝낸 일 한 줄을 한 번 남긴다(설계 2절, 한 목록 5-2)', async t => {
  const clock = { t: at(10) };
  const b = bridges(clock);
  const h = harness(t, { options: b.options, seed: { ...doneFirstrun, ...seenSched() }, clock });
  await enter(h);
  const d = await todayDone(h);
  assert.ok(!b.calls.includes('backup.oneClick'), '저절로 도는 회차는 지금 백업을 부탁하지 않는다');
  const s = h.sched();
  assert.equal(s.last.auto, true);
  assert.equal(s.last.startedAt, at(10));
  assert.equal(s.book.said, true);
  assert.deepEqual(h.fins().map(f => f.say), ['매일 점검을 마쳤습니다.']);
  assert.equal(d.foot.line, '오늘 오전 10:00에 저절로 점검했습니다.');
  assert.equal(fixed(d, 'time'), '시각 바꾸기', '그 줄 옆에서 바로 시각을 바꾼다');
  assert.equal(fixed(d, 'sweep'), '점검하고 백업하기', '저절로 돈 뒤에는 「다시」를 붙이지 않는다');
  // 한 시간 뒤 시계가 돌아도 오늘 몫은 끝났다
  const scenes = h.view.scenes.length;
  h.clock.t = at(11, 30);
  h.fireMinute();
  await settle(24);
  assert.ok(!h.view.scenes.slice(scenes).some(x => x.room?.today?.phase === 'running'), '같은 몫을 다시 돌지 않는다');
  assert.equal(h.fins().length, 1);
  // 사람이 누르면 백업도 부탁하고, 그 뒤 단추는 「다시」다
  assert.equal(h.face.handle('oneclick-sweep'), true);
  const e = await todayDone(h);
  assert.ok(b.calls.includes('backup.oneClick'));
  assert.equal(fixed(e, 'sweep'), '다시 점검하고 백업하기');
  assert.equal(e.foot.line, '마지막 점검 오늘 오전 11:30');
  assert.equal(h.fins().length, 1, '사람이 누른 회차는 「마쳤습니다」를 더하지 않는다');
});

/* 사무실과 자료 모으기 다리. 일감과 모은 자료는 비어 있고, 다리를 부른 차례만 b.calls에 적는다 */
function withOffice(b) {
  b.options.office = {
    snapshot: async () => ({ ok: true, available: true, state: officeState(), departments: [], assignments: {}, settings: { view: 'tilted', manualCap: null },
      roots: { claude: [], codex: [], added: [] }, pc: { cores: 8, totalMemGb: 16, freeMemGb: 8, cpuPercent: 10 }, hooks: { on: false, available: false }, readAt: Date.now(), tasking: { tasks: [] } }),
    watch: async () => ({ ok: true }), seen: async () => ({ ok: true }), onChanged: () => () => {},
    featureSnapshot: async (feature, deptId) => ({ ok: true, departmentId: deptId }), featureAction: async () => ({ ok: true }),
    taskAction: async () => ({ ok: true }),
    collectSnapshot: async () => ({ ok: true, on: true, consent: { needed: false, fields: ['oneLiner', 'industry'] }, provider: { last: null, reason: null }, engines: [] }),
    collectAct: async (action, args) => { b.calls.push(`collect.${action}:${args?.accountKey || ''}`); return { ok: true }; },
  };
  return b;
}

test('수집 다리가 있어도 저절로 돈 회차는 다시 모으기를 부르지 않고, 사람이 누른 회차만 부른다(GPT 화면 검수 GH1, 설계 7절)', async t => {
  const clock = { t: at(10) };
  const b = withOffice(bridges(clock));
  const h = harness(t, { options: b.options, seed: { ...doneFirstrun, ...seenSched() }, clock });
  await enter(h);
  await todayDone(h);
  assert.equal(h.sched().last.auto, true);
  await settle(12);
  assert.ok(!b.calls.some(c => c.startsWith('collect.nudge')), '저절로 도는 회차는 읽기만 한다: ' + b.calls.filter(c => c.startsWith('collect.')).join(', '));
  h.clock.t = at(11, 30);
  assert.equal(h.face.handle('oneclick-sweep'), true);
  await todayDone(h);
  await until(() => b.calls.includes(`collect.nudge:${ACCOUNT}`), '사람이 누른 회차는 모으기를 한 번 깨운다(다리가 닿는지 보는 짝)');
  assert.equal(b.calls.filter(c => c.startsWith('collect.nudge')).length, 1);
});

test('읽지 못한 줄은 장부에 남아 한 시간 뒤 저절로 다시 돌고, 읽으면 닫히며 그때 끝낸 일 한 줄을 남긴다(Fable 설계 검토 A2)', async t => {
  const clock = { t: at(10) };
  const b = bridges(clock);
  // 정한 시각을 10:30으로 두어, 첫 읽기가 끝난 뒤에 백업 판이 오류로 답하게 해 둔다
  const h = harness(t, { options: b.options, seed: { ...doneFirstrun, [TODAY_SCHEDULE_KEY + ACCOUNT]: JSON.stringify({ v: 1, on: true, time: '10:30', since: NOW - 3 * D }) }, clock });
  await enter(h);
  assert.equal(h.room().today.phase, 'idle', '정한 시각이 한 시간 안이면 어제 몫을 돌지 않고 그 시각을 기다린다');
  b.box.backupFail = true;
  h.clock.t = at(10, 30);
  h.fireMinute();
  const first = await todayDone(h);
  let s = h.sched();
  assert.equal(s.last.auto, true);
  assert.deepEqual(s.book.rows.backup, { n: 1, at: at(10, 30), why: 'error' });
  assert.equal(s.book.said, false);
  assert.equal(h.fins().length, 0, '읽지 못한 줄이 있으면 「마쳤습니다」를 남기지 않는다');
  assert.equal(first.foot.line, '업무 파일 백업을 읽지 못해 오전 11:30에 다시 봅니다.');
  // 한 시간이 차기 전에는 돌지 않는다
  h.clock.t = at(11, 29);
  h.fireMinute();
  await settle(24);
  assert.deepEqual([h.room().today.phase, runsDone(h)], ['idle', 1]);
  // 한 시간 뒤: 백업이 살아났고 저절로 다시 돌아 그 줄을 닫는다
  b.box.backupFail = false;
  const before = b.calls.filter(x => x === 'backup.snapshot').length;
  h.clock.t = at(11, 30);
  h.fireMinute();
  await until(() => b.calls.filter(x => x === 'backup.snapshot').length > before, '다시 보기가 돌지 않았습니다');
  const again = await todayDone(h);
  s = h.sched();
  assert.deepEqual(s.book.rows.backup, { n: 1, at: null, why: 'error' }, '읽은 줄은 시도 수를 지킨 채 닫는다');
  assert.equal(s.book.said, true);
  assert.equal(again.foot.line, '오늘 오전 11:30에 저절로 점검했습니다.');
  assert.deepEqual(h.fins().map(f => f.say), ['매일 점검을 마쳤습니다.']);
  assert.ok(!b.calls.includes('backup.oneClick'), '다시 도는 회차도 읽기만 한다');
});

test('처음 안내가 남은 계정은 이 PC에서 처음 본 날 저절로 돌지 않고, 오늘 한 줄이 처음 안내를 마치면 돈다고 말한다(한 목록 5-3)', async t => {
  const clock = { t: at(10) };
  const b = bridges(clock);
  const h = harness(t, { options: b.options, clock });
  await enter(h);
  h.fireMinute();
  await settle(24);
  const r = h.room().today;
  assert.equal(r.phase, 'idle');
  assert.equal(r.foot.line, '처음 안내를 마치면 매일 밤 11시에 저절로 점검합니다.');
  assert.ok(!b.calls.includes('audit.run:all'), '점검이 돌지 않았다');
});

test('꺼 두면 저절로 돌지 않고 오늘에 한 줄이 서지 않는다. 처음 본 때 앞의 몫과 한 시간 안에 정한 시각이 오는 몫도 돌지 않는다', async t => {
  const clock = { t: at(10) };
  const b = bridges(clock);
  const off = harness(t, { options: b.options, seed: { ...doneFirstrun, [TODAY_SCHEDULE_KEY + ACCOUNT]: JSON.stringify({ v: 1, on: false, time: '09:00', since: NOW - 3 * D }) }, clock });
  await enter(off);
  off.fireMinute();
  await settle(24);
  assert.equal(off.room().today.phase, 'idle');
  assert.deepEqual([off.room().today.foot.line, fixed(off.room().today, 'time')], ['', '시각 바꾸기'], '글은 없고, 다시 켤 수 있는 설정으로 가는 단추는 남는다');
  // 이 PC에서 처음 본 계정: 어젯밤 11시 몫은 처음 본 때보다 앞서 몫이 아니다
  const clock8 = { t: at(8, 30) };
  const c = bridges(clock8);
  const early = harness(t, { options: c.options, seed: doneFirstrun, clock: clock8 });
  await enter(early);
  early.fireMinute();
  await settle(24);
  assert.equal(early.room().today.phase, 'idle');
  assert.equal(early.room().today.foot.line, '매일 밤 11시에 저절로 점검합니다.');
  assert.deepEqual([early.sched().v, early.sched().time, early.sched().picked], [2, '23:00', false], '처음 본 계정은 기본값을 고르지 않은 것으로 남긴다');
  // 9시를 고른 계정을 8시 30분에 열면 어제 9시 몫을 돌지 않고 9시를 기다린다
  const clockNear = { t: at(8, 30) };
  const n = bridges(clockNear);
  const near = harness(t, { options: n.options, seed: { ...doneFirstrun, ...seenSched({ time: '09:00', picked: true }) }, clock: clockNear });
  await enter(near);
  near.fireMinute();
  await settle(24);
  assert.equal(near.room().today.phase, 'idle');
  assert.equal(near.room().today.foot.line, '매일 오전 9시에 저절로 점검합니다.');
});

test('백업 방이 빠진 채 누른 점검도 백업 판을 읽어 판정만 한다. 장부에 남은 읽지 못한 줄을 읽지도 않고 지우지 않는다(카본 화면 검수 B1)', async t => {
  const clock = { t: at(10) };
  const b = bridges(clock);
  // 앱을 켤 때부터 백업 판 읽기가 오류로 답해 백업 방이 목록에 없다
  b.box.backupFail = true;
  const h = harness(t, { options: b.options, seed: { ...doneFirstrun, [TODAY_SCHEDULE_KEY + ACCOUNT]: JSON.stringify({ v: 1, on: true, time: '10:30', since: NOW - 3 * D }) }, clock });
  await enter(h);
  h.clock.t = at(10, 30);
  h.fireMinute();
  await todayDone(h);
  assert.deepEqual(h.sched().book.rows.backup, { n: 1, at: at(10, 30), why: 'error' });
  const reads = () => b.calls.filter(x => x === 'backup.snapshot').length;
  const press = async () => {
    const before = reads();
    assert.equal(h.face.handle('today-list', { act: 'c', id: 'sweep' }), true);
    await until(() => reads() > before, '누른 점검이 백업 판을 읽지 않았습니다');
    return todayDone(h);
  };
  // 백업이 아직 고장인 채 사람이 누르면 그 줄은 읽지 못한 채 남고, 다시 보기도 그대로 남는다
  h.clock.t = at(10, 40);
  let done = await press();
  assert.deepEqual(h.sched().book.rows.backup, { n: 1, at: at(10, 40), why: 'error' }, '사람이 누른 회차는 세 번을 쓰지 않는다');
  assert.equal(done.foot.line, '업무 파일 백업을 읽지 못해 오전 11:40에 다시 봅니다.');
  // 백업이 살아난 뒤 누르면 읽어서 그 줄을 닫는다. 누를 때 약속하지 않은 백업은 부탁하지 않는다
  b.box.backupFail = false;
  h.clock.t = at(10, 50);
  done = await press();
  assert.deepEqual(h.sched().book.rows.backup, { n: 1, at: null, why: 'error' });
  assert.ok(!b.calls.includes('backup.oneClick'), '백업 방 없이 누른 회차는 읽기만 한다');
});

test('판만 다시 읽는 시스템 건강이 오류로 답하면 확인 필요이자 읽지 못한 줄로 남아 한 시간 뒤 다시 본다(카본 화면 검수 B2)', async t => {
  const clock = { t: at(10) };
  const b = bridges(clock);
  const box = { fail: false };
  const rsiOk = () => ({ ok: true, available: true, summary: { version: 1, latest: { at: new Date(clock.t - 3600e3).toISOString(), day: new Date(clock.t).toISOString().slice(0, 10) }, trend: [], runs: [] } });
  // 재기 도구가 없는 PC라 05 줄은 판만 다시 읽는다
  const rsiHealth = { snapshot: async () => (box.fail ? { ok: false, code: 'BROKEN' } : rsiOk()), onChanged: () => () => {} };
  const h = harness(t, { options: { ...b.options, rsiHealth }, seed: { ...doneFirstrun, [TODAY_SCHEDULE_KEY + ACCOUNT]: JSON.stringify({ v: 1, on: true, time: '10:30', since: NOW - 3 * D }) }, clock });
  await enter(h);
  box.fail = true;
  h.clock.t = at(10, 30);
  h.fireMinute();
  const done = await todayDone(h);
  assert.deepEqual(h.sched().book.rows.rsi, { n: 1, at: at(10, 30), why: 'error' });
  assert.match(done.foot.line, /읽지 못해 오전 11:30에 다시 봅니다\.$/);
});

test('회원이 나가지 않고 바로 다른 계정으로 바뀌면 첫 읽기 기다림을 그 계정으로 처음부터 센다(카본 화면 검수 B3)', async t => {
  const OTHER = '40000000-0000-4000-8000-000000000045';
  const clock = { t: at(10) };
  const b = bridges(clock);
  // 둘째 계정의 백업 판 읽기를 붙잡아 둘 수 있게 한다
  const gate = { p: null };
  const snap0 = b.options.solioBackup.snapshot;
  b.options.solioBackup = { ...b.options.solioBackup, snapshot: async () => { if (gate.p) await gate.p; return snap0(); } };
  // 첫 계정은 매일 점검을 꺼 두었고, 둘째 계정은 오전 9시 몫이 남아 있다
  const seed = {
    ...doneFirstrun, [FIRSTRUN_KEY + OTHER]: JSON.stringify({ v: 1, at: NOW - 3 * D, plan: 'skip' }),
    [TODAY_SCHEDULE_KEY + ACCOUNT]: JSON.stringify({ v: 1, on: false, time: '09:00', since: NOW - 3 * D }),
    [TODAY_SCHEDULE_KEY + OTHER]: JSON.stringify({ v: 1, on: true, time: '09:00', since: NOW - 3 * D }),
  };
  const h = harness(t, { options: b.options, seed, clock });
  await enter(h);
  const other = () => JSON.parse(h.storage.getItem(TODAY_SCHEDULE_KEY + OTHER) || 'null');
  // 첫 계정으로 5분이 지난 뒤 둘째 계정으로 바로 바뀌고, 둘째 계정의 첫 백업 읽기는 아직 답하지 않는다
  h.clock.t = at(10, 5);
  let release;
  gate.p = new Promise(r => { release = r; });
  h.face.setState({ status: 'signed-in', accountKey: OTHER, generation: 2 });
  await settle(24);
  h.fireMinute();
  await settle(24);
  assert.equal(other()?.tries ?? null, null, '둘째 계정의 첫 읽기가 답하기 전에는 저절로 돌지 않는다');
  // 첫 읽기가 답하면 그때 돈다
  gate.p = null;
  release();
  await until(() => other()?.last?.auto === true, '둘째 계정이 첫 읽기 뒤에 저절로 돌지 않았습니다');
});

test('시각을 바꾸면 앞 시각 몫의 다시 보기 장부를 버리고, 앞 시각으로 되돌려도 되살리지 않는다(GPT 화면 검수 GB3)', async t => {
  const clock = { t: at(10) };
  const b = bridges(clock);
  const h = harness(t, { options: b.options, seed: { ...doneFirstrun, [TODAY_SCHEDULE_KEY + ACCOUNT]: JSON.stringify({ v: 1, on: true, time: '10:30', since: NOW - 3 * D }) }, clock });
  await enter(h);
  b.box.backupFail = true;
  h.clock.t = at(10, 30);
  h.fireMinute();
  await todayDone(h);
  assert.deepEqual(h.sched().book.rows.backup, { n: 1, at: at(10, 30), why: 'error' });
  assert.equal(h.face.handle('settings-toggle'), true);
  await settle();
  const save = time => h.face.handle('room', { room: 'settings', key: 'today', act: 'today-save', arg: '', fields: { todayTime: time } });
  assert.equal(save('11:00'), true);
  await settle(6);
  assert.deepEqual([h.sched().time, h.sched().book, h.sched().tries], ['11:00', null, null], '앞 시각 몫의 장부와 시도 수를 버린다');
  assert.equal(save('10:30'), true);
  await settle(6);
  assert.deepEqual([h.sched().time, h.sched().book], ['10:30', null], '앞 시각으로 되돌려도 옛 장부가 되살아나지 않는다');
});

/* 설정 곁방의 오늘 점검 줄에서 켬과 시각을 저장한다(조정기의 todaySchedule.set이 saveSettings를 거친다) */
const saveTime = (h, time) => h.face.handle('room', { room: 'settings', key: 'today', act: 'today-save', arg: '', fields: { todayTime: time } });
const toggleToday = h => h.face.handle('room', { room: 'settings', key: 'today', act: 'today', arg: '' });
const picks = h => { const s = h.sched(); return [s.v, s.on, s.time, s.picked, s.ask, s.timeAt]; };

test('설정에서 시각을 저장하면 고른 것으로 적고 묻기를 지우며, 시각이 바뀐 때만 바꾼 때를 적어 지난 몫을 곧바로 돌지 않는다(한 목록 5-1, 5-2)', async t => {
  const clock = { t: at(8, 30) };
  const b = bridges(clock);
  // 첫 판에서 9시로 저장된 계정: 옮길지 묻는 중이고, 9시가 한 시간 안이라 어제 9시 몫을 돌지 않는다
  const h = harness(t, { options: b.options, seed: { ...doneFirstrun, [TODAY_SCHEDULE_KEY + ACCOUNT]: JSON.stringify({ v: 1, on: true, time: '09:00', since: NOW - 3 * D }) }, clock });
  await enter(h);
  assert.equal(h.room().today.phase, 'idle');
  assert.equal(h.face.handle('settings-toggle'), true);
  await settle();
  assert.equal(saveTime(h, '09:00'), true);
  await settle(6);
  assert.deepEqual(picks(h), [2, true, '09:00', true, false, null], '같은 시각을 저장하면 고른 것으로만 적는다');
  // 10시에 이미 지난 9시 30분으로 바꾼다. 바꾼 때를 적어 오늘 9시 30분 몫을 곧바로 돌지 않는다
  h.clock.t = at(10);
  assert.equal(saveTime(h, '09:30'), true);
  await settle(6);
  assert.deepEqual(picks(h), [2, true, '09:30', true, false, at(10)]);
  h.fireMinute();
  await settle(24);
  assert.equal(h.room().today.phase, 'idle', '바꾸자마자 지난 몫을 돌지 않는다');
  assert.ok(!b.calls.includes('audit.run:all'));
});

test('꺼 둔 매일 점검을 낮에 다시 켜면 켠 때를 적어 어젯밤 몫을 곧바로 돌지 않는다(한 목록 5-2, Fable 설계 검토)', async t => {
  const clock = { t: at(10) };
  const b = bridges(clock);
  const h = harness(t, { options: b.options, seed: { ...doneFirstrun, ...seenSched({ on: false, picked: true }) }, clock });
  await enter(h);
  assert.equal(h.face.handle('settings-toggle'), true);
  await settle();
  assert.equal(toggleToday(h), true);
  await settle(6);
  assert.deepEqual(picks(h), [2, true, '23:00', true, false, at(10)]);
  h.fireMinute();
  await settle(24);
  assert.equal(h.room().today.phase, 'idle', '어젯밤 11시 몫은 켜기 전의 몫이다');
  assert.equal(h.room().today.foot.line, '매일 밤 11시에 저절로 점검합니다.');
});

test('「시각 바꾸기」는 설정 곁방을 열고 오늘 점검 줄을 펼친다', async t => {
  const clock = { t: at(8, 30) };
  const b = bridges(clock);
  const h = harness(t, { options: b.options, clock });
  await enter(h);
  assert.equal(h.face.handle('today-list', { act: 'c', id: 'time' }), true);
  await settle();
  const last = h.view.last();
  assert.equal(last.aside, 'settings');
  assert.equal(last.room.inbox.look?.key, 'today');
});

/* 점검 봇이 상이면 한 시간마다 시스템 건강과 내 사이트만 다시 읽는 더하는 회차가 돈다(사무실 설계 6-2).
   사무실 칸의 「마지막 최신화」는 모든 줄을 돈 회차의 때다. 앱을 켠 뒤 모든 줄을 돈 적이 없으면 더하는 회차의 때를 적지 않는다(카본 검수 C2) */
test('the office card says when every row was last read: an hourly extra run after start leaves it empty, and after a full run it keeps that run’s time', async t => {
  const clock = { t: at(10) };
  const b = withOffice(bridges(clock));
  const rsiHealth = { snapshot: async () => ({ ok: true, available: true, summary: { version: 1, latest: { at: new Date(clock.t - 3600e3).toISOString(), day: new Date(clock.t).toISOString().slice(0, 10) }, trend: [], runs: [] } }), onChanged: () => () => {} };
  // 어젯밤 몫은 오늘 아침 8시에 끝났고, 점검 봇은 상이다. 10시에 켜면 두 시간이 지났으니 더하는 회차가 돈다
  const seed = { ...doneFirstrun, ...seenSched({ lv: 2, last: { startedAt: at(8), doneAt: at(8, 1), auto: true } }) };
  const h = harness(t, { options: { ...b.options, rsiHealth }, seed, clock });
  await enter(h);
  await until(() => h.sched()?.extra?.doneAt === at(10) && h.room()?.officeCockpit && h.room().officeCockpit.phase !== 'running', () => '더하는 회차가 끝나지 않았습니다: ' + JSON.stringify([h.sched()?.extra, h.room()?.officeCockpit?.phase]));
  assert.ok(h.room().officeCockpit.rows.some(r => r.key === 'rsi'), '시스템 건강 줄이 있어 더하는 회차가 사무실 줄까지 돌았다');
  assert.equal(h.room().officeCockpit.lastRunAt, null, '모든 줄을 돈 적이 없으니 더하는 회차의 때를 마지막 최신화로 적지 않는다');
  // 사람이 모든 줄을 돌리면 그때가 마지막 최신화다
  h.clock.t = at(10, 5);
  assert.equal(h.face.handle('oneclick-sweep'), true);
  await todayDone(h);
  assert.equal(h.room().officeCockpit.lastRunAt, at(10, 5));
  // 한 시간 뒤의 더하는 회차는 그 때를 바꾸지 않는다
  h.clock.t = at(11, 10);
  h.fireMinute();
  await until(() => h.sched()?.extra?.doneAt === at(11, 10) && h.room().officeCockpit.phase !== 'running', () => '둘째 더하는 회차가 끝나지 않았습니다: ' + JSON.stringify([h.sched()?.extra, h.room()?.officeCockpit?.phase]));
  assert.equal(h.room().officeCockpit.lastRunAt, at(10, 5));
});
