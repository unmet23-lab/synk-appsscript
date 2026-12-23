// 끝 화면으로 넘어갈 때 글이 보이기 시작한 뒤로 솟아오르는 젤리와 구슬에 닿는지, 실제 시간으로 매 장 잰다
module.exports = { parts: ['전부'], run: async (part, { open, flaw }) => {
  const one = async (mode, w, h) => {
    const pg = await open(`?mode=${mode}&view=session`, w, h, 1);
    await pg.waitForTimeout(2600 + Math.random() * 2500);
    const r = await pg.evaluate(() => new Promise((done) => {
      const d = window.__synkCalmDebug; const { stage } = d; const rows = [];
      const nodes = [['물음', '#doneQuestion'], ['왼끝', '.lift-end.is-low'], ['오른끝', '.lift-end.is-high'], ['때', '#doneMeta']];
      const t0 = performance.now();
      d.session.stop();
      const tick = () => {
        const t = performance.now() - t0;
        for (const [name, sel] of nodes) {
          const n = document.querySelector(sel);
          let o = 1; for (let p = n; p && p.classList; p = p.parentElement) o *= Number(getComputedStyle(p).opacity);
          if (o < 0.04) continue;
          const b = n.getBoundingClientRect();
          const rg = document.createRange(); rg.selectNodeContents(n); const tr = rg.getBoundingClientRect();
          let gap = tr.top - stage.spot.floor; // 젤리 아래의 글은 바닥선에서 잰다
          if (gap < 0) {
            // 젤리 위에 뜬 글은 윤곽까지, 곁에 선 글(넓은 화면)은 젤리의 왼쪽 끝까지 잰다
            let top = 1e9; for (let x = tr.left; x <= tr.right + (stage.spot.wide ? 8 : 0); x += 3) { const y = stage.surfaceY(x); if (y < stage.spot.y0 - 1) top = Math.min(top, y); }
            const k = stage.bead; const dx = Math.max(tr.left - k.x, 0, k.x - tr.right); const dy = Math.max(tr.top - k.y, 0, k.y - tr.bottom);
            gap = Math.min(top === 1e9 ? stage.spot.from - tr.right : top - tr.bottom, Math.hypot(dx, dy) - k.r);
          }
          rows.push([name, Math.round(t), +o.toFixed(2), +gap.toFixed(1)]);
        }
        if (t < 2200) requestAnimationFrame(tick); else done(rows);
      };
      requestAnimationFrame(tick);
    }));
    for (const name of ['물음', '왼끝', '오른끝', '때']) {
      const mine = r.filter((x) => x[0] === name); if (!mine.length) { if (name !== '물음' || h > 600) flaw(`흠   ${mode} ${w}x${h} ${name} 안 보임`); continue; }
      const worst = mine.reduce((a, b) => (b[3] < a[3] ? b : a)); const last = mine[mine.length - 1];
      (worst[3] < 0 ? flaw : console.log)(`${worst[3] < 0 ? '흠  ' : '좋음'} ${mode} ${w}x${h} ${name}: 가장 가까울 때 ${worst[3]}px (${worst[1]}ms, 진하기 ${worst[2]}), 다 앉은 뒤 ${last[3]}px, 처음 보인 때 ${mine[0][1]}ms`);
    }
    await pg.close();
  };
  await Promise.all([one('reset', 390, 844), one('sleep', 390, 844), one('focus', 320, 568), one('recover', 1440, 900)]);
} };
