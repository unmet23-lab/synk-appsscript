// 이 편의 값 — LAB 참여그래픽 「태어난 달 + 겨울의 좋아하는 때로 고르는 한국 겨울 간식」 몽골어 편(2026-12-19 칸).
// 문구는 copy.ts, 장면 길이와 소리 자리는 timeline.ts가 아래 실측 길이로 계산한다.
export const CONFIG = {
  lang: 'mn',
  kind: '참여그래픽',
  format: '조합표참여',
  slotDate: '2026-12-19',
} as const;

// 실측 음원 길이(초) — 음원을 다시 구우면 여기와 VO_CUE를 고친다.
export const VO = {
  v1: 5.983,
  v2: 9.73,
  v3: 9.63,
  v4: 7.471,
  v5: 5.021,
  ex1: 1.47,
  ex2: 1.248,
} as const;
export const VO_FILES = {
  v1: 'vo_mn/v1.wav',
  v2: 'vo_mn/v2.wav',
  v3: 'vo_mn/v3.wav',
  v4: 'vo_mn/v4.wav',
  v5: 'vo_mn/v5.wav',
  ex1: 'vo_ko/snack1.wav',
  ex2: 'vo_ko/snack2.wav',
} as const;
// 해설 안에서 표 네 줄과 예시 둘이 시작하는 때(음원 첫머리에서 센 초)
export const VO_CUE = {
  v2: [1.53, 3.59, 5.69, 7.77],
  v3: [1.92, 3.82, 5.4, 7.66],
  v4: [0.45, 4.28],
} as const;
// 끝 장면 길이 — 앞 0.17초 + v5 5.021초 + 꼬리 0.45초(5.95초 이하)
export const CTA_SEC = 5.65;

// 소리 — remotion/public/ 아래 파일. 배경음은 말이 나오는 동안 0.19, 말이 없는 틈에는 0.30.
export const BGM = 'bgm.wav';
export const BGM_VOL = { voice: 0.19, rest: 0.30 } as const;
// 밝은_052 원곡 28.80~30.05초는 빈 마디(음악층 꺼짐 15dB) — 28.80초에서 30.05초 타격으로 건너뛴다
export const BGM_SKIP = { at: 28.8, resume: 30.05 } as const;
export const SFX = {
  whoosh: 'sfx_cc0/whoosh.wav',
  pop: 'sfx_cc0/pop.wav',
  chime: 'sfx_cc0/chime.wav',
  sparkle: 'sfx_cc0/sparkle.wav',
} as const;

// 이 편만의 무대 — 바닐라 크림 · 딥 체스트넛(에스프레소) · 웜 앰버. 12-23 카페 편(위 진한 · 아래 밝은 2분할, 끝 장면 진한 2분할)과 틀이 겹치지 않게
// 첫 장면 · 표지는 위 크림(에스프레소 글씨) · 아래 체스트넛(크림 글씨 · 앰버 카드)으로 뒤집고, 끝 장면은 크림 풀블리드 + 가운데 체스트넛 대형 카드로 짠다.
export const PALETTE = {
  paper: '#FBF5EC',
  deep: '#2E1A12',
  espresso: '#2E1A12',
  espressoDim: '#6B4A36',
  hookLine: '#E89B3C',
  cream: '#F3E5D0',
  accent: '#E89B3C',
} as const;

// 훅 두 번째 컷 — 이 때(초)부터 훅 끝까지 2분할 포스터를 풀블리드 딥 컬러 무대 + 가운데 밝은 대형 카드로 바꾼다.
// 표지와 0.0초 첫 프레임은 2분할 포스터 그대로다.
export const HOOK_CUT = 3.0;
