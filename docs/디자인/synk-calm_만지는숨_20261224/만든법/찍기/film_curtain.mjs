// 커튼 시안 영상 대본: 첫 화면 → 누르고 떼기 두 번 → 함께 두 숨 → 손을 떼고 한 숨 → 마지막 숨 → 끝 화면
export default async ({ w, h, eval: ev, frame }) => {
  const FPS = 30, ph = w < 800; const x = ph ? w * .56 : w * .62, y = ph ? h * .60 : h * .56; let u = 0; const pos = () => { u += 1 / FPS; return [x + Math.sin(u * .9) * 5, y + Math.cos(u * .7) * 4]; };
  for (let i = 0; i < 3.8 * FPS; i += 1) await frame(); const hold = async (a, b) => { for (let i = 0; i < a * FPS; i += 1) await frame(pos()); for (let i = 0; i < b * FPS; i += 1) await frame(null); };
  await hold(1.9, 2.4); await hold(2.0, 2.4);
  for (let i = 0; i < 60 * FPS; i += 1) { const s = await ev(() => ({ v: window.calm.S.view, r: window.calm.S.rising, p: window.calm.S.phase, b: window.calm.S.breath })); if (s.p === '4true') break; const on = s.v !== 'lead' || s.p === '' || (+s.p[0] < 3 && s.r && s.b < .985); await frame(on ? pos() : null); }
  await ev(() => { const { S, course } = window.calm; const last = course.list.at(-1); S.start = S.t - last.at + .02; S.awake = 0; }); for (let i = 0; i < 1.4 * FPS; i += 1) await frame(null, false);
  await ev(() => { const { S, course } = window.calm; const last = course.list.at(-1); S.start = S.t - last.at + .02; }); for (let i = 0; i < 40 * FPS; i += 1) { await frame(); if ((await ev(() => window.calm.S.view)) === 'end') break; } for (let i = 0; i < 6.5 * FPS; i += 1) await frame();
};
