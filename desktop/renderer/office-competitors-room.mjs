/* 마케팅부 「경쟁사 조사관」 작업 화면의 상태와 동작(검정 방 정본, 화면 연결 12-03).
   api: window.synkDesktop.office(featureSnapshot, featureAction). 동작 이름과 값은 preload의 officeCompetitorArgs와 같다.
   한 번에 한 동작만 보낸다. 방을 닫거나 계정이 바뀌면 늦게 온 답을 버린다(오픈소스 방과 같은 틀). DOM이 없다 */
import { COMPETITORS_FEATURE, cmpChangeItems, cmpCodeSay, cmpCycleOf, cmpHeadline, cmpLevels, cmpSchedule, cmpShopItems, cmpWhen, competitorsStage, particle, places } from './office-competitors-model.mjs';
import { safeCall } from './office-feature-kit.mjs';
import { LINK_WAIT_SAY } from './source-link-model.mjs';

const DAYS = ['일', '월', '화', '수', '목', '금', '토'];
const uuid = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : '00000000-0000-4000-8000-' + String(Date.now()).padStart(12, '0').slice(-12));
const REFUSED = ['NOT_ALLOWED', 'AUTH_CHANGED', 'SIGN_IN_REQUIRED', 'FORBIDDEN'];
const OWNER = /^[a-z0-9_-]{1,64}$/i;

