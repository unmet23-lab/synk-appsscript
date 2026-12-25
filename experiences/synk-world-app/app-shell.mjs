import {WorldClient} from './world-client.mjs';
import {clearMonthAnswer} from './world-month-answer.mjs';
import {mountEnrollment} from './enrollment.mjs';
import {mountClassroomLessons} from './classroom-lessons.mjs';
import {mountClassroomHomework,homeworkWeek} from './classroom-homework.mjs';
import {createWorldAccount,loadWorldConfig,createLifeProgressPort,createLocalWorldLearningHost,worldLearning,createWorldLearningPlan,GUEST_TRIAL_GAMES,createGuestTrials,createGuestTrialPlayHost,createDeviceRecordsOffer,noteDeviceSignOut,noteDeviceAccount,worldPosition,worldTownCheck,mountCourseWritingEntry} from './world-account.bundle.mjs';
import {createWorldEducation} from './world-learning-ui.mjs';
import {PACKS,LESSONS} from './life-content.mjs';
import {createLifeProgress} from './life-progress.mjs';
import {restoreTutorSelection,commitTutorSelection,tutorSelectionStatus,createWorldEntryGate} from './tutor-selection-sync.mjs';
import {createLifeExperience} from './life-ui.mjs';
import {createWritingPractice,writingRow,loadWritingBank,writingReady,writingCandidates,readWritingSummary} from './world-writing-practice.mjs';
import {createWorldReminders,createTrailTimes} from './world-reminder-device.mjs';
import {createWorldPush} from './world-push.mjs';
import {createTownWorldHost} from './world-town-client.mjs';
import {openCampusCafe,createCafeSync,cafeSaving,cafeTimes,clearCafeTimes,followAppLang} from './world-campus-cafe.mjs';
import {createFullMockSync,fullMockDevice,listPending as fullMockPending,openFullMockSheet} from './world-full-mock.mjs';
import {createLifeSession,sheetResource} from './world-session.mjs';
import {WARDROBE_ITEMS} from '../synk-world-home/wardrobe-catalog.mjs';
import {createWorkbenchStorage,thumbnailKey,wardrobeThumbnailCache} from '../synk-world-home/wardrobe-workbench.mjs';
// 효과음·연출 스위치(리드 모듈). 앱의 첫 놀이 함수 이름 play와 겹치지 않게 playSound로 받는다.
import {play as playSound,getPref} from '../brand-opening/world-sound.mjs'
import {profilePhoto,welcomePhoto} from '../brand-opening/tutor-photos.mjs';
// 화면 언어(10-19 1판): 계정 연결·로그인 안내·저장 확인·오류는 고른 언어로. 첫 문장 놀이·타운·노래 화면은 2판까지 한국어다.
import {t,tMessage,currentLang,setLang,onLang,deviceLang,hasString,situationName,meText} from '../brand-opening/world-lang.mjs';
import {restoreDisplayLanguage,commitDisplayLanguage} from './display-language-sync.mjs';
import {createSeoulEntry,seoulText,photoView,GUEST_ARRIVAL_KEY} from './seoul-entry.mjs';
import {createFrontEntry} from './world-front-entry.mjs';
import {createSchoolEntry,readKeep4Mark,KEEP4_PENDING} from './world-school-entry.mjs';
import {ep2Open,ep3Open,ep4Open,ep5Open,ep6Open,ep7Open,ep8Open,createGuestSeason1} from './season1-store.mjs';
import {createSeason1Host} from './season1-host.mjs';
import {sendWorldAction} from './world-core-action.mjs';
import {LEARN_SOON,installLearnSoon} from './world-learn-soon.mjs';
const $=s=>document.querySelector(s);
// pagehide closes this capability object; a restored document must reverify it.
// 첫 await보다 먼저 듣는다: 입장(세션 복원·학습 준비·오프닝)이 끝나기 전에 떠났다가 돌아온 문서도 다시 불러야 한다(10-19).
window.addEventListener('pageshow',event=>{if(event.persisted)location.reload();});
// world-bootstrap.js 하나를 놓친 판: 설정은 문서 안에 있으므로 여기서 읽어 그대로 잇는다.
if(!window.__SYNK_WORLD_CONFIG__){const node=document.getElementById('synk-world-config');if(node){window.__SYNK_WORLD_CONNECTED__=true;window.__SYNK_WORLD_CONFIG__=JSON.parse(node.textContent);}}
const connection=await loadWorldConfig();
const operating=connection.mode==='account';
// 학습자 응답(WORLD 학습자 응답 설계 §6): 설정값 worldFeedback이 켜졌을 때만 연습 끝 화면의 「이번 연습 어땠어요?」와 「내 계정」의 응답 목록이 있다(기본 꺼짐).
const responsesOn=connection.features?.worldFeedback===true;
// Atlas(재설계 단계 4 · 신판 한 길, 12-04): 계정 · 손님 · 게임의 학습은 모두 새 엔진(/atlas/loader.mjs) 한 길이다. 입구는 world-atlas-next.mjs다.
// 새 길을 열지 못하면 다른 엔진으로 넘어가지 않고 그 자리에서 알린다(learningClosed).
const pcWindow=()=>operating&&account?.supportsSpeaking===false;
// 맞춤 앞면(world-front-entry.mjs)은 새 길 계획에 다시 이을 때까지 모두에게 쉰다.
const frontNewEngine=()=>true;
// 지금 새 길을 열지 못한 까닭의 안내 글 — 열었거나 아직 정하는 중이면 null이다. PC 앱 창에 학습 기록을 잇는 다리가 없으면(TRAIL_NOT_READY) 휴대폰 ·
// 브라우저로 이끌고, 그 밖에는 잠시 뒤 다시 열어 달라고 한다. 같은 코드가 브라우저에서도 날 수 있어 PC 창인지 함께 본다.
const learningClosed=(code=life.atlasNext?.failure?.()?.code)=>{if(!code)return null;const pc=pcWindow()&&code==='TRAIL_NOT_READY';return {code,pc,title:t(pc?'learning.pc.title':'msg.hostOpenFailed'),body:pc?t('learning.pc.body'):''};};
// 새 길 입구와 엔진을 미리 받는다(B 전 묶음 15 뿌리 · 22 방향 1). 전에는 복원 뒤 생활 기록을 세울 때(mountLifeLearning → lazyAtlasNext) 처음 받아,
// 첫 화면의 「기록 확인 중」과 시작 단추가 이 받기까지 기다렸다. 같은 주소의 import라 lazyAtlasNext와 입구의 entry()가 같은 모듈을 쓰고, 엔진은 로더의
// SynkAtlas.load()가 한 약속으로 묶는다(입구의 warmEngine — 못 받으면 다음에 다시). 한 문서에 한 번만 받고, 실패는 여기서 삼킨다(쓰는 곳이 제 받기에서
// 알린다). 입구 모듈을 부르는 곳은 atlasEntryModule 하나다.
// 받는 때는 첫 복원이 끝난 바로 뒤다(생활 기록을 세우는 계정 읽기 · 놀이 준비와 나란히).
const atlasEntryModule=()=>import('./world-atlas-next.mjs');
let atlasWarm=null;
const warmAtlas=()=>{atlasWarm??=atlasEntryModule().then(module=>module.warmEngine?.()).catch(()=>{});};
// 받기는 한 번(동시에 불러도 같은 약속), 받는 사이에 닫히면 받은 것을 바로 닫는다 — 주인이 바뀌어 생활 기록을 버릴 때(keep) 떠난 주인의
// 새 길 코치 · 호스트가 남지 않게(11-12 화면 검수 A6). 받기가 실패하면 다음에 다시 받는다. 첫 실패는 계기에 한 번 남긴다(load · ENTRY_IMPORT).
// 크롬과 웹킷은 실패한 모듈 주소를 같은 문서에서 다시 받는다(12-04 확인).
// 계정 길(단계 4 ④ — 단계4_계획 §18-2 · §18-5): 운영은 계정을 다시 읽는 world-account의 prepareAtlasTrail, 리허설은 리허설 서버의 trail
// (rehearsal-trail.mjs — WorldClient와 같은 세션 머리말). 판 정하기 · 옮기기 물음 · 로그아웃 표지는 입구(world-atlas-next.mjs)가 한다.
function lazyAtlasNext(owner){
 // missed: 입구 모듈을 못 받아 면(생활 판정 · 짧은 연습)에 코치를 주지 못했다 — 다음에 받으면 다시 열 수 있다고 알린다(입구는 제가 서기 전의 일을
 // 몰라 알리지 않는다 — 합친 끝 판 F9). early: 받기 전의 계기(50개까지 — 입구가 서면 흘려보낸다).
 let made=null,loading=null,disposed=false,missed=false,entryFailed=false;const reopeners=new Set(),gameMisses=new Set(),early=[];
 // 리허설 나르개의 401은 그 나르개를 만든 로그인의 세대에서만 로그인으로 보낸다 — 로그아웃 뒤 같은 합성 계정으로 다시 들어온 새 로그인을 앞 로그인의
 // 늦은 401이 로그인 화면으로 돌리지 않게(합친 끝 판 넘친 #26 — 계정 번호만 견주면 같은 계정의 새 세션을 못 가렸다).
 // 운영의 첫 줄 읽기는 계정 진도를 세우며 방금 읽은 계정 값을 쓴다(fresh — 아래 account 줄). 그 뒤의 읽기는 전처럼 계정을 다시 읽는다 — 판이 오름 · 동의 꺼짐을 그때 안다.
 const trailOf=m=>{if(owner==='guest')return null;if(operating){let first=true;return()=>{const fresh=first;first=false;return account.prepareAtlasTrail({fresh});};}const generation=client.generation;return m.rehearsalTrail({headers:()=>({...(client.accessToken?{Authorization:`Bearer ${client.accessToken}`}:{}),'X-Synk-Rehearsal-Tab':client.tabId}),owner:()=>client.snapshot?.accountId||'guest',onAuth:()=>{if(client.generation===generation&&(client.snapshot?.accountId||'guest')===owner)client.expire?.();}});};
 const load=()=>loading??=atlasEntryModule().then(m=>{made=m.createAtlasNext({owner,lang:currentLang,label:id=>{if(String(id).startsWith('sit-'))return situationName(id);const key=`position.skill.${id}`;return hasString(key)?t(key):null;},presentation:()=>life.education?.presentation?.()??null,trail:trailOf(m)});made.gameUnavailable?.(detail=>{for(const fn of [...gameMisses])try{fn(detail);}catch{}});made.reopened?.(detail=>{for(const fn of [...reopeners])try{fn(detail);}catch{}});if(disposed){made.dispose();return made;}for(const [kind,outcome] of early.splice(0))try{made.note(kind,outcome);}catch{}if(missed){missed=false;for(const fn of [...reopeners])try{fn({reason:'loaded'});}catch{}}return made;},error=>{loading=null;missed=true;if(!entryFailed&&!disposed){entryFailed=true;early.push(['load',{ok:false,code:'ENTRY_IMPORT'}]);}throw error;});
 return {async practiceCoach(pool){if(disposed)return null;const entry=await load();return disposed?null:entry.practiceCoach(pool);},createPracticeNextSession:(...args)=>made.createPracticeNextSession(...args),
  // 듣기 문항인가 — 연습 화면의 풀이 다시 확인 카드의 판정과 같은 술어를 쓴다(입구의 listeningOf — 아홉째 검수 준비 · 설계 주인 11-30).
  listeningOf:item=>made.listeningOf(item),
  // 생활 화면의 코치(4-2 — 은행 world-life, 단계4_계획 §19-1 ①). 열지 못하면 null.
  async lifeCoach(){if(disposed)return null;const entry=await load();return disposed?null:entry.lifeCoach();},
  // 홈의 코치와 플래너(4-3 — 단계4_계획 §20-4). 열지 못하면 코치는 null, 엔진을 못 받으면 플래너도 null이다.
  async homeCoach(pool){if(disposed)return null;const entry=await load();return disposed?null:entry.homeCoach(pool);},
  // 시험 형식 연습의 코치(4-4d — 단계4_계획 §21-23의 1, 경험 world-mock). 열지 못하면 null.
  async mockCoach(pool){if(disposed)return null;const entry=await load();return disposed?null:entry.mockCoach(pool);},
  // 게임 틀을 열 때의 문(4-6c — 단계4_계획 §23-2). 새 길 은행이 없는 게임이거나 닫았으면 null이다.
  async gameDoor(id){if(disposed)return null;const entry=await load();return disposed?null:entry.gameDoor(id);},
  // 게임 틀을 열기 전에 새 길을 열 수 있는지 묻는다({ok} 또는 {ok:false,code}) — 새 길 은행이 없는 게임은 늘 ok다.
  async gameReady(id){let entry=null;try{entry=disposed?null:await load();}catch{return {ok:false,code:'ENTRY_IMPORT'};}return disposed||!entry?{ok:false,code:'DISPOSED'}:entry.gameReady(id);},
  // 열린 게임이 코치를 못 열었을 때(입구가 게임 이름을 알린다) — 셸이 그 판을 안내로 바꾼다. 끊는 함수를 돌려준다.
  gameUnavailable(fn){if(disposed||typeof fn!=='function')return()=>{};gameMisses.add(fn);return()=>gameMisses.delete(fn);},
  // 새 길을 열지 못한 까닭({code}) — 화면의 안내가 읽는다. 열었거나 아직 정하는 중이면 null이다.
  failure:()=>disposed?null:made?made.failure?.()??null:entryFailed?{code:'ENTRY_IMPORT'}:null,
  async homePlanner(){if(disposed)return null;const entry=await load();return disposed?null:entry.homePlanner();},
  // 열지 못했던 새 길을 다시 열 수 있을 때 — 생활 · 홈이 다시 묻는다(단계4_계획 §19-3 7). 끊는 함수를 돌려준다.
  reopened(fn){if(disposed||typeof fn!=='function')return()=>{};reopeners.add(fn);return()=>reopeners.delete(fn);},
  note:(kind,outcome)=>{if(disposed)return;if(made)made.note(kind,outcome);else if(early.length<50)early.push([kind,outcome]);},
  retired:(coach,fn)=>made&&!disposed?made.retired(coach,fn):()=>{},
  // 이 기기의 판 기록(4-4b — 단계4_계획 §21-6 가): 입구가 연 코치(홈 · 짧은 연습)의 저장소 이름으로 연다. 입구를 받기 전이거나 닫았으면 null(그 판을 세지 못할 뿐이다).
  planLog:coach=>made&&!disposed?made.planLog?.(coach)??null:null,
  // 30일째 문장의 돌아보기 읽기(4-4c 둘째 묶음 — 단계4_계획 §21-22): 입구가 연 코치의 판으로 묻는 줄. 입구를 받기 전이거나 닫았으면 null(문장 없이 그린다).
  lookbackOf:coach=>made&&!disposed?made.lookbackOf?.(coach)??null:null,
  firstAnswersOf:coach=>made&&!disposed?made.firstAnswersOf?.(coach)??null:null,
  // 판 응답 읽기(4-5 — 단계4_계획 §22-5): 입구가 연 코치의 판이 올리는 길이면 서버를 읽어 코치에 넘기고 코치의 목록을 준다. 입구를 받기 전이거나 닫았으면 null.
  readResponses:async coach=>made&&!disposed?(await made.readResponses?.(coach))??null:null,
  // 연습 기록 비우기(4-5 — 단계4_계획 §22-4): 입구의 clearPractice(한 번 더 묻기는 「나」 칸이 한다). 닫았으면 null.
  async clearPractice(options){if(disposed)return null;const entry=await load();return disposed?null:entry.clearPractice(options);},
  async guestMove(input){if(disposed)return null;const entry=await load();return disposed?null:entry.guestMove(input);},
  async noteLogout(){return made&&!disposed?made.noteLogout():false;},
  // 이 문서에서 학습 기록 설정(동의)을 바꾼 뒤 — 입구가 판을 다시 정한다(넘친 #18).
  redecide(reason){if(made&&!disposed)made.redecide(reason);},
  // 계기 — 입구를 받기 전(못 받았을 때 포함)에는 모은 계기를 입구의 health()와 같은 꼴(early)로 준다.
  health:()=>made?.health()??{early:early.map(([kind,outcome])=>({kind,...outcome}))},
  dispose(){disposed=true;reopeners.clear();gameMisses.clear();made?.dispose();}};
}
// 10-19 결정 「WORLD 손님」(공개판 설계 §2): 손님(로그인 전)에게 한글 만나기를 연다 — 진도는 그 기기에 남는다.
// 바람길·말의 리듬은 한 판씩 체험으로 연다(guest-trial.mjs, 기록·코인은 로그인 뒤). 체험을 마친 게임은 로그인부터 열고, 추천도 같은 목록을 쓴다.
const GUEST_GAMES=new Set(['hangul']);
const guestTrials=createGuestTrials({storage:(()=>{try{return localStorage;}catch{return null;}})()});
const guestGames=()=>[...GUEST_GAMES,...guestTrials.open()];
const worldUrl=path=>new URL(connection.basePath+path,location.origin).href;
// 배우기 · 놀이 판의 레슨 · 게임 단추는 「준비 중 · 2027년 2월」 안내를 띄운다(유호님 11-24). 켜고 끄는 한 줄은 world-learn-soon.mjs의 LEARN_SOON이다.
const learnSoon=installLearnSoon({lang:currentLang,art:worldUrl('brand-opening/assets/world-felt/plans.webp')});
// 자원 수명은 두 갈래다(world-session.mjs). 계정 수명 — life: 지금 주인·세대의 생활 진도 통로·진도·학습 호스트·「내 성향」 답·배우기 화면(생활·학습·알림).
// 시트 수명 — sheet: 지금 시트 하나에 딸린 자원(내 계정의 우리 반 수업·과제·반 연결, 싱크타운 호스트). 시트를 바꾸거나 닫으면 버린다(attachSheet·releaseSheet).
let client,sheet=null,writing=null,writingOwner=null;
let seoul=null,front=null,school=null,entryGate=null,worldRequested=false,sessionTask=null,sessionConfirmed=false,accountActionPending=false,entryIdentity='',entryDestinationHandled=false;
import {createDramaInvite} from './drama-invite-route.mjs';
const dramaInvite=createDramaInvite(location.search,()=>sessionStorage);
let inviteLoginShown=false;
let finishInitialRestore;const initialRestoreReady=new Promise(resolve=>{finishInitialRestore=resolve;});
// 초기 세션 복원은 로그인과 무관한 home.mjs를 기다리지 않고 여기서 시작한다(11-04). game-tutor-support.mjs는 결과 화면에서만 부른다(loadFirstSupport).
// 화면이 서기 전(shellOpen=false)의 WorldClient 변경은 화면에 잇지 않고 표시만 해 두었다가, 원래 준비 시점에 client.emit()으로 한 번 다시 알린다.
// 그 사이 pagehide면 계정을 멈추고(그 뒤 화면이 서도 생활 기록을 세우지 않는다), 준비 뒤 pagehide는 아래 기존 처리가 맡는다(중복 정리 없음).
// authBoundary: 화면이 아는 인증 경계 번호. 이 문서의 로그인·로그아웃 동작, native 계정 연결(onConnect), pagehide에서만 올린다.
// WorldClient.generation은 쓰지 않는다 — native 채택(clear→onInvalidate)·401·비활성 계정 정리처럼 복원 자신도 세대를 올리기 때문이다.
let shellOpen=false,shellMissed=false,shellHidden=false,authBoundary=0;
// 계정을 1분 안에 읽었으면 다시 읽지 않는다(12-05 — world-account verify의 fresh:true). 계정 진도를 다시 세울 때 진도 통로 · 학습 호스트 · 새 기록
// 길이 계정을 한 번만 읽고, 그 1분 안에 여는 게임은 계정을 다시 읽지 않는다. 계정 묶음이 옛 판이면(공개 직후 캐시) fresh를 모르고 전처럼 읽는다.
const account=operating?createWorldAccount({config:connection.account,onInvalidate:()=>{sessionConfirmed=false;client?.invalidate();},onConnect:restoreConnectedHome}):null;
client=new WorldClient({onChange:()=>{if(shellOpen)onClientChange();else shellMissed=true;},account});
window.addEventListener('pagehide',()=>{if(shellOpen)return;shellHidden=true;authBoundary++;account?.stop();});
// 앱 언어가 바뀌면 카페가 닫혀 있어도 카페 안에서 고른 말을 지운다(campus-cafe README 「화면 언어는 무엇을 따르나」 3).
// 계정 복원이 화면 언어를 바꿀 수 있으므로 복원을 시작하기 전에 건다.
followAppLang({onLang});
// 결과·오류를 그 자리에서 받아 둔다(미처리 거절 없음). 판단은 시도한 인증 경계로 한다(restoreCurrent).
const initialRestore=attemptRestore();
initialRestore.then(()=>warmAtlas());
// 첫 화면 모듈이나 그 아래 파일을 놓치면 <script>의 error가 오지 않으므로 직접 알린다(world-bootstrap.js가 한 번 다시 열거나 단추를 보인다).
const home=window.__synkHome||(await import(worldUrl('brand-opening/home.mjs')).catch(error=>{window.__synkWorldOpen?.miss();throw error;})).home;
window.__synkWorldOpen?.done();
// 계정 기록이 서기 전에 고른 화면 언어 — 고른 때의 주인과 함께 두고, 그 주인의 계정 복원이 한 번만 존중하고 비운다
// (손님 때 고른 것은 처음 서는 계정 기록이 쓴다, display-language-sync.mjs restoreDisplayLanguage choice).
const languageChoice={language:null,owner:null};
// SYNK 앱들이 함께 쓰는 상자(world-me.js). 상자가 없으면 지금처럼 학교의 기록만 쓴다.
const synkMe=window.__synkWorldMe?.me??null,toldLanguage=()=>window.__synkWorldMe?.told()??null;
// 상자에 말이 없는데 기기 언어와 같은 말이 왔으면 저절로 정해진 것으로 보고 적지 않는다. 다른 앱도 어차피 그 말로 열린다.
const tellLanguage=language=>{if(language&&(synkMe?.lang()||language!==(deviceLang()||'en')))synkMe?.pick('lang',language);};
if(dramaInvite.language){languageChoice.language=dramaInvite.language;setLang(dramaInvite.language);}
// 출시 안내 띠(/assets/launch-notice.js, overlay)는 문서가 서자마자 「이 탭에서 오프닝을 봤나」로 이번 로드에 타이틀이 없다고 보고 물러난다.
// 링크로 들어온 판은 서울행이 그 표시를 지워 타이틀을 다시 보이므로(seoul-entry beforeTitle), 띠가 없으면 같은 스크립트를 한 번 더 붙여
// 다시 정하게 한다. 이 탭에서 띠를 닫았으면 띠가 스스로 물러나고, 이미 떠 있으면 붙이지 않는다.
function reviveLaunchNotice(){
 try{
  if(document.querySelector('synk-launch-notice'))return;
  const old=document.querySelector('script[src*="launch-notice.js"][data-mode="overlay"]');if(!old)return;
  const script=document.createElement('script');script.src=old.src;
  for(const key of ['mode','anchor'])if(old.dataset[key])script.dataset[key]=old.dataset[key];
  document.body.append(script);
 }catch{/* 띠는 덤이다 — 못 붙여도 입구는 그대로 */}
}
// Loading and session restoration run behind the company splash. A failed
// optional opening must never disable the existing account or guest entrance.
function startOpening(replay=false){
 if(!replay&&dramaInvite.language){
  document.querySelector('#synk-opening-cover')?.remove();
  clearTimeout(window.__synkOpeningSafetyTimer);
  worldRequested=true;
  return initialRestoreReady.then(()=>entryGate?.start()).catch(showEntryRecovery);
 }
 worldRequested=false;entryGate?.invalidate();home.setSceneActive?.(false);home.setEntryState?.({phase:'restoring'});
 return import(worldUrl('brand-opening/opening.mjs')).then(async({mountBrandOpening})=>{
  // 서울행(새 학생 첫 실행, experiences/seoul-arrival/설계.md 3절): 살펴볼 까닭이 없으면 아래 길은 지금과 똑같다.
  const withSeoul=!replay&&seoul.active();
  if(withSeoul&&seoul.beforeTitle())reviveLaunchNotice();
  const opening=mountBrandOpening({replay,reducedMotion:home.state.reduced,onLanguage:language=>{void selectLanguage(language).catch(()=>{});},...(withSeoul?{onTap:()=>seoul.tap()}:{})});window.__synkOpening=opening;
  const reason=await opening.done;
  if(['pagehide','destroy'].includes(reason))return;
  // 서울행 동안은 worldRequested를 거짓으로 둔다 — 로그인 판 닫힘 · 계정 연결이 관문을 서울행 위로 올리지 않게. 끝나면 지금의 관문으로 넘긴다. openingReady를 붙잡지 않는다.
  if(withSeoul){void seoul.run().catch(()=>{}).then(()=>{worldRequested=true;return initialRestoreReady.then(()=>entryGate?.start());}).catch(showEntryRecovery);return;}
  worldRequested=true;await initialRestoreReady;return entryGate?.start();
 }).catch(()=>{document.querySelector('.synk-opening')?.remove();document.querySelector('#synk-opening-cover')?.remove();clearTimeout(window.__synkOpeningSafetyTimer);worldRequested=true;return initialRestoreReady.then(()=>entryGate?.start());});
}
const openingReady=startOpening();
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let screen='',draftRun=null,answers=[],questionIndex=0,lastCompletion=null,wardrobeStudio=null,gameLaunch=0,activeGameSession=null,gameRecovery=null;
const wardrobeRequested=new URLSearchParams(location.search).get('wardrobe')==='1';
// 주소의 ?exam=topik1|topik2(10-22, 메일·신청 페이지의 무료 연습 링크): 첫 실행을 마치고 들어온 뒤 그 시험을 채운 학습 목표 창(이미 그 목표면 이번 주 계획)을 연다 — openExamLink.
const examRequested=(value=>['topik1','topik2'].includes(value)?value:null)(new URLSearchParams(location.search).get('exam'));
// ?exam=topik2&practice=writing(11-22, LAB TOPIK 4급 쪽 「TOPIK II 쓰기 51~54번」 링크): 첫 실행을 마치고 들어온 뒤 목표 창 대신 쓰기 연습(51~54 고르기)을 바로 연다. 손님도 쓴다.
const writingRequested=examRequested==='topik2'&&new URLSearchParams(location.search).get('practice')==='writing';
// ?drama=1(11-02, 드라마 말하기 코호트 링크): 로그인은 전체 페이지 이동이고 돌아오는 주소에 쿼리가 없어, 이 탭에 30분 동안 남겨 두었다가
// 로그인한 상태로 들어왔을 때 한 번 연다(로그인 전에는 launchGame이 로그인 창을 열고 표시는 남는다).
const DRAMA_PENDING='synk.world.drama.pending';
const ME2_PENDING='synk.world.me2.pending';   // 2화 표시를 남길 때(?seoul=road) 앞서 남은 이 표시도 거두므로 위에 둔다
// 내 4급 바로가기(/world/?keep4=1, 장 261214-LIFE-keep4-home 만들 것 8): 이 탭에 30분 동안 표시를 남겨 로그인을 거쳐 돌아와도 학교 홈의 「내 4급」을 연다.
// 바로가기를 읽으면 ?reminder처럼 주소에서 keep4를 지운다(공개 방문 셈은 쿼리가 있는 주소를 세지 않는다).
const keep4Mark={
 pending(){try{const r=readKeep4Mark({search:'',storedAt:sessionStorage.getItem(KEEP4_PENDING),now:Date.now()});if(r.drop)sessionStorage.removeItem(KEEP4_PENDING);return r.pending;}catch{return false;}},
 set(){try{sessionStorage.setItem(KEEP4_PENDING,String(Date.now()));}catch{}},
 clear(){try{sessionStorage.removeItem(KEEP4_PENDING);}catch{}},
 // 학교가 같은 쪽에서 같은 표시로 두 번 열지 않게 표시의 시각을 넘긴다(손님은 로그인 복귀를 위해 표시가 남는다).
 stamp(){try{return sessionStorage.getItem(KEEP4_PENDING);}catch{return null;}},
};
// 주소에서 keep4를 지우기 전에 잡아 둔다 — 아래 드라마 · 제2의 나 표시 정리가 이 값을 본다.
const keep4Asked=new URLSearchParams(location.search).get('keep4')==='1';
// 다른 바로가기 주소로 들어오면(r.drop) 30분 안에 남은 내 4급 표시를 지운다. 쿼리 없이 돌아온 주소(로그인 복귀)는 표시를 지킨다.
{const url=new URL(location.href),r=readKeep4Mark({search:url.search,storedAt:keep4Mark.stamp(),now:Date.now()});
 if(r.mark)keep4Mark.set();else if(r.drop)keep4Mark.clear();
 if(r.strip){url.searchParams.delete('keep4');history.replaceState(history.state,'',url.href);}}
