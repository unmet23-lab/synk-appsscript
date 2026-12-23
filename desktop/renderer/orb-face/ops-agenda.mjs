// 운영 스냅숏 판과 오늘 일정 줄을 읽고 맞추는 조각.
// 조립: ../orb-face.mjs
import { createOpsPanel } from '../solio-ops-panel.mjs';

export function installOpsAgenda(core) {
  const { options, setTimer } = core;

  // idle, loading, ready, error(읽지 못함), off(이 계정이나 이 판에 없음)
  core.opsStatus = 'idle';
  const OPS_NONE = Object.freeze(['LAUNCHER_ONLY', 'NOT_AVAILABLE', 'UNAVAILABLE', 'NOT_ALLOWED']);
  let opsKey = null;
  core.opsGen = 0;
  let opsPanel = null;

  function opsAllowed() {
    return !core.disposed && core.space === 'solio' && core.clientMode() === 'app' && core.memberShown(core.machine.read()) && !!core.machine.read().accountKey && core.sol.account === core.machine.read().accountKey;
  }

  function getOpsApi() {
    const api = options?.productBridges?.solioOps;
    return api && typeof api.snapshot === 'function' ? api : null;
  }

  function closeOpsPanel() {
    if (!opsPanel) return;
    const panel = opsPanel;
    opsPanel = null;
    panel.destroy?.();
  }

  function resetOps(nextKey = null) {
    core.opsGen += 1;
    opsKey = nextKey;
    core.opsData = null;
    core.opsStatus = 'idle';
    closeOpsPanel();
  }

  function requestOpsSnapshot(force = false) {
    const api = getOpsApi();
    if (!api || !opsAllowed()) return;
    const key = String(core.machine.read().accountKey || '');
    if (opsKey !== key) resetOps(key);
    if (!force && core.opsStatus !== 'idle') return;
    const gen = ++core.opsGen;
    core.opsStatus = 'loading';
    const opsSkip = {};
    const opsOk = () => gen === core.opsGen && opsAllowed() && String(core.machine.read().accountKey || '') === key;
    Promise.resolve()
      .then(() => (opsOk() ? api.snapshot() : opsSkip))
      .then((res) => {
        if (res === opsSkip || !opsOk()) return;
        if (res && res.ok && res.data && typeof res.data === 'object') {
          core.opsData = res.data;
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
        core.opsData = null;
        core.opsStatus = 'error';
        core.render();
      });
  }

  /* 사업 점검 판을 오늘 목록의 원천으로 읽어 둔다(한 목록 설계 3-3 ③). 계정이 바뀌거나 솔리오를 떠나면 버린다 */
  function syncOpsScene(shown) {
    const api = getOpsApi();
    if (!api || !opsAllowed()) {
      if (opsPanel || core.opsData || core.opsStatus !== 'idle' || opsKey !== null) resetOps(null);
      return;
    }
    const key = String(core.machine.read().accountKey || '');
    if (opsKey !== key) resetOps(key);
    if (shown && core.opsStatus === 'idle') requestOpsSnapshot(false);
  }

  function refreshOps() {
    if (!getOpsApi() || !opsAllowed()) return;
    requestOpsSnapshot(true);
  }

  function openOpsPanel() {
    const api = getOpsApi();
    if (!api || !opsAllowed()) return false;
    const key = String(core.machine.read().accountKey || '');
    if (opsKey !== key) resetOps(key);
    closeOpsPanel();
    let panelRef = null;
    panelRef = createOpsPanel({
      api,
      data: core.opsData,
      onData: (nextData) => {
        if (opsPanel !== panelRef || !opsAllowed() || String(core.machine.read().accountKey || '') !== key) return;
        if (nextData && typeof nextData === 'object') {
          core.opsGen += 1;
          core.opsData = nextData;
          core.opsStatus = 'ready';
          core.render();
        }
      },
      onClose: () => {
        if (opsPanel !== panelRef) return;
        opsPanel = null;
        // 목록에 선 사업 점검 줄이 깜빡이지 않게 앞 판을 둔 채 다시 읽는다
        requestOpsSnapshot(true);
        core.render();
      },
    });
    opsPanel = panelRef;
    return true;
  }

  /* 오늘 업무 일정과 브리핑 한 줄(options.solioChief.agenda({ action: 'today' })).
     등록된 일정이 있을 때만 기존 queue 원천에 한 줄로 세우고, 그 줄에서 기존 치프 방을 연다.
     즉시, 로그인, 재진입, 1분 주기, 치프 내 변경 때 갱신하고 계정이 바뀌면 이전 응답을 즉시 폐기한다 */
  core.agendaRow = null;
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
    core.agendaRow = null;
    core.agendaStatus = 'idle';
    agendaInFlight = false;
    agendaAgain = false;
  }

  function normalizeAgendaTodayRow(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const title = typeof raw.title === 'string' ? raw.title.trim() : '';
    const detail = typeof raw.detail === 'string' ? raw.detail.trim() : '';
    if (!title && !detail) return null;
    return {
      id: typeof raw.id === 'string' ? raw.id : '',
      title,
      detail,
      at: typeof raw.at === 'number' && Number.isFinite(raw.at) && raw.at > 0 ? raw.at : 0,
      urgent: raw.urgent === true,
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
          core.agendaRow = normalizeAgendaTodayRow(res.row);
          core.agendaStatus = 'ready';
        } else if (res?.code === 'AUTH_CHANGED' || res?.code === 'SIGN_IN_REQUIRED') {
          core.agendaRow = null;
          core.agendaStatus = 'auth';
          agendaAgain = false;
        } else if (AGENDA_NONE.includes(res?.code)) {
          core.agendaRow = null;
          core.agendaStatus = 'off';
        } else {
          core.agendaRow = null;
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
        core.agendaRow = null;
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
      if (core.agendaRow || core.agendaStatus !== 'idle' || core.agendaKey !== null) resetAgenda(null);
      return;
    }
    const key = String(core.machine.read().accountKey || '');
    if (core.agendaKey !== key) resetAgenda(key);
    if (shown && core.agendaStatus === 'idle') requestAgendaToday(false);
  }

  function refreshAgendaToday() {
    if (!getAgendaApi() || !agendaAllowed()) return;
    requestAgendaToday(true);
  }

  // 다른 조각이 부르는 이름
  Object.assign(core, {
    opsAllowed, getOpsApi, resetOps, requestOpsSnapshot, syncOpsScene, refreshOps, openOpsPanel, getAgendaApi, agendaAllowed, resetAgenda,
    syncAgendaScene, refreshAgendaToday,
  });
}
