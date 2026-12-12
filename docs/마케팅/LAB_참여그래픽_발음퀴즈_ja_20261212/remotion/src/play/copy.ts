// 화면 문구 정본 — 네온 확정 문구표(2026-12-12). 한 글자도 바꾸지 않는다. Opt의 mn은 틀에서 온 이름이고 값은 이 편 언어(ja)의 뜻이다.
export const BRAND = 'SYNK LAB';
export const HANDLE = '@synk.jp';
export type Opt = { ko: string; mn: string };
export const COPY = {
  title: '3秒リスニングテスト',
  ask: 'どれに聞こえた？',
  r1: { no: '01', head: 'よく聞いてね', opts: [{ ko: '달', mn: '月' }, { ko: '딸', mn: '娘' }, { ko: '탈', mn: '仮面' }] as Opt[], right: 1, answer: '正解：2番', hint: '息を出さずに強く発音' },
  r2: { no: '02', head: '次はもう少し難しいよ', opts: [{ ko: '불', mn: '火' }, { ko: '뿔', mn: '角' }, { ko: '풀', mn: '草' }] as Opt[] },
  cta: { act: '1・2・3のどれかコメントしてね', where: '正解は下の説明欄にあるよ' },
};
