// 화면 문구 정본 — 확정 문구표(2026-12-11 작업 지시문). 한 글자도 바꾸지 않는다. А · Б · 1А 2Б 3А는 모두 키릴 글자다.
export const BRAND = 'SYNK LAB';
export const HANDLE = '@synk.mn';
export const VS = 'VS';
export const A = 'А';
export const B = 'Б';

export type Choice = { badge: string; ko: string; cyrl: string; meaning: string };
export type RoundCopy = { title: string; a: Choice; b: Choice };

const TITLE = 'Солонгос — Хоёроос нэгийг нь л сонговол?';
const PART = '2-р хэсэг';

export const ROUNDS: RoundCopy[] = [
  {
    title: '01 · Солонгос соёл',
    a: { badge: A, ko: '한국 드라마', cyrl: 'Хангүг дырама', meaning: 'Солонгос олон ангит кино' },
    b: { badge: B, ko: '케이팝', cyrl: 'Кэйпап', meaning: 'К-поп хөгжим' },
  },
  {
    title: '02 · Шөнийн хоол',
    a: { badge: A, ko: '치킨', cyrl: 'Чикин', meaning: 'Шарсан тахиа' },
    b: { badge: B, ko: '매운 라면', cyrl: 'Мэүн рамён', meaning: 'Халуун ногоотой рамён' },
  },
  {
    title: '03 · Сөүлийн аялал',
    a: { badge: A, ko: '명동', cyrl: 'Мёндон', meaning: 'Мёндонд дэлгүүр хэсэх' },
    b: { badge: B, ko: '홍대', cyrl: 'Хондэ', meaning: 'Хондэд гудамжны тоглолт үзэх' },
  },
];

// 훅 제목은 문구표 한 줄 그대로다 — keep 두 조각은 줄이 갈라지지 않게 한 덩이로만 묶는다.
export const HOOK = {
  title: `${TITLE} · ${PART}`,
  keep: ['нэгийг нь л', `· ${PART}`],
  sub: 'А эсвэл Б — Та алийг нь сонгох вэ?',
} as const;

export const CTA = {
  question: 'Та аль гурвыг нь сонгосон бэ?',
  summary: [
    { no: '01', pair: '드라마 / 케이팝' },
    { no: '02', pair: '치킨 / 매운 라면' },
    { no: '03', pair: '명동 / 홍대' },
  ],
  // 세 조각과 화살표를 이으면 문구표의 한 줄 — 가운데 답 예시만 굵게 보인다
  example: ['Жишээ нь: ', '1А 2Б 3А', ' гэж сэтгэгдлийн хэсэгт бичээрэй '],
  arrow: '↓',
  share: 'Найз тань тантай адилхан сонголт хийх болов уу?',
} as const;

export const COVER = { part: PART, title: TITLE, pick: ROUNDS[1], answer: '1А 2Б 3А ?' } as const;
