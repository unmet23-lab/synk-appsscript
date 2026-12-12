// 시간표와 화면 자리 — 장면 차례는 plan.ts, 문구는 copy.ts, 소리는 config.ts.
import { fr } from '../film/timeline';
import { SCENE_PLAN } from './plan';
import type { SceneKind } from './plan';

// 화면 자리 — 1080×1920. 위 머리 안전선 269 · 아래 앱 글자 안전선 1428보다 안쪽(위 280 · 아래 1410), 오른쪽 SNS 단추 x <= 908.
export const SAFE = { left: 72, right: 908, top: 280, bottom: 1410 };
export const CX = (SAFE.left + SAFE.right) / 2;
export const COL = SAFE.right - SAFE.left;
// 색 — 순수 흑 + 순백 + 1px 헤어라인. 포인트 코랄은 속뜻 칸과 진행 표시에만 쓴다.
export const INK = '#0A0A0A';
export const WHITE = '#FFFFFF';
export const HAIR = 'rgba(255,255,255,0.22)';
export const DIM = 'rgba(255,255,255,0.56)';
export const ACCENT = '#FF5A4F';

const r2 = (n: number) => Math.round(n * 100) / 100;
export type Scene = { i: number; kind: SceneKind; from: number; to: number };
export const SCENES: Scene[] = [];
SCENE_PLAN.forEach((s, i) => {
  const from = i ? SCENES[i - 1].to : 0;
  SCENES.push({ i, kind: s.kind, from, to: r2(from + s.sec) });
});
export const TOTAL = SCENES[SCENES.length - 1].to;
export const TOTAL_FRAMES = fr(TOTAL); // 732
/** 그 프레임의 장면 — 소수 오차로 한 장 밀리지 않게 프레임 번호로 고른다 */
export const sceneAt = (frame: number) => SCENES.find((s) => frame < fr(s.to)) ?? SCENES[SCENES.length - 1];
