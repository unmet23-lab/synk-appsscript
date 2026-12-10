// 장면 차례 — 시작 · 끝은 30fps 프레임 번호 그대로다(초로 적으면 4.55초 같은 반 프레임에서 한 장 밀린다). 합 774프레임 = 25.8초.
// 바탕은 백 → 흑 → 백 → 흑 → 백(12-13 · 12-15 편이 흑 시작 · 흑 끝이라 가운데 편은 극성을 뒤집는다). 라운드 장면의 spot은 한국어 소리에 맞춰 A · B 카드가 켜지는 [시작, 끝) 프레임이다.
export type Span = readonly [number, number];
export type Scene =
  | { kind: 'hook' | 'cta'; from: number; to: number; dark: boolean }
  | { kind: 'round'; round: number; from: number; to: number; dark: boolean; spot: { a: Span; b: Span } };

export const SCENES: Scene[] = [
  { kind: 'hook', from: 0, to: 136, dark: false },
  { kind: 'round', round: 0, from: 136, to: 310, dark: true, spot: { a: [257, 281], b: [284, 305] } },
  { kind: 'round', round: 1, from: 310, to: 480, dark: false, spot: { a: [431, 452], b: [455, 473] } },
  { kind: 'round', round: 2, from: 480, to: 639, dark: true, spot: { a: [598, 611], b: [614, 630] } },
  { kind: 'cta', from: 639, to: 774, dark: false },
];
