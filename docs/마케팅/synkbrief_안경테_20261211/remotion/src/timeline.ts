// synkbrief B95 「안경 고르는데 내 얼굴이 안 보인다 — 셀카 한 장에 안경테 네 개」 시간표 — 장면 · 말 · 소리 한 곳(초).
// 뼈대(오마주 원본 인스타 릴스 DenfAHuNKBU 「사진 한 장 + 명령 → 바뀐 사진」, 갈래 같은분야 — 수요 장부 synkbrief 3의 근거 릴스 그 자체):
//   0.3초 훅 → 입력 화면 → 결과 → 되풀이 → 18.1초 가장 큰 결과(반전 자리) → 21.5초 끝 약속.
//   우리 편은 「흐린 얼굴 → 네 칸 전후 훅 → 셀카를 올리고 한 줄 → 네 테를 차례로 → 네 번 해도 얼굴 그대로 → 누나에게 보여 줌
//   → 「지금 거랑 뭐가 달라?」 투명테가 지금 안경과 같다(반전 · 쿵) → 안경점 가기 전에(훅 다시) → 자료 안내」(오마주.json 「다르게」).
// 화면은 모두 2026-12-11 제미나이 웹(휴대폰 폭 · 어두운 화면 · 카본 모드)에 실제로 보낸 실험 R3~R6의 화면과 받은 사진이다(손으로 고친 곳 없음 — 자르기 · 크기만).
// 셀카는 PULSE 모델 M10 유찬(원래 회색 투명 뿔테)으로 구운 예시 사진이다. 누나의 말은 그 사진에 붙인 이야기다.
// 큰 글이 뜨는 초는 음성/범수/<줄>.json의 낱말 시각에 맞췄다. 마지막 2.2초는 고정 엔딩(lib/Ending.tsx), 그 앞이 자료 안내다.
export const FPS = 30;

export const VO: { id: string; t: number }[] = [
  { id: 'N1', t: 0.15 }, // 안경 벗으면 안 보이는 내 얼굴, 셀카 한 장으로 써 봤어요.(3.20)
  { id: 'N2', t: 3.5 }, // 셀카를 올리고, 얼굴은 그대로, 안경테만 바꿔 달랬더니,(3.36)
  { id: 'N3', t: 7.05 }, // 둥근 금속, 검은 뿔테, 투명, 얇은 은테. 네 개가 한 장에 왔어요.(4.49)
  { id: 'N4', t: 11.75 }, // 네 번을 해 봐도, 얼굴은 그대로였고요.(2.07)
  { id: 'N5', t: 14.1 }, // 그래서 제일 마음에 드는 걸 골랐더니,(1.69)
  { id: 'N6', t: 15.95 }, // 누나가 그러더라고요. 지금 거랑 뭐가 달라? 거의 같은 테였어요.(3.57) — 반전(「거의 같은 테였어요」 18.46)
  { id: 'N7', t: 19.75 }, // 안경점 가기 전에, 셀카 한 장으로 먼저 써 보세요.(2.73)
  { id: 'N8', t: 22.75 }, // 붙이는 한 줄이랑 테 이름, 영상 아래 글에 적어 뒀어요.(3.00) — 자료 안내(엔딩 바로 앞)
];

export const CTA_FROM = 22.6;
export const END_FROM = 26.05; // 고정 엔딩 2.2초(lib/Ending.tsx — 「AI 활용은, synkbrief에서」)
export const TOTAL = 28.25;

// 칸 이름: tl 둥근 금속테 · tr 검은 뿔테 · bl 투명테 · br 얇은 은테(받은 네 칸 한 장의 자리)
export const S = {
  a: 0, // 훅 — 화면 가득 흐린 얼굴(안경을 벗으면 이렇게 보인다) → 같은 자리에서 선이 밀려 가며 또렷한 검은 뿔테 얼굴 → 박자마다 테가 바뀐다
  aSweep: [0.12, 0.8] as [number, number],
  aFlip: [[1.3, 'tl'], [1.8, 'bl'], [2.3, 'br'], [2.8, 'tr']] as [number, string][],
  b: 3.4, // 셀카를 올리고 한 줄을 쓴 실제 입력 칸(R3)
  bTap: 3.5 + 2.87 + 0.35, // 「달랬더니」 뒤 — 보내기
  c: 7.0, // 받은 한 장 — 말에 맞춰 같은 얼굴 자리에서 테가 바뀌고, 「네 개가 한 장에」에 네 칸 전체로 물러난다
  cFlip: [[7.0, 'tl'], [8.0, 'tr'], [8.85, 'bl'], [9.38, 'br']] as [number, string][],
  cOut: 10.3,
  d: 11.65, // 얼굴 견줌 — 위 보낸 셀카 · 아래 받은 사진 넷의 검은 뿔테 칸이 차례로(R3 · R4 · R5 · R6)
  dFlip: [11.9, 12.45, 13.0, 13.55] as number[],
  e: 14.0, // 네 칸 한 장 — 「골랐더니」에 투명테 칸만 밝게 남는다
  ePick: 14.1 + 1.1,
  f: 15.85, // 반전 — 지금 안경(보낸 셀카)과 고른 투명테 칸을 나란히
  fJoin: 15.95 + 1.26, // 「지금 거랑」 — 두 창이 가운데로 붙는다
  fThud: 15.95 + 2.51, // 「거의 같은 테였어요」 — 쿵
  g: 19.6, // 끝 — 가장 센 장면(흐린 얼굴 → 또렷한 얼굴)을 다시
  gSweep: [19.85, 20.55] as [number, number],
  gFlip: [[21.1, 'tl'], [21.6, 'bl'], [22.1, 'br']] as [number, string][],
};

