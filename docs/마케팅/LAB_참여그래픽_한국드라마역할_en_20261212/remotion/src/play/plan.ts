// 장면 차례와 길이(프레임) — config.ts의 실측 음원 길이로 계산한다. 말은 장면 시작 5프레임(0.17초) 뒤에 나온다.
//   훅 = v1 + 0.55초 · 1단계 = v2 + 0.6초 · 2단계 = v3 + 0.6초
//   예시 = v4 → 0.4초 → 한국어 예시 1 → 0.4초 → 한국어 예시 2 → 꼬리(장면 전체가 v4 + ex1 + ex2 + 1.4초 이상, 말끼리 겹침 0)
//   끝 = CTA_SEC(v5 + 여유, 5.95초 이하)
import { FPS } from '../film/timeline';
import { CTA_SEC, VO } from './config';

export type SceneKind = 'hook' | 'step1' | 'step2' | 'example' | 'cta';
export type ScenePlan = { kind: SceneKind; frames: number };

/** 초 → 프레임(올림, 말이 잘리지 않게) */
const up = (s: number) => Math.ceil(s * FPS - 1e-6);
export const LEAD = 5;

// 예시 장면 안의 말 자리(장면 첫 프레임에서 센 프레임)
export const EX_AT = { v4: LEAD, ex1: 0, ex2: 0 };
EX_AT.ex1 = EX_AT.v4 + up(VO.v4 + 0.4);
EX_AT.ex2 = EX_AT.ex1 + up(VO.ex1 + 0.4);
const EXAMPLE_FRAMES = Math.max(EX_AT.ex2 + up(VO.ex2 + 0.25), up(VO.v4 + VO.ex1 + VO.ex2 + 1.4));
// 끝 장면은 정한 길이를 쓰되, v5가 잘리지 않게 최소 0.25초 꼬리를 둔다
const CTA_FRAMES = Math.max(up(CTA_SEC), LEAD + up(VO.v5 + 0.25));

export const HOOK_FRAMES = up(VO.v1 + 0.55);
export const SCENE_PLAN: ScenePlan[] = [
  { kind: 'hook', frames: HOOK_FRAMES },
  { kind: 'step1', frames: up(VO.v2 + 0.6) },
  { kind: 'step2', frames: up(VO.v3 + 0.6) },
  { kind: 'example', frames: EXAMPLE_FRAMES },
  { kind: 'cta', frames: CTA_FRAMES },
];
