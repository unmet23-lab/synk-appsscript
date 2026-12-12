'use strict';
// 솔리오 치프 실행기 · 저장소의 교차 검수 지적 회귀 시험(GB2~GB7 · GC2~GC9 · F5, docs/오리진/판/261208-SHIFT-solio-chief-core.md).
// - 모든 쓰기는 os.tmpdir()/chief-review-* 임시 폴더에서만 한다. 하위 기능은 공개 snapshot · act만 흉내 낸다.
// - POSIX 링크와 네트워크 공유는 이 PC에 만들지 않고 동기 fs를 흉내 내어 본다(실제 공유에 닿지 않는다).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const {execFileSync} = require('node:child_process');
const {createSolioChiefHost} = require('../src/solio-chief-host.cjs');
const S = require('../src/solio-chief-store.cjs');
const R = require('../src/solio-chief-runtime.cjs');
const P = require('../src/solio-chief-planner.cjs');

const WIN = process.platform === 'win32';
const rid = () => 'r' + crypto.randomUUID().replace(/-/g, '');
const clone = v => JSON.parse(JSON.stringify(v));
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return {promise, resolve}; };
const HOUR = 3600000;
const SEND = {stepId: 's1', capability: 'auto-reply', method: 'act', action: 'draft-send', args: {draftId: 'd1'}};
const CLEAN = {stepId: 's1', capability: 'harness-clean', method: 'act', action: 'save-patch', args: {}};
const CHECK = (stepId, dependsOn = []) => ({stepId, capability: 'auto-reply', method: 'act', action: 'check-now', args: {channel: 'mail'}, dependsOn});
const READ = (stepId, capability, dependsOn = []) => ({stepId, capability, method: 'snapshot', action: null, dependsOn});

function harness(t, opts = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chief-review-'));
  const userData = path.join(dir, 'userData'), work = path.join(dir, 'work'), appRoot = path.join(dir, 'app');
  for (const d of [userData, work, appRoot]) fs.mkdirSync(d, {recursive: true});
  const clock = {skew: 0}, now = () => Date.now() + clock.skew;
  const snaps = {
    'auto-reply': {drafts: [{id: 'd1', channel: 'mail', status: 'approved', sender: 'Kim <customer@example.com>', subject: '가격 문의', replyText: '안녕하세요.', approvalHash: 'ah1', updatedAt: 1}],
      pendingCount: 1, running: false, mailSend: {connections: [{provider: 'gmail', address: 'owner@shop.example'}]}},
    competitors: {read: {items: [{name: 'A'}]}, state: 'idle', task: null}, contests: {read: {items: [{t: 1}, {t: 2}]}, last: 1, running: false},
    'market-demand': {latest: {n: 1}, plan: null, running: false}, bizplan: {read: null, list: []},
    'harness-clean': {scan: {orphans: ['a.js']}, verified: {passed: true, paths: ['a.js'], rootId: 'root1', at: 1, files: 1}, folderName: 'shop', busy: false},
    homepage: {draftRun: null, revision: null, list: []},
  };
  const acts = [], actImpl = {};
  const h = {dir, userData, work, clock, now, snaps, acts, actImpl, planner: null, motif: null, review: null, deptCalls: 0, onDept: null, onMotif: null,
    depts: [{id: 'dmkt01', name: '마케팅부'}, {id: 'dplan01', name: '기획부'}, {id: 'ddev01', name: '개발부', folder: work}, {id: 'pmkt01', name: '마케팅부', compartment: 'personal'}, {id: 'pplan01', name: '기획부', compartment: 'personal'}]};
  const office = {
    async snapshot(a, input) { const s = snaps[input.feature]; const v = typeof s === 'function' ? await s() : s; return {ok: true, feature: input.feature, departmentId: input.departmentId, progress: null, ...clone(v)}; },
    async act(a, input) {
      const k = input.feature + ':' + input.action; acts.push(k);
      if (actImpl[k]) return actImpl[k](input);
      return k === 'auto-reply:check-now' ? {ok: true, found: 1, drafted: 1} : k === 'competitors:read' ? {ok: true, id: 'task-1'} : {ok: true};
    },
  };
  h.host = createSolioChiefHost({userData, appRoot, now, office, getAuthState: () => ({signedIn: true, sessionGeneration: 1, account: {synk_user_id: 'member-a'}}),
    departments: async () => { h.deptCalls += 1; await h.onDept?.(h.deptCalls); return h.depts; },
    motifBrief: async () => { await h.onMotif?.(); return h.motif ?? {degraded_no_brief: true}; },
    plannerTurn: async () => (h.planner ? {steps: clone(h.planner)} : null),
    ...(opts.review ? {reviewTurn: (...a) => h.review(...a)} : {}), allowedFolders: () => [work],
    timings: {pollMs: 2, planPerMinute: 100}, ...(opts.io ? {io: opts.io} : {}), ...(opts.syncIo ? {syncIo: opts.syncIo} : {})});
  t.after(async () => {
    h.onDept = null;
    await Promise.race([h.host.settle().catch(() => {}), new Promise(r => setTimeout(r, 1000).unref())]);
    fs.rmSync(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 50});
  });
  h.call = (name, input = {}) => h.host[name]({compartment: 'company', ...(name === 'snapshot' ? {} : {requestId: rid()}), ...input});
  h.hash = S.memberHashOf('member-a');
  h.memberDir = path.join(userData, 'SolioChief', 'm-' + h.hash);
  const runFile = (runId, comp) => path.join(h.memberDir, comp, 'runs', runId + '.json');
  h.read = (runId, comp = 'company') => JSON.parse(fs.readFileSync(runFile(runId, comp), 'utf8'));
  h.put = (runId, fn, comp = 'company') => { const r = h.read(runId, comp); fn(r); fs.writeFileSync(runFile(runId, comp), JSON.stringify(r)); };
  h.index = (comp = 'company') => JSON.parse(fs.readFileSync(path.join(h.memberDir, comp, 'index.json'), 'utf8'));
  h.plan = async (steps, over = {}) => {
    h.planner = steps;
    const r = await h.call('plan', steps ? {goal: '부탁한 일을 순서대로 해 줘', ...over} : {template: 'ch-research-brief', ...over});
    assert.equal(r.ok, true, 'plan: ' + JSON.stringify(r));
    return r.run;
  };
  h.approve = async (run, over = {}) => { const r = await h.call('approvePlan', {runId: run.runId, planVersion: run.planVersion, ...over}); assert.equal(r.ok, true, 'approvePlan: ' + JSON.stringify(r)); return r.run; };
  h.card = async () => { const s = await h.call('snapshot'); const step = s.active?.steps.find(x => x.approval); assert.ok(step, '확인 카드: ' + JSON.stringify(s.active?.steps.map(x => [x.stepId, x.status, x.error]))); return {run: s.active, step}; };
  h.decide = g => h.call('decideGate', {runId: g.run.runId, stepId: g.step.stepId, approvalToken: g.step.approval.token, decision: 'approve', planVersion: g.run.planVersion});
  /* 화면 조회(확인 카드 재발급)를 거치지 않고 디스크에 적힌 첫 단계의 확인으로 승인한다 */
  h.decideFirst = runId => { const v = h.read(runId); return h.call('decideGate', {runId, stepId: 's1', approvalToken: v.steps[0].token.hash, decision: 'approve', planVersion: v.planVersion}); };
  h.steps = runId => Object.fromEntries(h.read(runId).steps.map(s => [s.stepId, s.status + (s.error ? ':' + s.error : '')]));
  return h;
}
/* 조건에 맞는 부서 조회를 붙잡아 둔다 */
function holdDept(h, nth) {
  const reached = deferred(), gate = deferred(), from = h.deptCalls;
  h.onDept = n => { if (n === from + nth) { reached.resolve(); return gate.promise; } return undefined; };
  return {reached, gate};
}

