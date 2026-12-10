// 이 편의 값 — LAB 참여그래픽 「3초발음퀴즈」 몽골어(2026-12-12 09:00 칸). 첫 문제는 답을 보이고, 둘째 문제는 답을 댓글로 남긴다.
export const CONFIG = { lang: 'mn', kind: '참여그래픽', format: '3초발음퀴즈', slotDate: '2026-12-12', options: ['달', '딸', '탈'], answer: 2 } as const;

export type Cue = { file: string; at: number; vol: number };
// 때(초) — 장면 · 소리 · 세기가 모두 여기서 나온다
export const R1 = { from: 4.3, plays: [4.75, 5.65], count: 6.35, reveal: 9.35, to: 12.1 };
export const R2 = { from: 12.1, plays: [15.2, 16.1], count: 16.8, reveal: 19.8, to: 19.8 };
export const CTA_FROM = 19.8;
export const TOTAL_SEC = 23.8;
export const CUES: Cue[] = [
  { file: 'vo_ko/ttal.wav', at: 0.1, vol: 1.15 },
  { file: 'vo_mn/hook.wav', at: 0.75, vol: 1 },
  ...R1.plays.map((at) => ({ file: 'vo_ko/ttal.wav', at, vol: 1.15 })),
  { file: 'vo_ko/ttal.wav', at: R1.reveal + 0.25, vol: 1.15 },
  { file: 'vo_mn/r2.wav', at: R2.from + 0.1, vol: 1 },
  ...R2.plays.map((at) => ({ file: 'vo_ko/pul.wav', at, vol: 1.15 })),
  { file: 'vo_mn/cta.wav', at: CTA_FROM + 0.15, vol: 1 },
  { file: 'vo_ko/pul.wav', at: CTA_FROM + 2.2, vol: 1.15 },
  { file: 'sfx_cc0/whoosh.wav', at: R1.from - 0.05, vol: 0.18 },
  { file: 'sfx_cc0/whoosh.wav', at: R2.from - 0.05, vol: 0.18 },
  { file: 'sfx_cc0/whoosh.wav', at: CTA_FROM - 0.05, vol: 0.18 },
  ...[R1.count, R1.count + 1, R1.count + 2, R2.count, R2.count + 1, R2.count + 2].map((at) => ({ file: 'sfx_cc0/pop.wav', at, vol: 0.3 })),
  { file: 'sfx_cc0/chime.wav', at: R1.reveal, vol: 0.26 },
];
export const BGM = 'bgm.wav';
export const BGM_VOL = 0.26;
