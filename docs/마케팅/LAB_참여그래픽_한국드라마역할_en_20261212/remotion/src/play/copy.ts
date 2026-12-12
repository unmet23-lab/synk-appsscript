// 화면 문구 정본 — 확정 문구표(2026-12-12). 한 글자도 바꾸지 않는다.
export type Pick = { mn: string; ko: string; mean: string };
export type Example = { eq: string; ko: string; mean: string };

export const BRAND = 'SYNK LAB';
export const HANDLE = "@synklabusa";
export const TITLE = "What's your K-drama role?";
export const SUB = "Birth month + Favorite color";
// 첫 장면 미니 칩 2행 × 4열
export const CHIPS: readonly [readonly string[], readonly string[]] = [
  ['차가운', '다정한', '엉뚱한', '카리스마'],
  ['재벌', '의사', '형사', '배우'],
];
// 첫 장면 대표 카드
export const HOOK_CARD = { eq: "April + Black", ko: "다정한 재벌" };
export const STEP1 = "1. Birth month";
export const ROWS1: Pick[] = [
  { mn: "Jan–Mar", ko: "차가운", mean: "cold & aloof" },
  { mn: "Apr–Jun", ko: "다정한", mean: "warm & caring" },
  { mn: "Jul–Sep", ko: "엉뚱한", mean: "quirky & fun" },
  { mn: "Oct–Dec", ko: "카리스마", mean: "charismatic" },
];
export const STEP2 = "2. Favorite color";
export const ROWS2: Pick[] = [
  { mn: "Black", ko: "재벌", mean: "chaebol heir" },
  { mn: "White", ko: "의사", mean: "doctor" },
  { mn: "Blue", ko: "형사", mean: "detective" },
  { mn: "Red", ko: "배우", mean: "actor" },
];
export const EX1: Example = { eq: "April + Black", ko: "다정한 재벌", mean: "Warm chaebol heir" };
export const EX2: Example = { eq: "November + Blue", ko: "카리스마 형사", mean: "Charismatic detective" };
export const CTA = {
  act: "Share your K-drama character below!",
  badges: ['다정한 재벌', '카리스마 형사'],
  sub: "Send this to a friend to see their role!",
} as const;
