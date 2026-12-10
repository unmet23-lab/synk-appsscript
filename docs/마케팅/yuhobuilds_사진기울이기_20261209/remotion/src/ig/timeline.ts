// 칸 시각(초) — 기획.md 「짜임」과 같은 값. 말은 범수(음성/계획.json), 길이는 굽고 잰 값.
export const T = {
  hook: 0,
  tool: 3.3,
  use: 5.3,
  depth: 8.4,
  priv: 10.9,
  limit: 13.0,
  again: 16.2,
  cta: 18.4,
};
export const CTA_END = { dm: 22.4, post: 22.8 } as const;
export const VO = [
  { id: 'P1', at: 0.25 },
  { id: 'V2', at: 3.4 },
  { id: 'V3', at: 5.4 },
  { id: 'V4', at: 8.5 },
  { id: 'V5', at: 11.0 },
  { id: 'V6', at: 13.1 },
  { id: 'V7', at: 16.3 },
  { id: 'P2', at: 18.5 },
];
export const BGM = { file: 'bgm.wav', vol: 0.26, fadeOut: 0.6 };
// 실제 놀이터 녹화(rec/pg.mp4 · 540×960 2배를 1080×1920으로): 첫 화면 0~1.5초, 사진 넣음 8.96초, 준비 9.42초, 기울임 9.96초부터
// 12-10 고침: 한 문장 칸(2.0초)은 결과 칸이 자리 잡은 7.0초부터 꽃 사진만(0.95배로 8.9초까지), 쓰는 법 칸은 사진이 들어가기 직전 8.9초부터 — 배 사진은 한 번만 들어간다
export const PG = { first: 0.2, toolFrom: 7.0, toolRate: 0.95, useFrom: 8.9, uploaded: 8.96, ready: 9.42 };
