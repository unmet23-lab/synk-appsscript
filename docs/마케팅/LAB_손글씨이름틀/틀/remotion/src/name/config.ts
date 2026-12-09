// 틀 기본값 — node docs/마케팅/LAB_손글씨이름틀/틀/새편.mjs <편 폴더> --이름 <몽골이름> --실행 이 편마다 이 파일을 새로 찍는다.
// mongolian: 몽골 키릴 이름 · hangul: 한글 표기 · syllables: 한글 음절(쓰는 순서) · slotDate: 게시 칸 날짜(KST)
// mnSyllables: 몽골어 음절 묶음(화면 알약) · pieces: 한글 음절마다 그 소리의 키릴 조각 · hot: 몽골어에 없던 음절(모음이 붙어 새로 생김)
// theme: 6종 테마 번호(선택 · 없으면 slotDate의 일로 고른다)
// vo: 소리 길이(초) — TTS를 받은 뒤 실측값으로 고친다 · sylIds: public/vo/pick/<id>.wav 이름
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
};
