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
  mongolian: "Номин",
  hangul: "노민",
  syllables: ["노","민"],
  slotDate: "2026-12-10",
  mnSyllables: ["Но","мин"],
  pieces: ["но","мин"],
  hot: [false,false],
  sylIds: ["s1","s2"],
  rule: ["Хоёрхон үетэй,","бичихэд маш амархан!"],
  vo: {"hook":2.9,"syl":[0.7,0.66],"full":0.62,"rule":2.84,"cta":4.5},
};
