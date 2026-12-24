// 구의 움직임과 들어오기: 실행 번호, 로그인, 초대, 공간 고르기.
// 조립: ../orb-face.mjs
import { isAuthPendingStatus, normalizePortalWorkspaceDestination, validatePortalInviteInput } from '../portal-entry-state.mjs';
import { ORB_TIMING, ORB_RETURNING_KEY, SPACE_OF_DEST, SPACE_LABEL, trimmed, faceSentence, sanitizeInviteFeedback, writeStorage } from './constants.mjs';

export function installEntry(core) {
  const { view, options, setTimer, clearTimer, storage, look } = core;

  /* ── 구의 움직임 ── */
  function queue(job) {
    const gen = core.orbGen;
    const run = core.chain.then(() => (core.disposed || gen !== core.orbGen ? null : job(gen))).catch(() => null);
    core.chain = run;
    return run;
  }
  function resetOrbQueue() { core.orbGen += 1; }
  const current = gen => !core.disposed && gen === core.orbGen;

  function moveTo(pose, ms, ease) {
    core.orbTarget = pose;
    return queue(async gen => {
      await view.move(pose, { ms, ease, face: pose === 'sw' ? switchFace() : null });
      if (!current(gen)) return;
      core.orbAt = pose;
      core.render();
    });
  }
  function switchFace() {
    const state = core.machine.read();
    if (core.clientMode() === 'portal' && state.phase === 'workspace') {
      const first = state.workspace?.destinations?.map(d => SPACE_OF_DEST[d]).find(Boolean);
      return first || 'solio';
    }
    return core.space;
  }
  function moveDuration(from, to) {
    if (to === 'ask') return from === 'rest' || from === 'void' ? [ORB_TIMING.zoom, 'ioq'] : [ORB_TIMING.toAsk, 'io'];
    if (to === 'sw') return [ORB_TIMING.sw, 'io'];
    if (to === 'fan') return [ORB_TIMING.fan, 'out'];
    if (to === 'home' && from === 'fan') return [ORB_TIMING.fanClose, 'io'];
    if (to === 'home') return [ORB_TIMING.swClose, 'io'];
    return [ORB_TIMING.swClose, 'io'];
  }
  function ensureOrb(state) {
    const mode = core.clientMode();
    const want = core.wantedPose(state, mode);
    if (!want || want === core.orbTarget) return;
    // 첫 구가 드러나는 중이면 queue가 그 뒤에 움직인다
    const [ms, ease] = moveDuration(core.orbTarget, want);
    void moveTo(want, ms, ease);
  }

  /* 본체(PC 앱)가 드러남을 정했으면(시작 창이 먼저 그리던 드러남) 그 시각과 종류를 따른다. 없으면 이 화면이 정한다 */
  async function bootInfo() {
    try { const info = await options.orbBoot?.(); return info && Number.isFinite(info.startedAt) ? info : null; } catch { return null; }
  }
  function startIntro() {
    core.orbTarget = 'rest';
    void queue(async gen => {
      const info = await bootInfo();
      if (!current(gen)) return;
      const kind = info?.kind === 'first' || info?.kind === 'back' ? info.kind : (core.returning ? 'back' : 'first');
      await view.intro(kind, { delay: ORB_TIMING.introDelay[kind], ms: ORB_TIMING.intro[kind], asleepAt: ORB_TIMING.eyesAsleep[kind], wakeAt: ORB_TIMING.eyesWake[kind], startedAt: info?.startedAt ?? null });
      if (!current(gen)) return;
      core.introDone = true;
      core.orbAt = 'rest';
      core.render();
      scheduleAutoZoom();
    });
  }

  function restoreSettled(state) {
    return !isAuthPendingStatus(state.authStatus) && state.authStatus !== 'signing-in';
  }
  /* 손님에게만 구가 스스로 커진다. 복원 결과가 signed-out · unconfigured · error로 나온 뒤에만 센다 */
  function scheduleAutoZoom() {
    if (core.disposed || !core.introDone || core.autoZoomTimer !== null) return;
    const state = core.machine.read();
    if (state.phase !== 'welcome' || !restoreSettled(state) || state.authStatus === 'signed-in') return;
    // 움직임 줄이기에서는 기다림도 0.12초로 줄인다(설계 13절, 시안 그대로)
    const wait = core.hurried ? 0 : core.prefersReducedMotion() ? Math.min(ORB_TIMING.askWait, 120) : ORB_TIMING.askWait;
    core.autoZoomTimer = setTimer(() => { core.autoZoomTimer = null; activateOrb(); }, wait);
  }
  function cancelAutoZoom() { if (core.autoZoomTimer !== null) { clearTimer(core.autoZoomTimer); core.autoZoomTimer = null; } }

  function activateOrb() {
    if (core.disposed) return;
    cancelAutoZoom();
    const state = core.machine.read();
    if (state.phase !== 'welcome') return;
    // 복원 결과가 나오기 전에 누르면 커지지 않고 확인 단계(글 없음)에 머문다
    const immediate = core.isImmediateEntry() || !restoreSettled(state);
    const result = core.machine.activateOrb({ immediate });
    if (!result.changed) return;
    if (result.shouldStartZoom) { startZoom(); return; }
    core.render();
    if (result.shouldTriggerEnter) void triggerEnter();
  }

  function startZoom() {
    core.orbTarget = 'ask';
    core.render();
    void queue(async gen => {
      await view.move('ask', { ms: ORB_TIMING.zoom, ease: 'ioq' });
      if (!current(gen)) return;
      core.orbAt = 'ask';
      const result = core.machine.completeZoom();
      core.render();
      if (result.shouldTriggerEnter) void triggerEnter();
    });
  }

  function wake() {
    if (core.disposed) return;
    const state = core.machine.read();
    if (state.phase !== 'welcome') return;
    core.hurried = true;
    view.hurryIntro?.();
    if (!restoreSettled(state)) { activateOrb(); return; }
    if (core.autoZoomTimer !== null) { cancelAutoZoom(); activateOrb(); return; }
    if (core.introDone) activateOrb();
  }

  /* 구가 그 공간의 자리로 들어가고, 점 로고가 맞춰진 뒤 왼쪽 위의 작은 구가 된다 */
  function enterSpace(target, { fromSwitch = false } = {}) {
    core.space = SPACE_LABEL[target] ? target : 'solio';
    core.switchOpen = false;
    core.legacyKind = null;
    if (core.aside) { core.aside = null; core.rooms.close(); }
    core.asideBack = null;
    // 솔리오로 들어오면 첫 화면은 오늘이다(12-13 메뉴 정리 1단계). 다른 공간에 다녀와도 오늘로 돌아온다
    if (core.space === 'solio') { core.prog = 'oneclick'; core.todo.open = false; }
    core.feedback.switch = '';
    const kind = fromSwitch || !core.freshSignIn ? 'quick' : 'full';
    core.orbTarget = 'inside';
    core.render();
    if (core.space === 'solio') core.syncReads();
    void queue(async gen => {
      await view.dive(core.space, kind === 'quick' ? ORB_TIMING.diveQuick : ORB_TIMING.dive);
      if (!current(gen)) return;
      core.orbAt = 'inside';
      if (core.navigationHoldActive) { core.render(); return; } // 목적지가 열릴 때까지 구를 붙잡아 둔다
      await arrive(gen, kind);
    });
  }
  async function arrive(gen, kind) {
    await view.arrive(core.space, look.signature ? kind : null, { smile: kind === 'full' });
    if (!current(gen)) return;
    core.orbAt = 'home';
    core.orbTarget = 'home';
    core.freshSignIn = false;
    // 계정으로 들어온 회원이면(토큰 갱신 중에 들어와도) 다음에 켤 때 빠른 길을 탄다. 회원 판정과 같은 기준이다
    if (core.enteredAs === 'signed-in') writeStorage(storage, ORB_RETURNING_KEY, '1');
    // 회원의 첫 화면은 오늘이다. 초점을 오늘의 문장에 두어 Enter와 화살표가 바로 오늘의 일을 움직이게 한다
    core.focus(core.space === 'solio' && core.prog === 'oneclick' && core.memberShown(core.machine.read()) ? 'oneclick' : 'here');
    // 뷰가 있는 공간에 도착하면 뷰가 보일 때 자판 초점을 뷰로 보낸다(3단계 설계 검토 R3)
    if (core.slotOf(core.space)) core.embedFocusNext = true;
    core.render();
    if (core.space === 'solio') core.startSolio({ arriving: true });
    // 들어가는 동안 온 「돌아가서 저장」을 이제 잇는다(3단계 화면 Fable F1)
    // 둘 다 한 번만 쓰고 비운다. 트레이 열기는 회원으로 들어왔을 때만 잇는다(손님 PULSE 초대 위에 배정 없음 펼침을 띄우지 않게, 4단계 화면 카본 A2)
    const reveal = core.pendingReveal, mainOpen = core.pendingMainOpen;
    core.pendingReveal = null; core.pendingMainOpen = null;
    if (reveal) core.revealSpace(reveal);
    else if (mainOpen && core.space !== mainOpen && core.machine.read().accountKey) core.openFromMain(mainOpen);
  }

  /* ── 실행 번호와 계정 결속(지금 얼굴과 같다) ── */
  function isRunValid(runId, startGen) {
    if (core.disposed || runId !== core.asyncSeq) return false;
    const currentGen = core.machine.read().generation;
    if (startGen !== null && currentGen !== null && currentGen !== startGen) return false;
    return true;
  }
  function isEnterRunValid(runId, startGen, startAccountKey) {
    if (core.disposed || runId !== core.asyncSeq) return false;
    const cur = core.machine.read();
    if (cur.phase !== 'entering') return false;
    if (startAccountKey !== null) return cur.accountKey === startAccountKey;
    if (startGen !== null && cur.generation !== null && cur.generation !== startGen) return false;
    return true;
  }
  function buildPurposeContext(snap) {
    const origin = snap.purposeOrigin || (snap.enteredOnce ? 'manual' : 'browse');
    return {
      origin,
      purposeMode: origin === 'entering' ? (snap.purposeMode || 'onboarding') : null,
      returnPhase: snap.purposeReturnPhase || null,
      generation: snap.generation,
      accountKey: origin === 'entering' ? snap.purposeAccountKey : snap.accountKey,
    };
  }
  function isPurposeRunValid(runId, context) {
    if (core.disposed || runId !== core.asyncSeq) return false;
    const cur = core.machine.read();
    if (cur.phase !== 'purpose' || cur.purposeOrigin !== context.origin) return false;
    if (context.origin === 'entering') {
      if (!context.accountKey) return false;
      if ((cur.purposeMode || 'onboarding') !== (context.purposeMode || 'onboarding')) return false;
      return cur.purposeAccountKey === context.accountKey && cur.accountKey === context.accountKey;
    }
    if (context.accountKey !== null && cur.accountKey !== context.accountKey) return false;
    return true;
  }
  function buildWorkspaceContext(snap) {
    return { generation: snap.generation, accountKey: snap.workspaceAccountKey || snap.accountKey, workspace: snap.workspace, state: snap };
  }
  function isWorkspaceRunValid(runId, context) {
    if (core.disposed || runId !== core.asyncSeq) return false;
    const cur = core.machine.read();
    if (cur.phase !== 'workspace' || !context.accountKey) return false;
    return cur.workspaceAccountKey === context.accountKey && cur.accountKey === context.accountKey;
  }
  function clearFeedback() { core.feedback.auth = ''; core.feedback.note = ''; core.feedback.inviteError = ''; core.feedback.inviteStatus = ''; core.feedback.workspace = ''; }

  function rememberAssigned(destinations, accountKey, check = null) {
    const list = (Array.isArray(destinations) ? destinations : []).map(d => SPACE_OF_DEST[normalizePortalWorkspaceDestination(d)]).filter(Boolean);
    core.assigned = [...new Set(list)];
    core.assignedAccount = accountKey || null;
    core.assignedCheck = accountKey && check && typeof check.status === 'string' ? { status: check.status } : null;
  }

  /* 펼침의 「다시 확인」: 들어온 채로 배정만 다시 읽어 펼침 목록과 까닭을 새로 쓴다. 회사 공간을 열지 않는다(PC 검수 F1) */
  async function recheckSpaces() {
    if (core.disposed || core.busyAction !== null || typeof options.onRecheckSpaces !== 'function') return;
    const snap = core.machine.read();
    if (!snap.accountKey || core.assignedAccount !== snap.accountKey) return;
    const runId = ++core.asyncSeq;
    core.busyAction = 'recheck-spaces';
    core.feedback.switch = '';
    core.recheckNote = '';
    core.render();
    const stillSame = () => !core.disposed && runId === core.asyncSeq && core.machine.read().accountKey === snap.accountKey && core.machine.read().generation === snap.generation;
    try {
      const result = await options.onRecheckSpaces({ accountKey: snap.accountKey, generation: snap.generation });
      if (!stillSame()) return;
      if (result && result.ok !== false) {
        if (result.assignmentCheck && typeof result.assignmentCheck.status === 'string') {
          // 다 확인되지 않은 답(일부 · 추가 로그인 · 확인 불가)은 이미 아는 공간을 지우지 않는다. 새로 확인된 공간만 더하고 까닭을 바꾼다(카본 A2)
          mergeAssigned(result.destinations, snap.accountKey);
          core.assignedCheck = { status: result.assignmentCheck.status };
        } else {
          rememberAssigned(result.destinations, snap.accountKey, null);
          core.recheckNote = '회사 공간 배정을 다시 확인했습니다.';
        }
      }
      else core.feedback.switch = faceSentence(result?.message) || '회사 공간을 확인하지 못했습니다. 잠시 뒤 다시 시도해 주세요.';
    } catch {
      if (stillSame()) core.feedback.switch = '회사 공간을 확인하지 못했습니다. 잠시 뒤 다시 시도해 주세요.';
    } finally {
      if (runId === core.asyncSeq) core.busyAction = null;
      if (!core.disposed) core.render();
    }
  }

  /* 들어간 공간을 이 계정의 배정 기억에 더한다. 「다시 확인」, 호스트의 진입 마침, 로그인한 채 받은 초대로 들어가도
   * 공간 고르기와 「다시 열기」가 그 공간을 안다(검수 A1). 순서는 늘 Workspace, PULSE다 */
  function mergeAssigned(destinations, accountKey) {
    if (!accountKey) return;
    const add = (Array.isArray(destinations) ? destinations : []).map(d => SPACE_OF_DEST[normalizePortalWorkspaceDestination(d)]).filter(Boolean);
    if (!add.length) return;
    const have = new Set([...(core.assignedAccount === accountKey ? core.assigned : []), ...add]);
    core.assigned = ['workspace', 'pulse'].filter(name => have.has(name));
    core.assignedAccount = accountKey;
  }

  /* 목적지 결과를 받은 뒤 들어간다. 호스트가 열겠다고만 답하면(navigationRequested) 들어간 채로 구를 붙잡아 둔다 */
  function completeEntryWith(result, { fromSwitch = false } = {}) {
    core.navigationHoldActive = result?.navigationRequested === true;
    const target = SPACE_OF_DEST[normalizePortalWorkspaceDestination(result?.destination)] || 'solio';
    const snap = core.machine.read();
    mergeAssigned([...(Array.isArray(result?.destinations) ? result.destinations : []), result?.destination], snap.accountKey);
    view.setInviteValue?.('');
    core.machine.completeEnter();
    core.enteredAs = core.enteredKind(snap);
    enterSpace(target, { fromSwitch });
  }

  async function triggerEnter() {
    if (core.disposed || core.busyAction !== null) return;
    if (typeof options.onEnter !== 'function') {
      core.machine.failEnter('들어갈 공간을 여는 동작이 설정되지 않았습니다.');
      core.render();
      return;
    }
    const snapshotAtStart = core.machine.read();
    const runId = ++core.asyncSeq;
    const startGen = snapshotAtStart.generation;
    const startAccountKey = snapshotAtStart.accountKey;
    core.busyAction = 'enter';
    core.render();
    let after = null;
    try {
      const result = await options.onEnter({ generation: startGen, accountKey: startAccountKey, state: snapshotAtStart });
      if (!isEnterRunValid(runId, startGen, startAccountKey)) return;
      if (result && result.ok === false) {
        core.machine.failEnter(trimmed(result.message) || '배정된 공간을 열지 못했습니다. 다시 시도해 주세요.');
      } else if (result && (result.action === 'workspace' || (result.workspace && typeof result.workspace === 'object'))) {
        core.workspaceNeedsRetry = false;
        clearFeedback();
        const moved = core.machine.enterToWorkspace(result.workspace || {});
        if (!moved.ok) core.machine.failEnter('공간 정보를 보이지 못했습니다. 다시 시도해 주세요.');
        else rememberAssigned(moved.state.workspace?.destinations, startAccountKey);
      } else if (result && result.action === 'purpose') {
        core.workspaceNeedsRetry = false;
        clearFeedback();
        // 호스트는 고르기 화면 없이 솔리오로 보내며 배정된 공간 목록만 넘긴다. 펼침이 그 공간을 안다(유호님 11-21).
        // 조회가 다 확인되지 않았으면 그 까닭도 넘긴다. 펼침이 「다시 확인」을 둔다(PC 검수 F1)
        rememberAssigned(result.destinations || [], startAccountKey, result.assignmentCheck);
        const mode = result.purposeMode === 'existing' ? 'existing' : 'onboarding';
        const moved = core.machine.enterToPurpose({ mode });
        if (!moved.ok) {
          if (mode === 'existing') core.machine.failEnter('계정 연결 상태를 확인하지 못했습니다. 다시 시도해 주세요.');
          else after = () => completeEntryWith({});
        } else {
          after = () => runEnterDefault();
        }
      } else {
        core.workspaceNeedsRetry = false;
        rememberAssigned(result?.destinations || (result?.destination ? [result.destination] : []), startAccountKey);
        after = () => completeEntryWith(result);
      }
    } catch (err) {
      if (!isEnterRunValid(runId, startGen, startAccountKey)) return;
      core.machine.failEnter(trimmed(err?.userMessage) || '배정된 공간을 불러오지 못했습니다. 네트워크 연결을 확인한 뒤 다시 시도해 주세요.');
    } finally {
      if (runId === core.asyncSeq) core.busyAction = null;
    }
    if (core.disposed) return;
    if (after) after();
    else core.render();
  }

  /* 고르기 화면 없이 솔리오로 간다. 온보딩이 남은 계정이면 호스트가 not-asked를 남긴다(설계 7절) */
  async function runEnterDefault() {
    if (core.disposed || core.busyAction !== null) return;
    const snap = core.machine.read();
    if (snap.phase !== 'purpose' || snap.purposeOrigin !== 'entering') return;
    const context = buildPurposeContext(snap);
    if (!context.accountKey || context.generation === null || snap.accountKey !== context.accountKey) {
      core.machine.failEnter('계정 연결 상태를 확인하지 못했습니다. 다시 시도해 주세요.');
      core.render();
      return;
    }
    const handler = typeof options.onEnterDefault === 'function'
      ? options.onEnterDefault
      : (typeof options.onSelectPurpose === 'function' ? ctx => options.onSelectPurpose('solio', ctx) : null);
    if (!handler) { completeEntryWith({}); return; }
    const runId = ++core.asyncSeq;
    core.busyAction = 'purpose';
    core.render();
    let result;
    try {
      result = await handler(context);
    } catch {
      result = { ok: false, message: '솔리오를 열지 못했습니다. 다시 시도해 주세요.' };
    } finally {
      if (runId === core.asyncSeq) core.busyAction = null;
    }
    if (!isPurposeRunValid(runId, context)) { if (!core.disposed) core.render(); return; }
    if (result && result.ok === false) {
      core.machine.failEnter(trimmed(result.message) || '솔리오를 열지 못했습니다. 다시 시도해 주세요.');
      core.render();
      return;
    }
    completeEntryWith({});
  }

  async function runSelectWorkspace(destination) {
    const dest = normalizePortalWorkspaceDestination(destination);
    if (core.disposed || core.busyAction !== null || !dest) return false;
    const snap = core.machine.read();
    if (snap.phase !== 'workspace' || !snap.workspace?.destinations?.includes(dest)) return false;
    if (!snap.accountKey || snap.generation === null || snap.workspaceAccountKey !== snap.accountKey) {
      core.feedback.workspace = '계정 연결 상태를 확인하지 못했습니다. 다시 시도해 주세요.';
      core.render();
      return false;
    }
    if (typeof options.onSelectWorkspace !== 'function') { completeEntryWith({ destination: dest }); return true; }
    clearFeedback();
    const context = buildWorkspaceContext(snap);
    const runId = ++core.asyncSeq;
    core.busyAction = 'select-workspace';
    core.render();
    let after = null;
    try {
      const result = await options.onSelectWorkspace(dest, context);
      if (!isWorkspaceRunValid(runId, context)) return false;
      if (result && result.ok === false) {
        core.workspaceNeedsRetry = true;
        if (result.workspace && typeof result.workspace === 'object') core.machine.updateWorkspace(result.workspace, { accountKey: context.accountKey });
        core.feedback.workspace = faceSentence(result.message) || '고른 공간을 열지 못했습니다. 다시 확인한 뒤 시도해 주세요.';
        return false;
      }
      core.workspaceNeedsRetry = false;
      after = () => completeEntryWith({ ...result, destination: result?.destination || dest });
      return true;
    } catch {
      if (!isWorkspaceRunValid(runId, context)) return false;
      core.workspaceNeedsRetry = true;
      core.feedback.workspace = '고른 공간을 열지 못했습니다. 다시 확인한 뒤 시도해 주세요.';
      return false;
    } finally {
      if (runId === core.asyncSeq) core.busyAction = null;
      if (!core.disposed) { if (after) after(); else core.render(); }
    }
  }

  async function runRetryWorkspace() {
    if (core.disposed || core.busyAction !== null) return false;
    const snap = core.machine.read();
    if (snap.phase !== 'workspace') return false;
    const handler = typeof options.onRetryWorkspace === 'function' ? options.onRetryWorkspace : options.onEnter;
    if (typeof handler !== 'function') return false;
    if (!snap.accountKey || snap.generation === null || snap.workspaceAccountKey !== snap.accountKey) {
      core.feedback.workspace = '계정 연결 상태를 확인하지 못했습니다. 다시 시도해 주세요.';
      core.render();
      return false;
    }
    clearFeedback();
    const context = buildWorkspaceContext(snap);
    const runId = ++core.asyncSeq;
    core.busyAction = 'retry-workspace';
    core.render();
    let after = null;
    try {
      const result = await handler(context);
      if (!isWorkspaceRunValid(runId, context)) return false;
      if (result && result.ok === false) {
        if (result.workspace && typeof result.workspace === 'object') core.machine.enterToWorkspace(result.workspace);
        core.feedback.workspace = faceSentence(result.message) || '공간을 다시 확인하지 못했습니다. 잠시 뒤 다시 시도해 주세요.';
        return false;
      }
      if (result && (result.action === 'workspace' || (result.workspace && typeof result.workspace === 'object'))) {
        core.workspaceNeedsRetry = false;
        const moved = core.machine.enterToWorkspace(result.workspace || {});
        if (moved.ok) { rememberAssigned(moved.state.workspace?.destinations, context.accountKey); core.focus('first-name'); }
        return true;
      }
      if (result && result.action === 'purpose') {
        core.workspaceNeedsRetry = false;
        // 이번 답이 알려 준 배정만 기억한다. 배정이 없다고 확인됐으면 앞에서 기억한 공간이 비고(0.4.95 원천 후보 검수 B5),
        // 확인된 공간이나 다 확인하지 못한 까닭이 함께 왔으면 첫 진입처럼 남긴다
        rememberAssigned(result.destinations || [], context.accountKey, result.assignmentCheck);
        const mode = result.purposeMode === 'existing' ? 'existing' : 'onboarding';
        const moved = core.machine.workspaceToPurpose({ mode, returnToWorkspace: false });
        if (!moved.ok) {
          if (mode === 'existing') { core.feedback.workspace = '계정 연결 상태를 확인하지 못했습니다. 다시 시도해 주세요.'; return false; }
          after = () => completeEntryWith({});
        } else {
          after = () => runEnterDefault();
        }
        return true;
      }
      core.workspaceNeedsRetry = false;
      after = () => completeEntryWith(result);
      return true;
    } catch {
      if (!isWorkspaceRunValid(runId, context)) return false;
      core.feedback.workspace = '공간을 다시 확인하지 못했습니다. 잠시 뒤 다시 시도해 주세요.';
      return false;
    } finally {
      if (runId === core.asyncSeq) core.busyAction = null;
      if (!core.disposed) { if (after) after(); else core.render(); }
    }
  }

  async function runContinuePersonal() {
    if (core.disposed || core.busyAction !== null) return false;
    const snap = core.machine.read();
    if (snap.phase !== 'workspace' || snap.workspace?.canContinuePersonal === false) return false;
    if (!snap.accountKey || snap.generation === null || snap.workspaceAccountKey !== snap.accountKey) {
      core.feedback.workspace = '계정 연결 상태를 확인하지 못했습니다. 다시 시도해 주세요.';
      core.render();
      return false;
    }
    clearFeedback();
    if (typeof options.onContinuePersonal !== 'function') { completeEntryWith({}); return true; }
    const context = buildWorkspaceContext(snap);
    const runId = ++core.asyncSeq;
    core.busyAction = 'continue-personal';
    core.render();
    let after = null;
    try {
      const result = await options.onContinuePersonal(context);
      if (!isWorkspaceRunValid(runId, context)) return false;
      if (result && result.ok === false) {
        core.feedback.workspace = faceSentence(result.message) || '솔리오를 열지 못했습니다. 다시 시도해 주세요.';
        return false;
      }
      core.workspaceNeedsRetry = false;
      if (result && result.action === 'purpose') {
        const mode = result.purposeMode === 'existing' ? 'existing' : 'onboarding';
        const moved = core.machine.workspaceToPurpose({ mode, returnToWorkspace: false });
        if (!moved.ok) {
          if (mode === 'existing') { core.feedback.workspace = '계정 연결 상태를 확인하지 못했습니다. 다시 시도해 주세요.'; return false; }
          after = () => completeEntryWith({});
        } else {
          after = () => runEnterDefault();
        }
        return true;
      }
      after = () => completeEntryWith({});
      return true;
    } catch {
      if (!isWorkspaceRunValid(runId, context)) return false;
      core.feedback.workspace = '솔리오를 열지 못했습니다. 다시 시도해 주세요.';
      return false;
    } finally {
      if (runId === core.asyncSeq) core.busyAction = null;
      if (!core.disposed) { if (after) after(); else core.render(); }
    }
  }

  async function runSignIn() {
    if (core.disposed || core.busyAction !== null || typeof options.onSignIn !== 'function') return;
    clearFeedback();
    const runId = ++core.asyncSeq;
    const startGen = core.machine.read().generation;
    core.busyAction = 'signin';
    core.machine.beginSignIn();
    core.render();
    try {
      // PC 단일 로그인 계약에서는 없는 공급자 인자를 넘기지 않는다
      const result = await options.onSignIn();
      if (!isRunValid(runId, startGen)) return;
      if (result && result.ok === false) {
        core.machine.receiveAuth({ status: 'signed-out', generation: startGen });
        core.machine.showAuthPanel();
        if (result.code !== 'AUTH_CANCELLED') core.feedback.auth = faceSentence(result.message) || '로그인을 시작하지 못했습니다. 다시 시도해 주세요.';
      }
    } catch {
      if (!isRunValid(runId, startGen)) return;
      core.machine.receiveAuth({ status: 'error', generation: startGen, errorMessage: '로그인 화면을 열지 못했습니다. 잠시 뒤 다시 시도해 주세요.', retryable: false });
    } finally {
      if (runId === core.asyncSeq) core.busyAction = null;
      if (!core.disposed) core.render();
    }
  }

  /* PC는 가입이 로그인이 아니다. 묻는 화면에 머물고 단추 아래에 한 줄을 둔다(설계 17절 3) */
  async function runSignUp() {
    if (core.disposed || core.busyAction !== null || typeof options.onSignUp !== 'function') return;
    clearFeedback();
    const runId = ++core.asyncSeq;
    const startGen = core.machine.read().generation;
    core.busyAction = 'signup';
    core.render();
    try {
      const result = await options.onSignUp();
      if (!isRunValid(runId, startGen)) return;
      if (result && result.ok === false) core.feedback.auth = faceSentence(result.message) || '가입 화면을 열지 못했습니다. 잠시 뒤 다시 눌러 주세요.';
      else core.feedback.note = '브라우저에서 가입한 뒤 「로그인」을 눌러 주세요.';
    } catch {
      if (!isRunValid(runId, startGen)) return;
      core.feedback.auth = '가입 화면을 열지 못했습니다. 잠시 뒤 다시 눌러 주세요.';
    } finally {
      if (runId === core.asyncSeq) core.busyAction = null;
      if (!core.disposed) core.render();
    }
  }

  /* 검사 실행 길(설계 11절): 본체가 열어 준 때만 로그인 없이 솔리오까지 간다. 보이는 단추는 없다 */
  async function runQaGuest() {
    if (core.disposed || core.busyAction !== null) return false;
    let allowed = false;
    try { allowed = options.allowGuestEntry?.() === true; } catch { allowed = false; }
    if (!allowed || typeof options.onBrowse !== 'function') return false;
    const snap = core.machine.read();
    if (snap.phase !== 'auth' && snap.phase !== 'error') return false;
    clearFeedback();
    const runId = ++core.asyncSeq;
    const startGen = snap.generation;
    core.busyAction = 'browse';
    core.render();
    let entered = false;
    try {
      const result = await options.onBrowse();
      if (!isRunValid(runId, startGen)) return false;
      if (result && result.ok === false) { core.feedback.auth = faceSentence(result.message) || '화면을 열지 못했습니다. 다시 눌러 주세요.'; return false; }
      if (result && result.action === 'purpose' && typeof options.onSelectPurpose === 'function') {
        core.machine.openPurpose({ origin: 'browse' });
        const context = buildPurposeContext(core.machine.read());
        const chosen = await options.onSelectPurpose('solio', context);
        if (!isPurposeRunValid(runId, context)) return false;
        if (chosen && chosen.ok === false) { core.machine.closePurpose(); core.feedback.auth = faceSentence(chosen.message) || '화면을 열지 못했습니다. 다시 눌러 주세요.'; return false; }
      }
      core.machine.completeBrowse();
      core.enteredAs = core.enteredKind(core.machine.read());
      entered = true;
      return true;
    } catch {
      if (!isRunValid(runId, startGen)) return false;
      if (core.machine.read().phase === 'purpose') core.machine.closePurpose();
      core.feedback.auth = '화면을 열지 못했습니다. 다시 눌러 주세요.';
      return false;
    } finally {
      if (runId === core.asyncSeq) core.busyAction = null;
      if (!core.disposed) { if (entered) enterSpace('solio'); else core.render(); }
    }
  }

  function isInviteRunValid(runId, startGen, startAccountKey) {
    if (!isRunValid(runId, startGen)) return false;
    const cur = core.machine.read();
    return cur.phase === 'invite' && cur.accountKey === startAccountKey;
  }

  /* 묻는 화면의 코드 칸에서 낸다. invite 단계로 들어가 그린 뒤에 onInvite를 부른다(설계 6절) */
  async function runInviteSubmit() {
    if (core.disposed || core.busyAction !== null || typeof options.onInvite !== 'function') return;
    const snap0 = core.machine.read();
    if (snap0.phase !== 'auth' && snap0.phase !== 'invite') return;
    core.feedback.inviteError = '';
    core.feedback.inviteStatus = '';
    core.feedback.note = '';
    const rawValue = String(view.getInviteValue?.() ?? '');
    if (!rawValue.trim()) { core.render(); return; }
    const validated = validatePortalInviteInput(rawValue);
    if (!validated.ok) {
      core.feedback.note = faceSentence(validated.message);
      core.focus('code');
      core.render();
      return;
    }
    if (snap0.phase !== 'invite') core.machine.openInvite();
    const snapAtStart = core.machine.read();
    if (snapAtStart.phase !== 'invite') { core.render(); return; }
    const runId = ++core.asyncSeq;
    const startGen = snapAtStart.generation;
    const startAccountKey = snapAtStart.accountKey;
    core.busyAction = 'invite';
    core.render();
    let after = null;
    try {
      const result = await options.onInvite(validated.value, { kind: validated.kind, pathname: validated.pathname });
      if (!isInviteRunValid(runId, startGen, startAccountKey)) return;
      // 직원 문서가 초대를 받은 뒤 답을 잃었다(HANDOFF_UNCONFIRMED). 그 문서는 Workspace 뷰에 남아 있으니 회원은 Workspace로 데려가 이어 가게 한다(4단계 설계 3.4, 검토 R5)
      if (result && result.ok === false && result.code === 'HANDOFF_UNCONFIRMED' && core.slotOf('workspace')?.open && (core.machine.read().authStatus === 'signed-in' || core.machine.read().accountKey)) {
        view.setInviteValue?.('');
        after = () => completeEntryWith({ destination: '/' });
        return;
      }
      if (result && result.ok === false) {
        if (view.getInviteValue?.() !== rawValue) view.setInviteValue?.(rawValue);
        core.feedback.inviteError = sanitizeInviteFeedback(result.message, rawValue, validated.value) || '이 초대코드를 확인하지 못했습니다. 받은 코드를 다시 붙여 넣어 주세요.';
        core.focus('retry');
        return;
      }
      view.setInviteValue?.('');
      const target = SPACE_OF_DEST[normalizePortalWorkspaceDestination(result?.destination)] || null;
      // 토큰을 갱신하는 회원(accountKey는 남고 authStatus만 잠깐 바뀜)도 회원 길로 간다. 손님으로 보면 「PULSE 닫기」가 묻는 화면으로 데려갔다(0.5.2 공개 후보 카본 B1)
      if (result?.keepOpen !== true && (core.machine.read().authStatus === 'signed-in' || core.machine.read().accountKey) && target) {
        after = () => completeEntryWith({ destination: result.destination });
        return;
      }
      // 손님의 PULSE 초대는 창 안의 PULSE로 들어간다. 바깥 창이 없으니 들어가지 않으면 PULSE가 보이지 않는다(설계 검토 R1)
      if (result?.keepOpen !== true && target === 'pulse' && core.embed) {
        after = () => { core.guestPulse = true; completeEntryWith({ destination: result.destination }); };
        return;
      }
      // 손님의 초대가 받아지면 구 안으로 들어가지 않고 한 줄로 남는다(설계 17절 2)
      core.feedback.inviteStatus = '초대받은 공간을 열었습니다. 열린 창에서 이어 가 주세요.';
      core.focus('back');
    } catch {
      if (!isInviteRunValid(runId, startGen, startAccountKey)) return;
      if (view.getInviteValue?.() !== rawValue) view.setInviteValue?.(rawValue);
      core.feedback.inviteError = '초대코드를 확인하지 못했습니다. 잠시 뒤 다시 넣어 주세요.';
      core.focus('retry');
    } finally {
      if (runId === core.asyncSeq) core.busyAction = null;
      if (!core.disposed) { if (after) after(); else core.render(); }
    }
  }

  /* 「취소」, 「다시 시도」, 「돌아가기」. 「다시 시도」는 넣었던 코드를 골라 둔 채 남긴다(설계 17절 4) */
  function closeInvite() {
    if (core.disposed || core.machine.read().phase !== 'invite') return;
    const hadBusyInvite = core.busyAction === 'invite';
    const wasError = Boolean(core.feedback.inviteError);
    const wasDone = Boolean(core.feedback.inviteStatus);
    if (hadBusyInvite) { core.asyncSeq += 1; core.busyAction = null; }
    core.feedback.inviteError = '';
    core.feedback.inviteStatus = '';
    if (wasDone) view.setInviteValue?.('');
    core.machine.closeInvite();
    if (hadBusyInvite) options.onCancelInvite?.();
    core.render();
    // 단계가 바뀌며 정한 초점(code) 뒤에 덮어쓴다. 오류 뒤에는 넣었던 코드를 골라 둔다
    core.focus(wasError ? 'code-select' : 'code');
    core.render();
  }

  async function runRetryAuth() {
    if (core.disposed || core.busyAction !== null || typeof options.onRetry !== 'function') return;
    const runId = ++core.asyncSeq;
    const startGen = core.machine.read().generation;
    core.busyAction = 'retry';
    core.machine.beginRetryCheck();
    core.render();
    try {
      const result = await options.onRetry();
      if (!isRunValid(runId, startGen)) return;
      if (result && result.ok === false) {
        core.machine.receiveAuth({ status: 'error', generation: core.machine.read().generation, errorMessage: trimmed(result.message) || '저장된 로그인을 다시 확인하지 못했습니다.', retryable: true, immediate: core.isImmediateEntry() });
      }
    } catch {
      if (!isRunValid(runId, startGen)) return;
      core.machine.receiveAuth({ status: 'error', generation: core.machine.read().generation, errorMessage: '네트워크 연결을 확인한 뒤 다시 눌러 주세요.', retryable: true, immediate: core.isImmediateEntry() });
    } finally {
      if (runId === core.asyncSeq) core.busyAction = null;
      if (!core.disposed) core.render();
    }
  }

  async function runCancelSignIn() {
    if (core.disposed || typeof options.onCancelSignIn !== 'function') return;
    const runId = ++core.asyncSeq;
    core.busyAction = 'cancel';
    core.render();
    try {
      await options.onCancelSignIn();
      if (core.disposed || runId !== core.asyncSeq) return;
      core.machine.receiveAuth({ status: 'signed-out', generation: core.machine.read().generation });
      core.machine.showAuthPanel();
    } catch {
      // 취소에 실패하면 호스트의 다음 상태 알림을 기다린다
    } finally {
      if (runId === core.asyncSeq) core.busyAction = null;
      if (!core.disposed) core.render();
    }
  }

  async function runSwitchAccount() {
    if (core.disposed || core.busyAction !== null || typeof options.onSwitchAccount !== 'function') return;
    const runId = ++core.asyncSeq;
    core.busyAction = 'switch';
    core.render();
    try {
      await options.onSwitchAccount();
      if (core.disposed || runId !== core.asyncSeq) return;
      core.workspaceNeedsRetry = false;
      core.leaveToAsk({ status: 'signed-out' });
    } catch {
      // 바꾸지 못하면 지금 화면을 지킨다
    } finally {
      if (runId === core.asyncSeq) core.busyAction = null;
      if (!core.disposed) core.render();
    }
  }

  // 다른 조각이 부르는 이름
  Object.assign(core, {
    queue, resetOrbQueue, ensureOrb, startIntro, scheduleAutoZoom, cancelAutoZoom, startZoom, wake, enterSpace, arrive, clearFeedback,
    rememberAssigned, recheckSpaces, completeEntryWith, triggerEnter, runEnterDefault, runSelectWorkspace, runRetryWorkspace,
    runContinuePersonal, runSignIn, runSignUp, runQaGuest, runInviteSubmit, closeInvite, runRetryAuth, runCancelSignIn, runSwitchAccount,
  });
}
