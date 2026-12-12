// 시간표, 소리 자리, 화면 자리와 색 — 장면 길이는 plan.ts, 문구는 copy.ts, 편의 값(음원 길이 · 색)은 config.ts.
import { FPS } from '../film/timeline';
import { BGM_VOL, HOOK_CUT, PALETTE, SFX, VO, VO_FILES, VO_TURN } from './config';
import { LEAD, PAIR_AT, SCENE_PLAN } from './plan';
import type { SceneKind } from './plan';

// 화면 자리 — 1080×1920. 글은 모두 x 72~908 · y 280~1410 안.
export const SAFE = { left: 72, right: 908, top: 280, bottom: 1410 };
export const COL = SAFE.right - SAFE.left;
// 색 — 이 편의 팔레트와 흰색뿐이다
export const FOREST = PALETTE.hookTop;
export const LIME = PALETTE.accent;
export const PAPER = PALETTE.hookBottom;
export const CREAM = PALETTE.cream;
export const CTA_TOP = PALETTE.ctaTop;
export const CTA_BOTTOM = PALETTE.ctaBottom;
export const WHITE = '#FFFFFF';
export const HAIR = 'rgba(255,255,255,0.22)';
export const PAPER_HAIR = 'rgba(13,43,34,0.24)';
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
const P1 = sceneOf('pair1');
const P2 = sceneOf('pair2');
const END = sceneOf('cta');

// 말 — 시작 프레임과 길이(초). 서로 겹치지 않는다.
export type Voice = { file: string; from: number; dur: number };
export const VOICES: Voice[] = [
  { file: VO_FILES.v1, from: HOOK.f0 + LEAD, dur: VO.v1 },
  { file: VO_FILES.v2, from: P1.f0 + PAIR_AT.pair1.voice, dur: VO.v2 },
  { file: VO_FILES.cheer1, from: P1.f0 + PAIR_AT.pair1.say[0], dur: VO.cheer1 },
  { file: VO_FILES.cheer2, from: P1.f0 + PAIR_AT.pair1.say[1], dur: VO.cheer2 },
  { file: VO_FILES.v3, from: P2.f0 + PAIR_AT.pair2.voice, dur: VO.v3 },
  { file: VO_FILES.cheer3, from: P2.f0 + PAIR_AT.pair2.say[0], dur: VO.cheer3 },
  { file: VO_FILES.cheer4, from: P2.f0 + PAIR_AT.pair2.say[1], dur: VO.cheer4 },
  { file: VO_FILES.v4, from: END.f0 + LEAD, dur: VO.v4 },
];
/** 말이 나오는 구간(초) — 배경음을 낮춘다 */
export const VOICE_WIN: (readonly [number, number])[] = VOICES.map((v) => [v.from / FPS, v.from / FPS + v.dur] as const);

// 응원 짝 — 카드마다 나오는 때 · 뜻을 짚는 구간(몽골어 해설) · 라임 골드로 꽉 켜지는 구간(한국어 소리), 모두 초
export type Win = readonly [number, number];
export type CardTime = { in: number; mean: Win; say: Win };
const pairTimes = (s: Scene, at: (typeof PAIR_AT)['pair1'], turn: number): readonly [CardTime, CardTime] => {
  const second = s.from + at.voice / FPS + turn;
  const [a, b] = at.say.map((f) => s.from + f / FPS);
  return [
    { in: s.from, mean: [s.from + 0.15, second - 0.15], say: [a - 0.1, b - 0.15] },
    { in: second - 0.1, mean: [second, a - 0.15], say: [b - 0.1, s.to + 1] },
  ];
};
export const PAIR_TIME = {
  pair1: pairTimes(P1, PAIR_AT.pair1, VO_TURN.v2),
  pair2: pairTimes(P2, PAIR_AT.pair2, VO_TURN.v3),
};

// 효과음 — 장면이 바뀔 때와 훅 두 번째 컷에 휙, 뒤 카드가 나올 때 톡, 한국어 응원마다 차임 · 반짝
export type Cue = { file: string; from: number; vol: number };
const at = (s: number) => Math.round(s * FPS);
export const CUES: Cue[] = [
  ...VOICES.map((v) => ({ file: v.file, from: v.from, vol: 1 })),
  ...SCENES.map((s) => ({ file: SFX.whoosh, from: Math.max(0, s.f0 - 3), vol: 0.24 })),
  { file: SFX.whoosh, from: at(HOOK_CUT) - 3, vol: 0.16 },
  ...[PAIR_TIME.pair1, PAIR_TIME.pair2].map((p) => ({ file: SFX.pop, from: at(p[1].in), vol: 0.22 })),
  ...([[P1, PAIR_AT.pair1], [P2, PAIR_AT.pair2]] as const).flatMap(([s, p]) => [
    { file: SFX.chime, from: s.f0 + p.say[0] - 3, vol: 0.26 },
    { file: SFX.sparkle, from: s.f0 + p.say[1] - 3, vol: 0.26 },
  ]),
];
export const BGM_LEVEL = BGM_VOL;
