/* 「홈페이지 제작」(유료 4, 12-04) 작업 화면의 상태와 동작. DOM이 없다.
   api: window.synkDesktop.office(featureSnapshot, featureAction, submitTask). 동작 이름과 값은 preload의 officeHomepageArgs와 같다.
   세 단계(start 참고와 목적, choose 초안 비교, revise 같이 만들기)를 오간다. 새 초안이나 새 판이 오면 그 단계로 간다.
   보내기, 세대 가드, 부서에 넘기기는 office-maker-kit.mjs의 틀을 쓴다.
   디자인부 공동 템플릿(설계_솔리오_디자인부_공동템플릿_20261208.md 7.3 · 7.4절): 방의 모든 요청(동작과 판 읽기, 카탈로그가 바뀐 알림의 다시 읽기)이 도는 동안에는 만들기를 잠가,
   앞 요청의 답과 화면 반영 전에 만들기가 같은 정리를 두 번 알리지 않게 한다. 화면이 보던 고른 번호(expectedReferenceIds)를 만들기와 함께 보낸다 */
import { HOMEPAGE_FEATURE, HOME_COPY, HOME_DEVICES, HOME_FILTERS, HOME_LIMIT, HOME_STEPS, HOME_TYPES, homeCatalog, homeCodeSay, homeCrawl, homeCrawlLine, homeDoing, homeDrafts, homeFirstView, homeGoLabel, homeHeadline, homeIsTemplate, homeRevision, homeRevisions, homeRunning, homeSelected, homeSourceOk, homeSources, homeViewOk } from './office-homepage-model.mjs';
import { count, createMakerCore, looksSecret, makerStage, oneLine, str } from './office-maker-kit.mjs';
import { LINK_WAIT_SAY } from './source-link-model.mjs';
import { candidatesFromHomepage } from './solio-pick-model.mjs';
import { launchBlindPick, pickBridge } from './solio-pick-arena.mjs';

const FIELDS = [['goal', '목표'], ['pagesNote', '원하는 구성']];
/* 「최신 템플릿 불러오기」 결과 안내(네온 확정 문구) */
const HOME_REFRESHED = '최신 템플릿 목록을 불러왔습니다.', HOME_REFRESH_OFFLINE = '지금은 최신 목록에 닿지 못했습니다. 받아 둔 템플릿을 계속 보여 드립니다.';

