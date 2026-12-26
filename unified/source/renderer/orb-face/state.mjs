// 컨트롤러의 상태 칸과 본체 다리, 하위 조종기(사무실, 오늘 목록, 요금제, 맡기기, 방)를 세우는 조각.
// 조립: ../orb-face.mjs
import { createPortalStateMachine } from '../portal-entry-state.mjs';
import { SETUP_FIRST, isSolioTask } from '../solio-places.mjs';
import { createTodayListCtl } from '../solio-today-list-ctl.mjs';
import { createTaxCtl } from '../solio-tax-ctl.mjs';
import { LEDGER } from '../solio-places.mjs';
import { createPlanCtl } from '../solio-plan-ctl.mjs';
import { createHandCtl } from '../solio-hand-ctl.mjs';
import { backupActionNotice } from '../solio-backup-model.mjs';
import { createOfficeRoom } from '../office-room.mjs';
import { createOrbRooms } from '../orb-rooms.mjs';
import { ossTodoItems, attachesOss } from '../office-oss-model.mjs';
import { competitorsTodoItems, attachesCompetitors, COMPETITORS_FEATURE } from '../office-competitors-model.mjs';
import { createFeatureTourGate } from '../solio-feature-tour.mjs';
import { createWorkflowMap } from '../solio-workflow-map-model.mjs';
import { createRoomRegistry } from '../room-registry.mjs';
import { createRelayUi } from '../relay-ui.mjs';
import { subscribeChiefAgendaChanged } from '../solio-agenda-view.mjs';
import { READ_KEYS, ORB_RETURNING_KEY, faceSentence, readStorage, writeStorage } from './constants.mjs';