// 2화(장 261215-LIFE-seoul-drama-ep2-play): 학생에게 여는 스위치는 season1-store.mjs의 열린화 하나다(이 PC 주소에서는 ?ep2=1로 열어 본다).
// 3화(장 261217-LIFE-seoul-drama-ep3-play)도 같은 열린화이고 이 PC 주소에서는 ?ep3=1로 미리 본다. 3화는 2화를 마친 뒤에 열리고 내 길의 2화 칸 위에 서므로 3화를 열면 2화 길도 열린다.
// 4화와 5화(장 261219-LIFE-seoul-drama-ep4-5-play)도 같은 열린화이고 이 PC 주소에서는 ?ep4=1, ?ep5=1로 미리 본다. 뒤 화를 열면 앞 화의 길도 열린다.
// 6화부터 8화(장 261220-LIFE-seoul-drama-ep6-8-play)도 같다(?ep6=1, ?ep7=1, ?ep8=1).
const ep8Asked=ep8Open({search:location.search,hostname:location.hostname}),ep8On=()=>ep8Asked;
const ep7Asked=ep7Open({search:location.search,hostname:location.hostname})||ep8Asked,ep7On=()=>ep7Asked;
const ep6Asked=ep6Open({search:location.search,hostname:location.hostname})||ep7Asked,ep6On=()=>ep6Asked;
const ep5Asked=ep5Open({search:location.search,hostname:location.hostname})||ep6Asked,ep5On=()=>ep5Asked;
const ep4Asked=ep4Open({search:location.search,hostname:location.hostname})||ep5Asked,ep4On=()=>ep4Asked;
const ep3Asked=ep3Open({search:location.search,hostname:location.hostname})||ep4Asked,ep3On=()=>ep3Asked;
const ep2Asked=ep2Open({search:location.search,hostname:location.hostname})||ep3Asked,ep2On=()=>ep2Asked;
// 화 이름으로 그 화의 스위치를 본다(그 밖의 이름은 2화 스위치). 저장 통로, 게임 열기, 서울행 입구가 같은 것을 본다
const LATER_ON=Object.freeze({s1e03:()=>ep3On(),s1e04:()=>ep4On(),s1e05:()=>ep5On(),s1e06:()=>ep6On(),s1e07:()=>ep7On(),s1e08:()=>ep8On()}),epOn=ep=>(Object.hasOwn(LATER_ON,ep)?LATER_ON[ep]:ep2On)();
// 내 길의 2화 칸에서 로그인한 탭의 표시(keep4Mark와 같은 꼴, 30분): 로그인은 전체 페이지 이동이라 돌아온 주소에 쿼리가 없다. 표시가 있으면 첫 장면 대신 저장된
// 내 길로 간다(seoul-entry seoulDecision toEp2). /world/?seoul=road(2화 재생기가 저장 통로를 찾지 못했을 때 두는 링크)도 같은 표시다. 다른 바로가기가 오면 지운다.
const EP2_PENDING='synk.world.ep2.pending';
const ep2Mark={
 stamp(){try{return sessionStorage.getItem(EP2_PENDING);}catch{return null;}},
 pending(){const r=readKeep4Mark({search:'',storedAt:ep2Mark.stamp(),now:Date.now()});if(r.drop)ep2Mark.clear();return r.pending;},
 set(){try{sessionStorage.setItem(EP2_PENDING,String(Date.now()));}catch{}},
 clear(){try{sessionStorage.removeItem(EP2_PENDING);}catch{}},
};
{const url=new URL(location.href);
 if(ep2On()&&url.searchParams.get('seoul')==='road'){ep2Mark.set();keep4Mark.clear();for(const key of [DRAMA_PENDING,ME2_PENDING])try{sessionStorage.removeItem(key);}catch{}url.searchParams.delete('seoul');history.replaceState(history.state,'',url.href);}
 else if(keep4Asked||readKeep4Mark({search:url.search,storedAt:ep2Mark.stamp(),now:Date.now()}).drop)ep2Mark.clear();}
// 로그인을 거쳐 돌아온 드라마 바로가기는 30분 남기되, 주소가 다른 바로가기(옷장 · 카페 · 시험 · 내 4급)를 부르면 그쪽이 이기고 남은 드라마 표시는 지운다(FA2).
let dramaRequested=Boolean(dramaInvite.language)||(()=>{try{const q=new URLSearchParams(location.search);if(keep4Asked){sessionStorage.removeItem(DRAMA_PENDING);return false;}if(q.get('drama')==='1')sessionStorage.setItem(DRAMA_PENDING,String(Date.now()));else if(q.get('wardrobe')==='1'||q.get('cafe')==='1'||q.has('exam')||q.get('me2')==='1'){sessionStorage.removeItem(DRAMA_PENDING);return false;}const at=Number(sessionStorage.getItem(DRAMA_PENDING));if(at&&Date.now()-at<30*60000)return true;sessionStorage.removeItem(DRAMA_PENDING);}catch{}return false;})();
async function restoreConnectedHome(){
 // native 계정 연결은 새 인증 경계다. 진행 중인 복원(초기 복원 포함)에 합류하되 연결 완료·오류 화면은 이 경계가 맡고, 앞 시도의 화면 처리는 물러난다.
 authBoundary++;
 let attempt=await attemptRestore();
 // 옛 계정(A)의 진행 중 복원에 합류했다가 그 복원이 계정 전환으로 끝났으면(ACCOUNT_CHANGED·STALE_RESPONSE), 이 경계가 아직 최신일 때만
 // 지금 native 계정(B)을 한 번 새로 복원한다. 그 밖의 실패(비활성·네트워크)와 대체된 경계(새 연결·로그아웃·로그인·pagehide)는 다시 하지 않는다.
 if(attempt.joined&&attempt.failed&&['ACCOUNT_CHANGED','STALE_RESPONSE'].includes(attempt.error?.code)&&attempt.boundary===authBoundary)attempt=await attemptRestore();
 // native onConnect가 화면 준비 전에 오면 복원은 지금 하고, 화면 쪽 처리는 원래 준비 시점 뒤에 한다.
 if(!shellOpen)await initialRestoreReady;
 // 그 뒤 다른 로그인·로그아웃·계정 연결·pagehide가 있었거나 STALE이면 옛 결과로 지금 화면을 덮지 않는다.
 if(!restoreCurrent(attempt))return;
 try{
  // 같은 경계에서 다른 복원이 이미 계정을 세웠으면 늦은 실패 안내로 덮지 않는다.
  if(attempt.failed){if(client.snapshot)return;throw attempt.error;}
  if(attempt.restored&&client.snapshot&&screen==='world-signin'&&home.openPanel?.()==='world-signin'){
   close();home.toast(t('account.connected'));
  }
  if(worldRequested)await entryGate?.start();
 }catch(error){if(!['ACCOUNT_CHANGED','STALE_RESPONSE'].includes(error?.code))showEntryRecovery();}
}
async function restoreSession(){
 if(sessionTask)return sessionTask;
 sessionConfirmed=false;
 const task=client.restore();sessionTask=task;
 try{const restored=await task;sessionConfirmed=true;return restored;}finally{if(sessionTask===task)sessionTask=null;}
}
// 복원 한 번의 결과를 부른 때의 인증 경계와 함께 받는다(이미 도는 복원이면 합류 — 새 요청 없음). 거절하지 않는다.
function attemptRestore(){
 const boundary=authBoundary,joined=!!sessionTask;
 return restoreSession().then(restored=>({restored,failed:false,error:null,boundary,joined}),error=>({restored:false,failed:true,error,boundary,joined}));
}
// 그 결과가 지금 화면의 것인지: 부른 뒤 인증 경계가 그대로일 때만. 복원 자신의 세대 변화(native 채택·401·ACCOUNT_UNAVAILABLE 정리)는 자기 결과로 본다. STALE_RESPONSE는 늘 옛 결과다.
function restoreCurrent(attempt){
 return attempt.boundary===authBoundary&&attempt.error?.code!=='STALE_RESPONSE';
}
// 계정 수명(E01): 지금 주인(계정 id·손님)·세대의 생활 자원은 이 세션이 세우고 버린다. 앱 셸은 무엇을 만들지만 넘기고,
// WorldClient가 바뀔 때마다 onClientChange가 맞춘다(life.sync). 그리기(renderStatus)는 자원을 만들거나 버리지 않는다.
// 홈에 마지막으로 그린 생활 요약(life-ui의 onSummary). 같은 주인을 다시 세울 때(창으로 돌아옴 · 게임 뒤 · 다시 잇기) 이 요약을 두고 상태만 바꿔 단다 —
// 레슨 수 · 지도가 0으로 떨어지지 않게(B 전 묶음 13 ③ · 23). 주인이 바뀌면 버리고 빈 요약으로 비운다(앞 주인의 수가 보이지 않게).
let homeLife=null;
const lifeHomeSummary=(owner,status)=>homeLife?.owner===owner?{...homeLife,status}:{owner,completed:0,total:LESSONS.length,packs:PACKS,nextLesson:null,resume:false,dueCount:0,status};
const life=createLifeSession({
 identity:()=>({owner:client.snapshot?.accountId||'guest',generation:client.generation}),
 openPort:({owner,guard,onStatus})=>operating?account.prepareLifeProgress({storage:localStorage,onStatus,fresh:true})
  :createLifeProgressPort({accountId:owner,guard,storage:localStorage,onStatus,client:{load:()=>client.request('life-progress'),mutate:body=>client.request('life-progress',{method:'POST',body})}}),
 createProgress:lifeProgressFor,
 // 학습 호스트: 로컬 확인 계정은 이 기기 호스트를 세우고(세션이 버린다), 운영 계정은 계정(account)이 갖고 버리는 게임 호스트를 기다리기만 한다(실패해도 생활 진도는 연다).
 prepareHost:({owner,guard})=>owner==='guest'?null:operating?account.prepareGame({target:window,fresh:true}).then(()=>null,()=>null):createLocalWorldLearningHost({owner,guard,target:window,storage:localStorage}),
 readAnswers:({owner})=>operating&&owner!=='guest'?account.topicAnswers?.():null,
 mountView:mountLifeLearning,
 // 새 기록마다 2단(world-push)에 지금 주인을 알린다(같은 주인이면 아무것도 하지 않는다). 홈은 확인 중이다 — 같은 주인이면 앞 요약 그대로, 주인이
 // 바뀌었으면 빈 요약이다(시작 단추는 확인 중이라 막힌다 — 15).
 onLoading:({owner})=>{worldPush?.setAccount(owner==='guest'?null:owner);if(homeLife?.owner!==owner)homeLife=null;home.updateLearning?.(lifeHomeSummary(owner,{phase:'loading'}));},
 // 통로의 상태가 바뀔 때마다(서버 답이 올 때마다) 시즌 통로가 서버 확인 기록을 3화 셈 표시와 견준다(season1-host saw). 늦게 닿은 저장도 그 답이 온 자리에서 한 번 센다
 onStatus:status=>{refreshLife();if(status.phase==='conflict'&&!life.recoveryShown&&home.openPanel().startsWith('life-'))showLifeRecovery();seoul?.refreshRoad?.();season1.saw();},
 // 새 기록이 서면 이번 판에서 이룬 시즌 1 것 가운데 그 기록에 없는 것을 먼저 채우고(season1-host settle), 떠 있는 내 길의 2화 칸을 다시 그리게 한다.
 onReady:()=>{restoreTutor();refreshLife();openReminderLink();void season1.settle().catch(()=>{}).then(()=>seoul?.refreshRoad?.());},
 onAnswers:()=>life.education?.refresh(),
 // 세우기가 실패하면 확인 중을 거두고 읽지 못한 상태로 둔다(튜터는 「내 계정」으로 안내한다 — B 전 묶음 13 ③ · 23). 다음 학습을 누르면 다시 세운다(openLife).
 // 기록을 이미 세운 뒤(onReady 안)의 실패는 알림만 띄운다 — 선 기록 위에 읽지 못한 그림을 덧칠하면 openLife가 다시 세우지 않아 다음 새로 고침까지 남는다.
 onError:error=>{if(typeof seoul!=='undefined')seoul?.refreshRoad?.();home.toast(error.message||'생활 진도를 확인하지 못했어요.');const owner=life.owner;if(owner&&!life.mounted)home.updateLearning?.(lifeHomeSummary(owner,{phase:'unreadable'}));school?.refresh?.();},
});
// 시즌 1(2화와 3화)의 저장 통로(season1-host.mjs). 기록과 저장은 그쪽이 맡고, 셸은 창을 열고 닫는 일과 다시 그리는 일만 한다. 아래의 「2화 창」은 3화 창도 같다.
// 고르기 창과 저장된 내 길은 2화 창이 떠 있을 때만 그 자리에서 연다. 저장을 기다리는 사이 학생이 창을 닫았으면 띄우지 않는다 — 내 길의 2화 칸이 까닭과 고르기 단추를 보인다.
const seasonStorage=(()=>{try{return localStorage;}catch{return null;}})();
const guestSeason1=createGuestSeason1({storage:seasonStorage});
const storyOpen=()=>!!window.SYNKStoryHost;
// 저장 통로가 기록을 다시 세웠다(life.remount): 2화 창과 내 길 뒤에서 바로 그리지 않고 표시만 해 두었다가, 그 창이 닫힐 때 홈과 학교를 새 기록으로 한 번 그린다.
let lifeRedraw=false;
function redrawLife(){if(!lifeRedraw)return;lifeRedraw=false;restoreTutor();refreshLife();}
const season1=createSeason1Host({life,open:ep=>epOn(ep),guest:guestSeason1,device:seasonStorage,send:name=>void sendWorldAction(name),
 choose:()=>{if(storyOpen())return chooseLife();seoul?.refreshRoad?.();return true;},
 // 앞 서울행 틀을 먼저 끝내고 2화 창을 닫는다: 창이 닫힐 때 앞 틀의 객석을 깨우지 않는다(seoul-entry openEp2).
 toRoad:()=>{if(!storyOpen())return;seoul?.savedRoad?.();close();},leave:()=>{if(storyOpen())close();},rebuilt:()=>{lifeRedraw=true;}});
// 학습 알림 2단 · 앱을 닫아도 받기(world-push.mjs, 설계 qa/push-reminders-20261022): 설정값 worldPush가 켜졌을 때(기본 꺼짐), 계정 모드의 웹에서만
// (PC 앱 창은 푸시 서비스가 없다). 꺼져 있으면 2단의 줄·안내·상태 읽기가 모두 없다. 서비스 워커는 WORLD 뿌리(/world/world-push-sw.js, 범위 /world/)다.
// 계정 주인이 바뀌면 생활 세션이 새 기록을 세울 때(life의 onLoading) setAccount로 알린다.
const pushOn=connection.features?.worldPush===true;
const worldPush=operating&&pushOn&&account?.supportsPush?createWorldPush({request:(action,body,options)=>account.pushRequest(action,body,options),
 anonymous:(action,body,options)=>account.pushAnonymous(action,body,options),env:window,storage:(()=>{try{return localStorage;}catch{return null;}})(),
 workerUrl:worldUrl('world-push-sw.js'),scopeUrl:worldUrl('')}):null;
// 2단 상태가 바뀌면(다른 기기에서 켬·끔 등) 1단을 다시 잡는다 — 2단이 켜진 계정이면 1단은 쉰다(설계 §6).
worldPush?.subscribe(()=>life.reminders?.schedule());
// 2단 알림을 눌러 들어온 주소(world-push-sw.js): ?reminder=<종류>&ack=<토큰>. 주소에서 지우고 누름을 한 번 더 알린 뒤(워커가 못 알렸을 때 —
// 서버는 토큰을 한 번만 쓴다), 그 자리는 이 탭에 30분 두었다가 입구가 끝나고 계정 학습이 준비되면 연다(openReminderLink). 로그인이 풀린 새 창이면
// 로그인한 뒤에 연다(OAuth는 같은 탭으로 돌아온다).
const REMINDER_LINK='synk.world.reminder.link';
function storeReminderLink(kind){if(['review','plan','exam'].includes(kind))try{sessionStorage.setItem(REMINDER_LINK,JSON.stringify({kind,at:Date.now()}));}catch{}}
// 알림을 눌러 들어온 탭은 주소의 바로가기처럼 서울행을 띄우지 않는다(seoulMode bypass). 링크마다 첫 장면(12-08)이 복습 · 계획 · 시험 자리를 가로채지 않게 한다.
function reminderWaiting(){try{const link=JSON.parse(sessionStorage.getItem(REMINDER_LINK)||'null');return !!link&&Date.now()-Number(link.at)<=30*60000;}catch{return false;}}
{const url=new URL(location.href),kind=url.searchParams.get('reminder'),ack=url.searchParams.get('ack');
 if(kind!==null||ack!==null){url.searchParams.delete('reminder');url.searchParams.delete('ack');history.replaceState(history.state,'',url.href);storeReminderLink(kind);if(ack)worldPush?.ack(ack);}}
// 이미 열린 WORLD 창에서 알림을 누르면 워커가 그 창에 알린다.
navigator.serviceWorker?.addEventListener?.('message',event=>{const data=event.data;if(data?.type!=='synk-world-reminder-open')return;storeReminderLink(data.kind);if(data.token)worldPush?.ack(data.token);openReminderLink();});
const stateLine=document.createElement('div');stateLine.className='world-state';stateLine.setAttribute('role','status');
if(!home.isMaru){
 $('.page-heading').after(stateLine);
 $('.preview-label').textContent=operating?'SYNK LEVEL':'연결 개발판';$('.local-note').innerHTML=`<span class="status-dot"></span>${operating?'SYNK ID · 내 세계 연결':'로컬 서버 연결'}`;
 $('.hero-footnote').textContent='첫 문장 놀이 · 짧은 문장 3개';
 $('.hero-copy .felt-button').innerHTML='첫 놀이 시작하기 <span aria-hidden="true">→</span>';
}
// 시트 머리의 영문 모노 라벨: 그 시트가 무엇인지 짧게(한글은 모노로 쓰지 않는다).
const EYEBROWS={'world-me2':'SECOND ME','world-reminder':'REMINDER','world-writing':'WRITING','world-profile':'ACCOUNT','world-signin':'ACCOUNT','world-entry-recovery':'ACCOUNT','world-device-records':'ACCOUNT','world-welcome':'SYNK LEVEL','world-about':'ABOUT','world-wardrobe':'WARDROBE','world-pending':'SAVE','life-recovery':'SAVE','world-game-conflict':'SAVE','world-play':'FIRST SENTENCE','world-retry':'FIRST SENTENCE','world-reward':'RESULT · FIRST SENTENCE','world-town':'TOWN','game':'PLAY','world-game-loading':'PLAY','world-game-error':'PLAY','world-songs':'SONGS','world-song':'SONGS'};
function show(title,html,type='world',extra={}){gameLaunch++;if(type!=='world-game-conflict')gameRecovery=null;releaseSheet();screen=type;home.showPanel(title,html,{type,eyebrow:EYEBROWS[type]||'SYNK LEVEL',...extra});}
// 시트 수명(E01): 지금 시트에 딸린 자원은 한 칸(sheet)이 갖고, 버리는 때는 네 곳뿐이다 — 다른 시트를 열 때(show)·닫을 때(close)·
// 패널이 다 닫힌 뒤(close 이벤트, 닫기 효과가 끝난 뒤라 그 사이 칸이 먼저 빠지지 않는다)·pagehide. 몇 번 불러도 한 번만 버린다.
// 계정 수명(life)과 따로 간다 — 계정이 바뀌면 그 시트를 닫아 같은 길로 버린다. hasDraft는 지금 시트의 내지 않은 원고(원고 닫기 확인)다.
function attachSheet(dispose,extra){releaseSheet();sheet=sheetResource(dispose,extra);return sheet;}
function releaseSheet(){const current=sheet;sheet=null;current?.dispose();}
// 안내 블록(LED 점 + 모노 라벨 + 제목 + 글). tone: ok·info·check·alert
const notice=(label,tone,title,body)=>`<div class="world-notice" data-tone="${tone}" data-label="${label}"><strong>${title}</strong><span>${body}</span></div>`;
// Ordinary navigation may discard an unsent manuscript only after the learner sees the consequence.
// Identity/permission invalidation still disposes directly and never retains account-owned text.
const confirmCourseExit=()=>!sheet?.hasDraft?.()||window.confirm('아직 내지 않은 글이 있어요. 닫으면 쓰던 글이 사라져요. 닫을까요?');
document.addEventListener('click',event=>{if(!sheet?.hasDraft?.())return;const target=event.target.closest?.('#panel-close,[data-view],[data-world],[data-action],[data-world-learning],.ws-me a');if((!target&&event.target.id!=='world-panel')||target?.dataset.world==='logout')return;if(!confirmCourseExit()){event.preventDefault();event.stopImmediatePropagation();}},true);
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&sheet?.hasDraft?.()){event.preventDefault();event.stopImmediatePropagation();if(confirmCourseExit())close();}},true);
document.addEventListener('cancel',event=>{if(event.target.id==='world-panel'&&!confirmCourseExit()){event.preventDefault();event.stopImmediatePropagation();}},true);
function close(){gameLaunch++;releaseSheet();screen='';home.closePanel();}
function errorText(error){return {NETWORK_UNAVAILABLE:t('msg.network'),REVISION_CONFLICT:t('msg.outfitConflict'),STALE_RESPONSE:'',AUTH_REQUIRED:t('msg.authEnded'),RUN_EXPIRED:t('msg.runExpired'),BUSY:t('msg.busy')}[error.code]||t('msg.notYet');}

const hanger=document.createElement('section');hanger.className='world-hanger';hanger.setAttribute('aria-label','저장한 차림');hanger.hidden=true;
if(!home.isMaru)document.querySelector('.hero').after(hanger);let hangerGeneration=0,hangerSignature='';
function renderHomeHanger(snap){
 const signature=JSON.stringify([snap?.accountId,snap?.looks,client.busy,!!client.pending]);
 if(signature===hangerSignature)return;hangerSignature=signature;const token=++hangerGeneration;
 hanger.replaceChildren();hanger.hidden=!snap?.looks?.length;if(hanger.hidden)return;
 const heading=document.createElement('h2');heading.textContent='저장한 차림';hanger.append(heading);
 const hint=document.createElement('p');hint.textContent='누르면 바로 갈아입어요. 동네에도 같은 차림으로 가요.';hanger.append(hint);
 const list=document.createElement('div');list.className='world-hanger-list';hanger.append(list);
 const prefs=createWorkbenchStorage({accountId:snap.accountId}).load(),looks=[...snap.looks.filter(l=>prefs.lookFavorites.includes(l.id)),...snap.looks.filter(l=>!prefs.lookFavorites.includes(l.id))].slice(0,3);
 for(const look of looks){
  const card=document.createElement('article'),image=document.createElement('img'),name=document.createElement('strong'),wear=document.createElement('button');
  image.width=320;image.height=180;image.alt=look.name+' 차림';name.textContent=look.name;wear.textContent='입기';wear.className='plain-button';wear.dataset.hangerLook=look.id;wear.disabled=client.busy||!!client.pending;
  const key=thumbnailKey({accountId:snap.accountId,revision:'costume-workbench-v7',slots:look.slots,dyes:look.dyes,view:{}}),cached=wardrobeThumbnailCache.get(key);
  if(cached)image.src=cached;else image.hidden=true;
  card.append(image,name,wear);list.append(card);
  wear.addEventListener('click',async()=>{if(client.busy||client.pending||client.snapshot?.accountId!==snap.accountId)return;try{await client.equip(look.slots,look.dyes||{});home.toast(look.name+' 차림을 입었어요.');}catch(error){home.toast(errorText(error));}});
  if(!cached)queueMicrotask(()=>{if(token!==hangerGeneration||client.snapshot?.accountId!==snap.accountId)return;try{const frame=home.captureLook?.(look.slots,look.dyes||{});if(frame){image.src=frame;image.hidden=false;}}catch{image.alt=look.name+' · 옷장에서 볼 수 있어요.';}});
 }
}

