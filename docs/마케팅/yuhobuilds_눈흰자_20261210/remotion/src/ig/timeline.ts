// 「몽글이 눈에 흰자가 생겼다」 시간표(초). 말 낱말 시각(음성/범수/*.json, 빠르기 1.12)에 맞춘 자리다.
// 화면의 몽글이는 모두 실제로 받은 AI 영상이다 — 12-02 Y100 양말 칸(공용 작업본 yuhobuilds_배경지우기_20261202/영상칸/받음 o1_a · o1b_a — 「눈을 굴린다」 · 「눈이 몰린다」),
// 12-10 이 편이 새 장면(눈송이 · 영상칸/시작/i_snow.jpg)에서 다시 구운 w1~w3(눈 연기 말을 넣음 — 셋 다 흰자) · k1~k3(눈 연기 말을 빼고 「구슬 그대로」 — 셋 다 구슬 눈).

export const LEN = 23.3;
export const LEN_POST = 23.3;

export const T = {
  // ① 훅 — P1 0.12 「몽글이한테 눈을 굴리라고 했더니, 사람 흰자가 생겼어요」 · w1 0초부터(0.5초까지 구슬 눈 → 흰자)
  white: 0.62, // w1에서 흰자가 다 보이는 때 「흰자가 생겼다」
  close: 1.3, // 둘째 판(w2 — 눈이 몰림)의 흰자 순간
  cut3: 2.35, // 셋째 판(w3 — 눈알이 따라감)의 흰자 순간
  // ② 다섯 번 다 — V2 3.45 「양말 장면에서 두 번, 눈송이 장면에서 세 번. 다섯 번 다요」
  count: 3.4,
  pops: [3.42, 3.62, 4.67, 4.85, 5.03], // 「양말」 · 「두 번」 · 「눈송이」 · 「장면에서」 · 「세 번」
  countAll: 5.83, // 「다섯」 3.45 + 2.379
  // ③ 왜 — V3 6.95 「눈알이 구르는 걸 보이려고, 사람 눈을 그린 것 같아요」
  why: 6.9,
  whyB: 8.43, // 「사람」 6.95 + 1.479
  // ④ 고침 — V4 10.0 「눈 연기 말을 다 지우고, 두 눈은 끝까지 까만 구슬 그대로, 한 줄만 뒀더니」 · k1 화면 가득
  fix: 9.9,
  fixLine: 11.35, // 「두」 10.0 + 1.385
  // ⑤ 전후 나란히 — V5 14.05 「세 번 다 구슬 눈 그대로. 캐릭터 눈은 연기시키지 마세요」
  side: 14.0,
  rule: 15.7, // 「캐릭터」(V5 낱말 시각으로 고침)
  // ⑥ 자료 안내 — P2 17.6 「눈 대신 쓸 몸 동작 표는, 댓글에 눈 남기시면 PDF로 드려요」
  cta: 17.5,
  word: 18.96, // 「댓글에」 17.6 + 1.365
  pdf: 19.99, // 「PDF로」 17.6 + 2.405
} as const;

export const TG = { word: 19.2, pdf: 19.9 } as const; // 「게시글」 17.6 + 1.62 · 「PDF로」 17.6 + 2.325

export const VO: { id: string; at: number }[] = [
  { id: 'P1', at: 0.12 },
  { id: 'V2', at: 3.45 },
  { id: 'V3', at: 6.95 },
  { id: 'V4', at: 10.0 },
  { id: 'V5', at: 14.05 },
  { id: 'P2', at: 17.6 },
];

/** 화면 글 — 말과 같은 것만 크게(제작 절차 「알아듣기」). */
export const TXT = {
  hook1: '「눈을 굴려」라고 썼더니',
  hook2: '흰자가 생겼다',
  count1: '양말 2번, 눈송이 3번',
  count2: '다섯 번 다',
  why1: '눈알이 구르는 걸 보이려고',
  why2: '사람 눈을 그렸다',
  whyA: '원래 눈',
  whyB: '「눈을 굴려」',
  fix1: '눈 연기 말은 다 지우고',
  fix2: '「두 눈은 끝까지',
  fix3: '까만 구슬 그대로」',
  side1: '세 번 다 구슬 그대로',
  side2: '눈은 연기시키지 말 것',
  sideA: '「눈을 굴려」',
  sideB: '「구슬 그대로」',
  cta1: '눈 대신 쓸 몸 동작 표',
  table: [
    ['눈을 굴려', '몸이 폴짝'],
    ['눈이 몰려', '몸이 멈칫'],
    ['눈으로 따라가', '몸이 납작'],
  ] as [string, string][],
  dm1: '댓글에 「눈」',
  dm2: 'PDF로 드려요',
  pg1: '게시글 주소에서',
  pg2: 'PDF로 받으세요',
} as const;

