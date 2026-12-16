// PULSE 고객 앱 첫 화면 3쪽 「영상 전에 세 번 확인해요」 인물 장면이 큰 모니터에서 늘어나지 않는지 본다(11-10 배율 후속, 커밋 8928093c2d).
// 12-04 하늘: 3쪽은 왼쪽 글 · 오른쪽 판 짜임이고 판 폭은 520px에서 더 넓어지지 않는다. 판 높이는 쪽 높이에서 위아래 여백을 뺀 만큼이라
// 큰 모니터에서는 판이 넓어지는 대신 높아지고, 사진은 판을 채운다(cover). 휴대폰은 판이 글 위에서 창 폭을 채운다.
// 저장소 전용 도구 tools/화면배율.mjs의 기기 · 셈을 쓰므로 회사 폴더가 아니라 저장소 시험에 둔다. 회사 폴더 시험이 이 도구를
// 불러오면 회사 이미지 판의 격리 QA 사본(회사 원천만)에서 ERR_MODULE_NOT_FOUND로 실패한다(사슬 60 준비에서 드러남, 11-10).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {기기들,기본기준,늘어난배율} from '../tools/화면배율.mjs';
import {entryView} from '../docs/마케팅/온라인마케팅지도/engagement/company/public/pulse-app/film-home.mjs';

const appDir=new URL('../docs/마케팅/온라인마케팅지도/engagement/company/public/pulse-app/',import.meta.url);
const read=name=>readFileSync(new URL(name,appDir),'utf8');
const webpSize=bytes=>{
  const kind=bytes.toString('latin1',12,16);
  if(kind==='VP8 ')return [bytes.readUInt16LE(26)&0x3fff,bytes.readUInt16LE(28)&0x3fff];
  if(kind==='VP8L'){const bits=bytes.readUInt32LE(21);return [(bits&0x3fff)+1,((bits>>>14)&0x3fff)+1];}
  if(kind==='VP8X')return [bytes.readUIntLE(24,3)+1,bytes.readUIntLE(27,3)+1];
  throw new Error(`not a webp: ${kind}`);
};
const clamp=(lo,v,hi)=>Math.max(lo,Math.min(v,hi));

