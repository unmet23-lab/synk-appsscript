// 화면 문구 정본 — 네온 확정 문구표(2026-12-12). 한 글자도 바꾸지 않는다. Opt의 mn은 틀에서 온 이름이고 값은 이 편 언어(uz)의 뜻이다.
export const BRAND = 'SYNK LAB';
export const HANDLE = '@synklab.uz';
export type Opt = { ko: string; mn: string };
export const COPY = {
  title: '3 soniyalik tinglash testi',
  ask: 'Qaysi soʻzni eshitdingiz?',
  r1: { no: '01', head: 'Diqqat bilan tinglang', opts: [{ ko: '달', mn: 'oy' }, { ko: '딸', mn: 'qiz farzand' }, { ko: '탈', mn: 'niqob' }] as Opt[], right: 1, answer: 'Toʻgʻri javob: 2', hint: 'nafas chiqarmay qattiq aytiladi' },
  r2: { no: '02', head: 'Bu safargisi biroz qiyinroq', opts: [{ ko: '불', mn: 'olov' }, { ko: '뿔', mn: 'shox' }, { ko: '풀', mn: 'maysa' }] as Opt[] },
  cta: { act: 'Izohda 1, 2 yoki 3 deb yozing', where: 'Toʻgʻri javob pastdagi tavsifda' },
};
