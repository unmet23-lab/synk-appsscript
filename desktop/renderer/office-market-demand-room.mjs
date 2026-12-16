/* 기획부 「시장 수요 조사관」 작업 화면의 상태와 동작(화면 연결 12-03).
   api: window.synkDesktop.office(featureSnapshot, featureAction). 동작은 preload의 officeMarketDemandArgs가 받는 것만 보낸다:
   set-countries {countries(0~5개)}, run {recoverCorrupt?}, recover {}, gap-check {slot, planFingerprint?}, open {revision, country, seriesId, operand?}.
   한 번에 한 동작만 보내고, 방을 닫거나 계정이 바뀌면 늦은 답을 버린다.
   - 손상(broken) 단계의 조사는 늘 recoverCorrupt:true로 보낸다. 복구 없이 손상 기록 위에 조사하는 길은 없다(B2-P1-8).
   - 나라 저장 중에 손님이 또 고른 나라는 저장 답이 와도 덮지 않는다(B2-P2-1).
   - 「지금 조사」를 누르면 답을 기다리는 동안 곧바로 조사 중으로 보인다(B2-P2-2).
   - 출처 칸 대조는 그 줄의 실제 값과 계획서의 실제 빈 칸(plan.gaps)으로만 보낸다. 빈 칸이 없으면 보내지 않고 그렇다고 말한다(B2-P1-7).
     빈 칸이 여럿이면 맞는 칸이 나올 때까지 차례로 대조한다(R2B2-P1-6). 답이 오는 사이 조사 판(revision)이 바뀌었으면 그 답은 버린다(R2B2-P1-7).
   - 통계 연결이 준비 중(readerReady:false)이면 나라를 고르는 즉시 저장한다. 닫았다 열어도 고른 나라가 남는다(R2B2-P1-8) */
import { MARKET_FEATURE, MARKET_MAX, MARKET_COUNTRIES, MARKET_SOURCE_GONE, marketCodeSay, marketDiffLine, marketGaps, marketGroups, marketNames, marketOpenArgs, marketPicked, marketStage, marketTitle } from './office-market-demand-model.mjs';
import { safeCall } from './office-feature-kit.mjs';
import { LINK_WAIT_SAY } from './source-link-model.mjs';

