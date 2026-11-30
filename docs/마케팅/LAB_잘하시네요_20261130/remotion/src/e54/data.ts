// LAB 영어 E54 「한국어 잘하시네요!」(11-30 15시 회차 · 12-03 21:00 뉴욕 @synklabusa) — 편 전체를 영상으로(제작 절차 lab-whole-video), 짜임은 「더 먹어」처럼(lab-video-story):
// 칸 10개 · 넓게 · 가깝게 · 아주 가깝게 · 쌓임 셋(첫날 공항 기립 박수 「한국어 잘하시네요!」 → 6개월 포장마차 「어디서 배웠어요?」 → 2년 카페 「'을' 말고 '를'」)
// → 반전(박수 대신 덤덤한 교정에 몽글이 감동) → 끝 새 사건(이제 몽글이 새 여행객의 「안녕하세요!」에 「와~ 한국어 잘하시네요!」).
// 샷은 Flow Omni 1.2 Flash로 구운 720×1280 영상(public/vid — git 밖)이고, 글 · 소리는 그 위에 얹는다. 화면 글은 한국어 + 읽기 + 영어 뜻.
import type { 말풍선말 } from './말풍선';

export const FPS = 30;
export const fr = (s: number) => Math.round(s * FPS);

export type Cut = { at: number; len: number; vid: string; from?: number; zoom?: number; ox?: number; oy?: number; shake?: number; rate?: number; 크기: '넓게' | '가깝게' | '아주 가깝게'; 일: string };
export const CUTS: Cut[] = [
  { at: 0, len: 2.3, vid: 'a1.mp4', from: 0.1, 크기: '가깝게', 일: '첫날 공항 입국 심사대 — 몽글 높이에서, 작은 가방 옆의 몽글이 꾸벅 「안녕하세요!」(장면 심사 v1 답 4 · 첫 컷 v1로 가까운 칸)' },
  { at: 2.3, len: 2.0, vid: 'a2.mp4', from: 0.75, shake: 2.6, 크기: '넓게', 일: '심사관 어깨 너머 — 가만히 있던 줄 선 여행객 전체가 손잡이를 놓고 기립 박수(쌓임 1)' },
  { at: 4.3, len: 2.6, vid: 'a3.mp4', from: 0.1, 크기: '가깝게', 일: '박수 치며 활짝 「한국어 잘하시네요!」 하는 심사관(배우는 말 첫 번)' },
  // 12-01 이해 시험 v3(sonnet 「6초대 반복 구간에서 약간 지루」 · GPT 「7.2초 같은 칭찬 반복이라 넘김」) — 한 구도 4.8초를 둘로 나눠 천천히 한 번 더는 심사관 얼굴로 당긴다.
  // a3z = 같은 시작 그림의 둘째 판(a3_b) 뒷부분. 말풍선(아래 끝 y 470)을 피하려고 위쪽(oy 20%)을 축으로 당겨 얼굴이 아래로 내려온다
  { at: 6.9, len: 2.2, vid: 'a3z.mp4', from: 2.6, zoom: 1.4, ox: 64, oy: 20, 크기: '아주 가깝게', 일: '심사관 얼굴 — 두 손을 모으고 천천히 「잘하시네요~」(배우는 말 둘째 번)' },
  // 12-01 장면 심사 v1 · v2 답 3 · 4 「칭찬을 들은 몽글의 반응 얼굴」 — 우쭐한 몽글 위로 Beginner 알약이 떨어진다(칭찬이 클수록 초급)
  { at: 9.1, len: 1.5, vid: 'a4.mp4', from: 0, rate: 0.92, 크기: '가깝게', 일: '칭찬에 우쭐해진 몽글 「헤헤…」 — 그 얼굴 위로 단계 알약 Beginner' },
  { at: 10.6, len: 2.7, vid: 'b1.mp4', from: 0.2, 크기: '넓게', 일: '자리가 바뀜 — 6개월 뒤 밤 포장마차, 몽글이 자신 있게 주문' },
  { at: 13.3, len: 2.6, vid: 'b2.mp4', from: 0, 크기: '아주 가깝게', 일: '아주머니가 몸을 내밀며 「어디서 배웠어요?」(쌓임 2) · 알약 Intermediate' },
  { at: 15.9, len: 2.6, vid: 'c1.mp4', from: 0.3, 크기: '가깝게', 일: '자리가 바뀜 — 2년 뒤 카페, 몽글이 친구에게 신나게 「어제 친구을 만났어요~」' },
  { at: 18.5, len: 3.2, vid: 'c2.mp4', from: 0.15, rate: 0.88, shake: 19.7, 크기: '아주 가깝게', 일: '반전 — 박수 대신 친구가 커피를 든 채 덤덤하게 「\'을\' 말고 \'를\'.」' },
  { at: 21.7, len: 2.8, vid: 'c3.mp4', from: 0.2, 크기: '가깝게', 일: '몽글 눈에 기쁨의 눈물 「고마워…!」 · 알약 Advanced' },
  // d1 셋째 판(d1_c)은 2.0~2.5초에 몽글 옆구리가 팔처럼 솟는다 — 앞 1.5초만 쓰고 몽글의 환호는 다음 두 사람 칸에서 받는다
  { at: 24.5, len: 1.5, vid: 'd1.mp4', from: 0, 크기: '넓게', 일: '끝 새 사건 — 새 여행객이 계산대에 「안녕하세요!」, 의자의 몽글이 늘었다 줄었다 · 친구는 덤덤' },
  { at: 26, len: 4.0, vid: 'd2.mp4', from: 0, 크기: '가깝게', 일: '몽글이 들썩이며 「와~ 한국어 잘하시네요!」 → 끝 3초 — 천천히 고개를 돌리는 덤덤한 친구, 끝 줄' },
];
export const FILM = 30;
export const SCENE_FROM = 0.8; // 한 장면 먼저(장면 심사) — 꾸벅 「안녕하세요!」 → 입국 줄 기립 박수 → 박수 치며 「한국어 잘하시네요!」
export const SCENE_TO = 6.8;

