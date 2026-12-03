/* 마케팅부 「경쟁사 조사관」 작업 화면의 상태와 동작(검정 방 정본, 화면 연결 12-03).
   api: window.synkDesktop.office(featureSnapshot, featureAction). 동작 이름과 값은 preload의 officeCompetitorArgs와 같다.
   한 번에 한 동작만 보낸다. 방을 닫거나 계정이 바뀌면 늦게 온 답을 버린다(오픈소스 방과 같은 틀). DOM이 없다 */
import { COMPETITORS_FEATURE, cmpChangeItems, cmpCodeSay, cmpHeadline, cmpShopItems, competitorsStage, places } from './office-competitors-model.mjs';
import { safeCall } from './office-feature-kit.mjs';

const DAYS = ['일', '월', '화', '수', '목', '금', '토'];
const uuid = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : '00000000-0000-4000-8000-' + String(Date.now()).padStart(12, '0').slice(-12));
const OWNER = /^[a-z0-9_-]{1,64}$/i;

export function createCompetitorsRoom({ api = null, changed = () => {}, hidden = () => false, makeId = uuid, setTimer = globalThis.setTimeout, clearTimer = globalThis.clearTimeout } = {}) {
  const fresh = () => ({ departmentId: null, snap: null, busy: null, live: '', tab: 'changed', cur: null, settings: false, cycle: null, dayWant: null,
    plan: null, draft: null, seenSent: null, fieldSeq: 0, focusCurrent: false, misses: 0 });
  // gen: 방을 열고 닫을 때마다 오른다. reqSeq: 보낸 동작마다 오른다. 늦게 온 답은 지금 세대 · 지금 요청일 때만 화면을 바꾼다(B2-P1-5)
  // draftSeq: 대응 초안을 열거나 다른 항목으로 옮길 때마다 오른다. 늦게 온 앞 항목의 초안 답이 지금 항목의 초안을 덮거나 닫지 않는다(R2B2-P1-3)
  let st = fresh(), gen = 0, timer = null, loadSeq = 0, reqSeq = 0, draftSeq = 0;
  const call = (name, ...a) => safeCall(api, name, ...a);

  async function load() {
    if (!st.departmentId) return;
    const my = gen, dept = st.departmentId, seq = ++loadSeq;
    const snap = await call('featureSnapshot', COMPETITORS_FEATURE, dept);
    if (my !== gen || st.departmentId !== dept || seq !== loadSeq) return;
    const next = snap && typeof snap === 'object' ? snap : { ok: false };
    // 이미 읽은 판이 있으면 실패한 다시 읽기 두 번까지는 버린다(오픈소스 방과 같다)
    if (next.ok === false && st.snap && st.snap.ok !== false && ++st.misses < 3) { changed(); return; }
    if (next.ok !== false) st.misses = 0;
    const before = st.snap?.reads?.[0] ?? null, beforeAt = st.snap?.read?.readAt ?? null;
    st.snap = next;
    // 새 읽기 결과가 오면 고른 줄과 앞 읽기의 대응 초안을 비운다(B2-P1-6)
    if ((next.reads?.[0] ?? null) !== before || (next.read?.readAt ?? null) !== beforeAt) { st.cur = null; st.draft = null; }
    changed();
  }
  async function act(action, args = {}, okText = '') {
    if (st.busy) { st.live = '앞의 일을 하는 중입니다.'; changed(); return null; }
    const my = gen, dept = st.departmentId, seq = ++reqSeq;
    st.busy = action; st.live = ''; changed();
    const res = await call('featureAction', COMPETITORS_FEATURE, dept, action, args);
    if (my !== gen || st.departmentId !== dept || seq !== reqSeq) return null;
    st.busy = null;
    if (!res || res.ok === false) st.live = cmpCodeSay(res?.code);
    else if (okText) st.live = typeof okText === 'function' ? okText(res) : okText;
    await load();
    if (my !== gen || st.departmentId !== dept || seq !== reqSeq) return null;
    return res || { ok: false };
  }
  /* 지금 세대의 성공 답인가. 앞 방의 취소 · 빈 답은 새 방을 바꾸지 못한다 */
  const okNow = (res, my) => my === gen && !!res && res.ok === true;
  function schedule(running) {
    if (timer) { clearTimer(timer); timer = null; }
    if (!running || !st.departmentId || hidden()) return;
    timer = setTimer(() => { timer = null; if (!hidden()) void load(); }, 1500);
  }
  /* 보이는 결과를 봤음으로 적는다. 같은 결과는 한 번만 보낸다. 손님이 「바뀐 것」 탭을 보고 있을 때만 보낸다(R2B2-P1-4) */
  function markSeen(ref) {
    if (!ref || !st.departmentId || st.tab !== 'changed' || st.seenSent === ref || hidden() || !st.snap?.state?.unseen?.length) return;
    st.seenSent = ref;
    void call('featureAction', COMPETITORS_FEATURE, st.departmentId, 'seen', {});
  }
  async function planDraft(my) {
    const res = await act('plan-draft', {});
    if (!okNow(res, my)) return;
    st.plan = { rows: Array.isArray(res.rows) ? res.rows : [], adds: Array.isArray(res.adds) ? res.adds : [], draftToken: typeof res.draftToken === 'string' ? res.draftToken : null };
    if (!st.plan.adds.length) st.live = '사업계획서에서 새로 넣을 경쟁사 주소를 찾지 못했습니다.';
    changed();
  }
  const items = () => (st.tab === 'all' ? cmpShopItems(st.snap) : cmpChangeItems(st.snap));
  const pickOf = list => list.find(i => i.key === st.cur) || list[0] || null;
  const weekly = () => ({ on: false, day: 1, hour: 9, ...(st.snap?.list?.weekly || {}) });

  return {
    get departmentId() { return st.departmentId; },
    open(departmentId) { gen += 1; if (timer) clearTimer(timer); timer = null; st = { ...fresh(), departmentId }; void load(); changed(); },
    close() { gen += 1; if (timer) clearTimer(timer); timer = null; st = fresh(); },
    reset() { gen += 1; if (timer) clearTimer(timer); timer = null; st = fresh(); },
    reload: () => load(),
    /* 화면이 보내는 동작. p.act는 'cmp-'로 시작한다. 처리했으면 참 */
    async handle(p) {
      const a = String(p?.act || ''), arg = p?.arg == null ? '' : String(p.arg), f = p?.fields && typeof p.fields === 'object' ? p.fields : {};
      if (!st.departmentId) return false;
      const my = gen;
      switch (a) {
        case 'cmp-tab': st.tab = arg === 'all' ? 'all' : 'changed'; st.cur = null; st.draft = null; draftSeq += 1; st.live = ''; changed(); return true;
        case 'cmp-pick': if (items().some(i => i.key === arg)) { st.cur = arg; st.draft = null; draftSeq += 1; changed(); } return true;
        case 'cmp-next': case 'cmp-prev': {
          const list = items(), i = list.indexOf(pickOf(list)), n = list[Math.max(0, Math.min(list.length - 1, i + (a === 'cmp-next' ? 1 : -1)))];
          if (n && n.key !== st.cur) { st.cur = n.key; st.draft = null; draftSeq += 1; st.focusCurrent = true; changed(); }
          return true;
        }
        case 'cmp-settings': st.settings = !st.settings; st.plan = null; st.live = ''; changed(); return true;
        case 'cmp-read': {
          const res = await act('read', { requestId: makeId() }, '경쟁 가게를 다시 읽도록 맡겼습니다.');
          if (okNow(res, my)) { st.settings = false; changed(); }
          return true;
        }
        // 사업계획서에서 경쟁사 주소를 미리 보고(plan-draft), 손님이 확인하면 넣는다(plan-fill)
        case 'cmp-plan-draft': {
          await planDraft(my);
          return true;
        }
        case 'cmp-plan-cancel': st.plan = null; changed(); return true;
        case 'cmp-plan-fill': {
          if (!st.plan?.adds?.length) return true;
          // 화면이 보여 준 초안의 지문을 함께 보낸다. 그사이 초안이 바뀌었으면 본체가 DRAFT_STALE로 막고, 새 초안을 다시 불러온다(P1-3)
          if (typeof st.plan.draftToken !== 'string') { await planDraft(my); return true; }
          const res = await act('plan-fill', { confirm: true, draftToken: st.plan.draftToken }, r => (r.added ? places(r.added) + '을 목록에 넣었습니다.' : '새로 넣을 주소가 없었습니다.'));
          if (my !== gen) return true;
          if (okNow(res, my)) { st.plan = null; changed(); return true; }
          if (res?.code === 'DRAFT_STALE') { st.plan = null; await planDraft(my); if (my === gen) { st.live = cmpCodeSay('DRAFT_STALE'); changed(); } }
          return true;
        }
        case 'cmp-add': {
          const url = String(f['cmp-url'] || '').trim(), name = String(f['cmp-name'] || '').trim(), who = String(f['cmp-owner'] || 'new');
          if (!/^https?:\/\/\S+$/i.test(url)) { st.live = '주소는 http:// 또는 https://로 시작하게 적어 주세요.'; changed(); return true; }
          const args = { url };
          if (who === 'own') args.owner = 'own';
          else if (who !== 'new' && OWNER.test(who)) args.owner = who;
          if (!args.owner && name) args.name = name.slice(0, 80);
          const res = await act('page-add', args, '주소를 넣었습니다. 다음 읽기부터 봅니다.');
          if (okNow(res, my)) { st.fieldSeq += 1; changed(); }
          return true;
        }
        case 'cmp-page-remove': {
          const [owner, page] = arg.split('|');
          if (OWNER.test(owner || '') && OWNER.test(page || '')) await act('page-remove', { owner, page }, '주소를 뺐습니다.');
          return true;
        }
        case 'cmp-owner-remove': if (OWNER.test(arg) && arg !== 'own') await act('owner-remove', { owner: arg }, '가게를 뺐습니다.'); return true;
        // 자동 확인 주기: 매주(지금 요일 · 시각) 또는 직접 지정(요일 · 시각을 고른다). 「3일마다」는 아직 본체가 받지 않아 막아 둔다
        case 'cmp-cycle': st.cycle = arg === 'custom' ? 'custom' : 'weekly'; changed(); return true;
        case 'cmp-day': { const d = Number(arg); if (Number.isInteger(d) && d >= 0 && d <= 6) { st.dayWant = d; changed(); } return true; }
        case 'cmp-weekly-on': case 'cmp-weekly-off': {
          const w = weekly(), on = a === 'cmp-weekly-on';
          await act('weekly', { on, day: w.day, hour: w.hour }, on ? '자동 확인을 켰습니다.' : '자동 확인을 껐습니다.');
          return true;
        }
        case 'cmp-weekly-save': {
          const w = weekly(), day = st.dayWant ?? w.day, hour = Number(f['cmp-hour']);
          if (!Number.isInteger(hour) || hour < 0 || hour > 23) { st.live = '시각을 0에서 23 사이로 골라 주세요.'; changed(); return true; }
          // 요일 · 시각만 저장한다. 자동 확인이 꺼져 있으면 꺼진 채로 둔다(R2B2-P1-5)
          const on = w.on === true, when = `매주 ${DAYS[day]}요일 ${String(hour).padStart(2, '0')}:00`;
          const res = await act('weekly', { on, day, hour }, on ? `${when}에 읽습니다.` : `${when}으로 저장했습니다. 자동 확인은 꺼져 있습니다.`);
          if (okNow(res, my)) { st.dayWant = null; st.cycle = null; changed(); }
          return true;
        }
        // 「마케팅부에 대응 맡기기」: 본체가 만든 대응 초안을 받아 고칠 수 있게 펼치고, 최종 확인 단추로 맡긴다
        case 'cmp-respond': {
          const it = cmpChangeItems(st.snap).find(i => i.key === arg), ref = st.snap?.reads?.[0];
          if (!it || !ref) return true;
          const dseq = ++draftSeq;
          const res = await act('response-draft', { ref, index: it.index });
          // 그사이 다른 항목으로 옮겼거나 다른 초안을 열었으면 이 답은 버린다(R2B2-P1-3)
          if (dseq !== draftSeq) return true;
          // 답이 오는 사이 새 읽기가 와 그 항목이 사라졌으면 초안을 펼치지 않는다
          if (okNow(res, my) && typeof res.text === 'string' && cmpChangeItems(st.snap).some(i => i.key === it.key)) { st.draft = { key: it.key, text: res.text.slice(0, 2000) }; st.fieldSeq += 1; changed(); }
          return true;
        }
        case 'cmp-respond-close': st.draft = null; draftSeq += 1; changed(); return true;
        case 'cmp-respond-send': {
          if (!st.draft) return true;
          const text = String(f['cmp-draft'] ?? st.draft.text).trim().slice(0, 2000);
          if (!text) { st.live = '맡길 글을 적어 주세요.'; changed(); return true; }
          st.draft.text = text;
          const held = st.draft;
          const res = await act('response-submit', { text, confirm: true }, `${st.snap?.departmentName || '마케팅부'}에 대응을 맡겼습니다. 답은 사무실의 업무 카드에 옵니다.`);
          // 그사이 다른 항목의 초안을 열었으면 그 초안은 닫지 않는다
          if (okNow(res, my) && st.draft === held) { st.draft = null; changed(); }
          return true;
        }
        default: return false;
      }
    },
    /* 장면. task는 이 부서의 가장 새 경쟁사 업무 */
    scene(task, { deptName = '' } = {}) {
      const s = st.snap;
      const base = { kind: COMPETITORS_FEATURE, departmentId: st.departmentId, deptName, busy: st.busy, live: st.live, fieldSeq: st.fieldSeq };
      const focusCurrent = st.focusCurrent; st.focusCurrent = false;
      if (!s) { schedule(false); return { ...base, stage: 'loading', say: ['읽는 중입니다.', ''] }; }
      if (s.ok === false) { schedule(false); return { ...base, stage: 'error', say: ['경쟁사 화면을 읽지 못했습니다.', '잠시 뒤 다시 열어 주세요.'] }; }
      const view = { ...s, task: task && ['queued', 'running'].includes(task.status) ? task : s.task };
      const stage = competitorsStage(view);
      schedule(stage === 'reading' || stage === 'queued');
      const ref = Array.isArray(s.reads) ? s.reads[0] || null : null;
      // 바뀐 것을 화면에 보이면 봤음을 보낸다. 한도로 멈춘 읽기도 이미 모은 바뀐 것을 보이므로 같다(B2-P2-5)
      if (stage !== 'broken' && !st.settings && s.read?.changes?.length && ['changed', 'providerStopped', 'extraUsage', 'deferred'].includes(stage)) markSeen(ref);
      const w = { on: false, day: 1, hour: 9, ...(s.list?.weekly || {}) };
      const changes = cmpChangeItems(view), shops = cmpShopItems(view);
      const rivals = Array.isArray(s.list?.rivals) ? s.list.rivals : [];
      const list = st.tab === 'all' ? shops : changes, pick = list.find(i => i.key === st.cur) || list[0] || null;
      const settingsOpen = st.settings || stage === 'start';
      // 목록이 깨졌어도 「가게와 주기 설정」을 누르면 설정이 먼저 열린다(B2-P1-4)
      const brokenSay = ['목록 파일을 읽지 못했습니다.', '가게와 주기 설정에서 주소를 다시 넣으면 처음부터 읽습니다.'];
      if (stage === 'broken' && !settingsOpen) return { ...base, stage: 'broken', say: brokenSay, settingsOpen: false };
      const out = { ...base, stage, say: stage === 'broken' ? brokenSay : cmpHeadline({ ...view, departmentName: deptName || s.departmentName }), tab: st.tab,
        counts: { changed: changes.length, all: shops.length }, running: stage === 'reading' || stage === 'queued',
        focusCurrent, settingsOpen, canRead: rivals.some(r => r.pages?.length),
        items: list.map(i => ({ key: i.key, current: !!pick && pick.key === i.key, ...(st.tab === 'all'
          ? { name: i.name, line: i.pages.length ? i.pages.map(p => p.label + ' ' + p.status).join(', ') : '페이지 없음', own: i.own }
          : { name: i.shop, line: i.short, kind: i.kind }) })) };
      if (pick && !settingsOpen) out.detail = st.tab === 'all' ? { shop: pick } : { change: pick, draft: st.draft && st.draft.key === pick.key ? { text: st.draft.text } : null };
      if (settingsOpen) {
        const cycle = st.cycle || 'weekly';
        out.settings = { first: stage === 'start', plan: st.plan, cycle, weekly: { on: !!w.on, day: st.dayWant ?? w.day, hour: w.hour },
          when: `매주 ${DAYS[w.day] || '월'}요일 ${String(w.hour).padStart(2, '0')}:00`, days: DAYS,
          owners: [['새 경쟁 가게', 'new'], ['우리 가게', 'own'], ...rivals.map(r => [r.name, r.id])],
          shops: shops.map(x => ({ owner: x.owner, own: x.own, name: x.name, pages: x.pages.map(p => ({ id: p.id, label: p.label, url: p.url })) })) };
      }
      return out;
    },
    busy: () => st.busy,
  };
}
