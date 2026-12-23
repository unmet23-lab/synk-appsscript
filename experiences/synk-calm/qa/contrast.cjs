// 젤리와 구슬, 바닥에 고인 빛 위에 놓인 글마다 글자를 지운 바탕을 찍어 그 글의 색과의 대비를 잰다
const path = require('path');
const { PNG } = require(path.join(path.dirname(require.resolve('playwright-core/package.json', { paths: [path.resolve(__dirname, '../../..')] })), 'lib/utilsBundle'));
const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
module.exports = { parts: ['pc', 'm'], run: async (part, { open, flaw }) => {
  const [w, h] = part === 'm' ? [390, 844] : [1440, 900];
  const pg = await open('?mode=reset', w, h, 1);
  await pg.waitForTimeout(1300);
  const measure = async (tag, sels) => {
    const boxes = await pg.evaluate((list) => list.flatMap((s) => Array.from(document.querySelectorAll(s)).map((e, i) => { const g = document.createRange(); g.selectNodeContents(e); const r = g.getBoundingClientRect(); const cs = getComputedStyle(e); return { s: `${s}${i || ''}`, x: r.left, y: r.top, w: r.width, h: r.height, size: parseFloat(cs.fontSize), weight: cs.fontWeight, text: e.textContent, ink: (() => { let op = 1; for (let p = e; p && p.classList && !p.classList.contains('view'); p = p.parentElement) op *= Number(getComputedStyle(p).opacity); const v = cs.color.match(/[\d.]+/g).map(Number); return [v[0], v[1], v[2], (v[3] ?? 1) * op]; })() }; })).filter((b) => b.w > 1 && b.ink[3] > 0.02), sels);
    await pg.addStyleTag({ content: '.view * { color: transparent !important; text-shadow: none !important } .view .dim { --rule: transparent !important } .view .lift-rule { visibility: hidden }' }).then((t) => t.evaluate((n) => { n.id = 'nocolor'; }));
    await pg.waitForTimeout(260);
    const shot = PNG.sync.read(await pg.screenshot());
    await pg.evaluate(() => document.querySelector('#nocolor').remove());
    for (const b of boxes) {
      let worst = 99; let sum = 0; let n = 0;
      for (let y = Math.round(b.y + b.h * 0.2); y < b.y + b.h * 0.85; y += 2) for (let x = Math.round(b.x); x < b.x + b.w; x += 3) {
        if (x < 0 || y < 0 || x >= shot.width || y >= shot.height) continue;
        const i = (y * shot.width + x) * 4;
        const light = (rgb) => 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
        const under = [0, 1, 2].map((k) => shot.data[i + k]);
        const [L, M] = [light(under), light(under.map((v, k) => v + (b.ink[k] - v) * b.ink[3]))];
        const c = (Math.max(L, M) + 0.05) / (Math.min(L, M) + 0.05); worst = Math.min(worst, c); sum += c; n += 1;
      }
      const big = b.size >= 24 || (b.size >= 18.66 && Number(b.weight) >= 700);
      const need = big ? 3 : 4.5;
      (worst < need ? flaw : console.log)(`${worst < need ? '흠  ' : '좋음'} ${part} ${tag} ${b.s} 「${b.text.slice(0, 10)}」 ${b.size.toFixed(1)}px/${b.weight} 가장 낮은 곳 ${worst.toFixed(1)} 평균 ${(sum / n).toFixed(1)} (필요 ${need})`);
    }
  };
  for (const [i, id] of ['reset', 'focus', 'recover', 'sleep'].entries()) {
    await pg.evaluate((k) => { const { app, stage } = window.__synkCalmDebug; app.goHome(); app.focusScene(k, { silent: true, immediate: true }); stage.settle(); }, i);
    await pg.waitForTimeout(700);
    await measure(`첫화면 ${id}`, ['.ball-label', '.ball-min', '.dim-word', '.dim-sec', '.dim-sec small', '#sceneFeel']);
    await pg.evaluate(() => { const { app } = window.__synkCalmDebug; app.enterSession(app.protocol().id, { immediate: true }); });
    await pg.waitForTimeout(1100);
    await measure(`세션 ${id}`, ['#kNum', '.unit', '#kPhase', '#guideLine', '#timerReadout']);
    await pg.evaluate(() => { const { session, stage } = window.__synkCalmDebug; session.stop(); stage.settle(); document.querySelector('#liftSlider').dispatchEvent(new KeyboardEvent('keydown', { key: '3', bubbles: true })); stage.settle(); });
    await pg.waitForTimeout(1000);
    await measure(`끝 ${id}`, ['.lift-end', '.lift-now', '#doneMeta', '#doneQuestion', '#doneRestartBtn > span']);
  }
} };
