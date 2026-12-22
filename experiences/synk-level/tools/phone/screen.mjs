// 공부 화면 사진에 들어가는 휴대폰 화면 두 장을 그린다(글자 없음): 통화 중, 단체방.   node experiences/synk-level/tools/phone/screen.mjs <작업 폴더>
import { createRequire } from 'node:module';
import path from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const OUT = process.argv[2];
if (!OUT) throw new Error('작업 폴더를 준다');
const W = 590, H = 1278;
const handset = '<path d="M20.01 15.38c-1.23 0-2.42-.2-3.53-.56a.98.98 0 0 0-1.01.24l-1.57 1.97c-2.83-1.35-5.48-3.9-6.89-6.83l1.95-1.66c.27-.28.35-.67.24-1.02-.37-1.11-.56-2.3-.56-3.53 0-.54-.45-.99-.99-.99H4.19C3.65 3 3 3.24 3 3.99 3 13.28 10.73 21 20.01 21c.71 0 .99-.63.99-1.18v-3.45c0-.54-.45-.99-.99-.99z" fill="#fff"/>';
const person = (c) => `<circle cx="50" cy="39" r="18" fill="${c}"/><path d="M14 100c0-24 15-36 36-36s36 12 36 36z" fill="${c}"/>`;
const bars = [70, 128, 196, 112, 236, 168, 92, 148, 60];
const call = `<div style="position:absolute;inset:0;background:linear-gradient(#24463f,#122a28)"></div>
<svg viewBox="0 0 100 100" style="position:absolute;left:175px;top:176px;width:240px;height:240px;border-radius:50%;background:#efe6d8">${person('#c2b39c')}</svg>
<div style="position:absolute;left:0;right:0;top:500px;height:240px;display:flex;gap:17px;align-items:center;justify-content:center">${bars.map((b) => `<i style="width:18px;height:${b}px;border-radius:9px;background:#f4efe6"></i>`).join('')}</div>
<div style="position:absolute;left:205px;top:900px;width:180px;height:180px;border-radius:50%;background:#ef4b3c;display:grid;place-items:center"><svg viewBox="0 0 24 24" style="width:104px;height:104px;transform:rotate(135deg)">${handset}</svg></div>`;
const PEOPLE = ['#8fa694', '#c98f73', '#7f95ad'];
const face = (c, s = 58) => `<svg viewBox="0 0 100 100" style="width:${s}px;height:${s}px;border-radius:50%;background:${c};flex:none">${person('rgba(255,255,255,.78)')}</svg>`;
const says = (c, ...w) => `<div style="display:flex;gap:14px;align-items:flex-start">${face(c)}<div style="display:grid;gap:10px;justify-items:start">${w.map(([a, b]) => `<i style="width:${a}px;height:${b}px;border-radius:28px;background:#fff"></i>`).join('')}</div></div>`;
const mine = (...w) => `<div style="display:grid;gap:10px;justify-items:end">${w.map(([a, b]) => `<i style="width:${a}px;height:${b}px;border-radius:28px;background:#ffd23f"></i>`).join('')}</div>`;
const chat = `<div style="position:absolute;inset:0;background:#93a8b9"></div>
<div style="position:absolute;inset:0 0 auto;height:168px;background:#eef1f4;display:flex;justify-content:center;align-items:flex-end;padding-bottom:18px">${PEOPLE.map((c, i) => `<span style="margin-left:${i ? -16 : 0}px;border:4px solid #eef1f4;border-radius:50%;display:grid">${face(c, 66)}</span>`).join('')}</div>
<div style="position:absolute;left:26px;right:26px;top:204px;display:grid;gap:26px">${says(PEOPLE[0], [330, 76], [236, 76])}${mine([300, 76])}${says(PEOPLE[1], [368, 122])}${says(PEOPLE[2], [262, 76])}${mine([352, 122], [180, 76])}</div>
<div style="position:absolute;left:26px;right:26px;bottom:42px;height:72px;border-radius:36px;background:#fff"></div>`;
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
for (const [name, body] of Object.entries({ call, chat })) {
  await page.setContent(`<!doctype html><body style="margin:0;position:relative;width:${W}px;height:${H}px;overflow:hidden">${body}</body>`);
  await page.screenshot({ path: path.join(OUT, `ui-${name}.png`) });
}
await browser.close();
