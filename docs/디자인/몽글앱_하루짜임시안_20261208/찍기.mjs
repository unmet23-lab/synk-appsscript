// 시안 다섯 화면을 390×844로 찍고 넘침 · 잘림 · 콘솔 오류 · 실패한 요청을 센다.
//   node docs/디자인/몽글앱_하루짜임시안_20261208/찍기.mjs [--chromium <경로>]
import { chromium } from 'playwright';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../..');
const HTML = path.join(ROOT, '.tmp/mongle-day-1208/몽글의하루_하루짜임시안.html');
const OUT = path.join(HERE, '판');
const SCREENS = ['morning', 'homework', 'night', 'tutor', 'return'];
const i = process.argv.indexOf('--chromium');
const exe = i > 0 ? process.argv[i + 1] : (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined);

fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch(exe ? { executablePath: exe } : {});
let bad = 0;
for (const id of SCREENS) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const errors = [];
  const failed = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('requestfailed', (r) => failed.push(r.url().slice(0, 80)));
  page.on('response', (r) => { if (r.status() >= 400) failed.push(`${r.status()} ${r.url().slice(0, 80)}`); });
  await page.goto(pathToFileURL(HTML).href + `?one=${id}`, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  const report = await page.evaluate((id) => {
    const ph = document.getElementById('s-' + id).getBoundingClientRect();
    const out = [];
    for (const el of document.querySelectorAll(`#s-${id} *`)) {
      const st = getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden') continue;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const isScene = el.closest('.scene');
      if (!isScene && (r.left < ph.left - 0.5 || r.right > ph.right + 0.5)) out.push(`가로넘침 ${el.className || el.tagName} ${Math.round(r.left)}~${Math.round(r.right)}`);
      if (!isScene && r.bottom > ph.bottom + 0.5) out.push(`아래넘침 ${el.className || el.tagName} ${Math.round(r.bottom)}`);
      if (el.children.length === 0 && el.textContent.trim() && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) && st.overflow !== 'visible') out.push(`잘림 ${el.className || el.tagName} "${el.textContent.trim().slice(0, 20)}"`);
    }
    // 겹침: 글이 있는 덩이끼리 서로 겹치는지(시트 안)
    const texts = [...document.querySelectorAll(`#s-${id} .sheet > *, #s-${id} .cards, #s-${id} .note, #s-${id} .top`)].map((e) => [e, e.getBoundingClientRect()]);
    for (let a = 0; a < texts.length; a++) for (let b = a + 1; b < texts.length; b++) {
      const [ea, ra] = texts[a]; const [eb, rb] = texts[b];
      if (ea.contains(eb) || eb.contains(ea)) continue;
      if (ra.left < rb.right && rb.left < ra.right && ra.top < rb.bottom - 0.5 && rb.top < ra.bottom - 0.5) out.push(`겹침 ${ea.className || ea.tagName} / ${eb.className || eb.tagName}`);
    }
    const fontsOk = document.fonts.check("16px 'Inter Tight'") && document.fonts.check("16px 'SUIT Variable'");
    return { out, fontsOk };
  }, id);
  await page.screenshot({ path: path.join(OUT, `${id}.png`) });
  const n = report.out.length + errors.length + failed.length + (report.fontsOk ? 0 : 1);
  bad += n;
  console.log(`${id}: 넘침·잘림·겹침 ${report.out.length}, 콘솔 오류 ${errors.length}, 실패한 요청 ${failed.length}, 글꼴 ${report.fontsOk ? '들어옴' : '안 들어옴'}`);
  for (const x of [...report.out, ...errors, ...failed]) console.log('   ', x);
  await page.close();
}
await browser.close();
console.log(bad ? `걸림 ${bad}` : '걸림 0');
process.exit(bad ? 1 : 0);
