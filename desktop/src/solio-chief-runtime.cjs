'use strict';
/*
 * 솔리오 치프 실행기(1단계 + 2단계 브랜딩 · 홈페이지 초안). 승인한 계획의 단계를 차례로 돌리고 결과 한 장을 만든다.
 * - 하위 기능은 office-features의 공개 snapshot · act만 부른다(run · tick은 부르지 않는다). 본체가 넣어 준 office 묶음만 쓴다.
 * - 실행 상태는 모든 진입점이 같은 deriveRunStatus(steps) 하나로 정한다.
 * - 되돌릴 수 없는 단계는 메인이 확정한 실행 페이로드 · 스냅숏 판본에 묶인 승인 확인을 거친다. 승인은 한 실행 파일의 한 번 원자 쓰기로
 *   token.status = 'consumed'와 step.status = 'dispatching'을 함께 확정한 뒤에만 act()를 부른다. 다시 시도하지 않는다.
 * - 세대 펜스: 단계 시작 전, 되돌릴 수 없는 부작용 직전, 결과 기록 직전에 로그인 회차(sessionGeneration)와 지움 세대(wipeEpoch)를 다시 본다.
 * - 민감 · 제3자 단계의 원문(인자, 확인 카드 본문)은 실행 파일에 두지 않고 메모리에만 둔다. 계정이 바뀌면 메모리를 비운다.
 */
const crypto = require('node:crypto');
const path = require('node:path');
const {hasSecret} = require('./solio-member-file.cjs');
const {canonical, digestOf, sha256, TERMINAL, dateOf} = require('./solio-chief-store.cjs');
const P = require('./solio-chief-planner.cjs');

const fail = (code, extra = {}) => Object.assign(new Error(code), {code}, extra);
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const ACTIVE = Object.freeze(['planning', 'running', 'awaiting_approval']);
const BAD_DEP = Object.freeze(['failed', 'skipped', 'blocked_dependency', 'outcome_unknown', 'outcome_acknowledged', 'interrupted', 'cancelled']);
const FINISHED_STEP = Object.freeze(['completed', 'failed', 'skipped', 'blocked_dependency', 'interrupted', 'cancelled', 'outcome_acknowledged']);
const UNCERTAIN = Object.freeze(['MAIL_SEND_UNCERTAIN', 'MAIL_NETWORK', 'OUTCOME_UNKNOWN', 'STEP_TIMEOUT', 'TIMEOUT']);
/* 확인 카드 재발급이 잠깐 실패한 것(카드를 거둬 두고 다시 시도한다)과 확정적으로 무효인 것(단계를 실패로 닫는다) */
const TRANSIENT = Object.freeze(['NOT_AVAILABLE', 'STORAGE', 'STEP_TIMEOUT', 'TIMEOUT', 'BROKEN', 'THROWN']);
const HOLD_VIEW = Object.freeze(['outcome_unknown', 'awaiting_feature_result']);
const DEFAULTS = Object.freeze({stepTimeoutMs: 120000, queueWaitMs: 120000, pollMs: 2000, tokenTtlMs: 5 * 60000, featureResultMs: 24 * 3600000, motifTimeoutMs: 3000,
  planPerMinute: 3});

/* ── 실행 상태 합산(모든 진입점이 이 함수 하나만 쓴다) ── */
function deriveRunStatus(steps) {
  const list = Array.isArray(steps) ? steps : [];
  const has = s => list.some(x => x?.status === s);
  // ① 활성 단계 우선
  if (has('awaiting_approval')) return 'awaiting_approval';
  if (has('running') || has('dispatching')) return 'running';
  if (has('planning')) return 'planning';
  // ② 미확인 결과 최우선 보존
  if (has('outcome_unknown')) return 'outcome_unknown';
  // ③ 하위 기능 결과 기다림
  if (has('submitted')) return 'awaiting_feature_result';
  // ④ 종료 확정
  if (!list.length) return 'cancelled';
  if (has('outcome_acknowledged')) return 'outcome_acknowledged';
  if (has('failed') || has('blocked_dependency')) return 'failed';
  if (has('interrupted')) return 'interrupted';
  if (has('cancelled') || has('skipped')) return 'cancelled';
  if (list.every(x => x?.status === 'completed')) return 'completed';
  return 'failed';
}

const LABEL = P.LABELS;
/* 결과의 짧은 요약(셈과 상태만. 원문은 넣지 않는다) */
/* 짧은 제목 하나(비밀값 꼴 · 제어 글자 · 너무 긴 글은 넣지 않는다) */
function shortTitle(v, max = 40) {
  if (typeof v !== 'string') return '';
  const t = v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t || hasSecret(t) || /@|https?:\/\//i.test(t)) return '';
  return [...t].length > max ? [...t].slice(0, max).join('') + '…' : t;
}
const countOf = (...vs) => { for (const v of vs) if (Array.isArray(v)) return v.length; return null; };
function summarize(step, res) {
  const n = v => (Number.isSafeInteger(v) ? v : null);
  const name = LABEL[step.capability];
  switch (step.capability + ':' + (step.action ?? 'snapshot')) {
    case 'auto-reply:snapshot': return n(res?.pendingCount) != null ? `확인을 기다리는 답장 초안 ${res.pendingCount}건` : '답장 초안을 확인했습니다';
    case 'auto-reply:check-now': return `새 문의 ${n(res?.found) ?? 0}건, 새 초안 ${n(res?.drafted) ?? 0}건`;
    case 'auto-reply:draft-create': return '답장 초안 1건을 만들었습니다';
    case 'auto-reply:draft-send': return '확인한 답장 메일 1건을 보냈습니다';
    case 'contests:snapshot': case 'contests:scan': {
      const items = Array.isArray(res?.read?.items) ? res.read.items : null;
      if (!items) return '공모전 후보를 확인했습니다';
      const first = shortTitle(items[0]?.title || items[0]?.name);
      return `공모전 후보 ${items.length}건` + (first ? `, 첫 후보 ${first}` : '');
    }
    case 'competitors:snapshot': case 'competitors:read': {
      const items = Array.isArray(res?.read?.items) ? res.read.items : null;
      if (!items) return '경쟁사 기록을 확인했습니다';
      const change = shortTitle(res?.read?.summary) || shortTitle(items.find(x => x?.change || x?.changed)?.name) || shortTitle(items[0]?.name || items[0]?.title);
      return `경쟁사 ${items.length}곳 확인` + (change ? `, ${change}` : '');
    }
    case 'market-demand:snapshot': case 'market-demand:run': {
      const latest = res?.latest;
      if (!latest || typeof latest !== 'object') return '시장 수요 자료가 아직 없습니다';
      const c = countOf(latest.countries, latest.rows, latest.results);
      const sum = shortTitle(latest.summary);
      return (c != null ? `${c}개 나라의 시장 수요를 확인했습니다` : '시장 수요 자료를 확인했습니다') + (sum ? `, ${sum}` : '');
    }
    case 'bizplan:snapshot': {
      const r = res?.read;
      if (!r || typeof r !== 'object') return '사업계획서 심사 결과가 아직 없습니다';
      const score = Number.isFinite(r.score) ? Math.round(r.score) : Number.isFinite(r.total) ? Math.round(r.total) : null;
      const fixes = countOf(r.improvements, r.fixes, r.paragraphs, r.sections);
      return [score != null ? `사업계획서 점수 ${score}점` : '사업계획서 심사 결과를 확인했습니다', fixes != null ? `살펴볼 곳 ${fixes}곳` : ''].filter(Boolean).join(', ');
    }
    case 'oss:snapshot': {
      const c = countOf(res?.list?.candidates, res?.candidates, res?.list?.items, res?.plan?.items);
      return c != null ? `오픈소스 후보 ${c}건` : '오픈소스 후보를 확인했습니다';
    }
    case 'branding:snapshot': {
      const brand = shortTitle(res?.activeKit?.brandName || res?.activeKit?.name);
      if (brand) return `지금 브랜드 시안은 ${brand}입니다`;
      const c = countOf(res?.reads, res?.read?.kits, res?.read?.items);
      return c != null ? `브랜딩 시안 ${c}건` : '브랜딩 시안을 확인했습니다';
    }
    case 'homepage:snapshot': {
      const c = countOf(res?.list, res?.list?.templateIds, res?.list?.referenceIds);
      const rev = n(res?.revision);
      const st = res?.draftRun && typeof res.draftRun === 'object' ? (res.draftRun.status === 'completed' || res.draftRun.done ? '초안 완성' : '초안 진행 중') : '';
      return [st || (rev ? `초안 ${rev}번째 판` : '홈페이지 초안을 확인했습니다'), c != null ? `고른 참고 ${c}건` : ''].filter(Boolean).join(', ');
    }
    case 'harness-clean:snapshot': { const c = Array.isArray(res?.scan?.orphans) ? res.scan.orphans.length : null; return c != null ? `정리 후보 파일 ${c}개` : '정리 후보를 확인했습니다'; }
    case 'harness-clean:scan': { const c = Array.isArray(res?.orphans) ? res.orphans.length : null; return c != null ? `정리 후보 파일 ${c}개` : '안 쓰는 파일을 찾았습니다'; }
    case 'harness-clean:verify': return '정리 전 사본에서 시험을 마쳤습니다';
    case 'harness-clean:save-patch': return '선택한 파일의 정리 패치를 저장했습니다';
    case 'branding:about-save': return '브랜드 소개를 저장했습니다';
    case 'branding:generate': {
      const c = countOf(res?.read?.options, res?.read?.kits);
      return c != null ? `브랜딩 시안 ${c}건을 만들었습니다` : '브랜딩 시안을 만들었습니다';
    }
    case 'branding:select': return '브랜딩 시안을 골랐습니다';
    case 'branding:handoff-prepare': return '브랜드 전달 메모를 준비했습니다';
    case 'homepage:about-save': return '홈페이지 소개를 저장했습니다';
    case 'homepage:recommended-apply': return '추천 참고 틀을 적용했습니다';
    case 'homepage:generate': return '홈페이지 초안을 만들었습니다';
    case 'homepage:revise': return '홈페이지 초안을 다듬었습니다';
    case 'homepage:handoff-prepare': return '홈페이지 전달 메모를 준비했습니다';
    default: return `${name} 확인을 마쳤습니다`;
  }
}
const CHECKLIST = Object.freeze({competitors: '경쟁사 방에서 바뀐 가격과 조건을 살펴봅니다', bizplan: '사업계획서 방에서 고칠 점을 확인합니다', oss: '오픈소스 방에서 대안을 고릅니다',
  'market-demand': '시장 수요 조사 방에서 나라별 결과를 봅니다', 'harness-clean': '안 쓰는 코드 정리 방에서 후보 파일을 확인합니다', contests: '공모전 조사관 방에서 마감이 가까운 공고를 고릅니다',
  'auto-reply': '자동 답장 비서 방에서 답장 초안을 확인합니다', branding: '브랜딩 시안 방에서 시안을 고릅니다', homepage: '홈페이지 제작 방에서 초안을 살펴봅니다'});
const navOf = s => ({capability: s.capability, departmentId: s.departmentId});
function artifactsOf(steps) {
  const seen = new Set(), out = [];
  for (const s of steps) {
    if (s.status !== 'completed') continue;
    const k = s.capability + '/' + s.departmentId;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({...navOf(s), label: LABEL[s.capability]});
  }
  return out;
}
function briefOf(run) {
  const done = run.steps.filter(s => s.status === 'completed');
  const lines = done.map(s => s.result?.summary).filter(Boolean);
  return {conclusion: `${done.length}단계를 모두 마쳤습니다.` + (lines.length ? ' ' + lines.join(', ') + '.' : ''),
    artifacts: artifactsOf(run.steps), checklist: [...new Set(done.map(s => CHECKLIST[s.capability]).filter(Boolean))].slice(0, 6)};
}

function withTimeout(promise, ms) {
  let timer;
  const t = new Promise(r => { timer = setTimeout(() => r({__timeout: true}), ms); timer.unref?.(); });
  return Promise.race([Promise.resolve(promise).then(v => v, e => ({__thrown: true, code: e?.code || 'THROWN'})), t]).finally(() => clearTimeout(timer));
}
/* 작업 번호가 없는 2단계 큐 단계의 결과 칸과 제출 전 결과 번호 칸 */
const RESULT_OF = Object.freeze({'branding:generate': Object.freeze(['read', 'baseReadId']), 'homepage:generate': Object.freeze(['draftRun', 'baseDraftRunId']),
  'homepage:revise': Object.freeze(['revision', 'baseRevisionId'])});
const sleep = ms => new Promise(r => { const t = setTimeout(r, ms); t.unref?.(); });

