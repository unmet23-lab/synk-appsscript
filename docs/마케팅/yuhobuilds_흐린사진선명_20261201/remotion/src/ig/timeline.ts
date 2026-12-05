// 「작고 흐린 사진이 4배 선명하게 — Kandinsky ImageSR 2.0」 시간표(초). 말 낱말 시각(음성/범수/*.json)에 맞춘 자리다.
// 화면은 2026-12-01 허깅페이스 웹 데모(kandinskylab/Kandinsky-ImageSR-2.0-Demo)를 PC 크롬으로 돌린 실제 화면이다(기획.md 「실험 기록」 · 녹화 r2).
//   넣은 사진 = AI로 그린 분식집 사진(1086×1448)을 가로 135픽셀로 줄이고 JPEG 품질 35로 압축한 것.
//   전(blur.jpg) = 도구 화면의 「BICUBIC」과 같은 그림(도구가 내준 baseline), 후(sharp.png) = 도구가 낸 결과(×4 · 창의성 4 · 540×724) 그대로.
//   원래(orig.png) = 줄이기 전 사진을 같은 크기(540×724)로 — 메뉴판 값을 견주는 데만 쓴다.

/** 인스타 판(키워드 DM) 길이 · 게시글판 길이 — 끝 2.2초는 고정 엔딩. 원본 25.5초의 112% · 110%(나란히 70~140%).
 *  이해 시험 r2(10~13초 넘김 h · G, 「창의성」 s · h · G)로 기능 셋을 3.4초에서 5.45초로 늘렸다. */
export const LEN = 28.55;
export const LEN_POST = 28.0;
/** SYNK SHIFT 네이버 클립 판 길이 — 말 P2CLIP(3.517초)이 26.52에 끝나고 0.58초 뒤 SYNK SHIFT 엔딩 2.2초. */
export const LEN_CLIP = 29.3;

export const T = {
  // ① 결과 먼저 — P1 0.15 「흐린 사진을 AI로 네 배 키웠더니, 김밥 값이 올랐어요」
  // 장면 심사 v1(넘김 · 볼 이유 2 · 답 4 「김밥 3,500이 3,900으로 바뀌는 순간을 화면 가득 크게 키워 첫 컷에」)로 반전을 첫 칸에 당겼다.
  wipe: 0.2, // 첫 박 — 선이 0.4초에 밀리며 흐린 사진이 같은 자리 · 같은 크기에서 선명해진다
  zoom: 0.8, // 김밥 줄로 다가간다(0.5초)
  strips: 1.35, // 원래 사진의 같은 줄이 위에 선다
  kimbap: 1.86, // 말 「김밥」 0.15 + 1.72 — 3,900에 버터 테
  o1: 3.3,
  // ② 한 문장 — V2 3.38 「칸딘스키라는 무료 도구예요. 설치도 로그인도 없어요」 · 몽글이(Omni o1)
  free: 4.09, // 말 「무료」 3.38 + 0.71
  noinst: 4.95, // 말 「설치도」 3.38 + 1.57
  use: 6.08,
  // ③ 쓰는 법 — V3 6.18 「사진을 올리고 단추 하나만 누르면, 몇 초 만에 나와요」(r2 「업스케일」 s · h)
  up: 6.18,
  run: 7.14, // 말 「단추」 6.18 + 0.96
  tap: 7.76, // 말 「누르면」 6.18 + 1.58
  wait: 8.06,
  secs: 8.18, // 말 「몇 초」 6.18 + 2.0
  feat: 9.55,
  // ④ 기능 셋 — V4 9.65 「크기는 네 배로 고르고, 막대를 끌면 전후가 보여요」 · V4B 12.95 「창의성은 AI가 새로 그려 넣는 정도예요」
  drag: 11.0, // 말 「막대를」 9.65 + 1.4 앞
  crea: 12.85, // V4B 12.95 앞
  twist: 15.0,
  // ⑤ 까닭 — V5 15.10 「사진은 선명해졌는데, 흐린 글자는 AI가 지어냈어요」 · 메뉴판 전체를 원래 사진과 나란히
  blurtext: 16.38, // 말 「흐린」 15.1 + 1.28
  react: 18.08,
  // ⑥ 할 일 — V6 18.15 「값이나 이름은 원래 사진과 꼭 견줘 보세요」 · 몽글이(Omni m1)
  orig: 18.84, // 말 「원래」 18.15 + 0.69
  again: 20.65,
  // ⑦ 전후를 다시 크게 — 막대가 오가며 흐린 쪽 · 선명한 쪽을 같은 자리에서 견준다(말 없음)
  cta: 22.9,
  // ⑧ 자료 안내 — P2 23.00 「글자 있는 사진 맡기는 법까지, 댓글에 선명 남기시면 보내 드려요」
  word: 24.68, // 말 「댓글에」 23.0 + 1.7
} as const;