// 목소리(초 · 파일) — public/vo. 몽글 소진 · 심사관 범수 · 아주머니 미선 · 친구 일레븐 Taehyung · 새 여행객 혜리
export const VO: [number, string, number?][] = [
  [0.9, 'm1'], // 안녕하세요!
  [4.6, 'o1'], // 한국어, 잘하시네요!(배우는 말 첫 번)
  [7.2, 'o1b'], // 잘하시네요~(천천히 — 둘째 번)
  [9.25, 'm0'], // 헤헤…(우쭐)
  [11.45, 'm2'], // 떡볶이랑 어묵 주세요!
  [13.5, 'g1'], // 어디서 배웠어요?
  [16.75, 'm3'], // 어제 친구을 만났어요~
  [19.7, 'f1'], // 을 말고, 를.
  [22.4, 'm4'], // 고마워…!
  [24.65, 't1'], // 안녕하세요!(새 여행객)
  [25.9, 'm5'], // 와~ 한국어 잘하시네요!
];
export const SFX: [number, string, number][] = [
  [0.85, 'bow.wav', 0.35], // 꾸벅
  [2.55, 'applause.wav', 0.5], // 입국 줄 기립 박수
  [9.4, 'level.wav', 0.3], // 알약 Beginner
  [14.35, 'level.wav', 0.3], // 알약 Intermediate
  [19.65, 'tok.wav', 0.4], // 조용한 교정 — 박수 없음
  [22.05, 'sparkle.wav', 0.3], // 감동
  [23.35, 'level.wav', 0.34], // 알약 Advanced
  [25, 'hops.wav', 0.25], // 몽글이 의자에서 들썩
  [26.05, 'hops.wav', 0.22], // 두 사람 칸에서 또 들썩
  [27.55, 'pop.wav', 0.3], // 끝 줄
];
export const AMB: [number, number, string, number][] = []; // 11-27 결정 「바탕 소리는 실제 녹음만」 — 합성 바탕 없음

