// 이 편의 이름 — docs/마케팅/LAB_손글씨이름틀/틀/새편.mjs 기반 (12-13 09:00 Энхжин → 엥흐진)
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
  mongolian: "Энхжин",
  hangul: "엥흐진",
  syllables: ["엥", "흐", "진"],
  slotDate: "2026-12-13",
  mnSyllables: ["Энх", "жин"],
  pieces: ["эн", "х", "жин"],
  hot: [false, true, false],
  sylIds: ["s1", "s2", "s3"],
  rule: ["Солонгос үсгээр «Х» тусдаа", "үе болж 3 үе болдог!"],
  vo: { hook: 2.65, syl: [0.39, 0.32, 0.44], full: 0.67, rule: 4.4, cta: 4.99 },
};
