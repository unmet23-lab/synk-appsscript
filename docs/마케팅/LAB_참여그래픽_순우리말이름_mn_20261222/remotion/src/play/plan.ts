// 장면 차례와 길이(프레임) — config.ts의 실측 음원 길이로 계산한다. 말은 장면 시작 5프레임 뒤에 나온다.
import { FPS } from '../film/timeline';
import { VO } from './config';
export type SceneKind = 'hook' | 'step1' | 'step2' | 'example' | 'cta';
export type ScenePlan = { kind: SceneKind; frames: number };
const up = (s: number) => Math.ceil(s * FPS - 1e-6);
export const LEAD = 5;
// 1단계 — 말하는 동안 성 네 줄이 0.35초 간격으로 들어오고, 끝난 뒤 1.9초 동안 제 달을 찾는다
export const ROW1 = [0.5, 0.85, 1.2, 1.55];
// 2단계 — 안내 말 뒤에 이름을 하나씩 한국어로 들려준다
const NAMES = ['n1', 'n2', 'n3', 'n4'] as const;
export const ROW2: number[] = [];
let t = LEAD / FPS + VO.v3 + 0.15;
for (const n of NAMES) { ROW2.push(t); t += VO[n] + 0.42; }
const STEP2 = t + 0.9;
// 예시 — 몽골어 「2월 20일이면…」 → 한국어 이름, 두 번
const g = 0.12;
export const EX_AT = { v4: LEAD / FPS, ex1: 0, v4b: 0, ex2: 0, end: 0 };
EX_AT.ex1 = EX_AT.v4 + VO.v4 + g;
EX_AT.v4b = EX_AT.ex1 + VO.ex1 + 0.6;
EX_AT.ex2 = EX_AT.v4b + VO.v4b + g;
EX_AT.end = EX_AT.ex2 + VO.ex2 + 0.7;
export const SCENE_PLAN: ScenePlan[] = [
  { kind: 'hook', frames: LEAD + up(VO.v1 + 0.35) },
  { kind: 'step1', frames: up(Math.max(LEAD / FPS + VO.v2, 1.9) + 1.9) },
  { kind: 'step2', frames: up(STEP2) },
  { kind: 'example', frames: up(EX_AT.end) },
  { kind: 'cta', frames: LEAD + up(VO.v5 + 1.2) },
];
