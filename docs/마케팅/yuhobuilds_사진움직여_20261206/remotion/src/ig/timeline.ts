// 「고양이 사진을 움직였더니 다른 고양이 — 무료 웹 도구로 사진 한 장 움직이기(LTX-2.5)」 시간표(초). 말 낱말 시각(음성/범수/*.json)에 맞춘 자리다.
// 화면은 2026-12-06 허깅페이스 공식 웹 데모(Lightricks/LTX-2.5)를 PC 크롬으로 돌린 실제 화면과, 도구가 낸 영상 그대로다(기획.md 「실험 기록」).
//   넣은 사진 = AI로 그린 사진 꼴 그림(판/in_dog · in_cat). 강아지 영상은 로그인 없이 받은 2초(녹화 a1), 짖는 소리도 도구가 낸 그대로다.
// 12-06 장면 심사 v2(「넘김 · 2 — 사진이 움직이는 영상은 많이 봤다」) 뒤 첫 칸을 강아지 짖기에서 고양이 반전(4초 판에서 눈가 얼룩이 사라짐)으로 바꿨고,
// v3(「넘김 · 2 — 얼굴이 바뀌는 순간을 첫 컷부터 반반으로 크게」) 뒤 첫 칸을 처음 사진 · 4초 뒤 영상 반반으로 열어 1.25초에 두 얼굴로 다가가게 했다.

export const LEN = 27.9;
export const LEN_POST = 28.1;

export const T = {
  // ① 결과 먼저 — 반반: 왼쪽 넣은 고양이 사진(「처음」) · 오른쪽 4초 판 c1이 고개를 돌렸다 돌아옴(「4초 뒤」), 1.25초에 두 얼굴로 다가가 눈가 얼룩이 사라진 것이 보인다.
  //   P1 0.3 「고양이 사진 한 장 움직였더니, 다른 고양이가 됐어요」 — 「다른」 1.87 · 「고양이가」 2.14
  zoom: 1.25,
  gone: 1.6,
  huh: 3.0,
  // ②-1 반응 — 액자 속 고양이에 갸웃하는 몽글이(Omni h1) 「다른 고양이?」
  tool: 3.9,
  // ② 한 문장 — V2 3.95 · 도구의 실제 첫 화면
  free: 5.01, // 「무료」 3.95 + 1.06
  use: 6.0,
  // ③ 쓰는 법 — V3 6.1 「사진 올리고, 한 줄 적고, 누르면 끝」
  up: 6.4, // 「올리고」 6.1 + 0.30
  type: 6.85,
  tap: 7.54, // 「누르면」 6.1 + 1.44
  wait: 7.7,
  result: 8.65,
  bark: 9.7,
  // ④ 기능 — 강아지가 짖는다(도구 소리 그대로). V4 10.2 「강아지 사진은 짖는 소리까지 나와요」
  sound: 9.95, // 첫 짖음(b1 0.3초) 바로 뒤
  wow: 12.1,
  // ④-2 반응 — 휴대폰 속 강아지에 놀라는 몽글이(Omni w1)
  why: 13.1,
  // ⑤ 까닭 — V5 13.15 「얼룩이 사라진 건, 길이를 4초로 늘려서였어요」 · 설정 칸 Duration 4(녹화 a2)
  len: 14.2, // 「길이를」 13.15 + 1.05 — 처음 · 4초 뒤 얼굴에서 설정 칸으로 넘어간다
  four: 14.52, // 「4초로」 13.15 + 1.37
  fix: 15.7,
  // ⑥ 고치는 법 — V6 15.8 「기본 2초로 두니, 무늬가 그대로였어요」 · 설정 칸 Duration 2(녹화 a1) → 얼굴 나란히
  cmp2: 16.7,
  same: 16.86, // 「무늬가」 15.8 + 1.06
  again: 19.1,
  // ⑦ 전후를 다시 크게(말 없음) — 같은 고양이 사진 · 같은 자리에서 선이 지나가며 살아나 하품(2초 판 k3 · 무늬 그대로)
  wipe: 19.7,
  cta: 21.3,
  // ⑧ 자료 안내 — P2 21.45
  word: 24.34, // 「댓글에」 21.45 + 2.89
  pdf: 22.95, // 「PDF」 21.45 + 1.5 (이해 시험 r1 「무엇을 보내는지 모름」 — 말과 글에 PDF) · 끝 말은 12-08 편과 다르게(검사 ⑯)
} as const;

export const TG = { word: 22.89, pdf: 23.65 } as const; // 「게시글」 21.45 + 1.44 · 「PDF로」 + 2.2

