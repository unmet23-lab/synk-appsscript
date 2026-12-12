// 이 편의 값 — LAB 참여그래픽 「3초 듣기 시험」 3편 몽골어(2026-12-20 14:00 칸). 첫 문제(자다 · 짜다 · 차다)는 답을 보이고, 둘째 문제(개다 · 깨다 · 캐다)는 답을 댓글로 남긴다.
// 발음퀴즈2(LAB_참여그래픽_발음퀴즈2_mn_20261211) 엔진을 따른다 — 첫 장면 · 표지 종이 #FAF8F4, 종이 → 흑 → 종이 → 흑 교차.
export const CONFIG = { lang: 'mn', kind: '참여그래픽', format: '3초발음퀴즈', slotDate: '2026-12-20' } as const;

export type Cue = { file: string; at: number; vol: number; sec: number };

// 때(초) — 장면 · 소리 · 세기가 모두 여기서 나온다(총 31.6초 = 948프레임).
// 지시문 시간표에서 클립 사이가 0.25초가 안 되던 자리(훅 짜다→v1 0.12 · v1→v2 0.16 · 정답 짜다→v3 0.12 · v5→캐다 0.17)를 0.25초 넘게 벌리느라
// 뒤 자리를 0.05~0.3초씩 밀었다. 장면 차례 · 길이 · 세 번 세기는 그대로다.
export const HOOK = { from: 0, to: 5.5 };
// 첫 문제: 짜다 두 번(7.78 · 8.78) → 9.45→12.45초에 3 · 2 · 1 → 12.45초에 2번 카드와 정답 띠, 13.43초(v3)에 풀이 한 줄
export const R1 = { from: 5.5, to: 16.75, count: [9.45, 12.45] as [number, number], reveal: 12.45, hint: 13.43 };
// 둘째 문제: 캐다 두 번(20.73 · 21.73) → 22.4→25.4초에 3 · 2 · 1, 정답은 끝까지 「?」(댓글 유도)
export const R2 = { from: 16.75, to: 25.6, count: [22.4, 25.4] as [number, number] };
export const CTA_FROM = 25.6;
export const TOTAL_SEC = 31.6;

// 목소리 — 길이(sec)는 실측값. 클립 사이는 모두 0.25초 넘게 띄웠다(겹침 0.0초)
const JJA = 0.577;
const KAE = 0.521;
export const VO: Cue[] = [
  { file: 'vo_ko/q3_1.wav', at: 0.0, vol: 1.15, sec: JJA },
  { file: 'vo_mn/v1.wav', at: 0.83, vol: 1, sec: 4.593 },
  { file: 'vo_mn/v2.wav', at: 5.68, vol: 1, sec: 1.838 },
  ...[7.78, 8.78, 12.6].map((at) => ({ file: 'vo_ko/q3_1.wav', at, vol: 1.15, sec: JJA })),
  { file: 'vo_mn/v3.wav', at: 13.43, vol: 1, sec: 3.138 },
  { file: 'vo_mn/v4.wav', at: 16.85, vol: 1, sec: 3.628 },
  ...[20.73, 21.73].map((at) => ({ file: 'vo_ko/q3_2.wav', at, vol: 1.15, sec: KAE })),
  { file: 'vo_mn/v5.wav', at: 25.75, vol: 1, sec: 4.63 },
  { file: 'vo_ko/q3_2.wav', at: 30.63, vol: 1.15, sec: KAE },
];
const ticks = (c: [number, number]) => [c[0], c[0] + 1, c[0] + 2];
// 효과음 — 장면 넘김 whoosh, 3 · 2 · 1 한 칸마다 pop, 정답 공개 chime. 듣기 구간에는 효과음을 겹치지 않는다
export const SFX: Cue[] = [
  ...[R1.from, R2.from, CTA_FROM].map((s) => ({ file: 'sfx_cc0/whoosh.wav', at: s - 0.05, vol: 0.18, sec: 0.4 })),
  ...[...ticks(R1.count), ...ticks(R2.count)].map((at) => ({ file: 'sfx_cc0/pop.wav', at, vol: 0.26, sec: 0.2 })),
  { file: 'sfx_cc0/chime.wav', at: R1.reveal, vol: 0.26, sec: 0.8 },
];
export const CUES: Cue[] = [...VO, ...SFX];

// 배경음 — 말 구간 0.26 · 쉬는 구간 0.44, 끝 0.8초 페이드아웃
export const BGM = 'bgm.wav';
export const BGM_SPEAK = 0.26;
export const BGM_REST = 0.44;
export const BGM_FADE = 0.8;
