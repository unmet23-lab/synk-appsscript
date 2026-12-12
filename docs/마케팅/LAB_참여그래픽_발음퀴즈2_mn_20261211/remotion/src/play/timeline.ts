// 화면 자리 — 1080×1920. 앱 글자 자리(올리기전검사: 위 269 · 아래 1428 · 오른쪽 908) 안쪽에 여유를 두고
// 모든 글 · 머리글 · 카드를 x 72~908 · y 280~1410 안에 둔다(드리프트 폭까지 포함).
import { fr } from '../film/timeline';
import { TOTAL_SEC } from './config';

export const SAFE = { left: 72, right: 908, top: 280, bottom: 1410 };
export const COL = SAFE.right - SAFE.left;
export const INK = '#0A0A0A';
export const PAPER = '#FAF8F4';
export const WHITE = '#FFFFFF';
export const ACCENT = '#E11D48'; // 진행 바 · 파형 · 정답 강조에만
export const TOTAL = TOTAL_SEC;
export const TOTAL_FRAMES = fr(TOTAL); // 690

// 드리프트 — 글 층이 초당 12px로 천천히 흐른다(장면 가운데에서 0). 가장 긴 장면(7.4초)도 ±44.4px
export const DRIFT = 12;
