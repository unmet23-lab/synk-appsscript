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

// 두 겉이 함께 쓰는 1쪽 알맹이: 의뢰서를 여는 양식과 다시 여는 양식(앱이 찾는 속성 그대로). 새 광고 칸의 안은 겉마다 다르다(아래 두 시험).
function sharedDoor(html,door,look){
  assert.equal((html.match(/<h1\b/g)||[]).length,1,look);
  assert.ok(door.includes('<form class="sx-door-form" data-entry-start novalidate><p class="sx-door-ask" data-door-ask data-start-note>'),look);
  assert.ok(!door.includes('스마트스토어나 인스타그램 주소면 돼요'),look);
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

test('1쪽은 흰 종이다(12-15 흰 룩북) — 제목 하나, 주소 한 줄로 초안을 받는 새 광고 칸과 초안 예시, 내 광고 방 칸, 다시 여는 양식 한 벌',()=>{
  const html=entryView({}),door=doorOf(html);
  assert.match(html,/<section class="sx-p is-door" data-i="0" data-layer="paper">/);
  sharedDoor(html,door,'book');
  // 12-16 1쪽은 상세페이지 주소 한 줄로 15초 초안을 받는 칸이다. 적은 주소는 의뢰서가 묻는 화면을 건너 바로 읽고(request-draft.mjs), 주소가 없으면 캡처나 제품 이름으로 시작한다.
  assert.deepEqual(html.match(/<h1\b[\s\S]*?<\/h1>/g),['<h1 class="sx-door-title" data-door-title><span>상세페이지 주소만 넣으면</span> <b>15초 광고 초안이 나와요</b></h1>']);
  assert.ok(door.includes('<div class="sx-door-url" data-door-url><label class="sx-door-url-label" for="door-url">상세페이지 주소</label><input id="door-url" type="url" inputmode="url" autocomplete="url" placeholder="https://" maxlength="1000" aria-describedby="door-url-hint door-url-err"><p class="sx-door-url-hint" id="door-url-hint">스마트스토어와 쿠팡은 캡처 한 장이 더 필요해요</p><p class="sx-door-url-err" id="door-url-err" data-door-url-err role="alert" hidden></p></div>'));
  assert.match(door,/<button type="submit" class="sx-go is-solid sx-door-start" data-entry="start"><span data-door-start-label>초안 만들기<\/span>/);
  assert.ok(door.includes('<button type="button" class="sx-door-link sx-small sx-door-nourl" data-entry="start-nourl">주소가 없나요? 캡처나 제품 이름으로 시작하기</button></form>'));
  // 오른쪽 예시는 주소 하나로 차는 초안이다: 컷 그림 넷과 글 콘티 줄. 그림 위에 글을 얹지 않고 첫 그림만 바로 받는다. 1쪽에 돌던 영상 예시는 작품 쪽으로 옮겼다.
  assert.match(door,/<figure class="sx-door-draft" aria-labelledby="door-draft-cap">/);
  assert.equal((door.match(/<img src="\.\/assets\/request\/check-ondo-[a-z]+\.webp"/g)||[]).length,1);
  assert.equal((door.match(/<img data-src="\.\/assets\/request\/check-ondo-[a-z]+\.webp"/g)||[]).length,3);
  assert.doesNotMatch(door,/sx-door-play|sx-door-film/);
  // 칸 고르는 탭이 없다. 「새 광고 맡기기」 탭과 「광고 의뢰하기」 단추가 같은 말이었다. 「내 광고 방」은 머리 줄에서 열고 「새 광고 맡기기」로 돌아온다.
  assert.doesNotMatch(html,/data-door-tabs|data-door-tab=|role="tab/);
  assert.match(html,/^<div class="sx-home is-book" data-door-on="new">/);
  assert.match(html,/<nav class="sx-top-nav" aria-label="바로 가기"><button type="button" data-entry="open">내 광고 방<\/button>/);
  assert.ok(door.includes('<div class="sx-door-panel" id="door-new" data-door-panel="new">'));
  assert.ok(door.includes('<div class="sx-door-panel" id="door-room" role="group" aria-labelledby="door-room-head" data-door-panel="room" hidden><div class="sx-door-room-head"><h2 class="sx-door-room-title" id="door-room-head">내 광고 방</h2><button type="button" class="sx-small sx-door-back" data-door-back>새 광고 맡기기</button></div>'));
  assert.ok(existsSync(new URL('assets/request/film-opalin-seethrough-v.webp',appDir)),'세로 「시스루」는 작품 쪽에 선다');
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
  assert.deepEqual(html.match(/<h1\b[\s\S]*?<\/h1>/g),['<h1 class="sx-door-title" data-door-title><span>사진 한 장 보내면</span> <b>광고가 돼요</b></h1>']);
  // 하늘 겉의 새 광고 칸(12-05)은 주소 칸 없이 「광고 의뢰하기」 하나로 바로 의뢰서에 들어간다. 제품 주소는 의뢰서 자료 단계에서 받는다.
  assert.doesNotMatch(door.slice(door.indexOf('id="door-new"'),door.indexOf('id="door-room"')),/data-door-url|sx-door-url|data-entry="start-nourl"/);
  assert.match(door,/<button type="submit" class="sx-go is-solid sx-door-start" data-entry="start"><span data-start-label>광고 의뢰하기<\/span>/);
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
  assert.deepEqual(sections.map(([cls])=>cls),['is-door','is-services','is-works','is-check','is-promise','is-stages','is-maker','is-end']);
  const from=html.indexOf('<nav class="sx-nums is-names"'),nav=html.slice(from,html.indexOf('</nav>',from));
  const names=[...nav.matchAll(/<button type="button" data-go="(\d)" data-to="(\d)">([^<]+)<\/button>/g)].map(([,go,to,name])=>[sections[Number(go)][0],sections[Number(to)][0],name]);
  assert.deepEqual(names,[['is-services','is-services','맡길 수 있는 일'],['is-works','is-works','완성 작품'],['is-check','is-stages','제작 과정'],['is-maker','is-maker','만드는 사람']],'이름을 누르면 그 묶음의 첫 쪽으로 간다');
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

test('2쪽 맡길 수 있는 일: 광고 영상과 사진, 전속 제작, 판매 추적과 후속 마케팅, 60초 진단이 서고, 모델은 작은 얼굴 한 줄과 캐스팅북 링크뿐이다',()=>{
  const pageOf=(html,cls)=>{const at=html.indexOf(`<section class="sx-p ${cls}"`);return at<0?'':html.slice(at,html.indexOf('</section>',at));};
  // 12-16 유호님 「모델이나 마스코트는 지금처럼 어필 할 필요 없어」: 흰 룩북은 출연진 쪽과 큰 무대를 걷었다. 하늘 겉은 예전 출연진 쪽 그대로다.
  const html=entryView({custom:true}),svc=pageOf(html,'is-services');
  assert.equal(pageOf(html,'is-cast'),'');assert.doesNotMatch(html,/sx-cast-pick|data-cast=|sx-cast-now|sx-cast-hint/);
  const rows=[...svc.matchAll(/<li class="sx-svc-row"[^>]*><div class="sx-svc-text"><h3>([^<]+)<\/h3>/g)].map(match=>match[1]);
  assert.deepEqual(rows,['광고 영상과 제품 사진','전속 모델과 마스코트 제작','판매 추적과 후속 마케팅','내 가게 60초 광고 진단']);
  // 첫 줄의 단추는 1쪽과 같은 의뢰서를 연다. 값은 두지 않는다(11-05 결정, 값은 의뢰서에만).
  assert.match(svc,/<button type="button" class="sx-svc-go" data-entry="start-svc"><span data-door-start-label>초안 만들기<\/span>/);
  assert.doesNotMatch(svc,/만원|sx-svc-prices/);
  // 전속 제작 줄은 공개 스위치가 켜졌을 때만 서고, 접수를 쉬는 동안에는 단추만 숨는다.
  assert.match(svc,/<li class="sx-svc-row" data-in data-door-custom>/);
  assert.match(pageOf(entryView({custom:false}),'is-services'),/<li class="sx-svc-row" data-in data-door-custom hidden>/);
  assert.match(pageOf(entryView({custom:true,paused:{until:'2026-12-22'}}),'is-services'),/data-entry="start-custom" hidden>/);
  assert.match(pageOf(entryView({paused:{until:'2026-12-22'}}),'is-services'),/data-entry="start-svc" hidden>/);
  // 60초 진단은 로그인 없는 synk.im 진단을 새 탭으로 연다.
  assert.ok(svc.includes('<a class="sx-svc-go" href="https://synk.im/studio/fit/" target="_blank" rel="noopener noreferrer"><span>무료로 60초 진단하기</span>'));
  // 모델은 한 줄이다: 아이돌 여덟과 솔로 둘의 작은 얼굴(화면 읽기에서 빼고, 다가올 때 붙인다)과 캐스팅북 링크.
  const faces=[...svc.matchAll(/<li><img data-src="\.\/assets\/casting\/([a-z0-9]+)\.webp" alt="" width="540" height="720" loading="lazy" decoding="async"><\/li>/g)].map(match=>match[1].toUpperCase());
  assert.deepEqual(faces,[...ACTIVE_IDOL_MODELS,...ACTIVE_SOLO_MODELS].map(model=>model.id));
  assert.match(svc,/<ol class="sx-svc-faces" aria-hidden="true">/);
  assert.ok(svc.includes('<p class="sx-small">제품과 결이 맞는다면 준비된 AI 모델과 캐릭터로도 만들 수 있어요.</p>'));
  assert.ok(svc.includes('href="https://synk.im/pulse/casting/" target="_blank" rel="noopener noreferrer">캐스팅북 보기'));
  assert.doesNotMatch(svc,/\sstyle=/,'style 속성 글자 없음(CSP)');
  // 하늘 겉은 예전 출연진 쪽 그대로 얼굴과 이름만 둔다(무대와 고르는 단추는 없다).
  const sky=entryView({look:'sky'});
  assert.ok(pageOf(sky,'is-cast').includes('광고에 나올 출연진'));assert.equal(pageOf(sky,'is-services'),'');
  assert.doesNotMatch(sky,/sx-cast-pick|sx-cast-now|sx-cast-hint/);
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
  // 12-16 흰 룩북: 「초안 만들기」 자리의 말이 바뀌고, 주소 칸과 「주소가 없나요?」는 이어 쓰는 동안 숨는다(누르면 쓰던 의뢰서로 바로 돌아간다).
  assert.match(door,/<button type="submit" class="sx-go is-solid sx-door-start" data-entry="start"><span data-door-start-label>쓰던 의뢰서 이어 쓰기<\/span>/);
  // 카본 A2(12-16): 2쪽 첫 줄의 시작 단추도 같은 말로 바뀐다. 같은 data-door-start-label이라 이미 그려진 화면도 위의 update가 따라 바꾼다.
  const resumed=entryView({custom:true,resume:true}),at=resumed.indexOf('<section class="sx-p is-services"');
  assert.ok(at>=0,'2쪽이 있다');
  assert.match(resumed.slice(at,resumed.indexOf('</section>',at)),/data-entry="start-svc"><span data-door-start-label>쓰던 의뢰서 이어 쓰기<\/span>/);
  assert.ok(door.includes('<div class="sx-door-url" data-door-url hidden>'));
  assert.match(door,/data-entry="start-nourl" hidden>/);
  assert.match(doorOf(entryView({look:'sky',resume:true})),/<span data-start-label>쓰던 의뢰서 이어 쓰기<\/span>/);
  const home=read('film-home.mjs');
  assert.ok(home.includes("$$('[data-door-ask]').forEach(node=>{node.textContent=doorAsk(resume);});"),'이미 그려진 화면도 따라 바뀐다');
  assert.ok(home.includes("$$('[data-door-start-label]').forEach(node=>{node.textContent=doorStart(resume);});"));
});

test('제품 주소 다듬기는 http(s) 주소만 받고, 첫 화면 주소 칸은 다듬어지는 주소만 의뢰서로 넘긴다',async()=>{
  assert.equal(startUrlOf('smartstore.naver.com/abc'),'https://smartstore.naver.com/abc');
  assert.equal(startUrlOf('  https://www.instagram.com/synk  '),'https://www.instagram.com/synk');
  for(const bad of ['','   ','javascript:alert(1)','ftp://a.com/x','a b.com','localhost','http://localhost:3000','x'.repeat(1001)+'.com','https://user:pw@a.com/x'])assert.equal(startUrlOf(bad),'',bad);
  // 적은 글자 그대로 넘긴다 — 한글을 %로 바꾸면 몇 배로 길어져 서버의 1000자 한도(pulse-requests.mjs)를 넘는다. https://를 붙여 1000자를 넘으면 넘기지 않는다.
  const korean='https://smartstore.naver.com/가게/'+'가'.repeat(400);assert.equal(startUrlOf(korean),korean);
  assert.equal(startUrlOf('a.com/'+'가'.repeat(994)),'');
  // 12-16 흰 룩북 1쪽 주소 칸: 다듬어지지 않는 주소는 넘기지 않고 칸 아래에 까닭을 적는다. 빈 칸이면 주소 없이 의뢰서를 연다.
  // 넘긴 주소는 의뢰서가 같은 다듬기로 다시 보고 1000자에서 자른다. 예전처럼 저장소에 주소를 남겨 두는 길은 쓰지 않는다.
  const home=read('film-home.mjs'),draft=read('request-draft.mjs'),backend=read('request-backend.mjs');
  assert.ok(home.includes("event.preventDefault();cancelTrustWait();if($('.sx-door-start')?.hidden)return;"),'쉬는 동안은 열지 않는다');
  assert.ok(home.includes("if(!raw){urlSay('');onStart?.();return;}"));
  assert.ok(home.includes("if(!reqData.startUrlOf?.(raw)){urlSay(t('주소를 확인해 주세요. 예) https://example.com/products/12'));urlField.focus();return;}"));
  // 12-17(197판 최종 검수 F3): 오류 예시는 주소만으로 읽히는 쇼핑몰 주소다. 예전 예시(스마트스토어)는 늘 캡처로 가는 주소라 예시대로 넣은 손님도 캡처 화면을 만났다.
  // 주소 칸 아래 한 줄이 캡처가 더 드는 쇼핑몰을 넣기 전에 알린다. 의뢰서의 두 오류 자리(주소 칸, 다시 읽기)도 같은 예시를 쓴다.
  const {captureFirst}=await import('./public/pulse-app/request-draft.mjs'),en=(await import('./public/pulse-app/i18n/en.mjs')).default;
  const KO_ERR='주소를 확인해 주세요. 예) https://example.com/products/12',example=text=>text.match(/https:\/\/\S+/)?.[0]||'';
  // 예시 도메인은 누구의 가게도 될 수 없게 예약된 example.com이다(RFC 2606). 처음 고른 mybrand.co.kr은 실제로 등록된 도메인이었다(12-17 Fable 1차).
  assert.equal(new URL(example(KO_ERR)).hostname,'example.com');
  for(const text of [KO_ERR,en[KO_ERR]]){const url=example(text);assert.equal(startUrlOf(url),url,text);assert.equal(captureFirst(url),false,text);}
  assert.equal(example(en[KO_ERR]),example(KO_ERR),'영어 예시도 같은 주소');
  assert.equal((draft.match(new RegExp(`t\\('${KO_ERR.replace(/[.?*+^$()|[\]\\/]/g,'\\$&')}'\\)`,'g'))||[]).length,2,'의뢰서 두 자리도 같은 예시');
  for(const url of ['https://smartstore.naver.com/ondo/products/1','https://www.coupang.com/vp/products/1'])assert.equal(captureFirst(url),true,url);
  assert.ok(home.includes("const DOOR_URL_HINT=k('스마트스토어와 쿠팡은 캡처 한 장이 더 필요해요');"));assert.ok(en['스마트스토어와 쿠팡은 캡처 한 장이 더 필요해요'].includes('Smart Store')&&en['스마트스토어와 쿠팡은 캡처 한 장이 더 필요해요'].includes('Coupang'));
  assert.ok(home.includes("urlSay('');onStart?.({startUrl:raw});"));
  assert.ok(backend.includes("startUrl:typeof startUrl==='string'?startUrl.slice(0,1000):'',startNoUrl:startNoUrl===true,"));
  assert.ok(draft.includes("const first=startUrlOf(backend.startUrl||'');"),'의뢰서도 같은 다듬기로 다시 본다');
  for(const [name,body] of [['film-home.mjs',home],['request-draft.mjs',draft],['request-backend.mjs',backend],['request-data.mjs',read('request-data.mjs')]])
    assert.doesNotMatch(body,/START_URL_KEY|pulse-start-url|handUrl|data-entry-url/,name);
  assert.ok(read('request-flow.mjs').includes("field({bind:'pageUrl',"),'의뢰서 자료 단계의 주소 칸은 그대로');
});

// 12-17(197판 최종 검수 F1 · F3): 2쪽이 창보다 길면(영어 1024~1180 폭, 거의 정사각형 창) 얼굴 줄과 캐스팅북 링크가 쪽 바닥을 따라 첫 창 밖으로 밀렸다.
// 넓은 창에서만 창 아래 끝에 붙고(좁은 창과 휴대폰은 글 아래에 그대로 쌓인다), 1쪽은 주소 칸 아래 한 줄이 든 만큼 840px 아래 창에서 칸 사이를 줄인다.
// 실제 자리(1024~1920 폭 열여섯 크기, 한국어와 영어)는 실제 서버 브라우저 재기가 본다. 여기서는 규칙이 제 묶음에 있는지 본다.
test('2쪽 캐스팅북 링크는 넓은 창에서 창 아래에 붙어 첫 창에 보이고, 1쪽 주소 칸 아래 한 줄은 낮은 노트북 창에서 칸 사이를 줄여 받는다',()=>{
  const css=read('film.css').replace(/\r\n/g,'\n');
  const blockOf=marker=>{const at=css.indexOf(marker);assert.ok(at>0,marker);const open=css.lastIndexOf('@media',at);return {head:css.slice(open,css.indexOf('{',open)).trim(),body:css.slice(open,css.indexOf('\n}',at))};};
  const wide=blockOf('.sx-home.is-book .sx-p.is-services{grid-template-columns:minmax(0,4fr) minmax(0,8fr)}');
  assert.equal(wide.head,'@media (min-width:821px) and (min-aspect-ratio:1001/1000)');
  assert.ok(wide.body.includes('.sx-home.is-book .sx-svc-cast{position:sticky;bottom:var(--bk-foot)}'),'쪽 아래 여백만큼 위에서 붙는다');
  assert.equal(css.split('position:sticky;bottom:var(--bk-foot)').length-1,1,'좁은 창과 휴대폰에서는 붙지 않는다');
  assert.match(css,/\.sx-home\.is-book \.sx-svc-cast\{grid-column:1;grid-row:2;align-self:end;/,'붙는 범위는 제 칸(왼쪽 아래)이라 위의 제목과 글을 덮지 않는다');
  // 800px가 아니라 840px까지다: 폭 1680~1920, 높이 801~822 창에서 예시 이름과 권리 안내 줄이 한 줄만큼 새로 잘렸다(12-17 Fable 1차 뒤에 잼).
  const low=blockOf('.sx-home.is-book .sx-door{margin-top:26px}');
  assert.equal(low.head,'@media (min-width:821px) and (min-aspect-ratio:1001/1000) and (max-height:840px)');
  assert.ok(low.body.includes('.sx-home.is-book .sx-door-checks li{padding:9px 0}'));
  const lower=blockOf('.sx-home.is-book{--bk-top:28px;--bk-foot:32px}');
  assert.ok(css.indexOf(lower.body)>css.indexOf(low.body),'760px 아래 묶음이 뒤에 있어 더 줄인 값이 이긴다');
  assert.ok(lower.body.includes('.sx-home.is-book .sx-door{gap:14px;margin-top:22px}')&&lower.body.includes('.sx-home.is-book .sx-door-checks li{padding:8px 0}'));
  assert.match(css,/\.sx-home\.is-book \.sx-door-url-hint\{margin:2px 0 0;font-size:13px;font-weight:500;line-height:1\.5;color:var\(--bk-soft\)\}/,'칸 이름과 같은 13px 옅은 글');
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
  // 12-16: 두 데뷔 필름 대신 RIVET EP.01이, 12-17부터 NOCTIN EP.01이 함께 복도 모델 사이에 선다.
  assert.deepEqual(films.map(item=>item.id),['rivet-ep01','noctin-ep01'],'RIVET EP.01과 NOCTIN EP.01이 복도에 선다');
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
    dispatchEvent(){return true;},querySelector(){return null;},querySelectorAll(){return [];},closest(){return null;},matches(){return false;},contains(){return false;},focus(){},scrollIntoView(){},remove(){},after(){},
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