/* ── GB2 ── */
test('GB2: 파일 정리 확인이 개인화 답을 기다리는 동안 같은 파일을 다시 시험했으면 확인을 쓰지 않고 멈춘다', async t => {
  const h = harness(t);
  const run = await h.plan([CLEAN]); await h.approve(run); await h.host.settle();
  const g = await h.card();
  h.onMotif = () => { h.snaps['harness-clean'].verified.at = 2; };
  assert.equal((await h.decide(g)).code, 'APPROVAL_STATE_STALE');
  assert.deepEqual([h.acts.length, h.read(run.runId).steps[0].token.status], [0, 'issued']);
  // 새로 본 카드로 확인하면 그대로 한 번 실행된다
  h.onMotif = null;
  assert.equal((await h.decide(await h.card())).ok, true);
  assert.deepEqual(h.acts, ['harness-clean:save-patch']);
});
test('GB2 이웃: 메일 확인이 부서 확인을 기다리는 동안 답장 글이 바뀌어도 이전 확인으로 보내지 않는다', async t => {
  const h = harness(t);
  const run = await h.plan([SEND]); await h.approve(run); await h.host.settle();
  const g = await h.card();
  h.onDept = () => { h.snaps['auto-reply'].drafts[0].replyText = '바뀐 글 🙂'; };
  assert.equal((await h.decide(g)).code, 'APPROVAL_STATE_STALE');
  assert.equal(h.acts.length, 0);
});

/* ── GB3 ── */
for (const nth of [1, 2, 3]) test(`GB3: 독립 초안이 ${nth}번째 부서 조회를 기다리는 사이 고위험으로 취소됐으면 초안을 하위 기능에 넘기지 않는다`, async t => {
  const h = harness(t);
  const run = await h.plan([SEND, CHECK('s2')]);
  const {reached, gate} = holdDept(h, nth);
  await h.approve(run);
  await reached.promise;
  h.motif = {blocked_high_risk: true};
  assert.equal((await h.decideFirst(run.runId)).code, 'MOTIF_BLOCKED_HIGH_RISK');
  gate.resolve(); await h.host.settle();
  assert.deepEqual(h.acts, []);
  assert.deepEqual(h.steps(run.runId), {s1: 'cancelled:MOTIF_BLOCKED_HIGH_RISK', s2: 'cancelled:MOTIF_BLOCKED_HIGH_RISK'});
});

