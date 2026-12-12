// 이 편의 값 — LAB 댓글참여 「한국인 속마음 번역기」 몽골어 편(2026-12-19 21:00 칸). 문구는 copy.ts, 장면 길이는 plan.ts.
export const CONFIG = {
  lang: 'mn',
  kind: '댓글참여',
  format: '댓글사연풀이',
  slotDate: '2026-12-19',
} as const;

// 소리 — remotion/public/ 아래 파일과 시작 프레임(30fps) · 크기. 말끼리는 0.25초 넘게 띄운다(겹침 0.0초).
export type Cue = { file: string; from: number; vol: number };
export const BGM = 'bgm.wav';
export const CUES: Cue[] = [
  { file: 'vo_mn/v1.wav', from: 6, vol: 1 }, // 0.20 ~ 3.24
  { file: 'vo_mn/v2.wav', from: 109, vol: 1 }, // 3.63 ~ 5.86
  { file: 'vo_ko/sub_q1.wav', from: 184, vol: 1 }, // 6.13 ~ 7.60 「다음에 밥 한번 먹어요!」
  { file: 'vo_mn/v3.wav', from: 236, vol: 1 }, // 7.87 ~ 11.94
  { file: 'vo_ko/sub_q2.wav', from: 374, vol: 1 }, // 12.47 ~ 13.43 「괜찮아요!」
  { file: 'vo_mn/v4.wav', from: 411, vol: 1 }, // 13.70 ~ 19.36
  { file: 'vo_mn/v5.wav', from: 596, vol: 1 }, // 19.87 ~ 23.30
  { file: 'sfx_cc0/whoosh.wav', from: 0, vol: 0.24 },
  { file: 'sfx_cc0/whoosh.wav', from: 105, vol: 0.24 }, // 카드 1
  { file: 'sfx_cc0/pop.wav', from: 115, vol: 0.26 }, // 겉뜻 줄
  { file: 'sfx_cc0/chime.wav', from: 233, vol: 0.28 }, // 7.77 속뜻 뒤집기
  { file: 'sfx_cc0/whoosh.wav', from: 366, vol: 0.24 }, // 카드 2
  { file: 'sfx_cc0/pop.wav', from: 372, vol: 0.26 },
  { file: 'sfx_cc0/chime.wav', from: 407, vol: 0.28 }, // 13.57 속뜻 뒤집기
  { file: 'sfx_cc0/whoosh.wav', from: 591, vol: 0.24 }, // 끝 칸
  { file: 'sfx_cc0/sparkle.wav', from: 594, vol: 0.26 },
];
// 배경음 — 말 밑에 0.24로 깔고 23.6~24.4초에 0으로 잦아든다
export const BGM_VOL = 0.24;
export const BGM_FADE: readonly [number, number] = [23.6, 24.4];
// 속뜻이 뒤집히는 때(초) — chime과 같은 프레임
export const FLIP: readonly [number, number] = [233 / 30, 407 / 30];
