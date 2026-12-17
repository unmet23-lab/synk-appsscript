/* 기획부 「공모전 조사관」(유료 1, 12-04) 작업 화면의 상태와 동작. DOM이 없다.
   api: window.synkDesktop.office(featureSnapshot, featureAction, submitTask). 동작 이름과 값은 preload의 officeContestsArgs와 같다.
   한 번에 한 동작만 보낸다. 방을 열고 닫을 때마다 세대(gen)가, 보낸 동작마다 요청 번호(reqSeq)가 올라 늦게 온 답이 지금 화면을 덮지 못한다.
   「기획부에 지원 준비 맡기기」: prepare로 받은 준비 초안을 펼쳐 손님이 확인하고 고친 뒤 기획부 일감(submitTask)으로 넘긴다 */
import { CONTESTS_FEATURE, CONTEST_LEVELS, CONTEST_OPENED, contestLevel, contestItems, contestCounts, contestHasAbout, contestsStage, contestsHeadline, contestsCodeSay, contestSourceOk, contestsRefused, contestsRecentFail, contestPresets, contestPresetSay } from './office-contests-model.mjs';
import { safeCall } from './office-feature-kit.mjs';

const uuid = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : '00000000-0000-4000-8000-' + String(Date.now()).padStart(12, '0').slice(-12));
const CONTEST_ID = /^[a-f0-9]{16}$/, SOURCE_ID = /^[a-f0-9]{12}$/;
const TABS = ['fit', 'all', 'hidden'];

