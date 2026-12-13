// LAB 몽골 M91 「시장에서 세 마디」(시간순 8컷 · 25.9초: 「사장님~!」에 시장 상인들이 한꺼번에 돌아보고, 「많이 파세요!」에 붕어빵 하나를 더 받는다)
import type { 말풍선말 } from './말풍선';

export const FPS = 30;
export const fr = (s: number) => Math.round(s * FPS);

export type Cut = {
  at: number;
  len: number;
  vid: string;
  rate?: number;
  from?: number; // 클립 안에서 시작할 초 — 한 클립을 두 컷으로 나눌 때 뒤 컷에 쓴다
  zoom: number;
  ox: number;
  oy: number;
  dy?: number; // 천천히 다가가는 움직임의 세로 중심(%) — 안 적으면 oy
  drift?: number; // 천천히 다가가는 정도(기본 0.04)
  크기: '넓게' | '가깝게' | '아주 가깝게';
  일: string;
};
export type Chip = { at: number; to: number; t: string; bg: string; line: string; ink: string };
export type Answer = { at: number; to: number; t: string };

// s3은 입이 없는 앞 2.45초를 0.7배로 늘려 3.5초 칸을 채운다. s8은 재촬영한 깨끗한 4K 판 한 컷(3.3초)이다.
export const CUTS: Cut[] = [
  { at: 0.0, len: 3.0, vid: 's1.mp4', zoom: 1.15, ox: 50, oy: 100, dy: 55, drift: 0.015, 크기: '넓게', 일: '저기요… — 눈 오는 시장 붕어빵 수레 앞에서 작게 부르는 몽글' },
  { at: 3.0, len: 2.8, vid: 's2.mp4', zoom: 1.2, ox: 30, oy: 100, dy: 55, drift: 0.015, 크기: '가깝게', 일: '친구가 몽글에게 귓속말로 알려 준다' },
  { at: 5.8, len: 3.5, vid: 's3.mp4', rate: 0.7, zoom: 1.12, ox: 30, oy: 80, drift: 0.02, 크기: '아주 가깝게', 일: '배우는 말 ① 사장님~! — 용기 낸 몽글' },
  { at: 9.3, len: 3.2, vid: 's4.mp4', zoom: 1.06, ox: 40, oy: 0, dy: 40, drift: 0.015, 크기: '넓게', 일: '골목 양쪽 상인 12명이 한꺼번에 돌아본다' },
  { at: 12.5, len: 3.7, vid: 's5.mp4', zoom: 1.25, ox: 20, oy: 100, dy: 60, drift: 0.015, 크기: '가깝게', 일: '배우는 말 ② 이거 얼마예요? — 붕어빵 수레 앞 가격 묻기' },
  { at: 16.2, len: 2.9, vid: 's6.mp4', zoom: 1.3, ox: 60, oy: 100, dy: 60, drift: 0.015, 크기: '가깝게', 일: '사장님이 종이봉투를 건넨다' },
  { at: 19.1, len: 3.5, vid: 's7.mp4', zoom: 1.36, ox: 50, oy: 100, drift: 0.015, 크기: '가깝게', 일: '배우는 말 ③ 많이 파세요! — 손 흔드는 작별 인사' },
  { at: 22.6, len: 3.3, vid: 's8.mp4', zoom: 1.22, ox: 50, oy: 100, dy: 55, drift: 0.02, 크기: '가깝게', 일: '보너스 붕어빵 — 사장님이 집게로 봉투에 하나 더 넣어 준다' },
];

export const FILM = 25.9;
export const SCENE_FROM = 9.3;
export const SCENE_TO = 12.5;

// 목소리(초 · 파일 · 길이 · 빠르기) — 길이는 public/vo/vo.json의 dur이며 배경 음악을 낮추는 구간에 쓴다. 목소리를 다시 구우면 길이도 고친다
export const VO: [at: number, file: string, len: number, rate?: number][] = [
  [0.35, 'm1', 0.72],
  [3.25, 'f2', 1.46],
  [6.1, 'm3', 0.76],
  [9.55, 'v4', 1.34],
  [12.75, 'm5', 1.05],
  [14.1, 'v5', 1.15],
  [16.45, 'v6', 1.04],
  [19.4, 'm7', 1.02],
  [22.9, 'v8', 1.41],
];