// 화면 글 — 한국어 크게 · 읽기(로마자) · 영어 뜻. 맞음틀림 있음(고침 줄만).
export const SAYS: 말풍선말[] = [
  { at: 0.85, to: 2.3, ko: ['안녕하세요!'], read: 'an-nyeong-ha-se-yo!', mean: 'Hello!', x: 470, y: 1240, 꼬리x: 440, 크기: 86 },
  { key: '한국어 잘하시네요', at: 4.45, to: 9.1, ko: ['한국어 잘하시네요!'], read: 'han-gu-geo jal-ha-si-ne-yo', mean: 'Your Korean is so good!', x: 560, y: 470, 꼬리x: 620, 크기: 92 },
  { at: 11.45, to: 13.3, ko: ['떡볶이랑 어묵 주세요!'], mean: 'Tteokbokki and fish cake, please!', x: 400, y: 1040, 꼬리x: 250, 크기: 76, 뜻크기: 52 },
  { at: 13.45, to: 15.9, ko: ['어디서 배웠어요?'], read: 'eo-di-seo bae-wo-sseo-yo?', mean: 'Where did you learn Korean?!', x: 540, y: 440, 꼬리x: 520, 크기: 86, 뜻크기: 54 }, // 12-01 올리기 전 검사 「오른쪽 단추 자리 952px」 — 뜻을 줄였다
  { at: 16.75, to: 18.5, ko: ['어제 친구을 만났어요~'], mean: 'I met a friend yesterday~', x: 400, y: 1150, 꼬리x: 300, 크기: 76, 뜻크기: 56 },
  { at: 19.7, to: 21.7, ko: ["'을' 말고 '를'."], mean: 'Not eul — reul.\n(after a vowel → reul)', x: 640, y: 560, 꼬리x: 660, 크기: 80, 뜻크기: 52 }, // 12-01 미학 맹검(GPT) 「앞머리를 덮는다」 — 위로 올리고 줄였다 · 올리기 전 검사 「오른쪽 단추 자리 947px」 — 왼쪽으로
  { at: 22.4, to: 24.5, ko: ['고마워…!'], read: 'go-ma-wo…!', mean: 'Thank you…!', x: 540, y: 800, 꼬리x: 540, 크기: 86 },
  { at: 24.6, to: 25.75, ko: ['안녕하세요!'], mean: 'Hello!', x: 330, y: 840, 꼬리x: 300, 크기: 76 },
  { at: 25.9, to: 27.5, ko: ['와~ 한국어 잘하시네요!'], mean: 'Your Korean is so good!', x: 420, y: 1180, 꼬리x: 300, 크기: 76, 뜻크기: 56 },
];
// 위 한 줄 — 자리가 바뀌는 칸(교훈 L05)
export const TOPS: { at: number; to: number; l1: string; l2?: string }[] = [
  { at: 0.0, to: 2.3, l1: 'Day 1 in Korea' },
  { at: 10.6, to: 13.3, l1: '6 months later' },
  { at: 15.9, to: 18.5, l1: '2 years later' },
];
// 단계 알약 — 무엇을 재는지(내 한국어 실력)를 이름에 적고 3칸 셈을 붙인다(교훈 L11). y = 알약 윗변
export const LEVELS: { at: number; to: number; n: 1 | 2 | 3; t: string; y: number }[] = [
  { at: 9.35, to: 10.6, n: 1, t: 'Beginner', y: 300 },
  { at: 14.3, to: 15.9, n: 2, t: 'Intermediate', y: 1240 },
  { at: 23.3, to: 24.5, n: 3, t: 'Advanced', y: 270 },
];
// 고침 줄 — 틀린 말 빨강 ✗ 줄 그음 → 맞는 말 초록 ✓(제작 절차 「맞는 말과 틀린 말」).
// 12-01 화면글검사: 맞는 말은 2.5초 넘게, 새 글 사이는 0.83초 넘게 — 맞는 말을 몽글 칸(c3)까지 이어 띄운다(1240이면 몽글 얼굴 아래 몸만 가린다)
export const FIX = { at: 20.6, okAt: 21.5, to: 24.2, y: 1240, ng: ['친구', '을'], ok: ['친구', '를'] };
// 끝 줄 — 두 말을 한 판에(가장 센 장면 위, 제작 절차 「끝 3초」). 줄 사이 0.8초(교훈 P12).
// 12-01 이해 시험 v3 — 셋 가운데 둘이 「잘하시네요 = Beginner」의 뜻을 몰랐다. 단계 알약과 같은 머리 「YOUR KOREAN LEVEL」을 단다
export const END = { at: 27.55, to: FILM, head: 'YOUR KOREAN LEVEL', rows: [['잘하시네요!', 'Beginner'], ["'을' 말고 '를'", 'Advanced']] as [string, string][] };