export function createContestsRoom({ api = null, changed = () => {}, hidden = () => false, makeId = uuid, now = () => Date.now(), providerOf = () => 'claude',
  setTimer = globalThis.setTimeout, clearTimer = globalThis.clearTimeout } = {}) {
  const fresh = () => ({ departmentId: null, snap: null, busy: null, live: '', tab: 'fit', cur: null, settings: false, draft: null, aboutDraft: null, seenDone: null, seenInFlight: null, fieldSeq: 0, clearSeq: 0, focusCurrent: false, misses: 0, levelWant: null });
  let st = fresh(), gen = 0, timer = null, loadSeq = 0, reqSeq = 0, draftSeq = 0;
  const call = (name, ...a) => safeCall(api, name, ...a);

  /* 로그인이나 권한이 거절됐다. 앞 결과와 쓰던 글을 곧바로 비우고, 세대를 올려 먼저 떠난 조회와 동작의 늦은 답도 모두 버린다 */
  function refuse(code) {
    gen += 1; loadSeq += 1; reqSeq += 1; draftSeq += 1;
    if (timer) clearTimer(timer); timer = null;
    st = { ...fresh(), departmentId: st.departmentId, snap: { ok: false, code }, fieldSeq: st.fieldSeq + 1, clearSeq: st.clearSeq };
    changed();
  }
  const refused = res => !!res && res.ok === false && contestsRefused(res.code);
  async function load() {
    if (!st.departmentId) return;
    const my = gen, dept = st.departmentId, seq = ++loadSeq;
    const snap = await call('featureSnapshot', CONTESTS_FEATURE, dept);
    if (my !== gen || st.departmentId !== dept) return;
    const next = snap && typeof snap === 'object' ? snap : { ok: false };
    // 로그인이나 권한이 거절됐으면 조회 차례와 상관없이, 유예하지 않고 앞 결과와 쓰던 초안을 곧바로 비운다
    if (refused(next)) {
      refuse(next.code);
      return;
    }
    if (seq !== loadSeq) return;
    // 이미 읽은 판이 있으면 실패한 다시 읽기 두 번까지는 버린다(다른 조사관 방과 같다)
    if (next.ok === false && st.snap && st.snap.ok !== false && ++st.misses < 3) { changed(); return; }
    if (next.ok !== false) st.misses = 0;
    const before = st.snap?.read?.id ?? null;
    st.snap = next;
    if (st.levelWant != null && next.list?.level === st.levelWant) st.levelWant = null;
    // 새 결과가 오면 고른 줄과 앞 결과의 초안을 비운다
    if ((next.read?.id ?? null) !== before) { st.cur = null; st.draft = null; draftSeq += 1; }
    changed();
  }
  async function act(action, args = {}, okText = '') {
    if (st.busy) { st.live = '앞의 일을 하는 중입니다.'; changed(); return null; }
    const my = gen, dept = st.departmentId, seq = ++reqSeq;
    st.busy = action; st.live = ''; changed();
    const res = await call('featureAction', CONTESTS_FEATURE, dept, action, args);
    if (my !== gen || st.departmentId !== dept || seq !== reqSeq) return null;
    st.busy = null;
    if (refused(res)) { refuse(res.code); return res; }
    if (!res || res.ok === false) st.live = contestsCodeSay(res?.code);
    else if (okText) st.live = typeof okText === 'function' ? okText(res) : okText;
    await load();
    if (my !== gen || st.departmentId !== dept) return null;
    return res || { ok: false };
  }
  const okNow = (res, my) => my === gen && !!res && res.ok === true;
  function schedule(running) {
    if (timer) { clearTimer(timer); timer = null; }
    if (!running || !st.departmentId || hidden()) return;
    timer = setTimer(() => { timer = null; if (!hidden()) void load(); }, 1500);
  }
  /* 맞는 공모전 탭에서 결과를 보였으면 봤음을 한 번 보낸다 */
  function markSeen() {
    const id = st.snap?.read?.id;
    if (!id || !st.snap?.unseen || st.tab === 'hidden' || st.seenDone === id || st.seenInFlight === id || hidden()) return;
    const my = gen;
    st.seenInFlight = id;
    // 본체가 적었다고 답한 뒤에만 끝난 것으로 친다. 실패하면 다음에 그릴 때 다시 보낸다
    void call('featureAction', CONTESTS_FEATURE, st.departmentId, 'seen', { readId: id }).then(res => {
      if (my !== gen) return;
      if (st.seenInFlight === id) st.seenInFlight = null;
      if (refused(res)) { refuse(res.code); return; }
      if (res?.ok === true) st.seenDone = id;
    });
  }
  const items = () => contestItems(st.snap, st.tab, now());
  const pickOf = list => list.find(i => i.id === st.cur) || list[0] || null;
  /* 설정 화면에서 쓰던 사업 요약 칸. 화면이 칸을 함께 보내지 않았으면 앞서 둔 것을 그대로 쓴다 */
  function aboutOf(f, was) {
    const out = { ...(was || {}) };
    for (const [k, fk] of [['work', 'ct-work'], ['target', 'ct-target'], ['strength', 'ct-strength']]) if (typeof f[fk] === 'string') out[k] = f[fk].slice(0, 400);
    return Object.keys(out).length ? out : null;
  }
  const clearDraft = () => { st.draft = null; draftSeq += 1; };
  const close = () => { gen += 1; if (timer) clearTimer(timer); timer = null; st = fresh(); };

  return {
    get departmentId() { return st.departmentId; },
    open(departmentId) { gen += 1; if (timer) clearTimer(timer); timer = null; st = { ...fresh(), departmentId }; void load(); changed(); },
    close, reset: close,
    dispose: close,
    reload: () => load(),
    /* 화면이 보내는 동작. p.act는 'ct-'로 시작한다. 처리했으면 참 */
    async handle(p) {
      const a = String(p?.act || ''), arg = p?.arg == null ? '' : String(p.arg), f = p?.fields && typeof p.fields === 'object' ? p.fields : {};
      if (!st.departmentId) return false;
      const my = gen;
      switch (a) {
        case 'ct-tab': if (TABS.includes(arg)) { st.tab = arg; st.cur = null; clearDraft(); st.live = ''; changed(); } return true;
        case 'ct-pick': if (items().some(i => i.id === arg)) { st.cur = arg; clearDraft(); changed(); } return true;
        case 'ct-next': case 'ct-prev': {
          const list = items(), i = list.indexOf(pickOf(list)), n = list[Math.max(0, Math.min(list.length - 1, i + (a === 'ct-next' ? 1 : -1)))];
          if (n && n.id !== (pickOf(list)?.id)) { st.cur = n.id; clearDraft(); st.focusCurrent = true; changed(); }
          return true;
        }
        case 'ct-settings': st.settings = !st.settings; if (!st.settings) st.aboutDraft = null; st.live = ''; changed(); return true;
        // 단계는 한 번 누르면 바로 바뀐다. 답이 오기 전에도 고른 단계가 먼저 보인다
        case 'ct-level': {
          const level = Number(arg);
          if (![1, 2, 3].includes(level) || level === (st.levelWant ?? st.snap?.list?.level)) return true;
          st.levelWant = level; changed();
          const res = await act('level', { level }, `${contestLevel(level).label}로 바꿨습니다.`);
          if (my === gen && (!res || res.ok === false)) { st.levelWant = null; changed(); }
          return true;
        }
        case 'ct-scan': {
          const res = await act('scan', {}, '공모전을 찾도록 맡겼습니다. 끝나면 여기에 결과가 섭니다.');
          if (okNow(res, my)) { st.settings = false; changed(); }
          return true;
        }
        case 'ct-hide': case 'ct-unhide':
          if (CONTEST_ID.test(arg)) { const res = await act(a === 'ct-hide' ? 'hide' : 'unhide', { contestId: arg }, a === 'ct-hide' ? '이 공고를 숨겼습니다. 숨긴 공고 탭에서 다시 볼 수 있습니다.' : '다시 보이게 했습니다.'); if (okNow(res, my)) { if (st.cur === arg) st.cur = null; clearDraft(); changed(); } }
          return true;
        case 'ct-source-add': {
          const url = String(f['ct-url'] || '').trim(), label = String(f['ct-label'] || '').trim().slice(0, 80);
          if (!contestSourceOk(url)) { st.live = '주소는 https://로 시작하는 공개 페이지 주소로 적어 주세요.'; changed(); return true; }
          // 첫 출처를 넣어 단계가 바뀌어도 설정 화면을 닫지 않고, 쓰던 사업 요약을 그대로 둔다. 비우는 것은 출처 주소와 이름 칸뿐이다
          st.settings = true;
          st.aboutDraft = aboutOf(f, st.aboutDraft);
          const res = await act('source-add', label ? { url, label } : { url }, r => (r.unchanged ? '이미 넣은 출처입니다.' : '출처를 넣었습니다. 다음 찾기부터 읽습니다.'));
          if (okNow(res, my)) { st.clearSeq += 1; changed(); }
          return true;
        }
        // 추천 꾸러미: 꾸러미째(ct-pack) 또는 출처 하나씩(ct-pack-one) 넣는다. 설정 화면과 쓰던 사업 요약은 그대로 둔다
        case 'ct-pack': case 'ct-pack-one': {
          const packs = contestPresets(st.snap);
          let args = null;
          if (a === 'ct-pack') { const p = packs.find(x => x.id === arg); if (p && !p.full) args = { packId: p.id }; }
          else { const s = packs.flatMap(p => p.sources).find(x => x.key === arg); if (s && !s.added) args = { sourceKeys: [s.key] }; }
          if (!args || st.busy) return true;
          st.settings = true;
          st.aboutDraft = aboutOf(f, st.aboutDraft);
          await act('preset-apply', args, contestPresetSay);
          return true;
        }
        case 'ct-source-remove': if (SOURCE_ID.test(arg)) { st.aboutDraft = aboutOf(f, st.aboutDraft); await act('source-remove', { id: arg }, '출처를 뺐습니다.'); } return true;
        case 'ct-about-save': {
          const args = {};
          for (const [k, fk] of [['work', 'ct-work'], ['target', 'ct-target'], ['strength', 'ct-strength']]) if (typeof f[fk] === 'string') args[k] = f[fk].slice(0, 400);
          if (!Object.keys(args).length) return true;
          const res = await act('about-save', args, '우리 사업 요약을 저장했습니다.');
          if (okNow(res, my)) { st.aboutDraft = null; st.fieldSeq += 1; changed(); }
          return true;
        }
        // 「기획부에 지원 준비 맡기기」: 먼저 준비 초안을 받아 펼친다
        case 'ct-prepare': {
          const readId = st.snap?.read?.id;
          if (!readId || !CONTEST_ID.test(arg)) return true;
          const dseq = ++draftSeq;
          const res = await act('prepare', { readId, contestId: arg });
          if (dseq !== draftSeq || !okNow(res, my)) return true;
          const d = res.draft;
          if (!d || typeof d.text !== 'string' || d.contestId !== arg || !contestItems(st.snap, 'all', now()).concat(contestItems(st.snap, 'hidden', now())).some(i => i.id === arg)) return true;
          st.draft = { id: arg, title: String(d.title || ''), text: d.text.slice(0, 7900) };
          st.fieldSeq += 1;
          changed();
          return true;
        }
        // 공고 원문: 번호만 보내고, 본체가 기록의 주소를 출처 목록의 도메인인지 본 뒤 기본 브라우저로 연다(notice-link.cjs)
        case 'ct-open': {
          const readId = st.snap?.read?.id;
          if (readId && CONTEST_ID.test(arg)) await act('open', { readId, contestId: arg }, CONTEST_OPENED);
          return true;
        }
        case 'ct-draft-close': clearDraft(); changed(); return true;
        // 확인한 초안을 기획부 일감으로 넘긴다
        case 'ct-handoff': {
          if (!st.draft || st.busy) return true;
          const text = String(f['ct-draft'] ?? st.draft.text).trim().slice(0, 7900);
          if (!text) { st.live = '맡길 글을 적어 주세요.'; changed(); return true; }
          const held = st.draft, dept = st.departmentId, seq = ++reqSeq;
          held.text = text;
          st.busy = 'handoff'; st.live = ''; changed();
          const res = await call('submitTask', { id: makeId(), provider: providerOf(dept) === 'codex' ? 'codex' : 'claude', departmentId: dept, prompt: text });
          if (my !== gen || st.departmentId !== dept || seq !== reqSeq) return true;
          st.busy = null;
          if (refused(res)) { refuse(res.code); return true; }
          if (!res || res.ok === false) { st.live = contestsCodeSay(res?.code); changed(); return true; }
          st.live = `${st.snap?.departmentName || '기획부'}에 지원 준비를 맡겼습니다. 답은 AI 직원 업무 카드에 옵니다.`;
          if (st.draft === held) clearDraft();
          changed();
          return true;
        }
        default: return false;
      }
    },
    /* 장면. task는 이 부서의 가장 새 공모전 업무 */
    scene(task, { deptName = '' } = {}) {
      const s = st.snap, t = now();
      const base = { kind: CONTESTS_FEATURE, departmentId: st.departmentId, deptName: deptName || s?.departmentName || '기획부', busy: st.busy, live: st.live, fieldSeq: st.fieldSeq, clear: { seq: st.clearSeq, names: ['ct-url', 'ct-label'] } };
      const focusCurrent = st.focusCurrent; st.focusCurrent = false;
      const stage = contestsStage(s, task);
      schedule(stage === 'running');
      const say = contestsHeadline(s, { stage, now: t, level: st.levelWant ?? s?.list?.level });
      if (stage === 'loading' || stage === 'error') return { ...base, stage, say };
      const level = st.levelWant ?? s.list?.level ?? 2;
      const counts = contestCounts(s, t), list = items(), pick = pickOf(list);
      const settingsOpen = st.settings || stage === 'start' || stage === 'broken' || stage === 'about';
      if (stage === 'list' && !settingsOpen) markSeen();
      const out = { ...base, stage, say, broken: stage === 'broken', focusCurrent, settingsOpen, tab: st.tab, counts, hasResults: stage === 'list',
        level, levels: CONTEST_LEVELS.map(l => ({ level: l.level, label: l.label })), levelDesc: contestLevel(level).desc,
        recentFail: stage === 'list' || stage === 'empty' ? contestsRecentFail(s) : '',
        running: stage === 'running', canScan: !!s.sourcesReady && stage !== 'about' && stage !== 'running',
        items: list.map(i => ({ id: i.id, title: i.title, fit: i.fit, dday: i.dday.label, tone: i.dday.tone, scale: i.scale, current: !!pick && pick.id === i.id })) };
      if (pick && stage === 'list') out.detail = { ...pick, dday: pick.dday.label, tone: pick.dday.tone, level: s.read?.level ?? level, draftSummary: pick.draft, handoff: st.draft && st.draft.id === pick.id ? { text: st.draft.text } : null,
        // 원문 단추는 누르면 실제로 보낼 수 있을 때만 선다: 회차 번호, 공고 번호 꼴, https 주소(본체가 다시 본다)
        open: !!s.read?.id && CONTEST_ID.test(pick.id) && /^https:\/\//i.test(pick.url || '') };
      if (settingsOpen) {
        const eff = s.list?.effective || {}, mine = s.list?.about || {}, plan = s.plan || {};
        out.settings = { first: stage === 'start' || stage === 'about', go: !out.hasResults && stage !== 'running' && stage !== 'broken', needAbout: stage === 'about', needBoth: stage === 'start' && !contestHasAbout(s), presets: contestPresets(s), sources: (s.list?.sources || []).map(x => ({ id: x.id, label: x.label, url: x.url })),
          about: { work: mine.work || eff.work || '', target: mine.target || eff.target || '', strength: mine.strength || eff.strength || '', ...(st.aboutDraft || {}) },
          fromPlan: !!plan.ready, planWords: { industry: (plan.industry || []).join(', '), target: (plan.targetCustomers || []).join(', '), strength: (plan.differentiators || []).join(', ') } };
      }
      return out;
    },
    busy: () => st.busy,
  };
}
