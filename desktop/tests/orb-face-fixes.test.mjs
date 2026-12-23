// 얼굴 조각(renderer/orb-face/)의 2026-12-23 교차 검수 P1 회귀 시험.
// 컨트롤러 쪽은 기록용 가짜 화면으로, 최신화 단계와 줄 안쪽 그리기는 그 조각만 실어 돌린다. 자료는 모두 합성이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createOrbFaceController } from '../renderer/orb-face.mjs';
import { officeState } from '../renderer/office-model.mjs';
import { backupActionNotice } from '../renderer/solio-backup-model.mjs';
import { installOfficeSweep } from '../renderer/orb-face/office-sweep.mjs';
import { installScenes } from '../renderer/orb-face/scenes.mjs';
import { installNativeViews } from '../renderer/orb-face/native-views.mjs';
import { installViewRooms } from '../renderer/orb-face/view-rooms.mjs';
import { installViewOffice } from '../renderer/orb-face/view-office.mjs';

const ACCOUNT = '20000000-0000-4000-8000-000000000002', OTHER = '70000000-0000-4000-8000-000000000007';
const tick = () => new Promise(resolve => setImmediate(resolve));
async function settle(n = 24) { for (let i = 0; i < n; i++) { await tick(); if (i % 3 === 2) await new Promise(r => setTimeout(r, 2)); } }
const signedIn = (accountKey = ACCOUNT, generation = 1) => ({ status: 'signed-in', accountKey, generation });

function harness(t, options = {}) {
  const view = {
    root: { dataset: {} }, scenes: [], hidden: false, render(s) { view.scenes.push(s); },
    intro: async () => {}, hurryIntro() {}, move: async () => {}, dive: async () => {}, arrive: async () => {},
    getInviteValue: () => '', setInviteValue() {}, isHidden: () => view.hidden, prefersReducedMotion: () => false, emitState() {}, dispose() {},
    last: () => view.scenes.at(-1),
  };
  const purpose = () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }), store = new Map();
  const face = createOrbFaceController({ view, options: {
    initialState: { status: 'restoring' }, onSignIn() {}, onSignUp() {}, onCancelSignIn() {}, onRetry() {}, onSwitchAccount() {}, onEnterDefault() {}, onSelectWorkspace() {},
    onEnter: purpose, onContinuePersonal: purpose, onInvite() {}, onCancelInvite() {}, onOpenSpace: d => ({ ok: true, destination: d }), onOpenLegacy() {}, onSignOut() {}, ...options,
  }, env: { storage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) },
    setTimeout: (fn, ms) => { const id = setTimeout(fn, ms > 5000 ? 60000 : 0); id.unref?.(); return id; }, clearTimeout, setInterval: () => 0, clearInterval() {} } });
  t.after(() => face.dispose());
  return { face, view, room: () => view.last().room };
}
async function enter(t, options) { const h = harness(t, options); await settle(); h.face.setState(signedIn()); await settle(); return h; }

/* ── 컨트롤러 ── */
test('I1: 등록부가 연 덮개를 닫는 overlayShut이 다른 조각에서 보인다', () => {
  const core = { disposed: false, overlayAs: ACCOUNT, overlayKey: 'k', options: {}, readApi: {}, env: {}, productRooms: { close: slot => { core.closed = slot; } }, render() {} };
  installScenes(core);
  assert.equal(core.overlayShut(), true);
  assert.deepEqual([core.overlayAs, core.closed], ['', 'overlay']);
});

test('GG1: 위생 점검이 도는 중 변경 알림이 와도 이번 실행이 찾은 위험을 앞 판의 양호로 덮지 않는다', async t => {
  const snapOf = risk => ({ ok: true, aiRuntime: { status: 'ok', tools: [] }, pcHygiene: { secrets: { status: risk ? 'warn' : 'ok', reposChecked: 1, failedRepos: 0, riskCount: risk, items: [] }, aiCaches: null }, checkedAt: { aiRuntime: Date.now(), pcHygiene: Date.now() - (risk ? 0 : 3600e3) }, running: [] });
  const listeners = new Set();
  const h = await enter(t, { oneclickInspect: {
    snapshot: async () => snapOf(0),
    run: async ({ scope }) => { if (scope !== 'pc-hygiene') return snapOf(0); for (const fn of listeners) fn(); await settle(3); return snapOf(2); },
    onChanged: fn => { listeners.add(fn); return () => listeners.delete(fn); },
  } });
  h.face.handle('oneclick-sweep');
  for (let i = 0; i < 400 && !(h.room().cockpit?.phase === 'done' && h.room().today?.phase === 'idle'); i++) await settle(3);
  const seen = h.view.scenes.map(s => s.room?.cockpit).filter(c => c?.phase === 'done');
  assert.ok(seen.length, '점검이 끝났다');
  assert.equal(seen.at(-1).rows.find(r => r.key === 'pc').tone, 'warn');
});

