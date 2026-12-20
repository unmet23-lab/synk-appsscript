import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {emptyAnswers} from './public/pulse-app/request-data.mjs';
import {projectView} from './public/pulse-app/views.mjs';
import {feedbackRoundsColumn} from './public/pulse-app/feedback-rounds-view.mjs';
import {hallModels,mountHall} from './public/pulse-app/hall.mjs';
import {setLocale} from './public/pulse-app/i18n.mjs';
import en from './public/pulse-app/i18n/en.mjs';

// 마감 점검(12-20): 접수부터 납품까지를 휴대폰 · 태블릿 · 노트북 크기와 두 언어로 걸어 찾은 흠. 그림은 눈으로 보았고, 여기서는 같은 흠이 다시 생기지 않게 지킨다.
globalThis.location??=new URL('http://localhost/pulse-app/');
const appDir=new URL('./public/pulse-app/',import.meta.url);
const read=name=>readFileSync(new URL(name,appDir),'utf8').replace(/\r\n/g,'\n');
const filmCss=read('film.css'),css=filmCss,draftCss=read('request-draft.css');
// 같은 조건의 @media 묶음을 모두 모은다.
function media(query,css=filmCss){
  const out=[];
  for(let at=css.indexOf(`@media ${query}{`);at>=0;at=css.indexOf(`@media ${query}{`,at+1)){
    let depth=0,i=css.indexOf('{',at);const from=i+1;
    for(;i<css.length;i++){if(css[i]==='{')depth++;else if(css[i]==='}'&&--depth===0)break;}
    out.push(css.slice(from,i));
  }
  assert.ok(out.length,query);return out.join('\n');
}
const PHONE='(max-width:820px),(max-aspect-ratio:1/1)',WIDE='(min-width:821px) and (min-aspect-ratio:10001/10000)';

test('하늘 의뢰서의 첫 물음: 상품 카드가 홈 글 줄의 세로 짜임과 여백을 물려받지 않는다',()=>{
  // .sx-rows는 홈 화면 글 줄도 쓰는 이름이다. 짜임과 여백까지 의뢰서 쪽에서 정해야 카드 넷이 한 줄로 길게 서지 않는다.
  assert.match(css,/\n\.sx-q\[data-act\] \.sx-rows\{display:grid;gap:8px;margin:0;padding:0;border:0\}/);
});

