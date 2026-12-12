// 화면 문구 정본 — 확정 문구표(2026-12-12). 한 글자도 바꾸지 않는다.
export type Pick = { mn: string; ko: string; mean: string };
export type Example = { eq: string; ko: string; mean: string };

export const BRAND = 'SYNK LAB';
export const HANDLE = '@synk.mn';
export const TITLE = 'Танд яг тохирох солонгос хоол юу вэ?';
export const SUB = 'Төрсөн сар + Хамгийн дуртай цаг';
// 첫 장면 미니 칩 2행 × 4열
export const CHIPS: readonly [readonly string[], readonly string[]] = [
  ['매콤한', '달콤한', '바삭한', '따끈한'],
  ['김밥', '비빔밥', '불고기', '호떡'],
];
// 첫 장면 대표 카드
export const HOOK_CARD = { eq: '2-р сар + Орой', ko: '매콤한 불고기' };
export const STEP1 = '1. Төрсөн сар';
export const ROWS1: Pick[] = [
  { mn: '1–3-р сар', ko: '매콤한', mean: 'халуун ногоотой' },
  { mn: '4–6-р сар', ko: '달콤한', mean: 'чихэрлэг' },
  { mn: '7–9-р сар', ko: '바삭한', mean: 'шаржигнасан' },
  { mn: '10–12-р сар', ko: '따끈한', mean: 'халуун' },
];
export const STEP2 = '2. Хамгийн дуртай цаг';
export const ROWS2: Pick[] = [
  { mn: 'Өглөө', ko: '김밥', mean: 'кимбап' },
  { mn: 'Өдөр', ko: '비빔밥', mean: 'бибимбап' },
  { mn: 'Орой', ko: '불고기', mean: 'булгоги' },
  { mn: 'Шөнө', ko: '호떡', mean: 'хотток' },
];
export const EX1: Example = { eq: '2-р сар + Орой', ko: '매콤한 불고기', mean: 'Халуун ногоотой булгоги' };
export const EX2: Example = { eq: '11-р сар + Шөнө', ko: '따끈한 호떡', mean: 'Халуун хотток' };
export const CTA = {
  act: 'Таарсан хоолоо доор бичиж хуваалцаарай!',
  badges: ['매콤한 불고기', '따끈한 호떡'],
  sub: 'Хамт идмээр байгаа найздаа илгээгээрэй!',
} as const;
