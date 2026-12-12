// 이 편의 값 — LAB 참여그래픽 「카톡 초성 줄임말 퀴즈」 몽골어(2026-12-16 14:00 칸). Q1 · Q2는 답을 뒤집어 보이고, Q3은 답을 댓글로 남긴다.
export const CONFIG = { lang: 'mn', kind: '참여그래픽', format: '3초발음퀴즈', slotDate: '2026-12-16' } as const;

export type Cue = { file: string; at: number; vol: number; sec: number };

// 장면 때(초) — 합 27.7초 = 831프레임(30fps). 한 장면 안에서도 4초 넘게 같은 구성이 머물지 않게 칩 · 뒤집기 · 보기 카드가 끼어든다.
// 훅 5.6 · Q1 4.6 · Q2 5.0 · Q3 8.0 · 끝 4.5(5.95초 이하)
export const SCENE_SEC = { hook: 5.6, q1: 4.6, q2: 5.0, q3: 8.0, cta: 4.5 } as const;

// 훅 — 말풍선 칩 셋이 차례로 튀어나오고(1.4 · 2.0 · 2.6), v1 뒷문장 「Гурван товчлолыг…」(3.58초~)에 맞춰 하나씩 다시 켜진다
export const HOOK_POPS = [1.4, 2.0, 2.6];
export const HOOK_LIGHTS = [3.7, 4.25, 4.8];
// 훅 두 번째 컷 — 2.6초부터 훅 끝(5.6초)까지 화면 전체를 카톡 옐로로 바꾸고, 초성 셋을 대형 다크 채팅 버블 3장으로 키운다(한 구성 4초 이하).
// 표지와 0.0초 첫 프레임은 2분할 포스터 그대로다. 버블은 2.6 · 2.78 · 2.96초에 차례로 튀어나오고 HOOK_LIGHTS에 맞춰 하나씩 점등된다.
export const HOOK_CUT = 2.6;
export const HOOK_CUT_POPS = [2.6, 2.78, 2.96];
// Q1 — v2 「Окей」(1.67초)에 맞춰 7.2초에 뒤집고, v2가 끝난 뒤 9.14초에 한국어 「오케이!」
export const Q1_T = { from: 5.6, flip: 7.2, say: 9.14 };
// Q2 — v3 「уучлаарай」에 맞춰 12.0초(장면 시작 1.8초 뒤)에 뒤집고, v3가 끝난 뒤 13.89초에 한국어 「죄송해요!」
export const Q2_T = { from: 10.2, flip: 12.0, say: 13.89 };
// Q3 — v4(15.3초~, 7.498초) silencedetect 쉼 자리 1.59 · 3.76 · 5.51 · 6.49초에 맞춘 카드 등장과 물음표 맥박(장면 안 4초 넘는 정지 없음)
export const Q3_T = { from: 15.2, opts: [19.06, 19.90, 20.81], ask: 21.79 };
// Q3 앞부분(15.2~19.06초) 움직임 — 1.5초 넘는 정지가 없게 1초 안쪽 간격으로 큰 면적이 바뀐다.
//   zoom: 「03 / ㄱㅅ = ?」 옐로 카드가 커지며 들어오는 구간 · pulses: ㄱ · ㅅ 타일이 번갈아 갈라지며 튀는 때
//   slots: 빈 보기 자리 셋이 오른쪽에서 밀려 들어오는 때 · timer: 노란 시간 줄이 0 → 100%로 차는 구간
export const Q3_MOTION = {
  zoom: [15.25, 16.5],
  pulses: [16.45, 17.05, 17.65, 18.25, 18.85],
  slots: [16.7, 17.3, 17.9],
  timer: [15.4, 23.0],
} as const;
export const CTA_FROM = 23.2;
export const TOTAL_SEC = 27.7;

// 목소리 — 길이(sec)는 ffprobe 실측값. 말끼리 0.25초 넘게 띄우고(겹침 0.0초), 어느 소리도 장면 끝을 넘지 않는다.
// ep4_q3.wav(감사해요!)는 Q3 정답이라 영상에서 들려주지 않는다.
export const VO: Cue[] = [
  { file: 'vo_mn/v1.wav', at: 0.15, vol: 1, sec: 5.231 }, // ~5.381 (훅 끝 5.6)
  { file: 'vo_mn/v2.wav', at: 5.7, vol: 1, sec: 3.181 }, // ~8.881
  { file: 'vo_ko/ep4_q1.wav', at: 9.14, vol: 1.1, sec: 0.549 }, // ~9.689 (Q1 끝 10.2)
  { file: 'vo_mn/v3.wav', at: 10.3, vol: 1, sec: 3.336 }, // ~13.636
  { file: 'vo_ko/ep4_q2.wav', at: 13.89, vol: 1.1, sec: 0.862 }, // ~14.752 (Q2 끝 15.2)
  { file: 'vo_mn/v4.wav', at: 15.3, vol: 1, sec: 7.498 }, // ~22.798 (Q3 끝 23.2)
  { file: 'vo_mn/v5.wav', at: 23.3, vol: 1, sec: 3.608 }, // ~26.908 (끝 27.7)
];
// 효과음 — 장면 넘김 whoosh, 칩 · 보기 카드 pop, 뒤집기 chime, 끝 장면 sparkle
export const SFX: Cue[] = [
  ...[Q1_T.from, Q2_T.from, Q3_T.from, CTA_FROM].map((s) => ({ file: 'sfx_cc0/whoosh.wav', at: s - 0.05, vol: 0.18, sec: 0.4 })),
  { file: 'sfx_cc0/whoosh.wav', at: HOOK_CUT - 0.05, vol: 0.16, sec: 0.4 }, // 훅 두 번째 컷
  ...[...HOOK_POPS, ...Q3_T.opts].map((at) => ({ file: 'sfx_cc0/pop.wav', at, vol: 0.22, sec: 0.2 })),
  ...Q3_MOTION.slots.map((at) => ({ file: 'sfx_cc0/pop.wav', at, vol: 0.12, sec: 0.2 })), // 빈 보기 자리
  ...[Q1_T.flip, Q2_T.flip].map((at) => ({ file: 'sfx_cc0/chime.wav', at, vol: 0.2, sec: 0.7 })),
  { file: 'sfx_cc0/sparkle.wav', at: CTA_FROM, vol: 0.14, sec: 2.76 },
];
export const CUES: Cue[] = [...VO, ...SFX];

// 배경음 — 말 구간 0.19 · 쉬는 구간 0.30(0.15초로 부드럽게 넘김). 끝 0.6초는 0.6배까지만 낮춰 음악이 꺼지지 않는다(바닥차 ≤ 12dB).
export const BGM = 'bgm.wav';
export const BGM_SPEAK = 0.19;
export const BGM_REST = 0.30;
export const BGM_TAIL = { sec: 0.6, to: 0.6 };
