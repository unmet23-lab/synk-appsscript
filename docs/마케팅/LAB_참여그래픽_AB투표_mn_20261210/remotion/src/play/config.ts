// 이 편의 값 — LAB 참여그래픽 「AB투표」 몽골어(2026-12-14 09:00 KST 칸). 문구는 copy.ts, 장면은 plan.ts.
export const CONFIG = {
  lang: 'mn',
  kind: '참여그래픽',
  format: 'AB투표',
  slotDate: '2026-12-14',
} as const;

// 소리 — remotion/public/ 아래 파일과 시작 프레임(30fps) · 크기. 파일은 로컬에서 놓는다.
export type Cue = { file: string; from: number; vol: number };
const cues = (file: string, vol: number, froms: number[]): Cue[] => froms.map((from) => ({ file, from, vol }));
export const BGM = 'bgm.wav';
export const CUES: Cue[] = [
  { file: 'vo_mn/ab_m1.wav', from: 5, vol: 1 },
  { file: 'vo_mn/ab_m2.wav', from: 140, vol: 1 },
  { file: 'vo_mn/ab_m3.wav', from: 314, vol: 1 },
  { file: 'vo_mn/ab_m4.wav', from: 484, vol: 1 },
  { file: 'vo_mn/ab_m5.wav', from: 644, vol: 1 },
  { file: 'vo_ko/ab_1a.wav', from: 257, vol: 1 },
  { file: 'vo_ko/ab_1b.wav', from: 284, vol: 1 },
  { file: 'vo_ko/ab_2a.wav', from: 431, vol: 1 },
  { file: 'vo_ko/ab_2b.wav', from: 455, vol: 1 },
  { file: 'vo_ko/ab_3a.wav', from: 598, vol: 1 },
  { file: 'vo_ko/ab_3b.wav', from: 614, vol: 1 },
  ...cues('sfx_cc0/whoosh.wav', 0.24, [0, 135, 309, 479, 638]),
  ...cues('sfx_cc0/pop.wav', 0.26, [256, 283, 430, 454, 597, 613]),
  ...cues('sfx_cc0/chime.wav', 0.28, [640]),
];

// 배경음 — 말이 있는 동안 0.30, 라운드가 바뀌는 짧은 호흡에만 0.45, 25.00~25.80초에 0으로 잦아든다.
// BGM_OPEN은 앞 소리가 끝난 프레임 ~ 다음 내레이션이 시작하는 프레임이고, 오르내림(3프레임)도 그 안에서 끝나 말과 겹치지 않는다.
export const BGM_LOW = 0.3;
export const BGM_HIGH = 0.45;
export const BGM_RAMP = 3;
export const BGM_OPEN: readonly (readonly [number, number])[] = [[132, 140], [306, 314], [473, 484], [630, 644]];
export const BGM_FADE: readonly [number, number] = [750, 774];
