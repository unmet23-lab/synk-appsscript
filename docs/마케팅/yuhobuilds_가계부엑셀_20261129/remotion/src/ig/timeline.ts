// 「손으로 쓴 가계부 한 장 — 클로드가 엑셀 파일로」 시간표(초). 말 낱말 시각(음성/범수/*.json)에 맞춘 자리다.
// 실제 화면과 잰 값은 2026-11-29 20:02~20:13 클로드 웹 실험 세 번(시안/실험/)에서 왔다.

/** 인스타 판(키워드 DM) 길이 · 게시글판 길이 — 끝 2.2초는 고정 엔딩. 원본 38.3초의 71% · 70%(나란히 70~140%). */
export const LEN = 27.3;
export const LEN_POST = 26.9;
/** SYNK SHIFT 네이버 클립 판 길이 — 말 P2CLIP(3.152초)이 24.25에 끝나고 0.55초 뒤 SYNK SHIFT 엔딩 2.2초. */
export const LEN_CLIP = 27.0;

export const T = {
  // ① 결과 먼저 — P1 0.30 「손으로 쓴 가계부 한 쪽이, 막대그래프까지 든 엑셀 파일이 됐어요」
  wipe: 0.9,
  mong: 3.75,
  // ② 막힘 — V2 3.85 「한 달 치를 엑셀로 옮기려면, 한 줄씩 다시 쳐야 하잖아요」
  again1: 5.3, // 말 「한 줄씩」 3.85 + 1.45
  // ③ 보낸 것 — V3 6.85 「그래서 클로드에 사진을 올리고, 이 한 줄만 보냈어요」
  send: 6.75,
  type: 8.2, // 말 「이 한 줄만」 6.85 + 1.63
  // ④ 받은 표 — V4 9.85 「30초쯤 뒤에, 열여섯 줄이 한 칸도 안 틀리고 표로 들어왔어요」
  result: 9.75,
  rows: 10.75, // 말 「열여섯」 9.85 + 1.21
  right: 11.56, // 말 「한 칸도」 9.85 + 1.71
  // ⑤ 반전 — V5 13.7 「근데 막대그래프를 보니까… 카페에 쓴 돈이, 장 본 돈보다 많더라고요」
  twist: 13.6, // 몽글이가 쳐다봄(Omni m1 앞 0.4초)
  chart: 14.0, // 받은 막대그래프로
  raceAt: 13.75, // 가계부 16줄을 날짜 차례대로 쌓기 시작 — 그래프가 뜨는 14.0에 앞 세 줄이 이미 서 있다(이해 시험 r1 · r2 s 「14초 그래프가 비어 보임」)
  overtake: 14.95, // 11/22 「카페 친구랑」 13,600원 — 카페가 장보기를 넘는 줄(0.32초에 걸쳐 자람), 11/25는 15.31부터
  coffee: 15.29, // 말 「카페에」 13.7 + 1.59
  boxAt: 15.45, // 마지막 줄까지 쌓인 뒤 카페 막대에 테
  react: 16.3,
  // ⑥ 전후 다시 · 끝 한마디 — V6 18.75 「이번 달은… 카페부터 줄여 볼게요」
  again: 17.9, // 말 V5가 17.63에 끝나면 곧 사진과 그래프를 나란히(말 없는 1.1초에 화면이 바뀐다)
  againWord: 18.7, // 「이번 달은」 — 말 V6 18.75
  cut: 19.62, // 말 「카페부터」 18.75 + 0.87
  // ⑦ 자료 안내 — P2 21.1 「보낸 한 줄이랑 잘 찍는 법은, 댓글에 가계부 남기시면 PDF로 보내 드려요」
  cta: 21.0,
  word: 22.68, // 말 「댓글에」 21.1 + 1.58
} as const;

/** 키워드 DM이 없는 판의 끝 — 말 P2G 「보낸 한 줄이랑 잘 찍는 법은, 게시글에 적어 뒀어요」. */
export const P2G_AT = 21.1;
export const TG = { word: 22.87 } as const; // 21.1 + 1.77
/** SYNK SHIFT 네이버 클립 판의 끝 — 말 P2CLIP 「보낸 한 줄이랑 가릴 항목은, 아래 블로그 버튼에 정리해 두었어요.」(회차04_가계부엑셀/음성/P2CLIP.json). */
export const TCLIP = { word: 22.7 } as const; // 21.1 + 1.602(「아래」)

export const VO: { id: string; at: number }[] = [
  { id: 'P1', at: 0.3 },
  { id: 'V2', at: 3.85 },
  { id: 'V3', at: 6.85 },
  { id: 'V4', at: 9.85 },
  { id: 'V5', at: 13.7 },
  { id: 'V6', at: 18.75 },
  { id: 'P2', at: 21.1 },
];

