/* 「브랜딩 시안」(유료 5, 12-04) 작업 화면의 상태와 동작. DOM이 없다.
   api: window.synkDesktop.office(featureSnapshot, featureAction, submitTask). 동작 이름과 값은 preload의 officeBrandingArgs와 같다.
   보내기, 세대 가드, 부서에 넘기기는 office-maker-kit.mjs의 틀을 쓴다 */
import { BRANDING_FEATURE, BRAND_ABOUT, BRAND_COLORS, BRAND_LIMIT, HEX, brandCodeSay, brandHeadline, brandPlan, brandRunning, brandTabs, tooLong } from './office-branding-model.mjs';
import { copyDefault, createMakerCore, looksSecret, makerStage, oneLine, str } from './office-maker-kit.mjs';
import { candidatesFromBranding } from './solio-pick-model.mjs';
import { launchBlindPick, pickBridge } from './solio-pick-arena.mjs';

export function createBrandingRoom({ copy = copyDefault, ...opts } = {}) {
  const core = createMakerCore({ ...opts, feature: BRANDING_FEATURE, codeSay: brandCodeSay, sourceKey: snap => { const k = snap?.activeKit; return k ? [k.readId, k.id, k.updatedAt].join('/') : ''; },
    fresh: () => ({ tab: null, settings: false, tune: false, about: {}, edit: {}, nav: 0 }),
    taken(st, next, prev) {
      // 새 시안이 오면 첫 시안부터 보인다
      if (prev && (next.read?.id ?? null) !== (prev.read?.id ?? null)) {
        // 조정하던 중이면 그 브랜드(지금 쓰는 브랜드 탭)에 머문다. 정보를 적던 화면도 닫지 않고 알리기만 한다
        if (st.tune && next.activeKit) st.tab = 'kit'; else { st.tab = null; st.tune = false; st.edit = {}; }
        if (next.read) st.live = st.settings ? '시안 3개를 만들었습니다. 시안으로 돌아가 확인해 주세요.' : st.tune ? '시안 3개를 만들었습니다. 시안 탭에서 확인해 주세요.' : '시안 3개를 만들었습니다.';
      }
      // 확정한 브랜드가 바뀌면 앞 브랜드로 만든 넘길 글은 닫는다
      const k = next.activeKit, p = prev?.activeKit;
      if (prev && [k?.readId, k?.id, k?.updatedAt].join() !== [p?.readId, p?.id, p?.updatedAt].join()) {
        core.dropHandoff();
        // 같은 브랜드를 저장한 것이면 저장된 값과 같아진 칸만 비우고, 새로 적은 칸은 남긴다
        if (k && p && k.readId === p.readId && k.id === p.id) { for (const [key, v] of Object.entries(st.edit)) if (key.startsWith('c:') ? v.toUpperCase() === str(k.palette?.[key.slice(2)]).toUpperCase() : oneLine(v) === str(k[key])) delete st.edit[key]; }
        else st.edit = {};
      }
    } });
  const changed = opts.changed || (() => {});
  const tabs = () => brandTabs(core.st.snap);
  /* Solio Pick(12-09): 시안이 둘 이상이면 출처를 가린 1:1 비교로 고른다. 확정은 「이 안으로 확정」을 눌러 completed와 winnerId가 왔을 때만 br-select로 잇는다 */
  const blindPick = typeof opts.blindPick === 'function' ? opts.blindPick : launchBlindPick;
  const blindOn = () => (typeof opts.blindPick === 'function' || !!pickBridge());
  const blindTabs = () => tabs().filter(t => t.key !== 'kit');
  let lastRunning = false;
  /* 고른 탭. 처음에는 확정한 브랜드, 없으면 시안 A */
  const pickOf = list => list.find(t => t.key === core.st.tab) || list.find(t => t.chosen && t.key !== 'kit') || list[0] || null;
  /* 누름에 함께 온 칸 값을 방이 든다 */
  function stash(f) {
    const st = core.st;
    for (const [k] of BRAND_ABOUT) if (typeof f['br-a-' + k] === 'string') st.about[k] = f['br-a-' + k];
    for (const k of Object.keys(BRAND_LIMIT)) if (typeof f['br-e-' + k] === 'string') st.edit[k] = f['br-e-' + k];
    for (const [k] of BRAND_COLORS) if (typeof f['br-h-' + k] === 'string') st.edit['c:' + k] = f['br-h-' + k].trim();
    if (st.handoff && typeof f['mk-draft'] === 'string') st.handoff.text = f['mk-draft'];
  }
  /* 마지막으로 누른 복사만 클립보드에 남는다. 앞 쓰기가 끝난 뒤에 쓰고, 그사이 새로 누른 것이 있으면 쓰지 않는다 */
  let copySeq = 0, writing = Promise.resolve();
  async function copied(text, ok, seq = ++copySeq) {
    const my = core.gen, mine = () => my === core.gen && seq === copySeq;
    const step = writing.then(() => (mine() ? copy(text) : null)).catch(() => false);
    writing = step;
    const done = await step;
    if (mine()) core.tell(done ? ok : '복사하지 못했습니다. 다시 눌러 주세요.');
  }

  async function saveAbout(my) {
    const st = core.st, now = st.snap?.list?.about || {}, args = {}, sent = { ...st.about };
    for (const [k, label, max] of BRAND_ABOUT) {
      if (st.about[k] === undefined) continue;
      const v = oneLine(st.about[k]);
      if (tooLong(v, max)) { core.tell(`${label} 칸은 ${max}자까지 쓸 수 있습니다.`); return; }
      if (looksSecret(v)) { core.tell(brandCodeSay('SECRET_DETECTED')); return; }
      if (v !== str(now[k])) args[k] = v;
    }
    if (Object.keys(args).length) { const res = await core.act('about-save', args, '브랜드 정보를 저장했습니다. 다음 시안부터 씁니다.'); if (!core.okNow(res, my)) return; }
    else core.tell('바뀐 내용이 없습니다.');
    // 저장한 값을 다시 읽지 못했으면 적은 칸을 그대로 보인다. 기다리는 동안 새로 적은 칸은 지우지 않는다
    if (core.st.stale) return;
    for (const k of Object.keys(sent)) if (st.about[k] === sent[k]) delete st.about[k];
    if (Object.keys(st.about).length) { core.tell('저장했습니다. 그사이 고친 칸은 남겨 두었으니 다시 저장해 주세요.'); return; }
    st.settings = false; st.fieldSeq += 1; changed();
  }
  async function saveTune(my) {
    const st = core.st, kit = st.snap?.activeKit, args = {}, palette = {}, sent = { ...st.edit };
    if (!kit) return;
    for (const [k, label, topic] of [['brandName', '브랜드 이름', '브랜드 이름은'], ['tagline', '슬로건', '슬로건은'], ['voice', '말투', '말투는']]) {
      if (st.edit[k] === undefined) continue;
      const v = oneLine(st.edit[k]);
      if (!v && k !== 'brandName') { core.tell(`${label} 칸이 비어 있습니다.`); return; }
      if (tooLong(v, BRAND_LIMIT[k])) { core.tell(`${topic} ${BRAND_LIMIT[k]}자까지 쓸 수 있습니다.`); return; }
      if (looksSecret(v)) { core.tell(brandCodeSay('SECRET_DETECTED')); return; }
      if (v !== str(kit[k])) args[k] = v;
    }
    for (const [k, label] of BRAND_COLORS) {
      const v = st.edit['c:' + k];
      if (v === undefined) continue;
      if (!HEX.test(v)) { core.tell(`${label} 칸은 #과 숫자나 영문 여섯 자리로 적어 주세요. 예: #1A4FD6`); return; }
      if (v.toUpperCase() !== str(kit.palette?.[k]).toUpperCase()) palette[k] = v.toUpperCase();
    }
    if (Object.keys(palette).length) args.palette = palette;
    if (!Object.keys(args).length) { core.tell('바뀐 내용이 없습니다.'); return; }
    const res = await core.act('customize', args, '조정한 내용을 저장했습니다. 읽기 쉬운 정도도 다시 계산했습니다.');
    if (!core.okNow(res, my) || st.stale) return;
    for (const k of Object.keys(sent)) if (st.edit[k] === sent[k]) delete st.edit[k];
    st.fieldSeq += 1; changed();
  }

  const room = {
    get departmentId() { return core.st.departmentId; },
    open: core.open, close: core.close, reset: core.close, dispose: core.close, reload: core.load, busy: () => core.st.busy,
    /* 화면이 보내는 동작. p.act는 'br-'로 시작한다. 처리했으면 참 */
    async handle(p) {
      const a = String(p?.act || ''), arg = p?.arg == null ? '' : String(p.arg), f = p?.fields && typeof p.fields === 'object' ? p.fields : {}, st = core.st;
      if (!st.departmentId) return false;
      const my = core.gen;
      stash(f);
      switch (a) {
        case 'br-tab': if (tabs().some(t => t.key === arg)) { Object.assign(st, { tab: arg, tune: false, edit: {}, live: '', nav: st.nav + 1 }); st.fieldSeq += 1; core.dropHandoff(); changed(); } return true;
        case 'br-settings': if (st.busy) return true; Object.assign(st, { settings: !st.settings, about: {}, live: '', nav: st.nav + 1 }); st.fieldSeq += 1; changed(); return true;
        case 'br-about-save': await saveAbout(my); return true;
        case 'br-generate': await core.act('generate', {}, r => (r.queued ? '시안 만들기를 시작했습니다.' : '시안 3개를 만들었습니다.')); return true;
        case 'br-select': {
          const t = tabs().find(x => x.key === arg), readId = st.snap?.read?.id, nav = st.nav;
          if (!t || t.chosen || !readId) return true;
          const res = await core.act('select', { readId, optionId: t.id }, `「${t.name}」 시안을 브랜드로 확정했습니다.`);
          // 기다리는 사이 다른 탭으로 옮겼으면 그 탭에 머물고 알리기만 한다
          if (core.okNow(res, my) && st.nav === nav) { st.tab = t.key; changed(); }
          return true;
        }
        case 'br-pick': {
          const readId = st.snap?.read?.id, dept = st.departmentId, cands = candidatesFromBranding(blindTabs());
          // 시안을 만드는 중(sc.running)에는 열지 않는다. 장면의 단추와 같은 조건이다
          if (st.busy || lastRunning || brandRunning(st.snap) || !readId || cands.length < 2) return true;
          blindPick({ domain: 'design_visual', candidates: cands, onConfirm: out => {
            // no_winner이거나 그사이 시안이 바뀌었으면 확정하지 않는다
            if (out?.status !== 'completed' || !out.winnerId || !out.sourceKey || core.st.snap?.read?.id !== readId || core.st.departmentId !== dept) return;
            void room.handle({ act: 'br-select', arg: out.sourceKey });
          }, onAuthClosed: msg => core.tell(msg) });
          return true;
        }
        case 'br-tune': Object.assign(st, { tune: !st.tune, edit: {}, live: '', nav: st.nav + 1 }); st.fieldSeq += 1; core.dropHandoff(); changed(); return true;
        case 'br-tune-save': await saveTune(my); return true;
        case 'br-hex': if (HEX.test(arg)) await copied(arg, `${arg} 색을 복사했습니다.`); return true;
        case 'br-css': {
          if (st.busy) { core.tell('앞의 일을 하는 중입니다.'); return true; }
          const seq = ++copySeq, res = await core.act('export-css', {});
          if (core.okNow(res, my) && str(res.css) && seq === copySeq) await copied(res.css, '색 코드를 복사했습니다.', seq);
          return true;
        }
        case 'br-save': if (['css', 'md'].includes(arg) && st.snap?.canSave) await core.act('save-file', { format: arg }, r => `${str(r.fileName) || '파일'} 이름으로 저장했습니다.`); return true;
        case 'br-handoff':
          if (['marketing', 'development'].includes(arg)) { st.tune = false; st.edit = {}; await core.prepare(arg, { to: arg }, d => { const k = core.st.snap?.activeKit; return !!k && d.readId === k.readId && d.optionId === k.id; }); }
          return true;
        case 'br-handoff-close': if (st.busy !== 'handoff') { core.dropHandoff(); changed(); } return true;
        case 'br-handoff-send': await core.submit(f['mk-draft'], str(f['mk-dept'])); return true;
        default: return false;
      }
    },
    /* 장면. task는 이 부서의 가장 새 브랜딩 업무 */
    scene(task, { deptName = '' } = {}) {
      const st = core.st, s = st.snap, stage = makerStage(s), base = core.base(BRANDING_FEATURE, deptName);
      if (stage !== 'ready') { core.schedule(false); return { ...base, stage, say: brandHeadline(s) }; }
      const running = brandRunning(s, task) || st.busy === 'generate';
      lastRunning = running;
      core.schedule(brandRunning(s, task));
      const list = tabs(), pick = pickOf(list), mine = s.list?.about || {}, eff = s.list?.effective || {}, kit = list.find(t => t.chosen);
      const out = { ...base, stage, say: brandHeadline(s, running), running, plan: brandPlan(s), error: !running && s.lastError?.code ? brandCodeSay(s.lastError.code) : s.broken ? brandCodeSay('BROKEN') : '',
        settingsOpen: st.settings, canSave: s.canSave === true, blind: !st.settings && Boolean(s.read?.id) && candidatesFromBranding(blindTabs()).length >= 2 && blindOn(), tabs: list.map(t => ({ key: t.key, label: t.label, chosen: t.chosen })), hasRead: list.length > 0, tune: null,
        // 하는 일과 고객을 모두 모르면 시안을 만들 수 없다
        needAbout: !str(eff.work) && !str(eff.target) };
      if (st.settings) out.settings = BRAND_ABOUT.map(([key, label, max, hint]) => ({ key, label, max, hint: str(eff[key]) && !str(mine[key]) ? `사업계획서: ${eff[key]}` : hint, value: st.about[key] ?? str(mine[key]) }));
      else if (pick) {
        out.view = { ...pick, loses: !pick.chosen && !!s.list?.custom && !!kit };
        if (pick.chosen && st.tune) out.tune = { brandName: st.edit.brandName ?? str(s.activeKit?.brandName), tagline: st.edit.tagline ?? pick.tagline, voice: st.edit.voice ?? pick.voice,
          colors: BRAND_COLORS.map(([key, label]) => ({ key, label, value: st.edit['c:' + key] ?? pick.palette[key] })) };
      }
      return out;
    },
  };
  return room;
}
