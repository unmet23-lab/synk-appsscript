// 이 편의 이름 — docs/마케팅/LAB_손글씨이름틀/틀/새편.mjs가 찍었다(틀 원천: docs/마케팅/LAB_손글씨이름틀/틀/remotion/src/name/config.ts).
// mnSyllables · pieces · rule · vo는 초안이다 — 원어민 검문과 TTS 실측 뒤 고친다.
// lang: 화면 언어(mn 밖은 locale.ts LOCALE_UI) · variant: 단독 · TOP3 · 뜻풀이 · mnSyllables: 원래 말의 음절(mn 밖 언어도 같은 칸) · items: TOP3 세 이름(쓰는 순서)
export type NameItem = {
  name: string;
  display?: string;
  hangul: string;
  syllables: string[];
  origSyllables: string[];
  pieces: string[];
  hot: boolean[];
  vo?: { syl: number[]; full: number };
};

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
  lang?: string;
  variant?: string;
  display?: string;
  meaning?: string | null;
  items?: NameItem[];
};

export const CONFIG: NameConfig = {
  mongolian: 'Alexander',
  hangul: '알렉산더',
  syllables: ['알', '렉', '산', '더'],
  slotDate: '2026-12-16',
  mnSyllables: ['Al', 'ex', 'an', 'der'],
  pieces: ['al', 'lek', 'san', 'deo'],
  hot: [false, false, false, false],
  sylIds: ['s1', 's2', 's3', 's4'],
  rule: ['Each sound stacks', 'into one neat block!'],
  vo: { hook: 2.25, syl: [0.44, 0.31, 0.49, 0.4], full: 0.89, rule: 3.67, cta: 2.98 },
  lang: 'en',
  variant: '단독',
};
