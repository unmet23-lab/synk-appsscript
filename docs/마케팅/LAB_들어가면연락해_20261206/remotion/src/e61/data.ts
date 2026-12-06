// LAB 영어 E61 「들어가면 연락해」(12-06 새벽 회차 · 12-07(월) 21:00 뉴욕 @synklabusa) — 편 전체를 영상으로(제작 절차 lab-whole-video), 짜임은 「더 먹어」처럼.
// 오마주 같은분야 「Crying in real life vs. Korean drama」(DL3sdAOslUk 38.3초): 두 판 꼬리표 → 조용한 챙김 → 뒤늦게 알아챔 → 끝 한 방.
// 우리 이야기: TV 드라마 빗속 「사랑해!!」(까몽)에 녹아내린 몽글 → 지하철역 앞 마린의 담담한 「들어가면 연락해.」 → 「…끝이야?」 「차갑다…」 →
// 지하철에서 꺼진 폰(연락 없음) → 방에 들어오자 폰이 부르르 「도착했어?」 → 반전(그 말이 마음 씀이었다) → 「드라마보다 좋아…」 →
// 끝 새 사건: 드라마처럼 「응! 사랑해!!」 답장 → 이불 속 마린이 붉어져 이불을 끌어올리며 「…나도. 잘 자!」(기획 점검 통과 — 끝변화 반전 · 볼 이유 4).
// 샷은 Flow Omni 1.2 Flash로 구운 영상(public/vid — git 밖), 아직 없는 샷은 시작 그림(public/still).
import type { 말풍선말 } from './말풍선';

export const FPS = 30;
export const fr = (s: number) => Math.round(s * FPS);

// from = 그 샷 영상에서 몇 초부터, rate = 재생 빠르기, zoom · ox · oy = 그 칸만의 당김(원점은 %), pull = 다가가지 않고 뒤로 빠짐
export type Cut = { at: number; len: number; vid: string; from?: number; zoom?: number; ox?: number; oy?: number; rate?: number; pull?: boolean; 크기: '넓게' | '가깝게' | '아주 가깝게'; 일: string };
export const CUTS: Cut[] = [
  { at: 0, len: 2.2, vid: 's1.mp4', from: 0, 크기: '넓게', 일: 'TV 속 드라마 — 빗속에서 두 날개를 펴고 「사랑해!!」 외치는 까몽 · 머리 글 K-drama goodbye:' },
  { at: 2.2, len: 2.0, vid: 's2.mp4', from: 0, 크기: '아주 가깝게', 일: '쌓임 하나 — TV 앞 소파에서 녹아내리는 몽글 「꺄아~!」' },
  { at: 4.2, len: 2.0, vid: 's3.mp4', from: 0, 크기: '넓게', 일: '지하철역 앞 — 두근거리며 마린을 올려다보는 몽글 · 머리 글 Real Korea goodbye:' },
  { at: 6.2, len: 2.4, vid: 's4.mp4', from: 0, 크기: '가깝게', 일: '배우는 말 ① 「들어가면 연락해.」 첫 번 — 마린의 담담한 손 인사' },
  { at: 8.6, len: 2.4, vid: 's4.mp4', from: 2.2, zoom: 1.25, ox: 50, oy: 35, 크기: '아주 가깝게', 일: '① 천천히 한 번 더 — 마린 얼굴로 다가간다' },
  { at: 11, len: 1.8, vid: 's5.mp4', from: 0, 크기: '아주 가깝게', 일: '쌓임 둘 — 굳어 버린 몽글 「…사랑해는?」' },
  { at: 12.8, len: 1.8, vid: 's6.mp4', from: 0, zoom: 1.45, oy: 92, ox: 4, 크기: '넓게', 일: '쌓임 셋 — 뒤도 안 보고 가는 마린, 혼자 남은 몽글 앞으로 낙엽 하나 「차갑다…」' },
  { at: 14.6, len: 1.6, vid: 's7.mp4', from: 0, 크기: '가깝게', 일: '지하철 — 옆자리 폰은 깜깜(연락 없음), 몽글 한숨 「하아…」' },
  { at: 16.2, len: 1.8, vid: 's8.mp4', from: 0, 크기: '넓게', 일: '기숙사 방 — 침대에 내려앉자 폰이 부르르 빛난다' },
  { at: 18, len: 2.0, vid: 's9.mp4', from: 0, 크기: '아주 가깝게', 일: '배우는 말 ② 문자 「도착했어?」 첫 번 — 빛나는 폰 너머 몽글 눈' },
  { at: 20, len: 2.4, vid: 's10.mp4', from: 0, oy: 70, 크기: '가깝게', 일: '반전 — ② 천천히 한 번 더, 마음 씀이었다는 걸 알아채 볼이 빨개지는 몽글' },
  { at: 22.4, len: 2.0, vid: 's11.mp4', from: 0, 크기: '아주 가깝게', 일: '폰 앞에서 녹아내리는 몽글 「드라마보다 좋아…」' },
  { at: 24.4, len: 2.6, vid: 's12.mp4', from: 0, 크기: '가깝게', 일: '끝 새 사건 — 몸으로 폰을 눌러 드라마처럼 「응! 사랑해!!」 답장' },
  { at: 27, len: 3.0, vid: 's13.mp4', from: 0, 크기: '가깝게', 일: '끝 반응 — 이불 속 마린이 붉어져 이불을 끌어올리며 「…나도. 잘 자!」' },
];
export const FILM = 30.0; // 최종 확인(Fable 5.2) P2 「끝 칸 앞 1.2초가 비어 보임」 — 마린 목소리를 말풍선에 맞춰 당기고 끝 칸 3.0초
// 한 장면 먼저(장면 심사 6초) — 지하철 꺼진 폰 → 방에 들어오자 폰이 부르르 → 빛나는 폰 너머 몽글 눈
export const SCENE_FROM = 14.6;
export const SCENE_TO = 20;

