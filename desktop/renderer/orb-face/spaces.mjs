// 들어온 뒤의 공간 열기, 옛 화면, 곁방, 로그아웃과 계정 바뀜.
// 조립: ../orb-face.mjs
import { normalizeAuthStatus } from '../portal-entry-state.mjs';
import { SETUP_FIRST } from '../solio-places.mjs';
import { ASIDE_ROOMS } from '../orb-rooms.mjs';
import { READ_KEYS, ORB_RETURNING_KEY, DEST_OF_SPACE, EXTERNAL_SPACES, faceSentence, writeStorage } from './constants.mjs';

export function installSpaces(core) {
  const { view, options, storage } = core;

  /* ── 들어온 뒤 ── */
  /* 구 곁의 펼침을 연다. pin이면 눌러서(자판 포함) 연 것이다. 옛 화면이 열려 있으면 조용히 닫고 방으로 돌아와 고정해 연다(설계 검토 1차 2) */
  function openSwitch({ pin = true } = {}) {
    if (core.disposed || core.clientMode() === 'portal' || core.busyAction !== null) return;
    if (core.legacyKind) { closeLegacy({ silent: true }); pin = true; }
    if (core.switchOpen) { if (pin && !core.fanPin) { core.fanPin = true; core.render(); } return; }
    core.switchOpen = true;
    core.todayNote = '';
    core.fanPin = pin;
    core.feedback.switch = '';
    core.recheckNote = '';
    core.render();
  }
  /* 누르면: 닫혀 있으면 고정해 열고, 다가가서 열린 것이면 고정하고, 고정해 둔 것이면 닫는다(시안 toggleFan) */
  function toggleSwitch() {
    if (core.switchOpen && core.fanPin && !core.legacyKind) closeSwitch();
    else openSwitch({ pin: true });
  }
  /* focusHere: Esc로 닫을 때만 초점을 구 단추에 둔다(설계 검토 1차 1). 손이 떠나 닫힐 때는 초점을 옮기지 않는다 */
  function closeSwitch({ focusHere = false, unpinnedOnly = false } = {}) {
    // 다른 공간을 여는 동안에는 닫지 않는다. 닫으면 그 공간의 실패 글이 지금 방에 떴다(0.4.95 원천 후보 검수 D2)
    if (!core.switchOpen || core.busyAction === 'open-space') return;
    if (unpinnedOnly && core.fanPin) return;
    core.switchOpen = false;
    core.fanPin = false;
    core.feedback.switch = '';
    if (focusHere) core.focus('here');
    // Esc가 아닌 닫기(바깥 누름, 다시 누름, 지금 공간 고르기)는 다시 보이는 PULSE로 초점을 보낸다. Esc는 작은 구에 남는다(2단계 규칙, 설계 검토 R3)
    else if (core.bandOn()) core.embedFocusNext = true;
    core.render();
  }

  async function runOpenSpace(target, { reopen = false } = {}) {
    if (core.disposed || core.busyAction !== null) return;
    const dest = DEST_OF_SPACE[target];
    if (!dest || typeof options.onOpenSpace !== 'function') return;
    const snap = core.machine.read();
    if (!core.assignedFor(snap).includes(target)) return; // 배정에 없는 곳은 열지 않는다
    const context = { generation: snap.generation, accountKey: snap.accountKey, state: snap };
    const runId = ++core.asyncSeq;
    core.busyAction = 'open-space';
    core.feedback.switch = '';
    core.render();
    // 창 안의 PULSE가 살아 있거나 손님의 PULSE면 배정을 망으로 다시 묻지 않고 본체의 PULSE 열기(있던 뷰를 다시 씀)로 간다.
    // 겉은 이 계정의 것이다. 계정이 바뀌면 본체가 닫는다(설계 검토 R7)
    const slot = core.slotOf(target);
    const direct = !!slot && typeof slot.embed.open === 'function' && (slot.open || (target === 'pulse' && core.guestPulse));
    let result;
    try {
      result = direct ? await slot.embed.open() : await options.onOpenSpace(dest, context);
    } catch {
      result = { ok: false };
    } finally {
      if (runId === core.asyncSeq) core.busyAction = null;
    }
    if (core.disposed || runId !== core.asyncSeq) return;
    if (core.machine.read().accountKey !== context.accountKey) { core.render(); return; }
    if (result && result.ok === false) {
      core.feedback.switch = faceSentence(result.message) || '그 공간을 열지 못했습니다. 잠시 뒤 다시 시도해 주세요.';
      core.render();
      return;
    }
    if (reopen && core.space === target) { core.render(); return; }
    core.enterSpace(target, { fromSwitch: true });
  }

  function go(target) {
    if (core.disposed || core.busyAction !== null) return;
    if (core.clientMode() === 'portal') {
      // 진입 공간 고르기의 솔리오는 「솔리오로」(개인 공간으로 이어 가기)와 같다. 배정 공간만 runSelectWorkspace로 연다(0.4.95 원천 후보 검수 B3)
      if (target === 'solio') { if (core.machine.read().workspace?.canContinuePersonal !== false) void core.runContinuePersonal(); return; }
      if (DEST_OF_SPACE[target]) void core.runSelectWorkspace(DEST_OF_SPACE[target]);
      return;
    }
    if (EXTERNAL_SPACES.includes(target) || target === 'path') { return; }
    // 펼침에서 공간을 고르면 열려 있던 방을 닫는다. 지금 공간을 고르면 그 공간의 첫 화면으로 돌아온다
    if (core.aside) { core.aside = null; core.rooms.close(); if (target === core.space) core.focus('here'); }
    // 솔리오의 첫 화면은 원클릭 콕핏이다(2026-12-06 2축). 회원이 펼침에서 솔리오를 고르면 콕핏으로 돌아온다
    if (target === core.space && core.space === 'solio' && core.memberShown(core.machine.read()) && core.roomGo('oneclick', { keepFocus: true })) { core.focus('here'); core.render(); return; }
    if (target === core.space) { if (core.switchOpen) closeSwitch(); else core.render(); return; }
    if (target === 'solio') { core.enterSpace('solio', { fromSwitch: true }); return; }
    void runOpenSpace(target);
  }

  /* SYNK Calm(2026-12-08): 본체가 띄우는 Calm 전용 창(desktop/src/calm-window.cjs)으로 연다. 계정과 상관없는 창이고 지금 방은 그대로다.
     열지 못하면(인터넷이 끊겼거나 주소가 아직 없을 때) 그 까닭을 펼침에 말한다. 답이 오는 사이 다른 일이 시작됐거나 계정이 바뀌었으면 말하지 않는다 */
  function calmOn() { return typeof options.onOpenCalm === 'function'; }
  function openCalm() { return !core.disposed && calmOn() && openAway(() => options.onOpenCalm(), 'Calm을 열지 못했습니다. 인터넷 연결을 확인한 뒤 다시 열어 주세요.'); }
  /* 매출 관리 창은 이 회원의 장부를 읽을 수 있을 때만 열린다 */
  function revenueOn(state) { return !!core.moneyApi && core.memberShown(state) && !!state.accountKey; }
  /* 메일로 온 문의를 보는 견적 비서도 따로 뜨는 창이다. 내 가게와 찾기에서는 펼침이, 오늘의 줄과 가게 업무 방에서는 그 자리가 못 연 까닭을 말한다 */
  function estimateOn() { return typeof options.onOpenEstimate === 'function' && core.memberShown(core.machine.read()); }
  function openEstimate() { return !core.disposed && estimateOn() && openAway(() => options.onOpenEstimate(), core.OPS_NOTE.estimate); }
  function estimateHere() { return estimateOn() ? Promise.resolve().then(() => options.onOpenEstimate()).then(r => r?.ok === true, () => false) : false; }
  function openAway(open, sorry) {
    // 누를 때의 곁방과 이동 차례도 적는다. 답을 기다리는 사이 곁방을 열고 닫았거나 다른 방으로 갔으면 말하지 않아 곁방과 펼침이 함께 서지 않는다(Fable F3).
    // 곁방 위에서 Ctrl K로 연 경우는 그 곁방 그대로이면 말한다
    const from = { space: core.space, account: core.machine.read().accountKey || null, aside: core.aside, nav: core.navSeq };
    void Promise.resolve().then(open).catch(() => null).then(result => {
      if (core.disposed || result?.ok) return;
      const moved = core.legacyKind !== null || core.busyAction !== null || core.signingOut || core.space !== from.space || (core.machine.read().accountKey || null) !== from.account
        || core.aside !== from.aside || core.navSeq !== from.nav;
      if (moved) return;
      core.sayInSwitch(faceSentence(result?.message) || sorry);
    });
    return true;
  }

  /* PATH는 브라우저로 연다. 펼침을 닫고 지금 공간에 남는다. 열지 못하면 그 까닭을 펼침에 말한다 */
  function openPath() {
    if (core.disposed || typeof options.onOpenPath !== 'function') return;
    closeSwitch({ focusHere: true });
    const from = { space: core.space, account: core.machine.read().accountKey || null };
    void Promise.resolve().then(() => options.onOpenPath()).catch(() => null).then(result => {
      if (core.disposed || result?.ok) return;
      // 답이 늦게 오는 사이 사람이 다른 화면을 열었거나 다른 일이 돌거나 계정 · 공간이 바뀌었으면 실패 글을 말하지 않는다. 그 화면은 그대로 두고 펼침도 열지 않는다(PC 0.5.14 Fable F3)
      const moved = core.legacyKind !== null || core.aside || core.busyAction !== null || core.signingOut || core.space !== from.space || (core.machine.read().accountKey || null) !== from.account;
      if (moved) return;
      core.sayInSwitch('PATH를 브라우저로 열지 못했습니다. 잠시 뒤 다시 눌러 주세요.');
    });
  }

  function openLegacy(kind, extra) {
    if (core.disposed || typeof options.onOpenLegacy !== 'function' || core.clientMode() === 'portal') return;
    core.inboxShut();
    // 먼저 옛 화면 모습(legacy)으로 바꿔 옛 런처의 잠금을 푼 뒤 연다. 그래야 옛 런처가 그 보기 제목으로 초점을 옮긴다(검수 A4)
    const wasSwitch = core.switchOpen;
    core.switchOpen = false;
    core.fanPin = false;
    core.legacyKind = kind;
    core.focus('legacy');
    core.render();
    try { options.onOpenLegacy(kind, extra); } catch { core.legacyKind = null; core.switchOpen = wasSwitch; core.render(); }
  }
  function closeLegacy({ silent = false } = {}) {
    if (!core.legacyKind) return;
    const kind = core.legacyKind;
    core.legacyKind = null;
    try { options.onCloseLegacy?.(kind); } catch { /* 옛 런처의 일이다 */ }
    // 방에서 연 옛 화면(마을 기록)이면 그 방으로 돌아오고, 초점은 옛 화면을 연 단추로 간다(설계 9.1).
    // 옛 내 계정 화면에서 이름 · 로그인한 곳 · 삭제 요청을 바꿨을 수 있어, 내 계정 방으로 돌아오면 조용히 다시 읽는다(검수)
    if (core.aside === 'account') core.rooms.reloadAccount?.();
    if (!silent) { core.focus(core.aside ? 'legacy-return' : 'here'); core.render(); }
  }

  /* 방을 연다(설계 9.3). 펼침이 열려 있으면 닫고, 옛 화면이 열려 있으면 조용히 닫는다. 초점은 방 맨 위 문장에 둔다 */
  function openAside(name, { svc = null, parent = null, back = null, row = null } = {}) {
    if (core.disposed || core.clientMode() === 'portal' || core.busyAction !== null || !ASIDE_ROOMS.includes(name)) return;
    core.navSeq += 1;
    // 내 계정 방은 회원에게만 있다(손님의 펼침에는 「계정」이 없다)
    if (name === 'account' && (!core.rooms.hasAccount() || !core.memberShown(core.machine.read()))) return;
    // 설정 안에서 다른 곁방에 다녀오는 동안에는 「알림함으로 돌아오기」를 잊지 않는다
    const again = core.inbox.resume && !!parent;
    core.inboxShut();
    core.inbox.resume = again;
    // 커뮤니티 방은 곁방 위에 선다. 곁방(머리의 「설정」 따위)을 열면 알림함처럼 커뮤니티를 닫아 곁방을 맨 앞에 세운다(GPT 2차 검수 GA1)
    view?.closeCommunity?.();
    // 카드가 서 있는 동안 펼침에서 방을 열면 카드를 접고 머리 줄의 「다음 일」로 남긴다. 그 방을 닫으면 첫 화면(카드)으로 돌아간다
    if (!parent) core.asideBack = core.todo.open || (core.aside && core.asideBack === 'todo') ? 'todo' : null;
    core.todo.open = false;
    core.switchOpen = false;
    core.fanPin = false;
    core.feedback.switch = '';
    if (core.legacyKind) closeLegacy({ silent: true });
    core.asideParent = parent && parent.name !== name && ASIDE_ROOMS.includes(parent.name) ? parent : null;
    core.aside = name;
    core.rooms.open(name, { svc, back, row });
    // 설정은 업데이트 줄이 자동 백업 새 판을 보이므로 열 때마다 백업 판을 새로 읽는다(먼저 읽기 시작하면 아래 줄의 읽기는 겹치지 않고 비킨다)
    if (name === 'settings') { core.settingsBackupFeedWait = null; core.syncRead('backup', { anywhere: true, again: true }); }
    if (name === 'pc' || name === 'settings') { core.syncRead('backup', { anywhere: true }); core.syncRead('office', { anywhere: true }); }
    // 다른 방에서 돌아왔으면 방이 그 방을 연 단추에 초점을 둔다(rooms.open의 back). 그 전까지 초점이 숨은 방에 남지 않게만 한다
    core.focus(back ? 'root' : 'aside');
    core.render();
  }
  /* 방을 닫으면 있던 방으로 돌아가고, 초점은 방을 연 자리로 간다. 그 자리가 보이지 않으면 구 단추다 */
  function closeAside({ focusBack = true } = {}) {
    if (!core.aside) return false;
    // 알림함의 「배너와 조용한 시간 설정」으로 연 방이면 닫을 때 알림함으로 돌아온다(그 방 안에서 다른 방에 다녀와도 같다)
    const inboxAgain = core.inbox.resume && focusBack;
    // 연 방으로 돌아가는 것은 사람이 「돌아가기」 · Esc로 닫을 때뿐이다. 조용히 닫으면(focusBack 거짓) 그대로 닫는다(카본 A2)
    if (focusBack && core.asideParent && core.aside !== core.asideParent.name) { const p = core.asideParent; core.asideParent = null; openAside(p.name, { back: { key: p.key, act: p.act } }); core.inbox.resume = inboxAgain; if (core.aside === p.name) return true; }
    core.asideParent = null;
    const back = core.asideBack;
    core.asideBack = null;
    core.aside = null;
    core.rooms.close();
    // 첫 화면(카드)에서 연 방이면 첫 화면으로 돌아간다. 카드에서 그 방으로 간 일이 남아 있으면 「다음 일」처럼 줄 끝으로 보낸다(todoStart).
    // 초점은 방을 연 자리(없으면 구 단추)로 간다. 카드의 꽉 찬 단추로 보내면 다음 Enter가 그 일을 해 버린다
    core.inbox.resume = false;
    if (back === 'todo' && focusBack) {
      let started = false;
      if (core.customAxis) { core.customNav = true; try { started = core.todoStartHere({ keepFocus: true }); } finally { core.customNav = false; } }
      else started = core.todoStart({ keepFocus: true });
      if (started) { if (inboxAgain && core.inboxOpen()) return true; core.focus('aside-return'); core.render(); return true; }
    }
    // 커스텀 목록 위에서 연 곁방(내 PC 진단 · 설정 · 내 계정)을 닫으면 커스텀 목록의 칸으로 돌아온다
    if (core.customAxis && core.prog === 'custom') core.customActiveKey = 'custom';
    if (core.space === 'solio' && core.prog === 'oneclick') core.refreshAgendaToday();
    if (inboxAgain && core.inboxOpen()) return true;
    if (focusBack) core.focus('aside-return');
    core.render();
    return true;
  }

  function foot(action) {
    if (core.disposed || core.busyAction !== null) return;
    // 「계정」은 내 계정 방을, 「설정」은 설정 방을 연다(2단계 둘째 조각 설계 9.3). 설정 방은 손님에게도 있다
    if (action === 'account') { if (core.rooms.hasAccount()) openAside('account'); else openLegacy('account'); return; }
    if (action === 'settings') { openAside('settings'); return; }
    if (action === 'feedback') { core.openTalk(); return; }
    if (action === 'books') { core.openTalk('books'); return; }
    if (action === 'recheck-spaces') { void core.recheckSpaces(); return; }
    // 손님의 「로그인」은 묻는 화면으로 돌아간다. 살아 있는 손님 PULSE는 「PULSE 닫기」와 같은 문으로 먼저 닫는다.
    // 쓰던 글을 남기면 PULSE에 머문다. 숨은 PULSE를 묻는 화면 뒤에 남기면 「돌아가서 저장」이 돌아올 곳이 없다(카본 A1)
    if (action === 'signin') {
      if (!core.guestPulse || core.machine.read().accountKey) return;
      if (core.embeds.pulse?.open && typeof core.embed?.close === 'function') { void core.closeSpace('pulse'); return; }
      core.guestPulse = false; leaveToAsk({ status: 'signed-out' }); core.render(); return;
    }
    if (action === 'logout') {
      // 로그아웃 확인(쓰던 글 물음)이 뜨는 동안에는 PULSE 뷰가 그 대화상자를 가리지 않게 숨겨 둔다(설계 검토 R11)
      core.signingOut = true;
      closeSwitch();
      const done = () => { core.signingOut = false; if (!core.disposed) core.render(); };
      try { void Promise.resolve(options.onSignOut?.()).then(done, done); } catch { done(); /* 옛 런처가 알림으로 알린다 */ }
    }
  }

  /* 들어온 뒤에 로그아웃되거나 계정을 바꾸면 묻는 화면으로 돌아간다(설계 10절) */
  function leaveToAsk(patch) {
    core.navSeq += 1;
    // 넣다 만 초대 원문은 다음에 앉는 사람에게 보이지 않게 비운다(최종 검수)
    view.setInviteValue?.('');
    core.resetOrbQueue();
    core.cancelAutoZoom();
    core.navigationHoldActive = false;
    core.workspaceNeedsRetry = false;
    // 미뤄 둔 트레이 열기와 「돌아가서 저장」은 이 계정의 것이다. 다음 로그인이나 다른 계정에서 스스로 열리지 않게 버린다(4단계 화면 Fable F1)
    core.pendingReveal = null;
    core.pendingMainOpen = null;
    core.mainOpenAfterBusy = null;
    core.switchOpen = false;
    core.fanPin = false;
    if (core.legacyKind) closeLegacy({ silent: true });
    core.aside = null;
    core.asideBack = null;
    core.enteredAs = null;
    // 마지막으로 본 사무실 하위 탭도 이 계정의 것이다. 다음 계정의 첫 사무실은 사무실 원클릭이다(GPT 2차 검수 GA7, 설계 0절 P1-1)
    core.officeLast = 'office-oneclick'; core.statusLast = '';
    // 내 AI 세팅에서 마지막으로 본 방도 이 계정의 것이다
    core.designLast = SETUP_FIRST; core.roomFrom = 'oneclick'; core.moreRow = ''; core.designFocus = null; core.shopReset();
    // 오늘 회차와 열린 시트도 이 계정의 것이다(설계 3-2절, 3-4절)
    core.todayRun = null; core.todayNote = ''; core.bizFrom = 'oneclick';
    // 커스텀 축과 목록도 이 계정의 것이다
    core.customReset();
    core.assigned = [];
    core.assignedAccount = null;
    core.assignedCheck = null;
    core.recheckNote = '';
    core.guestPulse = false;
    core.stopSolio();
    core.stopReads();
    core.prog = 'subs';
    core.clearFeedback();
    core.feedback.switch = '';
    writeStorage(storage, ORB_RETURNING_KEY, null);
    // 구는 지금 자리에서 ask로 커진다. 이어지는 render()가 움직임을 줄에 넣는다
    if (core.orbTarget === 'inside' || core.orbAt === 'void') core.orbAt = core.orbTarget = 'home';
    else core.orbTarget = core.orbAt;
    core.introDone = true;
    return core.machine.reopenAuth(patch);
  }

  function applyAuthUpdate(patch = {}) {
    if (core.disposed) return core.machine.read();
    if (typeof patch.reducedMotion === 'boolean') core.hostReducedMotion = patch.reducedMotion;
    const before = core.machine.read();
    const status = patch.status === undefined ? before.authStatus : normalizeAuthStatus(patch.status);

    // 지금 세대보다 낮은 세대의 알림은 들어온 뒤 판정보다 먼저 버린다(최종 검수)
    if (Number.isFinite(patch.generation) && Number.isFinite(before.generation) && patch.generation < before.generation) return before;
    const keyMoved = core.hearAuthKey(patch);
    // 들어온 뒤의 로그아웃과 계정 바뀜은 단계 기계가 받지 않으므로(406행) 얼굴이 묻는 화면으로 되돌린다
    if (before.phase === 'entered' && core.enteredAs !== null) {
      const signedOut = status === 'signed-out' || status === 'unconfigured';
      const incomingKey = Object.hasOwn(patch, 'accountKey') ? patch.accountKey : undefined;
      const otherAccount = status === 'signed-in' && (
        core.enteredAs !== 'signed-in'
        || (incomingKey !== undefined && incomingKey !== null && before.accountKey !== null && incomingKey !== before.accountKey)
      );
      if ((core.enteredAs === 'signed-in' && signedOut) || otherAccount) {
        if (core.busyAction !== null) { core.asyncSeq += 1; core.busyAction = null; }
        leaveToAsk({ status: signedOut ? status : 'signed-out', generation: patch.generation });
        if (otherAccount) return applyAuthUpdate(patch);
        core.render();
        return core.machine.read();
      }
    }

    const authPatch = {
      status: patch.status,
      generation: patch.generation,
      errorMessage: patch.errorMessage,
      retryable: patch.retryable,
      // 복원된 로그인은 구가 커지지 않고 곧장 들어간다(설계 5절 zooming 줄)
      immediate: core.isImmediateEntry() || (before.phase === 'welcome' && status === 'signed-in'),
    };
    if (Object.hasOwn(patch, 'accountKey')) authPatch.accountKey = patch.accountKey;
    const result = core.machine.receiveAuth(authPatch);
    if (!result.accepted) { if (keyMoved) core.render(); return result.state; }
    if (core.navigationHoldActive && (result.state.phase !== 'entered' || result.accountChanged || result.bindingInvalidated || result.state.authStatus === 'signing-in')) {
      // 들어온 채로 놓으면 붙잡아 둔 구를 도착시킨다. 그냥 끄면 구가 안쪽에 남았다(0.4.95 원천 후보 검수 B6)
      if (result.state.phase === 'entered') core.releaseNavigationHold();
      core.navigationHoldActive = false;
    }
    if (result.accountChanged || result.bindingInvalidated || (core.busyAction === 'invite' && result.state.phase !== 'invite')) {
      const hadBusyInvite = core.busyAction === 'invite';
      if (result.accountChanged || result.bindingInvalidated) view.setInviteValue?.('');
      core.workspaceNeedsRetry = false;
      if (core.busyAction !== null) { core.asyncSeq += 1; core.busyAction = null; }
      if (hadBusyInvite) { core.feedback.inviteError = ''; core.feedback.inviteStatus = ''; options.onCancelInvite?.(); }
    }
    if (result.shouldStartZoom) { core.startZoom(); return core.machine.read(); }
    core.render();
    core.scheduleAutoZoom();
    if (result.shouldTriggerEnter && core.busyAction === null) void core.triggerEnter();
    // 솔리오에 있는 동안 계정이 돌아왔는데 자료가 그 계정 것이 아니거나, 읽을 수 있게 되었는데 아직 읽지 않았으면 읽는다(다시 검수 -b · -c, 설계 검토 3차)
    const after = core.machine.read();
    // 로그아웃하거나 계정이 바뀌면 카드에서 누른 시작의 표시를 버린다(-r2 FA1)
    if (core.backupStartAsk && core.backupStartAsk.account !== after.accountKey) core.backupStartAsk = null;
    // 조용한 다시 확인은 계정 장애 한 번에 네 번까지다. 새 장애는 signed-in이던 계정이 우리 확인 밖에서 signed-in을 벗어날 때 시작한다.
    // signed-in 알림으로는 되돌리지 않는다. 알림마다 되돌리면 두 번 거절한 기다림에서 네 번 상한이 풀렸다(다시 검수 -e · -f).
    // 그 밖에 되돌리는 곳은 본체가 읽기를 받아 준 답, 구독 알림, 계정 정리뿐이다
    if (before.authStatus === 'signed-in' && after.authStatus !== 'signed-in' && !core.sol.authChecking) core.sol.authChecks = 0;
    if (after.phase === 'entered' && core.space === 'solio' && core.memberShown(after)) {
      if (core.sol.account !== after.accountKey || core.solioNeedsRead(after)) core.startSolio();
      else if (core.solioReadable(after) && core.sol.rereadAfterAuth && !core.sol.checking) { core.sol.rereadAfterAuth = false; void core.reread(); }
      // 들어올 때 읽을 수 없었던(갱신 중) 방문자 분석과 계정 건강은 읽을 수 있게 되면 한 번 읽는다
      core.syncReads();
      // 같은 때 거절된 정본과 수집기 판도 한 번 더 읽는다. 오늘 목록에 읽지 못한 곳으로 남지 않게 한다
      if ((before.authStatus !== 'signed-in' || core.agendaStatus === 'auth') && after.authStatus === 'signed-in') {
        core.refreshAgendaToday();
        for (const k of ['std', 'canon', 'collect', 'money', 'bots', 'calls']) if (core.extra[k].got === 'failed') void core.extraRead(k);
      }
    } else {
      // 솔리오 밖에서 계정이 바뀌거나 회원이 아니게 되어도 앞 계정의 답을 남기지 않는다
      const who = core.memberShown(after) ? after.accountKey : null;
      for (const key of READ_KEYS) if (core.reads[key].account !== undefined && core.reads[key].account !== who) core.stopRead(key);
    }
    return core.machine.read();
  }

  // 다른 조각이 부르는 이름
  Object.assign(core, {
    openSwitch, toggleSwitch, closeSwitch, runOpenSpace, go, calmOn, openCalm, revenueOn, estimateOn, openEstimate, estimateHere, openLegacy, closeLegacy, openAside, closeAside, foot,
    leaveToAsk, applyAuthUpdate,
  });
}
