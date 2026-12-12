// 이 편의 값 — LAB 참여그래픽 「3초발음퀴즈」 2편 몽골어(2026-12-17 09:00 칸). 첫 문제(방 · 빵 · 팡)는 답을 보이고, 둘째 문제(굴 · 꿀 · 쿨)는 답을 댓글로 남긴다.
// 1편(LAB_참여그래픽_발음퀴즈_mn_20261210)과 같은 구조에서 첫 장면 · 표지를 종이 #FAF8F4로 뒤집었다(라이트 → 다크 → 라이트 → 다크).
export const CONFIG = { lang: 'mn', kind: '참여그래픽', format: '3초발음퀴즈', slotDate: '2026-12-17' } as const;

export type Cue = { file: string; at: number; vol: number; sec: number };

// 때(초) — 장면 · 소리 · 세기가 모두 여기서 나온다(총 23.0초 = 690프레임)
export const HOOK = { from: 0, to: 3.6 };
// 첫 문제: 빵 두 번(5.80 · 6.65) 동안 진행 바가 5.80→7.40으로 차고, 7.50에 2번 카드와 정답 띠가 켜진다
export const R1 = { from: 3.6, to: 9.8, bar: [5.8, 7.4] as [number, number], reveal: 7.5 };
// 둘째 문제: 꿀 세 번(13.95 · 14.85 · 15.75) 동안 3초 카운트다운 바가 13.95→17.05로 줄고, 정답은 끝까지 「?」
export const R2 = { from: 9.8, to: 17.2, bar: [13.95, 17.05] as [number, number] };
export const CTA_FROM = 17.2;
export const TOTAL_SEC = 23.0;

// 목소리 — 길이(sec)는 실측값. 파형과 배경음 덕킹이 이 길이를 쓴다
const PPANG = 0.516;
const KKUL = 0.472;
export const VO: Cue[] = [
  { file: 'vo_mn/q2_v1.wav', at: 0.15, vol: 1, sec: 3.392 },
  { file: 'vo_mn/q2_v2.wav', at: 3.7, vol: 1, sec: 1.955 },
  { file: 'vo_mn/q2_v3.wav', at: 7.5, vol: 1, sec: 2.222 },
  { file: 'vo_mn/q2_v4.wav', at: 9.9, vol: 1, sec: 3.846 },
  { file: 'vo_mn/q2_v5.wav', at: 17.35, vol: 1, sec: 4.963 },
  ...[5.8, 6.65].map((at) => ({ file: 'vo_ko/q2_ppang.wav', at, vol: 1.15, sec: PPANG })),
  ...[13.95, 14.85, 15.75].map((at) => ({ file: 'vo_ko/q2_kkul.wav', at, vol: 1.15, sec: KKUL })),
];
// 효과음 — 1편과 같은 CC0 파일(sfx_cc0/whoosh · chime). 둘째 문제의 듣기 구간에는 효과음을 겹치지 않는다
export const SFX: Cue[] = [
  ...[R1.from, R2.from, CTA_FROM].map((s) => ({ file: 'sfx_cc0/whoosh.wav', at: s - 0.05, vol: 0.18, sec: 0.4 })),
  { file: 'sfx_cc0/chime.wav', at: R1.reveal, vol: 0.26, sec: 0.8 },
];
export const CUES: Cue[] = [...VO, ...SFX];

// 배경음 — 말 구간 0.26(0.24~0.28 안) · 쉬는 구간 0.44, 끝 0.8초 페이드아웃
export const BGM = 'bgm.wav';
export const BGM_SPEAK = 0.26;
export const BGM_REST = 0.44;
export const BGM_FADE = 0.8;
