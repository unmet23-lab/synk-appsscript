// 시간표와 화면 자리 — 장면 차례는 plan.ts, 문구는 copy.ts, 소리는 config.ts. 한글 획순은 src/film/hangul.ts(댓글한줄한글 1편과 같은 엔진).
import { nameStrokes } from '../film/hangul';
import { at, fr, len } from '../film/timeline';
import type { Timed } from '../film/timeline';
import { COPY } from './copy';
import { SCENE_PLAN } from './plan';
import type { SceneKind } from './plan';

// 화면 자리 — 1080×1920. 글 · 머리글 · 카드는 x 72~908, y 280~1410 안(흐름 폭까지 넣어서).
export const SAFE = { left: 72, right: 908, top: 280, bottom: 1410 };
export const CX = (SAFE.left + SAFE.right) / 2;
export const COL = SAFE.right - SAFE.left;
// 색 — 순수 흑 ↔ 에디토리얼 종이. 포인트 #E11D48는 진행 줄 · 인용 막대 · 획순 펜 끝 · 자연 속도 표시 · 반말 강조에만 쓴다.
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
export const TOTAL_FRAMES = fr(TOTAL); // 828
/** 그 프레임의 장면 — 초를 견주면 소수 오차로 한 장 밀릴 수 있어 프레임 번호로 고른다 */
export const sceneAt = (frame: number) => SCENES.find((s) => frame < fr(s.to)) ?? SCENES[SCENES.length - 1];

// 글 층 흐름 — 초당 12px(10~15px 안). 장면 가운데 때에 제 자리를 지나므로 흐름 폭은 ±(장면 길이 / 2 × 12)px다.
export const DRIFT = 12;
// 획순 장면(write)만 초당 18px(16px 이상) — 획이 천천히 그려지는 6.0~9.5초에도 화면이 0.5초마다 넉넉히 바뀌게 한다.
// 흐름 폭 ±78px: 쓰기 칸 위 끝 520 → 442, 발음 바 아래 끝 1212 → 1290으로 안전선 280~1410 안이다.
export const WRITE_DRIFT = 18;
export const driftOf = (s: Scene) => (s.kind === 'write' ? WRITE_DRIFT : DRIFT);
export const driftReach = (s: Scene) => ((s.to - s.from) / 2) * driftOf(s);

// 소진 발음과 맞춘 강조 구간(초) — 천천히(Удаан) · 자연 속도(Жирийн) · 반말
export const SLOW: readonly [number, number] = [10.45, 11.37];
export const NAT: readonly [number, number] = [11.95, 12.83];
export const CASUAL: readonly [number, number] = [20.05, 21.01];
// 획순 구간 · 완성 · 반말 카드 강조 시작
export const PEN_FROM = 6.0;
export const PEN_TO = 10.2;
export const DONE_AT = 10.25;
export const CASUAL_ON = 17.8;

// 키릴 발음은 화면에 한 덩이로만 보인다(음절 나눔 강조 없음 — 진행은 Удаан · Жирийн 바가 맡는다). 음절 나눔이 문구표 글자와 어긋나면 렌더 전에 멈춘다
if (COPY.write.cyrlSyl.join('') !== COPY.write.cyrl) throw new Error('cyrlSyl이 문구표 cyrl과 다르다');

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
    const built = nameStrokes(w, x + widths[i] / 2, cy, s, GAP, `s2-${i}-${w}`);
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
// 괜찮아요 네 칸 — 한 칸 180px, 칸 위 끝 520 · 아래 끝 700(흐름 ±52px를 더해도 안전선 안)
export const WRITE = phrase(COPY.write.words, 610, PEN_FROM, PEN_TO, 180);
