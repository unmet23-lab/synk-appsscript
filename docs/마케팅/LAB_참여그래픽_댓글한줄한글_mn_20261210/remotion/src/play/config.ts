// 이 편의 값 — LAB 참여그래픽 「댓글한줄한글」 몽골어 편(2026-12-15 09:00 칸). 문구는 copy.ts, 장면 길이는 plan.ts.
export const CONFIG = {
  lang: 'mn',
  kind: '참여그래픽',
  format: '댓글한줄한글',
  slotDate: '2026-12-15',
} as const;

// 소리 — remotion/public/ 아래 파일과 시작 프레임(30fps) · 크기. 파일은 로컬에서 놓는다(목소리와 배경음은 -16 LUFS로 맞춘 것).
export type Cue = { file: string; from: number; vol: number };
export const BGM = 'bgm.wav';
export const CUES: Cue[] = [
  // 몽골어 내레이션 — cm_m1 0.17~2.77 · cm_m2 3.17~5.61 · cm_m3 6.17~8.23 · cm_m4 11.53~16.95 · cm_m5 18.13~23.30초
  { file: 'vo_mn/cm_m1.wav', from: 5, vol: 1 },
  { file: 'vo_mn/cm_m2.wav', from: 95, vol: 1 },
  { file: 'vo_mn/cm_m3.wav', from: 185, vol: 1 },
  { file: 'vo_mn/cm_m4.wav', from: 346, vol: 1 },
  { file: 'vo_mn/cm_m5.wav', from: 544, vol: 1 },
  // 한국어 소진 발음 — 천천히 8.37~9.42 · 자연스럽게 9.83~10.89 · 반말 17.07~17.84초
  { file: 'vo_ko/cm_slow.wav', from: 251, vol: 1 },
  { file: 'vo_ko/cm_nat.wav', from: 295, vol: 1 },
  { file: 'vo_ko/cm_casual.wav', from: 512, vol: 1 },
  // CC0 효과음
  { file: 'sfx_cc0/whoosh.wav', from: 0, vol: 0.24 },
  { file: 'sfx_cc0/whoosh.wav', from: 178, vol: 0.24 },
  { file: 'sfx_cc0/whoosh.wav', from: 340, vol: 0.24 },
  { file: 'sfx_cc0/whoosh.wav', from: 538, vol: 0.24 },
  { file: 'sfx_cc0/pop.wav', from: 91, vol: 0.28 },
  { file: 'sfx_cc0/pop.wav', from: 510, vol: 0.28 },
  { file: 'sfx_cc0/sparkle.wav', from: 293, vol: 0.3 },
  { file: 'sfx_cc0/chime.wav', from: 541, vol: 0.28 },
];
// 배경음 — 말이 있는 동안 0.30, 말이 없는 호흡 구간만 0.46. 오르내림(0.1초)은 구간 안에서 끝나 말과 겹치지 않는다.
export const BGM_LOW = 0.3;
export const BGM_HIGH = 0.46;
export const BGM_RAMP = 0.1;
export const BGM_OPEN: readonly (readonly [number, number])[] = [[2.8, 3.15], [5.64, 6.15], [9.43, 9.83], [10.91, 11.51]];
export const BGM_FADE: readonly [number, number] = [22.8, 23.6];
