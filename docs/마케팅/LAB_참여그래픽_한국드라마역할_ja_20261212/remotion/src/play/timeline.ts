// 시간표, 소리 자리, 화면 자리와 색 — 장면 길이는 plan.ts, 문구는 copy.ts, 편의 값(음원 길이 · 색)은 config.ts.
import { FPS } from '../film/timeline';
import { BGM_VOL, HOOK_CUT, HOOK_CUT2, PALETTE, SFX, VO, VO_FILES } from './config';
import { EX_AT, LEAD, SCENE_PLAN } from './plan';
import type { SceneKind } from './plan';

// 화면 자리 — 1080×1920. 위 안전선 270 · 아래 1450보다 안쪽(위 280 · 아래 1410), 왼쪽 72, 오른쪽 SNS 단추 x <= 908.
export const SAFE = { left: 72, right: 908, top: 280, bottom: 1410 };
export const CX = (SAFE.left + SAFE.right) / 2;
export const COL = SAFE.right - SAFE.left;
// 본문 색 — 순수 흑 + 순백 + 1px 헤어라인. 강조색은 켜진 줄 · 예시 칸과 진행 표시에만 쓴다.
export const INK = '#0A0A0A';
export const WHITE = '#FFFFFF';
export const HAIR = 'rgba(255,255,255,0.22)';
export const DIM = 'rgba(255,255,255,0.56)';
export const ACCENT = PALETTE.accent;
// 첫 장면 · 표지의 아래 덩이(밝은 바탕)에 쓰는 먹색 글
export const PAPER = PALETTE.hookBottom;
export const PAPER_INK = '#111111';
export const PAPER_DIM = '#555555';
export const PAPER_HAIR = 'rgba(17,17,17,0.22)';
// 2분할 무대 — 이 편만의 색(config.ts PALETTE)
export const HOOK_TOP = PALETTE.hookTop;
export const HOOK_LINE = PALETTE.hookLine;
export const CTA_TOP = PALETTE.ctaTop;
export const CTA_BOTTOM = PALETTE.ctaBottom;
export const CREAM = PALETTE.cream;
export const HOOK_SPLIT = 922; // 위 48% · 아래 52%
export const CTA_SPLIT = 1037; // 위 54% · 아래 46%

// 장면 — 프레임 단위로 잇고, 초는 프레임 / 30
export type Scene = { i: number; kind: SceneKind; f0: number; f1: number; from: number; to: number };
export const SCENES: Scene[] = [];
SCENE_PLAN.forEach((p, i) => {
  const f0 = i ? SCENES[i - 1].f1 : 0;
  const f1 = f0 + p.frames;
  SCENES.push({ i, kind: p.kind, f0, f1, from: f0 / FPS, to: f1 / FPS });
});
export const TOTAL_FRAMES = SCENES[SCENES.length - 1].f1;
export const TOTAL = TOTAL_FRAMES / FPS;
export const sceneOf = (kind: SceneKind) => SCENES.find((s) => s.kind === kind)!;
/** 그 프레임의 장면 */
export const sceneAt = (frame: number) => SCENES.find((s) => frame < s.f1) ?? SCENES[SCENES.length - 1];

const HOOK = sceneOf('hook');
const S1 = sceneOf('step1');
const S2 = sceneOf('step2');
const EXS = sceneOf('example');
const END = sceneOf('cta');