// WorldClient가 바뀔 때마다(로그인·로그아웃·세대·저장 상태): 먼저 계정 경계를 맞추고, 그다음 상태를 그린다.
function onClientChange(){reconcileAccount();renderStatus();}
// 계정 경계: 주인·세대가 바뀌면 입장 관문을 새 주인으로 다시 세우고 생활 세션을 맞춘다(life.sync — 옛 자원은 세션이 버린다).
// 로그아웃이면 계정 화면을 닫는다(close가 그 시트의 자원도 함께 버린다).
function reconcileAccount(){
 const snap=client.snapshot;
 const nextIdentity=`${snap?.accountId||'guest'}:${client.generation}`;
 if(nextIdentity!==entryIdentity){
  entryIdentity=nextIdentity;
  if(worldRequested&&entryGate){
   entryGate.invalidate();
   // setOwner normally reopens an active chooser. Close it before switching
   // owners so restoration cannot briefly expose a guest choice screen.
   if(home.openPanel?.()==='tutor')home.closePanel();
   if(!accountActionPending&&client.status!=='loading')queueMicrotask(()=>{if(worldRequested&&!accountActionPending)void entryGate.start();});
  }
 }
 if(life.owner!==null&&life.owner!==(snap?.accountId||'guest'))season1.drop();
 life.sync();
 fullMockIdentity();
 seoul?.onIdentity();
 if(school?.onIdentity())entryDestinationHandled=false;
 if(front?.onIdentity())entryDestinationHandled=false;   // 주인이 바뀌어 앞면을 내렸으면 다음 입장에서 갈 곳을 다시 정한다(PC 앱은 로그인이 쪽을 새로 열지 않는다)
 if(!snap&&['world-play','world-retry','world-reward','world-profile','world-device-records','game','world-game-loading','world-game-error','world-game-conflict','world-speaking','world-me2'].includes(screen)){draftRun=null;answers=[];lastCompletion=null;close();}
}
function renderStatus(){
 const snap=client.snapshot;
 renderHomeHanger(snap);
 if(!home.isMaru){if(snap){home.setEquipment(snap.avatar?.slots,snap.avatar?.dyes);$('.page-heading h1').textContent=snap.activeRun?'하던 놀이가 있어요':'첫 문장 놀이부터 시작해요';$('.hero-copy .felt-button').innerHTML=`${snap.activeRun?'이어서 하기':'첫 문장 놀이 시작하기'} <span aria-hidden="true">→</span>`;}
 else {home.setEquipment({});$('.page-heading h1').textContent='첫 문장 놀이부터 시작해요';$('.hero-copy .felt-button').innerHTML='첫 놀이 시작하기 <span aria-hidden="true">→</span>';}
 }
 if(home.isMaru){home.setEquipment(snap?.avatar?.slots||{},snap?.avatar?.dyes||{});home.updateAccount({snapshot:snap,status:client.status,pending:!!client.pending,busy:client.busy,operating});}
 const status=client.status==='offline'?'연결을 기다리고 있어요. 저장 전 내용은 아직 확정되지 않았어요.':client.status==='conflict'?'다른 화면에서 차림이 바뀌었어요. 「저장 확인」을 눌러 이어 갈 차림을 골라 주세요.':client.pending?'아직 저장하지 못한 차림이 있어요.':snap?`내 차림과 옷을 ${operating?'SYNK 계정':'로컬 서버'}에서 불러왔어요.`:'로그인하지 않아도 홈을 둘러볼 수 있어요.';
 stateLine.innerHTML=`<span class="status-dot"></span><span>${status}</span>${client.pending?'<button data-world="pending">저장 확인</button>':client.status==='offline'?'<button data-world="refresh">다시 연결</button>':''}`;
 stateLine.dataset.state=client.status;
 document.querySelectorAll('[data-world-submit]').forEach(el=>{el.disabled=client.busy||client.status==='loading';});
 if(snap&&screen==='world-wardrobe')wardrobeStudio?.update(snap,{busy:client.busy,pending:client.pending,status:client.status});
 if(!snap&&screen==='world-wardrobe'){wardrobeStudio?.dispose();wardrobeStudio=null;signIn();}
}
function lifeSaveStatus(port){
 const status=port?.status();if(!status||operating)return status;
 return {...status,message:status.phase==='synced'?'생활 진도가 이 로컬 확인 계정에 저장됐어요.':status.phase==='saving'?'생활 진도를 로컬 확인 계정에 저장하고 있어요.':status.message};
}
function refreshLife(){
 home.refreshTutorStatus?.();
 const recovery=document.querySelector('#tutor-save-recovery');
 if(recovery){const status=tutorStatus();recovery.hidden=!status.blocked;}
 const progress=life.progress,ui=life.ui;
 if(!progress||!ui)return;
 try{ui.refresh();const node=document.querySelector('.life-save-status');if(node){const status=progress.status();node.textContent=status.message;node.dataset.savePhase=status.phase;}}catch{}
 life.reminders?.schedule();
 school?.refresh?.();
}
function showLifeRecovery(){
 const port=life.port;if(!port)return;
 life.recoveryShown=true;
 const status=port.status(),rejected=!!status.rejected,ep2=ep2On();
 // 갈린 때와 받지 않은 때의 상태 글은 영어, 몽골어 표(world-strings.mjs)에 없어 한국어로 나온다. 2화 칸이 이 창으로 보내는 판에서는 표에 있는 같은 뜻의 글을 쓰고, 긴 제목도 자르지 않는다(app-shell.css data-ep2).
 const known=ep2&&currentLang()!=='ko'&&(rejected?'msg.lifeNotSynced':status.phase==='conflict'&&'msg.recordsChanged');
 show(t(rejected?'account.recoveryRejected':'account.recoveryChoose'),`${notice('SAVE','check',t(rejected?'account.recoveryRejectedNotice':'account.recoveryConflictNotice'),escape(known?t(known):tMessage(status.message)))}<p class="dialog-note"${ep2?' data-ep2':''}>${t('account.recoveryNote')}</p><div class="world-actions"><button class="felt-button" data-world="life-resolve" data-choice="local">${t(rejected?'account.useDeviceAgain':'account.useDevice')}</button><button class="plain-button" data-world="life-resolve" data-choice="remote">${t('account.useRemote')}</button><button class="quiet-button" data-world="home">${t('account.checkLater')}</button></div>`,'life-recovery');
}
// 2화에서 고르기 창을 띄운다. 고를 것이 없으면(다른 창에서 이미 골랐다) 거짓이다.
function chooseLife(){if(!lifeBlocked())return false;life.recoveryShown=false;showLifeRecovery();return true;}
function tutorStatus(owner=client.snapshot?.accountId||'guest'){
 return tutorSelectionStatus({owner,progress:owner===life.owner?life.progress:null,ready:life.mounted&&owner===life.owner});
}
function restoreTutor(){
 try{restoreTutorSelection({progress:life.progress,owner:life.owner,storage:localStorage,apply:(id,owner)=>home.applyTutorChoice?.(id,owner)});}catch{/* Preserve unreadable/conflicting records and expose recovery. */}
 synkMe?.meet(); // 로그인이나 로그아웃을 하셨으면 상자도 그분의 것으로 바꾼다
 // 계정에 고른 화면 언어가 있으면 그 언어로, 없으면 이 기기에서 고른 언어를 계정에 채운다(튜터 선택과 같은 기록). 그렇게 열린 말은 다른 SYNK 앱도 따라간다.
 // 다른 SYNK 앱에서 고르시고 계정이 아직 받지 못한 말은, 여기 첫 화면에서 고르신 말과 같이 계정의 옛 말보다 먼저다. 계정이 받은 때에만 학교의 말로도 적는다.
 const told=toldLanguage();if(!window.__synkWorldMe?.preview)languageChoice.language??=told;
 try{const language=restoreDisplayLanguage({progress:life.progress,choice:languageChoice,owner:life.owner});if(told?language===told&&life.progress.displayLanguage()===told:language!==synkMe?.lang())tellLanguage(language);}catch{/* 저장 확인 화면이 따로 알린다. */}
 home.refreshTutorStatus?.();
}
async function prepareTutor(){
 const owner=client.snapshot?.accountId||'guest',generation=client.generation;
 await life.ensure();
 if(owner!==(client.snapshot?.accountId||'guest')||generation!==client.generation)return false;
 if(tutorStatus(owner).blocked){showLifeRecovery();return false;}
 return true;
}
function showEntryRecovery(){
 show(t('account.entryTitle'),`${notice('ACCOUNT','check',t('account.entryNotice'),t('account.entryBody'))}<div class="world-actions"><button class="felt-button" data-world="entry-retry">${t('account.reconnect')}</button><button class="plain-button" data-world="entry-title">${t('account.toTitle')}</button></div>`,'world-entry-recovery');
}
async function prepareWorldTutor(){
 if(client.snapshot&&life.mounted&&!life.port)await life.reload();
 if(!await prepareTutor())return false;
 // 계정 진도를 못 읽었거나 튜터 화면이 준비되지 않았으면 들어가지 않는다 — 오류로 던져 관문이 상태 줄에 「다시 불러오기」를 적고
 // onError(showEntryRecovery)로 그 창을 띄운다. false는 이어 갈 기록을 고르는 창을 띄운 갈래(prepareTutor)에만 쓴다.
 if(!life.mounted||client.snapshot&&!life.progress?.status().scoped)throw Object.assign(Error('SYNK LEVEL을 열지 못했어요. 「다시 불러오기」를 눌러 주세요.'),{code:'ENTRY_NOT_READY'});
 return true;
}
function finishDramaInvite(){
 dramaInvite.clear();inviteLoginShown=false;dramaRequested=false;
 try{sessionStorage.removeItem(DRAMA_PENDING);}catch{}
 const url=new URL(location.href);
 if(url.searchParams.get('invite')==='1'){
  for(const key of ['invite','drama','lang'])url.searchParams.delete(key);
  history.replaceState(history.state,'',url.href);
 }
}
function leaveDramaInvite(){
 const language=dramaInvite.language;
 if(!language)return;
 finishDramaInvite();
 location.assign(worldUrl('invite/'+language+'/'));
}
function signInForDramaInvite(){
 inviteLoginShown=true;entryDestinationHandled=false;signIn();
}
async function beginAccountLogin(){
 accountActionPending=true;authBoundary++;entryGate?.invalidate();
 // 내 길의 2화 칸에서 연 로그인 판이면 입장 복구 창으로 바꾸지 않고 그 판에서 알린다(아래에 서울행 틀이 떠 있다).
 const fromEp2=ep2Login;
 try{await client.signIn();}catch(error){if(!fromEp2)showEntryRecovery();throw error;}finally{accountActionPending=false;if(fromEp2&&!client.snapshot&&!worldPanel.open)ep2Mark.clear();resumeEntryAfterClosedLogin();}
}
// 내 길의 2화 칸에서 로그인한다(손님). 돌아온 탭이 첫 장면 대신 저장된 내 길로 가게 표시를 남기고, 앞서 남은 다른 바로가기의 표시는 거둔다(가장 새로 누른 것이 이긴다).
// 로그인하지 않고 판을 닫으면 표시도 거둔다(아래 worldPanel close).
let ep2Login=false;
function signInForEp2(){
 ep2Mark.set();keep4Mark.clear();for(const key of [DRAMA_PENDING,ME2_PENDING])try{sessionStorage.removeItem(key);}catch{}
 signIn(undefined,seoulText('ep2Lead'),seoulText('ep2Back'));ep2Login=true;
}
function resumeEntryAfterClosedLogin(){
 // Native sign-in opens a separate window. Closing its WORLD panel is still a
 // valid cancellation: confirm the session again, then restore the guest tutor.
 if(!worldRequested||worldPanel.open||accountActionPending||sessionTask||entryGate.state().phase!=='restoring')return false;
 void entryGate.start();return true;
}
// 화면 언어를 고르면(첫 실행·설정) 계정이면 생활 기록에도 둔다. 손님은 이 기기에만 둔다.
// 상자는 계정에 저장이 확인됐거나(saved) 계정이 바뀌었을 때만 비운다 — 기록이 범위 밖이거나, 다른 기기와 부딪혀 쓰기가 거절됐거나
// 아직 보내지 못한 길에서는 남겨, 그 주인의 기록이 다시 서는 복원이 쓰게 한다(같은 언어를 다시 쓰면 바뀌는 것이 없다).
async function selectLanguage(language){
 tellLanguage(language);
 const owner=client.snapshot?.accountId||'guest',generation=client.generation;
 const pick={language,owner:owner==='guest'?null:owner};
 Object.assign(languageChoice,pick);
 if(owner==='guest')return {saved:true,mode:'device'};
 const settle=()=>{if(languageChoice.language===pick.language&&languageChoice.owner===pick.owner)Object.assign(languageChoice,{language:null,owner:null});};
 try{const result=await commitAccountLanguage(language,owner,generation);if(result.mode==='account'&&result.saved===true)settle();return result;}
 catch(error){if(error.code==='ACCOUNT_CHANGED')settle();throw error;}
}
async function commitAccountLanguage(language,owner,generation){
 const guard=()=>{if(owner!==(client.snapshot?.accountId||'guest')||generation!==client.generation)throw Object.assign(Error('로그인한 계정이 바뀌었어요. 다시 골라 주세요.'),{code:'ACCOUNT_CHANGED'});};
 await life.ensure();guard();
 const progress=life.progress;
 if(!progress?.status().scoped)return {saved:true,mode:'device'};
 try{return await commitDisplayLanguage({progress,language,guard});}finally{refreshLife();}
}
async function selectTutor(tutor,owner){
 const generation=client.generation;
 const guard=()=>{if(owner!==(client.snapshot?.accountId||'guest')||generation!==client.generation)throw Object.assign(Error('로그인한 계정이 바뀌었어요. 다시 골라 주세요.'),{code:'ACCOUNT_CHANGED'});};
 guard();await life.ready;guard();
 if(owner!=='guest'&&!life.port){await life.reload();guard();}
 try{const result=await commitTutorSelection({progress:life.progress,owner,tutor,storage:localStorage,guard});if(result.saved)synkMe?.pick('friend',tutor);return result;}
 catch(error){if(error.code==='REVISION_CONFLICT')showLifeRecovery();throw error;}
 finally{refreshLife();}
}
// 첫 실행 「한글을 읽을 수 있어요?」의 답: 튜터 선택처럼 생활 진도 기록(계정이면 계정, 손님이면 이 기기)에 둔다.
async function hangulReading(owner){
 await life.ensure();
 const ui=life.ui;
 if(owner!==(client.snapshot?.accountId||'guest')||owner!==life.owner||!ui)return null;
 const answer=ui.hangulReading();
 // 다른 SYNK 앱에서 한글을 읽으신다고 하셨으면 다시 여쭙지 않고, 여기서 답하신 것과 같은 자리에 적어 둔다.
 if(!answer&&synkMe?.seat('한글 물음')?.value===true){void setHangulReading('reads',owner,{tell:false}).catch(()=>{});return {answer:'reads'};}
 return answer;
}
async function setHangulReading(answer,owner,{via='question',tell=true}={}){
 const generation=client.generation;
 const guard=()=>{if(owner!==(client.snapshot?.accountId||'guest')||generation!==client.generation)throw Object.assign(Error('로그인한 계정이 바뀌었어요. 다시 골라 주세요.'),{code:'ACCOUNT_CHANGED'});};
 guard();await life.ready;guard();
 if(owner!=='guest'&&!life.port){await life.reload();guard();}
 const ui=life.ui;
 if(!ui)throw Error('학습 기록을 아직 준비하고 있어요. 잠시 뒤 다시 골라 주세요.');
 try{const saved=await ui.setHangulReading(answer,{via});if(tell)synkMe?.pick('script',answer==='reads');return saved;}
 catch(error){if(error.code==='REVISION_CONFLICT')showLifeRecovery();throw error;}
 finally{refreshLife();}
}
// 다시 연결·창으로 돌아옴: 계정 진도의 보낼 줄을 보내고, 시트가 열려 있지 않을 때만 계정 진도를 다시 읽는다(life.refresh —
// 한 번에 하나, 보내는 사이 계정이 바뀌면 옛 진도를 다시 세우지 않는다). 손님·저장 충돌로 막힌 기록은 건드리지 않는다.
// 계정 진도를 1분 안에 읽어 세운 기록이면 보낼 줄만 보내고 다시 읽지 않는다(fresh) — 창을 오갈 때마다 시작 단추가 5초쯤 「기록 확인 중」으로 꺼지던 것
// (12-05). 게임을 연 뒤에는 그 한도를 풀어(openGame의 life.stale) 돌아올 때 전처럼 다시 읽는다.
// 다시 읽게 되면 그 직전에 홈에 알려(home.holdLearning) 새 계획이 설 때까지 앞 계획을 그대로 두고 시작 단추가 눌리게 한다 — 1분을 넘기거나 게임 뒤에
// 돌아오면 단추가 2.7초쯤 꺼졌다(12-05 라이브에서 잼). 그사이 누른 시작은 홈이 새 계획이 선 뒤에 연다. 옛 홈 모듈이 캐시에 남았으면 전처럼 꺼진다.
function refreshTutorAccount(){
 if(!client.snapshot||tutorStatus().blocked)return;
 return life.refresh({rebuild:()=>{if(home.openPanel())return false;home.holdLearning?.(life.owner);return true;},fresh:60000});
}
// 생활 진도: 계정 통로가 있으면 그 저장소·저장으로, 없으면 이 기기 저장소로. 계정 진도를 못 읽어 기기 기록으로 이어 갈 때(fallback)는 저장 줄이 그렇게 알린다.
function lifeProgressFor({owner,port,guard,fallback}){
 const progress=createLifeProgress({owner,mode:port?'account':'local',storage:port?.storage||localStorage,now:()=>Date.now(),guard,save:port?.flush,getSaveStatus:()=>lifeSaveStatus(port),onChange:refreshLife});
 if(!fallback)return progress;
 const status=progress.status;return Object.freeze({...progress,status:()=>({...status(),message:'계정 진도를 불러오지 못해 이 기기의 기록으로 이어 가요.'})});
}
// 배우기 화면(생활 화면 → 학습 화면 → 알림)을 세운다. keep으로 붙인 조각은 생활 세션이 그 기록과 함께 만든 반대 순서로 버린다(home 연결도 그때 끊는다).
function mountLifeLearning({owner,progress,keep}){
 let education=null,reminders=null;
 // Atlas 새 길(4-2 생활, 단계4_계획 §19-1 ① · ⑤): 입구를 생활 화면보다 먼저 세운다. 문서 시작 때 생활 코치를 열어(M7 — 홈의 첫 그림을
 // 막지 않는다) 진도에 「돌아온 복습」 판정을 넣고(world-life-next watchLifeDue — 홈 칩 · 튜터 · 홈 후보 · 알림이 같은 목록을 읽는다), 생활 화면은
 // 새 판 겉으로 적는다(learning.next).
 const atlasNext=keep('atlasNext',lazyAtlasNext(owner));
 const lifeDue=progress&&typeof worldLearning.life.watchLifeDue==='function'?keep('lifeDue',worldLearning.life.watchLifeDue({open:()=>atlasNext.lifeCoach(),retired:(coach,fn)=>atlasNext.retired(coach,fn),reopened:fn=>atlasNext.reopened(fn),progress,lessons:LESSONS,note:(kind,outcome)=>atlasNext.note(kind,outcome)})):null;
 const lifeNext=lifeDue?{coach:()=>lifeDue.coach(),retired:(coach,fn)=>atlasNext.retired(coach,fn),note:(kind,outcome)=>atlasNext.note(kind,outcome),nextAt:id=>lifeDue.nextAt(id),state:()=>lifeDue.state(),closed:()=>learningClosed()}:null;
 // 새 길 홈(4-3 — 단계4_계획 §20-4): 생활 판정이 있을 때만. 홈은 생활 판정의 판을 따르고(ask — 열지 못한 판이면 단추를 누를 때 다시 묻는다), 홈 코치 ·
 // 플래너는 입구가 준다. 「내 성향」 답과 손님이 열 수 있는 게임은 createPlan과 같은 값이다.
 const homeNext=lifeDue?{coach:pool=>atlasNext.homeCoach(pool),planner:()=>atlasNext.homePlanner(),retired:(coach,fn)=>atlasNext.retired(coach,fn),planLog:coach=>atlasNext.planLog(coach),lookback:coach=>atlasNext.lookbackOf(coach),firstAnswers:coach=>atlasNext.firstAnswersOf(coach),note:(kind,outcome)=>atlasNext.note(kind,outcome),life:()=>lifeDue.state(),ask:()=>lifeDue.coach(),
  judge:(snapshot,now)=>lifeDue.judge(snapshot,now),answers:()=>life.answers,openGames:()=>operating&&!client.snapshot?guestGames():null,
  // 줄이 없는 날(다 한 날 · 상한 날)의 「다음 연습」은 생활 팩으로 · 홈 계획을 새로 그린 뒤 보고 있는 허브 포스터를 맞춘다(§20-8).
  packs:()=>life.ui?.packs?.(),painted:()=>{life.ui?.syncToday?.();if(typeof school!=='undefined')school?.refresh?.();}}:null;
 // 입장 때 준비한 한글 옮기기 통로도 이 생활 기록에 딸린다. 계정 변경·다시 세우기·pagehide에서 함께 버린다.
 keep('hangulMigration',null,()=>{const port=hangulMigrationPort;hangulMigrationPort=null;port?.dispose();});
 const ui=keep('ui',createLifeExperience({home,getProgress:()=>life.progress,asset:path=>worldUrl('brand-opening/assets/'+path),show:(title,html,options)=>show(title,html,options.type,{eyebrow:options.eyebrow,nav:options.nav}),onSummary:value=>{if(value?.owner===owner)homeLife=value;education?.refresh();queueMicrotask(repaintWritingRow);},onNext:()=>education?.next(),presentation:()=>education?.presentation(),
  // TOPIK II를 목표로 저장한 학생(이번 주 계획이 TOPIK II)은 쓰기 연습 줄이 생활 팩 위에 온다(10-22 — 첫 연락 메일·신청 페이지가 약속하는 무료 연습). 그 밖에는 아래 줄 그대로.
  leadRows:print=>education?.examType?.()==='topik2'?writingRow(print):'',
  moreRows:print=>[education?.planRow?.(print),education?.examType?.()==='topik2'?'':writingRow(print),speakingModule?.speakingRow?.(print),reminders?.askMarkup()].filter(Boolean).join(''),positionTotal:()=>education?.positionTotal?.(),
  // 새 길 홈의 세 줄(4-3 — 단계4_계획 §20-8): 허브 「지금 할 일」 포스터가 홈의 단추가 지금 열 줄을 따른다.
  today:()=>education?.today?.()??null,
  // 배움의 거울(Atlas × WORLD D, 11-08 — life-trail.mjs): 생활 화면이 먼저 서므로 학습 호스트는 늦게 읽는다.
  learning:{coach:()=>education?.lifeLearning?.coach()??null,prepare:()=>education?.lifeLearning?.prepare(),life:worldLearning.life,...(lifeNext?{next:lifeNext}:{})}}));
 // 공개판(계정 모드)의 손님은 GUEST_GAMES와 체험이 남은 게임만 바로 열고 나머지는 로그인부터 연다(launchGame). 추천도 같은 목록을 써야 로그인 창을 맴돌지 않는다.
 // 「내 성향」 답(life.answers)은 이 주인의 것이 늦게 와도 그때부터 쓴다.
 // 새 길이면 생활 복습 후보도 진도에 넣은 판정(lifeDue)에서 고른다(§19-1 ⑤ M8 — 확인 중이면 복습 후보 없음).
 const createPlan=options=>createWorldLearningPlan({...options,answers:life.answers,openGames:operating&&!client.snapshot?guestGames():null,...(lifeDue?{due:lifeDue.judge(options.progress,Number.isFinite(+options.now)?+options.now:Date.now())}:{})});
 // 내 위치(10-19 결정): 짧은 진단 듣기 문항의 녹음은 게임 폴더(korean-runner·korean-rhythm)에서 부른다.
 education=keep('education',createWorldEducation({home,getProgress:()=>life.progress,engine:worldLearning,createPlan,target:window,position:worldPosition,audioUrl:worldUrl,responses:responsesOn,
  atlasNext,
  homeNext,
  closed:learningClosed,
  // 홈을 다시 그릴 때마다 — 시험 점검 카드의 판정이 바뀌었으면 열린 카드에 시험 형식 단추를 더한다(4-4d §21-23의 5).
  mockChanged:()=>reminders?.examChanged?.(),
  readHangulProgress:operating&&owner!=='guest'?async()=>{
   const port=await account.prepareHangulProgress({storage:localStorage,target:window});
   try{return port.read();}finally{port.dispose();}
  }:null,
  launchGame,startLesson:id=>ui.start(id),startReview:(id,ids)=>ui.reviewStart(id,ids),
  // 시험 계획(10-20): 온라인 반 「이번 주 과제」를 그 주의 연습으로 먼저 세고, TOPIK II 쓰기 연습은 문항이 열렸을 때만 계획에 넣는다.
  readClasswork:classworkThisWeek,writingPractice:{candidates:()=>writingReady()?writingCandidates({storage:localStorage,owner:writingOwnerId()}):[],open:route=>openWriting({dataset:{writingRoute:route}}),attempts:()=>readWritingSummary({storage:localStorage,owner:writingOwnerId()}).times},
  // 말하기 연습(10-21 공개 판 · 기본 켜짐): 모듈이 문항을 읽은 뒤에만 시험 정보의 「말하기 평가도 준비해요」(이 기기 기록)와 이번 주 계획의 말하기 칸이 생긴다
  // (이 기기에서 끄는 스위치를 켰으면 모듈을 부르지 않아 지금과 같다 — 아래 speakingOn).
  // 이 파일은 모듈을 정적으로 부르지 않으므로 그 모듈의 읽기·쓰기 함수를 감싸 넘긴다. owner는 학습 화면의 주인(계정·손님)이다.
  // 후보에는 그 유형이 열 문항의 Core target을 단다(Strata 말하기 조회가 있을 때 — Atlas × WORLD E §4-4), 이번 주 셈에는 홈 코치의 사건을 넘겨
  // 다른 기기에서 한 말하기도 센다(§4-5). 공개 직후 옛 말하기 모듈이 캐시에 남으면 새 함수가 없어 지금처럼 돈다.
  speakingPractice:{available:()=>!!speakingModule?.speakingReady(),candidates:()=>speakingModule?.speakingReady()?(speakingModule.speakingCandidates?.({measure:worldLearning.speaking?.measure})??speakingModule.SPEAKING_CANDIDATES.filter(row=>row.exam==='speaking')):[],
   chosen:owner=>!!speakingModule&&speakingModule.readSpeakingExam({storage:localStorage,owner}),choose:(owner,on)=>!!speakingModule&&speakingModule.writeSpeakingExam({storage:localStorage,owner,on}),
   week:(owner,week,events)=>speakingModule?speakingModule.speakingWeek({storage:localStorage,owner,week,events}):null,open:route=>openSpeaking({dataset:{speakingRoute:route}})},
  prepare:()=>prepareLearningHost(),
  // 싱크타운 「마을 준비 확인」(학습·개인화 다리 §4-2): 판정은 서버(town/check), 판은 진단과 같다. 계정 모드에서만.
  town:operating&&owner!=='guest'?{kit:worldTownCheck,check:body=>client.request('town/check',{method:'POST',body}),open:()=>town(),
   passed:result=>{townEntry=result;},evidence:()=>quietTownCheck()}:null}),value=>{value.dispose();home.connectEducation?.(null);home.connectPlayLevel?.(null);});
 home.connectEducation?.(education);window.__synkEducation=education;
 // 게시판 해독 해금(11-04): TOPIK II 첫 답 기록은 코치에 있고 홈 진도에는 없어 여기서 잇는다.
 home.connectPlayLevel?.(()=>{const evidence=education.townEvidence?.();return worldTownCheck.topik2Near({events:evidence?.events||[],evidenceComplete:evidence?.evidenceComplete===true});});
 // 학습 알림(10-19 결정 · 1단 기기 예약, world-reminder-device.mjs): 주인마다 이 기기에 따로 두고, 무엇을 알릴지는 복습 일정·이번 주 시험 계획·Core 추천에서 읽는다.
 // 「공부한 시각」은 읽기 전용 학습 기록(trail)에서 읽는다. 주인이 바뀔 때 보내지 않은 예약을 지우는 일(forgetPending)은 생활 세션이 한다.
 // 손님 기기 코치는 다른 WORLD 코치처럼 재확인을 지키며 접는다(followups) — 읽기만 하지만 놓을 때(dispose)의 마지막 저장이 장부를 접을 수 있다.
 keep('trail',createTrailTimes({host:()=>window.SYNKLearningHost||null,
  make:source=>source?source.createGame({gameId:'world-reminders'},worldLearning.engine.createGame,worldLearning.createLearningSync)
   :owner==='guest'?worldLearning.engine.createGame({gameId:'world-reminders',storage:localStorage,followups:true}):null}));
 reminders=keep('reminders',createWorldReminders({owner,storage:localStorage,target:window,read:reminderInputs,open:openReminder,
  // 시험 점검 카드: 이름은 옛 뜻을 지키고 새 뜻에는 새 이름을 붙인다(③ 공개 직후 캐시에 남은 옛 알림 모듈과 섞일 때를 막는다).
  // canMock은 옛 뜻(시험 형식 입구가 있는 화면인가 — 옛 알림 모듈이 주 단추 글을 이것으로 고른다), mockNow는 새 뜻(4-4d §21-23의 5 — 셸이 낸 판정,
  // 새 길이면 홈 코치로 지금 열 수 있는가). mockNow를 넘기는 셸만 두 단추(exam-mock · exam-check)를 안다. 판정이 바뀌면 열린 카드에 단추를 더한다(panel).
  canMock:()=>typeof education?.mock==='function',
  mockNow:()=>typeof education?.mockReady==='function'?education.mockReady()===true:typeof education?.mock==='function',panel:()=>home.openPanel?.()??null,
  show:(title,html)=>show(title,html,'world-reminder'),toast:message=>home.toast(message),repaint:repaintReminderCard,push:owner==='guest'?null:worldPush,pushFeature:pushOn,close}),value=>{value.dispose();home.connectReminders?.(null);});
 home.connectReminders?.(reminders);window.__synkReminders=reminders;reminders.schedule();
 window.__synkLife=ui;
}
// 알림 계획의 입력: 생활 복습이 돌아오는 때 · ①의 이번 주 시험 계획과 시험 정보(추천과 같이 세운 examPlan) · 공부한 시각 · 한글 단계인지.
function reminderInputs(){
 const progress=life.progress;if(!progress)return null;
 const snapshot=progress.exportSnapshot(),examPlan=life.education?.metrics?.().plan?.examPlan||null,exam=examPlan?.exam||null;
 // 새 길(4-2 — §19-1 ⑤): 진도에 넣은 「돌아온 복습」 판정의 때들(돌아온 것 · 앞으로 열릴 것). 확인 중이면 복습 알림을 잡지 않는다 — 엔진이 되면 진도가 다시 부른다.
 // 판정이 없으면 진도의 dueAt이다. 「돌아올 것이 있는가」는 복습 기록이 있는가다.
 const judged=life.lifeDue?.judge(snapshot,Date.now())??null,records=Object.values(snapshot.reviews||{});
 const reviews=judged?(judged.state==='engine'?[...judged.times]:[]):records.map(review=>review?.dueAt).filter(Number.isFinite);
 // 확인 중의 빈 reviews는 「복습이 없다」가 아니라 「아직 모른다」다 — 2단 서버 요약으로 보내면 서버가 아는 복습 때를 지운다(§24-2).
 return {reviews,reviewsPending:!!judged&&judged.state!=='engine',exam,examPlan,studyTimes:studyTimes(snapshot),hangulStage:snapshot.hangul?.answer==='new',hasReturn:(judged?records.length>0:reviews.length>0)||typeof exam?.date==='string'&&exam.date.length===10};
}
// 공부한 시각(「그날 이미 공부했는지」와 공부하던 시간대): 학습 기록(Trail)의 답 · 생활 레슨·복습의 답 · 쓰기 점검.
// 학습 기록은 읽기 전용 코치로 읽는다(쓰지 않는다 — world-reminder-device.mjs createTrailTimes, 게임 판이 닫혀 코치가 끊기면 다시 만든다).
// 게임 판 도중처럼 못 읽는 때는 생활·쓰기 시각만 쓴다.
function studyTimes(snapshot){
 const times=[],add=value=>{const at=typeof value==='string'?Date.parse(value):value;if(Number.isFinite(at))times.push(at);};
 for(const lesson of Object.values(snapshot?.lessons||{}))for(const answer of Object.values(lesson?.answers||{}))add(answer?.at);
 for(const answer of Object.values(snapshot?.activeReview?.answers||{}))add(answer?.at);
 for(const day of Object.values(snapshot?.daily?.days||{}))for(const item of Object.values(day?.items||{}))add(item?.observedAt);
 for(const at of life.trail?.read()||[])add(at);
 try{for(const at of readWritingSummary({storage:localStorage,owner:writingOwnerId()}).times)add(at);}catch{}
 try{for(const at of cafeTimes({storage:localStorage,owner:writingOwnerId()}))add(at);}catch{}
 // 말하기 연습(모듈을 불렀을 때만): 이번 주 계획의 말하기 칸도 남은 연습으로 세므로, 말한 날은 그날 이미 공부한 날이다.
 try{if(speakingModule)for(const at of speakingModule.readSpeakingSummary({storage:localStorage,owner:writingOwnerId()}).times)add(at);}catch{}
 return times;
}
// 알림을 누르면 그 알림이 가리키는 자리로: 돌아온 복습은 나의 복습 화면, 이번 주 연습은 이번 주 계획, 시험 점검 카드의 주 단추는
// 시험 형식 연습(미니 모의, ④ education.mock — 열 수 없으면 그쪽이 알리고 내 위치로 간다), 짧은 진단 단추(exam-check)는 짧은 진단. 두 단추는 그린 때 고른
// 대상을 그대로 연다 — 누른 때 「education.mock이 있는가」로 다시 고르지 않는다(4-4d §21-23의 5 · 설계 다시 검수 A1 · A2). 옛 이름 exam-start는 옛 뜻
// 그대로 남긴다 — ③ 공개 직후 캐시에 남은 옛 알림 모듈이 그린 주 단추이고, 누른 때 고른다.
// (추천 「다음 연습」으로 바로 보내면 목표를 아직 정하지 않은 학생에게 목표 창이 먼저 떠서, 알림이 말한 자리와 달라진다.)
function openReminder(kind){
 const run=task=>void Promise.resolve().then(task).catch(e=>home.toast(errorText(e)));
 if(kind==='plan')return run(()=>life.education?.plan?.());
 if(kind==='exam-mock')return run(()=>life.education?.mock?.());
 if(kind==='exam-check')return run(()=>life.education?.position?.({start:true}));
 if(kind==='exam-start')return run(()=>{const education=life.education;return typeof education?.mock==='function'?education.mock():education?.position?.({start:true});});
 return run(()=>openLife('review'));
}
// 2단 알림으로 들어온 자리를 연다: 입구가 끝나고(튜터 고르기 등) 그 주인의 학습이 준비된 뒤에만. 손님이면 한 번 로그인 안내만 하고 기다린다.
function openReminderLink(){
 let link=null;try{link=JSON.parse(sessionStorage.getItem(REMINDER_LINK)||'null');}catch{link=null;}
 if(!link||!['review','plan','exam'].includes(link.kind))return;
 if(!(Date.now()-Number(link.at)<=30*60000)){try{sessionStorage.removeItem(REMINDER_LINK);}catch{}return;}
 if(!worldRequested||entryGate?.state().phase!=='ready'||!life.reminders||!life.mounted)return;
 if(life.owner==='guest'){if(!link.told){home.toast(t('reminder.push.signin'));try{sessionStorage.setItem(REMINDER_LINK,JSON.stringify({...link,told:true}));}catch{}}return;}
 try{sessionStorage.removeItem(REMINDER_LINK);}catch{}
 life.reminders.openKind(link.kind);
}
// 묻는 카드에 답하면 배우기 판을 다시 그려 카드를 거둔다.
function repaintReminderCard(){if(life.ui&&document.querySelector('#world-panel[open] #panel-content .life-hub'))life.ui.packs();}
// 시험 계획이 먼저 세는 온라인 반 「이번 주 과제」(교사 배정, classroom-homework.mjs와 같은 주차·제출 기준): 이번 주 읽기·쓰기 갈래와 낸 것.
// 반이 없거나 과제를 읽지 못하면 빈 목록이다(계획은 반 과제 없이 짠다). 시각은 서버 시계를 쓴다(기기 시계가 틀린 폰).
async function classworkThisWeek(){
 if(!operating||!client.snapshot||!account?.supportsHomework)return [];
 try{
  const reply=await account.readHomework(),at=Date.parse(reply?.serverTime),now=Number.isFinite(at)?at:Date.now();
  return (Array.isArray(reply?.classes)?reply.classes:[]).filter(c=>c&&!c.readOnly&&c.startsOn).flatMap(c=>{const week=homeworkWeek({startsOn:c.startsOn,weeks:c.weeks,now}),sent=Array.isArray(c.submissions)?c.submissions:[];
   return week.phase==='active'?['reading','writing'].map(kind=>({kind,done:sent.some(row=>row?.week===week.week&&row?.kind===kind)})):[];});
 }catch{return [];}
}
// 쓰기 연습(TOPIK II 51~54, world-writing-practice.mjs): 손님도 쓰고 규칙 점검·예시답을 본다(이 기기 기록).
// 자동 피드백은 계정 모드에서 로그인했고 그 통로가 있을 때만 붙이고, 서버 플래그가 꺼져 있으면 단추가 나오지 않는다.
// 계정이 바뀌면 새로 만든다(쓰던 글·코치는 계정별). 계획 카드는 data-writing-route(예: writing:54)로 그 과제를 연다.
const writingOwnerId=()=>client?.snapshot?.accountId||'guest';
// 배우기 판의 쓰기 줄은 열린 문항이 있을 때만 보이므로 문항 은행을 미리 읽어 둔다(작은 JSON 하나).
// 줄의 자리(생활 팩 위 EXAM · 아래 MORE)는 그리는 순간의 이번 주 계획으로 정하므로, 학습 기록을 읽는 사이(계획 없음)에 연 판은
// 계획이 선 뒤(생활 진도가 바뀔 때마다 onSummary) 자리가 다르면 다시 그린다(10-22 검수 P3). 앞에서 부르므로 함수 선언으로 둔다.
function repaintWritingRow(){
 const ui=life.ui;
 if(!writingReady()||!ui||!document.querySelector('#world-panel[open] #panel-content .life-hub'))return;
 const row=document.querySelector('#panel-content [data-world="writing"]');
 if(!row||!!row.closest('.life-lead-rows')!==(life.education?.examType?.()==='topik2'))ui.packs();
}
void loadWritingBank().then(repaintWritingRow).catch(()=>{});
window.addEventListener('synk-writing-ready',repaintWritingRow);
// 시험 계획(TOPIK II)의 쓰기 칸은 열린 문항이 있을 때만 생기므로, 은행이 늦게 열리면 추천·계획을 다시 세운다(10-21 검수).
// 열려 있는 이번 주 계획·내 위치 판도 다시 그린다(10-22 — 바로가기로 계획이 문항보다 먼저 열리면 쓰기 칸이 빠진 채 남았다).
const writingBankReady=()=>{life.education?.refresh();life.education?.repaint?.();};
void loadWritingBank().then(()=>{if(writingReady())writingBankReady();}).catch(()=>{});
window.addEventListener('synk-writing-ready',writingBankReady);
// 연습 화면(쓰기 · 말하기)의 코치 함수 — 계정이면 학습 통로(SYNKLearningHost)의 코치, 손님이면 기기 코치. 계정 통로는 게임을 열 때마다 새로 열리고 옛 통로의
// 코치는 던진다(prepareGame) — 통로가 바뀌었거나 같은 통로에서 코치가 끝났으면(판 닫힘 · 메모리 동기화 차단 — 불러 보면 던진다) 새로 받는다. 붙들면 그 페이지에서
// 게임을 한 번 연 뒤의 기록이 조용히 계정에 안 남는다(배우기 화면 coachFor와 같은 길 — Atlas × WORLD E §4-3, 쓰기는 11-09 Edge로 재현). 끝난 코치는 놓는다(계정 통로의
// 코치는 disconnect, 기기 코치는 dispose만 있다). 손님 코치는 재확인을 지키며 접는다(followups — 옵션 없이 접으면 그 기기의 재확인이 사라진다, 계정 길은 통로가 준다).
// 다른 계정이 되면 null이다(옛 계정의 늦은 기록이 새 계정 코치로 가지 않는다). release()는 연습 화면을 새로 만들 때 옛 코치를 놓는다.
const releaseCoach=coach=>{try{(coach?.disconnect||coach?.dispose)?.();}catch{}};
function practiceCoach(gameId,owner){
 let coach=null,coachHost=null;
 const get=()=>{if(writingOwnerId()!==owner)return null;const source=window.SYNKLearningHost||null;if(coach&&coachHost===source){try{coach.events();return coach;}catch{}}
  releaseCoach(coach);coach=null;coachHost=source;if(!source&&owner!=='guest')return null;
  coach=source?source.createGame({gameId},worldLearning.engine.createGame,worldLearning.createLearningSync):worldLearning.engine.createGame({gameId,storage:localStorage,followups:true});return coach;};
 get.release=()=>{releaseCoach(coach);coach=null;coachHost=null;};
 return get;
}
let writingCoach=null,speakingCoach=null;
// 쓰기를 열 때 계정 학습 통로가 없으면 연다(말하기와 같은 준비 — 세션 시작의 준비가 실패했거나 아직이어도 점검 기록이 계정을 따라간다).
function openWriting(button){
 const owner=writingOwnerId();
 void prepareLearningHost().catch(()=>{});
 if(!writing||writingOwner!==owner){
  writing?.dispose();writingCoach?.release();writingOwner=owner;writingCoach=practiceCoach('world-writing',owner);
  const feedback=operating&&client.snapshot&&account?.supportsWriting?{status:()=>account.writingRequest({action:'status'}),request:payload=>account.writingRequest(payload)}:null;
  writing=createWritingPractice({show:(title,html)=>show(title,html,'world-writing'),home,getOwner:writingOwnerId,feedback,coach:writingCoach});
 }
 return writing.open(button?.dataset?.writingRoute||'writing');
}
// 말하기 연습(10-21 공개 판, world-speaking-practice.mjs · 설계 qa/speaking-pilot-20261021/설계.md): 플래그 없이 모듈을 동적으로 불러 문항을 읽으면
// 배우기 판에 줄을 더한다. 끄는 비상 스위치는 이 기기 설정 synk.world.speaking.preview=0 하나다(화면 글 없음) — 그 기기에서는 모듈을 부르지 않는다.
// 자동 피드백 통로: 계정 모드는 SYNK-talk world-speaking 함수(account.speakingRequest, 웹만 — 쓰기 연습과 같은 규칙), 리허설은 로컬 개발 서버의
// /api/world/speaking. 로그인해야 붙고, 서버 플래그가 꺼져 있거나 문항 판이 다르면 단추 없이 스스로 확인만 보인다.
let speakingModule=null,speaking=null,speakingOwner=null;
const speakingOn=(()=>{try{return localStorage.getItem('synk.world.speaking.preview')!=='0';}catch{return true;}})();
const repaintSpeakingRow=()=>{if(life.ui&&document.querySelector('#world-panel[open] #panel-content .life-hub')&&!document.querySelector('#panel-content [data-world="speaking"]'))life.ui.packs();};
// 은행을 다 읽으면 배우기 줄을 그리고, 추천·이번 주 계획을 다시 세운다 — 시험 정보에서 말하기를 고른 학생의 말하기 칸은 문항이 열려야 생긴다(쓰기와 같다).
if(speakingOn)void import('./world-speaking-practice.mjs').then(module=>{speakingModule=module;return module.loadSpeakingBank();}).then(()=>{repaintSpeakingRow();life.education?.refresh();}).catch(()=>{});
// 「제2의 나」 내 사진으로 만들기(11-04 시범, me2-photo.mjs · 설계 docs/제2의나_사진아바타_일괄처리_설계_20261103.md): 초대한 성인만 — 서버 status가 ok일 때만 모듈을 불러 내 정보 시트에 줄을 더한다.
// 초대 주소는 ?me2=1. 그 밖의 학생에게는 줄도 모듈도 없다(요청 한 번만 나간다). 계정 모드 웹에서만이다.
let me2Module=null,me2=null,me2Owner=null;
// 로그인은 전체 페이지 이동이고 돌아오는 주소에 쿼리가 없다 — 초대 링크의 첫 방문은 로그인 전일 때가 많아, ?drama=1처럼 이 탭에 30분 남겨 두었다가 로그인한 뒤 한 번 연다.
const me2Requested=(()=>{try{const q=new URLSearchParams(location.search);if(keep4Asked){sessionStorage.removeItem(ME2_PENDING);return false;}if(q.get('me2')==='1')sessionStorage.setItem(ME2_PENDING,String(Date.now()));else if(q.get('wardrobe')==='1'||q.get('cafe')==='1'||q.has('exam')||q.get('drama')==='1'){sessionStorage.removeItem(ME2_PENDING);return false;}const at=Number(sessionStorage.getItem(ME2_PENDING));if(at&&Date.now()-at<30*60000)return true;sessionStorage.removeItem(ME2_PENDING);}catch{return new URLSearchParams(location.search).get('me2')==='1';}return false;})();
const me2Allowed=()=>operating&&!!account?.supportsMe2&&!!client.snapshot;
// 서울행 「내 사진으로」 칸과 맞춤 앞면의 얼굴 원이 함께 쓰는 status. 기다리는 사이 계정이 바뀌었으면 null(앞 계정의 사진을 새 계정에 넣지 않는다).
async function me2Status(){if(!me2Allowed())return {status:'not_invited'};const owner=client.snapshot?.accountId,out=await account.me2Request({action:'status'});return client.snapshot?.accountId===owner&&!(out?.accountId&&out.accountId!==owner)?out:null;}
async function me2Host(){
 if(!me2Allowed())return null;
 me2Module??=await import('./me2-photo.mjs');
 const owner=client.snapshot?.accountId;
 if(!me2||me2Owner!==owner){me2?.dispose();me2Owner=owner;me2=me2Module.createMe2Photo({show:(title,html)=>show(title,html,'world-me2',{eyebrow:'SECOND ME'}),home,close,request:payload=>account.me2Request(payload)});}
 return me2;
}
async function openMe2(){const host=await me2Host();if(host)return host.open();if(!client.snapshot)signIn();}
async function addMe2Row(){
 if(!me2Allowed())return;
 const owner=client.snapshot?.accountId;
 let out;try{out=await account.me2Request({action:'status'});}catch{return;}
 if(!(out?.status==='ok'||(out?.status==='off'&&out.consent?.given)))return;
 let host;try{host=await me2Host();}catch{return;}
 const place=document.querySelector('#panel-content .ws-me');
 // 기다리는 사이 계정이 바뀌었으면 앞 계정의 줄 · 사진을 새 계정 시트에 넣지 않는다.
 if(client.snapshot?.accountId!==owner||(out.accountId&&out.accountId!==owner))return;
 if(host&&place&&screen==='world-profile'&&!place.querySelector('.me2-row'))place.querySelector('.ws-me-id')?.insertAdjacentHTML('afterend',host.rowHtml(out.me?.chosen_url));
}
// 계정 학습 통로(SYNKLearningHost)를 아직 안 열었으면 연다. 열린 게임을 멈추는 prepareGame은 통로가 없을 때만, 동시에 부르면 한 번만 부른다.
// 홈 「다음 할 일」 · 생활 레슨과 말하기 연습이 같은 함수를 쓴다 — 말하기를 바로 열어도 기록이 계정을 따라가게(Atlas × WORLD E 설계 §4-3).
let hostPreparing=null;
function prepareLearningHost(){
 if(!operating||!client.snapshot||window.SYNKLearningHost)return Promise.resolve();
 return hostPreparing||=Promise.resolve().then(()=>account.prepareGame({target:window,fresh:true})).finally(()=>{hostPreparing=null;});
}
function openSpeaking(button){
 if(!speakingModule)return;
 const owner=writingOwnerId();
 void prepareLearningHost().catch(()=>{});
 if(!speaking||speakingOwner!==owner){
  speaking?.dispose();speakingCoach?.release();speakingOwner=owner;speakingCoach=practiceCoach('world-speaking',owner);
  const feedback=operating?(client.snapshot&&account?.supportsSpeaking?{status:()=>account.speakingRequest({action:'status'}),request:payload=>account.speakingRequest(payload)}:null)
   :client?.snapshot?{status:()=>client.request('speaking',{method:'POST',body:{action:'status'}}),request:payload=>client.request('speaking',{method:'POST',body:payload})}:null;
  // measure: Strata 말하기 층의 측정 조회(계정 묶음의 worldLearning.speaking). 옛 묶음이면 없어 기기 기록만 남는다(E §4-3). 코치는 쓰기와 같은 practiceCoach다.
  speaking=speakingModule.createSpeakingPractice({show:(title,html)=>show(title,html,'world-speaking',{eyebrow:'SPEAKING'}),home,getOwner:writingOwnerId,tutor:()=>home.tutor?.()?.tutor||null,feedback,measure:worldLearning.speaking?.measure,
   coach:speakingCoach});
 }
 return speaking.open(button?.dataset?.speakingRoute||'speaking');
}
// 생활 진도 통로가 저장 충돌·거절 상태면 그 확인 창부터(openLife·openExamLink).
const lifeBlocked=()=>{const status=life.port?.status();return !!status&&(status.phase==='conflict'||!!status.rejected);};
// 생활 기록 자체가 받지 않은 기록이 있거나 갈렸나. 다른 놀이의 갈림만이면 거짓이라 놀이 판의 고르기 창으로 간다(그 창은 모든 갈림을 고를 수 있다).
const lifeKeyBlocked=()=>{const status=life.port?.status();return !!status&&(!!status.rejected||(status.phase==='conflict'&&!!life.port.lifeConflict?.()));};
async function openLife(method,...args){
 let ready=life.ensure(),epoch=life.epoch;await ready;
 // 지금 기록을 세우지 못했으면(onError — 홈은 읽지 못한 상태) 한 번 다시 세운다. 그 사이 기록이 바뀌었으면 열지 않는다.
 if(epoch===life.epoch&&!life.mounted&&!life.closed){ready=life.reload();epoch=life.epoch;await ready;}
 const ui=life.ui;
 if(epoch!==life.epoch||!ui)return;
 if(lifeBlocked()){showLifeRecovery();return;}
 ui[method]?.(...args);
}
// ?exam= 바로가기: 학습 목표가 사는 생활 진도가 준비된 뒤 연다(저장이 엇갈렸으면 그 확인부터 — openLife와 같다). 저장은 학생이 목표 창에서 할 때만이다.
async function openExamLink(){
 const ready=life.ensure(),epoch=life.epoch;await ready;
 const education=life.education;
 if(epoch!==life.epoch||!education)return;
 if(lifeBlocked()){showLifeRecovery();return;}
 // 공개 직후 10분 캐시로 옛 목표 창 모듈이 붙어 있으면 examLink가 없다 — 그때는 지금처럼 홈.
 return education.examLink?.(examRequested);
}
// 저장 충돌 확인 창의 선택: 저장 통로로 고른 쪽을 정한 뒤(고르지 않은 쪽에만 있던 시즌 1의 사실은 그 고름의 쓰기에 함께 싣는다), 생활 세션이 열려 있는 계정 통로로 진도와 배우기 화면만 다시 세운다(life.remount).
async function resolveLife(button){
 const port=life.port,epoch=life.epoch;if(!port)return;
 document.querySelectorAll('[data-world="life-resolve"]').forEach(node=>node.disabled=true);
 // 고르기가 적용됐으면 창을 닫았거나 보내기가 끊겼어도 같은 세대에서 기록을 다시 세우고 든 것을 채운다. 옛 기록으로 다음 쓰기를 하지 않기 위해서다. 창이 떠 있는지는 화면 일에만 쓴다.
 const shown=()=>home.openPanel()==='life-recovery';
 const rebuild=async()=>{if(!life.remount(epoch))return false;await season1.settle().catch(()=>{});return epoch===life.epoch;};
 // 서울행 틀이 떠 있으면 앞 틀이 모아 둔 쓰기를 버리고 저장된 내 길로 옮겨 간다(다시 세운 기록 위에 옛 값을 쓰지 않게). 창이 닫혔거나 보내기만 끊긴 때도 같다.
 const road=()=>{if(ep2On()&&seoul?.open)seoul.savedRoad();};
 try{
  await season1.resolve(button.dataset.choice);
  if(epoch!==life.epoch||life.port!==port)return;
  if(port.status().rejected||port.status().phase==='conflict'){if(shown()){life.recoveryShown=false;showLifeRecovery();}return;}
  const open=shown();
  if(!await rebuild())return;
  restoreTutor();if(!open){road();refreshLife();return;}
  // 서울행 틀이 떠 있으면 앞 틀이 모아 둔 쓰기를 버리고 저장된 내 길로 옮겨 간다(그것이 닫힌 뒤에 입장 관문이 열린다).
  if(ep2On()&&seoul?.open)seoul.savedRoad();close();refreshLife();if(worldRequested&&entryGate?.state().phase==='error')void entryGate.start();
 }catch(error){
  if(epoch!==life.epoch)return;
  // 고른 값이 보낼 목록에 적힌 뒤의 오류(applied, 보내기 끊김)면 고른 것은 이미 이 기기의 기록이다. 새로 갈리지 않았으면 그때도 기록을 다시 세운다.
  // 적기 전의 오류는 고르기 전 그대로라 다시 세우지 않는다.
  const status=error?.applied&&life.port===port?port.status():null;
  if(status&&!status.rejected&&status.phase!=='conflict'&&await rebuild()){restoreTutor();road();refreshLife();}
  if(shown()){home.toast(error.message||'아직 진도를 저장하지 못했어요.');document.querySelectorAll('[data-world="life-resolve"]').forEach(node=>node.disabled=false);}
 }
}
function welcome(){show('SYNK LEVEL 시작하기',`<div class="welcome-art"><img src="${welcomePhoto()}" alt="집 문 앞에서 손을 흔드는 세 친구" width="512" height="512"><span>HELLO</span></div><p class="welcome-lead">놀이로 한국어를 배우고, 차림을 꾸며요.</p><p class="panel-description">계정으로 시작하면 차림과 놀이 기록이 이어져요.</p><div class="world-actions"><button class="felt-button" data-world="sign-in">내 계정으로 시작하기 <span aria-hidden="true">→</span></button><button class="plain-button" data-world="guest">먼저 둘러보기</button></div><p class="dialog-note">${operating?'SYNK ID로 로그인하면 첫 놀이, 차림, 동네 기록이 한 계정에 이어져요.':'이 개발판은 테스트 계정으로 저장과 이어 하기를 확인해요. 실제 SYNK 계정은 바뀌지 않아요.'}</p>`,'world-welcome');}
// 계정 연결은 열쇠와 꼬리표 펠트 사진(흰 인화지) 한 장으로 보인다. 캐릭터는 튜터가 말하는 자리에만 쓴다.
const accountPrint=()=>`<span class="world-account-mascot w-print"><img src="${worldUrl('brand-opening/assets/world-felt/account.webp')}" alt="" width="640" height="640"></span>`;
// 계정 연결 머리: 왼쪽 큰 글 한 줄 + 오른쪽 인화지(가운데 정렬 대신 한쪽으로 기울인 배치)
const signInHead=line=>`<div class="ws-signin-head"><p class="ws-lead">${line}</p>${accountPrint()}</div>`;
// trial: 체험 판을 마친 게임(launchGame·체험 결과의 로그인 단추가 넘긴다). 단추가 바로 부를 때는 단추 요소가 온다.
function signIn(trial,lead,guestLabel){if(operating){const game=typeof trial==='string'&&GUEST_TRIAL_GAMES.includes(trial)?games[trial]:null;show(t('account.title'),`<div class="ws-signin">${signInHead(game?t('account.trialLead',{title:game.title}):typeof lead==='string'?escape(lead):t('account.lead'))}${game?notice('TRIAL','info',t('account.trialTitle'),t('account.trialBody')):notice('ACCOUNT','info',t('account.oneId'),t('account.oneIdBody'))}<div class="world-actions"><button class="felt-button" data-world="account-login" data-world-submit>${t('account.login')}</button><button class="plain-button" data-world="guest">${typeof guestLabel==='string'?escape(guestLabel):t('account.guest')}</button></div></div>`,'world-signin');return;}show(t('account.title'),`<div class="ws-signin">${signInHead(t('account.testLead'))}${notice('REHEARSAL','info',t('account.testTitle'),t('account.testBody'))}<div class="world-actions"><button class="felt-button" data-world="login-a" data-world-submit>${t('account.testA')}</button><button class="plain-button" data-world="login-b" data-world-submit>${t('account.testB')}</button></div><p class="dialog-note">${t('account.testNote')}</p></div>`,'world-signin');}
async function login(account){accountActionPending=true;authBoundary++;entryGate?.invalidate();try{await client.signIn(account);sessionConfirmed=true;try{localStorage.setItem('synk-world-v1-welcomed','1');}catch{}close();home.toast(t('account.loaded'));if(worldRequested)await entryGate?.start();if(wardrobeRequested&&entryGate?.state().phase==='ready')wardrobe();}catch(e){home.toast(errorText(e));}finally{accountActionPending=false;}}
function about(){if(operating){show(t('account.aboutTitle'),`<div class="review-note"><p>${t('account.about1')}</p><p>${t('account.about2')}</p></div>`,'world-about');return;}show('SYNK LEVEL 소개','<div class="review-note"><p><strong>지금 되는 것</strong><br>테스트 계정으로 첫 문장 놀이를 마치고, 받은 목도리와 앞치마를 함께 입어요. 같은 계정의 다른 화면에서도 차림을 불러오고, 지금 차림을 3D 사진으로 남겨요.</p><p><strong>아직 확인할 것</strong><br>실제 SYNK 로그인, 설치형 앱 실행, 휴대폰 성능은 따로 확인해야 해요. 미니게임과 노래는 지금도 열 수 있어요.</p><p>이 개발판은 이 PC의 로컬 서버와 합성 계정만 써요. 운영 계정과 공개 앱은 바뀌지 않아요.</p></div>','world-about');}
async function photo(){
 if(home.isMaru){if(home.photo)await home.photo();else wardrobe();return;}
 if(!client.snapshot)return home.showPhoto();
 if(client.busy){home.toast('차림을 저장한 뒤 사진을 찍을 수 있어요.');return;}
 try{
  await client.refresh();const snap=client.snapshot;
  const names=Object.fromEntries(WARDROBE_ITEMS.map(i=>[i.id,i.name]));
  const items=Object.values(snap.avatar.slots).filter(id=>snap.inventory.some(item=>item.itemId===id)).map(id=>names[id]).filter(Boolean);
  home.showPhoto({verified:true,items:items.length?items:['몽글 기본 차림']});
  if(client.pending)home.toast('아직 저장하지 못한 변경은 빼고, 서버에 저장된 차림으로 찍었어요.');
 }catch(e){home.toast(errorText(e));}
}
// 동네 입구: 미리보기 그림(위 모노 라벨·LED 칩) + 한 줄 + LED 블록 + 흰 알약 하나. PC 가운데 넓은 판에서는 그림 왼쪽·글 오른쪽.
function townSheet({chip,lead,blocks,actions}){return `<div class="ws-wrap"><div class="ws-town"><figure class="ws-town-art"><img class="town-preview" src="assets/town.webp" alt="싱크타운 광장 그림"><figcaption><span class="ws-town-label">SYNK TOWN</span><span class="ws-chip"><i class="ws-led" data-tone="${chip.tone}"></i>${chip.text}</span></figcaption></figure><div class="ws-town-side"><p class="ws-lead">${lead}</p>${blocks}<div class="world-actions">${actions}</div></div></div></div>`;}
// 배우기가 「준비 중」인 문서(공개본)에서는 카페도 막힌다(world-learn-soon.mjs). 그때 시트는 앞 판의 글 그대로 지금 열리는 동네가 앞이고,
// 카페 단추는 둘째에 남아 누르면 준비 중 안내를 띄운다. 로컬 시험 서버는 <html data-learn-soon="off">라 카페가 열린다.
const cafeSoon=()=>LEARN_SOON&&document.documentElement?.dataset?.learnSoon!=='off';
const townLead=()=>cafeSoon()?'내 차림 그대로 동네를 걸어요. 찻집·공방·온실에 들러 이웃과 이야기해요.':'캠퍼스 카페에서 손님과 한국어로 이야기하고, 내 차림으로 동네도 걸어요.';
// 싱크타운에서 들어가는 두 곳. 첫 가게인 캠퍼스 카페가 앞이다.
function townDoors(){
 const doors=[['campus-cafe','캠퍼스 카페 문 열기'],['town-preview','내 차림으로 동네 열기']];if(cafeSoon())doors.reverse();
 return doors.map(([to,name],later)=>`<button class="${later?'plain':'felt'}-button" data-world="${to}">${name}${later?'':' <span aria-hidden="true">→</span>'}</button>`).join('');
}
// 입장 조회(town/entry)의 이유: learning-check(마을 준비 확인이 아직) · access(확인은 마쳤는데 체험·이용권이 없음).
// 이용권이 없다는 것을 한국어 미통과로 보이지 않는다(학습·개인화 다리 §4-2 · 마을 설계 §1-2). 급수·점수를 보이지 않는다.
let townEntry=null,quietTown=null;
const townSound=()=>{try{return life.progress?.learningProfileValues?.().audio!=='off';}catch{return true;}};
function townLocked(entry){
 if(entry.reason==='access'){show('싱크타운',townSheet({chip:{tone:'info',text:'이용권 확인'},lead:'마을 준비 확인은 마쳤어요.',blocks:notice('ACCESS','info','체험이나 이용권으로 열리는 곳이에요','이용권 안내는 준비하고 있어요. 열리면 여기에서 알려 드릴게요.'),actions:'<button class="plain-button" data-world="profile">내 계정 열기</button>'}),'world-town');return;}
 // 동기화를 끈 계정은 판정 창의 답을 그때 한 번 보낸다 — 시작 단추 옆에 그렇게 알린다(다리 §5-2). PC 앱은 본체가 그 경로를 알릴 때만 연다.
 const ready=account.supportsTownCheck&&typeof life.education?.townCheck==='function',synced=account.preferences()?.enabled===true;
 const blocks=notice('READY','check','마을 준비 확인','지금까지 푼 TOPIK 연습 답과 짧은 확인 문제로 마을을 즐길 준비가 됐는지 봐요. 점수나 급수는 보이지 않고, 몇 번이든 다시 할 수 있어요.')
  +(!account.supportsTownCheck?notice('PC','info','PC 앱에서는 아직 마을 준비 확인을 열 수 없어요','synk.im/world에서 확인을 마치면 여기서도 열려요.')
   :synced?'':notice('ANSWERS','info','확인에 쓰는 연습 답만 보내요','이 기기에서 푼 TOPIK 연습 답 가운데 확인에 쓰는 것만 이번에 한 번 보내요. 학습 기록 동기화는 지금처럼 꺼져 있고, 보낸 답은 확인에만 쓰고 저장하지 않아요.'));
 show('싱크타운',townSheet({chip:{tone:'check',text:'준비 확인'},lead:'짧은 확인으로 열 수 있어요.',blocks,actions:ready?'<button class="felt-button" data-world="town-check">마을 준비 확인 시작 <span aria-hidden="true">→</span></button>':'<button class="plain-button" data-world="profile">내 계정 열기</button>'}),'world-town');
}
// 진단·짧은 연습·시험 형식 연습이 끝났을 때(다리 §5-2 (나)): 이번에 본 입장 이유가 학습 확인이고 학습 동기화를 켠 계정만, 답을 싣지 않고
// 서버에 모인 사건으로 확인한다. 방금 낸 답이 서버에 닿도록 동기화를 잠깐 기다린다. 열리면 한 줄로 알린다.
function quietTownCheck(){
 if(!operating||townEntry?.reason!=='learning-check'||!account.supportsTownCheck||account.preferences()?.enabled!==true||quietTown)return;
 quietTown=(async()=>{
  for(const until=Date.now()+15000;Date.now()<until;){const state=window.SYNKLearningHost?.status?.();if(!state||!state.queued&&['synced','idle'].includes(state.phase))break;await new Promise(resolve=>setTimeout(resolve,500));}
  const body={bankHash:worldPosition?.topik?.hash||null,sound:townSound()};let result=await client.request('town/check',{method:'POST',body});
  // 30초 안이라 서버가 지난 결과와 retryAfterMs를 주면 그만큼 기다려 한 번 더 묻는다 — 낡은 결과로 「열렸어요」를 놓치지 않게(검수 F5).
  if(Number.isFinite(result?.retryAfterMs)&&result.retryAfterMs>0&&result.retryAfterMs<=30000){await new Promise(resolve=>setTimeout(resolve,result.retryAfterMs+300));result=await client.request('town/check',{method:'POST',body});}
  townEntry=result;if(result.allowed)home.toast('마을이 열렸어요. 싱크타운에서 들어갈 수 있어요.');
 })().catch(()=>{}).finally(()=>{quietTown=null;});
}
// 첫 장면 배치의 재료(다리 §4-3) — 타운이 첫 대화 전에 묻는다. 제안은 이 계정 학습 기록(내 기기)에서 한 번 셈하고, 고른 값은 입장 조회가 돌려준 것.
function townPlacement(){
 if(!townEntry?.allowed)return null;let suggestion=null;
 const suggest=()=>suggestion||=(()=>{let evidence=null;try{evidence=life.education?.townEvidence?.()||null;}catch{evidence=null;}
  return worldTownCheck.placeTownLevels({events:evidence?.events||[],evidenceComplete:evidence?.evidenceComplete===true});})();
 return {chosen:townEntry.placement||null,suggest,ask:worldTownCheck.placementAsk,choose:worldTownCheck.placementChoice};
}
async function town(){if(operating){if(!client.snapshot)return signIn();try{let entry=await client.request('town/entry'),opened=false;townEntry=entry;
 // 학습 동기화를 켠 계정은 서버에 모인 첫 답으로 먼저 확인한다(답을 싣지 않는다). 동기화를 끈 계정은 시트에서 알린 뒤 시작 단추로 보낸다.
 if(!entry.allowed&&entry.reason==='learning-check'&&account.supportsTownCheck&&account.preferences()?.enabled===true){try{const checked=await client.request('town/check',{method:'POST',body:{bankHash:worldPosition?.topik?.hash||null,sound:townSound()}});townEntry=checked;opened=checked.allowed===true;if(opened)entry=checked;}catch{/* the sheet still offers the ready check */}}
 if(!entry.allowed){townLocked(townEntry);return;}const state=await client.request('town/state'),binding=state.binding,sharing=binding?.sharing,cafeSaved=cafeSoon()?'none':cafeSaving({owner:client.snapshot?.accountId});show('싱크타운',townSheet({chip:{tone:'ok',text:'내 차림 그대로'},lead:townLead(),blocks:`${opened?notice('READY','ok','마을이 열렸어요','싱크타운에서 첫 이야기가 기다려요.'):''}${notice('MY TOWN','ok',cafeSaved==='account'?'타운과 캠퍼스 카페 기록은 SYNK ID에 저장돼요':'타운 기록은 SYNK ID에 저장돼요',`다른 기기에서 로그인해도 이어져요.${binding?.kind==='academy'?' 반에 보여 줄 활동은 아래에서 따로 골라요.':' 반에 들어가면 반에 공유할지 고를 수 있어요.'}${cafeSaved==='device'?' 캠퍼스 카페 기록은 아직 이 기기에만 저장돼요.':''}`)}${binding?.classId?`<label class="world-notice" data-label="SHARING"><span><input type="checkbox" data-town-sharing data-revision="${Number(sharing?.revision)||0}" ${sharing?.enabled?'checked':''} ${sharing?.blockedByLearningSharing?'disabled':''}> 타운 활동을 반에 공유하기</span><span>${sharing?.blockedByLearningSharing?'학습 공유를 켠 뒤에 타운 공유를 고를 수 있어요.':'켠 뒤에 새로 한 타운 활동만 공유해요. 꺼도 내 기록은 남아요.'}</span></label>`:''}`,actions:townDoors()}),'world-town');}catch(error){home.toast(errorText(error));}return;}show('싱크타운',townSheet({chip:{tone:'info',text:'테스트 계정 미리보기'},lead:townLead(),blocks:notice('PREVIEW','info','차림 연결만 확인하는 미리보기예요','실제 타운의 TOPIK 1급+ 조건·이용권·입장 권한은 주지 않아요.'),actions:`${client.snapshot?townDoors():'<button class="felt-button" data-world="town-preview">테스트 계정 연결하기 <span aria-hidden="true">→</span></button>'}<button class="quiet-button" data-action="hangul">한글부터 배우기</button>`}),'world-town');}
