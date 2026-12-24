// International clinic desk shift: the head coordinator's orientation, then three live-action patients
// (Lee Harin's allergy chart check, Song Hangyeol's 40 minute wait claim, Kim Chaewon's follow-up requests).
// The shift engine itself lives in path-vr-shared/desk_state.mjs. Pure logic (no DOM, no timers).
import { defineDeskShift } from '../../path-vr-shared/desk_state.mjs?v=1';

export const {
  PHASES, PHASE_INFO, CASE_ORDER, WAITING_STEPS, PHONE_HINT_RATIO, MODES, TARGET_ORDER, APOLOGY_KEYWORDS,
  normalizeSpeech, orderReadings, orderId, matchVoiceApproval, matchApologySpeech,
  createState: createMedicalState
} = defineDeskShift({
  steps: { doc: 'chart', list: 'emr', item: 'card' },
  lead: { poster: 'jiyu', orient: 'm01_orient', handover: 'm02_handover', debrief: 'm05_debrief' },
  people: {
    c1: { poster: 'harin', speak: 'm03_harin_in', listen: 'm03b_harin_listen', happy: 'm04_harin_happy' },
    c2: { poster: 'hangyeol', speak: 'c2_in', listen: 'c2_listen', happy: 'c2_happy', cold: 'c2_cold' },
    c3: { poster: 'chaewon', speak: 'c3_in', listen: 'c3_listen', happy: 'c3_happy' }
  },
  rushLabel: '오전 진료 러시',
  prefix: 'MD',
  targetOrder: 'MD-2104',
  wrongDigits: ['2101', '2102', '2103'],
  defaultKeywords: [
    '2104', '이일공사', '알레르기', '마취', '크림', '리도카인', '확인', '차트', '안내', '카드',
    '3번', '시술', '진행', '이하린', '환자', '감사', '바로', '드릴게요'
  ],
  badges: { clean: 'cleanChart', recovered: 'quickFix', trust: 'trustRestored', perfect: 'followupPerfect', voice: 'voiceGuide' },
  completeTitle: '첫 국제진료실 실전 근무를 마쳤습니다'
});
