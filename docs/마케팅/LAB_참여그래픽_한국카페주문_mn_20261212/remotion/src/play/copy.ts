// 화면 문구 정본 — 확정 문구표(2026-12-12). 한 글자도 바꾸지 않는다.
export type Pick = { mn: string; ko: string; mean: string };
export type Example = { eq: string; ko: string; mean: string };

export const BRAND = 'SYNK LAB';
export const HANDLE = '@synk.mn';
export const TITLE = 'Солонгос кафед танд ямар уух зүйл тохирох вэ?';
export const SUB = 'Төрсөн сар + Дуртай цаг агаар';
// 첫 장면 미니 칩 2행 × 4열
export const CHIPS: readonly [readonly string[], readonly string[]] = [
  ['달콤한', '시원한', '고소한', '상큼한'],
  ['아메리카노', '말차 라떼', '스무디', '유자차'],
];
// 첫 장면 대표 카드
export const HOOK_CARD = { eq: '2-р сар + Бороотой', ko: '달콤한 말차 라떼' };
export const STEP1 = '1. Төрсөн сар';
export const ROWS1: Pick[] = [
  { mn: '1–3-р сар', ko: '달콤한', mean: 'чихэрлэг' },
  { mn: '4–6-р сар', ko: '시원한', mean: 'сэнгэнэсэн' },
  { mn: '7–9-р сар', ko: '고소한', mean: 'самарлаг, сайхан үнэртэй' },
  { mn: '10–12-р сар', ko: '상큼한', mean: 'сэргээм, хөнгөн исгэлэн' },
];
export const STEP2 = '2. Дуртай цаг агаар';
export const ROWS2: Pick[] = [
  { mn: 'Нартай өдөр', ko: '아메리카노', mean: 'американо' },
  { mn: 'Бороотой өдөр', ko: '말차 라떼', mean: 'матча латте' },
  { mn: 'Сэрүүхэн өдөр', ko: '딸기 스무디', mean: 'гүзээлзгэний смүүти' },
  { mn: 'Цастай өдөр', ko: '유자차', mean: 'юүжа цай' },
];
export const EX1: Example = { eq: '2-р сар + Бороотой өдөр', ko: '달콤한 말차 라떼', mean: 'Чихэрлэг матча латте' };
export const EX2: Example = { eq: '11-р сар + Цастай өдөр', ko: '상큼한 유자차', mean: 'Сэргээм юүжа цай' };
export const CTA = {
  act: 'Танд ямар уух зүйл таарсан бэ? Доор үлдээгээрэй!',
  badges: ['달콤한 말차 라떼', '상큼한 유자차'],
  sub: 'Хамт кофе уух найздаа илгээгээрэй!',
} as const;