// 싱크타운 호스트는 마을 시트의 자원이다 — 시트를 바꾸거나 닫으면(로그아웃으로 닫을 때도) 그 호스트와 창의 이름표를 함께 버린다.
// 앞 시트(앞 호스트)는 show가 먼저 버리고, 틀은 시트를 연 뒤에 문서를 읽기 시작하므로 이름표는 시트를 연 바로 다음에 달아도 틀보다 먼저다.
function townPreview(){if(!client.snapshot)return signIn();show(operating?'싱크타운':'싱크타운 · 미리보기',`<iframe class="game-frame" title="내 차림으로 걷는 싱크타운" src="${worldUrl('town/day.html')}?play=walk" allow="autoplay; fullscreen; screen-wake-lock" allowfullscreen></iframe>`,'game');
 if(operating){const host=createTownWorldHost(client,{placement:townPlacement()});window.SYNKWorldTownHost=host;attachSheet(()=>{host.dispose();if(window.SYNKWorldTownHost===host)delete window.SYNKWorldTownHost;});}}
// 싱크타운의 첫 가게 캠퍼스 카페. 들어가는 조건은 싱크타운과 같다 — 이 계정으로 입장 조회를 지난 때만 열고, 아니면 조회부터 한다.
// 카페는 이 기기에 저장하고, 다리(createCafeSync)가 그 기록을 SYNK ID 계정 기록과 맞춘다. 틀을 열기 전에 계정 기록을 5초까지 기다려, 다른 기기에서 이어
// 논 기록이 있으면 카페가 그 판으로 시작한다. 늦으면 이 기기 기록으로 열고, 늦게 온 기록은 틀을 새로 열어 받는다(reopen). 운영은 계정이 감싼 통로,
// 리허설은 같은 synk-play 서비스의 cafe-record 길로 간다.
const CAFE_WAIT_MS=5000;
async function campusCafe(){
 const owner=client.snapshot?.accountId;if(!owner)return signIn();
 if(operating&&!(townEntry?.allowed===true&&townEntry.accountId===owner))return town();
 void prepareLearningHost().catch(()=>{});
 const generation=client.generation;
 const sync=createCafeSync({owner,
  guard:()=>{if(client.snapshot?.accountId!==owner||client.generation!==generation)throw Object.assign(Error('로그인한 계정이 바뀌었어요.'),{code:'ACCOUNT_CHANGED'});},
  prepare:operating?()=>account.prepareCafeRecord():async()=>({load:()=>client.request('cafe-record',{},generation),mutate:body=>client.request('cafe-record',{method:'POST',body},generation)}),
  reopen:()=>{const frame=screen==='game'?worldPanel.querySelector('iframe.game-frame[data-cafe]'):null;if(!frame)return false;frame.replaceWith(frame.cloneNode(false));return true;},
  notify:()=>home.toast('다른 기기에서 이어 한 카페 기록을 불러왔어요.')});
 show('캠퍼스 카페',`<p class="panel-description" role="status">카페 기록을 불러오고 있어요.</p>`,'world-game-loading');
 const ticket=gameLaunch;let handed=false,timer;attachSheet(()=>{if(!handed)sync.close();});
 await Promise.race([sync.start(),new Promise(done=>{timer=setTimeout(done,CAFE_WAIT_MS);})]).finally(()=>clearTimeout(timer));
 if(ticket!==gameLaunch||client.snapshot?.accountId!==owner||!worldPanel.open||home.isMaru&&home.openPanel()!=='world-game-loading'){sync.close();return;}
 handed=true;
 show('캠퍼스 카페',`<iframe class="game-frame" data-cafe title="캠퍼스 카페" src="${worldUrl('campus-cafe/index.html')}" allow="autoplay; fullscreen" allowfullscreen></iframe>`,'game');
 sync.attach();
 const cafe=openCampusCafe({owner,lang:currentLang,onLang,arrival:()=>life.progress?.arrival?.(),evidence:()=>life.education?.townEvidence?.(),coach:practiceCoach('campus-cafe',owner),measure:worldLearning.speaking?.measure,sync});
 attachSheet(()=>cafe.dispose());
}
// 앱 안 실전 모의(장 docs/오리진/판/261217-LIFE-level-in-app-full-mock.md, world-full-mock.mjs): 끝난 결과만 계정 놀이 기록 synk.level.full-mock.v1에 합쳐 올린다.
// 다리는 로그인한 계정과 세대마다 하나다. 운영은 계정이 감싼 synk-play 통로(카페와 같은 prepareCafeRecord, 열쇠 한 칸만 오가고 서버는 이 칸을 extraRecords로 따로 보낸다),
// 리허설은 같은 synk-play 서비스의 full-mock-record 길로 간다. 계정이 준비될 때, 연결이 돌아올 때, 시트를 열 때와 결과를 적은 바로 뒤에 올린다.
let fullMock=null,fullMockSheet=null,fullMockReady=false;
function fullMockBridge(){
 // 연결이 끊긴(offline) 계정도 주인은 알므로 시트를 열고, 결과는 이 기기에 둔 채 올리기를 기다린다.
 const owner=client.snapshot?.accountId,generation=client.generation;
 if(!owner)return null;
 if(fullMock?.owner===owner&&fullMock.generation===generation&&fullMock.sync.status().phase!=='stopped')return fullMock.sync;
 fullMock?.sync.close();
 const sync=createFullMockSync({owner,
  guard:()=>{if(client.snapshot?.accountId!==owner||client.generation!==generation)throw Object.assign(Error('로그인한 계정이 바뀌었어요.'),{code:'ACCOUNT_CHANGED'});},
  prepare:operating?()=>account.prepareCafeRecord():async()=>({load:()=>client.request('full-mock-record',{},generation),mutate:body=>client.request('full-mock-record',{method:'POST',body},generation)}),
  onCounted:()=>void Promise.resolve(sendWorldAction('world_keep4_full_mock')).catch(()=>{}),
  onChange:()=>school?.refresh?.()});
 fullMock={owner,generation,sync};
 return sync;
}
// 계정이나 세대가 바뀌면 열린 시트는 옛 계정의 기기 사본만 마무리하게 하고 닫으며(새 계정에 옮기지 않는다), 다리는 새 계정 것으로 바꿔 한 번 올린다.
function fullMockIdentity(){
 const owner=client.snapshot?.accountId||null,generation=client.generation;
 if(fullMockSheet&&(fullMockSheet.owner!==owner||fullMockSheet.generation!==generation)){const open=fullMockSheet;fullMockSheet=null;open.sheet.accountChanged();}
 if(fullMock&&(fullMock.owner!==owner||fullMock.generation!==generation)){fullMock.sync.close();fullMock=null;}
 // 계정이 준비됨으로 바뀔 때마다 올린다(연결이 돌아온 직후 새로 읽기가 끝나기 전에 올리다 실패한 결과도 여기서 다시 올라간다).
 const ready=!!owner&&client.status==='ready';
 if(ready&&(!fullMock||!fullMockReady))void fullMockBridge()?.upload();
 fullMockReady=ready;
}
// 「내 4급」이 그릴 값: 이 기기에서 푸는 회(기기 사본을 읽기만 한다), 계정의 끝난 회 줄, 아직 못 올린 결과 수와 다리의 상태. 손님은 null.
function fullMockView(){
 const owner=client.snapshot?.accountId;if(!owner)return null;
 let copy=null;try{copy=fullMockDevice({owner});}catch{copy=null;}
 const device=copy&&!copy.unsupported&&copy.stage!=='result'?{run:copy.run,order:copy.order,closed:copy.closed,remainingMs:copy.remainingMs}:null;
 const st=fullMock?.owner===owner?fullMock.sync.status():null;
 let pending=0;try{pending=st?st.pending:fullMockPending({owner}).length;}catch{pending=0;}
 return {device,rows:st?.account?.rows||[],pending,phase:st?.phase||'idle',accepts:st?st.accepts:null};
}
// 학교 화면(「내 4급」)이 연다: from은 누른 줄(실전 모의 · 이어 풀기 · 지난 결과), canNew는 새 회를 열 수 있는 시험 8주 전 구간인가.
function openFullMock({from='mock',canNew=false}={}){
 const sync=fullMockBridge();if(!sync)return {unavailable:true};
 if(fullMockSheet)return {ok:true};
 const generation=client.generation;let sheet=null;
 sheet=openFullMockSheet({from,owner:sync.owner,sync,lang:currentLang,canNew:()=>canNew===true,areas:()=>school?.nextAreas?.(),
  send:action=>void Promise.resolve(sendWorldAction(action)).catch(()=>{}),
  toast:text=>home.toast?.(text),
  onClosed:()=>{if(fullMockSheet?.sheet===sheet)fullMockSheet=null;school?.returned?.();},
  onNext:area=>void school?.openArea?.(area)});
 fullMockSheet={owner:sync.owner,generation,sheet};
 return {ok:true};
}
// 「이번 주 과제」 자료(tools/build-topik4-homework.mjs가 만든 JSON). 공개본에서도 WORLD 경로 아래에 있다.
const homeworkJson=name=>fetch(worldUrl(name),{cache:'no-cache',credentials:'omit'}).then(response=>{if(!response.ok)throw Object.assign(Error('과제 자료를 읽지 못했어요.'),{code:'HOMEWORK_CONTENT',status:response.status});return response.json();});
// 계정 머리의 초상은 내가 고른 튜터의 계정 사진(왼쪽 위 캡슐과 같은 사진). 고른 튜터가 없으면 기본 몽글 사진.
const TUTOR_NAMES={mongle:'몽글',noya:'노야',yuzu:'유주'};
function profilePortrait(){const id=home.tutor?.()?.tutor;return profilePhoto(['mongle','noya','yuzu'].includes(id)?id:'default');}
// 「내가 남긴 응답」(WORLD 학습자 응답 설계 §3): 연습을 마친 뒤 고른 응답(30일 안·뺀 것 제외)을 새것부터, 여섯 개 넘으면 「더 보기」. 시각은 보이지 않는다.
// [빼기]는 그 응답을 기록에서 빼(record.excluded) 목록과 쓰임에서 빠지게 한다. 학습 기록 연결이 꺼져 있으면 이 기기에만 있다고 덧붙인다.
// 설정값이 꺼졌거나, 학습 화면이 이 계정 것이 아니거나, 남긴 응답이 없으면 그리지 않는다.
const RESPONSE_PAGE=6;
function responsesSection(){
 const education=life.education;
 if(!responsesOn||typeof education?.responses!=='function'||education.metrics?.().owner!==client.snapshot?.accountId)return '';
 let rows=null;try{rows=education.responses();}catch{rows=null;}
 if(!Array.isArray(rows)||!rows.length)return '';
 // 기록이 이 기기에만 있는지: 학습 호스트가 기기 열쇠(local:)로 저장하면 참(저장 꺼짐이거나 계정이 학습 동기화를 못 함). 호스트가 아직 없으면 저장 설정으로.
 let local=false;try{const key=window.SYNKLearningHost?.status?.()?.accountKey;local=typeof key==='string'?key.startsWith('local:'):account?.preferences?.()?.enabled===false;}catch{local=false;}
 const name=row=>[t(`response.kind.${row.kind}`),t(`response.value.${row.value}`)];
 const item=(row,index)=>{const [kind,value]=name(row);return `<li${index>=RESPONSE_PAGE?' data-response-later hidden':''}><span>${escape(kind)} · ${escape(value)}</span><button class="quiet-button" type="button" data-response-remove="${escape(row.id)}" aria-label="${escape(t('response.removeLabel',{kind,value}))}">${escape(t('response.remove'))}</button></li>`;};
 return `<section class="ws-responses" data-world-responses data-label="RESPONSES" aria-labelledby="ws-responses-title"><h3 id="ws-responses-title" tabindex="-1">${escape(t('response.mine'))}</h3><p class="ws-responses-note">${escape(t('response.note30'))}</p><ul>${rows.map(item).join('')}</ul>${rows.length>RESPONSE_PAGE?`<button class="quiet-button ws-responses-more" type="button" data-responses-more>${escape(t('life.more'))}</button>`:''}<p class="ws-responses-note">${escape(t(local?'response.removeNoteDevice':'response.removeNote'))}</p></section>`;
}
// 「더 보기」를 펼쳤는가 — 학생이 누른 때만 참이다. 단추가 처음부터 없던 짧은 목록을 펼친 것으로 보면, 서버 읽기 뒤 길어진 목록이 처음부터
// 다 펼쳐지고 「더 보기」가 사라졌다(4-5 끝 판 GB6 · B1). 칸을 다시 그리면 새 칸에 이어 둔다.
const responsesOpened=box=>box?.dataset.responsesOpen==='1';
function openResponses(box){for(const row of box.querySelectorAll('[data-response-later]'))row.hidden=false;box.querySelector('[data-responses-more]')?.remove();box.dataset.responsesOpen='1';}
function mountResponses(){
 const box=$('#panel-content [data-world-responses]');if(!box)return;
 box.addEventListener('click',event=>{
  const more=event.target.closest?.('[data-responses-more]');
  if(more){openResponses(box);box.querySelector('[data-response-later] button')?.focus?.();return;}
  const button=event.target.closest?.('[data-response-remove]');if(!button)return;
  const rows=[...box.querySelectorAll('[data-response-remove]')],index=rows.indexOf(button);
  let removed=false;try{removed=life.education?.removeResponse?.(button.dataset.responseRemove)===true;}catch{removed=false;}
  home.toast(t(removed?'response.removed':'response.removeFailed'));
  // 목록을 다시 그리고 초점을 같은 자리(없으면 제목)로 옮긴다. 펼친 「더 보기」는 펼친 채로 둔다.
  const open=responsesOpened(box),html=responsesSection();
  // 마지막 응답을 뺐으면 카드가 사라지므로 초점을 바로 위 학습 기록 연결(없으면 시트의 첫 단추)로 옮긴다.
  if(!html){const near=$('#panel-content [data-world-learning]')||$('#panel-content .world-actions button');box.remove();near?.focus?.({preventScroll:true});return;}
  box.outerHTML=html;mountResponses();
  const next=$('#panel-content [data-world-responses]');if(!next)return;
  if(open)openResponses(next);
  const buttons=next.querySelectorAll('[data-response-remove]');(buttons[Math.min(index,buttons.length-1)]||next.querySelector('h3'))?.focus?.();
 });
}
// 새 길의 판 응답(4-5 — 단계4_계획 §22-5): 「내 계정」을 열면 서버의 판 응답을 다시 읽고(학습 화면 readResponses), 목록이 바뀌었으면 그 칸만 다시
// 그린다. 초점은 옮기지 않고, 펼친 「더 보기」는 펼친 채로 둔다. 그 사이 시트를 닫았거나 다른 시트로 바뀌었으면 그리지 않는다.
function refreshResponses(){
 const education=life.education;if(typeof education?.readResponses!=='function')return;
 const sheet=$('#panel-content .ws-me');
 void education.readResponses().then(changed=>{
  if(!changed||!sheet||!sheet.isConnected)return;
  const box=$('#panel-content [data-world-responses]'),html=responsesSection();
  if(box){
   // 초점이 칸 안에 있었으면 다시 그린 뒤 같은 응답의 단추로, 그 응답이 사라졌거나 접힌 줄이면 칸 제목으로 돌려준다(4-5 끝 판 GB7).
   const open=responsesOpened(box),focused=box.contains(document.activeElement)?document.activeElement:null,keep=focused?.dataset?.responseRemove??null;
   if(!html){box.remove();if(focused)($('#panel-content [data-world-learning]')||$('#panel-content .world-actions button'))?.focus?.({preventScroll:true});return;}
   box.outerHTML=html;mountResponses();
   const next=$('#panel-content [data-world-responses]');
   if(open&&next)openResponses(next);
   if(focused&&next)([...next.querySelectorAll('[data-response-remove]')].find(button=>button.dataset.responseRemove===keep&&!button.closest('[hidden]'))||next.querySelector('h3'))?.focus?.({preventScroll:true});
   return;
  }
  const anchor=$('#panel-content [data-world-me]')||$('#panel-content #world-classroom-lessons');if(!html||!anchor)return;
  anchor.insertAdjacentHTML('beforebegin',html);mountResponses();
 },()=>{});
}
// 「나」 칸(4-5 — 단계4_계획 §22-6): 「내가 남긴 응답」 뒤에 붙는다. 새 길 홈 코치가 엔진 판일 때만 선다(학습 화면 me() — 아니면 null). 흔들리는 말 ·
// 또렷한 말 · 내가 안다고 한 말과 그 수, 줄마다 단추 하나(흔들리는 말은 「이미 알아요」, 나머지는 「다시 배울래요」), 끝에 「연습 기록 비우기」. 지금 판의
// 글 꼴과 단추 꼴(응답 목록과 같은 칸)을 그대로 쓰고 새 디자인은 하지 않는다 — 화면은 리디자인에서 다시 짓는다. 글은 한국어 화면에서만 있다(meText —
// 영어 · 몽골어는 켜기 전 4-8의 현지어 절차 뒤). 계정 화면이 이 계정 것이 아니면 그리지 않는다. 목록마다 처음 다섯 줄만 보이고 나머지는 「더 보기」로 편다.
const ME_PAGE=5;
// 「다시 배울래요」 뒤의 되돌리기(설계 주인 I) — { unit, eventId, label, state, at }. 같은 자리(그 목록의 맨 위)에 두고, 그 단위에 다시 답했거나(마지막 자리가
// 그 뒤) 시트를 다시 열면 지운다.
let meUndo=null;
function meNow(){const education=life.education;if(typeof education?.me!=='function'||education.metrics?.().owner!==client.snapshot?.accountId||meText('me.title')==null)return null;try{return education.me();}catch{return null;}}
function meSection(fresh=false){
 if(fresh)meUndo=null; // 시트를 새로 열었다 — 앞 시트의 되돌리기는 두지 않는다
 const me=meNow();if(!me)return '';
 const all=[...me.shaky,...me.clear,...me.said];
 if(meUndo&&all.some(row=>row.unit===meUndo.unit&&Number.isFinite(row.lastAt)&&row.lastAt>meUndo.at))meUndo=null;
 const button=(kind,row)=>`<button class="quiet-button" type="button" data-me-tell="${kind}" data-me-unit="${escape(row.unit)}" aria-label="${escape(meText(`me.${kind}Label`,{label:row.label}))}">${escape(meText(`me.${kind}`))}</button>`;
 const undo=()=>`<li><span>${escape(meUndo.label)}</span><button class="quiet-button" type="button" data-me-undo="${escape(meUndo.eventId)}" aria-label="${escape(meText('me.undoLabel',{label:meUndo.label}))}">${escape(meText('me.undo'))}</button></li>`;
 // 제목의 수는 보이는 줄(되돌리기 줄 포함), 「더 보기」는 되돌리기로 가린 단위를 뺀 줄로 센다 — 걸러내기 전 수를 쓰면 0개 제목이나 빈 「더 보기」가 섰다(4-5 끝 판 B2).
 const list=(state,kind)=>{
  const shown=me[state].filter(row=>row.unit!==meUndo?.unit);
  const rows=shown.map((row,index)=>`<li${index>=ME_PAGE?' data-me-later hidden':''}><span>${escape(row.label)}</span>${button(kind,row)}</li>`);
  if(meUndo?.state===state)rows.unshift(undo());
  if(!rows.length)return '';
  return `<h4>${escape(meText(`me.${state}`,{n:rows.length}))}</h4><ul data-me-list="${state}">${rows.join('')}</ul>${shown.length>ME_PAGE?`<button class="quiet-button ws-responses-more" type="button" data-me-more="${state}">${escape(t('life.more'))}</button>`:''}`;
 };
 return `<section class="ws-responses" data-world-me data-label="ME" aria-labelledby="ws-me-title"><h3 id="ws-me-title" tabindex="-1">${escape(meText('me.title'))}</h3><p class="ws-responses-note">${escape(meText(all.length||meUndo?'me.note':'me.empty'))}</p>${list('shaky','known')}${list('clear','relearn')}${list('said','relearn')}<button class="quiet-button" type="button" data-me-clear>${escape(meText('me.clearButton'))}</button></section>`;
}
// 칸만 다시 그린다 — 초점은 focus(고른 단추)나 제목으로 옮긴다. 칸이 더 서지 않으면(엔진 판이 아님) 칸을 걷는다.
function redrawMe(focus=null){
 const box=$('#panel-content [data-world-me]');if(!box)return;
 const html=meSection();if(!html){box.remove();return;}
 box.outerHTML=html;mountMe();
 const next=$('#panel-content [data-world-me]');
 ((focus&&next?.querySelector(focus))||next?.querySelector('h3'))?.focus?.({preventScroll:true});
}
// 「나」 칸은 새 길 홈 코치가 엔진 판일 때만 선다 — 확인 중에 시트를 열었으면 코치가 선 뒤 제자리(응답 칸 뒤 · 반 수업 앞)에 넣는다. 초점은
// 옮기지 않는다. 그사이 시트를 닫았거나 바꿨으면 넣지 않는다(4-5 끝 판 GB5).
function waitMe(){
 const education=life.education,view=$('#panel-content .ws-me');
 if(typeof education?.meReady!=='function'||!view||$('#panel-content [data-world-me]'))return;
 void education.meReady().then(ready=>{
  if(!ready||!sheetOpen(view)||$('#panel-content [data-world-me]'))return;
  const html=meSection(),anchor=$('#panel-content #world-classroom-lessons');if(!html||!anchor)return;
  anchor.insertAdjacentHTML('beforebegin',html);mountMe();
 },()=>{});
}
function mountMe(){
 const box=$('#panel-content [data-world-me]');if(!box)return;
 box.addEventListener('click',event=>{
  const more=event.target.closest?.('[data-me-more]');
  if(more){for(const row of box.querySelectorAll(`[data-me-list="${more.dataset.meMore}"] [data-me-later]`))row.hidden=false;more.remove();return;}
  const tell=event.target.closest?.('[data-me-tell]');
  if(tell){
   const kind=tell.dataset.meTell,unit=tell.dataset.meUnit,me=meNow();
   const state=me?['shaky','clear','said'].find(name=>me[name].some(row=>row.unit===unit)):null,row=state?me[state].find(item=>item.unit===unit):null;
   let id=null;try{id=life.education?.tellMe?.(unit,kind)??null;}catch{id=null;}
   if(!id){home.toast(meText('me.toldFailed'));return;}
   if(kind==='relearn'&&row)meUndo={unit,eventId:id,label:row.label,state,at:Date.now()};
   redrawMe(kind==='relearn'?'[data-me-undo]':null);return;
  }
  const undo=event.target.closest?.('[data-me-undo]');
  // 되돌리기는 저장이 끝난 뒤에 칸을 다시 그린다 — 뺀 효과가 요약에 서는 때다. 저장되지 않으면 되돌리기를 남긴 채 알린다(4-5 끝 판 GB4).
  if(undo){
   if(undo.disabled)return;undo.disabled=true;const id=undo.dataset.meUndo;
   void Promise.resolve().then(()=>life.education?.undoMe?.(id)).then(done=>done===true,()=>false).then(done=>{
    if(!box.isConnected)return;
    if(!done){undo.disabled=false;home.toast(meText('me.toldFailed'));return;}
    if(meUndo?.eventId===id)meUndo=null;redrawMe();
   });
   return;
  }
  if(event.target.closest?.('[data-me-clear]'))void clearPracticeNow();
 });
}
// 연습 기록 비우기(§22-4 셸): 정해진 글로 한 번 더 묻고, 확인하면 입구의 clearPractice를 부른다. 결과를 알린 뒤 계정 설정 스냅샷을 새로 받아 「내 계정」
// 시트 전체를 다시 그린다(22-4의 5 — 동의 체크박스의 판 번호와 응답 목록). 아무것도 비우지 못했으면 「지금은 비우지 못했어요」 쪽으로 알린다.
// 비우는 사이 단추를 다시 누르면 묻지 않는다 — 두 번째 확인이 첫 비우기가 연 새 판을 또 비웠다(4-5 끝 판 B3).
// 비우는 동안 진행을 보인다(설계 주인 11-20 밤 — 끝에서 끝까지 함수 한도 안이면 받고 기기에 진행을 보인다, 계획 §24-8). 단추 글을 「비우고 있어요」로
// 바꾸고 상태 알림(읽어 주는 칸)으로도 알린다. 한 번 부른 비우기가 CLEAR_SLOW_MS를 넘기면 한 번 더 알린다 — 계정 쪽은 비우기를 160초까지
// 기다린다(world-account.mjs TRAIL_CLEAR_WAIT_MS).
let clearingPractice=false;
const CLEAR_SLOW_MS=10000;
async function clearPracticeNow(){
 if(clearingPractice)return;
 const view=$('#panel-content .ws-me');
 if(!window.confirm(meText('me.clearAsk')))return;
 clearingPractice=true;const button=view?.querySelector('[data-me-clear]');if(button){button.disabled=true;button.textContent=meText('me.clearing');}
 let slow=null;const waiting=()=>{clearTimeout(slow);home.toast(meText('me.clearing'));slow=setTimeout(()=>home.toast(meText('me.clearingSlow')),CLEAR_SLOW_MS);},waited=()=>{clearTimeout(slow);slow=null;};
 try{
 // 다시 묻고 다시 부르는 것은 처음 누른 로그인의 학습 화면에만 한다 — 기다리는 사이 계정이 바뀌었으면 묻지 않고 멈춘다(4-5 코드 다시 검수 -c GA1).
 const education=life.education,owner=client.snapshot?.accountId||'guest',same=()=>life.education===education&&(client.snapshot?.accountId||'guest')===owner;
 let result=null;waiting();try{result=await education?.clearPractice?.();}catch{result=null;}waited();
 // 학습 길이 없는 PC 앱 창에서는 비울 수 없다 — 아무것도 보내지 않았으므로 휴대폰 · 브라우저로 이끄는 글만 보이고 멈춘다.
 if(result?.code==='TRAIL_NOT_READY'&&pcWindow()){home.toast(t('learning.pc.title'));return;}
 // 서버가 받지 않아 지금 보낼 수 없는 기록이 있으면 그 수를 알리고 한 번 더 묻는다 — 비우면 그 기록도 지워진다(4-5 대체 설계 검토 F4). 그사이 수가
 // 늘었으면 새 수로 다시 묻는다(GA4).
 for(let asks=0;asks<3&&result?.code==='UNSENT_SKIPPED'&&Number.isSafeInteger(result.skipped)&&result.skipped>0;asks+=1){
  if(!same()||!window.confirm(meText('me.clearSkippedAsk',{n:result.skipped}))||!same())return;
  waiting();try{result=await education.clearPractice({allowSkipped:result.skipped});}catch{result=null;}waited();
 }
 // 내 4급 점검 기록이 막혀(불러오는 중, 충돌) 못 지워졌으면 다 비웠다고 말하지 않는다.
 if(result?.ok&&typeof school!=='undefined'){const local=school?.clearLocal?.(owner);if(local&&local.ok===false)result={...result,partial:true};}
 if(result?.ok&&typeof clearCafeTimes==='function')clearCafeTimes({owner});
 home.toast(meText(result?.ok?(result.partial?'me.clearPartial':'me.clearDone'):result?.code==='UNSENT'?'me.clearUnsent':'me.clearFailed'));
 // 결과와 상관없이 계정 설정 스냅샷을 새로 받아 그린다 — 결과를 모르는 실패도 서버에서는 비워졌을 수 있다(동의 체크박스의 판 번호 — §22-4 · 4-5 대체 설계 검토 F8).
 if(operating)try{await account.restore();}catch{/* 앞 스냅샷으로 다시 그린다 */}
 // 누른 시트가 아직 열려 있을 때만 그린다 — 닫는 중(닫기 전환)이거나 다른 시트로 바꿨으면 다시 열지 않는다. 쓰던 반 과제 원고가 있으면 시트
 // 전체를 다시 그리지 않고 동의 판 번호 · 응답 · 「나」 칸만 고친다 — 다시 그리면 원고를 버렸다(4-5 끝 판 GB1).
 if(!sheetOpen(view))return;
 if(sheet?.hasDraft?.()){redrawMeParts();return;}
 profile();
 }finally{waited();clearingPractice=false;if(button?.isConnected){button.disabled=false;button.textContent=meText('me.clearButton');}}
}
// 「내 계정」 시트가 그대로 열려 있는가(닫기 전환 중이면 시트가 아직 붙어 있어도 아니다).
function sheetOpen(view){const kind=home.openPanel?.();return Boolean(view?.isConnected)&&(kind==null||kind==='world-profile');}
// 시트를 다시 그리지 않고 비우기의 결과만 맞춘다 — 학습 기록 연결 칸의 판 번호와 켬, 「내가 남긴 응답」, 「나」 칸.
function redrawMeParts(){
 const box=$('#panel-content [data-world-learning]');
 if(box){try{const value=account.preferences();box.dataset.revision=String(value.revision);box.checked=Boolean(value.enabled);}catch{/* 다음에 열 때 맞춘다 */}}
 const responses=$('#panel-content [data-world-responses]'),html=responsesSection();
 if(responses){if(html){const open=responsesOpened(responses);responses.outerHTML=html;mountResponses();const next=$('#panel-content [data-world-responses]');if(open&&next)openResponses(next);}else responses.remove();}
 redrawMe();
}
function profile(){if(!client.snapshot)return signIn();const tutorId=home.tutor?.()?.tutor,tutorName=TUTOR_NAMES[tutorId]?t(`tutor.name.${tutorId}`):null;show(t('account.meTitle'),`<div class="ws-me"><div class="ws-me-id"><span class="ws-me-portrait"><img src="${profilePortrait()}" alt=""></span><div><p class="ws-me-name">${tutorName?t('account.learningWith',{name:tutorName}):t('account.learningTogether')}</p><p class="ws-me-sub">${t('account.savedTo',{where:t(operating?'account.whereId':'account.whereTest')})}</p></div></div>${notice('SAVE',client.pending?'check':'ok',t(client.pending?'account.savePending':'account.saveOk'),t('account.revision',{revision:escape(client.snapshot.revision),kind:t(operating?'account.kindId':'account.kindTest')}))}${operating?`<section class="world-notice" data-tone="info" data-label="LEARNING"><strong>${t('account.learningRecords')}</strong>${account.preferences()?`<label><input type="checkbox" data-world-learning data-revision="${account.preferences().revision}" ${account.preferences().enabled?'checked':''}> ${t('account.learningSave')}</label><span>${t('account.learningNote')}</span>`:`<span>${t('account.learningElsewhere')}</span>`}<a class="felt-button" href="https://synk.im/account/client.html?product=world">${t('account.classSettings')} <span aria-hidden="true">→</span></a></section>`:''}${responsesSection()}${meSection(true)}<div id="world-classroom-lessons"></div><div id="world-classroom-homework"></div><div id="world-classroom-entry"></div><div class="world-actions"><button class="felt-button" data-world="wardrobe">${t('wardrobe.open')}</button><button class="quiet-button" data-world="logout">${t('account.logout')}</button></div></div>`,'world-profile');mountResponses();refreshResponses();mountMe();waitMe();if(home.isMaru){const actions=$('#panel-content .ws-me>.world-actions');if(actions)actions.before(hanger);else $('#panel-content').append(hanger);renderHomeHanger(client.snapshot);}if(operating){const generation=client.generation,owner=client.snapshot.accountId,guard=()=>{account.assertActive();if(generation!==client.generation||client.snapshot?.accountId!==owner)throw Object.assign(Error('ACCOUNT_CHANGED'),{code:'ACCOUNT_CHANGED'});};
 void addMe2Row();
 // 「우리 반 수업」은 반 연결 바로 위: 연결하면 이 시트를 다시 그려 같은 자리에 수업이 이어진다. 시트가 열려 있는 동안만 30초마다 묻는다.
 // 우리 반 수업·과제·반 연결은 이 시트 하나의 자원이다(시트를 바꾸거나 닫으면 함께 버린다).
 let lessons=null,course=null,homework=null,enrollment=null;
 attachSheet(()=>{enrollment?.dispose();lessons?.dispose();course?.dispose();homework?.dispose();},{hasDraft:()=>!!course?.hasDraft()});
 if(account.supportsClassroom){lessons=mountClassroomLessons({container:$('#world-classroom-lessons'),load:()=>account.readClassrooms(),guard});course=mountCourseWritingEntry({container:$('#world-classroom-lessons'),transport:account.courseRequest,guard});}
 // 기존 주차 과제와 초안을 유지한다. 수정 과제를 시작한 반은 서버가 이전 이력 보기로 전환하고, 정답은 해당 제출 권한을 확인해 전달한다.
 if(account.supportsHomework)homework=mountClassroomHomework({container:$('#world-classroom-homework'),load:()=>account.readHomework(),submit:input=>account.submitHomework(input),
  loadContent:()=>homeworkJson('topik4-homework.json'),loadKey:input=>account.readHomeworkKey(input),owner,guard});
 enrollment=mountEnrollment({container:$('#world-classroom-entry'),request:account.enrollmentRequest,guard,beforeClaim:confirmCourseExit,onLinked:async()=>{await account.restore();profile();}});}}
