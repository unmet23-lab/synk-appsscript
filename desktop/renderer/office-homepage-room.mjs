/* 「홈페이지 제작」(유료 4, 12-04) 작업 화면의 상태와 동작. DOM이 없다.
   api: window.synkDesktop.office(featureSnapshot, featureAction, submitTask). 동작 이름과 값은 preload의 officeHomepageArgs와 같다.
   세 단계(start 참고와 목적, choose 초안 비교, revise 같이 만들기)를 오간다. 새 초안이나 새 판이 오면 그 단계로 간다.
   보내기, 세대 가드, 부서에 넘기기는 office-maker-kit.mjs의 틀을 쓴다 */
import { HOMEPAGE_FEATURE, HOME_DEVICES, HOME_LIMIT, HOME_STEPS, HOME_TYPES, homeCodeSay, homeCrawl, homeCrawlLine, homeDoing, homeDrafts, homeFirstView, homeHeadline, homeRevision, homeRevisions, homeRunning, homeSelected, homeSourceOk, homeSources, homeViewOk } from './office-homepage-model.mjs';
import { count, createMakerCore, looksSecret, makerStage, oneLine, str } from './office-maker-kit.mjs';

const FIELDS = [['goal', '목표'], ['pagesNote', '원하는 구성']];

export function createHomepageRoom(opts = {}) {
  const changed = opts.changed || (() => {});
  const core = createMakerCore({ ...opts, feature: HOMEPAGE_FEATURE, codeSay: homeCodeSay, sourceKey: snap => str(snap?.revision?.id),
    fresh: () => ({ view: null, device: 'desktop', zoom: null, about: {}, source: {}, instructions: new Map(), typed: null, sent: null, refFail: false, editing: false, awaiting: false, nav: 0, returnView: null, plain: false }),
    taken(st, next, prev) {
      if (!prev) return;
      const run = next.draftRun?.id ?? null, rev = next.revision?.id ?? null, revNew = rev !== (prev.revision?.id ?? null);
      // 목적이나 참고 사이트를 고치던 중이면 그 화면에 머물고 알리기만 한다. 만들기를 누르고 기다리던 중이면 비교로 간다
      const onStart = (st.view ?? homeFirstView(prev)) === 'start', stay = onStart && (st.editing || (st.view === 'start' && !st.awaiting));
      if (run && run !== (prev.draftRun?.id ?? null)) {
        Object.assign(st, { view: stay ? 'start' : 'choose', zoom: null, refFail: false, plain: false, awaiting: false, live: stay ? '초안 2개를 만들었습니다. 02 초안 둘 비교와 선택에서 확인해 주세요.' : '초안 2개를 만들었습니다.' });
      }
      // 판이 바뀌거나 화면을 옮기면 적던 요청은 그 판에 남기고, 칸에는 지금 판의 요청을 보인다
      if (st.typed && (revNew || run !== (prev.draftRun?.id ?? null))) { if (st.sent === null) st.instructions.set(st.typed.key, st.typed.text); st.typed = null; }
      if (revNew) { core.dropHandoff(); core.clear('hp-instruction'); }
      // 맡긴 수정이 새 판으로 왔다. 보낸 요청 칸을 비우고 그 판을 보인다
      if (revNew && st.sent !== null && next.running !== true) {
        st.instructions.delete(st.sent.key); st.sent = null;
        if (rev) { const n = `${Number(next.revision.n) || ''}판을 만들었습니다.`; if (stay) { st.view = 'start'; st.live = `${n} 03 같이 계속 만들기에서 확인해 주세요.`; } else { st.view = 'revise'; st.live = n; } }
      }
      // 수정이 끝나지 못하고 멈췄다. 적은 요청은 칸에 남긴다
      else if (st.sent !== null && next.running !== true && st.busy !== 'revise') st.sent = null;
    } });
  /* 적던 수정 요청은 지금 판에 매어 둔다 */
  const askKey = () => str(core.st.snap?.revision?.id);
  const viewNow = () => { const st = core.st; return st.view && homeViewOk(st.snap, st.view) ? st.view : homeFirstView(st.snap); };
  /* 누름에 함께 온 칸 값을 방이 든다 */
  function stash(f) {
    const st = core.st;
    for (const [k] of FIELDS) if (typeof f['hp-' + k] === 'string') st.about[k] = f['hp-' + k];
    for (const k of ['url', 'label']) if (typeof f['hp-' + k] === 'string') st.source[k] = f['hp-' + k];
    if (typeof f['hp-instruction'] === 'string' && st.sent === null) { st.instructions.set(askKey(), f['hp-instruction']); st.typed = null; }
    if (st.handoff && typeof f['mk-draft'] === 'string') st.handoff.text = f['mk-draft'];
  }
  /* 저장하지 않은 목적이 있으면 저장한다. 'same' 바뀐 것 없음, 'saved' 저장함, '' 저장하지 못함 */
  async function saveAbout(my, held = null) {
    const st = core.st, now = st.snap?.list?.about || {}, args = {}, sent = { ...st.about };
    if (st.about.siteType && st.about.siteType !== now.siteType) args.siteType = st.about.siteType;
    for (const [k, label] of FIELDS) {
      if (st.about[k] === undefined) continue;
      const v = oneLine(st.about[k]);
      if (count(v) > HOME_LIMIT[k]) { core.tell(`${label} 칸은 ${HOME_LIMIT[k]}자까지 쓸 수 있습니다.`); return ''; }
      if (looksSecret(v)) { core.tell(homeCodeSay('SECRET_DETECTED')); return ''; }
      if (v !== str(now[k])) args[k] = v;
    }
    if (!Object.keys(args).length) return 'same';
    const res = await core.act('about-save', args, '목적을 저장했습니다.', held);
    if (!core.okNow(res, my)) return '';
    // 저장한 값을 다시 읽지 못했으면 적은 칸을 그대로 보인다. 기다리는 동안 새로 적은 칸은 지우지 않는다
    if (!st.stale) {
      const done = Object.keys(sent).filter(k => st.about[k] === sent[k]);
      for (const k of done) delete st.about[k];
      core.clear(...done.map(k => 'hp-' + k)); changed();
    }
    return 'saved';
  }
  async function generate(my, proceed) {
    // 목적 저장부터 만들기까지 한 잠금이다. 사이에 바뀐 값이 있으면 다시 저장해, 화면에서 고른 것과 만드는 것이 같다
    if (!core.lock('generate')) return;
    const st = core.st;
    st.plain = proceed || !homeSelected(st.snap).length;
    let kept = '';
    for (let i = 0; i < 3 && kept !== 'same'; i++) {
      kept = await saveAbout(my, 'generate');
      if (my !== core.gen) return;
      if (!kept) { st.plain = false; core.unlock('generate', my); return; }
    }
    if (kept !== 'same') { st.plain = false; core.tell('저장한 목적을 다시 확인하지 못했습니다. 잠시 뒤 다시 눌러 주세요.'); core.unlock('generate', my); return; }
    Object.assign(st, { refFail: false, editing: false, awaiting: true });
    const res = await core.act('generate', proceed ? { proceedWithoutReferences: true } : {}, r => (r.queued ? '초안 만들기를 시작했습니다.' : '초안 2개를 만들었습니다.'), 'generate');
    if (my !== core.gen) return;
    if (res?.ok !== true) { st.awaiting = false; st.plain = false; }
    if (res && res.ok === false && ['REFERENCES_FAILED', 'NO_REFERENCES'].includes(res.code)) { st.refFail = true; goStart(); }
    core.unlock('generate', my);
  }
  /* 설정(1단계)으로 간다. 돌아갈 단계를 기억해 둔다 */
  function goStart() { const st = core.st, now = viewNow(); if (now !== 'start') st.returnView = now; st.view = 'start'; }
  async function toggle(key) {
    const st = core.st, all = homeSources(st.snap), known = [...all.presets.flatMap(p => p.sources), ...all.own], now = homeSelected(st.snap);
    if (!known.some(s => s.key === key)) return;
    const off = now.includes(key);
    if (!off && now.length >= HOME_LIMIT.selected) { core.tell('참고 사이트는 네 곳까지 고를 수 있습니다. 하나를 끄고 다시 골라 주세요.'); return; }
    await core.act('references-select', { referenceIds: off ? now.filter(k => k !== key) : [...now, key] }, off ? '이 사이트를 뺐습니다.' : '이 사이트를 골랐습니다.');
  }

  return {
    get departmentId() { return core.st.departmentId; },
    open: core.open, close: core.close, reset: core.close, dispose: core.close, reload: core.load, busy: () => core.st.busy,
    /* 화면이 보내는 동작. p.act는 'hp-'로 시작한다. 처리했으면 참 */
    async handle(p) {
      const a = String(p?.act || ''), arg = p?.arg == null ? '' : String(p.arg), f = p?.fields && typeof p.fields === 'object' ? p.fields : {}, st = core.st;
      if (!st.departmentId) return false;
      const my = core.gen;
      // 쓰는 동안의 알림. 화면을 다시 그리지 않게 장면에 드는 값은 건드리지 않는다
      if (a === 'hp-typing') {
        // 저장을 기다리는 동안 적은 글은 방이 들고 있어, 저장이 끝날 때 그 칸을 비우지 않는다
        if (st.busy) {
          for (const [k] of FIELDS) if (typeof f['hp-' + k] === 'string') st.about[k] = f['hp-' + k];
          for (const k of ['url', 'label']) if (typeof f['hp-' + k] === 'string') st.source[k] = f['hp-' + k];
        }
        if (typeof f['hp-instruction'] !== 'string') st.editing = true;
        else if (st.sent === null) st.typed = { key: askKey(), text: f['hp-instruction'] };
        return true;
      }
      stash(f);
      if (['hp-type', 'hp-about-save', 'hp-pack', 'hp-ref', 'hp-source-add', 'hp-source-remove'].includes(a)) st.editing = true;
      switch (a) {
        case 'hp-step': case 'hp-settings': {
          const now = viewNow(), back = st.returnView && homeViewOk(st.snap, st.returnView) ? st.returnView : null;
          const to = a === 'hp-step' ? arg : now === 'start' ? back : 'start';
          // 지금 단계를 다시 누르면 넘길 글도 확대도 그대로 둔다
          if (a === 'hp-step' && (!HOME_STEPS.some(([k]) => k === to) || !homeViewOk(st.snap, to) || to === now)) return true;
          if (to === 'start') goStart(); else { st.view = to; st.returnView = null; }
          st.nav += 1;
          Object.assign(st, { zoom: null, editing: false, awaiting: false, live: '' });
          core.dropHandoff(); changed();
          return true;
        }
        // 1단계: 목적과 참고 사이트
        case 'hp-type': if (st.busy !== 'generate' && HOME_TYPES.some(([k]) => k === arg)) { st.about.siteType = arg; changed(); } return true;
        case 'hp-about-save': if (st.busy) core.tell('앞의 일을 하는 중입니다.'); else if (await saveAbout(my) === 'same') core.tell('바뀐 내용이 없습니다.'); return true;
        case 'hp-pack': if (homeSources(st.snap).presets.some(x => x.id === arg)) await core.act('preset-apply', { packId: arg }, '이 꾸러미를 골랐습니다.'); return true;
        case 'hp-ref': await toggle(arg); return true;
        case 'hp-source-add': {
          const sent = { ...st.source }, url = str(st.source.url).trim(), label = oneLine(st.source.label);
          if (looksSecret(url) || looksSecret(label)) { core.tell(homeCodeSay('SECRET_DETECTED')); return true; }
          if (!homeSourceOk(url)) { core.tell('주소는 https://로 시작하는 공개 홈페이지 주소로 적어 주세요.'); return true; }
          if (count(label) > HOME_LIMIT.label) { core.tell('이름은 80자까지 쓸 수 있습니다.'); return true; }
          const res = await core.act('source-add', label ? { url, label } : { url }, r => (r.selected ? '참고 사이트를 넣고 골랐습니다.' : '참고 사이트를 넣었습니다. 이미 네 곳을 골라 두어 켜지는 않았습니다.'));
          if (core.okNow(res, my)) {
            const done = ['url', 'label'].filter(k => st.source[k] === sent[k]);
            for (const k of done) delete st.source[k];
            core.clear(...done.map(k => 'hp-' + k)); changed();
          }
          return true;
        }
        case 'hp-source-remove': if (homeSources(st.snap).own.some(s => s.key === arg)) await core.act('source-remove', { id: arg }, '참고 사이트를 뺐습니다.'); return true;
        case 'hp-generate': await generate(my, false); return true;
        case 'hp-generate-plain': await generate(my, true); return true;
        // 2단계: 초안 비교와 선택
        case 'hp-zoom': if (['A', 'B', ''].includes(arg)) { st.zoom = arg || null; changed(); } return true;
        case 'hp-select': {
          const runId = st.snap?.draftRun?.id, nav = st.nav;
          if (!runId || !homeDrafts(st.snap).some(d => d.id === arg)) return true;
          const res = await core.act('select', { runId, draftId: arg }, r => (r.resumed ? `초안 ${arg}의 마지막 판에서 이어 갑니다.` : `초안 ${arg}로 시작합니다. 고치고 싶은 점을 적어 주세요.`));
          // 기다리는 사이 다른 단계로 옮겼으면 그 화면에 머물고 알리기만 한다
          if (core.okNow(res, my) && st.nav === nav) { Object.assign(st, { view: 'revise', zoom: null }); changed(); }
          else if (core.okNow(res, my)) core.tell(`초안 ${arg}를 골랐습니다. 03 같이 계속 만들기에서 이어 갈 수 있습니다.`);
          return true;
        }
        // 3단계: 같이 계속 만들기
        case 'hp-device': if (HOME_DEVICES.some(([k]) => k === arg)) { st.device = arg; changed(); } return true;
        case 'hp-revise': {
          const text = str(st.instructions.get(askKey())).replace(/\r\n?/g, '\n').trim();
          if (st.busy || st.sent !== null || homeRunning(st.snap)) { core.tell('앞의 일을 하는 중입니다.'); return true; }
          if (!text) { core.tell('고치고 싶은 점을 적어 주세요.'); return true; }
          if (count(text) > HOME_LIMIT.instruction) { core.tell('수정 요청은 1000자까지 쓸 수 있습니다.'); return true; }
          if (looksSecret(text)) { core.tell(homeCodeSay('SECRET_DETECTED')); return true; }
          core.dropHandoff();
          st.sent = { key: askKey(), text };
          const res = await core.act('revise', { instruction: text }, r => (r.queued ? '요청을 맡겼습니다. 끝나면 새 판이 섭니다.' : `${Number(r.revision?.n) || ''}판을 만들었습니다.`));
          if (my === core.gen && res?.ok !== true) { core.st.sent = null; changed(); }
          return true;
        }
        case 'hp-revert':
          if (arg !== st.snap?.revision?.id && homeRevisions(st.snap).some(r => r.id === arg)) await core.act('revert', { revisionId: arg }, r => `${Number(r.revision?.n) || ''}판으로 되돌렸습니다.`);
          return true;
        case 'hp-export': if (st.snap?.canSave) await core.act('export-html', {}, r => `${str(r.fileName) || '파일'} 이름으로 저장했습니다.`); return true;
        case 'hp-handoff': await core.prepare('development', {}, d => d.revisionId === core.st.snap?.revision?.id); return true;
        case 'hp-handoff-close': if (st.busy !== 'handoff') { core.dropHandoff(); changed(); } return true;
        case 'hp-handoff-send': await core.submit(f['mk-draft'], str(f['mk-dept'])); return true;
        default: return false;
      }
    },
    /* 장면. task는 이 부서의 가장 새 홈페이지 업무 */
    scene(task, { deptName = '' } = {}) {
      const st = core.st, s = st.snap, stage = makerStage(s), base = core.base(HOMEPAGE_FEATURE, deptName);
      if (stage !== 'ready') { core.schedule(false); return { ...base, stage, say: homeHeadline(s) }; }
      const view = viewNow(), // 맡긴 수정의 결과를 확인할 때까지는 고치는 중이다
        doing = homeDoing(s, task, st.busy) || (st.sent !== null ? 'revise' : ''), drafts = homeDrafts(s), rev = homeRevision(s);
      core.schedule(homeRunning(s, task) || (st.sent !== null && !st.busy));
      const code = !doing && s.lastError?.code ? s.lastError.code : '';
      const out = { ...base, stage, view, doing, say: homeHeadline(s, { view, doing, plain: st.plain }), error: code ? homeCodeSay(code) : s.broken ? homeCodeSay('BROKEN') : '',
        steps: HOME_STEPS.map(([key, label], i) => ({ key, no: String(i + 1).padStart(2, '0'), label, now: key === view, off: !homeViewOk(s, key) })), hasDrafts: drafts.length === 2 };
      if (view === 'start') {
        const mine = s.list?.about || {}, refs = homeSources(s), b = s.brand, crawl = homeCrawl(s.lastCrawl?.crawled);
        out.start = { plan: s.plan?.ready === true, brand: b ? { name: str(b.brandName) || str(b.name), colors: ['primary', 'secondary', 'accent', 'surface', 'ink'].map(k => str(b.palette?.[k])).filter(c => /^#[0-9a-f]{6}$/i.test(c)) } : null,
          plainRun: st.plain || !refs.count, siteType: st.about.siteType ?? (str(mine.siteType) || 'brand'), goal: st.about.goal ?? str(mine.goal), pagesNote: st.about.pagesNote ?? str(mine.pagesNote), ...refs, url: str(st.source.url), label: str(st.source.label),
          failed: !doing && (st.refFail || code === 'REFERENCES_FAILED') ? crawl.failed : [], plain: !doing && (st.refFail || code === 'REFERENCES_FAILED' || !refs.count) };
      } else if (view === 'choose') {
        const crawl = homeCrawl(s.draftRun?.crawled), c = s.list?.chosen;
        out.choose = { line: homeCrawlLine(crawl, s.draftRun?.basis), failed: crawl.failed, zoom: st.zoom, device: st.device, chosen: c && c.runId === s.draftRun?.id ? c.draftId : null, drafts };
      } else {
        out.revise = { ...rev, device: st.device, canSave: s.canSave === true, revisions: homeRevisions(s), request: str(st.instructions.get(askKey())), locked: doing === 'revise' || st.sent !== null };
      }
      return out;
    },
  };
}
