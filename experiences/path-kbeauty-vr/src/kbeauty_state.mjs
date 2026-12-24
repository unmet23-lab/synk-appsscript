// Seoul Seongsu K-beauty flagship shift: the store manager's orientation, then three live-action customers
// (Choi Yunseul's sensitive-skin ingredient check, Kim Noah's missing tax-refund and gift kit claim, Park Soi's VIP 5-set gift order).
// The shift engine itself lives in path-vr-shared/desk_state.mjs. Pure logic (no DOM, no timers).
import { defineDeskShift } from '../../path-vr-shared/desk_state.mjs?v=1';

export const {
  PHASES, PHASE_INFO, CASE_ORDER, WAITING_STEPS, PHONE_HINT_RATIO, MODES, TARGET_ORDER, APOLOGY_KEYWORDS,
  normalizeSpeech, orderReadings, orderId, matchVoiceApproval, matchApologySpeech,
  createState: createKbeautyState
} = defineDeskShift({
  steps: { doc: 'card', list: 'pos', item: 'gift' },
  lead: { poster: 'serin', orient: 'k01_orient', handover: 'k02_handover', debrief: 'k05_debrief' },
  people: {
    c1: { poster: 'yunseul', speak: 'k03_yunseul_in', listen: 'k03b_yunseul_listen', happy: 'k04_yunseul_happy' },
    c2: { poster: 'noah', speak: 'c2_in', listen: 'c2_listen', happy: 'c2_happy', cold: 'c2_cold' },
    c3: { poster: 'soi', speak: 'c3_in', listen: 'c3_listen', happy: 'c3_happy' }
  },
  rushLabel: '주말 성수 러시',
  prefix: 'KB',
  targetOrder: 'KB-3104',
  wrongDigits: ['3101', '3102', '3103'],
  defaultKeywords: [
    '3104', '삼일공사', '알코올', '무알코올', '향료', '무향료', '비건', '시카', '진정', '세럼',
    '성분', '확인', '포장', '안내', '최윤슬', '손님', '감사', '바로', '드릴게요'
  ],
  badges: { clean: 'cleanCheck', recovered: 'quickFix', trust: 'trustRestored', perfect: 'vipPerfect', voice: 'voiceGuide' },
  completeTitle: '첫 성수 플래그십 실전 근무를 마쳤습니다'
});
