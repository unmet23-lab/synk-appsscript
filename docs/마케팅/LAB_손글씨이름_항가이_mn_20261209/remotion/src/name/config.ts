// 이 편의 이름 — docs/마케팅/LAB_손글씨이름틀/틀/새편.mjs 기반 (2026-12-15 09:00 Хангай → 항가이, theme 3 Dark Espresso-Cobalt)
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
  mongolian: "Хангай",
  hangul: "항가이",
  syllables: ["항","가","이"],
  slotDate: "2026-12-15",
  mnSyllables: ["Хан","гай"],
  pieces: ["хан","га","й"],
  hot: [false,false,true],
  sylIds: ["s1","s2","s3"],
  rule: ["Сүүлийн «Й» тусдаа үе болж,","2 үеэс 3 үе болдог!"],
  vo: {"hook":2.49,"syl":[0.5,0.37,0.4],"full":0.69,"rule":4.48,"cta":3.71},
  theme: 3,
};