test('GH1: 「다시 확인」을 onEnter가 대신해도 확인된 공간과 일부만 확인됐다는 상태가 남는다', async t => {
  let n = 0;
  const h = await enter(t, { onEnter: () => (n++ ? { ok: true, action: 'purpose', purposeMode: 'existing', destinations: ['/'], assignmentCheck: { status: 'partial' } }
    : { ok: true, action: 'workspace', workspace: { status: 'partial', destinations: ['/'], unavailable: ['pulse'], canContinuePersonal: true } }) });
  h.face.handle('retry-workspace'); await settle();
  assert.equal(h.view.last().space, 'solio');
  h.face.handle('open-switch'); await settle();
  assert.deepEqual(h.view.last().fan.names.map(x => x.space), ['solio', 'workspace']);
  assert.ok(h.view.last().fan.lead, '다 확인하지 못했다고 말한다');
});

const pressBackup = h => async () => { h.face.handle('room-go', 'backup'); await settle(); assert.equal(h.room().prog, 'backup'); h.face.handle('backup-open', 'restore'); await settle(3); };
async function backupFace(t) {
  let answer = null;
  const SAFE = { ok: true, available: true, view: 'status', status: { state: 'safe', folders: 3, writer: true }, engine: { installed: true, version: '0.8.0', host: true }, install: { phase: 'idle' }, feed: {} };
  const h = await enter(t, { solioBackup: { snapshot: async () => SAFE, open: () => new Promise(r => { answer = r; }), start: async () => ({ ok: true }), onChanged: () => () => {} } });
  return { h, press: pressBackup(h), answer: async v => { answer(v); await settle(); } };
}
test('GH2: 늦게 온 백업 답이 다른 방으로 간 사람을 백업 방으로 끌고 오지 않는다', async t => {
  const { h, press, answer } = await backupFace(t);
  await press();
  h.face.handle('room-go', 'oneclick'); await settle();
  await answer({ ok: true, view: true });
  assert.equal(h.room().prog, 'oneclick');
});

test('GH2: 앞 계정이 누른 백업의 늦은 실패를 새 계정에 말하지 않는다', async t => {
  const { h, press, answer } = await backupFace(t), FAIL = { ok: false, code: 'FAILED' }, scene = () => JSON.stringify(h.room());
  const said = backupActionNotice(FAIL);
  await press(); await answer(FAIL);
  assert.ok(said && scene().includes(said), '같은 계정에는 까닭을 말한다');
  await press();
  h.face.setState(signedIn(OTHER, 2)); await settle();
  h.face.handle('room-go', 'backup'); await settle();
  assert.equal(h.room().prog, 'backup');
  await answer(FAIL);
  assert.ok(!scene().includes(said));
});

test('GH3: 창이 숨었거나 Workspace 닫기를 묻는 중이면 화면 공유 물음을 바로 거절한다', async t => {
  const answers = []; let ask = null, changed = null, open = false, closed = null;
  const set = v => { open = v; changed?.({ open: v }); };
  const embed = { place: async () => ({ ok: true, open }), state: async () => ({ open }), focus: async () => ({ ok: true }), open: async () => { set(true); return { ok: true }; },
    close: () => new Promise(r => { closed = r; }), onChanged: fn => { changed = fn; return () => {}; }, onEvent: () => () => {}, onShareAsk: fn => { ask = fn; return () => {}; }, answerShare: async v => { answers.push(v); return { ok: true }; } };
  const h = await enter(t, { workspaceEmbed: embed, onEnter: () => ({ ok: true, action: 'workspace', workspace: { status: 'resolved', destinations: ['/', '/pulse-app/'], unavailable: [] } }), onOpenSpace: d => { set(true); return { ok: true, destination: d }; } });
  h.face.handle('continue-personal'); await settle();
  h.face.handle('open-switch'); await settle(); h.face.handle('go', 'workspace'); await settle();
  const items = [{ name: '화면 1', kind: 'screen', thumb: '' }];
  ask({ id: 1, items }); await settle(3);
  assert.deepEqual(answers, [], '보이는 방에서는 묻는다');
  h.view.hidden = true;
  ask({ id: 2, items }); await settle(3);
  assert.deepEqual(answers.at(-1), { id: 2, pick: null });
  h.view.hidden = false;
  h.face.handle('band-close'); await settle(3);
  ask({ id: 3, items }); await settle(3);
  assert.deepEqual(answers.at(-1), { id: 3, pick: null });
  closed({ outcome: 'kept' }); await settle();
  ask({ id: 4, items }); await settle(3);
  assert.equal(answers.at(-1).id, 3, '남기기로 했으면 다시 물을 수 있다');
});

