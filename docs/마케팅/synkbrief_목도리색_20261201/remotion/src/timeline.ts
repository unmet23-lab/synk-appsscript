// synkbrief B80 「목도리 색 고민될 때 — 셀카 한 장에 세 색」 시간표 — 장면 · 말 · 소리 한 곳(초).
// 뼈대(오마주 원본 @grit_park_ 릴스 DenfAHuNKBU, 갈래 같은분야): 0.3초 결과 훅 → 사진 올리고 한 줄 입력 → 받은 그림 판 → … → 18.1초 가장 큰 결과(색 고르기) → 21.5초 자료 안내.
//   원본의 「명령어 넷을 차례로 보이며 결과 판 넷」을 「한 줄 하나 → 같은 얼굴 세 색 → 점까지 그대로 → 베이지 반전 → 고르기」로 바꿨다(오마주.json 「다르게」).
// 화면은 모두 2026-12-01 ChatGPT 보통 새 채팅(휴대폰 크기 · 어두운 화면)에 실제로 보낸 실험 E01의 화면과 받은 그림이다(scripts/재료.py).
// 셀카는 GPT 이미지로 만든 가상 인물이다. 큰 글이 뜨는 초는 음성/범수/<줄>.json의 낱말 시각에 맞췄다.
// 마지막 2.2초는 고정 엔딩(lib/Ending.tsx), 그 앞이 자료 안내다(완전 초보 개편 11-27).
export const FPS = 30;

// 말(범수) — public/vo/<id>.wav
export const VO: { id: string; t: number }[] = [
  { id: 'N1', t: 0.15 }, // 목도리 색 고민될 땐, 셀카 한 장이면 돼요.(2.42)
  { id: 'N2', t: 2.7 }, // 사진을 올리고, 이 한 줄만 보냈어요.(2.25)
  { id: 'N3', t: 5.5 }, // 얼굴은 그대로, 목도리 색만 바꿔서 나란히.(2.91)
  { id: 'N4', t: 8.65 }, // 삼십 초쯤 만에 세 색이 왔는데, 눈 밑 점까지 그대로예요.(3.22 — 이해 시험 r1 G 「한 장에 세 칸인데 세 장」으로 다시 삼)
  { id: 'N5', t: 12.4 }, // 무난할 줄 알았던 베이지는, 코트 색에 묻혀 버렸고요.(2.65) — 반전(이해 시험 r1 s · h 「코트랑 한 몸」이 잠깐 걸림으로 다시 삼)
  { id: 'N6', t: 15.75 }, // 네이비는 무겁고, 저라면 버건디. 여러분은요?(3.00) — 댓글 놀이. 네이비를 뺀 까닭은 장면 심사 v2 답 4로 더했다
  { id: 'N7', t: 19.05 }, // 옷 사기 전엔, 셀카로 먼저 입어 보세요.(2.04)
  { id: 'N8', t: 21.45 }, // 색만 바꿔 쓰는 한 줄, 영상 아래 설명에 남겨 뒀어요.(3.13) — 자료 안내(엔딩 바로 앞 · 이해 시험 r1 s · h 「아래 글이 어디」로 다시 삼)
];

export const CTA_FROM = 21.35; // 자료 안내 칸
export const END_FROM = 24.75; // 고정 엔딩 2.2초(lib/Ending.tsx — 「AI 활용은, synkbrief에서」)
export const TOTAL = 26.95;

export const S = {
  a: 0, // 훅 — 첫 프레임부터 받은 그림 세 칸(베이지 · 버건디 · 네이비)이 나란히(장면 심사 v2 답 4 「첫 프레임부터 세 칸」)
  b: 2.45, // 보내기 전 — 셀카를 붙이고 한 줄을 쓴 실제 입력 칸
  bTap: 2.7 + 1.65 + 0.12, // 「보냈어요」 — 보내기
  c: 5.4, // 보낸 한 줄을 글 그대로 크게
  c2: 5.5 + 1.35, // 「목도리」
  c3: 5.5 + 1.97, // 「바꿔서」
  d: 8.5, // 「생각 중」(실제 화면)
  dRes: 8.95, // 받은 그림이 든 대화(실제 화면)
  e: 10.5, // 눈 · 점 · 주근깨 자리를 크게, 목도리만 바뀐다 — 「눈」
  e1: 11.05,
  e2: 11.65,
  f: 12.3, // 반전 — 베이지 칸 아래쪽(목도리 · 코트)을 크게
  fCoat: 12.4 + 1.55, // 「코트」 — 한 번 흔들린다
  g: 15.6, // 고르기 — 받은 그림 세 칸(베이지는 「코트랑 한 몸」으로 이미 어둡다), 「무겁고」에 네이비가 어두워지고, 「버건디」에 누르면 버건디가 화면 가득
  gNavy: 15.75 + 0.51,
  gTap: 15.75 + 1.56,
  gExpand: 15.75 + 1.7,
  gAsk: 15.75 + 2.33, // 「여러분은요?」
  h: 18.9, // 끝 — 훅과 같은 얼굴 판(이 편에서 가장 센 장면)을 다시
  h1: 19.55,
  h2: 20.45,
};