export function installState(core) {
  const { view, options, setTimer, clearTimer, now, storage, subs, readApi } = core;

  core.backupPoll = null; core.backupPollMs = 0; core.backupNotice = null; core.settingsBackupInstall = null; core.settingsBackupFeedWait = null;
  const SETTINGS_BACKUP_INSTALL_MS = 10 * 60000, SETTINGS_BACKUP_FEED_MS = 60000;
  /* 솔리오 「시스템 건강」 방의 화면 상태. busy: 도는 동작(한 번에 하나), target: 도는 되돌리기의 커밋,
     armed: 「되돌리기」를 한 번 누른 커밋과 그때(RSI_ARM_MS 안에 같은 단추를 한 번 더 눌러야 본체를 부른다), notice: 누른 뒤의 한 줄(10초) */
  const rsi = { busy: '', target: '', armed: null, notice: null, timer: null, token: null };
  // 워크플로우 방의 두 탭(협업 지도 · 예약 작업 계기판). 고르지 않았으면 지도가 먼저다
  core.wfTab = null;
  /* AI 직원 방이 보는 판. 솔리오가 정본으로 모으는 자리(solio)의 업무는 AI 직원의 일이 아니라 빼고 보인다(메뉴 정리 2단계 3-8절).
     같은 판에는 같은 답을 돌려줘 방이 판이 바뀌었다고 여기지 않게 한다 */
  const officeOwnMemo = new WeakMap();
  function officeOwn(res) {
    if (!res || typeof res !== 'object' || !Array.isArray(res.tasking?.tasks) || !res.tasking.tasks.some(isSolioTask)) return res;
    let own = officeOwnMemo.get(res);
    if (!own) { own = { ...res, tasking: { ...res.tasking, tasks: res.tasking.tasks.filter(x => !isSolioTask(x)) } }; officeOwnMemo.set(res, own); }
    return own;
  }
  core.rulesOff = null;
  core.officeWatching = false; core.officeKept = false; core.officeClock = null; core.officePoll = null; core.officeChange = null; core.officeOff = null;
  /* 사무실 기능 줄(오픈소스 조사관)의 할 일. 사무실 판을 받으면 그 기능 줄이 서는 부서마다 기능 판을 한 번 읽어 「한 번에 처리」에 세운다.
     기능 줄은 일 맡기기가 켜진 판(개발판)에서만 서므로 그 판이 아니면 읽지 않는다(office-room.mjs departmentRow와 같은 조건).
     from: 이 기능 판들을 읽은 사무실 판, list: [{ f, id, snap }], failed: 이번에 읽지 못한 기능, wanted: 그 판에서 줄이 서는 기능 → 부서 id들, retry: 손님이 「다시 불러오기」를 눌러 다시 읽는 중, done: 이 계정에서 한 번이라도 다 읽었나 */
  const FEATURE_TODO = Object.freeze([{ feature: 'oss', attaches: attachesOss, items: ossTodoItems }, { feature: COMPETITORS_FEATURE, attaches: attachesCompetitors, items: competitorsTodoItems }]);
  const feats = { account: undefined, from: null, seq: 0, loading: false, list: [], failed: new Set(), wanted: new Map(), retry: false, done: false };

  core.disposed = false;
  core.busyAction = null;
  core.asyncSeq = 0;
  core.navigationHoldActive = false;
  core.workspaceNeedsRetry = false;

  // 화면에 보일 글. 장면을 만들 때 읽는다
  const feedback = { auth: '', note: '', inviteError: '', inviteStatus: '', workspace: '', switch: '' };

  // 들어온 뒤의 상태
  core.space = 'solio';
  core.prog = 'subs'; // 솔리오 안에서 지금 연 프로그램(SOLIO_PROGRAMS의 key)
  // 사무실 축에서 마지막으로 본 하위 탭(처음은 사무실 원클릭, 설계 0절 P1-1). 머리의 「사무실」을 누르면 이리로 간다
  core.officeLast = 'office-oneclick';
  // 「현황」에서 마지막으로 본 칸(health, visits, rsi). 현황 탭을 누르면 이 칸이 서고, 아직 없거나 이제 볼 수 없으면 열려 있는 첫 칸이다
  core.statusLast = '';
  // 디자인실 축(2026-12-08)에서 마지막으로 본 하위 탭(처음은 디자인 스튜디오). 머리의 「디자인실」을 누르면 이리로 간다. 계정이 바뀌거나 로그아웃하면 처음으로 돌린다
  core.designLast = SETUP_FIRST;
  // 안쪽 방을 연 곳(오늘이나 더 보기). 안쪽 방의 돌아가기가 그리로 간다(한 목록 설계 4-4)
  core.roomFrom = 'oneclick';
  // 내 가게 정보 방의 한 자리를 열어 달라고 한 표({ account, token }). 「모은 자료」(collect)나 한 칸(field:<정본 칸>)이고, 방이 새 표를 받으면 그 자리로 초점을 옮긴다
  core.designFocus = null; core.designFocusSeq = 0;
  /* 오늘 회차 한 장(2026-12-13 메뉴 정리 1단계, docs/SHIFT/솔리오_메뉴정리_구현설계_20261213.md 3-2절).
     주 단추 한 번이 점검실 회차와 사무실 회차를 묶음 차례로 잇는다. { id, account, stage: checkup · office · done · aborted,
     checkupSeq, officeSeq, officeSteps(누른 순간 고정), officeStarted, startedAt, doneAt }. 메모리에만 두고 로그아웃과 계정 전환 때 비운다 */
  core.todayRun = null; core.todaySeq = 0;
  /* 점검 봇의 더하는 회차(2026-12-17 사무실 설계 6-2). 오늘 회차와 따로 쥐고, 로그아웃과 계정 전환 때 비운다.
     extraBooted는 앱을 켠 뒤 처음 일정을 살핀 계정이다(중의 「켤 때」는 그때 한 번만 본다) */
  core.extraRun = null; core.extraSeq = 0;
  const extraBooted = new Set();
  /* 매일 정한 시각 점검(2026-12-14 메뉴 정리 2단계 2절). 계정마다 이 PC에 둔 설정과 회차 기록(solio-today-schedule.mjs).
     메모리의 값이 정본이고 저장소는 다시 켤 때 되살리는 데만 쓴다(저장소 쓰기가 막힌 PC에서 1분마다 다시 돌지 않게, Fable 설계 검토 P3).
     schedSeen은 솔리오 공간에 회원이 보이기 시작한 때다(첫 읽기를 기다리는 2분의 시작). 오늘 회차에는 auto(저절로 띄움)와 read, unread, why(줄 결과)를 단다 */
  core.sched = { account: null, s: null }; core.schedSeen = 0; core.schedSettledSeen = false; core.schedTimer = null; core.schedSoonTimer = null; core.schedHidden = false;
  const TODAY_NOTE = Object.freeze({
    cant: '지금은 그곳을 열 수 없습니다. 잠시 뒤 다시 눌러 주세요.',
    dept: '그 일을 맡던 부서를 찾지 못했습니다. AI 직원에서 부서를 확인해 주세요.',
  });
  /* 사업계획서를 연 곳. 일감 카드에서 열었으면 「‹ 오늘」이 카드로 돌아간다(아스트라 설계 검토) */
  core.bizFrom = 'oneclick';
  /* 오늘에서 눌렀는데 열리지 않았을 때 그 자리에 남기는 이유 한 줄(설계 1절 3항). 다른 곳으로 가거나 다시 누르면 지운다 */
  core.todayNote = '';
  /* 오늘 화면의 그 자리 단추(메뉴 정리 2단계 4-1절). rows: 계정 하나의 줄마다 누른 뒤의 상태 { id, busy, consent, note, fail, failOpen, failLabel }.
     shown: 마지막으로 화면에 세운 단추. 늦게 온 옛 단추 누름은 이것과 맞지 않으면 버린다. 새 오늘 회차를 시작하거나 계정이 바뀌면 비운다 */
  core.todayFix = { account: null, rows: {} }; core.todayFixShown = { account: null, fixes: {} };
  core.opsData = null;
  // 요금제 구역에서 충전하면 맡기기의 「충전한 크레딧」도 바뀐다. 요금제가 바뀌었다는 알림에 맡기기 상태도 서버에 새로 묻는다(맡기기의 「충전하기」로 충전하고 돌아왔을 때)
  core.handPlanOff = null;
  core.shopReveal = null;
  /* 셋째 축 「커스텀」(2026-12-07). customAxis: 지금 커스텀 축 안에 있다(커스텀에서 연 방도 커스텀 탭에 남는다). customActiveKey: 커스텀 하위 탭에서 지금 칸('custom'은 목록 자신).
     customMenuEdit: 목록 편집 중. customMenuError: 저장 실패 글. customNav: 커스텀이 방을 여는 동안 참이라, 그 길의 roomGo 따위가 축을 풀지 않는다.
     customMenuCache: 이 계정의 목록과 저장 회차. savedAt은 마지막으로 받아들인 저장의 updatedAt이다. 그보다 옛 회원 설정 판이 새 목록을 덮지 않는다 */
  /* 커스텀 목록은 1단계 메뉴 정리(2026-12-13)부터 화면에 서지 않는다. 저장 실패 뒤 다시 켜도 PC 기록과 회원 설정이 서로 덮지 않게,
     목록이 다시 설 때까지 회원 설정 판을 이 PC 기록으로 옮기지 않는다(아스트라 설계 검토). 두 기록은 그대로 남는다 */
  const CUSTOM_MENU_SHOWN = false;
  core.customAxis = false; core.customActiveKey = 'custom'; core.customMenuEdit = false; core.customMenuError = ''; core.customNav = false; core.customSaveSeq = 0;
  const freshCustomMenu = () => ({ account: null, list: null, pending: 0, savedAt: 0, prefsSeen: null, failed: false });
  // 지금 커스텀 목록에 보이는 열쇠(roomScene이 채운다)와 커스텀 하위 탭 줄이 서 있는지
  core.customVisible = new Set(); core.customSubnavOn = false;
  /* 두 원클릭의 회차 상태(설계 0절 P1-2). checkup은 점검실 원클릭, office는 사무실 원클릭이다. 콕핏마다 { phase, step, stepKey, steps, results, marks, promised }를 따로 두고
     회차 번호(seq)도 따로 올린다(계정이 바뀌거나 로그아웃 · 닫힘이면 둘 다 올려 늦은 답을 버린다). 두 회차가 사업계획서와 백업 판을 함께 읽으므로 한 번에 하나만 돈다 */
  const freshSweep = () => ({ phase: 'idle', step: -1, stepKey: null, steps: null, results: {}, lastRunAt: null, account: null });
  const sweepSeqs = { checkup: 0, office: 0 };
  // 사무실 최신화에서 시간 안에 끝나지 않아 아직 도는 것(SNS 진단, 시스템 건강 재기). 끝나면 판을 다시 읽고 내린다
  const officeRefresh = { sns: null, rsi: null };
  /* 끝 시간을 넘겨 기다린 최신화가 실패로 끝났으면 그 계정 열쇠를 남긴다. 그 칸의 경고는 다음 최신화 전까지 걷지 않는다(GPT 검수 GA3) */
  const officeRefreshFail = { sns: null, rsi: null };
  const pcAuditState = { account: undefined, snap: null, seq: 0, off: null };
  /* 들어온 뒤 「공간 고르기」는 구 곁의 펼침이다(2단계 첫 조각 설계 1.3절). switchOpen이 펼침이 열린 것이고, fanPin은 눌러서(자판 포함) 연 것이다.
   * 다가가서 연 펼침은 손이 떠나면 닫히고, 눌러서 연 것은 다시 누르거나 바깥을 누르거나 Esc로 닫힌다 */
  core.switchOpen = false; core.fanPin = false;
  // 솔리오 「피드백 · 문의」 창을 연 계정(닫혀 있으면 빈 글). 창은 body에 붙는 대화상자라, 서 있는 동안 본체가 띄운 화면(엔진 화면, 계기판)을 내린다
  core.talkAs = '';
  /* 같은 창을 연 순간의 계정 열쇠. 본체가 열쇠를 알려 주기 전에 연 창은 null이고, 처음 들은 열쇠를 그 창의 것으로 삼는다.
     overlayAs · overlayKey는 방 위에 덧서는 제품(등록부의 overlay 자리)의 잠금이다. 대화 창과 자리가 달라 서로를 막지 않는다 */
  core.talkKey = null; core.overlayAs = ''; core.overlayKey = null;
  // 본체가 알린 지금 계정 열쇠({ generation, member }). 열쇠를 알려 주지 않는 옛 본체에서는 authKeyHeard가 거짓으로 남아 예전처럼 accountKey로 본다
  core.authKey = null; core.authKeyHeard = false;
  core.legacyKind = null;
  // 들어온 순간에 계정으로 들어왔는지('signed-in') 손님으로 들어왔는지('guest'). 토큰 갱신이나 잠깐의 오류 중에 들어와도
  // 계정이 있으면 회원으로 적는다. 들어온 뒤 로그아웃과 다른 계정을 알아보는 데 쓴다(최종 검수)
  core.enteredAs = null;
  const enteredKind = snap => (snap.accountKey ? 'signed-in' : 'guest');
  core.assigned = []; // 이 계정에 확인된 배정 공간('workspace', 'pulse')
  core.assignedAccount = null;
  // 로그인 때 배정 조회가 끝내 다 확인되지 않았으면 그 까닭({ status })이다. 펼침이 까닭과 「다시 확인」을 둔다(PC 검수 F1)
  core.assignedCheck = null;
  // 「다시 확인」이 다 확인하고 끝났다는 한 줄. 까닭 줄 자리에 서서 화면 낭독기도 듣는다. 다음에 펼침을 열면 지운다(fix-all 화면 Fable F2)
  core.recheckNote = '';
  core.freshSignIn = false; // 이번에 묻는 화면을 거쳐 들어왔는지(점 로고의 길이를 정한다)
  core.orbGen = 0;
  core.orbAt = 'void';
  core.orbTarget = 'void';
  core.introDone = false;
  core.hurried = false;
  core.autoZoomTimer = null;

  // 화면에 넘긴 장면의 차례와 초점
  core.focusKey = null;
  core.focusSeq = 0;
  core.lastPhase = null;
  core.lastAnnounced = null;

  // 솔리오 첫 화면의 자료
  const sol = { account: undefined, snapshot: null, error: null, checking: false, rereadFailed: false, autoDone: false, busyRetried: false, authRetried: false, loading: false, rereadAfterAuth: false, authChecking: false, authChecks: 0, authTimer: null, seq: 0, run: 0, timer: null, unsubscribe: null, diagMemo: null, briefCache: null };
  core.clockTimer = null;
  /* 백업 강제 피드 새로고침 잠금의 단일 진실 원천(설계 검토 H4 · r4 GA2). reads.backup 자체에서 파생해 PULSE→솔리오 첫 진입(rooms.reset)에도 유지되고, 계정 전환·로그아웃(stopRead)에만 풀린다 */
  const isBackupForceRefreshing = () => {
    const st = core.machine.read();
    return core.memberShown(st) && !!st.accountKey && core.reads.backup.account === st.accountKey && core.reads.backup.loading === true && core.reads.backup.forceFeed === true;
  };
  /* 솔리오 「사업계획서 원클릭」 방(솔리오_사업계획서_원클릭_20261201 가 한 장, 결정 12-01). 열린 동안 prog가 'bizplan'이다.
     방의 상태와 동작은 화면이 세우는 solio-bizplan-room.mjs가 가지고, 여기서는 열림과 「한 번에 처리」 카드에서 온 줄(bizFocus { key, seq })만 장면에 싣는다 */
  core.bizFocus = null; core.bizFocusSeq = 0;
  // 원클릭 허브에서 고른 대상 부서(사무실 판의 부서 id). 없거나 사라진 부서면 첫 부서다
  core.ocDept = null;
  /* 펼침이나 구독 방에서 여는 방(2단계 둘째 조각 설계 1.3절). aside는 그 방의 이름이고, 방마다의 상태와 동작은 orb-rooms.mjs가 가진다.
   * 방은 어느 공간에서든 열리고 닫으면 있던 방으로 돌아간다. 옛 화면이 열린 동안에도 aside를 지켜 옛 화면에서 돌아오면 그 방이다 */
  core.aside = null;
  // 다른 방에서 연 방(설정 → 이 PC에 맞춘 것)의 「돌아가기」 · Esc는 연 방으로 돌아가고, 초점은 그 방을 연 단추로 간다. 다른 길로 방이 닫히면 잊는다.
  // { name: 돌아갈 방, key: 그 방의 줄, act: 연 단추 }
  core.asideParent = null;
  // 첫 화면(「한 번에 처리」 카드)에서 연 방이면 'todo'. 그 방을 닫으면 첫 화면으로 돌아간다(솔리오_첫화면_20261201)
  core.asideBack = null;
  /* 방이 쓰는 런처 쪽 다리(설계 1.3절 「자료 어댑터」). account는 내 계정의 요청 · 신원 · 로그인과 보안, confirmLeave는 쓰던 글 확인이다.
   * bind로 런처에 손잡이를 넘겨, 계정 생명주기가 바뀔 때 내 계정 자료를 버리게 한다. 런처가 넘기지 않으면 「계정」은 옛 화면을 연다 */
  /* 창 안의 공간 뷰(PULSE는 3단계 구현 설계 4절, Workspace는 4단계 6절). 본체가 공간마다 뷰를 만들고, 보일지는 이 컨트롤러가 정해 place로 알린다.
   * 공간마다 {embed(본체 다리), open(뷰가 살아 있음), closing(띠의 닫기를 묻는 중), sent(마지막으로 보낸 자리)}를 둔다. 보이는 뷰는 언제나 지금 공간의 것 하나다 */
  const embeds = {};
  const slotOf = name => (Object.hasOwn(embeds, name) ? embeds[name] : null);
  // guestPulse: 로그아웃한 손님이 PULSE 초대로 들어온 때다. 손님에게는 PULSE만 배정된 것으로 본다(설계 검토 R1)
  // share: Workspace가 청한 화면 공유 고르기 {id, items}(4단계 4.2). pendingReveal: 구가 다른 공간으로 들어가는 동안 온 「돌아가서 저장」(3단계 화면 Fable F1)
  // pendingMainOpen: 본체가 공간을 열라고 했는데(트레이의 Workspace 줄) 아직 들어오기 전이면 들어온 뒤에 연다.
  // mainOpenAfterBusy: 그 열기가 다른 일(다른 공간 열기 따위)을 하는 동안 왔으면 그 일이 끝난 뒤에 연다(4단계 화면 Fable F3)
  core.embedFocusNext = false; core.guestPulse = false; core.signingOut = false; core.share = null; core.pendingReveal = null; core.pendingMainOpen = null; core.mainOpenAfterBusy = null;
  const embedOff = [];
  /* 한 몸(11-26, SOLIO_ONE_CLIENT.md 2.2 · 2.5): 백업 방 안의 엔진 화면 자리. 본체가 호스트 · 화면이 바뀌었다고 알리면 다시 읽는다.
   * pendingBackupTopic은 synk-solio 낱말로 연 방의 낱말이다(들어온 뒤, 방을 볼 계정인지 읽힌 뒤에 연다).
   * 그 방을 열 수 없을 때의 「백업 창 따로 열기」 한 줄은 둘이다. aloneAskAt은 로그아웃 화면 위의 줄을 세운 때이고, aloneApp은 방이 없는 계정의 줄이다({ at, account }).
   * 둘을 따로 두어 앞 로그아웃의 줄이 들어온 계정에, 앞 계정의 줄이 다른 계정에 번지지 않게 한다(카본 workbackup-solio-one-ui-20261127 A2). doorSent는 마지막으로 보낸 자리다 */
  // pendingFill은 본체가 「오늘」에서 하라고 넘긴 일 하나다({ run, at }). 웹에서 넣은 견적으로 첫 할 일에 미리 적기(2026-12-23)와, 견적 비서에서 고른 문의의 답장 펼치기(12-24)다.
  // 들어와 솔리오에 서면 오늘을 열고 한다. 백업 낱말처럼 30분만 든다
  core.pendingFill = null; core.fillDrain = null;
  core.pendingBackupTopic = null; core.aloneAskAt = 0; core.aloneApp = null; core.doorSent = ''; core.backupDrain = null; core.drainReadAt = -Infinity;
  /* 「한 번에 처리」 카드에서 「보호 시작」 · 「이 PC로 옮겨 오기」를 누른 표시 { account, at }. 본체가 방 안 첫 시작 화면을 연 뒤 그 방으로 데려가고 지운다(Fable -r2 FA1 · FA3) */
  core.backupStartAsk = null;
  const BACKUP_ALONE_FOR = 30 * 60000;
  /* 워크플로우 방 안 계기판 자리(12-02). boardSent는 마지막으로 보낸 자리, boardScene은 마지막으로 그린 장면이다(창 크기가 바뀌면 그 장면으로 자리를 다시 잰다) */
  core.boardSent = ''; core.boardScene = null; core.doorScene = null;
  /* Ctrl+K 팔레트나 커뮤니티 방이 화면 위에 서 있으면 네이티브 화면(워크플로우 계기판, 백업 엔진)을 내린다. 네이티브 화면은 DOM 위에 그려져 덮개를 가린다(GPT 검수 GA3) */
  const nativeCovered = () => { try { return core.moonUp?.() === true || view?.coversNative?.() === true; } catch { return false; } };
  /* 설정 방의 PC 쪽 다리(설계 1.3절 표). 없는 칸은 그 줄을 세우지 않는다. 옛 설정 화면으로 가는 길은 이제 없다(설계 9.2) */
  const roomPart = (name, keys) => { const v = core.roomOptions[name]; return v && typeof v === 'object' && keys.every(k => typeof v[k] === 'function') ? v : null; };

  // 다른 조각이 부르는 이름
  Object.assign(core, {
    SETTINGS_BACKUP_INSTALL_MS, SETTINGS_BACKUP_FEED_MS, rsi, officeOwn, FEATURE_TODO, feats, feedback, extraBooted, TODAY_NOTE,
    CUSTOM_MENU_SHOWN, freshCustomMenu, freshSweep, sweepSeqs, officeRefresh, officeRefreshFail, pcAuditState, enteredKind, sol, embeds,
    slotOf, embedOff, BACKUP_ALONE_FOR, nativeCovered,
  });

  // 다리를 잇고 하위 화면이나 조종기를 세우는 문장. 모든 조각의 이름이 실린 뒤 원래 차례로 돈다
  return function init() {
    /* 솔리오 「사무실」(사무실 구현설계 11절). 판은 읽기 프로그램처럼 읽고(reads.office), 방의 동작과 화면 상태는 office-room.mjs가 가진다.
     * 방이 보이는 동안 기록 살피기를 켜고(watch), 분 글은 15초마다 다시 쓴다. 솔리오가 보이는 동안은 1분마다와 바뀜 알림 때 다시 읽어 오브제의 느낌표를 맞춘다 */
    /* 솔리오 신규 4기능(12-04): 회원 설정(보고 스타일 · 실행 권한 · 기능별 첫 진입 안내)의 문지기와 AI 협업 흐름 지도. 계정은 readScenes가 맞춘다 */
    core.prefsApi = options.solioPrefs && typeof options.solioPrefs.snapshot === 'function' ? options.solioPrefs : null;
    core.tour = createFeatureTourGate({ api: core.prefsApi, changed: () => { if (!core.disposed) core.render(); } });
    core.wfMap = createWorkflowMap({ api: options.solioWorkflow && typeof options.solioWorkflow.snapshot === 'function' ? options.solioWorkflow : null, changed: () => { if (!core.disposed) core.render(); } });
    core.rulesApi = options.officeRules && typeof options.officeRules.snapshot === 'function' ? options.officeRules : null;
    // 솔리오 「커뮤니티」(12-05): 직원 규칙의 「커뮤니티에 공유」가 가림 미리 보기 뒤 올리고, 「커뮤니티에서 보기」는 화면의 커뮤니티 방을 그 글로 연다
    core.communityApi = options.solioCommunity && typeof options.solioCommunity.createPost === 'function' ? options.solioCommunity : null;
    core.office = createOfficeRoom({ api: readApi.office, rulesApi: core.rulesApi, tour: core.tour, communityApi: core.communityApi, openCommunity: postId => view?.openCommunity?.(postId) ?? false, snapshot: () => officeOwn(core.reads.office.result), reread: () => core.syncRead('office', { again: true }), changed: () => core.render(), hidden: () => core.isHidden(), todoDone: () => (core.reads.office.account ? core.todoMemo(core.reads.office.account).done : null) });
    try { const o = core.rulesApi?.onChanged?.(() => { if (!core.disposed) core.office.rulesChanged(); }); core.rulesOff = typeof o === 'function' ? o : null; } catch { core.rulesOff = null; }

    core.machine = createPortalStateMachine({
      status: options.initialState?.status ?? 'restoring',
      generation: options.initialState?.generation,
      accountKey: options.initialState?.accountKey,
      errorMessage: options.initialState?.errorMessage,
      retryable: options.initialState?.retryable,
      // 웹 얼굴의 bypass(바로 들어온 채 시작)는 PC 호스트가 보내지 않는다. 받아도 늘 구에서 시작해 계정 확인을 거친다(검수 A2)
    });
    core.hostReducedMotion = options.initialState?.reducedMotion === true;

    core.agendaChangeOff = core.getAgendaApi()
      ? subscribeChiefAgendaChanged(options.solioChief, () => { if (!core.disposed) core.refreshAgendaToday(); })
      : null;
    /* 오늘 한 목록(docs/SHIFT/솔리오_오늘_한목록_구현설계_20261215.md). 고른 줄, 장부, 폼, 알림은 조정기(solio-today-list-ctl.mjs)가 쥐고,
       원천별 동작은 여기서 지금 있는 길로 잇는다. 새 기능은 이 표에 칸을 더하지 않고 목록 모듈의 원천에서 줄을 낸다(6-1) */
    core.listCtl = createTodayListCtl({
      now, setTimer, clearTimer, render: () => core.render(), account: () => core.extraAccount(), toastMs: () => core.deckCtl.toastMs(),
      store: { get: key => readStorage(storage, key), set: (key, value) => writeStorage(storage, key, value) },
      run: {
        queue: (key, id, still) => core.queueAct(key, id, still), queueDone: (key, on) => core.listQueueDone(key, on), finished: rec => { core.todo.flash += 1; core.deckCtl.finished(rec); }, passed: () => core.deckCtl.passed(), undone: rec => core.deckCtl.undone(rec), shown: id => core.deckCtl.pick(id),
        fix: (p, tell) => core.todayFixAct(p, tell), open: run => core.todayRunAct(run), ops: (run, still) => core.opsListAct(run, still), collect: (args, still) => core.collectSourceAct(args, still), agenda: (p, still) => core.agendaAct(p, still),
        bot: (p, still) => core.botAct(p, still), std: (p, still) => core.stdAct(p, still), reply: p => core.replyCtl.local(p), replyField: (name, value) => core.replyCtl.field(name, value),
        canonSave: (p, still) => core.canonSaveAct(p, still), firstrun: () => core.firstrunShow(), sweep: () => core.runTodaySweep(),
        tax: (p, still) => core.taxCtl.act(p, still), field: (key, value) => core.taxCtl.field(key, value), drop: files => core.taxCtl.drop(files),
        reread: () => core.listReread(), time: () => core.oneclickRun({ kind: 'aside', key: 'settings', focus: 'today' }), ask: choice => core.todaySchedule.ask(choice),
      },
    });
    /* 내 가게의 요금제와 크레딧(2단계 설계 10장). 서버 상태와 돈 일의 차례는 본체(solio-plan.cjs)가, 펼침과 확인 기다림은 이 조종기가 쥔다.
       오늘 목록의 돈 줄 셋도 이 조종기가 낸다. shopReveal: 오늘 목록에서 「내 가게에서 보기」로 왔을 때 한 번 올려 보일 구역 */
    core.planCtl = createPlanCtl({ api: options.solioPlan && typeof options.solioPlan.snapshot === 'function' ? options.solioPlan : null,
      account: () => core.extraAccount() || '', render: () => core.render(), now });
    core.planCtl.start();
    /* 가게 장부(2026-12-19). 파일 읽기와 계산, 저장은 본체(solio-tax-desktop.cjs)가 하고, 오늘의 줄과 장부 자리, 내 가게의 두 구역은 이 조종기가 낸다.
       ledgerFrom: 장부를 연 자리. 「‹ 오늘」이나 「‹ 내 가게」로 돌아간다 */
    core.ledgerFrom = 'oneclick';
    core.taxCtl = createTaxCtl({ api: options.solioTax && typeof options.solioTax.snapshot === 'function' ? options.solioTax : null,
      account: () => core.extraAccount() || '', render: () => core.render(), now, setTimer, clearTimer, copy: text => { void view?.copyText?.(text); }, openBook: () => core.roomGo(LEDGER) === true, openDay: row => core.listCtl.select(row) && core.roomGo('oneclick') === true });
    core.taxCtl.start();
    /* 내 가게의 맡기기(3단계 설계 10장). 의뢰와 맡아 둔 크레딧은 회사 서버가, 요청 번호는 본체(solio-hand.cjs)가, 펼침과 확인 기다림은 이 조종기가 쥔다.
       요청서는 내 가게 정보로 짓고(handCanon), 오늘 목록의 맡기기 줄은 요금제 돈 줄과 함께 낸다.
       맡기거나 거두어 지갑이 움직이면 요금제 구역의 크레딧도 서버에 새로 묻는다(두 구역의 수가 어긋나지 않게) */
    core.handCtl = createHandCtl({ api: options.solioHand && typeof options.solioHand.snapshot === 'function' ? options.solioHand : null,
      account: () => core.extraAccount() || '', canon: () => core.handCanon(), render: () => core.render(), spent: () => { void core.planCtl.read({ fresh: true }); }, now });
    core.handCtl.start();
    if (options.solioHand && typeof options.solioHand.snapshot === 'function' && typeof options.solioPlan?.onChanged === 'function') {
      try { const off = options.solioPlan.onChanged(() => { void core.handCtl.read({ fresh: true }); }); core.handPlanOff = typeof off === 'function' ? off : null; } catch { core.handPlanOff = null; }
    }
    core.customMenuCache = freshCustomMenu();
    core.sweeps = { checkup: freshSweep(), office: freshSweep() };
    /* PC 보안과 시작 앱 진단 판(options.pcAudit). 원클릭 콕핏 01 줄이 읽는다. 계정이 바뀌면 비운다 */
    core.pcAuditApi = options.pcAudit && typeof options.pcAudit.snapshot === 'function' ? options.pcAudit : null;
    /* 점검실 · 사무실 원클릭(2026-12-07)의 다리: 본체 점검(AI 도구와 PC 위생, 사무실 최신화), 명세와 영수증 대조, 결제 비서. std는 솔리오 표준의 기능 모두를 부르는 다리 하나다(solio-std-bridge.mjs) */
    core.inspectApi = options.oneclickInspect && typeof options.oneclickInspect.snapshot === 'function' ? options.oneclickInspect : null;
    core.std = options.std || null;
    core.cardApi = options.cardReconciliation && typeof options.cardReconciliation.status === 'function' ? options.cardReconciliation : null;
    core.billingApi = options.billingAssistant && typeof options.billingAssistant.snapshot === 'function' ? options.billingAssistant : null;
    /* 명세로 붙은 제품의 방(room-registry.mjs). 방이 스스로 닫히면 그 자리의 잠금을 푼다 */
    core.productRooms = createRoomRegistry({ ...(options.productRooms || {}), bridge: () => options.productBridges || null,
      onClosed: slot => { if (slot === 'overlay') { core.overlayAs = ''; core.overlayKey = null; } else if (slot === 'talk') { core.talkAs = ''; core.talkKey = null; } if (!core.disposed) core.render(); } });
    // 이어 하기 화면은 0단계에 꺼져 있다(relay-ui.mjs의 RELAY_UI_ON)
    core.relayUi = createRelayUi({ bridge: () => options.productBridges?.relay || null });

    // 구의 움직임은 한 줄로 차례를 지킨다. 계정이 바뀌거나 묻는 화면으로 돌아가면 orbGen을 올려 남은 움직임을 버린다
    core.chain = Promise.resolve();
    core.returning = readStorage(storage, ORB_RETURNING_KEY) === '1';
    // 솔리오 「방문자 분석」과 「계정 건강」의 자료. 프로그램마다 따로 두고, 계정마다 따로 읽고, 계정이 바뀌면 앞 계정이 받은 답을 버린다
    // (사이트방문 설계 6절, 계정건강 PC앱_구현설계 10절). 요약은 바뀜 알림이 없어 솔리오에 들어올 때와 그 프로그램을 열 때 읽는다
    core.reads = Object.fromEntries(READ_KEYS.map(key => [key, { account: undefined, result: null, seq: 0, loading: false, forceFeed: false, done: false, retried: false, timer: null }]));
    for (const [name, given] of [['pulse', options.embed], ['workspace', options.workspaceEmbed]]) if (given && typeof given.place === 'function') embeds[name] = { embed: given, open: false, closing: false, sent: '' };
    core.embed = embeds.pulse?.embed || null;
    // 본체의 단축 동작. 지금은 트레이 줄이 보내는 {type:'open-space', space:'workspace'} 하나만 받는다(4단계 구현 설계 3.5)
    if (typeof options.onDesktopAction === 'function') {
      try { const off = options.onDesktopAction(action => { if (action && typeof action === 'object' && action.type === 'open-space' && slotOf(action.space)) core.openFromMain(action.space); else if (action && typeof action === 'object' && action.type === 'open-backup') core.openBackupFromMain(action.topic); else if (action && typeof action === 'object' && action.type === 'fill-store') core.fillStoreFromMain(action.quote); else if (action && typeof action === 'object' && action.type === 'open-reply') core.openReplyFromMain(action.card); else if (action && typeof action === 'object' && action.type === 'command-menu') core.openPaletteFromMain(); }); if (typeof off === 'function') embedOff.push(off); } catch { /* 본체 알림 없이도 연다 */ }
    }
    if (typeof options.solioBackup?.onChanged === 'function') {
      try {
        const off = options.solioBackup.onChanged(value => {
          if (core.disposed) return;
          if (value && value.type === 'focus-band') { view.focusBackupBack?.(); return; }
          core.syncRead('backup', { again: true });
        });
        if (typeof off === 'function') embedOff.push(off);
      } catch { /* 알림 없이도 주기 읽기로 따라간다 */ }
    }
    /* 사업계획서 판이 바뀌면(심사를 마침, 고른 문장, 받은 파일) 다시 읽어 「한 번에 처리」 줄을 맞춘다. 솔리오 밖이면 돌아올 때 읽게 읽은 표시만 지운다 */
    if (typeof options.solioBizplan?.onChanged === 'function') {
      try {
        const off = options.solioBizplan.onChanged(() => { if (core.disposed) return; core.reads.bizplan.done = false; core.syncRead('bizplan', { again: true }); });
        if (typeof off === 'function') embedOff.push(off);
      } catch { /* 알림 없이도 솔리오에 들어올 때와 방을 열 때 읽는다 */ }
    }
    for (const [name, slot] of Object.entries(embeds)) {
      const bridge = slot.embed;
      try { const off = bridge.onChanged?.(value => core.onEmbedChange(name, value)); if (typeof off === 'function') embedOff.push(off); } catch { /* 본체 알림 없이도 연다 */ }
      try { const off = bridge.onEvent?.(value => core.onEmbedEvent(name, value)); if (typeof off === 'function') embedOff.push(off); } catch { /* 같다 */ }
      if (name === 'workspace') { try { const off = bridge.onShareAsk?.(value => core.onShareAsk(value)); if (typeof off === 'function') embedOff.push(off); } catch { /* 같다 */ } }
      try { void Promise.resolve(bridge.state?.()).then(value => { if (value && typeof value === 'object') core.onEmbedChange(name, value); }).catch(() => {}); } catch { /* 같다 */ }
    }
    core.roomOptions = options.rooms && typeof options.rooms === 'object' ? options.rooms : {};
    core.accountAdapter = core.roomOptions.account && typeof core.roomOptions.account.request === 'function' && typeof core.roomOptions.account.identity === 'function' ? core.roomOptions.account : null;
    /* 「처음 안내」의 이 PC 단계가 읽는 내 PC 진단 값(설정 방의 판과 같은 다리) */
    core.pcBridge = roomPart('pcProfile', ['snapshot']);
    core.rooms = createOrbRooms({
      subs,
      tour: core.tour,
      accountKey: () => { const s = core.machine.read(); return core.memberShown(s) ? s.accountKey || null : null; },
      account: core.accountAdapter,
      // 「이 PC의 자료」 지우기 다리. 없는 본체에서는 그 줄을 세우지 않는다
      dataWipe: roomPart('dataWipe', ['member', 'compartment']),
      pc: {
        // 설정 방의 「보고 스타일과 실행 권한」과 「기능별 처음 안내」 줄
        solioPrefs: core.prefsApi,
        // 설정 방의 「오늘 점검」 줄(매일 정한 시각 점검, 메뉴 정리 2단계 2절). 그릴 때마다 부르므로 늦게 묶는다
        todaySchedule: { read: () => core.todaySchedule.read(), set: patch => core.todaySchedule.set(patch) },
        // 설정 방의 「복사한 글 알아서 넣기」 줄(solio-copy-turn.mjs). 가게 업무를 쓸 수 없는 계정에는 서지 않는다
        copyAsk: { read: () => (core.getOpsApi() && core.opsStatus !== 'off' ? { on: core.copyTurn.on } : null), set: on => core.copyTurn.set(on) },
        desktop: roomPart('desktop', ['get', 'update']),
        drafts: roomPart('drafts', ['status', 'set']),
        chatgpt: roomPart('chatgpt', ['status', 'connect', 'cancel', 'disconnect']),
        notices: roomPart('notices', ['get', 'set']),
        // 플레저 PC 알림 켜고 끄기(PC 0.5.0 설계 4.5 R7). 옛 설정 화면에만 있던 칸이다
        care: roomPart('care', ['status', 'configure']),
        updates: roomPart('updates', ['status', 'check', 'download', 'install']),
        // 「이 PC에 이렇게 맞췄습니다」 판(PC 진단 설계 5.2). 본체 pc-profile.cjs가 잰 값을 읽고 다시 재게 한다
        pcProfile: roomPart('pcProfile', ['snapshot', 'again', 'seen', 'openStorage']),
        environment: typeof core.roomOptions.environment === 'function' ? () => core.roomOptions.environment() : null,
        copyDiagnostics: typeof core.roomOptions.copyDiagnostics === 'function' ? () => core.roomOptions.copyDiagnostics() : null,
        // 설정 → 업데이트에서 자동 백업 엔진도 함께 올린다(2026-12-06). 솔리오 밖(PULSE · Workspace)에서 연 설정에서도 동작하고, 본체가 로그인 계정을 다시 확인한다
        backupUpdate: () => {
          if (!readApi.backup || typeof readApi.backup.update !== 'function') return Promise.resolve({ ok: false, code: 'NOT_AVAILABLE', notice: '' });
          const call = core.backupAction('backup-update', '', { anywhere: true, anySpace: true });
          return Promise.resolve(call === false ? { ok: false } : call).then(res => ({ ok: res?.ok === true, code: res?.code || null, notice: backupActionNotice(res) }));
        },
        // 「지금 확인」: 백업 피드를 10분 쉼 없이 새로 읽어 지금 계정의 판에만 넣는다(syncRead의 seq 경합 방어를 그대로 쓴다)
        backupRefresh: () => { core.settingsBackupFeedWait = null; return core.syncRead('backup', { again: true, anywhere: true, force: true, forceFeed: true }); },
        backupRefreshing: () => isBackupForceRefreshing(),
        // 한 번에 업데이트(2026-12-07)가 자동 백업의 끝을 보는 판. 지금 보이는 회원 계정의 스냅숏만 준다
        getBackup: () => { const s = core.machine.read(); return core.memberShown(s) && s.accountKey && core.reads.backup.account === s.accountKey ? core.reads.backup.result : null; },
        // 한 번에 업데이트의 10분 시계가 실패로 정하기 전에 한 번 강제로 읽는다. 피드는 새로 받지 않고 엔진 판과 update.phase만 본다(Fable solio-unified-update-v4-20261207 F2)
        readBackup: () => core.syncRead('backup', { again: true, anywhere: true, force: true }),
      },
      now,
      setTimer,
      clearTimer,
      getOwner: () => { const s = core.machine?.read?.(); return s && core.memberShown(s) && s.accountKey ? s.accountKey : null; },
      snapshot: () => sol.snapshot,
      accept: snap => { if (core.disposed || !snap || snap.ok === false) return; core.acceptSnapshot(snap); sol.error = null; core.render(); },
      reread: () => { void core.reread(); },
      copyText: text => view.copyText?.(text),
      changed: () => core.render(),
      sentence: faceSentence,
      confirmLeave: typeof core.roomOptions.confirmLeave === 'function' ? () => core.roomOptions.confirmLeave() : null,
      signOut: () => { if (!core.disposed) void options.onSignOut?.(); },
      openOld: () => core.openLegacy('account'),
    });
    try { core.roomOptions.bind?.({ accountChanged: () => { if (!core.disposed) core.rooms.accountChanged(); }, flushDrafts: () => { if (!core.disposed) core.office.flushDrafts(); } }); } catch { /* 런처의 일이다 */ }
  };
}
