// 화면 문구 정본 — 확정 문구표(2026-12-10). 한 글자도 바꾸지 않는다. 카드 배지(1A · 1B)는 라틴, 댓글 예시(1А 2Б 3А)는 키릴이다(문구표 그대로).
export const BRAND = 'SYNK LAB';
export const HANDLE = '@synk.mn';
export const VS = 'VS';

export type Choice = { badge: string; ko: string; cyrl: string; meaning: string };
export type RoundCopy = { title: string; a: Choice; b: Choice };

const TITLE = 'Солонгос — Хоёроос нэгийг нь л сонговол?';
const SUB = 'А эсвэл Б — Та алийг нь сонгох вэ?';

export const ROUNDS: RoundCopy[] = [
  {
    title: '01 · Солонгос хоол',
    a: { badge: '1A', ko: '떡볶이', cyrl: 'ток-бок-ки', meaning: 'Халуун ногоотой токбокки' },
    b: { badge: '1B', ko: '삼겹살', cyrl: 'сам-гёп-сал', meaning: 'Шарсан гахайн мах (самгёпсал)' },
  },
  {
    title: '02 · Сөүлийн үдэш',
    a: { badge: '2A', ko: '한강', cyrl: 'хан-ган', meaning: 'Хан мөрний шөнийн үзэмж' },
    b: { badge: '2B', ko: '카페', cyrl: 'ка-фе', meaning: 'Тухтай гоё кафе' },
  },
  {
    title: '03 · Солонгосын улирал',
    a: { badge: '3A', ko: '봄', cyrl: 'бом', meaning: 'Интоорын цэцэг дэлгэрэх хавар' },
    b: { badge: '3B', ko: '겨울', cyrl: 'гё-үл', meaning: 'Анхны цас орох өвөл' },
  },
];

export const HOOK = {
  title: TITLE,
  keep: 'нэгийг нь л',
  sub: SUB,
  preview: [
    { no: '01', pair: '떡볶이 / 삼겹살' },
    { no: '02', pair: '한강 / 카페' },
    { no: '03', pair: '봄 / 겨울' },
  ],
} as const;

export const CTA = {
  chips: ['01 · 떡볶이 / 삼겹살', '02 · 한강 / 카페', '03 · 봄 / 겨울'],
  question: 'Та ямар 3 сонголт хийсэн бэ?',
  // 세 조각을 이으면 문구표의 한 줄 — 가운데 답 예시만 굵게 보인다
  example: ['Жишээ нь: ', '1А 2Б 3А', ' гэж сэтгэгдэл хэсэгт бичээрэй '],
  arrow: '↓',
  share: 'Найз тань тантай адилхан сонголт хийх болов уу?',
} as const;

export const COVER = { tag: 'А ЭСВЭЛ Б', title: TITLE, sub: SUB, answer: '1А · 2Б · 3А' } as const;
