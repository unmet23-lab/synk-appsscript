// 게임을 치는 로봇 둘. simulate는 화면 없이 셈만 돌리고, sit은 진짜 화면 앞에 앉아 노트마다 칠 때를 타이머로 걸어 둔다.
// know: 말을 아는 만큼(1이면 모두), sd: 손의 흔들림(초), miss: 놓치는 비율
const seeded = (s) => () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
/** 화면 없이 한 판을 친다. run은 judge.mjs의 createRun이 만든 것. mash면 아무 줄이나 쉬지 않고 두드린다 */
export function simulate(chart, run, { know = 1, sd = .016, late = .004, miss = 0, seed = 11, mash = false } = {}) {
  const r = seeded(seed), bell = () => (r() + r() + r() + r() + r() + r() - 3) / .7071, acts = [];
  if (mash) for (let t = 0; t < chart.notes.at(-1).end + .3; t += .055) acts.push({ t, lane: Math.floor(r() * chart.lanes), any: true });
  else for (const n of chart.notes) {
    if (n.right === false || r() < miss) continue; let lane = n.lane; if (n.part === 'choose' && r() > know) lane = chart.notes[chart.groups[n.group].notes[r() < .5 ? 0 : 1]].lane;
    const t = n.t + Math.max(-.11, Math.min(.11, bell() * sd + late)); acts.push({ t, n, lane, blind: n.part === 'recall' && r() > know }); if (n.kind === 'hold') acts.push({ t: n.end, up: true, lane });
  }
  acts.sort((a, b) => a.t - b.t);
  for (const a of acts) {
    run.advance(a.t); if (a.up) { run.release(a.lane, a.t); continue; } let { lane } = a; const tile = chart.tileAt(a.t);
    if (a.n?.part === 'recall') { if (!tile) continue; lane = tile.lanes[a.blind ? Math.floor(r() * tile.lanes.length) : Math.max(0, tile.text.indexOf(a.n.text))]; }
    run.press(lane, a.t, tile ? tile.text[tile.lanes.indexOf(lane)] : null); if (a.any) run.release(lane, a.t + .03);
  }
  run.advance(chart.notes.at(-1).end + 3); return run.score();
}
export function sit(game, { know = 1, sd = .016, late = .004, miss = 0, seed = 11, until = 1e9, skip = [] } = {}) {
  const g = game.inside, r = seeded(seed), bell = () => (r() + r() + r() + r() + r() + r() - 3) / .7071, done = new Set();
  const tick = () => {
    if (g.state === 'end') return; setTimeout(tick, 40); if (g.state !== 'play') return; const now = performance.now(), t = g.audio.at(now), { chart } = g;
    for (const n of chart.notes) if (n.charge !== undefined && !done.has(n.k) && n.charge > t - .1 && n.charge < t + .12) { done.add(n.k); if (r() < miss || skip.some(([a, b]) => n.t >= a && n.t <= b)) continue; setTimeout(() => { g.strike(n.lane, performance.now()); setTimeout(() => g.lift(n.lane, performance.now()), (n.t - n.charge + .06) * 1000); }, Math.max(0, (n.charge + bell() * sd - t) * 1000)); }
    for (const n of chart.notes) {
      if (n.t < t - .02 || done.has(n.k)) continue; if (n.t > t + .12 || n.t > until) break; done.add(n.k); if (n.right === false) continue;
      let lane = n.lane, text = n.text; if (n.part === 'choose' && r() > know) { const w = chart.notes[chart.groups[n.group].notes[r() < .5 ? 0 : 1]]; lane = w.lane; }
      const s = Math.max(-.11, Math.min(.11, bell() * sd + late)), wait = Math.max(0, (n.t + s - t) * 1000), gone = r() < miss || skip.some(([a, b]) => n.t >= a && n.t <= b); if (gone) continue;
      setTimeout(() => {
        const at = performance.now(); if (n.part === 'recall') { const tile = chart.tileAt(g.audio.at(at)); if (!tile) return; let i = tile.text.indexOf(n.text); if (r() > know) i = Math.floor(r() * tile.lanes.length); lane = tile.lanes[Math.max(0, i)]; }
        g.strike(lane, at); setTimeout(() => g.lift(lane, performance.now()), n.kind === 'hold' ? Math.max(60, (n.end - n.t) * 1000) : 70);
      }, wait);
    }
  };
  tick();
}
