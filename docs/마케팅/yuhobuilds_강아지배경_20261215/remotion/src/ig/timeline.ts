// 「거실 뛰는 강아지 영상, 배경만 지우기」 시간표(초). 말 낱말 시각(음성/범수/*.json)에 맞춘 자리다.
// vid/dog.webm은 BEN3 공식 웹 데모가 vid/r1.mp4(넣은 영상 그대로)에서 낸 투명 영상이다(24fps, 앞 2.5초 + 뒤 1.5초 두 번 돌려 이음).
// vid/web.mp4는 같은 데모 화면을 이 PC 크롬에서 실제로 찍은 것이다(올리기 → 단추 → 「Done · 7.8s processing」).
export const LEN = 21.4;
export const END = 19.2; // 고정 엔딩 시작(2.2초)

export const VO: { id: string; at: number }[] = [
  { id: 'V1', at: 0.12 },
  { id: 'V2', at: 2.8 },
  { id: 'V3', at: 6.72 },
  { id: 'V4', at: 9.3 },
  { id: 'V5', at: 12.45 },
  { id: 'P2', at: 15.95 },
];

export const T = {
  wipe: 0.45, // 거실 → 눈길 밀어 바꿈 시작
  wiped: 1.35,
  bg: 1.44, // 「배경만」
  web: 2.7, // V2 실제 웹 화면
  free: 5.03, // 「가입 없이」
  up: 4.4, // 「올리고」 뒤 — 누름 · 처리 중 토막으로
  click: 5.28, // 화면 녹화 속 실제 누름(녹화 6.478초 = 4.4 + 0.88)
  done: 6.6, // 결과 화면
  sec: 6.72, // 「팔 초 만에」
  clear: 7.4, // 투명 영상 크게
  card: 9.2, // V4 눈길 카드
  xmas: 10.79, // 「연말」
  but: 12.4, // V5 다만
  tail: 12.72, // 「꼬리」
  black: 14.26, // 「검은」
  reprise: 15.75, // 끝 3초 — 카드 다시
  word: 17.41, // 「눈길」
  gift: 18.19, // 「보내 드려요」
} as const;
export const TG = { word: 17.14, gift: 17.82 } as const; // P2G 「게시글 주소에」 · 「올려 뒀어요」

export const SFX: { file: string; at: number; v: number }[] = [
  { file: 'swish', at: T.wipe - 0.04, v: 0.36 },
  { file: 'tick', at: T.web + 0.05, v: 0.26 },
  { file: 'tok', at: T.click, v: 0.34 },
  { file: 'tick', at: T.done, v: 0.28 },
  { file: 'swish', at: T.clear - 0.05, v: 0.3 },
  { file: 'swish', at: T.card - 0.04, v: 0.3 },
  { file: 'thud', at: T.but, v: 0.32 },
  { file: 'tick', at: T.black, v: 0.28 },
  { file: 'swish', at: T.reprise, v: 0.32 },
];

/** 배경음 — 보유곡 밝은_052(지난 두 편 시티팝_147 · 따뜻_118과 다른 곡, 0~22초는 빈 마디 없음) */
export const BGM = { file: 'bgm.wav', vol: 0.3, fadeOut: 0.6 };
