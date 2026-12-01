// LAB 영어 E55 「방 · 빵 · 팡」(12-01 15시 회차 · 12-04 21:00 뉴욕 @synklabusa) — 편 전체를 영상으로(제작 절차 lab-whole-video), 짜임은 「더 먹어」처럼(lab-video-story):
// 칸 11개 · 넓게 · 가깝게 · 아주 가깝게 · 쌓임 셋(「방 주세요!」 → 방 열쇠 · 「팡! 주세요!」 → 풍선이 펑 · 휴지 앞 「빵 주세요!」 → 빵 산)
// → 반전(빵이 쏟아짐) → 풀림(빵 산 속 행복한 몽글) → 끝 새 사건(저녁, 배부른 몽글의 「방 주세요…」에 이번엔 맞게 열쇠를 받고 잠든다).
// 샷은 Flow Omni 1.2 Flash로 구운 영상(public/vid — git 밖)이고, 글 · 소리는 그 위에 얹는다. 화면 글은 한국어 + 읽기 + 영어 뜻. 화면 글에 이모지를 쓰지 않는다(교훈 P34).
import type { 말풍선말 } from './말풍선';

export const FPS = 30;
export const fr = (s: number) => Math.round(s * FPS);

export type Cut = { at: number; len: number; vid: string; from?: number; zoom?: number; ox?: number; oy?: number; shake?: number; rate?: number; 크기: '넓게' | '가깝게' | '아주 가깝게'; 일: string };
export const CUTS: Cut[] = [
  { at: 0, len: 2.1, vid: 's1.mp4', from: 0, 크기: '넓게', 일: '눈 쌓인 골목 빵집 판매 창 — 몽글이 빵을 올려다보며 「방 주세요!」(쌓임 1 — 틀린 소리)' },
  { at: 2.1, len: 2.3, vid: 's2.mp4', from: 0.2, 크기: '가깝게', 일: '사장님이 웃으며 빵 대신 방 열쇠를 내민다 — 꼬리표 「방 = room ✗」' },
  { at: 4.4, len: 1.3, vid: 's3.mp4', from: 0.3, 크기: '아주 가깝게', 일: '열쇠를 내려다보며 굳은 몽글, 땀 한 방울' },
  { at: 5.7, len: 1.4, vid: 's4.mp4', from: 0, 크기: '가깝게', 일: '몽글이 몸을 부풀려 세게 「팡! 주세요!」 — 입김에 풍선이 휘청(쌓임 2)' },
  { at: 7.1, len: 1.8, vid: 's5.mp4', from: 0, shake: 7.1, 크기: '넓게', 일: '풍선이 펑 — 납작해진 몽글 · 놀란 사장님 「아이고!」 · 꼬리표 「팡 = pop ✗」' },
  { at: 8.9, len: 3.0, vid: 's6.mp4', from: 0, 크기: '가깝게', 일: '친구가 다가와 몽글 입 앞에 휴지 한 장 — 「빵! 바람 없이!」' },
  // 12-01 장면 심사 v1 「넘김 · 2」 답 4 — 앞 몽글 칸을 1.8초로 줄이고, 따라 말하는 친구는 얼굴 칸(s7b)으로, 빵이 몽글을 덮는 것은 샷 안에서(s8v2 시작 그림)
  { at: 11.9, len: 1.8, vid: 's7.mp4', from: 0.3, 크기: '아주 가깝게', 일: '몽글이 입을 꽉 다물었다 단단하게 「빵 주세요!」 — 휴지가 꼼짝 않음(배우는 말 첫 번)' },
  { at: 13.7, len: 2.0, vid: 's7b.mp4', from: 0.2, 크기: '가깝게', 일: '휴지를 든 친구가 활짝 웃으며 천천히 「빵 주세요~」(배우는 말 둘째 번) — 휴지는 그대로' },
  { at: 15.7, len: 2.3, vid: 's8.mp4', from: 0, shake: 15.75, 크기: '넓게', 일: '반전 — 사장님이 바구니를 기울여 빵이 산처럼 쏟아진다(쌓임 3) · 꼬리표 「빵 = bread ✓」' },
  { at: 18.0, len: 1.5, vid: 's9.mp4', from: 0.5, 크기: '가깝게', 일: '빵 산 속에서 눈만 내민 몽글, 볼이 발그레(풀림)' },
  { at: 19.5, len: 3.1, vid: 's10.mp4', from: 0, 크기: '넓게', 일: '끝 새 사건 — 저녁, 빵 위의 배부른 몽글 「방 주세요…」, 사장님이 이번엔 맞게 열쇠를 곁에 놓는다' },
  { at: 22.6, len: 4.4, vid: 's11.mp4', from: 0, rate: 0.9, 크기: '가깝게', 일: '끝 4초 — 열쇠를 곁에 두고 빵 위에서 잠든 몽글, 잠꼬대 「빵…」 · 끝 줄 셋' },
];
export const FILM = 27;
export const SCENE_FROM = 11.9; // 한 장면 먼저(장면 심사) — 휴지 앞 「빵 주세요!」 → 빵이 산처럼 쏟아짐
export const SCENE_TO = 17.8;

