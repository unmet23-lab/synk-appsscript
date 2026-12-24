// Screen wording for the Seoul Yeonnam-dong specialty cafe barista shift (no DOM). The helpers themselves live in path-vr-shared/desk_ui.mjs.
import { defineDeskUi } from '../../path-vr-shared/desk_ui.mjs?v=1';

export const {
  VOICE_STATUS, VOICE_STUCK, PROP_ACTIONS, PROP_SHORTCUTS, PROP_CODES, HINTS, CHIPS, PULSE_AT, RUSH_PHONE_AT,
  voiceStatusText, hintText, currentPropAction, shortcutProp, orderLabel, captionText, captionLines,
  progressChips, tensionLevel, shouldRingRushPhone, shouldTriggerImpatience, newBadgeLabels, caseToast,
  formatSeconds, debriefView, xrPanelSpec, LIST_TITLES: POS_TITLES, listTitle: posTitle
} = defineDeskUi({
  steps: { doc: 'card', list: 'pos', item: 'bean' },
  actions: { phone: '매장 호출기 누르기', card: '알레르기 주문표 확인하기', pos: '카페 POS 열기', bean: '원두 안내 카드 건네기' },
  shortcuts: [['KeyT', 't', 'phone'], ['KeyD', 'd', 'card'], ['KeyP', 'p', 'pos'], ['KeyB', 'b', 'bean']],
  hints: { card: '음료 알레르기 주문표를 먼저 확인해 주세요', orderCard: '단골 원두 주문표를 먼저 확인해 주세요' },
  requestHintKey: 'orderCard',
  requestAction: '단골 원두 주문표 확인하기',
  listTitles: { c1: '카페 POS 주문 확인', c2: '카페 POS 재결제 처리', c3: '카페 POS 단골 원두 주문' },
  chipNames: ['강시우 점장', '송미아 손님', '이태혁 손님', '윤카린 손님'],
  wrongOrderText: (no, caseId) => `확정한 ${no} ${caseId === 'c2' ? '처리 내역으로' : '주문으로'} 다시 말씀해 주세요`,
  targetOrder: 'CF-4104',
  title: '카페 바리스타',
  subtitle: '서울 연남동 스페셜티 카페, 세 건의 실전 바리스타 응대',
  rushLabel: '점심 피크 러시',
  rushOffer: '점심 피크 러시로 도전',
  docConfirm: '주문표 확인',
  closingCountsAll: true,
  completeTitle: '첫 연남동 스페셜티 카페 근무를 마쳤습니다'
});
