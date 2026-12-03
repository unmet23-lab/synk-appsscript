// LAB 영어 E60 「계란 · 달걀」(12-03 07시 회차 · 12-05 21:00 뉴욕 @synklabusa) — 편 전체를 영상으로(제작 절차 lab-whole-video), 짜임은 「더 먹어」처럼(lab-video-story):
// 칸 9개 · 넓게 · 가깝게 · 아주 가깝게 · 쌓임 셋(이름이 둘인 달걀 상자 → 「뭐가 달라?」 → 깨 보니 똑같은 두 알)
// → 풀림(「계란, 달걀, 같은 거야!」) → 반전(까몽이 에그타르트를 들고 와 「에그?! 셋째 이름?!」) → 끝(넋이 나간 몽글 위로 이름표 셋).
// 샷은 Flow Omni 1.2 Flash로 구운 영상(public/vid — git 밖)이고, 글 · 소리는 그 위에 얹는다. 화면 글은 한국어 + 읽기 + 영어 뜻. 화면 글에 이모지를 쓰지 않는다(교훈 P34).
// PULSE 모델만(12-01): 몽글(소진) · 마린(우니) · 까몽(모르). 맞음틀림 없음 — 세 이름이 다 맞는 말이라 ✓ · ✗ · 빨강 · 초록을 쓰지 않는다.
import type { 말풍선말 } from './말풍선';

export const FPS = 30;
export const fr = (s: number) => Math.round(s * FPS);

export type Cut = { at: number; len: number; vid: string; from?: number; zoom?: number; ox?: number; oy?: number; shake?: number; rate?: number; 크기: '넓게' | '가깝게' | '아주 가깝게'; 일: string };
export const CUTS: Cut[] = [
  { at: 0, len: 2.2, vid: 's1.mp4', from: 0, 크기: '넓게', 일: '부엌 조리대 — 마린이 막 내려놓은 똑같은 달걀 상자 둘(이름표 계란 · 달걀) 사이에서 몽글이 번갈아 본다(쌓임 1)' },
  { at: 2.2, len: 1.6, vid: 's2.mp4', from: 0, 크기: '가깝게', 일: '갸우뚱하는 몽글 「뭐가 달라?」(쌓임 2)' },
  { at: 3.8, len: 1.8, vid: 's3.mp4', from: 0.3, 크기: '가깝게', 일: '마린이 양손의 달걀을 팬에 깬다 「깨 볼까?」' },
  { at: 5.6, len: 2.0, vid: 's4.mp4', from: 0, 크기: '아주 가깝게', 일: '팬 속 똑같은 두 알과 팬 가장자리로 눈만 내민 몽글 「똑같아?!」(쌓임 3 · 핵심 그림)' },
  { at: 7.6, len: 4.0, vid: 's5.mp4', from: 0, 크기: '넓게', 일: '마린이 웃으며 알려 준다 「계란, 달걀, 같은 거야!」 → 천천히 「계란, 달걀.」(풀림 · 배우는 말)' },
  { at: 11.6, len: 1.6, vid: 's6.mp4', from: 0, 크기: '가깝게', 일: '뿌듯한 몽글 「아하! 알았어!」' },
  { at: 13.2, len: 2.65, vid: 's7.mp4', from: 0, 크기: '넓게', 일: '까몽이 머리에 에그타르트 하나를 얹고 날아 들어온다 「에그타르트!」' },
  { at: 15.85, len: 1.8, vid: 's8.mp4', from: 0, shake: 16.0, 크기: '아주 가깝게', 일: '반전 — 「에그?! 셋째 이름?!」 기가 막힌 몽글' },
  { at: 17.65, len: 2.6, vid: 's9.mp4', from: 0, 크기: '넓게', 일: '끝 — 두 알 · 납작해진 몽글 · 에그타르트가 한 줄로, 이름표 계란 · 달걀 · 에그가 0.8초 간격으로 붙고 몽글이 넋이 나가 셋을 중얼거린다(핵심 그림이 끝에 다시)' },
];
export const FILM = 20.25; // 12-03 화면 글 검사 — 까몽 말풍선(에그 = English 'egg' 뜻풀이)을 2.5초 넘게 두려고 까몽 칸을 늘리고 끝 칸을 2.6초로
export const SCENE_FROM = 3.8; // 한 장면 먼저(장면 심사) — 마린이 달걀 둘을 깬다 → 똑같은 두 알 앞의 몽글 「똑같아?!」
export const SCENE_TO = 7.6;

// 목소리(초 · 파일) — public/vo. 몽글 소진 · 마린 우니 · 까몽 모르
export const VO: [number, string, number?][] = [
  [0.85, 'm1'], // 계란? 달걀?(12-03 화면 글 검사 — 머리 글 · 이름표(0초)와 0.85초 띄움)
  [2.55, 'm2'], // 뭐가 달라?(첫 목소리가 2.5초에 끝난 뒤)
  [3.85, 'r1'], // 깨 볼까?
  [6.25, 'm3'], // 똑같아?!
  [7.8, 'r2'], // 계란, 달걀, 같은 거야!(배우는 말 첫 번 · tempo 0.95)
  [9.75, 'r2b'], // 계란, 달걀.(둘째 번 · tempo 0.85)
  [11.7, 'm4'], // 아하! 알았어!
  [13.35, 'k1'], // 에그타르트!
  [16.0, 'm5'], // 에그?! 셋째 이름?!
  [17.8, 'm6'], // 계란… 달걀… 에그…
];
export const SFX: [number, string, number][] = [
  [2.3, 'huh.wav', 0.3], // 갸우뚱
  [4.8, 'crack.wav', 0.45], // 달걀 둘을 깸(받은 판 s3_b — 샷 1.3초에 깨지고 1.9초에 팬에 닿는다, 칸은 0.3초부터)
  [4.88, 'crack.wav', 0.4],
  [6.2, 'boing.wav', 0.3], // 똑같아?!
  [11.65, 'sparkle.wav', 0.26], // 알았다
  [13.2, 'flap.wav', 0.35], // 까몽 날갯짓
  [15.95, 'boing.wav', 0.38], // 셋째 이름?!
];
export const AMB: [number, number, string, number][] = []; // 11-27 결정 「바탕 소리는 실제 녹음만」 — 합성 바탕 없음

