// Screen wording for the Incheon International Airport Terminal 2 check-in shift (no DOM). The helpers themselves live in path-vr-shared/desk_ui.mjs.
import { defineDeskUi } from '../../path-vr-shared/desk_ui.mjs?v=1';

export const {
  VOICE_STATUS, VOICE_STUCK, PROP_ACTIONS, PROP_SHORTCUTS, PROP_CODES, HINTS, CHIPS, PULSE_AT, RUSH_PHONE_AT,
  voiceStatusText, hintText, currentPropAction, shortcutProp, orderLabel, captionText, captionLines,
  progressChips, tensionLevel, shouldRingRushPhone, shouldTriggerImpatience, newBadgeLabels, caseToast,
  formatSeconds, debriefView, xrPanelSpec, LIST_TITLES: POS_TITLES, listTitle: posTitle
} = defineDeskUi({
  steps: { doc: 'card', list: 'pos', item: 'tag' },
  actions: { phone: '게이트 무전기 누르기', card: '여권과 안전 규정표 확인하기', pos: '체크인 단말기 열기', tag: '수하물 태그 프린터 열기' },
  shortcuts: [['KeyT', 't', 'phone'], ['KeyD', 'd', 'card'], ['KeyP', 'p', 'pos'], ['KeyB', 'b', 'tag']],
  hints: { card: '여권과 안전 규정표를 먼저 확인해 주세요', orderCard: 'VIP 탑승 요청표를 먼저 확인해 주세요' },
  requestHintKey: 'orderCard',
  requestAction: 'VIP 탑승 요청표 확인하기',
  listTitles: { c1: '체크인 단말기 수하물 확인', c2: '체크인 단말기 환승 수습', c3: '체크인 단말기 VIP 수속 확정' },
  chipNames: ['정윤슬 매니저', '강유찬 승객', '박제이든 승객', '한카일 VIP'],
  wrongOrderText: (no, caseId) => `확정한 ${no} ${caseId === 'c2' ? '처리 내역으로' : '예약으로'} 다시 말씀해 주세요`,
  targetOrder: 'ICN-5104',
  title: '인천공항 체크인',
  subtitle: '인천국제공항 제2여객터미널, 세 건의 실전 지상직 수속',
  rushLabel: '오전 출국 러시',
  rushOffer: '오전 출국 러시로 도전',
  docConfirm: '체크리스트 확인',
  caseDoneText: '수속을 마쳤어요',
  closingCountsAll: true,
  completeTitle: '첫 인천공항 체크인 근무를 마쳤습니다'
});
