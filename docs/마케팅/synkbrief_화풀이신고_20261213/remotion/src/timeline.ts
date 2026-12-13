// synkbrief B100 「AI한테 화풀이 한 줄 — 8일 뒤 경찰이 문을 두드렸다」 시간표(초). 축 ② 실제 사건.
// 근거: 아이뉴스24 2026-12-02 · 위키트리 2026-12-03(MBC 3일 보도 인용) — 40대 남성이 11-24 오후 AI 챗봇 대화창에 「본사를 찾아가 폭파하겠다」는 취지의 글,
//   운영사가 메시지와 사용자 정보를 FBI에 넘기고 FBI가 국제공조로 한국 경찰청에 전달, 12-02 오전 11시쯤 경기 남양주 자택에 경찰 · 특공대 출동 대기,
//   폭발물 없음 · 현장 종결 · 「화가 나 장난으로」, 입건 전 법리 검토(위키트리).
// 뼈대(오마주 원본 gvKYvnQrjqg · 같은분야): 0~2초 현관 문 앞 훅 → 10초 반전 → 28.3초 끝. 우리 편은 「경찰이 문 앞(결말 먼저) → 화풀이 한 줄
//   → AI 회사 · FBI · 한국 경찰로 넘어감(반전) → 특공대 대기 → 위험 없음 · 장난 · 검토 중 → 저장 카드 → 문 앞 다시 · 공유 → 고정 엔딩」.
// 사람 얼굴은 나오지 않는다(12-10 PULSE 옛 모델 삭제 — 손 · 문 · 휴대폰 · 뒷모습으로만 재연). 회사 이름 · 로고는 화면에 쓰지 않는다.
export const FPS = 30;

export const VO: { id: string; t: number }[] = [
  { id: 'N1', t: 0.15 }, // AI한테 화풀이로 한 줄 남겼는데, 8일 뒤 경찰이 집에 찾아왔어요.(3.93)
  { id: 'N2', t: 4.25 }, // 40대 남성이 AI 답이 마음에 안 든다고, 본사를 찾아가 폭파하겠다는 글을 남겼죠.(4.11)
  { id: 'N3', t: 8.5 }, // AI 회사는 그 글을 미국 FBI에 넘겼고, FBI는 한국 경찰에 알렸어요.(4.25) — 반전 · 12-13 Fable 사실 검수: 「그 대화를」 → 「그 글을」(넘긴 것은 메시지와 사용자 정보)
  { id: 'N4', t: 13.05 }, // 8일 뒤 오전, 경찰이 그의 집을 찾았고, 특공대까지 대기했죠.(3.48)
  { id: 'N5', t: 16.7 }, // 위험한 건 없었어요. 화가 나서 장난으로 그랬다는데, 처벌할 수 있는지는 경찰이 검토 중이에요.(5.02)
  { id: 'N6', t: 21.9 }, // AI 대화창은 일기장이 아니에요. 위협하는 말은, 장난이어도 신고될 수 있어요.(3.86)
  { id: 'N7', t: 25.95 }, // 화나면 AI한테 막 쓰는 친구에게, 바로 보내 두세요.
];

export const BEAT = {
  eight: 0.15 + 2.26, // 「8일」
  bomb: 4.25 + 2.85, // 「폭파하겠다는」
  fbi: 8.5 + 1.23, // 「FBI에」
  korea: 8.5 + 3.17, // 「한국」
  swat: 13.05 + 2.37, // 「특공대까지」
  joke: 16.7 + 1.58, // 「장난으로」
  punish: 16.7 + 2.94, // 「처벌할」
  rows: 21.9 + 1.79, // 「위협하는」
};

export const CHAIN_FROM = 8.5; // AI 회사 → 미국 FBI → 한국 경찰청
export const CHAIN_TO = 12.95;
export const CARD_FROM = 21.9; // 저장 카드
export const SHARE_FROM = 25.9; // 문 앞 다시 · 공유 한마디(끝 3초에 가장 센 장면)
export const END_FROM = 29.0; // 고정 엔딩 2.2초(lib/Ending.tsx)
export const TOTAL = 31.2;