/** 잰 값 — 첫 실험(run1)의 받은 파일을 사진과 한 줄씩 대조했다(시안/실험/받은파일_run1.xlsx). */
export const NUM = { rows: 16, cafe: 57900, grocery: 51000, cafeN: 9, groceryN: 2 }; // 카페 아홉 줄 · 장보기 두 줄(사진의 16줄에서 셈)

/** 실제 화면(remotion/public/img) — 원본 px 크기. 휴대폰 폭 430px를 3배로 찍어 잘랐다(시안/실험/). */
export const IMG = {
  ledger: { src: 'img/ledger.png', w: 1086, h: 1448 },
  send: { src: 'img/send.png', w: 1210, h: 750 },
  sheet: { src: 'img/sheet.png', w: 1290, h: 1320 },
  chart: { src: 'img/chart.png', w: 1210, h: 1384 },
} as const;

/** 받은 표 미리보기(sheet.png)에서 보일 자리와 줄마다 짚을 상자(원본 px). 4~19행 = 사진의 16줄, 20행 = 합계. */
export const SHEET = {
  hookY: 140,
  sendY: 0,
  sendH: 750,
  tableY: 140,
  tableH: 1130,
  rows: Array.from({ length: 16 }, (_, i) => ({ x: 72, y: Math.round(210.8 + i * 62.28), w: 1100, h: 62 })),
};

/** 받은 막대그래프(chart.png)에서 보일 자리와 카페 막대 상자(원본 px). 막대 자리는 그림의 막대 색을 재서 얻었다. */
export const CHART = {
  y: 60,
  h: 1300,
  cafe: { x: 222, y: 400, w: 132, h: 930 },
  base: 1247, // 막대 바닥(0원 선) — 막대가 여기서부터 솟는다
  /** 반전 장면에서 크게 보일 막대 부분(y축 숫자 · 제목 빼고, 가로축 이름까지) */
  zoom: { x: 200, y: 360, w: 960, h: 980 },
  /** 카페 · 장보기 · 배달 · 교통 · 생활용품 · 의료 */
  /** 사진의 16줄을 날짜 차례로 [막대 번호, 금액] — 카페 0 · 장보기 1 · 배달 2 · 교통 3 · 생활용품 4 · 의료 5 */
  entries: [[1, 32400], [0, 4800], [3, 30000], [0, 4500], [2, 21000], [0, 4800], [4, 7000], [0, 11300], [1, 18600], [0, 4800], [2, 16500], [0, 4500], [5, 6800], [0, 4800], [0, 13600], [0, 4800]] as [number, number][],
  bars: [
    { x: 232, w: 111, top: 413 },
    { x: 390, w: 109, top: 513 },
    { x: 546, w: 110, top: 709 },
    { x: 701, w: 111, top: 817 },
    { x: 858, w: 111, top: 1149 },
    { x: 1015, w: 110, top: 1153 },
  ],
};

export const SFX: { file: string; at: number; v: number }[] = [
  { file: 'swish', at: 0.9, v: 0.36 },
  { file: 'tok', at: 1.25, v: 0.4 },
  { file: 'swish', at: 3.75, v: 0.32 },
  { file: 'swish', at: 6.75, v: 0.34 },
  { file: 'tok', at: 8.2, v: 0.4 },
  { file: 'swish', at: 9.75, v: 0.34 },
  { file: 'tick', at: 10.8, v: 0.22 },
  { file: 'tick', at: 10.97, v: 0.22 },
  { file: 'tick', at: 11.14, v: 0.22 },
  { file: 'tick', at: 11.31, v: 0.22 },
  { file: 'tok', at: 11.45, v: 0.4 },
  { file: 'swish', at: 14.0, v: 0.34 },
  { file: 'tick', at: 14.1, v: 0.2 },
  { file: 'tick', at: 14.74, v: 0.2 },
  { file: 'tick', at: 14.95, v: 0.24 },
  { file: 'thud', at: 15.45, v: 0.5 },
  { file: 'swish', at: 16.3, v: 0.3 },
  { file: 'swish', at: 17.9, v: 0.36 },
  { file: 'tok', at: 19.62, v: 0.4 },
  { file: 'swish', at: 21.0, v: 0.38 },
];

/** 끝 효과음 — 판마다 말 박자가 달라 따로 둔다. */
export const SFX_END: Record<'dm' | 'post' | 'clip', { file: string; at: number; v: number }[]> = {
  dm: [{ file: 'tok', at: 22.68, v: 0.42 }],
  post: [{ file: 'tok', at: 22.87, v: 0.42 }],
  clip: [{ file: 'tok', at: 22.7, v: 0.42 }],
};

export const BGM = { file: 'bgm.wav', vol: 0.42, fadeOut: 0.6 };
