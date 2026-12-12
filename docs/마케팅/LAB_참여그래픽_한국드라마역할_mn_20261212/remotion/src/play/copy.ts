// 화면 문구 정본 — 확정 문구표(2026-12-12). 한 글자도 바꾸지 않는다.
export type Pick = { mn: string; ko: string; mean: string };
export type Example = { eq: string; ko: string; mean: string };

export const BRAND = 'SYNK LAB';
export const HANDLE = '@synk.mn';
export const TITLE = 'Солонгос драманд та ямар дүрд тоглох вэ?';
export const SUB = 'Төрсөн сар + Дуртай өнгө';
// 첫 장면 미니 칩 2행 × 4열
export const CHIPS: readonly [readonly string[], readonly string[]] = [
  ['차가운', '다정한', '엉뚱한', '카리스마'],
  ['재벌', '의사', '형사', '배우'],
];
// 첫 장면 대표 카드
export const HOOK_CARD = { eq: '4-р сар + Хар', ko: '다정한 재벌' };
export const STEP1 = '1. Төрсөн сар';
export const ROWS1: Pick[] = [
  { mn: '1–3-р сар', ko: '차가운', mean: 'хүйтэн төрхтэй' },
  { mn: '4–6-р сар', ko: '다정한', mean: 'халамжтай' },
  { mn: '7–9-р сар', ko: '엉뚱한', mean: 'этгээд, хөгжилтэй' },
  { mn: '10–12-р сар', ko: '카리스마', mean: 'сүр хүчтэй' },
];
export const STEP2 = '2. Дуртай өнгө';
export const ROWS2: Pick[] = [
  { mn: 'Хар', ko: '재벌', mean: 'баян өв залгамжлагч' },
  { mn: 'Цагаан', ko: '의사', mean: 'эмч' },
  { mn: 'Цэнхэр', ko: '형사', mean: 'мөрдөгч' },
  { mn: 'Улаан', ko: '배우', mean: 'жүжигчин' },
];
export const EX1: Example = { eq: '4-р сар + Хар', ko: '다정한 재벌', mean: 'Халамжтай баян өв залгамжлагч' };
export const EX2: Example = { eq: '11-р сар + Цэнхэр', ko: '카리스마 형사', mean: 'Сүр хүчтэй мөрдөгч' };
export const CTA = {
  act: 'Өөрийнхөө дүрийг сэтгэгдэл хэсэгт бичээрэй!',
  badges: ['다정한 재벌', '카리스마 형사'],
  sub: 'Найздаа илгээгээд дүрийг нь хараарай!',
} as const;
