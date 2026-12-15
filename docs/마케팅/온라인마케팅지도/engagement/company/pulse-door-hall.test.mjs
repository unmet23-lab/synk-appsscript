// 첫 화면 1쪽(2026-12-15 흰 룩북, 예전 하늘 입구는 ?look=sky — 설계 docs/디자인/PULSE고객앱_다시짓기_20261203/하늘_짓기.md)과 모델 띠 복도(11-24, hall.mjs — 손님 방 무대가 쓴다).
// 11-24 문 판(시안 A)과 1쪽 복도 · 들어가는 순간은 12-04에 걷었다. 실제 그림(1440 · 390 넘침 · 콘솔 오류)은 실제 서버 브라우저 확인이 본다. 여기서는 마크업 약속과 안전 장치를 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';

globalThis.location??=new URL('http://localhost/pulse-app/');
const {entryView}=await import('./public/pulse-app/film-home.mjs');
const {hallItems,hallView,inHall}=await import('./public/pulse-app/hall.mjs');
const {ACTIVE_ROSTER_MODELS,ACTIVE_IDOL_MODELS,ACTIVE_SOLO_MODELS,ORIGINAL_CHARACTERS}=await import('./public/pulse-app/casting-catalog.mjs');
const {FINISHED_FILMS}=await import('./public/pulse-app/films-view.mjs');
const {startUrlOf}=await import('./public/pulse-app/request-data.mjs');
const appDir=new URL('./public/pulse-app/',import.meta.url);
const read=name=>readFileSync(new URL(name,appDir),'utf8');
const doorOf=html=>{const at=html.indexOf('<section class="sx-p is-door"');return html.slice(at,html.indexOf('</section>',at));};

// 두 겉이 함께 쓰는 1쪽 알맹이: 의뢰 단추 양식과 다시 여는 양식(앱이 찾는 속성 그대로).
function sharedDoor(html,door,look){
  assert.deepEqual(html.match(/<h1\b[\s\S]*?<\/h1>/g),['<h1 class="sx-door-title" data-door-title><span>사진 한 장 보내면</span> <b>광고가 돼요</b></h1>'],look);
  // 새 광고 칸(12-05): 주소 칸 없이 「광고 의뢰하기」 하나로 바로 의뢰서에 들어간다. 제품 주소는 의뢰서 자료 단계에서 받는다.
  assert.ok(door.includes('<form class="sx-door-form" data-entry-start novalidate><p class="sx-door-ask" data-door-ask data-start-note>'),look);
  const doorNew=door.slice(door.indexOf('id="door-new"'),door.indexOf('id="door-room"'));
  assert.doesNotMatch(doorNew,/data-entry-url|sx-door-url|door-url-help/,'첫 화면 1쪽에 주소 칸이 없다');
  assert.ok(!doorNew.includes('스마트스토어나 인스타그램 주소면 돼요'));
  assert.match(door,/<button type="submit" class="sx-go is-solid sx-door-start" data-entry="start"><span data-start-label>광고 의뢰하기<\/span>/);
  // 내 광고 방 칸: 11-24 문 판의 양식을 그대로 옮겼다(앱이 찾는 속성 그대로).
  assert.ok(door.includes('의뢰서에 적은 메일만 넣으면 열려요. 가입도 비밀번호도 없어요.'));
  assert.equal((html.match(/data-form="mail-open"/g)||[]).length,1);assert.equal((html.match(/data-form="invite"/g)||[]).length,1);
  for(const attr of ['data-entry-mail','data-mail-step="email"','data-mail-step="code"','data-mail-step="pick"','data-mail-go','data-mail-help','data-action="mail-again"','name="website"'])assert.ok(door.includes(attr),`${look} ${attr}`);
  assert.match(door,/<form class="sx-invite-form sx-invite-mail" data-form="mail-open" data-entry-mail data-step="email" data-checking novalidate>/);
  assert.match(door,/aria-expanded="false" aria-controls="door-invite">담당자에게 받은 링크로 열기<\/button><form class="sx-invite-form" id="door-invite" data-form="invite" hidden>/);
  assert.match(door,/<button type="submit" class="sx-go is-solid" data-mutate><span data-mail-go>코드 받기<\/span>/);
  assert.match(door,/<p class="sr" role="status" data-door-say><\/p>/,'열리는 순간을 한 번 읽는 칸');
  assert.doesNotMatch(door,/style=/,'style 속성 글자 없음(CSP)');
}
const BROKEN={title:'초대 링크를 읽지 못했어요',text:'링크 전체를 붙여 넣어 주세요.'};
function sharedError(err){
  assert.match(err,/<div class="sx-invite" data-entry-invite><div class="sx-invite-alert" role="alert"><strong>초대 링크를 읽지 못했어요<\/strong>/);
  assert.match(err,/aria-expanded="true" aria-controls="door-invite">[^<]+<\/button><form class="sx-invite-form" id="door-invite" data-form="invite" >/);
}

