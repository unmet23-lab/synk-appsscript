// 장면 차례와 길이(초) — 합 26.0초(780프레임). 바탕은 흑 → 종이 → 흑 → 종이로 번갈아 간다.
export type SceneKind = 'hook' | 'grid' | 'example' | 'cta';
export type ScenePlan = { kind: SceneKind; sec: number; dark: boolean };

export const SCENE_PLAN: ScenePlan[] = [
  { kind: 'hook', sec: 6.3, dark: true }, // 0.00 ~ 6.30
  { kind: 'grid', sec: 7.5, dark: false }, // 6.30 ~ 13.80
  { kind: 'example', sec: 6.4, dark: true }, // 13.80 ~ 20.20
  { kind: 'cta', sec: 5.8, dark: false }, // 20.20 ~ 26.00
];