test('GH4: 사무실 방이 없는 회원에게 사무실 동작은 거짓을 돌려주고, 있으면 그대로 연다', async t => {
  const h = await enter(t);
  for (const kind of ['office-add', 'office-idea', 'office-feature']) assert.equal(h.face.handle('oneclick-run', { kind, feature: 'oss' }), false, kind);
  const board = { ok: true, available: true, state: officeState(), departments: [], assignments: {}, settings: { view: 'tilted', manualCap: null }, roots: { claude: [], codex: [], added: [] }, pc: { cores: 8, totalMemGb: 16, freeMemGb: 8, cpuPercent: 10 }, hooks: { on: false, available: false }, readAt: Date.now(), tasking: { tasks: [] } };
  const o = await enter(t, { office: { snapshot: async () => board, watch: async () => ({ ok: true }), seen: async () => ({ ok: true }), onChanged: () => () => {} } });
  assert.equal(o.face.handle('oneclick-run', { kind: 'office-add' }), true);
  await settle();
  assert.equal(o.room().prog, 'office');
});

test('A1: 사무실 방이 없으면 다른 방에서 부른 사무실 동작이 있던 방을 바꾸지 않는다', async t => {
  const h = await enter(t);
  for (const room of ['more', 'setup']) {
    h.face.handle('room-go', room); await settle();
    const was = h.room().prog;
    assert.notEqual(was, 'oneclick', room + ': 오늘이 아닌 방에서 시작한다');
    for (const kind of ['office-add', 'office-idea', 'office-feature']) {
      assert.equal(h.face.handle('oneclick-run', { kind, feature: 'oss' }), false, kind);
      await settle(3);
      assert.equal(h.room().prog, was, room + ' ' + kind);
    }
  }
});

/* 카드에서 부르는 길(anywhere)은 조각만 실어 본다 */
function backupCore() {
  const answers = [], opened = [];
  const core = { view: {}, now: () => 1, readApi: { backup: { open: () => new Promise(r => answers.push(r)) } }, space: 'solio', prog: 'oneclick', navSeq: 1, todo: { open: false }, account: ACCOUNT,
    clientMode: () => 'app', machine: { read: () => ({ accountKey: core.account }) }, reads: { backup: { seq: 1 } }, syncRead() {}, render() {}, showProgram: name => { opened.push(name); core.prog = name; } };
  installNativeViews(core);
  return { core, answers, opened, press: () => core.backupAction('backup-open', 'restore', { anywhere: true }) };
}
test('GA3: 카드에서 연 백업의 늦은 답은 자리를 지킨 사람만 백업 방으로 데려간다', async () => {
  const VIEW = { ok: true, view: true };
  const run = async change => { const b = backupCore(), done = b.press(); change(b); b.answers[0](VIEW); return { res: await done, opened: b.opened }; };
  assert.deepEqual(await run(() => {}), { res: VIEW, opened: ['backup'] }, '그대로 있으면 연다');
  for (const [name, change] of [['이동 번호', b => { b.core.navSeq += 1; }], ['오브제로 옮긴 방', b => { b.core.prog = 'visits'; }]])
    assert.deepEqual(await run(change), { res: { ok: true, view: false }, opened: [] }, name);
  assert.deepEqual((await run(b => { b.core.account = OTHER; })).opened, [], '계정이 바뀌었다');
  // 처음 안내에서 누르면 안내가 닫히며 오늘이 선다. 그것은 사람이 옮긴 것이 아니다
  const f = backupCore();
  Object.assign(f.core, { prog: 'subs', todo: { open: true } });
  const done = f.press();
  Object.assign(f.core, { prog: 'oneclick', todo: { open: false } });
  f.answers[0](VIEW); await done;
  assert.deepEqual(f.opened, ['backup']);
});

