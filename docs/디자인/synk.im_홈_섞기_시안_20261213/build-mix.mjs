// 지금 홈(public/index.html)에서 섞은 시안(mix.html)을 만든다: 슬로건은 그대로 두고,
// 바로 아래 장면 다섯 칸과 「보는 콘텐츠와 업무 AI ↓」를 앞 판 홈의 세 칸으로 바꾼다.
// 실행: node docs/디자인/synk.im_홈_섞기_시안_20261213/build-mix.mjs
//
// 2판(12-13 「훨씬 낫네. 조금 더 고쳐줘」):
// - 칸 이름을 way로 바꿨다. 지금 홈 CSS(lando.css)에 다른 쪽이 쓰는 .door 규칙(.door+.door 왼쪽 선, 안쪽 여백)이 있어 1판 칸이 그것을 물려받았다.
// - 세 칸이 첫 화면에서 슬로건 아래 남은 높이를 채운다(1440×900 고정 계산 대신 어느 화면이든).
// - 칸마다 글자 색을 사진에 맞춘다(앞 판처럼): 밝은 사진(tone light)은 덮개 없이 검은 글자, 나머지는 옅은 덮개 위 흰 글자.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..', '..');
const src = readFileSync(path.join(ROOT, 'experiences', 'synk-home-v2', 'public', 'index.html'), 'utf8');
const { doors } = JSON.parse(readFileSync(path.join(HERE, 'doors.json'), 'utf8'));

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const chev = '<svg class="way-c" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false"><path d="M9 5.5 15.5 12 9 18.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const nav = [
  '<nav class="ways" aria-label="SYNK가 하는 일">',
  ...doors.map((d) => `    <a class="way way-${esc(d.key)}${d.tone === 'light' ? ' is-light' : ''}" href="${esc(d.href)}"><img src="${esc(d.img)}" alt="" width="${d.w}" height="${d.h}" style="--pos:${esc(d.pos)};--pos-m:${esc(d.pos_m || d.pos)}" decoding="async" fetchpriority="high"><span class="way-t"><small>${esc(d.kicker)}</small> <b>${esc(d.label)}${chev}</b></span></a>`),
  '  </nav>'
].join('\n');