// 위 작은 줄 — 굵은 낱말 | 옅은 설명(오른쪽 끝 920px 안)
export const TAGS: { from: number; to: number; b: string; i: string }[] = [
  { from: S.a, to: S.b, b: 'ChatGPT', i: '셀카 한 장으로 받은 그림' },
  { from: S.b, to: S.c, b: 'ChatGPT', i: '셀카를 붙이고 쓴 한 줄' },
  { from: S.c, to: S.d, b: 'ChatGPT', i: '보낸 한 줄 그대로' },
  { from: S.d, to: S.e, b: 'ChatGPT', i: '보내고 받은 그림' },
  { from: S.e, to: S.f, b: 'ChatGPT', i: '받은 그림 · 얼굴만 크게' }, // 이해 시험 r1 h 「『세 칸을 겹쳐서』가 무슨 뜻인지」
  { from: S.f, to: S.g, b: 'ChatGPT', i: '받은 그림 · 베이지' },
  { from: S.g, to: S.gExpand + 0.2, b: 'ChatGPT', i: '받은 그림 세 칸' },
  { from: S.gExpand + 0.2, to: S.h, b: 'ChatGPT', i: '받은 그림 · 버건디' }, // 미학 맹검 04 「버건디 한 칸만 보이는데 『세 칸』」
  { from: S.h, to: CTA_FROM, b: 'ChatGPT', i: '셀카 한 장으로 받은 그림' },
];

// 큰 글 = 말. at = 줄마다 뜨는 초(첫 줄은 구성 첫 프레임부터). [ ] = 버터 글자(화면마다 한 곳 · 어절째 — 미학 맹검 K61 「『30초』만 칠하고 『쯤』을 끊었다」)
export type Line = { lines: string[]; from: number; to: number; at: number[]; size: number };
export const LINES: Line[] = [
  { lines: ['목도리 색 고민될 땐', '[셀카 한 장이면]'], from: S.a, to: S.b, at: [0, 0.15 + 1.33], size: 104 },
  { lines: ['사진을 올리고', '[이 한 줄만] 보냈어요'], from: S.b, to: S.c, at: [S.b, 2.7 + 1.14], size: 100 },
  // 5.4~8.5는 큰 글 대신 보낸 한 줄을 글 그대로 크게 다시 짠 판(Film LineBig)이 말을 받는다
  { lines: ['[30초쯤] 만에', '세 색이 왔는데'], from: S.d, to: S.e, at: [S.d, 8.65 + 0.83], size: 104 },
  { lines: ['눈 밑 점까지', '[그대로예요]'], from: S.e, to: S.f, at: [S.e, 8.65 + 2.55], size: 104 },
  { lines: ['무난할 줄 알았던', '[베이지는]'], from: S.f, to: S.fCoat, at: [S.f, 12.4 + 0.79], size: 104 },
  { lines: ['코트 색에', '[묻혀] 버렸고요'], from: S.fCoat, to: S.g, at: [S.fCoat, 12.4 + 1.97], size: 104 },
  { lines: ['네이비는 무겁고', '저라면 [버건디]', '여러분은요?'], from: S.g, to: S.h, at: [S.g, S.gTap, S.gAsk], size: 92 },
  { lines: ['옷 사기 전엔', '셀카로 [먼저] 입어 보세요'], from: S.h, to: CTA_FROM, at: [S.h, 19.05 + 0.76], size: 88 }, // 92px는 오른쪽 끝 927px(안전선 920 — 올리기 전 검사 r4)
];

// 효과음 — 말머리와 겹치지 않는 자리에만
export const SOUNDS: { t: number; src: string; vol: number }[] = [
  { t: S.gNavy - 0.02, src: 'sfx/tok.wav', vol: 0.18 },
  { t: S.bTap - 0.2, src: 'sfx/tick.wav', vol: 0.22 },
  { t: S.c - 0.04, src: 'sfx/swish.wav', vol: 0.16 },
  { t: S.dRes - 0.04, src: 'sfx/pop.wav', vol: 0.18 },
  { t: S.e1 - 0.03, src: 'sfx/tok.wav', vol: 0.14 },
  { t: S.e2 - 0.03, src: 'sfx/tok.wav', vol: 0.14 },
  { t: S.fCoat - 0.02, src: 'sfx/thud.wav', vol: 0.22 }, // 반전 — 「코트랑」
  { t: S.gTap - 0.2, src: 'sfx/tick.wav', vol: 0.22 },
  { t: S.gExpand - 0.03, src: 'sfx/swish.wav', vol: 0.18 },
  { t: S.h1 - 0.03, src: 'sfx/tok.wav', vol: 0.14 },
  { t: S.h2 - 0.03, src: 'sfx/tok.wav', vol: 0.14 },
];

// 배경음(보유곡 「따뜻_118」의 28초부터 — 곡 안 빈 마디 62.25~63.75초 밖) — 목소리 아래로 깔고, 끝 0.9초만 닫는다
export const BGM = { t: [0, 0.25, TOTAL - 0.9, TOTAL], v: [0.15, 0.23, 0.23, 0] };

// 한 장면 심사용 v3: 첫 프레임부터 세 칸과 물음 → 1.0초 베이지 「코트랑 한 몸」 · 2.0초 네이비 「무겁고」 → 2.9초 버건디가 화면 가득 · 「저라면 버건디」
// v1 { s1: 0.9, s2: 1.8, zoom: 2.6, s3: 3.5, s4: 4.3 } — 같은 얼굴에서 목도리만 바뀌고 눈 띠로 다가감(넘김 · 볼 이유 2)
// v2 { grid: 1.3, out1: 2.4, out2: 3.1, expand: 3.7 } — 회색 셀카에 물음 → 세 칸 → 둘 누름 → 버건디(넘김 · 볼 이유 2)
export const SCENE = { out1: 1.0, out2: 2.0, expand: 2.9 };
export const SCENE_DUR = 5.4;
