// 공부 화면의 단체방 사진에 들어가는 휴대폰 화면을 그린다(글자 없음).   node experiences/synk-level/tools/phone/screen.mjs <작업 폴더>
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const OUT = process.argv[2];
if (!OUT) throw new Error('작업 폴더를 준다');
const W = 590, H = 1278;
// 연락처 사진은 곁의 dog.webp와 우리 방 사진에서 오린다: [원본, 가운데 x, 가운데 y, 한 변, 원본 폭, 원본 높이](폭과 높이가 없으면 2048x1536)
const PHOTO = path.join(import.meta.dirname, '..', 'photo'), shots = new Map();
const src = (name) => { if (!shots.has(name)) shots.set(name, `data:image/webp;base64,${readFileSync(path.join(PHOTO, `${name}.webp`)).toString('base64')}`); return shots.get(name); };
const pic = ([name, x, y, side, w = 2048, h = 1536], d, more = '') => { const k = d / side; return `<div style="width:${d}px;height:${d}px;border-radius:50%;flex:none;background:url(${src(name)}) ${-(x - side / 2) * k}px ${-(y - side / 2) * k}px / ${w * k}px ${h * k}px;${more}"></div>`; };
const DOG = ['../phone/dog', 262, 250, 476, 512, 512], TREE = ['october', 340, 940, 460], FLOWER = ['room-department', 900, 900, 330];
const PEOPLE = [DOG, TREE, FLOWER];
const face = (c, s = 58) => pic(c, s);
const says = (c, ...w) => `<div style="display:flex;gap:14px;align-items:flex-start">${face(c)}<div style="display:grid;gap:10px;justify-items:start">${w.map(([a, b]) => `<i style="width:${a}px;height:${b}px;border-radius:28px;background:#fff"></i>`).join('')}</div></div>`;
const mine = (...w) => `<div style="display:grid;gap:10px;justify-items:end">${w.map(([a, b]) => `<i style="width:${a}px;height:${b}px;border-radius:28px;background:#ffd23f"></i>`).join('')}</div>`;
const chat = `<div style="position:absolute;inset:0;background:#93a8b9"></div>
<div style="position:absolute;inset:0 0 auto;height:168px;background:#eef1f4;display:flex;justify-content:center;align-items:flex-end;padding-bottom:18px">${PEOPLE.map((c, i) => `<span style="margin-left:${i ? -16 : 0}px;border:4px solid #eef1f4;border-radius:50%;display:grid">${face(c, 66)}</span>`).join('')}</div>
<div style="position:absolute;left:26px;right:26px;top:204px;display:grid;gap:26px">${says(PEOPLE[0], [330, 76], [236, 76])}${mine([300, 76])}${says(PEOPLE[1], [368, 122])}${says(PEOPLE[2], [262, 76])}${mine([352, 122], [180, 76])}</div>
<div style="position:absolute;left:26px;right:26px;bottom:42px;height:72px;border-radius:36px;background:#fff"></div>`;
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
await page.setContent(`<!doctype html><body style="margin:0;position:relative;width:${W}px;height:${H}px;overflow:hidden">${chat}</body>`);
await page.screenshot({ path: path.join(OUT, 'ui-chat.png') });
await browser.close();
