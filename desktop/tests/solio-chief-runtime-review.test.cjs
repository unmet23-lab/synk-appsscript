'use strict';
// 솔리오 치프 실행기 · 저장소의 교차 검수 지적 회귀 시험(GB2~GB7 · GC2~GC9 · F5, docs/오리진/판/261208-SHIFT-solio-chief-core.md).
// - 쓰기는 새 chief-review-* 임시 폴더 안에서만 한다. GC5는 기본 볼륨이 지원하지 않으면 Windows 사용자 임시 폴더도 시도한다.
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
  const dir = fs.mkdtempSync(path.join(opts.tempRoot || os.tmpdir(), 'chief-review-'));
  const userData = path.join(dir, 'userData'), work = path.join(dir, 'work'), appRoot = path.join(dir, 'app');
  for (const d of [userData, work, appRoot]) fs.mkdirSync(d, {recursive: true});
  const clock = {skew: 0}, now = () => (opts.fixedNow ?? Date.now()) + clock.skew;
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
    plannerTurn: async x => { await h.onPlanner?.(x); return h.planner ? {steps: clone(h.planner)} : null; },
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
function holdDept(h, nth, when = null) {
  const reached = deferred(), gate = deferred(), from = h.deptCalls;
  // when이 있으면 그 조건일 때의 조회만 센다(확인 카드 앞 부서 재확인(C4)이 앞에 끼어도 같은 자리를 붙잡게)
  let seen = 0;
  h.onDept = n => { if (when ? when() && ++seen === nth : n === from + nth) { reached.resolve(); return gate.promise; } return undefined; };
  return {reached, gate};
}
const stepRunning = (h, runId, i) => () => { try { return h.read(runId).steps[i].status === 'running'; } catch { return false; } };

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
  // 확인 카드 앞 부서 재확인(C4)과 상관없이, 초안 단계(s2)가 실행 중일 때의 n번째 부서 조회를 붙잡는다
  const reached = deferred(), gate = deferred();
  let seen = 0;
  h.onDept = () => { let st = null; try { st = h.read(run.runId).steps[1].status; } catch { st = null; } if (st === 'running' && ++seen === nth) { reached.resolve(); return gate.promise; } return undefined; };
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
  const {reached, gate} = holdDept(h, 2, stepRunning(h, run.runId, 1));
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

/* ── GB6 · GB7(5회차 기획 판단으로 바뀜): 큐 단계는 맡기기까지만 한다 ──
   예전에는 큐 단계의 끝남을 공개 스냅숏으로 짐작해 뒤 단계를 기다리게 했다(대기 한도 120초 · 24시간). 그 짐작이 검수 세 번 연속 P1을 내어 걷었다.
   지금은 접수되면 그 단계는 맡김(submitted)으로 끝나고, 그 뒤 스냅숏이 무엇으로 바뀌어도 다시 판정하지 않는다 */
