// 지금 홈(public/index.html)에서 섞은 시안(mix.html)을 만든다: 슬로건은 그대로 두고,
// 바로 아래 장면 다섯 칸과 「보는 콘텐츠와 업무 AI ↓」를 앞 판 홈의 세 칸 문으로 바꾼다.
// 실행: node docs/디자인/synk.im_홈_섞기_시안_20261213/build-mix.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..', '..');
const src = readFileSync(path.join(ROOT, 'experiences', 'synk-home-v2', 'public', 'index.html'), 'utf8');
const { doors } = JSON.parse(readFileSync(path.join(HERE, 'doors.json'), 'utf8'));

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const chev = '<svg class="door-c" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false"><path d="M9 5.5 15.5 12 9 18.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const nav = [
  '<nav class="doors" aria-label="SYNK가 하는 일">',
  ...doors.map((d) => `    <a class="door door-${esc(d.key)}" href="${esc(d.href)}"><img src="${esc(d.img)}" alt="" width="${d.w}" height="${d.h}" style="--pos:${esc(d.pos)};--pos-m:${esc(d.pos_m || d.pos)}" decoding="async" fetchpriority="high"><span class="door-t"><small>${esc(d.kicker)}</small><b>${esc(d.label)}${chev}</b></span></a>`),
  '  </nav>'
].join('\n');

const css = `<style id="mix-doors">
/* 섞은 시안: 지금 홈의 슬로건 + 앞 판 홈의 세 칸 문 */
@media (min-width:861px){
  .say{padding:clamp(100px,12.5vh,124px) 48px clamp(30px,4.4vh,44px)}
  .say h1{font-size:min(7vw,10.5vh,112px)}
  .say .sub{margin-top:clamp(22px,3.6vh,40px)}
}
.doors{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;width:100%;max-width:1344px;margin-top:clamp(32px,5vh,52px);text-align:left}
.door{position:relative;display:block;height:clamp(300px,calc(100svh - 466px),560px);overflow:hidden;border-radius:6px;background:#161616;isolation:isolate}
.door::after{content:"";position:absolute;inset:0;border-radius:inherit;box-shadow:inset 0 0 0 1px rgba(255,255,255,.1);pointer-events:none;z-index:2}
.door img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:var(--pos);transition:transform .9s var(--ease),opacity .35s var(--ease)}
.door::before{content:"";position:absolute;left:0;right:0;top:0;height:68%;background:linear-gradient(to bottom,rgba(8,8,8,.74) 0,rgba(8,8,8,.42) 42%,rgba(8,8,8,0) 100%);z-index:1;pointer-events:none}
.door-t{position:absolute;left:clamp(20px,2vw,30px);right:clamp(20px,2vw,30px);top:clamp(22px,2.6vw,34px);z-index:2;color:#fff}
.door-t small{display:block;font-family:var(--kr);font-size:clamp(14px,1.2vw,18px);font-weight:500;line-height:1.3;letter-spacing:-.02em;color:rgba(255,255,255,.88)}
.door-t b{display:flex;align-items:center;gap:.12em;margin-top:6px;font-family:var(--kr);font-size:clamp(30px,3.2vw,48px);font-weight:800;line-height:1.12;letter-spacing:-.045em}
.door-c{flex:none;width:.72em;height:.72em;transition:transform .35s var(--ease)}
.doors:hover .door:not(:hover) img{opacity:.62}
.door:hover img{transform:scale(1.03)}
.door:hover .door-c{transform:translateX(5px)}
.door:focus-visible{outline:2px solid #fff;outline-offset:3px}
@media (prefers-reduced-motion:reduce){.door img,.door-c{transition:none}.door:hover img{transform:none}.door:hover .door-c{transform:none}}
@media (max-width:860px){
  .say{padding:92px 16px 26px}
  .doors{grid-template-columns:minmax(0,1fr);gap:8px;margin-top:26px}
  .door{height:clamp(150px,calc((100svh - 330px) / 3),230px)}
  .door img{object-position:var(--pos-m)}
  .door::before{height:84%;background:linear-gradient(to bottom,rgba(8,8,8,.72) 0,rgba(8,8,8,.4) 48%,rgba(8,8,8,0) 100%)}
  .door-t{left:18px;right:18px;top:16px}
  .door-t small{font-size:13px}
  .door-t b{font-size:clamp(24px,7vw,30px);margin-top:3px}
  .doors:hover .door:not(:hover) img{opacity:1}
}
</style>`;

let out = src;
const reel = /\s*<div class="reel" role="region" aria-label="SYNK가 만든 장면">[\s\S]*?<\/div>\s*<a class="down" href="#gate">[\s\S]*?<\/a>/;
if (!reel.test(out)) throw new Error('지금 홈에서 장면 다섯 칸과 아래 화살표를 찾지 못했다');
out = out.replace(reel, '\n  ' + nav);
out = out.replace('</head>', `<meta name="robots" content="noindex">\n${css}\n</head>`);
writeFileSync(path.join(HERE, 'mix.html'), out);
console.log('mix.html', out.length, '바이트,', doors.map((d) => `${d.kicker} ${d.label}`).join(' | '));
