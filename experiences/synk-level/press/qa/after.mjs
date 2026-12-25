// 모든 물음을 한 번 틀리고 한 번 맞혀 보며 풀이가 뜬 화면의 흠을 센다: node press/qa/after.mjs <나갈 폴더> <ko|en|mn> <너비> <높이> [공부 이름의 앞부분…]
// 찍는 순간 낱말이 다른 줄로 튀는지도 함께 본다. 걸린 것만 찍는다. 움직임을 줄인 채로 돈다
import fs from 'node:fs'; import path from 'node:path'; import { chromium } from 'playwright'; import { flawsOf, snapOn, stampOn } from './flaws.mjs';

const [out, lang, w, h, ...only] = process.argv.slice(2); fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--mute-audio'] }), t0 = Date.now(), bad = []; let seen = 0;
/** 물음의 글줄이 어디서 나뉘었는지. 빈자리는 □ */
const rowsOf = () => {
  const line = [...document.querySelectorAll('.sheet')].at(-1)?.querySelector('h1.line'); if (!line?.querySelector('.slot')) return null; const far = .6 * parseFloat(getComputedStyle(line).fontSize), rows = []; let was = null; const add = (word, r) => { const y = r.top + r.height / 2; if (was === null || Math.abs(y - was) > far) rows.push([]); was = y; rows.at(-1).push(word); };
  const walk = (el) => { for (const node of el.childNodes) { if (node.nodeType === 3) for (const m of node.data.matchAll(/[^ ]+/g)) { const g = document.createRange(); g.setStart(node, m.index); g.setEnd(node, m.index + m[0].length); add(m[0], g.getClientRects()[0]); } else if (node.nodeType === 1 && node.classList.contains('slot')) add('□', node.getBoundingClientRect()); else if (node.nodeType === 1) walk(node); } };
  walk(line); return rows.map((r) => r.join(' ')).join(' / ');
};
try {
  const page = await (await browser.newContext({ viewport: { width: Number(w), height: Number(h) }, deviceScaleFactor: 1, reducedMotion: 'reduce', hasTouch: Number(w) < 900 })).newPage(); page.on('response', (r) => r.status() >= 400 && bad.push(`못 받은 파일 ${r.status()} ${r.url()}`)); page.on('pageerror', (e) => bad.push(`오류 ${String(e.stack ?? e).slice(0, 300)}`));
  await page.goto(`http://127.0.0.1:${process.env.PORT ?? 5531}/?lang=${lang}&at=u13-01`); await page.waitForFunction(() => document.documentElement.dataset.ready === '1' && press.deck.pads.length > 0, null, { timeout: 30_000 });
  const ids = ['u13', 'u14'].flatMap((u) => Array.from({ length: 24 }, (_, i) => `${u}-${String(i + 1).padStart(2, '0')}`)).filter((id) => !only.length || only.some((o) => id.startsWith(o)));
  const press_ = (v) => page.evaluate((x) => { const { deck, hand } = press; if (document.querySelector('.rows')) { document.querySelectorAll('.row')[x].click(); return; } const p = deck.pads.find((q) => q.value === x); hand.touch(p, p.x.x, p.y.x); deck.choose(p, null); }, v);
  for (const id of ids) {
    let many = 1;
    for (let at = 0; at < many; at += 1) {
      await page.evaluate(([i, n]) => { press.sound.hush(); document.querySelectorAll('.sheet').forEach((s) => { s.dataset.old = '1'; }); press.jump('study', { id: i, from: n }); }, [id, at]);
      await page.waitForFunction(([i, n]) => press.where?.[1]?.id === i && press.at() === n && press.paper.now && !press.paper.now.dataset.old && (press.deck.pads.length > 0 || press.deck.keys.length > 20), [id, at], { timeout: 8000 }).catch(() => bad.push(`${id} ${at} 젤리가 안 나옴`));
      await page.waitForTimeout(60); const first = await page.evaluate(flawsOf); many = first.many; if (!['pick', 'fit', 'choose', 'type'].includes(first.way)) continue; seen += 1;
      const note = async (when) => { await page.waitForTimeout(90); const r = await page.evaluate(flawsOf); for (const f of r.flaws) if (!/물음이|끝줄에/.test(f)) bad.push(`${id} ${at} ${r.way} ${when} ${f}`); if (r.flaws.length) await page.screenshot({ path: path.join(out, `${id}_${at}_${r.way}_${when}.jpg`), type: 'jpeg', quality: 82 }); };
      const give = async (v, when) => { if (first.way !== 'fit') { await press_(v); return; } await page.evaluate(snapOn, v); await note(when); await page.evaluate(stampOn); }; // 조립은 붙은 말도 잉크판에 다 드는지 본다
      const enter = async (text) => { await page.evaluate((x) => press.type(x), text); await page.keyboard.press('Enter'); };
      try {
        if (first.way === 'type') await enter('가나'); else await give((first.answer + 1) % 4, '틀린 말 붙임');
        await page.waitForFunction(() => document.querySelector('.sheet:last-of-type .after .no'), null, { timeout: 5000 }); await note('틀림');
        const was = await page.evaluate(rowsOf);
        if (first.way === 'type') { await page.waitForTimeout(260); await enter(first.accept[0]); } else { await page.waitForTimeout(260); await give(first.answer, '맞는 말 붙임'); }
        await page.waitForFunction((word) => press.deck.pads.length === 1 && !press.deck.keys.length && press.deck.pads[0].word === word, await page.evaluate(() => press.T('next')), { timeout: 6000 }); await note('맞음'); const now = await page.evaluate(rowsOf); if (now && was !== now) bad.push(`${id} ${at} ${first.way} 줄이 튐 「${was}」 → 「${now}」`);
      } catch (e) { bad.push(`${id} ${at} ${first.way} 답이 안 됨 ${String(e).slice(0, 120)}`); await page.screenshot({ path: path.join(out, `${id}_${at}_${first.way}_막힘.jpg`), type: 'jpeg', quality: 82 }); }
    }
  }
} finally { await browser.close(); }
console.log(`${lang} ${w}x${h} 물음 ${seen}개, 걸림 ${bad.length}, ${Math.round((Date.now() - t0) / 1000)}초`); console.log(bad.join('\n'));
