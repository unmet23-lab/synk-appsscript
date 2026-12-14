// synkbrief B101 「패딩 셀카 한 장 — 새해 프로필은 한복으로」 시간표 — 장면 · 말 · 소리 한 곳(초).
// 뼈대(오마주 원본 인스타 릴스 Dd8_gs8h8nC 「사진 한 장 + 명령 → 바뀐 사진」, 갈래 같은분야 — 수요 장부 synkbrief 2의 근거 릴스):
//   0초 훅 → 명령 → 결과 → 되풀이 → 7.2초 가장 큰 바뀜(반전 자리, 약 70%) → 9.5초 끝 결과.
//   우리 편은 「패딩 셀카 → 한복 전후 훅 → 보낸 한 줄 → 받은 사진 → 세 번 해도 같은 얼굴 → 「어디 사진관이야?」 → 사실은 사무실(반전 · 쿵)
//   → 끝 3초 전후 다시 → 자료 안내 → 고정 엔딩」(오마주.json 「다르게」).
// 사진은 모두 2026-12-14에 GPT 그림(ChatGPT와 같은 그림 모델)에 실제로 보낸 실험이다 — 셀카(before)는 PULSE F08 윤슬로 구운 예시,
// r1 · r2 · r3은 그 셀카와 한 줄 「얼굴은 그대로, 옷만 한복으로. 새해 사진관 느낌으로.」로 세 번 받은 그대로(크기만 1080 × 1620으로).
// 큰 글이 뜨는 초는 음성/범수/<줄>.json 길이에 맞췄다. 마지막 2.2초는 고정 엔딩(lib/Ending.tsx), 그 앞이 자료 안내다.
export const FPS = 30;

export const VO: { id: string; t: number }[] = [
  { id: 'N1', t: 0.15 }, // 사무실에서 찍은 패딩 셀카, 한 줄이면 새해 한복 사진이 돼요.(3.43)
  { id: 'N2', t: 3.8 }, // 사진을 챗지피티에 보내고, 얼굴은 그대로, 옷만 한복으로. 새해 사진관 느낌으로. 이렇게만 쓰세요.(5.42)
  { id: 'N3', t: 9.45 }, // 세 번 해 봤는데, 세 번 다 같은 얼굴이었어요.(2.60)
  { id: 'N4', t: 12.3 }, // 프로필을 바꿨더니 다들 어디 사진관이냐고 묻더라고요. 사실은 사무실 형광등 밑이에요.(5.18) — 반전
  { id: 'N5', t: 20.55 }, // 한복 색 고르는 말까지, 영상 아래 글에 적어 뒀어요.(2.93) — 자료 안내(엔딩 바로 앞)
];

export const CTA_FROM = 20.4;
export const END_FROM = 23.65; // 고정 엔딩 2.2초(lib/Ending.tsx — 「AI 활용은, synkbrief에서」)
export const TOTAL = 25.85;

export const S = {
  a: 0, // 훅 — 화면 가득 형광등 밑 패딩 셀카, 0.2초부터 같은 얼굴 자리에서 선이 밀려 가며 한복 사진(r2)
  aSweep: [0.2, 0.95] as [number, number],
  aPunch: 0.15 + 1.9, // 「한복 사진이 됐어요」에 한 번 다가감
  b: 3.7, // 보낸 셀카(카드로 들어와 얼굴까지 다가감) + 한 줄(큰 글) → 「느낌으로」 뒤 선이 밀려 받은 사진(r3)
  bSweep: [3.8 + 3.55, 3.8 + 4.25] as [number, number],
  c: 9.35, // 세 번 해 봐도 — 받은 사진 셋이 박마다 한 장씩 나란히, 끝 박에 눈높이 선
  cFlip: [[9.35, 'r1'], [10.15, 'r2'], [10.95, 'r3'], [11.75, 'r2']] as [number, string][],
  d: 12.2, // 반전 — 바꾼 프로필(r2, 동그란 사진이 커짐) 위 「어디 사진관이야?」 → 「사실은」에 쿵, 선이 밀려 원래 사무실 셀카
  dGrow: [12.25, 14.6] as [number, number], // 동그란 프로필 사진이 화면 가득까지
  dPunch: 12.3 + 1.75, // 「어디 사진관이냐고」에 한 번 다가감
  dThud: 12.3 + 3.15,
  dSweep: [12.3 + 3.2, 12.3 + 3.85] as [number, number],
  g: 17.75, // 끝 — 가장 센 장면(패딩 셀카 → 한복)을 다시, 더 크게
  gSweep: [17.95, 18.7] as [number, number],
};

