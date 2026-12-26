// 검정 구 얼굴의 컨트롤러(PC 클라이언트 1단계). 설계: docs/디자인/플랫폼_클라이언트_검정구_20261116/1단계_구현설계.md 4~14절.
// 이 파일은 DOM을 건드리지 않는다. 단계 기계를 부르고 호스트의 콜백을 부른 뒤, 지금 보일 장면 하나를 화면(view)에 넘긴다.
// 화면은 orb-face-view.mjs가 그리고, Node 시험(desktop/tests/orb-face.test.mjs)은 기록용 가짜 화면으로 이 컨트롤러를 돌린다.
// 실행 번호, 계정 결속 확인, 초대 원문 다루기는 지금 얼굴(portal-entry.mjs)의 규칙을 그대로 옮겨 적었다.
// 그 파일은 웹과 같이 써서 고칠 수 없으므로 일부러 다시 적은 것이다(웹 화면을 다시 지을 때 함께 쓰는 컨트롤러로 뽑아낸다).
// 조립 파일이다. 역할별 조각은 orb-face/ 아래에 있고, 조각끼리 나눠 쓰는 상태와 함수는 core 한 자리로 오간다.
// 조각은 먼저 함수와 빈 상태를 core에 싣고(install), 다 실린 뒤 다리를 잇는 문장(init)을 원래 차례로 돌린다. 조각은 이 파일을 import하지 않는다.
import { SETUP_WINDOWS, LEDGER } from './solio-places.mjs';
import { createOrbFaceView } from './orb-face-view.mjs';
import { createStdBridge } from './solio-std-bridge.mjs';
import { CHECKUP_AXIS_PROGS, OFFICE_AXIS_PROGS, DESIGN_AXIS_PROGS, axisRoomOf } from './solio-oneclick-hub.mjs';
import { ORB_LOOK, PULSE_BAND, faceSentence } from './orb-face/constants.mjs';
import { installState } from './orb-face/state.mjs';
import { installTodayDeck } from './orb-face/today-deck.mjs';
import { installOpsAgenda } from './orb-face/ops-agenda.mjs';
import { installScenes } from './orb-face/scenes.mjs';
import { installTodo } from './orb-face/todo.mjs';
import { installNavigation } from './orb-face/navigation.mjs';
import { installShop } from './orb-face/shop.mjs';
import { installCheckup } from './orb-face/checkup.mjs';
import { installOfficeBots } from './orb-face/office-bots.mjs';
import { installOfficeSweep } from './orb-face/office-sweep.mjs';
import { installRoomScene } from './orb-face/room-scene.mjs';
import { installNativeViews } from './orb-face/native-views.mjs';
import { installEntry } from './orb-face/entry.mjs';
import { installSpaces } from './orb-face/spaces.mjs';
import { installReads } from './orb-face/reads.mjs';
import { installEveningMoon } from './orb-face/evening-moon.mjs';

export {
  ORB_LOOK, SOLIO_PROGRAMS, ORB_TIMING, SWEEP_TIMING, ORB_RETURNING_KEY, SOLIO_TODO_KEY, SOLIO_CUSTOM_MENU_KEY, PULSE_BAND,
  assignmentCheckLead, faceSentence, unconfiguredReason, sanitizeInviteFeedback, workspaceLead,
} from './orb-face/constants.mjs';

/**
 * 새 얼굴의 컨트롤러. view는 아래를 갖춘 화면이다(orb-face-view.mjs, 시험에서는 기록용 가짜).
 *   render(scene) · intro(kind, {delay, ms}) · hurryIntro() · move(pose, {ms, ease, face}) · dive(space, ms) · arrive(space, sigKind)
 *   getInviteValue() · setInviteValue(value, {select}) · isHidden() · prefersReducedMotion() · dispose()
 * options는 지금 얼굴이 받는 것(호스트의 콜백)과 새 콜백(onEnterDefault, onOpenSpace), PC 쪽 옵션(onOpenLegacy, onCloseLegacy, onSignOut, subscriptions, rooms, allowGuestEntry, look)이다.
 */
