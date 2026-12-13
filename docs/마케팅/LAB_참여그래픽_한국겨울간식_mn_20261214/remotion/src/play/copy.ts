// 화면 문구 정본 — 확정 문구표(2026-12-14). 한 글자도 바꾸지 않는다.
export type Pick = { mn: string; ko: string; mean: string };
export type Example = { eq: string; ko: string; mean: string };

export const BRAND = 'SYNK LAB';
export const HANDLE = '@synk.mn';
export const TITLE = 'Солонгос өвлийн амттан: танд аль нь тохирох вэ?';
export const SUB = 'Төрсөн сар + Өвлийн дуртай мөч';
// 첫 장면 미니 칩 2행 × 4열
export const CHIPS: readonly [readonly string[], readonly string[]] = [
  ['따뜻한', '갓 구운', '달콤한', '부드러운'],
  ['붕어빵', '호떡', '어묵 꼬치', '군고구마'],
];
// 첫 장면 대표 카드
export const HOOK_CARD = { eq: '2-р сар + Цас орох үед', ko: '따뜻한 붕어빵' };
export const STEP1 = '1. Төрсөн сар';
export const ROWS1: Pick[] = [
  { mn: '1–3-р сар', ko: '따뜻한', mean: 'халуухан' },
  { mn: '4–6-р сар', ko: '갓 구운', mean: 'шинэхэн' },
  { mn: '7–9-р сар', ko: '달콤한', mean: 'чихэрлэг' },
  { mn: '10–12-р сар', ko: '부드러운', mean: 'зөөлөн' },
];
export const STEP2 = '2. Өвлийн дуртай мөч';
export const ROWS2: Pick[] = [
  { mn: 'Цас орох үед', ko: '붕어빵', mean: 'загасан боов' },
  { mn: 'Хүйтэн орой', ko: '호떡', mean: 'хотток' },
  { mn: 'Шөнө дөлөөр', ko: '어묵 꼬치', mean: 'загасны махан шорлог' },
  { mn: 'Амралтын өдөр', ko: '군고구마', mean: 'шарсан амтат төмс' },
];
export const EX1: Example = { eq: '2-р сар + Цас орох үед', ko: '따뜻한 붕어빵', mean: 'Халуухан загасан боов' };
export const EX2: Example = { eq: '8-р сар + Хүйтэн орой', ko: '달콤한 호떡', mean: 'Чихэрлэг хотток' };
export const CTA = {
  act: 'Танд аль амттан таарсан бэ? Хариултаа сэтгэгдэл дээр бичээрэй!',
  badges: ['따뜻한 붕어빵', '달콤한 호떡'],
  sub: 'Өвөл хамгийн дуртай амттанаа доор бичээрэй!',
} as const;
