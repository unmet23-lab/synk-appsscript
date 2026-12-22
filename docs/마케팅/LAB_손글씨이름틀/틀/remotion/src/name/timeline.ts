// LAB 손글씨이름 틀 시간표 — 첫 편(LAB_몽골이름한글2_mn_20261207, Батбаяр → 바트바야르)의 시간표를 음절 수와 상관없이 쓰게 펼쳤다.
// 이름 · 음절 · 소리 길이는 ./config.ts에서 온다(새편.mjs가 편마다 찍는다).
// 네이티브 몽골어 해설 3줄 + 한국어 음절 발음 + CC0 SFX 사전
import { nameStrokes, questionStrokes } from '../film/hangul';
import { at, fr, FPS, len, STICKER as BASE_STICKER, Timed, WRITE as BASE_WRITE } from '../film/timeline';
import { CONFIG } from './config';

const N = CONFIG.syllables.length;
// 두 번 적는 소리(config.ts double) — 여는 장면에서 「Л × 2?」로 걸고 규칙 구간에서 푼다(몽골 단독 편만)
type Double = { mark: string; jamo: string; right: [string, string]; wrong: [string, string]; at: number };
export const DOUBLE: Double | null = (CONFIG as { variant?: string }).variant === '단독' ? (CONFIG as { double?: Double }).double ?? null : null;
/** 세 글자까지의 두 번 적는 소리 편 — 번호 동그라미를 빼고 그 자리까지 글자와 발음 칩을 키운다 */
export const BIG_PAIR = DOUBLE !== null && N <= 3;
// 오른쪽 SNS 단추 안전선(<=920px) 안으로 깔끔하게 수납(중앙 492px, 폭 800px → x 92~892px)
export const STICKER = { ...BASE_STICKER, x: 92, w: 800 };
// 칸 크기는 음절 수에 맞춘다 — 다섯 칸은 첫 편과 같은 126px, 넷 이하는 156px, 여섯 넘으면 폭 720px 안으로 줄인다(이름표 흰 종이 752px 안 여유 · 2026-12-07 GA7 · CA1)
// 칸은 기본보다 20px 내려 위 발음 칩과 한글 획 사이를 21px 넘게 띄운다(2026-12-09 검수)
const GAP = 14;
// 세 칸 이하는 자리가 남아 176px로 크게 쓴다(2026-12-22) — 위 발음 칩과 21px, 아래 번호와 12px 사이는 그대로다
const BASE = { ...BASE_WRITE, cx: 492, cy: BASE_WRITE.cy + (N <= 3 ? 28 : 20), s: N >= 5 ? Math.min(126, Math.floor((720 - (N - 1) * GAP) / N)) : N <= 3 ? 176 : 156, gap: GAP };
export const WRITE = BIG_PAIR ? { ...BASE, cy: BASE_WRITE.cy + 68, s: 196 } : BASE;
export { at, fr, FPS, len };
export type { Timed };

const sylVo = (k: number) => (CONFIG.vo.syl[k] ?? 0.48);
export const VO = {
  hook: CONFIG.vo.hook,
  syl: CONFIG.syllables.map((_, k) => sylVo(k)),
  full: CONFIG.vo.full,
  rule: CONFIG.vo.rule,
  cta: CONFIG.vo.cta,
};
export const SYL_ID: string[] = CONFIG.syllables.map((_, k) => CONFIG.sylIds[k] ?? `s${k + 1}`);

const strokeDur = (d: string) => Math.min(0.2, Math.max(0.08, len(d) / 1350));
const moveDur = (a: string, b: string) => {
  const p = at(a, 1), q = at(b, 0);
  return Math.min(0.11, Math.max(0.04, Math.hypot(q[0] - p[0], q[1] - p[1]) / 3000));
};
const schedule = (strokes: { d: string; syl: number; j?: string }[], start: number, sylPause: number): Timed[] => {
  let t = start;
  return strokes.map((s, i) => {
    if (i > 0) t += moveDur(strokes[i - 1].d, s.d) + (s.syl !== strokes[i - 1].syl ? sylPause : 0);
    const out = { ...s, t: [t, t + strokeDur(s.d)] as const };
    t = out.t[1];
    return out;
  });
};

