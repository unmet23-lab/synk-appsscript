// 「나눔할 신발 사진, 배경만 지우기 — BRIA RMBG 3.0」 시간표(초). 말 낱말 시각(음성/범수/*.json)에 맞춘 자리다.
// 화면은 2026-12-02 허깅페이스 웹 데모(briaai/BRIA-RMBG-3.0)를 PC 크롬으로 돌린 실제 화면이다(기획.md 「실험 기록」 · 녹화 s1 로그인 없이 13.9초 · s2).
//   넣은 사진 = AI로 그린 사진 꼴 그림. 지운 그림(*_cut.png)은 도구가 내려 준 파일 그대로이고, 투명한 자리에 노란 바탕만 깔았다.

export const LEN = 28.2;
export const LEN_POST = 27.05;
/** SYNK SHIFT 네이버 클립 판 길이 — 말 P2CLIP(4.1초)이 22.35에 나와 26.45에 끝나고 0.45초 뒤 SYNK SHIFT 엔딩 2.2초. */
export const LEN_CLIP = 29.1;

export const T = {
  // ① 결과 먼저 — P1 0.1 「나눔할 신발 사진, 배경만 지웠다가 양말까지 나눔할 뻔했어요」
  wipe: 0.08, // 선이 0.5초에 지나가며 배경만 사라진다 — 0.6초에 망한 결과가 선다
  o1: 2.1, // 「양말까지」 0.1 + 2.12 — 양말 쓴 몽글이로 넘어간다
  tool: 3.5,
  // ② 한 문장 — V2 3.55 · 도구의 실제 첫 화면
  free: 4.37, // 「무료」 3.25 + 0.82
  nolog: 5.34, // 「로그인도」 3.25 + 1.79
  use: 6.40,
  // ③ 쓰는 법 — V3 6.15
  run: 7.08, // 「단추를」 6.15 + 0.64
  tap: 7.60, // 「누르니」
  wait: 7.92,
  secs: 8.10, // 「십사 초」 6.15 + 1.65
  feat: 9.45,
  // ④ 기능 — V4 9.2 털 인형 · V4B 11.15 유리병
  fur: 10.20, // 「털끝까지」 9.2 + 0.7
  glass: 11.35,
  kitchen: 12.14, // 「부엌이」 11.15 + 0.69
  crop: 13.30,
  // ⑤ 고치는 법 — V5 13.05 「그래서 올리기 전에, 신발만 보이게 잘라 봤어요」
  frame: 14.35, // 「신발만」
  cut: 15.00, // 「잘라」
  ok: 15.80,
  // ⑥ 결과 — V6 15.55 「빨래 다섯 개가, 싹 빠졌어요」
  gone: 16.75, // 「싹」
  m1: 17.65,
  card: 18.60,
  // ⑦ 이걸로 만든 것 — V7 18.35 「이대로 나눔 글에 올리면 끝」
  end7: 19.64, // 「끝」
  again: 20.25,
  // ⑧ 전후를 다시 크게(말 없음)
  cta: 22.30,
  // ⑨ 자료 안내 — P2 22.1
  word: 23.95, // 「댓글에」 22.1 + 1.55
} as const;

export const P2G_AT = 22.4;
export const TG = { word: 23.58 } as const; // 「게시글에」 22.1 + 1.18
/** SYNK SHIFT 네이버 클립 판의 끝 — 말 P2CLIP 「무료 배경 지우기 주소랑 잘 되는 사진 기준은, 아래 블로그 버튼에 정리해 두었어요.」(회차06_배경지우기/음성/P2CLIP.json). */
export const P2CLIP_AT = 22.35;
export const TCLIP = { word: 24.9 } as const; // 「아래」 22.35 + 2.557

export const VO: { id: string; at: number }[] = [
  { id: 'P1', at: 0.1 },
  { id: 'V2', at: 3.55 },
  { id: 'V3', at: 6.45 },
  { id: 'V4', at: 9.50 },
  { id: 'V4B', at: 11.45 },
  { id: 'V5', at: 13.35 },
  { id: 'V6', at: 15.85 },
  { id: 'V7', at: 18.65 },
  { id: 'P2', at: 22.40 },
];

