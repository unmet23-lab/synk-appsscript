// 이 편의 값 — LAB 참여그래픽 「생일 끝자리 + 여행 스타일로 고르는 서울 동네」 몽골어 편(2026-12-17 14:00 칸). 문구는 copy.ts, 장면 길이는 plan.ts.
export const CONFIG = {
  lang: 'mn',
  kind: '참여그래픽',
  format: '댓글한줄한글',
  slotDate: '2026-12-17',
} as const;

// 소리 — remotion/public/ 아래 파일과 시작 시각(초) · 크기 · 실측 길이(ffprobe). 말끼리는 0.25초 넘게 띄우고(겹침 0.0초) 어느 말도 장면 끝을 넘지 않는다.
export type Cue = { file: string; at: number; vol: number; sec: number };

// 훅 두 번째 컷 — 이 때(초)부터 훅 끝(5.8초)까지 2분할 포스터를 풀블리드 코발트 무대 + 가운데 쿨 화이트 대형 카드로 바꾼다(한 구성 4초 이하).
// 표지와 0.0초 첫 프레임은 2분할 포스터 그대로다.
export const HOOK_CUT = 2.8;
export const BGM = 'bgm.wav';

// 표 줄이 하나씩 튀어나오는 때 — v2 · v3 안의 쉼 자리(silencedetect)에 맞췄다
// 1단계: v2(5.90초~)의 쉼 자리 2.24 · 4.21 · 5.51 · 6.85
export const POP1 = [8.14, 10.11, 11.41, 12.75];
// 2단계: v3(14.80초~)의 「Дэлгүүр хэсэх」 2.26 · 「кафе орох」 3.50 · 「зураг авах」 4.65 · 「шөнийн зугаалга」 5.80
export const POP2 = [17.06, 18.30, 19.45, 20.60];

export const VO: Cue[] = [
  { file: 'vo_mn/v1.wav', at: 0.15, vol: 1, sec: 5.53 }, // ~5.680 (훅 끝 5.8)
  { file: 'vo_mn/v2.wav', at: 5.9, vol: 1, sec: 8.396 }, // ~14.296 (1단계 끝 14.7)
  { file: 'vo_mn/v3.wav', at: 14.8, vol: 1, sec: 7.129 }, // ~21.929 (2단계 끝 22.3)
  { file: 'vo_mn/v4.wav', at: 22.4, vol: 1, sec: 6.78 }, // ~29.180
  { file: 'vo_ko/ep5_ex1.wav', at: 29.45, vol: 1.1, sec: 1.05 }, // ~30.500 「트렌디한 성수」
  { file: 'vo_ko/ep5_ex2.wav', at: 30.75, vol: 1.1, sec: 0.988 }, // ~31.738 「활기찬 홍대」(예시 끝 32.1)
  { file: 'vo_mn/v5.wav', at: 32.2, vol: 1, sec: 4.54 }, // ~36.740 (끝 37.3)
];
export const SFX: Cue[] = [
  ...[5.8, 14.7, 22.3, 32.1].map((s) => ({ file: 'sfx_cc0/whoosh.wav', at: s - 0.05, vol: 0.2, sec: 0.4 })),
  ...[...POP1, ...POP2].map((at) => ({ file: 'sfx_cc0/pop.wav', at, vol: 0.22, sec: 0.2 })),
  { file: 'sfx_cc0/whoosh.wav', at: HOOK_CUT - 0.1, vol: 0.16, sec: 0.4 }, // 훅 두 번째 컷
  { file: 'sfx_cc0/chime.wav', at: 29.39, vol: 0.22, sec: 0.7 }, // 예시 1 한국어
  { file: 'sfx_cc0/chime.wav', at: 30.69, vol: 0.22, sec: 0.7 }, // 예시 2 한국어
  { file: 'sfx_cc0/sparkle.wav', at: 32.1, vol: 0.14, sec: 2.76 }, // 끝 칸
];
export const CUES: Cue[] = [...VO, ...SFX];

// 배경음 — 말 구간 0.19 · 쉬는 구간 0.30(0.15초로 부드럽게 넘김). 끝 0.6초는 0.6배까지만 낮춰 음악이 꺼지지 않는다(바닥차 ≤ 12dB).
export const BGM_SPEAK = 0.19;
export const BGM_REST = 0.30;
export const BGM_TAIL = { sec: 0.6, to: 0.6 };

// 예시 칸이 켜지는 구간(초) — v4(22.40초~)의 쉼 자리 3.20초(25.60) 앞은 예시 1, 뒤는 예시 2, 이어 한국어 소리에 맞춰 다시 하나씩
export const EX_ON: readonly (readonly (readonly [number, number])[])[] = [
  [[22.65, 25.65], [29.39, 30.64]],
  [[25.70, 29.34], [30.69, 32.05]],
];
export const EX_SAY = [29.45, 30.75];
