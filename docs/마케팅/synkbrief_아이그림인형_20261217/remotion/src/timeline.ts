// synkbrief B103 「아이 그림 한 장 — 그대로 인형이 됐다」 시간표 — 장면 · 말 · 소리 한 곳(초).
// 뼈대(오마주 우리편 원본 B101 한복프로필 최종.mp4 — 정해 둔 유튜브 원본이 12-18에 내려져 같은 전후 짜임의 우리 편을 쓴다):
//   0초 전후 훅 → 보낸 한 줄 → 받은 사진 → 되풀이(그대로인 곳) → 약 60% 자리 반전 → 끝 3초 가장 센 전후 → 자료 안내 → 고정 엔딩.
//   우리 편은 「크레용 공룡 → 같은 생김새 인형 훅 → 보낸 한 줄 → 그림과 인형을 나란히(다리 · 점 · 입) → 「해는?」 → 「해도 같이」 → 해까지 인형(반전 · 쿵)
//   → 끝 3초 그림 → 해까지 있는 인형 다시 → 자료 안내 → 고정 엔딩」(오마주.json 「다르게」).
// 사진은 모두 2026-12-17에 GPT 그림(ChatGPT와 같은 그림 모델)에 실제로 보낸 실험 그대로다(손으로 고친 곳 없음 — 크기만 1080 × 1620으로).
//   before = 냉장고에 붙인 크레용 공룡(GPT 그림으로 구운 예시 그림), r3 = 「이 그림 그대로 … 다리 개수랑 색, 표정은 바꾸지 마」로 받은 판,
//   h1 = 그 한 줄 끝에 「해도 같이.」를 붙여 받은 판.
// 큰 글이 뜨는 초는 음성/범수/<줄>.json 낱말 시각에 맞췄다. 마지막 2.2초는 고정 엔딩(lib/Ending.tsx), 그 앞이 자료 안내다.
export const FPS = 30;

export const VO: { id: string; t: number }[] = [
  { id: 'N1', t: 0.15 }, // 냉장고에 붙여 둔 아이 공룡 그림, 한 줄이면 진짜 인형 사진이 돼요.(3.56)
  { id: 'N2', t: 4.0 }, // 사진을 챗지피티에 보내고, 이 그림 그대로, 진짜 봉제 인형 사진으로. 다리 개수랑 색은 바꾸지 마. 이렇게만 쓰세요.(6.45)
  { id: 'N3', t: 10.75 }, // 다리 다섯 개, 주황 점, 웃는 입까지 그대로였어요.(2.91)
  { id: 'N4', t: 14.1 }, // 그런데 아이가 묻더라고요. 해는? 해도 같이, 한 줄 더 보냈더니 해까지 인형이 됐어요.(5.00) — 반전
  { id: 'N5', t: 22.55 }, // 인형 만드는 한 줄, 아래 설명에 그대로 있어요.(2.24) — 자료 안내(엔딩 바로 앞)
];

export const CTA_FROM = 22.4;
export const END_FROM = 25.45; // 고정 엔딩 2.2초(lib/Ending.tsx — 「AI 활용은, synkbrief에서」)
export const TOTAL = 27.65;

export const S = {
  a: 0, // 훅 — 화면 가득 냉장고 크레용 공룡, 0.2초부터 선이 밀려 가며 같은 생김새 봉제 인형(r3)
  aSweep: [0.2, 0.95] as [number, number],
  aPunch: 2.05, // 「한 줄이면」 — 둘째 줄 「진짜 인형이 됐어요」와 함께 한 번 다가감(원본 B101 2.05초 박)
  b: 3.9, // 보낸 그림(카드로 들어와 커짐) + 한 줄(큰 글) → 「바꾸지 마」 뒤 선이 밀려 받은 인형(r3)
  bSweep: [4.0 + 5.25, 4.0 + 5.95] as [number, number],
  c: 10.6, // 그대로인 곳 — 그림과 인형을 위아래로 두고, 말의 박마다 같은 곳(다리 → 점 → 입)으로 함께 다가간다
  cBeat: [10.75 + 0.02, 10.75 + 0.92, 10.75 + 1.66] as number[],
  d: 13.95, // 반전 — 해 없는 인형 → 「해는?」에 그림의 해로 다가감 → 「해도 같이」 → 「보냈더니」에 쿵, 선이 밀려 해까지 있는 인형(h1)
  dAsk: 14.1 + 1.3, // 「묻더라고요」 끝 — 「해는?」(15.64초) 바로 앞에 그림의 해로 다가감(글이 0.8초 넘게 머물게)
  dBack: 14.1 + 2.25, // 「해도 같이」 — 그림의 해에서 해 없는 인형으로 돌아온다
  dThud: 14.1 + 3.42,
  dSweep: [14.1 + 3.45, 14.1 + 4.1] as [number, number],
  g: 19.4, // 끝 — 가장 센 장면(크레용 그림 → 해까지 있는 인형)을 다시, 더 크게
  gSweep: [19.6, 20.35] as [number, number],
};