export function createOrbFaceController({ view, options = {}, env = {} } = {}) {
  if (!view) throw new Error('검정 구 얼굴에는 화면이 필요합니다.');
  const setTimer = env.setTimeout || globalThis.setTimeout;
  const clearTimer = env.clearTimeout || globalThis.clearTimeout;
  const setTick = env.setInterval || globalThis.setInterval;
  const clearTick = env.clearInterval || globalThis.clearInterval;
  const now = env.now || (() => Date.now());
  const storage = env.storage ?? null;
  const look = { ...ORB_LOOK, ...(options.look && typeof options.look === 'object' ? options.look : {}) };
  const subs = options.subscriptions && typeof options.subscriptions.snapshot === 'function' ? options.subscriptions : null;
  const bridgeOf = v => (v && typeof v.snapshot === 'function' ? v : null);
  const readApi = { visits: bridgeOf(options.siteVisits), health: bridgeOf(options.snsHealth), backup: bridgeOf(options.solioBackup), office: bridgeOf(options.office), workflows: bridgeOf(options.workflowBoard), rsi: bridgeOf(options.rsiHealth), bizplan: bridgeOf(options.solioBizplan) };
  const core = { view, options, setTimer, clearTimer, setTick, clearTick, now, storage, look, subs, readApi };
  Object.assign(core, { render, releaseNavigationHold });
  const inits = [
    installState, installTodayDeck, installOpsAgenda, installScenes, installTodo, installNavigation, installShop, installCheckup, installOfficeBots,
    installOfficeSweep, installRoomScene, installNativeViews, installEntry, installSpaces, installReads, installEveningMoon,
  ].map(install => install(core));
  for (const init of inits) init?.();

  function render() {
    if (core.disposed) return;
    if (core.share && !core.shareRoomShown()) core.dropShare();
    // 하던 일이 끝났으면 그동안 온 트레이 열기를 잇는다(4단계 화면 Fable F3)
    if (core.mainOpenAfterBusy && core.busyAction === null) { const name = core.mainOpenAfterBusy; core.mainOpenAfterBusy = null; queueMicrotask(() => core.openFromMain(name)); }
    const state = core.machine.read();
    if (state.phase !== 'entered' && core.navigationHoldActive) core.navigationHoldActive = false;
    if (state.phase !== core.lastPhase) {
      if (state.phase === 'auth' || state.phase === 'signing-in') core.freshSignIn = true;
      core.onPhaseChange(state, core.lastPhase);
      core.lastPhase = state.phase;
    }
    core.ensureOrb(state);
    // 로그아웃하거나 계정 · 공간이 바뀌면 「피드백 · 문의」 창을 닫는다(적던 글은 그 계정의 자리에 남는다)
    if (core.overlayAs && core.talkStale(core.overlayAs, core.overlayKey, state)) { core.overlayAs = ''; core.overlayKey = null; core.productRooms.close('overlay'); }
    if (core.talkAs && core.talkStale(core.talkAs, core.talkKey, state)) { core.talkAs = ''; core.talkKey = null; core.productRooms.close('talk'); view.closeFeedback?.(); view.closeExport?.(); view.closeMotif?.(); view.closeBooks?.(); view.closeChief?.(); view.closePick?.(); view.closeShortform?.(); }
    const scene = core.buildScene();
    view.render(scene);
    const announced = `${scene.active}|${scene.phase}|${scene.mode}`;
    if (announced !== core.lastAnnounced) {
      core.lastAnnounced = announced;
      const detail = { active: scene.active, blockShortcuts: scene.blockShortcuts, phase: scene.phase, authStatus: scene.authStatus, mode: scene.mode };
      try { options.onActiveChange?.(scene.active, detail); } catch { /* 호스트의 일이다 */ }
      view.emitState?.(detail);
    }
    core.syncEmbed();
    core.syncBackupDoor(scene);
    core.syncWorkflowBoardDoor(scene);
    // synk-solio 낱말로 연 방은 그리기가 끝난 뒤에 잇는다(그리기 안에서 다시 그리지 않게)
    if (core.pendingFill && !core.fillDrain) core.fillDrain = setTimer(() => { core.fillDrain = null; if (core.drainStoreFill()) render(); }, 0);
    if (!core.copyDrain && core.copyTurn.due) core.copyDrain = setTimer(() => { core.copyDrain = null; core.copyTurn.catchUp(); }, 0);
    if (core.pendingBackupTopic && !core.backupDrain) core.backupDrain = setTimer(() => { core.backupDrain = null; if (core.drainBackupTopic()) render(); }, 0);
    core.syncClock(scene);
    core.syncMoon();
    core.syncSchedule();
    core.syncAuthRecheck(scene);
    // 「한 번에 처리」 줄에 원클릭 일이 있으면 원클릭 방이 아니어도 읽는다. 엔진 창에서 끝낸 일이 줄에서 빠져야 카드가 넘어간다(Fable F1)
    const todoBackup = scene.room?.todo?.watchBackup || null;
    // 원클릭 콕핏에서 02 백업이 엔진의 답을 기다리는 동안에도 빠르게 읽어, 백업이 끝나면 콕핏이 저절로 풀린다(Fable 설계 검토 P1-2)
    const ocStage = core.reads.backup.account === core.machine.read().accountKey ? core.reads.backup.result?.oneclick?.stage : null;
    const cockpitWait = scene.room?.prog === 'oneclick' && !core.aside && !core.todo.open && (scene.room?.cockpit?.rows?.find(r => r.key === 'backup')?.waiting === true || ocStage === 'sent' || ocStage === 'claimed');
    // 설정 방이 열려 있는 동안 자동 백업 새 판을 설치 중이거나(Windows 교체 중 .old 일시 미감지 포함, GA1) 피드 조회가 진행 중(만료 캐시 포함, r2 GA2 · 가시 구간 60초 상한 r2 CA1 · r3 GA1 · GA3)이면 빠르게 다시 읽는다
    const settingsAcc = core.machine.read().accountKey;
    if (core.settingsBackupInstall && (core.settingsBackupInstall.account !== settingsAcc || now() >= core.settingsBackupInstall.until)) core.settingsBackupInstall = null;
    if (core.settingsBackupFeedWait && core.settingsBackupFeedWait.account !== settingsAcc) core.settingsBackupFeedWait = null;
    const settingsBackupOpen = core.aside === 'settings' && scene.mode === 'app' && scene.layer === 'app' && core.memberShown(core.machine.read()) && !!settingsAcc;
    const settingsBackupRes = settingsBackupOpen && core.reads.backup.account === settingsAcc ? core.reads.backup.result : null;
    const settingsBackupInstalling = settingsBackupOpen && (
      ['running', 'installing'].includes(settingsBackupRes?.update?.phase)
      || (core.settingsBackupInstall !== null && core.settingsBackupInstall.account === settingsAcc && now() < core.settingsBackupInstall.until)
    );
    const feedPendingNow = settingsBackupOpen && settingsBackupRes?.ok === true && settingsBackupRes?.available === true && settingsBackupRes?.engine?.installed === true
      && (settingsBackupRes?.feed?.checking === true || settingsBackupRes?.feed?.state === 'unknown');
    // 피드 대기 60초 상한은 설정이 실제로 보이는 가시 구간에만 흐른다(숨김 · 방 닫힘 · 계정 바뀜 시 초기화, 설계 검토 A-1~A-4)
    if (!settingsBackupOpen || !feedPendingNow) {
      if (core.settingsBackupFeedWait && (!settingsBackupOpen || core.settingsBackupFeedWait.account === settingsAcc)) core.settingsBackupFeedWait = null;
    } else if (!core.isHidden()) {
      if (!core.settingsBackupFeedWait || core.settingsBackupFeedWait.account !== settingsAcc) core.settingsBackupFeedWait = { account: settingsAcc, until: now() + core.SETTINGS_BACKUP_FEED_MS };
    }
    const settingsBackupFeedPending = feedPendingNow && !core.isHidden() && core.settingsBackupFeedWait !== null && core.settingsBackupFeedWait.account === settingsAcc && now() < core.settingsBackupFeedWait.until;
    // 한 번에 업데이트가 도는 동안은 설정 방을 닫았어도 자동 백업 설치의 끝을 빠르게 본다(2026-12-07)
    const settingsBackupWait = settingsBackupInstalling || settingsBackupFeedPending || (scene.mode === 'app' && core.rooms.unifiedUpdating() === true);
    core.syncBackupPoll((scene.mode === 'app' && scene.layer === 'app' && core.space === 'solio' && !core.isHidden() && ((scene.room?.prog === 'backup' && !core.aside && !core.todo.open) || !!todoBackup || cockpitWait)) || (settingsBackupWait && !core.isHidden()), Boolean(scene.room?.backup?.busy) || todoBackup === 'busy' || cockpitWait || settingsBackupWait);
    core.syncOffice(scene);
  }

  /* ── 화면이 알리는 것 ── */
  function handle(action, payload) {
    if (core.disposed) return false;
    const state = core.machine.read();
    switch (action) {
      case 'wake': core.wake(); return true;
      case 'signin': if (state.phase === 'auth') void core.runSignIn(); return true;
      case 'signup': if (state.phase === 'auth') void core.runSignUp(); return true;
      case 'invite-submit': void core.runInviteSubmit(); return true;
      case 'invite-input': if (core.feedback.note && state.phase === 'auth') { core.feedback.note = ''; render(); } return true;
      case 'close-invite': if (core.busyAction === null || core.busyAction === 'invite') core.closeInvite(); return true;
      case 'cancel-signin': void core.runCancelSignIn(); return true;
      case 'retry-auth': void core.runRetryAuth(); return true;
      case 'go-auth':
        if (core.busyAction !== null) return true;
        core.clearFeedback(); core.machine.showAuthPanel(); render(); return true;
      case 'retry-enter': {
        // 계정 전환처럼 다른 동작이 도는 동안에는 받지 않는다. 받으면 단계만 entering으로 넘어가고 진입은 시작되지 않았다(0.4.95 원천 후보 검수 B4)
        if (core.busyAction !== null) return true;
        const retry = core.machine.retryEnter();
        render();
        if (retry.shouldTriggerEnter) void core.triggerEnter();
        return true;
      }
      case 'switch-account':
      case 'workspace-switch-account': void core.runSwitchAccount(); return true;
      case 'retry-workspace': void core.runRetryWorkspace(); return true;
      case 'continue-personal': void core.runContinuePersonal(); return true;
      case 'go': core.go(payload); return true;
      // 화면 공유 고르기의 답(4단계 4.2). 인자는 목록의 번호다
      case 'share-pick': core.answerShare(Number.parseInt(String(payload ?? ''), 10)); return true;
      case 'share-cancel': core.answerShare(null); return true;
      case 'open-switch': core.toggleSwitch(); return true;
      /* 다가가서 머물면 열리고, 펼침 구역을 벗어나 머물면 닫힌다(고정한 것은 닫지 않는다) */
      case 'fan-near': core.openSwitch({ pin: false }); return true;
      case 'fan-leave': core.closeSwitch({ unpinnedOnly: true }); return true;
      case 'close-switch': core.closeSwitch(); return true;
      case 'foot': core.foot(payload); return true;
      /* 줄을 누르면 안쪽이 고정된다(화면만의 일). 줄 안쪽의 「계정 관리」와 방 맨 아래의 「계정 관리」 · 「구독 연결하기」는 계정 관리 방을 연다.
       * 이름은 그대로 두고 하는 일만 바꿨다(2단계 둘째 조각 설계 9.3, 설계 검토 D14). 인자는 그 구독 줄의 열쇠다 */
      case 'subs-manage': core.openAside('manage'); return true;
      case 'connect': core.openAside('manage', { svc: typeof payload === 'string' && payload ? payload : null }); return true;
      case 'aside-back': core.closeAside(); return true;
      /* 방 안쪽의 단추. 줄을 열고 접는 일은 화면 안에서 끝나고, 동작만 여기로 온다 */
      case 'room':
        if (core.clientMode() !== 'app' || !payload || typeof payload !== 'object') return false;
        // 사무실 방의 줄 동작은 office-room.mjs가 받는다. 방을 떠나며 접힌 줄의 알림(row-fold)은 방을 떠난 뒤에 와도 받는다(끝냄을 본 것으로)
        if (payload.room === 'solio-office') {
          if (!['row-open', 'row-fold', 'disarm'].includes(payload.act) && (core.aside || core.space !== 'solio' || core.prog !== 'office')) return false;
          void core.office.handle(payload);
          return true;
        }
        if (!core.aside && payload.room !== 'solio') return false;
        // 설정 방의 「이 PC에 맞춘 것 보기」는 PC 판을 연다. 판의 「돌아가기」는 설정 방으로 온다
        if (payload.act === 'pc-open') { if (core.aside === 'settings') core.openAside('pc', { parent: { name: 'settings', key: String(payload.key || 'pc'), act: 'pc-open' } }); return true; }
        // 설정 방의 「처음 안내 다시 열기」는 방을 닫고 첫 화면 맨 앞에 처음 안내 카드를 다시 세운다
        if (payload.act === 'firstrun-open') { if (core.aside === 'settings') core.firstrunReopen(); return true; }
        if (payload.act === 'motif-open') { if (core.aside === 'settings') core.openTalk('motif'); return true; }
        if (payload.act === 'export-open') { if (core.aside === 'settings') core.openTalk('export'); return true; }
        void core.rooms.handle(payload);
        return true;
      // 매출 관리 창을 닫았다. 창에서 적은 돈이 오늘의 돈 줄에 바로 비치게 다시 읽는다
      case 'revenue-closed': void core.extraRead('money'); return true;
      // 매출 관리 창이 스스로 닫힐 때의 까닭(로그인이 바뀜)
      case 'say': if (typeof payload !== 'string' || !payload || !core.memberShown(state)) return false; core.sayInSwitch(payload); return true;
      case 'reread': void core.reread(); return true;
      case 'prog': core.todo.open = false; return core.showProgram(payload);
      // 창 크기가 바뀌어 머리 줄 아래 높이가 달라졌다(화면의 ResizeObserver). 마지막 장면으로 계기판 자리를 다시 잰다
      case 'workflow-board-place': core.syncWorkflowBoardDoor(core.boardScene); return true;
      // 백업 방 길이 처음 서거나 창 크기가 바뀌었다. 마지막 장면으로 엔진 화면 자리를 다시 잰다
      case 'backup-door-place': core.syncBackupDoor(core.doorScene); return true;
      // 팔레트 · 커뮤니티가 열리거나 닫혔다(화면이 알린다). 마지막 장면으로 네이티브 화면 자리를 다시 보낸다. 닫히면 곧바로 제자리로 돌아온다(GPT 검수 GA3)
      case 'native-cover': core.syncBackupDoor(core.doorScene); core.syncWorkflowBoardDoor(core.boardScene); return true;
      // 「한 번에 처리」(docs/디자인/솔리오_한번에처리_20261124/README.md 5절)
      case 'todo-start': return core.todoStart();
      case 'bizplan-back': return core.bizplanBack();
      case 'feedback-closed': return core.talkShut();
      // SYNK 서재의 「AI 직원에게 바로 실행」: 사무실을 쓸 수 있으면 서재를 닫고 「사무실」 입력칸에 레시피를 채운다
      case 'books-run-recipe': return core.booksRunRecipe(payload);
      // 솔리오 치프의 결과 한 장에서 산출물 방으로 간다: 창을 닫고 그 부서의 기능 방을 연다
      case 'chief-navigate': {
        const cap = payload && typeof payload.capability === 'string' ? payload.capability : '';
        const dept = payload && typeof payload.departmentId === 'string' ? payload.departmentId : '';
        if (!/^[a-z][a-z0-9-]{1,31}$/.test(cap) || !dept) return false;
        // 방을 실제로 연 뒤에만 치프 창을 닫는다. 못 열었으면 뒤 화면과 창을 그대로 두고 거짓을 돌려준다(치프 화면은 열었을 때만 열람으로 센다: GA6 · 카본 A2)
        return core.openChiefFeature(cap, dept);
      }
      // 「처음 안내」 카드(solio-firstrun.mjs): 단추의 낱말과 끌어 놓은 계획서 파일
      case 'firstrun': return core.firstrunAct(payload);
      case 'firstrun-drop': return payload && typeof payload.length === 'number' && payload.length > 0 ? core.firstrunPlan(payload) : false;
      // 「알림함」(solio-inbox.mjs): 머리 오른쪽 단추, 알림함 안의 단추와 줄
      case 'inbox': return core.inboxAct(typeof payload === 'string' ? payload : '');
      // 「SOLIO ⌄」 펼침의 방 목록과 머리의 「일감 · 사무실」 젤리 홈(솔리오_첫화면_20261201)
      case 'room-go': return core.roomGo(typeof payload === 'string' ? payload : '');
      // 사무실 하위 탭 줄: 누른 탭에 초점을 그대로 둔다(머리 젤리 탭과 같다). 자판으로 옆 탭을 옮겨 다닐 수 있게 한다
      // 하위 탭 줄(두 축). 점검실의 내 PC 진단은 닫으면 점검실 원클릭으로 돌아온다(설계 0절 P1-3)
      // 커스텀 축의 하위 탭 줄은 고른 항목을 커스텀 안에서 연다
      // 머리의 탭 셋과 Ctrl 1, 2, 3
      case 'place': return core.placeGo(payload);
      // 내 가게의 단추(고치기, 보기, 열기, 더 손보기의 줄)
      case 'shop': return core.shopAct(payload);
      // 장부 자리의 거름, 고르기, 적기(solio-tax-book-view.mjs)
      case 'ledger': return (core.prog === LEDGER || payload?.act === 'size') && core.taxCtl.book(payload);
      // 가게 업무 방이 새로 읽은 판과 로그인 바뀜을 알린다(solio-work-room.mjs)
      case 'work': return core.workSays(payload);
      // 머리 아래 한 줄의 돌아가기(한 목록 설계 4절): 자리 셋, 처음 안내, 그리고 위에 뜬 것이면 바로 밑(over). over는 Esc와 같은 길이다
      case 'subnav': {
        if (typeof payload !== 'string') return false;
        if (payload === 'firstrun') return core.bizplanBack();
        if (payload === 'over') return core.inbox.open ? core.inboxBack() : core.closeAside();
        if (payload === 'community') return view?.leaveCommunity?.() === true;
        if (payload === 'oneclick' || payload === 'more' || payload === 'setup') return core.roomGo(payload);
        if (SETUP_WINDOWS.includes(payload)) return core.roomGo(payload);
        return CHECKUP_AXIS_PROGS.includes(payload) || OFFICE_AXIS_PROGS.includes(axisRoomOf(payload)) || DESIGN_AXIS_PROGS.includes(payload) ? core.roomGo(payload, { keepFocus: true, checkup: payload === 'pc' }) : false;
      }
      // 현황의 칸 줄: 누른 칸에 초점을 그대로 둔다
      case 'status-cell': return core.statusGo(typeof payload === 'string' ? payload : '');
      case 'workflow-map': return core.workflowMapAct(payload);
      case 'feature-tour': return core.featureTourAct(payload);
      case 'seg': return core.segGo(payload);
      // 머리 오른쪽 위 「설정」: 열려 있으면 닫아 원래 방으로 돌아가고, 아니면 연다
      // 커뮤니티가 열려 있으면 openAside가 닫고 설정을 맨 앞에 세운다(알림함과 같다, GPT 2차 검수 GA1)
      // 알림함이나 커뮤니티가 설정 위에 떠 있으면 설정을 닫지 않고 앞으로 꺼낸다(GPT 3차 검수 GA1)
      // 그때 설정을 다시 열지 않고 위의 것만 닫는다. 다시 열면 「알림함으로 돌아오기」와 돌아갈 곳을 잃는다(GPT 4차 검수 GA4)
      case 'settings-toggle': {
        if (core.aside !== 'settings') return core.roomGo('settings');
        if (!core.inbox.open && !core.communityOpenNow()) { core.closeAside(); return true; }
        const again = core.inbox.resume;
        core.inboxShut();
        core.inbox.resume = again;
        view?.closeCommunity?.();
        core.focus('aside');
        render();
        return true;
      }
      // 오늘의 주 단추 「지금 점검하기」. 옛 두 콕핏의 이름(checkup · office)이 와도 오늘 회차를 돌린다(설계 3-2절)
      case 'oneclick-sweep': return core.runTodaySweep();
      // 더 보기의 줄
      case 'more': return core.moreAct(typeof payload === 'string' ? payload : '');
      // 오늘 줄의 여는 곳과 그 자리 단추. 한 목록 조정기가 부르는 처리기와 같은 길이다(run.open, run.fix)
      case 'today-run': return core.todayRunAct(payload);
      case 'today-fix': return core.todayFixAct(payload);
      // 오늘 한 목록(solio-today-list-view.mjs)과 그 위의 한 장씩 보기가 보내는 단추 열쇠, 칸, 키, 폭
      case 'today-list': return core.todayHandle(payload);
      // 이 창에서 복사하거나 붙여 넣은 글. 복사한 글 알아서 넣기가 다시 열지 않게 알아 둔다
      case 'own-copy': core.copyTurn.own(typeof payload === 'string' ? payload : ''); return true;
      case 'office': return core.officeHandle(payload);
      // AI 도구 연결 상태 줄의 「다시 확인」(구독과 정산, 협업 흐름)
      case 'runtime-check': return core.inspectApi ? (void core.inspectRun('ai-runtime'), render(), true) : false;
      // 원클릭 허브와 Ctrl+K 팔레트의 실행(solio-oneclick-hub.mjs의 run)
      case 'oneclick-run': return core.oneclickRun(payload);
      // 커스텀 목록 화면(solio-custom-menu-view.mjs)의 단추
      case 'custom-menu': return core.customMenuAct(payload);
      case 'community-open-office': return core.communityOpenOffice(payload);
      case 'oneclick-dept': { const id = typeof payload === 'string' ? payload : ''; if (core.ocDept === id) return true; core.ocDept = id || null; render(); return true; }
      case 'backup-start': case 'backup-open': case 'backup-dismiss': case 'backup-oneclick': case 'backup-update': case 'backup-window': case 'backup-view-close': return core.backupAction(action, typeof payload === 'string' ? payload : '');
      case 'backup-alone': return core.backupAlone();
      // 백업 방의 「업데이트 보기」: 설정 → 업데이트 줄을 펼쳐 연다(2026-12-07 통합 업데이트)
      case 'open-settings-update': return core.inboxSettings('update', { openRow: true });
      // 솔리오 「시스템 건강」(12-02). 인자는 결정(「제안번호|결정」)이나 되돌릴 커밋이다
      case 'rsi-refresh': case 'rsi-pause': case 'rsi-resume': case 'rsi-decide': case 'rsi-revert': return core.rsiAction(action, typeof payload === 'string' ? payload : '');
      // 화면이 Esc로 펼친 줄을 접을 때 알린다. 한 번 누른 「되돌리기」도 함께 거두어, 같은 줄을 곧바로 다시 열어도 두 번 눌러야 한다
      case 'rsi-disarm': if (core.rsi.armed) { core.rsi.armed = null; render(); return true; } return false;
      case 'recheck-auth': void core.recheckAuth(); return true;
      case 'reopen-space': void core.runOpenSpace(core.space, { reopen: true }); return true;
      case 'room-solio': core.go('solio'); return true;
      case 'band-f6': if (!core.embedVisible()) return false; void Promise.resolve(core.slotOf(core.space)?.embed.focus?.()).catch(() => {}); return true;
      case 'pulse-close': case 'band-close': void core.closeSpace(core.space); return true;
      case 'legacy-back': core.closeLegacy(); return true;
      case 'qa-guest': void core.runQaGuest(); return true;
      case 'pageshow': if (payload === true) releaseNavigationHold(); return true;
      case 'visible':
        if (!core.isHidden()) {
          if (core.agendaStatus !== 'auth' || core.solioReadable(core.machine.read())) core.refreshAgendaToday();
          // 창이 숨어 있던 사이 끝난 백업 피드·설치 결과를 복원 즉시 읽고, 아직 진행 중이면 새 60초 가시 창을 연다(설계 검토 A-1 · r3 GA1 · GA3)
          // 설정 방을 닫았어도 한 번에 업데이트가 도는 중이면 같이 읽는다(Fable solio-unified-update-v4-20261207 F2)
          if (core.aside === 'settings' || core.rooms.unifiedUpdating() === true) { core.settingsBackupFeedWait = null; core.syncRead('backup', { anywhere: true, again: true }); }
          render();
        }
        return true;
      // 창이 가려지면 설정 백업 폴링을 즉시 거둔다(설계 검토 A-1 · A-3)
      // 창이 닫힌다. 적으시던 답장은 0.9초를 기다리지 않고 바로 본체에 남긴다
      case 'pagehide': core.replyCtl.flush(); return true;
      case 'hidden': core.syncOffice(null); core.settingsBackupFeedWait = null; core.syncBackupPoll(false, false); return true;
      case 'escape': return escape();
      default: return false;
    }
  }

  function escape() {
    const state = core.machine.read();
    const mode = core.clientMode();
    // 화면 공유 고르기가 서 있으면 Esc는 고르지 않음이다(4단계 6.4)
    if (core.share && mode === 'app') { core.answerShare(null); return true; }
    if (mode === 'portal') {
      if (state.phase === 'invite' && (core.busyAction === null || core.busyAction === 'invite')) { core.closeInvite(); return true; }
      if (core.busyAction !== null && core.busyAction !== 'signin') return false;
      if (state.phase === 'signing-in') { void core.runCancelSignIn(); return true; }
      if (state.phase === 'workspace' && state.workspace?.canContinuePersonal !== false) { void core.runContinuePersonal(); return true; }
      return false;
    }
    if (core.switchOpen) { core.closeSwitch({ focusHere: true }); return true; }
    if (core.legacyKind) { core.closeLegacy(); return true; }
    // 알림함은 지금 방 위에 선다. 그 뒤 방의 것(되돌리기, 곁방, 처음 안내)보다 먼저 닫는다
    if (core.inbox.open && core.space === 'solio') return core.inboxBack();
    // 시스템 건강에서 한 번 누른 「되돌리기」는 Esc로 거둔다
    if (core.rsi.armed && core.space === 'solio' && core.prog === 'rsi' && !core.aside) { core.rsi.armed = null; render(); return true; }
    if (core.aside) { core.closeAside(); return true; }
    // 처음 안내의 「바꾸기」가 열려 있으면 Esc는 그것만 접는다(카드는 그대로 선다)
    if (core.fr.change && core.todo.open && core.space === 'solio') { core.fr.change = false; render(); return true; }
    // 처음 안내는 오늘 위에 선 한 장이다(한 목록 설계 3-7). Esc는 오늘로 돌아간다. 고르던 값은 남아 다시 열면 그대로다
    if (core.todo.open && core.space === 'solio') {
      if (core.fr.saving || core.firstrunClose()) return true;
      core.firstrunLeave();
      render();
      return true;
    }
    return false;
  }

  function releaseNavigationHold() {
    if (core.disposed || !core.navigationHoldActive) return false;
    core.navigationHoldActive = false;
    if (core.orbAt === 'inside') {
      const kind = core.freshSignIn ? 'full' : 'quick';
      render();
      void core.queue(gen => core.arrive(gen, kind));
    } else {
      render();
    }
    return true;
  }

  function start() {
    core.startIntro();
    core.applyAuthUpdate(options.initialState || { status: 'restoring' });
    // 첫 열쇠. 그사이 계정 알림으로 열쇠를 들었으면 그것이 더 새것이라 버린다
    if (typeof options.authKeyRead === 'function') {
      void Promise.resolve().then(() => options.authKeyRead()).then(first => { if (!core.disposed && !core.authKeyHeard && first && core.hearAuthKey({ authKey: first.authKey, disabledProducts: first.disabledProducts })) render(); }, () => {});
    }
    core.relayUi.start();
  }

  const api = {
    setState(patch = {}) { return core.applyAuthUpdate(patch); },
    getState() { return core.machine.read(); },
    isActive() { return !core.disposed && (core.machine.read().active || core.navigationHoldActive); },
    shouldBlockShortcuts() { return !core.disposed && (core.machine.read().blockShortcuts || core.navigationHoldActive); },
    releaseNavigationHold,
    setWorkspaceState(workspacePatch = {}, guard = {}) {
      if (core.disposed) return { ok: false, changed: false, state: core.machine.read() };
      const updated = core.machine.updateWorkspace(workspacePatch, guard);
      if (!updated.ok) return updated;
      core.workspaceNeedsRetry = false;
      core.feedback.workspace = '';
      core.rememberAssigned(updated.state.workspace?.destinations, updated.state.accountKey);
      render();
      return updated;
    },
    // 호스트가 브라우저 로그인 실패 까닭을 알릴 때 쓴다. 묻는 화면에 있을 때만 받는다
    showAuthFeedback(message) {
      if (core.disposed) return false;
      const text = faceSentence(message);
      if (!text || core.machine.read().phase !== 'auth') return false;
      core.feedback.auth = text;
      render();
      return true;
    },
    completeWorkspaceEntry({ action = 'entered', purposeMode, accountKey, navigationRequested = false, destination } = {}) {
      if (core.disposed) return { ok: false, state: core.machine.read() };
      const snap = core.machine.read();
      if (snap.phase !== 'workspace' && snap.phase !== 'entering') return { ok: false, state: snap };
      if (accountKey !== undefined && snap.accountKey !== accountKey) return { ok: false, state: snap };
      if (snap.phase === 'workspace' && snap.workspaceAccountKey !== snap.accountKey) return { ok: false, state: snap };
      if (core.busyAction !== null) { core.asyncSeq += 1; core.busyAction = null; }
      core.workspaceNeedsRetry = false;
      core.clearFeedback();
      if (action === 'purpose') {
        core.rememberAssigned([], snap.accountKey);
        const mode = purposeMode === 'existing' ? 'existing' : 'onboarding';
        const moved = snap.phase === 'workspace'
          ? core.machine.workspaceToPurpose({ mode, returnToWorkspace: false })
          : core.machine.enterToPurpose({ mode });
        if (!moved.ok) {
          if (mode === 'existing') { render(); return { ok: false, state: core.machine.read() }; }
          core.completeEntryWith({});
        } else {
          void core.runEnterDefault();
        }
      } else {
        core.completeEntryWith({ navigationRequested, destination });
      }
      return { ok: true, state: core.machine.read() };
    },
    openPurposePicker() { return false; },
    closePurposePicker() { return Promise.resolve(false); },
    reopenAuth(patch = {}) {
      if (core.disposed) return core.machine.read();
      const hadBusyInvite = core.busyAction === 'invite';
      core.asyncSeq += 1;
      core.busyAction = null;
      view.setInviteValue?.('');
      if (hadBusyInvite) options.onCancelInvite?.();
      const next = core.leaveToAsk(patch);
      render();
      return next;
    },
    clientMode: core.clientMode,
    isClientShown() { const mode = core.clientMode(); return mode === 'app' || mode === 'legacy' || mode === 'portal'; },
    handle,
    scene: core.buildScene,
    dispose() {
      if (core.disposed) return;
      const hadBusyInvite = core.busyAction === 'invite';
      core.disposed = true;
      core.talkAs = ''; core.talkKey = null; core.overlayAs = ''; core.overlayKey = null;
      core.productRooms.closeAll(); core.relayUi.dispose(); core.disposeMoon();
      core.navigationHoldActive = false;
      core.asyncSeq += 1;
      core.busyAction = null;
      core.orbGen += 1;
      core.cancelAutoZoom();
      core.resetAgenda(null);
      try { core.agendaChangeOff?.(); } catch { /* 무시 */ }
      core.stopSolio();
      core.stopReads();
      core.listCtl.dispose();
      core.deckCtl.dispose();
      core.askCtl.dispose();
      core.replyCtl.dispose();
      core.copyTurn.dispose();
      core.planCtl.dispose();
      core.taxCtl.dispose();
      core.handCtl.dispose();
      try { core.handPlanOff?.(); } catch { /* 이미 닫힌 다리다 */ }
      core.aside = null;
      if (core.clockTimer !== null) { clearTick(core.clockTimer); core.clockTimer = null; }
      if (core.schedTimer !== null) { clearTick(core.schedTimer); core.schedTimer = null; }
      if (core.schedSoonTimer !== null) { clearTimer(core.schedSoonTimer); core.schedSoonTimer = null; }
      if (core.officeTimer !== null) { clearTimer(core.officeTimer); core.officeTimer = null; }
      if (core.backupPoll !== null) { clearTick(core.backupPoll); core.backupPoll = null; core.backupPollMs = 0; }
      if (core.rsi.timer !== null) { clearTimer(core.rsi.timer); core.rsi.timer = null; }
      if (core.officeWatching) { core.officeWatching = false; try { void Promise.resolve(readApi.office?.watch?.(false)).catch(() => {}); } catch { /* 본체의 일이다 */ } }
      if (core.officeClock !== null) { clearTick(core.officeClock); core.officeClock = null; }
      if (core.officePoll !== null) { clearTick(core.officePoll); core.officePoll = null; }
      if (core.officeChange !== null) { clearTimer(core.officeChange); core.officeChange = null; }
      try { core.officeOff?.(); } catch { /* 무시 */ }
      core.officeOff = null;
      try { core.rulesOff?.(); } catch { /* 무시 */ }
      core.rulesOff = null;
      core.tour.dispose(); core.wfMap.dispose();
      try { core.pcAuditState.off?.(); } catch { /* 무시 */ }
      for (const k of Object.keys(core.extraOffs)) { try { core.extraOffs[k]?.(); } catch { /* 무시 */ } delete core.extraOffs[k]; }
      core.std?.dispose();
      core.pcAuditState.off = null;
      if (hadBusyInvite) options.onCancelInvite?.();
      // 얼굴이 없어지면 PULSE 뷰를 숨긴다(본체도 화면 문서가 바뀌면 숨긴다). 뷰와 쓰던 글은 본체에 그대로 산다
      for (const slot of Object.values(core.embeds)) { try { void Promise.resolve(slot.embed.place({ visible: false, top: PULSE_BAND })).catch(() => {}); } catch { /* 본체의 일이다 */ } }
      // 워크플로우 계기판 자리도 숨긴다. 자리와 캐시는 본체가 계정 알림에 맞춰 정리한다
      if (core.boardSent !== JSON.stringify({ shown: false, top: 0 })) { try { void Promise.resolve(readApi.workflows?.place?.({ shown: false, top: 0 })).catch(() => {}); } catch { /* 본체의 일이다 */ } }
      core.boardSent = ''; core.boardScene = null; core.doorScene = null;
      if (core.share) { const asked = core.share; core.share = null; try { void Promise.resolve(core.slotOf('workspace')?.embed.answerShare?.({ id: asked.id, pick: null })).catch(() => {}); } catch { /* 본체가 시간으로 거절한다 */ } }
      for (const off of core.embedOff.splice(0)) { try { off(); } catch { /* 무시 */ } }
      view.dispose?.();
    },
  };

  start();
  return api;
}

/* 새 얼굴을 #portal-entry 뿌리에 붙인다. 지금 얼굴(mountPortalEntry)과 같은 약속을 지킨다(설계 4절) */
export function mountOrbFace(root, options = {}) {
  if (!root) throw new Error('검정 구 얼굴을 붙일 뿌리 요소가 필요합니다.');
  let controller = null;
  // 솔리오 표준의 다리 하나를 화면과 컨트롤러가 함께 쓴다. 계정 열쇠는 컨트롤러가 넣어 준다(orb-face/scenes.mjs의 hearAuthKey)
  const given = { ...options, std: createStdBridge(options.productBridges?.solioStd) };
  const view = createOrbFaceView(root, {
    options: given,
    look: { ...ORB_LOOK, ...(options.look && typeof options.look === 'object' ? options.look : {}) },
    onAction: (action, payload) => controller?.handle(action, payload) ?? false,
    getMode: () => controller?.clientMode() ?? 'portal',
    getReducedMotion: () => { try { return options.getReducedMotion?.() === true; } catch { return false; } },
  });
  let storage = null;
  try { storage = root.ownerDocument?.defaultView?.localStorage ?? null; } catch { storage = null; }
  controller = createOrbFaceController({ view, options: given, env: { storage } });
  return controller;
}
