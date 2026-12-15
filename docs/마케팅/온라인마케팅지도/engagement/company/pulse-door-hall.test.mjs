// 첫 화면 1쪽 하늘 입구(2026-12-04, 하늘 한 벌 — 설계 docs/디자인/PULSE고객앱_다시짓기_20261203/하늘_짓기.md)와 모델 띠 복도(11-24, hall.mjs — 손님 방 무대가 쓴다).
// 11-24 문 판(시안 A)과 1쪽 복도 · 들어가는 순간은 12-04에 걷었다. 실제 그림(1440 · 390 넘침 · 콘솔 오류)은 실제 서버 브라우저 확인이 본다. 여기서는 마크업 약속과 안전 장치를 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

globalThis.location??=new URL('http://localhost/pulse-app/');
const {entryView}=await import('./public/pulse-app/film-home.mjs');
const {hallItems,hallView,inHall}=await import('./public/pulse-app/hall.mjs');
const {ACTIVE_ROSTER_MODELS,ACTIVE_IDOL_MODELS,ACTIVE_SOLO_MODELS,ORIGINAL_CHARACTERS}=await import('./public/pulse-app/casting-catalog.mjs');
const {FINISHED_FILMS}=await import('./public/pulse-app/films-view.mjs');
const {startUrlOf}=await import('./public/pulse-app/request-data.mjs');
const appDir=new URL('./public/pulse-app/',import.meta.url);
const read=name=>readFileSync(new URL(name,appDir),'utf8');
const doorOf=html=>{const at=html.indexOf('<section class="sx-p is-door"');return html.slice(at,html.indexOf('</section>',at));};