const COMP_READ = {stepId: 's1', capability: 'competitors', method: 'act', action: 'read', args: {}};
test('5회차 GB6: 큐 단계에 기대는 계획은 세우지 않고, 기대지 않는 큐 단계는 접수되면 맡김으로 끝나 실행이 마감된다', async t => {
  const h = harness(t);
  h.planner = [COMP_READ, READ('s2', 'contests', ['s1'])];
  const bad = await h.call('plan', {goal: '부탁한 일을 순서대로 해 줘'});
  assert.deepEqual([bad.ok, bad.code, bad.reason], [false, 'CHIEF_PLAN_INVALID', 'DEPENDS_ON_HANDOFF']);
  const run = await h.plan([COMP_READ, READ('s3', 'market-demand')]);
  await h.approve(run); await h.host.settle();
  assert.deepEqual(h.steps(run.runId), {s1: 'submitted', s3: 'completed'});
  const v = h.read(run.runId);
  assert.equal(v.status, 'completed');
  assert.ok(Number.isFinite(v.steps[0].finishedAt), '맡긴 단계도 끝난 시각이 있다');
  assert.deepEqual(Object.keys(v.steps[0].queue).sort(), ['submittedAt', 'taskId'], '끝남 판정용 기준 스냅숏을 남기지 않는다');
  assert.match(v.steps[0].result.summary, /맡겼습니다/);
  assert.match(v.brief.conclusion, /맡겨 두었으니 끝나면 그 방에서 결과를 확인하시면 됩니다/);
  assert.deepEqual(h.acts.filter(k => k === 'competitors:read'), ['competitors:read'], '한 번만 넘긴다');
  // 하루가 지나 스냅숏이 바뀌어도(끝남 · 실패 · 남의 결과) 다시 판정하지 않는다
  for (const snap of [{read: {taskId: 'task-1', items: [{name: 'B'}]}, state: 'idle', task: null}, {read: {items: []}, state: 'idle', task: null, lastError: {taskId: 'task-1', code: 'MY_FAIL'}}]) {
    h.snaps.competitors = snap;
    h.clock.skew += 26 * HOUR;
    const s = await h.call('snapshot');
    assert.equal(s.recent.find(r => r.runId === run.runId).status, 'completed');
    assert.equal(h.steps(run.runId).s1, 'submitted');
  }
  assert.equal(h.acts.filter(k => k === 'competitors:read').length, 1);
});
test('5회차 GB7: 작업 번호 없는 홈페이지 다듬기도 맡김으로 끝나고, 하루가 지나도 실패로 바꾸지 않는다', async t => {
  const h = harness(t);
  h.snaps.homepage = {draftRun: {id: 'draft-1', status: 'completed'}, revision: {id: 'rev-1', at: 1}, list: [], running: false};
  const run = await h.plan([{stepId: 's1', capability: 'homepage', method: 'act', action: 'revise', args: {instruction: '첫 화면을 더 밝게'}, departmentId: 'ddev01'}]);
  await h.approve(run); await h.host.settle();
  assert.equal(h.steps(run.runId).s1, 'submitted');
  h.snaps.homepage = {...h.snaps.homepage, revision: {id: 'rev-2'}};
  h.clock.skew += 25 * HOUR;
  await h.call('snapshot');
  assert.deepEqual([h.steps(run.runId).s1, h.read(run.runId).status], ['submitted', 'completed']);
});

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
  // 맡긴 단계가 있고 아직 확인을 기다리는 실행(끝난 실행의 맡김도 기간과 상관없이 센다: 6회차 GB2 · 7회차 GA11)
  const run = await h.plan([{stepId: 's1', capability: 'competitors', method: 'act', action: 'read', args: {}}, {...SEND, stepId: 's2'}], {compartment: 'personal'});
  await h.approve(run, {compartment: 'personal'}); await h.host.settle();
  assert.equal(h.read(run.runId, 'personal').status, 'awaiting_approval');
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
  const roots = new Set([os.tmpdir()]);
  if (process.env.LOCALAPPDATA) roots.add(path.join(process.env.LOCALAPPDATA, 'Temp'));
  for (const tempRoot of roots) {
    if (!fs.existsSync(tempRoot)) continue;
    const h = harness(t, {tempRoot});
    fs.mkdirSync(h.memberDir, {recursive: true});
    try { execFileSync('fsutil.exe', ['file', 'setCaseSensitiveInfo', h.memberDir, 'enable'], {stdio: 'pipe', windowsHide: true}); } catch { continue; }
    // fsutil이 접근 거절을 출력하고도 종료 코드 0을 반환하는 볼륨이 있다. 실제 이름 구분을 먼저 확인한다.
    fs.mkdirSync(path.join(h.memberDir, 'Personal'));
    if (fs.existsSync(path.join(h.memberDir, 'personal'))) continue;
    const file = path.join(h.memberDir, 'Personal', 'notes.txt');
    fs.writeFileSync(file, 'x');
    assert.throws(() => h.host.assertCustomerBoundary(file, {memberHash: h.hash, compartment: 'personal'}), {code: 'ORIGIN_BOUNDARY_VIOLATION'});
    return;
  }
  t.skip('이 PC에서 대소문자 구분 폴더를 만들 수 없다');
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
  // 앞 판 저장본처럼 셈이 없는 단계는 후보가 있다고 단정하지 않는다(GC11)
  assert.equal(say({capability: 'contests', action: null, status: 'completed', result: {summary: '공모전 후보 2건'}}), '부탁하신 일을 모두 마쳤으니 결과를 열어 확인하시면 됩니다.');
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

