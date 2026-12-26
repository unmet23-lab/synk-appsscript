// 운영 스냅숏 판과 오늘 일정 줄을 읽고 맞추는 조각.
// 조립: ../orb-face.mjs
import { SETUP_ROOMS, SHOP, LEDGER, WORK } from '../solio-places.mjs';

export function installOpsAgenda(core) {
  const { options, setTimer, now } = core;

  // idle, loading, ready, error(읽지 못함), off(이 계정이나 이 판에 없음)
  core.opsStatus = 'idle';
  const OPS_NONE = Object.freeze(['LAUNCHER_ONLY', 'NOT_AVAILABLE', 'UNAVAILABLE', 'NOT_ALLOWED']);
  // 로그인이 풀렸거나 계정이 바뀌었다는 답이면 서 있던 목록도 앞 계정의 것이라 거둔다
  const OPS_OUT = Object.freeze([...OPS_NONE, 'SIGN_IN_REQUIRED', 'AUTH_CHANGED']);
  let opsKey = null;
  core.opsGen = 0;
  /* 가게의 카드는 날과 낮 12시에 맞춰 선다(오늘 건네기, 받는 날을 앞둔 확인 글). 앱을 켜 둔 채 그때를 지나면 저절로 다시 읽고, 온전히 읽을 때까지 1분마다 다시 읽는다.
     저절로 읽다 못 읽으면 서 있던 목록을 그대로 둔다. half는 마지막으로 읽은 반나절, turnAt은 저절로 다시 읽은 때다.
     그 반나절에 처음 열거나 누르셔서 읽다 실패한 것은 half만 적어 두고, 다시 누르시거나 다음 반나절이 될 때까지 기다린다 */
  const TURN_RETRY_MS = 60000;
  const halfDay = () => { const d = new Date(now()); return `${d.toDateString()} ${d.getHours() < 12 ? '오전' : '오후'}`; };
  let half = '', turnAt = 0;
  /* 가게 업무(2026-12-22, solio-work-room.mjs). 읽고 적는 일은 방과 본체가 하고, 이 조종기는 연 자리와 열 곳만 쥔다.
     workFrom: 방을 연 자리. 「‹ 오늘」이나 「‹ 내 가게」로 돌아간다. workTarget: 오늘의 줄이나 찾기가 열어 달라고 한 탭과 줄. 같은 부탁(seq)은 방이 한 번만 받는다 */
  core.workFrom = 'oneclick'; core.workTarget = null;
  let workSeq = 0;

  function opsAllowed() {
    return !core.disposed && core.space === 'solio' && core.clientMode() === 'app' && core.memberShown(core.machine.read()) && !!core.machine.read().accountKey && core.sol.account === core.machine.read().accountKey;
  }

  function getOpsApi() {
    const api = options?.productBridges?.solioOps;
    return api && typeof api.snapshot === 'function' ? api : null;
  }

  function resetOps(nextKey = null) {
    core.opsGen += 1;
    opsKey = nextKey;
    core.opsData = null;
    core.opsStatus = 'idle';
    half = '';
    core.workTarget = null;
  }

  function requestOpsSnapshot(force = false, turn = false) {
    const api = getOpsApi();
    if (!api || !opsAllowed()) return;
    const key = String(core.machine.read().accountKey || '');
    if (opsKey !== key) resetOps(key);
    if (!force && core.opsStatus !== 'idle') return;
    const gen = ++core.opsGen, at = halfDay();
    // 앞 반나절의 목록이 서 있으면 온전히 읽은 뒤에 적는다. 그사이 누르셔서 읽은 것도 같다
    if (!half) half = at;
    core.opsStatus = 'loading';
    const opsSkip = {};
    const opsOk = () => gen === core.opsGen && opsAllowed() && String(core.machine.read().accountKey || '') === key;
    Promise.resolve()
      .then(() => (opsOk() ? api.snapshot() : opsSkip))
      .then((res) => {
        if (res === opsSkip || !opsOk()) return;
        const got = res && res.ok && res.data && typeof res.data === 'object' ? res.data : null;
        // 업무 폴더가 끊기면 본체는 가게의 주문을 뺀 답을 준다(orders가 비어 있다). 온전히 읽은 것이 아니고, 저절로 읽은 것이면 주문이 서 있던 목록을 지킨다
        const lost = !!got && got.orders == null;
        if (got && !(lost && turn && core.opsData?.orders != null)) {
          core.opsData = got;
          core.opsStatus = 'ready';
          if (!lost) half = at;
        } else if (turn && core.opsData && !OPS_OUT.includes(res?.code)) {
          core.opsStatus = 'ready';
        } else {
          // 이 계정이나 이 판에 없다는 답이면 쓰지 않는 원천이고, 그 밖의 실패는 읽지 못한 원천이다(한 목록 설계 3-3)
          core.opsData = null;
          core.opsStatus = OPS_NONE.includes(res?.code) ? 'off' : 'error';
        }
        core.render();
      })
      .catch(() => {
        if (gen !== core.opsGen || !opsAllowed() || String(core.machine.read().accountKey || '') !== key) return;
        if (turn && core.opsData) { core.opsStatus = 'ready'; return; }
        core.opsData = null;
        core.opsStatus = 'error';
        core.render();
      });
  }

  /* 가게 업무의 판을 오늘 목록의 원천으로 읽어 둔다(한 목록 설계 3-3 ③). 계정이 바뀌거나 솔리오를 떠나면 버린다 */
  function syncOpsScene(shown) {
    const api = getOpsApi();
    if (!api || !opsAllowed()) {
      if (core.opsData || core.opsStatus !== 'idle' || opsKey !== null) resetOps(null);
      return;
    }
    const key = String(core.machine.read().accountKey || '');
    if (opsKey !== key) resetOps(key);
    if (shown && core.opsStatus === 'idle') requestOpsSnapshot(false);
    else if (shown && ['ready', 'error'].includes(core.opsStatus) && half !== halfDay() && now() - turnAt >= TURN_RETRY_MS) { turnAt = now(); requestOpsSnapshot(true, true); }
  }

  function refreshOps() {
    if (!getOpsApi() || !opsAllowed()) return;
    requestOpsSnapshot(true);
  }

  /* 가게 업무를 연다. target이 있으면 그 탭의 그 줄을 골라 둔다. 열지 못하면 앞 부탁을 그대로 둔다 */
  function openWork(target = null) {
    if (!core.opsUsable()) return false;
    const was = core.workTarget;
    if (target) core.workTarget = { ...target, seq: ++workSeq };
    if (core.roomGo(WORK) === true) return true;
    core.workTarget = was;
    return false;
  }
  /* 방이 알리는 세 가지. estimate: 견적 비서를 열어 달라는 부탁이라 열렸는지를 답한다. data: 방이 새로 읽거나 적은 판이라 오늘 목록과 사무실의 수도 바로 이 판으로 맞춘다(지금 로그인한 계정의 것만). gone: 로그인이 바뀌어 방이 스스로 비웠다. 연 자리로 나가고, 다시 열면 새로 읽는다 */
  function workSays(p) {
    if (p?.act === 'estimate') return core.estimateHere();
    if (p?.act === 'data') {
      const key = String(core.machine.read().accountKey || '');
      if (!p.data || typeof p.data !== 'object' || !opsAllowed() || p.account !== key) return false;
      if (opsKey !== key) resetOps(key);
      core.opsGen += 1; core.opsData = p.data; core.opsStatus = 'ready'; core.render();
      return true;
    }
    if (p?.act !== 'gone') return false;
    resetOps(null);
    if (core.prog === WORK) { core.prog = core.workFrom === 'setup' ? SHOP : core.workFrom; core.focus('place'); }
    core.render();
    return true;
  }
  /* 가게 업무나 장부를 여는 지금의 자리. 방을 나가면 여기로 돌아온다. 두 방 사이를 오가도 처음 연 자리를 잇는다. 사무실에서 연 방에 있었으면 사무실이다 */
  function workSeat() { return core.prog === SHOP || SETUP_ROOMS.includes(core.prog) ? 'setup' : core.prog === LEDGER ? core.ledgerFrom : core.prog === WORK ? core.workFrom : core.fromHere() === 'more' ? 'more' : 'oneclick'; }

  /* 오늘 업무 일정과 브리핑 한 줄(options.solioChief.agenda({ action: 'today' })).
     오늘 약속 한 줄과 따로 할 일(준비, 결과)을 두 줄까지 기존 queue 원천에 세우고, 그 줄에서 기존 치프 방을 연다.
     즉시, 로그인, 재진입, 1분 주기, 치프 내 변경 때 갱신하고 계정이 바뀌면 이전 응답을 즉시 폐기한다 */
  core.agendaRows = [];
  core.agendaStatus = 'idle';
  core.agendaKey = null;
  let agendaGen = 0;
  let agendaInFlight = false;
  let agendaAgain = false;
  const AGENDA_NONE = Object.freeze(['LAUNCHER_ONLY', 'NOT_AVAILABLE', 'UNAVAILABLE', 'NOT_ALLOWED']);

  function getAgendaApi() {
    const c = options?.solioChief;
    return c && typeof c.agenda === 'function' ? c : null;
  }

  function agendaAllowed() {
    const s = core.machine.read();
    return !core.disposed && core.space === 'solio' && core.clientMode() === 'app' && core.memberShown(s) && !!s.accountKey;
  }

  function resetAgenda(nextKey = null) {
    agendaGen += 1;
    core.agendaKey = nextKey;
    core.agendaRows = [];
    core.agendaStatus = 'idle';
    agendaInFlight = false;
    agendaAgain = false;
  }

  const agendaTime = v => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
  function normalizeAgendaTodayRow(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const title = typeof raw.title === 'string' ? raw.title.trim() : '';
    const detail = typeof raw.detail === 'string' ? raw.detail.trim() : '';
    if (!title && !detail) return null;
    return {
      id: typeof raw.id === 'string' ? raw.id : '',
      title,
      detail,
      kind: typeof raw.kind === 'string' ? raw.kind : '',
      step: typeof raw.step === 'string' ? raw.step : '',
      draft: typeof raw.draft === 'string' ? raw.draft : '',
      start: agendaTime(raw.start),
      at: agendaTime(raw.at),
      leave: agendaTime(raw.leave),
      urgent: raw.urgent === true,
      then: (Array.isArray(raw.then) ? raw.then : []).filter(x => typeof x?.title === 'string' && x.title.trim() && agendaTime(x.start)).map(x => ({ title: x.title.trim(), start: x.start })),
    };
  }

  function requestAgendaToday(force = false) {
    const api = getAgendaApi();
    if (!api || !agendaAllowed()) return;
    const key = String(core.machine.read().accountKey || '');
    if (core.agendaKey !== key) resetAgenda(key);
    if (agendaInFlight) {
      if (force) agendaAgain = true;
      return;
    }
    if (!force && core.agendaStatus !== 'idle') return;
    const gen = ++agendaGen;
    agendaInFlight = true;
    agendaAgain = false;
    if (core.agendaStatus === 'idle') core.agendaStatus = 'loading';
    const agendaSkip = {};
    const agendaOk = () => !core.disposed && gen === agendaGen && agendaAllowed() && String(core.machine.read().accountKey || '') === key;
    Promise.resolve()
      .then(() => (agendaOk() ? api.agenda({ action: 'today' }) : agendaSkip))
      .then((res) => {
        if (gen === agendaGen) agendaInFlight = false;
        if (res === agendaSkip || !agendaOk()) return;
        if (res && res.ok === true) {
          core.agendaRows = (Array.isArray(res.rows) ? res.rows : [res.row]).map(normalizeAgendaTodayRow).filter(Boolean).slice(0, 12);
          core.agendaStatus = 'ready';
        } else if (res?.code === 'AUTH_CHANGED' || res?.code === 'SIGN_IN_REQUIRED') {
          core.agendaRows = [];
          core.agendaStatus = 'auth';
          agendaAgain = false;
        } else if (AGENDA_NONE.includes(res?.code)) {
          core.agendaRows = [];
          core.agendaStatus = 'off';
        } else {
          core.agendaRows = [];
          core.agendaStatus = 'error';
        }
        if (agendaAgain) {
          agendaAgain = false;
          setTimer(() => { if (!core.disposed) requestAgendaToday(true); }, 0);
        }
        core.render();
      })
      .catch(() => {
        if (gen === agendaGen) agendaInFlight = false;
        if (!agendaOk()) return;
        core.agendaRows = [];
        core.agendaStatus = 'error';
        if (agendaAgain) {
          agendaAgain = false;
          setTimer(() => { if (!core.disposed) requestAgendaToday(true); }, 0);
        }
        core.render();
      });
  }

  function syncAgendaScene(shown) {
    const api = getAgendaApi();
    if (!api || !agendaAllowed()) {
      if (core.agendaRows.length || core.agendaStatus !== 'idle' || core.agendaKey !== null) resetAgenda(null);
      return;
    }
    const key = String(core.machine.read().accountKey || '');
    if (core.agendaKey !== key) resetAgenda(key);
    if (shown && core.agendaStatus === 'idle') requestAgendaToday(false);
  }

  /* 카드에서 바로 적는 답. 가장 새 일정을 읽어 그 약속의 그 칸만 고친다. 적은 줄은 다시 읽기를 기다리지 않고 바로 걷는다 */
  async function agendaAct({ copy, say = '', back = null, pass = false, ...input }, still) {
    const no = note => ({ ok: false, note });
    if (copy) return Promise.resolve(core.view?.copyText?.(copy)).catch(() => false).then(ok => (ok ? { ok: true, copied: true, note: '글을 복사했습니다. 붙여 넣어 보내 주세요.' } : no('복사하지 못했습니다. 글을 직접 골라 복사해 주세요.')));
    const api = getAgendaApi(), ask = v => Promise.resolve().then(() => api.agenda({ compartment: 'company', ...v })).catch(() => null);
    if (!api || !agendaAllowed()) return no('일정에 적지 못했습니다. 다시 눌러 주세요.');
    // 읽고 적는 사이에 다른 자리가 일정을 고쳤으면 한 번만 다시 읽는다
    let res = { code: 'STALE' };
    for (let i = 0; i < 2 && res?.code === 'STALE'; i += 1) {
      const seen = await ask({ action: 'list' });
      if (!still()) return { stale: true };
      res = seen?.ok === true ? await ask({ ...input, session: seen.session, revision: seen.revision }) : null;
      if (!still()) return { stale: true };
    }
    // 적지 못했으면 줄을 그대로 두고 까닭을 말한다
    if (res?.ok !== true) return no('일정에 적지 못했습니다. 다시 눌러 주세요.');
    core.agendaRows = core.agendaRows.filter(x => x.id !== input.id || x.kind === 'go');
    refreshAgendaToday();
    return { ok: true, say, pass, ...(back ? { undo: back } : {}) };
  }

  function refreshAgendaToday() {
    if (!getAgendaApi() || !agendaAllowed()) return;
    requestAgendaToday(true);
  }

  // 다른 조각이 부르는 이름
  Object.assign(core, {
    opsAllowed, getOpsApi, resetOps, requestOpsSnapshot, syncOpsScene, refreshOps, openWork, workSays, workSeat, getAgendaApi, agendaAllowed, resetAgenda,
    syncAgendaScene, refreshAgendaToday, agendaAct,
  });
}
