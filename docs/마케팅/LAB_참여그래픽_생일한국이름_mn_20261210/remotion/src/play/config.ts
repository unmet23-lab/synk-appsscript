// 이 편의 값 — LAB 참여그래픽 「생일한국이름」 몽골어 첫 편(2026-12-11 칸). 문구는 copy.ts, 장면 길이는 plan.ts.
// 예시 생일은 07 · 15로 고정이다(게시 날짜와 묶지 않는다). 성은 두 달이, 이름은 날 끝자리가 나눠 써서 이름만으로 생일이 풀리지 않는다(GB3).
export const CONFIG = {
  lang: 'mn',
  kind: '참여그래픽',
  format: '생일한국이름',
  slotDate: '2026-12-11',
} as const;

// 소리 — remotion/public/ 아래 파일과 시작 초 · 크기. 파일은 로컬에서 놓는다(목소리와 배경음은 -16 LUFS로 맞춘 것).
export type Cue = { file: string; at: number; vol: number };
export const BGM = 'bgm.wav';
export const CUES: Cue[] = [
  { file: 'vo_mn/mn_hook.wav', at: 0.15, vol: 1 },
  { file: 'vo_mn/mn_months.wav', at: 2.75, vol: 1 },
  { file: 'vo_mn/mn_days.wav', at: 6.55, vol: 1 },
  { file: 'vo_mn/mn_example.wav', at: 11.2, vol: 1 },
  { file: 'vo_mn/mn_cta.wav', at: 16.35, vol: 1 },
  { file: 'vo_ko/ex_han.wav', at: 13.48, vol: 1.05 },
  { file: 'vo_ko/ex_siu.wav', at: 14.02, vol: 1.05 },
  { file: 'vo_ko/ex_full.wav', at: 14.68, vol: 1.08 },
  { file: 'sfx_cc0/whoosh.wav', at: 0.06, vol: 0.22 },
  { file: 'sfx_cc0/whoosh.wav', at: 2.6, vol: 0.18 },
  { file: 'sfx_cc0/whoosh.wav', at: 6.4, vol: 0.18 },
  { file: 'sfx_cc0/pop.wav', at: 5.55, vol: 0.34 },
  { file: 'sfx_cc0/pop.wav', at: 10.15, vol: 0.34 },
  { file: 'sfx_cc0/sparkle.wav', at: 14.62, vol: 0.25 },
  { file: 'sfx_cc0/chime.wav', at: 16.22, vol: 0.24 },
];
// 배경음 — 말이 있는 동안 0.30, 말이 없는 읽기 구간만 0.48. 오르내림(0.2초)은 구간 안에서 끝나 말과 겹치지 않는다.
export const BGM_LOW = 0.3;
export const BGM_HIGH = 0.48;
export const BGM_RAMP = 0.2;
export const BGM_OPEN: readonly (readonly [number, number])[] = [[1.95, 2.7], [4.55, 6.5], [8.95, 11.15]];
export const BGM_FADE: readonly [number, number] = [21.2, 22.0];
