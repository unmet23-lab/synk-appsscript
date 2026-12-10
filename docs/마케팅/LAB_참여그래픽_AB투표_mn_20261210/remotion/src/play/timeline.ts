// 화면 자리 · 색 · 글 층 흐름 — 장면 차례는 plan.ts, 문구는 copy.ts, 소리는 config.ts.
import { SCENES } from './plan';
import type { Scene } from './plan';

// 안전선 — 1080×1920에서 x 72~908 · y 280~1410(앱 위 머리 · 아래 글 · 오른쪽 단추 자리를 비운다)
export const SAFE = { left: 72, right: 908, top: 280, bottom: 1410 };
// 글 기둥 — 카드가 1.025배로 커져도(814 → 834px) 안전선 안에 들게 양쪽 11px씩 들인다. 모든 장면이 이 기둥에 맞춘다.
export const LEFT = 83;
export const COL = 814;
export const SPOT_SCALE = 1.025;
// 색 — 흑 ↔ 백 교차. 포인트 #E11D48는 진행 줄 · 켜진 카드의 왼쪽 막대 · 댓글 상자(표지는 A 막대와 VS)에만 쓴다.
export const INK = '#0A0A0A';
export const PAPER = '#FAF8F4';
export const WHITE = '#FFFFFF';
export const CARD_DARK = '#161616';
export const ACCENT = '#E11D48';

export const TOTAL_FRAMES = SCENES[SCENES.length - 1].to;
export const sceneAt = (frame: number): Scene => SCENES.find((s) => frame < s.to) ?? SCENES[SCENES.length - 1];

// 정지 0% — 글 층은 장면 가운데 때에 제 자리를 지나도록 일정한 빠르기로 위로 흐른다(초당 px).
// 가장 긴 장면(5.8초 × 15px)에서 ±44px라, 장면 안 글은 y 340~1340 안에 놓으면 안전선을 넘지 않는다.
export const DRIFT = 15;
