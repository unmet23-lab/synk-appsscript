// 이 편의 이름 — docs/마케팅/LAB_손글씨이름틀/틀/새편.mjs가 찍었다(틀 원천: docs/마케팅/LAB_손글씨이름틀/틀/remotion/src/name/config.ts).
// mnSyllables · pieces · rule · vo는 초안이다 — 원어민 검문과 TTS 실측 뒤 고친다.
// lang: 화면 언어(mn 밖은 locale.ts LOCALE_UI) · variant: 단독 · TOP3 · 뜻풀이 · mnSyllables: 원래 말의 음절(mn 밖 언어도 같은 칸) · items: TOP3 세 이름(쓰는 순서)
// opening: 여는 장면 쓰기먼저 · 완성먼저 · 조립(Opening.tsx) — 없으면 이름표가 그대로 서 있는 예전 화면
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
  opening?: string;
  items?: NameItem[];
};

export const CONFIG: NameConfig = {
  mongolian: 'Хулан',
  hangul: '훌란',
  syllables: ['훌', '란'],
  slotDate: '2026-12-30',
  mnSyllables: ['Ху', 'лан'],
  pieces: ['хул', 'лан'],
  hot: [false, false],
  sylIds: ['s1', 's2'],
  rule: ['Хоёрхон үетэй,', 'бичихэд үнэхээр амархан!'],
  vo: { hook: 2.406, syl: [0.331, 0.484], full: 0.535, rule: 2.267, cta: 4.988 },
  lang: 'mn',
  variant: '단독',
  opening: '완성먼저',
};
