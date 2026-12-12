// 이 편의 내용 — docs/마케팅/LAB_참여그래픽틀/틀/새편.mjs가 찍었다(틀 원천: docs/마케팅/LAB_참여그래픽틀/틀/remotion/src/play/config.ts).
// korean · romaji · local · note · options는 렌더 전에 채우고(빈 칸은 화면에 내지 않는다), vo는 소리 파일을 public/에 놓은 뒤 그 경로를 적는다.
// 생일한국이름: monthPairs(성 6칸) · dayDigits(끝자리 이름 10칸) · example이 화면에 나온다(months · days는 옛 편 하위 호환용 표).
// vo 확장: months · days · example(장면별 해설) · koClips · sfx({ file, at(초), vol }) · duckWindows([시작, 끝] 말 없는 읽기 구간 — 배경음 0.48, 나머지 0.30).
export type PlayCue = { file: string; at: number; vol?: number };
export type MonthPair = { label: string; ko: string; reading: string };
export type DayDigit = { digit: string; ko: string; reading: string; meaning: string };
export type PlayExample = { month: number; day: number; surnameKo: string; givenKo: string; reading: string; meaning: string };
export type PlayConfig = {
  lang: string;
  kind: string;
  format: string;
  slotDate: string;
  korean: string;
  romaji: string;
  local: string;
  note: string;
  options: string[];
  answer: number | null;
  months: string[];
  days: string[];
  monthPairs?: MonthPair[];
  dayDigits?: DayDigit[];
  example?: PlayExample;
  vo: {
    hook: string;
    ko: string;
    cta: string;
    bgm: string;
    months?: string;
    days?: string;
    example?: string;
    koClips?: PlayCue[];
    sfx?: PlayCue[];
    duckWindows?: [number, number][];
  };
  theme?: number;
};

export const CONFIG: PlayConfig = {
  lang: 'vi',
  kind: '참여그래픽',
  format: '생일한국이름',
  slotDate: '2026-12-18',
  korean: '',
  romaji: '',
  local: '',
  note: '',
  options: [],
  answer: null,
  months: ['김', '이', '박', '최', '정', '강', '김', '이', '박', '최', '정', '강'],
  days: ['서준', '서연', '민준', '지우', '도윤', '하윤', '시우', '지민', '유준', '수아', '서준', '서연', '민준', '지우', '도윤', '하윤', '시우', '지민', '유준', '수아', '서준', '서연', '민준', '지우', '도윤', '하윤', '시우', '지민', '유준', '수아', '서준'],
  monthPairs: [
    { label: '01 · 07', ko: '한', reading: 'Han' },
    { label: '02 · 08', ko: '김', reading: 'Kim' },
    { label: '03 · 09', ko: '이', reading: 'Lee' },
    { label: '04 · 10', ko: '박', reading: 'Park' },
    { label: '05 · 11', ko: '최', reading: 'Choi' },
    { label: '06 · 12', ko: '서', reading: 'Seo' },
  ],
  dayDigits: [
    { digit: '1', ko: '지우', reading: 'Jiwoo', meaning: 'Trí tuệ' },
    { digit: '2', ko: '서윤', reading: 'Seoyun', meaning: 'Tỏa sáng' },
    { digit: '3', ko: '지안', reading: 'Jian', meaning: 'Bình yên' },
    { digit: '4', ko: '도현', reading: 'Dohyun', meaning: 'Thông tuệ' },
    { digit: '5', ko: '시우', reading: 'Siwoo', meaning: 'Phúc lành' },
    { digit: '6', ko: '유나', reading: 'Yuna', meaning: 'Dịu dàng' },
    { digit: '7', ko: '지호', reading: 'Jiho', meaning: 'Bao dung' },
    { digit: '8', ko: '유진', reading: 'Yujin', meaning: 'Quý giá' },
    { digit: '9', ko: '민재', reading: 'Minjae', meaning: 'Tài năng' },
    { digit: '0', ko: '수아', reading: 'Sua', meaning: 'Xinh đẹp' },
  ],
  example: { month: 12, day: 18, surnameKo: '서', givenKo: '유진', reading: 'Seo Yujin', meaning: 'Quý giá' },
  vo: {
    hook: 'vo/hook.wav',
    ko: '',
    cta: 'vo/cta.wav',
    bgm: 'bgm.wav',
    months: 'vo/months.wav',
    days: 'vo/days.wav',
    example: 'vo/example.wav',
    koClips: [
      { file: 'vo_ko/ex_seo.wav', at: 13.9, vol: 1 },
      { file: 'vo_ko/ex_yujin.wav', at: 14.4, vol: 1 },
      { file: 'vo_ko/ex_seoyujin.wav', at: 15.1, vol: 1 },
    ],
    sfx: [
      { file: 'sfx_cc0/whoosh.wav', at: 2.55, vol: 0.24 },
      { file: 'sfx_cc0/pop.wav', at: 5.5, vol: 0.26 },
      { file: 'sfx_cc0/whoosh.wav', at: 6.35, vol: 0.24 },
      { file: 'sfx_cc0/pop.wav', at: 10.15, vol: 0.26 },
      { file: 'sfx_cc0/whoosh.wav', at: 11.05, vol: 0.24 },
      { file: 'sfx_cc0/chime.wav', at: 13.85, vol: 0.24 },
      { file: 'sfx_cc0/sparkle.wav', at: 15.1, vol: 0.26 },
      { file: 'sfx_cc0/whoosh.wav', at: 16.15, vol: 0.24 },
    ],
    duckWindows: [
      [5.45, 6.4],
      [9.55, 11.1],
      [20.3, 21.8],
    ],
  },
};
