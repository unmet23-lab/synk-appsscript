/* 브랜딩 시안(유료 5)과 홈페이지 제작(유료 4) 방이 함께 쓰는 틀(12-04). DOM이 없다.
   한 번에 한 동작만 보낸다. 방을 열고 닫을 때마다 세대(gen)가, 보낸 동작마다 요청 번호(reqSeq)가 올라 늦게 온 답이 지금 화면을 덮지 못한다.
   부서에 넘기기: 본체가 만든 초안(handoff-prepare)을 펼쳐 손님이 확인하고 고친 뒤 그 부서의 일감(submitTask)으로 넘긴다 */
import { safeCall } from './office-feature-kit.mjs';
import { looksSecret } from './office-employee-rules-model.mjs';

export { looksSecret };
export const HANDOFF_MAX = 7900;
export const str = v => (typeof v === 'string' ? v : '');
export const arr = v => (Array.isArray(v) ? v : []);
export const texts = v => arr(v).filter(x => typeof x === 'string' && x);
/* 한 줄 칸: 줄바꿈과 겹친 빈칸을 한 칸으로 */
export const oneLine = v => str(v).replace(/\s+/g, ' ').trim();
export const count = v => [...str(v)].length;
const uuid = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : '00000000-0000-4000-8000-' + String(Date.now()).padStart(12, '0').slice(-12));
export async function copyDefault(text) { try { await globalThis.navigator.clipboard.writeText(text); return true; } catch { return false; } }

export const MAKER_SAY = Object.freeze({
  VALUE: '적은 값을 확인해 주세요.',
  SECRET_DETECTED: '비밀번호나 로그인 키로 보이는 글이 있어 저장하지 않았습니다. 지운 뒤 다시 해 주세요.',
  BUSY: '앞의 일을 하는 중입니다. 끝나면 다시 눌러 주세요.',
  LIMIT: '이 부서의 AI 사용 한도를 다 썼습니다. 한도가 다시 차면 눌러 주세요.',
  NOT_FOUND: '그 항목을 찾지 못했습니다. 화면을 다시 읽었습니다.',
  AI: 'AI가 쓸 만한 결과를 만들지 못했습니다. 잠시 뒤 다시 해 주세요.',
  STOPPED: '앞서 맡긴 일이 끝까지 가지 못했습니다. 다시 눌러 주세요.',
  CANCELLED: '저장하지 않았습니다.',
  NO_CLI: '이 부서의 AI 도구를 찾지 못했습니다. 설치한 뒤 다시 해 주세요.',
  LOGIN: '이 부서의 AI 도구에 로그인한 뒤 다시 해 주세요.',
  BROKEN: '저장해 둔 내용을 읽지 못했습니다. 앱을 다시 켜도 같으면 문의해 주세요.',
  STORAGE: '저장하지 못했습니다. 잠시 뒤 다시 해 주세요.',
  UNSAFE_PATH: '그 자리에는 저장할 수 없습니다. 다른 폴더를 골라 주세요.',
  NOT_AVAILABLE: '지금은 쓸 수 없습니다. 잠시 뒤 다시 해 주세요.',
  NOT_ALLOWED: '이 계정에서는 이 기능을 쓸 수 없습니다.',
  FORBIDDEN: '이 계정에서는 이 기능을 쓸 수 없습니다.',
  SIGN_IN_REQUIRED: '로그인을 확인하는 중입니다. 잠시 뒤 다시 해 주세요.',
  AUTH_CHANGED: '로그인이 바뀌어 하지 않았습니다.',
});
export const sayOf = (table, code) => (code && Object.hasOwn(table, code) ? table[code] : '하지 못했습니다. 잠시 뒤 다시 해 주세요.');
export const MAKER_STALE = '최신 상태를 다시 불러오는 중입니다. 잠시 후 다시 눌러 주세요.';
const STALE_TAIL = '최신 상태를 다시 불러오는 중입니다.';
export const makerRefused = code => ['NOT_ALLOWED', 'AUTH_CHANGED', 'SIGN_IN_REQUIRED', 'FORBIDDEN'].includes(code);
export function makerStage(snap) { return !snap ? 'loading' : snap.ok === false ? 'error' : 'ready'; }