test('1쪽은 흰 종이다(12-15 흰 룩북) — 제목 하나, 도는 예시 한 편, 새 광고 칸과 내 광고 방 칸, 다시 여는 양식 한 벌',()=>{
  const html=entryView({}),door=doorOf(html);
  assert.match(html,/<section class="sx-p is-door" data-i="0" data-layer="paper">/);
  sharedDoor(html,door,'book');
  // 칸 고르는 탭이 없다. 「새 광고 맡기기」 탭과 「광고 의뢰하기」 단추가 같은 말이었다. 「내 광고 방」은 머리 줄에서 열고 「새 광고 맡기기」로 돌아온다.
  assert.doesNotMatch(html,/data-door-tabs|data-door-tab=|role="tab/);
  assert.match(html,/^<div class="sx-home is-book" data-door-on="new">/);
  assert.match(html,/<nav class="sx-top-nav" aria-label="바로 가기"><button type="button" data-entry="open">내 광고 방<\/button>/);
  assert.ok(door.includes('<div class="sx-door-panel" id="door-new" data-door-panel="new">'));
  assert.ok(door.includes('<div class="sx-door-panel" id="door-room" role="group" aria-labelledby="door-room-head" data-door-panel="room" hidden><div class="sx-door-room-head"><h2 class="sx-door-room-title" id="door-room-head">내 광고 방</h2><button type="button" class="sx-small sx-door-back" data-door-back>새 광고 맡기기</button></div>'));
  // 예시는 「시스루」 한 편이고(새 뮤직비디오가 나올 때까지), 소리 없이 도는 앞쪽 장면 위를 누르면 상영 창이 열린다.
  assert.match(door,/<figure class="sx-door-film"><button type="button" class="sx-door-play" data-work="opalin-seethrough" aria-describedby="door-film-note"><span class="sx-door-shot"><img src="\.\/assets\/request\/film-opalin-seethrough\.webp" alt="" width="1280" height="1024"[^>]*><video data-clip="\.\/assets\/request\/film-opalin-seethrough\.mp4" data-clip-s="\.\/assets\/request\/film-opalin-seethrough-s\.mp4" muted playsinline loop preload="none" tabindex="-1" aria-hidden="true"><\/video><\/span><span class="sx-door-name" data-in><b>시스루<\/b>/);
  assert.ok(existsSync(new URL('assets/request/film-opalin-seethrough.webp',appDir)),'영상을 받기 전에 서는 첫 그림');
  assert.equal(FINISHED_FILMS.find(film=>film.id==='opalin-seethrough')?.featured,true);
  // 오류가 있으면 「내 광고 방」 칸이 열린 채로, 알림이 양식 위에 서고 링크 칸이 펼쳐진다.
  const broken=entryView({entryError:BROKEN}),err=doorOf(broken);
  assert.match(broken,/^<div class="sx-home is-book has-entry-error" data-door-on="room">/);
  assert.ok(err.includes('data-door-panel="new" hidden>')&&err.includes('data-door-panel="room">'));
  sharedError(err);
});

test('하늘 겉(?look=sky)은 예전 입구 그대로다 — 유리 판의 두 칸 탭을 화살표 · Home · End로도 옮긴다',()=>{
  const html=entryView({look:'sky'}),door=doorOf(html);
  assert.match(html,/<section class="sx-p is-door" data-i="0" data-layer="sky">/,'의뢰서와 같은 하늘 층');
  sharedDoor(html,door,'sky');
  assert.ok(door.includes('<div class="sx-door-tabs" role="tablist" aria-label="바로 가기" data-door-tabs data-on="new"><button type="button" role="tab" id="door-tab-new" aria-controls="door-new" aria-selected="true" tabindex="0" data-door-tab="new">새 광고 맡기기</button><button type="button" role="tab" id="door-tab-room" aria-controls="door-room" aria-selected="false" tabindex="-1" data-door-tab="room">내 광고 방</button></div>'));
  assert.ok(door.includes('<div class="sx-door-panel" id="door-new" role="tabpanel" aria-labelledby="door-tab-new" data-door-panel="new">'));
  assert.ok(door.includes('<div class="sx-door-panel" id="door-room" role="tabpanel" aria-labelledby="door-tab-room" data-door-panel="room" hidden>'));
  assert.ok(read('film-home.mjs').includes("const to={ArrowLeft:at-1,ArrowRight:at+1,Home:0,End:doorTabs.length-1}[event.key];"));
  assert.match(door,/<figure class="sx-door-film" data-in><button type="button" class="sx-door-play" data-work="opalin-seethrough" aria-describedby="door-film-note"><img src="\.\/assets\/films\/opalin-seethrough-poster-v1\.webp" alt=""/);
  const err=doorOf(entryView({look:'sky',entryError:BROKEN}));
  assert.ok(err.includes('data-door-tabs data-on="room">')&&err.includes('aria-selected="true" tabindex="0" data-door-tab="room">'));
  assert.ok(err.includes('data-door-panel="new" hidden>')&&err.includes('data-door-panel="room">'));
  sharedError(err);
});

test('흰 룩북의 머리 줄은 쪽 이름으로 옮겨 다니고, 작품 쪽과 진행 쪽은 제 알맹이를 갖는다',()=>{
  const html=entryView({}),sections=[...html.matchAll(/<section class="sx-p (is-[a-z]+)" data-i="(\d)"/g)].map(([,cls,i])=>[cls,i]);
  assert.deepEqual(sections.map(([cls])=>cls),['is-door','is-cast','is-works','is-check','is-promise','is-stages','is-maker','is-end']);
  const from=html.indexOf('<nav class="sx-nums is-names"'),nav=html.slice(from,html.indexOf('</nav>',from));
  const names=[...nav.matchAll(/<button type="button" data-go="(\d)" data-to="(\d)">([^<]+)<\/button>/g)].map(([,go,to,name])=>[sections[Number(go)][0],sections[Number(to)][0],name]);
  assert.deepEqual(names,[['is-cast','is-cast','출연진'],['is-works','is-works','완성 작품'],['is-check','is-stages','제작 과정'],['is-maker','is-maker','만드는 사람']],'이름을 누르면 그 묶음의 첫 쪽으로 간다');
  // 「제작 과정」은 세 번 확인 · 만드는 법 · 진행 순서 세 쪽을 묶는다. 그 사이 어느 쪽에 있어도 이름이 켜져 있다.
  assert.ok(read('film-home.mjs').includes('data-to'),'묶음의 끝 쪽');
  assert.ok(read('film-home.mjs').includes(`if(!host.classList?.contains?.('is-book'))$('.sx-top-nav [data-entry="open"]')?.after(top);`),'내 모델은 머리 줄을 늘리지 않고 내 광고 방 칸 안에서 연다');
  // 작품 쪽에서 바로 맡길 수 있고, 접수를 쉬는 동안에는 그 단추도 숨는다.
  const page=(cls,source)=>{const from=source.indexOf(`<section class="sx-p ${cls}"`);return source.slice(from,source.indexOf('</section>',from));};
  assert.match(page('is-works',html),/<button type="button" class="sx-go is-solid" data-entry="start-works"><span data-start-label>광고 의뢰하기<\/span>/);
  assert.match(page('is-works',entryView({paused:{until:'2026-12-22'}})),/data-entry="start-works" hidden>/);
  // 진행 쪽: 보내신 사진 한 장과 그 사진으로 만든 장면을 나란히 둔다. 가상 브랜드라고 밝힌다.
  assert.match(page('is-stages',html),/<div class="sx-shots" data-in><figure><img data-src="\.\/assets\/request\/how-ondo-pack\.webp"[^>]*><figcaption>보내신 사진<\/figcaption><\/figure><figure><img data-src="\.\/assets\/request\/how-ondo-scene\.webp"[^>]*><figcaption>그 사진으로 만든 장면 이미지<\/figcaption><\/figure><p class="sx-small">예시: 가상 향수 브랜드 ONDO의 15초 광고<\/p><\/div>/);
  for(const name of ['how-ondo-pack','how-ondo-scene'])assert.ok(existsSync(new URL(`assets/request/${name}.webp`,appDir)),name);
  const sky=entryView({look:'sky'});
  assert.doesNotMatch(sky,/sx-shots|data-entry="start-works"|is-names/,'하늘 겉에는 더하지 않는다');
  // 이력 줄은 작품 이름만 굵다.
  const credits=page('is-maker',html);
  for(const name of ['잠깐','문 밖에 서서','다리가 기억하는 것'])assert.ok(credits.includes(`<b>「${name}」</b>`),name);
});

test('출연진 쪽: 고른 한 사람이 제품을 든 장면으로 큰 무대에 서고, 열다섯 얼굴은 무대를 바꾸는 단추이며, 의뢰는 무대의 단추 하나로 시작한다',()=>{
  const castOf=html=>{const at=html.indexOf('<section class="sx-p is-cast"');return html.slice(at,html.indexOf('</section>',at));};
  const all=[...ACTIVE_IDOL_MODELS,...ACTIVE_SOLO_MODELS,...ORIGINAL_CHARACTERS],open=castOf(entryView({}));
  const faces=[...open.matchAll(/<li><button type="button" class="sx-cast-pick" data-cast="([A-Z0-9]+)" aria-pressed="(true|false)"><span class="sx-cast-face"><img/g)];
  assert.deepEqual(faces.map(match=>match[1]),all.map(model=>model.id),'열다섯 명 모두, 화면에 선 차례대로');assert.equal(faces.length,15,'아이돌 여덟, 솔로 둘, 캐릭터 다섯');
  assert.equal((open.match(/<li>/g)||[]).length,faces.length,'누를 수 없는 얼굴이 섞여 있지 않다');
  assert.deepEqual(faces.filter(match=>match[2]==='true').map(match=>match[1]),['F12'],'처음에는 첫 사람이 무대에 서 있다');
  // 무대: 사진은 가까이 왔을 때 붙이고(data-src), 화소비가 높은 화면만 큰 판을 받는다. 이름 · 소속 · 어울리는 광고 · 의뢰 단추가 그 아래에 선다.
  assert.match(open,/<div class="sx-cast-now-shot" data-cast-now="F12"><img data-src="\.\/assets\/request\/model-scene-f12\.webp" data-srcset="\.\/assets\/request\/model-scene-f12\.webp 960w, \.\/assets\/request\/model-scene-f12-l\.webp 1600w" sizes="/);
  assert.ok(open.includes('<b>카린</b> <span>RIVET 버추얼 걸그룹</span></p><p class="sx-cast-now-fit">패션, 뷰티 광고에 잘 맞아요.</p>'));
  assert.match(open,/<button type="button" class="sx-go is-solid sx-cast-now-go" data-cast-go><span data-cast-go-label>이 모델로 의뢰하기<\/span>/);
  assert.ok(open.includes('<p class="sx-cast-hint">마음에 드는 모델을 누르면 크게 보여 드려요.</p>'));
  // 문서 차례가 휴대폰에서 보이는 차례와 같다: 무대 사진 → 얼굴 줄 → 이름과 의뢰 단추 → 맞춤 제작 띠. CSS로 자리를 바꾸지 않는다.
  const spots=['data-cast-now=','class="sx-cast-hint"','class="sx-cast-line"','data-cast="IP05"','data-cast-say','data-cast-go>','data-door-custom'].map(mark=>{const i=open.indexOf(mark);assert.ok(i>=0,mark);return i;});
  assert.deepEqual(spots,[...spots].sort((a,b)=>a-b));
  // 접수를 쉬는 동안에는 의뢰 단추만 숨고 얼굴은 그대로 골라 볼 수 있다. 하늘 겉에는 무대도 단추도 없다.
  const rest=castOf(entryView({paused:{until:'2026-12-22'}}));
  assert.match(rest,/data-cast-go hidden>/);
  assert.equal((rest.match(/class="sx-cast-pick" data-cast="[A-Z0-9]+" aria-pressed="(?:true|false)">/g)||[]).length,faces.length);
  assert.doesNotMatch(entryView({look:'sky'}),/sx-cast-pick|data-cast=|sx-cast-hint|sx-cast-now|sx-cast-face/);
  // 무대 사진은 열다섯 명 모두 있고 서버가 낸다: 사람은 의뢰서와 같은 장면, 캐릭터는 스튜디오 화보를 세로로 오린 그림.
  const server=readFileSync(new URL('./server.mjs',import.meta.url),'utf8');
  for(const model of all){const character=ORIGINAL_CHARACTERS.includes(model),file=(character?'cast-':'model-scene-')+model.id.toLowerCase();assert.ok(existsSync(new URL(`assets/request/${file}.webp`,appDir)),file);if(character)assert.ok(server.includes(`'${file}'`),file);}
  const home=read('film-home.mjs');
  assert.ok(home.includes("const face=event.target.closest('[data-cast]');if(face){showCast(face.dataset.cast);return;}"),'얼굴은 무대만 바꾼다');
  assert.ok(home.includes("if(!castGoButton.hidden)onStart?.({castPick:castWant});return;"),'의뢰서를 여는 길은 「광고 의뢰하기」와 같고, 고른 모델만 함께 넘긴다');
  assert.ok(home.includes('castWant=id;const seq=++castSeq;'),'무대 사진이 오는 중에 의뢰를 눌러도 마지막에 누른 얼굴로 연다');
  // 고르는 단추 안의 사진은 모두 alt가 비어 이름만 읽힌다. 설명은 무대 사진이 맡는다.
  const buttons=[...open.matchAll(/<button type="button" class="sx-cast-pick"[\s\S]*?<\/button>/g)].map(match=>match[0]);
  assert.equal(buttons.length,faces.length);for(const button of buttons)assert.match(button,/<img [^>]*alt=""/);
  assert.ok(home.includes('if(gone||seq!==castSeq)return;'),'빨리 여럿을 누르면 마지막에 누른 사람만 선다');
});

// 노트북의 실제 브라우저 창은 1366x633, 1280x585쯤이다. 창 높이로만 정한 칸은 그 높이에서 우표만 해지거나 사라졌다(12-15).
test('창 높이로 정하는 칸은 모두 바닥이 있다 — 낮은 노트북 창이나 눕힌 휴대폰에서 얼굴과 작품이 사라지지 않는다',()=>{
  const css=read('film.css').replace(/\/\*[\s\S]*?\*\//g,''),tall=/\d[dls]?vh\b|var\(--ch\)/,sized=/^\s*(?:max-)?(?:width|height)\s*:/,floor=/(?:max|clamp)\(\d+px/;
  const lines=[...css.matchAll(/([^{}]*\.is-book[^{}]*)\{([^{}]*)\}/g)].flatMap(([,at,body])=>body.split(';').filter(line=>sized.test(line)&&tall.test(line)).map(line=>`${at.trim()} { ${line.trim()} }`));
  assert.ok(lines.length>=8,`창 높이로 정하는 칸 ${lines.length}곳`);
  assert.deepEqual(lines.filter(line=>!floor.test(line)),[]);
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
  // 12-06: 세로라도 공모전 작품(entry)이나 함께 적어야 할 문구(fine)가 있으면 서지 않는다.
  // 12-15: 세로 공모전 수상작 「잠깐」은 작품 쪽과 상영 창에서만 보이고, 저희 아이돌 데뷔 필름 두 편(NOCTIN · RIVET)이 복도 모델 사이에 선다.
  assert.equal(films.length,FINISHED_FILMS.filter(film=>film.orientation==='portrait'&&!film.entry&&!film.fine).length);
  assert.ok(FINISHED_FILMS.some(film=>film.id==='jamkkan'&&film.orientation==='portrait'&&film.entry),'세로 수상작 「잠깐」이 목록에 있다');
  assert.ok(!items.some(item=>item.id==='jamkkan'),'공모전 수상작은 복도에 서지 않는다');
  assert.deepEqual(films.map(item=>item.id),['noctin-debut','rivet-debut'],'아이돌 데뷔 필름 두 편이 복도에 선다');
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
  assert.ok(home.includes("for(const [set,cls] of [[doorClip,'is-door'],[clips,'is-works'],[pair,'is-promise']]){if(cls===here)set.play();else set.pause();}"),'도는 장면은 그 쪽에 있는 동안만 돈다');
  assert.ok(home.includes("const doorClip=mountClips($$('.sx-door-play'),{lean:slowData})"),'1쪽 장면은 문서가 다 불러진 뒤에만 받고, 3G와 데이터 절약에서는 그림으로 둔다(pulse-first-load)');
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
