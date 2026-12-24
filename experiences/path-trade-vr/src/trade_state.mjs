// Export desk shift: team lead orientation, then three live-action cases
// (Kang Minjae's 3 pm typo check, buyer Ian's shortage claim, regular buyer Yuna's order terms).
// The shift engine itself lives in path-vr-shared/desk_state.mjs. Pure logic (no DOM, no timers).
import { defineDeskShift } from '../../path-vr-shared/desk_state.mjs?v=1';

export const {
  PHASES, PHASE_INFO, CASE_ORDER, WAITING_STEPS, PHONE_HINT_RATIO, MODES, TARGET_ORDER, APOLOGY_KEYWORDS,
  normalizeSpeech, orderReadings, orderId, matchVoiceApproval, matchApologySpeech,
  createState: createTradeState
} = defineDeskShift({
  steps: { doc: 'docs', list: 'erp', item: 'stamp' },
  lead: { poster: 'soyeon', orient: 't01_orient', handover: 't02_handover', debrief: 't05_debrief' },
  people: {
    c1: { poster: 'minjae', speak: 't03_minjae_in', listen: 't03b_minjae_listen', happy: 't04_minjae_happy' },
    c2: { poster: 'ian', speak: 'c2_in', listen: 'c2_listen', happy: 'c2_happy', cold: 'c2_cold' },
    c3: { poster: 'yuna', speak: 'c3_in', listen: 'c3_listen', happy: 'c3_happy' }
  },
  rushLabel: '선적 마감 러시',
  prefix: 'EX',
  targetOrder: 'EX-1204',
  wrongDigits: ['1201', '1202', '1203'],
  defaultKeywords: [
    '1204', '일이공사', '승인', '도장', '서류', '일치', '확인', '선적', '진행', '호치민',
    '오타', '철자', '보내', '완료', '마감', '대리', '민재', '감사', '바로', '드릴게요'
  ],
  voiceWaitsForClip: false,
  badges: { clean: 'cleanCatch', recovered: 'quickRecover', trust: 'claimSolved', perfect: 'buyerPerfect', voice: 'voiceBrief' },
  completeTitle: '첫 해외영업 실전 근무를 마쳤습니다'
});
