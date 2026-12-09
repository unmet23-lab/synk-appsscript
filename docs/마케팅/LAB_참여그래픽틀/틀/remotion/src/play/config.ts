// 틀 기본값 — node docs/마케팅/LAB_참여그래픽틀/틀/새편.mjs <편 폴더> --실행 이 편마다 이 파일을 새로 찍는다.
// lang: 화면 언어 · kind: 참여그래픽 · 댓글참여 · format: 세부 포맷 5종(plan.ts) · slotDate: 게시 칸 날짜(현지)
// korean: 획순으로 쓰는 한국어(댓글한줄한글 · 댓글사연풀이 · 참여한글퀴즈) · romaji: 발음 표기 · local: 댓글에서 온 현지어 원문 · note: 현지어 풀이 한 줄
// options: 보기 셋(3초발음퀴즈는 한글 소리 · 참여한글퀴즈는 현지어 뜻) · answer: 정답 번호(화면에 내지 않는다 — 고정 댓글 · 다음 편에서 밝힌다)
// months · days: 생일한국이름 표(달 12칸 · 날 31칸 — 초안, 검수 뒤 고친다). 성 6개를 두 달씩 · 이름 10개를 날 끝자리로 나눠 써서 이름만으로 생일이 풀리지 않는다(GB3)
// vo: public/ 아래 소리 파일 — 빈 글이면 그 소리를 넣지 않는다(소리 없이도 바로 렌더된다)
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
  vo: { hook: string; ko: string; cta: string; bgm: string };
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
