// Incheon International Airport Terminal 2 check-in shift: senior manager orientation, then three live-action passengers
// (Kang Yuchan's power-bank separation, Park Jayden's fragile equipment tag claim, Han Kyle's lounge and priority tag).
// The shift engine itself lives in path-vr-shared/desk_state.mjs. Pure logic (no DOM, no timers).
import { defineDeskShift } from '../../path-vr-shared/desk_state.mjs?v=1';

export const {
  PHASES, PHASE_INFO, CASE_ORDER, WAITING_STEPS, PHONE_HINT_RATIO, MODES, TARGET_ORDER, APOLOGY_KEYWORDS,
  normalizeSpeech, orderReadings, orderId, matchVoiceApproval, matchApologySpeech,
  createState: createAirportState
} = defineDeskShift({
  steps: { doc: 'card', list: 'pos', item: 'tag' },
  lead: { poster: 'yunseul', orient: 'f01_orient', handover: 'f02_handover', debrief: 'f05_debrief' },
  people: {
    c1: { poster: 'yuchan', speak: 'f03_yuchan_in', listen: 'f03b_yuchan_listen', happy: 'f04_yuchan_happy' },
    c2: { poster: 'jayden', speak: 'c2_in', listen: 'c2_listen', happy: 'c2_happy', cold: 'c2_cold' },
    c3: { poster: 'kyle', speak: 'c3_in', listen: 'c3_listen', happy: 'c3_happy' }
  },
  rushLabel: '오전 출국 러시',
  prefix: 'ICN',
  targetOrder: 'ICN-5104',
  wrongDigits: ['5101', '5102', '5103'],
  defaultKeywords: [
    '5104', '보조배터리', '배터리', '기내', '분리', '위탁', '무게', '무료', '조정', '도쿄',
    '안전', '출발', '확인', '안내', '유찬', '감사', '바로'
  ],
  shortReadingPrefix: 'icn|아이씨엔',
  joinThousands: true,
  badges: { clean: 'cleanCheck', recovered: 'quickFix', trust: 'trustRestored', perfect: 'vipPerfect', voice: 'voiceGuide' },
  completeTitle: '첫 인천공항 체크인 근무를 마쳤습니다'
});
