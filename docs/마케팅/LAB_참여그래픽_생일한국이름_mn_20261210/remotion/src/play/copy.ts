// 화면 문구 정본 — 네온 · 카본 검수를 마친 확정 문구표(2026-12-10). 한 글자도 바꾸지 않는다.
export const BRAND = 'SYNK LAB';
export const HANDLE = '@synk.mn';

export const COPY = {
  hook: {
    preview: '07 · 15  →  한시우',
    title: 'Төрсөн өдрөөрөө солонгос нэрээ олоорой',
    sub: 'Төрсөн сар + Өдрийн сүүлийн тоо',
    rules: [
      { no: '01', text: 'Төрсөн сар = Овог' },
      { no: '02', text: 'Сүүлийн тоо = Нэр' },
    ],
  },
  months: { title: '01 · Төрсөн сар = Овог', sub: 'Зогсоогоод төрсөн сараа хараарай' },
  days: { title: '02 · Өдрийн сүүлийн тоо = Нэр', sub: 'Жишээ нь: 15 → 5' },
  example: {
    date: '07 · 15',
    family: { ko: '한', cyrl: '(Хан)' },
    given: { ko: '시우', cyrl: '(Шиү)' },
    korean: '한시우',
    cyrl: 'Хан Шиү',
    meaning: 'Ивээлт',
  },
  cta: {
    recap: '07 · 15  =  한시우 · Хан Шиү',
    question: 'Таны солонгос нэр юу гэж гарсан бэ?',
    action: 'Сэтгэгдэл дээр нэрээ бичээрэй',
    arrow: '↓',
    share: 'Найзынхаа төрсөн өдрөөр ч шалгаад үзээрэй!',
  },
  cover: {
    date: '07 · 15',
    title: 'Төрсөн өдрөөрөө солонгос нэрээ олоорой',
    name: '한시우',
    reading: 'Хан Шиү · Ивээлт',
    rule: '01 · Төрсөн сар   +   02 · Сүүлийн тоо',
  },
} as const;

export type MonthCell = { label: string; ko: string; cyrl: string };
export const MONTHS: MonthCell[] = [
  { label: '01 · 07', ko: '한', cyrl: 'Хан' },
  { label: '02 · 08', ko: '김', cyrl: 'Ким' },
  { label: '03 · 09', ko: '이', cyrl: 'И' },
  { label: '04 · 10', ko: '박', cyrl: 'Пак' },
  { label: '05 · 11', ko: '최', cyrl: 'Чой' },
  { label: '06 · 12', ko: '서', cyrl: 'Сө' },
];
export const MONTH_PICK = 0; // 예시 07월이 든 칸

export type DayCell = { digit: string; ko: string; cyrl: string; meaning: string };
export const DAYS: DayCell[] = [
  { digit: '1', ko: '지우', cyrl: 'Жиү', meaning: 'Ухаантай' },
  { digit: '2', ko: '서윤', cyrl: 'Сөюн', meaning: 'Гэрэлт' },
  { digit: '3', ko: '지안', cyrl: 'Жиан', meaning: 'Амар' },
  { digit: '4', ko: '도현', cyrl: 'Дохён', meaning: 'Цэцэн' },
  { digit: '5', ko: '시우', cyrl: 'Шиү', meaning: 'Ивээлт' },
  { digit: '6', ko: '유나', cyrl: 'Юна', meaning: 'Энх' },
  { digit: '7', ko: '지호', cyrl: 'Жихо', meaning: 'Уужим' },
  { digit: '8', ko: '유진', cyrl: 'Южин', meaning: 'Үнэт' },
  { digit: '9', ko: '민재', cyrl: 'Минжэ', meaning: 'Авьяаслаг' },
  { digit: '0', ko: '수아', cyrl: 'Сүа', meaning: 'Үзэсгэлэнт' },
];
export const DAY_PICK = 4; // 예시 15일의 끝자리 5
