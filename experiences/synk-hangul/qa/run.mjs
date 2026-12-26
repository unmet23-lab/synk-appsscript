#!/usr/bin/env node
// 첫 1분부터 4급까지 이어서 눌러 보는 손님. 시계를 제 손으로 넘겨 십 분 놀이를 한두 분에 끝낸다: node qa/run.mjs [너비x높이@곱기=390x844@1] [찍을 폴더] [처음=fire] [en|mn] [빨리]
// 말을 아는 사람의 빠르기로 논다: 글자 하나에 1.1초, 벌어진 일을 끝까지 보고 다음 말을 만든다. 끝에 「빨리」를 붙이면 다 보지 않고 넘어가는 성급한 손님이 된다. 마지막에 새말과 말한 횟수를 센다.
import fs from 'node:fs';
import path from 'node:path';
import { open } from './hand.mjs';
import { split } from '../app/hangul.mjs';

const [size = '390x844@1', dir = '', from = 'fire', lang = 'en', pace = ''] = process.argv.slice(2), HURRY = pace === '빨리', [, w, h, d] = size.match(/(\d+)x(\d+)@?([\d.]+)?/), PACE = HURRY ? 600 : 1100;
const hand = await open({ w: Number(w), h: Number(h), dpr: Number(d ?? 1), url: `?from=${from}&lang=${lang}`, before: (page) => page.clock.install() }), { page } = hand; if (dir) fs.mkdirSync(dir, { recursive: true });
let n = 0; const notes = [], t0 = Date.now(), G = (f, a) => page.evaluate(f, a), run = (ms) => page.clock.runFor(ms), say = (t) => { notes.push(t); console.log(t); };
let most = 0; const weigh = async () => { most = Math.max(most, await G(() => globalThis.hangul.art.total)); };
const shot = async (name) => { await weigh(); if (dir) { await run(40); await hand.shot(path.join(dir, `${String(n++).padStart(2, '0')}_${name}.png`)); } };
const until = async (test, arg, most = 30) => { for (let i = 0; i < most * 5; i += 1) { if (await G(test, arg)) return true; await run(200); } say(`못 갔다: ${String(test).slice(0, 90)} ${arg ?? ''}`); await shot('막힘'); return false; };
const now = () => G(() => { const g = globalThis.hangul, p = g.play; return { t: g.clock.t, here: g.menu.here, at: g.story.now?.at, word: g.letters.word(), parts: g.letters.parts(), ask: p.asks.on?.who ?? null, asks: p.asks.done.length, busy: Boolean(p.busy), made: p.made.size, seen: p.seen.size }; });
const at = async (x, y) => G(([a, b]) => { const v = globalThis.hangul.view(), r = document.querySelector('canvas').getBoundingClientRect(); return [r.left + (a - v.left) * v.k, r.top + (v.top - b) * v.k]; }, [x, y]);
/** 글자를 끌어 그 자리에 놓는다 */
const put = async (ch, slot) => {
  await run(PACE - 300); if (!(await until((c) => globalThis.hangul.letters.list.some((l) => l.ch === c && l.state === 'line' && l.born <= 0), ch, 8))) return; const p = await hand.letter(ch), [x, y, D] = await hand.hoop(), lift = await G(() => (globalThis.hangul.view().side ? 0.05 : 0.19) * globalThis.hangul.view().k), to = [x, y + ({ a: -0.24, v: 0, b: 0.24 })[slot] * D + lift];
  await hand.down(...p); for (let i = 1; i <= 8; i += 1) { await hand.move(p[0] + (to[0] - p[0]) * i / 8, p[1] + (to[1] - p[1]) * i / 8); await run(30); } await run(60); await hand.up(); await run(240);
};
const make = async (word) => { const s = split(word), want = { a: s[0], v: s[1], b: s[2] || undefined }; for (const k of ['v', 'a', 'b']) { const { parts } = await now(); if (want[k] && parts[k] !== want[k]) await put(want[k], k); else if (!want[k] && parts[k]) { const l = await G(() => { const { letters: L, view } = globalThis.hangul, v = view(), q = L.slots.b, r = document.querySelector('canvas').getBoundingClientRect(); return [r.left + (q.at[0] - v.left) * v.k, r.top + (v.top - q.at[1]) * v.k]; }); const far = (await hand.hoop())[2] * 0.95 / 6; await hand.down(...l); for (let i = 1; i <= 6; i += 1) { await hand.move(l[0] + far * i, l[1] + 9 * i); await run(30); } await hand.up(); await run(300); } } const { word: got } = await now(); if (got !== word) say(`「${word}」를 만들려 했는데 「${got}」가 됐다`); };
/** 벌어지는 일을 끝까지 본다. 빨리 노는 손님은 2초쯤 보다가 다음 글자를 쥔다 */
const quiet = () => (HURRY ? run(300) : until(() => !globalThis.hangul.play.going, null, 18));

