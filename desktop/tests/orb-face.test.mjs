// 검정 구 얼굴의 컨트롤러 시험(PC 클라이언트 1단계, 1단계_구현설계.md 15절).
// 컨트롤러를 기록용 가짜 화면으로 돌린다. 화면이 받은 장면과 움직임을 차례로 적어 두고,
// 옮기기 설계 「이어받는 로그인 동작」의 뜻(복원하는 동안 글 0, 묻는 화면을 거치지 않음, 배정 하나는 바로, 둘은 고르기 한 번, 구 지키기와 풀기)을 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createOrbFaceController, faceSentence, ORB_RETURNING_KEY, SOLIO_TODO_KEY, sanitizeInviteFeedback, unconfiguredReason, workspaceLead } from '../renderer/orb-face.mjs';
import { ROOM_TIMING, UNIFIED_BK_TIMEOUT_MS, UNIFIED_SAY } from '../renderer/orb-rooms.mjs';
import { officeState, officeReduce } from '../renderer/office-model.mjs';

const ACCOUNT = '20000000-0000-4000-8000-000000000002';
const OTHER = '60000000-0000-4000-8000-000000000006';
const tick = () => new Promise(resolve => setImmediate(resolve));
const pause = () => new Promise(resolve => setTimeout(resolve, 2));
// 컨트롤러의 타이머는 시험에서 0ms로 돈다. setImmediate만으로는 1ms 타이머 차례가 오지 않아 실제 타이머를 섞는다
async function settle(n = 12) { for (let i = 0; i < n; i++) { await tick(); if (i % 3 === 2) await pause(); } }

function fakeView() {
  const root = { dataset: {} };
  let invite = '';
  const view = {
    root,
    log: [],
    scenes: [],
    render(scene) { view.scenes.push(scene); root.dataset.portalState = scene.phase; },
    intro(kind) { view.log.push(['intro', kind]); return Promise.resolve(); },
    hurryIntro() { view.log.push(['hurry']); },
    move(pose) { view.log.push(['move', pose]); return Promise.resolve(); },
    dive(space) { view.log.push(['dive', space]); return Promise.resolve(); },
    arrive(space, sig) { view.log.push(['arrive', space, sig]); return Promise.resolve(); },
    getInviteValue: () => invite,
    setInviteValue(value) { invite = value; },
    type(value) { invite = value; },
    isHidden: () => false,
    prefersReducedMotion: () => false,
    emitState() {},
    dispose() {},
    last: () => view.scenes.at(-1),
    layers: () => view.scenes.map(s => s.layer),
    moves: () => view.log.filter(e => e[0] === 'move').map(e => e[1]),
  };
  return view;
}

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return { getItem: k => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: k => map.delete(k), map };
}

function harness(t, { options = {}, storage = memoryStorage(), initial = { status: 'restoring' }, env: envOver = {} } = {}) {
  const view = fakeView();
  const timers = [];
  const calls = [];
  const record = (name, fn) => (...args) => { calls.push([name, ...args]); return fn ? fn(...args) : { ok: true }; };
  const opts = {
    initialState: initial,
    onSignIn: record('signIn'),
    onSignUp: record('signUp'),
    onCancelSignIn: record('cancelSignIn'),
    onRetry: record('retry'),
    onSwitchAccount: record('switchAccount'),
    onEnter: record('enter', () => ({ ok: true, action: 'purpose', purposeMode: 'existing' })),
    onEnterDefault: record('enterDefault'),
    onSelectWorkspace: record('selectWorkspace'),
    onRetryWorkspace: record('retryWorkspace'),
    onContinuePersonal: record('continuePersonal', () => ({ ok: true, action: 'purpose', purposeMode: 'existing' })),
    onInvite: record('invite'),
    onCancelInvite: record('cancelInvite'),
    onOpenSpace: record('openSpace', dest => ({ ok: true, destination: dest })),
    onOpenLegacy: record('openLegacy'),
    onSignOut: record('signOut'),
    ...options,
  };
  const env = {
    storage,
    setTimeout: (fn, ms) => { timers.push(ms); return setTimeout(fn, 0); },
    clearTimeout: id => clearTimeout(id),
    setInterval: () => 0,
    clearInterval: () => {},
    ...envOver,
  };
  const face = createOrbFaceController({ view, options: opts, env });
  t.after(() => face.dispose());
  return { face, view, calls, timers, storage, names: () => calls.map(c => c[0]) };
}

const signedIn = (accountKey = ACCOUNT, generation = 1) => ({ status: 'signed-in', accountKey, generation });

test('솔리오에서 로그인한 회원이 견적 비서 단추를 눌러야 업무 메일 창을 연다',async t=>{
  let opened=0;
  const h=harness(t,{storage:memoryStorage({[ORB_RETURNING_KEY]:'1'}),options:{onOpenEstimate:async()=>{opened++;return {ok:true};}}});
  await settle();
  assert.equal(h.face.handle('open-estimate'),false);
  h.face.setState(signedIn());await settle();
  assert.equal(h.view.last().room.canOpenEstimate,true);
  assert.equal(opened,0);
  assert.equal(h.face.handle('open-estimate'),true);await settle();
  assert.equal(opened,1);
});

test('펼침 끝의 PATH는 별 없이 한 줄이고, 고르면 구는 그대로 두고 브라우저로 PATH 앱을 연다', async t => {
  const calls = [];
  let answer = { ok: true };
  const h = harness(t, { storage: memoryStorage({ [ORB_RETURNING_KEY]: '1' }), options: { onOpenPath: async () => { calls.push('path'); return answer; } } });
  await settle();
  h.face.setState(signedIn());
  await settle();
  h.face.handle('open-switch');
  await settle();
  const fan = h.view.last().fan;
  assert.deepEqual(fan.names.map(n => n.space), ['solio', 'path']);
  assert.deepEqual(fan.names.at(-1), { space: 'path', label: 'PATH', desc: '한국 유학 준비 · 브라우저로 엽니다', current: false });
  assert.ok(!h.view.last().places.includes('path'), 'PATH is not a star on the orb');
  h.face.handle('go', 'path');
  await settle();
  assert.deepEqual(calls, ['path']);
  assert.equal(h.view.last().space, 'solio', 'the orb stays in Solio');
  assert.equal(h.view.last().fan.open, false);
  answer = { ok: false, code: 'PUBLIC_APP_OPEN_FAILED' };
  h.face.handle('open-switch');
  await settle();
  h.face.handle('go', 'path');
  await settle();
  assert.equal(h.view.last().fan.open, true);
  assert.match(h.view.last().fan.error, /PATH를 브라우저로 열지 못했습니다/);
});

test('PATH는 여는 길이 없으면 펼침에 서지 않는다', async t => {
  const h = harness(t, { storage: memoryStorage({ [ORB_RETURNING_KEY]: '1' }) });
  await settle();
  h.face.setState(signedIn());
  await settle();
  h.face.handle('open-switch');
  await settle();
  assert.deepEqual(h.view.last().fan.names.map(n => n.space), ['solio']);
});

test('PULSE 초대 손님의 펼침에는 여는 길이 있어도 PATH가 서지 않는다(PC 0.5.14 카본 A1 · Fable F2)', async t => {
  const e = pulseEmbed();
  const h = harness(t, { initial: { status: 'signed-out' }, options: { embed: e.embed, onOpenPath: async () => ({ ok: true }), onInvite: () => { e.setOpen(true); return { ok: true, state: 'received', destination: '/pulse-app/' }; } } });
  await settle();
  h.view.type('https://workspace.synk.im/pulse-app/#invite=SyntheticInvite_1234567890');
  h.face.handle('invite-submit');
  await settle();
  assert.equal(h.view.last().space, 'pulse');
  h.face.handle('open-switch'); await settle();
  assert.deepEqual(h.view.last().fan.names.map(n => n.space), ['pulse']);
});

test('PATH 열기 실패가 늦게 오면, 그사이 연 설정 방은 그대로 두고 펼침을 열지 않는다(PC 0.5.14 Fable F3)', async t => {
  let fail;
  const h = harness(t, { storage: memoryStorage({ [ORB_RETURNING_KEY]: '1' }), options: { onOpenPath: () => new Promise(resolve => { fail = () => resolve({ ok: false, code: 'PUBLIC_APP_OPEN_FAILED' }); }) } });
  await settle();
  h.face.setState(signedIn());
  await settle();
  h.face.handle('open-switch'); await settle();
  h.face.handle('go', 'path'); await settle();
  assert.equal(h.view.last().fan.open, false);
  h.face.handle('open-switch'); await settle();
  h.face.handle('foot', 'settings'); await settle();
  const before = h.view.last();
  assert.equal(before.fan.open, false);
  fail(); await settle();
  const after = h.view.last();
  assert.equal(after.fan.open, false, 'the fan does not open over the settings room');
  assert.equal(after.fan.error || '', '');
  assert.ok(before.rooms?.settings, 'the settings room is open');
  assert.ok(after.rooms?.settings, 'the settings room stays open');
});

test('PATH 열기 실패가 늦게 오면, 그사이 옮긴 공간에서는 말하지 않는다(PC 0.5.14 검수 pc-path-followups Fable F1)', async t => {
  let fail;
  const { h } = await enteredWithBoth(t, { onOpenPath: () => new Promise(resolve => { fail = () => resolve({ ok: false }); }) });
  h.face.handle('open-switch'); await settle();
  h.face.handle('go', 'path'); await settle();
  h.face.handle('open-switch'); await settle();
  h.face.handle('go', 'workspace'); await settle();
  assert.equal(h.view.last().space, 'workspace');
  fail(); await settle();
  const last = h.view.last();
  assert.equal(last.space, 'workspace', 'Workspace stays');
  assert.equal(last.fan.open, false, 'the fan does not open over Workspace');
  assert.doesNotMatch(last.fan.error || '', /PATH/);
});

test('PATH 열기 실패가 늦게 오면, 다른 일이 도는 동안에는 말하지 않는다(PC 0.5.14 검수 pc-path-followups Fable F1)', async t => {
  let fail;
  const h = harness(t, { storage: memoryStorage({ [ORB_RETURNING_KEY]: '1' }), options: {
    onEnter: () => ({ ok: true, action: 'purpose', purposeMode: 'existing', destinations: [], assignmentCheck: { status: 'unavailable' } }),
    onRecheckSpaces: () => new Promise(() => {}),
    onOpenPath: () => new Promise(resolve => { fail = () => resolve({ ok: false }); }),
  } });
  await settle(); h.face.setState(signedIn()); await settle();
  h.face.handle('open-switch'); await settle();
  h.face.handle('go', 'path'); await settle();
  h.face.handle('open-switch'); await settle();
  h.face.handle('foot', 'recheck-spaces'); await settle();
  fail(); await settle();
  const last = h.view.last();
  assert.doesNotMatch(last.fan.error || '', /PATH/, 'the fan does not say it while the recheck runs');
  assert.doesNotMatch(JSON.stringify(last.room || {}), /PATH를 브라우저로/, 'the room error line does not say it either');
});

test('an existing account goes from the first orb to Solio with no text and no ask scene', async t => {
  const h = harness(t, { storage: memoryStorage({ [ORB_RETURNING_KEY]: '1' }) });
  await settle();
  assert.equal(h.face.getState().phase, 'welcome');
  h.face.setState(signedIn());
  await settle();
  assert.deepEqual(h.view.log.find(e => e[0] === 'intro'), ['intro', 'back'], 'returning PCs use the short opening');
  assert.equal(h.face.getState().phase, 'entered');
  assert.ok(!h.view.layers().includes('ask'), 'no ask scene for a restored account');
  assert.ok(!h.view.layers().includes('switch'));
  assert.ok(!h.view.moves().includes('ask'));
  assert.deepEqual(h.names().filter(n => n === 'enter' || n === 'enterDefault'), ['enter', 'enterDefault']);
  assert.deepEqual(h.view.log.find(e => e[0] === 'arrive'), ['arrive', 'solio', 'quick']);
  assert.equal(h.view.last().layer, 'app');
  assert.equal(h.face.clientMode(), 'app');
  assert.equal(h.face.isActive(), false);
  assert.equal(h.face.shouldBlockShortcuts(), false, 'zoom must work on the daily Solio screen');
  assert.equal(h.storage.map.get(ORB_RETURNING_KEY), '1');
});

test('a slow restore never shows the ask scene or text, even when the orb is pressed meanwhile', async t => {
  const h = harness(t);
  await settle();
  h.face.handle('wake');
  await settle();
  assert.equal(h.face.getState().phase, 'checking', 'pressing before the result goes to the quiet check');
  assert.equal(h.view.last().orbBusy, true);
  // 복원 결과가 3초 늦게 온다고 치고, 그동안 장면을 여러 번 그린다
  for (let i = 0; i < 5; i++) { h.face.setState({ status: 'restoring' }); await settle(2); }
  assert.ok(!h.view.scenes.some(s => s.phase === 'auth'), 'portalState never passes auth');
  assert.ok(!h.view.layers().includes('ask'));
  assert.ok(!h.view.moves().includes('ask'), 'the orb does not grow before the result');
  h.face.setState(signedIn());
  await settle();
  assert.equal(h.face.getState().phase, 'entered');
  assert.ok(!h.view.layers().includes('ask'));
});

test('a guest orb grows by itself only after the result says signed out', async t => {
  const h = harness(t);
  await settle();
  assert.ok(!h.timers.includes(1350), 'no auto zoom while restoring');
  assert.ok(!h.view.moves().includes('ask'));
  h.face.setState({ status: 'signed-out', generation: 1 });
  await settle();
  assert.ok(h.timers.includes(1350), 'the 1.35 s wait starts after the result');
  assert.ok(h.view.moves().includes('ask'));
  assert.equal(h.face.getState().phase, 'auth');
  assert.equal(h.view.last().layer, 'ask');
  assert.equal(h.view.last().focus, 'signin');
});

test('unconfigured hides sign-in and sign-up but keeps the code field', async t => {
  const h = harness(t, { initial: { status: 'unconfigured', errorMessage: '설정 파일이 없어요.' } });
  await settle();
  const ask = h.view.last().ask;
  assert.equal(h.face.getState().phase, 'auth');
  assert.deepEqual([ask.unconfigured, ask.showSignIn, ask.showSignUp, ask.showInvite], [true, false, false, true]);
  // 호스트의 글은 새 얼굴의 「-습니다」 말씨로 끝만 바뀐다
  assert.equal(ask.unconfiguredText, '설정 파일이 없습니다.');
});

test('a fresh sign-in shows the browser line and lands with the full signature', async t => {
  const h = harness(t, { initial: { status: 'signed-out' } });
  await settle();
  h.face.handle('signin');
  await settle();
  assert.equal(h.face.getState().phase, 'signing-in');
  assert.equal(h.view.last().ask.status, '브라우저에서 로그인을 마치면 이 창으로 돌아옵니다.');
  assert.ok(h.face.handle('escape'));
  await settle();
  assert.ok(h.names().includes('cancelSignIn'), 'Esc cancels a sign-in');
  assert.equal(h.face.getState().phase, 'auth');
  h.face.handle('signin');
  await settle();
  h.face.setState({ status: 'signing-in', generation: 2 });
  h.face.setState(signedIn(ACCOUNT, 3));
  await settle();
  assert.equal(h.face.getState().phase, 'entered');
  assert.deepEqual(h.view.log.find(e => e[0] === 'arrive'), ['arrive', 'solio', 'full']);
});

test('sign-up stays on the ask scene and says to sign in after joining in the browser', async t => {
  const h = harness(t, { initial: { status: 'signed-out' } });
  await settle();
  h.face.handle('signup');
  await settle();
  assert.equal(h.face.getState().phase, 'auth');
  assert.equal(h.view.last().ask.note, '브라우저에서 가입한 뒤 「로그인」을 눌러 주세요.');
});

test('one assignment goes straight into that space with no chooser', async t => {
  const h = harness(t, { options: { onEnter: () => ({ ok: true, destination: '/', destinations: ['/'] }) } });
  await settle();
  h.face.setState(signedIn());
  await settle();
  assert.ok(!h.view.layers().includes('switch'));
  assert.deepEqual(h.view.log.find(e => e[0] === 'dive'), ['dive', 'workspace']);
  assert.equal(h.view.last().room.say, 'Workspace를 열었습니다.');
  assert.equal(h.view.last().room.then, '따로 열린 Workspace 창에서 이어 가 주세요.');
  h.face.handle('reopen-space');
  await settle();
  assert.deepEqual(h.calls.filter(c => c[0] === 'openSpace').map(c => c[1]), ['/']);
});

test('two assignments show the chooser once and open only the chosen space', async t => {
  const workspace = { status: 'resolved', destinations: ['/', '/pulse-app/'], unavailable: [], canContinuePersonal: true, canSwitchAccount: true };
  const h = harness(t, { options: { onEnter: () => ({ ok: true, action: 'workspace', workspace }) } });
  await settle();
  h.face.setState(signedIn());
  await settle();
  assert.equal(h.face.getState().phase, 'workspace');
  const chooser = h.view.last().switch;
  assert.deepEqual(chooser.names.map(n => n.space), ['workspace', 'pulse']);
  assert.deepEqual(chooser.actions.map(a => a.action), ['continue-personal', 'workspace-switch-account']);
  assert.deepEqual(h.view.last().places, ['solio', 'workspace', 'pulse']);
  h.face.handle('go', 'pulse');
  await settle();
  assert.deepEqual(h.calls.filter(c => c[0] === 'selectWorkspace').map(c => c[1]), ['/pulse-app/']);
  assert.deepEqual(h.view.log.find(e => e[0] === 'dive'), ['dive', 'pulse']);
  assert.equal(h.view.scenes.filter((s, i, all) => s.layer === 'switch' && all[i - 1]?.layer !== 'switch').length, 1, 'the chooser appears once');
});

test('Esc on the entry chooser goes to Solio through the default entry', async t => {
  const workspace = { status: 'resolved', destinations: ['/', '/pulse-app/'], unavailable: [] };
  const h = harness(t, { options: { onEnter: () => ({ ok: true, action: 'workspace', workspace }) } });
  await settle();
  h.face.setState(signedIn());
  await settle();
  assert.ok(h.face.handle('escape'));
  await settle();
  assert.ok(h.names().includes('continuePersonal'));
  assert.ok(h.names().includes('enterDefault'));
  assert.equal(h.face.getState().phase, 'entered');
  assert.equal(h.view.last().space, 'solio');
});

test('a host that only asks to navigate keeps the orb held until it is released', async t => {
  const h = harness(t, { options: { onEnter: () => ({ ok: true, destination: '/', navigationRequested: true }) } });
  await settle();
  h.face.setState(signedIn());
  await settle();
  assert.equal(h.face.getState().phase, 'entered');
  assert.equal(h.face.isActive(), true);
  assert.equal(h.face.shouldBlockShortcuts(), true);
  assert.ok(h.view.log.some(e => e[0] === 'dive'));
  assert.ok(!h.view.log.some(e => e[0] === 'arrive'), 'the orb stays inside');
  assert.equal(h.face.releaseNavigationHold(), true);
  await settle();
  assert.equal(h.face.isActive(), false);
  assert.ok(h.view.log.some(e => e[0] === 'arrive'));

  const p = harness(t, { options: { onEnter: () => ({ ok: true, destination: '/pulse-app/', navigationRequested: true }) } });
  await settle();
  p.face.setState(signedIn());
  await settle();
  assert.equal(p.face.isActive(), true);
  p.face.handle('pageshow', true);
  await settle();
  assert.equal(p.face.isActive(), false, 'a restored page releases the hold');
});

test('signing out after entering goes back to the ask scene and clears the returning flag', async t => {
  const h = harness(t);
  await settle();
  h.face.setState(signedIn());
  await settle();
  assert.equal(h.storage.map.get(ORB_RETURNING_KEY), '1');
  h.face.handle('open-switch');
  await settle();
  assert.deepEqual(h.view.last().fan.foot.map(f => f.action), ['account', 'settings', 'logout']);
  h.face.handle('foot', 'logout');
  await settle();
  assert.ok(h.names().includes('signOut'));
  h.face.setState({ status: 'signed-out', generation: 2 });
  await settle();
  assert.equal(h.face.getState().phase, 'auth');
  assert.equal(h.face.clientMode(), 'portal');
  assert.equal(h.view.last().layer, 'ask');
  assert.equal(h.storage.map.has(ORB_RETURNING_KEY), false);
});

test('another account arriving after entry passes the ask scene and enters as that account', async t => {
  const h = harness(t);
  await settle();
  h.face.setState(signedIn());
  await settle();
  const entersBefore = h.names().filter(n => n === 'enter').length;
  h.face.setState(signedIn(OTHER, 2));
  await settle();
  assert.equal(h.face.getState().accountKey, OTHER);
  assert.equal(h.face.getState().phase, 'entered');
  assert.equal(h.names().filter(n => n === 'enter').length, entersBefore + 1);
  assert.ok(h.view.scenes.some(s => s.phase === 'auth' || s.phase === 'entering'));
});

test('a late assignment answer for the previous account is dropped', async t => {
  let release;
  const first = new Promise(resolve => { release = resolve; });
  let n = 0;
  const h = harness(t, { options: { onEnter: () => (++n === 1 ? first : { ok: true, action: 'purpose', purposeMode: 'existing' }) } });
  await settle();
  h.face.setState(signedIn());
  await settle();
  assert.equal(h.face.getState().phase, 'entering');
  h.face.setState({ status: 'signed-out', generation: 2 });
  await settle();
  release({ ok: true, destination: '/', destinations: ['/'] });
  await settle();
  assert.notEqual(h.face.getState().phase, 'entered');
  assert.ok(!h.view.log.some(e => e[0] === 'dive'), 'no dive for the stale answer');
});

test('the invite goes into the invite phase before onInvite and keeps the code after an error', async t => {
  const raw = 'https://workspace.synk.im/pulse-app/#invite=SyntheticInvite_1234567890';
  let seen = null;
  const h = harness(t, {
    initial: { status: 'signed-out' },
    options: { onInvite: (value, meta) => { seen = { value, meta, portalState: h.view.root.dataset.portalState, phase: h.face.getState().phase }; return { ok: false, message: `초대 ${raw}를 열지 못했어요.` }; } },
  });
  await settle();
  h.view.type(raw);
  h.face.handle('invite-submit');
  await settle();
  assert.deepEqual([seen.portalState, seen.phase], ['invite', 'invite']);
  assert.equal(seen.meta.kind, 'link');
  const ask = h.view.last().ask;
  assert.equal(ask.wait, 'error');
  assert.ok(!ask.inviteError.includes('SyntheticInvite'), 'the error line never carries the code');
  assert.equal(ask.inviteError, '이 초대코드를 확인하지 못했습니다. 받은 코드를 다시 붙여 넣어 주세요.');
  h.face.handle('close-invite');
  await settle();
  assert.equal(h.face.getState().phase, 'auth');
  assert.equal(h.view.getInviteValue(), raw, 'retry keeps the code');
  assert.equal(h.view.last().focus, 'code-select');
});

test('a guest invite that is received stays on the ask scene with one line', async t => {
  const h = harness(t, { initial: { status: 'signed-out' }, options: { onInvite: () => ({ ok: true, state: 'received', destination: '/', keepOpen: true }) } });
  await settle();
  h.view.type('SyntheticInvite_1234567890');
  h.face.handle('invite-submit');
  await settle();
  assert.equal(h.face.getState().phase, 'invite');
  assert.equal(h.view.last().ask.status, '초대받은 공간을 열었습니다. 열린 창에서 이어 가 주세요.');
  assert.deepEqual(h.view.last().ask.actions.map(a => a.label), ['돌아가기']);
  assert.ok(!h.view.log.some(e => e[0] === 'dive'));
  h.face.handle('close-invite');
  await settle();
  assert.equal(h.face.getState().phase, 'auth');
  assert.equal(h.view.getInviteValue(), '');
});

test('cancelling an invite in flight tells the host and drops the late answer', async t => {
  let release;
  const h = harness(t, { initial: { status: 'signed-out' }, options: { onInvite: () => new Promise(resolve => { release = resolve; }) } });
  await settle();
  h.view.type('SyntheticInvite_1234567890');
  h.face.handle('invite-submit');
  await settle();
  assert.equal(h.view.last().ask.status, '초대를 확인하고 있습니다.');
  assert.ok(h.face.handle('escape'));
  await settle();
  assert.ok(h.names().includes('cancelInvite'));
  release({ ok: true, state: 'received', keepOpen: true });
  await settle();
  assert.equal(h.face.getState().phase, 'auth');
  assert.equal(h.view.last().ask.status, '');
});

test('error and enter-error offer retry and a new sign-in, and the retry check shows no text', async t => {
  const h = harness(t, { initial: { status: 'error', errorMessage: '계정 연결 상태를 확인하지 못했어요.' }, options: { onRetry: () => new Promise(() => {}) } });
  await settle();
  assert.equal(h.face.getState().phase, 'error');
  assert.deepEqual(h.view.last().ask.actions.map(a => a.action), ['retry-auth', 'go-auth']);
  h.face.handle('retry-auth');
  await settle();
  assert.equal(h.face.getState().phase, 'checking');
  assert.equal(h.view.last().layer, 'none', 'no text while checking again');

  const e = harness(t, { options: { onEnter: () => ({ ok: false, message: '배정을 불러오지 못했어요.' }) } });
  await settle();
  e.face.setState(signedIn());
  await settle();
  assert.equal(e.face.getState().phase, 'enter-error');
  assert.deepEqual(e.view.last().ask.actions.map(a => a.action), ['retry-enter', 'switch-account']);
  assert.equal(e.view.last().ask.status, '배정을 불러오지 못했습니다.');
});

test('the QA guest path opens only when the main process allows it', async t => {
  let allow = false;
  const h = harness(t, {
    initial: { status: 'signed-out' },
    options: { allowGuestEntry: () => allow, onBrowse: () => ({ ok: true, action: 'purpose' }), onSelectPurpose: () => ({ ok: true }) },
  });
  await settle();
  h.face.handle('qa-guest');
  await settle();
  assert.equal(h.face.getState().phase, 'auth', 'the event is ignored without the main process value');
  allow = true;
  h.face.handle('qa-guest');
  await settle();
  assert.equal(h.face.getState().phase, 'entered');
  assert.equal(h.view.last().room.solio.say, '구독 자료는 PC 앱에서 읽습니다.');
  h.face.handle('open-switch');
  await settle();
  assert.deepEqual(h.view.last().fan.foot.map(f => f.action), ['settings']);
  // 손님으로 들어온 뒤의 같은 손님 상태는 묻는 화면으로 되돌리지 않는다
  h.face.setState({ status: 'signed-out', generation: 5 });
  await settle();
  assert.equal(h.face.getState().phase, 'entered');
});

test('a busy subscriptions board is read again once, then said plainly', async t => {
  const now = Date.now();
  const okSnap = { ok: true, seq: 2, rows: [], check: { at: now - 60e3 }, usage: { accounts: {} } };
  let reads = 0;
  const subscriptions = { snapshot: async () => (++reads === 1 ? { ok: false, code: 'BOARD_BUSY' } : okSnap), check: async () => okSnap, onChanged: () => () => {} };
  const h = harness(t, { options: { subscriptions } });
  await settle();
  h.face.setState(signedIn());
  await settle(30);
  assert.equal(reads, 2);
  assert.equal(h.view.last().room.solio.say, '아직 연결한 AI 구독이 없습니다.');

  let busyReads = 0;
  const busy = { snapshot: async () => { busyReads++; return { ok: false, code: 'BOARD_BUSY' }; }, check: async () => ({ ok: false, code: 'BOARD_BUSY' }) };
  const b = harness(t, { options: { subscriptions: busy } });
  await settle();
  b.face.setState(signedIn());
  await settle(30);
  assert.equal(busyReads, 2, 'only one automatic retry');
  assert.equal(b.view.last().room.solio.say, '구독 자료를 읽지 못했습니다.');
});

test('values an hour old are read again once on entry', async t => {
  const now = Date.now();
  const row = { id: 'r1', service: 'claude', source: 'auto', label: 'Claude', kind: 'weekly', state: 'ok', live: { readAt: now - 2 * 3600e3, weekly: { usedPercent: 20, resetsAt: now + 3 * 864e5 } } };
  const old = { ok: true, seq: 1, rows: [row], check: { at: now - 2 * 3600e3 }, usage: { accounts: {} } };
  const fresh = { ...old, seq: 2, check: { at: now } };
  let checks = 0;
  const subscriptions = { snapshot: async () => old, check: async () => { checks++; return fresh; }, onChanged: () => () => {} };
  const h = harness(t, { options: { subscriptions } });
  await settle();
  h.face.setState(signedIn());
  await settle(30);
  assert.equal(checks, 1);
  assert.equal(h.view.last().room.solio.read, '방금 읽은 값입니다.');
  h.face.handle('reread');
  await settle(10);
  assert.equal(checks, 2, 'the person can still read again');
});

test('「계정 관리」 opens the account management room in the face, not the old board, and Esc comes back (2단계 둘째 조각 설계 9절)', async t => {
  const h = harness(t);
  await settle();
  h.face.setState(signedIn());
  await settle();
  assert.equal(h.face.handle('row', 'claude'), false, 'a row press only pins its inside now (2단계 첫 조각 설계 2.4절)'); h.face.handle('subs-manage');
  await settle();
  assert.ok(!h.calls.some(c => c[0] === 'openLegacy'), 'the old subscriptions board is not opened any more');
  assert.equal(h.face.clientMode(), 'app');
  assert.deepEqual([h.view.last().aside, h.view.last().focus], ['manage', 'aside']);
  assert.ok(h.face.handle('escape'));
  assert.deepEqual([h.view.last().aside, h.view.last().focus], [null, 'aside-return']);
  h.face.handle('connect');
  assert.equal(h.view.last().aside, 'manage');
  assert.ok(!h.calls.some(c => c[0] === 'openLegacy'));
});

test('the space switch lists Solio and the account assignments and reopens a space through onOpenSpace', async t => {
  const workspace = { status: 'resolved', destinations: ['/', '/pulse-app/'], unavailable: [] };
  const h = harness(t, { options: { onEnter: () => ({ ok: true, action: 'workspace', workspace }) } });
  await settle();
  h.face.setState(signedIn());
  await settle();
  h.face.handle('continue-personal');
  await settle();
  h.face.handle('open-switch');
  await settle();
  const sw = h.view.last().fan;
  assert.equal(h.view.last().layer, 'app'); assert.equal(sw.open, true, 'the fan opens beside the orb (2단계 첫 조각)');
  assert.deepEqual(sw.names.map(n => [n.space, n.current]), [['solio', true], ['workspace', false], ['pulse', false]]);
  h.face.handle('go', 'workspace');
  await settle();
  assert.deepEqual(h.calls.filter(c => c[0] === 'openSpace').map(c => c[1]), ['/']);
  assert.equal(h.view.last().space, 'workspace');
  assert.deepEqual(h.view.log.filter(e => e[0] === 'arrive').at(-1), ['arrive', 'workspace', 'quick']);
  h.face.handle('open-switch');
  await settle();
  h.face.handle('go', 'solio');
  await settle();
  assert.equal(h.view.last().space, 'solio');
  assert.equal(h.calls.filter(c => c[0] === 'openSpace').length, 1, 'going back to Solio opens nothing');
});

test('a space outside the account assignments is never opened', async t => {
  const h = harness(t);
  await settle();
  h.face.setState(signedIn());
  await settle();
  h.face.handle('go', 'pulse');
  await settle();
  assert.equal(h.calls.filter(c => c[0] === 'openSpace').length, 0);
});

test('the signature can be switched off', async t => {
  const h = harness(t, { options: { look: { signature: false } } });
  await settle();
  h.face.setState(signedIn());
  await settle();
  assert.deepEqual(h.view.log.find(e => e[0] === 'arrive'), ['arrive', 'solio', null]);
});

test('invite feedback and workspace lines in plain sentences', () => {
  assert.equal(sanitizeInviteFeedback('코드 ABCDEF를 확인했어요', 'ABCDEF', 'ABCDEF'), '');
  assert.equal(sanitizeInviteFeedback('만료된 초대예요.', 'ABCDEF', 'ABCDEF'), '만료된 초대입니다.');
  assert.equal(workspaceLead({ status: 'resolved', destinations: ['/', '/pulse-app/'], unavailable: [] }), '');
  assert.equal(workspaceLead({ status: 'partial', destinations: ['/'], unavailable: ['pulse'] }), 'PULSE 연결은 아직 확인하지 못했습니다. 확인된 Workspace로 먼저 들어가거나 다시 확인할 수 있습니다.');
  assert.match(workspaceLead({ status: 'login_required', destinations: [], unavailable: [] }), /회사 공간 로그인/);
});

test('host reasons keep their meaning and take the 「-습니다」 voice of the new face', () => {
  // 본체(auth-service.cjs MESSAGES)와 호스트(portal-host.mjs)가 실제로 보내는 글
  assert.equal(faceSentence('서버에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.'), '서버에 연결하지 못했습니다. 잠시 뒤 다시 시도해 주세요.');
  assert.equal(faceSentence('로그인 시간이 지났어요. 다시 시작해 주세요.'), '로그인 시간이 지났습니다. 다시 시작해 주세요.');
  assert.equal(faceSentence('이 PC의 암호화 저장소를 쓸 수 없어 로그인을 저장하지 못했어요.'), '이 PC의 암호화 저장소를 쓸 수 없어 로그인을 저장하지 못했습니다.');
  assert.equal(faceSentence('브라우저 미리보기에서는 로그인 연결을 확인하지 않아요.'), '브라우저 미리보기에서는 로그인 연결을 확인하지 않습니다.');
  assert.equal(faceSentence('만료된 초대예요. 새 코드를 받아 주세요.'), '만료된 초대입니다. 새 코드를 받아 주세요.');
  // 부탁, 이미 「-습니다」인 글, 모르는 꼴은 그대로 둔다
  assert.equal(faceSentence('다시 해 주세요.'), '다시 해 주세요.');
  assert.equal(faceSentence('계정 연결을 확인하지 못했습니다.'), '계정 연결을 확인하지 못했습니다.');
  assert.equal(faceSentence('알아요'), '알아요');
  assert.equal(faceSentence('  '), '');
  // 로그인 설정이 없는 판: 화면이 먼저 쓰는 「로그인 설정을 찾지 못했습니다.」와 겹치는 첫 문장은 뺀다
  assert.equal(unconfiguredReason('로그인 설정을 찾지 못해 로그인할 수 없어요. synk.im에서 PC 앱을 다시 받아 설치해 주세요.'), 'synk.im에서 PC 앱을 다시 받아 설치해 주세요.');
  assert.equal(unconfiguredReason('로그인 설정을 찾지 못했어요.'), 'synk.im에서 PC 앱을 다시 받아 설치해 주세요.');
  assert.equal(unconfiguredReason(''), 'synk.im에서 PC 앱을 다시 받아 설치해 주세요.');
  assert.equal(unconfiguredReason('브라우저 미리보기에서는 로그인 연결을 확인하지 않아요.'), '브라우저 미리보기에서는 로그인 연결을 확인하지 않습니다.');
});

test('a space entered through 「다시 확인」 joins the switch list and can be reopened (carbon A1)', async t => {
  // 처음 공간 확인은 새 창이 막혀 빈 목록이었고, 「다시 확인」에서 Workspace 하나로 바로 들어간다
  const blocked = { status: 'popup_blocked', destinations: [], unavailable: ['workspace'] };
  const h = harness(t, { options: {
    onEnter: () => ({ ok: true, action: 'workspace', workspace: blocked }),
    onRetryWorkspace: () => ({ ok: true, destination: '/', destinations: ['/'] }),
  } });
  await settle();
  h.face.setState(signedIn());
  await settle();
  assert.equal(h.face.getState().phase, 'workspace');
  h.face.handle('retry-workspace');
  await settle();
  assert.equal(h.view.last().space, 'workspace');
  h.face.handle('open-switch');
  await settle();
  assert.deepEqual(h.view.last().fan.names.map(n => n.space), ['solio', 'workspace']);
  h.face.handle('close-switch');
  await settle();
  h.face.handle('reopen-space');
  await settle();
  assert.deepEqual(h.calls.filter(c => c[0] === 'openSpace').map(c => c[1]), ['/']);
});

test('a fresh snapshot from the old board clears an earlier read failure on the Solio screen (carbon A7)', async t => {
  let push = null;
  const fresh = { ok: true, seq: 2, rows: [], check: { at: Date.now() - 60e3 }, checking: false, usage: { accounts: {} } };
  const subscriptions = { snapshot: async () => ({ ok: false, code: 'READ_FAILED' }), check: async () => null, onChanged: fn => { push = fn; return () => {}; } };
  const h = harness(t, { options: { subscriptions } });
  await settle();
  h.face.setState(signedIn());
  await settle(30);
  assert.equal(h.view.last().mode, 'app');
  const failed = h.view.last().room.solio;
  assert.ok(push, 'the face listens for board changes');
  push(fresh);
  await settle();
  const after = h.view.last().room.solio;
  assert.notDeepEqual(after, failed);
  assert.equal(JSON.stringify(after).includes('READ_FAILED'), false);
});

test('a member who is refreshing the session or briefly offline keeps the member Solio screen (Fable final)', async t => {
  const snap = { ok: true, seq: 1, rows: [], check: { at: Date.now() - 60e3 }, checking: false, usage: { accounts: {} } };
  const m = mainSubscriptions(snap);
  const h = harness(t, { storage: memoryStorage({ [ORB_RETURNING_KEY]: '1' }), options: { subscriptions: m.subscriptions } });
  await settle();
  both(h, m, signedIn());
  await settle(30);
  assert.equal(h.view.last().mode, 'app');
  const member = h.view.last().room.solio.say;
  assert.equal(member, '아직 연결한 AI 구독이 없습니다.');
  // 같은 계정의 토큰 갱신(restoring)과 잠깐의 연결 오류(error)는 손님 문장으로 바꾸지 않는다
  both(h, m, { status: 'restoring', generation: 1 });
  await settle();
  assert.equal(h.view.last().room.solio.say, member);
  both(h, m, { status: 'error', generation: 1, errorMessage: '서버에 연결하지 못했어요.', retryable: true });
  await settle();
  assert.equal(h.view.last().room.solio.say, member);
  // 오류 중에 「다시 읽기」를 눌러 본체가 거절해도 손님 문장이 되지 않는다(Fable 다시 검수 -c)
  h.face.handle('reread');
  await settle(30);
  assert.equal(m.refused, 1);
  assert.equal(h.view.last().room.solio.say, member);
  assert.deepEqual(h.view.last().fan ? h.view.last().fan.foot.map(f => f.action) : ['account', 'settings', 'logout'], ['account', 'settings', 'logout']);
  // 로그아웃은 묻는 화면으로 돌아간다
  h.face.setState({ status: 'signed-out', generation: 2, accountKey: null });
  await settle();
  assert.notEqual(h.view.last().mode, 'app');
});

