// 화면 문구 정본 — 확정 문구표(2026-12-12). 한 글자도 바꾸지 않는다.
export type Pick = { mn: string; ko: string; mean: string };
export type Example = { eq: string; ko: string; mean: string };

export const BRAND = 'SYNK LAB';
export const HANDLE = "@synk.jp";
export const TITLE = "韓国ドラマであなたはどの役？";
export const SUB = "誕生月 + 好きな色";
// 첫 장면 미니 칩 2행 × 4열
export const CHIPS: readonly [readonly string[], readonly string[]] = [
  ['차가운', '다정한', '엉뚱한', '카리스마'],
  ['재벌', '의사', '형사', '배우'],
];
// 첫 장면 대표 카드
export const HOOK_CARD = { eq: "4月 + 黒", ko: "다정한 재벌" };
export const STEP1 = "1. 誕生月";
export const ROWS1: Pick[] = [
  { mn: "1〜3月", ko: "차가운", mean: "クールな" },
  { mn: "4〜6月", ko: "다정한", mean: "優しい" },
  { mn: "7〜9月", ko: "엉뚱한", mean: "天然な" },
  { mn: "10〜12月", ko: "카리스마", mean: "カリスマ" },
];
export const STEP2 = "2. 好きな色";
export const ROWS2: Pick[] = [
  { mn: "黒", ko: "재벌", mean: "財閥2世" },
  { mn: "白", ko: "의사", mean: "医者" },
  { mn: "青", ko: "형사", mean: "刑事" },
  { mn: "赤", ko: "배우", mean: "俳優" },
];
export const EX1: Example = { eq: "4月 + 黒", ko: "다정한 재벌", mean: "優しい財閥2世" };
export const EX2: Example = { eq: "11月 + 青", ko: "카리스마 형사", mean: "カリスマ刑事" };
export const CTA = {
  act: "ドラマの役、下の欄に書いてね！",
  badges: ['다정한 재벌', '카리스마 형사'],
  sub: "友達にも送って役柄をチェック！",
} as const;