// 위 작은 줄 — 굵은 낱말 | 옅은 설명
export const TAGS: { from: number; to: number; b: string; i: string }[] = [
  { from: S.a, to: S.b, b: 'ChatGPT 그림', i: '아이 그림 · 받은 사진' },
  { from: S.b, to: S.c, b: 'ChatGPT 그림', i: '보낸 그림과 한 줄' },
  { from: S.c, to: S.d, b: '아이 그림 · 받은 사진', i: '같은 곳 나란히' },
  { from: S.d, to: S.dAsk, b: '예시 이야기', i: '받은 사진엔 해가 없다' },
  { from: S.dAsk, to: S.dBack, b: '아이 그림', i: '오른쪽 위에 있던 해' },
  { from: S.dBack, to: S.g, b: 'ChatGPT 그림', i: '「해도 같이」 붙여 다시 보냄' },
  { from: S.g, to: CTA_FROM, b: 'ChatGPT 그림', i: '아이 그림 · 받은 사진' },
];

// 큰 글 = 말. at = 줄마다 뜨는 초(첫 줄은 구성 첫 프레임부터). [ ] = 버터 글자(화면마다 한 곳 · 어절째)
export type Line = { lines: string[]; from: number; to: number; at: number[]; size: number };
export const LINES: Line[] = [
  { lines: ['아이 공룡 그림이,', '[인형 사진]이 됐어요'], from: S.a, to: S.b, at: [0, S.aPunch], size: 104 },
  { lines: ['“이 그림 그대로,', '[다리 개수랑 색]은', '바꾸지 마”'], from: S.b, to: S.c, at: [S.b, 4.0 + 3.99, 4.0 + 4.78], size: 100 },
  { lines: ['다리 다섯 개, 점, 입까지', '[그대로]'], from: S.c, to: S.d, at: [S.c, 10.75 + 2.18], size: 92 },
  { lines: ['그런데 아이가,', '“[해는?]”'], from: S.d, to: S.dBack, at: [S.d, S.dAsk], size: 112 },
  { lines: ['“해도 같이”', '한 줄 더 보냈더니'], from: S.dBack, to: S.dThud - 0.05, at: [S.dBack, S.dBack], size: 108 },
  { lines: ['[해까지] 같이', '인형 사진이 됐어요'], from: S.dThud - 0.05, to: S.g, at: [S.dThud - 0.05, S.dThud - 0.05], size: 100 },
  { lines: ['아이 그림 그대로,', '[한 줄]이면 돼요'], from: S.g, to: CTA_FROM, at: [S.g, S.gSweep[1]], size: 108 },
];

// 효과음 — 말머리와 겹치지 않는 자리에만
export const SOUNDS: { t: number; src: string; vol: number }[] = [
  { t: S.aSweep[0] - 0.03, src: 'sfx/swish.wav', vol: 0.22 },
  { t: S.aPunch - 0.02, src: 'sfx/pop.wav', vol: 0.12 },
  { t: S.bSweep[0] - 0.03, src: 'sfx/swish.wav', vol: 0.14 },
  ...S.cBeat.slice(1).map((t) => ({ t: t - 0.03, src: 'sfx/tick.wav', vol: 0.12 })),
  { t: S.dAsk - 0.05, src: 'sfx/pop.wav', vol: 0.13 },
  { t: S.dThud - 0.02, src: 'sfx/thud.wav', vol: 0.24 }, // 반전 — 「보냈더니」
  { t: S.gSweep[0] - 0.03, src: 'sfx/swish.wav', vol: 0.16 },
];

// 배경음(보유곡 「05_Toddler-Kids」 4~34초를 public/bgm.wav로 잘라 둠 — 원곡이 −9.8 LUFS로 커서 낮게) — 목소리 아래로 깔고, 끝 0.9초만 닫는다
export const BGM = { t: [0, 0.3, TOTAL - 0.9, TOTAL], v: [0.07, 0.1, 0.1, 0] };

// 한 장면 심사용(말 없이 5초): 크레용 공룡 → 같은 생김새 인형 → 2.4초 그림의 해로 다가감(「해는?」) → 3.4초 쿵, 선이 밀려 해까지 있는 인형
export const SCENE = { sweep: [0.2, 0.95] as [number, number], cut: 2.4, thud: 3.4, back: [3.45, 4.1] as [number, number] };
export const SCENE_DUR = 5.0;
