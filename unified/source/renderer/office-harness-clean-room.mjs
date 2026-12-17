/* 개발부 「안 쓰는 코드 정리」 작업 화면의 상태와 동작(화면 연결 12-03).
   api: window.synkDesktop.office(featureSnapshot, featureAction). 동작은 preload의 officeHarnessCleanArgs가 받는 것만 보낸다:
   scan {source?: 'department'|'choose'}, verify {paths, checks}, save-patch {paths, rootId}. 폴더 경로와 명령 글은 보내지 않는다.
   원본은 지우지 않는다. 검증은 본체가 임시 사본에서만 하고, 통과하면 정리 파일(패치)과 되돌리기 백업을 저장 창으로 내보낸다.
   - 검증한 파일 목록을 기억한다. 손님이 체크를 바꿔 지금 고른 것과 달라지면 저장을 막고 다시 검증하게 한다(B2-P1-1).
     저장할 때는 검증한 목록과 검증한 폴더 표(rootId)를 반드시 함께 보내 본체가 자기 검증과 대조한다(VERIFY_STALE, R2A-P1-4).
   - 검증에 쓴 명령 묶음도 기억한다. 명령 체크를 바꾸면(npm test 통과 뒤 빌드 추가 등) 저장을 막고 다시 검증하게 한다(R2B2-P1-1).
   - 검증과 그 뒤의 다시 읽기에는 요청 번호를 붙인다. 앞 요청의 늦은 답이 뒤 요청의 결과와 경로를 덮지 않는다(R2B2-P1-2).
   - 검사한 폴더(rootId, folderName)가 바뀌면 체크, 상세, 검증을 모두 비운다(B2-P1-2).
   - 본체가 검사나 검증 중(busy)인 판을 다시 열면 끝날 때까지 1.5초마다 다시 읽는다. 닫거나 계정이 바뀌면 타이머를 멈춘다(B2-P1-3) */
import { CLEAN_CHECKS, CLEAN_FEATURE, CLEAN_TABS, cleanCodeSay, cleanSteps, cleanVerifyRows, samePaths, shortSha, splitPath } from './office-harness-clean-model.mjs';
import { safeCall } from './office-feature-kit.mjs';

const CHECK_IDS = CLEAN_CHECKS.map(([k]) => k);
export const CLEAN_POLL_MS = 1500;

