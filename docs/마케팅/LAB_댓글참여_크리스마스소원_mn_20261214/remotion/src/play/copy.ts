// 화면 문구 정본 — 확정 문구표(2026-12-14). 한 글자도 바꾸지 않는다.
export type Cheer = { num: string; ko: string; pron: string; mean: string };

export const BRAND = 'SYNK LAB';
export const HANDLE = '@synk.mn';
export const TITLE = 'Зул сарын орой хайртай хүндээ ямар солонгос үг хэлмээр байна вэ?';
export const SUB = 'Дулаахан 4 үгээс нэгийг нь сонгоорой';
// 첫 장면 대표 카드
export const HOOK_CARD = { eq: '1 · 12.24', ko: '행복하세요!' };
// 첫 장면 칩 2행 × 2열
export const CHIPS: readonly [readonly string[], readonly string[]] = [
  ['행복하세요!', '건강하세요!'],
  ['고마워요!', '사랑해요!'],
];
export const PAIR1_HEADER = '1–2 · Дулаахан үг';
export const PAIR1: readonly [Cheer, Cheer] = [
  { num: '1', ko: '행복하세요!', pron: 'Хэнбогхасэё!', mean: 'Аз жаргалтай байгаарай!' },
  { num: '2', ko: '건강하세요!', pron: 'Гонганхасэё!', mean: 'Эрүүл энх байгаарай!' },
];
export const PAIR2_HEADER = '3–4 · Дулаахан үг';
export const PAIR2: readonly [Cheer, Cheer] = [
  { num: '3', ko: '고마워요!', pron: 'Гумауоё!', mean: 'Баярлалаа!' },
  { num: '4', ko: '사랑해요!', pron: 'Саранхэё!', mean: 'Хайртай шүү!' },
];
export const CTA = {
  act: 'Энэ 4 үгээс алийг нь хайртай хүндээ хэлмээр байна вэ?',
  badges: ['1 · 행복하세요!', '2 · 건강하세요!', '3 · 고마워요!', '4 · 사랑해요!'],
  sub: 'Сэтгэгдэл хэсэгт бичээд, тэр хүндээ илгээгээрэй!',
} as const;
