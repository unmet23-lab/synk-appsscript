// 「사진 한 장이 네 겹으로」 시간표(초). 말 낱말 시각(음성/범수/*.json)에 맞춘 자리다.
// 그림 · 영상은 banana3-25d-parallax가 이 PC에서 실제로 낸 것 그대로다(public/img/L1~L4 · vid/tool.mp4, 몽글 카드 vid/card.mp4는 같은 렌더러로 다섯 겹을 다시 구운 것).
export const LEN = 26.55;
export const END = 24.35; // 고정 엔딩 시작(2.2초)

export const VO: { id: string; at: number }[] = [
  { id: 'V1', at: 0.1 },
  { id: 'V2', at: 2.35 },
  { id: 'V3', at: 7.2 },
  { id: 'V4', at: 12.1 },
  { id: 'V5', at: 17.45 },
  { id: 'P2', at: 21.0 },
];

export const T = {
  split: 0.45, // 사진이 겹으로 벌어지기 시작
  four: 1.16, // 「네 겹으로」
  dive: 1.75, // 겹이 다시 모이며 도구 영상으로
  tool: 2.35, // V2
  line: 4.14, // 「입체 영상으로 만들어 줘」
  cam: 5.73, // 「카메라가」
  cut: 7.2, // V3 트리
  sofa: 7.72,
  table: 8.3,
  empty: 9.79, // 「트리가 서 있던 자리」 — 빈 방으로 밀어 바꿈
  wall: 10.79, // 「벽까지」
  but: 12.1, // V4 「다만 설치가」
  s1: 13.78, // 「구글 안티그래비티」
  s2: 14.7, // 「도구를 넣어야」
  s3: 15.25,
  min: 16.48, // 「삼 분」
  card: 17.45, // V5
  mongle: 17.73, // 「몽글이를」
  xmas: 19.48, // 「연말 카드」
  reprise: 20.55, // 끝 3초 — 네 겹 다시
  cta: 21.0, // P2
  word: 22.63, // 「네겹」
  gift: 23.4, // 「보내 드려요」
} as const;
export const TG = { word: 22.13, gift: 22.8 } as const; // P2G 「게시글 주소에」 · 「올려 뒀어요」

export const SFX: { file: string; at: number; v: number }[] = [
  { file: 'swish', at: T.split - 0.04, v: 0.36 },
  { file: 'tick', at: T.four, v: 0.3 },
  { file: 'swish', at: T.dive, v: 0.3 },
  { file: 'tick', at: T.line, v: 0.26 },
  { file: 'tok', at: T.cut, v: 0.34 },
  { file: 'tok', at: T.sofa, v: 0.34 },
  { file: 'tok', at: T.table, v: 0.34 },
  { file: 'swish', at: T.empty - 0.05, v: 0.3 },
  { file: 'thud', at: T.but, v: 0.32 },
  { file: 'tick', at: T.s1, v: 0.3 },
  { file: 'tick', at: T.s2, v: 0.3 },
  { file: 'tick', at: T.s3, v: 0.3 },
  { file: 'thud', at: T.min, v: 0.3 },
  { file: 'swish', at: T.card, v: 0.28 },
  { file: 'swish', at: T.reprise, v: 0.32 },
];

/** 배경음 — 보유곡 따뜻_118(지난 편들의 가야금 · 시티팝 · Joyful · 밝은과 다른 곡, 0~30초는 빈 마디 없음) */
export const BGM = { file: 'bgm.wav', vol: 0.24, fadeOut: 0.6 };
