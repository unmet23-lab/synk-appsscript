// synkbrief B90 「가족사진 뒤의 낯선 사람 — 한 줄로 지웠는데 삼촌이었다」 시간표 — 장면 · 말 · 소리 한 곳(초).
// 뼈대(오마주 원본 인스타 릴스 DenfAHuNKBU 「사진 한 장 + 명령 → 바뀐 사진」, 갈래 같은분야): 0.3초 훅 → 입력 화면 → 결과 → 되풀이
//   → 18.1초 가장 큰 결과(반전 자리) → 21.5초 끝 약속. 우리 편은 「전후 훅 → 사진 올리고 한 줄 → 받은 사진 → 네 번 해도 가족 얼굴 그대로
//   → 단톡방 답 「나 왜 지웠어?」 → 늦게 온 삼촌(반전 · 쿵) → 지우기 전에 누군지부터(전후를 거꾸로 — 그분이 돌아온다) → 자료 안내」(오마주.json 「다르게」).
// 화면은 모두 2026-12-07 제미나이 웹(휴대폰 폭 · 어두운 화면)에 실제로 보낸 실험 G1~G4의 화면과 받은 사진이다(손으로 고친 곳 없음 — 자르기 · 크기만).
// 가족사진은 PULSE 모델 넷(할아버지 정만 후보 · 아빠 준호 · 엄마 소연 · 삼촌 민재)으로 구운 예시 사진이다. 단톡방 답은 그 사진에 붙인 이야기다.
// 큰 글이 뜨는 초는 음성/범수/<줄>.json의 낱말 시각에 맞췄다. 마지막 2.2초는 고정 엔딩(lib/Ending.tsx), 그 앞이 자료 안내다.
export const FPS = 30;

export const VO: { id: string; t: number }[] = [
  { id: 'N1', t: 0.15 }, // 가족사진 뒤에 찍힌 이분, 한 줄로 지워 봤어요.(2.54)
  { id: 'N2', t: 2.9 }, // 사진을 올리고, 뒤에 지나가는 사람만 지워 달랬더니,(2.96)
  { id: 'N3', t: 6.15 }, // 뒤에는 눈 쌓인 담장만 남았어요.(2.10)
  { id: 'N4', t: 8.65 }, // 네 번을 해 봐도, 우리 가족 얼굴은 그대로였고요.(2.77)
  { id: 'N5', t: 11.75 }, // 그런데 가족 단톡방에 올리자마자, 답이 왔어요.(3.06)
  { id: 'N6', t: 15.35 }, // 나 왜 지웠어? 늦게 온 삼촌이었어요.(2.11) — 반전(「삼촌이었어요」 16.71)
  { id: 'N7', t: 18.1 }, // 지우기 전에, 누군지부터 꼭 확인하세요.(2.41)
  { id: 'N8', t: 20.75 }, // 지울 때 붙이는 한 줄, 영상 아래 글에 그대로 적어 뒀어요.(3.11) — 자료 안내(엔딩 바로 앞)
];

export const CTA_FROM = 20.6;
export const END_FROM = 24.05; // 고정 엔딩 2.2초(lib/Ending.tsx — 「AI 활용은, synkbrief에서」)
export const TOTAL = 26.25;

export const S = {
  a: 0, // 훅 — 보낸 가족사진(뒤에 브이 하는 사람) → 가운데 선이 밀려 가며 받은 사진(G2 — 뒤에는 담장만)
  aSweep: [0.3, 1.25] as [number, number],
  b: 2.75, // 사진을 올리고 한 줄을 쓴 실제 입력 칸(G2)
  bTap: 2.9 + 2.32 + 0.4, // 「달랬더니」 뒤 — 보내기
  c: 6.05, // 받은 대화(실제 화면 · G2)
  d: 8.55, // 얼굴 견줌 — 위 보낸 사진 · 아래 받은 사진 넷이 차례로(G1 · G2 · G3 · G4)
  dFlip: [9.0, 9.55, 10.1, 10.65] as number[], // 아래 창이 다음 받은 사진으로 바뀌는 때
  e: 11.65, // 받은 사진(G2) 한 장 — 단톡방에 올린 사진
  f: 15.25, // 반전 — 보낸 사진 속 뒤의 그분으로 다가간다
  fThud: 15.35 + 1.36, // 「삼촌이었어요」 — 쿵
  g: 18.0, // 끝 — 전후를 거꾸로: 받은 사진에서 선이 밀려 가며 그분이 돌아온다(가장 센 장면을 다시)
  gSweep: [18.25, 19.4] as [number, number],
};

