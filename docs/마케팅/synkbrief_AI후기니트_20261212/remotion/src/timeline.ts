// synkbrief B97 「실착 사진인 줄 알았는데 AI — 받아 보니 사진과 다른 옷」 시간표(초). 축 ② 실제 사건.
// 근거: 쿠키뉴스 2026-12-01 — 온라인 쇼핑몰에서 옷을 산 34세 여성이 주름과 세부 디자인이 모델 착용 사진과 달라 상세페이지를 다시 보고 AI 이미지임을 알아챔.
//   공정위 · 한국소비자원 「소비자 AI 역량 진단」 보도자료 2026-11-30(19~69세 2,000명) — AI 생성 광고 · 후기 · 추천 오인으로 구매 후 불만 · 피해 25.7%(중앙일보 12-01 「4명 중 1명꼴」).
// 뼈대(오마주 원본 nYsfyZBjOIg · 같은분야): 0~3.2초 사건 장면 훅 → 4.6초 「AI 가짜일 수 있다」 반전 → 수법 → 「눈으로는 못 가린다」 → 지키는 법 → 33.7초 가족에게 보내는 끝 카드.
//   우리 편은 「휴대폰 속 꽈배기 가디건 · 손에 든 밋밋한 가디건(훅) → 상세페이지 사진, 「AI」(반전) → 사진과 받은 옷 나란히(주름 · 단추) → 택배 뜯기(실제 사례) → 넷 가운데 하나(4명 중 1명) → 구매자 사진 보기(지키는 법) → 저장 카드 → 고정 엔딩」.
// 사람 얼굴은 나오지 않는다(손 · 옷 · 휴대폰으로만 재연). 사진과 받은 옷의 차이는 재연이라 눈에 보이게 키웠다(기사는 「주름과 세부 디자인이 미묘하게 달랐다」고만 적음 — 말도 그만큼만 한다).
export const FPS = 30;

export const VO: { id: string; t: number }[] = [
  { id: 'N1', t: 0.15 }, // 사진 보고 산 가디건, 받아 보니 사진이랑 달랐어요.(2.99)
  { id: 'N2', t: 3.45 }, // 상세페이지를 다시 보니, 그 착용 사진이 AI로 만든 거였죠.(3.14) — 반전 「AI로」 +2.04
  { id: 'N3', t: 6.8 }, // 주름이랑 세부 디자인이, 사진과 미묘하게 달랐거든요.(3.07) — 12-12 사실 검수: 「단추」는 기사에 없어 빼고 다시 구움
  { id: 'N4', t: 10.4 }, // 12월 기사에 실린, 30대의 실제 사례예요.(2.39)
  { id: 'N5', t: 13.1 }, // AI 광고나 후기를 보고 샀다가 불만이나 피해를 겪은 사람이, 네 명 중 한 명이래요.(4.51)
  { id: 'N6', t: 17.8 }, // 옷은 사기 전에, 구매자가 직접 찍은 사진부터 보세요. AI 생성 표시도 꼭 확인하고요.(5.34)
  { id: 'N7', t: 23.6 }, // 인터넷으로 옷 사는 엄마나 언니에게, 바로 보내 두세요.(2.81) — 공유 한마디 · 저장 카드
];

export const PHOTO_FROM = 3.4; // 상세페이지 착용 사진(재연 — 우리가 구운 그림)
export const SPLIT_FROM = 6.8; // 사진 | 받은 옷 나란히
export const SPLIT_TO = 10.3;
export const STAT_FROM = 13.0; // 넷 가운데 하나
export const STAT_TO = 17.7;
export const AGAIN_FROM = 21.3; // 「AI 생성 표시도」 — 사진 | 받은 옷을 다시
export const CARD_FROM = 23.4; // 저장 카드(석 줄)
export const END_FROM = 27.4; // 고정 엔딩 2.2초(lib/Ending.tsx)
export const TOTAL = 29.6;

export const BEAT = { twist: 3.45 + 2.04, button: 6.8 + 0.52, quarter: 13.1 + 3.42 }; // 「AI로」 쿵 · 「세부」에서 당김 · 「네 명 중」

export type Cut = { a: number; b: number; vid: string; from: number; k: number; y: number; x?: number; push?: number; img?: string; shadeH?: number; rate?: number };
export const CUTS: Cut[] = [
  { a: 0, b: 3.4, vid: 'o_hook', from: 0, k: 1.18, y: 220, x: -120, shadeH: 640, push: 0.06 }, // 훅(올리기 전 검사 「무대가 B64와 같다」 첫 장면 0.100 → 판을 키우고 그늘을 줄여 0.143) — 휴대폰 속 꽈배기 가디건 옆에서 밋밋한 가디건이 흔들린다
  { a: 10.3, b: 13.0, vid: 'o_unbox', from: 0.6, k: 1, y: 140, push: 0.06 }, // 실제 사례 — 택배 봉투에서 꺼낸 가디건
  { a: 17.7, b: 21.3, vid: 'o_check', from: 0, k: 1, y: 140, push: 0.05, rate: 0.58 }, // 지키는 법 — 구매자가 찍은 사진들을 넘겨 본다. 12-13 최종 확인 미흡 「19.9초 눌러 연 사진에서 화면이 어두워짐」 → 0.58배로 느리게 틀어 영상 2.1초(사진을 누르기 전)에서 끝낸다
];

