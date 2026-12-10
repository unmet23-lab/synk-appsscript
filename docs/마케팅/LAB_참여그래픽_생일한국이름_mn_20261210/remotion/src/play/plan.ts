// 장면 차례와 길이(초) — 합 22.0초. 바탕은 흑 → 종이 → 흑 → 종이 → 흑으로 번갈아 간다.
export type SceneKind = 'hook' | 'months' | 'days' | 'example' | 'cta';
export type ScenePlan = { kind: SceneKind; sec: number; dark: boolean };

export const SCENE_PLAN: ScenePlan[] = [
  { kind: 'hook', sec: 2.6, dark: true },
  { kind: 'months', sec: 3.8, dark: false },
  { kind: 'days', sec: 4.7, dark: true },
  { kind: 'example', sec: 5.1, dark: false },
  { kind: 'cta', sec: 5.8, dark: true },
];
