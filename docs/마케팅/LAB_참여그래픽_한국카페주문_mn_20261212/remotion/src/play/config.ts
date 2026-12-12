// 이 편의 값 — LAB 참여그래픽 「태어난 달 + 좋아하는 날씨로 고르는 한국 카페 음료」 몽골어 편(2026-12-23 14:00 칸).
// 문구는 copy.ts, 장면 길이와 소리 자리는 timeline.ts가 아래 실측 길이로 계산한다.
export const CONFIG = {
  lang: 'mn',
  kind: '참여그래픽',
  format: '조합표참여',
  slotDate: '2026-12-23',
} as const;

// 실측 음원 길이(초, ffprobe 2026-12-12) — 음원을 다시 구우면 여기와 VO_CUE를 고친다.
export const VO = {
  v1: 6.331,
  v2: 10.936,
  v3: 8.944,
  v4: 7.566,
  v5: 5.177,
  ex1: 1.414,
  ex2: 1.278,
} as const;
export const VO_FILES = {
  v1: 'vo_mn/v1.wav',
  v2: 'vo_mn/v2.wav',
  v3: 'vo_mn/v3.wav',
  v4: 'vo_mn/v4.wav',
  v5: 'vo_mn/v5.wav',
  ex1: 'vo_ko/cafe1.wav',
  ex2: 'vo_ko/cafe2.wav',
} as const;
// 해설 안에서 표 네 줄과 예시 둘이 시작하는 때(음원 첫머리에서 센 초) — silencedetect로 잰 쉼이 끝나는 자리
export const VO_CUE = {
  v2: [2.31, 3.98, 5.77, 7.98],
  v3: [2.67, 3.99, 5.67, 7.6],
  v4: [0.55, 4.0],
} as const;
// 끝 장면 길이 — 앞 0.17초 + v5 5.177초 + 꼬리 0.4초(5.95초 이하)
export const CTA_SEC = 5.75;

// 소리 — remotion/public/ 아래 파일. 배경음은 말이 나오는 동안 0.19, 말이 없는 틈에는 0.30(바닥차 12dB 이하).
export const BGM = 'bgm.wav';
export const BGM_VOL = { voice: 0.19, rest: 0.30 } as const;
export const SFX = {
  whoosh: 'sfx_cc0/whoosh.wav',
  pop: 'sfx_cc0/pop.wav',
  chime: 'sfx_cc0/chime.wav',
  sparkle: 'sfx_cc0/sparkle.wav',
} as const;

// 이 편만의 2분할 무대 — 첫 장면 · 표지는 위 에스프레소 브라운 48% · 말차 그린 4px 줄 · 아래 오트 크림 52%,
// 끝 장면은 위 딥 말차 54% · 아래 에스프레소 브라운 46%. 본문 강조색은 말차 그린.
export const PALETTE = {
  hookTop: '#2B1B14',
  hookLine: '#6BA368',
  hookBottom: '#F9F4EC',
  ctaTop: '#4A6B49',
  ctaBottom: '#2B1B14',
  cream: '#EFE6D8',
  accent: '#6BA368',
} as const;

// 훅 두 번째 컷 — 이 때(초)부터 훅 끝까지 2분할 포스터를 풀블리드 딥 컬러 무대 + 가운데 밝은 대형 카드로 바꾼다(6.73초 훅 → 3.2초 + 3.53초).
// 표지와 0.0초 첫 프레임은 2분할 포스터 그대로다.
export const HOOK_CUT = 3.2;
