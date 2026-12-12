// 시간표와 화면 자리 — 장면 차례는 plan.ts, 문구는 copy.ts, 소리는 config.ts.
import { fr } from '../film/timeline';
import { SCENE_PLAN } from './plan';
import type { SceneKind } from './plan';

// 화면 자리 — 1080×1920. 위 머리 안전선 269 · 아래 앱 글자 안전선 1428보다 안쪽(위 280 · 아래 1410), 오른쪽 SNS 단추 x <= 908.
export const SAFE = { left: 72, right: 908, top: 280, bottom: 1410 };
export const CX = (SAFE.left + SAFE.right) / 2;
export const COL = SAFE.right - SAFE.left;
// 색 — 순수 흑 + 순백 + 1px 헤어라인. 포인트 코랄은 켜진 카드 · 예시 칸과 진행 표시에만 쓴다.
export const INK = '#0A0A0A';
export const WHITE = '#FFFFFF';
export const HAIR = 'rgba(255,255,255,0.22)';
export const DIM = 'rgba(255,255,255,0.56)';
export const ACCENT = '#FF5A4F';
// 첫 장면(훅)과 표지만 쓰는 종이 무대 — 따뜻한 종이색 바탕, 먹색 글, 붉은 강조. 본문부터는 다시 순수 흑.
export const PAPER = '#FAF8F4';
export const PAPER_INK = '#111111';
export const PAPER_DIM = '#555555';
export const PAPER_HAIR = 'rgba(17,17,17,0.22)';
export const PAPER_ACCENT = '#E53935';
// 첫 장면 · 표지 · 끝 장면의 2분할 무대 — 앞뒤 편의 올라이트(#FAF8F4) · 올다크(#0A0A0A)와 모두 멀어지게 색 덩이를 위아래로 나눈다.
export const SPLIT_INK = '#0B0B0D';
export const SPLIT_RED = '#D93829';
export const CTA_RED = '#B5231B';
export const CREAM = '#EFE6D2';
export const HOOK_SPLIT = 922; // 위 48% 흑 · 아래 52% 종이
export const CTA_SPLIT = 1037; // 위 54% 레드 · 아래 46% 흑

const r2 = (n: number) => Math.round(n * 100) / 100;
export type Scene = { i: number; kind: SceneKind; from: number; to: number };
export const SCENES: Scene[] = [];
SCENE_PLAN.forEach((s, i) => {
  const from = i ? SCENES[i - 1].to : 0;
  SCENES.push({ i, kind: s.kind, from, to: r2(from + s.sec) });
});
export const TOTAL = SCENES[SCENES.length - 1].to;
export const TOTAL_FRAMES = fr(TOTAL); // 882
/** 그 프레임의 장면 — 소수 오차로 한 장 밀리지 않게 프레임 번호로 고른다 */
export const sceneAt = (frame: number) => SCENES.find((s) => frame < fr(s.to)) ?? SCENES[SCENES.length - 1];