// 여는 장면(2026-12-22) — 같은 이름표가 첫 2초 동안 멈춰 있어 인스타 3초 유지가 55%에서 23%까지 떨어졌다. 편마다 하나를 골라 0초부터 움직인다(그림은 Opening.tsx).
//   쓰기먼저: 펜이 첫 글자를 화면 가득 쓰고 이름표로 넘어가 둘째 글자부터 잇는다 · 완성먼저: 마지막 획을 마무리한 종이가 쓸려 나가고 빈 이름표에 처음부터 쓴다 · 조립: 원래 말 조각이 한글로 뒤집힌다
// config.ts에 opening 칸이 없는 편과 TOP3는 예전 화면 그대로다. 소리와 화면 문구는 바꾸지 않는다.
export type OpeningKind = '쓰기먼저' | '완성먼저' | '조립';
const openingOf = (v: unknown): OpeningKind | null => (v === '쓰기먼저' || v === '완성먼저' || v === '조립' ? v : null);
export const OPENING: OpeningKind | null = (CONFIG as { variant?: string }).variant === 'TOP3' ? null : openingOf((CONFIG as { opening?: string }).opening);
const HOOK_START = 0.05;
const hookEnd = HOOK_START + VO.hook;
// 이름표로 넘어가는 때 — 쓰기먼저는 첫 글자를 다 쓴 뒤, 나머지는 펜이 첫 획(2.35초)을 긋기 조금 앞
// 두 번 적는 소리의 조립은 「Л × 2?」 물음을 1.2초 넘게 보게 0.65초 더 둔다
const open = OPENING === '쓰기먼저' ? Math.min(2.4, Math.max(1.9, hookEnd - 0.35)) : OPENING === '완성먼저' ? 1.25 : OPENING ? (OPENING === '조립' && DOUBLE ? 2.7 : 2.05) : 0;
// 이름표 장면이 보이기 시작하는 때 — 완성먼저는 종이가 쓸려 나가는 0.5초 동안 밑에 함께 보인다
const reveal = OPENING === '완성먼저' ? open - 0.5 : open;
// 첫 글자의 획을 a~b초에 걸쳐 천천히 쓴다(차례와 획 사이 비율은 그대로)
const stretch = (list: { d: string; syl: number; j?: string }[], a: number, b: number): Timed[] => {
  const natural = schedule(list, 0, 0);
  const k = (b - a) / natural[natural.length - 1].t[1];
  return natural.map((s) => ({ ...s, t: [a + s.t[0] * k, a + s.t[1] * k] as const }));
};

// 0.05s부터 네이티브 몽골어 훅이 흐르는 동안 첫 글자를 쓰기 시작 → 2.95s에 첫 음절 소리(쓰기먼저는 훅이 끝나자마자)
const n = nameStrokes(CONFIG.hangul, WRITE.cx, WRITE.cy, WRITE.s, WRITE.gap, CONFIG.mongolian.toLowerCase());
const strokes = OPENING === '쓰기먼저'
  ? [...stretch(n.strokes.filter((s) => s.syl === 0), -0.3, open - 0.14), ...schedule(n.strokes.filter((s) => s.syl > 0), open + 0.2, 0.24)]
  : OPENING === '완성먼저'
    ? [...stretch(n.strokes.filter((s) => s.syl === 0), open + 0.3, Math.max(open + 0.95, hookEnd - 0.1)), ...schedule(n.strokes.filter((s) => s.syl > 0), Math.max(open + 0.95, hookEnd - 0.1) + 0.24, 0.24)]
  : schedule(n.strokes, Math.max(2.35, open + 0.3), 0.24);
const sylEnd = n.sylX.map((_, k) => Math.max(...strokes.filter((s) => s.syl === k).map((s) => s.t[1])));
const W = { strokes, sylX: n.sylX, sylEnd, end: strokes[strokes.length - 1].t[1] };

/** 두 번 적는 소리의 획 — 「글자-그 글자의 획 번호」 → { side: 0 앞 글자의 받침 · 1 뒤 글자의 첫소리, q: 그 자모의 몇째 획 }. DOUBLE이 없으면 빈 표 */
export const PAIR: ReadonlyMap<string, { side: 0 | 1; q: number }> = (() => {
  const out = new Map<string, { side: 0 | 1; q: number }>();
  const J = DOUBLE?.jamo;
  if (!J) return out;
  const by = CONFIG.syllables.map((_, k) => n.strokes.filter((s) => s.syl === k).map((s) => s.j));
  for (let k = 0; k + 1 < by.length; k += 1) {
    const a = by[k], b = by[k + 1];
    if (a[a.length - 1] !== J || b[0] !== J) continue;
    let from = a.length - 1;
    while (from > 0 && a[from - 1] === J) from -= 1;
    for (let i = from; i < a.length; i += 1) out.set(`${k}-${i}`, { side: 0, q: i - from });
    for (let i = 0; i < b.length && b[i] === J; i += 1) out.set(`${k + 1}-${i}`, { side: 1, q: i });
    break;
  }
  if (!out.size) throw new Error(`두 번 적는 소리(${J})가 이웃한 두 글자의 받침과 첫소리에 없다 — config.ts double을 고친다`);
  return out;
})();
const pairSyl = [...PAIR.keys()].map((k) => Number(k.split('-')[0]));
export const PAIR_SYL: readonly [number, number] | null = pairSyl.length ? [Math.min(...pairSyl), Math.max(...pairSyl)] : null;