/** 판 아래 숫자 — 12-02 두 판 + 12-10 세 판 / 12-10 세 판. */
export const NUM = { white: '흰자 5/5', bead: '흰자 0/3' } as const;

/** 받은 판(720×1280) 안의 눈 자리. 0.9초 장을 40px 격자로 잰 값(시안 없이 .tmp/y110/grid09.png). Shot의 ox · oy는 화면(1080×1920) 기준. */
export const EYE = {
  w1: { x: 522, y: 1062, whiteFrom: 0.6, whiteLoop: 0.6 },
  w2: { x: 522, y: 1055, whiteFrom: 0.6, whiteLoop: 0.6 },
  k1: { x: 522, y: 1062 },
} as const;

type R = { x: number; y: number; w: number; h: number };
const FACE: R = { x: 222, y: 560, w: 256, h: 330 }; // 오늘 판(입 없음)은 눈 아래까지
const BAND: R = { x: 232, y: 625, w: 236, h: 140 }; // 두 눈만 — 12-02 판의 입(받은 판에 생긴 것, y 770 아래)은 잘라 낸다

export const CROP = {
  count: [
    { vid: 'p_o1.mp4', from: 0.6, loop: 0.6, crop: BAND, label: '12월 2일 양말 장면' },
    { vid: 'p_o1b.mp4', from: 0.6, loop: 0.6, crop: BAND, label: '12월 2일 양말 장면' },
    { vid: 'w1.mp4', from: 0.6, loop: 0.6, crop: FACE, label: '12월 10일 눈송이 장면' },
    { vid: 'w2.mp4', from: 0.6, loop: 0.6, crop: FACE, label: '12월 10일 눈송이 장면' },
    { vid: 'w3.mp4', from: 0.6, loop: 0.6, crop: FACE, label: '12월 10일 눈송이 장면' },
  ] as { vid: string; from: number; loop?: number; crop: R; label: string }[],
  why: { x: 200, y: 560, w: 300, h: 420 } as R, // 눈 둘과 눈송이 아래
  side: { x: 130, y: 430, w: 440, h: 640 } as R, // 몸 전체(입이 없는 오늘 판만)
  ctaPair: { x: 150, y: 500, w: 400, h: 400 } as R,
} as const;

export const SFX: { file: string; at: number; v: number }[] = [
  { file: 'tok', at: 0.6, v: 0.42 },
  { file: 'tok', at: 1.3, v: 0.38 },
  { file: 'tok', at: 2.35, v: 0.38 },
  { file: 'swish', at: 3.4, v: 0.3 },
  { file: 'tok', at: 3.42, v: 0.32 },
  { file: 'tok', at: 3.62, v: 0.28 },
  { file: 'tok', at: 4.67, v: 0.32 },
  { file: 'tok', at: 4.85, v: 0.28 },
  { file: 'tok', at: 5.03, v: 0.32 },
  { file: 'thud', at: 5.83, v: 0.42 },
  { file: 'swish', at: 6.9, v: 0.3 },
  { file: 'tick', at: 8.43, v: 0.4 },
  { file: 'swish', at: 9.9, v: 0.3 },
  { file: 'tok', at: 11.35, v: 0.36 },
  { file: 'swish', at: 14.0, v: 0.3 },
  { file: 'ding', at: 14.5, v: 0.34 },
  { file: 'tick', at: 15.7, v: 0.38 },
  { file: 'swish', at: 17.5, v: 0.3 },
  { file: 'tok', at: 17.72, v: 0.28 },
  { file: 'tok', at: 17.88, v: 0.28 },
  { file: 'tok', at: 18.04, v: 0.28 },
];

/** 끝 효과음 — 판마다 말 박자가 달라 따로 둔다. */
export const SFX_END: Record<'dm' | 'post', { file: string; at: number; v: number }[]> = {
  dm: [{ file: 'tok', at: 18.96, v: 0.38 }, { file: 'tok', at: 19.99, v: 0.34 }],
  post: [{ file: 'tok', at: 19.2, v: 0.38 }, { file: 'tok', at: 19.9, v: 0.34 }],
};

/** 배경음 — 보유곡 05_Toddler-Kids의 1.25~24.6초(곡 1.0초의 빈 마디를 건너뜀)(지난 두 편 밝은_052 · 01_Joyful과 다른 곡). 흰자 순간에 잠깐 줄인다. */
export const BGM = { file: 'bgm.wav', vol: 0.28, from: 0, skip: 1.25, duck: 0.12, fadeOut: 0.6 };
