// synkbrief B63 「통장엔 23원, 판사에게 낸 잔고증명서엔 9억」 시간표(초). 축 ② 실제 사건.
// 근거: 법률신문 2026-02-11 · 헤럴드경제 2026-02-10 · 데일리안 2026-02-11 — 27살 남성이 2025년 8~10월 AI로 의사 면허증(합격증) · 가상화폐 기록 ·
//   잔고증명서를 꾸며 약 3억 2천만 원을 받음, 구속영장 심사에 「9억 400여만 원」 잔고증명서를 내 영장 기각, 검찰 보완수사로 은행 조회 · 계좌 추적에서
//   위조와 실제 잔액 23원을 밝혀 구속기소(부산지검 동부지청).
// 뼈대(오마주 원본 N8oPIeujQsI · 같은분야): 0.8초 훅 → 4.2초 반전 → 19.3초 「방법은 하나」 → 39.1초 가족에게 공유. 우리 편은 「9억 증명서 · 23원 통장(결과 먼저)
//   → AI로 꾸민 면허증 · 코인 → 영장 심사 · 기각 → 은행 조회 · 가짜(반전) → 23원 · 구속 → 저장 카드 → 증명서 다시 · 공유 → 고정 엔딩」.
// 사람 얼굴은 나오지 않는다(손 · 서류 · 휴대폰으로만 재연). 은행 이름 · 로고는 화면에 쓰지 않는다.
export const FPS = 30;

export const VO: { id: string; t: number }[] = [
  { id: 'N1', t: 0.15 }, // 통장엔 23원뿐인데, 판사에게 9억짜리 잔고증명서를 냈어요.(3.78)
  { id: 'N2', t: 4.25 }, // 20대 남성이 AI로 의사 면허증과 코인 기록을 꾸며, 투자금을 받아 챙겼죠.(4.05)
  { id: 'N3', t: 8.6 }, // 구속영장 심사에서 AI로 만든 잔고증명서를 냈고, 영장은 기각됐어요.(4.45)
  { id: 'N4', t: 13.35 }, // 그런데 검찰이 은행에 확인해 보니, 증명서는 가짜였어요.(3.03) — 반전
  { id: 'N5', t: 16.65 }, // 실제 잔액은 23원. 그는 결국 구속된 채 재판에 넘겨졌어요.(3.63)
  { id: 'N6', t: 20.6 }, // 누가 증명서를 보여 주면, 받은 파일 말고 발급한 은행에서 직접 확인하세요.(4.21)
  { id: 'N7', t: 25.1 }, // 돈 불려 주겠다는 지인이 있는 친구에게, 바로 보내 두세요.(3.05)
];

export const BEAT = {
  nine: 0.15 + 2.177, // 「9억짜리」
  coin: 4.25 + 1.914, // 「코인」
  reject: 8.6 + 3.39, // 「영장은 기각됐어요」
  check: 13.35 + 0.756, // 「은행에」
  fake: 13.35 + 2.374, // 「가짜였어요」
  real23: 16.65 + 0.662, // 「23원」
  jail: 16.65 + 2.017, // 「구속된」
};

export const CARD_FROM = 20.6; // 저장 카드
export const SHARE_FROM = 25.1; // 증명서 · 23원 다시 · 공유 한마디(끝 3초에 가장 센 장면)
export const END_FROM = 28.6; // 고정 엔딩 2.2초(lib/Ending.tsx)
export const TOTAL = 30.8;

export type Cut = { a: number; b: number; vid: string; from: number; k: number; y: number; x?: number; push?: number; shadeH?: number; rate?: number; zoomAt?: number; zoomTo?: number; zoomO?: string };
export const CUTS: Cut[] = [
  { a: 0, b: 4.25, vid: 'o_cert', from: 0, k: 1, y: 0, push: 0.08, shadeH: 700, zoomAt: BEAT.nine, zoomTo: 1.07, zoomO: '100% 68%' }, // 훅 — 9억 증명서를 미는 손 · 옆 휴대폰 23원(결과 먼저)
  { a: 4.25, b: 8.6, vid: 'o_meet', from: 0, k: 1, y: 300, push: 0.06, shadeH: 760 }, // 카페, 코인 그래프 휴대폰과 의사 면허증 · 망설이는 손
  { a: 8.6, b: 13.35, vid: 'o_judge', from: 0, k: 1, y: 320, push: 0.06, shadeH: 760 }, // 판사의 손이 증명서를 내려놓음
  { a: 13.35, b: 16.65, vid: 'o_check', from: 0, k: 1, y: 420, push: 0.08, shadeH: 760, zoomAt: BEAT.fake, zoomTo: 1.3, zoomO: '100% 8%' }, // 반전 — 조회 화면에 빨간 줄
  { a: 16.65, b: CARD_FROM, vid: 'o_cuff', from: 0, k: 1, y: 300, push: 0.05, shadeH: 760 }, // 수갑 찬 손목
  { a: SHARE_FROM, b: END_FROM, vid: 'o_cert', from: 2.5, rate: 0.4, k: 1.08, x: -86, y: -100, push: 0.05, shadeH: 700, zoomO: '100% 60%' }, // 끝 3초 — 증명서 · 23원을 더 크게 다시
];

