// 화면 자리 — 1080×1920, 오른쪽 SNS 단추 안전선 x <= 908
import { fr } from '../film/timeline';
import { TOTAL_SEC } from './config';
export const SAFE = { left: 72, right: 908, top: 150, bottom: 1580 };
export const COL = SAFE.right - SAFE.left;
export const INK = '#0A0A0A';
export const PAPER = '#FAF8F4';
export const WHITE = '#FFFFFF';
export const ACCENT = '#E11D48'; // 시간(위 진행 줄 · 3초 막대) 한 역할
export const OK = '#0A9A66'; // 맞는 답(제작 절차 「맞는 말 · 틀린 말」)
export const TOTAL = TOTAL_SEC;
export const TOTAL_FRAMES = fr(TOTAL);
