// 화면 문구 정본 — 네온 확정 문구표(2026-12-12). 한 글자도 바꾸지 않는다. Opt의 mn은 틀에서 온 이름이고 값은 이 편 언어(en)의 뜻이다.
export const BRAND = 'SYNK LAB';
export const HANDLE = '@synklabusa';
export type Opt = { ko: string; mn: string };
export const COPY = {
  title: '3-Second Korean Ear Test',
  ask: 'Which word did you hear?',
  r1: { no: '01', head: 'Listen closely', opts: [{ ko: '달', mn: 'moon' }, { ko: '딸', mn: 'daughter' }, { ko: '탈', mn: 'mask' }] as Opt[], right: 1, answer: 'Correct: #2', hint: 'tense sound, almost no air' },
  r2: { no: '02', head: 'Round 2 is trickier', opts: [{ ko: '불', mn: 'fire' }, { ko: '뿔', mn: 'horn' }, { ko: '풀', mn: 'grass' }] as Opt[] },
  cta: { act: 'Which word was it? 1, 2, or 3!', where: 'Answer is in the description' },
};