test('1쪽은 하늘 입구다 — 제목 하나, 두 칸(새 광고 맡기기 · 내 광고 방), 다시 여는 양식 한 벌(앱이 찾는 속성 그대로), 링크 칸은 제 단추로 펼친다',()=>{
  const html=entryView({}),door=doorOf(html);
  assert.match(html,/<section class="sx-p is-door" data-i="0" data-layer="sky">/,'의뢰서와 같은 하늘 층');
  assert.deepEqual(html.match(/<h1\b[\s\S]*?<\/h1>/g),['<h1 class="sx-door-title" data-door-title>사진 한 장 보내면 광고가 돼요</h1>']);
  // 두 칸: 처음 온 사람은 「새 광고 맡기기」, 진행 중인 손님은 「내 광고 방」. 고른 칸의 판만 보이고, 칸은 화살표 · Home · End로도 옮긴다.
  assert.ok(door.includes('<div class="sx-door-tabs" role="tablist" aria-label="바로 가기" data-door-tabs data-on="new"><button type="button" role="tab" id="door-tab-new" aria-controls="door-new" aria-selected="true" tabindex="0" data-door-tab="new">새 광고 맡기기</button><button type="button" role="tab" id="door-tab-room" aria-controls="door-room" aria-selected="false" tabindex="-1" data-door-tab="room">내 광고 방</button></div>'));
  assert.ok(door.includes('<div class="sx-door-panel" id="door-new" role="tabpanel" aria-labelledby="door-tab-new" data-door-panel="new">'));
  assert.ok(door.includes('<div class="sx-door-panel" id="door-room" role="tabpanel" aria-labelledby="door-tab-room" data-door-panel="room" hidden>'));
  assert.ok(read('film-home.mjs').includes("const to={ArrowLeft:at-1,ArrowRight:at+1,Home:0,End:doorTabs.length-1}[event.key];"));
  // 새 광고 칸(12-05): 주소 칸 없이 「광고 의뢰하기」 하나로 바로 의뢰서에 들어간다. 제품 주소는 의뢰서 자료 단계에서 받는다.
  assert.ok(door.includes('<form class="sx-door-form" data-entry-start novalidate><p class="sx-door-ask" data-door-ask data-start-note>'));
  const doorNew=door.slice(door.indexOf('id="door-new"'),door.indexOf('id="door-room"'));
  assert.doesNotMatch(doorNew,/data-entry-url|sx-door-url|door-url-help/,'첫 화면 1쪽에 주소 칸이 없다');
  assert.ok(!doorNew.includes('스마트스토어나 인스타그램 주소면 돼요'));
  assert.match(door,/<button type="submit" class="sx-go is-solid sx-door-start" data-entry="start"><span data-start-label>광고 의뢰하기<\/span>/);
  // 내 광고 방 칸: 11-24 문 판의 양식을 그대로 옮겼다(앱이 찾는 속성 그대로).
  assert.ok(door.includes('의뢰서에 적은 메일만 넣으면 열려요. 가입도 비밀번호도 없어요.'));
  assert.equal((html.match(/data-form="mail-open"/g)||[]).length,1);assert.equal((html.match(/data-form="invite"/g)||[]).length,1);
  for(const attr of ['data-entry-mail','data-mail-step="email"','data-mail-step="code"','data-mail-step="pick"','data-mail-go','data-mail-help','data-action="mail-again"','name="website"'])assert.ok(door.includes(attr),attr);
  assert.match(door,/<form class="sx-invite-form sx-invite-mail" data-form="mail-open" data-entry-mail data-step="email" data-checking novalidate>/);
  assert.match(door,/aria-expanded="false" aria-controls="door-invite">담당자에게 받은 링크로 열기<\/button><form class="sx-invite-form" id="door-invite" data-form="invite" hidden>/);
  assert.match(door,/<button type="submit" class="sx-go is-solid" data-mutate><span data-mail-go>코드 받기<\/span>/);
  assert.match(door,/<p class="sr" role="status" data-door-say><\/p>/,'열리는 순간을 한 번 읽는 칸');
  // 예시는 남긴 세 편 가운데 「시스루」 한 편이고, 누르면 2쪽과 같은 상영 창이 열린다(11-26 결정 — 내린 작품은 쓰지 않는다).
  assert.match(door,/<figure class="sx-door-film" data-in><button type="button" class="sx-door-play" data-work="opalin-seethrough" aria-describedby="door-film-note"><img src="\.\/assets\/films\/opalin-seethrough-poster-v1\.webp" alt=""/);
  assert.equal(FINISHED_FILMS.find(film=>film.id==='opalin-seethrough')?.featured,true);
  assert.doesNotMatch(door,/style=/,'style 속성 글자 없음(CSP)');
  // 오류가 있으면 「내 광고 방」 칸이 열린 채로, 알림이 양식 위에 서고 링크 칸이 펼쳐진다.
  const err=doorOf(entryView({entryError:{title:'초대 링크를 읽지 못했어요',text:'링크 전체를 붙여 넣어 주세요.'}}));
  assert.ok(err.includes('data-door-tabs data-on="room">')&&err.includes('aria-selected="true" tabindex="0" data-door-tab="room">'));
  assert.ok(err.includes('data-door-panel="new" hidden>')&&err.includes('data-door-panel="room">'));
  assert.match(err,/<div class="sx-invite" data-entry-invite><div class="sx-invite-alert" role="alert"><strong>초대 링크를 읽지 못했어요<\/strong>/);
  assert.match(err,/aria-expanded="true" aria-controls="door-invite">[^<]+<\/button><form class="sx-invite-form" id="door-invite" data-form="invite" >/);
});

test('쓰던 의뢰서가 있으면 새 광고 칸의 말이 「쓰던 의뢰서가 있어요 · 이어 쓰기」로 바뀐다',()=>{
  const door=doorOf(entryView({resume:true}));
  assert.ok(door.includes('<p class="sx-door-ask" data-door-ask data-start-note>쓰던 의뢰서가 있어요</p>'));
  assert.match(door,/<button type="submit" class="sx-go is-solid sx-door-start" data-entry="start"><span data-start-label>쓰던 의뢰서 이어 쓰기<\/span>/);
  assert.ok(read('film-home.mjs').includes("$$('[data-door-ask]').forEach(node=>{node.textContent=doorAsk(resume);});"),'이미 그려진 화면도 따라 바뀐다');
});

