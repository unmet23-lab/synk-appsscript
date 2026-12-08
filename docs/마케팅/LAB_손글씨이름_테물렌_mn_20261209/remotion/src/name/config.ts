// 이 편의 이름 — docs/마케팅/LAB_손글씨이름틀/틀/새편.mjs가 찍었다(틀 원천: docs/마케팅/LAB_손글씨이름틀/틀/remotion/src/name/config.ts).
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
  mongolian: "Тэмүүлэн",
  hangul: "테물렌",
  syllables: ["테","물","렌"],
  slotDate: "2026-12-11",
  mnSyllables: ["Тэ","мүү","лэн"],
  pieces: ["тэ","мүү","лэн"],
  hot: [false,true,false],
  sylIds: ["s1","s2","s3"],
  rule: ["Урт «үү» богиносож,","3 үеэр гоё бичигдэнэ!"],
  vo: {"hook":2.86,"syl":[0.52,0.68,0.7],"full":0.9,"rule":2.78,"cta":3.88},
};