export const MAKER_DEPTS = Object.freeze({ marketing: '마케팅부', development: '개발부' });
/* 넘길 부서: 같은 이름이 먼저, 없으면 이름에 그 낱말이 든 부서 */
export function makerTarget(departments, to) {
  const name = MAKER_DEPTS[to], list = arr(departments).filter(d => d && typeof d.id === 'string');
  return name ? list.find(d => d.name === name) || list.find(d => str(d.name).includes(name.slice(0, -1))) || null : null;
}

/* 다시 읽기에 성공하면 「불러오는 중」 말은 걷고 나머지 알림은 남긴다 */
const unstale = live => live.replace(MAKER_STALE, '').replace(STALE_TAIL, '').trim();
/* fresh(): 방마다의 첫 상태. taken(st, next, prev): 새 판을 받았을 때(prev는 마지막으로 제대로 읽은 판). codeSay(code, action)
   sourceKey(snap): 넘길 글의 원본(판이나 브랜드)을 가리키는 열쇠 */
export function createMakerCore({ feature, api = null, changed = () => {}, hidden = () => false, departments = () => [], fresh, taken = () => {}, codeSay, sourceKey = () => '',
  makeId = uuid, setTimer = globalThis.setTimeout, clearTimer = globalThis.clearTimeout }) {
  const first = () => ({ departmentId: null, snap: null, good: null, busy: null, live: '', handoff: null, stale: false, fieldSeq: 0, clearSeq: 0, clearNames: [], misses: 0, ...fresh() });
  let st = first(), gen = 0, timer = null, loadSeq = 0, reqSeq = 0, draftSeq = 0;
  const call = (name, ...a) => safeCall(api, name, ...a);
  const refused = res => !!res && res.ok === false && makerRefused(res.code);
  /* 로그인이나 권한이 거절됐다. 앞 결과와 쓰던 글을 곧바로 비우고, 세대를 올려 먼저 떠난 조회, 복사, 저장의 뒷일을 모두 버린다 */
  function refuse(code) { gen += 1; loadSeq += 1; reqSeq += 1; draftSeq += 1; if (timer) clearTimer(timer); timer = null; st = { ...first(), departmentId: st.departmentId, snap: { ok: false, code }, fieldSeq: st.fieldSeq + 1, clearSeq: st.clearSeq }; changed(); }
  async function load() {
    if (!st.departmentId) return;
    const my = gen, dept = st.departmentId, seq = ++loadSeq;
    const snap = await call('featureSnapshot', feature, dept);
    if (my !== gen || st.departmentId !== dept) return;
    const next = snap && typeof snap === 'object' ? snap : { ok: false };
    // 거절은 조회 차례와 상관없이 먼저 본다. 뒤에 떠난 조회가 있어도 앞 계정의 화면을 남기지 않는다
    if (refused(next)) { refuse(next.code); return; }
    if (seq !== loadSeq) return;
    // 이미 읽은 판이 있으면 실패한 다시 읽기 두 번까지는 버린다(다른 조사관 방과 같다)
    if (next.ok === false && st.snap && st.snap.ok !== false && ++st.misses < 3) { changed(); return; }
    if (next.ok !== false) st.misses = 0;
    st.snap = next;
    if (next.ok !== false) {
      if (st.stale) { st.stale = false; st.live = unstale(st.live); }
      const prev = st.good;
      st.good = next;
      taken(st, next, prev);
      // 읽기 실패를 거쳐 돌아왔어도, 다른 판이나 브랜드로 만든 넘길 글은 닫는다
      if (st.handoff && st.handoff.sourceKey !== sourceKey(next)) dropHandoff();
    }
    changed();
  }
  /* held: 부르는 쪽이 이미 잠근 이름(그 안에서 이어 보낸다). 끝나도 잠금은 부르는 쪽이 푼다 */
  async function act(action, args = {}, okText = '', held = null) {
    if (st.busy && st.busy !== held) { st.live = '앞의 일을 하는 중입니다.'; changed(); return null; }
    // 저장은 됐는데 새 판을 읽지 못했다. 옛 판을 보고 고쳐 쓰지 않게 잠그고 다시 읽는다
    if (st.stale) { st.live = MAKER_STALE; changed(); void load(); return null; }
    const my = gen, dept = st.departmentId, seq = ++reqSeq;
    st.busy = held ?? action; st.live = ''; changed();
    const res = await call('featureAction', feature, dept, action, args);
    if (my !== gen || st.departmentId !== dept || seq !== reqSeq) return null;
    if (refused(res)) { refuse(res.code); return res; }
    // 새 판이 올 때까지 잠가 둔다. 옛 판을 보고 다음 동작을 보내지 않는다. 읽지 못하면 stale이 남아 다음 동작을 막는다
    if (res?.ok === true) st.stale = true;
    await load();
    if (my !== gen || st.departmentId !== dept || seq !== reqSeq || makerRefused(st.snap?.code)) return null;
    st.busy = held;
    if (!res || res.ok === false) st.live = codeSay(res?.code, action);
    else if (okText) st.live = typeof okText === 'function' ? okText(res) : okText;
    if (st.stale) st.live = `${st.live ? st.live + ' ' : ''}${STALE_TAIL}`;
    changed();
    return res || { ok: false };
  }
  const tell = text => { st.live = text; changed(); };
  const clear = (...names) => { st.clearSeq += 1; st.clearNames = names; };
  function schedule(running) {
    if (timer) { clearTimer(timer); timer = null; }
    if (!(running || st.stale) || !st.departmentId || hidden()) return;
    timer = setTimer(() => { timer = null; if (!hidden()) void load(); }, 1500);
  }
  const close = () => { gen += 1; if (timer) clearTimer(timer); timer = null; st = first(); };
  const dropHandoff = () => { draftSeq += 1; st.handoff = null; };

  return {
    get st() { return st; }, get gen() { return gen; },
    load, act, tell, clear, schedule, close, dropHandoff,
    /* 여러 동작을 한 잠금으로 묶는다. 잠그지 못하면 거짓 */
    lock(name) { if (st.busy) { tell('앞의 일을 하는 중입니다.'); return false; } st.busy = name; changed(); return true; },
    unlock(name, my) { if (my === gen && st.busy === name) { st.busy = null; changed(); } },
    open(departmentId) { close(); st.departmentId = departmentId; void load(); changed(); },
    okNow: (res, my) => my === gen && !!res && res.ok === true,
    /* 초안을 받아 펼친다. mine(draft): 지금 보고 있는 것의 초안인가 */
    async prepare(to, args, mine) {
      const target = makerTarget(departments(), to);
      if (!target) { tell(`${MAKER_DEPTS[to]}가 아직 없습니다. AI 직원에서 ${MAKER_DEPTS[to]}를 더한 뒤 다시 눌러 주세요.`); return; }
      if (st.busy) { tell('앞의 일을 하는 중입니다.'); return; }
      // 고치던 넘길 글을 새 초안으로 덮지 않는다
      if (st.handoff && (st.handoff.to === to || st.handoff.text !== st.handoff.first)) { tell('펼쳐 둔 넘길 글이 있습니다. 넘기거나 닫은 뒤 다시 눌러 주세요.'); return; }
      const my = gen, seq = ++draftSeq, key = sourceKey(st.snap);
      const res = await act('handoff-prepare', args);
      if (my !== gen || res?.ok !== true) return;
      if (!st.stale && key !== sourceKey(st.snap)) { tell('그사이 내용이 바뀌었습니다. 다시 눌러 주세요.'); return; }
      if (seq !== draftSeq) return;
      // 초안을 만든 뒤의 판을 읽지 못했으면 어느 판의 초안인지 알 수 없다
      if (st.stale) { tell(MAKER_STALE); return; }
      if (st.handoff && st.handoff.text !== st.handoff.first) { tell('고치던 넘길 글을 남겨 두었습니다. 넘기거나 닫은 뒤 다시 눌러 주세요.'); return; }
      const d = res.draft;
      if (!d || d.to !== to || typeof d.text !== 'string' || !mine(d)) { tell('그사이 내용이 바뀌었습니다. 다시 눌러 주세요.'); return; }
      const text = d.text.slice(0, HANDOFF_MAX);
      // 받을 부서와 원본을 초안과 함께 못 박는다. 보낼 때 이름으로 다시 찾지 않는다
      st.handoff = { to, departmentId: target.id, name: target.name, sourceKey: key, missing: false, text, first: text };
      clear('mk-draft');
      changed();
    },
    /* 확인한 초안을 그 부서의 일감으로 넘긴다. picked: 받을 부서가 사라져 다시 고른 부서 */
    async submit(typed, picked = '') {
      const held = st.handoff;
      if (!held || st.busy) return;
      const text = (typeof typed === 'string' ? typed : held.text).trim().slice(0, HANDOFF_MAX);
      held.text = text;
      if (st.stale || makerStage(st.snap) !== 'ready') { tell(MAKER_STALE); void load(); return; }
      if (held.sourceKey !== sourceKey(st.snap)) { dropHandoff(); tell('그사이 내용이 바뀌어 넘기지 않았습니다. 부서에 넘기기를 다시 눌러 주세요.'); void load(); return; }
      if (!text) { tell('맡길 글을 적어 주세요.'); return; }
      if (looksSecret(text)) { tell('비밀번호나 로그인 키로 보이는 글이 있어 넘기지 않았습니다. 지운 뒤 다시 눌러 주세요.'); return; }
      const list = arr(departments()).filter(d => d && typeof d.id === 'string');
      if (held.missing && picked) { const p = list.find(d => d.id === picked); if (p) Object.assign(held, { departmentId: p.id, name: str(p.name), missing: false }); }
      const target = held.missing ? null : list.find(d => d.id === held.departmentId);
      if (!target) { held.missing = true; tell(`「${held.name}」 부서를 찾지 못해 넘기지 않았습니다. 받을 부서를 다시 골라 주세요.`); return; }
      const my = gen, dept = st.departmentId, seq = ++reqSeq;
      st.busy = 'handoff'; st.live = ''; changed();
      const res = await call('submitTask', { id: makeId(), provider: target.tool === 'codex' ? 'codex' : 'claude', departmentId: target.id, prompt: text });
      if (my !== gen || st.departmentId !== dept || seq !== reqSeq) return;
      st.busy = null;
      if (refused(res)) { refuse(res.code); return; }
      if (!res || res.ok === false) { tell(codeSay(res?.code, 'handoff')); return; }
      if (st.handoff === held) dropHandoff();
      tell(`${target.name}에 넘겼습니다. 답은 AI 직원 업무 카드에 옵니다.`);
    },
    base: (kind, deptName) => ({ kind, departmentId: st.departmentId, deptName, busy: st.busy, live: st.live, fieldSeq: st.fieldSeq, clear: { seq: st.clearSeq, names: st.clearNames },
      handoff: st.handoff ? { to: st.handoff.to, name: st.handoff.name, text: st.handoff.text,
        ...(st.handoff.missing ? { choices: arr(departments()).filter(d => d && typeof d.id === 'string').map(d => ({ id: d.id, name: str(d.name) })) } : {}) } : null }),
  };
}

