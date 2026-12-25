'use strict';
// 솔리오 기본 6(12-04): 보고 스타일 · 실행 권한 · 처음 안내와 기능별 첫 진입 안내.
// - 저장: userData/SolioPrefs/m-<회원 번호 SHA-256>.json. 회원마다 한 줄 차례로 읽고 고치고, 임시 파일 + rename으로 바꿔 넣는다.
// - 회원은 getAuthState()에서만 읽는다. 모든 기다림의 앞뒤와 이름 바꾸기 바로 앞에서 로그인 묶음(회원 번호 + 로그인 회차)을 다시 보고,
//   바뀌었으면 AUTH_CHANGED로 답하며 이전 회원의 값을 메모리에 남기지 않는다.
// - promptGuidance는 직원 업무에 조용히 덧붙일 짧은 지시 문장이다. 손님이 한 번도 고르지 않았으면 덧붙이지 않는다(기존 업무 글 그대로).
const {fail, createLogin, memberBase, readMemberJson, writeAtomic, createLine, fsp} = require('./solio-member-file.cjs');
const {savedSet, ownedList, pickProblem, roomView} = require('./solio-room-sets.cjs'); // 사무실의 방과 친구 옷(12-25). 고른 이름만 여기에 남는다

const REPORT_STYLES = Object.freeze(['detailed', 'brief', 'ultrabrief']);
const PERMISSION_MODES = Object.freeze(['readonly', 'confirm', 'auto_scoped']);
const FEATURE_TUTORIALS = Object.freeze(['office', 'competitors', 'market-demand', 'harness-clean', 'contests', 'pc-audit', 'workflows', 'export', 'employee-rules', 'auto-reply', 'branding', 'homepage']);
const REPORT_LABELS = Object.freeze({detailed: '상세하게', brief: '간략하게', ultrabrief: '더 간략하게'});
const PERMISSION_LABELS = Object.freeze({readonly: '보고만 받기', confirm: '실행 전 확인', auto_scoped: '정한 범위 자동 실행'});
const REPORT_GUIDANCE = Object.freeze({
  detailed: '보고는 결론을 먼저 적고, 근거와 진행 과정, 남은 일을 빠짐없이 자세히 적는다.',
  brief: '보고는 결론과 꼭 필요한 근거만 몇 줄로 간략하게 적는다.',
  ultrabrief: '보고는 결론과 핵심 숫자 한두 줄로 가장 짧게 적는다.',
});
const PERMISSION_GUIDANCE = Object.freeze({
  readonly: '파일 수정이나 외부 전송은 직접 실행하지 말고 제안과 보고만 적는다.',
  confirm: '파일을 고치거나 밖으로 보내는 일은 실행하기 전에 무엇을 할지 먼저 알리고 확인을 받는다.',
  auto_scoped: '맡은 부서 폴더 안의 일은 확인 없이 실행하되, 그 밖의 파일 수정이나 외부 전송은 실행 전에 확인을 받는다.',
});
const DEFAULTS = Object.freeze({reportStyle: 'brief', permissionMode: 'confirm'});
// 솔리오 커스텀 메뉴(12-07 · 12-08 디자인실 6방 · SYNK Calm · 솔리오 치프 · 가게 숏폼 제작 추가): 손님이 고른 방과 도구의 차례. renderer/solio-custom-menu.mjs의 카탈로그에서 만든 이름만 받는다(tools/preload-build.cjs).
// null은 아직 한 번도 저장하지 않음, []는 손님이 모두 비움이다. 고른 차례만 바꾸는 저장은 prefsChosenAt을 건드리지 않는다
const {CUSTOM_MENU_KEYS, CUSTOM_MENU_MAX} = require('./solio-custom-menu-keys.generated.cjs');
/* 넘어온 커스텀 메뉴가 그대로 저장할 수 있는 꼴인지: 빈 칸 없는 배열, 카탈로그 개수 이하, 모두 아는 이름, 겹침 없음 */
function customMenuValid(v) {
  if (!Array.isArray(v) || v.length > CUSTOM_MENU_KEYS.length) return false;
  const seen = new Set();
  for (let i = 0; i < v.length; i++) {
    const k = v[i];
    if (typeof k !== 'string' || !CUSTOM_MENU_KEYS.includes(k) || seen.has(k)) return false;
    seen.add(k);
  }
  return true;
}

