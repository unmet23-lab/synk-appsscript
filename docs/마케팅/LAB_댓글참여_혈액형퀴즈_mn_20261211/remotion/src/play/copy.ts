// 화면 문구 정본 — 확정 문구표(2026-12-11). 한 글자도 바꾸지 않는다.
export type Blood = { type: string; label: string; ko: string; reading: string; meaning: string; on: readonly [number, number] };

// 혈액형 네 줄 — on은 소진 발음에 맞춰 그 줄이 켜져 있는 구간(초)
export const BLOODS: Blood[] = [
  { type: 'A', label: 'A (II)', ko: '다정해', reading: 'Тажонхэ', meaning: 'Эелдэг, халамжтай', on: [9.4, 10.35] },
  { type: 'B', label: 'B (III)', ko: '자유로워', reading: 'Чаюүрово', meaning: 'Чөлөөтэй, өөрийнхөөрөө', on: [10.4, 11.45] },
  { type: 'O', label: 'O (I)', ko: '든든해', reading: 'Түндүнхэ', meaning: 'Найдвартай, манлайлагч', on: [11.5, 12.45] },
  { type: 'AB', label: 'AB (IV)', ko: '독특해', reading: 'Тогтүгхэ', meaning: 'Өвөрмөц, бүтээлч', on: [12.5, 13.8] },
];

const BRAND = 'SYNK LAB';
const TITLE = 'Цусны бүлгээрээ өөрт тохирох солонгос үгээ олоорой';

export const COPY = {
  hook: {
    head: BRAND,
    title: TITLE,
    sub: 'Солонгос найзуудын хамгийн их асуудаг асуулт',
  },
  grid: { head: 'Цусны 4 бүлэг' },
  example: {
    head: 'Жишээ · AB (IV) · Дөрөвдүгээр бүлэг',
    korean: '독특해',
    reading: 'Тогтүгхэ',
    meaning: 'Өвөрмөц, бүтээлч',
  },
  cta: {
    head: BRAND,
    question: 'Та цусны ямар бүлэгтэй вэ?',
    action: 'Цусны бүлэг, солонгос үгээ сэтгэгдлийн хэсэгт бичээрэй',
    arrow: '↓',
    share: 'Танд тохирч байна уу? Найзынхаа бүлгийг ч бас хараарай!',
    handle: '@synk.mn',
  },
  cover: {
    brand: BRAND,
    tag: 'ЦУСНЫ БҮЛЭГ',
    types: 'A · B · O · AB',
    words: '다정해 · 자유로워 · 든든해 · 독특해',
    title: TITLE,
  },
} as const;