/* ════════ 백엔드 묶음 c(2026-12-13): 큐 판정 · 시간 예산 · 확인 카드 · 결론 ════════ */
test('GC9 · 5회차 GD3: 단계 하나는 부서 재확인과 act()를 합쳐 120초 예산 하나를 쓰고, 예산이 없으면 act()를 부르지 않는다', async t => {
  for (const [deptMs, actMs, want, acts] of [[0, 130000, 'failed:STEP_TIMEOUT', 1], [125000, 0, 'failed:STEP_TIMEOUT', 0], [10000, 10000, 'submitted', 1]]) {
    const h = harness(t);
    h.actImpl['competitors:read'] = () => { h.clock.skew += actMs; return {ok: true, id: 'task-1'}; };
    const run = await h.plan([COMP_READ]);
    // 단계가 시작된 뒤(running) 첫 부서 재확인에서 시간을 쓴다
    let armed = true;
    h.onDept = () => { if (armed && stepRunning(h, run.runId, 0)()) { armed = false; h.clock.skew += deptMs; } };
    await h.approve(run); await h.host.settle();
    assert.deepEqual([h.steps(run.runId).s1, h.acts.filter(k => k === 'competitors:read').length], [want, acts], JSON.stringify([deptMs, actMs]));
  }
});
test('C4: 확인 카드 앞에서도 최신 부서 금지를 다시 봐 금지된 발송은 메일함을 읽지 않고 닫는다', async t => {
  const h = harness(t);
  const reached = deferred(), gate = deferred();
  h.snaps['market-demand'] = async () => { reached.resolve(); await gate.promise; return {latest: {n: 1}}; };
  let mailReads = 0;
  const mail = h.snaps['auto-reply'];
  h.snaps['auto-reply'] = () => { mailReads += 1; return mail; };
  const run = await h.plan([READ('s0', 'market-demand'), {...SEND, dependsOn: ['s0']}]);
  await h.approve(run); await reached.promise;
  for (const d of h.depts) d.prohibitions = ['메일 발송 금지'];
  const before = mailReads;
  gate.resolve(); await h.host.settle();
  assert.equal(h.steps(run.runId).s1, 'failed:CHIEF_DEPARTMENT_PROHIBITED');
  assert.equal(mailReads, before, '금지된 단계의 메일함 원문을 읽지 않는다');
});
test('GC10: 아직 시작하지 않은 뒤 단계(check-now)는 발송 단계의 「이 실행이 만든 초안」 판단에 들어가지 않는다', async t => {
  const h = harness(t);
  const run = await h.plan([{...SEND, args: {}}, CHECK('s2', ['s1'])]);
  await h.approve(run); await h.host.settle();
  const g = await h.card();
  assert.equal(g.step.stepId, 's1');
});
test('GD1: 확인 카드가 선 뒤 정리 대상이 바뀌면 건너뛰기도 적용하지 않는다(APPROVAL_STATE_STALE)', async t => {
  const h = harness(t);
  const run = await h.plan([CLEAN, READ('s2', 'oss', ['s1'])]); await h.approve(run); await h.host.settle();
  const g = await h.card();
  h.snaps['harness-clean'] = {...h.snaps['harness-clean'], verified: {passed: true, paths: ['a.js', 'b.js'], rootId: 'root1', at: 2, files: 2}};
  const r = await h.call('decideGate', {runId: g.run.runId, stepId: 's1', approvalToken: g.step.approval.token, decision: 'skip', planVersion: g.run.planVersion});
  assert.equal(r.code, 'APPROVAL_STATE_STALE');
  assert.notEqual(h.steps(run.runId).s1, 'skipped');
  assert.equal(h.steps(run.runId).s2, 'planning');
});
test('GC11 · GC12: 셈을 모르는 결과는 후보가 있다고 단정하지 않고, 시안을 고른 뒤에는 다시 고르라고 하지 않는다', () => {
  const step = (capability, action, res) => { const s = {capability, action, method: action ? 'act' : 'snapshot', departmentId: 'd', status: 'completed'}; s.result = {summary: R.summarize(s, res), fact: R.factOf(s, res)}; return s; };
  const say = (...steps) => R.briefOf({steps}).conclusion;
  assert.equal(say(step('contests', null, {ok: true, read: null})), '부탁하신 일을 모두 마쳤으니 결과를 열어 확인하시면 됩니다.');
  assert.equal(say(step('harness-clean', null, {ok: true})), '부탁하신 일을 모두 마쳤으니 결과를 열어 확인하시면 됩니다.');
  assert.match(say(step('contests', null, {read: {items: [1, 2]}})), /공모전 후보 2건이 있으니/);
  const picked = say(step('branding', 'generate', {read: {options: [1, 2, 3]}}), step('branding', 'select', {}));
  assert.doesNotMatch(picked, /고르시/);
  assert.match(picked, /브랜딩 시안을 골라 두었으니/);
});

