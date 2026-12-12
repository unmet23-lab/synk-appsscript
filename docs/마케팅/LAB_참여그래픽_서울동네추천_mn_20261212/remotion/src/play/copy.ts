// 화면 문구 정본 — 확정 문구표(2026-12-12). 한 글자도 바꾸지 않는다. 대본은 검문/대본_mn.txt.
export type Pick = { key: string; ko: string; mean: string };
export type Example = { eq: string; ko: string; mean: string };

export const BRAND = 'SYNK LAB';
export const HANDLE = '@synk.mn';
export const TITLE = 'Сөүлд танд яг тохирох хороолол аль нь вэ?';
export const SUB = 'Төрсөн өдрийн сүүлийн тоо + Аяллын хэв маяг';
// 훅 미니 칩 2행 × 4열
export const CHIPS = [
  ['감성', '트렌디한', '활기찬', '전통적인'],
  ['명동', '성수', '북촌', '홍대'],
];
export const STEP1 = '1. Төрсөн өдрийн сүүлийн тоо';
export const DIGITS: Pick[] = [
  { key: '1 · 2 · 3', ko: '감성', mean: 'өвөрмөц уур амьсгалтай' },
  { key: '4 · 5', ko: '트렌디한', mean: 'загварлаг' },
  { key: '6 · 7 · 8', ko: '활기찬', mean: 'хөл хөдөлгөөнтэй, эрч хүчтэй' },
  { key: '9 · 0', ko: '전통적인', mean: 'уламжлалт' },
];
export const STEP2 = '2. Сөүлд хамгийн их хиймээр байгаа зүйл';
export const PLACES: Pick[] = [
  { key: 'Дэлгүүр хэсэх', ko: '명동', mean: 'Мёндун' },
  { key: 'Кафе орох', ko: '성수', mean: 'Сонсү' },
  { key: 'Зураг авах', ko: '북촌', mean: 'Бүкчон' },
  { key: 'Шөнийн зугаалга', ko: '홍대', mean: 'Хондэ' },
];
export const EX1: Example = { eq: '15-ны өдөр + Кафе', ko: '트렌디한 성수', mean: 'Загварлаг Сонсү' };
export const EX2: Example = { eq: '7-ны өдөр + Шөнийн зугаалга', ko: '활기찬 홍대', mean: 'Эрч хүчтэй Хондэ' };
export const CTA = { act: 'Аль хороолол таарснаа сэтгэгдэл дээр бичээрэй!', badges: ['트렌디한 성수', '활기찬 홍대'], sub: 'Сөүл рүү хамт аялах найздаа илгээгээрэй!' };
export const ARROW = '→';
