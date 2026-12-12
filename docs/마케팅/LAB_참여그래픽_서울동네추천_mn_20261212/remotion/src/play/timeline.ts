// 시간표와 화면 자리 — 장면 차례는 plan.ts, 문구는 copy.ts, 소리는 config.ts.
import { fr } from '../film/timeline';
import { SCENE_PLAN } from './plan';
import type { SceneKind } from './plan';

// 화면 자리 — 1080×1920. 본문 글 · 카드는 x 72~908 · y 280~1450 안(드리프트 ±24px 포함), 좌우 여백 72px 이상.
export const SAFE = { left: 72, right: 908, top: 280, bottom: 1450 };
export const COL = SAFE.right - SAFE.left;
// 색 — 코발트 블루 · 코랄 레드 · 쿨 화이트 · 딥 틸 블루 · 크림
export const COBALT = '#13389E';
export const CORAL = '#E63946';
export const COOL_WHITE = '#F3F6FB';
export const DEEP_TEAL = '#0F5C73';
export const CREAM = '#EFE6D2';
export const WHITE = '#FFFFFF';
export const NAVY_INK = '#0E1A33';
export const HOOK_SPLIT = 922; // 위 48% 코발트 · 아래 52% 쿨 화이트
export const CTA_SPLIT = 1037; // 위 54% 딥 틸 · 아래 46% 코발트

const r2 = (n: number) => Math.round(n * 100) / 100;
export type Scene = { i: number; kind: SceneKind; from: number; to: number };
export const SCENES: Scene[] = [];
SCENE_PLAN.forEach((s, i) => {
  const from = i ? SCENES[i - 1].to : 0;
  SCENES.push({ i, kind: s.kind, from, to: r2(from + s.sec) });
});
export const TOTAL = SCENES[SCENES.length - 1].to;
export const TOTAL_FRAMES = fr(TOTAL); // 1119
/** 그 프레임의 장면 — 소수 오차로 한 장 밀리지 않게 프레임 번호로 고른다 */
export const sceneAt = (frame: number) => SCENES.find((s) => frame < fr(s.to)) ?? SCENES[SCENES.length - 1];

// 드리프트 — 글 층이 초당 15px로 ±24px 사이를 쉬지 않고 오르내린다(세모 물결, 6.4초 한 바퀴). 장면이 9초로 길어도 폭이 ±24px에 머문다(정지 0%).
export const DRIFT_SPEED = 15;
export const DRIFT_AMP = 24;
export const driftY = (t: number, from: number) => {
  const period = (4 * DRIFT_AMP) / DRIFT_SPEED;
  const p = ((((t - from) % period) + period) % period) / period;
  return DRIFT_AMP * (p < 0.5 ? -1 + 4 * p : 3 - 4 * p);
};
