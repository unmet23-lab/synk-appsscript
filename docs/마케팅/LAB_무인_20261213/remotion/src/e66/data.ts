// LAB 영어 E66 「무인」(새벽 2시 텅 빈 라면 가게 → 「저기요~?」 → CCTV가 돎 → 무인 → 기계가 끓여 줌 → 꾸벅 → CCTV가 마주 꾸벅)
import type { 말풍선말 } from './말풍선';

export const FPS = 30;
export const fr = (s: number) => Math.round(s * FPS);

export type Cut = {
  at: number;
  len: number;
  vid: string;
  from?: number; // 샷 안에서 시작할 초
  rate?: number;
  zoom: number;
  ox: number;
  oy: number;
  크기: '넓게' | '가깝게' | '아주 가깝게';
  일: string;
  간판?: { x: number; y: number; 크기: number; 돌림: number; 켜짐?: number; 흐림?: number }; // 빈 나무 간판에 얹는 「무인」(샷 좌표 1080×1920)
};

// 3초 샷은 2.85초까지만 쓴다(Flow 끝 2프레임 잘림).
export const CUTS: Cut[] = [
  { at: 0.0, len: 2.2, vid: 's1.mp4', zoom: 1.02, ox: 50, oy: 60, 크기: '넓게', 일: '새벽 골목 라면 가게 앞, 배를 웅크린 몽글' },
  { at: 2.2, len: 1.6, vid: 's2.mp4', from: 0.3, zoom: 1.12, ox: 28, oy: 85, 크기: '가깝게', 일: '빈 가게에 들어와 「저기요~?」' },
  { at: 3.8, len: 1.8, vid: 's3.mp4', from: 0.2, zoom: 1.08, ox: 50, oy: 55, 크기: '아주 가깝게', 일: '더 크게 「저기요~!!」 — 메아리만' },
  { at: 5.6, len: 2, vid: 's4.mp4', from: 0.7, zoom: 1.1, ox: 72, oy: 88, 크기: '넓게', 일: 'CCTV가 몽글 쪽으로 돈다, 몽글 얼어붙음' },
  { at: 7.6, len: 2.3, vid: 's5.mp4', zoom: 1.03, ox: 60, oy: 30, 크기: '가깝게', 일: 'CCTV 옆 간판을 올려다봄 — 「무인」 카드', 간판: { x: 612, y: 770, 크기: 118, 돌림: -5, 켜짐: 0.05 } },
  { at: 9.9, len: 2.2, vid: 's6.mp4', from: 0.65, zoom: 1.03, ox: 60, oy: 55, 크기: '가깝게', 일: '「아~」 알아채고 키오스크 단추를 몸으로 톡', 간판: { x: 588, y: 845, 크기: 112, 돌림: 0 } },
  { at: 12.1, len: 2.2, vid: 's7.mp4', zoom: 1.03, ox: 45, oy: 55, 크기: '아주 가깝게', 일: '반전 — 기계가 혼자 물을 붓고 끓임' },
  { at: 14.3, len: 2.6, vid: 's8.mp4', zoom: 1.02, ox: 50, oy: 55, 크기: '넓게', 일: '배우는 말 — 기계에 꾸벅 「감사합니다!」', 간판: { x: 657, y: 830, 크기: 100, 돌림: 0 } },
  { at: 16.9, len: 2.0, vid: 's9.mp4', zoom: 1.03, ox: 55, oy: 45, 크기: '가깝게', 일: '끝 새 사건 — CCTV가 마주 꾸벅' },
  { at: 18.9, len: 2.9, vid: 's10.mp4', zoom: 1.03, ox: 50, oy: 60, 크기: '아주 가깝게', 일: '몽글이 올려다보며 작게 「…저기요?」' },
];

export const FILM = 21.8; // 12-14 15시: 끝 칸 2.4 → 2.9초(끝 화면 2.5초 이상 · 끝 다시 보기 글 1.2초 넘게)
export const SCENE_FROM = 2.2;
export const SCENE_TO = 7.6;

