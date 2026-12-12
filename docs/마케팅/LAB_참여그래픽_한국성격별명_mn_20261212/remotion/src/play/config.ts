// 이 편의 값 — LAB 참여그래픽 「계절 + 음료로 짓는 한국어 성격 별명」 몽골어 편(2026-12-21 09:00 칸). 문구는 copy.ts, 장면 길이는 plan.ts.
export const CONFIG = {
  lang: 'mn',
  kind: '참여그래픽',
  format: '댓글한줄한글',
  slotDate: '2026-12-21',
} as const;

// 소리 — remotion/public/ 아래 파일과 시작 프레임(30fps) · 크기. 말끼리는 0.25초 넘게 띄운다(겹침 0.0초).
export type Cue = { file: string; from: number; vol: number };
export const BGM = 'bgm.wav';
// 카드 넷이 하나씩 튀어나오는 프레임 — 1단계 · 2단계
export const POP1 = [131, 143, 155, 167];
export const POP2 = [257, 269, 281, 293];
export const CUES: Cue[] = [
  { file: 'vo_mn/v1.wav', from: 6, vol: 1 }, // 0.20 ~ 3.77
  { file: 'vo_mn/v2.wav', from: 125, vol: 1 }, // 4.17 ~ 6.63
  { file: 'vo_mn/v3.wav', from: 251, vol: 1 }, // 8.37 ~ 11.91
  { file: 'vo_mn/v4.wav', from: 400, vol: 1 }, // 13.33 ~ 20.64
  { file: 'vo_ko/nick_ex1.wav', from: 627, vol: 1 }, // 20.90 ~ 22.02 「열정 고수!」
  { file: 'vo_ko/nick_ex2.wav', from: 670, vol: 1 }, // 22.33 ~ 23.61 「따뜻한 힐러!」
  { file: 'vo_mn/v5.wav', from: 717, vol: 1 }, // 23.90 ~ 28.39
  { file: 'sfx_cc0/whoosh.wav', from: 0, vol: 0.24 },
  { file: 'sfx_cc0/whoosh.wav', from: 120, vol: 0.24 }, // 1단계
  ...POP1.map((from) => ({ file: 'sfx_cc0/pop.wav', from, vol: 0.24 })),
  { file: 'sfx_cc0/whoosh.wav', from: 246, vol: 0.24 }, // 2단계
  ...POP2.map((from) => ({ file: 'sfx_cc0/pop.wav', from, vol: 0.24 })),
  { file: 'sfx_cc0/whoosh.wav', from: 396, vol: 0.24 }, // 예시
  { file: 'sfx_cc0/chime.wav', from: 624, vol: 0.28 }, // 20.80 예시 1
  { file: 'sfx_cc0/sparkle.wav', from: 666, vol: 0.28 }, // 22.20 예시 2
  { file: 'sfx_cc0/whoosh.wav', from: 712, vol: 0.24 }, // 끝 칸
];
// 배경음 — 말 밑에 0.24로 깔고 28.6~29.4초에 0으로 잦아든다
export const BGM_VOL = 0.24;
export const BGM_FADE: readonly [number, number] = [28.6, 29.4];
// 예시 칸이 켜지는 구간(초) — v4 앞 절반은 예시 1, 뒤 절반은 예시 2, 이어 한국어 소리에 맞춰 다시 하나씩
export const EX_ON: readonly (readonly (readonly [number, number])[])[] = [
  [[13.45, 16.95], [20.8, 22.15]],
  [[17.0, 20.7], [22.2, 23.85]],
];
export const EX_SAY = [627 / 30, 670 / 30];
