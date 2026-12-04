// 「사진 한 장이 돌려 보는 3D로 — TRELLIS.2」 시간표(초). 말 낱말 시각(음성/범수/*.json)에 맞춘 자리다.
// 화면은 2026-12-01 02:47~03:43 허깅페이스 웹 데모(microsoft/TRELLIS.2)를 여덟 번 돌린 실제 화면이다(기획.md 「실험 기록」).
//   첫 전후 · 끝 전후의 3D = r4(같은 비닐 사진 다섯 판 가운데 코랄로 나온 한 판)가 내려준 .glb를 도구와 같은 Gradio 3D 보기 부품에 띄워 2배 해상도로 돌려 찍은 것(시안/녹화/3D보기.py).
//   쓰는 법 · 기능 셋 = r8(같은 비닐 사진)의 2배 해상도 녹화(rec_step.cjs) · 반전의 다섯 판 = r3 · r4 · r5 · r6 · r8의 미리보기(같은 각도 · 같은 보기 방식).

/** 인스타 판(키워드 DM) 길이 · 게시글판 길이 — 끝 2.2초는 고정 엔딩. 원본 18.6초의 130% · 128%(나란히 70~140%). */
export const LEN = 24.25;
export const LEN_POST = 23.75;
export const LEN_CLIP = 25.05;

export const T = {
  // ① 결과 먼저 — P1 0.20 「사진 한 장 올렸더니, 끌어서 돌려 보는 3D가 됐어요」(사실 검수 12-01: PC에서 마우스로 끌었으니 「손가락으로」를 뺐다)
  wipe: 0.25, // 첫 박 — 가운데 선이 0.3초에 밀리며 넣은 사진이 3D로(장면 심사 v1 「바뀐 뒤에도 놀랄 일이 없다 · 0.3초 안에 손가락이 돌려야」)
  drag: 0.6, // 손가락이 3D를 끌어 돌리기 시작
  say3d: 1.65, // 말 「돌려」 0.2 + 1.45
  o1: 3.35,
  // ② 한 문장 — V2 3.40 「마이크로소프트가 무료로 푼 도구예요. 설치도 없어요」 · 몽글이(Omni o1)
  free: 4.12, // 말 「무료로」 3.4 + 0.73
  noinst: 5.3, // 말 「설치도」 3.4 + 1.91
  use: 6.05,
  // ③ 쓰는 법 — V3 6.15 「사진을 올리고 제너레이트만 누르면, 1, 2분 뒤에 나와요」(사실 검수: 일곱 판 23.7~145.9초)
  gen: 6.98, // 말 「제너레이트만」 6.15 + 0.84
  tap: 7.57, // 말 「누르면」 6.15 + 1.42
  wait: 7.95,
  min2: 8.12, // 말 「1,」 6.15 + 1.97
  pv: 8.78,
  // ④ 기능 셋 — V4 9.40 「돌려 보고, 모양만 보고, 3D 파일로 받아요」(이해 시험 r2 h · G 「보는 방식이 무엇이 달라지는지 모름」으로 고침)
  feat: 9.3,
  modes: 10.05, // 말 「모양만」 9.4 + 0.76 앞
  extract: 10.86, // 말 「3D」 9.4 + 1.53 앞
  glb: 11.3, // 말 「파일로」 9.4 + 1.86 — ③은 12.6까지 1.3초 서서 받는 곳 글을 읽힌다
  twist: 12.6,
  // ⑤ 반전 — V5 12.70 「같은 사진인데, 누를 때마다 색이 달라졌어요」(이해 시험 r1 h · G 「지난 편과 같은 머리 글(근데 ~)」로 「근데」를 뺐다)
  tiles: 13.0, // 말 「사진인데」 12.7 + 0.34 뒤 — 넣은 그림 다음에 다섯 판이 박마다 하나씩
  diff: 14.5, // 말 「색이」 12.7 + 1.81
  react: 15.05, // 몽글이 놀람(Omni m1b)
  again: 16.25,
  // ⑥ 전후를 다시 크게(말 없음 — 3D가 돌고 큰 글이 선다)
  cta: 18.65,
  // ⑦ 자료 안내 — P2 18.75 「잘 되는 사진 찍는 법까지, 댓글에 3D 남기시면 보내 드려요」
  word: 20.25, // 말 「댓글에」 18.75 + 1.5
} as const;

/** 키워드 DM이 없는 판의 끝 — 말 P2G 「잘 되는 사진 찍는 법까지, 게시글에 적어 뒀어요」. */
export const P2G_AT = 18.75;
export const TG = { word: 20.31 } as const; // 18.75 + 1.56
/** SYNK SHIFT 네이버 클립 판 — 말 P2CLIP(3.674초) 「잘 되는 사진 찍는 법이랑 무료 주소는, 아래 블로그 버튼에 정리해 두었어요.」 */
export const TCLIP = { word: 20.83 } as const; // 18.75 + 2.078(「아래」)

export const VO: { id: string; at: number }[] = [
  { id: 'P1', at: 0.2 },
  { id: 'V2', at: 3.4 },
  { id: 'V3', at: 6.15 },
  { id: 'V4', at: 9.4 },
  { id: 'V5', at: 12.7 },
  { id: 'P2', at: 18.75 },
];

