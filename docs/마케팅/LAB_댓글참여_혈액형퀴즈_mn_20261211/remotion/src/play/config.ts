// 이 편의 값 — LAB 댓글참여 「혈액형 한국어 성격 단어」 몽골어 편(2026-12-18 09:00 칸). 문구는 copy.ts, 장면 길이는 plan.ts.
export const CONFIG = {
  lang: 'mn',
  kind: '댓글참여',
  format: '참여한글퀴즈',
  slotDate: '2026-12-18',
} as const;

// 소리 — remotion/public/ 아래 파일과 시작 프레임(30fps) · 크기. 파일은 로컬에서 놓는다.
// 0.15 · 2.95 · 20.35초처럼 반 프레임에 걸리는 자리는 뒤 프레임으로 올렸다(0.017초). 말끼리는 겹치지 않는다.
export type Cue = { file: string; from: number; vol: number };
export const BGM = 'bgm.wav';
export const CUES: Cue[] = [
  { file: 'vo_mn/bt_v1.wav', from: 5, vol: 1 }, // 0.15 ~ 2.87
  { file: 'vo_mn/bt_v2.wav', from: 89, vol: 1 }, // 2.95 ~ 6.30
  { file: 'vo_mn/bt_v3.wav', from: 192, vol: 1 }, // 6.40 ~ 9.30
  { file: 'vo_ko/bt_a.wav', from: 284, vol: 1 }, // 9.45 ~ 10.23 「다정해」
  { file: 'vo_ko/bt_b.wav', from: 314, vol: 1 }, // 10.45 ~ 11.38 「자유로워」
  { file: 'vo_ko/bt_o.wav', from: 347, vol: 1 }, // 11.55 ~ 12.34 「든든해」
  { file: 'vo_ko/bt_ab.wav', from: 377, vol: 1 }, // 12.55 ~ 13.47 「독특해」
  { file: 'vo_mn/bt_v4.wav', from: 417, vol: 1 }, // 13.90 ~ 16.80
  { file: 'vo_ko/bt_ab.wav', from: 510, vol: 1 }, // 17.00 ~ 17.90 「독특해」(획순 완성 뒤)
  { file: 'vo_mn/bt_v5.wav', from: 543, vol: 1 }, // 18.10 ~ 19.97
  { file: 'vo_mn/bt_v6.wav', from: 611, vol: 1 }, // 20.35 ~ 25.39
  { file: 'sfx_cc0/whoosh.wav', from: 0, vol: 0.24 },
  { file: 'sfx_cc0/whoosh.wav', from: 411, vol: 0.24 },
  { file: 'sfx_cc0/whoosh.wav', from: 603, vol: 0.24 },
  { file: 'sfx_cc0/pop.wav', from: 189, vol: 0.28 },
  { file: 'sfx_cc0/sparkle.wav', from: 507, vol: 0.3 },
  { file: 'sfx_cc0/chime.wav', from: 607, vol: 0.28 },
];
// 배경음 — 말이 있는 동안 0.26, 말이 쉬는 두 구간만 0.44(오르내림은 구간 안에서 끝난다). 25.2~26.0초에 0으로 잦아든다.
export const BGM_LOW = 0.26;
export const BGM_HIGH = 0.44;
export const BGM_RAMP = 0.12;
export const BGM_OPEN: readonly (readonly [number, number])[] = [[13.48, 13.9], [19.98, 20.36]];
export const BGM_FADE: readonly [number, number] = [25.2, 26.0];
