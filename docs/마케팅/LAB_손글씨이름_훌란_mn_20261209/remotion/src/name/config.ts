// 이 편의 이름 — docs/마케팅/LAB_손글씨이름틀/틀/새편.mjs 기반 (12-12 09:00 Хулан → 훌란)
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
};

export const CONFIG: NameConfig = {
  mongolian: "Хулан",
  hangul: "훌란",
  syllables: ["훌", "란"],
  slotDate: "2026-12-12",
  mnSyllables: ["Ху", "лан"],
  pieces: ["хул", "лан"],
  hot: [false, false],
  sylIds: ["s1", "s2"],
  rule: ["Хоёрхон үетэй,", "бичихэд үнэхээр амархан!"],
  vo: { hook: 2.41, syl: [0.33, 0.48], full: 0.53, rule: 2.27, cta: 4.99 },
};
