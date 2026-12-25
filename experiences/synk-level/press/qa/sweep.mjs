// 모든 공부의 모든 걸음을 한 번씩 펼쳐 놓고 넘침, 가림, 작아진 글자를 센다: node press/qa/sweep.mjs <나갈 폴더> <ko|en|mn> <너비> <높이> [공부 이름의 앞부분…]
// 걸린 것만 찍는다. 움직임을 줄인 채로 돌아서 빠르다. 답을 누른 뒤의 화면은 after.mjs가 본다
import fs from 'node:fs'; import path from 'node:path'; import { chromium } from 'playwright'; import { flawsOf } from './flaws.mjs';

const [out, lang, w, h, ...only] = process.argv.slice(2); fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--mute-audio', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] }), t0 = Date.now(), bad = []; let seen = 0;
try {
  const page = await (await browser.newContext({ viewport: { width: Number(w), height: Number(h) }, deviceScaleFactor: 1, reducedMotion: 'reduce', hasTouch: Number(w) < 900 })).newPage(); page.on('response', (r) => r.status() >= 400 && bad.push(`못 받은 파일 ${r.status()} ${r.url()}`)); page.on('pageerror', (e) => bad.push(`오류 ${String(e.stack ?? e).slice(0, 300)}`));
  await page.goto(`http://127.0.0.1:${process.env.PORT ?? 5531}/?lang=${lang}&at=u13-01`); await page.waitForFunction(() => document.documentElement.dataset.ready === '1' && press.deck.pads.length > 0, null, { timeout: 30_000 });
  const ids = ['u13', 'u14'].flatMap((u) => Array.from({ length: 24 }, (_, i) => `${u}-${String(i + 1).padStart(2, '0')}`)).filter((id) => !only.length || only.some((o) => id.startsWith(o)));
  for (const id of ids) {
    let many = 1;
    for (let at = 0; at < many; at += 1) {
      await page.evaluate(([i, n]) => { press.sound.hush(); document.querySelectorAll('.sheet').forEach((s) => { s.dataset.old = '1'; }); press.jump('study', { id: i, from: n }); }, [id, at]);
      await page.waitForFunction(([i, n]) => press.where?.[1]?.id === i && press.at() === n && press.paper.now && !press.paper.now.dataset.old && (press.deck.pads.length > 0 || press.deck.keys.length > 20), [id, at], { timeout: 8000 }).catch(() => bad.push(`${id} ${at} 젤리가 안 나옴`));
      await page.waitForTimeout(at ? 60 : 160);
      const r = await page.evaluate(flawsOf);
      many = r.many; seen += 1; for (const f of r.flaws) bad.push(`${id} ${at} ${r.way} ${f}`);
      if (r.flaws.length) await page.screenshot({ path: path.join(out, `${id}_${at}_${r.way}.jpg`), type: 'jpeg', quality: 82 });
    }
  }
} finally { await browser.close(); }
console.log(`${lang} ${w}x${h} 걸음 ${seen}개, 걸림 ${bad.length}, ${Math.round((Date.now() - t0) / 1000)}초`); console.log(bad.join('\n'));