export type Cut = { a: number; b: number; vid: string; from: number; k: number; y: number; x?: number; push?: number; shadeH?: number; rate?: number; zoomAt?: number; zoomTo?: number; zoomO?: string };
export const CUTS: Cut[] = [
  { a: 0, b: 4.25, vid: 'o_door', from: 0, k: 1, y: 560, push: 0.16, rate: 0.94, shadeH: 640 }, // 무음 첫 3초 시험 「움직임이 없어 붙잡는 힘이 약함」 → 당김 0.07 → 0.16, 「8일 뒤 경찰」에 쿵 // 훅 — 문을 열자 형광 조끼 경찰 둘(결말 먼저)
  { a: 4.25, b: CHAIN_FROM, vid: 'o_type', from: 0, k: 1, y: 120, push: 0.06, rate: 0.94, shadeH: 760 }, // 밤, 휴대폰을 세게 누르는 손
  { a: CHAIN_TO, b: 16.7, vid: 'o_hall', from: 0, k: 1, y: 420, push: 0.05, shadeH: 640, zoomAt: 15.42, zoomTo: 1.45, zoomO: '50% 13%' }, // 이해 시험 r1 「복도 끝 특공대가 너무 작음」 → 「특공대까지」에서 복도 끝으로 당겨 들어감 // 아파트 복도 — 경찰 둘이 걸어가고 끝에 특공대가 기다림
  { a: 16.7, b: CARD_FROM, vid: 'o_after', from: 0.3, k: 1, y: 120, push: 0.05, shadeH: 760 }, // 닫힌 문, 신발장 위 휴대폰을 엎어 놓는 손
  { a: SHARE_FROM, b: END_FROM, vid: 'o_door', from: 0.9, k: 1.12, y: 520, push: 0.06, rate: 0.95, shadeH: 640 }, // 끝 3초 — 문 앞 경찰을 더 크게 다시
];

// 위 작은 줄 — 칸마다 무엇인지 밝힌다(재연 · 출처)
export type Tag = { a: number; b: number; head: string; tail: string };
export const TAGS: Tag[] = [
  { a: 0, b: 4.25, head: '재연', tail: '12월 2일 오전, 경기 남양주' },
  { a: 4.25, b: CHAIN_FROM, head: '재연', tail: '11월 24일, AI 대화창' },
  { a: CHAIN_FROM, b: CHAIN_TO, head: '출처', tail: '아이뉴스24, 위키트리(MBC 보도 인용)' },
  { a: CHAIN_TO, b: BEAT.punish - 0.1, head: '재연', tail: '12월 2일 오전 11시쯤' },
  { a: BEAT.punish - 0.1, b: CARD_FROM, head: '출처', tail: '12월 3일 보도 때 기준' }, // Fable 사실 검수 — 「검토 중」은 12-03 보도 때 상태
  { a: SHARE_FROM, b: END_FROM, head: '재연', tail: '12월 기사에 실린 실제 사건' },
];

