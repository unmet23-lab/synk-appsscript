// 검정 구 얼굴의 화면(PC 클라이언트 1단계). 컨트롤러(orb-face.mjs)가 넘긴 장면을 그리고, 누른 것을 컨트롤러에 알린다.
// 화면 층은 셋이다(묻기 · 공간 고르기 · 들어온 뒤). 글과 자리 값은 시안 docs/디자인/플랫폼_클라이언트_검정구_20261116/검정구.html을 따른다.
// 호스트(portal-host.mjs)가 이름으로 찾는 요소(#portal-invite-input, [data-portal-pane="invite"], #portal-invite-error,
// [data-portal-auth-feedback], [data-portal-action="close-invite"], [data-portal-action="continue-personal"])를 같은 뜻으로 둔다(설계 6절).
// 모듈 맨 위에서는 DOM을 건드리지 않는다.
// 조립 파일이다. 역할별 조각은 orb-face/ 아래에 있고, 조각끼리 나눠 쓰는 상태와 함수는 core 한 자리로 오간다.
// 조각은 먼저 함수와 빈 상태를 core에 싣고(install), 다 실린 뒤 다리를 잇는 문장(init)을 원래 차례로 돌린다. 조각은 이 파일을 import하지 않는다.
import { THEME_EVENT } from './solio-theme.mjs';
import { PORTAL_STATE_EVENT, QA_GUEST_EVENT } from './orb-face/view-markup.mjs';
import { createViewElements } from './orb-face/view-elements.mjs';
import { installViewWindows } from './orb-face/view-windows.mjs';
import { installViewStage } from './orb-face/view-stage.mjs';
import { installViewBrief } from './orb-face/view-brief.mjs';
import { installViewApp } from './orb-face/view-app.mjs';
import { installViewOffice } from './orb-face/view-office.mjs';
import { installViewHealth } from './orb-face/view-health.mjs';
import { installViewFan } from './orb-face/view-fan.mjs';
import { installViewRooms } from './orb-face/view-rooms.mjs';
import { installViewInput } from './orb-face/view-input.mjs';

export { PORTAL_STATE_EVENT, QA_GUEST_EVENT, railSettleMs, workflowBoardBounds, BOARD_TOP_MAX, workflowBoardTopUnder } from './orb-face/view-markup.mjs';

