import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {emptyAnswers} from './public/pulse-app/request-data.mjs';
import {roomState,roomStage,roomModel,directionModel,payModel,deskModel,CONFIRM_OF} from './public/pulse-app/room-view.mjs';
import {directionView,roomView} from './public/pulse-app/film-views.mjs';
import {deskView} from './public/pulse-app/desk-view.mjs';

// 영상 전 확인 1/3 「방향과 모델」의 화면 약속(2026-11-07, docs/마케팅/PULSE_의뢰흐름_20261104/판1_설계.md 1b).
globalThis.location??=new URL('http://localhost/pulse-app/');
const appDir=new URL('./public/pulse-app/',import.meta.url);
const read=name=>readFileSync(new URL(name,appDir),'utf8');
const option=(id,name,extra={})=>({id,name,sentence:`${name} 한 문장`,flow:[{at:'0:00',text:'처음'},{at:'0:05',text:'끝'}],why:'왜',assetId:'img-'+id,recommended:false,...extra});
function project({direction,rounds=[],answers={},status='confirmed'}={}){
  return {id:'p1',title:'오미톡',ownerName:'김하늘',stage:'received',versions:[],messages:[],requestFlow:true,studio:{assets:[{id:'img-a',mimeType:'image/jpeg',fileName:'a.jpg',url:'/pulse/api/studio/media/img-a'},{id:'img-b',mimeType:'image/jpeg',fileName:'b.jpg',url:'/pulse/api/studio/media/img-b'},{id:'film-a',mimeType:'video/mp4',fileName:'a.mp4',url:'/pulse/api/studio/media/film-a'}],scenes:[],strategy:{revision:1,data:{}},request:{status,number:'P-2026-ABCD',submittedAt:'2026-11-07T03:00:00.000Z',confirmedAt:status==='confirmed'?'2026-11-07T04:00:00.000Z':'',answers:{...emptyAnswers(),name:'오미톡',kind:'food',channels:['shorts'],package:'s15',modelChoice:'ask',...answers},files:[],asks:[],notes:[],rounds,...(direction?{directionProposal:direction}:{})}}};
}
const open=(extra={})=>({round:1,status:'open',lead:'두 방향으로 나눴어요.',options:[option('a','아니, 잠깐',{recommended:true,filmAssetId:'film-a',filmNote:'12초',workId:'jamkkan'}),option('b','톡')],modelId:'M07',price:390000,dueDate:'2026-11-17',revisions:2,...extra});