// 큰 글 = 말. at = 줄마다 뜨는 초(첫 줄은 구성 첫 프레임부터). [ ] = 버터 글자(화면마다 한 곳)
export type Line = { lines: string[]; from: number; to: number; at: number[]; size: number };
export const LINES: Line[] = [
  { lines: ['AI한테', '화풀이 한 줄'], from: 0, to: BEAT.eight - 0.05, at: [0, 0], size: 116 },
  { lines: ['8일 뒤', '[경찰]이 왔다'], from: BEAT.eight - 0.05, to: 4.25, at: [BEAT.eight - 0.05, BEAT.eight - 0.05], size: 116 },
  { lines: ['AI 답이', '마음에 안 든다고'], from: 4.25, to: BEAT.bomb - 0.6, at: [4.25, 4.25 + 1.27], size: 108 },
  { lines: ['‘본사를 찾아가', '[폭파]하겠다’'], from: BEAT.bomb - 0.6, to: CHAIN_FROM, at: [BEAT.bomb - 0.6, BEAT.bomb - 0.05], size: 108 },
  { lines: ['AI 회사는 그 글을', '[FBI]에 넘겼다'], from: CHAIN_FROM, to: BEAT.korea - 0.3, at: [CHAIN_FROM, BEAT.fbi - 0.05], size: 100 },
  { lines: ['FBI는', '[한국 경찰]에 알렸다'], from: BEAT.korea - 0.3, to: CHAIN_TO, at: [BEAT.korea - 0.3, BEAT.korea - 0.05], size: 104 },
  { lines: ['8일 뒤 오전', '경찰이 그의 집으로'], from: CHAIN_TO, to: BEAT.swat - 0.1, at: [CHAIN_TO, 13.05 + 1.03], size: 104 },
  { lines: ['[특공대]까지', '대기했다'], from: BEAT.swat - 0.1, to: 16.7, at: [BEAT.swat - 0.1, BEAT.swat - 0.1], size: 116 },
  { lines: ['위험한 건', '없었다'], from: 16.7, to: BEAT.joke - 0.45, at: [16.7, 16.7], size: 116 },
  { lines: ['‘화가 나서', '[장난]으로’'], from: BEAT.joke - 0.45, to: BEAT.punish - 0.1, at: [BEAT.joke - 0.45, BEAT.joke - 0.05], size: 116 },
  { lines: ['처벌할 수 있는지', '경찰이 [검토 중]'], from: BEAT.punish - 0.1, to: CARD_FROM, at: [BEAT.punish - 0.1, 16.7 + 3.92], size: 104 },
  { lines: ['화나면 AI한테 막 쓰는', '[친구]에게 보내 두세요'], from: SHARE_FROM, to: END_FROM, at: [SHARE_FROM, SHARE_FROM], size: 100 },
];

// 세 곳(반전 칸) — 말 박자에 맞춰 하나씩 서고, 그 사이 선을 따라 점이 내려간다
export const CHAIN = [
  { name: '미국 AI 회사', note: '메시지와 사용자 정보를 넘김', at: CHAIN_FROM + 0.15 },
  { name: '미국 FBI', note: '국제 공조로 알림', at: BEAT.fbi },
  { name: '한국 경찰청', note: '', at: BEAT.korea },
];

// 저장 카드 — 큰 두 줄과 석 줄(캡션 · 고정 댓글과 같은 말)
export const CARD = {
  head: ['AI 대화창은', '[일기장]이 아니다'],
  title: 'AI 대화창에 쓰지 않을 것 셋',
  rows: ['위협하는 말, 장난이라도', '다른 사람의 개인정보', '비밀번호와 카드 번호'],
};

// 효과음 — 말머리와 겹치지 않게(바탕 소리는 넣지 않는다 — 합성 잡음 금지)
export const SOUNDS: { t: number; src: string; vol: number }[] = [
  { t: 4.23, src: 'sfx/swish.wav', vol: 0.18 }, // 밤 장면으로 넘어감
  { t: BEAT.bomb - 0.02, src: 'sfx/thud.wav', vol: 0.24 }, // 「폭파」
  { t: BEAT.fbi - 0.02, src: 'sfx/pop.wav', vol: 0.14 }, // FBI가 섬
  { t: BEAT.korea - 0.02, src: 'sfx/pop.wav', vol: 0.14 }, // 한국 경찰청이 섬
  { t: BEAT.swat - 0.02, src: 'sfx/thud.wav', vol: 0.2 }, // 「특공대」
  { t: CARD_FROM + 0.02, src: 'sfx/swish.wav', vol: 0.16 }, // 저장 카드
];

// 배경음 — 보유곡 SHIFT구독판_BuildingMomentum 4~36초(public/bgm.wav로 잘라 둠), 목소리 아래로 낮게 깔고 끝 0.9초만 닫는다
export const BGM = { t: [0, 0.3, TOTAL - 0.9, TOTAL], v: [0.13, 0.2, 0.2, 0] };

// 한 장면 심사용(말 없이): 훅 4.25초 → 세 곳 반전
export const SCENE_DUR = 6.0;