// 위 작은 줄 — 칸마다 무엇인지 밝힌다(재연 · 출처)
export type Tag = { a: number; b: number; head: string; tail: string };
export const TAGS: Tag[] = [
  { a: 0, b: 4.25, head: 'AI 재연', tail: '2026년 2월 보도된 실제 사건' },
  { a: 4.25, b: 8.6, head: 'AI 재연', tail: '2025년 8~10월, 피해 약 3억 2천만 원' },
  { a: 8.6, b: 13.35, head: 'AI 재연', tail: '경찰이 구속영장 신청, 법원 심사' },
  { a: 13.35, b: 16.65, head: 'AI 재연', tail: '은행 누리집에 증명서 번호로 진위 조회' },
  { a: 16.65, b: BEAT.jail - 0.15, head: '출처', tail: '법률신문, 헤럴드경제, 데일리안' },
  { a: BEAT.jail - 0.15, b: CARD_FROM, head: 'AI 재연', tail: '검찰이 영장을 다시 받아 구속' }, // 이해 시험 r1 GPT 「기각됐다더니 왜 수갑」
  { a: SHARE_FROM, b: END_FROM, head: 'AI 재연', tail: '2026년 2월 보도된 실제 사건' },
];

// 큰 글 = 말. at = 줄마다 뜨는 초(첫 줄은 구성 첫 프레임부터). [ ] = 버터 글자(화면마다 한 곳)
export type Line = { lines: string[]; from: number; to: number; at: number[]; size: number };
export const LINES: Line[] = [
  { lines: ['통장엔', '[23원]뿐인데'], from: 0, to: BEAT.nine - 0.4, at: [0, 0], size: 116 },
  { lines: ['판사에게 낸 증명서', '잔액 [9억]'], from: BEAT.nine - 0.4, to: 4.25, at: [BEAT.nine - 0.4, BEAT.nine - 0.05], size: 112 },
  { lines: ['20대 남성이 AI로', '의사 면허증과'], from: 4.25, to: BEAT.coin - 0.1, at: [4.25, 4.25 + 0.5], size: 104 },
  { lines: ['[코인 기록]까지 꾸며', '투자금을 받았다'], from: BEAT.coin - 0.1, to: 8.6, at: [BEAT.coin - 0.1, 4.25 + 2.85], size: 104 },
  { lines: ['구속영장 심사에서', '판사에게 낸 증명서'], from: 8.6, to: BEAT.reject - 0.1, at: [8.6, 8.6 + 1.1], size: 108 },
  { lines: ['영장은', '[기각]됐다'], from: BEAT.reject - 0.1, to: 13.35, at: [BEAT.reject - 0.1, BEAT.reject + 0.3], size: 116 },
  { lines: ['그런데 검찰이', '은행에 번호를 조회하니'], from: 13.35, to: BEAT.fake - 0.1, at: [13.35, BEAT.check - 0.05], size: 108 },
  { lines: ['증명서는', '[가짜]였다'], from: BEAT.fake - 0.1, to: 16.65, at: [BEAT.fake - 0.1, BEAT.fake - 0.1], size: 116 },
  { lines: ['실제 잔액', '[23원]'], from: 16.65, to: BEAT.jail - 0.15, at: [16.65, BEAT.real23 - 0.05], size: 116 },
  { lines: ['결국 구속된 채', '재판에 넘겨졌다'], from: BEAT.jail - 0.15, to: CARD_FROM, at: [BEAT.jail - 0.15, 16.65 + 2.55], size: 108 },
  { lines: ['돈 불려 준다는 지인 있는', '[친구]에게 보내 두세요'], from: SHARE_FROM, to: END_FROM, at: [SHARE_FROM, SHARE_FROM + 1.35], size: 100 },
];

// 저장 카드 — 큰 두 줄과 석 줄(캡션 · 고정 댓글과 같은 말)
export const CARD = {
  head: ['받은 증명서는', '[은행]에서 확인'],
  title: '누가 잔고증명서를 보여 주면',
  rows: ['받은 파일만 믿지 않기', '발급한 은행에서 진짜인지 확인', '내 앞에서 새로 떼어 달라기'],
};

// 효과음 — 말머리와 겹치지 않게(바탕 소리는 넣지 않는다 — 합성 잡음 금지)
export const SOUNDS: { t: number; src: string; vol: number }[] = [
  { t: BEAT.nine - 0.42, src: 'sfx/thud.wav', vol: 0.2 }, // 「9억」 증명서로 당김
  { t: 4.23, src: 'sfx/swish.wav', vol: 0.18 }, // 카페로 넘어감
  { t: 8.58, src: 'sfx/swish.wav', vol: 0.16 }, // 법원으로
  { t: BEAT.reject - 0.12, src: 'sfx/thud.wav', vol: 0.22 }, // 「기각」
  { t: BEAT.fake - 0.12, src: 'sfx/thud.wav', vol: 0.26 }, // 「가짜」 — 반전
  { t: BEAT.real23 - 0.07, src: 'sfx/pop.wav', vol: 0.14 }, // 23원
  { t: CARD_FROM + 0.02, src: 'sfx/swish.wav', vol: 0.16 }, // 저장 카드
];

// 배경음 — public/bgm.wav(편 폴더 기획.md 「배경음」), 목소리 아래로 낮게 깔고 끝 0.9초만 닫는다
export const BGM = { t: [0, 0.3, TOTAL - 0.9, TOTAL], v: [0.13, 0.2, 0.2, 0] };

// 한 장면 심사용(말 없이): 훅 4.25초 → 카페
export const SCENE_DUR = 6.0;