// 말 — 시작 프레임과 길이(초). 서로 겹치지 않는다.
export type Voice = { file: string; from: number; dur: number };
export const VOICES: Voice[] = [
  { file: VO_FILES.v1, from: HOOK.f0 + LEAD, dur: VO.v1 },
  { file: VO_FILES.v2, from: S1.f0 + LEAD, dur: VO.v2 },
  { file: VO_FILES.v3, from: S2.f0 + LEAD, dur: VO.v3 },
  { file: VO_FILES.v4, from: EXS.f0 + EX_AT.v4, dur: VO.v4 },
  { file: VO_FILES.ex1, from: EXS.f0 + EX_AT.ex1, dur: VO.ex1 },
  { file: VO_FILES.ex2, from: EXS.f0 + EX_AT.ex2, dur: VO.ex2 },
  { file: VO_FILES.v5, from: END.f0 + LEAD, dur: VO.v5 },
];
/** 말이 나오는 구간(초) — 배경음을 낮춘다 */
export const VOICE_WIN: (readonly [number, number])[] = VOICES.map((v) => [v.from / FPS, v.from / FPS + v.dur] as const);

// 훅의 컷 경계(초) — 0 → HOOK_CUT → (HOOK_CUT2) → 훅 끝. 컷 하나는 4초 이하여야 한다.
export const HOOK_BOUNDS: number[] = [0, HOOK_CUT, ...(HOOK_CUT2 === null ? [] : [HOOK_CUT2]), HOOK.to];
HOOK_BOUNDS.slice(1).forEach((b, k) => {
  if (b - HOOK_BOUNDS[k] > 4 + 1e-6) throw new Error(`훅 컷 ${k + 1}이 4초를 넘는다(${(b - HOOK_BOUNDS[k]).toFixed(2)}초) — config.ts HOOK_CUT · HOOK_CUT2를 고친다.`);
});

// 단계 표의 네 줄이 차례로 나와 켜지는 때(초) — 해설 길이를 넷으로 나눈 간격(1.2~3.0초).
// 마지막 줄이 켜진 뒤 장면 끝까지도 4초 이하(0.25 × 해설 + 0.35초)다.
const rowTimes = (s: Scene, dur: number) => {
  const gap = Math.min(3.0, Math.max(1.2, dur / 4));
  return [0, 1, 2, 3].map((k) => s.from + 0.25 + k * gap);
};
export const ROW1_AT = rowTimes(S1, VO.v2);
export const ROW2_AT = rowTimes(S2, VO.v3);

// 예시 칸이 켜지는 구간(초) — v4 앞 절반은 예시 1, 뒤 절반은 예시 2, 이어 한국어 소리에 맞춰 다시 하나씩
const ex1Say = (EXS.f0 + EX_AT.ex1) / FPS;
const ex2Say = (EXS.f0 + EX_AT.ex2) / FPS;
const v4Mid = (EXS.f0 + EX_AT.v4) / FPS + VO.v4 / 2;
export const EX_SAY = [ex1Say, ex2Say];
export const EX_ON: readonly (readonly (readonly [number, number])[])[] = [
  [[EXS.from + 0.12, v4Mid], [ex1Say - 0.1, ex2Say - 0.15]],
  [[v4Mid + 0.05, ex1Say - 0.15], [ex2Say - 0.1, EXS.to]],
];

// 효과음 — 장면이 바뀔 때와 훅 두 번째 컷에 휙, 표 줄이 나올 때 톡, 한국어 예시마다 차임 · 반짝
export type Cue = { file: string; from: number; vol: number };
const at = (s: number) => Math.round(s * FPS);
export const CUES: Cue[] = [
  ...VOICES.map((v) => ({ file: v.file, from: v.from, vol: 1 })),
  ...SCENES.map((s) => ({ file: SFX.whoosh, from: Math.max(0, s.f0 - 3), vol: 0.24 })),
  ...[...ROW1_AT, ...ROW2_AT].map((t) => ({ file: SFX.pop, from: at(t), vol: 0.22 })),
  ...HOOK_BOUNDS.slice(1, -1).map((b) => ({ file: SFX.whoosh, from: at(b) - 3, vol: 0.16 })), // 훅 안의 컷 전환
  { file: SFX.chime, from: at(ex1Say) - 3, vol: 0.26 },
  { file: SFX.sparkle, from: at(ex2Say) - 3, vol: 0.26 },
];
export const BGM_LEVEL = BGM_VOL;
