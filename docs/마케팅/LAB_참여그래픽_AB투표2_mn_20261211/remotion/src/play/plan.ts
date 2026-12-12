// 장면 차례 — 시작 · 끝은 30fps 프레임 번호 그대로다. 합 828프레임 = 27.6초.
// 바탕은 백 → 흑 → 백 → 흑 → 백(전날 12-18 편이 흑이라 첫 장면 · 표지를 백으로 대비한다).
// 라운드 장면의 spot은 한국어 소리에 맞춰 A · B 카드가 켜지는 [시작, 끝) 프레임이다.
//   01: A 9.70~10.60초 · B 10.62~11.50초 / 02: A 16.12~16.86초 · B 16.88~17.60초 / 03: A 21.48~22.18초 · B 22.20~23.00초
export type Span = readonly [number, number];
export type Scene =
  | { kind: 'hook' | 'cta'; from: number; to: number; dark: boolean }
  | { kind: 'round'; round: number; from: number; to: number; dark: boolean; spot: { a: Span; b: Span } };

export const SCENES: Scene[] = [
  { kind: 'hook', from: 0, to: 147, dark: false },
  { kind: 'round', round: 0, from: 147, to: 345, dark: true, spot: { a: [291, 318], b: [319, 345] } },
  { kind: 'round', round: 1, from: 345, to: 528, dark: false, spot: { a: [484, 506], b: [506, 528] } },
  { kind: 'round', round: 2, from: 528, to: 690, dark: true, spot: { a: [644, 665], b: [666, 690] } },
  { kind: 'cta', from: 690, to: 828, dark: false },
];
