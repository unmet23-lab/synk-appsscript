// 이 편의 이름 — docs/마케팅/LAB_손글씨이름틀/틀/새편.mjs 기반 (2026-12-16 09:00 Тэнүүн → 테눈, theme 2 Light Lavender-Violet)
export type NameConfig = {
  mongolian: string;
  hangul: string;
  syllables: string[];
  slotDate: string;
  mnSyllables: string[];
  pieces: string[];
  hot: boolean[];
  sylIds: string[];
  rule: string[];
  vo: { hook: number; syl: number[]; full: number; rule: number; cta: number };
  theme?: number;
};

export const CONFIG: NameConfig = {
  mongolian: "Тэнүүн",
  hangul: "테눈",
  syllables: ["테","눈"],
  slotDate: "2026-12-16",
  mnSyllables: ["Тэ","нүүн"],
  pieces: ["тэ","нүүн"],
  hot: [false,true],
  sylIds: ["s1","s2"],
  rule: ["Урт «ҮҮ» богино болж,","2 үеэрээ цэвэрхэн бичигддэг!"],
  vo: {"hook":2.34,"syl":[0.52,0.41],"full":0.45,"rule":4.14,"cta":3.89},
  theme: 2,
};