// 위 작은 줄 — 굵은 낱말 | 옅은 설명
export const TAGS: { from: number; to: number; b: string; i: string }[] = [
  { from: S.a, to: S.b, b: 'Gemini', i: '셀카 한 장으로' },
  { from: S.b, to: S.c, b: 'Gemini', i: '셀카를 올리고 쓴 한 줄' },
  { from: S.c, to: S.d, b: 'Gemini', i: '받은 한 장' },
  { from: S.d, to: S.e, b: '새 채팅 네 번', i: '위 보낸 셀카 · 아래 받은 사진' },
  { from: S.e, to: S.f, b: '예시 이야기', i: '받은 한 장에서 고른 테' },
  { from: S.f, to: S.g, b: '예시 이야기', i: '셀카 속 지금 안경 · 고른 투명테' },
  { from: S.g, to: CTA_FROM, b: 'Gemini', i: '보낸 셀카 · 받은 한 장' },
];

// 큰 글 = 말. at = 줄마다 뜨는 초(첫 줄은 구성 첫 프레임부터). [ ] = 버터 글자(화면마다 한 곳 · 어절째)
export type Line = { lines: string[]; from: number; to: number; at: number[]; size: number };
export const LINES: Line[] = [
  { lines: ['안경 벗으면 안 보이는 얼굴,', '[셀카 한 장]으로 써 봤어요'], from: S.a, to: S.b, at: [0, 0.15 + 1.9], size: 80 },
  { lines: ['얼굴은 그대로,', '[안경테만] 바꿔 줘'], from: S.b, to: S.c, at: [S.b, 3.5 + 2.05], size: 108 },
  { lines: ['안경테 네 개가', '[한 장에] 왔어요'], from: S.c, to: S.d, at: [S.c, 7.05 + 3.6], size: 108 },
  { lines: ['네 번을 해 봐도,', '얼굴은 [그대로]'], from: S.d, to: S.e, at: [S.d, 11.75 + 1.2], size: 108 },
  { lines: ['제일 마음에 드는 걸', '[골랐더니]'], from: S.e, to: S.f, at: [S.e, 14.1 + 0.55], size: 104 },
  { lines: ['“지금 거랑 뭐가 달라?”', '[거의 같은 테]를 고름'], from: S.f, to: S.g, at: [S.f, 15.95 + 2.45], size: 96 },
  { lines: ['안경점 가기 전에,', '[셀카 한 장]으로 먼저'], from: S.g, to: CTA_FROM, at: [S.g, 19.75 + 1.25], size: 104 },
];

// 효과음 — 말머리와 겹치지 않는 자리에만
export const SOUNDS: { t: number; src: string; vol: number }[] = [
  { t: S.aSweep[0] - 0.03, src: 'sfx/swish.wav', vol: 0.15 },
  { t: S.bTap - 0.2, src: 'sfx/tick.wav', vol: 0.22 },
  ...S.cFlip.slice(1).map(([t]) => ({ t: t - 0.03, src: 'sfx/tick.wav', vol: 0.12 })),
  ...S.dFlip.map((t) => ({ t: t - 0.02, src: 'sfx/tick.wav', vol: 0.12 })),
  { t: S.e + 0.02, src: 'sfx/tok.wav', vol: 0.13 },
  { t: S.ePick - 0.02, src: 'sfx/pop.wav', vol: 0.14 },
  ...S.aFlip.map(([t]) => ({ t: t - 0.03, src: 'sfx/tick.wav', vol: 0.11 })),
  { t: S.fJoin - 0.03, src: 'sfx/swish.wav', vol: 0.12 },
  { t: S.fThud - 0.02, src: 'sfx/thud.wav', vol: 0.24 }, // 반전 — 「거의 같은 테였어요」
  { t: S.gSweep[0] - 0.03, src: 'sfx/swish.wav', vol: 0.15 },
  ...S.gFlip.map(([t]) => ({ t: t - 0.03, src: 'sfx/tick.wav', vol: 0.11 })),
];

// 배경음(보유곡 「01_Joyful-Happy-Upbeat」 0초부터) — 목소리 아래로 깔고, 끝 0.9초만 닫는다
export const BGM = { t: [0, 0.25, TOTAL - 0.9, TOTAL], v: [0.14, 0.21, 0.21, 0] };

// 한 장면 심사용(말 없이 5초): 흐린 얼굴 → 같은 자리에서 또렷한 검은 뿔테 → 박자마다 테가 바뀜 → 2.6초 지금 안경 · 고른 투명테 나란히 → 3.6초 쿵
export const SCENE = { sweep: [0.3, 1.0] as [number, number], flips: [[1.35, 'tl'], [1.75, 'bl'], [2.15, 'br']] as [number, string][], cut: 2.6, join: 2.95, thud: 3.6 };
export const SCENE_DUR = 5.0;
