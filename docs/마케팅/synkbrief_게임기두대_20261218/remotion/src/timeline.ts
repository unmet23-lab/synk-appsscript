// synkbrief B102 「휴대폰 화면 하나 보여 줬을 뿐인데 — 게임기 두 대」 시간표(초). 축 ② 실제 사건.
// 근거: 야후 뉴스 KFOR 전재 2026-12-05 — 2026-11-13 미국 오클라호마 웨더퍼드의 한 대형 마트, 23살 여성이 PS5 한 대와 스위치 한 대(1,168달러)를 집어 든 뒤
//   계산 없이 고객 서비스 창구에서 배송 기사 앱 화면을 보여 주고 걸어 나감. 아무도 주문하지 않았고 그녀는 배송 기사가 아니었음(경찰).
//   손실 방지 직원들은 「앱이 AI로 만든 것 같다」고 경찰에 말함(판단). 같은 날 엘크시티에서 체포, 차에서 포장 그대로인 전자 제품 여럿, grand larceny 혐의.
// 뼈대(오마주 원본 5VXgYaa3iUw · 같은분야): 0초 훅 → 57.6초(36%) 반전 → 136초(86%) 차 안 물건 → 152.1초 끝. 우리 편은
//   「폰 체크 · 엄지 · 계산 안 한 상자(결과 먼저, 1.5초 체크에 금) → 상자를 챙김 → 들고 나감 → 아무도 주문 안 함(반전) → AI 가짜 앱 같다(직원 판단)
//   → 같은 날 체포 · 차 안 상자 → 저장 카드 → 우리 화면에서 주문 번호 · 공유 → 고정 엔딩」.
// 사람 얼굴은 나오지 않는다(손 · 몸통 · 뒷모습으로만 재연). 마트 · 앱 이름과 로고는 화면에 쓰지 않는다.
export const FPS = 30;

export const VO: { id: string; t: number }[] = [
  { id: 'N1', t: 0.15 }, // 휴대폰 화면 하나 보여 주고, 게임기 두 대를 그냥 들고 나갔어요.(3.20)
  { id: 'N2', t: 3.6 }, // 미국의 한 마트 창구에서, 배달 기사 앱 화면을 내밀었죠.(2.97)
  { id: 'N3', t: 6.8 }, // 1,168달러어치를 계산도 안 했는데, 직원은 가짜인 줄 모르고 그냥 보내 줬어요.(4.25)
  { id: 'N4', t: 11.3 }, // 그런데 그 주문, 아무도 한 적이 없었어요.(2.27) — 반전
  { id: 'N5', t: 13.85 }, // 마트 직원들은 그 앱 화면이 AI로 만든 가짜 같다고 봤어요.(3.23)
  { id: 'N6', t: 17.35 }, // 그날 바로 붙잡혔는데, 차에선 뜯지 않은 상자가 여럿 나왔죠.(3.17)
  { id: 'N7', t: 20.8 }, // 손님 폰 화면 말고, 우리 화면에서 주문 번호로 확인하세요.(3.14)
  { id: 'N8', t: 24.25 }, // 카운터에서 일하는 가족에게 보내 주세요.(1.91)
];

export const BEAT = {
  crack: 1.1, // 첫 2초 안 — 체크 화면에 금(r1 GPT 무음 「작음」 → 앞당기고 굵게)
  two: 0.15 + 1.87, // 「두 대」
  dollar: 6.8 + 0.05, // 「1,168달러어치」
  free: 6.8 + 1.21, // 「계산도 안 했는데」
  nobody: 11.3 + 1.17, // 「아무도」 — 반전
  ai: 13.85 + 1.6, // 「AI로」
  caught: 17.35 + 0.47, // 「붙잡혔는데」
  boxes: 17.35 + 2.12, // 「상자가」
  ours: 20.8 + 1.4, // 「우리 화면에서」
};

export const CARD_FROM = 20.8; // 저장 카드(말 7)
export const SHARE_FROM = 24.25; // 키패드 장면 · 「우리 화면에서 주문 번호」를 크게 다시 · 공유 한마디(끝 3초)
export const END_FROM = 26.6; // 고정 엔딩 2.2초(lib/Ending.tsx)
export const TOTAL = 28.8;

