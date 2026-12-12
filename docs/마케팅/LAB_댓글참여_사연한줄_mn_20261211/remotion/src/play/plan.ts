// 장면 차례와 길이(초) — 합 27.6초(828프레임). 바탕은 종이(가운데 큰 흑 인용 카드) → 흑 → 종이 → 흑.
// 첫 장면은 종이 바탕 + 큰 흑 카드라 12-18 혈액형퀴즈(전면 흑) · 12-19 AB투표2(전면 종이)와 둘 다 다르고, 끝 장면은 두 편의 종이 끝과 반대인 흑이다.
export type SceneKind = 'hook' | 'write' | 'note' | 'cta';
export type ScenePlan = { kind: SceneKind; sec: number; dark: boolean };

export const SCENE_PLAN: ScenePlan[] = [
  { kind: 'hook', sec: 5.5, dark: false },
  { kind: 'write', sec: 8.7, dark: true },
  { kind: 'note', sec: 7.4, dark: false },
  { kind: 'cta', sec: 6.0, dark: true },
];