try {
  if (from === 'fire') {
    for (const [word, chars] of [['불', 'ㅂvㅜㄹ'], ['물', 'ㅁ'], ['문', 'ㄴ']]) {
      if (word === '불') { await run(900); await put('ㅂ', 'a'); await put('ㅜ', 'v'); await put('ㄹ', 'b'); } else { await until((c) => globalThis.hangul.letters.list.some((l) => l.ch === c && l.state === 'line' && Math.abs(l.t.x - l.t.to) < 0.05), chars, 20); await put(chars, word === '물' ? 'a' : 'b'); }
      await run(1500); await shot(word);
    }
    await until(() => globalThis.hangul.story.now?.at === 'bear' && globalThis.hangul.letters.hoop.free, null, 20); await run(1200); await page.evaluate(() => globalThis.hangul.letters.spinNow()); await run(2600); await shot('곰');
    await until(() => globalThis.hangul.letters.list.some((l) => l.ch === 'ㅇ' && l.state === 'line'), null, 20); await run(900); await put('ㅇ', 'b'); await run(2400); await shot('공'); await until(() => globalThis.hangul.menu.here === 'play', null, 20); say(`첫 1분: ${(await now()).t.toFixed(1)}초`);
  }
  if (from === 'fire' || from === 'play') {
    await run(2600); await shot('놀이'); const start = (await now()).t, order = ['밥', '국', '발', '달', '손', '북', '봄', '산', '눈', '옷', '방', '말', '감', '돌', '굴', '밤', '무', '붓', '갓', '솜', '알', '상', '돈', '논', '소'], pick = { noya: ['불'], bito: ['밥', '감', '무'], yuzu: ['북'], solio: ['불'], mongle: ['방'] }; let i = 0, last = null;
    for (let step = 0; step < 60; step += 1) {
      const s = await now(); if (s.here !== 'play') break; if (s.asks >= 5) { await run(1000); continue; }
      if (s.ask) { if (last !== s.ask) { last = s.ask; await run(2200); await shot(`부탁_${s.ask}`); pick[s.ask].k = 0; } const list = pick[s.ask], word = list[Math.min(list.k, list.length - 1)]; list.k += 1; await make(word); const done = s.asks; await until(([a, b]) => { const q = globalThis.hangul.play.asks; return q.done.length > a || q.fed > b; }, [done, list.k - 1], 16); await run(500); await shot(`답_${s.ask}_${word}`); await run(1600); continue; }
      const have = await G(() => [...globalThis.hangul.play.have]), can = (w) => split(w).filter(Boolean).every((ch) => have.includes(ch)), word = order.splice(Math.max(0, order.findIndex(can)), 1)[0]; if (!word) break; i += 1; await make(word); await run(1500); if (i < 6) await shot(`만듦_${word}`); await quiet(); await run(900);
    }
    const s = await now(), log = await G(() => globalThis.hangul.play.log); say(`놀이: ${(s.t - start).toFixed(0)}초, 만든 말 ${log.filter((l) => l.make).length}번(처음 ${log.filter((l) => l.make && l.first).length}), 만난 일 ${log.filter((l) => l.meet).length}가지, 들어준 부탁 ${s.asks}`); if (!log.some((l) => l.meet)) hand.bad.push('두 물건이 한 번도 만나지 않았다'); fs.writeFileSync(path.join(dir || '.tmp/synk-hangul', 'run-play.json'), JSON.stringify(log, null, 1));
  }
  if (from !== 'tail') {
    await until(() => globalThis.hangul.menu.here === 'particle' && globalThis.hangul.particle.log?.length && !globalThis.hangul.particle.busy, null, 40); await shot('두주뒤'); const start = (await now()).t, P = () => until(() => !globalThis.hangul.particle.busy, null, 20);
    const swap = async (a, b) => { const q = await G(([m, k]) => { const { particle: g, view } = globalThis.hangul, v = view(), r = document.querySelector('canvas').getBoundingClientRect(), t = [...g.B.row, ...g.B.racks.flat()], put = (o) => o && [r.left + (o.x.x - v.left) * v.k, r.top + (v.top - o.y.x) * v.k]; return [put(t.find((o) => o.word === m)), put(t.find((o) => o.word === k))]; }, [a, b]); if (!q[0] || !q[1]) { say(`조각이 없다: ${a}, ${b}`); return; } await run(1400); await hand.down(...q[0]); for (let i = 1; i <= 10; i += 1) { await hand.move(q[0][0] + (q[1][0] - q[0][0]) * i / 10, q[0][1] + (q[1][1] - q[0][1]) * i / 10); await run(30); } await run(120); await hand.up(); await run(1700); };
    await swap('이', '를'); await P(); await shot('뒤집음'); await swap('업어요', '먹어요'); await P(); await shot('업음'); await swap('달', '물고기'); await P(); await shot('달'); await swap('먹어요', '업어요'); await P(); await swap('소', '곰'); await P(); await shot('소'); await swap('감', '달'); await P(); await swap('이', '를'); await P(); await run(900); await shot('마지막');
    const log = await G(() => globalThis.hangul.particle.log); say(`두 주 뒤: ${((await now()).t - start).toFixed(0)}초, 문장 ${log.length}번(처음 ${log.filter((l) => l.first).length}): ${log.map((l) => l.say).join(' / ')}`); say(`4급 카드에 불: ${await G(() => globalThis.hangul.menu.lit.has('tail'))}`);
    await hand.wait(0); const m = await G(() => { const b = document.querySelector('.ui button[aria-label="장면 고르기"]').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; }); await page.mouse.click(...m); await run(900); await shot('장면'); await page.locator('.cloth .card').nth(3).click(); await run(300);
  }
  await until(() => globalThis.hangul.menu.here === 'tail' && globalThis.hangul.tail.t > 5, null, 30); await shot('넘어졌어요'); const start = (await now()).t;
  for (const word of ['질 뻔했어요', '진 척했어요', '졌어요']) { await run(1500); await G((q) => globalThis.hangul.tail.B.put(q), word); await until((q) => globalThis.hangul.tail.end === q && globalThis.hangul.tail.dir > 0 && globalThis.hangul.tail.t > 5.2, word, 24); await shot(word); }
  say(`4급: ${((await now()).t - start).toFixed(0)}초`); await G(() => globalThis.hangul.go('play')); await run(2500); await shot('돌아옴'); say(`모두 ${(await now()).t.toFixed(0)}초`);
} catch (e) { say(`넘어졌다: ${e.stack ?? e}`); await shot('넘어짐').catch(() => {}); }
say(`그림이 차지한 자리: 가장 많을 때 ${most.toFixed(0)}MB(${await G(() => (matchMedia('(pointer: coarse)').matches ? '손가락 화면' : '마우스 화면'))})`); say(`받은 양: ${([...hand.got.values()].reduce((a, b) => a + b, 0) / 1e6).toFixed(2)}MB(파일 ${hand.got.size}개)`); fs.writeFileSync(path.join(dir || '.tmp/synk-hangul', 'run-got.json'), JSON.stringify([...hand.got].sort((a, b) => b[1] - a[1]), null, 1)); say(hand.bad.length ? `흠:\n${[...new Set(hand.bad)].join('\n')}` : '화면 오류 없음'); console.log(`걸린 시간 ${((Date.now() - t0) / 1000).toFixed(0)}초`); await hand.close(); process.exit(hand.bad.length ? 1 : 0);