async function wardrobe(){
 if(!client.snapshot)return signIn();
 show('옷장','<p class="panel-description" role="status">옷장을 여는 중이에요.</p>','world-wardrobe');
 const ticket=gameLaunch,owner=client.snapshot.accountId,generation=client.generation;
 let createWardrobeStudio;
 try{({createWardrobeStudio}=await import('../synk-world-home/wardrobe-studio.mjs'));}
 catch{if(ticket===gameLaunch&&screen==='world-wardrobe')show('옷장을 열지 못했어요','<p class="panel-description">인터넷이 잠깐 끊겼을 수 있어요. 「다시 열기」를 눌러 주세요.</p><div class="world-actions"><button class="felt-button" data-world="wardrobe">다시 열기</button></div>','world-wardrobe');return;}
 if(ticket!==gameLaunch||screen!=='world-wardrobe'||!worldPanel.open||client.generation!==generation||client.snapshot?.accountId!==owner)return;
 wardrobeStudio=createWardrobeStudio({snapshot:client.snapshot,reducedMotion:home.state.reduced,
  onEquip:(slots,dyes)=>client.equip(slots,dyes),onSaveLooks:looks=>client.saveLooks(looks),
  onRefresh:()=>client.refresh(),onRetry:()=>client.sendPending(),onDiscard:()=>client.discardPending(),onPlay:play,
 });
 $('#panel-content').replaceChildren(wardrobeStudio.element);home.attachPanelResource(wardrobeStudio);
 const openedStudio=wardrobeStudio;
 openedStudio.update(client.snapshot,{busy:true,pending:client.pending,status:client.status});
 // Read the current account when opening, before a new selection is confirmed.
 // A later change while the fitting room is already open still uses revision checks.
 void client.refresh().catch(error=>home.toast(errorText(error))).finally(()=>{
  if(screen==='world-wardrobe'&&wardrobeStudio===openedStudio&&client.snapshot)openedStudio.update(client.snapshot,{busy:client.busy,pending:client.pending,status:client.status});
 });
}
function pending(){show(t('account.pendingTitle'),`${notice('SAVE','check',t('account.pendingNotice'),t('account.pendingBody'))}<div class="world-actions"><button class="felt-button" data-world="retry-pending" data-world-submit>${t('account.pendingRetry')}</button><button class="plain-button" data-world="discard-pending">${t('account.pendingDiscard')}</button></div>`,'world-pending');}
function readDraft(run){try{const draft=JSON.parse(localStorage.getItem(`synk-world-v1-run:${client.snapshot.accountId}`)||'null');return draft?.runId===run.runId?draft:null;}catch{return null;}}
function saveDraft(){if(!draftRun||!client.snapshot)return;try{localStorage.setItem(`synk-world-v1-run:${client.snapshot.accountId}`,JSON.stringify({runId:draftRun.runId,answers,requestId:draftRun.requestId}));}catch{}}
async function play(){
 if(home.ensureTutor)return home.ensureTutor(()=>startFirstPlay());
 return startFirstPlay();
}
async function startFirstPlay(){
 if(!client.snapshot)return signIn();
 try{let run=client.snapshot.activeRun;if(!run){const result=await client.start();run=result.run||result.activeRun;}if(!run)throw Error('NO_RUN');const previous=readDraft(run);draftRun={...run,requestId:previous?.requestId||crypto.randomUUID()};answers=previous?.answers||[];questionIndex=Math.min(answers.length,run.questions.length-1);showQuestion();}
 catch(e){home.toast(errorText(e));}
}
function showQuestion(){
 const q=draftRun.questions[questionIndex],choice=answers.find(a=>a.questionId===q.questionId)?.optionId,last=questionIndex===draftRun.questions.length-1;
 show('첫 문장 놀이',`<div class="world-game-top"><span>초급 읽기</span><span>${String(questionIndex+1).padStart(2,'0')} / ${String(draftRun.questions.length).padStart(2,'0')}</span></div><div class="world-progress" aria-hidden="true"><i style="width:${(questionIndex+1)/draftRun.questions.length*100}%"></i></div><p class="world-prompt">${escape(q.prompt)}</p><div class="world-answers" role="group" aria-label="답 고르기">${q.options.map((o,i)=>`<button class="world-answer ${choice===o.optionId?'selected':''}" data-world="answer" data-option="${escape(o.optionId)}" aria-pressed="${choice===o.optionId}"><span aria-hidden="true">${'ABCDEF'[i]||i+1}</span>${escape(o.text)}</button>`).join('')}</div><p class="dialog-note">${questionIndex===0?'문장을 읽고 어울리는 답을 골라요.':'답은 마지막에 한꺼번에 확인해요.'}</p><div class="world-actions"><button class="felt-button" data-world="next" ${choice?'data-world-submit':'disabled'}>${last?'놀이 마치기':'다음 문장 보기'} <span aria-hidden="true">→</span></button><button class="quiet-button" data-world="pause">나중에 이어서 하기</button></div>`,'world-play');
 const companion=home.mountGameTutor?.('first');if(companion){home.attachPanelResource(companion);if(choice)companion.react('picked');}
}
async function finish(){
 saveDraft();try{const result=await client.complete(draftRun.runId,answers,draftRun.requestId);lastCompletion=result.completion;try{localStorage.removeItem(`synk-world-v1-run:${client.snapshot.accountId}`);}catch{}showReward();}
 catch(e){if(e.code==='STALE_RESPONSE')return;show('결과를 다시 보내야 해요',`${notice('SAVE','check','결과를 아직 받지 못했어요',`${escape(errorText(e))} 같은 결과를 다시 보내도 선물은 한 번만 받아요.`)}<div class="world-actions"><button class="felt-button" data-world="finish" data-world-submit>결과 다시 보내기</button><button class="plain-button" data-world="pause">우리 동네로 가기</button></div>`,'world-retry');}
}
// 결과 한 장: 코랄 포스터(큰 한글 900 + 얻은 옷 인화지) → 얻은 것 한 줄 → 읽은 문장(다시 볼 것은 코랄 점) → 흰 알약 하나 + 조용한 줄.
// 연출은 200ms 페이드와 소리 한 번. 「보상 연출」을 끄면 페이드·소리 없이 결과만 보인다.
function showReward(){
 const done=lastCompletion,granted=!!done?.rewardGranted,celebrate=getPref('celebrate'),results=done?.answers||[];
 const firstMiss=results.findIndex(a=>a.correct!==true);
 const rows=results.map((a,i)=>`<p class="world-review-item" data-correct="${a.correct===true}"${i===firstMiss?' data-focus="true"':''}><strong>${i+1}. ${escape(draftRun.questions[i]?.prompt)}</strong><span>알맞은 답 · ${escape(draftRun.questions[i]?.options.find(o=>o.optionId===a.correctOptionId)?.text)}</span>${a.correct?'<em class="world-review-mark">맞았어요</em>':'<em class="world-review-mark" data-tone="again">다시 볼 문장</em>'}</p>`).join('');
 const art=granted?{file:'wardrobe',alt:'옷걸이에 걸린 목도리 펠트 사진'}:{file:'sentence',alt:'점 세 개 말풍선 펠트 사진'};
 show('결과',`<div class="ws-wrap"><div class="ws-result${celebrate?' is-celebrate':''}"><section class="world-reward-art" data-granted="${granted}"><span class="world-reward-label">${granted?'NEW · SCARF':`${String(results.length).padStart(2,'0')} SENTENCES · DONE`}</span><span class="w-print world-reward-print"><img src="${worldUrl(`brand-opening/assets/world-felt/${art.file}.webp`)}" alt="${art.alt}" width="640" height="640"></span><p class="welcome-lead">첫 문장 놀이, 끝!</p></section><div class="world-result-side"><div class="world-result-got" data-tone="${granted?'ok':'idle'}"><strong>${granted?'첫 산책 목도리를 받았어요':'첫 산책 목도리는 옷장에 있어요'}</strong><span>${granted?'옷장에 넣어 두었어요. 지금 바로 입을 수 있어요.':'다시 놀아도 선물은 한 번만 받아요. 옷장에서 언제든 입어요.'}</span></div><details class="world-review" open><summary>읽은 문장 다시 보기</summary>${rows}</details><div class="world-actions"><button class="felt-button" data-world="wear-reward" data-world-submit>지금 입기</button><button class="quiet-button" data-world="home">우리 동네로</button></div></div></div></div>`,'world-reward');
 mountRewardTutor();
 if(celebrate)playSound(granted?'reward':'done');
}
// 「튜터와 다시 보기」의 도움말(game-tutor-support.mjs)은 이 결과 화면에서만 쓴다 — 세션·홈 준비를 막지 않게 결과 화면이 설 때 부르고(같은 주소라 모듈은 한 번만 받는다),
// 누른 그 결과·계정의 화면이 아직 열려 있을 때만 튜터가 답한다. 모듈을 못 받으면 도움말 없이 답한다.
const loadFirstSupport=()=>import(worldUrl('brand-opening/game-tutor-support.mjs')).then(module=>module.firstSupport);
function mountRewardTutor(){
 const companion=home.mountGameTutor?.('first',{practiceEnabled:false});if(!companion)return;
 const ticket=gameLaunch,completion=lastCompletion,run=draftRun,owner=client.snapshot?.accountId,generation=client.generation;
 const current=()=>ticket===gameLaunch&&screen==='world-reward'&&lastCompletion===completion&&draftRun===run&&client.generation===generation&&client.snapshot?.accountId===owner;
 if((completion?.answers||[]).some(result=>!result.correct))void loadFirstSupport().catch(()=>{});
 home.attachPanelResource(companion);companion.setPhase('results');companion.react('finish');
 // 튜터 한마디는 결과 오른쪽 열 맨 위로(포스터 위에 띠로 걸리지 않게).
 const aside=document.querySelector('#panel-content>.game-tutor'),side=document.querySelector('.world-result-side');if(aside&&side)side.prepend(aside);
 const review=document.querySelector('.world-review');if(!review)return;
 // 누른 순번: 도움말을 기다리는 사이 다른 단추를 누르면 앞 클릭의 늦은 답은 버린다(마지막 선택만 튜터가 답한다).
 let turn=0;
 for(const [index,result] of (lastCompletion?.answers||[]).entries()){
  const button=document.createElement('button');button.type='button';button.className='quiet-button';button.dataset.tutorReview=result.questionId;
  button.textContent=result.correct?'튜터 한마디 듣기':'튜터와 다시 보기';
  button.addEventListener('click',()=>{
   if(!current())return;
   const mine=++turn;
   const q=run.questions.find(q=>q.questionId===result.questionId);
   if(result.correct||!q){companion.react(result.correct?'success':'retry',{answer:true,support:[]});return;}
   const choice=answers.find(a=>a.questionId===q.questionId)?.optionId;
   void loadFirstSupport().then(firstSupport=>firstSupport(q,result,choice)).catch(()=>[]).then(support=>{if(mine===turn&&current())companion.react('retry',{answer:true,support});}).catch(()=>{});
  });
  review.querySelectorAll('p')[index]?.append(button);
 }
}
const games={runner:{get title(){return t('game.runner.title');},path:'korean-runner/'},rhythm:{get title(){return t('game.rhythm.title');},path:'korean-rhythm/'},hangul:{get title(){return t('game.hangul.title');},path:'hangul-stage/'},
 // 주문 폭주(11-03, 캠퍼스 판 겉 — order-rush/world-skin.css): 홈 「놀이」가 해금 표(brand-opening/play-unlocks.mjs)로 연 뒤에만 여기로 온다.
 order:{get title(){return t('game.order.title');},path:'order-rush/'},
 // 입장 검사(11-04, 캠퍼스 판 겉 — entry-check/world-skin.css): 위와 같이 홈 「놀이」가 해금 표로 연 뒤에만 온다.
 entry:{get title(){return t('game.entry.title');},path:'entry-check/'},
 // 빈칸 베기(11-04, 캠퍼스 판 겉 — blank-slice/world-skin.css): 위와 같이 홈 「놀이」가 해금 표로 연 뒤에만 온다.
 blank:{get title(){return t('game.blank.title');},path:'blank-slice/'},
 // 찰칵 낱말(11-04): 학생이 고른 시험 목표 급을 넘긴다 — 능력 판단이 아니라 3급 안내문을 켠 채 시작할지 정하는 데만 쓴다(experiences/snap-words/설계.md 5-3).
 snap:{get title(){return t('game.snap.title');},get path(){let grade=0;try{grade=Number(life.progress?.learningProfileValues?.().targetGrade)||0;}catch{grade=0;}return grade>=3?`snap-words/?grade=${grade}`:'snap-words/';}},
 // MT 바닷가 레이스(11-04, 1인칭 자전거 판 — korean-racing/world-skin.css): 홈 「놀이」가 해금 표로 연 뒤에만 여기로 온다.
 racing:{get title(){return t('game.racing.title');},path:'korean-racing/'},
 // 말 랠리(11-04, 캠퍼스 판 겉 — talk-rally/world-skin.css): 홈 「놀이」가 해금 표로 연 뒤에만 여기로 온다.
 rally:{get title(){return t('game.rally.title');},path:'talk-rally/'},
 // 환승 러시(11-04): 홈 「놀이」와 이번 주 계획 · 튜터 후보가 해금 표로 연 뒤에만 여기로 온다. 찰칵 낱말처럼 시험 목표 급을 넘긴다 — 3급 이상이면 고른 난도가 없을 때 바쁜 아침부터(subway-rush/level.mjs).
 subway:{get title(){return t('game.subway.title');},get path(){let grade=0;try{grade=Number(life.progress?.learningProfileValues?.().targetGrade)||0;}catch{grade=0;}return grade>=3?`subway-rush/?grade=${grade}`:'subway-rush/';}},
 // 게시판 해독(11-04): 3→4급 읽기. 홈 「놀이」가 해금 표로 연 뒤에만 여기로 온다.
 board:{get title(){return t('game.board.title');},path:'board-decode/'},
 // 드라마 말하기 1화(11-02, 설계 experiences/drama/qa/WORLD올리기-20261102/설계.md): 지금은 코호트 바로가기(?drama=1)로만 연다 — 첫 화면 줄은 입구 작업과 함께 정한다.
 // 제목은 번역 표 밖의 고정 글(새 키를 넣으면 모든 화면 언어의 검수가 따라온다).
 drama:{get title(){return currentLang()==='ko'?'드라마 말하기 · 1화':'Korean drama · Episode 1';},path:'drama/',microphone:true}};
