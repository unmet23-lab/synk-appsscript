// 시간표, 소리 자리, 화면 자리와 색 — 장면 길이는 plan.ts, 문구는 copy.ts, 편의 값(음원 길이 · 색)은 config.ts.
import { FPS } from '../film/timeline';
import { BGM_VOL, file, PALETTE, REEL, SFX, VO } from './config';
import { EX_AT, LEAD, ROW1, ROW2, SCENE_PLAN } from './plan';
import type { SceneKind } from './plan';

// 화면 자리 — 1080×1920. 위 안전선 270 · 아래 1450보다 안쪽(위 280 · 아래 1410), 왼쪽 72, 오른쪽 SNS 단추 x <= 908.
export const SAFE = { left: 72, right: 908, top: 280, bottom: 1410 };
export const CX = (SAFE.left + SAFE.right) / 2;
export const COL = SAFE.right - SAFE.left;
// 본문 색 — 순수 흑 + 순백 + 1px 헤어라인. 강조색은 켜진 줄 · 예시 칸과 진행 표시에만 쓴다.
export const INK = '#0C1233';
export const WHITE = '#FFFFFF';
export const HAIR = 'rgba(255,255,255,0.22)';
export const DIM = 'rgba(255,255,255,0.78)';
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
const at = (x: number) => Math.round(x * FPS);
const say = (id: keyof typeof VO, s: Scene, sec: number): Voice => ({ file: file(id), from: s.f0 + at(sec), dur: VO[id] });
const L = LEAD / FPS;
export const VOICES: Voice[] = [
  say('v1', HOOK, L), say('v2', S1, L), say('v3', S2, L),
  say('n1', S2, ROW2[0]), say('n2', S2, ROW2[1]), say('n3', S2, ROW2[2]), say('n4', S2, ROW2[3]),
  say('v4', EXS, EX_AT.v4), say('ex1', EXS, EX_AT.ex1), say('v4b', EXS, EX_AT.v4b), say('ex2', EXS, EX_AT.ex2),
  say('v5', END, L),
];
/** 말이 나오는 구간(초) — 배경음을 낮춘다 */
export const VOICE_WIN: (readonly [number, number])[] = VOICES.map((v) => [v.from / FPS, v.from / FPS + v.dur] as const);
// 단계 표의 네 줄이 나와 켜지는 때(초)
export const ROW1_AT = ROW1.map((x) => S1.from + x);
export const ROW2_AT = ROW2.map((x) => S2.from + x);
// 예시 칸이 켜지는 구간(초)과 한국어 이름이 들리는 때
export const EX_SAY = [EXS.from + EX_AT.ex1, EXS.from + EX_AT.ex2];
export const EX_ON: readonly (readonly (readonly [number, number])[])[] = [
  [[EXS.from, EXS.from + EX_AT.v4b - 0.1]],
  [[EXS.from + EX_AT.v4b - 0.1, EXS.to + 1]],
];

// 효과음 — 장면이 바뀔 때 휙, 첫 장면 돌림판이 멎을 때 톡과 반짝, 표 줄이 나올 때 톡, 한국어 예시마다 차임 · 반짝
export type Cue = { file: string; from: number; vol: number };
export const CUES: Cue[] = [
  ...VOICES.map((v) => ({ file: v.file, from: v.from, vol: 1 })),
  ...SCENES.map((s) => ({ file: SFX.whoosh, from: Math.max(0, s.f0 - 3), vol: 0.24 })),
  ...[...ROW1_AT, ...ROW2_AT].map((t) => ({ file: SFX.pop, from: at(t), vol: 0.22 })),
  { file: SFX.pop, from: at(REEL.surname) - 1, vol: 0.42 }, // 성 돌림판이 멎는다
  { file: SFX.pop, from: at(REEL.given) - 1, vol: 0.42 }, // 이름 돌림판이 멎는다
  { file: SFX.sparkle, from: at(REEL.given) + 1, vol: 0.3 },
  { file: SFX.chime, from: at(EX_SAY[0]) - 3, vol: 0.26 },
  { file: SFX.sparkle, from: at(EX_SAY[1]) - 3, vol: 0.26 },
];
export const BGM_LEVEL = BGM_VOL;
