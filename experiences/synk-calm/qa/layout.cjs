// 여러 크기 × 네 장면 × 세 화면에서 글, 단추, 젤리, 구슬이 서로 겹치거나 화면 밖으로 나가는지 잰다(그림은 찍지 않는다)
const PART = {
  a: [[1440, 900], [1280, 720], [1024, 768], [1280, 600], [1024, 600], [960, 540], [900, 500]],
  b: [[861, 700], [800, 600], [700, 520], [600, 520], [844, 390], [932, 430], [740, 360], [844, 300], [667, 320], [568, 300], [568, 260]],
  c: [[390, 844], [430, 932], [360, 640], [375, 667], [320, 568], [320, 460], [412, 915], [540, 720], [768, 1024], [820, 1180]],
  d: [[1024, 1366], [1920, 1080], [2560, 1300], [1366, 768], [1536, 864], [280, 653], [600, 960], [344, 882]],
};
module.exports = { parts: Object.keys(PART), run: async (part, { open, flaw }) => {
  const sizes = PART[part];
  const pg = await open('?mode=reset&from=platform', sizes[0][0], sizes[0][1], 1);
  await pg.waitForTimeout(1300);
  await pg.addStyleTag({ content: '.calm, .calm * { transition: none !important }' }); // 다 바뀐 뒤의 자리를 잰다
  for (const [w, h] of sizes) {
    await pg.setViewportSize({ width: w, height: h });
    await pg.waitForFunction(([W, H]) => { const at = window.__synkCalmDebug.stage.size; return innerWidth === W && innerHeight === H && Math.abs(at.w - W) < 1 && Math.abs(at.h - H) < 1; }, [w, h], { timeout: 8000 }); // 바쁜 PC에서는 무대가 늦게 따라온다
    await pg.waitForTimeout(120);
    const out = await pg.evaluate(async () => {
      const { app, stage, session } = window.__synkCalmDebug;
      const nap = (ms) => new Promise((r) => { setTimeout(r, ms); });
      const W = innerWidth; const H = innerHeight;
      const found = [];
      const box = (sel, { text = true } = {}) => {
        const e = document.querySelector(sel);
        if (!e || e.hidden || !e.offsetParent && getComputedStyle(e).position !== 'fixed') return null;
        const cs = getComputedStyle(e);
        if (cs.display === 'none' || cs.visibility === 'hidden') return null;
        let op = 1; for (let p = e; p && !p.classList.contains('view'); p = p.parentElement) op *= Number(getComputedStyle(p).opacity);
        if (op < 0.05) return null;
        let r;
        if (text) { const g = document.createRange(); g.selectNodeContents(e); r = g.getBoundingClientRect(); } else r = e.getBoundingClientRect();
        if (!r.width || !r.height) return null;
        return { sel, l: r.left, t: r.top, r: r.right, b: r.bottom };
      };
      /** 여러 줄 제목은 줄마다 글자가 있는 만큼만 잰다. 칸 너비로 재면 빈 오른쪽까지 겹친 것으로 센다 */
      const rowsOf = (sel, k) => { const e = document.querySelector(sel); const out = []; const walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); while (walk.nextNode()) { const g = document.createRange(); g.selectNodeContents(walk.currentNode); const r = g.getBoundingClientRect(); if (r.width && r.height) out.push(trim({ sel: `${sel} 「${walk.currentNode.data.trim().slice(0, 6)}」`, l: r.left, t: r.top, r: r.right, b: r.bottom }, k)); } return out; };
      const hit = (a, b, gap = 0) => a && b && a.l < b.r + gap && b.l < a.r + gap && a.t < b.b + gap && b.t < a.b + gap;
      const say = (what, a, b) => found.push(`${what}: ${a?.sel || ''}[${a ? [a.l, a.t, a.r, a.b].map(Math.round).join(',') : ''}]${b ? ` ↔ ${b.sel || ''}[${[b.l, b.t, b.r, b.b].map(Math.round).join(',')}]` : ''}`);
      const inside = (what, list) => list.forEach((a) => { if (a && (a.l < -0.5 || a.r > W + 0.5 || a.t < -0.5 || a.b > H + 0.5)) say(`${what} 화면 밖`, a); });
      const apart = (what, list, gap = 0) => { for (let i = 0; i < list.length; i += 1) for (let j = i + 1; j < list.length; j += 1) if (hit(list[i], list[j], gap)) say(`${what} 겹침`, list[i], list[j]); };
      // 글줄은 줄 높이에 빈틈이 있으므로 위아래로 조금 줄여서 본다
      const trim = (a, k = 0.16) => { if (!a) return a; const cut = (a.b - a.t) * k; return { ...a, t: a.t + cut, b: a.b - cut }; };
      /** 젤리 위나 곁에 선 글은 윤곽에도 구슬에도 닿지 않는다. 넓은 화면에서는 젤리의 왼쪽 끝에서도 떨어져 있다 */
      const above = (what, a, room = 2) => { if (!a) return; let min = 1e9; for (let x = Math.max(0, a.l); x <= Math.min(W, a.r + (stage.spot.wide ? 10 : 0)); x += 2) { const y = stage.surfaceY(x); if (y < stage.spot.y0 - 1) min = Math.min(min, y); } if (a.b + room > min) say(`${what} 젤리에 닿음(${Math.round(min - a.b)}px)`, a); const { x, y, r } = stage.bead; const dx = Math.max(a.l - x, 0, x - a.r); const dy = Math.max(a.t - y, 0, y - a.b); if (Math.hypot(dx, dy) < r + 1) say(`${what} 구슬에 닿음(${Math.round(Math.hypot(dx, dy) - r)}px)`, a); };
      /** 젤리 아래에 놓인 글은 바닥선 아래에 있다 */
      const below = (what, a, room = 2) => { if (a && a.t < stage.spot.floor + room) say(`${what} 젤리 바닥에 닿음(${Math.round(a.t - stage.spot.floor)}px)`, a); };
      const names = ['reset', 'focus', 'recover', 'sleep'];

      for (let i = 0; i < 4; i += 1) {
        // ---- 첫 화면
        app.focusScene(i, { silent: true, immediate: true });
        stage.settle?.();
        await nap(60);
        const top = ['.home .brand', '.quiet-link svg', '.quiet-link span', '#previewToggle', '#homeMoreBtn'].map((s) => box(s, { text: false }));
        const title = rowsOf('#sceneNameText', 0.1);
        const feel = trim(box('#sceneFeel'));
        const dims = Array.from(document.querySelectorAll('.dims .dim')).map((n, k) => { n.dataset.k = k; return trim(box(`.dims .dim[data-k="${k}"]`), 0.06); });
        const row = box('#sceneRow', { text: false });
        const go = box('#playBtn', { text: false });
        const tag = `첫화면 ${names[i]}`;
        inside(tag, [...top, ...title, feel, ...dims, row, go]);
        apart(tag, [...top, ...title, feel, ...dims, row, go]);
        for (const a of [...title, feel]) above(tag, a);
        for (const d of dims) below(tag, d);
        const inBall = ['.ball-label', '.ball-min'].map((s) => box(s));
        for (const n of inBall) if (n && Math.hypot(Math.max(Math.abs(n.l - stage.bead.x), Math.abs(n.r - stage.bead.x)), Math.max(Math.abs(n.t - stage.bead.y), Math.abs(n.b - stage.bead.y))) > stage.bead.r + 1) say(`${tag} 글이 구슬 밖으로 나감`, n);
        if (stage.surfaceY(W - 1) < stage.spot.y0 - 1 || stage.surfaceY(1) < stage.spot.y0 - 1) say(`${tag} 젤리가 화면 밖으로 나감`, { sel: '젤리', l: stage.spot.from, t: 0, r: W, b: H });
        const labels = Array.from(document.querySelectorAll('.scenes .jelly-btn > span')).map((n, k) => { n.id = `lab${k}`; return box(`#lab${k}`); });
        apart(`${tag} 탭`, labels, 5);
        document.querySelectorAll('.scenes .jelly-btn').forEach((b, k) => { const r = b.getBoundingClientRect(); if (labels[k] && (labels[k].l < r.left - 0.5 || labels[k].r > r.right + 0.5)) say(`${tag} 탭 글이 칸을 넘음`, labels[k]); });

        // ---- 세션
        app.enterSession(app.protocol().id, { immediate: true });
        await nap(90);
        const g = document.querySelector('#guideLine');
        const longest = '배가 부드럽게 부풀었다 가라앉는 움직임만 느낍니다';
        g.textContent = longest;
        document.querySelector('#guideBlock').classList.add('is-on');
        if (app.root.dataset.count !== 'clock') document.querySelector('#kPhase').textContent = '한 번 더 깊이 들이마십니다';
        const spot = stage.spot;
        const bar = ['#backToHomeBtn', '#soundBtn', '#moreBtn'].map((s) => box(s, { text: false }));
        const back = box('#backToHomeBtn svg', { text: false });
        const num = trim(box('#kNum'), 0.2);
        const phase = trim(box('#kPhase'));
        const guide = trim(box('#guideLine'));
        const lines = guide ? Math.round((guide.b - guide.t) / 0.68 / parseFloat(getComputedStyle(g).lineHeight || 22)) : 1;
        const clock = box('#timerReadout'); const act = box('#primaryLabel');
        const tagS = `세션 ${names[i]}`;
        inside(tagS, [...bar, num, phase, guide, clock, act]);
        apart(tagS, [back, bar[1], bar[2], num, phase, guide, clock, act].filter(Boolean));
        if (lines > (W < 1100 ? 2 : 1)) say(`${tagS} 안내가 ${lines}줄`, guide);
        for (const a of [num, phase, guide, clock, act]) below(tagS, a);
        const bead = { sel: '숨이 다 찼을 때의 구슬', l: spot.nowX - spot.ball * spot.ppu, r: spot.nowX + spot.ball * spot.ppu, t: spot.crest - spot.ball * spot.ppu * 1.75, b: spot.crest };
        for (const a of bar) if (hit(a, bead, 0)) say(`${tagS} 구슬에 닿음`, a, bead);
        session.togglePause();
        app.render();
        await nap(40);
        const stop = box('#stopBtn', { text: false }); const res = box('#primaryActionBtn', { text: false }); const rest = box('#timerReadout');
        inside(`${tagS} 멈춤`, [rest, stop, res]);
        apart(`${tagS} 멈춤`, [rest, box('#stopBtn'), res, trim(box('#kNum'), 0.2), box('#kPhase'), box('#guideLine')]);

        // ---- 끝 화면
        session.stop();
        await nap(60);
        if (app.view !== 'done') { found.push(`${tagS}: 끝 화면으로 넘어가지 않음(${app.view})`); app.goHome(); continue; }
        const tagD = `끝 ${names[i]}`;
        app.done.place({ immediate: true });
        stage.settle?.();
        await nap(60);
        const meta = trim(box('#doneMeta')); const head = rowsOf('#doneHeading', 0.1); const ask = trim(box('#doneQuestion'));
        const again = box('#doneRestartBtn'); const home = box('#doneHomeBtn', { text: false });
        const dtop = [box('.done .brand', { text: false }), box('#doneRecordsBtn')];
        const low = trim(box('.lift-end.is-low')); const high = trim(box('.lift-end.is-high'));
        inside(tagD, [...dtop, meta, ...head, ask, again, home, low, high]);
        apart(tagD, [...dtop, meta, ...head, ask, again, home, low, high]);
        for (const a of [meta, ...head, ask]) above(tagD, a);
        for (const a of [low, high]) below(tagD, a);
        const slider = document.querySelector('#liftSlider');
        for (const key of ['1', '2', '3', '4', '5']) {
          slider.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
          stage.settle?.();
          await nap(50);
          const now = trim(box('#liftNow'), 0.05);
          inside(`${tagD} ${key}점`, [now]);
          apart(`${tagD} ${key}점`, [now, again, home, trim(box('.lift-end.is-low')), trim(box('.lift-end.is-high'))]);
          below(`${tagD} ${key}점`, now);
          for (const a of [meta, ...head, ask]) above(`${tagD} ${key}점`, a);
        }
        app.goHome();
        await nap(30);
      }
      return found;
    });
    for (const line of out) flaw(`흠   ${w}×${h}  ${line}`);
    if (!out.length) console.log(`좋음 ${w}×${h}`);
  }
} };
