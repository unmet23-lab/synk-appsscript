// 시간표와 화면 자리 — 1080×1920. 본문 글 · 카드는 x 80~908 · y 280~1450 안(드리프트 ±24px 포함), 왼쪽 여백 80px · 오른쪽 172px 이상.
import { fr } from '../film/timeline';
import { CTA_FROM, Q1_T, Q2_T, Q3_T, TOTAL_SEC } from './config';

// 왼쪽 80 — 올리기전검사 글자 읽기가 왼쪽 끝을 실제보다 15px 남짓 안쪽으로 재므로(72 → 56px) 기준 65px(허용 6px)에 여유를 둔다(2026-12-12).
export const SAFE = { left: 80, right: 908, top: 280, bottom: 1450 };
export const COL = SAFE.right - SAFE.left;
// 색 — 카톡 옐로 감성. 스튜디오 차콜 · 순백 · 카톡 옐로(말풍선) · 끝 장면 옐로.
export const CHARCOAL = '#1A1D24';
export const WHITE = '#FFFFFF';
export const KAKAO = '#FEE500';
export const CTA_YELLOW = '#F7D800';
export const INK = '#191919';
export const HOOK_SPLIT = 998; // 위 52% 차콜 · 아래 48% 순백
export const CTA_SPLIT = 1037; // 위 54% 옐로 · 아래 46% 차콜

export type SceneKind = 'hook' | 'q1' | 'q2' | 'q3' | 'cta';
export type Scene = { kind: SceneKind; from: number; to: number };
export const SCENES: Scene[] = [
  { kind: 'hook', from: 0, to: Q1_T.from },
  { kind: 'q1', from: Q1_T.from, to: Q2_T.from },
  { kind: 'q2', from: Q2_T.from, to: Q3_T.from },
  { kind: 'q3', from: Q3_T.from, to: CTA_FROM },
  { kind: 'cta', from: CTA_FROM, to: TOTAL_SEC },
];
export const TOTAL = TOTAL_SEC;
export const TOTAL_FRAMES = fr(TOTAL); // 831
/** 그 프레임의 장면 — 소수 오차로 한 장 밀리지 않게 프레임 번호로 고른다 */
export const sceneAt = (frame: number) => SCENES.find((s) => frame < fr(s.to)) ?? SCENES[SCENES.length - 1];

// 드리프트 — 글 층이 초당 15px로 ±24px 사이를 쉬지 않고 오르내린다(세모 물결, 6.4초 한 바퀴). 어느 프레임도 앞 프레임과 같은 자리에 서지 않는다(정지 0%).
export const DRIFT_SPEED = 15;
export const DRIFT_AMP = 24;
export const driftY = (t: number, from: number) => {
  const period = (4 * DRIFT_AMP) / DRIFT_SPEED;
  const p = ((((t - from) % period) + period) % period) / period;
  return DRIFT_AMP * (p < 0.5 ? -1 + 4 * p : 3 - 4 * p);
};
