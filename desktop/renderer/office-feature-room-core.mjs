/* 브랜딩 · 홈페이지 제작 · 자동 답장 방(12-04)이 함께 쓰는 상태의 뼈대. DOM이 없다.
   한 번에 한 동작만 보낸다. 방을 열고 닫을 때마다 세대(gen)가, 보낸 동작마다 요청 번호(reqSeq)가 올라 늦게 온 답이 지금 화면을 덮지 못한다.
   로그인이나 권한이 거절되면 앞 결과와 쓰던 글을 곧바로 비운다(공모전 조사관과 같은 약속) */
import { safeCall } from './office-feature-kit.mjs';

const COMMON_SAY = Object.freeze({
  VALUE: '적은 값을 확인해 주세요.',
  BUSY: '앞의 일을 하는 중입니다. 잠시 뒤 다시 해 주세요.',
  NOT_FOUND: '그 자료를 찾지 못했습니다. 화면을 다시 읽었습니다.',
  NOT_AVAILABLE: '지금은 이 기능을 쓸 수 없습니다. 잠시 뒤 다시 해 주세요.',
  NOT_ALLOWED: '이 계정에서는 이 기능을 쓸 수 없습니다.',
  FORBIDDEN: '이 계정에서는 이 기능을 쓸 수 없습니다.',
  SIGN_IN_REQUIRED: '로그인을 확인하는 중입니다. 잠시 뒤 다시 해 주세요.',
  AUTH_CHANGED: '로그인이 바뀌어 하지 않았습니다.',
  BROKEN: '저장해 둔 설정을 읽지 못했습니다. 설정을 다시 저장하면 새로 시작합니다.',
  STORAGE: '저장하지 못했습니다. 잠시 뒤 다시 해 주세요.',
  UNSAFE_PATH: '그 자리에는 저장할 수 없습니다. 다른 폴더를 골라 주세요.',
  SYNC: '저장했지만 최신 화면을 다시 읽지 못했습니다. 다시 불러와 주세요.',
  CANCELLED: '',
});
export const roomCodeSay = (own = {}) => code => (code && Object.hasOwn(own, code) ? own[code] : code && Object.hasOwn(COMMON_SAY, code) ? COMMON_SAY[code] : '하지 못했습니다. 잠시 뒤 다시 해 주세요.');
/* 저장은 됐는데 새 판을 못 읽은 오류인가 */
export const roomUnsynced = snap => snap?.ok === false && (snap.sync === true || snap.code === 'SYNC');
export const roomRefused = code => ['NOT_ALLOWED', 'AUTH_CHANGED', 'SIGN_IN_REQUIRED', 'FORBIDDEN'].includes(code);
/* 결합 이모지(👩‍💻)를 잇는 \u200c · \u200d만 남기고 제어 · 서식 글자를 고른다 */
const HIDDEN = /(?:(?![\u200c\u200d])[\p{Cc}\p{Cf}\p{Zl}\p{Zp}])+/gu;
/* 한 줄 칸에 줄바꿈이나 보이지 않는 글자가 섞여 들어와도 본체가 거절하지 않게 다듬는다 */
export const oneLine = (v, max) => String(v ?? '').replace(HIDDEN, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
/* 줄바꿈만 남긴 여러 줄 글 */
export const manyLines = (v, max) => String(v ?? '').replace(/\r\n?/g, '\n').split('\n').map(l => l.replace(HIDDEN, ' ')).join('\n').trim().slice(0, max);

/* extra(): 방마다 더하는 상태. 로그인이 바뀌면 이 상태도 처음으로 돌아간다. onSnap(next, before): 새 판이 왔을 때 */
export function createRoomCore({ feature, api = null, changed = () => {}, hidden = () => false, say = roomCodeSay(), extra = () => ({}), onSnap = () => {}, setTimer = globalThis.setTimeout, clearTimer = globalThis.clearTimeout }) {
  const fresh = () => ({ departmentId: null, snap: null, busy: null, live: '', misses: 0, synced: true, fieldSeq: 0, clearSeq: 0, ...extra() });
  const core = { st: fresh(), changed };
  let gen = 0, timer = null, loadSeq = 0, reqSeq = 0, lastLoad = null, epoch = 0;
  /* 부서마다 아직 답이 안 온 쓰기. 방을 나갔다 와도 남아, 새로 연 방이 저장 전의 옛 판을 읽지 않게 한다 */
  const pendingByDept = new Map();
  const forget = () => { epoch += 1; pendingByDept.clear(); };
  const stop = () => { if (timer) clearTimer(timer); timer = null; };
  core.refuse = code => { forget(); loadSeq += 1; reqSeq += 1; core.st = { ...fresh(), departmentId: core.st.departmentId, fieldSeq: core.st.fieldSeq + 1, snap: { ok: false, code } }; changed(); };
  core.gen = () => gen;
  core.reqSeq = () => reqSeq;
  /* 동작 뒤에 이어서 쓰거나 화면을 바꿔도 되는가: 성공했고, 같은 방이고, 다시 읽은 판도 거절되지 않았다 */
  core.okNow = (res, my) => res?.ok === true && my === gen && core.st.snap?.ok !== false;
  /* 새 판을 읽어 화면에 올렸으면 true, 실패했거나 다른 읽기에 밀렸으면 false */
  /* strict(저장 바로 뒤): 실패하면 옛 판을 두지 않고 곧바로 동기화 오류로 바꾼다. 성공할 때까지 이어지는 읽기도 모두 strict다 */
  core.load = ({ strict = false } = {}) => (lastLoad = loadOnce(strict));
  const loadOnce = async strict => {
    if (!core.st.departmentId) return false;
    const my = gen, seq = ++loadSeq, dept = core.st.departmentId;
    // 이 부서의 쓰기가 끝난 뒤에 읽는다. 동작이 스스로 부른 읽기는 쓰기가 이미 빠진 뒤라 기다리지 않는다
    while (pendingByDept.has(dept)) {
      await pendingByDept.get(dept);
      if (my !== gen || seq !== loadSeq) return false;
    }
    const got = await safeCall(api, 'featureSnapshot', feature, core.st.departmentId);
    if (my !== gen || seq !== loadSeq) return false;
    const next = got && typeof got === 'object' ? got : { ok: false };
    if (next.ok === false && roomRefused(next.code)) { core.refuse(next.code); return false; }
    if (next.ok === false && (strict || !core.st.synced)) {
      const before = core.st.snap;
      core.st.synced = false;
      core.st.fieldSeq += 1;
      core.st.snap = { ok: false, code: next.code || 'SYNC', sync: true };
      onSnap(core.st.snap, before);
      changed();
      return false;
    }
    // 이미 읽은 판이 있으면 잠깐의 실패 두 번까지는 앞 화면을 둔다
    if (next.ok === false && core.st.snap && core.st.snap.ok !== false && ++core.st.misses < 3) { changed(); return false; }
    if (next.ok !== false) { core.st.misses = 0; core.st.synced = true; }
    const before = core.st.snap;
    core.st.snap = next;
    onSnap(next, before);
    changed();
    return next.ok !== false;
  };
  /* 시작한 읽기를 끝까지 본다. 그사이 새 읽기가 시작됐으면 그것까지. 화면이 바뀌었으면 false */
  const settle = async (first, stale) => {
    let p = first;
    while (p) { await p; if (stale()) return false; p = p === lastLoad ? null : lastLoad; }
    return true;
  };
  /* 나간 사이 끝난 쓰기: 다시 연 방이 옛 판을 이미 읽었으면 새 판으로 바꾸고, 옛 값이 든 칸도 새로 채운다 */
  const catchUp = async res => {
    const my = gen;
    if (res?.ok === true) core.st.synced = false;
    if (await core.load({ strict: res?.ok === true }) && my === gen) { core.st.fieldSeq += 1; changed(); }
  };
  /* 동작 하나. 다시 읽기가 끝날 때까지 busy를 쥔다. 답을 못 받았거나, 그사이 방이나 로그인이 바뀌었거나, 다시 읽은 판이 거절되면 null */
  core.act = async (action, args = {}, okText = '') => {
    if (core.st.busy) { core.st.live = COMMON_SAY.BUSY; changed(); return null; }
    // 저장한 뒤의 판을 아직 못 읽었으면 옛 화면 위에서 아무것도 하지 않는다
    if (!core.st.synced) { core.st.live = COMMON_SAY.SYNC; changed(); return null; }
    const my = gen, seq = ++reqSeq, born = epoch, dept = core.st.departmentId, stale = () => my !== gen || seq !== reqSeq;
    core.st.busy = action; core.st.live = ''; changed();
    try {
      let write = safeCall(api, 'featureAction', feature, dept, action, args);
      // 파일로 내보내기는 저장된 값을 바꾸지 않고 저장 창을 오래 열어 둘 수 있어 기다리게 하지 않는다
      if (!action.startsWith('export-')) {
        const p = write.finally(() => { if (pendingByDept.get(dept) === p) pendingByDept.delete(dept); });
        pendingByDept.set(dept, p);
        write = p;
      }
      const res = await write;
      if (stale()) {
        // 다시 연 방이 이 쓰기를 기다리는 중(sync)이면 그 읽기가 새 판을 가져온다
        if (my !== gen && born === epoch && core.st.departmentId === dept && core.st.busy !== 'sync' && !action.startsWith('export-')) void catchUp(res);
        return null;
      }
      if (res?.ok === false && roomRefused(res.code)) { core.refuse(res.code); return null; }
      if (!res || res.ok === false) core.st.live = say(res?.code);
      else if (okText) core.st.live = typeof okText === 'function' ? okText(res) : okText;
      // 저장한 뒤의 판을 읽어야 다시 true가 된다
      const strict = res?.ok === true;
      if (strict) core.st.synced = false;
      // 기다리는 사이 새 읽기가 또 시작됐으면 그 답까지 본다
      if (!await settle(core.load({ strict }), stale)) return null;
      return core.st.snap && core.st.snap.ok !== false ? res || { ok: false } : null;
    } finally { if (!stale()) { core.st.busy = null; changed(); } }
  };
  core.tell = text => { core.st.live = text; changed(); };
  core.poll = running => {
    stop();
    if (running && core.st.departmentId && !hidden()) timer = setTimer(() => { timer = null; if (!hidden()) void core.load(); }, 1500);
  };
  core.open = departmentId => {
    gen += 1; stop();
    core.st = { ...fresh(), departmentId };
    const my = gen, first = core.load();
    // 앞서 보낸 쓰기가 안 끝났으면, 끝나서 새 판을 읽을 때까지 잠근다
    if (pendingByDept.has(departmentId)) {
      core.st.busy = 'sync';
      void settle(first, () => my !== gen || core.st.busy !== 'sync').then(ok => { if (ok) { core.st.busy = null; changed(); } });
    }
    changed();
  };
  core.close = () => { gen += 1; stop(); core.st = fresh(); };
  /* 계정이 바뀔 때: 앞 계정의 쓰기를 기다리지 않는다 */
  core.reset = () => { forget(); core.close(); };
  core.base = (kind, deptName) => ({ kind, departmentId: core.st.departmentId, deptName, busy: core.st.busy, live: core.st.live, fieldSeq: core.st.fieldSeq });
  return core;
}
