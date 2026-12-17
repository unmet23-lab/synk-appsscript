'use strict';
/*
 * 솔리오 치프 1단계 본체 호스트(main.cjs 전용). IPC 9개(synk:solio-chief-{snapshot, plan, approve-plan, decide-gate, acknowledge-outcome, cancel,
 * record-review-metrics, export-benchmark-draft, wipe})와 진행 알림 synk:solio-chief-progress만 공개한다.
 * - 모든 채널은 호출 칸(compartment: 'personal' | 'company')을 반드시 받는다. 회원은 화면이 아니라 getAuthState()의 로그인에서만 읽는다.
 * - 부를 때 잡은 { account, memberHash, compartment, sessionGeneration }을 끝까지 쓴다(실행기 안에서 회원을 다시 묻지 않는다).
 * - requestId 멱등: 같은 채널 · 같은 requestId는 같은 답을 돌려준다(진행 중이면 같은 약속, 끝났으면 기억한 답).
 *   디스크에는 원문이 없는 줄인 답(ok · code · runId)만 남긴다.
 */
const {createChiefStore, memberHashOf, COMPARTMENTS} = require('./solio-chief-store.cjs');
const {createChiefRuntime} = require('./solio-chief-runtime.cjs');

const CHANNELS = Object.freeze(['snapshot', 'plan', 'approvePlan', 'decideGate', 'acknowledgeOutcome', 'cancel', 'recordReviewMetrics', 'exportBenchmarkDraft', 'wipe']);
const IPC_BY_CHANNEL = Object.freeze({
  snapshot: 'synk:solio-chief-snapshot',
  plan: 'synk:solio-chief-plan',
  approvePlan: 'synk:solio-chief-approve-plan',
  decideGate: 'synk:solio-chief-decide-gate',
  acknowledgeOutcome: 'synk:solio-chief-acknowledge-outcome',
  cancel: 'synk:solio-chief-cancel',
  recordReviewMetrics: 'synk:solio-chief-record-review-metrics',
  exportBenchmarkDraft: 'synk:solio-chief-export-benchmark-draft',
  wipe: 'synk:solio-chief-wipe',
});
const IPC_CHANNELS = Object.freeze(CHANNELS.map(c => IPC_BY_CHANNEL[c]));
const PROGRESS_CHANNEL = 'synk:solio-chief-progress';
const ERROR_CODES = Object.freeze(['AUTH_CHANGED', 'ORIGIN_BOUNDARY_VIOLATION', 'SECRET_IN_GOAL', 'MOTIF_BLOCKED_HIGH_RISK', 'CHIEF_BUSY', 'CHIEF_GOAL_INVALID', 'CHIEF_GOAL_HAS_PATH', 'CHIEF_PLANNER_UNAVAILABLE', 'CHIEF_PLAN_INVALID',
  'CHIEF_PLAN_EMPTY_AFTER_CAUTION', 'PLAN_CYCLE_DETECTED', 'CHIEF_ACTION_NOT_ALLOWED', 'CHIEF_DEPARTMENT_PROHIBITED', 'CHIEF_DEPARTMENT_CHOICE', 'CAPABILITY_OUT_OF_SCOPE_PHASE1', 'CHIEF_RECIPIENT_MISMATCH',
  'STALE_PLAN', 'APPROVAL_TOKEN_ALREADY_USED', 'APPROVAL_EXPIRED', 'APPROVAL_STATE_STALE', 'OUTCOME_UNKNOWN', 'STEP_TIMEOUT', 'CHIEF_CONFIRM_TOKEN_INVALID', 'CHIEF_WIPED']);
const REQUEST_ID = /^[A-Za-z0-9_-]{8,80}$/;
const RUN_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const STEP_ID = /^[A-Za-z0-9_-]{1,32}$/;
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const bad = () => ({ok: false, code: 'VALUE'});

