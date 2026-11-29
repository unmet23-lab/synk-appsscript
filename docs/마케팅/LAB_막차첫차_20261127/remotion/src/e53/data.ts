// LAB 영어 E53 「막차 · 첫차」(11-27 07시 회차 · 12-02 21:00 뉴욕 @synklabusa) — 편 전체를 영상으로(제작 절차 lab-whole-video), 짜임은 「더 먹어」처럼(lab-video-story):
// 칸 11개 · 넓게 · 가깝게 · 아주 가깝게 · 쌓임(계단 → 문 앞 → 닫힌 문 너머로 떠나는 열차) → 막차(배우는 말) → 찜질방 → 번쩍 깸 → 첫차(배우는 말)
// → 반전(문이 열리자 양머리 찜질방 손님 가득) → 끝 새 사건(그 사이에 끼어 함께 조는 몽글).
// 샷은 Flow Omni 1.2 Flash로 구운 720×1280 영상(public/vid — git 밖)이고, 글 · 소리는 그 위에 얹는다. 화면 글은 한국어 + 영어 뜻.
import type { 말풍선말 } from './말풍선';

export const FPS = 30;
export const fr = (s: number) => Math.round(s * FPS);

export type Cut = { at: number; len: number; vid: string; from?: number; zoom?: number; ox?: number; oy?: number; shake?: number; rate?: number; 크기: '넓게' | '가깝게' | '아주 가깝게'; 일: string };
export const CUTS: Cut[] = [
  { at: 0, len: 2.0, vid: 'e1.mp4', from: 0.3, 크기: '넓게', 일: '자정 직전 승강장 — 계단을 뛰어 내려오는 몽글, 문이 열린 열차' },
  { at: 2.0, len: 1.6, vid: 'e2.mp4', from: 0.5, 크기: '가깝게', 일: '문 앞까지 폴짝 — 눈앞에서 문이 닫힌다(쌓임)' },
  { at: 3.6, len: 1.6, vid: 'e3.mp4', from: 0.4, 크기: '넓게', 일: '몽글 뒤에서 — 닫힌 문 너머로 열차가 떠난다' },
  { at: 5.2, len: 3.8, vid: 'e4.mp4', from: 0, 크기: '넓게', 일: '텅 빈 승강장 의자에 혼자 「막차…」(배우는 말 — 천천히 한 번 더), 바로 위에서 내려다봄' },
  { at: 9.0, len: 2.0, vid: 'e5.mp4', from: 0.5, 크기: '넓게', 일: '장소가 바뀜 — 찜질방, 양머리를 한 몽글이 행복(위에서 비스듬히)' },
  { at: 11.0, len: 1.8, vid: 'e6.mp4', from: 1.0, 크기: '아주 가깝게', 일: '쿨쿨 자던 몽글이 알람에 번쩍 깬다' },
  { at: 12.8, len: 4.0, vid: 'e7.mp4', from: 0.4, 크기: '넓게', 일: '새벽 승강장 맨 앞의 양머리 몽글 「첫차!」(배우는 말 — 천천히 한 번 더)' },
  { at: 16.8, len: 1.6, vid: 'e8.mp4', from: 0.9, 크기: '가깝게', 일: '첫차 문이 열린다(닫힌 문이 열리는 구간)' },
  { at: 18.4, len: 2.2, vid: 'e9.mp4', from: 0.2, shake: 18.5, 크기: '아주 가깝게', 일: '반전 — 안에는 양머리 찜질방 손님 가득, 모두 몽글을 본다' },
  { at: 20.6, len: 2.4, vid: 'e9p.mp4', from: 0.2, 크기: '가깝게', 일: '열차 안에서 — 막 탄 몽글 앞에서 조는 두 손님이 사이를 벌리고, 몽글이 그 틈으로 폴짝 올라앉음(바닥 → 의자 건너감 — 점검표 41 · 32)' },
  { at: 23, len: 2.0, vid: 'e10.mp4', from: 0, 크기: '넓게', 일: '끝 새 사건 — 그 사이에 쏙 끼어 함께 조는 몽글' },
  { at: 25, len: 3.0, vid: 'e10.mp4', from: 0.9, zoom: 1.35, ox: 58, oy: 62, rate: 0.95, 크기: '가깝게', 일: '끝 3초 — 같은 장면을 몽글 쪽으로 당겨 끝 줄' },
];
export const FILM = 28.0;
export const SCENE_FROM = 17.25; // 한 장면 먼저(장면 심사 6초) — 문이 열림 → 양머리 손님 가득 → 폴짝 타서 → 그 사이에 끼어 조는 몽글
export const SCENE_TO = 23.6;