test('GA3: 먼저 누른 백업 동작의 늦은 답이 나중에 누른 동작의 알림을 덮지 않는다', async () => {
  const b = backupCore(), first = b.press(), second = b.press();
  b.answers[1]({ ok: false, code: 'FAILED' }); await second;
  const said = b.core.backupNotice;
  assert.ok(said?.text);
  b.answers[0]({ ok: true, view: true }); await first;
  assert.equal(b.core.backupNotice, said);
  assert.deepEqual(b.opened, []);
});

test('GA1: 백업 답의 view는 자리를 지킨 정상 출구에서만 남고, 어떤 이른 반환에서도 거둔다', async () => {
  const run = async (change, opts) => {
    const b = backupCore(), done = b.core.backupAction('backup-open', 'restore', { anywhere: true, ...opts });
    change(b); b.answers[0]({ ok: true, view: true });
    return { res: await done, opened: b.opened };
  };
  const dispose = b => { b.core.disposed = true; }, swap = b => { b.core.account = OTHER; }, move = b => { b.core.navSeq += 1; };
  const ANY = { anySpace: true };
  for (const [name, change, opts, view, opened] of [
    ['그대로 있음', () => {}, {}, true, ['backup']],
    ['화면이 끝남', dispose, {}, false, []],
    ['계정 전환', swap, {}, false, []],
    ['방 이동', move, {}, false, []],
    ['새 누름에 밀림', b => { void b.press(); }, {}, false, []],
    ['설정 방, 화면이 끝남', dispose, ANY, false, []],
    ['설정 방, 계정 전환', swap, ANY, false, []],
    ['설정 방, 방 이동', move, ANY, true, []],
  ]) assert.deepEqual(await run(change, opts), { res: { ok: true, view }, opened }, name);
});

/* 오늘 목록에서 그 글의 단추가 있는 줄을 골라 누른다 */
function pressCard(h, label) {
  const tap = id => h.face.handle('today-list', { act: 'c', id });
  for (const r of Object.values(h.room().today.bands).flatMap(b => b.rows)) {
    const a = tap('row:' + r.id) && h.room().today.detail?.acts?.find(x => x.label === label);
    if (a) return tap('act:' + a.id);
  }
  return false;
}
test('GA2: 카드에서 누른 답이 방 안 화면을 열었으면 백업 방으로 한 번 가고, 옮긴 사람은 그대로 둔다', async t => {
  for (const [move, want] of [[false, 'backup'], [true, 'subs']]) {
    let answer = null;
    const snapshot = async () => ({ ok: true, available: true, view: 'needs-setup', status: null, engine: { installed: true, version: '0.8.0', host: true }, install: { phase: 'idle' }, feed: {}, room: null });
    const h = await enter(t, { solioBackup: { snapshot, start: () => new Promise(r => { answer = r; }), onChanged: () => () => {} } });
    assert.equal(pressCard(h, '보호 시작'), true);
    await settle();
    if (move) { h.face.handle('room-go', 'subs'); await settle(); }
    answer({ ok: true, view: true }); await settle();
    assert.equal(h.room().prog, want);
  }
});

test('GA2: 시작의 답을 기다리다 자리를 옮긴 사람은 뒤늦게 열린 화면이 백업 방으로 데려가지 않는다', async t => {
  const OPEN = { open: true, topic: 'start', host: 'ready', code: null, ui: 'ok', ready: true };
  for (const [name, move, want] of [['그대로 있음', false, 'backup'], ['방 이동', true, 'subs']]) {
    let room = null, answer = null, changed = null;
    const snapshot = async () => ({ ok: true, available: true, view: 'needs-setup', status: null, engine: { installed: true, version: '0.8.0', host: true }, install: { phase: 'idle' }, feed: {}, room });
    const h = await enter(t, { solioBackup: { snapshot, start: () => new Promise(r => { answer = r; }), onChanged: fn => { changed = fn; return () => {}; } } });
    assert.equal(pressCard(h, '보호 시작'), true);
    await settle();
    assert.ok(answer, name + ': 시작을 불렀다');
    if (move) { h.face.handle('room-go', 'subs'); await settle(); }
    // 답보다 먼저 온 바뀜 알림도 옮긴 사람을 데려가지 않는다
    room = OPEN; changed({ type: 'changed' }); await settle();
    if (move) assert.equal(h.room().prog, 'subs', name + ': 답 전');
    // 실제 본체의 시작은 view 없이 답한다
    answer({ ok: true }); await settle();
    changed({ type: 'changed' }); await settle();
    assert.equal(h.room().prog, want, name);
  }
});

