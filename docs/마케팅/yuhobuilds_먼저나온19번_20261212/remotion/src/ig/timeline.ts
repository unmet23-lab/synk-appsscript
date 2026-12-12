// 「먼저 나온 19번」 시간표(초). 말 낱말 시각(음성/범수/*.json)에 맞춘 자리다.
// 화면은 새 대화 세 번(claude -p · Sonnet 5.5)이 만든 HTML을 크롬에서 눌러 찍은 그대로다(public/real — 첫 대화 빨강 · 둘째 노랑 · 셋째 주황).
export const LEN = 27.5;
export const END = 25.3; // 고정 엔딩 시작(2.2초)

export const VO: { id: string; at: number }[] = [
  { id: 'V1', at: 0.1 },
  { id: 'V2', at: 2.45 },
  { id: 'V3', at: 7.35 },
  { id: 'V4', at: 10.95 },
  { id: 'V5', at: 14.1 },
  { id: 'V6', at: 18.1 },
  { id: 'P2', at: 21.2 },
];

export const T = {
  swap: 1.12, // 「화면」 — 진동벨 더미가 실제 번호 화면으로 바뀐다
  ask: 2.45, // V2 「에이아이한테 한 줄」
  tap1: 3.88, // 「누르면」 16 → 17
  chime: 5.27, // 「딩동」
  first: 7.35, // V3 떡볶이는 19번이 먼저
  tap2: 9.7, // 「누르면」 17 → 18
  more: 10.95, // V4 「한 줄 더」
  quote: 12.2, // 「먼저 나온」
  pick: 14.1, // V5
  tap3: 14.62, // 「누르니까」 — 19 단추
  call: 15.1, // 「바로 십구 번」
  three: 16.05, // 「새 대화로 세 번」
  eat: 18.1, // V6
  wait: 19.37, // 「십팔 번 까몽은」
  cta: 21.2, // P2
  word: 22.45, // 「댓글에」
  gift: 23.65, // 「그대로 붙일 글」
} as const;
export const TG = { word: 23.45, gift: 22.6 } as const; // P2G 「게시글」 · 「그대로」

export const SFX: { file: string; at: number; v: number }[] = [
  { file: 'swish', at: T.swap - 0.05, v: 0.34 },
  { file: 'dingdong', at: T.swap + 0.12, v: 0.2 },
  { file: 'swish', at: T.ask, v: 0.26 },
  { file: 'tok', at: T.tap1, v: 0.4 },
  { file: 'dingdong', at: T.tap1 + 0.12, v: 0.3 },
  { file: 'dingdong', at: T.chime + 0.05, v: 0.4 },
  { file: 'swish', at: T.first, v: 0.26 },
  { file: 'tok', at: T.tap2, v: 0.4 },
  { file: 'thud', at: T.tap2 + 0.25, v: 0.36 },
  { file: 'swish', at: T.more, v: 0.28 },
  { file: 'tick', at: T.quote, v: 0.3 },
  { file: 'swish', at: T.pick, v: 0.24 },
  { file: 'tok', at: T.tap3, v: 0.45 },
  { file: 'dingdong', at: T.call - 0.1, v: 0.42 },
  { file: 'tick', at: T.three, v: 0.32 },
  { file: 'tick', at: T.three + 0.25, v: 0.32 },
  { file: 'tick', at: T.three + 0.5, v: 0.32 },
  { file: 'swish', at: T.eat, v: 0.26 },
  { file: 'thud', at: T.wait, v: 0.3 },
  { file: 'swish', at: T.cta, v: 0.26 },
];

/** 배경음 — 보유곡 가야금코믹언더스코어(지난 편들의 시티팝_147 · 01_Joyful · 밝은_052와 다른 곡) */
export const BGM = { file: 'bgm.wav', vol: 0.26, fadeOut: 0.6 };
