// 장면 차례 — 시작 · 끝은 30fps 프레임 번호 그대로다. 합 948프레임 = 31.6초.
// 바탕은 종이 → 흑 → 종이 → 흑 → 종이(첫 장면 · 표지 #FAF8F4).
// 라운드 장면의 spot은 A · B 카드가 켜지는 [시작, 끝) 프레임이다 — 01 · 02는 한국어 소리에 맞추고, 소리가 없는 03은 v4 끝 무렵에 번갈아 켠다.
//   01: A 10.20초~ · B 11.21초~ / 02: A 18.22초~ · B 19.49초~ / 03: A 24.50초~ · B 25.43초~
export type Span = readonly [number, number];
export type Scene =
  | { kind: 'hook' | 'cta'; from: number; to: number; dark: boolean }
  | { kind: 'round'; round: number; from: number; to: number; dark: boolean; spot: { a: Span; b: Span } };

export const SCENES: Scene[] = [
  { kind: 'hook', from: 0, to: 135, dark: false },
  { kind: 'round', round: 0, from: 135, to: 366, dark: true, spot: { a: [306, 335], b: [336, 366] } },
  { kind: 'round', round: 1, from: 366, to: 615, dark: false, spot: { a: [547, 584], b: [585, 615] } },
  { kind: 'round', round: 2, from: 615, to: 792, dark: true, spot: { a: [735, 762], b: [763, 792] } },
  { kind: 'cta', from: 792, to: 948, dark: false },
];
