// 화면 문구 정본 — 확정 문구표(2026-12-12). 한 글자도 바꾸지 않는다.
export type Pick = { mn: string; ko: string; mean: string };
export type Example = { eq: string; ko: string; mean: string };

export const BRAND = 'SYNK LAB';
export const HANDLE = '@synk.mn';
export const TITLE = 'Миний солонгос хоч нэр юу вэ?';
export const STEP1 = '1. Төрсөн улирал';
export const SEASONS: Pick[] = [
  { mn: 'Хавар', ko: '따뜻한', mean: 'дулаахан' },
  { mn: 'Зун', ko: '열정', mean: 'эрч хүчтэй' },
  { mn: 'Намар', ko: '차분한', mean: 'тайван' },
  { mn: 'Өвөл', ko: '감성', mean: 'мэдрэмжтэй' },
];
export const STEP2 = '2. Дуртай уух зүйл';
export const DRINKS: Pick[] = [
  { mn: 'Айс американо', ko: '고수', mean: 'мастер' },
  { mn: 'Латте', ko: '힐러', mean: 'тайтгаруулагч' },
  { mn: 'Жимстэй цай', ko: '천재', mean: 'авьяастан' },
  { mn: 'Хийжүүлсэн ус', ko: '대장', mean: 'манлайлагч' },
];
export const EX1: Example = { eq: 'Зун + Айс американо', ko: '열정 고수', mean: 'Эрч хүчтэй мастер' };
export const EX2: Example = { eq: 'Хавар + Латте', ko: '따뜻한 힐러', mean: 'Дулаахан тайтгаруулагч' };
export const CTA = { act: 'Таны солонгос хоч нэр юу гарсан бэ?', sub: 'Сэтгэгдэлд бичээд найзуудтайгаа харьцуулаарай!' };