const defaults = () => ({v: 1, reportStyle: DEFAULTS.reportStyle, permissionMode: DEFAULTS.permissionMode, tutorialCompletedAt: null, featureTutorialsSeen: [], prefsChosenAt: null, customMenu: null, room: null, wear: null, updatedAt: null});
const goodTime = v => Number.isSafeInteger(v) && v > 0;
function normalise(raw) {
  const out = defaults();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  if (REPORT_STYLES.includes(raw.reportStyle)) out.reportStyle = raw.reportStyle;
  if (PERMISSION_MODES.includes(raw.permissionMode)) out.permissionMode = raw.permissionMode;
  if (goodTime(raw.tutorialCompletedAt)) out.tutorialCompletedAt = raw.tutorialCompletedAt;
  if (Array.isArray(raw.featureTutorialsSeen)) out.featureTutorialsSeen = [...new Set(raw.featureTutorialsSeen.filter(f => FEATURE_TUTORIALS.includes(f)))];
  // 보고 스타일 · 실행 권한을 손님이 고른 때. 이 칸이 생기기 전 저장본은 처음 안내를 끝낸 때로 본다
  if (goodTime(raw.prefsChosenAt)) out.prefsChosenAt = raw.prefsChosenAt;
  else if (out.tutorialCompletedAt) out.prefsChosenAt = out.tutorialCompletedAt;
  if (Array.isArray(raw.customMenu)) out.customMenu = [...new Set(raw.customMenu.filter(k => typeof k === 'string' && CUSTOM_MENU_KEYS.includes(k)))].slice(0, CUSTOM_MENU_MAX);
  out.room = savedSet(raw.room);
  out.wear = savedSet(raw.wear);
  if (goodTime(raw.updatedAt)) out.updatedAt = raw.updatedAt;
  return out;
}
/* 저장된 글이 설정으로 읽을 수 없는 꼴인지(없는 파일은 아니다). 고른 실행 권한을 알 수 없으면 깨진 것이다 */
function damaged(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return true;
  if (raw.permissionMode === undefined) return goodTime(raw.prefsChosenAt) || goodTime(raw.tutorialCompletedAt);
  return !PERMISSION_MODES.includes(raw.permissionMode);
}
const viewOf = (p, owned) => ({reportStyle: p.reportStyle, permissionMode: p.permissionMode, tutorialCompletedAt: p.tutorialCompletedAt,
  featureTutorialsSeen: [...p.featureTutorialsSeen], customMenu: Array.isArray(p.customMenu) ? [...p.customMenu] : null, ...roomView(p, owned), updatedAt: p.updatedAt});
/* 보고 스타일과 실행 권한에 맞는 지시 문장 두 줄 */
function guidanceLines(prefs) {
  const p = normalise(prefs);
  return [REPORT_GUIDANCE[p.reportStyle], PERMISSION_GUIDANCE[p.permissionMode]];
}