// 위 작은 줄 — 굵은 낱말 | 옅은 설명
export const TAGS: { from: number; to: number; b: string; i: string }[] = [
  { from: S.a, to: S.b, b: 'Gemini', i: '가족사진 한 장으로' },
  { from: S.b, to: S.c, b: 'Gemini', i: '사진을 올리고 쓴 한 줄' },
  { from: S.c, to: S.d, b: 'Gemini', i: '보내고 받은 사진' },
  { from: S.d, to: S.e, b: '얼굴', i: '위 보낸 사진 · 아래 받은 사진 넷' },
  { from: S.e, to: S.f, b: 'Gemini', i: '받은 사진' },
  { from: S.f, to: S.g, b: '예시 사진', i: '단톡방에 답한 뒤의 그분' },
  { from: S.g, to: CTA_FROM, b: 'Gemini', i: '받은 사진 · 보낸 사진' },
];

// 큰 글 = 말. at = 줄마다 뜨는 초(첫 줄은 구성 첫 프레임부터). [ ] = 버터 글자(화면마다 한 곳 · 어절째)
export type Line = { lines: string[]; from: number; to: number; at: number[]; size: number };
export const LINES: Line[] = [
  { lines: ['가족사진 뒤에 찍힌 이분,', '[한 줄로] 지워 봤어요'], from: S.a, to: S.b, at: [0, 0.15 + 1.15], size: 88 },
  { lines: ['사진을 올리고,', '뒤에 지나가는 [사람만]'], from: S.b, to: S.c, at: [S.b, 2.9 + 1.14], size: 100 },
  { lines: ['뒤에는', '눈 쌓인 [담장만]'], from: S.c, to: S.d, at: [S.c, 6.15 + 0.7], size: 108 },
  { lines: ['네 번을 해 봐도,', '가족 얼굴은 [그대로]'], from: S.d, to: S.e, at: [S.d, 8.65 + 1.44], size: 104 },
  { lines: ['그런데 가족 단톡방에', '올리자마자, [답이 왔어요]'], from: S.e, to: S.f, at: [S.e, 11.75 + 1.53], size: 88 },
  { lines: ['“나 왜 지웠어?”', '늦게 온 [삼촌이었어요]'], from: S.f, to: S.g, at: [S.f, 15.35 + 1.02], size: 104 },
  { lines: ['지우기 전에,', '[누군지부터] 꼭 확인'], from: S.g, to: CTA_FROM, at: [S.g, 18.1 + 1.13], size: 108 },
];

// 효과음 — 말머리와 겹치지 않는 자리에만
export const SOUNDS: { t: number; src: string; vol: number }[] = [
  { t: S.aSweep[0] - 0.03, src: 'sfx/swish.wav', vol: 0.15 },
  { t: S.bTap - 0.2, src: 'sfx/tick.wav', vol: 0.22 },
  { t: S.c + 0.05, src: 'sfx/pop.wav', vol: 0.17 },
  ...S.dFlip.map((t) => ({ t: t - 0.02, src: 'sfx/tick.wav', vol: 0.13 })),
  { t: S.e + 0.02, src: 'sfx/tok.wav', vol: 0.13 },
  { t: S.f + 0.02, src: 'sfx/swish.wav', vol: 0.12 },
  { t: S.fThud - 0.02, src: 'sfx/thud.wav', vol: 0.24 }, // 반전 — 「삼촌이었어요」
  { t: S.gSweep[0] - 0.03, src: 'sfx/swish.wav', vol: 0.15 },
];

// 배경음(보유곡 「밝은_052」 0초부터 — 곡 안 빈 마디 29~30초는 밖) — 목소리 아래로 깔고, 끝 0.9초만 닫는다
export const BGM = { t: [0, 0.25, TOTAL - 0.9, TOTAL], v: [0.14, 0.21, 0.21, 0] }; // 올리기 전 검사 r3 「음악이 15.2dB 작게」 — +3dB

// 한 장면 심사용(말 없이 5초): 가족사진 → 선이 밀려 가며 뒤의 사람이 사라짐 → 2.6초 그분으로 다가감 → 3.3초 쿵 「삼촌이었다」
export const SCENE = { sweep: [0.3, 1.25] as [number, number], zoom: 2.6, thud: 3.3 };
export const SCENE_DUR = 5.0;
