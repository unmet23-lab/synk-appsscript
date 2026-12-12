// 장면 차례와 길이(프레임) — config.ts의 실측 음원 길이로 계산한다. 말은 장면 시작 0.2초 뒤에 나온다.
//   훅 = v1 + 0.55초
//   응원 짝 = 0.2 → 몽골어 해설 → 0.35초 → 한국어 앞 카드 → 0.45초 → 한국어 뒤 카드 → 0.42초 (말끼리 겹침 0)
//   끝 = CTA_SEC
import { FPS } from '../film/timeline';
import { CTA_SEC, VO } from './config';

export type SceneKind = 'hook' | 'pair1' | 'pair2' | 'cta';
export type ScenePlan = { kind: SceneKind; frames: number };

/** 초 → 프레임(올림, 말이 잘리지 않게) */
const up = (s: number) => Math.ceil(s * FPS - 1e-6);
export const LEAD = 6;

/** 응원 짝 장면 안의 말 자리(장면 첫 프레임에서 센 프레임)와 장면 길이 */
const pairPlan = (voice: number, first: number, second: number) => {
  const a = LEAD + up(voice + 0.35);
  const b = a + up(first + 0.45);
  return { voice: LEAD, say: [a, b] as const, frames: b + up(second + 0.42) };
};
export const PAIR_AT = {
  pair1: pairPlan(VO.v2, VO.cheer1, VO.cheer2),
  pair2: pairPlan(VO.v3, VO.cheer3, VO.cheer4),
};

export const SCENE_PLAN: ScenePlan[] = [
  { kind: 'hook', frames: up(VO.v1 + 0.55) },
  { kind: 'pair1', frames: PAIR_AT.pair1.frames },
  { kind: 'pair2', frames: PAIR_AT.pair2.frames },
  // 정한 길이를 쓰되, v4가 잘리지 않게 최소 0.25초 꼬리를 둔다
  { kind: 'cta', frames: Math.max(up(CTA_SEC), LEAD + up(VO.v4 + 0.25)) },
];
