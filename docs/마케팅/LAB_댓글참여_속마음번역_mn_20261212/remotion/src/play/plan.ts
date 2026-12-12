// 장면 차례와 길이(초) — 합 24.4초(732프레임). 바탕은 끝까지 순수 흑(#0A0A0A).
export type SceneKind = 'hook' | 'c1' | 'c2' | 'cta';
export type ScenePlan = { kind: SceneKind; sec: number };

export const SCENE_PLAN: ScenePlan[] = [
  { kind: 'hook', sec: 3.5 }, // 0.00 ~ 3.50
  { kind: 'c1', sec: 8.7 }, // 3.50 ~ 12.20
  { kind: 'c2', sec: 7.5 }, // 12.20 ~ 19.70
  { kind: 'cta', sec: 4.7 }, // 19.70 ~ 24.40
];