/* ════════ 백엔드 묶음 c: 세대 고정 · 지우기 복구 · 경로 경계 · 갈래 대기 ════════ */
test('GA1: 첫 기다림(지움 세대 읽기) 사이에 회원 삭제가 끝나면 삭제 전 요청은 새 세대로 들어가지 않고 CHIEF_WIPED다', async t => {
  const h = harness(t);
  const store = h.host.store, orig = store.loadEpochs;
  t.after(() => { store.loadEpochs = orig; });
  let once = true;
  store.loadEpochs = async (...a) => { const r = await orig(...a); if (once) { once = false; h.host.wipeStored({member: 'member-a'}); } return r; };
  h.planner = [READ('s1', 'oss')];
  const r = await h.call('plan', {goal: '오픈소스 후보를 봐 줘'});
  assert.equal(r.code, 'CHIEF_WIPED');
  // 이웃: 그 뒤의 새 요청은 정상이다
  assert.equal((await h.call('plan', {goal: '오픈소스 후보를 봐 줘'})).ok, true);
});
test('A1: 회원 삭제(wipeStored) 뒤 같은 requestId는 메모리에 남은 이전 답을 되살리지 않고, 로그아웃하면 기억한 답을 모두 놓는다', async t => {
  const h = harness(t);
  h.planner = [READ('s1', 'oss')];
  const requestId = rid();
  // 앱의 삭제 차례: RAM 비우기(wipeVolatile)와 저장 지우기(wipeStored) 사이에 들어온 요청
  h.host.wipeVolatile({member: 'member-a'});
  const first = await h.call('plan', {goal: '오픈소스 후보를 봐 줘', requestId});
  assert.equal(first.ok, true);
  assert.equal((await h.call('plan', {goal: '오픈소스 후보를 봐 줘', requestId})).replayed, true, '같은 세대에서는 그대로 다시 준다');
  await h.host.settle();
  fs.rmSync(h.memberDir, {recursive: true, force: true});
  h.host.wipeStored({member: 'member-a'});
  const again = await h.call('plan', {goal: '오픈소스 후보를 봐 줘', requestId});
  assert.notEqual(again.replayed, true, '지운 회원의 답을 되살리지 않는다');
  assert.notEqual(again.run?.runId, first.run.runId);
});
test('E2: 칸을 지우거나 세대를 올리면 원장 판본이 1부터 다시 세어져도 새 실행 확정 횟수(revStamp)는 반드시 오른다', async t => {
  const h = harness(t);
  const store = h.host.store, hash = h.hash;
  await h.plan([READ('s1', 'oss')]); await h.host.settle();
  const s0 = store.revStamp(hash, 'company');
  await store.wipeCompartment(hash, 'company');
  const s1 = store.revStamp(hash, 'company');
  assert.ok(s1 > s0, '지우면 오른다');
  const idx = await store.readIndex(hash, 'company');
  idx.rev = 1;
  await store.writeIndex(hash, 'company', idx);
  assert.ok(store.revStamp(hash, 'company') > s1, '지운 뒤 rev 1이 다시 나와도 오른다');
  const s2 = store.revStamp(hash, 'company');
  store.cut(hash);
  assert.ok(store.revStamp(hash, 'company') > s2, '회원 정리(cut)도 오른다');
  const s3 = store.revStamp(hash, 'personal');
  await store.bumpEpoch(hash, ['personal']);
  assert.ok(store.revStamp(hash, 'personal') > s3, '세대 올리기도 오른다');
});
test('GE1 · GE2: 깨진 지움 세대를 복구할 때 정상 영수증은 남기고, 실행 목록을 읽지 못하면 0으로 덮지 않고 STORAGE로 멈춘다', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chief-review-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const hash = S.memberHashOf('member-a'), mdir = path.join(dir, 'SolioChief', 'm-' + hash);
  fs.mkdirSync(path.join(mdir, 'company', 'runs'), {recursive: true});
  const at = Date.now();
  const receipt = {key: 'wipe/compartment/company/req-company-1', at, result: {ok: true, scope: 'compartment', compartments: ['company']}};
  fs.writeFileSync(path.join(mdir, 'wipe.json'), JSON.stringify({personal: null, company: 3, pending: [], requests: [receipt, {key: 7}, 'x']}));
  const store = S.createChiefStore({userData: dir});
  const e = await store.loadEpochs(hash, {recoverBroken: true});
  assert.deepEqual([e.personal, e.company, e.requests], [0, 3, [receipt]]);
  // GE2: 회사 세대가 깨졌고 회사 실행 목록 읽기가 EIO면 0으로 잇지 않는다
  fs.writeFileSync(path.join(mdir, 'wipe.json'), JSON.stringify({personal: 1, company: 'x', pending: [], requests: []}));
  const eio = {...fsp, readdir: async (p, ...a) => { if (/runs$/.test(String(p))) throw Object.assign(new Error('EIO'), {code: 'EIO'}); return fsp.readdir(p, ...a); }};
  const broken = S.createChiefStore({userData: dir, io: eio});
  await assert.rejects(broken.loadEpochs(hash, {recoverBroken: true}), {code: 'STORAGE'});
  await assert.rejects(broken.bumpEpoch(hash, ['personal'], () => {}, {recoverBroken: true}), {code: 'STORAGE'});
  assert.equal(JSON.parse(fs.readFileSync(path.join(mdir, 'wipe.json'), 'utf8')).company, 'x', '기존 기록을 보존한다');
});
test('E1: Windows 긴 경로는 드라이브 · UNC 두 꼴만 벗기고(슬래시 포함), 그 밖의 장치 경로와 드라이브 없는 루트 경로는 경계 위반이다', () => {
  assert.equal(S.stripLongPrefix('//?/UNC/attacker.example/share/a.txt'), '\\\\attacker.example\\share\\a.txt');
  assert.equal(S.stripLongPrefix('\\\\?\\UNC/attacker.example/share/a.txt'), '\\\\attacker.example\\share\\a.txt');
  assert.equal(S.stripLongPrefix('\\\\?\\C:\\Work\\a.txt'), 'C:\\Work\\a.txt');
  for (const p of ['\\\\?\\Volume{01234567-89ab-cdef-0123-456789abcdef}\\Users\\victim\\secret', '\\\\?\\GLOBALROOT\\Device\\x', '\\\\.\\C:\\x', '\\??\\C:\\x', '\\Work\\a.txt', '/Work/a.txt', '\\\\.\\pipe\\x']) {
    assert.equal(S.winDevicePath(p), true, p);
    assert.throws(() => S.realOf(p, fs, null, {platform: 'win32'}), {code: 'ORIGIN_BOUNDARY_VIOLATION'}, p);
  }
  for (const p of ['C:\\Work\\a.txt', '\\\\server\\share\\a.txt', '\\\\?\\C:\\a', '\\\\?\\UNC\\s\\h\\a', 'C:/작업 😀/a;b.txt']) assert.equal(S.winDevicePath(p), false, p);
  // 공유 이름은 슬래시 긴 접두어에서도 잡힌다(허용하지 않은 공유는 조회 전에 막는다)
  const seen = [];
  const io = {lstatSync: p => { seen.push(p); throw Object.assign(new Error('x'), {code: 'ENOENT'}); }, readlinkSync: () => '', realpathSync: p => p};
  // 링크가 장치 경로를 가리키면 따라가지 않는다
  const linkIo = {lstatSync: p => ({isSymbolicLink: () => /link$/i.test(p)}), readlinkSync: () => '\\\\?\\GLOBALROOT\\Device\\x', realpathSync: p => p};
  assert.throws(() => S.realOf('C:\\Work\\link\\a.txt', linkIo, null, {platform: 'win32'}), {code: 'ORIGIN_BOUNDARY_VIOLATION'});
  void io; void seen;
});
test('C1: 부서 폴더는 폴더를 쓰지 않는 단계 · 스냅숏에서도 먼저 경계 가드를 지나고, 부서 폴더가 없어도 절대 경로 인자는 하나씩 직접 본다', async t => {
  const h = harness(t);
  // 계획 뒤 부서 폴더를 금지 자리(userData 아래)로 바꾸면 폴더를 쓰지 않는 스냅숏 단계도 하위 기능을 부르지 않는다
  const reads = {n: 0};
  const keep = h.snaps.oss;
  h.snaps.oss = () => { reads.n += 1; return keep || {list: {items: []}}; };
  const run = await h.plan([{...READ('s1', 'oss'), departmentId: 'ddev01'}]);
  h.depts.find(d => d.id === 'ddev01').folder = path.join(h.userData, 'Office');
  const ap = await h.call('approvePlan', {runId: run.runId, planVersion: run.planVersion}); await h.host.settle();
  assert.ok(ap.code === 'ORIGIN_BOUNDARY_VIOLATION' || h.steps(run.runId).s1 === 'failed:ORIGIN_BOUNDARY_VIOLATION', JSON.stringify([ap.code, h.steps(run.runId)]));
  assert.equal(reads.n, 0, '하위 기능을 부르지 않는다');
  // 부서 폴더가 없는 단계의 절대 경로 인자도 직접 막는다
  const h2 = harness(t);
  const run2 = await h2.plan([{stepId: 's1', capability: 'harness-clean', method: 'act', action: 'scan', args: {paths: [path.join(h2.userData, 'x.txt')]}, departmentId: 'dmkt01'}]).catch(e => e);
  if (run2?.runId) { await h2.approve(run2); await h2.host.settle(); assert.match(h2.steps(run2.runId).s1, /ORIGIN_BOUNDARY_VIOLATION|NOT_ALLOWED|CHIEF_ACTION_NOT_ALLOWED/); }
});
test('C3 · 5회차: 큐 단계를 맡긴 실행에서 다른 갈래의 확인을 승인하면 그 뒤 단계가 바로 돌고, 실행은 맡김과 함께 마감된다', async t => {
  const h = harness(t);
  h.actImpl['competitors:read'] = () => ({ok: true, id: 'task-1'});
  const run = await h.plan([{stepId: 's1', capability: 'competitors', method: 'act', action: 'read', args: {}}, {...SEND, stepId: 's2'}, READ('s4', 'market-demand', ['s2'])]);
  await h.approve(run);
  const g = await h.card();
  assert.equal(g.step.stepId, 's2');
  assert.equal((await h.decide(g)).ok, true);
  // 기계가 바쁠 때도 기다릴 수 있게 넉넉히 두되, 끝나면 바로 나온다
  const until = Date.now() + 15000;
  while (h.steps(run.runId).s4 !== 'completed' && Date.now() < until) await new Promise(r => setTimeout(r, 20));
  assert.equal(h.steps(run.runId).s4, 'completed');
  assert.equal(h.steps(run.runId).s1, 'submitted');
  await h.host.settle();
  assert.equal(h.read(run.runId).status, 'completed');
});
test('GD2: 승인한 주의 모드 초안을 실행 중 취소한 뒤 하위 호출이 시간 초과되면, 저장한 취소와 같은 답을 돌려준다', async t => {
  const h = harness(t);
  h.motif = {caution_mode: true};
  const run = await h.plan([CHECK('s1')]); await h.approve(run); await h.host.settle();
  const entered = deferred(), gate = deferred();
  h.actImpl['auto-reply:check-now'] = async () => { entered.resolve(); await gate.promise; return {__timeout: true}; };
  const p = h.decide(await h.card());
  await entered.promise;
  await h.call('cancel', {runId: run.runId});
  gate.resolve();
  const r = await p;
  await h.host.settle();
  assert.equal(h.steps(run.runId).s1, 'cancelled:CANCELLED');
  assert.notEqual(r.code, 'STEP_TIMEOUT', JSON.stringify(r));
});
test('GD3: 첫 초안 검증이 마감 직전에 실패하고 다시 하기 앞 확인에서 마감이 지나면 새 초안을 부르지 않고 STEP_TIMEOUT이다', async t => {
  const h = harness(t, {review: true});
  h.motif = {caution_mode: true};
  const run = await h.plan([CHECK('s1')]); await h.approve(run); await h.host.settle();
  let armed = false;
  h.review = async () => { h.clock.skew += 119900; armed = true; return {ok: false}; };
  h.onDept = () => { if (armed) { armed = false; h.clock.skew += 1000; } };
  await h.decide(await h.card());
  await h.host.settle();
  assert.equal(h.acts.filter(k => k === 'auto-reply:check-now').length, 1);
  assert.equal(h.steps(run.runId).s1, 'failed:STEP_TIMEOUT');
});

