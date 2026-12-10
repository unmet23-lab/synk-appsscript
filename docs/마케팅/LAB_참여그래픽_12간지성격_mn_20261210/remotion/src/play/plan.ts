// 장면 차례와 길이(초) — 합 24.0초(720프레임). 바탕은 흑 → 종이 → 흑 → 종이 → 흑으로 번갈아 간다.
export type SceneKind = 'hook' | 'front' | 'back' | 'example' | 'cta';
export type ScenePlan = { kind: SceneKind; sec: number; dark: boolean };

export const SCENE_PLAN: ScenePlan[] = [
  { kind: 'hook', sec: 2.9, dark: true }, // 0.00 ~ 2.90
  { kind: 'front', sec: 4.8, dark: false }, // 2.90 ~ 7.70
  { kind: 'back', sec: 4.8, dark: true }, // 7.70 ~ 12.50
  { kind: 'example', sec: 5.5, dark: false }, // 12.50 ~ 18.00
  { kind: 'cta', sec: 6.0, dark: true }, // 18.00 ~ 24.00
];
