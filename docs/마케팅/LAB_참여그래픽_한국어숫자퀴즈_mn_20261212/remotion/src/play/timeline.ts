// 화면 자리 — 1080×1920. 앱 글자 자리(올리기전검사: 위 269 · 아래 1428 · 오른쪽 908) 안쪽에 여유를 두고
// 모든 글 · 머리글 · 카드를 x 72~908 · y 280~1410 안에 둔다(드리프트 폭까지 포함).
import { fr } from '../film/timeline';
import { TOTAL_SEC } from './config';

export const SAFE = { left: 72, right: 908, top: 280, bottom: 1410 };
export const COL = SAFE.right - SAFE.left;
export const INK = '#0A0A0A';
export const PAPER = '#FAF8F4';
export const WHITE = '#FFFFFF';
export const ACCENT = '#E11D48'; // 3초 바 · 정답 강조에만
export const TOTAL = TOTAL_SEC;
export const TOTAL_FRAMES = fr(TOTAL); // 1008

// 드리프트 — 글 층이 초당 15px로 ±24px 사이를 쉬지 않고 오르내린다(세모 물결, 6.4초 한 바퀴).
// 장면이 14초로 길어도 폭이 ±24px에 머물러 안전선을 넘지 않고, 어느 프레임도 앞 프레임과 같은 자리에 서지 않는다(정지 0%).
export const DRIFT_SPEED = 15;
export const DRIFT_AMP = 24;
export const driftY = (t: number, from: number) => {
  const period = (4 * DRIFT_AMP) / DRIFT_SPEED;
  const p = (((t - from) % period) + period) % period / period;
  return DRIFT_AMP * (p < 0.5 ? -1 + 4 * p : 3 - 4 * p);
};