test('제품 주소 다듬기는 http(s) 주소만 받고, 첫 화면에서 의뢰서로 주소를 넘기는 길은 없다',()=>{
  assert.equal(startUrlOf('smartstore.naver.com/abc'),'https://smartstore.naver.com/abc');
  assert.equal(startUrlOf('  https://www.instagram.com/synk  '),'https://www.instagram.com/synk');
  for(const bad of ['','   ','javascript:alert(1)','ftp://a.com/x','a b.com','localhost','http://localhost:3000','x'.repeat(1001)+'.com','https://user:pw@a.com/x'])assert.equal(startUrlOf(bad),'',bad);
  // 적은 글자 그대로 넘긴다 — 한글을 %로 바꾸면 몇 배로 길어져 서버의 1000자 한도(pulse-requests.mjs)를 넘는다. https://를 붙여 1000자를 넘으면 넘기지 않는다.
  const korean='https://smartstore.naver.com/가게/'+'가'.repeat(400);assert.equal(startUrlOf(korean),korean);
  assert.equal(startUrlOf('a.com/'+'가'.repeat(994)),'');
  const home=read('film-home.mjs'),flow=read('request-flow.mjs');
  for(const [name,body] of [['film-home.mjs',home],['request-flow.mjs',flow],['request-backend.mjs',read('request-backend.mjs')],['request-data.mjs',read('request-data.mjs')]])
    assert.doesNotMatch(body,/START_URL_KEY|pulse-start-url|handUrl|startUrl:|backend.startUrl|data-entry-url/,name);
  assert.ok(home.includes("$('[data-entry-start]')?.addEventListener('submit',event=>{event.preventDefault();cancelTrustWait();if($('.sx-door-start')?.hidden)return;onStart?.();});"),'쉬는 동안은 열지 않고, 아니면 바로 의뢰서를 연다');
  assert.ok(flow.includes("field({bind:'pageUrl',"),'의뢰서 자료 단계의 주소 칸은 그대로');
});

