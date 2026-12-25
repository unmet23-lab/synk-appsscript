// 가야금 시안 영상 대본: 첫 화면 → 줄 하나 → 쓸어 올리고 내리기 두 번 → 함께 두 숨 → 손을 떼고 → 마지막 숨 → 끝 화면
export default async ({ w, h, eval: ev, frame }) => {
  const FPS = 30, ph = w < 800; const ease = (k) => .5 - .5 * Math.cos(Math.PI * Math.min(1, Math.max(0, k))); const x = w * (ph ? .64 : .58);
  const lines = () => ev((x) => { const e = window.calm.engine; return Array.from({ length: 12 }, (_, i) => e.to(0, e.y(i, e.at(x, 0)[0]))[1]); }, x);
  for (let i = 0; i < 4.6 * FPS; i += 1) await frame(); let L = await lines(); for (let i = 0; i <= 9; i += 1) await frame([x + i * .3, L[7] - 2 - i * 1.1]); for (let i = 0; i < 1.6 * FPS; i += 1) await frame(null);
  L = await lines(); const lo = L[11] + 24, hi = L[0] - 24; const run = async (a, b, secs) => { const n = Math.round(secs * FPS); for (let i = 1; i <= n; i += 1) { const k = i / n; await frame([x + 12 * Math.sin(k * 3), a + (b - a) * ease(k)]); } };
  await run(lo, hi, 2.0); await run(hi, lo, 2.5); await run(lo, hi, 2.0); await run(hi, lo, 2.5); let k = 0;
  for (let i = 0; i < 60 * FPS; i += 1) { const s = await ev(() => ({ v: window.calm.S.view, b: window.calm.S.breath, p: window.calm.S.phase })); if (s.p === '4true') break; k += (s.b - k) * (s.v === 'lead' ? .2 : .06); const on = s.v !== 'lead' || s.p === '' || +s.p[0] < 2; await frame(on ? [x + 6 * Math.sin(i * .02), lo + (hi - lo) * k] : null); }
  await ev(() => { const { S, course } = window.calm; const last = course.list.at(-1); S.start = S.t - last.at + .02; S.awake = 0; }); for (let i = 0; i < 1.2 * FPS; i += 1) await frame(null, false);
  await ev(() => { const { S, course } = window.calm; const last = course.list.at(-1); S.start = S.t - last.at + .02; }); for (let i = 0; i < 40 * FPS; i += 1) { await frame(); if ((await ev(() => window.calm.S.view)) === 'end') break; } for (let i = 0; i < 6.5 * FPS; i += 1) await frame();
};