test('an open proposal is the first of three checks; a declined one waits on us; a chosen one goes back to preparing the script',()=>{
  assert.equal(roomState(project({direction:open()})),'direction');
  assert.equal(CONFIRM_OF.direction,'1/3');assert.equal(roomStage('direction'),'draft');assert.equal(roomStage('redirect'),'draft');
  assert.equal(roomState(project({direction:open({status:'declined',answer:'더 고급스럽게'})})),'redirect');
  assert.equal(roomState(project({direction:open({status:'chosen',chosenId:'a'})})),'prepare');
  assert.equal(roomState(project({direction:open({status:'settled',chosenId:'b'})})),'prepare');
  assert.equal(roomState(project({direction:open(),rounds:[{round:1,kind:'script',scenes:[],sentAt:'x'}]})),'script','once a script is out, the direction screen stays shut');
});
test('the direction model carries the real price, the one agreed day and the pictures the customer may see',()=>{
  const d=directionModel(project({direction:open()}));
  assert.equal(d.price,'39만원');assert.equal(d.due,'11월 17일');assert.equal(d.revisions,2);
  assert.equal(d.options[0].src,'/pulse/api/studio/media/img-a');assert.equal(d.options[0].film,'/pulse/api/studio/media/film-a');
  assert.equal(d.model.id,'M07');assert.equal(d.canPick,true);assert.equal(d.last,false);
  assert.equal(directionModel(project({direction:open({price:290000})})).price,'29만원','a launch price shows as it is paid');
  assert.equal(directionModel(project({direction:open({price:395500})})).price,'395,500원');
  assert.equal(directionModel(project({direction:open({price:395000})})).price,'395,000원','over 100,000 and not whole 만 원: the won amount, not rounded to 40만원');
  assert.equal(directionModel(project({direction:open({modelId:undefined}),answers:{modelChoice:'none'}})).noModel,true);
  assert.equal(directionModel(project()),null);
  const brief=roomModel(project({direction:open()})).brief;
  assert.deepEqual(brief.find(([key])=>key==='받으실 날'),['받으실 날','11월 17일 · 방향 제안에 적힌 날'],'one date on the page once a proposal is in');
});
test('2판 ②: the direction screen is the room — the turn line, 「leave it to our pick」 as the one button, the icons, the terms, the stage strip of four, and the sheets',()=>{
  const p=roomModel(project({direction:open()})),html=directionView(p);
  assert.match(html,/^<div class="sx-room is-direction" data-state="direction" data-room-a data-dp data-ratio="[\d:]+" data-sheet="">|^<div class="sx-room is-direction" data-state="direction" data-room-a data-dp data-ratio="[\d:]+">/);
  assert.match(html,/<p class="sx-kicker sx-turn"><i class="is-you" aria-hidden="true"><\/i>내 차례<span>방향과 모델 확인 <b class="sx-no">1\/3<\/b><\/span><\/p>/);
  assert.match(html,/<h1 class="sx-display" data-room-title data-dp-title>추천대로 맡기시겠어요\?<\/h1>/);
  assert.match(html,/data-dp-lede>노아가 나오는 <span class="sx-nw">「아니,<\/span> <span class="sx-nw">잠깐」으로<\/span> 추천드려요\. 바꾸고 싶은 것만 눌러 고르세요\.<\/p>/,'the model and the direction are named, with the right particles');
  assert.match(html,/<button type="button" class="sx-dp-opt is-on" aria-pressed="true" data-dp-pick="a"><img src="\/pulse\/api\/studio\/media\/img-a" alt="" decoding="async"><span class="sx-dp-opt-t"><b>아니, 잠깐<\/b><em>추천<\/em><span>아니, 잠깐 한 문장<\/span><\/span><\/button>/,'a customer who leaves it to us still reads what the direction is — each direction is a card with its line');
  assert.match(html,/<figure class="sx-room-say" data-room-in><blockquote class="sx-body">두 방향으로 나눴어요\.<\/blockquote><figcaption class="sx-small"><b>김하늘<\/b><\/figcaption><span class="sx-who" aria-hidden="true">김<\/span><\/figure>/,'the manager line sits on the pale card');
  // 방향은 카드 줄이고 「흐름 자세히 보기」가 방향 판을 연다. 아이콘 줄은 모델 · 옷 · 머리 · 한마디(옷 · 머리는 그 줄을 그리는 의뢰만 — 이 의뢰는 옷 · 머리 표식이 없다).
  assert.deepEqual([...html.matchAll(/data-dp-fold="(\w+)"/g)].map(m=>m[1]),['dir','model','note','more']);
  assert.match(html,/<button type="button" class="sx-link sx-dp-opts-more" data-dp-fold="dir" aria-controls="dp-sheet-dir" aria-expanded="false">흐름 자세히 보기<\/button><\/div>/);
  assert.match(html,/<form class="sx-room-go sx-dp-answer" id="dp-pick" data-form="direction-pick" data-room-in><input type="hidden" name="optionId" value="a"><input type="hidden" name="modelId" value=""><button type="submit" class="sx-go is-solid sx-dp-go" data-mutate><span data-dp-go>추천대로 맡기기<\/span><span class="sx-dp-go-name" data-dp-go-name hidden><\/span>/);
  assert.match(html,/<textarea name="note" form="dp-pick" rows="3" maxlength="200" placeholder="예\) 「쌉쌀」은 빼 주세요" data-dp-note><\/textarea>/,'the note lives in its sheet but belongs to the form');
  assert.match(html,/<dd class="sx-serif">39만원<\/dd>[\s\S]*<dd class="sx-serif">11월 17일<\/dd>[\s\S]*<dd class="sx-serif">2회<\/dd>/);
  assert.match(html,/결제는 글 콘티를 보신 뒤에 해요\. <button type="button" class="sx-link" data-dp-fold="more" aria-controls="dp-sheet-more" aria-expanded="false">자세히<\/button>/);
  assert.match(html,/담당자가 정해 드린 값과 기간, 수정 횟수 그대로 결제 안내를 이 방에 적어 드려요/);assert.match(html,/<dt>취소 · 환불<\/dt>/);assert.match(html,/<dt>작품 소개<\/dt>/);
  assert.doesNotMatch(html,/메일/,'no mail promise before mail is on');
  // 무대: 서버 고름 → 제안 모델 → 같은 결의 모델, 넷까지 — 1판 복도의 띠, 저절로 넘기지 않는다.
  const strips=[...html.matchAll(/data-hall-i="(\d+)" data-hall-id="(\w+)" tabindex="-1"(?! aria-hidden)/g)].map(m=>m[2]);
  assert.equal(strips.length,4,'four hand-picked models, not the whole cast');assert.equal(strips[0],'M07','the proposed model comes first');
  assert.match(html,/<div class="sx-dp-hall" id="dp-hall"><div class="sx-hall" data-hall data-first="4" data-hall-key="dp:M07,[^"]+" role="group" aria-label="모델 고르기">/);assert.doesNotMatch(html,/data-hall-hold/,'nothing turns by itself, so nothing to pause');
  assert.match(html,/data-dp-hint>띠를 누르면 그 사람으로 바뀌어요<\/p>/);
  // 판 넷(옷 · 머리 판은 그 줄을 그리는 의뢰만): 방향 · 한마디 · 자세히. 모두 닫힌 채.
  assert.deepEqual([...html.matchAll(/data-dp-sheet="(\w+)" aria-labelledby="dp-sheet-\w+-title"( hidden)?>/g)].map(m=>[m[1],!!m[2]]),[['dir',true],['note',true],['more',true]]);
  const dir=html.slice(html.indexOf('data-dp-sheet="dir"'),html.indexOf('</section>',html.indexOf('data-dp-sheet="dir"')));
  assert.match(dir,/<h2 class="sx-serif" id="dp-sheet-dir-title" tabindex="-1">방향 두 안<\/h2>/);
  assert.match(dir,/<article class="sx-dp-card is-on" data-dp-card="a"><div class="sx-dp-card-pic" data-dp-frame="a"><img src="\/pulse\/api\/studio\/media\/img-a"[^>]*><button [^>]*data-dp-zoom="a"[^>]*><span aria-hidden="true"><svg viewBox="0 0 20 20"[^>]*><path [^>]*\/><\/svg><\/span><\/button><\/div><div class="sx-dp-card-body"><p class="sx-small sx-dp-card-tag"><span class="sx-no">01<\/span> 추천<\/p><h3 class="sx-serif">아니, 잠깐<\/h3>/);
  assert.match(dir,/data-dp-card="b"[\s\S]*<span class="sx-no">02<\/span> 다른 안<\/p>/);
  assert.match(dir,/data-dp-film="taste" data-dp-for="a"/);assert.match(dir,/data-dp-film="work" data-dp-for="a"/);
  assert.match(dir,/<button type="button" class="sx-go is-solid sx-dp-card-go" data-dp-pick="a" aria-pressed="true"><span>이 안을 보고 있어요<\/span><\/button>/);
  assert.match(dir,/data-dp-do="neither">둘 다 아니에요<\/button>/);assert.match(dir,/data-form="direction-neither" hidden>/);
  assert.doesNotMatch(html,/data-room-brief|sx-room-paper/,'the brief and files live in the brief drawer now');
  assert.doesNotMatch(html,/class="sx-steps|sx-dp-rail/,'the steps live in the one head, not in the screen');
});
test('the four main-button cases, what the customer sees is what is sent, and what they were looking at survives a redraw',()=>{
  const p=roomModel(project({direction:open()}));
  // ① 처음 고름 · 추천 있음 · 바꾼 것 없음: 「추천대로 맡기기」(위 시험). ② 한 칸이라도 바꿈: 「이대로 정하기」 + 방향 이름, 제목도 바뀐다.
  const changed=directionView(p,{ui:{focus:'b'}});
  assert.match(changed,/data-dp-title>고르신 대로 정할까요\?<\/h1>/);assert.match(changed,/<span data-dp-go>이대로 정하기<\/span><span class="sx-dp-go-name" data-dp-go-name>「톡」<\/span>/);
  assert.match(changed,/data-dp-lede>노아가 나오는 <span class="sx-nw">「톡」으로<\/span> 정해요\. 다른 것도 눌러서 바꿀 수 있어요\.<\/p>/);
  assert.match(changed,/<button type="button" class="sx-dp-opt is-on" aria-pressed="true" data-dp-pick="b">/,'the changed direction is the pressed card');
  assert.match(directionView(p,{ui:{modelId:'F13'}}),/class="sx-fold is-set" data-dp-fold="model"/,'a changed chip lights its border');
  for(const ui of [{modelId:'F13'},{note:'쌉쌀은 빼 주세요'}])assert.match(directionView(p,{ui}),/<span data-dp-go>이대로 정하기<\/span>/,JSON.stringify(ui));
  // ③ 추천 표시가 없는 제안(2회차에 흔함): 처음부터 「이대로 정하기」, 방향 판이 먼저 열려 있다. 첫 안을 추천처럼 내세우지 않는다.
  const plain=directionView(roomModel(project({direction:open({round:2,options:[option('a','아니, 잠깐'),option('b','톡')]})})),{ui:{}});
  assert.match(plain,/data-dp-title>두 안 가운데 골라 주세요<\/h1>/);assert.match(plain,/<span data-dp-go>이대로 정하기<\/span><span class="sx-dp-go-name" data-dp-go-name>「아니, 잠깐」<\/span>/);
  assert.match(plain,/data-dp-sheet="dir" aria-labelledby="dp-sheet-dir-title">/,'the direction sheet starts open');assert.doesNotMatch(plain,/ 추천<\/p>| 다른 안<\/p>/,'no recommended tag on any card');
  assert.match(plain,/<span>다시 보내 드린 안<\/span>/);
  // ④ 앞서 고른 적이 있음(고른 방향 · 덧붙인 말): 지난 고름을 처음 값으로, 「이대로 정하기」.
  const again=directionView(roomModel(project({direction:open({status:'chosen',chosenId:'b',answer:'쌉쌀은 빼 주세요'})})));
  assert.match(again,/name="optionId" value="b"/);assert.match(again,/data-dp-note>쌉쌀은 빼 주세요<\/textarea>/);assert.match(again,/<span data-dp-go>이대로 정하기<\/span>/);assert.match(again,/<span title="쌉쌀은 빼 주세요">쌉쌀은 빼 주세요<\/span>/);
  // 보내는 값은 늘 화면에 보이는 값: 보는 안 · 모델 · 덧붙인 말.
  const ui={focus:'b',modelId:'F13',note:'조금 더 차분하게',sheet:'note',view:'choose'},kept=directionView(p,{ui});
  assert.match(kept,/name="optionId" value="b"><input type="hidden" name="modelId" value="F13">/);assert.match(kept,/data-dp-note>조금 더 차분하게<\/textarea>/);
  assert.match(kept,/data-dp-fold="model"[^>]*><span class="sx-fold-ico"><img src="\.\/assets\/casting\/[^"]+"[^>]*><\/span><span class="sx-fold-t"><small>모델<\/small><span title="레아">레아<\/span>/);
  assert.match(kept,/data-hall-key="dp:[^"]+"/);assert.match(kept,/data-dp-hint>이 모델로 바꿔 장면 이미지에서 보여 드려요\.<\/p>/);
  assert.match(kept,/data-dp-sheet="note" aria-labelledby="dp-sheet-note-title">/,'the open sheet and the note survive a redraw');
  const neither=directionView(p,{ui:{view:'neither',sheet:'dir'}});assert.match(neither,/data-dp-cards hidden>/);assert.match(neither,/data-form="direction-neither">/);
  const last=directionView(roomModel(project({direction:open({round:2})})),{ui:{view:'neither',sheet:'dir'}});
  assert.match(last,/담당자가 직접 연락드려 함께 정해요/);assert.match(last,/담당자와 이야기하기/);assert.match(last,/다시 보내 드린 안/);
  // 서버에 남은 모델(손님이 앞서 고른 모델)은 후보 넷 밖이어도 띠 맨 앞에 서고 처음 값이 된다.
  const server=roomModel(project({direction:open(),answers:{models:['M03']}})),html=directionView(server);
  assert.equal(server.direction.startModel,'M03');
  assert.equal([...html.matchAll(/data-hall-id="(\w+)" tabindex="-1"(?! aria-hidden)/g)].map(m=>m[1])[0],'M03');assert.match(html,/name="modelId" value="M03"/);assert.match(html,/<span data-dp-go>이대로 정하기<\/span>/);
  assert.match(html,/<p class="sx-hall-note sx-small" data-hall-note>실제 인물을 바탕으로 만든 AI 모델이에요<\/p>/,'M03 is a real person, not a made-up one (11-26)');
});
test('after picking, the room shows the chosen direction with terms and a way back until the script arrives',()=>{
  const p=roomModel(project({direction:open({status:'chosen',chosenId:'b',answer:'도망 좋아요'})})),html=roomView(p);
  assert.match(html,/<h1 class="sx-display" data-room-title>이 방향으로 정했어요<\/h1>/);
  assert.match(html,/<section class="sx-dp-chosen" data-room-in><p class="sx-small">고르신 방향<\/p><h2 class="sx-serif">톡<\/h2>/);
  assert.match(html,/덧붙이신 말: 도망 좋아요/);assert.match(html,/data-room-go="pick">다시 고르기/);
  const chosenSrc=html.match(/<img class="sx-q-fill" src="([^"]+)"/)?.[1];
  assert.ok(chosenSrc,'the chosen direction keeps its actual image');
  const chosenUrl=new URL(chosenSrc,globalThis.location);
  assert.equal(chosenUrl.origin,globalThis.location.origin,'URL normalization keeps the image on the same service');
  assert.equal(chosenUrl.pathname,'/pulse/api/studio/media/img-b');
  assert.equal(chosenUrl.search,'');assert.equal(chosenUrl.hash,'');
  const settled=roomView(roomModel(project({direction:open({status:'settled',chosenId:'a'})})));
  assert.match(settled,/고르신 방향 · 담당자와 정함/);
  const waiting=roomView(roomModel(project({direction:open({round:2,status:'declined',answer:'아직'})})));
  assert.match(waiting,/담당자가 직접 연락드려요/);
});
test('the staff studio draft button follows the desk: hidden before a direction is decided (Astra GA5)',async()=>{
  const {projectView}=await import('./public/pulse-app/views.mjs');
  const studio=extra=>projectView({mode:'staff',tab:'storyboard',canEdit:true,project:project(extra)});
  assert.doesNotMatch(studio(),/data-action="desk-send"/,'no direction yet');
  assert.doesNotMatch(studio({direction:open()}),/data-action="desk-send"/,'direction still open');
  assert.doesNotMatch(studio({status:'submitted'}),/data-action="desk-send"/,'not confirmed');
  assert.match(studio({direction:open({status:'chosen',chosenId:'b'})}),/data-action="desk-send"/);
  assert.match(studio({answers:{package:'photo'}}),/data-action="desk-send"/,'photo orders keep the old path');
});
test('the desk leads with the direction, settles after a second no, and opens the first draft only once a direction is decided',()=>{
  const desk=extra=>deskView({...deskModel(project(extra)),queue:[]});
  assert.match(desk(),/data-action="desk-direction"><span>방향 제안 보내기<\/span>/);
  assert.doesNotMatch(desk(),/desk-send|desk-propose/,'no draft and no separate model proposal before a direction');
  assert.match(desk({direction:open()}),/data-action="desk-direction" >방향 고쳐 보내기/);
  assert.match(desk({direction:open({status:'declined',answer:'x'})}),/두 번째 방향 보내기/);
  const settle=desk({direction:open({round:2,status:'declined',answer:'x'})});
  assert.match(settle,/data-action="desk-settle"><span>손님과 정한 안으로 정리<\/span>/);assert.doesNotMatch(settle,/desk-direction|desk-send/);
  const chosen=desk({direction:open({status:'chosen',chosenId:'b',answer:'도망 좋아요'})});
  assert.match(chosen,/data-action="desk-send"><span>1차안 보내기<\/span>/);assert.match(chosen,/고객이 「톡」 골랐어요/);
  assert.match(desk({answers:{package:'photo'}}),/data-action="desk-send"><span>1차안 보내기<\/span>/,'photo orders keep the old path');
  const views=read('views.mjs');assert.match(views,/if\(type==='desk-direction'\)return deskDirectionDialog\(item\);/);assert.match(views,/data-form="desk-settle"/);
});
test('the home page and the request words name the first check as direction and model',()=>{
  assert.match(read('film-home.mjs'),/const CHECK_THREE=\['방향과 모델 고르기','광고가 남길 한 문장과 글 콘티','컷마다 장면 이미지'\];/);
  const flow=read('request-flow.mjs');assert.match(flow,/방향 두 안과 값 · 받으실 날을 보내 드려요/);assert.ok(flow.includes("[k('방향 두 안을 보내 드려요'),"));assert.ok(flow.includes('<li><b>${esc(t(title))}</b>'),'다국어 판 2: 접수증의 다음 일은 번역 틀을 지난 한 줄씩');
  const css=read('film.css');assert.match(css,/\.sx-dp\{--frame:min\(37vw,calc\(100dvh\*9\/16\),calc\(\(100vw - 400px\)\/2\)\)/);assert.match(css,/\.sx-dp-kv dd\{[^}]*white-space:nowrap/);
});
test('A2 제안 모델이 사라지고 업종별 후보도 없으면 방향 그림을 무대에만 띄운다',()=>{
  const p=roomModel(project({direction:open({modelId:'Z99'}),answers:{kind:''}}));
  assert.equal(p.direction.noModel,false);
  const html=directionView(p);
  assert.match(html,/class="sx-dp-still" data-dp-frame="a"/);
  assert.doesNotMatch(html,/class="sx-dp-hero"|class="sx-dp-hall"/);
  assert.match(html,/data-stage="still"/);
  const fallback=directionView(roomModel(project({direction:open({modelId:'Z99'})})));
  assert.match(fallback,/data-stage="models"/);
  assert.match(fallback,/class="sx-dp-hero"/);
  assert.match(fallback,/class="sx-dp-hall"/);
});
test('a product-only proposal shows the direction picture on the stage with its sample buttons; a persona shows its face; a changed proposal drops the old screen state',()=>{
  const p=roomModel(project({direction:open({modelId:undefined}),answers:{modelChoice:'none'}})),html=directionView(p);
  assert.equal(p.direction.noModel,true);
  assert.match(html,/<section class="sx-room-a" data-stage="still">/);
  assert.match(html,/<div class="sx-dp-still" data-dp-frame="a" data-dp-stage-frame><img class="sx-q-fill" src="\/pulse\/api\/studio\/media\/img-a" data-cap alt="" decoding="async" data-dp-still><button [^>]*data-dp-zoom="a"[^>]*><span aria-hidden="true"><svg viewBox="0 0 20 20"[^>]*><path [^>]*\/><\/svg><\/span><\/button><p class="sx-small sx-room-cap" data-dp-still-name><span class="sx-no">01<\/span> 아니, 잠깐<\/p><\/div><div class="sx-dp-stage-acts" data-dp-stage-acts><button type="button" class="sx-dp-taste" data-dp-film="taste" data-dp-for="a"/);
  assert.match(html,/data-dp-film="work" data-dp-for="a"/,'no model, and the similar-work button stays');
  assert.doesNotMatch(html,/data-dp-fold="model"|data-hall/);assert.match(html,/data-dp-lede><span class="sx-nw">「아니,<\/span> <span class="sx-nw">잠깐」으로<\/span> 추천드려요\./);
  // 전용 인물로 가는 의뢰(판 3): 무대와 아이콘 줄에 그 인물의 기준 얼굴, 옷 · 머리 칩은 없다.
  const ids={personaId:'11111111-1111-4111-8111-111111111111',revisionId:'22222222-2222-4222-8222-222222222222'},withPersona=project({direction:open({modelId:undefined})});
  withPersona.studio.strategy.data={castingSelection:{personaRef:ids}};withPersona.persona={id:ids.personaId,name:'맞춤 인물 미나',revision:{id:ids.revisionId,reference:{assets:[{url:'/pulse/api/persona/face.jpg',mimeType:'image/jpeg'}]}}};
  const persona=roomModel(withPersona);assert.deepEqual(persona.direction.persona,{name:'맞춤 인물 미나',image:'/pulse/api/persona/face.jpg'});
  const face=directionView(persona);assert.match(face,/data-stage="persona"/);assert.match(face,/<img class="sx-q-fill" src="\/pulse\/api\/persona\/face\.jpg" data-cap alt="" decoding="async"><p class="sx-small sx-room-cap">맞춤 인물 미나<\/p>/);
  assert.match(face,/class="sx-dp-hero"/);
  assert.match(face,/<span class="sx-fold is-status is-done"><span class="sx-fold-ico"><img src="\/pulse\/api\/persona\/face\.jpg"[^>]*><\/span><span class="sx-fold-t"><small>인물<\/small><span>맞춤 인물 미나<\/span>/);assert.doesNotMatch(face,/data-dp-fold="(outfit|hair|model)"/);
  assert.match(read('views.mjs'),/ui:s\.directionUi\?\.key===key\?s\.directionUi:\{\}/,'old model, open sheets and the neither view are dropped before a new proposal is drawn');
  assert.match(read('app.mjs'),/if\(s\.directionUi\?\.key!==key\)s\.directionUi=\{key\};directionHandle=mountDirection\(main,info,\{ui:s\.directionUi,animate\}\);/);
});
test('Fable final 1b: a photo order is not promised directions; three options say three; a repick starts on the chosen option with its note; a settled note reads as the manager note; a similar film keeps its real origin',()=>{
  const photo=roomModel(project({status:'submitted',answers:{package:'photo'}}));
  assert.equal(photo.state,'check');assert.equal(photo.photo,true);
  const photoHtml=roomView(photo);assert.match(photoHtml,/확인이 끝나면 첫 장을 먼저 보내 드려요/);assert.doesNotMatch(photoHtml,/방향 두 안|날짜는 방향을 보내 드릴 때/);
  assert.match(roomView(roomModel(project({status:'submitted'}))),/확인이 끝나면 방향 두 안을 보내 드려요/);
  const flow=read('request-flow.mjs');assert.ok(flow.includes("pkgOf(a)?.photo?t('보내 주시면 저희가 내용을 확인하고 첫 장을 먼저 보내 드려요"));assert.ok(flow.includes("...(pkg?.photo?[[k('첫 장을 먼저 보내 드려요'),"));
  const three=roomModel(project({status:'submitted',direction:open({options:[option('a','가',{recommended:true}),option('b','나'),option('c','다')]})}));
  assert.equal(three.options,3);
  const threeHtml=directionView(roomModel(project({direction:open({options:[option('a','가',{recommended:true}),option('b','나'),option('c','다')]})})));
  assert.match(threeHtml,/>방향 3안<\/h2>/);assert.match(threeHtml,/data-dp-do="neither">모두 아니에요<\/button>/);
  const chosen=roomModel(project({direction:open({status:'chosen',chosenId:'b',answer:'쌉쌀은 빼 주세요'})}));
  const repick=directionView(chosen);assert.match(repick,/<article class="sx-dp-card is-on" data-dp-card="b">/,'the chosen option is in focus');assert.match(repick,/data-dp-note>쌉쌀은 빼 주세요<\/textarea>/);assert.match(repick,/data-dp-fold="note" aria-controls="dp-sheet-note" aria-expanded="false"/,'the kept note rides along in its closed sheet, shown on its chip');
  const settled=roomView(roomModel(project({direction:open({status:'settled',chosenId:'b',answer:'통화로 정했어요'})})));
  assert.match(settled,/담당자와 정한 내용: 통화로 정했어요/);assert.doesNotMatch(settled,/덧붙이신 말: 통화로/);
  const film=read('film-views.mjs');assert.ok(film.includes('note:filmNote(film)'));assert.ok(!film.includes('가상 브랜드로 만든 자체 작품`'));
});
test('money the customer pays is never rounded: whole 만 원 → 「39만원」, a whole 천 원 under 100,000 → 「1.5만원」, anything else in won (395,000원 showed as 40만원)',async()=>{
  const at=price=>directionModel(project({direction:open({price})})).price;
  assert.equal(at(395000),'395,000원');assert.equal(at(105000),'105,000원');assert.equal(at(1234000),'1,234,000원');assert.equal(at(12345),'12,345원');assert.equal(at(5000),'5,000원');
  assert.equal(at(390000),'39만원');assert.equal(at(100000),'10만원');assert.equal(at(1000000),'100만원');assert.equal(at(15000),'1.5만원');assert.equal(at(99000),'9.9만원');
  assert.equal(payModel(project({direction:open({price:395000})})).price,'395,000원','the payment card uses the same rule');
  const {setLocale}=await import('./public/pulse-app/i18n.mjs');
  await setLocale('en');
  try{assert.equal(at(395000),'KRW 395,000');assert.equal(at(390000),'KRW 390,000');assert.equal(at(15000),'KRW 15,000');}finally{await setLocale('ko');}
});

test('휴대폰에서 방향 그림을 모델보다 먼저 표시하고 확대 창을 닫으면 원래 단추로 돌아간다',async()=>{
  const {openDirectionImage}=await import('./public/pulse-app/film-views.mjs');
  const html=directionView(roomModel(project({direction:open()})));
  assert.ok(html.indexOf('data-dp-hero')>=0&&html.indexOf('data-dp-hero')<html.indexOf('data-dp-stage'));
  assert.match(html,/data-dp-zoom="a" aria-label="아니, 잠깐 크게 보기" aria-haspopup="dialog"/);
  assert.match(read('film.css'),/\.sx-dp-card\{grid-template-columns:minmax\(0,1fr\)/);
  const prev=globalThis.document;
  globalThis.document={body:{append(){}},createElement:()=>({
    events:{},setAttribute(k,v){this[k]=v;},append(...items){this.children=items;},
    addEventListener(k,fn){this.events[k]=fn;},showModal(){this.open=true;},close(){this.open=false;this.events.close();},remove(){this.removed=true;}
  })};
  try{
    for(const via of ['close','background','cancel']){
      let focus=false;
      const box=openDirectionImage({isConnected:true,focus(){focus=true;}},{src:'/picture',name:'B'});
      assert.ok(box.open);assert.equal(box.children[1].src,'/picture');assert.equal(box.children[0]['aria-label'],'닫기');
      if(via==='cancel')box.close();else box.events.click({target:via==='close'?box.children[0]:box});
      assert.ok(box.removed&&focus);
    }
  }finally{if(prev===undefined)delete globalThis.document;else globalThis.document=prev;}
});
test('새 방향의 패키지 가격은 안내에만 보이고, 이미 보낸 방향만 기존 제안값을 유지한다',async()=>{
  const {dialogContent}=await import('./public/pulse-app/views.mjs');
  const price=item=>dialogContent('desk-direction',item).match(/<input name="price"[^>]+>/)[0];
  for(const value of [undefined,null,'',0])assert.match(price({price:value}),/value=""/);
  assert.match(price({packagePrice:590000}),/value="".*placeholder="패키지 참고가 590,000원" required/);
  assert.match(price({price:120000}),/value="120000"/);
  assert.match(read('app.mjs'),/price:paidPriceOf\(r\),packagePrice:pkg\?\.days&&pkg.price>0/);
});
test('방향 값: 확인한 결제 금액만 먼저 채우고, 자동 채우기도 정가를 넣지 않으며, 원 단위 값을 막지 않는다(12-20)',async()=>{
  const {paidPriceOf}=await import('./public/pulse-app/request-data.mjs'),{dialogContent}=await import('./public/pulse-app/views.mjs'),{autoDraftDirection}=await import('./public/pulse-app/staff-helpers.mjs');
  const paid={status:'confirmed',amount:150000};
  assert.equal(paidPriceOf({payment:paid}),150000);assert.equal(paidPriceOf({payment:{...paid,status:'requested'}}),'');assert.equal(paidPriceOf({payment:{status:'confirmed'}}),'');assert.equal(paidPriceOf(undefined),'');
  const draft=payment=>autoDraftDirection({studio:{request:{answers:{package:'s15',name:'합성'},payment}}});
  assert.equal(draft().price,'');assert.equal(draft().priceBlank,true);assert.equal(draft(paid).price,150000);assert.equal(draft(paid).priceBlank,false);
  assert.match(dialogContent('desk-direction',{models:[],price:275500}).match(/<input[^>]*name="price"[^>]*>/)[0],/value="275500".*min="10000" max="100000000" step="1"/);
});

test('방향 그림의 자리: 그림을 받기 전에는 의뢰의 올릴 곳 비율로 자리를 잡아 두어, 그림이 늦게 와도 아래가 밀리지 않는다',()=>{
  const at=answers=>{const p=roomModel(project({direction:open({modelId:undefined}),answers:{modelChoice:'none',...answers}}));return [p.direction.ratio,directionView(p).match(/data-dp data-ratio="([^"]+)"/)?.[1]];};
  assert.deepEqual(at({channels:['shorts']}),['9:16','9:16']);
  assert.deepEqual(at({channels:['youtube']}),['16:9','16:9']);
  assert.deepEqual(at({channels:['store']}),['1:1','1:1']);
  assert.deepEqual(at({channels:[]}),['9:16','9:16'],'올릴 곳을 아직 안 고른 의뢰');
  assert.match(directionView({...roomModel(project({direction:open()})),direction:{...directionModel(project({direction:open()})),ratio:undefined}}),/data-dp data-ratio="9:16"/,'비율이 없는 옛 자료');
  const wide=channels=>(directionView(roomModel(project({direction:open({modelId:undefined}),answers:{modelChoice:'none',channels}}))).match(/ data-dp-(?:stage|frame="[^"]*") data-dp-wide>/g)||[]).length;
  assert.deepEqual([wide(['shorts']),wide(['store'])],[0,0]);
  assert.equal(wide(['youtube']),1+open().options.length,'가로 의뢰는 무대와 카드가 처음부터 가로 그림의 짜임으로 선다');
});
