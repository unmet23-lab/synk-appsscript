// Screen wording for the international clinic desk shift (no DOM). The helpers themselves live in path-vr-shared/desk_ui.mjs.
import { defineDeskUi } from '../../path-vr-shared/desk_ui.mjs?v=1';

export const {
  VOICE_STATUS, VOICE_STUCK, PROP_ACTIONS, PROP_SHORTCUTS, PROP_CODES, HINTS, CHIPS, PULSE_AT, RUSH_PHONE_AT,
  voiceStatusText, hintText, currentPropAction, shortcutProp, orderLabel, captionText, captionLines,
  progressChips, tensionLevel, shouldRingRushPhone, shouldTriggerImpatience, newBadgeLabels, caseToast,
  formatSeconds, debriefView, xrPanelSpec, LIST_TITLES: EMR_TITLES, listTitle: emrTitle
} = defineDeskUi({
  steps: { doc: 'chart', list: 'emr', item: 'card' },
  actions: { phone: '원장실 내선 전화 누르기', chart: '환자 접수표 확인하기', emr: '진료 차트 열기', card: '진료 안내 카드 건네기' },
  shortcuts: [['KeyT', 't', 'phone'], ['KeyD', 'd', 'chart'], ['KeyE', 'e', 'emr'], ['KeyC', 'c', 'card']],
  hints: { chart: '환자 접수표를 먼저 확인해 주세요', request: '재방문 환자 요청표를 먼저 확인해 주세요' },
  requestAction: '요청표 확인하기',
  listTitles: { c1: '진료 차트 예약 현황', c2: '진료 차트 대기 조정', c3: '진료 차트 재방문 기록' },
  chipNames: ['박지유 실장', '이하린 환자', '송한결 환자', '김채원 환자'],
  wrongOrderText: (no) => `확정한 ${no} 차트로 다시 말씀해 주세요`,
  targetOrder: 'MD-2104',
  title: '의료 코디네이터',
  subtitle: '서울 강남 국제진료실, 세 건의 실전 환자 응대',
  rushLabel: '오전 진료 러시',
  rushOffer: '오전 러시로 도전',
  docConfirm: '접수표 확인',
  completeTitle: '첫 국제진료실 실전 근무를 마쳤습니다'
});