/** 실제 화면 조각(remotion/public/rec) — 녹화 s1 · s2(540×960 화면을 배율 2로 찍은 장)를 실제 시간대로 이어 자른 것(시안/녹화/장잇기.py). */
export const REC = {
  open: { src: 'rec/ui_open.mp4', w: 1080, h: 1500, dur: 0 }, // a4 장 0~33 · y 0부터 — 도구의 첫 화면
  upload: { src: 'rec/ui_upB.mp4', w: 1080, h: 1240, dur: 0, box: { x: 64, y: 119, w: 952, h: 720 } }, // a4 · y 660부터
  run: { src: 'rec/ui_run.mp4', w: 1080, h: 620, dur: 0, btn: { x: 64, y: 285, w: 952, h: 108 } }, // a4 · y 620부터
  result: { src: 'rec/ui_result.mp4', w: 1080, h: 1060, dur: 0 }, // a4 장 138~210 · y 430부터 — 결과가 뜨고 막대를 끈다
  ok: { src: 'rec/ui_ok.mp4', w: 1080, h: 1000, dur: 0 }, // a3 장 122~196 · y 460부터 — 신발만 자른 사진의 결과와 막대
} as const;

/** 방 사진(941×1672)의 자리(px). crop은 신발만 자른 자리(480×480 정사각). 털 인형 · 유리병 사진은 1086×1448. */
export const PH = { w: 941, h: 1672, crop: { x: 222, y: 890, s: 480 } };
export const PX = { w: 1086, h: 1448 };

export const SFX: { file: string; at: number; v: number }[] = [
  { file: 'swish', at: 0.08, v: 0.42 },
  { file: 'tok', at: 0.6, v: 0.4 },
  { file: 'tok', at: 1.22, v: 0.4 },
  { file: 'swish', at: 2.1, v: 0.44 },
  { file: 'thud', at: 2.14, v: 0.5 },
  { file: 'swish', at: 3.5, v: 0.3 },
  { file: 'tok', at: 4.37, v: 0.34 },
  { file: 'tok', at: 5.34, v: 0.34 },
  { file: 'swish', at: 6.40, v: 0.32 },
  { file: 'swish', at: 7.08, v: 0.28 },
  { file: 'tok', at: 7.60, v: 0.46 },
  { file: 'tick', at: 8.05, v: 0.2 },
  { file: 'tick', at: 8.25, v: 0.2 },
  { file: 'tok', at: 8.45, v: 0.4 },
  { file: 'swish', at: 9.45, v: 0.32 },
  { file: 'swish', at: 10.20, v: 0.28 },
  { file: 'swish', at: 11.35, v: 0.32 },
  { file: 'thud', at: 12.14, v: 0.42 },
  { file: 'swish', at: 13.30, v: 0.3 },
  { file: 'tok', at: 14.35, v: 0.36 },
  { file: 'swish', at: 15.00, v: 0.38 },
  { file: 'swish', at: 15.80, v: 0.3 },
  { file: 'thud', at: 16.75, v: 0.46 },
  { file: 'swish', at: 17.65, v: 0.28 },
  { file: 'tok', at: 18.60, v: 0.36 },
  { file: 'tok', at: 19.64, v: 0.42 },
  { file: 'swish', at: 20.25, v: 0.34 },
  { file: 'swish', at: 20.90, v: 0.34 },
  { file: 'thud', at: 21.40, v: 0.44 },
  { file: 'swish', at: 22.30, v: 0.32 },
];

/** 끝 효과음 — 판마다 말 박자가 달라 따로 둔다. */
export const SFX_END: Record<'dm' | 'post' | 'clip', { file: string; at: number; v: number }[]> = {
  dm: [{ file: 'tok', at: 23.95, v: 0.42 }],
  post: [{ file: 'tok', at: 23.58, v: 0.42 }],
  clip: [{ file: 'tok', at: 24.9, v: 0.42 }],
};

export const BGM = { file: 'bgm.wav', vol: 0.38, fadeOut: 0.6 };
