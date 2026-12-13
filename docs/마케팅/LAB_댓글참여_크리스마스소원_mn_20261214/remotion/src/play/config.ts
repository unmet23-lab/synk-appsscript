// 이 편의 값 — LAB 댓글참여 「크리스마스 이브, 사랑하는 사람에게 건넬 한국어 한 마디」 몽골어 편(2026-12-24 칸).
// 문구는 copy.ts, 장면 길이와 소리 자리는 plan.ts · timeline.ts가 아래 실측 길이로 계산한다.
export const CONFIG = {
  lang: 'mn',
  kind: '댓글참여',
  format: '댓글한줄응원',
  slotDate: '2026-12-24',
} as const;

// 실측 음원 길이(초) — 음원을 다시 구우면 여기와 VO_TURN을 고친다.
export const VO = {
  v1: 5.375,
  v2: 4.142,
  v3: 3.974,
  v4: 5.136,
  cheer1: 1.037,
  cheer2: 0.964,
  cheer3: 0.869,
  cheer4: 0.724,
} as const;
export const VO_FILES = {
  v1: 'vo_mn/v1.wav',
  v2: 'vo_mn/v2.wav',
  v3: 'vo_mn/v3.wav',
  v4: 'vo_mn/v4.wav',
  cheer1: 'vo_ko/wish1.wav',
  cheer2: 'vo_ko/wish2.wav',
  cheer3: 'vo_ko/wish3.wav',
  cheer4: 'vo_ko/wish4.wav',
} as const;
// 해설이 앞 카드에서 뒤 카드로 넘어가는 때(음원 첫머리에서 센 초)
export const VO_TURN = { v2: 2.54, v3: 2.72 } as const;
// 끝 장면 길이 — 앞 0.2초 + v4 5.136초 + 꼬리 0.36초(5.95초 이하)
export const CTA_SEC = 5.7;

// 소리 — remotion/public/ 아래 파일. 배경음은 말이 나오는 동안 0.19, 말이 없는 틈에는 0.30.
export const BGM = 'bgm.wav';
export const BGM_VOL = { voice: 0.19, rest: 0.30 } as const;
export const SFX = {
  whoosh: 'sfx_cc0/whoosh.wav',
  pop: 'sfx_cc0/pop.wav',
  chime: 'sfx_cc0/chime.wav',
  sparkle: 'sfx_cc0/sparkle.wav',
} as const;

// 이 편만의 색 — 크리스마스 이브 딥 버건디 · 파인 골드 · 스노우 크림
export const PALETTE = {
  hookTop: '#3B0D18',
  hookLine: '#E8C468',
  hookBottom: '#FAF6F0',
  ctaTop: '#164234',
  ctaBottom: '#3B0D18',
  cream: '#F2EAE0',
  accent: '#E8C468',
} as const;

// 훅 두 번째 컷 — 이 때(초)부터 훅 끝까지 풀블리드 + 가운데 대형 카드. 0.0초 첫 프레임과 표지는 2분할 포스터다.
export const HOOK_CUT = 2.6;
