// 이 편의 값 — LAB 참여그래픽 「태어난 달 + 좋아하는 색으로 고르는 한국 드라마 역할」 브라질 포르투갈어 편(2026-12-21 칸).
// 문구는 copy.ts, 장면 길이와 소리 자리는 timeline.ts가 아래 실측 길이로 계산한다.
export const CONFIG = {
  lang: 'pt-BR',
  kind: '참여그래픽',
  format: '댓글한줄한글',
  slotDate: '2026-12-21',
} as const;

// 실측 음원 길이(초, ffprobe 2026-12-12) — 장면 길이는 이 값에서 나온다. 음원을 다시 구우면 여기만 고친다.
export const VO = {
  v1: 5.213,
  v2: 10.749,
  v3: 6.934,
  v4: 5.305,
  v5: 4.025,
  ex1: 1.042,
  ex2: 1.165,
} as const;
export const VO_FILES = {
  v1: 'vo_pt-BR/v1.wav',
  v2: 'vo_pt-BR/v2.wav',
  v3: 'vo_pt-BR/v3.wav',
  v4: 'vo_pt-BR/v4.wav',
  v5: 'vo_pt-BR/v5.wav',
  ex1: 'vo_ko/ep1_ex1.wav',
  ex2: 'vo_ko/ep1_ex2.wav',
} as const;
// 끝 장면 길이 — 확정값 4.6초(v5 4.025초 + 여유, 5.9초 상한 · 5.95초 이하). plan.ts가 v5 뒤 0.25초 꼬리를 한 번 더 지킨다.
export const CTA_SEC = Math.min(5.9, 4.6);

// 소리 — remotion/public/ 아래 파일. 배경음은 말이 나오는 동안 0.25, 말이 없는 틈에는 0.36(바닥차 12dB 이하).
export const BGM = 'bgm.wav';
export const BGM_VOL = { voice: 0.25, rest: 0.36 } as const;
export const SFX = {
  whoosh: 'sfx_cc0/whoosh.wav',
  pop: 'sfx_cc0/pop.wav',
  chime: 'sfx_cc0/chime.wav',
  sparkle: 'sfx_cc0/sparkle.wav',
} as const;

// 이 편만의 2분할 무대 — 첫 장면 · 표지는 위 딥 에메랄드 48% · 골드 4px 줄 · 아래 웜 아이보리 52%,
// 끝 장면은 위 딥 골드 앰버 54% · 아래 딥 에메랄드 46%. 본문 강조색은 골드.
export const PALETTE = {
  hookTop: '#0B2E28',
  hookLine: '#D4A13E',
  hookBottom: '#F8F4EA',
  ctaTop: '#9A6B1E',
  ctaBottom: '#0B2E28',
  cream: '#EFE6D2',
  accent: '#D4A13E',
} as const;

// 훅 컷 전환 때(초) — 표지와 0.0초 첫 프레임은 2분할 포스터 그대로다. 컷 하나는 4초 이하(timeline.ts HOOK_BOUNDS가 어기면 멈춘다).
// v1의 절반(2.5~3.5초로 묶음) — 첫 컷과 둘째 컷 모두 4초 이하. 세 번째 컷은 쓰지 않는다.
export const HOOK_CUT = Math.min(3.5, Math.max(2.5, Number((VO.v1 / 2).toFixed(2))));
export const HOOK_CUT2: number | null = null;

// 띄어쓰기 없는 긴 글의 줄 나눔 자리(문구 → 줄바꿈 넣은 같은 문구). 글자는 바꾸지 않고 줄만 나눈다(ui.tsx brk가 검사).
export const LINE_BREAKS: Readonly<Record<string, string>> = {};
