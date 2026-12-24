// Seoul Seongsu IT startup shift: tech lead orientation, then three live-action teammates
// (Park Rea's standup API and multilingual design check, Kim Jaeyun's duplicate-click bug stop, Han Boni's partner demo build).
// The shift engine itself lives in path-vr-shared/desk_state.mjs. Pure logic (no DOM, no timers).
import { defineDeskShift } from '../../path-vr-shared/desk_state.mjs?v=1';

export const {
  PHASES, PHASE_INFO, CASE_ORDER, WAITING_STEPS, PHONE_HINT_RATIO, MODES, TARGET_ORDER, APOLOGY_KEYWORDS,
  normalizeSpeech, orderReadings, orderId, matchVoiceApproval, matchApologySpeech,
  createState: createStartupState
} = defineDeskShift({
  steps: { doc: 'card', list: 'pos', item: 'deploy' },
  lead: { poster: 'doha', orient: 'f01_orient', handover: 'f02_handover', debrief: 'f05_debrief' },
  people: {
    c1: { poster: 'rea', speak: 'f03_rea_in', listen: 'f03b_rea_listen', happy: 'f04_rea_happy' },
    c2: { poster: 'jaeyun', speak: 'c2_in', listen: 'c2_listen', happy: 'c2_happy', cold: 'c2_cold' },
    c3: { poster: 'boni', speak: 'c3_in', listen: 'c3_listen', happy: 'c3_happy' }
  },
  rushLabel: '배포 직전 러시',
  prefix: 'SP',
  targetOrder: 'SP-104',
  wrongDigits: ['101', '102', '103'],
  defaultKeywords: [
    '104', '결제', '시안', '다국어', '글자', '필드', 'API', '티켓', '반영',
    '확인', '정리', '완료', '안내', '박레아', '디자이너', '감사', '바로'
  ],
  shortReadingPrefix: 'sp|에스피',
  badges: { clean: 'cleanCheck', recovered: 'quickFix', trust: 'trustRestored', perfect: 'vipPerfect', voice: 'voiceGuide' },
  completeTitle: '첫 성수 IT 스타트업 출근을 마쳤습니다'
});