/** 키워드 DM이 없는 판의 끝 — 말 P2G 「글자 있는 사진 맡기는 법까지, 게시글에 적어 뒀어요」. */
export const P2G_AT = 23.0;
export const TG = { word: 24.7 } as const; // 23.0 + 1.72
/** SYNK SHIFT 네이버 클립 판의 끝 — 말 P2CLIP 「무료 도구 주소랑 숫자가 틀리는 함정은, 아래 블로그 버튼에 정리해 두었어요.」(회차05_흐린사진선명/음성/P2CLIP.json). */
export const TCLIP = { word: 24.86 } as const; // 23.0 + 1.86(「아래」)

export const VO: { id: string; at: number }[] = [
  { id: 'P1', at: 0.15 },
  { id: 'V2', at: 3.38 },
  { id: 'V3', at: 6.18 },
  { id: 'V4', at: 9.65 },
  { id: 'V4B', at: 12.95 },
  { id: 'V5', at: 15.1 },
  { id: 'V6', at: 18.15 },
  { id: 'P2', at: 23.0 },
];

/** 실제 화면 조각(remotion/public/rec) — 녹화 r2(540×960 화면을 배율 2로 찍은 장)를 실제 시간대로 이어 자른 것(시안/녹화/장잇기.py). */
export const REC = {
  upload: { src: 'rec/ui_upload.mp4', w: 1080, h: 1400, dur: 3.2, upload: { x: 24, y: 1266, w: 252, h: 64 } }, // 장 0~56 · 「Upload」(CSS 12,633 · 126×32)
  scale: { src: 'rec/ui_scale.mp4', w: 1080, h: 200, dur: 3.4, btn: [{ x: 24, y: 92 }, { x: 372, y: 92 }, { x: 720, y: 92 }], bw: 336, bh: 60 }, // 장 50~105 · y 1440부터 · ×1(5.87) ×2(6.64) ×4(7.39)
  run: { src: 'rec/ui_run.mp4', w: 1080, h: 320, dur: 2.93, btn: { x: 24, y: 182, w: 1032, h: 84 } }, // 장 100~118 · y 1580부터 · 단추(CSS 12,881 · 516×42)
  wait: { src: 'rec/ui_wait.mp4', w: 1080, h: 680, dur: 5.2 }, // 장 112~148 · y 280부터 — 누르고 3.9초 뒤 결과
  drag: { src: 'rec/ui_drag.mp4', w: 420, h: 530, dur: 3.2 }, // 장 148~205 — 막대 끌기, 사진 부분만((330, 300)부터 420×530 · 이해 시험 r1 s · h · G 「8~12초 도구 화면 글이 작다」)
  crea: { src: 'rec/ui_creativity.mp4', w: 1080, h: 320, dur: 2.63, bar: { x: 24, y: 92, w: 1032, h: 44 } }, // 장 205~240 · y 1580부터 — 창의성 4 → 8
} as const;

/** 사진(540×724)의 자리 — 메뉴판 · 김밥 줄(px, 540 기준). */
export const PHOTO = { w: 540, h: 724, board: { x: 112, y: 12, w: 288, h: 282 }, kimbap: { x: 120, y: 92, w: 275, h: 60 } };

export const SFX: { file: string; at: number; v: number }[] = [
  { file: 'swish', at: 0.2, v: 0.34 },
  { file: 'swish', at: 0.8, v: 0.3 },
  { file: 'tok', at: 1.35, v: 0.36 },
  { file: 'thud', at: 1.86, v: 0.46 },
  { file: 'swish', at: 3.3, v: 0.3 },
  { file: 'tok', at: 4.09, v: 0.36 },
  { file: 'tok', at: 4.95, v: 0.34 },
  { file: 'swish', at: 6.08, v: 0.32 },
  { file: 'swish', at: 7.14, v: 0.3 },
  { file: 'tok', at: 7.76, v: 0.44 },
  { file: 'tick', at: 8.15, v: 0.2 },
  { file: 'tick', at: 8.35, v: 0.2 },
  { file: 'tick', at: 8.55, v: 0.2 },
  { file: 'tok', at: 8.8, v: 0.4 },
  { file: 'swish', at: 9.55, v: 0.3 },
  { file: 'swish', at: 11.0, v: 0.3 },
  { file: 'swish', at: 12.85, v: 0.3 },
  { file: 'swish', at: 15.0, v: 0.32 },
  { file: 'tok', at: 15.4, v: 0.36 },
  { file: 'thud', at: 16.38, v: 0.42 },
  { file: 'swish', at: 18.08, v: 0.3 },
  { file: 'tok', at: 18.84, v: 0.38 },
  { file: 'swish', at: 20.65, v: 0.36 },
  { file: 'tick', at: 21.4, v: 0.22 },
  { file: 'thud', at: 22.05, v: 0.42 },
  { file: 'swish', at: 22.9, v: 0.34 },
];

/** 끝 효과음 — 판마다 말 박자가 달라 따로 둔다. */
export const SFX_END: Record<'dm' | 'post' | 'clip', { file: string; at: number; v: number }[]> = {
  dm: [{ file: 'tok', at: 24.68, v: 0.42 }],
  post: [{ file: 'tok', at: 24.7, v: 0.42 }],
  clip: [{ file: 'tok', at: 24.86, v: 0.42 }],
};

export const BGM = { file: 'bgm.wav', vol: 0.32, fadeOut: 0.6 };
