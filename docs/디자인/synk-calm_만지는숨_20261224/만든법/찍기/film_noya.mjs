// 노야 시안 영상 대본: 첫 화면 → 손끝으로 두 번 → 함께 두 숨 → 손을 떼고 → 마지막 숨 → 끝 화면
export default async ({ w, h, eval: ev, frame, time }) => {
  const FPS = 30, ph = w < 800; const ease = (k) => .5 - .5 * Math.cos(Math.PI * Math.min(1, Math.max(0, k)));
  for (let i = 0; i < 4.4 * FPS; i += 1) await frame();
  const spot = await ev(() => { const { engine, S } = window.calm; const c = engine.plate.hand; return { a: engine.to(...c[0]), b: engine.to(...c[2]) }; });
  const x = ph ? w * .80 : spot.a[0] + 60, lo = ph ? h * .70 : h * .72, hi = ph ? h * .43 : h * .32; const at = (k, u) => [x + Math.sin(u * 2.1) * (ph ? 9 : 22) - k * (ph ? 22 : 40), lo + (hi - lo) * k]; let u = 0;
  const go = async (from, to, secs) => { const n = Math.round(secs * FPS); for (let i = 1; i <= n; i += 1) { u += 1 / FPS; await frame(at(from + (to - from) * ease(i / n), u)); } };
  await go(0, 0, .15); await go(0, 1, 1.8);
  // 위로 쓸고 손을 떼면 그때부터 고르릉거린다
  for (let i = 0; i < 2.2 * FPS; i += 1) await frame(); await go(0, 0, .1); await go(0, 1, 1.8); await go(1, 0, 2.3);
  // 이끌기 시작하면 손끝이 노야의 숨을 따라간다
  let k = 0; const lead = async (until) => { for (let i = 0; i < 40 * FPS; i += 1) { u += 1 / FPS; const s = await ev(() => ({ v: window.calm.S.view, b: window.calm.S.breath, i: window.calm.course ? window.calm.S.phase : '' })); k += (s.b - k) * (s.v === 'lead' ? .16 : .06); if (until(s)) return; await frame(at(Math.min(1, Math.max(0, k)), u)); } };
  await lead((s) => s.v === 'lead' && s.i === '2true' && s.b > .5); for (let i = 0; i < 40 * FPS; i += 1) { const s = await ev(() => window.calm.S.phase); if (s === '4true') break; await frame(null); }
  // 가운데를 건너뛰고 마지막 숨 하나와 끝 화면
  await ev(() => { const { S, course } = window.calm; const last = course.list.at(-1); S.start = S.t - last.at + .02; S.awake = 0; }); for (let i = 0; i < 1.2 * FPS; i += 1) await frame(null, false);
  await ev(() => { const { S, course } = window.calm; const last = course.list.at(-1); S.start = S.t - last.at + .02; }); for (let i = 0; i < 40 * FPS; i += 1) { await frame(); if ((await ev(() => window.calm.S.view)) === 'end') break; } for (let i = 0; i < 7.5 * FPS; i += 1) await frame();
};
