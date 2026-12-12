// 장면 차례와 길이(초) — 합 29.4초(882프레임). 바탕은 끝까지 순수 흑(#0A0A0A).
export type SceneKind = 'hook' | 'step1' | 'step2' | 'example' | 'cta';
export type ScenePlan = { kind: SceneKind; sec: number };

export const SCENE_PLAN: ScenePlan[] = [
  { kind: 'hook', sec: 4.0 }, // 0.00 ~ 4.00
  { kind: 'step1', sec: 4.2 }, // 4.00 ~ 8.20
  { kind: 'step2', sec: 5.0 }, // 8.20 ~ 13.20
  { kind: 'example', sec: 10.7 }, // 13.20 ~ 23.90
  { kind: 'cta', sec: 5.5 }, // 23.90 ~ 29.40
];
