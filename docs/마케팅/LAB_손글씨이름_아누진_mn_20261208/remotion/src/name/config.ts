// 이 편의 이름 — docs/마케팅/LAB_손글씨이름틀/틀/새편.mjs가 찍었다(틀 원천: docs/마케팅/LAB_손글씨이름틀/틀/remotion/src/name/config.ts).
// mnSyllables · pieces · rule · vo는 초안이다 — 원어민 검문과 TTS 실측 뒤 고친다.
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
  mongolian: 'Анужин',
  hangul: '아누진',
  syllables: ['아', '누', '진'],
  slotDate: '2026-12-09',
  mnSyllables: ['А', 'ну', 'жин'],
  pieces: ['а', 'ну', 'жин'],
  hot: [false, false, false],
  sylIds: ['s1', 's2', 's3'],
  rule: ['Үе нь нэмэгдэхгүй,', 'хасагдахгүй!'],
  vo: { hook: 2.78, syl: [0.43, 0.48, 0.55], full: 0.77, rule: 2.07, cta: 4.91 },
};