/** 잰 값 — r8(쓰는 법 화면) 생성 118.9초 · 3D 파일 41초. r4(코랄 판) 생성 23.7초. 같은 비닐 사진 다섯 판 가운데 제 색은 한 판. */
export const NUM = { genSec: 118.9, tries: 5, good: 1 };

/** 실제 화면(remotion/public/rec · img) — 원본 px 크기. rec_step.cjs가 540×960 화면을 배율 2로 찍은 장을 잘랐다. */
export const REC = {
  upload: { src: 'rec/ui_upload.mp4', w: 1000, h: 800, frames: 35 }, // r8 장 20~228(6장마다 1장)
  generate: { src: 'rec/ui_generate.jpg', w: 1080, h: 540, button: { x: 64, y: 220, w: 952, h: 80 } }, // r8 장 262 · y 700부터
  wait: { src: 'rec/ui_wait.jpg', w: 1080, h: 540 },
  preview: { src: 'rec/ui_preview.jpg', w: 952, h: 1450 }, // r8 장 415 · (64, 470)부터
  slider: { src: 'rec/ui_slider.mp4', w: 952, h: 1450, frames: 41, bar: { x: 6, y: 1384, w: 940, h: 44 } }, // 장 439~560(3장마다)
  extract: { src: 'rec/ui_extract.jpg', w: 1080, h: 620, button: { x: 64, y: 368, w: 952, h: 80 } }, // r8 장 639 · y 560부터
  glb: { src: 'rec/ui_glb.jpg', w: 952, h: 1600, button: { x: 0, y: 1478, w: 952, h: 80 } }, // r8 장 700 · (64, 0)부터
  spin: { src: 'rec/hero_spin.mp4', w: 948, h: 1384, frames: 324 }, // r4 .glb · 같은 부품 · 2배 — 앞 1.6초는 정면 정지(48장), 그 뒤 276장이 돈다
} as const;

/** 보는 방식 셋(r8 미리보기 그대로 · 같은 각도 s4) — 모양만(m1) · 바깥 빛(m3) · 실내 빛(m5). */
export const MODES = ['img/mode_forest.jpg', 'img/mode_clay.jpg'];
export const MODE_NAMES = ['색까지', '모양만']; // r1 s · G 「무지개는 왜 필요한지 모름」으로 무지개 보기를, r2 h · G 「보는 방식이 무엇이 달라지는지 모름」으로 빛 둘을 색 입힘 · 모양만 두 장으로 줄였다(같은 r8 판 · 같은 각도)

/** 같은 비닐 사진 다섯 판(r3 · r4 · r5 · r6 · r8) — 기본 각도 · 기본 보기. 제 색은 r4(둘째) 하나. */
export const TRIES = ['img/try_r3.jpg', 'img/try_r4.jpg', 'img/try_r5.jpg', 'img/try_r6.jpg', 'img/try_r8.jpg'];
export const TRY_GOOD = 1;

export const SFX: { file: string; at: number; v: number }[] = [
  { file: 'swish', at: 0.25, v: 0.34 },
  { file: 'swish', at: 0.62, v: 0.26 },
  { file: 'tok', at: 1.65, v: 0.38 },
  { file: 'swish', at: 3.35, v: 0.3 },
  { file: 'tok', at: 4.12, v: 0.36 },
  { file: 'tok', at: 5.3, v: 0.36 },
  { file: 'swish', at: 6.05, v: 0.32 },
  { file: 'swish', at: 6.98, v: 0.3 },
  { file: 'tok', at: 7.57, v: 0.44 },
  { file: 'tick', at: 8.0, v: 0.2 },
  { file: 'tick', at: 8.2, v: 0.2 },
  { file: 'tick', at: 8.4, v: 0.2 },
  { file: 'tok', at: 8.78, v: 0.4 },
  { file: 'swish', at: 10.05, v: 0.3 },
  { file: 'swish', at: 10.86, v: 0.3 },
  { file: 'tok', at: 11.01, v: 0.42 },
  { file: 'tok', at: 11.3, v: 0.4 },
  { file: 'swish', at: 12.6, v: 0.32 },
  { file: 'tick', at: 13.0, v: 0.24 },
  { file: 'tick', at: 13.25, v: 0.24 },
  { file: 'tick', at: 13.5, v: 0.24 },
  { file: 'tick', at: 13.75, v: 0.24 },
  { file: 'tick', at: 14.0, v: 0.24 },
  { file: 'thud', at: 14.5, v: 0.42 },
  { file: 'swish', at: 15.05, v: 0.3 },
  { file: 'swish', at: 16.25, v: 0.36 },
  { file: 'thud', at: 16.85, v: 0.44 },
  { file: 'swish', at: 18.65, v: 0.34 },
];

/** 끝 효과음 — 판마다 말 박자가 달라 따로 둔다. */
export const SFX_END: Record<'dm' | 'post' | 'clip', { file: string; at: number; v: number }[]> = {
  dm: [{ file: 'tok', at: 20.25, v: 0.42 }],
  post: [{ file: 'tok', at: 20.31, v: 0.42 }],
  clip: [{ file: 'tok', at: 20.83, v: 0.42 }],
};

export const BGM = { file: 'bgm.wav', vol: 0.34, fadeOut: 0.6 };
