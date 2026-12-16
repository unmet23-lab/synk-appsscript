import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,existsSync} from 'node:fs';
import {literalSyllables,SKIP_DIRS} from './pulse-ui-text.mjs';

// PULSE 첫 방문 무게(2026-11-11): 판 6 점검 E(지연 400ms · 50KB/s, 서비스 워커 없는 첫 방문)에서 의뢰서가 34초 뒤에 떴다.
// 통째 글꼴 미리 받기(902KB)와 의뢰서 밑 첫 화면 그림(1.4MB) · 쇼릴이 화면 모듈과 대역을 나눴다. 글자 모양 · 그림 · 영상은 그대로 두고 받는 때만 바꾼 약속을 지킨다.
// 글꼴 조각은 저장소 tools/build-pulse-fonts.py가 만든다 — 이 시험은 그 도구를 부르지 않고 결과(film.css 범위 · 파일)만 본다.
globalThis.location??=new URL('http://localhost/pulse-app/');
const appDir=new URL('./public/pulse-app/',import.meta.url);
const read=name=>readFileSync(new URL(name,appDir),'utf8');
const parseRange=text=>{const set=new Set();for(const part of text.split(',')){const [a,b]=part.trim().slice(2).split('-');for(let c=parseInt(a,16);c<=parseInt(b||a,16);c++)set.add(c);}return set;};
const faces=(css,family)=>[...css.matchAll(/@font-face\{font-family:([^;]+);src:url\('\.\/assets\/([^']+)'\) format\('woff2'\);font-weight:([^;]+);font-display:swap;unicode-range:([^}]+)\}/g)].filter(m=>m[1].replace(/'/g,'')===family).map(m=>({file:m[2],weight:m[3],range:parseRange(m[4])}));
const SYLLABLE=c=>c>=0xAC00&&c<=0xD7A3;
const SANS=['SYNKSans-pulse-rest.woff2','SYNKSans-pulse-ui.woff2','SYNKSans-pulse-first.woff2','SYNKSans-pulse-latin.woff2'];
const SERIF=['NotoSerifKR-300-rest.woff2','NotoSerifKR-300-ui.woff2','NotoSerifKR-300-sym.woff2'];

// 화면 원문: pulse-app 모듈의 문자열 · 템플릿 글(주석 제외) + index.html — 도구가 ui 조각을 만들 때와 같은 훑개(pulse-ui-text.mjs)로 센다.
// 회사 이미지는 npm 패키지 없이 company/*.mjs만 싣는다 — 이 시험은 node 기본 모듈과 같은 폴더 도우미만 import한다(조율 11-11, acorn을 쓰면 이미지 시험이 ERR_MODULE_NOT_FOUND).
function uiSyllables(){
  const sources=[],walk=dir=>{for(const e of readdirSync(dir,{withFileTypes:true})){const p=new URL(e.name+(e.isDirectory()?'/':''),dir);if(e.isDirectory()){if(!SKIP_DIRS.includes(e.name))walk(p);}else if(/\.(mjs|js)$/.test(e.name))sources.push(readFileSync(p,'utf8'));}};
  walk(appDir);
  const out=literalSyllables(sources);
  for(const ch of read('index.html')){const c=ch.codePointAt(0);if(SYLLABLE(c))out.add(c);}
  return out;
}