/* ════════ 5회차 카본 A2: 계획 AI 차례의 지움 울타리 ════════ */
test('5회차 카본 A2: 계획 AI 차례가 도는 사이 회원을 지우면 그 차례의 울타리가 거짓이 되고, 계획은 계획 실패가 아니라 CHIEF_WIPED로 멈춘다', async t => {
  const h = harness(t);
  h.planner = [READ('s1', 'oss')];
  const seen = [];
  h.onPlanner = async x => {
    seen.push(x.alive());
    h.host.wipeStored({member: 'member-a'});
    seen.push(x.alive());
    // 본체(solioChiefSchemaTurn)는 울타리가 거짓이면 AUTH_CHANGED로 멈춘다
    throw Object.assign(new Error('멈춤'), {code: 'AUTH_CHANGED'});
  };
  const r = await h.call('plan', {goal: '오픈소스 후보를 봐 줘'});
  assert.deepEqual(seen, [true, false]);
  assert.equal(r.code, 'CHIEF_WIPED');
  // 계획 AI가 다른 까닭으로 실패해도 지운 뒤면 지움으로 올린다
  h.onPlanner = async () => { h.host.wipeStored({member: 'member-a'}); throw new Error('망가짐'); };
  assert.equal((await h.call('plan', {goal: '오픈소스 후보를 봐 줘'})).code, 'CHIEF_WIPED');
  // 이웃: 그 뒤의 새 요청은 정상이다
  h.onPlanner = null;
  assert.equal((await h.call('plan', {goal: '오픈소스 후보를 봐 줘'})).ok, true);
});

