// 이 편의 값 — LAB 참여그래픽 「12간지성격」 몽골어 편(2026-12-13 09:00 칸). 문구는 copy.ts, 장면 길이는 plan.ts.
// 예시는 용띠(Луу) → 당당해로 고정한다.
export const CONFIG = {
  lang: 'mn',
  kind: '참여그래픽',
  format: '12간지성격',
  slotDate: '2026-12-13',
} as const;

// 소리 — remotion/public/ 아래 파일과 시작 프레임(30fps) · 크기. 파일은 로컬에서 놓는다.
// 몽골어 해설과 소진 「당당해」는 서로 겹치지 않는다(z_m4a 끝 15.15 → 당당해 15.27~15.99 → z_m4b 16.13).
export type Cue = { file: string; from: number; vol: number };
export const BGM = 'bgm.wav';
export const CUES: Cue[] = [
  { file: 'vo_mn/z_m1.wav', from: 6, vol: 1 }, // 0.20 ~ 2.50
  { file: 'vo_mn/z_m2.wav', from: 92, vol: 1 }, // 3.07 ~ 6.04
  { file: 'vo_mn/z_m3.wav', from: 236, vol: 1 }, // 7.87 ~ 10.86
  { file: 'vo_mn/z_m4a.wav', from: 380, vol: 1 }, // 12.67 ~ 15.15
  { file: 'vo_mn/z_m4b.wav', from: 484, vol: 1 }, // 16.13 ~ 17.88
  { file: 'vo_mn/z_m5.wav', from: 544, vol: 1 }, // 18.13 ~ 23.77
  { file: 'vo_ko/z_dangdang.wav', from: 458, vol: 1 }, // 15.27 ~ 15.99 「당당해!」
  { file: 'sfx_cc0/whoosh.wav', from: 0, vol: 0.24 },
  { file: 'sfx_cc0/whoosh.wav', from: 228, vol: 0.24 },
  { file: 'sfx_cc0/whoosh.wav', from: 537, vol: 0.24 },
  { file: 'sfx_cc0/pop.wav', from: 87, vol: 0.28 },
  { file: 'sfx_cc0/pop.wav', from: 231, vol: 0.28 },
  { file: 'sfx_cc0/sparkle.wav', from: 456, vol: 0.3 },
  { file: 'sfx_cc0/chime.wav', from: 541, vol: 0.28 },
];
// 배경음 — 말이 있는 동안 0.30, 말이 없는 읽기 구간만 0.48(0.2초 오르내림은 구간 안에서 끝난다). 23.2~24.0초에 0으로 잦아든다.
export const BGM_LOW = 0.3;
export const BGM_HIGH = 0.48;
export const BGM_RAMP = 0.2;
export const BGM_OPEN: readonly (readonly [number, number])[] = [[6.05, 7.75], [10.88, 12.55]];
export const BGM_FADE: readonly [number, number] = [23.2, 24.0];
