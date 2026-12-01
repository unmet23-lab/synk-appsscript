#!/usr/bin/env node
'use strict';
/**
 * 솔리오 첫 화면 시안을 짓는다(12-01).
 *   node docs/디자인/솔리오_첫화면_20261201/짓기.js
 * 원고.html의 __OFFICE__ 자리에 지금 사무실 화면 캡처(솔리오_사무실대화_20261124/캡처/1_팀장.png)를 넣고,
 * SUIT를 tools/lib/브랜드폰트.js로 심어 시안.html을 쓴다. 열면 바로 보이는 한 파일이다.
 */
const fs = require('node:fs');
const path = require('node:path');
const 여기 = __dirname;
const 뿌리 = path.resolve(여기, '../../..');
const 폰트 = require(path.join(뿌리, 'tools/lib/브랜드폰트.js'));

const 원고 = fs.readFileSync(path.join(여기, '원고.html'), 'utf8');
const 사무실 = fs.readFileSync(path.join(뿌리, 'docs/디자인/솔리오_사무실대화_20261124/캡처/1_팀장.png'));
let html = 원고.replace('__OFFICE__', 'data:image/png;base64,' + 사무실.toString('base64'));
html = 폰트.심기(html).html;
const 끝 = path.join(여기, '시안.html');
fs.writeFileSync(끝, html);
console.log(`시안.html ${Math.round(Buffer.byteLength(html) / 1024)}KB`);