/* ── 사무실 최신화 단계 ── */
const REPLY = { feature: 'auto-reply', deptId: 'm' }, SCOUT = { feature: 'competitors', deptId: 'm' };
function sweepCore(steps, over = {}) {
  const read = result => ({ account: ACCOUNT, result });
  const core = {
    now: () => ++core.clock, clock: 1, subs: null, disposed: false, readApi: {}, sweepSeqs: { office: 1, checkup: 0 }, officeRefresh: {}, officeRefreshFail: {}, rsi: {},
    sweeps: { office: { phase: 'running', steps, results: {}, account: ACCOUNT, auto: true } }, machine: { read: () => ({ accountKey: ACCOUNT }) },
    reads: { office: read({ ok: true }), bizplan: read({ ok: true }), visits: read({ ok: true }), rsi: read({ ok: true }), health: read(null) },
    extra: { site: { snap: { ok: true, checkedAt: 1 } }, inspect: {} }, desk: { account: ACCOUNT, lastGot: [] }, wants: [REPLY, SCOUT],
    render() {}, sweepAlive: () => true, prefersReducedMotion: () => true, isHidden: () => false, sweepPause: async () => {},
    sweepWait: async fn => { try { return { value: await fn() }; } catch { core.sweepCtx.miss = true; return { error: true }; } },
    sweepMiss() { core.sweepCtx.miss = true; }, syncRead: async k => core.reads[k].result, deskRead: async () => core.desk.lastGot, deskWants: () => core.wants,
    extraRead: async k => core.extra[k]?.snap ?? null, extraOf: k => core.extra[k].snap, readScenes: () => ({}), programsFor: () => [{ key: 'visits' }], readScene: k => ({ visible: true, problem: core.reads[k].result?.bad === true }),
    todayNext() {}, extraNext() {}, ...over,
  };
  installOfficeSweep(core);
  return { core, run: () => core.sweepRun('office', 1, ACCOUNT), of: key => core.sweepShown(ACCOUNT, 'office').results[key] };
}
const got = (reply, scout) => [{ ...REPLY, snap: reply }, { ...SCOUT, snap: scout }];
const featureSnapshot = async () => ({});

test('GI1: 시스템 건강은 재기 뒤의 다시 읽기를 한 번만 하고, 그 판이 온 뒤에 판정한다', async () => {
  let reads = 0, loading = null;
  const { core, run, of } = sweepCore(['rsi'], { readApi: { rsi: { refresh: async () => ({ ok: true }) } } });
  // reads.mjs의 규칙: 읽는 중에 again만 주면 기다릴 것 없이 undefined를 준다
  core.syncRead = (k, { force = false } = {}) => { if (loading && !force) return undefined; reads += 1; loading = settle(6).then(() => { loading = null; return (core.reads.rsi.result = { ok: true, bad: true }); }); return loading; };
  await run();
  assert.deepEqual([reads, of('rsi')], [1, 'warn'], '새 판의 문제를 옛 정상 판으로 덮지 않는다');
});

test('GI2: 사업 조사와 답장 초안의 경고는 깨진 곁 판이 회복되어야 걷힌다', async () => {
  const OK = { ok: true };
  for (const [key, bad, main] of [['biz', got(OK, { ok: true, broken: true }), 'bizplan'], ['biz', got(OK, null), 'bizplan'], ['todo', got({ ok: false }, OK), 'office']]) {
    const { core, run, of } = sweepCore([key], { readApi: { office: { featureSnapshot }, bizplan: {} } });
    core.desk.lastGot = bad;
    await run();
    assert.equal(of(key), 'warn');
    core.reads[main].result = { ok: true };
    assert.equal(of(key), 'warn', key + ': 주 판만 새로 와서는 걷지 않는다');
    core.desk.lastGot = got(OK, OK);
    assert.equal(of(key), 'done', key + ': 곁 판까지 정상이면 걷는다');
  }
  // 주 판을 읽지 못해 남은 경고는 주 판이 새로 와야 걷힌다
  const { core, run, of } = sweepCore(['biz'], { readApi: { office: { featureSnapshot }, bizplan: {} } });
  core.desk.lastGot = got(OK, OK);
  core.syncRead = async () => null;
  await run();
  assert.equal(of('biz'), 'warn');
  core.reads.bizplan.result = { ok: true };
  assert.equal(of('biz'), 'done');
});