/* 채널마다 받는 칸(이 밖의 칸이 있으면 VALUE) */
const SHAPES = Object.freeze({
  snapshot: o => ['compartment', 'reason', 'roomSessionId', 'requestId'].includes(o) ,
  plan: o => ['compartment', 'goal', 'template', 'departmentPick', 'requestId'].includes(o),
  approvePlan: o => ['compartment', 'runId', 'planVersion', 'requestId'].includes(o),
  decideGate: o => ['compartment', 'runId', 'stepId', 'approvalToken', 'decision', 'planVersion', 'requestId'].includes(o),
  acknowledgeOutcome: o => ['compartment', 'runId', 'stepId', 'requestId'].includes(o),
  cancel: o => ['compartment', 'runId', 'requestId'].includes(o),
  recordReviewMetrics: o => ['compartment', 'runId', 'event', 'humanEditMinutes', 'requestId'].includes(o),
  exportBenchmarkDraft: o => ['compartment', 'runId', 'requestId'].includes(o),
  wipe: o => ['compartment', 'scope', 'confirmToken', 'requestId'].includes(o),
});
function checkInput(channel, input) {
  if (!isObj(input) || !Object.keys(input).every(SHAPES[channel])) return null;
  // 정규식 검사 전에 글자인지부터 본다(['s1'] 같은 배열이 글자로 바뀌어 지나가지 않게)
  for (const k of ['requestId', 'runId', 'roomSessionId']) if (input[k] !== undefined && typeof input[k] !== 'string') return null;
  if (input.stepId !== undefined && input.stepId !== null && typeof input.stepId !== 'string') return null;
  if (!COMPARTMENTS.includes(input.compartment)) return null;
  if (channel !== 'snapshot' && !REQUEST_ID.test(input.requestId || '')) return null;
  if (channel === 'snapshot') {
    if (input.requestId !== undefined && !REQUEST_ID.test(input.requestId)) return null;
    if (input.reason !== undefined && !['enter_room', 'poll', 'refresh'].includes(input.reason)) return null;
    if (input.reason === 'enter_room' && !/^[A-Za-z0-9_-]{8,80}$/.test(input.roomSessionId || '')) return null;
  }
  if (input.runId !== undefined && !RUN_ID.test(input.runId)) return null;
  if (['approvePlan', 'decideGate', 'acknowledgeOutcome', 'cancel', 'recordReviewMetrics', 'exportBenchmarkDraft'].includes(channel) && !RUN_ID.test(input.runId || '')) return null;
  if (input.stepId !== undefined && input.stepId !== null && !STEP_ID.test(input.stepId)) return null;
  if (channel === 'approvePlan' && !Number.isSafeInteger(input.planVersion)) return null;
  if (input.planVersion !== undefined && !Number.isSafeInteger(input.planVersion)) return null;
  if (channel === 'decideGate' && (typeof input.approvalToken !== 'string' || input.approvalToken.length > 200 || !STEP_ID.test(input.stepId || '') || !['approve', 'skip'].includes(input.decision))) return null;
  if (channel === 'plan' && (input.goal !== undefined && typeof input.goal !== 'string' || input.template !== undefined && input.template !== null && typeof input.template !== 'string')) return null;
  // 빠른 시작에서 고른 부서: 빠른 시작일 때만, {기능 이름: 부서 id} 아홉 개까지
  if (channel === 'plan' && input.departmentPick !== undefined && input.departmentPick !== null) {
    const p = input.departmentPick;
    if (typeof input.template !== 'string' || !isObj(p) || Object.keys(p).length > 9) return null;
    if (!Object.entries(p).every(([k, v]) => /^[a-z][a-z-]{0,31}$/.test(k) && typeof v === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(v))) return null;
  }
  if (channel === 'wipe' && (!['compartment', 'member'].includes(input.scope) || typeof input.confirmToken !== 'string' || input.confirmToken.length > 2000)) return null;
  return input;
}

