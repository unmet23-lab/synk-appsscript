// 화면 문구 정본 — 몽골어 세 겹 검수(카본 · Opus 직역 · Fable, 2026-12-10)를 거친 글. 원문과 짝은 게시/검문/mn_전체.txt.
export const BRAND = 'SYNK LAB';
export const HANDLE = '@synk.mn';
export type Opt = { ko: string; mn: string };
export const COPY = {
  title: '3 секундийн сонсголын тест',
  ask: 'Аль үгийг сонссон бэ?',
  r1: { no: '01', head: 'Анхааралтай сонсоорой', opts: [{ ko: '달', mn: 'сар' }, { ko: '딸', mn: 'охин' }, { ko: '탈', mn: 'нүүрний баг' }] as Opt[], right: 1, answer: 'Зөв хариулт: 2', hint: 'амьсгал бараг гаргалгүй хэлнэ' },
  r2: { no: '02', head: 'Энэ удаагийнх арай хэцүү', opts: [{ ko: '불', mn: 'гал' }, { ko: '뿔', mn: 'эвэр' }, { ko: '풀', mn: 'өвс' }] as Opt[] },
  cta: { act: '1, 2, 3-ын аль нэгийг бичээрэй', where: 'Зөв хариулт доорх тайлбарт байгаа' },
};
