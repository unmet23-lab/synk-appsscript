// 시간표와 화면 자리 — 장면 차례는 plan.ts, 문구는 copy.ts, 소리는 config.ts. 한글 획순은 src/film/hangul.ts(손글씨이름 틀과 같은 엔진).
import { nameStrokes } from '../film/hangul';
import { at, fr, len } from '../film/timeline';
import type { Timed } from '../film/timeline';
import { COPY } from './copy';
import { SCENE_PLAN } from './plan';
import type { SceneKind } from './plan';

// 화면 자리 — 1080×1920. 위 머리 자리 안전선 269px 아래(글 위 끝 >= 280), 아래 앱 글자 자리 1428px 위(글 아래 끝 <= 1410),
// 오른쪽 SNS 단추 안전선 x <= 908
export const SAFE = { left: 72, right: 908, top: 280, bottom: 1410 };
export const CX = (SAFE.left + SAFE.right) / 2;
export const COL = SAFE.right - SAFE.left;
// 색 — 순수 흑 ↔ 에디토리얼 종이. 포인트 #E11D48는 진행 줄 · 인용 막대 · 자연 속도 표시 · 반말 막대 · 댓글 상자에만 쓴다.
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
export const TOTAL_FRAMES = fr(TOTAL); // 708
/** 그 프레임의 장면 — 초를 견주면 소수 오차로 한 장 밀릴 수 있어 프레임 번호로 고른다 */
export const sceneAt = (frame: number) => SCENES.find((s) => frame < fr(s.to)) ?? SCENES[SCENES.length - 1];

// 소진 발음과 맞춘 강조 구간(초) — 천천히 · 자연스럽게 · 반말
export const SLOW: readonly [number, number] = [8.38, 9.43];
export const NAT: readonly [number, number] = [9.85, 10.9];
export const CASUAL: readonly [number, number] = [16.8, 18.0];
// 획순 구간
export const PEN_FROM = 6.3;
export const PEN_TO = 9.2;

// 한글 획 — 낱말 사이는 띄어 한 줄로 [start, end]에 꽉 채워 쓴다. 획 길이 · 획 사이 · 음절 사이의 비율은 자연 속도 그대로다.
const GAP = 14;
const WORD_GAP = 72;
export type Phrase = { strokes: Timed[]; s: number; sylX: number[]; cy: number };
const strokeDur = (d: string) => Math.min(0.2, Math.max(0.08, len(d) / 1350));
const moveDur = (a: string, b: string) => {
  const p = at(a, 1), q = at(b, 0);
  return Math.min(0.11, Math.max(0.04, Math.hypot(q[0] - p[0], q[1] - p[1]) / 3000));
};
export const phrase = (words: readonly string[], cy: number, start: number, end: number, maxS: number): Phrase => {
  const sizes = words.map((w) => [...w].length);
  const n = sizes.reduce((a, b) => a + b, 0);
  const s = Math.min(maxS, Math.floor((COL - (n - words.length) * GAP - (words.length - 1) * WORD_GAP) / n));
  const widths = sizes.map((k) => k * s + (k - 1) * GAP);
  const total = widths.reduce((a, b) => a + b, 0) + (words.length - 1) * WORD_GAP;
  const raw: { d: string; syl: number }[] = [];
  const sylX: number[] = [];
  let x = CX - total / 2;
  let base = 0;
  words.forEach((w, i) => {
    const built = nameStrokes(w, x + widths[i] / 2, cy, s, GAP, `cm-${i}-${w}`);
    built.strokes.forEach((st) => raw.push({ d: st.d, syl: base + st.syl }));
    sylX.push(...built.sylX);
    base += sizes[i];
    x += widths[i] + WORD_GAP;
  });
  const natural: [number, number][] = [];
  let t = 0;
  raw.forEach((st, i) => {
    if (i > 0) t += moveDur(raw[i - 1].d, st.d) + (st.syl !== raw[i - 1].syl ? 0.16 : 0);
    natural.push([t, t + strokeDur(st.d)]);
    t += strokeDur(st.d);
  });
  const k = (end - start) / t;
  return { s, sylX, cy, strokes: raw.map((st, i) => ({ ...st, t: [start + natural[i][0] * k, start + natural[i][1] * k] as const })) };
};
export const WRITE = phrase(COPY.write.words, 700, PEN_FROM, PEN_TO, 140);
