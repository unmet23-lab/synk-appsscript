/* 개발부 「오픈소스」 작업 화면의 상태와 동작(조사관_오픈소스_설계.md 9 · 10 · 13절, 「나 받은편지함」 유호님 12-01).
   api: window.synkDesktop.office(featureSnapshot, featureAction). 이 방은 칸의 글과 후보 id만 보낸다.
   한 번에 한 동작만 보낸다. 방을 닫거나 계정이 바뀌면 늦게 온 답을 버린다(사업계획서 방과 같은 틀) */
import { OSS_FEATURE, OSS_SOURCE, ossCodeSay, ossCollectLine, ossFailLine, ossNoticeLine, ossHotNumber, ossNumbers, ossPick, ossShortName, ossStage, ossStatus, ossStep, ossSteps, ossSummary, ossTags } from './office-oss-model.mjs';

const ABOUT_KEYS = ['work', 'make', 'tools'];
const ABOUT_MAX = 400, WHERE_MAX = 200;
const clip = (v, n) => String(v ?? '').slice(0, n);
const LOCAL_ACTS = new Set(['oss-pick', 'oss-next', 'oss-prev', 'oss-tab', 'oss-risks', 'oss-filt', 'oss-settings', 'oss-provider', 'oss-plan-open', 'oss-plan-close', 'oss-reset-ask']);