// 목소리(초 · 파일 · 크기) — public/vo. 몽글 소진 · 마린 우니 · 까몽 모르(Typecast — 12-02 정본)
export const VO: [number, string, number?][] = [
  [0.9, 'k1'], // 사랑해!(드라마 까몽)
  [2.55, 'm1'], // 꺄아~!
  [6.55, 'r1'], // 들어가면 연락해.(배우는 말 첫 번)
  [8.85, 'r1b'], // 들어가면, 연락해.(천천히)
  [11.35, 'm2'], // …사랑해는?(이해 시험 v1 「왜 차가운지」 — 기대한 말을 묻는다)
  [13.2, 'm3'], // 차갑다…
  [14.85, 'm4'], // 하아…
  [18.35, 'm5'], // 도착했어?(문자를 소리 내 읽음 — 첫 번)
  [20.35, 'm5b'], // 도착, 했어?(천천히)
  [22.75, 'm6'], // 드라마보다 좋아…
  [24.9, 'm7'], // 응! 사랑해!!
  [27.6, 'r2'], // …나도. 잘 자!
];
export const SFX: [number, string, number][] = [
  [0.2, 'drama.wav', 0.5], // 드라마 두둥
  [2.45, 'sparkle.wav', 0.25], // 녹아내리는 몽글
  [4.35, 'chime.wav', 0.4], // 지하철 안내 띵동
  [11.15, 'boing.wav', 0.35], // 띠용
  [13, 'whoosh.wav', 0.4], // 바람에 낙엽 휘익
  [14.75, 'thunk.wav', 0.3], // 지하철 덜컹
  [15.05, 'thunk.wav', 0.22], // 덜컹
  [16.3, 'plop.wav', 0.4], // 침대에 퐁
  [16.6, 'buzz.wav', 0.5], // 폰 부르르
  [18.15, 'pop.wav', 0.3], // 문자 상자 뜸
  [20.5, 'sting.wav', 0.28], // 알아챔
  [24.6, 'plop.wav', 0.35], // 몸으로 폰을 톡
  [26.1, 'whoosh.wav', 0.35], // 보내기 슝
  [27.15, 'pop.wav', 0.3], // 마린 폰에 톡
  [27.8, 'sparkle.wav', 0.25], // 붉어지는 마린
];

