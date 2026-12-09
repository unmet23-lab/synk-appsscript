// LAB 손글씨이름 틀 시간표 — 첫 편(LAB_몽골이름한글2_mn_20261207, Батбаяр → 바트바야르)의 시간표를 음절 수와 상관없이 쓰게 펼쳤다.
// 이름 · 음절 · 소리 길이는 ./config.ts에서 온다(새편.mjs가 편마다 찍는다).
// 네이티브 몽골어 해설 3줄 + 한국어 음절 발음 + CC0 SFX 사전
import { nameStrokes, questionStrokes } from '../film/hangul';
import { at, fr, FPS, len, STICKER as BASE_STICKER, Timed, WRITE as BASE_WRITE } from '../film/timeline';
import { CONFIG } from './config';

const N = CONFIG.syllables.length;
// 오른쪽 SNS 단추 안전선(<=920px) 안으로 깔끔하게 수납(중앙 492px, 폭 800px → x 92~892px)
export const STICKER = { ...BASE_STICKER, x: 92, w: 800 };
// 칸 크기는 음절 수에 맞춘다 — 다섯 칸은 첫 편과 같은 126px, 넷 이하는 156px, 여섯 넘으면 폭 720px 안으로 줄인다(이름표 흰 종이 752px 안 여유 · 2026-12-07 GA7 · CA1)
// 칸은 기본보다 20px 내려 위 발음 칩과 한글 획 사이를 21px 넘게 띄운다(2026-12-09 검수)
const GAP = 14;
export const WRITE = { ...BASE_WRITE, cx: 492, cy: BASE_WRITE.cy + 20, s: N >= 5 ? Math.min(126, Math.floor((720 - (N - 1) * GAP) / N)) : 156, gap: GAP };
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
const schedule = (strokes: { d: string; syl: number }[], start: number, sylPause: number): Timed[] => {
  let t = start;
  return strokes.map((s, i) => {
    if (i > 0) t += moveDur(strokes[i - 1].d, s.d) + (s.syl !== strokes[i - 1].syl ? sylPause : 0);
    const out = { ...s, t: [t, t + strokeDur(s.d)] as const };
    t = out.t[1];
    return out;
  });
};

// 0.05s부터 네이티브 몽골어 훅이 흐르는 동안 첫 글자를 쓰기 시작 → 2.95s에 첫 음절 소리
const n = nameStrokes(CONFIG.hangul, WRITE.cx, WRITE.cy, WRITE.s, WRITE.gap, CONFIG.mongolian.toLowerCase());
const strokes = schedule(n.strokes, 2.35, 0.24);
const sylEnd = n.sylX.map((_, k) => Math.max(...strokes.filter((s) => s.syl === k).map((s) => s.t[1])));
const W = { strokes, sylX: n.sylX, sylEnd, end: strokes[strokes.length - 1].t[1] };

// 각 글자 다 쓴 직후 한국어 음절 소리 — 몽골어 훅이 끝난 뒤(hookEnd)에만, 앞 음절 소리가 끝나고 0.06초 뒤에만 시작한다(소리가 겹치지 않는다 · 2026-12-07 GA7)
const HOOK_START = 0.05;
const hookEnd = HOOK_START + VO.hook;
const syl: number[] = [];
sylEnd.forEach((t, k) => {
  const afterPrev = k > 0 ? syl[k - 1] + VO.syl[k - 1] + 0.06 : hookEnd;
  syl.push(Math.max(2.95 + k * 0.52, t + 0.02, hookEnd, afterPrev));
});
const last = syl.length - 1;
const full = Math.max(W.end + 0.15, syl[last] + VO.syl[last] + 0.15);
const five = full + 0.35;
const rule = full + VO.full + 0.18;
const end = rule + VO.rule + 0.25;

const QS = questionStrokes(WRITE.cx, WRITE.cy, 186);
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
export const T = { hook: HOOK_START, slap: 0.18, sylStart, syl, full, five, rule, end, cta, comment, link, total };
export { W };
export const QMARK = Q;
export const TOTAL_FRAMES = fr(total);
