#!/usr/bin/env node
// 장난을 하나씩 돌려 골목 자리만 몇 장씩 찍는다: node qa/gags.mjs <나갈 폴더> [너비x높이@곱기] [말,…|all] [몽글|노야|비토|유주|솔리오] [찍을 때(초),…]
import { mkdirSync } from 'node:fs';
import { open } from './hand.mjs';
import { WORDS, LIST } from '../app/words.mjs';
import { PRANK } from '../app/gags.mjs';

const [out, size = '390x844@1.5', what = 'all', who = '몽글', when = '0.3,0.7,1.1,1.5,1.9,2.3,2.7,3.1,3.6,4.2'] = process.argv.slice(2), [, w, h, d] = size.match(/(\d+)x(\d+)@?([\d.]+)?/).map(Number), times = when.split(',').map(Number); mkdirSync(out, { recursive: true });
const NAME = { 노야: 'noya', 비토: 'bito', 유주: 'yuzu', 솔리오: 'solio' }, jobs = (what === 'all' ? LIST : what.split(',')).filter((q) => PRANK[q]);
await Promise.all([0, 1, 2].map(async (k) => {
  const mine = jobs.filter((_, i) => i % 3 === k); if (!mine.length) return; const hand = await open({ w, h, dpr: d || 1, url: '?from=play&lang=en&bare=1' });
  try {
    await hand.wait(3500); const clip = await hand.page.evaluate(() => { const v = globalThis.hangul.view(), r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.left, y: Math.max(0, r.top + (v.top - 1.55) * v.k), width: r.width, height: (1.55 + 0.30) * v.k }; });
    await hand.page.evaluate(async ([name]) => { const g = globalThis.hangul, { stage: S, play: P } = g; for (const T of [...P.side]) P.drop(T); if (!name) return; await g.art.sheet(g.art.where(name)); const G = S.guest; G.set = name; G.mood = 'none'; G.feel('idle'); G.hidden = false; G.x = P.guestX; G.y = G.y0 = -0.10; }, [NAME[who]]);
    for (const word of mine) {
      await hand.page.evaluate(async ([word, set, z, guest]) => {
        const g = globalThis.hangul, { stage: S, play: P } = g, T = S.thing; const p = g.art.where(set); if (p) await g.art.sheet(p); T.clear(); T.word = word; T.big = 1; T.hidden = false; T.grow.jump(1); T.home[0] = guest ? -0.30 : T.home[0]; T.x.jump(T.home[0]); T.y.jump(T.home[1]); P.rest(T, word); T.size.jump(T.home[2] * z); T.size.to = T.size.x;
        globalThis.tried = 'go'; P.prank(T, guest ? S.guest : S.M).then((ok) => { globalThis.tried = ok ? 'done' : 'cut'; }, (e) => { globalThis.tried = String(e.stack ?? e).slice(0, 300); });
      }, [word, WORDS[word].set, WORDS[word].size, who !== '몽글']); const t0 = Date.now();
      for (const [i, t] of times.entries()) { await hand.wait(Math.max(0, t * 1000 - (Date.now() - t0))); await hand.shot(`${out}/${LIST.indexOf(word).toString().padStart(2, '0')}_${word}_${i}.png`, { clip }); }
      await hand.page.waitForFunction(() => globalThis.tried !== 'go', null, { timeout: 7000 }).catch(() => {}); const end = await hand.page.evaluate(() => { const { M, guest: G } = globalThis.hangul.stage; return `${globalThis.tried} 몸 ${[M, G].map((A) => [A.x, A.y, A.roll, A.size, A.flat.to, A.fat.to].map((n) => n.toFixed(2)).join('/')).join(' ')}`; }); console.log(`${word} ${PRANK[word]} ${((Date.now() - t0) / 1000).toFixed(1)}초 ${end}`); await hand.wait(500);
    }
  } finally { if (hand.bad.length) console.log('흠', [...new Set(hand.bad)].slice(0, 8).join('\n')); await hand.close(); }
}));