/* ownedSets(회원 번호): 그 회원이 가진 방과 옷의 이름 목록. 파는 것이 생기면 서버의 산 기록을 여기로 잇는다 */
function createSolioUserPrefs({userData, getAuthState, fsImpl = fsp, now = Date.now, onChanged = () => {}, ownedSets = null} = {}) {
  if (typeof userData !== 'string' || !userData) throw new TypeError('userData is required');
  const ownedBy = held => ownedList(() => ownedSets?.(held.id)), view = (p, held) => viewOf(p, ownedBy(held));
  const {login, same, matches} = createLogin(getAuthState);
  const base = memberBase(fsImpl, userData, 'SolioPrefs'), root = base.root;
  const line = createLine();
  let cache = null; // {id, generation, prefs}
  let epoch = 0; // accountChanged()마다 오른다. 그 전에 시작한 쓰기는 파일을 바꾸지 못한다
  const changed = () => { try { onChanged(); } catch {} };
  const mine = held => cache && cache.id === held.id && cache.generation === held.generation ? cache.prefs : null;

  /* 읽은 설정. 파일이 깨졌으면 기본값을 주되 broken에 적고 외우지 않는다 */
  const broken = new WeakSet();
  async function load(held) {
    const hit = mine(held);
    if (hit) return structuredClone(hit);
    if (!same(held)) throw fail('AUTH_CHANGED');
    let raw, bad = false;
    try { raw = await readMemberJson(fsImpl, base, held.id); } catch (e) { if (e.code !== 'BROKEN') throw e; raw = null; bad = true; }
    if (!same(held)) throw fail('AUTH_CHANGED');
    if (raw !== null && damaged(raw)) bad = true;
    const prefs = normalise(raw);
    if (bad) { broken.add(prefs); return prefs; }
    cache = {id: held.id, generation: held.generation, prefs};
    return structuredClone(prefs);
  }
  async function save(held, prefs, live) {
    if (!live()) throw fail('AUTH_CHANGED');
    prefs.updatedAt = now();
    await writeAtomic(fsImpl, base, held.id, JSON.stringify(prefs), live);
    if (!same(held)) { if (mine(held)) cache = null; throw fail('AUTH_CHANGED'); }
    cache = {id: held.id, generation: held.generation, prefs: structuredClone(prefs)};
    changed();
    return {ok: true, preferences: view(prefs, held)};
  }
  /* 고치기 한 번: 한 줄 차례 안에서 읽고 고치고 쓴다. change가 false를 돌려주면 쓰지 않고, 글자를 돌려주면 그 까닭으로 거절한다.
     깨진 파일은 실행 권한을 새로 고르는 저장(repairs)만 덮는다. 다른 저장이 덮으면 고른 권한이 조용히 풀린다 */
  async function mutate(change, repairs = false) {
    const held = login();
    if (!held) return {ok: false, code: 'SIGN_IN_REQUIRED'};
    const began = epoch, live = () => epoch === began && same(held);
    try {
      const out = await line(held.id, async () => {
        const prefs = await load(held);
        if (broken.has(prefs) && !repairs) throw fail('STORAGE');
        const r = change(prefs, held);
        if (typeof r === 'string') return {ok: false, code: r};
        if (r === false) return {ok: true, preferences: view(prefs, held)};
        return save(held, prefs, live);
      });
      return same(held) ? out : {ok: false, code: 'AUTH_CHANGED'};
    } catch (e) { return {ok: false, code: e.code === 'AUTH_CHANGED' ? 'AUTH_CHANGED' : 'STORAGE'}; }
  }

  async function snapshot() {
    const held = login();
    if (!held) return {ok: false, code: 'SIGN_IN_REQUIRED'};
    try {
      const prefs = await line(held.id, () => load(held));
      if (!same(held)) return {ok: false, code: 'AUTH_CHANGED'};
      return {ok: true, preferences: view(prefs, held)};
    } catch (e) { return {ok: false, code: e.code === 'AUTH_CHANGED' ? 'AUTH_CHANGED' : 'STORAGE'}; }
  }
  function update(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return Promise.resolve({ok: false, code: 'VALUE'});
    const patch = {...input}, keys = Object.keys(patch);          // 검사한 값과 저장하는 값이 같아야 한다
    if (!keys.some(k => patch[k] !== undefined) || keys.some(k => !['reportStyle', 'permissionMode', 'customMenu', 'room', 'wear'].includes(k))) return Promise.resolve({ok: false, code: 'VALUE'});
    if (patch.reportStyle !== undefined && !REPORT_STYLES.includes(patch.reportStyle)) return Promise.resolve({ok: false, code: 'VALUE'});
    if (patch.permissionMode !== undefined && !PERMISSION_MODES.includes(patch.permissionMode)) return Promise.resolve({ok: false, code: 'VALUE'});
    if (patch.customMenu !== undefined && !customMenuValid(patch.customMenu)) return Promise.resolve({ok: false, code: 'VALUE'});
    const chose = patch.reportStyle !== undefined || patch.permissionMode !== undefined;
    return mutate((prefs, held) => {
      // 가진 것인지는 저장하는 이 순간에, 이 회원의 것으로 본다
      const owned = ownedBy(held), problem = ['room', 'wear'].map(k => patch[k] === undefined ? null : pickProblem(patch[k], owned)).find(Boolean);
      if (problem) return problem;
      if (patch.reportStyle !== undefined) prefs.reportStyle = patch.reportStyle;
      if (patch.permissionMode !== undefined) prefs.permissionMode = patch.permissionMode;
      if (patch.customMenu !== undefined) prefs.customMenu = [...patch.customMenu];
      if (patch.room !== undefined) prefs.room = patch.room;
      if (patch.wear !== undefined) prefs.wear = patch.wear;
      // 커스텀 메뉴만 바꾸는 저장은 「손님이 보고 스타일과 실행 권한을 고른 때」가 아니다. 직원 실행 정책이 덩달아 켜지지 않게 한다
      if (chose) prefs.prefsChosenAt = now();
    }, patch.permissionMode !== undefined);
  }
  function completeTutorial(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(k => !['reportStyle', 'permissionMode'].includes(k)) ||
        !REPORT_STYLES.includes(input.reportStyle) || !PERMISSION_MODES.includes(input.permissionMode)) return Promise.resolve({ok: false, code: 'VALUE'});
    return mutate(prefs => {
      prefs.reportStyle = input.reportStyle;
      prefs.permissionMode = input.permissionMode;
      prefs.tutorialCompletedAt = prefs.prefsChosenAt = now();
    }, true);
  }
  function markFeatureSeen(featureId) {
    if (typeof featureId !== 'string' || !FEATURE_TUTORIALS.includes(featureId)) return Promise.resolve({ok: false, code: 'VALUE'});
    return mutate(prefs => {
      if (prefs.featureTutorialsSeen.includes(featureId)) return false;
      prefs.featureTutorialsSeen.push(featureId);
    });
  }
  function resetTutorials() {
    return mutate(prefs => {
      prefs.tutorialCompletedAt = null;
      prefs.featureTutorialsSeen = [];
    });
  }
  /* 직원 업무에 덧붙일 지시 문장. 넘겨받은 계정 묶음이 지금 로그인과 같아야 하고, 손님이 직접 고른 뒤에만 준다. 없으면 null */
  async function promptGuidance(account) { return (await executionPolicy(account))?.guidance ?? null; }
  /* 직원 업무의 지시 문장과 실행 권한을 한 번에. 손님이 고르기 전(파일 없음 포함)이거나 다른 로그인이면 null.
     파일이 있는데 읽지 못하거나 깨졌으면 {ok: false, code: 'STORAGE'}다. 저장된 「보고만 받기」가 조용히 풀리지 않게 한다 */
  async function executionPolicy(account) {
    const held = login();
    if (!held || !matches(held, account)) return null;
    try {
      const prefs = await line(held.id, () => load(held));
      if (!same(held)) return null;
      if (broken.has(prefs)) return {ok: false, code: 'STORAGE'};
      if (prefs.prefsChosenAt == null) return null;
      return {guidance: guidanceLines(prefs).join('\n'), permissionMode: prefs.permissionMode};
    } catch (e) { return e.code === 'AUTH_CHANGED' ? null : {ok: false, code: 'STORAGE'}; }
  }
  /* 지금 회원의 규칙 요약(직원 규칙 화면이 쓴다) */
  async function rulesFor(account) {
    const held = login();
    if (!held || !matches(held, account)) return {ok: false, code: 'AUTH_CHANGED'};
    try {
      const prefs = await line(held.id, () => load(held));
      if (!same(held)) return {ok: false, code: 'AUTH_CHANGED'};
      return {ok: true, reportStyle: prefs.reportStyle, permissionMode: prefs.permissionMode, chosen: prefs.prefsChosenAt != null, guidanceLines: guidanceLines(prefs)};
    } catch (e) { return {ok: false, code: e.code === 'AUTH_CHANGED' ? 'AUTH_CHANGED' : 'STORAGE'}; }
  }
  function accountChanged() { epoch++; cache = null; changed(); }

  return {snapshot, update, completeTutorial, markFeatureSeen, resetTutorials, promptGuidance, executionPolicy, rulesFor, accountChanged, root};
}

module.exports = {createSolioUserPrefs, guidanceLines, normalise, REPORT_STYLES, PERMISSION_MODES, FEATURE_TUTORIALS, REPORT_LABELS, PERMISSION_LABELS, REPORT_GUIDANCE, PERMISSION_GUIDANCE, DEFAULTS, CUSTOM_MENU_KEYS};
