// 오늘과 방 안쪽의 장면, 화면에 넘길 장면 하나를 모으는 조각.
// 조립: ../orb-face.mjs
import { placeOf, placeTabs, placeBar, moreItems, SETUP_FIRST, SETUP_DROPPED, SHOP, LEDGER, WORK, SOLIO_SEAT } from '../solio-places.mjs';
import { TODAY_ROW_NAME, openLabel } from '../solio-today-oneclick.mjs';
import { scheduleLine, askWords, nextSlotWords, neverRan, slotOf as todaySlotOf } from '../solio-today-schedule.mjs';
import { joinStates, mailOff } from '../solio-today-list.mjs';
import { collectSetup, collectConsent, COLLECT_TEXT } from '../solio-collect-model.mjs';
import { stdMark, stdWorse } from '../solio-std-view.mjs';
import { COMPETITORS_FEATURE } from '../office-competitors-model.mjs';
import {
  buildOneclickHub, buildOneclickCockpit, buildOfficeCockpit, AXIS_TABS, CHECKUP_AXIS_PROGS, OFFICE_AXIS_PROGS, DESIGN_AXIS_PROGS,
  STATUS_ROOM, STATUS_CELLS, axisRoomOf, SUBNAV_LABEL,
} from '../solio-oneclick-hub.mjs';
import { CONTESTS_FEATURE } from '../office-contests-model.mjs';
import { buildCustomMenuScene, customSubnavOf } from '../solio-custom-menu.mjs';
import { REPLY_FEATURE, replyPending } from '../office-auto-reply-model.mjs';
import { SPACE_OF_DEST, SPACE_LABEL, SPACE_NAME, SPACE_ROOM, SPACE_ROOM_OUTSIDE, SIX_HOURS, trimmed } from './constants.mjs';

