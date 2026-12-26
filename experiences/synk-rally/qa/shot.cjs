// 화면 찍기: 로봇이 정한 때까지 달리게 하고 그 자리를 찍는다.
//   node qa/shot.cjs <나갈 폴더> <이름> <폭x높이[@곱기]> <때,때,…> [주소 덧말]
//   때: ready 첫 장면 · 12.5 달린 지 몇 초 · s533 그 자리에 닿으면 · end3 도착하고 몇 초 · rest 쉬는 화면
//   멀리 건너뛸 때는 셈만 하고, 찍기 3초 앞부터 그린다
const { mkdirSync } = require('node:fs'), { join } = require('node:path'), { open } = require('./open.cjs');
const [out, name, size, marks, query = 'bot=know'] = process.argv.slice(2); mkdirSync(out, { recursive: true });
open({ size, query }, async (p) => {
  for (const m of marks.split(',')) {
    const st = await p.evaluate(async (m) => {
      const r = window.rally, wait = () => new Promise((f) => setTimeout(f)); let n = 0; const draw = r.view.draw, run = async (go, near = () => true) => { while (go() && n++ < 60000) { r.view.draw = near() ? draw : () => r.stat; r.frame(1 / 60); if (n % 90 === 0) await wait(); } r.view.draw = draw; };
      if (m === 'ready') for (let i = 0; i < 30; i++) r.frame(1 / 60); else if (m === 'rest') { r.go(); await run(() => r.phase !== 'run'); r.pause(); } else if (m.startsWith('end')) { r.go(); await run(() => r.phase !== 'end', () => r.g.s > r.g.lap.finish - 80); const sec = +m.slice(3); window.after ??= 0; while (window.after < sec) { r.frame(1 / 60); window.after += 1 / 60; if (Math.random() < 0.02) await wait(); } } else if (/^s\d/.test(m)) { r.go(); const at = +m.slice(1); await run(() => r.phase !== 'end' && r.g.s < at, () => r.g.s > at - 70); } else { r.go(); await run(() => r.phase !== 'end' && r.g.t < +m, () => r.g.t > +m - 3); }
      r.view.gl.finish(); return { phase: r.phase, t: +r.g.t.toFixed(2), s: Math.round(r.g.s), v: +r.g.v.toFixed(1), x: +r.g.x.toFixed(2), ...r.stat };
    }, m);
    await p.evaluate(() => new Promise((f) => requestAnimationFrame(() => { if (window.rally.phase !== 'end') window.rally.frame(1e-4); f(); }))); await p.screenshot({ path: join(out, `${name}-${m}.png`) }); console.log(name, m, JSON.stringify(st));
  }
}).catch((e) => { console.error(e); process.exit(1); });