test('쪽 번호는 모든 쪽에서 제목 열 왼쪽 끝에 서서 오른쪽 판과 겹치지 않고, 위 줄 띠는 쪽이 창보다 길어 글이 그 밑을 지날 때만 깐다',()=>{
  const css=read('film.css'),home=read('film-home.mjs');
  assert.match(css,/\.sx-nums\{--n:28px;position:fixed;left:clamp\(24px,5vw,72px\);/,'12-04 하늘 2판: 일곱 쪽이 같은 짜임이라 쪽 번호가 자리를 옮기지 않는다');
  assert.match(css,/\.sx-p\{[^}]*padding:clamp\(84px,11vh,104px\) clamp\(20px,3\.4vw,56px\) clamp\(20px,3\.4vh,36px\) clamp\(24px,5vw,72px\)\}/,'왼쪽 끝은 쪽의 왼쪽 여백과 같은 값');
  assert.ok(home.includes("host.classList.toggle('is-scrolled',y>at.offsetTop+4&&at.offsetHeight>reel.clientHeight+4);"),'창에 맞는 쪽은 띠를 깔지 않는다');
  // 낮은 창에서 「시스루」 카드는 쪽 번호 위에서 끝나야 한다. 설명 글을 접고 칸을 줄이며, 좁고 낮은 창은 카드를 접는다
  assert.ok(css.includes('@media (min-width:821px) and (min-aspect-ratio:10001/10000) and (max-height:660px){.sx-door-film{--pH:clamp(120px,calc(100vh - 445px),160px)}@supports (height:1dvh){.sx-door-film{--pH:clamp(120px,calc(100dvh - 445px),160px)}}.sx-door-film figcaption{display:none}}'))   // 사용자 정의 속성의 dvh는 @supports 안에서만(pulse-trust-guide -r2 P2 ①);
  assert.ok(css.includes('@media (min-width:821px) and (max-width:960px) and (min-aspect-ratio:10001/10000) and (max-height:660px){.sx-door-film{display:none}}'));
  assert.ok(css.indexOf('(max-height:660px){.sx-door-film{--pH')>css.indexOf('(max-height:700px){.sx-door-hero{padding-top:20px}'),'700px 규칙보다 뒤라 이긴다');
  // 12-08 출연진 3축: 낮은 창에서도 출연진을 접지 않는다 — 유리 판이 창보다 길면 판 안에서 내린다.
  assert.doesNotMatch(css,/\.sx-door-cast\{display:none\}/);
  assert.match(css,/@media \(min-width:821px\) and \(min-aspect-ratio:1001\/1000\)\{\r?\n  \.sx-door\{max-height:calc\(100vh - clamp\(84px,11vh,104px\) - clamp\(20px,3\.4vh,36px\)\);overflow-y:auto;/);
});

test('복도: 현행 출연진 15종(버추얼 아이돌 8명 · 전속 솔로 모델 2명 · 오리지널 캐릭터 5종)과 세로 완성 광고, 현행 출연진은 앱 내 정본 사진, 세 벌 중 가운데 벌만 화면 읽기에',()=>{
  const items=hallItems(),models=items.filter(item=>item.kind==='model'),films=items.filter(item=>item.kind==='film');
  assert.deepEqual(models.map(item=>item.id).sort(),ACTIVE_ROSTER_MODELS.map(item=>item.id).sort(),'현행 15종(아이돌 8 + 솔로 2 + 오리지널 캐릭터 5) — 예전 일반 모델 · 퇴역한 여섯 명 없음');
  assert.equal(models.length,15);
  for(const id of ['F09','F10','F11','F15','M09','M10'])assert.ok(!models.some(item=>item.id===id),`${id} retired`);
  assert.equal(inHall('M03'),false);assert.equal(inHall('IP01'),false);assert.equal(inHall('F08'),false,'현행 아이돌은 앱 내 정본 사진 사용(외부 wall.webp 누락 · 무정지 자동재생 방지)');assert.equal(inHall('F02'),false,'12-09 옛 스톡모델 12명 삭제 — 걷는 한 컷이 있는 모델(MOVING_MODELS)이 없다');
  assert.equal(models[0].id,'F12','대표 걸그룹 리더 카린부터');
  const idolIds=new Set([...ACTIVE_IDOL_MODELS,...ACTIVE_SOLO_MODELS].map(item=>item.id)),charIds=new Set(ORIGINAL_CHARACTERS.map(item=>item.id));
  for(const item of models){
    if(idolIds.has(item.id)){assert.equal(item.still,`./assets/casting/${item.id.toLowerCase()}.webp`);assert.equal(item.walk,'');assert.equal(item.char,false);}
    else{assert.ok(charIds.has(item.id),item.id);assert.match(item.still,/^\.\/assets\/casting\/ip\/[a-z]+-studio-169\.webp$/);assert.equal(item.walk,'');assert.equal(item.char,true);}
  }
  assert.doesNotMatch(read('hall.mjs'),/-loop\.mp4/,'404가 나는 옛 -loop.mp4 주소를 쓰지 않는다');
  for(const item of films)assert.equal(FINISHED_FILMS.find(film=>film.id===item.id)?.orientation,'portrait',item.id);
  // 2026-11-26: 남긴 세 편은 모두 가로라 복도에는 모델만 섰다. 세로 작품을 다시 올리면 저절로 사이에 선다.
  // 12-06: 세로라도 공모전 작품(entry)이나 함께 적어야 할 문구(fine)가 있으면 서지 않는다. 깨노니 출품작은 2쪽과 상영 창에서만 표기 · 문구와 함께 보인다.
  assert.equal(films.length,FINISHED_FILMS.filter(film=>film.orientation==='portrait'&&!film.entry&&!film.fine).length);
  assert.ok(FINISHED_FILMS.some(film=>film.id==='kkenoni-wake'&&film.orientation==='portrait'&&film.fine),'세로 작품 깨노니가 목록에 있다');
  assert.ok(!items.some(item=>item.id==='kkenoni-wake'),'깨노니 출품작은 복도에 서지 않는다');
  const html=hallView(items),n=items.length;
  assert.equal((html.match(/class="sx-hall-strip /g)||[]).length,n*3);
  assert.equal((html.match(/ aria-hidden="true" aria-label=/g)||[]).length,n*2,'바깥 두 벌은 화면 읽기에서 뺀다');
  assert.equal((html.match(/data-hall-i="\d+" data-hall-id="[^"]+" tabindex="-1"/g)||[]).length,n*3,'Tab은 처음부터 띠에 걸리지 않고, 가운데 한 칸만 hall.mjs가 연다');
  const first=Number(html.match(/data-first="(\d+)"/)[1]);assert.ok(first>=n&&first<n*2,'가운데 벌에서 시작');
  assert.match(html,/<button type="button" class="sx-hall-hold sx-small" data-hall-hold>자동 넘김 멈추기<\/button>/,'저절로 넘기는 것을 멈출 수 있다(이름만 바뀐다 — 눌림 상태를 함께 바꾸면 화면 읽기가 뜻을 뒤집는다)');
  assert.doesNotMatch(html,/style=/,'style 속성 글자 없음(CSP)');
});

test('복도의 움직임: 손이 닿거나 초점이 안에 있거나 숨은 탭 · 움직임 줄이기면 넘기지 않고, 손을 올려도 띠를 옮기지 않는다',()=>{
  const hall=read('hall.mjs');
  assert.ok(hall.includes("const busy=()=>held||alone||gone||quiet()||document.hidden||reduced()||Date.now()<pause||(canHover()&&box.matches(':hover'))||!!box.querySelector(':focus-visible');"),'키보드 초점일 때만 멈춘다 — 누른 단추가 초점을 쥐어도 다시 넘어간다. 손을 올린 멈춤은 마우스 화면에서만(터치는 누른 뒤에도 :hover가 남는다)');
  assert.ok(hall.includes("if(box.querySelector(':focus-visible')&&document.activeElement!==holdButton)strip.focus({preventScroll:true});"),'저절로 넘길 때 초점을 끌고 다니지 않는다 — 키보드 초점일 때만 새 띠로 옮긴다');
  assert.ok(hall.includes("const canHover=()=>typeof matchMedia==='function'&&matchMedia('(hover:hover)').matches;"));
  assert.match(read('film.css'),/\.sx-models-m\{display:none\}/,'휴대폰용 「내 모델」은 넓은 화면에서 숨는다');
  assert.doesNotMatch(hall,/mouseenter|pointerenter/,'손을 올린다고 띠가 움직이지 않는다(큰 움직임 멀미)');
  assert.ok(hall.includes("if(alone||!['ArrowLeft','ArrowRight'].includes(event.key)||event.target===holdButton)return;"),'좌우 화살표는 복도 안에서만');
  const home=read('film-home.mjs');
  assert.doesNotMatch(home,/hall\.mjs|mountHall|hallApi/,'12-04부터 첫 화면은 복도를 붙이지 않는다(복도는 손님 방 무대가 쓴다)');
  assert.ok(home.includes('linkForm.after(phone);'),'휴대폰 「내 모델」은 링크 칸 뒤');
  assert.match(read('film.css'),/\.sx-hall-track\.is-still,\.sx-hall-track\.is-still :is\(\.sx-hall-strip,\.sx-hall-tag\)\{transition:none\}/,'조용히 옮길 때 띠 폭 · 이름표 전환도 끈다');
  assert.ok(home.includes("for(const [set,cls] of [[clips,'is-works'],[pair,'is-promise']]){if(cls===here)set.play();else set.pause();}"),'도는 장면은 그 쪽에 있는 동안만 돌고, 1쪽에서는 받지 않는다');
  const css=read('film.css');
  assert.match(css,/@media \(prefers-reduced-motion:reduce\)\{\.sx-hall-track,\.sx-hall-strip,\.sx-hall-tag\{transition:none\}/);
});

test('열리는 순간: 1쪽 복도를 걷어 기다림 없이 방으로 간다 — 앱의 기다림 자리는 그대로 두고 첫 화면이 바로 끝낸다',()=>{
  const app=read('app.mjs'),home=read('film-home.mjs');
  assert.ok(app.includes("accept(result);s.entryError=null;if(entryHandle&&s.project){await Promise.all([entryHandle.arrive(arrivalModel(s.project),{title:s.project.title||''}),s.mode==='customer'?ensureLegacyCss():null]);if(requestEpoch!==epoch)return;}}booting=false;"));
  assert.ok(home.includes('arrive(){return Promise.resolve();}'),'기다리지 않는다');
  assert.doesNotMatch(home,/arriving|setTimeout\(done,1800\)/);
  // 메일로 열기 확인 결과는 「내 광고 방」 칸이 받는다(꺼지면 링크 칸을 편다).
  assert.ok(app.includes("entryHandle.mail?.(!!mailOpenAvailable);"));
  assert.ok(home.includes("box.hidden=!available;linkButton.hidden=!available;if(!available){showLink(true);"));
});

// 화면 최종 검수(pulse-roster3axis-fe-20261208) F3: 접수를 쉬는 동안에는 이어 쓰기가 있어도 맞춤 전속 제작 단추가 숨고, 공개 스위치가 늦게 켜져도 다시 나오지 않는다.
test('mountEntry 실제 실행: 쉬는 동안 그려진 첫 화면은 스위치가 켜져도 맞춤 전속 제작 단추를 숨기고, 쉼이 풀리면 보인다',async()=>{
  const {mountEntry}=await import('./public/pulse-app/film-home.mjs');
  const node=(extra={})=>{const listeners=new Map(),attrs=new Map(),classes=new Set();const self={dataset:{},style:{setProperty(){},removeProperty(){}},hidden:false,open:false,innerHTML:'',textContent:'',value:'',children:[],
    classList:{add:(...a)=>a.forEach(c=>classes.add(c)),remove:(...a)=>a.forEach(c=>classes.delete(c)),toggle:(c,on)=>on===undefined?(classes.has(c)?classes.delete(c):classes.add(c)):on?classes.add(c):classes.delete(c),contains:c=>classes.has(c)},
    setAttribute(k,v){attrs.set(k,String(v));},getAttribute(k){return attrs.has(k)?attrs.get(k):null;},removeAttribute(k){attrs.delete(k);},hasAttribute(k){return attrs.has(k);},toggleAttribute(){},
    addEventListener(type,fn){(listeners.get(type)||listeners.set(type,[]).get(type)).push(fn);},removeEventListener(type,fn){const list=listeners.get(type);if(list&&list.includes(fn))list.splice(list.indexOf(fn),1);},
    dispatchEvent(){return true;},querySelector(){return null;},querySelectorAll(){return [];},closest(){return null;},matches(){return false;},focus(){},scrollIntoView(){},remove(){},after(){},
    ...extra};return self;};
  const keys=['document','addEventListener','removeEventListener','matchMedia','cancelAnimationFrame','requestAnimationFrame'],prev=Object.fromEntries(keys.map(key=>[key,globalThis[key]]));
  globalThis.addEventListener=()=>{};globalThis.removeEventListener=()=>{};globalThis.matchMedia=()=>({matches:false});globalThis.cancelAnimationFrame=()=>{};globalThis.requestAnimationFrame=()=>0;
  globalThis.document={documentElement:node(),readyState:'complete',hidden:false,activeElement:null,querySelector:()=>null,createElement:()=>node()};
  try{
    const html=entryView({paused:{until:'2026-12-20'},resume:true,custom:false});
    const home=html.match(/^<div class="sx-home[^"]*"([^>]*)>/);
    assert.ok(home,'.sx-home first');assert.match(home[1],/ data-entry-paused="1"/,'the paused mark rides on .sx-home even while the draft can be resumed');
    assert.match(html,/data-entry="start-custom"/);
    // 그린 그대로: 맞춤 카드는 스위치가 꺼진 채(custom:false) 숨어 있다.
    const customs=[node({hidden:true}),node({hidden:true})],box=node({hidden:true});
    const bySel={'[data-door-custom]':box,'[data-reel]':node({pause(){},load(){},play(){return Promise.resolve();}}),'form[data-form="invite"]':node(),'[data-door-link]':node()};
    const host=node({dataset:{entryPaused:'1'},querySelector:q=>bySel[q]||(bySel[q]=node()),querySelectorAll:q=>q==='[data-entry="start-custom"]'?customs:q==='.sx-p'?[node()]:[]});
    const root=node({querySelector:q=>q==='.sx-home'?host:null});
    const handle=mountEntry(root,{animate:false});
    handle.update({paused:undefined,resume:true});
    handle.setCustomFeatures({request:true,real:false});
    assert.equal(box.hidden,false,'the custom card itself follows the switch');
    assert.ok(customs.every(button=>button.hidden),'while intake is paused the custom start buttons stay hidden, even with a draft to resume');
    handle.update({paused:null,resume:true});
    assert.ok(customs.every(button=>!button.hidden),'once the pause lifts the custom start buttons show');
    handle.update({paused:{until:'2026-12-22'}});
    assert.ok(customs.every(button=>button.hidden),'a new pause hides them again');
    handle.unmount();
  }finally{for(const key of keys){if(prev[key]===undefined)delete globalThis[key];else globalThis[key]=prev[key];}}
});
