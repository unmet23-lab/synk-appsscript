// 장면 차례와 길이(프레임) — config.ts의 실측 음원 길이로 계산한다. 말은 장면 시작 5프레임(0.17초) 뒤에 나온다.
//   훅 = v1 + 0.4초 · 1단계 = v2 + 0.4초 · 2단계 = v3 + 0.4초
//   예시 = v4 → 0.35초 → 한국어 예시 1 → 0.35초 → 한국어 예시 2 → 0.25초 (말끼리 겹침 0)
//   끝 = CTA_SEC(5.9초). 끝 장면만 말이 3프레임(0.10초) 뒤에 나와, v5 5.578초가 잘리지 않으면서 5.95초를 넘지 않는다.
import { FPS } from '../film/timeline';
import { CTA_SEC, VO } from './config';

export type SceneKind = 'hook' | 'step1' | 'step2' | 'example' | 'cta';
export type ScenePlan = { kind: SceneKind; frames: number };

/** 초 → 프레임(올림, 말이 잘리지 않게) */
const up = (s: number) => Math.ceil(s * FPS - 1e-6);
export const LEAD = 5;
/** 끝 장면의 말 앞 여백 — v5가 길어 3프레임(0.10초)으로 줄인다 */
export const CTA_LEAD = 3;

// 예시 장면 안의 말 자리(장면 첫 프레임에서 센 프레임)
export const EX_AT = { v4: LEAD, ex1: 0, ex2: 0 };
EX_AT.ex1 = EX_AT.v4 + up(VO.v4 + 0.35);
EX_AT.ex2 = EX_AT.ex1 + up(VO.ex1 + 0.35);
const EXAMPLE_FRAMES = EX_AT.ex2 + up(VO.ex2 + 0.25);
// 끝 장면은 정한 길이를 쓰되, v5가 잘리지 않게 최소 0.18초 꼬리를 둔다
const CTA_FRAMES = Math.max(up(CTA_SEC), CTA_LEAD + up(VO.v5 + 0.18));

export const SCENE_PLAN: ScenePlan[] = [
  { kind: 'hook', frames: up(VO.v1 + 0.4) },
  { kind: 'step1', frames: up(VO.v2 + 0.4) },
  { kind: 'step2', frames: up(VO.v3 + 0.4) },
  { kind: 'example', frames: EXAMPLE_FRAMES },
  { kind: 'cta', frames: CTA_FRAMES },
];
