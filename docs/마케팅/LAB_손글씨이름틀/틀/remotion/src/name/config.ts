// 틀 기본값 — node docs/마케팅/LAB_손글씨이름틀/틀/새편.mjs <편 폴더> --이름 <몽골이름> --실행 이 편마다 이 파일을 새로 찍는다.
// mongolian: 몽골 키릴 이름 · hangul: 한글 표기 · syllables: 한글 음절(쓰는 순서) · slotDate: 게시 칸 날짜(KST)
// mnSyllables: 몽골어 음절 묶음(화면 알약) · pieces: 한글 음절마다 그 소리의 키릴 조각 · hot: 몽골어에 없던 음절(모음이 붙어 새로 생김)
// theme: 6종 테마 번호(선택 · 없으면 slotDate의 일로 고른다)
// vo: 소리 길이(초) — TTS를 받은 뒤 실측값으로 고친다 · sylIds: public/vo/pick/<id>.wav 이름
// lang: 화면 언어(mn · vi · ja · uz · pt-BR · en — mn 밖은 locale.ts LOCALE_UI) · variant: 단독 · TOP3 · 뜻풀이(2026-12-09)
// display: 화면에 보이는 원래 이름(일본어 가나 등 — 없으면 mongolian 칸) · meaning: 뜻풀이 카드의 현지어 뜻(없으면 이름 → 한글만)
// opening: 여는 장면 쓰기먼저 · 완성먼저 · 조립(Opening.tsx) — 없으면 이름표가 그대로 서 있는 예전 화면
// items: TOP3 세 이름(쓰는 순서 — 카운트다운 3 · 2 · 1) · mongolian 칸은 mn 밖 언어에서도 원래 이름(라틴 표기) 자리다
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
  mongolian: 'Батбаяр',
  hangul: '바트바야르',
  syllables: ['바', '트', '바', '야', '르'],
  slotDate: '2026-12-08',
  mnSyllables: ['Бат', 'ба', 'яр'],
  pieces: ['ба', 'т', 'ба', 'я', 'р'],
  hot: [false, true, false, false, true],
  sylIds: ['b1', 't2', 'b1', 'y4', 'r5'],
  rule: ['«Т», «Р» тус бүр', 'тусдаа нэг үе болно!'],
  vo: { hook: 2.837, syl: [0.436, 0.526, 0.436, 0.48, 0.501], full: 1.432, rule: 4.784, cta: 4.003 },
  lang: 'mn',
  variant: '단독',
};
