// 화면 문구 정본 — 확정 문구표(2026-12-12). 한 글자도 바꾸지 않는다.
export type Pick = { mn: string; ko: string; mean: string };
export type Example = { eq: string; ko: string; mean: string };

export const BRAND = 'SYNK LAB';
export const HANDLE = "@synklabbrasil";
export const TITLE = "Qual seria seu papel em um K-drama?";
export const SUB = "Mês de nascimento + Cor favorita";
// 첫 장면 미니 칩 2행 × 4열
export const CHIPS: readonly [readonly string[], readonly string[]] = [
  ['차가운', '다정한', '엉뚱한', '카리스마'],
  ['재벌', '의사', '형사', '배우'],
];
// 첫 장면 대표 카드
export const HOOK_CARD = { eq: "Abril + Preto", ko: "다정한 재벌" };
export const STEP1 = "1. Mês de nascimento";
export const ROWS1: Pick[] = [
  { mn: "Jan–Mar", ko: "차가운", mean: "frio e misterioso" },
  { mn: "Abr–Jun", ko: "다정한", mean: "carinhoso" },
  { mn: "Jul–Set", ko: "엉뚱한", mean: "excêntrico e divertido" },
  { mn: "Out–Dez", ko: "카리스마", mean: "carismático" },
];
export const STEP2 = "2. Cor favorita";
export const ROWS2: Pick[] = [
  { mn: "Preto", ko: "재벌", mean: "herdeiro chaebol" },
  { mn: "Branco", ko: "의사", mean: "médico" },
  { mn: "Azul", ko: "형사", mean: "detetive" },
  { mn: "Vermelho", ko: "배우", mean: "ator" },
];
export const EX1: Example = { eq: "Abril + Preto", ko: "다정한 재벌", mean: "Herdeiro carinhoso" };
export const EX2: Example = { eq: "Novembro + Azul", ko: "카리스마 형사", mean: "Detetive carismático" };
export const CTA = {
  act: "Qual personagem você ganhou? Conta aqui!",
  badges: ['다정한 재벌', '카리스마 형사'],
  sub: "Mande para um amigo descobrir o papel dele!",
} as const;
