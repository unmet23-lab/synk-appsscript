// 이 편의 이름 — docs/마케팅/LAB_손글씨이름틀/틀/새편.mjs 기반 (2026-12-14 09:00 Амин-Эрдэнэ → 아민에르데네, theme 4 Light Mint-Emerald)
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
  mongolian: "Амин-Эрдэнэ",
  hangul: "아민에르데네",
  syllables: ["아","민","에","르","데","네"],
  slotDate: "2026-12-14",
  mnSyllables: ["А","мин","Эр","дэ","нэ"],
  pieces: ["а","мин","э","р","дэ","нэ"],
  hot: [false,false,false,true,false,false],
  sylIds: ["s1","s2","s3","s4","s5","s6"],
  rule: ["Солонгос үсгээр «Р» тусдаа","үе болж 6 үе болдог!"],
  vo: {"hook":2.75,"syl":[0.43,0.66,0.39,0.5,0.37,0.51],"full":0.95,"rule":4.83,"cta":3.82},
  theme: 4,
};
