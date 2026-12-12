// 화면 문구 정본 — 확정 문구표(2026-12-12). 한 글자도 바꾸지 않는다.
export type Cheer = { num: string; ko: string; pron: string; mean: string };

export const BRAND = 'SYNK LAB';
export const HANDLE = '@synk.mn';
export const TITLE = '2027 онд өөртөө ямар солонгос үг хэлмээр байна вэ?';
export const SUB = 'Урмын 4 үгээс нэгийг нь сонгоорой';
// 첫 장면 대표 카드
export const HOOK_CARD = { eq: '1 · 2027', ko: '잘 될 거야!' };
// 첫 장면 칩 2행 × 2열
export const CHIPS: readonly [readonly string[], readonly string[]] = [
  ['잘 될 거야!', '힘내!'],
  ['괜찮아!', '최고야!'],
];
export const PAIR1_HEADER = '1–2 · Урмын үг';
export const PAIR1: readonly [Cheer, Cheer] = [
  { num: '1', ko: '잘 될 거야!', pron: 'Жал дүэл гояа!', mean: 'Бүх зүйл сайхан болно!' },
  { num: '2', ko: '힘내!', pron: 'Химнэ!', mean: 'Хүчтэй байгаарай!' },
];
export const PAIR2_HEADER = '3–4 · Урмын үг';
export const PAIR2: readonly [Cheer, Cheer] = [
  { num: '3', ko: '괜찮아!', pron: 'Гүэнчана!', mean: 'Зүгээр дээ!' },
  { num: '4', ko: '최고야!', pron: 'Чүэгояа!', mean: 'Чи бол хамгийн шилдэг нь!' },
];
export const CTA = {
  act: 'Энэ 4 үгээс алийг нь өөртөө хэлмээр байна вэ?',
  badges: ['1 · 잘 될 거야!', '2 · 힘내!', '3 · 괜찮아!', '4 · 최고야!'],
  sub: 'Сэтгэгдэл хэсэгт бичээд, найздаа бас урам өгөөрэй!',
} as const;