test('하늘 의뢰서의 작은 글과 홑 단추: 딱지 앞은 줄이 바뀌면 사라지는 빈칸이고, 혼자 선 단추는 단추로 보인다',()=>{
  const flow=read('request-flow.mjs');
  assert.ok(flow.includes(`const GAP='<span class="sx-gap"> </span>';`));
  assert.ok(flow.includes('const badge=on=>on?`${GAP}<span class="sx-badge">'),'추천 딱지');
  assert.ok(flow.includes('<h3>${esc(label)}${GAP}<span class="sx-small">'),'「꼭 · 있으면」');
  assert.doesNotMatch(css,/\.sx-badge\{[^}]*margin-left/,'여백이면 딱지가 다음 줄로 내려갔을 때 왼쪽이 어긋난다');
  assert.match(css,/\.sx-slot-text h3>\.sx-small:last-child\{white-space:nowrap\}/,'「있으면」이 두 줄로 쪼개지지 않는다');
  assert.match(css,/\.sx-q\[data-act\] \.sx-slot-text>\.sx-chip:not\(\.is-on\)\{background:var\(--q-sec\);box-shadow:inset 0 0 0 1px var\(--q-line\);/,'「지금 없어요」에 바탕과 실선');
  assert.match(css,/\.sx-q\[data-act\] \.sx-chips:has\(>\.sx-link\)\{[^}]*background:none;box-shadow:none\}/,'글 단추만 있는 줄에는 홈을 깔지 않는다');
  assert.match(css,/\.sx-q\[data-act\] \.sx-slot-note:focus\{border-bottom-color:#fff;/,'한 줄 적기의 초점');
});

test('방향 고르기: 「추천」은 쪼개지지 않고, 노트북의 낮은 창에서도 값 · 받으실 날 · 수정이 단추와 한 화면에 선다',()=>{
  assert.match(css,/\n\.sx-dp-opt-t\{display:flex;flex-wrap:wrap;/);
  assert.match(css,/\n\.sx-dp-opt-t em\{flex:none;padding:2px 9px;white-space:nowrap;/);
  assert.match(css,/\n\.sx-dp-opt-t>span\{flex:1 0 100%;/,'한 줄 설명은 이름 아래 제 줄');
  const low=media(`${WIDE} and (max-height:900px)`),lower=media(`${WIDE} and (max-height:820px)`),lowest=media(`${WIDE} and (max-height:700px)`);
  const tall=text=>Number(text.match(/\.sx-room\[data-dp\] \.sx-dp-opt img\{width:\d+px;height:(\d+)px/)[1]),base=Number(css.match(/\n\.sx-dp-opt img\{width:66px;height:(\d+)px/)[1]);
  assert.ok(base>tall(low)&&tall(low)>tall(lower),'창이 낮을수록 안 카드의 그림이 작다');
  assert.match(lower,/\.sx-room\[data-dp\] \.sx-room-side>\.sx-room-main\{gap:14px;padding-top:24px\}/);
  assert.match(lowest,/\.sx-room\[data-dp\] \.sx-dp-folds\{grid-template-columns:none;grid-auto-flow:column;/,'모델 · 옷 · 머리 · 한마디가 한 줄');
  // 묶음은 기본 규칙과 낮은 PC 묶음(760) 뒤에 와야 이긴다.
  assert.ok(css.indexOf(`@media ${WIDE} and (max-height:900px){\n  .sx-room[data-dp]`)>css.indexOf('\n.sx-dp-opt img{'));
  assert.ok(css.indexOf(`@media ${WIDE} and (max-height:820px){\n  .sx-room[data-dp]`)>css.indexOf(`@media ${WIDE} and (max-height:760px){\n  .sx-room-side>.sx-room-main{`));
});

// 방 무대의 모델 띠를 흉내 낸 칸에 실제로 붙인다: 너비와 높이만 주고 hall.mjs가 정한 띠 폭을 읽는다.
function stageHall({width,height,base,gap=3,ids=['F13','M11','M07','F12'],...options}){
  const keys=['document','addEventListener','removeEventListener','getComputedStyle','matchMedia'],prev=Object.fromEntries(keys.map(key=>[key,globalThis[key]]));
  const node=(extra={})=>({dataset:{},style:{setProperty(){}},offsetWidth:0,classList:{add(){},remove(){},toggle(){},contains:()=>false},setAttribute(){},getAttribute:()=>null,addEventListener(){},removeEventListener(){},dispatchEvent:()=>true,querySelector:()=>null,querySelectorAll:()=>[],matches:()=>false,closest:()=>null,focus(){},insertBefore(){},...extra});
  globalThis.document=node({hidden:false,readyState:'complete',activeElement:null,createElement:()=>node()});
  globalThis.addEventListener=()=>{};globalThis.removeEventListener=()=>{};globalThis.matchMedia=()=>({matches:false});
  globalThis.getComputedStyle=()=>({getPropertyValue:name=>({'--sx-w0':`${base}px`,'--sx-gap':`${gap}px`})[name]||''});
  try{
    const items=hallModels(ids),props={},track=node({style:{transform:''}}),strips=Array.from({length:items.length*3},(_,k)=>node({dataset:{hallI:String(k),hallId:items[k%items.length].id}}));
    const box=node({dataset:{first:String(items.length)},clientWidth:width,clientHeight:height,style:{setProperty(name,value){props[name]=parseFloat(value);}},matches:query=>query==='[data-hall]',querySelector:query=>query==='[data-hall-track]'?track:null,querySelectorAll:query=>query==='.sx-hall-strip'?strips:[]});
    mountHall(box,{items,auto:false,...options}).stop();
    return {n:items.length,w1:props['--sx-w1'],ws:props['--sx-ws'],x:parseFloat(track.style.transform.slice(11)),gap,width};
  }finally{for(const key of keys){if(prev[key]===undefined)delete globalThis[key];else globalThis[key]=prev[key];}}
}
test('방 무대의 모델 띠: 추천 네 명이 넓은 칸의 양옆을 채우고, 채울 만큼만 넓어진다',()=>{
  assert.match(css,/\n\.sx-hall-strip\{position:relative;flex:none;width:var\(--sx-ws,var\(--sx-w0\)\);/);
  const filled=one=>(one.n-1)*(one.ws+one.gap)>=(one.width-one.w1)/2;
  const tablet=stageHall({width:728,height:280,base:36,center:true});
  assert.ok(tablet.ws>36&&filled(tablet),`태블릿 세로: ${tablet.ws}px`);
  assert.ok(Math.abs(tablet.x+tablet.n*(tablet.ws+tablet.gap)-(tablet.width-tablet.w1)/2)<.01,'넓힌 폭으로 가운데를 맞춘다');
  assert.equal(stageHall({width:350,height:215,base:36,center:true}).ws,36,'휴대폰은 전과 같다');
  assert.equal(stageHall({width:740,height:494,base:84,center:true}).ws,84,'PC는 전과 같다');
  assert.equal(stageHall({width:1600,height:700,base:84}).ws,84,'가운데에 세우지 않는 복도는 넓히지 않는다');
});

test('하늘 위에 바로 놓인 글: 휴대폰 하늘의 밝은 자리는 글 아래에 있고, 안내 글과 사진 아래 글은 둘레 그림자를 갖는다',()=>{
  const sky=media(PHONE).match(/:root\{--sky-back:var\(--sky-tint\),linear-gradient\(180deg,([^;]*)\),#2A6BB0/)[1];
  const stops=[...sky.matchAll(/rgba\(6,28,60,([\d.]+)\) (\d+)%/g)].map(([,a,at])=>({a:+a,at:+at})),bright=stops.reduce((x,y)=>y.a<x.a?y:x);
  assert.ok(bright.at>=60,`가장 밝은 자리 ${bright.at}%`);
  for(const name of ['.sx-room[data-room-a] .sx-room-lead','.sx-room-stage .sx-room-cap','.sx-room-stage>.sx-hall.is-one>.sx-hall-note','.sx-room-hint']){
    const at=css.indexOf(`\n${name}{`),rule=css.slice(at,css.indexOf('}',at));
    assert.ok(at>0,name);assert.match(rule,/color:rgba\(255,255,255,\.94\);text-shadow:0 0 \dpx rgba\(3,21,46,/,name);
  }
  assert.match(css,/\n\.sx-room-cutrow \.sx-no\{[^}]*background:rgba\(8,30,62,\.66\);/,'컷 번호는 흰 바탕 제품 사진 위에서도 읽힌다');
});

test('장면 이미지 줄: 안내가 줄임표 없이 끝까지 서고, 좁으면 왼쪽부터 · 남으면 가운데에 선다',()=>{
  const phone=media(PHONE),narrow=media('(min-width:821px) and (max-width:1199.98px) and (min-aspect-ratio:10001/10000)');
  assert.match(phone,/\.sx-room-stage>\.sx-room-cutrow~\.sx-room-cap\{position:static;[^}]*overflow:visible;white-space:normal;/);
  assert.match(phone,/\.sx-room-cutrow\{justify-content:safe center;/);
  assert.match(narrow,/\.sx-room-stage:has\(>\.sx-room-cutrow\)\{--cap:50px\}/);
  assert.match(narrow,/\.sx-room-stage>\.sx-room-cutrow~\.sx-room-cap\{[^}]*white-space:normal;/);
});

test('작은 사진: 제작 단계 판이 무대를 줄인 방에서는 이름만 두어 얼굴을 덮지 않는다',()=>{
  assert.match(css,/\n\.sx-room-stage>\.sx-hall\.is-one \.sx-hall-strip\{container-type:inline-size\}/);
  const small=css.slice(css.indexOf('@container (max-width:149.98px){'),css.indexOf('\n',css.indexOf('@container (max-width:149.98px){')));
  assert.match(small,/\.sx-hall-tag \.sx-small\{display:none\}/);assert.match(small,/\.sx-hall-name\{font-size:17px\}/);
});

test('값 · 기간 · 수정: 칸은 글 너비대로 서고 모자라면 줄을 바꾼다. 긴 영어 값은 한 치수 작다',()=>{
  assert.match(css,/\n\.sx-room\[data-room-a\] \.sx-pay-terms\{display:flex;flex-wrap:wrap;justify-content:space-between;/);
  assert.match(css,/\nhtml\[lang="en"\] \.sx-room\[data-room-a\] \.sx-pay-terms dd\{font-size:30px\}/);
  assert.match(media(PHONE),/html\[lang="en"\] \.sx-room\[data-room-a\] \.sx-pay-terms dd\{font-size:22px\}/);
});

test('할 일 카드가 앞인 방: 휴대폰에서 「받으실 날」 줄은 그림 위를 지나지 않고 맨 끝에 서며, 그림 아래가 화면 끝에 붙지 않는다',()=>{
  const phone=media(PHONE);
  assert.match(phone,/\.sx-room-side:has\(~\.sx-room-stage\)>\.sx-room-side-foot\{order:1\}/);
  assert.match(phone,/\.sx-room-side~\.sx-room-stage\{margin-bottom:calc\(env\(safe-area-inset-bottom\) \+ 26px\)\}/);
  assert.match(phone,/\.sx-make\{align-self:stretch;width:auto;max-width:none;/,'제작 단계 판은 다른 칸과 같은 너비');
  assert.match(css,/\n\.sx-make-run\[data-count="4"\] \.sx-make-name\{padding-right:8px\}/,'사진 주문의 네 칸은 이름끼리 한 낱말처럼 붙지 않는다');
  assert.match(css,/\n\.sx-room\[data-room-a\]\{background:none;min-height:100vh;min-height:calc\(100dvh - var\(--demo-bar,0px\)\)\}/,'예시 줄만큼 방이 밀려 굴러가지 않는다');
});

test('광고 진단서: 접힌 줄은 빈 틈 없이 서고, 다른 접힌 줄처럼 「+」로 펼쳐 볼 수 있음을 알린다',()=>{
  assert.match(css,/\n\.sx-audit:not\(\[open\]\)\{gap:0\}/);
  assert.match(css,/\n\.sx-audit summary>b::after\{content:' \+'\}/);
  assert.match(css,/\n\.sx-audit\[open\] summary>b::after\{content:' −'\}/,'펼치면 다른 접는 줄처럼 「−」로 바뀐다');
  assert.match(css,/\n:is\(\.sx-room\[data-room-a\],\.sx-brief\) \.sx-audit\{max-width:none;/);
});

const at='2026-12-18T03:00:00.000Z';
function project(answers,items=[]){
  const versions=[{id:'v1',kind:'preview',label:'1차 시안',createdAt:at,media:{url:'/pulse/api/media/v1',mimeType:'video/mp4',fileName:'v1.mp4'}}];
  return {id:'p1',title:'글로우 세라 크림',ownerName:'김하늘',stage:'review',revision:4,versions,messages:[],requestFlow:true,
    studio:{assets:[],scenes:[],comments:[],sceneReviews:[],strategy:{revision:1,data:{castingSelection:{modelId:'F13'}},request:null,confirmation:null},
      feedbackRounds:{drafts:[],rounds:items.length?[{id:'r1',number:1,versionId:'v1',versionLabel:'1차 시안',representativeName:'김합성',submittedAt:at,items}]:[],latestVersionId:'v1',latestVersionLabel:'1차 시안',canDraft:true,maxItems:20,nextNumber:items.length?2:1},
      request:{status:'confirmed',number:'P-1218-ABCD',submittedAt:at,confirmedAt:at,paymentFlow:true,payment:{status:'confirmed',confirmedAt:at},answers:{...emptyAnswers(),name:'글로우 세라 크림',kind:'beauty',package:'s15',models:['F13'],contactName:'김합성',...answers},files:[],asks:[],notes:[],rounds:[]}}};
}
const state=p=>({mode:'customer',tab:'review',live:{},versionId:'',project:p});
test('영상 확인: 손님이 고른 올릴 곳의 비율로 칸이 처음부터 선다',()=>{
  const shape=channels=>projectView(state(project({channels}))).match(/data-ratio="([^"]*)" data-shape="([^"]*)"/).slice(1);
  assert.deepEqual(shape(['youtube']),['16:9','wide'],'영상이 오기 전에 세로 칸이 섰다가 가로로 바뀌지 않는다');
  assert.deepEqual(shape(['store']),['1:1','square']);
  assert.deepEqual(shape(['shorts']),['9:16','tall']);assert.deepEqual(shape([]),['9:16','tall']);
});

test('의견의 판정: 종류 · 범위 · 일정이 줄마다 서고, 영어 문장에 줄표가 없다',async()=>{
  const classification={label:'약정 수정',scopeNote:'둘째 컷의 손 위치만 바꿉니다.',scheduleNote:'12월 22일까지 보내 드립니다.'};
  const p=project({channels:['shorts']},[{id:'x1',text:'손을 더 가까이',seconds:2,resolved:false,classification}]),notes=()=>feedbackRoundsColumn(state(p),{sheet:false});
  const line=notes().match(/<p class="sx-small sx-note-ruling"><b>([^<]*)<\/b>([^<]*)<\/p>/);
  assert.ok(line,'판정 줄이 선다');assert.equal(line[1],'약정 수정');
  assert.deepEqual(line[2].split('\n').map(text=>text.trim()),['범위: 둘째 컷의 손 위치만 바꿉니다.','일정: 12월 22일까지 보내 드립니다.']);
  assert.match(css,/\n\.sx-note-ruling\{margin-top:6px;white-space:pre-line\}\.sx-note-ruling>b\{display:block\}/);
  await setLocale('en');
  try{const text=notes().match(/sx-note-ruling"><b>[^<]*<\/b>([^<]*)<\/p>/)[1];assert.match(text,/^Scope: [^\n]*\n ?Schedule: /);assert.doesNotMatch(text,/—/);}finally{await setLocale('ko');}
});

test('영어 제작 단계: 휴대폰에서 긴 낱말이 있는 칸만 넓어져 낱말이 가운데서 잘리지 않는다',()=>{
  const phone=media('(min-width:350px) and (max-width:820px)');
  assert.match(phone,/html\[lang="en"\] \.sx-make-run:not\(\[data-count="4"\]\)\{grid-template-columns:repeat\(6,minmax\(min-content,1fr\)\)\}/,'넷뿐인 사진 상품의 짜임은 건드리지 않는다');
  // 아무 데서나 나누는 값(anywhere)은 칸의 최소 폭을 한 글자로 만들어 넓어지지 않는다.
  assert.match(phone,/html\[lang="en"\] \.sx-make-name\{overflow-wrap:break-word\}/);
  assert.equal(en['완성본 보강'],'Strengthening the first cut','보이지 않는 줄바꿈 글자는 이 글꼴에서 엉뚱한 자리에서 나뉜다');
});

// webp 그림의 폭과 높이(머리 바이트에서)
function webpSize(bytes){
  const kind=bytes.toString('latin1',12,16);
  if(kind==='VP8 ')return [bytes.readUInt16LE(26)&0x3fff,bytes.readUInt16LE(28)&0x3fff];
  if(kind==='VP8L'){const bits=bytes.readUInt32LE(21);return [(bits&0x3fff)+1,((bits>>>14)&0x3fff)+1];}
  if(kind==='VP8X')return [bytes.readUIntLE(24,3)+1,bytes.readUIntLE(27,3)+1];
  throw new Error(`not a webp: ${kind}`);
}
test('작은 휴대폰의 상태 칸: 판이 없는 칸은 오른쪽 여백을 글에 내주어 영어 「Confirmed」가 줄지 않는다',()=>{
  assert.match(filmCss,/\n\.sx-fold\.is-status\{background:none;box-shadow:none;/);
  assert.match(media('(max-width:374px)'),/\.sx-fold\{gap:8px\}\.sx-fold\.is-status\{padding-right:0\}/);
  assert.ok(filmCss.indexOf('@media (max-width:374px){.sx-fold{')>filmCss.indexOf('\n.sx-fold{position:relative;'));
});

test('예시의 영상 확인: 두 시안의 덮개가 영상이 멈춰 서는 장면과 같고, 제작 칸의 그림에 검은 띠가 없다',()=>{
  const demo=read('demo-film.mjs');
  assert.ok(demo.includes(`const POSTER='/pulse-app/assets/films/dodam-heavy-poster-v1.webp';`));
  assert.equal((demo.match(/poster:POSTER,media:/g)||[]).length,2,'1차와 2차가 같은 덮개');
  assert.doesNotMatch(demo,/sheet-dodam-10'\)/,'다른 장면(노을 송전탑)을 깔면 열 때마다 그림이 바뀐다');
  assert.deepEqual(webpSize(readFileSync(new URL('assets/request/w-dodam.webp',appDir))),[1600,900]);
});

test('새 의뢰서의 휴대폰 첫 제목: 한 낱말만 다음 줄로 떨어지지 않는다',()=>{
  assert.match(draftCss,/\n  \.pq\.B \.ask \.big-line span\{text-wrap:balance\}/);
});

const TABLET='(min-width:761px) and (max-width:1179px)';
test('새 의뢰서의 태블릿: 휴대폰과 PC 사이의 폭에도 제 배치가 있어 사진이 잘리지 않고 글이 한 글자씩 서지 않는다',()=>{
  const tablet=media(TABLET,draftCss),upright=media(`${TABLET} and (orientation:portrait)`,draftCss),narrow=media('(min-width:761px) and (max-width:1359px)',draftCss);
  assert.match(tablet,/\.pq\.B \.ch-stage \.ch-big\{width:min\(100%,calc\([^}]*\*3\/4\)\);height:auto;/,'고르는 사진은 남는 폭과 높이 가운데 작은 쪽에 맞춘다');
  assert.match(narrow,/\.pq\.B \.shots \.spec\{grid-column:1\/-1;/,'읽어 온 것은 사진 아래에서 한 줄씩 선다');
  // 세로로 들면 큰 화면 하나를 위에 세우고, 고르는 동안은 목차를 덮고 화면을 다 쓴다.
  assert.match(upright,/\.pq\.B \.spread\{display:flex;flex-direction:column;/);
  assert.match(upright,/\.pq\.B \.spread \.lead\{order:3;width:min\(100%,/);
  assert.match(upright,/\.pq\.B:has\(\.ch\) \.rail\{display:none\}\s+\.pq\.B:has\(\.ch\) \.canvas\{left:0\}/);
  assert.match(upright,/\.pq \.sent\{grid-template-columns:minmax\(0,1fr\);/,'「보냈습니다.」가 두 줄로 갈라지지 않는다');
  // 묶음은 같은 선택자의 기본 규칙보다 뒤에 와야 이긴다.
  const last=draftCss.lastIndexOf(`@media ${TABLET} and (orientation:portrait){`);
  for(const base of ['\n.pq.B .spread{','\n.pq.B .ask.shot{','\n.pq.B .ch-list{','\n.pq .sent{','\n.pq .ch-empty{'])assert.ok(draftCss.lastIndexOf(base)>0&&draftCss.lastIndexOf(base)<last,base.trim());
  assert.match(read('request-draft.mjs'),/matchMedia\('\(max-width:760px\),\(max-width:1179px\) and \(orientation:portrait\)'\)\.matches\)\$\('\.lead'\)/,'작은 컷을 누르면 위의 큰 화면으로 올라간다');
});

test('새 의뢰서의 고르는 이름: 줄임표로 줄이지 않고 접으며, 굵어져도 줄 수가 바뀌지 않게 굵은 글의 자리를 미리 잡는다',()=>{
  assert.match(draftCss,/\n\.pq\.B \.it \.n\{display:grid;white-space:normal;overflow:visible\}/);
  assert.match(draftCss,/\n\.pq\.B \.it \.n::before\{content:attr\(data-n\);visibility:hidden;font-weight:800\}/);
  assert.match(read('request-draft.mjs'),/<span class="n" data-n="\$\{esc\(c\.n\)\}"><span>\$\{esc\(c\.n\)\}<\/span><\/span>/);
  assert.match(draftCss,/\n\.pq\.B \.it \.s,\.pq\.B \.m-rows \.row \.val\{white-space:normal;/,'휴대폰의 설명과 고른 값도 접는다');
});

test('새 의뢰서의 모델 줄: 꼬리표가 빈 줄에서 사이를 걷는 일은 사진을 숨기는 폭에서만 하고, 휴대폰에서는 사진과 이름이 떨어져 선다',()=>{
  const rule='.pq.B .it:has(>.tg:empty){column-gap:0}';
  assert.equal(draftCss.split(rule).length,2);
  assert.ok(media('(min-width:761px)',draftCss).includes(rule));
  assert.match(media('(max-width:760px)',draftCss),/\.pq \.it\{[^}]*grid-template-columns:auto minmax\(0,1fr\) auto!important/);
});

test('새 의뢰서의 낮은 창: 노트북에서는 일곱 칸이 한눈에 들고, 눕힌 휴대폰에서는 왼쪽을 통째로 굴린다',()=>{
  assert.match(media('(min-width:761px) and (max-height:800px)',draftCss),/\.pq\.B \.rail \.row\{padding-top:8px;padding-bottom:8px\}/);
  assert.match(media('(min-width:761px) and (max-height:700px)',draftCss),/\.pq:has\(\.sheet\) \.toast\{top:12px;bottom:auto\}/,'알림이 빠진 칸을 덮지 않는다');
  const flat=media('(min-width:761px) and (max-height:560px)',draftCss);
  assert.match(flat,/\.pq\.B \.rail\{overflow-y:auto;[^}]*scroll-padding-bottom:150px\}/);
  assert.match(flat,/\.pq\.B \.rail \.rows\{flex:none;overflow:visible\}/);
  assert.match(flat,/\.pq\.B \.rail-b\{position:sticky;bottom:0;/,'값과 보내기는 늘 보인다');
});
