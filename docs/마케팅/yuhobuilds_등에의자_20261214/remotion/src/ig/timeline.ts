// 「사진 속 사람 등에 의자가 붙어 있었다」 시간표(초). 말 낱말 시각(음성/범수/*.json, 빠르기 1.12)에 맞춘 자리다.
// 화면의 사진은 모두 실제 파일이다 — 고치기 전 판(docs/디자인/synk.im_새로짓기_20261119/시안/assets/d/senior-taeo.webp)과
// 12-10에 의자만 지워 바꾼 판(experiences/synk-home-v2/public/assets/v11/d/senior-taeo.webp), 둘 다 1200×896.

export const LEN = 22.8;
export const LEN_POST = 22.8;

export const T = {
  // ① 훅 — P1 0.1 「회사 홈페이지에 올린 사진인데, 이 사람 등에 의자가 붙어 있었어요」
  ring: 0.35, // 의자 둘레에 버터 고리가 그려지기 시작
  push: 1.0, // 의자가 붙은 자리로 확 다가감
  chair: 2.35, // 「의자가」 0.1 + 2.247
  // ② 한 몸 — V2 3.75 「AI가 의자랑 사람을 한 몸으로 그린 거예요」
  close: 3.6,
  closeB: 4.53, // 「사람을」 3.75 + 0.771 — 둘째 확대(등 뒤 의자 다리)
  oneBody: 4.93, // 「한 몸으로」 3.75 + 1.179
  // ③ 그대로 걸림 — V3 6.4 「이 사진이 그대로, 홈페이지에 걸려 있었죠」
  page: 6.3,
  pageHang: 7.25, // 「홈페이지에」 6.4 + 0.846
  // ④ 고침 — V4 8.95 「캡처로 짚고 나서, 의자만 지운 그림으로 같은 날 바꿨어요」
  fix: 8.8,
  snap: 9.0, // 「캡처로」 8.95 + 0.05 — 셔터처럼 번쩍
  wipe: 9.99, // 「의자만」 8.95 + 1.039
  sameDay: 10.87, // 「같은」 8.95 + 1.916
  // ⑤ 볼 곳 셋 — V5 12.4 「AI 사진은 올리기 전에, 손, 등, 뒤 배경을 확대해서 보세요」
  check: 12.3,
  hand: 13.82, // 「손」 12.4 + 1.42
  back: 14.34, // 「등」 12.4 + 1.941
  bg: 14.93, // 「뒤」 12.4 + 2.532
  zoom: 15.4, // 「확대해서」 12.4 + 2.999
  // ⑥ 자료 안내 — P2 16.75 「확대해서 볼 자리 점검표는, 댓글에 의자 남기시면 PDF로 드려요」
  cta: 16.6,
  word: 18.35, // 「댓글에」 16.75 + 1.604
  pdf: 19.39, // 「PDF로」 16.75 + 2.643
} as const;

export const TG = { word: 18.35, pdf: 19.1 } as const; // 「게시글」 16.75 + 1.597 · 「PDF로」 16.75 + 2.35

export const VO: { id: string; at: number }[] = [
  { id: 'P1', at: 0.1 },
  { id: 'V2', at: 3.75 },
  { id: 'V3', at: 6.4 },
  { id: 'V4', at: 8.95 },
  { id: 'V5', at: 12.4 },
  { id: 'P2', at: 16.75 },
];

/** 화면 글 — 말과 같은 것만 크게(제작 절차 「알아듣기」). */
export const TXT = {
  hook1: '홈페이지에 올린 사진',
  hook2: '등에 의자가 붙었다',
  close1: 'AI가 의자와 사람을',
  close2: '한 몸으로 그렸다',
  page1: '이 사진 그대로',
  page2: '홈페이지에 걸렸다',
  fix1: '의자만 지운 그림으로',
  fix2: '같은 날 바꿨다',
  before: '고치기 전',
  after: '고친 뒤',
  check1: '올리기 전에 확대해서 볼 곳',
  spots: ['손', '등', '뒤 배경'],
  cta1: '확대해서 볼 자리 점검표',
  dm1: '댓글에 「의자」',
  dm2: 'PDF로 드려요',
  pg1: '게시글 주소에서',
  pg2: 'PDF로 받으세요',
} as const;

/** 사진(1200×896) 안의 자리. 12-14에 잘라 본 값(.tmp 없이 ffmpeg crop으로 확인). */
type R = { x: number; y: number; w: number; h: number };
export const SPOT = {
  chair: { x: 712, y: 284, w: 212, h: 366 } as R, // 등에 붙은 접이식 의자 전체
  top: { x: 660, y: 270, w: 300, h: 240 } as R, // 어깨 · 의자 등판이 붙은 자리
  legs: { x: 720, y: 430, w: 280, h: 224 } as R, // 등 뒤로 매달린 의자 다리
  hand: { cx: 636, cy: 592 },
  back: { cx: 730, cy: 440 },
  bg: { cx: 872, cy: 420 },
} as const;

export const SFX: { file: string; at: number; v: number }[] = [
  { file: 'swish', at: 0.3, v: 0.3 },
  { file: 'tick', at: 0.75, v: 0.36 },
  { file: 'swish', at: 1.0, v: 0.34 },
  { file: 'thud', at: 2.35, v: 0.42 },
  { file: 'swish', at: 3.6, v: 0.3 },
  { file: 'tok', at: 4.53, v: 0.34 },
  { file: 'thud', at: 4.93, v: 0.36 },
  { file: 'swish', at: 6.3, v: 0.3 },
  { file: 'tok', at: 7.25, v: 0.34 },
  { file: 'tick', at: 9.0, v: 0.42 },
  { file: 'swish', at: 9.99, v: 0.34 },
  { file: 'ding', at: 10.87, v: 0.34 },
  { file: 'swish', at: 12.3, v: 0.28 },
  { file: 'tok', at: 13.82, v: 0.34 },
  { file: 'tok', at: 14.34, v: 0.34 },
  { file: 'tok', at: 14.93, v: 0.34 },
  { file: 'tick', at: 15.4, v: 0.36 },
  { file: 'swish', at: 16.6, v: 0.3 },
];

export const SFX_END: Record<'dm' | 'post', { file: string; at: number; v: number }[]> = {
  dm: [{ file: 'tok', at: 18.35, v: 0.38 }, { file: 'tok', at: 19.39, v: 0.34 }],
  post: [{ file: 'tok', at: 18.35, v: 0.38 }, { file: 'tok', at: 19.1, v: 0.34 }],
};

/** 배경음 — 보유곡 시티팝_147 앞 30초(지난 세 편의 05_Toddler-Kids · 가야금코믹언더스코어 · 따뜻_118과 다른 곡). */
export const BGM = { file: 'bgm.wav', vol: 0.24, skip: 0, fadeOut: 0.6 };