function createSolioChiefHost({userData, getAuthState, office, departments = async () => [], motifBrief = null, plannerTurn = null, reviewTurn = null, workflowModel = null,
  attached = null, allowedFolders = () => [], appRoot = null, now = Date.now, timings = {}, onProgress = () => {}, io = undefined, syncIo = null} = {}) {
  if (typeof getAuthState !== 'function') throw new TypeError('getAuthState is required');
  if (!office || typeof office.snapshot !== 'function' || typeof office.act !== 'function') throw new TypeError('office snapshot/act is required');
  const store = createChiefStore({userData, getAuthState, now, appRoot, ...(io ? {io} : {}), ...(syncIo ? {syncIo} : {})});
  const runtime = createChiefRuntime({store, office, departments, motifBrief, plannerTurn, reviewTurn, workflowModel, attached, allowedFolders, now, timings,
    onProgress: p => { try { onProgress({compartment: p.compartment, runId: p.runId, status: p.status, stepId: p.stepId ?? null}); } catch { /* 무시 */ } }});
  const inflight = new Map();
  const answers = new Map(); // 이 세션에서 끝난 답(원문 포함 가능, 메모리만)

  /* 지금 로그인을 잡는다. 지움 세대를 디스크에서 먼저 읽고 로그인을 다시 본 뒤, 요청을 받은 이 순간의 세대를 고정한다.
     실행기 안에서는 이 묶음만 쓰고 세대를 덮어쓰지 않는다(접수와 직렬 큐 진입 사이에 지우기가 끝나면 CHIEF_WIPED로 막힌다) */
  /* 로그인이 바뀌면(로그아웃 · 다른 회원 · 새 회차) 이전 세션이 기억한 답(원문 포함 가능)을 모두 놓는다 */
  let seenLogin = null;
  const forgetIfLoginChanged = login => {
    const k = login ? login.id + '/' + login.generation : null;
    if (k !== seenLogin) { answers.clear(); inflight.clear(); seenLogin = k; }
  };
  async function holdOf(compartment, channel = null) {
    const login = store.login.login();
    forgetIfLoginChanged(login);
    if (!login) return null;
    const memberHash = memberHashOf(login.id);
    // 첫 기다림 전에 메모리의 지움 세대(비운 횟수 · 이미 읽은 세대)를 고정한다. 기다리는 사이 지우기가 끝났으면 이 요청은 지우기 전 요청이다(GA1)
    const cut0 = store.cutNow(memberHash, compartment);
    const epoch0 = store.epochKnown(memberHash) ? store.epochNow(memberHash, compartment) : null;
    // 깨진 wipe.json은 지우기만 더 큰 새 세대로 잇는다(다른 채널은 STORAGE)
    await store.loadEpochs(memberHash, {recoverBroken: channel === 'wipe'});
    if (!store.login.same({id: login.id, generation: login.generation})) return null;
    if (channel !== 'wipe' && (store.cutNow(memberHash, compartment) !== cut0
      || (epoch0 !== null && store.epochNow(memberHash, compartment) !== epoch0))) throw Object.assign(new Error('CHIEF_WIPED'), {code: 'CHIEF_WIPED'});
    let auth = null;
    try { auth = getAuthState(); } catch { auth = null; }
    const account = {...(auth?.account || {}), synk_user_id: login.id, sessionGeneration: login.generation};
    return {id: login.id, generation: login.generation, account, memberHash, compartment, epoch: store.epochNow(memberHash, compartment), cut: store.cutNow(memberHash, compartment)};
  }
  const sameLogin = held => store.login.same({id: held.id, generation: held.generation});
  /* 로그인 회차와 지움 세대가 요청을 받을 때와 같은가 */
  const current = held => sameLogin(held) && store.sameEpoch(held);
  const slim = r => ({ok: r?.ok === true, ...(typeof r?.code === 'string' ? {code: r.code} : {}), ...(r?.run?.runId ? {runId: r.run.runId} : {}),
    ...(Number.isSafeInteger(r?.handedOff) ? {handedOff: r.handedOff} : {}), ...(typeof r?.message === 'string' ? {message: r.message} : {}),
    ...(isObj(r?.draft) ? {draft: r.draft} : {}), ...(typeof r?.counted === 'boolean' ? {counted: r.counted} : {}),
    ...(typeof r?.manual === 'string' ? {manual: r.manual} : {}), ...(typeof r?.reason === 'string' ? {reason: r.reason} : {})});
  /* 고를 부서 목록(CHIEF_DEPARTMENT_CHOICE): 기능 이름 · 화면 이름과 부서 id · 이름만 옮긴다 */
  const choicesOf = v => (Array.isArray(v) ? v.slice(0, 9).filter(c => isObj(c) && typeof c.capability === 'string' && Array.isArray(c.departments)).map(c => ({
    capability: c.capability, name: typeof c.name === 'string' ? c.name.slice(0, 40) : '',
    departments: c.departments.slice(0, 30).filter(d => isObj(d) && typeof d.id === 'string').map(d => ({id: d.id, name: typeof d.name === 'string' ? d.name.slice(0, 40) : d.id})),
  })) : []);
  function errorOf(e) {
    const code = ERROR_CODES.includes(e?.code) ? e.code : e?.code === 'VALUE' ? 'VALUE' : e?.code === 'STORAGE' || e?.code === 'BROKEN' ? 'STORAGE' : 'NOT_AVAILABLE';
    return {ok: false, code, ...(e?.run ? {run: e.run} : {}), ...(typeof e?.manual === 'string' ? {manual: e.manual} : {}), ...(typeof e?.reason === 'string' ? {reason: e.reason} : {}),
      ...(code === 'CHIEF_DEPARTMENT_CHOICE' ? {choices: choicesOf(e?.choices)} : {})};
  }

  async function call(channel, input) {
    const value = checkInput(channel, input);
    if (!value) return bad();
    let held;
    try { held = await holdOf(value.compartment, channel); } catch (e) { return errorOf(e); }
    if (!held) return {ok: false, code: 'AUTH_CHANGED'};
    if (channel !== 'snapshot' && channel !== 'wipe' && value.requestId) held.requestKey = channel + '/' + value.requestId;
    // 지우기 영수증은 범위와 칸까지 묶는다(개인 공간을 지운 requestId로 회사 공간 지우기를 요청해도 그 영수증을 다시 쓰지 않는다)
    const wipeKey = channel === 'wipe' ? 'wipe/' + value.scope + '/' + (value.scope === 'member' ? 'all' : held.compartment) + '/' + value.requestId : null;
    const run = async () => {
      try {
        switch (channel) {
          case 'snapshot': return await runtime.snapshot(held, {reason: value.reason || 'refresh', roomSessionId: value.roomSessionId || null});
          case 'plan': return await runtime.plan(held, {goal: value.goal, template: value.template ?? null, departmentPick: value.departmentPick ?? null});
          case 'approvePlan': return await runtime.approvePlan(held, {runId: value.runId, planVersion: value.planVersion});
          case 'decideGate': return await runtime.decideGate(held, {runId: value.runId, stepId: value.stepId, approvalToken: value.approvalToken, decision: value.decision, planVersion: value.planVersion});
          case 'acknowledgeOutcome': return await runtime.acknowledgeOutcome(held, {runId: value.runId, stepId: value.stepId ?? null});
          case 'cancel': return await runtime.cancel(held, {runId: value.runId});
          case 'recordReviewMetrics': return await runtime.recordReviewMetrics(held, {runId: value.runId, event: value.event, humanEditMinutes: value.humanEditMinutes});
          case 'exportBenchmarkDraft': return await runtime.exportBenchmarkDraft(held, {runId: value.runId});
          case 'wipe': return await runtime.wipe(held, {scope: value.scope, confirmToken: value.confirmToken, requestKey: wipeKey});
          default: return bad();
        }
      } catch (e) { return errorOf(e); }
    };
    /* 돌려주기 직전: 다른 회원의 답은 넘기지 않고, 지우기로 세대가 바뀐 칸의 답은 CHIEF_WIPED로 바꾼다(지우기 채널은 세대를 스스로 올린다) */
    const final = r => (!sameLogin(held) ? {ok: false, code: 'AUTH_CHANGED'}
      : channel !== 'wipe' && !store.sameEpoch(held) ? {ok: false, code: 'CHIEF_WIPED'} : r);
    if (channel === 'snapshot' || !value.requestId) return final(await run());
    // 메모리 열쇠에 로그인 회차와 지움 세대를 넣어 세대가 바뀐 뒤 이전 답을 다시 돌려주지 않는다
    const key = channel === 'wipe' ? held.memberHash + '/' + held.generation + '/' + held.compartment + '/' + value.scope + '/wipe/' + value.requestId
      : held.memberHash + '/' + held.generation + '/' + held.epoch + ':' + held.cut + '/' + held.compartment + '/' + channel + '/' + value.requestId;
    if (inflight.has(key)) return inflight.get(key);
    if (answers.has(key)) return {...answers.get(key), replayed: true};
    const stale = () => (!sameLogin(held) ? {ok: false, code: 'AUTH_CHANGED'} : {ok: false, code: 'CHIEF_WIPED'});
    const p = (async () => {
      if (channel === 'wipe') {
        // 지운 칸의 원장은 사라지므로 지우기의 답은 회원 자리(wipe.json)에 둔다. 재시작 뒤 같은 요청은 두 번째 지우기 없이 같은 답이다
        let done = await store.getWipeRequest(held.memberHash, wipeKey).catch(() => null);
        // 구형 영수증(wipe/<requestId>) 하위 호환: 범위와 대상 칸이 일치할 때만 재사용한다(GA2)
        if (!done) {
          const legacy = await store.getWipeRequest(held.memberHash, 'wipe/' + value.requestId).catch(() => null);
          const wantComps = value.scope === 'member' ? COMPARTMENTS : [held.compartment];
          if (legacy?.result?.ok === true && legacy.result.scope === value.scope
            && Array.isArray(legacy.result.compartments) && wantComps.every(c => legacy.result.compartments.includes(c))) done = legacy;
        }
        if (done?.result?.ok === true) return sameLogin(held) ? {...done.result, replayed: true} : {ok: false, code: 'AUTH_CHANGED'};
      }
      let index = null;
      try { index = await store.readIndex(held.memberHash, held.compartment); } catch { index = null; }
      const saved = index ? store.requestGet(index, channel + '/' + value.requestId) : null;
      if (saved) {
        // 기억한 답도 지금 로그인 · 지움 세대가 같을 때만 돌려준다
        if (!current(held)) return stale();
        let run = null;
        if (saved.result?.runId && !saved.result.run) { try { run = await runtime.viewRun(held, saved.result.runId); } catch { run = null; } }
        if (!current(held)) return stale();
        return {...saved.result, ...(run ? {run} : {}), replayed: true};
      }
      const r = await run();
      if (channel === 'wipe') {
        // 지우기로 세대가 오른 모든 대상 칸(부분 실패여도 세대가 바뀐 칸 포함)의 기억한 답을 버린다(GA19)
        const targetComps = value.scope === 'member' ? COMPARTMENTS : [held.compartment];
        const evicted = new Set([...(Array.isArray(r?.cleared) ? r.cleared : []), ...(Array.isArray(r?.pending) ? r.pending : []), ...(r?.ok || r?.retry ? targetComps : [])]);
        for (const c of evicted) {
          for (const k of [...answers.keys()]) { const seg = k.split('/'); if (seg[0] === held.memberHash && (seg[2] === c || seg[3] === c)) answers.delete(k); }
        }
        // 실패한 지우기는 기억하지 않는다(같은 흐름으로 다시 시도할 수 있게)
        if (r?.ok === true && sameLogin(held)) answers.set(key, r);
      }
      if (channel !== 'wipe' && current(held)) {
        try {
          await store.line(held.memberHash + '/' + held.compartment, async () => {
            if (!current(held)) return;
            const idx = store.rollIndex(await store.readIndex(held.memberHash, held.compartment));
            store.requestPut(idx, channel + '/' + value.requestId, slim(r));
            await store.writeIndex(held.memberHash, held.compartment, idx, () => {
              if (!sameLogin(held)) throw Object.assign(new Error('AUTH_CHANGED'), {code: 'AUTH_CHANGED'});
              if (!store.sameEpoch(held)) throw Object.assign(new Error('CHIEF_WIPED'), {code: 'CHIEF_WIPED'});
            });
          });
        } catch { /* 기억하지 못해도 답은 그대로다 */ }
        // 원장에 적는 사이 로그인 · 지움 세대가 바뀌었으면 메모리에도 남기지 않는다(A1)
        if (current(held)) answers.set(key, r);
      }
      while (answers.size > 200) answers.delete(answers.keys().next().value);
      return final(r);
    })();
    inflight.set(key, p);
    try { return await p; } finally { if (inflight.get(key) === p) inflight.delete(key); }
  }

  const api = Object.fromEntries(CHANNELS.map(c => [c, input => call(c, input)]));
  return {...api, channels: IPC_CHANNELS, channelByMethod: IPC_BY_CHANNEL, progressChannel: PROGRESS_CHANNEL,
    accountChanged() { runtime.accountChanged(); answers.clear(); },
    /* 앱의 삭제 차례(data-wipe.cjs)가 부른다. 그 회원과 칸의 실행, 기억한 답, 기다리던 요청을 놓는다 */
    async wipeReady(input) {
      const value = checkInput('wipe', input), held = value && await holdOf(value.compartment, 'wipe');
      return !!held && runtime.wipeReady(held, {scope: value.scope, confirmToken: value.confirmToken});
    },
    wipeVolatile(scope = {}) {
      if (typeof scope.member !== 'string' || !scope.member || (scope.product != null && scope.product !== 'chief')) return;
      const hash = memberHashOf(scope.member), comp = scope.compartment ?? null;
      runtime.wipeVolatile(hash, comp);
      // 열쇠의 칸 자리: 일반 채널은 넷째, 지우기는 셋째 마디다
      for (const held of [answers, inflight]) for (const k of [...held.keys()]) { const seg = k.split('/'); if (seg[0] === hash && (!comp || seg[2] === comp || seg[3] === comp)) held.delete(k); }
    },
    /* 저장된 것을 지운 뒤: 회원 삭제와 겹쳐 다시 읽힌 옛 지움 세대를 놓는다 */
    wipeStored(scope = {}) {
      if (!(scope.member && scope.compartment == null && (scope.product == null || scope.product === 'chief'))) return;
      const hash = memberHashOf(scope.member);
      store.cut(hash);
      // 지운 회원의 기억한 답과 기다리던 요청도 놓는다(A1)
      for (const m of [answers, inflight]) for (const k of [...m.keys()]) if (k.split('/')[0] === hash) m.delete(k);
    },
    settle: () => runtime.settle(), store, runtime,
    assertCustomerBoundary: (target, opts) => store.assertCustomerBoundary(target, opts), buildWhitelistedEnv: env => store.buildWhitelistedEnv(env)};
}

module.exports = {createSolioChiefHost, CHANNELS, IPC_BY_CHANNEL, IPC_CHANNELS, PROGRESS_CHANNEL, ERROR_CODES, checkInput};
