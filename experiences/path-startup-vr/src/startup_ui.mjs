// Screen wording for the Seoul Seongsu IT startup product studio shift (no DOM). The helpers themselves live in path-vr-shared/desk_ui.mjs.
import { defineDeskUi } from '../../path-vr-shared/desk_ui.mjs?v=1';

export const {
  VOICE_STATUS, VOICE_STUCK, PROP_ACTIONS, PROP_SHORTCUTS, PROP_CODES, HINTS, CHIPS, PULSE_AT, RUSH_PHONE_AT,
  voiceStatusText, hintText, currentPropAction, shortcutProp, orderLabel, captionText, captionLines,
  progressChips, tensionLevel, shouldRingRushPhone, shouldTriggerImpatience, newBadgeLabels, caseToast,
  formatSeconds, debriefView, xrPanelSpec, LIST_TITLES: POS_TITLES, listTitle: posTitle
} = defineDeskUi({
  steps: { doc: 'card', list: 'pos', item: 'deploy' },
  actions: { phone: '회의 스피커폰 누르기', card: '기획 체크리스트 확인하기', pos: '스프린트 보드 열기', deploy: '스테이징 배포 태블릿 열기' },
  shortcuts: [['KeyT', 't', 'phone'], ['KeyD', 'd', 'card'], ['KeyP', 'p', 'pos'], ['KeyS', 's', 'deploy']],
  hints: { card: '기획 체크리스트를 먼저 확인해 주세요', orderCard: '파트너 시연 준비표를 먼저 확인해 주세요' },
  requestHintKey: 'orderCard',
  requestAction: '파트너 시연 준비표 확인하기',
  listTitles: { c1: '스프린트 보드 스펙 확인', c2: '스프린트 보드 오류 대응', c3: '스프린트 보드 시연 빌드 확정' },
  chipNames: ['이도하 테크 리드', '박레아 디자이너', '김재윤 QA', '한보니 PM'],
  wrongOrderText: (no, caseId) => `확정한 ${no} ${caseId === 'c2' ? '처리 내역으로' : '티켓으로'} 다시 말씀해 주세요`,
  targetOrder: 'SP-104',
  title: 'IT 스타트업 오피스',
  subtitle: '서울 성수 프로덕트 스튜디오, 세 건의 실전 IT 협업',
  rushLabel: '배포 직전 러시',
  rushOffer: '배포 직전 러시로 도전',
  docConfirm: '체크리스트 확인',
  caseDoneText: '협업을 마쳤어요',
  closingCountsAll: true,
  completeTitle: '첫 성수 IT 스타트업 출근을 마쳤습니다'
});
