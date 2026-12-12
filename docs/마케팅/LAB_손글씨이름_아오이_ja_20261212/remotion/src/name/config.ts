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
  mongolian: 'Aoi',
  hangul: '아오이',
  syllables: ['아', '오', '이'],
  slotDate: '2026-12-16',
  mnSyllables: ['あ', 'お', 'い'],
  pieces: ['あ', 'お', 'い'],
  hot: [false, false, false],
  sylIds: ['s1', 's2', 's3'],
  rule: ['1文字ずつ四角の中に', 'きれいに収まります！'],
  vo: { hook: 3.281, syl: [0.531, 0.417, 0.347], full: 0.746, rule: 2.983, cta: 5.534 },
  lang: 'ja',
  variant: '단독',
  display: 'あおい',
};
