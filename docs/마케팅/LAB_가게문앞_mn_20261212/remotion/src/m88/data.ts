// LAB 몽골 M88 「가게 문 앞 세 마디」(준비 중 문 앞에서 눈사람이 된 몽글 → 세 마디 → 다음 날 다섯 시 정각)
import type { 말풍선말 } from './말풍선';

export const FPS = 30;
export const fr = (s: number) => Math.round(s * FPS);

export type Cut = {
  at: number;
  len: number;
  vid: string;
  rate?: number;
  zoom: number;
  ox: number;
  oy: number;
  크기: '넓게' | '가깝게' | '아주 가깝게';
  일: string;
};
export type Chip = { at: number; to: number; t: string; bg: string; line: string; ink: string };
export type Answer = { at: number; to: number; t: string };

// 3초 샷은 2.85초 · 4초 샷은 3.85초까지만 쓴다(Flow 끝 2프레임 잘림) — 그보다 긴 칸은 rate로 늦춘다.
// zoom · ox · oy는 몽글 눈과 말하는 사람 얼굴이 아래 말풍선(y 1120~1402)을 비키는 자리다.
export const CUTS: Cut[] = [
  { at: 0.0, len: 2.8, vid: 's1.mp4', zoom: 1.02, ox: 45, oy: 40, 크기: '넓게', 일: '눈 쌓인 오후 세 시 식당 문 앞, 눈사람이 된 몽글과 유리문 너머 놀란 사장님' },
  { at: 2.8, len: 2.9, vid: 's2.mp4', rate: 0.95, zoom: 1.02, ox: 50, oy: 40, 크기: '넓게', 일: '놀란 사장님이 문을 연다' },
  { at: 5.7, len: 2.9, vid: 's3.mp4', rate: 0.95, zoom: 1.08, ox: 45, oy: 100, 크기: '가깝게', 일: '한국 친구가 눈을 털어 주며 세 마디를 알려 준다' },
  { at: 8.6, len: 3.9, vid: 's4.mp4', rate: 0.95, zoom: 1.06, ox: 45, oy: 60, 크기: '넓게', 일: '배우는 말 ① 지금 식사 돼요?' },
  { at: 12.5, len: 3.5, vid: 's5.mp4', zoom: 1.05, ox: 40, oy: 30, 크기: '가깝게', 일: '배우는 말 ② 몇 시에 열어요? — 사장님이 다섯 손가락을 편다' },
  { at: 16.0, len: 3.8, vid: 's6.mp4', zoom: 1.03, ox: 45, oy: 30, 크기: '넓게', 일: '배우는 말 ③ 몇 시까지 해요?' },
  { at: 19.8, len: 2.8, vid: 's7.mp4', zoom: 1.05, ox: 40, oy: 30, 크기: '넓게', 일: '다음 날 오후 네 시 오십팔 분, 핫팩을 챙겨 온 몽글' },
  { at: 22.6, len: 2.9, vid: 's8.mp4', rate: 0.95, zoom: 1.12, ox: 45, oy: 30, 크기: '가깝게', 일: '다섯 시 정각, 김 나는 국그릇을 들고 맞는 사장님' },
];

export const FILM = 25.5;
export const SCENE_FROM = 0;
export const SCENE_TO = 5.7;

// 목소리(초 · 파일 · 길이) — 길이는 배경 음악을 낮추는 구간에 쓴다. 목소리를 다시 구우면 길이도 고친다
export const VO: [number, string, number][] = [
  [1.2, 'm1', 1.1],
  [3.1, 'o2', 2.13],
  [6.0, 'f3', 2.16],
  [8.9, 'm4', 1.18],
  [12.7, 'm5', 1.35],
  [14.4, 'o5', 0.71],
  [16.2, 'm6', 1.24],
  [17.8, 'o6', 1.06],
  [20.6, 'm7', 1.71],
  [22.8, 'o8', 2.39],
];

export const SFX: [number, string, number][] = [
  [0.15, 'plop.wav', 0.25],
  [2.85, 'door.wav', 0.35],
  [3.1, 'sting.wav', 0.22],
  [5.9, 'pop.wav', 0.28],
  [6.3, 'sparkle.wav', 0.22],
  [8.7, 'dingdong.wav', 0.26],
  [9.2, 'boing.wav', 0.22],
  [12.6, 'dingdong.wav', 0.26],
  [14.35, 'pop.wav', 0.25],
  [16.1, 'dingdong.wav', 0.26],
  [17.75, 'pop.wav', 0.25],
  [20.2, 'boing.wav', 0.24],
  [20.7, 'sparkle.wav', 0.22],
  [22.65, 'door.wav', 0.34],
  [23.1, 'tada.wav', 0.24],
];