const css = `<style id="mix-ways">
/* 섞은 시안 2판: 지금 홈의 슬로건 아래에 앞 판 홈의 세 칸. 칸은 첫 화면의 남은 높이를 채운다 */
@media (min-width:861px){
  .say{padding:clamp(96px,12vh,120px) 48px clamp(24px,3.6vh,40px)}
  .say h1{font-size:min(7.2vw,10.6vh,116px)}
  .say .sub{margin-top:clamp(18px,3.2vh,36px)}
}
/* 낮은 창(윈도 125% 노트북 등): 슬로건과 칸 사이를 조여 칸 높이를 지킨다 */
@media (min-width:861px) and (max-height:800px){
  .say{padding-top:92px}
  .say h1{font-size:min(7.2vw,10vh,116px)}
  .say .sub{margin-top:16px}
  .ways{margin-top:22px}
}
/* 세 칸 바깥선은 머리줄(로고와 메뉴 끝)에 맞춘다: 넓은 화면에서도 1344px로 모으지 않는다 */
.ways{flex:1 1 auto;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));grid-template-rows:minmax(0,1fr);gap:8px;width:100%;min-height:300px;max-height:660px;margin-top:clamp(28px,4.6vh,48px);text-align:left}
.way{position:relative;display:block;min-height:0;overflow:hidden;border-radius:6px;background:#161616;isolation:isolate;color:#fff}
.way::after{content:"";position:absolute;inset:0;border-radius:inherit;box-shadow:inset 0 0 0 1px rgba(255,255,255,.1);pointer-events:none;z-index:2}
.way img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:var(--pos);transition:transform .9s var(--ease),opacity .4s var(--ease)}
/* 덮개는 칸 높이 비율이 아니라 이름표 자리에 맞춘 px로 둔다(낮은 칸에서도 이름표 뒤 진하기가 같게) */
.way::before{content:"";position:absolute;inset:0;z-index:1;pointer-events:none;background:linear-gradient(to bottom,rgba(8,8,8,.76) 0,rgba(8,8,8,.54) 128px,rgba(8,8,8,.2) 230px,rgba(8,8,8,0) 320px)}
/* 밝은 사진 칸: 검은 글자, 사진 속 창빛 쪽(왼쪽 위)에만 옅은 밝은 막 */
.way.is-light{color:#0b0b0b}
.way.is-light::before{background:radial-gradient(340px 190px at 0 0,rgba(255,255,255,.56) 0,rgba(255,255,255,.34) 48%,rgba(255,255,255,0) 100%)}
.way.is-light .way-t small{opacity:1}
.way-t{position:absolute;left:clamp(20px,2.1vw,32px);right:clamp(20px,2.1vw,32px);top:clamp(22px,2.4vw,34px);z-index:2}
.way-t small{display:block;font-family:var(--kr);font-size:clamp(14px,1.2vw,18px);font-weight:500;line-height:1.3;letter-spacing:-.02em;opacity:.88}
/* 칸 큰 글자는 슬로건 둘째 줄과 같은 굵기(700)로 한 단 낮춰 슬로건이 주인공이 되게 */
.way-t b{display:flex;align-items:center;gap:.1em;margin-top:6px;font-family:var(--kr);font-size:clamp(28px,3vw,46px);font-weight:700;line-height:1.1;letter-spacing:-.05em}
.way-c{flex:none;width:.64em;height:.64em;margin-top:.06em;transition:transform .35s var(--ease)}
.way:focus-visible{outline:2px solid #fff;outline-offset:3px}
@media (hover:hover) and (pointer:fine){
  .ways:hover .way:not(:hover) img{opacity:.6}
  .way:hover img{transform:scale(1.03)}
  .way:hover .way-c{transform:translateX(5px)}
}
@media (prefers-reduced-motion:reduce){.way img,.way-c{transition:none}.way:hover img{transform:none}.way:hover .way-c{transform:none}}
@media (max-width:860px){
  .say{padding:88px 16px 18px}
  .ways{grid-template-columns:minmax(0,1fr);grid-template-rows:repeat(3,minmax(0,1fr));margin-top:24px;min-height:432px;max-height:690px}
  .way img{object-position:var(--pos-m)}
  .way.is-light img{filter:brightness(.95)}
  .way::before{background:linear-gradient(to bottom,rgba(8,8,8,.76) 0,rgba(8,8,8,.54) 72px,rgba(8,8,8,.18) 132px,rgba(8,8,8,0) 176px)}
  .way.is-light::before{background:radial-gradient(250px 104px at 0 0,rgba(255,255,255,.58) 0,rgba(255,255,255,.36) 50%,rgba(255,255,255,0) 100%)}
  .way-t{left:18px;right:18px;top:16px}
  .way-t small{font-size:13px}
  .way-t b{font-size:clamp(24px,7vw,30px);margin-top:3px}
}
</style>`;

let out = src;
const reel = /\s*<div class="reel" role="region" aria-label="SYNK가 만든 장면">[\s\S]*?<\/div>\s*<a class="down" href="#gate">[\s\S]*?<\/a>/;
if (!reel.test(out)) throw new Error('지금 홈에서 장면 다섯 칸과 아래 화살표를 찾지 못했다');
out = out.replace(reel, '\n  ' + nav);
out = out.replace('</head>', `<meta name="robots" content="noindex">\n${css}\n</head>`);
writeFileSync(path.join(HERE, 'mix.html'), out);
console.log('mix.html', out.length, '바이트,', doors.map((d) => `${d.kicker} ${d.label}${d.tone === 'light' ? '(검은 글자)' : ''}`).join(' | '));
