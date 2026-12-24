// Screen wording for the export desk shift (no DOM). The helpers themselves live in path-vr-shared/desk_ui.mjs.
import { defineDeskUi } from '../../path-vr-shared/desk_ui.mjs?v=1';

export const {
  VOICE_STATUS, VOICE_STUCK, PROP_ACTIONS, PROP_SHORTCUTS, PROP_CODES, HINTS, CHIPS, PULSE_AT, RUSH_PHONE_AT,
  voiceStatusText, hintText, currentPropAction, shortcutProp, orderLabel, captionText, progressChips,
  tensionLevel, shouldRingRushPhone, shouldTriggerImpatience, newBadgeLabels, caseToast, formatSeconds,
  debriefView, xrPanelSpec, LIST_TITLES: ERP_TITLES, listTitle: erpTitle
} = defineDeskUi({
  steps: { doc: 'docs', list: 'erp', item: 'stamp' },
  actions: { phone: '사내 전화기 누르기', docs: '선적 서류 확인하기', erp: '무역 ERP 열기', stamp: '승인 도장 찍기' },
  shortcuts: [['KeyT', 't', 'phone'], ['KeyD', 'd', 'docs'], ['KeyE', 'e', 'erp'], ['KeyS', 's', 'stamp']],
  hints: { docs: '선적 서류를 먼저 확인해 주세요', request: '단골 바이어 요청서를 먼저 확인해 주세요' },
  requestAction: '요청서 확인하기',
  listTitles: { c1: '무역 ERP 선적 현황', c2: '무역 ERP 긴급 보충 방안', c3: '무역 ERP 정기 견적' },
  chipNames: ['박소연 팀장', '강민재 대리', '이안 바이어', '유나 바이어'],
  wrongOrderText: (no) => `승인한 ${no} 건으로 다시 말씀해 주세요`,
  targetOrder: 'EX-1204',
  title: '해외영업과 무역',
  subtitle: '서울 강남 수출 회사, 세 건의 실전 무역 업무',
  rushLabel: '선적 마감 러시',
  rushOffer: '마감 러시로 도전',
  docConfirm: '서류 확인',
  approvedWord: '승인',
  methodVoice: '직접 음성 브리핑',
  methodHand: '서류 직접 전달',
  skipFallback: '서류 건네기',
  nativeTips: false,
  completeTitle: '첫 해외영업 실전 근무를 마쳤습니다'
});