// 목소리(초 · 파일 · 길이)
export const VO: [number, string, number][] = [
  [2.5, 'm2', 0.58],
  [4.0, 'm3', 0.62],
  [7.85, 'm5', 0.48],
  [14.75, 'm8', 0.92],
  [19.3, 'm10', 0.64],
];

export const SFX: [number, string, number][] = [
  [0.35, 'squish.wav', 0.3],
  [1.2, 'squish.wav', 0.25],
  [2.2, 'dingdong.wav', 0.2],
  [4.85, 'whoosh.wav', 0.12],
  [5.65, 'stretch.wav', 0.25],
  [6.6, 'sting.wav', 0.18],
  [7.7, 'paper.wav', 0.22],
  [11.7, 'beep.wav', 0.3],
  [12.15, 'pour.wav', 0.35],
  [13.2, 'glug.wav', 0.3],
  [13.8, 'plop.wav', 0.25],
  [15.3, 'tick.wav', 0.2],
  [16.95, 'stretch.wav', 0.25],
  [17.7, 'click.wav', 0.3],
  [19, 'sparkle.wav', 0.18],
];

export const HEAD = {
  at: 0,
  to: 2.2,
  top: 250,
  eyebrow: '2AM IN KOREA',
  title: ['The shop is open…', 'but where is everyone?'],
};

// 5칸 카드 — 「무인」 · 읽기 · 뜻 먼저, 0.8초 뒤 쓰임 줄
export const CARD = {
  at: 8.3,
  to: 10.45,
  둘째: 8.6,
  ko: '무인',
  read: 'mu-in',
  mean: 'means NO STAFF',
  use: ['You serve yourself.', 'Many stay open all night.'],
};

// 끝 1초 작은 다시 보기
export const RECAP = { at: 20.3, to: 21.8, ko: '무인', mean: 'means no staff' };

// 화면 글 — 한 칸은 중괄호 한 겹 한 줄로 두어야 플로우영상 점검이 at · to를 잰다
export const SAYS: 말풍선말[] = [
  { at: 2.4, to: 3.75, speaker: 'Mongle', accent: '#60A5FA', ko: '저기요~?', read: 'jeo-gi-yo', mean: 'Excuse me~?', 꼬리: '아래', 꼬리x: 250, x: 470, 위로: 420 },
  { at: 3.95, to: 5.55, speaker: 'Mongle', accent: '#60A5FA', ko: '저기요~!!', mean: 'EXCUSE ME~!!', 꼬리: '아래', 꼬리x: 540, x: 540, 위로: 760 },
  { key: '무인', at: 7.75, to: 9.9, pill: 'Read the sign', accent: '#0A9A66', ko: '무인…?', read: 'mu-in', mean: 'No staff…?', 꼬리: '아래', 꼬리x: 300, x: 520, 위로: 20 },
  { key: '감사합니다', at: 14.3, to: 16.9, pill: 'Say this', accent: '#0A9A66', ko: '감사합니다!', read: 'gam-sa-ham-ni-da!', mean: 'Thank you!', 꼬리: '아래', 꼬리x: 640, x: 520, 위로: 205 },
  { at: 19.2, to: 21.8, speaker: 'Mongle', accent: '#60A5FA', ko: '…저기요?', mean: '…Excuse me?', 꼬리: '아래', 꼬리x: 540, x: 540, 위로: 725 },
];

// 짧은 영어 안내 — 이해 시험 둘(sonnet · haiku)이 똑같이 짚은 네 칸(CCTV · 키오스크 · 조리기 · 끝 인사)
export const NOTES: { at: number; to: number; text: string; 왼쪽?: boolean }[] = [
  { at: 5.7, to: 7.55, text: "It’s watching me…?!" },
  { at: 10.5, to: 12.05, text: 'Pay at the kiosk' },
  { at: 12.15, to: 14.25, text: 'The machine cooks it!', 왼쪽: true },
  { at: 16.95, to: 18.85, text: 'The CCTV bowed back?!' },
];

export const COVER = {
  still: 'still/s9.jpg',
  top: 250,
  eyebrow: '2AM IN KOREA',
  title: ['Nobody’s working?', '무인'],
  sub: ['mu-in means no staff'],
};
