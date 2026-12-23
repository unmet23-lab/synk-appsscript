// 검정 구 컨트롤러가 함께 쓰는 상수와 상태 없는 글 함수. 바깥에는 ../orb-face.mjs가 그대로 다시 내보낸다.
import { normalizePortalWorkspaceState } from '../portal-entry-state.mjs';
import { siteVisitsView, SITE_VISITS_NAME } from '../site-visits-model.mjs';
import { snsHealthView, SNS_HEALTH_NAME } from '../sns-health-model.mjs';
import { workflowBoardView, WORKFLOW_BOARD_NAME } from '../workflow-board-model.mjs';
import { solioBackupView, SOLIO_BACKUP_NAME } from '../solio-backup-model.mjs';
import { rsiHealthView, RSI_HEALTH_NAME } from '../rsi-health-model.mjs';
import { OFFICE_NAME } from '../office-room.mjs';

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
export const READ_PROGRAMS = Object.freeze(['visits', 'health', 'backup', 'office', 'workflows', 'rsi']);
export const READ_VIEW = Object.freeze({ visits: siteVisitsView, health: snsHealthView, backup: solioBackupView, workflows: workflowBoardView, rsi: rsiHealthView });
/* 읽기 프로그램에 더해 같은 길(계정마다 · 늦은 답 버림)로 읽는 판. 사업계획서 원클릭 판은 오브제가 아니라 「한 번에 처리」 줄과 「SOLIO ⌄」의 방에 쓴다 */
export const READ_KEYS = Object.freeze([...READ_PROGRAMS, 'bizplan']);
/* 사업계획서 판이 이 계정에 없다는 답(본체 main.cjs solioBizplanCall, 방 solio-bizplan-room.mjs). 못 읽음이 아니라 없는 방으로 센다 */
export const BIZPLAN_NONE = Object.freeze(['NOT_ALLOWED', 'LAUNCHER_ONLY', 'NOT_AVAILABLE']);
/* 백업 방이 보이는 동안 다시 읽는 간격(ms). 설치가 도는 동안은 짧게, 아니면 엔진이 상태를 쓰는 주기에 맞춘다 */
export const BACKUP_POLL = Object.freeze({ busy: 2000, idle: 15000 });
/* 카드에서 누른 시작을 따라가는 시간(ms). 받기 · 관리자 확인 · 설치를 넉넉히 덮고, 그 뒤 열린 화면으로는 끌고 가지 않는다 */
export const BACKUP_START_FOLLOW = 30 * 60000;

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

export const SPACE_OF_DEST = Object.freeze({ '/': 'workspace', '/pulse-app/': 'pulse' });
export const DEST_OF_SPACE = Object.freeze({ workspace: '/', pulse: '/pulse-app/' });
export const SPACE_LABEL = Object.freeze({ solio: 'SOLIO', workspace: 'WORKSPACE', pulse: 'PULSE' });
export const SPACE_DESC = Object.freeze({ solio: '혼자 하는 사업의 도구', workspace: '팀이 함께 일하는 곳', pulse: '고객과 함께 만드는 곳' });
/* 2026-12-08 유호님 확정(A1): 일반 솔리오 고객의 공간 메뉴에는 SOLIO만 두고 PATH 외부 링크는 웹(synk.im) 안내로 분리한다.
 * WORKSPACE와 PULSE는 해당 SYNK ID에 실제 권한·초대가 배정된 계정에만 기존처럼 노출한다 */
export const EXTERNAL_SPACES = Object.freeze([]);
/* 띠의 닫기 글에 쓰는 공간 이름(「PULSE 닫기」, 「Workspace 닫기」) */
export const SPACE_NAME = Object.freeze({ workspace: 'Workspace', pulse: 'PULSE' });
export const SPACE_ROOM = Object.freeze({
  // Workspace도 창 안에서 열린다(4단계). 열린 동안 방은 비고 뷰가 덮는다. 이 글은 Workspace가 닫혔을 때의 방이다
  workspace: Object.freeze({ say: 'Workspace가 닫혔습니다.', then: '저장하지 않은 내용은 남지 않았을 수 있습니다. 다시 열면 첫 화면부터 엽니다.' }),
  // PULSE는 창 안에서 열린다(3단계). 열린 동안 방은 비고 뷰가 덮는다. 이 글은 PULSE가 닫혔을 때(뷰 프로세스가 사라지는 따위)의 방이다
  pulse: Object.freeze({ say: 'PULSE가 닫혔습니다.', then: '저장하지 않은 내용은 남지 않았을 수 있습니다. 다시 열면 첫 화면부터 엽니다.' }),
});
/* 본체가 그 공간의 뷰 자리를 주지 않은 실행(뷰 다리가 없는 화면)에서는 공간이 따로 열린 창이다. 그때의 방 글이다 */
export const SPACE_ROOM_OUTSIDE = Object.freeze({
  workspace: Object.freeze({ say: 'Workspace를 열었습니다.', then: '따로 열린 Workspace 창에서 이어 가 주세요.' }),
  // 0.5.2 사무실 화면 검수 FA3: 뷰 다리 없이 PULSE를 바깥 창으로 연 직후 「PULSE가 닫혔습니다」라고 말하지 않는다
  pulse: Object.freeze({ say: 'PULSE를 열었습니다.', then: '따로 열린 PULSE 창에서 이어 가 주세요.' }),
});
export const SIX_HOURS = 6 * 3600e3;
/* 창 안의 공간(PULSE, Workspace)이 열린 동안 맨 위 띠의 높이(CSS px). orb-face.css의 data-orb-band 규칙과 같은 값이다(3단계 구현 설계 4.1) */
export const PULSE_BAND = 56;

export const trimmed = value => (typeof value === 'string' && value.trim() ? value.trim() : '');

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

export function readStorage(storage, key) { try { return storage?.getItem?.(key) ?? null; } catch { return null; } }
/* 적었으면 true. 저장소가 없거나 막혀도 흐름은 그대로이고, 적지 못한 것을 말해야 하는 곳(오늘 목록의 끝낸 표시)만 답을 본다 */
export function writeStorage(storage, key, value) { try { if (!storage || typeof storage.setItem !== 'function') return false; if (value === null) storage.removeItem?.(key); else storage.setItem(key, value); return true; } catch { return false; } }