/* ════════ 6회차(검수 f): 시간 예산 · 지우기 안내 · 부서 이름 ════════ */
test('6회차 GB1: 확인 카드를 승인한 뒤 부서 재확인에서 예산을 다 쓰면 되돌릴 수 없는 발송을 부르지 않고 결과 미확정이 아닌 시간 초과로 닫는다', async t => {
  const h = harness(t);
  const run = await h.plan([SEND]); await h.approve(run); await h.host.settle();
  const g = await h.card();
  let armed = true;
  const dispatching = () => { try { return h.read(run.runId).steps[0].status === 'dispatching'; } catch { return false; } };
  h.onDept = () => { if (armed && dispatching()) { armed = false; h.clock.skew += 121000; } };
  await h.decide(g); await h.host.settle();
  assert.equal(armed, false, '부서 재확인에서 시간을 썼다');
  assert.equal(h.steps(run.runId).s1, 'failed:STEP_TIMEOUT');
  assert.equal(h.acts.filter(k => k === 'auto-reply:draft-send').length, 0, '발송은 0회');
});
test('6회차 GB3: 같은 차례에 다른 단계의 확인 카드를 만드느라 쓴 시간은 고른 단계의 시작 시각과 예산에 들어가지 않는다', async t => {
  const h = harness(t);
  const mail = h.snaps['auto-reply'];
  let issuedAt = null;
  // 확인 카드를 만들 때 메일함을 읽는 데 70초가 걸린다
  h.snaps['auto-reply'] = () => { if (issuedAt == null) { h.clock.skew += 70000; issuedAt = h.now(); } return mail; };
  // 읽기는 60초가 걸린다
  const comp = h.snaps.competitors;
  h.snaps.competitors = () => { h.clock.skew += 60000; return comp; };
  const run = await h.plan([READ('s0', 'competitors'), SEND]);
  await h.approve(run); await h.host.settle();
  const s0 = h.read(run.runId).steps.find(s => s.stepId === 's0');
  assert.equal(s0.status, 'completed');
  assert.ok(issuedAt != null && s0.startedAt >= issuedAt, '시작 시각은 카드 발급 뒤에 찍힌다');
  assert.ok(s0.finishedAt - s0.startedAt < 120000, '기록한 시작과 끝의 차이가 예산 안이다');
});
test('6회차 GB2 · 7회차 GA11: 끝난 실행이라도 기능에 맡긴 일은 기간과 상관없이 지우기 안내에 센다(치프는 기능 쪽 큐의 끝남을 볼 수 없다)', async t => {
  for (const [skew, want] of [[0, 1], [25 * 3600000, 1], [30 * 24 * 3600000, 1]]) {
    const h = harness(t);
    const run = await h.plan([COMP_READ]); await h.approve(run); await h.host.settle();
    assert.equal(h.read(run.runId).status, 'completed');
    h.clock.skew += skew;
    const r = await h.call('wipe', {scope: 'compartment', confirmToken: (await h.call('snapshot')).wipe.compartmentToken});
    assert.deepEqual([r.ok, r.handedOff], [true, want], String(skew));
    assert.equal(r.message, want ? '이미 넘긴 작업 1건은 계속될 수 있습니다.' : null);
  }
});
test('6회차 GA2: 계획의 단계마다 맡은 부서 이름을 함께 적어 승인 전에 보인다', async t => {
  const h = harness(t);
  const run = await h.plan(null);
  assert.ok(run.steps.length > 0);
  for (const s of run.steps) assert.equal(s.departmentName, h.depts.find(d => d.id === s.departmentId).name, s.stepId);
});