// 각 글자 다 쓴 직후 한국어 음절 소리 — 몽골어 훅이 끝난 뒤(hookEnd)에만, 앞 음절 소리가 끝나고 0.06초 뒤에만 시작한다(소리가 겹치지 않는다 · 2026-12-07 GA7)
const sylBase = OPENING === '쓰기먼저' || OPENING === '완성먼저' ? hookEnd : 2.95;
const syl: number[] = [];
sylEnd.forEach((t, k) => {
  const afterPrev = k > 0 ? syl[k - 1] + VO.syl[k - 1] + 0.06 : hookEnd;
  syl.push(Math.max(sylBase + k * 0.52, t + 0.02, hookEnd, afterPrev));
});
const last = syl.length - 1;
const full = Math.max(W.end + 0.15, syl[last] + VO.syl[last] + 0.15);
const five = full + 0.35;
const rule = full + VO.full + 0.18;
// 두 번 적는 소리 — 첫 문장에서 이름판의 두 자리를 차례로 물들인 뒤 큰 카드 두 장(Л × 2 · Л × 1)으로 넘긴다. 둘째 문장에 맞춰 아래 카드에 한 번만 적은 글자를 쓰고,
// 잘못 읽히는 소리는 그 낱말이 들리는 때에 띄운다. 이름판도 카드도 4초를 넘겨 서 있지 않고, 틀린 짝까지 읽을 시간을 0.7초 더 둔다(2026-12-22)
const paint: readonly [number, number] = [rule + 0.7, rule + 1.2];
const right = rule + 1.85;
const wrong = rule + Math.max(2.7, DOUBLE ? DOUBLE.at : 0);
const misread = wrong + 0.6;
const end = rule + VO.rule + (DOUBLE ? 0.7 : 0.25);

/** 견주는 카드 두 장의 자리 — 제목 띠(y 411) 아래부터 아래 안전선(y 1428) 위까지 */
export const CARD = { x: STICKER.x, w: STICKER.w, h: 400, top: [478, 914] as const };
const pairWord = (word: string, row: 0 | 1, seed: string) => {
  const m = [...word].length;
  const s = Math.min(172, Math.floor((352 - (m - 1) * 8) / m));
  const cx = CARD.x + 38 + 176, cy = CARD.top[row] + 246;
  const made = nameStrokes(word, cx, cy, s, 8, seed);
  return { s, cx, cy, strokes: made.strokes };
};
/** 위 카드는 이름판의 글자 그대로(hi = 두 번 적는 소리의 획), 아래 카드는 한 번만 적은 글자를 새로 쓴다. DOUBLE이 없으면 null */
export const PAIR_CARD = DOUBLE ? (() => {
  const seed = CONFIG.mongolian.toLowerCase();
  const a = pairWord(DOUBLE.right[0], 0, seed), b = pairWord(DOUBLE.wrong[0], 1, seed);
  const seen = new Map<number, number>();
  const strokes = a.strokes.map((x) => {
    const q = seen.get(x.syl) ?? 0;
    seen.set(x.syl, q + 1);
    return { ...x, hi: DOUBLE.right[0] === CONFIG.hangul && PAIR.has(`${x.syl}-${q}`) };
  });
  return { right: { ...a, strokes }, wrong: { ...b, strokes: stretch(b.strokes, wrong - 0.12, wrong + 0.58) } };
})() : null;

const QS = questionStrokes(BASE.cx, BASE.cy, 186);
const q0 = end + 0.3;
const q0d = Math.min(0.45, len(QS[0]) / 950);
const Q: Timed[] = [
  { d: QS[0], syl: 0, t: [q0, q0 + q0d] },
  { d: QS[1], syl: 0, t: [q0 + q0d + 0.1, q0 + q0d + 0.18] },
];
const cta = end + 0.15;
const comment = end + 0.85;
const link = end + 2.0;
const total = Math.ceil(Math.max(cta + VO.cta + 0.65, end + 2.6) * 2) / 2;

export const NAME = {
  // 화면 이름(일본어 가나 등 display가 있으면 그것) — display 칸이 없는 옛 NameConfig와 섞여도 타입 검사가 깨지지 않게 읽는다(GA3)
  mn: ('display' in CONFIG ? (CONFIG as { display?: string }).display : undefined) ?? CONFIG.mongolian,
  mnSyl: [...CONFIG.mnSyllables],
  src: CONFIG.syllables.map((h, k) => CONFIG.pieces[k] ?? h),
  hot: CONFIG.syllables.map((_, k) => Boolean(CONFIG.hot[k])),
  rule: [...CONFIG.rule],
};
const sylStart = n.sylX.map((_, k) => strokes.filter((s) => s.syl === k)[0].t[0]);
export const T = { hook: HOOK_START, open, reveal, slap: 0.18, sylStart, syl, full, five, rule, paint, right, wrong, misread, end, cta, comment, link, total };
export { W };
export const QMARK = Q;
export const TOTAL_FRAMES = fr(total);
