// LAB 2순위 09:00 칸 첫 편(2026-12-07): 몽골 이름 → 한글(Батбаяр → 바트바야르)
// 네이티브 몽골어(gemini-3.8-flash-tts mn-MN) 해설 3줄 + 한국어 음절 발음 + CC0 SFX 사전
import { nameStrokes, questionStrokes } from '../film/hangul';
import { at, fr, FPS, len, STICKER as BASE_STICKER, Timed, WRITE as BASE_WRITE } from '../film/timeline';

// 오른쪽 SNS 단추 안전선(<=920px) 안으로 깔끔하게 수납(중앙 492px, 폭 800px → x 92~892px)
export const STICKER = { ...BASE_STICKER, x: 92, w: 800 };
export const WRITE = { ...BASE_WRITE, cx: 492, s: 126, gap: 14 };
export { at, fr, FPS, len };
export type { Timed };

export const VO = {
  hook: 2.837,
  syl: [0.436, 0.526, 0.436, 0.48, 0.501],
  full: 1.432,
  rule: 4.784,
  cta: 4.003,
};
export const SYL_ID = ['b1', 't2', 'b1', 'y4', 'r5'];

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

// 0.05s부터 네이티브 몽골어 훅(2.84s)이 흐르는 동안 첫 글자 ㅂ을 1.95s부터 천천히 쓰기 시작 → 2.95s에 첫 음절 소리(겹침 0!)
const n = nameStrokes('바트바야르', WRITE.cx, WRITE.cy, WRITE.s, WRITE.gap, 'batbayar');
const strokes = schedule(n.strokes, 2.35, 0.24);
const sylEnd = n.sylX.map((_, k) => Math.max(...strokes.filter((s) => s.syl === k).map((s) => s.t[1])));
const W = { strokes, sylX: n.sylX, sylEnd, end: strokes[strokes.length - 1].t[1] };

// 각 글자 다 쓴 직후 한국어 음절 소리(mn_hook 끝 2.89s 이후로 보장)
const syl = sylEnd.map((t, k) => Math.max(2.95 + k * 0.52, t + 0.02));
const full = Math.max(W.end + 0.15, syl[4] + VO.syl[4] + 0.15);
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
const total = Math.ceil((cta + VO.cta + 0.65) * 2) / 2;

export const NAME = { mn: 'Батбаяр', src: ['ба', 'т', 'ба', 'я', 'р'], hot: [false, true, false, false, true] };
const sylStart = n.sylX.map((_, k) => strokes.filter((s) => s.syl === k)[0].t[0]);
export const T = { hook: 0.05, slap: 0.18, sylStart, syl, full, five, rule, end, cta, comment, link, total };
export { W };
export const QMARK = Q;
export const TOTAL_FRAMES = fr(total);
