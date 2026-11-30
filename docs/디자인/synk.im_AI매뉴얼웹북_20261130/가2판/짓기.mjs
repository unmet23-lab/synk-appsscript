// 가 「띠지」 2판을 한 파일로 짓는다(2026-11-30): 글꼴 셋을 쓰인 글자로 줄여 심고, 그림/의 책 사진 여덟 장을 심는다.
//   node "docs/디자인/synk.im_AI매뉴얼웹북_20261130/가2판/짓기.mjs" [나갈 html=가2판.html]
// 명조는 Windows에 깔린 Noto Serif KR 가변 글꼴(OFL)을 굵기 축째 줄인다. SUIT는 예약 이름을 바꾸는 font.py로, DM Mono도 font.py로 줄인다.
// 책 사진은 블렌더/책.py(wide · tall), 인쇄면은 블렌더/인쇄면.py가 만든다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../../..');
const FONTS = path.join(REPO, 'docs/브랜드_폰트');
const FONTPY = path.join(REPO, 'experiences/synk-ai-manual/font.py');
const SERIF = 'C:/Windows/Fonts/NotoSerifKR-VF.ttf';
const run = args => { const r = spawnSync('python', args, { encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf-8' } }); if (r.status !== 0) throw new Error(r.stderr || r.stdout); return r.stdout; };

const src = fs.readFileSync(path.join(HERE, 'index.html'), 'utf8').replace(/\r\n/g, '\n');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-manual-a2-'));
fs.writeFileSync(path.join(tmp, 'chars.txt'), src, 'utf8');
run([FONTPY, 'sans', path.join(FONTS, 'SUIT/SUIT-Variable.woff2'), path.join(tmp, 'chars.txt'), path.join(tmp, 'sans.woff2')]);
run([FONTPY, 'mono', path.join(FONTS, 'DM_Mono/DMMono-Medium.ttf'), path.join(tmp, 'mono.woff2')]);
run(['-c', [
  'import sys', 'from fontTools import subset', 'from fontTools.ttLib import TTFont', 'from fontTools.varLib import instancer',
  'f=TTFont(sys.argv[1], lazy=False)',
  't=open(sys.argv[2],encoding="utf-8").read(); cm=f.getBestCmap()',
  'keep=sorted({ord(c) for c in t}|set(range(32,127))); keep=[u for u in keep if u in cm]',
  'o=subset.Options(); o.layout_features=["*"]; o.hinting=False; s=subset.Subsetter(o); s.populate(unicodes=keep); s.subset(f)',
  'f=instancer.instantiateVariableFont(f,{"wght":(400,600)}); f.flavor="woff2"; f.save(sys.argv[3])',
].join('\n'), SERIF, path.join(tmp, 'chars.txt'), path.join(tmp, 'serif.woff2')]);
const b64 = f => fs.readFileSync(path.join(tmp, f)).toString('base64');
const faces = [
  `@font-face{font-family:'SYNK Sans';src:url(data:font/woff2;base64,${b64('sans.woff2')}) format('woff2');font-weight:100 900;font-display:swap}`,
  `@font-face{font-family:'SYNK Serif';src:url(data:font/woff2;base64,${b64('serif.woff2')}) format('woff2');font-weight:400 600;font-display:swap}`,
  `@font-face{font-family:'SYNK Mono';src:url(data:font/woff2;base64,${b64('mono.woff2')}) format('woff2');font-weight:500;font-display:swap}`,
].join('\n');
const imgs = {};
for (const f of fs.readdirSync(path.join(HERE, '그림')).filter(n => n.endsWith('.webp')))
  imgs[f.replace(/\.webp$/, '')] = 'data:image/webp;base64,' + fs.readFileSync(path.join(HERE, '그림', f)).toString('base64');
const out = src.replace('/*FONTS*/', () => faces).replace('<!--IMGS-->', () => `<script>window.IMGS=${JSON.stringify(imgs)}</script>`);
const target = process.argv[2] ? path.resolve(process.argv[2]) : path.join(HERE, '가2판.html');
fs.writeFileSync(target, out, 'utf8');
console.log(`${path.basename(target)} ${Math.round(Buffer.byteLength(out) / 1024)}KB · 글꼴 ${Math.round((fs.statSync(path.join(tmp, 'sans.woff2')).size + fs.statSync(path.join(tmp, 'serif.woff2')).size) / 1024)}KB`);
fs.rmSync(tmp, { recursive: true, force: true });
