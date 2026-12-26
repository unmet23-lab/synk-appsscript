import {createTutorOnboarding} from './tutor-onboarding.mjs';
import {createFirstRun,createHangulStep} from './first-run.mjs';
import {createGameTutor} from './game-tutor.mjs';
import {createLifeTutor} from './life-tutor.mjs';
import {createHomeTutor} from './home-tutor.mjs';
// 쥐어 두기는 이름 없이 꺼내 쓴다: 공개 직후 캐시에 createLearningHold가 없는 옛 home-tutor.mjs가 남아 있어도 홈은 뜨고, 그동안만 전처럼 그린다.
import * as homeTutorKit from './home-tutor.mjs';
import {createHomeScene} from './home-scene.mjs';
import {createHomeTown} from './home-town.mjs';
import {createHomeMemory} from './home-memory.mjs';
import {profilePhoto} from './tutor-photos.mjs';
import {createWardrobeAlbum} from '../synk-world-home/wardrobe-album.mjs';
import {play,bindTaps,getPref,setPref,hapticAvailable,PREF_LABELS} from './world-sound.mjs';
import {motionOn,slidePill,spring,bindPress} from './world-motion.mjs';
// 화면 언어(10-19 1판): 기능 글·안내는 고른 언어, 학습 내용은 한국어. 표는 world-strings.mjs, 첫 실행의 언어 고르기는 lang-picker.mjs.
import {t,tMessage,onLang,translateTree,currentLang,setLang} from './world-lang.mjs';
import {createLangStep,langSettingsMarkup} from './lang-picker.mjs';
import {PLAY_UNLOCKS,playRecord,playState,playOrder} from './play-unlocks.mjs';
// 문 열림은 이름 없이 꺼내 쓴다: 공개 직후 캐시에 doors가 없는 옛 world-motion.mjs가 남아 있어도 홈은 뜨고 장소만 바로 바뀐다.
import * as worldMotion from './world-motion.mjs';
const $=selector=>document.querySelector(selector);
const $$=selector=>[...document.querySelectorAll(selector)];
const asset=path=>new URL(path,import.meta.url).href;
for(const [key,file] of Object.entries({'paper-button':'button-white-ui.webp','coral-button':'button-coral-ui.webp','cream':'quality-cream-ui.webp','blush':'quality-blush-ui.webp'}))document.documentElement.style.setProperty('--life-'+key,`url("${asset('assets/home/'+file)}")`);
for(const [key,file] of Object.entries({'drinks':'cafe-drinks-v2.png','room':'cafe-room-v1.webp'}))document.documentElement.style.setProperty('--cafe-'+key,`url("${asset('assets/home/'+file)}")`);
const panel=$('#world-panel'),content=$('#panel-content'),scene=$('.maru-scene');
const landscape=matchMedia('(orientation:landscape)'),spacious=matchMedia('(min-width:600px) and (min-height:600px) and (pointer:fine)'),reduced=matchMedia('(prefers-reduced-motion:reduce)');
// 이름·설명은 화면 언어로 그때그때 읽는다(game.<id>.title·detail).
const games={
 runner:{get title(){return t('game.runner.title');},get detail(){return t('game.runner.detail');},label:'LISTEN & RUN',path:'../korean-runner/',image:'world-felt/runner.webp',area:'짧은 지시의 방향·동작·부정·순서 듣기 연습'},
 hangul:{get title(){return t('game.hangul.title');},get detail(){return t('game.hangul.detail');},label:'HANGUL',path:'../hangul-stage/',image:'world-felt/hangul.webp',area:'한글 자모와 음절의 소리·글자 연결 연습'},
 // 말의 리듬(11-04, 캠퍼스 판 겉 — 축제 무대 연습실): 그림은 실사 인화지(흰 바탕 마이크). 해금은 축제 무대 연습 회차가 생기면 play-unlocks.mjs로.
 rhythm:{get title(){return t('game.rhythm.title');},get detail(){return t('game.rhythm.detail');},label:'RHYTHM',path:'../korean-rhythm/',image:'world-play/rhythm.webp',area:'짧은 발화를 듣고 내용 일치 판단 연습'},
 // 주문 폭주(11-03, 캠퍼스 판 겉): 싱크타운 카페 이야기에서 열린다(play-unlocks.mjs). 그림은 손님 실사 판의 인화지 한 장.
 order:{get title(){return t('game.order.title');},get detail(){return t('game.order.detail');},label:'LISTEN & MAKE',path:'../order-rush/',image:'world-play/order-rush.webp',area:'주문의 수량·온도·추가·빼기·바꾸기 듣기 연습'},
 // 입장 검사(11-04, 캠퍼스 판 겉 — 봄 축제 입장 스태프 알바): 싱크타운 카페 이야기에서 열린다(play-unlocks.mjs). 그림은 손님 실사 판의 인화지 한 장.
 entry:{get title(){return t('game.entry.title');},get detail(){return t('game.entry.detail');},label:'READ & STAMP',path:'../entry-check/',image:'world-play/entry-check.webp',area:'안내문의 세부 정보·부정·조건을 읽고 손님에게 적용하기'},
 // 빈칸 베기(11-04, 캠퍼스 판 겉 — 중간고사 전날 밤 도서관): 레슨 한 번 뒤 열린다(play-unlocks.mjs). 그림은 찢긴 단어 카드 인화지 한 장.
 blank:{get title(){return t('game.blank.title');},get detail(){return t('game.blank.detail');},label:'READ & SLICE',path:'../blank-slice/',image:'world-play/blank-slice.webp',area:'빈칸에 맞는 낱말·조사·문형 읽기 연습'},
 // 찰칵 낱말(11-04, 새 게임): 「처음 만난 날」 이야기 뒤에 열린다(play-unlocks.mjs). 그림은 흰 바탕 위 물건 하나 — 필름 카메라.
 snap:{get title(){return t('game.snap.title');},get detail(){return t('game.snap.detail');},label:'SNAP & READ',path:'../snap-words/',image:'world-play/snap-words.webp',area:'간판·안내판 낱말 읽기 연습'},
 // MT 바닷가 레이스(11-04, 1인칭 자전거 판 — korean-racing/world-skin.css): 지도 찾기 이야기에서 열린다(play-unlocks.mjs). 그림은 자전거 벨 한 컷.
 racing:{get title(){return t('game.racing.title');},get detail(){return t('game.racing.detail');},label:'LISTEN & RIDE',path:'../korean-racing/',image:'world-play/racing.webp',area:'문장을 듣고 답이 있는 길로 옮기는 듣기 연습'},
 // 말 랠리(11-04, 캠퍼스 판 겉 — 동아리 탁구장): 태오 선배와 주고받는다. 레슨 한 번 뒤 열린다(play-unlocks.mjs). 그림은 라켓과 공 인화지 한 장.
 rally:{get title(){return t('game.rally.title');},get detail(){return t('game.rally.detail');},label:'LISTEN & RALLY',path:'../talk-rally/',image:'world-play/talk-rally.webp',area:'묻는 말 · 이어지는 말을 듣고 알맞은 대답 고르기 연습'},
 // 환승 러시(11-04, 캠퍼스 판): 레슨 하나를 마치면 열린다(play-unlocks.mjs). 열린 뒤에는 바람길 카드 자리를 이어받는다.
 subway:{get title(){return t('game.subway.title');},get detail(){return t('game.subway.detail');},label:'LISTEN & GO',path:'../subway-rush/',image:'world-play/subway-rush.webp',area:'지하철 안내방송을 듣고 문·통로·출구 고르기 연습'},
 // 게시판 해독(11-04, 새 게임): 3→4급 읽기. 실력 기록으로 열린다(play-unlocks.mjs). 그림은 흰 바탕 위 물건 하나 — 압정으로 꽂은 빈 종이.
 board:{get title(){return t('game.board.title');},get detail(){return t('game.board.detail');},label:'READ & ANSWER',path:'../board-decode/',image:'world-play/board-decode.webp',area:'공지 · 안내문 읽기 연습'}
};
let lastFocus=null,panelKind='',inView=true,manualReduced=false,frameTimer,displayPreference='auto',layout='portrait';
let learningUI=null,learningLoader=null,education=null,reminders=null,playLevel=null;
let host=null,panelResource=null,sceneActive=false,entryPhase='restoring',toastTimer,equipment={slots:{},dyes:{}},accountOwner='guest',learningData={},photoBusy=false,panelEpoch=0;
// 새 길 홈의 세 줄(Atlas 재설계 단계 4-3 — 단계4_계획 §20-8). 지금 판이면 null이다.
let todayNow=null;
let orientationTask=Promise.resolve();
let tutorUI,homeTutor,firstRun,lastAccount=null;
// 홈의 자리: 'town'(우리 동네, 첫 장면) 또는 'room'(우리 집 안 3D 방). 3D 방은 들어갔을 때만 그린다.
// trip: 지금 도는 문 열림 전환(go). 한 번에 하나만 돈다.
let place='town',trip=null;
const living=createHomeScene({container:scene,onAction:sceneAction,onStatus:status=>{scene.dataset.status=status;}});
const town=createHomeTown({container:$('.town-scene'),asset,onPlace:openPlace,obstacle:$('.lobby-action'),heading:$('.place-heading')});
const memory=createHomeMemory({onChange:data=>living.setMemory(data)});
try{manualReduced=localStorage.getItem('synk.world.maru.reduced')==='true';}catch{}
try{const saved=localStorage.getItem('synk.world.maru.orientation');if(['auto','portrait','landscape'].includes(saved))displayPreference=saved;}catch{}
function syncLayout(){
 const actual=landscape.matches?'landscape':'portrait';
 const next=spacious.matches&&displayPreference!=='auto'?displayPreference:actual;
 layout=next;document.documentElement.dataset.layout=layout;town.setLayout(layout);
 document.documentElement.dataset.orientationPreference=displayPreference;
 const mismatch=!spacious.matches&&displayPreference!=='auto'&&displayPreference!==actual;
 $('.orientation-notice').hidden=!mismatch;
 $('#orientation-message').textContent=t(displayPreference==='landscape'?'home.orientation.landscape':'home.orientation.portrait');
 const status=$('#orientation-status');if(status)status.textContent=t(mismatch?(displayPreference==='landscape'?'settings.orientation.chosenLandscape':'settings.orientation.chosenPortrait'):spacious.matches?'settings.orientation.spacious':'settings.orientation.followDevice');
 syncScene();
}
function chooseOrientation(value){
 if(!['auto','portrait','landscape'].includes(value))return;
 displayPreference=value;try{localStorage.setItem('synk.world.maru.orientation',value);}catch{}
 content.querySelectorAll('[name="orientation"]').forEach(input=>{input.checked=input.value===value;});
 syncLayout();
 // A saved preference is not proof of an OS lock. Unsupported browsers keep
 // their current usable layout and show the rotation hint instead.
 orientationTask=orientationTask.catch(()=>{}).then(async()=>{
  try{if(displayPreference==='auto'||spacious.matches)screen.orientation?.unlock?.();else if(screen.orientation?.lock)await screen.orientation.lock(displayPreference);}catch{}
  syncLayout();
 });
}
function syncScene(){
 // 시트 전환(home.css)과 world-motion(튜터 깜빡임·숨쉬기 등)도 앱의 「움직임 줄이기」를 따른다 — 튜터·동네가 이 값을 읽으니 먼저 둔다.
 document.documentElement.dataset.motion=reduced.matches||manualReduced?'reduced':'full';
 const active=entryPhase==='ready'&&sceneActive&&!document.hidden&&!panel.open&&inView;
 homeTutor?.setActive(active);living.setReducedMotion(reduced.matches||manualReduced);living.setActive(active&&place==='room'&&!trip?.hold);
 town.setActive(entryPhase==='ready'&&!panel.open&&place==='town'&&!trip);
}
// 동네 ↔ 우리 집(3D 방)을 바로 바꾼다. 방에 들어갈 때만 3D를 불러 그리고, 나오면 멈춘다. 초점은 방에서 「동네로」, 동네에서 다음 장소.
// title=false면 넓은 화면 제목은 그대로 둔다(문이 열리기 시작할 때 setTitle).
function setPlace(next,{focus=false,title=true}={}){
 place=next==='room'?'room':'town';
 const shell=$('.world-shell');shell.dataset.place=place;
 if(title)setTitle(place);
 scene.inert=place!=='room';
 syncScene();
 if(focus){if(place==='room')$('.room-back')?.focus({preventScroll:true});else town.focus();}
}
// 넓은 화면의 장소 제목과 그 색(home-town.css data-title), 창 제목.
function setTitle(where){
 $('.world-shell').dataset.title=where;
 $('.place-kicker').textContent=where==='room'?'OUR ROOM':'OUR TOWN';$('.place-heading h1').textContent=t(where==='room'?'home.place.room':'home.place.town');
 document.title=`${t(where==='room'?'home.place.room':'home.place.town')} · ${t('app.name')}`;
}
// 문 열림 전환(10-17 팁 장부 7행): 동네 사진을 가운데에서 가른 두 짝이 열리며(3D 첫 그림은 최대 1.2초만 기다림) 방이 되고, 맞물리며 동네가 된다.
// 들어갈 때는 닫힌 문 뒤에서 바로 방으로 바꾸되, 문이 화면에 오른 뒤에야 3D를 그리기 시작한다(hold) — 3D가 화면 일을 오래 붙잡아도 문은 제때 열린다.
// 사람이 누른 것(user)은 전환 중이면 무시하고, 코드가 부른 길(goTown·enterRoom 등)은 앞 전환을 걷고 새로 간다.
// 기기 「동작 줄이기」·WORLD 「움직임 줄이기」, 홈이 아직 안 보일 때, 사진 찍기(instant)는 지금처럼 바로 바꾼다. 소리는 sound 한 번.
function go(next,{user=false,focus=false,sound='',instant=false}={}){
 next=next==='room'?'room':'town';
 if(trip){if(user||trip.to===next&&!instant)return trip.done;trip.stop.abort();trip=null;delete $('.world-shell').dataset.moving;setTitle(place);syncScene();}
 if(next===place)return Promise.resolve();
 if(sound)play(sound);
 if(instant||!motionOn()||!worldMotion.doors||entryPhase!=='ready'||document.hidden){setPlace(next,{focus});return Promise.resolve();}
 const room=next==='room',t={to:next,stop:new AbortController(),hold:room},shell=$('.world-shell');trip=t;shell.dataset.moving=next;syncScene();
 // 나갈 때 「동네로」는 문이 닫히는 동안 비킨다(맞물리면 어차피 사라진다). 걷을 때 되돌린다.
 const leave=room?null:$('.room-back').animate([{opacity:1},{opacity:0}],{duration:140,easing:'ease-out',fill:'forwards'});
 t.done=worldMotion.doors($('.town-scene'),{mode:room?'open':'close',host:$('#home-main'),reveal:room?scene:null,title:$$('.place-heading>*'),signal:t.stop.signal,
  ready:room?()=>{t.hold=false;syncScene();return living.prepare();}:null,
  swap:({start})=>{setPlace(next,{title:!room});if(room)start($('.room-back'),[{opacity:0,scale:'.94'},{opacity:1,scale:'1'}],{duration:360,delay:160,easing:'cubic-bezier(.25,.9,.3,1)'});},
  opened:()=>{setTitle(next);if(focus)$('.room-back')?.focus({preventScroll:true});}})
  .catch(error=>{console.warn('Place transition failed',error);if(trip!==t)return;$$('.w-doors').forEach(el=>el.remove());setPlace(next,{focus});})
  .finally(()=>{leave?.cancel();if(trip!==t)return;trip=null;delete shell.dataset.moving;syncScene();if(focus&&!room)town.focus();});
 return t.done;
}
function openPlace(spot){
 if(spot.id==='home'){void go('room',{user:true,focus:true,sound:'open'});return;}
 void openPack(spot.pack);
}
// 장소 하나 = 생활 팩 하나. 튜터를 고른 뒤에 그 팩의 레슨 목록을 연다.
function openPack(id){
 return openTutor({then:async()=>{
  if(host){callHost('pack',id);return;}
  try{(await loadLearning())?.pack?.(id);}catch{}
 }});
}
// Kept for the opening host contract; the 3D room does not inherit a movie time.
function setSceneTime(){}
function setEntryState({phase='restoring',message=''}={}){
 entryPhase=phase;$('.world-shell').dataset.entry=phase;
 const ready=phase==='ready';$('.home-entry-status').hidden=ready;
 // 이름 줄도 화면 언어를 따른다(12-17부터 세 언어 모두 SYNK LEVEL)
 const appName=$('.home-entry-status small');if(appName)appName.textContent=t('app.name');
 $('.home-entry-status p').textContent=tMessage(message)||t(phase==='choosing'?'home.choosing':phase==='error'?'home.entryError':'home.loading');
 $('.world-topbar').inert=!ready;$('.world-nav').inert=!ready;$('.lobby-action').inert=!ready;
 if(ready&&!panel.open&&(!document.activeElement||document.activeElement===document.body))focusHomeAction();
 living.setTutor(tutorUI?.choice()?.id||null);syncScene();
}
new IntersectionObserver(entries=>{inView=entries[0].isIntersecting;syncScene();},{threshold:.05}).observe(scene);
landscape.addEventListener('change',syncLayout);spacious.addEventListener('change',syncLayout);reduced.addEventListener('change',syncScene);document.addEventListener('visibilitychange',syncLayout);document.addEventListener('fullscreenchange',syncLayout);
// 10-17 움직임: 아래 탭을 바꾸면 흰 알약이 옛 자리에서 미끄러지고 새 아이콘이 톡 튄다.
function setNav(name){
 const old=$('.world-nav button[aria-current=page]'),from=old?.dataset.view!==name?old?.getBoundingClientRect():null;
 $$('.world-nav button').forEach(button=>{if(button.dataset.view===name)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');});
 const now=$('.world-nav button[aria-current=page]');if(!from||!now||!motionOn())return;
 slidePill($('.world-nav'),now,from);spring(now.querySelector('svg,img'),[{transform:'none'},{transform:'translateY(-4px) scale(1.22)',offset:.4},{transform:'translateY(1px) scale(.96)',offset:.7},{transform:'none'}],{duration:520,fill:'none'});
}
function disposePanelContent({keepView=false}={}){
 clearTimeout(frameTimer);
 const resource=panelResource;panelResource=null;
 try{resource?.dispose?.();}catch(error){console.warn('Panel cleanup failed',error);}
 content.querySelectorAll('video,audio').forEach(media=>media.pause());
 content.querySelectorAll('iframe').forEach(frame=>{frame.src='about:blank';frame.remove();});
 if(!keepView)content.replaceChildren();
}
// 3D 방에서는 다음 학습 알약이 숨어 있다. 오늘 카드에서 보이는 첫 주 행동으로 초점을 돌린다(홈이 준비되기 전에는 inert라 받지 못한다).
// 스크립트가 옮긴 이 초점은 키보드를 쓰기 전에는 고리를 그리지 않는다(home.css data-input, 11-09 — 홈을 열자마자 흰 단추에 2px 고리 + 3px 틈이
// 붙어 「이중 고리」로 읽혔다. 브라우저는 아무 입력도 없던 첫 화면의 스크립트 초점에 :focus-visible을 켠다). 키를 누르면 바로 보이고, 화면을 누르면 다시 숨는다.
window.addEventListener('keydown',event=>{if(!['Shift','Control','Alt','Meta'].includes(event.key))document.documentElement.dataset.input='keyboard';},true);
window.addEventListener('pointerdown',()=>{document.documentElement.dataset.input='pointer';},true);
function focusHomeAction(){[...document.querySelectorAll('#home-tutor .home-tutor-action,#home-tutor .home-tutor-choose,#home-tutor .game-tutor-help,#life-next-button')].find(el=>el.getClientRects().length&&!el.disabled&&!el.closest('[inert]'))?.focus({preventScroll:true});}
// 닫기 전환(유호님 10-14 B안): 정리·상태는 바로 하고, 판 모습만 160ms 동안 흐려지며 작아진 뒤 닫는다(home.css .is-closing).
// 게임·튜터 고르기(틀 전체)와 움직임 줄이기에서는 바로 닫는다. 그 사이 다른 시트가 열리면 닫기를 취소한다(openPanel).
function closePanel(){
 if(panel.__closeTimer){clearTimeout(panel.__closeTimer);panel.__closeTimer=0;}
 panelEpoch++;
 const focus=lastFocus,epoch=panelEpoch;lastFocus=null;
 const fade=panel.open&&typeof panel.animate==='function'&&!home.state.reduced&&!['game-panel','tutor-panel','is-closing'].some(name=>panel.classList.contains(name));
 const restore=()=>{if(focus?.isConnected&&focus!==document.body&&!focus.closest('#world-panel'))focus.focus({preventScroll:true});else focusHomeAction();};
 disposePanelContent({keepView:fade});
 if(fade){
  play('close');panel.classList.add('is-closing');
  panel.__closeTimer=setTimeout(()=>{panel.__closeTimer=0;if(epoch!==panelEpoch)return;content.replaceChildren();if(panel.open)panel.close();panel.className='world-panel';syncScene();restore();},160);
 }else{if(panel.open){play('close');panel.close();}panel.className='world-panel';}
 panelKind='';setNav('home');syncScene();
 void memory.refresh();
 queueMicrotask(()=>education?.refresh());
 if(!fade)restore();
}
function openPanel(title,html,{type='',eyebrow='SYNK LEVEL',nav='home',paper=false}={}){
 if(panel.__closeTimer){clearTimeout(panel.__closeTimer);panel.__closeTimer=0;}
 panelEpoch++;
 if(!panel.open)lastFocus=document.activeElement;disposePanelContent();
 panelKind=type;panel.className='world-panel panel-dialog';
 // 집중 화면(레슨·문제·카페·결과·이야기·게임·옷장·마을·보상)은 PC 가로 틀에서 가운데 최대 1120px(home.css .is-wide), 나머지 시트는 오른쪽 680px 패널.
 panel.classList.toggle('is-wide',/^(?:game|life-(?:lesson|question|cafe|cafe-complete|complete|review|review-complete|story)|wardrobe|world-(?:wardrobe|town|reward|hanger|hanger-list|writing|game-[a-z-]+))$/.test(type));
 // 종이 겉(11-23 유호님 승인 「학생 시트만」): 레슨 소개 · 이야기 · 문제 · 배우기 · 놀이 · 로그인 시트만 종이다(world-ui.css #world-panel.is-paper).
 // 놀이 목록은 판 종류를 비워 둔다 — 열린 채 돌아오면 계정 진도를 다시 읽고(app-shell refreshTutorAccount) refreshOpenPlay가 잠김을 고친다. 종이는 paper로 따로 받는다.
 panel.classList.toggle('is-paper',paper||/^(?:life-(?:library|lesson|story|question)|world-signin)$/.test(type));
 if(type==='game')panel.classList.add('game-panel');
 else if(type==='wardrobe'||type==='world-wardrobe')panel.classList.add('wardrobe-dialog');
 else if(/^[a-z][a-z0-9-]*$/i.test(type))panel.classList.add(`${type}-panel`);
 const activeNav=/^life-/.test(type)?'packs':nav!=='home'?nav:/wardrobe/.test(type)?'wardrobe':/profile/.test(type)?'me':'home';
 $('#panel-title').textContent=title;$('#panel-eyebrow').textContent=eyebrow;content.innerHTML=html;setNav(activeNav);if(!panel.open){panel.showModal();play('open');}panel.scrollTop=0;syncScene();$('#panel-close').focus({preventScroll:true});
}
function callHost(command,...args){
 if(!host)return false;
 const callback=host[command];
 if(typeof callback!=='function'){toast(t('msg.hostPreparing'));return true;}
 Promise.resolve().then(()=>callback(...args)).catch(()=>toast(t('msg.hostOpenFailed')));
 return true;
}
function openGame(id){
 if(!games[id])return;
 const state=playState(id,playRecordNow(),seenPlays());
 if(!state.open){toast(lockText(state));if(state.lockOnly&&education){const go=education.examType?.()==='topik2'?education.position:education.plan;if(go){closePanel();go();}}return;}   // 잠긴 놀이는 이야기에서 연다
 void openTutor({then:()=>launchGame(id)});
}
// 첫 실행 순서(10-19 확정): 화면 언어 고르기 → (한글을 읽을 수 있는지 묻기) → 튜터 고르기. 언어는 튜터를 아직 고르지 않은
// 첫 실행에서만 묻고, 이미 고른 언어(이 기기 또는 계정에서 되살린 값)가 있으면 건너뛴다. 설정에서 언제든 바꾼다.
async function openTutor({then=null,force=false}={}){
 try{
  // 첫날 끝 · 맞춤 앞면 학생(서울행을 끝냄, world-front-entry.mjs)은 튜터를 고르지 않는다 — 배우기 · 놀이 · 팩이 바로 열린다. 설정의 「튜터 바꾸기」(force)는 그대로.
  if(!force&&host?.tutorFree?.()){if(typeof then==='function')await then();return;}
  if(host?.prepareTutor&&await host.prepareTutor()===false)return;
  // 처음 온 사람(튜터를 아직 안 고름)은 첫 실행 단계를 차례로 지난다: 언어 고르기 → 한글 질문 → 튜터 고르기.
  if(!force&&!tutorUI.choice()){void firstRun.run({then}).catch(error=>toast(error?.message||t('msg.firstRunFailed')));return;}
  tutorUI.open({then,force});
 }
 catch(error){toast(error.message||t('msg.tutorConnect'));}
}
// 「한글을 읽을 수 있어요?」의 답은 생활 진도 기록(계정이면 계정, 손님이면 이 기기)에 둔다. 한글 만나기의 졸업·건너뛰기도 여기로 온다.
async function hangulReading(){
 const owner=tutorUI.metrics().owner;
 if(host)return typeof host.hangulReading==='function'?host.hangulReading(owner):{answer:'unknown'};
 return (await loadLearning()).hangulReading();
}
async function setHangulReading(answer,via='question'){
 const owner=tutorUI.metrics().owner;
 if(host){if(typeof host.setHangulReading!=='function')throw Error('아직 연결을 준비하고 있어요. 잠시 뒤 다시 골라 주세요.');return host.setHangulReading(answer,owner,{via});}
 return (await loadLearning()).setHangulReading(answer,{via});
}
// 한글 만나기 졸업 화면의 「생활 한국어 첫 레슨」: 놀이 판을 닫고 그 레슨을 연다.
function startLifeLesson(id){
 closePanel();
 queueMicrotask(()=>void openTutor({then:async()=>{if(host){callHost('lesson',id);return;}try{(await loadLearning())?.start?.(id);}catch{}}}));
}
function launchGame(id){
 const game=games[id];if(!game)return;
 if(callHost('launchGame',id))return;
 const path=asset(game.path);
 openPanel(game.title,`<div class="frame-loader" role="status"><p>${t('game.loading')}</p><a href="${path}">${t('game.openNew')}</a></div><iframe class="game-frame" title="${game.title}" src="${path}" allow="autoplay; fullscreen" allowfullscreen></iframe>`,{type:'game',nav:'play'});
 const frame=content.querySelector('iframe');frame.addEventListener('load',()=>{if(!frame.isConnected)return;clearTimeout(frameTimer);content.querySelector('.frame-loader')?.remove();},{once:true});
 const companion=home.mountGameTutor(id,{frame});if(companion)home.attachPanelResource(companion);
 frameTimer=setTimeout(()=>{const label=content.querySelector('.frame-loader p');if(label)label.textContent=t('game.slow');},8000);
}
async function callLearning(command){
 if(command==='initialize')return callLearningReady(command);
 // 고른 튜터가 있으면 튜터 창은 then을 곧바로 부르기만 하고 그 끝을 기다리지 않는다. 이 약속은 연 길이 끝날 때 풀린다. 홈 시작 단추의
 // 기다림(home-tutor.mjs, B 전 묶음 15)이 이 약속을 본다. 연 길의 오류는 전처럼 여기서 알리지 않는다.
 let ran=null;
 await openTutor({then:()=>(ran=callLearningReady(command))});
 await Promise.resolve(ran).catch(()=>{});
}
async function callLearningReady(command){
 // 조용히 다시 읽는 동안 누른 길은 새 계획이 선 뒤에 연다(앞 기록의 학습 화면은 이미 버려졌다 — 시작 단추는 0.3초 뒤 「여는 중이에요」를 보인다).
 if(command!=='initialize'&&learningHold.active())await learningHold.wait();
 if(command==='learn'&&education)return education.next();
 if(command==='study'&&education)return education.open();
 // 「내 위치」(10-19 결정): 홈의 「내 위치 보기」·배우기 판의 줄·학습 목표 창의 줄이 같은 판을 연다.
 if(command==='position'&&education?.position)return education.position();
 // 「이번 주 계획」(10-20 결정, 시험을 고른 사람): 홈의 단추·배우기 판의 줄이 같은 판을 연다.
 if(command==='plan'&&education?.plan)return education.plan();
 if(host){callHost(command==='learn'?'learn':command);return;}
 try{const ui=await loadLearning();ui[command==='learn'?'next':command]?.();}catch{}
}
function loadLearning(){
 if(!learningLoader)learningLoader=import('./content/life-standalone.mjs').then(({setupLife})=>{learningUI=setupLife(home,path=>asset('assets/'+path));return learningUI;}).catch(error=>{learningLoader=null;toast(t('msg.lifeLoadFailed'));throw error;});
 return learningLoader;
}
// 놀이 목록이 열린 채 학습 진도가 도착하면(진도를 읽는 중에 연 목록 · 게임을 닫자마자 연 목록 · 다른 기기 진도 · 계정 바뀜) 카드의 차례나 잠김이 showPlay가 그릴 결과와 다를 때만 판 전체를 다시 그린다.
// showPlay와 같은 기록 · 본 놀이 · 차례로 모든 카드를 견준다: 실력으로 열린 게시판과 「새로 열림」을 본 sticky 놀이는 어긋나지 않아 다시 그리지 않는다. 진도를 읽는 중(record 없음)이면 그대로 둔다.
// 다시 그려도 스크롤과 초점을 지킨다. 초점 카드가 교체로 사라지면(runner → subway) 같은 자리의 카드로 옮긴다.
function refreshOpenPlay(){
 const cards=panel.open&&!panel.__closeTimer?[...content.querySelectorAll('.play-list>[data-game]')]:[],record=cards.length?playRecordNow():null;
 if(!record)return;
 const seen=seenPlays(),want=playOrder(Object.keys(games),record).map(id=>`${id}:${playState(id,record,seen).open}`).join();
 if(want===cards.map(card=>`${card.dataset.game}:${!card.hasAttribute('data-locked')}`).join())return;
 const active=document.activeElement?.closest?.('[data-game],[data-world]'),name=active&&(active.dataset.game?`[data-game="${active.dataset.game}"]`:`[data-world="${active.dataset.world}"]`),at=cards.indexOf(active),top=panel.scrollTop;
 showPlay();
 panel.scrollTop=top;
 if(name)(content.querySelector(name)||content.querySelectorAll('.play-list>[data-game]')[at])?.focus({preventScroll:true});
}
// 조용히 다시 읽기(12-05 — home-tutor.mjs createLearningHold): 앱 껍데기가 같은 주인의 계정 기록을 다시 세우기 직전에 holdLearning을 부르면, 새 계획이 설
// 때까지 홈은 앞 요약 · 앞 계획을 그대로 두고 시작 단추가 눌린다. 그사이 누른 학습 길(callLearningReady)은 새 계획이 선 뒤에 연다.
const learningHold=(homeTutorKit.createLearningHold||(()=>({start:()=>false,learning:()=>false,study:()=>false,active:()=>false,wait:()=>Promise.resolve()})))({paintLearning:(summary,details)=>updateLearning(summary,details),paintStudy:plan=>updateStudy(plan)});
// 앞 계획이 서 있을 때만 쥔다: 그 주인의 요약을 읽었고 시작 단추가 눌리는 홈.
function holdLearning(owner){
 const summary=learningData.summary;
 if(!summary||summary.owner!==owner||summary.status?.phase==='loading'||['loading','unavailable'].includes(homeTutor?.metrics().recommendation.kind))return false;
 return learningHold.start(owner);
}
function updateLearning(summary,details){
 if(learningHold.learning(summary,details))return;
 homeTutor?.update(summary,details);town.setProgress(summary);
 learningData={summary,snapshot:details?.snapshot,lessons:details?.lessons,details};
 void memory.update({owner:accountOwner,...learningData});
 refreshOpenPlay();
 const next=summary.nextLesson,button=$('#life-next-button'),label=$('#life-next-title'),kicker=$('#life-next-kicker'),caption=$('#life-progress-caption'),review=$('#life-review-count');
 if(!button)return;
 button.disabled=summary.status?.phase==='loading'||button.dataset.checking==='true';
 label.textContent=summary.status?.phase==='loading'?t('home.next.connecting'):next?next.title:summary.dueCount?t('home.next.dueToday'):t('home.next.packsAgain');
 kicker.textContent=summary.resume?t('home.next.resume'):summary.cafe?.nextNumber?t('home.next.cafeVisit',{n:summary.cafe.nextNumber}):next?t('home.next.packs',{n:summary.packs?.length||6}):t('home.next.kicker');
 caption.textContent=t('home.caption',{done:summary.completed||0,total:summary.total||22});
 renderHeading();
 // 수는 장면이 아니라 돌아온 표현(life-progress dueExpressions) — 복습 화면 · 튜터 단추 · 배우기 줄과 같은 단위(11-09).
 paintReviewCount();
 button.setAttribute('aria-label',t(summary.resume?'home.next.continueLabel':'home.next.nextLabel',{title:label.textContent}));
}
// 복습 수 칩: 돌아온 표현 수(수는 장면이 아니라 표현 — 11-09). 새 길에서 하루 복습 상한에 걸린 날은 수로 재촉하지 않고 「일정」 그대로다
// (단계4_계획 §20-3 · 설계 주인 11-15 조건 3).
function paintReviewCount(){
 const review=$('#life-review-count'),summary=learningData.summary;if(!review||!summary)return;
 const count=summary.dueCount&&!todayNow?.capped;
 review.textContent=count?t('home.short.count',{n:summary.dueExpressions??summary.dueCount}):t('home.short.schedule');review.dataset.due=count?'yes':'no';
}
// PC 가로 틀의 방 제목 아래 한 줄: 누구와 · 어디까지.
function renderHeading(tutor=tutorUI?.choice()){
 const line=$('.place-heading>p:last-child'),summary=learningData.summary;if(!line)return;
 line.textContent=[tutor?t('home.heading.with',{name:t(`tutor.name.${tutor.id}`)}):t('home.heading.friends'),summary?t('home.heading.progress'):''].filter(Boolean).join(' · ');
 // 진도 수는 넓은 화면에선 카드에 있다. 세로 화면은 이 줄이 화면 읽기 전용이고 카드의 진도 줄도 숨어 있어 여기서 읽어 준다(home.css — 낮은 세로 화면도 이 줄을 지우지 않는다).
 if(summary){const count=document.createElement('span');count.className='place-heading-count';count.textContent=` · ${t('home.caption',{done:summary.completed||0,total:summary.total||22})}`;line.append(count);}
}
// 맞춤 학습 후보의 이름: 레슨 제목은 학습 내용이라 한국어 그대로 두고, 붙는 말(이어 하기·새 상황 복습·놀이 이름)만 화면 언어로.
function planLabel(next){
 const label=next?.label||next?.title||'';
 if(!next||currentLang()==='ko')return label;
 if(next.route==='game'&&next.gameId)return t(`plan.game.${next.gameId}`);
 if(next.id==='world.resume.review')return t('plan.resumeReview');
 // 새 길 홈의 생활 복습 하나(4-3 — 여러 레슨의 돌아온 복습을 한 활동으로): 레슨이 하나면 「제목 · 새 상황 복습」, 여럿이면 이 이름.
 if(next.id==='world.review.life'&&!label.includes(' · '))return t('plan.reviewLife');
 // 10-20 TOPIK 맞춤: 읽기 짧은 연습(그 항목)·짧은 진단·쓰기 연습(51~54)도 화면 언어로.
 // 10-21: 듣기 짧은 연습(문항 묶음의 듣기)과 시험 형식 연습도.
 if(next.route==='practice'&&next.skillId)return t(String(next.skillId).split('.')[1]==='listening'?'plan.practice.listening':'plan.practice',{skill:t(`position.skill.${next.skillId}`)});
 if(next.route==='mock')return t('mock.title');
 // 짧은 진단: 처음 시작점 진단도 이번 주 다시 확인도 같은 이름(계획 판 NOW·한국어 홈과 같다, 10-21 검수).
 if(next.route==='position')return t('position.diagnostic.title');
 if(next.route==='writing'){const type=String(next.routeId||'').split(':')[1];return `${t('writing.title')} · ${type==='mock'?t('writing.mock.title'):t(`writing.type.${type}`)}`;}
 // 10-21 말하기 연습(시험 정보에서 말하기 평가를 고른 학생): 「말하기 연습 · 유형 이름」.
 if(next.route==='speaking'){const type=String(next.routeId||'').split(':')[1];return /^[1-6]$/.test(type)?`${t('speaking.title')} · ${t(`speaking.type.${type}`)}`:t('speaking.title');}
 const strip=suffix=>label.endsWith(suffix)?label.slice(0,-suffix.length):null;
 const resumed=strip(' · 이어 하기'),reviewed=strip(' · 새 상황 복습');
 if(resumed!==null)return t('plan.resume',{title:resumed});
 if(reviewed!==null)return t('plan.review',{title:reviewed});
 return label;
}
// 새 길 홈의 세 줄(§20-8): 튜터 카드 아래의 따로 된 부품이다 — 나중에 서하 카드로 옮길 수 있게 튜터 카드에 묶지 않는다(설계 검토 ⑥-1). 지금 판에는
// 없다(HTML에 두지 않고 새 길에서만 짓는다). 줄 자체는 단추가 아니고 흰 알약 단추 하나가 줄을 차례로 연다. 화면 읽기는 줄을 차례대로 읽는다 —
// 숨긴 이유 줄 자리(.home-tutor-context)에 그리지 않는다(설계 검토 H23). 글은 textContent로만 넣는다.
// 빈 줄 문장(§20-8): 확인 중 · 열지 못한 날 · 조건에 걸린 날(조건 문장) · 다 한 날. 상한 날(엔진의 상한 문장)과 PC 창(학습을 이어 갈 곳)은 today.empty.text다.
const EMPTY_TEXT={checking:'home.today.checking',failed:'home.today.failed',blocked:'msg.reasonNone',done:'home.today.empty.done'};
// 줄이 없는 날 단추가 할 일(§20-4 · §20-8): 확인 중이면 잠금(checking), 열지 못한 날이면 다시 불러오기(retry), 다 한 날 · 상한 날 · PC 창이면 생활 팩(packs).
// 조건에 걸린 날(blocked)과 세 줄이 없는 홈(today 없음)은 null — 학습 조건(study)이다.
const STEPS={checking:'checking',failed:'retry',blocked:null},STEP_TITLE={checking:'home.today.checking',retry:'account.reconnect',packs:'home.next.packsAgain'};
const emptyStep=day=>!day||day.items.length?null:Object.hasOwn(STEPS,day.empty?.code)?STEPS[day.empty.code]:'packs';
function renderToday(today){
 let box=$('#home-today');
 if(!today){box?.remove();return;}
 if(!box){box=document.createElement('section');box.id='home-today';box.className='home-today';$('#home-tutor')?.after(box);}
 const el=(tag,className,value)=>{const node=document.createElement(tag);node.className=className;if(value!=null)node.textContent=value;return node;};
 const kindLabel=kind=>t(kind==='again'?'home.short.review':`home.today.kind.${kind}`);
 const list=el('ol','home-today-list');
 // 상한 날(§20-3): 복습 칸 자리에 상한 문장 한 줄 — 줄이 아니라 단추가 열지 않는다. 복습 칸에 줄(하던 복습)이 서면 그 칸에 두지 않는다 —
 // 하던 것은 건너뛰지 않고(§20-8), 학생이 연 일은 상한이 막지 않는다(§20-3 · 엔진급 끝 판 F4).
 if(today.capped&&today.cappedText&&today.items.length&&!today.items.some(row=>row.kind==='again')){const quiet=el('li','home-today-row home-today-quiet');quiet.dataset.kind='again';quiet.append(el('span','home-today-kind',kindLabel('again')),el('span','home-today-copy',today.cappedText));list.append(quiet);}
 for(const row of today.items){
  const item=el('li','home-today-row');item.dataset.kind=row.kind;if(row.opened)item.dataset.opened='true';
  const copy=el('span','home-today-copy');copy.append(el('strong','',planLabel(row.open)||row.title),el('small','',row.why.text));
  item.append(el('span','home-today-kind',kindLabel(row.kind)),copy);
  if(Number.isFinite(row.minutes))item.append(el('span','home-today-time',t('goal.minutes.n',{n:row.minutes})));
  // 이미 연 칸(§20-8): 연 사실만 말한다 — 「했어요」는 쓰지 않는다.
  if(row.opened)item.append(el('span','home-today-opened',t('home.today.opened')));
  list.append(item);
 }
 const parts=list.children.length?[list]:[];
 if(!today.items.length){const code=today.empty?.code||'checking',copy=today.empty?.text||(EMPTY_TEXT[code]?t(EMPTY_TEXT[code]):'');if(copy)parts.push(el('p','home-today-empty',copy));}
 box.setAttribute('aria-label',t('home.today.label'));box.dataset.state=today.state;
 box.replaceChildren(...parts);
}
function updateStudy(plan){
 if(learningHold.study(plan))return;
 const next=plan?.selected,reason=$('#study-reason');
 todayNow=plan?.today||null;renderToday(todayNow);paintReviewCount();
 const step=next?null:emptyStep(todayNow),button=$('#life-next-button');
 button.dataset.view=step==='packs'?'packs':plan&&!next&&!step?'study':'learn';
 // 확인 중 잠금은 새 길이 건 것만 푼다 — 지금 판에서는 updateLearning이 정한 값(진도를 불러오는 중) 그대로다.
 if(step==='checking'){button.disabled=true;button.dataset.checking='true';}
 else if(button.dataset.checking){delete button.dataset.checking;button.disabled=learningData.summary?.status?.phase==='loading';}
 // 새 길(§20-4)에서 줄이 있으면 이유는 엔진이 화면 언어로 지은 그 줄의 문장이다 — 한국어 문장 표로 다시 찾지 않는다(4c 영어 · 몽골어 캡처에서 잼:
 // 이름에 한글이 든 영어 문장을 표에서 못 찾아 경고를 냈다). 줄이 없는 날의 조건 문장(한국어)과 지금 판의 이유는 지금처럼 옮긴다.
 if(reason)reason.textContent=plan?.today&&next?(plan.reason||''):tMessage(plan?.reason||'');
 // 「이번 주 계획」 단추(10-20, 시험을 고른 사람에게만): 이번 주에 한 연습 / 계획한 횟수. 못 한 것을 빨갛게 세지 않는다.
 const planButton=$('#study-plan-button'),week=plan?.examPlan;
 if(planButton){planButton.hidden=!week;if(week){const areas=week.areas||[];planButton.textContent=t('plan.week.home',{done:areas.reduce((n,row)=>n+Math.min(row.done,row.planned),0),total:areas.reduce((n,row)=>n+row.planned,0)});}}
 if(learningData.summary)homeTutor?.update({...learningData.summary,education:plan},learningData.details);
 if(!next){
  if(step){const title=t(STEP_TITLE[step]);$('#life-next-title').textContent=title;$('#life-next-kicker').textContent=t('home.next.kicker');button.setAttribute('aria-label',title);}
  else if(plan){$('#life-next-title').textContent=t('home.study.find');$('#life-next-kicker').textContent=t('home.study.check');$('#life-next-button').setAttribute('aria-label',t('home.study.checkLabel'));}
  return;
 }
 $('#life-next-title').textContent=planLabel(next)||t('home.study.mine');
 $('#life-next-kicker').textContent=t(plan.resume?'home.next.resume':next.route==='review'?'home.study.review':'home.study.suggested');
 $('#life-next-button').setAttribute('aria-label',t('home.study.label',{label:planLabel(next)}));
}
// 해금에 쓰는 기록: 생활 진도 + 앱 껍데기가 넘긴 실력 기록(게시판 해독). 못 읽으면 거짓(잠김).
function playRecordNow(){let near=false;try{near=playLevel?.()===true;}catch{near=false;}return playRecord(learningData,{topik2Near:near});}
const lockText=state=>state.lockOnly?t(state.where):t('play.locked',{where:t(state.where)});
function showPlay(){
 const more=host?`<section class="play-more" aria-label="${t('play.more')}"><p class="eyebrow">${t('play.more')}</p><button data-world="play"><img src="${asset('assets/world-felt/sentence.webp')}" alt=""><span><strong>${t('play.first.title')}</strong><small>${t('play.first.detail')}</small></span></button><button data-world="town"><img src="${asset('assets/world-felt/town.webp')}" alt=""><span><strong>${t('play.town.title')}</strong><small>${t('play.town.detail')}</small></span></button><button data-world="songs"><img src="${asset('assets/world-felt/songs.webp')}" alt=""><span><strong>${t('play.songs.title')}</strong><small>${t('play.songs.detail')}</small></span></button></section>`:'';
 // 해금 표(play-unlocks.mjs) + 학생 기록: 열린 놀이는 그대로, 잠긴 놀이는 이름과 「이야기에서 열려요 — 여는 자리」 한 줄(누르면 같은 말을 알린다).
 // 표로 잠겼던 놀이가 열린 뒤 처음 볼 때 한 번만 「새로 열림」(자물쇠가 열리고 흑백 → 색 · 빛 한 번 — home.css). 본 것은 계정마다 이 기기에 남긴다.
 const record=playRecordNow(),seen=seenPlays(),fresh=[];
 openPanel(t('play.title'),`<div class="play-list">${playOrder(Object.keys(games),record).map(id=>[id,games[id]]).map(([id,g],i)=>{const state=playState(id,record,seen),lock=state.open?'':lockText(state);const isNew=!lock&&PLAY_UNLOCKS[id]&&seen&&!seen.includes(id);if(isNew)fresh.push(id);return `<button data-game="${id}"${lock?` data-locked="" aria-disabled="true" aria-label="${g.title}. ${lock}"`:''}${isNew?' data-new=""':''}><span class="play-art w-print"><img src="${asset(`assets/${g.image}`)}" alt=""></span>${isNew?'<span class="play-sheen" aria-hidden="true"></span>':''}<span class="play-copy"><small class="play-label">${String(i+1).padStart(2,'0')}<span class="play-label-en"> · ${g.label}</span></small><strong>${g.title}</strong><small>${isNew?`<span class="play-new">${t('play.new')}</span> `:''}${lock?`<span class="play-lock">${lock}</span>`:g.detail}</small></span><span class="arrow" aria-hidden="true">↗</span></button>`;}).join('')}</div><p class="panel-note">${t('play.note')}</p>${more}`,{eyebrow:'PLAY',nav:'play',paper:true});
 if(fresh.length)markPlaysSeen([...seen,...fresh]);
}
/** 「새로 열림」을 이미 본 놀이(계정마다). 저장소를 못 쓰면 null — 그때는 「새로 열림」을 띄우지 않는다(열 때마다 되풀이되지 않게). */
function seenPlays(){try{const raw=localStorage.getItem(`synk.world.play-seen.${accountOwner}`);const list=raw?JSON.parse(raw):[];return Array.isArray(list)?list.filter(x=>typeof x==='string'):[];}catch{return null;}}
function markPlaysSeen(list){try{localStorage.setItem(`synk.world.play-seen.${accountOwner}`,JSON.stringify([...new Set(list)]));}catch{}}
function showWardrobe(){if(callHost('wardrobe'))return;openPanel(t('wardrobe.title'),`<span class="panel-print w-print"><img src="${asset('assets/world-felt/wardrobe.webp')}" alt="${t('wardrobe.alt')}"></span><p class="panel-description">${t('wardrobe.lead')}</p><div class="panel-actions"><a class="felt-button" href="${asset('../mobile.html?wardrobe=1&opening=off')}">${t('wardrobe.open')} <span aria-hidden="true">↗</span></a></div><p class="panel-note">${t('wardrobe.note')}</p>`,{eyebrow:'MY WARDROBE',nav:'wardrobe'});}
function showMe(){if(callHost('profile'))return;openPanel(t('home.myAccount'),`<span class="panel-print w-print"><img src="${asset('assets/world-felt/account.webp')}" alt="${t('me.alt')}"></span><p class="panel-description">${t('me.guest')}</p><div class="panel-actions"><a class="felt-button" href="${asset('../mobile.html?opening=off')}">${t('home.account.connect')} <span aria-hidden="true">↗</span></a><button class="quiet-button" data-close>${t('me.later')}</button></div>`,{eyebrow:'ACCOUNT',nav:'me'});}
function prefRows(){
 // 진동은 지원하는 기기에서만 보인다(PC 브라우저에는 없다). 아이폰은 vibrate가 없어도 스위치 진동(iOS 18)으로 울린다.
 return Object.keys(PREF_LABELS).filter(name=>name!=='haptic'||hapticAvailable()).map(name=>`<label class="settings-row"><span><strong>${t(`pref.${name}.title`)}</strong><small>${t(`pref.${name}.note`)}</small></span><input type="checkbox" data-pref="${name}" ${getPref(name)?'checked':''}></label>`).join('');
}
// SYNK 앱끼리 함께 쓰기를 켜고 끄는 줄(synk-world-app/world-me.js). 다른 앱에서 아직 답하지 않으셨으면 보이지 않는다.
function shareRow(){
 const me=window.__synkWorldMe?.me,on=me?.sharing()??null;if(on===null)return '';
 const say=me.words(currentLang());
 return `<section class="settings-group"><label class="settings-row"><span><strong>${say.name}</strong><small>${on?say.on:say.off}</small></span><input type="checkbox" data-me-share ${on?'checked':''}></label></section>`;
}
function showSettings(){openPanel(t('settings.title'),`${langSettingsMarkup()}<fieldset class="orientation-settings"><legend>${t('settings.orientation')}</legend><div class="orientation-options">${['auto','portrait','landscape'].map(value=>`<label><input type="radio" name="orientation" value="${value}" ${displayPreference===value?'checked':''}><span>${t(`settings.orientation.${value}`)}</span></label>`).join('')}</div><p id="orientation-status" class="orientation-help" role="status"></p></fieldset><section class="settings-group" aria-label="${t('settings.soundGroup')}"><p class="eyebrow">SOUND · MOTION</p>${prefRows()}<label class="settings-row"><span><strong>${t('settings.reduceMotion')}</strong><small>${t('settings.reduceMotion.note')}</small></span><input id="reduce-motion" type="checkbox" ${manualReduced||reduced.matches?'checked':''} ${reduced.matches?'disabled':''}></label></section>${shareRow()}${reduced.matches?`<p class="panel-note">${t('settings.deviceMotion')}</p>`:''}<div class="panel-actions">${host?`<button class="felt-button" data-replay-opening>${t('settings.replayOpening')} <span aria-hidden="true">↗</span></button>`:`<a class="felt-button" href="${asset('index.html')}">${t('settings.replayOpening')} <span aria-hidden="true">↗</span></a>`}${host?`<button class="quiet-button" data-home-host="about">${t('settings.about')}</button>`:''}</div>`,{eyebrow:'SETTINGS',type:'settings'});syncLayout();}
function showTutorSettings(){
 showSettings();
 const button=document.createElement('button');button.className='felt-button';
 button.textContent=tutorUI.choice()?t('settings.tutorChange',{name:t(`tutor.name.${tutorUI.choice().id}`)}):t('settings.tutorChoose');
 button.dataset.tutorOpen='';button.addEventListener('click',()=>home.chooseTutor());
 content.querySelector('.panel-actions').prepend(button);
 if(education){const study=document.createElement('button');study.className='plain-button';study.textContent=t('settings.study');study.addEventListener('click',()=>education.open());content.querySelector('.panel-actions').prepend(study);}
 // 학습 알림(app-shell이 붙이는 world-reminder-device.mjs): 켜기·끄기·횟수·시간. 혼자 여는 홈에는 없다.
 if(reminders){content.querySelector('.panel-actions')?.insertAdjacentHTML('beforebegin',reminders.settingsMarkup());reminders.bindSettings(content);}
}
// 설정의 「화면 언어」: 바로 바꾸고(이 기기), 계정이면 계정 기록에도 둔다. 바뀐 언어로 설정 시트를 다시 그린다.
async function chooseLanguage(lang){
 if(!setLang(lang))return;
 let message=t('lang.changed');
 try{const result=await host?.selectLanguage?.(lang);if(result?.mode==='account')message=t(result.saved?'lang.savedAccount':'lang.savePending');}
 catch(error){console.warn('Language save failed',error);}
 toast(message);
}
document.addEventListener('click',event=>{
 if(event.defaultPrevented)return;
 const button=event.target.closest('[data-view],[data-game],[data-close],[data-world],[data-replay-opening],[data-home-host]');if(!button)return;
 if(button.dataset.game){event.preventDefault();openGame(button.dataset.game);return;}
 if(button.hasAttribute('data-replay-opening')){closePanel();callHost('replayOpening');return;}
 if(button.dataset.homeHost){callHost(button.dataset.homeHost);return;}
 if(button.dataset.world){if(['play','town','songs'].includes(button.dataset.world))callHost(button.dataset.world,button);return;}
 if(button.hasAttribute('data-close')){closePanel();return;}
 const view=button.dataset.view;if(['learn','packs','review','stories','cafe','study','position','plan'].includes(view)){void callLearning(view);return;}if(view==='play')showPlay();else if(view==='wardrobe')showWardrobe();else if(view==='me')showMe();else{const closing=panel.open;if(closing)closePanel();if(place==='room')void go('town',{user:true,sound:closing?'':'close'});window.scrollTo({top:0,behavior:manualReduced||reduced.matches?'instant':'smooth'});}
});
content.addEventListener('change',event=>{const pref=event.target.dataset?.pref,shared=window.__synkWorldMe?.me;if(pref){setPref(pref,event.target.checked);if(pref==='sound'){shared?.pick('sound',event.target.checked);if(event.target.checked)play('select');}return;}if(event.target.matches('[data-me-share]')){const on=event.target.checked;shared.share(on);event.target.closest('label').querySelector('small').textContent=shared.words(currentLang())[on?'on':'off'];return;}if(event.target.name==='world-lang'){void chooseLanguage(event.target.value);return;}if(event.target.name==='orientation')chooseOrientation(event.target.value);if(event.target.id==='reduce-motion'){manualReduced=event.target.checked;try{localStorage.setItem('synk.world.maru.reduced',String(manualReduced));}catch{}shared?.pick('motion',manualReduced?'reduced':'full');syncScene();}});
document.querySelector('[data-orientation-auto]').addEventListener('click',()=>chooseOrientation('auto'));
$('.room-back').addEventListener('click',()=>{void go('town',{user:true,focus:true,sound:'close'});});
$('#panel-close').addEventListener('click',closePanel);panel.addEventListener('cancel',event=>{event.preventDefault();closePanel();});panel.addEventListener('click',event=>{if(event.target===panel){const r=panel.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)closePanel();}});
panel.addEventListener('close',()=>{if(!panel.open&&(content.childElementCount||panelResource))closePanel();});
panel.addEventListener('close',()=>queueMicrotask(()=>{
 if(window.__SYNK_WORLD_CONNECTED__||panel.open||entryPhase!=='choosing'||tutorUI?.metrics().active)return;
 if(tutorUI?.choice()){sceneActive=true;setEntryState({phase:'ready'});}else location.assign(asset('index.html'));
}));
$('#settings-open').addEventListener('click',showTutorSettings);window.addEventListener('pagehide',event=>{living.setActive(false);if(!event.persisted){disposePanelContent();living.dispose();memory.dispose();homeTutor?.dispose();}});
window.addEventListener('pageshow',syncLayout);
function toast(message){
 const notice=$('#home-toast');clearTimeout(toastTimer);
 // A dialog's top layer covers ordinary fixed elements, so keep its status
 // message inside the open dialog without replacing any panel content.
 (panel.open&&!panel.classList.contains('is-closing')?panel:document.body).append(notice);
 // 다른 모듈이 한국어로 만든 알림 문장은 표(msg.*)에 있으면 화면 언어로 바꿔 보인다.
 notice.textContent=tMessage(String(message||''));notice.hidden=false;
 toastTimer=setTimeout(()=>{notice.hidden=true;},3800);
}
function updateAccount({snapshot=null,status='welcome',pending=false,busy=false,operating=false}={}){
 const nextOwner=snapshot?.accountId||'guest';
 if(accountOwner!==nextOwner){accountOwner=nextOwner;if(learningData.summary?.owner!==nextOwner)learningData={};if(panelKind==='memory')closePanel();void memory.update({owner:accountOwner,...learningData});}
 tutorUI.setOwner(snapshot?.accountId||'guest');
 homeTutor?.refresh();
 lastAccount={snapshot,status,pending,busy,operating};
 const label=t(busy?(snapshot?'home.account.saving':'home.account.checking'):status==='loading'?'home.account.checking':status==='offline'?'home.account.offline':status==='conflict'?'home.account.conflict':pending?'home.account.pending':snapshot?(operating?'home.account.connected':'home.account.test'):'home.account.connect');
 $('#home-account-status').textContent=label;
 $('.profile-control').dataset.state=status;
 $('.profile-control').setAttribute('aria-label',t('home.profileOpenWith',{label}));
}
// 화면 언어가 바뀌면 고정 글(data-i18n)과 JS가 그린 홈의 글을 다시 채운다. 열려 있던 설정은 새 언어로 다시 그린다.
function applyLanguage(){
 translateTree(document);
 setTitle(place);renderHeading();syncLayout();
 if(lastAccount)updateAccount(lastAccount);else{$('#home-account-status').textContent=t('home.account.checking');}
 if(entryPhase!=='ready')setEntryState({phase:entryPhase});
 homeTutor?.refresh();
 if(learningData.summary)updateLearning(learningData.summary,learningData.details);
 queueMicrotask(()=>education?.refresh());
 if(panel.open&&panelKind==='settings')showTutorSettings();
}
onLang(applyLanguage);
export const home={
 isMaru:true,
 state:{get reduced(){return manualReduced||reduced.matches;},get slots(){return {...equipment.slots};},get dyes(){return {...equipment.dyes};}},
 showPanel:openPanel,closePanel,openPanel:()=>panelKind,toast,
 attachPanelResource(resource){if(resource===panelResource)return;const previous=panelResource;panelResource=resource;try{previous?.dispose?.();}catch(error){console.warn('Panel cleanup failed',error);}},
 setSceneActive(active){sceneActive=Boolean(active);syncScene();},setSceneTime,setEntryState,
 setEquipment(slots={},dyes={}){equipment={slots:{...slots},dyes:{...dyes}};living.setEquipment(equipment.slots,equipment.dyes);},
 connectHost(callbacks){host=callbacks||null;document.documentElement.dataset.connected=String(Boolean(host));},
 // 게임·레슨 결과의 「우리 동네로」: 방에 있었으면 문이 맞물리며 동네가 된다. 시트를 닫는 소리가 났으면 문 소리는 더하지 않는다.
 place:()=>place,goTown:()=>{const closing=panel.open;if(closing)closePanel();return go('town',{sound:closing?'':'close'});},
 updateAccount,updateLearning,updateStudy,holdLearning,
 // 활동 이름표(화면 언어) — 배우기 허브의 새 길 포스터가 홈과 같은 이름을 쓴다(4-3 — 단계4_계획 §20-8).
 planLabel:next=>planLabel(next),
 // 사진은 3D 방에서 찍는다. 동네에서 부르면 문 열림 없이 바로 방으로 들어간다(capture는 방이 다 불러질 때까지 기다린다).
 photo:()=>{if(place!=='room'||trip)void go('room',{instant:true});return photo();},
 connectEducation(value){education=value;},connectPlayLevel(value){playLevel=value;},connectReminders(value){reminders=value;},openLearningGame:launchGame,
 hangulReading,setHangulReading,startLifeLesson,firstRun:()=>({order:[...firstRun.order],active:firstRun.active()}),
 scene:()=>living.metrics(),memory:()=>memory.snapshot(),town:()=>({place,moving:trip?.to||null,...town.metrics()}),enterRoom:()=>go('room'),leaveRoom:()=>go('town'),
 showPlay:()=>showPlay(),showSettings:()=>showSettings(),
 startTutorial:()=>openTutor(),chooseTutor:()=>openTutor({force:true}),ensureTutor:then=>openTutor({then}),tutor:()=>tutorUI.metrics(),homeTutor:()=>homeTutor?.metrics(),
 applyTutorChoice:(id,owner)=>tutorUI.applyChoice(id,owner),refreshTutorStatus:()=>tutorUI.refreshStatus()
};
// 캠퍼스 판 놀이에는 게임 곁 튜터(마스코트 사진 · 말풍선 · 조작 연습)를 붙이지 않는다(앱에서 마스코트를 뺀다, 설계 11-1). 주문 폭주처럼 안내표가 없는 놀이는 원래 안 붙는다.
const CAMPUS_NO_TUTOR=new Set(['rhythm']);
home.mountGameTutor=(game,{frame=null,practiceEnabled=true,presentation=education?.presentation?.()||null}={})=>{
 if(CAMPUS_NO_TUTOR.has(game))return null;
 const companion=createGameTutor({tutorId:tutorUI.choice()?.id,game,container:content,frame,reduced:()=>home.state.reduced,owner:tutorUI.metrics().owner,onExit:closePanel,practiceEnabled,presentation});
 if(!companion)return null;
 window.__synkGameTutor=companion;
 return {...companion,dispose(){companion.dispose();if(window.__synkGameTutor===companion)delete window.__synkGameTutor;}};
};
home.mountLifeTutor=options=>createLifeTutor({...options,tutorId:tutorUI.choice()?.id,container:content,reduced:()=>home.state.reduced});
tutorUI=createTutorOnboarding({home,asset,commitChoice:(id,owner)=>host?.selectTutor?host.selectTutor(id,owner):null,getChoiceStatus:owner=>host?.tutorStatus?.(owner),onChoice:tutor=>{
 const profile=$('.profile-portrait img');
 profile.src=profilePhoto(tutor?.id);
 renderHeading(tutor);
 living.setTutor(tutor?.id||null);
 homeTutor?.refresh();
}});
// 첫 실행 단계(first-run.mjs): 언어 고르기는 고른 화면 언어가 없을 때만(계정이면 고른 언어를 계정 기록에도 둔다),
// 한글 질문은 답이 없을 때만, 튜터 고르기는 고른 튜터가 없을 때만 연다.
firstRun=createFirstRun({steps:{
 language:createLangStep({home,onChoose:lang=>host?.selectLanguage?.(lang)}),
 hangul:createHangulStep({home,asset,read:hangulReading,save:answer=>setHangulReading(answer,'question')}),
 tutor:{needed:()=>!tutorUI.choice(),open:then=>tutorUI.open({then})}
}});
bindPress(document,'#world-panel.tutor-panel :is(.first-hangul-choices>button,.first-hangul-word)');
homeTutor=createHomeTutor({container:$('#home-tutor'),getTutor:()=>tutorUI.metrics(),learn:command=>callLearning(command),choose:()=>home.chooseTutor(),profile:showMe,reduced:()=>home.state.reduced});
homeTutor.refresh();
const initialTutor=tutorUI.choice();
if(initialTutor){$('.profile-portrait img').src=profilePhoto(initialTutor.id);renderHeading(initialTutor);living.setTutor(initialTutor.id);}
window.__synkHome=home;
// 단추를 누를 때의 짧은 소리(효과음 스위치를 따른다). 시트 안 단추도 문서 하나로 묶인다.
bindTaps(document);
// 10-17 단추 젤리: 알약·선택지·아래 탭을 누르면 쏙 들어갔다가 놓으면 통 튀어나온다(튜터 고르기·동네 이름표는 각자 묶는다).
bindPress(document,':is(.felt-button,.quiet-button,.world-nav button,.life-choice,.game-tutor-help,.life-tutor-help,.home-tutor-action,.home-tutor-choose,.home-tutor-practice,.play-list>button,.life-row,.close-button):not(#world-panel.tutor-panel *)');
export default home;
// 고정 글과, 진도를 받기 전까지 보이는 자리 글을 지금 화면 언어로(한국어면 원문 그대로).
// 장소 제목은 JS가 쓰는 자리라 여기서 함께 쓴다 — 언어를 고른 뒤 다시 열면 제목만 한국어로 남았다(11-08 프론트 검수).
translateTree(document);setTitle(place);
if(!learningData.summary){
 $('#life-next-kicker').textContent=t('home.next.kicker');$('#life-next-title').textContent=t('home.next.title');$('#life-progress-caption').textContent=t('home.caption.default');
 $('#life-review-count').textContent=t('home.short.schedule');$('#life-next-button').setAttribute('aria-label',t('home.next.label'));
}
if(!lastAccount)$('#home-account-status').textContent=t('home.account.checking');
syncLayout();
setEntryState({phase:'restoring'});
if(!window.__SYNK_WORLD_CONNECTED__)void callLearning('initialize').then(()=>{
 const ready=()=>{sceneActive=true;setEntryState({phase:'ready'});if(new URLSearchParams(location.search).get('cafe')==='1')learningUI?.cafe();};
 if(initialTutor&&new URLSearchParams(location.search).get('tutor')!=='choose')ready();
 else{setEntryState({phase:'choosing'});void openTutor({force:!!initialTutor,then:ready});}
});

function sceneAction(id){
 if(id==='book')void callLearning('learn');
 else if(id==='cafe')void callLearning('cafe');
 else if(id==='town'){if(!callHost('town'))showPlay();}
 else if(id==='wardrobe')showWardrobe();
 else if(id==='memory')showMemory();
 else if(id==='photo')void photo();
}
function showMemory(){
 const data=memory.snapshot();
 openPanel('기억 액자','<section class="memory-detail"><small class="memory-date"></small><h3 class="memory-expression"></h3><p class="memory-note"></p><img class="memory-photo" alt="내 앨범에 저장한 사진" hidden><p class="memory-photo-label"></p><div class="panel-actions"><button class="felt-button" data-memory-review>오늘 배운 표현 보기</button><button class="quiet-button" data-memory-photo>방 사진 찍기</button><button class="quiet-button" data-view="wardrobe">앨범 열기</button></div></section>',{type:'memory',eyebrow:'MEMORY'});
 content.querySelector('.memory-date').textContent=data.date||'아직 기록이 없어요';
 content.querySelector('.memory-expression').textContent=data.text||'오늘 배운 표현이 아직 없어요';
 content.querySelector('.memory-note').textContent=data.text?data.label:'레슨을 하나 끝내면 배운 표현이 여기에 걸려요.';
 const img=content.querySelector('.memory-photo');if(data.photoUrl){img.src=data.photoUrl;img.hidden=false;}
 content.querySelector('.memory-photo-label').textContent=data.photoUrl?`${data.photoDate} · ${data.photoLabel} · ${data.photoMode==='session'?'이 창에 임시 보관':'이 기기에 보관'}`:'';
 content.querySelector('[data-memory-review]').addEventListener('click',()=>{closePanel();homeTutor.openRecap();});
 content.querySelector('[data-memory-photo]').addEventListener('click',()=>{closePanel();void photo();});
}
async function photo(){
 if(photoBusy)return;
 if(accountOwner==='guest'){showMe();return;}
 photoBusy=true;const owner=accountOwner,navigation=panelEpoch,look=structuredClone(equipment),album=createWardrobeAlbum({accountId:owner});
 try{
  const raw=await living.capture(),dimensions=living.metrics().scene?.drawingBuffer||{};if(owner!==accountOwner)return;
  const blob=await (await fetch(raw)).blob();if(owner!==accountOwner)return;
  const result=await album.add(blob,{slots:look.slots,dyes:look.dyes,caption:'친구들과 나의 방',preview:false,createdAt:Date.now(),filename:'My-Seoul-Drama-room.png',width:dimensions.width,height:dimensions.height,format:dimensions.width===dimensions.height?'square':'portrait'});
  if(owner!==accountOwner)return;
  if(!result.ok)throw Error(result.message||'사진을 보관하지 못했어요.');
  await memory.refresh();if(owner!==accountOwner)return;if(navigation===panelEpoch)showMemory();toast(result.mode==='session'?'사진을 이 창에 잠시 보관했어요. 옷장 앨범에서 PNG로 저장해 주세요.':'사진을 앨범과 홈 액자에 남겼어요.');
 }catch(error){if(owner===accountOwner)toast(error.message||'사진을 찍지 못했어요. 잠시 뒤 다시 시도해 주세요.');}
 finally{album.close();photoBusy=false;}
}