test('entering during a token refresh still counts as a member, and stale-generation updates are dropped (Fable final)', async t => {
  const h = harness(t, { storage: memoryStorage({ [ORB_RETURNING_KEY]: '1' }) });
  await settle();
  h.face.setState(signedIn(ACCOUNT, 5));
  await settle(30);
  assert.equal(h.view.last().mode, 'app');
  const enters = h.names().filter(n => n === 'enterDefault' || n === 'enter').length;
  // 같은 계정의 갱신 뒤 signed-in이 다시 와도 묻는 화면으로 나갔다 다시 들어가지 않는다
  h.face.setState({ status: 'restoring', generation: 5 });
  await settle();
  h.face.setState(signedIn(ACCOUNT, 6));
  await settle(30);
  assert.equal(h.view.last().mode, 'app');
  assert.equal(h.names().filter(n => n === 'enterDefault' || n === 'enter').length, enters);
  // 옛 세대의 로그아웃은 버린다
  h.face.setState({ status: 'signed-out', generation: 4, accountKey: null });
  await settle();
  assert.equal(h.view.last().mode, 'app');
});

test('a half-typed invite does not survive entering and signing out (Fable final)', async t => {
  const h = harness(t);
  await settle();
  h.face.setState({ status: 'signed-out', generation: 1 });
  await settle(30);
  h.view.type('https://synk.im/join#invite=abcdef');
  h.face.setState(signedIn(ACCOUNT, 2));
  await settle(30);
  assert.equal(h.view.getInviteValue(), '');
  h.view.type('leftover');
  h.face.setState({ status: 'signed-out', generation: 3, accountKey: null });
  await settle(30);
  assert.equal(h.view.getInviteValue(), '');
});

/* 본체(main.cjs subscriptionCall)를 흉내 내는 가짜 구독(Fable 다시 검수 -c, 설계 검토 3차 P2-2).
 * 본체의 로그인 상태(signedIn)를 얼굴과 따로 갖고, 부른 그때의 상태로 답을 정한다. hold를 켜면 답을 붙잡아 두었다가 flush()로 푼다.
 * 앞 회차의 시험은 늘 자료를 돌려주거나 얼굴의 상태로 거절을 정해, 본체와 얼굴이 엇갈리는 길을 보지 못했다 */
function mainSubscriptions(snap, { checkSnap = null } = {}) {
  const m = { signedIn: false, hold: false, held: [], reads: 0, checks: 0, refused: 0, onRefuse: null, failNext: 0 };
  const decide = kind => {
    if (kind === 'check') m.checks++; else m.reads++;
    if (!m.signedIn) { m.refused++; m.onRefuse?.(m); return { ok: false, code: 'SIGN_IN_REQUIRED' }; }
    if (m.failNext > 0) { m.failNext--; return { ok: false, code: 'READ_FAILED' }; }
    return kind === 'check' && checkSnap ? checkSnap : snap;
  };
  const call = kind => { const value = decide(kind); if (!m.hold) return Promise.resolve(value); return new Promise(resolve => m.held.push(() => resolve(value))); };
  m.flush = () => { for (const fn of m.held.splice(0)) fn(); };
  m.subscriptions = { snapshot: () => call('snapshot'), check: () => call('check'), onChanged: () => () => {} };
  return m;
}
// 호스트처럼 본체 상태와 얼굴 알림을 함께 바꾼다
function both(h, m, update) { m.signedIn = update.status === 'signed-in'; h.face.setState(update); }
const EMPTY_SNAP = () => ({ ok: true, seq: 1, rows: [], check: { at: Date.now() - 60e3 }, checking: false, usage: { accounts: {} } });
const NONE_SAY = '아직 연결한 AI 구독이 없습니다.';

test('arriving at Solio during a token refresh or an error waits as a member and reads once signed in again (Fable re-review -c)', async t => {
  // 1) 들어오는 중(배정을 기다리는 동안)에 같은 계정의 갱신이 오고, 그 뒤에 들어간다
  const m = mainSubscriptions(EMPTY_SNAP());
  let finishEnter;
  const h = harness(t, { options: { subscriptions: m.subscriptions, onEnter: () => new Promise(resolve => { finishEnter = resolve; }) } });
  await settle();
  both(h, m, signedIn(ACCOUNT, 1));
  await settle(30);
  both(h, m, { status: 'restoring', generation: 1 });
  await settle();
  finishEnter({ ok: true, action: 'purpose', purposeMode: 'existing' });
  await settle(40);
  assert.equal(h.view.last().mode, 'app');
  assert.notEqual(h.view.last().room.solio.state, 'guest', 'a member refreshing the session is never shown the guest sentence');
  assert.equal(h.view.last().room.solio.say, '');
  assert.equal(m.refused, 0, 'nothing is read while the backend would refuse it');
  both(h, m, signedIn(ACCOUNT, 1));
  await settle(40);
  assert.equal(h.view.last().room.solio.say, NONE_SAY);
  assert.equal(m.reads, 1);

  // 2) Workspace 방에 있던 회원이 연결 오류 중에 공간 고르기에서 솔리오로 온다. 오류 기다림은 조용히 네 번까지 다시 확인한다
  const m2 = mainSubscriptions(EMPTY_SNAP());
  const w = harness(t, { options: { subscriptions: m2.subscriptions, onEnter: () => ({ ok: true, destination: '/', destinations: ['/'] }) } });
  await settle();
  both(w, m2, signedIn(ACCOUNT, 1));
  await settle(40);
  assert.equal(w.view.last().space, 'workspace');
  both(w, m2, { status: 'error', generation: 1, errorMessage: '서버에 연결하지 못했어요.', retryable: true });
  await settle();
  w.face.handle('open-switch');
  await settle();
  assert.deepEqual(w.view.last().fan.foot.map(f => f.action), ['account', 'settings', 'logout']);
  w.face.handle('go', 'solio');
  await settle(60);
  assert.equal(w.view.last().space, 'solio');
  const waiting = w.view.last().room.solio;
  assert.deepEqual([waiting.state, waiting.say, waiting.then, waiting.action], ['waiting', '계정 연결을 확인하지 못했습니다.', '연결되면 구독별 남은 양을 읽습니다.', 'recheck-auth']);
  assert.equal(m2.refused, 0);
  assert.ok(w.timers.includes(30000), 'the quiet re-check waits thirty seconds');
  const quiet = w.names().filter(n => n === 'retry').length;
  assert.ok(quiet >= 1 && quiet <= 4, 'at most four quiet re-checks: ' + quiet);
  assert.equal(w.view.last().busy, false, 'a quiet re-check does not mark the face busy');
  // 「다시 확인」 단추도 같은 확인을 부른다(확인하는 동안의 단추는 아래 다시 검수 -d 시험이 본다)
  w.face.handle('recheck-auth');
  await settle();
  assert.equal(w.names().filter(n => n === 'retry').length, quiet + 1);
  both(w, m2, signedIn(ACCOUNT, 1));
  await settle(40);
  assert.equal(w.view.last().room.solio.say, NONE_SAY);
});

test('the error wait ends by itself when the quiet re-check brings the account back (Fable design review 3 P2-1)', async t => {
  const m = mainSubscriptions(EMPTY_SNAP());
  let w = null;
  const onRetry = async () => { both(w, m, signedIn(ACCOUNT, 1)); return { ok: true }; };
  w = harness(t, { options: { subscriptions: m.subscriptions, onRetry, onEnter: () => ({ ok: true, destination: '/', destinations: ['/'] }) } });
  await settle();
  both(w, m, signedIn(ACCOUNT, 1));
  await settle(40);
  both(w, m, { status: 'error', generation: 1, errorMessage: '서버에 연결하지 못했어요.', retryable: true });
  await settle();
  w.face.handle('open-switch');
  await settle();
  w.face.handle('go', 'solio');
  await settle(60);
  assert.equal(w.view.last().room.solio.say, NONE_SAY);
  assert.equal(m.refused, 0);
  assert.equal(m.reads, 1);
});

test('answers that cross the refresh notices never leave a member on the guest sentence (Fable design review 3 P2-2)', async t => {
  // (1) 본체가 먼저 갱신에 들어가 읽기를 거절했고, 그 답이 얼굴의 restoring 뒤에 온다
  const m = mainSubscriptions(EMPTY_SNAP());
  const h = harness(t, { options: { subscriptions: m.subscriptions } });
  await settle();
  m.hold = true;
  h.face.setState(signedIn(ACCOUNT, 1));
  await settle(30);
  assert.equal(m.refused, 1);
  both(h, m, { status: 'restoring', generation: 1 });
  await settle();
  m.flush();
  await settle(30);
  assert.deepEqual([h.view.last().room.solio.state, h.view.last().room.solio.say], ['loading', '']);
  m.hold = false;
  both(h, m, signedIn(ACCOUNT, 1));
  await settle(40);
  assert.equal(h.view.last().room.solio.say, NONE_SAY);

  // (2) 거절이 떠 있는 동안 restoring과 signed-in이 모두 지나가고, 거절이 signed-in 뒤에 온다 → 1초쯤 뒤 한 번 더 읽는다
  const m2 = mainSubscriptions(EMPTY_SNAP());
  const b = harness(t, { options: { subscriptions: m2.subscriptions } });
  await settle();
  m2.hold = true;
  b.face.setState(signedIn(ACCOUNT, 1));
  await settle(30);
  both(b, m2, { status: 'restoring', generation: 1 });
  await settle();
  both(b, m2, signedIn(ACCOUNT, 1));
  await settle();
  m2.hold = false;
  m2.flush();
  await settle(40);
  assert.equal(b.view.last().room.solio.say, NONE_SAY);
  assert.deepEqual([m2.refused, m2.reads], [1, 2]);
  assert.ok(b.timers.includes(1000));
});

test('a member look that drops and comes back for the same account reads again (Fable design review 3 P3-1)', async t => {
  const m = mainSubscriptions(EMPTY_SNAP());
  const h = harness(t, { options: { subscriptions: m.subscriptions } });
  await settle();
  m.hold = true;
  h.face.setState(signedIn(ACCOUNT, 1));
  await settle(30);
  // 읽는 중에 재시도할 수 없는 오류가 와 회원 판정이 거짓이 되고, 그 뒤에 거절 답이 온다
  both(h, m, { status: 'error', generation: 1, errorMessage: '계정을 확인하지 못했어요.', retryable: false });
  await settle();
  m.flush();
  await settle(30);
  assert.equal(h.view.last().room.solio.state, 'guest');
  m.hold = false;
  both(h, m, signedIn(ACCOUNT, 1));
  await settle(40);
  assert.equal(h.view.last().room.solio.say, NONE_SAY);
  assert.equal(m.reads, 2);
});

test('a reread refused during a refresh is checked again once signed in (Fable design review 3 path 5)', async t => {
  const fresh = { ...EMPTY_SNAP(), seq: 2, check: { at: Date.now() } };
  const m = mainSubscriptions(EMPTY_SNAP(), { checkSnap: fresh });
  const h = harness(t, { options: { subscriptions: m.subscriptions } });
  await settle();
  both(h, m, signedIn(ACCOUNT, 1));
  await settle(30);
  assert.equal(h.view.last().room.solio.say, NONE_SAY);
  both(h, m, { status: 'restoring', generation: 1 });
  await settle();
  h.face.handle('reread');
  await settle(30);
  assert.deepEqual([m.checks, m.refused], [1, 1]);
  assert.equal(h.view.last().room.solio.say, NONE_SAY, 'the data stays while the check waits');
  both(h, m, signedIn(ACCOUNT, 1));
  await settle(30);
  assert.deepEqual([m.checks, m.refused], [2, 1]);
});

test('a refusal that crosses a signed-in notice is read again once, then said as waiting, never as a guest (Fable re-review -c)', async t => {
  // 본체가 1초 안에 따라오면 두 번째 읽기로 자료가 뜬다
  const m = mainSubscriptions(EMPTY_SNAP());
  m.onRefuse = x => { x.signedIn = true; };
  const h = harness(t, { options: { subscriptions: m.subscriptions } });
  await settle();
  h.face.setState(signedIn(ACCOUNT, 1));
  await settle(60);
  assert.equal(h.view.last().room.solio.say, NONE_SAY);
  assert.deepEqual([m.refused, m.reads], [1, 2]);
  assert.ok(h.timers.includes(1000), 'the second read waits about a second');

  // 따라오지 않으면 기다림 문장을 보이고, 다음 signed-in 알림에서 다시 읽는다
  const m2 = mainSubscriptions(EMPTY_SNAP());
  const b = harness(t, { options: { subscriptions: m2.subscriptions } });
  await settle();
  b.face.setState(signedIn(ACCOUNT, 1));
  await settle(60);
  assert.deepEqual([b.view.last().room.solio.state, b.view.last().room.solio.action], ['waiting', 'recheck-auth']);
  assert.equal(m2.reads, 2);
  // 이 기다림도 조용한 다시 확인이 맡는다(다시 검수 -d P3). 네 번에서 멈춘다
  const quietB = b.names().filter(n => n === 'retry').length;
  assert.ok(quietB >= 1 && quietB <= 4, 'quiet re-checks after a double refusal: ' + quietB);
  both(b, m2, signedIn(ACCOUNT, 2));
  await settle(40);
  assert.equal(b.view.last().room.solio.say, NONE_SAY);
});

test('the 「다시 확인」 button stays while the check runs, only marked as checking (re-review -d)', async t => {
  const m = mainSubscriptions(EMPTY_SNAP());
  let release;
  const onRetry = () => new Promise(resolve => { release = resolve; });
  const w = harness(t, { options: { subscriptions: m.subscriptions, onRetry, onEnter: () => ({ ok: true, destination: '/', destinations: ['/'] }) } });
  await settle();
  both(w, m, signedIn(ACCOUNT, 1));
  await settle(40);
  both(w, m, { status: 'error', generation: 1, errorMessage: '서버에 연결하지 못했어요.', retryable: true });
  await settle();
  w.face.handle('open-switch');
  await settle();
  w.face.handle('go', 'solio');
  await settle(60);
  // 조용한 다시 확인이 붙잡혀 있는 동안
  const checking = w.view.last().room.solio;
  assert.deepEqual([checking.say, checking.action, checking.checking], ['계정 연결을 다시 확인하고 있습니다.', 'recheck-auth', true]);
  release?.({ ok: false });
  await settle(30);
  assert.equal(w.view.last().room.solio.action, 'recheck-auth');
});

test('an old read failure does not block the read after arriving again during a refresh (re-review -d)', async t => {
  const m = mainSubscriptions(EMPTY_SNAP());
  m.failNext = 1;
  const w = harness(t, { options: { subscriptions: m.subscriptions, onEnter: () => ({ ok: true, destination: '/', destinations: ['/'] }) } });
  await settle();
  both(w, m, signedIn(ACCOUNT, 1));
  await settle(40);
  // 솔리오에서 한 번 읽기에 실패한 채 Workspace로 갔다가
  w.face.handle('open-switch'); await settle();
  w.face.handle('go', 'solio'); await settle(60);
  assert.equal(w.view.last().room.solio.say, '구독 자료를 읽지 못했습니다.');
  w.face.handle('open-switch'); await settle();
  w.face.handle('go', 'workspace'); await settle(60);
  // 갱신 중에 솔리오로 다시 오고, signed-in이 돌아오면 읽는다
  both(w, m, { status: 'restoring', generation: 1 });
  await settle();
  w.face.handle('open-switch'); await settle();
  w.face.handle('go', 'solio'); await settle(60);
  assert.deepEqual([w.view.last().room.solio.state, w.view.last().room.solio.say], ['loading', '']);
  both(w, m, signedIn(ACCOUNT, 1));
  await settle(40);
  assert.equal(w.view.last().room.solio.say, NONE_SAY);
});

test('a recovery outside Solio resets the quiet re-checks, so a later refresh waits quietly (re-review -e)', async t => {
  const m = mainSubscriptions(EMPTY_SNAP());
  const w = harness(t, { options: { subscriptions: m.subscriptions, onEnter: () => ({ ok: true, destination: '/', destinations: ['/'] }) } });
  await settle();
  both(w, m, signedIn(ACCOUNT, 1));
  await settle(40);
  both(w, m, { status: 'error', generation: 1, errorMessage: '서버에 연결하지 못했어요.', retryable: true });
  await settle();
  w.face.handle('open-switch'); await settle();
  w.face.handle('go', 'solio'); await settle(60);
  assert.equal(w.view.last().room.solio.state, 'waiting');
  w.face.handle('open-switch'); await settle();
  w.face.handle('go', 'workspace'); await settle(60);
  // 솔리오 밖에서 계정이 돌아오고, 그 뒤 평범한 토큰 갱신 중에 솔리오로 온다
  both(w, m, signedIn(ACCOUNT, 1));
  await settle();
  both(w, m, { status: 'restoring', generation: 1 });
  await settle();
  w.face.handle('open-switch'); await settle();
  w.face.handle('go', 'solio'); await settle(60);
  assert.deepEqual([w.view.last().room.solio.state, w.view.last().room.solio.say], ['loading', '']);
});

test('the quiet re-checks stop at four per outage, even when signed-in notices cross slow refusals (re-review -f)', async t => {
  // 본체는 계속 거절한다. 호스트처럼 다시 확인 안에서 signed-in 알림을 보내고, 읽기 답이 늦는 동안 알림이 한 번 더 온다
  const m = mainSubscriptions(EMPTY_SNAP());
  let h = null, checks = 0;
  const onRetry = async () => {
    checks++;
    if (checks > 12) return { ok: true };
    m.hold = true;
    h.face.setState(signedIn(ACCOUNT, 1));
    setTimeout(() => { h.face.setState(signedIn(ACCOUNT, 1)); m.hold = false; m.flush(); }, 0);
    return { ok: true };
  };
  h = harness(t, { options: { subscriptions: m.subscriptions, onRetry } });
  await settle();
  h.face.setState(signedIn(ACCOUNT, 1));
  await settle(300);
  assert.equal(checks, 4);
  assert.equal(h.view.last().room.solio.state, 'waiting');
});

test('a double refusal left behind does not turn a later refresh into the error wait (re-review -f)', async t => {
  const m = mainSubscriptions(EMPTY_SNAP());
  const w = harness(t, { options: { subscriptions: m.subscriptions, onEnter: () => ({ ok: true, destination: '/', destinations: ['/'] }) } });
  await settle();
  w.face.setState(signedIn(ACCOUNT, 1));
  await settle(40);
  w.face.handle('open-switch'); await settle();
  w.face.handle('go', 'solio'); await settle(200);
  assert.equal(w.view.last().room.solio.state, 'waiting');
  w.face.handle('open-switch'); await settle();
  w.face.handle('go', 'workspace'); await settle(60);
  both(w, m, signedIn(ACCOUNT, 1));
  await settle();
  both(w, m, { status: 'restoring', generation: 1 });
  await settle();
  w.face.handle('open-switch'); await settle();
  w.face.handle('go', 'solio'); await settle(60);
  assert.deepEqual([w.view.last().room.solio.state, w.view.last().room.solio.say], ['loading', '']);
  both(w, m, signedIn(ACCOUNT, 1));
  await settle(40);
  assert.equal(w.view.last().room.solio.say, NONE_SAY);
});

test('a new outage after the account came back gets its four quiet re-checks again (re-review -e · -f)', async t => {
  const m = mainSubscriptions(EMPTY_SNAP());
  const w = harness(t, { options: { subscriptions: m.subscriptions, onEnter: () => ({ ok: true, destination: '/', destinations: ['/'] }) } });
  await settle();
  both(w, m, signedIn(ACCOUNT, 1));
  await settle(40);
  const outage = () => both(w, m, { status: 'error', generation: 1, errorMessage: '서버에 연결하지 못했어요.', retryable: true });
  outage();
  await settle();
  w.face.handle('open-switch'); await settle();
  w.face.handle('go', 'solio'); await settle(200);
  assert.equal(w.names().filter(n => n === 'retry').length, 4);
  w.face.handle('open-switch'); await settle();
  w.face.handle('go', 'workspace'); await settle(60);
  // 솔리오 밖에서 계정이 돌아오고(읽기 없음), 뒤에 새 장애가 온다
  both(w, m, signedIn(ACCOUNT, 1));
  await settle();
  outage();
  await settle();
  w.face.handle('open-switch'); await settle();
  w.face.handle('go', 'solio'); await settle(200);
  assert.equal(w.names().filter(n => n === 'retry').length, 8);
});

test('an error that cannot be retried does not keep the member look (Fable re-review -c P3)', async t => {
  const h = harness(t, { options: { onEnter: () => ({ ok: true, destination: '/', destinations: ['/'] }) } });
  await settle();
  h.face.setState(signedIn(ACCOUNT, 1));
  await settle(40);
  h.face.setState({ status: 'error', generation: 1, errorMessage: '계정을 확인하지 못했어요.', retryable: false });
  await settle();
  h.face.handle('open-switch');
  await settle();
  assert.deepEqual(h.view.last().fan.foot.map(f => f.action), ['settings']);
});

test('the entry chooser marks Solio only when personal is allowed, and choosing Solio continues personal (0.4.95 carbon B3)', async t => {
  const closed = { status: 'resolved', destinations: ['/', '/pulse-app/'], unavailable: [], canContinuePersonal: false, canSwitchAccount: true };
  const h = harness(t, { options: { onEnter: () => ({ ok: true, action: 'workspace', workspace: closed }) } });
  await settle();
  h.face.setState(signedIn());
  await settle();
  assert.deepEqual(h.view.last().places, ['workspace', 'pulse']);
  h.face.handle('go', 'solio');
  await settle();
  assert.ok(!h.names().includes('selectWorkspace') && !h.names().includes('continuePersonal'), 'Solio is not opened through the workspace path');

  const open = { status: 'resolved', destinations: ['/', '/pulse-app/'], unavailable: [], canContinuePersonal: true, canSwitchAccount: true };
  const p = harness(t, { options: { onEnter: () => ({ ok: true, action: 'workspace', workspace: open }) } });
  await settle();
  p.face.setState(signedIn());
  await settle();
  assert.deepEqual(p.view.last().places, ['solio', 'workspace', 'pulse']);
  p.face.handle('go', 'solio');
  await settle();
  assert.ok(p.names().includes('continuePersonal'));
  assert.ok(!p.names().includes('selectWorkspace'));
  assert.equal(p.face.getState().phase, 'entered');
  assert.equal(p.view.last().space, 'solio');
});

test('「다시 시도」 is not taken while another action runs (0.4.95 carbon B4)', async t => {
  const h = harness(t, { options: { onEnter: () => ({ ok: false, message: '배정을 불러오지 못했어요.' }), onSwitchAccount: () => new Promise(() => {}) } });
  await settle();
  h.face.setState(signedIn());
  await settle();
  assert.equal(h.face.getState().phase, 'enter-error');
  const enters = h.names().filter(n => n === 'enter').length;
  h.face.handle('switch-account');
  await settle();
  h.face.handle('retry-enter');
  await settle();
  assert.equal(h.face.getState().phase, 'enter-error', 'the phase does not move to entering with no entry started');
  assert.equal(h.names().filter(n => n === 'enter').length, enters);
});

test('「다시 확인」 that lands in the personal space forgets the spaces remembered before (0.4.95 carbon B5)', async t => {
  // 처음 확인은 일부만 됐다. Workspace는 확인됐고 PULSE는 확인하지 못해 공간 고르기에 「다시 확인」이 있다. 이때 Workspace를 기억한다
  const partial = { status: 'partial', destinations: ['/'], unavailable: ['pulse'], canContinuePersonal: true };
  const h = harness(t, { options: {
    onEnter: () => ({ ok: true, action: 'workspace', workspace: partial }),
    onRetryWorkspace: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }),
  } });
  await settle();
  h.face.setState(signedIn());
  await settle();
  assert.equal(h.face.getState().phase, 'workspace');
  assert.ok(h.view.last().switch.actions.some(a => a.action === 'retry-workspace'));
  // 「다시 확인」은 이제 배정이 없다고 한다. 개인 공간으로 들어가고, 앞에서 기억한 Workspace는 공간 고르기에 남지 않는다
  h.face.handle('retry-workspace');
  await settle();
  assert.equal(h.view.last().space, 'solio');
  h.face.handle('open-switch');
  await settle();
  assert.deepEqual(h.view.last().fan.names.map(n => n.space), ['solio'], 'the old Workspace is not listed');
});

test('a held navigation released by a sign-in notice still lands the orb (0.4.95 carbon B6)', async t => {
  const h = harness(t, { options: { onEnter: () => ({ ok: true, destination: '/', navigationRequested: true }) } });
  await settle();
  h.face.setState(signedIn());
  await settle();
  assert.equal(h.face.isActive(), true);
  assert.ok(!h.view.log.some(e => e[0] === 'arrive'));
  h.face.setState({ status: 'signing-in', accountKey: ACCOUNT, generation: 2 });
  await settle();
  assert.equal(h.face.isActive(), false);
  assert.ok(h.view.log.some(e => e[0] === 'arrive'), 'the orb comes out instead of staying inside');
});

test('the space switch stays open while a space opens, so its failure is said there (0.4.95 carbon D2)', async t => {
  const workspace = { status: 'resolved', destinations: ['/', '/pulse-app/'], unavailable: [] };
  let release;
  const h = harness(t, { options: {
    onEnter: () => ({ ok: true, action: 'workspace', workspace }),
    onOpenSpace: () => new Promise(resolve => { release = resolve; }),
  } });
  await settle();
  h.face.setState(signedIn());
  await settle();
  h.face.handle('continue-personal');
  await settle();
  h.face.handle('open-switch');
  await settle();
  h.face.handle('go', 'pulse');
  await settle();
  h.face.handle('close-switch');
  await settle();
  assert.equal(h.view.last().fan.open, true, 'closing waits for the open to finish');
  release({ ok: false, message: '그 공간을 열지 못했어요.' });
  await settle();
  assert.equal(h.view.last().fan.open, true);
  assert.equal(h.view.last().fan.error, '그 공간을 열지 못했습니다.');
  assert.equal(h.view.last().space, 'solio');
});

test('a late reread answer from before signing out is not put on the new visit (0.4.95 carbon D3)', async t => {
  const oldSnap = { ...EMPTY_SNAP(), seq: 9, rows: [{ id: 'late', service: 'claude', source: 'auto', label: 'Claude', kind: 'weekly', state: 'ok', live: { readAt: Date.now(), weekly: { usedPercent: 5, resetsAt: Date.now() + 864e5 } } }], check: { at: Date.now() } };
  let releaseCheck;
  const m = mainSubscriptions(EMPTY_SNAP());
  const check = m.subscriptions.check;
  m.subscriptions.check = () => new Promise(resolve => { releaseCheck = () => resolve(oldSnap); });
  const h = harness(t, { options: { subscriptions: m.subscriptions } });
  await settle();
  both(h, m, signedIn(ACCOUNT, 1));
  await settle(30);
  h.face.handle('reread');
  await settle();
  both(h, m, { status: 'signed-out', generation: 2 });
  await settle();
  m.subscriptions.check = check;
  both(h, m, signedIn(ACCOUNT, 3));
  await settle(30);
  assert.equal(h.view.last().room.solio.say, NONE_SAY);
  releaseCheck();
  await settle(30);
  assert.equal(h.view.last().room.solio.say, NONE_SAY, 'the answer of the visit before is dropped');
  assert.ok(!h.view.last().room.solio.rows?.some?.(r => r.name === 'Claude'), 'no row from the late answer');
});

test('host sentences ending in 「해요」 or 「달라요」 also take the 「-습니다」 voice (0.4.95 Fable F3)', () => {
  assert.equal(faceSentence('회사 작업 공간에 들어가려면 추가 로그인이 필요해요.'), '회사 작업 공간에 들어가려면 추가 로그인이 필요합니다.');
  assert.equal(faceSentence('열린 작업 공간의 계정과 현재 로그인한 계정이 달라요. 계정을 맞춘 뒤 다시 확인해 주세요.'), '열린 작업 공간의 계정과 현재 로그인한 계정이 다릅니다. 계정을 맞춘 뒤 다시 확인해 주세요.');
  assert.equal(faceSentence('지금은 확인 못해요.'), '지금은 확인 못합니다.');
  assert.equal(faceSentence('다시 시도해 주세요.'), '다시 시도해 주세요.');
});

/* ── 솔리오 「방문자 분석」 오브제와 방(사이트방문 설계 6절, 맡긴 세션 11-18) ── */
const VISIT_SUMMARY = () => ({
  판: 1, 만든때: new Date(Date.now() - 3600e3).toISOString(), 기간날수: 7, 세는쪽: ['/', '/lab/'], 안세는쪽: ['/a/'],
  방문: { 상태: '측정 전', 까닭: '아직 공개 전입니다.' }, 쪽: { 상태: '측정 전', 까닭: '아직 공개 전입니다.' }, 행동: { 상태: '측정 전', 까닭: '아직 공개 전입니다.' },
  검색: { 구글: { 상태: '권한 기다림', 까닭: '읽을 권한을 기다리고 있습니다.' }, 네이버: { 상태: '등록 전', 까닭: '아직 등록하지 않았습니다.' } },
  AI: { 상태: '측정 전', 까닭: '아직 묻지 않았습니다.' },
});
const visible = () => ({ ok: true, available: true, summary: VISIT_SUMMARY() });
function visitsFake(answer, onAsk = () => {}) {
  const asked = [];
  return { asked, api: { snapshot: async () => { asked.push(1); onAsk(); return typeof answer === 'function' ? answer(asked.length) : answer; } } };
}
const programKeys = h => (h.view.last().room?.programs || []).map(p => p.key);

test('a viewer account gets two objects beside the orb, 구독 and 방문자 분석, read once on the way into Solio and never flickering', async t => {
  let h = null, askedAt = -1;
  const viewer = visitsFake(visible(), () => { if (askedAt < 0) askedAt = h.view.log.length; });
  h = harness(t, { options: { siteVisits: viewer.api } });
  await settle();
  h.face.setState(signedIn());
  await settle(20);
  assert.equal(viewer.asked.length, 1, 'read once when Solio opens (the main process notes a waiting account at this read)');
  const arriveAt = h.view.log.findIndex(e => e[0] === 'arrive');
  assert.ok(askedAt >= 0 && askedAt <= arriveAt, 'asked on the way in, before the small orb lands, so the objects are there when the room shows');
  assert.deepEqual(programKeys(h), ['subs', 'visits']);
  assert.deepEqual(h.view.last().room.programs.map(p => p.label), ['구독', '방문자 분석']);
  assert.equal(h.view.last().room.prog, 'oneclick');
  assert.equal(h.view.last().room.visits.visible, true);
  assert.equal(h.view.last().room.visits.rows.length, 5);
  const counts = h.view.scenes.map(s => s.room?.programs?.length ?? 0);
  assert.ok(counts.every((n, i) => i === 0 || n >= counts[i - 1]), 'the objects appear once and do not come and go: ' + counts.join(','));
});

test('an account that is not a viewer, an app without the reader, and a guest keep Solio as it was, with no objects', async t => {
  const other = visitsFake({ ok: true, available: false });
  const o = harness(t, { options: { siteVisits: other.api } });
  await settle();
  o.face.setState(signedIn());
  await settle(20);
  assert.equal(other.asked.length, 1, 'a non-viewer still asks once, so the main process can note who opened Solio');
  assert.deepEqual(programKeys(o), []);
  assert.equal(o.view.last().room.prog, 'oneclick');
  assert.equal(o.face.handle('prog', 'visits'), false, 'a program that is not there never opens');
  assert.equal(o.face.handle('prog', 'subs'), false);

  const none = harness(t);
  await settle();
  none.face.setState(signedIn());
  await settle(20);
  assert.deepEqual(programKeys(none), [], 'an app without the reader has no objects');

  const viewer = visitsFake(visible());
  const g = harness(t, {
    initial: { status: 'signed-out' },
    options: { siteVisits: viewer.api, allowGuestEntry: () => true, onBrowse: () => ({ ok: true, action: 'purpose' }), onSelectPurpose: () => ({ ok: true }) },
  });
  await settle();
  g.face.handle('qa-guest');
  await settle(20);
  assert.equal(g.face.getState().phase, 'entered');
  assert.equal(g.view.last().room.space, 'solio');
  assert.deepEqual(programKeys(g), []);
  assert.equal(g.view.last().room.visits.visible, false);
  assert.equal(viewer.asked.length, 0, 'a guest never asks');
});

test('opening 방문자 분석 reads again, 구독 brings the subscriptions back, and signing out starts the next visit on 구독', async t => {
  const viewer = visitsFake(visible());
  const h = harness(t, { options: { siteVisits: viewer.api } });
  await settle();
  h.face.setState(signedIn());
  await settle(20);
  assert.equal(viewer.asked.length, 1);
  assert.equal(h.face.handle('prog', 'visits'), true);
  await settle(10);
  assert.equal(h.view.last().room.prog, 'visits');
  assert.equal(viewer.asked.length, 2, 'the summary is read again when the room opens (it changes once a day, there is no change notice)');
  assert.equal(h.face.handle('prog', 'subs'), true);
  assert.equal(h.view.last().room.prog, 'subs');
  h.face.handle('prog', 'visits');
  await settle(10);
  h.face.setState({ status: 'signed-out', accountKey: null, generation: 2 });
  await settle(30);
  assert.equal(h.face.handle('prog', 'visits'), false, 'nothing opens from the ask scene');
  h.face.setState(signedIn(ACCOUNT, 3));
  await settle(30);
  assert.equal(h.view.last().room.prog, 'oneclick', 'a new visit starts on 원클릭 (2026-12-06 2축)');
});

test('when the account changes with 방문자 분석 open, the objects go, the room is 구독 again, and a late answer is dropped', async t => {
  let release = null;
  const answers = new Map([[ACCOUNT, visible()], [OTHER, { ok: true, available: false }]]);
  let current = ACCOUNT;
  const asked = [];
  const api = { snapshot: () => { const who = current; asked.push(who); if (who === ACCOUNT && asked.length > 1) return new Promise(r => { release = () => r(answers.get(ACCOUNT)); }); return Promise.resolve(answers.get(who)); } };
  const h = harness(t, { options: { siteVisits: api } });
  await settle();
  h.face.setState(signedIn(ACCOUNT, 1));
  await settle(20);
  assert.equal(h.view.last().room.visits.visible, true);
  // 방문자 분석을 연 채 다시 읽는 동안 다른 계정이 들어온다. 늦게 온 앞 계정의 답은 버린다
  assert.equal(h.face.handle('prog', 'visits'), true);
  await settle(4);
  assert.equal(h.view.last().room.prog, 'visits');
  current = OTHER;
  const before = h.view.scenes.length;
  h.face.setState(signedIn(OTHER, 2));
  await settle(40);
  release?.();
  await settle(20);
  const room = h.view.last().room;
  assert.ok(room, 'the other account entered Solio');
  assert.equal(h.face.getState().accountKey, OTHER);
  assert.equal(room.visits.visible, false, 'the previous account answer is dropped');
  assert.deepEqual(programKeys(h), []);
  assert.equal(room.prog, 'oneclick');
  assert.ok(asked.includes(OTHER), 'the new account asks for itself');
  assert.ok(!h.view.scenes.slice(before).some(s => s.room?.visits?.visible), 'no scene after the change shows the previous answer');
});

test('a refusal during a token refresh keeps the answer the same account already has', async t => {
  let n = 0;
  const api = { snapshot: async () => (++n === 1 ? visible() : { ok: false, code: 'SIGN_IN_REQUIRED' }) };
  const h = harness(t, { options: { siteVisits: api } });
  await settle();
  h.face.setState(signedIn());
  await settle(20);
  h.face.handle('prog', 'visits');
  await settle(10);
  assert.equal(n, 2);
  assert.equal(h.view.last().room.visits.visible, true);
  assert.deepEqual(programKeys(h), ['subs', 'visits']);
  assert.equal(h.view.last().room.prog, 'visits');
});