// 위 작은 줄 — 재연 칸(0~13초)은 재연임을 밝히고, 숫자 칸은 출처, 지키는 법 칸은 그 이름(12-13 최종 확인 미흡 「재연 줄이 통계 · 조언 칸에도 남아 네 명 중 한 명이 그 사례 숫자처럼 읽힘」)
export const TAG = { b: '재연', i: '12월 기사에 실린 실제 사례' };
export const TAG_STAT = { b: '출처', i: '공정위 · 한국소비자원 2026 조사' };
export const TAG_TIP = { b: '지키는 법', i: '옷 사기 전에' };

// 큰 글 = 말. at = 줄마다 뜨는 초(첫 줄은 구성 첫 프레임부터). [ ] = 버터 글자(화면마다 한 곳)
export type Line = { lines: string[]; from: number; to: number; at: number[]; size: number };
export const LINES: Line[] = [
  { lines: ['사진 보고 산', '가디건'], from: 0, to: 1.45, at: [0, 0], size: 112 },
  { lines: ['받아 보니', '[사진이랑 달랐어요]'], from: 1.45, to: 3.4, at: [1.45, 1.45], size: 108 },
  { lines: ['상세페이지를', '다시 보니'], from: 3.4, to: BEAT.twist - 0.1, at: [3.4, 3.4], size: 108 },
  { lines: ['그 착용 사진', '[AI]로 만든 거였죠'], from: BEAT.twist - 0.1, to: SPLIT_FROM, at: [BEAT.twist - 0.1, BEAT.twist - 0.1], size: 108 },
  { lines: ['주름이랑', '세부 디자인이'], from: SPLIT_FROM, to: 6.8 + 1.5, at: [SPLIT_FROM, 6.8 + 0.52], size: 108 },
  { lines: ['사진과 미묘하게', '[달랐거든요]'], from: 6.8 + 1.5, to: SPLIT_TO, at: [6.8 + 1.5, 6.8 + 2.3], size: 108 },
  { lines: ['12월 기사에 실린', '30대의 [실제] 사례예요'], from: SPLIT_TO, to: STAT_FROM, at: [SPLIT_TO, 10.4 + 1.04], size: 100 },
  { lines: ['AI 광고 · 후기 보고 샀다가', '불만 · 피해를 겪은 사람'], from: STAT_FROM, to: BEAT.quarter - 0.05, at: [STAT_FROM, 13.1 + 1.92], size: 92 },
  { lines: ['네 명 중', '[한 명]'], from: BEAT.quarter - 0.05, to: STAT_TO, at: [BEAT.quarter - 0.05, BEAT.quarter - 0.05], size: 120 },
  { lines: ['옷은 사기 전에', '[구매자가 찍은 사진]부터'], from: STAT_TO, to: AGAIN_FROM, at: [STAT_TO, 17.8 + 1.28], size: 100 },
  { lines: ['‘AI 생성’ 표시도', '꼭 [확인]하세요'], from: AGAIN_FROM, to: CARD_FROM, at: [AGAIN_FROM, AGAIN_FROM], size: 104 },
];

// 출처 한 줄(숫자 화면 아래)
export const SOURCE = '소비자 AI 역량 진단 · 최근 1년 AI를 써 본 19~69세 2,000명';

// 저장 카드 — 석 줄(캡션 · 고정 댓글과 같은 말)
export const CARD = {
  head: ['인터넷으로 옷 사는', '[엄마 · 언니]에게 보내 두세요'],
  rows: ['구매자가 직접 찍은 사진부터 보기', '‘AI 생성’ 표시 확인하기', '사기 전에 반품 조건 확인하기'],
};

// 효과음 — 말머리와 겹치지 않게(바탕 소리는 넣지 않는다 — 합성 잡음 금지)
export const SOUNDS: { t: number; src: string; vol: number }[] = [
  { t: PHOTO_FROM - 0.02, src: 'sfx/swish.wav', vol: 0.2 }, // 상세페이지 사진으로 넘어감
  { t: BEAT.twist - 0.02, src: 'sfx/thud.wav', vol: 0.26 }, // 반전 — 「AI로」
  { t: BEAT.quarter - 0.02, src: 'sfx/pop.wav', vol: 0.14 }, // 넷 가운데 하나가 밝아짐
  { t: CARD_FROM + 0.02, src: 'sfx/pop.wav', vol: 0.14 }, // 저장 카드
];

// 배경음 — 보유곡 따뜻_118의 30~60초(빈 마디 62.25초 앞), 목소리 아래로 낮게 깔고 끝 0.9초만 닫는다
export const BGM = { t: [0, 0.3, TOTAL - 0.9, TOTAL], v: [0.15, 0.23, 0.23, 0] };

// 한 장면 심사용(말 없이): 훅 2.4초 → 상세페이지 사진 「AI」
export const SCENE_DUR = 5.4;
