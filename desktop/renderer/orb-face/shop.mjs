// 내 가게 방과 가게 직원(봇, 전화), 더보기의 동작.
// 조립: ../orb-face.mjs
import { SETUP_ROOMS, SETUP_WINDOWS, SHOP, LEDGER, WORK, SOLIO_SEAT } from '../solio-places.mjs';
import { buildShop } from '../solio-shop-view.mjs';
import { botFailSay, placeOf as botPlaceOf, BOT_CONSENT, BOT_TEXT } from '../solio-bots-model.mjs';
import { callsFailSay, callsJournalRow, CALLS_CONSENT } from '../solio-calls-model.mjs';
import { COLLECT_FEATURES } from '../solio-collect-model.mjs';
import { stdReply } from '../solio-std-view.mjs';

export function installShop(core) {
  const { view, options, now, readApi } = core;

  /* 정해진 때에 솔리오가 스스로 하는 일의 부탁(켜기, 끄기, 자리 바꾸기, 원문 열기, 넘기기와 되돌리기). 본체가 적은 뒤의 판을 다시 읽고 답한다.
     부탁에는 지금 계정으로 읽은 판의 열쇠를 함께 보낸다. 계정이 바뀐 뒤 늦게 닿은 부탁은 본체가 거절한다 */
  function botAct(p, still) {
    if (!core.botsReadApi || typeof core.botsReadApi.act !== 'function') return { ok: false, note: botFailSay('') };
    const key = core.extraOf('bots', core.machine.read())?.key;
    return Promise.resolve().then(() => core.botsReadApi.act({ ...p, key })).catch(() => null).then(async r => {
      if (!still()) return { stale: true };
      if (p.type !== 'source' || r?.ok !== true) await core.extraRead('bots');
      if (r?.ok !== true) return { ok: false, note: botFailSay(r?.code) };
      return { ok: true, note: p.type === 'source' ? BOT_TEXT.opened : '', say: p.type === 'on' ? BOT_TEXT.onSaid : '' };
    });
  }
  /* 솔리오 표준의 기능에 시키신 일. 본체는 던지지 않고 늘 얼굴로 답한다(solio-std-view.mjs의 stdReply가 말로 옮긴다).
     되돌릴 수 없는 것(새로 시작)은 누르시기 전에 그 자리에서 한 번 여쭙는다. 여쭙고 있는 기능은 stdAsk가 쥔다 */
  async function stdAct(p, still) {
    const account = core.extraAccount();
    if (p.ask === true && p.step !== 'confirm') { core.stdAsk = account && p.step !== 'cancel' ? { account, id: p.id } : null; return { ok: true }; }
    core.stdAsk = null;
    const f = core.std ? await core.std[p.do](p.id, ...(p.do === 'answer' ? [p.what] : []), p.seen) : null;
    if (still()) await core.extraRead('std');
    if (!still()) return { stale: true };
    const r = stdReply(p, f);
    if (r.open) core.oneclickRun(r.open);
    return r;
  }
  /* 「내 가게」의 그 구역. 펼치고 접는 것과 하는 중, 결과 한 줄만 쥔다. 적는 글은 화면이 쥐고 있다가 누를 때 함께 온다 */
  const freshShopBot = (account = null, open = false) => ({ account, open, busy: false, note: '', fail: false });
  function shopBotAct(what, values) {
    const account = core.extraAccount();
    if (!account || (core.shopBot.account === account && core.shopBot.busy)) return false;
    if (what === 'open' || what === 'close') { core.shopBot = freshShopBot(account, what === 'open'); core.render(); return true; }
    if (!['on', 'place', 'off'].includes(what)) return false;
    const mine = core.shopBot = freshShopBot(account, true);
    const at = what === 'off' ? null : botPlaceOf({ sido: values?.['bot.sido'], sigungu: values?.['bot.sigungu'] });
    if (at && !at.ok) { mine.note = at.note; mine.fail = true; core.render(); return true; }
    mine.busy = true;
    core.render();
    const still = () => !core.disposed && core.shopBot === mine && core.extraAccount() === account;
    void Promise.resolve(botAct({ type: what, ...(at ? { sido: at.sido, sigungu: at.sigungu } : {}), ...(what === 'on' ? { consent: BOT_CONSENT } : {}) }, still)).then(r => {
      if (!still()) return;
      mine.busy = false;
      if (r?.ok === true) core.shopBot = freshShopBot(account); else { mine.note = r?.note || botFailSay(''); mine.fail = true; }
      core.render();
    });
    return true;
  }
  /* 「내 가게」의 「전화 문의」 구역(12-19 3판). 펼치고 접는 것과 하는 중, 결과 한 줄만 쥔다.
     켜고 끄기에는 지금 계정으로 읽은 판의 열쇠를 함께 보낸다. 계정이 바뀐 뒤 늦게 닿은 부탁은 본체가 거절한다 */
  const freshShopCalls = (account = null, open = false) => ({ account, open, busy: false, note: '', fail: false });
  function shopCallsAct(what) {
    const account = core.extraAccount();
    if (!account || (core.shopCalls.account === account && core.shopCalls.busy)) return false;
    if (what === 'open' || what === 'close') { core.shopCalls = freshShopCalls(account, what === 'open'); core.render(); return true; }
    if (!['on', 'off'].includes(what) || !core.callsReadApi || typeof core.callsReadApi.act !== 'function') return false;
    const key = core.extraOf('calls', core.machine.read())?.key;
    const mine = core.shopCalls = freshShopCalls(account, true);
    mine.busy = true;
    core.render();
    const still = () => !core.disposed && core.shopCalls === mine && core.extraAccount() === account;
    // 계정이 바뀌거나 로그아웃해 결과를 버릴 때도 하는 중 표시는 풀어 둔다. 남으면 그 계정으로 돌아와도 켜고 끄기를 모두 거절한다
    const drop = () => { if (core.shopCalls === mine) core.shopCalls = freshShopCalls(); };
    void Promise.resolve().then(() => core.callsReadApi.act({ type: what, key, ...(what === 'on' ? { consent: CALLS_CONSENT } : {}) })).catch(() => null).then(async r => {
      if (!still()) return drop();
      await core.extraRead('calls');
      if (!still()) return drop();
      mine.busy = false;
      if (r?.ok === true) core.shopCalls = freshShopCalls(account); else { mine.note = callsFailSay(r?.code); mine.fail = true; }
      core.render();
    });
    return true;
  }
  /* 뒤 회차가 한 통 이상 받아쓰고 끝났으면 영업 봇 일지에 한 줄. 같은 회차는 같은 때라 한 번만 적힌다 */
  function callsJournal(account, snap) {
    const row = callsJournalRow(snap);
    if (row && account) core.officeNote(account, row);
  }
  /* 내 가게 정보 저장. 고친 칸만 보내면 본체가 지금 정본에 합친다. 저장했거나 판이 어긋났으면 새 판을 다시 읽는다 */
  function canonSaveAct(p, still) {
    const api = options.solioCanon;
    if (!api || typeof api.save !== 'function') return { ok: false, code: 'NOT_AVAILABLE' };
    return Promise.resolve().then(() => api.save(p)).catch(() => null).then(async r => {
      if (still() && (r?.ok === true || r?.code === 'VERSION_CONFLICT')) await core.extraRead('canon');
      return r || { ok: false };
    });
  }
  /* 상태줄의 「다시 읽기」: 목록의 원천을 모두 다시 읽는다 */
  function listReread() {
    core.todoReload();
    core.refreshOps();
    core.refreshAgendaToday();
    for (const k of ['std', 'canon', 'collect', 'money', 'bots', 'calls']) void core.extraRead(k);
    void core.deskRead({ again: true });
    return true;
  }
  /* ── 내 가게(한 목록 설계 4-2 판 2, solio-shop-view.mjs) ──
     shopArg: 마지막으로 누른 단추, shopRoom: 그 단추가 연 방. 그 방에서 돌아오면 초점을 그 단추에 둔다. shopFeeds: 「모은 자료」의 종류별 수를 세는 네 엔진의 판이다 */
  core.shopArg = ''; core.shopRoom = '';
  /* 내 가게 단추가 방을 여는 동안만 참이다. 다른 길(알림함, 처음 안내, 오늘의 줄)이 내 가게 안의 방을 열면 단추 기억을 버린다(카본 판 2 후속 B1) */
  core.shopOpening = false;
  const shopFeeds = { account: null, feeds: {}, seq: 0 };
  function shopReset() { core.shopArg = ''; core.shopRoom = ''; core.shopCalls = freshShopCalls(); Object.assign(shopFeeds, { account: null, feeds: {}, seq: shopFeeds.seq + 1 }); }
  function shopFeedRead() {
    const account = core.extraAccount(), api = readApi.office;
    if (shopFeeds.account !== account) Object.assign(shopFeeds, { account, feeds: {}, seq: shopFeeds.seq + 1 });
    if (!account || typeof api?.featureSnapshot !== 'function') return;
    const my = ++shopFeeds.seq;
    void Promise.all(COLLECT_FEATURES.map(f => Promise.resolve().then(() => api.featureSnapshot(f, SOLIO_SEAT)).catch(() => null))).then(got => {
      if (core.disposed || my !== shopFeeds.seq || core.extraAccount() !== account) return;
      // 다시 읽다 실패한 판은 앞에 읽은 판을 그대로 둔다
      COLLECT_FEATURES.forEach((f, i) => { if (got[i] && typeof got[i] === 'object' && got[i].ok !== false) shopFeeds.feeds[f] = got[i]; });
      core.render();
    });
  }
  function shopRead() {
    // 모은 자료의 네 엔진 판(shopFeedRead)은 수집기 판 읽기가 답한 뒤 그 길에서 읽는다. 여기서 또 부르면 같은 판을 두 번 읽고 앞 답을 버린다(GPT 판 2 GB2)
    // 「지금 받을 돈」은 주문과 매출 관리를 한 줄에서 말하므로 둘을 같은 때에 다시 읽는다
    for (const k of ['canon', 'collect', 'money', 'bots', 'calls']) void core.extraRead(k);
    if (!core.shopBot.busy) core.shopBot = freshShopBot();
    if (!core.shopCalls.busy) core.shopCalls = freshShopCalls();
    core.syncRead('bizplan', { again: true });
    core.refreshOps();
  }
  /* 맡기기 요청서가 옮길 내 가게 정보(내 가게 장면과 같은 판). 정본 읽기 길이 서기 전에 불려도 깨지지 않게 감싼다 */
  function handCanon() {
    try {
      const state = core.machine.read(), acct = state.accountKey, c = core.extra.canon;
      if (!core.canonReadApi) return { state: 'ready', doc: null };
      if (!acct || c.account !== acct || !c.got) return { state: 'loading', doc: null };
      if (c.got === 'failed') return { state: 'failed', doc: null };
      const snap = core.extraOf('canon', state);
      return { state: 'ready', doc: snap && typeof snap.canon === 'object' ? snap.canon : null };
    } catch { return { state: 'loading', doc: null }; }
  }
  /* 맡기기의 「충전하기」: 같은 내 가게 안에서 요금제 구역을 펼쳐 맨 위로 올리고 그 구역의 「접기」에 초점을 둔다(충전은 요금제 카드에 있다) */
  function handCharge() {
    if (!core.planCtl.openCard()) return false;
    core.shopReveal = { key: 'plan', seq: (core.shopReveal?.seq || 0) + 1, at: now() };
    core.focus('shop-arg:plan:fold');
    core.render();
    return true;
  }
  function shopScene(state) {
    const acct = state.accountKey, canon = core.extra.canon, col = core.extra.collect;
    return buildShop({
      canon: { state: !core.canonReadApi ? 'ready' : canon.account !== acct || !canon.got ? 'loading' : canon.got === 'failed' ? 'failed' : 'ready', snap: core.extraOf('canon', state) },
      collect: { state: !core.collectReadApi ? 'none' : col.account !== acct || !col.got ? 'loading' : col.got === 'none' ? 'none' : col.got === 'failed' ? 'failed' : 'ready', snap: core.extraOf('collect', state), feeds: shopFeeds.account === acct ? shopFeeds.feeds : {} },
      bots: { snap: core.extraOf('bots', state), form: core.shopBot.account === acct ? { open: core.shopBot.open, busy: core.shopBot.busy, note: core.shopBot.note, fail: core.shopBot.fail } : null },
      calls: { snap: core.extraOf('calls', state), form: core.shopCalls.account === acct ? { open: core.shopCalls.open, busy: core.shopCalls.busy, note: core.shopCalls.note, fail: core.shopCalls.fail } : null },
      ops: core.opsUsable() ? { data: core.opsData, state: core.opsData ? 'ready' : core.opsStatus === 'error' ? 'failed' : 'loading', mail: core.estimateOn() } : { state: 'none' },
      bizplan: !readApi.bizplan ? {} : core.reads.bizplan.account === acct ? core.reads.bizplan.result : null,
      plan: core.planCtl.scene(core.extraOf('bots', state)), hand: core.handCtl.scene(), tax: core.taxCtl.shopSections(), reveal: core.shopReveal && now() - core.shopReveal.at < 5000 ? core.shopReveal : null, money: { state: core.moneyStateOf(acct), snap: core.extraOf('money', state) },
      can: { motif: core.motifable(state), export: core.exportable(state), revenue: core.revenueOn(state) }, now: now(),
    });
  }
  function shopAct(payload) {
    const state = core.machine.read(), arg = typeof payload === 'string' ? payload : payload?.arg;
    if (core.disposed || core.clientMode() !== 'app' || core.space !== 'solio' || !core.memberShown(state) || !state.accountKey || typeof arg !== 'string') return false;
    if (core.prog !== SHOP || core.todo.open || core.aside || core.inbox.open) return false;
    if (arg.startsWith('bot:')) return shopBotAct(arg.slice(4), payload?.values);
    if (arg.startsWith('calls:')) return shopCallsAct(arg.slice(6));
    if (arg.startsWith('plan:')) return core.planCtl.act(arg);
    if (arg.startsWith('tax:') && !arg.startsWith('tax:page:')) return core.taxCtl.shopAct(arg, payload?.values);
    // 맡기기의 「충전하기」는 같은 내 가게 안의 요금제 구역(충전)으로 잇고, 요청서의 「고치기」(hand:field:)는 아래 방 열기 길로 간다
    if (arg === 'hand:charge') return handCharge();
    if (arg.startsWith('hand:') && !arg.startsWith('hand:field:')) return core.handCtl.act(arg);
    // 지원사업 찾기의 찾는 때: 사무실의 기획 봇을 연다(업무 강도가 찾는 때를 정한다)
    if (arg === 'office:grant') return core.officeOpenBot('grant');
    const was = core.shopArg, wasRoom = core.shopRoom;
    core.shopArg = arg;
    let ok = false;
    core.shopOpening = true;
    try { ok = shopTarget(arg); } finally { core.shopOpening = false; }
    // 그 단추가 연 내 가게 안의 방을 함께 적는다. 다른 길로 온 방에서 돌아오면 옛 단추로 초점을 옮기지 않는다(카본 판 2 B2)
    if (!ok) { core.shopArg = was; core.shopRoom = wasRoom; } else core.shopRoom = SETUP_ROOMS.includes(core.prog) || core.prog === LEDGER || core.prog === WORK ? core.prog : '';
    return ok;
  }
  function shopTarget(arg) {
    if (arg === 'retry') { void core.extraRead('canon'); return true; }
    if (arg === 'collect') return core.openCollect();
    if (arg === 'work') return core.openWork();
    if (arg === 'work:new') return core.openWork({ tab: 'orders', id: 'new' });
    // 가게 돈의 두 줄: 받을 돈은 그 주문을, 예상 잔액은 돈 탭의 그 자리를 바로 연다
    if (arg === 'work:owed') return core.openWork({ tab: 'orders', id: core.opsData?.money?.owed?.id || '' });
    if (arg === 'work:cash') return core.openWork({ tab: 'money', id: 'cash' });
    if (arg.startsWith('tax:page:')) return core.taxCtl.shopAct(arg);
    if (arg === 'estimate') return core.openEstimate();
    if (arg === 'revenue') return view.openRevenue?.() === true;
    if (arg === 'review') return core.roomGo('bizplan') === true;
    if (arg.startsWith('field:')) return core.openCanonAt(arg);
    // 맡기기 요청서의 칸 고치기: 내 가게 정보의 그 칸을 연다. 돌아오면 초점은 누른 그 「고치기」로 간다
    if (arg.startsWith('hand:field:')) return core.openCanonAt(arg.slice(5));
    const key = arg.startsWith('room:') ? arg.slice(5) : '';
    return (SETUP_ROOMS.includes(key) || SETUP_WINDOWS.includes(key) || key === LEDGER) && core.roomGo(key) === true;
  }
  /* 오늘의 줄 단추와 직접 챙길 것의 단추. 열리지 않으면 그 자리에 이유 한 줄을 남긴다 */
  function todayRunAct(run) {
    core.todayNote = '';
    const ok = core.oneclickRun(run) === true;
    if (!ok) { if (!core.todayNote) core.todayNote = core.TODAY_NOTE.cant; core.render(); }
    return ok;
  }
  /* 더 보기의 줄(한 목록 설계 4-3). 누르면 그곳이 지금 하던 그대로 열린다. 줄을 기억해 두었다가 돌아오면 초점을 그 줄에 둔다 */
  core.moreRow = '';
  function moreAct(arg) {
    const state = core.machine.read();
    if (core.disposed || core.clientMode() !== 'app' || core.space !== 'solio' || !core.memberShown(state) || !state.accountKey) return false;
    if (core.prog !== 'more' || core.todo.open || core.aside || core.inbox.open) return false;
    if (arg === 'palette') return view?.openPalette?.() === true;
    const was = core.moreRow;
    core.moreRow = arg;
    const ok = moreTarget(arg);
    if (!ok) core.moreRow = was;
    core.render();
    return ok;
  }
  /* 더 보기의 한 줄이 여는 곳. 줄과 Ctrl K의 「더 보기」 구역이 같은 길을 쓴다 */
  function moreTarget(key) {
    if (key === 'inbox') return core.inboxOpen() === true;
    if (key === 'calm') return core.openCalm() === true;
    return ['shortform', 'office', 'books', 'community', 'settings', 'account'].includes(key) && core.roomGo(key) === true;
  }
  /* 솔리오 치프의 결과물 방 이동 전용 경로(공용 oneclickRun 'office-feature'는 건드리지 않는다):
     1) 요청한 바로 그 부서에 그 기능 방을 열 수 있는지 먼저 본다. 못 열면 방 전환 · 부서 더하기 칸 · 창 닫기 없이 거짓이다
     2) 사무실 방으로 다른 방에 돌리지 않고(strict) 옮긴 뒤, 그 부서(strictDept)의 기능 방이 실제로 열렸을 때만 치프 창을 닫고 참이다 */
  function openChiefFeature(cap, dept) {
    if (!core.office.canOpenFeature(cap, dept)) return false;
    if (!core.roomGo('office', { keepFocus: true, strict: true })) return false;
    if (core.office.openFeature(cap, dept, { strictDept: true }) !== true) { core.render(); return false; }
    core.talkShut();
    view.closeChief?.();
    return true;
  }
  /* 커뮤니티에서 사무실(규칙 확인 · 부서 만들기)로 넘어가는 전용 비동기 경로:
     1) stillValid 함수를 필수로 받고 위치 서명 + navSeq + 계정을 앞뒤로 대조한다.
     2) 사무실 판이 준비되지 않았거나 정기 읽기가 진행 중이면 공용 syncRead('office', { again: true, force: true })로 앞선 읽기를 끊고 최신 판을 받아 반영한다.
     3) 실제로 대상 부서 규칙 방(탭 · 파일 포함)이나 부서 더하기 칸이 열렸을 때만 true를 돌려준다 */
  async function communityOpenOffice(req = null) {
    const stillValid = req?.stillValid;
    if (!req || typeof req !== 'object' || typeof stillValid !== 'function') return false;
    const validNow = () => { try { return stillValid() === true; } catch { return false; } };
    const state = core.machine.read();
    const account = core.memberShown(state) && state.accountKey ? state.accountKey : null;
    if (core.disposed || core.clientMode() !== 'app' || core.space !== 'solio' || !account || core.busyAction !== null || !validNow()) return false;
    const isRules = req.kind === 'rules', isAdd = req.kind === 'add';
    const deptId = isRules && typeof req.deptId === 'string' ? req.deptId : '';
    if (!isAdd && !(isRules && deptId)) return false;
    const readyNow = () => {
      const hasOffice = core.programsFor(core.machine.read(), core.readScenes(core.machine.read())).some(p => p.key === 'office');
      if (!hasOffice) return false;
      return isAdd ? true : core.office.canOpenFeature('employee-rules', deptId);
    };
    const locSig = () => JSON.stringify([core.space, core.clientMode(), core.prog, core.todo.open, core.aside, core.inbox.open, core.switchOpen, core.busyAction]);
    const myNav = core.navSeq, startLoc = locSig();
    const alive = () => !core.disposed && core.machine.read().accountKey === account && core.navSeq === myNav && locSig() === startLoc && validNow();
    if ((!readyNow() || core.reads.office.loading) && readApi.office && core.solioReadable(core.machine.read())) {
      await core.syncRead('office', { again: true, force: true });
    }
    if (!alive() || !readyNow()) return false;
    if (isRules) {
      const opts = { strictDept: true, preserveDraft: true, ...(req.tab ? { tab: String(req.tab) } : {}), ...(req.file ? { file: String(req.file) } : {}) };
      if (!core.office.canOpenFeature('employee-rules', deptId)) return false;
      if (!core.roomGo('office', { keepFocus: true, strict: true })) return false;
      const ok = core.office.openFeature('employee-rules', deptId, opts);
      core.render();
      return ok;
    }
    if (!core.roomGo('office', { keepFocus: true, strict: true })) return false;
    const ok = core.office.openAdd({ strict: true });
    core.render();
    return ok;
  }

  // 다른 조각이 부르는 이름
  Object.assign(core, {
    botAct, stdAct, freshShopBot, callsJournal, canonSaveAct, listReread, shopReset, shopFeedRead, shopRead, handCanon, shopScene, shopAct,
    todayRunAct, moreAct, moreTarget, openChiefFeature, communityOpenOffice,
  });

  // 다리를 잇고 하위 화면이나 조종기를 세우는 문장. 모든 조각의 이름이 실린 뒤 원래 차례로 돈다
  return function init() {
    core.shopBot = freshShopBot();
    core.shopCalls = freshShopCalls();
    core.stdAsk = null;
  };
}
