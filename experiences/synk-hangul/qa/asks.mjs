#!/usr/bin/env node
// 부탁마다 답마다 손으로 만들어 주고 장면을 찍는다: node qa/asks.mjs <나갈 폴더> [390x844@1] [부탁 번호:말,… | all] [초,…]
// 말을 +로 이으면(1:밥+국+무) 앞의 것을 차례로 다 준 뒤 마지막 말만 찍는다
import { mkdirSync } from 'node:fs';
import { open } from './hand.mjs';
import { ASKS } from '../app/cast.mjs';
import { split } from '../app/hangul.mjs';

const [out, size = '390x844@1', which = 'all', at = '0.9,2.2,3.4,4.8'] = process.argv.slice(2), [w, h, dpr] = size.split(/[x@]/).map(Number), secs = at.split(',').map(Number); mkdirSync(out, { recursive: true });
const jobs = which === 'all' ? ASKS.flatMap((a, k) => a.want.map((q) => [k, q])) : which.split(',').map((q) => { const [k, word] = q.split(':'); return [Number(k), word]; });
async function worker() {
  for (let j = jobs.shift(); j; j = jobs.shift()) {
    const [k, word] = j, hand = await open({ w, h, dpr: dpr || 1, url: `?from=play&ask=${k}` }), all = word.split('+'), last = all.pop(), name = `${k}${ASKS[k].who}_${word}`, put = async (q) => { for (const ch of split(q).filter(Boolean)) { await hand.tap(ch); await hand.wait(420); } }, clip = { x: 0, y: 0, width: w, height: Math.round(h * (w < h ? 0.60 : 0.72)) };
    try {
      await hand.wait(1200); await hand.page.evaluate(() => globalThis.hangul.play.more(['ㅅ', 'ㄷ'])); await hand.wait(2400); await hand.shot(`${out}/${name}_0.png`, { clip }); for (const q of all) { await hand.make(q); await hand.wait(6500); } await (all.length ? hand.make(last) : put(last));
      const t0 = Date.now(); for (const [i, s] of secs.entries()) { await hand.wait(Math.max(0, s * 1000 - (Date.now() - t0))); await hand.shot(`${out}/${name}_${i + 1}.png`, { clip }); }
      const log = await hand.page.evaluate(() => globalThis.hangul.play.log.filter((l) => l.ask).map((l) => `${l.word} ${l.ok ? '좋음' : '아님'}`)); console.log(name, log.join(', ') || '받지 않음', hand.bad.length ? `흠 ${[...new Set(hand.bad)].slice(0, 2).join(' / ')}` : '');
    } catch (e) { console.log(name, String(e).slice(0, 200)); } finally { await hand.close(); }
  }
}
await Promise.all([worker(), worker(), worker()]);
