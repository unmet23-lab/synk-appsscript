// 이 편의 값 — LAB 댓글참여 「2027년 나에게 해 주는 한국어 응원 한 마디」 몽골어 편(2026-12-21 14:00 칸).
// 문구는 copy.ts, 장면 길이와 소리 자리는 plan.ts · timeline.ts가 아래 실측 길이로 계산한다.
export const CONFIG = {
  lang: 'mn',
  kind: '댓글참여',
  format: '댓글한줄응원',
  slotDate: '2026-12-21',
} as const;

// 실측 음원 길이(초, ffprobe 2026-12-12) — 음원을 다시 구우면 여기와 VO_TURN을 고친다.
export const VO = {
  v1: 4.245,
  v2: 4.050,
  v3: 3.937,
  v4: 5.066,
  cheer1: 0.996,
  cheer2: 0.729,
  cheer3: 0.814,
  cheer4: 0.788,
} as const;
export const VO_FILES = {
  v1: 'vo_mn/v1.wav',
  v2: 'vo_mn/v2.wav',
  v3: 'vo_mn/v3.wav',
  v4: 'vo_mn/v4.wav',
  cheer1: 'vo_ko/cheer1.wav',
  cheer2: 'vo_ko/cheer2.wav',
  cheer3: 'vo_ko/cheer3.wav',
  cheer4: 'vo_ko/cheer4.wav',
} as const;
// 해설이 앞 카드에서 뒤 카드로 넘어가는 때(음원 첫머리에서 센 초) — 가운데 0.84초 쉼이 끝나는 자리(silencedetect 실측)
export const VO_TURN = { v2: 2.49, v3: 2.16 } as const;
// 끝 장면 길이 — 앞 0.2초 + v4 5.066초 + 꼬리 0.33초(5.95초 이하)
export const CTA_SEC = 5.6;

// 소리 — remotion/public/ 아래 파일. 배경음은 말이 나오는 동안 0.19, 말이 없는 틈에는 0.30.
export const BGM = 'bgm.wav';
export const BGM_VOL = { voice: 0.19, rest: 0.30 } as const;
export const SFX = {
  whoosh: 'sfx_cc0/whoosh.wav',
  pop: 'sfx_cc0/pop.wav',
  chime: 'sfx_cc0/chime.wav',
  sparkle: 'sfx_cc0/sparkle.wav',
} as const;

// 이 편만의 색 — 딥 포레스트 · 라임 골드 · 오프화이트
export const PALETTE = {
  hookTop: '#0D2B22',
  hookLine: '#D8E45C',
  hookBottom: '#F6F7F2',
  ctaTop: '#1C4A3B',
  ctaBottom: '#0D2B22',
  cream: '#E8EFE9',
  accent: '#D8E45C',
} as const;

// 훅 두 번째 컷 — 이 때(초)부터 훅 끝까지 풀블리드 딥 포레스트 + 가운데 대형 카드. 0.0초 첫 프레임과 표지는 2분할 포스터다.
export const HOOK_CUT = 2.4;
