// 묻는 화면과 앱 머리의 장면, 대화 창과 제품 창, 솔리오 장면의 밑감을 짓는 조각.
// 조립: ../orb-face.mjs
import { isAuthPendingStatus, normalizePortalWorkspaceState } from '../portal-entry-state.mjs';
import { solioToday } from '../solio-today.mjs';
import { fanPlaces } from '../solio-places.mjs';
import { solioBrief } from '../solio-brief.mjs';
import { booksNotice } from '../solio-books.mjs';
import { workflowBoardView } from '../workflow-board-model.mjs';
import { rsiHealthView } from '../rsi-health-model.mjs';
import { readAuthKey, sameAuthKey } from '../room-registry.mjs';
import {
  SOLIO_PROGRAMS, READ_PROGRAMS, READ_VIEW, SPACE_OF_DEST, SPACE_LABEL, SPACE_DESC, assignmentCheckLead, faceSentence, unconfiguredReason,
  workspaceLead,
} from './constants.mjs';

export function installScenes(core) {
  const { view, options, now, subs, readApi } = core;

  function prefersReducedMotion() {
    if (core.hostReducedMotion) return true;
    try { if (typeof options.getReducedMotion === 'function' && options.getReducedMotion() === true) return true; } catch { /* 무시 */ }
    try { return view.prefersReducedMotion?.() === true; } catch { return false; }
  }
  function isHidden() { try { return view.isHidden?.() === true; } catch { return false; } }
  function isImmediateEntry() { return prefersReducedMotion() || isHidden(); }

  function clientMode() {
    if (core.disposed) return 'off';
    const snap = core.machine.read();
    if (snap.active || core.navigationHoldActive) return 'portal';
    if (core.legacyKind) return 'legacy';
    return 'app';
  }

  function focus(key) { core.focusKey = key; core.focusSeq += 1; }

  /* ── 장면 ── */
  function askScene(state) {
    const { phase, authStatus, errorMessage } = state;
    const unconfigured = authStatus === 'unconfigured';
    const scene = {
      unconfigured,
      unconfiguredText: unconfigured ? unconfiguredReason(errorMessage) : '',
      showSignIn: !unconfigured && typeof options.onSignIn === 'function',
      showSignUp: !unconfigured && typeof options.onSignUp === 'function',
      showInvite: typeof options.onInvite === 'function',
      note: core.feedback.note,
      authFeedback: core.feedback.auth,
      wait: null,
      status: '',
      inviteError: '',
      actions: [],
    };
    if (phase === 'signing-in') {
      scene.wait = 'wait';
      scene.status = '브라우저에서 로그인을 마치면 이 창으로 돌아옵니다.';
      if (typeof options.onCancelSignIn === 'function') scene.actions.push({ action: 'cancel-signin', label: '취소', key: 'cancel' });
    } else if (phase === 'invite') {
      if (core.busyAction === 'invite') {
        scene.wait = 'wait';
        scene.status = '초대를 확인하고 있습니다.';
        scene.actions.push({ action: 'close-invite', label: '취소', key: 'cancel' });
      } else if (core.feedback.inviteError) {
        scene.wait = 'error';
        scene.inviteError = core.feedback.inviteError;
        scene.actions.push({ action: 'close-invite', label: '다시 시도', key: 'retry' });
      } else if (core.feedback.inviteStatus) {
        scene.wait = 'done';
        scene.status = core.feedback.inviteStatus;
        scene.actions.push({ action: 'close-invite', label: '돌아가기', key: 'back' });
      } else {
        scene.wait = 'wait';
        scene.status = '초대를 확인하고 있습니다.';
      }
    } else if (phase === 'error') {
      scene.wait = 'error';
      scene.status = faceSentence(errorMessage) || '계정 연결을 확인하지 못했습니다. 잠시 뒤 다시 시도해 주세요.';
      if (typeof options.onRetry === 'function') scene.actions.push({ action: 'retry-auth', label: '다시 시도', key: 'retry' });
      if (typeof options.onSignIn === 'function' || typeof options.onInvite === 'function') scene.actions.push({ action: 'go-auth', label: '새로 로그인', key: 'go-auth' });
    } else if (phase === 'enter-error') {
      scene.wait = 'error';
      scene.status = faceSentence(errorMessage) || '들어갈 공간을 불러오지 못했습니다. 다시 시도해 주세요.';
      scene.actions.push({ action: 'retry-enter', label: '다시 시도', key: 'retry' });
      if (typeof options.onSwitchAccount === 'function') scene.actions.push({ action: 'switch-account', label: '새로 로그인', key: 'switch-account' });
    }
    return scene;
  }

  function entrySwitchScene(state) {
    const ws = state.workspace || normalizePortalWorkspaceState({});
    const names = ws.destinations.map(dest => SPACE_OF_DEST[dest]).filter(Boolean)
      .map(name => ({ space: name, label: SPACE_LABEL[name], desc: SPACE_DESC[name], current: false }));
    const showRetry = ws.status !== 'resolved' || ws.destinations.length === 0 || core.workspaceNeedsRetry;
    const actions = [];
    if (ws.canContinuePersonal !== false) actions.push({ action: 'continue-personal', label: '솔리오로' });
    if (ws.canSwitchAccount && typeof options.onSwitchAccount === 'function') actions.push({ action: 'workspace-switch-account', label: '다른 계정으로' });
    if (showRetry) actions.push({ action: 'retry-workspace', label: ws.status === 'popup_blocked' ? '확인 창 열기' : '다시 확인' });
    return { kind: 'entry', names, lead: workspaceLead(ws), error: core.feedback.workspace, actions, foot: [], showClose: false, status: ws.status };
  }

  /* 「SOLIO ⌄」 펼침의 방 목록(2026-12-07): 점검실(점검실 원클릭), 사무실(사무실 원클릭), 커뮤니티(이 앱이 커뮤니티 길을 가질 때).
     구독과 정산은 이제 점검실의 하위 탭이라 따로 세우지 않는다. 사무실의 설명은 숫자 하나만 쓴다: 확인할 영역이 있으면 그 수, 없으면 할 일 수(설계 0절 P2-2) */
  /* 「SOLIO ⌄」 펼침의 자리 목록: 머리의 탭과 같은 셋(한 목록 설계 4-1). 지금 자리는 곁방까지 셈한 자리(placeOf)다: 내 PC 진단과 구독 관리는 연 곳의 안이고,
     설정과 내 계정은 더 보기다 */
  function fanRooms(state, room) {
    if (!room || room.space !== 'solio' || !memberShown(state)) return [];
    return fanPlaces({ place: room.place?.place || 'oneclick', warns: room.today?.count || 0 })
      .map(({ key, go, label, desc, current }) => ({ key, go, label, desc, current }));
  }
  /* 커뮤니티 방(화면이 연다)을 열 수 있나 */
  /* 커뮤니티 방이 지금 서 있는가(화면이 안다) */
  function communityOpenNow() { try { return view?.communityOpen?.() === true; } catch { return false; } }
  function communityOn(state) { return !!options.solioCommunity && typeof options.solioCommunity.readFeed === 'function' && windowable(state); }
  function appSwitchScene(state, room = null) {
    // PULSE 초대로 들어온 손님에게는 솔리오가 없다. 펼침에는 PULSE와 「로그인」만 둔다(설계 검토 R1, 옮기기 설계 「정한 것」 4)
    const guestOnPulse = core.guestPulse && !state.accountKey;
    const names = [...(guestOnPulse ? [] : ['solio']), ...assignedFor(state)].map(name => ({ space: name, label: SPACE_LABEL[name], desc: SPACE_DESC[name], current: name === core.space }));
    const signedIn = memberShown(state);
    const check = signedIn && core.assignedCheck && core.assignedAccount === state.accountKey ? core.assignedCheck : null;
    const recheck = check && typeof options.onRecheckSpaces === 'function' ? [{ action: 'recheck-spaces', label: '다시 확인' }] : [];
    const talk = talkable(state) ? [{ action: 'feedback', label: '피드백과 문의' }] : [];
    // 「SYNK 서재」는 이 앱이 서재 길(options.solioBooks)을 가졌을 때만 「피드백 · 문의」 옆에 선다
    const shelf = shelfable(state) ? [{ action: 'books', label: 'SYNK 서재' }] : [];
    const foot = signedIn
      ? [...recheck, { action: 'account', label: '계정' }, { action: 'settings', label: '설정' }, ...talk, ...shelf, { action: 'logout', label: '로그아웃' }]
      : guestOnPulse ? [{ action: 'signin', label: '로그인' }] : [{ action: 'settings', label: '설정' }];
    // 오류 줄이 서 있으면 까닭 줄은 비운다. 같은 뜻의 두 줄이 겹치지 않게 한다(0.5.4 후보 카본 B2)
    const lead = core.feedback.switch ? '' : check ? assignmentCheckLead(check) : signedIn && core.assignedAccount === state.accountKey ? core.recheckNote : '';
    return { kind: 'app', names, rooms: fanRooms(state, room), lead, error: core.feedback.switch, actions: [], foot, showClose: true };
  }

  /* 「피드백 · 문의」를 쓸 수 있나: 솔리오에 들어온 회원이고, 이 앱이 그 길을 갖고 있을 때 */
  function talkable(state) {
    return Boolean(options.solioFeedback) && windowable(state);
  }
  /* 「솔리오 없이 이어 하기」와 「내 모티프」도 피드백과 같은 자리에 서는 창이다. 한 번에 하나만 연다(talkAs) */
  function exportable(state) { return typeof options.solioExport?.preview === 'function' && windowable(state); }
  function motifable(state) { return typeof options.solioMotif?.snapshot === 'function' && windowable(state); }
  /* 「솔리오 치프」(12-08)도 같은 자리에 서는 창이다. 본체 다리(9개 채널)가 있는 앱에서만 연다 */
  function chiefable(state) { return typeof options.solioChief?.snapshot === 'function' && windowable(state); }
  /* 「Solio Pick」(12-09) 자유 비교실과 취향 기준표도 같은 자리에 서는 창이다. 본체 다리(8개 채널)가 있는 앱에서만 연다 */
  function pickApi() { return options.solioPick || globalThis.window?.synkDesktop?.solioPick || null; }
  function pickable(state) { return typeof pickApi()?.snapshot === 'function' && windowable(state); }
  /* 「가게 숏폼 제작」(12-08)도 같은 자리에 서는 창이다. 본체 다리(11개 채널)가 있는 앱에서만 연다 */
  function shortformable(state) { return typeof options.solioShortform?.snapshot === 'function' && windowable(state); }
  /* 「SYNK 서재」(1호 도서 자체결제 · 서재 연동)도 같은 자리에 서는 창이다 */
  function shelfable(state) { return typeof options.solioBooks?.snapshot === 'function' && windowable(state); }
  function windowable(state) {
    return clientMode() === 'app' && core.space === 'solio' && !core.legacyKind && memberShown(state) && Boolean(state.accountKey);
  }
  /* 정착한 회원이 있는가. 열쇠를 들은 뒤에는 그 열쇠로만 본다 */
  const memberSettled = () => !core.authKeyHeard || !!core.authKey?.member;
  /* 열어 둔 창이 지금 계정의 것이 아니게 됐는가. 열쇠를 들은 뒤에는 열쇠가 바뀌었거나 정착한 회원이 없을 때만 그렇다.
     같은 열쇠 안의 확인 중(토큰 갱신, 다시 시도할 오류)에는 화면이 회원을 잠시 못 보더라도 창과 쓰던 글을 그대로 둔다 */
  function talkStale(as, key, state) {
    if (!core.authKeyHeard) return as !== state.accountKey || !windowable(state);
    if (clientMode() !== 'app' || core.space !== 'solio' || core.legacyKind) return true;
    // 열쇠 없이 읽은 답이 로그아웃을 먼저 알릴 수 있다. 새 열쇠를 기다리지 않고 닫는다
    if (state.authStatus === 'signed-out' || state.authStatus === 'unconfigured') return true;
    return core.authKey?.member !== as || (!!key && !sameAuthKey(key, core.authKey)) || (!!state.accountKey && state.accountKey !== as);
  }
  /* 본체가 알린 열쇠와 꺼진 제품을 받는다. 바뀐 것이 있으면 true */
  function hearAuthKey(patch) {
    let moved = false;
    if (Object.hasOwn(patch, 'authKey')) {
      const next = readAuthKey(patch.authKey);
      moved = core.authKeyHeard ? !sameAuthKey(core.authKey, next) && !!(core.authKey || next) : !!next;
      if (next) core.authKeyHeard = true;
      core.authKey = next;
      core.std?.setKey(next);
      if (moved) { core.productRooms.keyChanged(next); core.relayUi.clear(); }
      if (next?.member) { if (core.talkAs === next.member && !core.talkKey) core.talkKey = next; if (core.overlayAs === next.member && !core.overlayKey) core.overlayKey = next; }
    }
    if (Array.isArray(patch.disabledProducts) && core.productRooms.setDisabled(patch.disabledProducts)) moved = true;
    return moved;
  }
  /* 명세로 붙은 제품의 방을 연다. 대화 창은 지금 창들과 한자리를 쓰고, 오버레이는 자리가 따로다 */
  function openProduct(key) {
    const state = core.machine.read(), p = core.productRooms.find(key);
    if (!p || p.slot === 'axis' || !windowable(state) || !core.authKey?.member || !core.productRooms.able(key, state)) return false;
    const over = p.slot === 'overlay';
    if (over ? core.overlayAs : core.talkAs) return false;
    core.inboxShut();
    if (over) { core.overlayAs = state.accountKey; core.overlayKey = core.authKey; } else { core.talkAs = state.accountKey; core.talkKey = core.authKey; }
    if (core.switchOpen) core.closeSwitch({ focusHere: true }); else core.render();
    if (core.productRooms.open(key, { state, authKey: core.authKey })) return true;
    if (over) { core.overlayAs = ''; core.overlayKey = null; } else { core.talkAs = ''; core.talkKey = null; }
    core.render();
    return false;
  }
  function overlayShut() { if (!core.overlayAs) return false; core.overlayAs = ''; core.overlayKey = null; core.productRooms.close('overlay'); core.render(); return true; }
  /* 펼침과 알림함을 먼저 닫고 창을 연다. 뒤의 방은 그대로다 */
  function openTalk(kind = 'feedback', { checked = false } = {}) {
    // 명세로 붙은 제품이면 등록부가 연다. 꺼진 제품은 열지 않는다
    if (core.productRooms.has(kind)) { openProduct(kind); return; }
    const state = core.machine.read();
    const okKind = kind === 'export' ? exportable(state) : kind === 'motif' ? motifable(state) : kind === 'books' ? shelfable(state) : kind === 'chief' ? chiefable(state) : kind === 'pick' ? pickable(state) : kind === 'shortform' ? shortformable(state) : talkable(state);
    if (core.talkAs || !okKind || !memberSettled()) return;
    // 「작업 지침 내보내기」를 처음 여는 회원에게는 안내 한 장이 먼저 선다(solio-feature-tour.mjs). 「이해하고 시작하기」가 저장되면 이어서 연다
    // 회원 설정을 아직 모르면 다 읽은 뒤에 정한다. 그사이 계정이 바뀌거나 취소하면 아무것도 열지 않는다
    if (kind === 'export') prefsSync(state);
    if (kind === 'export' && !checked && core.tour.available && !core.tour.loaded()) {
      if (exportTourWant) return;
      const ask = exportTourWant = {};
      void core.tour.ensureLoaded().then(ok => {
        if (core.disposed || exportTourWant !== ask) return;
        if (!ok) { exportTourWant = false; return; }
        if (core.tour.needs('export')) { core.render(); return; }
        exportTourWant = false;
        openTalk('export', { checked: true });
      });
      return;
    }
    if (kind === 'export' && core.tour.needs('export')) { exportTourWant = true; core.render(); return; }
    if (kind === 'export') exportTourWant = false;
    core.inboxShut();
    core.talkAs = state.accountKey; core.talkKey = core.authKey;
    if (core.switchOpen) core.closeSwitch({ focusHere: true }); else core.render();
    if ((kind === 'export' ? view.openExport?.() : kind === 'motif' ? view.openMotif?.() : kind === 'books' ? view.openBooks?.() : kind === 'chief' ? view.openChief?.() : kind === 'pick' ? view.openPick?.() : kind === 'shortform' ? view.openShortform?.() : view.openFeedback?.()) !== true) talkShut();
  }
  function talkShut() { if (!core.talkAs) return false; core.talkAs = ''; core.talkKey = null; core.productRooms.close('talk'); core.render(); return true; }
  /* SYNK 서재 → AI 직원. 지금 계정의 사무실 판이 일 맡기기를 켠 채 읽혀 있을 때만 옮긴다.
     못 옮기면 아무것도 닫지 않고 OFFICE_UNAVAILABLE을 돌려준다(서재 창이 요청문을 클립보드에 넣고 안내한다) */
  function booksRunRecipe(recipe) {
    const unavailable = { ok: false, code: 'OFFICE_UNAVAILABLE' };
    const prompt = typeof recipe?.prompt === 'string' ? recipe.prompt.trim().slice(0, 8000) : '';
    if (!prompt) return { ok: false, code: 'VALUE' };
    const state = core.machine.read();
    if (core.disposed || clientMode() !== 'app' || core.space !== 'solio' || !memberShown(state) || !state.accountKey || core.busyAction !== null) return unavailable;
    if (core.reads.office.account !== state.accountKey || !Array.isArray(core.reads.office.result?.tasking?.tasks)) return unavailable;
    if (!programsFor(state, readScenes(state)).some(p => p.key === 'office')) return unavailable;
    if (core.office.canOpenTaskDraft?.() === false) return unavailable;
    // 사무실로 먼저 옮겨 본다. 못 옮기면 서재 창을 연 채로 두어 클립보드 안내가 보이게 한다
    if (!core.roomGo('office', { keepFocus: true, strict: true })) return unavailable;
    talkShut();
    view.closeBooks?.();
    const note = booksNotice(recipe?.past ? 'RECIPE_SENT_PAST' : 'RECIPE_SENT');
    if (!core.office.openTaskDraft(prompt, { note, strict: true })) return unavailable;
    core.render();
    return { ok: true, mode: 'office' };
  }

  /* 「누구로 보이나」의 기준이다. 들어온 회원이 토큰을 갱신하거나 재시도할 수 있는 연결 오류를 겪는 동안에도,
   * 같은 계정이 남아 있으면 회원으로 본다. 그렇지 않으면 솔리오 첫 화면이 손님 문장으로 바뀌고 줄이 사라진다(최종 검수).
   * 「지금 구독을 읽을 수 있나」는 따로 본다(solioReadable). 본체가 signed-in일 때만 읽어 주기 때문이다(다시 검수 -c) */
  function memberShown(state) {
    if (state.authStatus === 'signed-in') return true;
    if (core.enteredAs !== 'signed-in' || !state.accountKey) return false;
    return isAuthPendingStatus(state.authStatus) || (state.authStatus === 'error' && state.retryable !== false);
  }
  /* 본체(main.cjs subscriptionCall)는 계정 상태가 signed-in이 아니면 구독 호출을 모두 SIGN_IN_REQUIRED로 거절한다. 그 관문을 그대로 따른다 */
  function solioReadable(state) {
    return state.authStatus === 'signed-in';
  }

  function assignedFor(state) {
    // 로그아웃한 손님은 PULSE 초대로 들어온 동안 PULSE 하나만 갈 수 있다(설계 검토 R1)
    if (!state.accountKey) return core.guestPulse && core.embed && state.authStatus !== 'signed-in' ? ['pulse'] : [];
    return core.assignedAccount === state.accountKey ? core.assigned : [];
  }

  function solioScene(state) {
    const signedIn = memberShown(state);
    // 회원으로 보이지만 아직 읽을 수 없으면 기다린다. 갱신 중에는 조용히, 오류 중에는 그렇다고 말한다(다시 검수 -c).
    // 다시 확인하는 동안(갱신 상태로 잠깐 바뀌어도) 오류 문장을 지킨다(설계 검토 3차 P2-1). 지난 확인 횟수로는 정하지 않는다.
    // 지난 횟수가 남으면 다음 평범한 갱신에도 오류 문장이 떴다(다시 검수 -e · -f)
    const waiting = signedIn && !core.sol.snapshot && !solioReadable(state)
      ? (state.authStatus === 'error' || core.sol.authChecking ? 'error' : 'pending')
      : null;
    const today = solioToday({
      native: Boolean(subs),
      signedIn,
      waiting,
      authChecking: core.sol.authChecking,
      snapshot: core.sol.snapshot,
      error: core.sol.error,
      checking: core.sol.checking,
      rereadFailed: core.sol.rereadFailed,
    }, now());
    // 로컬 요금·카드 대조 줄은 구독 스냅숏이 없어도 회원이면 보인다.
    const extra = signedIn ? [core.rooms.costRow()].filter(Boolean) : [];
    // 팁은 그 구독 줄 안쪽에 작은 글 한 줄과 반응 단추 둘로 선다(설계 검토 D7). 고르는 일은 모델(pickUsageTips)이 한다
    const tips = signedIn && core.sol.snapshot && today.rows?.length ? core.rooms.subTips() : null;
    // 비서 판(11-20 솔리오 구독 비서 설계 3절, 11-24 계정판과 보고는 11절): 계정판과 솔리오 보고. 줄은 상세내역 안으로 접는다.
    // 스냅숏에서 나오는 판은 스냅숏이나 분이 바뀔 때만 다시 센다(설계 검토 D7). 진단은 하루 한 번 기억한다(D10)
    const brief = signedIn && core.sol.snapshot ? briefOf(today) : null;
    const says = brief?.says || {};
    const rows = today.rows.map(r => {
      const tip = tips?.get?.(r.key), say = says[r.key];
      return tip || say ? { ...r, more: { ...r.more, ...(say ? { say } : {}), ...(tip ? { tip } : {}) } } : r;
    });
    const head = brief?.head ? { say: brief.head.say, then: brief.head.then } : {};
    // 확인할 구독(check)은 줄이 곧 할 일이라 접지 않는다(설계 검토 D9). 맨 위의 「지금 출력」(오늘 쓴 토큰)은 12-18에 걷어냈다
    const box = brief ? { fold: true, soon: brief.soon, diag: brief.diag, board: brief.board || null, report: brief.report || null } : null;
    return { ...today, ...head, rows, extra, rereading: core.sol.checking || Boolean(core.sol.snapshot?.checking), brief: box };
  }
  function briefOf(today) {
    const t = now(), minute = Math.floor(t / 60e3), c = core.sol.briefCache;
    if (c && c.snapshot === core.sol.snapshot && c.minute === minute && c.state === today.state) return c.brief;
    const brief = solioBrief({ today, snapshot: core.sol.snapshot, memo: core.sol.diagMemo }, t);
    if (brief?.memo) core.sol.diagMemo = brief.memo;
    core.sol.briefCache = { snapshot: core.sol.snapshot, minute, state: today.state, brief };
    return brief;
  }

  /* 이 계정이 볼 수 있는 읽기 프로그램(방문자 분석, 계정 건강). 그 계정이 받은 답만 쓴다. 다른 계정의 답이나 회원이 아닐 때는 보이지 않는다 */
  function readScene(key, state) {
    if (key === 'workflows') return workflowsScene(state);
    const r = core.reads[key];
    if (!readApi[key] || !memberShown(state) || !state.accountKey || r.account !== state.accountKey) return { visible: false };
    // 사무실의 장면은 방의 화면 상태(열어 둔 묶음, 알림 줄)와 구독 방의 남은 양까지 쓴다
    const scene = key === 'office' ? core.office.scene(core.officeOwn(r.result), now(), core.sol.snapshot) : key === 'rsi' ? rsiHealthView(r.result, now(), core.rsiUi()) : READ_VIEW[key](r.result, now());
    // 백업 방에서 누른 단추가 거절되거나 열지 못했으면 그 한 줄을 둘째 문장 앞에 10초 둔다(Fable 최종 검수 F3)
    if (key === 'backup' && scene.visible && core.backupNotice && now() - core.backupNotice.at < 10000) return { ...scene, then: `${core.backupNotice.text} ${scene.then || ''}`.trim() };
    return scene;
  }
  function readScenes(state) { prefsSync(state); return Object.fromEntries(READ_PROGRAMS.map(key => [key, readScene(key, state)])); }
  /* 회원 설정 문지기와 협업 지도는 지금 보이는 회원의 것만 든다. 로그아웃이나 계정이 바뀌면 앞 계정의 값과 늦은 답을 버린다 */
  function prefsSync(state) {
    const account = memberShown(state) && state.accountKey ? state.accountKey : null;
    core.tour.sync(account); core.wfMap.sync(account);
    if (account === prevPrefsAccount) return;
    // 로그아웃뿐 아니라 다른 계정으로 바로 바뀐 때도 앞 계정이 고른 탭, 부탁한 내보내기, 기다리던 저장을 잊는다
    prevPrefsAccount = account;
    core.wfTab = null; exportTourWant = false;
    core.fr.saving = null; core.fr.error = '';
    // 커스텀 목록도 앞 계정의 것을 남기지 않는다
    core.customReset();
  }
  /* 워크플로우 방: 이 PC의 예약 작업 계기판(본체가 볼 계정에만 available)과 AI 협업 흐름 지도(로그인한 모든 회원).
     둘 다 있으면 두 탭이고 지도가 먼저다. 계기판만 있으면 예전 그대로다 */
  function workflowsScene(state) {
    const r = core.reads.workflows;
    const board = readApi.workflows && memberShown(state) && state.accountKey && r.account === state.accountKey ? workflowBoardView(r.result, now()) : { visible: false };
    // 지도는 본체가 허용한 계정에만 선다. 첫 답이 오기 전에는 세우지 않아, 쓸 수 없는 계정에 빈 오브제가 잠깐이라도 서지 않는다(계기판이 있는 계정은 먼저 연다)
    const mapOn = core.wfMap.available && memberShown(state) && !!state.accountKey && !core.wfMap.denied() && (core.wfMap.loaded() || board.visible);
    if (!mapOn) return board.visible ? { ...board, tab: 'board' } : board;
    const tab = board.visible && core.wfTab === 'board' ? 'board' : 'map';
    const map = core.wfMap.scene(), tourScene = core.tour.scene('workflows');
    return { ...(board.visible ? board : { say: '', then: '', when: '', scope: '', rows: [] }), visible: true, board: board.visible, tab, tabs: !!board.visible, map, ...(tourScene ? { tour: tourScene } : {}) };
  }
  /* 기능별 첫 진입 안내를 그 방 밖에서 세우는 둘: 내 PC 진단(설정의 이 PC 판)과 작업 지침 내보내기 창 */
  let exportTourWant = false, prevPrefsAccount = null;
  function featureTours(state) {
    prefsSync(state);
    if (!memberShown(state) || !state.accountKey) { exportTourWant = false; return null; }
    const pc = core.aside === 'pc' ? core.tour.scene('pc-audit') : null;
    const ex = exportTourWant ? core.tour.scene('export') : null;
    return pc || ex ? { pc, export: ex } : null;
  }
  function featureTourAct(p) {
    const id = String(p?.arg || ''), state = core.machine.read();
    if (core.disposed || !memberShown(state)) return false;
    if (p?.act === 'tour-close') { if (exportTourWant) { exportTourWant = false; core.render(); } return true; }
    if (id !== 'pc-audit' && id !== 'export') return false;
    const account = state.accountKey;
    void core.tour.complete(id).then(ok => { if (core.disposed || core.machine.read().accountKey !== account) return; if (ok && id === 'export' && exportTourWant) { exportTourWant = false; openTalk('export'); } else core.render(); });
    return true;
  }
  /* 지도 화면의 동작: 탭 바꾸기, 단계 고르기, 1클릭 모델 바꾸기, 프리셋, 기본값 되돌리기, 첫 진입 안내 마치기 */
  function workflowMapAct(p) {
    const state = core.machine.read();
    if (core.disposed || clientMode() !== 'app' || core.space !== 'solio' || core.prog !== 'workflows' || !memberShown(state) || !p || typeof p !== 'object') return false;
    const act = String(p.act || ''), arg = String(p.arg ?? '');
    if (act === 'wf-tab') { if (arg === 'map' || arg === 'board') { core.wfTab = arg; core.render(); } return true; }
    if (act === 'tour-done') { void core.tour.complete('workflows'); return true; }
    void core.wfMap.handle(act, arg);
    return true;
  }
  /* 「내 PC 진단」 판이 말해도 되는 기능. 원클릭 · 사무실은 본체가 볼 계정에만 available:true로 답한다(Fable 최종 P1).
     답이 오기 전에는 「볼 계정 아님」과 같이 둔다. 답이 오면 그 계정의 문장으로 한 번 바뀐다(r3 FA3, 받아들임).
     사무실에서 직접 정한 수가 있으면 판도 그 수를 쓴다(P2-3) */
  function pcFeatures(state) {
    const mine = key => memberShown(state) && !!state.accountKey && core.reads[key].account === state.accountKey && core.reads[key].result?.available === true;
    const cap = mine('office') ? core.reads.office.result?.settings?.manualCap : null;
    return { backup: mine('backup'), office: mine('office'), officeCap: Number.isInteger(cap) ? cap : null };
  }
  /* 오브제 줄. 읽기 프로그램을 하나라도 볼 계정에게만 있고, 프로그램마다 자기가 보일 때만 선다(계정건강 PC앱_구현설계 10절 「새로 정한 것」).
   * 볼 계정인지는 솔리오가 열릴 때 한 번 읽어 정하고, 답이 오기 전에는 줄을 두지 않는다 */
  function programsFor(state, scenes) {
    if (!memberShown(state) || !READ_PROGRAMS.some(key => scenes[key]?.visible)) return [];
    return SOLIO_PROGRAMS.filter(p => p.key === 'subs' || scenes[p.key]?.visible).map(p => (p.key === 'backup' && scenes.backup?.note ? { ...p, note: scenes.backup.note } : p.key === 'office' && scenes.office?.alert ? { ...p, alert: true } : { ...p }));
  }

  // 다른 조각이 부르는 이름
  Object.assign(core, {
    prefersReducedMotion, isHidden, isImmediateEntry, clientMode, focus, askScene, entrySwitchScene, communityOpenNow, communityOn,
    appSwitchScene, exportable, motifable, chiefable, pickable, shortformable, shelfable, memberSettled, talkStale, hearAuthKey, openProduct,
    overlayShut, openTalk, talkShut, booksRunRecipe, memberShown, solioReadable, assignedFor, solioScene, readScene, readScenes, featureTours,
    featureTourAct, workflowMapAct, pcFeatures, programsFor,
  });
}
