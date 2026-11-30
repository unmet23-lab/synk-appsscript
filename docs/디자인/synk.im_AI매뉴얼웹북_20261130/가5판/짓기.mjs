// 5판(공개 쪽 셋에서 출발한 세 판)을 한 파일로 짓는다(2026-12-01).
//   node "docs/디자인/synk.im_AI매뉴얼웹북_20261130/가5판/짓기.mjs" [나갈 html=가5판.html] [--전 <4판 링크>]
// 글꼴은 공개 쪽과 같은 원천을 이 쪽 글자로 줄여 심는다.
//   SYNK Sans = SUIT 가변(font.py sans) · SYNK Mono = DM Mono 500(font.py mono)   ← 홈
//   FO Serif = Noto Serif KR 300 · FO Num = Inter Tight 가변                       ← 회사 쪽(/founder/, 공개빌드/짓기.py와 같은 원천)
// 강의장 그림은 공개본(synk-policy origin/main)의 assets/v12/home/hall.webp를 그대로 꺼내 심는다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../../..');
const BRAND = path.join(REPO, 'docs/브랜드_폰트');
const PULSE = path.join(REPO, 'docs/마케팅/온라인마케팅지도/engagement/company/public/pulse-app/assets');
const FONTPY = path.join(REPO, 'experiences/synk-ai-manual/font.py');
const PUB = 'C:/Users/q1212/Documents/synk-vendor/synk-policy-publish.git';
const NL = String.fromCharCode(10);
const py = args => { const r = spawnSync('python', args, { encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf-8' } }); if (r.status !== 0) throw new Error(r.stderr || r.stdout); return r.stdout; };
const git = (...a) => execFileSync('git', ['--git-dir', PUB, ...a], { env: { ...process.env, GIT_NO_LAZY_FETCH: '1' }, maxBuffer: 64 << 20 });

const args = process.argv.slice(2);
const flag = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const target = args[0] && !args[0].startsWith('--') ? path.resolve(args[0]) : path.join(HERE, '가5판.html');
const before = flag('--전');

const src = fs.readFileSync(path.join(HERE, 'index.html'), 'utf8').replace(/\r\n/g, NL);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-manual-a5-'));
fs.writeFileSync(path.join(tmp, 'chars.txt'), src, 'utf8');
py([FONTPY, 'sans', path.join(BRAND, 'SUIT/SUIT-Variable.woff2'), path.join(tmp, 'chars.txt'), path.join(tmp, 'sans.woff2')]);
py([FONTPY, 'mono', path.join(BRAND, 'DM_Mono/DMMono-Medium.ttf'), path.join(tmp, 'mono.woff2')]);
// 명조는 쪽 글자로, 숫자 글꼴은 ASCII로 줄인다(회사 쪽 짓기.py의 subset_font와 같은 옵션).
py(['-c', [
  'import sys',
  'from fontTools import subset',
  'from fontTools.ttLib import TTFont',
  'def cut(src, text, out):',
  '    o = subset.Options(); o.flavor = "woff2"; o.layout_features = ["*"]; o.name_IDs = ["*"]; o.notdef_outline = True',
  '    f = TTFont(src); s = subset.Subsetter(o); s.populate(text=text); s.subset(f); f.flavor = "woff2"; f.save(out)',
  'chars = open(sys.argv[1], encoding="utf-8").read()',
  'cut(sys.argv[2], chars + "0123456789:.,·「」『』!?~ ", sys.argv[3])',
  'cut(sys.argv[4], "".join(chr(c) for c in range(0x20, 0x7F)) + "·–—", sys.argv[5])',
].join(NL), path.join(tmp, 'chars.txt'), path.join(PULSE, 'NotoSerifKR-300.woff2'), path.join(tmp, 'serif.woff2'), path.join(PULSE, 'InterTight.woff2'), path.join(tmp, 'num.woff2')]);

const b64 = f => fs.readFileSync(path.join(tmp, f)).toString('base64');
const faces = [
  `@font-face{font-family:'SYNK Sans';src:url(data:font/woff2;base64,${b64('sans.woff2')}) format('woff2');font-weight:100 900;font-display:swap}`,
  `@font-face{font-family:'SYNK Mono';src:url(data:font/woff2;base64,${b64('mono.woff2')}) format('woff2');font-weight:500;font-display:swap}`,
  `@font-face{font-family:'FO Serif';src:url(data:font/woff2;base64,${b64('serif.woff2')}) format('woff2');font-weight:300;font-display:swap}`,
  `@font-face{font-family:'FO Num';src:url(data:font/woff2;base64,${b64('num.woff2')}) format('woff2');font-weight:100 900;font-display:swap}`,
].join(NL);
const assets = { hall: 'data:image/webp;base64,' + git('show', 'origin/main:assets/v12/home/hall.webp').toString('base64') };
if (before) assets.before = before;
const out = src.replace('/*FONTS*/', () => faces).replace('<!--ASSETS-->', () => `<script>window.ASSETS=${JSON.stringify(assets)}</script>`);
fs.writeFileSync(target, out, 'utf8');
const kb = f => Math.round(fs.statSync(path.join(tmp, f)).size / 1024);
console.log(`${path.basename(target)} ${Math.round(Buffer.byteLength(out) / 1024)}KB · 글꼴 SUIT ${kb('sans.woff2')} · 명조 ${kb('serif.woff2')} · 숫자 ${kb('num.woff2')} · 고정폭 ${kb('mono.woff2')}KB`);
fs.rmSync(tmp, { recursive: true, force: true });
