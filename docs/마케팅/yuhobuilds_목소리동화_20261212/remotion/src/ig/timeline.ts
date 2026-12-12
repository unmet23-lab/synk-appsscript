// 칸 시각(초) — 기획.md 「짜임」과 같은 값. 말은 범수(음성/계획.json), 길이는 굽고 잰 값.
export const T = {
  hook: 0,
  tool: 3.0,
  useA: 5.3,
  useB: 6.6,
  useC: 7.9,
  result: 8.9,
  bed: 11.2,
  quiet: 13.6,
  limit: 16.3,
  wake: 19.1,
  again: 20.6,
  cta: 22.9,
};
export const CTA_END = { dm: 26.5, post: 27.1 } as const;
export const VO = [
  { id: 'P1', at: 0.25 },
  { id: 'V2', at: 3.08 },
  { id: 'V3', at: 5.38 },
  { id: 'V4', at: 11.25 },
  { id: 'V5', at: 16.35 },
  { id: 'V6', at: 20.65 },
  { id: 'P2', at: 23.0 },
];
// OmniVoice가 실제로 낸 소리(편 폴더 판/결과_*.wav에서 자름): 2분 40초 결과 첫머리 · 조용한 방 판 「잘 자, 별들아. 그리고 잘 자, 우리 아가.」 · TV 켜고 판 「잘 자, 별들아.」
export const REAL = [
  { file: 'snd/story_open.wav', at: 9.05, vol: 1.0 },
  { file: 'snd/clean.wav', at: 13.7, vol: 1.0 },
  { file: 'snd/tv1.wav', at: 19.15, vol: 1.0 },
];
export const BGM = { file: 'bgm.wav', vol: 0.24, fadeOut: 0.6 };
// 실제 웹 데모 녹화(rec/demo.mp4 · 창 1080×1920 · 페이지 2배 · 크롬 화면 송출 프레임을 시각대로 이음, 시안/녹화/rec_omni.cjs).
// 글 붙임 5.32초 · 목소리 올림 7.73초(파형은 10.2초쯤 그려짐) · Generate 누름 13.26초 · Done 28.88초 · 결과 칸 스크롤 30.9초.
export const REC = { top: 2.4, text: 4.95, voice: 9.0, press: 12.7, done: 31.4 };
