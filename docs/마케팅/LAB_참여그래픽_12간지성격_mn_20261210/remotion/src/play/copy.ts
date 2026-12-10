// 화면 문구 정본 — 확정 문구표(2026-12-10). 한 글자도 바꾸지 않는다.
export const BRAND = 'SYNK LAB';
export const HANDLE = '@synk.mn';

export type Sign = { no: string; animal: string; ko: string; reading: string; meaning: string };

// 앞 6띠(장면 2) · 뒤 6띠(장면 3) — 2열 × 3행
export const FRONT: Sign[] = [
  { no: '01', animal: 'Хулгана', ko: '지혜로워', reading: 'жи-хе-ро-во', meaning: 'Ухаалаг' },
  { no: '02', animal: 'Үхэр', ko: '성실해', reading: 'сон-шил-хэ', meaning: 'Тууштай' },
  { no: '03', animal: 'Бар', ko: '용감해', reading: 'ён-гам-хэ', meaning: 'Зоригтой' },
  { no: '04', animal: 'Туулай', ko: '다정해', reading: 'да-жон-хэ', meaning: 'Эелдэг' },
  { no: '05', animal: 'Луу', ko: '당당해', reading: 'дан-дан-хэ', meaning: 'Өөртөө итгэлтэй' },
  { no: '06', animal: 'Могой', ko: '차분해', reading: 'ча-бун-хэ', meaning: 'Тайван' },
];
export const BACK: Sign[] = [
  { no: '07', animal: 'Морь', ko: '활발해', reading: 'хвал-бал-хэ', meaning: 'Цоглог' },
  { no: '08', animal: 'Хонь', ko: '따뜻해', reading: 'та-тыт-хэ', meaning: 'Дулаан сэтгэлтэй' },
  { no: '09', animal: 'Бич', ko: '유쾌해', reading: 'ю-квэ-хэ', meaning: 'Хөгжилтэй' },
  { no: '10', animal: 'Тахиа', ko: '꼼꼼해', reading: 'ком-ком-хэ', meaning: 'Нямбай' },
  { no: '11', animal: 'Нохой', ko: '든든해', reading: 'дын-дын-хэ', meaning: 'Найдвартай' },
  { no: '12', animal: 'Гахай', ko: '행복해', reading: 'хэн-бок-хэ', meaning: 'Аз жаргалтай' },
];
export const FRONT_PICK = 4; // 예시 Луу 칸

export const COPY = {
  hook: {
    title: 'Төрсөн жилээрээ өөрийн солонгос үгээ олоорой',
    sub: '12 жил = Таныг илэрхийлэх солонгос үг',
    teaser: [
      { animal: 'Луу', ko: '당당해' },
      { animal: 'Бар', ko: '용감해' },
      { animal: 'Туулай', ko: '다정해' },
    ],
  },
  front: { title: '01 · Эхний 6 жил', sub: 'Түр зогсоогоод төрсөн жилээ хараарай' },
  back: { title: '02 · Дараагийн 6 жил', sub: 'Түр зогсоогоод төрсөн жилээ хараарай' },
  example: {
    label: 'Жишээ · Луу жил',
    korean: '당당해',
    reading: 'дан-дан-хэ',
    meaning: 'Өөртөө итгэлтэй',
  },
  cta: {
    recap: { lead: 'Луу жил = ', ko: '당당해', tail: ' · дан-дан-хэ' },
    question: 'Таны жилд ямар солонгос үг таарсан бэ?',
    action: 'Жил болон үгээ сэтгэгдэл хэсэгт бичээрэй',
    arrow: '↓',
    share: 'Найзынхаа жилийг ч бас хараарай!',
  },
  cover: {
    tag: '12 ЖИЛ',
    title: 'Төрсөн жилээрээ өөрийн солонгос үгээ олоорой',
    label: 'Жишээ · Луу жил',
    korean: '당당해',
    reading: 'дан-дан-хэ · Өөртөө итгэлтэй',
    tags: [
      { animal: 'Хулгана', ko: '지혜로워' },
      { animal: 'Бар', ko: '용감해' },
      { animal: 'Туулай', ko: '다정해' },
    ],
    sub: '12 жил = Таныг илэрхийлэх солонгос үг',
  },
} as const;