export function createOrbFaceView(root, { options = {}, look = {}, onAction = () => false, getMode = () => 'portal', getReducedMotion = () => false } = {}) {
  const core = { root, options, look, onAction, getMode, getReducedMotion };
  Object.assign(core, createViewElements(core));
  const {
    doc, win, billingView, auditViews, runtimeBars, siteView, stageEl, syncRtHeight, rtSubsWatch, heading, layers, ask, sw, app,
    asideBoxes, readBoxes,
  } = core;
  const inits = [
    installViewWindows, installViewStage, installViewBrief, installViewApp, installViewOffice, installViewHealth, installViewFan,
    installViewRooms, installViewInput,
  ].map(install => install(core));
  for (const init of inits) init?.();

  function render(next) {
    if (core.disposed) return;
    core.scene = next;
    // 장면이 바뀌면 단추와 줄이 옮겨질 수 있다. 잰 자리를 버린다
    core.invalidateRectCache();
    const s = next;
    const billingRoomOpen = s.mode === 'app' && s.layer === 'app' && s.space === 'solio' &&
      s.room?.prog === 'subs' && !s.aside && !s.room.todo?.open;
    billingView.show(billingRoomOpen ? s.billingOwner : null);
    core.revenueOwner = s.mode === 'app' && s.layer === 'app' && s.space === 'solio' && s.room?.revenueOn ? s.billingOwner : null;
    core.revenueView.show(core.revenueOwner);
    const asideOn = name => s.mode === 'app' && s.layer === 'app' && s.aside === name;
    // 원클릭 방 안에 백업 엔진 화면이 떠 있으면(door) 그 아래의 진단 구역은 접는다
    const backupRoomOpen = s.mode === 'app' && s.layer === 'app' && s.space === 'solio' &&
      s.room?.prog === 'backup' && !s.aside && !s.room.todo?.open && !s.room.backup?.door;
    auditViews.backup.show(backupRoomOpen ? s.billingOwner : null);
    // 내 PC 진단을 처음 여는 회원에게는 안내 한 장이 진단 판 대신 먼저 선다
    const pcTour = asideOn('pc') ? s.featureTours?.pc || null : null;
    const pcTourLeft = core.pcTourView.render(pcTour) === true && asideOn('pc');
    app.asides.pc?.room.classList.toggle('tour-on', !!pcTour);
    core.placeWfTabs();
    auditViews.pc.show(asideOn('pc') && !pcTour ? s.billingOwner : null);
    // AI 도구 연결 상태 줄: 구독과 정산 방(billingRoomOpen과 같은 조건)과 협업 흐름 방. 「내 사이트」 판: 방문자와 사이트 방
    const roomOpen = name => s.mode === 'app' && s.layer === 'app' && s.space === 'solio' && s.room?.prog === name && !s.aside && !s.room.todo?.open;
    const rtOwner = s.room?.runtimeBar ? s.billingOwner : null;
    // 구독과 정산의 줄은 하위 탭 줄 바로 아래 빈자리에 서고, 그동안 방은 그 줄 아래에서 시작한다(solio-workflow-map.css data-rtbar)
    const subsBar = !!(billingRoomOpen && rtOwner);
    runtimeBars.subs.show(subsBar ? rtOwner : null);
    if (subsBar) { if (stageEl.dataset.rtbar !== '1') stageEl.dataset.rtbar = '1'; } else if ('rtbar' in stageEl.dataset) delete stageEl.dataset.rtbar;
    // 좁은 창에서 줄이 두 줄로 늘어도 방이 겹치지 않게 줄의 실제 높이를 --rt-h로 넘긴다(GPT 검수 GB16)
    syncRtHeight(subsBar);
    // 협업 흐름의 줄은 지도 탭의 탭 줄 아래에만 선다. 계기판 탭과 계기판만 있는 계정에서는 계기판 자리를 밀지 않게 서지 않는다
    const wf = s.room?.workflows;
    runtimeBars.workflows.show(roomOpen('workflows') && rtOwner && wf?.map && wf.tab === 'map' ? rtOwner : null);
    // 회원은 로그인을 새로 고치는 잠깐에도, 다른 공간에 가 계신 동안에도 그대로인 것으로 본다. 그 사이에 적으시던 주소가 지워지지 않는다
    siteView.show(s.member, roomOpen('visits') && !!s.room?.std);
    core.renderExportTour(s.mode === 'app' ? s.featureTours?.export || null : null);
    // 옛 화면으로 바뀌는 그리기에서 지금 초점의 자리를 적어 둔다. 옛 런처가 제 제목으로 초점을 옮기기 전이다
    if (s.mode === 'legacy' && core.lastModeSeen !== 'legacy') { const a = doc.activeElement; core.legacyReturn = a && a !== doc.body && root.contains(a) ? a : null; }
    core.lastModeSeen = s.mode;
    // 뿌리에 지키는 표시(설계 4절)
    root.hidden = s.mode === 'off';
    root.dataset.portalState = s.phase;
    root.dataset.portalActive = String(Boolean(s.active));
    root.dataset.portalAuthStatus = s.authStatus;
    if (s.workspaceStatus) root.dataset.portalWorkspaceStatus = s.workspaceStatus; else delete root.dataset.portalWorkspaceStatus;
    root.dataset.orbClient = s.mode;
    // 창 안의 PULSE가 열린 동안은 맨 위 56px 띠만 얼굴이다(3단계 구현 설계 4.1). 그 아래는 본체가 붙인 PULSE 뷰다
    if (s.band) root.dataset.orbBand = s.band; else delete root.dataset.orbBand;
    if (doc?.documentElement?.dataset) {
      doc.documentElement.dataset.portalActive = String(Boolean(s.active));
      doc.documentElement.dataset.orbClient = s.mode;
      if (s.band) doc.documentElement.dataset.orbBand = s.band; else delete doc.documentElement.dataset.orbBand;
    }
    if (s.orbBusy) root.setAttribute('aria-busy', 'true'); else root.removeAttribute('aria-busy');
    core.setHostLocked(s.mode === 'portal' || s.mode === 'app');
    // synk-solio 낱말로 열렸는데 방을 열 수 없을 때(로그아웃 · 방이 없는 계정)의 「백업 창 따로 열기」 한 줄(SOLIO_ONE_CLIENT.md 2.5 F13)
    app.bakAloneAsk.hidden = !(s.bakAlone === true && s.mode === 'portal');
    app.bakAloneApp.hidden = !(s.bakAlone === true && s.mode === 'app');

    stageEl.dataset.mode = s.mode;
    stageEl.dataset.space = s.space;
    if (s.boot) stageEl.dataset.boot = '1'; else delete stageEl.dataset.boot;
    const layer = s.layer;
    if (layer !== core.lastLayer) {
      stageEl.dataset.ui = layer;
      stageEl.classList.remove('settled');
      clearTimeout(core.settleTimer);
      if (layer !== 'none') core.settleTimer = setTimeout(() => stageEl.classList.add('settled'), 1900);
      core.lastLayer = layer;
    }
    for (const [name, el] of Object.entries(layers)) el.inert = name !== layer;

    core.stage.setVisiblePlaces(s.places);
    core.stage.setSpace(s.space);
    core.stage.setGlint(s.ask?.wait === 'wait' || s.orbBusy);
    const fanOpen = Boolean(s.fan?.open) && layer === 'app' && s.mode === 'app';
    core.stage.setAutoFace(layer === 'switch' || fanOpen);
    if (layer !== 'switch' && !fanOpen) core.stage.setHot(null);
    // 손이 다가오면 작은 구가 커지는 것은 들어온 뒤 방에 있고 옛 화면과 펼침이 닫혀 있을 때만이다(설계 검토 1차 2 · 15)
    core.stage.setNear(s.mode === 'app' && layer === 'app' && !fanOpen && !s.band && core.canHover());

    core.renderAsk(s);
    core.syncLobby();
    core.renderSwitch(s);
    core.renderApp(s);
    core.renderFan(s);
    if ((s.mode === 'app' || s.mode === 'legacy') && layer === 'app') core.syncDragGap(s.mode === 'legacy');
    core.stage.refreshHome();
    core.setText(heading, core.headingFor(s));
    core.applyFocus(s);
    // 키보드로 안내를 마치면 사라진 안내 제목 대신 진단 판의 제목으로 초점을 옮긴다
    if (pcTourLeft) { const pcRoom = app.asides.pc?.room; core.focusEl(pcRoom?.querySelector('[data-aside-say]')) || core.focusEl(pcRoom?.querySelector('[data-pc-audit] [data-fx-head]')); }
  }

  root.addEventListener('click', core.onClick);
  root.addEventListener('scroll', core.onRoomScroll, true);
  root.addEventListener('submit', core.onSubmit);
  root.addEventListener('input', core.onInput);
  root.addEventListener(QA_GUEST_EVENT, core.onQaGuest);
  stageEl.addEventListener('pointermove', core.onPointerMove, { passive: true });
  stageEl.addEventListener('pointerleave', core.onPointerLeave);
  root.addEventListener('pointerenter', core.onMainEnter, true);
  sw.names.addEventListener('pointerover', core.onNameHover);
  sw.names.addEventListener('pointerout', core.onNameHover);
  sw.names.addEventListener('focusin', core.onNameHover);
  sw.names.addEventListener('focusout', core.onNameHover);
  app.rail.addEventListener('pointerover', core.onRailOver);
  app.rail.addEventListener('pointerout', core.onRailOut);
  app.rail.addEventListener('focusin', core.onRailFocus);
  for (const box of readBoxes) {
    box.addEventListener('pointerout', core.onVisOut);
    box.addEventListener('pointerenter', core.onVisEnter);
    box.addEventListener('pointerleave', core.onVisLeave);
  }
  // 시스템 건강의 펼친 줄 안쪽을 누르거나 그 안으로 초점이 가면 그 줄을 고정한다. 결정 · 되돌리기 단추가 손이 떠나도 접히지 않게 한다
  const onVisHold = event => { const m = event.target?.closest?.('.more'), b = m?.previousElementSibling; if (m && m.classList.contains('open') && b?.matches?.('button.row[data-vis]')) b.classList.add('pin'); };
  app.rsiRows.addEventListener('pointerdown', onVisHold);
  app.rsiRows.addEventListener('focusin', onVisHold);
  app.rows.addEventListener('pointerout', core.onSubOut);
  app.rows.addEventListener('pointerenter', core.onSubEnter);
  app.rows.addEventListener('pointerleave', core.onSubLeave);
  for (const box of [app.rows, ...asideBoxes]) {
    if (box !== app.rows) {
      box.addEventListener('pointerout', core.onSubOut);
      box.addEventListener('pointerenter', core.onSubEnter);
      box.addEventListener('pointerleave', core.onSubLeave);
    }
    box.addEventListener('pointerdown', core.onRowsHold);
    box.addEventListener('focusin', core.onRowsHold);
    box.addEventListener('focusin', core.onManageFocus);
    box.addEventListener('pointerout', core.onRowsOut);
    box.addEventListener('focusout', core.onRowsFocusOut);
  }
  app.fan.addEventListener('pointerover', core.onFanPoint);
  app.fan.addEventListener('pointerout', core.onFanPoint);
  app.fan.addEventListener('focusin', core.onFanPoint);
  app.fan.addEventListener('focusout', core.onFanPoint);
  for (const box of [app.offChats, app.offRows, app.offCenter]) { box.addEventListener('pointerover', core.onOfficeOver); box.addEventListener('pointerleave', core.onOfficeLeave); }
  app.office.addEventListener('click', core.onOfficeClick, true);
  app.offChats.addEventListener('keydown', core.onChatsKey);
  app.offSide.addEventListener('keydown', core.onSideKey);
  app.offThread.addEventListener('scroll', core.onThreadScroll, { passive: true });
  root.addEventListener('pointermove', core.onRootMove, { passive: true });
  root.addEventListener('pointerleave', core.onRootLeave);
  root.addEventListener('pointerdown', core.onRootDown, true);
  doc.addEventListener('keydown', core.onAnyKey, true);
  doc.addEventListener('pointerdown', core.onAnyPointer, true);
  doc.addEventListener('pointerdown', core.onPressStart, true);
  doc.addEventListener('pointerup', core.onPressEnd, true);
  doc.addEventListener('pointercancel', core.onPressEnd, true);
  doc.addEventListener('keydown', core.onKeyDown);
  doc.addEventListener('focusout', core.onEnterLeave, true);
  doc.addEventListener('paste', core.onPaste);
  doc.addEventListener('focusin', core.onFocusIn);
  doc.addEventListener('visibilitychange', core.onVisibility);
  if (options.managePageShow !== true) win.addEventListener?.('pageshow', core.onPageShow);
  win.addEventListener?.('pagehide', core.onPageHide);
  core.resizeObserver?.observe(stageEl);
  for (const el of [stageEl, app.here, app.orbBtn, app.nameBtn, app.rail, app.fan]) if (el) core.rectWatch?.observe(el);
  win.addEventListener?.('resize', core.onWinResize);
  // 백업 방 길이 처음 서거나 높이가 바뀌면 엔진 화면 자리를 다시 잰다
  if (app.bakDoor) core.resizeObserver?.observe(app.bakDoor);

  return {
    render,
    /* 솔리오 「커뮤니티」 방을 연다. 글 번호가 있으면 그 글로 바로 간다(직원 규칙의 「커뮤니티에서 보기」) */
    openCommunity: postId => core.openCommunity(postId),
    /* 커뮤니티 방이 서 있으면 닫는다. 곁방(설정 따위)을 열 때 컨트롤러가 부른다(GPT 2차 검수 GA1) */
    closeCommunity: () => core.closeCommunity(),
    /* 머리 아래 한 줄의 돌아가기로 커뮤니티를 닫는다. 쓰던 글이 있으면 방이 먼저 묻는다(Esc와 같다) */
    leaveCommunity: () => !core.disposed && core.closeCommunity({ focus: true, force: false }),
    /* 커뮤니티 방이 지금 서 있는가. 머리의 「설정」이 설정 위에 뜬 커뮤니티를 보고 닫지 않고 앞으로 꺼낸다(GPT 3차 검수 GA1) */
    communityOpen: () => !core.disposed && core.cmRoom.isOpen(),
    /* 전역 명령 팔레트(Ctrl+K · 본체의 command-menu)를 연다. 솔리오 회원 화면이 아니면 false */
    openPalette: core.openPalette,
    /* 라이트와 다크를 바꾼다(팔레트의 「화면 테마 바꾸기」) */
    toggleTheme() { if (core.disposed) return false; core.toggleTheme(); return true; },
    intro: core.intro,
    hurryIntro: core.hurryIntro,
    move: core.move,
    dive: core.dive,
    arrive: core.arrive,
    /* 움직임 없이 공간만 바꾼다. 「돌아가서 저장」으로 PULSE에 데려갈 때 쓴다(3단계 설계 검토 R12) */
    settle(space) { if (core.disposed) return; core.motionGen += 1; core.sig.stop(); core.clearArriveFx(); core.stage.setHot(null); core.stage.setSpace(space); },
    getInviteValue: () => ask.input?.value ?? '',
    setInviteValue(value) { if (ask.input && ask.input.value !== value) ask.input.value = value; },
    isHidden: () => doc?.hidden === true,
    /* 백업 방 안 엔진 화면 자리의 높이와, 띠로 돌아오는 F6의 초점(「← 원클릭」) */
    backupDoorTop: core.backupDoorTop,
    openFeedback: core.openFeedback,
    closeFeedback() { core.fbView?.close(); },
    openExport: core.openExport,
    closeExport() { core.exView?.close(); },
    openMotif: core.openMotif,
    closeMotif() { core.mtView?.close(); },
    openPick: core.openPick,
    closePick() { core.pkRoom?.close(); },
    openChief: core.openChief,
    closeChief() { core.chView?.close(); },
    openShortform: core.openShortform,
    closeShortform() { core.sfView?.close(); },
    openBooks: core.openBooks,
    closeBooks() { core.sbView?.close(); },
    /* 워크플로우 방 안 계기판 자리의 높이(솔리오 머리 줄 아래)와 아래 여백(창 아래로 내려간 「다음 일」 줄) */
    workflowBoardTop: core.workflowBoardTop,
    workflowBoardBottom: core.workflowBoardBottom,
    /* 팔레트나 커뮤니티 방이 서 있어 네이티브 화면을 내려야 하나(GPT 검수 GA3) */
    coversNative: () => core.pkView.isOpen() || core.cmRoom.isOpen(),
    typing: core.typing,
    focusBackupBack() { try { app.bakDoorBack?.focus({ preventScroll: true }); } catch { /* 초점은 사람이 옮길 수 있다 */ } },
    /* 설치 명령과 로그인 주소 복사(옛 구독 판처럼 렌더러의 클립보드를 쓴다). 복사했으면 true */
    copyText(text) {
      try {
        const c = win.navigator?.clipboard;
        if (!text || typeof c?.writeText !== 'function') return Promise.resolve(false);
        return c.writeText(String(text)).then(() => true, () => false);
      } catch { return Promise.resolve(false); }
    },
    /* 매출 관리 창. 누른 자리에서 열리고 닫으면 그 단추로 돌아온다. 이 회원의 장부를 읽을 수 있을 때만 열린다 */
    openRevenue: () => { if (!core.revenueOwner) return false; core.revenueFrom = core.pressed; void core.revenueView.open(); return true; },
    prefersReducedMotion: core.reduced,
    emitState(detail) {
      if (typeof win.CustomEvent === 'function') root.dispatchEvent(new win.CustomEvent(PORTAL_STATE_EVENT, { bubbles: true, detail }));
    },
    /* 화면 확인용: 그 순간 무대의 값(흐름 시험이 읽는다) */
    debug: () => ({ stage: core.stage.state(), sigActive: core.sig.active }),
    dispose() {
      if (core.disposed) return;
      billingView.dispose();
      core.revenueView.dispose();
      for (const v of Object.values(auditViews)) v.dispose();
      for (const v of Object.values(runtimeBars)) v.dispose();
      siteView.dispose();
      core.disposed = true;
      core.panelWin?.removeEventListener?.('resize', core.onPanelResize);
      clearTimeout(core.settleTimer);
      clearTimeout(core.enterTimer);
      clearTimeout(core.progTimer);
      clearTimeout(core.visTimer);
      clearTimeout(core.visLeave);
      clearTimeout(core.subTimer);
      clearTimeout(core.subLeave);
      clearTimeout(core.fanTimer);
      clearTimeout(core.fanLeave);
      clearTimeout(core.swapTimer); clearTimeout(core.talkTimer); clearTimeout(core.talkGone);
      core.officeFloor.dispose();
      try { rtSubsWatch?.disconnect?.(); } catch { /* 이미 끊겼다 */ }
      core.cmRoom.close(); core.cmView.dispose();
      core.copyNotes(); core.dkView.dispose(); core.ocView.dispose(); core.cuView.dispose(); core.pkView.close({ restore: false }); core.pkView.dispose();
      core.ideaView?.dispose();
      core.officeTasks.dispose();
      core.dropBizplan();
      core.dropDesign();
      core.shopView.dispose();
      core.ledgerView.dispose();
      core.workRoom.dispose();
      core.frView.dispose();
      core.fbView?.dispose();
      core.exView?.dispose();
      core.mtView?.dispose();
      core.chView?.dispose();
      core.sbView?.dispose();
      core.tourView.dispose();
      core.wfMapView.dispose();
      core.pcTourView.dispose();
      core.exTourView?.dispose(); core.exTourDlg?.remove();
      for (const f of core.featureViews) f.view.dispose?.();
      for (const box of [app.offChats, app.offRows, app.offCenter]) { box.removeEventListener('pointerover', core.onOfficeOver); box.removeEventListener('pointerleave', core.onOfficeLeave); }
      app.office.removeEventListener('click', core.onOfficeClick, true);
      app.offChats.removeEventListener('keydown', core.onChatsKey);
      app.offSide.removeEventListener('keydown', core.onSideKey);
      app.offThread.removeEventListener('scroll', core.onThreadScroll);
      if (core.introWait) core.introWait();
      root.removeEventListener('pointermove', core.onRootMove);
      root.removeEventListener('pointerleave', core.onRootLeave);
      root.removeEventListener('pointerdown', core.onRootDown, true);
      root.removeEventListener('click', core.onClick);
      root.removeEventListener('scroll', core.onRoomScroll, true);
      root.removeEventListener('submit', core.onSubmit);
      root.removeEventListener('input', core.onInput);
      root.removeEventListener(QA_GUEST_EVENT, core.onQaGuest);
      stageEl.removeEventListener('pointermove', core.onPointerMove);
      stageEl.removeEventListener('pointerleave', core.onPointerLeave);
      root.removeEventListener('pointerenter', core.onMainEnter, true);
      doc.removeEventListener('keydown', core.onAnyKey, true);
      doc.removeEventListener('pointerdown', core.onAnyPointer, true);
      doc.removeEventListener('pointerdown', core.onPressStart, true);
      doc.removeEventListener('pointerup', core.onPressEnd, true);
      doc.removeEventListener('pointercancel', core.onPressEnd, true);
      doc.removeEventListener('keydown', core.onKeyDown);
      doc.removeEventListener('focusout', core.onEnterLeave, true);
      doc.removeEventListener('paste', core.onPaste);
      doc.removeEventListener('focusin', core.onFocusIn);
      doc.removeEventListener('visibilitychange', core.onVisibility);
      if (options.managePageShow !== true) win.removeEventListener?.('pageshow', core.onPageShow);
      win.removeEventListener?.('pagehide', core.onPageHide);
      try { core.darkQuery?.removeEventListener?.('change', core.onThemeChange); } catch { /* 이미 떨어졌다 */ }
      doc.removeEventListener?.(THEME_EVENT, core.onThemeChange);
      core.resizeObserver?.disconnect();
      core.rectWatch?.disconnect();
      win.removeEventListener?.('resize', core.onWinResize);
      core.dropPointer();
      core.sig.stop();
      core.clearArriveFx();
      core.stage.dispose();
      core.sound.dispose(); core.soundPref.dispose();
      core.setHostLocked(false);
      root.hidden = true;
      root.dataset.portalActive = 'false';
      root.dataset.portalState = 'entered';
      root.dataset.orbClient = 'off';
      delete root.dataset.portalAuthStatus;
      delete root.dataset.portalWorkspaceStatus;
      delete root.dataset.orbBand;
      if (doc?.documentElement?.dataset) { delete doc.documentElement.dataset.portalActive; delete doc.documentElement.dataset.orbClient; delete doc.documentElement.dataset.orbBand; }
      root.innerHTML = '';
    },
  };
}