/* ── GB4 ── */
test('GB4: 메일 확인 순간 주의 모드가 켜지면 읽기 뒤에 남은 초안도 확인을 받고, 확인 전에는 만들지 않는다', async t => {
  const h = harness(t);
  const run = await h.plan([SEND, READ('s2', 'competitors'), CHECK('s3', ['s2'])]);
  const reached = deferred(), gate = deferred();
  h.snaps.competitors = async () => { reached.resolve(); await gate.promise; return {read: {items: []}, state: 'idle', task: null}; };
  await h.approve(run); await reached.promise;
  h.motif = {caution_mode: true};
  assert.equal((await h.decideFirst(run.runId)).code, 'CHIEF_ACTION_NOT_ALLOWED');
  assert.deepEqual(h.read(run.runId).steps.map(s => [s.status, s.requiresApproval]), [['cancelled', true], ['running', false], ['planning', true]], '아직 시작 안 한 초안에 바로 확인 표시를 남긴다');
  gate.resolve(); await h.host.settle();
  assert.deepEqual(h.acts, []);
  assert.deepEqual(h.steps(run.runId), {s1: 'cancelled:CHIEF_ACTION_NOT_ALLOWED', s2: 'completed', s3: 'awaiting_approval'});
  const g = await h.card();
  assert.deepEqual([g.step.stepId, g.step.requiresApproval, g.step.approval.positive], ['s3', true, 'draft']);
  assert.equal((await h.decide(g)).ok, true);
  assert.deepEqual(h.acts, ['auto-reply:check-now']);
});
test('GB4 이웃: 골라 두었지만 부르기 전인 초안은 확인 앞으로 되돌린다', async t => {
  const h = harness(t);
  const run = await h.plan([SEND, CHECK('s2')]);
  const {reached, gate} = holdDept(h, 2);
  await h.approve(run); await reached.promise;
  h.motif = {caution_mode: true};
  assert.equal((await h.decideFirst(run.runId)).code, 'CHIEF_ACTION_NOT_ALLOWED');
  gate.resolve(); await h.host.settle();
  assert.deepEqual([h.acts, h.steps(run.runId).s2], [[], 'awaiting_approval']);
});
test('GB4 이웃: 첫 시도가 끝나기 전에 주의 모드가 켜진 초안은 확인 없이 다시 만들지 않는다', async t => {
  const h = harness(t);
  const run = await h.plan([SEND, CHECK('s2')]);
  const entered = deferred(), gate = deferred();
  h.actImpl['auto-reply:check-now'] = async () => { entered.resolve(); await gate.promise; return {ok: false, code: 'PROVIDER'}; };
  await h.approve(run); await entered.promise;
  h.motif = {caution_mode: true};
  assert.equal((await h.decideFirst(run.runId)).code, 'CHIEF_ACTION_NOT_ALLOWED');
  gate.resolve(); await h.host.settle();
  assert.deepEqual([h.acts, h.steps(run.runId).s2], [['auto-reply:check-now'], 'failed:PROVIDER']);
});

/* ── GB5 ── */
test('GB5: 확인한 초안의 검수를 기다리는 동안 그 행동이 부서 금지에 오르면 다시 만들지 않는다', async t => {
  const h = harness(t, {review: true});
  h.motif = {caution_mode: true};
  const run = await h.plan([CHECK('s1')]); await h.approve(run); await h.host.settle();
  h.review = async () => { h.depts[0].prohibitions = ['금지: auto-reply']; return {ok: false}; };
  const r = await h.decide(await h.card());
  await h.host.settle();
  assert.equal(h.acts.length, 1, JSON.stringify(r));
  assert.equal(h.steps(run.runId).s1, 'failed:CHIEF_DEPARTMENT_PROHIBITED');
});
test('GB5 이웃: 확인을 쓴 뒤 첫 호출 직전에 금지가 붙어도 메일을 보내지 않고 실패로 닫는다(결과 미확정이 아니다)', async t => {
  let armed = false, h = null;
  const syncIo = {...fs, renameSync: (a, b) => { fs.renameSync(a, b); if (armed && path.basename(b) === 'index.json') { armed = false; h.depts[0].prohibitions = ['메일 발송 금지']; } }};
  h = harness(t, {syncIo});
  const run = await h.plan([SEND]); await h.approve(run); await h.host.settle();
  const g = await h.card();
  armed = true;
  await h.decide(g);
  assert.equal(armed, false);
  assert.deepEqual([h.acts, h.steps(run.runId).s1], [[], 'failed:CHIEF_DEPARTMENT_PROHIBITED']);
});

test('GB3 이웃: 확인을 쓴 뒤 첫 호출 전에 취소가 먼저 들어왔으면 메일을 보내지 않는다', async t => {
  let armed = false, h = null, cancelled = null, runId = null;
  const syncIo = {...fs, renameSync: (a, b) => { fs.renameSync(a, b); if (armed && path.basename(b) === 'index.json') { armed = false; cancelled = h.host.runtime.cancel(h.held, {runId}); } }};
  h = harness(t, {syncIo});
  const run = await h.plan([SEND]); runId = run.runId; await h.approve(run); await h.host.settle();
  const g = await h.card();
  h.held = {id: 'member-a', generation: 1, account: {synk_user_id: 'member-a'}, memberHash: h.hash, compartment: 'company', epoch: 0, cut: 0};
  armed = true;
  await h.decide(g);
  assert.equal((await cancelled).ok, true);
  assert.deepEqual([h.acts, h.steps(runId).s1], [[], 'cancelled:CANCELLED']);
});

