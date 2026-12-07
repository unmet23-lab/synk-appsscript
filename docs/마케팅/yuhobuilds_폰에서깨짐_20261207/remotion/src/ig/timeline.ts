// 「AI로 만든 공고 화면, 폰에서 열어 보니 제목이 세로로」 시간표(초). 말 낱말 시각(음성/범수/*.json, 빠르기 1.12)에 맞춘 자리다.
// 화면의 공고 페이지는 12-03 사건 커밋 11f5e50ce의 고치기 전 CSS(before)와, 12-07 새 클로드 첫 대화가 준 CSS를 덧붙인 판(after)을 크롬으로 띄워 찍은 것이다(.tmp/y108 → public/sweep).
// 카드 글(가게 이름 · 공고 제목)만 회사 이름을 가리려고 예시로 바꿨다 — 배치 코드 · CSS는 그 커밋 그대로다.
// 몽글 칸은 Flow가 새 화면으로 막혀(현장 노트 브라우저_게시 12-06) GPT 정지 그림 세 장(i_phone · i_shock · i_happy)을 움직여 쓴다.

export const LEN = 24.6;
export const LEN_POST = 24.6;

export const T = {
  // ① 훅 — V1 0.10 「AI로 만든 공고 화면, PC에선 멀쩡했는데요,」 · PC 폭 창이 줄어들며 제목이 꺾인다
  shrinkFrom: 0.45,
  shrinkTo: 1.4,
  phone: 1.5, // 폰 화면 크게(390px 실제 화면)
  // ② V2 2.62 「폰으로 열자, 제목이 한 글자씩 세로로 꺾였어요.」
  chars: 3.89, // 「한」
  vertical: 4.42, // 「세로로」
  bent: 4.68, // 「꺾였어요」
  shock: 5.3, // 몽글이 화면을 보고 놀람
  jolt: 5.55,
  // ③ V3 6.55 「창을 줄여 보니, 폰 크기 가까이 가면 이렇게 무너져요.」 · 고치기 전 창을 천천히 줄인다
  sweep: 6.5,
  sweepA: 6.7,
  sweepB: 8.5,
  near: 7.32, // 「폰」
  collapse: 8.54, // 「무너져요」
  // ④ V4 9.35 「그래서 새 대화창에 한 줄을 붙여 똑같이 세 번 맡겼더니, 세 번 다 고쳤어요.」(이해 시험 r1 둘 「새 클로드가 뭔지 모름」으로 다시 녹음 · 3.53초) · 고친 창을 줄여도 제목이 한 줄
  fix: 9.25,
  fixA: 9.5,
  fixB: 12.3,
  line: 10.16, // 「한 줄을」
  three: 11.04, // 「세 번」
  allFixed: 12.02, // 「세 번 다」
  // ⑤ V5 13.1 「고친 화면은 끝까지 줄여도 제목이 한 줄 그대로예요.」 · 폰 두 대 나란히(전 · 후)
  side: 13.0,
  toEnd: 13.79, // 「끝까지」
  oneLine: 14.97, // 「한 줄」
  // ⑥ V6 15.95 「AI가 만든 화면은, 폰 크기까지 줄여 보라고 시키세요.」
  happy: 15.95,
  bounce: 16.15,
  wipe: 17.05, // 가운데 선을 밀어 전 → 후
  wipeA: 17.25,
  wipeB: 18.25,
  ask: 17.18, // 「폰 크기까지」
  // ⑦ 자료 안내 — P2 19.05 「한 줄은 복사해 가세요. 댓글에 폰이라고 쓰시면 점검표까지 드려요.」(올리기 전 검사 1차 「끝 줄이 12-09 편과 같다」로 다시 녹음)
  cta: 19.0,
  word: 20.33, // 「댓글에」
  pdf: 21.38, // 「점검표까지」
} as const;

export const TG = { word: 20.93, pdf: 20.38 } as const; // P2G 「한 줄은 복사해 가세요. 점검표까지 게시글 주소에 올려 뒀어요.」 「게시글」 · 「점검표까지」

export const VO: { id: string; at: number }[] = [
  { id: 'V1', at: 0.1 },
  { id: 'V2', at: 2.62 },
  { id: 'V3', at: 6.55 },
  { id: 'V4', at: 9.35 },
  { id: 'V5', at: 13.1 },
  { id: 'V6', at: 15.95 },
  { id: 'P2', at: 19.05 },
];

/** 390px 실제 화면에서 공고 제목 자리(CSS px) — 크롬으로 잰 값(.tmp/y108/rect.mjs) */
export const TITLE_BEFORE = { x: 20, y: 102, w: 20, h: 343 };
export const TITLE_AFTER = { x: 20, y: 102, w: 350, h: 26 };

export const SFX: { file: string; at: number; v: number }[] = [
  { file: 'swish', at: 0.45, v: 0.3 },
  { file: 'tok', at: 1.5, v: 0.36 },
  { file: 'tick', at: 3.89, v: 0.3 },
  { file: 'tick', at: 4.03, v: 0.26 },
  { file: 'tick', at: 4.17, v: 0.3 },
  { file: 'tick', at: 4.31, v: 0.26 },
  { file: 'thud', at: 4.68, v: 0.44 },
  { file: 'swish', at: 5.3, v: 0.3 },
  { file: 'thud', at: 5.55, v: 0.42 },
  { file: 'swish', at: 6.5, v: 0.3 },
  { file: 'tok', at: 7.32, v: 0.32 },
  { file: 'thud', at: 8.54, v: 0.4 },
  { file: 'swish', at: 9.25, v: 0.3 },
  { file: 'tok', at: 10.16, v: 0.34 },
  { file: 'tok', at: 11.04, v: 0.3 },
  { file: 'tick', at: 12.02, v: 0.4 },
  { file: 'swish', at: 13.0, v: 0.3 },
  { file: 'tok', at: 13.15, v: 0.3 },
  { file: 'tok', at: 13.35, v: 0.3 },
  { file: 'tick', at: 14.97, v: 0.4 },
  { file: 'swish', at: 15.95, v: 0.3 },
  { file: 'tok', at: 16.15, v: 0.36 },
  { file: 'swish', at: 17.05, v: 0.3 },
  { file: 'swish', at: 17.25, v: 0.26 },
  { file: 'tick', at: 18.25, v: 0.4 },
  { file: 'swish', at: 19.0, v: 0.3 },
];

export const SFX_END: Record<'dm' | 'post', { file: string; at: number; v: number }[]> = {
  dm: [{ file: 'tok', at: 20.33, v: 0.38 }, { file: 'tok', at: 21.38, v: 0.34 }],
  post: [{ file: 'tok', at: 20.38, v: 0.34 }, { file: 'tok', at: 20.93, v: 0.38 }],
};

/** 배경음 — 보유곡 시티팝_147의 27~55초(README 「빈 마디 없는 구간 27~104초」 · 지난 두 편 05_Toddler-Kids · 01_Joyful과 다른 곡) */
export const BGM = { file: 'bgm.wav', vol: 0.28, duck: 0.14, fadeOut: 0.6 };
