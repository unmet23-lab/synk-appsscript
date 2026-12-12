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
  lang: 'mn',
  kind: '댓글참여',
  format: '댓글사연풀이',
  slotDate: '2026-12-17',
  korean: '배고파요',
  romaji: 'Бэгопаё',
  local: 'Өлсөж байна',
  note: '배\u00a0—\u00a0гэдэс 고\u2060파\u2060요\u00a0—\u00a0өлсөж\u00a0байна', // 줄은 두 토막 사이에서만 바뀐다(\u00a0 · 한글 낱자 사이 \u2060)
  options: [],
  answer: null,
  months: ['김', '이', '박', '최', '정', '강', '김', '이', '박', '최', '정', '강'],
  days: ['서준', '서연', '민준', '지우', '도윤', '하윤', '시우', '지민', '유준', '수아', '서준', '서연', '민준', '지우', '도윤', '하윤', '시우', '지민', '유준', '수아', '서준', '서연', '민준', '지우', '도윤', '하윤', '시우', '지민', '유준', '수아', '서준'],
  vo: {
    hook: '',
    ko: 'vo_ko/bg_nat.wav', // 소진(Typecast ssfm-v30 · tempo 0.95) 「배고파요.」 — 획순이 끝난 뒤(WRITE.end + 0.1초) 한 번
    cta: '',
    bgm: 'bgm.wav',
    // 몽골어 목소리는 넣지 않는다(검증한 몽골어 음성이 없어 LAB 장부 「국가별 음성·자막」대로 한국어 음성 + 검수한 자막). 뜻 풀이 칸에서 한 번 더 읽는다.
    koClips: [{ file: 'vo_ko/bg_nat.wav', at: 12.3 }],
    sfx: [
      { file: 'sfx_cc0/whoosh.wav', at: 0, vol: 0.24 },
      { file: 'sfx_cc0/whoosh.wav', at: 3.0, vol: 0.24 },
      { file: 'sfx_cc0/whoosh.wav', at: 6.0, vol: 0.24 },
      { file: 'sfx_cc0/sparkle.wav', at: 10.3, vol: 0.3 },
      { file: 'sfx_cc0/whoosh.wav', at: 11.5, vol: 0.24 },
      { file: 'sfx_cc0/whoosh.wav', at: 14.5, vol: 0.24 },
      { file: 'sfx_cc0/chime.wav', at: 14.55, vol: 0.28 },
    ],
    // 배경음을 올리는 말 없는 읽기 구간(말: 10.45~11.42 · 12.3~13.27)
    duckWindows: [[0, 10.4], [11.5, 12.25], [13.35, 18]],
  },
};
