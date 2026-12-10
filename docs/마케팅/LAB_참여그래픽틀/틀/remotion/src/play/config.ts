// 틀 기본값 — node docs/마케팅/LAB_참여그래픽틀/틀/새편.mjs <편 폴더> --실행 이 편마다 이 파일을 새로 찍는다.
// lang: 화면 언어 · kind: 참여그래픽 · 댓글참여 · format: 세부 포맷 5종(plan.ts) · slotDate: 게시 칸 날짜(현지)
// korean: 획순으로 쓰는 한국어(댓글한줄한글 · 댓글사연풀이 · 참여한글퀴즈) · romaji: 발음 표기 · local: 댓글에서 온 현지어 원문 · note: 현지어 풀이 한 줄
// options: 보기 셋(3초발음퀴즈는 한글 소리 · 참여한글퀴즈는 현지어 뜻) · answer: 정답 번호(화면에 내지 않는다 — 고정 댓글 · 다음 편에서 밝힌다)
// months · days: 생일한국이름 표(달 12칸 · 날 31칸 — 초안, 검수 뒤 고친다). 성 6개를 두 달씩 · 이름 10개를 날 끝자리로 나눠 써서 이름만으로 생일이 풀리지 않는다(GB3)
// monthPairs · dayDigits · example(생일한국이름, 선택): 두 달 묶음 성 6칸(2 × 3) · 날짜 끝자리 이름 10칸(2 × 5)과 읽기 · 현지어 뜻, 예시 생일의 이름 · 읽기 · 뜻.
//   있으면 화면은 이 표를 쓰고, 없으면 months 12칸 · days 31칸과 슬롯 날짜로 돌아간다(옛 편 그대로 렌더된다).
// vo: public/ 아래 소리 파일 — 빈 글이면 그 소리를 넣지 않는다(소리 없이도 바로 렌더된다)
//   hook · ko · cta · bgm(기본) + months · days · example(장면별 현지어 해설, 장면 시작 0.15초 뒤) · koClips(한국어 여러 번 읽기, 절대 초) · sfx(CC0 효과음, 절대 초)
//   duckWindows: 말이 없는 읽기 구간 [시작, 끝] 초 — 배경음은 그 안에서만 0.48로 올라가고 나머지(말 있는 구간)는 0.30, 끝 0.8초에 0으로 잦아든다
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
  kind: '참여그래픽',
  format: '3초발음퀴즈',
  slotDate: '2026-12-16',
  korean: '',
  romaji: '',
  local: '',
  note: '',
  options: ['달', '딸', '탈'],
  answer: 2,
  months: ['김', '이', '박', '최', '정', '강', '김', '이', '박', '최', '정', '강'],
  days: ['서준', '서연', '민준', '지우', '도윤', '하윤', '시우', '지민', '유준', '수아', '서준', '서연', '민준', '지우', '도윤', '하윤', '시우', '지민', '유준', '수아', '서준', '서연', '민준', '지우', '도윤', '하윤', '시우', '지민', '유준', '수아', '서준'],
  vo: { hook: '', ko: '', cta: '', bgm: '' },
};
