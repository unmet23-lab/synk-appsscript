// 화면 문구 정본 — 네온 확정 문구표(2026-12-12). 한 글자도 바꾸지 않는다. Opt의 mn은 틀에서 온 이름이고 값은 이 편 언어(pt-BR)의 뜻이다.
export const BRAND = 'SYNK LAB';
export const HANDLE = '@synklabbrasil';
export type Opt = { ko: string; mn: string };
export const COPY = {
  title: 'Teste de ouvido em 3 segundos',
  ask: 'Qual palavra você ouviu?',
  r1: { no: '01', head: 'Ouça com atenção', opts: [{ ko: '달', mn: 'lua' }, { ko: '딸', mn: 'filha' }, { ko: '탈', mn: 'máscara' }] as Opt[], right: 1, answer: 'Resposta certa: 2', hint: 'som tenso, quase sem ar' },
  r2: { no: '02', head: 'Essa é um pouco mais difícil', opts: [{ ko: '불', mn: 'fogo' }, { ko: '뿔', mn: 'chifre' }, { ko: '풀', mn: 'grama' }] as Opt[] },
  cta: { act: 'Qual você ouviu? 1, 2 ou 3!', where: 'A resposta certa está na descrição' },
};
