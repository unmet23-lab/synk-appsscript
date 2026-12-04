#!/usr/bin/env node
'use strict';
/**
 * PATH 준비 탭 「수속 한 장」 시안(2026-12-04)을 파일 하나로 굽는다.
 *   node docs/디자인/PATH_수속한장_20261204/짓기.cjs [--글꼴 <폴더>] [--참고 <참고.json>] [--출력 <파일.html>]
 * - 원고.html의 글꼴 주소(../../브랜드_폰트/…)와 젤리 그림을 data: 주소로 심는다. 저장소에 글꼴 파일이 없으면(희소 사본)
 *   --글꼴 폴더(예: PATH 앱 공개 후보의 assets/)에서 같은 이름을 찾는다.
 * - 참고 그림(남의 화면)은 공개 저장소에 넣지 않는다. --참고는 저장소 밖 보관함의 목록을 받아 구운 파일에만 「참고한 화면」 줄로 심는다.
 * - 출력 기본값은 저장소 뿌리의 .tmp/path-app-boost/수속한장_시안.html(git 밖)이다.
 */
const fs = require('node:fs');
const path = require('node:path');
const HERE = __dirname;
const ROOT = path.resolve(HERE, '../../..');
const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const 글꼴폴더 = opt('--글꼴');
const 참고파일 = opt('--참고');
const 출력 = path.resolve(opt('--출력') || path.join(ROOT, '.tmp/path-app-boost/수속한장_시안.html'));

// 공개 묶음은 InterTight-Regular를 InterTight.woff2로 싣는다(tools/prepare-path-app-public.mjs FONTS).
const 다른이름 = { 'InterTight-Regular.woff2': 'InterTight.woff2' };
function 글꼴읽기(rel) {
  const 저장소 = path.resolve(HERE, rel);
  if (fs.existsSync(저장소)) return fs.readFileSync(저장소);
  const 이름 = path.basename(rel);
  for (const n of [이름, 다른이름[이름]].filter(Boolean)) {
    const p = 글꼴폴더 && path.join(path.resolve(글꼴폴더), n);
    if (p && fs.existsSync(p)) return fs.readFileSync(p);
  }
  throw new Error(`글꼴을 못 찾았다: ${rel} (--글꼴 <폴더>로 PATH 앱 공개 후보의 assets/를 준다)`);
}
const 데이터 = (buf, type) => `data:${type};base64,${buf.toString('base64')}`;

let h = fs.readFileSync(path.join(HERE, '원고.html'), 'utf8');
let 글꼴수 = 0;
h = h.replace(/url\((\.\.\/\.\.\/브랜드_폰트\/[^)]+\.woff2)\)/g, (_, rel) => { 글꼴수 += 1; return `url(${데이터(글꼴읽기(rel), 'font/woff2')})`; });
if (글꼴수 !== 5) throw new Error(`글꼴 자리가 다섯이 아니다: ${글꼴수}`);
const 젤리주소 = "'../../../experiences/path-app/assets/jelly-study.webp'";
if (!h.includes(젤리주소)) throw new Error('젤리 그림 자리를 못 찾았다');
h = h.replace(젤리주소, `'${데이터(fs.readFileSync(path.join(ROOT, 'experiences/path-app/assets/jelly-study.webp')), 'image/webp')}'`);

const 자리 = '<!--참고-->';
if (!h.includes(자리)) throw new Error('참고 자리를 못 찾았다');
let 참고수 = 0;
if (참고파일) {
  const 목록 = JSON.parse(fs.readFileSync(참고파일, 'utf8'));
  const 폴더 = path.dirname(path.resolve(참고파일));
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const 칸 = 목록.map((r) => {
    const b = fs.readFileSync(path.join(폴더, r.그림));
    참고수 += 1;
    return `<figure class="ref"><img src="${데이터(b, 'image/jpeg')}" alt="${esc(r.이름)} 화면"><figcaption><b>${esc(r.이름)}</b><span>${esc(r.본것)}</span>${r.시안 === '피함' ? `<em class="no">${esc(r.가져온것)}</em>` : `<em>시안 ${esc(r.시안)}: ${esc(r.가져온것)}</em>`}</figcaption></figure>`;
  }).join('');
  h = h.replace(자리, `<section class="refs" aria-labelledby="refs-h"><h2 id="refs-h">참고한 화면</h2><p>그 일을 본업으로 하는 앱 화면에서 가져온 것만 적었어요. 그림은 보관함에 둔 캡처예요.</p><div class="ref-grid">${칸}</div></section>`);
}
fs.mkdirSync(path.dirname(출력), { recursive: true });
fs.writeFileSync(출력, h);
console.log(`${출력} · 글꼴 ${글꼴수} · 참고 ${참고수}장 · ${(Buffer.byteLength(h) / 1048576).toFixed(2)}MB`);