export function createHarnessCleanRoom({ api = null, changed = () => {}, hidden = () => false, setTimer = globalThis.setTimeout, clearTimer = globalThis.clearTimeout } = {}) {
  const fresh = () => ({ departmentId: null, snap: null, busy: null, live: '', tab: 'orphan', cur: null, ticked: new Set(), checks: new Set(['npm-test']),
    result: null, saved: null, focusCurrent: false, rootKey: null, verifiedPaths: null, verifiedChecks: null, verifiedRoot: null });
  let st = fresh(), gen = 0, loadSeq = 0, reqSeq = 0, verifySeq = 0, timer = null;
  const call = (name, ...a) => safeCall(api, name, ...a);
  const stopPoll = () => { if (timer) { clearTimer(timer); timer = null; } };
  const forgetVerify = () => { st.verifiedPaths = null; st.verifiedChecks = null; st.verifiedRoot = null; };
  const forget = () => { st.ticked = new Set(); st.cur = null; st.result = null; st.saved = null; forgetVerify(); st.tab = 'orphan'; };
  const sameSet = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every(x => b.includes(x));
  const checkedList = () => CHECK_IDS.filter(c => st.checks.has(c));

  async function load() {
    if (!st.departmentId) return;
    const my = gen, dept = st.departmentId, seq = ++loadSeq;
    const snap = await call('featureSnapshot', CLEAN_FEATURE, dept);
    if (my !== gen || st.departmentId !== dept || seq !== loadSeq) return;
    st.snap = snap && typeof snap === 'object' ? snap : { ok: false };
    // 다른 폴더를 검사했으면 앞 폴더의 체크와 검증이 새 폴더 파일로 넘어가지 않게 모두 비운다
    if (st.snap.ok !== false && (st.snap.rootId || st.snap.folderName)) {
      const key = (st.snap.rootId || '') + '|' + (st.snap.folderName || '');
      if (st.rootKey !== null && st.rootKey !== key) forget();
      st.rootKey = key;
    }
    // 다시 검사해 목록이 바뀌면 사라진 파일의 체크를 지운다
    const orphans = new Set((st.snap.scan?.orphans || []).map(o => o.path));
    st.ticked = new Set([...st.ticked].filter(p => orphans.has(p)));
    if (!st.snap.verified) { st.saved = null; if (!st.result?.passed) forgetVerify(); }
    else if (Array.isArray(st.snap.verified.paths) && !st.verifiedPaths) {
      // 방을 다시 열었을 때: 본체가 검증한 목록 · 명령 · 폴더를 기억하고, 아무것도 체크하지 않았으면 그 목록과 명령으로 체크를 되살린다
      st.verifiedPaths = st.snap.verified.paths.filter(p => typeof p === 'string');
      const checks = Array.isArray(st.snap.verified.checks) ? st.snap.verified.checks.filter(c => CHECK_IDS.includes(c)) : [];
      st.verifiedChecks = checks.length ? checks : null;
      st.verifiedRoot = typeof st.snap.verified.rootId === 'string' ? st.snap.verified.rootId : typeof st.snap.rootId === 'string' ? st.snap.rootId : null;
      if (!st.ticked.size) {
        st.ticked = new Set(st.verifiedPaths.filter(p => orphans.has(p)));
        if (st.verifiedChecks) st.checks = new Set(st.verifiedChecks);
      }
    }
    changed();
  }
  async function act(action, args = {}, okText = '') {
    // 이 화면이 보낸 일이나 본체가 이어 하는 일(다시 연 판의 busy)이 있으면 새 일을 보내지 않는다(R2B2-P2-2)
    if (st.busy || st.snap?.busy === true) { st.live = '앞의 일을 하는 중입니다.'; changed(); return null; }
    const my = gen, dept = st.departmentId, seq = ++reqSeq;
    st.busy = action; st.live = ''; changed();
    const res = await call('featureAction', CLEAN_FEATURE, dept, action, args);
    if (my !== gen || st.departmentId !== dept || seq !== reqSeq) return null;
    st.busy = null;
    if (!res || res.ok === false) { if (res?.code !== 'CANCELLED') st.live = cleanCodeSay(res?.code); }
    else if (okText) st.live = typeof okText === 'function' ? okText(res) : okText;
    await load();
    // 다시 읽는 사이 새 요청이 시작됐으면 이 요청의 후처리는 하지 않는다(R2B2-P1-2)
    if (my !== gen || st.departmentId !== dept || seq !== reqSeq) return null;
    return res || { ok: false };
  }
  /* 본체가 일하는 중인 판이면 끝날 때까지 다시 읽는다. 이 화면이 보낸 일(st.busy)은 답을 기다리므로 따로 읽지 않는다 */
  function schedule(running) {
    if (!running || !st.departmentId || hidden()) { stopPoll(); return; }
    if (timer) return;
    const my = gen;
    timer = setTimer(() => { timer = null; if (my === gen && !hidden()) void load(); }, CLEAN_POLL_MS);
  }
  const orphans = () => (Array.isArray(st.snap?.scan?.orphans) ? st.snap.scan.orphans : []);
  const tickedList = () => orphans().map(o => o.path).filter(x => st.ticked.has(x));

  return {
    get departmentId() { return st.departmentId; },
    open(departmentId) { gen += 1; stopPoll(); st = { ...fresh(), departmentId }; void load(); changed(); },
    close() { gen += 1; stopPoll(); st = fresh(); },
    reset() { gen += 1; stopPoll(); st = fresh(); },
    dispose() { gen += 1; stopPoll(); st = fresh(); },
    reload: () => load(),
    async handle(p) {
      const a = String(p?.act || ''), arg = p?.arg == null ? '' : String(p.arg);
      if (!st.departmentId) return false;
      switch (a) {
        case 'hcl-choose': case 'hcl-rescan': {
          const source = a === 'hcl-choose' ? 'choose' : st.snap?.source === 'choose' && st.snap?.folderName ? 'choose' : 'department';
          const res = await act('scan', { source }, r => `${r.folderName ? r.folderName + ' 폴더' : '폴더'}를 검사했습니다. 어디서도 쓰지 않는 파일 ${r.counts?.orphan || 0}개를 찾았습니다.`);
          if (res && res.ok !== false) { st.result = null; st.saved = null; st.cur = null; st.tab = 'orphan'; }
          changed(); return true;
        }
        case 'hcl-tab': if (CLEAN_TABS.some(([k]) => k === arg)) { st.tab = arg; changed(); } return true;
        case 'hcl-pick': if (orphans().some(o => o.path === arg)) { st.cur = arg; changed(); } return true;
        case 'hcl-next': case 'hcl-prev': {
          const list = orphans(), i = Math.max(0, list.findIndex(o => o.path === st.cur)), n = list[Math.max(0, Math.min(list.length - 1, i + (a === 'hcl-next' ? 1 : -1)))];
          if (n) { st.cur = n.path; st.focusCurrent = true; changed(); }
          return true;
        }
        case 'hcl-tick': {
          if (!orphans().some(o => o.path === arg)) return true;
          const t = new Set(st.ticked); if (t.has(arg)) t.delete(arg); else t.add(arg);
          st.ticked = t; st.result = null; changed(); return true;
        }
        case 'hcl-all': {
          const list = orphans().slice(0, 200).map(o => o.path);
          st.ticked = st.ticked.size === list.length ? new Set() : new Set(list); st.result = null; changed(); return true;
        }
        case 'hcl-check': {
          if (!CHECK_IDS.includes(arg)) return true;
          const c = new Set(st.checks); if (c.has(arg)) { if (c.size > 1) c.delete(arg); else { st.live = '검증 명령을 하나 이상 골라 주세요.'; changed(); return true; } } else c.add(arg);
          // 검증한 명령과 달라지면 아래 scene이 저장을 막는다(R2B2-P1-1)
          st.checks = c; st.result = null; changed(); return true;
        }
        case 'hcl-verify': {
          const paths = tickedList(), checks = checkedList();
          if (!paths.length) { st.live = '지워 볼 파일을 하나 이상 골라 주세요.'; changed(); return true; }
          const seq = ++verifySeq, root = typeof st.snap?.rootId === 'string' ? st.snap.rootId : null;
          const res = await act('verify', { paths, checks });
          // 늦게 온 앞 검증의 답은 뒤 검증의 결과 · 경로를 덮지 않는다(R2B2-P1-2)
          if (seq !== verifySeq) return true;
          if (res && res.ok !== false) {
            st.result = { passed: res.passed === true, checks: [...checks], rows: cleanVerifyRows(res, checks), files: res.files || 0 };
            if (res.passed === true) {
              st.verifiedPaths = Array.isArray(res.paths) ? [...res.paths] : [...paths];
              st.verifiedChecks = [...checks];
              st.verifiedRoot = typeof res.rootId === 'string' ? res.rootId : root;
            } else forgetVerify();
            st.saved = null;
            st.live = res.passed ? '복사본에서 모든 명령이 통과했습니다. 정리 파일과 되돌리기 백업을 저장할 수 있습니다.' : '복사본에서 통과하지 못한 명령이 있습니다. 원본은 그대로입니다.';
          }
          changed(); return true;
        }
        case 'hcl-save': {
          // 검증하지 않았거나, 지금 고른 파일이 검증한 파일과 다르면 보내지 않고 다시 검증하게 한다
          if (!st.snap?.verified && !st.result?.passed) { st.live = cleanCodeSay('VERIFY_FIRST'); changed(); return true; }
          if (!st.verifiedPaths?.length || !st.verifiedRoot) { st.live = cleanCodeSay('VERIFY_FIRST'); changed(); return true; }
          if (!samePaths(st.verifiedPaths, tickedList()) || (st.verifiedChecks && !sameSet(st.verifiedChecks, checkedList()))) { st.live = cleanCodeSay('VERIFY_STALE'); changed(); return true; }
          const res = await act('save-patch', { paths: [...st.verifiedPaths], rootId: st.verifiedRoot },
            r => `정리 파일(${r.name})과 되돌리기 백업(${r.rollbackName})을 저장했습니다. 원본 파일은 지우지 않았습니다.`);
          if (res && res.ok !== false) st.saved = { name: res.name, rollbackName: res.rollbackName };
          changed(); return true;
        }
        default: return false;
      }
    },
    scene(task, { deptName = '' } = {}) {
      const s = st.snap, remote = !!s && s.ok !== false && s.busy === true && !st.busy;
      // 본체가 이어 하는 검증(다시 연 판)도 진행 중으로 그려 단추를 잠근다(R2B2-P2-2)
      const base = { kind: CLEAN_FEATURE, departmentId: st.departmentId, deptName, busy: st.busy || (remote ? 'remote' : null), live: st.live };
      const focusCurrent = st.focusCurrent; st.focusCurrent = false;
      if (!s) { stopPoll(); return { ...base, stage: 'loading', say: ['읽는 중입니다.', ''] }; }
      if (s.ok === false) { stopPoll(); return { ...base, stage: 'error', say: ['안 쓰는 코드 정리 화면을 읽지 못했습니다.', '잠시 뒤 다시 열어 주세요.'] }; }
      schedule(s.busy === true && !st.busy);
      const scan = s.scan, verifiedAny = !!s.verified || !!st.result?.passed;
      // 검증 뒤 파일 체크나 검증 명령을 바꿨으면 검증은 지난 것이다. 저장을 막는다(R2B2-P1-1)
      const stale = verifiedAny && ((!!st.verifiedPaths && !samePaths(st.verifiedPaths, tickedList())) || (!!st.verifiedChecks && !sameSet(st.verifiedChecks, checkedList())));
      const staleWhy = !stale ? '' : st.verifiedPaths && !samePaths(st.verifiedPaths, tickedList()) ? 'paths' : 'checks';
      const verified = verifiedAny && !stale;
      const steps = cleanSteps({ scanned: !!scan, verified, saved: !!st.saved && verified, failed: st.result?.passed === false });
      const top = { folderName: s.folderName || '', canChoose: s.canChoose !== false, canSave: s.canSave !== false };
      if (st.busy === 'scan' || (!scan && s.busy)) return { ...base, ...top, stage: 'run', steps, say: [`${s.folderName ? s.folderName + ' 폴더' : '폴더'}를 검사하고 있습니다.`, '파일마다 어디서 불러오는지 따라가 봅니다.'] };
      if (!scan) return { ...base, ...top, stage: 'start', steps, say: ['어디서도 쓰지 않는 파일을 찾아 드립니다.', `${deptName || '개발부'} 폴더를 검사하거나 다른 폴더를 골라 주세요. 원본은 지우지 않습니다.`] };
      const list = orphans(), pick = list.find(o => o.path === st.cur) || list[0] || null;
      const counts = scan.counts || {};
      return { ...base, ...top, stage: 'result', steps, focusCurrent, tab: st.tab,
        say: list.length ? [`어디서도 쓰지 않는 파일 ${counts.orphan || list.length}개를 찾았습니다.`, '고른 파일을 복사본에서 지워 보고, 고른 명령이 모두 통과할 때만 정리 파일로 저장합니다.']
          : ['지워도 될 만큼 확실한 파일은 없었습니다.', '확실하지 않은 파일은 모두 보호했습니다.'],
        tabs: CLEAN_TABS.map(([k, label, note]) => ({ key: k, label, note, count: counts[k] || 0 })),
        uncertain: scan.uncertainties || 0, issues: scan.issues || 0,
        items: list.map(o => ({ path: o.path, ...splitPath(o.path), sha: shortSha(o.sha256), ticked: st.ticked.has(o.path), current: !!pick && pick.path === o.path })),
        ticked: st.ticked.size, all: list.length > 0 && st.ticked.size === Math.min(200, list.length),
        detail: pick ? { path: pick.path, ...splitPath(pick.path), sha: shortSha(pick.sha256), evidence: (pick.evidence || []).map(e => ({ path: String(e.path || ''), line: Number(e.line) || null, reason: String(e.reason || '') })) } : null,
        checks: CLEAN_CHECKS.map(([id, label]) => ({ id, label, on: st.checks.has(id) })),
        result: st.result, verified, stale, staleWhy, verifiedFiles: verified ? (st.verifiedPaths?.length || s.verified?.files || st.result?.files || 0) : 0,
        saved: verified ? st.saved : null };
    },
    busy: () => st.busy,
  };
}