// 목소리(초 · 파일) — public/vo. 몽글 소진 · 사장님 범수 · 친구 일레븐 Taehyung
export const VO: [number, string, number?][] = [
  [0.7, 'm1'], // 방 주세요!
  [2.3, 'b1'], // 방이요? 여기요~
  [5.85, 'm2'], // 팡! 주세요!
  [7.25, 'b2'], // 아이고!
  [10.3, 'f1'], // 빵! 바람 없이!
  [12.15, 'm3'], // 빵 주세요!(배우는 말 첫 번)
  [13.9, 'f2'], // 빵 주세요~(친구가 천천히 따라 함 — 둘째 번)
  [15.85, 'b3'], // 빵이요? 여기요~!
  [20.4, 'm4'], // 방 주세요…(졸린) — 위 한 줄 「That evening」(19.5초)과 0.9초 띄움
  [25.6, 'm5', 0.8], // 빵…(잠꼬대)
];
export const SFX: [number, string, number][] = [
  [3.6, 'tok.wav', 0.35], // 열쇠를 창턱에 내려놓음
  [4.6, 'huh.wav', 0.3], // 갸우뚱
  [6.3, 'puff.wav', 0.45], // 세게 부는 입김
  [7.05, 'pang.wav', 0.6], // 풍선 펑
  [15.75, 'tumble.wav', 0.5], // 빵 쏟아짐
  [16.3, 'ding.wav', 0.32], // 맞음 ✓
  [18.3, 'sparkle.wav', 0.3], // 행복
  [21.3, 'tok.wav', 0.3], // 열쇠를 빵 곁에 놓음
  [22.9, 'pop.wav', 0.28], // 끝 줄 하나
  [23.7, 'pop.wav', 0.28], // 끝 줄 둘
  [24.5, 'pop.wav', 0.28], // 끝 줄 셋
];
export const AMB: [number, number, string, number][] = []; // 11-27 결정 「바탕 소리는 실제 녹음만」 — 합성 바탕 없음

// 화면 글 — 한국어 크게 · 읽기(로마자) · 영어 뜻. 맞음틀림 있음(꼬리표와 알약).
export const SAYS: 말풍선말[] = [
  { at: 0.85, to: 2.5, ko: ['방 주세요!'], read: 'bang ju-se-yo', mean: 'A ROOM, please!', x: 650, y: 1560, 꼬리x: 400, 크기: 92 }, // 사장님 얼굴을 비켜 창턱 아래 오른쪽 — 꼬리는 몽글 머리 쪽
  { at: 5.85, to: 7.4, ko: ['팡! 주세요!'], read: 'pang! ju-se-yo', mean: 'A POP, please!', x: 420, y: 1210, 꼬리x: 300, 크기: 92 },
  { at: 10.3, to: 11.9, ko: ['빵! 바람 없이!'], read: 'ppang! ba-ram eop-si!', mean: 'PPANG: no puff of air!', x: 600, y: 690, 꼬리x: 690, 크기: 84, 뜻크기: 56 },
  { key: '빵 주세요', at: 12.15, to: 15.7, ko: ['빵 주세요!'], read: 'ppang ju-se-yo', mean: 'Bread, please!', pill: { t: "✓ Tissue didn't move", c: 'ok' }, x: 420, y: 670, 꼬리x: 380, 크기: 92 }, // s7 · s7b 두 칸에 걸쳐 — 몽글 머리 위, 친구 칸에서는 모자 끝만 가린다. 장면 심사 v1 「흰 종이가 무엇인지 모름」 — 알약이 휴지를 가리킨다
  { at: 20.4, to: 22.6, ko: ['방 주세요…'], read: 'bang ju-se-yo…', mean: 'A room, please…', pill: { t: '✓ Right this time', c: 'ok' }, x: 820, y: 1180, 꼬리x: 840, 크기: 88, 뜻크기: 56 }, // 사장님 얼굴(왼쪽)을 비켜 몽글 머리 위 오른쪽
];
// 위 한 줄 — 무엇을 하러 왔는지(첫 2초)
export const TOPS: { at: number; to: number; l1: string; l2?: string }[] = [
  { at: 0.0, to: 2.1, l1: 'Ordering bread in Korea' },
  { at: 19.5, to: 21.3, l1: 'That evening' }, // 12-01 교훈 L05 — 시간이 넘어가는 칸은 한 줄로 알린다
];
// 낱말 꼬리표 — 그 낱말이 불러온 것이 화면에 나온 순간에 뜬다. 빵을 사려는 몽글에게 방 · 팡은 빨강 ✗, 빵은 초록 ✓(제작 절차 「맞는 말과 틀린 말」).
// 꼬리표는 2.5초 넘게(답 · 뜻풀이), 새 글 사이 0.83초 넘게. y = 카드 윗변(위 22% 빈자리)
export const TAGS: { at: number; to: number; ko: string; read: string; en: string; c: 'ok' | 'ng'; note: string; y: number }[] = [
  { at: 2.95, to: 5.6, ko: '방', read: 'bang', en: 'room', c: 'ng', note: '✗ not bread', y: 270 },
  { at: 7.75, to: 10.25, ko: '팡', read: 'pang', en: 'pop', c: 'ng', note: '✗ not bread', y: 270 },
  { at: 16.3, to: 18.9, ko: '빵', read: 'ppang', en: 'bread', c: 'ok', note: '✓ bread!', y: 270 },
];
// 끝 줄 — 세 소리를 한 판에(가장 센 장면 — 빵 위에서 잠든 몽글 위, 제작 절차 「끝 3초」). 줄 사이 0.8초(교훈 P12).
export const END = { at: 22.9, to: FILM, head: 'THREE SOUNDS', rows: [['방', 'bang', 'room'], ['팡', 'pang', 'pop'], ['빵', 'ppang', 'bread']] as [string, string, string][] };
