#!/usr/bin/env node
// 한국어를 모르는 손 둘을 견준다: 가장 밝은 글자를 톡 누르는 손과 아무 글자나 톡 누르는 손. 화면 없이 돈다: node qa/bright.mjs [누르는 횟수=40] [되풀이=3]
import { alley, dice } from '../tests/alley.mjs';
const N = Number(process.argv[2] ?? 40), runs = Number(process.argv[3] ?? 3);
for (const how of ['밝은', '아무']) {
  let word = 0, fresh = 0, real = 0, asks = 0, came = 0, spent = 0, t = 0;
  for (let s = 1; s <= runs; s += 1) {
    const rnd = dice(s * 71), g = await alley({ all: false }), { play: P, letters: L } = g; await g.run(3); const log0 = P.log.length, t0 = g.clock.t, m0 = P.made.size; let who = null;
    for (let i = 0; i < N; i += 1) {
      const line = L.list.filter((l) => l.state === 'line' && l.born <= 0).map((l) => l.ch); if (!line.length) { await g.run(1); continue; }
      const hot = Object.entries(L.hot ?? {}).filter(([c]) => line.includes(c)), top = Math.max(0, ...hot.map((e) => e[1])), pool = how === '밝은' && hot.length ? hot.filter((e) => e[1] === top).map((e) => e[0]) : line;
      const now = P.asks.on?.who ?? null; if (now) spent += 1; if (now && now !== who) came += 1; who = now;
      L.send(pool[Math.floor(rnd() * pool.length)]); await g.run(0.9); await g.run(9, () => !P.going); await g.run(0.8);
    }
    const log = P.log.slice(log0); word += log.filter((q) => q.make).length; real += log.filter((q) => q.real).length; fresh += P.made.size - m0; asks += P.asks.done.length; t += g.clock.t - t0;
  }
  console.log(`${how} 글자를 ${N}번: 말이 된 것 ${(word / runs).toFixed(1)}번, 새말 ${(fresh / runs).toFixed(1)}개, 몸짓 말 ${(real / runs).toFixed(1)}번, 찾아온 손님 ${(came / runs).toFixed(1)}, 풀린 부탁 ${(asks / runs).toFixed(1)}(하나에 손 ${(spent / Math.max(1, asks)).toFixed(1)}번), 걸린 때 ${(t / runs).toFixed(0)}초`);
}