export const HEAD = {
  at: 0,
  to: 2.4,
  top: 256,
  eyebrow: '한국 식당 문 앞 · Солонгос хоолны газар',
  title: ['Хаалганы өмнө хэлэх 3 үг', '«Брэйк тайм»-д гацахгүйн тулд!'],
  badge: '준비 중  15:00 ~ 17:00',
};

export const CHIPS: Chip[] = [
  { at: 2.8, to: 19.8, t: '준비 중 · 15:00 ~ 17:00', bg: 'rgba(74,42,20,0.94)', line: '#F59E0B', ink: '#FFE7BF' },
  { at: 19.8, to: 22.6, t: 'Маргааш · 16:58', bg: '#F6C765', line: '#8A4B12', ink: '#3A1F0C' },
  { at: 22.6, to: 25.5, t: '영업 중 · 17:00 ~ 22:00', bg: '#1F7A4D', line: '#D9F2C4', ink: '#FFFFFF' },
];

export const ANSWERS: Answer[] = [
  { at: 14.3, to: 15.9, t: '사장님 · 다섯 시요! (17:00)' },
  { at: 17.7, to: 19.7, t: '사장님 · 밤 열 시까지요! (22:00)' },
];

// 화면 글 — 한 칸은 중괄호 한 겹 한 줄로 두어야 플로우영상 점검이 at · to를 잰다
export const SAYS: 말풍선말[] = [
  { at: 1.2, to: 2.75, speaker: '몽글', accent: '#60A5FA', ko: '곧 열리겠지…', mean: 'Удахгүй нээгдэх байх даа…', 꼬리: '아래', 꼬리x: 330, x: 400 },
  { at: 3.0, to: 5.65, speaker: '사장님', accent: '#E11D48', ko: '어머, 지금 브레이크 타임이에요.', mean: 'Өө, одоо завсарлагааны цаг шүү!', 꼬리: '위', 꼬리x: 640 },
  { at: 5.9, to: 8.55, speaker: '한국 친구', accent: '#D97706', ko: '문 앞에선 이 세 마디를 물어봐!', mean: 'Хаалганы өмнө энэ 3 үгийг асуугаарай!', 꼬리: '위', 꼬리x: 720 },
  { key: '지금 식사 돼요', at: 8.6, to: 12.5, pill: '1 / 3', accent: '#F59E0B', ko: '지금 식사 돼요?', read: 'жигым шикса двэё?', mean: 'Одоо хоол идэж болох уу?', 꼬리: '아래', 꼬리x: 350 },
  { key: '몇 시에 열어요', at: 12.5, to: 16.0, pill: '2 / 3', accent: '#F59E0B', ko: '몇 시에 열어요?', read: 'мёт щиэ ёрөё?', mean: 'Хэдэн цагт нээх вэ?', 꼬리: '아래', 꼬리x: 340 },
  { key: '몇 시까지 해요', at: 16.0, to: 19.8, pill: '3 / 3', accent: '#F59E0B', ko: '몇 시까지 해요?', read: 'мёт щиккажи хэё?', mean: 'Хэд хүртэл ажиллах вэ?', 꼬리: '아래', 꼬리x: 340 },
  { at: 20.7, to: 22.55, speaker: '몽글', accent: '#F59E0B', ko: '다섯 시 딱 맞춰 왔어요!', mean: 'Яг 5 цагт тааруулж ирлээ!', 꼬리: '아래', 꼬리x: 350, 위로: 40 },
  { at: 22.6, to: 25.45, speaker: '사장님', accent: '#10B981', ko: '어서 와요! 오늘은 눈사람 안 됐네~', mean: 'Тавтай морил! Цасан хүн болоогүй байна~', 꼬리: '위', 꼬리x: 800 },
];

export const COVER = {
  still: 'still/s1.jpg',
  top: 260,
  eyebrow: '한국 식당 문 앞 · SYNK LAB',
  title: ['Хаалганы өмнө', 'хэлэх 3 үг'],
  sub: ['지금 식사 돼요? · 몇 시에 열어요?', '몇 시까지 해요?'],
};
