// 장면 차례와 길이(초) — 합 23.6초(708프레임). 바탕은 흑 → 종이 → 흑 → 종이 → 흑으로 번갈아 간다.
export type SceneKind = 'hook' | 'quote' | 'write' | 'tip' | 'cta';
export type ScenePlan = { kind: SceneKind; sec: number; dark: boolean };

export const SCENE_PLAN: ScenePlan[] = [
  { kind: 'hook', sec: 3.0, dark: true },
  { kind: 'quote', sec: 3.0, dark: false },
  { kind: 'write', sec: 5.4, dark: true },
  { kind: 'tip', sec: 6.6, dark: false },
  { kind: 'cta', sec: 5.6, dark: true },
];