/* ── GB6 · GB7 ── */
const QUEUE_PLAN = [{stepId: 's1', capability: 'competitors', method: 'act', action: 'read', args: {}}, READ('s2', 'contests', ['s1']), READ('s3', 'market-demand')];
async function queueCase(t, {doneAfter, lookAfter, withAt = true, viaSnapshot = false}) {
  const h = harness(t);
  const run = await h.plan(QUEUE_PLAN);
  const reached = deferred(), gate = deferred();
  h.snaps['market-demand'] = async () => { reached.resolve(); await gate.promise; return {latest: {n: 1}}; };
  await h.approve(run); await reached.promise;
  const at = h.read(run.runId).steps[0].queue.submittedAt;
  h.snaps.competitors = {read: {taskId: 'task-1', items: [{name: 'A'}], ...(withAt ? {at: at + doneAfter} : {})}, state: 'idle', task: null};
  h.clock.skew += lookAfter;
  if (viaSnapshot) await h.call('snapshot');
  const first = h.steps(run.runId);
  gate.resolve(); await h.host.settle();
  return viaSnapshot ? first : h.steps(run.runId);
}
test('GB6: 큐 작업이 대기 한도 120초를 넘겨 끝났으면 늦게 조회해도 큐 단계만 완료하고 뒤 단계는 시작하지 않는다', async t => {
  assert.deepEqual(await queueCase(t, {doneAfter: 130000, lookAfter: 140000}), {s1: 'completed', s2: 'blocked_dependency:STEP_TIMEOUT', s3: 'completed'});
  assert.equal((await queueCase(t, {doneAfter: 120001, lookAfter: 140000})).s2, 'blocked_dependency:STEP_TIMEOUT');
});
test('GB6 경계: 한도 안(정확히 120초 포함)에 끝난 작업은 늦게 조회해도 뒤 단계를 이어 가고, 끝난 시각을 모르면 확인한 시각으로 본다', async t => {
  assert.equal((await queueCase(t, {doneAfter: 120000, lookAfter: 140000})).s2, 'completed');
  assert.equal((await queueCase(t, {doneAfter: 100000, lookAfter: 140000})).s2, 'completed');
  assert.equal((await queueCase(t, {lookAfter: 140000, withAt: false})).s2, 'blocked_dependency:STEP_TIMEOUT');
  assert.equal((await queueCase(t, {lookAfter: 60000, withAt: false})).s2, 'completed');
});
test('GB6 이웃: 화면 조회가 먼저 큐 완료를 적을 때도 같은 한도로 뒤 단계를 닫는다', async t => {
  const got = await queueCase(t, {doneAfter: 130000, lookAfter: 140000, viaSnapshot: true});
  assert.deepEqual([got.s1, got.s2], ['completed', 'blocked_dependency:STEP_TIMEOUT']);
});
for (const [name, hours, look, at, want] of [['25시간 뒤 생긴 결과', 25, 26, true, 'failed:STEP_TIMEOUT'], ['23시간 뒤 생겨 늦게 본 결과', 23, 30, true, 'completed'], ['시각 없는 결과', 25, 26, false, 'completed']]) {
  test(`GB7: 작업 번호 없는 홈페이지 다듬기는 revision.at으로 24시간 한도를 본다: ${name}`, async t => {
    const h = harness(t);
    h.snaps.homepage = {draftRun: {id: 'draft-1', status: 'completed'}, revision: {id: 'rev-1', at: 1}, list: [], running: false};
    const run = await h.plan([{stepId: 's1', capability: 'homepage', method: 'act', action: 'revise', args: {instruction: '첫 화면을 더 밝게'}}]);
    await h.approve(run); await h.host.settle();
    assert.equal(h.steps(run.runId).s1, 'submitted');
    const from = h.read(run.runId).steps[0].queue.submittedAt;
    h.snaps.homepage = {...h.snaps.homepage, revision: {id: 'rev-2', ...(at ? {at: from + hours * HOUR} : {})}};
    h.clock.skew += look * HOUR;
    await h.call('snapshot');
    assert.equal(h.steps(run.runId).s1, want);
  });
}