test('the view writes summary words only as text and waits for the object names before opening a program', async () => {
  const src = fs.readFileSync(new URL('../renderer/orb-face-view.mjs', import.meta.url), 'utf8');
  const start = src.indexOf('/* ── 방문자 분석의 방');
  const end = src.indexOf('function setUnavailable(');
  assert.ok(start > 0 && end > start, 'the visits room code is where this test reads it');
  const room = src.slice(start, end);
  assert.doesNotMatch(room, /innerHTML|outerHTML|insertAdjacentHTML|createContextualFragment|DOMParser/, 'summary words never become markup');
  assert.match(room, /n\.textContent = String\(text\)/);
  assert.equal(src.split('innerHTML').length - 1, 2, 'only the fixed markup and dispose touch innerHTML');
  // 백업 오브제는 그 방과 함께 선다(11-20 백업·복구 탭 세션). 방의 할 일 단추도 글자로만 만든다
  assert.match(src, /data-orb-prog="backup"/, 'the backup object stands after subscriptions');
  assert.match(src, /data-room="solio-backup"/, 'with its room');
  assert.match(src, /const b = button\(a\.primary \? 'reread lead' : 'reread', a\.label,/, 'backup buttons are built with textContent');
  const { railSettleMs } = await import('../renderer/orb-face-view.mjs');
  assert.equal(railSettleMs(3), 620, 'three names: the sketch value');
  assert.equal(railSettleMs(2), 550, 'two names: 0.46 s plus one 70 ms step, with the same margin');
  assert.match(src, /Math\.max\(NEAR\.prog, railSince \+ settle - clock\(\)\)/);
  assert.match(src, /if \(!o \|\| event\.pointerType !== 'mouse'/, 'resting opens a program only for a mouse');
  const css = fs.readFileSync(new URL('../renderer/orb-face.css', import.meta.url), 'utf8');
  assert.match(css, /#portal-entry \.room-top\{[^}]*padding-bottom:34px;[^}]*mask-image:linear-gradient\(#000 calc\(100% - 30px\),transparent\)/, 'the last row stays above the bottom fade');
  assert.match(src, /<div class="room room-top" data-room="solio">/);
  assert.match(src, /<div class="room room-top" data-room="solio-visits" hidden>/);
  assert.match(css, /#portal-entry \.room\{position:absolute;[^}]*top:52%;transform:translateY\(-50%\)/, 'a Workspace or PULSE room keeps its centred place');
  // 2단계 첫 조각부터는 오브제 줄이 없는 계정의 솔리오 방도 위에서부터 놓는다. 줄을 펼쳐도 손 밑의 줄이 위로 밀리지 않는다(설계 검토 1차 ④)
  assert.doesNotMatch(css, /data-rail="1"\] \.room/, 'every account gets the Solio room placed from the top');
  assert.match(css, /#portal-entry \.more-in \.row,#portal-entry \.more-in \.row:last-child\{border:0;padding:8px 0;min-height:0\}/, 'opened inner lines drop the old launcher minimum height (.rows .row min-height:60px), so they sit 36 to 40 px apart as in the sketch');
  assert.match(css, /\.room-top\.scrolled\{-webkit-mask-image:linear-gradient\(transparent,#000 30px,#000 calc\(100% - 30px\),transparent\)/, 'a scrolled room fades its top edge too');
  assert.match(src, /r\.classList\.toggle\('scrolled', r\.scrollTop > 0\)/);
  assert.match(src, /if \(r\.classList\.contains\('scrolled'\) && !\(r\.scrollTop > 0\)\) r\.classList\.remove\('scrolled'\)/, 'a room shown again after being hidden drops a stale top fade (0.4.97 carbon A3)');
});

test('a first read refused during a refresh is read again once the account is signed in, and the objects appear then', async t => {
  let n = 0, refusing = true;
  const api = { snapshot: async () => (++n, refusing ? { ok: false, code: 'SIGN_IN_REQUIRED' } : visible()) };
  const h = harness(t, { options: { siteVisits: api } });
  await settle();
  h.face.setState(signedIn());
  await settle(20);
  const refused = n;
  assert.ok(refused >= 1 && refused <= 3, 'asked on the way in and, refused, once more on landing (and once by itself): ' + refused);
  refusing = false;
  assert.deepEqual(programKeys(h), [], 'no objects while the main process refuses');
  h.face.setState(signedIn());
  await settle(20);
  assert.equal(n, refused + 1, 'the next signed-in notice reads once more');
  assert.deepEqual(programKeys(h), ['subs', 'visits']);
  h.face.setState(signedIn());
  await settle(20);
  assert.equal(n, refused + 1, 'a read that was answered is not repeated on every notice');
});

test('a reread that ends in an exception keeps the answer already shown, so the objects do not go away (0.4.97 carbon A1)', async t => {
  let n = 0;
  const api = { snapshot: async () => { if (++n === 1) return visible(); throw new Error('ipc closed'); } };
  const h = harness(t, { options: { siteVisits: api } });
  await settle();
  h.face.setState(signedIn());
  await settle(20);
  assert.equal(h.face.handle('prog', 'visits'), true);
  await settle(10);
  assert.equal(n, 2);
  assert.deepEqual(programKeys(h), ['subs', 'visits']);
  assert.equal(h.view.last().room.visits.visible, true);
  assert.equal(h.view.last().room.prog, 'visits');
});

test('a first read that ends in an exception is not counted as read: it is tried once more by itself and again on the next notice (0.4.97 Fable F3)', async t => {
  let n = 0, failing = true;
  const api = { snapshot: async () => { n += 1; if (failing) throw new Error('ipc closed'); return visible(); } };
  const h = harness(t, { options: { siteVisits: api } });
  await settle();
  h.face.setState(signedIn());
  await settle(40);
  const tried = n;
  assert.ok(tried >= 2, 'read once more by itself after the exception: ' + tried);
  assert.deepEqual(programKeys(h), [], 'no objects while every read fails');
  await settle(40);
  assert.equal(n, tried, 'the read by itself happens once, not in a loop');
  failing = false;
  h.face.setState(signedIn());
  await settle(20);
  assert.equal(n, tried + 1, 'the next signed-in notice reads again');
  assert.deepEqual(programKeys(h), ['subs', 'visits']);
});

test('a first read refused while the main process was still refreshing is read once more by itself when no later notice comes (0.4.97 carbon A2)', async t => {
  // 첫 읽기의 답이 오기 전에 솔리오에 내려앉는다(그때의 읽기 요청은 읽는 중이라 막힌다). 그 뒤 첫 읽기가 거절로 돌아오고, 더 오는 알림은 없다
  let n = 0, release = null;
  const api = { snapshot: () => { n += 1; if (n === 1) return new Promise(r => { release = () => r({ ok: false, code: 'SIGN_IN_REQUIRED' }); }); return Promise.resolve(visible()); } };
  const h = harness(t, { options: { siteVisits: api } });
  await settle();
  h.face.setState(signedIn());
  await settle(20);
  assert.equal(n, 1, 'the landing read was held back by the read in flight');
  release();
  await settle(40);
  assert.ok(n >= 2, 'read again after the refusal: ' + n);
  assert.deepEqual(programKeys(h), ['subs', 'visits']);
  const shown = h.view.scenes.map(s => s.room?.programs?.length ?? 0);
  assert.ok(shown.every((c, i) => i === 0 || c >= shown[i - 1]), 'the objects appear once: ' + shown.join(','));
});

/* ── 솔리오 「계정 건강」 오브제와 방(계정건강 PC앱_구현설계 10절 · 11절) ── */
const HEALTH_SUMMARY = () => ({
  판: 1, 만든때: new Date(Date.now() - 3600e3).toISOString(), 숫자: { 게시: new Date(Date.now() - 2 * 3600e3).toISOString(), 팔로워: '2026-11-19' },
  방: {
    say: '진단한 계정 둘 가운데 하나가 건강합니다.', then: '하나는 건강하지 않습니다.', scope: '진단 2 · 아직 이른 계정 1',
    rows: [
      { key: 'a-instagram', nm: '인스타그램 @a', mid: '보고 지나가는 계정', val: '건강하지 않음', when: '팔로워 0 · 한 편 133번', now: 1, unread: 0, more: [
        ['say', '한 편의 조회는 133번쯤입니다.'], ['good', '잘하고 있는 것', '꾸준히 올립니다.'], ['head', '조회 1,000번이 가는 길'],
        ['flow', [{ 이름: '첫 장면', 명: 348.5, 큰: null, 글: '349명이 3초 넘게 봅니다', 판정: '보통', 샘: false }, { 이름: '반응', 명: 1.46, 큰: null, 글: '1.5명이 반응합니다', 판정: '나쁨', 샘: true }], '반응에서 가장 많이 샙니다.'],
        ['text', '잘된 편은 첫 장면에서 다릅니다.'], ['row', '본 사람이 반응하는가', '평균의 23%입니다.', '나쁨', '평균의 23%', 1], ['row', '꾸준히 올리는가', '지난 14일 동안 9편입니다.', '좋음', '2주에 9편', 0],
        ['do', '할 일 1', '보낼 까닭을 넣습니다.'], ['do', '할 일 2', '끝 장면에서 다음 편을 예고합니다.'], ['goal', '다음 목표', '조회 1,000번마다 공유 2.4번입니다.'], ['note', '재지 못한 것은 없습니다.'],
      ] },
      { key: 'b-tiktok', nm: '틱톡 @b', mid: '고른 계정', val: '건강함', when: '팔로워 177 · 한 편 917번', now: 0, unread: 0, more: [['say', '고르게 붙잡습니다.']] },
    ],
  },
});
const healthy = () => ({ ok: true, available: true, summary: HEALTH_SUMMARY() });
const unseen = () => ({ ok: true, available: false });
const readFake = answer => {
  const asked = [];
  return { asked, api: { snapshot: async () => { asked.push(1); return typeof answer === 'function' ? answer(asked.length) : answer; } } };
};

test('계정 건강 stands after 방문자 분석, and each read program stands only when it is visible (both, one of two, none)', async t => {
  const cases = [
    [visible(), healthy(), ['subs', 'visits', 'health'], ['구독', '방문자 분석', '계정 건강']],
    [visible(), unseen(), ['subs', 'visits'], ['구독', '방문자 분석']],
    [unseen(), healthy(), ['subs', 'health'], ['구독', '계정 건강']],
    [unseen(), unseen(), [], []],
  ];
  for (const [v, hv, keys, labels] of cases) {
    const visits = readFake(v), health = readFake(hv);
    const h = harness(t, { options: { siteVisits: visits.api, snsHealth: health.api } });
    await settle();
    h.face.setState(signedIn());
    await settle(20);
    assert.deepEqual(programKeys(h), keys);
    assert.deepEqual((h.view.last().room.programs || []).map(p => p.label), labels);
    assert.equal(h.view.last().room.prog, 'oneclick');
    assert.equal(h.view.last().room.health.visible, hv.available === true);
    // 방문자 분석을 묻는 호출은 계정 건강이 보이든 말든 솔리오를 열 때 한 번이다(계정건강 설계 7절의 전제: 그때 볼 계정 대기 줄이 남는다)
    assert.equal(visits.asked.length, 1, 'the 방문자 분석 read stays on the way into Solio');
    assert.equal(health.asked.length, 1, 'the 계정 건강 summary is read once on the way into Solio');
    assert.equal(h.face.handle('prog', 'health'), keys.includes('health'), 'only a program that is there opens');
  }
});

test('opening 계정 건강 reads it again and only it, shows its lines, and 구독 brings the subscriptions back', async t => {
  const visits = readFake(visible()), health = readFake(healthy());
  const h = harness(t, { options: { siteVisits: visits.api, snsHealth: health.api } });
  await settle();
  h.face.setState(signedIn());
  await settle(20);
  assert.equal(h.face.handle('prog', 'health'), true);
  await settle(10);
  const room = h.view.last().room;
  assert.equal(room.prog, 'health');
  assert.equal(health.asked.length, 2, 'the summary is read again when the room opens');
  assert.equal(visits.asked.length, 1, 'opening 계정 건강 does not read 방문자 분석');
  assert.equal(room.health.say, '진단한 계정 둘 가운데 하나가 건강합니다.');
  assert.equal(room.health.scope, '진단 2 · 아직 이른 계정 1');
  assert.match(room.health.when, /^게시 숫자는 .+, 팔로워는 11월 19일에 잰 값입니다\./);
  assert.deepEqual(room.health.rows.map(r => r.key), ['a-instagram', 'b-tiktok']);
  const more = room.health.rows[0].more;
  assert.deepEqual(more.map(m => m[0]), ['say', 'good', 'head', 'flow', 'text', 'row', 'row', 'do', 'do', 'goal', 'note']);
  assert.deepEqual(more[3][1].map(s => [s.name, s.big, s.leak]), [['조회', '1,000', false], ['첫 장면', '349', false], ['반응', '1.5', true]]);
  assert.deepEqual(more.filter(m => m[0] === 'row').map(m => m[5]), [1, 0], 'the summary marks the bad signal');
  assert.equal(h.face.handle('prog', 'subs'), true);
  assert.equal(h.view.last().room.prog, 'subs');
  assert.equal(h.face.handle('prog', 'visits'), true);
  await settle(10);
  assert.equal(health.asked.length, 2, 'opening 방문자 분석 does not read 계정 건강');
});

test('when the account changes with 계정 건강 open, its object goes, the room is 구독 again, and a late answer is dropped', async t => {
  let release = null, current = ACCOUNT;
  const asked = [];
  const api = { snapshot: () => { const who = current; asked.push(who); if (who === ACCOUNT && asked.length > 1) return new Promise(r => { release = () => r(healthy()); }); return Promise.resolve(who === ACCOUNT ? healthy() : unseen()); } };
  const h = harness(t, { options: { snsHealth: api } });
  await settle();
  h.face.setState(signedIn(ACCOUNT, 1));
  await settle(20);
  assert.deepEqual(programKeys(h), ['subs', 'health'], 'an app whose 방문자 분석 is not shown still gets 계정 건강');
  assert.equal(h.face.handle('prog', 'health'), true);
  await settle(4);
  assert.equal(h.view.last().room.prog, 'health');
  current = OTHER;
  const before = h.view.scenes.length;
  h.face.setState(signedIn(OTHER, 2));
  await settle(40);
  release?.();
  await settle(20);
  const room = h.view.last().room;
  assert.equal(h.face.getState().accountKey, OTHER);
  assert.equal(room.health.visible, false, 'the previous account answer is dropped');
  assert.deepEqual(programKeys(h), []);
  assert.equal(room.prog, 'oneclick');
  assert.ok(asked.includes(OTHER), 'the new account asks for itself');
  assert.ok(!h.view.scenes.slice(before).some(s => s.room?.health?.visible), 'no scene after the change shows the previous answer');
});

test('a refusal during a refresh or a read that throws keeps the 계정 건강 answer already shown', async t => {
  let n = 0;
  const api = { snapshot: async () => { n += 1; if (n === 1) return healthy(); if (n === 2) return { ok: false, code: 'SIGN_IN_REQUIRED' }; throw new Error('ipc closed'); } };
  const h = harness(t, { options: { snsHealth: api } });
  await settle();
  h.face.setState(signedIn());
  await settle(20);
  h.face.handle('prog', 'health');
  await settle(10);
  h.face.handle('prog', 'subs');
  h.face.handle('prog', 'health');
  await settle(10);
  assert.equal(n, 3);
  assert.deepEqual(programKeys(h), ['subs', 'health']);
  assert.equal(h.view.last().room.health.visible, true);
  assert.equal(h.view.last().room.prog, 'health');
});

test('a first 계정 건강 read refused during a refresh is read again once the account is signed in', async t => {
  let n = 0, refusing = true;
  const api = { snapshot: async () => (++n, refusing ? { ok: false, code: 'SIGN_IN_REQUIRED' } : healthy()) };
  const h = harness(t, { options: { snsHealth: api } });
  await settle();
  h.face.setState(signedIn());
  await settle(20);
  const refused = n;
  assert.ok(refused >= 1 && refused <= 3, 'asked on the way in and, refused, once more by itself: ' + refused);
  assert.deepEqual(programKeys(h), []);
  refusing = false;
  h.face.setState(signedIn());
  await settle(20);
  assert.equal(n, refused + 1, 'the next signed-in notice reads once more');
  assert.deepEqual(programKeys(h), ['subs', 'health']);
});

test('when 계정 건강 stops being shown while it is open, Solio goes back to 구독 and 방문자 분석 stays', async t => {
  const health = readFake(k => (k <= 2 ? healthy() : unseen()));
  const visits = readFake(visible());
  const h = harness(t, { options: { siteVisits: visits.api, snsHealth: health.api } });
  await settle();
  h.face.setState(signedIn());
  await settle(20);
  assert.equal(h.face.handle('prog', 'health'), true);
  await settle(10);
  assert.equal(h.view.last().room.prog, 'health');
  h.face.handle('prog', 'subs');
  assert.equal(h.face.handle('prog', 'health'), true);
  await settle(10);
  assert.equal(health.asked.length, 3);
  assert.deepEqual(programKeys(h), ['subs', 'visits']);
  assert.equal(h.view.last().room.prog, 'subs');
  assert.equal(h.view.last().room.health.visible, false);
});

test('a summary that could not be read still opens 계정 건강 and says why, and a guest never gets or asks for it', async t => {
  // 손님으로 들어온 솔리오에는 계정 건강이 없고, 본체에 묻지도 않는다(카본 A)
  const guestHealth = readFake(healthy());
  const g = harness(t, {
    initial: { status: 'signed-out' },
    options: { snsHealth: guestHealth.api, allowGuestEntry: () => true, onBrowse: () => ({ ok: true, action: 'purpose' }), onSelectPurpose: () => ({ ok: true }) },
  });
  await settle();
  g.face.handle('qa-guest');
  await settle(20);
  assert.equal(g.face.getState().phase, 'entered');
  assert.equal(g.view.last().room.space, 'solio');
  assert.deepEqual(programKeys(g), []);
  assert.equal(g.view.last().room.health.visible, false);
  assert.equal(g.face.handle('prog', 'health'), false);
  assert.equal(guestHealth.asked.length, 0, 'a guest never asks');

  const health = readFake({ ok: false, available: true, code: 'VERSION', version: 2, supported: 1 });
  const h = harness(t, { options: { snsHealth: health.api } });
  await settle();
  h.face.setState(signedIn());
  await settle(20);
  assert.deepEqual(programKeys(h), ['subs', 'health']);
  h.face.handle('prog', 'health');
  await settle(10);
  const room = h.view.last().room.health;
  assert.equal(room.say, '진단을 읽지 못했습니다.');
  assert.equal(room.then, '진단 도구가 새 꼴로 썼습니다. 앱을 업데이트하면 보입니다.');
  assert.deepEqual(room.rows, []);
});

test('the 계정 건강 room is drawn as text only, with its own row box, the six new line kinds, and the object names timed by how many are shown', async () => {
  const src = fs.readFileSync(new URL('../renderer/orb-face-view.mjs', import.meta.url), 'utf8');
  assert.match(src, /<div class="room room-top" data-room="solio-health" hidden>/);
  assert.match(src, /<div class="rows vis hea rise" style="--i:3" role="group" aria-label="SNS 계정 건강" data-hea-rows><\/div>/);
  assert.match(src, /data-orb-prog="health"/);
  const start = src.indexOf('/* ── 방문자 분석의 방');
  const end = src.indexOf('function setUnavailable(');
  const room = src.slice(start, end);
  for (const kind of ['head', 'text', 'flow']) assert.match(room, new RegExp(`kind === '${kind}'`), kind);
  assert.match(room, /kind === 'good' \|\| kind === 'goal' \|\| kind === 'do'/);
  assert.match(room, /el\('div', mark \? 'row sub now' : 'row sub'\)/, 'a marked signal line is bright');
  assert.match(room, /kind === 'do' && firstDo \? ' first' : ''/, 'the first to-do has a line above it');
  assert.match(room, /cell\.setAttribute\('role', 'listitem'\)/);
  assert.doesNotMatch(room, /innerHTML|outerHTML|insertAdjacentHTML|createContextualFragment|DOMParser/, 'summary words never become markup');
  assert.match(src, /for \(const box of readBoxes\) \{\s+box\.addEventListener\('pointerout', onVisOut\);/, 'the 계정 건강 rows fold like the 방문자 분석 rows');
  // 12-03 유호님 「마우스오버하면 계속 자동으로 목록이 내려가져서 멀미나고 어지러워」: 어느 줄 묶음도 마우스를 올리거나 Tab 초점이 지나가는 것만으로 열지 않는다
  assert.doesNotMatch(src, /onVisOver|onSubOver|onVisFocus|onSubFocus/, 'no row box opens a row on hover or focus');
  assert.doesNotMatch(src, /setTimeout\(\(\) => \{[^}]*openVis\(/, 'no timer opens a row');
  assert.match(src, /const onVisLeave = event => \{ const box = event\?\.currentTarget \|\| app\.visRows;/, 'leaving a box folds that box only');
  assert.match(src, /for \(const c of box \? \[box\] : \[\.\.\.readBoxes, app\.rows, \.\.\.asideBoxes\]\)/);
  // 오브제가 넷이면 690ms. 펼치는 늦춤(--k)은 보이는 차례라 가운데 오브제가 빠져도 railSettleMs와 맞는다
  const { railSettleMs } = await import('../renderer/orb-face-view.mjs');
  assert.equal(railSettleMs(4), 690);
  assert.match(src, /const at = String\(k\+\+\);\s+if \(o\.style\.getPropertyValue\('--k'\) !== at\) o\.style\.setProperty\('--k', at\);/);
  const css = fs.readFileSync(new URL('../renderer/orb-face.css', import.meta.url), 'utf8');
  assert.match(css, /#portal-entry \.rows\.hea\{grid-template-columns:minmax\(150px,240px\) minmax\(0,1fr\) max-content minmax\(150px,max-content\)\}/, 'the status column keeps its words on one line');
  for (const sel of ['.more-head', '.more-text', '.flow', '.step', '.step.leak', '.more-in .row.do.first']) assert.ok(css.includes('#portal-entry ' + sel + '{') || css.includes('#portal-entry ' + sel + ','), sel);
  const narrow = css.slice(css.indexOf('@media (max-width:640px){'));
  assert.match(narrow, /#portal-entry \.row\.good \.mid,#portal-entry \.row\.goal \.mid,#portal-entry \.row\.do \.mid\{grid-column:1 \/ -1;grid-row:2\}/, 'a narrow window puts the words under the name');
  // 641~1000px에서는 펼친 줄의 풀어 쓴 글이 이름 아래 온 폭으로 내려온다(Fable F1)
  assert.match(css, /@media \(min-width:641px\) and \(max-width:1000px\)\{\s+#portal-entry \.rows\.hea \.more-in \.row\.sub\{row-gap:4px\}/);
  assert.match(css, /#portal-entry \.rows\.hea \.more-in \.row\.sub > \.mid\{grid-column:1 \/ -1;grid-row:2;max-width:52em\}/);
  // 길의 단계를 둘씩 놓는 규칙은 900px 아래 전체이고, 무게가 같은 단계 규칙 뒤에 있어야 이긴다(카본 A1)
  const twoByTwo = css.search(/@media \(max-width:900px\)\{\s+#portal-entry \.step\{flex-basis:50%;/);
  assert.ok(twoByTwo > css.indexOf('#portal-entry .step + .step{') && twoByTwo > css.indexOf('#portal-entry .step{flex:1 1 0;'), 'the two-by-two step rule comes after the base step rules');
});

/* ── 2단계 첫 조각 · 구 곁의 펼침(2단계_첫조각_구현설계.md 1.3절) ── */
test('after entering, the orb opens a fan beside it instead of the centred chooser; pressing pins it and pressing again closes it', async t => {
  const h = harness(t);
  await settle();
  h.face.setState(signedIn());
  await settle();
  assert.equal(h.view.last().fan.open, false);
  assert.equal(h.view.last().switch, null, 'the centred chooser is only for the entry step');
  h.face.handle('open-switch');
  await settle();
  const s = h.view.last();
  assert.deepEqual([s.layer, s.fan.open, s.fan.pin], ['app', true, true], 'the room stays, only dimmed');
  assert.ok(h.view.log.some(e => e[0] === 'move' && e[1] === 'fan'), 'the orb grows into the fan pose');
  h.face.handle('open-switch');
  await settle();
  assert.equal(h.view.last().fan.open, false);
  assert.ok(h.view.log.filter(e => e[0] === 'move').at(-1)[1] === 'home');
});

test('resting near the orb opens an unpinned fan that leaving closes; a pinned fan ignores leaving', async t => {
  const h = harness(t);
  await settle();
  h.face.setState(signedIn());
  await settle();
  h.face.handle('fan-near');
  await settle();
  assert.deepEqual([h.view.last().fan.open, h.view.last().fan.pin], [true, false]);
  h.face.handle('fan-leave');
  await settle();
  assert.equal(h.view.last().fan.open, false);
  h.face.handle('fan-near');
  await settle();
  h.face.handle('open-switch');
  await settle();
  assert.deepEqual([h.view.last().fan.open, h.view.last().fan.pin], [true, true], 'pressing a fan opened by resting pins it');
  h.face.handle('fan-leave');
  await settle();
  assert.equal(h.view.last().fan.open, true, 'a pinned fan stays when the hand leaves');
});

test('Esc closes the fan and leaves focus on the orb; resting and closing do not move focus', async t => {
  const h = harness(t);
  await settle();
  h.face.setState(signedIn());
  await settle();
  h.face.handle('fan-near');
  await settle();
  const before = h.view.last().focusSeq;
  h.face.handle('fan-leave');
  await settle();
  assert.equal(h.view.last().focusSeq, before, 'closing by leaving keeps focus where it is');
  h.face.handle('open-switch');
  await settle();
  assert.ok(h.face.handle('escape'));
  await settle();
  assert.deepEqual([h.view.last().fan.open, h.view.last().focus], [false, 'here']);
});

test('with an old screen open, the orb closes it quietly and opens the fan pinned', async t => {
  const h = harness(t);
  await settle();
  h.face.setState(signedIn());
  await settle();
  // 계정 어댑터가 없는 호스트의 「계정」은 옛 내 계정 화면을 연다(남은 옛 화면 하나)
  h.face.handle('foot', 'account');
  await settle();
  assert.equal(h.face.clientMode(), 'legacy');
  h.face.handle('open-switch');
  await settle();
  assert.equal(h.face.clientMode(), 'app');
  assert.deepEqual([h.view.last().fan.open, h.view.last().fan.pin], [true, true]);
});

test('「설정」 opens the settings room and never the old screen, 「계정」 falls back to it only without the account bridge, and the launcher keeps only the account branch (설계 9.2)', async t => {
  const h = harness(t);
  await settle();
  h.face.setState(signedIn());
  await settle();
  h.face.handle('foot', 'account');
  await settle();
  assert.deepEqual(h.calls.filter(c => c[0] === 'openLegacy').at(-1).slice(0, 2), ['openLegacy', 'account'], 'a host without faceOptions.rooms keeps the old screen');
  assert.ok(h.face.handle('escape'));
  const before = h.calls.filter(c => c[0] === 'openLegacy').length;
  h.face.handle('foot', 'settings');
  assert.deepEqual([h.view.last().aside, h.view.last().focus, h.face.clientMode()], ['settings', 'aside', 'app'], 'even a host without the settings bridge opens the room');
  assert.equal(h.calls.filter(c => c[0] === 'openLegacy').length, before, 'the old settings screen is not opened');
  assert.equal(h.view.last().rooms.settings.say, '여기서는 새 판을 받을 수 없습니다.');
  const launcher = fs.readFileSync(new URL('../renderer/launcher.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(launcher, /data-subs="manage"|orbManageTimer/, 'the old 25-try click loop is gone');
  assert.doesNotMatch(launcher, /kind==='subscriptions'|kind==='settings'/);
  assert.match(launcher, /function openOrbLegacy\(kind\)\{if\(kind==='account'\)showView\('account'\);\}/, 'the village record still uses the old account screen, and nothing else does');
  // PC 0.5.0: 옛 보기는 내 계정 하나만 남았다. 다른 이름은 내 계정을 닫을 뿐이다(PC 0.5.0 설계 4.2-2)
  assert.match(launcher, /function showView\(next\)\{\r?\n  if\(next!=='account'\)\{hideAccount\(\);return;\}/, 'the old account screen cannot lead to any other old view');
});

test('the view opens the fan only on Enter, Space or the down arrow, never on focus alone (설계 검토 1차 1)', () => {
  const src = fs.readFileSync(new URL('../renderer/orb-face-view.mjs', import.meta.url), 'utf8');
  assert.match(src, /if \(!scene\.fan\?\.open && onOrb && event\.key === 'ArrowDown'\) \{ event\.preventDefault\(\); onAction\('open-switch'\); return; \}/);
  assert.doesNotMatch(src, /here-orb[^\n]*focusin|orbBtn\.addEventListener\('focus/, 'no focus listener on the orb opens the fan');
  assert.match(src, /root\.addEventListener\('pointermove', onRootMove/, 'resting is measured on the root that also covers the drag band (1차 3가)');
  assert.match(src, /const ox = hp\.x - HOME_R, oy = hp\.y - HOME_R/, 'the fan is placed from the real small orb, not the sketch 16 (1차 ①)');
  assert.match(src, /clearTimeout\(progTimer\); clearTimeout\(subTimer\); clearTimeout\(visTimer\);/, 'opening clears the resting timers (1차 4)');
  assert.match(src, /restoringVis = true; try \{ again\.focus/, 'a redraw that restores focus does not reopen a row');
});

test('while the fan is open the hidden name, the object row and the dimmed rooms leave the Tab order; hidden rooms do not take Esc (카본 A1 · A6)', () => {
  const src = fs.readFileSync(new URL('../renderer/orb-face-view.mjs', import.meta.url), 'utf8');
  assert.match(src, /const back = \[app\.nameBtn, app\.rail, app\.seg, app\.solio, app\.backup, app\.visits, app\.health, app\.workflows, app\.office, bizRoom, app\.space, app\.todoBar, app\.todo, frEl, app\.todoDone, \.\.\.Object\.values\(app\.asides\)\.map\(a => a\.room\)\]\.filter\(Boolean\);/, 'the rooms opened from the fan leave the Tab order too, the office room, the 사업계획서 room, the 한 번에 처리 bar and card, the 처음 안내 card, the 일감 · 사무실 groove and the finished list among them (공간 지도 검수 c FA1, solio-todo 카본 A3, 솔리오_첫화면_20261201, 처음 안내 12-02)');
  assert.match(src, /if \(open\) \{ const a = doc\.activeElement; if \(a && back\.some\(x => x\.contains\(a\)\)\) \{ fanReturn = f\.pin \? null : a; app\.orbBtn\.focus/, 'focus inside them moves to the visible orb before they turn inert');
  // 알림함이 선 동안에는 가려진 방도 함께 빠진다(솔리오_알림함_20261202). 머리 줄의 단추는 그대로 쓴다
  assert.match(src, /for \(const x of back\) \{ const off = open \|\| ibCovered\.includes\(x\); if \(x\.inert !== off\) x\.inert = off; \}/);
  assert.match(src, /\[\.\.\.root\.querySelectorAll\('\.more\.open:not\(\.fixed\)'\)\]\.some\(m => !m\.closest\('\[hidden\]'\)\)/, 'a pinned row left in a hidden room does not swallow Esc, and a row that always stays open (사무실 대화 짜임) is not one to fold');
});

test('공간 지도 검수 c FA2 → 대화 짜임 설계 검토 10: with reduced motion, picking another chat redraws the floor so the picked desk lights up', () => {
  const src = fs.readFileSync(new URL('../renderer/orb-face-view.mjs', import.meta.url), 'utf8');
  assert.match(src, /isOpen: key => !!key && key === chatSel,/, 'the lit desk is the picked chat');
  assert.match(src, /if \(selChanged && reduced\(\)\) officeFloor\.redraw\(\);/);
});

test('a focus the fan puts back after 「다시 확인」 makes no tick and lights no space, and only a focus that fell to the page is put back (pc-fan-p3 Fable F1 · F2)', () => {
  // 확인 창은 OS 초점을 갖지 않아 focusin이 돌지 않는다. 그래서 막이를 소스로 지킨다(실제 창 장면 6-3은 초점 자리만 본다)
  const src = fs.readFileSync(new URL('../renderer/orb-face-view.mjs', import.meta.url), 'utf8');
  assert.match(src, /const onFanPoint = event => \{\r?\n    if \(fanRestoring\) return;/, 'onFanPoint ignores the focus the fan puts back');
  assert.match(src, /fanRestoring = true;\r?\n        try \{ target\?\.focus\?\.\(\{ preventScroll: true \}\); \} catch \{[^}]*\} finally \{ fanRestoring = false; \}/, 'the guard wraps the put-back focus and always comes down');
  assert.match(src, /if \(!a \|\| a === doc\.body\) \{/, 'a focus the person moved elsewhere is left alone');
});

test('a redraw keeps focus on 「계정 관리」 inside an open row instead of dropping it to the page (카본 A4)', () => {
  const src = fs.readFileSync(new URL('../renderer/orb-face-view.mjs', import.meta.url), 'utf8');
  assert.match(src, /keepAct = fa && inner\.contains\(fa\) \? fa\.dataset\?\.orbAct \|\| '' : null, keepRoom = /);
  assert.match(src, /if \(keepAct !== null\) refocusIn\(b, keepAct, keepRoom\);/);
  assert.match(src, /if \(home\) refocusIn\(home, innerAt\.act, innerAt\);/);
  // 팁 반응 단추(방 동작)도 같은 단추로 되살린다(2단계 둘째 조각 화면 검수 A)
  assert.match(src, /roomAct: fa\.dataset\?\.roomAct, roomArg: fa\.dataset\?\.roomArg/);
  assert.match(src, /x\.dataset\.roomAct === at\.roomAct && \(x\.dataset\.roomArg \|\| ''\) === \(at\.roomArg \|\| ''\)/);
});

test('keeping the pressed button in view follows the open inside and the focus at measuring time (2단계 둘째 조각 화면 검수 A)', () => {
  const src = fs.readFileSync(new URL('../renderer/orb-face-view.mjs', import.meta.url), 'utf8');
  assert.match(src, /endAt = more\?\.classList\?\.contains\('more'\) \? more\.offsetTop \+ more\.offsetHeight/);
  assert.match(src, /const cur = doc\.activeElement, a = cur && inner\.contains\(cur\) \? cur : a0;/);
  assert.match(src, /whole = a\.closest\?\.\('\.confirm'\) \|\| a/);
});

test('a fan opened by resting returns focus when it closes, and a pause resets the approach speed (대체 검수 F5 · F6)', () => {
  const src = fs.readFileSync(new URL('../renderer/orb-face-view.mjs', import.meta.url), 'utf8');
  assert.match(src, /fanReturn = f\.pin \? null : a; app\.orbBtn\.focus/, 'only an unpinned (resting) fan remembers where focus was');
  assert.match(src, /if \(back0 && back0\.isConnected && doc\.activeElement === app\.orbBtn && !back0\.closest\?\.\('\[inert\],\[hidden\]'\)\)/);
  assert.match(src, /ptrPx\.v = ptrPx\.t && dt > 0 && dt < 200 \? Math\.hypot\(event\.clientX - ptrPx\.x, event\.clientY - ptrPx\.y\) \/ dt : 0;/);
});

/* ── 2단계 둘째 조각 첫 묶음: 계정 관리 방과 요금 줄(2단계_둘째조각_구현설계.md 1.3절 · 9절 · 12.1절) ── */
const roomRow = (id, service, extra = {}) => ({ id, service, source: 'auto', label: service, kind: 'weekly', state: 'ok', plan: 'pro', email: id + '@example.com', folder: true, live: { readAt: Date.now() - 60e3, weekly: { usedPercent: 20, resetsAt: Date.now() + 3 * 864e5 } }, ...extra });
function roomHarness(t, rows = [roomRow('c', 'claude', { price: 290000, currency: 'KRW', billDay: 9 }), roomRow('g', 'gpt')]) {
  let snap = { ok: true, seq: 1, rows, check: { at: Date.now() - 60e3 }, usage: { accounts: {} }, settings: {}, tools: {}, login: null };
  const saved = [];
  let push = null;
  const subscriptions = {
    snapshot: async () => snap,
    check: async () => ({ ...snap, seq: snap.seq + 1 }),
    onChanged: fn => { push = fn; return () => {}; },
    save: async patch => {
      saved.push(patch);
      snap = { ...snap, seq: snap.seq + 1, rows: patch.remove ? snap.rows.filter(r => r.id !== patch.remove) : snap.rows, settings: { ...snap.settings, ...(patch.settings || {}) } };
      return snap;
    },
  };
  const h = harness(t, { options: { subscriptions } });
  return { ...h, saved, push: value => { snap = value; push?.(value); }, snap: () => snap };
}
const removeLabel = (scene, key) => scene.rooms.manage.rows.find(r => r.key === key).more.filter(x => x[0] === 'acts').flatMap(x => x[1]).find(a => a[1] === 'remove')[0];

test('the cost line stands under the subscription rows once a subscription row exists', async t => {
  const h = roomHarness(t);
  await settle();
  h.face.setState(signedIn());
  await settle(30);
  const solio = h.view.last().room.solio;
  assert.deepEqual(solio.extra.map(r => r.key), ['cost']);
  assert.match(solio.extra[0].mid, /^한 달 290,000원/);
  const none = roomHarness(t, []);
  await settle();
  none.face.setState(signedIn());
  await settle(30);
  assert.deepEqual(none.view.last().room.solio.extra, []);
});

test('「계정 관리」 inside a subscription row opens the room on that subscription’s first account', async t => {
  const h = roomHarness(t);
  await settle();
  h.face.setState(signedIn());
  await settle(30);
  h.face.handle('connect', 'gpt');
  const s = h.view.last();
  assert.deepEqual([s.aside, s.focus, s.rooms.manage.opening?.key], ['manage', 'aside', 'a:g']);
  assert.equal(s.rooms.manage.say, '연결한 계정은 둘입니다.');
  assert.ok(!h.calls.some(c => c[0] === 'openLegacy'));
  h.face.handle('aside-back');
  assert.deepEqual([h.view.last().aside, h.view.last().rooms, h.view.last().focus], [null, null, 'aside-return']);
});

test('Esc closes the fan first, then the old screen, then the room (설계 9.1)', async t => {
  const h = roomHarness(t);
  await settle();
  h.face.setState(signedIn());
  await settle(30);
  h.face.handle('subs-manage');
  h.face.handle('open-switch');
  assert.deepEqual([h.view.last().fan.open, h.view.last().aside], [true, 'manage'], 'the fan opens over the room');
  assert.ok(h.face.handle('escape'));
  assert.deepEqual([h.view.last().fan.open, h.view.last().aside], [false, 'manage'], 'Esc closes the fan and keeps the room');
  // 계정 어댑터가 없는 호스트의 「계정」은 옛 내 계정 화면을 연다. 방은 그 밑에 남는다
  h.face.handle('foot', 'account');
  assert.equal(h.face.clientMode(), 'legacy');
  assert.equal(h.view.last().aside, 'manage', 'the room is kept under the old screen');
  assert.ok(h.face.handle('escape'));
  assert.deepEqual([h.face.clientMode(), h.view.last().aside, h.view.last().focus], ['app', 'manage', 'legacy-return'], 'back in the room, focus goes where the old screen was opened');
  assert.ok(h.face.handle('escape'));
  assert.equal(h.view.last().aside, null);
  assert.equal(h.face.handle('escape'), false, 'nothing left to close');
});

test('the twice press of 「지우기」 survives a fresh scene, ignores a second press within 0.6 s, and removes on a later one', async t => {
  const h = roomHarness(t);
  await settle();
  h.face.setState(signedIn());
  await settle(30);
  h.face.handle('subs-manage');
  h.face.handle('room', { room: 'manage', key: 'a:g', act: 'remove' });
  await settle();
  assert.equal(removeLabel(h.view.last(), 'a:g'), '한 번 더 누르면 지웁니다');
  h.push({ ...h.snap(), seq: h.snap().seq + 1 });
  await settle();
  assert.equal(removeLabel(h.view.last(), 'a:g'), '한 번 더 누르면 지웁니다', 'a fresh snapshot keeps the question');
  h.face.handle('room', { room: 'manage', key: 'a:g', act: 'remove' });
  await settle();
  assert.deepEqual(h.saved, [], 'a press inside 0.6 s is not taken');
  await new Promise(resolve => setTimeout(resolve, ROOM_TIMING.armGuard + 20));
  h.face.handle('room', { room: 'manage', key: 'a:g', act: 'remove' });
  await settle();
  assert.deepEqual(h.saved, [{ remove: 'g' }]);
  assert.ok(!h.view.last().rooms.manage.rows.some(r => r.key === 'a:g'));
  assert.equal(h.view.last().rooms.manage.foot, 'Codex g 계정 줄을 지웠습니다.');
});

test('room actions are refused while no room is open, except the cost line of the subscriptions room', async t => {
  const h = roomHarness(t);
  await settle();
  h.face.setState(signedIn());
  await settle(30);
  assert.equal(h.face.handle('room', { room: 'manage', key: 'a:g', act: 'remove' }), false);
  assert.equal(h.face.handle('room', { room: 'solio', key: 'cost', act: 'rate-save', fields: { usdKrw: '1500' } }), true);
  await settle();
  assert.deepEqual(h.saved, [{ settings: { usdKrw: 1500 } }]);
});

test('another space, a sign-out and another account close the room and clear its state', async t => {
  const h = roomHarness(t);
  await settle();
  h.face.setState(signedIn());
  await settle(30);
  h.face.handle('subs-manage');
  h.face.handle('go', 'solio');
  assert.deepEqual([h.view.last().aside, h.view.last().focus], [null, 'here'], 'choosing the current space in the fan comes back to its first room');
  h.face.handle('subs-manage');
  h.face.handle('room', { room: 'manage', key: 'a:g', act: 'remove' });
  await settle();
  assert.equal(removeLabel(h.view.last(), 'a:g'), '한 번 더 누르면 지웁니다');
  h.face.setState({ status: 'signed-out', generation: 2 });
  await settle();
  assert.equal(h.view.last().aside ?? null, null);
  h.face.setState(signedIn(ACCOUNT, 3));
  await settle(30);
  h.face.handle('subs-manage');
  assert.equal(removeLabel(h.view.last(), 'a:g'), '지우기', 'the question from before the sign-out is gone');
  h.face.setState(signedIn(OTHER, 4));
  await settle(30);
  assert.equal(h.view.last().aside ?? null, null, 'another account closes the room');
});

/* ── 2단계 둘째 조각 둘째 묶음: 모델별 토큰 줄과 내 계정 방(2단계_둘째조각_구현설계.md 3절 · 5절 · 8.3절 · 9절, 설계 검토 D1 · D4 · D8) ── */
const FACE_AID = ACCOUNT;
const faceView = (extra = {}) => ({ ok: true, account: { synk_user_id: FACE_AID, status: 'active', profile: { display_name: '합성 회원', locale: 'ko', time_zone: 'Asia/Seoul' }, profile_revision: 3 },
  memberships: [], learning: { enabled: false, revision: 1 }, capabilities: { learningSync: true },
  sessions: [{ id: 's-now', product: 'platform', current: true, last_seen: new Date().toISOString() }, { id: 's-phone', product: 'world', label: '휴대폰', last_seen: new Date(Date.now() - 864e5).toISOString() }], dataRequests: [], ...extra });
function accountFaceHarness(t, { rows = [roomRow('c', 'claude', { price: 290000, currency: 'KRW', billDay: 9 })], tokens = { ok: true, enabled: true, epoch: 1, seq: 1, scannedAt: Date.now() - 60e3, cells: [] }, answers = {}, leave = true, rooms: withRooms = true } = {}) {
  const snap = { ok: true, seq: 1, rows, check: { at: Date.now() - 60e3 }, usage: { accounts: {} }, settings: {}, tools: {}, login: null };
  const acalls = [];
  let bound = null, tokListen = null, tok = tokens;
  const reply = (op, params) => { acalls.push([op, params]); const a = answers[op]; return Promise.resolve(typeof a === 'function' ? a(params) : a ?? (op === 'accountView' ? faceView() : op === 'identity' ? { ok: true, email: 'member@example.com', identities: [{ provider: 'email' }] } : { ok: true })); };
  const subscriptions = {
    snapshot: async () => snap,
    check: async () => ({ ...snap, seq: snap.seq + 1 }),
    onChanged: () => () => {},
    save: async () => snap,
    tokens: async () => { acalls.push(['tokens']); return tok; },
    tokensScan: async options => { acalls.push(['tokensScan', options]); return tok; },
    tokensEnable: async on => { acalls.push(['tokensEnable', on]); tok = { ...tok, seq: tok.seq + 1, enabled: on }; return tok; },
    tokensLive: async on => { acalls.push(['tokensLive', on]); return tok; },
    onTokens: fn => { tokListen = fn; return () => { tokListen = null; }; },
  };
  const rooms = withRooms ? {
    account: { request: reply, identity: () => reply('identity'), security: section => reply('security', section), securityOpened: () => acalls.push(['securityOpened']), changed: () => acalls.push(['changed']), name: () => '로그인 이름' },
    confirmLeave: () => { acalls.push(['confirmLeave']); return Promise.resolve(leave); },
    bind: api => { bound = api; },
  } : undefined;
  const h = harness(t, { options: { subscriptions, ...(rooms ? { rooms } : {}) } });
  return { ...h, acalls, ops: () => acalls.map(c => c[0]), bound: () => bound, pushTokens: v => tokListen?.(v), room: () => h.view.last().rooms?.account };
}
async function enterAs(h) { await settle(); h.face.setState(signedIn()); await settle(30); }

test('the token line stands under the cost line, and also alone when there is no subscription (설계 3.4)', async t => {
  const h = accountFaceHarness(t);
  await enterAs(h);
  assert.deepEqual(h.view.last().room.solio.extra.map(r => r.key), ['cost', 'tok']);
  assert.equal(h.ops().filter(o => o === 'tokens').length, 1, 'read once on the way into Solio');
  const none = accountFaceHarness(t, { rows: [] });
  await enterAs(none);
  assert.deepEqual(none.view.last().room.solio.extra.map(r => r.key), ['tok'], 'no subscription still shows the token line');
  assert.equal(none.view.last().room.solio.rows.length, 0);
});

// 11-20부터 구독 방 맨 위의 「지금 출력」이 늘 보이므로, 실시간은 줄이 열렸는지와 상관없이 구독 방이 보이는 동안 부탁한다(솔리오 구독 비서 설계 3.3)
test('live counting is asked while the subscriptions room is shown, and stops under another room or a hidden window (솔리오 구독 비서 3.3)', async t => {
  const h = accountFaceHarness(t);
  await enterAs(h);
  await settle();
  // 12-02부터 솔리오의 첫 화면은 「한 번에 처리」 카드다. 그 뒤에 숨은 구독 방은 실시간을 부탁하지 않는다(솔리오_첫화면_20261201)
  assert.ok(!h.acalls.some(c => c[0] === 'tokensLive' && c[1] === true), 'the hidden subscriptions room behind the first-screen card does not ask');
  assert.equal(h.face.handle('room-go', 'subs'), true, '「SOLIO ⌄」의 「구독」');
  await settle();
  assert.deepEqual(h.acalls.filter(c => c[0] === 'tokensScan' || c[0] === 'tokensLive').map(c => [c[0], c[1]]), [['tokensScan', { force: false }], ['tokensLive', true]], 'the room shown asks at once');
  const live = h.view.last().room.solio.brief?.live;
  assert.equal(live?.state, 'on', 'the 「지금 출력」 line is in the scene');
  h.face.handle('subs-manage');
  await settle();
  assert.deepEqual(h.acalls.at(-1).slice(0, 2), ['tokensLive', false], 'another room over it stops the live count');
  h.face.handle('aside-back');
  await settle();
  assert.deepEqual(h.acalls.filter(c => c[0] === 'tokensLive').at(-1).slice(0, 2), ['tokensLive', true], 'coming back asks again');
  h.view.isHidden = () => true;
  h.face.handle('hidden');
  await settle();
  assert.deepEqual(h.acalls.filter(c => c[0] === 'tokensLive').at(-1).slice(0, 2), ['tokensLive', false], 'a hidden window stops it');
  h.view.isHidden = () => false;
  h.face.handle('visible');
  await settle();
  assert.deepEqual(h.acalls.filter(c => c[0] === 'tokensLive').at(-1).slice(0, 2), ['tokensLive', true], 'a shown window asks again');
});

test('「계정」 opens 내 계정 in the face: focus on its first sentence, the account read through the bridge, the old screen untouched (설계 9.3)', async t => {
  const h = accountFaceHarness(t);
  await enterAs(h);
  h.face.handle('open-switch');
  h.face.handle('foot', 'account');
  await settle();
  const s = h.view.last();
  assert.deepEqual([s.aside, s.fan.open, s.focus], ['account', false, 'aside']);
  assert.ok(!h.calls.some(c => c[0] === 'openLegacy'));
  assert.deepEqual(h.ops().filter(o => o === 'accountView' || o === 'identity').sort(), ['accountView', 'identity']);
  assert.equal(h.room().say, '합성 회원 님으로 로그인했습니다.');
  assert.equal(h.room().foot, '문의할 때 쓰는 계정 번호 ' + FACE_AID);
  assert.ok(h.face.handle('escape'));
  assert.deepEqual([h.view.last().aside, h.view.last().focus], [null, 'aside-return']);
});

test('the town record opens the old account screen and coming back returns to 내 계정 with focus on that button (설계 검토 D4)', async t => {
  const h = accountFaceHarness(t);
  await enterAs(h);
  h.face.handle('foot', 'account');
  await settle();
  h.face.handle('room', { room: 'account', key: 'data', act: 'town' });
  await settle();
  assert.deepEqual(h.calls.filter(c => c[0] === 'openLegacy').at(-1).slice(0, 2), ['openLegacy', 'account']);
  assert.deepEqual([h.face.clientMode(), h.view.last().aside], ['legacy', 'account']);
  h.face.handle('legacy-back');
  assert.deepEqual([h.face.clientMode(), h.view.last().aside, h.view.last().focus], ['app', 'account', 'legacy-return']);
  h.face.handle('room', { room: 'account', key: 'data', act: 'export' });
  assert.equal(h.calls.filter(c => c[0] === 'openLegacy' && c[1] === 'account').length, 2, 'the practice record download opens the same screen');
});

test('signing out everywhere asks twice in the face, then the launcher’s unsaved-writing check, then sends revokeAll (설계 검토 D1)', async t => {
  const h = accountFaceHarness(t);
  await enterAs(h);
  h.face.handle('foot', 'account');
  await settle();
  h.face.handle('room', { room: 'account', key: 'places', act: 'revoke-all' });
  await settle();
  assert.ok(!h.ops().includes('confirmLeave'));
  h.face.handle('room', { room: 'account', key: 'places', act: 'revoke-all' });
  await settle();
  assert.ok(!h.ops().includes('confirmLeave'), 'a second press within 0.6 s is not taken');
  await new Promise(resolve => setTimeout(resolve, ROOM_TIMING.armGuard + 20));
  h.face.handle('room', { room: 'account', key: 'places', act: 'revoke-all' });
  await settle();
  assert.deepEqual(h.ops().filter(o => o === 'confirmLeave' || o === 'revokeAll'), ['confirmLeave', 'revokeAll']);
  const kept = accountFaceHarness(t, { leave: false });
  await enterAs(kept);
  kept.face.handle('foot', 'account');
  await settle();
  kept.face.handle('room', { room: 'account', key: 'places', act: 'revoke-all' });
  await new Promise(resolve => setTimeout(resolve, ROOM_TIMING.armGuard + 20));
  kept.face.handle('room', { room: 'account', key: 'places', act: 'revoke-all' });
  await settle();
  assert.ok(!kept.ops().includes('revokeAll'), 'going back to save sends nothing');
});

test('the deletion request is a confirm group and its send button is not the button that opened it (설계 8.3)', async t => {
  const h = accountFaceHarness(t);
  await enterAs(h);
  h.face.handle('foot', 'account');
  await settle();
  h.face.handle('room', { room: 'account', key: 'del', act: 'delete-ask' });
  h.face.handle('room', { room: 'account', key: 'del', act: 'delete-ask' });
  h.face.handle('room', { room: 'account', key: 'del', act: 'delete-send' });
  await settle();
  assert.ok(!h.ops().includes('requestDeletion'), 'pressing 「지우기 요청」 twice or sending at once does not request');
  assert.deepEqual([h.room().focus.key, h.room().focus.ask], ['del', true]);
  await new Promise(resolve => setTimeout(resolve, ROOM_TIMING.armGuard + 20));
  h.face.handle('room', { room: 'account', key: 'del', act: 'delete-send' });
  await settle();
  assert.equal(h.ops().filter(o => o === 'requestDeletion').length, 1);
});

test('the launcher’s account change drops the shown account and a late answer; signing out closes the room and clears it', async t => {
  let release = null;
  const h = accountFaceHarness(t, { answers: { accountView: () => (release ? faceView() : new Promise(r => { release = r; })) } });
  await enterAs(h);
  assert.equal(typeof h.bound()?.accountChanged, 'function', 'the face hands the launcher its handle');
  h.face.handle('foot', 'account');
  await settle();
  const first = release;
  h.bound().accountChanged();
  await settle();
  first(faceView({ account: { ...faceView().account, profile: { display_name: '옛 계정 이름' } } }));
  await settle();
  assert.equal(h.room().say, '합성 회원 님으로 로그인했습니다.', 'the room read the account again and dropped the old answer');
  h.face.setState({ status: 'signed-out', generation: 2 });
  await settle();
  assert.equal(h.view.last().aside ?? null, null);
  h.face.setState(signedIn(ACCOUNT, 3));
  await settle(30);
  h.face.handle('foot', 'account');
  assert.equal(h.room().say, '계정 정보를 불러오고 있습니다.', 'nothing from before the sign-out is shown');
});

test('a guest cannot open 내 계정', async t => {
  const h = accountFaceHarness(t);
  await settle();
  h.face.setState({ status: 'signed-out', generation: 1 });
  await settle(30);
  h.face.handle('foot', 'account');
  assert.equal(h.view.last().aside ?? null, null);
});

/* ── 셋째 묶음: 설정 방(설계 6절)과 구독 줄의 팁(설계 검토 D7) ── */
function settingsFaceHarness(t, { rows = [roomRow('c', 'claude', { passCount: 1, passUntil: Date.now() + 2 * 864e5 })], options = {}, env = {}, updates = {} } = {}) {
  let snap = { ok: true, seq: 1, rows, check: { at: Date.now() - 60e3 }, usage: { accounts: {} }, settings: {}, tools: {}, login: null };
  const saved = [], pcalls = [];
  const subscriptions = {
    snapshot: async () => snap,
    check: async () => ({ ...snap, seq: snap.seq + 1 }),
    onChanged: () => () => {},
    save: async patch => { saved.push(patch); snap = { ...snap, seq: snap.seq + 1, settings: { ...snap.settings, ...(patch.settings || {}) } }; return snap; },
  };
  const note = (name, value) => (...args) => { pcalls.push([name, ...args]); return Promise.resolve(typeof value === 'function' ? value(...args) : value); };
  let notices = { banners: true, mutedUntil: 0, schedule: false, start: '22:00', end: '08:00', weekdays: false };
  const rooms = {
    desktop: { get: note('desktop.get', { ok: true, preferences: { closeToTray: true, launchAtLogin: false, startHidden: false, globalShortcut: '', zoomFactor: 1 }, capabilities: { launchAtLogin: true, globalShortcut: true, tray: true } }), update: note('desktop.update', { ok: true }), onChange: () => () => pcalls.push(['desktop.off']) },
    drafts: { status: note('drafts.status', { ok: true, available: true, enabled: false }), set: note('drafts.set', { ok: true, available: true, enabled: true }), onChange: () => () => pcalls.push(['drafts.off']) },
    notices: { get: () => ({ ...notices }), set: patch => { pcalls.push(['notices.set', patch]); notices = { ...notices, ...patch }; return { ...notices }; } },
    updates: { status: note('updates.status', { state: 'current', currentVersion: '0.4.97' }), check: note('updates.check', { state: 'checking' }), download: note('updates.download', {}), install: note('updates.install', {}), confirmInstall: note('confirmInstall', true), onChange: () => () => pcalls.push(['updates.off']), ...updates },
    environment: () => ({ platform: 'win32', version: '0.4.97', mode: 'development' }),
    copyDiagnostics: note('copyDiagnostics', true),
  };
  const h = harness(t, { options: { subscriptions, rooms, ...options }, env });
  return { ...h, saved, pcalls, pnames: () => pcalls.map(c => c[0]), room: () => h.view.last().rooms?.settings, solio: () => h.view.last().room?.solio };
}
const togOf = (row, act) => row.more.find(x => x[0] === 'tog' && x[4] === act);

test('a guest opens the settings room from the fan: the bridges are read, the draft switch is locked, there is no tip switch, and Esc closes it (설계 6절)', async t => {
  // 손님은 시험용 손님 길로 솔리오에 들어온다. 펼침에는 「설정」 하나만 있다
  const h = settingsFaceHarness(t, { options: { initialState: { status: 'signed-out' }, allowGuestEntry: () => true, onBrowse: () => ({ ok: true, action: 'purpose' }), onSelectPurpose: () => ({ ok: true }) } });
  await settle();
  h.face.handle('qa-guest');
  await settle(30);
  h.face.handle('open-switch');
  assert.deepEqual(h.view.last().fan.foot.map(f => f.action), ['settings']);
  h.face.handle('foot', 'settings');
  await settle();
  assert.deepEqual([h.view.last().aside, h.view.last().focus], ['settings', 'aside']);
  assert.deepEqual(h.pnames().sort(), ['desktop.get', 'drafts.status', 'updates.status']);
  const room = h.room();
  assert.equal(room.say, '이 PC의 SYNK는 최신 판입니다.');
  assert.deepEqual(room.rows.map(r => r.key), ['update', 'start', 'key', 'view', 'notice', 'draft']);
  const draft = room.rows.find(r => r.key === 'draft');
  assert.equal(togOf(draft, 'draft')[5], 'off', 'a guest cannot switch draft recovery on');
  assert.equal(togOf(room.rows.find(r => r.key === 'notice'), 'tips'), undefined, 'a guest has no tip switch');
  h.face.handle('room', { room: 'settings', key: 'draft', act: 'draft' });
  await settle();
  assert.ok(!h.pnames().includes('drafts.set'));
  assert.ok(h.face.handle('escape'));
  assert.deepEqual([h.view.last().aside, h.view.last().focus], [null, 'aside-return']);
  assert.deepEqual(h.pnames().filter(n => n.endsWith('.off')).sort(), ['desktop.off', 'drafts.off', 'updates.off'], 'closing stops listening');
});

test('a member’s subscription row carries its tip with two reactions; a reaction saves, and 「구독 팁」 off in the settings room hides it (설계 검토 D7)', async t => {
  const h = settingsFaceHarness(t);
  await settle();
  h.face.setState(signedIn());
  await settle(30);
  const row = h.solio().rows.find(r => r.key === 'claude');
  assert.equal(row.more.tip.key, 'pass:claude');
  assert.match(row.more.tip.text, /니다\.$/);
  h.face.handle('room', { room: 'solio', key: 'svc:claude', act: 'tip', arg: 'pass:claude|helpful' });
  await settle();
  assert.deepEqual(h.saved.at(-1), { tip: { key: 'pass:claude', action: 'helpful' } });
  const after = h.solio().rows.find(r => r.key === 'claude').more.tip;
  assert.deepEqual([after.done, after.live], [true, '도움이 됐다고 남겼습니다. 같은 팁은 7일 동안 쉽니다.']);
  h.face.handle('foot', 'settings');
  await settle();
  assert.equal(togOf(h.room().rows.find(r => r.key === 'notice'), 'tips')[3], true, 'a member sees 「구독 팁」 on');
  h.face.handle('room', { room: 'settings', key: 'notice', act: 'tips' });
  await settle();
  assert.deepEqual(h.saved.at(-1), { settings: { tipsOff: true } });
  assert.equal(togOf(h.room().rows.find(r => r.key === 'notice'), 'tips')[3], false);
  assert.equal(h.solio().rows.find(r => r.key === 'claude').more.tip, undefined, 'the tip goes from the row');
});

test('the launcher hands the settings room its bridges: preferences, no drafts, notices through convenience, the PLEASURE switch, updates with the install question, and the problem report', () => {
  const launcher = fs.readFileSync(new URL('../renderer/launcher.mjs', import.meta.url), 'utf8');
  assert.match(launcher, /confirmInstall:\(\)=>confirmUpdateInstall\(\)/, 'the install asks about unsaved writing first, as the old screen did');
  assert.match(launcher, /convenience\?\.notifications/, 'notices go through convenience, never straight to storage');
  // 쓰던 글 되살리기는 지킬 편집기가 없어 다리를 두지 않는다(PC 0.5.0 설계 4.2-4). 플레저 PC 알림은 설정 방이 켜고 끈다(4.5 R7)
  assert.match(launcher, /desktop,drafts:null,notices,care,chatgpt:bridge\?\.chatgptConnection\|\|null,updates,pcProfile,environment:\(\)=>environment,copyDiagnostics\}/);
  // 「이 PC에 맞춘 것」 판의 다리는 네 함수가 다 있을 때만 넘긴다(PC 진단 설계 5.2)
  assert.match(launcher, /const pcProfile=\['snapshot','again','seen','openStorage'\]\.every\(name=>typeof bridge\?\.pcProfile\?\.\[name\]==='function'\)\?bridge\.pcProfile:null;/);
  assert.match(launcher, /safeDiagnostics\(\{environment,auth,clients,view:'settings',online:navigator\.onLine\}\)/);
});

test('a room left open over an account reset opens again, the old account screen sends 내 계정 back to read, and the old board stays off under the face (2단계 둘째 조각 최종 검수)', () => {
  const ctl = fs.readFileSync(new URL('../renderer/orb-face.mjs', import.meta.url), 'utf8');
  assert.match(ctl, /rooms\.reset\(\);\s*\/\/[^\n]*\n\s*if \(aside && !disposed\) rooms\.open\(aside\);/);
  assert.match(ctl, /if \(aside === 'account'\) rooms\.reloadAccount\?\.\(\);/);
  const launcher = fs.readFileSync(new URL('../renderer/launcher.mjs', import.meta.url), 'utf8');
  // 옛 구독 판은 PC 0.5.0에서 거뒀다. 얼굴 밑에서 다시 설 자리가 없다
  assert.doesNotMatch(launcher, /subscriptionsBoard|subscriptions\.mjs/);
});

/* 별 지도와 효과음(2026-11-20, Fable 최종 검수 F1 · F3) */
test('pointing at a place name taps once: moving between the texts inside one name neither clears nor repeats it, and no sound plays while the window is behind', () => {
  const view = fs.readFileSync(new URL('../renderer/orb-face-view.mjs', import.meta.url), 'utf8');
  assert.match(view, /if \(name && on\) \{ if \(!name\.classList\.contains\('hot'\)\) sound\.key\(\);/);
  assert.match(view, /else if \(!on && \(!name \|\| !name\.contains\(event\.relatedTarget\)\)\) \{ stage\.setHot\(null\);/);
  assert.match(view, /if \(b && on\) \{ if \(!b\.classList\.contains\('hot'\)\) sound\.key\(\);/);
  assert.match(view, /else if \(!on && \(!b \|\| !b\.contains\(event\.relatedTarget\)\)\)/);
  assert.match(view, /const soundPref = followSoundPreference\(options\.rooms\?\.desktop\);/);
  assert.match(view, /createOrbSound\(\{ win, enabled: \(\) => look\.sound !== false && soundPref\.on\(\) && doc\?\.hasFocus\?\.\(\) !== false \}\)/);
  assert.match(view, /sound\.dispose\(\); soundPref\.dispose\(\);/);
  assert.doesNotMatch(view, /sweepIn|sweepDone/);
});

/* ── 솔리오 「사무실」 오브제와 방(사무실 구현설계 11.1 · 7절 · 3.4의 8) ── */
const OFFICE_SHOP = 'C:\\work\\shop';
const officeBoard = ({ asked = true } = {}) => {
  const state = asked ? officeReduce(officeState(), { kind: 'hook', event: 'Notification', notificationType: 'permission_prompt', sessionId: 'sess-ask-0001', cwd: OFFICE_SHOP, at: Date.now() - 20e3 }) : officeState();
  return { ok: true, available: true, state, departments: [{ id: 'ddev', name: '개발부', folder: OFFICE_SHOP }], assignments: {}, settings: { view: 'tilted', manualCap: null },
    roots: { claude: [], codex: [], added: [] }, pc: { cores: 8, totalMemGb: 15.7, freeMemGb: 6, cpuPercent: 20 }, hooks: { on: false, available: false }, readAt: Date.now() };
};
function officeFake(answer) {
  const calls = [], listeners = new Set();
  let current = answer;
  return {
    calls, set: next => { current = next; }, emit: () => { for (const fn of listeners) fn(); },
    reads: () => calls.filter(c => c === 'snapshot').length,
    api: {
      snapshot: async () => { calls.push('snapshot'); return typeof current === 'function' ? current() : current; },
      watch: async on => { calls.push('watch:' + on); return { ok: true }; },
      seen: async id => { calls.push('seen:' + id); return { ok: true }; },
      onChanged: fn => { listeners.add(fn); return () => listeners.delete(fn); },
    },
  };
}

test('사무실 stands last, only when the main process answers available:true, and an app without the bridge has no object', async t => {
  const cases = [
    [{ office: officeFake(officeBoard()) }, ['subs', 'office'], ['구독', '사무실']],
    [{ office: officeFake(officeBoard()), visits: readFake(visible()), health: readFake(healthy()) }, ['subs', 'visits', 'health', 'office'], ['구독', '방문자 분석', '계정 건강', '사무실']],
    [{ office: officeFake({ ok: true, available: false }), visits: readFake(visible()) }, ['subs', 'visits'], ['구독', '방문자 분석']],
    [{ office: officeFake({ ok: true, available: false }) }, [], []],
    [{}, [], []],
  ];
  for (const [fakes, keys, labels] of cases) {
    const h = harness(t, { options: { office: fakes.office?.api, siteVisits: fakes.visits?.api, snsHealth: fakes.health?.api } });
    await settle();
    h.face.setState(signedIn());
    await settle(20);
    assert.deepEqual(programKeys(h), keys);
    assert.deepEqual((h.view.last().room.programs || []).map(p => p.label), labels);
    assert.equal(h.view.last().room.office.visible, keys.includes('office'), 'the room scene follows available');
    if (fakes.office) assert.equal(fakes.office.reads(), 1, 'asked once on the way into Solio');
    assert.equal(h.face.handle('prog', 'office'), keys.includes('office'), 'only an office that is there opens');
  }
});

test('an office change can reveal the first confirmed membership in an open Solio window', async t => {
  const office = officeFake({ ok: true, available: false });
  const h = harness(t, { options: { office: office.api } });
  await settle();
  h.face.setState(signedIn());
  await settle(20);
  assert.ok(!programKeys(h).includes('office'));

  const before = office.reads();
  office.emit();
  await settle(20);
  assert.equal(office.reads(), before + 1);
  assert.ok(!programKeys(h).includes('office'), 'a notification alone cannot grant access');

  office.set({ ...officeBoard({ asked: false }), tasking: { tasks: [] } });
  office.emit(); office.emit();
  await settle(20);
  assert.equal(office.reads(), before + 2);
  assert.ok(programKeys(h).includes('office'));
  assert.ok(h.view.last().room.office.tasking);

  h.face.setState({ status: 'signed-out', accountKey: null, generation: 2 });
  await settle(20);
  const afterLogout = office.reads();
  office.emit();
  await settle(20);
  assert.equal(office.reads(), afterLogout);
});

test('the 사무실 object carries the alert mark while another program is open, and loses it after a change notice', async t => {
  const office = officeFake(officeBoard());
  const h = harness(t, { options: { office: office.api, siteVisits: readFake(visible()).api } });
  await settle();
  h.face.setState(signedIn());
  await settle(20);
  const mark = () => h.view.last().room.programs.find(p => p.key === 'office')?.alert === true;
  assert.equal(h.view.last().room.prog, 'oneclick');
  assert.equal(mark(), true, 'a question waits: the object shows ! while 원클릭 is open');
  assert.equal(h.face.handle('prog', 'visits'), true);
  await settle(10);
  assert.equal(mark(), true, 'still there while 방문자 분석 is open');
  assert.ok(!h.view.last().room.programs.some(p => p.key !== 'office' && p.alert), 'only 사무실 carries it');
  // 본체의 바뀜 알림이 오면 다시 읽고, 알림이 풀린 판이면 느낌표가 빠진다
  office.set(officeBoard({ asked: false }));
  const before = office.reads();
  office.emit(); office.emit(); office.emit();
  await settle(20);
  assert.equal(office.reads(), before + 1, 'several notices close together read once');
  assert.equal(mark(), false);
  assert.ok(!office.calls.includes('watch:true'), 'records are watched only while the office room is open');
});

test('opening 사무실 watches the records, the headline comes from the board, a folded department is marked seen, and leaving stops watching', async t => {
  const office = officeFake(officeBoard());
  const h = harness(t, { options: { office: office.api } });
  await settle();
  h.face.setState(signedIn());
  await settle(20);
  assert.equal(h.face.handle('prog', 'office'), true);
  await settle(20);
  const room = h.view.last().room;
  assert.equal(room.prog, 'office');
  assert.ok(office.calls.includes('watch:true'));
  assert.ok(office.reads() >= 2, 'read again when the room opens: ' + office.reads());
  assert.equal(room.office.say, '개발부가 방금 승인을 물었습니다.');
  assert.deepEqual(room.office.rows.map(r => r.key), ['d:ddev', 'cap', 'cfg', 'look', 'add']);
  assert.equal(room.office.rows.find(r => r.key === 'cap').val, '넷까지', '8 cores and 15.7 GB (16) give four');
  assert.equal(h.face.handle('room', { room: 'solio-office', key: 'd:ddev', act: 'row-open' }), true);
  assert.equal(h.face.handle('room', { room: 'solio-office', key: 'd:ddev', act: 'row-fold' }), true);
  await settle(10);
  assert.ok(office.calls.includes('seen:ddev'));
  assert.equal(h.face.handle('prog', 'subs'), true);
  await settle(10);
  assert.equal(office.calls.filter(c => c.startsWith('watch:')).at(-1), 'watch:false');
  // 방을 떠나며 접힌 줄의 알림은 떠난 뒤에 와도 받는다. 방 안의 단추는 받지 않는다
  assert.equal(h.face.handle('room', { room: 'solio-office', key: 'lobby', act: 'row-fold' }), true);
  await settle(10);
  assert.ok(office.calls.includes('seen:null'));
  assert.equal(h.face.handle('room', { room: 'solio-office', key: 'add', act: 'dept-add', fields: { name: '법무부' } }), false);
});

test('a hidden window stops watching the records and the room watches again when it shows', async t => {
  const office = officeFake(officeBoard());
  const h = harness(t, { options: { office: office.api } });
  await settle();
  h.face.setState(signedIn());
  await settle(20);
  h.face.handle('prog', 'office');
  await settle(10);
  h.face.handle('hidden');
  await settle(4);
  assert.equal(office.calls.filter(c => c.startsWith('watch:')).at(-1), 'watch:false');
  h.face.handle('visible');
  await settle(10);
  assert.equal(office.calls.filter(c => c.startsWith('watch:')).at(-1), 'watch:true');
});

test('a covered window keeps the 사업계획서 screen and what was typed; leaving the room, also while covered, clears it', async t => {
  const board = { ...officeBoard({ asked: false }), departments: [{ id: 'dplan', name: '기획부', folder: OFFICE_SHOP }], tasking: { tasks: [] } };
  const office = officeFake(board);
  office.api.featureSnapshot = async () => ({ ok: true, list: { plan: null, data: [], criteria: { mode: 'default' } }, read: null, drafts: {} });
  const h = harness(t, { options: { office: office.api } });
  await settle();
  h.face.setState(signedIn());
  await settle(20);
  const open = async () => {
    h.face.handle('prog', 'office');
    await settle(20);
    assert.equal(h.face.handle('room', { room: 'solio-office', key: 'd:dplan', act: 'feature-open', arg: 'bizplan' }), true);
    await settle(20);
    assert.equal(h.view.last().room.office.feature?.departmentId, 'dplan');
  };
  const feature = () => h.view.last().room?.office?.feature ?? null;
  const cover = async () => { h.view.isHidden = () => true; h.face.handle('hidden'); await settle(10); };
  const uncover = async () => { h.view.isHidden = () => false; h.face.handle('visible'); await settle(20); };
  await open();
  h.face.handle('room', { room: 'solio-office', key: 'd:dplan', act: 'biz-criteria-open' });
  await settle(10);
  const typed = JSON.stringify(feature());
  await cover();
  office.emit();
  await settle(10);
  assert.equal(office.calls.filter(c => c.startsWith('watch:')).at(-1), 'watch:false', 'covered: the records are not watched');
  await uncover();
  assert.equal(JSON.stringify(feature()), typed, 'back on the same screen in the same state');
  assert.equal(office.calls.filter(c => c.startsWith('watch:')).at(-1), 'watch:true');
  // 방을 떠나면 지운다
  h.face.handle('prog', 'subs');
  await settle(10);
  h.face.handle('prog', 'office');
  await settle(20);
  assert.equal(feature(), null, 'another program closes it');
  // 가려진 동안 다른 프로그램으로 가도 그때 지운다(한 번에 처리가 방을 옮기는 따위)
  await open();
  await cover();
  h.face.handle('prog', 'subs');
  await settle(10);
  h.face.handle('prog', 'office');
  await settle(10);
  await uncover();
  assert.equal(feature(), null, 'the room was left while covered');
  // 가려진 동안 로그아웃하면 그때 지운다
  await open();
  await cover();
  h.face.setState({ status: 'signed-out', accountKey: null, generation: 2 });
  await settle(10);
  await uncover();
  h.face.setState(signedIn(ACCOUNT, 3));
  await settle(20);
  h.face.handle('prog', 'office');
  await settle(20);
  assert.equal(feature(), null, 'signed out while covered: nothing is left');
});

test('the view draws the office room with the house row rules and the floor keeps its motion small', async () => {
  const src = fs.readFileSync(new URL('../renderer/orb-face-view.mjs', import.meta.url), 'utf8');
  assert.match(src, /data-orb-prog="office" aria-current="false" style="--k:4"/, 'the object stands after 계정 건강');
  assert.match(src, /<div class="room room-top room-office" data-room="solio-office" hidden>/);
  assert.match(src, /const asideBoxes = \[\.\.\.Object\.values\(app\.asides\)\.map\(a => a\.rows\), app\.offRows, app\.offCenter, app\.offAdd\];/, 'office rows (side, middle, add form) open, pin and fold like the room rows');
  assert.match(src, /o\.classList\.toggle\('news', !!p\?\.alert\)/);
  const { railSettleMs } = await import('../renderer/orb-face-view.mjs');
  assert.equal(railSettleMs(5), 760, 'five names take 0.76 s before resting opens one');
  const floor = fs.readFileSync(new URL('../renderer/office-floor.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(floor, /setLineDash/, 'no dotted or dashed rings');
  assert.doesNotMatch(floor, /\bsmx\b|\bsmy\b|\bbob\b/, 'no pointer-following camera and no bobbing body');
  assert.match(floor, /Math\.min\(2, Number\(win\.devicePixelRatio\) \|\| 1\)/);
});

/* ── 창 안의 PULSE(3단계 구현 설계 4절) ── */
function pulseEmbed() {
  const sent = [], focused = [];
  let changed = null, evented = null, open = false;
  const embed = {
    place(value) { sent.push({ ...value }); return Promise.resolve({ ok: true, open }); },
    state: () => Promise.resolve({ open }),
    focus() { focused.push(1); return Promise.resolve({ ok: true }); },
    open() { api.direct.push(1); if (!open) api.setOpen(true); return Promise.resolve({ ok: true, id: 'pulse', reused: true }); },
    close() { const outcome = api.closeAnswer; if (outcome === 'closed') api.setOpen(false); return Promise.resolve({ ok: true, outcome }); },
    onChanged(fn) { changed = fn; return () => { changed = null; }; },
    onEvent(fn) { evented = fn; return () => { evented = null; }; },
  };
  const api = { embed, sent, focused, opens: [], direct: [], closeAnswer: 'closed', setOpen(v) { open = v; changed?.({ open: v }); }, event(v) { evented?.(v); }, last: () => sent.at(-1) };
  return api;
}
async function enteredWithPulse(t, extra = {}) {
  const e = pulseEmbed();
  const workspace = { status: 'resolved', destinations: ['/pulse-app/'], unavailable: [] };
  // 본체는 PULSE를 열면서 뷰를 만들고 열림을 알린다(pulse-view.cjs onChange). 그 뒤에 열기의 답이 온다
  const h = harness(t, { options: { embed: e.embed, onEnter: () => ({ ok: true, action: 'workspace', workspace }), onOpenSpace: dest => { e.opens.push(dest); if (dest === '/pulse-app/') e.setOpen(true); return { ok: true, destination: dest }; }, ...extra } });
  await settle();
  h.face.setState(signedIn());
  await settle();
  h.face.handle('continue-personal');
  await settle();
  return { h, e };
}

test('PULSE opens inside the window: the band shows once the orb has arrived, never while it moves', async t => {
  const { h, e } = await enteredWithPulse(t);
  assert.equal(h.view.last().band, null, 'Solio has no band');
  assert.ok(e.sent.every(v => v.visible === false), 'nothing is shown in Solio');
  h.face.handle('open-switch');
  await settle();
  h.face.handle('go', 'pulse');
  await settle();
  const last = h.view.last();
  assert.equal(last.space, 'pulse');
  assert.equal(last.band, 'pulse');
  assert.deepEqual(last.room, { space: 'pulse', say: '', then: '', action: null, error: '', embedded: true });
  assert.deepEqual(e.last(), { visible: true, top: 56 });
  // 구가 PULSE 별로 들어가는 동안(dive)에는 숨긴 채였다
  const diveAt = h.view.log.findIndex(x => x[0] === 'dive' && x[1] === 'pulse');
  assert.ok(diveAt >= 0);
  assert.ok(h.view.scenes.some(s => s.band === 'pulse') && e.sent.filter(v => v.visible).length === 1, 'shown once, after arriving');
});

test('opening the fan in the band hides PULSE; closing it or choosing PULSE again shows it; Solio keeps it hidden and alive', async t => {
  const { h, e } = await enteredWithPulse(t);
  h.face.handle('open-switch'); await settle(); h.face.handle('go', 'pulse'); await settle();
  h.face.handle('open-switch'); await settle();
  assert.equal(h.view.last().fan.open, true);
  assert.equal(h.view.last().band, 'pulse', 'the band stays so the orb does not move when the fan opens');
  assert.deepEqual(e.last(), { visible: false, top: 56 });
  h.face.handle('escape'); await settle();
  assert.deepEqual(e.last(), { visible: true, top: 56 });
  h.face.handle('open-switch'); await settle(); h.face.handle('go', 'pulse'); await settle();
  assert.deepEqual(e.last(), { visible: true, top: 56 }, 'choosing the current space closes the fan and shows PULSE');
  h.face.handle('open-switch'); await settle(); h.face.handle('go', 'solio'); await settle();
  assert.equal(h.view.last().space, 'solio');
  assert.equal(h.view.last().band, null);
  assert.deepEqual(e.last(), { visible: false, top: 56 });
  const opens = e.opens.length;
  h.face.handle('open-switch'); await settle(); h.face.handle('go', 'pulse'); await settle();
  assert.equal(e.opens.length, opens, 'a live PULSE is not looked up again (설계 검토 R7)');
  assert.equal(e.direct.length, 1, 'going back asks main to open PULSE, which reuses the view');
  assert.deepEqual(e.last(), { visible: true, top: 56 });
});

test('a closed PULSE view leaves the room with a way to reopen it and keeps the band place', async t => {
  const { h, e } = await enteredWithPulse(t);
  h.face.handle('open-switch'); await settle(); h.face.handle('go', 'pulse'); await settle();
  e.setOpen(false); await settle();
  const last = h.view.last();
  assert.equal(last.band, 'pulse', 'the small orb keeps its band place, nobody moved it (설계 검토 R12)');
  assert.equal(last.bandClose, false);
  assert.deepEqual(e.last(), { visible: false, top: 56 });
  assert.equal(last.room.say, 'PULSE가 닫혔습니다.');
  assert.equal(last.room.then, '저장하지 않은 내용은 남지 않았을 수 있습니다. 다시 열면 첫 화면부터 엽니다.');
  assert.deepEqual(last.room.action, { action: 'reopen-space', label: '다시 열기' });
  h.face.handle('reopen-space'); await settle();
  assert.equal(h.view.last().band, 'pulse');
  assert.deepEqual(e.last(), { visible: true, top: 56 });
});

test('main can bring the face back into PULSE (「돌아가서 저장」) and send F6 focus to the small orb; F6 in the band goes back to PULSE', async t => {
  const { h, e } = await enteredWithPulse(t);
  h.face.handle('open-switch'); await settle(); h.face.handle('go', 'pulse'); await settle();
  h.face.handle('open-switch'); await settle(); h.face.handle('go', 'solio'); await settle();
  assert.equal(h.view.last().space, 'solio');
  e.event({ type: 'reveal' }); await settle();
  assert.equal(h.view.last().space, 'pulse');
  assert.deepEqual(e.last(), { visible: true, top: 56 });
  e.event({ type: 'focus-band' }); await settle();
  assert.equal(h.view.last().focus, 'here');
  const before = e.focused.length;
  assert.equal(h.face.handle('band-f6'), true);
  await settle();
  assert.equal(e.focused.length, before + 1);
  // 펼침이 열린 동안의 F6은 뷰가 숨어 있어 아무것도 하지 않는다
  h.face.handle('open-switch'); await settle();
  assert.equal(h.face.handle('band-f6'), false);
  // 뷰가 없으면 reveal도 아무것도 열지 않는다
  h.face.handle('escape'); await settle(); e.setOpen(false); await settle();
  e.event({ type: 'reveal' }); await settle();
  assert.deepEqual(e.last(), { visible: false, top: 56 }, 'nothing to reveal without a view');
});

test('without an embed bridge the face behaves as before and sends nothing', async t => {
  const workspace = { status: 'resolved', destinations: ['/pulse-app/'], unavailable: [] };
  const h = harness(t, { options: { onEnter: () => ({ ok: true, action: 'workspace', workspace }) } });
  await settle(); h.face.setState(signedIn()); await settle(); h.face.handle('continue-personal'); await settle();
  h.face.handle('open-switch'); await settle(); h.face.handle('go', 'pulse'); await settle();
  assert.equal(h.view.last().band, null);
  assert.equal(h.view.last().room.say, 'PULSE를 열었습니다.', 'the separate PULSE window is open, not closed (0.5.2 FA3)');
});

test('reveal brings the face into PULSE without a dive, and the view takes the keyboard focus (설계 검토 R12 · R3)', async t => {
  const { h, e } = await enteredWithPulse(t);
  h.face.handle('open-switch'); await settle(); h.face.handle('go', 'pulse'); await settle();
  h.face.handle('open-switch'); await settle(); h.face.handle('go', 'solio'); await settle();
  const dives = h.view.log.filter(x => x[0] === 'dive').length, focused = e.focused.length;
  e.event({ type: 'reveal' }); await settle();
  assert.equal(h.view.last().space, 'pulse');
  assert.equal(h.view.log.filter(x => x[0] === 'dive').length, dives, 'no dive for something the person did not do');
  assert.equal(e.focused.length, focused + 1);
});

test('the keyboard focus goes to PULSE on arrival and after a mouse close of the fan, but stays on the orb after Esc (설계 검토 R3)', async t => {
  const { h, e } = await enteredWithPulse(t);
  h.face.handle('open-switch'); await settle(); h.face.handle('go', 'pulse'); await settle();
  assert.equal(e.focused.length, 1, 'arrival sends the focus into PULSE');
  h.face.handle('open-switch'); await settle(); h.face.handle('escape'); await settle();
  assert.equal(e.focused.length, 1, 'Esc leaves the focus on the small orb');
  assert.equal(h.view.last().focus, 'here');
  h.face.handle('open-switch'); await settle(); h.face.handle('close-switch'); await settle();
  assert.equal(e.focused.length, 2, 'a press outside closes the fan and the focus goes back to PULSE');
});

test('while the sign-out question is open PULSE stays hidden, and comes back if the person stays (설계 검토 R11)', async t => {
  let answer;
  const { h, e } = await enteredWithPulse(t, { onSignOut: () => new Promise(resolve => { answer = resolve; }) });
  h.face.handle('open-switch'); await settle(); h.face.handle('go', 'pulse'); await settle();
  h.face.handle('open-switch'); await settle(); h.face.handle('foot', 'logout'); await settle();
  assert.equal(h.view.last().fan.open, false);
  assert.deepEqual(e.last(), { visible: false, top: 56 });
  answer({ ok: false }); await settle();
  assert.deepEqual(e.last(), { visible: true, top: 56 });
});

test('「PULSE 닫기」 in the band closes PULSE and goes to Solio; keeping a draft stays in PULSE (설계 검토 R6)', async t => {
  const { h, e } = await enteredWithPulse(t);
  h.face.handle('open-switch'); await settle(); h.face.handle('go', 'pulse'); await settle();
  assert.equal(h.view.last().bandClose, true);
  e.closeAnswer = 'kept';
  h.face.handle('pulse-close'); await settle();
  assert.equal(h.view.last().space, 'pulse');
  assert.deepEqual(e.last(), { visible: true, top: 56 });
  e.closeAnswer = 'closed';
  h.face.handle('pulse-close'); await settle();
  assert.equal(h.view.last().space, 'solio');
  assert.ok(!h.view.scenes.some(s => s.room?.say === 'PULSE가 닫혔습니다.'), 'no closed-room line flashes on the way out');
  assert.deepEqual(h.view.log.filter(x => x[0] === 'arrive').at(-1), ['arrive', 'solio', 'quick']);
});

test('a hidden view that main hid by itself is placed again (설계 검토 R13)', async t => {
  const { h, e } = await enteredWithPulse(t);
  h.face.handle('open-switch'); await settle(); h.face.handle('go', 'pulse'); await settle();
  const n = e.sent.length;
  e.event({ type: 'hidden' }); await settle();
  assert.equal(e.sent.length, n + 1);
  assert.deepEqual(e.last(), { visible: true, top: 56 });
});

test('a signed-out guest whose PULSE invite is received goes into PULSE in the window; the fan has only PULSE and 「로그인」 (설계 검토 R1)', async t => {
  const e = pulseEmbed();
  const h = harness(t, { initial: { status: 'signed-out' }, options: { embed: e.embed, onInvite: () => { e.setOpen(true); return { ok: true, state: 'received', destination: '/pulse-app/' }; } } });
  await settle();
  h.view.type('https://workspace.synk.im/pulse-app/#invite=SyntheticInvite_1234567890');
  h.face.handle('invite-submit');
  await settle();
  assert.equal(h.face.getState().phase, 'entered');
  assert.equal(h.face.clientMode(), 'app');
  assert.equal(h.view.last().space, 'pulse');
  assert.equal(h.view.last().band, 'pulse');
  assert.deepEqual(e.last(), { visible: true, top: 56 });
  h.face.handle('open-switch'); await settle();
  const fan = h.view.last().fan;
  assert.deepEqual(fan.names.map(n => n.space), ['pulse']);
  assert.deepEqual(fan.foot.map(f => f.action), ['signin']);
  h.face.handle('foot', 'signin'); await settle();
  assert.equal(h.face.getState().phase, 'auth');
  assert.deepEqual(e.last(), { visible: false, top: 56 });
});

test('「로그인」 from a guest closes the live PULSE through the same door: keeping a draft stays in PULSE, closing goes to the ask scene (카본 A1)', async t => {
  const e = pulseEmbed();
  const h = harness(t, { initial: { status: 'signed-out' }, options: { embed: e.embed, onInvite: () => { e.setOpen(true); return { ok: true, state: 'received', destination: '/pulse-app/' }; } } });
  await settle();
  h.view.type('https://workspace.synk.im/pulse-app/#invite=SyntheticInvite_1234567890');
  h.face.handle('invite-submit');
  await settle();
  e.closeAnswer = 'kept';
  h.face.handle('open-switch'); await settle();
  const focused = e.focused.length;
  h.face.handle('foot', 'signin'); await settle();
  assert.deepEqual([h.face.getState().phase, h.face.clientMode(), h.view.last().space, h.view.last().fan.open], ['entered', 'app', 'pulse', false], 'the draft was kept, so the guest stays in PULSE');
  assert.deepEqual(e.last(), { visible: true, top: 56 });
  assert.equal(e.focused.length, focused + 1, 'the focus goes back to the draft');
  e.closeAnswer = 'closed';
  h.face.handle('open-switch'); await settle();
  h.face.handle('foot', 'signin'); await settle();
  assert.equal(h.face.getState().phase, 'auth');
  assert.deepEqual(e.last(), { visible: false, top: 56 });
  e.event({ type: 'reveal' }); await settle();
  assert.equal(h.face.getState().phase, 'auth', 'nothing is left alive behind the ask scene to reveal');
});

test('reveal closes an old screen first and shows PULSE; the band hides 「PULSE 닫기」 while a room is open (카본 A1 · A2)', async t => {
  const { h, e } = await enteredWithPulse(t);
  h.face.handle('open-switch'); await settle(); h.face.handle('go', 'pulse'); await settle();
  h.face.handle('open-switch'); await settle(); h.face.handle('foot', 'settings'); await settle();
  assert.equal(h.view.last().aside, 'settings');
  assert.deepEqual([h.view.last().band, h.view.last().bandClose], ['pulse', false], 'the band keeps the orb in place but offers no close over the room');
  assert.deepEqual(e.last(), { visible: false, top: 56 });
  h.face.handle('open-switch'); await settle(); h.face.handle('foot', 'account'); await settle();
  assert.equal(h.face.clientMode(), 'legacy');
  assert.deepEqual(e.last(), { visible: false, top: 56 });
  e.event({ type: 'reveal' }); await settle();
  assert.deepEqual([h.face.clientMode(), h.view.last().space, h.view.last().aside, h.view.last().bandClose], ['app', 'pulse', null, true]);
  assert.equal(h.view.last().legacy, null, 'the old screen was closed');
  assert.deepEqual(e.last(), { visible: true, top: 56 });
});

test('a guest Workspace invite still stays on the ask scene with its line (the company window is outside)', async t => {
  const e = pulseEmbed();
  const h = harness(t, { initial: { status: 'signed-out' }, options: { embed: e.embed, onInvite: () => ({ ok: true, state: 'received', destination: '/' }) } });
  await settle();
  h.view.type('SyntheticInvite_1234567890');
  h.face.handle('invite-submit');
  await settle();
  assert.equal(h.face.getState().phase, 'invite');
  assert.equal(h.view.last().ask.status, '초대받은 공간을 열었습니다. 열린 창에서 이어 가 주세요.');
});

test('disposing the face hides the PULSE view and drops its listeners', async t => {
  const { h, e } = await enteredWithPulse(t);
  h.face.handle('open-switch'); await settle(); h.face.handle('go', 'pulse'); await settle();
  h.face.dispose();
  assert.deepEqual(e.last(), { visible: false, top: 56 });
  const n = e.sent.length; e.setOpen(false); e.event({ type: 'reveal' }); await settle();
  assert.equal(e.sent.length, n);
});

/* ── 창 안의 Workspace(4단계 구현 설계 6절) ── */
function spaceEmbed(name, order) {
  const sent = [], focused = [], shareAnswers = [];
  let changed = null, evented = null, asked = null, open = false;
  const embed = {
    place(value) { sent.push({ ...value }); order.push([name, value.visible]); return Promise.resolve({ ok: true, open }); },
    state: () => Promise.resolve({ open }),
    focus() { focused.push(1); return Promise.resolve({ ok: true }); },
    open() { api.direct.push(1); if (!open) api.setOpen(true); return Promise.resolve({ ok: true, id: name, reused: true }); },
    close() { const outcome = api.closeAnswer; if (outcome === 'closed') api.setOpen(false); return Promise.resolve({ ok: true, outcome }); },
    onChanged(fn) { changed = fn; return () => { changed = null; }; },
    onEvent(fn) { evented = fn; return () => { evented = null; }; },
    ...(name === 'workspace' ? { onShareAsk(fn) { asked = fn; return () => { asked = null; }; }, answerShare(value) { shareAnswers.push(value); return Promise.resolve({ ok: true }); } } : {}),
  };
  const api = { embed, sent, focused, shareAnswers, direct: [], closeAnswer: 'closed', setOpen(v) { open = v; changed?.({ open: v }); }, event(v) { evented?.(v); }, ask(v) { asked?.(v); }, last: () => sent.at(-1) };
  return api;
}
const SHARE_ITEMS = [{ name: '화면 1', kind: 'screen', thumb: 'data:image/png;base64,AAAA' }, { name: '메모장', kind: 'window', thumb: '' }];
async function enteredWithBoth(t, extra = {}) {
  const order = [], desktopActions = [];
  const p = spaceEmbed('pulse', order), w = spaceEmbed('workspace', order);
  const workspace = { status: 'resolved', destinations: ['/', '/pulse-app/'], unavailable: [] };
  const opens = [];
  const h = harness(t, { options: {
    embed: p.embed, workspaceEmbed: w.embed,
    onDesktopAction: fn => { desktopActions.push(fn); return () => {}; },
    onEnter: () => ({ ok: true, action: 'workspace', workspace }),
    onOpenSpace: dest => { opens.push(dest); if (dest === '/') w.setOpen(true); if (dest === '/pulse-app/') p.setOpen(true); return { ok: true, destination: dest }; },
    ...extra,
  } });
  await settle();
  h.face.setState(signedIn());
  await settle();
  h.face.handle('continue-personal');
  await settle();
  return { h, p, w, order, opens, tray: action => desktopActions.forEach(fn => fn(action)) };
}

test('Workspace opens inside the window under the band with its own close label, and PULSE stays hidden', async t => {
  const { h, p, w } = await enteredWithBoth(t);
  h.face.handle('open-switch'); await settle(); h.face.handle('go', 'workspace'); await settle();
  const last = h.view.last();
  assert.deepEqual([last.space, last.band, last.bandClose, last.bandCloseLabel], ['workspace', 'workspace', true, 'Workspace 닫기']);
  assert.deepEqual(last.room, { space: 'workspace', say: '', then: '', action: null, error: '', embedded: true });
  assert.deepEqual(w.last(), { visible: true, top: 56 });
  assert.ok(p.sent.every(v => v.visible === false), 'PULSE is never shown in Workspace');
  assert.equal(w.focused.length, 1, 'arrival sends the focus into Workspace');
});

test('moving between Workspace and PULSE hides the one before showing the other, so two views never stand together', async t => {
  const { h, p, w, order } = await enteredWithBoth(t);
  h.face.handle('open-switch'); await settle(); h.face.handle('go', 'workspace'); await settle();
  h.face.handle('open-switch'); await settle(); h.face.handle('go', 'pulse'); await settle();
  assert.deepEqual(p.last(), { visible: true, top: 56 });
  assert.deepEqual(w.last(), { visible: false, top: 56 });
  assert.equal(h.view.last().bandCloseLabel, 'PULSE 닫기');
  h.face.handle('open-switch'); await settle(); h.face.handle('go', 'workspace'); await settle();
  assert.deepEqual(w.last(), { visible: true, top: 56 });
  assert.deepEqual(p.last(), { visible: false, top: 56 });
  const shown = new Set();
  for (const [name, visible] of order) {
    if (visible) shown.add(name); else shown.delete(name);
    assert.ok(shown.size <= 1, 'two views shown at once: ' + [...shown].join(','));
  }
  assert.equal(w.direct.length, 1, 'going back to a live Workspace reuses the view');
});

test('a closed Workspace view leaves a room that says so and can be reopened', async t => {
  const { h, w } = await enteredWithBoth(t);
  h.face.handle('open-switch'); await settle(); h.face.handle('go', 'workspace'); await settle();
  w.setOpen(false); await settle();
  const last = h.view.last();
  assert.equal(last.band, 'workspace');
  assert.equal(last.room.say, 'Workspace가 닫혔습니다.');
  assert.deepEqual(last.room.action, { action: 'reopen-space', label: '다시 열기' });
  h.face.handle('reopen-space'); await settle();
  assert.deepEqual(w.last(), { visible: true, top: 56 });
});

test('「Workspace 닫기」 closes Workspace and goes to Solio; keeping a draft stays', async t => {
  const { h, w } = await enteredWithBoth(t);
  h.face.handle('open-switch'); await settle(); h.face.handle('go', 'workspace'); await settle();
  w.closeAnswer = 'kept';
  h.face.handle('band-close'); await settle();
  assert.equal(h.view.last().space, 'workspace');
  assert.deepEqual(w.last(), { visible: true, top: 56 });
  w.closeAnswer = 'closed';
  h.face.handle('band-close'); await settle();
  assert.equal(h.view.last().space, 'solio');
  assert.deepEqual(w.last(), { visible: false, top: 56 });
});

test('the tray line opens Workspace for an assigned account, and says why for an account without it (설계 검토 R17)', async t => {
  const { h, w, tray } = await enteredWithBoth(t);
  tray({ type: 'open-space', space: 'workspace' }); await settle();
  assert.equal(h.view.last().space, 'workspace');
  assert.deepEqual(w.last(), { visible: true, top: 56 });
  tray({ type: 'something-else', space: 'workspace' }); tray(null); await settle();
  assert.equal(h.view.last().space, 'workspace');

  const order = [], other = spaceEmbed('workspace', order), actions = [];
  const onlyPulse = { status: 'resolved', destinations: ['/pulse-app/'], unavailable: [] };
  const g = harness(t, { options: { workspaceEmbed: other.embed, onDesktopAction: fn => { actions.push(fn); return () => {}; }, onEnter: () => ({ ok: true, action: 'workspace', workspace: onlyPulse }) } });
  await settle(); g.face.setState(signedIn()); await settle(); g.face.handle('continue-personal'); await settle();
  actions.forEach(fn => fn({ type: 'open-space', space: 'workspace' })); await settle();
  assert.equal(g.view.last().space, 'solio');
  assert.equal(g.view.last().fan.open, true, 'the fan opens to say why');
  assert.equal(g.view.last().fan.error, '이 계정에는 Workspace 배정이 없습니다.');
  assert.ok(other.sent.every(v => v.visible === false));
});

test('한 몸: a backup word that comes while Workspace is shown brings the person back to SYNK 솔리오 and opens the room screen (카본 workbackup-solio-one-ui-20261127 A7)', async t => {
  const b = backupBridge(() => SAFE);
  const { h, tray } = await enteredWithBoth(t, { solioBackup: b.api });
  tray({ type: 'open-space', space: 'workspace' }); await settle();
  assert.equal(h.view.last().space, 'workspace');
  tray({ type: 'open-backup', topic: 'restore' });
  await settle(60);
  assert.equal(h.view.last().space, 'solio', 'back in SYNK 솔리오');
  assert.deepEqual(b.calls.filter(c => c[0] === 'open'), [['open', 'restore']], 'the room screen opened once, with the word');
});

test('a tray open or a reveal that comes while the orb is going into another space waits for the arrival (3단계 화면 Fable F1)', async t => {
  const { h, w, tray } = await enteredWithBoth(t);
  h.face.handle('open-switch'); await settle(); h.face.handle('go', 'workspace'); await settle();
  h.face.handle('open-switch'); await settle(); h.face.handle('go', 'solio'); await settle();
  let release = null;
  h.view.dive = space => { h.view.log.push(['dive', space]); return new Promise(resolve => { release = resolve; }); };
  h.face.handle('open-switch'); await settle(); h.face.handle('go', 'pulse'); await settle();
  assert.ok(release, 'the orb is on its way into PULSE');
  const shownBefore = w.sent.filter(v => v.visible).length;
  w.event({ type: 'reveal' }); await settle();
  assert.notEqual(h.view.last().space, 'workspace', 'nothing changes while the orb moves');
  assert.equal(w.sent.filter(v => v.visible).length, shownBefore, 'Workspace is not shown on the way');
  release(); await settle();
  assert.equal(h.view.last().space, 'workspace', 'the reveal is carried out after arriving');
  assert.deepEqual(w.last(), { visible: true, top: 56 });

  h.face.handle('open-switch'); await settle(); h.face.handle('go', 'solio'); await settle();
  release(); await settle();
  assert.equal(h.view.last().space, 'solio');
  release = null;
  h.face.handle('open-switch'); await settle(); h.face.handle('go', 'pulse'); await settle();
  assert.ok(release, 'the orb is on its way into PULSE again');
  tray({ type: 'open-space', space: 'workspace' }); await settle();
  assert.notEqual(h.view.last().space, 'workspace');
  release(); await settle();
  assert.equal(h.view.last().space, 'workspace', 'the tray open is carried out after arriving');
});

test('a screen-share ask hides Workspace and shows the picker; a pick is answered once and Workspace comes back', async t => {
  const { h, w } = await enteredWithBoth(t);
  h.face.handle('open-switch'); await settle(); h.face.handle('go', 'workspace'); await settle();
  w.ask({ id: 7, items: SHARE_ITEMS }); await settle();
  const last = h.view.last();
  assert.deepEqual(last.share, { id: 7, items: SHARE_ITEMS });
  assert.equal(last.focus, 'share');
  assert.equal(last.bandClose, false, 'no close while the picker is open');
  assert.deepEqual(w.last(), { visible: false, top: 56 });
  h.face.handle('share-pick', '1'); await settle();
  assert.deepEqual(w.shareAnswers, [{ id: 7, pick: 1 }]);
  assert.equal(h.view.last().share, null);
  assert.deepEqual(w.last(), { visible: true, top: 56 });
  h.face.handle('share-pick', '0'); await settle();
  assert.equal(w.shareAnswers.length, 1, 'nothing is answered twice');
});

test('Esc or 「취소」 on the picker answers with no choice; an out-of-range pick is no choice', async t => {
  const { h, w } = await enteredWithBoth(t);
  h.face.handle('open-switch'); await settle(); h.face.handle('go', 'workspace'); await settle();
  w.ask({ id: 8, items: SHARE_ITEMS }); await settle();
  assert.equal(h.face.handle('escape'), true);
  await settle();
  w.ask({ id: 9, items: SHARE_ITEMS }); await settle();
  h.face.handle('share-cancel'); await settle();
  w.ask({ id: 10, items: SHARE_ITEMS }); await settle();
  h.face.handle('share-pick', '5'); await settle();
  assert.deepEqual(w.shareAnswers, [{ id: 8, pick: null }, { id: 9, pick: null }, { id: 10, pick: null }]);
  assert.deepEqual(w.last(), { visible: true, top: 56 });
});

test('a share ask outside Workspace is refused at once, an empty list withdraws the picker, and closing Workspace drops it', async t => {
  const { h, w } = await enteredWithBoth(t);
  w.setOpen(true); await settle();
  w.ask({ id: 11, items: SHARE_ITEMS }); await settle();
  assert.deepEqual(w.shareAnswers, [{ id: 11, pick: null }], 'Solio is showing, so nobody can choose');
  assert.equal(h.view.last().share, null);
  h.face.handle('open-switch'); await settle(); h.face.handle('go', 'workspace'); await settle();
  w.ask({ id: 12, items: SHARE_ITEMS }); await settle();
  w.ask({ id: 12, items: [] }); await settle();
  assert.equal(h.view.last().share, null, 'main took the question back (timeout)');
  assert.deepEqual(w.last(), { visible: true, top: 56 });
  w.ask({ id: 13, items: SHARE_ITEMS }); await settle();
  w.setOpen(false); await settle();
  assert.equal(h.view.last().share, null);
  assert.deepEqual(w.shareAnswers.at(-1), { id: 13, pick: null });
});

test('share items are cleaned: names are trimmed, kinds are screen or window, thumbnails are data images only', async t => {
  const { h, w } = await enteredWithBoth(t);
  h.face.handle('open-switch'); await settle(); h.face.handle('go', 'workspace'); await settle();
  w.ask({ id: 14, items: [{ name: '  ', kind: 'tab', thumb: 'https://example.invalid/x.png' }, { name: ' 화면 ', kind: 'screen', thumb: 'data:image/png;base64,AA' }] }); await settle();
  assert.deepEqual(h.view.last().share.items, [{ name: '이름 없는 창', kind: 'window', thumb: '' }, { name: '화면', kind: 'screen', thumb: 'data:image/png;base64,AA' }]);
});

/* 4단계 화면 카본 지적(pc-orb-step4-screen-20261122) */
test('leaving the picker by the fan answers no choice at once, and Esc then closes the fan (카본 A1)', async t => {
  const { h, w } = await enteredWithBoth(t);
  h.face.handle('open-switch'); await settle(); h.face.handle('go', 'workspace'); await settle();
  w.ask({ id: 21, items: SHARE_ITEMS }); await settle();
  assert.ok(h.view.last().share);
  h.face.handle('open-switch'); await settle();
  assert.deepEqual(w.shareAnswers, [{ id: 21, pick: null }]);
  assert.equal(h.view.last().share, null);
  assert.equal(h.view.last().fan.open, true);
  assert.equal(h.face.handle('escape'), true); await settle();
  assert.equal(h.view.last().fan.open, false, 'Esc closes the fan, not an old picker');
  assert.deepEqual(w.shareAnswers.length, 1);
  assert.deepEqual(w.last(), { visible: true, top: 56 });
});

test('a share ask while the fan or a room is open is refused, and a new ask replaces an old one (카본 A1)', async t => {
  const { h, w } = await enteredWithBoth(t);
  h.face.handle('open-switch'); await settle(); h.face.handle('go', 'workspace'); await settle();
  h.face.handle('open-switch'); await settle();
  w.ask({ id: 22, items: SHARE_ITEMS }); await settle();
  assert.deepEqual(w.shareAnswers, [{ id: 22, pick: null }]);
  assert.equal(h.view.last().share, null);
  h.face.handle('escape'); await settle();
  w.ask({ id: 23, items: SHARE_ITEMS }); await settle();
  w.ask({ id: 24, items: SHARE_ITEMS }); await settle();
  assert.deepEqual(w.shareAnswers.at(-1), { id: 23, pick: null });
  assert.equal(h.view.last().share.id, 24);
  h.face.handle('open-switch'); await settle(); h.face.handle('go', 'solio'); await settle();
  assert.deepEqual(w.shareAnswers.at(-1), { id: 24, pick: null }, 'going to another space answers too');
});

test('a tray open while an old screen is shown closes it and opens Workspace (카본 A2)', async t => {
  const { h, w, tray } = await enteredWithBoth(t);
  h.face.handle('open-switch'); await settle(); h.face.handle('foot', 'account'); await settle();
  assert.equal(h.face.clientMode(), 'legacy');
  tray({ type: 'open-space', space: 'workspace' }); await settle();
  assert.equal(h.face.clientMode(), 'app');
  assert.equal(h.view.last().space, 'workspace');
  assert.deepEqual(w.last(), { visible: true, top: 56 });
});

test('a tray open that came before a guest PULSE invite is not carried out over the guest PULSE (카본 A2)', async t => {
  const order = [], p = spaceEmbed('pulse', order), w = spaceEmbed('workspace', order), actions = [];
  const h = harness(t, { initial: { status: 'signed-out' }, options: { embed: p.embed, workspaceEmbed: w.embed, onDesktopAction: fn => { actions.push(fn); return () => {}; }, onInvite: () => { p.setOpen(true); return { ok: true, state: 'received', destination: '/pulse-app/' }; } } });
  await settle();
  actions.forEach(fn => fn({ type: 'open-space', space: 'workspace' })); await settle();
  h.view.type('https://workspace.synk.im/pulse-app/#invite=SyntheticInvite_1234567890');
  h.face.handle('invite-submit'); await settle();
  assert.equal(h.view.last().space, 'pulse');
  assert.equal(h.view.last().fan.open, false, 'no assignment line pops over the guest PULSE');
  assert.deepEqual(p.last(), { visible: true, top: 56 });
});

test('a reveal or tray open for a view already shown sends the keyboard focus into it (카본 A3)', async t => {
  const { h, w, tray } = await enteredWithBoth(t);
  h.face.handle('open-switch'); await settle(); h.face.handle('go', 'workspace'); await settle();
  const focused = w.focused.length;
  w.event({ type: 'reveal' }); await settle();
  assert.equal(w.focused.length, focused + 1);
  tray({ type: 'open-space', space: 'workspace' }); await settle();
  assert.equal(w.focused.length, focused + 2);
  h.face.handle('open-switch'); await settle(); h.face.handle('escape'); await settle();
  assert.equal(w.focused.length, focused + 2, 'Esc on the fan still leaves the focus on the orb');
});

test('a screen without a name is called a screen (카본 A4)', async t => {
  const { h, w } = await enteredWithBoth(t);
  h.face.handle('open-switch'); await settle(); h.face.handle('go', 'workspace'); await settle();
  w.ask({ id: 25, items: [{ name: ' ', kind: 'screen', thumb: '' }] }); await settle();
  assert.deepEqual(h.view.last().share.items, [{ name: '이름 없는 화면', kind: 'screen', thumb: '' }]);
});

// 4단계 PC 화면 Fable 최종(pc-orb-step4-screen-20261122)
test('a tray open held while the orb moves is dropped on sign-out, so the next sign-in does not open Workspace by itself (F1)', async t => {
  const { h, w, tray } = await enteredWithBoth(t);
  const dive = h.view.dive;
  let release = null;
  h.view.dive = space => { h.view.log.push(['dive', space]); return new Promise(resolve => { release = resolve; }); };
  h.face.handle('open-switch'); await settle(); h.face.handle('go', 'pulse'); await settle();
  assert.ok(release, 'the orb is on its way into PULSE');
  tray({ type: 'open-space', space: 'workspace' }); await settle();
  h.face.setState({ status: 'signed-out', generation: 2 }); await settle();
  release(); await settle();
  h.view.dive = dive;
  const shownBefore = w.sent.filter(v => v.visible).length;
  h.face.setState(signedIn(ACCOUNT, 3)); await settle();
  h.face.handle('continue-personal'); await settle();
  assert.notEqual(h.view.last().space, 'workspace');
  assert.equal(w.sent.filter(v => v.visible).length, shownBefore, 'Workspace is not shown after the new sign-in');
});

test('a tray open on an account whose company check is incomplete opens the fan with that reason, not 「no assignment」 (F2)', async t => {
  const order = [], other = spaceEmbed('workspace', order), actions = [];
  const h = harness(t, { storage: memoryStorage({ [ORB_RETURNING_KEY]: '1' }), options: {
    workspaceEmbed: other.embed,
    onDesktopAction: fn => { actions.push(fn); return () => {}; },
    onEnter: () => ({ ok: true, action: 'purpose', purposeMode: 'existing', destinations: ['/pulse-app/'], assignmentCheck: { status: 'unavailable' } }),
  } });
  await settle(); h.face.setState(signedIn()); await settle();
  assert.equal(h.face.getState().phase, 'entered');
  actions.forEach(fn => fn({ type: 'open-space', space: 'workspace' })); await settle();
  const fan = h.view.last().fan;
  assert.equal(fan.open, true);
  assert.equal(fan.lead, '회사 공간 배정을 확인하지 못했습니다.');
  assert.equal(fan.error, '', 'no line that says there is no assignment');
  assert.ok(other.sent.every(v => v.visible === false));
});

test('a failed recheck shows one error line, not the reason line under it (0.5.4 candidate carbon B2)', async t => {
  const h = harness(t, { storage: memoryStorage({ [ORB_RETURNING_KEY]: '1' }), options: {
    onEnter: () => ({ ok: true, action: 'purpose', purposeMode: 'existing', destinations: [], assignmentCheck: { status: 'unavailable' } }),
    onRecheckSpaces: async () => { throw new Error('offline'); },
  } });
  await settle(); h.face.setState(signedIn()); await settle();
  h.face.handle('open-switch'); await settle();
  assert.equal(h.view.last().fan.lead, '회사 공간 배정을 확인하지 못했습니다.');
  h.face.handle('foot', 'recheck-spaces'); await settle();
  const fan = h.view.last().fan;
  assert.equal(fan.error, '회사 공간을 확인하지 못했습니다. 잠시 뒤 다시 시도해 주세요.');
  assert.equal(fan.lead, '', 'the same meaning is not said twice');
  assert.ok(fan.foot.some(f => f.action === 'recheck-spaces'), 'the recheck stays');
});

test('a tray open that comes while another space is opening waits for it, then opens Workspace (F3)', async t => {
  let finish = null;
  const { h, w, opens, tray } = await enteredWithBoth(t, { onOpenSpace: dest => {
    opens.push(dest);
    if (dest === '/pulse-app/') return new Promise(resolve => { finish = resolve; });
    if (dest === '/') w.setOpen(true);
    return { ok: true, destination: dest };
  } });
  h.face.handle('open-switch'); await settle(); h.face.handle('go', 'pulse'); await settle();
  assert.ok(finish, 'PULSE is opening');
  tray({ type: 'open-space', space: 'workspace' }); await settle();
  assert.deepEqual(opens, ['/pulse-app/'], 'nothing else opens while PULSE is opening');
  finish({ ok: false, message: 'PULSE를 열지 못했어요.' }); await settle(); await settle();
  assert.equal(h.view.last().space, 'workspace', 'the tray request is carried out after the other open ends');
  assert.deepEqual(w.last(), { visible: true, top: 56 });
});

/* ── 「한 번에 처리」(docs/디자인/솔리오_한번에처리_20261124/README.md 5절) ──
   사무실 판의 맡긴 일로 줄을 세운다. 지금 실제 앱처럼 세션 훅 소식은 없고, 맡긴 일 카드가 사람을 기다린다 */
const TODO_NOW = Date.now();
const pickOf = (o, ks) => Object.fromEntries(ks.map(k => [k, o?.[k]]));
const todoTask = extra => ({ provider: 'codex', status: 'completed', reason: '', prompt: '일', createdAt: new Date(TODO_NOW - 3 * 3600e3).toISOString(), updatedAt: new Date(TODO_NOW - 3600e3).toISOString(), departmentName: '견적부', ...extra });
const todoDraft = () => todoTask({ id: 'q1', quoteSource: { parentId: 'p1', subject: '촬영 견적', from: '한가람 <gaeram@example.com>', date: new Date(TODO_NOW - 26 * 3600e3).toISOString() }, quoteOutcome: 'draft', answer: '견적을 보내 드립니다.' });
const todoPaused = (status = 'paused') => todoTask({ id: 'q3', status, prompt: '주간 보고 쓰기', updatedAt: new Date(TODO_NOW - 2 * 3600e3).toISOString() });
const todoChoose = () => todoTask({ id: 'q7', status: 'failed', reason: 'MAIL_CHOOSE', prompt: '메일 찾기' });
const todoBoard = tasks => ({ ...officeBoard({ asked: false }), tasking: { tasks } });
function todoOffice(tasks) {
  const fake = officeFake(() => todoBoard(tasks()));
  fake.api.taskAction = async (id, kind) => { fake.calls.push('task:' + id + ':' + kind); return { ok: true }; };
  return fake;
}
async function todoHarness(t, tasks, { storage = memoryStorage() } = {}) {
  const office = todoOffice(tasks);
  const h = harness(t, { storage, options: { office: office.api } });
  const copied = [];
  h.view.copyText = async text => { copied.push(text); return true; };
  await settle();
  h.face.setState(signedIn());
  await settle(20);
  // 2026-12-07 점검실 | 사무실: 첫 화면은 점검실 원클릭이고 이 카드는 사무실의 「일감 확인」 하위 탭이다. 그 탭을 누르면 여기로 온다
  h.face.handle('subnav', 'todo');
  await settle();
  return { h, office, copied, todo: () => h.view.last().room?.todo };
}

test('한 번에 처리: the card stands as soon as the 일감 확인 sub tab opens (2축 12-07 점검실 | 사무실, GPT 2차 검수 GB11), finishing each in place moves on and lands in 오늘 끝낸 일, until 오늘 손이 갈 일은 다 끝냈습니다', async t => {
  let tasks = [todoPaused(), todoDraft(), todoTask({ id: 'q4', status: 'running' })];
  const { h, office, copied, todo } = await todoHarness(t, () => tasks);
  // 사무실의 「일감 확인」 하위 탭을 누르면 1순위 카드가 바로 선다(2026-12-07: 첫 화면은 점검실 원클릭이고 카드는 사무실의 일감 확인이다)
  assert.deepEqual(pickOf(todo(), ['count', 'label', 'ai', 'open']), { count: 2, label: '1순위부터 처리', ai: 'AI 직원 하나가 일하고 있습니다.', open: true });
  assert.equal(h.view.last().focus, 'here', '일감 확인을 열자마자 카드의 꽉 찬 단추에 초점을 두지 않는다(Enter 한 번에 일이 나가지 않게)');
  const flash0 = todo().flash;
  // 고객이 26시간 기다린 초안이 먼저다. 받는 사람과 첨부를 누르기 전에 한 줄로 보이고, 「보냈어요」는 메일 창을 연 뒤에만 선다
  let c = todo().card;
  assert.deepEqual(pickOf(c, ['key', 'rank', 'why', 'where', 'say', 'then', 'out', 'left']), { key: 'quote:q1', rank: '1순위', why: '고객이 기다립니다', where: '견적부', say: '한가람님의 견적 문의에 보낼 답장 초안이 있습니다.',
    then: '「촬영 견적」 · 메일 프로그램에 넣어 보내 주세요.', out: 'gaeram@example.com 앞으로 답장 한 통이 나갑니다. 첨부는 없고, 보내기는 메일 프로그램에서 누릅니다.', left: '남은 일 1개' });
  assert.deepEqual(c.acts.map(a => [a.id, a.primary]), [['mail', true], ['copy', false], ['go', false]]);
  // 카드 뒤에는 다음 일이 겹쳐 선다(지금 일은 빼고 많아야 셋, 유호님 11-26 「두 화면만 바꿔」)
  assert.deepEqual(c.next.map(n => n.key), ['task:q3:paused']);
  assert.ok(c.next.every(n => n.say && typeof n.where === 'string'));
  // 「메일에 넣어 열기」: 본체에는 맡긴 일 번호만 간다. 본문이 다 들어갔으면 복사하지 않는다
  h.face.handle('todo-act', 'mail');
  await settle();
  c = todo().card;
  assert.ok(office.calls.includes('task:q1:mailDraft'), JSON.stringify(office.calls));
  assert.deepEqual(copied, []);
  assert.deepEqual(c.acts.map(a => [a.id, a.primary]), [['sent', true], ['mail', false], ['copy', false], ['go', false]]);
  assert.equal(c.note, '메일 프로그램에 답장을 넣었습니다. 보낸 뒤 「보냈어요」를 눌러 주세요.');
  h.face.handle('todo-act', 'sent');
  await settle();
  c = todo().card;
  assert.equal(c.key, 'task:q3:paused', '끝내면 다음 일로 저절로 넘어간다');
  assert.equal(todo().flash, flash0 + 1, '끝낸 일이 빠지면 구가 웃는다');
  const memo = JSON.parse(h.storage.getItem(SOLIO_TODO_KEY + ACCOUNT));
  assert.ok(memo.done['quote:q1'] > 0, '「보냈어요」는 이 PC에 적어 다시 줄에 서지 않는다');
  assert.deepEqual(memo.fin.map(f => [f.key, f.where, f.say]), [['quote:q1', '견적부', '한가람님께 견적 답장을 보냈습니다.']], '끝낸 일은 이 PC에 계정마다 적는다');
  assert.deepEqual(pickOf(todo().done.find(d => d.key.startsWith('fin:')), ['where', 'say']), { where: '견적부', say: '한가람님께 견적 답장을 보냈습니다.' });
  assert.match(todo().done[0].time, /^\d\d:\d\d$/);
  assert.equal(c.left, '이 일이 마지막입니다.');
  // 그 자리에서 다시 시작: 본체의 맡긴 일 동작을 부르고, 일이 돌기 시작하면 줄에서 빠진다
  tasks = [todoPaused('queued'), todoDraft(), todoTask({ id: 'q4', status: 'running' })];
  h.face.handle('todo-act', 'resume');
  await settle(24);
  assert.ok(office.calls.includes('task:q3:resume'), JSON.stringify(office.calls));
  c = todo().card;
  // 다 끝냈으면 카드 없이 한 문장과 둘째 줄이다. 첫 화면이라 닫을 단추도, Esc로 접을 것도 없다
  assert.deepEqual(pickOf(c, ['key', 'end', 'clear', 'say', 'then']), { key: 'end', end: true, clear: true, say: '오늘 손이 갈 일은 다 끝냈습니다.', then: 'AI 직원 둘이 일하고 있습니다. 새 일이 생기면 여기에 섭니다.' });
  assert.equal(todo().flash, flash0 + 2);
  assert.deepEqual(c.acts, []);
  assert.deepEqual(todo().done.filter(d => d.key.startsWith('fin:')).map(d => d.say).sort(), ['「주간 보고 쓰기」 일을 다시 시작했습니다.', '한가람님께 견적 답장을 보냈습니다.'].sort());
  assert.equal(h.face.handle('escape'), false);
  assert.equal(todo().open, true);
});

test('한 번에 처리: 메일에 넣어 열기 falls back to copying when the body is too long or the mail program does not open (솔리오 첫 화면 12-02)', async t => {
  const tasks = [todoDraft()];
  const { h, office, copied, todo } = await todoHarness(t, () => tasks);
  let answer = { ok: true, body: false };
  office.api.taskAction = async (id, kind) => { office.calls.push('task:' + id + ':' + kind); return answer; };
  h.face.handle('todo-act', 'mail');
  await settle();
  assert.deepEqual(copied, ['견적을 보내 드립니다.'], '받는 사람과 제목만 넣었으면 본문을 복사해 둔다');
  assert.equal(todo().card.note, '본문이 길어 메일 창에는 받는 사람과 제목만 넣었습니다. 본문은 복사해 두었으니 붙여 넣어 주세요.');
  assert.equal(todo().card.acts[0].id, 'sent');
  answer = { ok: false, code: 'OPEN_FAILED' };
  h.face.handle('todo-act', 'mail');
  await settle();
  assert.equal(copied.length, 2);
  assert.equal(todo().card.note, '메일 프로그램을 열지 못해 초안을 복사했습니다. 메일에서 붙여 넣어 보내 주세요.');
  h.view.copyText = async () => false;
  h.face.handle('todo-act', 'mail');
  await settle();
  assert.equal(todo().card.note, '메일 프로그램을 열지 못했습니다. 사무실에서 초안을 열어 보내 주세요.');
  assert.equal(todo().card.key, 'quote:q1', '열지 못한 답장은 끝낸 것이 아니다');
});

test('첫 화면 (12-02, 2축 12-07 점검실 | 사무실): the 「SOLIO ⌄」 fan lists 점검실 · 사무실, every member gets both tabs, and 사무실 opens 사무실 원클릭 with 일감 확인 · 사업계획서 for all', async t => {
  // 사무실 방(AI 직원)을 볼 수 없는 회원도 2축이다. 일감 확인과 사업계획서는 모든 회원이 쓴다(2026-12-06 유호님 최종 「원클릭 | 사무실」)
  const plain = harness(t);
  await settle();
  plain.face.setState(signedIn());
  await settle(20);
  plain.face.handle('open-switch');
  await settle();
  let s = plain.view.last();
  // 구독과 정산은 점검실의 하위 탭이라 펼침에 따로 서지 않는다(2026-12-07)
  assert.deepEqual(s.fan.rooms.map(r => [r.key, r.label, r.current]), [['oneclick', '점검실', true], ['office', '사무실', false], ['custom', '커스텀', false]]);
  assert.deepEqual([s.room.seg.tabs, s.room.seg.on, s.room.prog, s.room.todo.open], [['oneclick', 'office', 'custom'], 'oneclick', 'oneclick', false], '들어오면 점검실 원클릭이 첫 화면이다');
  assert.deepEqual(s.room.officeSubnav.items.map(i => [i.key, i.label]), [['office-oneclick', '사무실 원클릭'], ['todo', '일감 확인'], ['bizplan', '사업계획서']]);
  assert.equal(s.room.officeSubnav.on, null, '점검실에서는 사무실 하위 탭 줄이 서지 않는다');
  assert.deepEqual([s.room.subnav?.axis, s.room.subnav?.on], ['oneclick', 'oneclick'], '점검실 하위 탭 줄이 선다');
  assert.ok(s.room.cockpit?.visible, '콕핏 장면이 선다');
  assert.equal(plain.face.handle('room-go', 'subs'), true);
  await settle();
  s = plain.view.last();
  assert.deepEqual([s.room.prog, s.room.todo.open, s.fan.open, s.room.seg.on, s.room.subnav.on], ['subs', false, false, 'oneclick', 'subs'], '구독과 정산은 예전 방 이름(room-go)으로 그대로 열리고 점검실 축이다');
  assert.deepEqual(s.fan.rooms.filter(r => r.current).map(r => r.key), ['oneclick'], '구독과 정산에서는 펼침의 「점검실」이 지금 자리다');
  assert.equal(plain.face.handle('room-go', 'oneclick'), true, '원클릭 콕핏');
  await settle();
  s = plain.view.last();
  assert.deepEqual([s.room.prog, s.room.todo.open, s.room.seg.on], ['oneclick', false, 'oneclick']);
  assert.deepEqual(s.room.oneclick.groups.flatMap(g => g.items.map(i => i.key)), ['bizplan'], '팔레트의 원클릭 도구: 사무실 · 백업 · 진단 다리가 없는 회원은 사업계획서 심사만 연다');
  assert.equal(plain.face.handle('seg', 'office'), true, '사무실은 처음에 사무실 원클릭으로 간다');
  await settle();
  s = plain.view.last();
  assert.deepEqual([s.room.prog, s.room.todo.open, s.room.seg.on, s.room.officeSubnav.on], ['office-oneclick', false, 'office', 'office-oneclick']);
  assert.ok(s.room.officeCockpit?.visible, '사무실 원클릭 장면이 선다');
  assert.equal(plain.face.handle('room-go', 'todo'), true);
  await settle();
  s = plain.view.last();
  assert.deepEqual([s.room.todo.open, s.room.seg.on, s.room.officeSubnav.on], [true, 'office', 'todo'], '일감 확인이 열려도 사무실 축과 하위 탭이 그대로다');
  // AI 직원 · 운영 방이 없는 계정의 펼침 「사무실」은 머리의 「사무실」처럼 일감 확인을 연다(GPT 검수 GA3)
  assert.equal(plain.face.handle('room-go', 'office'), true, 'AI 직원 방을 볼 수 없는 계정도 사무실(일감 확인)로 간다');
  await settle();
  s = plain.view.last();
  assert.deepEqual([s.room.todo.open, s.room.seg.on, s.room.officeSubnav.on, s.room.prog === 'office'], [true, 'office', 'todo', false], '그 방이 아니라 일감 확인이 열린다');
  assert.equal(plain.face.handle('room-go', 'bizplan'), true);
  await settle();
  s = plain.view.last();
  assert.deepEqual([s.room.prog, s.room.seg.on, s.room.officeSubnav.on], ['bizplan', 'office', 'bizplan'], '사업계획서도 사무실의 하위 탭이다');
  plain.face.handle('seg', 'oneclick');
  await settle();
  assert.equal(plain.face.handle('seg', 'office'), true);
  await settle();
  assert.equal(plain.view.last().room.prog, 'bizplan', '사무실을 다시 누르면 직전에 보던 하위 탭(사업계획서)으로 간다');

  // AI 직원 방을 볼 수 있는 계정: 하위 탭 줄에 AI 직원이 더 선다. 기획부 작업 화면은 사무실 안에서 그대로 연다
  const board = { ...todoBoard([]), departments: [{ id: 'dp1', name: '기획부', folder: 'C:\\qa\\기획' }] };
  const office = officeFake(() => board);
  const h = harness(t, { options: { office: office.api } });
  await settle();
  h.face.setState(signedIn());
  await settle(20);
  s = h.view.last();
  assert.deepEqual([s.room.seg.tabs, s.room.seg.on], [['oneclick', 'office', 'custom'], 'oneclick']);
  assert.deepEqual(s.room.officeSubnav.items.map(i => i.key), ['office-oneclick', 'todo', 'office', 'bizplan']);
  h.face.handle('open-switch');
  await settle();
  assert.deepEqual(h.view.last().fan.rooms.map(r => r.key), ['oneclick', 'office', 'custom'], '펼침도 3축이다(커뮤니티 길이 없는 앱, 구독과 정산은 점검실의 하위 탭이다)');
  h.face.handle('close-switch');
  await settle();
  assert.equal(h.face.handle('room-go', 'office'), true);
  await settle();
  s = h.view.last();
  assert.deepEqual([s.room.prog, s.room.todo.open, s.room.seg.on, s.room.officeSubnav.on], ['office', false, 'office', 'office'], 'AI 직원은 지금 사무실 방 그대로다');
  assert.equal(h.face.handle('room', { room: 'solio-office', key: 'd:dp1', act: 'feature-open', arg: 'bizplan' }), true, '사무실 기획부의 사업계획서 기능은 사무실 안에 그대로 있다');
  await settle();
  assert.ok(h.view.last().room.office.feature, '기획부의 사업계획서 작업 화면이 열린다');
  assert.equal(h.face.handle('seg', 'work'), true, '옛 「오늘」(work)은 일감 확인으로 간다');
  await settle();
  s = h.view.last();
  assert.deepEqual([s.room.todo.open, s.room.seg.on, s.room.officeSubnav.on], [true, 'office', 'todo']);
  assert.equal(h.face.handle('room-go', 'bizplan'), true);
  await settle();
  s = h.view.last();
  assert.deepEqual([s.room.prog, s.room.todo.open, s.room.seg.on, s.focus, s.room.bizplan.open], ['bizplan', false, 'office', 'bizplan', true], '사업계획서는 사무실 하위 탭이다');
});

/* ── 사업계획서 원클릭 방을 첫 화면에 잇기(12-02, 솔리오_사업계획서_원클릭_20261201 「앱에 옮긴 것」) ──
   판(main의 solioBizplan.snapshot)은 사람이 정할 곳 둘(근거를 볼 문장 하나, 빈약한 평가 항목 하나)을 가진 결과다 */
const BIZ_READ_AT = TODO_NOW - 40 * 60e3;
const bizView = (notes = {}) => ({ drafts: {}, read: { status: 'ok', id: 'r-qa1', at: BIZ_READ_AT, plan: { name: '그래놀라_사업계획서.md', kind: 'md' },
  sections: [{ id: 's4', title: '성장 전략', paras: [7] }],
  notes: [{ key: 'n4', kind: 'unsupported', para: 7, quote: '앱으로 주문하면 다음 날 아침 문 앞에 둡니다.', why: '앱 주문이 있다는 근거를 찾지 못했습니다.', fix: '', ...notes }],
  items: [{ item: '팀 구성', thin: true, why: '누가 무엇을 맡는지가 짧습니다.', asks: [{ q: '포장은 누가 맡나요?' }] }], empty: [] } });
const bizSnap = (extra = {}) => ({ ok: true, consent: { at: BIZ_READ_AT - 60e3 }, free: { limit: 3, used: 1, left: 2 }, busy: null, pending: null, notice: null, saved: null, view: bizView(), ...extra });
function bizFake(answer = bizSnap()) {
  const calls = [], listeners = new Set();
  let current = answer;
  return {
    calls, set: next => { current = next; }, emit: () => { for (const fn of listeners) fn({ type: 'changed' }); },
    reads: () => calls.filter(c => c === 'snapshot').length,
    api: {
      snapshot: async () => { calls.push('snapshot'); return typeof current === 'function' ? current() : current; },
      act: async action => { calls.push('act:' + action); return { ok: true }; },
      dropFiles: async () => ({ ok: true }),
      onChanged: fn => { listeners.add(fn); return () => listeners.delete(fn); },
    },
  };
}

test('사업계획서 (12-02): a plain member opens the one-click room from 「SOLIO ⌄」, the fan marks it, and 「‹ 솔리오」 comes back to the card stack', async t => {
  const biz = bizFake(bizSnap({ view: null }));
  const h = harness(t, { options: { solioBizplan: biz.api } });
  await settle();
  h.face.setState(signedIn());
  await settle(20);
  assert.ok(biz.reads() >= 1, '솔리오에 들어오면 사업계획서 판도 읽는다');
  let s = h.view.last();
  assert.deepEqual([s.room.prog, s.room.todo.open, s.room.bizplan], ['oneclick', false, { open: false, account: ACCOUNT, focus: null }]);
  h.face.handle('open-switch');
  await settle();
  const reads0 = biz.reads();
  assert.equal(h.face.handle('room-go', 'bizplan'), true, '사무실이 없는 회원도 사업계획서가 열린다');
  await settle();
  s = h.view.last();
  assert.deepEqual([s.room.prog, s.room.todo.open, s.fan.open, s.focus, s.room.bizplan.open, s.room.bizplan.focus], ['bizplan', false, false, 'bizplan', true, null], '방이 열리고 펼침과 카드는 물러난다');
  assert.equal(s.fan.error, '', '옛 거절 문구는 없다');
  assert.ok(biz.reads() > reads0, '방을 열 때 판을 다시 읽는다');
  h.face.handle('open-switch');
  await settle();
  assert.deepEqual(h.view.last().fan.rooms.filter(r => r.current).map(r => r.key), ['office'], '「SOLIO ⌄」에서 사업계획서는 사무실 축이다(2026-12-06 2축)');
  h.face.handle('close-switch');
  await settle();
  assert.equal(h.view.last().room.bizplan.open, true, '펼침을 닫아도 방은 그대로다');
  // 「‹ 솔리오」: 첫 화면 카드 더미로 돌아가고 방은 닫힌다. 초점은 카드의 문장이다
  assert.equal(h.face.handle('bizplan-back'), true);
  await settle();
  s = h.view.last();
  assert.deepEqual([s.room.prog, s.room.todo.open, s.room.bizplan.open, s.focus], ['subs', true, false, 'todo-head']);
  assert.equal(h.face.handle('bizplan-back'), false, '닫힌 방의 「‹ 솔리오」는 아무것도 하지 않는다');
  // 일감도 방을 닫는다
  h.face.handle('room-go', 'bizplan');
  await settle();
  assert.equal(h.face.handle('room-go', 'todo'), true);
  await settle();
  assert.deepEqual([h.view.last().room.prog, h.view.last().room.bizplan.open], ['subs', false]);
  // 곁방을 열면 가려지고, 닫으면 있던 사업계획서 방으로 돌아온다
  h.face.handle('room-go', 'bizplan');
  await settle();
  h.face.handle('foot', 'settings');
  await settle();
  assert.deepEqual([h.view.last().aside, h.view.last().room.prog], ['settings', 'bizplan']);
  assert.ok(h.face.handle('escape'));
  await settle();
  s = h.view.last();
  assert.deepEqual([s.aside, s.room.prog, s.room.bizplan.open, s.room.todo.open], [null, 'bizplan', true, false]);
  assert.equal(h.face.handle('escape'), false, '다른 방처럼 Esc로 닫지 않는다(방 안의 동의 · 설정 칸은 방이 닫는다)');
});

test('사업계획서 (12-02): the room closes when the account changes or signs out, and another account never sees the first one’s plan', async t => {
  const biz = bizFake();
  const h = harness(t, { options: { solioBizplan: biz.api } });
  await settle();
  h.face.setState(signedIn());
  await settle(20);
  h.face.handle('room-go', 'bizplan');
  await settle();
  assert.equal(h.view.last().room.bizplan.open, true);
  h.face.setState(signedIn(OTHER, 2));
  await settle(20);
  const s = h.view.last();
  assert.ok(!s.room || s.room.bizplan === null || (s.room.bizplan.open === false && s.room.bizplan.account === OTHER), '앞 계정의 방은 닫히고 다음 계정의 방은 그 계정 것이다');
  h.face.setState({ status: 'signed-out', generation: 3 });
  await settle(20);
  assert.equal(h.view.last().room?.bizplan ?? null, null, '로그아웃하면 방 장면이 없다');
});

test('한 번에 처리 (12-02): 사업계획서 lines from the one-click plan join the queue, 「사업계획서에서 보기」 opens the room on that line, and 「다음 일」 moves on', async t => {
  const tasks = [todoPaused()];
  const office = todoOffice(() => tasks);
  const biz = bizFake();
  const h = harness(t, { options: { office: office.api, solioBizplan: biz.api } });
  await settle();
  h.face.setState(signedIn());
  await settle(20);
  h.face.handle('subnav', 'todo'); // 2축: 일감 확인은 사무실의 첫 하위 탭이다
  await settle();
  const todo = () => h.view.last().room?.todo;
  assert.equal(todo().count, 3, '맡긴 일 하나에 사업계획서의 사람이 정할 곳 둘이 더해진다');
  assert.equal(todo().card.key, 'task:q3:paused', '내 결정을 기다리는 맡긴 일이 먼저다');
  assert.deepEqual(todo().card.next.map(n => [n.where, n.say]), [['사업계획서', '사업계획서의 「팀 구성」 항목이 빈약합니다.'], ['사업계획서', '사업계획서의 「성장 전략」 문장은 근거를 직접 확인해 주세요.']], '뒤 카드도 사업계획서 줄이다');
  h.face.handle('todo-skip');
  await settle();
  let c = todo().card;
  assert.deepEqual(pickOf(c, ['key', 'where', 'say']), { key: 'bizplan:r-qa1:i:팀 구성', where: '사업계획서', say: '사업계획서의 「팀 구성」 항목이 빈약합니다.' });
  assert.deepEqual(c.acts.map(a => [a.id, a.label, a.primary]), [['open', '사업계획서에서 보기', true], ['done', '채웠어요', false]]);
  h.face.handle('todo-act', 'open');
  await settle();
  let s = h.view.last();
  assert.deepEqual([s.room.prog, todo().open, todo().paused, todo().label, s.room.bizplan.open, s.room.bizplan.focus?.key, s.focus], ['bizplan', false, true, '다음 일', true, 'i:팀 구성', 'bizplan'], '방이 열리고 그 줄에 초점이 가며 머리 줄은 「다음 일」이다');
  const seq1 = s.room.bizplan.focus.seq;
  // 「다음 일」: 다녀온 일은 이번 차례의 끝으로 가고 다음 일이 선다. 방은 닫힌다
  assert.equal(h.face.handle('todo-start'), true);
  await settle();
  s = h.view.last();
  c = todo().card;
  assert.deepEqual([s.room.prog, s.room.bizplan.open, todo().open, c.key], ['subs', false, true, 'bizplan:r-qa1:n4']);
  h.face.handle('todo-act', 'open');
  await settle();
  s = h.view.last();
  assert.equal(s.room.bizplan.focus.key, 'n4');
  assert.ok(s.room.bizplan.focus.seq > seq1, '새 줄의 초점은 새 차례로 한 번만 따른다');
  // 방에서 그 문장을 정해 판이 바뀌면(본체 알림) 다시 읽고, 그 일은 줄에서 빠져 끝낸 것으로 센다
  const flash0 = todo().flash;
  biz.set(bizSnap({ view: bizView({ choice: { kind: 'edit' } }) }));
  biz.emit();
  await settle(20);
  assert.deepEqual([todo().count, todo().flash], [2, flash0 + 1], '정한 줄은 빠지고 구가 웃는다');
  assert.equal(h.face.handle('bizplan-back'), true);
  await settle();
  assert.deepEqual([todo().open, todo().card.key, h.view.last().room.prog], [true, 'task:q3:paused', 'subs'], '돌아오면 남은 일부터 다시 선다');
  // 계획서에서 직접 채운 뒤 「채웠어요」를 누르면 그 줄도 빠진다. 원클릭 방에는 문단을 짓는 자리가 없다(검수 F5)
  h.face.handle('todo-skip');
  await settle();
  assert.equal(todo().card.key, 'bizplan:r-qa1:i:팀 구성');
  h.face.handle('todo-act', 'done');
  await settle();
  assert.equal(todo().count, 1, '누른 줄은 줄에서 빠진다');
});

test('한 번에 처리 (12-02): a plan board that cannot be read says so with the other rooms, a board on another app is no room at all, and 다시 불러오기 reads it again', async t => {
  const biz = bizFake({ ok: false, code: 'STORAGE' });
  const h = harness(t, { options: { solioBizplan: biz.api } });
  await settle();
  h.face.setState(signedIn());
  await settle(20);
  h.face.handle('subnav', 'todo'); // 2축: 일감 확인은 사무실의 첫 하위 탭이다
  await settle();
  const todo = () => h.view.last().room?.todo;
  assert.deepEqual(pickOf(todo().card, ['key', 'say']), { key: 'end:failed', say: '사업계획서 일을 불러오지 못했습니다.' });
  const reads0 = biz.reads();
  biz.set(bizSnap());
  h.face.handle('todo-act', 'reload');
  await settle(20);
  assert.ok(biz.reads() > reads0);
  assert.equal(todo().card.key, 'bizplan:r-qa1:i:팀 구성', '다시 읽으면 사업계획서 줄이 선다');
  // 플랫폼 PC 앱이 아닌 판은 이 계정에 없는 방이다(못 읽음이 아니다)
  const other = bizFake({ ok: false, code: 'LAUNCHER_ONLY' });
  const g = harness(t, { options: { solioBizplan: other.api } });
  await settle();
  g.face.setState(signedIn());
  await settle(20);
  g.face.handle('subnav', 'todo');
  await settle();
  assert.deepEqual(pickOf(g.view.last().room.todo.card, ['key', 'clear']), { key: 'end', clear: true });
});

test('첫 화면 (12-02, 2축 12-06): a room opened from the card screen comes back to it, and choosing Solio in the fan opens the one-click cockpit', async t => {
  const tasks = [todoPaused()];
  const { h, todo } = await todoHarness(t, () => tasks);
  assert.equal(todo().open, true);
  h.face.handle('foot', 'settings');
  await settle();
  assert.deepEqual([h.view.last().aside, todo().open, todo().paused], ['settings', false, true]);
  assert.ok(h.face.handle('escape'));
  await settle();
  assert.deepEqual([h.view.last().aside, todo().open, h.view.last().focus], [null, true, 'aside-return'], '설정을 닫으면 첫 화면(카드)이다');
  assert.equal(todo().card.key, 'task:q3:paused', '그 카드 그대로다');
  // 구독 방에서 연 곁방은 구독 방으로 돌아온다(그 전과 같다)
  h.face.handle('room-go', 'subs');
  h.face.handle('subs-manage');
  await settle();
  h.face.handle('aside-back');
  await settle();
  assert.deepEqual([h.view.last().aside, h.view.last().room.prog, todo().open], [null, 'subs', false]);
  // 펼침에서 솔리오를 고르면 첫 화면(2026-12-06부터 원클릭 콕핏)이다
  h.face.handle('open-switch');
  h.face.handle('go', 'solio');
  await settle();
  assert.deepEqual([todo().open, h.view.last().room.prog, h.view.last().fan.open, h.view.last().focus], [false, 'oneclick', false, 'here']);
});

test('한 번에 처리: 건너뛰기 moves an item to the back for this round, 나중에 holds it three hours without a smile, and Esc leaves the first-screen card standing', async t => {
  const tasks = [todoPaused(), todoChoose()];
  const { h, todo } = await todoHarness(t, () => tasks);
  h.face.handle('todo-start');
  await settle();
  const first = todo().card.key, flash0 = todo().flash;
  assert.deepEqual([first, todo().card.why], ['task:q3:paused', '내 결정을 기다립니다'], '오래 기다린 일부터');
  h.face.handle('todo-skip');
  await settle();
  assert.equal(todo().card.key, 'task:q7:choose');
  h.face.handle('todo-skip');
  await settle();
  assert.deepEqual(pickOf(todo().card, ['key', 'say', 'then']), { key: 'end', say: '건너뛴 일 2개만 남았습니다.', then: '' });
  assert.deepEqual(todo().card.acts.map(a => [a.id, a.primary]), [['again', true]], '첫 화면이라 「닫기」는 없다');
  assert.equal(todo().flash, flash0, '건너뛴 일은 끝낸 것으로 세지 않는다');
  h.face.handle('todo-act', 'again');
  await settle();
  assert.equal(todo().card.key, first);
  h.face.handle('todo-later');
  await settle();
  assert.equal(todo().card.key, 'task:q7:choose');
  assert.equal(todo().count, 1);
  assert.equal(todo().flash, flash0, '미룬 일도 끝낸 것으로 세지 않는다');
  assert.ok(JSON.parse(h.storage.getItem(SOLIO_TODO_KEY + ACCOUNT)).later['task:q3:paused'] > 0);
  assert.equal(h.face.handle('escape'), false, '카드는 첫 화면이라 Esc로 접지 않는다(솔리오_첫화면_20261201)');
  await settle();
  assert.equal(todo().open, true);
  assert.equal(h.face.handle('todo-stop'), false, '「그만하기」는 12-02에 뺐다');
});

test('한 번에 처리: a card finished in another room sends you there, the bar becomes 다음 일, and one press opens the next item (워크스페이스 13절)', async t => {
  let tasks = [todoChoose(), todoPaused(), todoTask({ id: 'q8', status: 'failed', reason: 'MAIL_REVIEW', mailSearch: true, prompt: '조건 확인', updatedAt: new Date(TODO_NOW - 30 * 60e3).toISOString() })];
  const { h, todo } = await todoHarness(t, () => tasks);
  h.face.handle('todo-start');
  await settle();
  assert.equal(todo().card.key, 'task:q3:paused', '오래 기다린 일부터');
  h.face.handle('todo-skip');
  await settle();
  assert.equal(todo().card.key, 'task:q7:choose');
  assert.deepEqual(todo().card.acts.map(a => [a.id, a.kind]), [['go', 'go']]);
  h.face.handle('todo-act', 'go');
  await settle();
  assert.equal(h.view.last().room.prog, 'office');
  assert.deepEqual(pickOf(todo(), ['open', 'paused', 'label']), { open: false, paused: true, label: '다음 일' });
  // 그 방에서 끝내지 않고 「다음 일」을 누르면 그 일은 이번 차례의 끝으로 가고 다음 일이 열린다(카본 A7)
  h.face.handle('todo-start');
  await settle();
  assert.equal(todo().card.key, 'task:q8:review');
  // 이번에는 그 방에서 끝냈다: 일이 줄에서 빠지면 끝낸 것으로 세고, 건너뛴 일만 남았으니 「다음 일」을 거두고 처음 단추로 돌아온다
  const flash0 = todo().flash;
  h.face.handle('todo-act', 'go');
  await settle();
  tasks = [todoChoose(), todoPaused()];
  h.face.handle('room', { room: 'solio-office', act: 'row-fold', key: 'lobby' });
  await settle(20);
  assert.deepEqual(pickOf(todo(), ['count', 'paused', 'label', 'flash']), { count: 2, paused: false, label: '1순위부터 처리', flash: flash0 + 1 });
  h.face.handle('todo-start');
  await settle();
  assert.equal(todo().card.key, 'task:q3:paused', '새로 누르면 1순위부터 다시 선다');
});

test('한 번에 처리: the same item changing state is not counted as finished; the card follows it (카본 A2)', async t => {
  let tasks = [todoPaused()];
  const { h, office, todo } = await todoHarness(t, () => tasks);
  h.face.handle('todo-start');
  await settle();
  const flash0 = todo().flash;
  assert.equal(todo().card.key, 'task:q3:paused');
  tasks = [todoTask({ id: 'q3', status: 'terminal', canOpenTerminal: true, prompt: '주간 보고 쓰기' })];
  office.emit();
  await settle(20);
  assert.equal(todo().card.key, 'task:q3:terminal', '같은 맡긴 일이 터미널 확인을 기다리면 그 카드로 잇는다');
  assert.equal(todo().flash, flash0);
  tasks = [todoTask({ id: 'q3', status: 'running', prompt: '주간 보고 쓰기' })];
  office.emit();
  await settle(20);
  assert.equal(todo().card.key, 'end');
  assert.equal(todo().flash, flash0 + 1, '일이 다시 돌기 시작하면 사람의 차례는 끝났다');
});

test('한 번에 처리: another account’s 나중에 is not used, and signing out takes the bar away', async t => {
  const storage = memoryStorage({ [SOLIO_TODO_KEY + OTHER]: JSON.stringify({ later: { 'task:q3:paused': Date.now() - 60e3 }, done: {} }) });
  const { h, todo } = await todoHarness(t, () => [todoPaused()], { storage });
  assert.equal(todo().count, 1);
  h.face.handle('todo-start');
  await settle();
  assert.equal(todo().open, true);
  h.face.setState({ status: 'signed-out', generation: 2 });
  await settle(20);
  assert.equal(h.view.last().room?.todo ?? null, null);
});

test('한 번에 처리: when the office cannot be read for a moment, its items leave the line without counting as finished', async t => {
  let answer = null;
  const office = officeFake(() => answer || todoBoard([todoPaused(), todoChoose()]));
  const h = harness(t, { options: { office: office.api } });
  await settle();
  h.face.setState(signedIn());
  await settle(20);
  const todo = () => h.view.last().room?.todo;
  h.face.handle('todo-start');
  await settle();
  const flash0 = todo().flash;
  assert.equal(todo().card.key, 'task:q3:paused');
  answer = { ok: false, code: 'STORAGE' };
  office.emit();
  await settle(20);
  // 못 불러온 방이 있으면 「다 끝냈습니다」라고 하지 않고 다시 불러오게 한다(워크스페이스 13절 같은 말 규칙)
  assert.deepEqual(pickOf(todo().card, ['key', 'end', 'say', 'then']), { key: 'end:failed', end: true, say: '사무실 일을 불러오지 못했습니다.', then: '다시 불러오면 남은 일을 이어서 봅니다.' });
  assert.deepEqual(todo().card.acts.map(a => [a.id, a.primary]), [['reload', true]]);
  assert.equal(todo().flash, flash0, '읽지 못해 빠진 일은 끝낸 것이 아니다');
  answer = null;
  h.face.handle('todo-act', 'reload');
  assert.equal(todo().card.key, 'end:checking', '다시 읽는 동안은 앞 실패 대신 확인 중이다(카본 E2)');
  await settle(20);
  assert.equal(todo().card.key, 'task:q3:paused', '다시 불러오면 그 일이 다시 선다');
});

test('한 번에 처리: when the office refuses a task action, the card stays and says so, and the office is read again (Fable F3)', async t => {
  const tasks = [todoPaused()];
  const office = todoOffice(() => tasks);
  office.api.taskAction = async (id, kind) => { office.calls.push('task:' + id + ':' + kind); return { ok: false, code: 'BUSY' }; };
  const h = harness(t, { options: { office: office.api } });
  await settle();
  h.face.setState(signedIn());
  await settle(20);
  const todo = () => h.view.last().room?.todo;
  h.face.handle('todo-start');
  await settle();
  assert.equal(todo().card.key, 'task:q3:paused');
  const reads = office.calls.filter(c => c === 'snapshot').length;
  h.face.handle('todo-act', 'resume');
  await settle(24);
  assert.ok(office.calls.includes('task:q3:resume'), JSON.stringify(office.calls));
  assert.equal(todo().card.key, 'task:q3:paused', '거절된 일은 끝낸 것이 아니다');
  assert.equal(todo().card.note, '여기서 끝내지 못했습니다. 그 방에서 확인해 주세요.');
  assert.ok(office.calls.filter(c => c === 'snapshot').length > reads, '거절돼도 사무실을 다시 읽는다');
});

test('한 번에 처리: a one-click item keeps the backup read going while the one-click room is closed, faster while its card is open (Fable F1)', async t => {
  const ticks = [];
  let snap = { ok: true, available: true, view: 'no-engine', feed: { state: 'ready' } };
  const started = [];
  const solioBackup = { snapshot: async () => snap, start: async arg => { started.push(arg); return { ok: true }; }, open: async () => ({ ok: true }), onChanged: () => () => {} };
  const office = todoOffice(() => []);
  const h = harness(t, { options: { office: office.api, solioBackup }, env: { setInterval: (fn, ms) => { ticks.push(ms); return ticks.length; }, clearInterval: () => {} } });
  await settle();
  h.face.setState(signedIn());
  await settle(20);
  h.face.handle('subnav', 'todo'); // 2축: 일감 확인은 사무실의 첫 하위 탭이다
  await settle();
  const todo = () => h.view.last().room?.todo;
  assert.equal(todo().count, 1);
  // 12-02부터 카드가 첫 화면이다. 카드가 서 있기만 하면 천천히 읽고, 그 카드의 단추를 눌러 그 화면의 끝을 기다릴 때만 2초마다 읽는다
  assert.equal(todo().card.key, 'backup:시작 전');
  assert.equal(ticks.at(-1), 15000, '원클릭 방을 열지 않아도 백업 일이 줄에 있으면 천천히 다시 읽는다');
  h.face.handle('todo-skip');
  await settle();
  assert.equal(todo().card.say, '건너뛴 일 1개만 남았습니다.', '건너뛴 일이 남았으면 다 끝냈다고 하지 않는다(카본 E1)');
  assert.equal(ticks.at(-1), 15000, '건너뛰어 끝 카드가 서면 다시 천천히 읽는다(Fable FA1)');
  h.face.handle('todo-act', 'again');
  await settle();
  assert.equal(todo().card.key, 'backup:시작 전');
  assert.equal(ticks.at(-1), 15000);
  h.face.handle('todo-act', todo().card.acts[0].id);
  await settle(20);
  assert.deepEqual(started, ['protect']);
  assert.equal(ticks.at(-1), 2000, '단추를 누른 뒤에는 2초마다 읽어 엔진 창에서 끝낸 것을 바로 안다');
  snap = { ok: true, available: true, view: 'status', status: { state: 'safe', folders: 3 } };
  h.face.handle('todo-act', 'reload');
  await settle(20);
  assert.equal(todo().card.say, '오늘 손이 갈 일은 다 끝냈습니다.', '엔진 창에서 보호가 켜지면 그 일이 줄에서 빠진다');
  assert.deepEqual(todo().done.filter(d => d.key.startsWith('fin:')).map(d => [d.where, d.say]), [['원클릭', '업무 폴더 보호를 시작했습니다.']], '끝낸 일 목록에 그 한 줄이 남는다');
});

test('한 번에 처리: pressing 터미널 열기 twice while the first call runs opens the terminal once (Fable FA2)', async t => {
  const tasks = [todoTask({ id: 'q2', provider: 'claude', status: 'terminal', canOpenTerminal: true, prompt: '랜딩 페이지 고치기' })];
  const office = todoOffice(() => tasks);
  let release = null;
  office.api.taskAction = (id, kind) => { office.calls.push('task:' + id + ':' + kind); return new Promise(res => { release = () => res({ ok: true }); }); };
  const h = harness(t, { options: { office: office.api } });
  await settle();
  h.face.setState(signedIn());
  await settle(20);
  const todo = () => h.view.last().room?.todo;
  h.face.handle('todo-start');
  await settle();
  assert.equal(todo().card.key, 'task:q2:terminal');
  h.face.handle('todo-act', 'terminal');
  h.face.handle('todo-act', 'terminal');
  await settle();
  assert.deepEqual(office.calls.filter(c => c.startsWith('task:')), ['task:q2:terminal']);
  release();
  await settle(20);
  h.face.handle('todo-act', 'terminal');
  await settle();
  assert.equal(office.calls.filter(c => c.startsWith('task:')).length, 2, '첫 부름이 끝나면 다시 열 수 있다');
  release();
  await settle(20);
});

/* ── 업무 백업 한 몸(11-26, experiences/solo-backup-rust/SOLIO_ONE_CLIENT.md 2.2 · 2.5): 방 안 엔진 화면 자리와 synk-solio 낱말 ── */
function backupBridge(snapOf) {
  const calls = [];
  let changed = null;
  const api = {
    snapshot: async () => snapOf(),
    open: async topic => { calls.push(['open', topic]); return { ok: true, view: true }; },
    place: async p => { calls.push(['place', p]); return { ok: true }; },
    closeView: async () => { calls.push(['close']); return { ok: true }; },
    update: async () => { calls.push(['update']); return { ok: true }; },
    openWindow: async () => { calls.push(['window']); return { ok: true }; },
    start: async () => ({ ok: true }), dismiss: async () => ({ ok: true }), oneClick: async () => ({ ok: true }),
    onChanged: cb => { changed = cb; return () => {}; },
  };
  return { api, calls, changed: v => changed?.(v) };
}
const SAFE = { ok: true, available: true, view: 'status', status: { state: 'safe', folders: 3, writer: true }, engine: { installed: true, version: '0.8.0', host: true }, install: { phase: 'idle' }, feed: {} };

/* 솔리오 「피드백 · 문의」의 입구(솔리오_피드백문의_20261202). 창의 안쪽은 solio-feedback.test.mjs가 본다 */
function talkHarness(t, { opens = () => true, options = {} } = {}) {
  const b = backupBridge(() => ({ ...SAFE, room: { open: true, topic: 'start', host: 'ready', code: null, ui: 'ok', ready: true } }));
  const h = harness(t, { storage: memoryStorage({ [ORB_RETURNING_KEY]: '1' }), options: { solioBackup: b.api, solioFeedback: { snapshot: async () => ({ ok: true }) }, ...options } });
  const talk = { open: 0, closed: 0 };
  h.view.backupDoorTop = () => 112;
  h.view.openFeedback = () => { const ok = opens(); if (ok) talk.open += 1; return ok; };
  h.view.closeFeedback = () => { talk.closed += 1; h.face.handle('feedback-closed'); };
  const foot = () => h.view.last().fan.foot.map(f => f.action);
  const enter = async () => { h.face.handle('open-switch'); await settle(); h.face.handle('foot', 'feedback'); await settle(); };
  return { ...h, b, talk, foot, enter, placed: () => b.calls.filter(c => c[0] === 'place').at(-1)?.[1] };
}

test('피드백 · 문의: the row stands in the SOLIO list for a member only, and not where the app has no such way', async t => {
  const h = talkHarness(t);
  await settle();
  h.face.handle('foot', 'feedback'); await settle();
  assert.equal(h.talk.open, 0, 'a guest cannot open it');
  h.face.setState(signedIn()); await settle(20);
  h.face.handle('open-switch'); await settle();
  assert.deepEqual(h.foot(), ['account', 'settings', 'feedback', 'logout']);
  assert.equal(h.view.last().fan.foot.find(f => f.action === 'feedback').label, '피드백 · 문의');
  const none = harness(t, { storage: memoryStorage({ [ORB_RETURNING_KEY]: '1' }) });
  await settle();
  none.face.setState(signedIn()); await settle(20);
  none.face.handle('open-switch'); await settle();
  assert.ok(!none.view.last().fan.foot.some(f => f.action === 'feedback'));
});

test('피드백 · 문의: opening it closes the list and 알림함 first, keeps the room, and takes the engine screen down until it closes', async t => {
  const h = talkHarness(t);
  await settle();
  h.face.setState(signedIn()); await settle(20);
  h.face.handle('prog', 'backup'); await settle(20);
  assert.deepEqual(h.placed(), { shown: true, top: 112 }, 'the engine screen is up in the one-click room');
  assert.equal(h.face.handle('inbox', 'toggle'), true); await settle();
  assert.equal(h.view.last().room.inbox.open, true);
  await h.enter();
  const s = h.view.last();
  assert.equal(h.talk.open, 1);
  assert.equal(s.fan.open, false, 'the list is closed');
  assert.equal(s.room.inbox.open, false, '알림함 is closed');
  assert.equal(s.room.prog, 'backup', 'the room behind stays');
  assert.equal(h.placed().shown, false, 'no native screen covers the window');
  h.face.handle('inbox', 'toggle'); await settle();
  assert.equal(h.view.last().room.inbox.open, false, '알림함 does not open under the window');
  h.face.handle('foot', 'feedback'); await settle();
  assert.equal(h.talk.open, 1, 'one window only');
  h.face.handle('feedback-closed'); await settle();
  assert.deepEqual(h.placed(), { shown: true, top: 112 }, 'the engine screen comes back');
  assert.equal(h.face.handle('inbox', 'toggle'), true); await settle();
  assert.equal(h.view.last().room.inbox.open, true, '알림함 opens again');
});

test('피드백 · 문의: it closes when the person signs out, changes account or goes to another space, and a window that did not open leaves nothing behind', async t => {
  const h = talkHarness(t);
  await settle();
  h.face.setState(signedIn()); await settle(20);
  await h.enter();
  assert.equal(h.talk.open, 1);
  h.face.setState({ status: 'restoring', generation: 1 }); await settle();
  assert.equal(h.talk.closed, 0, 'a token refresh of the same account leaves it open');
  h.face.setState({ status: 'signed-out', generation: 2 }); await settle(20);
  assert.equal(h.talk.closed, 1);
  const other = talkHarness(t);
  await settle();
  other.face.setState(signedIn()); await settle(20);
  await other.enter();
  other.face.setState(signedIn('20000000-0000-4000-8000-000000000077', 2)); await settle(20);
  assert.equal(other.talk.closed, 1, 'another account closes it');
  const away = (await enteredWithPulse(t, { solioFeedback: { snapshot: async () => ({ ok: true }) } })).h;
  let shut = 0;
  away.view.openFeedback = () => true;
  away.view.closeFeedback = () => { shut += 1; away.face.handle('feedback-closed'); };
  away.face.handle('open-switch'); await settle(); away.face.handle('foot', 'feedback'); await settle();
  away.face.handle('go', 'pulse'); await settle(20);
  assert.equal(away.view.last().space, 'pulse');
  assert.equal(shut, 1, 'another space closes it');
  const g = talkHarness(t, { opens: () => false });
  await settle();
  g.face.setState(signedIn()); await settle(20);
  g.face.handle('prog', 'backup'); await settle(20);
  await g.enter();
  assert.deepEqual(g.placed(), { shown: true, top: 112 });
});

test('한 몸: 「보호 시작」 on the card answers ok at once and the room screen opens later — the card folds and the room follows (Fable workbackup-solio-one-ui-20261127 F1)', async t => {
  let room = null;
  const SETUP = { ...SAFE, view: 'needs-setup', status: null };
  const b = backupBridge(() => ({ ...SETUP, room }));
  const started = [];
  b.api.start = async mode => { started.push(mode); return { ok: true }; };
  const h = harness(t, { storage: memoryStorage({ [ORB_RETURNING_KEY]: '1' }), options: { solioBackup: b.api } });
  h.view.backupDoorTop = () => 112;
  await settle();
  h.face.setState(signedIn());
  await settle(20);
  const todo = () => h.view.last().room?.todo;
  assert.equal(h.face.handle('todo-start'), true);
  await settle();
  assert.equal(todo().card?.key, 'backup:시작 전');
  const primary = todo().card.acts.find(a => a.label === '보호 시작');
  h.face.handle('todo-act', primary.id);
  await settle(20);
  assert.deepEqual(started, ['protect']);
  assert.equal(todo().open, true, 'the answer alone does not move the person');
  // 본체가 방 안에 첫 시작 화면을 열었다
  room = { open: true, topic: 'start', host: 'ready', code: null, ui: 'ok', ready: true };
  b.changed({ type: 'changed' });
  await settle(20);
  assert.equal(todo().open, false, 'the card folded');
  assert.equal(h.view.last().room.prog, 'backup', 'in the one-click room');
  assert.deepEqual(b.calls.filter(c => c[0] === 'place').at(-1), ['place', { shown: true, top: 112 }], 'the screen shows under the path');
  // 다른 방에 있다가 열려 있던 화면의 다음 답에는 끌려가지 않는다
  h.face.handle('prog', 'subs');
  await settle();
  b.changed({ type: 'changed' });
  await settle(20);
  assert.equal(h.view.last().room.prog, 'subs');
});

test('한 몸: 「보호 시작」 on the card follows a room screen that was already open, and one that opens after an install from the card (Fable workbackup-solio-one-ui-20261127-r2 FA1)', async t => {
  // 가: 첫 시작 화면을 연 채 다른 방으로 간 PC — 방은 처음부터 열려 있어 바뀜이 없다
  const open = { open: true, topic: 'start', host: 'ready', code: null, ui: 'ok', ready: true };
  const SETUP = { ...SAFE, view: 'needs-setup', status: null };
  const b = backupBridge(() => ({ ...SETUP, room: open }));
  const started = [];
  b.api.start = async mode => { started.push(mode); return { ok: true }; };
  const h = harness(t, { storage: memoryStorage({ [ORB_RETURNING_KEY]: '1' }), options: { solioBackup: b.api } });
  h.view.backupDoorTop = () => 112;
  await settle();
  h.face.setState(signedIn());
  await settle(20);
  const todo = () => h.view.last().room?.todo;
  assert.equal(h.view.last().room.prog, 'oneclick', 'the open screen alone does not move the person');
  assert.equal(h.face.handle('todo-start'), true);
  await settle();
  h.face.handle('todo-act', todo().card.acts.find(a => a.label === '보호 시작').id);
  await settle(20);
  b.changed({ type: 'changed' });
  await settle(20);
  assert.deepEqual(started, ['protect']);
  assert.equal(todo().open, false, 'the card folded');
  assert.equal(h.view.last().room.prog, 'backup');
  assert.deepEqual(b.calls.filter(c => c[0] === 'place').at(-1), ['place', { shown: true, top: 112 }]);

  // 나: 백업 부품이 없는 PC — 카드에서 설치를 시작하면 설치 동안 카드는 끝 카드와 관리자 카드를 오가고, 설치가 끝나 첫 시작 화면이 열린다
  let snap = { ok: true, available: true, view: 'no-engine', status: null, engine: { installed: false }, install: { phase: 'idle' }, feed: {} };
  const c = backupBridge(() => snap);
  const begun = [];
  c.api.start = async mode => { begun.push(mode); return { ok: true }; };
  const g = harness(t, { storage: memoryStorage({ [ORB_RETURNING_KEY]: '1' }), options: { solioBackup: c.api } });
  g.view.backupDoorTop = () => 112;
  await settle();
  g.face.setState(signedIn());
  await settle(20);
  const card = () => g.view.last().room?.todo;
  assert.equal(g.face.handle('todo-start'), true);
  await settle();
  g.face.handle('todo-act', card().card.acts[0].id);
  await settle(20);
  for (const phase of ['downloading', 'admin', 'installing']) { snap = { ...snap, install: { phase } }; c.changed({ type: 'changed' }); await settle(20); }
  assert.equal(g.view.last().room.prog, 'subs', 'nothing to follow while installing');
  snap = { ...SAFE, view: 'needs-setup', status: null, room: { open: true, topic: 'start', host: 'ready', code: null, ui: 'ok', ready: true } };
  c.changed({ type: 'changed' });
  await settle(20);
  assert.equal(begun.length, 1);
  assert.equal(card().open, false, 'the card folded even from the end card');
  assert.equal(g.view.last().room.prog, 'backup');
  assert.deepEqual(c.calls.filter(x => x[0] === 'place').at(-1), ['place', { shown: true, top: 112 }]);
});

test('한 몸: without a press on the card, a room screen that opens does not pull the person out of another room; a failed install drops the press (Fable workbackup-solio-one-ui-20261127-r2 FA3)', async t => {
  let room = null, snap = { ...SAFE, view: 'needs-setup', status: null };
  const b = backupBridge(() => ({ ...snap, room }));
  b.api.start = async () => ({ ok: true });
  const h = harness(t, { storage: memoryStorage({ [ORB_RETURNING_KEY]: '1' }), options: { solioBackup: b.api } });
  h.view.backupDoorTop = () => 112;
  await settle();
  h.face.setState(signedIn());
  await settle(20);
  // 누르지 않았다: 다른 방에 있는 동안 방 안 화면이 열려도 그대로
  room = { open: true, topic: 'start', host: 'ready', code: null, ui: 'ok', ready: true };
  b.changed({ type: 'changed' });
  await settle(20);
  assert.equal(h.view.last().room.prog, 'oneclick');
  // 카드에서 눌렀지만 설치가 실패로 끝났다: 그 뒤에 열린 화면으로 끌고 가지 않는다
  room = null;
  snap = { ok: true, available: true, view: 'no-engine', status: null, engine: { installed: false }, install: { phase: 'idle' }, feed: {} };
  b.changed({ type: 'changed' });
  await settle(20);
  const todo = () => h.view.last().room?.todo;
  assert.equal(h.face.handle('todo-start'), true);
  await settle();
  h.face.handle('todo-act', todo().card.acts[0].id);
  await settle(20);
  snap = { ...snap, install: { phase: 'error', code: 'DECLINED' } };
  b.changed({ type: 'changed' });
  await settle(20);
  h.face.handle('room-go', 'subs');
  await settle();
  snap = { ...SAFE, view: 'needs-setup', status: null };
  room = { open: true, topic: 'start', host: 'ready', code: null, ui: 'ok', ready: true };
  b.changed({ type: 'changed' });
  await settle(20);
  assert.equal(h.view.last().room.prog, 'subs', 'the press ended with the failed install');
});

test('한 몸: 「다시 받기」 on the failed-install card still follows, though a read before the start answers shows the last failure (Fable workbackup-solio-one-ui-20261127-r3 FA1)', async t => {
  let snap = { ok: true, available: true, view: 'no-engine', status: null, engine: { installed: false }, install: { phase: 'error', code: 'DECLINED' }, feed: {} };
  const b = backupBridge(() => snap);
  let answer;
  const begun = [];
  b.api.start = mode => { begun.push(mode); return new Promise(resolve => { answer = resolve; }); };
  const h = harness(t, { storage: memoryStorage({ [ORB_RETURNING_KEY]: '1' }), options: { solioBackup: b.api } });
  h.view.backupDoorTop = () => 112;
  await settle();
  h.face.setState(signedIn());
  await settle(20);
  const todo = () => h.view.last().room?.todo;
  assert.equal(h.face.handle('todo-start'), true);
  await settle();
  const again = todo().card.acts.find(a => a.label === '다시 받기');
  assert.ok(again, 'the failed-install card offers 「다시 받기」');
  h.face.handle('todo-act', again.id);
  await settle(20);
  assert.equal(begun.length, 1);
  // 본체가 엔진을 확인하는 동안(답 전) 읽기가 한 번 낀다. 그 답에는 앞 실패가 그대로 있다
  b.changed({ type: 'changed' });
  await settle(20);
  answer({ ok: true });
  await settle(20);
  for (const phase of ['downloading', 'admin', 'installing']) { snap = { ...snap, install: { phase } }; b.changed({ type: 'changed' }); await settle(20); }
  snap = { ...SAFE, view: 'needs-setup', status: null, room: { open: true, topic: 'start', host: 'ready', code: null, ui: 'ok', ready: true } };
  b.changed({ type: 'changed' });
  await settle(20);
  assert.equal(h.view.last().room.prog, 'backup', 'the press still follows into the room');
  assert.deepEqual(b.calls.filter(c => c[0] === 'place').at(-1), ['place', { shown: true, top: 112 }]);
});

test('한 몸: a second word 31 minutes after the first puts the signed-out line back (Fable workbackup-solio-one-ui-20261127 F6)', async t => {
  let clock = Date.parse('2026-11-27T01:00:00Z'), act = null;
  const out = backupBridge(() => SAFE);
  const g = harness(t, { initial: { status: 'signed-out' }, env: { now: () => clock }, options: { solioBackup: out.api, onDesktopAction: cb => { act = cb; return () => {}; } } });
  await settle();
  act({ type: 'open-backup', topic: 'restore' });
  await settle();
  assert.equal(g.view.last().bakAlone, true);
  clock += 31 * 60000;
  act({ type: 'open-backup', topic: 'restore' });
  await settle();
  assert.equal(g.view.last().bakAlone, true, 'the second word stands the line again');
});

test('한 몸: while a word waits and the backup read keeps failing, reads come at most once a second (Fable workbackup-solio-one-ui-20261127 P3)', async t => {
  let reads = 0, action = null;
  const b = backupBridge(() => { reads++; throw Error('not now'); });
  const h = harness(t, { storage: memoryStorage({ [ORB_RETURNING_KEY]: '1' }), options: { solioBackup: b.api, onDesktopAction: cb => { action = cb; return () => {}; } } });
  await settle();
  h.face.setState(signedIn());
  await settle(20);
  const before = reads;
  action({ type: 'open-backup', topic: 'restore' });
  await new Promise(resolve => setTimeout(resolve, 300));
  await settle(10);
  assert.ok(reads - before <= 2, `reads in 300 ms: ${reads - before}`);
});

test('한 몸: the three quiet buttons open the room screen; the path stands under the band and the view is placed below it', async t => {
  let room = null;
  const b = backupBridge(() => ({ ...SAFE, room }));
  const h = harness(t, { storage: memoryStorage({ [ORB_RETURNING_KEY]: '1' }), options: { solioBackup: b.api } });
  h.view.backupDoorTop = () => 112;
  await settle();
  h.face.setState(signedIn());
  await settle(20);
  assert.equal(h.face.handle('prog', 'backup'), true);
  await settle();
  const scene = () => h.view.last().room?.backup;
  assert.deepEqual(scene().acts.map(a => [a.label, a.arg]), [['파일 되살리기', 'restore'], ['새 PC로 옮겨 오기', 'move'], ['설정', 'settings']]);
  h.face.handle('backup-open', 'restore');
  await settle();
  assert.deepEqual(b.calls.find(c => c[0] === 'open'), ['open', 'restore']);
  room = { open: true, topic: 'restore', host: 'ready', code: null, ui: 'ok', ready: true };
  b.changed({ type: 'changed' });
  await settle(20);
  assert.deepEqual(scene().door, { name: '파일 되살리기', ready: true });
  assert.deepEqual(b.calls.filter(c => c[0] === 'place').at(-1), ['place', { shown: true, top: 112 }], 'the view goes under the path');
  h.face.handle('backup-view-close');
  await settle();
  assert.ok(b.calls.some(c => c[0] === 'close'));
  room = null;
  b.changed({ type: 'changed' });
  await settle(20);
  assert.equal(scene().door, undefined, 'back on the one-click board');
  // 다른 방으로 가면 자리를 내린다(호스트는 본체의 5분 시계)
  h.face.handle('prog', 'subs');
  await settle();
  assert.equal(b.calls.filter(c => c[0] === 'place').at(-1)[1].shown, false);
});

test('한 몸: a synk-solio word opens the room screen once the room is known; a signed-out window shows 「백업 창 따로 열기」 on the sign-in scene', async t => {
  let action = null;
  const b = backupBridge(() => SAFE);
  const h = harness(t, { storage: memoryStorage({ [ORB_RETURNING_KEY]: '1' }), options: { solioBackup: b.api, onDesktopAction: cb => { action = cb; return () => {}; } } });
  await settle();
  action({ type: 'open-backup', topic: 'move' });
  h.face.setState(signedIn());
  await settle(30);
  assert.deepEqual(b.calls.filter(c => c[0] === 'open'), [['open', 'move']], 'opened after entering, with the word');
  assert.equal(h.view.last().room.prog, 'backup');
  // 로그아웃: 로그인 화면 위의 한 줄, 누르면 본체가 비상 창을 연다
  const out = backupBridge(() => SAFE);
  let act2 = null;
  const g = harness(t, { initial: { status: 'signed-out' }, options: { solioBackup: out.api, onDesktopAction: cb => { act2 = cb; return () => {}; } } });
  await settle();
  act2({ type: 'open-backup', topic: 'restore' });
  await settle();
  assert.equal(g.view.last().bakAlone, true);
  assert.equal(g.face.handle('backup-alone'), true);
  await settle();
  assert.deepEqual(out.calls.filter(c => c[0] === 'window'), [['window']]);
  assert.equal(g.view.last().bakAlone, false, 'gone once the window opened');
});

test('한 몸: the alone line stays with its account and its scene — not carried to another account or from the sign-in scene into the app (카본 A2)', async t => {
  let action = null, snap = { ok: true, available: false };
  const b = backupBridge(() => snap);
  const h = harness(t, { storage: memoryStorage({ [ORB_RETURNING_KEY]: '1' }), options: { solioBackup: b.api, onDesktopAction: cb => { action = cb; return () => {}; } } });
  await settle();
  h.face.setState(signedIn('acct-none'));
  await settle(20);
  action({ type: 'open-backup', topic: 'restore' });
  await settle(20);
  assert.equal(h.view.last().bakAlone, true, 'the account without the room');
  h.face.setState({ status: 'signed-out' });
  await settle(20);
  assert.equal(h.view.last().bakAlone, false, 'not on the sign-in scene: no new word came');
  snap = SAFE;
  h.face.setState(signedIn('acct-room', 2));
  await settle(30);
  assert.equal(h.view.last().bakAlone, false, 'the next account has the room');
  assert.deepEqual(b.calls.filter(c => c[0] === 'open'), []);
  // 로그아웃 화면의 줄은 들어온 계정의 앱 화면에 「이 계정에서는 … 열 수 없습니다」로 넘어가지 않는다
  let act2 = null;
  const room = backupBridge(() => SAFE);
  const g = harness(t, { initial: { status: 'signed-out' }, options: { solioBackup: room.api, onDesktopAction: cb => { act2 = cb; return () => {}; } } });
  await settle();
  act2({ type: 'open-backup', topic: 'restore' });
  await settle();
  assert.equal(g.view.last().bakAlone, true);
  g.face.setState(signedIn());
  for (let i = 0; i < 40; i++) { await settle(5); assert.equal(g.view.last().bakAlone, false, `while entering (${i})`); }
  assert.deepEqual(room.calls.filter(c => c[0] === 'open'), [['open', 'restore']], 'the word still opens the room');
});

test('한 몸: an account without the room gets the alone line; the update word opens settings → 업데이트 (2026-12-07 통합)', async t => {
  let action = null;
  const none = backupBridge(() => ({ ok: true, available: false }));
  const h = harness(t, { storage: memoryStorage({ [ORB_RETURNING_KEY]: '1' }), options: { solioBackup: none.api, onDesktopAction: cb => { action = cb; return () => {}; } } });
  await settle();
  h.face.setState(signedIn());
  await settle(20);
  action({ type: 'open-backup', topic: 'restore' });
  await settle(20);
  assert.equal(h.view.last().bakAlone, true);
  assert.deepEqual(none.calls.filter(c => c[0] === 'open'), []);
  let act2 = null;
  const up = backupBridge(() => ({ ...SAFE, update: { available: '0.8.1', current: '0.8.0', phase: 'idle', code: null } }));
  const g = harness(t, { storage: memoryStorage({ [ORB_RETURNING_KEY]: '1' }), options: { solioBackup: up.api, onDesktopAction: cb => { act2 = cb; return () => {}; } } });
  await settle();
  g.face.setState(signedIn());
  await settle(20);
  act2({ type: 'open-backup', topic: 'update' });
  await settle(20);
  // 할 일 카드 대신 설정 → 업데이트 줄을 펼쳐 연다. PC 앱과 자동 백업을 한곳에서 올린다
  const s2 = g.view.last();
  assert.equal(s2.aside, 'settings');
  assert.equal(s2.rooms.settings.opening?.key, 'update', 'the update row is opened');
  assert.notEqual(s2.room?.todo?.card?.key, 'backup:update', 'no separate backup update card');
  const row = s2.rooms.settings.rows.find(r => r.key === 'update');
  const btns = row.more.filter(x => x[0] === 'acts').flatMap(x => x[1]);
  assert.deepEqual(btns.filter(a => a[1] === 'update-all').map(a => a[0]), ['지금 업데이트']);
  assert.ok(!btns.some(a => a[1] === 'backup-engine-update'));
  g.face.handle('room', { room: 'settings', key: 'update', act: 'update-all' });
  await settle(20);
  assert.deepEqual(up.calls.filter(c => c[0] === 'update'), [['update']]);
});

/* ── 새 방의 일감 잇기(12-03): 사무실 기능 줄(오픈소스 조사관)에서 사람 손이 남은 일이 「한 번에 처리」에 선다 ── */
const ossTodoSnap = (extra = {}) => ({ ok: true, feature: 'oss', departmentId: 'ddev', progress: null, list: { about: { work: '반찬 가게', make: '', tools: '' }, hidden: [] },
  read: { id: 'r-oss1', at: TODO_NOW - 3600e3, fit: [{ id: 'gh:a/one', plan: 'ok' }, { id: 'gh:b/two', plan: 'ok' }] }, unseen: true, last: null, ...extra });
async function ossTodoHarness(t, { board = () => todoBoard([]), snap = () => ossTodoSnap() } = {}) {
  const office = officeFake(board);
  const asked = [];
  office.api.featureSnapshot = async (feature, id) => { asked.push(feature + '/' + id); return feature === 'oss' ? snap(id) : { ok: false, code: 'VALUE' }; };
  office.api.featureAction = async () => ({ ok: true });
  const h = harness(t, { options: { office: office.api } });
  await settle();
  h.face.setState(signedIn());
  await settle(30);
  h.face.handle('subnav', 'todo');
  await settle();
  return { h, office, asked, todo: () => h.view.last().room?.todo };
}

test('한 번에 처리: 오픈소스 조사관이 고른 것이 카드로 서고, 「오픈소스에서 보기」는 사무실 안의 조사관 화면을 연다(12-03 새 방의 일감 잇기)', async t => {
  const { h, asked, todo } = await ossTodoHarness(t);
  assert.deepEqual(asked, ['oss/ddev'], '기능 줄이 서는 부서(개발부)의 오픈소스 판만 읽는다');
  const c = todo().card;
  assert.deepEqual(pickOf(c, ['key', 'where']), { key: 'oss:ddev:read:r-oss1', where: '오픈소스' });
  assert.match(c.say, /계획 맡기기를 기다립니다/);
  assert.deepEqual(c.acts.map(a => [a.id, a.primary]), [['open', true], ['done', false]]);
  h.face.handle('todo-act', 'open');
  await settle(30);
  const s = h.view.last();
  assert.deepEqual([s.room.prog, s.room.todo.open, s.room.office.feature?.kind, s.room.office.feature?.departmentId], ['office', false, 'oss', 'ddev'], '사무실이 열리고 그 부서의 조사관 화면이 선다');
});

test('한 번에 처리: 「봤어요」로 넘긴 조사관 카드는 다시 서지 않고, 다 읽은 뒤 사라진 카드는 끝낸 일로 센다', async t => {
  let snap = ossTodoSnap({ last: { id: 'l1', status: 'failed', reason: 'TIMEOUT', at: TODO_NOW - 600e3 } });
  const { h, office, todo } = await ossTodoHarness(t, { snap: () => snap });
  const both = ['oss:ddev:fail:l1', 'oss:ddev:read:r-oss1'];
  const first = todo().card.key;
  assert.ok(both.includes(first), first);
  assert.deepEqual(todo().card.next.map(n => n.key), both.filter(k => k !== first), '멈춘 조사와 고른 것이 함께 줄에 선다');
  h.face.handle('todo-act', 'done');
  await settle(10);
  assert.equal(todo().card.key, both.find(k => k !== first), '봤어요를 누른 카드는 줄에서 빠지고 다음 카드가 선다');
  const flash = todo().flash;
  // 조사관 화면에서 결과를 보고 오면 본체가 unseen을 지운다. 다음 사무실 판에서 기능 판을 다시 읽어 카드가 빠지고, 끝낸 일로 센다
  snap = ossTodoSnap({ unseen: false, last: null });
  office.emit();
  await settle(30);
  assert.equal(todo().card?.end, true, JSON.stringify(todo().card));
  assert.equal(todo().flash, flash + 1, '다 읽은 판에서 빠졌으니 끝낸 일이다');
});

test('한 번에 처리: 일 맡기기가 없는 판(손님 판)은 기능 판을 읽지 않고, 다시 읽다 실패한 기능 판은 앞 카드를 그대로 둔다(Fable F1)', async t => {
  const plain = await ossTodoHarness(t, { board: () => officeBoard({ asked: false }) });
  assert.deepEqual(plain.asked, [], '일 맡기기가 꺼진 판은 기능 판을 읽지 않는다');
  let fail = false;
  const { office, todo } = await ossTodoHarness(t, { snap: () => (fail ? { ok: false, code: 'BUSY' } : ossTodoSnap()) });
  assert.equal(todo().card.key, 'oss:ddev:read:r-oss1');
  const flash = todo().flash;
  fail = true;
  office.emit();
  await settle(30);
  assert.equal(todo().card.key, 'oss:ddev:read:r-oss1', '앞에 읽은 판의 카드가 남는다');
  assert.equal(todo().flash, flash, '못 읽은 것은 끝낸 일이 아니다');
});

test('한 번에 처리: 기능 판을 처음 읽는 동안과 못 읽었을 때 끝 카드는 「다 끝냈습니다」라고 하지 않는다(Fable F1)', async t => {
  let answer = null;
  const pending = [];
  const office = officeFake(() => todoBoard([]));
  office.api.featureSnapshot = () => new Promise(resolve => pending.push(resolve));
  const h = harness(t, { options: { office: office.api } });
  await settle();
  h.face.setState(signedIn());
  await settle(30);
  h.face.handle('subnav', 'todo'); // 2축: 일감 확인은 사무실의 첫 하위 탭이다
  await settle();
  const todo = () => h.view.last().room?.todo;
  assert.deepEqual(pickOf(todo().card, ['key', 'say']), { key: 'end:checking', say: '남은 일을 확인하고 있습니다.' }, '기능 판이 오기 전에는 확인 중이다');
  answer = { ok: false, code: 'BUSY' };
  pending.splice(0).forEach(r => r(answer));
  await settle(30);
  assert.deepEqual(pickOf(todo().card, ['key', 'say']), { key: 'end:failed', say: '사무실 일을 불러오지 못했습니다.' });
  assert.deepEqual(todo().card.acts.map(a => a.id), ['reload']);
  assert.equal(h.face.handle('inbox', 'toggle'), true); await settle();
  const ib = h.view.last().room.inbox, said = [ib.say, ib.fail?.say].join(' ');
  assert.match(said, /사무실 소식을 불러오지 못했습니다/, '알림함도 못 읽은 것을 말한다');
  h.face.handle('inbox', 'toggle'); await settle();
  // 1분마다 도는 주기 읽기 동안은 못 읽음 그대로다. 단추가 떴다 사라지지 않는다(Fable r3 FA1)
  office.emit();
  await settle(30);
  assert.equal(pending.length > 0, true, '주기 읽기도 기능 판을 다시 읽는다');
  assert.equal(todo().card.key, 'end:failed', '주기 읽기 동안은 못 읽음 그대로다');
  pending.splice(0).forEach(r => r(answer));
  await settle(30);
  assert.equal(todo().card.key, 'end:failed');
  // 누른 뒤의 사무실 읽기가 답 없이 끝나도 표시가 남지 않는다. 다음 주기 읽기에서 단추가 그대로다(Fable r4 FA1)
  office.set(() => null);
  h.face.handle('todo-act', 'reload');
  await settle(30);
  office.set(() => todoBoard([]));
  office.emit();
  await settle(30);
  assert.equal(pending.length > 0, true);
  assert.equal(todo().card.key, 'end:failed', '답 없이 끝난 다시 불러오기 뒤의 주기 읽기도 못 읽음 그대로다');
  pending.splice(0).forEach(r => r(answer));
  await settle(30);
  // 「다시 불러오기」를 누르면 다시 읽는 동안 확인 중으로 바뀌고, 읽히면 카드가 선다(Fable FA1)
  h.face.handle('todo-act', 'reload');
  await settle(30);
  assert.equal(pending.length > 0, true, '기능 판을 다시 읽는다');
  assert.equal(todo().card.key, 'end:checking', '누른 뒤 다시 읽는 동안은 확인 중이다');
  pending.splice(0).forEach(r => r(ossTodoSnap()));
  await settle(30);
  assert.equal(todo().card.key, 'oss:ddev:read:r-oss1');
});

test('한 번에 처리: 사무실 판과 그 기능 판을 함께 못 읽으면 알림함은 「사무실」을 한 번만 말한다', async t => {
  const office = officeFake(() => ({ ok: false, code: 'BUSY' }));
  office.api.featureSnapshot = async () => ossTodoSnap();
  const h = harness(t, { options: { office: office.api } });
  await settle();
  h.face.setState(signedIn());
  await settle(30);
  assert.equal(h.face.handle('inbox', 'toggle'), true); await settle();
  const ib = h.view.last().room.inbox, said = [ib.say, ib.fail?.say].join(' ');
  assert.match(said, /사무실 소식을 불러오지 못했습니다/);
  assert.doesNotMatch(said, /사무실(, |과 )사무실/, '이름이 같은 자료는 한 번만 말한다');
});

test('한 번에 처리: 조사관 줄이 서던 부서가 없어져 빠진 카드는 끝낸 일로 세지 않는다(Fable F4)', async t => {
  let board = () => todoBoard([]);
  const { office, todo } = await ossTodoHarness(t, { board: () => board() });
  assert.equal(todo().card.key, 'oss:ddev:read:r-oss1');
  const flash = todo().flash;
  board = () => ({ ...todoBoard([]), departments: [{ id: 'ddev', name: '견적부', folder: OFFICE_SHOP }] });
  office.emit();
  await settle(30);
  assert.equal(todo().card?.end, true);
  assert.equal(todo().flash, flash, '부서 이름이 바뀌어 줄이 빠진 것은 손님이 끝낸 일이 아니다');
});

test('한 번에 처리: 조사관 부서가 둘일 때 한 부서만 없어져 빠진 카드도 끝낸 일로 세지 않는다(Fable FA2)', async t => {
  const two = [{ id: 'ddev', name: '개발부', folder: OFFICE_SHOP }, { id: 'ddev2', name: '개발2부', folder: OFFICE_SHOP }];
  let depts = two;
  const snap = id => ossTodoSnap({ departmentId: id, read: { id: 'r-' + id, at: TODO_NOW - 3600e3, fit: [{ id: 'gh:a/one', plan: 'ok' }, { id: 'gh:b/two', plan: 'ok' }] } });
  const { office, asked, todo } = await ossTodoHarness(t, { board: () => ({ ...todoBoard([]), departments: depts }), snap });
  assert.deepEqual([...new Set(asked)].sort(), ['oss/ddev', 'oss/ddev2']);
  const first = todo().card.key, gone = first.split(':')[1], left = gone === 'ddev' ? 'ddev2' : 'ddev';
  assert.equal(first, 'oss:' + gone + ':read:r-' + gone);
  const flash = todo().flash;
  depts = two.filter(d => d.id === left);
  office.emit();
  await settle(30);
  assert.equal(todo().card.key, 'oss:' + left + ':read:r-' + left, '남은 부서의 카드로 잇는다');
  assert.equal(todo().flash, flash, '부서가 없어져 빠진 카드는 손님이 끝낸 일이 아니다');
});

test('한 번에 처리: 사무실 판 읽기가 실패하면 조사관 카드를 그대로 두고 끝낸 일로 세지 않는다(카본 A1)', async t => {
  let board = () => todoBoard([]);
  const { office, todo } = await ossTodoHarness(t, { board: () => board() });
  assert.equal(todo().card.key, 'oss:ddev:read:r-oss1');
  const flash = todo().flash;
  board = () => ({ ok: false, code: 'BUSY' });
  office.emit();
  await settle(30);
  assert.equal(todo().card.key, 'oss:ddev:read:r-oss1', '앞에 읽은 기능 판의 카드가 남는다');
  assert.equal(todo().flash, flash, '사무실을 못 읽어 생긴 변화는 끝낸 일이 아니다');
  // 사무실 방이 이 계정에 없어지면(available:false) 카드는 빠지지만 끝낸 일로 세지 않는다
  board = () => ({ ok: true, available: false });
  office.emit();
  await settle(30);
  assert.notEqual(todo().card?.key, 'oss:ddev:read:r-oss1');
  assert.equal(todo().flash, flash);
});

/* 12-04 1차 검수 N2-P1-1: 첫 안내를 마치면 부탁한 작업 지침 내보내기 창이 이어서 열린다 */
function exportTourHarness(t, mark) {
  const prefs = { reportStyle: 'brief', permissionMode: 'confirm', tutorialCompletedAt: 1, featureTutorialsSeen: [] };
  const solioPrefs = { snapshot: async () => ({ ok: true, preferences: { ...prefs } }), update: async () => ({ ok: true }), completeTutorial: async () => ({ ok: true }),
    markFeatureSeen: mark || (async id => ({ ok: true, preferences: { ...prefs, featureTutorialsSeen: [id] } })), onChanged: () => () => {} };
  const h = harness(t, { options: { solioPrefs, solioExport: { preview: async () => ({ ok: true }) } } });
  return h;
}
test('N2-P1-1: finishing the export tour opens the export window; closing the tour does not', async t => {
  let opened = 0;
  const h = exportTourHarness(t);
  h.view.openExport = () => { opened += 1; };
  await settle();
  h.face.setState(signedIn()); await settle();
  h.face.handle('room-go', 'export'); await settle();
  assert.equal(h.view.last().featureTours?.export?.title, '작업 지침 내보내기');
  assert.equal(opened, 0);
  h.face.handle('feature-tour', { act: 'tour-close' }); await settle();
  assert.equal(h.view.last().featureTours, null);
  assert.equal(opened, 0, '취소하면 열지 않는다');
  h.face.handle('room-go', 'export'); await settle();
  h.face.handle('feature-tour', { act: 'tour-done', arg: 'export' }); await settle();
  assert.equal(opened, 1);
  assert.equal(h.view.last().featureTours, null);
});
test('N2-P1-1: an account switch while the export tour is being saved opens nothing for the next member', async t => {
  let opened = 0, give;
  const h = exportTourHarness(t, () => new Promise(r => { give = r; }));
  h.view.openExport = () => { opened += 1; };
  await settle();
  h.face.setState(signedIn()); await settle();
  h.face.handle('room-go', 'export'); await settle();
  h.face.handle('feature-tour', { act: 'tour-done', arg: 'export' }); await settle();
  h.face.setState(signedIn('60000000-0000-4000-8000-000000000006', 2)); await settle(40);
  give({ ok: true, preferences: { featureTutorialsSeen: ['export'] } }); await settle();
  assert.equal(opened, 0);
  assert.equal(h.view.last().featureTours ?? null, null);
});

/* 12-04 2차 검수 회귀 */
test('R2-N2-P1-1: a signed-in member sees the report style and feature tour rows in the settings room', async t => {
  const h = exportTourHarness(t);
  await settle();
  h.face.setState(signedIn()); await settle();
  h.face.handle('foot', 'settings'); await settle();
  const rows = h.view.last().rooms.settings.rows;
  assert.equal(rows.find(r => r.nm === '보고 스타일과 실행 권한')?.mid, '간략하게 보고, 실행 전 확인');
  assert.ok(rows.some(r => r.nm === '기능별 처음 안내'));
});
test('R2-N2-P1-2: opening export before the member prefs arrive still shows the first tour', async t => {
  for (const [seen, want] of [[[], 0], [['export'], 1]]) {
    let give, opened = 0;
    const snap = new Promise(r => { give = r; });
    const solioPrefs = { snapshot: () => snap, update: async () => ({ ok: true }), completeTutorial: async () => ({ ok: true }), markFeatureSeen: async id => ({ ok: true, preferences: { featureTutorialsSeen: [id] } }), onChanged: () => () => {} };
    const h = harness(t, { options: { solioPrefs, solioExport: { preview: async () => ({ ok: true }) } } });
    h.view.openExport = () => { opened += 1; };
    await settle();
    h.face.setState(signedIn()); await settle();
    h.face.handle('room-go', 'export'); h.face.handle('room-go', 'export'); await settle();
    assert.equal(opened, 0);
    give({ ok: true, preferences: { reportStyle: 'brief', permissionMode: 'confirm', tutorialCompletedAt: 1, featureTutorialsSeen: seen } }); await settle();
    assert.equal(opened, want);
    assert.equal(!!h.view.last().featureTours?.export, !want);
    if (!want) { h.face.handle('feature-tour', { act: 'tour-done', arg: 'export' }); await settle(); assert.equal(opened, 1); }
  }
});

/* GPT 6.2 3차 교차 검수(solio-oneclick-cockpit-20261206-r3) GA2: 이미 열린 일감 확인에서 머리의 「사무실」을 다시 눌러도 지금 일감과 「보냈어요」가 남는다 */
test('r3 GA2: pressing the head 사무실 tab again on an open 일감 확인 keeps the current card and its 보냈어요 state', async t => {
  const tasks = [todoPaused(), todoDraft()];
  const { h, todo } = await todoHarness(t, () => tasks);
  assert.equal(todo().card.key, 'quote:q1');
  h.face.handle('todo-act', 'mail');
  await settle();
  assert.deepEqual(todo().card.acts.map(a => a.id)[0], 'sent', '메일 창을 연 뒤 「보냈어요」가 섰다');
  const note = todo().card.note;
  assert.equal(h.face.handle('seg', 'office'), true);
  await settle();
  assert.equal(todo().card.key, 'quote:q1', '지금 일감이 그대로다');
  assert.deepEqual(todo().card.acts.map(a => [a.id, a.primary])[0], ['sent', true], '「보냈어요」가 사라지지 않는다');
  assert.equal(todo().card.note, note);
  // 알림함이 위에 떠 있었으면 예전처럼 닫고 일감 확인으로 돌아온다(일감은 그대로)
  h.face.handle('inbox', 'toggle');
  await settle();
  assert.equal(h.face.handle('seg', 'office'), true);
  await settle();
  assert.notEqual(h.view.last().room.inbox?.open, true, '알림함은 닫힌다');
  assert.equal(todo().open, true);
});

/* GPT 6.2 4차 교차 검수 GA3: 이미 열린 「일감 확인」 하위 탭(room-go todo)을 다시 눌러도 지금 일감과 「보냈어요」가 남는다 */
test('r4 GA3: pressing the 일감 확인 sub tab again on an open 일감 확인 keeps the current card and its 보냈어요 state', async t => {
  const tasks = [todoPaused(), todoDraft()];
  const { h, todo } = await todoHarness(t, () => tasks);
  assert.equal(todo().card.key, 'quote:q1');
  h.face.handle('todo-act', 'mail');
  await settle();
  assert.deepEqual(todo().card.acts.map(a => a.id)[0], 'sent', '메일 창을 연 뒤 「보냈어요」가 섰다');
  const note = todo().card.note;
  assert.equal(h.face.handle('room-go', 'todo'), true);
  await settle();
  assert.equal(todo().card.key, 'quote:q1', '지금 일감이 그대로다');
  assert.deepEqual(todo().card.acts.map(a => [a.id, a.primary])[0], ['sent', true], '「보냈어요」가 사라지지 않는다');
  assert.equal(todo().card.note, note);
  // 알림함이 위에 떠 있었으면 예전처럼 닫고 일감 확인으로 돌아온다
  h.face.handle('inbox', 'toggle');
  await settle();
  assert.equal(h.face.handle('room-go', 'todo'), true);
  await settle();
  assert.notEqual(h.view.last().room.inbox?.open, true, '알림함은 닫힌다');
  assert.equal(todo().open, true);
});

/* ── 설정 → 업데이트에 자동 백업 엔진의 새 판을 함께 싣는다(2026-12-06) ── */
const BAK_OTHER = '20000000-0000-4000-8000-000000000013';
function settingsBackup(snapOf) {
  const calls = [];
  const api = {
    snapshot: async options => { calls.push(['snapshot', options]); return snapOf(options); },
    update: async () => { calls.push(['update']); return { ok: true }; },
    start: async () => ({ ok: true }), open: async () => ({ ok: true }), dismiss: async () => ({ ok: true }), oneClick: async () => ({ ok: true }),
    onChanged: () => () => {},
  };
  return { api, calls };
}
const NEW_BAK = (update = {}) => ({ ...SAFE, engine: { installed: true, version: '0.9.0', host: true }, feed: { state: 'available', version: '0.9.0' }, update: { available: '0.9.1', current: '0.9.0', phase: 'idle', code: null, ...update } });
const bakBtns = room => room?.rows.find(r => r.key === 'update')?.more.filter(x => x[0] === 'acts').flatMap(x => x[1]) || [];
// 통합 업데이트(2026-12-07): 업데이트 단추는 한 줄에 하나(update-all)다. 따로 선 자동 백업 단추(backup-engine-update)는 없다
const bakBtn = room => { const all = bakBtns(room); assert.ok(!all.some(a => a[1] === 'backup-engine-update'), 'no separate backup button'); return all.find(a => a[1] === 'update-all'); };
const BAK_DONE_SAY = '자동 백업(0.9.1)을 최신 판으로 올렸습니다.';
// 시험 틀의 타이머는 모두 곧바로 돈다. 한 번에 업데이트의 10분 안전 타이머(UNIFIED_BK_TIMEOUT_MS)만은 돌리지 않는다
const HOLD_LONG = (fn, ms) => (ms >= 600000 ? -1 : setTimeout(fn, 0));

test('the cockpit 「최신 유지」 line opens settings → 업데이트 with the new backup engine and its one-click button', async t => {
  let snap = NEW_BAK();
  const b = settingsBackup(() => snap);
  // PC 앱 확인은 바로 최신으로 답한다(확인 중에는 업데이트 단추를 받지 않는다)
  const h = settingsFaceHarness(t, { options: { solioBackup: b.api }, env: { setTimeout: HOLD_LONG }, updates: { check: async () => ({ state: 'current', currentVersion: '0.4.97' }) } });
  await settle();
  h.face.setState(signedIn());
  await settle(30);
  assert.ok(h.face.handle('oneclick-run', { kind: 'aside', key: 'settings', focus: 'update' }));
  await settle(20);
  assert.equal(h.view.last().aside, 'settings');
  const room = h.room();
  assert.equal(room.say, '새 판(자동 백업 v0.9.1)이 나왔습니다.');
  const row = room.rows.find(r => r.key === 'update');
  assert.deepEqual([row.mid, row.when, row.now], ['새 판이 나왔습니다', '백업 새 판 0.9.1', true]);
  assert.deepEqual(bakBtn(room).slice(0, 2), ['지금 업데이트', 'update-all']);
  // 누르면 본체의 업데이트를 부른다. 본체가 설치를 마치면(0.9.1) 한 번에 업데이트가 끝난다
  h.face.handle('room', { room: 'settings', key: 'update', act: 'update-all' });
  snap = NEW_BAK({ available: null, current: '0.9.1', phase: 'done' });
  snap.engine = { installed: true, version: '0.9.1', host: true };
  await settle(20);
  assert.deepEqual(b.calls.filter(c => c[0] === 'update'), [['update']]);
  assert.ok(h.room().rows.find(r => r.key === 'update').more.some(x => x[0] === 'say' && x[1] === BAK_DONE_SAY), 'the finished install is said');
  assert.deepEqual(h.room().rows.find(r => r.key === 'update').more.find(x => x[0] === 'live'), ['live', ''], 'ended by the install, not by the safety timer');
  // 「지금 확인」은 10분 쉼 없이 피드를 새로 읽게 부탁하고, 새 판을 바로 보인다
  h.face.handle('room', { room: 'settings', key: 'update', act: 'update-check' });
  await settle(20);
  assert.ok(b.calls.some(c => c[0] === 'snapshot' && c[1]?.forceFeed === true), 'the check forces a feed read');
  const after = h.room().rows.find(r => r.key === 'update');
  assert.ok(after.more.some(x => x[0] === 'say' && x[1] === BAK_DONE_SAY));
  assert.equal(bakBtn(h.room()), undefined);
});

test('settings never shows another account’s backup snapshot after a switch', async t => {
  let hold = false;
  const b = settingsBackup(() => (hold ? new Promise(() => {}) : NEW_BAK()));
  const h = settingsFaceHarness(t, { options: { solioBackup: b.api } });
  await settle();
  h.face.setState(signedIn());
  await settle(30);
  h.face.handle('oneclick-run', { kind: 'aside', key: 'settings', focus: 'update' });
  await settle(20);
  assert.ok(bakBtn(h.room()), 'the first account sees its new backup');
  hold = true;
  h.face.setState(signedIn(BAK_OTHER, 2));
  await settle(30);
  if (h.view.last().aside !== 'settings') { h.face.handle('oneclick-run', { kind: 'aside', key: 'settings', focus: 'update' }); await settle(20); }
  const room = h.room();
  assert.ok(room, 'the settings room is open for the new account');
  assert.equal(bakBtn(room), undefined, 'the old account snapshot is not shown');
  assert.ok(!room.rows.find(r => r.key === 'update').more.some(x => x[0] === 'say' && /자동 백업/.test(x[1])));
  assert.ok(!/자동 백업/.test(room.say));
});

test('while settings is open and the backup engine installs, the backup read runs on the busy beat', async t => {
  const ticks = [];
  let phase = 'running';
  const b = settingsBackup(() => NEW_BAK({ phase }));
  const h = settingsFaceHarness(t, { options: { solioBackup: b.api }, env: { setInterval: (fn, ms) => { ticks.push(ms); return ticks.length; }, clearInterval: () => {} } });
  await settle();
  h.face.setState(signedIn());
  await settle(30);
  h.face.handle('oneclick-run', { kind: 'aside', key: 'settings', focus: 'update' });
  await settle(20);
  assert.equal(h.room().say, '자동 백업 새 판을 설치하고 있습니다.');
  assert.ok(ticks.includes(2000), 'the busy poll is on: ' + JSON.stringify(ticks));
  const before = b.calls.filter(c => c[0] === 'snapshot').length;
  assert.ok(before >= 1, 'opening settings read the backup again');
});

test('update-all works from settings opened outside solio (GA7), and forceFeed refresh ignores slower stale reads', async t => {
  let resolveStale = null;
  let staleReturned = false;
  const b = settingsBackup(opts => {
    // 강제 피드 조회가 더 새 판(0.9.2)을 찾는다
    if (opts?.forceFeed === true) {
      return { ...NEW_BAK({ available: '0.9.2' }), feed: { state: 'available', version: '0.9.2', checking: false } };
    }
    if (!staleReturned) {
      staleReturned = true;
      return new Promise(resolve => { resolveStale = resolve; });
    }
    return NEW_BAK();
  });
  const h = settingsFaceHarness(t, { options: {
    solioBackup: b.api,
    onEnter: async () => ({ ok: true, action: 'purpose', destinations: ['/pulse-app/'] }),
    onOpenSpace: async () => ({ ok: true }),
  }, env: { setTimeout: HOLD_LONG }, updates: { check: async () => ({ state: 'current', currentVersion: '0.4.97' }) } });
  await settle();
  h.face.setState(signedIn());
  await settle(30);
  // 실제 공간 이동 액션(go)으로 PULSE에 들어간 뒤 설정을 연다
  h.face.handle('open-switch');
  await settle();
  assert.equal(h.face.handle('go', 'pulse'), true);
  await settle(30);
  assert.equal(h.view.last().space, 'pulse', 'controller really switched to pulse');
  h.face.handle('open-switch');
  h.face.handle('foot', 'settings');
  await settle(20);
  assert.equal(h.view.last().space, 'pulse');
  assert.equal(h.view.last().aside, 'settings');
  // 느린 앞선 읽기(0.9.1)가 forceFeed(0.9.2) 뒤에 도착해도 0.9.2를 덮어쓰지 못한다
  h.face.handle('room', { room: 'settings', key: 'update', act: 'update-check' });
  await settle(20);
  resolveStale?.(NEW_BAK());
  await settle(20);
  assert.equal(h.room().rows.find(r => r.key === 'update').when, '백업 새 판 0.9.2', 'stale response did not overwrite forceFeed result');
  h.face.handle('room', { room: 'settings', key: 'update', act: 'update-all' });
  await settle(20);
  assert.deepEqual(b.calls.filter(c => c[0] === 'update'), [['update']], 'update works even when opened outside solio');
});

test('GA1: settings keeps its 2s poll across a transient engine-missing snapshot during NSIS replacement until 0.9.1 finishes', async t => {
  let nextId = 0;
  const intervals = new Map();
  let snap = NEW_BAK({ phase: 'installing' });
  const b = settingsBackup(() => snap);
  const h = settingsFaceHarness(t, { options: { solioBackup: b.api }, env: {
    setInterval: (fn, ms) => { const id = ++nextId; intervals.set(id, { fn, ms }); return id; },
    clearInterval: id => { intervals.delete(id); },
  } });
  const busyTicks = () => [...intervals.values()].filter(x => x.ms === 2000);
  await settle();
  h.face.setState(signedIn());
  await settle(30);
  h.face.handle('oneclick-run', { kind: 'aside', key: 'settings', focus: 'update' });
  await settle(20);
  assert.equal(busyTicks().length, 1, '2s poll starts while installing');
  // Windows NSIS 교체 중 WorkBackupRun.exe가 .old로 옮겨져 엔진 미감지 + update:null이 돌아와도 폴링은 꺼지지 않는다
  snap = { ...SAFE, engine: { installed: false, version: null, host: false }, feed: { state: 'available', version: '0.9.1' }, update: null };
  busyTicks()[0].fn();
  await settle(20);
  assert.equal(busyTicks().length, 1, '2s poll stays alive across transient .old missing-engine snapshot');
  // 설치가 끝나 0.9.1이 보이면 화면을 갱신하고 폴링을 멈춘다
  snap = { ...NEW_BAK({ available: null, current: '0.9.1', phase: 'done' }), engine: { installed: true, version: '0.9.1', host: true }, feed: { state: 'available', version: '0.9.1' } };
  busyTicks()[0].fn();
  await settle(20);
  const row = h.room().rows.find(r => r.key === 'update');
  assert.ok(row.more.some(x => x[0] === 'say' && x[1] === BAK_DONE_SAY), 'completion version rendered');
  assert.equal(busyTicks().length, 0, '2s poll stops once install completes');
});

test('GA2: settings opened from PULSE polls while backup feed.state is unknown and stops once the feed resolves', async t => {
  let nextId = 0;
  const intervals = new Map();
  let snap = { ...SAFE, engine: { installed: true, version: '0.9.0', host: true }, feed: { state: 'unknown', version: null }, update: { available: null, current: '0.9.0', phase: 'idle', code: null } };
  const b = settingsBackup(() => snap);
  const h = settingsFaceHarness(t, { options: {
    solioBackup: b.api,
    onEnter: async () => ({ ok: true, destination: '/pulse-app/', destinations: ['/pulse-app/'] }),
    onOpenSpace: async () => ({ ok: true }),
  }, env: {
    setInterval: (fn, ms) => { const id = ++nextId; intervals.set(id, { fn, ms }); return id; },
    clearInterval: id => { intervals.delete(id); },
  } });
  const busyTicks = () => [...intervals.values()].filter(x => x.ms === 2000);
  await settle();
  h.face.setState(signedIn());
  await settle(30);
  assert.equal(h.view.last().space, 'pulse');
  h.face.handle('open-switch');
  h.face.handle('foot', 'settings');
  await settle(20);
  assert.equal(h.view.last().aside, 'settings');
  assert.ok(h.room().rows.find(r => r.key === 'update').more.some(x => x[0] === 'say' && x[1] === '솔리오는 최신 판이며 자동 백업 새 판을 확인하고 있습니다.'));
  assert.equal(busyTicks().length, 1, '2s poll waits while feed.state is unknown');
  // 피드가 도착해 0.9.1이 생기면 다음 폴링이 버튼을 세우고 폴링을 멈춘다
  snap = { ...NEW_BAK({ available: '0.9.1' }), feed: { state: 'available', version: '0.9.1', checking: false } };
  busyTicks()[0].fn();
  await settle(20);
  assert.deepEqual(bakBtn(h.room())?.slice(0, 2), ['지금 업데이트', 'update-all']);
  assert.equal(busyTicks().length, 0, '2s poll stops once feed resolves');
});

test('r2 GA2 · CA1: settings opened from PULSE polls while expired cached feed is checking and stops after resolution or 60s timeout', async t => {
  let nextId = 0, clock = 1_796_600_000_000;
  const intervals = new Map();
  // 캐시가 만료된 뒤(이전 state='available', 0.9.0) 백그라운드 조회가 돌고 있는 상태(checking: true)
  let snap = { ...SAFE, engine: { installed: true, version: '0.9.0', host: true }, feed: { state: 'available', version: '0.9.0', checking: true }, update: { available: null, current: '0.9.0', phase: 'idle', code: null } };
  const b = settingsBackup(() => snap);
  const h = settingsFaceHarness(t, { options: {
    solioBackup: b.api,
    onEnter: async () => ({ ok: true, destination: '/pulse-app/', destinations: ['/pulse-app/'] }),
    onOpenSpace: async () => ({ ok: true }),
  }, env: {
    now: () => clock,
    setInterval: (fn, ms) => { const id = ++nextId; intervals.set(id, { fn, ms }); return id; },
    clearInterval: id => { intervals.delete(id); },
  } });
  const busyTicks = () => [...intervals.values()].filter(x => x.ms === 2000);
  await settle();
  h.face.setState(signedIn());
  await settle(30);
  assert.equal(h.view.last().space, 'pulse');
  h.face.handle('open-switch');
  h.face.handle('foot', 'settings');
  await settle(20);
  assert.equal(busyTicks().length, 1, '2s poll starts when expired cached feed has checking:true');
  // 새 0.9.1 피드가 도착하면 버튼이 나타나고 폴링이 꺼진다
  snap = { ...NEW_BAK({ available: '0.9.1' }), feed: { state: 'available', version: '0.9.1', checking: false } };
  busyTicks()[0].fn();
  await settle(20);
  assert.deepEqual(bakBtn(h.room())?.slice(0, 2), ['지금 업데이트', 'update-all']);
  assert.equal(busyTicks().length, 0, '2s poll stops once checking finishes');
  // r2 CA1: 피드가 끝내 unknown/checking으로 멈춰 있어도 60초 상한에 도달하면 폴링을 멈춘다
  snap = { ...SAFE, engine: { installed: true, version: '0.9.0', host: true }, feed: { state: 'unknown', version: null, checking: true }, update: { available: null, current: '0.9.0', phase: 'idle', code: null } };
  h.face.handle('room', { room: 'settings', key: 'update', act: 'update-check' });
  await settle(20);
  assert.equal(busyTicks().length, 1, '2s poll resumes after explicit re-check');
  clock += 61_000;
  busyTicks()[0].fn();
  await settle(20);
  assert.equal(busyTicks().length, 0, '2s poll stops after the 60s feed wait cap');
});

test('r3 GA1 · GA3 · design A-1: hiding PULSE settings stops polling and restoring after >60s re-reads completed feed immediately (both unknown and expired cache)', async t => {
  for (const initialFeed of [{ state: 'unknown', version: null, checking: true }, { state: 'available', version: '0.9.0', checking: true }]) {
    let nextId = 0, clock = 1_796_600_000_000;
    const intervals = new Map();
    let snap = { ...SAFE, engine: { installed: true, version: '0.9.0', host: true }, feed: initialFeed, update: { available: null, current: '0.9.0', phase: 'idle', code: null } };
    const b = settingsBackup(() => snap);
    const h = settingsFaceHarness(t, { options: {
      solioBackup: b.api,
      onEnter: async () => ({ ok: true, destination: '/pulse-app/', destinations: ['/pulse-app/'] }),
      onOpenSpace: async () => ({ ok: true }),
    }, env: {
      now: () => clock,
      setInterval: (fn, ms) => { const id = ++nextId; intervals.set(id, { fn, ms }); return id; },
      clearInterval: id => { intervals.delete(id); },
    } });
    const busyTicks = () => [...intervals.values()].filter(x => x.ms === 2000);
    await settle();
    h.face.setState(signedIn());
    await settle(30);
    assert.equal(h.view.last().space, 'pulse');
    h.face.handle('open-switch');
    h.face.handle('foot', 'settings');
    await settle(20);
    assert.equal(busyTicks().length, 1, '2s poll active while visible: ' + initialFeed.state);
    // 창을 숨기면 폴링이 즉시 멈춘다
    h.view.isHidden = () => true;
    h.face.handle('hidden');
    await settle(10);
    assert.equal(busyTicks().length, 0, '2s poll stops immediately on hide: ' + initialFeed.state);
    // 숨어 있는 동안 0.9.1 피드가 완료되고 65초가 지난 뒤 복원한다
    snap = { ...NEW_BAK({ available: '0.9.1' }), feed: { state: 'available', version: '0.9.1', checking: false } };
    clock += 65_000;
    h.view.isHidden = () => false;
    h.face.handle('visible');
    await settle(20);
    assert.deepEqual(bakBtn(h.room())?.slice(0, 2), ['지금 업데이트', 'update-all'], 'restoring reads fresh 0.9.1 right away: ' + initialFeed.state);
    assert.equal(h.room().rows.find(r => r.key === 'update').when, '백업 새 판 0.9.1');
    assert.equal(busyTicks().length, 0, '2s poll stays off once fresh 0.9.1 is rendered');
  }
  // 설계 검토 A-1: 숨김 직후 늦게 도착한 응답은 숨은 창에서 폴링을 되살리지 않는다
  let nextId = 0, resolveLate;
  const intervals = new Map();
  let callN = 0;
  const b = settingsBackup(() => (++callN === 1 ? new Promise(r => { resolveLate = r; }) : NEW_BAK()));
  const h = settingsFaceHarness(t, { options: { solioBackup: b.api }, env: {
    setInterval: (fn, ms) => { const id = ++nextId; intervals.set(id, { fn, ms }); return id; },
    clearInterval: id => { intervals.delete(id); },
  } });
  const busyTicks = () => [...intervals.values()].filter(x => x.ms === 2000);
  await settle();
  h.face.setState(signedIn());
  await settle(30);
  h.face.handle('oneclick-run', { kind: 'aside', key: 'settings', focus: 'update' });
  await settle(10);
  h.view.isHidden = () => true;
  h.face.handle('hidden');
  resolveLate?.({ ...SAFE, engine: { installed: true, version: '0.9.0', host: true }, feed: { state: 'unknown', version: null, checking: true }, update: { available: null, current: '0.9.0', phase: 'idle', code: null } });
  await settle(20);
  assert.equal(busyTicks().length, 0, 'late response while hidden never revives polling');
});

test('r4 GA2 · design H4: starting update-check in PULSE keeps the backup update-all locked even after entering Solio for the first time (rooms.reset) until the 0.9.2 response arrives', async t => {
  let releaseForce = null, cached = '0.9.1';
  const b = settingsBackup(opts => {
    if (opts?.forceFeed === true) return new Promise(r => { releaseForce = v => { cached = v; r({ ...NEW_BAK({ available: v }), feed: { state: 'available', version: v, checking: false } }); }; });
    return { ...NEW_BAK({ available: cached }), feed: { state: 'available', version: cached, checking: false } };
  });
  const h = settingsFaceHarness(t, { options: {
    solioBackup: b.api,
    onEnter: async () => ({ ok: true, destination: '/pulse-app/', destinations: ['/pulse-app/'] }),
    onOpenSpace: async () => ({ ok: true }),
  } });
  await settle();
  h.face.setState(signedIn());
  await settle(30);
  assert.equal(h.view.last().space, 'pulse', 'starts in PULSE before ever entering Solio');
  h.face.handle('open-switch');
  h.face.handle('foot', 'settings');
  await settle(20);
  assert.deepEqual(bakBtn(h.room())?.slice(0, 2), ['지금 업데이트', 'update-all']);
  // PULSE 설정에서 「지금 확인」을 눌러 0.9.2 강제 피드 응답이 보류된 상태
  h.face.handle('room', { room: 'settings', key: 'update', act: 'update-check' });
  await settle(20);
  assert.ok(releaseForce, 'forceFeed is in flight');
  assert.equal(bakBtn(h.room())[3], 'off', 'locked in PULSE settings');
  // 같은 계정으로 솔리오에 처음 들어간다(startSolio -> stopSolio -> rooms.reset 발생)
  h.face.handle('escape');
  await settle(10);
  h.face.handle('open-switch');
  await settle(10);
  assert.equal(h.face.handle('go', 'solio'), true);
  await settle(30);
  assert.equal(h.view.last().space, 'solio', 'entered Solio for the first time');
  // 솔리오에서 설정을 열어도 진행 중인 forceFeed 잠금은 그대로 유지된다
  h.face.handle('open-switch');
  h.face.handle('foot', 'settings');
  await settle(20);
  assert.equal(bakBtn(h.room())[3], 'off', 'still locked after first-time Solio entry rooms.reset');
  h.face.handle('room', { room: 'settings', key: 'update', act: 'update-all' });
  await settle(20);
  assert.deepEqual(b.calls.filter(c => c[0] === 'update'), [], 'cached 0.9.1 install is blocked before 0.9.2 arrives');
  // 0.9.2 응답이 도착하면 새 버전 단추가 활성화된다
  releaseForce('0.9.2');
  await settle(30);
  assert.deepEqual(bakBtn(h.room())?.slice(0, 2), ['지금 업데이트', 'update-all']);
  assert.equal(h.room().rows.find(r => r.key === 'update').when, '백업 새 판 0.9.2');
  assert.notEqual(bakBtn(h.room())[3], 'off', 'unlocked once 0.9.2 arrives');
});

/* ── 2026-12-07 통합 업데이트: PC 앱과 자동 백업을 설정 → 업데이트 한곳에서 올린다 ── */
test('통합 업데이트 (a): synk-solio:backup?topic=update opens settings with the update row expanded, not a todo card', async t => {
  let action = null;
  const b = settingsBackup(() => NEW_BAK());
  const h = settingsFaceHarness(t, { options: { solioBackup: b.api, onDesktopAction: cb => { action = cb; return () => {}; } } });
  await settle();
  h.face.setState(signedIn());
  await settle(30);
  action({ type: 'open-backup', topic: 'update' });
  await settle(30);
  const s1 = h.view.last();
  assert.equal(s1.aside, 'settings');
  assert.equal(s1.rooms.settings.opening?.key, 'update', 'the update row opens');
  assert.notEqual(s1.room?.todo?.open, true, 'the todo cards do not open');
  assert.deepEqual(bakBtn(h.room())?.slice(0, 2), ['지금 업데이트', 'update-all']);
  assert.ok(!b.calls.some(c => c[0] === 'open'), 'the engine update screen is not opened');
});

test('통합 업데이트 (b): today’s todo has no separate backup:update card while the engine has a new version', async t => {
  const b = backupBridge(() => NEW_BAK());
  const h = harness(t, { storage: memoryStorage({ [ORB_RETURNING_KEY]: '1' }), options: { solioBackup: b.api } });
  await settle();
  h.face.setState(signedIn());
  await settle(30);
  h.face.handle('subnav', 'todo');
  await settle(20);
  const todo = h.view.last().room?.todo;
  const keys = [todo?.card?.key, ...(todo?.card?.next || []).map(n => n.key)].filter(Boolean);
  assert.ok(!keys.includes('backup:update'), JSON.stringify(keys));
  assert.ok(!keys.some(k => /^backup:/.test(k)), 'no backup card at all for an update alone: ' + JSON.stringify(keys));
});

test('통합 업데이트 (c): the backup room has no duplicate update button; an update attention word sends to settings → 업데이트', async t => {
  let snap = NEW_BAK();
  const b = backupBridge(() => snap);
  const h = harness(t, { storage: memoryStorage({ [ORB_RETURNING_KEY]: '1' }), options: { solioBackup: b.api } });
  await settle();
  h.face.setState(signedIn());
  await settle(20);
  assert.equal(h.face.handle('prog', 'backup'), true);
  await settle(20);
  const scene = () => h.view.last().room?.backup;
  assert.equal(scene().foot, undefined, 'no foot line for a modern engine with a new version');
  assert.ok(!scene().acts.some(a => a.act === 'backup-update'));
  snap = { ...NEW_BAK(), status: { ...NEW_BAK().status, attention: ['update'] } };
  b.changed({ type: 'changed' });
  await settle(20);
  const first = scene().acts[0];
  assert.deepEqual([first.label, first.act], ['업데이트 보기', 'open-settings-update']);
  assert.equal(scene().foot, undefined);
  assert.equal(h.face.handle(first.act, first.arg), true);
  await settle(20);
  assert.equal(h.view.last().aside, 'settings');
  assert.equal(h.view.last().rooms.settings.opening?.key, 'update');
  assert.deepEqual(b.calls.filter(c => c[0] === 'update'), [], 'nothing is installed from the backup room');
});

test('통합 업데이트 (d): the open-settings-update action opens settings → 업데이트 with the row expanded', async t => {
  const b = settingsBackup(() => NEW_BAK());
  const h = settingsFaceHarness(t, { options: { solioBackup: b.api } });
  await settle();
  h.face.setState(signedIn());
  await settle(30);
  assert.equal(h.face.handle('open-settings-update'), true);
  await settle(20);
  assert.equal(h.view.last().aside, 'settings');
  assert.equal(h.view.last().rooms.settings.opening?.key, 'update');
});

test('통합 업데이트 (e · f): after update-all (backup only) the poll keeps running with settings closed, the checkup row says 업데이트 중, and both end once 0.9.1 is installed', async t => {
  let nextId = 0;
  const intervals = new Map();
  let snap = NEW_BAK();
  const b = settingsBackup(() => snap);
  const h = settingsFaceHarness(t, { options: { solioBackup: b.api }, env: {
    setTimeout: HOLD_LONG,
    setInterval: (fn, ms) => { const id = ++nextId; intervals.set(id, { fn, ms }); return id; },
    clearInterval: id => { intervals.delete(id); },
  } });
  const busyTicks = () => [...intervals.values()].filter(x => x.ms === 2000);
  const updateRow = () => h.view.last().room?.cockpit?.rows.find(r => r.key === 'update');
  await settle();
  h.face.setState(signedIn());
  await settle(30);
  h.face.handle('oneclick-run', { kind: 'aside', key: 'settings', focus: 'update' });
  await settle(20);
  h.face.handle('room', { room: 'settings', key: 'update', act: 'update-all' });
  await settle(20);
  assert.deepEqual(b.calls.filter(c => c[0] === 'update'), [['update']]);
  const row = h.room().rows.find(r => r.key === 'update');
  assert.equal(h.room().say, '자동 백업 새 판을 설치하고 있습니다.');
  assert.equal(row.mid, '업데이트를 설치하고 있습니다');
  assert.ok(!bakBtns(h.room()).some(a => a[1] === 'update-all'), 'no second press while it runs');
  // 설정을 닫아도 한 번에 업데이트는 이어지고, 백업 판을 빠르게 다시 읽는다
  h.face.handle('escape');
  await settle(20);
  assert.equal(h.view.last().aside, null);
  assert.equal(busyTicks().length, 1, 'the 2s poll stays with settings closed');
  const r1 = updateRow();
  assert.deepEqual([r1.tone, r1.word, r1.line], ['run', '업데이트 중', '자동 백업을 업데이트하고 있습니다']);
  // 설치기가 .old로 바꾸는 사이 엔진이 잠시 없다고 읽혀도 끝나지 않는다
  snap = { ...SAFE, engine: { installed: false, version: null, host: false }, feed: { state: 'available', version: '0.9.1' }, update: null };
  busyTicks()[0].fn();
  await settle(20);
  assert.equal(busyTicks().length, 1);
  assert.equal(updateRow().word, '업데이트 중');
  // 0.9.1이 깔리면 끝난다
  snap = { ...NEW_BAK({ available: null, current: '0.9.1', phase: 'done' }), engine: { installed: true, version: '0.9.1', host: true }, feed: { state: 'available', version: '0.9.1' } };
  busyTicks()[0].fn();
  await settle(20);
  assert.equal(busyTicks().length, 0, 'the poll stops once the engine reports 0.9.1');
  assert.notEqual(updateRow().word, '업데이트 중');
});

/* ── GPT 2차 재검수 GA7 · GA2: 손상된 사이트 목록은 콕핏까지 손상으로 가고, 계정을 바꾸면 앞 계정의 「시스템 건강 재는 중」이 남지 않는다 ── */
const OTHER_ACCOUNT = '20000000-0000-4000-8000-000000000003';
const officeRoom = h => h.view.last()?.room;
async function officeSweepFinished(h, tries = 600) {
  for (let i = 0; i < tries; i++) { if (officeRoom(h)?.officeCockpit?.phase === 'done') return officeRoom(h).officeCockpit; await tick(); await new Promise(r => setTimeout(r, 2)); }
  assert.fail('사무실 최신화가 끝나지 않았습니다: ' + JSON.stringify(officeRoom(h)?.officeCockpit?.phase));
}

test('GA7: 사이트 생존 점검이 BROKEN으로 답하면 사무실 원클릭 03 줄은 등록 전이 아니라 목록 손상이다', async t => {
  const siteProbe = {
    snapshot: async () => ({ ok: false, code: 'BROKEN', broken: true, limit: 10, items: [] }),
    run: async () => ({ ok: false, code: 'BROKEN' }), add: async () => ({ ok: false, code: 'BROKEN' }), remove: async () => ({ ok: false, code: 'BROKEN' }),
    onChanged: () => () => {},
  };
  const h = harness(t, { storage: memoryStorage({ [ORB_RETURNING_KEY]: '1' }), options: { siteProbe } });
  await settle();
  h.face.setState(signedIn());
  await settle(24);
  h.face.handle('seg', 'office');
  await settle(24);
  const row = officeRoom(h).officeCockpit.rows.find(r => r.key === 'site');
  assert.deepEqual([row.tone, row.word], ['warn', '목록 손상']);
  assert.match(row.line, /저장한 주소 목록이 손상되어 불러오지 못했습니다/);
});

test('GA2: 첫 시스템 건강 재기가 끝 시간을 넘긴 채 계정을 바꾸면 새 계정이 새로 재고, 옛 요청이 AUTH_CHANGED로 늦게 끝나도 새 요청의 재는 중은 남는다', async t => {
  const pending = [];
  const snap = () => ({ ok: true, available: true, summary: { version: 1, latest: { at: new Date(Date.now() - 3600e3).toISOString(), day: '2026-12-06' }, trend: [], runs: [] } });
  const rsiHealth = { snapshot: async () => snap(), refresh: () => new Promise(r => { pending.push(r); }) };
  const timeout = (fn, ms) => setTimeout(fn, ms === 20000 ? 0 : ms > 5000 ? 60000 : 0);
  const h = harness(t, { storage: memoryStorage({ [ORB_RETURNING_KEY]: '1' }), options: { rsiHealth }, env: { setTimeout: timeout } });
  t.after(() => { for (const r of pending) r({ ok: true }); });
  await settle();
  h.face.setState(signedIn());
  await settle(24);
  h.face.handle('seg', 'office');
  await settle(24);
  assert.ok(officeRoom(h).officeCockpit.rows.some(r => r.key === 'rsi'), '시스템 건강 줄이 선다');
  h.face.handle('oneclick-sweep', 'office');
  await officeSweepFinished(h);
  assert.equal(pending.length, 1, '첫 계정의 재기가 끝 시간을 넘겨 아직 돈다');
  // 로그인 전환: 앞 계정의 재는 중은 새 계정에 남지 않는다
  h.face.setState(signedIn(OTHER_ACCOUNT, 2));
  await settle(24);
  h.face.handle('seg', 'office');
  await settle(24);
  h.face.handle('oneclick-sweep', 'office');
  await officeSweepFinished(h);
  assert.equal(pending.length, 2, '새 계정은 앞 계정의 재는 중에 막히지 않고 새로 잰다');
  // 옛 요청이 AUTH_CHANGED로 늦게 끝나도 새 요청의 재는 중을 풀지 않는다
  pending[0]({ ok: false, code: 'AUTH_CHANGED' });
  await settle(24);
  h.face.handle('oneclick-sweep', 'office');
  await officeSweepFinished(h);
  assert.equal(pending.length, 2, '새 요청이 아직 도는 동안에는 같은 재기를 겹쳐 보내지 않는다');
});

/* ── Fable solio-unified-update-v4-20261207 F2: 설정 방을 닫고 창을 숨긴 동안 끝난 자동 백업을 오탐하지 않는다 ── */
function hiddenUnified(t) {
  const long = [];
  let snap = NEW_BAK();
  const b = settingsBackup(() => snap);
  // 10분 안전 시계만 잡아 두고 손으로 돌린다. 나머지 타이머는 곧바로 돈다
  const h = settingsFaceHarness(t, { options: { solioBackup: b.api }, env: { setTimeout: (fn, ms) => { if (ms === UNIFIED_BK_TIMEOUT_MS) { long.push(fn); return -1; } return ms >= 600000 ? -1 : setTimeout(fn, 0); } }, updates: { check: async () => ({ state: 'current', currentVersion: '0.4.97' }) } });
  const live = () => h.room().rows.find(r => r.key === 'update').more.find(x => x[0] === 'live')?.[1];
  const reads = () => b.calls.filter(c => c[0] === 'snapshot');
  return { h, b, long, live, reads, set: v => { snap = v; } };
}
const BAK_DONE_SNAP = () => ({ ...NEW_BAK({ available: null, current: '0.9.1', phase: 'done' }), engine: { installed: true, version: '0.9.1', host: true } });
async function startHiddenUnified(t) {
  const u = hiddenUnified(t);
  await settle();
  u.h.face.setState(signedIn());
  await settle(30);
  u.h.face.handle('oneclick-run', { kind: 'aside', key: 'settings', focus: 'update' });
  await settle(20);
  assert.deepEqual(bakBtn(u.h.room()).slice(0, 2), ['지금 업데이트', 'update-all']);
  u.h.face.handle('room', { room: 'settings', key: 'update', act: 'update-all' });
  u.set(NEW_BAK({ phase: 'running' }));
  await settle(20);
  assert.deepEqual(u.b.calls.filter(c => c[0] === 'update'), [['update']]);
  assert.equal(u.long.length, 1, 'the 10 minute safety timer is set');
  // 설정 방을 닫고 창을 트레이로 숨긴다
  u.h.face.handle('escape');
  await settle(10);
  assert.notEqual(u.h.view.last().aside, 'settings');
  u.h.view.isHidden = () => true;
  u.h.face.handle('hidden');
  await settle(10);
  return u;
}

test('F2: with settings closed and the window hidden, the 10 minute timer reads the backup once without forceFeed and finishes instead of timing out', async t => {
  const u = await startHiddenUnified(t);
  // 숨은 동안 자동 백업이 끝났다
  u.set(BAK_DONE_SNAP());
  const before = u.reads().length;
  u.long.shift()();
  await settle(20);
  const after = u.reads().slice(before);
  assert.equal(after.length, 1, 'read exactly once: ' + JSON.stringify(after));
  assert.ok(!after[0][1]?.forceFeed, 'no forceFeed');
  // 다시 열면 완료로 끝나 있다(시간 초과 안내가 없다)
  u.h.view.isHidden = () => false;
  u.h.face.handle('oneclick-run', { kind: 'aside', key: 'settings', focus: 'update' });
  await settle(20);
  assert.notEqual(u.live(), UNIFIED_SAY.bkTimeout);
  assert.equal(u.live(), '');
  assert.ok(u.h.room().rows.find(r => r.key === 'update').more.some(x => x[0] === 'say' && x[1] === BAK_DONE_SAY), 'the finished install is said');
});

test('F2: with settings closed during a unified update, showing the hidden window again reads the backup at once', async t => {
  const u = await startHiddenUnified(t);
  u.set(BAK_DONE_SNAP());
  const before = u.reads().length;
  u.h.view.isHidden = () => false;
  u.h.face.handle('visible');
  await settle(20);
  const after = u.reads().slice(before);
  assert.ok(after.length >= 1, 'the backup is read right away');
  assert.ok(after.every(c => !c[1]?.forceFeed), 'no forceFeed');
  // 그 읽기로 끝이 나서 10분 시계가 돌아도 실패로 바뀌지 않는다
  for (const fn of u.long.splice(0)) fn();
  await settle(20);
  u.h.face.handle('oneclick-run', { kind: 'aside', key: 'settings', focus: 'update' });
  await settle(20);
  assert.equal(u.live(), '');
});
