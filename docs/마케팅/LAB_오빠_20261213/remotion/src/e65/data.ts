// LAB 영어 E65 「오빠」(카페 할아버지 사장님께 「오빠~」 → 돌로 굳음 → 「사장님!」 → 아내의 「오빠~」 → 둘 다 돌)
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
};

// 3초 샷은 2.85초 · 4초 샷은 3.85초까지만 쓴다(Flow 끝 2프레임 잘림) — 넘는 칸은 rate로 늦춘다.
export const CUTS: Cut[] = [
  { at: 0.0, len: 2.3, vid: 's1.mp4', rate: 0.55, zoom: 1.02, ox: 50, oy: 40, 크기: '넓게', 일: '카운터 앞 몽글이 K-드라마 말투로 「오빠~」 주문' },
  { at: 2.3, len: 2.1, vid: 's2.mp4', zoom: 1.04, ox: 45, oy: 30, 크기: '가깝게', 일: '할아버지가 붓던 자세 그대로 돌로 굳음' },
  { at: 4.4, len: 2.0, vid: 's3.mp4', zoom: 1.03, ox: 30, oy: 50, 크기: '아주 가깝게', 일: '몽글이 올려다보며 다시 「오빠…?」, 돌 콧수염 조각' },
  { at: 6.4, len: 2.2, vid: 's4.mp4', rate: 0.9, zoom: 1.02, ox: 60, oy: 35, 크기: '넓게', 일: '계산대 뒤에서 할머니가 귓속말' },
  { at: 8.6, len: 2.1, vid: 's4.mp4', from: 1.98, rate: 0.88, zoom: 1.22, ox: 60, oy: 30, 크기: '가깝게', 일: '「오빠 ✗ → 사장님 ✓」 카드' },
  { at: 10.7, len: 2.5, vid: 's5.mp4', zoom: 1.04, ox: 50, oy: 35, 크기: '가깝게', 일: '배우는 말 「사장님!」 — 돌이 풀리고 다시 붓는 할아버지' },
  { at: 13.2, len: 2.2, vid: 's6.mp4', zoom: 1.02, ox: 50, oy: 35, 크기: '넓게', 일: '반전 — 할머니 「오빠~ 나도 한 잔!」, 붉어지는 할아버지' },
  { at: 15.4, len: 1.3, vid: 's7.mp4', zoom: 1.02, ox: 50, oy: 50, 크기: '아주 가깝게', 일: '몽글 눈이 휘둥그레 — 그럼 나도?' },
  { at: 16.7, len: 2.0, vid: 's8.mp4', zoom: 1.03, ox: 50, oy: 50, 크기: '가깝게', 일: '몽글이 따라 달콤하게 「오빠~?」' },
  { at: 18.7, len: 3.0, vid: 's9.mp4', zoom: 1.02, ox: 50, oy: 40, 크기: '넓게', 일: '끝 새 사건 — 할아버지 · 할머니 둘 다 돌, 몽글 「…사장님?」' },
];

export const FILM = 21.7;
export const SCENE_FROM = 0;
export const SCENE_TO = 6.4;

// 돌로 굳는 순간 — 흰 번쩍임 · 짧은 흔들림
export const FREEZE = [2.3, 18.7];
// 돌이 풀리는 순간 — 돌가루
export const THAW = 10.7;

// 목소리(초 · 파일 · 길이)
export const VO: [number, string, number][] = [
  [0.35, 'm1', 1.74],
  [4.75, 'm3', 0.56],
  [6.8, 'g4', 1.12],
  [11.0, 'm6', 1.86],
  [13.5, 'g7', 1.33],
  [17.0, 'm9', 0.52],
  [19.6, 'm10', 0.72],
];

export const SFX: [number, string, number][] = [
  [0.05, 'dingdong.wav', 0.2],
  [2.3, 'thunk.wav', 0.5],
  [2.32, 'sting.wav', 0.22],
  [5.4, 'click.wav', 0.35],
  [6.5, 'pop.wav', 0.3],
  [8.65, 'paper.wav', 0.25],
  [10.72, 'flop.wav', 0.4],
  [10.9, 'sparkle.wav', 0.25],
  [13.6, 'sparkle.wav', 0.22],
  [15.45, 'boing.wav', 0.25],
  [18.7, 'thunk.wav', 0.5],
  [18.95, 'thunk.wav', 0.42],
  [19.0, 'sting.wav', 0.2],
];

export const HEAD = {
  at: 0,
  to: 2.25,
  top: 250,
  eyebrow: '● K-DRAMA KOREAN',
  title: ['Korean I learned', 'from K-dramas:'],
};

// 5칸 카드 — 오빠 ✗ 먼저, 0.8초 뒤 사장님 ✓
export const CARD = {
  at: 8.6,
  to: 11.4,
  둘째: 8.85,
  wrong: { ko: '오빠', mean: 'for a boyfriend, husband or big bro' },
  right: { ko: '사장님', mean: 'for a shop owner (boss)' },
};

// 끝 1초 작은 다시 보기
export const RECAP = { at: 20.7, to: 21.7 };

// 화면 글 — 한 칸은 중괄호 한 겹 한 줄로 두어야 플로우영상 점검이 at · to를 잰다
export const SAYS: 말풍선말[] = [
  { at: 0.3, to: 2.25, speaker: 'Mongle', accent: '#60A5FA', ko: '오빠~ 아메리카노 하나요!', mean: 'Oppa~ one Americano, please!', 꼬리: '아래', 꼬리x: 170, x: 470, 위로: 240 },
  { at: 4.7, to: 6.35, speaker: 'Mongle', accent: '#60A5FA', ko: '오빠…?', mean: 'Oppa…?', 꼬리: '아래', 꼬리x: 240, x: 330, 위로: 170 },
  { at: 6.7, to: 8.55, speaker: 'His wife', accent: '#E879A6', ko: '사장님이라고 해!', mean: 'Call him 사장님 (boss)!', 꼬리: '위', 꼬리x: 760, 위로: 190 },
  { key: '사장님', at: 11.0, to: 13.15, pill: 'Say this', accent: '#0A9A66', ko: '사장님! 아메리카노 하나요!', read: 'sa-jang-nim!', mean: 'Boss! One Americano, please!', 꼬리: '아래', 꼬리x: 200, 위로: 230 },
  { at: 13.5, to: 15.35, speaker: 'His wife', accent: '#E879A6', ko: '오빠~ 나도 한 잔!', mean: 'Oppa~ one for me too!', 꼬리: '위', 꼬리x: 700, 위로: 220 },
  { at: 17.0, to: 18.65, speaker: 'Mongle', accent: '#60A5FA', ko: '오빠~?', mean: 'Oppa~?', 꼬리: '위', 꼬리x: 540, x: 540 },
  { at: 19.5, to: 21.7, speaker: 'Mongle', accent: '#60A5FA', ko: '…사장님?', mean: '…Boss?', 꼬리: '아래', 꼬리x: 520, x: 520 },
];

export const COVER = {
  still: 'still/s2.jpg',
  top: 250,
  eyebrow: '● K-DRAMA KOREAN',
  title: ["Don't call him", '오빠'],
  sub: ['call him 사장님'],
};

// 굳음 표시(12-13 이해 시험 셋 모두 「왜 회색이 됐나」를 몰라서 넣음) — 두 번 굳을 때 위쪽 작은 알약
export const FROZEN = [
  { at: 2.45, to: 4.4, text: 'frozen in shock 🫢' },
  { at: 18.85, to: 20.6, text: 'frozen again 🫢' },
];
