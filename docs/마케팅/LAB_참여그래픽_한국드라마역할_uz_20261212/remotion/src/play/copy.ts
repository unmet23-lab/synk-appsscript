// 화면 문구 정본 — 확정 문구표(2026-12-12). 한 글자도 바꾸지 않는다.
export type Pick = { mn: string; ko: string; mean: string };
export type Example = { eq: string; ko: string; mean: string };

export const BRAND = 'SYNK LAB';
export const HANDLE = "@synklab.uz";
export const TITLE = "Koreys dramasida qaysi rolni o'ynardingiz?";
export const SUB = "Tug'ilgan oy + Sevimli rang";
// 첫 장면 미니 칩 2행 × 4열
export const CHIPS: readonly [readonly string[], readonly string[]] = [
  ['차가운', '다정한', '엉뚱한', '카리스마'],
  ['재벌', '의사', '형사', '배우'],
];
// 첫 장면 대표 카드
export const HOOK_CARD = { eq: "Aprel + Qora", ko: "다정한 재벌" };
export const STEP1 = "1. Tug'ilgan oy";
export const ROWS1: Pick[] = [
  { mn: "Yanvar–Mart", ko: "차가운", mean: "sovuqqon" },
  { mn: "Aprel–Iyun", ko: "다정한", mean: "mehribon" },
  { mn: "Iyul–Sentabr", ko: "엉뚱한", mean: "g'ayrioddiy, hazilkash" },
  { mn: "Oktabr–Dekabr", ko: "카리스마", mean: "xarizmatik" },
];
export const STEP2 = "2. Sevimli rang";
export const ROWS2: Pick[] = [
  { mn: "Qora", ko: "재벌", mean: "boy merosxo'r" },
  { mn: "Oq", ko: "의사", mean: "shifokor" },
  { mn: "Ko'k", ko: "형사", mean: "detektiv" },
  { mn: "Qizil", ko: "배우", mean: "aktyor" },
];
export const EX1: Example = { eq: "Aprel + Qora", ko: "다정한 재벌", mean: "Mehribon boy merosxo'r" };
export const EX2: Example = { eq: "Noyabr + Ko'k", ko: "카리스마 형사", mean: "Xarizmatik detektiv" };
export const CTA = {
  act: "Sizga qaysi qahramon tushdi? Pastda qoldiring!",
  badges: ['다정한 재벌', '카리스마 형사'],
  sub: "Do'stingizga yuborib, uning rolini ham ko'ring!",
} as const;
