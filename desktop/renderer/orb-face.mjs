// 검정 구 얼굴의 컨트롤러(PC 클라이언트 1단계). 설계: docs/디자인/플랫폼_클라이언트_검정구_20261116/1단계_구현설계.md 4~14절.
// 이 파일은 DOM을 건드리지 않는다. 단계 기계를 부르고 호스트의 콜백을 부른 뒤, 지금 보일 장면 하나를 화면(view)에 넘긴다.
// 화면은 orb-face-view.mjs가 그리고, Node 시험(desktop/tests/orb-face.test.mjs)은 기록용 가짜 화면으로 이 컨트롤러를 돌린다.
// 실행 번호, 계정 결속 확인, 초대 원문 다루기는 지금 얼굴(portal-entry.mjs)의 규칙을 그대로 옮겨 적었다.
// 그 파일은 웹과 같이 써서 고칠 수 없으므로 일부러 다시 적은 것이다(웹 화면을 다시 지을 때 함께 쓰는 컨트롤러로 뽑아낸다).
import {
  createPortalStateMachine,
  isAuthPendingStatus,
  normalizeAuthStatus,
  normalizePortalWorkspaceDestination,
  normalizePortalWorkspaceState,
  validatePortalInviteInput,
} from './portal-entry-state.mjs';
import { createOpsPanel } from './solio-ops-panel.mjs';
import { solioToday, solioTodayNeedsReread, joinNames } from './solio-today.mjs';
import { PLACES, placeKey, placeOf, placeTabs, placeBar, moreItems, fanPlaces, AXIS_ALIAS, SETUP_ROOMS, SETUP_WINDOWS, SETUP_FIRST, SETUP_DROPPED, SHOP, SOLIO_SEAT, isSolioTask } from './solio-places.mjs';
import { buildShop } from './solio-shop-view.mjs';
import { botFailSay, placeOf as botPlaceOf, BOT_CONSENT, BOT_TEXT } from './solio-bots-model.mjs';
import { callsFailSay, callsJournalRow, CALLS_CONSENT } from './solio-calls-model.mjs';
import { TODAY_CHECKUP_STEPS, TODAY_GROUPS, TODAY_ROW_NAME, todayOfficeSteps, openLabel } from './solio-today-oneclick.mjs';
import { TODAY_SCHEDULE_KEY, TODAY_SCHEDULE_TIMING, normalizeSchedule, shouldAutoRun, noteAutoStart, noteRunDone, justSaid, scheduleLine, clockWords, saveSettings, answerAsk, askWords, nextSlotWords, neverRan, slotOf as todaySlotOf, scheduleLevel, saveLevel, extraDue, noteExtraDone, guardNextAt, guardSlotNextAt, EXTRA_TIMING } from './solio-today-schedule.mjs';
import { safeKey, doneForQueue, joinStates } from './solio-today-list.mjs';
import { createTodayListCtl } from './solio-today-list-ctl.mjs';
import { canonFillOf } from './solio-today-list.mjs';
import { createPlanCtl } from './solio-plan-ctl.mjs';
import { createHandCtl } from './solio-hand-ctl.mjs';
import { officeScene, officeLedgerRead, officeLedgerAdd, OFFICE_KEY, OFFICE_KEEP_MS, VIEW_KEY, viewOf, SAY_MS, BOT_ORDER, isBot, checkBot, collectBot, inboxBot, fullName, lvChangeText, levelOf } from './solio-office-model.mjs';
import { collectTodoItems, collectSetup, collectConsent, collectSourceSay, COLLECT_TEXT, COLLECT_FEATURES } from './solio-collect-model.mjs';
import { solioBrief } from './solio-brief.mjs';
import { booksNotice } from './solio-books.mjs';
import { siteVisitsView, SITE_VISITS_NAME } from './site-visits-model.mjs';
import { snsHealthView, SNS_HEALTH_NAME } from './sns-health-model.mjs';
import { workflowBoardView, WORKFLOW_BOARD_NAME } from './workflow-board-model.mjs';
import { solioBackupView, backupActionNotice, oneClickReady, SOLIO_BACKUP_NAME } from './solio-backup-model.mjs';
import { rsiHealthView, rsiActionNotice, rsiRevertible, parseDecisionArg, RSI_HEALTH_NAME, RSI_ARM_MS } from './rsi-health-model.mjs';
import { createOfficeRoom, OFFICE_NAME, OFFICE_TIMING } from './office-room.mjs';
import { createOrbFaceView } from './orb-face-view.mjs';
import { createOrbRooms, ASIDE_ROOMS } from './orb-rooms.mjs';
import { solioQueue, solioQueueMemoPrune, solioTodoItems, solioTodoAiSay } from './solio-queue.mjs';
import { bizplanTodoItems } from './office-bizplan-model.mjs';
import { ossTodoItems, attachesOss } from './office-oss-model.mjs';
import { competitorsTodoItems, attachesCompetitors, COMPETITORS_FEATURE } from './office-competitors-model.mjs';
import { INBOX_KEY, inboxMemoRead, inboxFacts, inboxStep, inboxRead, inboxRows, inboxScene } from './solio-inbox.mjs';
import { createFeatureTourGate } from './solio-feature-tour.mjs';
import { createWorkflowMap } from './solio-workflow-map-model.mjs';
import { FIRSTRUN_KEY, FIRSTRUN_PLAN_WAIT, firstrunMemoRead, firstrunMemoAfter, firstrunScene, FIRSTRUN_SAVE_FAILED, firstrunTodoItems, firstrunSettingsRow } from './solio-firstrun.mjs';
import { exportSettingsRow } from './solio-export-model.mjs';
import { motifSettingsRow } from './solio-motif-model.mjs';
import { buildOneclickHub, buildOneclickCockpit, buildOfficeCockpit, cockpitAudit, cockpitHygiene, cockpitReclaim, cockpitRuntime, cockpitSubs, AXIS_TABS, CHECKUP_AXIS_PROGS, OFFICE_AXIS_PROGS, OFFICE_ROOM_PROGS, DESIGN_AXIS_PROGS, STATUS_ROOM, STATUS_CELLS, axisRoomOf, SUBNAV_LABEL, SWEEP_STEPS } from './solio-oneclick-hub.mjs';
import { createRoomRegistry, readAuthKey, sameAuthKey } from './room-registry.mjs';
import { createRelayUi } from './relay-ui.mjs';
import { attachesContests, CONTESTS_FEATURE } from './office-contests-model.mjs';
import { buildCustomMenuScene, customSubnavOf, customMenuFanDesc, customMenuItem, normalizeCustomMenu, toggleCustomMenuItem, moveCustomMenuItem, reorderCustomMenuItem, removeCustomMenuItem, clearCustomMenu, CUSTOM_MENU_ERROR } from './solio-custom-menu.mjs';
import { attachesAutoReply, REPLY_FEATURE, replyPending } from './office-auto-reply-model.mjs';
import { consumeChiefAgendaOpen, requestChiefAgendaOpen, subscribeChiefAgendaChanged } from './solio-agenda-view.mjs';

/* 구 위의 자리(places)와 점 로고(signature)를 켜고 끄는 값. 하나를 false로 바꾸면 그 모양이 빠진다(설계 12절) */
/* eyes: 구의 점 눈(유호님 11-17 「점눈으로 하자」, 결정 표 11-16 「구에 눈을 넣는다」). 끄면 셰이더가 눈을 그리지 않는다 */
export const ORB_LOOK = Object.freeze({ places: true, signature: true, eyes: true });

/* 솔리오 안의 프로그램. 구 옆에 작은 오브제로 놓인다(시안 .rail, 결정 표 11-16). 오브제 줄은 방문자 분석이나 계정 건강을 볼 계정에게만 있다.
 * 그 밖의 계정에게는 줄이 없고 솔리오 화면이 그대로다. 백업은 구독 다음 자리다(11-20 백업·복구 탭 세션). 실제 입구는 유호님 계정에만 있고,
 * 본체가 다른 계정에는 available:false로 답해 오브제도 서지 않는다(src/solio-backup.cjs). 첫 화면(구독 방)에는 백업 줄을 두지 않는다(결정 표 11-16).
 * 계정 건강은 방문자 분석 다음이다(계정건강 PC앱_구현설계 10절). 두 프로그램은 요약 파일이 따로라 한쪽만 보일 수 있다 */
export const SOLIO_PROGRAMS = Object.freeze([
  Object.freeze({ key: 'subs', label: '구독' }),
  Object.freeze({ key: 'backup', label: SOLIO_BACKUP_NAME }),
  Object.freeze({ key: 'visits', label: SITE_VISITS_NAME }),
  Object.freeze({ key: 'health', label: SNS_HEALTH_NAME }),
  // 시스템 건강(12-02)은 계정 건강 다음이다. 같은 볼 계정 목록을 쓰는 회사 운영 화면이고, 본체가 볼 계정에만 available:true로 답한다(src/rsi-health.cjs)
  Object.freeze({ key: 'rsi', label: RSI_HEALTH_NAME }),
  // 사무실은 계정 건강과 시스템 건강 다음이다(사무실 구현설계 11.1). 본체가 볼 계정에만 available:true로 답한다
  Object.freeze({ key: 'office', label: OFFICE_NAME }),
  // 워크플로우는 사무실 다음이다(12-02). 본체가 볼 계정이고 이 PC에 계기판 파일이 있을 때만 available:true로 답한다(src/workflow-board.cjs)
  Object.freeze({ key: 'workflows', label: WORKFLOW_BOARD_NAME }),
]);
/* 이 PC의 요약 한 장을 읽어 보이는 프로그램(읽기 프로그램). 오브제 줄은 이 가운데 하나라도 보이면 선다 */
const READ_PROGRAMS = Object.freeze(['visits', 'health', 'backup', 'office', 'workflows', 'rsi']);
const READ_VIEW = Object.freeze({ visits: siteVisitsView, health: snsHealthView, backup: solioBackupView, workflows: workflowBoardView, rsi: rsiHealthView });
/* 읽기 프로그램에 더해 같은 길(계정마다 · 늦은 답 버림)로 읽는 판. 사업계획서 원클릭 판은 오브제가 아니라 「한 번에 처리」 줄과 「SOLIO ⌄」의 방에 쓴다 */
const READ_KEYS = Object.freeze([...READ_PROGRAMS, 'bizplan']);
/* 사업계획서 판이 이 계정에 없다는 답(본체 main.cjs solioBizplanCall, 방 solio-bizplan-room.mjs). 못 읽음이 아니라 없는 방으로 센다 */
const BIZPLAN_NONE = Object.freeze(['NOT_ALLOWED', 'LAUNCHER_ONLY', 'NOT_AVAILABLE']);
/* 백업 방이 보이는 동안 다시 읽는 간격(ms). 설치가 도는 동안은 짧게, 아니면 엔진이 상태를 쓰는 주기에 맞춘다 */
const BACKUP_POLL = Object.freeze({ busy: 2000, idle: 15000 });
/* 카드에서 누른 시작을 따라가는 시간(ms). 받기 · 관리자 확인 · 설치를 넉넉히 덮고, 그 뒤 열린 화면으로는 끌고 가지 않는다 */
const BACKUP_START_FOLLOW = 30 * 60000;

/* 움직임의 길이(ms). 시안 검정구.html의 값이다 */
export const ORB_TIMING = Object.freeze({
  introDelay: Object.freeze({ first: 520, back: 300 }),
  intro: Object.freeze({ first: 2400, back: 1150 }),
  /* 드러남이 시작된 때부터 잰 눈의 때. 빛이 자리를 잡을 즈음 잠든 눈이 떠오르고, 곧 눈을 뜬다(시안 boot). 시작 창(startup-update.mjs의 ORB_BOOT)과 같아야 한다 */
  eyesAsleep: Object.freeze({ first: 2220, back: 900 }),
  eyesWake: Object.freeze({ first: 3300, back: 1200 }),
  askWait: 1350,
  zoom: 1750,
  toAsk: 1200,
  dive: 1250,
  diveQuick: 1050,
  sw: 760,
  swClose: 620,
  /* 구 곁의 펼침(2단계 첫 조각, 시안 openFan · closeFan) */
  fan: 440,
  fanClose: 380,
  busyRetry: 1000,
  authRecheck: 30000,
  authRecheckTimes: 4,
  clock: 60000,
});

/* 두 원클릭의 「한 번에 점검」과 「한 번에 최신화」(2026-12-07 설계 0절 P1-2 · P1-10): 단계 사이의 최소 간격(움직임이 켜져 있을 때)과 단계마다 기다리는 끝(ms).
   게이지가 튀지 않고 줄 수만큼 고르게 차오르게 한다. 움직임 줄이기면 간격 없이 잇는다.
   점검실은 pc · backup · ai · runtime · update, 사무실은 todo · sns · site · biz · rsi다. SNS와 시스템 건강은 이 PC에서 새로 재므로 넉넉히 기다리고,
   그 안에 끝나지 않으면 「최신화 중」으로 남겼다가 끝난 알림이 오면 경고를 걷는다 */
export const SWEEP_TIMING = Object.freeze({ gap: 550, pc: 12000, ai: 12000, runtime: 12000, update: 10000, backup: 12000, todo: 10000, sns: 20000, site: 12000, biz: 12000, rsi: 20000 });

/* 이 PC에서 한 번이라도 로그인해 들어온 적이 있으면 다시 켤 때의 짧은 길을 쓴다. 움직임의 길이만 정하고 로그인 판단에는 쓰지 않는다 */
export const ORB_RETURNING_KEY = 'synk.orb.returning';
/* 「한 번에 처리」의 「나중에」 · 「보냈어요」 기록. 계정마다 이 PC에만 둔다(solio-queue.mjs solioQueueMemoPrune) */
export const SOLIO_TODO_KEY = 'synk.solio.todo.';
/* 「커스텀」 축(2026-12-07)에서 손님이 고른 방과 도구의 차례. 계정마다 이 PC에도 둔다. 정본은 회원 설정(solioPrefs의 customMenu)이고, 그 값이 아직 없으면(null) 이 기록을 쓴다 */
export const SOLIO_CUSTOM_MENU_KEY = 'synk.solio.custom-menu.';

const SPACE_OF_DEST = Object.freeze({ '/': 'workspace', '/pulse-app/': 'pulse' });
const DEST_OF_SPACE = Object.freeze({ workspace: '/', pulse: '/pulse-app/' });
const SPACE_LABEL = Object.freeze({ solio: 'SOLIO', workspace: 'WORKSPACE', pulse: 'PULSE' });
const SPACE_DESC = Object.freeze({ solio: '혼자 하는 사업의 도구', workspace: '팀이 함께 일하는 곳', pulse: '고객과 함께 만드는 곳' });
/* 2026-12-08 유호님 확정(A1): 일반 솔리오 고객의 공간 메뉴에는 SOLIO만 두고 PATH 외부 링크는 웹(synk.im) 안내로 분리한다.
 * WORKSPACE와 PULSE는 해당 SYNK ID에 실제 권한·초대가 배정된 계정에만 기존처럼 노출한다 */
const EXTERNAL_SPACES = Object.freeze([]);
/* 띠의 닫기 글에 쓰는 공간 이름(「PULSE 닫기」, 「Workspace 닫기」) */
const SPACE_NAME = Object.freeze({ workspace: 'Workspace', pulse: 'PULSE' });
const SPACE_ROOM = Object.freeze({
  // Workspace도 창 안에서 열린다(4단계). 열린 동안 방은 비고 뷰가 덮는다. 이 글은 Workspace가 닫혔을 때의 방이다
  workspace: Object.freeze({ say: 'Workspace가 닫혔습니다.', then: '저장하지 않은 내용은 남지 않았을 수 있습니다. 다시 열면 첫 화면부터 엽니다.' }),
  // PULSE는 창 안에서 열린다(3단계). 열린 동안 방은 비고 뷰가 덮는다. 이 글은 PULSE가 닫혔을 때(뷰 프로세스가 사라지는 따위)의 방이다
  pulse: Object.freeze({ say: 'PULSE가 닫혔습니다.', then: '저장하지 않은 내용은 남지 않았을 수 있습니다. 다시 열면 첫 화면부터 엽니다.' }),
});
/* 본체가 그 공간의 뷰 자리를 주지 않은 실행(뷰 다리가 없는 화면)에서는 공간이 따로 열린 창이다. 그때의 방 글이다 */
const SPACE_ROOM_OUTSIDE = Object.freeze({
  workspace: Object.freeze({ say: 'Workspace를 열었습니다.', then: '따로 열린 Workspace 창에서 이어 가 주세요.' }),
  // 0.5.2 사무실 화면 검수 FA3: 뷰 다리 없이 PULSE를 바깥 창으로 연 직후 「PULSE가 닫혔습니다」라고 말하지 않는다
  pulse: Object.freeze({ say: 'PULSE를 열었습니다.', then: '따로 열린 PULSE 창에서 이어 가 주세요.' }),
});
const SIX_HOURS = 6 * 3600e3;
/* 창 안의 공간(PULSE, Workspace)이 열린 동안 맨 위 띠의 높이(CSS px). orb-face.css의 data-orb-band 규칙과 같은 값이다(3단계 구현 설계 4.1) */
export const PULSE_BAND = 56;

const trimmed = value => (typeof value === 'string' && value.trim() ? value.trim() : '');

/* 호스트와 본체가 보내는 까닭 글은 옛 얼굴의 「-어요」 말씨다. 새 얼굴의 「-습니다」 문장에 맞춰 끝만 바꾼다.
 * 받침이 ㅆ(했 · 었 · 났 · 있), ㅄ(없), ㄶ(않), ㅀ(싫)인 글자 뒤의 「-어요 · -아요」, 「-예요 · -이에요」, 「돼요」, 「해요」만 바꾸고,
 * 「주세요」 같은 부탁과 모르는 꼴은 그대로 둔다 */
// 펼침에 두는 배정 조회 까닭 한 줄(PC 검수 F1). 호스트의 옛 고르기 화면 글은 「아래 단추」 같은 옛 화면을 가리키므로 쓰지 않는다.
// 새 얼굴의 말씨(「-습니다」)를 따른다 — 같은 펼침의 오류 줄과 한 화면에 선다(사무실 검수 FA1이 짚음)
export function assignmentCheckLead(check) {
  if (check?.status === 'partial') return '회사 공간 가운데 일부를 확인하지 못했습니다.';
  if (check?.status === 'account_mismatch') return '회사 공간이 다른 계정으로 로그인되어 있어 확인하지 못했습니다.';
  // 회사 서버가 이 로그인을 받지 않았다(401 AUTH_REQUIRED · 403 ACCOUNT_UNAVAILABLE). 다시 확인해도 같으니 다시 로그인하라고 말한다(0.5.4 후보 Fable F1).
  // 403은 활성이 아닌 계정에도 오므로 「만료」라고 단정하지 않는다(pc-fan-followups Fable F1)
  if (check?.status === 'login_required') return '회사 공간에서 이 로그인을 확인하지 못했습니다. 로그아웃한 뒤 다시 로그인해 주세요.';
  return '회사 공간 배정을 확인하지 못했습니다.';
}

export function faceSentence(value) {
  const text = trimmed(value);
  if (!text) return '';
  return text
    .replace(/([가-힣])[어아]요(?=$|[\s.!?,)」])/g, (whole, syllable) => {
      const jong = (syllable.charCodeAt(0) - 0xAC00) % 28;
      return jong === 20 || jong === 18 || jong === 6 || jong === 15 ? `${syllable}습니다` : whole;
    })
    .replace(/([가-힣])(?:이에요|예요)(?=$|[\s.!?,)」])/g, '$1입니다')
    .replace(/아니에요(?=$|[\s.!?,)」])/g, '아닙니다')
    .replace(/돼요(?=$|[\s.!?,)」])/g, '됩니다')
    .replace(/달라요(?=$|[\s.!?,)」])/g, '다릅니다')
    // 「해요」는 앞 글자와 상관없이 「합니다」다(필요해요, 확인해요, 못해요). 「-어요」 화면이 섞이지 않게 한다(0.4.95 원천 후보 검수 F3)
    .replace(/(^|\s|[가-힣])해요(?=$|[\s.!?,)」])/g, '$1합니다');
}
/* 로그인 설정이 없는 판의 까닭 한 줄. 화면이 「로그인 설정을 찾지 못했습니다.」를 먼저 쓰므로 같은 뜻의 첫 문장은 뺀다 */
export function unconfiguredReason(value) {
  const rest = faceSentence(value).replace(/^로그인 설정을 찾지 못[^.!?]*[.!?]\s*/, '').trim();
  return rest || 'synk.im에서 PC 앱을 다시 받아 설치해 주세요.';
}

/* 초대 오류 글에 넣었던 원문이 들어 있으면 그 글을 쓰지 않는다(지금 얼굴의 sanitizeInviteFeedback과 같다) */
export function sanitizeInviteFeedback(message, rawValue, normalizedValue) {
  const text = trimmed(message);
  if (!text) return '';
  const raw = typeof rawValue === 'string' ? rawValue.trim() : '';
  if (raw && text.includes(raw)) return '';
  if (typeof normalizedValue === 'string' && normalizedValue && text.includes(normalizedValue)) return '';
  const hashIdx = typeof normalizedValue === 'string' ? normalizedValue.indexOf('#invite=') : -1;
  if (hashIdx !== -1) {
    const tokenPart = normalizedValue.slice(hashIdx + '#invite='.length);
    if (tokenPart && text.includes(tokenPart)) return '';
  }
  return faceSentence(text);
}

/* 공간 고르기(진입) 위의 안내 한 줄. 지금 얼굴의 resolveWorkspaceCopy 뜻을 평범한 문장으로 다시 썼다 */
export function workspaceLead(workspace) {
  const ws = workspace || normalizePortalWorkspaceState({});
  if (ws.status === 'resolved') return ws.destinations.length > 1 ? '' : '들어갈 공간을 골라 주세요.';
  if (ws.status === 'partial') {
    const pulseMissing = ws.unavailable.includes('pulse') && !ws.unavailable.includes('workspace');
    const workspaceMissing = ws.unavailable.includes('workspace') && !ws.unavailable.includes('pulse');
    if (pulseMissing && ws.destinations.includes('/')) return 'PULSE 연결은 아직 확인하지 못했습니다. 확인된 Workspace로 먼저 들어가거나 다시 확인할 수 있습니다.';
    if (workspaceMissing && ws.destinations.includes('/pulse-app/')) return 'Workspace 연결은 아직 확인하지 못했습니다. 확인된 PULSE로 먼저 들어가거나 다시 확인할 수 있습니다.';
    return '일부 공간의 연결을 아직 확인하지 못했습니다. 잠시 뒤 다시 확인해 주세요.';
  }
  if (ws.status === 'login_required') return '열린 창에서 회사 공간 로그인을 마쳐 주세요. 로그인을 마치면 이 화면이 저절로 바뀝니다.';
  if (ws.status === 'account_mismatch') return '열린 작업 공간의 계정이 지금 로그인한 계정과 다릅니다. 같은 계정으로 맞춘 뒤 다시 확인해 주세요.';
  if (ws.status === 'popup_blocked') return '새 창 열기가 막혀 연결된 공간을 아직 확인하지 못했습니다. 아래 단추로 확인 창을 열어 주세요.';
  return faceSentence(ws.message) || '지금은 공간 연결을 확인하지 못했습니다. 잠시 뒤 다시 확인해 주세요.';
}

function readStorage(storage, key) { try { return storage?.getItem?.(key) ?? null; } catch { return null; } }
/* 적었으면 true. 저장소가 없거나 막혀도 흐름은 그대로이고, 적지 못한 것을 말해야 하는 곳(오늘 목록의 끝낸 표시)만 답을 본다 */
function writeStorage(storage, key, value) { try { if (!storage || typeof storage.setItem !== 'function') return false; if (value === null) storage.removeItem?.(key); else storage.setItem(key, value); return true; } catch { return false; } }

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
  let backupPoll = null, backupPollMs = 0, backupNotice = null, settingsBackupInstall = null, settingsBackupFeedWait = null;
  const SETTINGS_BACKUP_INSTALL_MS = 10 * 60000, SETTINGS_BACKUP_FEED_MS = 60000;
  /* 솔리오 「시스템 건강」 방의 화면 상태. busy: 도는 동작(한 번에 하나), target: 도는 되돌리기의 커밋,
     armed: 「되돌리기」를 한 번 누른 커밋과 그때(RSI_ARM_MS 안에 같은 단추를 한 번 더 눌러야 본체를 부른다), notice: 누른 뒤의 한 줄(10초) */
  const rsi = { busy: '', target: '', armed: null, notice: null, timer: null, token: null };
  /* 솔리오 「사무실」(사무실 구현설계 11절). 판은 읽기 프로그램처럼 읽고(reads.office), 방의 동작과 화면 상태는 office-room.mjs가 가진다.
   * 방이 보이는 동안 기록 살피기를 켜고(watch), 분 글은 15초마다 다시 쓴다. 솔리오가 보이는 동안은 1분마다와 바뀜 알림 때 다시 읽어 오브제의 느낌표를 맞춘다 */
  /* 솔리오 신규 4기능(12-04): 회원 설정(보고 스타일 · 실행 권한 · 기능별 첫 진입 안내)의 문지기와 AI 협업 흐름 지도. 계정은 readScenes가 맞춘다 */
  const prefsApi = options.solioPrefs && typeof options.solioPrefs.snapshot === 'function' ? options.solioPrefs : null;
  const tour = createFeatureTourGate({ api: prefsApi, changed: () => { if (!disposed) render(); } });
  const wfMap = createWorkflowMap({ api: options.solioWorkflow && typeof options.solioWorkflow.snapshot === 'function' ? options.solioWorkflow : null, changed: () => { if (!disposed) render(); } });
  // 워크플로우 방의 두 탭(협업 지도 · 예약 작업 계기판). 고르지 않았으면 지도가 먼저다
  let wfTab = null;
  const rulesApi = options.officeRules && typeof options.officeRules.snapshot === 'function' ? options.officeRules : null;
  // 솔리오 「커뮤니티」(12-05): 직원 규칙의 「커뮤니티에 공유」가 가림 미리 보기 뒤 올리고, 「커뮤니티에서 보기」는 화면의 커뮤니티 방을 그 글로 연다
  const communityApi = options.solioCommunity && typeof options.solioCommunity.createPost === 'function' ? options.solioCommunity : null;
  /* AI 직원 방이 보는 판. 솔리오가 정본으로 모으는 자리(solio)의 업무는 AI 직원의 일이 아니라 빼고 보인다(메뉴 정리 2단계 3-8절).
     같은 판에는 같은 답을 돌려줘 방이 판이 바뀌었다고 여기지 않게 한다 */
  const officeOwnMemo = new WeakMap();
  function officeOwn(res) {
    if (!res || typeof res !== 'object' || !Array.isArray(res.tasking?.tasks) || !res.tasking.tasks.some(isSolioTask)) return res;
    let own = officeOwnMemo.get(res);
    if (!own) { own = { ...res, tasking: { ...res.tasking, tasks: res.tasking.tasks.filter(x => !isSolioTask(x)) } }; officeOwnMemo.set(res, own); }
    return own;
  }
  const office = createOfficeRoom({ api: readApi.office, rulesApi, tour, communityApi, openCommunity: postId => view?.openCommunity?.(postId) ?? false, snapshot: () => officeOwn(reads.office.result), reread: () => syncRead('office', { again: true }), changed: () => render(), hidden: () => isHidden(), todoDone: () => (reads.office.account ? todoMemo(reads.office.account).done : null) });
  let rulesOff = null;
  try { const o = rulesApi?.onChanged?.(() => { if (!disposed) office.rulesChanged(); }); rulesOff = typeof o === 'function' ? o : null; } catch { rulesOff = null; }
  let officeWatching = false, officeKept = false, officeClock = null, officePoll = null, officeChange = null, officeOff = null;
  /* 사무실 기능 줄(오픈소스 조사관)의 할 일. 사무실 판을 받으면 그 기능 줄이 서는 부서마다 기능 판을 한 번 읽어 「한 번에 처리」에 세운다.
     기능 줄은 일 맡기기가 켜진 판(개발판)에서만 서므로 그 판이 아니면 읽지 않는다(office-room.mjs departmentRow와 같은 조건).
     from: 이 기능 판들을 읽은 사무실 판, list: [{ f, id, snap }], failed: 이번에 읽지 못한 기능, wanted: 그 판에서 줄이 서는 기능 → 부서 id들, retry: 손님이 「다시 불러오기」를 눌러 다시 읽는 중, done: 이 계정에서 한 번이라도 다 읽었나 */
  const FEATURE_TODO = Object.freeze([{ feature: 'oss', attaches: attachesOss, items: ossTodoItems }, { feature: COMPETITORS_FEATURE, attaches: attachesCompetitors, items: competitorsTodoItems }]);
  const feats = { account: undefined, from: null, seq: 0, loading: false, list: [], failed: new Set(), wanted: new Map(), retry: false, done: false };

  const machine = createPortalStateMachine({
    status: options.initialState?.status ?? 'restoring',
    generation: options.initialState?.generation,
    accountKey: options.initialState?.accountKey,
    errorMessage: options.initialState?.errorMessage,
    retryable: options.initialState?.retryable,
    // 웹 얼굴의 bypass(바로 들어온 채 시작)는 PC 호스트가 보내지 않는다. 받아도 늘 구에서 시작해 계정 확인을 거친다(검수 A2)
  });

  let disposed = false;
  let busyAction = null;
  let asyncSeq = 0;
  let navigationHoldActive = false;
  let workspaceNeedsRetry = false;
  let hostReducedMotion = options.initialState?.reducedMotion === true;

  // 화면에 보일 글. 장면을 만들 때 읽는다
  let estimateError = '';
  const feedback = { auth: '', note: '', inviteError: '', inviteStatus: '', workspace: '', switch: '' };

  // 들어온 뒤의 상태
  let space = 'solio';
  let prog = 'subs'; // 솔리오 안에서 지금 연 프로그램(SOLIO_PROGRAMS의 key)
  // 사무실 축에서 마지막으로 본 하위 탭(처음은 사무실 원클릭, 설계 0절 P1-1). 머리의 「사무실」을 누르면 이리로 간다
  let officeLast = 'office-oneclick';
  // 「현황」에서 마지막으로 본 칸(health, visits, rsi). 현황 탭을 누르면 이 칸이 서고, 아직 없거나 이제 볼 수 없으면 열려 있는 첫 칸이다
  let statusLast = '';
  // 디자인실 축(2026-12-08)에서 마지막으로 본 하위 탭(처음은 디자인 스튜디오). 머리의 「디자인실」을 누르면 이리로 간다. 계정이 바뀌거나 로그아웃하면 처음으로 돌린다
  let designLast = SETUP_FIRST;
  // 안쪽 방을 연 곳(오늘이나 더 보기). 안쪽 방의 돌아가기가 그리로 간다(한 목록 설계 4-4)
  let roomFrom = 'oneclick';
  // 내 가게 정보 방의 한 자리를 열어 달라고 한 표({ account, token }). 「모은 자료」(collect)나 한 칸(field:<정본 칸>)이고, 방이 새 표를 받으면 그 자리로 초점을 옮긴다
  let designFocus = null, designFocusSeq = 0;
  /* 오늘 회차 한 장(2026-12-13 메뉴 정리 1단계, docs/SHIFT/솔리오_메뉴정리_구현설계_20261213.md 3-2절).
     주 단추 한 번이 점검실 회차와 사무실 회차를 묶음 차례로 잇는다. { id, account, stage: checkup · office · done · aborted,
     checkupSeq, officeSeq, officeSteps(누른 순간 고정), officeStarted, startedAt, doneAt }. 메모리에만 두고 로그아웃과 계정 전환 때 비운다 */
  let todayRun = null, todaySeq = 0;
  /* 점검 봇의 더하는 회차(2026-12-17 사무실 설계 6-2). 오늘 회차와 따로 쥐고, 로그아웃과 계정 전환 때 비운다.
     extraBooted는 앱을 켠 뒤 처음 일정을 살핀 계정이다(중의 「켤 때」는 그때 한 번만 본다) */
  let extraRun = null, extraSeq = 0;
  const extraBooted = new Set();
  /* 매일 정한 시각 점검(2026-12-14 메뉴 정리 2단계 2절). 계정마다 이 PC에 둔 설정과 회차 기록(solio-today-schedule.mjs).
     메모리의 값이 정본이고 저장소는 다시 켤 때 되살리는 데만 쓴다(저장소 쓰기가 막힌 PC에서 1분마다 다시 돌지 않게, Fable 설계 검토 P3).
     schedSeen은 솔리오 공간에 회원이 보이기 시작한 때다(첫 읽기를 기다리는 2분의 시작). 오늘 회차에는 auto(저절로 띄움)와 read, unread, why(줄 결과)를 단다 */
  let sched = { account: null, s: null }, schedSeen = 0, schedSettledSeen = false, schedTimer = null, schedSoonTimer = null, schedHidden = false;
  const TODAY_NOTE = Object.freeze({
    cant: '지금은 그곳을 열 수 없습니다. 잠시 뒤 다시 눌러 주세요.',
    dept: '그 일을 맡던 부서를 찾지 못했습니다. AI 직원에서 부서를 확인해 주세요.',
  });
  /* 사업계획서를 연 곳. 일감 카드에서 열었으면 「‹ 오늘」이 카드로 돌아간다(아스트라 설계 검토) */
  let bizFrom = 'oneclick';
  /* 오늘에서 눌렀는데 열리지 않았을 때 그 자리에 남기는 이유 한 줄(설계 1절 3항). 다른 곳으로 가거나 다시 누르면 지운다 */
  let todayNote = '';
  /* 오늘 화면의 그 자리 단추(메뉴 정리 2단계 4-1절). rows: 계정 하나의 줄마다 누른 뒤의 상태 { id, busy, consent, note, fail, failOpen, failLabel }.
     shown: 마지막으로 화면에 세운 단추. 늦게 온 옛 단추 누름은 이것과 맞지 않으면 버린다. 새 오늘 회차를 시작하거나 계정이 바뀌면 비운다 */
  let todayFix = { account: null, rows: {} }, todayFixShown = { account: null, fixes: {} };
  let opsData = null;
  // idle, loading, ready, error(읽지 못함), off(이 계정이나 이 판에 없음)
  let opsStatus = 'idle';
  const OPS_NONE = Object.freeze(['LAUNCHER_ONLY', 'NOT_AVAILABLE', 'UNAVAILABLE', 'NOT_ALLOWED']);
  let opsKey = null;
  let opsGen = 0;
  let opsPanel = null;

  function opsAllowed() {
    return !disposed && space === 'solio' && clientMode() === 'app' && memberShown(machine.read()) && !!machine.read().accountKey && sol.account === machine.read().accountKey;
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
    opsGen += 1;
    opsKey = nextKey;
    opsData = null;
    opsStatus = 'idle';
    closeOpsPanel();
  }

  function requestOpsSnapshot(force = false) {
    const api = getOpsApi();
    if (!api || !opsAllowed()) return;
    const key = String(machine.read().accountKey || '');
    if (opsKey !== key) resetOps(key);
    if (!force && opsStatus !== 'idle') return;
    const gen = ++opsGen;
    opsStatus = 'loading';
    const opsSkip = {};
    const opsOk = () => gen === opsGen && opsAllowed() && String(machine.read().accountKey || '') === key;
    Promise.resolve()
      .then(() => (opsOk() ? api.snapshot() : opsSkip))
      .then((res) => {
        if (res === opsSkip || !opsOk()) return;
        if (res && res.ok && res.data && typeof res.data === 'object') {
          opsData = res.data;
          opsStatus = 'ready';
        } else {
          // 이 계정이나 이 판에 없다는 답이면 쓰지 않는 원천이고, 그 밖의 실패는 읽지 못한 원천이다(한 목록 설계 3-3)
          opsData = null;
          opsStatus = OPS_NONE.includes(res?.code) ? 'off' : 'error';
        }
        render();
      })
      .catch(() => {
        if (gen !== opsGen || !opsAllowed() || String(machine.read().accountKey || '') !== key) return;
        opsData = null;
        opsStatus = 'error';
        render();
      });
  }

  /* 사업 점검 판을 오늘 목록의 원천으로 읽어 둔다(한 목록 설계 3-3 ③). 계정이 바뀌거나 솔리오를 떠나면 버린다 */
  function syncOpsScene(shown) {
    const api = getOpsApi();
    if (!api || !opsAllowed()) {
      if (opsPanel || opsData || opsStatus !== 'idle' || opsKey !== null) resetOps(null);
      return;
    }
    const key = String(machine.read().accountKey || '');
    if (opsKey !== key) resetOps(key);
    if (shown && opsStatus === 'idle') requestOpsSnapshot(false);
  }

  function refreshOps() {
    if (!getOpsApi() || !opsAllowed()) return;
    requestOpsSnapshot(true);
  }

  function openOpsPanel() {
    const api = getOpsApi();
    if (!api || !opsAllowed()) return false;
    const key = String(machine.read().accountKey || '');
    if (opsKey !== key) resetOps(key);
    closeOpsPanel();
    let panelRef = null;
    panelRef = createOpsPanel({
      api,
      data: opsData,
      onData: (nextData) => {
        if (opsPanel !== panelRef || !opsAllowed() || String(machine.read().accountKey || '') !== key) return;
        if (nextData && typeof nextData === 'object') {
          opsGen += 1;
          opsData = nextData;
          opsStatus = 'ready';
          render();
        }
      },
      onClose: () => {
        if (opsPanel !== panelRef) return;
        opsPanel = null;
        // 목록에 선 사업 점검 줄이 깜빡이지 않게 앞 판을 둔 채 다시 읽는다
        requestOpsSnapshot(true);
        render();
      },
    });
    opsPanel = panelRef;
    return true;
  }

  /* 오늘 업무 일정과 브리핑 한 줄(options.solioChief.agenda({ action: 'today' })).
     등록된 일정이 있을 때만 기존 queue 원천에 한 줄로 세우고, 그 줄에서 기존 치프 방을 연다.
     즉시, 로그인, 재진입, 1분 주기, 치프 내 변경 때 갱신하고 계정이 바뀌면 이전 응답을 즉시 폐기한다 */
  let agendaRow = null;
  let agendaStatus = 'idle';
  let agendaKey = null;
  let agendaGen = 0;
  let agendaInFlight = false;
  let agendaAgain = false;
  const AGENDA_NONE = Object.freeze(['LAUNCHER_ONLY', 'NOT_AVAILABLE', 'UNAVAILABLE', 'NOT_ALLOWED']);

  function getAgendaApi() {
    const c = options?.solioChief;
    return c && typeof c.agenda === 'function' ? c : null;
  }

  function agendaAllowed() {
    const s = machine.read();
    return !disposed && space === 'solio' && clientMode() === 'app' && memberShown(s) && !!s.accountKey;
  }

  function resetAgenda(nextKey = null) {
    agendaGen += 1;
    agendaKey = nextKey;
    agendaRow = null;
    agendaStatus = 'idle';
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
    const key = String(machine.read().accountKey || '');
    if (agendaKey !== key) resetAgenda(key);
    if (agendaInFlight) {
      if (force) agendaAgain = true;
      return;
    }
    if (!force && agendaStatus !== 'idle') return;
    const gen = ++agendaGen;
    agendaInFlight = true;
    agendaAgain = false;
    if (agendaStatus === 'idle') agendaStatus = 'loading';
    const agendaSkip = {};
    const agendaOk = () => !disposed && gen === agendaGen && agendaAllowed() && String(machine.read().accountKey || '') === key;
    Promise.resolve()
      .then(() => (agendaOk() ? api.agenda({ action: 'today' }) : agendaSkip))
      .then((res) => {
        if (gen === agendaGen) agendaInFlight = false;
        if (res === agendaSkip || !agendaOk()) return;
        if (res && res.ok === true) {
          agendaRow = normalizeAgendaTodayRow(res.row);
          agendaStatus = 'ready';
        } else if (res?.code === 'AUTH_CHANGED' || res?.code === 'SIGN_IN_REQUIRED') {
          agendaRow = null;
          agendaStatus = 'auth';
          agendaAgain = false;
        } else if (AGENDA_NONE.includes(res?.code)) {
          agendaRow = null;
          agendaStatus = 'off';
        } else {
          agendaRow = null;
          agendaStatus = 'error';
        }
        if (agendaAgain) {
          agendaAgain = false;
          setTimer(() => { if (!disposed) requestAgendaToday(true); }, 0);
        }
        render();
      })
      .catch(() => {
        if (gen === agendaGen) agendaInFlight = false;
        if (!agendaOk()) return;
        agendaRow = null;
        agendaStatus = 'error';
        if (agendaAgain) {
          agendaAgain = false;
          setTimer(() => { if (!disposed) requestAgendaToday(true); }, 0);
        }
        render();
      });
  }

  function syncAgendaScene(shown) {
    const api = getAgendaApi();
    if (!api || !agendaAllowed()) {
      if (agendaRow || agendaStatus !== 'idle' || agendaKey !== null) resetAgenda(null);
      return;
    }
    const key = String(machine.read().accountKey || '');
    if (agendaKey !== key) resetAgenda(key);
    if (shown && agendaStatus === 'idle') requestAgendaToday(false);
  }

  function refreshAgendaToday() {
    if (!getAgendaApi() || !agendaAllowed()) return;
    requestAgendaToday(true);
  }

  const agendaChangeOff = getAgendaApi()
    ? subscribeChiefAgendaChanged(options.solioChief, () => { if (!disposed) refreshAgendaToday(); })
    : null;
  /* 오늘 한 목록(docs/SHIFT/솔리오_오늘_한목록_구현설계_20261215.md). 고른 줄, 장부, 폼, 알림은 조정기(solio-today-list-ctl.mjs)가 쥐고,
     원천별 동작은 여기서 지금 있는 길로 잇는다. 새 기능은 이 표에 칸을 더하지 않고 목록 모듈의 원천에서 줄을 낸다(6-1) */
  const listCtl = createTodayListCtl({
    now, setTimer, clearTimer, render: () => render(), account: () => extraAccount(),
    store: { get: key => readStorage(storage, key), set: (key, value) => writeStorage(storage, key, value) },
    run: {
      queue: (key, id, still) => queueAct(key, id, still), queueDone: (key, on) => listQueueDone(key, on), finished: () => { todo.flash += 1; },
      fix: (p, tell) => todayFixAct(p, tell), open: run => todayRunAct(run), ops: (run, still) => opsListAct(run, still), collect: (args, still) => collectSourceAct(args, still),
      bot: (p, still) => botAct(p, still),
      canonSave: (p, still) => canonSaveAct(p, still), firstrun: () => firstrunShow(), sweep: () => runTodaySweep(),
      reread: () => listReread(), time: () => oneclickRun({ kind: 'aside', key: 'settings', focus: 'today' }), ask: choice => todaySchedule.ask(choice),
    },
  });
  /* 내 가게의 요금제와 크레딧(2단계 설계 10장). 서버 상태와 돈 일의 차례는 본체(solio-plan.cjs)가, 펼침과 확인 기다림은 이 조종기가 쥔다.
     오늘 목록의 돈 줄 셋도 이 조종기가 낸다. shopReveal: 오늘 목록에서 「내 가게에서 보기」로 왔을 때 한 번 올려 보일 구역 */
  const planCtl = createPlanCtl({ api: options.solioPlan && typeof options.solioPlan.snapshot === 'function' ? options.solioPlan : null,
    account: () => extraAccount() || '', render: () => render(), now });
  planCtl.start();
  /* 내 가게의 맡기기(3단계 설계 10장). 의뢰와 맡아 둔 크레딧은 회사 서버가, 요청 번호는 본체(solio-hand.cjs)가, 펼침과 확인 기다림은 이 조종기가 쥔다.
     요청서는 내 가게 정보로 짓고(handCanon), 오늘 목록의 맡기기 줄은 요금제 돈 줄과 함께 낸다.
     맡기거나 거두어 지갑이 움직이면 요금제 구역의 크레딧도 서버에 새로 묻는다(두 구역의 수가 어긋나지 않게) */
  const handCtl = createHandCtl({ api: options.solioHand && typeof options.solioHand.snapshot === 'function' ? options.solioHand : null,
    account: () => extraAccount() || '', canon: () => handCanon(), render: () => render(), spent: () => { void planCtl.read({ fresh: true }); }, now });
  handCtl.start();
  // 요금제 구역에서 충전하면 맡기기의 「충전한 크레딧」도 바뀐다. 요금제가 바뀌었다는 알림에 맡기기 상태도 서버에 새로 묻는다(맡기기의 「충전하기」로 충전하고 돌아왔을 때)
  let handPlanOff = null;
  if (options.solioHand && typeof options.solioHand.snapshot === 'function' && typeof options.solioPlan?.onChanged === 'function') {
    try { const off = options.solioPlan.onChanged(() => { void handCtl.read({ fresh: true }); }); handPlanOff = typeof off === 'function' ? off : null; } catch { handPlanOff = null; }
  }
  let shopReveal = null;
  /* 셋째 축 「커스텀」(2026-12-07). customAxis: 지금 커스텀 축 안에 있다(커스텀에서 연 방도 커스텀 탭에 남는다). customActiveKey: 커스텀 하위 탭에서 지금 칸('custom'은 목록 자신).
     customMenuEdit: 목록 편집 중. customMenuError: 저장 실패 글. customNav: 커스텀이 방을 여는 동안 참이라, 그 길의 roomGo 따위가 축을 풀지 않는다.
     customMenuCache: 이 계정의 목록과 저장 회차. savedAt은 마지막으로 받아들인 저장의 updatedAt이다. 그보다 옛 회원 설정 판이 새 목록을 덮지 않는다 */
  /* 커스텀 목록은 1단계 메뉴 정리(2026-12-13)부터 화면에 서지 않는다. 저장 실패 뒤 다시 켜도 PC 기록과 회원 설정이 서로 덮지 않게,
     목록이 다시 설 때까지 회원 설정 판을 이 PC 기록으로 옮기지 않는다(아스트라 설계 검토). 두 기록은 그대로 남는다 */
  const CUSTOM_MENU_SHOWN = false;
  let customAxis = false, customActiveKey = 'custom', customMenuEdit = false, customMenuError = '', customNav = false, customSaveSeq = 0;
  const freshCustomMenu = () => ({ account: null, list: null, pending: 0, savedAt: 0, prefsSeen: null, failed: false });
  let customMenuCache = freshCustomMenu();
  // 지금 커스텀 목록에 보이는 열쇠(roomScene이 채운다)와 커스텀 하위 탭 줄이 서 있는지
  let customVisible = new Set(), customSubnavOn = false;
  /* 두 원클릭의 회차 상태(설계 0절 P1-2). checkup은 점검실 원클릭, office는 사무실 원클릭이다. 콕핏마다 { phase, step, stepKey, steps, results, marks, promised }를 따로 두고
     회차 번호(seq)도 따로 올린다(계정이 바뀌거나 로그아웃 · 닫힘이면 둘 다 올려 늦은 답을 버린다). 두 회차가 사업계획서와 백업 판을 함께 읽으므로 한 번에 하나만 돈다 */
  const freshSweep = () => ({ phase: 'idle', step: -1, stepKey: null, steps: null, results: {}, lastRunAt: null, account: null });
  const sweeps = { checkup: freshSweep(), office: freshSweep() };
  const sweepSeqs = { checkup: 0, office: 0 };
  // 사무실 최신화에서 시간 안에 끝나지 않아 아직 도는 것(SNS 진단, 시스템 건강 재기). 끝나면 판을 다시 읽고 내린다
  const officeRefresh = { sns: null, rsi: null };
  /* 끝 시간을 넘겨 기다린 최신화가 실패로 끝났으면 그 계정 열쇠를 남긴다. 그 칸의 경고는 다음 최신화 전까지 걷지 않는다(GPT 검수 GA3) */
  const officeRefreshFail = { sns: null, rsi: null };
  /* PC 보안과 시작 앱 진단 판(options.pcAudit). 원클릭 콕핏 01 줄이 읽는다. 계정이 바뀌면 비운다 */
  const pcAuditApi = options.pcAudit && typeof options.pcAudit.snapshot === 'function' ? options.pcAudit : null;
  /* 점검실 · 사무실 원클릭(2026-12-07)의 다리: 본체 점검(AI 도구와 PC 위생, 사무실 최신화), 내 사이트 생존 점검, 명세와 영수증 대조, 결제 비서 */
  const inspectApi = options.oneclickInspect && typeof options.oneclickInspect.snapshot === 'function' ? options.oneclickInspect : null;
  const siteProbeApi = options.siteProbe && typeof options.siteProbe.snapshot === 'function' ? options.siteProbe : null;
  const cardApi = options.cardReconciliation && typeof options.cardReconciliation.status === 'function' ? options.cardReconciliation : null;
  const billingApi = options.billingAssistant && typeof options.billingAssistant.snapshot === 'function' ? options.billingAssistant : null;
  const pcAuditState = { account: undefined, snap: null, seq: 0, off: null };
  /* 들어온 뒤 「공간 고르기」는 구 곁의 펼침이다(2단계 첫 조각 설계 1.3절). switchOpen이 펼침이 열린 것이고, fanPin은 눌러서(자판 포함) 연 것이다.
   * 다가가서 연 펼침은 손이 떠나면 닫히고, 눌러서 연 것은 다시 누르거나 바깥을 누르거나 Esc로 닫힌다 */
  let switchOpen = false, fanPin = false;
  // 솔리오 「피드백 · 문의」 창을 연 계정(닫혀 있으면 빈 글). 창은 body에 붙는 대화상자라, 서 있는 동안 본체가 띄운 화면(엔진 화면, 계기판)을 내린다
  let talkAs = '';
  /* 같은 창을 연 순간의 계정 열쇠. 본체가 열쇠를 알려 주기 전에 연 창은 null이고, 처음 들은 열쇠를 그 창의 것으로 삼는다.
     overlayAs · overlayKey는 방 위에 덧서는 제품(등록부의 overlay 자리)의 잠금이다. 대화 창과 자리가 달라 서로를 막지 않는다 */
  let talkKey = null, overlayAs = '', overlayKey = null;
  // 본체가 알린 지금 계정 열쇠({ generation, member }). 열쇠를 알려 주지 않는 옛 본체에서는 authKeyHeard가 거짓으로 남아 예전처럼 accountKey로 본다
  let authKey = null, authKeyHeard = false;
  /* 명세로 붙은 제품의 방(room-registry.mjs). 방이 스스로 닫히면 그 자리의 잠금을 푼다 */
  const productRooms = createRoomRegistry({ ...(options.productRooms || {}), bridge: () => options.productBridges || null,
    onClosed: slot => { if (slot === 'overlay') { overlayAs = ''; overlayKey = null; } else if (slot === 'talk') { talkAs = ''; talkKey = null; } if (!disposed) render(); } });
  // 이어 하기 화면은 0단계에 꺼져 있다(relay-ui.mjs의 RELAY_UI_ON)
  const relayUi = createRelayUi({ bridge: () => options.productBridges?.relay || null });
  let legacyKind = null;
  // 들어온 순간에 계정으로 들어왔는지('signed-in') 손님으로 들어왔는지('guest'). 토큰 갱신이나 잠깐의 오류 중에 들어와도
  // 계정이 있으면 회원으로 적는다. 들어온 뒤 로그아웃과 다른 계정을 알아보는 데 쓴다(최종 검수)
  let enteredAs = null;
  const enteredKind = snap => (snap.accountKey ? 'signed-in' : 'guest');
  let assigned = []; // 이 계정에 확인된 배정 공간('workspace', 'pulse')
  let assignedAccount = null;
  // 로그인 때 배정 조회가 끝내 다 확인되지 않았으면 그 까닭({ status })이다. 펼침이 까닭과 「다시 확인」을 둔다(PC 검수 F1)
  let assignedCheck = null;
  // 「다시 확인」이 다 확인하고 끝났다는 한 줄. 까닭 줄 자리에 서서 화면 낭독기도 듣는다. 다음에 펼침을 열면 지운다(fix-all 화면 Fable F2)
  let recheckNote = '';
  let freshSignIn = false; // 이번에 묻는 화면을 거쳐 들어왔는지(점 로고의 길이를 정한다)

  // 구의 움직임은 한 줄로 차례를 지킨다. 계정이 바뀌거나 묻는 화면으로 돌아가면 orbGen을 올려 남은 움직임을 버린다
  let chain = Promise.resolve();
  let orbGen = 0;
  let orbAt = 'void';
  let orbTarget = 'void';
  let introDone = false;
  let hurried = false;
  let autoZoomTimer = null;
  const returning = readStorage(storage, ORB_RETURNING_KEY) === '1';

  // 화면에 넘긴 장면의 차례와 초점
  let focusKey = null;
  let focusSeq = 0;
  let lastPhase = null;
  let lastAnnounced = null;

  // 솔리오 첫 화면의 자료
  const sol = { account: undefined, snapshot: null, error: null, checking: false, rereadFailed: false, autoDone: false, busyRetried: false, authRetried: false, loading: false, rereadAfterAuth: false, authChecking: false, authChecks: 0, authTimer: null, seq: 0, run: 0, timer: null, unsubscribe: null, diagMemo: null, briefCache: null };
  let clockTimer = null;
  // 솔리오 「방문자 분석」과 「계정 건강」의 자료. 프로그램마다 따로 두고, 계정마다 따로 읽고, 계정이 바뀌면 앞 계정이 받은 답을 버린다
  // (사이트방문 설계 6절, 계정건강 PC앱_구현설계 10절). 요약은 바뀜 알림이 없어 솔리오에 들어올 때와 그 프로그램을 열 때 읽는다
  const reads = Object.fromEntries(READ_KEYS.map(key => [key, { account: undefined, result: null, seq: 0, loading: false, forceFeed: false, done: false, retried: false, timer: null }]));
  /* 백업 강제 피드 새로고침 잠금의 단일 진실 원천(설계 검토 H4 · r4 GA2). reads.backup 자체에서 파생해 PULSE→솔리오 첫 진입(rooms.reset)에도 유지되고, 계정 전환·로그아웃(stopRead)에만 풀린다 */
  const isBackupForceRefreshing = () => {
    const st = machine.read();
    return memberShown(st) && !!st.accountKey && reads.backup.account === st.accountKey && reads.backup.loading === true && reads.backup.forceFeed === true;
  };
  /* 솔리오 「사업계획서 원클릭」 방(솔리오_사업계획서_원클릭_20261201 가 한 장, 결정 12-01). 열린 동안 prog가 'bizplan'이다.
     방의 상태와 동작은 화면이 세우는 solio-bizplan-room.mjs가 가지고, 여기서는 열림과 「한 번에 처리」 카드에서 온 줄(bizFocus { key, seq })만 장면에 싣는다 */
  let bizFocus = null, bizFocusSeq = 0;
  // 원클릭 허브에서 고른 대상 부서(사무실 판의 부서 id). 없거나 사라진 부서면 첫 부서다
  let ocDept = null;
  /* 펼침이나 구독 방에서 여는 방(2단계 둘째 조각 설계 1.3절). aside는 그 방의 이름이고, 방마다의 상태와 동작은 orb-rooms.mjs가 가진다.
   * 방은 어느 공간에서든 열리고 닫으면 있던 방으로 돌아간다. 옛 화면이 열린 동안에도 aside를 지켜 옛 화면에서 돌아오면 그 방이다 */
  let aside = null;
  // 다른 방에서 연 방(설정 → 이 PC에 맞춘 것)의 「돌아가기」 · Esc는 연 방으로 돌아가고, 초점은 그 방을 연 단추로 간다. 다른 길로 방이 닫히면 잊는다.
  // { name: 돌아갈 방, key: 그 방의 줄, act: 연 단추 }
  let asideParent = null;
  // 첫 화면(「한 번에 처리」 카드)에서 연 방이면 'todo'. 그 방을 닫으면 첫 화면으로 돌아간다(솔리오_첫화면_20261201)
  let asideBack = null;
  /* 방이 쓰는 런처 쪽 다리(설계 1.3절 「자료 어댑터」). account는 내 계정의 요청 · 신원 · 로그인과 보안, confirmLeave는 쓰던 글 확인이다.
   * bind로 런처에 손잡이를 넘겨, 계정 생명주기가 바뀔 때 내 계정 자료를 버리게 한다. 런처가 넘기지 않으면 「계정」은 옛 화면을 연다 */
  /* 창 안의 공간 뷰(PULSE는 3단계 구현 설계 4절, Workspace는 4단계 6절). 본체가 공간마다 뷰를 만들고, 보일지는 이 컨트롤러가 정해 place로 알린다.
   * 공간마다 {embed(본체 다리), open(뷰가 살아 있음), closing(띠의 닫기를 묻는 중), sent(마지막으로 보낸 자리)}를 둔다. 보이는 뷰는 언제나 지금 공간의 것 하나다 */
  const embeds = {};
  for (const [name, given] of [['pulse', options.embed], ['workspace', options.workspaceEmbed]]) if (given && typeof given.place === 'function') embeds[name] = { embed: given, open: false, closing: false, sent: '' };
  const slotOf = name => (Object.hasOwn(embeds, name) ? embeds[name] : null);
  const embed = embeds.pulse?.embed || null;
  // guestPulse: 로그아웃한 손님이 PULSE 초대로 들어온 때다. 손님에게는 PULSE만 배정된 것으로 본다(설계 검토 R1)
  // share: Workspace가 청한 화면 공유 고르기 {id, items}(4단계 4.2). pendingReveal: 구가 다른 공간으로 들어가는 동안 온 「돌아가서 저장」(3단계 화면 Fable F1)
  // pendingMainOpen: 본체가 공간을 열라고 했는데(트레이의 Workspace 줄) 아직 들어오기 전이면 들어온 뒤에 연다.
  // mainOpenAfterBusy: 그 열기가 다른 일(다른 공간 열기 따위)을 하는 동안 왔으면 그 일이 끝난 뒤에 연다(4단계 화면 Fable F3)
  let embedFocusNext = false, guestPulse = false, signingOut = false, share = null, pendingReveal = null, pendingMainOpen = null, mainOpenAfterBusy = null;
  const embedOff = [];
  // 본체의 단축 동작. 지금은 트레이 줄이 보내는 {type:'open-space', space:'workspace'} 하나만 받는다(4단계 구현 설계 3.5)
  if (typeof options.onDesktopAction === 'function') {
    try { const off = options.onDesktopAction(action => { if (action && typeof action === 'object' && action.type === 'open-space' && slotOf(action.space)) openFromMain(action.space); else if (action && typeof action === 'object' && action.type === 'open-backup') openBackupFromMain(action.topic); else if (action && typeof action === 'object' && action.type === 'fill-store') fillStoreFromMain(action.quote); else if (action && typeof action === 'object' && action.type === 'command-menu') openPaletteFromMain(); }); if (typeof off === 'function') embedOff.push(off); } catch { /* 본체 알림 없이도 연다 */ }
  }
  /* 한 몸(11-26, SOLIO_ONE_CLIENT.md 2.2 · 2.5): 백업 방 안의 엔진 화면 자리. 본체가 호스트 · 화면이 바뀌었다고 알리면 다시 읽는다.
   * pendingBackupTopic은 synk-solio 낱말로 연 방의 낱말이다(들어온 뒤, 방을 볼 계정인지 읽힌 뒤에 연다).
   * 그 방을 열 수 없을 때의 「백업 창 따로 열기」 한 줄은 둘이다. aloneAskAt은 로그아웃 화면 위의 줄을 세운 때이고, aloneApp은 방이 없는 계정의 줄이다({ at, account }).
   * 둘을 따로 두어 앞 로그아웃의 줄이 들어온 계정에, 앞 계정의 줄이 다른 계정에 번지지 않게 한다(카본 workbackup-solio-one-ui-20261127 A2). doorSent는 마지막으로 보낸 자리다 */
  // pendingFill은 웹에서 넣은 견적 한 건으로 첫 할 일에 미리 적을 값이다(2026-12-23). 들어와 솔리오에 서면 오늘을 열고 넘긴다. 백업 낱말처럼 30분만 든다
  let pendingFill = null, fillDrain = null;
  let pendingBackupTopic = null, aloneAskAt = 0, aloneApp = null, doorSent = '', backupDrain = null, drainReadAt = -Infinity;
  /* 「한 번에 처리」 카드에서 「보호 시작」 · 「이 PC로 옮겨 오기」를 누른 표시 { account, at }. 본체가 방 안 첫 시작 화면을 연 뒤 그 방으로 데려가고 지운다(Fable -r2 FA1 · FA3) */
  let backupStartAsk = null;
  const BACKUP_ALONE_FOR = 30 * 60000;
  /* 워크플로우 방 안 계기판 자리(12-02). boardSent는 마지막으로 보낸 자리, boardScene은 마지막으로 그린 장면이다(창 크기가 바뀌면 그 장면으로 자리를 다시 잰다) */
  let boardSent = '', boardScene = null, doorScene = null;
  /* Ctrl+K 팔레트나 커뮤니티 방이 화면 위에 서 있으면 네이티브 화면(워크플로우 계기판, 백업 엔진)을 내린다. 네이티브 화면은 DOM 위에 그려져 덮개를 가린다(GPT 검수 GA3) */
  const nativeCovered = () => { try { return view?.coversNative?.() === true; } catch { return false; } };
  if (typeof options.solioBackup?.onChanged === 'function') {
    try {
      const off = options.solioBackup.onChanged(value => {
        if (disposed) return;
        if (value && value.type === 'focus-band') { view.focusBackupBack?.(); return; }
        syncRead('backup', { again: true });
      });
      if (typeof off === 'function') embedOff.push(off);
    } catch { /* 알림 없이도 주기 읽기로 따라간다 */ }
  }
  /* 사업계획서 판이 바뀌면(심사를 마침, 고른 문장, 받은 파일) 다시 읽어 「한 번에 처리」 줄을 맞춘다. 솔리오 밖이면 돌아올 때 읽게 읽은 표시만 지운다 */
  if (typeof options.solioBizplan?.onChanged === 'function') {
    try {
      const off = options.solioBizplan.onChanged(() => { if (disposed) return; reads.bizplan.done = false; syncRead('bizplan', { again: true }); });
      if (typeof off === 'function') embedOff.push(off);
    } catch { /* 알림 없이도 솔리오에 들어올 때와 방을 열 때 읽는다 */ }
  }
  for (const [name, slot] of Object.entries(embeds)) {
    const bridge = slot.embed;
    try { const off = bridge.onChanged?.(value => onEmbedChange(name, value)); if (typeof off === 'function') embedOff.push(off); } catch { /* 본체 알림 없이도 연다 */ }
    try { const off = bridge.onEvent?.(value => onEmbedEvent(name, value)); if (typeof off === 'function') embedOff.push(off); } catch { /* 같다 */ }
    if (name === 'workspace') { try { const off = bridge.onShareAsk?.(value => onShareAsk(value)); if (typeof off === 'function') embedOff.push(off); } catch { /* 같다 */ } }
    try { void Promise.resolve(bridge.state?.()).then(value => { if (value && typeof value === 'object') onEmbedChange(name, value); }).catch(() => {}); } catch { /* 같다 */ }
  }
  const roomOptions = options.rooms && typeof options.rooms === 'object' ? options.rooms : {};
  const accountAdapter = roomOptions.account && typeof roomOptions.account.request === 'function' && typeof roomOptions.account.identity === 'function' ? roomOptions.account : null;
  /* 설정 방의 PC 쪽 다리(설계 1.3절 표). 없는 칸은 그 줄을 세우지 않는다. 옛 설정 화면으로 가는 길은 이제 없다(설계 9.2) */
  const roomPart = (name, keys) => { const v = roomOptions[name]; return v && typeof v === 'object' && keys.every(k => typeof v[k] === 'function') ? v : null; };
  /* 「처음 안내」의 이 PC 단계가 읽는 내 PC 진단 값(설정 방의 판과 같은 다리) */
  const pcBridge = roomPart('pcProfile', ['snapshot']);
  const rooms = createOrbRooms({
    subs,
    tour,
    accountKey: () => { const s = machine.read(); return memberShown(s) ? s.accountKey || null : null; },
    account: accountAdapter,
    // 「이 PC의 자료」 지우기 다리. 없는 본체에서는 그 줄을 세우지 않는다
    dataWipe: roomPart('dataWipe', ['member', 'compartment']),
    pc: {
      // 설정 방의 「보고 스타일과 실행 권한」과 「기능별 처음 안내」 줄
      solioPrefs: prefsApi,
      // 설정 방의 「오늘 점검」 줄(매일 정한 시각 점검, 메뉴 정리 2단계 2절). 그릴 때마다 부르므로 늦게 묶는다
      todaySchedule: { read: () => todaySchedule.read(), set: patch => todaySchedule.set(patch) },
      desktop: roomPart('desktop', ['get', 'update']),
      drafts: roomPart('drafts', ['status', 'set']),
      chatgpt: roomPart('chatgpt', ['status', 'connect', 'cancel', 'disconnect']),
      notices: roomPart('notices', ['get', 'set']),
      // 플레저 PC 알림 켜고 끄기(PC 0.5.0 설계 4.5 R7). 옛 설정 화면에만 있던 칸이다
      care: roomPart('care', ['status', 'configure']),
      updates: roomPart('updates', ['status', 'check', 'download', 'install']),
      // 「이 PC에 이렇게 맞췄습니다」 판(PC 진단 설계 5.2). 본체 pc-profile.cjs가 잰 값을 읽고 다시 재게 한다
      pcProfile: roomPart('pcProfile', ['snapshot', 'again', 'seen', 'openStorage']),
      environment: typeof roomOptions.environment === 'function' ? () => roomOptions.environment() : null,
      copyDiagnostics: typeof roomOptions.copyDiagnostics === 'function' ? () => roomOptions.copyDiagnostics() : null,
      // 설정 → 업데이트에서 자동 백업 엔진도 함께 올린다(2026-12-06). 솔리오 밖(PULSE · Workspace)에서 연 설정에서도 동작하고, 본체가 로그인 계정을 다시 확인한다
      backupUpdate: () => {
        if (!readApi.backup || typeof readApi.backup.update !== 'function') return Promise.resolve({ ok: false, code: 'NOT_AVAILABLE', notice: '' });
        const call = backupAction('backup-update', '', { anywhere: true, anySpace: true });
        return Promise.resolve(call === false ? { ok: false } : call).then(res => ({ ok: res?.ok === true, code: res?.code || null, notice: backupActionNotice(res) }));
      },
      // 「지금 확인」: 백업 피드를 10분 쉼 없이 새로 읽어 지금 계정의 판에만 넣는다(syncRead의 seq 경합 방어를 그대로 쓴다)
      backupRefresh: () => { settingsBackupFeedWait = null; return syncRead('backup', { again: true, anywhere: true, force: true, forceFeed: true }); },
      backupRefreshing: () => isBackupForceRefreshing(),
      // 한 번에 업데이트(2026-12-07)가 자동 백업의 끝을 보는 판. 지금 보이는 회원 계정의 스냅숏만 준다
      getBackup: () => { const s = machine.read(); return memberShown(s) && s.accountKey && reads.backup.account === s.accountKey ? reads.backup.result : null; },
      // 한 번에 업데이트의 10분 시계가 실패로 정하기 전에 한 번 강제로 읽는다. 피드는 새로 받지 않고 엔진 판과 update.phase만 본다(Fable solio-unified-update-v4-20261207 F2)
      readBackup: () => syncRead('backup', { again: true, anywhere: true, force: true }),
    },
    now,
    setTimer,
    clearTimer,
    getOwner: () => { const s = machine?.read?.(); return s && memberShown(s) && s.accountKey ? s.accountKey : null; },
    snapshot: () => sol.snapshot,
    accept: snap => { if (disposed || !snap || snap.ok === false) return; acceptSnapshot(snap); sol.error = null; render(); },
    reread: () => { void reread(); },
    copyText: text => view.copyText?.(text),
    changed: () => render(),
    sentence: faceSentence,
    confirmLeave: typeof roomOptions.confirmLeave === 'function' ? () => roomOptions.confirmLeave() : null,
    signOut: () => { if (!disposed) void options.onSignOut?.(); },
    openOld: () => openLegacy('account'),
  });
  try { roomOptions.bind?.({ accountChanged: () => { if (!disposed) rooms.accountChanged(); }, flushDrafts: () => { if (!disposed) office.flushDrafts(); } }); } catch { /* 런처의 일이다 */ }

  function prefersReducedMotion() {
    if (hostReducedMotion) return true;
    try { if (typeof options.getReducedMotion === 'function' && options.getReducedMotion() === true) return true; } catch { /* 무시 */ }
    try { return view.prefersReducedMotion?.() === true; } catch { return false; }
  }
  function isHidden() { try { return view.isHidden?.() === true; } catch { return false; } }
  function isImmediateEntry() { return prefersReducedMotion() || isHidden(); }

  function clientMode() {
    if (disposed) return 'off';
    const snap = machine.read();
    if (snap.active || navigationHoldActive) return 'portal';
    if (legacyKind) return 'legacy';
    return 'app';
  }

  function focus(key) { focusKey = key; focusSeq += 1; }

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
      note: feedback.note,
      authFeedback: feedback.auth,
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
      if (busyAction === 'invite') {
        scene.wait = 'wait';
        scene.status = '초대를 확인하고 있습니다.';
        scene.actions.push({ action: 'close-invite', label: '취소', key: 'cancel' });
      } else if (feedback.inviteError) {
        scene.wait = 'error';
        scene.inviteError = feedback.inviteError;
        scene.actions.push({ action: 'close-invite', label: '다시 시도', key: 'retry' });
      } else if (feedback.inviteStatus) {
        scene.wait = 'done';
        scene.status = feedback.inviteStatus;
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
    const showRetry = ws.status !== 'resolved' || ws.destinations.length === 0 || workspaceNeedsRetry;
    const actions = [];
    if (ws.canContinuePersonal !== false) actions.push({ action: 'continue-personal', label: '솔리오로' });
    if (ws.canSwitchAccount && typeof options.onSwitchAccount === 'function') actions.push({ action: 'workspace-switch-account', label: '다른 계정으로' });
    if (showRetry) actions.push({ action: 'retry-workspace', label: ws.status === 'popup_blocked' ? '확인 창 열기' : '다시 확인' });
    return { kind: 'entry', names, lead: workspaceLead(ws), error: feedback.workspace, actions, foot: [], showClose: false, status: ws.status };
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
    const guestOnPulse = guestPulse && !state.accountKey;
    const names = [...(guestOnPulse ? [] : ['solio']), ...assignedFor(state)].map(name => ({ space: name, label: SPACE_LABEL[name], desc: SPACE_DESC[name], current: name === space }));
    const signedIn = memberShown(state);
    const check = signedIn && assignedCheck && assignedAccount === state.accountKey ? assignedCheck : null;
    const recheck = check && typeof options.onRecheckSpaces === 'function' ? [{ action: 'recheck-spaces', label: '다시 확인' }] : [];
    const talk = talkable(state) ? [{ action: 'feedback', label: '피드백과 문의' }] : [];
    // 「SYNK 서재」는 이 앱이 서재 길(options.solioBooks)을 가졌을 때만 「피드백 · 문의」 옆에 선다
    const shelf = shelfable(state) ? [{ action: 'books', label: 'SYNK 서재' }] : [];
    const foot = signedIn
      ? [...recheck, { action: 'account', label: '계정' }, { action: 'settings', label: '설정' }, ...talk, ...shelf, { action: 'logout', label: '로그아웃' }]
      : guestOnPulse ? [{ action: 'signin', label: '로그인' }] : [{ action: 'settings', label: '설정' }];
    // 오류 줄이 서 있으면 까닭 줄은 비운다. 같은 뜻의 두 줄이 겹치지 않게 한다(0.5.4 후보 카본 B2)
    const lead = feedback.switch ? '' : check ? assignmentCheckLead(check) : signedIn && assignedAccount === state.accountKey ? recheckNote : '';
    return { kind: 'app', names, rooms: fanRooms(state, room), lead, error: feedback.switch, actions: [], foot, showClose: true };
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
    return clientMode() === 'app' && space === 'solio' && !legacyKind && memberShown(state) && Boolean(state.accountKey);
  }
  /* 정착한 회원이 있는가. 열쇠를 들은 뒤에는 그 열쇠로만 본다 */
  const memberSettled = () => !authKeyHeard || !!authKey?.member;
  /* 열어 둔 창이 지금 계정의 것이 아니게 됐는가. 열쇠를 들은 뒤에는 열쇠가 바뀌었거나 정착한 회원이 없을 때만 그렇다.
     같은 열쇠 안의 확인 중(토큰 갱신, 다시 시도할 오류)에는 화면이 회원을 잠시 못 보더라도 창과 쓰던 글을 그대로 둔다 */
  function talkStale(as, key, state) {
    if (!authKeyHeard) return as !== state.accountKey || !windowable(state);
    if (clientMode() !== 'app' || space !== 'solio' || legacyKind) return true;
    // 열쇠 없이 읽은 답이 로그아웃을 먼저 알릴 수 있다. 새 열쇠를 기다리지 않고 닫는다
    if (state.authStatus === 'signed-out' || state.authStatus === 'unconfigured') return true;
    return authKey?.member !== as || (!!key && !sameAuthKey(key, authKey)) || (!!state.accountKey && state.accountKey !== as);
  }
  /* 본체가 알린 열쇠와 꺼진 제품을 받는다. 바뀐 것이 있으면 true */
  function hearAuthKey(patch) {
    let moved = false;
    if (Object.hasOwn(patch, 'authKey')) {
      const next = readAuthKey(patch.authKey);
      moved = authKeyHeard ? !sameAuthKey(authKey, next) && !!(authKey || next) : !!next;
      if (next) authKeyHeard = true;
      authKey = next;
      if (moved) { productRooms.keyChanged(next); relayUi.clear(); }
      if (next?.member) { if (talkAs === next.member && !talkKey) talkKey = next; if (overlayAs === next.member && !overlayKey) overlayKey = next; }
    }
    if (Array.isArray(patch.disabledProducts) && productRooms.setDisabled(patch.disabledProducts)) moved = true;
    return moved;
  }
  /* 명세로 붙은 제품의 방을 연다. 대화 창은 지금 창들과 한자리를 쓰고, 오버레이는 자리가 따로다 */
  function openProduct(key) {
    const state = machine.read(), p = productRooms.find(key);
    if (!p || p.slot === 'axis' || !windowable(state) || !authKey?.member || !productRooms.able(key, state)) return false;
    const over = p.slot === 'overlay';
    if (over ? overlayAs : talkAs) return false;
    inboxShut();
    if (over) { overlayAs = state.accountKey; overlayKey = authKey; } else { talkAs = state.accountKey; talkKey = authKey; }
    if (switchOpen) closeSwitch({ focusHere: true }); else render();
    if (productRooms.open(key, { state, authKey })) return true;
    if (over) { overlayAs = ''; overlayKey = null; } else { talkAs = ''; talkKey = null; }
    render();
    return false;
  }
  function overlayShut() { if (!overlayAs) return false; overlayAs = ''; overlayKey = null; productRooms.close('overlay'); render(); return true; }
  /* 펼침과 알림함을 먼저 닫고 창을 연다. 뒤의 방은 그대로다 */
  function openTalk(kind = 'feedback', { checked = false } = {}) {
    // 명세로 붙은 제품이면 등록부가 연다. 꺼진 제품은 열지 않는다
    if (productRooms.has(kind)) { openProduct(kind); return; }
    const state = machine.read();
    const okKind = kind === 'export' ? exportable(state) : kind === 'motif' ? motifable(state) : kind === 'books' ? shelfable(state) : kind === 'chief' ? chiefable(state) : kind === 'pick' ? pickable(state) : kind === 'shortform' ? shortformable(state) : talkable(state);
    if (talkAs || !okKind || !memberSettled()) return;
    // 「작업 지침 내보내기」를 처음 여는 회원에게는 안내 한 장이 먼저 선다(solio-feature-tour.mjs). 「이해하고 시작하기」가 저장되면 이어서 연다
    // 회원 설정을 아직 모르면 다 읽은 뒤에 정한다. 그사이 계정이 바뀌거나 취소하면 아무것도 열지 않는다
    if (kind === 'export') prefsSync(state);
    if (kind === 'export' && !checked && tour.available && !tour.loaded()) {
      if (exportTourWant) return;
      const ask = exportTourWant = {};
      void tour.ensureLoaded().then(ok => {
        if (disposed || exportTourWant !== ask) return;
        if (!ok) { exportTourWant = false; return; }
        if (tour.needs('export')) { render(); return; }
        exportTourWant = false;
        openTalk('export', { checked: true });
      });
      return;
    }
    if (kind === 'export' && tour.needs('export')) { exportTourWant = true; render(); return; }
    if (kind === 'export') exportTourWant = false;
    inboxShut();
    talkAs = state.accountKey; talkKey = authKey;
    if (switchOpen) closeSwitch({ focusHere: true }); else render();
    if ((kind === 'export' ? view.openExport?.() : kind === 'motif' ? view.openMotif?.() : kind === 'books' ? view.openBooks?.() : kind === 'chief' ? view.openChief?.() : kind === 'pick' ? view.openPick?.() : kind === 'shortform' ? view.openShortform?.() : view.openFeedback?.()) !== true) talkShut();
  }
  function talkShut() { if (!talkAs) return false; talkAs = ''; talkKey = null; productRooms.close('talk'); render(); return true; }
  /* SYNK 서재 → AI 직원. 지금 계정의 사무실 판이 일 맡기기를 켠 채 읽혀 있을 때만 옮긴다.
     못 옮기면 아무것도 닫지 않고 OFFICE_UNAVAILABLE을 돌려준다(서재 창이 요청문을 클립보드에 넣고 안내한다) */
  function booksRunRecipe(recipe) {
    const unavailable = { ok: false, code: 'OFFICE_UNAVAILABLE' };
    const prompt = typeof recipe?.prompt === 'string' ? recipe.prompt.trim().slice(0, 8000) : '';
    if (!prompt) return { ok: false, code: 'VALUE' };
    const state = machine.read();
    if (disposed || clientMode() !== 'app' || space !== 'solio' || !memberShown(state) || !state.accountKey || busyAction !== null) return unavailable;
    if (reads.office.account !== state.accountKey || !Array.isArray(reads.office.result?.tasking?.tasks)) return unavailable;
    if (!programsFor(state, readScenes(state)).some(p => p.key === 'office')) return unavailable;
    if (office.canOpenTaskDraft?.() === false) return unavailable;
    // 사무실로 먼저 옮겨 본다. 못 옮기면 서재 창을 연 채로 두어 클립보드 안내가 보이게 한다
    if (!roomGo('office', { keepFocus: true, strict: true })) return unavailable;
    talkShut();
    view.closeBooks?.();
    const note = booksNotice(recipe?.past ? 'RECIPE_SENT_PAST' : 'RECIPE_SENT');
    if (!office.openTaskDraft(prompt, { note, strict: true })) return unavailable;
    render();
    return { ok: true, mode: 'office' };
  }

  /* 「누구로 보이나」의 기준이다. 들어온 회원이 토큰을 갱신하거나 재시도할 수 있는 연결 오류를 겪는 동안에도,
   * 같은 계정이 남아 있으면 회원으로 본다. 그렇지 않으면 솔리오 첫 화면이 손님 문장으로 바뀌고 줄이 사라진다(최종 검수).
   * 「지금 구독을 읽을 수 있나」는 따로 본다(solioReadable). 본체가 signed-in일 때만 읽어 주기 때문이다(다시 검수 -c) */
  function memberShown(state) {
    if (state.authStatus === 'signed-in') return true;
    if (enteredAs !== 'signed-in' || !state.accountKey) return false;
    return isAuthPendingStatus(state.authStatus) || (state.authStatus === 'error' && state.retryable !== false);
  }
  /* 본체(main.cjs subscriptionCall)는 계정 상태가 signed-in이 아니면 구독 호출을 모두 SIGN_IN_REQUIRED로 거절한다. 그 관문을 그대로 따른다 */
  function solioReadable(state) {
    return state.authStatus === 'signed-in';
  }

  function assignedFor(state) {
    // 로그아웃한 손님은 PULSE 초대로 들어온 동안 PULSE 하나만 갈 수 있다(설계 검토 R1)
    if (!state.accountKey) return guestPulse && embed && state.authStatus !== 'signed-in' ? ['pulse'] : [];
    return assignedAccount === state.accountKey ? assigned : [];
  }

  function solioScene(state) {
    const signedIn = memberShown(state);
    // 회원으로 보이지만 아직 읽을 수 없으면 기다린다. 갱신 중에는 조용히, 오류 중에는 그렇다고 말한다(다시 검수 -c).
    // 다시 확인하는 동안(갱신 상태로 잠깐 바뀌어도) 오류 문장을 지킨다(설계 검토 3차 P2-1). 지난 확인 횟수로는 정하지 않는다.
    // 지난 횟수가 남으면 다음 평범한 갱신에도 오류 문장이 떴다(다시 검수 -e · -f)
    const waiting = signedIn && !sol.snapshot && !solioReadable(state)
      ? (state.authStatus === 'error' || sol.authChecking ? 'error' : 'pending')
      : null;
    const today = solioToday({
      native: Boolean(subs),
      signedIn,
      waiting,
      authChecking: sol.authChecking,
      snapshot: sol.snapshot,
      error: sol.error,
      checking: sol.checking,
      rereadFailed: sol.rereadFailed,
    }, now());
    // 로컬 요금·카드 대조 줄은 구독 스냅숏이 없어도 회원이면 보인다.
    const extra = signedIn ? [rooms.costRow()].filter(Boolean) : [];
    // 팁은 그 구독 줄 안쪽에 작은 글 한 줄과 반응 단추 둘로 선다(설계 검토 D7). 고르는 일은 모델(pickUsageTips)이 한다
    const tips = signedIn && sol.snapshot && today.rows?.length ? rooms.subTips() : null;
    // 비서 판(11-20 솔리오 구독 비서 설계 3절, 11-24 계정판과 보고는 11절): 계정판과 솔리오 보고. 줄은 상세내역 안으로 접는다.
    // 스냅숏에서 나오는 판은 스냅숏이나 분이 바뀔 때만 다시 센다(설계 검토 D7). 진단은 하루 한 번 기억한다(D10)
    const brief = signedIn && sol.snapshot ? briefOf(today) : null;
    const says = brief?.says || {};
    const rows = today.rows.map(r => {
      const tip = tips?.get?.(r.key), say = says[r.key];
      return tip || say ? { ...r, more: { ...r.more, ...(say ? { say } : {}), ...(tip ? { tip } : {}) } } : r;
    });
    const head = brief?.head ? { say: brief.head.say, then: brief.head.then } : {};
    // 확인할 구독(check)은 줄이 곧 할 일이라 접지 않는다(설계 검토 D9). 맨 위의 「지금 출력」(오늘 쓴 토큰)은 12-18에 걷어냈다
    const box = brief ? { fold: true, soon: brief.soon, diag: brief.diag, board: brief.board || null, report: brief.report || null } : null;
    return { ...today, ...head, rows, extra, rereading: sol.checking || Boolean(sol.snapshot?.checking), brief: box };
  }
  function briefOf(today) {
    const t = now(), minute = Math.floor(t / 60e3), c = sol.briefCache;
    if (c && c.snapshot === sol.snapshot && c.minute === minute && c.state === today.state) return c.brief;
    const brief = solioBrief({ today, snapshot: sol.snapshot, memo: sol.diagMemo }, t);
    if (brief?.memo) sol.diagMemo = brief.memo;
    sol.briefCache = { snapshot: sol.snapshot, minute, state: today.state, brief };
    return brief;
  }

  /* 이 계정이 볼 수 있는 읽기 프로그램(방문자 분석, 계정 건강). 그 계정이 받은 답만 쓴다. 다른 계정의 답이나 회원이 아닐 때는 보이지 않는다 */
  function readScene(key, state) {
    if (key === 'workflows') return workflowsScene(state);
    const r = reads[key];
    if (!readApi[key] || !memberShown(state) || !state.accountKey || r.account !== state.accountKey) return { visible: false };
    // 사무실의 장면은 방의 화면 상태(열어 둔 묶음, 알림 줄)와 구독 방의 남은 양까지 쓴다
    const scene = key === 'office' ? office.scene(officeOwn(r.result), now(), sol.snapshot) : key === 'rsi' ? rsiHealthView(r.result, now(), rsiUi()) : READ_VIEW[key](r.result, now());
    // 백업 방에서 누른 단추가 거절되거나 열지 못했으면 그 한 줄을 둘째 문장 앞에 10초 둔다(Fable 최종 검수 F3)
    if (key === 'backup' && scene.visible && backupNotice && now() - backupNotice.at < 10000) return { ...scene, then: `${backupNotice.text} ${scene.then || ''}`.trim() };
    return scene;
  }
  function readScenes(state) { prefsSync(state); return Object.fromEntries(READ_PROGRAMS.map(key => [key, readScene(key, state)])); }
  /* 회원 설정 문지기와 협업 지도는 지금 보이는 회원의 것만 든다. 로그아웃이나 계정이 바뀌면 앞 계정의 값과 늦은 답을 버린다 */
  function prefsSync(state) {
    const account = memberShown(state) && state.accountKey ? state.accountKey : null;
    tour.sync(account); wfMap.sync(account);
    if (account === prevPrefsAccount) return;
    // 로그아웃뿐 아니라 다른 계정으로 바로 바뀐 때도 앞 계정이 고른 탭, 부탁한 내보내기, 기다리던 저장을 잊는다
    prevPrefsAccount = account;
    wfTab = null; exportTourWant = false;
    fr.saving = null; fr.error = '';
    // 커스텀 목록도 앞 계정의 것을 남기지 않는다
    customReset();
  }
  /* 워크플로우 방: 이 PC의 예약 작업 계기판(본체가 볼 계정에만 available)과 AI 협업 흐름 지도(로그인한 모든 회원).
     둘 다 있으면 두 탭이고 지도가 먼저다. 계기판만 있으면 예전 그대로다 */
  function workflowsScene(state) {
    const r = reads.workflows;
    const board = readApi.workflows && memberShown(state) && state.accountKey && r.account === state.accountKey ? workflowBoardView(r.result, now()) : { visible: false };
    // 지도는 본체가 허용한 계정에만 선다. 첫 답이 오기 전에는 세우지 않아, 쓸 수 없는 계정에 빈 오브제가 잠깐이라도 서지 않는다(계기판이 있는 계정은 먼저 연다)
    const mapOn = wfMap.available && memberShown(state) && !!state.accountKey && !wfMap.denied() && (wfMap.loaded() || board.visible);
    if (!mapOn) return board.visible ? { ...board, tab: 'board' } : board;
    const tab = board.visible && wfTab === 'board' ? 'board' : 'map';
    const map = wfMap.scene(), tourScene = tour.scene('workflows');
    return { ...(board.visible ? board : { say: '', then: '', when: '', scope: '', rows: [] }), visible: true, board: board.visible, tab, tabs: !!board.visible, map, ...(tourScene ? { tour: tourScene } : {}) };
  }
  /* 기능별 첫 진입 안내를 그 방 밖에서 세우는 둘: 내 PC 진단(설정의 이 PC 판)과 작업 지침 내보내기 창 */
  let exportTourWant = false, prevPrefsAccount = null;
  function featureTours(state) {
    prefsSync(state);
    if (!memberShown(state) || !state.accountKey) { exportTourWant = false; return null; }
    const pc = aside === 'pc' ? tour.scene('pc-audit') : null;
    const ex = exportTourWant ? tour.scene('export') : null;
    return pc || ex ? { pc, export: ex } : null;
  }
  function featureTourAct(p) {
    const id = String(p?.arg || ''), state = machine.read();
    if (disposed || !memberShown(state)) return false;
    if (p?.act === 'tour-close') { if (exportTourWant) { exportTourWant = false; render(); } return true; }
    if (id !== 'pc-audit' && id !== 'export') return false;
    const account = state.accountKey;
    void tour.complete(id).then(ok => { if (disposed || machine.read().accountKey !== account) return; if (ok && id === 'export' && exportTourWant) { exportTourWant = false; openTalk('export'); } else render(); });
    return true;
  }
  /* 지도 화면의 동작: 탭 바꾸기, 단계 고르기, 1클릭 모델 바꾸기, 프리셋, 기본값 되돌리기, 첫 진입 안내 마치기 */
  function workflowMapAct(p) {
    const state = machine.read();
    if (disposed || clientMode() !== 'app' || space !== 'solio' || prog !== 'workflows' || !memberShown(state) || !p || typeof p !== 'object') return false;
    const act = String(p.act || ''), arg = String(p.arg ?? '');
    if (act === 'wf-tab') { if (arg === 'map' || arg === 'board') { wfTab = arg; render(); } return true; }
    if (act === 'tour-done') { void tour.complete('workflows'); return true; }
    void wfMap.handle(act, arg);
    return true;
  }
  /* 「내 PC 진단」 판이 말해도 되는 기능. 원클릭 · 사무실은 본체가 볼 계정에만 available:true로 답한다(Fable 최종 P1).
     답이 오기 전에는 「볼 계정 아님」과 같이 둔다. 답이 오면 그 계정의 문장으로 한 번 바뀐다(r3 FA3, 받아들임).
     사무실에서 직접 정한 수가 있으면 판도 그 수를 쓴다(P2-3) */
  function pcFeatures(state) {
    const mine = key => memberShown(state) && !!state.accountKey && reads[key].account === state.accountKey && reads[key].result?.available === true;
    const cap = mine('office') ? reads.office.result?.settings?.manualCap : null;
    return { backup: mine('backup'), office: mine('office'), officeCap: Number.isInteger(cap) ? cap : null };
  }
  /* 오브제 줄. 읽기 프로그램을 하나라도 볼 계정에게만 있고, 프로그램마다 자기가 보일 때만 선다(계정건강 PC앱_구현설계 10절 「새로 정한 것」).
   * 볼 계정인지는 솔리오가 열릴 때 한 번 읽어 정하고, 답이 오기 전에는 줄을 두지 않는다 */
  function programsFor(state, scenes) {
    if (!memberShown(state) || !READ_PROGRAMS.some(key => scenes[key]?.visible)) return [];
    return SOLIO_PROGRAMS.filter(p => p.key === 'subs' || scenes[p.key]?.visible).map(p => (p.key === 'backup' && scenes.backup?.note ? { ...p, note: scenes.backup.note } : p.key === 'office' && scenes.office?.alert ? { ...p, alert: true } : { ...p }));
  }

  /* ── 일감(한 목록 설계 3-4, 3-7) ──
     open: 일감 겹창이 서 있다. 겹창은 「처음 안내」의 그릇이다. 옛 일반 일감 카드와 머리 줄의 「다음 일」은 한 목록 판 2에서 걷었다.
     memo: 이 PC에 계정마다 적은 「나중에」, 끝냄, 끝낸 일(fin). pressed: 오늘 목록에서 누른 일감.
     누른 일감이 줄에서 빠지면 끝낸 것으로 센다(flash가 올라 구가 웃는다). 판을 못 읽었거나 맡던 부서가 없어져 빠진 것은 세지 않는다 */
  const todoCalls = new Set();
  /* 「메일에 넣어 열기」의 결과 한 줄. 일감 겹창과 오늘 목록이 같은 말을 쓴다 */
  const MAIL_NOTE = Object.freeze({
    headCopied: '본문이 길어 메일 창에는 받는 사람과 제목만 넣었습니다. 본문은 복사해 두었으니 붙여 넣어 주세요.',
    head: '본문이 길어 메일 창에는 받는 사람과 제목만 넣었습니다. AI 직원에서 초안을 열어 붙여 넣어 주세요.',
    copied: '메일 프로그램을 열지 못해 초안을 복사했습니다. 메일에서 붙여 넣어 보내 주세요.',
    fail: '메일 프로그램을 열지 못했습니다. AI 직원에서 초안을 열어 보내 주세요.',
  });
  const freshTodo = () => ({ account: null, open: false, flash: 0, memoAccount: null, memo: { later: {}, done: {}, fin: [] }, pressed: new Map() });
  let todo = freshTodo();
  function todoReset() { const flash = todo.flash; todo = freshTodo(); todo.flash = flash; }
  function todoMemo(accountKey) {
    if (todo.memoAccount !== accountKey) {
      let saved = null;
      try { saved = JSON.parse(readStorage(storage, SOLIO_TODO_KEY + accountKey) || 'null'); } catch { saved = null; }
      todo.memoAccount = accountKey;
      todo.memo = solioQueueMemoPrune(saved || {}, now());
    }
    return todo.memo;
  }
  function todoSave() {
    if (!todo.memoAccount) return false;
    todo.memo = solioQueueMemoPrune(todo.memo, now());
    return writeStorage(storage, SOLIO_TODO_KEY + todo.memoAccount, JSON.stringify(todo.memo));
  }
  /* 오늘 목록에서 본체에 부탁했거나(다시 시작) 그 방으로 가서 끝내려던 일감(pressed)이 줄에서 빠졌다. 「오늘 솔리오가 끝낸 일」에 적는다(이 PC에, 계정마다)
     같은 대상이 다른 상태로 남았으면 그 줄로 이어 보고, 판을 못 읽었거나 맡던 부서가 없어져 빠진 것은 끝낸 것이 아니다 */
  function listSettle(queue, load) {
    for (const [key, p] of [...todo.pressed]) {
      if (queue.some(i => i.key === key)) continue;
      todo.pressed.delete(key);
      const same = queue.find(i => i.obj === p.obj);
      if (same) { todo.pressed.set(same.key, listPressed(same)); continue; }
      if (load[p.src] !== 'ok' || featDeptGone(p.src, key)) continue;
      todo.flash += 1;
      if (!p.say) continue;
      todo.memo = { ...todo.memo, fin: [...(Array.isArray(todo.memo.fin) ? todo.memo.fin : []), { key, at: now(), where: p.where, say: p.say }] };
      todoSave();
      if (prog === 'oneclick' && !aside && !todo.open) listCtl.ended('queue:' + safeKey(key), p.say);
    }
  }
  const listPressed = item => ({ src: item.src || '', obj: item.obj || item.key, where: item.where || '', say: item.done || '' });
  /* 답 없이 끝난 읽기를 한 번 더 해 보고도 받지 못했다(syncRead). 다음 알림이나 「다시 확인」 때까지 다시 읽지 않으니 확인 중이라고 하지 않는다 */
  const readLost = key => { const r = reads[key]; return !!r && !r.result && r.retried === true && !r.loading && r.timer === null; };
  /* 세 방의 지금 자료에서 줄을 세운다. 그 계정이 받은 답만 쓴다(readScene과 같은 관문) */
  function todoLive(state, scenes) {
    if (!memberShown(state) || !state.accountKey) return null;
    const mine = key => (readApi[key] && reads[key].account === state.accountKey ? reads[key].result : null);
    const t = now();
    const subsSnap = sol.account === state.accountKey ? sol.snapshot : null, offSnap = mine('office');
    // 사업계획서 원클릭에서 추천대로 바꾸지 않은 칸(사람이 정할 곳)도 같은 꼴의 할 일로 선다(office-bizplan-model.mjs bizplanTodoItems)
    const items = [...solioTodoItems({ subs: subsSnap, office: offSnap, backup: scenes.backup, backupRaw: mine('backup') }, t), ...bizplanTodoItems(mine('bizplan'), t),
      // 처음 안내에서 계획서를 넣지 않고 넘어갔으면 「사업계획서를 아직 넣지 않았습니다」가 선다(solio-firstrun.mjs). 본체가 받아야 빠진다
      ...firstrunTodoItems({ memo: frMemo(state.accountKey), plan: mine('bizplan') }),
      // 사무실 기능 줄(오픈소스 조사관)에서 사람 손이 남은 일. 그 계정의 사무실 판으로 읽은 기능 판만 쓴다
      // 솔리오 자리의 판은 「솔리오」 카드로 서고 모은 자료를 연다(메뉴 정리 2단계 3-8절)
      ...(feats.account === state.accountKey ? feats.list.flatMap(g => (g.id === SOLIO_SEAT ? collectTodoItems(g.f.feature, g.snap, t) : g.f.items(g.snap, t))) : [])];
    // 방마다 자료를 읽은 상태: ok(읽음) · checking(확인 중) · failed(못 불러옴) · none(이 계정에 없는 방). 워크스페이스 13절의 같은 말 규칙이다.
    // 못 읽어 줄에서 빠진 일은 끝낸 것으로 세지 않고(구가 웃지 않는다), 못 불러온 방이 있으면 「다 끝냈어요」라고 하지 않는다
    const readOf = key => {
      if (!readApi[key]) return 'none';
      const res = mine(key);
      // 「다시 불러오기」를 누른 뒤 읽는 동안은 앞 실패 대신 확인 중이다(PC 0.5.10 공개 후보 카본 E2)
      if (!res || (res.ok === false && reads[key].loading)) return readLost(key) ? 'failed' : 'checking';
      // 사업계획서 판은 available 없이 ok만 답한다. 다른 앱 판(LAUNCHER_ONLY)이나 다리가 없는 답은 이 계정에 없는 방이다
      if (key === 'bizplan') return res.ok === false ? (BIZPLAN_NONE.includes(res.code) ? 'none' : 'failed') : 'ok';
      if (res.ok === false) return res.code === 'NOT_ALLOWED' ? 'none' : 'failed';
      return res.available === true ? 'ok' : 'none';
    };
    const load = { office: readOf('office'), backup: readOf('backup'), bizplan: readOf('bizplan'), subs: !subs ? 'none' : Array.isArray(subsSnap?.rows) ? 'ok' : sol.account === state.accountKey && sol.error && !sol.checking ? 'failed' : 'checking' };
    // 기능 판의 읽은 상태: 다 읽었을 때만 ok다. 줄에서 빠진 기능 카드는 ok일 때만 끝낸 것으로 센다(못 읽어 빠진 것은 세지 않는다)
    // 사무실 판을 못 읽었거나 그 방이 없어졌으면 기능 판도 그 상태로 본다(카본 A1). 줄이 서는 부서가 없어졌으면 none이다 — 빠진 카드를 끝낸 일로 세지 않는다(Fable F4).
    // 한 번 다 읽은 뒤 다시 읽는 동안은 앞 판이 있으니 ok다(사무실 판의 readOf와 같다). 알림함이 주기마다 「확인하고 있습니다」를 띄우지 않게(Fable F2)
    // 못 읽은 기능 판은 손님이 「다시 불러오기」를 누른 뒤 다시 읽는 동안만 확인 중이다(readOf의 카본 E2와 같다, Fable r2 FA1).
    // 1분마다 도는 주기 읽기 동안은 못 읽음 그대로 둔다. 끝 카드의 단추가 떴다 사라지지 않게(Fable r3 FA1)
    for (const f of FEATURE_TODO) {
      load[f.feature] = load.office !== 'ok' ? load.office : feats.account !== state.accountKey || !feats.from ? 'checking'
        : !feats.wanted.has(f.feature) ? 'none' : !feats.done ? 'checking'
        : feats.failed.has(f.feature) ? (feats.retry && (feats.loading || reads.office.loading) ? 'checking' : 'failed') : 'ok';
    }
    // 오늘 목록에서 끝낸 일감은 카드가 그때와 달라졌을 때(새 초안 따위) 다시 선다(한 목록 설계 3-4)
    const memo = todoMemo(state.accountKey);
    return { ...solioQueue(items, t, { ...memo, done: doneForQueue(memo.done, listCtl.ledgerFor(state.accountKey), items) }), load };
  }
  /* 마지막으로 센 줄의 열쇠와 자료를 읽은 상태. 알림함(inboxOf)이 카드가 서 있는 일을 가려내는 데 쓴다 */
  let todoSeen = { keys: [], load: {} };
  // 사무실 기능 판(오픈소스 조사관)은 사무실 이름으로 센다. 끝 카드와 알림함이 기능 판을 읽는 중이나 못 읽었을 때 「다 끝냈습니다」라고 하지 않게(Fable F1)
  const TODO_ROOM = Object.freeze({ office: 'AI 직원', subs: '구독', backup: '업무 백업', bizplan: 'AI 심사', ...Object.fromEntries(FEATURE_TODO.map(f => [f.feature, 'AI 직원'])) });
  // 알림함에 넘길 자료 이름. 못 읽은 자료 가운데 이름이 같은 것(사무실과 그 기능 판)은 하나만 남겨 「사무실, 사무실」로 말하지 않게 한다
  const inboxNames = load => Object.fromEntries(Object.entries(TODO_ROOM).filter(([k, n], i, all) => load[k] !== 'failed' || all.findIndex(([j, m]) => m === n && load[j] === 'failed') === i));
  /* 오늘 목록에서 그 일감의 단추를 누르고 끝을 기다리는 중인가(하는 중이거나, 연 화면에서 할 일을 적은 한 줄이 서 있다) */
  function listWaits(key) {
    const ui = listCtl.peek().ui, id = 'queue:' + safeKey(key);
    return Object.keys(ui.busy).some(k => k.startsWith(id + '#')) || (!!ui.notes[id] && ui.notes[id].fail !== true);
  }
  function todoScene(state, scenes) {
    const live = todoLive(state, scenes);
    if (!live) { todoSeen = { keys: [], load: {} }; if (todo.account) todoReset(); return null; }
    if (todo.account !== state.accountKey) { todoReset(); todo.account = state.accountKey; }
    const { queue, ai } = live;
    todoSeen = { keys: queue.map(i => i.key), load: live.load, live };
    listSettle(queue, live.load);
    // 백업 일이 줄에 있거나 엔진이 돌면 백업 자료를 주기로 읽게 한다. 오늘 목록에서 그 줄의 단추를 누르고 끝을 기다리는 동안만 짧은 주기다
    const watchBackup = queue.some(i => i.src === 'backup') || ai.some(i => i.src === 'backup') ? (queue.some(i => i.src === 'backup' && listWaits(i.key)) ? 'busy' : 'idle') : null;
    // 일감 겹창은 「처음 안내」의 그릇이다(한 목록 설계 3-7). 남은 일은 오늘 목록에 서 있다
    const firstrun = todo.open ? firstrunOf(state, scenes, []) : null;
    return { count: queue.length, ai: solioTodoAiSay(ai), watchBackup, open: todo.open, flash: todo.flash, firstrun };
  }
  /* ── 「처음 안내」(docs/디자인/솔리오_12월_20261201/README.md 원클릭 기준 3, 장면은 solio-firstrun.mjs) ──
     memo: 이 PC에 계정마다 적은 값(마친 때 · 고른 것). 없으면 아직 마치지 않았고, 사무실 > 일감 확인 카드 더미 맨 앞에 서며, 마치기 전에는 원클릭 콕핏 링크와 사무실 탭 점으로 알린다.
     open: 설정 방의 「처음 안내 다시 열기」로 다시 세웠다. change: 「바꾸기」가 열렸다. choice: 바꾸기에서 고른 것(마치기 전까지 화면에만 있다).
     pc: 내 PC 진단 값(본체 pc-profile.cjs). 카드가 서야 할 때 읽고, 다시 열거나 「자세히」에서 돌아오면 다시 읽는다(pcStale, 검수 A3). pcAside: 「자세히」로 진단 판을 열었다.
     saving: 「이대로 시작」의 저장을 기다리는 표(계정이 바뀌면 지워 늦은 답을 버린다). error: 저장하지 못한 까닭.
     planWait: 계획서를 놓거나 고른 때. 본체가 답할 때까지 그 단계는 「읽고 있습니다」다 */
  const freshFirstrun = () => ({ account: null, memo: null, open: false, change: false, choice: { team: null, backup: null }, pc: null, pcLoading: false, pcSeq: 0, pcStale: false, pcAside: false, planWait: 0, saving: null, error: '' });
  const frPlanReading = () => fr.planWait > 0 && now() - fr.planWait < FIRSTRUN_PLAN_WAIT;
  let fr = freshFirstrun();
  function frMemo(accountKey) {
    if (fr.account !== accountKey) {
      const seq = fr.pcSeq;
      fr = freshFirstrun();
      fr.pcSeq = seq + 1;
      fr.account = accountKey;
      fr.memo = accountKey ? firstrunMemoRead(readStorage(storage, FIRSTRUN_KEY + accountKey)) : null;
    }
    return fr.memo;
  }
  /* 처음 안내가 아직 남은 회원인가(firstrunOf와 같은 셈, 다시 열기는 빼고). 원클릭 콕핏 링크와 사무실 탭 점이 이 값으로 안내를 알린다(Fable 최종 F1) */
  function firstrunDue(state) {
    return memberShown(state) && !!state.accountKey && (!frMemo(state.accountKey) || (!!tour.prefs() && !tour.prefs().tutorialCompletedAt && typeof prefsApi?.completeTutorial === 'function'));
  }
  /* 내 PC 진단 값을 읽는다. 본체는 10분 넘은 값이면 다시 재고 답한다(pc-profile.cjs refresh). 늦게 온 답은 그 계정일 때만 받는다.
     다시 읽는 동안에는 앞 값을 그대로 보인다(새 값이 오면 바꾼다) */
  function frPcRead(accountKey) {
    if (!pcBridge || (fr.pc && !fr.pcStale) || fr.pcLoading || fr.account !== accountKey) return;
    const my = ++fr.pcSeq;
    fr.pcLoading = true; fr.pcStale = false;
    void Promise.resolve().then(() => pcBridge.snapshot()).catch(() => null).then(res => {
      if (disposed || my !== fr.pcSeq || fr.account !== accountKey) return;
      fr.pcLoading = false;
      fr.pc = res && typeof res === 'object' ? res : { ok: false };
      render();
    });
  }
  /* 카드의 장면. 마쳤고 다시 열지 않았으면 null이다. AI 팀은 사무실 일 맡기기가 도는 판에서만(사무실 판에 tasking이 실려 옴, office-room.mjs와 같은 셈) */
  function firstrunOf(state, scenes, ahead) {
    if (!memberShown(state) || !state.accountKey) return null;
    const memo = frMemo(state.accountKey);
    // 회원 설정에 처음 안내를 마친 때가 없으면(새 회원, 또는 설정에서 안내를 다시 보기로 했을 때) 보고 스타일과 실행 권한을 고르도록 카드를 다시 세운다
    // 마친 때를 적는 길(completeTutorial)이 없는 본체에서는 이 PC에 적은 값만 본다. 안 그러면 마쳐도 카드가 끝없이 다시 선다
    const prefs = tour.prefs(), prefsDue = !!prefs && !prefs.tutorialCompletedAt && typeof prefsApi?.completeTutorial === 'function';
    if (memo && !fr.open && !prefsDue) return null;
    // 「자세히」(내 PC 진단 판)에서 다시 재고 돌아왔을 수 있다
    if (fr.pcAside && aside !== 'pc') { fr.pcAside = false; fr.pcStale = true; }
    frPcRead(state.accountKey);
    const res = key => (readApi[key] && reads[key].account === state.accountKey ? reads[key].result : null);
    const off = res('office');
    return firstrunScene({ reopen: !!memo && fr.open, prefs, prefsState: !tour.available || prefs ? null : tour.failed() ? 'error' : 'loading', saving: !!fr.saving, error: fr.error, plan: res('bizplan'), planReading: frPlanReading(), tasking: off?.available === true && Array.isArray(off?.tasking?.tasks), pc: fr.pc, pcReading: fr.pcLoading, pcOn: !!pcBridge,
      features: pcFeatures(state), backup: scenes.backup, backupRaw: res('backup'), choice: fr.choice, change: fr.change, memo, next: ahead });
  }
  /* 「이대로 시작」. 추천값과 바꾸기에서 고른 것을 이 PC에 적고, 켤 기능을 켠 뒤 줄의 앞 카드로 간다(놓은 계획서를 본체가 읽는 중이면 넣은 것으로 적는다).
     업무 폴더 보호는 「한 번에 처리」 카드의 「보호 시작」과 같은 길로 부른다. Windows 확인 한 번과 그 뒤의 화면은 원클릭 카드가 잇는다 */
  function firstrunStart() {
    const state = machine.read();
    if (disposed || !todo.open || clientMode() !== 'app' || space !== 'solio' || !memberShown(state) || !state.accountKey) return false;
    if (fr.saving) return true;
    const sc = firstrunOf(state, readScenes(state), []);
    // 회원 설정을 읽는 중이거나 읽지 못했으면 마치지 않는다(늦게 온 설정이 카드를 한 번 더 세우지 않게)
    if (!sc || sc.main.off) return false;
    const { reportStyle, permissionMode } = sc.apply;
    if (!reportStyle || !permissionMode || (typeof prefsApi?.completeTutorial !== 'function' && typeof prefsApi?.update !== 'function')) return firstrunFinish(state.accountKey, sc);
    // 고른 보고 스타일과 실행 권한을 먼저 저장한다. 저장이 된 뒤에만 카드를 닫고, 안 되면 고른 값 그대로 까닭을 보인다
    const picked = { reportStyle, permissionMode }, account = state.accountKey, ticket = fr.saving = {}, given = frPlanReading();
    fr.error = '';
    fr.choice = { ...fr.choice, ...picked };
    render();
    void Promise.resolve().then(() => (typeof prefsApi.completeTutorial === 'function' ? prefsApi.completeTutorial(picked) : prefsApi.update(picked))).catch(() => null).then(res => {
      // 그사이 계정이 바뀌었으면 앞 회원의 답이다. 지금 화면에 쓰지 않는다
      if (disposed || fr.saving !== ticket || fr.account !== account || machine.read().accountKey !== account) return;
      fr.saving = null;
      if (!res || res.ok === false) { fr.error = FIRSTRUN_SAVE_FAILED; render(); return; }
      firstrunFinish(account, sc, { given, saved: res.preferences ? res : { ok: true, preferences: { ...(tour.prefs() || {}), ...picked, tutorialCompletedAt: now() } } });
    });
    return true;
  }
  function firstrunFinish(account, sc, { given = false, saved = null } = {}) {
    const memo = firstrunMemoAfter(sc.apply, fr.memo, now(), { given: given || frPlanReading() });
    fr.memo = memo; fr.open = false; fr.change = false; fr.choice = { team: null, backup: null }; fr.error = '';
    writeStorage(storage, FIRSTRUN_KEY + account, JSON.stringify(memo));
    if (saved) tour.accept(saved, account);
    if (sc.apply.backupArg) {
      const startAsk = backupStartAsk = { account, at: now(), seq: null };
      const call = backupAction('backup-start', sc.apply.backupArg, { anywhere: true });
      void Promise.resolve(call || { ok: false }).catch(() => ({ ok: false })).then(res => {
        if (disposed || startAsk !== backupStartAsk) return;
        if (!res || res.ok === false) backupStartAsk = null; else startAsk.seq = reads.backup.seq;
        render();
      });
    }
    // 끝낸 일로 알림에 한 줄 남기고, 구가 한 번 웃는다
    todoMemo(account);
    todo.memo = { ...todo.memo, fin: [...(Array.isArray(todo.memo.fin) ? todo.memo.fin : []), { key: 'firstrun:' + memo.at, at: memo.at, where: '처음 안내', say: '솔리오를 이 PC에 맞춰 두었습니다.' }] };
    todoSave();
    todo.flash += 1;
    // 처음 안내를 마치면 겹창을 닫고 오늘로 돌아온다. 다음 일감 카드로 넘어가지 않는다. 목록은 맨 위 일부터 보인다(한 목록 설계 3-7)
    firstrunLeave();
    listCtl.first();
    render();
    return true;
  }
  /* 처음 안내의 그릇(일감 겹창)을 닫고 오늘로 돌아온다. 초점은 오늘의 머리 글에 둔다 */
  function firstrunLeave() {
    if (!todo.open) return;
    todo.open = false;
    prog = 'oneclick';
    focus('oneclick');
  }
  /* 오늘의 「처음 안내 시작하기」(한 목록 설계 3-7) */
  function firstrunShow() {
    const state = machine.read();
    if (!firstrunDue(state) || !todoStart({ keepFocus: true })) return false;
    focus('firstrun');
    render();
    return true;
  }
  /* 계획서를 놓거나(files) 고르면(pick) 본체가 읽는 동안 그 단계에 「읽고 있습니다」를 두고, 받았거나 못 받은 까닭을 남겼으면 사업계획서 원클릭 방으로 잇는다(동의와 심사는 그 방이 한다).
     고르기 창을 닫았으면 카드에 그대로 남는다. 처음 안내는 마치지 않는다: 나머지 단계는 「이대로 시작」을 눌러야 적고 켠다(검수 A1, 방에서 돌아오면 카드가 다시 선다) */
  function firstrunPlan(files = null) {
    const api = options.solioBizplan;
    if (!api || (files ? typeof api.dropFiles !== 'function' || !files.length : typeof api.act !== 'function') || frPlanReading()) return false;
    const mine = fr, at = now();
    fr.planWait = at;
    render();
    void Promise.resolve().then(() => (files ? api.dropFiles(files) : api.act('pick', {}))).catch(() => null).then(res => {
      // 그사이 계정이 바뀌었으면(fr을 새로 만든다) 그 계정의 카드와 줄을 건드리지 않는다
      if (disposed || mine !== fr || fr.planWait !== at) return;
      fr.planWait = 0;
      syncRead('bizplan', { again: true });
      // 그사이 다른 방이나 공간으로 갔으면 끌고 가지 않는다. 카드의 계획서 단계가 받은 상태를 보인다.
      // 읽는 사이 「이대로 시작」으로 마치고 오늘에 있으면 그대로 잇는다. 못 받은 까닭도 그 방이 말한다
      const here = todo.open || (prog === 'oneclick' && !inbox.open);
      const go = res && typeof res === 'object' && res.code !== 'CANCELLED' && here && !aside && !switchOpen && space === 'solio';
      if (!go || !openBizplan()) render();
    });
    return true;
  }
  function firstrunAct(id) {
    const state = machine.read();
    if (disposed || !todo.open || clientMode() !== 'app' || space !== 'solio' || !memberShown(state) || busyAction !== null) return false;
    const arg = typeof id === 'string' ? id : '';
    if (arg === 'start') return firstrunStart();
    if (arg === 'prefs-retry') { if (tour.loading()) return true; void tour.reload(); render(); return true; }
    // 저장을 기다리는 동안에는 고르거나 닫지 않는다(저장하는 값과 화면이 어긋나지 않게)
    if (fr.saving && !['plan-pick', 'plan-open', 'pc-more'].includes(arg)) return true;
    if (/^(?:style|perm):/.test(arg)) fr.error = '';
    if (arg === 'change') { fr.change = !fr.change; render(); return true; }
    if (arg === 'close') return firstrunClose();
    if (arg === 'plan-pick') return firstrunPlan();
    if (arg === 'plan-open') return openBizplan();
    // 「자세히」: 내 PC 진단 판. 「돌아가기」는 이 첫 화면으로 온다(openAside의 asideBack)
    if (arg === 'pc-more') { openAside('pc'); fr.pcAside = aside === 'pc'; return fr.pcAside; }
    const [what, value] = arg.split(':');
    if (what === 'team' && ['claude', 'gpt'].includes(value)) { fr.choice = { ...fr.choice, team: value }; render(); return true; }
    if (what === 'backup' && ['on', 'later'].includes(value)) { fr.choice = { ...fr.choice, backup: value }; render(); return true; }
    if (what === 'style' && ['detailed', 'brief', 'ultrabrief'].includes(value)) { fr.choice = { ...fr.choice, reportStyle: value }; render(); return true; }
    if (what === 'perm' && ['readonly', 'confirm', 'auto_scoped'].includes(value)) { fr.choice = { ...fr.choice, permissionMode: value }; render(); return true; }
    return false;
  }
  /* 설정 방의 「처음 안내 다시 열기」: 방을 닫고 오늘 위에 처음 안내를 다시 세운다. 고른 값은 앞서 적은 것에서 시작한다 */
  function firstrunReopen() {
    const state = machine.read();
    if (!memberShown(state) || !state.accountKey || space !== 'solio') return false;
    frMemo(state.accountKey);
    closeAside({ focusBack: false });
    if (!fr.saving) { fr.change = false; fr.choice = { team: null, backup: null }; fr.error = ''; }
    fr.open = true; fr.pcStale = true;
    if (!todoStart({ keepFocus: true })) { fr.open = false; return false; }
    focus('firstrun');
    render();
    return true;
  }
  /* 다시 연 처음 안내의 「닫기」(와 Esc): 적지도 켜지도 않고 내린다. 오늘로 돌아오고 초점은 머리 글에 둔다. 처음 들어온 회원의 안내에는 「닫기」가 없다 */
  function firstrunClose() {
    if (!fr.open || !fr.memo) return false;
    if (fr.saving) return true;
    fr.error = '';
    fr.open = false; fr.change = false; fr.choice = { team: null, backup: null };
    firstrunLeave();
    render();
    return true;
  }
  /* 설정 방에 「처음 안내」 줄을 「이 PC」 줄 다음에 끼운다(설정 방의 줄 짜임은 solio-rooms.mjs settingsRoom이 가진다) */
  function withFirstrunRow(scene, state) {
    const set = scene?.settings;
    if (!set || !Array.isArray(set.rows) || space !== 'solio' || !memberShown(state) || !state.accountKey) return scene;
    const row = firstrunSettingsRow(frMemo(state.accountKey)), at = set.rows.findIndex(r => r && r.key === 'pc');
    const rows = at >= 0 ? [...set.rows.slice(0, at + 1), row, ...set.rows.slice(at + 1)] : [...set.rows, row];
    if (motifable(state)) rows.push(motifSettingsRow());
    if (exportable(state)) rows.push(exportSettingsRow());
    return { ...scene, settings: { ...set, rows } };
  }
  /* ── 「알림함」(docs/디자인/솔리오_알림함_20261202/README.md, 장면과 기록은 solio-inbox.mjs) ──
     지금 방 위에 겹쳐 서는 한 장이다. 뒤 방은 그대로 두고(todo.open · aside · prog를 건드리지 않는다) 화면이 보이지만 않게 가린다.
     memo: 이 PC에 계정마다 적은 기록. rows: 마지막으로 센 줄(누른 줄을 찾고, 닫을 때 읽은 것으로 적는다). at: 열 때 있던 방.
     resume: 알림함에서 설정을 열었다. 그 방을 닫으면 알림함으로 돌아온다. look: 그때 보일 설정 줄(화면이 그 줄까지 한 번 내린다) */
  const freshInbox = () => ({ account: null, memo: null, open: false, all: false, at: '', resume: false, look: null, rows: [] });
  let inboxLooks = 0;
  let inbox = freshInbox();
  const inboxPlace = () => [prog, aside || '', todo.open ? 1 : 0].join('|');
  function inboxMemo(accountKey) {
    if (inbox.account !== accountKey) {
      // 계정이 바뀌어도 앞 계정에서 보고 있던 줄은 그 계정의 기록에 읽은 것으로 남긴다
      inboxShut();
      inbox = freshInbox();
      inbox.account = accountKey;
      const raw = readStorage(storage, INBOX_KEY + accountKey);
      inbox.memo = inboxMemoRead(raw, now());
      // 처음 켠 때(base)를 바로 적는다. 그래야 다음에 켰을 때 그사이 일어난 일이 새 알림이 된다
      if (!raw) writeStorage(storage, INBOX_KEY + accountKey, JSON.stringify(inbox.memo));
    }
    return inbox.memo;
  }
  function inboxSave(memo) {
    if (memo === inbox.memo || !inbox.account) return;
    inbox.memo = memo;
    writeStorage(storage, INBOX_KEY + inbox.account, JSON.stringify(memo));
  }
  /* 닫는다(그리지 않는다). 열려 있던 동안 선 줄을 읽은 것으로 적는다. 다른 방이나 공간, 계정으로 가는 길이 모두 부른다(설계 검토 1) */
  function inboxShut() {
    inbox.resume = false;
    if (!inbox.open) return false;
    inbox.open = false; inbox.all = false;
    inboxSave(inboxRead(inbox.memo, inbox.rows.map(r => r.key), now()));
    inbox.rows = inbox.rows.map(r => (r.fresh ? { ...r, fresh: false } : r));
    return true;
  }
  function inboxOpen() {
    const state = machine.read();
    if (disposed || clientMode() !== 'app' || space !== 'solio' || !memberShown(state) || !state.accountKey || busyAction !== null || talkAs || overlayAs) return false;
    if (switchOpen) { switchOpen = false; fanPin = false; feedback.switch = ''; }
    todayNote = '';
    inboxMemo(state.accountKey);
    inbox.open = true; inbox.all = false; inbox.resume = false; inbox.at = inboxPlace();
    focus('inbox');
    render();
    return true;
  }
  /* 「돌아가기」 · Esc · 단추를 다시 누름. 뒤에 있던 방이 그대로 보이고 초점은 알림 단추로 간다 */
  function inboxBack() {
    if (!inboxShut()) return false;
    // 알림함은 더 보기의 줄에서 연다. 닫으면 초점은 그 줄로, 다른 자리에서 찾기로 열었으면 머리의 지금 탭으로 간다
    focus(prog === 'more' ? 'more-row:inbox' : 'place');
    render();
    return true;
  }
  /* 알림함의 장면. 닫혀 있어도 새 알림 수를 센다. 회원이 아니면 null이고 단추도 서지 않는다 */
  function inboxOf(state, scenes, programs, at, t, count = null) {
    if (!memberShown(state) || !state.accountKey) { if (inbox.account) { inboxShut(); inbox = freshInbox(); } return null; }
    const time = now(), res = key => (readApi[key] && reads[key].account === state.accountKey ? reads[key].result : null);
    let version = '';
    try { version = roomOptions.environment?.()?.version || ''; } catch { version = ''; }
    const facts = inboxFacts({ subs: sol.account === state.accountKey ? sol.snapshot : null, bizplan: res('bizplan'), backup: scenes.backup, backupRaw: res('backup'), office: res('office'), fin: todoMemo(state.accountKey).fin, version }, time);
    let memo = inboxStep(inboxMemo(state.accountKey), facts, time);
    // 사람이 모르는 길(원클릭 화면이 열려 그 방으로 데려감 따위)로 방이 바뀌었으면 알림함을 닫는다
    if (inbox.open && inbox.at !== inboxPlace()) { inboxSave(memo); inboxShut(); memo = inbox.memo; }
    const set = { queue: todoSeen.keys, cards: true, rooms: ['subs', 'bizplan', 'settings', ...programs.map(p => p.key), ...(typeof readApi.office?.collectSnapshot === 'function' ? ['collect'] : [])] };
    let rows = inboxRows({ memo, facts, ...set }, time);
    // 이미 눈앞에 있던 것은 새 알림이 아니다: 오늘의 줄로 서 있는 일, 찾은 것이 오늘에 줄로 서는 자료 모으기, 열려 있는 AI 심사와 AI 직원 방의 결과
    const front = clientMode() === 'app' && layerFor(state, 'app') === 'app' && !inbox.open && !aside && !switchOpen && !talkAs && !overlayAs && !isHidden(), seen = rows.filter(r => r.card).map(r => r.key);
    const look = front && !todo.open ? { oneclick: r => r.key.startsWith('task:') && r.act?.room === 'collect', office: r => r.key.startsWith('task:') && r.act?.room === 'office', bizplan: r => r.key.startsWith('biz:') || r.key.startsWith('bizfail:'), more: r => officeSeen(state.accountKey, r, time) }[at] : null;
    if (look) seen.push(...rows.filter(r => r.fresh && look(r)).map(r => r.key));
    const read = inboxRead(memo, seen, time);
    if (read !== memo) { memo = read; rows = inboxRows({ memo, facts, ...set }, time); }
    inboxSave(memo);
    inbox.rows = rows;
    return { ...(aside === 'settings' && inbox.look ? { look: inbox.look } : {}), ...inboxScene({ rows, open: inbox.open, all: inbox.all, todo: count ?? (t?.count || 0), load: todoSeen.load, names: inboxNames(todoSeen.load) }) };
  }
  /* 알림함의 「할 일 보기」: 오늘을 열고 그 줄을 고른다. 견적 문의면 문의 묶음에서 그 문의를 펼친다. 줄이 이미 빠졌으면 첫 줄이다(한 목록 설계 3-7) */
  function openTodoCard(key) {
    const id = 'queue:' + safeKey(key), reply = String(key).startsWith('quote:');
    listCtl.select(reply ? 'queue:replies' : id, reply ? id : null);
    return roomGo('oneclick');
  }
  /* openRow: 그 줄을 펼친 채 연다(콕핏 「최신 유지」에서 업데이트 줄, 2026-12-06) */
  function inboxSettings(key, { openRow = false } = {}) {
    openAside('settings', { back: { key, act: '' }, row: openRow ? key : null });
    if (aside !== 'settings') return false;
    inbox.look = { key, seq: ++inboxLooks };
    render();
    return true;
  }
  function inboxGo(row) {
    const a = row?.act;
    if (!a) return false;
    if (a.todo) return openTodoCard(a.todo);
    if (a.room === 'bizplan') return openBizplan();
    if (a.room === 'settings') return inboxSettings('update', { openRow: true });
    if (a.room === 'collect') return openCollect();
    if (!roomGo(a.room, { keepFocus: a.room === 'office' })) return false;
    // 맡긴 일이면 사무실이 그 일의 부서 대화를 고르고 그 말로 간다(카드의 「사무실에서 보기」와 같다)
    if (a.room === 'office') { focus('office-head'); if (a.task) void office.handle({ act: 'chat-task', arg: a.task }); render(); }
    return true;
  }
  function inboxAct(arg) {
    const state = machine.read();
    if (disposed || clientMode() !== 'app' || space !== 'solio' || !memberShown(state)) return false;
    if (arg === 'toggle') return inbox.open ? inboxBack() : inboxOpen();
    if (!inbox.open) return false;
    if (arg === 'close') return inboxBack();
    if (arg === 'more') { inbox.all = true; render(); return true; }
    if (arg === 'reload') { todoReload(); return true; }
    // 「배너와 조용한 시간 설정」: 설정 방의 「알림」 줄을 펴서 연다. 닫으면 알림함으로 돌아온다
    if (arg === 'settings') { inbox.resume = inboxSettings('notice'); return inbox.resume; }
    return arg.startsWith('row:') ? inboxGo(inbox.rows.find(r => r.key === arg.slice(4))) : false;
  }
  function todoReload() { feats.retry = true; syncRead('office', { again: true }); featsSettle(); syncRead('backup', { again: true }); syncRead('bizplan', { again: true }); void reread(); render(); }
  /* ── 오늘 한 목록의 동작(한 목록 설계 3-5) ──
     일감: 줄의 열쇠 하나에 대해 그 방이 이미 가진 길을 부르고, 결과는 조정기가 그 줄에 남긴다. 끝냄(mark)은 조정기가 장부와 함께 적으므로 여기 오지 않는다.
     still은 누를 때의 계정이 그대로인지다. 다르면 답을 버린다 */
  function queueAct(key, actId, still) {
    const state = machine.read();
    const item = todoLive(state, readScenes(state))?.queue.find(i => i.key === key);
    const a = item?.acts.find(x => x.id === actId);
    if (!item || !a) return { stale: true };
    if (todoCalls.has(key)) return { ok: true };
    const run = a.run || {};
    if (a.kind === 'mail') {
      todoCalls.add(key);
      return Promise.resolve().then(() => (readApi.office?.taskAction && run.task ? readApi.office.taskAction(run.task.id, run.task.kind) : { ok: false })).catch(() => ({ ok: false })).then(async res => {
        todoCalls.delete(key);
        if (!still()) return { stale: true };
        const opened = !!res && res.ok !== false, whole = opened && res.body !== false;
        let copied = false;
        if (!whole && run.copy) { try { copied = (await view.copyText?.(run.copy)) === true; } catch { copied = false; } }
        if (whole) return { ok: true, copied: true, note: item.mailed || '' };
        if (opened) return { ok: true, copied: true, note: copied ? MAIL_NOTE.headCopied : MAIL_NOTE.head };
        return copied ? { ok: true, copied: true, note: MAIL_NOTE.copied } : { ok: false, note: MAIL_NOTE.fail };
      });
    }
    if (a.kind === 'copy') {
      return Promise.resolve(view.copyText?.(run.copy)).catch(() => false).then(ok => (ok ? { ok: true, copied: true, note: item.copied || '' } : { ok: false, note: '복사하지 못했습니다. AI 직원에서 답을 열어 복사해 주세요.' }));
    }
    if (a.kind === 'go') {
      const went = run.aside ? (openAside(run.aside), aside === run.aside) : run.prog ? showProgram(run.prog) : run.bizplan ? openBizplan({ line: run.bizplan.open }) : run.collect ? openCollect() : false;
      if (!went) return { ok: false, note: '그 방을 지금 열 수 없습니다. 잠시 뒤 다시 눌러 주세요.' };
      todo.pressed.set(key, listPressed(item));
      if (run.prog && run.officeTask) { focus('office-head'); void office.handle({ act: 'chat-task', arg: run.officeTask }); render(); }
      else if (run.prog && run.office) { void office.handle(run.office); render(); }
      else if (run.prog) { focus('office-head'); render(); }
      return { ok: true };
    }
    if (run.firstrun === 'plan-none') {
      const memo = frMemo(state.accountKey);
      if (memo) { fr.memo = { ...memo, plan: 'none' }; writeStorage(storage, FIRSTRUN_KEY + state.accountKey, JSON.stringify(fr.memo)); }
      return { ok: true, gone: true, say: '계획서 없이 시작합니다. 나중에 내 가게의 AI 심사에서 넣을 수 있습니다.' };
    }
    let call = null, startAsk = null;
    if (run.task) call = Promise.resolve().then(() => (readApi.office?.taskAction ? readApi.office.taskAction(run.task.id, run.task.kind) : { ok: false }));
    else if (run.office) call = office.handle(run.office);
    else if (run.backup) {
      // 시작을 누른 표시를 든다. 본체가 방 안에 첫 화면을 열면 그 방으로 데려간다(followBackupStart)
      if (run.backup[0] === 'backup-start') startAsk = backupStartAsk = { account: state.accountKey, at: now(), seq: null };
      call = backupAction(run.backup[0], run.backup[1], { anywhere: true }) || Promise.resolve({ ok: false });
    }
    if (call === null) return { ok: false };
    todoCalls.add(key);
    todo.pressed.set(key, listPressed(item));
    return Promise.resolve(call).catch(() => ({ ok: false })).then(res => {
      todoCalls.delete(key);
      if (startAsk && startAsk === backupStartAsk) { if (!res || res.ok === false) backupStartAsk = null; else startAsk.seq = reads.backup.seq; }
      if (!still()) return { stale: true };
      if (run.office || run.task) syncRead('office', { again: true });
      if (res && res.ok === false) { todo.pressed.delete(key); return { ok: false, note: a.kind === 'open' ? '창을 열지 못했습니다. 그 방에서 확인해 주세요.' : '여기서 끝내지 못했습니다. 그 방에서 확인해 주세요.' }; }
      if (res?.view === true) showProgram('backup');
      return { ok: true, note: a.kind === 'open' ? item.wait || '' : '' };
    });
  }
  /* 일감을 끝냈거나 되돌렸다. 조정기가 장부를 먼저 적고 부르므로 그 카드는 아직 줄에 있다(한 목록 설계 3-4). 끝낸 일 칸에도 한 줄을 남기거나 거둔다 */
  function listQueueDone(key, on) {
    const state = machine.read();
    if (!memberShown(state) || !state.accountKey) return { saved: false };
    const memo = todoMemo(state.accountKey), fin = Array.isArray(memo.fin) ? memo.fin : [];
    if (on) {
      todo.pressed.delete(key);
      const card = todoLive(state, readScenes(state))?.queue.find(i => i.key === key), at = now();
      todo.memo = { ...memo, done: { ...memo.done, [key]: at }, fin: card?.done ? [...fin, { key, at, where: card.where || '', say: card.done }] : fin };
    } else {
      const done = { ...memo.done }, i = fin.map(f => f?.key).lastIndexOf(key);
      delete done[key];
      todo.memo = { ...memo, done, fin: i < 0 ? fin : fin.filter((_, j) => j !== i) };
    }
    return { saved: todoSave() };
  }
  /* 사업 점검 줄의 동작. 답의 새 판으로 목록을 다시 짓는다. 고르기 창에서 취소했으면 아무 일도 없었던 것이다 */
  const OPS_NOTE = Object.freeze({
    fail: '사업 점검에서 끝내지 못했습니다. 사업 점검에서 확인해 주세요.',
    stale: '그사이 자료가 바뀌어 다시 읽었습니다. 확인하고 다시 눌러 주세요.',
    open: '사업 점검을 열지 못했습니다. 잠시 뒤 다시 눌러 주세요.',
    estimate: '견적 비서를 열지 못했습니다. 잠시 뒤 다시 눌러 주세요.',
    copied: '초안을 복사했습니다. 붙여 넣어 보내 주세요.',
    copyFail: '복사하지 못했습니다. 사업 점검에서 초안을 열어 복사해 주세요.',
  });
  /* 오늘 목록의 돈 줄(solio-today-money.mjs). 적는 일은 본체의 매출 장부가 누를 때 본 값과 지금 장부를 다시 견준 뒤에만 한다.
     답에는 새로 읽은 요약이 들어 있어 그것으로 줄을 다시 세운다 */
  const MONEY_NOTE = Object.freeze({
    open: '매출 관리를 열지 못했습니다. 찾기(Ctrl K)에서 「구독과 정산」을 열고 매출 관리를 눌러 주세요.',
    fail: '매출 장부에 적지 못했습니다. 매출 관리에서 확인해 주세요.',
    packFail: '파일을 만들지 못했습니다. 저장 공간을 확인하고 다시 눌러 주세요.',
    copied: '글을 복사했습니다. 붙여 넣어 보내 주세요.',
    copyFail: '복사하지 못했습니다. 글을 직접 골라 복사해 주세요.',
    packed: '파일 둘을 만들고 폴더를 열었습니다. 메일에 붙여 보내 주세요.',
    packedShut: '파일 둘을 「{name}」 폴더에 만들었지만 폴더를 열지 못했습니다. 매출 관리의 「입력 폴더 열기」로 여는 폴더 옆, 「내보내기」 폴더 안에 있습니다.',
  });
  function moneyListAct(m, still) {
    if (m.open) {
      if (oneclickRun({ kind: 'room', key: 'subs' }) !== true) return { ok: false, note: MONEY_NOTE.open };
      return view.openRevenue?.() === true ? { ok: true } : { ok: false, note: MONEY_NOTE.open };
    }
    if (m.copy) return Promise.resolve(view.copyText?.(m.copy)).catch(() => false).then(ok => (ok ? { ok: true, copied: true, note: MONEY_NOTE.copied } : { ok: false, note: MONEY_NOTE.copyFail }));
    const { row: _row, say, ...input } = m, account = extraAccount();
    if (!moneyApi || !account || !input.do) return { ok: false, note: MONEY_NOTE.fail };
    return Promise.resolve().then(() => moneyApi.snapshot(account, input)).catch(() => null).then(r => {
      if (!still()) return { stale: true };
      if (r?.ok !== true) { void extraRead('money'); return { ok: false, note: r?.code === 'INVALID' && typeof r.message === 'string' ? r.message : input.do === 'packVat' ? MONEY_NOTE.packFail : MONEY_NOTE.fail }; }
      // 먼저 시작한 읽기가 늦게 와도 이 답을 덮지 못하게 세대를 올린다
      const x = extra.money;
      // 적기는 했는데 다시 읽지 못했으면(again) 줄은 다시 읽은 뒤에 맞춘다
      if (r.again === true) void extraRead('money');
      else { x.seq += 1; x.account = account; x.snap = r; x.got = 'ok'; }
      if (input.do === 'packVat') return { ok: true, next: 'copy', note: r.opened ? MONEY_NOTE.packed : MONEY_NOTE.packedShut.replace('{name}', typeof r.packed === 'string' && r.packed ? r.packed : '부가세') };
      return { ok: true, say: say || '', undo: r.undo ? { money: r.undo } : null, gone: r.again !== true && (input.do === 'sort' ? r.receipts?.month !== input.month : input.do === 'taxKind' && !r.vat) };
    });
  }
  function opsListAct(o, still) {
    if (o.money) return moneyListAct(o.money, still);
    if (o.panel) return openOpsPanel() === true ? { ok: true } : { ok: false, note: OPS_NOTE.open };
    if (o.estimate) {
      if (typeof options.onOpenEstimate !== 'function') return { ok: false, note: OPS_NOTE.estimate };
      return Promise.resolve().then(() => options.onOpenEstimate()).catch(() => null).then(r => (r?.ok ? { ok: true } : { ok: false, note: OPS_NOTE.estimate }));
    }
    if (o.copy) {
      const draft = (Array.isArray(opsData?.cards) ? opsData.cards : []).find(c => c && c.id === o.id)?.draft;
      if (typeof draft !== 'string' || !draft) return { stale: true };
      return Promise.resolve(view.copyText?.(draft)).catch(() => false).then(ok => (ok ? { ok: true, copied: true, note: OPS_NOTE.copied } : { ok: false, note: OPS_NOTE.copyFail }));
    }
    const api = getOpsApi(), action = o.choose ? 'choose' : o.make ? 'export' : o.connect ? 'connect' : o.create ? 'setup' : '';
    if (!action || !api || typeof api.run !== 'function' || !opsAllowed() || typeof opsData?.revision !== 'string') return { ok: false, note: OPS_NOTE.fail };
    const input = { action, revision: opsData.revision, ...(o.choose ? { id: o.id, choice: o.choose } : o.make ? { id: o.id } : {}) };
    return Promise.resolve().then(() => api.run(input)).catch(() => null).then(res => {
      if (!still()) return { stale: true };
      if (res?.ok === true && res.data && typeof res.data === 'object') {
        // 먼저 시작한 읽기가 늦게 와도 이 답을 덮지 못하게 세대를 올린다
        opsGen += 1; opsData = res.data; opsStatus = 'ready';
        // 파일 저장은 줄을 끝내지 않는다. 본체가 말한 저장한 폴더 이름을 그 줄의 결과로 보인다
        if (o.make) return { ok: true, note: typeof res.data.message === 'string' && res.data.message ? res.data.message : '자료를 저장했습니다.' };
        // 새 폴더는 본체가 빈 양식을 만들고 다음 일(시트에 적고 저장한 뒤 다시 읽기)을 답에 싣는다. 그 글을 알림으로 쓴다(Fable 화면 검수 F3)
        if (o.create && typeof res.data.message === 'string' && res.data.message) return { ok: true, gone: true, say: res.data.message };
        return o.choose ? { ok: true, say: '사업 점검에 적었습니다.' } : { ok: true, gone: true, say: '업무 폴더를 연결했습니다.' };
      }
      if (res?.code === 'CANCELLED') return { stale: true };
      if (res?.code === 'STALE') { requestOpsSnapshot(true); return { ok: false, note: OPS_NOTE.stale }; }
      return { ok: false, note: OPS_NOTE.fail };
    });
  }
  /* 오늘 목록 공고 줄의 「원문 열기」(한 목록 설계 3-3 ④). 번호 둘만 보내고, 본체가 기록의 주소를 출처 목록의 도메인인지 본 뒤 기본 브라우저로 연다(notice-link.cjs).
     열었으면 그 공고 판에 본 표시를 보낸다(3-4). 공고가 바뀌어 찾지 못했으면 공고 판을 다시 읽는다 */
  function collectSourceAct(args, still) {
    const api = readApi.office;
    if (typeof api?.featureAction !== 'function') return { ok: false, note: COLLECT_TEXT.sourceFailed };
    return Promise.resolve().then(() => api.featureAction(CONTESTS_FEATURE, SOLIO_SEAT, 'open', args)).catch(() => null).then(res => {
      if (!still()) return { stale: true };
      if (res?.ok === true) {
        void Promise.resolve().then(() => api.featureAction(CONTESTS_FEATURE, SOLIO_SEAT, 'seen', { readId: args.readId })).catch(() => null);
        return { ok: true, note: COLLECT_TEXT.sourceOpened };
      }
      if (res?.code === 'NOT_FOUND') void deskRead({ again: true });
      return { ok: false, note: collectSourceSay(res) };
    });
  }
  /* 정해진 때에 솔리오가 스스로 하는 일의 부탁(켜기, 끄기, 자리 바꾸기, 원문 열기, 넘기기와 되돌리기). 본체가 적은 뒤의 판을 다시 읽고 답한다.
     부탁에는 지금 계정으로 읽은 판의 열쇠를 함께 보낸다. 계정이 바뀐 뒤 늦게 닿은 부탁은 본체가 거절한다 */
  function botAct(p, still) {
    if (!botsReadApi || typeof botsReadApi.act !== 'function') return { ok: false, note: botFailSay('') };
    const key = extraOf('bots', machine.read())?.key;
    return Promise.resolve().then(() => botsReadApi.act({ ...p, key })).catch(() => null).then(async r => {
      if (!still()) return { stale: true };
      if (p.type !== 'source' || r?.ok !== true) await extraRead('bots');
      if (r?.ok !== true) return { ok: false, note: botFailSay(r?.code) };
      return { ok: true, note: p.type === 'source' ? BOT_TEXT.opened : '', say: p.type === 'on' ? BOT_TEXT.onSaid : '' };
    });
  }
  /* 「내 가게」의 그 구역. 펼치고 접는 것과 하는 중, 결과 한 줄만 쥔다. 적는 글은 화면이 쥐고 있다가 누를 때 함께 온다 */
  const freshShopBot = (account = null, open = false) => ({ account, open, busy: false, note: '', fail: false });
  let shopBot = freshShopBot();
  function shopBotAct(what, values) {
    const account = extraAccount();
    if (!account || (shopBot.account === account && shopBot.busy)) return false;
    if (what === 'open' || what === 'close') { shopBot = freshShopBot(account, what === 'open'); render(); return true; }
    if (!['on', 'place', 'off'].includes(what)) return false;
    const mine = shopBot = freshShopBot(account, true);
    const at = what === 'off' ? null : botPlaceOf({ sido: values?.['bot.sido'], sigungu: values?.['bot.sigungu'] });
    if (at && !at.ok) { mine.note = at.note; mine.fail = true; render(); return true; }
    mine.busy = true;
    render();
    const still = () => !disposed && shopBot === mine && extraAccount() === account;
    void Promise.resolve(botAct({ type: what, ...(at ? { sido: at.sido, sigungu: at.sigungu } : {}), ...(what === 'on' ? { consent: BOT_CONSENT } : {}) }, still)).then(r => {
      if (!still()) return;
      mine.busy = false;
      if (r?.ok === true) shopBot = freshShopBot(account); else { mine.note = r?.note || botFailSay(''); mine.fail = true; }
      render();
    });
    return true;
  }
  /* 「내 가게」의 「전화 문의」 구역(12-19 3판). 펼치고 접는 것과 하는 중, 결과 한 줄만 쥔다.
     켜고 끄기에는 지금 계정으로 읽은 판의 열쇠를 함께 보낸다. 계정이 바뀐 뒤 늦게 닿은 부탁은 본체가 거절한다 */
  const freshShopCalls = (account = null, open = false) => ({ account, open, busy: false, note: '', fail: false });
  let shopCalls = freshShopCalls();
  function shopCallsAct(what) {
    const account = extraAccount();
    if (!account || (shopCalls.account === account && shopCalls.busy)) return false;
    if (what === 'open' || what === 'close') { shopCalls = freshShopCalls(account, what === 'open'); render(); return true; }
    if (!['on', 'off'].includes(what) || !callsReadApi || typeof callsReadApi.act !== 'function') return false;
    const key = extraOf('calls', machine.read())?.key;
    const mine = shopCalls = freshShopCalls(account, true);
    mine.busy = true;
    render();
    const still = () => !disposed && shopCalls === mine && extraAccount() === account;
    // 계정이 바뀌거나 로그아웃해 결과를 버릴 때도 하는 중 표시는 풀어 둔다. 남으면 그 계정으로 돌아와도 켜고 끄기를 모두 거절한다
    const drop = () => { if (shopCalls === mine) shopCalls = freshShopCalls(); };
    void Promise.resolve().then(() => callsReadApi.act({ type: what, key, ...(what === 'on' ? { consent: CALLS_CONSENT } : {}) })).catch(() => null).then(async r => {
      if (!still()) return drop();
      await extraRead('calls');
      if (!still()) return drop();
      mine.busy = false;
      if (r?.ok === true) shopCalls = freshShopCalls(account); else { mine.note = callsFailSay(r?.code); mine.fail = true; }
      render();
    });
    return true;
  }
  /* 뒤 회차가 한 통 이상 받아쓰고 끝났으면 영업 봇 일지에 한 줄. 같은 회차는 같은 때라 한 번만 적힌다 */
  function callsJournal(account, snap) {
    const row = callsJournalRow(snap);
    if (row && account) officeNote(account, row);
  }
  /* 내 가게 정보 저장. 고친 칸만 보내면 본체가 지금 정본에 합친다. 저장했거나 판이 어긋났으면 새 판을 다시 읽는다 */
  function canonSaveAct(p, still) {
    const api = options.solioCanon;
    if (!api || typeof api.save !== 'function') return { ok: false, code: 'NOT_AVAILABLE' };
    return Promise.resolve().then(() => api.save(p)).catch(() => null).then(async r => {
      if (still() && (r?.ok === true || r?.code === 'VERSION_CONFLICT')) await extraRead('canon');
      return r || { ok: false };
    });
  }
  /* 상태줄의 「다시 읽기」: 목록의 원천을 모두 다시 읽는다 */
  function listReread() {
    todoReload();
    refreshOps();
    refreshAgendaToday();
    for (const k of ['canon', 'collect', 'money', 'bots', 'calls']) void extraRead(k);
    void deskRead({ again: true });
    return true;
  }
  let navSeq = 0;
  /* 커스텀 밖에서 온 이동(팔레트, 펼침, 콕핏 줄, 일감 카드, 다른 젤리 탭)은 커스텀 축을 풀어 점검실 · 사무실 흐름을 그대로 둔다.
     커스텀이 방을 여는 동안(customNav)은 풀지 않는다. 이동이 받아들여지지 않으면(false) 축을 되돌린다 */
  function outsideCustom(fn) {
    if (customNav) return fn();
    const was = [customAxis, customActiveKey, customMenuEdit];
    customAxis = false; customActiveKey = 'custom'; customMenuEdit = false;
    const ok = fn();
    if (ok !== true) [customAxis, customActiveKey, customMenuEdit] = was;
    return ok;
  }
  function todoStart(opts) { return outsideCustom(() => todoStartHere(opts)); }
  /* 일감 겹창을 연다. 겹창은 「처음 안내」의 그릇이라(한 목록 설계 3-7) 처음 안내가 남았거나 설정에서 다시 열었을 때만 연다. 그 밖에는 false */
  function todoStartHere({ keepFocus = false } = {}) {
    const state = machine.read();
    if (clientMode() !== 'app' || space !== 'solio' || !memberShown(state)) return false;
    if (!firstrunDue(state) && !fr.open) return false;
    navSeq += 1;
    inboxShut();
    if (switchOpen) { switchOpen = false; fanPin = false; feedback.switch = ''; }
    if (aside) { aside = null; rooms.close(); }
    asideBack = null;
    // 겹창 뒤에는 오늘이 있고, 「‹ 오늘」로 접으면 오늘로 돌아온다(설계 3-6절). AI 심사와 내 AI 세팅의 방은 겹창 뒤에 열린 채 남기지 않는다
    todayNote = '';
    if (prog === 'bizplan' || prog === 'more' || prog === SHOP || prog === 'office-oneclick' || prog === 'custom' || DESIGN_AXIS_PROGS.includes(prog)) prog = 'oneclick';
    todo.open = true;
    if (!keepFocus) focus('todo');
    render();
    return true;
  }
  /* 「SOLIO ⌄」 펼침의 방 목록과 머리의 「일감 · 사무실」 젤리 홈(솔리오_첫화면_20261201). 일감은 첫 화면(카드)이고,
     구독 · 원클릭 · 방문자 분석 · 계정 건강 · 사무실은 지금 그 방 그대로, 사업계획서는 모든 회원의 원클릭 방이다(12-02).
     그 방을 볼 수 없는 계정이면 false */
  function roomGo(key, opts) {
    // 설정 · 내 계정 · 커뮤니티 · 창(모티프 · 내보내기 · 서재)은 지금 방 위에 뜨는 덮개라 커스텀 축을 풀지 않는다
    if (['settings', 'account', 'community', 'motif', 'export', 'books', 'chief', 'shortform'].includes(key) || productRooms.has(key)) return roomGoHere(key, opts);
    return outsideCustom(() => roomGoHere(key, opts));
  }
  /* 「현황」의 세 칸 가운데 이 계정에 열린 것. 열림 조건은 예전 세 방 그대로다(방문자와 사이트는 생존 점검 다리가 있으면 모든 회원) */
  function statusCells(state, programs = programsFor(state, readScenes(state))) { return STATUS_CELLS.filter(k => programs.some(p => p.key === k) || (k === 'visits' && !!siteProbeApi)); }
  /* 현황 안에서 칸을 바꾼다. 커스텀에서 연 현황이면 커스텀 안에 남는다 */
  function statusGo(key) {
    if (!STATUS_CELLS.includes(key)) return false;
    if (!customAxis) return roomGo(key, { keepFocus: true });
    customNav = true;
    try { if (roomGo(key, { keepFocus: true }) !== true) return false; } finally { customNav = false; }
    // 커스텀 목록에 없는 칸이면 하위 탭에는 지금 칸이 없다. 앞 칸을 켜 둔 채로 두지 않는다
    customActiveKey = key;
    render();
    return true;
  }
  function roomGoHere(asked, { keepFocus = false, strict = false, checkup = false } = {}) {
    const state = machine.read();
    if (disposed || clientMode() !== 'app' || space !== 'solio' || !memberShown(state) || busyAction !== null) return false;
    // 옛 열쇠(사무실 원클릭, 커스텀, 디자인 스튜디오와 브랜드 팩)는 여기서 한 번만 새 자리로 푼다(설계 4-2절)
    const key = placeKey(asked);
    navSeq += 1;
    todayNote = '';
    // 내 가게 판이 아닌 곳으로 가면 판에서 누른 단추의 기억을 버린다. 그 방에서 「‹ 내 가게」로 바로 돌아올 때만 쓴다(GPT 판 2 GB1)
    if (key !== 'setup' && key !== 'design') shopRoom = '';
    // 옛 일감 자리는 오늘의 목록이다(한 목록 설계 4-4). 일감 겹창은 처음 안내의 그릇으로만 남는다(3-7)
    if (key === 'todo') return roomGoHere('oneclick', { keepFocus });
    if (key === 'bizplan') return openBizplan({ keepFocus });
    // 내 가게(머리의 탭과 옛 축 이름 design): 요약 한 장. 여기서 연 방에서 돌아오면 초점이 눌렀던 단추로 간다(한 목록 설계 4-2 판 2)
    if (key === 'setup' || key === 'design') {
      if (!state.accountKey) return false;
      inboxShut();
      if (switchOpen) { switchOpen = false; fanPin = false; feedback.switch = ''; }
      todo.open = false;
      if (aside) { aside = null; rooms.close(); }
      asideBack = null;
      const back = SETUP_ROOMS.includes(prog) && prog === shopRoom ? shopArg : '';
      shopRoom = '';
      prog = SHOP;
      shopRead();
      if (!keepFocus) focus(back ? 'shop-arg:' + back : 'shop');
      render();
      return true;
    }
    if (DESIGN_AXIS_PROGS.includes(key)) return openDesign(key, { keepFocus });
    if (key === 'motif') { if (!motifable(state)) return false; openTalk('motif'); return true; }
    // 「솔리오 치프」: 사무실 하위 탭과 커스텀 목록이 같은 창을 연다
    if (key === 'chief') { if (!chiefable(state)) return false; openTalk('chief'); return true; }
    // 「Solio Pick」: 커스텀 목록의 실무 도구와 Ctrl+K가 같은 창을 연다
    if (key === 'pick') { if (!pickable(state)) return false; openTalk('pick'); return true; }
    // 「가게 숏폼 제작」: 사무실 하위 탭과 커스텀 목록이 같은 창을 연다
    if (key === 'shortform') { if (!shortformable(state)) return false; openTalk('shortform'); return true; }
    if (key === 'export') { if (!exportable(state)) return false; openTalk('export'); return true; }
    // 「SYNK 서재」: 펼침의 서재와 같은 창이다(커스텀 목록이 연다)
    if (key === 'books') { if (!shelfable(state)) return false; openTalk('books'); return true; }
    // 명세로 붙은 제품의 방(등록부)
    if (productRooms.has(key)) return openProduct(key);
    // 「현황」: 마지막으로 본 칸, 없으면 열려 있는 첫 칸을 연다. 세 칸은 예전 열쇠(health, visits, rsi) 그대로 아래에서 열린다
    if (key === STATUS_ROOM) { const cells = statusCells(state), cell = cells.includes(statusLast) ? statusLast : cells[0]; return cell ? roomGoHere(cell, { keepFocus, strict }) : false; }
    // 「내 PC 진단」: 이 PC 진단 곁방을 연다(진단 다리가 있는 PC에서만). 점검실(하위 탭 · 콕핏 01 줄 · 점검실의 방)에서 열면
    // 돌아올 곳을 남기지 않고 닫기와 Esc가 점검실 원클릭으로 돌아온다(설계 0절 P1-3). 일감 확인 카드에서 열었으면 예전처럼 카드로 돌아간다
    if (key === 'pc') {
      if (!pcBridge) return false;
      if (aside === 'pc') { if (!keepFocus) focus('aside'); render(); return true; }
      const fromCheckup = checkup || (!todo.open && !aside && CHECKUP_AXIS_PROGS.includes(prog));
      if (fromCheckup) { if (prog !== 'oneclick') prog = 'oneclick'; }
      openAside('pc');
      if (aside !== 'pc') return false;
      if (fromCheckup) { asideBack = null; asideParent = null; void extraRead('inspect'); render(); }
      return true;
    }
    // 「직원 특징과 규칙」의 「앱 설정에서 바꾸기」: 설정 방의 보고 스타일과 실행 권한 줄로 간다
    if (key === 'settings') { openAside('settings'); return true; }
    if (key === 'account') { if (!rooms.hasAccount()) return false; openAside('account'); return aside === 'account'; }
    // 4축의 넷째 칸 「커뮤니티」는 화면이 지금 방 위에 연다
    // 위에서 접은 시트와 안내 줄을 화면에도 맞춘 뒤 커뮤니티를 연다. 찾기에서 바로 와도 시트가 커뮤니티 위에 남지 않는다(카본 검수 A1)
    if (key === 'community') { if (!communityOn(state)) { render(); return false; } inboxShut(); if (switchOpen) closeSwitch({ focusHere: false }); render(); return view?.openCommunity?.() === true; }
    // 원클릭 통합 허브(solio-oneclick-hub.mjs): 첫 화면 카드와 곁방을 접고 허브 한 장을 세운다. 상태 문구가 지금 판을 말하게 판을 다시 읽는다
    // 「SOLIO ⌄」 펼침과 팔레트의 「사무실」은 사무실 원클릭으로 바로 간다(설계 1절, GPT 검수 GA9).
    // 머리 젤리 탭의 「사무실」(segGo)만 마지막으로 본 하위 탭으로 돌아간다. 하위 탭 줄의 「AI 직원」은 room-go 'office'로 그 방을 바로 연다
    // 펼침에서 키보드로 고르면 펼침이 닫히며 초점이 갈 곳을 잃는다. 그때는 연 콕핏의 머리로 초점을 넘긴다(GPT 3차 검수 GA7)
    // 오늘(첫 화면): 카드와 곁방을 접고 오늘 한 장을 세운다. 두 원클릭 콕핏의 줄을 합쳐 보이므로 두 갈래의 판을 모두 다시 읽는다.
    // 자세히에서 고치고 「‹ 오늘」로 오면 다시 읽어 챙길 것이 줄어든다(설계 3-2절 「읽기 길」)
    if (key === 'oneclick') {
      inboxShut();
      if (switchOpen) { switchOpen = false; fanPin = false; feedback.switch = ''; }
      todo.open = false;
      if (aside) { aside = null; rooms.close(); }
      asideBack = null;
      prog = 'oneclick';
      refreshAgendaToday();
      for (const k of ['office', 'backup', 'bizplan', 'health', 'rsi', 'visits']) if (readApi[k]) void Promise.resolve(syncRead(k, { again: true })).then(() => { if (k === 'office') void deskRead(); });
      for (const k of ['inspect', 'card', 'billing', 'site', 'canon', 'collect', 'money', 'bots', 'calls']) void extraRead(k);
      if (!keepFocus) focus('oneclick');
      render();
      return true;
    }
    // 더 보기: 줄 목록 한 장(한 목록 설계 4-3). 줄을 누르면 그곳이 지금 하던 그대로 열리고, 안쪽 방에서는 여기로 돌아온다
    if (key === 'more') {
      if (!state.accountKey) return false;
      inboxShut();
      if (switchOpen) { switchOpen = false; fanPin = false; feedback.switch = ''; }
      todo.open = false;
      if (aside) { aside = null; rooms.close(); }
      asideBack = null;
      const back = prog !== 'more' && fromHere() === 'more' ? moreRow : '';
      prog = 'more';
      if (!keepFocus) focus(back ? 'more-row:' + back : 'more');
      render();
      return true;
    }
    const progs = programsFor(state, readScenes(state));
    // 펼침과 팔레트의 「사무실」은 축이다. 사무실 방은 없고 그 축의 운영 방(시스템 건강 따위)만 있는 계정은 그 첫 방으로 간다
    // 운영 방도 없거나 아직 불러오는 중이면 머리의 「사무실」처럼 일감 확인을 연다(GPT 검수 GA3)
    if (key === 'office' && !progs.some(p => p.key === 'office')) {
      if (strict) return false;
      const first = OFFICE_ROOM_PROGS.find(k => progs.some(p => p.key === k)); return first ? roomGo(first, { keepFocus }) : roomGoHere('oneclick', { keepFocus });
    }
    // 방문자와 사이트: 사이트 생존 점검 다리가 있으면 방문자 분석을 볼 수 없는 회원에게도 열린다(설계 0절 P1-11)
    const siteOnly = key === 'visits' && !!siteProbeApi;
    if (key !== 'subs' && !siteOnly && !progs.some(p => p.key === key)) return false;
    inboxShut();
    if (switchOpen) { switchOpen = false; fanPin = false; feedback.switch = ''; }
    todo.open = false;
    if (aside) { aside = null; rooms.close(); }
    asideBack = null;
    roomFrom = fromHere();
    prog = key;
    if (READ_PROGRAMS.includes(key)) syncRead(key, { again: true });
    if (key === 'workflows') wfMap.reloadIfFailed?.();
    // 구독과 정산 · 협업 흐름 맨 위의 AI 도구 연결 상태 줄(설계 0절 P1-11). 처음 들어올 때 한 번 확인한다
    if (key === 'subs' || key === 'workflows') inspectRuntimeOnce();
    if (key === 'visits') void extraRead('site');
    if (!keepFocus) focus(key === 'office' ? 'office-head' : 'here');
    render();
    return true;
  }
  /* 「사업계획서」는 모든 회원의 원클릭 방이다(솔리오_사업계획서_원클릭_20261201 가 한 장, 유호님 12-01 「추천대로 가」). 사무실 기획부의 작업 화면은
     사무실 안에서 그대로 연다(office-room.mjs feature-open). 오늘 목록에서 왔으면 line(사람이 정할 곳의 열쇠)에 초점을 건다. 방이 서고 읽는 일은 화면이 한다 */
  function openBizplan(opts) { return outsideCustom(() => openBizplanHere(opts)); }
  function openBizplanHere({ line = null, keepFocus = false } = {}) {
    const state = machine.read();
    if (disposed || clientMode() !== 'app' || space !== 'solio' || !memberShown(state) || !state.accountKey) return false;
    navSeq += 1;
    // 내 가게 판의 단추가 연 길이 아니면 판에서 누른 단추의 기억을 버린다(카본 판 2 후속 B1)
    if (!shopOpening) shopRoom = '';
    todayNote = '';
    inboxShut();
    if (switchOpen) { switchOpen = false; fanPin = false; feedback.switch = ''; }
    // 처음 안내(일감 겹창)에서 열었으면 「‹ 오늘」이 처음 안내로 돌아간다. 그 밖에서는 오늘로 돌아간다
    if (prog !== 'bizplan') bizFrom = todo.open && !aside ? 'todo' : 'oneclick';
    todo.open = false;
    if (aside) { aside = null; rooms.close(); }
    asideBack = null;
    // 방이 읽는 판과 같은 판을 다시 읽어 줄도 맞춘다(방 안에서 고친 것이 카드 수에 늦게 남지 않게). 계정이 처음 정해지는 읽기는 방 상태를 지우므로 먼저 부른다
    syncRead('bizplan', { again: true });
    prog = 'bizplan';
    bizFocus = typeof line === 'string' && line ? { key: line, seq: ++bizFocusSeq } : null;
    if (!keepFocus) focus('bizplan');
    render();
    return true;
  }
  /* 「디자인실」의 다섯 방(docs/디자인/솔리오_디자인실_사업계획서정본_20261208/설계.md 2.2절). 설치판 모든 회원(member && accountKey)에게 열린다.
     카드 · 곁방 · 알림함 · 펼침을 접고 그 방 한 장을 세운다. 방 안의 판은 화면(solio-design-view.mjs)이 본체에서 직접 읽는다 */
  function openDesign(key, { keepFocus = false } = {}) {
    const state = machine.read();
    if (disposed || clientMode() !== 'app' || space !== 'solio' || !memberShown(state) || !state.accountKey || !DESIGN_AXIS_PROGS.includes(key)) return false;
    navSeq += 1;
    if (!shopOpening) shopRoom = '';
    todayNote = '';
    inboxShut();
    if (switchOpen) { switchOpen = false; fanPin = false; feedback.switch = ''; }
    todo.open = false;
    if (aside) { aside = null; rooms.close(); }
    asideBack = null;
    prog = key;
    if (!keepFocus) focus('design');
    render();
    return true;
  }
  /* 「‹ 오늘」: 오늘로 돌아간다(설계 3-3절). 처음 안내(일감 겹창)에서 열었으면 처음 안내로 돌아가고 초점은 그 머리 글에 둔다.
     그사이 처음 안내를 마쳤으면 오늘로 간다 */
  function bizplanBack() {
    if (prog !== 'bizplan') return false;
    if (bizFrom === 'todo') {
      bizFrom = 'oneclick';
      if (todoStart({ keepFocus: true })) { focus('todo-head'); render(); return true; }
    }
    return roomGo('oneclick');
  }

  /* 머리 젤리 탭(2축: 점검실 · 사무실). 점검실은 늘 점검실 원클릭으로 한 번에 돌아온다.
     사무실은 직전에 사무실에서 보던 하위 탭(처음은 사무실 원클릭, 설계 0절 P1-1)으로 간다.
     옛 「오늘」(work)은 사무실의 일감 확인이다. 그 하위 방을 이제 볼 수 없으면 사무실 원클릭으로 간다 */
  function segGo(key, opts = {}) {
    return outsideCustom(() => segGoHere(key, opts));
  }
  /* 옛 축 열쇠(머리 젤리 탭, 찾기의 nav, 커스텀 목록 따위)는 자리 셋으로 푼다(한 목록 설계 4-4): 점검실 · 사무실 · 커스텀 · 일감은 오늘, 디자인실은 내 가게다 */
  function segGoHere(key, { keepFocus = true } = {}) {
    const to = Object.prototype.hasOwnProperty.call(AXIS_ALIAS, key) ? AXIS_ALIAS[key] : '';
    return to ? roomGo(to, { keepFocus }) : false;
  }
  /* 머리의 탭과 Ctrl 1, 2, 3(한 목록 설계 3-6, 4-1). 커뮤니티가 덮고 있으면 먼저 닫고, 초점은 그 자리의 머리로 간다.
     오늘이면 바로 위아래 키로 줄을 옮길 수 있다 */
  function placeGo(key) {
    if (!PLACES.some(p => p.key === key)) return false;
    view?.closeCommunity?.();
    return roomGo(key);
  }
  /* 안쪽 방을 여는 지금 자리. 더 보기와 거기서 연 방이면 더 보기, 그 밖은 오늘이다 */
  function fromHere() {
    if (prog === 'more') return 'more';
    return prog === 'oneclick' || prog === SHOP || prog === 'bizplan' || DESIGN_AXIS_PROGS.includes(prog) ? 'oneclick' : roomFrom;
  }
  /* ── 셋째 축 「커스텀」(2026-12-07, solio-custom-menu.mjs) ── */
  /* 계정이 바뀌거나 로그아웃하면 앞 계정의 커스텀 목록, 편집 상태, 늦은 저장 답을 모두 버린다 */
  function customReset() {
    customAxis = false; customActiveKey = 'custom'; customMenuEdit = false; customMenuError = '';
    customMenuCache = freshCustomMenu();
    customVisible = new Set();
    if (prog === 'custom') prog = 'oneclick';
  }
  /* 이 계정의 고른 목록. 회원 설정(solioPrefs)의 customMenu가 배열이면 정본이고 이 PC 기록에도 옮긴다. 아직 null이면 이 PC 기록이다.
     저장을 기다리는 동안이나 받아들인 저장보다 옛 판(updatedAt이 작다)은 손님이 막 고친 목록을 덮지 않는다 */
  function customMenuSync(account) {
    if (customMenuCache.account !== account) {
      customReset();
      customMenuCache.account = account;
      if (account) {
        let saved = null;
        try { saved = JSON.parse(readStorage(storage, SOLIO_CUSTOM_MENU_KEY + account) || 'null'); } catch { saved = null; }
        customMenuCache.list = normalizeCustomMenu(saved) || [];
      }
    }
    if (!account) return [];
    const c = customMenuCache, p = tour.account() === account ? tour.prefs() : null;
    if (p && p !== c.prefsSeen) {
      c.prefsSeen = p;
      const at = Number.isSafeInteger(p.updatedAt) ? p.updatedAt : 0;
      if (CUSTOM_MENU_SHOWN && Array.isArray(p.customMenu) && c.pending === 0 && !c.failed && at >= c.savedAt) {
        const next = normalizeCustomMenu(p.customMenu) || [];
        if (JSON.stringify(next) !== JSON.stringify(c.list)) { c.list = next; writeStorage(storage, SOLIO_CUSTOM_MENU_KEY + account, JSON.stringify(next)); }
      }
    }
    return c.list || [];
  }
  /* 고친 목록을 곧바로 화면과 이 PC 기록에 두고, 회원 설정에도 보낸다. 뒤에 보낸 저장이 있으면 앞 저장의 늦은 답(실패 포함)은 버린다 */
  function customMenuSave(next) {
    const state = machine.read();
    const account = memberShown(state) && state.accountKey ? state.accountKey : null;
    if (!account) return false;
    customMenuSync(account);
    const c = customMenuCache, list = normalizeCustomMenu(next) || [];
    if (JSON.stringify(list) === JSON.stringify(c.list) && !c.failed) return true;
    c.list = list;
    c.failed = false;
    writeStorage(storage, SOLIO_CUSTOM_MENU_KEY + account, JSON.stringify(list));
    customMenuError = '';
    if (typeof prefsApi?.update === 'function') {
      const my = ++customSaveSeq;
      c.pending += 1;
      let ask;
      try { ask = Promise.resolve(prefsApi.update({ customMenu: list })); } catch { ask = Promise.resolve(null); }
      void ask.catch(() => null).then(res => {
        if (disposed || customMenuCache !== c) return;
        c.pending = Math.max(0, c.pending - 1);
        if (my !== customSaveSeq) return;
        if (res && res.ok === true) { const at = res.preferences?.updatedAt; if (Number.isSafeInteger(at) && at > c.savedAt) c.savedAt = at; c.failed = false; customMenuError = ''; }
        // 로그인이 바뀐 답은 이 계정의 실패가 아니다. 그 밖의 실패만 알리고(failed 유지) 서버 옛 판 덮어쓰기를 막으며 재시도를 연다(Fable CA5)
        else if (res?.code !== 'AUTH_CHANGED' && res?.code !== 'SIGN_IN_REQUIRED') { c.failed = true; customMenuError = CUSTOM_MENU_ERROR; }
        render();
      });
    }
    render();
    return true;
  }
  /* 머리의 「커스텀」: 카드 · 곁방 · 알림함 · 펼침을 접고 커스텀 목록 한 장을 세운다. 상태 줄이 지금 판을 말하게 두 원클릭의 판을 가볍게 다시 읽는다 */
  function customGo({ keepFocus = true } = {}) {
    const state = machine.read();
    if (disposed || clientMode() !== 'app' || space !== 'solio' || !memberShown(state) || !state.accountKey || busyAction !== null) return false;
    navSeq += 1;
    inboxShut();
    if (switchOpen) { switchOpen = false; fanPin = false; feedback.switch = ''; }
    todo.open = false;
    if (aside) { aside = null; rooms.close(); }
    asideBack = null; asideParent = null;
    customAxis = true; customActiveKey = 'custom';
    prog = 'custom';
    for (const k of ['office', 'backup', 'bizplan']) if (readApi[k]) syncRead(k, { again: true });
    void extraRead('inspect');
    if (!keepFocus) focus('custom');
    render();
    return true;
  }
  /* 커스텀 목록 뒤로 돌아간다(그리지 않는다). 창 · 곁방을 커스텀 목록 위에 열 때 쓴다 */
  function customHome() {
    todo.open = false;
    prog = 'custom';
  }
  /* 커스텀 목록이나 커스텀 하위 탭에서 한 항목을 연다. 연 곳에서도 커스텀 탭이 남는다 */
  function customOpen(key, { keepFocus = false } = {}) {
    if (key === 'custom') return customGo({ keepFocus });
    const state = machine.read();
    if (disposed || clientMode() !== 'app' || space !== 'solio' || !memberShown(state) || !state.accountKey || busyAction !== null) return false;
    const c = customMenuItem(key);
    if (!c || !customMenuSync(state.accountKey).includes(key) || !customVisible.has(key)) return false;
    const run = c.run;
    let ok = false, active = key;
    customNav = true;
    try {
      if (run.kind === 'product' || (run.kind === 'room' && ['motif', 'export', 'books', 'chief', 'shortform'].includes(run.key))) {
        // 창(모달)은 커스텀 목록 위에 연다. 닫으면 목록 그대로다
        if (aside) { aside = null; rooms.close(); asideBack = null; asideParent = null; }
        customHome();
        ok = roomGo(run.key, { keepFocus: true });
        active = 'custom';
      } else if (run.kind === 'nav' && run.target === 'community') {
        customHome();
        ok = roomGo('community');
        active = 'custom';
      } else if (run.kind === 'aside' && (run.key === 'settings' || run.key === 'account')) {
        // 설정 · 내 계정은 커스텀 목록 위의 곁방이다. 닫기 · Esc가 커스텀 목록으로 돌아온다
        if (aside) { aside = null; rooms.close(); asideBack = null; asideParent = null; }
        customHome();
        ok = roomGo(run.key);
        active = 'custom';
      } else if (run.kind === 'aside' && run.key === 'pc') {
        if (!pcBridge) return false;
        if (aside === 'pc') { ok = true; if (!keepFocus) focus('aside'); }
        else {
          if (aside) { aside = null; rooms.close(); asideBack = null; asideParent = null; }
          customHome();
          openAside('pc');
          ok = aside === 'pc';
          if (ok) { asideBack = null; asideParent = null; void extraRead('inspect'); }
        }
      } else if (run.kind === 'room') {
        // 부서 기능 화면을 연 뒤 커스텀 목록이나 다른 방을 거쳐 「AI 직원」을 눌러도 사무실 본 화면으로 돌아간다(카본 검수 A1)
        if (run.key === 'office') office.closeFeature?.();
        ok = roomGo(run.key, { keepFocus });
      } else if (run.kind === 'office-feature' || run.kind === 'office-idea') {
        ok = oneclickRun({ ...run, deptId: ocDept || null });
      } else if (run.kind === 'calm') {
        // Calm은 따로 뜨는 창이다. 지금 보이는 커스텀 목록이나 커스텀에서 연 방과 그 하위 탭 활성은 그대로 둔다(카본 검수 A1)
        ok = openCalm();
        active = customAxis ? customActiveKey : 'custom';
      }
    } finally { customNav = false; }
    if (ok !== true) { render(); return false; }
    customAxis = true; customActiveKey = active;
    render();
    return true;
  }
  /* 커스텀 목록 화면의 단추(solio-custom-menu-view.mjs). 편집은 지금 보이는 열쇠의 차례만 바꾸고 보이지 않는 열쇠는 제자리에 둔다.
     목록이 화면에 서지 않는 동안(1단계)에는 아무것도 하지 않는다. 열기는 목록 화면을 세우고, 편집은 두 기록을 고치기 때문이다 */
  function customMenuAct(p) {
    if (!CUSTOM_MENU_SHOWN || !p || typeof p !== 'object') return false;
    const state = machine.read();
    if (disposed || clientMode() !== 'app' || space !== 'solio' || !memberShown(state) || !state.accountKey) return false;
    const list = customMenuSync(state.accountKey), key = typeof p.key === 'string' ? p.key : '';
    switch (p.act) {
      case 'open': return customOpen(key, { keepFocus: p.keepFocus === true });
      case 'edit': customMenuEdit = true; render(); return true;
      case 'done': customMenuEdit = false; if (customMenuCache.failed) customMenuSave(list); focus('custom'); render(); return true;
      case 'toggle': if (!customMenuEdit) customMenuEdit = true; return customMenuSave(toggleCustomMenuItem(list, key));
      case 'remove': return customMenuSave(removeCustomMenuItem(list, key));
      case 'move': return customMenuSave(moveCustomMenuItem(list, key, p.delta === -1 ? -1 : p.delta === 1 ? 1 : 0, customVisible));
      case 'reorder': return Number.isInteger(p.to) ? customMenuSave(reorderCustomMenuItem(list, key, p.to, customVisible)) : false;
      case 'clear': return customMenuSave(clearCustomMenu());
      case 'dept': { const id = typeof p.id === 'string' ? p.id : ''; if (ocDept !== id) { ocDept = id || null; render(); } return true; }
      case 'palette': return view?.openPalette?.() === true;
      default: return false;
    }
  }
  /* 아이디어 띵킹 다리(office.ideaSnapshot …)가 있는 PC인가. 없으면 허브에 「아이디어 띵킹」를 세우지 않는다 */
  function ideaOn() {
    const o = options.office;
    return !!o && ['ideaSnapshot', 'ideaStart', 'ideaCancel', 'ideaResume'].every(k => typeof o[k] === 'function');
  }
  /* 원클릭 허브와 Ctrl+K 팔레트의 실행(solio-oneclick-hub.mjs의 run). 연 곳이 있으면 true */
  function oneclickRun(run) {
    // Ctrl+K의 「SYNK Calm」은 따로 뜨는 창이라 커스텀 탭과 거기서 연 방의 자리를 그대로 둔다
    if (run?.kind === 'calm') return oneclickRunHere(run);
    return outsideCustom(() => oneclickRunHere(run));
  }
  function oneclickRunHere(run) {
    if (!run || typeof run !== 'object') return false;
    const state = machine.read();
    if (disposed || clientMode() !== 'app' || space !== 'solio' || !memberShown(state)) return false;
    // 오늘이 여는 부서 기능은 그 부서에서만 연다. 부서가 사라졌으면 다른 부서로 대신 열지 않는다(아스트라 설계 검토).
    // 공용 허브의 부서 기능 분기는 원래대로 두고(치프 시험이 그 모양을 지킨다), 오늘이 붙인 표시만 여기서 먼저 가른다
    if (run.kind === 'office-feature' && run.strict === true) return openStrictFeature(run);
    switch (run.kind) {
      case 'room': {
        if (typeof run.key !== 'string' || !run.key) return false;
        if (run.key === 'chief' && run.agenda === true) {
          const eventId = typeof run.eventId === 'string' && run.eventId ? run.eventId : typeof run.agendaId === 'string' ? run.agendaId : '';
          const hadTalk = Boolean(talkAs);
          requestChiefAgendaOpen(options.solioChief, { compartment: 'company', eventId });
          let opened = false;
          let chiefOpened = false;
          try {
            opened = roomGo(run.key);
            chiefOpened = !hadTalk && opened && Boolean(talkAs);
          } finally {
            if (!chiefOpened) consumeChiefAgendaOpen(options.solioChief);
          }
          return opened;
        }
        // 점검실 04가 협업 흐름 지도 탭을 부탁하면 계기판 탭을 보던 중이어도 지도 탭으로 바꿔 「AI 도구 연결 상태」 줄이 바로 보이게 한다(GPT 검수 GA8 · GB13)
        if (run.key === 'workflows' && run.tab === 'map') wfTab = 'map';
        return roomGo(run.key);
      }
      case 'aside': {
        // 점검실 콕핏 01 줄(또는 점검실에서 찾기로 연 내 PC 진단)은 닫으면 점검실 원클릭으로 돌아온다(설계 0절 P1-3)
        if (run.key === 'pc') return roomGo('pc', { checkup: prog === 'oneclick' && !todo.open && !aside });
        // 콕핏 04 줄: 설정 곁방을 열고 업데이트 줄까지 내려 초점을 건다(알림함의 설정 열기와 같은 길)
        if (run.key === 'settings' && run.focus === 'update') return inboxSettings('update', { openRow: true });
        // 오늘의 「시각 바꾸기」: 설정 곁방을 열고 오늘 점검 줄을 펼친다(메뉴 정리 2단계 2절)
        if (run.key === 'settings' && run.focus === 'today') return inboxSettings('today', { openRow: true });
        if (run.key === 'settings' || run.key === 'account') return roomGo(run.key);
        return false;
      }
      case 'nav': {
        if (run.target === 'work') return roomGo('oneclick');
        if (run.target === 'community') return roomGo('community');
        // 자리로 갈 때 초점도 그 자리의 머리로 간다. 찾기가 닫히며 숨은 단추로 돌아가지 않는다
        return segGo(run.target, { keepFocus: false });
      }
      case 'theme-toggle': return view?.toggleTheme?.() === true;
      // 명세로 붙은 제품. 커스텀 목록과 Ctrl+K의 줄이 같은 방을 연다
      case 'product': return roomGo(run.key);
      // Ctrl+K의 「SYNK Calm」: 따로 뜨는 창이라 지금 방은 그대로다
      case 'calm': return openCalm();
      // Ctrl K의 「더 보기」 구역(알림, 서재, 커뮤니티). 시트를 거치지 않고 그곳을 바로 연다
      case 'more': return typeof run.key === 'string' && moreTarget(run.key);
      // Ctrl K의 「봇」과 개발판의 「기능」: 사무실을 열고 그 봇을 고른다
      case 'office-bot': return officeOpenBot(run.bot);
      // 콕핏 아래 「모든 도구 찾기」: 전역 찾기(Ctrl+K)
      case 'palette': return view?.openPalette?.() === true;
      // 오늘의 주 단추. 무엇을 받든 오늘 회차를 돌린다(설계 3-2절)
      case 'sweep': return runTodaySweep();
      // 오늘의 사업 줄이 솔리오가 모은 것을 셌으면 그 자리는 정본 방의 「모은 자료」다(메뉴 정리 2단계 3-8절)
      case 'collect': return openCollect();
      // 오늘 목록의 돈 줄: 내 가게를 열고 요금제 구역을 펼쳐 맨 위로 올린 뒤 그 구역의 「접기」에 초점을 둔다(2단계 설계 10장)
      // 오늘 목록의 전화 문의 줄(점검 봇): 내 가게를 열고 전화 문의 구역을 맨 위로 올린 뒤 그 구역의 단추에 초점을 둔다(12-19)
      case 'shop-calls': {
        if (roomGo('setup', { keepFocus: true }) !== true) return false;
        void extraRead('calls');
        shopReveal = { key: 'calls', seq: (shopReveal?.seq || 0) + 1, at: now() };
        focus('shop-arg:calls:open');
        render();
        return true;
      }
      case 'shop-plan': {
        if (!planCtl.openCard() || roomGo('setup', { keepFocus: true }) !== true) return false;
        shopReveal = { key: 'plan', seq: (shopReveal?.seq || 0) + 1, at: now() };
        focus('shop-arg:plan:fold');
        render();
        return true;
      }
      // 오늘 목록의 맡기기 줄: 같은 꼴로 맡기기 구역을 펼쳐 올리고 그 구역의 「접기」에 초점을 둔다(3단계 설계 10장)
      case 'shop-hand': {
        if (!handCtl.openCard() || roomGo('setup', { keepFocus: true }) !== true) return false;
        shopReveal = { key: 'hand', seq: (shopReveal?.seq || 0) + 1, at: now() };
        focus('shop-arg:hand:fold');
        render();
        return true;
      }
      // 허브의 「부서 만들기」: 사무실을 열고 부서 더하기 칸을 연다(동기 불리언 유지; 커뮤니티 비동기 경로는 community-open-office)
      case 'office-add': { if (!roomGo('office', { keepFocus: true })) return false; office.openAdd(); return true; }
      case 'office-feature': case 'office-idea': {
        if (!roomGo('office', { keepFocus: true })) return false;
        const dept = typeof run.deptId === 'string' && run.deptId ? run.deptId : ocDept;
        // 커뮤니티의 「부서 규칙에서 확인하기」는 넣은 자리(탭 · 파일)로 바로 연다
        const at = run.tab || run.file ? { ...(run.tab ? { tab: String(run.tab) } : {}), ...(run.file ? { file: String(run.file) } : {}) } : null;
        const ok = run.kind === 'office-idea' ? office.openIdea(dept) : at ? office.openFeature(String(run.feature || ''), dept, at) : office.openFeature(String(run.feature || ''), dept);
        // 부서가 없으면 사무실의 부서 더하기 칸이 열려 있다(office-room openAdd). 초점은 그 칸이 가져간다
        if (!ok) render();
        return true;
      }
      default: return false;
    }
  }
  /* 오늘의 줄이 여는 부서 기능(설계 3-6절). 그 부서에 그 기능 방을 열 수 있을 때만 연다. 부서가 사라졌으면 다른 부서로 대신 열지 않고
     오늘에 이유 한 줄을 남긴다(아스트라 설계 검토, openChiefFeature와 같은 엄격한 길) */
  function openStrictFeature(run) {
    const cap = String(run.feature || ''), dept = typeof run.deptId === 'string' ? run.deptId : '';
    if (!cap || !dept || !office.canOpenFeature(cap, dept)) { todayNote = TODAY_NOTE.dept; render(); return false; }
    if (!roomGo('office', { keepFocus: true, strict: true })) return false;
    if (office.openFeature(cap, dept, { strictDept: true }) !== true) { todayNote = TODAY_NOTE.dept; render(); return false; }
    return true;
  }
  /* 「모은 자료」를 연다(메뉴 정리 2단계 3-8절). 오늘의 사업 줄, 할 일 카드, 알림함이 같은 길로 온다.
     내 가게의 「내 가게 정보」 방을 열고 이 계정의 새 표를 지어, 방이 그 구역으로 스크롤하고 초점을 옮기게 한다 */
  function openCollect() { return openCanonAt('collect'); }
  /* 내 가게 정보 방을 열고 그 자리(모은 자료나 정본의 한 칸)로 초점을 옮기게 한다. 번호가 붙어 같은 자리를 다시 눌러도 새 표다 */
  function openCanonAt(where) {
    const state = machine.read();
    if (disposed || !state.accountKey) return false;
    const was = designFocus;
    designFocus = { account: state.accountKey, token: (where === 'collect' ? 'collect:' : where + '#') + (++designFocusSeq) };
    if (roomGo('design-canon', { keepFocus: true }) === true) return true;
    designFocus = was;
    return false;
  }
  /* ── 내 가게(한 목록 설계 4-2 판 2, solio-shop-view.mjs) ──
     shopArg: 마지막으로 누른 단추, shopRoom: 그 단추가 연 방. 그 방에서 돌아오면 초점을 그 단추에 둔다. shopFeeds: 「모은 자료」의 종류별 수를 세는 네 엔진의 판이다 */
  let shopArg = '', shopRoom = '';
  /* 내 가게 단추가 방을 여는 동안만 참이다. 다른 길(알림함, 처음 안내, 오늘의 줄)이 내 가게 안의 방을 열면 단추 기억을 버린다(카본 판 2 후속 B1) */
  let shopOpening = false;
  const shopFeeds = { account: null, feeds: {}, seq: 0 };
  function shopReset() { shopArg = ''; shopRoom = ''; shopCalls = freshShopCalls(); Object.assign(shopFeeds, { account: null, feeds: {}, seq: shopFeeds.seq + 1 }); }
  function shopFeedRead() {
    const account = extraAccount(), api = readApi.office;
    if (shopFeeds.account !== account) Object.assign(shopFeeds, { account, feeds: {}, seq: shopFeeds.seq + 1 });
    if (!account || typeof api?.featureSnapshot !== 'function') return;
    const my = ++shopFeeds.seq;
    void Promise.all(COLLECT_FEATURES.map(f => Promise.resolve().then(() => api.featureSnapshot(f, SOLIO_SEAT)).catch(() => null))).then(got => {
      if (disposed || my !== shopFeeds.seq || extraAccount() !== account) return;
      // 다시 읽다 실패한 판은 앞에 읽은 판을 그대로 둔다
      COLLECT_FEATURES.forEach((f, i) => { if (got[i] && typeof got[i] === 'object' && got[i].ok !== false) shopFeeds.feeds[f] = got[i]; });
      render();
    });
  }
  function shopRead() {
    // 모은 자료의 네 엔진 판(shopFeedRead)은 수집기 판 읽기가 답한 뒤 그 길에서 읽는다. 여기서 또 부르면 같은 판을 두 번 읽고 앞 답을 버린다(GPT 판 2 GB2)
    for (const k of ['canon', 'collect', 'bots', 'calls']) void extraRead(k);
    if (!shopBot.busy) shopBot = freshShopBot();
    if (!shopCalls.busy) shopCalls = freshShopCalls();
    syncRead('bizplan', { again: true });
    refreshOps();
  }
  /* 맡기기 요청서가 옮길 내 가게 정보(내 가게 장면과 같은 판). 정본 읽기 길이 서기 전에 불려도 깨지지 않게 감싼다 */
  function handCanon() {
    try {
      const state = machine.read(), acct = state.accountKey, c = extra.canon;
      if (!canonReadApi) return { state: 'ready', doc: null };
      if (!acct || c.account !== acct || !c.got) return { state: 'loading', doc: null };
      if (c.got === 'failed') return { state: 'failed', doc: null };
      const snap = extraOf('canon', state);
      return { state: 'ready', doc: snap && typeof snap.canon === 'object' ? snap.canon : null };
    } catch { return { state: 'loading', doc: null }; }
  }
  /* 맡기기의 「충전하기」: 같은 내 가게 안에서 요금제 구역을 펼쳐 맨 위로 올리고 그 구역의 「접기」에 초점을 둔다(충전은 요금제 카드에 있다) */
  function handCharge() {
    if (!planCtl.openCard()) return false;
    shopReveal = { key: 'plan', seq: (shopReveal?.seq || 0) + 1, at: now() };
    focus('shop-arg:plan:fold');
    render();
    return true;
  }
  function shopScene(state) {
    const acct = state.accountKey, canon = extra.canon, col = extra.collect;
    return buildShop({
      canon: { state: !canonReadApi ? 'ready' : canon.account !== acct || !canon.got ? 'loading' : canon.got === 'failed' ? 'failed' : 'ready', snap: extraOf('canon', state) },
      collect: { state: !collectReadApi ? 'none' : col.account !== acct || !col.got ? 'loading' : col.got === 'none' ? 'none' : col.got === 'failed' ? 'failed' : 'ready', snap: extraOf('collect', state), feeds: shopFeeds.account === acct ? shopFeeds.feeds : {} },
      bots: { snap: extraOf('bots', state), form: shopBot.account === acct ? { open: shopBot.open, busy: shopBot.busy, note: shopBot.note, fail: shopBot.fail } : null },
      calls: { snap: extraOf('calls', state), form: shopCalls.account === acct ? { open: shopCalls.open, busy: shopCalls.busy, note: shopCalls.note, fail: shopCalls.fail } : null },
      ops: opsUsable() ? { data: opsData, state: opsData ? 'ready' : opsStatus === 'error' ? 'failed' : 'loading' } : { state: 'none' },
      bizplan: !readApi.bizplan ? {} : reads.bizplan.account === acct ? reads.bizplan.result : null,
      plan: planCtl.scene(extraOf('bots', state)), hand: handCtl.scene(), reveal: shopReveal && now() - shopReveal.at < 5000 ? shopReveal : null,
      can: { motif: motifable(state), export: exportable(state) }, now: now(),
    });
  }
  function shopAct(payload) {
    const state = machine.read(), arg = typeof payload === 'string' ? payload : payload?.arg;
    if (disposed || clientMode() !== 'app' || space !== 'solio' || !memberShown(state) || !state.accountKey || typeof arg !== 'string') return false;
    if (prog !== SHOP || todo.open || aside || inbox.open) return false;
    if (arg.startsWith('bot:')) return shopBotAct(arg.slice(4), payload?.values);
    if (arg.startsWith('calls:')) return shopCallsAct(arg.slice(6));
    if (arg.startsWith('plan:')) return planCtl.act(arg);
    // 맡기기의 「충전하기」는 같은 내 가게 안의 요금제 구역(충전)으로 잇고, 요청서의 「고치기」(hand:field:)는 아래 방 열기 길로 간다
    if (arg === 'hand:charge') return handCharge();
    if (arg.startsWith('hand:') && !arg.startsWith('hand:field:')) return handCtl.act(arg);
    // 지원사업 찾기의 찾는 때: 사무실의 기획 봇을 연다(업무 강도가 찾는 때를 정한다)
    if (arg === 'office:grant') return officeOpenBot('grant');
    const was = shopArg, wasRoom = shopRoom;
    shopArg = arg;
    let ok = false;
    shopOpening = true;
    try { ok = shopTarget(arg); } finally { shopOpening = false; }
    // 그 단추가 연 내 가게 안의 방을 함께 적는다. 다른 길로 온 방에서 돌아오면 옛 단추로 초점을 옮기지 않는다(카본 판 2 B2)
    if (!ok) { shopArg = was; shopRoom = wasRoom; } else shopRoom = SETUP_ROOMS.includes(prog) ? prog : '';
    return ok;
  }
  function shopTarget(arg) {
    if (arg === 'retry') { void extraRead('canon'); return true; }
    if (arg === 'collect') return openCollect();
    if (arg === 'ops') return openOpsPanel() === true;
    if (arg === 'review') return roomGo('bizplan') === true;
    if (arg.startsWith('field:')) return openCanonAt(arg);
    // 맡기기 요청서의 칸 고치기: 내 가게 정보의 그 칸을 연다. 돌아오면 초점은 누른 그 「고치기」로 간다
    if (arg.startsWith('hand:field:')) return openCanonAt(arg.slice(5));
    const key = arg.startsWith('room:') ? arg.slice(5) : '';
    return (SETUP_ROOMS.includes(key) || SETUP_WINDOWS.includes(key)) && roomGo(key) === true;
  }
  /* 오늘의 줄 단추와 직접 챙길 것의 단추. 열리지 않으면 그 자리에 이유 한 줄을 남긴다 */
  function todayRunAct(run) {
    todayNote = '';
    const ok = oneclickRun(run) === true;
    if (!ok) { if (!todayNote) todayNote = TODAY_NOTE.cant; render(); }
    return ok;
  }
  /* 더 보기의 줄(한 목록 설계 4-3). 누르면 그곳이 지금 하던 그대로 열린다. 줄을 기억해 두었다가 돌아오면 초점을 그 줄에 둔다 */
  let moreRow = '';
  function moreAct(arg) {
    const state = machine.read();
    if (disposed || clientMode() !== 'app' || space !== 'solio' || !memberShown(state) || !state.accountKey) return false;
    if (prog !== 'more' || todo.open || aside || inbox.open) return false;
    if (arg === 'palette') return view?.openPalette?.() === true;
    const was = moreRow;
    moreRow = arg;
    const ok = moreTarget(arg);
    if (!ok) moreRow = was;
    render();
    return ok;
  }
  /* 더 보기의 한 줄이 여는 곳. 줄과 Ctrl K의 「더 보기」 구역이 같은 길을 쓴다 */
  function moreTarget(key) {
    if (key === 'inbox') return inboxOpen() === true;
    if (key === 'ops') return openOpsPanel() === true;
    if (key === 'calm') return openCalm() === true;
    return ['shortform', 'office', 'books', 'community', 'settings', 'account'].includes(key) && roomGo(key) === true;
  }
  /* 솔리오 치프의 결과물 방 이동 전용 경로(공용 oneclickRun 'office-feature'는 건드리지 않는다):
     1) 요청한 바로 그 부서에 그 기능 방을 열 수 있는지 먼저 본다. 못 열면 방 전환 · 부서 더하기 칸 · 창 닫기 없이 거짓이다
     2) 사무실 방으로 다른 방에 돌리지 않고(strict) 옮긴 뒤, 그 부서(strictDept)의 기능 방이 실제로 열렸을 때만 치프 창을 닫고 참이다 */
  function openChiefFeature(cap, dept) {
    if (!office.canOpenFeature(cap, dept)) return false;
    if (!roomGo('office', { keepFocus: true, strict: true })) return false;
    if (office.openFeature(cap, dept, { strictDept: true }) !== true) { render(); return false; }
    talkShut();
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
    const state = machine.read();
    const account = memberShown(state) && state.accountKey ? state.accountKey : null;
    if (disposed || clientMode() !== 'app' || space !== 'solio' || !account || busyAction !== null || !validNow()) return false;
    const isRules = req.kind === 'rules', isAdd = req.kind === 'add';
    const deptId = isRules && typeof req.deptId === 'string' ? req.deptId : '';
    if (!isAdd && !(isRules && deptId)) return false;
    const readyNow = () => {
      const hasOffice = programsFor(machine.read(), readScenes(machine.read())).some(p => p.key === 'office');
      if (!hasOffice) return false;
      return isAdd ? true : office.canOpenFeature('employee-rules', deptId);
    };
    const locSig = () => JSON.stringify([space, clientMode(), prog, todo.open, aside, inbox.open, switchOpen, busyAction]);
    const myNav = navSeq, startLoc = locSig();
    const alive = () => !disposed && machine.read().accountKey === account && navSeq === myNav && locSig() === startLoc && validNow();
    if ((!readyNow() || reads.office.loading) && readApi.office && solioReadable(machine.read())) {
      await syncRead('office', { again: true, force: true });
    }
    if (!alive() || !readyNow()) return false;
    if (isRules) {
      const opts = { strictDept: true, preserveDraft: true, ...(req.tab ? { tab: String(req.tab) } : {}), ...(req.file ? { file: String(req.file) } : {}) };
      if (!office.canOpenFeature('employee-rules', deptId)) return false;
      if (!roomGo('office', { keepFocus: true, strict: true })) return false;
      const ok = office.openFeature('employee-rules', deptId, opts);
      render();
      return ok;
    }
    if (!roomGo('office', { keepFocus: true, strict: true })) return false;
    const ok = office.openAdd({ strict: true });
    render();
    return ok;
  }
  /* ── 점검실 원클릭 「한 번에 점검」(2026-12-06 유호님 최종 지시 3절, 2026-12-07 다섯 영역) ──
     다섯 단계(01 PC, 02 백업, 03 구독과 정산, 04 AI 도구, 05 최신 확인)를 차례로 돈다. 단계마다 끝 시간(SWEEP_TIMING)을 두어 본체가 답하지 않아도 멈추지 않고,
     움직임이 켜져 있으면 단계 사이를 550ms 넘게 두어 계기판이 튀지 않고 차오르게 한다. 한 번에 하나만 돈다.
     계정이 바뀌거나 로그아웃하면(stopSolio) 회차(sweepSeq)를 올려 남은 단계와 늦은 답을 버린다.
     백업은 엔진이 설치되어 지키는 중(oneClickReady)일 때만 「지금 백업」을 부탁한다. 설치 전 · 멈춤 · 꺼짐에는 관리자 확인 창을 띄우지 않고 확인 필요로 둔다 */
  function readPcAudit() {
    const state = machine.read();
    const account = memberShown(state) && state.accountKey ? state.accountKey : null;
    if (pcAuditState.account !== account) { pcAuditState.seq += 1; pcAuditState.snap = null; pcAuditState.account = account; }
    if (!pcAuditApi || !account || disposed) return Promise.resolve(null);
    if (!pcAuditState.off && typeof pcAuditApi.onChanged === 'function') {
      try { const off = pcAuditApi.onChanged(() => { if (!disposed) void readPcAudit(); }); pcAuditState.off = typeof off === 'function' ? off : () => {}; } catch { pcAuditState.off = () => {}; }
    }
    const my = ++pcAuditState.seq;
    return Promise.resolve().then(() => pcAuditApi.snapshot()).catch(() => null).then(r => {
      if (disposed || my !== pcAuditState.seq || pcAuditState.account !== account) return null;
      if (r && r.ok !== false && ('security' in r || 'startup' in r)) { pcAuditState.snap = r; render(); }
      return r;
    });
  }
  /* 점검실 · 사무실 원클릭이 더 읽는 판(2026-12-07): inspect(AI 도구와 PC 위생), site(내 사이트 생존 점검), card(명세와 영수증 대조), billing(결제 비서).
     계정마다 따로 두고, 계정이 바뀌거나 로그아웃하면 바로 비운다. 읽기에 실패하면 앞 판을 지우지 않고, 로그인 거절이면 비운다 */
  // 정본 판(처음 설정의 「정본 비어 있음」)과 수집기 판(자료 모으기 꺼짐, 나라 없음). 수집기 판은 AI 직원 바뀜 알림이 오면 다시 읽는다(메뉴 정리 2단계 4-2절)
  const canonReadApi = options.solioCanon && typeof options.solioCanon.snapshot === 'function' ? options.solioCanon : null;
  const collectReadApi = options.office && typeof options.office.collectSnapshot === 'function'
    ? { snapshot: () => options.office.collectSnapshot(), ...(typeof options.office.onChanged === 'function' ? { onChanged: cb => options.office.onChanged(cb) } : {}) } : null;
  // 오늘 목록의 돈 줄(2026-12-16). 매출 장부의 오늘 요약을 읽고, 같은 길로 받은 돈과 영수증을 적는다(본체 revenue-today.cjs)
  const moneyApi = options.billingAssistant && typeof options.billingAssistant.revenue === 'function'
    ? { snapshot: (owner, input = {}) => options.billingAssistant.revenue('today', owner, input) } : null;
  // 정해진 때에 솔리오가 스스로 한 일의 판(2026-12-17). 회차가 끝나거나 다른 창에서 바꾸면 본체가 알린다(본체 solio-bots.cjs)
  const botsReadApi = options.solioBots && typeof options.solioBots.snapshot === 'function' ? options.solioBots : null;
  // 휴대폰 통화 읽기의 판(12-19 3판, 개발판). 상태와 수만 온다. 뒤 회차가 끝나거나 켜고 끄면 본체가 알린다(본체 solio-phone-calls.cjs)
  const callsReadApi = options.solioCalls && typeof options.solioCalls.snapshot === 'function' ? options.solioCalls : null;
  const EXTRA_API = { inspect: inspectApi, site: siteProbeApi, card: cardApi, billing: billingApi, canon: canonReadApi, collect: collectReadApi, money: moneyApi, bots: botsReadApi, calls: callsReadApi };
  /* got: 이 계정의 판을 읽은 상태(ok 읽음, failed 못 읽음, none 이 판을 쓰지 않음, 빈 글 아직). 오늘 목록이 읽지 못한 원천을 센다(한 목록 설계 3-3) */
  const freshExtra = () => ({ account: undefined, snap: null, seq: 0, autoRuntime: false, got: '' });
  const EXTRA_NONE = Object.freeze(['LAUNCHER_ONLY', 'NOT_AVAILABLE', 'UNAVAILABLE']);
  const extra = { inspect: freshExtra(), site: freshExtra(), card: freshExtra(), billing: freshExtra(), canon: freshExtra(), collect: freshExtra(), money: freshExtra(), bots: freshExtra(), calls: freshExtra() };
  const extraOffs = {};
  function extraAccount() { const s = machine.read(); return memberShown(s) && s.accountKey ? s.accountKey : null; }
  function extraRead(key) {
    const api = EXTRA_API[key], x = extra[key], account = extraAccount();
    if (x.account !== account) { x.seq += 1; x.snap = null; x.account = account; x.autoRuntime = false; x.got = ''; }
    if (!api || !account || disposed) return Promise.resolve(null);
    if (!extraOffs[key] && typeof api.onChanged === 'function') {
      try {
        const off = api.onChanged(() => { if (!disposed) void extraRead(key).then(() => { if (key === 'inspect') officeRefreshSettle(); }); });
        extraOffs[key] = typeof off === 'function' ? off : () => {};
      } catch { extraOffs[key] = () => {}; }
    }
    const my = ++x.seq;
    // 결제 비서와 명세 대조는 계정 열쇠(owner)로 묻는다. 본체가 지금 계정과 다르면 거절한다
    const call = key === 'card' ? () => api.status(account) : key === 'billing' || key === 'money' ? () => api.snapshot(account) : () => api.snapshot();
    return Promise.resolve().then(call).catch(() => null).then(r => {
      if (disposed || my !== x.seq || x.account !== account || extraAccount() !== account) return null;
      // 사이트 목록이 손상됐다는 답(BROKEN)도 판으로 넣어 콕핏과 상세 화면이 「등록 전」으로 오해하지 않게 한다
      if (r && typeof r === 'object' && (r.ok !== false || (key === 'site' && (r.code === 'BROKEN' || r.broken === true)) || ((key === 'bots' || key === 'calls') && r.code === 'STORAGE'))) { x.snap = r; x.got = 'ok'; if (key === 'calls') callsJournal(account, r); if (key === 'collect' && prog === SHOP) shopFeedRead(); render(); }
      else if (r && ['SIGN_IN_REQUIRED', 'AUTH_CHANGED', 'NOT_ALLOWED', 'LOGIN'].includes(r.code)) { x.snap = null; x.got = r.code === 'NOT_ALLOWED' ? 'none' : 'failed'; render(); }
      // 매출 장부는 여는 데 실패해도 UNAVAILABLE이고 까닭(message)이 함께 온다. 그때는 쓰지 않는 것이 아니라 읽지 못한 것이다
      else { const got = EXTRA_NONE.includes(r?.code) && !(key === 'money' && r.message) ? 'none' : x.snap ? 'ok' : 'failed'; if (x.got !== got) { x.got = got; render(); } }
      return r;
    });
  }
  const extraOf = (key, state) => (extra[key].account === state.accountKey && state.accountKey ? extra[key].snap : null);
  function extraReset() { for (const x of Object.values(extra)) { x.seq += 1; x.snap = null; x.account = undefined; x.autoRuntime = false; x.got = ''; } }
  /* 점검실 본체 점검 한 번(범위 ai-runtime · pc-hygiene · all). 본체가 답한 판을 바로 넣는다 */
  function inspectRun(scope) {
    if (!inspectApi || typeof inspectApi.run !== 'function') return Promise.resolve(null);
    const account = extraAccount();
    if (!account) return Promise.resolve(null);
    if (extra.inspect.account !== account) void extraRead('inspect');
    const my = extra.inspect.seq;
    return Promise.resolve().then(() => inspectApi.run({ scope })).catch(() => null).then(r => {
      if (disposed || extra.inspect.account !== account || extraAccount() !== account) return r;
      if (r && typeof r === 'object' && ('aiRuntime' in r || 'pcHygiene' in r)) {
        // 이번 실행의 답을 넣으며 세대를 올린다. 변경 알림으로 먼저 시작한 옛 조회가 늦게 와도 이 답을 덮지 못한다(GPT 검수 GA4)
        if (my === extra.inspect.seq && r.ok !== false) { extra.inspect.seq += 1; extra.inspect.snap = r; } else void extraRead('inspect');
        render();
      }
      return r;
    });
  }
  /* AI 도구 연결 상태 줄이 서는 방(구독과 정산, 협업 흐름)에 처음 들어오면 그 계정에서 한 번만 AI 도구를 확인한다(설계 0절 P1-11).
     이미 확인한 판이 있으면 다시 묻지 않는다. 사람이 「다시 확인」을 누르면 그때 다시 잰다 */
  function inspectRuntimeOnce() {
    const account = extraAccount();
    if (!inspectApi || !account) return;
    void extraRead('inspect').then(() => {
      const x = extra.inspect, s = x.snap;
      if (disposed || x.account !== account || x.autoRuntime || extraAccount() !== account) return;
      // 늦게 온 읽기의 답(r)이 아니라 그 계정이 지금 가진 판으로 본다. 이미 쟀거나 재는 중이면 다시 묻지 않는다
      if (Number.isFinite(s?.checkedAt?.aiRuntime) || (Array.isArray(s?.running) && s.running.includes('aiRuntime'))) return;
      x.autoRuntime = true;
      void inspectRun('ai-runtime');
    });
  }
  /* 사무실 원클릭이 읽는 부서 기능 판(자동 답장 비서, 경쟁사, 공모전 조사관, 오픈소스). 그 기능 줄이 서는 부서마다 한 번씩 읽는다.
     기능 줄은 일 맡기기가 켜진 판에서만 서므로 그 판이 아니면 읽지 않는다(featureWants와 같은 조건) */
  const OFFICE_DESK = Object.freeze([
    { feature: REPLY_FEATURE, attaches: attachesAutoReply }, { feature: COMPETITORS_FEATURE, attaches: attachesCompetitors },
    { feature: CONTESTS_FEATURE, attaches: attachesContests }, { feature: 'oss', attaches: attachesOss },
  ]);
  /* lastGot: 마지막 읽기에서 받은 그대로의 판(실패한 판도 그대로). 사무실 최신화 04가 이번에 읽지 못한 조사관을 찾는다(GPT 검수 GA5) */
  const desk = { account: undefined, from: null, list: [], seq: 0, loading: null, lastGot: [] };
  function deskWants(res) {
    if (!res || res.ok === false || res.available !== true || !Array.isArray(res.tasking?.tasks)) return [];
    const used = new Set(Array.isArray(res.tasking.used) ? res.tasking.used.filter(x => typeof x === 'string') : []);
    const depts = (Array.isArray(res.departments) ? res.departments : []).filter(d => d && typeof d.id === 'string' && d.id !== SOLIO_SEAT);
    // 솔리오가 정본으로 모은 자리(solio)는 그 자리에 판이 생긴 조사관만 실제 부서 뒤에 읽는다. 켠 적도 결과도 없는 계정은 지금과 같다(메뉴 정리 2단계 3-8절)
    const seat = OFFICE_DESK.filter(f => f.feature !== REPLY_FEATURE && used.has(f.feature + '/' + SOLIO_SEAT)).map(f => ({ feature: f.feature, deptId: SOLIO_SEAT }));
    return [...depts.flatMap(d => OFFICE_DESK.filter(f => f.attaches(d) || used.has(f.feature + '/' + d.id)).map(f => ({ feature: f.feature, deptId: d.id }))), ...seat];
  }
  function deskRead({ again = false } = {}) {
    const account = extraAccount(), api = readApi.office;
    if (desk.account !== account) { desk.seq += 1; Object.assign(desk, { account, from: null, list: [], loading: null, lastGot: [] }); }
    const res = account && reads.office.account === account ? reads.office.result : null;
    if (!account || !res || typeof api?.featureSnapshot !== 'function') return Promise.resolve(null);
    if (desk.loading) return desk.loading;
    if (res === desk.from && !again) return Promise.resolve(desk.list);
    const wants = deskWants(res);
    if (!wants.length) { desk.from = res; desk.list = []; desk.lastGot = []; return Promise.resolve(desk.list); }
    const my = ++desk.seq;
    desk.loading = Promise.all(wants.map(w => Promise.resolve().then(() => api.featureSnapshot(w.feature, w.deptId)).catch(() => null).then(snap => ({ ...w, snap }))))
      .then(got => {
        if (disposed || my !== desk.seq || desk.account !== account) return null;
        desk.loading = null;
        const ok = g => !!g.snap && typeof g.snap === 'object' && g.snap.ok !== false;
        // 다시 읽다 실패한 판은 앞에 읽은 판을 그대로 둔다
        desk.list = got.map(g => (ok(g) ? g : desk.list.find(p => p.feature === g.feature && p.deptId === g.deptId))).filter(Boolean);
        desk.lastGot = got;
        desk.from = res;
        render();
        return desk.list;
      });
    return desk.loading;
  }
  function deskReset() { desk.seq += 1; Object.assign(desk, { account: undefined, from: null, list: [], loading: null, lastGot: [] }); }
  /* 부른 일이 ms 안에 끝나지 않으면 기다리지 않는다. { value } · { error } · { timeout } 하나로 답한다 */
  /* 지금 도는 단계의 표. 그 단계의 기다림이 끝 시간을 넘기거나 오류로 끝나면 「읽지 못함」으로 적는다(설계 2절 읽지 못한 줄).
     회차는 한 번에 하나만 돌고 단계는 차례로 돌므로, 단계가 기다림을 부르는 동안 이 표는 그 단계의 것이다 */
  let sweepCtx = null;
  function sweepMiss(why) { if (sweepCtx && !sweepCtx.miss) { sweepCtx.miss = true; sweepCtx.why = why; } }
  function sweepWait(fn, ms, { quiet = false } = {}) {
    const ctx = quiet ? null : sweepCtx;
    const miss = why => { if (ctx && !ctx.miss) { ctx.miss = true; ctx.why = why; } };
    return new Promise(resolve => {
      let settled = false;
      const timer = setTimer(() => { if (!settled) { settled = true; miss('timeout'); resolve({ timeout: true }); } }, ms);
      Promise.resolve().then(fn).then(value => { if (!settled) { settled = true; clearTimer(timer); resolve({ value }); } }, () => { if (!settled) { settled = true; clearTimer(timer); miss('error'); resolve({ error: true }); } });
    });
  }
  const sweepPause = ms => new Promise(resolve => { setTimer(resolve, ms); });
  /* 이 회차가 아직 살아 있는가: 새 회차 · 계정 바뀜 · 로그아웃 · 닫힘이면 거짓. 단계 안의 await마다 다시 본다(GPT 검수 GA1) */
  function sweepAlive(my, account, kind = 'checkup') {
    if (disposed || my !== sweepSeqs[kind]) return false;
    const st = machine.read();
    return st.accountKey === account && memberShown(st);
  }
  async function sweepStep(key, account, my) {
    if (key === 'pc') {
      if (!pcAuditApi && !pcBridge && !inspectApi) return 'skip';
      let auditJob = null, profileJob = null, hygieneJob = null;
      // 이번 진단의 답(ran). 진입 때 먼저 보낸 상태 조회가 늦게 와도 판과 판정을 덮지 않게 세대(seq)를 잡는다(GPT 3차 검수 GA3)
      let ran = null;
      if (pcAuditApi && typeof pcAuditApi.run === 'function') {
        const mine = ++pcAuditState.seq;
        auditJob = sweepWait(() => pcAuditApi.run({ scope: 'all' }), SWEEP_TIMING.pc).then(o => {
          const r = o.value;
          if (r && ('security' in r || 'startup' in r) && pcAuditState.account === account && sweepAlive(my, account)) {
            ran = r;
            if (mine === pcAuditState.seq) { pcAuditState.snap = r; render(); }
          }
          return o;
        });
      }
      // PC 사양 다시 읽기가 null이나 ok:false로 끝나면 사양을 확인하지 못한 것이다(GPT 검수 GA7)
      if (pcBridge) profileJob = sweepWait(() => rooms.refreshPc?.(), SWEEP_TIMING.pc).then(o => (o.timeout || o.error || (o.value && o.value.ok !== false) ? o : { error: true }));
      // 비밀키 유출 위생과 AI 캐시 실측(점검실 01, 2026-12-07). 읽기만 하고 아무것도 지우지 않는다
      if (inspectApi && typeof inspectApi.run === 'function') hygieneJob = sweepWait(() => inspectRun('pc-hygiene'), SWEEP_TIMING.pc);
      const [auditOut, profileOut, hygieneOut] = await Promise.all([auditJob, profileJob, hygieneJob]);
      if (!sweepAlive(my, account)) return 'skip';
      // 이번 진단이 돌려준 답이 먼저다. 답이 없을 때만(진단을 부를 수 없는 PC) 지금 판으로 본다
      const judged = ran || (pcAuditState.account === account ? pcAuditState.snap : null);
      const a = cockpitAudit(judged);
      const failed = o => !!o && (o.timeout || o.error || o.value?.ok === false);
      // 새 진단이 ok:false로 끝나면 앞 진단이 양호해도 이번 점검은 확인하지 못한 것이다(GPT 2차 검수 GA5)
      const audit = (!!pcAuditApi && !a) || failed(auditOut) || judged?.ok === false || (!!a && !!(a.bad || a.caution || a.blind));
      const profile = failed(profileOut);
      // 위생을 확인하지 못했거나(끝 시간 넘김 · 실패) 비밀키처럼 보이는 파일이 저장소에 있으면 확인 필요다
      const hy = hygieneOut ? cockpitHygiene(extraOf('inspect', machine.read())) : null;
      const hygiene = !!hygieneOut && (failed(hygieneOut) || !hygieneOut.value || hy?.status === 'risk' || hy?.status === 'unknown' || hy?.status === 'unread');
      // 진단, 사양, 위생을 읽지 못한 것은 「읽지 못함」이다. 읽고 나서 나온 위험과 주의는 결과다(메뉴 정리 2단계 2절)
      if ((!!pcAuditApi && !a) || failed(auditOut) || judged?.ok === false || profile || (!!hygieneOut && (failed(hygieneOut) || !hygieneOut.value || hy?.status === 'unknown' || hy?.status === 'unread'))) sweepMiss('error');
      // 경고의 까닭을 남겨 두어, 실패한 쪽이 새로 정상이 되었을 때만 경고를 걷는다(Fable 설계 검토 P2-3)
      if (audit || profile || hygiene) { sweeps.checkup.warnWhy = { ...(sweeps.checkup.warnWhy || {}), pc: { audit, profile, hygiene } }; return 'warn'; }
      return 'done';
    }
    if (key === 'backup') {
      const api = readApi.backup;
      if (!api) return 'skip';
      // 백업 방이 열리지 않은 채 누른 회차(누를 때 「한 번에 점검하기」)에는 백업을 부탁하지 않는다(Fable 설계 검토 P1-3 나)
      const promised = sweeps.checkup.promised || { backupOn: false, allowBackup: false, allowFree: false };
      // 저절로 도는 회차와 백업 방이 빠진 채 누른 회차는 판을 새로 읽어 판정만 한다. 앞 읽기가 실패해 백업 방이 잠깐 빠졌을 수 있고,
      // 건너뛰면 장부에 남은 읽지 못한 줄을 읽지도 않고 지운다(메뉴 정리 2단계 2절 다시 보기, 카본 화면 검수 B1)
      const readOnly = promised.auto === true || !promised.backupOn;
      const first = await sweepWait(() => api.snapshot(), SWEEP_TIMING.backup);
      // 상태를 기다리는 사이 계정이 바뀌었으면 지금 백업을 부탁하지 않는다(GPT 검수 GA1)
      if (!sweepAlive(my, account)) return 'skip';
      const snap = first.value;
      if (!snap || snap.ok === false || snap.available === false) {
        syncRead('backup', { again: true });
        // 이 계정에 백업이 없거나(없음, 막힘) 저절로 회차가 볼 수 없는 계정이면 건너뛴다. 그 밖의 실패는 읽지 못한 것이다
        if (snap?.available === false || (readOnly && snap?.code === 'NOT_ALLOWED')) return 'skip';
        sweepMiss(snap ? 'error' : 'none');
        return 'warn';
      }
      // 읽기만 하는 회차는 지킴 중이면 끝냄, 아니면 확인 필요로 두고 백업과 비우기를 부탁하지 않는다(메뉴 정리 2단계 2절)
      if (readOnly) {
        if (reads.backup.account === account) { reads.backup.result = snap; reads.backup.done = true; rooms.observeBackup?.(snap); }
        render();
        return snap.status?.state === 'safe' || snap.status?.state === 'starting' ? 'done' : 'warn';
      }
      // 지키는 중일 때만 지금 백업을 부탁한다. 설치 전 · 멈춤 · 꺼짐 · 옮겨 감은 관리자 확인 없이 확인 필요로 남긴다
      if (!oneClickReady(snap) || typeof api.oneClick !== 'function') { syncRead('backup', { again: true }); return snap.status?.state === 'safe' || snap.status?.state === 'starting' ? 'done' : 'warn'; }
      // 누를 때 약속하지 않은 일(백업, 비우기)이 새 판에서 생겼으면 보내지 않는다. 새 판을 화면에 넣어 단추가 새 일을 말하게 하고, 사람이 보고 다시 누른다(Fable 설계 검토 P1-3 가)
      const nowWillFree = snap.status?.spaceFree === 'on' && (cockpitReclaim(snap, now()) > 0 || !(snap.space && typeof snap.space === 'object'));
      if (!promised.allowBackup || (!promised.allowFree && nowWillFree)) {
        if (snap.ok !== false && reads.backup.account === account) { reads.backup.result = snap; reads.backup.done = true; }
        render();
        return 'warn';
      }
      const res = await sweepWait(() => api.oneClick(), SWEEP_TIMING.backup, { quiet: true });
      if (!sweepAlive(my, account)) return 'skip';
      // 부탁한 직후의 판(기다리는 중 따위)을 콕핏이 바로 말하게 다시 읽는다(GPT 검수 GB7)
      syncRead('backup', { again: true });
      // 확인하지 못한 요청(끝 시간 넘김)은 완료로 치지 않는다(GPT 검수 GA6)
      return res.timeout || res.error || res.value?.ok === false ? 'warn' : 'done';
    }
    if (key === 'ai') {
      if (!subs) return 'skip';
      if (typeof subs.check === 'function') {
        // 구독 화면에서 이미 다시 확인하는 중이면 그 답을 기다린 뒤 판정한다(GPT 검수 GA5)
        // 첫 조회 실패 뒤의 복구 조회가 돌고 있어도 그 끝을 기다린다(GPT 3차 검수 GA8)
        // 계정을 바꾼 뒤에는 앞 계정의 진행 중 조회를 기다리지 않는다(GPT 4차 검수 GA1)
        const pending = sol.account === account ? solCheckWait : null;
        const o = pending ? await sweepWait(() => pending, SWEEP_TIMING.ai) : sol.checking ? (sweepMiss('timeout'), { timeout: true }) : await sweepWait(() => reread(), SWEEP_TIMING.ai);
        if (!sweepAlive(my, account)) return 'skip';
        if (o.timeout || o.error) return 'warn';
        // 예외 없이 실패를 답한 확인(갱신 중 SIGN_IN_REQUIRED 따위)도 앞 판으로 양호라 하지 않는다(GPT 2차 검수 GA2)
        if (o.value?.ok === false || sol.error || sol.snapshot?.ok === false) { sweepMiss('error'); return 'warn'; }
        // 성공으로 답해도 실제 확인 시각이 없거나 6시간을 넘으면 구독 화면은 다시 확인 실패로 적는다. 03도 같은 기준이다(GPT 3차 검수 GA5)
        const checkAt = sol.snapshot?.check?.at;
        if (sol.rereadFailed || typeof checkAt !== 'number' || !Number.isFinite(checkAt) || now() - checkAt > SIX_HOURS) { sweepMiss('none'); return 'warn'; }
      }
      const list = cockpitSubs(sol.account === account ? sol.snapshot : null, now());
      if (!list.length) { if (sol.snapshot) return 'done'; sweepMiss('none'); return 'warn'; }
      return list.some(x => x.relogin || x.error || x.low) ? 'warn' : 'done';
    }
    if (key === 'runtime') {
      // AI 도구 다섯의 설치와 판, 로그인(본체 점검) + 협업 흐름 지도와 예약 작업 계기판 다시 읽기
      const mapOn = wfMap.available, boardOn = !!readApi.workflows;
      if (!inspectApi && !mapOn && !boardOn) return 'skip';
      const [ro, mo, wo] = await Promise.all([
        inspectApi && typeof inspectApi.run === 'function' ? sweepWait(() => inspectRun('ai-runtime'), SWEEP_TIMING.runtime) : Promise.resolve(null),
        mapOn ? sweepWait(() => wfMap.reload(), SWEEP_TIMING.runtime) : Promise.resolve(null),
        boardOn ? sweepWait(() => syncRead('workflows', { again: true, force: true }), SWEEP_TIMING.runtime) : Promise.resolve(null),
      ]);
      if (!sweepAlive(my, account)) return 'skip';
      if (ro && (ro.timeout || ro.error || !ro.value || ro.value.ok === false)) { sweepMiss(ro.value ? 'error' : 'none'); return 'warn'; }
      // 협업 흐름 지도와 계기판 다시 읽기가 끝 시간을 넘기거나 실패해도 확인하지 못한 것이다(아스트라 설계 검토)
      if (mo && (mo.timeout || mo.error || mo.value?.ok === false)) { sweepMiss('error'); return 'warn'; }
      if (wo && (wo.timeout || wo.error || !wo.value)) { sweepMiss('none'); return 'warn'; }
      // 이번 실행이 돌려준 답이 먼저다. 늦게 온 옛 조회가 판을 덮었어도 이번 결과(확인 못함, 재로그인 따위)를 묻지 않는다(GPT 검수 GA4)
      const own = ro?.value && typeof ro.value === 'object' && ro.value.ok !== false && 'aiRuntime' in ro.value ? ro.value : null;
      if (own && extra.inspect.account === account && extra.inspect.snap !== own) {
        const cur = extra.inspect.snap?.checkedAt?.aiRuntime, mine = own.checkedAt?.aiRuntime;
        if (!Number.isFinite(cur) || !Number.isFinite(mine) || mine >= cur) { extra.inspect.seq += 1; extra.inspect.snap = own; render(); }
      }
      const rt = cockpitRuntime({ inspect: own || extraOf('inspect', machine.read()), workflowMap: wfMap.raw?.() || null, workflowBoard: reads.workflows.account === account ? reads.workflows.result : null });
      return rt.tone === 'warn' ? 'warn' : 'done';
    }
    if (key === 'update') {
      const [uo, bo] = await Promise.all([sweepWait(() => rooms.refreshUpdate?.(), SWEEP_TIMING.update), readApi.backup ? sweepWait(() => readApi.backup.snapshot(), SWEEP_TIMING.update, { quiet: true }) : Promise.resolve(null)]);
      if (!sweepAlive(my, account)) return 'skip';
      // 이번에 받은 백업 판을 버리지 않는다. 판에 먼저 넣고 04 판정에도 바로 쓴다(GPT 3차 검수 GA6)
      const fresh = bo?.value && typeof bo.value === 'object' && !(bo.value.ok === false && bo.value.code === 'SIGN_IN_REQUIRED') ? bo.value : null;
      if (fresh && fresh.ok !== false && reads.backup.account === account) { reads.backup.result = fresh; reads.backup.done = true; rooms.observeBackup(fresh); }
      if (readApi.backup) syncRead('backup', { again: true });
      const u = rooms.updateSnapshot?.() || null;
      // 확인 중인 채로 끝났거나(끝 시간 넘김) 확인이 실패했으면 최신이라 하지 않는다(GPT 검수 GA2 · GB6)
      if (uo.timeout || uo.error || u?.state === 'checking' || u?.state === 'error') { sweepMiss(u?.state === 'error' ? 'error' : 'timeout'); return 'warn'; }
      const state = machine.read();
      const backupRaw = fresh && fresh.ok !== false ? fresh : reads.backup.account === account ? reads.backup.result : null;
      const backupOn = programsFor(state, readScenes(state)).some(p => p.key === 'backup');
      // 자동 백업이 깔린 PC에서 이번 백업 판을 읽지 못했으면 그 새 판도 확인하지 못한 것이다
      const engineKnown = !!(backupRaw?.engine?.version || backupRaw?.status?.engine);
      if (bo && backupOn && engineKnown && (bo.timeout || bo.error || bo.value?.ok === false)) { sweepMiss(bo.timeout ? 'timeout' : 'error'); return 'warn'; }
      const c = buildOneclickCockpit({ update: u, backupOn, backupRaw, now: now() });
      const row = c.rows.find(r => r.key === 'update');
      return row?.tone === 'warn' ? 'warn' : 'done';
    }
    return 'skip';
  }
  /* 주 단추. kind는 누른 콕핏(checkup 점검실, office 사무실)이고, 없으면 지금 선 콕핏이다.
     두 회차는 사업계획서와 백업 판을 함께 읽으므로 한쪽이 도는 동안 다른 쪽 시작은 받지 않는다(설계 0절 P1-2).
     단계 목록(steps)은 누른 순간 화면에 보인 줄의 열쇠로 고정한다. 도중에 줄이 늘거나 줄어도 그 회차는 처음 약속한 줄만 돈다 */
  /* 오늘의 주 단추(설계 3-2절 「오늘 회차 한 장」). 점검실 회차를 묶음 차례(pc, backup, update, ai, runtime)로 돌리고,
     끝나면 같은 계정과 같은 회차일 때만 사무실 회차(rsi, todo, sns, site, biz 가운데 이 계정의 줄)를 잇는다.
     사무실 단계 목록은 누른 순간 고정한다. 두 회차는 겹치지 않고, 오늘 회차가 도는 동안 다시 누름은 받지 않는다 */
  function runTodaySweep({ auto = false } = {}) {
    const state = machine.read();
    if (disposed || clientMode() !== 'app' || space !== 'solio' || !memberShown(state) || !state.accountKey) return false;
    const account = state.accountKey;
    if (todayRun && todayRun.account === account && (todayRun.stage === 'checkup' || todayRun.stage === 'office')) return false;
    // 점검 봇의 더하는 회차가 돌고 있으면 멈추고 전체 점검을 돌린다(누른 단추가 먹지 않는 일이 없게)
    if (extraLive(extraRun, account)) extraAbort(account);
    if (Object.values(sweeps).some(s => s.phase === 'running' && s.account === account)) return false;
    todayNote = '';
    todayFix = { account, rows: {} };
    const officeSteps = todayOfficeSteps(officeCockpitOf(state)?.steps || []);
    const run = { id: ++todaySeq, account, stage: 'checkup', checkupSeq: 0, officeSeq: 0, officeSteps, officeStarted: false, startedAt: now(), doneAt: null, auto: auto === true, read: [], unread: [], why: {}, warn: [] };
    todayRun = run;
    refreshOps();
    refreshAgendaToday();
    if (!runOneclickSweep('checkup', { steps: TODAY_CHECKUP_STEPS, auto: auto === true })) { if (todayRun === run) todayRun = null; render(); return false; }
    run.checkupSeq = sweepSeqs.checkup;
    return true;
  }
  /* 한 회차가 끝나면(끝까지 돌았거나 버려졌거나) 오늘 회차의 다음 단계를 정한다 */
  function todayNext(kind, my, account) {
    const run = todayRun;
    if (disposed || !run || run.account !== account) return;
    if (kind === 'checkup' && run.stage === 'checkup' && run.checkupSeq === my) {
      const alive = sweeps.checkup.phase === 'done' && sweeps.checkup.account === account && machine.read().accountKey === account && memberShown(machine.read());
      if (!alive) { run.stage = 'aborted'; run.doneAt = now(); render(); return; }
      todayTake(run, sweeps.checkup);
      if (!run.officeSteps.length) { run.stage = 'done'; run.doneAt = now(); schedRunDone(run); render(); return; }
      const was = sweeps.office;
      sweeps.office = { phase: 'running', step: 0, stepKey: run.officeSteps[0], steps: [...run.officeSteps], results: {}, lastRunAt: was.account === account ? was.lastRunAt : null, account, auto: run.auto };
      run.stage = 'office'; run.officeStarted = true;
      run.officeSeq = ++sweepSeqs.office;
      render();
      void sweepRun('office', run.officeSeq, account);
      return;
    }
    if (kind === 'office' && run.stage === 'office' && run.officeSeq === my) {
      run.stage = sweeps.office.phase === 'done' && sweeps.office.account === account ? 'done' : 'aborted';
      run.doneAt = now();
      if (run.stage === 'done') { todayTake(run, sweeps.office); schedRunDone(run); }
      render();
    }
  }
  /* 끝까지 돈 회차 하나의 줄 결과를 오늘 회차에 모은다. 읽은 줄(끝냄, 경고)과 읽지 못한 줄을 가른다 */
  function todayTake(run, sw) {
    const res = sw?.results || {}, miss = new Set(Array.isArray(sw?.misses) ? sw.misses : []);
    for (const [key, r] of Object.entries(res)) {
      if (miss.has(key)) { if (!run.unread.includes(key)) run.unread.push(key); run.why[key] = sw.missWhy?.[key] || 'none'; }
      else if (r === 'done' || r === 'warn') { if (!run.read.includes(key)) run.read.push(key); if (r === 'warn' && Array.isArray(run.warn) && !run.warn.includes(key)) run.warn.push(key); }
    }
  }
  /* ── 매일 정한 시각 점검(메뉴 정리 2단계 2절) ── */
  function schedOf(account) {
    if (sched.account !== account) {
      const raw = readStorage(storage, TODAY_SCHEDULE_KEY + account);
      sched = { account, s: normalizeSchedule(raw, now()) };
      // 처음 본 날을 남긴다. 처음 안내가 남은 계정은 그날만 저절로 돌지 않는다
      if (raw == null) schedSave();
    }
    return sched.s;
  }
  function schedSave() { if (sched.account && sched.s) writeStorage(storage, TODAY_SCHEDULE_KEY + sched.account, JSON.stringify(sched.s)); }
  /* 끝까지 돈 회차를 적는다. 저절로 끝났고 읽지 못한 줄이 없으면 「오늘 솔리오가 끝낸 일」에 그 몫 한 번만 남긴다(Fable 설계 검토 A-4) */
  function schedRunDone(run) {
    if (!run || run.stage !== 'done' || typeof run.doneAt !== 'number') return;
    const prev = schedOf(run.account);
    sched.s = noteRunDone(prev, { startedAt: run.startedAt, doneAt: run.doneAt, auto: run.auto === true, read: run.read, unread: run.unread, why: run.why });
    schedSave();
    officeNoteRun(run);
    if (!justSaid(prev, sched.s)) return;
    todoMemo(run.account);
    const fin = Array.isArray(todo.memo.fin) ? todo.memo.fin : [];
    const key = 'today:' + sched.s.book.slot;
    if (fin.some(f => f && f.key === key)) return;
    todo.memo = { ...todo.memo, fin: [...fin, { key, at: run.doneAt, where: '오늘 점검', say: '매일 점검을 마쳤습니다.' }] };
    todoSave();
  }
  /* 회원 판정이 선 뒤 첫 읽기(사무실, 백업, 구독)가 답했거나 2분이 지났다(설계 2절 조건 5) */
  function schedSettled(account, t) {
    if (t - schedSeen >= TODAY_SCHEDULE_TIMING.settle) return true;
    const answered = key => !readApi[key] || (reads[key].account === account && reads[key].done === true);
    return answered('office') && answered('backup') && (!subs || (sol.account === account && !!sol.snapshot));
  }
  /* 저절로 띄울지 본다. 1분 타이머(창이 숨어도 돈다), 창이 다시 보일 때, 첫 읽기가 답했을 때 부른다 */
  function schedCheck() {
    if (disposed) return false;
    const state = machine.read();
    if (clientMode() !== 'app' || space !== 'solio' || !memberShown(state) || !state.accountKey) return false;
    const account = state.accountKey, t = now(), s = schedOf(account), firstrun = firstrunDue(state);
    if (!schedSettled(account, t)) return false;
    // 사람이 돌리는 회차나 더하는 회차가 있으면 끝난 뒤 다시 본다(조건 6)
    if (extraLive(todayRun, account) || extraLive(extraRun, account)) return false;
    if (Object.values(sweeps).some(x => x.phase === 'running' && x.account === account)) return false;
    // 앱을 켠 뒤 처음으로 일정을 살피는 때다. 점검 봇이 중이면 더하는 회차는 이때 한 번만 본다(사무실 설계 6-2).
    // 도는 회차 때문에 미룬 판정에서는 쓰지 않고, 실제로 판정하는 때에 쓴다(카본 검수 C4)
    const boot = !extraBooted.has(account);
    extraBooted.add(account);
    if (shouldAutoRun(s, t, { firstrun })) {
      if (!runTodaySweep({ auto: true })) return false;
      sched.s = noteAutoStart(sched.s, t);
      schedSave();
      return true;
    }
    return extraDue(s, t, { boot, firstrun }) && runExtraSweep(account);
  }
  function schedSoon() {
    if (disposed || schedSoonTimer !== null) return;
    schedSoonTimer = setTimer(() => { schedSoonTimer = null; schedCheck(); }, 0);
  }
  /* 솔리오 공간에 회원이 보이는 동안 시계를 둔다. 창이 다시 보이면 그 자리에서 한 번 본다. 나갔다 들어오면 첫 읽기 기다림을 처음부터 센다 */
  function syncSchedule() {
    const state = machine.read();
    const want = !disposed && clientMode() === 'app' && space === 'solio' && memberShown(state) && !!state.accountKey;
    if (want && schedTimer === null && typeof setTick === 'function') { schedSeen = now(); schedSettledSeen = false; schedTimer = setTick(() => { schedCheck(); }, TODAY_SCHEDULE_TIMING.tick); schedSoon(); }
    else if (!want && schedTimer !== null) { clearTick(schedTimer); schedTimer = null; }
    // 첫 읽기(사무실, 백업, 구독)가 답한 때도 한 번 본다(설계 2절 확인하는 때)
    if (want && schedTimer !== null && !schedSettledSeen && schedSettled(state.accountKey, now())) { schedSettledSeen = true; schedSoon(); }
    const hidden = isHidden();
    if (want && schedHidden && !hidden) schedSoon();
    schedHidden = hidden;
  }
  /* 설정 곁방의 「오늘 점검」 줄이 읽고 고치는 다리(solio-rooms.mjs todayRow) */
  const todaySchedule = {
    read() {
      const state = machine.read();
      if (!memberShown(state) || !state.accountKey) return null;
      const s = schedOf(state.accountKey);
      return { on: s.on, time: s.time, last: s.last ? '마지막 점검 ' + clockWords(s.last.doneAt, now()) : '' };
    },
    set(patch = {}) {
      const state = machine.read();
      if (!memberShown(state) || !state.accountKey) return { ok: false };
      // 시각이나 켬을 저장하면 사람이 고른 것이고, 바꾼 때부터의 몫만 센다(한 목록 설계 5-1)
      const next = saveSettings(schedOf(state.accountKey), patch, now());
      if (!next) return { ok: false };
      sched.s = next;
      schedSave();
      render();
      return { ok: true, on: next.on, time: next.time };
    },
    /* 오늘 상태줄의 「밤 11시로 옮기기」와 「9시 그대로」 */
    ask(choice) {
      const state = machine.read();
      if (!memberShown(state) || !state.accountKey) return { ok: false };
      const cur = schedOf(state.accountKey), next = answerAsk(cur, choice, now());
      if (!next || next === cur) return { ok: false };
      sched.s = next;
      schedSave();
      render();
      return { ok: true };
    },
  };
  /* ── 점검 봇의 더하는 회차(2026-12-17 사무실 설계 6-2) ──
     업무 강도가 중이나 상이면 점검 봇의 일곱 줄(첫 묶음 다섯과 시스템 건강, 내 사이트)만 다시 읽는다. 오늘 회차(todayRun)를 쓰지 않으므로
     오늘 머리의 「마지막 점검」과 매일 점검 상태줄이 이 회차를 전체 점검처럼 말하지 않는다. 일정에는 extra만 적고 몫 장부와 last는 건드리지 않는다.
     사무실 회차는 다시 읽는 두 줄만 돌고, 다른 줄(일감, SNS, 사업 점검)의 결과와 읽지 못함 표시는 앞 회차의 것을 그대로 둔다.
     회차 한 장: { id, account, stage: checkup · office · done · aborted, checkupSeq, officeSeq, officeSteps, startedAt, doneAt, read, unread, warn, prev } */
  const EXTRA_OFFICE_STEPS = Object.freeze(['rsi', 'site']);
  function extraLive(r, account) { return !!r && r.account === account && (r.stage === 'checkup' || r.stage === 'office'); }
  function runExtraSweep(account) {
    const state = machine.read();
    if (disposed || clientMode() !== 'app' || space !== 'solio' || !memberShown(state) || state.accountKey !== account) return false;
    if (extraLive(todayRun, account) || extraLive(extraRun, account)) return false;
    if (Object.values(sweeps).some(x => x.phase === 'running' && x.account === account)) return false;
    const officeSteps = todayOfficeSteps(officeCockpitOf(state)?.steps || []).filter(k => EXTRA_OFFICE_STEPS.includes(k));
    const run = { id: ++extraSeq, account, stage: 'checkup', checkupSeq: 0, officeSeq: 0, officeSteps, startedAt: now(), doneAt: null, read: [], unread: [], warn: [], prev: null };
    extraRun = run;
    if (!runOneclickSweep('checkup', { steps: TODAY_CHECKUP_STEPS, auto: true })) { if (extraRun === run) extraRun = null; render(); return false; }
    run.checkupSeq = sweepSeqs.checkup;
    return true;
  }
  /* 끝까지 돈 회차 하나의 줄 결과를 더하는 회차에 모은다. only를 주면 그 줄만 본다(사무실 회차에는 앞 회차의 줄이 남아 있다) */
  function extraTake(run, sw, only = null) {
    const res = sw?.results || {}, miss = new Set(Array.isArray(sw?.misses) ? sw.misses : []);
    for (const [key, r] of Object.entries(res)) {
      if (only && !only.includes(key)) continue;
      if (miss.has(key)) { if (!run.unread.includes(key)) run.unread.push(key); }
      else if (r === 'done' || r === 'warn') {
        if (!run.read.includes(key)) run.read.push(key);
        if (r === 'warn' && !run.warn.includes(key)) run.warn.push(key);
      }
    }
  }
  function extraNext(kind, my, account) {
    const run = extraRun;
    if (disposed || !run || run.account !== account) return;
    if (kind === 'checkup' && run.stage === 'checkup' && run.checkupSeq === my) {
      const st = machine.read();
      if (!(sweeps.checkup.phase === 'done' && sweeps.checkup.account === account && st.accountKey === account && memberShown(st))) { run.stage = 'aborted'; run.doneAt = now(); render(); return; }
      extraTake(run, sweeps.checkup);
      if (!run.officeSteps.length) { extraDone(run); return; }
      const was = sweeps.office.account === account ? sweeps.office : null, steps = run.officeSteps;
      const drop = o => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).filter(([k]) => !steps.includes(k)));
      run.prev = was;
      sweeps.office = { phase: 'running', step: 0, stepKey: steps[0], steps: [...steps], results: drop(was?.results), marks: drop(was?.marks),
        misses: (Array.isArray(was?.misses) ? was.misses : []).filter(k => !steps.includes(k)), missWhy: drop(was?.missWhy), lastRunAt: was ? was.lastRunAt : null, account, auto: true, extra: true };
      run.stage = 'office';
      run.officeSeq = ++sweepSeqs.office;
      render();
      void sweepRun('office', run.officeSeq, account);
      return;
    }
    if (kind === 'office' && run.stage === 'office' && run.officeSeq === my) {
      if (sweeps.office.phase === 'done' && sweeps.office.account === account) { extraTake(run, sweeps.office, run.officeSteps); extraDone(run); return; }
      // 도중에 멈춘 사무실 회차는 앞 회차의 판을 되살린다(다른 줄의 결과를 잃지 않게). 계정이 바뀌었으면 이미 비웠다
      if (run.prev && machine.read().accountKey === account && sweeps.office.phase !== 'running') sweeps.office = run.prev;
      run.stage = 'aborted'; run.doneAt = now(); render();
    }
  }
  /* 끝까지 돈 더하는 회차를 일정과 사무실 일지에 적는다. 한 회차가 PC를 1분 넘게 붙잡았거나 바깥을 다섯 번 넘게 불렀으면 무겁다.
     바깥 부름은 앱 새 판 묻기 한 번과 내 사이트 주소마다 한 번이다 */
  function extraDone(run) {
    run.stage = 'done'; run.doneAt = now();
    // 사무실 칸의 「마지막 최신화」는 모든 줄을 돈 회차의 때로 둔다. 앱을 켠 뒤 모든 줄을 돈 적이 없으면(앞 회차가 없으면) 비워 둔다(카본 검수 C2)
    if (run.officeSteps.length && sweeps.office.account === run.account && sweeps.office.extra === true) sweeps.office.lastRunAt = run.prev?.lastRunAt ?? null;
    const sites = run.officeSteps.includes('site') && Array.isArray(extra.site.snap?.items) ? extra.site.snap.items.length : 0;
    const heavy = run.doneAt - run.startedAt > EXTRA_TIMING.busy || 1 + sites > EXTRA_TIMING.calls;
    sched.s = noteExtraDone(schedOf(run.account), { startedAt: run.startedAt, doneAt: run.doneAt, heavy });
    schedSave();
    officeNote(run.account, { b: 'guard', at: run.doneAt, k: run.read.length ? 'extra' : 'extra-fail', n: run.warn.length });
    render();
  }
  /* 사람이 전체 점검을 누르면 도는 더하는 회차를 멈춘다. 사무실 회차였으면 앞 회차의 판을 되살린다 */
  function extraAbort(account) {
    const run = extraRun;
    if (!extraLive(run, account)) return;
    const k = run.stage;
    sweepSeqs[k] += 1;
    // 앞 회차가 없던 사무실 회차는 처음 판으로 둔다. 끝까지 돌지 않은 판을 끝난 것으로 남기지 않는다(카본 검수 C5)
    sweeps[k] = k === 'office' ? run.prev || freshSweep() : { ...sweeps[k], phase: 'done', step: -1, stepKey: null };
    run.stage = 'aborted'; run.doneAt = now();
  }

  /* ── 사무실(봇 여섯, 2026-12-17 사무실 설계 4절, 6절) ──
     officeUi: 고른 봇, 좁은 판인가와 덮개, 막 바꾼 강도의 한마디(say), 되돌리기 알림(toast, undo), 오른쪽 클릭 메뉴, 출시판으로 보기, 막힌 칸(bump), 저장 중(busy),
     다른 자리에서 봇을 지정해 열었는가(pick: 사무실이 서며 오는 폭 알림이 좁은 판이면 그때 덮개를 연다).
     메모리에만 두고 계정이 바뀌면 버린다(좁은 판인가는 자리 폭이라 남긴다). officeShown은 마지막으로 지은 장면이다(고른 봇과 알림 읽음에 쓴다) */
  const freshOfficeUi = (account = null, narrow = false) => ({ account, sel: null, narrow, open: false, say: null, toast: null, menu: null, release: false, bump: null, undo: null, busy: false, pick: false,
    // 고른 보기(3D 사무실, 간략히)는 이 PC에 계정마다 남긴다
    view: viewOf(account ? readStorage(storage, VIEW_KEY + account) : null) });
  let officeUi = freshOfficeUi(), officeShown = null, officeTimer = null, officeNoted = { account: null, key: '' };
  const officeDev = { asked: false, data: null };
  function officeUiFor(account) {
    if (officeUi.account !== account) { officeUi = freshOfficeUi(account, officeUi.narrow); officeShown = null; }
    return officeUi;
  }
  /* 사무실을 떠나면(다른 자리, 겹창, 다른 공간) 메뉴와 좁은 판 덮개를 내린다. 돌아오면 목록부터 선다(오늘 목록의 leave와 같다. Fable 검수 F4) */
  function officeLeave() { officeUi.menu = null; officeUi.open = false; officeUi.pick = false; }
  /* 사무실 일지 장부(4-4). 계정마다 이 PC에 7일, 120줄까지 둔다 */
  function officeLedgerOf(account) { return officeLedgerRead(readStorage(storage, OFFICE_KEY + account), now()); }
  function officeNote(account, rows) {
    if (!account) return;
    const cur = officeLedgerOf(account), before = JSON.stringify(cur);
    let led = cur;
    for (const row of Array.isArray(rows) ? rows : [rows]) led = officeLedgerAdd(led, row, now());
    const text = JSON.stringify(led);
    if (text !== before) writeStorage(storage, OFFICE_KEY + account, text);
  }
  /* 되돌린 강도 줄은 일지에서 지운다(없던 일로 한다) */
  function officeDrop(account, { b, k, at }) {
    const led = officeLedgerOf(account), rows = led.rows.filter(r => !(r.b === b && r.k === k && r.at === at));
    if (rows.length !== led.rows.length) writeStorage(storage, OFFICE_KEY + account, JSON.stringify({ ...led, rows }));
  }
  /* 끝까지 돈 매일 점검을 봇마다 한 줄씩 적는다. 그 봇의 줄을 하나라도 읽었으면 살핌(경고로 읽은 줄 수와 함께), 하나도 읽지 못했으면 다 확인하지 못함이다 */
  function officeNoteRun(run) {
    const per = {};
    for (const key of [...run.read, ...run.unread]) {
      const b = checkBot(key);
      if (!b) continue;
      const p = per[b] ??= { read: 0, warn: 0 };
      if (run.read.includes(key)) p.read += 1;
      if (Array.isArray(run.warn) && run.warn.includes(key)) p.warn += 1;
    }
    officeNote(run.account, Object.entries(per).map(([b, p]) => ({ b, at: run.doneAt, k: p.read ? 'check' : 'check-fail', n: p.warn })));
  }
  /* 지원사업 찾기와 자료 모으기의 끝을 본 때 일지에 적는다. 같은 원천의 같은 끝은 장부가 한 번만 받는다.
     지원사업 찾기가 도는 동안의 판은 앞 회차의 실패를 가려 두므로 적지 않는다 */
  function officeJournalSync(state) {
    const acct = state.accountKey;
    if (!acct) return;
    const g = extraOf('bots', state), c = extraOf('collect', state);
    const gAt = g && g.ok === true && g.on === true && g.running !== true ? Date.parse(String(g.lastAt || '')) : NaN;
    const cs = c && c.ok !== false && Array.isArray(c.engines) ? c.engines.filter(e => e && Number.isFinite(e.lastDoneAt) && e.lastDoneAt > 0 && collectBot(e.feature)) : [];
    const key = JSON.stringify([Number.isFinite(gAt) ? gAt : 0, g?.failed === true, cs.map(e => [e.feature, e.lastDoneAt])]);
    if (officeNoted.account === acct && officeNoted.key === key) return;
    officeNoted = { account: acct, key };
    const rows = [];
    // 수는 그 회차가 오늘 목록에 새로 올린 공고다. 판에 남아 있는 공고 전체를 세지 않는다. 본체가 그 수를 주지 않으면 수 문장을 빼고 적는다(Fable 검수 F3)
    const posted = Number.isSafeInteger(g?.posted) && g.posted >= 0 ? g.posted : 0;
    if (Number.isFinite(gAt)) rows.push({ b: 'grant', at: gAt, k: g.failed === true ? 'grant-fail' : 'grant', n: g.failed === true ? 0 : posted });
    for (const e of cs) rows.push({ b: collectBot(e.feature), at: e.lastDoneAt, k: 'collect', n: 0 });
    if (rows.length) officeNote(acct, rows);
  }
  /* 사무실에서 고른 봇의 일지에 선 알림 줄(4-4 알림 읽음). 일지와 같은 7일과 봇 가르기로 본다 */
  /* 사무실에서 지금 자세히에 서 있는 봇의 새 알림만 읽은 것이다(카본 검수 C1). 알림함은 사무실 장면보다 먼저 지어지므로 마지막 장면(officeShown)이 아니라
     지금 고른 봇(officeUi)을 먼저 본다. 고르지 않았으면 마지막 장면이 스스로 고른 봇이다. 좁은 판에서 자세히 덮개가 닫혀 있으면 일지를 보지 않은 것이다 */
  function officeSeen(account, r, time) {
    const u = officeUi.account === account ? officeUi : null;
    if (!u || (u.narrow && !u.open)) return false;
    const sel = isBot(u.sel) ? u.sel : officeShown && officeShown.account === account ? officeShown.sel : null;
    return !!sel && inboxBot(r.key) === sel && Number.isFinite(r.at) && time - r.at < OFFICE_KEEP_MS;
  }
  /* 장면이 읽는 두 봇의 판. 지원사업 찾기 다리가 없는 앱(손님 앱, 시험)이나 이 계정에 쓰지 않는 판은 열리지 않은 것으로 본다 */
  function officeInputs(state) {
    const acct = state.accountKey, t = now(), s = schedOf(acct);
    // next는 더하는 회차까지 본 점검 봇의 다음 때, slotNext는 정한 시각 회차의 다음 때다(다른 봇은 이것을 말한다. Fable 검수 F2)
    const firstrun = firstrunDue(state);
    const guard = { on: s.on, time: s.time, lv: scheduleLevel(s), slow: s.slow === true, next: guardNextAt(s, t, { firstrun }), slotNext: guardSlotNextAt(s, t, { firstrun }),
      last: s.last ? s.last.doneAt : null, extraLast: s.extra ? s.extra.doneAt : null };
    const x = extra.bots, g = extraOf('bots', state);
    const grant = !botsReadApi || (x.account === acct && x.got === 'none') ? { ok: true, known: true, open: false } : g || (x.account === acct && x.got === 'failed' ? { ok: false } : null);
    return { guard, grant, t };
  }
  /* 지금 도는 회차의 봇과 단계 이름. 더하는 회차는 점검 봇이 일하는 중이다 */
  function officeRunOf(acct) {
    const cur = extraLive(todayRun, acct) ? todayRun : extraLive(extraRun, acct) ? extraRun : null;
    if (!cur) return null;
    const sw = sweeps[cur.stage], key = sw && sw.account === acct && sw.phase === 'running' && typeof sw.stepKey === 'string' ? sw.stepKey : '';
    return { bot: key ? checkBot(key) || null : null, extra: cur === extraRun, label: key ? TODAY_ROW_NAME[key] || '' : '' };
  }
  /* 개발판에서만 본체가 넘기는 봇 기능 목록. 출시판 앱의 다리는 null을 준다. 한 번만 묻는다 */
  function officeDevOf() {
    if (!officeDev.asked && typeof botsReadApi?.devCaps === 'function') {
      officeDev.asked = true;
      void Promise.resolve().then(() => botsReadApi.devCaps()).catch(() => null).then(d => {
        if (disposed || !d || typeof d !== 'object' || !d.bots || typeof d.bots !== 'object') return;
        officeDev.data = d;
        render();
      });
    }
    return officeDev.data;
  }
  function officeSceneOf(state) {
    const acct = state.accountKey, u = officeUiFor(acct), { guard, grant, t } = officeInputs(state);
    // 시간이 다 된 한마디, 알림, 막힌 칸의 까닭은 걷는다
    if (u.say && t - u.say.at >= SAY_MS) u.say = null;
    if (u.toast && t - u.toast.at >= SAY_MS) { u.toast = null; u.undo = null; }
    if (u.bump && t - u.bump.at >= SAY_MS) u.bump = null;
    // 자료 모으기 판을 읽지 못했으면 그렇다고 넘긴다. 그 판에 걸린 봇이 끝냈다고 말하지 않게 한다(카본 검수 D3)
    const collect = extraOf('collect', state) || (extra.collect.account === acct && extra.collect.got === 'failed' ? { ok: false } : null);
    const sc = officeScene({ tally: listCtl.tally(acct), guard, grant, collect, run: officeRunOf(acct), ledger: readStorage(storage, OFFICE_KEY + acct),
      inbox: Array.isArray(inbox.rows) ? inbox.rows : [], dev: officeDevOf(), ui: { ...u, bump: u.bump ? { b: u.bump.b, v: u.bump.v } : null }, now: t });
    officeShown = { account: acct, sel: sc.sel };
    // 걷을 때가 오면 다시 그린다
    if (officeTimer !== null) { clearTimer(officeTimer); officeTimer = null; }
    const ends = [u.say, u.toast, u.bump].filter(Boolean).map(x => x.at + SAY_MS);
    if (ends.length && !disposed) officeTimer = setTimer(() => { officeTimer = null; render(); }, Math.max(50, Math.min(...ends) - t + 20));
    return sc;
  }
  /* 강도를 바꾼 뒤: 일지 한 줄, 그 강도의 한마디 6초, 되돌리기 알림 6초 */
  function officeLevelDone(acct, b, from, to) {
    const u = officeUiFor(acct), at = now();
    officeNote(acct, { b, at, k: 'lv', n: to, p: from });
    u.say = { b, v: to, at };
    u.toast = { text: `${fullName(b)}의 ${lvChangeText(from, to)}`, undo: true, at };
    u.undo = { b, from, to, at };
    u.bump = null;
    render();
  }
  function officeFail(acct, note) {
    const u = officeUiFor(acct);
    u.toast = { text: note || '저장하지 못했습니다. 잠시 뒤 다시 해 주세요.', undo: false, at: now() };
    u.undo = null;
    render();
  }
  /* 업무 강도 칸을 골랐다. 막힌 칸이면 손잡이가 튕기고 까닭이 선다. 점검 봇은 이 PC의 일정에, 기획 봇은 본체의 회원 파일에 적는다 */
  function officeLevel(acct, b, v) {
    const u = officeUiFor(acct);
    if (!isBot(b) || ![0, 1, 2].includes(v) || u.busy) return false;
    // 메뉴에서 고르면 어느 길로 끝나든 메뉴를 닫고 다시 그린다. 지금 칸을 다시 골라도 메뉴가 화면에 남지 않는다(Fable 검수 F1)
    const hadMenu = u.menu !== null;
    u.menu = null;
    const shut = () => { if (!hadMenu) return false; render(); return true; };
    const { guard, grant } = officeInputs(machine.read()), L = levelOf(b, { guard, grant });
    if (v === L.cur && !L.locked) return shut();
    if (L.locked || !L.cells[v]?.can) { u.bump = { b, v, at: now() }; render(); return true; }
    if (b === 'guard') {
      const prev = schedOf(acct), next = saveLevel(prev, v);
      if (!next || next === prev) return shut();
      sched.s = next;
      schedSave();
      officeLevelDone(acct, b, scheduleLevel(prev), v);
      return true;
    }
    if (b === 'grant') {
      const from = Number.isInteger(grant?.want) && grant.want >= 1 && grant.want <= 3 ? grant.want - 1 : L.cur;
      u.busy = true;
      // 본체의 답을 기다리는 동안에도 메뉴는 바로 닫힌다
      if (hadMenu) render();
      void Promise.resolve(botAct({ type: 'level', level: v + 1 }, () => !disposed && extraAccount() === acct)).then(r => {
        if (officeUi.account === acct) officeUi.busy = false;
        if (r?.stale) return;
        if (r?.ok) officeLevelDone(acct, b, from, v); else officeFail(acct, r?.note);
      });
      return true;
    }
    return shut();
  }
  function officeUndo(acct) {
    const u = officeUiFor(acct), x = u.undo;
    if (!x || now() - x.at >= SAY_MS || u.busy) return false;
    u.undo = null; u.toast = null;
    // 일지의 강도 줄은 되돌린 강도가 실제로 적힌 뒤에만 지운다. 기획 봇의 저장이 실패하면 강도도 일지도 바꾼 그대로다(카본 검수 C3)
    if (x.b === 'guard') {
      const next = saveLevel(schedOf(acct), x.from);
      if (!next) { officeFail(acct); return true; }
      sched.s = next;
      schedSave();
      officeDrop(acct, { b: x.b, k: 'lv', at: x.at });
      u.say = { b: x.b, v: x.from, at: now() };
      render();
      return true;
    }
    u.busy = true;
    render();
    void Promise.resolve(botAct({ type: 'level', level: x.from + 1 }, () => !disposed && extraAccount() === acct)).then(r => {
      if (officeUi.account === acct) officeUi.busy = false;
      if (r?.stale) return;
      if (r?.ok) { officeDrop(acct, { b: x.b, k: 'lv', at: x.at }); officeUiFor(acct).say = { b: x.b, v: x.from, at: now() }; render(); } else officeFail(acct, r?.note);
    });
    return true;
  }
  /* 사무실 뷰의 누름과 키. c: 단추 열쇠, key: 키(up, down, esc, undo, menu), size: 자리 폭이 좁은가 */
  function officeHandle(msg) {
    const state = machine.read();
    if (disposed || !memberShown(state) || !state.accountKey || !msg || typeof msg !== 'object') return false;
    const acct = state.accountKey, u = officeUiFor(acct);
    if (msg.act === 'size') {
      // 봇을 지정해 열었는데 좁은 판인지 몰라 덮개를 열지 못했으면 첫 폭 알림이 좁은 판일 때 연다(Fable 검수 F5)
      const narrow = msg.narrow === true, pick = u.pick;
      u.pick = false;
      if (u.narrow === narrow) return false;
      u.narrow = narrow;
      if (!narrow) u.open = false; else if (pick) u.open = true;
      render();
      return true;
    }
    if (msg.act === 'key') {
      if (msg.key === 'esc') { if (u.menu) u.menu = null; else if (u.open) u.open = false; else return false; render(); return true; }
      if (msg.key === 'undo') return officeUndo(acct);
      if (msg.key === 'menu') { if (!isBot(msg.id)) return false; u.sel = msg.id; u.menu = msg.id; render(); return true; }
      if (msg.key === 'up' || msg.key === 'down') {
        const cur = officeShown && officeShown.account === acct ? officeShown.sel : BOT_ORDER[0], i = Math.max(0, BOT_ORDER.indexOf(cur));
        const next = BOT_ORDER[Math.max(0, Math.min(BOT_ORDER.length - 1, i + (msg.key === 'down' ? 1 : -1)))];
        if (next === cur) return false;
        u.sel = next; u.menu = null;
        render();
        return true;
      }
      return false;
    }
    if (msg.act !== 'c' || typeof msg.id !== 'string') return false;
    const [kind, a = '', b = ''] = msg.id.split(':');
    if (kind === 'bot') { if (!isBot(a)) return false; u.sel = a; u.menu = null; if (u.narrow) u.open = true; render(); return true; }
    if (kind === 'back') { if (!u.open) return false; u.open = false; render(); return true; }
    if (kind === 'release') { if (!officeDev.data) return false; u.release = !u.release; render(); return true; }
    if (kind === 'undo') return officeUndo(acct);
    if (kind === 'view') {
      if ((a !== 'room' && a !== 'brief') || u.view === a) return false;
      u.view = a; u.menu = null;
      writeStorage(storage, VIEW_KEY + acct, a);
      render();
      return true;
    }
    // 3D 사무실의 쟁반: 봇이 올린 일이 있는 오늘 목록으로 간다
    if (kind === 'today') { u.menu = null; return roomGo('oneclick') !== false; }
    if (kind === 'lv') return officeLevel(acct, a, Number(b));
    if (kind === 'lvgo') {
      const hadMenu = u.menu !== null;
      u.menu = null;
      // 꺼진 매일 점검은 설정의 그 줄을, 켜지 않은 지원사업 찾기는 내 가게의 그 구역을 펼쳐 연다
      if (a === 'settings') { openAside('settings', { row: 'today' }); render(); return true; }
      if (a === 'setup' && placeGo('setup')) { shopBot = freshShopBot(acct, true); render(); return true; }
      // 가지 못했어도 메뉴에서 눌렀으면 메뉴는 닫는다
      if (!hadMenu) return false;
      render();
      return true;
    }
    if (kind === 'torow') {
      const id = msg.id.slice(6);
      if (!id) return false;
      // 오른쪽 클릭 메뉴의 「오늘 목록에서 보기」로 왔으면 메뉴를 닫고 간다. 사무실로 돌아왔을 때 메뉴가 열린 채 남지 않는다
      u.menu = null;
      listCtl.select(id);
      if (roomGo('oneclick')) return true;
      render();
      return false;
    }
    return false;
  }

  /* 찾기에서 고른 봇: 사무실을 열고 그 봇을 고른다. 좁은 판이면 자세히 덮개도 연다 */
  function officeOpenBot(b) {
    const state = machine.read();
    if (disposed || !isBot(b) || !memberShown(state) || !state.accountKey) return false;
    const u = officeUiFor(state.accountKey);
    // 사무실이 이미 서 있으면 폭을 안다. 다른 자리에서 열면 사무실이 서며 오는 폭 알림이 좁은 판일 때 덮개를 연다(Fable 검수 F5)
    const shown = prog === 'more' && !aside && !todo.open;
    u.sel = b; u.menu = null;
    if (u.narrow) u.open = true; else if (!shown) u.pick = true;
    if (!placeGo('more')) { u.pick = false; return false; }
    render();
    return true;
  }

  function runOneclickSweep(kind, { steps: stepsGiven = null, auto = false } = {}) {
    const state = machine.read();
    if (disposed || clientMode() !== 'app' || space !== 'solio' || !memberShown(state) || !state.accountKey) return false;
    const k = kind === 'office' || kind === 'checkup' ? kind : prog === 'office-oneclick' ? 'office' : 'checkup';
    // 도는 중에 다시 누르거나 다른 콕핏이 도는 중이면 받지 않는다(단추도 흐려져 있다)
    if (Object.values(sweeps).some(s => s.phase === 'running' && s.account === state.accountKey)) return false;
    const account = state.accountKey;
    const was = sweeps[k];
    if (k === 'checkup') {
      // 누른 순간 화면이 약속한 일(백업 여부, 비우기 여부)을 회차에 담는다. 02는 새 판이 이 약속을 넘으면 부탁하지 않는다(Fable 설계 검토 P1-3)
      const backupOn = programsFor(state, readScenes(state)).some(p => p.key === 'backup');
      const actions = buildOneclickCockpit({ backupOn, backupRaw: reads.backup.account === account ? reads.backup.result : null, now: now() }).actions;
      // 저절로 도는 회차는 읽기만 약속한다(메뉴 정리 2단계 2절)
      const promised = auto ? { backupOn, allowBackup: false, allowFree: false, auto: true } : { backupOn, allowBackup: !!actions?.backup, allowFree: !!actions?.free };
      const steps = Array.isArray(stepsGiven) && stepsGiven.length ? [...stepsGiven] : [...SWEEP_STEPS];
      sweeps.checkup = { phase: 'running', step: 0, stepKey: steps[0], steps, results: {}, lastRunAt: was.account === account ? was.lastRunAt : null, account, promised };
    } else {
      const steps = officeCockpitOf(state)?.steps || [];
      if (!steps.length) return false;
      sweeps.office = { phase: 'running', step: 0, stepKey: steps[0], steps: [...steps], results: {}, lastRunAt: was.account === account ? was.lastRunAt : null, account };
    }
    const my = ++sweepSeqs[k];
    render();
    void sweepRun(k, my, account);
    return true;
  }
  /* 회차가 도중에 끝나면(같은 계정에서 회원 판정만 잠깐 꺼진 때 따위) 아직 이 회차가 「점검하는 중」을 쥐고 있으면 스스로 닫는다.
     다른 회차가 넘겨받았으면(my !== sweepSeqs[kind]) 그 회차의 일이라 건드리지 않는다(Fable 설계 검토 P1-1) */
  async function sweepRun(kind, my, account) {
    try { await sweepLoop(kind, my, account); } finally {
      if (!disposed && my === sweepSeqs[kind] && sweeps[kind].phase === 'running') { sweeps[kind] = freshSweep(); render(); }
      todayNext(kind, my, account);
      extraNext(kind, my, account);
    }
  }
  async function sweepLoop(kind, my, account) {
    const alive = () => sweepAlive(my, account, kind);
    // 숨은 창에서 도는 회차는 단계 사이에 쉬지 않는다(메뉴 정리 2단계 2절)
    const gapNow = () => (prefersReducedMotion() || isHidden() ? 0 : SWEEP_TIMING.gap);
    const sw = () => sweeps[kind];
    const steps = [...(sw().steps || [])];
    for (let i = 0; i < steps.length; i++) {
      if (!alive()) return;
      const key = steps[i];
      sw().step = i; sw().stepKey = key;
      render();
      const started = now();
      const ctx = { miss: false, why: '' };
      sweepCtx = ctx;
      let result;
      try { result = await (kind === 'office' ? officeSweepStep(key, account, my) : sweepStep(key, account, my)); } catch { result = 'warn'; } finally { if (sweepCtx === ctx) sweepCtx = null; }
      if (!alive()) return;
      // 이번에 읽지 못한 것이 있는 단계는 끝냄으로 두지 않는다. 오른쪽 점검표와 오늘 한 줄이 같은 말을 하게 한다(카본 화면 검수 B2)
      if (result === 'done' && ctx.miss) result = 'warn';
      if (result !== 'skip' && ctx.miss) { sw().misses = [...new Set([...(sw().misses || []), key])]; sw().missWhy = { ...(sw().missWhy || {}), [key]: ctx.why || 'none' }; }
      const left = gapNow() - (now() - started);
      if (left > 0) await sweepPause(left);
      if (!alive()) return;
      sw().results = { ...sw().results, [key]: result };
      sw().marks = { ...(sw().marks || {}), [key]: kind === 'office' ? officeSweepMark(key) : sweepMark(key) };
      render();
    }
    if (!alive()) return;
    Object.assign(sw(), { phase: 'done', step: -1, stepKey: null, lastRunAt: now() });
    render();
  }
  /* ── 사무실 원클릭 「한 번에 최신화」(2026-12-07 설계 2.2절, 0절 P1-10) ──
     01 일감과 고객 문의를 다시 읽고, 02 SNS 상태는 이 PC의 진단 도구로 새로 재고(볼 계정만), 03 내 사이트 생존을 확인하고,
     04 사업계획서와 조사관 판을 다시 읽고, 05 시스템 건강을 다시 잰다(볼 계정만). SNS와 시스템 건강이 끝 시간 안에 끝나지 않으면
     그 칸을 「최신화 중」으로 남기고, 실제로 끝나면 판을 다시 읽어 경고를 걷는다 */
  function officeRefreshSettle() {
    const running = extra.inspect.snap?.running;
    if (officeRefresh.sns && Array.isArray(running) && !running.includes('office:sns')) { officeRefresh.sns = null; void syncRead('health', { again: true }); render(); }
  }
  /* 끝 시간이 지나도 버리지 않고 끝을 기다리는 일. 끝나면 done을 부른다.
     always는 회차가 버려졌어도(계정 바뀜 · 로그아웃) 꼭 해야 하는 뒷정리다(시스템 건강의 「재는 중」 풀기 따위) */
  function keepWaiting(target, promise, account, done, always = null) {
    const token = {};
    officeRefresh[target] = token;
    void Promise.resolve(promise).catch(() => null).then(value => {
      try { always?.(value); } catch { /* 뒷정리 실패는 화면을 막지 않는다 */ }
      if (disposed || officeRefresh[target] !== token) { if (!disposed) render(); return; }
      officeRefresh[target] = null;
      if (machine.read().accountKey !== account) { render(); return; }
      done(value);
      render();
    });
  }
  async function officeSweepStep(key, account, my) {
    const alive = () => sweepAlive(my, account, 'office');
    const state = machine.read();
    if (key === 'todo') {
      if (!readApi.office && !subs && !readApi.backup) return 'skip';
      // 사업계획서는 04 줄이 다시 읽어 판정한다. 여기서는 곁 읽기라 답이 늦어도 이 줄을 읽지 못한 것으로 세지 않는다(카본 화면 검수 B2)
      const [o] = await Promise.all([
        readApi.office ? sweepWait(() => syncRead('office', { again: true, force: true }), SWEEP_TIMING.todo) : Promise.resolve(null),
        readApi.bizplan ? sweepWait(() => syncRead('bizplan', { again: true }), SWEEP_TIMING.todo, { quiet: true }) : Promise.resolve(null),
      ]);
      if (!alive()) return 'skip';
      const d = readApi.office && reads.office.account === account ? await sweepWait(() => deskRead({ again: true }), SWEEP_TIMING.todo) : null;
      if (!alive()) return 'skip';
      // 다시 읽기가 답 없이 끝났으면(syncRead가 null) 앞에 받은 판이 남아 있어도 이번에 확인한 것이 아니다
      if (o && (o.timeout || o.error || !o.value)) { sweepMiss('none'); return 'warn'; }
      // 부서 판(답장 초안 따위)을 다시 읽지 못했으면 이번에 확인한 것이 아니다(4회차 GPT GA2)
      if (d && (d.timeout || d.error)) return 'warn';
      const res = reads.office.account === account ? reads.office.result : null;
      // 사무실이 오류로 답했으면 읽지 못한 것이다(4회차 GPT GA1)
      if (res && res.ok === false && res.code !== 'NOT_ALLOWED') { sweepMiss('error'); return 'warn'; }
      // 답장 초안 판이 오류로 답했거나 오지 않았으면 이 줄이 읽지 못한 것이다. 사업 조사 줄은 답장 판을 보지 않는다(GPT 화면 검수 GB1)
      if (d) {
        const got = desk.account === account && Array.isArray(desk.lastGot) ? desk.lastGot : [];
        const unread = deskWants(res).filter(w => w.feature === REPLY_FEATURE).some(w => {
          const g = got.find(x => x.feature === w.feature && x.deptId === w.deptId);
          return !g || !g.snap || typeof g.snap !== 'object' || g.snap.ok === false;
        });
        if (unread) { sweepMiss('error'); return 'warn'; }
      }
      return 'done';
    }
    if (key === 'sns') {
      if (!readApi.health) return 'skip';
      // 이 PC의 진단 도구로 새로 잰다(본체가 볼 계정과 운영 사본을 다시 확인한다). 도구를 부를 수 없는 PC는 판만 다시 읽는다
      const api = inspectApi && typeof inspectApi.refreshOffice === 'function' ? inspectApi : null;
      officeRefreshFail.sns = null;
      if (api) {
        const job = Promise.resolve().then(() => api.refreshOffice({ target: 'sns' })).catch(() => null);
        const o = await sweepWait(() => job, SWEEP_TIMING.sns);
        if (!alive()) return 'skip';
        if (o.timeout) {
          // 기다린 최신화가 실패로 끝나면(답 없음, ok:false) 판을 다시 읽어도 경고를 걷지 않는다(GPT 검수 GA3).
          // 표는 always에서 남긴다. inspect 변경 알림이 먼저 기다림을 풀어 done이 불리지 않아도 실패가 남는다
          const failedOf = v => !v || (v.ok === false && v.code !== 'NOT_ALLOWED');
          keepWaiting('sns', job, account, () => { void syncRead('health', { again: true }); }, v => { if (failedOf(v)) officeRefreshFail.sns = account; });
          return 'warn';
        }
        await sweepWait(() => syncRead('health', { again: true }), SWEEP_TIMING.todo);
        if (!alive()) return 'skip';
        const v = o.value;
        if (!v || (v.ok === false && v.code !== 'NOT_ALLOWED')) { sweepMiss(v ? 'error' : 'none'); return 'warn'; }
      } else {
        // 판만 다시 읽는 PC도 답을 본다. 답이 없거나 오류로 답했으면 이번에 읽지 못한 것이다(카본 화면 검수 B2)
        const ro = await sweepWait(() => syncRead('health', { again: true, force: true }), SWEEP_TIMING.todo);
        if (!alive()) return 'skip';
        if (ro.timeout || ro.error) return 'warn';
        if (!ro.value || (ro.value.ok === false && ro.value.code !== 'NOT_ALLOWED')) { sweepMiss(ro.value ? 'error' : 'none'); return 'warn'; }
      }
      const h = readScene('health', machine.read());
      return !h.visible || h.problem || h.stale ? 'warn' : 'done';
    }
    if (key === 'site') {
      // 생존 점검(po)과 방문자 분석(vo)을 따로 받아 둘 다 본다(GPT 검수 GA5)
      const probeOn = !!siteProbeApi && typeof siteProbeApi.run === 'function';
      const visitsOn = !!readApi.visits && programsFor(state, readScenes(state)).some(p => p.key === 'visits');
      if (!probeOn && !visitsOn) return 'skip';
      const [po, vo] = await Promise.all([
        probeOn ? sweepWait(() => siteProbeApi.run(), SWEEP_TIMING.site) : Promise.resolve(null),
        visitsOn ? sweepWait(() => syncRead('visits', { again: true }), SWEEP_TIMING.site) : Promise.resolve(null),
      ]);
      if (!alive()) return 'skip';
      // 판 다시 읽기에도 끝 시간을 건다(GPT 검수 GA11)
      await sweepWait(() => extraRead('site'), SWEEP_TIMING.site);
      if (!alive()) return 'skip';
      const bad = o => !!o && (o.timeout || o.error || o.value?.ok === false);
      if (probeOn && bad(po)) { sweepMiss('error'); return 'warn'; }
      if (visitsOn && (bad(vo) || (reads.visits.account === account && reads.visits.result?.ok === false))) { sweepMiss('error'); return 'warn'; }
      return 'done';
    }
    if (key === 'biz') {
      // 사람이 누른 점검은 솔리오가 정본으로 모으는 일을 이번 몫에 한 번 더 열어 둔다(본체가 몫마다 한 번만 받는다, 메뉴 정리 2단계 3-5절).
      // 저절로 도는 회차는 부르지 않는다. 답을 기다리지 않고, 답이 없어도 이 줄을 읽지 못한 것으로 세지 않는다
      if (sweeps.office.auto !== true && typeof readApi.office?.collectAct === 'function') void sweepWait(() => readApi.office.collectAct('nudge', { accountKey: account }), SWEEP_TIMING.biz, { quiet: true });
      // 처음 설정 줄을 고를 정본과 수집기 판도 다시 읽는다(메뉴 정리 2단계 4-2절). 답이 없어도 이 줄을 읽지 못한 것으로 세지 않는다
      const side = Promise.all(['canon', 'collect', 'money', 'bots'].map(k => sweepWait(() => extraRead(k), SWEEP_TIMING.biz, { quiet: true })));
      const [bo, doRes] = await Promise.all([
        readApi.bizplan ? sweepWait(() => syncRead('bizplan', { again: true, force: true }), SWEEP_TIMING.biz) : Promise.resolve(null),
        readApi.office ? sweepWait(() => deskRead({ again: true }), SWEEP_TIMING.biz) : Promise.resolve(null),
      ]);
      await side;
      if (!alive()) return 'skip';
      // 사업계획서와 부서 조사관 판을 모두 본다(GPT 검수 GA5). 답 없이 끝난 다시 읽기도 확인하지 못한 것이다(아스트라 설계 검토)
      if (bo && (bo.timeout || bo.error || !bo.value)) { sweepMiss('none'); return 'warn'; }
      if (readApi.bizplan && reads.bizplan.account === account && reads.bizplan.result?.ok === false && reads.bizplan.result?.code !== 'NOT_ALLOWED') { sweepMiss('error'); return 'warn'; }
      if (readApi.office && typeof readApi.office.featureSnapshot === 'function') {
        if (!doRes || doRes.timeout || doRes.error) { sweepMiss('none'); return 'warn'; }
        // 조사관(경쟁사, 공모전, 오픈소스) 가운데 판이 깨졌거나 읽지 못한 곳이 있으면 확인 필요다. 읽기에 실패한 판은 deskRead가 앞 판으로 남기므로 이번 답을 직접 본다
        const res = reads.office.account === account ? reads.office.result : null;
        const wants = deskWants(res).filter(w => w.feature !== REPLY_FEATURE);
        const got = desk.account === account && Array.isArray(desk.lastGot) ? desk.lastGot : [];
        // 깨진 판을 만나도 뒤의 판까지 다 본다. 뒤에서 읽지 못한 판이 다시 보기 장부에 남아야 한다(GPT 화면 검수 GB2)
        let broken = false;
        for (const w of wants) {
          const g = got.find(x => x.feature === w.feature && x.deptId === w.deptId);
          if (!g || !g.snap || typeof g.snap !== 'object' || g.snap.ok === false) { sweepMiss('error'); return 'warn'; }
          if (g.snap.broken) broken = true;
        }
        if (broken) return 'warn';
      }
      return 'done';
    }
    if (key === 'rsi') {
      const api = readApi.rsi;
      if (!api) return 'skip';
      // 시스템 건강 방에서 이미 재는 중이면 그 끝을 기다리지 않고 판만 다시 읽는다(한 번에 한 동작)
      if (typeof api.refresh === 'function' && !rsi.busy) {
        // 요청마다 고유 표(rsiToken)를 건다. 뒤늦게 끝난 옛 요청이 새 요청의 「재는 중」을 풀지 못한다(GPT 검수 GA2)
        const rsiToken = {};
        rsi.busy = 'rsi-refresh'; rsi.target = ''; rsi.notice = null; rsi.token = rsiToken;
        render();
        const job = Promise.resolve().then(() => api.refresh()).catch(() => ({ ok: false }));
        // 「재는 중」은 이 회차가 버려져도 본체의 답이 오면 꼭 푼다. 판은 그 계정이 그대로일 때만 넣는다
        const unbusy = () => { if (rsi.busy === 'rsi-refresh' && rsi.token === rsiToken) { rsi.busy = ''; rsi.target = ''; rsi.token = null; } };
        const finish = result => {
          unbusy();
          if (machine.read().accountKey !== account) return;
          const fresh = result?.snapshot;
          if (reads.rsi.account === account && fresh && typeof fresh === 'object' && fresh.ok === true && fresh.available === true) reads.rsi.result = fresh;
          void syncRead('rsi', { again: true });
        };
        officeRefreshFail.rsi = null;
        const o = await sweepWait(() => job, SWEEP_TIMING.rsi);
        if (o.timeout) {
          if (alive()) { keepWaiting('rsi', job, account, finish, v => { unbusy(); if (!v || v.ok === false) officeRefreshFail.rsi = account; }); return 'warn'; }
          void job.then(result => { finish(result); if (!disposed) render(); }, () => {});
          return 'skip';
        }
        finish(o.value);
        if (!alive()) return 'skip';
        await sweepWait(() => syncRead('rsi', { again: true }), SWEEP_TIMING.todo);
        if (!alive()) return 'skip';
        if (!o.value || o.value.ok === false) { sweepMiss(o.value ? 'error' : 'none'); return 'warn'; }
      } else {
        // 판만 다시 읽을 때도 답을 본다. 답이 없거나 오류로 답했으면 이번에 읽지 못한 것이다(카본 화면 검수 B2)
        const ro = await sweepWait(() => syncRead('rsi', { again: true, force: true }), SWEEP_TIMING.todo);
        if (!alive()) return 'skip';
        if (ro.timeout || ro.error) return 'warn';
        if (!ro.value || ro.value.ok === false) { sweepMiss(ro.value ? 'error' : 'none'); return 'warn'; }
      }
      const h = readScene('rsi', machine.read());
      return !h.visible || h.problem ? 'warn' : 'done';
    }
    return 'skip';
  }
  /* 사무실 단계가 끝난 때와 그때의 판. 점검 뒤에 그 칸의 판이 새로 왔는지 견준다 */
  function officeSweepMark(key) {
    const ref = key === 'sns' ? reads.health.result : key === 'rsi' ? reads.rsi.result : key === 'site' ? extra.site.snap : key === 'todo' ? reads.office.result : key === 'biz' ? reads.bizplan.result : null;
    const stamp = key === 'sns' ? healthStamp(reads.health.result) : key === 'rsi' ? rsiStamp(reads.rsi.result) : null;
    return { at: now(), ref, stamp };
  }
  /* 판이 실제로 새로 쓰인 시각. 실패한 뒤 같은 옛 요약을 다시 읽어 객체만 바뀐 판은 같은 시각이라 새 판으로 치지 않는다(GPT 검수 GA3) */
  function healthStamp(res) {
    const s = res?.summary;
    const at = s?.만든때 || s?.만든시각 || res?.checkedAt || null;
    if (!at) return null;
    // 게시 숫자를 읽은 때(숫자)도 함께 견준다. 요약은 그대로여도 숫자만 새로 읽은 판이 있다
    let nums = '';
    try { nums = s?.숫자 && typeof s.숫자 === 'object' ? JSON.stringify(s.숫자) : ''; } catch { nums = ''; }
    return `${at}|${nums}`;
  }
  function rsiStamp(res) {
    const s = res?.summary;
    return s?.generatedAt || s?.checkedAt || res?.checkedAt || s?.latest?.at || null;
  }
  /* 이번 stamp가 표시(mark)의 것과 달라야 새 판이다. 표시에 stamp가 없었으면 새 stamp가 있기만 하면 된다 */
  const stampMoved = (was, next) => next !== null && next !== undefined && next !== was;
  /* 사무실 최신화가 남긴 경고 가운데, 그 뒤 새로 온 판이 정상인 칸의 경고는 걷는다. 아직 최신화 중인 칸은 걷지 않는다 */
  function officeHealed(key, mark, account) {
    const state = machine.read();
    if (key === 'sns') {
      if (officeRefresh.sns || officeRefreshFail.sns === account || reads.health.account !== account || reads.health.result === mark.ref) return false;
      if (!stampMoved(mark.stamp, healthStamp(reads.health.result))) return false;
      const h = readScene('health', state); return h.visible && !h.problem && !h.stale;
    }
    if (key === 'rsi') {
      if (officeRefresh.rsi || officeRefreshFail.rsi === account || reads.rsi.account !== account || reads.rsi.result === mark.ref) return false;
      if (!stampMoved(mark.stamp, rsiStamp(reads.rsi.result))) return false;
      const h = readScene('rsi', state); return h.visible && !h.problem;
    }
    if (key === 'site') { const s = extraOf('site', state); return !!s && s !== mark.ref && Number.isFinite(s.checkedAt) && s.checkedAt > mark.at; }
    if (key === 'todo') { const r = reads.office.account === account ? reads.office.result : null; return !!r && r !== mark.ref && r.ok !== false; }
    if (key === 'biz') { const r = reads.bizplan.account === account ? reads.bizplan.result : null; return !!r && r !== mark.ref && r.ok !== false; }
    return false;
  }
  /* 단계가 끝난 때와 그때의 판. 점검 뒤에 그 칸의 자료가 새로 왔는지 견준다 */
  function sweepMark(key) {
    // ver: 업데이트를 본체가 실제로 확인한 횟수. pcProfile: 그때의 PC 사양 판. why: 01이 경고로 끝난 까닭(sweep.warnWhy.pc)
    return { at: now(), ref: key === 'pc' ? pcAuditState.snap : key === 'update' ? rooms.updateSnapshot?.() || null : null,
      ...(key === 'update' ? { ver: rooms.updateVerified?.() ?? 0 } : {}), ...(key === 'pc' ? { pcProfile: rooms.pcSnapshot?.() || null, why: sweeps.checkup.warnWhy?.pc || null, inspect: extra.inspect.snap } : {}),
      ...(key === 'runtime' ? { inspect: extra.inspect.snap } : {}) };
  }
  /* 점검이 남긴 경고 가운데, 그 뒤에 새로 온 자료로 정상이 된 칸의 경고는 걷는다(GPT 3차 검수 GB8).
     예: 원클릭의 업데이트 확인이 실패한 뒤 설정에서 다시 확인해 최신을 받았으면 04는 최신이다.
     새 자료가 오지 않았으면(끝 시간을 넘긴 요청 뒤 같은 옛 판, 실패한 확인 뒤 남은 옛 구독 판) 경고를 그대로 둔다 */
  function sweepHealed(key, mark, account) {
    if (key === 'pc') {
      // 실패했던 쪽이 새로 정상이 되어야 걷는다. 사양 읽기 실패는 새 사양으로, 진단 실패는 새 진단으로 본다(Fable 설계 검토 P2-3)
      const why = mark.why || { audit: true, profile: false };
      if (why.profile) {
        const prof = rooms.pcSnapshot?.() || null;
        if (!prof || prof === mark.pcProfile || prof.ok === false) return false;
      }
      if (why.audit) {
        const snap = pcAuditState.account === account ? pcAuditState.snap : null;
        if (!snap || snap === mark.ref || snap.ok === false) return false;
        const a = cockpitAudit(snap);
        if (!a || !a.complete || a.bad || a.caution || a.blind) return false;
      }
      // 비밀키 위생은 그 뒤 새로 잰 판이 위험 없이(양호 또는 점검할 폴더 없음) 왔을 때만 걷는다
      if (why.hygiene) {
        const snap = extra.inspect.account === account ? extra.inspect.snap : null;
        if (!snap || snap === mark.inspect || !(snap.checkedAt?.pcHygiene > mark.at)) return false;
        if (!['ok', 'none'].includes(cockpitHygiene(snap).status)) return false;
      }
      return !!(why.audit || why.profile || why.hygiene);
    }
    if (key === 'runtime') {
      const snap = extra.inspect.account === account ? extra.inspect.snap : null;
      if (!snap || snap === mark.inspect || !(snap.checkedAt?.aiRuntime > mark.at)) return false;
      return cockpitRuntime({ inspect: snap, workflowMap: wfMap.raw?.() || null, workflowBoard: reads.workflows.account === account ? reads.workflows.result : null }).tone !== 'warn';
    }
    // 설정 방을 열 때 읽은 본체의 옛 판(상태 조회)으로는 걷지 않는다. 점검 뒤에 본체가 실제로 확인을 마친 최신이어야 한다(Fable 설계 검토 P2-1)
    if (key === 'update') { const u = rooms.updateSnapshot?.() || null; return !!u && u.state === 'current' && (rooms.updateVerified?.() ?? 0) > (mark.ver ?? 0); }
    if (key === 'ai') {
      const at = sol.account === account ? sol.snapshot?.check?.at : null;
      return typeof at === 'number' && at > mark.at && now() - at <= SIX_HOURS && !sol.rereadFailed && !sol.error && sol.snapshot?.ok !== false;
    }
    if (key === 'backup') {
      const raw = reads.backup.account === account ? reads.backup.result : null;
      const last = Date.parse(raw?.status?.lastBackupAt || ''), oc = raw?.oneclick;
      const answered = oc && oc.result === 'done' && oc.free?.result !== 'failed' ? Date.parse(oc.answeredAt || '') : NaN;
      return raw?.status?.state === 'safe' && ((Number.isFinite(last) && last > mark.at) || (Number.isFinite(answered) && answered > mark.at));
    }
    return false;
  }
  function sweepShown(account, kind = 'checkup') {
    const sweep = sweeps[kind];
    if (sweep.account !== account) return null;
    const marks = sweep.marks || {};
    const healed = kind === 'office' ? officeHealed : sweepHealed;
    let results = sweep.results;
    for (const key of Object.keys(results || {})) {
      if (results[key] !== 'warn' || !marks[key] || !healed(key, marks[key], account)) continue;
      results = { ...results, [key]: 'done' };
    }
    return results === sweep.results ? sweep : { ...sweep, results };
  }
  function sweepStop() {
    resetOps(null);
    resetAgenda(null);
    for (const k of Object.keys(sweeps)) { sweepSeqs[k] += 1; sweeps[k] = freshSweep(); }
    // 앞 계정의 오늘 회차와 열린 시트를 버린다. 늦게 끝난 회차는 회차 번호가 달라 다음 단계를 잇지 못한다
    todayRun = null; todayNote = ''; extraRun = null;
    officeRefresh.sns = null; officeRefresh.rsi = null;
    officeRefreshFail.sns = null; officeRefreshFail.rsi = null;
    // 앞 계정의 「재는 중」이 새 계정에 남지 않게 한다. 뒤늦게 끝난 옛 요청은 표(token)가 달라 새 요청을 풀지 못한다
    rsi.busy = ''; rsi.target = ''; rsi.token = null;
  }
  /* 본체가 보낸 「찾기」(전역 단축키, 트레이의 command-menu): 솔리오 회원 화면이면 팔레트를 연다 */
  function openPaletteFromMain() {
    const state = machine.read();
    if (disposed || clientMode() !== 'app' || space !== 'solio' || !memberShown(state)) return false;
    return view?.openPalette?.() === true;
  }

  /* 사무실 원클릭의 장면(설계 2.2절). 일감은 todoLive의 줄, SNS 상태 · 시스템 건강은 그 방을 볼 계정만, 방문자 분석은 볼 계정만 03에 합친다 */
  function officeCockpitOf(state, given = null) {
    if (!memberShown(state) || !state.accountKey) return null;
    const scenes = given?.scenes || readScenes(state), programs = given?.programs || programsFor(state, scenes);
    const has = k => programs.some(p => p.key === k);
    const live = todoLive(state, scenes);
    const mine = key => (readApi[key] && reads[key].account === state.accountKey ? reads[key].result : null);
    const deskList = desk.account === state.accountKey ? desk.list : [];
    const replies = deskList.filter(d => d.feature === REPLY_FEATURE).map(d => d.snap);
    const research = deskList.filter(d => d.feature !== REPLY_FEATURE);
    // 바로 가기는 실제 부서만 연다. 솔리오 자리는 부서가 아니다(메뉴 정리 2단계 3-8절)
    const firstDept = f => (deskList.find(d => d.feature === f && d.deptId !== SOLIO_SEAT)?.deptId) || null;
    // 보내기 전 초안이 있는 첫 부서. 일감 없이 초안만 남으면 오늘의 일감 줄이 그 부서의 답장 화면을 연다(아스트라 설계 검토)
    const replyDept = deskList.find(d => { try { return d.feature === REPLY_FEATURE && !!d.snap && d.snap.ok !== false && replyPending(d.snap) > 0; } catch { return false; } })?.deptId || null;
    return buildOfficeCockpit({
      todo: live ? { queue: live.queue, load: live.load } : null, autoReply: replies, replyDept,
      healthOn: has('health'), health: scenes.health, siteProbe: extraOf('site', state), visitsOn: has('visits'), visits: scenes.visits,
      bizplan: mine('bizplan'), research, rsiOn: has('rsi'), rsi: scenes.rsi, rsiRaw: mine('rsi'),
      refreshing: { sns: !!officeRefresh.sns, rsi: !!officeRefresh.rsi },
      features: { competitors: firstDept(COMPETITORS_FEATURE), contests: firstDept(CONTESTS_FEATURE), oss: firstDept('oss') },
      sweep: sweepShown(state.accountKey, 'office'), firstrunDue: given?.due ?? firstrunDue(state), now: now(),
      otherRunning: given ? given.otherRunning ?? null : null,
      // 처음 설정(메뉴 정리 2단계 4-2절): 정본이 비었는가, 수집기 판의 꺼짐과 나라 없음. 수집은 그 다리가 있는 판에서만 붙는다
      canonEmpty: canonEmptyOf(state), collect: typeof readApi.office?.collectAct === 'function' ? collectSetup(extraOf('collect', state)) : null,
    });
  }
  /* 사업계획서 정본이 비었는가. 정본에 채운 칸이 하나도 없고 읽어 둔 사업계획서도 없을 때만 참이다. 판을 읽지 못했으면 거짓이다 */
  function canonEmptyOf(state) {
    const c = extraOf('canon', state);
    return !!c && c.ok !== false && !!c.readiness && c.readiness.percent === 0 && c.bizplanAvailable !== true;
  }
  /* 오늘의 「초안 복사」가 복사할 첫 일감 카드. 한 번에 처리 카드의 「복사」와 같은 글이다 */
  function todayCopyItem(state) {
    let live = null;
    try { live = todoLive(state, readScenes(state)); } catch { live = null; }
    for (const item of live?.queue || []) {
      const a = Array.isArray(item?.acts) ? item.acts.find(x => x && x.kind === 'copy' && typeof x.run?.copy === 'string' && x.run.copy) : null;
      if (a) return { key: item.key, text: a.run.copy };
    }
    return null;
  }
  /* 오늘 화면의 그 자리 단추(메뉴 정리 2단계 4-1절). 다리가 있고 그 줄이 그 상태일 때만 세운다. 눌러 둔 결과 한 줄은 단추가 사라져도 남는다 */
  function todayFixesOf(state, checkup, office) {
    const acct = state.accountKey;
    const st = todayFix.account === acct ? todayFix.rows : {};
    const rows = [...(Array.isArray(checkup?.rows) ? checkup.rows : []), ...(Array.isArray(office?.rows) ? office.rows : [])];
    const row = key => rows.find(r => r && r.key === key) || null;
    const out = {};
    const put = (key, id, label, more = {}) => { out[key] = { id, label, rowOpen: row(key)?.open || null, ...more }; };
    // 일감과 문의: 첫 일감 카드에 보낼 초안이 있으면 「초안 복사」
    if (row('todo')?.tone === 'warn' && typeof view.copyText === 'function' && todayCopyItem(state)) put('todo', 'copy', '초안 복사');
    // AI 구독과 비용: 사용량을 6시간 넘게 다시 읽지 못했으면 「다시 읽기」
    const at = sol.account === acct ? sol.snapshot?.check?.at : null;
    if (row('ai')?.tone === 'warn' && subs && typeof subs.check === 'function' && (sol.rereadFailed || typeof at !== 'number' || now() - at > SIX_HOURS)) put('ai', 'reread', '다시 읽기');
    // 내 사이트: 응답 없는 주소가 있으면 「다시 확인」
    if (row('site')?.tone === 'warn' && row('site').fixable === 'recheck' && typeof siteProbeApi?.run === 'function') put('site', 'recheck', '다시 확인');
    // 사업계획서와 조사: 자료 모으기가 꺼져 있으면 「켜기」. 누르면 보내는 내용을 그 자리에서 펼치고, 확인해야 켠다.
    // 이 단추는 처음 할 일 줄의 것이라 biz 줄의 판정과 상관없이 준다. 경고인 biz 줄은 목록이 이 단추를 집어 들지 않는다(Fable 화면 검수 F4)
    const biz = row('biz');
    if (biz && biz.setup?.fixable === 'collect-on' && typeof readApi.office?.collectAct === 'function') {
      const c = collectSetup(extraOf('collect', state));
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
    const state = machine.read();
    if (disposed || clientMode() !== 'app' || space !== 'solio' || !memberShown(state) || !state.accountKey || prog !== 'oneclick' || todo.open || aside) return false;
    const key = typeof p?.key === 'string' ? p.key : '', id = typeof p?.id === 'string' ? p.id : '';
    const step = p?.step === 'confirm' || p?.step === 'cancel' ? p.step : '';
    const acct = state.accountKey;
    if (todayFix.account !== acct) todayFix = { account: acct, rows: {} };
    // 화면에 세운 단추와 같은 것만 받는다. 하는 중인 단추를 다시 누르면 받지 않는다
    const offered = todayFixShown.account === acct ? todayFixShown.fixes[key] : null;
    if (!offered || offered.id !== id || !offered.label || todayFix.rows[key]?.busy) return false;
    const still = () => !disposed && machine.read().accountKey === acct && todayFix.account === acct;
    const set = v => { if (!still()) return; todayFix.rows[key] = v; render(); };
    const end = (ok, note, failNote, failOpen = null, failLabel = '') => {
      set(ok ? { id, note } : { id, note: failNote, fail: true, failOpen: failOpen || null, failLabel: failOpen ? failLabel : '' });
      // 알림으로 말한 결과는 거둔다. 두면 같은 줄이 다시 설 때 지난 결과가 붙는다
      if (ok && still() && typeof tell === 'function' && tell(note) === true) delete todayFix.rows[key];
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
      void Promise.resolve().then(() => reread()).catch(() => null).then(() => {
        const at = sol.account === acct ? sol.snapshot?.check?.at : null;
        const ok = !sol.rereadFailed && !sol.error && typeof at === 'number' && now() - at <= SIX_HOURS;
        end(ok, '다시 읽었습니다.', '사용량을 다시 읽지 못했습니다.', offered.rowOpen, offered.rowOpen ? openLabel(offered.rowOpen) : '');
      });
      return true;
    }
    if (key === 'site' && id === 'recheck') {
      set({ id, busy: true });
      void Promise.resolve().then(() => siteProbeApi.run()).catch(() => null).then(async r => {
        await extraRead('site');
        end(!!r && r.ok !== false, '다시 확인했습니다.', '사이트를 다시 확인하지 못했습니다.', offered.rowOpen, offered.rowOpen ? openLabel(offered.rowOpen) : '');
      });
      return true;
    }
    if (key === 'biz' && id === 'collect-on') {
      // 켜기는 보내는 내용을 펼쳐 보인 뒤의 「이대로 켜기」로만 한다. 안내가 펼쳐져 있지 않은데 온 확인과 닫기는 받지 않는다
      const open = todayFix.rows.biz?.id === id && todayFix.rows.biz.consent === true;
      if (step === 'cancel') { if (!open) return false; delete todayFix.rows.biz; render(); return true; }
      if (step !== 'confirm') { set({ id, consent: true }); return true; }
      if (!open) return false;
      set({ id, busy: true });
      void Promise.resolve().then(() => readApi.office.collectAct('on', { accountKey: acct })).catch(() => null).then(async r => {
        const ok = !!r && r.ok !== false;
        if (ok) await extraRead('collect');
        // 켠 뒤에는 이 카드가 다음 처음 한 번 일로 바뀔 수 있어, 결과 한 줄이 무엇을 켰는지 말한다
        end(ok, COLLECT_TEXT.turnedOnToday, r?.code === 'AUTH_CHANGED' ? COLLECT_TEXT.accountChanged : COLLECT_TEXT.actFailed, { kind: 'collect' }, '모은 자료 보기');
      });
      return true;
    }
    return false;
  }
  /* 오늘 목록의 원천(한 목록 설계 3-3). 이미 읽은 판만 모아 넘기고 새로 묻지 않는다. 원천마다 state는 ready, loading, failed, partial, none이다.
     새 기능은 여기에 칸을 더하지 않고 지금 원천에서 줄을 낸다(6-1) */
  const opsUsable = () => !!getOpsApi() && opsAllowed() && opsStatus !== 'off';
  /* 매출 장부의 읽은 상태. 지출 원장을 읽지 못한 요약은 잔금 줄만 믿을 수 있어 partial이다 */
  const MONEY_DAY_RETRY_MS = 60000;
  const localDay = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  function moneyStateOf(acct) {
    const x = extra.money;
    if (!moneyApi) return 'none';
    // 판의 오늘이 지금 날짜와 다르면(앱을 켜 둔 채 날이 바뀜) 기한 글과 지난달 정리가 어제 기준이다. 그 날짜마다 한 번 다시 읽고, 읽지 못했으면 1분이 지난 뒤 그릴 때 다시 읽는다
    const day = localDay(now());
    if (x.account === acct && x.got === 'ok' && typeof x.snap?.today === 'string' && x.snap.today !== day && (x.dayAsked !== acct + '|' + day || now() - x.dayAt >= MONEY_DAY_RETRY_MS)) { x.dayAsked = acct + '|' + day; x.dayAt = now(); void extraRead('money'); }
    if (x.account !== acct || !x.got) return 'loading';
    return x.got === 'none' ? 'none' : x.got === 'failed' ? 'failed' : x.snap?.broken === true ? 'partial' : 'ready';
  }
  function todaySources(state, { cockpit, officeCockpit, fixes, due }) {
    const acct = state.accountKey, t = now(), s = schedOf(acct), slot = todaySlotOf(s.time, t);
    const live = todoSeen.live || null, loads = Object.values(live?.load || {}).filter(v => v !== 'none'), lost = loads.filter(v => v === 'failed').length;
    const opsOn = opsUsable();
    const agendaOn = !!getAgendaApi() && agendaAllowed() && agendaStatus !== 'off';
    const curAgenda = agendaOn && agendaKey === acct ? agendaRow : null;
    const off = readApi.office && reads.office.account === acct ? reads.office.result : null;
    const seatOf = d => d.feature === CONTESTS_FEATURE && d.deptId === SOLIO_SEAT;
    const seat = desk.account === acct ? desk.list.find(seatOf) : null, canon = extra.canon;
    const line = scheduleLine(s, t, { firstrun: due, names: TODAY_ROW_NAME }), ask = askWords(s), next = nextSlotWords(s, t, { firstrun: due });
    // 일감: 다시 읽다 실패했어도 앞에 읽은 줄이 있으면 그 줄을 세우고(partial), 세울 것이 없을 때만 못 읽음(failed)이다
    return {
      check: { checkup: cockpit, office: officeCockpit, run: todayRun && todayRun.account === acct ? todayRun : null, fixes, officeTrust: !!s.last && s.last.startedAt >= slot,
        unread: s.book && s.book.slot === slot ? Object.entries(s.book.rows).filter(([, r]) => r.at !== null).map(([k]) => k) : [], state: 'ready' },
      // checking: 아직 읽는 중인 자료(사무실, 백업, 기능 판 따위). 목록은 솔리오 자리 소식의 카드를 내는 그 판만 기다린다
      queue: { queue: live?.queue || [], ...(curAgenda ? { agenda: curAgenda } : {}), later: live?.later || [], past: live?.past || [], checking: Object.keys(live?.load || {}).filter(k => live.load[k] === 'checking'),
        state: !loads.length ? (curAgenda ? 'ready' : agendaOn && agendaStatus === 'loading' ? 'loading' : 'none') : loads.includes('checking') ? 'loading' : lost === loads.length && !live?.queue.length && !curAgenda ? 'failed' : lost ? 'partial' : 'ready' },
      ops: { data: opsOn ? opsData : null, money: extraOf('money', state), state: joinStates(!opsOn ? 'none' : opsData ? 'ready' : opsStatus === 'error' ? 'failed' : 'loading', moneyStateOf(acct)) },
      collect: { snap: seat?.snap || null, state: typeof readApi.office?.featureSnapshot !== 'function' ? 'none' : !off ? (readLost('office') ? 'none' : 'loading') : !deskWants(off).some(seatOf) ? 'none' : seat ? 'ready' : desk.loading || desk.from !== off ? 'loading' : 'failed' },
      bots: { snap: extraOf('bots', state) },
      calls: { snap: extraOf('calls', state) },
      // 요금제 돈 줄과 맡기기 줄은 같은 자리(ops)의 줄이다. 새 원천을 만들지 않는다(3단계 설계 10장)
      plan: [...planCtl.todayRows(), ...handCtl.todayRows()],
      setup: { canon: extraOf('canon', state), opsNoFolder: !!opsData && !String(opsData.source || '').trim(), firstrunDue: due, firstrunOpen: todo.open, planHeld: frMemo(acct)?.plan === 'none',
        state: !canonReadApi ? 'ready' : canon.account !== acct || !canon.got ? 'loading' : canon.got === 'failed' ? 'failed' : 'ready' },
      sched: { ask: !!ask, askSay: ask?.say || '', line: line.text, lineKind: line.kind, ranOnce: !neverRan(s), first: next, next },
      note: todayNote, now: t,
    };
  }
  function roomScene(state) {
    if (space === 'solio') {
      const scenes = readScenes(state);
      const programs = programsFor(state, scenes);
      const member = memberShown(state);
      // 방문자와 사이트는 사이트 생존 점검 다리가 있으면 방문자 분석을 볼 수 없는 회원에게도 열린다(설계 0절 P1-11)
      const visitsOpen = programs.some(p => p.key === 'visits') || !!siteProbeApi;
      // 커스텀 목록은 계정마다다. 계정이 바뀌었으면 여기서 앞 계정의 축과 목록을 먼저 버린다(prog가 커스텀이었으면 점검실 원클릭으로)
      const customList = customMenuSync(member && state.accountKey ? state.accountKey : null);
      // 회원에게 열리지 않는 방은 구독 방이 아니라 오늘로 떨어진다. 메뉴에서 뺀 디자인 방은 사업계획서 정본이다(설계 4-2절)
      const placed = (prog === 'bizplan' || prog === 'oneclick' || prog === 'more' || prog === SHOP || DESIGN_AXIS_PROGS.includes(prog)) && member && state.accountKey;
      const at = placed ? (SETUP_DROPPED.includes(prog) ? SETUP_FIRST : prog)
        : programs.some(p => p.key === prog) || prog === 'subs' || (prog === 'visits' && visitsOpen && member && state.accountKey) ? prog : member && state.accountKey ? 'oneclick' : 'subs';
      const t = todoScene(state, scenes), officeOn = programs.find(p => p.key === 'office');
      // 머리의 젤리 탭(2축, 2026-12-07 점검실 | 사무실): 회원이면 둘이 늘 선다. 일감 확인과 사업계획서는 모든 회원이 쓴다
      const tabs = member ? [...AXIS_TABS] : [];
      const todoOn = !!t?.open && !aside;
      // 축마다 하위 탭(설계 0절 P1-4). 어느 젤리 탭에도 속하지 않는 방(설정 · 내 계정 곁방)에서는 탭 선택을 끈다(null, Fable 검수 F4).
      // 내 PC 진단 곁방과 구독 계정 관리는 점검실이다
      // 셋째 축 커스텀(2026-12-07): 커스텀에서 연 방은 커스텀 탭에 남는다. 커스텀 목록 자신(prog custom)도 커스텀이다.
      // 설정 · 내 계정 곁방에서는 다른 축처럼 탭 선택을 끈다(Fable F4)
      const inCustom = !!member && !!state.accountKey && aside !== 'settings' && aside !== 'account' && (customAxis || (at === 'custom' && !todoOn && !aside));
      const officeSub = inCustom ? null : todoOn ? 'todo' : aside ? null : OFFICE_AXIS_PROGS.includes(axisRoomOf(at)) && at !== 'todo' ? axisRoomOf(at) : null;
      // 현황이 서 있으면 지금 칸. 사무실 탭과 현황 탭이 기억하는 것은 방이 아니라 이 칸이다
      const statusCell = STATUS_CELLS.includes(at) && !todoOn && !aside ? at : null;
      const checkupSub = inCustom || officeSub ? null : aside ? (aside === 'pc' ? 'pc' : aside === 'manage' ? 'subs' : null) : t && t.open ? null : CHECKUP_AXIS_PROGS.includes(at) ? at : null;
      // 디자인실(2026-12-08): 다섯 방 가운데 지금 방. 곁방이나 일감 확인이 서면 그 축을 따른다
      const designSub = inCustom || officeSub || checkupSub || aside || (t && t.open) ? null : DESIGN_AXIS_PROGS.includes(at) ? at : null;
      const segOn = inCustom ? 'custom' : officeSub ? 'office' : designSub ? 'design' : checkupSub ? 'oneclick' : t && t.open && !aside ? 'office' : null;
      // 커스텀 안에서 사무실 방을 열어 보아도 「사무실」 탭이 기억한 직전 하위 탭은 그대로다
      if (!customAxis && officeSub) officeLast = officeSub === STATUS_ROOM ? statusCell : officeSub;
      if (statusCell) statusLast = statusCell;
      if (!customAxis && designSub) designLast = designSub;
      const due = firstrunDue(state);
      // 머리의 축 넷은 서지 않는다(설계 3-1절). 빈 배열이 아니라 null이라 빈 탭 줄과 data-seg가 남지 않는다
      const seg = null;
      void tabs;
      const hasProg = k => programs.some(p => p.key === k);
      // 점검실 하위 탭: 점검실 원클릭 · 구독과 정산은 회원이면 늘, 내 PC 진단은 진단 다리가 있는 PC, 업무 백업 · 협업 흐름은 그 방이 열린 계정
      const checkItems = member && state.accountKey ? CHECKUP_AXIS_PROGS.filter(k => k === 'oneclick' || k === 'subs' || (k === 'pc' ? !!pcBridge : hasProg(k)))
        .map(k => ({ key: k, label: SUBNAV_LABEL[k], alert: false })) : [];
      // 사무실 하위 탭: 사무실 원클릭 · 일감 확인 · 사업계획서는 회원이면 늘, 현황은 세 칸 가운데 하나라도 열렸을 때, 나머지는 이 계정에 열린 방만
      const openCells = member && state.accountKey ? statusCells(state, programs) : [];
      const offItems = member && state.accountKey ? OFFICE_AXIS_PROGS.filter(k => ['office-oneclick', 'todo', 'bizplan'].includes(k) || (k === 'chief' ? chiefable(state) : k === 'shortform' ? shortformable(state) : k === STATUS_ROOM ? openCells.length > 0 : hasProg(k)))
        .map(k => ({ key: k, label: SUBNAV_LABEL[k], alert: k === 'office' ? !!officeOn?.alert : k === 'todo' ? (t?.count || 0) > 0 || due : false, ...(k === STATUS_ROOM ? { cells: openCells } : {}) })) : [];
      const checkupSubnav = checkItems.length ? { axis: 'oneclick', items: checkItems, on: segOn === 'oneclick' ? checkupSub : null } : null;
      const officeSubnav = offItems.length ? { axis: 'office', items: offItems, on: segOn === 'office' ? officeSub : null } : null;
      // 디자인실 하위 탭: 다섯 방 모두 회원이면 늘 선다
      const designSubnav = member && state.accountKey ? { axis: 'design', items: DESIGN_AXIS_PROGS.map(k => ({ key: k, label: SUBNAV_LABEL[k], alert: false })), on: segOn === 'design' ? designSub : null } : null;
      // 디자인실 방: 열림과 고른 방. account가 바뀌면 화면이 방을 새로 세워 앞 계정의 판이 남지 않게 한다
      // focus는 「모은 자료」를 열어 달라는 이 계정의 표가 있을 때만 싣는다(메뉴 정리 2단계 3-8절)
      const design = member && state.accountKey ? { open: DESIGN_AXIS_PROGS.includes(at) && !todoOn && !aside, room: DESIGN_AXIS_PROGS.includes(at) ? at : designLast, account: state.accountKey,
        ...(designFocus && designFocus.account === state.accountKey ? { focus: designFocus.token } : {}) } : null;
      // 원클릭 통합 허브: 이미 가진 사무실 · 백업 · 사업계획서 판만 읽는다
      const mineRes = key => (readApi[key] && reads[key].account === state.accountKey ? reads[key].result : null);
      const offRes = mineRes('office');
      const oneclick = member && state.accountKey ? buildOneclickHub({ programs,
        office: scenes.office?.visible ? { visible: true, departments: scenes.office.departments, tasking: Array.isArray(offRes?.tasking?.tasks), idea: ideaOn() } : null,
        backup: scenes.backup, backupRaw: mineRes('backup'), bizplan: mineRes('bizplan'), pcOn: !!pcBridge, exportable: exportable(state), selectedDeptId: ocDept, next: t?.top || '' }) : null;
      // 사업계획서 방: 열림과 카드에서 온 줄. account가 바뀌면 화면이 방을 새로 세워 앞 계정의 판이 남지 않게 한다
      const bizplan = memberShown(state) && state.accountKey ? { open: at === 'bizplan', account: state.accountKey, focus: bizFocus } : null;
      // 첫 화면 오른쪽 요약 레일의 팀 카드와 자주 쓰는 원클릭(솔리오_로비리디자인_20261206 설계 2절). 이미 가진 사무실 장면과 구독 판만 읽는다
      // 구독 방은 회원이면 늘 연다(roomGo). 사무실 축이 없는 회원에게 펼침 · 팔레트 · 레일이 이 값으로 구독 길을 낸다(GPT 검수 GA4 · GC1)
      const subsOn = member && !!state.accountKey;
      // 맡긴 일이 돌고 있으면 세션이 자리에 잡히기 전에도 일하는 중으로 센다(GPT 검수 GC3)
      const workflowsOn = hasProg('workflows');
      // 협업 흐름 지도 탭이 실제로 서는 계정(지도 상단에 AI 도구 연결 상태 줄이 있다). 계기판만 있는 계정은 04가 구독과 정산으로 간다(GPT 검수 GA8 · GB13)
      const workflowsMapOn = workflowsOn && !!wfMap.available && !wfMap.denied?.();
      // 다른 콕핏이 도는 중이면 이 콕핏의 주 단추를 막고 그 사실을 말한다(GPT 검수 GA10)
      const runningOf = k => sweeps[k].phase === 'running' && sweeps[k].account === state.accountKey;
      const cockpit = member && state.accountKey ? buildOneclickCockpit({ pcAudit: pcAuditState.account === state.accountKey ? pcAuditState.snap : null, pcProfile: rooms.pcSnapshot?.() || null,
        inspect: extraOf('inspect', state), billing: extraOf('billing', state), card: extraOf('card', state),
        workflowMap: wfMap.raw?.() || null, workflowBoard: mineRes('workflows'), workflowsOn, workflowsMapOn, otherRunning: runningOf('office') ? 'office' : null,
        pcOn: !!pcBridge, backupOn: programs.some(p => p.key === 'backup'), backup: scenes.backup, backupRaw: mineRes('backup'), subs: sol.account === state.accountKey ? sol.snapshot : null,
        subsOn: member && !!state.accountKey,
        // 첫 구독 조회가 실패해 아직 판이 없으면 「불러오는 중」에 머물지 않는다. 구독 다리가 없는 PC는 불러올 것이 없다(GPT 3차 검수 GB5)
        subsError: sol.account === state.accountKey && !sol.snapshot && !!sol.error && !sol.loading && !sol.checking, subsLive: !!subs, update: rooms.updateSnapshot?.() || null, unifiedUpdating: rooms.unifiedUpdating?.() === true, unifiedMode: rooms.unifiedMode?.() || null, version: rooms.envSnapshot?.()?.version || '', exportable: exportable(state), motifable: motifable(state),
        sweep: sweepShown(state.accountKey, 'checkup'), firstrunDue: due, rereadFailed: sol.account === state.accountKey && sol.rereadFailed === true, now: now() }) : null;
      const officeCockpit = member && state.accountKey ? officeCockpitOf(state, { scenes, programs, t, due, otherRunning: runningOf('checkup') ? 'checkup' : null }) : null;
      // 현황의 칸 줄: 이름과 상태 낱말은 사무실 원클릭의 같은 줄에서 가져온다(새로 묻지 않는다). 열린 칸이 하나뿐이면 고를 것이 없어 줄을 세우지 않는다
      const status = statusCell && openCells.length > 1 ? { on: statusCell, cells: openCells.map(k => {
        const row = officeCockpit?.rows?.find(r => r.key === { health: 'sns', visits: 'site', rsi: 'rsi' }[k]);
        return { key: k, label: SUBNAV_LABEL[k], word: row?.word || '', tone: row?.tone || 'idle' };
      }) } : null;
      // 커스텀 목록: 이미 지은 두 콕핏 · 원클릭 허브 · 사무실 방 줄 · 사업계획서 판만 읽는다(새로 묻지 않는다)
      const productItems = member && state.accountKey && memberSettled() ? productRooms.items(state) : [];
      const customCan = { pc: !!pcBridge, backup: hasProg('backup'), workflows: hasProg('workflows'), office: hasProg('office'), health: hasProg('health'), visits: visitsOpen, rsi: hasProg('rsi'),
        officeTasking: !!oneclick?.officeOn, idea: !!oneclick?.officeOn && ideaOn(), motif: motifable(state), export: exportable(state), books: shelfable(state), community: communityOn(state), account: !!rooms.hasAccount?.(), calm: calmOn(), chief: chiefable(state), shortform: shortformable(state),
        ...Object.fromEntries(productItems.map(m => ['product:' + m.product, true])) };
      const custom = member && state.accountKey ? buildCustomMenuScene({ keys: customList, can: customCan, cockpit, officeCockpit, oneclick, officeOn, bizplan: mineRes('bizplan'), todo: t,
        departments: scenes.office?.departments, selectedDeptId: ocDept, edit: customMenuEdit, error: customMenuError }) : null;
      customVisible = new Set(custom ? custom.items.map(it => it.key) : []);
      // 일감 확인이 닫히거나 끝나 뒤에 있던 커스텀 목록으로 돌아왔으면 하위 탭 활성도 「커스텀 목록」으로 맞춘다(카본 검수 A2)
      if (segOn === 'custom' && at === 'custom' && !todoOn && !aside && customActiveKey !== 'custom') customActiveKey = 'custom';
      const customSubnav = custom ? customSubnavOf(custom, segOn === 'custom' ? customActiveKey : null) : null;
      // 지금 자리(한 목록 설계 4절)와 머리 아래 한 줄 「‹ 돌아갈 곳 | 지금 방」
      const place = member && state.accountKey ? placeOf({ prog: at, todoOpen: todoOn || (!!aside && asideBack === 'todo'), aside, parent: asideParent?.name || null, inbox: inbox.open, resume: inbox.resume, from: at === prog ? fromHere() : 'oneclick' }) : null;
      const bar = place ? placeBar(place) : null;
      // 처음 안내에서 연 AI 심사에는 안내로 돌아가는 단추가 선다. 고르던 값은 그대로 남아 있다
      const subnav = bar && place.room === 'bizplan' && bizFrom === 'todo' ? { ...bar, back: { key: 'firstrun', label: '처음 안내' } } : bar;
      // 내 가게의 요약 한 장. 다른 자리에 있으면 짓지 않는다
      const shopOpen = !!place && at === SHOP && !todoOn && !aside;
      const shop = shopOpen ? shopScene(state) : null;
      customSubnavOn = false;
      // 구독과 정산 · 협업 흐름 맨 위의 AI 도구 연결 상태 줄과 방문자와 사이트의 생존 점검 패널이 쓰는 계정 열쇠(화면이 그 계정의 다리를 직접 부른다)
      const runtimeBar = member && state.accountKey && inspectApi ? { account: state.accountKey } : null;
      const siteProbe = member && state.accountKey && siteProbeApi ? { account: state.accountKey, visitsOn: hasProg('visits') } : null;
      // 오늘 한 목록(한 목록 설계 3절). 다른 자리에 있어도 짓는다. 머리 탭과 펼침이 할 일 수를 말한다
      const fixes = cockpit ? todayFixesOf(state, cockpit, officeCockpit) : null;
      if (fixes) todayFixShown = { account: state.accountKey, fixes };
      syncOpsScene(!!cockpit);
      syncAgendaScene(!!cockpit);
      if (at !== 'oneclick' || todoOn || aside) listCtl.leave();
      const today = cockpit ? listCtl.scene(todaySources(state, { cockpit, officeCockpit, fixes, due })) : null;
      const inboxScene = inboxOf(state, scenes, programs, at, t, today ? today.count : null);
      // 머리의 탭 셋과 더 보기의 줄(한 목록 설계 4-1, 4-3). 새 알림 수는 알림 줄이 든다
      const places = place ? placeTabs({ place: place.place, count: today?.count || 0 }) : null;
      const inboxCount = inboxScene && Number.isSafeInteger(inboxScene.count) ? inboxScene.count : 0;
      const more = member && state.accountKey ? { open: at === 'more' && !todoOn && !aside, count: inboxCount,
        items: moreItems({ shortform: shortformable(state), office: hasProg('office'), books: shelfable(state), community: communityOn(state), calm: calmOn(), account: !!rooms.hasAccount?.(), inboxCount }) } : null;
      // 사무실(봇 여섯, 사무실 설계 4절): 봇이 한 일은 자리와 상관없이 일지에 적고, 장면은 사무실이 열렸을 때만 짓는다
      if (member && state.accountKey) officeJournalSync(state);
      if (more && more.open) more.office = officeSceneOf(state); else officeLeave();
      // 찾기(Ctrl K)의 봇 구역. 기능 이름은 개발판에서만, 「출시판으로 보기」를 켜면 가린다
      if (more) more.bots = { caps: officeUiFor(state.accountKey).release ? null : officeDevOf() };
      return { space, account: member && state.accountKey ? state.accountKey : null, solio: solioScene(state), prog: at, programs, ...scenes, todo: t, seg, checkupSubnav, officeSubnav, designSubnav, customSubnav, subnav, shop, opsOn: opsUsable(), status, productItems, custom, design, oneclick, cockpit, officeCockpit, runtimeBar, siteProbe, subsOn, motifable: motifable(state), pickOn: pickable(state), communityOn: communityOn(state), calmOn: calmOn(), bizplan, inbox: inboxScene, today, place: place && { place: place.place, room: place.room }, places, more, exportOn: exportable(state), shortformOn: shortformable(state),
        canOpenEstimate: memberShown(state) && typeof options.onOpenEstimate === 'function', estimateError };
    }
    // 다른 공간으로 가면 알림함과 사업계획서 방을 닫는다(솔리오 안의 방이다)
    inboxShut();
    resetAgenda(null);
    if (prog === 'bizplan' || prog === 'oneclick' || prog === 'more' || prog === SHOP || prog === 'office-oneclick' || prog === 'custom' || DESIGN_AXIS_PROGS.includes(prog)) { prog = 'subs'; bizFocus = null; }
    todayNote = '';
    listCtl.leave();
    customAxis = false; customActiveKey = 'custom'; customMenuEdit = false; customSubnavOn = false;
    // 다른 공간으로 가면 일감 겹창(처음 안내)을 접는다(솔리오 안의 일이다)
    todo.open = false;
    // 창 안의 PULSE가 열려 있으면 방은 비운다. 뷰가 띠 아래를 덮고, 펼침을 여는 동안에는 검정으로 남는다
    const slot = slotOf(space);
    if (slot && (slot.open || slot.closing)) return { space, say: '', then: '', action: null, error: feedback.switch, embedded: true };
    // 다시 확인이 다 확인하고 이 공간을 배정에서 뺐으면 「다시 열기」는 열 수 없다. 까닭과 「솔리오로」를 둔다.
    // 사람이 하지 않은 일로 구를 옮기지 않으므로 저절로 솔리오로 데려가지 않는다(fix-all 화면 Fable F1, 3단계 설계 검토 R12)
    if (memberShown(state) && assignedAccount === state.accountKey && !assignedCheck && !assigned.includes(space)) {
      return { space, say: `이 계정에는 ${SPACE_NAME[space] || space} 배정이 없습니다.`, then: '솔리오로 돌아가 이어 가 주세요.', action: { action: 'room-solio', label: '솔리오로' }, error: feedback.switch };
    }
    const copy = !slot && SPACE_ROOM_OUTSIDE[space] ? SPACE_ROOM_OUTSIDE[space] : SPACE_ROOM[space];
    return { space, say: copy.say, then: copy.then, action: typeof options.onOpenSpace === 'function' ? { action: 'reopen-space', label: '다시 열기' } : null, error: feedback.switch };
  }

  function placesFor(state, mode) {
    if (!look.places) return [];
    if (mode === 'portal') {
      // 개인 공간으로 이어 갈 수 없으면 솔리오 고리를 새기지 않는다(0.4.95 원천 후보 검수 B3)
      if (state.phase === 'workspace' && state.workspace) return [...(state.workspace.canContinuePersonal !== false ? ['solio'] : []), ...state.workspace.destinations.map(d => SPACE_OF_DEST[d]).filter(Boolean)];
      return [];
    }
    return ['solio', ...assignedFor(state)];
  }

  function wantedPose(state, mode) {
    if (mode === 'portal') {
      const { phase } = state;
      if (phase === 'auth' || phase === 'signing-in' || phase === 'invite' || phase === 'error' || phase === 'enter-error') return 'ask';
      if (phase === 'workspace') return 'sw';
      return null; // welcome · zooming · checking · entering · purpose는 구를 그 자리에 둔다
    }
    if (orbTarget === 'inside') return null; // 들어가는 길이 끝나기를 기다린다
    return switchOpen ? 'fan' : 'home';
  }

  function layerFor(state, mode) {
    if (mode === 'portal') {
      const want = wantedPose(state, mode);
      if (want === 'ask') return orbAt === 'ask' && orbTarget === 'ask' ? 'ask' : 'none';
      if (want === 'sw') return orbAt === 'sw' && orbTarget === 'sw' ? 'switch' : 'none';
      return 'none';
    }
    // 펼치는 동안에도 방은 그 자리에 있다(흐려질 뿐이다)
    return orbAt === 'home' || orbAt === 'fan' ? 'app' : 'none';
  }

  /* 내 계정 방 맨 위 문장의 이름이 아직 없을 때 쓰는 로그인 정보의 이름 */
  function roomName() { try { return trimmed(accountAdapter?.name?.()); } catch { return ''; } }

  function buildScene() {
    const state = machine.read();
    const mode = clientMode();
    const holding = state.phase === 'entered' && navigationHoldActive;
    const layer = layerFor(state, mode);
    // 로그인 화면이나 옛 화면으로 바뀌면 알림함을 닫는다
    if (mode !== 'app') inboxShut();
    // 방 장면을 먼저 짓는다. 펼침의 방 목록이 그 장면(보이는 방, 할 일 수)을 쓴다
    const room = mode === 'portal' ? null : roomScene(state);
    const scene = {
      mode,
      phase: state.phase,
      authStatus: state.authStatus,
      billingOwner: state.authStatus === 'signed-in' ? state.accountKey : null,
      featureTours: featureTours(state),
      active: state.active || holding,
      blockShortcuts: state.blockShortcuts || holding,
      workspaceStatus: state.phase === 'workspace' && state.workspace ? state.workspace.status : null,
      boot: state.phase === 'welcome',
      orbBusy: state.phase === 'checking' || state.phase === 'entering' || state.phase === 'purpose' || holding || (state.phase === 'zooming' && state.authStatus === 'signed-in'),
      busy: busyAction !== null,
      busyAction,
      layer,
      places: placesFor(state, mode),
      space,
      spaceLabel: SPACE_LABEL[space],
      ask: askScene(state),
      switch: mode === 'portal' && state.phase === 'workspace' ? entrySwitchScene(state) : null,
      fan: mode === 'portal' ? null : { ...appSwitchScene(state, room), open: switchOpen, pin: fanPin },
      room,
      aside: mode === 'portal' ? null : aside,
      rooms: mode === 'portal' || !aside ? null : withFirstrunRow(rooms.scene({ aside, checking: sol.checking, name: roomName(), accountKey: state.accountKey || '', member: memberShown(state), features: aside === 'pc' || aside === 'settings' ? pcFeatures(state) : null,
        // 설정 → 업데이트의 자동 백업 판은 지금 보이는 회원 계정의 스냅숏만 넘긴다(손님 · 로그아웃 · 다른 계정의 판을 보이지 않는다)
        backup: aside === 'settings' && memberShown(state) && state.accountKey && reads.backup.account === state.accountKey ? reads.backup.result : null }), state),
      legacy: legacyKind,
      band: bandOn() ? space : null,
      bandClose: bandOn() && !!slotOf(space)?.open && !slotOf(space).closing && !switchOpen && !aside && !share && typeof slotOf(space).embed.close === 'function',
      bandCloseLabel: bandOn() ? `${SPACE_NAME[space]} 닫기` : '',
      // synk-solio 낱말로 열렸는데 방을 열 수 없을 때의 「백업 창 따로 열기」 한 줄(30분 동안)
      bakAlone: !!readApi.backup && (mode === 'portal' ? !state.accountKey && !!aloneAskAt && now() - aloneAskAt < BACKUP_ALONE_FOR : aloneAppShown(state)),
      share: share && mode === 'app' && space === 'workspace' ? { id: share.id, items: share.items } : null,
      focus: focusKey,
      focusSeq,
    };
    return scene;
  }

  /* 띠 모양은 들어온 뒤 뷰 자리가 있는 공간(PULSE, Workspace)에 있는 동안이다. 구가 그 공간으로 들어가는 길에서도 미리 서서, 도착한 구가 다시 옮겨 가지 않는다.
   * 뷰가 닫혀 「다시 열기」를 보이는 동안에도 띠 자리를 지킨다. 사람이 하지 않은 일로 작은 구가 옮겨 가지 않게 한다(3단계 설계 검토 R12) */
  function bandOn() { return !!slotOf(space) && clientMode() === 'app'; }
  /* 뷰가 보이는 때: 그 공간이 지금 공간이고, 뷰가 열렸고, 구가 띠 자리에 멈췄고, 펼침과 곁방과 옛 화면과 화면 공유 고르기가 닫혔고,
   * 이 화면이 다른 일(로그아웃 확인 따위)을 하고 있지 않을 때. 그 밖에는 숨기고 구를 이 화면에서 움직인다(3단계 4.2, 설계 검토 R11) */
  function embedVisible(name = space) { const slot = slotOf(name); return name === space && bandOn() && !!slot?.open && !slot.closing && orbAt === 'home' && orbTarget === 'home' && !switchOpen && !aside && !legacyKind && !share && busyAction === null && !signingOut && !isHidden(); }
  function syncEmbed() {
    // 숨길 뷰를 먼저 보내고 보일 뷰를 나중에 보낸다. 공간을 오갈 때 두 뷰가 한꺼번에 서지 않는다
    const order = Object.keys(embeds).sort((a, b) => Number(a === space) - Number(b === space));
    for (const name of order) {
      const slot = embeds[name];
      const next = { visible: embedVisible(name), top: PULSE_BAND };
      const key = JSON.stringify(next);
      // 이미 보이는 뷰로 돌아왔으면(트레이 열기 · 「돌아가서 저장」) 자리는 그대로 두고 초점만 보낸다(4단계 화면 카본 A3)
      if (key === slot.sent) { if (next.visible && embedFocusNext) { embedFocusNext = false; try { void Promise.resolve(slot.embed.focus?.()).catch(() => {}); } catch { /* 초점은 사람이 옮길 수 있다 */ } } continue; }
      slot.sent = key;
      const focusNow = next.visible && embedFocusNext;
      if (next.visible) embedFocusNext = false;
      // 초점은 본체가 옮기지 않는다. 도착한 뒤와 Esc가 아닌 닫기 뒤에만 이 화면이 뷰로 보낸다(3단계 설계 검토 R3)
      try { void Promise.resolve(slot.embed.place(next)).then(() => { if (focusNow && !disposed && embedVisible(name)) return slot.embed.focus?.(); return null; }).catch(() => { slot.sent = ''; }); } catch { slot.sent = ''; }
    }
  }
  /* 본체의 알림. 「돌아가서 저장」을 고르면 그 공간으로 데려가 쓰던 글을 보인다(3단계 3절). 사람이 하지 않은 일이라 구를 들여보내지 않고 그 자리에서 바꾼다(3단계 설계 검토 R12).
   * 펼침을 연 채 받으면 펼침을 닫고 바꾼다. 구가 다른 공간으로 들어가는 중이면 도착한 뒤에 바꾼다(3단계 화면 Fable F1) */
  function revealSpace(name) {
    if (disposed || !slotOf(name)?.open) return;
    // 옛 화면이 열려 있으면 clientMode()가 'legacy'라 먼저 닫는다(카본 A1)
    if (legacyKind && clientMode() === 'legacy') closeLegacy({ silent: true });
    if (clientMode() !== 'app') return;
    if (switchOpen) { switchOpen = false; fanPin = false; }
    if (aside) { aside = null; rooms.close(); }
    if (space !== name) {
      if (!assignedFor(machine.read()).includes(name)) { render(); return; }
      if (orbTarget === 'inside') { pendingReveal = name; render(); return; }
      space = name;
      feedback.switch = '';
      view.settle?.(name);
    }
    embedFocusNext = true;
    render();
  }
  /* 본체가 Workspace를 열라고 한다(트레이의 Workspace 줄, 4단계 3.5). 배정에 없으면 까닭을 한 줄 말한다(설계 검토 R17) */
  function openFromMain(name) {
    if (disposed) return;
    // 옛 화면이 열려 있으면 먼저 닫는다(revealSpace와 같다, 4단계 화면 카본 A2)
    if (legacyKind && clientMode() === 'legacy') closeLegacy({ silent: true });
    if (clientMode() !== 'app' || orbTarget === 'inside') { pendingMainOpen = name; return; }
    pendingMainOpen = null;
    // 다른 일을 하는 동안에는 펼침을 건드리지 않고 그 일이 끝난 뒤에 연다. 그 일의 실패 글이 가려지지 않고 이 요청도 버려지지 않는다(4단계 화면 Fable F3)
    if (busyAction !== null) { mainOpenAfterBusy = name; return; }
    mainOpenAfterBusy = null;
    // 까닭은 펼침에서 말한다. 펼침이 닫혀 있으면 열어서 보인다.
    // 배정 조회를 다 확인하지 못한 계정이면 「배정이 없다」고 단정하지 않는다. 펼침 머리의 까닭과 「다시 확인」이 말한다(4단계 화면 Fable F2)
    if (!assignedFor(machine.read()).includes(name)) {
      const state = machine.read();
      const unsure = memberShown(state) && assignedCheck && assignedAccount === state.accountKey;
      sayInSwitch(unsure ? '' : `이 계정에는 ${SPACE_NAME[name] || name} 배정이 없습니다.`);
      return;
    }
    if (space === name && slotOf(name)?.open) { revealSpace(name); return; }
    if (switchOpen) { switchOpen = false; fanPin = false; }
    if (aside) { aside = null; rooms.close(); }
    // 열지 못하면 그 까닭도 펼침에서 말한다(펼침에서 고른 때와 같다, 0.4.95 카본 D2)
    void runOpenSpace(name).then(() => { if (!disposed && feedback.switch && space !== name && clientMode() === 'app' && !switchOpen) sayInSwitch(feedback.switch); });
  }
  function sayInSwitch(line) {
    if (disposed || clientMode() !== 'app') return;
    if (!switchOpen) openSwitch({ pin: true });
    feedback.switch = line;
    render();
  }
  function onEmbedEvent(name, value) {
    if (disposed || !value || typeof value !== 'object') return;
    if (value.type === 'focus-band' && bandOn() && space === name) { focus('here'); render(); }
    else if (value.type === 'reveal') revealSpace(name);
    else if (value.type === 'open') openFromMain(name);
    // 본체가 스스로 숨겼다(화면 문서를 새로 싣기 시작했다가 그만둔 따위). 보낸 값을 잊고 지금 값을 다시 보낸다(3단계 설계 검토 R13)
    else if (value.type === 'hidden') { const slot = slotOf(name); if (slot) slot.sent = ''; render(); }
  }
  function onEmbedChange(name, value) {
    if (disposed) return;
    const slot = slotOf(name);
    if (!slot) return;
    const open = value?.open === true;
    if (open === slot.open) return;
    slot.open = open;
    // 뷰가 사라지면 다음 열림에서 자리를 다시 보낸다. Workspace가 닫히면 묻던 화면 공유 고르기도 거둔다
    if (!open) { slot.sent = ''; if (name === 'workspace' && share) answerShare(null); }
    render();
  }
  /* 화면 공유 고르기(4단계 4.2). 본체가 보낸 목록을 방 자리에 세우고 뷰를 숨긴다. 빈 목록은 본체가 물음을 거둔 것이다 */
  function onShareAsk(value) {
    if (disposed || !value || typeof value !== 'object' || !Number.isInteger(value.id)) return;
    const items = Array.isArray(value.items) ? value.items.slice(0, 24).map(item => { const kind = item?.kind === 'screen' ? 'screen' : 'window'; return { name: trimmed(item?.name) || (kind === 'screen' ? '이름 없는 화면' : '이름 없는 창'), kind, thumb: typeof item?.thumb === 'string' && item.thumb.startsWith('data:image/') ? item.thumb : '' }; }) : [];
    if (!items.length) { if (share && share.id === value.id) { share = null; embedFocusNext = true; render(); } return; }
    // 묻던 것이 있으면 새 물음이 그것을 갈음한다. 앞 물음은 고르지 않음으로 답한다(4단계 화면 카본 A1)
    if (share && share.id !== value.id) dropShare();
    // 지금 Workspace 방 자리가 보이지 않으면 고를 수 없다. 바로 거절한다
    if (!shareRoomShown() || orbTarget !== 'home') { void Promise.resolve(slotOf('workspace')?.embed.answerShare?.({ id: value.id, pick: null })).catch(() => {}); return; }
    share = { id: value.id, items };
    focus('share');
    render();
  }
  /* 고르기가 설 수 있는 때: 들어온 뒤 Workspace 방이고, 뷰가 열려 있고, 펼침 · 곁방 · 옛 화면 · 로그아웃 확인이 없을 때. 벗어나면 고르지 않음으로 답한다(4단계 화면 카본 A1) */
  function shareRoomShown() { return clientMode() === 'app' && space === 'workspace' && !!slotOf('workspace')?.open && !switchOpen && !aside && !legacyKind && !signingOut; }
  function dropShare() {
    const asked = share;
    if (!asked) return;
    share = null;
    try { void Promise.resolve(slotOf('workspace')?.embed.answerShare?.({ id: asked.id, pick: null })).catch(() => {}); } catch { /* 본체가 시간으로 거절한다 */ }
  }
  function answerShare(pick) {
    const asked = share;
    if (!asked) return;
    share = null;
    embedFocusNext = true;
    try { void Promise.resolve(slotOf('workspace')?.embed.answerShare?.({ id: asked.id, pick: Number.isInteger(pick) && pick >= 0 && pick < asked.items.length ? pick : null })).catch(() => {}); } catch { /* 본체가 시간으로 거절한다 */ }
    render();
  }
  /* 띠의 닫기 글(「PULSE 닫기」, 「Workspace 닫기」, 3단계 설계 검토 R6). 쓰던 글이 있으면 본체가 묻는다. 닫히면 회원은 솔리오로, 손님은 묻는 화면으로 간다 */
  async function closeSpace(name = space) {
    const slot = slotOf(name);
    if (disposed || !bandOn() || space !== name || !slot?.open || slot.closing || busyAction !== null || typeof slot.embed.close !== 'function') return;
    slot.closing = true;
    // 손님의 「로그인」은 펼침에서 온다. 묻는 동안 펼침을 닫아 두어야 남기면 그 공간이 곧 다시 보인다
    if (switchOpen) { switchOpen = false; fanPin = false; feedback.switch = ''; }
    if (share) answerShare(null);
    render();
    let outcome = 'kept';
    try { outcome = (await slot.embed.close())?.outcome || 'kept'; } catch { outcome = 'kept'; }
    slot.closing = false;
    if (disposed) return;
    if (outcome === 'kept' || clientMode() !== 'app' || space !== name) { if (outcome === 'kept') embedFocusNext = true; render(); return; }
    if (name === 'pulse' && guestPulse && machine.read().authStatus !== 'signed-in' && !machine.read().accountKey) { guestPulse = false; leaveToAsk({ status: 'signed-out' }); render(); return; }
    enterSpace('solio', { fromSwitch: true });
  }
  function render() {
    if (disposed) return;
    if (share && !shareRoomShown()) dropShare();
    // 하던 일이 끝났으면 그동안 온 트레이 열기를 잇는다(4단계 화면 Fable F3)
    if (mainOpenAfterBusy && busyAction === null) { const name = mainOpenAfterBusy; mainOpenAfterBusy = null; queueMicrotask(() => openFromMain(name)); }
    const state = machine.read();
    if (state.phase !== 'entered' && navigationHoldActive) navigationHoldActive = false;
    if (state.phase !== lastPhase) {
      if (state.phase === 'auth' || state.phase === 'signing-in') freshSignIn = true;
      onPhaseChange(state, lastPhase);
      lastPhase = state.phase;
    }
    ensureOrb(state);
    // 로그아웃하거나 계정 · 공간이 바뀌면 「피드백 · 문의」 창을 닫는다(적던 글은 그 계정의 자리에 남는다)
    if (overlayAs && talkStale(overlayAs, overlayKey, state)) { overlayAs = ''; overlayKey = null; productRooms.close('overlay'); }
    if (talkAs && talkStale(talkAs, talkKey, state)) { talkAs = ''; talkKey = null; productRooms.close('talk'); view.closeFeedback?.(); view.closeExport?.(); view.closeMotif?.(); view.closeBooks?.(); view.closeChief?.(); view.closePick?.(); view.closeShortform?.(); }
    const scene = buildScene();
    view.render(scene);
    const announced = `${scene.active}|${scene.phase}|${scene.mode}`;
    if (announced !== lastAnnounced) {
      lastAnnounced = announced;
      const detail = { active: scene.active, blockShortcuts: scene.blockShortcuts, phase: scene.phase, authStatus: scene.authStatus, mode: scene.mode };
      try { options.onActiveChange?.(scene.active, detail); } catch { /* 호스트의 일이다 */ }
      view.emitState?.(detail);
    }
    syncEmbed();
    syncBackupDoor(scene);
    syncWorkflowBoardDoor(scene);
    // synk-solio 낱말로 연 방은 그리기가 끝난 뒤에 잇는다(그리기 안에서 다시 그리지 않게)
    if (pendingFill && !fillDrain) fillDrain = setTimer(() => { fillDrain = null; if (drainStoreFill()) render(); }, 0);
    if (pendingBackupTopic && !backupDrain) backupDrain = setTimer(() => { backupDrain = null; if (drainBackupTopic()) render(); }, 0);
    syncClock(scene);
    syncSchedule();
    syncAuthRecheck(scene);
    // 「한 번에 처리」 줄에 원클릭 일이 있으면 원클릭 방이 아니어도 읽는다. 엔진 창에서 끝낸 일이 줄에서 빠져야 카드가 넘어간다(Fable F1)
    const todoBackup = scene.room?.todo?.watchBackup || null;
    // 원클릭 콕핏에서 02 백업이 엔진의 답을 기다리는 동안에도 빠르게 읽어, 백업이 끝나면 콕핏이 저절로 풀린다(Fable 설계 검토 P1-2)
    const ocStage = reads.backup.account === machine.read().accountKey ? reads.backup.result?.oneclick?.stage : null;
    const cockpitWait = scene.room?.prog === 'oneclick' && !aside && !todo.open && (scene.room?.cockpit?.rows?.find(r => r.key === 'backup')?.waiting === true || ocStage === 'sent' || ocStage === 'claimed');
    // 설정 방이 열려 있는 동안 자동 백업 새 판을 설치 중이거나(Windows 교체 중 .old 일시 미감지 포함, GA1) 피드 조회가 진행 중(만료 캐시 포함, r2 GA2 · 가시 구간 60초 상한 r2 CA1 · r3 GA1 · GA3)이면 빠르게 다시 읽는다
    const settingsAcc = machine.read().accountKey;
    if (settingsBackupInstall && (settingsBackupInstall.account !== settingsAcc || now() >= settingsBackupInstall.until)) settingsBackupInstall = null;
    if (settingsBackupFeedWait && settingsBackupFeedWait.account !== settingsAcc) settingsBackupFeedWait = null;
    const settingsBackupOpen = aside === 'settings' && scene.mode === 'app' && scene.layer === 'app' && memberShown(machine.read()) && !!settingsAcc;
    const settingsBackupRes = settingsBackupOpen && reads.backup.account === settingsAcc ? reads.backup.result : null;
    const settingsBackupInstalling = settingsBackupOpen && (
      ['running', 'installing'].includes(settingsBackupRes?.update?.phase)
      || (settingsBackupInstall !== null && settingsBackupInstall.account === settingsAcc && now() < settingsBackupInstall.until)
    );
    const feedPendingNow = settingsBackupOpen && settingsBackupRes?.ok === true && settingsBackupRes?.available === true && settingsBackupRes?.engine?.installed === true
      && (settingsBackupRes?.feed?.checking === true || settingsBackupRes?.feed?.state === 'unknown');
    // 피드 대기 60초 상한은 설정이 실제로 보이는 가시 구간에만 흐른다(숨김 · 방 닫힘 · 계정 바뀜 시 초기화, 설계 검토 A-1~A-4)
    if (!settingsBackupOpen || !feedPendingNow) {
      if (settingsBackupFeedWait && (!settingsBackupOpen || settingsBackupFeedWait.account === settingsAcc)) settingsBackupFeedWait = null;
    } else if (!isHidden()) {
      if (!settingsBackupFeedWait || settingsBackupFeedWait.account !== settingsAcc) settingsBackupFeedWait = { account: settingsAcc, until: now() + SETTINGS_BACKUP_FEED_MS };
    }
    const settingsBackupFeedPending = feedPendingNow && !isHidden() && settingsBackupFeedWait !== null && settingsBackupFeedWait.account === settingsAcc && now() < settingsBackupFeedWait.until;
    // 한 번에 업데이트가 도는 동안은 설정 방을 닫았어도 자동 백업 설치의 끝을 빠르게 본다(2026-12-07)
    const settingsBackupWait = settingsBackupInstalling || settingsBackupFeedPending || (scene.mode === 'app' && rooms.unifiedUpdating() === true);
    syncBackupPoll((scene.mode === 'app' && scene.layer === 'app' && space === 'solio' && !isHidden() && ((scene.room?.prog === 'backup' && !aside && !todo.open) || !!todoBackup || cockpitWait)) || (settingsBackupWait && !isHidden()), Boolean(scene.room?.backup?.busy) || todoBackup === 'busy' || cockpitWait || settingsBackupWait);
    syncOffice(scene);
  }
  /* 사무실(구현설계 3.4의 8, 7절). 방이 보이는 동안만 본체의 기록 살피기를 켜고 15초마다 다시 그린다(분 글). 방을 떠나면 끄고 방의 화면 상태를 지운다.
   * 솔리오가 보이고 이 계정이 사무실을 볼 수 있으면 1분마다 판을 다시 읽는다. 다른 프로그램을 보고 있어도 오브제의 느낌표가 맞는다.
   * scene이 null이면(창이 가려짐, 끝냄) 모두 끈다. 창이 가려졌을 뿐이면 사업계획서 작업 화면은 두고, 가려진 동안 방을 떠나면 그때 지운다 */
  function syncOffice(scene) {
    const api = readApi.office;
    const app = !!scene && !disposed && scene.mode === 'app' && space === 'solio' && !isHidden();
    const inRoom = !!scene && !disposed && scene.mode === 'app' && space === 'solio' && scene.layer === 'app' && scene.room?.prog === 'office' && !aside && !todo.open;
    const shown = inRoom && !isHidden();
    if (api && typeof api.onChanged === 'function' && officeOff === null && !disposed) {
      try {
        const off = api.onChanged(() => {
          // 바뀜 알림이 몰려 와도 한 번만 다시 읽는다
          if (disposed || officeChange !== null) return;
          // 처음 권한을 받은 회원도 열린 솔리오에서 본체의 새 판을 읽는다.
          officeChange = setTimer(() => {
            officeChange = null;
            if (!disposed && clientMode() === 'app' && space === 'solio' && !isHidden() && solioReadable(machine.read())) syncRead('office', { again: true });
          }, OFFICE_TIMING.changed);
        });
        officeOff = typeof off === 'function' ? off : () => {};
      } catch { officeOff = () => {}; }
    }
    if (shown !== officeWatching) {
      officeWatching = shown;
      officeKept = !shown && !disposed && (!scene || inRoom);
      if (!shown) office.close({ keepFeature: officeKept });
      let pending;
      try { pending = typeof api?.watch === 'function' ? Promise.resolve(api.watch(shown)) : null; } catch { pending = null; }
      // 켠 뒤에는 살핀 결과를 한 번 더 읽는다(첫 살피기가 끝난 판)
      if (shown && pending) pending.catch(() => null).then(() => { if (!disposed && officeWatching) syncRead('office', { again: true }); });
    } else if (officeKept && scene && !inRoom) { officeKept = false; office.close(); }
    if (shown && officeClock === null && typeof setTick === 'function') officeClock = setTick(() => { if (!isHidden()) render(); }, OFFICE_TIMING.clock);
    else if (!shown && officeClock !== null) { clearTick(officeClock); officeClock = null; }
    const poll = app && reads.office.result?.available === true;
    if (poll && officePoll === null && typeof setTick === 'function') officePoll = setTick(() => { if (!isHidden()) syncRead('office', { again: true }); }, OFFICE_TIMING.poll);
    else if (!poll && officePoll !== null) { clearTick(officePoll); officePoll = null; }
  }
  /* 백업 방이 보이는 동안만 본체에 다시 묻는다. 설치 단계와 엔진의 상태 파일이 바뀌는 것을 보여 주려는 것이다 */
  function syncBackupPoll(on, busy) {
    const ms = on && !disposed ? (busy ? BACKUP_POLL.busy : BACKUP_POLL.idle) : 0;
    if (ms === backupPollMs) return;
    if (backupPoll !== null) { clearTick(backupPoll); backupPoll = null; }
    backupPollMs = ms;
    if (ms) backupPoll = setTick(() => syncRead('backup', { again: true, anywhere: aside === 'settings' || rooms.unifiedUpdating() === true }), ms);
  }
  /* 백업 방의 단추. 본체가 계정과 낱말을 다시 확인한다. 누른 뒤 곧바로 다시 읽어 단계를 보인다 */
  /* 「한 번에 처리」의 카드에서 부를 때(anywhere)는 원클릭 방이 열려 있지 않아도 받고, 설정 방(anySpace)은 솔리오 밖 공간에서도 받는다 */
  function backupAction(name, arg, { anywhere = false, anySpace = false } = {}) {
    const api = readApi.backup;
    if (!api || (space !== 'solio' && !anySpace) || (prog !== 'backup' && !anywhere) || clientMode() !== 'app') return false;
    const reqAccount = machine.read().accountKey;
    // 한 몸(11-26): 「← 원클릭」(backup-view-close), 업데이트 카드(backup-update), 「백업 창 따로 열기」(backup-window)
    const call = name === 'backup-start' ? api.start?.(arg) : name === 'backup-open' ? api.open?.(arg) : name === 'backup-oneclick' ? api.oneClick?.()
      : name === 'backup-update' ? api.update?.() : name === 'backup-window' ? api.openWindow?.() : name === 'backup-view-close' ? api.closeView?.() : api.dismiss?.();
    if (!anySpace) backupNotice = null;
    if (name === 'backup-view-close') { doorSent = ''; focus('here'); }
    const done = Promise.resolve(call).catch(() => ({ ok: false })).then(result => {
      if (disposed) return result;
      const text = backupActionNotice(result);
      const startedUpdate = name === 'backup-update' && result?.ok === true && reqAccount && machine.read().accountKey === reqAccount;
      if (startedUpdate) settingsBackupInstall = { account: reqAccount, until: now() + SETTINGS_BACKUP_INSTALL_MS, afterSeq: reads.backup.seq };
      if (!anySpace) {
        backupNotice = text ? { text, at: now() } : null;
        // 방 안에 화면을 열었으면 원클릭 방으로 간다(「한 번에 처리」 카드 · 다른 방에서 부른 때)
        if (result?.view === true && prog !== 'backup') showProgram('backup');
      }
      syncRead('backup', { again: true, anywhere: anySpace });
      if ((!anySpace && text) || (anySpace && startedUpdate)) render();
      return result;
    });
    return anywhere ? done : true;
  }
  /* 「시스템 건강」 방의 화면 상태를 모델에 넘긴다. 첫 누름을 받은 되돌리기는 RSI_ARM_MS가 지나면 잊는다. 알림 한 줄은 10초 선다 */
  function rsiUi() {
    if (rsi.armed && now() - rsi.armed.at >= RSI_ARM_MS) rsi.armed = null;
    return { busy: rsi.busy, target: rsi.target, armed: rsi.armed ? rsi.armed.commit : '', notice: rsi.notice && now() - rsi.notice.at < 10000 ? rsi.notice.text : '' };
  }
  function rsiResetUi() {
    rsi.armed = null; rsi.notice = null;
    if (rsi.timer !== null) { clearTimer(rsi.timer); rsi.timer = null; }
  }
  /* 시간이 지나면 확인 중인 단추와 알림 줄을 거두도록 한 번 다시 그린다 */
  function rsiLater(ms) {
    if (rsi.timer !== null) clearTimer(rsi.timer);
    rsi.timer = setTimer(() => { rsi.timer = null; if (!disposed) render(); }, ms);
  }
  /* 「시스템 건강」 방의 단추. 이 방이 열려 있고 볼 계정의 답이 있을 때만 받는다. 본체가 계정 · 인자 · 커밋을 다시 확인한다.
     되돌리기는 두 번 누른다: 첫 누름은 그 커밋을 확인 중으로 두고 단추 이름을 바꾸며, 같은 단추를 RSI_ARM_MS 안에 다시 누를 때만 본체를 부른다.
     지금 읽은 요약에서 되돌릴 수 있는 커밋(올림 · 유지)이 아니면 첫 누름도 받지 않는다. 한 번에 한 동작만 돈다 */
  function rsiAction(name, arg) {
    const api = readApi.rsi, state = machine.read(), r = reads.rsi;
    if (!api || disposed || space !== 'solio' || prog !== 'rsi' || aside || clientMode() !== 'app' || !memberShown(state) || !state.accountKey) return false;
    if (r.account !== state.accountKey || r.result?.available !== true || rsi.busy) return false;
    const account = state.accountKey;
    let call, target = '';
    if (name === 'rsi-refresh') call = () => api.refresh?.();
    else if (name === 'rsi-pause') call = () => api.setPaused?.(true);
    else if (name === 'rsi-resume') call = () => api.setPaused?.(false);
    else if (name === 'rsi-decide') {
      // 인자에는 단추를 그릴 때 화면이 본 결정 때가 실려 있다. 본체가 그사이 바뀐 결정을 덮지 않고 CHANGED와 최신 판으로 답한다
      const d = parseDecisionArg(arg);
      if (!d) return false;
      call = () => api.decide?.({ id: d.id, status: d.status, expectedDecidedAt: d.expectedDecidedAt });
    } else if (name === 'rsi-revert') {
      const commit = typeof arg === 'string' && /^[0-9a-f]{40}$/.test(arg) ? arg : '';
      if (!commit || !rsiRevertible(r.result).has(commit)) return false;
      if (!rsi.armed || rsi.armed.commit !== commit || now() - rsi.armed.at >= RSI_ARM_MS) {
        rsi.armed = { commit, at: now() };
        rsi.notice = null;
        rsiLater(RSI_ARM_MS + 50);
        render();
        return true;
      }
      call = () => api.revert?.({ commit });
      target = commit;
    } else return false;
    if (typeof call !== 'function') return false;
    rsi.armed = null;
    rsi.notice = null;
    // 이 동작의 표. 사무실 최신화가 남긴 옛 요청이 늦게 끝나도 이 동작의 「재는 중」을 풀지 못한다(GPT 검수 GA2)
    const rsiToken = {};
    rsi.busy = name;
    rsi.target = target;
    rsi.token = rsiToken;
    render();
    void Promise.resolve().then(call).catch(() => ({ ok: false })).then(result => {
      if (disposed) return;
      if (rsi.token === rsiToken) { rsi.busy = ''; rsi.target = ''; rsi.token = null; }
      // 그사이 다른 계정이 들어왔으면 앞 계정의 답을 말하지 않는다
      if (machine.read().accountKey !== account) { render(); return; }
      // 본체가 답과 함께 보낸 최신 판(판단이 먼저 바뀜 · 되돌리기 시간 초과 뒤의 보호 중인 멈춤 따위)을 다시 읽기를 기다리지 않고 바로 그린다
      const fresh = result?.snapshot;
      if (r.account === account && fresh && typeof fresh === 'object' && fresh.ok === true && fresh.available === true) r.result = fresh;
      const text = rsiActionNotice(name, result);
      rsi.notice = text ? { text, at: now() } : null;
      if (text) rsiLater(10050);
      syncRead('rsi', { again: true });
      render();
    });
    return true;
  }
  /* 로그인 화면 위나 방이 없는 계정의 「백업 창 따로 열기」. 방을 거치지 않고 본체가 비상 창을 띄운다(본체는 synk-solio 낱말을 받은 뒤 30분만 받는다) */
  function backupAlone() {
    const api = readApi.backup;
    if (!api || typeof api.openWindow !== 'function') return false;
    void Promise.resolve(api.openWindow()).catch(() => null).then(result => {
      if (disposed) return;
      // 따로 연 창이 그 일을 맡았다. 낱말도 거둔다(로그인한 뒤 방이 또 열리지 않게)
      if (result?.ok === true) { aloneAskAt = 0; aloneApp = null; pendingBackupTopic = null; }
      render();
    });
    return true;
  }
  /* 본체가 synk-solio 낱말로 백업 방을 열라고 했다. 들어오기 전이면 들어온 뒤에, 방을 볼 계정인지 읽힌 뒤에 연다 */
  function openBackupFromMain(topic) {
    if (disposed || typeof topic !== 'string' || !/^[a-z]{1,16}$/.test(topic)) return;
    pendingBackupTopic = topic;
    // 새 낱말마다 로그아웃 화면의 줄을 다시 세운다. 본체도 새 낱말마다 30분을 다시 연다(Fable workbackup-solio-one-ui-20261127 F6)
    aloneAskAt = 0;
    drainBackupTopic();
    render();
  }
  /* 본체가 웹에서 넣은 견적 한 건을 넘겼다. 들어오기 전이면 들어온 뒤에 오늘을 열고 첫 할 일의 빈 칸에 미리 적는다. 저장은 사람이 누른다 */
  function fillStoreFromMain(quote) {
    const values = disposed ? null : canonFillOf(quote);
    if (!values) return;
    pendingFill = { values, at: now() };
    if (legacyKind && clientMode() === 'legacy') closeLegacy({ silent: true });
    drainStoreFill();
    render();
  }
  /* 넘겼거나 솔리오로 돌아오기 시작했으면 true. 기다리는 동안에는 다음 그리기가 다시 부른다 */
  function drainStoreFill() {
    const state = machine.read();
    if (pendingFill && now() - pendingFill.at >= BACKUP_ALONE_FOR) pendingFill = null;
    if (!pendingFill || disposed || clientMode() !== 'app' || orbTarget === 'inside' || !state.accountKey || !memberShown(state) || busyAction !== null) return false;
    if (space !== 'solio') { enterSpace('solio', { fromSwitch: true }); return true; }
    if (!roomGo('oneclick')) return false;
    listCtl.prefill(pendingFill.values);
    pendingFill = null;
    return true;
  }
  /* 방이 없는 계정의 줄: 그 줄을 세운 계정이 지금 들어와 있고, 그 계정의 지금 답도 방이 없다고 할 때만(30분) */
  function aloneAppShown(state) {
    if (!aloneApp || !state.accountKey || aloneApp.account !== state.accountKey || now() - aloneApp.at >= BACKUP_ALONE_FOR) return false;
    const r = reads.backup;
    return r.account === state.accountKey && !!r.result && r.result.available !== true;
  }
  /* 낱말을 이을 수 있으면 잇는다. 화면이 바뀌었으면 true(그때만 다시 그린다. 로그인을 기다리는 동안 그리기를 되풀이하지 않는다) */
  function drainBackupTopic() {
    const topic = pendingBackupTopic;
    if (!topic || disposed) return false;
    const state = machine.read();
    // 로그아웃: 로그인 화면 위에 한 줄. 낱말은 들고 있다가 로그인해 들어오면 그 방을 연다
    if (clientMode() === 'portal') {
      if (!state.accountKey && ['auth', 'error', 'signing-in'].includes(state.phase) && !aloneAskAt) { aloneAskAt = now(); return true; }
      return false;
    }
    if (clientMode() !== 'app' || orbTarget === 'inside' || !state.accountKey) return false;
    // 다른 공간(PULSE · Workspace)을 보는 중이면 솔리오로 돌아온다. 낱말은 들고 있다가 들어온 뒤 연다(카본 workbackup-solio-one-ui-20261127 A7)
    if (space !== 'solio') { enterSpace('solio', { fromSwitch: true }); return true; }
    const r = reads.backup;
    // 답이 아직 없으면 읽기를 부탁하되, 읽기가 거듭 실패하는 동안 그리기 · 읽기가 쉬지 않고 돌지 않게 1초에 한 번까지만(Fable workbackup-solio-one-ui-20261127 상한 밖 P3)
    if (r.account !== state.accountKey || !r.result) {
      if (!r.loading && now() - drainReadAt >= ORB_TIMING.busyRetry) { drainReadAt = now(); syncRead('backup', { anywhere: true }); }
      return false;
    }
    pendingBackupTopic = null;
    aloneAskAt = 0;
    if (r.result.available !== true) { aloneApp = { at: now(), account: state.accountKey }; return true; }
    aloneApp = null;
    if (switchOpen) { switchOpen = false; fanPin = false; }
    if (aside) { aside = null; rooms.close(); }
    // update 낱말은 설정 → 업데이트 줄을 펼쳐 연다. PC 앱과 자동 백업을 한곳에서 올린다(2026-12-07). 열 수 없으면 방 안의 그 화면을 연다
    if (topic === 'update' && inboxSettings('update', { openRow: true })) return true;
    todo.open = false;
    showProgram('backup');
    backupAction('backup-open', topic, { anywhere: true });
    return true;
  }
  /* 백업 방 안 엔진 화면의 자리. 백업 방이 화면에 있는지와 길(← 원클릭 › 이름) 아래 높이만 본체에 보낸다.
     엔진 화면은 본체가 화면을 열었고 호스트와 화면 파일이 준비됐을 때만 띄운다. 길이 서 있지 않으면 띄우지 않는다 */
  function syncBackupDoor(scene) {
    const api = readApi.backup;
    if (!api || typeof api.place !== 'function') return;
    doorScene = scene || null;
    const roomOn = !!scene && !disposed && scene.mode === 'app' && scene.layer === 'app' && space === 'solio' && scene.room?.prog === 'backup' && !aside && !switchOpen && !legacyKind && !todo.open && !inbox.open && !talkAs && !overlayAs && !nativeCovered()
      && busyAction === null && !isHidden() && orbAt === 'home' && orbTarget === 'home' && !!scene.room?.backup?.visible;
    const door = roomOn ? scene.room?.backup?.door : null;
    let top = 0;
    if (door) { let at = null; try { at = view.backupDoorTop?.(); } catch { at = null; } if (Number.isFinite(at)) top = Math.max(0, Math.min(160, Math.round(at))); }
    const next = { shown: roomOn && (!door || top > 0), top };
    const key = JSON.stringify(next);
    if (key === doorSent) return;
    doorSent = key;
    // 본체가 받지 않았으면(토큰 갱신 중 거절, 끊김) 보낸 값을 잊는다. 다음 그리기가 같은 자리를 다시 보낸다(워크플로우 계기판 GA3와 같다)
    const forget = () => { if (doorSent === key) doorSent = ''; };
    try { void Promise.resolve(api.place(next)).then(answer => { if (answer?.ok !== true) forget(); }, forget); } catch { doorSent = ''; }
  }
  /* 워크플로우 방 안 계기판 자리(12-02). 방이 화면에 있는지와 솔리오 머리 줄 아래 높이만 본체에 보낸다. 조건은 백업 방의 자리와 같다.
     다른 프로그램, 펼침, 곁방(설정 따위), 한 번에 처리 카드, PULSE와 Workspace, 옛 화면이 열리거나 창이 가려지면 곧바로 {shown:false}를 보내 계기판이 가리지 않게 한다.
     좁은 창에서 「다음 일」 줄이 창 아래로 내려가 있으면 그 높이(bottom)도 보낸다. 본체가 계기판 자리를 그만큼 줄여 단추를 덮지 않는다(GPT 검수 GA5).
     본체가 자리를 받지 않았으면(거절, 토큰 갱신 중의 SIGN_IN_REQUIRED, 끊김) 보낸 값을 잊는다. 다음 그리기가 같은 자리를 다시 보낸다(GPT 검수 GA3) */
  function syncWorkflowBoardDoor(scene) {
    const api = readApi.workflows;
    if (!api || typeof api.place !== 'function') return;
    boardScene = scene || null;
    const roomOn = !!scene && !disposed && scene.mode === 'app' && scene.layer === 'app' && space === 'solio' && scene.room?.prog === 'workflows' && !aside && !switchOpen && !legacyKind && !todo.open && !inbox.open && !talkAs && !overlayAs && !nativeCovered()
      && busyAction === null && !isHidden() && orbAt === 'home' && orbTarget === 'home' && !!scene.room?.workflows?.visible && scene.room.workflows.tab !== 'map';
    let top = 0, bottom = 0;
    if (roomOn) { let at = null; try { at = view.workflowBoardTop?.(); } catch { at = null; } if (Number.isFinite(at)) top = Math.max(0, Math.min(160, Math.round(at))); }
    if (top > 0) { let low = 0; try { low = view.workflowBoardBottom?.(); } catch { low = 0; } if (Number.isFinite(low)) bottom = Math.max(0, Math.min(160, Math.round(low))); }
    const shown = roomOn && top > 0;
    const next = shown && bottom > 0 ? { shown, top, bottom } : { shown, top: shown ? top : 0 };
    const key = JSON.stringify(next);
    if (key === boardSent) return;
    boardSent = key;
    const forget = () => { if (boardSent === key) boardSent = ''; };
    try { void Promise.resolve(api.place(next)).then(answer => { if (answer?.ok !== true) forget(); }, forget); } catch { boardSent = ''; }
  }

  function onPhaseChange(state, prev) {
    const { phase } = state;
    if (phase === 'welcome') focus('wake');
    else if (phase === 'auth') focus(prev === 'invite' ? 'code' : (state.authStatus === 'unconfigured' ? 'code' : 'signin'));
    else if (phase === 'signing-in') focus('cancel');
    else if (phase === 'workspace') focus('first-name');
    else if (phase === 'error' || phase === 'enter-error') focus('retry');
    else if (phase === 'checking' || phase === 'entering' || phase === 'purpose' || phase === 'entered') focus('root');
    else if (phase === 'invite') focus('cancel');
  }

  /* ── 구의 움직임 ── */
  function queue(job) {
    const gen = orbGen;
    const run = chain.then(() => (disposed || gen !== orbGen ? null : job(gen))).catch(() => null);
    chain = run;
    return run;
  }
  function resetOrbQueue() { orbGen += 1; }
  const current = gen => !disposed && gen === orbGen;

  function moveTo(pose, ms, ease) {
    orbTarget = pose;
    return queue(async gen => {
      await view.move(pose, { ms, ease, face: pose === 'sw' ? switchFace() : null });
      if (!current(gen)) return;
      orbAt = pose;
      render();
    });
  }
  function switchFace() {
    const state = machine.read();
    if (clientMode() === 'portal' && state.phase === 'workspace') {
      const first = state.workspace?.destinations?.map(d => SPACE_OF_DEST[d]).find(Boolean);
      return first || 'solio';
    }
    return space;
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
    const mode = clientMode();
    const want = wantedPose(state, mode);
    if (!want || want === orbTarget) return;
    // 첫 구가 드러나는 중이면 queue가 그 뒤에 움직인다
    const [ms, ease] = moveDuration(orbTarget, want);
    void moveTo(want, ms, ease);
  }

  /* 본체(PC 앱)가 드러남을 정했으면(시작 창이 먼저 그리던 드러남) 그 시각과 종류를 따른다. 없으면 이 화면이 정한다 */
  async function bootInfo() {
    try { const info = await options.orbBoot?.(); return info && Number.isFinite(info.startedAt) ? info : null; } catch { return null; }
  }
  function startIntro() {
    orbTarget = 'rest';
    void queue(async gen => {
      const info = await bootInfo();
      if (!current(gen)) return;
      const kind = info?.kind === 'first' || info?.kind === 'back' ? info.kind : (returning ? 'back' : 'first');
      await view.intro(kind, { delay: ORB_TIMING.introDelay[kind], ms: ORB_TIMING.intro[kind], asleepAt: ORB_TIMING.eyesAsleep[kind], wakeAt: ORB_TIMING.eyesWake[kind], startedAt: info?.startedAt ?? null });
      if (!current(gen)) return;
      introDone = true;
      orbAt = 'rest';
      render();
      scheduleAutoZoom();
    });
  }

  function restoreSettled(state) {
    return !isAuthPendingStatus(state.authStatus) && state.authStatus !== 'signing-in';
  }
  /* 손님에게만 구가 스스로 커진다. 복원 결과가 signed-out · unconfigured · error로 나온 뒤에만 센다 */
  function scheduleAutoZoom() {
    if (disposed || !introDone || autoZoomTimer !== null) return;
    const state = machine.read();
    if (state.phase !== 'welcome' || !restoreSettled(state) || state.authStatus === 'signed-in') return;
    // 움직임 줄이기에서는 기다림도 0.12초로 줄인다(설계 13절, 시안 그대로)
    const wait = hurried ? 0 : prefersReducedMotion() ? Math.min(ORB_TIMING.askWait, 120) : ORB_TIMING.askWait;
    autoZoomTimer = setTimer(() => { autoZoomTimer = null; activateOrb(); }, wait);
  }
  function cancelAutoZoom() { if (autoZoomTimer !== null) { clearTimer(autoZoomTimer); autoZoomTimer = null; } }

  function activateOrb() {
    if (disposed) return;
    cancelAutoZoom();
    const state = machine.read();
    if (state.phase !== 'welcome') return;
    // 복원 결과가 나오기 전에 누르면 커지지 않고 확인 단계(글 없음)에 머문다
    const immediate = isImmediateEntry() || !restoreSettled(state);
    const result = machine.activateOrb({ immediate });
    if (!result.changed) return;
    if (result.shouldStartZoom) { startZoom(); return; }
    render();
    if (result.shouldTriggerEnter) void triggerEnter();
  }

  function startZoom() {
    orbTarget = 'ask';
    render();
    void queue(async gen => {
      await view.move('ask', { ms: ORB_TIMING.zoom, ease: 'ioq' });
      if (!current(gen)) return;
      orbAt = 'ask';
      const result = machine.completeZoom();
      render();
      if (result.shouldTriggerEnter) void triggerEnter();
    });
  }

  function wake() {
    if (disposed) return;
    const state = machine.read();
    if (state.phase !== 'welcome') return;
    hurried = true;
    view.hurryIntro?.();
    if (!restoreSettled(state)) { activateOrb(); return; }
    if (autoZoomTimer !== null) { cancelAutoZoom(); activateOrb(); return; }
    if (introDone) activateOrb();
  }

  /* 구가 그 공간의 자리로 들어가고, 점 로고가 맞춰진 뒤 왼쪽 위의 작은 구가 된다 */
  function enterSpace(target, { fromSwitch = false } = {}) {
    space = SPACE_LABEL[target] ? target : 'solio';
    switchOpen = false;
    legacyKind = null;
    if (aside) { aside = null; rooms.close(); }
    asideBack = null;
    // 솔리오로 들어오면 첫 화면은 오늘이다(12-13 메뉴 정리 1단계). 다른 공간에 다녀와도 오늘로 돌아온다
    if (space === 'solio') { prog = 'oneclick'; todo.open = false; }
    feedback.switch = '';
    const kind = fromSwitch || !freshSignIn ? 'quick' : 'full';
    orbTarget = 'inside';
    render();
    if (space === 'solio') syncReads();
    void queue(async gen => {
      await view.dive(space, kind === 'quick' ? ORB_TIMING.diveQuick : ORB_TIMING.dive);
      if (!current(gen)) return;
      orbAt = 'inside';
      if (navigationHoldActive) { render(); return; } // 목적지가 열릴 때까지 구를 붙잡아 둔다
      await arrive(gen, kind);
    });
  }
  async function arrive(gen, kind) {
    await view.arrive(space, look.signature ? kind : null, { smile: kind === 'full' });
    if (!current(gen)) return;
    orbAt = 'home';
    orbTarget = 'home';
    freshSignIn = false;
    // 계정으로 들어온 회원이면(토큰 갱신 중에 들어와도) 다음에 켤 때 빠른 길을 탄다. 회원 판정과 같은 기준이다
    if (enteredAs === 'signed-in') writeStorage(storage, ORB_RETURNING_KEY, '1');
    focus('here');
    // 뷰가 있는 공간에 도착하면 뷰가 보일 때 자판 초점을 뷰로 보낸다(3단계 설계 검토 R3)
    if (slotOf(space)) embedFocusNext = true;
    render();
    if (space === 'solio') startSolio({ arriving: true });
    // 들어가는 동안 온 「돌아가서 저장」을 이제 잇는다(3단계 화면 Fable F1)
    // 둘 다 한 번만 쓰고 비운다. 트레이 열기는 회원으로 들어왔을 때만 잇는다(손님 PULSE 초대 위에 배정 없음 펼침을 띄우지 않게, 4단계 화면 카본 A2)
    const reveal = pendingReveal, mainOpen = pendingMainOpen;
    pendingReveal = null; pendingMainOpen = null;
    if (reveal) revealSpace(reveal);
    else if (mainOpen && space !== mainOpen && machine.read().accountKey) openFromMain(mainOpen);
  }

  /* ── 실행 번호와 계정 결속(지금 얼굴과 같다) ── */
  function isRunValid(runId, startGen) {
    if (disposed || runId !== asyncSeq) return false;
    const currentGen = machine.read().generation;
    if (startGen !== null && currentGen !== null && currentGen !== startGen) return false;
    return true;
  }
  function isEnterRunValid(runId, startGen, startAccountKey) {
    if (disposed || runId !== asyncSeq) return false;
    const cur = machine.read();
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
    if (disposed || runId !== asyncSeq) return false;
    const cur = machine.read();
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
    if (disposed || runId !== asyncSeq) return false;
    const cur = machine.read();
    if (cur.phase !== 'workspace' || !context.accountKey) return false;
    return cur.workspaceAccountKey === context.accountKey && cur.accountKey === context.accountKey;
  }
  function clearFeedback() { feedback.auth = ''; feedback.note = ''; feedback.inviteError = ''; feedback.inviteStatus = ''; feedback.workspace = ''; }

  function rememberAssigned(destinations, accountKey, check = null) {
    const list = (Array.isArray(destinations) ? destinations : []).map(d => SPACE_OF_DEST[normalizePortalWorkspaceDestination(d)]).filter(Boolean);
    assigned = [...new Set(list)];
    assignedAccount = accountKey || null;
    assignedCheck = accountKey && check && typeof check.status === 'string' ? { status: check.status } : null;
  }

  /* 펼침의 「다시 확인」: 들어온 채로 배정만 다시 읽어 펼침 목록과 까닭을 새로 쓴다. 회사 공간을 열지 않는다(PC 검수 F1) */
  async function recheckSpaces() {
    if (disposed || busyAction !== null || typeof options.onRecheckSpaces !== 'function') return;
    const snap = machine.read();
    if (!snap.accountKey || assignedAccount !== snap.accountKey) return;
    const runId = ++asyncSeq;
    busyAction = 'recheck-spaces';
    feedback.switch = '';
    recheckNote = '';
    render();
    const stillSame = () => !disposed && runId === asyncSeq && machine.read().accountKey === snap.accountKey && machine.read().generation === snap.generation;
    try {
      const result = await options.onRecheckSpaces({ accountKey: snap.accountKey, generation: snap.generation });
      if (!stillSame()) return;
      if (result && result.ok !== false) {
        if (result.assignmentCheck && typeof result.assignmentCheck.status === 'string') {
          // 다 확인되지 않은 답(일부 · 추가 로그인 · 확인 불가)은 이미 아는 공간을 지우지 않는다. 새로 확인된 공간만 더하고 까닭을 바꾼다(카본 A2)
          mergeAssigned(result.destinations, snap.accountKey);
          assignedCheck = { status: result.assignmentCheck.status };
        } else {
          rememberAssigned(result.destinations, snap.accountKey, null);
          recheckNote = '회사 공간 배정을 다시 확인했습니다.';
        }
      }
      else feedback.switch = faceSentence(result?.message) || '회사 공간을 확인하지 못했습니다. 잠시 뒤 다시 시도해 주세요.';
    } catch {
      if (stillSame()) feedback.switch = '회사 공간을 확인하지 못했습니다. 잠시 뒤 다시 시도해 주세요.';
    } finally {
      if (runId === asyncSeq) busyAction = null;
      if (!disposed) render();
    }
  }

  /* 들어간 공간을 이 계정의 배정 기억에 더한다. 「다시 확인」, 호스트의 진입 마침, 로그인한 채 받은 초대로 들어가도
   * 공간 고르기와 「다시 열기」가 그 공간을 안다(검수 A1). 순서는 늘 Workspace, PULSE다 */
  function mergeAssigned(destinations, accountKey) {
    if (!accountKey) return;
    const add = (Array.isArray(destinations) ? destinations : []).map(d => SPACE_OF_DEST[normalizePortalWorkspaceDestination(d)]).filter(Boolean);
    if (!add.length) return;
    const have = new Set([...(assignedAccount === accountKey ? assigned : []), ...add]);
    assigned = ['workspace', 'pulse'].filter(name => have.has(name));
    assignedAccount = accountKey;
  }

  /* 목적지 결과를 받은 뒤 들어간다. 호스트가 열겠다고만 답하면(navigationRequested) 들어간 채로 구를 붙잡아 둔다 */
  function completeEntryWith(result, { fromSwitch = false } = {}) {
    navigationHoldActive = result?.navigationRequested === true;
    const target = SPACE_OF_DEST[normalizePortalWorkspaceDestination(result?.destination)] || 'solio';
    const snap = machine.read();
    mergeAssigned([...(Array.isArray(result?.destinations) ? result.destinations : []), result?.destination], snap.accountKey);
    view.setInviteValue?.('');
    machine.completeEnter();
    enteredAs = enteredKind(snap);
    enterSpace(target, { fromSwitch });
  }

  async function triggerEnter() {
    if (disposed || busyAction !== null) return;
    if (typeof options.onEnter !== 'function') {
      machine.failEnter('들어갈 공간을 여는 동작이 설정되지 않았습니다.');
      render();
      return;
    }
    const snapshotAtStart = machine.read();
    const runId = ++asyncSeq;
    const startGen = snapshotAtStart.generation;
    const startAccountKey = snapshotAtStart.accountKey;
    busyAction = 'enter';
    render();
    let after = null;
    try {
      const result = await options.onEnter({ generation: startGen, accountKey: startAccountKey, state: snapshotAtStart });
      if (!isEnterRunValid(runId, startGen, startAccountKey)) return;
      if (result && result.ok === false) {
        machine.failEnter(trimmed(result.message) || '배정된 공간을 열지 못했습니다. 다시 시도해 주세요.');
      } else if (result && (result.action === 'workspace' || (result.workspace && typeof result.workspace === 'object'))) {
        workspaceNeedsRetry = false;
        clearFeedback();
        const moved = machine.enterToWorkspace(result.workspace || {});
        if (!moved.ok) machine.failEnter('공간 정보를 보이지 못했습니다. 다시 시도해 주세요.');
        else rememberAssigned(moved.state.workspace?.destinations, startAccountKey);
      } else if (result && result.action === 'purpose') {
        workspaceNeedsRetry = false;
        clearFeedback();
        // 호스트는 고르기 화면 없이 솔리오로 보내며 배정된 공간 목록만 넘긴다. 펼침이 그 공간을 안다(유호님 11-21).
        // 조회가 다 확인되지 않았으면 그 까닭도 넘긴다. 펼침이 「다시 확인」을 둔다(PC 검수 F1)
        rememberAssigned(result.destinations || [], startAccountKey, result.assignmentCheck);
        const mode = result.purposeMode === 'existing' ? 'existing' : 'onboarding';
        const moved = machine.enterToPurpose({ mode });
        if (!moved.ok) {
          if (mode === 'existing') machine.failEnter('계정 연결 상태를 확인하지 못했습니다. 다시 시도해 주세요.');
          else after = () => completeEntryWith({});
        } else {
          after = () => runEnterDefault();
        }
      } else {
        workspaceNeedsRetry = false;
        rememberAssigned(result?.destinations || (result?.destination ? [result.destination] : []), startAccountKey);
        after = () => completeEntryWith(result);
      }
    } catch (err) {
      if (!isEnterRunValid(runId, startGen, startAccountKey)) return;
      machine.failEnter(trimmed(err?.userMessage) || '배정된 공간을 불러오지 못했습니다. 네트워크 연결을 확인한 뒤 다시 시도해 주세요.');
    } finally {
      if (runId === asyncSeq) busyAction = null;
    }
    if (disposed) return;
    if (after) after();
    else render();
  }

  /* 고르기 화면 없이 솔리오로 간다. 온보딩이 남은 계정이면 호스트가 not-asked를 남긴다(설계 7절) */
  async function runEnterDefault() {
    if (disposed || busyAction !== null) return;
    const snap = machine.read();
    if (snap.phase !== 'purpose' || snap.purposeOrigin !== 'entering') return;
    const context = buildPurposeContext(snap);
    if (!context.accountKey || context.generation === null || snap.accountKey !== context.accountKey) {
      machine.failEnter('계정 연결 상태를 확인하지 못했습니다. 다시 시도해 주세요.');
      render();
      return;
    }
    const handler = typeof options.onEnterDefault === 'function'
      ? options.onEnterDefault
      : (typeof options.onSelectPurpose === 'function' ? ctx => options.onSelectPurpose('solio', ctx) : null);
    if (!handler) { completeEntryWith({}); return; }
    const runId = ++asyncSeq;
    busyAction = 'purpose';
    render();
    let result;
    try {
      result = await handler(context);
    } catch {
      result = { ok: false, message: '솔리오를 열지 못했습니다. 다시 시도해 주세요.' };
    } finally {
      if (runId === asyncSeq) busyAction = null;
    }
    if (!isPurposeRunValid(runId, context)) { if (!disposed) render(); return; }
    if (result && result.ok === false) {
      machine.failEnter(trimmed(result.message) || '솔리오를 열지 못했습니다. 다시 시도해 주세요.');
      render();
      return;
    }
    completeEntryWith({});
  }

  async function runSelectWorkspace(destination) {
    const dest = normalizePortalWorkspaceDestination(destination);
    if (disposed || busyAction !== null || !dest) return false;
    const snap = machine.read();
    if (snap.phase !== 'workspace' || !snap.workspace?.destinations?.includes(dest)) return false;
    if (!snap.accountKey || snap.generation === null || snap.workspaceAccountKey !== snap.accountKey) {
      feedback.workspace = '계정 연결 상태를 확인하지 못했습니다. 다시 시도해 주세요.';
      render();
      return false;
    }
    if (typeof options.onSelectWorkspace !== 'function') { completeEntryWith({ destination: dest }); return true; }
    clearFeedback();
    const context = buildWorkspaceContext(snap);
    const runId = ++asyncSeq;
    busyAction = 'select-workspace';
    render();
    let after = null;
    try {
      const result = await options.onSelectWorkspace(dest, context);
      if (!isWorkspaceRunValid(runId, context)) return false;
      if (result && result.ok === false) {
        workspaceNeedsRetry = true;
        if (result.workspace && typeof result.workspace === 'object') machine.updateWorkspace(result.workspace, { accountKey: context.accountKey });
        feedback.workspace = faceSentence(result.message) || '고른 공간을 열지 못했습니다. 다시 확인한 뒤 시도해 주세요.';
        return false;
      }
      workspaceNeedsRetry = false;
      after = () => completeEntryWith({ ...result, destination: result?.destination || dest });
      return true;
    } catch {
      if (!isWorkspaceRunValid(runId, context)) return false;
      workspaceNeedsRetry = true;
      feedback.workspace = '고른 공간을 열지 못했습니다. 다시 확인한 뒤 시도해 주세요.';
      return false;
    } finally {
      if (runId === asyncSeq) busyAction = null;
      if (!disposed) { if (after) after(); else render(); }
    }
  }

  async function runRetryWorkspace() {
    if (disposed || busyAction !== null) return false;
    const snap = machine.read();
    if (snap.phase !== 'workspace') return false;
    const handler = typeof options.onRetryWorkspace === 'function' ? options.onRetryWorkspace : options.onEnter;
    if (typeof handler !== 'function') return false;
    if (!snap.accountKey || snap.generation === null || snap.workspaceAccountKey !== snap.accountKey) {
      feedback.workspace = '계정 연결 상태를 확인하지 못했습니다. 다시 시도해 주세요.';
      render();
      return false;
    }
    clearFeedback();
    const context = buildWorkspaceContext(snap);
    const runId = ++asyncSeq;
    busyAction = 'retry-workspace';
    render();
    let after = null;
    try {
      const result = await handler(context);
      if (!isWorkspaceRunValid(runId, context)) return false;
      if (result && result.ok === false) {
        if (result.workspace && typeof result.workspace === 'object') machine.enterToWorkspace(result.workspace);
        feedback.workspace = faceSentence(result.message) || '공간을 다시 확인하지 못했습니다. 잠시 뒤 다시 시도해 주세요.';
        return false;
      }
      if (result && (result.action === 'workspace' || (result.workspace && typeof result.workspace === 'object'))) {
        workspaceNeedsRetry = false;
        const moved = machine.enterToWorkspace(result.workspace || {});
        if (moved.ok) { rememberAssigned(moved.state.workspace?.destinations, context.accountKey); focus('first-name'); }
        return true;
      }
      if (result && result.action === 'purpose') {
        workspaceNeedsRetry = false;
        // 배정 공간이 없다고 확인됐으니 앞에서 기억한 공간을 비운다(첫 진입과 같다, 0.4.95 원천 후보 검수 B5)
        rememberAssigned([], context.accountKey);
        const mode = result.purposeMode === 'existing' ? 'existing' : 'onboarding';
        const moved = machine.workspaceToPurpose({ mode, returnToWorkspace: false });
        if (!moved.ok) {
          if (mode === 'existing') { feedback.workspace = '계정 연결 상태를 확인하지 못했습니다. 다시 시도해 주세요.'; return false; }
          after = () => completeEntryWith({});
        } else {
          after = () => runEnterDefault();
        }
        return true;
      }
      workspaceNeedsRetry = false;
      after = () => completeEntryWith(result);
      return true;
    } catch {
      if (!isWorkspaceRunValid(runId, context)) return false;
      feedback.workspace = '공간을 다시 확인하지 못했습니다. 잠시 뒤 다시 시도해 주세요.';
      return false;
    } finally {
      if (runId === asyncSeq) busyAction = null;
      if (!disposed) { if (after) after(); else render(); }
    }
  }

  async function runContinuePersonal() {
    if (disposed || busyAction !== null) return false;
    const snap = machine.read();
    if (snap.phase !== 'workspace' || snap.workspace?.canContinuePersonal === false) return false;
    if (!snap.accountKey || snap.generation === null || snap.workspaceAccountKey !== snap.accountKey) {
      feedback.workspace = '계정 연결 상태를 확인하지 못했습니다. 다시 시도해 주세요.';
      render();
      return false;
    }
    clearFeedback();
    if (typeof options.onContinuePersonal !== 'function') { completeEntryWith({}); return true; }
    const context = buildWorkspaceContext(snap);
    const runId = ++asyncSeq;
    busyAction = 'continue-personal';
    render();
    let after = null;
    try {
      const result = await options.onContinuePersonal(context);
      if (!isWorkspaceRunValid(runId, context)) return false;
      if (result && result.ok === false) {
        feedback.workspace = faceSentence(result.message) || '솔리오를 열지 못했습니다. 다시 시도해 주세요.';
        return false;
      }
      workspaceNeedsRetry = false;
      if (result && result.action === 'purpose') {
        const mode = result.purposeMode === 'existing' ? 'existing' : 'onboarding';
        const moved = machine.workspaceToPurpose({ mode, returnToWorkspace: false });
        if (!moved.ok) {
          if (mode === 'existing') { feedback.workspace = '계정 연결 상태를 확인하지 못했습니다. 다시 시도해 주세요.'; return false; }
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
      feedback.workspace = '솔리오를 열지 못했습니다. 다시 시도해 주세요.';
      return false;
    } finally {
      if (runId === asyncSeq) busyAction = null;
      if (!disposed) { if (after) after(); else render(); }
    }
  }

  async function runSignIn() {
    if (disposed || busyAction !== null || typeof options.onSignIn !== 'function') return;
    clearFeedback();
    const runId = ++asyncSeq;
    const startGen = machine.read().generation;
    busyAction = 'signin';
    machine.beginSignIn();
    render();
    try {
      // PC 단일 로그인 계약에서는 없는 공급자 인자를 넘기지 않는다
      const result = await options.onSignIn();
      if (!isRunValid(runId, startGen)) return;
      if (result && result.ok === false) {
        machine.receiveAuth({ status: 'signed-out', generation: startGen });
        machine.showAuthPanel();
        if (result.code !== 'AUTH_CANCELLED') feedback.auth = faceSentence(result.message) || '로그인을 시작하지 못했습니다. 다시 시도해 주세요.';
      }
    } catch {
      if (!isRunValid(runId, startGen)) return;
      machine.receiveAuth({ status: 'error', generation: startGen, errorMessage: '로그인 화면을 열지 못했습니다. 잠시 뒤 다시 시도해 주세요.', retryable: false });
    } finally {
      if (runId === asyncSeq) busyAction = null;
      if (!disposed) render();
    }
  }

  /* PC는 가입이 로그인이 아니다. 묻는 화면에 머물고 단추 아래에 한 줄을 둔다(설계 17절 3) */
  async function runSignUp() {
    if (disposed || busyAction !== null || typeof options.onSignUp !== 'function') return;
    clearFeedback();
    const runId = ++asyncSeq;
    const startGen = machine.read().generation;
    busyAction = 'signup';
    render();
    try {
      const result = await options.onSignUp();
      if (!isRunValid(runId, startGen)) return;
      if (result && result.ok === false) feedback.auth = faceSentence(result.message) || '가입 화면을 열지 못했습니다. 잠시 뒤 다시 눌러 주세요.';
      else feedback.note = '브라우저에서 가입한 뒤 「로그인」을 눌러 주세요.';
    } catch {
      if (!isRunValid(runId, startGen)) return;
      feedback.auth = '가입 화면을 열지 못했습니다. 잠시 뒤 다시 눌러 주세요.';
    } finally {
      if (runId === asyncSeq) busyAction = null;
      if (!disposed) render();
    }
  }

  /* 검사 실행 길(설계 11절): 본체가 열어 준 때만 로그인 없이 솔리오까지 간다. 보이는 단추는 없다 */
  async function runQaGuest() {
    if (disposed || busyAction !== null) return false;
    let allowed = false;
    try { allowed = options.allowGuestEntry?.() === true; } catch { allowed = false; }
    if (!allowed || typeof options.onBrowse !== 'function') return false;
    const snap = machine.read();
    if (snap.phase !== 'auth' && snap.phase !== 'error') return false;
    clearFeedback();
    const runId = ++asyncSeq;
    const startGen = snap.generation;
    busyAction = 'browse';
    render();
    let entered = false;
    try {
      const result = await options.onBrowse();
      if (!isRunValid(runId, startGen)) return false;
      if (result && result.ok === false) { feedback.auth = faceSentence(result.message) || '화면을 열지 못했습니다. 다시 눌러 주세요.'; return false; }
      if (result && result.action === 'purpose' && typeof options.onSelectPurpose === 'function') {
        machine.openPurpose({ origin: 'browse' });
        const context = buildPurposeContext(machine.read());
        const chosen = await options.onSelectPurpose('solio', context);
        if (!isPurposeRunValid(runId, context)) return false;
        if (chosen && chosen.ok === false) { machine.closePurpose(); feedback.auth = faceSentence(chosen.message) || '화면을 열지 못했습니다. 다시 눌러 주세요.'; return false; }
      }
      machine.completeBrowse();
      enteredAs = enteredKind(machine.read());
      entered = true;
      return true;
    } catch {
      if (!isRunValid(runId, startGen)) return false;
      if (machine.read().phase === 'purpose') machine.closePurpose();
      feedback.auth = '화면을 열지 못했습니다. 다시 눌러 주세요.';
      return false;
    } finally {
      if (runId === asyncSeq) busyAction = null;
      if (!disposed) { if (entered) enterSpace('solio'); else render(); }
    }
  }

  function isInviteRunValid(runId, startGen, startAccountKey) {
    if (!isRunValid(runId, startGen)) return false;
    const cur = machine.read();
    return cur.phase === 'invite' && cur.accountKey === startAccountKey;
  }

  /* 묻는 화면의 코드 칸에서 낸다. invite 단계로 들어가 그린 뒤에 onInvite를 부른다(설계 6절) */
  async function runInviteSubmit() {
    if (disposed || busyAction !== null || typeof options.onInvite !== 'function') return;
    const snap0 = machine.read();
    if (snap0.phase !== 'auth' && snap0.phase !== 'invite') return;
    feedback.inviteError = '';
    feedback.inviteStatus = '';
    feedback.note = '';
    const rawValue = String(view.getInviteValue?.() ?? '');
    if (!rawValue.trim()) { render(); return; }
    const validated = validatePortalInviteInput(rawValue);
    if (!validated.ok) {
      feedback.note = faceSentence(validated.message);
      focus('code');
      render();
      return;
    }
    if (snap0.phase !== 'invite') machine.openInvite();
    const snapAtStart = machine.read();
    if (snapAtStart.phase !== 'invite') { render(); return; }
    const runId = ++asyncSeq;
    const startGen = snapAtStart.generation;
    const startAccountKey = snapAtStart.accountKey;
    busyAction = 'invite';
    render();
    let after = null;
    try {
      const result = await options.onInvite(validated.value, { kind: validated.kind, pathname: validated.pathname });
      if (!isInviteRunValid(runId, startGen, startAccountKey)) return;
      // 직원 문서가 초대를 받은 뒤 답을 잃었다(HANDOFF_UNCONFIRMED). 그 문서는 Workspace 뷰에 남아 있으니 회원은 Workspace로 데려가 이어 가게 한다(4단계 설계 3.4, 검토 R5)
      if (result && result.ok === false && result.code === 'HANDOFF_UNCONFIRMED' && slotOf('workspace')?.open && (machine.read().authStatus === 'signed-in' || machine.read().accountKey)) {
        view.setInviteValue?.('');
        after = () => completeEntryWith({ destination: '/' });
        return;
      }
      if (result && result.ok === false) {
        if (view.getInviteValue?.() !== rawValue) view.setInviteValue?.(rawValue);
        feedback.inviteError = sanitizeInviteFeedback(result.message, rawValue, validated.value) || '이 초대코드를 확인하지 못했습니다. 받은 코드를 다시 붙여 넣어 주세요.';
        focus('retry');
        return;
      }
      view.setInviteValue?.('');
      const target = SPACE_OF_DEST[normalizePortalWorkspaceDestination(result?.destination)] || null;
      // 토큰을 갱신하는 회원(accountKey는 남고 authStatus만 잠깐 바뀜)도 회원 길로 간다. 손님으로 보면 「PULSE 닫기」가 묻는 화면으로 데려갔다(0.5.2 공개 후보 카본 B1)
      if (result?.keepOpen !== true && (machine.read().authStatus === 'signed-in' || machine.read().accountKey) && target) {
        after = () => completeEntryWith({ destination: result.destination });
        return;
      }
      // 손님의 PULSE 초대는 창 안의 PULSE로 들어간다. 바깥 창이 없으니 들어가지 않으면 PULSE가 보이지 않는다(설계 검토 R1)
      if (result?.keepOpen !== true && target === 'pulse' && embed) {
        after = () => { guestPulse = true; completeEntryWith({ destination: result.destination }); };
        return;
      }
      // 손님의 초대가 받아지면 구 안으로 들어가지 않고 한 줄로 남는다(설계 17절 2)
      feedback.inviteStatus = '초대받은 공간을 열었습니다. 열린 창에서 이어 가 주세요.';
      focus('back');
    } catch {
      if (!isInviteRunValid(runId, startGen, startAccountKey)) return;
      if (view.getInviteValue?.() !== rawValue) view.setInviteValue?.(rawValue);
      feedback.inviteError = '초대코드를 확인하지 못했습니다. 잠시 뒤 다시 넣어 주세요.';
      focus('retry');
    } finally {
      if (runId === asyncSeq) busyAction = null;
      if (!disposed) { if (after) after(); else render(); }
    }
  }

  /* 「취소」, 「다시 시도」, 「돌아가기」. 「다시 시도」는 넣었던 코드를 골라 둔 채 남긴다(설계 17절 4) */
  function closeInvite() {
    if (disposed || machine.read().phase !== 'invite') return;
    const hadBusyInvite = busyAction === 'invite';
    const wasError = Boolean(feedback.inviteError);
    const wasDone = Boolean(feedback.inviteStatus);
    if (hadBusyInvite) { asyncSeq += 1; busyAction = null; }
    feedback.inviteError = '';
    feedback.inviteStatus = '';
    if (wasDone) view.setInviteValue?.('');
    machine.closeInvite();
    if (hadBusyInvite) options.onCancelInvite?.();
    render();
    // 단계가 바뀌며 정한 초점(code) 뒤에 덮어쓴다. 오류 뒤에는 넣었던 코드를 골라 둔다
    focus(wasError ? 'code-select' : 'code');
    render();
  }

  async function runRetryAuth() {
    if (disposed || busyAction !== null || typeof options.onRetry !== 'function') return;
    const runId = ++asyncSeq;
    const startGen = machine.read().generation;
    busyAction = 'retry';
    machine.beginRetryCheck();
    render();
    try {
      const result = await options.onRetry();
      if (!isRunValid(runId, startGen)) return;
      if (result && result.ok === false) {
        machine.receiveAuth({ status: 'error', generation: machine.read().generation, errorMessage: trimmed(result.message) || '저장된 로그인을 다시 확인하지 못했습니다.', retryable: true, immediate: isImmediateEntry() });
      }
    } catch {
      if (!isRunValid(runId, startGen)) return;
      machine.receiveAuth({ status: 'error', generation: machine.read().generation, errorMessage: '네트워크 연결을 확인한 뒤 다시 눌러 주세요.', retryable: true, immediate: isImmediateEntry() });
    } finally {
      if (runId === asyncSeq) busyAction = null;
      if (!disposed) render();
    }
  }

  async function runCancelSignIn() {
    if (disposed || typeof options.onCancelSignIn !== 'function') return;
    const runId = ++asyncSeq;
    busyAction = 'cancel';
    render();
    try {
      await options.onCancelSignIn();
      if (disposed || runId !== asyncSeq) return;
      machine.receiveAuth({ status: 'signed-out', generation: machine.read().generation });
      machine.showAuthPanel();
    } catch {
      // 취소에 실패하면 호스트의 다음 상태 알림을 기다린다
    } finally {
      if (runId === asyncSeq) busyAction = null;
      if (!disposed) render();
    }
  }

  async function runSwitchAccount() {
    if (disposed || busyAction !== null || typeof options.onSwitchAccount !== 'function') return;
    const runId = ++asyncSeq;
    busyAction = 'switch';
    render();
    try {
      await options.onSwitchAccount();
      if (disposed || runId !== asyncSeq) return;
      workspaceNeedsRetry = false;
      leaveToAsk({ status: 'signed-out' });
    } catch {
      // 바꾸지 못하면 지금 화면을 지킨다
    } finally {
      if (runId === asyncSeq) busyAction = null;
      if (!disposed) render();
    }
  }

  /* ── 들어온 뒤 ── */
  /* 구 곁의 펼침을 연다. pin이면 눌러서(자판 포함) 연 것이다. 옛 화면이 열려 있으면 조용히 닫고 방으로 돌아와 고정해 연다(설계 검토 1차 2) */
  function openSwitch({ pin = true } = {}) {
    if (disposed || clientMode() === 'portal' || busyAction !== null) return;
    if (legacyKind) { closeLegacy({ silent: true }); pin = true; }
    if (switchOpen) { if (pin && !fanPin) { fanPin = true; render(); } return; }
    switchOpen = true;
    todayNote = '';
    fanPin = pin;
    feedback.switch = '';
    recheckNote = '';
    render();
  }
  /* 누르면: 닫혀 있으면 고정해 열고, 다가가서 열린 것이면 고정하고, 고정해 둔 것이면 닫는다(시안 toggleFan) */
  function toggleSwitch() {
    if (switchOpen && fanPin && !legacyKind) closeSwitch();
    else openSwitch({ pin: true });
  }
  /* focusHere: Esc로 닫을 때만 초점을 구 단추에 둔다(설계 검토 1차 1). 손이 떠나 닫힐 때는 초점을 옮기지 않는다 */
  function closeSwitch({ focusHere = false, unpinnedOnly = false } = {}) {
    // 다른 공간을 여는 동안에는 닫지 않는다. 닫으면 그 공간의 실패 글이 지금 방에 떴다(0.4.95 원천 후보 검수 D2)
    if (!switchOpen || busyAction === 'open-space') return;
    if (unpinnedOnly && fanPin) return;
    switchOpen = false;
    fanPin = false;
    feedback.switch = '';
    if (focusHere) focus('here');
    // Esc가 아닌 닫기(바깥 누름, 다시 누름, 지금 공간 고르기)는 다시 보이는 PULSE로 초점을 보낸다. Esc는 작은 구에 남는다(2단계 규칙, 설계 검토 R3)
    else if (bandOn()) embedFocusNext = true;
    render();
  }

  async function runOpenSpace(target, { reopen = false } = {}) {
    if (disposed || busyAction !== null) return;
    const dest = DEST_OF_SPACE[target];
    if (!dest || typeof options.onOpenSpace !== 'function') return;
    const snap = machine.read();
    if (!assignedFor(snap).includes(target)) return; // 배정에 없는 곳은 열지 않는다
    const context = { generation: snap.generation, accountKey: snap.accountKey, state: snap };
    const runId = ++asyncSeq;
    busyAction = 'open-space';
    feedback.switch = '';
    render();
    // 창 안의 PULSE가 살아 있거나 손님의 PULSE면 배정을 망으로 다시 묻지 않고 본체의 PULSE 열기(있던 뷰를 다시 씀)로 간다.
    // 겉은 이 계정의 것이다. 계정이 바뀌면 본체가 닫는다(설계 검토 R7)
    const slot = slotOf(target);
    const direct = !!slot && typeof slot.embed.open === 'function' && (slot.open || (target === 'pulse' && guestPulse));
    let result;
    try {
      result = direct ? await slot.embed.open() : await options.onOpenSpace(dest, context);
    } catch {
      result = { ok: false };
    } finally {
      if (runId === asyncSeq) busyAction = null;
    }
    if (disposed || runId !== asyncSeq) return;
    if (machine.read().accountKey !== context.accountKey) { render(); return; }
    if (result && result.ok === false) {
      feedback.switch = faceSentence(result.message) || '그 공간을 열지 못했습니다. 잠시 뒤 다시 시도해 주세요.';
      render();
      return;
    }
    if (reopen && space === target) { render(); return; }
    enterSpace(target, { fromSwitch: true });
  }

  function go(target) {
    if (disposed || busyAction !== null) return;
    if (clientMode() === 'portal') {
      // 진입 공간 고르기의 솔리오는 「솔리오로」(개인 공간으로 이어 가기)와 같다. 배정 공간만 runSelectWorkspace로 연다(0.4.95 원천 후보 검수 B3)
      if (target === 'solio') { if (machine.read().workspace?.canContinuePersonal !== false) void runContinuePersonal(); return; }
      if (DEST_OF_SPACE[target]) void runSelectWorkspace(DEST_OF_SPACE[target]);
      return;
    }
    if (EXTERNAL_SPACES.includes(target) || target === 'path') { return; }
    // 펼침에서 공간을 고르면 열려 있던 방을 닫는다. 지금 공간을 고르면 그 공간의 첫 화면으로 돌아온다
    if (aside) { aside = null; rooms.close(); if (target === space) focus('here'); }
    // 솔리오의 첫 화면은 원클릭 콕핏이다(2026-12-06 2축). 회원이 펼침에서 솔리오를 고르면 콕핏으로 돌아온다
    if (target === space && space === 'solio' && memberShown(machine.read()) && roomGo('oneclick', { keepFocus: true })) { focus('here'); render(); return; }
    if (target === space) { if (switchOpen) closeSwitch(); else render(); return; }
    if (target === 'solio') { enterSpace('solio', { fromSwitch: true }); return; }
    void runOpenSpace(target);
  }

  /* SYNK Calm(2026-12-08): 본체가 띄우는 Calm 전용 창(desktop/src/calm-window.cjs)으로 연다. 계정과 상관없는 창이고 지금 방은 그대로다.
     열지 못하면(인터넷이 끊겼거나 주소가 아직 없을 때) 그 까닭을 펼침에 말한다. 답이 오는 사이 다른 일이 시작됐거나 계정이 바뀌었으면 말하지 않는다 */
  function calmOn() { return typeof options.onOpenCalm === 'function'; }
  function openCalm() {
    if (disposed || !calmOn()) return false;
    // 누를 때의 곁방과 이동 차례도 적는다. 답을 기다리는 사이 곁방을 열고 닫았거나 다른 방으로 갔으면 말하지 않아 곁방과 펼침이 함께 서지 않는다(Fable F3).
    // 곁방 위에서 Ctrl K로 연 경우는 그 곁방 그대로이면 말한다
    const from = { space, account: machine.read().accountKey || null, aside, nav: navSeq };
    void Promise.resolve().then(() => options.onOpenCalm()).catch(() => null).then(result => {
      if (disposed || result?.ok) return;
      const moved = legacyKind !== null || busyAction !== null || signingOut || space !== from.space || (machine.read().accountKey || null) !== from.account
        || aside !== from.aside || navSeq !== from.nav;
      if (moved) return;
      sayInSwitch(faceSentence(result?.message) || 'Calm을 열지 못했습니다. 인터넷 연결을 확인한 뒤 다시 열어 주세요.');
    });
    return true;
  }

  /* PATH는 브라우저로 연다. 펼침을 닫고 지금 공간에 남는다. 열지 못하면 그 까닭을 펼침에 말한다 */
  function openPath() {
    if (disposed || typeof options.onOpenPath !== 'function') return;
    closeSwitch({ focusHere: true });
    const from = { space, account: machine.read().accountKey || null };
    void Promise.resolve().then(() => options.onOpenPath()).catch(() => null).then(result => {
      if (disposed || result?.ok) return;
      // 답이 늦게 오는 사이 사람이 다른 화면을 열었거나 다른 일이 돌거나 계정 · 공간이 바뀌었으면 실패 글을 말하지 않는다. 그 화면은 그대로 두고 펼침도 열지 않는다(PC 0.5.14 Fable F3)
      const moved = legacyKind !== null || aside || busyAction !== null || signingOut || space !== from.space || (machine.read().accountKey || null) !== from.account;
      if (moved) return;
      sayInSwitch('PATH를 브라우저로 열지 못했습니다. 잠시 뒤 다시 눌러 주세요.');
    });
  }

  function openLegacy(kind, extra) {
    if (disposed || typeof options.onOpenLegacy !== 'function' || clientMode() === 'portal') return;
    inboxShut();
    // 먼저 옛 화면 모습(legacy)으로 바꿔 옛 런처의 잠금을 푼 뒤 연다. 그래야 옛 런처가 그 보기 제목으로 초점을 옮긴다(검수 A4)
    const wasSwitch = switchOpen;
    switchOpen = false;
    fanPin = false;
    legacyKind = kind;
    focus('legacy');
    render();
    try { options.onOpenLegacy(kind, extra); } catch { legacyKind = null; switchOpen = wasSwitch; render(); }
  }
  function closeLegacy({ silent = false } = {}) {
    if (!legacyKind) return;
    const kind = legacyKind;
    legacyKind = null;
    try { options.onCloseLegacy?.(kind); } catch { /* 옛 런처의 일이다 */ }
    // 방에서 연 옛 화면(마을 기록)이면 그 방으로 돌아오고, 초점은 옛 화면을 연 단추로 간다(설계 9.1).
    // 옛 내 계정 화면에서 이름 · 로그인한 곳 · 삭제 요청을 바꿨을 수 있어, 내 계정 방으로 돌아오면 조용히 다시 읽는다(검수)
    if (aside === 'account') rooms.reloadAccount?.();
    if (!silent) { focus(aside ? 'legacy-return' : 'here'); render(); }
  }

  /* 방을 연다(설계 9.3). 펼침이 열려 있으면 닫고, 옛 화면이 열려 있으면 조용히 닫는다. 초점은 방 맨 위 문장에 둔다 */
  function openAside(name, { svc = null, parent = null, back = null, row = null } = {}) {
    if (disposed || clientMode() === 'portal' || busyAction !== null || !ASIDE_ROOMS.includes(name)) return;
    navSeq += 1;
    // 내 계정 방은 회원에게만 있다(손님의 펼침에는 「계정」이 없다)
    if (name === 'account' && (!rooms.hasAccount() || !memberShown(machine.read()))) return;
    // 설정 안에서 다른 곁방에 다녀오는 동안에는 「알림함으로 돌아오기」를 잊지 않는다
    const again = inbox.resume && !!parent;
    inboxShut();
    inbox.resume = again;
    // 커뮤니티 방은 곁방 위에 선다. 곁방(머리의 「설정」 따위)을 열면 알림함처럼 커뮤니티를 닫아 곁방을 맨 앞에 세운다(GPT 2차 검수 GA1)
    view?.closeCommunity?.();
    // 카드가 서 있는 동안 펼침에서 방을 열면 카드를 접고 머리 줄의 「다음 일」로 남긴다. 그 방을 닫으면 첫 화면(카드)으로 돌아간다
    if (!parent) asideBack = todo.open || (aside && asideBack === 'todo') ? 'todo' : null;
    todo.open = false;
    switchOpen = false;
    fanPin = false;
    feedback.switch = '';
    if (legacyKind) closeLegacy({ silent: true });
    asideParent = parent && parent.name !== name && ASIDE_ROOMS.includes(parent.name) ? parent : null;
    aside = name;
    rooms.open(name, { svc, back, row });
    // 설정은 업데이트 줄이 자동 백업 새 판을 보이므로 열 때마다 백업 판을 새로 읽는다(먼저 읽기 시작하면 아래 줄의 읽기는 겹치지 않고 비킨다)
    if (name === 'settings') { settingsBackupFeedWait = null; syncRead('backup', { anywhere: true, again: true }); }
    if (name === 'pc' || name === 'settings') { syncRead('backup', { anywhere: true }); syncRead('office', { anywhere: true }); }
    // 다른 방에서 돌아왔으면 방이 그 방을 연 단추에 초점을 둔다(rooms.open의 back). 그 전까지 초점이 숨은 방에 남지 않게만 한다
    focus(back ? 'root' : 'aside');
    render();
  }
  /* 방을 닫으면 있던 방으로 돌아가고, 초점은 방을 연 자리로 간다. 그 자리가 보이지 않으면 구 단추다 */
  function closeAside({ focusBack = true } = {}) {
    if (!aside) return false;
    // 알림함의 「배너와 조용한 시간 설정」으로 연 방이면 닫을 때 알림함으로 돌아온다(그 방 안에서 다른 방에 다녀와도 같다)
    const inboxAgain = inbox.resume && focusBack;
    // 연 방으로 돌아가는 것은 사람이 「돌아가기」 · Esc로 닫을 때뿐이다. 조용히 닫으면(focusBack 거짓) 그대로 닫는다(카본 A2)
    if (focusBack && asideParent && aside !== asideParent.name) { const p = asideParent; asideParent = null; openAside(p.name, { back: { key: p.key, act: p.act } }); inbox.resume = inboxAgain; if (aside === p.name) return true; }
    asideParent = null;
    const back = asideBack;
    asideBack = null;
    aside = null;
    rooms.close();
    // 첫 화면(카드)에서 연 방이면 첫 화면으로 돌아간다. 카드에서 그 방으로 간 일이 남아 있으면 「다음 일」처럼 줄 끝으로 보낸다(todoStart).
    // 초점은 방을 연 자리(없으면 구 단추)로 간다. 카드의 꽉 찬 단추로 보내면 다음 Enter가 그 일을 해 버린다
    inbox.resume = false;
    if (back === 'todo' && focusBack) {
      let started = false;
      if (customAxis) { customNav = true; try { started = todoStartHere({ keepFocus: true }); } finally { customNav = false; } }
      else started = todoStart({ keepFocus: true });
      if (started) { if (inboxAgain && inboxOpen()) return true; focus('aside-return'); render(); return true; }
    }
    // 커스텀 목록 위에서 연 곁방(내 PC 진단 · 설정 · 내 계정)을 닫으면 커스텀 목록의 칸으로 돌아온다
    if (customAxis && prog === 'custom') customActiveKey = 'custom';
    if (space === 'solio' && prog === 'oneclick') refreshAgendaToday();
    if (inboxAgain && inboxOpen()) return true;
    if (focusBack) focus('aside-return');
    render();
    return true;
  }

  function foot(action) {
    if (disposed || busyAction !== null) return;
    // 「계정」은 내 계정 방을, 「설정」은 설정 방을 연다(2단계 둘째 조각 설계 9.3). 설정 방은 손님에게도 있다
    if (action === 'account') { if (rooms.hasAccount()) openAside('account'); else openLegacy('account'); return; }
    if (action === 'settings') { openAside('settings'); return; }
    if (action === 'feedback') { openTalk(); return; }
    if (action === 'books') { openTalk('books'); return; }
    if (action === 'recheck-spaces') { void recheckSpaces(); return; }
    // 손님의 「로그인」은 묻는 화면으로 돌아간다. 살아 있는 손님 PULSE는 「PULSE 닫기」와 같은 문으로 먼저 닫는다.
    // 쓰던 글을 남기면 PULSE에 머문다. 숨은 PULSE를 묻는 화면 뒤에 남기면 「돌아가서 저장」이 돌아올 곳이 없다(카본 A1)
    if (action === 'signin') {
      if (!guestPulse || machine.read().accountKey) return;
      if (embeds.pulse?.open && typeof embed?.close === 'function') { void closeSpace('pulse'); return; }
      guestPulse = false; leaveToAsk({ status: 'signed-out' }); render(); return;
    }
    if (action === 'logout') {
      // 로그아웃 확인(쓰던 글 물음)이 뜨는 동안에는 PULSE 뷰가 그 대화상자를 가리지 않게 숨겨 둔다(설계 검토 R11)
      signingOut = true;
      closeSwitch();
      const done = () => { signingOut = false; if (!disposed) render(); };
      try { void Promise.resolve(options.onSignOut?.()).then(done, done); } catch { done(); /* 옛 런처가 알림으로 알린다 */ }
    }
  }

  /* 들어온 뒤에 로그아웃되거나 계정을 바꾸면 묻는 화면으로 돌아간다(설계 10절) */
  function leaveToAsk(patch) {
    navSeq += 1;
    // 넣다 만 초대 원문은 다음에 앉는 사람에게 보이지 않게 비운다(최종 검수)
    view.setInviteValue?.('');
    resetOrbQueue();
    cancelAutoZoom();
    navigationHoldActive = false;
    workspaceNeedsRetry = false;
    // 미뤄 둔 트레이 열기와 「돌아가서 저장」은 이 계정의 것이다. 다음 로그인이나 다른 계정에서 스스로 열리지 않게 버린다(4단계 화면 Fable F1)
    pendingReveal = null;
    pendingMainOpen = null;
    mainOpenAfterBusy = null;
    switchOpen = false;
    fanPin = false;
    if (legacyKind) closeLegacy({ silent: true });
    aside = null;
    asideBack = null;
    enteredAs = null;
    // 마지막으로 본 사무실 하위 탭도 이 계정의 것이다. 다음 계정의 첫 사무실은 사무실 원클릭이다(GPT 2차 검수 GA7, 설계 0절 P1-1)
    officeLast = 'office-oneclick'; statusLast = '';
    // 내 AI 세팅에서 마지막으로 본 방도 이 계정의 것이다
    designLast = SETUP_FIRST; roomFrom = 'oneclick'; moreRow = ''; designFocus = null; shopReset();
    // 오늘 회차와 열린 시트도 이 계정의 것이다(설계 3-2절, 3-4절)
    todayRun = null; todayNote = ''; bizFrom = 'oneclick';
    // 커스텀 축과 목록도 이 계정의 것이다
    customReset();
    assigned = [];
    assignedAccount = null;
    assignedCheck = null;
    recheckNote = '';
    guestPulse = false;
    stopSolio();
    stopReads();
    prog = 'subs';
    clearFeedback();
    feedback.switch = '';
    writeStorage(storage, ORB_RETURNING_KEY, null);
    // 구는 지금 자리에서 ask로 커진다. 이어지는 render()가 움직임을 줄에 넣는다
    if (orbTarget === 'inside' || orbAt === 'void') orbAt = orbTarget = 'home';
    else orbTarget = orbAt;
    introDone = true;
    return machine.reopenAuth(patch);
  }

  function applyAuthUpdate(patch = {}) {
    if (disposed) return machine.read();
    if (typeof patch.reducedMotion === 'boolean') hostReducedMotion = patch.reducedMotion;
    const before = machine.read();
    const status = patch.status === undefined ? before.authStatus : normalizeAuthStatus(patch.status);

    // 지금 세대보다 낮은 세대의 알림은 들어온 뒤 판정보다 먼저 버린다(최종 검수)
    if (Number.isFinite(patch.generation) && Number.isFinite(before.generation) && patch.generation < before.generation) return before;
    const keyMoved = hearAuthKey(patch);
    // 들어온 뒤의 로그아웃과 계정 바뀜은 단계 기계가 받지 않으므로(406행) 얼굴이 묻는 화면으로 되돌린다
    if (before.phase === 'entered' && enteredAs !== null) {
      const signedOut = status === 'signed-out' || status === 'unconfigured';
      const incomingKey = Object.hasOwn(patch, 'accountKey') ? patch.accountKey : undefined;
      const otherAccount = status === 'signed-in' && (
        enteredAs !== 'signed-in'
        || (incomingKey !== undefined && incomingKey !== null && before.accountKey !== null && incomingKey !== before.accountKey)
      );
      if ((enteredAs === 'signed-in' && signedOut) || otherAccount) {
        if (busyAction !== null) { asyncSeq += 1; busyAction = null; }
        leaveToAsk({ status: signedOut ? status : 'signed-out', generation: patch.generation });
        if (otherAccount) return applyAuthUpdate(patch);
        render();
        return machine.read();
      }
    }

    const authPatch = {
      status: patch.status,
      generation: patch.generation,
      errorMessage: patch.errorMessage,
      retryable: patch.retryable,
      // 복원된 로그인은 구가 커지지 않고 곧장 들어간다(설계 5절 zooming 줄)
      immediate: isImmediateEntry() || (before.phase === 'welcome' && status === 'signed-in'),
    };
    if (Object.hasOwn(patch, 'accountKey')) authPatch.accountKey = patch.accountKey;
    const result = machine.receiveAuth(authPatch);
    if (!result.accepted) { if (keyMoved) render(); return result.state; }
    if (navigationHoldActive && (result.state.phase !== 'entered' || result.accountChanged || result.bindingInvalidated || result.state.authStatus === 'signing-in')) {
      // 들어온 채로 놓으면 붙잡아 둔 구를 도착시킨다. 그냥 끄면 구가 안쪽에 남았다(0.4.95 원천 후보 검수 B6)
      if (result.state.phase === 'entered') releaseNavigationHold();
      navigationHoldActive = false;
    }
    if (result.accountChanged || result.bindingInvalidated || (busyAction === 'invite' && result.state.phase !== 'invite')) {
      const hadBusyInvite = busyAction === 'invite';
      if (result.accountChanged || result.bindingInvalidated) view.setInviteValue?.('');
      workspaceNeedsRetry = false;
      if (busyAction !== null) { asyncSeq += 1; busyAction = null; }
      if (hadBusyInvite) { feedback.inviteError = ''; feedback.inviteStatus = ''; options.onCancelInvite?.(); }
    }
    if (result.shouldStartZoom) { startZoom(); return machine.read(); }
    render();
    scheduleAutoZoom();
    if (result.shouldTriggerEnter && busyAction === null) void triggerEnter();
    // 솔리오에 있는 동안 계정이 돌아왔는데 자료가 그 계정 것이 아니거나, 읽을 수 있게 되었는데 아직 읽지 않았으면 읽는다(다시 검수 -b · -c, 설계 검토 3차)
    const after = machine.read();
    // 로그아웃하거나 계정이 바뀌면 카드에서 누른 시작의 표시를 버린다(-r2 FA1)
    if (backupStartAsk && backupStartAsk.account !== after.accountKey) backupStartAsk = null;
    // 조용한 다시 확인은 계정 장애 한 번에 네 번까지다. 새 장애는 signed-in이던 계정이 우리 확인 밖에서 signed-in을 벗어날 때 시작한다.
    // signed-in 알림으로는 되돌리지 않는다. 알림마다 되돌리면 두 번 거절한 기다림에서 네 번 상한이 풀렸다(다시 검수 -e · -f).
    // 그 밖에 되돌리는 곳은 본체가 읽기를 받아 준 답, 구독 알림, 계정 정리뿐이다
    if (before.authStatus === 'signed-in' && after.authStatus !== 'signed-in' && !sol.authChecking) sol.authChecks = 0;
    if (after.phase === 'entered' && space === 'solio' && memberShown(after)) {
      if (sol.account !== after.accountKey || solioNeedsRead(after)) startSolio();
      else if (solioReadable(after) && sol.rereadAfterAuth && !sol.checking) { sol.rereadAfterAuth = false; void reread(); }
      // 들어올 때 읽을 수 없었던(갱신 중) 방문자 분석과 계정 건강은 읽을 수 있게 되면 한 번 읽는다
      syncReads();
      // 같은 때 거절된 정본과 수집기 판도 한 번 더 읽는다. 오늘 목록에 읽지 못한 곳으로 남지 않게 한다
      if ((before.authStatus !== 'signed-in' || agendaStatus === 'auth') && after.authStatus === 'signed-in') {
        refreshAgendaToday();
        for (const k of ['canon', 'collect', 'money', 'bots', 'calls']) if (extra[k].got === 'failed') void extraRead(k);
      }
    } else {
      // 솔리오 밖에서 계정이 바뀌거나 회원이 아니게 되어도 앞 계정의 답을 남기지 않는다
      const who = memberShown(after) ? after.accountKey : null;
      for (const key of READ_KEYS) if (reads[key].account !== undefined && reads[key].account !== who) stopRead(key);
    }
    return machine.read();
  }

  /* ── 솔리오 첫 화면의 자료(설계 8절) ── */
  function startSolio({ arriving = false } = {}) {
    const state = machine.read();
    // 누구의 자료인지는 회원 판정과 같은 기준이다(다시 검수). 읽는 때는 본체의 관문을 따른다(아래)
    const account = memberShown(state) ? state.accountKey : null;
    if (sol.account !== account) { stopSolio(); sol.account = account; }
    syncReads();
    // 구가 들어가는 동안 사무실 판 읽기가 먼저 끝나 시작한 부서 판 읽기(답장 초안, 조사관 소식)는 바로 위 stopSolio가 지운다.
    // 오늘은 첫 화면부터 그 판을 쓰므로, 이 계정의 사무실 판이 이미 있으면 곧바로 다시 읽는다(같은 판을 이미 읽었으면 deskRead가 그대로 둔다)
    if (account && space === 'solio' && (prog === 'oneclick' || todo.open) && reads.office.account === account && reads.office.result) void deskRead();
    // 원클릭 콕핏 01 · 04 줄이 처음부터 실제 상태를 보이게 PC 진단 · PC 사양 · 업데이트 판을 회원마다 한 번 가볍게 읽어 둔다
    if (account && pcAuditState.account !== account) { void readPcAudit(); rooms.warmCockpit?.(); }
    // 점검실 03 · 04 줄과 사무실 03 줄이 처음부터 실제 상태를 보이게 가벼운 판(메모리 판)을 회원마다 한 번 읽어 둔다. 무거운 점검은 누를 때만 돈다
    if (account && extra.inspect.account !== account) for (const k of ['inspect', 'site', 'card', 'billing', 'canon', 'collect', 'money', 'bots', 'calls']) void extraRead(k);
    if (!subs || !account) { render(); return; }
    if (!sol.unsubscribe && typeof subs.onChanged === 'function') {
      try {
        const off = subs.onChanged(snap => {
          if (disposed || sol.account !== machine.read().accountKey || !snap || snap.ok === false) return;
          acceptSnapshot(snap);
          // 옛 구독 판이나 뒤의 확인으로 새 값이 들어오면 앞의 실패 표시와 기다림을 지운다(검수 A7)
          sol.error = null;
          sol.authChecks = 0;
          if (sol.rereadFailed) {
            const at = sol.snapshot?.check?.at;
            if (at && now() - at <= SIX_HOURS) sol.rereadFailed = false;
          }
          render();
        });
        sol.unsubscribe = typeof off === 'function' ? off : null;
      } catch { sol.unsubscribe = null; }
    }
    // 토큰 갱신이나 오류 중에는 읽지 않고 기다린다. 읽으면 본체가 SIGN_IN_REQUIRED로 거절하고, 그 값이 손님 문장이 됐다(다시 검수 -c).
    // 솔리오에 새로 도착했으면 앞의 읽기 실패가 있어도 한 번 더 읽는다(전과 같다)
    // 갱신 중에 다시 도착해 읽기를 미루면 앞의 읽기 실패를 지운다. 남겨 두면 signed-in이 돌아와도 다시 읽지 않는다(다시 검수 -d)
    if (arriving && !solioReadable(state) && !sol.snapshot && sol.error && sol.error !== 'SIGN_IN_REQUIRED') sol.error = null;
    // 읽지 않을 때도 한 장 그린다. 기다림 문장과 조용한 다시 확인(syncAuthRecheck)이 그리기에서 정해진다
    if (!solioNeedsRead(state, { arriving })) { render(); return; }
    if (sol.error) sol.error = null;
    void loadSolio();
  }
  /* 솔리오 자료를 지금 읽어야 하는가. 들어와 있고, 솔리오에 있고, 회원으로 보이고, 본체가 읽어 줄 때(signed-in)이고, 그 계정의 자료를 맡았고,
   * 자료가 없고, 읽는 중도 예약된 다시 읽기도 없고, 남은 오류가 없거나 본체의 거절뿐일 때다. 깃발을 켜고 끄지 않고 이 물음 하나를
   * 인증 알림 끝과 솔리오 도착에서 계산한다(설계 검토 3차 권고 · P3-1) */
  function solioNeedsRead(state, { arriving = false } = {}) {
    if (state.phase !== 'entered' || space !== 'solio' || !memberShown(state) || !solioReadable(state)) return false;
    if (!subs || sol.account !== state.accountKey || sol.snapshot || sol.loading || sol.timer !== null) return false;
    return arriving || !sol.error || sol.error === 'SIGN_IN_REQUIRED';
  }
  function stopSolio() {
    // 계정이 바뀌거나 로그아웃하면 방의 상태(두 번 누르기, 열린 묶음, 남긴 글)도 모두 지운다
    rooms.reset();
    // 방이 열린 채 계정이 정해지면(솔리오에서 방을 연 뒤 계정 열쇠가 늦게 오는 때) 그 방을 새로 열어 다시 읽는다. 빈 방으로 남기지 않는다(검수)
    if (aside && !disposed) rooms.open(aside);
    // 원클릭 「한 번에 점검」과 PC 진단 판도 앞 계정의 것을 버린다
    sweepStop();
    officeLast = 'office-oneclick'; statusLast = '';
    // 내 AI 세팅의 직전 방도 앞 계정의 것이다. 그 안에서 계정이 바뀌면 새 계정은 사업계획서 정본에서 시작한다
    designLast = SETUP_FIRST; roomFrom = 'oneclick'; moreRow = ''; designFocus = null; shopReset();
    if (DESIGN_AXIS_PROGS.includes(prog)) prog = SETUP_FIRST;
    bizFrom = 'oneclick';
    // 점검실 · 사무실 원클릭이 더 읽은 판(AI 도구와 PC 위생, 사이트 생존, 명세 대조, 결제 비서, 부서 기능)도 앞 계정의 것을 버린다
    extraReset();
    deskReset();
    pcAuditState.seq += 1; pcAuditState.snap = null; pcAuditState.account = undefined;
    sol.seq += 1;
    // 솔리오 회차. 읽기마다 오르는 seq와 달리 로그아웃 · 계정 바뀜으로 솔리오를 닫을 때만 오른다(0.4.95 원천 후보 검수 D3)
    sol.run += 1;
    // 앞 계정의 구독 다시 확인 약속도 버린다. 한 번에 점검의 03이 그 약속을 기다리고 새 계정을 확인하지 않는 일을 막는다(GPT 4차 검수 GA1)
    solCheckWait = null;
    if (sol.timer !== null) { clearTimer(sol.timer); sol.timer = null; }
    if (sol.authTimer !== null) { clearTimer(sol.authTimer); sol.authTimer = null; }
    try { sol.unsubscribe?.(); } catch { /* 무시 */ }
    Object.assign(sol, { account: undefined, snapshot: null, error: null, checking: false, rereadFailed: false, autoDone: false, busyRetried: false, authRetried: false, loading: false, rereadAfterAuth: false, authChecking: false, authChecks: 0, unsubscribe: null, diagMemo: null, briefCache: null });
    // 내 가게 판이 서 있으면 새 계정의 정보를 다시 읽는다. 앞 계정의 읽기 상태를 모두 지운 뒤라 새 읽기가 버려지지 않는다(카본 판 2 B1)
    if (prog === SHOP) shopRead();
  }
  /* ── 솔리오 「방문자 분석」과 「계정 건강」의 자료(사이트방문 설계 6절, 계정건강 PC앱_구현설계 10절) ── */
  // 「다시 불러오기」 표시는 사무실 판과 기능 판 읽기가 모두 멎으면 내린다. 어느 답으로 끝났든(답 없음 · 거절 · 새 판 아님) 같다(Fable r4 FA1)
  function featsSettle() { if (!feats.loading && !reads.office.loading) feats.retry = false; }
  function featsReset() { feats.seq += 1; Object.assign(feats, { account: undefined, from: null, loading: false, list: [], failed: new Set(), wanted: new Map(), retry: false, done: false }); }
  // 기능 카드의 부서가 지금 판에서 줄이 서지 않으면(부서가 없어지거나 이름이 바뀜) 그 카드가 빠진 것은 손님이 끝낸 일이 아니다(Fable FA2)
  function featDeptGone(src, key) {
    const ids = FEATURE_TODO.some(f => f.feature === src) ? feats.wanted.get(src) : null;
    return !!ids && ![...ids].some(id => String(key).startsWith(src + ':' + id + ':'));
  }
  /* 기능 줄이 서는 부서와 기능. 사무실 방의 부서 줄과 같은 조건이다: 이름이 붙는 부서(attaches)이거나 한 번 쓴 부서(tasking.used의 「기능/부서」) */
  function featureWants(res) {
    if (!res || res.ok === false || res.available !== true || !Array.isArray(res.tasking?.tasks)) return [];
    const used = new Set(Array.isArray(res.tasking.used) ? res.tasking.used.filter(x => typeof x === 'string') : []);
    const depts = (Array.isArray(res.departments) ? res.departments : []).filter(d => d && typeof d.id === 'string' && d.id !== SOLIO_SEAT);
    // 솔리오가 정본으로 모은 자리의 새 결과도 할 일 카드로 선다(collectTodoItems). 그 자리에 판이 생긴 뒤에만 실제 부서 뒤에 읽는다(메뉴 정리 2단계 3-8절)
    const seat = FEATURE_TODO.filter(f => used.has(f.feature + '/' + SOLIO_SEAT)).map(f => ({ f, id: SOLIO_SEAT }));
    return [...depts.flatMap(d => FEATURE_TODO.filter(f => f.attaches(d) || used.has(f.feature + '/' + d.id)).map(f => ({ f, id: d.id }))), ...seat];
  }
  /* 새 사무실 판이 오면 그 판의 기능 판을 다시 읽는다. 읽는 동안 판이 또 오면 끝난 뒤 한 번 더 읽고, 늦게 온 답은 그 계정의 그 회차일 때만 받는다 */
  function syncFeatures() {
    const r = reads.office, account = r.account, res = r.result;
    if (feats.account !== account) { featsReset(); feats.account = account; }
    if (!account || !res || feats.loading) return;
    // 「다시 불러오기」로 읽은 사무실 판이 새 판이 아니거나 못 읽었으면 다시 읽기가 끝난 것이다
    if (res === feats.from) { featsSettle(); return; }
    // 사무실 판 읽기가 실패했으면 앞에 읽은 기능 판을 그대로 둔다. 비우면 카드가 빠져 끝낸 일로 잘못 센다(카본 A1)
    if (res.ok === false) { featsSettle(); return; }
    const api = readApi.office, wants = typeof api?.featureSnapshot === 'function' ? featureWants(res) : [];
    feats.from = res;
    feats.wanted = new Map();
    for (const w of wants) feats.wanted.set(w.f.feature, (feats.wanted.get(w.f.feature) || new Set()).add(w.id));
    if (!wants.length) { feats.done = true; feats.retry = false; if (feats.list.length || feats.failed.size) { feats.list = []; feats.failed = new Set(); render(); } return; }
    const my = ++feats.seq;
    feats.loading = true;
    void Promise.all(wants.map(w => Promise.resolve().then(() => api.featureSnapshot(w.f.feature, w.id)).catch(() => null).then(snap => ({ ...w, snap }))))
      .then(got => {
        if (disposed || my !== feats.seq) return;
        feats.loading = false;
        const ok = g => !!g.snap && typeof g.snap === 'object' && g.snap.ok !== false;
        // 다시 읽다 실패한 기능 판은 앞에 읽은 판을 그대로 둔다(사무실 판 읽기와 같은 규칙). 카드가 떴다 사라지지 않게(Fable F1)
        const prev = feats.list;
        feats.list = got.map(g => (ok(g) ? g : prev.find(p => p.f === g.f && p.id === g.id))).filter(Boolean);
        feats.failed = new Set(got.filter(g => !ok(g)).map(g => g.f.feature));
        feats.done = true;
        const again = reads.office.account === account && reads.office.result !== feats.from;
        if (again) syncFeatures(); else featsSettle();
        render();
      });
  }
  function stopRead(key) {
    const r = reads[key];
    r.seq += 1;
    if (r.timer !== null) clearTimer(r.timer);
    Object.assign(r, { account: undefined, result: null, loading: false, forceFeed: false, done: false, retried: false, timer: null, again: false, againAnywhere: false });
    // 그 방이 이 계정에서 사라지면 솔리오의 첫 화면(원클릭 콕핏)으로 돌아간다(2026-12-06 2축)
    if (prog === key) prog = 'oneclick';
    if (key === 'backup') { settingsBackupInstall = null; settingsBackupFeedWait = null; }
    if (key === 'bizplan') bizFocus = null;
    // 사무실 방의 화면 상태(쓰던 이름, 열어 둔 묶음, 늦게 올 답)도 앞 계정의 것을 남기지 않는다
    if (key === 'office') { office.reset(); featsReset(); }
    // 시스템 건강의 확인 중인 되돌리기와 알림 줄도 앞 계정의 것을 남기지 않는다(도는 동작의 늦은 답은 계정을 보고 버린다)
    if (key === 'rsi') rsiResetUi();
  }
  function stopReads() { for (const key of READ_KEYS) stopRead(key); }
  function syncReads(opts) { for (const key of READ_KEYS) syncRead(key, opts); }
  /* 지금 회원의 요약을 읽는다. 솔리오를 열 때 한 번 읽고, again이면 그 프로그램을 열 때 다시 읽는다.
   * 본체는 로그인한 회원에게만 답하고, 볼 계정이 아니면 available:false로 답한다. 방문자 분석은 그때 이 계정을 대기 목록에 남기고(site-visits.cjs),
   * 계정 건강도 그 목록으로 볼 계정을 정한다. 그래서 솔리오를 열 때 방문자 분석을 묻는 호출은 계정 건강과 상관없이 그대로 둔다(계정건강 설계 7절의 전제) */
  /* anywhere: 솔리오 밖에서 연 「이 PC에 맞춘 것」 · 설정 방도 원클릭 · 사무실을 볼 계정인지 알게 한 번 읽는다(Fable 다시 검수 FA2) */
  function syncRead(key, { again = false, anywhere = false, force = false, forceFeed = false } = {}) {
    const r = reads[key], api = readApi[key];
    const state = machine.read();
    const account = memberShown(state) && state.accountKey ? state.accountKey : null;
    if (r.account !== account) { stopRead(key); r.account = account; }
    // 읽는 중에 다시 읽기 부탁이 오면 표시만 남기고, 그 읽기가 끝난 뒤 한 번 더 읽는다(백업 방에서 누른 직후의 다시 읽기가 주기 읽기에 묻히지 않게, Fable 최종 검수 F5)
    if (!force) { if (r.loading && again && anywhere) r.againAnywhere = true; if (r.loading && again) { r.again = true; return; } }
    if (!api || !account || state.phase !== 'entered' || (space !== 'solio' && !anywhere) || !solioReadable(state) || (r.loading && !force)) return Promise.resolve(null);
    if (r.done && !again && !force) return Promise.resolve(r.result);
    const wantForceFeed = key === 'backup' && (forceFeed === true || (r.loading && r.forceFeed === true));
    const my = ++r.seq;
    r.loading = true;
    r.forceFeed = wantForceFeed;
    r.again = false;
    r.againAnywhere = false;
    if (wantForceFeed) render();
    let pending;
    try { pending = Promise.resolve(wantForceFeed ? api.snapshot({ forceFeed: true }) : api.snapshot()); } catch { pending = Promise.resolve(null); }
    return pending.catch(() => null).then(res => {
      if (my === r.seq) { r.loading = false; r.forceFeed = false; if (r.again) { const any = Boolean(r.againAnywhere); r.again = false; r.againAnywhere = false; setTimer(() => { if (!disposed) syncRead(key, { again: true, anywhere: any }); }, 0); } }
      // 늦게 온 답은 그 계정이 지금도 같은 회차일 때만 받는다. 로그아웃 뒤 같은 계정으로 다시 들어와도 앞 회차의 답은 버린다
      if (disposed || my !== r.seq || r.account !== account || machine.read().accountKey !== account) return null;
      r.done = true;
      // 갱신 중이라 본체가 거절한 답은 「볼 수 없음」이 아니다. 앞에 받은 답을 그대로 두고, 받은 답이 없으면 읽을 수 있게 된 뒤 한 번 더 읽는다.
      // 기다리는 동안 이미 읽을 수 있게 되었으면(그때 온 알림은 읽는 중이라 막혔다) 1초쯤 뒤 한 번 더 읽는다(0.4.97 검수 A2).
      // 읽기가 예외로 끝났으면(답 없음) 앞에 받은 답을 지우지 않는다. 줄이 떴다 사라지지 않게 한다(0.4.97 검수 A1).
      // 받은 답이 없으면 읽은 것으로 치지 않는다. 다음 알림이나 솔리오에 다시 올 때 읽고, 1초쯤 뒤 한 번은 스스로 다시 읽는다(0.4.97 최종 검수 F3)
      if (!res || typeof res !== 'object' || (res.ok === false && res.code === 'SIGN_IN_REQUIRED')) {
        if (!r.result) {
          r.done = false;
          if (!r.retried && r.timer === null && solioReadable(machine.read())) { r.retried = true; r.timer = setTimer(() => { r.timer = null; syncRead(key, { anywhere }); }, ORB_TIMING.busyRetry); }
        }
        if (key === 'office') featsSettle();
        render();
        return null;
      }
      r.retried = false;
      r.result = res;
      // 카드에서 시작을 누른 뒤 본체가 방 안 화면을 열었으면 원클릭 방으로 간다(Fable workbackup-solio-one-ui-20261127 F1 · -r2 FA1).
      // 카드에서 누르지 않았으면 열린 화면으로 끌고 가지 않는다(창을 다시 열었을 때, 다른 방에서 글을 쓰는 중, -r2 FA3)
      if (key === 'backup') {
        rooms.observeBackup(res);
        if (['running', 'installing'].includes(res?.update?.phase)) settingsBackupInstall = { account, until: now() + SETTINGS_BACKUP_INSTALL_MS, afterSeq: 0 };
        else if (settingsBackupInstall && settingsBackupInstall.account === account) {
          if (res?.available === false || (res?.engine?.installed === true && !['running', 'installing'].includes(res?.update?.phase) && my > settingsBackupInstall.afterSeq)) settingsBackupInstall = null;
        }
        followBackupStart(res, my);
      }
      if (key === 'office') syncFeatures();
      // 앱을 켠 직후의 사무실 읽기에 합류해 사무실 원클릭이 빈 부서 목록으로 부서 판을 읽지 못했으면, 이 읽기가 끝난 지금 이어서 읽는다(GPT 검수 GA6)
      if (key === 'office' && space === 'solio' && (prog === 'oneclick' || todo.open)) void deskRead();
      render();
      return res;
    });
  }
  /* 오늘 목록이나 처음 안내에서 누른 시작의 표시가 있고 방 안 화면이 열려 있으면(이미 열려 있었어도) 그 방으로 데려간다. 설치가 실패했거나 30분이 지났으면 표시를 버린다.
     설치 실패는 시작이 받아들여진 뒤에 부탁한 읽기(my > ask.seq)의 것만 친다. 실패한 줄에서 「다시 받기」를 누른 직후의 읽기에는 앞 실패가 남아 있다(Fable -r3 FA1) */
  function followBackupStart(res, my) {
    const ask = backupStartAsk;
    if (!ask) return;
    const failed = res?.install?.phase === 'error' && ask.seq !== null && my > ask.seq;
    if (ask.account !== machine.read().accountKey || now() - ask.at > BACKUP_START_FOLLOW || failed) { backupStartAsk = null; return; }
    if (res?.room?.open !== true) return;
    if (followBackupDoor()) backupStartAsk = null;
  }
  /* 그 방으로 데려간다. 처음 안내(일감 겹창)를 보던 중이면 접는다.
     다른 공간이나 펼침이 열려 있으면 데려가지 않고 false(표시는 남아 솔리오로 돌아온 뒤의 답에서 다시 본다) */
  function followBackupDoor() {
    if (disposed || space !== 'solio' || clientMode() !== 'app' || switchOpen) return false;
    todo.open = false;
    if (prog !== 'backup' || aside) showProgram('backup');
    return prog === 'backup' && !aside;
  }
  /* 오브제를 눌렀거나 그 위에 머물렀을 때. 솔리오의 첫 화면에서 회원에게 있는 프로그램만 연다 */
  function showProgram(name) {
    if (space !== 'solio' || clientMode() !== 'app' || switchOpen) return false;
    const state = machine.read();
    const programs = programsFor(state, readScenes(state));
    if (!programs.some(p => p.key === name)) return false;
    inboxShut();
    // 오브제를 누르면 열려 있던 방을 닫는다(시안 1343~1345행)
    const hadAside = aside !== null;
    if (hadAside) { aside = null; rooms.close(); }
    // 돌아가기 단추는 지금 이 자리를 가리킨다. 앞서 더 보기에서 연 방의 자리가 남아 있으면 엉뚱한 곳으로 돌아간다
    if (prog !== name) { roomFrom = fromHere(); shopRoom = ''; }
    if (prog !== name || hadAside) { prog = name; render(); }
    if (READ_PROGRAMS.includes(name)) syncRead(name, { again: true });
    if (name === 'workflows') wfMap.reloadIfFailed?.();
    return true;
  }

  function acceptSnapshot(snap) {
    if (sol.snapshot && typeof snap.seq === 'number' && typeof sol.snapshot.seq === 'number' && snap.seq < sol.snapshot.seq) return;
    sol.snapshot = snap;
    // 로그인 단계가 끝나면 계정 관리 방이 알린다(설계 4.5)
    rooms.observe(snap);
  }
  async function loadSolio() {
    if (!subs) return;
    const my = ++sol.seq;
    const account = sol.account;
    sol.loading = true;
    let res;
    try { res = await subs.snapshot(); } catch { res = { ok: false, code: 'READ_FAILED' }; }
    if (my === sol.seq) sol.loading = false;
    if (disposed || my !== sol.seq || account !== sol.account) return;
    // 본체가 읽기를 받아 주었으면(거절이 아닌 답) 다음 계정 오류 때 다시 네 번 확인할 수 있다
    if (res?.code !== 'SIGN_IN_REQUIRED') sol.authChecks = 0;
    if (res?.code === 'SIGN_IN_REQUIRED') {
      // 본체의 거절은 손님 판정이 아니다(손님 문장은 회원 판정만 정한다). 아직 못 읽은 것으로 남기고, 읽을 수 있게 되면 다시 읽는다(다시 검수 -c).
      // 화면은 signed-in인데 본체가 아직 아니면(알림이 엇갈린 때) 1초쯤 뒤 한 번 더 읽는다. 그래도 거절되면 기다림 문장을 보인다
      const st = machine.read();
      if (solioReadable(st) && memberShown(st) && !sol.authRetried) {
        sol.authRetried = true;
        sol.timer = setTimer(() => { sol.timer = null; void loadSolio(); }, ORB_TIMING.busyRetry);
        return;
      }
      sol.error = 'SIGN_IN_REQUIRED';
      render();
      return;
    }
    if (!res || res.ok === false) {
      // 판 파일을 잠깐 못 읽었으면 1초쯤 뒤에 한 번 스스로 다시 읽는다(설계 검토 2차 2)
      if (res?.code === 'BOARD_BUSY' && !sol.busyRetried) {
        sol.busyRetried = true;
        sol.timer = setTimer(() => { sol.timer = null; void loadSolio(); }, ORB_TIMING.busyRetry);
        return;
      }
      sol.error = res?.code || 'READ_FAILED';
      render();
      return;
    }
    sol.error = null;
    sol.authRetried = false;
    acceptSnapshot(res);
    if (!sol.autoDone && solioTodayNeedsReread(sol.snapshot, now())) {
      sol.autoDone = true;
      void reread();
      return;
    }
    render();
  }
  /* 진행 중인 구독 다시 확인의 약속. 한 번에 점검의 03 단계가 화면에서 먼저 시작한 확인의 끝을 기다린다(GPT 검수 GA5) */
  let solCheckWait = null;
  function reread() {
    if (sol.checking) return solCheckWait || Promise.resolve();
    const p = rereadNow();
    // 다시 확인뿐 아니라 첫 조회 실패 뒤의 복구 조회(loading)도 기다릴 약속으로 남긴다(GPT 3차 검수 GA8)
    if (sol.checking || sol.loading) { solCheckWait = p; p.then(() => { if (solCheckWait === p) solCheckWait = null; }, () => { if (solCheckWait === p) solCheckWait = null; }); }
    return p;
  }
  async function rereadNow() {
    if (!subs || sol.checking) return;
    if (sol.error && sol.error !== 'SIGN_IN_REQUIRED' && !sol.snapshot) {
      // 첫 조회가 실패했으면 다시 읽는다. 한 번에 점검이 그 끝을 보고 판정하게 복구 조회(와 그 안에서 시작된 다시 확인)를 마저 기다려 성패를 돌려준다(GPT 3차 검수 GA8)
      const account = sol.account, my = sol.run;
      sol.error = null; sol.busyRetried = false; render();
      await loadSolio();
      if (sol.checking && solCheckWait) { try { await solCheckWait; } catch { /* 아래에서 판정 */ } }
      if (disposed || account !== sol.account || my !== sol.run) return { ok: false, code: 'STALE' };
      return sol.snapshot && !sol.error ? { ok: true } : { ok: false, code: sol.error || 'READ_FAILED' };
    }
    if (typeof subs.check !== 'function') return;
    const account = sol.account, my = sol.run;
    sol.checking = true;
    sol.rereadFailed = false;
    render();
    let res;
    try { res = await subs.check(); } catch { res = null; }
    // 로그아웃 뒤 같은 계정으로 다시 들어온 새 회차에는 앞 회차의 늦은 답을 넣지 않는다(0.4.95 원천 후보 검수 D3)
    if (disposed || account !== sol.account || my !== sol.run) return;
    sol.checking = false;
    if (res && res.ok !== false) {
      sol.error = null;
      acceptSnapshot(res);
      const at = sol.snapshot?.check?.at;
      sol.rereadFailed = !at || now() - at > SIX_HOURS;
    } else {
      sol.rereadFailed = true;
      // 갱신 중이라 본체가 확인을 거절했으면, 읽을 수 있게 된 뒤 한 번 더 확인한다(설계 검토 3차 시험 길 5)
      if (res?.code === 'SIGN_IN_REQUIRED') sol.rereadAfterAuth = true;
      if (!sol.snapshot) sol.error = res?.code || 'READ_FAILED';
    }
    render();
    // 한 번에 점검의 03 단계가 이 확인의 성패를 본다(GPT 2차 검수 GA2)
    return res && res.ok !== false ? { ok: true } : { ok: false, code: res?.code || 'READ_FAILED' };
  }

  /* 회원 판정은 참인데 계정 연결 오류로 아직 읽을 수 없을 때: 30초마다 네 번까지 조용히 다시 확인한다. 단계와 바쁨 표시는 바꾸지 않는다.
   * 「다시 확인」 단추도 같은 확인을 부른다. 호스트가 결과를 알림으로 보내면 인증 알림 끝에서 읽는다(설계 검토 3차 P2-1) */
  function authWaitingError(state) {
    if (state.phase !== 'entered' || space !== 'solio' || !memberShown(state) || sol.snapshot) return false;
    // 계정 연결 오류이거나, 화면은 signed-in인데 본체가 두 번 거절해 기다리는 때(다시 검수 -d P3)
    return state.authStatus === 'error' || (solioReadable(state) && sol.error === 'SIGN_IN_REQUIRED' && sol.timer === null && !sol.loading);
  }
  async function recheckAuth() {
    if (disposed || sol.authChecking || typeof options.onRetry !== 'function') return;
    const account = sol.account, my = sol.run;
    sol.authChecking = true;
    sol.authChecks += 1;
    render();
    try { await options.onRetry(); } catch { /* 결과는 호스트의 알림으로 온다 */ }
    if (disposed || account !== sol.account || my !== sol.run) return;
    sol.authChecking = false;
    render();
  }
  function syncAuthRecheck(scene) {
    const state = machine.read();
    const want = !disposed && scene.mode === 'app' && scene.layer === 'app' && authWaitingError(state) && !sol.authChecking
      && sol.authChecks < ORB_TIMING.authRecheckTimes && typeof options.onRetry === 'function' && !isHidden();
    if (want && sol.authTimer === null) sol.authTimer = setTimer(() => { sol.authTimer = null; if (authWaitingError(machine.read())) void recheckAuth(); }, ORB_TIMING.authRecheck);
    else if (!want && sol.authTimer !== null) { clearTimer(sol.authTimer); sol.authTimer = null; }
  }

  /* 시각 글은 1분마다 다시 쓴다. 창이 가려진 동안은 쓰지 않는다 */
  function syncClock(scene) {
    // 계정 관리 방의 「HH:MM에 읽음」도 고쳐 쓴다(설계 1.3절)
    const want = !disposed && scene.mode === 'app' && scene.layer === 'app' && (space === 'solio' || aside !== null) && !isHidden();
    if (want && clockTimer === null && typeof setTick === 'function') clockTimer = setTick(() => { if (!isHidden()) { if (agendaStatus !== 'auth' || solioReadable(machine.read())) refreshAgendaToday(); render(); } }, ORB_TIMING.clock);
    else if (!want && clockTimer !== null) { clearTick(clockTimer); clockTimer = null; }
  }

  /* ── 화면이 알리는 것 ── */
  function handle(action, payload) {
    if (disposed) return false;
    const state = machine.read();
    switch (action) {
      case 'wake': wake(); return true;
      case 'signin': if (state.phase === 'auth') void runSignIn(); return true;
      case 'signup': if (state.phase === 'auth') void runSignUp(); return true;
      case 'invite-submit': void runInviteSubmit(); return true;
      case 'invite-input': if (feedback.note && state.phase === 'auth') { feedback.note = ''; render(); } return true;
      case 'close-invite': if (busyAction === null || busyAction === 'invite') closeInvite(); return true;
      case 'cancel-signin': void runCancelSignIn(); return true;
      case 'retry-auth': void runRetryAuth(); return true;
      case 'go-auth':
        if (busyAction !== null) return true;
        clearFeedback(); machine.showAuthPanel(); render(); return true;
      case 'retry-enter': {
        // 계정 전환처럼 다른 동작이 도는 동안에는 받지 않는다. 받으면 단계만 entering으로 넘어가고 진입은 시작되지 않았다(0.4.95 원천 후보 검수 B4)
        if (busyAction !== null) return true;
        const retry = machine.retryEnter();
        render();
        if (retry.shouldTriggerEnter) void triggerEnter();
        return true;
      }
      case 'switch-account':
      case 'workspace-switch-account': void runSwitchAccount(); return true;
      case 'retry-workspace': void runRetryWorkspace(); return true;
      case 'continue-personal': void runContinuePersonal(); return true;
      case 'go': go(payload); return true;
      // 화면 공유 고르기의 답(4단계 4.2). 인자는 목록의 번호다
      case 'share-pick': answerShare(Number.parseInt(String(payload ?? ''), 10)); return true;
      case 'share-cancel': answerShare(null); return true;
      case 'open-switch': toggleSwitch(); return true;
      /* 다가가서 머물면 열리고, 펼침 구역을 벗어나 머물면 닫힌다(고정한 것은 닫지 않는다) */
      case 'fan-near': openSwitch({ pin: false }); return true;
      case 'fan-leave': closeSwitch({ unpinnedOnly: true }); return true;
      case 'close-switch': closeSwitch(); return true;
      case 'foot': foot(payload); return true;
      /* 줄을 누르면 안쪽이 고정된다(화면만의 일). 줄 안쪽의 「계정 관리」와 방 맨 아래의 「계정 관리」 · 「구독 연결하기」는 계정 관리 방을 연다.
       * 이름은 그대로 두고 하는 일만 바꿨다(2단계 둘째 조각 설계 9.3, 설계 검토 D14). 인자는 그 구독 줄의 열쇠다 */
      case 'subs-manage': openAside('manage'); return true;
      case 'connect': openAside('manage', { svc: typeof payload === 'string' && payload ? payload : null }); return true;
      case 'aside-back': closeAside(); return true;
      /* 방 안쪽의 단추. 줄을 열고 접는 일은 화면 안에서 끝나고, 동작만 여기로 온다 */
      case 'room':
        if (clientMode() !== 'app' || !payload || typeof payload !== 'object') return false;
        // 사무실 방의 줄 동작은 office-room.mjs가 받는다. 방을 떠나며 접힌 줄의 알림(row-fold)은 방을 떠난 뒤에 와도 받는다(끝냄을 본 것으로)
        if (payload.room === 'solio-office') {
          if (!['row-open', 'row-fold', 'disarm'].includes(payload.act) && (aside || space !== 'solio' || prog !== 'office')) return false;
          void office.handle(payload);
          return true;
        }
        if (!aside && payload.room !== 'solio') return false;
        // 설정 방의 「이 PC에 맞춘 것 보기」는 PC 판을 연다. 판의 「돌아가기」는 설정 방으로 온다
        if (payload.act === 'pc-open') { if (aside === 'settings') openAside('pc', { parent: { name: 'settings', key: String(payload.key || 'pc'), act: 'pc-open' } }); return true; }
        // 설정 방의 「처음 안내 다시 열기」는 방을 닫고 첫 화면 맨 앞에 처음 안내 카드를 다시 세운다
        if (payload.act === 'firstrun-open') { if (aside === 'settings') firstrunReopen(); return true; }
        if (payload.act === 'motif-open') { if (aside === 'settings') openTalk('motif'); return true; }
        if (payload.act === 'export-open') { if (aside === 'settings') openTalk('export'); return true; }
        void rooms.handle(payload);
        return true;
      case 'open-estimate': {
        if (clientMode() !== 'app' || space !== 'solio' || aside || state.phase !== 'entered' ||
            !memberShown(state) || typeof options.onOpenEstimate !== 'function') return false;
        const account = state.accountKey;
        void Promise.resolve().then(() => options.onOpenEstimate()).catch(() => null).then(result => {
          if (machine.read().accountKey !== account) return;
          const message = result?.ok ? '' : '견적 비서를 열지 못했어요.';
          if (estimateError !== message) { estimateError = message; render(); }
        });
        return true;
      }
      case 'reread': void reread(); return true;
      case 'prog': todo.open = false; return showProgram(payload);
      // 창 크기가 바뀌어 머리 줄 아래 높이가 달라졌다(화면의 ResizeObserver). 마지막 장면으로 계기판 자리를 다시 잰다
      case 'workflow-board-place': syncWorkflowBoardDoor(boardScene); return true;
      // 백업 방 길이 처음 서거나 창 크기가 바뀌었다. 마지막 장면으로 엔진 화면 자리를 다시 잰다
      case 'backup-door-place': syncBackupDoor(doorScene); return true;
      // 팔레트 · 커뮤니티가 열리거나 닫혔다(화면이 알린다). 마지막 장면으로 네이티브 화면 자리를 다시 보낸다. 닫히면 곧바로 제자리로 돌아온다(GPT 검수 GA3)
      case 'native-cover': syncBackupDoor(doorScene); syncWorkflowBoardDoor(boardScene); return true;
      // 「한 번에 처리」(docs/디자인/솔리오_한번에처리_20261124/README.md 5절)
      case 'todo-start': return todoStart();
      case 'bizplan-back': return bizplanBack();
      case 'feedback-closed': return talkShut();
      // SYNK 서재의 「AI 직원에게 바로 실행」: 사무실을 쓸 수 있으면 서재를 닫고 「사무실」 입력칸에 레시피를 채운다
      case 'books-run-recipe': return booksRunRecipe(payload);
      // 솔리오 치프의 결과 한 장에서 산출물 방으로 간다: 창을 닫고 그 부서의 기능 방을 연다
      case 'chief-navigate': {
        const cap = payload && typeof payload.capability === 'string' ? payload.capability : '';
        const dept = payload && typeof payload.departmentId === 'string' ? payload.departmentId : '';
        if (!/^[a-z][a-z0-9-]{1,31}$/.test(cap) || !dept) return false;
        // 방을 실제로 연 뒤에만 치프 창을 닫는다. 못 열었으면 뒤 화면과 창을 그대로 두고 거짓을 돌려준다(치프 화면은 열었을 때만 열람으로 센다: GA6 · 카본 A2)
        return openChiefFeature(cap, dept);
      }
      // 「처음 안내」 카드(solio-firstrun.mjs): 단추의 낱말과 끌어 놓은 계획서 파일
      case 'firstrun': return firstrunAct(payload);
      case 'firstrun-drop': return payload && typeof payload.length === 'number' && payload.length > 0 ? firstrunPlan(payload) : false;
      // 「알림함」(solio-inbox.mjs): 머리 오른쪽 단추, 알림함 안의 단추와 줄
      case 'inbox': return inboxAct(typeof payload === 'string' ? payload : '');
      // 「SOLIO ⌄」 펼침의 방 목록과 머리의 「일감 · 사무실」 젤리 홈(솔리오_첫화면_20261201)
      case 'room-go': return roomGo(typeof payload === 'string' ? payload : '');
      // 사무실 하위 탭 줄: 누른 탭에 초점을 그대로 둔다(머리 젤리 탭과 같다). 자판으로 옆 탭을 옮겨 다닐 수 있게 한다
      // 하위 탭 줄(두 축). 점검실의 내 PC 진단은 닫으면 점검실 원클릭으로 돌아온다(설계 0절 P1-3)
      // 커스텀 축의 하위 탭 줄은 고른 항목을 커스텀 안에서 연다
      // 머리의 탭 셋과 Ctrl 1, 2, 3
      case 'place': return placeGo(payload);
      // 내 가게의 단추(고치기, 보기, 열기, 더 손보기의 줄)
      case 'shop': return shopAct(payload);
      // 머리 아래 한 줄의 돌아가기(한 목록 설계 4절): 자리 셋, 처음 안내, 그리고 위에 뜬 것이면 바로 밑(over). over는 Esc와 같은 길이다
      case 'subnav': {
        if (typeof payload !== 'string') return false;
        if (payload === 'firstrun') return bizplanBack();
        if (payload === 'over') return inbox.open ? inboxBack() : closeAside();
        if (payload === 'community') return view?.leaveCommunity?.() === true;
        if (payload === 'oneclick' || payload === 'more' || payload === 'setup') return roomGo(payload);
        if (SETUP_WINDOWS.includes(payload)) return roomGo(payload);
        return CHECKUP_AXIS_PROGS.includes(payload) || OFFICE_AXIS_PROGS.includes(axisRoomOf(payload)) || DESIGN_AXIS_PROGS.includes(payload) ? roomGo(payload, { keepFocus: true, checkup: payload === 'pc' }) : false;
      }
      // 현황의 칸 줄: 누른 칸에 초점을 그대로 둔다
      case 'status-cell': return statusGo(typeof payload === 'string' ? payload : '');
      case 'workflow-map': return workflowMapAct(payload);
      case 'feature-tour': return featureTourAct(payload);
      case 'seg': return segGo(payload);
      // 머리 오른쪽 위 「설정」: 열려 있으면 닫아 원래 방으로 돌아가고, 아니면 연다
      // 커뮤니티가 열려 있으면 openAside가 닫고 설정을 맨 앞에 세운다(알림함과 같다, GPT 2차 검수 GA1)
      // 알림함이나 커뮤니티가 설정 위에 떠 있으면 설정을 닫지 않고 앞으로 꺼낸다(GPT 3차 검수 GA1)
      // 그때 설정을 다시 열지 않고 위의 것만 닫는다. 다시 열면 「알림함으로 돌아오기」와 돌아갈 곳을 잃는다(GPT 4차 검수 GA4)
      case 'settings-toggle': {
        if (aside !== 'settings') return roomGo('settings');
        if (!inbox.open && !communityOpenNow()) { closeAside(); return true; }
        const again = inbox.resume;
        inboxShut();
        inbox.resume = again;
        view?.closeCommunity?.();
        focus('aside');
        render();
        return true;
      }
      // 오늘의 주 단추 「지금 점검하기」. 옛 두 콕핏의 이름(checkup · office)이 와도 오늘 회차를 돌린다(설계 3-2절)
      case 'oneclick-sweep': return runTodaySweep();
      // 더 보기의 줄
      case 'more': return moreAct(typeof payload === 'string' ? payload : '');
      // 오늘 줄의 여는 곳과 그 자리 단추. 한 목록 조정기가 부르는 처리기와 같은 길이다(run.open, run.fix)
      case 'today-run': return todayRunAct(payload);
      case 'today-fix': return todayFixAct(payload);
      // 오늘 한 목록(solio-today-list-view.mjs)이 보내는 단추 열쇠, 칸, 키, 폭
      case 'today-list': return listCtl.handle(payload);
      case 'office': return officeHandle(payload);
      // AI 도구 연결 상태 줄의 「다시 확인」(구독과 정산, 협업 흐름)
      case 'runtime-check': return inspectApi ? (void inspectRun('ai-runtime'), render(), true) : false;
      // 원클릭 허브와 Ctrl+K 팔레트의 실행(solio-oneclick-hub.mjs의 run)
      case 'oneclick-run': return oneclickRun(payload);
      // 커스텀 목록 화면(solio-custom-menu-view.mjs)의 단추
      case 'custom-menu': return customMenuAct(payload);
      case 'community-open-office': return communityOpenOffice(payload);
      case 'oneclick-dept': { const id = typeof payload === 'string' ? payload : ''; if (ocDept === id) return true; ocDept = id || null; render(); return true; }
      case 'backup-start': case 'backup-open': case 'backup-dismiss': case 'backup-oneclick': case 'backup-update': case 'backup-window': case 'backup-view-close': return backupAction(action, typeof payload === 'string' ? payload : '');
      case 'backup-alone': return backupAlone();
      // 백업 방의 「업데이트 보기」: 설정 → 업데이트 줄을 펼쳐 연다(2026-12-07 통합 업데이트)
      case 'open-settings-update': return inboxSettings('update', { openRow: true });
      // 솔리오 「시스템 건강」(12-02). 인자는 결정(「제안번호|결정」)이나 되돌릴 커밋이다
      case 'rsi-refresh': case 'rsi-pause': case 'rsi-resume': case 'rsi-decide': case 'rsi-revert': return rsiAction(action, typeof payload === 'string' ? payload : '');
      // 화면이 Esc로 펼친 줄을 접을 때 알린다. 한 번 누른 「되돌리기」도 함께 거두어, 같은 줄을 곧바로 다시 열어도 두 번 눌러야 한다
      case 'rsi-disarm': if (rsi.armed) { rsi.armed = null; render(); return true; } return false;
      case 'recheck-auth': void recheckAuth(); return true;
      case 'reopen-space': void runOpenSpace(space, { reopen: true }); return true;
      case 'room-solio': go('solio'); return true;
      case 'band-f6': if (!embedVisible()) return false; void Promise.resolve(slotOf(space)?.embed.focus?.()).catch(() => {}); return true;
      case 'pulse-close': case 'band-close': void closeSpace(space); return true;
      case 'legacy-back': closeLegacy(); return true;
      case 'qa-guest': void runQaGuest(); return true;
      case 'pageshow': if (payload === true) releaseNavigationHold(); return true;
      case 'visible':
        if (!isHidden()) {
          if (agendaStatus !== 'auth' || solioReadable(machine.read())) refreshAgendaToday();
          // 창이 숨어 있던 사이 끝난 백업 피드·설치 결과를 복원 즉시 읽고, 아직 진행 중이면 새 60초 가시 창을 연다(설계 검토 A-1 · r3 GA1 · GA3)
          // 설정 방을 닫았어도 한 번에 업데이트가 도는 중이면 같이 읽는다(Fable solio-unified-update-v4-20261207 F2)
          if (aside === 'settings' || rooms.unifiedUpdating() === true) { settingsBackupFeedWait = null; syncRead('backup', { anywhere: true, again: true }); }
          render();
        }
        return true;
      // 창이 가려지면 설정 백업 폴링을 즉시 거둔다(설계 검토 A-1 · A-3)
      case 'hidden': syncOffice(null); settingsBackupFeedWait = null; syncBackupPoll(false, false); return true;
      case 'escape': return escape();
      default: return false;
    }
  }

  function escape() {
    const state = machine.read();
    const mode = clientMode();
    // 화면 공유 고르기가 서 있으면 Esc는 고르지 않음이다(4단계 6.4)
    if (share && mode === 'app') { answerShare(null); return true; }
    if (mode === 'portal') {
      if (state.phase === 'invite' && (busyAction === null || busyAction === 'invite')) { closeInvite(); return true; }
      if (busyAction !== null && busyAction !== 'signin') return false;
      if (state.phase === 'signing-in') { void runCancelSignIn(); return true; }
      if (state.phase === 'workspace' && state.workspace?.canContinuePersonal !== false) { void runContinuePersonal(); return true; }
      return false;
    }
    if (switchOpen) { closeSwitch({ focusHere: true }); return true; }
    if (legacyKind) { closeLegacy(); return true; }
    // 알림함은 지금 방 위에 선다. 그 뒤 방의 것(되돌리기, 곁방, 처음 안내)보다 먼저 닫는다
    if (inbox.open && space === 'solio') return inboxBack();
    // 시스템 건강에서 한 번 누른 「되돌리기」는 Esc로 거둔다
    if (rsi.armed && space === 'solio' && prog === 'rsi' && !aside) { rsi.armed = null; render(); return true; }
    if (aside) { closeAside(); return true; }
    // 처음 안내의 「바꾸기」가 열려 있으면 Esc는 그것만 접는다(카드는 그대로 선다)
    if (fr.change && todo.open && space === 'solio') { fr.change = false; render(); return true; }
    // 처음 안내는 오늘 위에 선 한 장이다(한 목록 설계 3-7). Esc는 오늘로 돌아간다. 고르던 값은 남아 다시 열면 그대로다
    if (todo.open && space === 'solio') {
      if (fr.saving || firstrunClose()) return true;
      firstrunLeave();
      render();
      return true;
    }
    return false;
  }

  function releaseNavigationHold() {
    if (disposed || !navigationHoldActive) return false;
    navigationHoldActive = false;
    if (orbAt === 'inside') {
      const kind = freshSignIn ? 'full' : 'quick';
      render();
      void queue(gen => arrive(gen, kind));
    } else {
      render();
    }
    return true;
  }

  function start() {
    startIntro();
    applyAuthUpdate(options.initialState || { status: 'restoring' });
    // 첫 열쇠. 그사이 계정 알림으로 열쇠를 들었으면 그것이 더 새것이라 버린다
    if (typeof options.authKeyRead === 'function') {
      void Promise.resolve().then(() => options.authKeyRead()).then(first => { if (!disposed && !authKeyHeard && first && hearAuthKey({ authKey: first.authKey, disabledProducts: first.disabledProducts })) render(); }, () => {});
    }
    relayUi.start();
  }

  const api = {
    setState(patch = {}) { return applyAuthUpdate(patch); },
    getState() { return machine.read(); },
    isActive() { return !disposed && (machine.read().active || navigationHoldActive); },
    shouldBlockShortcuts() { return !disposed && (machine.read().blockShortcuts || navigationHoldActive); },
    releaseNavigationHold,
    setWorkspaceState(workspacePatch = {}, guard = {}) {
      if (disposed) return { ok: false, changed: false, state: machine.read() };
      const updated = machine.updateWorkspace(workspacePatch, guard);
      if (!updated.ok) return updated;
      workspaceNeedsRetry = false;
      feedback.workspace = '';
      rememberAssigned(updated.state.workspace?.destinations, updated.state.accountKey);
      render();
      return updated;
    },
    // 호스트가 브라우저 로그인 실패 까닭을 알릴 때 쓴다. 묻는 화면에 있을 때만 받는다
    showAuthFeedback(message) {
      if (disposed) return false;
      const text = faceSentence(message);
      if (!text || machine.read().phase !== 'auth') return false;
      feedback.auth = text;
      render();
      return true;
    },
    completeWorkspaceEntry({ action = 'entered', purposeMode, accountKey, navigationRequested = false, destination } = {}) {
      if (disposed) return { ok: false, state: machine.read() };
      const snap = machine.read();
      if (snap.phase !== 'workspace' && snap.phase !== 'entering') return { ok: false, state: snap };
      if (accountKey !== undefined && snap.accountKey !== accountKey) return { ok: false, state: snap };
      if (snap.phase === 'workspace' && snap.workspaceAccountKey !== snap.accountKey) return { ok: false, state: snap };
      if (busyAction !== null) { asyncSeq += 1; busyAction = null; }
      workspaceNeedsRetry = false;
      clearFeedback();
      if (action === 'purpose') {
        rememberAssigned([], snap.accountKey);
        const mode = purposeMode === 'existing' ? 'existing' : 'onboarding';
        const moved = snap.phase === 'workspace'
          ? machine.workspaceToPurpose({ mode, returnToWorkspace: false })
          : machine.enterToPurpose({ mode });
        if (!moved.ok) {
          if (mode === 'existing') { render(); return { ok: false, state: machine.read() }; }
          completeEntryWith({});
        } else {
          void runEnterDefault();
        }
      } else {
        completeEntryWith({ navigationRequested, destination });
      }
      return { ok: true, state: machine.read() };
    },
    openPurposePicker() { return false; },
    closePurposePicker() { return Promise.resolve(false); },
    reopenAuth(patch = {}) {
      if (disposed) return machine.read();
      const hadBusyInvite = busyAction === 'invite';
      asyncSeq += 1;
      busyAction = null;
      view.setInviteValue?.('');
      if (hadBusyInvite) options.onCancelInvite?.();
      const next = leaveToAsk(patch);
      render();
      return next;
    },
    clientMode,
    isClientShown() { const mode = clientMode(); return mode === 'app' || mode === 'legacy' || mode === 'portal'; },
    handle,
    scene: buildScene,
    dispose() {
      if (disposed) return;
      const hadBusyInvite = busyAction === 'invite';
      disposed = true;
      talkAs = ''; talkKey = null; overlayAs = ''; overlayKey = null;
      productRooms.closeAll(); relayUi.dispose();
      navigationHoldActive = false;
      asyncSeq += 1;
      busyAction = null;
      orbGen += 1;
      cancelAutoZoom();
      resetAgenda(null);
      try { agendaChangeOff?.(); } catch { /* 무시 */ }
      stopSolio();
      stopReads();
      listCtl.dispose();
      planCtl.dispose();
      handCtl.dispose();
      try { handPlanOff?.(); } catch { /* 이미 닫힌 다리다 */ }
      aside = null;
      if (clockTimer !== null) { clearTick(clockTimer); clockTimer = null; }
      if (schedTimer !== null) { clearTick(schedTimer); schedTimer = null; }
      if (schedSoonTimer !== null) { clearTimer(schedSoonTimer); schedSoonTimer = null; }
      if (officeTimer !== null) { clearTimer(officeTimer); officeTimer = null; }
      if (backupPoll !== null) { clearTick(backupPoll); backupPoll = null; backupPollMs = 0; }
      if (rsi.timer !== null) { clearTimer(rsi.timer); rsi.timer = null; }
      if (officeWatching) { officeWatching = false; try { void Promise.resolve(readApi.office?.watch?.(false)).catch(() => {}); } catch { /* 본체의 일이다 */ } }
      if (officeClock !== null) { clearTick(officeClock); officeClock = null; }
      if (officePoll !== null) { clearTick(officePoll); officePoll = null; }
      if (officeChange !== null) { clearTimer(officeChange); officeChange = null; }
      try { officeOff?.(); } catch { /* 무시 */ }
      officeOff = null;
      try { rulesOff?.(); } catch { /* 무시 */ }
      rulesOff = null;
      tour.dispose(); wfMap.dispose();
      try { pcAuditState.off?.(); } catch { /* 무시 */ }
      for (const k of Object.keys(extraOffs)) { try { extraOffs[k]?.(); } catch { /* 무시 */ } delete extraOffs[k]; }
      pcAuditState.off = null;
      if (hadBusyInvite) options.onCancelInvite?.();
      // 얼굴이 없어지면 PULSE 뷰를 숨긴다(본체도 화면 문서가 바뀌면 숨긴다). 뷰와 쓰던 글은 본체에 그대로 산다
      for (const slot of Object.values(embeds)) { try { void Promise.resolve(slot.embed.place({ visible: false, top: PULSE_BAND })).catch(() => {}); } catch { /* 본체의 일이다 */ } }
      // 워크플로우 계기판 자리도 숨긴다. 자리와 캐시는 본체가 계정 알림에 맞춰 정리한다
      if (boardSent !== JSON.stringify({ shown: false, top: 0 })) { try { void Promise.resolve(readApi.workflows?.place?.({ shown: false, top: 0 })).catch(() => {}); } catch { /* 본체의 일이다 */ } }
      boardSent = ''; boardScene = null; doorScene = null;
      if (share) { const asked = share; share = null; try { void Promise.resolve(slotOf('workspace')?.embed.answerShare?.({ id: asked.id, pick: null })).catch(() => {}); } catch { /* 본체가 시간으로 거절한다 */ } }
      for (const off of embedOff.splice(0)) { try { off(); } catch { /* 무시 */ } }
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
  const view = createOrbFaceView(root, {
    options,
    look: { ...ORB_LOOK, ...(options.look && typeof options.look === 'object' ? options.look : {}) },
    onAction: (action, payload) => controller?.handle(action, payload) ?? false,
    getMode: () => controller?.clientMode() ?? 'portal',
    getReducedMotion: () => { try { return options.getReducedMotion?.() === true; } catch { return false; } },
  });
  let storage = null;
  try { storage = root.ownerDocument?.defaultView?.localStorage ?? null; } catch { storage = null; }
  controller = createOrbFaceController({ view, options, env: { storage } });
  return controller;
}
