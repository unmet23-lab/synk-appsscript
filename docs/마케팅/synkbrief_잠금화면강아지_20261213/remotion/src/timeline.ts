// synkbrief B99 「잠금화면에서 강아지 귀가 잘린다 — 사진 한 장, 위를 넉넉히 이어 그려 꽉 차게」 시간표 — 장면 · 말 · 소리 한 곳(초).
// 뼈대(오마주 원본 유튜브 쇼츠 kKiF5Nca8Gc 「전후 한 가지 팁」, 갈래 같은분야): 0초부터 고칠 화면 → 고치는 손길 → 7.8초 고친 결과가 크게
//   → 8.9~12.6초 다른 화면에서 한 번 더 → 12.6초 고친 결과 다시 → 15.6초 「됐죠?」 끝. 우리 편은 「잠금화면(귀 잘림 · 시계가 눈) → 결과로 물러남(훅)
//   → 보낸 사진과 한 줄 → 8.8초 사진이 위로 이어져 귀 끝 · 빈 벽이 생김 → 세 번 해도 같은 강아지 → 다시 잠금화면, 시계가 빈 벽에 내려앉음(쿵)
//   → 끝에 훅을 한 번 더 → 자료 안내」(오마주.json 「다르게」).
// 결과 사진은 모두 2026-12-13 07:35~07:38 GPT 그림(ChatGPT의 그림 모델)에 실제로 보낸 세 번(W1~W3)이다(손으로 고친 곳 없음 — 자르기 · 크기만).
// 보낸 사진은 GPT 그림으로 구운 가상 강아지 사진(4:5로 잘라 귀 끝이 잘림). 잠금화면의 날짜 · 시계는 우리가 그린 흔한 모양이다(특정 휴대폰 화면 아님).
// 큰 글이 뜨는 초는 음성/범수/<줄>.json의 낱말 시각에 맞췄다. 마지막 2.2초는 고정 엔딩(lib/Ending.tsx), 그 앞이 자료 안내다.
export const FPS = 30;

export const VO: { id: string; t: number }[] = [
  { id: 'N1', t: 0.15 }, // 강아지 사진을 잠금화면에 했더니, 귀는 잘리고 시계가 눈을 가렸어요.(3.89)
  { id: 'N2', t: 4.2 }, // 챗GPT에 사진 한 장 올리고, 시계 자리가 생기게 위를 넉넉히 이어 그려 달랬더니,(4.44)
  { id: 'N3', t: 8.8 }, // 잘렸던 귀 끝이 생기고, 머리 위에 빈 벽이 생겼어요.(3.12)
  { id: 'N4', t: 12.1 }, // 세 번을 해 봐도, 같은 우리 강아지였고요.(2.04)
  { id: 'N5', t: 14.3 }, // 다시 잠금화면에 넣으니, 시계는 머리 위 빈 벽에.(2.98)
  { id: 'N6', t: 17.45 }, // 잠금화면 사진, 이 한 줄이면 꽉 차요.(r1 이해 시험 셋이 「아기 · 가족사진」 말에 강아지만 나온다고 짚어 해 본 것만 말한다)
  { id: 'N7', t: 20.08 }, // 복사할 문장은, 영상 아래 글에 그대로 있어요.(2.71 — 12-13 올리기 전 검사가 B95 끝 줄과 같다고 짚어 다시 삼) — 자료 안내(엔딩 바로 앞)
];

export const CTA_FROM = 20.0;
export const END_FROM = 22.9; // 고정 엔딩 2.2초(lib/Ending.tsx — 「AI 활용은, synkbrief에서」)
export const TOTAL = 25.1;

export const S = {
  a: 0, // 훅 — 잠금화면(귀 끝 잘림 · 시계가 눈) → 사진이 물러나며 위로 이어진 귀 · 빈 벽, 시계는 벽에 → 「시계가 눈을」에 다시 처음 화면
  aGrow: [1.0, 1.6] as [number, number],
  aBack: [2.75, 3.05] as [number, number],
  b: 4.1, // 보낸 사진 한 장과 한 줄
  b2: 6.55, // 잠금화면 비율 빈 칸 — 보낸 사진은 아래에, 「위를 넉넉히」에 빈 칸이 위로 열린다(한 구성 4초 안 · 12-13 검사)
  bLift: 4.2 + 2.7, // 「위를」 — 빈 칸 윗선이 위로 올라간다
  c: 8.7, // 받은 사진 — 보낸 사진 자리에서 위로 이어져 귀 끝 · 빈 벽이 드러난다
  cGrow: [9.15, 10.25] as [number, number],
  d: 12.0, // 새로 세 번 받은 사진(W1 · W2 · W3)
  dIn: [12.1, 12.58, 13.05] as number[],
  e: 14.2, // 다시 잠금화면 — 「시계는」에 시계가 빈 벽으로 내려앉는다
  eClock: 14.3 + 1.57,
  eThud: 14.3 + 2.56,
  f: 17.35, // 끝 — 가장 센 장면(잠금화면 전 → 후)을 휴대폰 두 대로 나란히(14.2부터 같은 휴대폰 한 대가 5.8초 이어지지 않게 · 12-13 검사)
  fGrow: [17.6, 18.4] as [number, number],
};

