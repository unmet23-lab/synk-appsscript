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
  mongolian: 'Энхжин',
  hangul: '엥흐진',
  syllables: ['엥', '흐', '진'],
  slotDate: '2026-12-27',
  mnSyllables: ['Энх', 'жин'],
  pieces: ['эн', 'х', 'жин'],
  hot: [false, true, false],
  sylIds: ['s1', 's2', 's3'],
  rule: ['Солонгос үсгээр «Х» тусдаа', 'үе болж 3 үе болдог!'],
  vo: { hook: 2.654, syl: [0.391, 0.318, 0.437], full: 0.672, rule: 4.398, cta: 4.989 },
  lang: 'mn',
  variant: '단독',
  opening: '쓰기먼저',
};