export function createCompetitorsRoom({ api = null, changed = () => {}, hidden = () => false, makeId = uuid, setTimer = globalThis.setTimeout, clearTimer = globalThis.clearTimeout } = {}) {
  const fresh = () => ({ departmentId: null, snap: null, busy: null, live: '', tab: 'changed', cur: null, settings: false, cycle: null, dayWant: null, daysWant: null, hourWant: null, levelWant: null,
    plan: null, draft: null, seenSent: null, fieldSeq: 0, focusCurrent: false, misses: 0, stale: false, savedSchedule: null, near: null, opening: '' });
  // gen: 방을 열고 닫을 때마다 오른다. reqSeq: 보낸 동작마다 오른다. 늦게 온 답은 지금 세대 · 지금 요청일 때만 화면을 바꾼다(B2-P1-5)
  // draftSeq: 대응 초안을 열거나 다른 항목으로 옮길 때마다 오른다. 늦게 온 앞 항목의 초안 답이 지금 항목의 초안을 덮거나 닫지 않는다(R2B2-P1-3)
  let st = fresh(), gen = 0, timer = null, loadSeq = 0, reqSeq = 0, draftSeq = 0;
  const call = (name, ...a) => safeCall(api, name, ...a);

  const refused = res => !!res && res.ok === false && REFUSED.includes(res.code);
  /* 로그인이나 권한이 거절됐다. 앞 계정의 결과와 대응 초안을 곧바로 비우고, 세대를 올려 먼저 떠난 요청의 뒷일을 모두 버린다 */
  function refuse(code) { gen += 1; loadSeq += 1; reqSeq += 1; draftSeq += 1; if (timer) clearTimer(timer); timer = null; st = { ...fresh(), departmentId: st.departmentId, snap: { ok: false, code }, fieldSeq: st.fieldSeq + 1 }; changed(); }
  /* 저장은 됐는데 새 판을 읽지 못했으면, 방금 저장한 주기를 옛 판에 얹어 본다. 옛 시각을 다시 보내지 않는다 */
  function latest(snap = st.snap) {
    const v = st.savedSchedule;
    if (!v || !snap || snap.ok === false) return snap;
    return { ...snap, schedule: { ...snap.schedule, ...v }, list: { ...snap.list, weekly: { ...snap.list?.weekly, on: v.on, hour: v.hour, ...(v.day === undefined ? {} : { day: v.day }) } } };
  }

  async function load() {
    if (!st.departmentId) return;
    const my = gen, dept = st.departmentId, seq = ++loadSeq;
    const snap = await call('featureSnapshot', COMPETITORS_FEATURE, dept);
    if (my !== gen || st.departmentId !== dept) return;
    const next = snap && typeof snap === 'object' ? snap : { ok: false };
    // 거절은 조회 차례와 유예보다 먼저 본다
    if (refused(next)) { refuse(next.code); return; }
    if (seq !== loadSeq) return;
    // 이미 읽은 판이 있으면 실패한 다시 읽기 두 번까지는 버린다(오픈소스 방과 같다)
    if (next.ok === false && st.snap && st.snap.ok !== false && ++st.misses < 3) { changed(); return; }
    if (next.ok !== false) { st.misses = 0; st.stale = false; st.savedSchedule = null; }
    const before = st.snap?.reads?.[0] ?? null, beforeAt = st.snap?.read?.readAt ?? null;
    st.snap = next;
    if (st.levelWant != null && next.level === st.levelWant) st.levelWant = null;
    // 새 읽기 결과가 오면 고른 줄과 앞 읽기의 대응 초안을 비운다(B2-P1-6)
    if ((next.reads?.[0] ?? null) !== before || (next.read?.readAt ?? null) !== beforeAt) { st.cur = null; st.draft = null; }
    changed();
  }
  /* near: 결과를 그 줄 바로 아래에 보일 단추(동작|번호). 원문 열기(open)는 기록을 바꾸지 않아 장면의 busy에 싣지 않는다.
     화면이 다시 지어지지 않아 누른 단추의 초점과 보던 자리가 그대로다. 같은 열기를 거듭 누르면 앞의 답을 기다린다 */
  async function act(action, args = {}, okText = '', near = '') {
    if (st.busy) {
      // 원문을 여는 중에 같은 원문을 거듭 누르면 앞의 답을 기다린다. 다른 원문은 보내지 않고 그 줄에 기다려 달라는 글을 둔다(Fable 다시 검수 FA1)
      if (st.busy === 'open' && action === 'open') { if (near && near !== st.opening) { st.live = LINK_WAIT_SAY; st.near = { at: near, text: st.live }; changed(); } return null; }
      st.live = '앞의 일을 하는 중입니다.'; changed(); return null;
    }
    const my = gen, dept = st.departmentId, seq = ++reqSeq;
    st.busy = action; st.opening = action === 'open' ? near : ''; st.live = ''; changed();
    const res = await call('featureAction', COMPETITORS_FEATURE, dept, action, args);
    if (my !== gen || st.departmentId !== dept) return null;
    if (refused(res)) { refuse(res.code); return res; }
    if (seq !== reqSeq) return null;
    if (res?.ok === true && ['schedule', 'weekly'].includes(action)) {
      st.stale = true;
      st.savedSchedule = { on: args.on, intervalDays: action === 'weekly' ? 7 : args.intervalDays, hour: args.hour, ...(args.day === undefined ? {} : { day: args.day }) };
    }
    st.busy = null; st.opening = '';
    if (!res || res.ok === false) st.live = cmpCodeSay(res?.code);
    else if (okText) st.live = typeof okText === 'function' ? okText(res) : okText;
    st.near = near && st.live ? { at: near, text: st.live } : null;
    await load();
    if (my !== gen || st.departmentId !== dept || seq !== reqSeq) return null;
    return res || { ok: false };
  }
  /* 지금 세대의 성공 답인가. 앞 방의 취소 · 빈 답은 새 방을 바꾸지 못한다 */
  const okNow = (res, my) => my === gen && !!res && res.ok === true;
  function schedule(running) {
    if (timer) { clearTimer(timer); timer = null; }
    if (!(running || st.stale) || !st.departmentId || hidden()) return;
    timer = setTimer(() => { timer = null; if (!hidden()) void load(); }, 1500);
  }
  /* 보이는 결과를 봤음으로 적는다. 같은 결과는 한 번만 보낸다. 손님이 「바뀐 것」 탭을 보고 있을 때만 보낸다(R2B2-P1-4) */
  async function markSeen(ref) {
    if (!ref || !st.departmentId || st.tab !== 'changed' || st.seenSent === ref || hidden() || !st.snap?.state?.unseen?.length) return;
    st.seenSent = ref;
    const my = gen;
    const res = await call('featureAction', COMPETITORS_FEATURE, st.departmentId, 'seen', {});
    if (my !== gen) return;
    if (refused(res)) { refuse(res.code); return; }
    // 적지 못했으면 다음에 다시 보낸다
    if ((!res || res.ok === false) && st.seenSent === ref) st.seenSent = null;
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
  /* 화면에서 고른 주기(아직 저장하지 않은 것 포함). 직접 입력의 날 수가 1~30이 아니면 intervalDays가 null */
  function wanted(f = {}) {
    const s = cmpSchedule(latest()), cycle = st.cycle || cmpCycleOf(s.intervalDays);
    const typed = typeof f['cmp-days'] === 'string' ? f['cmp-days'].trim() : st.daysWant ?? String(s.intervalDays);
    const n = /^\d{1,3}$/.test(typed) ? Number(typed) : 0;
    const h = typeof f['cmp-hour'] === 'string' && f['cmp-hour'] !== '' ? Number(f['cmp-hour']) : st.hourWant ?? s.hour;
    return { on: s.on, cycle, day: st.dayWant ?? s.day, hour: h,
      intervalDays: cycle === 'three' ? 3 : cycle === 'daily' ? 1 : cycle === 'weekly' ? 7 : n >= 1 && n <= 30 ? n : null };
  }
  /* 끄기: 적다 만 주기를 보지 않고, 저장해 둔 주기 그대로 바로 끈다. 고르던 값은 화면에 남긴다 */
  async function turnOff() {
    const s = cmpSchedule(latest());
    await act('schedule', { on: false, intervalDays: s.intervalDays, hour: s.hour, ...(s.intervalDays === 7 ? { day: s.day } : {}) }, '자동 확인을 껐습니다.');
  }
  async function saveSchedule(on, f, my) {
    const w = wanted(f), sent = { cycle: st.cycle, dayWant: st.dayWant, daysWant: st.daysWant, hourWant: st.hourWant };
    if (w.intervalDays == null) { st.live = '며칠마다 읽을지 1에서 30 사이의 숫자로 적어 주세요.'; changed(); return; }
    if (!Number.isInteger(w.hour) || w.hour < 0 || w.hour > 23) { st.live = '시각을 0에서 23 사이로 골라 주세요.'; changed(); return; }
    const when = cmpWhen(w);
    const res = await act('schedule', { on, intervalDays: w.intervalDays, hour: w.hour, ...(w.intervalDays === 7 ? { day: w.day } : {}) },
      on ? `${when}에 읽습니다.` : `${when}으로 저장했습니다. 자동 확인은 꺼져 있습니다.`);
    // 답을 기다리는 동안 새로 고른 값은 지우지 않는다
    if (okNow(res, my)) { for (const k of Object.keys(sent)) if (st[k] === sent[k]) st[k] = null; changed(); }
  }
  const weekly = () => ({ on: false, day: 1, hour: 9, ...(latest()?.list?.weekly || {}) });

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
        // 조사 깊이: 한 번 누르면 바로 바뀐다. 답이 오기 전에도 고른 단계가 먼저 보이고, 실패하면 되돌린다
        case 'cmp-level': {
          const level = Number(arg);
          if (![1, 2, 3].includes(level) || level === (st.levelWant ?? st.snap?.level ?? 2) || st.busy) return true;
          st.levelWant = level; changed();
          const res = await act('level', { level }, `${particle(cmpLevels(st.snap)[level - 1].label, '으로', '로')} 바꿨습니다.`);
          if (my === gen && (!res || res.ok === false)) { st.levelWant = null; changed(); }
          return true;
        }
        // 자동 확인 주기: 3일마다 · 매일 · 매주(요일) · 직접 입력(1~30일)
        case 'cmp-cycle':
          if (typeof f['cmp-days'] === 'string') st.daysWant = f['cmp-days'];
          if (typeof f['cmp-hour'] === 'string' && f['cmp-hour'] !== '') st.hourWant = Number(f['cmp-hour']);
          if (['three', 'daily', 'weekly', 'custom'].includes(arg)) { st.cycle = arg; st.live = ''; }
          changed(); return true;
        // 누른 값 그대로 켜거나 끈다. 이미 그 상태면 보내지 않는다
        case 'cmp-schedule-set':
          if (!['on', 'off'].includes(arg) || (arg === 'on') === cmpSchedule(latest()).on) return true;
          if (arg === 'on') await saveSchedule(true, f, my); else await turnOff();
          return true;
        case 'cmp-schedule-on': await saveSchedule(true, f, my); return true;
        case 'cmp-schedule-off': await turnOff(); return true;
        case 'cmp-schedule-save': await saveSchedule(cmpSchedule(latest()).on, f, my); return true;
        case 'cmp-day': {
          if (typeof f['cmp-hour'] === 'string' && f['cmp-hour'] !== '') st.hourWant = Number(f['cmp-hour']);
          const d = Number(arg); if (Number.isInteger(d) && d >= 0 && d <= 6) { st.dayWant = d; changed(); } return true; }
        case 'cmp-weekly-on': case 'cmp-weekly-off': {
          const w = weekly(), on = a === 'cmp-weekly-on';
          await act('weekly', { on, day: w.day, hour: w.hour }, on ? '자동 확인을 켰습니다.' : '자동 확인을 껐습니다.');
          return true;
        }
        case 'cmp-weekly-save': {
          const w = weekly(), sentDay = st.dayWant, sentCycle = st.cycle, day = st.dayWant ?? w.day, hour = Number(f['cmp-hour']);
          if (!Number.isInteger(hour) || hour < 0 || hour > 23) { st.live = '시각을 0에서 23 사이로 골라 주세요.'; changed(); return true; }
          // 요일 · 시각만 저장한다. 자동 확인이 꺼져 있으면 꺼진 채로 둔다(R2B2-P1-5)
          const on = w.on === true, when = `매주 ${DAYS[day]}요일 ${String(hour).padStart(2, '0')}:00`;
          const res = await act('weekly', { on, day, hour }, on ? `${when}에 읽습니다.` : `${when}으로 저장했습니다. 자동 확인은 꺼져 있습니다.`);
          if (okNow(res, my)) { if (st.dayWant === sentDay) st.dayWant = null; if (st.cycle === sentCycle) st.cycle = null; changed(); }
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
        // 원문 열기: 읽기 번호와 바뀐 것의 차례, 또는 가게와 페이지 번호만 보낸다. 주소는 본체가 목록과 읽기 기록에서 다시 찾아
        // 등록한 가게 페이지의 사이트일 때만 기본 브라우저로 연다(notice-link.cjs)
        case 'cmp-open': {
          const it = cmpChangeItems(st.snap).find(i => i.key === arg), ref = st.snap?.reads?.[0];
          if (it?.canOpen && ref) await act('open', { ref, index: it.index }, '원문을 브라우저에서 열었습니다.', 'cmp-open|' + arg);
          return true;
        }
        case 'cmp-open-page': {
          const [owner, page] = arg.split('|');
          if (OWNER.test(owner || '') && OWNER.test(page || '')) await act('open', { owner, page }, '원문을 브라우저에서 열었습니다.', 'cmp-open-page|' + arg);
          return true;
        }
        case 'cmp-respond-close': st.draft = null; draftSeq += 1; changed(); return true;
        case 'cmp-respond-send': {
          if (!st.draft) return true;
          const text = String(f['cmp-draft'] ?? st.draft.text).trim().slice(0, 2000);
          if (!text) { st.live = '맡길 글을 적어 주세요.'; changed(); return true; }
          st.draft.text = text;
          const held = st.draft;
          const res = await act('response-submit', { text, confirm: true }, `${st.snap?.departmentName || '마케팅부'}에 대응을 맡겼습니다. 답은 AI 직원의 업무 카드에 옵니다.`);
          // 그사이 다른 항목의 초안을 열었으면 그 초안은 닫지 않는다
          if (okNow(res, my) && st.draft === held) { st.draft = null; changed(); }
          return true;
        }
        default: return false;
      }
    },
    /* 장면. task는 이 부서의 가장 새 경쟁사 업무 */
    scene(task, { deptName = '' } = {}) {
      const s = latest();
      const base = { kind: COMPETITORS_FEATURE, departmentId: st.departmentId, deptName, busy: st.busy === 'open' ? null : st.busy, live: st.live, liveAt: st.live && st.near?.text === st.live ? st.near.at : '', fieldSeq: st.fieldSeq };
      const focusCurrent = st.focusCurrent; st.focusCurrent = false;
      if (!s) { schedule(false); return { ...base, stage: 'loading', say: ['읽는 중입니다.', ''] }; }
      if (s.ok === false) { schedule(false); return { ...base, stage: 'error', say: ['경쟁사 화면을 읽지 못했습니다.', '잠시 뒤 다시 열어 주세요.'] }; }
      const view = { ...s, task: task && ['queued', 'running'].includes(task.status) ? task : s.task };
      const stage = competitorsStage(view);
      schedule(stage === 'reading' || stage === 'queued');
      const ref = Array.isArray(s.reads) ? s.reads[0] || null : null;
      // 바뀐 것을 화면에 보이면 봤음을 보낸다. 한도로 멈춘 읽기도 이미 모은 바뀐 것을 보이므로 같다(B2-P2-5)
      if (stage !== 'broken' && !st.settings && s.read?.changes?.length && ['changed', 'providerStopped', 'extraUsage', 'deferred'].includes(stage)) void markSeen(ref);
      const level = st.levelWant ?? (s.level || 2), levels = cmpLevels(s);
      const changes = cmpChangeItems(view), shops = cmpShopItems(view);
      const rivals = Array.isArray(s.list?.rivals) ? s.list.rivals : [];
      const list = st.tab === 'all' ? shops : changes, pick = list.find(i => i.key === st.cur) || list[0] || null;
      const settingsOpen = st.settings || stage === 'start';
      // 목록이 깨졌어도 「가게와 주기 설정」을 누르면 설정이 먼저 열린다(B2-P1-4)
      const brokenSay = ['목록 파일을 읽지 못했습니다.', '가게와 주기 설정에서 주소를 다시 넣으면 처음부터 읽습니다.'];
      if (stage === 'broken' && !settingsOpen) return { ...base, stage: 'broken', say: brokenSay, settingsOpen: false };
      const out = { ...base, stage, say: stage === 'broken' ? brokenSay : cmpHeadline({ ...view, departmentName: deptName || s.departmentName }), tab: st.tab,
        counts: { changed: changes.length, all: shops.length }, running: stage === 'reading' || stage === 'queued',
        level, levels: levels.map(l => ({ level: l.level, label: l.label })), levelDesc: (levels.find(l => l.level === level) || levels[1]).desc,
        focusCurrent, settingsOpen, canRead: rivals.some(r => r.pages?.length),
        items: list.map(i => ({ key: i.key, current: !!pick && pick.key === i.key, ...(st.tab === 'all'
          ? { name: i.name, line: i.pages.length ? i.pages.map(p => p.label + ' ' + p.status).join(', ') : '페이지 없음', own: i.own }
          : { name: i.shop, line: i.short, kind: i.kind }) })) };
      if (pick && !settingsOpen) out.detail = st.tab === 'all' ? { shop: pick } : { change: pick, draft: st.draft && st.draft.key === pick.key ? { text: st.draft.text } : null };
      if (settingsOpen) {
        const saved = cmpSchedule(s), want = wanted();
        out.settings = { first: stage === 'start', plan: st.plan, cycle: want.cycle, weekly: { on: saved.on, day: want.day, hour: want.hour },
          interval: st.daysWant ?? String(saved.intervalDays), when: cmpWhen(saved), days: DAYS,
          owners: [['새 경쟁 가게', 'new'], ['우리 가게', 'own'], ...rivals.map(r => [r.name, r.id])],
          shops: shops.map(x => ({ owner: x.owner, own: x.own, name: x.name, pages: x.pages.map(p => ({ id: p.id, label: p.label, url: p.url })) })) };
      }
      return out;
    },
    busy: () => st.busy,
  };
}