export function createHomepageRoom(opts = {}) {
  const changed = opts.changed || (() => {}), hidden = opts.hidden || (() => false), setTimer = opts.setTimer || globalThis.setTimeout, clearTimer = opts.clearTimer || globalThis.clearTimeout;
  const blindPick = typeof opts.blindPick === 'function' ? opts.blindPick : launchBlindPick;
  const blindOn = () => (typeof opts.blindPick === 'function' || !!pickBridge());
  const core = createMakerCore({ ...opts, feature: HOMEPAGE_FEATURE, codeSay: homeCodeSay, sourceKey: snap => str(snap?.revision?.id),
    fresh: () => ({ view: null, device: 'desktop', zoom: null, about: {}, source: {}, instructions: new Map(), typed: null, sent: null, refFail: false, editing: false, awaiting: false, nav: 0, returnView: null, plain: false, filter: 'all', syncing: 0 }),
    taken(st, next, prev) {
      // 게시가 끝난 템플릿을 본체가 이번 읽기에서 정리했다. 정리한 그 한 번의 답에만 실려 오므로 한 번만 알린다
      const cleaned = Number(next?.removedSelectedCount);
      if (Number.isSafeInteger(cleaned) && cleaned > 0) st.live = HOME_COPY.cleaned(cleaned);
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
  /* 방이 스스로 부르는 판 읽기(열 때 · 카탈로그 알림 · 도는 동안 다시 보기). 도는 동안 만들기를 잠근다 */
  let timer = null, unsubscribe = null;
  async function reload() {
    // 닫힌 방이나 바뀐 부서의 늦은 답이 새 방에 changed()를 부르거나 셈을 음수로 만들지 않게 세대를 본다
    const my = core.gen, st = core.st;
    st.syncing += 1; changed();
    try { await core.load(); } finally { st.syncing = Math.max(0, st.syncing - 1); if (my === core.gen) changed(); }
  }
  function stopTimer() { if (timer) { clearTimer(timer); timer = null; } }
  function schedule(running) {
    stopTimer();
    const st = core.st;
    if (!(running || st.stale) || !st.departmentId || hidden()) return;
    // 만드는 동안의 다시 보기는 만들기가 이미 잠겨 있어 읽는 셈(syncing)을 올리지 않는다. 판이 그대로면 장면도 그대로라 미리보기와 칸을 다시 짓지 않는다.
    // 저장 뒤 새 판을 읽지 못한 복구 읽기(stale)는 만들기를 잠그고 읽는다
    timer = setTimer(() => { timer = null; if (hidden()) return; if (running && !core.st.stale) void core.load(); else void reload(); }, 1500);
  }
  function unsub() { if (unsubscribe) { try { unsubscribe(); } catch { /* 이미 끊겼다 */ } unsubscribe = null; } }
  /* 본체가 카탈로그를 뒤에서 새로 읽어 바뀌었다고 알리면 판을 다시 읽는다 */
  function listen() {
    unsub();
    const on = opts.api?.onHomepageCatalog;
    if (typeof on !== 'function') return;
    try { const off = on(() => { if (core.st.departmentId && !hidden()) void reload(); }); unsubscribe = typeof off === 'function' ? off : null; } catch { unsubscribe = null; }
  }
  function open(departmentId) { stopTimer(); core.close(); core.st.departmentId = departmentId; listen(); void reload(); changed(); }
  function close() { stopTimer(); unsub(); core.close(); }
  /* 쓰기 답에 실려 온 정리 수(removedSelectedCount)를 성공 문구 뒤에 잇는다. 문구도 정리도 없으면 판 읽기가 둔 알림을 그대로 둔다 */
  const cleanedOf = r => { const n = Number(r?.removedSelectedCount); return Number.isSafeInteger(n) && n > 0 ? n : 0; };
  const withCleaned = said => r => {
    const text = typeof said === 'function' ? said(r) : said, n = cleanedOf(r);
    return n ? (text ? `${text} ${HOME_COPY.cleaned(n)}` : HOME_COPY.cleaned(n)) : text || core.st.live;
  };
  /* 실패한 답에도 정리 수가 실려 왔으면 실패 안내 뒤에 잇는다 */
  function failCleaned(res, my, action) {
    const n = cleanedOf(res);
    if (my === core.gen && res && res.ok === false && n) core.tell(`${homeCodeSay(res.code, action, res)} ${HOME_COPY.cleaned(n)}`);
  }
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
  async function saveAbout(my, held = null, seen = null) {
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
    // 처음 회원이면 화면에 보이던 추천을 함께 보내 첫 저장에서 그대로 남긴다
    if (st.snap?.fresh === true) args.expectedReferenceIds = homeSelected(st.snap);
    const res = await core.act('about-save', args, withCleaned('목적을 저장했습니다.'), held);
    if (!core.okNow(res, my)) return '';
    if (seen) { seen.saved = true; seen.removed += cleanedOf(res); }
    // 저장한 값을 다시 읽지 못했으면 적은 칸을 그대로 보인다. 기다리는 동안 새로 적은 칸은 지우지 않는다
    if (!st.stale) {
      const done = Object.keys(sent).filter(k => st.about[k] === sent[k]);
      for (const k of done) delete st.about[k];
      core.clear(...done.map(k => 'hp-' + k)); changed();
    }
    return 'saved';
  }
  async function generate(my, proceed) {
    // 판을 읽는 동안에는 만들지 않는다(앞 답의 정리 알림과 겹치지 않게)
    if (core.st.syncing > 0) { core.tell('앞의 일을 하는 중입니다.'); return; }
    // 목적 저장부터 만들기까지 한 잠금이다. 사이에 바뀐 값이 있으면 다시 저장해, 화면에서 고른 것과 만드는 것이 같다
    if (!core.lock('generate')) return;
    const st = core.st, expectedBefore = homeSelected(st.snap), seen = { saved: false, removed: 0 };
    st.plain = proceed || !expectedBefore.length;
    let kept = '';
    for (let i = 0; i < 3 && kept !== 'same'; i++) {
      kept = await saveAbout(my, 'generate', seen);
      if (my !== core.gen) return;
      if (!kept) { st.plain = false; core.unlock('generate', my); return; }
    }
    if (kept !== 'same') { st.plain = false; core.tell('저장한 목적을 다시 확인하지 못했습니다. 잠시 뒤 다시 눌러 주세요.'); core.unlock('generate', my); return; }
    // 목적을 저장하는 사이 본체가 끝난 템플릿을 정리했거나 선택이 바뀌었다. 사람이 보지 못한 선택으로 만들지 않고 멈춰 알린다
    if (!proceed && seen.saved) {
      const now = homeSelected(st.snap), moved = now.length !== expectedBefore.length || now.some(k => !expectedBefore.includes(k));
      if (seen.removed > 0 || moved) {
        st.plain = false;
        // 2·3단계 위 줄에서 눌렀어도 바뀐 선택을 눈으로 확인하고 다시 누를 수 있게 1단계로 간다
        goStart(); core.tell(seen.removed > 0 ? HOME_COPY.removed(seen.removed) : homeCodeSay('SELECTION_CHANGED'));
        core.unlock('generate', my); return;
      }
    }
    Object.assign(st, { refFail: false, editing: false, awaiting: true });
    // 화면이 보던 고른 번호를 함께 보낸다. 본체가 그사이 바뀐 선택이나 끝난 템플릿을 찾으면 만들지 않고 알린다
    const res = await core.act('generate', { ...(proceed ? { proceedWithoutReferences: true } : {}), expectedReferenceIds: expectedBefore }, r => (r.queued ? '초안 만들기를 시작했습니다.' : '초안 2개를 만들었습니다.'), 'generate');
    if (my !== core.gen) return;
    if (res?.ok !== true) { st.awaiting = false; st.plain = false; }
    if (res?.code === 'TEMPLATES_REMOVED') core.tell(homeCodeSay(res.code, 'generate', res));
    if (res && res.ok === false && ['REFERENCES_FAILED', 'NO_REFERENCES'].includes(res.code)) { st.refFail = true; goStart(); }
    // 선택이 정리되거나 바뀌어 멈췄으면 고른 목록이 있는 1단계로 가서 확인하고 다시 누르게 한다
    if (res && res.ok === false && ['TEMPLATES_REMOVED', 'SELECTION_CHANGED', 'ROLLBACK_LIMIT_EXCEEDED', 'CATALOG_OFFLINE'].includes(res.code)) { goStart(); changed(); }
    core.unlock('generate', my);
  }
  /* 설정(1단계)으로 간다. 돌아갈 단계를 기억해 둔다 */
  function goStart() { const st = core.st, now = viewNow(); if (now !== 'start') st.returnView = now; st.view = 'start'; }
  /* 직접 넣은 주소 하나를 켜고 끈다. 고른 템플릿과 합쳐 네 개까지다 */
  async function toggle(key) {
    const st = core.st, now = homeSelected(st.snap);
    if (!homeSources(st.snap).own.some(s => s.key === key)) return;
    const off = now.includes(key);
    // 공동 템플릿과 직접 주소를 합쳐 4개다
    if (!off && now.length >= HOME_LIMIT.selected) { core.tell('참고 디자인은 4개까지 고를 수 있습니다. 하나를 빼고 다시 골라 주세요.'); return; }
    const my = core.gen, res = await core.act('references-select', { referenceIds: off ? now.filter(k => k !== key) : [...now, key] }, withCleaned(off ? '이 사이트를 뺐습니다.' : '이 사이트를 골랐습니다.'));
    failCleaned(res, my, 'references-select');
  }
  /* 공동 템플릿 하나를 고르고 뺀다. 빼기는 롤백 직후의 5~8개에서도 하나씩 줄일 수 있다 */
  async function pick(id) {
    const st = core.st, now = homeSelected(st.snap), cat = homeCatalog(st.snap, st.filter);
    if (!homeIsTemplate(id) || !(now.includes(id) || [...cat.cards, ...cat.kept].some(t => t.id === id))) return;
    const off = now.includes(id);
    if (!off && now.length >= HOME_LIMIT.selected) { core.tell(homeCodeSay('LIMIT_EXCEEDED')); return; }
    const my = core.gen, res = await core.act('references-select', { referenceIds: off ? now.filter(k => k !== id) : [...now, id] }, withCleaned(''));
    failCleaned(res, my, 'references-select');
  }

  const room = {
    get departmentId() { return core.st.departmentId; },
    open, close, reset: close, dispose: close, reload, busy: () => core.st.busy,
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
      if (['hp-type', 'hp-about-save', 'hp-filter', 'hp-tpl', 'hp-pending-clear', 'hp-recommend', 'hp-refresh', 'hp-ref', 'hp-source-add', 'hp-source-remove'].includes(a)) st.editing = true;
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
        // 1단계: 추천 디자인 템플릿
        case 'hp-filter': if (HOME_FILTERS.some(([k]) => k === arg)) { st.filter = arg; changed(); } return true;
        case 'hp-tpl': await pick(arg); return true;
        case 'hp-pending-clear': {
          const now = homeSelected(st.snap), wait = homeCatalog(st.snap, st.filter).pending;
          if (wait.length) failCleaned(await core.act('references-select', { referenceIds: now.filter(k => !wait.includes(k)) }, withCleaned('')), my, 'references-select');
          return true;
        }
        case 'hp-recommend': await core.act('recommended-apply', { siteType: st.filter }, withCleaned('')); return true;
        case 'hp-refresh': {
          // 서버 최신 목록을 받았는지, 받아 둔 목록을 계속 보이는지 알린다. 실패는 core가 homeCodeSay(code, 'catalog-refresh')로 알린다
          const res = await core.act('catalog-refresh', {}, withCleaned(r => (r.catalogState === 'live' || core.st.snap?.catalogState === 'live' ? HOME_REFRESHED : HOME_REFRESH_OFFLINE)));
          failCleaned(res, my, 'catalog-refresh');
          return true;
        }
        case 'hp-ref': await toggle(arg); return true;
        case 'hp-source-add': {
          const sent = { ...st.source }, url = str(st.source.url).trim(), label = oneLine(st.source.label);
          if (looksSecret(url) || looksSecret(label)) { core.tell(homeCodeSay('SECRET_DETECTED')); return true; }
          if (!homeSourceOk(url)) { core.tell('주소는 https://로 시작하는 공개 홈페이지 주소로 적어 주세요.'); return true; }
          if (count(label) > HOME_LIMIT.label) { core.tell('이름은 80자까지 쓸 수 있습니다.'); return true; }
          const expect = st.snap?.fresh === true ? { expectedReferenceIds: homeSelected(st.snap) } : {};
          const res = await core.act('source-add', { ...(label ? { url, label } : { url }), ...expect },
            withCleaned(r => (r.selected ? '참고 사이트를 넣고 골랐습니다.' : '참고 사이트를 넣었습니다. 이미 4개를 골라 두어 선택하지는 않았습니다.')));
          if (core.okNow(res, my)) {
            const done = ['url', 'label'].filter(k => st.source[k] === sent[k]);
            for (const k of done) delete st.source[k];
            core.clear(...done.map(k => 'hp-' + k)); changed();
          }
          return true;
        }
        case 'hp-source-remove': if (homeSources(st.snap).own.some(s => s.key === arg)) await core.act('source-remove', { id: arg }, withCleaned('참고 사이트를 뺐습니다.')); return true;
        // 참고 사이트 열기: 번호만 보낸다. 주소는 본체가 목록에서 다시 꺼내 등록한 참고 사이트일 때만 기본 브라우저로 연다(notice-link.cjs)
        // 주소 열기는 기록을 바꾸지 않아 장면의 busy에 싣지 않는다(초점과 보던 자리가 그대로다). 결과는 목록 바로 아래에 보이고, 거듭 누르면 앞의 답을 기다린다
        case 'hp-source-open': {
          if (!homeSources(st.snap).own.some(s => s.key === arg && s.canOpen)) return true;
          // 여는 중에 다른 사이트를 누르면 보내지 않고 목록 아래에 기다려 달라는 글을 둔다(Fable 다시 검수 FA1)
          if (st.busy === 'source-open') { if (arg !== st.opening) { st.live = LINK_WAIT_SAY; st.near = { at: arg, text: st.live }; changed(); } return true; }
          st.opening = arg;
          await core.act('source-open', { id: arg }, '참고 사이트를 브라우저에서 열었습니다.');
          st.opening = '';
          if (my === core.gen) { st.near = st.live ? { at: arg, text: st.live } : null; changed(); }
          return true;
        }
        case 'hp-generate': await generate(my, false); return true;
        case 'hp-generate-plain': await generate(my, true); return true;
        // 2단계: 초안 비교와 선택
        case 'hp-zoom': if (['A', 'B', ''].includes(arg)) { st.zoom = arg || null; changed(); } return true;
        // Solio Pick(12-09): 두 초안을 출처를 가려 1:1로 비교한다. 「이 안으로 확정」으로 completed와 winnerId가 왔을 때만 hp-select로 잇는다
        case 'hp-pick': {
          const runId = st.snap?.draftRun?.id, dept = st.departmentId, cands = candidatesFromHomepage(homeDrafts(st.snap));
          if (st.busy || !runId || cands.length < 2) return true;
          blindPick({ domain: 'design_visual', candidates: cands, onConfirm: out => {
            if (out?.status !== 'completed' || !out.winnerId || !out.sourceKey || core.st.snap?.draftRun?.id !== runId || core.st.departmentId !== dept) return;
            void room.handle({ act: 'hp-select', arg: out.sourceKey });
          }, onAuthClosed: msg => core.tell(msg) });
          return true;
        }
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
      if (stage !== 'ready') { schedule(false); return { ...base, stage, say: homeHeadline(s), syncing: st.syncing > 0 }; }
      const view = viewNow(), // 맡긴 수정의 결과를 확인할 때까지는 고치는 중이다
        doing = homeDoing(s, task, st.busy) || (st.sent !== null ? 'revise' : ''), drafts = homeDrafts(s), rev = homeRevision(s);
      schedule(homeRunning(s, task) || (st.sent !== null && !st.busy));
      const code = !doing && s.lastError?.code ? s.lastError.code : '';
      // 읽는 셈은 만들기를 누를 수 있을 때만 장면에 싣는다. 만드는 동안에는 이미 잠겨 있어 실으면 1.5초 다시 보기마다 미리보기와 칸을 다시 짓는다
      const out = { ...base, busy: base.busy === 'source-open' ? null : base.busy, liveAt: st.live && st.near?.text === st.live ? st.near.at : '', stage, view, doing, syncing: !doing && st.syncing > 0, say: homeHeadline(s, { view, doing, plain: st.plain }), error: code ? homeCodeSay(code) : s.broken ? homeCodeSay('BROKEN') : '',
        steps: HOME_STEPS.map(([key, label], i) => ({ key, no: String(i + 1).padStart(2, '0'), label, now: key === view, off: !homeViewOk(s, key) })), hasDrafts: drafts.length === 2 };
      if (view === 'start') {
        const mine = s.list?.about || {}, refs = homeSources(s), b = s.brand, crawl = homeCrawl(s.lastCrawl?.crawled);
        out.start = { plan: s.plan?.ready === true, brand: b ? { name: str(b.brandName) || str(b.name), colors: ['primary', 'secondary', 'accent', 'surface', 'ink'].map(k => str(b.palette?.[k])).filter(c => /^#[0-9a-f]{6}$/i.test(c)) } : null,
          plainRun: st.plain || !refs.count, mixed: refs.owned > 0, siteType: st.about.siteType ?? (str(mine.siteType) || 'brand'), goal: st.about.goal ?? str(mine.goal), pagesNote: st.about.pagesNote ?? str(mine.pagesNote), ...refs, url: str(st.source.url), label: str(st.source.label),
          catalog: homeCatalog(s, st.filter), goLabel: homeGoLabel(s),
          failed: !doing && (st.refFail || code === 'REFERENCES_FAILED') ? crawl.failed : [], plain: !doing && (st.refFail || code === 'REFERENCES_FAILED' || !refs.count) };
      } else if (view === 'choose') {
        const crawl = homeCrawl(s.draftRun?.crawled), c = s.list?.chosen;
        out.choose = { line: homeCrawlLine(crawl, s.draftRun?.basis, s.draftRun?.templates), failed: crawl.failed, zoom: st.zoom, device: st.device, chosen: c && c.runId === s.draftRun?.id ? c.draftId : null, drafts, blind: Boolean(s.draftRun?.id) && candidatesFromHomepage(drafts).length >= 2 && blindOn() };
      } else {
        out.revise = { ...rev, device: st.device, canSave: s.canSave === true, revisions: homeRevisions(s), request: str(st.instructions.get(askKey())), locked: doing === 'revise' || st.sent !== null };
      }
      return out;
    },
  };
  return room;
}