/* ── GC2 · GC3 · GC9 ── */
/* 다음 wipe.json 쓰기를 여는 순간 hook을 한 번 돌린다 */
const heldIo = state => ({...fsp, open: async (f, ...a) => { if (state.hook && /wipe\.json/.test(path.basename(f))) { const k = state.hook; state.hook = null; await k(); } return fsp.open(f, ...a); }});
test('GC2: 지우기 열쇠를 본 뒤 세대 파일을 쓰는 사이 새 실행이 저장되면 그 열쇠로 지우지 않는다', async t => {
  const state = {hook: null};
  const h = harness(t, {io: heldIo(state)});
  await h.call('cancel', {runId: (await h.plan(null)).runId});
  for (const [scope, comp] of [['compartment', 'company'], ['member', 'personal']]) {
    const w = (await h.call('snapshot')).wipe;
    let made = null;
    state.hook = async () => { made = await h.plan(null, {compartment: comp}); };
    const r = await h.call('wipe', {scope, confirmToken: scope === 'member' ? w.memberToken : w.compartmentToken});
    assert.equal(r.code, 'CHIEF_CONFIRM_TOKEN_INVALID', scope);
    assert.equal(h.read(made.runId, comp).status, 'planning', '새 실행은 남는다');
    assert.equal(fs.existsSync(path.join(h.memberDir, 'wipe.json')), false, '세대도 올리지 않는다');
    assert.deepEqual(fs.readdirSync(h.memberDir).filter(n => n.endsWith('.tmp')), [], '쓰다 만 임시 파일이 남지 않는다');
    assert.equal((await h.call('cancel', {runId: made.runId, compartment: comp})).ok, true, '실행을 이어서 다룰 수 있다');
  }
  // 새로 받은 열쇠로는 지워지고, 다른 공간에 생긴 실행은 공간 하나 지우기를 막지 않는다
  const w = (await h.call('snapshot')).wipe;
  let other = null;
  state.hook = async () => { other = await h.plan(null, {compartment: 'personal'}); };
  assert.equal((await h.call('wipe', {scope: 'compartment', confirmToken: w.compartmentToken})).ok, true);
  assert.equal(h.read(other.runId, 'personal').status, 'planning');
  assert.equal(fs.existsSync(path.join(h.memberDir, 'company', 'index.json')), false);
});
test('GC3: 깨진 지움 기록을 잇는 지우기는 요청한 공간만 세대를 올리고 지움 대기에 넣는다', async t => {
  const h = harness(t), store = h.host.store, file = path.join(h.memberDir, 'wipe.json');
  const kept = await h.plan(null);
  for (const [doc, company] of [[JSON.stringify({personal: 2, company: 5, pending: [], requests: null}), 5], [JSON.stringify({personal: 'x', company: 5, pending: null}), 5], ['{깨짐', 7], ['', 7]]) {
    h.put(kept.runId, r => { r.wipeEpoch = 7; });
    fs.writeFileSync(file, doc);
    store.cut(h.hash); // 앱을 다시 켠 것처럼 메모리 세대를 비운다
    await store.bumpEpoch(h.hash, ['personal'], () => {}, {recoverBroken: true});
    const v = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.deepEqual([v.company, v.pending], [company, ['personal']], doc);
    assert.ok(v.personal >= 1);
  }
  // 이미 회사 공간이 지움 대기였으면 그 대기는 지킨다
  fs.writeFileSync(file, JSON.stringify({personal: 2, company: 5, pending: ['company'], requests: null}));
  store.cut(h.hash);
  const e = await store.bumpEpoch(h.hash, ['personal'], () => {}, {recoverBroken: true});
  assert.deepEqual([e.personal, e.company, [...e.pending].sort()], [3, 5, ['company', 'personal']]);
  // 디스크에 확정하지 못하면 메모리 세대도 그대로다
  await assert.rejects(store.bumpEpoch(h.hash, ['company'], () => { throw Object.assign(new Error('x'), {code: 'AUTH_CHANGED'}); }), {code: 'AUTH_CHANGED'});
  assert.equal(store.epochNow(h.hash, 'company'), 5);
});
test('GC9: 회원 전체 지우기가 일부만 끝나도 이미 넘긴 건수를 알리고, 다시 시도해도 그 건수를 잃지 않는다', async t => {
  const state = {fail: false};
  const io = {...fsp, rm: async (f, o) => { if (state.fail && f.includes(path.sep + 'company' + path.sep)) throw Object.assign(new Error('EBUSY'), {code: 'EBUSY'}); return fsp.rm(f, o); }};
  const h = harness(t, {io});
  const run = await h.plan([{stepId: 's1', capability: 'competitors', method: 'act', action: 'read', args: {}}], {compartment: 'personal'});
  await h.approve(run, {compartment: 'personal'}); await h.host.settle();
  await h.plan(null);
  const wipeAll = async () => h.call('wipe', {scope: 'member', confirmToken: (await h.call('snapshot')).wipe.memberToken});
  state.fail = true;
  const r = await wipeAll();
  assert.deepEqual([r.ok, r.code, r.cleared, r.pending, r.handedOff], [false, 'CHIEF_WIPED', ['personal'], ['company'], 1]);
  assert.equal(r.message, '이미 넘긴 작업 1건은 계속될 수 있습니다.');
  state.fail = false;
  const again = await wipeAll();
  assert.deepEqual([again.ok, again.handedOff], [true, 1]);
  // 다 지운 뒤에는 옛 건수를 다시 말하지 않는다
  assert.equal((await wipeAll()).handedOff, 0);
});

