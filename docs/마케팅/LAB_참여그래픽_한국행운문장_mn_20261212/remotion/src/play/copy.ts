// 화면 문구 정본 — 확정 문구표(2026-12-12). 한 글자도 바꾸지 않는다.
export type Pick = { mn: string; ko: string; mean: string };
export type Example = { eq: string; ko: string; mean: string };

export const BRAND = 'SYNK LAB';
export const HANDLE = '@synk.mn';
export const TITLE = 'Таны 2027 оны азын солонгос өгүүлбэр юу вэ?';
export const SUB = 'Утасны дугаарын сүүлийн 2 тоо';
// 첫 장면 미니 칩 2행 × 4열
export const CHIPS: readonly [readonly string[], readonly string[]] = [
  ['올해 꼭', '갑자기', '곧바로', '기대 이상'],
  ['대박 나요!', '사랑에 빠져요!', '서울에 가요!', '부자 돼요!'],
];
// 첫 장면 대표 카드
export const HOOK_CARD = { eq: '47', ko: '갑자기 서울에 가요!' };
export const STEP1 = '1. Сүүлийнхээс өмнөх тоо';
export const ROWS1: Pick[] = [
  { mn: '0 · 1 · 2', ko: '올해 꼭', mean: 'Энэ жил заавал' },
  { mn: '3 · 4 · 5', ko: '갑자기', mean: 'Гэнэт' },
  { mn: '6 · 7', ko: '곧바로', mean: 'Тун удахгүй' },
  { mn: '8 · 9', ko: '기대 이상으로', mean: 'Төсөөлснөөс илүү' },
];
export const STEP2 = '2. Хамгийн сүүлийн тоо';
export const ROWS2: Pick[] = [
  { mn: '0 · 1 · 2', ko: '대박 나요!', mean: 'Их амжилт олно!' },
  { mn: '3 · 4 · 5', ko: '사랑에 빠져요!', mean: 'Дурлана!' },
  { mn: '6 · 7', ko: '서울에 가요!', mean: 'Сөүл явна!' },
  { mn: '8 · 9', ko: '부자 돼요!', mean: 'Баян болно!' },
];
export const EX1: Example = { eq: '47', ko: '갑자기 서울에 가요!', mean: 'Гэнэт Сөүл явна!' };
export const EX2: Example = { eq: '12', ko: '올해 꼭 대박 나요!', mean: 'Энэ жил заавал их амжилт олно!' };
export const CTA = {
  act: 'Танд 2027 оны ямар азын өгүүлбэр таарсан бэ?',
  badges: ['갑자기 서울에 가요!', '올해 꼭 대박 나요!'],
  sub: 'Сэтгэгдэл дээр бичээд найзтайгаа хуваалцаарай!',
} as const;