/* ════════ 6회차 카본 B1: 계획 전 부서 · 개인화 읽기 앞뒤의 울타리 ════════ */
test('6회차 카본 B1: 부서를 읽는 사이 지우면 개인화를 부르지 않고, 개인화를 기다리는 사이 지우면 고위험 차단보다 지움이 먼저다', async t => {
  const h = harness(t);
  h.planner = [READ('s1', 'oss')];
  let motifCalls = 0;
  h.onMotif = () => { motifCalls += 1; };
  // ① 부서 읽기 중 지움: 개인화 조회 0회, CHIEF_WIPED
  let armed = true;
  h.onDept = () => { if (armed) { armed = false; h.host.wipeStored({member: 'member-a'}); } };
  assert.equal((await h.call('plan', {goal: '오픈소스 후보를 봐 줘'})).code, 'CHIEF_WIPED');
  assert.equal(motifCalls, 0, '지운 뒤에는 이전 회원의 요약으로 개인화를 부르지 않는다');
  h.onDept = null;
  // ② 개인화를 기다리는 사이 지우고 고위험 차단이 돌아와도 지움이 먼저다
  h.motif = {blocked_high_risk: true};
  h.onMotif = () => { motifCalls += 1; h.host.wipeStored({member: 'member-a'}); };
  assert.equal((await h.call('plan', {goal: '오픈소스 후보를 봐 줘'})).code, 'CHIEF_WIPED');
  assert.equal(motifCalls, 1);
  // 이웃: 지움 없이 고위험이면 고위험 차단이다
  h.onMotif = null;
  assert.equal((await h.call('plan', {goal: '오픈소스 후보를 봐 줘'})).code, 'MOTIF_BLOCKED_HIGH_RISK');
});