export function installRoomScene(core) {
  const { view, options, now, look, subs, readApi } = core;

  /* 본체가 보낸 「찾기」(전역 단축키, 트레이의 command-menu): 솔리오 회원 화면이면 팔레트를 연다 */
  function openPaletteFromMain() {
    const state = core.machine.read();
    if (core.disposed || core.clientMode() !== 'app' || core.space !== 'solio' || !core.memberShown(state)) return false;
    return view?.openPalette?.() === true;
  }

  /* 사무실 원클릭의 장면(설계 2.2절). 일감은 todoLive의 줄, SNS 상태 · 시스템 건강은 그 방을 볼 계정만, 방문자 분석은 볼 계정만 03에 합친다 */
  function officeCockpitOf(state, given = null) {
    if (!core.memberShown(state) || !state.accountKey) return null;
    const scenes = given?.scenes || core.readScenes(state), programs = given?.programs || core.programsFor(state, scenes);
    const has = k => programs.some(p => p.key === k);
    const live = core.todoLive(state, scenes);
    const mine = key => (readApi[key] && core.reads[key].account === state.accountKey ? core.reads[key].result : null);
    const deskList = core.desk.account === state.accountKey ? core.desk.list : [];
    const replies = deskList.filter(d => d.feature === REPLY_FEATURE).map(d => d.snap);
    const research = deskList.filter(d => d.feature !== REPLY_FEATURE);
    // 바로 가기는 실제 부서만 연다. 솔리오 자리는 부서가 아니다(메뉴 정리 2단계 3-8절)
    const firstDept = f => (deskList.find(d => d.feature === f && d.deptId !== SOLIO_SEAT)?.deptId) || null;
    // 보내기 전 초안이 있는 첫 부서. 일감 없이 초안만 남으면 오늘의 일감 줄이 그 부서의 답장 화면을 연다(아스트라 설계 검토)
    const replyDept = deskList.find(d => { try { return d.feature === REPLY_FEATURE && !!d.snap && d.snap.ok !== false && replyPending(d.snap) > 0; } catch { return false; } })?.deptId || null;
    return buildOfficeCockpit({
      todo: live ? { queue: live.queue, load: live.load } : null, autoReply: replies, replyDept,
      healthOn: has('health'), health: scenes.health, visitsOn: has('visits'), visits: scenes.visits,
      bizplan: mine('bizplan'), research, rsiOn: has('rsi'), rsi: scenes.rsi, rsiRaw: mine('rsi'),
      refreshing: { sns: !!core.officeRefresh.sns, rsi: !!core.officeRefresh.rsi },
      features: { competitors: firstDept(COMPETITORS_FEATURE), contests: firstDept(CONTESTS_FEATURE), oss: firstDept('oss') },
      sweep: core.sweepShown(state.accountKey, 'office'), firstrunDue: given?.due ?? core.firstrunDue(state), now: now(),
      otherRunning: given ? given.otherRunning ?? null : null,
      // 처음 설정(메뉴 정리 2단계 4-2절): 정본이 비었는가, 수집기 판의 꺼짐과 나라 없음. 수집은 그 다리가 있는 판에서만 붙는다
      canonEmpty: canonEmptyOf(state), collect: typeof readApi.office?.collectAct === 'function' ? collectSetup(core.extraOf('collect', state)) : null,
    });
  }
  /* 사업계획서 정본이 비었는가. 정본에 채운 칸이 하나도 없고 읽어 둔 사업계획서도 없을 때만 참이다. 판을 읽지 못했으면 거짓이다 */
  function canonEmptyOf(state) {
    const c = core.extraOf('canon', state);
    return !!c && c.ok !== false && !!c.readiness && c.readiness.percent === 0 && c.bizplanAvailable !== true;
  }
  /* 오늘의 「초안 복사」가 복사할 첫 일감 카드. 한 번에 처리 카드의 「복사」와 같은 글이다 */
  function todayCopyItem(state) {
    let live = null;
    try { live = core.todoLive(state, core.readScenes(state)); } catch { live = null; }
    for (const item of live?.queue || []) {
      const a = Array.isArray(item?.acts) ? item.acts.find(x => x && x.kind === 'copy' && typeof x.run?.copy === 'string' && x.run.copy) : null;
      if (a) return { key: item.key, text: a.run.copy };
    }
    return null;
  }
  /* 오늘 화면의 그 자리 단추(메뉴 정리 2단계 4-1절). 다리가 있고 그 줄이 그 상태일 때만 세운다. 눌러 둔 결과 한 줄은 단추가 사라져도 남는다 */
  function todayFixesOf(state, checkup, office) {
    const acct = state.accountKey;
    const st = core.todayFix.account === acct ? core.todayFix.rows : {};
    const rows = [...(Array.isArray(checkup?.rows) ? checkup.rows : []), ...(Array.isArray(office?.rows) ? office.rows : [])];
    const row = key => rows.find(r => r && r.key === key) || null;
    const out = {};
    const put = (key, id, label, more = {}) => { out[key] = { id, label, rowOpen: row(key)?.open || null, ...more }; };
    // 일감과 문의: 첫 일감 카드에 보낼 초안이 있으면 「초안 복사」
    if (row('todo')?.tone === 'warn' && typeof view.copyText === 'function' && todayCopyItem(state)) put('todo', 'copy', '초안 복사');
    // AI 구독과 비용: 사용량을 6시간 넘게 다시 읽지 못했으면 「다시 읽기」
    const at = core.sol.account === acct ? core.sol.snapshot?.check?.at : null;
    if (row('ai')?.tone === 'warn' && subs && typeof subs.check === 'function' && (core.sol.rereadFailed || typeof at !== 'number' || now() - at > SIX_HOURS)) put('ai', 'reread', '다시 읽기');
    // 사업계획서와 조사: 자료 모으기가 꺼져 있으면 「켜기」. 누르면 보내는 내용을 그 자리에서 펼치고, 확인해야 켠다.
    // 이 단추는 처음 할 일 줄의 것이라 biz 줄의 판정과 상관없이 준다. 경고인 biz 줄은 목록이 이 단추를 집어 들지 않는다(Fable 화면 검수 F4)
    const biz = row('biz');
    if (biz && biz.setup?.fixable === 'collect-on' && typeof readApi.office?.collectAct === 'function') {
      const c = collectSetup(core.extraOf('collect', state));
      put('biz', 'collect-on', COLLECT_TEXT.turnOn, st.biz?.id === 'collect-on' && st.biz.consent === true ? { consent: collectConsent(c?.fields, c?.needed === true) } : {});
    }
    // 누른 뒤의 상태(하는 중, 결과 한 줄, 실패 때 여는 곳)를 얹는다. 단추가 사라진 줄도 결과 한 줄은 남는다
    for (const [key, s] of Object.entries(st)) {
      if (!s) continue;
      const tail = { busy: s.busy === true, note: s.note || '', fail: s.fail === true, failOpen: s.failOpen || null, failLabel: s.failLabel || '' };
      if (out[key] && out[key].id === s.id) out[key] = { ...out[key], ...tail };
      else if (s.note) out[key] = { id: s.id, label: '', ...tail };
    }
    return out;
  }
  /* 오늘의 그 자리 단추를 누름(메뉴 정리 2단계 4-1절). payload: { key, id, step }. step은 켜기 안내의 confirm과 cancel이다.
     tell(한 목록 설계 3-4): 그 일로 줄이 목록에서 빠졌으면 결과를 알림으로 말하고 참을 준다 */
  function todayFixAct(p, tell = null) {
    const state = core.machine.read();
    if (core.disposed || core.clientMode() !== 'app' || core.space !== 'solio' || !core.memberShown(state) || !state.accountKey || core.prog !== 'oneclick' || core.todo.open || core.aside) return false;
    const key = typeof p?.key === 'string' ? p.key : '', id = typeof p?.id === 'string' ? p.id : '';
    const step = p?.step === 'confirm' || p?.step === 'cancel' ? p.step : '';
    const acct = state.accountKey;
    if (core.todayFix.account !== acct) core.todayFix = { account: acct, rows: {} };
    // 화면에 세운 단추와 같은 것만 받는다. 하는 중인 단추를 다시 누르면 받지 않는다
    const offered = core.todayFixShown.account === acct ? core.todayFixShown.fixes[key] : null;
    if (!offered || offered.id !== id || !offered.label || core.todayFix.rows[key]?.busy) return false;
    const still = () => !core.disposed && core.machine.read().accountKey === acct && core.todayFix.account === acct;
    const set = v => { if (!still()) return; core.todayFix.rows[key] = v; core.render(); };
    const end = (ok, note, failNote, failOpen = null, failLabel = '') => {
      set(ok ? { id, note } : { id, note: failNote, fail: true, failOpen: failOpen || null, failLabel: failOpen ? failLabel : '' });
      // 알림으로 말한 결과는 거둔다. 두면 같은 줄이 다시 설 때 지난 결과가 붙는다
      if (ok && still() && typeof tell === 'function' && tell(note) === true) delete core.todayFix.rows[key];
    };
    if (key === 'todo' && id === 'copy') {
      const item = todayCopyItem(state);
      if (!item) return false;
      set({ id, busy: true });
      void Promise.resolve().then(() => view.copyText?.(item.text)).catch(() => false).then(ok => {
        end(ok === true, '복사했습니다. 메일에 붙여 넣어 보내 주세요.', '복사하지 못했습니다. 일감에서 초안을 열어 복사해 주세요.', offered.rowOpen, offered.rowOpen ? openLabel(offered.rowOpen) : '');
      });
      return true;
    }
    if (key === 'ai' && id === 'reread') {
      set({ id, busy: true });
      void Promise.resolve().then(() => core.reread()).catch(() => null).then(() => {
        const at = core.sol.account === acct ? core.sol.snapshot?.check?.at : null;
        const ok = !core.sol.rereadFailed && !core.sol.error && typeof at === 'number' && now() - at <= SIX_HOURS;
        end(ok, '다시 읽었습니다.', '사용량을 다시 읽지 못했습니다.', offered.rowOpen, offered.rowOpen ? openLabel(offered.rowOpen) : '');
      });
      return true;
    }
    if (key === 'biz' && id === 'collect-on') {
      // 켜기는 보내는 내용을 펼쳐 보인 뒤의 「이대로 켜기」로만 한다. 안내가 펼쳐져 있지 않은데 온 확인과 닫기는 받지 않는다
      const open = core.todayFix.rows.biz?.id === id && core.todayFix.rows.biz.consent === true;
      if (step === 'cancel') { if (!open) return false; delete core.todayFix.rows.biz; core.render(); return true; }
      if (step !== 'confirm') { set({ id, consent: true }); return true; }
      if (!open) return false;
      set({ id, busy: true });
      void Promise.resolve().then(() => readApi.office.collectAct('on', { accountKey: acct })).catch(() => null).then(async r => {
        const ok = !!r && r.ok !== false;
        if (ok) await core.extraRead('collect');
        // 켠 뒤에는 이 카드가 다음 처음 한 번 일로 바뀔 수 있어, 결과 한 줄이 무엇을 켰는지 말한다
        end(ok, COLLECT_TEXT.turnedOnToday, r?.code === 'AUTH_CHANGED' ? COLLECT_TEXT.accountChanged : COLLECT_TEXT.actFailed, { kind: 'collect' }, '모은 자료 보기');
      });
      return true;
    }
    return false;
  }
  /* 오늘 목록의 원천(한 목록 설계 3-3). 이미 읽은 판만 모아 넘기고 새로 묻지 않는다. 원천마다 state는 ready, loading, failed, partial, none이다.
     새 기능은 여기에 칸을 더하지 않고 지금 원천에서 줄을 낸다(6-1) */
  const opsUsable = () => !!core.getOpsApi() && core.opsAllowed() && core.opsStatus !== 'off';
  /* 매출 장부의 읽은 상태. 지출 원장을 읽지 못한 요약은 잔금 줄만 믿을 수 있어 partial이다 */
  const MONEY_DAY_RETRY_MS = 60000;
  const localDay = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  function moneyStateOf(acct) {
    const x = core.extra.money;
    if (!core.moneyApi) return 'none';
    // 판의 오늘이 지금 날짜와 다르면(앱을 켜 둔 채 날이 바뀜) 기한 글과 지난달 정리가 어제 기준이다. 그 날짜마다 한 번 다시 읽고, 읽지 못했으면 1분이 지난 뒤 그릴 때 다시 읽는다
    const day = localDay(now());
    if (x.account === acct && x.got === 'ok' && typeof x.snap?.today === 'string' && x.snap.today !== day && (x.dayAsked !== acct + '|' + day || now() - x.dayAt >= MONEY_DAY_RETRY_MS)) { x.dayAsked = acct + '|' + day; x.dayAt = now(); void core.extraRead('money'); }
    if (x.account !== acct || !x.got) return 'loading';
    return x.got === 'none' ? 'none' : x.got === 'failed' ? 'failed' : x.snap?.broken === true ? 'partial' : 'ready';
  }
  /* 솔리오 표준의 기능 모두의 판. 한 번이라도 읽었으면 다시 읽다 실패해도 그 판을 세운다. ask는 새로 시작할지 여쭙고 있는 기능이다 */
  function stdPart(state) {
    const x = core.extra.std, acct = state.accountKey, snap = core.extraOf('std', state);
    if (!core.std || (x.account === acct && x.got === 'none')) return null;
    return { snap, ask: core.stdAsk?.account === acct ? core.stdAsk.id : null, state: snap ? 'ready' : x.account === acct && x.got === 'failed' ? 'failed' : 'loading' };
  }
  function todaySources(state, { cockpit, officeCockpit, fixes, due }) {
    const acct = state.accountKey, t = now(), s = core.schedOf(acct), slot = todaySlotOf(s.time, t);
    const live = core.todoSeen.live || null, loads = Object.values(live?.load || {}).filter(v => v !== 'none'), lost = loads.filter(v => v === 'failed').length;
    const opsOn = opsUsable();
    const agendaOn = !!core.getAgendaApi() && core.agendaAllowed() && core.agendaStatus !== 'off';
    const curAgenda = agendaOn && core.agendaKey === acct && core.agendaRows.length ? core.agendaRows : null;
    const off = readApi.office && core.reads.office.account === acct ? core.reads.office.result : null;
    // 세금 장부가 같은 일을 알면 한 줄만 세운다(solio-tax-once.mjs)
    const { money, data, rows: taxRows } = core.taxCtl.today({ money: core.extraOf('money', state), data: opsOn ? core.opsData : null });
    const seatOf = d => d.feature === CONTESTS_FEATURE && d.deptId === SOLIO_SEAT;
    const seat = core.desk.account === acct ? core.desk.list.find(seatOf) : null, canon = core.extra.canon;
    const line = scheduleLine(s, t, { firstrun: due, names: TODAY_ROW_NAME }), ask = askWords(s), next = nextSlotWords(s, t, { firstrun: due });
    // 일감: 다시 읽다 실패했어도 앞에 읽은 줄이 있으면 그 줄을 세우고(partial), 세울 것이 없을 때만 못 읽음(failed)이다
    return {
      check: { checkup: cockpit, office: officeCockpit, run: core.todayRun && core.todayRun.account === acct ? core.todayRun : null, fixes, officeTrust: !!s.last && s.last.startedAt >= slot,
        unread: s.book && s.book.slot === slot ? Object.entries(s.book.rows).filter(([, r]) => r.at !== null).map(([k]) => k) : [], state: 'ready' },
      // checking: 아직 읽는 중인 자료(사무실, 백업, 기능 판 따위). 목록은 솔리오 자리 소식의 카드를 내는 그 판만 기다린다
      queue: { queue: live?.queue || [], ...(curAgenda ? { agenda: curAgenda } : {}), later: live?.later || [], past: live?.past || [], checking: Object.keys(live?.load || {}).filter(k => live.load[k] === 'checking'),
        state: !loads.length ? (curAgenda ? 'ready' : agendaOn && core.agendaStatus === 'loading' ? 'loading' : 'none') : loads.includes('checking') ? 'loading' : lost === loads.length && !live?.queue.length && !curAgenda ? 'failed' : lost ? 'partial' : 'ready' },
      ops: { data, money, state: joinStates(!opsOn ? 'none' : core.opsData ? 'ready' : core.opsStatus === 'error' ? 'failed' : 'loading', moneyStateOf(acct)) },
      reply: core.replyCtl.kept(),   // 메일 답장을 고쳐 적던 글과 값(solio-today-reply.mjs). 카드는 ops에 있다
      collect: { snap: seat?.snap || null, state: typeof readApi.office?.featureSnapshot !== 'function' ? 'none' : !off ? (core.readLost('office') ? 'none' : 'loading') : !core.deskWants(off).some(seatOf) ? 'none' : seat ? 'ready' : core.desk.loading || core.desk.from !== off ? 'loading' : 'failed' },
      bots: { snap: core.extraOf('bots', state) },
      calls: { snap: core.extraOf('calls', state) },
      std: stdPart(state),
      // 요금제 돈 줄과 맡기기 줄은 같은 자리(ops)의 줄이다. 새 원천을 만들지 않는다(3단계 설계 10장)
      plan: [...core.planCtl.todayRows(), ...core.handCtl.todayRows(), ...taxRows],
      setup: { canon: core.extraOf('canon', state), mailOff: mailOff(core.opsData), copyOff: opsOn && core.askCtl.tried && !core.copyTurn.chose, opsNoFolder: !!core.opsData && !String(core.opsData.source || '').trim(), firstrunDue: due, firstrunOpen: core.todo.open, planHeld: core.frMemo(acct)?.plan === 'none',
        state: !core.canonReadApi ? 'ready' : canon.account !== acct || !canon.got ? 'loading' : canon.got === 'failed' ? 'failed' : 'ready' },
      sched: { ask: !!ask, askSay: ask?.say || '', line: line.text, lineKind: line.kind, ranOnce: !neverRan(s), first: next, next },
      note: core.todayNote, now: t,
    };
  }
  function roomScene(state) {
    if (core.space === 'solio') {
      const scenes = core.readScenes(state);
      const programs = core.programsFor(state, scenes);
      const member = core.memberShown(state);
      // 방문자와 사이트는 솔리오 표준의 다리가 있으면 방문자 분석을 볼 수 없는 회원에게도 열린다(설계 0절 P1-11)
      const visitsOpen = programs.some(p => p.key === 'visits') || !!core.std;
      // 커스텀 목록은 계정마다다. 계정이 바뀌었으면 여기서 앞 계정의 축과 목록을 먼저 버린다(prog가 커스텀이었으면 점검실 원클릭으로)
      const customList = core.customMenuSync(member && state.accountKey ? state.accountKey : null);
      // 회원에게 열리지 않는 방은 구독 방이 아니라 오늘로 떨어진다. 메뉴에서 뺀 디자인 방은 사업계획서 정본이다(설계 4-2절)
      const placed = (core.prog === 'bizplan' || core.prog === 'oneclick' || core.prog === 'more' || core.prog === SHOP || (core.prog === LEDGER && core.taxCtl.usable()) || (core.prog === WORK && opsUsable()) || DESIGN_AXIS_PROGS.includes(core.prog)) && member && state.accountKey;
      const at = placed ? (SETUP_DROPPED.includes(core.prog) ? SETUP_FIRST : core.prog)
        : programs.some(p => p.key === core.prog) || core.prog === 'subs' || (core.prog === 'visits' && visitsOpen && member && state.accountKey) ? core.prog : member && state.accountKey ? 'oneclick' : 'subs';
      const t = core.todoScene(state, scenes), officeOn = programs.find(p => p.key === 'office');
      // 머리의 젤리 탭(2축, 2026-12-07 점검실 | 사무실): 회원이면 둘이 늘 선다. 일감 확인과 사업계획서는 모든 회원이 쓴다
      const tabs = member ? [...AXIS_TABS] : [];
      const todoOn = !!t?.open && !core.aside;
      // 축마다 하위 탭(설계 0절 P1-4). 어느 젤리 탭에도 속하지 않는 방(설정 · 내 계정 곁방)에서는 탭 선택을 끈다(null, Fable 검수 F4).
      // 내 PC 진단 곁방과 구독 계정 관리는 점검실이다
      // 셋째 축 커스텀(2026-12-07): 커스텀에서 연 방은 커스텀 탭에 남는다. 커스텀 목록 자신(prog custom)도 커스텀이다.
      // 설정 · 내 계정 곁방에서는 다른 축처럼 탭 선택을 끈다(Fable F4)
      const inCustom = !!member && !!state.accountKey && core.aside !== 'settings' && core.aside !== 'account' && (core.customAxis || (at === 'custom' && !todoOn && !core.aside));
      const officeSub = inCustom ? null : todoOn ? 'todo' : core.aside ? null : OFFICE_AXIS_PROGS.includes(axisRoomOf(at)) && at !== 'todo' ? axisRoomOf(at) : null;
      // 현황이 서 있으면 지금 칸. 사무실 탭과 현황 탭이 기억하는 것은 방이 아니라 이 칸이다
      const statusCell = STATUS_CELLS.includes(at) && !todoOn && !core.aside ? at : null;
      const checkupSub = inCustom || officeSub ? null : core.aside ? (core.aside === 'pc' ? 'pc' : core.aside === 'manage' ? 'subs' : null) : t && t.open ? null : CHECKUP_AXIS_PROGS.includes(at) ? at : null;
      // 디자인실(2026-12-08): 다섯 방 가운데 지금 방. 곁방이나 일감 확인이 서면 그 축을 따른다
      const designSub = inCustom || officeSub || checkupSub || core.aside || (t && t.open) ? null : DESIGN_AXIS_PROGS.includes(at) ? at : null;
      const segOn = inCustom ? 'custom' : officeSub ? 'office' : designSub ? 'design' : checkupSub ? 'oneclick' : t && t.open && !core.aside ? 'office' : null;
      // 커스텀 안에서 사무실 방을 열어 보아도 「사무실」 탭이 기억한 직전 하위 탭은 그대로다
      if (!core.customAxis && officeSub) core.officeLast = officeSub === STATUS_ROOM ? statusCell : officeSub;
      if (statusCell) core.statusLast = statusCell;
      if (!core.customAxis && designSub) core.designLast = designSub;
      const due = core.firstrunDue(state);
      // 머리의 축 넷은 서지 않는다(설계 3-1절). 빈 배열이 아니라 null이라 빈 탭 줄과 data-seg가 남지 않는다
      const seg = null;
      void tabs;
      const hasProg = k => programs.some(p => p.key === k);
      // 점검실 하위 탭: 점검실 원클릭 · 구독과 정산은 회원이면 늘, 내 PC 진단은 진단 다리가 있는 PC, 업무 백업 · 협업 흐름은 그 방이 열린 계정
      const checkItems = member && state.accountKey ? CHECKUP_AXIS_PROGS.filter(k => k === 'oneclick' || k === 'subs' || (k === 'pc' ? !!core.pcBridge : hasProg(k)))
        .map(k => ({ key: k, label: SUBNAV_LABEL[k], alert: false })) : [];
      // 사무실 하위 탭: 사무실 원클릭 · 일감 확인 · 사업계획서는 회원이면 늘, 현황은 세 칸 가운데 하나라도 열렸을 때, 나머지는 이 계정에 열린 방만
      const openCells = member && state.accountKey ? core.statusCells(state, programs) : [];
      const offItems = member && state.accountKey ? OFFICE_AXIS_PROGS.filter(k => ['office-oneclick', 'todo', 'bizplan'].includes(k) || (k === 'chief' ? core.chiefable(state) : k === 'shortform' ? core.shortformable(state) : k === STATUS_ROOM ? openCells.length > 0 : hasProg(k)))
        .map(k => ({ key: k, label: SUBNAV_LABEL[k], alert: k === 'office' ? !!officeOn?.alert : k === 'todo' ? (t?.count || 0) > 0 || due : false, ...(k === STATUS_ROOM ? { cells: openCells } : {}) })) : [];
      const checkupSubnav = checkItems.length ? { axis: 'oneclick', items: checkItems, on: segOn === 'oneclick' ? checkupSub : null } : null;
      const officeSubnav = offItems.length ? { axis: 'office', items: offItems, on: segOn === 'office' ? officeSub : null } : null;
      // 디자인실 하위 탭: 다섯 방 모두 회원이면 늘 선다
      const designSubnav = member && state.accountKey ? { axis: 'design', items: DESIGN_AXIS_PROGS.map(k => ({ key: k, label: SUBNAV_LABEL[k], alert: false })), on: segOn === 'design' ? designSub : null } : null;
      // 디자인실 방: 열림과 고른 방. account가 바뀌면 화면이 방을 새로 세워 앞 계정의 판이 남지 않게 한다
      // focus는 「모은 자료」를 열어 달라는 이 계정의 표가 있을 때만 싣는다(메뉴 정리 2단계 3-8절)
      const design = member && state.accountKey ? { open: DESIGN_AXIS_PROGS.includes(at) && !todoOn && !core.aside, room: DESIGN_AXIS_PROGS.includes(at) ? at : core.designLast, account: state.accountKey,
        ...(core.designFocus && core.designFocus.account === state.accountKey ? { focus: core.designFocus.token } : {}) } : null;
      // 원클릭 통합 허브: 이미 가진 사무실 · 백업 · 사업계획서 판만 읽는다
      const mineRes = key => (readApi[key] && core.reads[key].account === state.accountKey ? core.reads[key].result : null);
      const offRes = mineRes('office');
      const oneclick = member && state.accountKey ? buildOneclickHub({ programs,
        office: scenes.office?.visible ? { visible: true, departments: scenes.office.departments, tasking: Array.isArray(offRes?.tasking?.tasks), idea: core.ideaOn() } : null,
        backup: scenes.backup, backupRaw: mineRes('backup'), bizplan: mineRes('bizplan'), pcOn: !!core.pcBridge, exportable: core.exportable(state), selectedDeptId: core.ocDept, next: t?.top || '' }) : null;
      // 사업계획서 방: 열림과 카드에서 온 줄. account가 바뀌면 화면이 방을 새로 세워 앞 계정의 판이 남지 않게 한다
      const bizplan = core.memberShown(state) && state.accountKey ? { open: at === 'bizplan', account: state.accountKey, focus: core.bizFocus } : null;
      // 첫 화면 오른쪽 요약 레일의 팀 카드와 자주 쓰는 원클릭(솔리오_로비리디자인_20261206 설계 2절). 이미 가진 사무실 장면과 구독 판만 읽는다
      // 구독 방은 회원이면 늘 연다(roomGo). 사무실 축이 없는 회원에게 펼침 · 팔레트 · 레일이 이 값으로 구독 길을 낸다(GPT 검수 GA4 · GC1)
      const subsOn = member && !!state.accountKey;
      // 맡긴 일이 돌고 있으면 세션이 자리에 잡히기 전에도 일하는 중으로 센다(GPT 검수 GC3)
      const workflowsOn = hasProg('workflows');
      // 협업 흐름 지도 탭이 실제로 서는 계정(지도 상단에 AI 도구 연결 상태 줄이 있다). 계기판만 있는 계정은 04가 구독과 정산으로 간다(GPT 검수 GA8 · GB13)
      const workflowsMapOn = workflowsOn && !!core.wfMap.available && !core.wfMap.denied?.();
      // 다른 콕핏이 도는 중이면 이 콕핏의 주 단추를 막고 그 사실을 말한다(GPT 검수 GA10)
      const runningOf = k => core.sweeps[k].phase === 'running' && core.sweeps[k].account === state.accountKey;
      const cockpit = member && state.accountKey ? buildOneclickCockpit({ pcAudit: core.pcAuditState.account === state.accountKey ? core.pcAuditState.snap : null, pcProfile: core.rooms.pcSnapshot?.() || null,
        inspect: core.extraOf('inspect', state), billing: core.extraOf('billing', state), card: core.extraOf('card', state),
        workflowMap: core.wfMap.raw?.() || null, workflowBoard: mineRes('workflows'), workflowsOn, workflowsMapOn, otherRunning: runningOf('office') ? 'office' : null,
        pcOn: !!core.pcBridge, backupOn: programs.some(p => p.key === 'backup'), backup: scenes.backup, backupRaw: mineRes('backup'), subs: core.sol.account === state.accountKey ? core.sol.snapshot : null,
        subsOn: member && !!state.accountKey,
        // 첫 구독 조회가 실패해 아직 판이 없으면 「불러오는 중」에 머물지 않는다. 구독 다리가 없는 PC는 불러올 것이 없다(GPT 3차 검수 GB5)
        subsError: core.sol.account === state.accountKey && !core.sol.snapshot && !!core.sol.error && !core.sol.loading && !core.sol.checking, subsLive: !!subs, update: core.rooms.updateSnapshot?.() || null, unifiedUpdating: core.rooms.unifiedUpdating?.() === true, unifiedMode: core.rooms.unifiedMode?.() || null, version: core.rooms.envSnapshot?.()?.version || '', exportable: core.exportable(state), motifable: core.motifable(state),
        sweep: core.sweepShown(state.accountKey, 'checkup'), firstrunDue: due, rereadFailed: core.sol.account === state.accountKey && core.sol.rereadFailed === true, now: now() }) : null;
      const officeCockpit = member && state.accountKey ? officeCockpitOf(state, { scenes, programs, t, due, otherRunning: runningOf('checkup') ? 'checkup' : null }) : null;
      // 현황의 칸 줄: 이름과 상태 낱말은 사무실 원클릭의 같은 줄에서 가져온다(새로 묻지 않는다). 열린 칸이 하나뿐이면 고를 것이 없어 줄을 세우지 않는다
      const status = statusCell && openCells.length > 1 ? { on: statusCell, cells: openCells.map(k => {
        const row = officeCockpit?.rows?.find(r => r.key === { health: 'sns', visits: 'site', rsi: 'rsi' }[k]);
        // 방문자와 사이트: 방문자 숫자와 내 사이트(솔리오 표준)가 함께 서는 칸이다
        const cell = k === 'visits' ? stdWorse(row, stdMark(core.extraOf('std', state), 'site-watch', now())) : row;
        return { key: k, label: SUBNAV_LABEL[k], word: cell?.word || '', tone: cell?.tone || 'idle' };
      }) } : null;
      // 커스텀 목록: 이미 지은 두 콕핏 · 원클릭 허브 · 사무실 방 줄 · 사업계획서 판만 읽는다(새로 묻지 않는다)
      const productItems = member && state.accountKey && core.memberSettled() ? core.productRooms.items(state) : [];
      const customCan = { pc: !!core.pcBridge, backup: hasProg('backup'), workflows: hasProg('workflows'), office: hasProg('office'), health: hasProg('health'), visits: visitsOpen, rsi: hasProg('rsi'),
        officeTasking: !!oneclick?.officeOn, idea: !!oneclick?.officeOn && core.ideaOn(), motif: core.motifable(state), export: core.exportable(state), books: core.shelfable(state), community: core.communityOn(state), account: !!core.rooms.hasAccount?.(), calm: core.calmOn(), chief: core.chiefable(state), shortform: core.shortformable(state),
        ...Object.fromEntries(productItems.map(m => ['product:' + m.product, true])) };
      const custom = member && state.accountKey ? buildCustomMenuScene({ keys: customList, can: customCan, cockpit, officeCockpit, oneclick, officeOn, bizplan: mineRes('bizplan'), todo: t,
        departments: scenes.office?.departments, selectedDeptId: core.ocDept, edit: core.customMenuEdit, error: core.customMenuError }) : null;
      core.customVisible = new Set(custom ? custom.items.map(it => it.key) : []);
      // 일감 확인이 닫히거나 끝나 뒤에 있던 커스텀 목록으로 돌아왔으면 하위 탭 활성도 「커스텀 목록」으로 맞춘다(카본 검수 A2)
      if (segOn === 'custom' && at === 'custom' && !todoOn && !core.aside && core.customActiveKey !== 'custom') core.customActiveKey = 'custom';
      const customSubnav = custom ? customSubnavOf(custom, segOn === 'custom' ? core.customActiveKey : null) : null;
      // 지금 자리(한 목록 설계 4절)와 머리 아래 한 줄 「‹ 돌아갈 곳 | 지금 방」
      const place = member && state.accountKey ? placeOf({ prog: at, todoOpen: todoOn || (!!core.aside && core.asideBack === 'todo'), aside: core.aside, parent: core.asideParent?.name || null, inbox: core.inbox.open, resume: core.inbox.resume, from: at === LEDGER ? core.ledgerFrom : at === WORK ? core.workFrom : at === core.prog ? core.fromHere() : 'oneclick' }) : null;
      const bar = place ? placeBar(place) : null;
      // 처음 안내에서 연 AI 심사에는 안내로 돌아가는 단추가 선다. 고르던 값은 그대로 남아 있다
      const subnav = bar && place.room === 'bizplan' && core.bizFrom === 'todo' ? { ...bar, back: { key: 'firstrun', label: '처음 안내' } } : bar;
      // 내 가게의 요약 한 장. 다른 자리에 있으면 짓지 않는다
      const shopOpen = !!place && at === SHOP && !todoOn && !core.aside;
      const shop = shopOpen ? core.shopScene(state) : null;
      core.customSubnavOn = false;
      // 구독과 정산 · 협업 흐름 맨 위의 AI 도구 연결 상태 줄과 솔리오 표준의 기능 판(방문자와 사이트의 「내 사이트」)이 쓰는 계정 열쇠(화면이 그 계정의 다리를 직접 부른다)
      const runtimeBar = member && state.accountKey && core.inspectApi ? { account: state.accountKey } : null;
      const std = member && state.accountKey && core.std ? { account: state.accountKey } : null;
      // 오늘 한 목록(한 목록 설계 3절). 다른 자리에 있어도 짓는다. 머리 탭과 펼침이 할 일 수를 말한다
      const fixes = cockpit ? todayFixesOf(state, cockpit, officeCockpit) : null;
      if (fixes) core.todayFixShown = { account: state.accountKey, fixes };
      core.syncOpsScene(!!cockpit);
      core.syncAgendaScene(!!cockpit);
      const onToday = at === 'oneclick' && !todoOn && !core.aside;
      if (!onToday) { core.listCtl.leave(); core.deckCtl.leave(); }
      const todaySrc = cockpit ? todaySources(state, { cockpit, officeCockpit, fixes, due }) : null;
      const { today, deck } = todaySrc && onToday ? core.todayDeckOf(state, todaySrc, core.listCtl.scene(todaySrc)) : { today: todaySrc ? core.listCtl.scene(todaySrc) : null, deck: null };
      const inboxScene = core.inboxOf(state, scenes, programs, at, t, today ? today.count : null);
      // 머리의 탭 셋과 더 보기의 줄(한 목록 설계 4-1, 4-3). 새 알림 수는 알림 줄이 든다
      const places = place ? placeTabs({ place: place.place, count: today?.count || 0 }) : null;
      const inboxCount = inboxScene && Number.isSafeInteger(inboxScene.count) ? inboxScene.count : 0;
      const more = member && state.accountKey ? { open: at === 'more' && !todoOn && !core.aside, count: inboxCount,
        items: moreItems({ shortform: core.shortformable(state), office: hasProg('office'), books: core.shelfable(state), community: core.communityOn(state), calm: core.calmOn(), account: !!core.rooms.hasAccount?.(), inboxCount }) } : null;
      // 사무실(봇 여섯, 사무실 설계 4절): 봇이 한 일은 자리와 상관없이 일지에 적고, 장면은 사무실이 열렸을 때만 짓는다
      if (member && state.accountKey) core.officeJournalSync(state);
      if (more && more.open) more.office = core.officeSceneOf(state); else core.officeLeave();
      // 찾기(Ctrl K)의 봇 구역. 기능 이름은 개발판에서만, 「출시판으로 보기」를 켜면 가린다
      if (more) more.bots = { caps: core.officeUiFor(state.accountKey).release ? null : core.officeDevOf() };
      return { space: core.space, account: member && state.accountKey ? state.accountKey : null, solio: core.solioScene(state), prog: at, programs, ...scenes, todo: t, seg, checkupSubnav, officeSubnav, designSubnav, customSubnav, subnav, shop, ledger: at === LEDGER && !todoOn && !core.aside ? core.taxCtl.bookScene() : null, ledgerOn: !!(member && state.accountKey) && core.taxCtl.usable(), work: at === WORK && !todoOn && !core.aside ? { target: core.workTarget, data: core.opsData } : null, workOn: opsUsable(), status, productItems, custom, design, oneclick, cockpit, officeCockpit, runtimeBar, std, subsOn, motifable: core.motifable(state), pickOn: core.pickable(state), communityOn: core.communityOn(state), calmOn: core.calmOn(), bizplan, inbox: inboxScene, today, deck, place: place && { place: place.place, room: place.room }, places, more, exportOn: core.exportable(state), shortformOn: core.shortformable(state),
        // 매출 관리와 견적 비서: 방이 아니라 그 자리에서 여는 창 둘(내 가게, 오늘의 줄, 찾기)
        revenueOn: core.revenueOn(state), estimateOn: core.estimateOn() };
    }
    // 다른 공간으로 가면 알림함과 사업계획서 방을 닫는다(솔리오 안의 방이다)
    core.inboxShut();
    core.resetAgenda(null);
    if (core.prog === 'bizplan' || core.prog === 'oneclick' || core.prog === 'more' || core.prog === SHOP || core.prog === LEDGER || core.prog === WORK || core.prog === 'office-oneclick' || core.prog === 'custom' || DESIGN_AXIS_PROGS.includes(core.prog)) { core.prog = 'subs'; core.bizFocus = null; }
    core.todayNote = '';
    core.listCtl.leave(); core.deckCtl.leave();
    core.customAxis = false; core.customActiveKey = 'custom'; core.customMenuEdit = false; core.customSubnavOn = false;
    // 다른 공간으로 가면 일감 겹창(처음 안내)을 접는다(솔리오 안의 일이다)
    core.todo.open = false;
    // 창 안의 PULSE가 열려 있으면 방은 비운다. 뷰가 띠 아래를 덮고, 펼침을 여는 동안에는 검정으로 남는다
    const slot = core.slotOf(core.space);
    if (slot && (slot.open || slot.closing)) return { space: core.space, say: '', then: '', action: null, error: core.feedback.switch, embedded: true };
    // 다시 확인이 다 확인하고 이 공간을 배정에서 뺐으면 「다시 열기」는 열 수 없다. 까닭과 「솔리오로」를 둔다.
    // 사람이 하지 않은 일로 구를 옮기지 않으므로 저절로 솔리오로 데려가지 않는다(fix-all 화면 Fable F1, 3단계 설계 검토 R12)
    if (core.memberShown(state) && core.assignedAccount === state.accountKey && !core.assignedCheck && !core.assigned.includes(core.space)) {
      return { space: core.space, say: `이 계정에는 ${SPACE_NAME[core.space] || core.space} 배정이 없습니다.`, then: '솔리오로 돌아가 이어 가 주세요.', action: { action: 'room-solio', label: '솔리오로' }, error: core.feedback.switch };
    }
    const copy = !slot && SPACE_ROOM_OUTSIDE[core.space] ? SPACE_ROOM_OUTSIDE[core.space] : SPACE_ROOM[core.space];
    return { space: core.space, say: copy.say, then: copy.then, action: typeof options.onOpenSpace === 'function' ? { action: 'reopen-space', label: '다시 열기' } : null, error: core.feedback.switch };
  }

  function placesFor(state, mode) {
    if (!look.places) return [];
    if (mode === 'portal') {
      // 개인 공간으로 이어 갈 수 없으면 솔리오 고리를 새기지 않는다(0.4.95 원천 후보 검수 B3)
      if (state.phase === 'workspace' && state.workspace) return [...(state.workspace.canContinuePersonal !== false ? ['solio'] : []), ...state.workspace.destinations.map(d => SPACE_OF_DEST[d]).filter(Boolean)];
      return [];
    }
    return ['solio', ...core.assignedFor(state)];
  }

  function wantedPose(state, mode) {
    if (mode === 'portal') {
      const { phase } = state;
      if (phase === 'auth' || phase === 'signing-in' || phase === 'invite' || phase === 'error' || phase === 'enter-error') return 'ask';
      if (phase === 'workspace') return 'sw';
      return null; // welcome · zooming · checking · entering · purpose는 구를 그 자리에 둔다
    }
    if (core.orbTarget === 'inside') return null; // 들어가는 길이 끝나기를 기다린다
    return core.switchOpen ? 'fan' : 'home';
  }

  function layerFor(state, mode) {
    if (mode === 'portal') {
      const want = wantedPose(state, mode);
      if (want === 'ask') return core.orbAt === 'ask' && core.orbTarget === 'ask' ? 'ask' : 'none';
      if (want === 'sw') return core.orbAt === 'sw' && core.orbTarget === 'sw' ? 'switch' : 'none';
      return 'none';
    }
    // 펼치는 동안에도 방은 그 자리에 있다(흐려질 뿐이다)
    return core.orbAt === 'home' || core.orbAt === 'fan' ? 'app' : 'none';
  }

  /* 내 계정 방 맨 위 문장의 이름이 아직 없을 때 쓰는 로그인 정보의 이름 */
  function roomName() { try { return trimmed(core.accountAdapter?.name?.()); } catch { return ''; } }

  function buildScene() {
    const state = core.machine.read();
    const mode = core.clientMode();
    const holding = state.phase === 'entered' && core.navigationHoldActive;
    const layer = layerFor(state, mode);
    // 로그인 화면이나 옛 화면으로 바뀌면 알림함을 닫는다
    if (mode !== 'app') core.inboxShut();
    // 방 장면을 먼저 짓는다. 펼침의 방 목록이 그 장면(보이는 방, 할 일 수)을 쓴다
    const room = mode === 'portal' ? null : roomScene(state);
    const scene = {
      mode,
      phase: state.phase,
      authStatus: state.authStatus,
      billingOwner: state.authStatus === 'signed-in' ? state.accountKey : null,
      member: core.memberShown(state) && state.accountKey ? state.accountKey : null, // 어느 공간에 계시든 지금 회원. 로그인을 새로 고치는 잠깐에도 그대로다
      featureTours: core.featureTours(state),
      active: state.active || holding,
      blockShortcuts: state.blockShortcuts || holding,
      workspaceStatus: state.phase === 'workspace' && state.workspace ? state.workspace.status : null,
      boot: state.phase === 'welcome',
      orbBusy: state.phase === 'checking' || state.phase === 'entering' || state.phase === 'purpose' || holding || (state.phase === 'zooming' && state.authStatus === 'signed-in'),
      busy: core.busyAction !== null,
      busyAction: core.busyAction,
      layer,
      places: placesFor(state, mode),
      space: core.space,
      spaceLabel: SPACE_LABEL[core.space],
      ask: core.askScene(state),
      switch: mode === 'portal' && state.phase === 'workspace' ? core.entrySwitchScene(state) : null,
      fan: mode === 'portal' ? null : { ...core.appSwitchScene(state, room), open: core.switchOpen, pin: core.fanPin },
      room,
      aside: mode === 'portal' ? null : core.aside,
      rooms: mode === 'portal' || !core.aside ? null : core.withFirstrunRow(core.rooms.scene({ aside: core.aside, checking: core.sol.checking, name: roomName(), accountKey: state.accountKey || '', member: core.memberShown(state), features: core.aside === 'pc' || core.aside === 'settings' ? core.pcFeatures(state) : null,
        // 설정 → 업데이트의 자동 백업 판은 지금 보이는 회원 계정의 스냅숏만 넘긴다(손님 · 로그아웃 · 다른 계정의 판을 보이지 않는다)
        backup: core.aside === 'settings' && core.memberShown(state) && state.accountKey && core.reads.backup.account === state.accountKey ? core.reads.backup.result : null }), state),
      legacy: core.legacyKind,
      band: core.bandOn() ? core.space : null,
      bandClose: core.bandOn() && !!core.slotOf(core.space)?.open && !core.slotOf(core.space).closing && !core.switchOpen && !core.aside && !core.share && typeof core.slotOf(core.space).embed.close === 'function',
      bandCloseLabel: core.bandOn() ? `${SPACE_NAME[core.space]} 닫기` : '',
      // synk-solio 낱말로 열렸는데 방을 열 수 없을 때의 「백업 창 따로 열기」 한 줄(30분 동안)
      bakAlone: !!readApi.backup && (mode === 'portal' ? !state.accountKey && !!core.aloneAskAt && now() - core.aloneAskAt < core.BACKUP_ALONE_FOR : core.aloneAppShown(state)),
      share: core.share && mode === 'app' && core.space === 'workspace' ? { id: core.share.id, items: core.share.items } : null,
      focus: core.focusKey,
      focusSeq: core.focusSeq,
    };
    return scene;
  }

  // 다른 조각이 부르는 이름
  Object.assign(core, { openPaletteFromMain, officeCockpitOf, todayFixAct, opsUsable, moneyStateOf, wantedPose, layerFor, buildScene });
}