function createChiefRuntime({store, office, departments = async () => [], motifBrief = null, plannerTurn = null, reviewTurn = null, workflowModel = null,
  attached = null, allowedFolders = () => [], now = Date.now, bootId = crypto.randomUUID(), timings = {}, onProgress = () => {}}) {
  const T = {...DEFAULTS, ...timings};
  // 호출자가 큐 대기 한도를 직접 정했으면 그 값만 쓴다. 기본값이면 오래 걸리는 큐 단계(브랜딩 · 홈페이지 만들기와 다듬기)의 예상 시간에 맞춰 늘린다(GA10)
  const explicitQueueWait = Number.isFinite(timings?.queueWaitMs);
  const mem = new Map(); // `${hash}/${comp}/${runId}` -> {args: Map, previews: Map}
  const driving = new Map();
  const planTimes = new Map();
  const tasks = new Set();
  const inflightDispatch = new Set(); // decideGate가 act()를 부르고 결과를 적는 동안의 `${hash}/${comp}/${runId}/${stepId}`
  const dispatched = new Set(); // 실제 하위 act()를 부른 running 단계(넘긴 건수 셈)
  const stepKey = (held, runId, stepId) => held.memberHash + '/' + held.compartment + '/' + runId + '/' + stepId;
  const memOf = (held, runId) => {
    const k = held.memberHash + '/' + held.compartment + '/' + runId;
    if (!mem.has(k)) mem.set(k, {args: new Map(), previews: new Map(), taskSummary: null});
    return mem.get(k);
  };
  /* 진입점마다 지움 세대를 읽어 둔다. 세대는 호스트가 요청을 받을 때 잡은 값을 끝까지 쓴다(덮어쓰지 않는다) */
  async function settleEpoch(held) {
    await store.loadEpochs(held.memberHash);
    if (held.epoch == null) held.epoch = store.epochNow(held.memberHash, held.compartment);
  }
  /* 이미 하위 기능에 넘긴 단계 수(아직 act()를 부르지 않은 running은 세지 않는다) */
  const handedOf = (held, run) => run.steps.filter(s => s.status === 'dispatching' || s.status === 'submitted'
    || (s.status === 'running' && (s.dispatched === true || dispatched.has(stepKey(held, run.runId, s.stepId))))).length;
  const lineKey = held => held.memberHash + '/' + held.compartment;
  const inLine = (held, work) => store.line(lineKey(held), work);
  const same = held => store.login ? store.login.same({id: held.id, generation: held.generation}) : true;
  /* 세대 펜스: 로그인 회차 → 지움 세대 차례로 본다 */
  function fence(held) {
    if (!same(held)) throw fail('AUTH_CHANGED');
    if (!store.sameEpoch(held)) throw fail('CHIEF_WIPED');
  }
  const guard = held => () => fence(held);
  const progress = (held, run, stepId = null) => { try { onProgress({compartment: held.compartment, runId: run.runId, status: run.status, stepId, memberHash: held.memberHash}); } catch { /* 화면 알림 실패는 무시 */ } };
  const track = p => { tasks.add(p); p.finally(() => tasks.delete(p)).catch(() => {}); return p; };
  const keepRaw = s => s.sensitivity !== '민감' && s.thirdParty !== true;

  /* ── 실행 파일 저장(상태 합산 → 원자 쓰기 → index 갱신) ── */
  /* recordRequest: 이 요청의 정상 답을 확정하는 저장만 requestId 접수를 함께 적는다(복구 · 거절 · dispatching 선기록은 적지 않는다) */
  const memKey = (held, runId) => held.memberHash + '/' + held.compartment + '/' + runId;
  async function save(held, run, {recordRequest = false, requestResult = null} = {}) {
    run.status = deriveRunStatus(run.steps);
    run.updatedAt = now();
    if (run.status === 'completed' && run.steps.length >= 1 && !run.brief) run.brief = briefOf(run);
    if (run.status !== 'completed') run.brief = null;
    run.completedArtifacts = artifactsOf(run.steps);
    await store.writeRun(held.memberHash, held.compartment, run, guard(held));
    const index = store.rollIndex(await store.readIndex(held.memberHash, held.compartment), now());
    const drop = store.upsertRun(index, {runId: run.runId, status: run.status, createdAt: run.createdAt, updatedAt: run.updatedAt, template: run.template || null});
    // 이 요청(requestId)의 접수를 실행 기록과 같은 원장 쓰기에 함께 남긴다(재시작 뒤 같은 요청이 일을 두 번 하지 않게). 먼저 적힌 답은 덮지 않는다
    if (recordRequest && typeof held.requestKey === 'string' && held.requestKey && !store.requestGet(index, held.requestKey)) store.requestPut(index, held.requestKey, requestResult || {ok: true, runId: run.runId}, now());
    await store.writeIndex(held.memberHash, held.compartment, index, guard(held));
    for (const id of drop) { mem.delete(memKey(held, id)); await store.removeRun(held.memberHash, held.compartment, id).catch(() => {}); }
    // 끝난 실행의 민감 원문(인자 · 확인 카드)은 메모리에서 바로 놓는다
    if (TERMINAL.includes(run.status)) mem.delete(memKey(held, run.runId));
    progress(held, run);
    return run;
  }
  const load = async (held, runId) => {
    const run = await store.readRun(held.memberHash, held.compartment, runId);
    if (!run || run.memberHash !== held.memberHash || run.compartment !== held.compartment) return null;
    return run;
  };
  const stepOf = (run, id) => run.steps.find(s => s.stepId === id) || null;
  function blockDependents(run, stepId, error = null) {
    for (const id of P.dependentsOf(run.steps, stepId)) {
      const s = stepOf(run, id);
      if (s && ['planning', 'awaiting_approval'].includes(s.status)) { revoke(s); s.status = 'blocked_dependency'; s.error = error; s.finishedAt = now(); }
    }
  }
  function revoke(step) {
    if (step.token && step.token.status === 'issued') { step.token.status = 'revoked'; step.token.revoked = [...(step.token.revoked || []), step.token.hash].slice(-10); }
  }

  /* ── 하위 기능 부르기(snapshot · act만) ── */
  /* 이 칸에 속한 부서만(개인 공간은 개인 공간으로 표시한 부서만) */
  async function deptsFor(held) {
    let list = [];
    try { list = await departments(held.account, held.compartment); } catch { list = []; }
    return P.filterDepartmentsByCompartment(list, held.compartment);
  }
  /* 금지 재검사용: 부서를 읽지 못하면 빈 목록으로 삼키지 않고 멈춘다(GA4: 열린 쪽으로 통과하지 않게) */
  async function deptsForStrict(held, code = 'NOT_AVAILABLE') {
    let list;
    try { list = await departments(held.account, held.compartment); } catch { throw fail(code); }
    if (!Array.isArray(list)) throw fail(code);
    return P.filterDepartmentsByCompartment(list, held.compartment);
  }
  /* 시작 · 승인 순간의 최신 부서로 칸 제한과 금지 사항을 다시 본다. 부서 단계의 부서가 사라졌으면 막는다 */
  async function recheckDept(held, step, code = 'NOT_AVAILABLE') {
    const rule = P.ruleOf(step.capability, step.method, step.action);
    if (!P.ruleAllowedIn(rule, held.compartment)) throw fail('CHIEF_ACTION_NOT_ALLOWED');
    const depts = await deptsForStrict(held, code);
    const dept = depts.find(d => d?.id === step.departmentId) || null;
    // 부서가 사라졌으면 실행하지 않는다(승인 순간이면 승인 상태가 낡은 것이다)
    if (!dept) throw fail(code === 'NOT_AVAILABLE' ? 'NOT_ALLOWED' : code);
    if (P.prohibited(dept, step.capability, step.action)) throw fail('CHIEF_DEPARTMENT_PROHIBITED');
  }
  async function deptOf(held, departmentId) {
    return (await deptsFor(held)).find(d => d?.id === departmentId) || null;
  }
  /* 경로 인자와 부서 폴더는 경계 가드를 먼저 지난다 */
  async function checkPaths(held, step, args) {
    const dept = await deptOf(held, step.departmentId);
    const allowed = [...(typeof allowedFolders === 'function' ? allowedFolders(held.account) || [] : []), ...(dept?.folder ? [dept.folder] : [])];
    const opts = {memberHash: held.memberHash, compartment: held.compartment, allowedFolders: allowed};
    const usesFolder = P.ruleOf(step.capability, step.method, step.action)?.usesFolder === true;
    // 부서 폴더가 없으면 상대 경로를 풀 기준이 없다
    if (usesFolder && !dept?.folder && (Array.isArray(args?.paths) ? args.paths : []).some(e => typeof e === 'string' && e && !path.isAbsolute(e))) throw fail('ORIGIN_BOUNDARY_VIOLATION');
    if (usesFolder && dept?.folder) {
      store.assertCustomerBoundary(dept.folder, opts);
      // 파일 경로 목록은 상대 경로면 부서 폴더 기준으로 풀어 본다(../ 로 밖을 가리키면 경계 위반이다)
      for (const entry of Array.isArray(args?.paths) ? args.paths : []) {
        if (typeof entry !== 'string' || !entry) continue;
        store.assertCustomerBoundary(path.isAbsolute(entry) ? entry : path.resolve(dept.folder, entry), opts);
      }
    }
    const walk = v => {
      if (typeof v === 'string') { for (const p of P.absolutePathsIn(' ' + v)) store.assertCustomerBoundary(p, opts); }
      else if (Array.isArray(v)) v.forEach(walk); else if (isObj(v)) Object.values(v).forEach(walk);
    };
    walk(args);
  }
  // 칸(scope)은 하위 기능 입력과 따로 건넨다. 본체가 그 칸에 속한 부서인지 한 번 더 본다
  const callSnapshot = (held, step) => Promise.resolve().then(() => office.snapshot(held.account, {feature: step.capability, departmentId: step.departmentId}, {compartment: held.compartment}));
  function callAct(held, step, args, runId = null) {
    fence(held); // 부작용 직전
    if (runId) { step.dispatched = true; dispatched.add(stepKey(held, runId, step.stepId)); }
    return office.act(held.account, {feature: step.capability, departmentId: step.departmentId, action: step.action, args}, () => { try { fence(held); return true; } catch { return false; } },
      {compartment: held.compartment});
  }
  const keysDigest = (rule, snap) => digestOf(Object.fromEntries((rule?.snapshotKeys || []).map(k => [k, snap?.[k] ?? null])));
  const isRunning = (rule, snap) => !!snap?.progress || (rule?.runningKeys || []).some(k => snap?.[k] === true || (k === 'task' && snap?.[k]));

  /* ── 확인 카드: 메인이 확정한 실행 페이로드와 스냅숏 판본 ── */
  /* 사서함 하나의 주소. <...> 앞 이름에 따옴표 밖 , ; < > 나 다른 주소가 섞인 여러 사서함 머리는 받지 않는다 */
  const addressOf = v => {
    const raw = typeof v === 'string' ? v.trim() : '';
    const m = /<([^<>\s]+)>$/.exec(raw);
    if (m && /[,;<>@]/.test(raw.slice(0, m.index).replace(/"(?:[^"\\]|\\.)*"/g, ''))) return '';
    // 도메인만 소문자로 맞춘다(로컬 부분의 대소문자는 다른 사서함일 수 있다)
    const a0 = m ? m[1] : raw, at = a0.lastIndexOf('@');
    const a = at > 0 ? a0.slice(0, at) + '@' + a0.slice(at + 1).toLowerCase() : a0;
    return /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(a) ? a : '';
  };
  async function preview(held, step, planArgs, run = null) {
    const rule = P.ruleOf(step.capability, step.method, step.action);
    // 폴더를 쓰는 단계는 파일 목록을 읽기 전에 경계 가드부터 지난다(허용 밖 폴더 목록을 확인 카드에 싣지 않는다)
    if (rule?.usesFolder) await checkPaths(held, step, planArgs || {});
    const snap = await withTimeout(callSnapshot(held, step), T.stepTimeoutMs);
    if (snap?.__timeout) throw fail('APPROVAL_STATE_STALE', {stepCode: 'STEP_TIMEOUT'});
    // 하위 기능의 AUTH_CHANGED라도 로그인이 그대로면 세션 중단이 아니라 이 단계의 거절이다
    if (!snap?.ok) throw fail(snap?.code === 'AUTH_CHANGED' && !same(held) ? 'AUTH_CHANGED' : 'APPROVAL_STATE_STALE', {stepCode: snap?.__thrown ? 'NOT_AVAILABLE' : snap?.code === 'AUTH_CHANGED' ? 'NOT_ALLOWED' : snap?.code || 'NOT_AVAILABLE'});
    if (step.capability === 'auto-reply' && step.action === 'draft-send') {
      const drafts = (Array.isArray(snap.drafts) ? snap.drafts : []).filter(isObj);
      const sendable = x => !!x && x.channel === 'mail' && x.status === 'approved' && !x.delivery && !x.wasSent;
      let d;
      if (typeof planArgs?.draftId === 'string') {
        // 고른 초안도 지금 보낼 수 있는 확인한 메일 초안이어야 한다
        d = drafts.find(x => x.id === planArgs.draftId);
        if (!sendable(d)) throw fail('APPROVAL_STATE_STALE', {stepCode: 'NO_APPROVED_DRAFT'});
      } else {
        d = drafts.filter(sendable).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0];
        if (!d) throw fail('APPROVAL_STATE_STALE', {stepCode: 'NO_APPROVED_DRAFT'});
        // 더 새 초안이 아직 확인 전이거나, 이 실행이 앞 단계에서 새 초안을 만들었는데 확인한 초안이 그 뒤에 갱신되지 않았으면
        // 이전 손님의 오래된 확인 초안을 대신 집지 않는다
        const newer = drafts.some(x => x.channel === 'mail' && ['pending', 'writing'].includes(x.status) && (x.updatedAt || 0) >= (d.updatedAt || 0));
        const madeHere = !!run && run.steps.some(s => s.capability === 'auto-reply' && ['check-now', 'draft-create'].includes(s.action) && s.stepId !== step.stepId)
          && (d.updatedAt || 0) < (run.createdAt || 0);
        if (newer || madeHere) throw fail('APPROVAL_STATE_STALE', {stepCode: 'NO_APPROVED_DRAFT'});
      }
      // 수신인은 원문 발신인뿐이다. 답장 주소가 발신인과 다르거나 계획 답이 다른 주소를 적으면 보내지 않는다
      const senderAddr = addressOf(d.sender);
      const hasReplyTo = d.replyTo != null && !(typeof d.replyTo === 'string' && !d.replyTo.trim());
      if (hasReplyTo && addressOf(d.replyTo) !== senderAddr) throw fail('CHIEF_RECIPIENT_MISMATCH');
      const to = senderAddr;
      if (!to) throw fail('CHIEF_RECIPIENT_MISMATCH');
      if (planArgs?.to != null && addressOf(planArgs.to) !== to) throw fail('CHIEF_RECIPIENT_MISMATCH');
      const conn = (Array.isArray(snap.mailSend?.connections) ? snap.mailSend.connections : []).find(c => c && !c.reconnect);
      if (!conn) throw fail('APPROVAL_STATE_STALE', {stepCode: 'CONSENT_REQUIRED'});
      const subjectBase = String(d.subject || '').trim();
      const subject = (/^re\s*:/i.test(subjectBase) ? subjectBase : 'Re: ' + (subjectBase || '문의 답장')).slice(0, 200);
      const payload = {draftId: d.id, to, subject, provider: conn.provider, fromAddress: conn.address, approvalHash: d.approvalHash, confirm: true};
      return {payload, targetSummary: {kind: 'mail', to, from: conn.address, subject, body: String(d.replyText || '')},
        snapshotDigest: digestOf({draft: {id: d.id, approvalHash: d.approvalHash, status: d.status, delivery: d.delivery ?? null, replyText: d.replyText, sender: d.sender, replyTo: d.replyTo ?? null, subject: d.subject}, conn: {provider: conn.provider, address: conn.address}})};
    }
    if (step.capability === 'harness-clean' && step.action === 'save-patch') {
      const v = snap.verified;
      if (!v?.passed || !Array.isArray(v.paths) || !v.paths.length) throw fail('APPROVAL_STATE_STALE', {stepCode: 'VERIFY_FIRST'});
      // 계획이 고른 뿌리 · 파일이 있으면 시험을 마친 목록 안에 모두 있어야 하고, 실행 페이로드는 그 고른 목록으로 고정한다
      if (typeof planArgs?.rootId === 'string' && planArgs.rootId && planArgs.rootId !== v.rootId) throw fail('APPROVAL_STATE_STALE', {stepCode: 'VERIFY_FIRST'});
      let files = [...v.paths];
      if (Array.isArray(planArgs?.paths) && planArgs.paths.length > 0) {
        if (!planArgs.paths.every(x => typeof x === 'string' && v.paths.includes(x))) throw fail('APPROVAL_STATE_STALE', {stepCode: 'VERIFY_FIRST'});
        files = [...new Set(planArgs.paths)];
      }
      // office-feature-harness-clean-host.cjs는 save-patch 인자를 ['paths', 'rootId']만 허용하므로 payload에는 이 둘만 싣고, 시험 판본 검증은 snapshotDigest에 둔다(CA14)
      const payload = {paths: files, rootId: v.rootId};
      await checkPaths(held, step, payload);
      return {payload, targetSummary: {kind: 'files', folder: typeof snap.folderName === 'string' ? snap.folderName : '', files: [...files]},
        snapshotDigest: digestOf({verified: {paths: v.paths, rootId: v.rootId, at: v.at ?? null, files: v.files ?? null}, verifiedDigest: digestOf({paths: files, rootId: v.rootId, at: v.at ?? null, files: v.files ?? null}), folderName: snap.folderName ?? null})};
    }
    // 주의 모드로 확인을 받게 된 초안
    const payload = planArgs || {};
    return {payload, targetSummary: {kind: 'draft', title: step.title, place: LABEL[step.capability]}, snapshotDigest: keysDigest(rule, snap)};
  }
  const bindingOf = (held, run, step, argsDigest, previewSnapshotDigest, expiresAt) => ({memberHash: held.memberHash, compartment: held.compartment, sessionGeneration: held.generation,
    runId: run.runId, stepId: step.stepId, planVersion: run.planVersion, action: step.action, argsDigest, previewSnapshotDigest, expiresAt});
  /* 단계 인자. 메일 보내기가 초안을 고르지 않았으면 앞서 끝난 초안 쓰기 단계가 만든 초안을 쓴다(그 초안이 확인 전이면 미리보기가 거절한다) */
  function argsFor(held, run, step) {
    const base = memOf(held, run.runId).args.get(step.stepId) ?? step.args ?? {};
    if (step.capability !== 'auto-reply' || step.action !== 'draft-send' || (typeof base?.draftId === 'string' && base.draftId)) return base;
    const before = new Set(), queue = [...step.dependsOn];
    while (queue.length) { const id = queue.shift(); if (before.has(id)) continue; before.add(id); queue.push(...(stepOf(run, id)?.dependsOn || [])); }
    const made = [...run.steps].reverse().find(s => before.has(s.stepId) && s.capability === 'auto-reply' && s.action === 'draft-create' && s.status === 'completed' && typeof s.result?.draftId === 'string');
    return made ? {...base, draftId: made.result.draftId} : base;
  }
  const draftIdOf = res => [res?.draft?.id, res?.draftId, res?.id].find(v => typeof v === 'string' && v) || null;
  async function issue(held, run, step) {
    const m = memOf(held, run.runId);
    const pv = await preview(held, step, argsFor(held, run, step), run);
    const argsDigest = digestOf(pv.payload), expiresAt = now() + T.tokenTtlMs;
    const hash = sha256(canonical(bindingOf(held, run, step, argsDigest, pv.snapshotDigest, expiresAt)) + '|' + crypto.randomUUID());
    revoke(step);
    step.token = {status: 'issued', hash, expiresAt, issuedAt: now(), argsDigest, previewSnapshotDigest: pv.snapshotDigest, planVersion: run.planVersion,
      sessionGeneration: held.generation, revoked: step.token?.revoked || []};
    m.previews.set(step.stepId, {payload: pv.payload, targetSummary: pv.targetSummary, hash});
    step.targetSummary = keepRaw(step) ? JSON.stringify(pv.targetSummary).slice(0, 4000) : null;
    step.status = 'awaiting_approval';
  }

  /* ── 복구: 이전 세션(부팅 · 로그인 회차가 다름)의 단계 정리 ── */
  async function recover(held) {
    const index = await store.readIndex(held.memberHash, held.compartment);
    const e = await store.loadEpochs(held.memberHash);
    if (e.pending.includes(held.compartment)) return; // 끝나지 않은 지우기 칸의 이전 세대 실행은 갱신하지 않는다
    const rowOf = new Map(index.runs.map(r => [r.runId, r]));
    // 원장에 없는 실행 파일(실행 파일만 쓰고 원장 쓰기 전에 멈춘 것)도 함께 본다
    const ids = [...index.runs.filter(r => !TERMINAL.includes(r.status)).map(r => r.runId), ...(await store.listRunIds(held.memberHash, held.compartment)).filter(id => !rowOf.has(id))];
    for (const runId of ids) {
      const row = rowOf.get(runId) || null;
      const run = await load(held, runId).catch(() => null);
      if (!run || run.wipeEpoch !== held.epoch) continue;
      const old = run.session?.bootId !== bootId || run.session?.generation !== held.generation;
      if (!old) {
        // 같은 세션인데 act()를 부르거나 결과를 적는 이가 없는 dispatching(원장 쓰기 실패 등)과 미는 이가 없는 running은 갇히지 않게 닫는다
        let stuck = false;
        const driven = driving.has(lineKey(held) + '/' + run.runId);
        for (const s of run.steps) {
          if (s.status === 'running' && !driven) { s.status = 'failed'; s.error = s.error || 'FAILED'; blockDependents(run, s.stepId, s.error); s.finishedAt = now(); stuck = true; continue; }
          if (s.status !== 'dispatching' || inflightDispatch.has(stepKey(held, run.runId, s.stepId))) continue;
          if (s.actionKind === 'irreversible') { s.status = 'outcome_unknown'; s.error = 'OUTCOME_UNKNOWN'; }
          else { s.status = 'failed'; s.error = s.error || 'STORAGE'; blockDependents(run, s.stepId, s.error); }
          s.finishedAt = now(); stuck = true;
        }
        // 실행 파일과 원장 상태가 멈춤으로 어긋났으면 원장을 맞춘다
        if (stuck || !row || row.status !== deriveRunStatus(run.steps)) await save(held, run);
        // 승인한 실행의 남은 단계는 다시 민다(줄을 비운 뒤에 돈다)
        const ready = run.steps.some(s => s.status === 'planning' && s.dependsOn.every(d => !['planning', 'awaiting_approval', 'running', 'dispatching'].includes(stepOf(run, d)?.status)));
        if ((stuck || ready) && run.approvedAt && !driven) void drive(held, run.runId);
        continue;
      }
      let changed = false;
      // 넘긴 뒤 답을 못 받은 되돌릴 수 없는 단계가 먼저다
      for (const s of run.steps) if (s.status === 'dispatching') { s.status = 'outcome_unknown'; s.error = 'OUTCOME_UNKNOWN'; s.finishedAt = now(); changed = true; }
      for (const s of run.steps) if (ACTIVE.includes(s.status)) { revoke(s); s.status = 'interrupted'; s.error = s.error || 'INTERRUPTED'; s.finishedAt = now(); changed = true; }
      run.session = {bootId, generation: held.generation};
      mem.delete(memKey(held, run.runId));
      if (changed || !row || row.status !== deriveRunStatus(run.steps) || run.status !== deriveRunStatus(run.steps)) await save(held, run);
      else await store.writeRun(held.memberHash, held.compartment, run, guard(held));
    }
  }
  /* 하위 기능 결과를 기다리는 단계: 공개 snapshot에서 끝났는지 보거나 24시간이 지나면 실패로 닫는다 */
  async function pollSubmitted(held) {
    const index = await store.readIndex(held.memberHash, held.compartment);
    if ((await store.loadEpochs(held.memberHash)).pending.includes(held.compartment)) return;
    for (const row of index.runs) {
      // 확인을 기다리는 실행 안의 독립 결과 기다림 단계도 정산한다
      if (TERMINAL.includes(row.status)) continue;
      const run = await load(held, row.runId).catch(() => null);
      if (!run || run.wipeEpoch !== held.epoch || !run.steps.some(s => s.status === 'submitted')) continue;
      let changed = false;
      for (const s of run.steps) {
        if (s.status !== 'submitted') continue;
        // 24시간이 지났어도 이미 끝난 작업이면 그 결과가 먼저다
        const done = await settleQueued(held, s);
        // 남의 산출물 번호를 새로 봤으면 원장에 남긴다(GA1)
        if (done.seenForeignId) changed = true;
        if (done.state === 'pending' && now() - (s.queue?.submittedAt || 0) > T.featureResultMs) { s.status = 'failed'; s.error = 'STEP_TIMEOUT'; s.finishedAt = now(); blockDependents(run, s.stepId, 'STEP_TIMEOUT'); changed = true; continue; }
        // 기한(24시간)을 넘겨 끝난 작업은 늦게 조회한 것이 아니라 기한 초과다(taskId와 일치하는 출처의 시각만 본다: GA6)
        const tid = typeof s.queue?.taskId === 'string' && s.queue.taskId ? s.queue.taskId : null;
        const doneAt = tid
          ? (done.snap?.last?.id === tid ? done.snap.last?.at : done.snap?.read?.taskId === tid ? done.snap.read?.at : done.snap?.completedTaskId === tid ? done.snap?.read?.at : undefined)
          : (done.snap?.last?.at ?? done.snap?.read?.at);
        if (done.state === 'completed' && Number.isFinite(doneAt) && doneAt > (s.queue?.submittedAt || 0) + T.featureResultMs) { s.status = 'failed'; s.error = 'STEP_TIMEOUT'; s.finishedAt = now(); blockDependents(run, s.stepId, 'STEP_TIMEOUT'); changed = true; continue; }
        if (done.state === 'completed') { s.status = 'completed'; s.result = {summary: summarize(s, done.snap), digest: done.digest}; s.finishedAt = now(); changed = true; }
        else if (done.state === 'failed') { s.status = 'failed'; s.error = done.error; s.finishedAt = now(); blockDependents(run, s.stepId, done.error); changed = true; }
      }
      if (changed) await save(held, run);
    }
  }
  /* 큐에 넘긴 단계가 끝났는가: {state: 'pending' | 'completed' | 'failed'}.
     내 작업 번호가 보이면 그것으로 판단하고, 남의 작업 실패를 내 완료로 착각하지 않는다.
     작업 번호를 돌려주지 않는 기능은 실패 표식이 없고 결과 영역(read · items · latest)이 제출 때와 달라졌을 때만 완료다 */
  /* 2단계 결과 영역(draftRun · revision)은 값이 있을 때만 더한다(1단계 기능의 기준 해시는 그대로다) */
  const withExtra = (base, snap, keys) => { for (const k of keys) if (snap?.[k] != null) base[k] = snap[k]; return base; };
  // 고른 시안(activeKit)은 결과 영역이 아니다. 시안 만들기 뒤 손님이 기존 시안만 바꿔도 새 시안 완료로 보지 않는다(GA8)
  const readDigestOf = snap => digestOf(withExtra({read: snap?.read ?? null, items: snap?.items ?? null, latest: snap?.latest ?? null}, snap, ['draftRun', 'revision']));
  const lastDigestOf = snap => digestOf({last: snap?.last ?? null, lastError: snap?.lastError ?? null, state: snap?.state ?? null, error: snap?.error ?? null});
  // 기준 스냅숏과 같은 실패인지는 lastError 자체만 비교한다(state만 바뀌어도 이전 실패를 새 실패로 보지 않게: 3회차 GA5)
  const lastErrorDigestOf = snap => digestOf(snap?.lastError ?? null);
  const errCode = v => (typeof v === 'string' && /^[A-Z][A-Z0-9_]{1,40}$/.test(v) ? v : 'QUEUE_FAILED');
  /* 다른 작업의 결과로 한 번이라도 보인 산출물 번호(read · draftRun · revision의 id)를 step.queue.foreignResultIds에 적는다(중복 없이 최대 32개).
     뒤 조회에서 그 산출물의 작업 번호가 사라져도 내 완료로 치지 않는다(GA1). 새로 적었으면 참이다.
     내 작업 번호를 모르면 누가 남인지 가릴 수 없으니 아무것도 적지 않는다(2회차 GA2).
     다른 작업의 완료 번호(completedTaskId)가 보이면 그때 함께 보인 무태그 산출물도 남의 것으로 적는다(2회차 GA10) */
  const FOREIGN_IDS_MAX = 32;
  function noteForeignResults(step, snap) {
    if (!isObj(step.queue)) return false;
    const taskId = typeof step.queue.taskId === 'string' && step.queue.taskId ? step.queue.taskId : null;
    if (!taskId) return false;
    const seen = Array.isArray(step.queue.foreignResultIds) ? step.queue.foreignResultIds.filter(x => typeof x === 'string') : [];
    // 다른 작업의 완료는 completedTaskId뿐 아니라 queueJudge와 같은 기준의 last 완료(status completed · ok true)로도 온다(3회차 GA6)
    const last = isObj(snap?.last) ? snap.last : null;
    const lastId = typeof last?.id === 'string' && last.id ? last.id : null;
    const foreignLastDone = !!lastId && lastId !== taskId && (last.status === 'completed' || last.ok === true);
    const foreignDone = (typeof snap?.completedTaskId === 'string' && !!snap.completedTaskId && snap.completedTaskId !== taskId) || foreignLastDone;
    let added = false;
    for (const out of [snap?.read, snap?.draftRun, snap?.revision]) {
      if (!isObj(out) || out.id == null || out.taskId === taskId) continue;
      // 남의 작업 번호가 찍힌 산출물, 또는 남의 완료 번호와 함께 보인 무태그 산출물
      if (!(typeof out.taskId === 'string' && out.taskId) && !foreignDone) continue;
      const id = String(out.id);
      if (!seen.includes(id)) { seen.push(id); added = true; }
    }
    if (added) step.queue.foreignResultIds = seen.slice(-FOREIGN_IDS_MAX);
    return added;
  }
  async function queueDone(held, step) {
    const snap = await withTimeout(callSnapshot(held, step), T.stepTimeoutMs);
    if (!snap?.ok || snap.__timeout || snap.__thrown) return {state: 'pending'};
    // 호출부(pollSubmitted · driveOnce)가 seenForeignId를 보고 원장에 저장한다
    const seenForeignId = noteForeignResults(step, snap);
    const done = queueJudge(step, snap);
    return seenForeignId ? {...done, seenForeignId: true} : done;
  }
  function queueJudge(step, snap) {
    const rule = P.ruleOf(step.capability, step.method, step.action);
    if (isRunning(rule, snap)) return {state: 'pending'};
    const q = step.queue || {};
    const taskId = typeof q.taskId === 'string' && q.taskId ? q.taskId : null;
    const last = isObj(snap.last) ? snap.last : null;
    const lastId = typeof last?.id === 'string' ? last.id : null;
    const lastFailed = last?.status === 'failed' || last?.ok === false;
    const failedMark = snap.state === 'failed' || snap.state?.status === 'failed' || lastFailed || (typeof snap.error === 'string' && !!snap.error)
      || (snap.lastError != null && snap.lastError !== '' && snap.lastError !== false);
    const digest = keysDigest(rule, snap);
    const errorOf = () => errCode(last?.reason || last?.code || (isObj(snap.lastError) ? snap.lastError.code : snap.lastError) || snap.error || snap.state?.code);
    // 2단계 큐(브랜딩 · 홈페이지): 명시적 작업 번호가 없으면 결과 번호와 시각으로만 판정한다(GA11)
    const resultKey = RESULT_OF[step.capability + ':' + step.action];
    // 이 단계의 결과 칸(read · draftRun · revision 가운데 하나)에 찍힌 작업 번호만 이 단계의 명시적 번호다(2회차 GA3)
    const targetOut = resultKey ? snap[resultKey[0]] : null;
    const targetTask = typeof targetOut?.taskId === 'string' && targetOut.taskId ? targetOut.taskId : null;
    const explicitTask = (typeof snap.completedTaskId === 'string' && !!snap.completedTaskId) || (typeof snap.read?.taskId === 'string' && !!snap.read.taskId) || !!lastId
      || (!!taskId && !!targetTask);
    if (resultKey && !explicitTask) return resultDone(step, snap, q, taskId, resultKey, digest, errorOf);
    if (taskId) {
      // ① 내 작업 번호가 last에 있고 실패면, completedTaskId가 다른 작업이어도 즉시 내 실패다(GA5 · Carbon R4 #2)
      if (lastId === taskId && lastFailed) return {state: 'failed', error: errorOf()};
      // 이 단계의 결과 칸에 내 작업 번호가 찍혔으면 다른 칸(이전 생성의 draftRun 등)의 번호와 상관없이 결과 칸으로 판정한다(2회차 GA3)
      if (resultKey && targetTask === taskId) return resultDone(step, snap, q, taskId, resultKey, digest, errorOf);
      // 다른 작업의 완료 번호만 보이면 내 완료가 아니다
      if (typeof snap.completedTaskId === 'string' && snap.completedTaskId && snap.completedTaskId !== taskId) return {state: 'pending'};
      // ② 내 작업 번호가 보인다. 다른 작업의 last 실패(lastId && lastId !== taskId)는 내 작업에 덮어씌우지 않는다(GA5)
      const foreignLastFail = lastFailed && lastId && lastId !== taskId;
      const myFailed = (lastId === taskId && lastFailed) || (!foreignLastFail && failedMark);
      if (snap.read?.taskId === taskId || snap.completedTaskId === taskId) {
        return myFailed ? {state: 'failed', error: errorOf()} : {state: 'completed', snap, digest};
      }
      if (lastId === taskId) {
        if (myFailed) return {state: 'failed', error: errorOf()};
        // last.id만 같은 빈 객체({id: taskId})가 아니라 완료 표식이나 새 산출물 근거가 있을 때만 완료다(GA31)
        const explicitOk = last?.status === 'completed' || last?.ok === true || (q.baseReadDigest != null && readDigestOf(snap) !== q.baseReadDigest);
        return explicitOk ? {state: 'completed', snap, digest} : {state: 'pending'};
      }
      // ③ 다른 작업 번호가 보이면 결과 영역이 바뀌었어도 남의 작업이다(내 완료 · 실패로 치지 않는다)
      if (lastId || (typeof snap.read?.taskId === 'string' && snap.read.taskId) || targetTask) return {state: 'pending'};
    }
    // 제출 전 스냅숏을 못 읽었으면 「달라졌다」만으로는 판정하지 않는다. 제출 뒤 시각이 적힌 결과 · 실패만 본다
    if (q.baseSnapshotFailed === true) {
      const after = v => Number.isFinite(v) && v >= (q.submittedAt || 0);
      if (lastFailed && after(last?.at)) return {state: 'failed', error: errorOf()};
      if (!failedMark && (after(snap.read?.at) || after(last?.at))) return {state: 'completed', snap, digest};
      return {state: 'pending'};
    }
    // ③ 작업 번호가 없는 기능: 제출 뒤 새로 생긴 실패 표식은 실패, 결과 영역이 바뀌었으면 완료
    if (failedMark) {
      if (q.baseLastDigest !== undefined && lastDigestOf(snap) !== q.baseLastDigest) return {state: 'failed', error: errorOf()};
      return {state: 'pending'};
    }
    if (q.baseReadDigest !== undefined) return readDigestOf(snap) !== q.baseReadDigest ? {state: 'completed', snap, digest} : {state: 'pending'};
    // 앞 판(baseDigest만 적어 둔 실행)
    return digest !== q.baseDigest ? {state: 'completed', snap, digest} : {state: 'pending'};
  }

  /* 작업 번호 없는 2단계 큐 결과: 결과 객체의 번호가 제출 전과 달라졌고, 시각이 있으면 제출 뒤에 생긴 것일 때만 내 완료다.
     실패 표식(lastError)도 시각이 있으면 제출 뒤의 것만 내 실패로 본다. 다른 작업 번호가 찍혀 있으면 기다린다 */
  /* 홈페이지 · 브랜딩은 만들기와 다듬기가 lastError 하나를 함께 쓴다. 종류(kind)가 적힌 실패는 이 단계의 종류일 때만 내 실패다(GA2) */
  function errorKindMine(step, err) {
    if (!isObj(err) || typeof err.kind !== 'string') return true;
    if (step.capability === 'homepage') {
      if (step.action === 'generate') return err.kind === 'generate' || err.kind === 'generate-template';
      if (step.action === 'revise') return err.kind === 'revise';
    }
    return err.kind === step.action;
  }
  function resultDone(step, snap, q, taskId, [field, baseField], digest, errorOf) {
    // 하위 기능은 접수 중(act 안)에 실패 · 결과 시각을 적을 수 있어, 실제 act() 호출 직전 시각(actAt)과 제출 시각 가운데 앞선 쪽부터 본다(3회차 GA13).
    // actAt이 없는 구판 저장본만 기준 스냅숏 조회 시작 시각(baseAt)으로 물러난다
    const marks = Number.isFinite(q.actAt) ? [q.actAt, q.submittedAt].filter(Number.isFinite) : [q.submittedAt, q.baseAt].filter(Number.isFinite);
    const since = marks.length ? Math.min(...marks) : 0;
    const foreign = v => typeof v === 'string' && !!v && v !== taskId;
    // 이 단계의 결과 칸에 남의 번호가 찍혀 있으면 기다린다. 다른 칸(수정 단계에서 본 이전 생성의 draftRun 등)은 이 단계와 상관없다(2회차 GA3)
    if (taskId && foreign(snap[field]?.taskId)) return {state: 'pending'};
    // 결과 칸에 내 작업 번호가 찍혔으면 다음 작업의 대기 · 진행 번호가 그 완료를 막지 않는다(3회차 GA11)
    const mineTagged = !!(taskId && isObj(snap[field]) && snap[field].taskId === taskId);
    if (!mineTagged && taskId && [snap.pendingTaskId, snap.runningTaskId].some(foreign)) return {state: 'pending'};
    const err = snap.lastError;
    if (err != null && err !== '' && err !== false) {
      const at = isObj(err) ? err.at : undefined;
      // 제출 전 기준 스냅숏에 이미 똑같이 들어 있던 실패 표식은 시각이 조회 시작 뒤여도 내 실패가 아니다(2회차 GA1).
      // 기준과 달라졌을 때만 시각으로 보고, 시각이 없으면 기준을 읽어 둔 경우에만 새 실패로 본다
      // lastError 자체만 기준과 비교한다(state만 바뀐 조회에서 이전 실패를 내 실패로 보지 않게: 3회차 GA5). 기준 lastError 해시가 없는 구판 저장본만 예전 비교로 물러난다
      const hasActAt = Number.isFinite(q.actAt);
      const hasErrBase = Object.hasOwn(q, 'baseLastErrorDigest');
      if (hasActAt && (hasErrBase || q.baseSnapshotFailed === true)) {
        const sameAsBase = q.baseSnapshotFailed !== true && q.baseLastErrorDigest != null && lastErrorDigestOf(snap) === q.baseLastErrorDigest;
        const fresh = !sameAsBase && (Number.isFinite(at) ? at >= since : q.baseSnapshotFailed !== true && q.baseLastErrorDigest != null);
        const mine = !(isObj(err) && taskId && foreign(err.taskId)) && errorKindMine(step, err);
        if (fresh && mine) return {state: 'failed', error: errorOf()};
      } else {
        // 구판 저장 큐(호출 직전 시각이나 lastError 단독 기준 해시가 없음): state만 바뀐 이전 실패를 내 실패로 보지 않게(4회차 GA2),
        // 내 작업 번호가 명시된 실패이거나, 접수 뒤 시각이 확실하고 기준과 다른 무태그 실패만 내 실패로 본다
        const explicitMine = isObj(err) && !!taskId && err.taskId === taskId;
        if (explicitMine) {
          if (errorKindMine(step, err)) return {state: 'failed', error: errorOf()};
        } else {
          const afterSubmit = Number.isFinite(at) && Number.isFinite(q.submittedAt) && at > q.submittedAt;
          const sameAsBase = q.baseSnapshotFailed !== true && q.baseLastDigest != null && lastDigestOf(snap) === q.baseLastDigest;
          const notForeign = !(isObj(err) && taskId && foreign(err.taskId));
          if (afterSubmit && !sameAsBase && notForeign && errorKindMine(step, err)) return {state: 'failed', error: errorOf()};
        }
      }
    }
    const out = snap[field];
    // 결과 칸에 내 작업 번호가 찍혔으면 그 자체가 내 완료다(2회차 GA3)
    if (mineTagged) return {state: 'completed', snap, digest};
    if (!isObj(out) || out.id == null) return {state: 'pending'};
    // 다른 작업의 결과로 본 적 있는 산출물은 작업 번호가 사라져도 내 완료가 아니다(GA1)
    if (Array.isArray(q.foreignResultIds) && q.foreignResultIds.includes(String(out.id))) return {state: 'pending'};
    // 제출 전 결과 번호를 모르면(제출 전 스냅숏 실패 · 앞 판 실행) 제출 뒤 시각이 적힌 결과만 본다
    const baseKnown = Object.hasOwn(q, baseField) && q.baseSnapshotFailed !== true;
    if (baseKnown && out.id === q[baseField]) return {state: 'pending'};
    if (Number.isFinite(out.at) ? out.at < since : !baseKnown) return {state: 'pending'};
    return {state: 'completed', snap, digest};
  }

  /* ── 단계 돌리기 ── */
  function validOutput(res, step = null) {
    if (!(isObj(res) && Object.keys(res).length > 0 && res.ok !== false && !res.__timeout && !res.__thrown && !hasSecret(JSON.stringify(res)))) return false;
    if (step?.capability === 'auto-reply' && step.action === 'draft-create') {
      // 빈 초안(drafted: 0 · draft: null)은 초안을 만든 것이 아니다
      if (res.drafted === 0 || res.hasReply === false || (Object.hasOwn(res, 'draft') && res.draft == null)) return false;
      const has = v => v != null && v !== '' && v !== 0 && v !== false && !(Array.isArray(v) && !v.length) && !(isObj(v) && !Object.keys(v).length);
      // {ok: true}만 온 답은 초안을 만든 것이 아니다
      return ['draft', 'id', 'draftId', 'drafted', 'replyText'].some(k => has(res[k]));
    }
    return true;
  }
  /* 검수 차례에 넘기는 원문 없는 구조 칸 */
  function structureOf(res) {
    const o = {};
    if (typeof res?.draftId === 'string') o.draftId = res.draftId.slice(0, 80);
    else if (typeof res?.draft?.id === 'string') o.draftId = res.draft.id.slice(0, 80);
    if (Number.isSafeInteger(res?.drafted)) o.drafted = res.drafted;
    const reply = typeof res?.replyText === 'string' ? res.replyText : typeof res?.draft?.replyText === 'string' ? res.draft.replyText : null;
    o.hasReply = typeof res?.hasReply === 'boolean' ? res.hasReply : !!(reply && reply.trim());
    if (reply != null) o.replyLength = reply.length;
    const st = typeof res?.status === 'string' ? res.status : res?.draft?.status;
    if (typeof st === 'string' && /^[A-Za-z_-]{1,40}$/.test(st)) o.status = st;
    if (Array.isArray(res?.warnings)) o.warnings = res.warnings.filter(w => typeof w === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(w)).slice(0, 10);
    return o;
  }
  /* 초안 검수: 검수 차례가 있으면 예외 · 시간 초과 · ok가 참이 아닌 답은 모두 통과시키지 않는다 */
  /* budget: 그 단계 120초 예산에서 남은 시간(act와 검수가 한 예산을 나눈다) */
  async function reviewOk(held, step, res, budget = T.stepTimeoutMs) {
    if (typeof reviewTurn !== 'function' || step.actionKind !== 'draft') return true;
    const revStart = now(), revLeft = () => Math.max(1, budget - (now() - revStart));
    fence(held);
    let model = null;
    try {
      const m = workflowModel ? await withTimeout(Promise.resolve().then(() => workflowModel(held.account, 'reviewFinal')), revLeft()) : null;
      if (m && !m.__timeout && !m.__thrown) model = m;
    } catch { model = null; }
    if (now() - revStart >= budget) return false;
    // 계정 전환 · 지우기 뒤에는 이전 회원의 초안 정보로 검수 차례를 부르지 않는다
    fence(held);
    const r = await withTimeout(Promise.resolve().then(() => reviewTurn({capability: step.capability, action: step.action, summary: summarize(step, res), structure: structureOf(res), model,
      account: held.account, compartment: held.compartment})), revLeft());
    return isObj(r) && r.ok === true && !r.__timeout && !r.__thrown;
  }
  /* 칸 줄 안에서 디스크의 단계가 아직 그 상태인지 보고, 맞을 때만 넘김 표시를 한 뒤 act()를 부르게 한다(취소와 시작이 엇갈리지 않게) */
  function claim(held, runId, stepId, status, mark) {
    return inLine(held, async () => {
      fence(held);
      const cur = await load(held, runId).catch(() => null);
      const s = cur && stepOf(cur, stepId);
      if (!s || s.status !== status || cur.wipeEpoch !== held.epoch) return false;
      if (mark) dispatched.add(stepKey(held, runId, stepId));
      return true;
    });
  }
  /* 큐에 넘기기 전 스냅숏 기준. 못 읽었으면 그렇다고 적는다 */
  async function queueBase(held, step, rule) {
    // 기준 시각은 스냅숏을 읽기 시작한 때다. 스냅숏을 못 읽었어도 남겨 접수 도중 적힌 결과를 놓치지 않는다(GA14)
    const baseAt = now();
    const s = await withTimeout(callSnapshot(held, step), T.stepTimeoutMs);
    // 2단계 결과 영역은 작업 번호가 없어 제출 전 결과 번호(read · draftRun · revision의 id)를 함께 적어 둔다(GA11)
    return s?.ok && !s.__timeout && !s.__thrown ? {baseDigest: keysDigest(rule, s), baseReadDigest: readDigestOf(s), baseLastDigest: lastDigestOf(s),
      baseLastErrorDigest: lastErrorDigestOf(s), baseReadId: s.read?.id ?? null, baseDraftRunId: s.draftRun?.id ?? null, baseRevisionId: s.revision?.id ?? null, baseAt}
      : {baseDigest: null, baseReadDigest: null, baseLastDigest: null, baseLastErrorDigest: null, baseSnapshotFailed: true, baseAt};
  }
  const queueOf = (res, base, actAt) => ({taskId: typeof res?.id === 'string' ? res.id : typeof res?.taskId === 'string' ? res.taskId : null, submittedAt: now(), ...base,
    ...(Number.isFinite(actAt) ? {actAt} : {})});
  /* 큐 완료: 끝난 결과도 출력 검증과(초안이면) 검수를 지나야 완료다 */
  async function settleQueued(held, step) {
    const done = await queueDone(held, step).catch(() => ({state: 'pending'}));
    if (done.state !== 'completed') return done;
    return validOutput(done.snap, step) && await reviewOk(held, step, done.snap) ? done : {state: 'failed', error: 'INVALID_OUTPUT'};
  }
  async function execute(held, run, step) {
    const m = memOf(held, run.runId);
    const args = m.args.get(step.stepId) ?? step.args ?? {};
    await checkPaths(held, step, args);
    const rule = P.ruleOf(step.capability, step.method, step.action);
    if (!rule) throw fail('CHIEF_ACTION_NOT_ALLOWED');
    // 시작하는 순간의 최신 부서 금지 사항을 다시 본다(부서를 읽지 못하면 NOT_AVAILABLE로 멈춘다: GA4)
    await recheckDept(held, step, 'NOT_AVAILABLE');
    const base = rule.queue ? await queueBase(held, step, rule) : null;
    // 제출 전 스냅숏을 읽는 사이에 붙은 금지도 막는다(GA3)
    if (rule.queue) await recheckDept(held, step, 'NOT_AVAILABLE');
    // 읽기 · 초안은 검증에 실패하면 한 번만 다시 한다. 큐에 넘기는 단계는 한 번만 넘긴다(두 번 넘기면 일이 두 번 돈다)
    const maxAttempts = rule.queue ? 1 : 2;
    let res = null, actAt;
    // 단계 하나는 act()와 검수, 다시 하기까지 120초 예산 하나를 나눈다
    const stepStart = now(), left = () => Math.max(1, T.stepTimeoutMs - (now() - stepStart));
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      fence(held);
      if (!await claim(held, run.runId, step.stepId, 'running', step.method !== 'snapshot')) return {status: 'cancelled', error: 'CANCELLED'};
      // 하위 기능을 부르기 직전마다 최신 부서 금지를 다시 본다(첫 시도 실패 뒤 다시 하기 사이에 붙은 금지 포함: GA3)
      await recheckDept(held, step, 'NOT_AVAILABLE');
      fence(held);
      // 실제 act() 호출 직전 시각. 기준 스냅숏 조회 중에 적힌 이전 작업의 실패를 내 실패로 보지 않는 경계다(3회차 GA13)
      actAt = now();
      res = await withTimeout(step.method === 'snapshot' ? callSnapshot(held, step) : callAct(held, step, args, run.runId), left());
      step.attempts = attempt + 1;
      if (res?.__timeout) return {status: 'failed', error: 'STEP_TIMEOUT'};
      // 하위 기능의 AUTH_CHANGED라도 로그인이 그대로면 이 단계의 거절로 닫는다(running에 갇히지 않게)
      if (res?.code === 'AUTH_CHANGED') { if (!same(held)) throw fail('AUTH_CHANGED'); return {status: 'failed', error: 'NOT_ALLOWED'}; }
      // 큐 접수 답은 최종 결과가 아니라 검수하지 않는다(완료를 확인할 때 검증한다)
      if (validOutput(res, rule.queue ? null : step) && (rule.queue || await reviewOk(held, step, res, left()))) break;
      if (now() - stepStart >= T.stepTimeoutMs) return {status: 'failed', error: 'STEP_TIMEOUT'};
      if (attempt === maxAttempts - 1) return {status: 'failed', error: typeof res?.code === 'string' ? res.code : 'INVALID_OUTPUT'};
    }
    if (rule.queue) return {status: 'submitted', queue: queueOf(res, base, actAt)};
    const madeDraft = step.capability === 'auto-reply' && step.action === 'draft-create' ? draftIdOf(res) : null;
    return {status: 'completed', result: {summary: summarize(step, res), digest: digestOf(Object.fromEntries((rule.snapshotKeys || []).map(k => [k, res?.[k] ?? null]))), ...(madeDraft ? {draftId: madeDraft} : {})}};
  }

  /* 실행 하나를 막힐 때까지 앞으로 민다. 같은 실행을 두 번 밀지 않는다 */
  function drive(held, runId) {
    const key = lineKey(held) + '/' + runId;
    const cur = driving.get(key);
    if (cur) { cur.again = true; return cur.promise; }
    const slot = {again: false, promise: null};
    slot.promise = track((async () => {
      try {
        do { slot.again = false; await driveOnce(held, runId); } while (slot.again);
      } catch { /* 펜스에 걸리면 멈춘다. 복구가 정리한다 */ } finally { driving.delete(key); }
    })());
    driving.set(key, slot);
    return slot.promise;
  }
  async function driveOnce(held, runId) {
    for (let guardCount = 0; guardCount < 50; guardCount++) {
      const pick = await inLine(held, async () => {
        fence(held);
        const run = await load(held, runId);
        if (!run || run.wipeEpoch !== held.epoch) return null;
        let changed = false, waiting = null, chosen = null;
        for (const id of P.checkDag(run.steps)) {
          const s = stepOf(run, id);
          if (s.status !== 'planning') continue;
          const deps = s.dependsOn.map(d => stepOf(run, d));
          if (deps.some(d => BAD_DEP.includes(d.status))) { s.status = 'blocked_dependency'; s.error = 'DEPENDENCY'; s.finishedAt = now(); changed = true; continue; }
          if (deps.some(d => d.status === 'submitted')) { waiting ??= {step: s, deps: deps.filter(d => d.status === 'submitted')}; continue; }
          if (!deps.every(d => d.status === 'completed')) continue;
          if (s.requiresApproval) {
            try { await issue(held, run, s); }
            catch (e) {
              if (e.code === 'AUTH_CHANGED' || e.code === 'CHIEF_WIPED') throw e;
              const code = e.code === 'CHIEF_RECIPIENT_MISMATCH' ? e.code : e.stepCode || e.code || 'APPROVAL_STATE_STALE';
              if (TRANSIENT.includes(code)) {
                // 잠깐 못 읽은 것: 확인 카드 없이 기다림으로 두고 다음 snapshot이 다시 발급한다
                revoke(s); s.status = 'awaiting_approval'; s.error = null;
              } else {
                s.status = 'failed'; s.error = code; s.finishedAt = now();
                blockDependents(run, s.stepId);
              }
            }
            changed = true;
            continue;
          }
          if (!chosen) { chosen = s; s.status = 'running'; s.startedAt = now(); changed = true; }
        }
        if (changed) await save(held, run);
        return {run, chosen: chosen ? chosen.stepId : null, waiting};
      });
      if (!pick) return;
      if (pick.chosen) {
        const step = stepOf(pick.run, pick.chosen);
        const sk = stepKey(held, runId, pick.chosen);
        let out;
        try { out = await execute(held, pick.run, step); }
        catch (e) {
          if (e.code === 'AUTH_CHANGED' || e.code === 'CHIEF_WIPED') { dispatched.delete(sk); return; } // 새 회원 · 지운 뒤에는 결과를 쓰지 않는다
          out = {status: 'failed', error: e.code || 'FAILED'};
        }
        if (out.status === 'cancelled') { dispatched.delete(sk); continue; }
        const stop = await inLine(held, async () => {
          fence(held); // 결과 기록 직전
          const run = await load(held, runId);
          if (!run) return true;
          const s = stepOf(run, pick.chosen);
          if (!s || s.status !== 'running') return false; // 취소된 단계의 늦은 결과는 버린다
          Object.assign(s, out, {finishedAt: out.status === 'submitted' ? null : now(), attempts: step.attempts || 1});
          if (out.status === 'failed') blockDependents(run, s.stepId, out.error);
          await save(held, run);
          return false;
        }).catch(() => true).finally(() => dispatched.delete(sk));
        if (stop) return;
        continue;
      }
      if (pick.waiting) {
        // 큐에 넘긴 단계의 결과를 공개 snapshot으로 확인할 때까지 뒤 단계를 시작하지 않는다.
        // 기다림은 그 큐 단계를 넘긴 시각부터 잰다(같은 큐 단계에 기대는 뒤 단계들이 같은 기준을 쓴다)
        const sub = pick.waiting.deps[0];
        const started = Number.isFinite(sub.queue?.submittedAt) ? sub.queue.submittedAt : now();
        // 기본 설정이면 그 큐 단계의 예상 시간 + 2분까지 기다린다(홈페이지 만들기 6분 → 8분, 브랜딩 만들기 · 홈페이지 다듬기 5분 → 7분)
        const subRule = P.ruleOf(sub.capability, sub.method, sub.action);
        // 늘리는 것은 2단계 큐(브랜딩 · 홈페이지)뿐이다. 1단계 기능(경쟁사 · 공모전 등)은 기본 2분 그대로다(GA13)
        const isPhase2Queue = sub.capability === 'branding' || sub.capability === 'homepage';
        const waitMs = explicitQueueWait || !isPhase2Queue ? T.queueWaitMs : Math.max(T.queueWaitMs, ((subRule?.minutes || 0) + 2) * 60000);
        let resolved = false;
        // 기다림이 이미 지났어도 한 번은 결과를 확인한다
        do {
          const done = await settleQueued(held, sub);
          // 남의 산출물 번호를 새로 봤으면 결과를 기다리는 동안에도 원장에 남긴다(GA1)
          if (done.state === 'pending' && done.seenForeignId) {
            await inLine(held, async () => {
              fence(held);
              const run = await load(held, runId);
              const s = run && stepOf(run, sub.stepId);
              if (!s || s.status !== 'submitted' || !isObj(s.queue)) return;
              s.queue.foreignResultIds = [...new Set([...(s.queue.foreignResultIds || []), ...(sub.queue.foreignResultIds || [])])].slice(-FOREIGN_IDS_MAX);
              await save(held, run);
            }).catch(() => {});
          }
          if (done.state !== 'pending') {
            await inLine(held, async () => {
              fence(held);
              const run = await load(held, runId);
              const s = run && stepOf(run, sub.stepId);
              if (!s || s.status !== 'submitted') return;
              if (done.state === 'completed') { s.status = 'completed'; s.result = {summary: summarize(s, done.snap), digest: done.digest}; }
              else { s.status = 'failed'; s.error = done.error; blockDependents(run, s.stepId, done.error); }
              s.finishedAt = now();
              await save(held, run);
            }).catch(() => {});
            resolved = true;
            break;
          }
          await sleep(T.pollMs);
          if (!same(held) || !store.sameEpoch(held)) return;
          // 취소 · 다른 길로 결과가 적혔으면 바로 빠져나온다
          const cur = await load(held, runId).catch(() => null);
          const cs = cur && stepOf(cur, sub.stepId);
          if (!cs || cs.status !== 'submitted') { resolved = true; break; }
        } while (now() - started < waitMs);
        if (!resolved) {
          // 그 큐 단계에 기대는 기다리는 단계를 한 번에 닫는다
          await inLine(held, async () => {
            fence(held);
            const run = await load(held, runId);
            if (!run) return;
            const before = run.steps.map(x => x.status).join();
            blockDependents(run, sub.stepId, 'STEP_TIMEOUT');
            if (run.steps.map(x => x.status).join() !== before) await save(held, run);
          }).catch(() => {});
        }
        continue;
      }
      return;
    }
  }

  /* ── 화면에 건넬 실행 ── */
  function viewOf(held, run) {
    const m = mem.get(held.memberHash + '/' + held.compartment + '/' + run.runId);
    const steps = run.steps.map(s => {
      const pv = m?.previews.get(s.stepId);
      const live = s.status === 'awaiting_approval' && s.token?.status === 'issued' && pv && pv.hash === s.token.hash;
      const rule = P.ruleOf(s.capability, s.method, s.action);
      return {stepId: s.stepId, title: s.title, capability: s.capability, departmentId: s.departmentId, method: s.method, action: s.action, actionKind: s.actionKind,
        requiresApproval: s.requiresApproval, sensitivity: s.sensitivity, thirdParty: s.thirdParty, status: s.status, error: s.error || null, dependsOn: [...s.dependsOn],
        estimatedMinutes: s.estimatedMinutes, estimatedCost: s.estimatedCost, summary: s.result?.summary || null, nav: navOf(s),
        approval: live ? {token: s.token.hash, expiresAt: s.token.expiresAt, planVersion: run.planVersion, positive: rule?.positive || 'draft', targetSummary: pv.targetSummary} : null,
        approvalNeedsRefresh: s.status === 'awaiting_approval' && !live};
    });
    const sens = run.steps.reduce((a, s) => P.higher(a, s.sensitivity), '일상·취향');
    return {runId: run.runId, status: run.status, planVersion: run.planVersion, template: run.template || null, goalPreview: run.goalPreview || null, createdAt: run.createdAt,
      updatedAt: run.updatedAt, sensitivity: run.steps.length ? sens : '민감', thirdParty: run.steps.some(s => s.thirdParty), caution: run.motif?.caution === true, steps,
      brief: run.status === 'completed' ? run.brief : null, completedArtifacts: run.completedArtifacts || [],
      submittedCount: run.steps.filter(s => s.status === 'submitted').length, dispatchedCount: run.steps.filter(s => ['running', 'dispatching'].includes(s.status)).length,
      canAcknowledge: run.steps.some(s => s.status === 'outcome_unknown'),
      canExport: run.status === 'completed' && P.BENCHMARK_TEMPLATES.includes(run.template) && Number.isFinite(run.metrics?.humanEditMinutes),
      metrics: {opened: !!run.metrics?.opened, adopted: !!run.metrics?.adopted, zeroEdit: run.metrics?.zeroEdit === true}, note: run.note || null};
  }

  /* ── 진입점 ── */
  /* 칸 원장의 판본(rev). 읽지 못하면 -1(발급과 확인이 같은 값을 쓴다) */
  const revOf = async (hash, c) => { try { return (await store.readIndex(hash, c)).rev ?? 0; } catch { return -1; } };
  const revsOf = async hash => ({personal: await revOf(hash, 'personal'), company: await revOf(hash, 'company')});
  const wipeTokens = async (held, e) => {
    const revs = await revsOf(held.memberHash);
    return {compartmentToken: store.issueConfirmToken(held.memberHash, 'compartment', held.compartment, now(), revs[held.compartment]),
      memberToken: store.issueConfirmToken(held.memberHash, 'member', held.compartment, now(), revs), pending: e.pending.includes(held.compartment)};
  };
  async function snapshot(held, opts = {}) {
    return inLine(held, async () => {
      await settleEpoch(held);
      fence(held);
      try { return await snapshotIn(held, opts); }
      catch (e) {
        // 원장이 깨졌어도 손님이 그 칸을 스스로 비울 수 있게 지우기 확인을 함께 준다
        if (e?.code !== 'BROKEN') throw e;
        return {ok: false, code: 'STORAGE', wipe: await wipeTokens(held, await store.loadEpochs(held.memberHash))};
      }
    });
  }
  async function snapshotIn(held, {reason = 'refresh', roomSessionId = null} = {}) {
    {
      await recover(held);
      await pollSubmitted(held);
      const index = store.rollIndex(await store.readIndex(held.memberHash, held.compartment), now());
      let indexChanged = false;
      if (reason === 'enter_room') indexChanged = store.recordOpened(index, {roomSessionId, at: now()});
      if (indexChanged) await store.writeIndex(held.memberHash, held.compartment, index, guard(held));
      // 끝나지 않은 실행(활성 · 결과 미확정 · 결과 기다림)은 몇 번째에 있든 모두 보고, 최근 5건과 합친다
      const pickRows = [...index.runs.filter(r => ACTIVE.includes(r.status) || HOLD_VIEW.includes(r.status)), ...index.runs.slice(0, 5)];
      const seen = new Set(), rows = pickRows.filter(r => !seen.has(r.runId) && seen.add(r.runId));
      const views = [];
      for (const row of rows) {
        const run = await load(held, row.runId).catch(() => null);
        if (!run || run.wipeEpoch !== held.epoch) continue;
        // 만료되었거나 내용이 바뀐 확인 카드는 최신 미리보기로 다시 만든다(이전 확인은 폐기)
        if (run.session?.bootId === bootId && run.session?.generation === held.generation) {
          let changed = false;
          for (const s of run.steps) {
            if (s.status !== 'awaiting_approval') continue;
            const m = memOf(held, run.runId), pv = m.previews.get(s.stepId);
            let stale = !s.token || s.token.status !== 'issued' || now() > s.token.expiresAt || !pv || pv.hash !== s.token.hash;
            if (!stale) { try { const fresh = await preview(held, s, argsFor(held, run, s), run); stale = fresh.snapshotDigest !== s.token.previewSnapshotDigest || digestOf(fresh.payload) !== s.token.argsDigest; } catch { stale = true; } }
            if (stale) {
              try { await issue(held, run, s); }
              catch (e) {
                if (e.code === 'AUTH_CHANGED' || e.code === 'CHIEF_WIPED') throw e;
                const code = e.code === 'CHIEF_RECIPIENT_MISMATCH' ? e.code : e.stepCode || e.code;
                revoke(s);
                // 잠깐 못 읽은 것은 기다림을 지키고(카드만 거둔다), 확정적으로 무효인 것만 실패로 닫는다
                if (!TRANSIENT.includes(code)) { s.status = 'failed'; s.error = code; s.finishedAt = now(); blockDependents(run, s.stepId); }
              }
              changed = true;
            }
          }
          if (changed) await save(held, run);
        }
        views.push(viewOf(held, run));
      }
      views.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      const active = views.find(v => ACTIVE.includes(v.status)) || views.find(v => HOLD_VIEW.includes(v.status)) || null;
      const e = await store.loadEpochs(held.memberHash);
      const agg = store.rolling(index, now());
      const recentIds = new Set(index.runs.slice(0, 5).map(r => r.runId));
      // 결과 미확정 · 결과 기다림 실행은 최근 5건 밖이어도 모두 건넨다
      const unresolved = views.filter(v => HOLD_VIEW.includes(v.status));
      return {ok: true, compartment: held.compartment, busy: views.some(v => ACTIVE.includes(v.status)), active,
        recent: views.filter(v => recentIds.has(v.runId) || v.status === 'outcome_unknown'), unresolved,
        aggregates: {visits14: agg.visits, completed14: agg.completed, from: agg.from, to: agg.to},
        wipe: await wipeTokens(held, e),
        templates: P.TEMPLATE_IDS.map(id => ({id, label: P.TEMPLATES[id].label}))};
    }
  }

  /* 실행 하나의 최신 화면(호스트가 재시작 뒤 기억한 답에 실행을 채울 때 쓴다) */
  async function viewRun(held, runId) {
    return inLine(held, async () => {
      await settleEpoch(held);
      fence(held);
      await recover(held);
      const run = await load(held, runId).catch(() => null);
      return run && run.wipeEpoch === held.epoch ? viewOf(held, run) : null;
    });
  }

  async function plan(held, {goal, template = null}) {
    const tpl = template == null ? null : P.TEMPLATE_IDS.includes(template) ? template : (() => { throw fail('CHIEF_GOAL_INVALID'); })();
    const text = P.checkGoal(tpl && (goal == null || goal === '') ? P.TEMPLATES[tpl].goal : goal);
    return inLine(held, async () => {
      await settleEpoch(held);
      fence(held);
      await recover(held);
      const index = await store.readIndex(held.memberHash, held.compartment);
      for (const row of index.runs) if (ACTIVE.includes(row.status)) {
        // 읽지 못한 활성 실행은 비었다고 보지 않는다(오류를 그대로 올린다)
        const r = await load(held, row.runId);
        if (r && ACTIVE.includes(deriveRunStatus(r.steps))) throw fail('CHIEF_BUSY');
      }
      const k = lineKey(held), times = (planTimes.get(k) || []).filter(t => now() - t < 60000);
      if (times.length >= T.planPerMinute) throw fail('CHIEF_BUSY', {reason: 'RATE_LIMIT'});
      times.push(now()); planTimes.set(k, times);
      const depts = await deptsFor(held);
      const opts = {memberHash: held.memberHash, compartment: held.compartment, allowedFolders: [...(typeof allowedFolders === 'function' ? allowedFolders(held.account) || [] : []), ...(Array.isArray(depts) ? depts.map(d => d?.folder).filter(Boolean) : [])]};
      for (const p of P.absolutePathsIn(' ' + text)) store.assertCustomerBoundary(p, opts);
      const taskSummary = P.maskGoal(text);
      const motif = await P.readMotif(motifBrief, {compartment: held.compartment, taskSummary, account: held.account, timeoutMs: T.motifTimeoutMs});
      if (motif.blocked) throw fail('MOTIF_BLOCKED_HIGH_RISK');
      fence(held);
      const model = workflowModel ? await Promise.resolve(workflowModel(held.account, 'writer')).catch(() => null) : null;
      const made = await P.makePlan({goal: text, template: tpl, departments: depts, attached, plannerTurn: typeof plannerTurn === 'function' ? plannerTurn : null,
        motif, model, compartment: held.compartment, account: held.account});
      fence(held);
      // 단계 인자와 부서 폴더의 경계 가드를 계획을 세우기 전에 먼저 지난다
      for (const s of made.steps) await checkPaths(held, s, s.args || {});
      fence(held);
      const runId = crypto.randomUUID();
      const m = memOf(held, runId);
      // 실행 앞 개인화 재확인에 쓸 가린 요약은 메모리에만 둔다(민감 목표는 디스크에 요약을 남기지 않는다)
      m.taskSummary = taskSummary;
      const steps = made.steps.map(s => {
        m.args.set(s.stepId, s.args);
        return {...s, args: keepRaw(s) ? s.args : null, status: 'planning', attempts: 0, error: null, result: null, token: null, queue: null, startedAt: null, finishedAt: null};
      });
      const sensitiveGoal = steps.some(s => !keepRaw(s));
      // 부서가 없어 빠진 단계가 있는 빠른 시작은 빠른 시작 실적(성능 측정 초안)으로 내보내지 않는다
      const template = tpl && made.templateComplete === true ? tpl : null;
      const run = {version: 1, runId, memberHash: held.memberHash, compartment: held.compartment, createdAt: now(), updatedAt: now(), planVersion: 1, template,
        goalPreview: sensitiveGoal ? null : taskSummary.slice(0, 200), goalDigest: digestOf(text), session: {bootId, generation: held.generation}, wipeEpoch: held.epoch,
        motif: {caution: motif.caution || made.caution === true, degraded: motif.degraded}, status: 'planning', steps, brief: null, completedArtifacts: [], metrics: {}, note: null, source: made.source};
      await save(held, run, {recordRequest: true});
      return {ok: true, run: viewOf(held, run)};
    });
  }

  async function approvePlan(held, {runId, planVersion}) {
    const out = await inLine(held, async () => {
      await settleEpoch(held);
      fence(held);
      await recover(held);
      const run = await load(held, runId);
      if (!run) throw fail('STALE_PLAN');
      if (run.wipeEpoch !== held.epoch) throw fail('CHIEF_WIPED');
      if (run.planVersion !== planVersion) throw fail('STALE_PLAN');
      if (run.approvedAt || !run.steps.every(s => s.status === 'planning')) throw fail('STALE_PLAN');
      // 계획 때와 같은 제한 강화를 실행 앞에서 다시 건다
      const motif = await P.readMotif(motifBrief, {compartment: held.compartment, taskSummary: memOf(held, run.runId).taskSummary ?? run.goalPreview ?? '', account: held.account, timeoutMs: T.motifTimeoutMs});
      fence(held);
      if (motif.blocked) {
        for (const s of run.steps) { s.status = 'cancelled'; s.error = 'MOTIF_BLOCKED_HIGH_RISK'; }
        await save(held, run);
        throw fail('MOTIF_BLOCKED_HIGH_RISK');
      }
      if (motif.caution && run.motif?.caution !== true) {
        let gated;
        try { gated = P.applyMotif(run.steps, motif); }
        catch (e) { for (const s of run.steps) { s.status = 'cancelled'; s.error = e.code; } await save(held, run); throw e; }
        const keep = new Set(gated.map(s => s.stepId));
        run.steps = run.steps.filter(s => keep.has(s.stepId)).map(s => ({...s, requiresApproval: gated.find(g => g.stepId === s.stepId).requiresApproval}));
        run.motif = {caution: true, degraded: motif.degraded};
        run.planVersion += 1;
        await save(held, run);
        throw fail('STALE_PLAN', {run: viewOf(held, run)});
      }
      run.approvedAt = now();
      run.session = {bootId, generation: held.generation};
      await save(held, run, {recordRequest: true});
      return run;
    });
    void drive(held, runId);
    return {ok: true, run: viewOf(held, out)};
  }

  async function decideGate(held, {runId, stepId, approvalToken, decision, planVersion}) {
    if (!['approve', 'skip'].includes(decision)) throw fail('VALUE');
    const sk = stepKey(held, runId, stepId);
    const go = await inLine(held, async () => {
      await settleEpoch(held);
      // 지우기 · 로그아웃 뒤 늦게 온 요청은 STALE_PLAN이 아니라 그 까닭으로 답한다
      fence(held);
      const run = await load(held, runId);
      const step = run && stepOf(run, stepId);
      if (!run || !step) throw fail('STALE_PLAN');
      // ① 지금 발급된 쓰지 않은 확인 ② 단계가 아직 확인 기다림
      if (step.token?.status !== 'issued' || step.status !== 'awaiting_approval') throw fail('APPROVAL_TOKEN_ALREADY_USED');
      if (approvalToken !== step.token.hash) throw fail((step.token.revoked || []).includes(approvalToken) ? 'APPROVAL_TOKEN_ALREADY_USED' : 'APPROVAL_STATE_STALE');
      if (now() > step.token.expiresAt) throw fail('APPROVAL_EXPIRED');
      if (!same(held) || step.token.sessionGeneration !== held.generation || run.session?.generation !== held.generation) throw fail('AUTH_CHANGED');
      if (!store.sameEpoch(held) || run.wipeEpoch !== held.epoch) throw fail('CHIEF_WIPED');
      if (planVersion !== undefined && planVersion !== run.planVersion) throw fail('STALE_PLAN');
      if (step.token.planVersion !== run.planVersion) throw fail('STALE_PLAN');
      if (decision === 'skip') {
        // 하위 act()는 부르지 않는다. 확인 폐기와 건너뜀을 한 번에 적는다
        step.token.status = 'skipped'; step.status = 'skipped'; step.finishedAt = now();
        blockDependents(run, stepId, 'SKIPPED');
        await save(held, run, {recordRequest: true});
        return {run, dispatch: false};
      }
      const m = memOf(held, run.runId), pv = m.previews.get(stepId);
      if (!pv || pv.hash !== step.token.hash) throw fail('APPROVAL_STATE_STALE');
      // 실행 인자 · 지금 스냅숏의 해시가 확인 때와 같은가
      let fresh;
      try { fresh = await preview(held, step, argsFor(held, run, step), run); } catch (e) { throw fail(['CHIEF_RECIPIENT_MISMATCH', 'AUTH_CHANGED', 'ORIGIN_BOUNDARY_VIOLATION'].includes(e.code) ? e.code : 'APPROVAL_STATE_STALE'); }
      if (digestOf(fresh.payload) !== step.token.argsDigest || digestOf(pv.payload) !== step.token.argsDigest || fresh.snapshotDigest !== step.token.previewSnapshotDigest) throw fail('APPROVAL_STATE_STALE');
      // 실행 앞 제한 강화(계획 때와 같은 순서)
      const motif = await P.readMotif(motifBrief, {compartment: held.compartment, taskSummary: m.taskSummary ?? run.goalPreview ?? '', account: held.account, timeoutMs: T.motifTimeoutMs});
      // 승인 순간의 고위험 차단 · 주의 모드는 원장에 남긴다(확인 카드를 폐기하고 단계를 닫는다). 이미 큐에 넘긴 submitted 단계는 결과 추적을 보존한다(GA8)
      if (motif.blocked) {
        for (const s of run.steps) if (['planning', 'awaiting_approval', 'running'].includes(s.status)) { revoke(s); s.status = 'cancelled'; s.error = 'MOTIF_BLOCKED_HIGH_RISK'; s.finishedAt = now(); }
        await save(held, run);
        throw fail('MOTIF_BLOCKED_HIGH_RISK');
      }
      if ((motif.caution || run.motif?.caution === true) && step.actionKind === 'irreversible') {
        for (const s of run.steps) {
          if (s.actionKind === 'irreversible' && ['planning', 'awaiting_approval'].includes(s.status)) {
            revoke(s); s.status = 'cancelled'; s.error = 'CHIEF_ACTION_NOT_ALLOWED'; s.finishedAt = now();
            blockDependents(run, s.stepId, 'CHIEF_ACTION_NOT_ALLOWED');
          }
        }
        run.motif = {...(run.motif || {}), caution: true};
        await save(held, run);
        throw fail('CHIEF_ACTION_NOT_ALLOWED');
      }
      // 부서 금지 사항을 승인 순간의 최신 부서로 다시 본다(확인 카드가 선 뒤 금지를 추가했을 수 있다). 부서를 읽지 못하면 승인하지 않는다(GA4)
      await recheckDept(held, step, 'APPROVAL_STATE_STALE');
      // 확정 페이로드와 부서 폴더도 경계 가드를 지난다(승인 뒤 실행 길도 execute와 같은 검사)
      // 메인이 확정한 메일 페이로드(제목 · 주소)만 경로 인자가 아니라 걷지 않는다. 파일 정리와 주의 모드 초안은 페이로드를 걷는다
      await checkPaths(held, step, step.capability === 'auto-reply' && step.action === 'draft-send' ? {} : pv.payload);
      fence(held);
      // 기다림을 모두 마친 뒤, 확정 쓰기 바로 앞에서 만료를 한 번 더 본다
      if (now() > step.token.expiresAt) throw fail('APPROVAL_EXPIRED');
      step.token.status = 'consumed'; step.status = 'dispatching'; step.startedAt = now(); step.attempts = 1;
      // 이 세션이 act()와 결과 기록을 맡고 있는 동안은 복구가 이 단계를 건드리지 않는다
      inflightDispatch.add(sk);
      try { await save(held, run); } // 단일 원자 쓰기: consumed + dispatching
      catch (e) {
        inflightDispatch.delete(sk);
        // 실행 파일에 dispatching이 적힌 뒤 원장 쓰기가 실패했으면 act()를 부르지 않고 같은 세션의 복구가 닫게 한다
        if (e.code !== 'AUTH_CHANGED' && e.code !== 'CHIEF_WIPED') await recover(held).catch(() => {});
        throw e;
      }
      return {run, dispatch: true, payload: pv.payload};
    });
    if (!go.dispatch) { void drive(held, runId); return {ok: true, run: viewOf(held, go.run)}; }
    try {
      return await dispatchGate(held, runId, stepId, go);
    } finally {
      inflightDispatch.delete(sk);
      dispatched.delete(sk);
    }
  }
  /* 승인한 단계의 act()를 한 번 부르고 결과를 적는다. 결과를 적지 못하면 같은 세션 복구(recover)가 dispatching을 닫는다 */
  async function dispatchGate(held, runId, stepId, go) {
    const step = stepOf(go.run, stepId);
    const rule = P.ruleOf(step.capability, step.method, step.action);
    // 주의 모드로 확인을 받은 큐 단계: 제출 전 기준을 잡고 한 번만 넘긴다
    const base = rule?.queue && step.actionKind !== 'irreversible' ? await queueBase(held, step, rule) : null;
    // 주의 모드로 확인을 받은 초안: 첫 act() 직전에도 취소 요청 여부를 확인한다(GA29)
    if (step.actionKind !== 'irreversible') {
      const pre = await inLine(held, async () => {
        fence(held);
        const cur = await load(held, runId).catch(() => null);
        const s = cur && stepOf(cur, stepId);
        return !s || s.status !== 'dispatching' || cur.wipeEpoch !== held.epoch ? 'gone' : s.cancelRequested === true ? 'cancel' : 'go';
      }).catch(() => 'gone');
      if (pre === 'cancel') {
        await inLine(held, async () => {
          fence(held);
          const run = await load(held, runId);
          const s = run && stepOf(run, stepId);
          if (!s || s.status !== 'dispatching') return;
          Object.assign(s, {status: 'cancelled', error: 'CANCELLED', finishedAt: now(), attempts: 0});
          blockDependents(run, stepId, 'CANCELLED');
          await save(held, run);
        }).catch(() => {});
        const view = await viewRun(held, runId).catch(() => null);
        return view ? {ok: true, run: view} : {ok: false, code: 'CHIEF_WIPED'};
      }
      if (pre === 'gone') return {ok: false, code: 'CHIEF_WIPED'};
    }
    let res;
    const stepStart = now(), left = () => Math.max(1, T.stepTimeoutMs - (now() - stepStart));
    try { res = await withTimeout(callAct(held, step, go.payload, runId), T.stepTimeoutMs); }
    catch (e) { if (e.code === 'CHIEF_WIPED' || e.code === 'AUTH_CHANGED') return {ok: false, code: e.code}; res = {__thrown: true}; }
    // 하위 기능이 AUTH_CHANGED를 돌려줬는데 로그인이 그대로면 결과를 모르는 것으로 닫는다(갇히지 않게)
    const lowerAuth = res?.code === 'AUTH_CHANGED';
    if (lowerAuth && !same(held)) return {ok: false, code: 'AUTH_CHANGED'};
    let outcome;
    if (step.actionKind === 'irreversible') {
      // 다시 하지 않는다. 답을 모르면 결과 미확정이다
      if (res?.__timeout || res?.__thrown || res == null || lowerAuth || UNCERTAIN.includes(res?.code)) outcome = {status: 'outcome_unknown', error: 'OUTCOME_UNKNOWN'};
      else if (res.ok === true) outcome = {status: 'completed', result: {summary: summarize(step, res), digest: digestOf({ok: true})}};
      else outcome = {status: 'failed', error: typeof res.code === 'string' ? res.code : 'FAILED'};
    } else if (lowerAuth) {
      outcome = {status: 'failed', error: 'NOT_ALLOWED'};
    } else if (base) {
      // 접수 답은 최종 초안이 아니다. 접수가 유효하면 결과 기다림으로 두고 완료 확인 때 검증 · 검수한다
      outcome = !res?.__timeout && validOutput(res) ? {status: 'submitted', queue: queueOf(res, base, stepStart)}
        : {status: 'failed', error: res?.__timeout ? 'STEP_TIMEOUT' : typeof res?.code === 'string' ? res.code : 'INVALID_OUTPUT'};
    } else {
      // 주의 모드로 확인을 받은 초안: 초안만 만든다. 다시 만든 초안도 검증과 검수를 모두 지나야 한다
      let ok = validOutput(res, step) && await reviewOk(held, step, res, left());
      // 다시 하기 전에 칸 줄 안에서 단계가 아직 dispatching이고 취소를 요청받지 않았는지 본다
      const again0 = !ok && !res?.__timeout && now() - stepStart < T.stepTimeoutMs ? await inLine(held, async () => {
        fence(held);
        const cur = await load(held, runId).catch(() => null);
        const s = cur && stepOf(cur, stepId);
        if (!s || s.status !== 'dispatching' || cur.wipeEpoch !== held.epoch) return 'gone';
        if (s.cancelRequested === true) return 'cancel';
        dispatched.add(stepKey(held, runId, stepId));
        return 'go';
      }).catch(() => 'gone') : 'gone';
      if (again0 === 'go') {
        let again;
        try { again = await withTimeout(callAct(held, step, go.payload, runId), left()); }
        catch (e) { if (e.code === 'CHIEF_WIPED' || e.code === 'AUTH_CHANGED') return {ok: false, code: e.code}; again = {__thrown: true}; }
        step.attempts = 2;
        if (again?.code === 'AUTH_CHANGED' && !same(held)) return {ok: false, code: 'AUTH_CHANGED'};
        res = again;
        ok = validOutput(again, step) && await reviewOk(held, step, again, left());
      }
      const madeDraft = step.capability === 'auto-reply' && step.action === 'draft-create' ? draftIdOf(res) : null;
      outcome = again0 === 'cancel' ? {status: 'cancelled', error: 'CANCELLED'}
        : ok ? {status: 'completed', result: {summary: summarize(step, res), digest: digestOf({ok: true}), ...(madeDraft ? {draftId: madeDraft} : {})}}
        : {status: 'failed', error: res?.__timeout || now() - stepStart >= T.stepTimeoutMs ? 'STEP_TIMEOUT' : typeof res?.code === 'string' ? res.code : 'INVALID_OUTPUT'};
    }
    // 결과 기록 직전 펜스. 계정이 바뀌었으면 새 회원에게 넘기지 않고 파일은 dispatching 그대로 둔다
    if (!same(held)) return {ok: false, code: 'AUTH_CHANGED'};
    let after;
    try {
      after = await inLine(held, async () => {
        fence(held);
        const run = await load(held, runId);
        const s = run && stepOf(run, stepId);
        if (!s || s.status !== 'dispatching') return run;
        const finalOutcome = step.actionKind !== 'irreversible' && s.cancelRequested === true ? {status: 'cancelled', error: 'CANCELLED'} : outcome;
        Object.assign(s, finalOutcome, {finishedAt: finalOutcome.status === 'submitted' ? null : now(), attempts: step.attempts || 1});
        if (!['completed', 'submitted'].includes(finalOutcome.status)) blockDependents(run, stepId, finalOutcome.error);
        await save(held, run, {recordRequest: finalOutcome.status === 'completed' || finalOutcome.status === 'submitted'});
        return run;
      });
    } catch (e) {
      if (e.code === 'AUTH_CHANGED' || e.code === 'CHIEF_WIPED') after = null;
      else {
        // 결과를 적지 못했다(STORAGE 등). 같은 세션 복구가 dispatching을 결과 미확정 · 실패로 닫도록 맡기고 오류를 올린다
        inflightDispatch.delete(stepKey(held, runId, stepId));
        await inLine(held, () => recover(held)).catch(() => {});
        throw e;
      }
    }
    if (!after) return {ok: false, code: same(held) ? 'CHIEF_WIPED' : 'AUTH_CHANGED'};
    void drive(held, runId);
    if (outcome.status === 'outcome_unknown') return {ok: false, code: 'OUTCOME_UNKNOWN', run: viewOf(held, after)};
    if (outcome.status === 'failed' && outcome.error === 'STEP_TIMEOUT') return {ok: false, code: 'STEP_TIMEOUT', run: viewOf(held, after)};
    return {ok: true, run: viewOf(held, after)};
  }

  async function acknowledgeOutcome(held, {runId, stepId = null}) {
    return inLine(held, async () => {
      await settleEpoch(held);
      fence(held);
      const run = await load(held, runId);
      if (!run) throw fail('STALE_PLAN');
      if (run.wipeEpoch !== held.epoch) throw fail('CHIEF_WIPED');
      let target;
      if (stepId != null) {
        target = stepOf(run, stepId);
        if (!target || target.status !== 'outcome_unknown') throw fail('STALE_PLAN');
      } else {
        // 결과를 모르는 단계가 여럿이면 하나씩 확인하게 한다
        const list = run.steps.filter(s => s.status === 'outcome_unknown');
        if (!list.length) throw fail('STALE_PLAN');
        if (list.length > 1) throw fail('VALUE');
        target = list[0];
      }
      target.status = 'outcome_acknowledged'; target.acknowledgedAt = now();
      await save(held, run, {recordRequest: true});
      return {ok: true, run: viewOf(held, run)};
    });
  }

  async function cancel(held, {runId}) {
    return inLine(held, async () => {
      await settleEpoch(held);
      fence(held);
      const run = await load(held, runId);
      if (!run) throw fail('STALE_PLAN');
      if (run.wipeEpoch !== held.epoch) throw fail('CHIEF_WIPED');
      const handed = handedOf(held, run);
      for (const s of run.steps) {
        if (['planning', 'awaiting_approval', 'running', 'submitted'].includes(s.status)) { revoke(s); s.status = 'cancelled'; s.error = 'CANCELLED'; s.finishedAt = now(); }
        // 넘긴 단계는 되돌릴 수 없지만, 주의 모드 초안의 다시 하기는 하지 않는다
        else if (s.status === 'dispatching') s.cancelRequested = true;
      }
      run.note = handed > 0 ? `이미 넘긴 작업 ${handed}건은 계속될 수 있습니다.` : null;
      await save(held, run, {recordRequest: true});
      return {ok: true, run: viewOf(held, run), handedOff: handed, message: run.note};
    });
  }

  async function recordReviewMetrics(held, {runId, event, humanEditMinutes}) {
    if (!['opened_artifact', 'adopted_without_edit', 'edited'].includes(event)) throw fail('VALUE');
    if (humanEditMinutes !== undefined && (typeof humanEditMinutes !== 'number' || !Number.isFinite(humanEditMinutes) || humanEditMinutes < 0 || humanEditMinutes > 24 * 60)) throw fail('VALUE');
    return inLine(held, async () => {
      await settleEpoch(held);
      fence(held);
      const run = await load(held, runId);
      if (!run) throw fail('STALE_PLAN');
      if (run.wipeEpoch !== held.epoch) throw fail('CHIEF_WIPED');
      // 검증을 마친 완료 실행만 센다(결과 미확정 · 실패 · 건너뜀 끝은 세지 않는다)
      if (deriveRunStatus(run.steps) !== 'completed') throw fail('CHIEF_PLAN_INVALID');
      const minutes = humanEditMinutes === undefined ? undefined : Math.round(humanEditMinutes * 100) / 100;
      run.metrics = {...run.metrics};
      if (event === 'opened_artifact') run.metrics.opened = true;
      if (event === 'adopted_without_edit') {
        run.metrics.adopted = true;
        // 한 번 고쳤다고 적은 실행은 「수정 0회」로 되돌리지 않는다. 수정 0회는 반올림 전 값이 정확히 0일 때만이다
        // 이미 양수의 수정 시간을 적은 실행은 늦게 온 0분으로 덮거나 「수정 0회」로 뒤집지 않는다
        const hadEdit = Number.isFinite(run.metrics.humanEditMinutes) && run.metrics.humanEditMinutes > 0;
        if (run.metrics.edited !== true && !hadEdit) {
          // 시간을 빼고 다시 부르면 앞서 적은 「수정 0회」를 지우지 않는다
          if (humanEditMinutes !== undefined) run.metrics.zeroEdit = humanEditMinutes === 0;
          if (minutes !== undefined) run.metrics.humanEditMinutes = minutes;
        } else if (run.metrics.edited !== true && minutes > 0) run.metrics.humanEditMinutes = minutes;
      }
      if (event === 'edited') { run.metrics.edited = true; run.metrics.zeroEdit = false; if (minutes !== undefined) run.metrics.humanEditMinutes = minutes; }
      let counted = false;
      const count = event !== 'edited' && run.metrics.counted !== true;
      let index = null;
      if (count || held.requestKey) {
        // 실행 파일을 먼저 확정하고 그다음에 원장(requestPut · recordCompleted)을 쓴다(GA3: 멱등 영수증이 실행 파일보다 앞서지 않게)
        index = store.rollIndex(await store.readIndex(held.memberHash, held.compartment), now());
        if (count) { counted = store.recordCompleted(index, {runId, at: now()}); run.metrics.counted = true; }
      }
      await store.writeRun(held.memberHash, held.compartment, run, guard(held));
      if (index && (counted || held.requestKey)) {
        if (held.requestKey) store.requestPut(index, held.requestKey, {ok: true, counted, runId}, now());
        await store.writeIndex(held.memberHash, held.compartment, index, guard(held));
      }
      return {ok: true, counted, run: viewOf(held, run)};
    });
  }

  async function exportBenchmarkDraft(held, {runId}) {
    return inLine(held, async () => {
      await settleEpoch(held);
      fence(held);
      const run = await load(held, runId);
      if (!run) throw fail('STALE_PLAN');
      if (run.wipeEpoch !== held.epoch) throw fail('CHIEF_WIPED');
      // 성능 측정 초안은 1단계 고정 과제 3종에서만 낸다(2단계 빠른 시작은 대상이 아니다)
      if (deriveRunStatus(run.steps) !== 'completed' || !P.BENCHMARK_TEMPLATES.includes(run.template)) throw fail('CHIEF_ACTION_NOT_ALLOWED');
      // 사람 수정 시간을 한 번도 재지 않았으면 0으로 메우지 않는다
      if (!Number.isFinite(run.metrics?.humanEditMinutes)) throw fail('CHIEF_ACTION_NOT_ALLOWED', {reason: 'METRICS_REQUIRED'});
      fence(held);
      return {ok: true, draft: {과업ID: run.template, 사람수정분_실험: run.metrics.humanEditMinutes, 수정0회: run.metrics?.zeroEdit === true, 결과: null, 사람수정분_대안: null, 기준대안: null,
        기준대안판본: null, 실험ID: null, 상태: 'BENCHMARK_INCOMPLETE'}};
    });
  }

  /* 확인 열쇠가 지금 맞는가. 읽기만 하고 지우지 않는다 */
  async function wipeReady(held, {scope, confirmToken}) {
    const revs = await revsOf(held.memberHash);
    return store.verifyConfirmToken(confirmToken, {hash: held.memberHash, scope, comp: held.compartment, at: now(), rev: scope === 'member' ? revs : revs[held.compartment]});
  }
  async function wipe(held, {scope, confirmToken, requestKey = null}) {
    if (!['compartment', 'member'].includes(scope)) throw fail('VALUE');
    // 지우기는 세대를 스스로 올리므로 로그인만 본다
    const loginGuard = () => { if (!same(held)) throw fail('AUTH_CHANGED'); };
    // 확인 열쇠 · 로그인 확인 · 세대 올리기를 회원 단위 한 줄에서 하고, 칸마다 그 칸의 직렬화 줄 안에서 넘긴 건수를 세고 지운다
    return store.line(held.memberHash + '/__wipe__', async () => {
      await store.loadEpochs(held.memberHash, {recoverBroken: true});
      const revs = await revsOf(held.memberHash);
      if (!store.verifyConfirmToken(confirmToken, {hash: held.memberHash, scope, comp: held.compartment, at: now(), rev: scope === 'member' ? revs : revs[held.compartment]})) throw fail('CHIEF_CONFIRM_TOKEN_INVALID');
      loginGuard();
      const comps = scope === 'member' ? ['personal', 'company'] : [held.compartment];
      // 지움 세대를 먼저 올린다(디스크에 확정된 뒤 메모리). 그 순간부터 새 act()와 모든 쓰기가 CHIEF_WIPED다
      await store.bumpEpoch(held.memberHash, comps, loginGuard, {recoverBroken: true});
      let handed = 0;
      const failed = [];
      for (const c of comps) {
        try {
          await store.line(held.memberHash + '/' + c, async () => {
            // 세대를 올린 뒤라 더 넘어가는 일은 없다. 이미 넘긴 단계만 정확히 센다
            const h = {...held, compartment: c};
            const index = await store.readIndex(h.memberHash, c).catch(() => null);
            const ids = new Set([...(index?.runs || []).filter(r => !TERMINAL.includes(r.status)).map(r => r.runId), ...await store.listRunIds(h.memberHash, c).catch(() => [])]);
            for (const id of ids) {
              const run = await load(h, id).catch(() => null);
              if (run && !TERMINAL.includes(run.status)) handed += handedOf(h, run);
            }
            await store.wipeCompartment(held.memberHash, c, loginGuard);
          });
          for (const k of [...mem.keys()]) if (k.startsWith(held.memberHash + '/' + c + '/')) mem.delete(k);
          planTimes.delete(held.memberHash + '/' + c);
        } catch (e) { if (e?.code === 'AUTH_CHANGED') throw e; failed.push(c); }
      }
      const done = comps.filter(c => !failed.includes(c));
      const result = failed.length ? null : {ok: true, scope, compartments: comps, cleared: done, handedOff: handed, message: handed > 0 ? `이미 넘긴 작업 ${handed}건은 계속될 수 있습니다.` : null,
        kept: '원본 업무 파일과 각 부서 기능의 결과물은 지우지 않았습니다. 필요하면 해당 기능 방에서 직접 지워 주세요.'};
      // 지움 대기를 풀지 못했으면 성공으로 답하지 않는다(다시 시도해야 한다). 성공한 지우기의 답은 같은 쓰기에 영수증으로 남긴다
      if (done.length) {
        try { await store.clearPending(held.memberHash, done, loginGuard, result && requestKey ? {key: requestKey, result, at: now()} : null); }
        catch (e) { if (e?.code === 'AUTH_CHANGED') throw e; return {ok: false, code: 'CHIEF_WIPED', retry: true, pending: comps, cleared: done}; }
      }
      if (failed.length) return {ok: false, code: 'CHIEF_WIPED', retry: true, pending: failed, cleared: done};
      return result;
    });
  }

  function accountChanged() { mem.clear(); }
  /* 앱의 삭제 차례가 부르는 RAM 비우기: 그 회원의 그 칸(null이면 모든 칸)에서 돌던 실행을 멈추고 들고 있던 원문을 놓는다. 다른 칸은 그대로 돈다 */
  function wipeVolatile(memberHash, compartment = null) {
    store.cut(memberHash, compartment);
    const prefix = memberHash + '/' + (compartment ? compartment + '/' : '');
    for (const held of [mem, dispatched]) for (const k of [...held.keys()]) if (k.startsWith(prefix)) held.delete(k);
    for (const k of [...planTimes.keys()]) if ((k + '/').startsWith(prefix)) planTimes.delete(k);
  }
  /* 시험 · 종료용: 지금 도는 실행이 멈출 때까지 기다린다 */
  async function settle() { for (let i = 0; i < 20 && tasks.size; i++) await Promise.allSettled([...tasks]); }

  return {snapshot, plan, approvePlan, decideGate, acknowledgeOutcome, cancel, recordReviewMetrics, exportBenchmarkDraft, wipe, wipeReady, viewRun, accountChanged, wipeVolatile, settle, bootId,
    _mem: mem, _drive: drive};
}

module.exports = {createChiefRuntime, deriveRunStatus, summarize, briefOf, artifactsOf, ACTIVE, DEFAULTS, dateOf};