// 머리 글 — 두 판 꼬리표(원본 「… vs. Korean drama:」 꼴). 드라마 판은 자홍 금테, 현실 판은 지하철 초록(교훈 L02 — 지난 편의 물음 상자와 다른 꼴)
export const HEADS: { at: number; to: number; t: string; 꼴: '드라마' | '현실'; 둘째?: string }[] = [
  { at: 0, to: 2.2, t: 'K-drama goodbye:', 꼴: '드라마' as const },
  { at: 4.2, to: 6.2, t: 'Real-life goodbye:', 꼴: '현실' as const, 둘째: 'with Marin, my Korean friend' }, // 이해 시험 v1 「마린 이름이 20초에야」 — 이름을 머리 글 둘째 줄로(따로 띄우면 화면 글 검사 0.83초 걸림)
];
// 뜻 줄 — 반전 칸에서 겉뜻과 속뜻을 잇는다(교훈 L03 — 「들어가면 연락해 = I care about you」)
// 이해 시험 v1 haiku 「앞의 Text me when you get home과 다른 뜻으로 나와 헷갈림」 → 겉뜻 위에 속뜻임을 「really means」로 밝히고 두 줄로
export const MEANING = { at: 21.4, to: 24.0, ko: '들어가면 연락해', en: 'really means “I care about you”', y: 1230 };

// 문자 상자 — 폰 화면에 뜬 문자(머리 줄에 보낸 사람 — 교훈 L21). 배우는 말 칸(key)은 중괄호 한 겹으로 두어야 플로우영상 점검이 at · to를 잰다
export type Chat = { key?: string; at: number; to: number; 머리: string; ko: string; read: string; mean: string; top: number; 꼬리x: number; 나: boolean; 표정먼저?: number };
export const CHATS: Chat[] = [
  { key: '도착했어', at: 18, to: 21.8, 머리: 'New message · Marin', ko: '도착했어?', read: 'dochakhaesseo?', mean: 'Did you get home?', top: 300, 꼬리x: 540, 나: false, 표정먼저: 0.15 },
  { at: 24.4, to: 27, 머리: 'To Marin', ko: '응! 사랑해!!', read: 'eung! saranghae!!', mean: 'Yes! I love you!!', top: 300, 꼬리x: 420, 나: true, 표정먼저: 0.4 },
];

// 화면 글 — 한국어 + 로마자 읽기(배우는 말만) + 영어 뜻. 맞음 · 틀림 없음(둘 다 맞는 말).
export const SAYS: 말풍선말[] = [
  { at: 0, to: 2.2, ko: ['사랑해!!'], read: 'saranghae!', mean: 'I love you!!', x: 540, y: 880, 꼬리x: 540, 크기: 96, 뜻크기: 58, 표정먼저: 0.85 }, // 화면 글 검사 — 머리 글과 0.83초 넘게 떼어
  { at: 2.2, to: 4.2, ko: ['꺄아~!'], mean: 'So romantic~!', x: 560, y: 690, 꼬리x: 560, 크기: 92, 뜻크기: 58 },
  { key: '들어가면 연락해', at: 6.2, to: 11, 표정먼저: 0.2, ko: ['들어가면 연락해.'], read: 'deureogamyeon yeollakhae', mean: 'Text me when you get home.', x: 540, y: 600, 꼬리x: 560, 크기: 86, 뜻크기: 54, 읽크기: 50 },
  { at: 11, to: 12.8, ko: ['…사랑해는?'], mean: 'No “I love you”...?', x: 540, y: 650, 꼬리x: 540, 크기: 92, 뜻크기: 58 },
  { at: 12.8, to: 14.6, ko: ['차갑다…'], mean: 'So cold...', x: 360, y: 1010, 꼬리x: 300, 크기: 88, 뜻크기: 56 },
  { at: 14.6, to: 16.2, ko: ['하아…'], mean: '(sigh)', x: 420, y: 840, 꼬리x: 400, 크기: 86, 뜻크기: 54 },
  { at: 22.4, to: 24.4, ko: ['드라마보다 좋아…'], mean: 'Better than any K-drama...', x: 540, y: 620, 꼬리x: 520, 크기: 82, 뜻크기: 52 },
  { at: 27, to: 30, ko: ['…나도. 잘 자!'], mean: '...Me too. Good night!', x: 540, y: 560, 꼬리x: 560, 크기: 80, 뜻크기: 52 },
];