// 화면 글 — 한국어 크게 · 읽기(로마자) · 영어 뜻. x · y(꼬리 끝) · 꼬리x는 시작 그림을 보고 맞춘다
export const SAYS: 말풍선말[] = [
  { at: 0.85, to: 2.2, ko: ['계란? 달걀?'], read: 'gye-ran? dal-gyal?', mean: 'Egg? ...or egg?', x: 330, y: 1120, 꼬리x: 330, 크기: 90 }, // 몽글 머리 위 빈 벽(마린 610px부터를 비킴)
  { at: 2.55, to: 3.8, ko: ['뭐가 달라?'], read: 'mwo-ga dal-la?', mean: "What's the difference?", x: 540, y: 620, 꼬리x: 600, 크기: 92 }, // 가까운 몽글 — 눈(약 800px)을 비켜 머리 위
  { at: 3.85, to: 5.6, ko: ['깨 볼까?'], read: 'kkae bol-kka?', mean: "Let's crack them!", x: 640, y: 660, 꼬리x: 720, 크기: 92 }, // 마린 헬멧(735px) 위
  { at: 6.25, to: 7.6, ko: ['똑같아?!'], read: 'ttok-ga-ta?!', mean: "They're the SAME?!", x: 470, y: 640, 꼬리x: 300, 크기: 96 }, // 두 알(860px부터)을 비켜 위 — 그 칸에는 몽글뿐
  { key: '계란, 달걀, 같은 거야', at: 7.8, to: 11.6, ko: ['계란 = 달걀'], read: 'gye-ran = dal-gyal', mean: 'Same egg, two names!', x: 560, y: 640, 꼬리x: 740, 크기: 96 },
  { at: 11.7, to: 13.2, ko: ['아하! 알았어!'], read: 'a-ha! a-ra-sseo!', mean: 'Aha! Got it!', x: 540, y: 640, 꼬리x: 540, 크기: 92 }, // 가까운 몽글 — 머리(660px) 위
  { at: 13.35, to: 15.85, ko: ['에그타르트!'], read: 'e-geu-ta-reu-teu!', mean: "Egg tart!\n(에그 = English 'egg')", x: 470, y: 640, 꼬리x: 640, 크기: 92 }, // 까몽 머리 위 에그타르트(약 700px)를 비켜 왼쪽 위. 12-03 이해 시험 sonnet · GPT 「에그도 계란 · 달걀처럼 바꿔 쓰나」 — 빌려 온 말임을 뜻 줄에
  { at: 16.0, to: 17.65, ko: ['에그?! 셋째 이름?!'], read: 'e-geu?! set-jjae i-reum?!', mean: 'EGG?! A THIRD name?!', x: 540, y: 690, 꼬리x: 540, 크기: 80 }, // 아주 가까운 몽글 — 눈(약 870px)을 비켜 머리 위
  { at: 17.75, to: 20.25, ko: ['계란… 달걀… 에그…'], read: 'gye-ran… dal-gyal… e-geu…', mean: 'Egg… egg… egg…', x: 520, y: 1430, 꼬리x: 555, 크기: 68, 뜻크기: 52 }, // 납작한 몽글(약 1410px) 바로 위 — 끝까지 둔다(lab-end-words). 12-03 화면 글 검사 — 끝 이름표 셋 대신 이 말풍선이 세 낱말을 맡는다
];
// 위 한 줄 — 첫 2초 머리 글(무엇을 묻는 편인지)
export const TOPS: { at: number; to: number; l1: string; l2?: string }[] = [{ at: 0.0, to: 2.2, l1: 'Two words for EGG?' }];
// 이름표 — 상자 뚜껑 · 달걀 흰자 위에 스티커처럼 붙는 작은 판(한글 + 읽기). x · y = 판 가운데
export const LABELS: { at: number; to: number; ko: string; read: string; x: number; y: number }[] = [
  { at: 0.0, to: 2.2, ko: '계란', read: 'gye-ran', x: 190, y: 1455 }, // 왼쪽 상자 뚜껑의 빈 이름표 자리
  { at: 0.0, to: 2.2, ko: '달걀', read: 'dal-gyal', x: 590, y: 1455 },
  { at: 5.75, to: 7.6, ko: '계란', read: 'gye-ran', x: 315, y: 1235 }, // 왼쪽 달걀 흰자 아래쪽(노른자는 비킴)
  { at: 5.75, to: 7.6, ko: '달걀', read: 'dal-gyal', x: 785, y: 1235 },
];
// 끝 줄 — 12-03 이해 시험 haiku · GPT 「끝에 낱말을 나란히 정리하는 카드가 방빵팡과 같아 보인다」로 뺐다. 끝은 몽글의 중얼거림 말풍선이 맡는다(lab-end-words)
export const END = { at: FILM, to: FILM, line: '' };