test('the app no longer preloads the whole fonts and draws text from glyph slices declared lowest-priority first',()=>{
  const html=read('index.html');
  assert.doesNotMatch(html,/rel="preload"[^>]*\.woff2/,'통째 SUIT(610KB) · 명조(292KB)를 미리 받지 않는다 — 느린 연결에서 film.css · 화면 모듈과 대역을 나눴다');
  const css=read('film.css');
  assert.deepEqual(faces(css,'SYNK Sans').map(f=>f.file),SANS,'뒤에 선언한 면을 먼저 본다(CSS Fonts 4 §4.5) — rest → ui → first → latin');
  assert.deepEqual(faces(css,'Noto Serif KR').map(f=>f.file),SERIF);
  for(const file of [...SANS,...SERIF]){const bytes=readFileSync(new URL('assets/'+file,appDir));assert.equal(bytes.toString('latin1',0,4),'wOF2',file);}
  assert.match(css,/--sx-sans:'SYNK Sans',/);assert.match(css,/--sx-mono:'DM Mono','SYNK Sans',/);
  assert.match(css,/font-family:'SX Latin';src:url\('\.\/assets\/SYNKSans-pulse-latin\.woff2'\)/);assert.match(css,/font-family:'SX Latin Wide';src:url\('\.\/assets\/SYNKSans-pulse-latin\.woff2'\)/);
  const code=css.replace(/\/\*[\s\S]*?\*\//g,'');
  assert.doesNotMatch(code,/SUIT\.woff2|NotoSerifKR-300\.woff2'|\bSUIT\b/,'고객 화면 CSS는 통째 글꼴을 부르지 않는다(SUIT는 OFL 예약 이름이라 줄인 판은 SYNK Sans)');
});

test('slices never overlap where a page would fetch two files for one glyph, and every screen syllable avoids the rest slice',()=>{
  const css=read('film.css'),[sRest,sUi,sFirst,sLatin]=faces(css,'SYNK Sans'),[nRest,nUi,nSym]=faces(css,'Noto Serif KR');
  const meet=(a,b)=>[...a.range].filter(c=>b.range.has(c));
  // 범위가 겹치면 앞 조각을 받는 동안 크롬이 뒤 조각까지 받는다 — 겹쳐도 되는 곳은 ui 범위(음절 칸 통째)와 rest의 「ui에 없는 음절」뿐이다.
  assert.deepEqual(meet(sFirst,sUi),[],'첫 글자는 ui 범위에서 뺀다 — 영어 화면은 latin · first만 받는다');
  assert.deepEqual(meet(sFirst,sRest),[]);assert.deepEqual(meet(sLatin,sUi),[]);assert.deepEqual(meet(sLatin,sRest),[]);assert.deepEqual(meet(sLatin,sFirst),[]);
  assert.deepEqual(meet(nSym,nUi),[]);assert.deepEqual(meet(nSym,nRest),[]);
  assert.ok(sFirst.range.size>0&&sFirst.range.size<120,`첫 글자 조각은 작게(${sFirst.range.size}자)`);
  // 언어를 정하기 전 첫 render()의 머리 단추 · 불러오는 글도 — 영어 화면이 이 글자 때문에 ui 조각(148KB)을 받았다(11-11 실측).
  for(const word of ['한국어','본문으로 건너뛰기','프로젝트를 확인하고 있어요','앱 설치','제작자 공간'])for(const ch of word.replace(/\s/g,''))assert.ok(sFirst.range.has(ch.codePointAt(0)),`첫 글자 조각에 「${ch}」`);
  // 회사 이미지 안에서도 돈다 — 이 시험과 훑개는 node 기본 모듈과 같은 폴더 파일만 import한다(npm 패키지 없음).
  // 따옴표 둘 다 · from 있는 import와 다시 내보내기 · 이름 없는 import · 동적 import를 다 센다(검수 -c B2 — 작은따옴표 꼴만 보면 큰따옴표 import가 지나갔다).
  for(const file of ['pulse-first-load.test.mjs','pulse-ui-text.mjs']){
    const src=readFileSync(new URL('./'+file,import.meta.url),'utf8');
    const specs=[...src.matchAll(/^\s*(?:import|export)\b[^'"`;]*?\bfrom\s*(['"])([^'"]+)\1/gm),...src.matchAll(/^\s*import\s*(['"])([^'"]+)\1/gm),...src.matchAll(/\bimport\s*\(\s*(['"])([^'"]+)\1\s*\)/g)].map(m=>m[2]);
    assert.ok(specs.length>=(file==='pulse-first-load.test.mjs'?4:0),`${file}의 import를 못 셌다(${specs.length})`);
    for(const from of specs)assert.match(from,/^(node:|\.\/)/,`${file}가 ${from}을 import한다`);
  }
  const ui=uiSyllables();assert.ok(ui.size>400,`화면 원문 음절 ${ui.size}자`);
  const strayRest=[...ui].filter(c=>sRest.range.has(c)).map(c=>String.fromCodePoint(c));
  assert.deepEqual(strayRest,[],'화면 글이 바뀌었다 — python -X utf8 tools/build-pulse-fonts.py를 다시 돌린다(안 돌리면 첫 화면에서 나머지 조각 461KB까지 받는다)');
  const strayRestSerif=[...ui].filter(c=>nRest.range.has(c)).map(c=>String.fromCodePoint(c));
  assert.deepEqual(strayRestSerif,[],'명조 나머지 조각(225KB)도 마찬가지 — 도구를 다시 돌린다');
  assert.ok([...ui].every(c=>sUi.range.has(c)||sFirst.range.has(c)),'화면 음절은 ui 또는 first 범위 안');
});

test('the server serves every slice and the shell precaches only what the first screens draw',()=>{
  const server=readFileSync(new URL('./server.mjs',import.meta.url),'utf8'),sw=read('sw.js');
  assert.match(server,/for\(const name of \['SYNKSans-pulse-latin','SYNKSans-pulse-first','SYNKSans-pulse-ui','SYNKSans-pulse-rest','NotoSerifKR-300-sym','NotoSerifKR-300-ui','NotoSerifKR-300-rest'\]\)files\['\/pulse-app\/assets\/'\+name\+'\.woff2'\]=\['public\/pulse-app\/assets\/'\+name\+'\.woff2','font\/woff2'\];/);
  for(const file of [...SANS,...SERIF])assert.ok(existsSync(new URL('assets/'+file,appDir)),file);
  // 통째 글꼴은 직원 화면(app.css 'SUIT Variable')과 옛 탭을 위해 그대로 둔다.
  assert.ok(server.includes("files['/pulse-app/assets/NotoSerifKR-300.woff2']")&&server.includes("'SUIT.woff2'"));
  const precache=sw.slice(0,sw.indexOf('const RUNTIME'));
  for(const name of ['SYNKSans-pulse-latin','SYNKSans-pulse-first','SYNKSans-pulse-ui','NotoSerifKR-300-sym','NotoSerifKR-300-ui'])assert.ok(precache.includes(`'${name}'`),name);
  assert.doesNotMatch(precache,/'assets\/SUIT\.woff2'|NotoSerifKR-300\.woff2|pulse-rest|300-rest/,'통째 글꼴 · 나머지 조각은 첫 방문 셸 받기에서 뺐다');
  assert.match(sw,/const RUNTIME = \['assets\/SUIT\.woff2','assets\/NotoSerifKR-300\.woff2','assets\/SYNKSans-pulse-rest\.woff2','assets\/NotoSerifKR-300-rest\.woff2'\]\.map\(name=>BASE\+name\);/);
  assert.match(sw,/const ALLOWED = new Set\(\[\.\.\.FILES,\.\.\.RUNTIME\]\);/,'받을 때 담아 두면 끊겨도 쓴다');
  assert.match(sw,/cache\.addAll\(FILES\)/);
});

test('the shell worker waits until the page has loaded and gone idle, and the rest of the font waits for a visitor who types',async()=>{
  const app=read('app.mjs');
  // 등록은 한 곳뿐이고, 그 한 곳이 load 뒤 쉴 때 부르는 콜백의 몸 그대로다(검수 pulse-first-load-backend A1 — 앞뒤 위치만 보면 콜백 밖 등록도 통과했다).
  assert.equal(app.match(/navigator\.serviceWorker\.register\('\.\/sw\.js'/g).length,1);
  assert.equal(app.match(/afterLoadIdle\(/g).length,1,'콜백을 받는 곳은 하나');
  assert.ok(app.includes("\nafterLoadIdle(()=>{if('serviceWorker' in navigator&&window.isSecureContext)navigator.serviceWorker.register('./sw.js',{scope:'/pulse-app/'}).catch(()=>{});});"),'서비스 워커 등록은 load 뒤 쉴 때 — 콜백 안에만');
  assert.doesNotMatch(app,/afterLoadIdle\(\(\)=>\{[^\n]*face\.load/,'쉴 때 글꼴을 미리 받지는 않는다');
  assert.ok(app.includes("const afterLoadIdle=fn=>{const go=()=>setTimeout(()=>typeof requestIdleCallback==='function'?requestIdleCallback(fn,{timeout:5000}):fn(),1500);if(document.readyState==='complete')go();else addEventListener('load',go,{once:true});};"));
  // 나머지 조각(461KB)은 보기만 하는 손님에게 보내지 않는다 — 한국어 손님 화면에서, 한글을 쓸 수 있는 글 칸에 들어올 때만(데이터 절약 · 2G · 끊김 빼고).
  // Fable 최종(pulse-first-load-20261111-c): 직원 화면과 한글을 칠 일 없는 칸(메일 · 코드 · 링크 · 전화)에서는 받지 않는다 — 「다시 열기」 판은 열릴 때 저절로 초점이 간다.
  assert.ok(app.includes(`const HANGUL_FIELD='textarea,input:not([type]),input[type=text],input[type=search]';`));
  assert.ok(app.includes(`const NOT_HANGUL_FIELD='[inputmode=numeric],[inputmode=decimal],[inputmode=url],[inputmode=email],[inputmode=tel],[autocomplete=one-time-code]';`));
  assert.ok(app.includes(`document.addEventListener('focusin',event=>{const field=event.target;if(restFontAsked||s.mode!=='customer'||locale()!=='ko'||leanData()||!navigator.onLine||!document.fonts||!field?.matches?.(HANGUL_FIELD)||field.matches(NOT_HANGUL_FIELD))return;restFontAsked=true;for(const face of document.fonts)if(face.family.replace(/["']/g,'')==='SYNK Sans'&&face.status==='unloaded')face.load().catch(()=>{});});`));
  // 「내 프로젝트 다시 열기」 판의 칸(메일 · 여섯 자리 코드 · 링크)은 그 규칙으로 모두 걸러진다. 숨은 칸(tabindex -1)은 초점을 받지 않는다.
  const {entryView}=await import('./public/pulse-app/film-home.mjs');
  const attr=(tag,name)=>tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1]??null;
  const takesHangul=tag=>[null,'text','search'].includes(attr(tag,'type'))&&!['numeric','decimal','url','email','tel'].includes(attr(tag,'inputmode'))&&attr(tag,'autocomplete')!=='one-time-code';
  const inviteInputs=[...entryView({}).match(/<div class="sx-invite"[\s\S]*$/)[0].matchAll(/<input\b[^>]*>/g)].map(m=>m[0]).filter(tag=>attr(tag,'tabindex')!=='-1');
  assert.ok(inviteInputs.length>=3,`다시 열기 판의 칸 ${inviteInputs.length}개`);
  for(const tag of inviteInputs)assert.equal(takesHangul(tag),false,`다시 열기 판의 칸이 나머지 글꼴을 부른다: ${tag.slice(0,90)}`);
  // 미리 받는 곳은 둘이다: 글 칸 focusin, 그리고 「마케팅 성과」 칸을 처음 열 때(11-16 — 리포트는 서버 글이라 화면 원문 조각에 없는 음절이 많고,
  // 명조 ui 조각이 음절 칸을 통째로 덮어 나머지 조각이 저절로 오지 않았다). 그 칸은 스위치가 켜진 손님이 탭을 열 때만이고 같은 절약 · 끊김 조건을 지킨다.
  assert.equal(app.match(/face\.load\(\)/g).length,2,'글꼴을 미리 받는 곳은 글 칸 focusin과 마케팅 성과 칸 둘');
  assert.ok(app.includes(`function marketingFonts(){if(marketingFontsAsked||leanData()||!navigator.onLine||!document.fonts)return;marketingFontsAsked=true;for(const face of document.fonts)if(['SYNK Sans','Noto Serif KR'].includes(face.family.replace(/["']/g,''))&&face.status==='unloaded')face.load().catch(()=>{});}`));
  assert.equal(app.match(/marketingFonts\(\)/g).length,2,'정의 한 곳과 칸을 열 때 부르는 한 곳');
  assert.match(app,/function loadMarketingView\(\)\{\r?\n  if\(s\.marketingView\|\|marketingViewLoading\|\|s\.marketingViewFailed\|\|!roomCustomer\(\)\|\|roomTab\(s\.tab\)!=='marketing'\|\|marketingNow\(\)\?\.on!==true\)return;\r?\n  marketingFonts\(\);/,'스위치가 켜진 손님이 칸을 열 때만');
});

test('first-screen pictures behind later pages are attached only when the visitor comes near them',async()=>{
  const {entryView}=await import('./public/pulse-app/film-home.mjs');
  const html=entryView({}),sky=entryView({look:'sky'});
  // 하늘 겉(?look=sky)의 무대 그림 두 장도 다가올 때 붙인다. 12-15 기본 겉(흰 룩북)은 무대 그림이 없다.
  for(const [id,file] of [['sky','sky-opalin'],['end','end']])assert.match(sky,new RegExp(`<div class="sx-layer sx-layer-${id}" data-layer="${id}"><img data-src="\\./assets/request/${file}\\.webp" alt="" decoding="async">`),id);
  assert.doesNotMatch(html,/class="sx-layer /);
  // 모델 장면: 12-16 흰 룩북은 출연진 무대를 걷고 세 번 확인 1/3을 방향 두 안으로 바꿔 모델 장면을 붙이지 않는다. 하늘 겉은 1/3의 네 사람.
  assert.equal((html.match(/<img data-src="\.\/assets\/request\/model-scene-/g)||[]).length,0);
  assert.equal((sky.match(/<img data-src="\.\/assets\/request\/model-scene-/g)||[]).length,4);
  // 세 번 확인의 컷 그림(가상 향수 ONDO 예시)도 다가올 때 붙인다: 흰 룩북은 방향 두 안의 두 장과 3/3의 네 장, 하늘 겉은 3/3의 네 장.
  const ondo=/<img data-src="\.\/assets\/request\/check-ondo-(linen|gallery|bar|box)\.webp" alt="" loading="lazy"/g;
  assert.equal((html.match(ondo)||[]).length,6);assert.equal((sky.match(ondo)||[]).length,4);
  for(const cut of ['linen','gallery','bar','box'])assert.ok(existsSync(new URL(`assets/request/check-ondo-${cut}.webp`,appDir)),cut);
  for(let i=1;i<=10;i++)assert.ok(existsSync(new URL(`assets/request/sheet-dodam-${String(i).padStart(2,'0')}.webp`,appDir)),`sheet-dodam-${i}`);
  // 서버는 도담 장면 열한 장을 그대로 낸다 — 예시 프로젝트 체험(demo.mjs · demo-film.mjs)이 쓴다. 11은 예시 방의 시험장 장면(12-05)이다.
  assert.ok(existsSync(new URL('assets/request/sheet-dodam-11.webp',appDir)),'sheet-dodam-11');
  assert.ok(readFileSync(new URL('./server.mjs',import.meta.url),'utf8').includes("...Array.from({length:11},(_,index)=>'sheet-dodam-'+String(index+1).padStart(2,'0'))"),'서버가 열한 장을 낸다');
  // 처음 그릴 때 바로 받는 그림은 로고와 1쪽의 한 장뿐이다(흰 룩북은 초안 예시의 첫 컷, 하늘 겉은 상영 면). 2쪽부터의 그림은 모두 data-src로 기다린다.
  // 12-16 흰 룩북의 2쪽은 맡길 수 있는 일이고, 하늘 겉의 2쪽은 예전 출연진 그대로다.
  const [first,skyFirst]=[[html,'is-services'],[sky,'is-cast']].map(([view,second])=>{
    const at=view.indexOf(`<section class="sx-p ${second}"`);assert.ok(at>0&&at<view.indexOf('<section class="sx-p is-works"'),`2쪽은 ${second}`);
    assert.doesNotMatch(view.slice(at),/<img\b[^>]*\ssrc=/,'뒤쪽 그림은 처음 그릴 때 받지 않는다(속성 차례와 상관없이)');
    return view.slice(0,at);
  });
  assert.equal((first.match(/<img\b[^>]*\ssrc=/g)||[]).length,2,'흰 룩북 1쪽은 로고와 초안 예시의 첫 컷만 바로 받는다');
  assert.equal((html.match(/<ol class="sx-svc-faces" aria-hidden="true">(?:<li><img [^>]*data-src="[^"]+"[^>]*><\/li>){10}<\/ol>/g)||[]).length,1,'작은 얼굴 열 장도 기다린다');
  assert.match(first,/<img src="\.\/assets\/request\/logo-ink\.webp"/,'흰 룩북의 로고는 먹색 판');
  assert.match(skyFirst,/<img src="\.\/assets\/request\/logo-white\.webp"/,'하늘 겉의 로고는 흰 판 그대로');
  assert.match(read('film.css'),/^\.sx-home img\[data-src\]\{visibility:hidden\}\r?$/m,'아직 붙이지 않은 빈 그림은 자리 그대로 숨긴다 — 판 6 점검이 「깨짐 18」로 셌다');
  const home=read('film-home.mjs');
  assert.ok(home.includes('const warm=i=>{if(hold||i<0)return;for(let k=i;k<=i+2&&k<list.length;k++)hydrate(layers.get(list[k].layer));hydrate(sections[i]);if(pageLoaded())hydrate(sections[i+1]);};'),'지금 쪽부터 두 쪽 앞 무대 그림 · 지금 쪽 그림, 다음 쪽 그림은 문서가 다 불러진 뒤');
  assert.ok(home.includes('if(i===current)return;current=i;\n    warm(i);')||home.includes('if(i===current)return;current=i;\r\n    warm(i);'));
  assert.ok(home.includes("resume(){hold=false;warm(current);later();"),'덮개가 닫히면 그때 붙인다');
  assert.ok(home.includes('const warmAll=()=>{if(hold)return;if(slowData())warm(current);else hydrate(host);};'),'느리지 않은 연결은 load 뒤 쉴 때 다 붙이고, 느린 연결은 지금 쪽 둘레만 붙인다');
});

// 12-16 1쪽 초안 예시: 첫 그림과 대역을 나누지 않고, 받지 못한 그림을 빈칸으로 보여 주지 않는다.
test('1쪽 예시는 보이는 그림이 온 뒤에 다음 그림을 한 장씩 부르고, 다 받은 그림으로만 넘긴다',async t=>{
  const {mountShots,entryView}=await import('./public/pulse-app/film-home.mjs');
  t.mock.timers.enable({apis:['setInterval']});
  // 브라우저처럼: src를 붙이면 complete가 내려가고, 다 오거나(load) 깨지면(error) 다시 선다.
  const shot=i=>{const on=new Set(i?[]:['is-on']),handlers={},img={dataset:i?{src:`./${i}.webp`}:{},complete:!!i,naturalWidth:0,asked:!i,
      set src(_value){img.asked=true;img.complete=false;},removeAttribute(name){if(name==='data-src')delete img.dataset.src;},
      classList:{toggle:(name,state)=>state?on.add(name):on.delete(name)},addEventListener(type,fn){(handlers[type]??=[]).push(fn);},
      done(width=540){img.complete=true;img.naturalWidth=width;for(const fn of handlers[width?'load':'error']||[])fn();},get on(){return on.has('is-on');}};return img;};
  const make=()=>{const shots=[0,1,2,3].map(shot),said=[];return {shots,said,set:mountShots(shots,{onShow:i=>said.push(i)}),asked:()=>shots.map(img=>img.asked?1:0).join(''),now:()=>shots.findIndex(img=>img.on)};};
  const one=make();one.set.play();
  assert.equal(one.asked(),'1000','첫 그림이 오는 동안에는 다른 그림을 부르지 않는다');
  t.mock.timers.tick(5600);assert.equal(one.asked(),'1000');assert.equal(one.now(),0);
  one.shots[0].done();assert.equal(one.asked(),'1100','첫 그림이 오면 다음 한 장만 부른다');
  t.mock.timers.tick(5600);assert.equal(one.now(),0,'아직 오지 않은 그림으로 넘기지 않는다');assert.deepEqual(one.said,[],'장면 글도 보던 그림의 것 그대로다');
  one.shots[1].done();t.mock.timers.tick(2800);assert.equal(one.now(),1);assert.deepEqual(one.said,[1]);assert.equal(one.asked(),'1110','넘어간 뒤에 그다음 한 장을 부른다');
  // 셋째 그림이 깨졌으면 그 자리를 건너 넷째 그림으로 간다.
  one.shots[2].done(0);t.mock.timers.tick(2800);assert.equal(one.now(),1);assert.equal(one.asked(),'1111');
  one.shots[3].done();t.mock.timers.tick(2800);assert.equal(one.now(),3);t.mock.timers.tick(2800);assert.equal(one.now(),0);assert.deepEqual(one.said,[1,3,0]);
  assert.equal(one.shots.filter(img=>img.on).length,1,'보이는 그림은 늘 한 장이다');
  one.set.pause();t.mock.timers.tick(28000);assert.equal(one.now(),0,'쪽을 떠나면 멈춘다');
  // 화면이 사라진 뒤에 첫 그림이 와도 더 부르지 않는다.
  const gone=make();gone.set.play();gone.set.stop();gone.shots[0].done();t.mock.timers.tick(5600);assert.equal(gone.asked(),'1000');gone.set.play();t.mock.timers.tick(5600);assert.equal(gone.now(),0);
  mountShots([]).play();
  // 가까이 온 쪽의 그림을 한꺼번에 붙이는 길(hydrate)은 이 네 장을 건너뛴다.
  assert.ok(read('film-home.mjs').includes("if(img.closest?.('[data-draft-shot]'))continue;"));
  assert.match(entryView({}),/<div class="sx-draft-shot" data-draft-shot><img src="[^"]+"[^>]* class="is-on">(?:<img data-src="[^"]+"[^>]*>){3}<\/div>/);
});

// 브라우저처럼: src를 붙이면 readyState 0. 창의 load를 흉내 낸다.
const fakeVideo=()=>{const attrs=new Map(),handlers={};let src='';
  return {muted:false,playsInline:false,loop:false,preload:'',poster:'',paused:true,currentTime:0,readyState:0,duration:12.33,seeking:false,buffered:{length:0,start:()=>0,end:()=>0},
    get src(){return src;},set src(value){src=value;attrs.set('src',value);},setAttribute(key,value){attrs.set(key,value);},removeAttribute(key){attrs.delete(key);if(key==='src')src='';},getAttribute(key){return attrs.get(key)??null;},
    load(){},play(){this.paused=false;return Promise.resolve();},pause(){this.paused=true;},
    addEventListener(type,fn){(handlers[type]??=[]).push(fn);},removeEventListener(type,fn){handlers[type]=(handlers[type]||[]).filter(item=>item!==fn);}};};
function fakeWindow({readyState='loading',connection}={}){
  const saved={document:Object.getOwnPropertyDescriptor(globalThis,'document'),add:globalThis.addEventListener,remove:globalThis.removeEventListener,nav:Object.getOwnPropertyDescriptor(globalThis.navigator||{},'connection')};
  const loads=new Set();
  globalThis.document={readyState};
  globalThis.addEventListener=(type,fn)=>{if(type==='load')loads.add(fn);};globalThis.removeEventListener=(type,fn)=>{if(type==='load')loads.delete(fn);};
  if(globalThis.navigator)Object.defineProperty(globalThis.navigator,'connection',{value:connection,configurable:true});
  globalThis.requestAnimationFrame??=()=>0;globalThis.cancelAnimationFrame??=()=>{};
  return {loads,fireLoad(){globalThis.document.readyState='complete';for(const fn of [...loads]){loads.delete(fn);fn();}},
    restore(){if(saved.document)Object.defineProperty(globalThis,'document',saved.document);else delete globalThis.document;globalThis.addEventListener=saved.add;globalThis.removeEventListener=saved.remove;if(globalThis.navigator){if(saved.nav)Object.defineProperty(globalThis.navigator,'connection',saved.nav);else delete globalThis.navigator.connection;}}};
}

test('the moving scene waits for the page load, an early overlay cancels the wait, and data saver keeps the picture until a card is chosen',async()=>{
  const {mountClips,slowData}=await import('./public/pulse-app/film-home.mjs');
  const make=options=>{const cards=['a','b'].map(id=>{const video=Object.assign(fakeVideo(),{dataset:{clip:`./assets/request/${id}.mp4`}});return {dataset:{work:id},video,classList:{add(){},remove(){}},querySelector:()=>video};});return {a:cards[0].video,b:cards[1].video,api:mountClips(cards,options)};};
  let w=fakeWindow();
  try{
    const one=make();assert.equal(one.a.muted,true);assert.equal(one.a.loop,true);
    one.api.play();assert.equal(one.a.getAttribute('src'),null,'문서를 불러오는 동안은 영상 파일을 붙이지 않는다');
    assert.equal(w.loads.size,1,'load 기다림은 하나');one.api.play();assert.equal(w.loads.size,1);
    w.fireLoad();assert.match(one.a.getAttribute('src'),/a\.mp4$/,'load 뒤에 붙이고');assert.equal(one.a.paused,false,'틀어 달라던 대로 튼다');
    // load 전에 덮개가 열리면 기다림도 거둔다.
    w.restore();w=fakeWindow();
    const early=make();early.api.play();early.api.suspend();assert.equal(w.loads.size,0);w.fireLoad();assert.equal(early.a.getAttribute('src'),null);
    early.api.stop();one.api.stop();
    // 데이터 절약과 2G: 저절로는 받지 않고, 손님이 칸을 고르면 그때 받는다. 3G는 load 뒤 받는다.
    for(const connection of [{saveData:true,effectiveType:'4g'},{saveData:false,effectiveType:'2g'}]){
      w.restore();w=fakeWindow({readyState:'complete',connection});
      const lean=make();lean.api.play();assert.equal(lean.a.getAttribute('src'),null,'그림으로 둔다');
      lean.api.pick('b');assert.match(lean.b.getAttribute('src'),/b\.mp4$/);assert.equal(lean.a.getAttribute('src'),null);lean.api.stop();
    }
    w.restore();w=fakeWindow({readyState:'complete',connection:{saveData:false,effectiveType:'3g'}});
    const mid=make();mid.api.play();assert.match(mid.a.getAttribute('src'),/a\.mp4$/);mid.api.stop();
    // 1쪽의 도는 예시(12-15)는 처음 온 사람이 모두 만나는 자리라 3G에서도 그림으로 둔다. 빠른 연결은 load 뒤에 받는다.
    const door=make({lean:slowData});door.api.play();assert.equal(door.a.getAttribute('src'),null,'3G의 1쪽은 그림');door.api.stop();
    w.restore();w=fakeWindow({connection:{saveData:false,effectiveType:'4g'}});
    const fast=make({lean:slowData});fast.api.play();assert.equal(fast.a.getAttribute('src'),null,'1쪽 장면도 문서를 불러오는 동안은 받지 않는다');w.fireLoad();assert.match(fast.a.getAttribute('src'),/a\.mp4$/);fast.api.stop();
    // 폭 600px 아래 창은 작은 판을 받는다. 작은 판이 없는 장면은 어느 폭에서나 하나뿐인 판을 받는다.
    const had=Object.getOwnPropertyDescriptor(globalThis,'innerWidth');
    try{
      for(const [width,small,expected] of [[390,true,/a-s\.mp4$/],[600,true,/a-s\.mp4$/],[601,true,/a\.mp4$/],[1440,true,/a\.mp4$/],[390,false,/a\.mp4$/]]){
        Object.defineProperty(globalThis,'innerWidth',{value:width,configurable:true,writable:true});
        w.restore();w=fakeWindow({readyState:'complete',connection:{saveData:false,effectiveType:'4g'}});
        const sized=make({lean:slowData});if(small)sized.a.dataset.clipS='./assets/request/a-s.mp4';
        sized.api.play();assert.match(sized.a.getAttribute('src'),expected,`${width}px${small?'':' · 작은 판 없음'}`);sized.api.stop();
      }
    }finally{if(had)Object.defineProperty(globalThis,'innerWidth',had);else delete globalThis.innerWidth;}
  }finally{w.restore();}
});
