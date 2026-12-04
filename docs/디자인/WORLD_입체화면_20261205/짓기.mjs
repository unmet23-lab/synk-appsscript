// 시안을 짓는다: 화면 원고와 앱 코드를 한 장으로 묶고, 쓰인 글자만 담은 글꼴을 심는다(2026-12-05).
//   node 짓기.mjs <나갈 폴더>      나갈 폴더에는 묶기.py가 만든 phone/ · pc/와 img/ · say.mp3가 있어야 한다
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { createRequire } from 'node:module'; import { execFileSync } from 'node:child_process';
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '../../..'), OUT = path.resolve(process.argv[2]), esbuild = createRequire(path.join(ROOT, 'package.json'))('esbuild');
const js = (await esbuild.build({ entryPoints: [path.join(HERE, '앱.js')], bundle: true, write: false, format: 'iife', minify: process.argv[3] !== '--그대로', target: 'es2021', charset: 'utf8' })).outputFiles[0].text;
let html = fs.readFileSync(path.join(HERE, '원고.html'), 'utf8');
const chars = [...new Set(html + fs.readFileSync(path.join(HERE, '앱.js'), 'utf8') + '0123456789%')].filter(c => c >= ' ').join(''), tmp = path.join(OUT, '.글자.txt'), font = path.join(OUT, '.font.woff2');
fs.writeFileSync(tmp, chars); execFileSync('python', ['-X', 'utf8', '-m', 'fontTools.subset', path.join(ROOT, 'docs/브랜드_폰트/SUIT/SUIT-Variable.woff2'), `--text-file=${tmp}`, `--output-file=${font}`, '--flavor=woff2', '--layout-features=*']);
const face = `@font-face{font-family:'SUIT';font-weight:100 900;font-display:swap;src:url(data:font/woff2;base64,${fs.readFileSync(font).toString('base64')}) format('woff2')}`; fs.rmSync(tmp); fs.rmSync(font);
const FONT = /\/\*FONT\*\/[\s\S]*?\/\*\/FONT\*\//; if (!FONT.test(html) || !html.includes('/*APP*/')) throw new Error('원고에 /*FONT*/ … /*/FONT*/ 자리나 /*APP*/ 자리가 없다');
html = html.replace(FONT, () => face).replace('/*APP*/', () => js.replace(/<\/script/g, '<\/script'));
fs.writeFileSync(path.join(OUT, 'index.html'), html);
for (const kind of ['phone', 'pc']) {                 // 입체 모양은 웹에서 흔히 받는 꼴(json)로 옮겨 싣는다
  const bin = path.join(OUT, kind, 'mesh.bin'); if (fs.existsSync(bin)) fs.writeFileSync(path.join(OUT, kind, 'mesh.json'), JSON.stringify({ mesh: fs.readFileSync(bin).toString('base64') }));
}
fs.writeFileSync(path.join(OUT, 'preview.html'), `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>:root{color-scheme:light}body{margin:0;font:14px system-ui}img{max-width:100%}[hidden]{display:none!important}</style></head><body>${html}</body></html>`);
console.log('지음', (html.length / 1024).toFixed(0) + 'KB');
