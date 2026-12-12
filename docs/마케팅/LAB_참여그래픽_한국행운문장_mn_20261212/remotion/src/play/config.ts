// 이 편의 값 — LAB 참여그래픽 「전화번호 끝 두 자리로 고르는 2027 한국어 행운 문장」 몽골어 편(2026-12-14 14:00 칸).
// 문구는 copy.ts, 장면 길이와 소리 자리는 timeline.ts가 아래 실측 길이로 계산한다.
export const CONFIG = {
  lang: 'mn',
  kind: '참여그래픽',
  format: '댓글한줄한글',
  slotDate: '2026-12-14',
} as const;

// 실측 음원 길이(초, ffprobe 2026-12-12) — 장면 길이는 이 값에서 나온다. 음원을 다시 구우면 여기만 고친다.
export const VO = {
  v1: 5.106,
  v2: 7.931,
  v3: 7.582,
  v4: 4.803,
  v5: 5.578,
  ex1: 1.492,
  ex2: 1.454,
} as const;
export const VO_FILES = {
  v1: 'vo_mn/v1.wav',
  v2: 'vo_mn/v2.wav',
  v3: 'vo_mn/v3.wav',
  v4: 'vo_mn/v4.wav',
  v5: 'vo_mn/v5.wav',
  ex1: 'vo_ko/ep2_ex1.wav',
  ex2: 'vo_ko/ep2_ex2.wav',
} as const;
// 끝 장면 길이 — v5 5.578초 + 앞 0.10초(CTA_LEAD 3프레임) + 꼬리(5.95초 이하)
export const CTA_SEC = 5.9;

// 소리 — remotion/public/ 아래 파일. 배경음은 말이 나오는 동안 0.19, 말이 없는 틈에는 0.30(바닥차 12dB 이하).
export const BGM = 'bgm.wav';
export const BGM_VOL = { voice: 0.19, rest: 0.30 } as const;
export const SFX = {
  whoosh: 'sfx_cc0/whoosh.wav',
  pop: 'sfx_cc0/pop.wav',
  chime: 'sfx_cc0/chime.wav',
  sparkle: 'sfx_cc0/sparkle.wav',
} as const;

// 이 편만의 2분할 무대 — 첫 장면 · 표지는 위 딥 로열 네이비 48% · 코랄 오렌지 4px 줄 · 아래 웜 샌드 52%,
// 끝 장면은 위 코랄 오렌지 54% · 아래 딥 로열 네이비 46%. 본문 강조색은 코랄 오렌지.
export const PALETTE = {
  hookTop: '#0E1F47',
  hookLine: '#EA5B2D',
  hookBottom: '#F7F1E3',
  ctaTop: '#C9461E',
  ctaBottom: '#0E1F47',
  cream: '#EFE6D2',
  accent: '#EA5B2D',
} as const;

// 훅 두 번째 컷 — 이 때(초)부터 훅 끝까지 2분할 포스터를 풀블리드 딥 컬러 무대 + 가운데 밝은 대형 카드로 바꾼다(한 구성 4초 이하).
// 표지와 0.0초 첫 프레임은 2분할 포스터 그대로다.
export const HOOK_CUT = 2.7;
