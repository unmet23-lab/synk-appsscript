// 이 편의 값 — LAB 댓글참여 「댓글사연풀이」 몽골어 편 2-р хэсэг(2026-12-20 09:00 KST 칸). 문구는 copy.ts, 장면 길이는 plan.ts.
import { fr } from '../film/timeline';

export const CONFIG = {
  lang: 'mn',
  kind: '댓글참여',
  format: '댓글사연풀이',
  slotDate: '2026-12-20',
} as const;

// 소리 — remotion/public/ 아래 파일과 시작 초 · 크기. 파일은 로컬에서 놓는다(목소리와 배경음은 -16 LUFS로 맞춘 것).
export type Cue = { file: string; from: number; vol: number };
const cue = (file: string, sec: number, vol: number): Cue => ({ file, from: fr(sec), vol });
export const BGM = 'bgm.wav';
export const CUES: Cue[] = [
  // 몽골어 내레이션 — s2_v1 0.15~2.22 · s2_v2 2.35~5.34 · s2_v3 5.65~7.74 · s2_v4 14.35~19.89 · s2_v5 21.75~27.18초
  cue('vo_mn/s2_v1.wav', 0.15, 1),
  cue('vo_mn/s2_v2.wav', 2.35, 1),
  cue('vo_mn/s2_v3.wav', 5.65, 1),
  cue('vo_mn/s2_v4.wav', 14.35, 1),
  cue('vo_mn/s2_v5.wav', 21.75, 1),
  // 한국어 소진 발음 — 천천히 10.45~11.37 · 자연 속도 11.95~12.83 · 반말 20.05~21.01초
  cue('vo_ko/s2_slow.wav', 10.45, 1),
  cue('vo_ko/s2_nat.wav', 11.95, 1),
  cue('vo_ko/s2_casual.wav', 20.05, 1),
  // CC0 효과음 — 장면 넘김 · 글 등장 · 획순 완성 · 끝화면
  cue('sfx_cc0/whoosh.wav', 0, 0.24),
  cue('sfx_cc0/whoosh.wav', 5.5, 0.24),
  cue('sfx_cc0/whoosh.wav', 14.2, 0.24),
  cue('sfx_cc0/whoosh.wav', 21.6, 0.24),
  cue('sfx_cc0/pop.wav', 1.0, 0.28),
  cue('sfx_cc0/pop.wav', 17.8, 0.28),
  cue('sfx_cc0/sparkle.wav', 10.25, 0.3),
  cue('sfx_cc0/chime.wav', 21.65, 0.28),
];
// 배경음 — 말이 있는 동안 0.26(0.24~0.28 안), 말이 없는 쉬는 구간만 0.44. 오르내림(0.1초)은 구간 안에서 끝나 말과 겹치지 않는다.
// 0.13초 · 0.16초짜리 짧은 틈(2.22~2.35 · 19.89~20.05)은 오르내림이 들어가지 않아 낮은 채로 둔다.
export const BGM_LOW = 0.26;
export const BGM_HIGH = 0.44;
export const BGM_RAMP = 0.1;
export const BGM_OPEN: readonly (readonly [number, number])[] = [[5.37, 5.62], [7.77, 10.42], [11.4, 11.92], [12.86, 14.32], [21.04, 21.72]];
export const BGM_FADE: readonly [number, number] = [26.8, 27.6];
