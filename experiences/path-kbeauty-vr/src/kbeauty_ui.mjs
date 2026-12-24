// Screen wording for the Seoul Seongsu K-beauty flagship shift (no DOM). The helpers themselves live in path-vr-shared/desk_ui.mjs.
import { defineDeskUi } from '../../path-vr-shared/desk_ui.mjs?v=1';

export const {
  VOICE_STATUS, VOICE_STUCK, PROP_ACTIONS, PROP_SHORTCUTS, PROP_CODES, HINTS, CHIPS, PULSE_AT, RUSH_PHONE_AT,
  voiceStatusText, hintText, currentPropAction, shortcutProp, orderLabel, captionText, captionLines,
  progressChips, tensionLevel, shouldRingRushPhone, shouldTriggerImpatience, newBadgeLabels, caseToast,
  formatSeconds, debriefView, xrPanelSpec, LIST_TITLES: POS_TITLES, listTitle: posTitle
} = defineDeskUi({
  steps: { doc: 'card', list: 'pos', item: 'gift' },
  actions: { phone: '매장 내선 전화 누르기', card: '성분 상담표 확인하기', pos: '뷰티 POS 열기', gift: '면세 안내 카드 건네기' },
  shortcuts: [['KeyT', 't', 'phone'], ['KeyD', 'd', 'card'], ['KeyP', 'p', 'pos'], ['KeyG', 'g', 'gift']],
  hints: { card: '피부 성분 상담표를 먼저 확인해 주세요', orderCard: '단골 손님 주문표를 먼저 확인해 주세요' },
  requestHintKey: 'orderCard',
  requestAction: '단골 주문표 확인하기',
  listTitles: { c1: '뷰티 POS 성분 조회', c2: '뷰티 POS 면세 재발행', c3: '뷰티 POS 단골 선물 주문' },
  chipNames: ['한세린 점장', '최윤슬 손님', '김노아 손님', '박소이 손님'],
  wrongOrderText: (no, caseId) => `확정한 ${no} ${caseId === 'c2' ? '처리 내역으로' : '제품으로'} 다시 말씀해 주세요`,
  targetOrder: 'KB-3104',
  title: 'K-뷰티 어드바이저',
  subtitle: '서울 성수 플래그십 스토어, 세 건의 실전 뷰티 응대',
  rushLabel: '주말 성수 러시',
  rushOffer: '성수 러시로 도전',
  docConfirm: '상담표 확인',
  completeTitle: '첫 성수 플래그십 실전 근무를 마쳤습니다'
});