// 목소리(초 · 파일) — public/vo. 몽글 소진(Typecast)
export const VO: [number, string, number?][] = [
  [2.25, 'm1'], // 어, 어?
  [3.8, 'm2'], // 안 돼…
  [5.5, 'm3'], // 막차…(배우는 말 첫 번)
  [6.75, 'm3b'], // 막… 차…(천천히 — 둘째 번)
  [9.3, 'm4'], // 헤헤~
  [13.1, 'm5'], // 첫차!(배우는 말 첫 번)
  [14.5, 'm5b'], // 첫… 차.(천천히 — 둘째 번)
  [18.7, 'm6'], // 어…?
];
export const SFX: [number, string, number][] = [
  [0.2, 'hops.wav', 0.35], // 계단
  [2.1, 'chime.wav', 0.3], // 문 닫힘 알림
  [2.6, 'door.wav', 0.4], // 문이 닫힘
  [3.65, 'train.wav', 0.45], // 떠나는 열차
  [11.75, 'alarm.wav', 0.3], // 알람
  [17.3, 'door.wav', 0.4], // 첫차 문이 열림
  [18.4, 'sting.wav', 0.35], // 반전
  [20.65, 'hops.wav', 0.3], // 폴짝 타기
  [22.3, 'chime.wav', 0.22], // 문 닫힘 알림
  [22.6, 'door.wav', 0.3], // 문이 닫힘
  [25.05, 'pop.wav', 0.3], // 끝 칸
];
// 바탕 소리 — [시작, 끝, 파일, 크기]
// 11-27 결정 「바탕 소리는 실제 녹음만」 — 합성 역 · 찜질방 · 열차 바탕을 뺐다. 실제 녹음이 없어 음악과 효과음만 둔다
export const AMB: [number, number, string, number][] = [];
export const SNORE: [number, number] = [11.0, 11.7];

// 화면 글 — 한국어 크게 · 읽기(로마자) · 영어 뜻(장부 머리말 「판:」 영어 = 한국어 낱말 + 영어 한 줄). 맞음틀림 없음.
export const SAYS: 말풍선말[] = [
  { at: 2.15, to: 3.6, ko: ['어, 어?'], read: 'eo, eo?', mean: 'Wait— what?!', x: 460, y: 960, 꼬리x: 340, 크기: 86 },
  { at: 3.75, to: 5.2, ko: ['안 돼…'], read: 'an dwae…', mean: 'Nooo…', x: 520, y: 1110, 꼬리x: 430, 크기: 86 },
  { at: 5.3, to: 9.0, ko: ['막차'], read: 'mak-cha', mean: 'the last train', x: 560, y: 1060, 꼬리x: 520, 크기: 110 },
  { at: 12.9, to: 16.8, ko: ['첫차'], read: 'cheot-cha', mean: 'the first train', x: 540, y: 1090, 꼬리x: 430, 크기: 110 },
  { at: 18.6, to: 20.6, ko: ['어…?'], read: 'eo…?', mean: 'Huh…?', x: 400, y: 1320, 꼬리x: 270, 크기: 86 },
];
// 위 한 줄 — 머리 글 · 장소가 바뀌는 칸 · 끝 앞 한 줄(교훈 L05)
export const TOPS: { at: number; to: number; l1: string; l2?: string }[] = [
  { at: 0.05, to: 2.0, l1: 'POV: 11:59 PM in Seoul 🚇' },
  { at: 9.05, to: 11.0, l1: 'Plan B: 찜질방 🧖', l2: '(24-hour Korean sauna)' }, // 이해 시험 s · h — 찜질방이 무엇인지 · 한국어 낱말이 없음
  { at: 19.45, to: 21.4, l1: 'Wait… the 찜질방 crowd?! 😳' }, // 이해 시험 s · G — 열차 손님이 찜질방 손님이라는 연결
  { at: 23.1, to: 24.9, l1: 'Everyone missed 막차 😴' },
];
// 시계 알약 — 무엇의 시각인지 위 한 줄 · 칸과 함께(교훈 L11)
export const CLOCKS: { at: number; to: number; t: string }[] = [
  { at: 11.0, to: 12.8, t: '⏰ 5:20 AM' },
  { at: 12.85, to: 16.8, t: '5:30 AM' },
];
// 끝 줄 — 두 낱말을 한 판에(가장 센 장면 위, 제작 절차 「끝 3초」). 앞 위 한 줄이 사라진 뒤 띄운다(교훈 P12).
export const END = { at: 25.1, to: 28, rows: [['막차', 'the last train'], ['첫차', 'the first train']] as [string, string][] };