test('GI2: 방문자 분석을 읽지 못한 경고는 사이트 판만 새로 와서는 걷히지 않는다', async () => {
  const { core, run, of } = sweepCore(['site'], { readApi: { visits: {} }, siteProbeApi: { run: async () => ({ ok: true }) } });
  core.reads.visits.result = { ok: false };
  await run();
  assert.equal(of('site'), 'warn');
  // 읽지 못한 방문자 분석은 방 목록에서도 빠진다
  core.programsFor = () => [];
  core.extra.site.snap = { ok: true, checkedAt: 1e6 };
  assert.equal(of('site'), 'warn');
  core.reads.visits.result = { ok: true };
  assert.equal(of('site'), 'done');
});

test('GA1: 방문자 분석을 읽는 중에 시작한 사이트 점검은 새 답을 기다려 판정한다', async () => {
  const make = answer => {
    const s = sweepCore(['site'], { readApi: { visits: {} }, siteProbeApi: { run: async () => ({ ok: true }) } });
    // reads.mjs의 규칙: 읽는 중에 again만 주면 표시만 남기고 undefined를 준다
    s.core.syncRead = (k, { force = false } = {}) => (force ? settle(6).then(() => { if (answer) s.core.reads.visits.result = answer; return answer; }) : undefined);
    return s;
  };
  for (const [answer, want] of [[{ ok: true }, 'done'], [{ ok: false }, 'warn'], [null, 'warn']]) {
    const { core, run, of } = make(answer);
    await run();
    assert.equal(of('site'), want, JSON.stringify(answer));
    if (want === 'done') continue;
    core.extra.site.snap = { ok: true, checkedAt: 1e6 };
    assert.equal(of('site'), 'warn', '사이트 판만 새로 와서는 걷지 않는다');
    core.reads.visits.result = { ok: true };
    assert.equal(of('site'), 'done');
  }
});

