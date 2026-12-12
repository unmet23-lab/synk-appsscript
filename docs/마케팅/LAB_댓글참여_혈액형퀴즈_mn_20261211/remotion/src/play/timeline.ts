// 시간표와 화면 자리 — 장면 차례는 plan.ts, 문구는 copy.ts, 소리는 config.ts. 한글 획순은 src/film/hangul.ts.
import { nameStrokes } from '../film/hangul';
import { at, fr, len } from '../film/timeline';
import type { Timed } from '../film/timeline';
import { COPY } from './copy';
import { SCENE_PLAN } from './plan';
import type { SceneKind } from './plan';

// 화면 자리 — 1080×1920. 위 머리 안전선 269 · 아래 앱 글자 안전선 1428보다 안쪽(위 280 · 아래 1410), 오른쪽 SNS 단추 x <= 908.
export const SAFE = { left: 72, right: 908, top: 280, bottom: 1410 };
export const CX = (SAFE.left + SAFE.right) / 2;
export const COL = SAFE.right - SAFE.left;
// 색 — 순수 흑 ↔ 에디토리얼 종이. 포인트 #E11D48는 켜진 혈액형 표시와 획순(붓끝 · 완성 밑줄)에만 쓴다.
export const INK = '#0A0A0A';
export const PAPER = '#FAF8F4';
export const WHITE = '#FFFFFF';
export const ACCENT = '#E11D48';

const r2 = (n: number) => Math.round(n * 100) / 100;
export type Scene = { i: number; kind: SceneKind; from: number; to: number; dark: boolean };
export const SCENES: Scene[] = [];
SCENE_PLAN.forEach((s, i) => {
  const from = i ? SCENES[i - 1].to : 0;
  SCENES.push({ i, kind: s.kind, from, to: r2(from + s.sec), dark: s.dark });
});
export const TOTAL = SCENES[SCENES.length - 1].to;
export const TOTAL_FRAMES = fr(TOTAL); // 780
/** 그 프레임의 장면 — 소수 오차로 한 장 밀리지 않게 프레임 번호로 고른다 */
export const sceneAt = (frame: number) => SCENES.find((s) => frame < fr(s.to)) ?? SCENES[SCENES.length - 1];

// 독특해를 쓰는 구간과 완성 순간(소진 「독특해」 · 읽기 · 뜻이 함께 나온다)
export const WRITE_START = 14.3;
export const WRITE_END = 16.9;
export const WORD_DONE = 17.0;
// 훅 화면에서 혈액형 칩을 하나씩 훑어 켜는 때(초) — 마지막 칩은 장면 끝까지 켜 둔다
export const TOUR: readonly (readonly [number, number])[] = [[3.0, 3.75], [3.8, 4.55], [4.6, 5.35], [5.4, 6.3]];

// 한글 획 — 한 줄로 [start, end]에 꽉 채워 쓴다. 획 길이 · 획 사이 · 음절 사이의 비율은 자연 속도 그대로다.
const GAP = 14;
export type Phrase = { strokes: Timed[]; s: number; cy: number };
const strokeDur = (d: string) => Math.min(0.2, Math.max(0.08, len(d) / 1350));
const moveDur = (a: string, b: string) => {
  const p = at(a, 1), q = at(b, 0);
  return Math.min(0.11, Math.max(0.04, Math.hypot(q[0] - p[0], q[1] - p[1]) / 3000));
};
export const phrase = (text: string, cy: number, start: number, end: number, maxS: number): Phrase => {
  const n = [...text].length;
  const s = Math.min(maxS, Math.floor((COL - (n - 1) * GAP) / n));
  const raw = nameStrokes(text, CX, cy, s, GAP, `p0-${text}`).strokes;
  const natural: [number, number][] = [];
  let t = 0;
  raw.forEach((st, i) => {
    if (i > 0) t += moveDur(raw[i - 1].d, st.d) + (st.syl !== raw[i - 1].syl ? 0.16 : 0);
    natural.push([t, t + strokeDur(st.d)]);
    t += strokeDur(st.d);
  });
  const k = (end - start) / t;
  return { s, cy, strokes: raw.map((st, i) => ({ ...st, t: [start + natural[i][0] * k, start + natural[i][1] * k] as const })) };
};
export const WRITE = phrase(COPY.example.korean, 720, WRITE_START, WRITE_END, 264);