// hidden(): 앱 창이 가려져 있는가. 가려진 동안은 진행을 다시 묻지 않고, 봤음도 적지 않는다
export function createOssRoom({ api = null, changed = () => {}, hidden = () => false, setTimer = globalThis.setTimeout, clearTimer = globalThis.clearTimeout } = {}) {
  const fresh = () => ({ departmentId: null, snap: null, busy: null, live: '', cur: null, tab: 'fit', risks: new Set(), settings: false,
    about: null, provider: null, dlg: null, dlgWhere: '', planned: new Set(), resetAsk: false, filtOpen: false, seenSent: null, taskSig: null, misses: 0, deptName: '' });
  let st = fresh(), gen = 0, timer = null, loadSeq = 0;
  // 본체가 던지거나 거부해도 실패 답 하나로 받는다. 읽기가 거부되면 「읽지 못했습니다」 화면으로 간다
  const call = (name, ...a) => { try { return typeof api?.[name] === 'function' ? Promise.resolve(api[name](...a)).catch(() => ({ ok: false })) : Promise.resolve({ ok: false, code: 'NOT_AVAILABLE' }); } catch { return Promise.resolve({ ok: false }); } };

  async function load() {
    if (!st.departmentId) return;
    const my = gen, dept = st.departmentId, seq = ++loadSeq;
    const snap = await call('featureSnapshot', OSS_FEATURE, dept);
    if (my !== gen || st.departmentId !== dept || seq !== loadSeq) return;
    const next = snap && typeof snap === 'object' ? snap : { ok: false };
    // 이미 읽은 판이 있으면 실패한 다시 읽기 두 번까지는 버리고 다음 차례에 다시 묻는다(Fable F7).
    // 세 번 이어지면 읽지 못했다는 화면으로 간다. 옛 판의 「조사 중」이 끝없이 서지 않는다(Fable FA3)
    if (next.ok === false && st.snap && st.snap.ok !== false && ++st.misses < 3) { changed(); return; }
    if (next.ok !== false) st.misses = 0;
    const before = st.snap?.read?.id ?? null;
    st.snap = next;
    // 새 결과가 오면 고른 카드와 펼친 걸림돌을 비운다. 맡긴 표시는 이번 결과 안에서만 둔다
    if ((st.snap.read?.id ?? null) !== before && before !== null) st.live = '';
    if ((st.snap.read?.id ?? null) !== before) { st.cur = null; st.risks = new Set(); st.planned = new Set(); st.dlg = null; st.tab = 'fit'; st.filtOpen = false; }
    if (st.about == null && st.snap.list?.about) st.about = { ...st.snap.list.about };
    changed();
  }
  async function act(action, args = {}, okText = '') {
    if (st.busy) { st.live = '앞의 일을 하는 중입니다.'; changed(); return null; }
    const my = gen, dept = st.departmentId;
    st.busy = action; st.live = ''; changed();
    let res;
    try { res = await call('featureAction', OSS_FEATURE, dept, action, args); } catch { res = { ok: false }; }
    if (my !== gen || st.departmentId !== dept) return null;
    st.busy = null;
    if (!res || res.ok === false) st.live = ossCodeSay(res?.code);
    else if (okText) st.live = okText;
    await load();
    // 다시 읽는 사이에 방을 닫거나 다른 부서로 옮겼으면 뒤따르는 동작(저장 뒤 조사 등)을 잇지 않는다
    if (my !== gen || st.departmentId !== dept) return null;
    return res;
  }
  function schedule(running) {
    if (timer) { clearTimer(timer); timer = null; }
    if (!running || !st.departmentId || hidden()) return;
    timer = setTimer(() => { timer = null; if (!hidden()) void load(); }, 1500);
  }
  /* 보이는 결과를 봤음으로 적는다. 같은 결과는 한 번만 보낸다. 동작 줄을 막지 않는다 */
  function markSeen(read) {
    if (!read?.id || !st.snap?.unseen || st.seenSent === read.id || hidden()) return;
    st.seenSent = read.id;
    const dept = st.departmentId;
    void call('featureAction', OSS_FEATURE, dept, 'seen', { id: read.id }).catch(() => {});
  }
  const fieldsAbout = fields => {
    const out = { ...(st.about || st.snap?.list?.about || { work: '', make: '', tools: '' }) };
    for (const k of ABOUT_KEYS) if (typeof fields?.['about-' + k] === 'string') out[k] = clip(fields['about-' + k], ABOUT_MAX);
    return out;
  };
  const aboutChanged = a => ABOUT_KEYS.some(k => (a[k] || '') !== (st.snap?.list?.about?.[k] || ''));
  const provider = () => st.provider || st.snap?.read?.providers?.[0] || 'claude';

  return {
    get departmentId() { return st.departmentId; },
    open(departmentId) { gen += 1; if (timer) clearTimer(timer); timer = null; st = { ...fresh(), departmentId }; void load(); changed(); },
    close() { gen += 1; if (timer) clearTimer(timer); timer = null; st = fresh(); },
    reset() { gen += 1; if (timer) clearTimer(timer); timer = null; st = fresh(); },
    /* 작업 화면이 보내는 동작. p.act는 'oss-'로 시작한다. 처리했으면 참 */
    async handle(p) {
      const a = String(p?.act || ''), arg = p?.arg == null ? '' : String(p.arg), fields = p?.fields && typeof p.fields === 'object' ? p.fields : {};
      const s = st.snap, fit = s?.read?.fit || [];
      // 화면 안에서만 바뀌는 동작은 앞의 안내를 지운다. 지난 말이 상관없는 자리에 남지 않는다(Fable FA1)
      if (LOCAL_ACTS.has(a) && st.live) st.live = '';
      switch (a) {
        case 'oss-pick': if (fit.some(c => c.id === arg)) { st.cur = arg; st.tab = 'fit'; changed(); } return true;
        case 'oss-next': case 'oss-prev': { const n = ossStep(fit, ossPick(fit, st.cur)?.id, a === 'oss-next' ? 1 : -1); if (n) { st.cur = n; changed(); } return true; }
        case 'oss-tab': st.tab = ['fit', 'hot', 'filt'].includes(arg) ? arg : 'fit'; changed(); return true;
        case 'oss-risks': { const r = new Set(st.risks); if (r.has(arg)) r.delete(arg); else r.add(arg); st.risks = r; changed(); return true; }
        case 'oss-filt': st.filtOpen = !st.filtOpen; changed(); return true;
        case 'oss-settings': st.about = fieldsAbout(fields); st.settings = !st.settings; changed(); return true;
        case 'oss-provider': st.about = fieldsAbout(fields); st.provider = arg === 'codex' ? 'codex' : 'claude'; changed(); return true;
        case 'oss-level': { const level = arg === '1' ? 1 : 2; st.about = fieldsAbout(fields); if (level !== (s?.list?.level || 2)) await act('level', { level }); else changed(); return true; }
        case 'oss-about-save': { const about = fieldsAbout(fields); st.about = about; await act('about-save', about, '우리 일을 저장했습니다.'); return true; }
        case 'oss-scan': {
          // 시작 화면은 보내기 안내를 늘 보인다. 그 화면에서 누른 「지금 조사」가 동의다(8절)
          const about = fieldsAbout(fields); st.about = about;
          if (!ABOUT_KEYS.some(k => String(about[k] || '').trim())) { st.live = ossCodeSay('ABOUT_EMPTY'); changed(); return true; }
          if (aboutChanged(about)) { const saved = await act('about-save', about); if (!saved || saved.ok === false) return true; }
          const noticeShown = !s?.list?.noticed && arg === 'notice';
          const res = await act('scan', { provider: provider(), ...(noticeShown ? { confirm: true } : {}) }, '조사를 맡겼습니다.');
          if (res?.code === 'NOTICE') st.settings = true;
          if (res && res.ok !== false) st.settings = false;
          changed();
          return true;
        }
        case 'oss-hide': case 'oss-unhide': await act(a === 'oss-hide' ? 'hide' : 'unhide', { repo: arg }, a === 'oss-hide' ? '관심 없음으로 접었습니다. 다음 조사부터 권하지 않습니다.' : '되돌렸습니다.'); return true;
        case 'oss-plan-open': { const c = fit.find(x => x.id === arg); if (c && c.plan === 'ok') { st.dlg = c.id; st.dlgWhere = clip(c.where || c.reason || '', WHERE_MAX); changed(); } return true; }
        case 'oss-plan-close': st.dlg = null; changed(); return true;
        case 'oss-plan-send': {
          const id = st.dlg, where = clip(typeof fields['plan-where'] === 'string' ? fields['plan-where'] : st.dlgWhere, WHERE_MAX).trim();
          if (!id) return true;
          if (!where) { st.live = '우리 일 어디에 쓸지 한 줄 적어 주세요.'; changed(); return true; }
          st.dlgWhere = where;
          const res = await act('plan', { provider: provider(), repo: id, where }, `${st.deptName || '이 부서'}에 계획을 맡겼습니다. 답은 사무실의 업무 카드에 옵니다.`);
          if (res && res.ok !== false) { st.planned = new Set([...st.planned, id]); st.dlg = null; changed(); }
          return true;
        }
        case 'oss-reset-ask': st.resetAsk = !st.resetAsk; changed(); return true;
        case 'oss-reset': { st.resetAsk = false; const res = await act('reset', { confirm: true }, '설정을 지우고 새로 시작합니다.'); if (res && res.ok !== false) { st.about = null; await load(); } return true; }
        default: return false;
      }
    },
    /* 장면. task는 이 부서의 가장 새 오픈소스 업무 */
    scene(task, { deptName = '' } = {}) {
      st.deptName = String(deptName || '');
      // 업무가 바뀌면(맡김 · 끝남 · 실패) 본체를 다시 읽는다. 조사가 폴링 사이에 끝나도 옛 판에 머물지 않는다
      const sig = task ? `${task.id ?? ''}:${task.status ?? ''}:${task.updatedAt ?? ''}` : '';
      if (st.departmentId && st.snap && sig !== st.taskSig) { const first = st.taskSig === null; st.taskSig = sig; if (!first) void load(); }
      else if (st.taskSig === null) st.taskSig = sig;
      const s = st.snap, stage = ossStage(s, task, { settings: st.settings });
      schedule(stage === 'run');
      const read = s?.read || null, list = s?.list || {};
      const hiddenSet = new Set(list.hidden || []);
      const level = list.level === 1 ? 1 : 2;
      const base = { kind: OSS_FEATURE, departmentId: st.departmentId, deptName, stage, busy: st.busy, live: st.live, provider: provider(), level, failLine: ossFailLine(s, task), notes: [ossFailLine(s, task), ossNoticeLine(s)].filter(Boolean) };
      if (stage === 'loading' || stage === 'error') return { ...base, say: stage === 'error' ? ['오픈소스 화면을 읽지 못했습니다.', '잠시 뒤 다시 열어 주세요.'] : ['읽는 중입니다.', ''] };
      if (stage === 'broken') return { ...base, say: ['설정 파일을 읽지 못했습니다.', '지우고 처음부터 하면 우리 일과 관심 없음을 다시 적어야 합니다.'], resetAsk: st.resetAsk };
      if (stage === 'start') {
        const about = st.about || list.about || { work: '', make: '', tools: '' };
        return { ...base, about, noticed: !!list.noticed, back: !!read,
          say: read ? ['우리 일과 단계를 고칩니다.', '고친 뒤 「지금 조사」를 누르면 그 기준으로 다시 고릅니다.'] : ['우리 일을 적으면 쓸 만한 오픈소스를 골라 드립니다.', '이번 주 GitHub와 허깅페이스에서 뜨는 것 가운데 맞는 것만 남깁니다.'] };
      }
      if (stage === 'run') {
        const p = s.progress;
        const head = p?.part === 4 ? `조사관이 README를 읽고 있습니다.` : p?.part === 5 ? '조사관이 쓰고 있습니다.' : '조사관이 후보를 살피고 있습니다.';
        return { ...base, say: [head, '끝나면 쓸 만한 것을 이 자리에 내려놓습니다.'], steps: ossSteps(p, level), queued: task?.status === 'queued' };
      }
      // result · none
      markSeen(read);
      const fit = (read.fit || []).map(c => ({ ...c, hiddenNow: hiddenSet.has(c.id), plannedNow: st.planned.has(c.id) }));
      const pick = ossPick(fit, st.cur);
      const hot = (read.hot || []).map((h, i) => ({ rank: i + 1, name: h.name || ossShortName(h.id), what: h.what || '', why: h.why || '', num: ossHotNumber(h), url: h.url || '' }));
      const filtered = (read.filtered || []).map(x => ({ name: ossShortName(x.id), reason: x.reason || '' }));
      const view = {
        ...base, say: ossSummary(read, hiddenSet, st.deptName), at: read.at, readLevel: read.level === 1 ? 1 : 2, tab: stage === 'none' ? 'hot' : st.tab,
        counts: { fit: fit.filter(c => !c.hiddenNow).length, hot: hot.length, filt: filtered.length },
        items: fit.map((c, i) => ({ id: c.id, rank: i + 1, name: c.name, where: c.where || c.reason || '', status: ossStatus(c, { hidden: c.hiddenNow, planned: c.plannedNow }), current: !!pick && pick.id === c.id, gone: c.hiddenNow })),
        hot, filtered, filteredLine: read.filteredLine || '', filtOpen: st.filtOpen,
        notes: [...base.notes, ossCollectLine(read)].filter(Boolean),
        hiddenItems: fit.filter(c => c.hiddenNow).map(c => ({ id: c.id, name: c.name })),
      };
      if (pick) {
        view.card = { id: pick.id, source: OSS_SOURCE[pick.source] || '', name: pick.name, url: pick.url, where: pick.where || pick.reason || '', how: pick.how || '', gain: pick.gain || '',
          risks: Array.isArray(pick.risks) ? pick.risks : [], risksOpen: st.risks.has(pick.id), quote: pick.quote || '', numbers: ossNumbers(pick), tags: ossTags(pick),
          plan: pick.plan, planWhy: pick.planWhy || '', hidden: pick.hiddenNow, planned: pick.plannedNow };
      }
      if (st.dlg) { const c = fit.find(x => x.id === st.dlg); if (c) view.dialog = { id: c.id, name: c.name, where: st.dlgWhere }; }
      return view;
    },
    flush() {},
    busy: () => st.busy,
  };
}