/* ── 줄 안쪽 그리기. 쓰는 만큼만 갖춘 가짜 DOM이다 ── */
function dom() {
  const kebab = k => 'data-' + k.replace(/[A-Z]/g, m => '-' + m.toLowerCase());
  class El {
    constructor(tag) {
      this.tagName = tag.toUpperCase(); this.at = new Map(); this.style = { setProperty() {} }; this.value = ''; this.hidden = false; this.nodeType = 1;
      for (const [k, v] of [['kids', []], ['parentElement', null]]) Object.defineProperty(this, k, { value: v, writable: true, enumerable: false });
      this.dataset = new Proxy({}, { get: (_, k) => (typeof k === 'string' ? this.at.get(kebab(k)) : undefined), set: (_, k, v) => { this.at.set(kebab(k), String(v)); return true; }, deleteProperty: (_, k) => { this.at.delete(kebab(k)); return true; } });
      const list = () => this.className.split(/\s+/).filter(Boolean);
      this.classList = { contains: c => list().includes(c), add: c => { if (!list().includes(c)) this.className += ' ' + c; }, remove: c => { this.className = list().filter(x => x !== c).join(' '); },
        toggle: (c, on = !list().includes(c)) => { this.classList[on ? 'add' : 'remove'](c); return on; } };
    }
    get className() { return this.at.get('class') || ''; } set className(v) { this.at.set('class', v); }
    get children() { return this.kids.filter(k => k instanceof El); } get childNodes() { return this.kids; }
    get firstElementChild() { return this.children[0] || null; }
    get nextElementSibling() { const s = this.parentElement?.children || []; return s[s.indexOf(this) + 1] || null; }
    get previousElementSibling() { const s = this.parentElement?.children || []; return s[s.indexOf(this) - 1] || null; }
    get isConnected() { let n = this; while (n.parentElement) n = n.parentElement; return n === doc.body; }
    get textContent() { return this.kids.map(k => (k instanceof El ? k.textContent : k)).join(''); } set textContent(v) { this.replaceChildren(...(v ? [String(v)] : [])); }
    put(i, xs) { for (const x of xs) if (x instanceof El) { x.remove(); x.parentElement = this; } this.kids.splice(i, 0, ...xs); }
    append(...xs) { this.put(this.kids.length, xs); } insertBefore(x, ref) { if (x !== ref) { x.remove(); this.put(ref ? this.kids.indexOf(ref) : this.kids.length, [x]); } }
    after(...xs) { this.parentElement.put(this.parentElement.kids.indexOf(this) + 1, xs); }
    replaceChildren(...xs) { for (const k of this.children) k.remove(); this.kids = []; this.append(...xs); }
    remove() { const p = this.parentElement; if (p) { p.kids = p.kids.filter(k => k !== this); this.parentElement = null; if (doc.activeElement && this.contains(doc.activeElement)) doc.activeElement = doc.body; } }
    contains(n) { while (n) { if (n === this) return true; n = n.parentElement; } return false; }
    setAttribute(k, v) { this.at.set(k, String(v)); } getAttribute(k) { return this.at.get(k) ?? null; } removeAttribute(k) { this.at.delete(k); }
    focus() { doc.activeElement = this; }
    matches(sel) { return sel.split(',').some(one => { const s = one.trim().split(/\s+/).at(-1); return [...s.matchAll(/^[a-z]+|\.[\w-]+|\[([\w-]+)(?:="([^"]*)")?\]/g)].every(m => (m[1] ? this.at.has(m[1]) && (m[2] === undefined || this.at.get(m[1]) === m[2]) : m[0][0] === '.' ? this.classList.contains(m[0].slice(1)) : this.tagName === m[0].toUpperCase())); }); }
    closest(sel) { let n = this; while (n) { if (n.matches(sel)) return n; n = n.parentElement; } return null; }
    querySelectorAll(sel) { if (sel.startsWith(':scope > ')) return this.children.filter(c => c.matches(sel.slice(9))); return this.children.flatMap(c => [...(c.matches(sel) ? [c] : []), ...c.querySelectorAll(sel)]); }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  }
  const doc = { createElement: tag => new El(tag) };
  doc.body = new El('body'); doc.activeElement = doc.body;
  return doc;
}
function roomsCore() {
  const doc = dom(), sent = [], box = doc.createElement('div');
  doc.body.append(box);
  const core = {
    root: doc.body, doc, asideBoxes: [], app: { asides: {} }, onAction: (_, p) => { sent.push(p); }, stale: new Map(), moreKeys: new WeakMap(), applied: { open: {}, close: {}, focus: {} }, liveSeq: 0, fldSeq: 0, disposed: false,
    el: (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; }, setText: (n, v) => { if (n.textContent !== (v || '')) n.textContent = v || ''; },
    setMore: (b, on) => { b.classList.toggle('opened', on); }, openVis: b => { b.classList.add('opened'); }, focusEl() {}, reduced: () => true,
    setUnavailable: (b, off) => { if (off) b.setAttribute('aria-disabled', 'true'); else b.removeAttribute('aria-disabled'); },
  };
  installViewRooms(core);
  return { core, doc, box, sent };
}
const scene = (live, off) => [{ key: 'k', nm: '줄', more: [['fld', '이름', '', '', 'name'], ['live', live], ['acts', [['저장', 'save', 'k', 'enter' + (off ? ' off' : '')]]]] }];

test('GL1: 칸에 쓰는 동안 바뀐 저장 단추의 사용 가능 상태를 바로 따른다', () => {
  const { core, box, sent } = roomsCore();
  const draw = off => core.putRows(box, scene('', off), 'x'), save = () => box.querySelector('[data-room-act]');
  draw(true);
  const input = box.querySelector('input');
  input.focus(); input.value = '새 이름';
  draw(false);
  assert.equal(box.querySelector('input'), input, '쓰던 칸은 그대로다');
  core.roomAct(save());
  assert.deepEqual(sent.map(p => [p.act, p.fields.name]), [['save', '새 이름']], '가능해진 저장을 버리지 않는다');
  draw(true);
  core.roomAct(save());
  assert.equal(sent.length, 1, '처음 장면으로 돌아와 막힌 동작은 보내지 않는다');
});

test('GA2: 칸에 쓰는 동안 장면에서 사라진 동작은 누를 수 없고, 돌아오면 다시 누를 수 있다', () => {
  const { core, box, sent } = roomsCore();
  const draw = off => core.putRows(box, scene('', off), 'x'), save = () => box.querySelector('[data-room-act]');
  draw(true);
  const input = box.querySelector('input');
  input.focus(); input.value = '새 이름';
  draw(false);
  core.putRows(box, scene('', false).map(r => ({ ...r, more: r.more.filter(x => x[0] !== 'acts') })), 'x');
  assert.equal(box.querySelector('input'), input);
  core.roomAct(save());
  assert.equal(sent.length, 0, '사라진 저장을 보내지 않는다');
  draw(false);
  core.roomAct(save());
  assert.equal(sent.length, 1);
});

test('GL2: 칸에 쓰는 동안 알림이 떴다 사라지면 화면에서도 사라진다', () => {
  const { core, box } = roomsCore();
  const draw = live => core.putRows(box, scene(live, false), 'x'), said = () => box.querySelector('.more-live').textContent;
  draw('');
  box.querySelector('input').focus();
  draw('저장했습니다.');
  assert.equal(said(), '저장했습니다.');
  draw('');
  assert.equal(said(), '');
});

function officeCore() {
  const { core, doc } = roomsCore();
  // 사무실 그리기는 자리가 많다. 줄을 담는 세 칸만 진짜로 두고 나머지는 부르면 아무 일도 하지 않는 자리로 채운다
  const none = () => new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : undefined), apply: () => undefined });
  const quiet = new Proxy({}, { get: () => none() }), app = new Proxy({}, { get: (o, k) => (o[k] ??= doc.createElement('div')) });
  Object.assign(core, { app, win: {}, $: () => app.any, featureViews: [], officeFloor: quiet, officeTasks: quiet, tourView: quiet, bizView: quiet, ossView: quiet, ideaView: null,
    taskHost: app.taskHost, tourHost: app.tourHost, handoffBubble: app.bubble, featureHost: app.featureHost, ossHost: app.ossHost, sound: quiet, arrive() {} });
  installViewOffice(core);
  return { core, doc, app };
}
test('GL3: 이미 따른 옛 초점 요청이 남아 있어도 새로 온 여닫기 요청은 제 칸의 줄을 연다', () => {
  const { core, doc, app } = officeCore();
  const chat = { sel: 'all', contacts: [], head: {}, composer: {}, center: [], side: [{ key: 'cap', nm: '수용 인원', more: [] }], addOpen: true };
  const v = { visible: true, chat, rows: [{ key: 'add', nm: '부서 더하기', more: [['fld', '이름', '', '', 'name']] }], focus: { key: 'add', field: 'name', seq: 1 } };
  core.renderOffice(v, true);
  assert.equal(doc.activeElement.dataset.f, 'name', '더하기 칸에 초점이 간다');
  core.renderOffice({ ...v, opening: { key: 'cap', seq: 2 } }, true);
  assert.ok(app.offRows.querySelector('[data-key="cap"]').classList.contains('opened'));
});

test('GA4: 아직 서지 않은 줄의 요청은 줄이 선 장면에서 한 번 따른다', () => {
  const { core, app } = officeCore();
  const cap = { key: 'cap', nm: '수용 인원', more: [['fld', '수', '', '', 'cap']] }, row = () => app.offRows.querySelector('[data-key="cap"]');
  const v = (side, req) => ({ visible: true, chat: { sel: 'all', contacts: [], head: {}, composer: {}, center: [], side }, rows: [], ...req });
  for (const [name, req] of [['펼침', { opening: { key: 'cap', seq: 1 } }], ['초점', { focus: { key: 'cap', field: 'cap', seq: 1 } }]]) {
    core.renderOffice(v([], req), true);
    core.renderOffice(v([cap], req), true);
    assert.ok(row().classList.contains('opened'), name);
    core.setMore(row(), false);
    core.renderOffice(v([cap], req), true);
    assert.ok(!row().classList.contains('opened'), name + ': 같은 번호를 두 번 따르지 않는다');
    core.renderOffice(v([], {}), true);
  }
  // 접기
  core.renderOffice(v([], { closing: { key: 'cap', seq: 1 } }), true);
  core.renderOffice(v([cap], {}), true);
  core.setMore(row(), true);
  core.renderOffice(v([cap], { closing: { key: 'cap', seq: 1 } }), true);
  assert.ok(!row().classList.contains('opened'), '접기');
});