export const VO: { id: string; at: number }[] = [
  { id: 'P1', at: 0.30 },
  { id: 'V2', at: 3.95 },
  { id: 'V3', at: 6.10 },
  { id: 'V4', at: 10.20 },
  { id: 'V5', at: 13.15 },
  { id: 'V6', at: 15.80 },
  { id: 'P2', at: 21.45 },
];

/** 실제 화면 조각(remotion/public/rec) — 녹화 b1(540×960 화면을 배율 2로 찍은 장)을 실제 시간대로 이어 자른 것(시안/녹화/장잇기.py). */
export const REC = {
  open: { src: 'rec/ui_open.mp4', w: 1080, h: 1300 }, // b1 장 0~20 · y 0부터 — 도구 이름과 첫 화면
  up: { src: 'rec/ui_up.mp4', w: 1080, h: 1560, show: 3.05 }, // b1 장 21~44 · y 360부터 — 3.05초에 올린 사진이 칸에 뜬다
  type: { src: 'rec/ui_type.mp4', w: 1080, h: 680, box: { x: 99, y: 114, w: 882, h: 210 } }, // b1 장 45~100 · y 740부터 — 한 줄을 친다(4.5초쯤 다 침)
  run: { src: 'rec/ui_run.mp4', w: 1080, h: 1180, btn: { x: 63, y: 564, w: 954, h: 90 } }, // b1 장 98~129 · y 740부터 — 0.22초에 누르고 9.7초 처리
  /** 설정 칸 Duration 줄(900×210) — a2 장 72(4초로 바꿈 · 로그인 없이 막힌 판) · a1 장 115(기본 2). 숫자 칸 자리. */
  dur4: { src: 'img/dur4.png', w: 900, h: 210, num: { x: 625, y: 40, w: 180, h: 54 }, cx: 0, cw: 900 }, // 항목 이름 「Duration (seconds)」까지 1:1(미학 맹검 K48 — 숫자 칸만 2.8배로 키워 흐림 · 이름 잘림)
  dur2: { src: 'img/dur2.png', w: 900, h: 210, num: { x: 625, y: 40, w: 180, h: 54 }, cx: 0, cw: 900 }, // 항목 이름 「Duration (seconds)」까지 1:1(미학 맹검 K48 — 숫자 칸만 2.8배로 키워 흐림 · 이름 잘림)
} as const;

/** 도구가 낸 영상(832×1472) · 넣은 사진을 같은 크기로 맞춘 것. 얼굴 자리는 832×1472 기준 정사각(px). */
export const V = { w: 832, h: 1472 } as const;
export const FACE = {
  first: { src: 'img/cat_still.png', x: 200, y: 330, s: 420 },
  four: { src: 'img/cat_4s_end.png', x: 180, y: 200, s: 520 },
  two: { src: 'img/cat_2s_end.png', x: 180, y: 260, s: 470 },
} as const;

export const SFX: { file: string; at: number; v: number }[] = [
  { file: 'swish', at: 1.25, v: 0.34 },
  { file: 'thud', at: 1.6, v: 0.5 },
  { file: 'swish', at: 3.0, v: 0.28 },
  { file: 'swish', at: 3.9, v: 0.3 },
  { file: 'tok', at: 5.01, v: 0.34 },
  { file: 'swish', at: 6.0, v: 0.3 },
  { file: 'tok', at: 6.4, v: 0.34 },
  { file: 'swish', at: 6.85, v: 0.26 },
  { file: 'tok', at: 7.54, v: 0.44 },
  { file: 'tick', at: 7.95, v: 0.2 },
  { file: 'tick', at: 8.15, v: 0.2 },
  { file: 'tick', at: 8.35, v: 0.2 },
  { file: 'tok', at: 8.65, v: 0.4 },
  { file: 'swish', at: 9.7, v: 0.3 },
  { file: 'thud', at: 12.1, v: 0.44 },
  { file: 'swish', at: 13.1, v: 0.3 },
  { file: 'tok', at: 14.52, v: 0.42 },
  { file: 'swish', at: 15.7, v: 0.3 },
  { file: 'swish', at: 16.7, v: 0.28 },
  { file: 'tok', at: 16.86, v: 0.4 },
  { file: 'swish', at: 19.1, v: 0.32 },
  { file: 'swish', at: 19.7, v: 0.34 },
  { file: 'swish', at: 21.3, v: 0.3 },
];

/** 끝 효과음 — 판마다 말 박자가 달라 따로 둔다. */
export const SFX_END: Record<'dm' | 'post', { file: string; at: number; v: number }[]> = {
  dm: [{ file: 'tok', at: 22.95, v: 0.38 }, { file: 'tok', at: 24.34, v: 0.42 }],
  post: [{ file: 'tok', at: 23.0, v: 0.38 }, { file: 'tok', at: 24.51, v: 0.42 }],
};

export const BGM = { file: 'bgm.wav', vol: 0.3, fadeOut: 0.6 };