export type Cut = { a: number; b: number; vid: string; from: number; k: number; y: number; x?: number; push?: number; shadeH?: number; rate?: number; zoomAt?: number; zoomTo?: number; zoomO?: string };
export const CUTS: Cut[] = [
  { a: 0, b: 3.6, vid: 'o_counter2', from: 0, k: 1, y: 230, push: 0.06, shadeH: 640, zoomAt: BEAT.two, zoomTo: 1.06, zoomO: '50% 62%' }, // 훅 — 폰 체크 · 엄지 · 계산 안 한 상자, 1.5초 금
  { a: 3.6, b: 6.8, vid: 'o_counter', from: 0.6, k: 1, y: 160, push: 0.05, shadeH: 760 }, // 엄지를 내리고 폰을 거두고 상자를 챙김
  { a: 6.8, b: 11.3, vid: 'o_exit', from: 0, k: 1, y: 200, push: 0.05, shadeH: 760 }, // 상자를 안고 자동문으로
  { a: 11.3, b: 13.85, vid: 'o_lookup', from: 0, k: 1, y: 260, push: 0.06, shadeH: 760, zoomAt: BEAT.nobody, zoomTo: 1.18, zoomO: '78% 25%' }, // 반전 — 빈 조회 화면
  { a: 13.85, b: 17.35, vid: 'o_counter2', from: 0.5, k: 1.35, x: -190, y: -160, push: 0.06, shadeH: 760 }, // 폰 체크를 크게 — 「AI로」에 금이 번진다
  { a: 17.35, b: CARD_FROM, vid: 'o_car', from: 0, k: 1, y: 220, push: 0.05, shadeH: 760 }, // 차 뒷좌석의 상자들
  { a: SHARE_FROM, b: END_FROM, vid: 'o_counter2', from: 1.5, k: 1.35, x: -190, y: -160, push: 0.06, shadeH: 760 }, // 끝 3초 — 금 간 체크 화면을 크게 다시(r1 haiku · GPT 「흐지부지」)
];

// 화면 금 — 그 칸 안의 초(시작 · 다 퍼짐)와 중심
export const CRACKS: { a: number; b: number; at: number; cx: number; cy: number; scale: number }[] = [
  { a: 0, b: 3.6, at: BEAT.crack, cx: 600, cy: 1260, scale: 1 },
  { a: 13.85, b: 17.35, at: BEAT.ai, cx: 640, cy: 1080, scale: 1.4 },
  { a: SHARE_FROM, b: END_FROM, at: SHARE_FROM - 0.4, cx: 640, cy: 1240, scale: 1.05 }, // 금이 큰 글을 가로지르지 않게
];

// 위 작은 줄 — 칸마다 무엇인지 밝힌다(재연 · 출처)
export type Tag = { a: number; b: number; head: string; tail: string };
export const TAGS: Tag[] = [
  { a: 0, b: 3.6, head: 'AI 재연 장면', tail: '2026년 11월 미국 실제 사건' },
  { a: 3.6, b: 6.8, head: 'AI 재연 장면', tail: '20대 여성, 계산하지 않은 게임기' },
  { a: 6.8, b: 11.3, head: 'AI 재연 장면', tail: 'PS5 한 대와 스위치 한 대' },
  { a: 11.3, b: 13.85, head: '경찰 조사', tail: '주문한 사람도, 배달 기사도 없었다' },
  { a: 13.85, b: 17.35, head: '직원들의 판단', tail: 'AI로 만든 앱으로 보인다' },
  { a: 17.35, b: CARD_FROM, head: '출처', tail: '미국 KFOR 보도(2026년 12월)' },
  { a: SHARE_FROM, b: END_FROM, head: 'AI 재연 장면', tail: '2026년 11월 미국 실제 사건' },
];