export const SFX: [number, string, number][] = [
  [0.15, 'dingdong.wav', 0.24],
  [3.1, 'pop.wav', 0.22],
  [5.9, 'dingdong.wav', 0.25],
  [9.35, 'boing.wav', 0.28],
  [12.6, 'dingdong.wav', 0.25],
  [14.05, 'pop.wav', 0.22],
  [16.35, 'paper.wav', 0.24],
  [19.2, 'dingdong.wav', 0.25],
  [22.75, 'sparkle.wav', 0.26],
  [24.4, 'tada.wav', 0.18],
];

export const HEAD = {
  at: 0,
  to: 2.95,
  top: 274,
  eyebrow: '한국 전통시장 · Солонгосын зах',
  title: ['Зах дээр хэрэг болох', '3 хэллэг'],
};

export const CHIPS: Chip[] = [
  { at: 3.0, to: 16.2, t: '전통시장 · Уламжлалт зах', bg: '#FFFBF2', line: '#B45309', ink: '#451A03' },
  { at: 16.2, to: 25.85, t: '붕어빵 가게 · Загасан боовны лангуу', bg: '#FEF3C7', line: '#D97706', ink: '#451A03' },
];

// 가격을 물은 뒤 돌아온 사장님 답
export const ANSWERS: Answer[] = [
  { at: 13.85, to: 16.15, t: '사장님 · 3개 2천 원! (3 нь 2,000 вон!)' },
];

// 화면 글 — 한 칸은 중괄호 한 겹 한 줄로 두어야 플로우영상 점검이 at · to를 잰다
export const SAYS: 말풍선말[] = [
  { at: 0.0, to: 2.95, speaker: '몽글', accent: '#D97706', ko: '저기요…', mean: 'Уучлаарай…', 꼬리: '위', 꼬리x: 272 },
  { at: 3.0, to: 5.75, speaker: '친구', accent: '#15803D', ko: '시장에선 크게 불러야 해!', mean: 'Зах дээр чанга дуудах хэрэгтэй!', 꼬리: '위', 꼬리x: 390 },
  { key: '사장님', at: 5.8, to: 9.3, pill: '1 / 3', accent: '#B45309', ko: '사장님~!', read: 'сажан-ним~!', mean: 'Даргаа! (лангууны эзэн ээ)', 꼬리: '위', 꼬리x: 382 },
  { at: 9.3, to: 12.45, speaker: '시장 상인들', accent: '#DC2626', ko: '네?! 부르셨어요?!', mean: 'Ээ~?! Намайг дуудсан уу?!', 꼬리: '위', 꼬리x: 480, x: 400 },
  { key: '이거 얼마예요', at: 12.5, to: 16.2, pill: '2 / 3', accent: '#B45309', ko: '이거 얼마예요?', read: 'игө өлмаеё?', mean: 'Энэ хэд вэ?', 꼬리: '위', 꼬리x: 300, x: 660 },
  { at: 16.2, to: 19.05, speaker: '사장님', accent: '#D97706', ko: '따뜻할 때 드세요~', mean: 'Халуун дээр нь идээрэй~', 꼬리: '위', 꼬리x: 760 },
  { key: '많이 파세요', at: 19.1, to: 22.6, pill: '3 / 3', accent: '#B45309', ko: '많이 파세요!', read: 'мани пасэё!', mean: 'Наймаа тань сайн байг!', 꼬리: '위', 꼬리x: 300 },
  { at: 22.6, to: 25.85, speaker: '사장님', accent: '#E11D48', ko: '하나 더 줄게~', mean: 'Нэгийг нэмээд өгье~', 꼬리: '위', 꼬리x: 780 },
];

// 표지 — 골목 양쪽 상인들이 돌아보는 s4 정지 그림, 글은 위 카드에만
export const COVER = {
  still: 'still/s4.jpg',
  zoom: 1.0,
  ox: 50,
  oy: 100,
  top: 274,
  eyebrow: '한국 전통시장 · SYNK LAB',
  title: ['Зах дээр хэрэг болох', '3 хэллэг'],
  sub: ['사장님~! · 이거 얼마예요?', '많이 파세요!'],
};