// 드라마 말하기의 받아쓰기 통로: 게임 틀(같은 출처 iframe)은 계정 토큰을 모르므로, 그 틀이 열린 동안만 부모 창에 talk world-speaking 동작 둘(status · take)을 둔다.
// 만든 때의 계정(owner · generation)과 지금이 다르면 던지고, PC 앱처럼 말하기 자동 피드백을 못 쓰는 곳에서는 두지 않는다(화면은 스스로 확인으로 간다).
// guest: 서울행 내 길에서 1화를 여는 손님(11-23 유호님 「1화까지는 열어두는거」). talk(외부 받아쓰기 AI · 계정 하루 횟수)를 부르지 않는다 —
// status가 받아쓰기 꺼짐을 알려 시범판이 녹음을 들어 보고 스스로 확인하는 길로 끝까지 간다. take는 오지 않지만 오면 꺼짐으로 답한다.
function mountDramaHost({guest=false}={}){
 if(guest){const host=Object.freeze({status:async()=>({ok:true,guest:true,dramaEnabled:false}),take:async()=>({ok:true,status:'off'})});window.SYNKDramaHost=host;return {dispose(){if(window.SYNKDramaHost===host)delete window.SYNKDramaHost;}};}
 if(!operating||!account?.supportsSpeaking||!client.snapshot)return null;
 const owner=client.snapshot.accountId,generation=client.generation;
 const check=()=>{if(client.snapshot?.accountId!==owner||client.generation!==generation||window.SYNKDramaHost!==host)throw Object.assign(Error('로그인한 계정이 바뀌었어요.'),{code:'ACCOUNT_CHANGED'});};
 const host=Object.freeze({
  status:async()=>{check();const data=await account.speakingRequest({action:'status'});check();return data;},
  take:async payload=>{check();if(!payload||typeof payload!=='object'||payload.action!=='take')throw Object.assign(Error('drama take only'),{code:'INVALID_ACTION'});const data=await account.speakingRequest(payload);check();return data;},
 });
 window.SYNKDramaHost=host;
 return {dispose(){if(window.SYNKDramaHost===host)delete window.SYNKDramaHost;}};
}
// 놀이 판의 고르기. 보낼 목록은 계정 하나를 모든 통로가 함께 쓴다. 먼저 놀이 통로로 고르고(갈린 초안만 고르고 서버 기록에 이어지는 생활 기록 초안은 그대로 둔다),
// 갈린 생활 기록 초안이 있어 호스트가 받지 않으면 생활 통로로 골라 고르지 않은 쪽에만 있던 시즌 1의 사실을 같은 쓰기에 싣고 생활 기록을 다시 세운다.
// 생활 기록을 세우는 중이면 기다리고 통로가 없거나 세우지 못했으면 계정으로 다시 잇는다. owner는 고르기 창을 띄운 놀이의 계정이고, active()는 그 창이 아직 떠 있나다.
// 놀이를 다시 열어도 되는 끝에서만 'launch'를 돌려준다.
async function resolvePlay(session,choice,{owner=client.snapshot?.accountId,active=()=>true}={}){
 const same=()=>client.snapshot?.accountId===owner&&(!life.port||life.port.accountId===owner);
 const changed=()=>Object.assign(Error(t('msg.authEnded')),{code:'ACCOUNT_CHANGED'});
 if(owner){await life.ensure().catch(()=>{});if((!life.port||!life.mounted)&&!life.closed&&client.snapshot?.accountId===owner)await life.reload().catch(()=>{});}
 // 기다리는 사이 계정이 바뀌었으면 고르지 않는다. 앞 계정의 고름을 새 계정의 기록에 적지 않는다.
 if(!same())throw changed();
 // 생활 통로가 앞서 고른 값을 아직 보내지 못했으면 그 통로로 다시 고른다(반대쪽이면 그 값도 다시 고른다). 놀이 통로는 그 쓰기를 모른다.
 if(life.port?.choosing?.())return resolveLifeForPlay(choice,{same,changed,active});
 try{await session.resolve(choice);}
 catch(error){
  if(error?.code!=='PLAY_CHOICE_IN_WORLD')throw error;
  // 통로를 끝내 열지 못했는데 갈린 생활 기록 초안이 걸리면 연결 까닭으로 알리고 갈림을 그대로 둔다
  if(!life.port)throw Object.assign(Error(t('msg.network')),{code:'NETWORK_UNAVAILABLE'});
  return resolveLifeForPlay(choice,{same,changed,active});
 }
 // 놀이에서 고른 뒤 생활 통로도 한 번 다시 맞춘다(같은 보낼 목록이라 생활 통로에 묵은 갈림 표시가 남지 않게)
 if(life.port&&same())await life.port.retry().catch(()=>{});
 if(!same())throw changed();
 return active()?'launch':undefined;
}
async function resolveLifeForPlay(choice,{same,changed,active}){
 const port=life.port,epoch=life.epoch;
 const rebuild=async()=>{if(epoch===life.epoch&&life.port===port&&life.remount(epoch))await season1.settle().catch(()=>{});restoreTutor();refreshLife();};
 const road=()=>{if(ep2On()&&seoul?.open)seoul.savedRoad();};
 try{await season1.resolve(choice,{all:true});}
 catch(error){
  // 고른 값이 보낼 목록에 적힌 뒤의 오류(applied)면 새로 갈리지도 받지 않은 기록이 생기지도 않았을 때 생활 기록을 다시 세운 다음 까닭을 알린다(resolveLife와 같다).
  const status=error?.applied&&same()&&epoch===life.epoch&&life.port===port?port.status():null;
  if(status&&!status.rejected&&status.phase!=='conflict'){await rebuild();road();}
  throw error;
 }
 if(!same())throw changed();
 // 그사이 기록을 다시 세웠으면(같은 계정의 다시 읽기) 서울행 틀이 떠 있을 때 저장된 내 길로 옮기고, 아니면 놀이를 다시 연다.
 if(epoch!==life.epoch||life.port!==port){if(!active())return undefined;if(ep2On()&&seoul?.open){road();close();return 'road';}return 'launch';}
 // 생활 기록이 아직 갈렸거나 받지 않은 기록이 남았으면 다시 세우지 않고 생활 기록의 고르기 창으로 간다(놀이는 다시 열지 않는다).
 const status=port.status();
 if(status.rejected||status.phase==='conflict'){if(active())chooseLife();return undefined;}
 await rebuild();
 if(!same())throw changed();
 // 서울행 틀이 떠 있으면 앞 틀이 모아 둔 쓰기를 버리고 저장된 내 길로 옮겨 간다(resolveLife와 같다). 놀이는 다시 열지 않는다.
 if(ep2On()&&seoul?.open){road();if(active())close();return 'road';}
 return active()?'launch':undefined;
}
// 2화 도중 놀이 기록이 먼저 갈림을 받았는데 생활 기록 초안이 아직 보내지지 않았으면 생활 통로로 먼저 보내 본다. 생활 기록도 갈리면 그 고르기 창 하나만, 아니면 놀이 판의 고르기 창을 연다.
function lifeFirst(id,session){
 const port=life.port;if(!port||!(port.status().pending>0))return false;
 void port.retry().catch(()=>{}).then(()=>{if(activeGameSession!==session||screen!=='game')return;if(!(lifeKeyBlocked()&&chooseLife()))showGameConflict(id,session);});
 return true;
}
function showGameConflict(id,session){
 const status=session.status().play;
 gameRecovery={id,session,busy:false,owner:client.snapshot?.accountId};
 show(t('account.conflictTitle'),`${notice('SAVE','check',t('account.conflictNotice'),t('account.conflictBody'))}<div class="world-actions"><button class="felt-button" data-world="resolve-play" data-choice="remote">${t('account.conflictRemote')}</button>${status.code==='IMPORT_CONFLICT'?'':`<button class="plain-button" data-world="resolve-play" data-choice="local">${t('account.conflictLocal')}</button>`}<button class="quiet-button" data-world="home">${t('account.conflictLater')}</button></div><p class="dialog-note">${t('account.conflictNote')}</p>`,'world-game-conflict');
}
// 학습을 열지 못한 놀이(신판 한 길): 놀이만 열면 답이 기록되지 않으므로 열지 않고 알린다. PC 앱 창이면 휴대폰 · 브라우저로 이끌고, 그 밖에는 다시 불러오기를 둔다.
function showGameClosed(id,code){
 const shut=learningClosed(code),retry=shut?.pc?'':`<button class="felt-button" data-world-game="${id}">${t('account.reconnect')}</button>`;
 show(t('account.gameCheck'),`${notice('PLAY','check',shut?.title??t('msg.hostOpenFailed'),shut?.body??'')}<div class="world-actions">${retry}<button class="${retry?'quiet':'felt'}-button" data-world="home">${t('account.toTown')}</button></div>`,'world-game-error');
}
// 2화를 열다 막힌 판(놀이 기록 고르기, 다시 불러오기)의 단추가 1화로 가지 않게, 그 패널이 닫힐 때까지 여는 길을 기억한다.
let gameAgain=null;
const launchAgain=id=>id==='drama'&&gameAgain?launchGame(id,gameAgain):launchGame(id);
const STORY_TITLES=Object.freeze({s1e02:'dramaTitle2',s1e03:'dramaTitle3',s1e04:'dramaTitle4',s1e05:'dramaTitle5',s1e06:'dramaTitle6',s1e07:'dramaTitle7',s1e08:'dramaTitle8'});   // 내 길에서 여는 화와 그 제목 글 이름
// seoul: 서울행 내 길에서 여는 1화 — 튜터 고르기는 우리 동네에 들어갈 때 한다. 제목은 화면 언어로.
// ep:'s1e02'(장 261215-LIFE-seoul-drama-ep2-play): 내 길에서 여는 2화. 로그인한 계정만 열고 손님은 2화 로그인 판으로 보낸다. 저장은 틀이 window.SYNKStoryHost로 부른다.
// ep:'s1e03'(장 261217-LIFE-seoul-drama-ep3-play): 3화도 같은 길로 연다. 3화 스위치를 보고, 손님에게는 아무것도 열지 않는다(3화 칸에 손님의 단추가 없다).
// ep:'s1e04', 's1e05'(장 261219-LIFE-seoul-drama-ep4-5-play), 's1e06', 's1e07', 's1e08'(장 261220-LIFE-seoul-drama-ep6-8-play): 3화와 같다.
// second는 1화 다음의 화(2화부터 8화)이고, 이름은 2화 때 지은 그대로다.
async function launchGame(id,{seoul:fromSeoul=false,ep=null}={}){
 if(id==='drama'&&dramaInvite.language&&operating&&!client.snapshot)return signInForDramaInvite();
 const second=id==='drama'&&fromSeoul&&Object.hasOwn(STORY_TITLES,ep);
 if(second){if(!epOn(ep))return;if(!client.snapshot)return ep==='s1e02'?signInForEp2():undefined;gameAgain={seoul:true,ep};}
 else gameAgain=null;   // 패널을 닫지 않은 채 다른 놀이나 1화로 옮겨 가도 2화 다시 열기가 남지 않는다
 // 게임 문을 치운다 — 패널이 닫히면 겉과 그 판을 닫는다(4-6c).
 const closeDoor=door=>{if(!door)return;door.dispose();if(window.SYNKAtlasGame===door.api)delete window.SYNKAtlasGame;};
 const listed=games[id];if(!listed)return;const game=fromSeoul?{...listed,title:seoulText('dramaTitle')}:listed;
 if(second)Object.assign(game,{title:seoulText(STORY_TITLES[ep]),path:`${listed.path}?ep=${ep}`});
 const owner=client.snapshot?.accountId;let launchTicket=gameLaunch,session,trialHost=null,companion,dramaHost=null,gameDoor=null,gameMiss=null,loadingShown=false;
 // 2화 통로는 여는 머리에서 새로 낸다 — 앞 판의 말한 줄 셈이 비워져, 열다 만 판이 객석에 팬을 앉히지 않는다(season1-host lines). 틀이 떠 있는 동안만 부모 창에 둔다.
 const story=second?season1.story(ep):null,dropStory=()=>{if(story&&window.SYNKStoryHost===story)delete window.SYNKStoryHost;};
 try{
 if(!fromSeoul&&!front?.free()&&!(typeof school!=='undefined'&&school?.free())&&home.ensureTutor&&!home.tutor()?.tutor)return await home.ensureTutor(()=>launchGame(id));
 // 손님의 한글 만나기는 계정 놀이 기록 없이 기기 진도로, 바람길·리듬은 체험이 남아 있으면 한 판 체험으로 연다(계정 호스트를 설치하지 않는다).
 const guest=operating&&!client.snapshot,trial=guest&&guestTrials.open().includes(id);
 // 서울행 내 길의 1화는 손님도 로그인 없이 연다(받아쓰기 없는 통로 — mountDramaHost guest). 다른 입구(?drama=1 · 놀이)의 드라마는 그대로 로그인부터다.
 const seoulGuest=guest&&fromSeoul&&id==='drama';
 if(operating&&!(guest&&(GUEST_GAMES.has(id)||trial||seoulGuest))){
  if(!client.snapshot)return signIn(id);
  const accountId=client.snapshot.accountId;
  show(game.title,`<p class="panel-description" role="status">${t('account.gameLoading')}</p>`,'world-game-loading');loadingShown=true;
  const ticket=gameLaunch;
  launchTicket=ticket;
  try{session=await account.prepareGame({target:window,fresh:true,onStatus:state=>{if(!session||activeGameSession!==session||screen!=='game')return;if(state.play.phase==='conflict'){if(!(second&&((lifeKeyBlocked()&&chooseLife())||lifeFirst(id,session))))showGameConflict(id,session);}else if(state.play.phase==='stopped')show(t('account.gameStopped'),`${notice('PLAY','check',t('account.gameStoppedNotice'),t('account.gameStoppedBody'))}<div class="world-actions"><button class="felt-button" data-world="profile">${t('account.checkMine')}</button><button class="quiet-button" data-world="home">${t('account.toTown')}</button></div>`,'world-game-error');}});}
  catch(error){if(ticket!==gameLaunch||client.snapshot?.accountId!==accountId||!worldPanel.open||home.isMaru&&home.openPanel()!=='world-game-loading')return;show(t('account.gameCheck'),`${notice('PLAY','check',t('account.gameCheckNotice'),escape(errorText(error)))}<div class="world-actions"><button class="felt-button" data-world-game="${id}">${t('account.reconnect')}</button><button class="plain-button" data-world="profile">${t('account.checkMine')}</button></div>`,'world-game-error');return;}
  if(ticket!==gameLaunch||!worldPanel.open||home.isMaru&&home.openPanel()!=='world-game-loading'||client.snapshot?.accountId!==accountId){session.dispose();return;}
  if(!second&&session.status().play.phase==='conflict'){showGameConflict(id,session);return;}
 }
 // 2화: 문보다 먼저 기록을 한 번 맞춘다. 맞추다 기록을 다시 세우면 그 전에 연 학습 문이 닫히기 때문이다(그 뒤 틀의 open은 기록이 같아 다시 세울 일이 거의 없다).
 // 맞춰 보니 2화를 열 수 없으면 틀을 열지 않는다: 고를 것이 있으면 고르기 창, 아니면 닫고 내 길의 2화 칸이 까닭을 보인다.
 // 놀이 판이 갈린 것도 그 뒤에 본다: 생활 기록과 함께 갈렸으면 생활 기록의 고르기 창 하나만 열고, 고르면 앞 틀을 치우고 저장된 내 길로 간다.
 if(second){
  if(!loadingShown){show(game.title,`<p class="panel-description" role="status">${t('account.gameLoading')}</p>`,'world-game-loading');loadingShown=true;launchTicket=gameLaunch;}
  const ticket=gameLaunch,cell=await season1.recheck({ep});
  if(ticket!==gameLaunch||!worldPanel.open||home.isMaru&&home.openPanel()!=='world-game-loading'||client.snapshot?.accountId!==owner){session?.dispose();return;}
  if(!['start','continue','done'].includes(cell?.state)){session?.dispose();if(!chooseLife())close();seoul?.refreshRoad?.();return;}
  if(session?.status().play.phase==='conflict'){showGameConflict(id,session);return;}
 }
 // 새 엔진 게임 문(4-6c — 단계4_계획 §23-2): 틀보다 먼저 둔다. 새 길을 열 수 없거나 기다리는 사이 생활 기록이 다시 섰으면(그 입구의 문은 닫혔다) 틀을 열지 않고 알린다(showGameClosed). 틀의 게임이 셸 창의 게임 코치를 겉으로 받는다(입구가 판을 정한다). 문은 게임 이름(주소의 폴더 — korean-runner)으로 청한다. 셸의 짧은 이름(runner)은 게임 이름이 아니다. 기다리는 동안 패널을 닫거나 다른 화면을 열면 gameLaunch가 바뀐다 — 패널이 열려 있는지는 묻지 않는다(패널 없이 여는 길 · 리허설 · 운영 손님, 4-6 브라우저 확인). 문을 보기 전에 생활 세션이 다 서기를 기다린다 — 로그인 직후 바로 연 게임이 입구가 서기 전이라 문 없이 옛 길로 열렸다(같은 확인). 계정 길이 띄운 로딩 패널을 기다리는 사이 닫았으면(닫기 전환 160ms 동안은 gameLaunch가 그대로다 — 홈은 패널 종류를 곧바로 비운다) 열지 않는다(다시 보기 GB4). 패널을 연 채 시작한 열기(놀이 목록에서 연 손님 · 리허설 게임)도 그 패널이 닫히거나 바뀌면 열지 않는다 — 로딩 패널이 없어 닫기를 놓쳤다(5-3 ② 넷째 검수 GA3). 닫기는 패널 종류가 아니라 「시작할 때 떠 있던 패널이 아직 떠 있는가」로 본다 — 닫기 전환 동안 판은 열린 채 is-closing이고 놀이 목록은 종류가 빈 글이라, 종류만 보면 Escape로 닫는 사이 온 진도에 게임 화면이 다시 섰다(리허설 GD2 escapeWhileWaiting · 설계 주인 11-26 밤). 종류가 그대로인 다시 그리기(진도가 와 고친 놀이 목록)는 그대로 연다. 문을 만든 뒤 틀의 지금 문서를 돌려주는 함수를 건다(watchFrame) — 첫 open을 기다리다 떠난 틀 문서는 겉이 없어 알리지 못하므로, 문이 open을 시작한 문서와 답이 온 때의 문서를 견준다(5-3 ② 여섯째 검수 GB1).
 {const gameName=String(listed.path).split(/[/?#]/)[0],doorTicket=gameLaunch;const doorKind=()=>typeof home.openPanel==='function'?home.openPanel()||'':'';const doorUp=()=>worldPanel.open&&!worldPanel.classList?.contains('is-closing');const doorHeld=!loadingShown&&doorUp();const doorPanel=doorHeld?doorKind():'';const loadingGone=()=>loadingShown?!worldPanel.open||typeof home.openPanel==='function'&&home.openPanel()!=='world-game-loading':doorHeld&&(!doorUp()||doorKind()!==doorPanel);await life.ensure();if(!life.atlasNext&&!life.closed&&doorTicket===gameLaunch&&!loadingGone())await life.reload();if(doorTicket!==gameLaunch||loadingGone()){session?.dispose();return;}const next=life.atlasNext,ready=next?await next.gameReady(gameName).catch(()=>({ok:false})):{ok:false};if(ready.ok)gameDoor=await next.gameDoor(gameName).catch(()=>null);if(doorTicket!==gameLaunch||loadingGone()){gameDoor?.dispose();gameDoor=null;session?.dispose();return;}if(!ready.ok||next!==life.atlasNext){gameDoor?.dispose();gameDoor=null;session?.dispose();showGameClosed(id,ready.code);return;}if(gameDoor){gameDoor.watchFrame?.(()=>worldPanel.querySelector?.('iframe.game-frame')?.contentDocument??null);window.SYNKAtlasGame=gameDoor.api;gameMiss=next.gameUnavailable(miss=>{if(miss?.gameId===gameName&&gameDoor&&window.SYNKAtlasGame===gameDoor.api)showGameClosed(id,miss.code);});}}
 if(life.education?.applyPreferences()===false)throw Error('도움 방식을 저장하지 못했어요. 잠시 뒤 다시 저장해 주세요.');
 // 체험 판의 틀은 메모리 호스트를 받는다: 판이 끝나면 그 게임의 체험을 닫고 추천을 다시 고르며, 결과의 로그인 단추는 계정 연결을 연다.
 if(trial){trialHost=createGuestTrialPlayHost({game:id,onRound:()=>{guestTrials.finish(id);life.education?.refresh();},signIn:()=>setTimeout(()=>{if(client.snapshot)return;close();signIn(id);},0)});window.SYNKPlayHost=trialHost;}
 // 드라마 통로는 틀보다 먼저 둔다 — 틀 안 화면이 처음 읽을 때 있어야 한다.
 if(story)window.SYNKStoryHost=story;
 dramaHost=id==='drama'?mountDramaHost({guest:seoulGuest}):null;
 show(game.title,`<iframe class="game-frame" title="${game.title}" src="${worldUrl(game.path)}" allow="autoplay; fullscreen${game.microphone?'; microphone':''}" allowfullscreen></iframe>`,'game');
 launchTicket=gameLaunch;
 // 게임은 생활 진도 통로 밖에서 계정 기록을 바꿀 수 있다 — 닫고 돌아올 때 계정 진도를 다시 읽게 「방금 읽음」을 거둔다(refreshTutorAccount의 fresh).
 life.stale?.();
 companion=home.mountGameTutor?.(id,{frame:document.querySelector('.game-frame')});
 if(session)activeGameSession=session;
 home.attachPanelResource({dispose:()=>{gameMiss?.();closeDoor(gameDoor);companion?.dispose();dramaHost?.dispose();dropStory();if(session){if(activeGameSession===session)activeGameSession=null;session.closeGame();}if(trialHost){if(window.SYNKPlayHost===trialHost)delete window.SYNKPlayHost;trialHost.stop();}queueMicrotask(()=>{if(second)redrawLife();refreshLife();});}});
 }catch(error){
  gameMiss?.();closeDoor(gameDoor);companion?.dispose();dramaHost?.dispose();dropStory();if(session){if(activeGameSession===session)activeGameSession=null;session.dispose();}
  if(trialHost){if(window.SYNKPlayHost===trialHost)delete window.SYNKPlayHost;trialHost.stop();}
  if(launchTicket!==gameLaunch||client.snapshot?.accountId!==owner)return;
  show(t('account.gameCheck'),`${notice('PLAY','check',t('account.gameCheckNotice'),escape(errorText(error)))}<div class="world-actions"><button class="felt-button" data-world-game="${id}">${t('account.reconnect')}</button><button class="plain-button" data-world="profile">${t('account.checkMine')}</button></div>`,'world-game-error');
 }
}
const learningSongs={'vowel-dance':{title:'모음 댄스',description:'모음 글자와 소리를 노래로 익혀요'},'geu-a-ga':{title:'그 아 가',description:'자음과 모음이 만나는 소리'},batchim:{title:'받침 노래',description:'글자 아래에 붙는 소리'}};
// 노래: 카세트 인화지 한 장 + 한 줄 설명 → 1px 선 목록 줄(재생 원 · 제목 · 번호)
function songs(){show('노래 듣기',`<div class="ws-songs-head"><span class="w-print ws-songs-print"><img src="${worldUrl('brand-opening/assets/world-felt/songs.webp')}" alt="" width="640" height="640"></span><p>한글 노래 ${Object.keys(learningSongs).length}곡이에요. 영상 속 글자를 보며 따라 불러요.</p></div><div class="play-list">${Object.entries(learningSongs).map(([id,s])=>`<button data-world-song="${id}"><img src="${worldUrl('brand-opening/assets/home/headphones.webp')}" alt=""><span><strong>${s.title}</strong><small>${s.description}</small></span></button>`).join('')}</div>`,'world-songs');}
const SONG_VIDEO_CDN=Object.freeze({'vowel-dance':'https://cdn.synk.im/site/v1/world-songs/c037c1521d1eca21/vowel-dance.mp4','geu-a-ga':'https://cdn.synk.im/site/v1/world-songs/2061181d17bfc82c/geu-a-ga.mp4',batchim:'https://cdn.synk.im/site/v1/world-songs/28d2ec2160eec547/batchim.mp4'});
function songVideoSrc(id){return typeof location!=='undefined'&&/^(?:www\.)?synk\.im$/i.test(location.hostname)&&SONG_VIDEO_CDN[id]?SONG_VIDEO_CDN[id]:worldUrl('assets/videos/'+id+'.mp4');}
function playSong(id){const song=learningSongs[id];if(!song)return;show(song.title,`<video class="song-video" controls playsinline preload="metadata" aria-label="${song.title}" src="${songVideoSrc(id)}"></video><p class="dialog-note">화면 속 글자를 보며 따라 불러요. 다른 노래는 놀이에서 다시 고를 수 있어요.</p>`,'world-song');$('#panel-content video').play().catch(()=>{});}
const commands={
 'life-resolve':resolveLife,'life-recovery':showLifeRecovery,
 'entry-retry':()=>{sessionConfirmed=false;close();return entryGate.start();},'entry-title':()=>{close();return startOpening(true);},
 'resolve-play':async button=>{const recovery=gameRecovery;if(!recovery||recovery.busy)return;recovery.busy=true;document.querySelectorAll('[data-world="resolve-play"]').forEach(b=>b.disabled=true);const active=()=>gameRecovery===recovery&&screen==='world-game-conflict'&&worldPanel.open&&(!home.isMaru||home.openPanel()==='world-game-conflict');try{const next=await resolvePlay(recovery.session,button.dataset.choice,{owner:recovery.owner,active});if(next==='launch'&&active())await launchAgain(recovery.id);else if(next!=='road'&&active()){recovery.busy=false;document.querySelectorAll('[data-world="resolve-play"]').forEach(b=>b.disabled=false);}}catch(error){if(gameRecovery===recovery&&worldPanel.open&&(!home.isMaru||home.openPanel()==='world-game-conflict')){home.toast(error?.code==='REVISION_CONFLICT'?t('account.conflictNotice'):errorText(error));recovery.busy=false;document.querySelectorAll('[data-world="resolve-play"]').forEach(b=>b.disabled=false);}}},
 writing:openWriting,'sign-in':signIn,'account-login':beginAccountLogin,'guest':()=>{if(inviteLoginShown&&dramaInvite.language)finishDramaInvite();try{localStorage.setItem('synk-world-v1-welcomed','1');}catch{}const fromEp2=ep2Login;close();if(worldRequested&&!fromEp2)return entryGate.start();},'login-a':()=>login('player-a'),'login-b':()=>login('player-b'),profile,wardrobe,pending,play,finish,home:()=>{close();home.goTown?.();},town,songs,'town-preview':townPreview,'town-check':()=>life.education?.townCheck?.(),
 pause:()=>{saveDraft();close();home.toast('고른 답은 그대로 두었어요. 나중에 이어서 해요.');},
 answer:button=>{const q=draftRun.questions[questionIndex];answers=answers.filter(a=>a.questionId!==q.questionId);answers.push({questionId:q.questionId,optionId:button.dataset.option});saveDraft();playSound('select');showQuestion();},
 next:()=>{if(questionIndex<draftRun.questions.length-1){questionIndex++;showQuestion();}else finish();},
 equip:async button=>{try{const slots={...client.snapshot.avatar.slots};slots[button.dataset.slot]=slots[button.dataset.slot]===button.dataset.item?'':button.dataset.item;await client.equip(slots);wardrobe();home.toast('차림을 저장했어요.');}catch(e){home.toast(errorText(e));if(client.pending)pending();}},
 'wear-reward':async()=>{try{await client.equip({...client.snapshot.avatar.slots,neck:'mongle-scarf-first-steps'});close();home.toast('첫 산책 목도리를 입었어요.');}catch(e){home.toast(errorText(e));if(client.pending)pending();}},
 'retry-pending':async()=>{try{await client.sendPending();wardrobe();}catch(e){home.toast(errorText(e));}},
 'discard-pending':async()=>{try{await client.discardPending();wardrobe();}catch(e){home.toast(errorText(e));}},
 refresh:async()=>{try{await client.refresh();home.toast(t('account.reconnected'));}catch(e){home.toast(errorText(e));}},
 // 학습 알림 단추(world-reminder-device.mjs): 앱 안 묻기·멈춤 뒤 묻기·시험 점검 카드. 「알려 주세요」는 누른 그 자리에서 OS 권한을 청한다.
 // 2단(앱을 닫아도 받기): 휴대폰 묻는 카드 · 동의 상자의 「동의하고 켜기」(누른 그 동작 안에서 world-push가 권한을 청한다) · 「괜찮아요」.
 ...Object.fromEntries(['reminder-yes','reminder-no','reminder-keep','reminder-stop','reminder-exam-start','reminder-exam-mock','reminder-exam-check','reminder-exam-plan','reminder-push-ask','reminder-push-yes','reminder-push-no'].map(name=>[name,()=>life.reminders?.command(name)])),
 // 로그아웃: 이 뒤에 생긴 손님 기록만 다음 로그인에 옮길지 묻는다(device-records.mjs — 앞 사람의 손님 기록이 다음 사람에게 가지 않게).
 logout:async()=>{if(dramaInvite.language)finishDramaInvite();accountActionPending=true;authBoundary++;entryGate?.invalidate();const leaving=client.snapshot?.accountId;try{try{await worldPush?.logout();}catch{/* 다음 열 때 상태가 다시 정리한다 */}
   // Atlas 새 길의 로그아웃 표지(손님 저장소 — 되는 만큼만, 단계4_계획 §18-5-3): 이미 연 계정 코치가 있을 때만, 잠깐만 기다린다.
   try{const leavingAtlas=life.owner===leaving?life.atlasNext:null;if(leavingAtlas){let timer;await Promise.race([leavingAtlas.noteLogout(),new Promise(resolve=>{timer=setTimeout(resolve,1500);})]).finally(()=>clearTimeout(timer));}}catch{/* 로그아웃을 막지 않는다 */}
   await client.logout();const signedOutAt=Date.now();if(leaving){noteDeviceAccount(localStorage,leaving,signedOutAt);clearMonthAnswer(localStorage,leaving);}noteDeviceSignOut(localStorage,signedOutAt);sessionConfirmed=false;close();if(typeof school!=='undefined'&&school?.active()){school.drop();entryDestinationHandled=false;void startOpening();}else if(front?.active()){front.drop();entryDestinationHandled=false;void startOpening();}else if(home.isMaru)await entryGate.start();else welcome();}catch(e){if(e.code==='STALE_RESPONSE')return;void worldPush?.resume?.();home.toast(t('account.logoutFailed'));if(home.isMaru)showEntryRecovery();else welcome();}finally{accountActionPending=false;}},
};
commands.speaking=openSpeaking;
commands['campus-cafe']=campusCafe;
commands.me2=openMe2;
document.addEventListener('click',event=>{
 const button=event.target.closest('button');if(!button)return;
 if(button.dataset.worldGame){event.preventDefault();event.stopImmediatePropagation();void launchAgain(button.dataset.worldGame);return;}
 if(button.dataset.worldSong){event.preventDefault();event.stopImmediatePropagation();playSong(button.dataset.worldSong);return;}
 if(['runner','rhythm'].includes(button.dataset.launch)&&(operating||home.isMaru)){
  event.preventDefault();event.stopImmediatePropagation();launchGame(button.dataset.launch);return;
 }
 if(button.dataset.action==='hangul'&&(operating||home.isMaru)){
  event.preventDefault();event.stopImmediatePropagation();launchGame('hangul');return;
 }
 if(button.dataset.world){event.preventDefault();event.stopImmediatePropagation();Promise.resolve(commands[button.dataset.world]?.(button)).catch(e=>home.toast(errorText(e)));return;}
 const action=button.dataset.action,nav=button.dataset.nav;
 if(['quickplay','profile','wardrobe','about','photo','town'].includes(action)||['wardrobe','town'].includes(nav)){
  event.preventDefault();event.stopImmediatePropagation();(action==='quickplay'?play:action==='profile'?profile:action==='about'?about:action==='photo'?photo:action==='town'||nav==='town'?town:wardrobe)();
 }
},true);
document.addEventListener('change',event=>{const control=event.target;if(control.matches?.('[data-world-learning]')){control.disabled=true;const enabled=control.checked,owner=client.snapshot?.accountId;void account.setLearning(enabled,Number(control.dataset.revision)).then(()=>{clearMonthAnswer(localStorage,owner);if(life.owner===(owner||'guest'))life.atlasNext?.redecide?.('account');if(screen==='world-profile')profile();}).catch(error=>{control.checked=!enabled;clearMonthAnswer(localStorage,owner);home.toast(errorText(error));if(life.owner===(owner||'guest'))life.atlasNext?.redecide?.('account');
 // 학습일 답은 실패한 갈래에서도 지운다 — 서버의 동의 판은 바뀌었을 수 있다(세대 수만 오르고 해가 없다 — 4-4c 끝 판 F3). 지우는 열쇠는 누른 때의
 // 계정 것이다 — 기다리는 사이 다른 계정으로 바뀌어도 그 계정의 학습일 답은 그대로 둔다.
 // 서버는 바뀌었는데 뒤 확인만 실패했거나 · 다른 기기가 먼저 바꿨으면(REVISION_CONFLICT) 체크 · 판 번호가 서버와 어긋난 채 남아 다시 눌러도 계속 실패했다 —
 // 계정을 한 번 다시 읽어 시트를 서버 값으로 다시 그린다(합친 끝 판 넘친 #12). 다시 읽기도 못 하면 되돌린 값 그대로. 다시 읽기가 끝날 때까지
 // 토글은 잠근다 — 먼저 풀면 옛 체크 · 판 번호로 다시 눌러 또 실패했다(처리 다시 검수 A1). 계정 묶음에 refreshLearning이 없으면(공개 직후의
 // 옛 묶음) 세션을 다시 확인하는 restore()로 읽는다 — 그대로 두면 다른 기기가 바꾼 판 번호로 같은 충돌이 되풀이됐다(검수 s3e2 GA2).
 return Promise.resolve().then(()=>typeof account.refreshLearning==='function'?account.refreshLearning():account.restore?.()).then(()=>{if(screen==='world-profile')profile();},()=>{});}).finally(()=>{control.disabled=false;});return;}if(!control.matches?.('[data-town-sharing]'))return;control.disabled=true;const enabled=control.checked,revision=Number(control.dataset.revision);void client.request('town/sharing',{method:'POST',body:{enabled,revision}}).then(()=>town()).catch(error=>{control.checked=!enabled;home.toast(errorText(error));}).finally(()=>{control.disabled=false;});});
// pagehide: 생활 세션을 닫고(그 뒤 계정 정리·늦은 준비가 생활 화면을 다시 세우지 않는다) 지금 시트의 자원을 버린 다음 계정을 멈춘다.
// 2단 알림(단계4 계획 §24-6의 5): 떠날 때와 화면이 숨을 때 1단의 모으던 다시 잡기를 먼저 돌리고(막 낸 답의 「오늘 공부함」) 받히지 않은 설정 · 요약을
// keepalive로 보낸다 — 안드로이드 크롬은 밀어 닫을 때 pagehide 없이 끝나는 일이 많다. 망이 돌아오거나 화면이 다시 보이면 바로 다시 보낸다(retry는 새 이름이라 캐시에 남은 옛 world-push에는 없다 — ?.()로 부른다).
// 떠날 때 1단의 모으던 다시 잡기를 world-push의 「떠나는 중」 안에서 돌린다 — 그 안에서 나가는 요약도 토큰 갱신을 기다리지 않는다(기기 판 설계 관문 GA1).
// worldPush가 꺼진 갈래의 비우기도 try로 감싼다 — 알림 모듈의 비우기가 던지면 같은 pagehide의 life.close() · releaseSheet() · account?.stop()이
// 돌지 않았다(5-3 ② m 검수 F3).
const flushReminders=()=>{const pending=()=>life.reminders?.flushPending?.();if(worldPush)worldPush.flush(pending);else try{pending();}catch{/* 떠나는 정리를 막지 않는다 */}};
window.addEventListener('pagehide',()=>{authBoundary++;flushReminders();writing?.dispose();speaking?.dispose();life.close();releaseSheet();account?.stop();});
window.addEventListener('online',()=>{worldPush?.retry?.();void fullMock?.sync.upload();if(client.snapshot)client.refresh().then(refreshTutorAccount).catch(()=>{});});
// Switching between side-by-side web and desktop windows need not hide either
// document. Refocus must also restore the latest selected companion.
window.addEventListener('focus',()=>{if(!document.hidden&&client.snapshot&&!client.busy)void refreshTutorAccount();});
document.addEventListener('visibilitychange',()=>{if(document.hidden){flushReminders();return;}worldPush?.retry?.();if(client.snapshot&&!client.busy)client.refresh().then(refreshTutorAccount).catch(()=>{});});
// A queued close event from sign-in must not clear a newly opened fitting room.
const worldPanel=$('#world-panel')||$('#panel');
worldPanel.addEventListener('close',()=>{if(!worldPanel.open){gameLaunch++;gameRecovery=null;screen='';hangerSignature='';renderHomeHanger(client.snapshot);releaseSheet();}});
// 2화 칸에서 연 로그인 판을 로그인하지 않고 닫으면 탭 표시를 거둔다(로그인은 쪽을 새로 여니 그때는 남는다). 2화를 다시 여는 길도 그 패널과 함께 잊는다.
worldPanel.addEventListener('close',()=>{if(worldPanel.open)return;gameAgain=null;if(!ep2Login)return;ep2Login=false;if(!client.snapshot&&!accountActionPending)ep2Mark.clear();});
window.__synkWorld={client,screen:()=>screen,wardrobe:()=>wardrobeStudio?.metrics(),life:()=>life.ui?.metrics(),atlas:()=>life.atlasNext?.health?.()??null};
home.connectHost?.({tutorFree:()=>!!(school?.free()||front?.free()),road:()=>seoul.openRoad(),profile,wardrobe,play,town,about,photo,songs,launchGame,prepareTutor,selectTutor,selectLanguage,tutorStatus,hangulReading,setHangulReading,learn:()=>openLife('next'),packs:()=>openLife('packs'),stories:()=>openLife('stories'),review:()=>openLife('review'),cafe:()=>openLife('cafe'),pack:id=>openLife('pack',id),lesson:id=>openLife('start',id),replayOpening:()=>{close();return startOpening(true);}});
// 공개판 설계 §2: 로그인할 때 이 기기의 손님 한글 기록(한글 만나기 진도·첫 실행 답)을 계정으로 옮길지 한 번 묻는다(device-records.mjs).
// 계정 생활 진도와 학습 호스트가 준비된 뒤 입장 관문이 튜터 고르기 앞에서 연다. 다른 계정의 기록에는 쓰지 않는다.
const accountLife=()=>{const owner=client.snapshot?.accountId,ui=life.ui;if(!owner||owner!==life.owner||!ui)throw Object.assign(Error('로그인한 계정이 바뀌었어요.'),{code:'ACCOUNT_CHANGED'});return ui;};
// 화면 언어(10-19 1판): 「한글 기록 이어 가기」 판의 글은 열 때마다 고른 언어로 읽는다(device-records.mjs DEVICE_RECORDS_TEXT와 같은 키).
const deviceRecordsText=()=>({title:t('records.title'),lead:t('records.lead'),move:t('records.move'),keep:t('records.keep'),snapshot:t('records.snapshot'),snapshotBody:t('records.snapshotBody'),
 moving:t('records.moving'),failed:t('records.failed'),moved:t('records.moved'),partly:t('records.partly'),kept:t('records.kept'),pendingKept:t('records.pendingKept'),hangulRow:t('records.hangulRow'),answerRow:t('records.answerRow'),
 answerNew:t('records.answerNew'),answerReads:t('records.answerReads'),graduated:t('records.graduated'),met:n=>t('records.met',{n}),metMastered:(n,m)=>t('records.metMastered',{n,m}),
 skipped:t('records.skipped'),started:t('records.started'),keptHangul:t('records.keptHangul'),keptAnswer:t('records.keptAnswer'),
 lifeRow:t('records.lifeRow'),lessons:n=>t('records.lessons',{n}),reviews:n=>t('records.reviews',{n}),days:n=>t('records.days',{n}),learningRow:t('records.learningRow'),answers:n=>t('records.answers',{n}),profileRow:t('records.profileRow'),profileValue:t('records.profileValue')});
// 생활 진도 옮기기(10-20): 이 계정의 생활 진도에 없는 것만 더하고, 계정 저장(CAS·보낼 칸)이 서버에 닿았는지까지 본다.
async function importDeviceLife(records){
 const owner=client.snapshot?.accountId;
 const progress=life.progress;
 if(!owner||owner!==life.owner||!progress)throw Object.assign(Error('로그인한 계정이 바뀌었어요.'),{code:'ACCOUNT_CHANGED'});
 const added=progress.importRecords(records,{from:'guest-device'});
 // 더한 것이 없어도(앞 시도에서 이미 더했으면) 계정 저장이 서버에 닿았는지 본다 — 다시 고른 시도가 확인 없이 성공으로 끝나지 않게(10-21 검수).
 // 저장 자체가 실패해도 더한 수를 붙여 던진다 — 옮기기 판이 「계정에 더했지만 확인 못 함」으로 기억하게(10-21 백엔드 검수).
 try{await progress.flush();}catch(error){throw Object.assign(error instanceof Error?error:Error(String(error)),{code:error?.code||'LIFE_NOT_SAVED',added});}
 const status=progress.status();if(status.scoped&&status.phase!=='synced')throw Object.assign(Error('생활 진도가 아직 계정에 저장되지 않았어요.'),{code:'LIFE_NOT_SAVED',added});
 refreshLife();life.education?.refresh();return added;
}
let hangulMigrationPort=null;
const deviceRecords=createDeviceRecordsOffer({storage:localStorage,learningStatus:()=>window.SYNKLearningHost?.status?.()||null,hangulPort:()=>hangulMigrationPort,accountOwner:()=>client.snapshot?.accountId||'guest',accountGeneration:()=>client.generation,
 importLife:importDeviceLife,
 accountAnswer:()=>accountLife().hangulReading(),setAccountAnswer:async(answer,options)=>{const ui=accountLife();try{return await ui.setHangulReading(answer,options);}finally{refreshLife();}},
 present:({title,html,onClose})=>{show(title,html,'world-device-records');home.attachPanelResource({dispose:onClose});},close,toast:message=>home.toast(message),head:accountPrint(),text:deviceRecordsText});
commands['seoul-move']=button=>seoul.moveChoice(button.dataset.choice);
commands['device-records']=button=>{const line=document.querySelector('[data-device-records-status]');return deviceRecords.choose(button.dataset.choice,{owner:client.snapshot?.accountId||'guest',
 status:(text,busy)=>{if(line)line.textContent=text;document.querySelectorAll('[data-world="device-records"]').forEach(node=>{node.disabled=busy;});}});};
seoul=createSeoulEntry({dramaPending:()=>dramaRequested||me2Requested||reminderWaiting(),
 // 내 길의 「내 4급」 줄: 서울행을 마친 것으로 적지 않고 바로가기와 같은 표시로 학교를 연다. 학교가 막힌 계정이면 false(줄을 숨긴다).
 keep4Pending:()=>keep4Mark.pending(),openKeep4:()=>{if(!school)return false;keep4Mark.set();if(!school.free()){keep4Mark.clear();return false;}void school.enter();return true;},restored:initialRestoreReady,client:()=>client,life,home,worldUrl,launchGame,show,close,selectLanguage,tutorStatus,native:()=>operating&&account?.supportsSpeaking===false,frontOn:()=>!!(school?.soon()||front?.soon()),schoolOn:()=>!!school?.soon(),
 // 서울행 얼굴 고르기의 「내 사진으로」 칸(설계 seoul-arrival 5절 「사진」): 내 정보 시트의 제2의 나 줄과 같은 조건 · 같은 판을 쓴다.
 // 시범 밖(계정 모드 아님 · PC 창)은 정해진 「아님」, 다른 계정의 응답은 버려 모름(null)으로 돌려준다.
 me2:{status:()=>me2Status(),open:()=>openMe2()},
 // 내 길의 2화 칸(장 261215-LIFE-seoul-drama-ep2-play): 기록은 season1, 창과 로그인은 셸, 틀과 잇는 일은 seoul-entry가 맡는다. 스위치가 닫혀 있으면 내 길은 지금 모양 그대로다.
 // open은 화 이름을 받는다('s1e03'부터 's1e08'이면 그 화의 스위치, 그 밖은 2화 스위치).
 ep2:{open:ep=>epOn(ep),get season1(){return season1;},get guest(){return guestSeason1;},get mark(){return ep2Mark;},login:()=>signInForEp2(),choose:()=>chooseLife(),closed:()=>redrawLife()}});
// 첫날 끝 · 맞춤 앞면(1차, 결정 11-19): 서울행을 끝낸 학생은 튜터 고르기 · 펠트 동네 대신 앞면을 홈으로 쓴다. 스위치(FRONT_AUTO)를 끄면 지금 길 그대로다.
front=createFrontEntry({client:()=>client,life,home,worldUrl,launchGame,openLife:(...v)=>openLife(...v),signIn,profile,openStory:()=>seoul.openRoad(),native:()=>operating&&account?.supportsSpeaking===false,
 // 학교가 홈이 되는 주인에게는 앞면 · 동아리장 알림이 없다(교차 검수 12-04 P1) — 서울행 내 길에 「오늘은 여기까지」가 돌아온다.
 schoolOn:()=>!!school?.soon(),
 guestArrival:()=>seoul.arrival?.('guest')||null,newEngine:frontNewEngine,bypass:()=>!!(dramaRequested||me2Requested||wardrobeRequested||examRequested),
 openSettings:()=>{if(!home.showSettings)return false;home.showSettings();const actions=document.querySelector('#world-panel .panel-actions');if(actions){const b=document.createElement('button');b.type='button';b.className='quiet-button';b.textContent=t(client.snapshot?'account.meTitle':'account.title');b.addEventListener('click',()=>{if(client.snapshot)profile();else signIn();});actions.append(b);}return true;},blocked:()=>{try{return !!tutorStatus(client.snapshot?.accountId||'guest')?.blocked;}catch{return true;}},hangulReading:(...v)=>hangulReading(...v),setHangulReading:(...v)=>setHangulReading(...v),
 goalConsent:()=>{let scoped=false;try{scoped=!!life.progress?.status?.()?.scoped;}catch{}return {needed:true,label:t(scoped?'goal.consent.account':'goal.consent.device'),note:t('goal.consent.note')};},
 me2Photo:async()=>{const v=photoView(await me2Status());return v?.on?v.url:null;}});
// 새솔대학교 학교 화면(experiences/school-front, 12-04): 서울행을 끝낸 학생과 ?school=1은 학교가 홈이다. Atlas 신판 주인도 같다(신판 한 길의 홈). 스위치는 SCHOOL_AUTO.
school=createSchoolEntry({openRecovery:()=>{life.recoveryShown=false;showLifeRecovery();},keep4Pending:()=>keep4Mark.pending(),clearKeep4Pending:()=>keep4Mark.clear(),keep4Stamp:()=>keep4Mark.stamp(),client:()=>client,life,home,worldUrl,launchGame,openLife:(...v)=>openLife(...v),signIn,profile,openStory:opts=>seoul.openRoad(opts),openTown:()=>town(),selectLanguage,close,
 // 공개본 「준비 중 · 2027년 2월」(LEARN_SOON, 11-24 · 12-04 유호님 확정): 학교에서 옛 레슨 · 게임을 눌러도 배우기 판과 같은 안내를 띄운다. 로컬 시험 서버(data-learn-soon="off")는 끈다.
 learnSoon:()=>LEARN_SOON&&document.documentElement?.dataset?.learnSoon!=='off'?()=>learnSoon.open():null,
 // 학교 알림 종이 대신 WORLD 설정 시트를 학교 위에 연다 — 1단 권한 묻기 · 2단 「앱을 닫아도 받기」 동의가 그 시트의 「학습 알림」 묶음에 있다.
 // home.showSettings는 화면 · 소리 설정만 그린다(학습 알림 묶음은 설정 단추의 showTutorSettings가 붙인다) — 같은 묶음을 여기서 붙이고 그 자리로 내린다.
 openSettings:()=>{const reminders=life.reminders;if(!home.showSettings||!reminders?.settingsMarkup)return false;home.showSettings();const content=document.querySelector('#world-panel #panel-content');
  if(!content)return false;
  if(!content.querySelector('[data-reminder-settings]')){const actions=content.querySelector('.panel-actions');if(actions)actions.insertAdjacentHTML('beforebegin',reminders.settingsMarkup());else content.insertAdjacentHTML('beforeend',reminders.settingsMarkup());reminders.bindSettings?.(content);}
  try{content.querySelector('[data-reminder-settings]')?.scrollIntoView?.({block:'start'});}catch{}return true;},
 openWriting:(...v)=>openWriting(...v),openSpeaking:(...v)=>speakingModule?openSpeaking(...v):{unavailable:true},native:()=>operating&&account?.supportsSpeaking===false,
 openFullMock:(...v)=>openFullMock(...v),fullMock:()=>fullMockView(),
 guestArrival:()=>seoul.arrival?.('guest')||null,saveGuestArrival:patch=>{try{const old=JSON.parse(localStorage.getItem(GUEST_ARRIVAL_KEY)||'null');if(!old||typeof old!=='object'||Array.isArray(old))return false;
  // 학기 첫날 기준(issuedAt)이 없던 옛 사본은 지금까지의 updatedAt을 첫날로 남긴다 — 꿈만 바꿔도 학교 학기 날수가 1일째로 돌아가지 않게.
  const first=Number.isFinite(old.issuedAt)&&old.issuedAt>0?{}:Number.isFinite(old.updatedAt)&&old.updatedAt>0?{issuedAt:old.updatedAt}:{};
  localStorage.setItem(GUEST_ARRIVAL_KEY,JSON.stringify({...old,...first,...patch,updatedAt:Date.now()}));return true;}catch{return false;}},
 bypass:()=>!!(dramaRequested||me2Requested||wardrobeRequested||examRequested),blocked:()=>{try{return !!tutorStatus(client.snapshot?.accountId||'guest')?.blocked;}catch{return true;}},
 classroom:()=>!!(operating&&client.snapshot&&account?.supportsClassroom),studyTimes:snapshot=>studyTimes(snapshot),writingTimes:()=>{try{return readWritingSummary({storage:localStorage,owner:writingOwnerId()}).times;}catch{return [];}},
 me2Photo:async()=>{const v=photoView(await me2Status());return v?.on?v.url:null;}});
entryGate=createWorldEntryGate({
 restore:async()=>{await initialRestoreReady;if(sessionTask)await sessionTask;else if(!sessionConfirmed)await restoreSession();},
 prepare:prepareWorldTutor,
 offer:async identity=>{
  hangulMigrationPort?.dispose();hangulMigrationPort=null;
  if(operating&&identity.owner!=='guest'){
   const education=life.education;let port;
   try{port=await account.prepareHangulProgress({storage:localStorage,target:window});}
   catch{home.toast('한글 기록 옮기기는 계정 저장이 준비되면 다시 물어볼게요.');return null;}
   if(identity.owner!==(client.snapshot?.accountId||'guest')||identity.generation!==client.generation||life.closed||life.education!==education){port.dispose();return null;}
   hangulMigrationPort=port;
  }
  // Atlas 새 길: 이 주인의 새 길 입구가 손님 저장소에서 옮길 수를 센다(올리는 길의 계정일 때만).
  const next=identity.owner!=='guest'&&life.owner===identity.owner?life.atlasNext:null;
  return deviceRecords.offer(identity,{atlas:next?input=>next.guestMove(input):null});
 },
 read:()=>({owner:client.snapshot?.accountId||'guest',generation:client.generation,tutor:home.tutor?.().tutor||((school?.free()||front?.free())&&!dramaInvite.language?'front':null)}),
 choose:then=>dramaInvite.language&&operating&&!client.snapshot?signInForDramaInvite():home.ensureTutor?.(then),
 onState:state=>{home.setEntryState?.(state);home.setSceneActive?.(state.phase==='ready');},
 onEnter:identity=>{
  seoul.syncDoor();
  if(entryDestinationHandled)return;entryDestinationHandled=true;
  queueMicrotask(()=>{
   if(entryGate.state().phase!=='ready'||identity.owner!==(client.snapshot?.accountId||'guest')||identity.generation!==client.generation)return;
   // 앞면 학생은 앞면이 홈이다(바로가기 주소는 frontMode가 걸러 지금 길로 간다). 틀을 못 올리면(기다림 한도 · 주인 바뀜) 지금 길 그대로.
   const same=()=>entryGate.state().phase==='ready'&&identity.owner===(client.snapshot?.accountId||'guest')&&identity.generation===client.generation;
   // 학교가 올라온 뒤에도 기다리던 알림 자리(복습 · 계획 · 시험 점검)를 연다 — 그 시트는 학교 틀 위에 뜬다.
   if(school?.free()&&!dramaInvite.language){void school.enter().then(()=>{if(same())openReminderLink();},()=>{if(same())openReminderLink();});return;}
   if(front?.free()&&!dramaInvite.language){void front.enter().then(ok=>{if(!ok&&same())openReminderLink();},()=>{if(same())openReminderLink();});return;}
   if(wardrobeRequested){if(client.snapshot)void wardrobe();else signIn();}
   else if(new URLSearchParams(location.search).get('cafe')==='1')void openLife('cafe').catch(()=>home.toast('카페를 열지 못했어요. 우리 동네에서 카페를 다시 눌러 주세요.'));
   // ?drama=1(11-02): 드라마 말하기 1화 코호트 링크 — 다른 게임과 같은 launchGame(로그인 전이면 로그인부터).
   else if(dramaRequested){
    if(client.snapshot){
     if(dramaInvite.language)finishDramaInvite();
     else try{sessionStorage.removeItem(DRAMA_PENDING);}catch{}
    }
    void launchGame('drama');
   }
   // 한 번만 도는 바로가기라 계정이 바뀌어 멈춘 것(코드 없는 오류)은 알리지 않는다 — 「다시 시도」할 일이 아니다.
   else if(me2Requested){if(client.snapshot)try{sessionStorage.removeItem(ME2_PENDING);}catch{}void openMe2().catch(error=>{if(error?.code)home.toast(errorText(error));});}
   else if(writingRequested)void openWriting();
   else if(examRequested)void openExamLink().catch(error=>{if(error?.code)home.toast(errorText(error));});
   else openReminderLink();
  });
 },
 onError:showEntryRecovery
});
window.__synkWorld.entry=()=>entryGate.state();
worldPanel.addEventListener('close',()=>queueMicrotask(()=>{
 if(!worldRequested||worldPanel.open)return;
 if(inviteLoginShown&&dramaInvite.language&&!client.snapshot&&!accountActionPending){leaveDramaInvite();return;}
 const phase=entryGate.state().phase;
 if(phase==='restoring'){resumeEntryAfterClosedLogin();return;}
 if(phase!=='error'&&(phase!=='choosing'||home.tutor?.().tutor||home.tutor?.().active))return;
 entryGate.cancel();void startOpening(true);
}));
if(home.isMaru){const recovery=document.createElement('button');recovery.id='tutor-save-recovery';recovery.className='quiet-button';recovery.dataset.world='life-recovery';recovery.dataset.i18n='home.memory.recovery';recovery.textContent=t('home.memory.recovery');recovery.hidden=true;document.querySelector('#life-progress-caption')?.after(recovery);}
// 원래 준비 시점: 여기부터 WorldClient 변경을 화면(onClientChange·home의 synk-world-session)에 잇는다. 미리 끝난 복원의 변경은 한 번 다시 알린다.
shellOpen=true;
if(shellHidden)life.close();
if(shellMissed)client.emit();
const initial=await initialRestore;finishInitialRestore(initial);
// 같은 경계에서 뒤의 복원(입장 관문·다시 연결)이 이미 계정을 세웠으면 옛 실패·미복원으로 환영 화면을 띄우지 않는다.
const initialCurrent=()=>restoreCurrent(initial)&&!client.snapshot;
if(initial.failed&&!home.isMaru&&initialCurrent())welcome();
await openingReady;
if(!home.isMaru&&!initial.restored&&initialCurrent()&&!localStorage.getItem('synk-world-v1-welcomed'))welcome();
onClientChange();
if(new URLSearchParams(location.search).get('tutor')==='choose')home.chooseTutor?.();