// 큰 글 = 말. at = 줄마다 뜨는 초(첫 줄은 구성 첫 프레임부터). [ ] = 버터 글자(화면마다 한 곳)
export type Line = { lines: string[]; from: number; to: number; at: number[]; size: number };
export const LINES: Line[] = [
  { lines: ['휴대폰 화면 하나로'], from: 0, to: BEAT.crack, at: [0], size: 112 },
  { lines: ['가짜 폰 화면 하나로', '게임기 [두 대]'], from: BEAT.crack, to: 3.6, at: [BEAT.crack, BEAT.crack + 0.25], size: 112 }, // r1 sonnet · GPT 「금이 왜 가나」
  { lines: ['마트 창구에서', '[배달 기사 앱] 화면을'], from: 3.6, to: 6.8, at: [3.6, 3.6 + 1.3], size: 108 },
  { lines: ['[1,168달러]어치', '계산도 안 하고'], from: 6.8, to: 6.8 + 2.25, at: [6.8, BEAT.free - 0.05], size: 112 },
  { lines: ['직원은 모르고', '그냥 보내 줬다'], from: 6.8 + 2.25, to: 11.3, at: [6.8 + 2.25, 6.8 + 3.55], size: 112 },
  { lines: ['나중에 확인해 보니', '[아무도] 주문 안 했다'], from: 11.3, to: 13.85, at: [11.3, BEAT.nobody - 0.05], size: 108 }, // r1 sonnet · GPT 「왜 다시 창구에서 조회하나」
  { lines: ['그 앱 화면은', '[AI로 만든] 가짜 같다'], from: 13.85, to: 17.35, at: [13.85, BEAT.ai - 0.05], size: 104 },
  { lines: ['그날 바로 [체포]', '차에선 새 상자 여럿'], from: 17.35, to: CARD_FROM, at: [17.35, BEAT.boxes - 0.05], size: 108 },
  { lines: ['폰 화면 말고', '[주문 번호]로 확인'], from: SHARE_FROM, to: SHARE_FROM + 1.05, at: [SHARE_FROM, SHARE_FROM], size: 112 },
  { lines: ['카운터에서 일하는', '[가족]에게 보내 주세요'], from: SHARE_FROM + 1.05, to: END_FROM, at: [SHARE_FROM + 1.05, SHARE_FROM + 1.05], size: 104 },
];

// 저장 카드 — 큰 두 줄과 석 줄(캡션 · 고정 댓글과 같은 말)
export const CARD = {
  head: ['손님 폰 화면 말고', '[우리 화면]에서 확인'],
  title: '창구에서 손님이 폰 화면을 보여 주면',
  rows: ['우리 화면에 주문 번호 넣기', '이름과 주문 물건 맞춰 보기', '안 맞으면 내주지 말고 책임자 부르기'],
};

// 효과음 — 말머리와 겹치지 않게(바탕 소리는 넣지 않는다 — 합성 잡음 금지)
export const SOUNDS: { t: number; src: string; vol: number }[] = [
  { t: BEAT.crack - 0.03, src: 'sfx/thud.wav', vol: 0.22 }, // 체크에 금
  { t: 3.58, src: 'sfx/swish.wav', vol: 0.16 }, // 상자 챙김으로
  { t: 6.78, src: 'sfx/swish.wav', vol: 0.16 }, // 자동문으로
  { t: BEAT.nobody - 0.1, src: 'sfx/thud.wav', vol: 0.26 }, // 「아무도」 — 반전
  { t: BEAT.ai - 0.05, src: 'sfx/thud.wav', vol: 0.2 }, // 금이 번짐
  { t: BEAT.caught - 0.05, src: 'sfx/pop.wav', vol: 0.14 }, // 체포
  { t: CARD_FROM + 0.02, src: 'sfx/swish.wav', vol: 0.16 }, // 저장 카드
  { t: SHARE_FROM + 0.02, src: 'sfx/pop.wav', vol: 0.12 }, // 끝 장면
];

// 배경음 — public/bgm.wav(시티팝_147 30~61초, 빈 마디 없는 27~104초 구간 안), 목소리 아래로 낮게 깔고 끝 0.9초만 닫는다
export const BGM = { t: [0, 0.3, TOTAL - 0.9, TOTAL], v: [0.12, 0.18, 0.18, 0] };

// 한 장면 심사용(말 없이): 훅 3.6초 → 상자 챙김
export const SCENE_DUR = 6.0;