// 위 작은 줄 — 굵은 낱말 | 옅은 설명
export const TAGS: { from: number; to: number; b: string; i: string }[] = [
  { from: S.a, to: S.b, b: '잠금화면', i: '찍은 사진 그대로' },
  { from: S.b, to: S.b2, b: 'ChatGPT 그림', i: '보낸 사진 한 장과 한 줄' },
  { from: S.b2, to: S.c, b: '잠금화면 크기', i: '위를 넉넉히' },
  { from: S.c, to: S.d, b: 'ChatGPT 그림', i: '받은 사진' },
  { from: S.d, to: S.e, b: '새로 세 번', i: '받은 사진 셋' },
  { from: S.e, to: S.f, b: '잠금화면', i: '받은 사진으로 바꿈' },
  { from: S.f, to: CTA_FROM, b: '잠금화면', i: '전, 후' },
];

// 큰 글 = 말. at = 줄마다 뜨는 초(첫 줄은 구성 첫 프레임부터). [ ] = 버터 글자(화면마다 한 곳 · 어절째)
export type Line = { lines: string[]; from: number; to: number; at: number[]; size: number };
export const LINES: Line[] = [
  { lines: ['잠금화면 강아지,', '[시계가 눈을] 가렸다'], from: S.a, to: S.b, at: [0, 0], size: 100 },
  { lines: ['시계 자리가 생기게,', '[위를 넉넉히] 이어 그려'], from: S.b, to: S.c, at: [S.b, 4.2 + 2.7], size: 92 },
  { lines: ['잘렸던 [귀 끝]이 생기고,', '머리 위에 빈 벽'], from: S.c, to: S.d, at: [S.c, 8.8 + 1.63], size: 92 },
  { lines: ['세 번 해 봐도,', '같은 [우리 강아지]'], from: S.d, to: S.e, at: [S.d, 12.1 + 0.97], size: 100 },
  { lines: ['다시 잠금화면에,', '시계는 [머리 위 빈 벽]'], from: S.e, to: S.f, at: [S.e, 14.3 + 1.57], size: 92 },
  { lines: ['잠금화면 사진,', '[이 한 줄]이면 꽉 차요'], from: S.f, to: CTA_FROM, at: [S.f, 17.45 + 1.33], size: 100 },
];

// 효과음 — 말머리와 겹치지 않는 자리에만
export const SOUNDS: { t: number; src: string; vol: number }[] = [
  { t: S.aGrow[0] - 0.03, src: 'sfx/swish.wav', vol: 0.15 },
  { t: S.aGrow[1] - 0.02, src: 'sfx/thud.wav', vol: 0.16 },
    { t: S.bLift - 0.02, src: 'sfx/tok.wav', vol: 0.13 },
  { t: S.cGrow[0] - 0.03, src: 'sfx/swish.wav', vol: 0.15 },
  ...S.dIn.map((t) => ({ t: t - 0.02, src: 'sfx/tick.wav', vol: 0.12 })),
  { t: S.eClock - 0.02, src: 'sfx/pop.wav', vol: 0.14 },
  { t: S.eThud - 0.02, src: 'sfx/thud.wav', vol: 0.22 }, // 시계가 빈 벽에 내려앉음
  { t: S.fGrow[0] - 0.03, src: 'sfx/swish.wav', vol: 0.15 },
];

// 배경음(보유곡 「밝은_052」 0초부터) — 목소리 아래로 깔고, 끝 0.9초만 닫는다
export const BGM = { t: [0, 0.25, TOTAL - 0.9, TOTAL], v: [0.14, 0.21, 0.21, 0] };

// 한 장면 심사용(말 없이 5초): 잠금화면(귀 잘림 · 시계가 눈) → 0.35~0.9초 사진이 물러나며 위로 이어짐, 시계는 빈 벽에 남고 쿵
export const SCENE = { grow: [0.35, 0.9] as [number, number], thud: 0.92 };
export const SCENE_DUR = 5.0;
