// Seoul Yeonnam-dong specialty cafe shift: the manager's orientation, then three live-action customers
// (Song Mia's milk allergy decaf order, Lee Taehyuk's missed tumbler discount claim, Yoon Karin's bean and gift order).
// The shift engine itself lives in path-vr-shared/desk_state.mjs. Pure logic (no DOM, no timers).
import { defineDeskShift } from '../../path-vr-shared/desk_state.mjs?v=1';

export const {
  PHASES, PHASE_INFO, CASE_ORDER, WAITING_STEPS, PHONE_HINT_RATIO, MODES, TARGET_ORDER, APOLOGY_KEYWORDS,
  normalizeSpeech, orderReadings, orderId, matchVoiceApproval, matchApologySpeech,
  createState: createCafeState
} = defineDeskShift({
  steps: { doc: 'card', list: 'pos', item: 'bean' },
  lead: { poster: 'siwoo', orient: 'f01_orient', handover: 'f02_handover', debrief: 'f05_debrief' },
  people: {
    c1: { poster: 'mia', speak: 'f03_mia_in', listen: 'f03b_mia_listen', happy: 'f04_mia_happy' },
    c2: { poster: 'taehyuk', speak: 'c2_in', listen: 'c2_listen', happy: 'c2_happy', cold: 'c2_cold' },
    c3: { poster: 'karin', speak: 'c3_in', listen: 'c3_listen', happy: 'c3_happy' }
  },
  rushLabel: '점심 피크 러시',
  prefix: 'CF',
  targetOrder: 'CF-4104',
  wrongDigits: ['4101', '4102', '4103'],
  defaultKeywords: [
    '4104', '사일공사', '오트', '오트밀크', '디카페인', '시럽', '우유', '제외', '라떼', '주문',
    '확인', '준비', '픽업', '안내', '송미아', '손님', '감사', '바로', '드릴게요'
  ],
  badges: { clean: 'cleanCheck', recovered: 'quickFix', trust: 'trustRestored', perfect: 'vipPerfect', voice: 'voiceGuide' },
  completeTitle: '첫 연남동 스페셜티 카페 근무를 마쳤습니다'
});
