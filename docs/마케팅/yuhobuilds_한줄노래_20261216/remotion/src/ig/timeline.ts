// 「출근하기 싫다고 썼더니 트로트가 됐다」 시간표(초). 노래는 ACE Music V1 Flash 공식 웹 데모가 실제로 낸 곡이다.
// song/trot_* = 「신나는 트로트, 남자 가수, 전주 없이 바로 노래」(씨앗 3), song/bal_* = 「슬픈 발라드, 여자 가수, …」(씨앗 3). 노랫말은 같다.
// 해설이 나오는 동안에는 같은 곡의 목소리 줄만 내리고 반주를 잇는다(반주 · 목소리는 Demucs로 나눔).
export const LEN = 29.5;
export const END = 27.3; // 고정 엔딩(2.2초)
export const VO = [
  { id: 'V1', at: 4.3 },
  { id: 'V2', at: 8.6 },
  { id: 'V3', at: 14.5 },
  { id: 'V4', at: 20.4 },
  { id: 'P2', at: 23.95 },
];
export const T = {
  wipe: 0.65, wiped: 1.05, sing: 0.8, web: 4.2, six: 5.84, line: 7.66, make: 8.6, done: 9.75, one: 9.65,
  sing2: 11.0, same: 14.4, only: 15.7, bal: 16.95, bal2: 18.4, but: 20.3, five: 22.04, cta: 23.8, word: 25.0, gift: 26.0,
} as const;
export const TG = { word: 25.7, gift: 26.04 } as const;
/** 노래 토막: at 영상 초, from 곡 속 초, to 영상 끝 초, sung 목소리가 들리는 끝 초 */
export const SONG = [
  { k: 'trot', at: 0.8, from: 0, to: 10.95, sung: 4.2 },
  { k: 'trot', at: 10.95, from: 3.9, to: 16.9, sung: 14.45 },
  { k: 'bal', at: 16.9, from: 14.6, to: 23.8, sung: 20.3 },
  { k: 'trot', at: 23.8, from: 12.6, to: 29.5, sung: 0 },
] as const;
export const LYRIC = [
  { at: 0.95, to: 2.75, text: '출근하기 싫어 싫어' },
  { at: 2.75, to: 4.2, text: '이불이 날 잡네' },
  { at: 11.0, to: 12.4, text: '오 분만 더' },
  { at: 12.4, to: 14.4, text: '오 분만 더어어' },
];
/** 「전주 없이」라고 적은 일곱 곡에서 노래가 시작된 때(초) — 화면 막대 */
export const ONSET = [0, 2.2, 8.6, 9.3, 14.7, 16.1, 26.3];
export const SFX = [
  { file: 'swish', at: 0.6, v: 0.4 },
  { file: 'tick', at: 4.22, v: 0.24 },
  { file: 'tok', at: 8.9, v: 0.3 },
  { file: 'thud', at: 20.32, v: 0.3 },
  { file: 'swish', at: 23.76, v: 0.3 },
];