export function createMarketDemandRoom({ api = null, changed = () => {}, hidden = () => false, setTimer = globalThis.setTimeout, clearTimer = globalThis.clearTimeout } = {}) {
  const fresh = () => ({ departmentId: null, snap: null, busy: null, live: '', picked: null, open: new Set(), gaps: new Map(), misses: 0, running: false, saving: false, saveAgain: false, near: null, opening: '' });
  let st = fresh(), gen = 0, timer = null, loadSeq = 0;
  const call = (name, ...a) => safeCall(api, name, ...a);

  async function load() {
    if (!st.departmentId) return;
    const my = gen, dept = st.departmentId, seq = ++loadSeq;
    const snap = await call('featureSnapshot', MARKET_FEATURE, dept);
    if (my !== gen || st.departmentId !== dept || seq !== loadSeq) return;
    const next = snap && typeof snap === 'object' ? snap : { ok: false };
    if (next.ok === false && st.snap && st.snap.ok !== false && ++st.misses < 3) { changed(); return; }
    if (next.ok !== false) st.misses = 0;
    const before = st.snap?.latest?.snapshot?.revision ?? null, beforePlan = st.snap?.plan?.planFingerprint ?? null;
    st.snap = next;
    // 조사 판(revision)이나 사업계획서 빈 칸 지문(planFingerprint)이 바뀌면 이전 대조 결과를 비운다(3차 P1-7)
    if ((next.latest?.snapshot?.revision ?? null) !== before) { st.open = new Set(); st.gaps = new Map(); }
    else if ((next.plan?.planFingerprint ?? null) !== beforePlan) st.gaps = new Map();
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
    const my = gen, dept = st.departmentId;
    st.busy = action; st.opening = action === 'open' ? near : ''; st.live = ''; changed();
    const res = await call('featureAction', MARKET_FEATURE, dept, action, args);
    if (my !== gen || st.departmentId !== dept) return null;
    st.busy = null; st.opening = '';
    if (!res || res.ok === false) st.live = marketCodeSay(res?.code);
    else if (okText) st.live = typeof okText === 'function' ? okText(res) : okText;
    st.near = near && st.live ? { at: near, text: st.live } : null;
    await load();
    if (my !== gen || st.departmentId !== dept) return null;
    return res || { ok: false };
  }
  function schedule(running) {
    if (timer) { clearTimer(timer); timer = null; }
    if (!running || !st.departmentId || hidden()) return;
    timer = setTimer(() => { timer = null; if (!hidden()) void load(); }, 1500);
  }
  const picked = () => st.picked || marketPicked(st.snap?.countries);
  const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

  // near: 누른 단추(지금 조사 또는 손상 기록 두고 다시 조사). 나라 저장 실패와 끝났다는 글을 그 단추 바로 아래에 둔다
  async function run(recoverCorrupt, near = 'mkt-run') {
    if (st.busy || st.running) { st.live = '앞의 일을 하는 중입니다.'; changed(); return; }
    const codes = picked();
    if (!codes.length) { st.live = marketCodeSay('COUNTRIES_REQUIRED'); changed(); return; }
    const my = gen;
    // 누르는 즉시 조사 중으로 보인다. 답이 오면(성공이든 실패든) 본체 판의 단계로 돌아간다
    st.running = true; changed();
    try {
      // 고른 나라가 저장된 것과 다르면 먼저 저장한다(조사 범위는 본체의 list.json이 정한다)
      if (!same(codes, marketPicked(st.snap?.countries))) {
        const saved = await act('set-countries', { countries: marketNames(codes) }, '', near);
        if (!saved || saved.ok === false) return;
        // 저장하는 사이에 손님이 나라를 더 바꿨으면 그 고름을 둔다
        if (st.picked && same(st.picked, codes)) st.picked = null;
      }
      // 끝났다는 글(실패면 그 까닭)은 누른 단추 바로 아래에 둔다. 맨 위에 서면 그 한 줄만큼 단추가 밀려 보던 자리가 흔들린다(12-17)
      await act('run', recoverCorrupt ? { recoverCorrupt: true } : {}, r => `조사를 마쳤습니다. 자료 ${r.rows ?? 0}줄을 모았습니다.`, near);
    } finally {
      if (my === gen) { st.running = false; changed(); }
    }
  }
  /* 이 줄에 쓸 수 있는 계획서 빈 칸들(차례대로): 이미 다른 줄이 붙인 칸은 건너뛴다 */
  function gapsFor(key) {
    const taken = new Set([...st.gaps].filter(([k, g]) => k !== key && g?.ok && g.field).map(([, g]) => g.field + '#' + g.n));
    return marketGaps(st.snap?.plan).filter(g => !taken.has(g.field + '#' + g.n));
  }
  const revisionNow = () => st.snap?.latest?.snapshot?.revision ?? null;
  const planNow = () => (typeof st.snap?.plan?.planFingerprint === 'string' && /^[a-f0-9]{16}$/.test(st.snap.plan.planFingerprint) ? st.snap.plan.planFingerprint : null);
  /* 연결 준비 중에 고른 나라는 바로 저장한다. 저장하는 사이 또 고르면 끝난 뒤 한 번 더 저장한다 */
  async function persistPicked() {
    if (st.saving) { st.saveAgain = true; return; }
    const my = gen;
    st.saving = true;
    try {
      do {
        st.saveAgain = false;
        const codes = picked();
        // 마지막 나라를 해제해 0개가 된 것도 저장한다. 닫았다 열어도 0개로 남는다(3차 P1-8)
        if (same(codes, marketPicked(st.snap?.countries))) break;
        const res = await act('set-countries', { countries: marketNames(codes) }, codes.length ? '고른 나라를 저장했습니다. 연결되면 바로 조사합니다.' : '고른 나라를 모두 뺐습니다.');
        if (my !== gen || !res || res.ok === false) break;
        if (st.picked && same(st.picked, codes)) st.picked = null;
      } while (st.saveAgain && my === gen);
    } finally { if (my === gen) st.saving = false; }
  }

  return {
    get departmentId() { return st.departmentId; },
    open(departmentId) { gen += 1; if (timer) clearTimer(timer); timer = null; st = { ...fresh(), departmentId }; void load(); changed(); },
    close() { gen += 1; if (timer) clearTimer(timer); timer = null; st = fresh(); },
    reset() { gen += 1; if (timer) clearTimer(timer); timer = null; st = fresh(); },
    reload: () => load(),
    async handle(p) {
      const a = String(p?.act || ''), arg = p?.arg == null ? '' : String(p.arg);
      if (!st.departmentId) return false;
      switch (a) {
        // 나라 고르기: 1~5개. 여섯째는 막고 까닭을 말한다
        case 'mkt-country': {
          if (!MARKET_COUNTRIES.some(([, c]) => c === arg)) return true;
          const now = picked();
          if (now.includes(arg)) st.picked = now.filter(c => c !== arg);
          else if (now.length >= MARKET_MAX) { st.live = '한 번에 다섯 나라까지 고를 수 있습니다.'; changed(); return true; }
          else st.picked = [...now, arg];
          st.live = ''; changed();
          if (st.snap && st.snap.ok !== false && st.snap.readerReady !== true) await persistPicked();
          return true;
        }
        // 손상 단계에서는 어느 단추로 와도 복구 조사로 보낸다
        case 'mkt-run': await run(marketStage(st.snap) === 'broken'); return true;
        // 손상 복구: 「새로 시작」은 손상 기록을 옮겨 두고 비운다. 「두고 다시 조사」는 손상 기록 옆에 새 조사를 쓴다
        case 'mkt-recover': await act('recover', {}, r => (r.recovered ? '손상된 기록을 옮겨 두었습니다. 새로 조사할 수 있습니다.' : '옮길 손상 기록이 없었습니다.')); return true;
        case 'mkt-run-recover': await run(true, 'mkt-run-recover'); return true;
        case 'mkt-open': { const o = new Set(st.open); if (o.has(arg)) o.delete(arg); else o.add(arg); st.open = o; changed(); return true; }
        // 출처 페이지 열기: 조사 회차 · 나라 · 지표 번호와 산식의 몇째 원문인지만 보낸다. 주소는 본체가 저장된 조사에서 다시 꺼내
        // 세계은행 지표 페이지일 때만 기본 브라우저로 연다(notice-link.cjs)
        case 'mkt-src': {
          const args = marketOpenArgs(arg, revisionNow());
          const row = args && marketGroups(st.snap).flatMap(g => g.rows).find(r => r.key === args.country + '/' + args.seriesId);
          if (!args || !(args.operand === undefined ? row?.canOpen : row?.operands?.[args.operand]?.canOpen)) return true;
          const res = await act('open', args, '출처 페이지를 브라우저에서 열었습니다.', arg);
          if (res?.code === 'NOT_FOUND') { st.live = MARKET_SOURCE_GONE; st.near = { at: arg, text: st.live }; changed(); }
          return true;
        }
        // 사업계획서의 빈 [출처] 칸에 이 수치를 붙일 수 있는지 본다(본체 sourceForGap)
        case 'mkt-gap': {
          const row = marketGroups(st.snap).flatMap(g => g.rows).find(r => r.key === arg);
          if (!row?.slot) return true;
          const candidates = gapsFor(arg);
          if (!candidates.length) { const g = new Map(st.gaps); g.set(arg, { ok: false, none: true }); st.gaps = g; changed(); return true; }
          const my = gen, revision = revisionNow(), planPrint = planNow();
          let found = null, answered = false;
          for (const gap of candidates.slice(0, 20)) {
            const res = await act('gap-check', { slot: { placeholder: '[출처]', field: gap.field, n: gap.n, ...row.slot }, ...(planPrint ? { planFingerprint: planPrint } : {}) });
            // 그사이 방이 바뀌었거나 새 조사 · 바뀐 계획서로 판이 바뀌었으면 늦은 답은 버린다
            if (my !== gen || revisionNow() !== revision || planNow() !== planPrint || (res?.revision != null && revision != null && res.revision !== revision)) return true;
            if (!res || res.ok === false) return true;
            answered = true;
            if (res.attachment) { found = { gap, cite: res.attachment.cite || {} }; break; }
          }
          if (answered) {
            const g = new Map(st.gaps);
            g.set(arg, found ? { ok: true, field: found.gap.field, n: found.gap.n, quote: found.cite.quote || '', src: found.cite.src || '' } : { ok: false });
            st.gaps = g; changed();
          }
          return true;
        }
        default: return false;
      }
    },
    scene(task, { deptName = '' } = {}) {
      const s = st.snap, base0 = marketStage(s);
      const stage = st.running && base0 !== 'loading' && base0 !== 'error' ? 'run' : base0;
      schedule(stage === 'run');
      const base = { kind: MARKET_FEATURE, departmentId: st.departmentId, deptName, busy: st.busy === 'open' ? null : st.busy, live: st.live, liveAt: st.live && st.near?.text === st.live ? st.near.at : '', stage };
      if (stage === 'loading') return { ...base, say: ['읽는 중입니다.', ''] };
      if (stage === 'error') return { ...base, say: ['시장 수요 화면을 읽지 못했습니다.', '잠시 뒤 다시 열어 주세요.'] };
      const plan = s.plan || {}, codes = picked(), ready = s.readerReady === true, gaps = marketGaps(plan);
      const out = { ...base, ready,
        plan: { ready: !!plan.ready, industries: (plan.industries || []).slice(0, 6), targets: (plan.targets || []).slice(0, 6) },
        countries: MARKET_COUNTRIES.map(([name, code]) => ({ name, code, on: codes.includes(code) })), picked: codes.length,
        canRun: ready && !!plan.ready && codes.length > 0 && (!st.busy || st.busy === 'open') && !st.running };
      if (stage === 'run') return { ...out, say: [`${deptName || '기획부'} 조사관이 나라별 자료를 읽고 있습니다.`, '끝나면 원문 숫자와 추정을 나누어 이 자리에 내려놓습니다.'] };
      if (stage === 'broken') return { ...out, say: ['저장된 조사 기록이 손상되었습니다.', '새로 시작하거나, 손상 기록을 옆에 둔 채 다시 조사할 수 있습니다.'] };
      if (stage === 'start') {
        return { ...out, say: !plan.ready ? ['사업계획서에서 업종과 목표 고객을 먼저 읽습니다.', '계획서를 넣으면 고른 나라의 시장 규모와 성장률, 수요를 모읍니다.']
          : !ready ? ['숫자를 가져올 공개 통계 연결을 준비하고 있습니다.', '연결되면 고른 나라의 원문 숫자를 이 화면에서 바로 모읍니다.']
            : ['어느 나라의 시장 수요를 볼까요?', '다섯 나라까지 고르면 원문 숫자와 추정을 나누어 모읍니다.'] };
      }
      const snap = s.latest.snapshot, groups = marketGroups(s);
      const missing = groups.reduce((n, g) => n + g.rows.filter(r => r.status !== 'accepted').length, 0);
      return { ...out, say: [marketTitle(groups),
        missing ? `읽지 못했거나 보류한 자료 ${missing}개는 이유와 함께 남겼습니다.` : marketDiffLine(s)],
      at: snap.researchedAt, revision: snap.revision, diffLine: marketDiffLine(s), gapsReady: gaps.length > 0,
      groups: groups.map(g => ({ ...g, rows: g.rows.map(({ slot, ...r }) => ({ ...r, open: st.open.has(r.key), gap: st.gaps.get(r.key) || null })) })) };
    },
    busy: () => st.busy,
  };
}
