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

// 두 번 적는 소리 — л이 모음 사이에 있으면 한글은 ㄹ을 받침과 첫소리로 두 번 적는다(한 번이면 р로 읽힌다).
// mark: 원래 말 글자 · jamo: 한글 자모 · right · wrong: [한글, 읽히는 소리] · at: 규칙 목소리에서 둘째 문장이 시작하는 때(초)
export type DoubleSound = { mark: string; jamo: string; right: [string, string]; wrong: [string, string]; at: number };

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
  double?: DoubleSound;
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
  rule: ['Энэ нэрийн «Л» үсгийг', 'хоёр удаа бичнэ!'],
  vo: { hook: 2.99, syl: [0.443, 0.436], full: 0.615, rule: 4.45, cta: 3.963 },
  double: { mark: 'л', jamo: 'ㄹ', right: ['훌란', 'Хулан'], wrong: ['후란', 'Хуран'], at: 2.78 },
  lang: 'mn',
  variant: '단독',
  opening: '조립',
};
