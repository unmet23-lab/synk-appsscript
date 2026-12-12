// 손글씨이름 TOP3 변주 시간표(2026-12-09) — 댓글 요청 세 이름을 차례로 쓰고(카운트다운 3 · 2 · 1) 끝에 댓글 안내.
// 이름 · 음절은 ./config.ts의 items(새편.mjs가 찍는다 — 쓰는 순서대로, 마지막이 요청 1위)에서 온다. items가 없으면 단독 이름 하나로 그린다.
import { nameStrokes, questionStrokes } from '../film/hangul';
import { at, fr, len, WRITE as BASE_WRITE } from '../film/timeline';
import type { Timed } from '../film/timeline';
import { CONFIG } from './config';
import type { NameItem } from './config';

const GAP = 14;
const CX = 492;
const CY = BASE_WRITE.cy + 20;
const sizeOf = (n: number) => (n >= 5 ? Math.min(126, Math.floor((720 - (n - 1) * GAP) / n)) : 156);

// TOP3 편은 items가 꼭 셋이어야 한다 — 모자라거나 남으면 카운트다운 · 순번 음성(t1~t3)이 어긋나니 렌더 전에 멈춘다(GA4).
// 단독 · 뜻풀이 편은 Film.tsx가 이 파일을 다시 내보내느라 읽기만 하므로 검사하지 않는다.
if (CONFIG.variant === 'TOP3' && (!Array.isArray(CONFIG.items) || CONFIG.items.length !== 3)) throw new Error('TOP3 변주는 items 3개가 필요합니다');

export const ITEMS: NameItem[] = CONFIG.items && CONFIG.items.length
  ? CONFIG.items
  : [{ name: CONFIG.mongolian, display: CONFIG.display, hangul: CONFIG.hangul, syllables: CONFIG.syllables, origSyllables: CONFIG.mnSyllables, pieces: CONFIG.pieces, hot: CONFIG.hot }];

const strokeDur = (d: string) => Math.min(0.2, Math.max(0.08, len(d) / 1350));
const moveDur = (a: string, b: string) => {
  const p = at(a, 1), q = at(b, 0);
  return Math.min(0.11, Math.max(0.04, Math.hypot(q[0] - p[0], q[1] - p[1]) / 3000));
};
const schedule = (strokes: { d: string; syl: number }[], start: number, sylPause: number): Timed[] => {
  let t = start;
  return strokes.map((s, i) => {
    if (i > 0) t += moveDur(strokes[i - 1].d, s.d) + (s.syl !== strokes[i - 1].syl ? sylPause : 0);
    const out = { ...s, t: [t, t + strokeDur(s.d)] as const };
    t = out.t[1];
    return out;
  });
};

export const HOOK = 0.05;
const hookEnd = HOOK + CONFIG.vo.hook;

export type Top3Slot = {
  item: NameItem;
  rank: number; // 화면 카운트다운 숫자(3 → 2 → 1)
  s: number;
  start: number; // 숫자가 붙는 때
  strokes: Timed[];
  sylX: number[];
  sylStart: number[];
  syl: number[]; // 음절 소리 시작
  sylVo: number[];
  full: number; // 이름 전체 소리 시작
  fullVo: number;
  end: number; // 이 이름 칸이 끝나는 때(다음 이름이 붙는다)
};

const slots: Top3Slot[] = [];
let cursor = 1.6;
ITEMS.forEach((item, i) => {
  const N = item.syllables.length;
  const s = sizeOf(N);
  const n = nameStrokes(item.hangul, CX, CY, s, GAP, `${item.name.toLowerCase()}-${i}`);
  // 첫 이름은 훅 해설이 끝난 뒤에 붙인다 — 긴 다국어 훅이 첫 칸 획 · 음절 소리와 겹치지 않는다(A2)
  const start = i === 0 ? Math.max(1.6, hookEnd + 0.15) : cursor;
  const strokes = schedule(n.strokes, start + 0.55, 0.2);
  const sylEnd = n.sylX.map((_, k) => Math.max(...strokes.filter((x) => x.syl === k).map((x) => x.t[1])));
  // 소리 길이는 실제 획 음절 수(n.sylX) 기준으로 맞춘다 — syllables와 한글 글자 수가 어긋나도 NaN이 퍼지지 않는다(A4)
  const sylVo = n.sylX.map((_, k) => { const v = item.vo?.syl?.[k]; return typeof v === 'number' && Number.isFinite(v) ? v : 0.48; });
  const syl: number[] = [];
  sylEnd.forEach((t, k) => {
    const afterPrev = k > 0 ? syl[k - 1] + (sylVo[k - 1] ?? 0.45) + 0.06 : i === 0 ? hookEnd : start + 0.3;
    syl.push(Math.max(t + 0.02, afterPrev));
  });
  const last = syl.length - 1;
  const fullVo = item.vo?.full ?? 1.4;
  const full = Math.max(strokes[strokes.length - 1].t[1] + 0.15, syl[last] + (sylVo[last] ?? 0.45) + 0.15);
  const end = full + fullVo + 0.55;
  slots.push({ item, rank: ITEMS.length - i, s, start, strokes, sylX: n.sylX, sylStart: n.sylX.map((_, k) => strokes.filter((x) => x.syl === k)[0].t[0]), syl, sylVo, full, fullVo, end });
  cursor = end + 0.1;
});
export const SLOTS = slots;

const end = slots[slots.length - 1].end + 0.1;
const QS = questionStrokes(CX, CY, 186);
const q0 = end + 0.3;
const q0d = Math.min(0.45, len(QS[0]) / 950);
export const QMARK3: Timed[] = [
  { d: QS[0], syl: 0, t: [q0, q0 + q0d] },
  { d: QS[1], syl: 0, t: [q0 + q0d + 0.1, q0 + q0d + 0.18] },
];
const cta = end + 0.15;
// 끝 길이는 링크(end + 2.0)와 그 효과음이 다 나온 뒤까지 — 짧은 vo.cta에서도 잘리지 않는다(GA5)
export const T3 = { hook: HOOK, slap: 0.18, end, cta, comment: end + 0.85, link: end + 2.0, total: Math.ceil(Math.max(cta + CONFIG.vo.cta + 0.65, end + 2.6) * 2) / 2, cx: CX, cy: CY };
export const TOP3_FRAMES = fr(T3.total);
/** 지금(초) 쓰는 이름 칸 — 끝 화면이면 null */
export const slotAt = (t: number): Top3Slot | null => (t >= end ? null : slots.find((x) => t < x.end) ?? slots[slots.length - 1]);