// 작은 판(data-src, 폭 960)만으로 본다 — 기준 화면은 큰 판(data-srcset)을 받지 않아도 한도 안이어야 받는 무게가 늘지 않는다.
// 화소비가 높은 큰 화면의 큰 판 고르기와 칸 줄이기는 tests/pulse-pixel-cap-scale.test.mjs가 본다.
test('the cast photos of the three checks fill a panel no wider than 520px, so a big monitor grows the panel taller, not wider, and the reference screens stay under the stretch limit with the small cut',()=>{
  const css=read('film.css'),at=css.indexOf('/* ── 첫 화면, 하늘 한 벌');
  assert.ok(at>0,'the sky home section is in film.css');
  const sky=css.slice(at);
  const page=sky.match(/\.sx-p\{[^}]*grid-template-columns:minmax\(0,1fr\) minmax\(0,(\d+)px\);[^}]*padding:clamp\((\d+)px,([\d.]+)vh,(\d+)px\) clamp\([^)]*\) clamp\((\d+)px,([\d.]+)vh,(\d+)px\) /);
  assert.ok(page,'the page is the copy and one panel of a fixed largest width, between a top and a bottom margin');
  const [col,topLo,topVh,topHi,botLo,botVh,botHi]=page.slice(1).map(Number);
  const least=Number(sky.match(/\.sx-check-stage\{position:relative;min-height:(\d+)px;overflow:hidden\}/)?.[1]);
  assert.ok(least>0,'the panel has a least height');
  assert.doesNotMatch(sky,/\.sx-check-stage\{[^}]*max-(width|height)/,'the panel is never capped on its own, which would leave a band');
  assert.match(sky,/\.sx-pane\{position:absolute;inset:0;/,'each pane fills the panel');
  assert.ok(sky.includes('.sx-pane-cast img,.sx-pane-cuts img{display:block;width:100%;height:100%;min-height:0;object-fit:cover}'),'the photos cover the panel');
  // 휴대폰 판은 적어도 min(창 폭, 44vh)이고, 글 콘티 판이 흐름에 있어 그 글이 다 들어가는 높이까지 자란다(12-05 검수).
  // 글이 가장 긴 것은 가장 좁은 휴대폰(320 폭)의 영어 판 526px(12-05 실측)이라 넉넉히 540으로 잡는다 — 판이 높을수록 사진이 더 늘어나니 늘 넉넉한 쪽이다.
  const tall=Number(sky.match(/\n {2}\.sx-check-stage\{height:auto;min-height:min\(100vw,(\d+)vh\);/)?.[1]),wordMost=540;
  assert.match(sky,/\n {2}\.sx-check-stage>\.sx-pane-word\{position:relative;inset:auto;min-height:min\(100vw,\d+vh\);/,'on phones the word pane sets the panel height');
  const side=Number(sky.match(/\n {2}\.sx-p\{display:flex;[^}]*padding:\d+px (\d+)px /)?.[1]);
  assert.ok(tall>0&&side>0,'portrait windows stack the panel over the copy at the window width');
  const stageOf=({w,h})=>w>820&&w>h?[col,Math.max(least,h-clamp(topLo,topVh/100*h,topHi)-clamp(botLo,botVh/100*h,botHi))]:[w-2*side,Math.max(Math.min(w,tall/100*h),wordMost)];
  // 12-16 흰 룩북(기본 겉)의 3쪽 첫 판은 모델 사진 대신 같은 제품의 두 방향(check-ondo 컷)이다. 모델 넷이 도는 판은 하늘 겉에만 남는다.
  const book=entryView({});
  assert.doesNotMatch(book,/sx-pane-cast|model-scene-/,'the white lookbook home shows no model scene on the check page');
  assert.match(book,/<div class="sx-pane sx-pane-dirs is-on">/,'the white lookbook check page opens on the two directions');
  // 두 방향은 사진 줄과 글 줄을 함께 쓴다 — 설명이 한쪽만 두 줄이어도 사진 끝이 어긋나지 않는다(12-16 검수).
  assert.match(css,/\.sx-pane-dirs\{[^}]*grid-template-rows:auto minmax\(0,1fr\) auto;/,'the two directions stand on shared rows');
  assert.match(css,/\.sx-pane-dirs figure\{grid-row:span 2;[^}]*grid-template-rows:subgrid;/,'both pictures end on the same line');
  assert.match(css,/\.sx-home\.is-book\{text-wrap:pretty\}/,'the last line never holds a single word');
  const pane=entryView({look:'sky'}).match(/<div class="sx-pane sx-pane-cast[^"]*">([\s\S]*?)<\/div>/)[1];
  const photos=[...pane.matchAll(/data-src="[^"]*\/(model-scene-[a-z]\d+\.webp)"/g)].map(found=>found[1]);
  assert.equal(photos.length,4,'four people take turns on the panel');
  for(const name of photos){
    const [nw,nh]=webpSize(readFileSync(new URL(`assets/request/${name}`,appDir)));
    for(const device of 기기들){
      const [칸폭,칸높이]=stageOf(device);
      const scale=늘어난배율({칸폭,칸높이,원본폭:nw,원본높이:nh,맞춤:'cover',화소비:device.화소비});
      assert.ok(scale<기본기준,`${name} ${nw}×${nh} on ${device.w}×${device.h} at ${device.화소비}x: panel ${Math.round(칸폭)}×${Math.round(칸높이)} stretches it ${scale}×`);
    }
  }
  // 판 폭은 창 폭을 따라가지 않는다 — 1366부터 3840까지 같은 폭이다(옛 짜임은 큰 모니터에서 판이 넓어져 사진이 1.55배로 늘어났다, 11-10).
  for(const w of [1366,1440,1920,2560,3840])assert.equal(stageOf({w,h:1080})[0],col,`a ${w} window keeps the ${col}px panel`);
});