// 위 작은 줄 — 굵은 낱말 | 옅은 설명
export const TAGS: { from: number; to: number; b: string; i: string }[] = [
  { from: S.a, to: S.b, b: 'ChatGPT 그림', i: '셀카 한 장 · 받은 사진' },
  { from: S.b, to: S.c, b: 'ChatGPT 그림', i: '보낸 셀카와 한 줄' },
  { from: S.c, to: S.d, b: '같은 한 줄로 세 번', i: '세 번 다 받은 그대로' },
  { from: S.d, to: S.g, b: '예시 이야기', i: '새해 프로필을 바꿨더니' },
  { from: S.g, to: CTA_FROM, b: 'ChatGPT 그림', i: '보낸 셀카 · 받은 사진' },
];

// 큰 글 = 말. at = 줄마다 뜨는 초(첫 줄은 구성 첫 프레임부터). [ ] = 버터 글자(화면마다 한 곳 · 어절째)
export type Line = { lines: string[]; from: number; to: number; at: number[]; size: number };
export const LINES: Line[] = [
  { lines: ['사무실 패딩 셀카,', '[한복 사진]이 됐어요'], from: S.a, to: S.b, at: [0, 0.15 + 1.9], size: 104 },
  { lines: ['“얼굴은 그대로,', '[옷만 한복으로]”'], from: S.b, to: S.c, at: [S.b, 3.8 + 2.3], size: 108 },
  { lines: ['세 번 해 봐도,', '얼굴은 [그대로]'], from: S.c, to: S.d, at: [S.c, 9.45 + 1.3], size: 108 },
  { lines: ['“어디 사진관이야?”', '사실은 [사무실 형광등 밑]'], from: S.d, to: S.g, at: [S.d, S.dThud - 0.05], size: 92 },
  { lines: ['사진관 안 가도,', '[한 줄]이면 돼요'], from: S.g, to: CTA_FROM, at: [S.g, S.gSweep[1]], size: 108 },
];

// 효과음 — 말머리와 겹치지 않는 자리에만
export const SOUNDS: { t: number; src: string; vol: number }[] = [
  { t: S.aSweep[0] - 0.03, src: 'sfx/swish.wav', vol: 0.16 },
  { t: S.bSweep[0] - 0.03, src: 'sfx/swish.wav', vol: 0.14 },
  ...S.cFlip.slice(1).map(([t]) => ({ t: (t as number) - 0.03, src: 'sfx/tick.wav', vol: 0.12 })),
  { t: S.d + 0.05, src: 'sfx/pop.wav', vol: 0.13 },
  { t: S.dThud - 0.02, src: 'sfx/thud.wav', vol: 0.24 }, // 반전 — 「사실은」
  { t: S.gSweep[0] - 0.03, src: 'sfx/swish.wav', vol: 0.16 },
];

// 배경음(보유곡 「가야금코믹언더스코어」 10~38초를 public/bgm.wav로 잘라 둠) — 목소리 아래로 깔고, 끝 0.9초만 닫는다
export const BGM = { t: [0, 0.3, TOTAL - 0.9, TOTAL], v: [0.14, 0.2, 0.2, 0] };

// 한 장면 심사용(말 없이 5초): 패딩 셀카 → 같은 얼굴 한복 → 2.7초 「어디 사진관이야?」 → 3.5초 쿵, 선이 밀려 원래 사무실 셀카
export const SCENE = { sweep: [0.2, 0.95] as [number, number], cut: 2.4, thud: 3.4, back: [3.45, 4.1] as [number, number] };
export const SCENE_DUR = 5.0;