/* ── GC4 · GC5 · GC6: 경계 가드 ── */
/* 링크만 적은 작은 POSIX 파일 체계. realpath는 커널과 같은 차례로 조각을 푼다 */
function posixFs(dirs, links, files = []) {
  const err = code => Object.assign(new Error(code), {code}), all = new Set(['/', ...dirs, ...files]);
  const lstatSync = p => { if (links[p]) return {isSymbolicLink: () => true}; if (all.has(p)) return {isSymbolicLink: () => false}; throw err('ENOENT'); };
  const native = p => {
    let cur = '/', parts = String(p).split('/').filter(Boolean);
    while (parts.length) {
      const seg = parts.shift();
      if (seg === '.') continue;
      if (seg === '..') { cur = path.posix.dirname(cur); continue; }
      const next = path.posix.join(cur, seg);
      if (links[next]) { const to = links[next]; if (to.startsWith('/')) cur = '/'; parts = [...to.split('/').filter(Boolean), ...parts]; continue; }
      lstatSync(next); cur = next;
    }
    return cur;
  };
  return {lstatSync, readlinkSync: p => links[p], realpathSync: Object.assign(p => native(p), {native})};
}
test('GC4: POSIX의 link/../새파일은 링크를 푼 실제 부모로 본다(글자로 접어 허용 안이라고 하지 않는다)', () => {
  const io = posixFs(['/work', '/work/customer', '/work/customer/한글 폴더🙂', '/work/other', '/work/other/sub'],
    {'/work/customer/link': '/work/other/sub', '/work/customer/rel': '../other/sub', '/work/customer/up': 'link/..'}, ['/work/other/old.json']);
  const real = p => S.realOf(p, io, null, {platform: 'linux'});
  assert.equal(real('/work/customer/link/../new.json'), '/work/other/new.json');
  assert.equal(real('/work/customer/link/../old.json'), '/work/other/old.json');
  assert.equal(real('/work/customer/rel/../새 파일.json'), '/work/other/새 파일.json');
  assert.equal(real('/work/customer/up/new.json'), '/work/other/new.json', '링크 대상 안의 ..도 접지 않는다');
  assert.equal(real('/work/customer/한글 폴더🙂/../new.json'), '/work/customer/new.json');
  assert.equal(real('/work/customer//./new/deep.json'), '/work/customer/new/deep.json');
  assert.throws(() => real('/work/customer/없는곳/../new.json'), {code: 'ORIGIN_BOUNDARY_VIOLATION'});
  assert.throws(() => real('상대/경로'), {code: 'ORIGIN_BOUNDARY_VIOLATION'});
});
test('GC4 실제 폴더: 허용 폴더 안 링크 뒤의 ..로 밖의 새 파일을 가리키면 POSIX에서 막는다', {skip: WIN && 'POSIX 전용'}, t => {
  const h = harness(t), other = path.join(h.dir, 'other');
  fs.mkdirSync(path.join(other, 'sub'), {recursive: true});
  fs.symlinkSync(path.join(other, 'sub'), path.join(h.work, 'link'), 'dir');
  assert.throws(() => h.host.assertCustomerBoundary(h.work + '/link/../new.json', {memberHash: h.hash, compartment: 'company', allowedFolders: [h.work]}), {code: 'ORIGIN_BOUNDARY_VIOLATION'});
});
const statIo = table => ({lstatSync: p => { const v = table[p]; if (v === undefined) throw Object.assign(new Error('ENOENT'), {code: 'ENOENT'}); if (typeof v === 'string') throw Object.assign(new Error(v), {code: v}); return {dev: 1n, ino: BigInt(v)}; }});
test('GC5: 대소문자를 구분하는 Windows 폴더에서 personal이 없고 Personal만 있으면 같은 폴더로 보지 않는다', {skip: !WIN && 'Windows 전용'}, () => {
  const a = 'C:\\ud\\personal', b = 'C:\\ud\\Personal', f = b + '\\notes.txt';
  assert.equal(S.inside(a, f, false, statIo({[b]: 1})), false);
  assert.equal(S.inside(a, f, true, statIo({[b]: 1})), false, '다른 폴더인 것이 확실하면 막는 쪽도 안이 아니다');
  assert.equal(S.inside(a, f, false, statIo({[a]: 1, [b]: 1})), true, '대소문자를 가리지 않는 폴더는 같은 폴더다');
  assert.equal(S.inside(a, f, false, statIo({[a]: 1, [b]: 2})), false);
  assert.equal(S.inside(a, f, false, statIo({[a]: 1})), false);
  for (const table of [{}, {[a]: 'EPERM', [b]: 1}, {[a]: 1, [b]: 'EPERM'}]) assert.deepEqual([S.inside(a, f, false, statIo(table)), S.inside(a, f, true, statIo(table))], [false, true], '확인하지 못하면 허용도 하지 않고 막기도 풀지 않는다');
  assert.equal(S.inside(a, a + '\\notes.txt', false, statIo({})), true);
  assert.equal(S.inside(a, 'C:\\ud\\personal2\\x', true, statIo({})), false);
});
test('GC5 실제 폴더: 대소문자를 구분하는 폴더의 Personal은 개인 공간이 아니다', {skip: !WIN && 'Windows 전용'}, t => {
  const h = harness(t);
  fs.mkdirSync(h.memberDir, {recursive: true});
  try { execFileSync('fsutil.exe', ['file', 'setCaseSensitiveInfo', h.memberDir, 'enable'], {stdio: 'pipe', windowsHide: true}); } catch { t.skip('이 PC에서 대소문자 구분 폴더를 만들 수 없다'); return; }
  fs.mkdirSync(path.join(h.memberDir, 'Personal'));
  fs.writeFileSync(path.join(h.memberDir, 'Personal', 'notes.txt'), 'x');
  assert.throws(() => h.host.assertCustomerBoundary(path.join(h.memberDir, 'Personal', 'notes.txt'), {memberHash: h.hash, compartment: 'personal'}), {code: 'ORIGIN_BOUNDARY_VIOLATION'});
});
test('GC6: 허용하지 않은 네트워크 공유를 가리키는 폴더 링크는 공유를 조회하기 전에 막는다', {skip: !WIN && 'Windows 전용'}, t => {
  const touched = [], links = new Map();
  const isRemote = p => /^\\\\(?!\?\\)/.test(p);
  const through = p => [...links.keys()].some(k => p.toLowerCase().startsWith(k.toLowerCase() + '\\'));
  const see = p => { if (isRemote(p) || through(p)) touched.push(p); };
  const dirStat = fs.lstatSync(os.tmpdir(), {bigint: true});
  const native = p => { see(p); if (isRemote(p)) return p; if (links.has(p)) { touched.push(p); return links.get(p); } return fs.realpathSync.native(p); };
  const syncIo = {...fs, readlinkSync: p => links.get(p) ?? fs.readlinkSync(p), realpathSync: Object.assign(p => native(p), {native}),
    lstatSync: (p, o) => { see(p); if (links.has(p)) return {isSymbolicLink: () => true, isDirectory: () => false, isFile: () => false}; return isRemote(p) ? dirStat : fs.lstatSync(p, o); }};
  const h = harness(t, {syncIo});
  const work = fs.realpathSync.native(h.work), link = path.join(work, '공유');
  const guard = (p, allowedFolders) => h.host.assertCustomerBoundary(p, {memberHash: h.hash, compartment: 'company', allowedFolders});
  for (const to of ['\\\\evil\\share\\문서', '\\\\?\\UNC\\evil\\share\\문서', '//evil/share']) {
    links.set(link, to);
    for (const p of [link, path.join(link, '보고서.txt'), path.join(link, '을')]) {
      touched.length = 0;
      assert.throws(() => guard(p, [work]), {code: 'ORIGIN_BOUNDARY_VIOLATION'}, to + ' ' + p);
      assert.deepEqual(touched, [], '공유에 닿지 않는다: ' + to);
    }
  }
  links.set(link, '\\\\nas\\회사\\문서');
  // 그 공유를 허용했거나, 손님이 공유로 이어진 링크 폴더를 작업 폴더로 골랐으면 쓸 수 있다
  assert.equal(guard(path.join(link, '보고서.txt'), [work, '\\\\nas\\회사\\문서']), '\\\\nas\\회사\\문서\\보고서.txt');
  assert.equal(guard(path.join(link, '보고서.txt'), [link]), '\\\\nas\\회사\\문서\\보고서.txt');
  assert.throws(() => guard(path.join(link, '보고서.txt'), [work, '\\\\nas\\다른공유']), {code: 'ORIGIN_BOUNDARY_VIOLATION'});
});
test('GC6 이웃: 허용 폴더 안의 로컬 정션과 끊어진 정션은 예전처럼 실제 자리로 판정한다', {skip: !WIN && 'Windows 전용'}, t => {
  const h = harness(t), o = {memberHash: h.hash, compartment: 'company', allowedFolders: [h.work]};
  fs.mkdirSync(path.join(h.work, '안쪽')); fs.mkdirSync(path.join(h.dir, '밖'));
  fs.symlinkSync(path.join(h.work, '안쪽'), path.join(h.work, 'in'), 'junction');
  fs.symlinkSync(path.join(h.dir, '밖'), path.join(h.work, 'out'), 'junction');
  assert.equal(h.host.assertCustomerBoundary(path.join(h.work, 'in', '새 파일🙂.txt'), o), path.join(fs.realpathSync.native(h.work), '안쪽', '새 파일🙂.txt'));
  assert.throws(() => h.host.assertCustomerBoundary(path.join(h.work, 'out', 'a.txt'), o), {code: 'ORIGIN_BOUNDARY_VIOLATION'});
  fs.rmdirSync(path.join(h.dir, '밖'));
  assert.throws(() => h.host.assertCustomerBoundary(path.join(h.work, 'out', 'a.txt'), o), {code: 'ORIGIN_BOUNDARY_VIOLATION'});
});

