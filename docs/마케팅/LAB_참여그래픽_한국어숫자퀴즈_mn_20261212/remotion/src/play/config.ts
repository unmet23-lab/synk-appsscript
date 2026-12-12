// 이 편의 값 — LAB 참여그래픽 「한국어 숫자 함정 퀴즈」 몽골어(2026-12-18 14:00 칸). 첫 문제(커피 두 잔)는 답을 보이고, 둘째 문제(02:30)는 답을 댓글로 남긴다.
// 발음퀴즈2(LAB_참여그래픽_발음퀴즈2_mn_20261211) 엔진을 따른다 — 첫 장면 · 표지 종이 #FAF8F4, 종이 → 흑 → 종이 → 흑 교차.
export const CONFIG = { lang: 'mn', kind: '참여그래픽', format: '3초발음퀴즈', slotDate: '2026-12-18' } as const;

export type Cue = { file: string; at: number; vol: number; sec: number };

// 때(초) — 장면 · 소리 · 세기가 모두 여기서 나온다(총 33.6초 = 1008프레임)
export const HOOK = { from: 0, to: 3.0 };
// 첫 문제: 3 · 2 · 1을 7.3→10.3초에 세고, 10.3초에 2번 카드와 정답 띠, 12.0초(v3)에 풀이 한 줄
export const R1 = { from: 3.0, to: 17.0, count: [7.3, 10.3] as [number, number], reveal: 10.3, hint: 12.0 };
// 둘째 문제: 23.9→26.9초에 3 · 2 · 1을 세고, 정답은 끝까지 「?」(댓글 유도)
export const R2 = { from: 17.0, to: 27.0, count: [23.9, 26.9] as [number, number] };
export const CTA_FROM = 27.0;
export const TOTAL_SEC = 33.6;

// 목소리 — 길이(sec)는 실측값. 클립 사이는 모두 0.25초 넘게 띄웠다(겹침 0.0초).
// num_q1은 10.45 대신 10.40(끝 11.723 → v3 12.0까지 0.277초), v4는 17.2 대신 17.23(v3 끝 16.969에서 0.261초).
// num_q2(두 시 삼십 분)는 둘째 문제의 정답이라 영상에서 들려주지 않는다.
export const VO: Cue[] = [
  { file: 'vo_mn/v1.wav', at: 0.15, vol: 1, sec: 2.552 },
  { file: 'vo_mn/v2.wav', at: 3.2, vol: 1, sec: 4.047 },
  { file: 'vo_ko/num_q1.wav', at: 10.4, vol: 1.15, sec: 1.323 },
  { file: 'vo_mn/v3.wav', at: 12.0, vol: 1, sec: 4.969 },
  { file: 'vo_mn/v4.wav', at: 17.23, vol: 1, sec: 6.628 },
  { file: 'vo_mn/v5.wav', at: 27.2, vol: 1, sec: 5.278 },
];
const ticks = (c: [number, number]) => [c[0], c[0] + 1, c[0] + 2];
// 효과음 — 장면 넘김 whoosh, 3 · 2 · 1 한 칸마다 pop, 정답 공개 chime, 끝 장면 sparkle
export const SFX: Cue[] = [
  ...[R1.from, R2.from, CTA_FROM].map((s) => ({ file: 'sfx_cc0/whoosh.wav', at: s - 0.05, vol: 0.18, sec: 0.4 })),
  ...[...ticks(R1.count), ...ticks(R2.count)].map((at) => ({ file: 'sfx_cc0/pop.wav', at, vol: 0.26, sec: 0.2 })),
  { file: 'sfx_cc0/chime.wav', at: R1.reveal, vol: 0.26, sec: 0.8 },
  { file: 'sfx_cc0/sparkle.wav', at: CTA_FROM, vol: 0.14, sec: 1.0 },
];
export const CUES: Cue[] = [...VO, ...SFX];

// 배경음 — 말 구간 0.26 · 쉬는 구간 0.44, 끝 0.8초 페이드아웃
export const BGM = 'bgm.wav';
export const BGM_SPEAK = 0.26;
export const BGM_REST = 0.44;
export const BGM_FADE = 0.8;
