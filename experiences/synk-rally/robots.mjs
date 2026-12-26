// 로봇 다섯. 손은 똑같이 정확하고, 길을 어떻게 아는지만 다르다.
//  know  말을 알아듣는다
//  see   말을 모르고 눈에 보이는 길만 보고 꺾는다
//  guess 말이 나오면 아무거나 하나를 찍고, 길이 보이면 고쳐 잡는다
//  sweep 말이 나오면 왼쪽, 오른쪽, 위, 아래를 차례로 훑다가 불이 켜지면 멈춘다. 알아듣지 않고 네 쪽을 다 해 보는 손이 이득을 보지 않는지 재는 로봇이다
//  word  「왼쪽」 「오른쪽」 한 마디만 주워듣는다(SYNK LEVEL의 문장이 문형까지 알아야 되는지 재는 로봇)
import { SIGHT, TURN, curve, rng } from './road.mjs';
import { TICK, glow, share, start, step } from './sim.mjs';

const REACT = { ear: 0.38, eye: 0.25 }, WIPE = [[-0.8, 0], [0.8, 0], [0, 1], [0, -1]];

export function robot(kind, seed = 1, wipe = 0.33) {
  const r = rng(seed * 101 + 7), past = []; let done = -1, from = 0, guess = null, input = { x: 0, y: 0 }, aim = { x: 0, y: 0 };
  return (g) => {
    const { lap } = g, p = lap.parts[g.ask]; aim.x = 0; aim.y = 0;
    // 눈: 불이 켜진 길은 멀리까지, 꺼진 길은 전조등이 닿는 데까지만 보인다
    let far = SIGHT; for (let d = SIGHT; d < 170; d += 6) { if (glow(g, g.s + d) < 0.3) break; far = d; }
    let seen = 0, near = far; for (let d = 0; d <= far; d += 3) { const k = curve(lap, g.s + d); if (Math.abs(k) > 0.004) { near = Math.min(near, d); if (Math.abs(k) > Math.abs(seen)) seen = k; if (d - near > 40) break; } }
    past.push([g.t, seen]); while (past.length > 2 && past[1][0] <= g.t - REACT.eye) past.shift(); seen = past[0][1];
    const byEye = Math.abs(seen) > 0.004 ? Math.sign(seen) * (Math.abs(seen) > 0.024 ? 0.95 : Math.abs(seen) > 0.0145 ? 0.66 : 0.36) : 0;
    aim.x = byEye;
    const talking = g.talk && p && g.talk.call.index >= p.call, at = talking ? g.talk.at + g.heard(lap.calls[p.call], p, g) + REACT.ear : Infinity;
    // 길 이름으로 부르는 갈림길은 예고 표지판을 읽고 나서 고른다
    const act = (q) => { if (q.kind === 'slow') { aim.x = 0; aim.y = -1; } else if (q.kind === 'fast') { aim.x = 0; aim.y = 1; } else if (q.kind === 'fork') aim.x = q.signs?.[0] && g.s < q.s0 - 100 ? 0 : q.dir * 0.8; else if (q.kind === 'after') aim.x = g.s > q.gate - 3 ? q.dir * 0.8 : 0; else aim.x = q.dir * TURN[q.n].need; };
    const inTurn = lap.parts.find((q) => q.kind === 'turn' && g.s > q.s0 && g.s < q.s1 - 6);
    if (kind === 'know' && talking && g.t >= at && !inTurn && g.s > p.s0 - 150) act(p);
    if (kind === 'know' && inTurn) aim.x = inTurn.dir * TURN[inTurn.n].need;
    if (kind === 'guess' && talking && g.t >= at && !inTurn && Math.abs(byEye) < 0.1 && g.s < p.s0) {
      if (done !== p.index) { done = p.index; const o = p.kind === 'fork' ? ['L', 'R'] : ['L', 'R', 'slow', 'fast'], a = o[Math.floor(r() * o.length)]; guess = { kind: a.length > 1 ? a : 'turn', dir: a === 'L' ? -1 : 1, n: p.sized ? 1 + Math.floor(r() * 3) : 2 }; }
      if (guess) act(guess);
    }
    if (kind === 'sweep' && talking && !inTurn && Math.abs(byEye) < 0.1 && g.s < p.s0 + 6) {
      if (done !== p.index) { done = p.index; from = g.t + 0.3; } const lit = g.result[p.index].level > 0.3, [x, y] = WIPE[Math.floor(Math.max(0, g.t - from) / wipe) % 4];
      if (g.t > from && !lit) { aim.x = p.kind === 'fork' && g.s > p.s0 - 40 ? -0.8 : x; aim.y = p.kind === 'fork' && g.s > p.s0 - 40 ? 0 : y; }
    }
    const word = kind === 'word' && talking && g.t >= at && !inTurn && g.s > p.s0 - 150 ? /왼쪽|오른쪽/.exec(lap.calls[p.call].ko ?? '')?.[0] : null; if (word && Math.abs(byEye) < 0.1) aim.x = word === '왼쪽' ? -0.7 : 0.7;
    if ((kind === 'see' || (kind === 'word' && !word)) && p?.kind === 'fork' && g.s > p.s0 - 40) { if (done !== p.index) { done = p.index; guess = { dir: r() < 0.5 ? -1 : 1 }; } aim.x = guess.dir * 0.8; }
    const f = 1 - Math.exp(-TICK / 0.05); input.x += (aim.x - input.x) * f; input.y += (aim.y - input.y) * f; return input;
  };
}

export function run(lap, kind, { seed = 1, hand = 'normal', limit = 420, heard } = {}) {
  const g = start(lap, { hand, heard }), bot = robot(kind, seed), log = { bump: 0, boost: 0, cat: 0, train: 0, call: 0 };
  while (!g.done && g.t < limit) { step(g, bot(g)); for (const e of g.events) if (e.type in log) log[e.type]++; }
  const n = lap.parts.length, right = g.result.filter((q) => q.level > 0.3).length, first = g.result.filter((q) => q.level > 0.999).length;
  return { kind, done: g.done, seconds: +g.t.toFixed(1), light: +share(g).toFixed(3), right, first, parts: n, ...log, mean: +(g.s / g.t).toFixed(1) };
}