/* ── GC7 · GC8 ── */
async function finished(h, template = 'ch-research-brief') {
  const run = await h.plan(null, {template}); await h.approve(run); await h.host.settle();
  assert.equal(h.read(run.runId).status, 'completed');
  return run;
}
test('GC7: 첫 열기에서 원장 쓰기만 실패해도 다시 열면 완료 집계에 한 번 들어간다', async t => {
  let failIndex = false;
  const syncIo = {...fs, renameSync: (a, b) => { if (failIndex && path.basename(b) === 'index.json') throw Object.assign(new Error('ENOSPC'), {code: 'ENOSPC'}); return fs.renameSync(a, b); }};
  const h = harness(t, {syncIo});
  const run = await finished(h), open = () => h.call('recordReviewMetrics', {runId: run.runId, event: 'opened_artifact'});
  failIndex = true;
  assert.equal((await open()).code, 'STORAGE');
  assert.equal(h.index().completedEvents.length, 0);
  assert.equal(h.read(run.runId).metrics.opened, true, '실행 파일은 먼저 적혔다');
  failIndex = false;
  assert.equal((await open()).counted, true);
  assert.equal((await open()).counted, false);
  assert.equal((await h.call('recordReviewMetrics', {runId: run.runId, event: 'adopted_without_edit', humanEditMinutes: 0})).counted, false);
  assert.equal((await h.call('snapshot')).aggregates.completed14, 1);
  // 14일 창이 지난 뒤 다시 열어도 두 번 세지 않는다
  h.clock.skew += 20 * 24 * HOUR;
  assert.equal((await open()).counted, false);
});
test('GC8: 반올림하면 0이 되는 수정 시간을 적은 실행은 나중에 온 0분으로 수정 0회가 되지 않는다', async t => {
  const h = harness(t);
  const adopt = (runId, m) => h.call('recordReviewMetrics', {runId, event: 'adopted_without_edit', ...(m === undefined ? {} : {humanEditMinutes: m})});
  for (const [first, zero] of [[0.004, false], [Number.MIN_VALUE, false], [0.005, false], [0, true], [undefined, true]]) {
    const run = await finished(h);
    assert.equal((await adopt(run.runId, first)).ok, true);
    assert.equal((await adopt(run.runId, 0)).run.metrics.zeroEdit, zero, String(first));
    assert.equal((await h.call('exportBenchmarkDraft', {runId: run.runId})).draft.수정0회, zero, String(first));
  }
  const run = await finished(h);
  assert.equal((await h.call('recordReviewMetrics', {runId: run.runId, event: 'opened_artifact', humanEditMinutes: 0.004})).ok, true);
  assert.equal((await adopt(run.runId, 0)).run.metrics.zeroEdit, false, '열기와 함께 온 수정 시간도 고친 것이다');
});

