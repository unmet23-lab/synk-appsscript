#!/usr/bin/env node
// 만나면 벌어지는 일을 한 짝씩 돌려 골목 자리만 몇 장씩 찍는다: node qa/acts.mjs <나갈 폴더> [너비x높이@곱기] [움직임 이름,…|짝,…|all] [찍을 때(초),…]
import { mkdirSync } from 'node:fs';
import { open } from './hand.mjs';
import { meet, PAIRS } from '../app/lines.mjs';

const [out, size = '390x844@1.5', what = 'all', when = '0.5,1.1,1.8,2.6'] = process.argv.slice(2), [, w, h, d] = size.match(/(\d+)x(\d+)@?([\d.]+)?/).map(Number), times = when.split(',').map(Number); mkdirSync(out, { recursive: true });
const all = PAIRS.map((k) => meet(...k.replace(/[^가-힣]/g, ''))), first = new Map(); for (const m of all) if (!first.has(m.act)) first.set(m.act, m);
const jobs = what === 'all' ? [...first.values()] : what.split(',').map((q) => (/^[가-힣]{2}$/.test(q) ? meet(...q) : first.get(q))).filter(Boolean);
await Promise.all([0, 1, 2].map(async (k) => {
  const mine = jobs.filter((_, i) => i % 3 === k); if (!mine.length) return; const hand = await open({ w, h, dpr: d || 1, url: '?from=play&lang=en' });
  try {
    await hand.wait(6000); const clip = await hand.page.evaluate(() => { const v = globalThis.hangul.view(), r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.left, y: Math.max(0, r.top + (v.top - 1.35) * v.k), width: r.width, height: (1.35 + 0.42) * v.k }; });
    for (const m of mine) {
      await hand.page.evaluate(([a, b]) => { const P = globalThis.hangul.play; P.quiet = true; globalThis.tried = 'go'; P.try(a, b).then((ok) => { globalThis.tried = ok ? 'done' : 'cut'; }, (e) => { globalThis.tried = String(e.stack ?? e).slice(0, 300); }); }, [m.a, m.b]); let t0 = Date.now();
      for (const [i, t] of times.entries()) { await hand.wait(Math.max(0, t * 1000 - (Date.now() - t0))); await hand.shot(`${out}/${m.act}_${m.a}${m.b}_${i}.png`, { clip }); }
      await hand.page.waitForFunction(() => globalThis.tried !== 'go', null, { timeout: 6000 }).catch(() => {}); const end = await hand.page.evaluate(() => globalThis.tried), took = ((Date.now() - t0) / 1000).toFixed(1); console.log(`${m.act} ${m.a}${m.b} ${m.text} ${took}초 ${end}`); await hand.wait(250);
    }
  } finally { if (hand.bad.length) console.log('흠', [...new Set(hand.bad)].slice(0, 8).join('\n')); await hand.close(); }
}));
