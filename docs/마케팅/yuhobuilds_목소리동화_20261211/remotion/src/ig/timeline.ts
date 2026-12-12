// 칸 시각(초) — 기획.md 「짜임」과 같은 값. 말은 범수(음성/계획.json), 길이는 굽고 잰 값.
export const T = {
  hook: 0,
  tool: 3.6,
  use: 6.75,
  result: 9.6,
  listen: 11.7,
  fan: 14.4,
  compare: 18.4,
  again: 21.3,
  cta: 24.95,
};
export const CTA_END = { dm: 28.35, post: 28.1 } as const;
export const VO = [
  { id: 'V1', at: 3.65 },
  { id: 'V2', at: 6.8 },
  { id: 'V3', at: 9.65 },
  { id: 'V4', at: 17.9 },
  { id: 'V5', at: 21.35 },
  { id: 'P2', at: 25.0 },
];
// 아빠 목소리(웹 데모가 실제로 낸 소리) 조각: 파일 · 영상 위 시각 · 파일 안 시작 · 끝(받아쓰기 낱말 시각)
export const DAD = [
  { src: 'aud/ref10.wav', at: 0.1, from: 0.0, to: 1.55, vol: 1.0 }, // 「여보세요, 우리 딸? 아빠야.」 넣은 녹음
  { src: 'aud/story.wav', at: 1.65, from: 0.0, to: 1.95, vol: 1.0 }, // 「옛날 옛날, 구름 마을에」
  { src: 'aud/story.wav', at: 11.75, from: 41.15, to: 43.8, vol: 1.0 }, // 「그리고 몽글이도 포근하게 잠이 들었답니다.」
  { src: 'aud/story_fan.wav', at: 14.45, from: 32.4, to: 35.85, vol: 1.0 }, // 선풍기 방 녹음으로 만든 동화 「괜찮아, 내가 집까지 데려다줄게.」
  { src: 'aud/story.wav', at: 23.65, from: 47.8, to: 49.25, vol: 1.0 }, // 끝 「잘 자, 사랑해.」 — 잠든 몽글 위로
];
export const BGM = { file: 'bgm.wav', vol: 0.22, fadeOut: 0.6 };
// 실제 웹 데모 녹화(rec/web.mp4 · 540×960 2배): 글 넣기 1.6초 · 녹음 넣음 4.35초 · 녹음 글 6.25초 · 생성 누름 7.4초 · 끝(Done) 14.63초
export const WEB = { type: 1.6, upload: 4.35, gen: 7.4, done: 14.63 };