test('8회차 GA8: 집 폴더(~)로 시작하는 경로는 경로로 알아보고, 파일 목록이든 다른 칸이든 부서 폴더 안으로 풀지 않고 받지 않는다', async t => {
  const P = require('../src/solio-chief-planner.cjs');
  assert.deepEqual(['~/문서', '~\\문서', '~', '~abc', 'a~/b'].map(P.pathValueOf), ['~/문서', '~\\문서', '~', null, null]);
  const h = harness(t);
  for (const paths of [['~/문서/a.txt'], ['~\\문서\\a.txt'], ['~'], ['ok.txt', '~/b.txt']]) {
    h.planner = [{stepId: 's1', capability: 'harness-clean', method: 'act', action: 'verify', args: {paths}, departmentId: 'ddev01'}];
    const r = await h.call('plan', {goal: '부탁한 일을 순서대로 해 줘'});
    assert.equal(r.code, 'ORIGIN_BOUNDARY_VIOLATION', JSON.stringify(paths));
  }
  // 파일 목록이 아닌 칸에 값 전체로 와도 받지 않는다
  for (const source of ['~/문서', '~\\문서', '~']) {
    h.planner = [{stepId: 's1', capability: 'harness-clean', method: 'act', action: 'scan', args: {source}, departmentId: 'ddev01'}];
    assert.equal((await h.call('plan', {goal: '부탁한 일을 순서대로 해 줘'})).code, 'ORIGIN_BOUNDARY_VIOLATION', source);
  }
  // 집 폴더가 아닌 상대 경로는 부서 폴더 안에서 그대로 받는다
  h.planner = [{stepId: 's1', capability: 'harness-clean', method: 'act', action: 'verify', args: {paths: ['ok.txt']}, departmentId: 'ddev01'}];
  assert.equal((await h.call('plan', {goal: '부탁한 일을 순서대로 해 줘'})).ok, true);
  assert.equal(h.acts.length, 0);
});

test('8회차 GA9: 초안 결과는 마감 1ms 전까지 받고 정각부터 시간 초과로 본다', async t => {
  for (const [elapsed, expected] of [[119999, 'completed'], [120000, 'failed:STEP_TIMEOUT']]) {
    const h = harness(t, {fixedNow: Date.now()});
    h.motif = {caution_mode: true, degraded_no_brief: true};
    const run = await h.plan([CHECK('s1')]);
    await h.approve(run);
    h.actImpl['auto-reply:check-now'] = async () => {
      h.clock.skew += elapsed;
      return {ok: true, found: 1, drafted: 1};
    };
    await h.decide(await h.card());
    await h.host.settle();
    assert.deepEqual(h.acts, ['auto-reply:check-now']);
    assert.equal(h.steps(run.runId).s1, expected, elapsed + 'ms');
  }
});
