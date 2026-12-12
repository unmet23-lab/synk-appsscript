#!/usr/bin/env node
'use strict';
/* 솔리오 첫 화면 정리 시안(2026-12-12)을 짓는다.
 *   node docs/디자인/솔리오_오늘원클릭_20261212/_짓기.cjs [게시용 조각 경로]
 * _원고.html에 글꼴(SUIT는 tools/lib/브랜드폰트.js, Inter Tight와 SYNK Latin은 대표 홈페이지 시안의 파일)과
 * 지금 화면 캡처 두 장을 심어 index.html 한 파일로 만든다. 경로를 주면 아티팩트에 올릴 조각(문서 뼈대를 걷은 판)도 쓴다. */
const fs = require('node:fs');
const path = require('node:path');

const 여기 = __dirname;
const 뿌리 = path.resolve(여기, '../../..');
const 바닥글꼴 = path.join(뿌리, 'docs/디자인/synk.im_두줄기_리디자인_20261208/시안/fonts');
const { 심기 } = require(path.join(뿌리, 'tools/lib/브랜드폰트.js'));

const b64 = (파일) => fs.readFileSync(파일).toString('base64');
const 면 = (이름, 파일, 굵기) =>
  `@font-face{font-family:'${이름}';src:url(data:font/woff2;base64,${b64(path.join(바닥글꼴, 파일))}) format('woff2');font-weight:${굵기};font-display:swap}`;

let html = fs.readFileSync(path.join(여기, '_원고.html'), 'utf8');
html = html.replace('/*@@글꼴@@*/', [면('Inter Tight', 'InterTight.woff2', '100 900'), 면('SYNK Latin', 'SYNKLatin-SemiBold.woff2', '600')].join('\n'));
html = html.replace(/@@그림:([^@]+)@@/g, (_, 이름) => `data:image/webp;base64,${b64(path.join(여기, `${이름}.webp`))}`);
html = 심기(html).html;
if (/@@/.test(html)) throw new Error('채우지 못한 자리표가 남았다');
// 글꼴 심기가 </title> 뒤에 글꼴 블록을 끼우므로, 아티팩트 규격대로 검색 메타와 좌우 맞춤 메타를 제목 바로 뒤로 되돌린다.
const 메타 = html.match(/<meta name="claude:[^"]+" content="[^"]*">\s*/g) || [];
if (메타.length !== 2) throw new Error(`claude: 메타가 둘이어야 한다(지금 ${메타.length})`);
for (const 줄 of 메타) html = html.replace(줄, '');
html = html.replace('</title>', `</title>\n${메타.map((줄) => 줄.trim()).join('\n')}`);
fs.writeFileSync(path.join(여기, 'index.html'), html);

const 게시 = process.argv[2];
if (게시) {
  const 조각 = html
    .replace(/^<!doctype html>\s*/i, '')
    .replace(/<html[^>]*>\s*/i, '')
    .replace(/<head>\s*/i, '')
    .replace(/<\/head>\s*/i, '')
    .replace(/<body>\s*/i, '')
    .replace(/<\/body>\s*<\/html>\s*$/i, '');
  fs.mkdirSync(path.dirname(게시), { recursive: true });
  fs.writeFileSync(게시, 조각);
}
console.log(`index.html ${(Buffer.byteLength(html) / 1024).toFixed(0)}KB`);