/* ── F5 ── */
const BANNED = /[·—–]|Claude\s*Code|지휘|관문|불가역|오케스트레이터|플래너|벤치마크|토큰|모티프|칸/u;
test('F5: 핵심 결론은 단계 요약을 잇지 않고 무엇부터 하면 되는지 말하는 한 문장이다', async t => {
  const step = (capability, action, res) => { const s = {capability, action, method: action ? 'act' : 'snapshot', departmentId: 'd', status: 'completed'}; s.result = {summary: R.summarize(s, res), fact: R.factOf(s, res)}; return s; };
  const say = (...steps) => R.briefOf({steps}).conclusion;
  const mail = n => step('auto-reply', null, {pendingCount: n}), items = n => ({read: {items: Array.from({length: n}, (_, i) => ({name: 'A·B — ' + i, title: '공고 🙂 ' + i}))}});
  assert.equal(say(mail(3), step('competitors', null, items(2)), step('contests', null, items(12))),
    '답장 초안 3건이 확인을 기다리고 있으니 답장부터 챙기시고, 공모전 후보 12건과 경쟁사 2곳도 이어서 살펴보시면 됩니다.');
  assert.equal(say(mail(0), step('competitors', null, items(2))), '경쟁사 2곳의 최근 기록이 모였으니 바뀐 가격과 조건을 견줘 보시면 됩니다.');
  assert.equal(say(mail(0), step('contests', null, items(0))), '지금은 새로 챙기실 답장 초안과 공모전 후보가 없습니다.');
  assert.equal(say(step('auto-reply', 'check-now', {found: 2, drafted: 2}), mail(2)).match(/초안/g).length, 1, '같은 초안을 두 번 말하지 않는다');
  assert.equal(say(), '부탁하신 일을 모두 마쳤으니 결과를 열어 확인하시면 됩니다.');
  assert.equal(say(step('harness-clean', 'scan', {orphans: ['a', 'b', 'c']})), '안 쓰는 것으로 보이는 파일 3개를 찾았으니 정말 지워도 되는지 확인하시면 됩니다.');
  // 앞 판 저장본처럼 셈이 없는 단계도 문장이 된다
  assert.equal(say({capability: 'contests', action: null, status: 'completed', result: {summary: '공모전 후보 2건'}}), '지원해 볼 만한 공모전 후보가 있으니 마감이 가까운 공고부터 고르시면 됩니다.');
  const all = Object.entries(P.CHIEF_ACTION_TABLE).flatMap(([cap, v]) => [[cap, null], ...Object.keys(v.act).map(a => [cap, a])]);
  const weird = [{}, null, {pendingCount: -1, read: {items: 'x'}}, {pendingCount: 99999, drafted: 99999, read: {...items(500).read, options: [1], kits: []}, latest: {rows: [1]}, orphans: [1], scan: {orphans: []}, list: []}];
  for (const a of all) for (const b of all) for (const res of weird) {
    const text = say(step(...a, res), step(...b, res)), where = JSON.stringify([a, b]) + text;
    assert.doesNotMatch(text, BANNED, where);
    assert.match(text, /^[^.]{10,140}니다\.$/u, where);
    assert.doesNotMatch(text, /개[을이과]|[건곳안][를가와](?=\s)|[보료][을이과](?=\s)/u, where);
    assert.doesNotMatch(text, /null|undefined|NaN|-\d|\s{2}|\s[,.]/, where);
  }
  // 실제 실행이 만든 결론도 같은 길을 지난다
  const h = harness(t);
  const run = await finished(h, 'ch-morning-triage');
  const s = await h.call('snapshot');
  assert.equal(s.recent.find(r => r.runId === run.runId).brief.conclusion, '답장 초안 1건이 확인을 기다리고 있으니 답장부터 챙기시고, 공모전 후보 2건과 경쟁사 1곳도 이어서 살펴보시면 됩니다.');
});

test('GE6: 이미 고른 시안을 다시 고르라고 권하지 않고, 고르기 전이면 권한다', () => {
  const step = (capability, action) => ({capability, action, method: action ? 'act' : 'snapshot', departmentId: 'd', status: 'completed', result: {summary: ''}});
  const PICK = '브랜딩 시안 방에서 시안을 고릅니다';
  assert.ok(!R.briefOf({steps: [step('branding', 'generate'), step('branding', 'select')]}).checklist.includes(PICK));
  assert.ok(R.briefOf({steps: [step('branding', 'generate')]}).checklist.includes(PICK));
});
test('GC8 이웃: 고쳐 쓴 실행은 화면 조회에도 고쳤다고 남아 앱을 다시 켜도 단추가 되살아나지 않는다', async t => {
  const h = harness(t), run = await finished(h);
  assert.equal(run.metrics?.edited ?? false, false);
  const r = await h.call('recordReviewMetrics', {runId: run.runId, event: 'edited', humanEditMinutes: 1.5});
  assert.equal(r.run.metrics.edited, true);
  assert.equal((await h.call('snapshot')).recent.find(x => x.runId === run.runId).metrics.edited, true);
});