/* 넘기기 초안 칸. 두 화면이 같은 꼴로 그린다 */
export function handoffPanel(K, sc, prefix) {
  const { el, btn, liveSpot } = K, sec = el('section', 'mk-draft'), id = prefix + '-handoff-text', choices = sc.handoff.choices,
    locked = sc.busy === 'handoff' || sc.busy === 'handoff-prepare';
  sec.setAttribute('aria-label', '넘길 글 확인');
  const lab = el('label', '', choices ? '넘길 글입니다. 받을 부서를 고른 뒤 넘겨 주세요.' : `${sc.handoff.name}에 넘길 글입니다. 읽고 고친 뒤 넘겨 주세요.`); lab.htmlFor = id;
  const t = el('textarea', 'oss-ta'); t.id = id; t.dataset.fxF = 'mk-draft'; t.rows = 12; t.maxLength = HANDOFF_MAX; t.value = sc.handoff.text;
  if (locked) { t.readOnly = true; t.setAttribute('aria-readonly', 'true'); }
  const row = el('div', 'oss-row');
  row.append(btn(sc.busy === 'handoff' ? '넘기는 중' : choices ? '고른 부서에 넘기기' : `${sc.handoff.name}에 넘기기`, prefix + '-handoff-send', '', 'oss-pill', !!sc.busy), btn('닫기', prefix + '-handoff-close', '', 'oss-link', locked));
  sec.append(lab, t);
  // 받을 부서가 사라졌으면 고친 글은 그대로 두고 부서만 다시 고른다
  if (choices) {
    const pick = el('select', 'fx-in'); pick.dataset.fxF = 'mk-dept'; pick.setAttribute('aria-label', '받을 부서'); pick.disabled = locked;
    for (const d of [{ id: '', name: '받을 부서 고르기' }, ...choices]) { const o = el('option', '', d.name); o.value = d.id; pick.append(o); }
    sec.append(pick);
  }
  sec.append(row, liveSpot());
  return sec;
}
