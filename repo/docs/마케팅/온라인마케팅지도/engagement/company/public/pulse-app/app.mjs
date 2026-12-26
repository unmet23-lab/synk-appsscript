import {request as networkRequest,parseInvite,PulseError,clock,esc,prose,copyOut,hasWord,toggleWord,marketingList,marketingReport,peopleList,errorText} from './api.mjs';
import {draftKitValues,kitUploadMemory,fileSha256} from './preview-view.mjs';
import {createCompanyEntryReceiver} from './entry-handoff.mjs';
import {formatInviteCode} from './entry-code.mjs';
import {refreshCasting,takeCastingValues,syncCastingChoices,readCastingCode,applyCastingItem,castingCodeResult} from './casting-view.mjs';
import {snapshotDeliverableRows,restoreDeliverableRows} from './deliverables-view.mjs';
import {productionUI,feedbackDraftChanged,addProductionDraftReset,forgetDraftNotes,saveDraftNotes,readDraftNotes} from './production-ui.mjs';
import {kickoffSubmission} from './kickoff-view.mjs';
import {previewApprovalState} from './production-context.mjs';
import {strategySaveMessage,strategyUnsavedReviewMessage,strategyReviewState,castingCodeSaveMessage} from './strategy-view.mjs';
import {sceneConfirmation} from './scene-requests-view.mjs';
import {header,headerCrumb,welcome,login,picker,projectView,roomShown,dialogContent,payReadNote,payReadLine,liveView,headJournal,staffNotifyLabel,roomBriefView,moreNew} from './views.mjs';
import {createLiveConnection,projectRevision,roomFace} from './live.mjs';
import {publicBackend,projectBackend,resumableDraft,sentRoom} from './request-backend.mjs';
import {photoReady} from './photo-ready.mjs';
import {mountRequestFlow} from './request-flow.mjs';
import {dropSecondPress} from './press.mjs';
import {mountEntry,mountRoom,mountDraft,mountDirection,JOURNAL_SHOWN,JOURNAL_SHEET,journalOverlay,journalSetOpen,journalFocus,sayPhotoChips,keepWhole,briefSetOpen,briefFocus,mountBrief,bindLightbox,syncLightbox,copyRow} from './film-views.mjs';
import {sweepHalls} from './hall.mjs';
import {mountFilmList,leanData,pausedSay} from './film-home.mjs';
import {mountReview,mountFinal,markGot,stampMoment} from './film-review.mjs';
import {draftModel,deskModel,roomState,roomStage,directionModel,mainFinal,usesRoom,roomTab,roomRoute,journalModel,journalShownIds,journalSeenUpTo,marketingHeads,peopleRequests,openRequest,makeStepsOf,payCardUrl,payCardInText,payGuideJoin,payNoticed,arrival,replyRows,replyPairs} from './room-view.mjs';
import {PACKAGES,MODEL_LINES,parseFitPrefill,paidPriceOf,isMail} from './request-data.mjs';
import {sheetCode} from './sheet-in.mjs';
import {MODEL_OPTIONAL_CHOICES,personaRefOf,castingOf} from './casting-choice.mjs';
import {PERSONA_DONE} from './persona-view.mjs';
import {ACTIVE_ROSTER_MODELS,rosterWith} from './casting-catalog.mjs';
import {withDeviceDeadline,deviceAvailability,deviceConnectionNote,deviceKey,canMigrateDevice,foregroundProjectOptions,rejectedDeviceRegistration,deviceFailureText} from './push.mjs';
import {installationEnvironment,installationGuide,devicePermissionTimeout} from './install.mjs';
import {setLocale,locale,htmlLang,pickLocale,intlLocale,DICTIONARY_LOCALES,t,k} from './i18n.mjs';
import {LOCALE_EVENT,chooseLocale,storedLocale,setOfferedLocales} from './locale-menu.mjs';
import {closePremiere,premiereOpen,premiereShow,tellPremiere} from './premiere.mjs';
import {doorSeen,markSeen} from './room-door.mjs';
import {stageFiles} from './door-stage.mjs';
import {outside} from './keep-file.mjs';
import {noteParts,pointFilm,pointStills,stillNotes,strayNotes} from './point-note.mjs';
import {fixedOf,fixedLook} from './fixed-look.mjs';
import {postLook,postable} from './post-look.mjs';
import {approveAsk,decideSlide,mountDecide} from './slide-decide.mjs';
import {titleFirst,writeIn,inSight,keysRise} from './touch.mjs';

// Live project contents, credentials and drafts stay in memory. Only the
// explicitly selected demo persists its own fictional project in localStorage.
// The service worker stores the public shell, never project/API responses.
let initialInvite=new URLSearchParams(location.hash.slice(1)).get('invite')||'';
const parseShareToken=value=>{const token=String(value||'').trim();return /^[A-Za-z0-9_-]{24,120}$/.test(token)?token:'';};
const SHARE_SESSION_KEY='synk-pulse-share-token';
const readSessionShare=()=>{try{return parseShareToken(sessionStorage.getItem(SHARE_SESSION_KEY));}catch{return '';}};
const writeSessionShare=token=>{try{if(token)sessionStorage.setItem(SHARE_SESSION_KEY,token);else sessionStorage.removeItem(SHARE_SESSION_KEY);}catch{}};
const hashShare=!initialInvite?parseShareToken(new URLSearchParams(location.hash.slice(1)).get('share')):'';
const bootSearch=new URLSearchParams(location.search);
// 받은 링크로 방을 여는 동안, 그리고 연결이 막혀 기다리는 동안에만 그 링크를 이 창에 적어 둔다(12-26 검수). 주소에서는 곧바로 지우니, 적어 두지 않으면 기다리다 새로 고친 손님이 링크를 잃고 의뢰를 권하는 첫 화면에 선다.
// 메일의 「?open=mail」로 온 손님은 링크가 없어 그 말(HELD_MAIL)을 적는다. 방이 열리거나, 끝난 링크라는 답을 받거나, 처음으로 가거나, 다른 링크를 열면 지운다(holdRoom). 창을 닫으면 함께 사라진다.
const HELD_KEY='synk-pulse-held',HELD_MAIL='open=mail';
const keepHeld=value=>{try{if(value)sessionStorage.setItem(HELD_KEY,value);else sessionStorage.removeItem(HELD_KEY);}catch{}};
const heldBoot=(()=>{if(initialInvite||hashShare||['mode','demo','start','open'].some(name=>bootSearch.has(name)))return '';try{return sessionStorage.getItem(HELD_KEY)||'';}catch{return '';}})();
if(heldBoot&&heldBoot!==HELD_MAIL)initialInvite=heldBoot;
// 메일의 「?open=mail」(판 4)도 주소를 지우기 전에 읽는다. 첫 화면에서 다시 열기 판을 열어 둔다(applyMailOpen).
// 그 단추로 온 손님은 자기 방을 여는 중이니, 이 창에서 앞서 본 나눔 화면을 이어 보이지 않는다(12-26 검수).
const OPEN_MAIL=bootSearch.get('open')==='mail'||heldBoot===HELD_MAIL;
if(initialInvite||OPEN_MAIL)writeSessionShare('');
let initialShare=hashShare||(!initialInvite&&!OPEN_MAIL&&!bootSearch.has('mode')&&!bootSearch.has('demo')&&!bootSearch.has('start')?readSessionShare():'');
// 옛 체험의 주소는 ?demo=gift다. 옛 링크와 설치된 PC 앱(허용 목록이 ?demo=coffee만 받는다)을 위해 옛 주소도 같은 체험으로 잇는다.
const demoMode=!initialInvite&&!initialShare&&['gift','coffee'].includes(new URLSearchParams(location.search).get('demo'));
const demo=demoMode?(await import('./demo.mjs')).createDemoSession():null;
const request=(path,settings={})=>demo?demo.request(path,settings):networkRequest(path,foregroundProjectOptions(path,settings,document.visibilityState==='visible'));
// 직원 화면 딥링크(프로젝트 · 탭 · 장면 · 기록 · 알림)는 로그인하러 워크스페이스에 다녀오면 ?mode=staff만 남는다. 「SYNK ID로 로그인」을 누를 때 이 창의 sessionStorage에
// 적어 두고, 꼬리 없이 직원 화면으로 돌아온 부팅에서 한 번 읽고 지운다(30분 안 · 저장소를 못 쓰면 없음 — 내 모델의 memberReturn과 같은 꼴).
const STAFF_RETURN_KEY='synk-pulse-staff-return';
const staffSearch=(()=>{const opened=location.search,here=new URLSearchParams(opened);if(here.get('mode')!=='staff')return opened;let saved=null;try{const raw=sessionStorage.getItem(STAFF_RETURN_KEY);sessionStorage.removeItem(STAFF_RETURN_KEY);saved=raw?JSON.parse(raw):null;}catch{}if([...here.keys()].some(key=>key!=='mode')||typeof saved?.search!=='string')return opened;const age=Date.now()-Number(saved.at);if(!(age>=0&&age<1800000))return opened;const back=new URLSearchParams(saved.search);return back.get('mode')==='staff'?'?'+back.toString():opened;})();
let staffReturnSearch=staffSearch;
const openNotificationsOnStart=new URLSearchParams(staffSearch).get('notifications')==='1';
const staffMode=!demoMode&&new URLSearchParams(location.search).get('mode')==='staff';
// 새 예시(?demo=film)와 바로 의뢰(?start=request · synk.im에서 넘어오는 길). 둘 다 render() 밖 전용 칸에서 돈다.
// 둘 다 처음 한 번만 뜻이 있다 — 예시는 화면 언어가 한국어가 아니면 열지 않고(openFilmDemo), 바로 의뢰는 의뢰서를 닫으면 끝난다(closeFlow). 그 뒤에 다시 붙이는 첫 화면은 쇼릴을 기다리지 않는다.
let filmDemo=!initialInvite&&!initialShare&&!demoMode&&!staffMode&&new URLSearchParams(location.search).get('demo')==='film';
let startRequest=!initialInvite&&!initialShare&&!demoMode&&!staffMode&&new URLSearchParams(location.search).get('start')==='request';
let initialFitPrefill=startRequest?parseFitPrefill(location.search):null;
// 우리 가게 한 장을 들고 온 길(12-25): 주소의 # 뒤에 실린 코드를 아래에서 주소를 지우기 전에 읽는다. 풀기는 의뢰서를 열 때 한다(request-backend.mjs).
let initialSheet=startRequest&&/[#&]sheet=/.test(location.hash)?sheetCode(location.hash):null,sheetGiven=false;
// 고르기 전에 휴대폰이 이 탭을 다시 열어도 한 장을 다시 적지 않게, 초안이 설 때까지 이 탭의 sessionStorage에 코드만 둔다(탭을 닫으면 사라진다). given은 의뢰서에 한 번 건넸다는 표시다.
const SHEET_KEY='synk-pulse-shop-sheet';
const keepSheet=code=>{try{if(code)sessionStorage.setItem(SHEET_KEY,JSON.stringify({code,given:sheetGiven}));else sessionStorage.removeItem(SHEET_KEY);}catch{}};
if(initialSheet)keepSheet(initialSheet);
else if(initialSheet===null&&!initialInvite&&!initialShare&&!demoMode&&!staffMode&&!filmDemo){try{const kept=JSON.parse(sessionStorage.getItem(SHEET_KEY)||'null');if(kept?.code){initialSheet=sheetCode('#sheet='+kept.code);sheetGiven=kept.given===true;}}catch{}}
let initialStaffProject=staffMode?new URLSearchParams(staffSearch).get('project')||'':'';
const initialStaffTab=staffMode?new URLSearchParams(staffSearch).get('tab')||'':'';
let initialStaffScene=staffMode?new URLSearchParams(staffSearch).get('scene')||'':'';
let initialStaffHistory=staffMode?readStaffHistoryTarget(staffSearch):null;
let pendingInitialScene='';
// 예시는 장면 꼬리(#room 같은 영문 낱말 하나)만 남긴다 — 장면 주소로 바로 열리게(demo-film.mjs가 시작할 때 읽는다).
// 링크의 언어(?lang=)는 주소를 지우기 전에 읽어 둔다. 고르는 것은 시작 흐름이 서버가 허락한 목록 안에서 한다(applyLocale).
const linkLang=String(new URLSearchParams(location.search).get('lang')||'').toLowerCase().slice(0,8);
// 「내 모델」(PULSE 인물 판 4)의 SYNK ID 로그인에서 돌아온 길: 실패면 서버가 /pulse-app/?login=failed로 보낸다 — 주소를 지우기 전에 읽는다(설계 4-2 · 5판 D1).
// 어디로 돌아갈지(내 모델 · 그 고객 방의 모아 두기)는 떠나기 전에 이 창의 sessionStorage에 적어 두고 여기서 한 번 읽고 지운다(30분 안 · 저장소를 못 쓰면 없음).
const LOGIN_FAILED=typeof location!=='undefined'&&new URLSearchParams(location.search).get('login')==='failed';
const MEMBER_RETURN_KEY='synk-pulse-member-return';
let memberReturn=(()=>{try{const raw=sessionStorage.getItem(MEMBER_RETURN_KEY);sessionStorage.removeItem(MEMBER_RETURN_KEY);const value=raw?JSON.parse(raw):null;return value&&['models','keep'].includes(value.to)&&Date.now()-Number(value.at)<1800000?value:null;}catch{return null;}})();
const leftBack=Number(history.state?.sxRoom)||0,leftFlow=Number(history.state?.requestFlow)||0;
history.replaceState({},'',location.pathname+(demoMode?(/\bElectron\//.test(navigator.userAgent||'')?'?demo=coffee':'?demo=gift'):staffMode?'?mode=staff':filmDemo?'?demo=film'+(/^#[a-z]{2,12}$/.test(location.hash)?location.hash:''):''));
// 새로고침해도 뒤로 가기에 넣어 둔 기록의 수는 남긴다 — 화면이 뜬 뒤 그만큼 빼야 다음 뒤로가 헛돌지 않는다(syncBack).
if(leftBack)history.replaceState({sxRoom:leftBack},'');
else if(leftFlow)history.replaceState({requestFlow:leftFlow},'');
const s={demo:demoMode,demoGuide:null,demoPersistent:true,mode:staffMode?'staff':'customer',user:null,workspace:null,project:null,canEdit:false,csrf:'',tab:'strategy',editor:null,versionId:'',compare:false,showVersion:false,inviteUrl:'',inviteCode:'',inviteFor:'',newProject:false,installPrompt:null,error:'',conflict:false,workflow:[],castingCode:null,castingCodeOpen:null,
  // 메일 여쭙는 줄을 닫았는지(12-25): 이 기기, 이 프로젝트에서만 기억한다. 닫아도 「더 보기」에는 남는다.
  get mailQuiet(){try{return localStorage.getItem(mailQuietKey())==='1';}catch{return false;}}};
const mailQuietKey=()=>'synk-pulse-mail-quiet:'+(s.project?.id||'');
// PC 앱은 PULSE를 자기 창(Electron)으로 연다. 그 창에서는 설치 안내 단추와 기기 알림 켜기를 두지 않고(views.mjs header·liveView), 기억하기·체험 글은 「이 브라우저」 대신 「이 PC 앱」이라 쓴다.
// 표시는 install.mjs installationEnvironment와 같다. 맨 위에서는 가져온 함수를 부르지 않는다 — 운영 후보의 vm 시험(git 밖 파일 포함)이 import 없이 이 줄까지 돌린다.
s.desktopApp=/\bElectron\//.test(navigator.userAgent||'');
// 카카오톡 같은 앱 안 브라우저(install.mjs의 embedded와 같은 식). 「파일 받기」 주소를 첨부로 받게 하고(api.mjs saveUrl), 묶음(ZIP)은 다른 브라우저로 열라고 알린다(views.mjs archiveLine).
s.embedded=/(?:KAKAOTALK|Instagram|FBAN|FBAV|Line\/|NAVER\(|DaumApps|;\s*wv\))/i.test(navigator.userAgent||'');
const main=document.querySelector('#main'),dialog=document.querySelector('#app-dialog');
// 첫 화면 · 의뢰서는 film.css 하나로 그린다. 옛 CSS는 직원 화면과 프로젝트를 열 때만 film.css 앞에 꽂고(옛 탭의 폼 · 규격표가 쓴다), 다 읽은 뒤 그린다. 못 읽어도 film.css만으로 그린다.
const LEGACY_CSS=['app.css','casting.css','production.css','preview.css','slate.css','slate-screens.css','slate-legacy.css'];
let legacyCss=null,legacyCssReady=typeof document.createElement!=='function';
const LEGACY_WAIT_MS=8000; // 한 장의 응답이 멎어도 방은 연다(12-26 검수). film.css만으로도 서고, 늦게 온 옷은 그때 입는다.
// 이 CSS를 받는 때가 곧 방으로 가는 때라, 무대의 하늘과 문틀과 풀밭, 화면 글꼴도 함께 받기 시작한다. 방을 그린 뒤에 받으면 글자 모양이 한 번 바뀌고 풀밭이 1초 가까이 늦게 붙는다(12-25). 나눔 화면은 이 무대를 쓰지 않는다.
let stageAhead=null;
function fetchStage(){
  if(stageAhead||staffMode)return;stageAhead=[];
  if(document.documentElement?.lang!=='en')void document.fonts?.load?.('16px "SYNK Sans"','차례').catch?.(()=>{}); // i18n-skip
  if(!initialShare&&typeof Image==='function')stageAhead=stageFiles().map(src=>{const image=new Image();image.src=src;return image;});
}
// 의뢰서를 보내고 접수증을 읽는 동안에는 방의 것을 받아만 둔다. 여기서 옛 CSS를 입히면 읽던 접수증의 글자 굵기와 칸 높이가 달라진다(12-25).
function fetchRoomAhead(){
  if(legacyCss||legacyCssReady||staffMode)return;fetchStage();
  for(const file of [...LEGACY_CSS,'film-legacy.css']){const link=document.createElement('link');link.rel='preload';link.as='style';link.href='./'+file;document.head.append(link);}
}
function ensureLegacyCss(){
  if(legacyCss)return legacyCss;
  if(legacyCssReady)return legacyCss=Promise.resolve();
  fetchStage();
  const anchor=document.querySelector('#film-css'),add=(file,after)=>new Promise(resolve=>{const link=document.createElement('link');link.rel='stylesheet';link.href='./'+file;link.onload=link.onerror=()=>resolve();if(anchor){if(after)anchor.after(link);else anchor.before(link);}else document.head.append(link);});
  const all=Promise.all([...LEGACY_CSS.map(file=>add(file,false)),add('film-legacy.css',true),...(staffMode?[new Promise(resolve=>{const link=document.createElement('link');link.rel='stylesheet';link.href='./staff.css';link.onload=link.onerror=()=>resolve();document.head.append(link);})]:[])]);
  legacyCss=(staffMode?all:Promise.race([new Promise(resolve=>setTimeout(resolve,LEGACY_WAIT_MS)),all])).then(()=>{legacyCssReady=true;}); // 작업실은 staff.css 없이는 색이 다 달라 끝까지 기다린다
  return legacyCss;
}
const wiredMedia=new WeakSet();
const drafts=new Map();let epoch=0,busy=false,loading=false,noticeTimer,leaveAction,confirmAction;
let pendingInvite='',inviteNavigationPrompt=false,inviteNavigationScheduled=false;
let projectShareSeq=0,customerShareSeq=0;
// 꾸러미 칸에 이미 올린 파일(고른 File 그대로일 때만 다시 쓴다 — 이름 · 크기 · 고친 때가 같은 다른 그림을 옛 파일로 붙이지 않게, 구현 검수 GA7).
const bonusUploads=new WeakMap();
// 같은 File을 다시 저장할 때 앞서 올린 파일을 다시 쓰는 시간 — 서버는 한 시간 넘게 칸에 붙지 않은 파일을 정리 대상으로 보아 다시 붙이지 않으니, 그보다 넉넉히 짧게 잡는다.
const BONUS_UPLOAD_REUSE_MS=1800000;
async function bonusUpload(file){const kept=bonusUploads.get(file);if(kept&&Date.now()-kept.at<BONUS_UPLOAD_REUSE_MS)return kept.id;const id=await uploadStaffMedia(file,{purpose:'bonus'});bonusUploads.set(file,{id,at:Date.now()});return id;}
// 전체 받기의 시작 신호를 기다리는 상한: 서버는 자리를 잡은 때부터 2분 안에 첫 조각을 내거나 408을 돌려준다.
const DELIVERY_ARCHIVE_WAIT_MS=150000;
let pendingInviteRequest=null,pulseEntryReceiver=null,pulseEntrySuspended=false;
// 고객 화면은 프로젝트를 확인하는 동안 「초대 링크 붙여 넣기」 첫 화면 대신 확인 중 표시를 둔다(10-19 검수: 링크를 눌렀는데 붙여 넣기 화면이 먼저 보였다).
let booting=!demo&&!filmDemo;
// 예시 주소로 바로 온 손님은 예시가 설 때까지 기다리는 화면을 둔다. 첫 화면은 예시가 덮은 뒤에 그 뒤에 그린다(흰 화면이 스쳤다, 12-25).
let demoWait=filmDemo;
// 기다리는 화면의 바탕(boot-locale.js가 골라 둔 것)은 첫 화면이 서면 뗀다. 방에서 새 링크로 옮겨 갈 때처럼 나중에 다시 기다리면 하늘에서 기다린다(첫 화면은 기다리는 동안에도 서 있어 그대로 둔다).
// 방을 보던 기기인지는 다음에 열 때 처음부터 하늘에서 기다리게 이 기기에만 적는다.
let lastRoom=null,roomUnsure=false; // roomUnsure: 연결이 끊겨 방이 있는지 확인하지 못했다. 이때 첫 화면에 선 것은 방이 없다는 뜻이 아니라 표시를 지우지 않는다(12-26 검수).
const MAIL_SENT='synk-pulse-mail-sent'; // 코드를 받으려고 적은 메일(resumeMail). 어느 길로든 방이 서면 쓸 일이 끝나 지운다
function bootTone(waiting){
  const list=document.documentElement.classList;
  if(s.roomHeld){list.toggle('boot-paper',false);list.toggle('boot-sky',true);return;}
  if(waiting){if(s.mode==='customer'&&(s.shareView||!entryHandle)&&!list.contains?.('boot-paper'))list.toggle('boot-sky',true);return;}
  for(const name of ['boot-sky','boot-paper'])list.toggle(name,false);
  const room=roomCustomer();if(room===lastRoom||s.mode!=='customer'||demo||filmDemo||s.shareView||s.entryError||!room&&roomUnsure)return;
  lastRoom=room;try{if(room){localStorage.setItem('pulse-last-room','1');localStorage.removeItem(MAIL_SENT);}else localStorage.removeItem('pulse-last-room');}catch{}
}
// 방을 쓰던 기기에서 켤 때 연결이 막히면(끊김, 서버가 잠깐 쉼) 의뢰를 권하는 첫 화면 대신 하늘에 그대로 서서 기다린다(views.mjs roomHeld). 첫 화면이 서면 맡긴 일이 사라진 것처럼 보인다(12-26).
// 연결이 돌아오거나 이 화면으로 돌아오면 바로, 그런 신호가 없으면 5초에서 1분까지 간격을 늘려 가며 스스로 다시 연다.
const hadRoom=()=>{try{return localStorage.getItem('pulse-last-room')==='1';}catch{return false;}};
// 메일로 받은 링크를 누른 손님도 같다: 그 링크를 쥔 채 기다렸다가 다시 연다. 링크가 메일에 있어 첫 화면의 초대코드 칸에는 넣을 것이 없다.
// 기다리는 동안 새로 고쳐도 이어지게 쥔 것을 이 창에 적고(keepHeld), 기다림이 끝나면 지운다.
let heldTimer=0,heldWait=0,heldInvite='';
function holdRoom(on,invite=''){clearTimeout(heldTimer);s.roomHeld=on;heldInvite=on?invite:'';keepHeld(on?invite||(OPEN_MAIL?HELD_MAIL:''):'');heldWait=on?Math.min(60000,heldWait*2||5000):0;if(on)heldTimer=setTimeout(openHeld,heldWait);}
function openHeld(){if(s.roomHeld&&!document.hidden)void start(heldInvite);}
// 작업실은 작업실 CSS가 다 온 뒤에 갈아입는다. 먼저 벗으면 꾸미지 않은 글자가 한 번 스친다(12-25).
if(staffMode){const dress=()=>{const list=document.documentElement?.classList;list?.remove?.('sx');list?.add?.('is-staff');};if(legacyCssReady)dress();else void ensureLegacyCss().then(dress);const caption=document.querySelector?.('.header-caption');if(caption)caption.textContent='작업실';} // i18n-skip
if(staffMode||demoMode||initialInvite||initialShare||document.documentElement?.classList?.contains?.('boot-sky'))void ensureLegacyCss();
// 연결이 끝나 프로젝트를 닫을 때 쓰던 글을 이 창의 메모리에만 잠시 보관했다가, 같은 프로젝트로 다시 연결되면 되살린다(저장소에는 쓰지 않는다).
let keptDrafts=null;
// 담당자가 「캐스팅북 코드로 채우기」에서 저장을 누른 조합. 저장 알림을 그 조합으로 말하고, 저장 뒤에도 그 글을 칸에 남겨 「지금 저장된 조합」을 그 자리에서 보인다.
let castingCodeSave=null;
// 확인 중 표시는 그릴 때마다 지금 언어로 만든다(언어는 서버 답을 받은 뒤에 정해진다 — 그 전에는 한국어).
// 화면 언어를 정하기 전(서버 답 · 사전을 받기 전)의 첫 그리기는 boot-locale.js가 이 기기의 언어로 바꿔 둔 글을 그대로 쓴다 — 느린 연결의 영어 손님에게 영어 → 한국어 → 영어로 바뀌지 않게(최종 검수 F2).
// 바꾸지 않았으면(한국어) 빈 글자라 지금처럼 t()다. 맨 위에서 가져온 함수를 부르지 않는다(vm 시험).
const bootLoading=(()=>{try{const node=document.querySelector('#main .loading');return document.documentElement?.lang&&document.documentElement.lang!=='ko'&&node?String(node.textContent||'').trim():'';}catch{return '';}})();
let localeChosen=false;
const loadingView=()=>'<div class="loading" role="status"><span class="loading-mark"></span>'+esc(!localeChosen&&bootLoading&&locale()==='ko'?bootLoading:t('프로젝트를 확인하고 있어요.'))+'</div>';
let deviceState=null,deviceBusy=false,deviceOperation=0,deviceRefresh=0;
const deviceMigrations=new Set();
let live=null,liveIdentity='',liveSnapshot=null,pendingRemote=null,autoFetching=false,autoAgain=false,composing=false,applyTimer;
s.live={status:'connecting',notifications:[],unreadCount:0,open:false,pending:false,deviceEnabled:false};
const identity=()=>`${s.mode}:${s.user?.id||'customer'}:${s.project?.id||'new'}`;
const draftKey=form=>[identity(),form.dataset.form,form.dataset.id||form.dataset.messageId||'',...(form.dataset.form==='delivery-review'?[form.dataset.reviewStamp??'']:[])].join(':');
const latestPreview=()=>s.project?.versions?.filter(v=>v.kind==='preview').at(-1);
const staffPath=(suffix='')=>`/api/client-projects/${encodeURIComponent(s.project.id)}${suffix}`;
const options=()=>({csrf:s.csrf,staff:s.mode==='staff'});
const projectStamp=()=>({epoch,id:s.project?.id,user:s.user?.id});
const current=stamp=>stamp.epoch===epoch&&(!stamp.id||stamp.id===s.project?.id)&&stamp.user===s.user?.id;
const editable=()=>s.project&&(s.mode!=='staff'||s.canEdit);
const hasDraft=type=>Array.from(drafts.entries()).some(([key,entry])=>key.startsWith(identity()+':'+type+':')&&(type!=='round-draft'||feedbackDraftChanged(s.project,entry)));
const production=productionUI({s,mutate,studioAction,notice,remember,request,options,staffPath,accept,current,projectStamp,hasDraft});

// 알림 글은 부르는 자리에서 번역해 넘긴다. 옛 체험(?demo=gift · coffee)은 한국어로만 돌아 그 바꿈 글은 번역하지 않는다.
function notice(message){if(demo&&/의견을 보냈|고객에게|고르신 대로 잘/.test(message))message='체험 기록에 남겼어요.';const box=document.querySelector('#notice');box.innerHTML=prose(message);box.hidden=false;inSight(box);clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>box.hidden=true,6500);} // i18n-skip
function hideNotice(){const box=document.querySelector('#notice');if(box)box.hidden=true;clearTimeout(noticeTimer);}
// 글 칸의 change는 늘 input 뒤에 온다. 저장해 비운 뒤 화면을 다시 그리면 초점이 남아 있던 칸(아이폰은 단추를 눌러도 초점이 칸에 남는다)이 사라지며 change를 내므로,
// 새로 친 것이 없는 change는 초안으로 받지 않는다(2026-12-24, 남긴 의견이 칸에 그대로 남던 일). 날짜, 숫자, 고르는 칸, 파일은 change만으로도 기억한다.
// 방을 여는 칸(초대코드, 로그인, 알림 메일, 메일과 코드)은 보내지 않은 글이 아니다. 적어 둔 채 닫거나 새로 고치거나 새 링크를 눌러도 「쓰던 글이 사라져요」라고 막지 않는다(12-26).
function remember(event){const field=event.target,form=field.closest?.('form[data-form]');if(!form||!field.name||['invite','login','waitlist','mail-open'].includes(form.dataset.form))return;const key=draftKey(form),entry=drafts.get(key)||{values:{},revision:0};if(event.type==='change'&&/^(textarea|text|search|email|tel|url)$/.test(field.type)&&[undefined,field.value].includes(entry.values[rememberKey(field)]))return;if(form.dataset.form==='feedback'&&!entry.versionId){entry.versionId=s.versionId||latestPreview()?.id||'';if(entry.versionId)s.versionId=entry.versionId;if(form.elements.action)entry.values.action=form.elements.action.value;}entry.values[rememberKey(field)]=field.type==='file'?Array.from(field.files||[]):field.type==='checkbox'?Array.from(form.elements).filter(el=>rememberKey(el)===rememberKey(field)&&el.checked).map(el=>el.value):field.value;if(form.dataset.form==='deliverables'){entry.deliverableRows=snapshotDeliverableRows(form);entry.values.deliverableRevision??=form.elements.deliverableRevision.value;}if(/^(round-|preview-)/.test(form.dataset.form))entry.boundData??={...form.dataset};entry.revision++;drafts.set(key,entry);if(form.dataset.form==='feedback'&&s.mode!=='staff'){const submit=form.querySelector('button[type=submit]');if(submit&&!busy)submit.disabled=!!(entry.versionId&&entry.versionId!==latestPreview()?.id&&entry.values.action!=='support');}}
function restore(scope=document){for(const form of scope.querySelectorAll('form[data-form]')){const entry=drafts.get(draftKey(form));if(!entry)continue;if(entry.boundData){Object.assign(form.dataset,entry.boundData);addProductionDraftReset(form);}if(form.dataset.form==='deliverables'&&entry.deliverableRows){restoreDeliverableRows(form,entry.deliverableRows);addProductionDraftReset(form);}for(const [name,value] of Object.entries(entry.values)){const fields=Array.from(form.elements).filter(el=>rememberKey(el)===name);for(const field of fields){if(field.type==='file'){try{const transfer=new DataTransfer();for(const file of value)transfer.items.add(file);field.files=transfer.files;}catch{}}else if(field.type==='checkbox')field.checked=Array.isArray(value)&&value.includes(field.value);else if(field.type==='radio')field.checked=field.value===value;else field.value=value;const details=field.closest('details');if(details)details.open=true;}}const details=form.closest('details');if(details)details.open=true;}}
function rememberKey(field){
  const row=field.closest?.('[data-remember-key]')?.dataset?.rememberKey;
  return row ? row+':'+field.name : field.name;
}
function clearDraft(key,revision){if(drafts.get(key)?.revision===revision)drafts.delete(key);}
function setBusy(value){busy=value;document.documentElement.classList.toggle('is-busy',value);for(const button of document.querySelectorAll('button[type=submit],[data-mutate]')){if(value){if(button.dataset.wasDisabled===undefined)button.dataset.wasDisabled=String(button.disabled);button.disabled=true;}else if(button.dataset.wasDisabled!==undefined){button.disabled=button.dataset.wasDisabled==='true';delete button.dataset.wasDisabled;}}main.setAttribute('aria-busy',String(value));if(!value){scheduleApply();scheduleInviteNavigation();}}
// 첫 화면이 길어 입장 칸이 화면 밖일 수 있다 — 어느 길로 왔든 새 알림이 나면 그 자리를 보인다. 같은 알림으로 다시 그릴 때는 읽던 자리를 두고 움직이지 않는다.
let shownEntryError=null;
// 무대 띠(hall.mjs)를 옮겨 끼울 때 그 띠를 그린 언어 — 언어를 바꾼 그리기에서는 옮겨 끼우지 않고 새 언어로 그린 띠를 쓴다(최종 검수 F1).
let hallLocale='';
// 직원 첫 화면의 카드 그림(img[data-staff-pic])은 다시 그릴 때 같은 주소의 옛 노드를 옮겨 쓴다 — 직원 매체는 no-store라 새 img가 원본을 다시 받을 수 있다(실시간 갱신 · 단계 탭 · 쉬기 칸). 받기에 실패한(숨은 · 너비 0) 노드는 옮기지 않아 새 img가 다시 받는다.
// 방과 영상 확인의 굴러가는 칸: 같은 차례를 다시 그릴 때만 읽던 자리를 돌려놓는다(차례가 바뀌면 맨 위에서 시작한다).
const pillarNode=()=>main.querySelector('.sx-dr-right,.sx-room-main'),pillarName=node=>node.closest('[data-state]')?.dataset.state||'review';
const shareFallbackView=()=>`<div class="sx-room sx-share" data-state="share"><div class="sx-share-page"><section class="sx-share-state"><h1 class="sx-display">${esc(t('공유 화면을 불러오지 못했어요'))}</h1><p class="sx-body">${esc(s.shareView?.error||t('인터넷 연결을 확인한 뒤 다시 불러와 주세요.'))}</p><p class="sx-share-act"><button type="button" class="sx-go is-solid" data-action="share-retry"><span>${esc(t('다시 불러오기'))}</span></button><a class="sx-quiet" href="./" data-action="share-home">${esc(t('SYNK PULSE 처음으로'))}</a></p></section></div></div>`;
function render({remote=false}={}){if((s.mode==='staff'||s.project)&&!legacyCssReady){void ensureLegacyCss().then(()=>render({remote}));return;}followLocale();loadDesk();checkMarketing();loadMarketingView();checkPeople();loadPeople();loadResults();syncJournalSeen();syncDraftNotes();s.stillMarks=countStillMarks();s.feedbackDraftVersion=drafts.get([identity(),'feedback',''].join(':'))?.versionId||'';s.feedbackDraftAction=drafts.get([identity(),'feedback',''].join(':'))?.values.action||'';if(demo){s.demoGuide=demo.guide();s.demoPersistent=demo.snapshot().demo.persistent;}const files=remote?Array.from(main.querySelectorAll('input[type=file]')).filter(node=>node.files?.length).map(node=>({node,key:draftKey(node.form),name:node.name})):[];const headBox=document.querySelector('.app-header'),briefHost=document.querySelector('#room-brief'),previousFocus=remote&&(main.contains(document.activeElement)||headBox?.contains(document.activeElement)||briefHost?.contains(document.activeElement))?document.activeElement:null,focusKey=previousFocus?{head:!!headBox?.contains(previousFocus),brief:!!briefHost?.contains(previousFocus),more:!!previousFocus.closest('#room-more'),rb:previousFocus.dataset.rbDo?[previousFocus.dataset.rbDo,previousFocus.dataset.key||'',previousFocus.dataset.month||'',previousFocus.dataset.filter||''].join('|'):'',action:previousFocus.dataset.action,value:previousFocus.dataset.value,id:previousFocus.dataset.id,tab:previousFocus.dataset.tab,addon:previousFocus.dataset.addon||'',href:previousFocus.getAttribute('href'),room:previousFocus.dataset.roomGo||previousFocus.dataset.roomDo||previousFocus.dataset.draftDo||previousFocus.dataset.journalDo||previousFocus.dataset.journalGo||previousFocus.dataset.dpFold||previousFocus.dataset.dpPick||'',say:previousFocus.dataset.sayPhotoRemove??'',look:previousFocus.dataset.roomLookPick?previousFocus.dataset.roomLookPick+':'+previousFocus.dataset.value:'',cut:previousFocus.closest('[data-cut]')?.dataset.cut||'',summary:previousFocus.matches?.('summary')?[...((briefHost?.contains(previousFocus)?briefHost:main).querySelectorAll('summary'))].indexOf(previousFocus):-1}:null;const media=remote||main.querySelector('#review-video')?Array.from(main.querySelectorAll('video,audio')).map(node=>({node,playing:!node.paused,time:node.currentTime})):[],pillarWas=pillarNode(),pillarTop=pillarWas?.scrollTop||0,pillarKey=pillarWas?pillarName(pillarWas):'',journalTop=main.querySelector('[data-journal]')?.scrollTop||0,briefTop=briefHost?.querySelector('[data-brief]')?.scrollTop||0,halls=new Map(Array.from(main.querySelectorAll('[data-hall-key]')).map(node=>[node.dataset.hallKey,node])),details=remote?Array.from(main.querySelectorAll('details:not([data-mk-key])')).map((node,index)=>node.open?index:-1):[],briefDetails=remote&&briefHost?Array.from(briefHost.querySelectorAll('details')).map((node,index)=>node.open?index:-1):[],scroll=remote?{x:scrollX,y:scrollY}:null,staffPics=s.mode==='staff'&&!s.project?new Map(Array.from(main.querySelectorAll('img[data-staff-pic]')).filter(node=>!node.hidden&&(!node.complete||node.naturalWidth>0)).map(node=>[node.getAttribute('src'),node])):null;const sayPick=main.querySelector('[data-journal] [data-say-photos]'),sayNote=main.querySelector('[data-journal] [data-say-note]'),keepPics=new Map(Array.from(main.querySelectorAll('img[data-keep-pic]')).filter(node=>!node.hidden&&(!node.complete||node.naturalWidth>0)).map(node=>[node.getAttribute('src'),node]));document.querySelector('#header-actions').innerHTML=header(s);document.documentElement.classList.toggle('has-room-head',roomCustomer());document.documentElement.classList.toggle('view-share',!!s.shareView);bootTone(booting||demoWait||s.shareView?.status==='loading'&&!s.shareModule);paintTitle();const crumb=document.querySelector('#header-crumb');if(crumb)crumb.innerHTML=headerCrumb(s);if(briefHost)briefHost.innerHTML=s.project&&roomCustomer()?roomBriefView(s):'';if(s.shareView&&entryHandle){entryHandle.unmount();entryHandle=null;}const keepEntry=!!entryHandle&&!s.project&&s.mode!=='staff';if(keepEntry)entryHandle.update({resume:!!s.requestResume,paused:intakeBlocked(s.intake),entryError:s.entryError||null,busy:booting});else{entryHandle?.unmount();entryHandle=null;main.innerHTML=s.shareView?(s.shareModule?s.shareModule({...s.shareView,embedded:s.embedded}):s.shareView.status==='error'?shareFallbackView():loadingView()):s.project?projectView(s):booting||demoWait?loadingView():s.mode==='staff'?(s.user?(s.admin?adminView():s.board?boardView():(s.brands?brandsView():s.ledger?ledgerView():s.roster?rosterView():picker(s))):login()):welcome(s);}if(s.project||!s.entryError)shownEntryError=null;else if(s.entryError!==shownEntryError){shownEntryError=s.entryError;main.querySelector('.sx-invite-alert')?.scrollIntoView?.({block:'nearest'});}for(const fresh of media.length?main.querySelectorAll('video,audio'):[]){const index=media.findIndex(old=>old.node.dataset.version===fresh.dataset.version&&old.node.getAttribute('src')===fresh.getAttribute('src')&&old.node.id===fresh.id&&old.node.hasAttribute('data-make-clip')===fresh.hasAttribute('data-make-clip')&&old.node.hasAttribute('data-room-film')===fresh.hasAttribute('data-room-film'));if(index!==-1){const old=media.splice(index,1)[0];fresh.replaceWith(old.node);if(old.playing&&old.node.paused)old.node.play().catch(()=>{});}}if(staffPics?.size)for(const fresh of main.querySelectorAll('img[data-staff-pic]')){const old=staffPics.get(fresh.getAttribute('src'));if(old){staffPics.delete(fresh.getAttribute('src'));fresh.replaceWith(old);}}if(keepPics.size)for(const fresh of main.querySelectorAll('img[data-keep-pic]')){const old=keepPics.get(fresh.getAttribute('src'));if(old){keepPics.delete(fresh.getAttribute('src'));fresh.replaceWith(old);}}const pillar=pillarNode();if(pillar&&pillarTop&&pillarName(pillar)===pillarKey)pillar.scrollTop=pillarTop;const journalNode=main.querySelector('[data-journal]');if(journalNode&&journalTop)journalNode.scrollTop=journalTop;if(halls.size&&hallLocale===locale())for(const fresh of main.querySelectorAll('[data-hall-key]')){const old=halls.get(fresh.dataset.hallKey);if(old&&old!==fresh){halls.delete(fresh.dataset.hallKey);fresh.replaceWith(old);}}hallLocale=locale();const briefNode=briefHost?.querySelector('[data-brief]');if(briefNode&&briefTop)briefNode.scrollTop=briefTop;restore(main);if(briefHost)restore(briefHost);drawSay(sayPick,sayNote);mountScreens();syncRosterShots(main);placeTimeline();if(s.ledger)s.ledgerPlace?.(main);wireCompare();const strategyForm=main.querySelector('[data-form=strategy]');if(strategyForm)syncCastingChoices(strategyForm,drafts.get(draftKey(strategyForm))?.values);refreshCasting(strategyForm);if(remote){for(const old of files){const form=Array.from(main.querySelectorAll('form[data-form]')).find(node=>draftKey(node)===old.key);const input=form&&Array.from(form.elements).find(node=>node.type==='file'&&node.name===old.name);if(input)input.replaceWith(old.node);}for(const [index,node] of Array.from(main.querySelectorAll('details:not([data-mk-key])')).entries())if(details.includes(index))node.open=true;if(briefHost)for(const [index,node] of Array.from(briefHost.querySelectorAll('details')).entries())if(briefDetails.includes(index))node.open=true;const briefBox=briefHost?.querySelector('[data-brief]');if(briefBox&&briefTop)briefBox.scrollTop=briefTop;if(previousFocus?.isConnected)previousFocus.focus({preventScroll:true});else if(focusKey){const inMain=[...main.querySelectorAll('button,a')],inHead=[...(headBox?.querySelectorAll('button,a')||[])],inBrief=[...(briefHost?.querySelectorAll('button,a')||[])],replacement=(focusKey.brief?[...inBrief,...inMain,...inHead]:focusKey.head?[...inHead,...inMain]:[...inMain,...inHead]).find(node=>node.offsetParent!==null&&(focusKey.rb?!!node.dataset.rbDo&&[node.dataset.rbDo,node.dataset.key||'',node.dataset.month||'',node.dataset.filter||''].join('|')===focusKey.rb:focusKey.look?node.dataset.roomLookPick+':'+node.dataset.value===focusKey.look:focusKey.room?[node.dataset.roomGo,node.dataset.roomDo,node.dataset.draftDo,node.dataset.journalDo,node.dataset.journalGo,node.dataset.dpFold,node.dataset.dpPick].includes(focusKey.room)&&(node.closest('[data-cut]')?.dataset.cut||'')===focusKey.cut&&(node.dataset.addon||'')===focusKey.addon&&(node.dataset.id||'')===(focusKey.id||''):focusKey.action?node.dataset.action===focusKey.action&&node.dataset.value===focusKey.value&&node.dataset.id===focusKey.id&&node.dataset.tab===focusKey.tab:focusKey.href&&node.getAttribute('href')===focusKey.href));const summaryNode=focusKey.summary>=0?(focusKey.brief?briefHost:main)?.querySelectorAll('summary')[focusKey.summary]:null;if(replacement)replacement.focus({preventScroll:true});else if(summaryNode)summaryNode.focus({preventScroll:true});else if(focusKey.brief&&briefHost?.querySelector('[data-brief].is-open'))briefHost.querySelector('#room-brief-title')?.focus({preventScroll:true});else if(focusKey.more)headBox?.querySelector('[data-room-do="more"]')?.focus({preventScroll:true});if(focusKey.say!==''){const chips=main.querySelectorAll('[data-say-photo-remove]');(chips[Math.min(Number(focusKey.say),chips.length-1)]||main.querySelector('[data-say-photos]'))?.focus({preventScroll:true});}}if(scroll)window.scrollTo(scroll.x,scroll.y);}const inviteField=document.querySelector('[name="invite-url"]');if(inviteField)inviteField.readOnly=true;wireMedia();production.render();if(busy)setBusy(true);syncLive();renderLive();focusInitialStaffScene();focusInitialStaffHistory();}
// 슬레이트 판 화면(첫 화면 · 고객 방 · 1차안): 움직임과 듣개는 새로 그린 칸에 붙인다. 같은 화면을 다시 그릴 때는 다시 움직이지 않는다.
// 휴대폰의 시계 줄과 주소 줄은 지금 맨 위에 선 화면의 색을 따른다: 직원 화면과 상영, 첫 화면에서 튼 작품은 검정, 흰 첫 화면과 흰 의뢰서는 흰색(작품처럼 검은 쪽에서는 먹색), 예시 방은 위 장면 줄의 남색, 나머지 손님 화면은 하늘 맨 위의 색.
// 아이폰은 사파리 26부터 이 값 대신 화면 끝에 붙은 것의 바탕색을 쓴다: 짝이 되는 색은 film.css의 html.sx.has-room-head와 #request-root에 있다.
function barTone(){
  const over=document.querySelector('#request-root'),book=(over&&!over.hidden?over:main).querySelector('.pq,.sx-home.is-book');
  const tone=s.mode==='staff'||premiereOpen()||document.querySelector('.sx-screening')?'#000000':document.querySelector('.sx-demo-nav')?'#0A2040':!book?(document.documentElement.classList.contains?.('boot-paper')?'#FFFFFF':'#3E6287'):book.dataset.tone==='ink'?'#0A0A0A':'#FFFFFF';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content',tone);
  // 안드로이드의 맨 아래 손잡이 자리는 theme-color가 아니라 쪽의 바탕색을 따른다: 흰 화면에서는 바탕도 희게 둔다(film.css html.bar-paper).
  document.documentElement.classList.toggle('bar-paper',tone==='#FFFFFF');
}
let screenKey='',draftHandle=null,entryHandle=null,reviewHandle=null,finalHandle=null,directionHandle=null,resumeChecked=false,entryLocale='';
function mountScreens(){
  draftHandle?.unmount();draftHandle=null;reviewHandle?.unmount();reviewHandle=null;finalHandle?.unmount();finalHandle=null;directionHandle?.unmount();directionHandle=null;
  const entry=main.querySelector('.sx-home'),draft=main.querySelector('.sx-draft'),review=main.querySelector('.sx-review,.sx-watch'),room=main.querySelector('.sx-room,.sx-shell');
  const classes=document.documentElement.classList;classes.toggle('view-dr',!!review&&!review.matches('[data-room-a]'));
  // 휴대폰 주소창 색은 그릴 때마다 다시 정한다(barTone).
  // 다시 그려 떨어진 무대 띠(복도 · 한 명 띠)는 여기서 멈춘다 — 옮겨 낀 띠는 문서에 붙어 있어 그대로 걷는다.
  barTone();sweepHalls();
  const model=draft?draftModel(s.project):null,key=entry?'entry':model?`draft:${model.round}`:room?`room:${s.tab}:${roomState(s.project)}`:'',animate=key!==screenKey;screenKey=key;
  if(animate&&s.journalOpen){s.journalOpen=false;journalOpener=null;}
  // PC 앱 창은 예시 주소로 옮겨 가지 못한다(desktop/src/pulse-app.cjs 허용 목록) — 그 창에서는 제자리에서 연다.
  // 예시 · 의뢰서가 곧바로 위에 열리는 주소(?demo=film · ?start=request)에서는 쇼릴을 받지 않고 기다린다(덮개를 닫으면 그때 붙는다).
  if(entry){if(!entryHandle){entryHandle=mountEntry(main,{animate,onStart:openPublicRequest,onStartCustom:()=>openPublicRequest({customExclusive:true}),onDemo:s.desktopApp?openFilmDemo:null,onModels:()=>openMyModels(),onTrustOpen:()=>trustEntry(true),held:!!(filmDemo||startRequest)});const remount=!!entryLocale;entryLocale=locale();const lastCustom=publicFeaturesLast?.personaRequest===true,lastReal=publicFeaturesLast?.personaRequest===true&&publicFeaturesLast?.personaReal===true;if(publicFeaturesLast?.personaRequest===true&&publicFeaturesLast?.personaReal===true)entryHandle.setTrustReal(true);entryHandle.setCustomFeatures?.({request:lastCustom,real:lastReal});void trustEntry(remount);resumeMail();mailOpenCheck();modelsEntry();void recheckIntake();}checkResume();watchIntake();}
  if(model)mountDraftScreen(model,animate);
  if(review){const previews=(s.project.versions||[]).filter(v=>v.kind==='preview'),at=previews.findIndex(v=>v.id===(s.versionId||previews.at(-1)?.id)),prior=at>0?previews[at-1]:null;reviewHandle=mountReview(main,{previous:prior?.media?.url?{id:prior.id,src:prior.media.url}:null,onGot:how=>keptHere(s.project,how),onError:()=>{const box=document.querySelector('#video-error');if(box)box.hidden=false;}});}
  if(main.querySelector('[data-final]'))finalHandle=mountFinal(main);
  mountFilmList(main);
  // 방향 제안: 비교 중인 안 · 모델 · 펼친 칸은 s.directionUi에 두어 실시간 다시 그리기에도 남긴다(제안이 바뀌면 새로).
  // 2판 ②: 판(방향 · 옷 · 머리 · 한마디 · 자세히)이 휴대폰에서 넣은 뒤로 가기 기록은, 방향 화면을 떠나면(보내기 · 다른 화면) 여기서 뺀다.
  if(main.querySelector('[data-dp]')){const info=directionModel(s.project);if(info){const key=info.options.map(o=>o.id).join(',');if(s.directionUi?.key!==key)s.directionUi={key};directionHandle=mountDirection(main,info,{ui:s.directionUi,animate});}}else if(history.state?.sxDpSheet){try{history.back();}catch{}}
  const headRun=document.querySelector('.app-header .sx-steps-run'),headNow=headRun?.querySelector('.is-now');if(headNow&&headRun.scrollWidth>headRun.clientWidth)headRun.scrollLeft=headNow.offsetLeft-headRun.offsetLeft-(headRun.clientWidth-headNow.offsetWidth)/2;
  // 모델 제안 카드의 옷 · 머리(사진 상품): 고르던 값 · 펼침은 s.proposeUi에 두어 실시간 다시 그리기에도 남긴다(제안이 바뀌면 새로).
  // 2판 ①: 옷 · 머리가 없는 모델 제안도 열쇠가 있다(방 뿌리 data-propose-key) — 무대 복도에서 가운데로 데려온 모델 · 「말로 알려 주기」 펼침이 그 제안에 남는다.
  const proposeKey=room?main.querySelector('[data-room-look]')?.dataset.key||main.querySelector('[data-propose-key]')?.dataset.proposeKey||'':'';if(proposeKey&&s.proposeUi?.key!==proposeKey)s.proposeUi={key:proposeKey};
  if(room)mountRoom(main,{animate,ui:proposeKey?s.proposeUi:{},onGo:goRoom,onEdit:()=>openProjectRequest('review'),onContact:()=>openJournal(),onModel:answerModel,onFiles:sendMoreFiles,onPaper:showRoomPaper,onBrief:opener=>openBrief({opener}),onPersona:({decision})=>personaDecide({decision}),onPersonaFiles:sendPersonaFiles,onKeep:()=>keepProject(),onMyModels:()=>openMyModels(),onDoor:doorSays});
  // 판 4: 이 방의 「내 모델로 모아 두기」 회원 상태는 프로젝트마다 한 번 읽는다(스위치 · 인물이 없으면 읽지 않는다).
  if(room&&s.keep?.projectId!==s.project?.id&&keepWanted())void loadKeep();
  shareDrawn=shareFace();if(roomCustomer()&&['review','deliver','done'].includes(roomState(s.project))&&s.customerShare?.projectId!==s.project?.id)void loadCustomerShare(s.project.id);
  mountMarketing();backSoon();
  mountBrief(briefRoot());watchJournal();setJournalOpen(!!s.journalOpen);setBriefOpen(!!s.briefOpen&&roomCustomer());
  if(s.journalLeft){s.journalLeft=false;openJournal();} // 보낼 곳이 사라진 글을 옮겨 둔 때(leftOver)
  // 저장하지 못한 채 닫으신 고칠 곳은 그 시안에 더 남길 수 없게 되면(새 시안, 확정) 「나눈 말」로 옮긴다. 지금은 그리는 중이라 다 그린 뒤에 한다.
  const stray=roomCustomer()&&!premiereOpen()?strayNotes(s.project):null;if(stray)setTimeout(()=>leftOver(stray.text,'',{late:stray.late,plain:true}),0);
  // 크게 보던 묶음이 다시 그린 화면에서 바뀌었으면 닫는다 — 방(mountRoom)이 아닌 1차안 · 영상 화면의 일지도 같은 규칙(12-18 설계 검토).
  syncLightbox(document);
}
// 첫 화면의 「내 모델」 입구(판 4): 공개 스위치(myModels)가 켜져 있을 때만 붙인다. 못 읽으면 붙이지 않는다.
function modelsEntry(){if(s.mode!=='customer'||demo||filmDemo)return;const handle=entryHandle;void publicFeatures().then(features=>{if(features?.myModels===true&&handle===entryHandle)handle?.showModels?.();});}
// 첫 화면 권리 안내의 실제 인물 기준 동기화: 순번(trustSeq)으로 늦게 온 옛 응답을 버리고, publicFeatures({fresh}) 단일 캐시 소유자로 읽는다. 실패 시 안전 기본값(false)으로 내리고, myModels 입구도 켜짐·꺼짐 대칭으로 맞춘다.
let trustSeq=0;
function trustEntry(fresh=false){if(s.mode!=='customer'||demo||filmDemo)return Promise.resolve();const handle=entryHandle,seq=++trustSeq;return publicFeatures({fresh}).then(features=>{if(seq!==trustSeq||handle!==entryHandle)return;const real=features?.personaRequest===true&&features?.personaReal===true,custom=features?.personaRequest===true;s.publicCustom=custom;s.publicReal=real;handle?.setTrustReal?.(real);handle?.setCustomFeatures?.({request:custom,real});if(features?.myModels===true)handle?.showModels?.();else handle?.hideModels?.();});}
// 쓰던 의뢰서가 있으면 첫 화면 단추가 「이어 쓰기」로 바뀐다. 한 번만 물어본다.
// 접수 상태(운영 조각 3)도 같이 읽는다 — 쉬는 중이고 쓰던 의뢰서가 없으면 단추 자리에 안내가 선다. 둘을 함께 받아 한 번에 그린다(안내가 떴다가 이어 쓰기로 바뀌지 않게).
async function checkResume(){if(resumeChecked||s.mode!=='customer'||demo||filmDemo)return;resumeChecked=true;try{const [{draft},intake]=await Promise.all([networkRequest('/pulse/api/request'),readIntake()]),resume=resumableDraft(draft);if(resume!==!!s.requestResume||intakeKey(intake)!==intakeKey(s.intake)){s.requestResume=resume;s.intake=intake;if(!s.project&&canApplyRemote())render();}}catch{}}
// 공개 접수 상태 {state:'open'} | {state:'paused',until,note,noteEn}. 30초 안에는 다시 묻지 않고, 못 읽으면 열린 것으로 둔다 — 막는 것은 서버다(새 초안 시작 409).
// 운영 조각 6-B: 제작 자리가 찼으면 {state:'queue',kinds,noticeDate}(의뢰서는 받고 결제 안내가 미뤄진다), 대기까지 찼으면 {state:'full',…}(새 의뢰서 시작이 막힌다).
// kinds는 찬 종류(video · photo), noticeDate는 결제 안내 예정일(모르면 빈 글자).
function intakeOf(result){
  if(result?.state==='paused')return {state:'paused',until:typeof result.until==='string'?result.until:'',note:typeof result.note==='string'?result.note:'',noteEn:typeof result.noteEn==='string'?result.noteEn:''};
  if(result?.state==='queue'||result?.state==='full')return {state:result.state,kinds:(Array.isArray(result.kinds)?result.kinds:[]).filter(kind=>kind==='video'||kind==='photo'),noticeDate:typeof result.noticeDate==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(result.noticeDate)?result.noticeDate:'',...(result.state==='full'&&result.notify===true?{notify:true}:{})};
  return {state:'open'};
}
// 첫 화면의 「광고 의뢰하기」 자리에 안내가 서는 상태: 쉬는 중 · 대기까지 참(film-home.mjs가 둘을 나눠 그린다).
// 알림 명단(운영 조각 6-C): 이번에 남긴 주소(waitlistDone)는 대기까지 찬 안내에 「알림을 걸어 두었어요」로 싣는다 — 다시 읽어 상태가 그대로면 칸이 다시 서지 않게.
// 대기까지 찬 상태가 풀린 것을 한 번이라도 읽으면 지운다 — 그 사이 서버가 알리고 명단에서 지웠을 수 있어, 다시 찼을 때 지난 줄이 남지 않고 칸이 다시 선다(화면 검수 카본 A1).
// 화면이 가려진 동안에는 묻지 않으니, 남긴 뒤 접수 상태를 15분 넘게 못 읽었으면(그 사이 열림 · 알림 · 다시 참이 지나갔을 수 있다) 화면으로 돌아올 때 줄 대신 칸을 다시 세운다.
// 보이는 동안은 1분마다 읽으니 줄이 그대로 남는다(남긴 시각이 아니라 못 읽은 틈으로 잰다 — 다시 남겨도 같은 답, 최종 검수).
// 알림 칸은 「보내지 않은 글」로 남기지 않는다(remember — 남긴 뒤 탭을 닫을 때 저장 안 됨 창이 뜨지 않게, 최종 검수).
let waitlistDone='',waitlistDoneAt=0,waitlistRedraw=false,intakeSeenAt=0;
const WAITLIST_DONE_MS=15*60000;
const intakeBlocked=intake=>intake?.state==='paused'||intake?.state==='full'?(intake.state==='full'&&intake.notify&&waitlistDone?{...intake,notified:waitlistDone}:intake):null;
let intakeRead=null,intakeReadAt=0;
const intakeSeen=result=>{const intake=intakeOf(result);intakeSeenAt=Date.now();if(intake.state!=='full')waitlistDone='';return intake;};
function readIntake({fresh=false}={}){if(!intakeRead||fresh||Date.now()-intakeReadAt>30000){intakeReadAt=Date.now();const read=networkRequest('/pulse/api/availability').then(intakeSeen,()=>{if(intakeRead===read)intakeRead=null;return null;});intakeRead=read;}return intakeRead;}
const intakeKey=intake=>intake?.state==='paused'?JSON.stringify([intake.until,intake.note,intake.noteEn]):intake?.state==='queue'||intake?.state==='full'?JSON.stringify([intake.state,intake.kinds,intake.noticeDate,!!intake.notify]):'';
// 쉬는 안내가 선 첫 화면은 다시 열렸는지 스스로 다시 묻는다 — 안내가 선 화면에는 시작 단추가 없어 새로 물을 계기가 없다(열어 둔 탭 · 다시 띄운 설치 앱이
// 담당자가 다시 받거나 다시 여는 날이 지나도 「쉬어요」에 머물지 않게). 화면으로 돌아올 때 · 첫 화면을 다시 붙일 때 · 보이는 동안 1분마다 묻고, readIntake가 30초 안에는 다시 묻지 않는다.
// 타이머는 안내가 서 있는 동안에만 돈다(열려 있는 화면은 아무것도 묻지 않는다).
let intakeTimer=0;
function watchIntake(){clearTimeout(intakeTimer);intakeTimer=0;if(s.mode==='customer'&&!demo&&!filmDemo&&!s.project&&intakeBlocked(s.intake))intakeTimer=setTimeout(()=>{intakeTimer=0;void recheckIntake();},60000);}
async function recheckIntake(){
  if(s.mode!=='customer'||demo||filmDemo||s.project||!entryHandle||!intakeBlocked(s.intake))return;
  if(document.hidden||flow||flowOpening){watchIntake();return;}
  const since=Math.max(intakeSeenAt,waitlistDoneAt);
  const intake=await readIntake();
  // 읽는 사이에 새로 남긴 주소(waitlistDoneAt이 since보다 뒤)는 낡음 판정에서 뺀다 — 느린 망에서 방금 남긴 줄이 지워지지 않게(최종 검수 P3).
  if(waitlistDone&&waitlistDoneAt<=since&&intakeSeenAt-since>WAITLIST_DONE_MS){waitlistDone='';waitlistRedraw=true;}
  // 그릴 수 있을 때만 상태를 바꾼다 — 못 그리는 순간(글 칸에 초점 · 탭 숨김 · 대화상자)에 바꾸면 안내는 남은 채 다시 묻기(쉬는 상태일 때만 돈다)가 멈춘다. 그때는 다음 물음(1분 뒤 · 화면 복귀)에 맡긴다.
  if(intake&&(waitlistRedraw||intakeKey(intake)!==intakeKey(s.intake))&&!s.project&&canApplyRemote()){waitlistRedraw=false;s.intake=intake;render();}
  watchIntake();
}
// 의뢰 흐름 손님(고객 방). 머리 하나 · 묻기 하나 · 영상과 납품 한 화면은 이 손님에게만 — 옛 프로젝트 · 체험 · 직원은 옛 길 그대로.
const roomCustomer=()=>!s.shareView&&s.mode==='customer'&&!demo&&!!s.project&&usesRoom(s.project);
function goRoom(stage,{versionId=''}={}){
  closeMore();
  if(stage==='write'){openProjectRequest();return;}
  // 2판 ①: 단계 막대의 첫 칸(의뢰서)은 화면을 옮기지 않고 의뢰서 서랍을 연다. 의뢰서가 아직 없는 쓰기 차례는 의뢰서 쓰기를 연다.
  if(stage==='request'){if(roomState(s.project)==='write')openProjectRequest();else openBrief();return;}
  if(stage==='journal'||stage==='contact'){openJournal();return;}
  // 단계 id · 옛 탭 이름은 roomTab이 방 화면 하나로 옮긴다. 다른 화면에서 「영상과 납품」으로 오면 최종본이 있을 때 최종본부터 보인다.
  const view=roomTab(stage);
  if(view==='review'&&!['review','history'].includes(s.tab)&&s.project?.versions?.some(v=>v.kind==='final'))s.versionId='';
  // 누른 파일이 영상 화면이 원래 여는 판(지금 납품의 본편, 없으면 최신 시안)이면 적어 두지 않는다: 적어 두면 그 뒤에 올라온 새 시안 대신 지난 판이 열린다.
  if(versionId)s.versionId=versionId===(mainFinal(s.project)||latestPreview())?.id?'':versionId;
  s.tab=view;s.error='';s.journalOpen=false;journalOpener=null;s.briefOpen=false;s.briefAt='';briefOpener=null;render();
  if(typeof window.scrollTo==='function')window.scrollTo(0,0);
}
// 영상 화면에서 파일을 받거나 밖의 주소로 드린 자료를 여셔도 완성본을 받은 것이다: 방으로 돌아가면 선물 문이 서 있다(room-door.mjs giftState).
// 이미 저장하신 뒤에 자료를 열어 본 것(opened)은 저장했다는 기억을 덮지 않는다.
function keptHere(p,how='sent'){const got=p?.id?arrival(p):null;if(got&&!(how==='opened'&&doorSeen(p.id).kept===got.key))markSeen(p.id,{kept:got.key,how});}
// 상영(premiere.mjs)이 끝난 자리의 답. 고칠 곳은 영상 화면의 의견 칸으로, 「이대로 좋아요」는 그 자리에서 밀어서 정한다.
// 승인할 수 있는지는 영상 화면의 승인과 똑같이 다시 보고, 보내는 길도 같은 단추(approve-confirm) 하나다.
// 선물 문과 납품 화면의 「답변 모두 보기」. 확인해서 바꿀 답이 섞여 있을 때만 그 안내를 함께 보인다.
function openReplies(){const rows=replyRows(s.project?.studio?.bonus);if(rows.length)openDialog('replies',{rows,ask:rows.some(row=>/확인하고 바로 알려 드릴게요|check and get right back to you/.test(row.answer))});}
// 카카오톡 같은 앱 안 화면에서 지금 보던 방을 그대로 들고 기기의 브라우저로 나간다. 앱 안의 세션은 밖으로 따라가지 않으니, 서버가 30분짜리 열쇠를 만들어 초대 링크 자리에 싣는다(client-projects.mjs pass).
// 막아 둔 앱에서는 눌러도 아무 일이 없다. 조금 뒤에도 이 화면이 그대로 보이면 링크를 복사하는 창을 띄우고, 브라우저가 떴으면(이 화면이 가려졌으면) 띄우지 않는다.
let outsideTimer=0;document.addEventListener('visibilitychange',()=>{if(document.hidden)clearTimeout(outsideTimer);});
async function goOutside(button){
  if(button.disabled||!s.project)return;button.disabled=true;clearTimeout(outsideTimer);
  try{
    const {pass}=await deviceRequest('/pulse/api/pass',{csrf:s.csrf,body:{}}),url=`${location.origin}${location.pathname}#invite=${encodeURIComponent(pass)}`;
    location.href=outside(url);outsideTimer=setTimeout(()=>{if(!document.hidden&&!dialog.open&&!premiereOpen())openDialog('outside',{url});},2000);
  }catch(error){if(error?.status===401||error?.status===403)connectionExpired();else notice(error?.message||t('요청을 저장하지 못했어요. 다시 시도해 주세요.'));}
  finally{button.disabled=false;}
}
// 상영 안의 방들(짚기, 고친 곳, 올라간 모습)이 쓰는 길. touched: 상영 중에 담은 것이 있으면 닫을 때 방을 새 자료로 다시 그린다.
let doorStale=false;
// 상영 중에 막히면 방을 바로 다시 그리지 않는다: 보던 영상이 새 시안의 닫힌 문으로 바뀐다. 까닭을 그 자리에 세우고, 닫을 때 새로 그린다.
// fresh: 새 내용은 벌써 받아 두었다. 「최신 내용 불러오기」를 누르시라고 하지 않고, 무엇이 새로 왔는지 볼 곳을 준다.
function stuckAbove({fresh=false,stuck=null}={}){
  doorStale=true;if(!fresh){if(stuck?.())s.error='';else if(!showMutationError(s.error))notice(s.error);return;}
  s.error='';s.conflict=false;if(!stuck?.())tellPremiere(t('방에 새 소식이 왔어요. 먼저 보고 다시 해 주세요.'),{id:'room',label:t('방에서 보기')});
}
// 답이 늦어 창을 닫은 뒤에 담겼으면 그때 방을 다시 그린다.
function doorTouched(){doorStale=true;if(!premiereOpen())doorSays('closed');}
const showing=()=>({s,studioAction,accept,mutate,current,projectStamp,say:text=>notice(text),tell:tellPremiere,sure:(run,landed)=>sure(run,landed).catch(error=>{doorTouched();throw error;}),touched:doorTouched,left:(text,how)=>leftOver(text,'',how)});
// 지금은 확정할 수 없으면 까닭과, 막은 것이 보이는 곳으로 가는 단추를 세운다(세웠으면 참): 그사이 온 새 시안, 모아 둔 고칠 곳의 목록, 의견 칸에 쓰다 만 글이 있는 영상 화면.
function approveWall(show,versionId=''){
  const latest=latestPreview(),approval=previewApprovalState(s.project,{demo:!!demo}),late=!!versionId&&!!latest&&versionId!==latest.id,gathered=(s.project?.studio?.feedbackRounds?.drafts||[]).some(d=>d.current&&d.items?.length);
  const why=late?t('새 시안이 왔어요. 최신 시안을 보고 확정해 주세요.'):!approval.canApprove?approval.reason:gathered||hasDraft('round-draft')?t('모은 수정 의견을 보내거나 초안을 비운 뒤 확정해 주세요.'):'';if(!why)return false;
  const [id,label]=late?['room',t('최신 시안 보기')]:gathered?['send',t('모아 둔 고칠 곳 보기')]:['screen',t('영상 화면으로 가기')];
  show.panel(`<h2>${esc(t('아직 확정할 수 없어요'))}</h2><p>${esc(why)}</p><div class="sx-show-answers"><button type="button" class="sx-go is-solid" data-show-answer="${id}"><span>${esc(label)}</span></button></div>${late?'':`<button type="button" class="sx-show-again" data-show-again>${esc(t('다시 보기'))}</button>`}`);return true;
}
function doorSays(what,{versionId='',show=null,first=false,at=null,unseen=0,above=false}={}){
  if(what==='closed'){if(first||doorStale){doorStale=false;render();}scheduleApply();return;} // 보는 동안 미뤄 둔 새 소식을 이제 싣는다
  if(what==='list'){show?.close({quiet:true});openReplies();return;}
  // 완성본을 담았거나 선물 문을 열었다: 기기에 적어 둔 것(room-door.mjs)만 바뀌었으니 방을 새 글로 다시 그린다.
  // 자판이나 화면 읽기로 누르신 단추는 새 방에 없다: 초점이 쪽 맨 앞으로 돌아가지 않게 다음 할 일로 이어 준다.
  // 저장이 끝나는 동안 완성본을 크게 보고 계시면 보던 영상을 건드리지 않는다. 닫으실 때 새 글로 바뀐다.
  if(above){doorStale=true;screenKey='';return;}
  // 저장은 누르신 지 한참 뒤에 끝나기도 한다. 그사이 「나눈 말」을 읽거나 쓰고, 다른 화면으로 가셨으면 하던 일을 끊지 않는다: 새 소식과 같은 길(redraw)로 조용히 그린다. 화면을 넘기던 손가락만 닿아 있었으면 뗀 뒤에 선물 문이 선다.
  if(what==='kept'){const away=s.journalOpen||s.briefOpen||s.moreOpen||!main.querySelector('[data-gate]')||!canApplyRemote();if(away||fingerDown){if(!away)screenKey='';archiveRedraw=true;scheduleApply();return;}}
  if(what==='kept'||what==='gift'){const held=main.contains(document.activeElement);screenKey='';render();if(held&&!main.contains(document.activeElement))['[data-gate-open]','[data-gate-keep]','[data-action="confirm-delivery"]','[data-gate-hand]'].map(name=>main.querySelector(name)).find(Boolean)?.focus({preventScroll:true});return;}
  if(what==='make'){const model=draftModel(s.project);if(model&&!model.approved&&!model.feedbackAt){const road=draftRoad(model),{state=[],parts={}}=road.kept()||{},fixes=[...state,...Object.values(parts)].filter(item=>item?.react==='fix');
    // 확인 화면에서 「고칠 곳」을 눌러 둔 채 돌아오셨으면 만들기로 넘기지 않는다. 그 컷을 열고 무엇이 남았는지 말한다.
    if(fixes.length){
      const blank=fixes.filter(item=>!item.note.trim()).length,at=state.findIndex(item=>item?.react==='fix'&&(!blank||!item.note.trim()));if(at>=0)road.keep(state,at,parts);goRoom('draft');
      notice(blank?t('고칠 곳 {total}개 중 {count}개가 비어 있어요. 무엇을 바꾸면 좋을지 적어 주세요.',{total:fixes.length,count:blank}):t('고칠 곳 {count}개를 모았어요. 보내 주시면 반영한 판을 다시 보여 드려요.',{count:fixes.length}));return;
    }
    road.approve(state,parts,{unseen});}return;}
  // 고칠 곳 짚기와 모은 것 보내기: 영상은 이 시안의 초안에, 장면 이미지는 확인 화면의 쓰던 글에 담는다. 그 자리에서 할 수 없으면 있던 화면으로 간다.
  if(what==='notes'||what==='send'){
    const to=what==='send'?'send':'';
    if(show?.isFilm){if(pointFilm(show,showing(),{at:at??(show.state==='pause'?show.film?.currentTime:null),to}))return true;goRoom('review',{versionId});}
    else{
      const model=draftModel(s.project),road=model&&draftRoad(model);
      if(show&&road&&pointStills(show,{model,state:()=>road.kept()?.state,keep:state=>{road.keep(state,road.kept()?.at||0,road.kept()?.parts||{});doorTouched();},send:()=>road.send(road.kept()?.state||[],road.kept()?.parts||{}),rest:model.board||model.sound?()=>{goRoom('draft');show.close({quiet:true});}:null},{to}))return true;
      goRoom('draft');
    }
    show?.close({quiet:true});return true;
  }
  if(what==='screen'){goRoom(show&&!show.isFilm?'draft':'review',{versionId});show?.close({quiet:true});return true;}
  if(what==='room'){show?.close();return true;} // 막힌 까닭이 방에 있다(새 시안의 문, 새 소식): 닫으면 새로 그린 방이 선다
  if(what==='newest'){goRoom('review');show?.close({quiet:true});return true;}
  if(what==='fixed')return !!show&&fixedLook(show,{fixed:fixedOf(s.project),cells:show.spec.cells||[],onMore:seconds=>doorSays('notes',{versionId,show,at:seconds}),onWhole:()=>show.replay()});
  if(what!=='approve'||!show)return;
  if(approveWall(show,versionId))return;const latest=latestPreview();
  const attrs=`data-action="approve-confirm" data-id="${esc(latest.id)}" data-revision="${esc(String(s.project.revision))}" data-mutate`,answers=s.project.studio?.request?.answers||{};
  // 세로 영상을 릴스, 쇼츠, 틱톡에 올리는 의뢰는 올라간 모습을 보면서 확정한다.
  if(show.isFilm&&postable({channels:answers.channels,film:show.film})&&postLook(show,{name:answers.company||answers.name||'',caption:draftModel(s.project)?.oneLine||'',confirm:decideSlide({label:t('밀어서 확정하기'),tap:t('눌러서 확정할게요'),note:t('확정하면 이 영상 그대로 완성본을 만들어 보내 드려요.'),attrs}),mount:mountDecide,onBack:()=>doorSays('notes',{versionId,show})}))return;
  show.panel(approveAsk(attrs),box=>mountDecide(box));
}
// 방 아래 준비 칸(바뀐 내용 · 준비 자료 · 납품 규격)으로. 영상 화면의 「납품 규격 보기」도 여기로 온다.
// ── 일지(판 3b) ── 한 화면에 하나. 자리(data-place)는 CSS가 정하고, 여기서는 열고 닫기 · 「봤다」 · 알림 이동만 한다.
// 방향 · 완성 광고는 늘 서랍(휴대폰은 시트), 1차안 · 영상은 휴대폰에서만 시트, 방은 늘 흐름 안.
let journalObserver=null,journalOpener=null,journalSeenLater=false,journalSaid='';
// 읽음을 보낸 알림 id(응답 전에 「봤다」가 또 불려도 같은 id를 다시 보내지 않게 — FA1 다시 검수 F4). 더는 안 읽음이 아니거나 보내기가 실패하면 지운다
// 실시간 연결을 새로 열 때(syncLive — 알림 목록을 비우는 자리) 함께 비운다: 같은 프로젝트라도 새 초대 판으로 다시 들어오면 같은 알림 id가 다시 안 읽음이 된다(FA1 -b 지적 1).
const journalReadSent=new Set();
const journalBox=()=>main.querySelector('[data-journal]');
const seenKey=()=>'pulse-journal-seen:'+identity();
// 본 시각(이 기기): 처음 여는 프로젝트는 지금 일지의 가장 최근 시각에서 시작해 0으로 보인다. 저장이 막히면 늘 0.
function syncJournalSeen(){
  if(!roomCustomer()){s.journalSeenFor='';s.journalSeen=NaN;return;}
  if(s.journalSeenFor===identity())return;
  s.journalSeenFor=identity();let seen=NaN;
  try{const raw=localStorage.getItem(seenKey());if(raw!==null)seen=Number(raw);}catch{}
  if(!Number.isFinite(seen)){seen=journalModel(s.project).latestAt;try{localStorage.setItem(seenKey(),String(seen));}catch{}}
  s.journalSeen=seen;
}
// 일지 줄기가 화면에 들어왔거나 서랍 · 시트를 열면 「봤다」. 머리 숫자는 다시 그리지 않고 그 단추 안만 고친다.
function markJournalSeen({opened=false}={}){
  if(!roomCustomer())return;
  if(!opened&&(document.hidden||document.hasFocus?.()===false)){journalSeenLater=true;return;}
  // 「말만 보기」가 켜져 있으면 그려진 줄(말 줄 · 답할 되묻기)만 봤다로 세고, 봤다 시각은 숨은 줄 가운데 안 본 가장 이른 줄 앞에서 멈춘다(room-view journalSeenUpTo).
  // 알림 짝짓기는 봤다 시각과 상관없이 보이는 줄마다 — 거르개를 끈 뒤 보인 소식의 알림도 읽음으로(운영 조각 4 화면 검수 F4 · FA1).
  journalSeenLater=false;const j=journalModel(s.project),talk=!!s.journalTalk,lines=journalShownIds(j,{talk}),latest=journalSeenUpTo(j,{talk,seen:s.journalSeen}),pair=(s.live.notifications||[]).filter(row=>row.unread&&row.projectId===s.project.id&&(row.messageId&&lines.has('m:'+row.messageId)||row.commentId&&lines.has('c:'+row.commentId)||row.progressId&&lines.has('n:'+row.progressId))).flatMap(row=>Array.isArray(row.ids)&&row.ids.length?row.ids:[row.id]);
  const unreadNow=new Set((s.live.notifications||[]).filter(row=>row.unread).flatMap(row=>Array.isArray(row.ids)&&row.ids.length?row.ids:[row.id]));for(const id of [...journalReadSent])if(!unreadNow.has(id))journalReadSent.delete(id);
  const fresh=pair.filter(id=>!journalReadSent.has(id));if(fresh.length){for(const id of fresh)journalReadSent.add(id);Promise.resolve(live?.read(fresh)).catch(()=>{for(const id of fresh)journalReadSent.delete(id);});}
  if(Number.isFinite(s.journalSeen)&&s.journalSeen>=latest)return;
  s.journalSeen=latest;try{localStorage.setItem(seenKey(),String(latest));}catch{}
  const button=document.querySelector('.app-header [data-journal-count]'),box=document.createElement('div');box.innerHTML=headJournal(s);if(button&&box.firstElementChild)button.innerHTML=box.firstElementChild.innerHTML;
}
function watchJournal(){
  journalObserver?.disconnect();journalObserver=null;journalSeenLater=false;
  const box=journalBox();if(!box)return;
  if(journalOverlay(box)){if(s.journalOpen)markJournalSeen();return;}
  if(typeof IntersectionObserver!=='function'){markJournalSeen();return;}
  const list=box.querySelector('.sx-j-pin,.sx-j-list')||box;
  journalObserver=new IntersectionObserver(entries=>{if(!entries.some(entry=>entry.isIntersecting))return;markJournalSeen();journalObserver?.disconnect();journalObserver=null;});
  journalObserver.observe(list);
}
const setJournalOpen=on=>journalSetOpen(main,on);
// 열기: 단이면 일지로 옮겨 묻기 칸에, 서랍 · 시트면 연다. target이 있으면(알림) 그 줄로.
function openJournal({target='',opener=null}={}){
  if(target)keepWhole(target);
  closeMore();if(s.briefOpen){s.briefOpen=false;s.briefAt='';setBriefOpen(false);opener=opener||briefOpener;briefOpener=null;}
  let box=journalBox();if(!box)return;
  // 「말만 보기」가 켜져 그 줄이 숨어 있으면 거르개를 풀고 모든 줄을 연다(작업 소식 줄 · 운영 조각 4).
  if(target&&!box.querySelector(`[data-journal-id="${CSS.escape(target)}"]`)&&(!s.journalAll||s.journalTalk)){s.journalAll=true;s.journalTalk=false;render();box=journalBox();if(!box)return;}
  if(journalOverlay(box)){if(!s.journalOpen){journalOpener=opener||document.activeElement;s.journalOpen=true;}setJournalOpen(true);}
  markJournalSeen({opened:true});
  const row=target&&box.querySelector(`[data-journal-id="${CSS.escape(target)}"]`);
  if(row){row.classList.add('notification-target');row.focus({preventScroll:true});row.scrollIntoView?.({block:'center'});setTimeout(()=>row.classList.remove('notification-target'),5000);return;}
  if(!journalOverlay(box))box.scrollIntoView?.({block:'start'});
  journalFocus(box);
}
function closeJournal(){
  if(!s.journalOpen)return;s.journalOpen=false;setJournalOpen(false);
  const back=journalOpener;journalOpener=null;(back?.isConnected?back:document.querySelector('.app-header [data-room-do="journal"]'))?.focus({preventScroll:true});
}
// 준비 칸(바뀐 내용 · 준비 자료 · 납품 규격 — 2판 ①부터 의뢰서 서랍 안): 서랍을 열고 그 칸으로 굴린다. 영상 화면의 「납품 규격 보기」도 여기로 온다.
function showRoomPaper(name){openBrief({paper:name});}
// ── 의뢰서 서랍(2판 ①, 설계 「의뢰서 서랍」) ── main 밖 한 자리(#room-brief). 열림은 s.briefOpen(+ 굴릴 칸 s.briefAt) — 실시간 다시 그리기 뒤에도 열린 채다.
// 나눈 말과 함께 열리지 않고, 닫으면 연 단추로 초점이 돌아간다. 듣개(고치기 · 자료 더 보내기 · 번호 복사)는 아래 한 곳에서 받는다.
let briefOpener=null;
const briefRoot=()=>document.querySelector('#room-brief');
const setBriefOpen=on=>briefSetOpen(briefRoot(),on);
function openBrief({paper='',opener=null}={}){
  if(!roomCustomer())return;
  if(roomState(s.project)==='write'){openProjectRequest();return;}
  closeMore();if(s.journalOpen){s.journalOpen=false;setJournalOpen(false);opener=opener||journalOpener;journalOpener=null;}
  if(!s.briefOpen){briefOpener=opener||document.activeElement;s.briefOpen=true;}
  s.briefAt=paper;const host=briefRoot();
  if(!host?.querySelector('[data-brief]'))render();
  const box=setBriefOpen(true);briefFocus(box,paper);
}
function closeBrief(){
  if(!s.briefOpen)return;s.briefOpen=false;s.briefAt='';setBriefOpen(false);
  const back=briefOpener;briefOpener=null;(back?.isConnected?back:document.querySelector('.app-header [data-room-do="brief"]'))?.focus({preventScroll:true});
}
// ── 「더 보기」 차림(2판 ①) ── 머리(#header-actions)는 render() · 앱 설치 안내가 통째로 다시 쓰므로 열림은 s.moreOpen에 두고, 열고 닫기는 그 자리에서 바꾼다.
function setMore(open,{focus=false}={}){
  s.moreOpen=!!open;const button=document.querySelector('.app-header [data-room-do="more"]'),list=document.querySelector('#room-more');
  if(button)button.setAttribute('aria-expanded',s.moreOpen?'true':'false');if(list)list.hidden=!s.moreOpen;
  if(s.moreOpen)list?.querySelector('button,a')?.focus({preventScroll:true});else if(focus)button?.focus({preventScroll:true});
  if(s.moreOpen)mailOpenCheck(); // 이 안의 「연결 닫기」가 메일로 다시 여는 길을 말해도 되는지 미리 물어 둔다.
}
const closeMore=(options)=>{if(s.moreOpen)setMore(false,options);};
const draftNotesKey=round=>[identity(),'draft-review',round].join(':'),keepsDraftNotes=()=>s.mode==='customer'&&!demo&&!!s.project?.id;
// 이 기기에 남은 1차안 의견(production-ui.mjs)을 쓰던 글로 되살린다 — 그래야 1차안 화면을 열기 전에 연결을 닫거나 다른 초대로 옮겨도 「보내지 않은 글」을 먼저 묻는다. 지난 판의 것은 읽으면서 지워진다.
function syncDraftNotes(){
  if(!keepsDraftNotes())return;
  let built;const model=()=>built??=draftModel(s.project),mine=[...drafts.keys()].filter(key=>key.startsWith(draftNotesKey('')));
  // 다른 탭이나 기기에서 답을 보냈거나 새 판이 오면 앞 판에 쓰던 글은 보낼 곳이 없다 — 화면 기억에서도 내려 「보내지 않은 글」로 묻지 않는다.
  if(mine.length&&model())for(const key of mine)if(key!==draftNotesKey(model().round)||model().approved||model().feedbackAt)drafts.delete(key);
  if(mine.some(key=>drafts.has(key)))return;
  const kept=readDraftNotes(s.project.id,model);if(kept)drafts.set(draftNotesKey(model().round),{values:{},revision:1,...kept,saved:true});
}
// 장면 이미지 판에 모아 둔 고칠 곳의 수(방의 단추가 쓴다).
function countStillMarks(){if(s.mode!=='customer'||!s.project||roomState(s.project)!=='images')return 0;const model=draftModel(s.project);return model&&!model.approved&&!model.feedbackAt?stillNotes(model,drafts.get(draftNotesKey(model.round))?.state).length:0;}
// 확인 판의 쓰던 글을 쥐고, 의견을 보내고, 확인하는 길 하나. 확인 화면과 방의 문(doorSays)이 함께 쓴다.
function draftRoad(model){
  const key=draftNotesKey(model.round),done=()=>{drafts.delete(key);if(keepsDraftNotes())forgetDraftNotes(s.project.id,model.round);};
  const same=()=>{const now=draftModel(s.project);return now?.round===model.round?now:null;};
  return {kept:()=>drafts.get(key),
    // 다 거둔 때도 보관 쪽에 알린다 — 이 탭에서 거둔 칸만 지우고, 다른 탭에서 쓴 칸은 남긴다.
    keep:(state,at,parts={})=>{const saved=keepsDraftNotes()&&saveDraftNotes(s.project.id,model,{state,parts,at});if([...state,...Object.values(parts)].some(item=>item.react||item.note.trim()))drafts.set(key,{values:{},revision:(drafts.get(key)?.revision||0)+1,state,parts,at,saved});else drafts.delete(key);},
    // 「고칠 곳」만 누르고 글을 비운 칸은 싣지 않는다: 확인 화면은 보내기 전에 채우게 하고, 짚는 방의 목록에는 서지 않은 것이다.
    send:(state,parts={})=>{const said=item=>!!item?.react&&(item.react!=='fix'||!!item.note.trim()),items=[...model.cuts.map((cut,i)=>({cut,item:state[i]})).filter(({item})=>said(item)).flatMap(({cut,item})=>item.react==='fix'?noteParts(item.note).map(text=>({sceneId:cut.id,status:'changes',text})):[{sceneId:cut.id,status:'confirmed',text:''}]),...Object.entries(parts).filter(([,item])=>said(item)).map(([part,item])=>({part,status:item.react==='fix'?'changes':'confirmed',text:item.react==='fix'?item.note.trim():''}))];
      // 담겼는지는 이 판에 남은 의견이 방금 보낸 것과 같은지로 본다. 함께 보는 분이 먼저 보낸 의견일 수 있다.
      const line=item=>JSON.stringify([item.sceneId||item.part,item.status,String(item.text||'').trim()]),lines=list=>list.map(line).sort().join(),kept=()=>{const st=s.project?.studio,round=(st?.request?.rounds||[]).find(item=>item.round===model.round);return [...(st?.sceneReviews||[]).filter(item=>item?.author==='customer'&&item.round===model.round),...(round?.parts||[])];};
      const wrote=()=>items.filter(item=>item.status==='changes').map(item=>{const at=model.cuts.findIndex(cut=>cut.id===item.sceneId)+1;return at?`${model.photo?t('{n}번째 장',{n:at}):t('컷 {n}',{n:at})}: ${item.text}`:item.text;}).join('\n');
      return mutate(()=>studioAction('submit_draft_review',{round:model.round,items}),{message:t('의견을 보냈어요. 반영한 판을 다시 보내 드릴게요.'),landed:()=>!!same()?.feedbackAt&&lines(kept())===lines(items),taken:()=>same()?.feedbackAt||same()?.approved?wrote():null,after:()=>{done();s.tab='overview';}});},
    // unseen: 방의 문에서 곧바로 확인할 때, 넘겨 보지 않은 컷의 수(확인 화면은 표시하지 않은 컷을 센다).
    approve:(state,parts={},{unseen=null}={})=>{
      // 고칠 곳이 남은 컷이나 칸이 있으면 승인 단추가 숨는다. 그래도 들어오면 보내지 않는다(구현 검수, 카본).
      if([...(state||[]),...Object.values(parts)].some(item=>item?.react==='fix'))return;
      // 사진 상품의 첫 장(model.photo): 승인해도 결제가 확인되기 전에는 제작이 시작되지 않는다 — 알림도 그렇게 말한다.
      // 판 4: 제작이 시작되는 승인에는 취소 · 환불 안내 동의를 함께 보낸다 — 서버가 결제 상태를 아는 판(paymentFlow)일 때만(앞 판 서버는 모르는 칸을 거절한다).
      const terms=model.kind!=='script'&&s.project?.studio?.request?.paymentFlow?{terms:true}:{};
      const send=()=>mutate(()=>studioAction('approve_draft',{round:model.round,...terms}),{message:model.kind==='script'?t('글 콘티를 확인했어요. 장면 이미지를 만들어 보내 드릴게요.'):model.photo?(s.project?.studio?.request?.payment?.status==='confirmed'?t('첫 장을 확인했어요. 이 결로 나머지 장을 만들어요.'):t('첫 장을 확인했어요. 결제가 확인되면 나머지 장을 만들어요.')):t('장면 이미지를 확인했어요. 이 컷으로 제작을 시작해요.'),landed:()=>!!same()?.approved,after:()=>{done();closeDialog();s.tab='overview';}});
      if(model.kind==='script')return send();
      const rest=unseen??(state||[]).filter(item=>!item.react).length;
      const photo=s.project?.studio?.request?.answers?.package==='photo';
      confirmAction=send;openDialog('confirm',{title:photo?t('이 첫 장대로 진행할까요?'):t('이대로 제작을 시작할까요?'),text:(rest?(photo?t('아직 확인하지 않은 {count}장도 이대로 진행해요.',{count:rest}):t('아직 확인하지 않은 컷 {count}개도 이대로 만들어요.',{count:rest}))+' ':'')+(photo?(s.project?.studio?.request?.payment?.status==='confirmed'?t('이 첫 장과 같은 결로 나머지 장을 만들어요. 결제가 확인돼 있어 바로 시작해요.'):t('이 첫 장과 같은 결로 나머지 장을 만들어요. 결제가 확인되면 시작해요.')):t('이 장면 이미지로 소리와 영상을 만들어요. 장면 이미지는 그 컷의 첫 화면이라, 움직이는 동안 작은 부분은 달라질 수 있어요.')),...(terms.terms?{note:t('제작을 시작한 뒤에는 맞춤 제작이라 환불 대신 패키지 수정 횟수 안에서 고쳐 드리고, 합의와 다르게 만든 부분은 횟수와 상관없이 바로잡아요.'),check:t('이 안내를 확인했어요')}:{}),button:photo?t('이대로 진행'):t('제작 시작')});
    }};
}
function mountDraftScreen(model,animate){
  const road=draftRoad(model),kept=road.kept();
  // 룩 보드 · 가편집 칸의 반응(parts, 12-18)도 컷 반응과 함께 쥔다 — 실시간 갱신으로 다시 그려도 잃지 않게.
  draftHandle=mountDraft(main,model,{animate,state:kept?.state,parts:kept?.parts,at:kept?.at||0,onChange:road.keep,onBack:()=>goRoom('overview'),onRecast:()=>openDialog('recast'),onSend:road.send,onApprove:(state,parts)=>road.approve(state,parts)});
}
// 방향 제안 대화상자의 값을 서버 꼴로. 새 파일은 프로젝트 자료로 먼저 올리고 그 id를 쓴다. 담당자 화면(늘 한국어)이라 번역하지 않는다.
// purpose 'progress': 작업 소식 그림(운영 조각 4) — 서버가 소식 전용으로 표시한다(PNG · JPG, 프로젝트당 40장).
async function uploadStaffMedia(file,{purpose=''}={}){const stamp=projectStamp(),result=await request(staffPath('/studio/media'),{...options(),file,headers:{'Content-Type':file.type,'X-File-Name':encodeURIComponent(file.name),'X-Project-Revision':String(s.project.revision),...(purpose?{'X-Studio-Purpose':purpose}:{})}});if(!current(stamp))throw new PulseError('프로젝트가 바뀌었어요.');accept(result);return result.asset.id;} // i18n-skip
// i18n-skip-start
// 영어 프로젝트의 직원 영어 칸(다국어 판 2): 직원 상태 project.translation이 있을 때만 대화상자에 「…Tr」 칸이 생기고, 보낼 때 서버의 translation 꼴로 묶는다.
// 한국어가 있는 칸에 영어가 비면 보내기 전에 알린다(서버도 409로 막는다). 한국어 프로젝트에는 칸도 묶음도 없다.
const staffLocale=()=>s.mode==='staff'?s.project?.translation||null:null;
const trOf=()=>{const tr=staffLocale();return tr?{tr}:{};};
// 1차안 대표 검수(12-18): 서버가 검수 흐름을 알리고(draftReview) 이 직원이 대표가 아니면 1차안 보내기는 「대표 검수 요청」이 된다.
const draftAsks=()=>s.mode==='staff'&&!!s.project?.studio?.request?.draftReview&&!s.project?.draftReviewer;
// 대표가 직접 준비한 판도 같은 길을 탄다(설계 2절 4항): 보내기를 누르면 검수 대기 판을 만들고 곧바로 손님 화면 순서의 검수 창을 연다.
const draftBoss=()=>s.mode==='staff'&&!!s.project?.studio?.request?.draftReview&&!!s.project?.draftReviewer;
// 1차안 꾸러미(12-18 설계 룩보드_가편집_드라이브_설계_20261218.md): 꾸러미 칸(preview-view.mjs draftKitPanel)의 동작. 저장은 draft_kit_save 하나다.
const kitForm=()=>main.querySelector('form[data-form="draft-kit"]');
const kitNow=()=>{const form=kitForm(),tr=!!staffLocale();return form?draftKitValues(form,{tr}):{look:[],sound:null};};
// 다시 누른 올리기는 내용까지 같은 파일만 올라간 자료를 다시 쓰고, 꾸러미 저장이 끝나면 그 기억을 모두 지운다(구현 검수 CA3 · GA2 · GA3 · GA8).
// 처음 쓸 때 만든다(모듈을 읽는 때는 아무것도 부르지 않는다).
let kitUploads=null;
const kitUpload=file=>(kitUploads??=kitUploadMemory({hash:fileSha256,upload:file=>uploadStaffMedia(file)})).put(file,s.project?.id,s.project?.studio?.assets||[]);
const kitSaved=async saving=>{
  // 그림이나 소리를 추가할 때에도 같이 보낸 설명만 지운다.
  const form=kitForm(),key=form&&draftKey(form),revision=drafts.get(key)?.revision;
  const result=await saving;
  if(key)clearDraft(key,revision);
  kitUploads?.clear();
  return result;
};
const kitSave=(kit,message)=>mutate(()=>kitSaved(studioAction('draft_kit_save',kit)),{form:kitForm(),message});
async function draftKitSubmit(type,form,values){
  if(type==='draft-kit'){await kitSave(draftKitValues(form,{tr:!!staffLocale()}),'1차안 꾸러미를 저장했어요. 손님에게는 대표 승인 뒤에 보여요.');return;}
  if(type==='draft-kit-add'){
    const files=Array.from(form.elements.files?.files||[]),picked=String(values.assetId||''),kit=kitNow();
    if(!files.length&&!picked){notice('더할 그림을 올리거나 골라 주세요.');return;}
    if(kit.look.length+files.length+(picked?1:0)>8){notice('룩 보드는 8장까지 넣을 수 있어요.');return;}
    await mutate(async()=>{for(const file of files)validateFile(file,{imageOnly:true});const ids=picked?[picked]:[];for(const file of files)ids.push(await kitUpload(file));return kitSaved(studioAction('draft_kit_save',{...kit,look:[...kit.look,...ids.map(assetId=>({assetId,aspect:values.aspect||'mood',note:''}))]}));},{form,message:'룩 보드에 더했어요.'});
    return;
  }
  const file=form.elements.file?.files?.[0],picked=String(values.assetId||''),kit=kitNow();
  if(!file&&!picked){notice('소리 파일을 올리거나 골라 주세요.');return;}
  if(file&&!file.size){notice('빈 파일이에요. 다른 소리 파일을 골라 주세요.');return;}
  await mutate(async()=>{if(file){if(file.size>100*1024*1024)throw new PulseError('파일은 100MB까지 올릴 수 있어요.');if(!['audio/mpeg','audio/wav','audio/x-wav'].includes(file.type))throw new PulseError('가편집 소리는 MP3나 WAV 파일로 골라 주세요.');}const assetId=file?await kitUpload(file):picked,same=kit.sound?.assetId===assetId;return kitSaved(studioAction('draft_kit_save',{...kit,sound:same?kit.sound:{assetId,note:''}}));},{form,message:'가편집 소리를 두었어요.'});
}
async function draftKitMove(action,index){
  const kit=kitNow();
  if(action==='kit-sound-remove'){await kitSave({...kit,sound:null},'가편집 소리를 뺐어요.');return;}
  const order=kit.look.map((_,i)=>i);
  if(action==='kit-remove')order.splice(index,1);
  if(action==='kit-up'&&index>0)[order[index-1],order[index]]=[order[index],order[index-1]];
  await kitSave({...kit,look:order.map(i=>kit.look[i])},action==='kit-remove'?'룩 보드에서 뺐어요.':'순서를 바꿨어요.');
}
// 보내기 창의 꾸러미 한 줄: 몇 장 · 소리 · 번역 빠짐 · 컷 그림이 룩 보드에 있음(글 콘티 판이면 서버가 막는다).
// 컷 그림은 자료 번호가 같거나, 같은 그림을 다시 올린 것(같은 sha256)도 센다 — 서버의 글 콘티 판 검사와 같다(구현 검수 GB1).
const kitSummary=(st,scenes)=>{const kit=st.draftKit||{},look=Array.isArray(kit.look)?kit.look:[],sha=id=>(st.assets||[]).find(asset=>asset.id===id)?.sha256||'',ids=scenes.map(scene=>scene.assetId).filter(Boolean),cut=new Set(ids),cutSha=new Set(ids.map(sha).filter(Boolean)),photo=st.request?.answers?.package==='photo';return {look:look.length,sound:!!kit.sound&&!photo,trMissing:look.some(item=>item.trMissing)||!photo&&!!kit.sound?.trMissing,cutInLook:look.some(item=>cut.has(item.assetId)||cutSha.has(sha(item.assetId)))};};
// 나눔 화면의 영상 칸은 크기를 알기 전까지 세로로 서 있다(film.css). 크기를 알면 제 비율로 둔다.
// 잡아 둔 비율(없으면 9:16, film.css)과 다를 때만 제 비율로 바꿔 선다. 같으면 원본이 작아도 그 자리를 채워, 아래 글과 단추가 움직이지 않는다(12-26 검수).
document.addEventListener('loadedmetadata',event=>{const film=event.target,box=film?.closest?.('.sx-share-player');if(!box)return;const [w,h]=(box.dataset.ratio||'9:16').split(':');if(Math.abs(film.videoWidth*h/film.videoHeight/w-1)>.02)box.classList.add('is-fit');},true);
// 가편집 소리의 길이를 컷 합과 견준다(1초 넘게 다르면 알린다). 막지는 않는다.
document.addEventListener('loadedmetadata',event=>{const audio=event.target;if(!audio?.matches?.('audio[data-kit-sound]'))return;const line=audio.closest('[data-kit-sound-box]')?.querySelector('[data-kit-length]'),total=Number(audio.dataset.total)||0,sound=audio.duration;if(!line||!Number.isFinite(sound))return;line.textContent=`소리 ${sound.toFixed(1)}초, 컷 합 ${total.toFixed(1)}초${Math.abs(sound-total)>1?'. 길이가 1초 넘게 달라요':''}`;line.classList.toggle('kit-warn',Math.abs(sound-total)>1);},true);
function openDraftReview(){const d=deskModel(s.project);if(!d?.pending||d.pending.status!=='waiting'||d.pending.stale){notice('검수할 판이 없어요.');return;}openDialog('desk-review',{...trOf(),pending:d.pending,round:(d.rounds?.length||0)+1,...(d.photo?{photo:true}:{})});} // i18n-skip
const trText=value=>String(value??'').trim();
function needEnglish(pairs){const gap=pairs.find(([korean,english])=>trText(korean)&&!trText(english));if(gap)throw new PulseError(`영어 프로젝트예요. 「${gap[2]}」의 영어도 함께 적어 주세요.`);}
const trLines=value=>String(value||'').split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
const trFlowText=line=>{const m=line.match(/^(\d+[:.]\d+)(?:\s+(.*))?$/);return m?trText(m[2]):line;};
// 되묻기: 영어 줄을 한국어 줄과 같은 순서로 맞춘다(「 — 」 뒤는 이유).
function askTranslations(items,english){
  const lines=trLines(english).map(line=>{const [label,...why]=line.split(' — ');return {label:trText(label).slice(0,240),why:trText(why.join(' — ')).slice(0,600)};});
  if(lines.length!==items.length)return {error:'영어도 한국어와 같은 순서로, 같은 줄 수(한 줄에 하나)로 적어 주세요.'};
  const gap=items.findIndex((item,index)=>item.why&&!lines[index].why);
  if(gap>=0)return {error:`${gap+1}번째 줄은 이유가 있어요. 영어 줄에도 「 — 」 뒤에 이유를 적어 주세요.`};
  return {items:items.map((item,index)=>({...item,translation:{label:lines[index].label,...(item.why?{why:lines[index].why}:{})}}))};
}
// 방향 제안: 안마다 이름 · 한 문장 · 흐름(같은 줄 수) · 이유 · 견본 설명의 영어. 파일을 올리기 전에 먼저 다 본다.
function directionTrCheck(values,data){
  needEnglish([[values.lead,values.leadTr,'한 줄 안내']]);
  for(const i of [0,1,2]){
    if(!trText(values['name'+i]))continue;
    const film=!!(values['filmAsset'+i]||data.get('film'+i)?.size),no=`${i+1}안`;
    needEnglish([[values['name'+i],values['nameTr'+i],no+' 이름'],[values['sentence'+i],values['sentenceTr'+i],no+' 한 문장'],[values['why'+i],values['whyTr'+i],no+' 이유'],...(film?[[values['filmNote'+i],values['filmNoteTr'+i],no+' 견본 설명']]:[])]);
    const korean=trLines(values['flow'+i]),english=trLines(values['flowTr'+i]);
    if(english.length!==korean.length)throw new PulseError(`${no} 흐름의 영어를 한국어와 같은 줄 수(${korean.length}줄)로 적어 주세요.`);
    const empty=english.findIndex((line,index)=>trText(korean[index].split(/\s+/).slice(1).join(' '))&&!trFlowText(line));
    if(empty>=0)throw new PulseError(`${no} 흐름 ${empty+1}번째 줄의 영어가 비었어요.`);
  }
}
const directionTrOption=(values,i,flow,film)=>({name:trText(values['nameTr'+i]),sentence:trText(values['sentenceTr'+i]),why:trText(values['whyTr'+i]),...(film?{filmNote:trText(values['filmNoteTr'+i])}:{}),flow:trLines(values['flowTr'+i]).map(trFlowText).slice(0,flow.length)});
// 1차안 보내기 전에 저장할 장면 번역: 손님에게 보일 장면의 제목 · 설명 중 확인한 번역이 없거나 원문이 바뀐 칸(직원 상태의 entries는 원문이 있는 칸만 싣는다).
function sceneTrMissing(scenes){
  const tr=staffLocale();if(!tr)return [];
  const out=[];
  scenes.forEach((scene,index)=>{for(const [part,label]of [['title','이름'],['description','설명']]){const key=`scene:${scene.id}:${part}`,entry=tr.entries?.[key];if(entry&&!(entry.fresh&&entry.status==='reviewed'&&entry.text))out.push({key,label:`장면 ${index+1} ${label}`,source:entry.source,text:entry.text||'',max:entry.max});}});
  return out;
}
// 장면 고치기: 영어 칸을 건드린 것만 보낸다. 한국어만 고치면 옛 영어는 서버에 그대로 남아 「원문이 바뀜」으로 보인다.
function sceneTranslation(form,values){
  const tr=staffLocale(),said={};
  for(const part of ['title','description']){const name=part+'Tr',field=form.elements[name];if(tr&&field&&trText(field.value)!==trText(field.dataset.trOrig))said[part]=trText(values[name]);delete values[name];}
  if(Object.keys(said).length)values.translation=said;
}
// 시안 · 최종본 올리기: 이름 · 사용 안내의 영어(최종본은 사용 안내 영어가 꼭). values의 Tr 칸은 지운다.
function versionTranslation(values){
  const tr=staffLocale(),label=trText(values.labelTr),guide=trText(values.guideTr);delete values.labelTr;delete values.guideTr;
  if(!tr)return null;
  if(values.kind==='final'&&!guide)throw new PulseError('영어 프로젝트예요. 최종본의 사용 안내 영어도 함께 적어 주세요.');
  needEnglish([[values.guide,guide,'메모·사용 안내']]);
  return {label,guide};
}
// i18n-skip-end
async function directionBody(form,values){
  const data=new FormData(form),options=[],tr=staffLocale(),said=[];
  if(tr)directionTrCheck(values,data);
  for(const i of [0,1,2]){
    const name=String(values['name'+i]||'').trim();if(!name)continue;
    const flow=String(values['flow'+i]||'').split(/\r?\n/).map(line=>line.trim()).filter(Boolean).map(line=>{const [at,...rest]=line.split(/\s+/);return {at,text:rest.join(' ')};});
    const image=data.get('image'+i),film=data.get('film'+i);
    let assetId=values['asset'+i]||'',filmAssetId=values['filmAsset'+i]||'';
    if(image?.size){validateFile(image,{imageOnly:true});assetId=await uploadStaffMedia(image);}
    if(film?.size){validateFile(film);if(!film.type.startsWith('video/'))throw new PulseError('움직임 견본은 MP4 · WebM 영상으로 골라 주세요.');filmAssetId=await uploadStaffMedia(film);} // i18n-skip
    options.push({name,sentence:String(values['sentence'+i]||'').trim(),flow,why:String(values['why'+i]||'').trim(),assetId,...(filmAssetId?{filmAssetId,filmNote:String(values['filmNote'+i]||'').trim()}:{}),...(values['workId'+i]?{workId:String(values['workId'+i]).trim()}:{}),recommended:values.recommended===String(i)});
    if(tr)said.push(directionTrOption(values,i,flow,filmAssetId));
  }
  return {lead:String(values.lead||'').trim(),options,...(values.modelId?{modelId:values.modelId}:{}),price:Number(values.price),dueDate:values.dueDate,revisions:Number(values.revisions),...(tr?{translation:{lead:trText(values.leadTr),options:said}}:{})};
}
// 사진은 어느 화면에나 뜨는 형식으로 맞춘 뒤 올린다(photo-ready.mjs). 보낼 방은 누른 순간의 것으로 잡아 둔다.
const requestFileUpload=async(picked,slot)=>{const base=options(),file=await photoReady(picked);return request('/pulse/api/studio/request-file',{...base,file,headers:{'Content-Type':file.type||'application/octet-stream','X-File-Name':encodeURIComponent(file.name),'X-Request-Slot':slot}});};
// 문의 사진(운영 조각 8-B): 한 장씩 올려 id를 받고, 글과 함께 support의 photos로 보낸다. 서버는 이름 끝이 형식과 맞아야 받으므로 끝을 맞춰 보낸다(붙여 넣은 그림 · 끝 없는 이름).
const photoName=file=>{const name=String(file.name||'').trim()||'photo',ends=file.type==='image/png'?['png']:['jpg','jpeg'];return name.includes('.')&&ends.includes(name.split('.').pop().toLowerCase())?name:`${name}.${ends[0]}`;};
const messagePhotoUpload=file=>request('/pulse/api/studio/message-photo',{...options(),file,headers:{'Content-Type':file.type,'X-File-Name':encodeURIComponent(photoName(file))}});
// 고른 사진은 보내기 전까지 이 창 메모리에만 둔다(프로젝트 · 화면 주인이 바뀌면 비운다). 미리 보기는 blob 주소 — 뺄 때 · 보낸 뒤 푼다.
// 올린 사진은 id를 기억해 다시 보낼 때 또 올리지 않는다. 서버가 사진을 거절하면(409) id를 지워 다음 보내기에서 새로 올린다.
const SAY_LIMIT=4,SAY_BYTES=15*1024*1024;
let say={key:'',items:[]};
function sayClear(){for(const item of say.items)URL.revokeObjectURL(item.src);say={key:identity(),items:[]};}
function sayItems(){if(say.key!==identity())sayClear();return say.items;}
// kept: 다시 그리기 전의 사진 고르기 칸 — 고르기 창이 열린 사이 다시 그려도 고른 사진의 change가 문서 안 노드에서 나게 옛 칸을 새 자리에 옮겨 둔다(최종 검수 F4).
// 옮길 때 보내는 동안 적어 둔 잠금 표시(wasDisabled)는 지운다 — 남으면 넷을 보낸 뒤에도 칸이 잠긴 채 풀리지 않는다(다시 검수 P1). 잠금은 render 끝의 setBusy가 지금 값으로 다시 건다.
// keptNote: 장수 안내(role=status)도 옛 노드를 옮기고 글이 바뀔 때만 고친다 — 다시 그릴 때마다 화면 낭독기가 장수를 다시 읽지 않게(다시 검수 P3).
function drawSay(kept=null,keptNote=null){
  const fresh=main.querySelector('[data-journal] [data-say-photos]');if(kept&&fresh&&kept!==fresh&&!kept.isConnected){delete kept.dataset.wasDisabled;fresh.replaceWith(kept);}
  const freshNote=main.querySelector('[data-journal] [data-say-note]');if(keptNote&&freshNote&&keptNote!==freshNote&&!keptNote.isConnected)freshNote.replaceWith(keptNote);
  const list=main.querySelector('[data-say-chips]');if(!list)return;const items=sayItems();
  list.innerHTML=sayPhotoChips(items);list.hidden=!items.length;
  const note=main.querySelector('[data-say-note]'),noteText=items.length?t('사진 {count}장, 4장까지',{count:items.length}):t('사진 4장까지');if(note&&note.textContent!==noteText)note.textContent=noteText;
  const pick=main.querySelector('[data-say-photos]');if(pick)pick.disabled=items.length>=SAY_LIMIT;
}
// 쇼핑몰에서 저장한 사진(WebP)도 받는다: 의뢰 자료와 같이 어느 화면에나 뜨는 형식으로 맞춘 뒤 한 장씩 칸에 건다(photo-ready.mjs, 12-24).
// 맞추는 사이 다른 방이 되면 버리고, 보내기는 누른 뒤에 더 고른 사진까지 다 걸릴 때까지 기다린다(sayPicking).
let sayPicking=Promise.resolve();
function addSayPhotos(input){
  const picked=Array.from(input.files||[]);input.value='';if(busy||!picked.length)return;
  const owner=identity();sayPicking=sayPicking.then(()=>takeSayPhotos(picked,owner)).catch(()=>{});
}
async function takeSayPhotos(picked,owner){
  let refused='';
  for(const raw of picked){
    if(identity()!==owner)return;
    if(sayItems().length>=SAY_LIMIT){refused=t('사진은 한 번에 4장까지 보낼 수 있어요.');break;}
    const file=await photoReady(raw);if(identity()!==owner)return;
    if(!['image/png','image/jpeg'].includes(file.type)){refused=t('문의에는 사진(JPG, PNG, WebP, AVIF)만 붙일 수 있어요.');continue;}
    if(file.size>SAY_BYTES){refused=t('사진은 한 장에 15MB까지 붙일 수 있어요.');continue;}
    sayItems().push({file,src:URL.createObjectURL(file),id:''});drawSay();
  }
  if(refused)notice(refused);
}
function removeSayPhoto(index){
  if(busy)return;const items=sayItems(),[item]=items.splice(index,1);if(!item)return;URL.revokeObjectURL(item.src);drawSay();
  // 초점은 같은 자리의 다음 빼기 단추로, 없으면 고르기 칸으로(빼기 단추가 사라져 초점이 문서 처음으로 튀지 않게).
  const next=main.querySelectorAll('[data-say-photo-remove]')[Math.min(index,items.length-1)];(next||main.querySelector('[data-say-photos]'))?.focus();
}
// 사진 상품은 글 콘티가 없다 — 모델을 정하면 다음에 받는 것은 첫 장이다.
// 모델 답이 서버에 닿았는지(답이 끊긴 때, sure): 답한 때가 새로 적혔고 그 답이 방금 보낸 것과 같으면 닿은 것이다. 새로 적힌 답이 다르면 함께 보는 분이 먼저 답한 것이다.
function modelLanded(){const was=s.project?.studio?.request?.modelProposal,now=()=>s.project?.studio?.request?.modelProposal,fresh=()=>!!now()?.answeredAt&&now().answeredAt!==was?.answeredAt;return {same:sent=>{const picked=sent.modelId||(sent.accept?was?.modelId:'');return fresh()&&saidSame(now(),{status:picked?'accepted':'declined',answer:sent.note,...(picked?{modelId:picked}:{})})&&(!picked||!('outfit' in sent)||saidSame(now().look,{outfit:sent.outfit,hair:sent.hair}));},taken:sent=>fresh()?String(sent.note||''):null};}
function answerModel(values){const photo=s.project?.studio?.request?.answers?.package==='photo';const kept=modelLanded();return mutate(()=>studioAction('answer_model',values),{landed:()=>kept.same(values),taken:()=>kept.taken(values),message:values.accept||values.modelId?(photo?t('모델을 정했어요. 첫 장을 준비해 보내 드릴게요.'):t('모델을 정했어요. 글 콘티를 준비해 보내 드릴게요.')):t('담당자에게 전했어요. 다시 제안해 드릴게요.')});}
// 여러 파일은 하나씩 보낸다. 올라갔는데 답만 끊긴 파일은 방을 새로 받아 와 있는지 보고 넘어간다: 실패라고 말해 같은 파일을 두 번 고르시게 하지 않는다. now는 지금 방에 있는 그 파일들의 표(여태 없던 표가 생기면 올라간 것이다).
const stemOf=name=>String(name||'').trim().replace(/\.[^.]*$/,'');
async function sendOne(send,now){const was=new Set(now().map(String)),fresh=()=>now().find(id=>!was.has(String(id))),result=await sure(send,()=>fresh()!==undefined);accept(result);return result?.file?.id||fresh();}
const sendFile=(file,slot='etc')=>sendOne(()=>requestFileUpload(file,slot),()=>(s.project?.studio?.request?.files||[]).filter(item=>stemOf(item.fileName)===stemOf(file.name)).map(item=>item.id));
function sendMoreFiles(list){return mutate(async()=>{for(const file of list)await sendFile(file);},{message:list.length>1?t('자료 {count}개를 보냈어요.',{count:list.length}):t('자료를 보냈어요.')});}
// 고객 전용 인물(판 3) — 승인 · 고칠 점: 서버가 계산한 지금 차례(awaiting의 종류 · 판 · viewedHash)와 화면이 만든 요청 키를 보낸다.
// 같은 차례 · 같은 결정은 같은 키(두 번 눌러도 한 번 남는다). 그사이 새 판이 왔으면 서버가 409 SYNK_PULSE_PERSONA_STALE — 최신을 다시 읽어 그리고 알린다(쓰던 고칠 점은 남는다).
// 고칠 점 칸에 글이 있으면 승인을 보내지 않는다(그 글을 먼저 보내거나 지우게) — 승인마다 무엇을 확인하는지는 카드의 한 문장이 말한다.
const personaKeys=new Map();
const freshKey=()=>globalThis.crypto?.randomUUID?.()||Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)),value=>value.toString(16).padStart(2,'0')).join('');
const personaKey=(hash,decision)=>{const key=hash+':'+decision;if(!personaKeys.has(key))personaKeys.set(key,freshKey());return personaKeys.get(key);};
async function personaDecide({decision,note='',form=null}){
  if(busy||loading)return false;
  const view=s.project?.persona,want=view?.awaiting;
  // 화면이 아직 옛 차례를 그리고 있으면(입력 중에는 실시간 갱신을 미룬다) 먼저 새로 읽는다.
  if(!want||form&&form.dataset.id!==want.kind){await refresh();return false;}
  if(decision==='approve'){const area=main.querySelector('form[data-form="persona-changes"] textarea');if(area?.value.trim()){notice(t('적으신 고칠 점을 먼저 보내 주세요. 보내지 않으려면 글을 지워 주세요.'));const details=area.closest('details');if(details)details.open=true;area.focus();return false;}}
  const key=form?draftKey(form):'',revision=key?drafts.get(key)?.revision:undefined;let stale=false;
  return mutate(async()=>{
    try{return await request('/pulse/api/persona/approve',{...options(),body:{personaId:view.id,kind:want.kind,revisionId:want.revisionId,viewedHash:want.viewedHash,idempotencyKey:personaKey(want.viewedHash,decision),decision,...(note?{note}:{})}});}
    catch(error){if(error.code!=='SYNK_PULSE_PERSONA_STALE')throw error;stale=true;return request('/pulse/api/project');}
  },{message:()=>stale?t('새 판이 도착했어요. 새 판을 보고 다시 확인해 주세요.'):decision==='changes'?t('고칠 점을 보냈어요. 반영해서 다시 보내 드릴게요.'):t(PERSONA_DONE[want.kind]||PERSONA_DONE.scope),after:()=>{if(!stale&&key)clearDraft(key,revision);}});
}
// 인물 사진 더 보내기(판 3): 프로젝트 자료가 아니라 인물 출처로 간다(초대 링크로 원본이 열리지 않는다). 한 장씩 보내고 응답(손님 보기)을 받는다.
function sendPersonaFiles(purpose,list){return mutate(async()=>{for(const file of list)await sendOne(()=>request('/pulse/api/persona/source',{...options(),file,headers:{'Content-Type':file.type||'application/octet-stream','X-File-Name':encodeURIComponent(file.name),'X-Persona-Purpose':purpose}}),()=>[Number(s.project?.persona?.sources?.[purpose])||0]);},{message:list.length>1?t('사진 {count}장을 보냈어요.',{count:list.length}):t('사진을 보냈어요.')});}
// 직원 데스크의 맞춤 인물 칸(판 3) — 보낼 칸을 작업마다 고른다. 손님에게 보이는 글은 영어 프로젝트면 같은 이름 + Tr 칸(번역)을 함께 보낸다(빈 영어는 서버가 409로 막는다). 직원 화면이라 한국어다.
const PERSONA_STAFF_TEXT={request_materials:['why'],ask_rights:['why'],withdraw:['why'],send_quote:['scope'],publish_reference:['note'],publish_motion:['note'],set_name:['displayName'],set_usage:['brand','product','purpose','media','regions','period','fee','schedule','note']};
const PERSONA_STAFF_DONE={request_materials:'손님에게 자료를 더 요청했어요.',ask_rights:'동의 확인으로 옮겼어요.',start_review:'검토를 시작했어요.',send_quote:'손님에게 견적을 보냈어요.',publish_reference:'손님에게 기준 얼굴을 보냈어요.',publish_motion:'손님에게 동작 시안을 보냈어요.',withdraw:'요청을 거뒀어요.',retire:'사용을 마쳤어요.',open_revision:'새 판을 열었어요.',remove_asset:'판 파일을 지웠어요.',set_method:'만드는 방식을 적었어요.',set_name:'이름을 적었어요.',note:'내부 메모를 남겼어요.',set_usage:'손님에게 이번 광고 사용 범위를 보냈어요.'}; // i18n-skip
// 직원 방향 대화상자(판 1 후속): 사람 없이 · 맞춤 인물 · 전용 인물이 붙은 의뢰는 카탈로그 모델 없이 보낸다(서버 propose_direction과 같은 판단). 안내 글은 종류마다 다르다.
const deskNoModel=(a,selection)=>personaRefOf(selection?.personaRef)?{noModel:true,noModelKind:'persona'}:MODEL_OPTIONAL_CHOICES.includes(a.modelChoice)?{noModel:true,noModelKind:a.modelChoice}:{noModel:false};
function personaStaffBody(action,values){
  const pick=keys=>Object.fromEntries(keys.map(key=>[key,String(values[key]??'').trim()]));
  const body=action==='send_quote'?{price:Number(String(values.price||'').replace(/[^0-9]/g,'')),days:Number(values.days),revisions:Number(values.revisions),...pick(['scope'])}:action==='publish_reference'||action==='publish_motion'?{revisionId:values.revisionId,...pick(['note'])}:action==='remove_asset'?{revisionId:values.revisionId,assetId:values.assetId}:action==='set_method'?{revisionId:values.revisionId,kind:values.kind,...pick(['base','note'])}:action==='note'?pick(['text']):PERSONA_STAFF_TEXT[action]?pick(PERSONA_STAFF_TEXT[action]):{};
  const said=(PERSONA_STAFF_TEXT[action]||[]).filter(key=>values[key+'Tr']!==undefined);
  if(said.length)body.translation=Object.fromEntries(said.map(key=>[key,String(values[key+'Tr']).trim()]));
  return body;
}
// 의뢰서는 render()가 건드리지 않는 전용 칸에서 돈다. 쓰는 동안 실시간 갱신이 화면을 다시 그리지 않게 하고, 뒤의 화면은 잠근다.
let flow=null,flowOpening=false;
function overlayState(open){if(open)entryHandle?.pause();else entryHandle?.resume();const overlay=document.querySelector('#request-root');overlay.hidden=!open;if(!open)overlay.innerHTML='';setTimeout(barTone,0);for(const node of document.querySelectorAll('.app-header,#main,.skip-link'))node.inert=open;return overlay;}
function closeFlow(){if(!flow)return;flow.unmount();flow=null;startRequest=false;overlayState(false);resumeChecked=false;main.focus?.({preventScroll:true});}
async function openFlow(load,after,{draft=false,ready=null}={}){
  if(flow||flowOpening)return;flowOpening=true;if(s.journalOpen){s.journalOpen=false;setJournalOpen(false);}
  try{
    const backend=await load();
    // 의뢰서는 그 응답의 허락 언어로 연다. 닫은 뒤의 화면은 그 화면의 허락 언어로 다시 고른다(판 1 검수 F4 — followLocale이 다음 그리기에서).
    if(backend.features)await applyLocale(backend.features);
    localeScreen=null;
    // 보내고 응답을 받지 못한 채 다시 왔을 때: 같은 의뢰로 바로 잇는다.
    if(backend.alreadySent){await after(await backend.submit({}));return;}
    // 보내고 접수증을 읽는 동안 방을 미리 채비한다. 「내 광고 방으로」를 누르면 바로 선다.
    const submit=backend.submit;if(submit&&!staffMode)backend.submit=async values=>{const receipt=await submit.call(backend,values);fetchRoomAhead();return receipt;};
    // 접수증은 방을 받은 뒤에 닫는다(12-26 검수). 먼저 닫으면 연결이 끊겼을 때 접수 번호도, 다시 열 단추도 사라진 채 첫 화면에 섰다. 받지 못하면 그 자리에서 같은 단추로 다시 연다.
    let going=false;const wait=on=>document.querySelector('#request-root')?.setAttribute('aria-busy',String(on));
    const handlers={backend,onRoom:async receipt=>{
      if(going)return;going=true;let room=null;wait(true);hideNotice(); // 앞서 끊겼다는 알림이 연결된 방까지 따라오지 않게
      try{room=await ready?.(receipt);}catch(error){if(![401,403,409].includes(error.status)){notice(error.message);return;}}finally{going=false;wait(false);}
      if(!flow)return;closeFlow();await after(receipt,room);
    },onExit:()=>{closeFlow();render();}};
    // 12-14 새 의뢰서(퀀텀점프 시안 B 룩북, request-draft.mjs): 공개 의뢰서에서 새 판이 받을 수 있는 초안이면(fitsDraft) 주소 하나로 초안부터 보여 주는 새 의뢰서로 연다.
    // 맞춤 인물 · 내 모델 · 맞춤 전속과 옛 단계로 쓰던 초안, 작업방에서 여는 의뢰서는 지금 의뢰서다. 새 판을 읽지 못하면 지금 의뢰서로 연다.
    const next=draft?await import('./request-draft.mjs').catch(()=>null):null;
    if(next?.fitsDraft(backend)){await next.loadDraftCss();flow=next.mountDraftFlow(overlayState(true),handlers);}
    else flow=mountRequestFlow(overlayState(true),handlers);
  }catch(error){notice(error.message);}finally{flowOpening=false;if(!flow&&startRequest){startRequest=false;entryHandle?.resume();}}
}
// 화면 언어(다국어 판 1 · 2, 기획 12-2 「언어 결정」): 손님 화면만, 서버 응답의 features.locales 안에서 고른다. 직원 화면은 늘 한국어다.
// 맨 위에서 await하지 않는다(app.mjs를 vm으로 읽는 시험) — 시작 흐름이 응답을 받은 뒤 첫 그리기 전에 부른다. 사전을 못 읽으면 한국어로 둔다.
// 허락 언어는 받을 때마다 언어 메뉴에도 넣는다. 허락 밖이면 한국어 · html lang · 메뉴(한국어 하나라 숨김)까지 되돌린다.
// 서버 답을 받지 못했으면(끊긴 채 다시 연 앱 · 프로젝트와 스위치를 못 읽음) 이 기기가 마지막으로 정한 언어와 그때의 허락 목록으로 고른다(켜기 전 후속 · 판 6 F).
// 고른 것 → 마지막으로 정한 언어(그때의 프로젝트 · 링크 · 브라우저 판단) → 링크 → 브라우저 차례이고, 적어 둔 것이 없으면 지금처럼 한국어다. 서버 답으로 정한 언어만 적어 둔다.
// 마지막으로 정한 언어는 이 기기에(localStorage 'pulse-locale-last' — 언어와 허락 목록만, 못 쓰면 없음). 첫 기다림 글(boot-locale.js)도 같은 칸을 읽는다.
// 이 두 함수는 import하지 않고 여기에 둔다 — app.mjs를 import 없이 읽어 돌리는 vm 시험(git 밖 운영 후보 포함)이 맥락에 없는 이름으로 멈추지 않게.
const LAST_LOCALE='pulse-locale-last';
function lastDecision(){try{const value=JSON.parse(localStorage.getItem(LAST_LOCALE)||'null'),allowed=Array.isArray(value?.allowed)?value.allowed.filter(item=>DICTIONARY_LOCALES.includes(item)):[];return DICTIONARY_LOCALES.includes(value?.locale)&&allowed.includes(value.locale)?{locale:value.locale,allowed}:null;}catch{return null;}}
function rememberDecision(loc,allowed){try{const list=(Array.isArray(allowed)?allowed:[]).filter(item=>DICTIONARY_LOCALES.includes(item));if(!list.includes(loc))return;const value=JSON.stringify({locale:loc,allowed:list});if(localStorage.getItem(LAST_LOCALE)!==value)localStorage.setItem(LAST_LOCALE,value);}catch{}}
async function applyLocale(features){
  if(s.mode!=='customer')return;
  const known=!!features&&typeof features==='object',last=known?null:lastDecision();
  const allowed=setOfferedLocales(known?features.locales:last?.allowed);
  const next=pickLocale({chosen:storedLocale(),project:known?features.locale||'':last?.locale||'',link:linkLang,browser:navigator.languages||[],allowed});
  if(next!==locale())await setLocale(next);
  localeChosen=true;
  if(known&&locale()===next)rememberDecision(next,allowed);
  document.documentElement.lang=htmlLang(locale());
  paintShell();
}
// 처음 그리기 전부터 있는 글(index.html의 건너뛰기 · 끊김 알림 · 머리 이름표 · 창 제목)을 지금 언어로. 한국어는 index.html 글 그대로다.
function paintShell(){
  const skip=document.querySelector('.skip-link'),banner=document.querySelector('#connection-banner');
  if(skip)skip.textContent=t('본문으로 건너뛰기');
  if(banner)banner.textContent=t('인터넷 연결이 끊겼어요. 쓰던 내용은 이 화면에 그대로 있어요.');
  document.querySelector('.app-header .brand')?.setAttribute('aria-label',t('PULSE 처음으로'));
  paintTitle();
}
// 창 제목: 열린 프로젝트나 공유 화면은 그 이름을 앞에 둔다(탭을 여럿 열어 두어도 어느 창인지 안다, 12-24). 이름이 없는 화면은 첫 화면의 제목 그대로다.
function paintTitle(){
  const shared=s.shareView?.data?.project,open=shared||(s.shareView?null:s.project),name=String((shared&&locale()!=='ko'&&shared.titleEn)||open?.title||'').trim();
  const title=name?`${name} | SYNK PULSE`:t('SYNK PULSE | 상세페이지 주소만 넣으면 15초 광고 초안이 나와요');
  if(document.title!==title)document.title=title;
}
// 공개 첫 화면(초대 · 프로젝트 없음)의 허락 언어와 스위치: GET /pulse/api/features 단일 캐시 소유자. 첫 화면이 이 답을 기다리므로, 답이 멎으면 8초에 놓고 이 기기가 아는 것으로 선다(12-26 검수). 순번으로 늦은 응답·실패가 새 캐시나 호출자(modelsEntry 등)에 옛 값을 돌려주지 않게 하고, 마지막 확인값(publicFeaturesLast)을 함께 갱신한다.
let publicFeaturesRead=null,publicFeaturesSeq=0,publicFeaturesLast=null,projectFeatures=null,localeScreen=null;
function publicFeatures({fresh=false}={}){if(fresh||!publicFeaturesRead){const seq=++publicFeaturesSeq,read=networkRequest('/pulse/api/features',{limit:8000}).then(result=>{const features=result?.features||null;if(publicFeaturesSeq!==seq)return publicFeaturesRead||null;publicFeaturesLast=features;if(!features)publicFeaturesRead=null;return features;},()=>{if(publicFeaturesSeq!==seq)return publicFeaturesRead||null;publicFeaturesLast=null;publicFeaturesRead=null;return null;});publicFeaturesRead=read;}return publicFeaturesRead;}
// 지금 화면의 허락 언어로 다시 고른다: 프로젝트가 열려 있으면 그 프로젝트 응답의 언어, 아니면 공개 언어. 언어가 바뀌었으면 true.
async function screenLocale(){
  if(s.mode!=='customer'||demo)return false;
  const screen=s.project?.id||'',before=locale();localeScreen=screen;
  const features=s.project?projectFeatures:await publicFeatures();
  if((s.project?.id||'')!==screen)return false;
  await applyLocale(features);
  return locale()!==before;
}
// 프로젝트 응답(accept)에 실린 허락 언어는 받을 때마다 언어 메뉴에 넣는다. 지금 언어가 허락 밖이 되면 다음 그리기에서 다시 고른다(한국어로).
function noteFeatures(features){if(s.mode!=='customer'||!features)return;projectFeatures=features;s.myModelsOn=features.myModels===true;s.passOn=features.pass===true;if(!setOfferedLocales(features.locales).includes(locale()))localeScreen=null;}
// 그릴 때마다(render 맨 앞): 화면이 프로젝트 ↔ 첫 화면으로 바뀌었으면 그 화면의 허락 언어로 다시 고르고(판 1 검수 F4 — 연결이 끝나거나 의뢰서를 닫고 돌아온 첫 화면에
// 앞 화면의 영어가 남지 않게), 언어가 바뀐 뒤의 첫 화면은 붙인 칸을 떼어 새 언어로 다시 붙인다(update는 글을 다시 그리지 않는다). 의뢰서 · 예시 덮개가 열린 동안은 그대로 둔다.
function followLocale(){
  localizeEntryError();
  if(flow||flowOpening||filmDemo||models)return;
  if(entryHandle&&entryLocale!==locale()){entryHandle.unmount();entryHandle=null;}
  if(s.mode==='customer'&&!demo&&!booting&&(s.project?.id||'')!==localeScreen)void screenLocale().then(changed=>{if(changed)render();},()=>{});
}
// 입장 알림(s.entryError)은 담는 자리에서 한국어 문장 · 서버 글 그대로 두고, 그릴 때 지금 언어로 옮겨 담는다(언어가 바뀌면 원문에서 다시).
// plain은 메일로 여는 칸이 꺼진 서버에서 대신 보일 글이다(film-home mail).
// 담는 자리 하나(connectionExpired)는 번역 틀 없이 그 줄만 도는 시험(pulse-client-care)이 있어 거기서는 틀을 부르지 않는다 — 옮기는 일은 여기 한 곳이다.
function localizeEntryError(){
  const error=s.entryError;if(!error||error.locale===locale())return;
  const source=error.source||{title:error.title,text:error.text,plain:error.plain||''};
  s.entryError={title:t(source.title),text:t(source.text),plain:source.plain?t(source.plain):'',source,locale:locale()};
}
// 접수를 쉬는 동안(운영 조각 3): 쓰던 초안이 없으면 의뢰서를 열지 않고 첫 화면의 안내로 보낸다(바로 의뢰 주소 ?start=request · 오래 열어 둔 화면). 쓰던 초안은 그대로 연다.
// 방이 있는 손님은 첫 화면의 안내를 보지 못하므로, 알림에도 다시 여는 날을 함께 말한다(pausedSay).
async function openBackend(settings){
  const prefill=settings?.fitPrefill??initialFitPrefill;
  const [backend,intake]=await Promise.all([publicBackend({...settings,...(prefill?{fitPrefill:prefill}:{}),...(initialSheet===null?{}:{sheetCode:initialSheet})}),readIntake({fresh:true})]);
  if(intake?.state==='paused'&&!backend.hasDraft){if(backend.features)await applyLocale(backend.features);s.intake=intake;s.requestResume=false;if(!s.project&&canApplyRemote())render();throw new PulseError(pausedSay(intake),409,'SYNK_PULSE_INTAKE_PAUSED');}
  // 운영 조각 6-B: 대기까지 찼으면 쉬는 동안과 같이 첫 화면의 안내로 보낸다(쓰던 초안은 그대로 연다 — 서버도 보내기는 받는다).
  if(intake?.state==='full'&&!backend.hasDraft){if(backend.features)await applyLocale(backend.features);s.intake=intake;s.requestResume=false;if(!s.project&&canApplyRemote())render();throw new PulseError(pausedSay(intake),409,'SYNK_PULSE_INTAKE_FULL');}
  if(intake&&intakeKey(intake)!==intakeKey(s.intake))s.intake=intake;
  // 제작 자리가 찬 동안(queue · 쓰던 초안을 여는 full)은 의뢰서 첫 질문에 한 줄을 세운다(request-flow.mjs seatText).
  backend.seat=intake?.state==='queue'||intake?.state==='full'?{kinds:intake.kinds,noticeDate:intake.noticeDate}:null;
  if(prefill===initialFitPrefill)initialFitPrefill=null;
  // 들고 온 한 장은 초안이 설 때까지 이 탭에 둔다(고르다 닫고 다시 열어도 그 자리다). 한 번 건넨 뒤 초안이 섰으면 다시 넣지 않는다 — 「한 장 함께 보내기」를 끈 뜻을 되돌리지 않게.
  if(initialSheet!==null){
    const drafted=backend.hasDraft&&backend.step!=='naming'&&!!(backend.step||backend.answers.name); // 이름 적기에서 적다 나가신 것은 아직 선 초안이 아니다(12-27 검수: 고르기 전에 새로 고치면 한 장이 사라졌다)
    if(drafted&&sheetGiven)backend.sheetIn=null;
    if(drafted||backend.sheetBad)initialSheet=null;
    sheetGiven=true;keepSheet(initialSheet);
  }
  return backend;
}
// 보낸 뒤에는 첫 화면으로 돌아가지 않는다. 접수증을 닫으면 방이 뜰 때까지 하늘에서 기다린다(12-25: 첫 화면이 1초 가까이 비쳐 처음으로 되돌아간 것처럼 보였다).
function openPublicRequest(settings){return openFlow(()=>openBackend(settings),async (receipt,room)=>{resetContext();s.user=null;s.workspace=null;s.csrf='';booting=true;entryHandle?.unmount();entryHandle=null;render();void ensureLegacyCss();await start('',{sent:receipt,got:room});},{draft:true,ready:openSent});}
// 방금 보낸 의뢰의 방(접수증에 링크가 있으면 그 방인지까지 본다).
// 신호가 약해 답이 멎으면 15초에 놓고 끊긴 것으로 친다. 그냥 두면 브라우저가 1분 넘게 붙들고 있어 기다리는 화면만 보인다(12-26).
const openSent=receipt=>receipt?.projectId||receipt?.invite?sentRoom(receipt):request('/pulse/api/project',{limit:15000});
// 읽기 전용 팀원 · 대표님 공유 화면(#share=<token>, 2026-12-07).
async function openSharedView(token){
  if(!token)return;
  holdRoom(false); // 다른 링크를 기다리던 중이었으면 놓는다. 이어지는 순간 앞 링크가 다시 열려 이 화면을 덮지 않게
  resetContext({clearShare:false});writeSessionShare(token);booting=false;s.shareView={status:'loading',token,data:null,error:''};render();
  try{
    const [mod]=await Promise.all([import('./share-view.mjs'),ensureLegacyCss()]);
    s.shareModule=mod.shareView;
    if(s.shareView?.token!==token)return;
    render();
    const data=await networkRequest('/pulse/api/shared/open',{body:{token},limit:15000});
    if(s.shareView?.token!==token)return;
    if(data?.project?.locale==='en'&&locale()!=='en'){try{await setLocale('en');}catch{}}
    if(s.shareView?.token!==token)return;
    s.shareView={status:'ready',token,data,error:''};
    render();
  }catch(error){
    if(s.shareView?.token!==token)return;
    const fatal=error?.status===404||error?.status===401||error?.status===403;
    if(fatal)writeSessionShare('');
    // 닫힌 링크에는 서버의 짧은 말 대신, 누구에게 새 링크를 부탁하면 되는지까지 말한다(share-view.mjs).
    const errMsg=error?.status===404?'':s.shareModule?(error?.message||''):t('인터넷 연결을 확인한 뒤 다시 불러와 주세요.');
    s.shareView={status:'error',token,data:null,error:errMsg,retryable:!fatal};
    render();
  }
}
// 손님 전체 받기(12-18 · 설계 docs/마케팅/PULSE_의뢰흐름_20261104/납품보너스_전체받기_설계_20261218.md 3절 「화면」): 요약(지문 · 파일 수 · 크기)은
// 손님 프로젝트 보기(project.deliveryArchive)에 같은 기록 순간으로 실려 온다 — 따로 받지 않는다(3회차 설계 검토 B). s.deliveryArchive는 받는 중 표시만 든다.
// 받기: 숨은 프레임으로 양식을 보내 브라우저 다운로드로 받는다(직원 묶음 받기와 같은 길). 서버가 거절하면 프레임이 받은 JSON 오류를 읽어 알린다.
// 서버는 ZIP 헤더를 쓰는 순간 이 받기의 표(ticket) 이름으로 짧은 쿠키를 함께 보낸다 — 그 쿠키가 보일 때만 받기가 시작된 것으로 보고 알림과
// 수령 확인 표시(film-review.mjs markGot)를 단다. 시간으로 어림하지 않아, 실패한 받기에는 표시가 붙지 않는다(설계 검토 A5 · 구현 검수 GA1 · CA1).
// 그사이 다른 방으로 옮기거나 연결을 다시 열면(epoch · 프로젝트가 바뀌면) 늦게 온 오류 · 알림은 지금 방에 걸지 않는다(GA4). 수령 표시는 묶음 열쇠에만 붙어 그대로 단다.
// pick: 누른 단추가 그려질 때의 지문과 묶음 열쇠(views.mjs archiveLine) — 그리기가 미뤄진 동안 새 프로젝트가 와도 「그려진 묶음 = 보낸 지문」이다.
// 받기가 끝났을 때 그릴 수 없었으면(탭이 숨었거나 입력 중이거나 누르는 중) 그릴 수 있게 될 때(scheduleApply) 한 번 그린다 — 「묶는 중」 단추가 남지 않게(4회차 GA1). 공유 상태와 기억하기 카드도 이 표시를 쓴다(redraw).
let archiveRedraw=false;
// 409 · 413 뒤 다시 받기(4회차 GA2 · GA3): 실시간 갱신과 같은 길로 싣는다. 이미 왔거나 기다리는 더 새 판보다 옛 응답이면 버리고,
// 지금 그릴 수 없으면 기다리는 판(pendingRemote)으로 두었다가 돌아올 때 그린다 — 화면에 남은 꾸러미와 복사되는 글이 어긋나지 않게.
function refreshAfterArchive(projectId){
  const stamp=projectStamp();
  request('/pulse/api/project').then(result=>{
    if(!current(stamp)||s.project?.id!==projectId||result?.project?.id!==projectId)return;
    const rev=Number(result.project.revision),waiting=pendingRemote?.result?.project;
    if(!(rev>=Number(s.project.revision))||waiting&&rev<Number(waiting.revision))return;
    pendingRemote={stamp,result,workflow:null};s.live.pending=true;renderLive();applyRemote();
  }).catch(()=>{});
}
function downloadDeliveryArchive(pick={}){
  const p=s.project,fingerprint=pick.fingerprint||'',deliveryKey=pick.deliveryKey||'';
  if(busy||loading||demo||filmDemo||s.mode!=='customer'||!p||!deliveryKey||!/^[a-f0-9]{64}$/.test(fingerprint)||(s.deliveryArchive?.projectId===p.id&&s.deliveryArchive.busy))return;
  if(!s.csrf){connectionExpired();return;}
  const a={projectId:p.id,deliveryKey,busy:true};s.deliveryArchive=a;render({remote:true});
  const started=epoch,projectId=p.id,ticket=Array.from(crypto.getRandomValues(new Uint8Array(16)),byte=>byte.toString(16).padStart(2,'0')).join(''),cookie='pulse_archive_'+ticket;
  const frame=document.createElement('iframe'),form=document.createElement('form');let done=false,poll=0;
  frame.name='pulse-archive-'+ticket;frame.hidden=true;frame.tabIndex=-1;frame.setAttribute('aria-hidden','true');
  const current=()=>started===epoch&&s.project?.id===projectId;
  const finish=()=>{if(done)return false;done=true;clearInterval(poll);document.cookie=cookie+'=; Path=/pulse-app/; Max-Age=0; SameSite=Strict';if(s.deliveryArchive===a){a.busy=false;if(current())redraw();}return true;};
  // 프레임이 쪽을 열면(load): 받기가 이미 시작됐으면(표 쿠키) 넘긴다. 처음 빈 쪽은 넘기고, 서버 오류 JSON이면 그 글을,
  // 읽을 수 없거나 JSON이 아닌 쪽(연결 끊김 · 중간 서버 오류)이면 연결 안내를 띄운다 — 어느 쪽이든 수령 표시는 달지 않는다(카본 A1).
  frame.addEventListener('load',()=>{
    if(done||document.cookie.split(/;\s*/).includes(cookie+'=1'))return;
    let doc=null;try{doc=frame.contentDocument;}catch{doc=null;}
    if(doc&&(!doc.URL||doc.URL==='about:blank'))return;
    let result=null;try{const text=doc?.body?.textContent||'';if(text.trim())result=JSON.parse(text);}catch{result=null;}
    frame.remove();if(!finish()||!current())return;
    if(!result||typeof result.error!=='string'){notice(t('인터넷 연결을 확인한 뒤 다시 불러와 주세요.'));return;}
    if(result.status===401){connectionExpired();return;}
    notice(errorText(result.error));
    // 그사이 바뀐 묶음(409)이나 너무 커진 묶음(413)은 프로젝트를 다시 받아 같은 순간의 요약으로 다시 그린다.
    if(result.status===409||result.status===413)refreshAfterArchive(projectId);
  });
  form.method='POST';form.action='/pulse/api/delivery-archive';form.target=frame.name;form.hidden=true;
  for(const [name,value] of Object.entries({fingerprint,csrf:s.csrf,ticket})){const input=document.createElement('input');input.type='hidden';input.name=name;input.value=value;form.append(input);}
  document.body.append(frame,form);try{form.submit();}finally{form.remove();}
  const deadline=Date.now()+DELIVERY_ARCHIVE_WAIT_MS;
  poll=setInterval(()=>{
    // 받는 사이 방을 옮겼거나 새로 납품됐으면 지금 방의 것을 받은 것으로 적지 않는다. 그리기 전에 적어야 이 화면의 선물 한 줄도 함께 바뀐다.
    if(document.cookie.split(/;\s*/).includes(cookie+'=1')){if(!done&&current()&&s.project.closeout?.deliveryKey===a.deliveryKey)keptHere(s.project);if(finish()){markGot(a.deliveryKey);if(current())notice(t('내려받기를 시작했어요. 브라우저 다운로드 목록에서 확인해 주세요.'));}return;}
    if(Date.now()>deadline)finish();
  },250);
  setTimeout(()=>frame.remove(),300000);
}
// 공유 상태는 방이 선 뒤에 따로 온다. 이미 그려 둔 것과 같으면 다시 그리지 않는다.
let shareDrawn='';
const shareFace=()=>{const share=s.customerShare?.projectId===s.project?.id?s.customerShare:null;return [!!share?.active,share?.url||'',!!share?.loading,!!share?.error].join('|');};
async function loadCustomerShare(projectId){
  if(!projectId||!roomCustomer())return;
  const seq=++customerShareSeq;
  const prevUrl=s.customerShare?.projectId===projectId?s.customerShare.url:'';
  s.customerShare={projectId,active:!!s.customerShare?.active,url:prevUrl,loading:true};
  try{
    const result=await request('/pulse/api/share');
    if(s.project?.id!==projectId||seq!==customerShareSeq)return;
    const keepUrl=s.customerShare?.projectId===projectId?s.customerShare.url:prevUrl;
    s.customerShare={projectId,active:!!result?.active,url:result?.active?keepUrl:'',createdAt:result?.createdAt||null,expiresAt:result?.expiresAt||null};
    if(shareFace()!==shareDrawn)redraw();
  }catch{
    if(s.project?.id===projectId&&seq===customerShareSeq){s.customerShare={projectId,active:false,url:'',error:true};redraw();}
  }
}
// ── 「내 모델」(PULSE 인물 판 4, 설계 판4_설계_20261110.md 5-1 ~ 5-4) ──
// 회원 경로(/api/customer/pulse/*)는 초대 세션과 따로 돈다: 여기의 401은 「SYNK ID로 로그인」이라 mutate(401 → 프로젝트 닫기)를 거치지 않고, 데모 · 직원 화면에서는 부르지 않는다.
// 화면 모듈(my-models.mjs)은 스위치 myModels가 켜진 뒤 처음 열 때 읽는다 — 꺼져 있으면 손님 앱이 판 4 전과 같은 파일만 받는다.
let models=null,modelsOpening=false;
const memberApi=()=>import('./my-models.mjs');
function rememberMemberReturn(value){try{sessionStorage.setItem(MEMBER_RETURN_KEY,JSON.stringify({...value,at:Date.now()}));}catch{}}
function closeMyModels(){if(!models)return;models.unmount();models=null;overlayState(false);main.focus?.({preventScroll:true});}
async function openMyModels({loginFailed=false}={}){
  if(s.mode!=='customer'||demo||models||modelsOpening||flow||flowOpening)return;modelsOpening=true;if(s.journalOpen){s.journalOpen=false;setJournalOpen(false);}
  try{
    const {mountMyModels}=await memberApi();
    models=mountMyModels(overlayState(true),{loginFailed,onExit:()=>{closeMyModels();render();},onNotice:notice,onLogin:()=>rememberMemberReturn({to:'models'}),onRequest:requestWithModel});
  }catch(error){notice(error.message);}finally{modelsOpening=false;}
}
// 「이 모델로 의뢰」: 공개 의뢰서 초안(없으면 만든다)에 그 인물을 붙인 뒤 의뢰서를 그 초안으로 연다. 붙이지 못하면 내 모델 화면에 까닭을 보인다.
async function requestWithModel({workspace,card,csrf,fail}){
  try{
    const {attachToDraft}=await memberApi();
    await attachToDraft({workspaceId:workspace.id,personaId:card.id,revisionId:card.revisionId,csrf});
    closeMyModels();await openPublicRequest({personaPick:{name:card.name||'',image:card.image||''}});
  }catch(error){fail?.(error.message||t('지금은 이 모델로 의뢰할 수 없어요. 잠시 뒤 다시 시도해 주세요.'));}
}
// 고객 방의 「내 모델로 모아 두기」(설계 5-1): 이 방에서 만드는 인물이 있고 스위치가 켜져 있을 때만. 증표(workspace-state)로 이 프로젝트의 브랜드 · 내 회원 여부 · 기다리는 요청을 읽는다.
// 다시 쓰기 방(persona.mode 'reuse')은 서버에 묻지 않고 「내 모델 열기」 한 줄만 둔다(기억한 기기는 첫 화면 대신 방이 열려 입구가 없다).
// 내 모델로 맡긴 의뢰(answers.modelChoice 'persona')인데 서버가 인물을 싣지 않은 방 — 연결 확인 전이거나, 사용 중지 · 기한이 지나 그 모델을 지금 쓸 수 없을 때 —
// 도 그 한 줄을 둔다. 인물 그림 · 확인은 서버 판단대로 보이지 않고(초대 링크는 브랜드 회원 확인이 아니다), 까닭은 내 모델의 회색 카드가 말한다(켜기 전 후속 11-11).
const reuseAsked=()=>s.project?.studio?.request?.answers?.modelChoice==='persona';
const keepWanted=()=>s.mode==='customer'&&!demo&&!!s.project&&projectFeatures?.myModels===true&&usesRoom(s.project)&&(!!s.project.persona||reuseAsked());
const reuseRoom=()=>s.project?.persona?.mode==='reuse'||!s.project?.persona&&reuseAsked();
const keepOf=state=>state.member?{state:'member',name:state.workspace?.name||''}:state.pending?{state:'pending'}:{state:'ask'};
function setKeep(projectId,next){if(s.project?.id!==projectId)return;s.keep={projectId,...next};redraw();}
async function memberSession(){return networkRequest('/api/customer/pulse/session');}
async function projectKeepState(session){
  const {proof}=await request('/pulse/api/project/workspace-proof',{...options(),body:{purpose:'workspace-state'}});
  return networkRequest('/api/customer/pulse/project-state',{member:true,csrf:session.csrfToken,body:{proof}});
}
// 읽기 차례표: 나중에 시작한 일(다시 읽기 · 모아 두기 요청)이 있으면 앞서 읽던 결과는 버린다 — 로그인에서 돌아온 직후 방이 여는 읽기가 요청 중(busy) 상태를 덮지 않게(판 4 화면 검수 A2).
let keepTicket=0;
async function loadKeep(){
  if(!keepWanted())return;const projectId=s.project.id,ticket=++keepTicket;s.keep={projectId,state:null};
  const put=next=>{if(ticket===keepTicket)setKeep(projectId,next);};
  if(reuseRoom()){await null;put({state:'reuse'});return;}
  try{
    const session=await memberSession();
    if(s.project?.id!==projectId)return;
    if(!session.authenticated){put(session.loginAvailable===false?{state:null}:{state:'login'});return;}
    put(keepOf(await projectKeepState(session)));
  }catch{put({state:null});/* 회원 상태를 못 읽으면 단추를 두지 않는다(다음에 방을 열 때 다시 읽는다) */}
}
// 누르면: 로그인 전이면 돌아올 곳을 적고 SYNK ID 로그인으로, 로그인했으면 증표(workspace-claim)로 연결 · 합류 요청. 로그인에서 돌아오면(auto) 같은 일을 이어 한다.
async function keepProject({auto=false}={}){
  if(!keepWanted()||reuseRoom()||s.keep?.state==='busy')return;
  const projectId=s.project.id;keepTicket++;
  setKeep(projectId,{state:'busy'});
  try{
    const session=await memberSession();
    if(!session.authenticated){
      if(auto||session.loginAvailable===false){setKeep(projectId,{state:'login'});if(session.loginAvailable===false)notice(t('지금은 SYNK ID 로그인을 쓸 수 없어요. 잠시 뒤 다시 열어 주세요.'));return;}
      rememberMemberReturn({to:'keep',projectId});
      const {authorizationUrl}=await networkRequest('/api/customer/pulse/login',{body:{}}),url=new URL(authorizationUrl);
      if(url.protocol!=='https:'||url.username||url.password)throw new PulseError(t('로그인을 시작하지 못했어요. 잠시 뒤 다시 시도해 주세요.'));
      location.assign(url.href);return;
    }
    const state=await projectKeepState(session);
    if(state.member||state.pending){setKeep(projectId,keepOf(state));return;}
    const {proof}=await request('/pulse/api/project/workspace-proof',{...options(),body:{purpose:'workspace-claim'}});
    await networkRequest('/api/customer/pulse/claim',{member:true,csrf:session.csrfToken,body:{proof}});
    setKeep(projectId,{state:'pending'});notice(t('모아 두기를 요청했어요. 담당자가 확인하면 내 모델에서 브랜드를 보실 수 있어요.'));
  }catch(error){notice(error.message||t('지금은 요청하지 못했어요. 잠시 뒤 다시 시도해 주세요.'));void loadKeep();/* 앞 상태로 되돌리지 않고 지금 상태를 다시 읽는다 */}
}
// 로그인에서 돌아온 뒤(첫 연결이 끝난 다음 한 번): 내 모델이면 그 화면을, 모아 두기면 같은 고객 방에서 요청을 이어 한다. 실패로 돌아왔으면 그 자리에서 알린다.
async function resumeMemberReturn(){
  const back=memberReturn;memberReturn=null;
  if(!back&&!LOGIN_FAILED||s.mode!=='customer'||demo)return;
  if(back?.to==='keep'&&s.project?.id===back.projectId){if(LOGIN_FAILED){notice(t('SYNK ID 로그인을 마치지 못했어요. 다시 시도해 주세요.'));void loadKeep();return;}await keepProject({auto:true});return;}
  const features=s.project?projectFeatures:await publicFeatures();
  if(features?.myModels===true)await openMyModels({loginFailed:LOGIN_FAILED});
}
function openProjectRequest(step=''){return openFlow(async()=>projectBackend({project:()=>s.project,csrf:()=>s.csrf,accept,step,features:()=>projectFeatures}),async()=>{s.tab='overview';s.error='';render();if(typeof window.scrollTo==='function')window.scrollTo(0,0);});}
// 예시(?demo=film)는 한국어로만 연다(다국어 판 2 — 예시는 번역하지 않는다). 화면 언어가 한국어가 아니면 주소로 와도 첫 화면으로 간다.
// 한국어 말고는 고를 수 없는 손님(고른 것 · 링크 · 브라우저가 모두 한국어)은 서버 답을 기다리지 않고 바로 연다.
async function openFilmDemo(){
  if(filmDemo&&pickLocale({chosen:storedLocale(),link:linkLang,browser:navigator.languages||[],allowed:DICTIONARY_LOCALES})!=='ko')await screenLocale();
  if(locale()!=='ko'){if(filmDemo)leaveFilmDemo();return;}
  try{await ensureLegacyCss();const {mountFilmDemo}=await import('./demo-film.mjs');document.documentElement.classList.add('has-demo-nav');const overlay=overlayState(true);overlay.innerHTML='<div></div>';mountFilmDemo(overlay.firstElementChild,{onLeave:()=>location.assign('./')});}catch(error){notice(error.message);}
  if(demoWait){demoWait=false;render();}
}
// 예시를 열지 않을 때: 주소에서 예시를 지우고 처음 온 손님처럼 연다(기억한 기기면 그 프로젝트, 아니면 첫 화면).
function leaveFilmDemo(){filmDemo=demoWait=false;history.replaceState({},'',location.pathname);entryHandle?.unmount();entryHandle=null;booting=true;render();void start('');}
// ── 인플루언서 광고 창(11-21 조각 ①, 설계 docs/디자인/PULSE고객경험_20261120/인플루언서_의뢰창_설계.md 9절) ──
// 의뢰 흐름 손님 방에서만: 고객 방 자료의 features.people이 참일 때(서버: 스위치 켬 · 고를 채널 있음), 또는 이 프로젝트에 보낸 의뢰가 있을 때(조각 ② — 스위치를 꺼도 보낸 것은 보인다).
// 칸을 처음 열 때 화면 모듈과 명단을 한 번씩 읽는다. 명단이 404면 서버 스위치가 꺼졌거나 채널이 빠진 것이라 명단을 거두고, 보낸 의뢰가 없으면 방으로 돌린다.
// 명단은 메모리에만 둔다(셸 캐시도 API를 담지 않는다). 명단 판(version)은 의뢰를 보낼 때 함께 실어 그사이 바뀐 명단으로 보내지 않게 한다. 체험에는 없다.
let peopleViewLoading=null,peopleTimer=0;
const peopleNow=()=>s.people&&s.people.projectId===s.project?.id?s.people:null;
const peopleSent=()=>peopleRequests(s.project).length>0;
function peopleRedraw(p){clearTimeout(peopleTimer);if(peopleNow()!==p)return;if(canApplyRemote())render();else peopleTimer=setTimeout(()=>peopleRedraw(p),800);}
function checkPeople(){
  if(!roomCustomer())return;
  const want=!demo&&projectFeatures?.people===true,p=peopleNow();
  if(p&&p.wanted===want)return;
  s.people={projectId:s.project.id,wanted:want,on:want,status:want?'idle':'off',entries:[],filter:'all',version:null,sheet:'',past:!!p?.past};
  if(!want&&!peopleSent()&&roomTab(s.tab)==='people')s.tab='overview';
}
function loadPeopleView(p){if(!s.peopleView&&!peopleViewLoading&&!s.peopleViewFailed)peopleViewLoading=import('./people-view.mjs').then(module=>{s.peopleView=module.peopleScreen;},()=>{s.peopleViewFailed=true;}).then(()=>{peopleViewLoading=null;peopleRedraw(p);});}
function loadPeople(){
  const p=peopleNow();if(!p||roomTab(s.tab)!=='people'||p.on!==true&&!peopleSent())return;
  loadPeopleView(p);
  if(p.on!==true||p.status!=='idle')return;
  p.status='loading';
  peopleList().then(result=>{if(peopleNow()!==p)return;p.entries=Array.isArray(result?.entries)?result.entries:[];p.version=Number.isSafeInteger(result?.version)?result.version:null;p.status='ready';},error=>{
    if(peopleNow()!==p)return;if(error?.status===404){p.on=false;p.status='off';if(roomTab(s.tab)==='people'&&!peopleSent())s.tab='overview';}else p.status='error';
  }).then(()=>peopleRedraw(p));
}
// 의뢰 동작(조각 ②): 보내기 · 동의 · 진행하지 않기 · 거두기는 손님 studio 동작 길(판 번호를 싣는다)로 간다. 판 번호가 어긋난 409(그사이 담당자가 소식을 올림)면
// 새 판을 받아 한 번만 다시 보낸다 — 쓰던 한마디는 폼에 그대로 있다. 동의는 본 금액을 함께 보내므로, 그사이 값이 바뀌었으면 서버가 다시 막는다.
// 그 밖의 409(그사이 대표가 명단을 고침 · 같은 채널에 열린 의뢰)는 명단을 다시 읽는다.
// 문장은 부를 때 고른다(맨 위에서 가져온 함수를 부르지 않는다 — vm 시험이 import 없이 이 줄까지 돈다).
const studioStale=error=>{const stale=k('그사이 프로젝트가 바뀌었어요. 최신 내용을 불러온 뒤 다시 저장해 주세요.');return error?.status===409&&!error.code&&(error.message===stale||error.message===t(stale));};
async function peopleSend(action,values,{form=null,message,after}={}){
  let rosterStale=false;
  const ok=await mutate(async()=>{
    try{return await studioAction(action,values);}
    catch(error){
      if(!studioStale(error)){if(error?.status===409&&action==='people_request')rosterStale=true;throw error;}
      accept(await request('/pulse/api/project'));
      // 다시 보낸 것도 명단 409면 명단을 다시 읽는다(첫 시도에서만 보면 손님이 같은 409를 한 번 더 겪는다 — 최종 검수 P2-2).
      try{return await studioAction(action,values);}catch(again){if(again?.status===409&&action==='people_request'&&!studioStale(again))rosterStale=true;throw again;}
    }
  },{form,message,after});
  const p=peopleNow();if(!ok&&rosterStale&&p&&p.on===true){p.status='idle';render();}
  return ok;
}
// 의뢰 카드에 초점을 옮긴다(보낸 뒤 · 알림으로 왔을 때). 지난 의뢰면 펴 둔다.
function focusPeopleRequest(id){
  const p=peopleNow(),r=peopleRequests(s.project).find(item=>item.id===id);if(!p||!r)return null;
  if(!openRequest(r)&&!p.past){p.past=true;render();}
  const card=Array.from(main.querySelectorAll('[data-ppl-request]')).find(node=>node.dataset.pplRequest===id);
  if(card){card.focus({preventScroll:true});card.scrollIntoView?.({block:'center'});}
  return card||null;
}
main.addEventListener('click',event=>{
  const button=event.target.closest('[data-ppl-do]');if(!button||!roomCustomer()||button.disabled)return;
  const act=button.dataset.pplDo,id=button.dataset.id||'',p=peopleNow();if(!p||act==='retry')return;
  const opener=key=>main.querySelector(`[data-ppl-do="open"][data-id="${CSS.escape(key)}"]`);
  if(act==='open'){p.sheet=p.sheet===id?'':id;render();if(p.sheet)main.querySelector(`form[data-form="people-request"][data-id="${CSS.escape(id)}"] textarea`)?.focus();else opener(id)?.focus({preventScroll:true});return;}
  if(act==='close'){p.sheet='';render();opener(id)?.focus({preventScroll:true});return;}
  if(act==='past'){p.past=!p.past;render();main.querySelector('[data-ppl-do="past"]')?.focus({preventScroll:true});return;}
  const r=peopleRequests(s.project).find(item=>item.id===id);if(!r)return;
  const name=String(r.channel?.name||'');
  if(act==='agree'){const amount=Number(button.dataset.amount);void peopleSend('people_agree',{requestId:id,amount},{message:t('값에 동의했어요. 결제 안내를 「나눈 말」에 남겨 드려요.')}).then(ok=>{if(ok)focusPeopleRequest(id);});return;}
  if(act==='decline'||act==='cancel'){
    const decline=act==='decline';
    confirmAction=()=>peopleSend('people_cancel',{requestId:id},{message:decline?t('진행하지 않기로 했어요. 담당자에게 알려 드렸어요.'):t('의뢰를 거뒀어요. 담당자에게 알려 드렸어요.'),after:closeDialog}).then(ok=>{if(ok)focusPeopleRequest(id);});
    openDialog('confirm',{title:decline?t('「{name}」 광고를 진행하지 않을까요?',{name}):t('「{name}」 광고 의뢰를 거둘까요?',{name}),text:t('담당자에게 알림이 가요. 다시 하시려면 새로 의뢰해 주세요.'),button:decline?t('진행하지 않기'):t('의뢰 거두기')});
  }
});
// 거르개 칩 · 다시 불러오기(손님 칸), 미리 보기의 거르개(직원 「채널 명단」).
main.addEventListener('click',event=>{
  const chip=event.target.closest('[data-ppl-filter]');
  if(chip){const id=chip.dataset.pplFilter,p=peopleNow();if(s.roster)s.roster.previewFilter=id;else if(p)p.filter=id;else return;render();main.querySelector(`[data-ppl-filter="${CSS.escape(id)}"]`)?.focus({preventScroll:true});return;}
  if(event.target.closest('[data-ppl-do="retry"]')){const p=peopleNow();if(p){p.status='idle';s.peopleViewFailed=false;render();}}
});
// i18n-skip-start
// 직원 「채널 명단」(people-roster-view.mjs): 머리의 「채널 명단」(관리자만)에서 연다. 화면 모듈은 처음 열 때 읽는다(직원 화면이라 한국어).
// 고칠 때마다 명단 전체를 판 번호와 함께 저장한다. 다른 탭이 먼저 저장했으면 409 — 새로 불러와 지금 명단을 보인다.
let rosterViewLoading=null;
const rosterView=()=>s.rosterView?s.rosterView(s.roster,{top:s.error?`<div class="sx-alert" role="alert"><strong>처리하지 못했어요.</strong><div>${esc(s.error)}</div></div>`:''}):`<section class="staff-home" aria-label="채널 명단">${s.error?`<div class="sx-alert" role="alert"><strong>채널 명단을 불러오지 못했어요.</strong><div>${esc(s.error)}</div></div>`:'<div class="loading" role="status"><span class="loading-mark"></span>채널 명단을 불러오고 있어요.</div>'}</section>`;
async function loadRoster(){
  rosterViewLoading||=import('./people-roster-view.mjs').then(module=>{s.rosterView=module.rosterDesk;s.rosterEntry=module.entryFrom;s.rosterBlank=module.blankEntry;s.rosterSrc=module.rosterSrc;},error=>{rosterViewLoading=null;throw error;});
  const ask=s.roster,[data]=await Promise.all([request('/api/pulse-people',options()),rosterViewLoading]);
  if(s.roster!==ask)return;s.roster={...data,editing:null,preview:!!ask?.preview,previewFilter:ask?.previewFilter||'all'};
}
async function openRoster(){s.roster={};s.error='';render();try{await loadRoster();}catch(error){if(error.status===401){connectionExpired();return;}s.error=error.message;}if(s.roster)render();}
// 고치기 칸의 쓰던 값(drafts의 people-entry)을 모두 잊는다. 고치기 칸은 한 번에 하나이고, 닫기 · 저장 뒤에는 닫혀 있다(최종 검수 F4).
const forgetRosterDrafts=()=>{for(const key of [...drafts.keys()])if(key.startsWith(identity()+':people-entry:'))drafts.delete(key);};
async function saveRoster(entries,message,form=null){
  if(busy||loading||!s.roster)return;
  const key=form?draftKey(form):'',revision=drafts.get(key)?.revision;setBusy(true);
  try{const result=await request('/api/pulse-people/roster',{...options(),body:{version:s.roster.version,entries}});if(key)clearDraft(key,revision);if(!form)forgetRosterDrafts();s.roster={...result,editing:null,preview:s.roster.preview,previewFilter:s.roster.previewFilter};s.error='';render();notice(message);}
  catch(error){
    if(error.status===401){connectionExpired();return;}
    if(error.status===409){try{await loadRoster();}catch{}}
    // 저장하지 않은 채 한 시간이 지나 지운 그림을 골랐으면, 서버가 알려 준 그 그림(gone)만 고르기 목록과 쓰던 값에서 빼고 오류를 보인다(화면 최종 검수 F1).
    // 목록을 다시 받지 않는다 — 기다리지 않아 저장 단추가 바로 풀리고, 그사이 새로 올린 그림이 오래된 목록에 덮이지 않는다(검수 pulse-media-trash-20261127 GA2 · pulse-people-followups-20261127 GA1). 고치던 칸은 그대로 둔다.
    else if(error.code==='SYNK_PEOPLE_MEDIA_GONE'){const gone=new Set(Array.isArray(error.gone)?error.gone:[]),values=key?drafts.get(key)?.values:null;if(s.roster&&gone.size){s.roster.uploads=(s.roster.uploads||[]).filter(item=>!gone.has(item?.ref));if(values)for(const name of ['image','sample0','sample1','sample2'])if(gone.has(values[name]))values[name]='';}}
    s.error=error.message;render();notice(error.message);
  }
  finally{setBusy(false);}
}
async function rosterAct(action,button){
  const r=s.roster;if(!r||r.version==null)return;
  if(action==='people-edit'){r.editing=button.dataset.at==='new'?'new':Number(button.dataset.at);render();main.querySelector('form[data-form="people-entry"] input[name="name"]')?.focus();return;}
  if(action==='people-cancel'){forgetRosterDrafts();r.editing=null;render();return;}
  if(action==='people-preview'){r.preview=button.dataset.on==='1';render();return;}
  if(action==='people-move'){const at=Number(button.dataset.at),to=at+Number(button.dataset.step),list=[...r.entries];if(!(to>=0&&to<list.length))return;[list[at],list[to]]=[list[to],list[at]];await saveRoster(list,'순서를 바꿨어요.');main.querySelector(`.ppl-row[data-ppl-id="${CSS.escape(list[to].id)}"] [data-action="people-edit"]`)?.focus({preventScroll:true});return;}
  if(action==='people-remove'){const at=Number(button.dataset.at),item=r.entries[at];if(!item)return;confirmAction=async()=>{try{await saveRoster(r.entries.filter((_,i)=>i!==at),'칸을 지웠어요.');}finally{closeDialog();}};openDialog('confirm',{title:`「${item.name}」 칸을 명단에서 지울까요?`,text:'손님 화면에서도 바로 사라져요.',button:'지우기'});return;}
  if(action==='people-switch'){if(busy)return;setBusy(true);try{await request('/api/settings/pulse-features',{...options(),body:{people:button.dataset.on==='1'}});await loadRoster();s.error='';render();notice(button.dataset.on==='1'?'손님에게 보이기를 켰어요.':'손님에게 보이기를 껐어요.');}catch(error){if(error.status===401){connectionExpired();return;}s.error=error.message;render();notice(error.message);}finally{setBusy(false);}}
}
// i18n-skip-end
// ── 마케팅 성과(11-16 계약 docs/마케팅/PULSE_마케팅성과_20261116/계약.md) ──
// 의뢰 흐름 손님 방에서만: 고객 방 자료(GET /pulse/api/project)의 features.marketing이 참일 때 — 서버가 스위치가 켜져 있고 그 프로젝트에 리포트가
// 한 건 이상 있을 때만 참을 준다(계약 11-16 고침, 공개 /pulse/api/features에는 없다) — 리포트 목록을 한 번 읽어 방에 입구 줄 · 머리 칸 이름을 그린다.
// 칸을 열면 화면 모듈(marketing-view.mjs)을 처음 한 번 불러오고, 종류마다 고른 회차(기본은 최신)를 따로 부른다. 상태는 프로젝트마다 s.marketing 하나다.
// 목록이 404면 서버 스위치가 꺼진 것이라 칸을 거두고 방으로 돌린다. 리포트 한 건이 404면 지워졌을 수 있어 목록을 한 번 다시 읽는다(계약 「지킬 것」).
// 리포트는 메모리에만 두고 셸 캐시(sw.js)도 API를 담지 않는다.
let marketingViewLoading=null,marketingRedrawTimer=0,marketingFocus='';
const marketingNow=()=>s.marketing&&s.marketing.projectId===s.project?.id?s.marketing:null;
// 다시 그리기: 글 칸에 쓰는 중이면(canApplyRemote 거짓) 그 틈을 기다린다 — 회차 고르기 칸에 초점이 있을 때는 바로 그리고, 다시 그린 뒤 그 칸에 초점을 돌려준다(리포트가 늦게 와도 — 카본 검수 11-16).
// 방이나 칸이 막 그려져 등장 움직임(유한한 Web Animations)이 도는 중이면 끝날 때까지 기다린다 — 목록 · 리포트가 곧바로 와도 움직임을 끊지 않게(최종 검수 11-16). 3초를 넘기면 기다리지 않는다.
const entering=()=>typeof main.getAnimations==='function'&&main.getAnimations({subtree:true}).some(a=>(a.playState==='running'||a.playState==='pending')&&Number.isFinite(a.effect?.getComputedTiming?.().endTime));
function marketingRedraw(m,since=Date.now()){clearTimeout(marketingRedrawTimer);if(s.marketing!==m||!s.project)return;const picking=document.activeElement?.matches?.('select[data-mk-run]')?document.activeElement.dataset.mkRun||'':'';if(picking||canApplyRemote()&&!(entering()&&Date.now()-since<3000)){if(picking)marketingFocus=picking;render({remote:true});return;}marketingRedrawTimer=setTimeout(()=>marketingRedraw(m,since),canApplyRemote()?120:500);}
function marketingOff(m){m.on=false;m.status='off';if(roomTab(s.tab)==='marketing')s.tab='overview';}
// render 머리에서 그릴 때마다 본다: 방 자료가 새로 와 값이 바뀌었으면(켜짐 ↔ 꺼짐) 이번 그리기부터 따른다 — 그리기 안에서 다시 그리지 않는다(최종 검수 11-16).
// 상태는 어느 값으로 만들었는지(wanted)를 들고 있어, 켜짐인데 목록이 404라 거둔 칸은 서버 값이 다시 바뀔 때까지 또 읽지 않는다(그리기마다 목록을 다시 부르지 않게).
// open은 칸에서 펼친 목록의 열쇠(data-mk-key)다 — 다시 그려도 그대로 연다.
function checkMarketing(){
  if(!roomCustomer())return;
  const want=projectFeatures?.marketing===true,wantUpload=projectFeatures?.salesUpload===true,any=want||wantUpload,m=marketingNow();
  if(m&&m.wanted===any&&m.wantedReports===want&&m.wantedUpload===wantUpload)return;
  if(!any){s.marketing={projectId:s.project.id,wanted:false,wantedReports:false,wantedUpload:false,on:false,status:'off',heads:[],picks:{},reports:{},open:new Set()};if(roomTab(s.tab)==='marketing')s.tab='overview';return;}
  const next={projectId:s.project.id,wanted:true,wantedReports:want,wantedUpload:wantUpload,on:true,status:want?'idle':'ready',heads:[],picks:{},reports:{},relisted:new Set(),open:new Set(),uploads:m?.uploads||[],uploadsStatus:m?.uploadsStatus||''};
  s.marketing=next;
  if(want)void loadMarketingHeads(next,{draw:false});
}
// draw: 처음 읽기(render 머리)는 그 그리기가 이미 「불러오는 중」을 그리므로 다시 그리지 않는다. 다시 불러오기 · 목록 다시 읽기는 그 자리에서 그린다.
async function loadMarketingHeads(m,{draw=true}={}){
  if(!m.wantedReports){m.status='ready';m.heads=[];if(draw)marketingRedraw(m);return;}
  m.status='loading';m.reports={};if(draw)marketingRedraw(m);
  try{
    const result=await marketingList();if(s.marketing!==m)return;
    m.heads=marketingHeads(result?.reports);m.status='ready';
    const picks={};for(const head of m.heads)if(!picks[head.kind])picks[head.kind]=m.picks[head.kind]&&m.heads.some(item=>item.kind===head.kind&&item.runId===m.picks[head.kind])?m.picks[head.kind]:head.runId;m.picks=picks;
  }catch(error){if(s.marketing!==m)return;if(error?.status===404){if(m.wantedUpload){m.heads=[];m.status='ready';}else marketingOff(m);}else m.status='error';}
  marketingRedraw(m);if(roomTab(s.tab)==='marketing')loadMarketingReports(m);
}
function loadMarketingReports(m=marketingNow()){
  if(!m||m.on!==true||m.status!=='ready')return;
  for(const [kind,run] of Object.entries(m.picks)){
    // 한 번 부른 것(못 불러온 것 포함)은 다시 그릴 때 또 부르지 않는다 — 다시 부르기는 「다시 불러오기」를 눌렀을 때만(그 자리에서 실패 칸을 지운다).
    const key=kind+'\u0001'+run;if(m.reports[key])continue;
    m.reports[key]={status:'loading'};
    // 계약의 답은 Report 한 건 그대로다. 서버가 { report }로 감싸 보내도 같은 것으로 읽는다.
    marketingReport(kind,run).then(result=>{const report=result&&!result.kind&&result.report&&typeof result.report==='object'?result.report:result;m.reports[key]=report?.kind===kind&&report?.runId===run?{status:'ready',report}:{status:'missing'};},error=>{
      // 404: 직원이 그 리포트(마지막 리포트일 수도)를 지웠을 수 있다 — 그 회차마다 한 번만 목록을 다시 읽고(남은 회차 · 빈 상태로 바뀐다), 다시 읽은 뒤에도 404면 「찾지 못함」.
      if(error?.status===404&&s.marketing===m){if(!m.relisted.has(key)){m.relisted.add(key);if(m.status!=='loading')void loadMarketingHeads(m);return;}m.reports[key]={status:'missing'};return;}
      m.reports[key]={status:'error'};}).then(()=>marketingRedraw(m));
  }
}
// 칸을 열 때 화면 모듈을 한 번만 받는다. 못 받으면 칸에 「다시 불러오기」를 두고 그 단추를 누를 때만 다시 받는다(실패 뒤 그리기마다 또 받지 않게 — 카본 검수 11-16).
// 리포트는 거의 다 서버 글(결론 문장 · 질문 · 광고 본문 · 경쟁사 이름)이라 화면 원문 조각에 없는 음절이 많다. 명조 ui 조각이 한글 음절 칸을
// 통째로 덮어 크롬이 명조 나머지 조각을 저절로 받지 않고 다른 글꼴로 그렸다(11-16 실측 — 결론 제목이 고딕으로 섰다). 그래서 칸을 처음 열 때
// 두 글꼴의 나머지 조각을 한 번 받는다. 데이터 절약 · 끊긴 동안은 받지 않는다(글쓰기 칸 focusin과 같은 조건, 언어와는 상관없다 — 리포트 글은 한국어다).
let marketingFontsAsked=false;
function marketingFonts(){if(marketingFontsAsked||leanData()||!navigator.onLine||!document.fonts)return;marketingFontsAsked=true;for(const face of document.fonts)if(['SYNK Sans','Noto Serif KR'].includes(face.family.replace(/["']/g,''))&&face.status==='unloaded')face.load().catch(()=>{});}
function loadMarketingView(){
  if(s.marketingView||marketingViewLoading||s.marketingViewFailed||!roomCustomer()||roomTab(s.tab)!=='marketing'||marketingNow()?.on!==true)return;
  marketingFonts();
  marketingViewLoading=import('./marketing-view.mjs').then(module=>{s.marketingView=module.marketingScreen;s.marketingViewFailed=false;},()=>{s.marketingViewFailed=true;}).then(()=>{marketingViewLoading=null;const m=marketingNow();if(m)marketingRedraw(m);});
}
function loadMarketingUploads(m){
  if(!m||!m.wantedUpload||m.uploadsStatus||demo||!roomCustomer())return;
  m.uploadsStatus='loading';
  request('/pulse/api/sales-uploads').then(result=>{if(s.marketing!==m)return;m.uploads=Array.isArray(result?.uploads)?result.uploads:[];m.uploadsStatus='ready';marketingRedraw(m);},()=>{if(s.marketing===m){m.uploadsStatus='error';marketingRedraw(m);}});
}
function mountMarketing(){
  const m=marketingNow();if(!m)return;
  if(roomTab(s.tab)==='marketing'){loadMarketingReports(m);loadMarketingUploads(m);if(marketingFocus){const select=main.querySelector(`select[data-mk-run="${CSS.escape(marketingFocus)}"]`);marketingFocus='';select?.focus({preventScroll:true});}}
}
main.addEventListener('toggle',event=>{
  const node=event.target,m=marketingNow();if(!m||!node?.matches?.('details[data-mk-key]'))return;
  const key=node.dataset.mkKey;(m.open||=new Set());if(node.open)m.open.add(key);else m.open.delete(key);
},true);
main.addEventListener('change',event=>{
  const select=event.target?.closest?.('select[data-mk-run]'),m=marketingNow();if(!select||!m)return;
  const kind=select.dataset.mkRun,run=select.value;if(!m.heads.some(head=>head.kind===kind&&head.runId===run))return;
  m.picks={...m.picks,[kind]:run};marketingFocus=kind;loadMarketingReports(m);render({remote:true});
});
// 고객 10초 판매 통계 파일(CSV · TSV · PNG · JPG) 올리기(2026-12-07).
main.addEventListener('change',async event=>{
  const input=event.target?.closest?.('[data-mk-upload]'),m=marketingNow();if(!input||!m||!m.wantedUpload||!roomCustomer()||demo)return;
  const file=input.files?.[0];input.value='';if(!file||m.uploading||busy)return;
  const lower=String(file.name||'').toLowerCase();
  const isImage=['image/png','image/jpeg'].includes(file.type)||/\.(png|jpe?g)$/.test(lower);
  const isText=['text/csv','text/tab-separated-values','text/plain','application/vnd.ms-excel','application/csv'].includes(file.type)||/\.(csv|tsv|txt)$/.test(lower);
  if(!isImage&&!isText){notice(t('판매 통계 파일(CSV, TSV)이나 화면 캡처(PNG, JPG)만 올릴 수 있어요.'));return;}
  if(isImage&&file.size>10*1024*1024){notice(t('화면 캡처는 10MB까지 올릴 수 있어요.'));return;}
  if(!isImage&&file.size>512*1024){notice(t('통계 파일은 512KB까지 올릴 수 있어요.'));return;}
  const contentType=isImage?(file.type==='image/png'||lower.endsWith('.png')?'image/png':'image/jpeg'):(lower.endsWith('.tsv')?'text/tab-separated-values':'text/csv');
  m.uploading=true;render({remote:true});
  try{
    const result=await request('/pulse/api/sales-upload',{...options(),file,headers:{'Content-Type':contentType,'X-File-Name':encodeURIComponent(file.name)}});
    if(s.marketing!==m)return;
    m.uploads=Array.isArray(result?.uploads)?result.uploads:(result?.upload?[result.upload,...(m.uploads||[])]:m.uploads||[]);
    m.uploadsStatus='ready';
    notice(t('판매 통계 파일을 올렸어요. 담당자가 확인해 결과표에 반영해 드려요.'));
  }catch(error){
    if(error?.status===401||error?.status===403){connectionExpired();return;}
    notice(error?.message||t('올리지 못했어요. 다시 시도해 주세요.'));
  }finally{
    if(s.marketing===m){m.uploading=false;render({remote:true});}
  }
});
// 고치기 칸의 「고른 그림」 줄은 지금 고른 칸 값(초안 포함)으로 그린다 — 저장 전에 고르거나 올린 그림도 바로 보이게(카본 A2). 다시 그린 뒤(restore)와 칸을 바꿀 때 부른다.
function syncRosterShots(scope=document){
  if(s.mode!=='staff'||!s.roster||typeof s.rosterSrc!=='function')return;
  for(const form of scope.querySelectorAll?.('form[data-form="people-entry"]')||[]){
    const picked=['image','sample0','sample1','sample2'].map(name=>form.elements[name]?.value||'').filter(Boolean);
    let row=form.querySelector('.ppl-shots-now');
    if(!picked.length){row?.remove();continue;}
    if(!row){row=document.createElement('div');row.className='ppl-shots-now';row.setAttribute('aria-label','고른 그림');form.querySelector('.ppl-edit-grid')?.append(row);} // i18n-skip
    row.replaceChildren(...picked.map(src=>{const img=document.createElement('img');img.src=s.rosterSrc(src);img.alt='';img.loading='lazy';img.decoding='async';return img;}));
  }
}
main.addEventListener('change',event=>{const select=event.target;if(select?.matches?.('form[data-form="people-entry"] select')&&/^(image|sample[0-2])$/.test(select.name))syncRosterShots(select.form.parentElement||document);});
// desk 값 안내 금액: 쉼표 · 칸 · 끝의 「원」을 빼고 「천 · 만 · 억」을 읽는다(채널 명단 숫자 칸과 같은 규칙). 못 읽으면 NaN. // i18n-skip
const wonAmount=raw=>{const text=String(raw??'').replace(/[,\s]/g,'').replace(/원$/,''),m=/^(\d+(?:\.\d+)?)(천|만|억)?$/.exec(text);return m?Math.round(Number(m[1])*({'':1,'천':1e3,'만':1e4,'억':1e8}[m[2]||''])):NaN;}; // i18n-skip
// 채널 명단 그림 올리기(조각 ③ · 11-23, 직원 화면): 고치기 칸의 파일 칸을 고르면 바로 올리고, 빈 그림 칸(대표 → 장면 1~3)에 넣는다. 명단에는 「저장」을 눌러야 남는다. // i18n-skip
main.addEventListener('change',async event=>{
  const input=event.target?.closest?.('[data-ppl-upload]');if(!input||s.mode!=='staff'||!s.roster)return;
  const file=input.files?.[0],form=input.form,forget=()=>{input.value='';const entry=form?drafts.get(draftKey(form)):null;if(entry)delete entry.values.upload;};
  if(!file)return;
  if(!['image/png','image/jpeg'].includes(file.type)){forget();notice('PNG · JPEG 그림만 올릴 수 있어요.');return;} // i18n-skip
  if(file.size>2*1024*1024){forget();notice('그림은 한 장에 2MB까지 올릴 수 있어요.');return;} // i18n-skip
  if(busy){forget();return;}
  setBusy(true);
  try{
    const result=await request('/api/pulse-people/media',{...options(),file,headers:{'Content-Type':file.type,'X-File-Name':encodeURIComponent(file.name)}});
    if(!s.roster)return;
    s.roster.uploads=[{ref:result.ref,url:result.url,at:new Date().toISOString()},...(s.roster.uploads||[])];
    const slot=['image','sample0','sample1','sample2'].map(name=>form?.elements[name]).find(select=>select&&!select.value);
    if(slot){slot.append(new Option('',result.ref));slot.value=result.ref;slot.dispatchEvent(new Event('change',{bubbles:true}));}
    forget();render();
    notice(slot?'그림을 올려 빈 그림 칸에 넣었어요. 「저장」을 눌러야 명단에 남아요.':'그림을 올렸어요. 그림 칸에서 골라 주세요.'); // i18n-skip
  }catch(error){forget();notice(error.message);}finally{setBusy(false);}
});
main.addEventListener('click',event=>{
  const jump=event.target?.closest?.('[data-mk-jump]');
  // 「맨 위로」(칸 끝, 11-18)는 칸 머리가 아니라 문서 맨 위로 — 휴대폰은 앱 머리가 흐름 안에 있어 단계 줄까지 보여야 한다.
  // 뛴 뒤에는 간 곳의 제목(맨 위로면 칸 머리)으로 초점을 옮긴다 — 다음 Tab이 그 리포트 안에서 이어진다(최종 검수 11-18).
  if(jump){event.preventDefault();const behavior=window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches?'auto':'smooth';const kind=jump.dataset.mkJump;const target=main.querySelector(kind==='top'?'#mk-top':`#mk-${CSS.escape(kind)}`);if(kind==='top')window.scrollTo({top:0,behavior});else target?.scrollIntoView({block:'start',behavior});const focus=kind==='top'?target:target?.querySelector('h1,h2');if(focus){if(!focus.hasAttribute('tabindex'))focus.setAttribute('tabindex','-1');focus.focus({preventScroll:true});}return;}
  const retry=event.target?.closest?.('[data-mk-do="retry"]'),m=marketingNow();if(!retry||!m)return;
  event.preventDefault();
  if(s.marketingViewFailed&&!s.marketingView){s.marketingViewFailed=false;render();return;}
  if(m.status==='error'){m.uploadsStatus='';void loadMarketingHeads(m);return;}
  if(m.uploadsStatus==='error'){m.uploadsStatus='';loadMarketingUploads(m);}
  for(const [key,entry] of Object.entries(m.reports))if(entry.status==='error')delete m.reports[key];
  loadMarketingReports(m);render({remote:true});
});
// 내부 확인 화면은 직원이 그 탭을 열 때만 불러온다(손님 묶음에 넣지 않는다). 직원 화면이라 번역하지 않는다.
let deskLoading=null;
let deskWords=null; // 작업실 화면이 쓰는 이름(컷 단추 · 선물 이름)은 그 모듈 한 곳에만 둔다
function loadDesk(){if(s.mode!=='staff'||s.tab!=='desk'||s.deskView||deskLoading)return;deskLoading=import('./desk-view.mjs').then(module=>{s.deskView=module.deskView;deskWords=module;deskLoading=null;render();}).catch(()=>{deskLoading=null;notice('내부 확인 화면을 불러오지 못했어요. 새로 고쳐 주세요.');});} // i18n-skip
// i18n-skip-start
// ── 담당자 「결과」 칸(11-30, 시안 가 「영상 한 편 한 장」) ── 설계: docs/디자인/PULSE결과화면_20261128/설계.md 6절.
// 자료는 직원 목록(GET …/marketing)의 links · sales를 프로젝트마다 한 번 읽어 s.salesDesk에 둔다. 칸 값(draft)은 영상 · 회차마다 메모리에만 둔다.
// 숫자를 적을 때는 맞춰 보기 · 미리 보기 · 올리기 자리만 다시 그려 칸의 초점을 지킨다(원격 다시 그리기는 칸에 초점이 있으면 기다린다 — canApplyRemote).
// 화면 모듈은 의뢰 확인 칸과 같은 desk-view.mjs다(직원 화면에서만 받는다).
let resultsModuleLoading=null,resultsModule=null;
function loadResultsModule(){
  if(resultsModule)return Promise.resolve(resultsModule);
  return resultsModuleLoading||=import('./desk-view.mjs').then(module=>{resultsModule=module;s.resultsView=module.resultsDeskView;resultsModuleLoading=null;return module;},error=>{resultsModuleLoading=null;throw error;});
}
const blankLinkFilm=()=>({title:'',source:'',postedAt:null,places:[{name:'',medium:''}]});
// 영상이 없는 묶음(처음이거나 영상 0편으로 저장한 뒤)은 주소 고치기 판으로 그린다. 그 판이 고칠 묶음을 늘 갖게 한다(최종 검수 11-30 F1).
function ensureLinksDraft(d){if(d.status==='ready'&&!d.links?.films?.length&&!d.linksDraft)d.linksDraft=d.links?{...structuredClone(d.links),films:[blankLinkFilm()]}:{store:{name:s.project?.customerName||'',url:''},films:[blankLinkFilm()]};}
function loadResults(){
  if(s.mode!=='staff'||s.tab!=='results'||!s.project)return;
  if(!s.resultsView&&!resultsModuleLoading)loadResultsModule().then(()=>render(),()=>notice('결과 칸을 불러오지 못했어요. 새로 고쳐 주세요.'));
  if(s.salesDesk?.projectId===s.project.id){ensureLinksDraft(s.salesDesk);return;}
  s.salesDesk={projectId:s.project.id,status:'loading',links:null,linksBroken:false,sales:[],uploads:[],film:0,run:'',drafts:{},draft:null,runs:[],editing:false,linksDraft:null,copied:'',sentRun:'',sentText:'',sending:false,saving:false,sendError:'',linksError:''};
  void fetchResults(s.salesDesk);
}
// quiet: 준비된 칸을 「불러오고 있어요」로 접지 않고 그대로 둔 채 새로 읽는다(다시 불러오기 — 검수 후속 FA1). 늦게 온 앞 답은 버린다.
// 이 답을 칸에 실었으면 true, 버렸으면 false다. 버린 답 뒤에는 초점과 알림을 건드리지 않는다(카본 검수 11-30 A4).
async function fetchResults(d,{quiet=false}={}){
  if(!quiet||d.status!=='ready')d.status='loading';
  const ticket=d.ticket=(d.ticket||0)+1,fresh=()=>s.salesDesk===d&&d.ticket===ticket;let held=null;
  try{
    const [result]=await Promise.all([request(staffPath('/marketing'),options()),loadResultsModule()]);
    if(!fresh())return false;
    held=heldResultsField(d);
    const picked=d.links?.films?.[d.film]?.source||'',formShown=d.editing||!d.links?.films?.length;
    d.links=result?.links||null;d.linksBroken=!!result?.linksBroken;d.linksRevision=Number.isSafeInteger(result?.linksRevision)?result.linksRevision:null;d.sales=Array.isArray(result?.sales)?result.sales:[];d.uploads=Array.isArray(result?.uploads)?result.uploads:[];d.status='ready';d.error='';
    // 조용히 다시 읽을 때 쓰던 주소 칸이 화면에 있었으면(고치는 중이거나 영상이 없는 묶음의 칸) 덮는다고 알린다. 누른 단추가 아니라 칸이 있었는지로 본다 —
    // 오류 화면을 거쳐 되살아나도 알린다(최종 검수 11-30 P2-1 · 다시 FA2).
    if(quiet&&formShown&&d.linksDraft)d.linksReloaded=true;
    keepPickedFilm(d,picked);
    ensureLinksDraft(d);
    remapNewDrafts(d);
    syncResultsDraft(d);
  }catch(error){
    if(!fresh())return false;
    if(error?.status===401||error?.status===403){connectionExpired();return false;}
    d.status='error';d.error=error?.message||'결과 자료를 불러오지 못했어요.';
  }
  if(s.salesDesk===d&&s.tab==='results')renderResultsKeepingField(d,held);
  return true;
}
// 결과 칸의 입력 칸에 적던 중이면 다시 그린 뒤 같은 칸에 초점과 커서를 되돌린다. 공용 render의 초점 찾기는 단추와 링크만 알아,
// 그대로 두면 적던 칸의 초점이 문서 몸으로 떨어진다(최종 검수 11-30 다시 FA1). 체크 칸과 회차 고르기도 잡는다(다시 -c FA2).
const RD_FIELDS=['data-rd-n','data-rd-v','data-rd-l','data-rd-ref','data-rd-run'];
// 결과 칸의 입력 칸에 초점이 있는가 — 다시 읽기 · 올리기 뒤에 초점을 단추나 상태 줄로 옮기지 않을 때 본다.
const typingInResults=()=>{const node=document.activeElement;return !!node?.matches?.('input,textarea,select')&&!!main.querySelector('.rd')?.contains(node);};
// 새 답을 싣기 전에 잡는다. 숫자 칸의 열쇠는 줄 번호라 회차(runKey)와 그 줄의 자리 이름을 함께 잡는다(다시 -c FA1).
function heldResultsField(d){
  const node=document.activeElement;if(!node||!main.querySelector('.rd')?.contains(node)||!node.matches?.('input,textarea,select'))return null;
  const attr=RD_FIELDS.find(name=>node.hasAttribute(name));if(!attr)return null;
  const value=node.getAttribute(attr)||'',[part,row,col]=value.split('.');
  return {attr,value,runKey:d.runKey,place:attr==='data-rd-n'&&part==='rows'?{name:d.draft?.names?.[Number(row)],col}:null,
    start:typeof node.selectionStart==='number'?node.selectionStart:null,end:typeof node.selectionEnd==='number'?node.selectionEnd:null};
}
// 주소 칸(data-rd-l)은 쓰던 주소 묶음 그대로 다시 그리므로 같은 열쇠가 같은 칸이다. 나머지는 같은 회차일 때만, 숫자 줄은 같은 이름의 자리 줄로 되돌린다.
// 영상 · 회차가 바뀌었거나 그 자리가 없으면 되돌리지 않는다 — 이어 치는 숫자가 다른 자리 줄에 들어가지 않게.
function renderResultsKeepingField(d,held){
  render({remote:true});
  if(!held||held.attr!=='data-rd-l'&&held.runKey!==d.runKey)return;
  let value=held.value;
  if(held.place){const i=d.draft?.names?.indexOf(held.place.name)??-1;if(!held.place.name||i<0)return;value=`rows.${i}.${held.place.col}`;}
  const again=main.querySelector(`.rd [${held.attr}="${CSS.escape(value)}"]`);if(!again||again.disabled)return;
  again.focus({preventScroll:true});if(held.start!=null)try{again.setSelectionRange(held.start,held.end);}catch{}
}
// 다시 읽은 묶음에서 고른 영상을 이름표로 다시 찾는다. 다른 창이 영상 차례를 바꾸거나 앞 영상을 빼도 같은 영상에 머문다.
// 그 영상이 묶음에서 빠졌으면 첫 영상으로 가며 알린다(최종 검수 11-30 P3).
function keepPickedFilm(d,source){
  if(!source||!d.links?.films?.length)return;
  const i=d.links.films.findIndex(film=>film.source===source);if(i===d.film)return;
  if(i>=0){d.film=i;return;}
  d.film=0;d.run='';notice('고른 영상이 주소 묶음에서 빠져 첫 영상을 보여요.');
}
// 고른 영상과 회차의 칸 값을 맞춘다: 지난 회차는 올린 숫자로, 새 회차는 그 영상의 자리 이름과 빈 칸으로 시작한다.
function syncResultsDraft(d){
  const m=resultsModule;if(!m||!d.links?.films?.length){d.draft=null;d.runs=[];return;}
  if(!(d.film>=0&&d.film<d.links.films.length))d.film=0;
  const film=d.links.films[d.film],to=report=>{const ms=Date.parse(report?.measuredAt?.to);if(!Number.isFinite(ms))return '';const k=new Date(ms+9*36e5);return `${k.getUTCMonth()+1}월 ${k.getUTCDate()}일까지`;};
  d.runs=d.sales.filter(item=>item?.report?.film?.source===film.source).map(item=>({runId:item.runId,label:[item.report.title,to(item.report)].filter(Boolean).join(' · ')}));
  if(d.run&&!d.runs.some(run=>run.runId===d.run))d.run='';
  d.runKey=film.source+'|'+(d.run||'new');
  if(!d.drafts[d.runKey]){const saved=d.run?d.sales.find(item=>item.runId===d.run)?.report:null;d.drafts[d.runKey]=saved?m.salesDraftOf(saved):m.newSalesDraft(film);}
  d.draft=d.drafts[d.runKey];
}
// 새로 읽은 묶음에서 자리가 바뀐 영상의 새 회차 칸을 새 자리로 다시 짓는다(검수 후속 FA2). 셈은 화면 모듈의 remapSalesDrafts가 하고 시험이 값으로 본다(최종 검수 11-30 P2-3).
function remapNewDrafts(d){
  if(d.links&&resultsModule)d.drafts=resultsModule.remapSalesDrafts(d.drafts,d.links);
}
// 다시 그린 뒤 초점을 둘 곳을 고른다. 공용 render의 초점 찾기는 이 칸의 data-rd-* 표시를 몰라 초점이 문서 몸으로 떨어진다(카본 검수 11-30).
// selector는 하나이거나 차례로 찾을 여럿이다. 처음 찾은 켜진 자리에 초점을 둔다(주소가 없는 프로젝트에는 올리기 자리가 없다 — 카본 검수 11-30 A3).
function renderResults(selector,{remote=false}={}){render({remote});const node=[].concat(selector||[]).map(item=>main.querySelector(item)).find(item=>item&&!item.disabled);node?.focus();}
const resultsHere=()=>{const d=s.salesDesk;return s.mode==='staff'&&s.tab==='results'&&d&&s.project&&d.projectId===s.project.id?d:null;};
function patchResults(d){
  const m=resultsModule,box=main.querySelector('.rd');if(!m||!box||!d.draft)return;
  const film=d.links.films[d.film],check=m.salesChecks(d.draft,film),put=(selector,html)=>{const node=box.querySelector(selector);if(node)node.innerHTML=html;};
  put('[data-rd-checks]',m.rdChecksHtml(check));put('[data-rd-preview]',m.rdPreviewHtml(d.draft));
  put('[data-rd-send]',`${m.rdSendErrorHtml(d.sendError)}${m.rdSendHtml({...d,canEdit:s.canEdit},check)}`);
  const ref=box.querySelector('[data-rd-ref-period]');if(ref)ref.textContent=m.rdRefPeriodText(d.draft,film);
  const head=box.querySelector('#rd-num-h');if(head)head.textContent=/^\d{4}-\d{2}-\d{2}$/.test(d.draft.to)?`${Number(d.draft.to.slice(5,7))}월 숫자 옮기기`:'숫자 옮기기';
}
// 전용 주소 칸의 길: store.name · films.0.title · films.0.places.1.medium. 올린 날을 비우면 null이다.
function setLinkField(draft,path,value){
  const keys=path.split('.');let node=draft;for(const key of keys.slice(0,-1)){node=node?.[/^\d+$/.test(key)?Number(key):key];if(!node)return;}
  const last=keys.at(-1);node[last]=last==='postedAt'?(value||null):value;
}
async function saveResultsLinks(d){
  if(d.saving||!d.linksDraft)return;
  // base: 고치기 시작한 판. 그사이 다른 창이 저장했으면 서버가 409로 막는다(쓰던 칸은 그대로 두고 알린다).
  const draft=d.linksDraft,body={base:d.linksRevision??null,store:{name:String(draft.store.name||'').trim(),url:String(draft.store.url||'').trim()},films:draft.films.map(film=>({title:String(film.title||'').trim(),source:String(film.source||'').trim(),postedAt:film.postedAt||null,places:film.places.map(place=>({name:String(place.name||'').trim(),medium:String(place.medium||'').trim()})),...(film.sentOn?{sentOn:film.sentOn}:{})}))};
  d.saving=true;d.linksError='';render();let saved=false;
  try{
    const result=await request(staffPath('/marketing/links'),{...options(),body});if(s.salesDesk!==d)return;
    d.links=result.links;d.linksRevision=Number.isSafeInteger(result.links.revision)?result.links.revision:null;d.linksBroken=false;d.editing=false;d.linksDraft=null;ensureLinksDraft(d);
    // 자리가 바뀐 영상의 새 회차 칸은 새 자리로 다시 짓는다(이름이 같은 자리의 숫자는 옮긴다. 지난 회차 칸은 올린 숫자 그대로다).
    d.linksConflict=false;d.linksReloaded=false;remapNewDrafts(d);
    syncResultsDraft(d);notice('전용 주소를 저장했어요.');saved=true;
  }catch(error){if(s.salesDesk!==d)return;if(error?.status===401||error?.status===403){connectionExpired();return;}d.linksError=error?.message||'저장하지 못했어요.';d.linksConflict=error?.status===409&&error?.code==='SYNK_PULSE_LINKS_STALE';}
  finally{d.saving=false;}
  if(s.salesDesk===d)renderResults(saved?'.rd [data-rd-do="edit-links"]':'.rd [data-rd-do="save-links"]');
}
async function sendResults(d){
  const m=resultsModule;if(!m||!d.draft||d.sending)return;
  const film=d.links.films[d.film],check=m.salesChecks(d.draft,film);if(!check.ok)return;
  const report=m.salesReportOf(d.links,film,d.draft),draft=d.draft,fromKey=d.runKey;
  // 누른 단추가 「올리는 중」으로 바뀌어도 초점이 문서 몸으로 떨어지지 않게 올리기 자리에 둔다. 끝나면 상태 줄이나 다시 열린 단추로 옮긴다(최종 검수 11-30 F6).
  const box=()=>main.querySelector('.rd [data-rd-send]'),held=!!box()?.contains(document.activeElement);
  d.sending=true;d.sendError='';patchResults(d);if(held)box()?.focus({preventScroll:true});
  try{
    const result=await request(staffPath('/marketing/report'),{...options(),body:{report}});if(s.salesDesk!==d)return;
    const at=new Date(Date.now()+9*36e5),when=`${at.getUTCMonth()+1}월 ${at.getUTCDate()}일 ${String(at.getUTCHours()).padStart(2,'0')}:${String(at.getUTCMinutes()).padStart(2,'0')}`;
    // 올린 회차를 그대로 이어서 고친다. 손님에게 보이는지는 서버가 알려 준 스위치 값(visible)으로 말한다.
    // 고치던 칸(새 회차, 또는 끝날을 다른 달로 옮긴 지난 회차)은 비운다. 그 회차를 다시 고르면 올린 숫자에서 새로 시작한다(카본 검수 11-30).
    // 회차 열쇠(runKey)도 올린 회차로 함께 바꾼다. 이어지는 다시 읽기가 같은 칸을 같은 회차로 알아보고 적던 칸의 초점을 되돌린다(최종 검수 11-30 다시 -d FA1).
    const key=film.source+'|'+report.runId;if(fromKey!==key)delete d.drafts[fromKey];d.drafts[key]=draft;d.run=report.runId;d.runKey=key;d.sentRun=key;
    d.sentText=result?.visible?`${when}에 손님 화면에 올렸어요.`:`${when}에 올렸어요. 마케팅 성과 칸 스위치가 꺼져 있어 손님에게는 아직 보이지 않아요.`;
    notice(result?.replaced?'같은 달 결과를 고친 숫자로 덮었어요.':'판매 결과를 올렸어요.');
    // 답을 기다리는 사이 숫자 칸으로 옮겨 이어 적고 있으면(다시 그린 뒤 그 칸으로 되돌려 둔다) 「올렸어요」 줄로 옮기지 않는다(최종 검수 11-30 다시 -d FA1).
    d.sending=false;await fetchResults(d);if(held&&resultsHere()===d&&!typingInResults())(main.querySelector('.rd .rd-sent')||box())?.focus({preventScroll:true});return;
  }catch(error){if(s.salesDesk!==d)return;if(error?.status===401||error?.status===403){connectionExpired();return;}d.sendError=error?.message||'올리지 못했어요.';}
  d.sending=false;if(s.salesDesk===d){patchResults(d);if(held)main.querySelector('.rd [data-rd-do="send"]')?.focus({preventScroll:true});}
}
main.addEventListener('click',event=>{
  const button=event.target.closest?.('[data-rd-do]'),d=resultsHere();if(!button||!d||button.disabled)return;
  const act=button.dataset.rdDo,i=Number(button.dataset.i),j=Number(button.dataset.j),edit=d.linksDraft;
  // 다시 불러오기: 주소 묶음과 지난 결과만 새로 읽는다. 쓰던 숫자 칸(d.drafts)과 고치던 주소(d.linksDraft)는 그대로 둔다.
  // 다시 불러오기: 칸을 접지 않고 묶음과 지난 결과만 새로 읽는다. 쓰던 숫자 칸(d.drafts)과 고치던 주소(d.linksDraft)는 그대로 두고,
  // 다 읽으면 누른 자리(올리기 자리, 주소 칸이면 저장 단추)로 초점을 돌린다(검수 후속 FA1 · F4). 고치던 주소가 있으면 덮는다고 알린다.
  if(act==='reload'){
    // 오류 화면에서 누르면 칸이 없으니 「불러오고 있어요」로 다시 그린다. 다 읽은 뒤 주소가 없는 프로젝트면 주소 칸의 첫 자리로 간다(카본 검수 11-30 A3).
    const fromLinks=button.dataset.key==='links',wasReady=d.status==='ready';d.sendError='';if(fromLinks){d.linksError='';d.linksConflict=false;}
    // 답이 오는 사이 칸에 이어 적고 있었으면 초점을 옮기지 않는다. fetchResults가 다시 그린 뒤 그 칸에 초점과 커서를 되돌려 둔다(renderResultsKeepingField — 최종 검수 11-30 P2-2 · 다시 FA1, 다음 Enter가 저장을 누르지 않게).
    void fetchResults(d,{quiet:true}).then(applied=>{if(!applied||resultsHere()!==d||typingInResults())return;renderResults(d.status!=='ready'?'.rd [data-rd-do="reload"]':fromLinks?'.rd [data-rd-do="save-links"]':['.rd [data-rd-send]','.rd [data-rd-l]']);});
    if(!wasReady)render();else if(fromLinks)renderResults('.rd [data-rd-do="save-links"]');else patchResults(d);return;
  }
  if(act==='film'){
    if(i===d.film)return;
    // 젤리 알약을 먼저 옮기고(움직임 줄이기면 바로), 옮긴 뒤 칸을 그 영상으로 다시 그린다.
    const jelly=button.closest('.rd-jelly'),calm=window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;if(jelly)jelly.dataset.i=String(i);
    setTimeout(()=>{if(resultsHere()!==d)return;d.film=i;d.run='';d.copied='';d.sendError='';syncResultsDraft(d);renderResults(`.rd [data-rd-do="film"][data-i="${i}"]`);},calm?0:240);return;
  }
  if(act==='copy'){const url=button.dataset.url,key=button.dataset.key;Promise.resolve().then(()=>{if(!navigator.clipboard?.writeText)throw new Error('no clipboard');return navigator.clipboard.writeText(url);}).then(()=>{d.copied=key;renderResults(`.rd [data-rd-do="copy"][data-key="${CSS.escape(key)}"]`,{remote:true});},()=>notice('복사하지 못했어요. 주소 글을 길게 눌러 복사해 주세요.'));return;}
  if(act==='edit-links'){d.editing=true;d.linksError='';d.linksReloaded=false;d.linksDraft=structuredClone(d.links||{store:{name:'',url:''},films:[]});if(!d.linksDraft.films.length)d.linksDraft.films.push(blankLinkFilm());renderResults('.rd [data-rd-l="store.name"]');return;}
  // 돌아갈 영상이 없으면(저장된 묶음에 영상이 없으면) 그만두지 않는다 — 화면에 그만두기도 없다(카본 검수 11-30).
  if(act==='cancel-links'){if(!d.links?.films?.length)return;d.editing=false;d.linksError='';d.linksReloaded=false;d.linksDraft=null;renderResults('.rd [data-rd-do="edit-links"]');return;}
  if(!edit&&['add-film','drop-film','add-place','drop-place'].includes(act))return;
  if(act==='add-film'){edit.films.push(blankLinkFilm());renderResults(`.rd [data-rd-l="films.${edit.films.length-1}.title"]`);return;}
  if(act==='drop-film'){edit.films.splice(i,1);renderResults('.rd [data-rd-do="add-film"]');return;}
  if(act==='add-place'){const film=edit.films[i];if(!film)return;film.places.push({name:'',medium:''});renderResults(`.rd [data-rd-l="films.${i}.places.${film.places.length-1}.name"]`);return;}
  if(act==='drop-place'){edit.films[i]?.places.splice(j,1);renderResults(`.rd [data-rd-do="add-place"][data-i="${i}"]`);return;}
  if(act==='save-links'){void saveResultsLinks(d);return;}
  if(act==='apply-upload'){
    const up=(d.uploads||[]).find(item=>item.id===button.dataset.id),film=d.links?.films?.[d.film];
    if(!up||!film||!d.draft)return;
    const snapFilm=d.film,snapRunKey=d.runKey,snapDraft=d.draft;
    const applyNow=()=>loadStaffHelpers().then(h=>{
      if(resultsHere()!==d||d.film!==snapFilm||d.runKey!==snapRunKey||d.draft!==snapDraft)return;
      const next=h.applySalesUploadToDraft(snapDraft,up,film);
      if(!next){notice('이 파일에서 선택한 영상의 숫자를 자동으로 읽지 못했어요.');return;}
      d.drafts[snapRunKey]=next;d.draft=next;if(d.sentRun===snapRunKey)d.sentRun='';d.sendError='';
      render();patchResults(d);notice('손님이 올린 CSV 숫자를 표에 채웠어요. 파일의 기간이 이 달과 맞는지와 아래 맞춰 보기를 확인해 주세요.');
    },()=>notice('도구를 불러오지 못했어요. 새로 고쳐 주세요.'));
    if(!up.parsedDraft?.matchedFilm){
      confirmAction=async()=>{closeDialog();await applyNow();};
      openDialog('confirm',{title:`「${film.title}」 표에 이 CSV를 채울까요?`,text:'이 파일에는 영상 구분값(nt_source)이 없어 어느 영상의 통계인지 자동으로 확정할 수 없어요. 선택한 영상과 파일의 기간이 이 달과 맞을 때만 채워 주세요.',button:'표에 채우기'});
      return;
    }
    void applyNow();
    return;
  }
  if(act==='upload-status'){
    if(busy||loading)return;
    const uploadId=button.dataset.id||'',status=button.dataset.status||'';
    if(!uploadId||!['applied','dismissed','pending'].includes(status))return;
    const cur=(d.uploads||[]).find(item=>item.id===uploadId);
    setBusy(true);
    void request(staffPath('/marketing/upload-status'),{...options(),body:{uploadId,status,expectedStatus:cur?.status||'pending',...(cur?.linksTag?{expectedLinksTag:cur.linksTag}:{})}}).then(result=>{
      if(resultsHere()!==d)return;
      d.uploads=(d.uploads||[]).map(item=>item.id===uploadId?(result?.upload||{...item,status}):item);
      render();notice(status==='applied'?'반영 완료로 표시했어요.':status==='pending'?'대기 중으로 되돌렸어요.':'제외로 표시했어요.');
    },error=>{if(error?.status===401||error?.status===403)connectionExpired();else notice(error.message);}).finally(()=>setBusy(false));
    return;
  }
  if(act==='send')void sendResults(d);
});
main.addEventListener('input',event=>{
  const field=event.target,d=resultsHere();if(!d||!field?.closest?.('.rd'))return;
  if(field.dataset.rdL!==undefined){if(d.linksDraft)setLinkField(d.linksDraft,field.dataset.rdL,field.value);return;}
  if(!d.draft)return;
  if(field.dataset.rdN){const [part,a,b]=field.dataset.rdN.split('.');if(part==='total')d.draft.total[Number(a)]=field.value;else if(d.draft.rows[Number(a)])d.draft.rows[Number(a)][Number(b)]=field.value;}
  else if(['from','to','checked','before','after'].includes(field.dataset.rdV))d.draft[field.dataset.rdV]=field.value;
  else return;
  // 올린 뒤 숫자를 고치면 「올렸어요」가 풀리고 「고친 숫자로 올리기」로 돌아간다.
  if(d.sentRun===d.runKey)d.sentRun='';d.sendError='';
  patchResults(d);
});
main.addEventListener('change',event=>{
  const field=event.target,d=resultsHere();if(!d||!field?.closest?.('.rd'))return;
  if(field.matches('[data-rd-ref]')&&d.draft){d.draft.withRef=field.checked;for(const input of main.querySelectorAll('.rd [data-rd-v="before"],.rd [data-rd-v="after"]'))input.disabled=!field.checked;if(d.sentRun===d.runKey)d.sentRun='';patchResults(d);return;}
  if(field.matches('select[data-rd-run]')){d.run=field.value;d.sendError='';syncResultsDraft(d);render();main.querySelector('select[data-rd-run]')?.focus({preventScroll:true});}
});
// i18n-skip-end
// i18n-skip-start
// ── 담당자 「결과」 받은편지함(11-30, 시안 바 「회차 받은편지함」) ── 설계: docs/디자인/PULSE결과화면_20261128/설계.md 6절.
// 머리의 「결과」에서 연다. 자료는 GET /api/pulse/results가 주고 차례도 서버가 정한다. 화면 모듈은 처음 열 때 읽는다(직원 화면이라 한국어).
// 숫자 칸 값은 달 · 회차마다 메모리에만 둔다(b.drafts). 숫자를 적을 때는 상태 줄 · 미리 보기 띠만 다시 그려 칸의 초점을 지킨다.
let boardModule=null,boardLoading=null,staffHelpersMod=null,staffHelpersLoading=null,adminViewMod=null,adminViewLoading=null;
function loadStaffHelpers(){
  if(staffHelpersMod)return Promise.resolve(staffHelpersMod);
  return staffHelpersLoading||=import('./staff-helpers.mjs').then(m=>{staffHelpersMod=m;staffHelpersLoading=null;return m;},err=>{staffHelpersLoading=null;throw err;});
}
function loadAdminView(){
  if(adminViewMod)return Promise.resolve(adminViewMod);
  return adminViewLoading||=import('./staff-admin-view.mjs').then(m=>{adminViewMod=m;adminViewLoading=null;return m;},err=>{adminViewLoading=null;throw err;});
}
const copyText=text=>copyOut(text);
const perfSubBar=active=>`<div class="staff-hub-head staff-perf-head"><div><p class="staff-date">성과 · 매출</p><h1>판매 결과 · 매출 운영판</h1></div><nav class="staff-subnav" aria-label="성과 · 매출 메뉴"><button type="button" class="staff-subtab${active==='results'?' is-on':''}" data-action="results-board"${active==='results'?' aria-current="page"':''}>판매 결과 · 받은편지함</button><button type="button" class="staff-subtab${active==='ledger'?' is-on':''}" data-action="ledger"${active==='ledger'?' aria-current="page"':''}>매출 · 일정 운영판</button></nav></div>`;
function loadBoardModule(){
  if(boardModule)return Promise.resolve(boardModule);
  return boardLoading||=import('./results-board-view.mjs').then(module=>{boardModule=module;boardLoading=null;return module;},error=>{boardLoading=null;throw error;});
}
const boardView=()=>`<section class="staff-home staff-perf" aria-label="성과 · 매출">${perfSubBar('results')}${boardModule?boardModule.resultsBoardView(s.board):'<div class="loading" role="status"><span class="loading-mark"></span>결과를 불러오고 있어요.</div>'}</section>`;
const boardHere=()=>s.mode==='staff'&&!s.project&&s.board?.data?s.board:null;
// 고른 회차와 그 칸 값을 맞춘다. strict면 고른 회차가 지금 거르기(내 차례 · 전체) 안에 있어야 하고, 아니면 첫 줄을 고른다.
// 올린 뒤에는 strict 없이 맞춰, 「내 차례」에서 빠진 회차도 「올렸어요」를 보인 채 둔다.
function syncBoardDraft(b,{strict=false}={}){
  const m=boardModule,data=b.data;if(!m||!data){b.draft=null;return;}
  const items=m.boardItems(b),has=list=>list.some(item=>m.boardKey(item)===b.sel);
  if(!has(strict?items:data.items))b.sel=items[0]?m.boardKey(items[0]):'';
  const item=m.boardSelected(b);if(!item){b.draft=null;return;}
  // 고친 적 없는 칸은 새로 읽은 자료로 다시 짓는다. 고치던 칸만 지켜, 다른 창에서 올린 결과가 낡은 칸에 가려지지 않게 한다(카본 검수 11-30 A2).
  const key=`${data.month}|${b.sel}`;if(!b.edited[key]||!Object.hasOwn(b.drafts,key))b.drafts[key]=m.boardDraft(data,item);
  b.draft=b.drafts[key];
}
// 다시 그릴 때 같은 주소 · 같은 자리의 포스터 영상 노드는 옛 것을 옮겨 쓴다. 직원 매체는 담아 두지 않아(no-store) 새 노드마다 다시 받고 검게 깜빡이기 때문이다(최종 검수 11-30 F3).
function renderBoard(selector){
  const kept=new Map();for(const video of main.querySelectorAll('.rb video[src]')){const key=video.className+'|'+video.getAttribute('src');if(!kept.has(key))kept.set(key,[]);kept.get(key).push(video);}
  render();
  for(const video of main.querySelectorAll('.rb video[src]')){const old=kept.get(video.className+'|'+video.getAttribute('src'))?.shift();if(!old)continue;for(const name of old.getAttributeNames())if(!video.hasAttribute(name))old.removeAttribute(name);for(const name of video.getAttributeNames())if(old.getAttribute(name)!==video.getAttribute(name))old.setAttribute(name,video.getAttribute(name));video.replaceWith(old);}
  const node=selector?main.querySelector(selector):null;if(node&&!node.disabled)node.focus({preventScroll:!!node.closest?.('.rb-list')});
}
async function openBoard(month='',{keep=false,strict=true,focus=''}={}){
  const b=keep&&s.board?s.board:{status:'loading',data:null,month,filter:'mine',sel:'',drafts:{},edited:{},posted:{},draft:null,copied:'',sending:false,saving:false,sendError:'',actError:'',sentKey:'',sentText:'',error:''};
  if(!keep){s.board=b;s.error='';render();}
  // 읽기마다 번호를 붙여, 늦게 온 앞 답이 뒤 답을 덮지 않게 한다(다시 불러오기를 거듭 누른 때).
  const ticket=b.ticket=(b.ticket||0)+1,fresh=()=>s.board===b&&b.ticket===ticket;
  b.status='loading';b.month=month||b.data?.month||'';
  try{
    const [data]=await Promise.all([request('/api/pulse/results'+(month?'?month='+encodeURIComponent(month):''),options()),loadBoardModule()]);
    if(!fresh())return;
    b.data=data;b.status='ready';b.error='';syncBoardDraft(b,{strict});
  }catch(error){if(!fresh())return;if(error?.status===401||error?.status===403){connectionExpired();return;}b.status='error';b.error=error?.message||'결과를 불러오지 못했어요.';}
  if(fresh()&&!s.project)renderBoard(focus);
}
function patchBoard(b){
  const m=boardModule,box=main.querySelector('.rb [data-rb-live]'),item=m?.boardSelected(b);if(!box||!item||!b.draft)return;
  box.innerHTML=m.boardLiveHtml(b,item,b.draft,m.boardFilm(b.data,item));
}
const boardPath=(id,rest)=>`/api/client-projects/${encodeURIComponent(id)}/marketing${rest}`;
// 보낸 날 · 올린 날 저장: 그 프로젝트의 전용 주소 묶음 전체를 판 번호(base)와 함께 다시 보낸다. 그사이 바뀌었으면 서버가 409로 막는다.
async function saveBoardLinks(b,item,change,done){
  const m=boardModule,project=b.data.projects[item.projectId],links=project?.links;if(!m||!links||b.saving)return;
  const film=f=>({title:f.title,source:f.source,postedAt:f.postedAt||null,places:f.places.map(place=>({name:place.name,medium:place.medium})),...(f.sentOn?{sentOn:f.sentOn}:{})});
  const body={base:Number.isSafeInteger(links.revision)?links.revision:null,store:{name:links.store.name,url:links.store.url},films:links.films.map((f,i)=>film(i===item.filmIndex?change(f):f))};
  b.saving=true;b.actError='';renderBoard();let saved=false;
  try{await request(boardPath(item.projectId,'/links'),{...options(),body});saved=true;}
  catch(error){if(s.board!==b)return;if(error?.status===401||error?.status===403){connectionExpired();return;}b.actError=error?.message||'저장하지 못했어요.';}
  b.saving=false;if(s.board!==b)return;
  if(!saved){renderBoard('.rb [data-rb-do="reload"]');return;}
  notice(done);await openBoard(b.data.month,{keep:true,strict:false,focus:'#rb-sel-h'});
}
async function sendBoard(b){
  const m=boardModule,item=m?.boardSelected(b);if(!item||!b.draft||b.sending)return;
  const report=m.boardReport(b.data,item,b.draft);if(!report)return;
  const key=`${b.data.month}|${m.boardKey(item)}`,held=!!main.querySelector('.rb [data-rb-live]')?.contains(document.activeElement);
  b.sending=true;b.sendError='';patchBoard(b);if(held)main.querySelector('.rb [data-rb-live]')?.focus({preventScroll:true});
  try{
    const result=await request(boardPath(item.projectId,'/report'),{...options(),body:{report}});if(s.board!==b)return;
    const at=new Date(Date.now()+9*36e5),when=`${at.getUTCMonth()+1}월 ${at.getUTCDate()}일 ${String(at.getUTCHours()).padStart(2,'0')}:${String(at.getUTCMinutes()).padStart(2,'0')}`;
    b.sentKey=key;b.edited[key]=false;b.sentText=result?.visible?`${when}에 손님 화면에 올렸어요.`:`${when}에 올렸어요. 마케팅 성과 칸 스위치가 꺼져 있어 손님에게는 아직 보이지 않아요.`;
    notice(result?.replaced?'같은 달 결과를 고친 숫자로 덮었어요.':'판매 결과를 올렸어요.');
    b.sending=false;await openBoard(b.data.month,{keep:true,strict:false,focus:held?'.rb [data-rb-sent]':''});return;
  }catch(error){if(s.board!==b)return;if(error?.status===401||error?.status===403){connectionExpired();return;}b.sendError=error?.message||'올리지 못했어요.';}
  b.sending=false;patchBoard(b);if(held)main.querySelector('.rb [data-rb-do="send"]')?.focus({preventScroll:true});
}
main.addEventListener('click',event=>{
  const button=event.target.closest?.('[data-rb-do]');if(!button||button.disabled||!button.closest('.rb'))return;
  // 다시 불러오기는 자료가 없을 때(첫 불러오기 실패)도 듣는다. 다른 단추는 자료가 있어야 한다.
  if(button.dataset.rbDo==='reload'&&s.mode==='staff'&&!s.project&&s.board){const r=s.board;r.sendError='';r.actError='';void openBoard(r.data?.month||r.month||'',{keep:true,strict:false,focus:'#rb-h'});return;}
  const b=boardHere();if(!b)return;
  const m=boardModule,act=button.dataset.rbDo,item=m.boardSelected(b);
  if(act==='month'){
    const month=button.dataset.month;if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month||'')||month===b.data.month||b.status==='loading')return;
    // 젤리 알약을 먼저 옮기고 그 달을 읽는다. 고른 회차는 새 달에도 있으면 그대로 둔다.
    const jelly=button.closest('.rb-jelly');if(jelly)jelly.dataset.i=String([...jelly.querySelectorAll('button')].indexOf(button));
    b.copied='';b.sendError='';b.actError='';void openBoard(month,{keep:true,focus:`.rb [data-rb-do="month"][data-month="${month}"]`});return;
  }
  if(act==='filter'){const filter=button.dataset.filter==='all'?'all':'mine';if(filter===b.filter)return;b.filter=filter;syncBoardDraft(b,{strict:true});renderBoard(`.rb [data-rb-do="filter"][data-filter="${filter}"]`);return;}
  if(act==='pick'){
    const key=button.dataset.key||'';if(!b.data.items.some(entry=>m.boardKey(entry)===key))return;
    b.sel=key;b.copied='';b.sendError='';b.actError='';syncBoardDraft(b);
    // 좁은 화면은 목록 아래에 오른쪽 칸이 온다. 고르면 그 칸의 제목으로 옮긴다. 넓은 화면은 고른 줄에 초점을 둔다.
    const narrow=window.matchMedia?.('(max-width:820px)')?.matches;
    renderBoard(narrow||!button.closest('.rb-list')?'#rb-sel-h':`.rb [data-rb-do="pick"][data-key="${CSS.escape(key)}"]`);
    if(narrow)main.querySelector('#rb-sel-h')?.scrollIntoView?.({block:'start'});return;
  }
  if(act==='copy'){const url=button.dataset.url,key=button.dataset.key;Promise.resolve().then(()=>{if(!navigator.clipboard?.writeText)throw new Error('no clipboard');return navigator.clipboard.writeText(url);}).then(()=>{if(boardHere()!==b)return;b.copied=key;renderBoard(`.rb [data-rb-do="copy"][data-key="${CSS.escape(key)}"]`);},()=>notice('복사하지 못했어요. 주소 글을 길게 눌러 복사해 주세요.'));return;}
  if(act==='open-project'){const id=button.dataset.id||'';withLeave(async()=>{resetContext();loading=true;try{await loadProject(id);s.tab='results';render();}catch(error){notice(error.message);}finally{loading=false;}});return;}
  if(!item)return;
  if(act==='mark-sent'){void saveBoardLinks(b,item,film=>({...film,sentOn:b.data.today}),'손님에게 보냈다고 적어 두었어요.');return;}
  if(act==='save-posted'){
    const value=b.posted[m.boardKey(item)]||'';
    if(!/^\d{4}-\d{2}-\d{2}$/.test(value)||value>b.data.today){b.actError='손님이 올린 날을 오늘이나 그 앞 날짜로 적어 주세요.';renderBoard('.rb [data-rb-posted]');return;}
    void saveBoardLinks(b,item,film=>({...film,postedAt:value}),'올린 날을 저장했어요.');return;
  }
  if(act==='apply-upload'){
    const project=b.data.projects[item.projectId],film=m.boardFilm(b.data,item);
    const up=(project?.uploads||[]).find(entry=>entry.id===button.dataset.id);
    if(!up||!film||!b.draft)return;
    const snapMonth=b.data.month,snapSel=b.sel,snapDraft=b.draft;
    const applyNow=()=>loadStaffHelpers().then(h=>{
      if(boardHere()!==b||b.data.month!==snapMonth||b.sel!==snapSel||b.draft!==snapDraft)return;
      const next=h.applySalesUploadToDraft(snapDraft,up,film);
      if(!next){notice('이 파일에서 선택한 영상의 숫자를 자동으로 읽지 못했어요.');return;}
      const dk=`${snapMonth}|${snapSel}`;b.drafts[dk]=next;b.draft=next;b.edited[dk]=true;if(b.sentKey===dk)b.sentKey='';b.sendError='';
      renderBoard();notice('손님이 올린 CSV 숫자를 표에 채웠어요. 파일의 기간이 이 달과 맞는지 확인한 뒤 올려 주세요.');
    },()=>notice('도구를 불러오지 못했어요. 새로 고쳐 주세요.'));
    if(!up.parsedDraft?.matchedFilm){
      confirmAction=async()=>{closeDialog();await applyNow();};
      openDialog('confirm',{title:`「${film.title}」 표에 이 CSV를 채울까요?`,text:'이 파일에는 영상 구분값(nt_source)이 없어 어느 영상의 통계인지 자동으로 확정할 수 없어요. 선택한 영상과 파일의 기간이 이 달과 맞을 때만 채워 주세요.',button:'표에 채우기'});
      return;
    }
    void applyNow();
    return;
  }
  if(act==='upload-status'){
    if(busy||loading)return;
    const projectId=button.dataset.project||item.projectId,uploadId=button.dataset.id||'',status=button.dataset.status||'';
    const project=b.data.projects[projectId],cur=(project?.uploads||[]).find(entry=>entry.id===uploadId);
    if(!projectId||!uploadId||!['applied','dismissed','pending'].includes(status))return;
    setBusy(true);
    void request(`/api/client-projects/${encodeURIComponent(projectId)}/marketing/upload-status`,{...options(),body:{uploadId,status,expectedStatus:cur?.status||'pending',...(cur?.linksTag?{expectedLinksTag:cur.linksTag}:{})}}).then(result=>{
      if(boardHere()!==b)return;
      const p=b.data.projects[projectId];
      if(p&&Array.isArray(p.uploads))p.uploads=p.uploads.map(entry=>entry.id===uploadId?(result?.upload||{...entry,status}):entry);
      renderBoard();notice(status==='applied'?'반영 완료로 표시했어요.':status==='pending'?'확인 대기로 되돌렸어요.':'제외로 표시했어요.');
    },error=>{if(error?.status===401||error?.status===403)connectionExpired();else notice(error.message);}).finally(()=>setBusy(false));
    return;
  }
  if(act==='send')void sendBoard(b);
});
main.addEventListener('input',event=>{
  const field=event.target,b=boardHere();if(!b||!field?.closest?.('.rb'))return;
  const m=boardModule,item=m.boardSelected(b);if(!item)return;
  if(field.matches('[data-rb-posted]')){b.posted[m.boardKey(item)]=field.value;b.actError='';return;}
  if(!field.dataset.rbN||!b.draft)return;
  const [part,a,c]=field.dataset.rbN.split('.');if(part==='total')b.draft.total[Number(a)]=field.value;else if(b.draft.rows[Number(a)])b.draft.rows[Number(a)][Number(c)]=field.value;
  if(field.value.trim()!==''&&!/^\d{1,12}$/.test(field.value.replace(/[,\s]/g,'').replace(/(명|개|건|원)$/,'')))field.setAttribute('aria-invalid','true');else field.removeAttribute('aria-invalid');
  // 올린 회차는 숫자를 고치면 「올렸어요」가 풀리고 「고친 숫자로 올리기」로 돌아간다.
  const dk=`${b.data.month}|${b.sel}`;b.edited[dk]=true;if(b.sentKey===dk)b.sentKey='';b.sendError='';
  patchBoard(b);
});
// i18n-skip-end
// i18n-skip-start
// 직원 「고객 브랜드」 데스크(PULSE 인물 판 4, brand-desk-view.mjs): 머리의 「고객 브랜드」에서 연다. 화면 모듈은 처음 열 때 읽는다(직원 화면이라 한국어).
// 직원 경로(/api/customer-workspaces/*)는 스위치와 상관없이 열린다(끈 동안에도 중지 · 삭제 · 정리 — 설계 5판 D15). 쓰기는 근거 한 줄을 꼭 받는다.
let brandViewLoading=null;
const brandsView=()=>s.brandView?s.brandView(s.brands,{top:s.error?`<div class="sx-alert" role="alert"><strong>처리하지 못했어요.</strong><div>${esc(s.error)}</div></div>`:'',projects:s.workspace?.projects||[]}):'<div class="loading" role="status"><span class="loading-mark"></span>고객 브랜드를 불러오고 있어요.</div>';
async function loadBrands(){
  if(!s.brands)return;
  brandViewLoading||=import('./brand-desk-view.mjs').then(module=>{s.brandView=module.brandDesk;});
  await brandViewLoading;
  const list=await request('/api/customer-workspaces',options());if(!s.brands)return;s.brands.list=list;
  const pick=s.brands.pick;
  if(pick?.kind==='workspace'){const detail=await request(`/api/customer-workspaces/${encodeURIComponent(pick.id)}`,options());if(s.brands?.pick===pick)s.brands.detail=detail;}
}
// 직원 「운영판」(운영 조각 8-A, ledger-view.mjs): 머리의 「운영판」에서 연다 — 고른 달의 매출 · 받을 돈 · 4주 일정 · 건별 표. 숫자는 서버 장부 그대로(읽기만).
// 화면 모듈은 처음 열 때 읽는다(직원 화면이라 한국어). 제작 자리 숫자는 첫 화면이 읽어 둔 자리 몫(staffIntake.seatsNow)을 쓰고, 없으면 한 번 읽는다.
let ledgerViewLoading=null;
const ledgerAlert=()=>s.error?`<div class="sx-alert" role="alert"><strong>운영판을 불러오지 못했어요.</strong><div>${esc(s.error)}</div></div>`:''; // i18n-skip
const ledgerView=()=>s.ledgerView?`<section class="staff-home staff-perf" aria-label="성과 · 매출">${perfSubBar('ledger')}${s.ledgerView(s.ledger,{seatsNow:s.staffIntake?.seatsNow||null,top:ledgerAlert(),failed:!!s.error})}</section>`:s.error?`<section class="staff-home staff-ledger" aria-label="운영판">${perfSubBar('ledger')}${ledgerAlert()}<div class="ledger-retry"><button type="button" class="button" data-action="ledger">운영판 다시 불러오기</button></div></section>`:`<section class="staff-home staff-perf" aria-label="성과 · 매출">${perfSubBar('ledger')}<div class="loading" role="status"><span class="loading-mark"></span>운영판을 불러오고 있어요.</div></section>`; // i18n-skip
// 통합 「관리」 허브(2026-12-07): 고객 CRM · 운영 설정/제작 자리 · 채널 명단 · 고객 브랜드 권한.
const adminView=()=>adminViewMod?adminViewMod.staffAdminView(s,{top:s.error?`<div class="sx-alert" role="alert"><strong>처리하지 못했어요.</strong><div>${esc(s.error)}</div></div>`:'',rosterHtml:s.roster?rosterView():'',brandsHtml:s.brands?brandsView():''}):s.error?`<section class="staff-home staff-admin" aria-label="관리"><div class="sx-alert" role="alert"><strong>관리 화면을 불러오지 못했어요.</strong><div>${esc(s.error)}</div></div><p><button type="button" class="button" data-action="admin-reload">다시 불러오기</button></p></section>`:'<div class="loading" role="status"><span class="loading-mark"></span>관리 화면을 불러오고 있어요.</div>';
async function loadAdminCrm(a){
  a.crm={...(a.crm||{query:'',filter:'all',selected:''}),status:'loading',error:''};
  try{
    const data=await request('/api/pulse/crm',options());
    if(s.admin!==a)return;
    a.crm={...a.crm,status:'ready',clients:Array.isArray(data?.clients)?data.clients:[],canWrite:!!data?.canWrite,error:''};
    if(!a.crm.selected&&a.crm.clients.length)a.crm.selected=a.crm.clients[0].clientKey;
  }catch(error){
    if(s.admin!==a)return;
    if(error.status===401){connectionExpired();return;}
    a.crm={...a.crm,status:'error',error:error.message};
  }
}
async function loadAdminOps(a){
  a.ops={...(a.ops||{}),status:'loading',error:''};
  try{
    const [data,intake]=await Promise.all([request('/api/pulse/ops-settings',options()),request('/api/settings/pulse-capacity').catch(()=>null)]);
    if(s.admin!==a)return;
    s.opsSettings=data;
    if(intake&&['open','paused'].includes(intake.state)){s.staffIntake=intake;staffIntakeAt=Date.now();}
    a.ops={status:'ready',data,error:''};
  }catch(error){
    if(s.admin!==a)return;
    if(error.status===401){connectionExpired();return;}
    a.ops={status:'error',error:error.message};
  }
}
async function openAdmin(tab='crm'){
  const allowed=['crm','ops','roster','brands'].includes(tab)?tab:'crm';
  const a=s.admin||{tab:allowed,crm:null,ops:null};
  a.tab=allowed;s.admin=a;s.error='';render();
  try{
    await loadAdminView();
    if(s.admin!==a)return;
    if(allowed==='crm')await loadAdminCrm(a);
    else if(allowed==='ops')await loadAdminOps(a);
    else if(allowed==='roster'){s.roster=s.roster||{};await loadRoster();}
    else if(allowed==='brands'){s.brands=s.brands||{list:null,pick:null,detail:null};await loadBrands();}
  }catch(error){
    if(error.status===401){connectionExpired();return;}
    s.error=error.message;
  }
  if(s.admin===a)render();
}
main.addEventListener('click',event=>{
  if(s.mode!=='staff'||!s.admin)return;
  const pick=event.target.closest?.('[data-crm-pick]');
  if(pick&&s.admin.crm){s.admin.crm.selected=pick.dataset.crmPick||'';render();main.querySelector(`[data-crm-pick="${CSS.escape(s.admin.crm.selected)}"]`)?.focus({preventScroll:true});return;}
  const filt=event.target.closest?.('[data-crm-filter]');
  if(filt&&s.admin.crm){s.admin.crm.filter=filt.dataset.crmFilter||'all';render();main.querySelector(`[data-crm-filter="${CSS.escape(s.admin.crm.filter)}"]`)?.focus({preventScroll:true});}
});
const applyCrmSearch=input=>{
  const pos=input.selectionStart;s.admin.crm.query=input.value;render();
  const next=main.querySelector('[data-crm-search]');if(next){next.focus({preventScroll:true});if(pos!=null)try{next.setSelectionRange(pos,pos);}catch{}}
};
main.addEventListener('input',event=>{
  const input=event.target;if(s.mode!=='staff'||!s.admin?.crm||!input?.matches?.('[data-crm-search]'))return;
  if(event.isComposing||composing){s.admin.crm.query=input.value;return;}
  applyCrmSearch(input);
});
main.addEventListener('compositionend',event=>{
  const input=event.target;if(s.mode!=='staff'||!s.admin?.crm||!input?.matches?.('[data-crm-search]'))return;
  applyCrmSearch(input);
});
// 초점: 키보드로 달을 바꾸면 본문을 갈아도 고른 달 막대(없으면 머리 · 다시 불러오기)로 — 화면 검수 F5.
const focusLedger=(month,step=false)=>{((step&&main.querySelector(`.ledger-step[data-month="${month}"]`))||main.querySelector(`.ledger-bar [data-month="${month}"]`)||main.querySelector('.ledger-month h1')||main.querySelector('.ledger-retry button'))?.focus({preventScroll:true});};
// 켜 둔 운영판: 실시간 갱신 · 화면 복귀 때 보던 달 장부를 조용히 다시 읽는다(돈 숫자 · 「오늘」이 낡지 않게) — 화면 검수 F4.
let ledgerAt=0;
async function recheckLedger({force=false}={}){
  const seen=s.ledger;if(s.mode!=='staff'||!s.user||demo||!seen?.data||seen.month!==seen.data.month||!force&&Date.now()-ledgerAt<30000)return;
  ledgerAt=Date.now();const data=await request('/api/pulse/ledger?month='+encodeURIComponent(seen.data.month)).catch(()=>null);
  if(!data||s.ledger!==seen||JSON.stringify(data)===JSON.stringify(seen.data))return;
  if(!canApplyRemote()){ledgerAt=0;return;}
  const at=document.activeElement,keep=at&&main.querySelector('.staff-ledger')?.contains(at)?at.dataset?.month??(at.matches?.('.ledger-month h1')?'':null):null;
  s.ledger={month:data.month,data};render({remote:true});if(keep!==null&&keep!==undefined)focusLedger(keep,!!at.matches?.('.ledger-step'));
}
async function openLedger(month='',{focus=false}={}){
  const ask=s.ledger?{...s.ledger,month,data:s.ledger.data}:{month,data:null};s.ledger=ask;s.error='';render();if(focus)focusLedger(month);
  try{
    ledgerViewLoading||=import('./ledger-view.mjs').then(module=>{s.ledgerView=module.ledgerDesk;s.ledgerPlace=module.placeLedger;},error=>{ledgerViewLoading=null;throw error;});
    const [data,intake]=await Promise.all([request('/api/pulse/ledger'+(month?'?month='+encodeURIComponent(month):'')),s.staffIntake?Promise.resolve(null):request('/api/settings/pulse-capacity').catch(()=>null),ledgerViewLoading]);
    if(s.ledger!==ask)return;
    if(intake&&['open','paused'].includes(intake.state)&&!s.staffIntake){s.staffIntake=intake;staffIntakeAt=Date.now();}
    s.ledger={month:data.month,data};ledgerAt=Date.now();
  }catch(error){if(error.status===401){connectionExpired();return;}if(s.ledger===ask){s.error=error.message;if(ask.data)s.ledger={month:ask.data.month,data:ask.data};}}
  if(s.ledger){render();if(focus)focusLedger(month);}
}
async function openBrands(pick=null){
  s.brands={list:s.brands?.list||null,pick,detail:null};s.error='';render();
  try{await loadBrands();}catch(error){if(error.status===401){connectionExpired();return;}notice(error.message);}
  if(s.brands)render();
}
// 보내고 나면 목록(과 고른 브랜드)을 다시 읽는다. 실패해도 다시 읽어 지금 상태를 보인다(쓰던 근거는 남는다).
// failed는 실패 때 더 읽을 것 — 프로젝트 잇기는 직원 프로젝트 목록의 판을 쓰므로 그 목록도 다시 읽는다(판 4 화면 최종 검수 F2: 낡은 판으로 409가 되풀이되지 않게).
async function brandAct(path,body,{form,message,after,failed}={}){
  if(busy||loading||!s.brands)return;
  const key=form?draftKey(form):'',revision=drafts.get(key)?.revision;setBusy(true);
  try{const result=await request(path,{...options(),body});if(key)clearDraft(key,revision);after?.(result);s.error='';try{await loadBrands();}catch{}render();notice(typeof message==='function'?message(result):message);}
  catch(error){if(error.status===401){connectionExpired();return;}s.error=error.message;try{await loadBrands();}catch{}try{await failed?.();}catch{}render();notice(error.message);}
  finally{setBusy(false);}
}
// 이번 광고 사용 범위 칸과 그 영어 칸(영어 프로젝트만 — 빈 영어 칸은 보내지 않는다).
const BRAND_USAGE=['brand','product','purpose','media','regions','period','fee','schedule','note'];
// 사용 범위 「메모」의 폼 칸 이름은 usageNote다(근거 한 줄 note와 겹치지 않게 — brand-desk-view.mjs usageField).
const usageFieldOf=key=>key==='note'?'usageNote':key;
function brandUsage(values){
  const usage=Object.fromEntries(BRAND_USAGE.map(key=>[key,String(values[usageFieldOf(key)]??'').trim()]));
  const said=BRAND_USAGE.filter(key=>String(values[usageFieldOf(key)+'Tr']??'').trim());
  return {usage,...(said.length?{translation:Object.fromEntries(said.map(key=>[key,String(values[usageFieldOf(key)+'Tr']).trim()]))}:{})};
}
const BRAND_DONE={approve:'연결 요청을 승인했어요.',reject:'연결 요청을 거절했어요.',set_role:'회원 역할을 바꿨어요.',remove_member:'회원에서 뺐어요.',close:'브랜드를 닫았어요.',reopen:'브랜드를 다시 열었어요.',link:'프로젝트를 이 브랜드에 이었어요.',unlink:'프로젝트 연결을 끊었어요.',confirm_request:'연결을 확인하고 이번 광고 사용 범위를 손님에게 보냈어요.',set_usage:'사용 범위를 고쳐 손님에게 다시 보냈어요.',pause:'사용을 멈췄어요.',unpause:'사용 중지를 풀었어요. 다시 쓰려면 브랜드 관리자가 보관 동의를 새로 해야 해요.',unassign:'인물 귀속을 취소했어요.',delete:'인물을 지웠어요.',delete_continue:'삭제를 마쳤어요.'};
function brandSubmit(type,form,values){
  const note=String(values.note||'').trim();
  if(type==='brand-claim'){const decision=form.dataset.decision,body={action:decision,note};if(decision==='approve'){if(values.mode)body.mode=values.mode;if(values.mode==='new')body.name=String(values.name||'').trim();if(values.mode==='existing'&&values.workspaceId)body.workspaceId=values.workspaceId;if(values.role)body.role=values.role;}
    return brandAct(`/api/customer-workspaces/claims/${encodeURIComponent(form.dataset.claim)}`,body,{form,message:BRAND_DONE[decision],after:result=>{if(decision==='approve'&&result.workspace?.id){s.brands.pick={kind:'workspace',id:result.workspace.id};s.brands.detail=null;}}});}
  if(type==='brand-workspace'){const action=form.dataset.actionName;return brandAct(`/api/customer-workspaces/${encodeURIComponent(form.dataset.workspace)}`,{action,revision:Number(form.dataset.revision),...(form.dataset.member?{memberId:form.dataset.member}:{}),...(action==='set_role'?{role:values.role}:{}),note},{form,message:BRAND_DONE[action]});}
  if(type==='brand-project'){
    const action=form.dataset.actionName,projectId=action==='link'?values.projectId:form.dataset.project;
    const revision=action==='link'?(s.workspace?.projects||[]).find(row=>row.id===projectId)?.revision:Number(form.dataset.revision);
    const body={action,revision,note,...(action==='link'?{workspaceId:s.brands.pick?.id}:{}),...(['confirm_request','set_usage'].includes(action)?brandUsage(values):{})};
    return brandAct(`/api/customer-workspaces/projects/${encodeURIComponent(projectId||'')}`,body,{form,message:BRAND_DONE[action],after:()=>{if(action==='link'||action==='unlink')void loadWorkspace().catch(()=>{});},failed:action==='link'?loadWorkspace:null});
  }
  if(type==='brand-persona'){const action=form.dataset.actionName;return brandAct(`/api/customer-workspaces/personas/${encodeURIComponent(form.dataset.persona)}`,{action,revision:Number(form.dataset.revision),note},{form,message:result=>result.retry?`기록은 지웠고 파일 ${result.pendingUnlink||0}개가 남았어요. 잠시 뒤 「삭제 이어 하기」를 눌러 주세요.`:BRAND_DONE[action]});}
}
// i18n-skip-end
// 05 영상 확인: 의견 점을 영상 길이에 맞춰 타임라인에 놓고, 재생 위치 선이 따라간다(위치는 CSSOM으로만 — 페이지 CSP가 style 속성을 막는다).
function placeTimeline(){const video=main.querySelector('#review-video'),track=main.querySelector('[data-timeline] .timeline-track');if(!video||!track)return;const head=track.querySelector('.timeline-head'),pct=t=>Math.min(100,Math.max(0,t/video.duration*100))+'%';
  // 시간 글자가 40px 안으로 붙으면 앞 점의 글자만 보인다(10-19 검수: 「0:020:03」).
  const declutter=()=>{const width=track.getBoundingClientRect().width;if(!width||!Number.isFinite(video.duration)||video.duration<=0)return;let last=-Infinity;for(const mark of Array.from(track.querySelectorAll('.timeline-mark')).sort((a,b)=>Number(a.dataset.seconds)-Number(b.dataset.seconds))){const x=(Number(mark.dataset.seconds)||0)/video.duration*width;const crowded=x-last<40;mark.classList.toggle('is-crowded',crowded);if(!crowded)last=x;}};
  const place=()=>{if(!Number.isFinite(video.duration)||video.duration<=0)return;for(const mark of track.querySelectorAll('.timeline-mark'))mark.style.left=pct(Number(mark.dataset.seconds)||0);if(head)head.style.left=pct(video.currentTime);track.classList.add('is-ready');declutter();};
  if(video.readyState>=1)place();else video.addEventListener('loadedmetadata',place,{once:true});video.addEventListener('timeupdate',()=>{if(head&&track.classList.contains('is-ready'))head.style.left=pct(video.currentTime);});
  if(typeof ResizeObserver==='function'){const observer=new ResizeObserver(declutter);observer.observe(track);}}
// 이전 시안과 비교: 두 영상을 함께 재생·멈춤·이동한다(소리는 왼쪽 영상만).
const compareWiring=new WeakMap();
function wireCompare(){const videos=Array.from(main.querySelectorAll('.compare-grid video'));if(videos.length!==2)return;const [a,b]=videos;if(compareWiring.get(a)?.partner===b)return;for(const node of [a,b])compareWiring.get(node)?.controller.abort();const controller=new AbortController();compareWiring.set(a,{partner:b,controller});compareWiring.set(b,{partner:a,controller});b.muted=true;let lock=false;const follow=(source,target)=>{for(const type of ['play','pause','seeked'])source.addEventListener(type,()=>{if(lock)return;lock=true;try{if(type==='play'){if(Math.abs(target.currentTime-source.currentTime)>0.2)target.currentTime=source.currentTime;target.play().catch(()=>{});}else if(type==='pause')target.pause();else if(Math.abs(target.currentTime-source.currentTime)>0.2)target.currentTime=source.currentTime;}finally{setTimeout(()=>{lock=false;},0);}},{signal:controller.signal});};follow(a,b);follow(b,a);}
// 의견 초안을 쓰기 시작하면 보던 장면에서 멈추고 그 시간을 넣는다. 규칙은 film-review.mjs의 stampMoment 한 곳에 있다.
document.addEventListener('focusin',event=>{if(event.target?.matches?.('form[data-form="round-draft"] textarea[name="text"]'))stampMoment(event.target,document.querySelector('#review-video'));},true);
// 장면·콘셉트·참고 그림과 현황판의 지금 할 일 그림·시안은 자르지 않고 다 보인다(11-02) — 세로면 칸에 .is-portrait를 단다.
// 실시간 갱신은 옛 영상 노드를 새로 그린 칸에 다시 끼우므로, 잴 때마다 지금 칸을 찾고 이미 단 노드도 다시 잰다.
const FIT_BOXES='.scene-image,.concept-image,.reference-media,.focus-media',measuring=new WeakSet();
function fitBox(media){if(!media.closest(FIT_BOXES))return;const video=media.tagName==='VIDEO',fit=()=>media.closest(FIT_BOXES)?.classList.toggle('is-portrait',video?media.videoHeight>media.videoWidth*1.05:media.naturalHeight>media.naturalWidth*1.05);if(video?media.readyState>=1:media.complete&&media.naturalWidth)fit();else if(!measuring.has(media)){measuring.add(media);media.addEventListener(video?'loadedmetadata':'load',()=>{measuring.delete(media);fit();},{once:true});}}
function wireMedia(){for(const media of main.querySelectorAll('video,img')){fitBox(media);if(wiredMedia.has(media))continue;wiredMedia.add(media);media.addEventListener('error',()=>{if(media.id==='review-video'){const error=document.querySelector('#video-error');if(error)error.hidden=false;}else if(media.tagName==='IMG'&&!media.closest('.welcome-art')){media.hidden=true;if(media.closest('[data-film-box]')){const error=document.querySelector('#video-error[data-photo-error]');if(error)error.hidden=false;}const parent=media.closest('[data-action=image]');if(parent){parent.disabled=true;parent.textContent=t('이미지를 불러오지 못했어요');parent.classList.add('empty-visual');if(parent.classList.contains('sx-dr-zoom'))parent.removeAttribute('aria-label');}}},{once:true});}}
// 소식 쓰기 창의 미리 보기(조각 B2 · 11-21): 쓴 글과 고른 그림을 손님 방에 걸릴 모습으로 보인다. 새로 고른 파일은 이 창에서만 쓰는 주소(blob)로 보이고, 그림을 다시 고르거나 창을 닫으면 놓는다.
let previewUrls=[];
const dropPreviewUrls=()=>{for(const url of previewUrls)URL.revokeObjectURL(url);previewUrls=[];};
function progressPreview({pictures=true}={}){
  const form=dialog.querySelector('form[data-form="desk-progress"]'),box=dialog.querySelector('[data-progress-preview]');if(!form||!box)return;
  // 번역 프로젝트(영어 등)는 손님 방에 번역 칸의 글이 걸린다 — 그 칸에 글이 있으면 그 글을 보인다.
  const translated=String(form.elements.textTr?.value||'').trim(),text=translated||String(form.elements.text?.value||'').trim(),say=box.querySelector('[data-preview-text]');
  if(translated)say.lang=form.elements.textTr.lang||'';else say.removeAttribute('lang');
  say.textContent=text||'쓴 글이 여기에 보여요.';say.classList.toggle('is-empty',!text); // i18n-skip
  if(!pictures)return;
  dropPreviewUrls();
  // 12-18: 클립도 선반에 선다(소리 없이 되풀이 — 손님 무대와 같은 모습).
  const clips=form.dataset.clips==='1';
  const kept=Array.from(form.querySelectorAll('input[name="keep"]:checked')).map(input=>{const el=input.closest('label')?.querySelector('img,video');return el?.getAttribute('src')?{src:el.getAttribute('src'),video:el.tagName==='VIDEO'}:null;}).filter(Boolean);
  const fresh=Array.from(form.elements.files?.files||[]).filter(file=>(clips?/^(?:image\/(?:png|jpeg)|video\/(?:mp4|webm))$/:/^image\/(png|jpeg)$/).test(file.type)).map(file=>{const url=URL.createObjectURL(file);previewUrls.push(url);return {src:url,video:file.type.startsWith('video/')};});
  const shelf=box.querySelector('[data-preview-shelf]'),list=[...kept,...fresh].slice(0,4);
  shelf.replaceChildren(...list.map(item=>{if(item.video){const video=document.createElement('video');video.src=item.src;video.muted=true;video.loop=true;video.playsInline=true;if(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches){video.controls=true;video.preload='metadata';}else{video.autoplay=true;video.setAttribute('aria-hidden','true');}return video;}const img=document.createElement('img');img.src=item.src;img.alt='';return img;}));
  shelf.dataset.count=String(list.length);const none=box.querySelector('[data-preview-none]');if(none)none.hidden=list.length>0;
}
// i18n-skip-start
// 작업 소식 클립(12-18 제작 과정 공유 설계 4절): MP4 · WebM, 20MB와 15초까지(5초 정도를 권한다). 길이는 서버가 재지 않아 화면이 파일을 읽어 막는다 — 올리기 전에 그 자리에서 까닭을 말한다.
// 15초는 내보내기 어림(0.05초)만 봐준다. 길이가 머리에 없는 WebM(화면 녹화 · 브라우저 녹화)은 끝으로 넘겨 실제 길이를 읽는다(구현 검수 A2).
const PROGRESS_CLIP_TYPES=['image/png','image/jpeg','video/mp4','video/webm'];
async function checkProgressClip(file){
  if(file.size>20*1024*1024)throw new PulseError(`「${file.name}」 클립이 20MB가 넘어요. 클립은 20MB까지 붙일 수 있어요.`);
  const seconds=await new Promise(resolve=>{const url=URL.createObjectURL(file),video=document.createElement('video');let settled=false;const done=value=>{if(settled)return;settled=true;URL.revokeObjectURL(url);video.removeAttribute('src');resolve(value);};video.preload='metadata';video.muted=true;video.onloadedmetadata=()=>{if(video.duration!==Infinity){done(video.duration);return;}video.ondurationchange=()=>{if(Number.isFinite(video.duration))done(video.duration);};video.currentTime=1e7;};video.onerror=()=>done(NaN);setTimeout(()=>done(NaN),8000);video.src=url;});
  if(!Number.isFinite(seconds))throw new PulseError(`「${file.name}」 클립의 길이를 읽지 못했어요. MP4나 WebM 파일인지 확인해 주세요.`);
  if(seconds>15.05)throw new PulseError(`「${file.name}」 클립이 ${seconds.toFixed(1)}초예요. 클립은 15초까지 붙일 수 있어요. 5초 정도로 잘라 주세요.`);
}
// 제작 세부 단계(12-18 설계 2절): 확인 창 없이 바로 바꾸고, 8초 동안 「되돌리기」가 붙은 알림을 띄운다. 되돌리기는 같은 동작에 앞 칸을 step으로, 방금 바꾼 칸을 from으로 보낸다
// (그사이 다른 분이 바꿨으면 서버가 409로 막아 남의 변경을 덮지 않는다). since는 고를 때 본 기록의 때다 — 다른 분이 넘겼다가 같은 칸으로
// 돌아온 뒤의 되돌리기도 막는다. 되돌리기는 방금 바꾼 저장의 때를 since로 보낸다.
// 같은 방의 단계 바꾸기는 저장하는 동안 다시 받지 않고, 「다음 단계로」 단추는 끝난 뒤 1초도 쉰다 — 빠른 연결에서 두 번 누르면 다시 그린 「다음」 단추가 한 칸 더 넘기지 않게(구현 검수 A3).
// 목록에서 고르는 것은 저장이 끝나면 바로 받는다(잘못 넘긴 것을 곧장 고칠 수 있게). 막혔을 때는 알림으로 말한다.
// 되돌리기는 바꾼 방에서만 돈다 — 8초 안에 다른 방을 열었으면 아무것도 하지 않는다(구현 검수 A1).
const makeHold=new Map();
const deskGiftName=kind=>deskWords?.GIFT_NAME?.[kind]||'선물',batchim=word=>{const code=String(word).charCodeAt(String(word).length-1)-0xac00;return code>=0&&code<11172&&code%28>0;}; // i18n-skip
async function changeMakeStep(step,from,since,kind='pick'){
  const pid=s.project?.id||'',held=makeHold.get(pid)||0;if(held===Infinity||kind==='next'&&held>Date.now()){if(kind==='pick')notice('단계를 바꾸는 중이에요. 잠시 뒤 다시 골라 주세요.');return;}makeHold.set(pid,Infinity);
  try{
    const steps=makeStepsOf(!!deskModel(s.project)?.photo),name=value=>steps.find(item=>item.id===value)?.name||value;
    const ok=await mutate(()=>studioAction('make_step',{step,from,since:since||''}),{message:`제작 단계를 「${name(step)}」 단계로 바꿨어요. 손님 방의 띠도 함께 바뀌었어요.`});
    const made=ok&&s.project?.id===pid?s.project?.studio?.request?.make:null;
    if(made?.step===step)noticeUndo('되돌리기',()=>s.project?.id===pid?mutate(()=>studioAction('make_step',{step:from,from:step,since:made.at||''}),{message:`「${name(from)}」 단계로 되돌렸어요.`}):undefined);
  }finally{makeHold.set(pid,Date.now()+1000);}
}
// 알림 줄에 되돌리기 단추를 붙이고 8초 동안 둔다(누르면 알림을 닫고 run을 부른다).
function noticeUndo(label,run){
  const box=document.querySelector('#notice');if(!box||box.hidden)return;
  const button=document.createElement('button');button.type='button';button.className='notice-undo';button.textContent=label;
  button.addEventListener('click',()=>{hideNotice();void run();},{once:true});box.append(' ',button);clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>{box.hidden=true;},8000);
}
// i18n-skip-end
// 글이 긴 창(작은 휴대폰의 설치 안내)은 브라우저가 맨 아래 「닫기」에 초점을 주며 끝까지 내려간 채 열린다. 적는 칸이 받은 초점이 아니면 제목부터 보이게 맨 위로 되돌린다(12-24).
function openDialog(type,item={}){if(dialog.open)dialog.close();dialog.dataset.installGuide=String(type==='install');dialog.className=type==='image'?'app-dialog image-dialog':type==='desk-progress'?'app-dialog is-wide':type==='replies'?'app-dialog is-replies':'app-dialog';dialog.innerHTML=(demo?'<p class="demo-dialog-note">체험이라 실제 의뢰나 승인으로 이어지지 않아요.</p>':'')+dialogContent(type,item);restore(dialog);titleFirst(dialog);if(type==='desk-progress'){const form=dialog.querySelector('form[data-form="desk-progress"]');if(form?.elements.stage){if(item.preset){form.elements.stage.value='make';if(form.elements.step)form.elements.step.value=item.step||'';}const box=form.querySelector('[data-progress-step]');if(box)box.hidden=form.elements.stage.value!=='make';}}dialog.showModal();if(!document.activeElement?.matches?.('input,textarea,select'))dialog.scrollTop=0;if(type==='desk-progress')progressPreview();if(type==='desk-pay-request')syncPayRead(dialog.querySelector('form[data-form="desk-pay-request"]'));if(type==='approve')mountDecide(dialog);} // i18n-skip
// 수령 확인 뒤 짧은 후기(12-05): 받았다고 누르면 바로 이어 묻고(아직 안 남겼을 때만), 단추로 언제든 다시 열어 고친다.
// 초안 열쇠에 후기 수정 시각(reviewStamp)을 묶어 다른 창에서 저장된 비공개 동의를 이전 창의 미저장 초안이 덮어쓰지 못하게 한다(12-05 검수 GA3).
function syncReviewName(form){const box=form?.querySelector('[data-review-display-name]');if(!box)return;const named=form.querySelector('input[name="consent"]:checked')?.value==='named',input=box.querySelector('input[name="displayName"]');box.hidden=!named;if(input)input.required=named;}
// 이전 납품 후기(v2-r3 GA8): 최종본이 더해져 묶음이 바뀌어도 앞선 묶음의 후기를 골라 고친다. 고칠 대상은 지금 묶음(수령 확인 뒤) 또는 earlierReviews의 한 건이다.
function reviewTargets(c){const list=[];if(c?.canReview&&c.deliveryKey)list.push({deliveryKey:c.deliveryKey,review:c.review||null});for(const entry of Array.isArray(c?.earlierReviews)?c.earlierReviews:[])if(entry?.deliveryKey&&entry.deliveryKey!==c.deliveryKey)list.push({deliveryKey:entry.deliveryKey,review:entry});return list;}
function openDeliveryReview(justConfirmed,targetKey=''){const c=s.project?.closeout;if(s.mode!=='customer'||!c)return false;const targets=reviewTargets(c);if(!targets.length)return false;const chosen=targets.find(entry=>entry.deliveryKey===targetKey)||targets[0],prefix=identity()+':delivery-review:',keep=new Set(targets.map(entry=>prefix+entry.deliveryKey+':'+(entry.review?.stamp||entry.review?.updatedAt||'')));for(const key of Array.from(drafts.keys()))if(key.startsWith(prefix)&&!keep.has(key))drafts.delete(key);openDialog('delivery-review',{justConfirmed:justConfirmed&&chosen.deliveryKey===c.deliveryKey,deliveryKey:chosen.deliveryKey,review:chosen.review,currentKey:c.deliveryKey||'',canReviewCurrent:!!c.canReview,earlierReviews:Array.isArray(c.earlierReviews)?c.earlierReviews:[]});syncReviewName(dialog.querySelector('form[data-form="delivery-review"]'));/* 접힌 칸에 쓰다 만 글이 돌아왔으면 펼쳐 보인다 */const more=dialog.querySelector('.sx-review-more');if(more&&Array.from(more.querySelectorAll('textarea')).some(box=>box.value.trim()))more.open=true;return true;}
function afterReceipt(){const c=s.project?.closeout;if(c?.canReview&&!c.review)openDeliveryReview(true);else closeDialog();}
function closeDialog(){if(dialog.open)dialog.close();closePremiere();scheduleApply();}
function showMutationError(message){
  if(premiereOpen()&&tellPremiere(message))return true; // 상영 위에는 까닭이 그 자리에 서 있으니 알림 줄로 또 말하지 않는다
  if(!dialog.open)return;
  let alert=dialog.querySelector('[data-mutation-error]');
  if(!alert){alert=document.createElement('p');alert.className='inline-alert';alert.dataset.mutationError='true';alert.setAttribute('role','alert');alert.tabIndex=-1;dialog.prepend(alert);}
  alert.textContent=message;alert.focus({preventScroll:true});alert.scrollIntoView({block:'nearest'});
}
function installEnvironment(){return installationEnvironment({userAgent:navigator.userAgent,platform:navigator.platform,maxTouchPoints:navigator.maxTouchPoints,standalone:matchMedia('(display-mode: standalone)').matches||navigator.standalone,secure:window.isSecureContext});}
function showInstallGuide(){openDialog('install',{guide:installationGuide(installEnvironment(),{connected:!demo&&!!(s.project||s.user),enabled:s.live.deviceEnabled,canPrompt:!!s.installPrompt,...(s.project?.studio?.request?.answers?.package==='photo'?{photo:true}:{})}),installed:!!s.installed});dialog.dataset.installGuide='true';}
function updateInstallGuide(){document.querySelector('#header-actions').innerHTML=header(s);if(dialog.open&&dialog.dataset.installGuide==='true')showInstallGuide();}
// Reused PWA windows can receive a new invitation without a page reload.
// Keep the capability only in memory while an edit or request finishes.
// 크몽 주문 방을 만든 바로 뒤 초대코드를 만든다(12-18 설계 3절). 실패하면 코드 없이 두고(만들기 알림이 실패를 알린다) 데스크의 「초대코드 만들기」로 이어 한다.
async function issueKmongInvite(){try{const result=await request(staffPath('/invite'),{...options(),body:{revision:s.project.revision}});s.inviteUrl=location.origin+'/pulse-app/#invite='+encodeURIComponent(result.invite);s.inviteCode=typeof result.code==='string'?result.code:'';s.inviteFor=typeof result.project?.inviteExpiresAt==='string'?result.project.inviteExpiresAt:'';}catch{s.inviteCode='';render();return;}/* 구현 검수 CA2: 받은 코드는 뒤따르는 새로 읽기가 실패해도 지우지 않는다(서버에는 원문이 없다). */try{await loadProject(s.project.id);}catch{}render();} // i18n-skip
function cancelInviteNavigation(){const closeInvitePrompt=inviteNavigationPrompt;pendingInvite='';s._pendingShare='';pendingInviteRequest=null;if(closeInvitePrompt)leaveAction=null;inviteNavigationPrompt=false;if(closeInvitePrompt)closeDialog();}
function pulseEntryFailure(code){return Object.assign(new Error(code),{code});}
function queuePulseEntryInvite(incoming){
  if(demo||s.mode!=='customer')throw pulseEntryFailure('HANDOFF_UNAVAILABLE');
  if(incoming.signal?.aborted||!incoming.isCurrent())throw pulseEntryFailure('CANCELLED');
  const invite=parseInvite(incoming.token);
  /* 짧은 초대코드(12-18)는 입구에서 친 그대로(소문자 · 하이픈 없음)여도 같은 코드로 받는다. 링크 토큰은 지금처럼 받은 값 그대로여야 한다. */ if(!invite||invite.length>200||invite!==incoming.token&&formatInviteCode(String(incoming.token||''))!==invite)throw pulseEntryFailure('INVALID_INPUT');
  if(pendingInvite)throw pulseEntryFailure('BUSY');
  pendingInvite=invite;
  pendingInviteRequest={requestId:incoming.requestId,accountGeneration:incoming.accountGeneration};
  if(busy||loading||dialog.open||composing)notice(t('새 링크를 받았어요. 하던 일을 마치면 연결할게요.'));
  scheduleInviteNavigation();
  return {queued:true};
}
function cancelPulseEntryInvite(incoming){
  if(pendingInviteRequest?.requestId!==incoming.requestId||pendingInviteRequest?.accountGeneration!==incoming.accountGeneration)return;
  cancelInviteNavigation();
}
function connectPulseEntryReceiver(){
  if(pulseEntryReceiver)return;
  pulseEntryReceiver=createCompanyEntryReceiver({window,role:'customer',queueInvite:queuePulseEntryInvite,cancelInvite:cancelPulseEntryInvite,isInvitePending:incoming=>pendingInviteRequest?.requestId===incoming.requestId&&pendingInviteRequest?.accountGeneration===incoming.accountGeneration});
}
function queueInviteNavigation(){
  const params=new URLSearchParams(location.hash.slice(1));
  if(params.has('share')&&!params.has('invite')){
    const token=parseShareToken(params.get('share'));history.replaceState({},'',location.pathname+location.search);
    if(!token){notice(t('받은 공유 링크를 다시 확인해 주세요.'));return;}
    s._pendingShare=token;
    if(busy||loading||dialog.open||composing)notice(t('공유 링크를 받았어요. 하던 일을 마치면 열게요.'));
    scheduleInviteNavigation();
    return;
  }
  if(!params.has('invite'))return;
  const invite=parseInvite(params.get('invite'));history.replaceState({},'',location.pathname+location.search);
  if(!invite){notice(t('받으신 링크를 다시 확인해 주세요.'));return;}
  if(pendingInviteRequest){notice(t('처리 중이에요. 끝난 뒤 이동해 주세요.'));return;}
  pendingInvite=invite;s._pendingShare='';
  if(busy||loading||dialog.open||composing)notice(t('새 링크를 받았어요. 하던 일을 마치면 연결할게요.'));
  scheduleInviteNavigation();
}
function scheduleInviteNavigation(){
  if((!pendingInvite&&!s._pendingShare)||inviteNavigationScheduled)return;inviteNavigationScheduled=true;
  queueMicrotask(()=>{inviteNavigationScheduled=false;if((!pendingInvite&&!s._pendingShare)||inviteNavigationPrompt||busy||loading||dialog.open||composing)return;
    if(s._pendingShare&&!pendingInvite){
      inviteNavigationPrompt=!!(drafts.size||(typeof boardDirty==='function'&&boardDirty()));
      withLeave(()=>{inviteNavigationPrompt=false;const tok=s._pendingShare;s._pendingShare='';if(tok)void openSharedView(tok);});
      return;
    }
    inviteNavigationPrompt=!!drafts.size;
    withLeave(()=>{inviteNavigationPrompt=false;const invite=pendingInvite,received=pendingInviteRequest;pendingInvite='';pendingInviteRequest=null;if(!invite)return;
      if(demo||s.mode!=='customer'){if(received){notice(t('새 링크를 받았어요. 하던 일을 마치면 연결할게요.'));return;}location.assign(location.pathname+'#invite='+encodeURIComponent(invite));return;}
      resetContext();s.user=null;s.workspace=null;s.csrf='';booting=true;entryHandle?.unmount();entryHandle=null;render();void ensureLegacyCss();void start(invite); // 첫 화면이 열려 있던 창도 새로 연 링크처럼 하늘에서 기다린다
    });
  });
}
// 받은편지함(s.board)에서 고치고 아직 올리지 않은 숫자가 있으면 다른 화면으로 갈 때 「떠나기」 확인을 묻는다(카본 검수 11-30 A4).
const boardDirty=()=>!!s.board&&Object.values(s.board.edited||{}).some(Boolean);
function withLeave(action){if(busy||loading){notice(t('처리 중이에요. 끝난 뒤 이동해 주세요.'));return;}if(drafts.size||boardDirty()){leaveAction=action;openDialog('leave');}else action();}
function resetContext({preserveInvite=false,clearShare=true}={}){if(clearShare&&typeof writeSessionShare==='function')writeSessionShare('');loading=false;s.journalOpen=false;s.briefOpen=false;s.briefAt='';s.moreOpen=false;briefOpener=null;s.journalAll=false;s.journalTalk=false;s.journalSeenFor='';journalOpener=null;production.reset();pendingInitialScene='';if(!preserveInvite)cancelInviteNavigation();live?.stop();live=null;liveIdentity='';liveSnapshot=null;deviceState=null;deviceOperation++;deviceRefresh++;deviceBusy=false;s.live.deviceBusy=false;setBusy(false);epoch++;if(typeof projectShareSeq==='number')projectShareSeq++;if(typeof customerShareSeq==='number')customerShareSeq++;drafts.clear();s.salesDesk=null;pendingRemote=null;s.board=null;s.ledger=null;s.roster=null;s.admin=null;s.projectShare=null;s.kakaoStage='';closeDialog();s.customerShare=null;s.deliveryArchive=null;s.addonOpen='';s.shareView=null;Object.assign(s,{project:null,canEdit:false,editor:null,versionId:'',compare:false,showVersion:false,inviteUrl:'',inviteCode:'',inviteFor:'',error:'',conflict:false,workflow:[],historyTarget:null,notificationCommentId:null,tab:'strategy',castingCode:null,castingCodeOpen:null});castingCodeSave=null;s.brands=null;s.intakeSheet=false;s.seatsSheet=false;}
function accept(result){noteFeatures(result.features);if(!result.project&&result.id&&Number.isFinite(result.revision))result={...result,project:result};if(result.project&&!result.project.studio&&result.project.id===s.project?.id)result.project.studio=s.project.studio;if(result.csrf)s.csrf=result.csrf;if(result.csrfToken)s.csrf=result.csrfToken;if(result.project){if(!s.project&&s.mode==='customer'&&!demo){s.tab='overview';s.rememberOffer=!rememberNote(result.project.id);}else if(!s.project&&s.mode==='staff'&&result.project.studio?.request)s.tab='desk';else if(!s.project&&!result.project.studio?.strategy?.revision){const versions=result.project.versions||[];if(versions.some(v=>v.kind==='final')&&result.project.stage==='delivered')s.tab='history';else if(versions.some(v=>v.kind==='preview'))s.tab='review';}s.project=result.project;/* 다른 직원 창이 초대를 새로 만들거나 끊었으면 이 창이 들고 있던 코드와 링크는 이미 끝난 것이다. 낡은 코드를 크게 보이거나 복사하지 않게 비운다(초대코드 검수 GA4). */if(s.mode==='staff'&&s.inviteFor&&(s.project.inviteExpiresAt||'')!==s.inviteFor){s.inviteUrl='';s.inviteCode='';s.inviteFor='';}if(!s.project.studio)s.project.studio={preferences:{},assets:[],references:[],concepts:[],scenes:[],sceneReviews:[],comments:[]};if(result.canEdit!==undefined)s.canEdit=!!result.canEdit;}}
function renderLive(){const box=document.querySelector('#pulse-live');if(!box)return;box.hidden=!!demo||!(s.project||s.user);if(box.hidden)return;const active=box.contains(document.activeElement)?document.activeElement.dataset?.id:null;box.innerHTML=liveView(s);if(active)Array.from(box.querySelectorAll('[data-action=open-notification]')).find(node=>node.dataset.id===active)?.focus({preventScroll:true});const badge=document.querySelector('[data-action=notifications]');if(badge){if(s.mode==='staff')badge.innerHTML=staffNotifyLabel(s.live.unreadCount||0);else badge.textContent=s.live.unreadCount?t('알림 {count}',{count:s.live.unreadCount}):t('알림');badge.setAttribute('aria-expanded',String(s.live.open));}const dot=document.querySelector('.app-header [data-more-new]');if(dot)dot.hidden=!moreNew(s);}
// 새 소식 한 줄. 결제 안내를 고쳐 다시 보냈을 때는 화면 제목(「결제해 주세요」)과 같은 말이 겹치니 바뀐 것을 말한다.
const freshLine=item=>item.type==='payment_requested'&&s.mode==='customer'&&s.project?.studio?.request?.payment?.status==='requested'?t('결제 안내가 바뀌었어요. 새 안내를 확인해 주세요.'):item.title;
function syncLive(){if(demo)return;const key=s.mode==='staff'?(s.user?`staff:${s.user.id}`:''):(s.project?`customer:${s.project.id}`:'');if(key===liveIdentity)return;live?.stop();live=null;liveIdentity=key;liveSnapshot=null;journalReadSent.clear();pendingRemote=null;deviceState=null;s.live={...s.live,deviceEnabled:false,deviceReady:false,deviceNote:t('기기 알림 상태를 확인하고 있어요.'),deviceIssue:'',deviceProgress:'',deviceUncertain:false,notifications:[],unreadCount:0,open:openNotificationsOnStart,pending:false,status:'connecting'};if(!key)return;refreshDevice();live=createLiveConnection({mode:s.mode,request,options,onSnapshot:snapshot=>{if(key!==liveIdentity)return;if((s.mode==='staff'&&snapshot.userId&&snapshot.userId!==s.user?.id)||(s.mode==='customer'&&snapshot.projectId&&snapshot.projectId!==s.project?.id)){connectionExpired();return;}liveSnapshot=snapshot;s.live.notifications=snapshot.notifications||[];s.live.unreadCount=snapshot.unreadCount||0;renderLive();fetchRemote();},onFresh:items=>{if(key!==liveIdentity)return;notice(items.length===1?freshLine(items[0]):t('새 알림 {count}개가 도착했어요.',{count:items.length}));},onStatus:status=>{s.live.status=status;renderLive();},onExpired:connectionExpired});}
const devicePath=()=>s.mode==='staff'?'/api/pulse-device-notifications':'/pulse/api/device-notifications';
const deviceScope=()=>'/pulse-app/push-'+s.mode+'/';
function pushSupport(){return deviceAvailability({...installEnvironment(),serviceWorker:'serviceWorker' in navigator,pushManager:'PushManager' in window,notification:'Notification' in window,permission:globalThis.Notification?.permission});}
async function deviceRequest(path,settings={}){const controller=new AbortController();return withDeviceDeadline(request(path,{...settings,signal:controller.signal}),{onTimeout:()=>controller.abort()});}
async function localPush(){return withDeviceDeadline((async()=>{const registration=await navigator.serviceWorker.getRegistration(deviceScope());if(!registration||new URL(registration.scope).pathname!==deviceScope())return {registration:null,subscription:null,hash:''};const subscription=await registration.pushManager.getSubscription();const digest=subscription?await crypto.subtle.digest('SHA-256',new TextEncoder().encode(subscription.endpoint)):null;return {registration,subscription,hash:digest?Array.from(new Uint8Array(digest),value=>value.toString(16).padStart(2,'0')).join(''):''};})());}
// 「이 기기 기억하기」: 서버가 알려 준 기억 상태를 보이고, 아직 아니면 현황판에 한 번 제안한다(닫으면 이 프로젝트에서는 다시 안 묻는다).
// 답이 오기 전에도 지난번에 안 대로(1은 닫음, r은 기억함) 처음부터 그려 둔다. 답이 같으면 방을 다시 그리지 않아, 문이 다가와 서고 제목이 떠오르는 첫 움직임이 끊기지 않는다.
const rememberSlot=(id=s.project?.id||'')=>'synk-pulse-remember-dismissed:'+id;
function rememberNote(id){try{return localStorage.getItem(rememberSlot(id))||'';}catch{return '';}}
function noteRemember(value){try{if(value)localStorage.setItem(rememberSlot(),value);else localStorage.removeItem(rememberSlot());}catch{}}
function applyRemember(server){if(s.mode!=='customer'||demo)return;const before=s.rememberOffer,kept=rememberNote();s.live.rememberKnown=true;s.live.remembered=!!server?.deviceConnection?.remembered;if(s.live.remembered&&!kept)noteRemember('r');else if(!s.live.remembered&&kept==='r')noteRemember('');s.rememberOffer=!s.live.remembered&&kept!=='1';if(before!==s.rememberOffer&&s.tab==='overview')redraw();}
async function refreshDevice(){
  const key=liveIdentity,requestEpoch=epoch,refreshId=++deviceRefresh,csrf=s.csrf,mode=s.mode,path=devicePath();
  if(!key||demo||deviceBusy)return;
  const valid=()=>key===liveIdentity&&requestEpoch===epoch&&refreshId===deviceRefresh&&csrf===s.csrf;
  const unsupported=pushSupport();
  if(unsupported){s.live.deviceEnabled=false;s.live.deviceNote=unsupported;s.live.deviceReady=false;if(mode==='customer'){try{const server=await deviceRequest(path);if(valid())applyRemember(server);}catch{}}renderLive();return;}
  try{
    let [server,local]=await Promise.all([deviceRequest(path),localPush()]);if(!valid())return;
    const existing=server.subscriptions?.find(item=>item.endpointHash===local.hash),migrationKey=key+':'+local.hash;
    // Carry forward only this recipient's previously explicit device opt-in.
    // Browser permission or a subscription belonging to someone else is not consent.
    if(canMigrateDevice({mode,server,local,permission:Notification.permission})&&!deviceMigrations.has(migrationKey)){
      deviceMigrations.add(migrationKey);
      // 기기 이름표(label)는 서버에 저장하는 값이라 번역하지 않는다.
      try{await deviceRequest(path,{csrf,body:{subscription:local.subscription.toJSON(),label:existing.label||'PULSE · 고객 · 내 브라우저'}});if(!valid())return;server=await deviceRequest(path);if(!valid())return;} // i18n-skip
      catch(error){deviceMigrations.delete(migrationKey);if(!valid())return;s.live.deviceIssue=t('기억한 기기 연결을 새로 하지 못했어요. 알림함을 다시 열면 다시 해 볼게요.');}
    }
    deviceState={server,local};applyRemember(server);
    const row=server.subscriptions?.find(item=>item.endpointHash===local.hash);
    s.live.deviceEnabled=!!(server.configured&&row?.enabled&&row.currentSession&&Notification.permission==='granted');
    if(s.live.deviceUncertain&&s.live.deviceEnabled&&(mode==='staff'||server.deviceConnection?.remembered)){s.live.deviceUncertain=false;s.live.deviceIssue='';notice(t('이 기기의 PULSE 알림 연결을 확인했어요.'));}
    s.live.deviceReady=!!server.configured;
    s.live.deviceNote=deviceConnectionNote({mode:s.mode,enabled:s.live.deviceEnabled,configured:server.configured,connection:server.deviceConnection});
    if(s.mode==='customer'&&s.live.deviceEnabled&&server.deviceConnection?.remembered&&server.deviceConnection.expiresAt)s.live.deviceNote+=' '+t('지금 연결은 {date}까지예요.',{date:new Date(server.deviceConnection.expiresAt).toLocaleString(intlLocale(locale()))});
    renderLive();
  }catch(error){if(valid()){s.live.deviceReady=false;s.live.deviceNote=error.message;renderLive();}}
}
async function activePushRegistration(registration){if(registration.active)return registration;const worker=registration.installing||registration.waiting;if(!worker)throw new PulseError(t('기기 알림을 준비하지 못했어요. 다시 시도해 주세요.'));await new Promise((resolve,reject)=>{const timer=setTimeout(()=>{worker.removeEventListener('statechange',check);reject(new PulseError(t('기기 알림 준비가 늦어지고 있어요. 다시 시도해 주세요.')));},12000);function check(){if(worker.state==='activated'||worker.state==='redundant'){clearTimeout(timer);worker.removeEventListener('statechange',check);worker.state==='activated'?resolve():reject(new PulseError(t('기기 알림을 준비하지 못했어요.')));}}worker.addEventListener('statechange',check);check();});return registration;}
async function enableDeviceNotices(){
  if(deviceBusy||!deviceState||!s.live.deviceReady)return;
  const key=liveIdentity,csrf=s.csrf,requestEpoch=epoch,operation=++deviceOperation,state=deviceState,mode=s.mode,path=devicePath(),scope=deviceScope(),disabling=s.live.deviceEnabled;
  const valid=()=>operation===deviceOperation&&key===liveIdentity&&csrf===s.csrf&&requestEpoch===epoch;
  const settings={csrf,staff:mode==='staff'};
  let created=null;
  // Invoke permission synchronously within the user's click, before any await.
  let permission;
  try{permission=disabling?null:Notification.permission==='granted'?Promise.resolve('granted'):Notification.requestPermission();}catch(error){s.live.deviceIssue=deviceFailureText(error,installEnvironment());renderLive();return;}
  deviceBusy=true;s.live.deviceBusy=true;s.live.deviceIssue='';s.live.deviceUncertain=false;s.live.deviceProgress=disabling?t('이 기기의 알림을 끄고 있어요.'):t('브라우저의 알림 허용 창을 확인해 주세요.');renderLive();
  try{
    if(disabling){
      const row=state.server.subscriptions?.find(item=>item.endpointHash===state.local.hash);
      if(row)await deviceRequest(path+'/'+encodeURIComponent(row.id),{...settings,method:'DELETE'});
      if(!valid())return;
      await withDeviceDeadline(state.local.subscription?.unsubscribe());
      notice(t('이 기기의 PULSE 알림을 껐어요. 앱 안 알림함은 그대로 쓸 수 있어요.'));
    }else{
      const granted=await withDeviceDeadline(permission,{message:devicePermissionTimeout({...installEnvironment(),staff:s.mode==='staff'})});
      if(!valid())return;
      if(granted!=='granted'){s.live.deviceIssue=t('알림이 허용되지 않았어요. 브라우저 알림 설정에서 허용한 뒤 다시 켜 주세요.');notice(s.live.deviceIssue);return;}
      s.live.deviceProgress=t('이 기기의 알림을 연결하고 있어요.');renderLive();
      const applicationServerKey=deviceKey(state.server.publicKey);
      const registration=await activePushRegistration(state.local.registration||await withDeviceDeadline(navigator.serviceWorker.register('./push-sw.js?mode='+mode+(mode==='customer'&&locale()==='en'?'&lang=en':''),{scope,updateViaCache:'none'})));
      if(!valid())return;
      let subscription=await withDeviceDeadline(registration.pushManager.getSubscription());
      if(!valid())return;
      if(!subscription){subscription=await withDeviceDeadline(registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey}));created=subscription;}
      if(!valid())return;
      await deviceRequest(path,{...settings,body:{subscription:subscription.toJSON(),label:'PULSE · '+(mode==='staff'?'제작자':'고객')+' · '+(/Windows/.test(navigator.userAgent)?'Windows PC':'내 브라우저')}}); // i18n-skip
      created=null;
      if(valid())notice(t('이 기기에서 PULSE 알림을 켰어요.'));
    }
  }catch(error){
    if(created&&valid()&&rejectedDeviceRegistration(error))try{await withDeviceDeadline(created.unsubscribe());}catch{}
    if(valid()){s.live.deviceUncertain=!!created&&!rejectedDeviceRegistration(error);s.live.deviceIssue=deviceFailureText(error,installEnvironment());notice(s.live.deviceIssue);}
  }finally{
    if(operation===deviceOperation){deviceBusy=false;s.live.deviceBusy=false;s.live.deviceProgress='';renderLive();if(liveIdentity)await refreshDevice();}
  }
}
navigator.serviceWorker?.addEventListener('message',async event=>{if(event.origin!==location.origin||event.data?.type!=='pulse:open-notifications'||event.data.mode!==s.mode||demo)return;const registration=await navigator.serviceWorker.getRegistration(deviceScope());if(event.source!==registration?.active)return;s.live.open=true;renderLive();live?.pull();refreshDevice();});
function canApplyRemote(){const active=document.activeElement;return !busy&&!loading&&!composing&&!dialog.open&&!premiereOpen()&&!document.hidden&&!active?.matches('input,textarea,select,[contenteditable=true]')&&!document.fullscreenElement&&!document.pictureInPictureElement&&!document.querySelector('[data-animatic-player][data-preview-playing="true"]')&&!document.querySelector('.sx-draft[data-playing="true"]')&&!Array.from(document.querySelectorAll('[data-preview-test],[data-film-player]')).some(video=>!video.paused&&!video.ended);}
// 손님이 누르지 않았는데 방을 다시 그리는 일은 여기로 온다. 누르는 중이거나 그릴 수 없으면 적어 두었다가 그릴 수 있을 때 한 번만 그린다.
function redraw(){if(!fingerDown&&canApplyRemote())render({remote:true});else archiveRedraw=true;}
function scheduleApply(){clearTimeout(applyTimer);applyTimer=setTimeout(()=>{if(!fingerDown&&canApplyRemote()){if(archiveRedraw){archiveRedraw=false;render({remote:true});}if(pendingRemote)applyRemote();else fetchRemote();}},180);}
// 손가락(마우스)이 눌려 있는 동안 화면을 갈아 끼우면 누르던 단추가 사라져 누름이 헛된다. 뗀 뒤에 그린다.
// 아이폰은 떼고 조금 뒤에야 눌림(click)을 전하고, 닿을 때의 단추가 그사이 새것으로 바뀌었으면 누름을 버린다. 눌림이 오거나 반 초가 지날 때까지는 아직 누르는 중으로 본다.
let fingerDown=false;let liftTimer=0;
const lifted=()=>{clearTimeout(liftTimer);liftTimer=0;fingerDown=false;if(pendingRemote||archiveRedraw)scheduleApply();},lifting=ms=>{clearTimeout(liftTimer);liftTimer=setTimeout(lifted,ms);};
document.addEventListener('pointerdown',event=>{if(event.isPrimary===false)return;clearTimeout(liftTimer);liftTimer=0;fingerDown=true;},true);
const clicked=()=>{if(liftTimer)lifting(0);};
document.addEventListener('pointerup',event=>{if(event.isPrimary===false||!fingerDown)return;lifting(500);document.addEventListener('click',clicked,{capture:true,once:true});},true);
document.addEventListener('pointercancel',event=>{if(event.isPrimary!==false)lifted();},true);
window.addEventListener('blur',lifted);
// 마우스로 스크롤 막대를 잡았다 놓으면 뗐다는 소식이 오지 않는 브라우저가 있다. 단추를 누르지 않은 채 움직이면 뗀 것이다.
document.addEventListener('pointermove',event=>{if(fingerDown&&!liftTimer&&event.pointerType==='mouse'&&!event.buttons)lifted();},{passive:true});
// 담당자 쪽 저장이라 손님에게 보이는 것이 그대로면 판 번호와 csrf만 바로 갈고 그리지 않는다(글을 쓰거나 영상을 보는 중이어도 된다).
function quietRemote(pending){
  if(s.mode!=='customer'||busy||loading||s.error||!pending.result?.project||!s.project||pending.result.project.id!==s.project.id||!current(pending.stamp)||Number(pending.result.project.revision)<Number(s.project.revision)||main.querySelector('[data-project-revision]')||roomFace(pending.result.project)!==roomFace(s.project))return false;
  const was=s.project.revision;pendingRemote=null;accept(pending.result);s.live.pending=false;renderLive();
  // 열어 둔 수령 확인 창은 연 때의 판 번호를 쥐고 있다. 파일과 안내가 그대로면 번호도 함께 간다(12-25 검수): 담당자의 내부 저장 때문에 「납품 내용이 바뀌었어요」라고 하지 않게.
  for(const form of dialog.querySelectorAll('form[data-form="confirm-delivery"]'))if(Number(form.dataset.revision)===was)form.dataset.revision=String(s.project.revision);
  return true;
}
function applyRemote(){if(!pendingRemote||quietRemote(pendingRemote)||fingerDown||!canApplyRemote())return;const pending=pendingRemote;pendingRemote=null;s.live.pending=false;if(!current(pending.stamp))return;if(pending.result?.project){if(Number(pending.result.project.revision)<Number(s.project?.revision)){renderLive();return;}const showing=main.querySelector('#review-video')?.dataset.version||s.versionId;if(showing)s.versionId=showing;accept(pending.result);if(pending.workflow)s.workflow=pending.workflow;}if(pending.workspace)s.workspace=pending.workspace;s.live.pending=false;s.error='';s.conflict=false;s.reloadFailed=false;render({remote:true});if(s.ledger)void recheckLedger({force:true});}
async function fetchRemote(){if(!liveSnapshot||demo)return;if(busy||loading||autoFetching){autoAgain=true;return;}const stamp=projectStamp(),target=s.project?projectRevision(liveSnapshot,s.project.id,s.mode):null;if(s.project&&(target===undefined||Number(target)<=Number(s.project.revision))){if(target===undefined&&s.mode==='staff')connectionExpired();return;}const workspaceSignature=s.mode==='staff'&&!s.project?JSON.stringify(liveSnapshot.projects||[]):null;if(workspaceSignature!==null&&s.live.workspaceSignature===workspaceSignature)return;autoFetching=true;autoAgain=false;try{if(s.project){const result=await request(s.mode==='staff'?staffPath('/studio'):'/pulse/api/project');if(!current(stamp))return;if(result.project?.id!==s.project.id){connectionExpired();return;}const waiting=pendingRemote?.result?.project;if(Number(result.project?.revision)<Number(s.project.revision)||waiting&&Number(result.project?.revision)<Number(waiting.revision))return;let workflow=null;if(s.mode==='staff'){const response=await request('/api/client-workflow');if(!current(stamp))return;workflow=response.items||[];}pendingRemote={stamp,result,workflow};}else if(s.mode==='staff'&&s.user){const workspace=await request('/api/client-projects');if(!current(stamp))return;pendingRemote={stamp,workspace};s.live.workspaceSignature=workspaceSignature;}s.live.pending=!!pendingRemote;renderLive();applyRemote();}catch(error){if(current(stamp)){if(error.status===401||error.status===403||error.status===404)connectionExpired();else{s.live.status='reconnecting';renderLive();}}}finally{autoFetching=false;if(autoAgain){autoAgain=false;scheduleApply();}}}
document.addEventListener('compositionstart',()=>{composing=true;});document.addEventListener('compositionend',()=>{composing=false;scheduleApply();});document.addEventListener('focusout',scheduleApply);dialog.addEventListener('close',scheduleApply);document.addEventListener('visibilitychange',scheduleApply);window.addEventListener('focus',scheduleApply);document.addEventListener('fullscreenchange',scheduleApply);document.addEventListener('leavepictureinpicture',scheduleApply,true);
async function fetchWorkflow(){if(s.mode!=='staff')return;try{const stamp=projectStamp(),result=await request('/api/client-workflow');if(current(stamp))s.workflow=result.items||[];}catch{if(s.project)notice('내부 검토 상태를 불러오지 못했어요. 「최신 내용 불러오기」를 눌러 주세요.');}} // i18n-skip
async function loadProject(id){const requestEpoch=epoch;const result=await request(s.mode==='staff'?`/api/client-projects/${encodeURIComponent(id)}/studio`:'/pulse/api/project');if(requestEpoch!==epoch)return;if(s.mode==='customer'&&s.project&&result.project?.id!==s.project.id){resetContext({preserveInvite:true});accept(result);render();notice(t('다른 프로젝트로 연결돼서 이전 프로젝트와 쓰던 글을 닫았어요.'));return;}accept(result);if(s.mode==='staff'){await fetchWorkflow();if(typeof projectShareSeq==='number'){const seq=++projectShareSeq;const keepUrl=s.projectShare?.projectId===id?s.projectShare.url:'';request(`/api/client-projects/${encodeURIComponent(id)}/share`).then(sh=>{if(s.project?.id===id&&seq===projectShareSeq){s.projectShare={projectId:id,...sh,url:sh?.active?keepUrl:''};redraw();}}).catch(()=>{});}}}
// 새 의뢰 접수 스위치(운영 조각 3) · 운영 설정(계좌·카톡 템플릿): 직원 첫 화면에 상태를 함께 읽는다. 옛 서버(404) · 못 읽음이면 스위치를 그리지 않는다.
let staffIntakeAt=0;
async function loadWorkspace(){const requestEpoch=epoch,[result,intake,ops]=await Promise.all([request('/api/client-projects'),request('/api/settings/pulse-capacity').catch(()=>null),request('/api/pulse/ops-settings').catch(()=>null)]);if(requestEpoch!==epoch)return;s.workspace=result;s.staffIntake=['open','paused'].includes(intake?.state)?intake:null;s.opsSettings=ops||null;staffIntakeAt=Date.now();}
// 다른 기기에서 쉬었거나 다시 여는 날에 저절로 열린 것이 열려 있던 직원 화면에도 보이게, 화면으로 돌아올 때 다시 읽는다(30초 안에는 다시 묻지 않는다). 쓰는 중이면 다음 기회에 그린다.
const staffIntakeKey=intake=>JSON.stringify([intake?.state,intake?.pausedUntil,intake?.pauseNote,intake?.pauseNoteEn,intake?.reopened,intake?.canEdit,intake?.seats,intake?.held,intake?.seatsNow]);
// 제작 자리(운영 조각 6-B): 직원 창에 붙일 숫자 — 이 건 종류의 제작 중/자리 · 대기. 서버가 프로젝트에 자리 표(seats)를 실을 때만.
const seatCount=p=>{const kind=p?.studio?.request?.answers?.package==='photo'?'photo':'video',k=p?.seats?.[kind],q=p?.seats?.queue;return k?`${kind==='photo'?'사진':'영상'} ${k.used}/${k.total}${q?` · 대기 ${q.used}/${q.total}`:''}`:'';}; // i18n-skip
async function recheckStaffIntake({force=false}={}){
  if(s.mode!=='staff'||!s.user||demo||!s.staffIntake||!force&&(busy||loading||Date.now()-staffIntakeAt<30000))return;
  staffIntakeAt=Date.now();const who=s.user.id,intake=await request('/api/settings/pulse-capacity').catch(()=>null);
  if(s.user?.id!==who||!['open','paused'].includes(intake?.state)||staffIntakeKey(intake)===staffIntakeKey(s.staffIntake))return;
  if(force){s.staffIntake=intake;return;}
  // 그릴 수 있을 때만 바꾼다 — 못 그리면 다음 화면 복귀 때 다시 읽게 묶음 시각을 푼다.
  if(canApplyRemote()){s.staffIntake=intake;render({remote:true});}else staffIntakeAt=0;
}
// form: 「접수 쉬기」 폼 — 성공하면 적어 둔 안내 · 날짜를 쓰던 글에서 지운다(다른 직원 폼과 같다 — 남기면 나갈 때 「보내지 않은 글」 확인이 뜨고 다시 받은 뒤 폼이 지난 글로 펼쳐진다).
// 폼 없이(「다시 받기」) 성공해도 쉬기 칸에 쓰던 글은 지운다 — 쉬는 중 고치기 칸을 연 채 다시 받으면 칸만 닫히고 글이 남던 길. 열쇠의 프로젝트 칸은 어디서 눌렀는지에 따라 달라 끝으로 찾는다.
async function intakeSave(body,message,form=null){if(busy||loading||s.mode!=='staff')return;const key=form?draftKey(form):'',revision=drafts.get(key)?.revision;setBusy(true);try{const result=await request('/api/settings/pulse-capacity',{...options(),body});s.staffIntake=['open','paused'].includes(result?.state)?result:null;s.intakeSheet=false;staffIntakeAt=Date.now();if(key)clearDraft(key,revision);else for(const k of drafts.keys())if(k.endsWith(':intake-pause:'))drafts.delete(k);render();notice(message);}catch(error){notice(error.message);}finally{setBusy(false);}}
// 제작 자리(운영 조각 6-B): 자리 수 셋 · 손으로 잡은 자리 더하기 · 풀기. 응답은 접수 설정 전체라 머리 띠 · 첫 화면 줄이 함께 바뀐다. 자리 수를 저장하면 칸을 닫고, 잡은 자리를 고치면 칸을 연 채 둔다.
async function seatsSave(part,body,message,{form=null,close=false}={}){if(busy||loading||s.mode!=='staff')return;const key=form?draftKey(form):'',revision=drafts.get(key)?.revision;setBusy(true);try{const result=await request('/api/settings/pulse-capacity/'+part,{...options(),body});s.staffIntake=['open','paused'].includes(result?.state)?result:null;if(close)s.seatsSheet=false;staffIntakeAt=Date.now();if(key)clearDraft(key,revision);render();notice(message);}catch(error){notice(error.message);}finally{setBusy(false);}}
// 직원 기록 · 프로젝트 바로 열기(아래 넷)는 직원 화면(늘 한국어)이라 번역하지 않는다.
function readStaffHistoryTarget(search){
  const params=new URLSearchParams(search),keys=[...params.keys()],uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const kind=params.has('comment')?'comment':params.has('review')?'review':'';
  if(!kind||params.get('mode')!=='staff'||params.get('tab')!=='history'||keys.length!==4||new Set(keys).size!==keys.length||keys.some(key=>!['mode','project','tab',kind].includes(key))||!uuid.test(params.get('project')||'')||!uuid.test(params.get(kind)||''))return null;
  return {projectId:params.get('project'),kind,id:params.get(kind)};
}
function staffHistoryRecordId(project,target){
  if(!target||project?.id!==target.projectId||!['comment','review'].includes(target.kind))return '';
  const records=target.kind==='comment'?project.studio?.comments:project.studio?.sceneReviews;
  return Array.isArray(records)&&records.some(record=>record.id===target.id)?'pulse-history-'+target.kind+'-'+target.id:'';
}
function focusInitialStaffHistory(){
  const target=s.historyTarget;s.historyTarget=null;
  if(s.mode!=='staff'||s.tab!=='history'||!target)return;
  const id=staffHistoryRecordId(s.project,target),record=id&&main.querySelector('#'+id);
  if(!record){notice('연결한 의견을 찾지 못했어요. 이 프로젝트의 기록에서 찾아봐 주세요.');return;} // i18n-skip
  record.classList.add('notification-target');record.focus({preventScroll:true});record.scrollIntoView({block:'center',behavior:'auto'});
}
async function openInitialStaffProject(){const id=initialStaffProject;if(!id||s.mode!=='staff'||!s.user)return;initialStaffProject='';staffReturnSearch='';const requestEpoch=epoch,userId=s.user.id,sceneId=initialStaffScene,historyTarget=initialStaffHistory;initialStaffScene='';initialStaffHistory=null;if(!s.workspace?.projects?.some(project=>project.id===id)){notice('이 프로젝트를 찾을 수 없거나 볼 권한이 없어요. 목록에서 골라 주세요.');return;}await loadProject(id);if(requestEpoch!==epoch||s.user?.id!==userId)return;s.tab=initialStaffTab==='scenes'?'storyboard':['desk','studio','results','strategy','direction','concepts','storyboard','review','history'].includes(initialStaffTab)?initialStaffTab:(s.project?.studio?.request?'desk':'strategy');if(historyTarget&&s.tab==='history'){if(staffHistoryRecordId(s.project,historyTarget))s.historyTarget=historyTarget;else notice('연결한 의견을 찾지 못했어요. 이 프로젝트의 기록에서 찾아봐 주세요.');}if(sceneId&&s.tab==='storyboard'){if(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(sceneId)&&s.project?.id===id&&s.project.studio?.scenes?.some(scene=>scene.id===sceneId))pendingInitialScene=sceneId;else notice('연결한 장면을 찾지 못했어요. 장면 목록에서 찾아봐 주세요.');}} // i18n-skip
function focusInitialStaffScene(){if(!pendingInitialScene)return;const id=pendingInitialScene;pendingInitialScene='';if(s.mode!=='staff'||s.tab!=='storyboard'||!s.project?.studio?.scenes?.some(scene=>scene.id===id))return;const card=main.querySelector('#scene-'+id);if(card){card.setAttribute('tabindex','-1');card.focus({preventScroll:true});card.scrollIntoView({block:'center',behavior:'auto'});}}
// 메일 코드로 다시 열기(판 4): 서버가 켜졌다고 알릴 때만 다시 열기 판에 메일 칸을 보인다. 메일의 「?open=mail」로 왔으면 판을 열어 둔다(주소창에서는 지운다).
let mailOpenAvailable=null,mailOpenChecking=false,mailOpenAgain=false,mailOpenAsked=false,mailEmail='',mailChoices=null;
// 메일의 「?open=mail」은 확인이 끝난 뒤 지금 붙어 있는 첫 화면에서 한 번만 판을 연다. 첫 화면이 다시 붙는 사이에 확인이 끝나면 다음에 붙을 때 연다.
// 메일 코드가 꺼져 있거나 확인이 실패해도 판은 연다(링크 칸만 보인다).
// 첫 화면(1쪽 문 판)은 메일 양식을 보인 채 확인을 기다린다 — 꺼졌거나 확인이 실패하면 문 판이 메일 양식을 숨기고 링크 칸을 편다(entryHandle.mail).
function applyMailOpen(){const box=document.querySelector('[data-entry-mail]');if(!box||!entryHandle||mailOpenChecking)return;entryHandle.mail?.(!!mailOpenAvailable);if(OPEN_MAIL&&!mailOpenAsked){mailOpenAsked=true;entryHandle.openInvite?.();}}
function mailOpenCheck(){if(demo||filmDemo||s.mode!=='customer')return;if(mailOpenAvailable!==null){applyMailOpen();return;}if(mailOpenChecking)return;mailOpenChecking=true;mailOpenAgain=false;request('/pulse/api/mail-open',{limit:8000}).then(result=>{mailOpenChecking=false;mailOpenAvailable=!!result?.available;applyMailOpen();},()=>{mailOpenChecking=false;if(mailOpenAgain)mailOpenCheck();else applyMailOpen();});}
// 같은 폼이 주소 → 여섯 자리 → (둘 이상이면) 고르기로 넘어간다. 답 · 실패는 판 안 알림으로.
function mailStep(form,name){form.dataset.step=name;const to=form.querySelector('[data-mail-to]');if(to)to.textContent=mailEmail;form.querySelectorAll('[data-mail-step]').forEach(el=>{el.hidden=el.dataset.mailStep!==name;});const help=form.querySelector('[data-mail-help]');if(help)help.hidden=name!=='code';const go=form.querySelector('[data-mail-go]');if(go){go.textContent=name==='email'?t('코드 받기'):t('열기',null,'open');go.closest('button').hidden=name==='pick';}}
// 알림 명단 등록(운영 조각 6-C): 대기까지 찬 첫 화면의 메일 한 칸. 이제 열려 있거나 메일이 꺼졌으면 접수 상태를 새로 읽어 그에 맞는 안내 · 시작 단추를 세운다.
async function waitlistStep(form,values){
  const email=String(values.email||'').trim();
  if(!isMail(email)){notice(t('이메일 주소를 확인해 주세요.'));form.querySelector('[name=email]')?.focus();return;}
  setBusy(true);
  // 보내는 동안 단추가 잠겨 초점이 문서로 빠진다 — 끝나면 초점을 돌린다: 남겼으면 안내 자리(「알림을 걸어 두었어요」를 읽게),
  // 못 남겼으면 칸이 그대로면 주소 칸, 그 사이 열려 안내가 숨었으면 같은 자리의 「광고 의뢰하기」, 쉬기 · 메일 꺼짐 안내로 바뀌었으면 그 안내 자리(카본 A2).
  const slot=form.closest('[data-paused]');let back=null;
  try{await request('/pulse/api/waitlist',{body:{email,locale:locale()==='en'?'en':'ko',website:values.website||''}});waitlistDone=email;waitlistDoneAt=Date.now();hideNotice();render();back=slot;}
  catch(error){notice(error.message);if(error.code==='SYNK_PULSE_WAITLIST_OPEN'||error.code==='SYNK_PULSE_INTAKE_PAUSED'||error.code==='SYNK_PULSE_WAITLIST_OFF'){const intake=await readIntake({fresh:true});if(intake&&!s.project){s.intake=intake;render();}}
    back=form.isConnected&&!slot?.hidden?form.querySelector('[name=email]'):slot?.hidden?document.querySelectorAll('[data-entry="start"]')[[...document.querySelectorAll('[data-paused]')].indexOf(slot)]:slot;}
  finally{setBusy(false);back?.focus({preventScroll:true});}
}
// 코드를 받은 손님은 메일을 보러 다녀온다. 그 사이 휴대폰이 뒤에 둔 창을 버렸거나, 메일 앱 안에서 열린 창을 닫고 메일의 단추를 다시 누르면 앱이 처음부터 뜬다. 메일을 다시 적게 하면 그때 나가는 새 코드가 방금 읽고 온 코드를 못 쓰게 한다(12-26).
// 그래서 코드가 살아 있는 10분(pulse-mail-open.mjs CODE_MS) 동안만 적은 메일을 이 기기에 적어 두고, 다시 뜨면 그 코드 칸에 선다. 코드를 쓰거나, 방이 열리거나, 다른 주소로 다시 받거나, 10분이 지나면 지운다.
const MAIL_SENT_MS=10*60000;
const keepMailSent=email=>{try{if(email)localStorage.setItem(MAIL_SENT,JSON.stringify({email,at:Date.now()}));else localStorage.removeItem(MAIL_SENT);}catch{}};
function mailSentTo(){try{const kept=JSON.parse(localStorage.getItem(MAIL_SENT)||'null'),age=Date.now()-Number(kept?.at);if(typeof kept?.email==='string'&&kept.email&&age>=0&&age<MAIL_SENT_MS)return kept.email;if(kept)keepMailSent('');}catch{keepMailSent('');}return '';}
let mailBack=true; // 켠 뒤 처음 서는 첫 화면에서만 칸을 펴 드린다. 의뢰서나 예시를 닫고 돌아온 첫 화면에서는 코드 칸을 갖춰만 둔다
function resumeMail(){const first=mailBack,form=document.querySelector('[data-form=mail-open]'),email=form?.dataset.step==='email'?mailSentTo():'';mailBack=false;if(!email)return;mailEmail=email;form.querySelector('[name=email]').value=email;mailStep(form,'code');if(first&&!startRequest&&!filmDemo){mailOpenAsked=true;entryHandle.openInvite?.();}}
async function mailOpenStep(form,values){
  const step=form.dataset.step||'email';setBusy(true);
  try{
    if(step==='email'){const email=String(values.email||'').trim();if(!isMail(email)){notice(t('이메일 주소를 확인해 주세요.'));form.querySelector('[name=email]')?.focus();return;}await request('/pulse/api/mail-open',{body:{email,website:values.website||''},limit:15000});mailEmail=email;keepMailSent(email);mailStep(form,'code');form.querySelector('[name=code]')?.focus();return;}
    if(step==='code'){const code=String(values.code||'').replace(/\s+/g,'');if(!/^\d{6}$/.test(code)){notice(t('메일 주소와 여섯 자리 코드를 확인해 주세요.'));form.querySelector('[name=code]')?.focus();return;}const result=await askAgain(()=>request('/pulse/api/mail-open/verify',{body:{email:mailEmail,code},headers:{'X-Pulse-Attempt':mailAttempt(code)},limit:15000}));keepMailSent('');if(result?.choices){mailChoices=result.choices;const box=form.querySelector('[data-mail-step=pick]');box.innerHTML=`<p class="sx-small">${esc(t('어느 의뢰를 열까요?'))}</p>${result.choices.projects.map(item=>`<button type="button" class="sx-quiet" data-action="mail-pick" data-id="${esc(item.id)}">${esc(item.title)}${item.number?` <span class="sx-no">${esc(item.number)}</span>`:''}</button>`).join('')}`;mailStep(form,'pick');box.querySelector('button')?.focus();return;}await openedByMail(result);}
  }catch(error){notice(error.message);}finally{setBusy(false);}
}
// 서버가 코드를 받아 방을 열었는데 답이 오다 끊길 수 있다(지하, 엘리베이터). 코드는 한 번만 쓸 수 있어, 그대로 두면 다시 누른 손님에게 코드가 틀렸다고 말한다.
// 그래서 끊기면 같은 시도의 표(mailAttempt)로 한 번 더 묻고, 서버는 같은 표에 같은 답을 준다(pulse-mail-open.mjs). 손님이 조금 뒤에 다시 누르셔도 같은 표다.
// 방을 대신 읽어 짐작하지 않는다. 이 창이 쥐고 있던 다른 방이 열릴 수 있다(12-26 검수).
let mailTry={of:'',mark:''};
function mailAttempt(code){const of=mailEmail+' '+code;if(mailTry.of!==of)mailTry={of,mark:freshKey()};return mailTry.mark;}
const askAgain=ask=>ask().catch(error=>{if(!error?.offline)throw error;return ask();});
// 확인과 고르기의 답(opened)에 그 방이 이미 실려 온다. 방을 다시 묻지 않고 받은 것으로 연다. 다시 물으면 그사이 연결이 끊기거나, 다른 창에서 바뀐 방이 열린다(12-26 검수).
async function openedByMail(opened){
  mailTry={of:'',mark:''}; // 답을 받았으니 이 시도는 끝났다. 연결을 닫은 뒤 같은 코드로 다시 열리지 않는다
  const kept=keptDrafts;hideNotice();resetContext();keptDrafts=kept;booting=true;render();await start('',{got:opened});
  mailEmail='';mailChoices=null;
  const form=s.project?null:document.querySelector('[data-form=mail-open]');if(form)mailStep(form,'email');
}
// 들어가는 순간(시안 A, 2026-11-24): 첫 화면이 붙은 채 메일 코드 · 받은 링크로 열리면 복도가 이 모델에게 멈춘 뒤 방을 그린다(film-home arrive — 1.8초 안에 끝난다).
// 모델은 고르거나 받아들인 모델 → 방향 제안의 모델 → 열린 모델 제안. 모르면 바로 방으로.
function arrivalModel(p){const r=p?.studio?.request;if(!r)return '';return castingOf(r,p.studio?.strategy?.data?.castingSelection).modelId||r.directionProposal?.modelId||(r.modelProposal?.status==='open'?r.modelProposal.modelId:'')||'';}
async function start(invite='',{manual=false,sent=null,got=null}={}){/* sent: 방금 보낸 의뢰의 접수증. 이 브라우저가 그사이 다른 방을 쥐었어도 보낸 그 방을 연다. got: 접수증을 닫기 전에 이미 받아 둔 그 방 */if(initialShare){const tok=initialShare;initialShare='';return openSharedView(tok);}if(filmDemo)return;if(busy||loading)return;if(invite)closeFlow();if((invite||OPEN_MAIL)&&s.mode==='customer'&&!entryHandle)keepHeld(invite||HELD_MAIL);loading=true;const requestEpoch=epoch;try{if(s.mode==='staff'){const result=await request('/api/me');if(requestEpoch!==epoch)return;booting=false;if(!result.user){s.user=null;s.opsSettings=null;s.csrf='';render();return;}if(s.user&&s.user.id!==result.user.id){resetContext();s.opsSettings=null;}s.user=result.user;s.csrf=result.csrfToken||'';await loadWorkspace();if(requestEpoch!==epoch)return;await openInitialStaffProject();}else{const result=invite?await request('/pulse/api/open',{body:{invite},limit:15000}):got||await openSent(sent);if(requestEpoch!==epoch)return;writeSessionShare('');await applyLocale(result.features);if(requestEpoch!==epoch)return;localeScreen=result.project?.id||'';roomUnsure=false;holdRoom(false);accept(result);s.entryError=null;if(entryHandle&&s.project){await Promise.all([entryHandle.arrive(arrivalModel(s.project),{title:s.project.title||''}),s.mode==='customer'?ensureLegacyCss():null]);if(requestEpoch!==epoch)return;}}booting=false;s.error='';s.conflict=false;s.reloadFailed=false;const restored=restoreKeptDrafts();render();if(restored)notice(t('다시 연결했어요. 쓰던 글이 그대로 남아 있어요.'));}catch(error){if(requestEpoch!==epoch)return;const quiet=s.roomHeld&&!booting;booting=false;roomUnsure=error.status!==401&&error.status!==403;if(!roomUnsure){s.user=null;s.opsSettings=null;s.project=null;s.csrf='';}/* kept: 방을 쓰던 기기가 켤 때. held: 끊겼거나 서버가 쉬어 방이 있는지 모르니 하늘에서 기다린다(스스로 다시 열어 본 것이면 화면은 그대로 둔다). 저희 메일의 단추(OPEN_MAIL)로 온 손님도 맡긴 일이 있는 분이다 */const kept=s.mode==='customer'&&!invite&&hadRoom(),held=s.mode==='customer'&&!entryHandle&&(!!invite||kept||OPEN_MAIL)&&(!!error.offline||error.status>=500);if(held&&quiet){holdRoom(true,invite);return;}if(s.mode==='customer'){if(held)s.entryError=null;else if(invite)s.entryError=error.status===401||error.status===403?(/^[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}$/.test(invite)?{title:k('이 초대코드로는 열 수 없어요'),text:k('초대코드를 다시 확인해 주세요. 기한이 지났으면 담당자에게 새 코드를 받아 주세요.')}:{title:k('이 링크로는 열 수 없어요'),text:k('링크가 끝났거나 새 링크로 바뀌었을 수 있어요. 의뢰서에 적은 메일을 입력하거나 담당자에게 새 링크를 요청해 주세요.'),plain:k('링크가 끝났거나 새 링크로 바뀌었을 수 있어요. 담당자에게 새 링크를 요청해 주세요.')}):{title:k('프로젝트를 열지 못했어요'),text:error.message};else if(manual||error.status===409)s.entryError=error.status===401||error.status===409?{title:k('이 기기에 연결된 프로젝트가 없어요'),text:k('의뢰서에 적은 메일이나 받은 초대코드, 링크를 아래 칸에 넣어 주세요. 「이 기기 기억하기」를 켜 둔 기기라면 30일 동안 코드 없이 열려요.'),plain:k('담당자에게 받은 초대코드나 링크를 아래 칸에 넣어 주세요. 「이 기기 기억하기」를 켜 둔 기기라면 30일 동안 코드 없이 열려요.')}:{title:k('연결을 확인하지 못했어요'),text:error.message};/* 끊긴 때와 기다리는 화면은 이 기기가 아는 언어로 바로 선다. 언어를 묻는 요청도 같이 멎는다 */await(error.offline||held?applyLocale(null):screenLocale());if(requestEpoch!==epoch)return;}holdRoom(held,invite);render();/* 연결이 끝난 기기(기억하기를 켜지 않고 하루가 지남): 메일만 넣으면 열리는 「내 광고 방」 칸을 펴 둔다 */if(kept&&error.status===401&&!manual&&!flow&&!flowOpening)entryHandle?.openInvite?.();if((invite||error.status!==401)&&!s.entryError&&!held)notice(t(error.message));}finally{loading=false;scheduleInviteNavigation();if(booting){booting=false;render();}}}
// 같은 프로젝트로 다시 연결되면 보관해 둔 쓰던 글을 되살린다. 다른 프로젝트면 버린다.
// 연결이 끝날 때(connectionExpired)의 입장 알림 두 줄은 한국어 원문 그대로 담고 그릴 때 옮긴다(localizeEntryError — 이 줄은 번역 틀 없이 도는 시험이 있다). 직원 알림은 한국어다.
function restoreKeptDrafts(){const kept=keptDrafts;keptDrafts=null;if(!kept||s.mode!=='customer'||kept.projectId!==s.project?.id||!kept.entries.size)return false;for(const [key,entry] of kept.entries)if(!drafts.has(key))drafts.set(key,entry);return true;}
function connectionExpired(){closeFlow();closePremiere();const keep=s.mode==='customer'&&!demo&&s.project&&drafts.size?{projectId:s.project.id,entries:new Map(drafts)}:null;resetContext();s.opsSettings=null;s.user=null;s.workspace=null;s.csrf='';if(s.mode==='customer'){keptDrafts=keep;s.entryError={title:'연결이 끝나 프로젝트를 닫았어요',text:keep?'의뢰서에 적은 메일이나 받은 초대코드, 링크를 아래 칸에 넣어 다시 열면, 쓰던 글이 그대로 남아 있어요. 이 창을 닫으면 쓰던 글은 사라져요.':'의뢰서에 적은 메일이나 받은 초대코드, 링크를 아래 칸에 넣어 주세요.',plain:keep?'받은 초대코드나 링크를 아래 칸에 넣어 다시 열면, 쓰던 글이 그대로 남아 있어요. 이 창을 닫으면 쓰던 글은 사라져요.':'받은 초대코드나 링크를 아래 칸에 넣어 주세요.'};}render();if(s.mode!=='customer')notice('연결이 끝났거나 권한이 바뀌어 프로젝트를 닫았어요. 다시 로그인해 주세요.');} // i18n-skip
async function refresh(){if(busy||loading)return;loading=true;const stamp=projectStamp();try{if(s.mode==='staff'){const me=await request('/api/me');if(!current(stamp))return;if(!me.user||me.user.id!==s.user?.id){resetContext();s.opsSettings=null;s.user=me.user||null;s.csrf=me.csrfToken||'';if(s.user)await loadWorkspace();render();notice('로그인 계정이 바뀌어 이전 프로젝트를 닫았어요.');return;}s.csrf=me.csrfToken||s.csrf;}if(s.project){await loadProject(s.project.id);await recheckStaffIntake({force:true});}else if(s.user)await loadWorkspace();if(s.mode==='staff'&&s.project&&current(stamp)){const ops=await request('/api/pulse/ops-settings').catch(()=>null);if(current(stamp)&&ops)s.opsSettings=ops;}if(!current(stamp))return;s.error='';s.conflict=false;s.reloadFailed=false;render();notice(t('최신 내용을 불러왔어요. 쓰던 글은 그대로 있어요.'));}catch(error){if(current(stamp)){if(error.status===401||error.status===403)connectionExpired();else{s.error=error.message;s.reloadFailed=true;render();notice(error.message);}}}finally{loading=false;scheduleInviteNavigation();}} // i18n-skip
// stuck: 상영 위에서 새 내용 탓에 막혔을 때 부른 쪽이 먼저 할 말이 있으면 하는 자리(했으면 참).
async function mutate(operation,{form=null,message=t('저장했어요.'),after,workflowAction=null,landed=null,taken=null,stuck=null}={}){if(busy||loading)return false;if(!editable()&&s.project&&!(s.mode==='staff'&&workflowAction&&s.workflow.some(row=>row.projectId===s.project.id&&row.messageId===workflowAction.messageId&&row.actions?.some(action=>action.action===workflowAction.action)))){notice(t('이 프로젝트는 보기만 할 수 있어요.'));return false;}const stamp=projectStamp(),key=form?draftKey(form):'',revision=drafts.get(key)?.revision,seen=s.project;setBusy(true);dialog.querySelector('[data-mutation-error]')?.remove();let committed=false;try{const result=await(landed?sure(operation,landed):operation());if(!current(stamp))return false;committed=true;accept(result||{});if(key)clearDraft(key,revision);s.error='';s.conflict=false;s.reloadFailed=false;if(after)await after(result||{});if(!current(stamp))return true;if(s.mode==='staff'&&s.project)await loadProject(s.project.id);render();notice(typeof message==='function'?message(result||{}):message);return true;}catch(error){if(current(stamp)){if(error.status===401||error.status===403)connectionExpired();else if(!committed&&s.project!==seen&&typeof taken?.()==='string')leftOver(taken(),key);else{const stale=!committed&&s.mode==='customer'&&(/그사이 다른 창이나 고객이 내용을 바꿨어요/.test(error.message)||error.message===t('그사이 다른 창이나 고객이 내용을 바꿨어요. 새로 불러온 뒤 다시 저장해 주세요.'));s.error=committed?t('저장은 됐지만 최신 화면을 불러오지 못했어요. 「최신 내용 불러오기」를 눌러 주세요.'):stale?t('그사이 새 소식이 생겼어요(답이 도착했거나 담당자가 내용을 바꿨어요). 「최신 내용 불러오기」를 누른 뒤 다시 보내 주세요. 쓰던 글은 그대로 있어요.'):error.message;s.conflict=error.status===409;s.reloadFailed=!!committed;if(premiereOpen())stuckAbove({fresh:stale&&s.project!==seen,stuck:s.project!==seen?stuck:null});else{render();if(!showMutationError(s.error))notice(s.error);}}}return false;}finally{if(stamp.epoch===epoch)setBusy(false);}}
function studioAction(action,values={}){return roomPost(s.mode==='staff'?staffPath('/studio'):'/pulse/api/studio',{...values,action});}
function projectAction(action,values={}){return roomPost('/pulse/api/action',{...values,action});}
// 손님이 누른 사이 담당자 쪽 저장으로 판 번호만 올라갔으면(보이는 것이 그대로면) 새 번호로 한 번 다시 보낸다.
// 보이는 것이 달라졌으면 보내지 않고 새 내용을 싣는다. 못 본 내용에 답하게 하지 않는다(mutate가 새 화면을 그리고 까닭을 말한다).
const roomStale=error=>{const line=k('그사이 다른 창이나 고객이 내용을 바꿨어요. 새로 불러온 뒤 다시 저장해 주세요.');return studioStale(error)||error?.status===409&&!error.code&&(error.message===line||error.message===t(line));};
async function roomPost(path,body){
  const send=()=>request(path,{...options(),body:{...body,revision:s.project.revision}});
  if(s.mode!=='customer'||demo||filmDemo)return send();
  const seen=s.project,stamp=projectStamp();
  try{return await send();}
  catch(error){
    if(!roomStale(error))throw error;
    const fresh=await request('/pulse/api/project').catch(()=>null);
    if(!fresh?.project||!current(stamp)||fresh.project.id!==s.project?.id)throw error;
    const same=roomFace(fresh.project)===roomFace(seen);accept(fresh);if(!same)throw error;
    return send();
  }
}
// 새로 받은 방에 남은 답이 방금 보낸 그 답인가(12-25 검수). 「답이 생겼다」만 보면, 함께 보는 분이 먼저 보낸 답을 내 것으로 알고 보냈다고 말하며 쓰던 글을 지운다.
const saidSame=(now,sent)=>Object.entries(sent).every(([key,value])=>String(now?.[key]??'').trim()===String(value??'').trim());
// 함께 보는 분이 먼저 답해 보낼 곳이 사라진 글: 「나눈 말」의 쓰던 글로 옮기고 그 칸을 연다(방을 그린 뒤, mountScreens). 거기 쓰던 글이 있으면 그 뒤에 잇는다. 글 없이 고르기만 하셨으면 알리기만 한다.
// 길어도 자르지 않는다: 한 번에 갈 수 있는 길이를 넘으면 보낼 때 나눠 보낸다(아래 support).
function leftOver(text,key='',{late=false,plain=false}={}){
  const wrote=String(text||'').trim();s.error='';s.conflict=false;s.reloadFailed=false;if(key)drafts.delete(key);
  if(wrote){const to=draftKey({dataset:{form:'support'}}),was=drafts.get(to);drafts.set(to,{...was,values:{...was?.values,text:[was?.values?.text,wrote].filter(Boolean).join('\n')},revision:(was?.revision||0)+1});s.journalLeft=true;}
  const told=wrote?late?t('그사이 새 시안이 와서, 적으신 글은 아직 안 갔어요. 나눈 말에 옮겨 두었으니 이대로 보내시면 돼요.'):plain?t('적으신 글은 아직 안 갔어요. 나눈 말에 옮겨 두었으니 이대로 보내시면 돼요.'):t('함께 보시는 분이 먼저 답하셔서, 적으신 글은 아직 안 갔어요. 나눈 말에 옮겨 두었으니 이대로 보내시면 돼요.'):t('함께 보시는 분이 먼저 고르셨어요. 바꾸고 싶으시면 나눈 말로 알려 주세요.');
  if(premiereOpen()){doorStale=true;tellPremiere(told,{id:'room',label:t('방에서 보기')});return;}
  if(dialog.open)closeDialog();render();notice(told);
}
// 이 창에서 확정을 보냈는데 답을 듣지 못한 시안. 다시 미신 뒤의 「벌써 확정됐다」는 함께 보시는 분이 아니라 방금 그 확정이다.
const unheard=new Set();
// already: 내 것이 닿은 것이 아니라 벌써 그렇게 되어 있었다(함께 보시는 분이 먼저 하셨거나, 앞서 답을 듣지 못한 내 것이 닿아 있었다).
// 서버는 받았는데 답이 오다가 끊길 때가 있다(지하, 엘리베이터). 새로 받아 보니 이미 된 일(landed)이면 실패라고 말하지 않고, 같은 것을 두 번 보내게 하지도 않는다.
async function sure(run,landed){
  const stamp=projectStamp(),was=s.project;
  try{return await run();}
  catch(error){
    const unsure=!error?.status||error.status>=500;
    if(!unsure&&error.status!==409||s.mode!=='customer'||demo||filmDemo||!current(stamp))throw error;
    // 함께 보는 분이 먼저 확정하신 시안처럼, 서버가 판 번호보다 까닭을 먼저 말한 409는 아직 옛 방을 보고 있다. 새로 받아 이미 된 일인지 본다.
    if(unsure||s.project===was){
      const stop=new AbortController(),timer=setTimeout(()=>stop.abort(),8000),fresh=await request('/pulse/api/project',{signal:stop.signal}).catch(()=>null);clearTimeout(timer);
      if(!fresh?.project||!current(stamp)||fresh.project.id!==s.project?.id)throw error;
      const seen=s.project;accept(fresh);
      // 열어 둔 수령 확인 창의 판 번호도 함께 간다(quietRemote와 같다): 보이는 것이 그대로인데 다음 누름에 「납품 내용이 바뀌었어요」라고 하지 않게.
      if(roomFace(fresh.project)===roomFace(seen))for(const form of dialog.querySelectorAll?.('form[data-form="confirm-delivery"]')||[])if(Number(form.dataset.revision)===seen.revision)form.dataset.revision=String(s.project.revision);
    }
    if(!landed())throw error;return {already:!unsure};
  }
}
// 아래 둘은 직원 화면과 옛 탭(참고자료 · 콘셉트 · 장면 · 시안 올리기)만 쓴다 — 한국어 그대로 둔다.
function validateFile(file,{imageOnly=false}={}){if(!file?.size)return;if(file.size>100*1024*1024)throw new PulseError('파일은 100MB까지 올릴 수 있어요.');const types=imageOnly?['image/png','image/jpeg']:['image/png','image/jpeg','video/mp4','video/webm'];if(!types.includes(file.type))throw new PulseError(imageOnly?'PNG나 JPEG 이미지를 골라 주세요.':'MP4·WebM 영상이나 PNG·JPEG 이미지를 골라 주세요.');} // i18n-skip
async function attachImage(values){const file=values.file;delete values.file;if(file?.size){validateFile(file,{imageOnly:true});const stamp=projectStamp(),result=await request(s.mode==='staff'?staffPath('/studio/media'):'/pulse/api/studio/media',{...options(),file,headers:{'Content-Type':file.type,'X-File-Name':encodeURIComponent(file.name),'X-Project-Revision':String(s.project.revision)}});if(!current(stamp))throw new PulseError('프로젝트가 바뀌었어요.');accept(result);values.assetId=result.asset.id;values.imageUrl='';}return values;} // i18n-skip

document.addEventListener('input',remember);document.addEventListener('change',remember);
document.addEventListener('input',event=>{const field=event.target;if(field?.name!=='seconds')return;const out=field.closest('form')?.querySelector('.round-clock');if(out)out.textContent=field.value===''?'':clock(Number(field.value));});
document.addEventListener('input',event=>{if(event.target.name==='cast_notes')refreshCasting(event.target.form);});
// 「캐스팅북 코드로 채우기」(담당자): 붙여 넣는 대로 읽은 조합을 보인다. 저장은 고른 조합의 단추로만 한다.
// 결과가 같으면 다시 쓰지 않는다(aria-live 칸이라 글자마다 같은 문장을 다시 읽지 않게), 담당자가 접은 칸은 다시 그려도 접힌 채로 둔다.
const castingCodeShown=new WeakMap();
document.addEventListener('input',event=>{const field=event.target;if(!field?.matches?.('[data-casting-code]'))return;s.castingCode=field.value;const result=field.closest('.casting-code')?.querySelector('[data-casting-code-result]'),strategy=s.project?.studio?.strategy;if(!result)return;const html=castingCodeResult({text:field.value,saved:strategy?.data?.castingSelection,review:strategyReviewState(strategy)});if(castingCodeShown.get(result)!==html){result.innerHTML=html;castingCodeShown.set(result,html);}});
document.addEventListener('toggle',event=>{if(event.target?.matches?.('details.casting-code'))s.castingCodeOpen=event.target.open;},true);
document.addEventListener('change',event=>{if(event.target.name?.startsWith('cast_'))refreshCasting(event.target.form,{modelChanged:event.target.name==='cast_modelId'});});
document.addEventListener('play',event=>{if(event.target.matches('audio,video'))for(const media of document.querySelectorAll('audio,video'))if(media!==event.target&&!(event.target.closest('.compare-grid')&&media.closest('.compare-grid'))&&!(event.target.closest('.sx-gate,.sx-show')&&media.closest('.sx-gate,.sx-show'))&&!(event.target.muted&&media.muted&&event.target.closest('.desk-cuts')&&media.closest('.desk-cuts')))media.pause();},true); // 작업실의 새 컷은 소리 없이 함께 돌아 견준다(desk-view.mjs). 문과 상영 안의 것끼리는 장면(door-stage.mjs)이 맡는다: 손으로 넘기는 동안 두 그림이 함께 보이고, 고친 곳 보기(fixed-look.mjs)는 앞 시안과 고친 영상을 함께 튼다
// 보내기 갈래 중 직원 전용(new-project · desk-* · version · workflow)과 옛 탭(reference · concept · scene · select-concept · review-scene · comment)은 한국어 그대로 둔다(줄 끝 i18n-skip).
document.addEventListener('submit',async event=>{
  const form=event.target.closest('form[data-form]');if(!form)return;event.preventDefault();if(busy||loading)return;const type=form.dataset.form,values=Object.fromEntries(new FormData(form));
  if(type==='mail-open'){await mailOpenStep(form,values);return;}
  if(type==='waitlist'){await waitlistStep(form,values);return;}
  if(s.mode==='staff'&&type.startsWith('brand-')){await brandSubmit(type,form,values);return;}
  // i18n-skip-start
  if(s.mode==='staff'&&type==='crm-save'){
    const key=draftKey(form),rev=drafts.get(key)?.revision,crmRev=values.revision!==undefined&&values.revision!==''?Number(values.revision):undefined;
    const clientKey=String(values.clientKey||'').trim();
    const cur=(s.admin?.crm?.clients||[]).find(c=>c.clientKey===clientKey)||null;
    const fieldIfChanged=(k,val)=>!cur||val!==String(cur[k]||'')?{[k]:val}:{};
    setBusy(true);
    try{
      const result=await request('/api/pulse/crm/save',{...options(),body:{
        clientKey,
        ...(Number.isSafeInteger(crmRev)?{revision:crmRev}:{}),
        ...(cur?.sourceTag?{expectedSourceTag:cur.sourceTag}:{}),
        ...fieldIfChanged('company',String(values.company||'').trim()),
        ...fieldIfChanged('contactName',String(values.contactName||'').trim()),
        ...fieldIfChanged('phone',String(values.phone||'').trim()),
        ...fieldIfChanged('email',String(values.email||'').trim()),
        ...fieldIfChanged('storeUrl',String(values.storeUrl||'').trim()),
        brandKit:{tone:String(values.kitTone||'').trim(),avoidWords:String(values.kitAvoid||'').trim(),mustInclude:String(values.kitMust||'').trim(),logoNote:String(values.kitLogo||'').trim(),visualNote:String(values.kitVisual||'').trim()},
        nextFollowUp:{date:String(values.followDate||'').trim(),note:String(values.followNote||'').trim()},
        staffNote:String(values.staffNote||'').trim(),
      }});
      clearDraft(key,rev);
      if(s.admin?.crm){const updated=result?.client;if(updated)s.admin.crm.clients=(s.admin.crm.clients||[]).map(c=>c.clientKey===updated.clientKey?updated:c);s.error='';}
      render();notice('고객 CRM과 브랜드 킷을 저장했어요.');
    }catch(error){if(error.status===401){connectionExpired();return;}if(error.status===409&&s.admin){await loadAdminCrm(s.admin);render();}notice(error.message);}finally{setBusy(false);}
    return;
  }
  if(s.mode==='staff'&&(type==='ops-bank'||type==='ops-features'||type==='ops-kakao')){
    const key=draftKey(form),rev=drafts.get(key)?.revision,opsRev=values.revision!==undefined&&values.revision!==''?Number(values.revision):undefined;setBusy(true);
    try{
      const fd=new FormData(form);
      const body={
        ...(Number.isSafeInteger(opsRev)?{revision:opsRev}:{}),
        ...(type==='ops-bank'
          ?{bankGuide:{bank:String(values.bank||'').trim(),account:String(values.account||'').trim(),holder:String(values.holder||'').trim(),note:String(values.note||'').trim()}}
          :type==='ops-features'
          ?{features:Object.fromEntries(['marketing','people','myModels','personaRequest','personaReal'].map(k=>[k,fd.get(k)==='on']))}
          :{kakaoTemplates:Object.fromEntries(['kmong','received','direction','progress','payment','draft','preview','final','results','nudge'].map(k=>[k,String(values[k]||'').trim()]))}),
      };
      const result=await request('/api/pulse/ops-settings',{...options(),body});
      clearDraft(key,rev);
      s.opsSettings=result;
      if(s.admin?.ops)s.admin.ops={status:'ready',data:result,error:''};
      s.error='';render();notice(type==='ops-bank'?'기본 입금 계좌를 저장했어요.':type==='ops-features'?'고객 기능 스위치를 저장했어요.':'카톡 안내 템플릿을 저장했어요.');
    }catch(error){if(error.status===401){connectionExpired();return;}if(error.status===409&&s.admin){await loadAdminOps(s.admin);render();}notice(error.message);}finally{setBusy(false);}
    return;
  }
  // i18n-skip-end
  if(s.mode==='staff'&&type==='people-entry'&&s.roster?.entries&&s.rosterEntry){const at=form.dataset.at,base=at==='new'?s.rosterBlank():s.roster.entries[Number(at)];if(!base)return;let item;try{item=s.rosterEntry(form,base);}catch(error){notice(error.message);form.elements[error.field]?.focus();return;}await saveRoster(at==='new'?[...s.roster.entries,item]:s.roster.entries.map((entry,i)=>i===Number(at)?item:entry),at==='new'?'새 채널을 더했어요.':'칸을 고쳤어요.',form);return;} // i18n-skip
  if(type==='invite'){const invite=parseInvite(values.invite);if(!invite){s.entryError={title:k('초대코드를 읽지 못했어요'),text:k('담당자에게 받은 열두 자리 초대코드나 링크 전체를 넣어 주세요.')};render();return;}const kept=keptDrafts;resetContext();keptDrafts=kept;booting=true;render();await start(invite);return;}
  if(type==='intake-pause'){await intakeSave({open:false,pausedUntil:String(values.pausedUntil||''),pauseNote:String(values.pauseNote||''),pauseNoteEn:String(values.pauseNoteEn||'')},'새 의뢰 접수를 쉬어요. 손님 화면에는 1~2분 안에 보여요.',form);return;} // i18n-skip
  if(type==='pulse-seats'){await seatsSave('seats',{video:Number(values.video),photo:Number(values.photo),queue:Number(values.queue)},'제작 자리를 바꿨어요. 손님 화면에는 1~2분 안에 보여요.',{form,close:true});return;} // i18n-skip
  if(type==='pulse-held'){await seatsSave('held',{add:{kind:String(values.kind||''),note:String(values.note||'').trim()}},'자리를 하나 잡았어요.',{form});return;} // i18n-skip
  // 크몽 주문으로 방 열기(12-18 설계 3절): 주문 번호와 산 구성을 함께 적으면 서버가 프로젝트와 크몽 선결제를 한 번에 만들고, 이어서 초대코드를 만든다.
  // 초대 만들기가 실패해도 프로젝트와 결제는 남고 데스크의 「초대코드 만들기」로 이어 한다.
  if(type==='new-project'){const {kmongOrderNo,kmongPackage,kmongPaidOn,...fields}=values,order=String(kmongOrderNo||'').trim(),pkg=String(kmongPackage||'');/* 구현 검수 A2: 결제한 날만 고른 것도 크몽 칸을 반만 채운 것이다 — 조용히 버리지 않고 막는다. */if(Boolean(order)!==Boolean(pkg)||!order&&kmongPaidOn){notice(order?'크몽에서 산 구성을 골라 주세요.':'크몽 주문 번호를 적어 주세요.');form?.querySelector(order?'[name="kmongPackage"]':'[name="kmongOrderNo"]')?.focus();return;}const body={...fields,ownerId:s.user.id,...(order?{kmong:{orderNo:order,package:pkg,...(kmongPaidOn?{paidOn:String(kmongPaidOn)}:{})}}:{})};await mutate(()=>request('/api/client-projects',{...options(),body}),{form,message:order?()=>s.inviteCode?'크몽 주문 방과 초대코드를 만들었어요. 「크몽 주문 확인」 문구를 복사해 크몽 메시지로 보내 주세요.':'방은 만들었지만 초대코드를 만들지 못했어요. 데스크의 「초대코드 만들기」를 눌러 주세요.':'프로젝트를 만들었어요.',after:async result=>{s.newProject=false;accept(result);const id=result.project?.id||result.id;if(!s.project&&id)await loadProject(id);if(s.project)await loadProject(s.project.id);if(order&&id){if(s.project?.id!==id){resetContext();await loadProject(id);}s.tab='desk';loadDesk();await issueKmongInvite();}else s.tab='strategy';}});return;} // i18n-skip
  if(!s.project)return;
  if(await production.submit(form))return;
  // 인플루언서 광고 의뢰 보내기(조각 ②): 채널 하나 · 한마디 · 손님이 본 명단 판. 보낸 뒤에는 시트를 닫고 「내 의뢰」의 그 카드로 초점을 옮긴다.
  if(type==='people-request'){
    const p=peopleNow();if(s.mode!=='customer'||!p)return;
    const channelId=String(form.dataset.id||''),note=String(values.note||'').trim();
    if(!Number.isSafeInteger(p.version)){notice(t('채널 명단을 다시 불러온 뒤 보내 주세요.'));p.status='idle';render();return;}
    const before=new Set(peopleRequests(s.project).map(item=>item.id));
    const ok=await peopleSend('people_request',{channelId,note,rosterVersion:p.version},{form,message:t('의뢰를 보냈어요. 담당자가 채널과 값, 일정을 확인해 알려 드려요.'),after:()=>{p.sheet='';}});
    if(ok){const made=peopleRequests(s.project).find(item=>!before.has(item.id)&&item.channel?.id===channelId);if(made)focusPeopleRequest(made.id);}
    return;
  }
  if(type==='addon-request'&&s.mode==='customer'){
    const addonId=String(form.dataset.addon||'');
    const note=String(values.note||'').trim();
    const storeUrl=values.storeUrl!==undefined?String(values.storeUrl||'').trim():undefined;
    const asked=()=>s.project?.studio?.addons?.requests||[],had=new Set(asked().map(item=>item.id));
    await mutate(()=>studioAction('addon_request',{addonId,note,...(storeUrl!==undefined?{storeUrl}:{})}),{form,landed:()=>asked().some(item=>!had.has(item.id)&&saidSame(item,{addonId,note})),message:t('추가 서비스를 요청했어요. 담당자가 확인하고 안내해 드릴게요.'),after:()=>{s.addonOpen='';}});
    return;
  }
  if(type==='kickoff-source'){await mutate(()=>request('/pulse/api/action',{...options(),body:kickoffSubmission(s,form.dataset,values.sourceKey)}),{form,message:t('자료를 보냈어요. 담당자가 제작에 쓸 수 있는지 확인해요.')});return;}
  if(type==='confirm-delivery'){if(s.mode!=='customer'||!s.project.closeout?.canConfirm||values.confirmed!=='yes')return;if(form.dataset.id!==s.project.closeout.deliveryKey||Number(form.dataset.revision)!==s.project.revision){drafts.delete(draftKey(form));closeDialog();notice(t('납품 내용이 바뀌었어요. 최신 파일과 안내를 다시 확인해 주세요.'));return;}await mutate(()=>projectAction('confirm_delivery',{confirmed:true,deliveryKey:form.dataset.id}),{form,landed:()=>!!s.project?.closeout?.receipt&&s.project.closeout.deliveryKey===form.dataset.id,message:t('잘 받으셨다고 전해 두었어요.'),after:afterReceipt});return;}
  if(type==='delivery-review'){const c=s.project?.closeout;if(s.mode!=='customer'||!c)return;const target=reviewTargets(c).find(entry=>entry.deliveryKey===form.dataset.id);if(!target){drafts.delete(draftKey(form));closeDialog();notice(t('후기를 쓰는 사이 납품 내용이 바뀌었어요. 다시 열어 주세요.'));return;}if((form.dataset.reviewStamp||'')!==(target.review?.stamp||target.review?.updatedAt||'')){drafts.delete(draftKey(form));closeDialog();notice(t('다른 창에서 후기가 바뀌었어요. 다시 열어 확인해 주세요.'));return;}const consent=['private','anonymous','named'].includes(values.consent)?values.consent:'private',read=name=>String(values[name]??'').trim();if(!read('helpfulPoint')){notice(t('가장 도움이 됐던 점을 적어 주세요.'));form.elements.helpfulPoint?.focus();return;}if(consent==='named'&&!read('displayName')){notice(t('공개할 브랜드 이름을 적어 주세요.'));form.elements.displayName?.focus();return;}await mutate(()=>request('/pulse/api/action',{...options(),body:{action:'submit_delivery_review',deliveryKey:target.deliveryKey,expectedReviewUpdatedAt:target.review?.stamp??target.review?.updatedAt??'',beforeWorry:read('beforeWorry'),helpfulPoint:read('helpfulPoint'),changeAfter:read('changeAfter'),consent,displayName:consent==='named'?read('displayName'):''}}),{form,message:t('후기를 남겨 주셔서 고마워요.'),after:closeDialog});return;}
  if(type==='strategy'){const fromCode=castingCodeSave;castingCodeSave=null;values.castingSelection=takeCastingValues(values);values.channels=new FormData(form).getAll('channels');for(const key of ['durationSeconds','budgetProduction','budgetMedia'])values[key]=values[key]===''||values[key]===undefined?null:Number(values[key]);const before=s.project.studio?.strategy;await mutate(()=>studioAction('save_strategy',{strategy:values}),{form,message:()=>fromCode?castingCodeSaveMessage(fromCode.item,before,s.project?.studio?.strategy,{otherEdits:fromCode.otherEdits}):strategySaveMessage(before,s.mode,s.project?.studio?.strategy),after:()=>{if(fromCode)s.castingCode=fromCode.text;}});return;}
  /* 방에는 가린 주소만 서서 한 글자를 고치면 앞뒤가 똑같아 보인다. 방금 손님이 적은 주소는 한 번 그대로 읽어 드린다(12-25 검수). */ if(type==='room-mail'){const mail=String(values.email||'').trim();await mutate(()=>studioAction('request_mail',{email:mail}),{form,after:async()=>closeDialog(),message:result=>result.mailReceipt?t('{mail} 주소로 접수 확인 메일을 보내 드릴게요.',{mail}):t('{mail} 주소로 알림을 보내 드릴게요.',{mail})});return;}
  if(type==='ask'){const text=String(values.text||'').trim(),file=values.file?.size?values.file:null;if(!text&&!file){notice(t('글을 적거나 파일을 골라 주세요.'));form.elements.text.focus();return;}const asked=()=>(s.project?.studio?.request?.asks||[]).find(ask=>ask.id===form.dataset.id);let fileId='';await mutate(async()=>{fileId='';if(file)fileId=await sendFile(file,form.dataset.slot||'etc');return studioAction('request_answer',{askId:form.dataset.id,text,fileId});},{form,landed:()=>asked()?.status==='answered'&&saidSame(asked(),{answer:text})&&(file?stemOf(asked().fileName)===stemOf(file.name):!asked().fileId),taken:()=>asked()?.status==='answered'?[asked().label,text||file?.name].filter(Boolean).join('\n'):null,message:t('답을 보냈어요. 확인해 볼게요.')});return;}
  if(type==='model-say'){const note=String(values.note||'').trim();if(!note){form.elements.note.focus();return;}const kept=modelLanded();await mutate(()=>studioAction('answer_model',{note}),{form,landed:()=>kept.same({note}),taken:()=>kept.taken({note}),message:t('담당자에게 전했어요. 다시 제안해 드릴게요.')});return;}
  if(type==='persona-changes'){const note=String(values.note||'').trim();if(!note){form.elements.note.focus();return;}await personaDecide({decision:'changes',note,form});return;}
  if(type==='desk-persona'){await mutate(()=>request('/api/personas/'+encodeURIComponent(form.dataset.persona),{...options(),body:{action:form.dataset.personaAction,revision:Number(form.dataset.revision),...personaStaffBody(form.dataset.personaAction,values)}}),{form,message:PERSONA_STAFF_DONE[form.dataset.personaAction]||'저장했어요.'});return;} // i18n-skip
  if(type==='desk-persona-asset'){const file=values.file;if(!file?.size){notice('올릴 파일을 골라 주세요.');return;}await mutate(()=>request(`/api/personas/${encodeURIComponent(form.dataset.persona)}/revisions/${encodeURIComponent(form.dataset.revisionId)}/media`,{...options(),file,headers:{'Content-Type':file.type||'application/octet-stream','X-File-Name':encodeURIComponent(file.name),'X-Persona-Role':values.role,'X-Persona-Revision':String(form.dataset.revision)}}),{form,message:'판에 파일을 올렸어요. 다 올렸으면 손님에게 보내 주세요.'});return;} // i18n-skip
  if(type==='recast'){if(!values.modelId&&!values.note?.trim()){notice(t('모델을 고르거나 바라는 점을 적어 주세요.'));return;}const kept=modelLanded();await mutate(()=>studioAction('answer_model',values.modelId?{modelId:values.modelId,note:values.note||''}:{note:values.note}),{form,landed:()=>kept.same({modelId:values.modelId,note:values.note}),taken:()=>kept.taken(values),message:t('담당자에게 전했어요. 반영해서 다시 보내 드릴게요.'),after:closeDialog});return;}
  if(type==='desk-ask'){const items=String(values.items||'').split(/\r?\n/).map(line=>line.trim()).filter(Boolean).map(line=>{const [label,...why]=line.split(' — ');return {label:label.trim().slice(0,120),why:why.join(' — ').trim().slice(0,300)};});if(!items.length||items.length>8){notice('물어볼 것을 한 줄에 하나씩, 8개까지 적어 주세요.');return;}const askTr=staffLocale()?askTranslations(items,values.itemsTr):null;if(askTr?.error){notice(askTr.error);return;}await mutate(()=>studioAction('request_ask',{items:askTr?askTr.items:items}),{form,message:'고객에게 물어봤어요.',after:closeDialog});return;} // i18n-skip
  // 자리 확인 없이 409면(그사이 이 건이 자리 대기가 됨 — 다른 건 때문이라 판 번호는 그대로) 프로젝트를 다시 읽어, 창을 다시 열면 경고 · 확인이 선다(6-B 화면 최종 검수 F3).
  // 결제 안내(12-03 결제 카드): 안내 칸이 있는 창(이 서버가 paymentGuide를 알 때)이면 안내와 영어 칸을 함께 보내고, 없으면 앞 판처럼 금액만 보낸다.
  // 「받는 계좌:」 줄이 비어 있으면 아래에 다른 줄이 있어도 막고, 마침 글은 창과 같은 조건(열린 요청에 안내 글이 있을 때)에서만 「고친 안내」라 한다(화면 r2 검수).
  if(type==='desk-pay-request'){const amount=Number(String(values.amount||'').replace(/[^0-9]/g,'')),over=values.overSeat==='1',guided=!!form.querySelector('[name=guide]'),guide=String(values.guide||'').trim(),english=String(values.guideTr||'').trim(),cardText=String(values.cardUrl||'').trim(),card=payCardUrl(cardText),cardIn=payCardInText(guide)?'guide':payCardInText(english)?'guideTr':'',pay=s.project?.studio?.request?.payment,again=pay?.status==='requested'&&typeof pay.guide==='string'&&!!pay.guide.trim(),seatWait=async error=>{if(error?.code==='SYNK_PULSE_SEAT_WAIT'&&s.project)await loadProject(s.project.id).catch(()=>{});throw error;};if(!guided){await mutate(()=>studioAction('payment_request',{amount,...(over?{overSeat:true}:{})}).catch(seatWait),{form,message:'결제 안내를 남겼다고 적었어요. 손님에게 「결제해 주세요」 알림이 가요.',after:closeDialog});return;}if(cardText&&!card){showMutationError('카드 결제 주소는 https://로 시작하는 주소를 그대로 붙여 넣어 주세요.');form.querySelector('[name=cardUrl]')?.focus();return;}if(cardIn){showMutationError('안내 글에 카드 결제 주소가 들어 있어요. 그 줄을 지우고 주소는 「카드 결제 주소」 칸에 넣어 주세요.');form.querySelector(`[name=${cardIn}]`)?.focus();return;}if(/^[ \t]*받는[ \t]*계좌[ \t]*:?[ \t]*$/m.test(guide)||!guide.replace(/받는\s*계좌\s*:?/g,'').trim()){showMutationError('「받는 계좌:」 뒤에 은행과 계좌 번호를 적어 주세요.');form.querySelector('[name=guide]')?.focus();return;}await mutate(async()=>{const tr=staffLocale();if(tr)needEnglish([[guide,english,'결제 안내']]);return studioAction('payment_request',{amount,guide:payGuideJoin(guide,card),...(tr?{translation:{guide:payGuideJoin(english,card,'Card payment')}}:{}),...(over?{overSeat:true}:{})}).catch(seatWait);},{form,message:again?'고친 결제 안내를 보냈어요. 손님 방에 바로 보여요.':'결제 안내를 보냈어요. 손님 방에 보이고 「결제해 주세요」 알림이 가요.',after:closeDialog});return;} // i18n-skip
  // 운영판 칸(운영 조각 8-A): 서버가 paymentLedger를 알리고 창에 칸이 있을 때만 보낸다(옛 서버는 모르는 칸을 400으로 막는다).
  if(type==='desk-kmong-prepaid'){const order=String(values.kmongOrderNo||'').trim(),text=String(values.amount??'').replace(/[,\s원]/g,''),amount=text===''?null:Number(text);if(amount!==null&&!Number.isSafeInteger(amount)){showMutationError('금액은 원 단위 숫자로 적어 주세요.');return;}await mutate(()=>studioAction('payment_confirm',{prepaid:true,channel:'kmong',kmongOrderNo:order,...(values.package?{package:values.package}:{}),...(amount!==null?{amount}:{}),...(values.paidOn?{paidOn:values.paidOn}:{}),...(values.dueDate?{dueDate:values.dueDate}:{})}),{form,message:'크몽 선결제를 확인했어요. 손님 방에 결제 안내가 다시 뜨지 않아요.',after:closeDialog});return;} // i18n-skip
  if(type==='desk-pay-confirm'){const ledger=!!s.project?.studio?.request?.paymentLedger&&!!form.querySelector('[name=channel]'),num=value=>{const text=String(value??'').trim();return text===''?null:Number(text);},amount=num(values.amount),net=num(values.net);
    if(ledger&&(amount!==null&&!Number.isSafeInteger(amount)||net!==null&&!Number.isSafeInteger(net))){showMutationError('금액은 원 단위 숫자로 적어 주세요.');return;} // i18n-skip
    await mutate(()=>studioAction('payment_confirm',{ref:String(values.ref||'').trim(),...(values.paidOn?{paidOn:values.paidOn}:{}),...(values.dueDate?{dueDate:values.dueDate}:{}),...(ledger?{channel:values.channel==='direct'?'direct':'kmong',...(amount!==null?{amount}:{}),...(net!==null?{net}:{})}:{})}),{form,message:s.project?.studio?.request?.answers?.package==='photo'?'결제를 확인했어요. 첫 장을 이미 승인받았으면 제작을 시작해요.':'결제를 확인했어요. 장면 이미지 판을 보낼 수 있어요.',after:closeDialog});return;} // i18n-skip
  // 작업 소식(운영 조각 4): 그림을 먼저 소식 전용으로 올리고(넷까지) 초안으로 저장한다. 손님에게는 「손님에게 올리기」를 눌러야 보인다.
  // 빈 글이면 그림을 올리기 전에 멈추고, 올린 그림은 파일마다(이름 · 크기 · 고친 때) 창에 적어 두어 중간에 실패한 뒤 다시 눌러도 같은 파일을 또 올리지 않는다
  // (화면 검수 A2 · F3 — 못 붙인 그림은 서버가 한 시간 뒤 정리). 넷까지 셈은 붙인 그림 + 지금 고른 파일이다.
  // 1차안 꾸러미(12-18): 저장 · 그림 더하기 · 소리 두기. 더하기와 소리는 꾸러미 칸에 적어 둔 설명을 함께 저장한다(적은 글을 잃지 않게).
  if(s.mode==='staff'&&(type==='draft-kit'||type==='draft-kit-add'||type==='draft-kit-sound')){if(s.canEdit&&!s.demo)await draftKitSubmit(type,form,values);return;} // i18n-skip
  if(type==='desk-bonus'){await mutate(async()=>{const b=deskModel(s.project)?.bonus;if(!b)throw new PulseError('이 프로젝트에는 보너스 꾸러미가 없어요.');const up=bonusUpload;const data=new FormData(form),reelFile=form.elements.reel?.files?.[0]||null,thumbFiles=Array.from(form.elements.thumbs?.files||[]),keepThumbs=data.getAll('keepThumb').map(String);if(reelFile&&reelFile.type!=='video/mp4')throw new PulseError('짧은 판은 MP4로 올려 주세요.');if(thumbFiles.some(file=>!['image/png','image/jpeg'].includes(file.type)))throw new PulseError(`${b.plan.feed?'피드 사진':'썸네일'}은 PNG · JPG로 올려 주세요.`);if(keepThumbs.length+thumbFiles.length>3)throw new PulseError(`${b.plan.feed?'피드 사진':'썸네일'}은 세 장까지예요. 지금 그림의 체크를 풀거나 고른 파일을 줄여 주세요.`);const replies=b.plan.replies?replyPairs(values.replies):null,half=replies?.find(row=>!row.answer);if(half)throw new PulseError(`「${half.ask}」 아래 줄에 답을 적어 주세요.`);const thumbnails=[...keepThumbs];for(const file of thumbFiles){const id=await up(file);if(!thumbnails.includes(id))thumbnails.push(id);}const reel=reelFile?await up(reelFile):String(data.get('keepReel')||'');return studioAction('bonus_save',{...(b.plan.reel?{reel}:{}),thumbnails,captions:[0,1,2].map(i=>String(values['caption'+i]||'').trim()),hashtags:String(values.hashtags||'').trim(),...(replies?{replies}:{}),...(b.old&&values.fitsNow?{builtFor:b.approved}:{})});},{form,message:'꾸러미 초안을 저장했어요. 「손님에게 올리기」를 눌러야 손님에게 보여요.',after:closeDialog});return;} // i18n-skip
  if(type==='desk-progress'){const text=String(values.text||'').trim();if(!text){form.elements.text?.focus();notice('손님에게 보일 소식 글을 적어 주세요.');return;}const clips=form.dataset.clips==='1',step=clips&&values.stage==='make'?String(values.step||''):'';await mutate(async()=>{const tr=staffLocale();if(tr)needEnglish([[text,values.textTr,'손님에게 보일 글']]);const keep=new FormData(form).getAll('keep').map(String),files=Array.from(form.elements.files?.files||[]),sign=file=>[file.name,file.size,file.lastModified].join('|');let done={};try{done=JSON.parse(form.dataset.uploaded||'{}')||{};}catch{done={};}if(keep.length+files.length>4)throw new PulseError(clips?'그림과 클립은 합해서 넷까지 붙일 수 있어요. 붙인 것의 체크를 풀거나 고른 파일을 줄여 주세요.':'그림은 넷까지 붙일 수 있어요. 붙인 그림의 체크를 풀거나 고른 파일을 줄여 주세요.');if(files.some(file=>!(clips?PROGRESS_CLIP_TYPES:['image/png','image/jpeg']).includes(file.type)))throw new PulseError(clips?'작업 소식에는 PNG · JPG 그림과 MP4 · WebM 클립만 붙일 수 있어요.':'작업 소식에는 PNG · JPG 그림만 붙일 수 있어요.');for(const file of files)if(file.type.startsWith('video/'))await checkProgressClip(file);const ids=[...keep];for(const file of files){const key=sign(file);if(!done[key]){done[key]=await uploadStaffMedia(file,{purpose:'progress'});form.dataset.uploaded=JSON.stringify(done);}if(!ids.includes(done[key]))ids.push(done[key]);}return studioAction('progress_save',{...(form.dataset.id?{id:form.dataset.id}:{}),text,stage:values.stage||'',...(step?{step}:{}),assets:ids,...(tr?{translation:{text:trText(values.textTr)}}:{})});},{form,message:'초안을 저장했어요. 「손님에게 올리기」를 눌러야 손님에게 보여요.',after:closeDialog});return;} // i18n-skip
  // 인플루언서 광고 의뢰(조각 ②): desk 칸의 양식 다섯 — 값 안내 · 결제 확인 · 게시 · 결과 · 닫기. 영어 프로젝트면 손님에게 보일 글의 영어를 함께 보낸다.
  if(type==='desk-people-quote'){const amount=wonAmount(values.amount),includes=String(values.includes||'').trim();if(!Number.isSafeInteger(amount)||amount<10000||amount>100000000){notice('금액은 1만 원에서 1억 원 사이로 적어 주세요(예: 350000 · 35만).');form.querySelector('[name=amount]')?.focus();return;}await mutate(()=>{const tr=staffLocale();if(tr)needEnglish([[includes,values.includesTr,'포함된 것']]);return studioAction('people_quote',{requestId:form.dataset.id,amount,includes,postBy:String(values.postBy||''),...(tr?{translation:{includes:trText(values.includesTr)}}:{})});},{form,message:'손님에게 값을 보냈어요. 알림과 메일이 가요.'});return;} // i18n-skip
  if(type==='desk-people-paid'){await mutate(()=>studioAction('people_paid',{requestId:form.dataset.id,ref:String(values.ref||'').trim()}),{form,message:'결제를 확인했어요. 채널에 영상을 넘겨 주세요.'});return;} // i18n-skip
  if(type==='desk-people-posted'){const posts=String(values.posts||'').split(/\r?\n/).map(line=>line.trim()).filter(Boolean);if(!posts.length||posts.length>5){notice('게시물 주소를 한 줄에 하나씩, 다섯까지 적어 주세요.');return;}if(values.disclosed!=='on'){notice('게시물에 「광고」 표시가 붙은 것을 확인해 주세요.');return;}await mutate(()=>studioAction('people_posted',{requestId:form.dataset.id,posts,disclosed:true}),{form,message:'손님에게 게시를 알렸어요. 알림과 메일이 가요.'});return;} // i18n-skip
  if(type==='desk-people-done'){const result=String(values.result||'').trim();await mutate(()=>{const tr=staffLocale();if(tr)needEnglish([[result,values.resultTr,'결과']]);return studioAction('people_done',{requestId:form.dataset.id,result,...(tr?{translation:{result:trText(values.resultTr)}}:{})});},{form,message:'결과를 보내고 의뢰를 마쳤어요.'});return;} // i18n-skip
  if(type==='desk-people-close'){const why=String(values.why||'').trim();if(!why){form.querySelector('[name=why]')?.focus();return;}await mutate(()=>{const tr=staffLocale();if(tr)needEnglish([[why,values.whyTr,'닫는 이유']]);return studioAction('people_close',{requestId:form.dataset.id,why,...(tr?{translation:{why:trText(values.whyTr)}}:{})});},{form,message:'의뢰를 닫았어요. 손님에게 알림이 가요.'});return;} // i18n-skip
  // i18n-skip-start
  if(type==='desk-addon-update'){
    const rawAmt=String(values.amount??'').trim();
    const amount=rawAmt===''?null:rawAmt==='0'?0:wonAmount(rawAmt);
    if(rawAmt!==''&&(!Number.isSafeInteger(amount)||(amount!==0&&(amount<10000||amount>100000000)))){notice('금액은 0원 또는 1만 원에서 1억 원 사이로 적어 주세요.');form.querySelector('[name=amount]')?.focus();return;}
    const staffNote=String(values.staffNote||'').trim();
    await mutate(()=>{const tr=staffLocale();if(tr&&staffNote)needEnglish([[staffNote,values.staffNoteTr,'손님에게 보일 안내 메모']]);const checkDate=String(values.checkDate??'').trim();return studioAction('addon_update',{requestId:form.dataset.id,status:String(values.status||'reviewing'),staffNote,amount,...(checkDate?{checkDate}:{}),...(tr&&staffNote?{translation:{staffNote:trText(values.staffNoteTr)}}:{})});},{form,message:'추가 서비스 상태와 안내를 저장했어요. 손님 방에 바로 반영돼요.'});
    return;
  }
  // i18n-skip-end
  if(type==='desk-pay-cancel'){await mutate(()=>studioAction('payment_cancel',{note:String(values.note||'').trim()}),{form,message:'결제 취소를 적었어요.',after:closeDialog});return;} // i18n-skip
  // 카본 화면 검수 A2: 지금 받으실 날 그대로 보내면 서버가 400을 내므로 보내기 전에 날짜 칸으로 돌려보낸다.
  if(type==='desk-due'){const note=String(values.note||'').trim();if(String(values.dueDate||'')===String(s.project?.studio?.request?.payment?.dueDate||'')){showMutationError('지금 받으실 날과 같아요. 바꿀 날을 골라 주세요.');form.querySelector('[name=dueDate]')?.focus();return;}await mutate(()=>studioAction('due_change',{dueDate:String(values.dueDate||''),reason:String(values.reason||''),...(note?{note}:{})}),{form,message:'받으실 날을 고쳤어요. 손님에게 알림이 가요.',after:closeDialog});return;} // i18n-skip
  // 문의와 답(조각 B2): 의뢰 확인 화면에서 손님에게 보이는 답을 보낸다(영상 확인의 대화 답과 같은 길).
  if(type==='desk-reply'){const text=String(values.text||'').trim();if(!text){notice('답을 적어 주세요.');return;}await mutate(()=>request(staffPath('/messages'),{...options(),body:{revision:s.project.revision,text,visibility:'customer'}}),{form,message:'손님에게 답을 보냈어요.'});return;} // i18n-skip
  if(type==='desk-contact'){await mutate(()=>studioAction('request_contact',{email:String(values.email||'').trim(),mailOff:values.mailOff==='on'}),{form,message:'알림 메일 설정을 바꿨어요.'});return;} // i18n-skip
  if(type==='desk-propose'){await mutate(()=>{const tr=staffLocale();if(tr)needEnglish([[values.note,values.noteTr,'왜 이 모델인지']]);return studioAction('propose_model',{modelId:values.modelId,note:values.note||'',...(tr?{translation:{note:trText(values.noteTr)}}:{})});},{form,message:'고객에게 모델을 제안했어요.',after:closeDialog});return;} // i18n-skip
  if(type==='desk-direction'){await mutate(async()=>{const body=await directionBody(form,values);return studioAction('propose_direction',body);},{form,message:'고객에게 방향을 보냈어요.',after:closeDialog});return;} // i18n-skip
  if(type==='desk-settle'){await mutate(()=>studioAction('settle_direction',{optionId:values.optionId,note:values.note||''}),{form,message:'정한 안으로 정리했어요. 글 콘티를 보낼 수 있어요.',after:closeDialog});return;} // i18n-skip
  // 옷 · 머리(11-10): 서버가 받는다고 알린 판(castingLooks)에서 그 줄을 그렸으면 두 칸을 늘(빈 값 = 맡김이라도) 보낸다 — 옛 서버는 모르는 칸을 거절한다.
  if(type==='direction-pick'){const d=s.project.studio?.request?.directionProposal,look=s.project.studio?.request?.castingLooks&&form.elements?.outfit&&form.elements?.hair?{outfit:String(values.outfit||''),hair:String(values.hair||'')}:{},note=String(values.note||'').trim(),now=()=>s.project?.studio?.request?.directionProposal,fresh=()=>!!now()?.answeredAt&&now().answeredAt!==d?.answeredAt;await mutate(()=>studioAction('answer_direction',{optionId:values.optionId,...(values.modelId?{modelId:values.modelId}:{}),...look,note}),{form,message:t('방향을 정했어요. 글 콘티를 만들어 보내 드릴게요.'),landed:()=>fresh()&&saidSame(now(),{status:'chosen',chosenId:values.optionId,answer:note,modelId:values.modelId||d?.modelId})&&(!now().modelId||saidSame(now().look,look)),taken:()=>fresh()?note&&[d?.options?.find(item=>item.id===values.optionId)?.name,note].filter(Boolean).join('\n'):null,after:()=>{s.directionUi={};s.tab='overview';if(typeof window.scrollTo==='function')window.scrollTo(0,0);}});return;}
  if(type==='direction-neither'){const note=String(values.note||'').trim();if(!note){form.elements.note.focus();return;}const was=s.project.studio?.request?.directionProposal,last=(was?.round||1)>=2,now=()=>s.project?.studio?.request?.directionProposal,fresh=()=>!!now()?.answeredAt&&now().answeredAt!==was?.answeredAt;await mutate(()=>studioAction('answer_direction',{neither:true,note}),{form,message:last?t('말씀 고맙습니다. 담당자가 직접 연락드릴게요.'):t('말씀 고맙습니다. 새 방향을 다시 보내 드릴게요.'),landed:()=>fresh()&&saidSame(now(),{status:'declined',answer:note}),taken:()=>fresh()?note:null,after:()=>{s.directionUi={};s.tab='overview';}});return;}
  // 대표가 「휴대폰으로 알림 받고 나중에 검수」를 누르면 검수 창을 열지 않고 판만 올려 둔다(notify — 서버가 대표 본인에게도 검수 알림을 보낸다).
  if(type==='desk-send'){const later=draftBoss()&&event.submitter?.name==='later';await mutate(async()=>{const tr=staffLocale();if(tr){needEnglish([[values.oneLine,values.oneLineTr,'광고가 남길 한 문장'],[values.note,values.noteTr,'함께 보낼 말']]);const scenes=[...form.querySelectorAll('[data-tr-key]')].map(field=>[field.dataset.trKey,trText(field.value),field.dataset.trLabel]),gap=scenes.find(([,text])=>!text);if(gap)throw new PulseError(`영어 프로젝트예요. 「${gap[2]}」의 영어를 적어 주세요.`);for(const [key,text]of scenes)accept(await studioAction('save_translation',{key,text}));}return studioAction(draftAsks()||draftBoss()?'draft_submit':'send_draft',{oneLine:values.oneLine,note:values.note||'',...(tr?{translation:{oneLine:trText(values.oneLineTr),note:trText(values.noteTr)}}:{}),...(values.asScript?{kind:'script'}:{}),...(later?{notify:true}:{})});},{form,message:later?'검수할 판을 올려 뒀어요. 알림을 켠 휴대폰으로 알려 드려요.':draftBoss()?'손님 화면 순서로 확인하고 보내 주세요.':draftAsks()?'대표 검수를 요청했어요. 승인되면 손님에게 가요.':'고객에게 보냈어요.',after:draftBoss()&&!later?()=>{closeDialog();openDraftReview();}:closeDialog});return;} // i18n-skip
  // 1차안 대표 검수(12-18): 대표가 기다리는 판을 승인해 손님에게 보내거나, 까닭을 적어 돌려보낸다. 표(pendingId)가 바뀌었으면 서버가 409로 막는다.
  if(type==='desk-review'){const decision=event.submitter?.value,note=String(values.note||'').trim();if(decision!=='release'&&decision!=='return')return;if(decision==='return'&&!note){form.elements.note?.focus();notice('돌려보내는 까닭을 한 줄 적어 주세요.');return;}if(decision==='release'&&note){form.elements.note?.focus();notice('돌려보낼 까닭이 적혀 있어요. 돌려보내려면 「돌려보내기」를, 승인하려면 까닭 칸을 비워 주세요.');return;}await mutate(()=>studioAction(decision==='return'?'draft_return':'draft_release',{pendingId:values.pendingId,...(decision==='return'?{note}:{})}),{form,message:decision==='return'?'돌려보냈어요. 올린 직원에게 까닭이 가요.':'승인했어요. 손님에게 보냈어요.',after:closeDialog});return;} // i18n-skip
  if(type==='desk-translation'){await mutate(()=>studioAction('save_translation',{key:form.dataset.id,text:trText(values.text)}),{form,message:'영어를 저장했어요.'});return;} // i18n-skip
  if(type==='preferences')await mutate(()=>studioAction('save_preferences',{preferences:values}),{form});
  if(type==='reference')await mutate(async()=>{await attachImage(values);delete values.imageUrl;return studioAction('save_reference',values);},{form,message:'참고자료를 올렸어요.'}); // i18n-skip
  if(type==='reference-opinion')await mutate(()=>{const ref=s.project.studio.references.find(r=>r.id===form.dataset.id);if(!ref)throw new PulseError('참고자료를 찾지 못했어요. 최신 내용을 불러와 주세요.');return studioAction('save_reference',{id:ref.id,label:ref.label,url:ref.url,assetId:ref.assetId,preference:values.preference,reason:values.reason});},{form,message:'생각을 저장했어요.',after:closeDialog}); // i18n-skip
  if(type==='concept'||type==='scene')await mutate(async()=>{await attachImage(values);if(form.dataset.id)values.id=form.dataset.id;if(type==='scene'){values.duration=values.duration===''?'':Number(values.duration);values.valueNumbers=new FormData(form).getAll('valueNumbers').map(Number);sceneTranslation(form,values);}return studioAction(type==='concept'?'save_concept':'save_scene',values);},{form,message:'자료를 저장했어요.',after:()=>{s.editor=null;}}); // i18n-skip
  if(type==='select-concept')await mutate(()=>studioAction('select_concept',{conceptId:form.dataset.id,conceptRevision:Number(form.dataset.revision),text:values.text}),{form,message:'콘셉트를 골랐어요.',after:closeDialog}); // i18n-skip
  if(type==='review-scene')await mutate(()=>studioAction('review_scene',{sceneId:form.dataset.id,sceneRevision:Number(form.dataset.revision),...values}),{form,message:'장면에 의견을 남겼어요.',after:closeDialog}); // i18n-skip
  if(type==='comment')await mutate(()=>studioAction('comment',{targetType:form.dataset.target,targetId:form.dataset.id,targetRevision:Number(form.dataset.revision),text:values.text}),{form,message:'의견을 보냈어요.',after:closeDialog}); // i18n-skip
  if(type==='support'){
    const owner=identity(),attach=!!form.querySelector('[data-say-photos]');for(let seen;seen!==sayPicking;){seen=sayPicking;await seen;}if(busy||loading||identity()!==owner)return;
    // 사진을 맞추는 사이 담당자의 소식으로 화면이 다시 그려지면 사진 고르기는 새 양식으로 옮겨 간다 — 옛 양식을 보면 사진 없이 글만 나간다. 지금 서 있는 양식에서 보낸다.
    const box=form.isConnected?form:main.querySelector('form[data-form="support"]')||form,text=String(box.elements.text?.value??values.text??'').trim(),items=attach?sayItems().slice():[];
    if(!text&&!items.length){if(attach)notice(t('묻고 싶은 것을 적거나 사진을 붙여 주세요.'));box.elements.text.focus();return;}
    // 한 번에 3,000자까지 간다. 더 길면 줄과 낱말 사이에서 나눠 차례로 보내고, 간 만큼은 칸에서 지운다: 가운데서 끊겨도 남은 글만 다시 보내면 된다.
    const parts=text.length>3000?noteParts(text,3000):[text],sent=result=>{accept(result);parts.shift();const left=parts.join('\n'),kept=drafts.get(draftKey(box));box.elements.text.value=left;if(kept?.values)kept.values.text=left;if(items.length){items.length=0;sayClear();}};
    await mutate(async()=>{for(const item of items){if(item.id)continue;const uploaded=await messagePhotoUpload(item.file);accept(uploaded);item.id=uploaded.photo.id;}try{for(;;){const result=await projectAction('support',{text:parts[0],...(items.length?{photos:items.map(item=>item.id)}:{})});if(parts.length<2)return result;sent(result);}}catch(error){if(error.status===409)for(const item of items)item.id='';throw error;}},{form:box,message:items.length?t('사진 {count}장과 함께 문의를 보냈어요. 답이 오면 알려 드려요.',{count:items.length}):t('문의를 보냈어요. 답이 오면 알려 드려요.'),after:()=>{if(items.length)sayClear();}});return;}
  if(type==='feedback')await mutate(()=>{if(s.mode==='staff')return request(staffPath('/messages'),{...options(),body:{revision:s.project.revision,text:values.text,visibility:'customer'}});const latest=latestPreview(),version=s.project.versions.find(v=>v.id===s.versionId)||s.project.versions.at(-1),bound=drafts.get(draftKey(form))?.versionId;if((bound&&bound!==latest?.id&&values.action!=='support')||(values.action==='feedback'&&(!latest||version?.id!==latest.id||latest.approvedAt||(bound&&bound!==latest.id))))throw new PulseError(t('쓰던 의견은 이전 시안에 붙어 있어요. 최신 시안을 먼저 열어 주세요. 글은 그대로 있어요.'));return projectAction(values.action,{text:values.text,...(values.action==='feedback'?{versionId:latest.id,seconds:values.seconds===''?(document.querySelector('#review-video')?Math.round(document.querySelector('#review-video').currentTime*10)/10:null):Number(values.seconds)}:{})});},{form,message:values.action==='support'?t('문의를 보냈어요. 답이 오면 알려 드려요.'):t('의견을 보냈어요.')});
  if(type==='project')await mutate(()=>request(staffPath(),{...options(),body:{contact:s.project.contact||'',internalNotes:s.project.internalNotes||'',nextContactDate:s.project.nextContactDate||'',...values,revision:s.project.revision}}),{form,after:async()=>loadProject(s.project.id)});
  // 판 4 B2: 체크를 푼 의견은 새 시안에 묶지 않는다(모두 체크면 서버 기본 — 모두 묶음).
  if(type==='version'){const boxes=[...form.querySelectorAll('input[name=relink]')],picked=boxes.filter(box=>box.checked).map(box=>box.value);delete values.relink;if(boxes.length&&picked.length<boxes.length)values.relinkFeedback=picked;} // i18n-skip
  if(type==='version')await mutate(async()=>{const file=values.file;delete values.file;const relink=values.relinkFeedback;delete values.relinkFeedback;const versionTr=versionTranslation(values);if(file?.size){validateFile(file);return request(staffPath('/media'),{...options(),file,headers:{'Content-Type':file.type,'X-File-Name':encodeURIComponent(file.name),'X-Version-Label':encodeURIComponent(values.label),'X-Version-Kind':values.kind,'X-Version-Guide':encodeURIComponent(values.guide),'X-Project-Revision':String(s.project.revision),...(versionTr?{'X-Version-Translation':encodeURIComponent(JSON.stringify(versionTr))}:{}),...(relink?{'X-Version-Relink':encodeURIComponent(JSON.stringify(relink))}:{})}});}if(!values.url)throw new PulseError('파일이나 자료 링크를 넣어 주세요.');return request(staffPath('/versions'),{...options(),body:{...values,...(versionTr?{translation:versionTr}:{}),...(relink?{relinkFeedback:relink}:{}),revision:s.project.revision}});},{form,message:'고객에게 자료를 보냈어요.',after:async()=>{s.showVersion=false;s.versionId='';await loadProject(s.project.id);}}); // i18n-skip
  if(type==='workflow')await mutate(()=>request('/api/client-workflow',{...options(),body:{...values,projectId:s.project.id,messageId:form.dataset.messageId,revision:s.project.revision}}),{form,workflowAction:{messageId:form.dataset.messageId,action:values.action},message:'검토 요청을 저장했어요.',after:async()=>loadProject(s.project.id)}); // i18n-skip
});

document.addEventListener('change',event=>{const target=event.target;if(target.matches('[data-action=version]')){s.versionId=target.value;render();}if(target.matches('[data-form=review-scene] [name=status]')){const text=target.form.elements.text;text.required=target.value!=='confirmed';}});
// 누르기 갈래 중 직원 전용(desk-* · 제작 설계 확인 요청 · 캐스팅 코드 · 장면 순서 · 의견 처리 · 초대 · 접근 끊기)과 옛 탭(장면 확인 · 참고자료 · 제작 설계),
// 옛 체험(demo-*)은 한국어 그대로 둔다(줄 끝 i18n-skip).
document.addEventListener('click',async event=>{
  const button=event.target.closest('[data-action]');if(!button||button.disabled)return;const action=button.dataset.action,id=button.dataset.id;
  if(['close-dialog','leave-cancel'].includes(action)){closeDialog();return;}
  // 작품 소개 공개 동의(12-07): 수령 확인과 따로 고르는 단추(끝맺음 카드). 이 칸을 아는 서버(closeout.portfolioConsent가 글자)에만 보낸다.
  if(action==='portfolio-consent'){if(busy||loading||s.mode!=='customer'||typeof s.project?.closeout?.portfolioConsent!=='string')return;const value=button.dataset.value||'';if(!['allow','decline',''].includes(value))return;await mutate(()=>projectAction('portfolio_consent',{value,deliveryKey:s.project.closeout.deliveryKey}),{landed:()=>s.project?.closeout?.portfolioConsent===value,message:value==='allow'?t('작품 소개에 동의해 주셨어요.'):value==='decline'?t('작품으로 소개하지 않을게요.'):t('작품 소개 고름을 지웠어요.')});return;}
  if(action==='leave-confirm'){const next=leaveAction;leaveAction=null;if(typeof next!=='function'){closeDialog();return;}drafts.clear();if(keepsDraftNotes())forgetDraftNotes(s.project.id,draftModel(s.project)?.round??0);closeDialog();next();return;}
  if(action==='mail-pick'){if(busy||loading||!mailChoices)return;setBusy(true);try{const opened=await askAgain(()=>request('/pulse/api/mail-open/pick',{body:{ticket:mailChoices.ticket,projectId:id},limit:15000}));setBusy(false);await openedByMail(opened);}catch(error){notice(error.message);setBusy(false);const form=error.status===401&&document.querySelector('[data-form=mail-open]');if(form){mailChoices=null;mailStep(form,'email');form.querySelector('[name=email]')?.focus();}}return;} // 고르는 시간이 지났으면 코드를 다시 받는 칸으로 돌려보낸다
  if(action==='mail-again'){keepMailSent('');const form=document.querySelector('[data-form=mail-open]');if(form){mailStep(form,'email');form.querySelector('[name=email]')?.focus();}return;}
  if(action==='confirm-action'){const check=dialog.querySelector('[data-confirm-check]');if(check&&!check.checked){check.focus();notice(t('안내를 확인했다고 체크해 주세요.'));return;}if(!busy)await confirmAction?.();return;}
  if(action==='install'){showInstallGuide();return;}
  if(action==='install-now'){const prompt=s.installPrompt;if(!prompt){showInstallGuide();return;}button.disabled=true;try{await prompt.prompt();const choice=await prompt.userChoice;if(choice.outcome==='accepted')notice(t('설치를 시작했어요. 끝나면 홈 화면의 PULSE를 열어 주세요.'));}catch{notice(t('브라우저 메뉴에서 ‘앱 설치’나 ‘홈 화면에 추가’를 골라 주세요.'));}finally{if(s.installPrompt===prompt)s.installPrompt=null;if(dialog.open&&dialog.dataset.installGuide==='true')showInstallGuide();}return;}
  if(action==='install-notifications'){closeDialog();s.live.open=true;renderLive();document.querySelector('#pulse-notifications h2')?.focus();refreshDevice();return;}
  if(action==='share-home'){writeSessionShare('');return;}
  if(action==='share-retry'&&s.shareView?.token){void openSharedView(s.shareView.token);return;}
  if(action==='retry'&&s.roomHeld){const invite=heldInvite;holdRoom(false);keepHeld(invite||(OPEN_MAIL?HELD_MAIL:''));booting=true;render();await new Promise(go=>setTimeout(go,400));await start(invite);return;} // 바로 또 막혀도 다시 열어 본 것이 보이게 잠깐 흐른다
  if(action==='retry'){await start('',{manual:true});return;}
  if(action==='room-home'){holdRoom(false);resetContext();render();return;} // 열어 보던 요청도 놓는다. 늦게 온 답이 첫 화면에서 방으로 옮겨 가지 않게
  if(action==='refresh'){await refresh();return;}
  if(action==='reset-production-draft'){if(busy||loading)return;const form=button.closest('form');if(!form||!(/^(round-|preview-)/.test(form.dataset.form)||form.dataset.form==='deliverables'))return;const stamp=projectStamp();drafts.delete(draftKey(form));await refresh();if(current(stamp)&&!s.error)notice(t('쓰던 내용을 지우고 최신 내용을 불러왔어요. 새 내용에서 다시 골라 주세요.'));return;}
  if(action==='notifications'){s.live.open=!s.live.open;renderLive();if(s.live.open){document.querySelector('#pulse-notifications h2')?.focus();refreshDevice();}return;}
  if(action==='close-notifications'){s.live.open=false;renderLive();(roomCustomer()?document.querySelector('.app-header [data-room-do="more"]'):document.querySelector('[data-action=notifications]'))?.focus();return;}
  if(action==='device-notifications'){await enableDeviceNotices();return;}
  if(action==='read-notifications'){try{await live?.read('all');}catch(error){notice(error.message);}return;}
  if(action==='open-notification'){
    if(busy||loading)return;
    const item=s.live.notifications.find(row=>row.id===id);if(!item)return;
    const sourceEpoch=epoch,sourceIdentity=identity(),valid=()=>sourceEpoch===epoch&&sourceIdentity===identity();
    try{await live?.read(Array.isArray(item.ids)&&item.ids.length?item.ids:[id]);}catch(error){if(valid()){notice(error.message);live?.pull();}return;}
    if(!valid())return;
    const move=async()=>{
      if(!valid()||busy||loading)return;
      if(item.projectId!==s.project?.id){if(s.mode!=='staff')return;resetContext();}
      const moveEpoch=epoch,moveIdentity=identity();loading=true;
      try{await loadProject(item.projectId);}catch(error){if(moveEpoch===epoch)notice(error.message);return;}
      finally{if(moveEpoch===epoch){loading=false;scheduleInviteNavigation();}}
      if(moveEpoch!==epoch||moveIdentity!==identity()&&s.project?.id!==item.projectId||s.project?.id!==item.projectId)return;
      s.live.open=false;s.notificationCommentId=item.commentId||null;
      // 의뢰 흐름 손님은 대응표 하나(roomRoute)로 간다 — 대화는 묻기 화면, 최종본은 영상 화면의 그 최종본, 옛 탭 소식은 고객 방.
      const routed=roomCustomer()?roomRoute(item,s.project):null;
      if(routed?.journal){const at=journalModel(s.project).items.findIndex(item=>item.id===routed.journal);if(at>=JOURNAL_SHOWN)s.journalAll=true;}
      // 직원: 의뢰서가 있는 프로젝트의 손님 문의 알림은 의뢰 확인의 「문의와 답」으로 간다(조각 B2 · 답 칸이 거기 있다). 자료를 지운 의뢰(retired)는 그 칸이 없어 전처럼 간다.
      s.tab=routed?(routed.tab||roomTab(s.tab)):s.mode==='staff'&&item.type==='customer_support'&&s.project?.studio?.request&&s.project.studio.request.status!=='retired'?'desk':['overview','draft','desk','studio','results','strategy','direction','concepts','storyboard','review','history','manage'].includes(item.tab)?item.tab:'history';
      const versionId=routed?routed.versionId:item.versionId;if(versionId)s.versionId=versionId;
      // 의뢰 확인 화면 모듈을 아직 안 받았으면 받은 뒤에 그린다 — 알림이 가리키는 문의 줄에 바로 초점이 가게.
      if(s.tab==='desk'&&!s.deskView){loadDesk();if(deskLoading)await deskLoading;if(moveEpoch!==epoch||s.project?.id!==item.projectId)return;}
      // 인플루언서 광고 의뢰 소식: 창 모듈을 받은 뒤 그 의뢰 카드로(지난 의뢰면 펴서).
      if(s.tab==='people'){checkPeople();const p=peopleNow();if(p){const r=peopleRequests(s.project).find(row=>row.id===routed?.peopleId);if(r&&!openRequest(r))p.past=true;loadPeopleView(p);}if(peopleViewLoading)await peopleViewLoading;if(moveEpoch!==epoch||s.project?.id!==item.projectId)return;}
      render();
      if(routed?.journal){openJournal({target:routed.journal});return;}
      // 2판 ①부터 의뢰 흐름 손님의 준비 칸(바뀐 내용 · 준비 자료 · 납품 규격)은 의뢰서 서랍 안이다 — 그 알림은 서랍을 그 칸으로 연다(최종 검수 F2).
      if(roomCustomer()&&['changes','kickoff','deliverables'].includes(item.target)&&document.querySelector(`#room-brief [data-paper-for="${item.target}"]`)){showRoomPaper(item.target);return;}
      if(routed?.peopleId&&focusPeopleRequest(routed.peopleId))return;
      const pointer=item.messageId||item.commentId;
      const target=pointer&&Array.from(main.querySelectorAll('[data-message-id]')).find(node=>node.dataset.messageId===pointer&&(node.matches('article')||node.matches('[data-desk-talk] li')))
        ||item.requestId&&Array.from(main.querySelectorAll('[data-scene-request-id]')).find(node=>node.dataset.sceneRequestId===item.requestId)
        ||item.sceneId&&Array.from(main.querySelectorAll('.scene-card')).find(node=>node.id==='scene-'+item.sceneId)
        ||item.conceptId&&Array.from(main.querySelectorAll('.concept-card')).find(node=>node.id==='concept-'+item.conceptId)
        ||item.target==='deliverables'&&main.querySelector('.deliverables-panel')
        ||item.target==='kickoff'&&main.querySelector('.kickoff-card')
        ||item.target==='approval'&&main.querySelector('#review-approval')
        ||routed?.focus==='delivery'&&main.querySelector('#review-delivery');
      if(target){const hidden=target.closest('[data-panel][hidden]');if(hidden){s.reviewPanel=hidden.dataset.panel;main.querySelectorAll('[data-panel]').forEach(node=>{node.hidden=node!==hidden;});}for(let parent=target.parentElement;parent;parent=parent.parentElement)if(parent.tagName==='DETAILS')parent.open=true;target.setAttribute('tabindex','-1');target.classList.add('notification-target');target.focus({preventScroll:true});target.scrollIntoView({block:'center'});setTimeout(()=>target.classList.remove('notification-target'),5000);}
      else if(routed)window.scrollTo?.(0,0);else main.querySelector('[data-stage-content]')?.scrollIntoView({block:'start'});
    };
    if(item.projectId!==s.project?.id)withLeave(move);else await move();return;
  }

  if(action==='latest-version'){s.versionId=latestPreview()?.id||'';render();return;}
  if(action==='move-feedback-draft'){const form=main.querySelector('[data-form=feedback]'),entry=form&&drafts.get(draftKey(form));if(entry){entry.versionId=latestPreview()?.id||'';entry.values.seconds='';entry.values.action='feedback';entry.revision++;s.versionId=entry.versionId;render();notice(t('쓴 글을 최신 시안으로 옮겼어요. 영상 시간은 다시 넣어 주세요.'));}return;}
  if(action==='demo-next'&&demo){if(busy||loading)return;if(drafts.size){notice('쓰던 내용을 먼저 저장한 뒤 다음 단계로 가 주세요.');return;}const guide=demo.guide();if(guide.canAdvance){await mutate(async()=>demo.advance(),{message:'다음 단계를 열었어요.',after:result=>{s.tab=result.tab||demo.guide().tab;s.versionId='';}});}else{s.tab=guide.tab;render();}main.querySelector('.sx-shell-head h1,.sx-room-hero,.sx-dr')?.scrollIntoView({block:'start'});return;} // i18n-skip
  if(action==='demo-reset'&&demo){withLeave(()=>{confirmAction=async()=>{const result=demo.reset();resetContext();accept(result);s.tab='direction';render();notice('체험을 처음으로 되돌렸어요.');};openDialog('confirm',{title:'이 체험을 처음부터 다시 할까요?',text:`${s.desktopApp?'이 PC 앱':'이 브라우저'}에 남은 체험 기록(고른 것·의견·승인)만 지워요. 실제 프로젝트에는 영향이 없어요.`,button:'다시 시작'});});return;} // i18n-skip
  // 로그아웃: 직원 알림(로그아웃했어요)은 한국어 그대로, 손님 글은 번역한다.
  if(action==='logout'){const runLogout=()=>withLeave(async()=>{setBusy(true);try{await request(s.mode==='staff'?'/api/logout':'/pulse/api/logout',{...options(),body:{}});if(keepsDraftNotes())forgetDraftNotes(s.project.id);resetContext();s.opsSettings=null;keptDrafts=null;s.user=null;s.workspace=null;s.csrf='';s.entryError=null;render();notice(s.mode==='staff'?'로그아웃했어요.':t('이 기기에서 프로젝트 연결을 닫았어요.'));}catch(error){notice(error.message);}finally{setBusy(false);}});if(s.mode==='customer'&&!demo){confirmAction=async()=>{closeDialog();runLogout();};openDialog('confirm',{title:t('이 기기에서 연결을 닫을까요?'),text:mailOpenAvailable===false?t('다시 열려면 담당자에게 받은 링크가 필요해요. 이 기기에 켜 둔 알림과 「이 기기 기억하기」도 함께 꺼져요.'):t('다시 열려면 받으신 링크로 들어오거나 의뢰서에 적은 메일을 첫 화면에서 입력해야 해요. 이 기기에 켜 둔 알림과 「이 기기 기억하기」도 함께 꺼져요.'),button:t('연결 닫기')});return;}runLogout();return;} // i18n-skip
  // 기억했다는 알림: 한국어는 PC 앱 창 · 브라우저를 나눠 쓰는 원문 그대로(pulse-install-client 시험이 그 꼴을 본다), 다른 언어는 같은 문장을 자리표로 옮긴다.
  if(action==='remember-device'){if(busy||loading||s.mode!=='customer'||demo||!s.project)return;button.disabled=true;try{const result=await deviceRequest('/pulse/api/remember-device',{csrf:s.csrf,body:{}});s.live.rememberKnown=true;s.live.remembered=!!result?.deviceConnection?.remembered;s.rememberOffer=false;if(s.live.remembered)noteRemember('r');render();renderLive();notice(locale()==='ko'?`이 기기를 기억했어요. 30일 동안 링크 없이 ${s.desktopApp?'이 PC 앱':'이 브라우저'}에서 열려요.`:t('이 기기를 기억했어요. 30일 동안 링크 없이 {where}에서 열려요.',{where:s.desktopApp?t('이 PC 앱'):t('이 브라우저')}));}catch(error){notice(error.message);}finally{button.disabled=false;}return;} // i18n-skip
  if(action==='reply-copy'){copyRow(button,dialog);return;}
  if(action==='mail-leave'){if(s.mode==='customer'&&!demo&&s.project?.mail){s.moreOpen=false;openDialog('mail',{mail:s.project.mail.mailOn===true?s.project.mail.mailTo||'':''});}return;}
  if(action==='mail-dismiss'){try{localStorage.setItem(mailQuietKey(),'1');}catch{}render();return;}
  if(action==='remember-dismiss'){s.rememberOffer=false;noteRemember('1');render();return;}
  if(action==='admin'&&s.mode==='staff'){withLeave(async()=>{resetContext();await openAdmin('crm');});return;} // i18n-skip
  if(action==='admin-tab'&&s.mode==='staff'){const nextTab=button.dataset.tab||'crm';withLeave(async()=>{drafts.clear();await openAdmin(nextTab);main.querySelector(`[data-action="admin-tab"][data-tab="${CSS.escape(nextTab)}"]`)?.focus({preventScroll:true});});return;} // i18n-skip
  if(action==='admin-reload'&&s.mode==='staff'&&s.admin){await openAdmin(s.admin.tab||'crm');return;} // i18n-skip
  // i18n-skip-start
  if(action==='board-nudge'&&s.mode==='staff'){
    const proj=(s.workspace?.projects||[]).find(item=>item.id===id);if(!proj)return;
    void loadStaffHelpers().then(h=>{
      const msg=h.renderKakaoMessage('nudge',proj,{templates:s.opsSettings?.kakaoTemplates});
      // 운영 설정의 안부 문구에 초대코드 자리가 있으면 보드에서는 코드를 몰라 빈 글이 된다. 빈 글을 복사하지 않고 프로젝트 안에서 복사하도록 알린다.
      if(!msg){notice('이 안부 문구에는 초대코드가 들어가요. 프로젝트 데스크에서 초대코드를 만든 뒤 복사해 주세요.');return;}
      return copyText(msg).then(()=>notice('안부 카톡 문구를 복사했어요. 카톡에 붙여 넣어 보내세요.'),()=>notice('복사하지 못했어요. 프로젝트 안에서 카톡 안내를 복사해 주세요.'));
    },()=>notice('도구를 불러오지 못했어요. 새로 고쳐 주세요.'));
    return;
  }
  // i18n-skip-end
  if(action==='brands'&&s.mode==='staff'){withLeave(async()=>{resetContext();await openBrands();});return;}
  if(action==='people-roster'&&s.mode==='staff'){withLeave(async()=>{resetContext();await openRoster();});return;} // i18n-skip
  if(action.startsWith('people-')&&s.mode==='staff'&&s.roster){await rosterAct(action,button);return;}
  if(action==='results-board'&&s.mode==='staff'&&button.closest('.staff-subnav')){withLeave(async()=>{resetContext();await openBoard('',{focus:'[data-action="results-board"]'});});return;} // i18n-skip
  if(action==='ledger'&&s.mode==='staff'&&button.closest('.staff-subnav')){withLeave(async()=>{resetContext();await openLedger('',{focus:false});main.querySelector('[data-action="ledger"]')?.focus({preventScroll:true});});return;} // i18n-skip
  if(action==='results-board'&&s.mode==='staff'){withLeave(async()=>{resetContext();await openBoard();});return;}
  if(action==='ledger'&&s.mode==='staff'){const retry=!!button.closest('.ledger-retry');withLeave(async()=>{resetContext();await openLedger('',{focus:retry});});return;}
  if(action==='ledger-month'&&s.ledger&&/^\d{4}-(0[1-9]|1[0-2])$/.test(button.dataset.month||'')){if(button.dataset.month!==s.ledger.month)void openLedger(button.dataset.month,{focus:true});return;}
  if(action==='brand-pick'&&s.brands){const pick={kind:button.dataset.kind,id};withLeave(async()=>{drafts.clear();s.brands.detail=null;await openBrands(pick);});return;}
  if(action==='intake-open'){void intakeSave({open:true},'새 의뢰를 다시 받아요. 손님 화면에는 1~2분 안에 보여요.');return;} // i18n-skip
  // 「쉬기」(머리 띠 · 쉬는 줄): 쉬는 칸은 첫 화면 본문에 연다 — 프로젝트 · 고객 브랜드를 보던 중이면 첫 화면으로 돌아가서 연다(작업실 11-13).
  if(action==='intake-sheet'&&s.mode==='staff'){if(!s.staffIntake?.canEdit)return;const openSheet=()=>{s.intakeSheet=true;render();const field=main.querySelector('[data-form=intake-pause] input');field?.focus({preventScroll:true});field?.closest('[data-intake]')?.scrollIntoView?.({block:'nearest'});};if(s.project||s.brands||s.ledger||s.board||s.admin||s.roster)withLeave(async()=>{resetContext();try{await loadWorkspace();}catch(error){notice(error.message);}openSheet();});else openSheet();return;}
  if(action==='intake-sheet-close'){const form=main.querySelector('[data-form=intake-pause]');if(form)drafts.delete(draftKey(form));s.intakeSheet=false;render();document.querySelector('[data-action=intake-sheet]')?.focus({preventScroll:true});return;}
  if(action==='seats-sheet'&&s.mode==='staff'){if(!s.staffIntake?.canEdit)return;s.seatsSheet=true;render();main.querySelector('[data-form=pulse-seats] input')?.focus({preventScroll:true});return;}
  if(action==='seats-sheet-close'){for(const name of ['pulse-seats','pulse-held']){const form=main.querySelector(`[data-form=${name}]`);if(form)drafts.delete(draftKey(form));}s.seatsSheet=false;render();document.querySelector('[data-action=seats-sheet]')?.focus({preventScroll:true});return;}
  if(action==='seat-held-remove'){void seatsSave('held',{remove:id},'잡아 둔 자리를 풀었어요.');return;} // i18n-skip
  if(action==='staff-stage'){s.staffStage=button.dataset.stage||'';render();return;}
  if(action==='projects'){withLeave(async()=>{resetContext();try{await loadWorkspace();render();}catch(error){render();notice(error.message);}});return;}
  if(action==='open-project'){withLeave(async()=>{resetContext();loading=true;try{await loadProject(id);render();}catch(error){notice(error.message);}finally{loading=false;scheduleInviteNavigation();}});return;}
  if(action==='new-project'){s.newProject=true;render();main.querySelector('[data-form=new-project] input')?.focus();return;}
  if(action==='cancel-new'){withLeave(()=>{s.newProject=false;render();});return;}
  if(!s.project)return;
  // 작업 소식(운영 조각 4): 쓰기 · 고치기는 대화 창, 올리기 · 거두기는 한 번 더 묻는다(올리면 손님 알림, 거두면 그림 파일까지 지워질 수 있다).
  if(action==='desk-progress-new'||action==='desk-progress-edit'){const model=deskModel(s.project)||{},item=action==='desk-progress-edit'?(model.progress||[]).find(value=>value.id===id&&value.state==='draft'):null;if(action==='desk-progress-edit'&&!item){notice('고칠 초안을 찾지 못했어요. 최신 내용을 불러와 주세요.');return;}const nowStep=model.make?model.make.steps[model.make.now]?.id||'':'',preset=button.dataset.step||'';openDialog('desk-progress',{...trOf(),...(model.photo?{photo:true}:{}),...(model.makeSteps?{clips:true,steps:makeStepsOf(model.photo).map(({id:value,name})=>({id:value,name}))}:{}),...(item?{id:item.id,text:item.text,stage:item.stage,step:item.step||'',pictures:item.pictures}:{stage:preset?'make':['check','draft','make','review'].find(value=>value===roomStage(roomState(s.project)))||'',step:preset||nowStep,...(preset?{preset:true}:{})}),used:model.progressUsed||0,owner:s.project?.ownerName||''});return;} // i18n-skip
  // 제작 세부 단계(12-18): 「다음 단계로」와 단계 목록 모두 확인 창 없이 바로 바꾸고 8초 동안 되돌리기 알림을 띄운다(changeMakeStep).
  if(action==='desk-make-next'||action==='desk-make-pick'){void changeMakeStep(button.dataset.step||'',button.dataset.from||'',button.dataset.since||'',action==='desk-make-next'?'next':'pick');return;}
  if(action==='desk-progress-post'){confirmAction=()=>mutate(()=>studioAction('progress_post',{id}),{message:'손님에게 올렸어요. 앱 안 알림이 가요.',after:closeDialog});openDialog('confirm',{title:'이 소식을 손님에게 올릴까요?',text:'손님 일지와 저희 차례 화면에 「작업 중인 화면이에요. 완성본이 아니에요」와 함께 보이고 앱 안 · 기기 알림이 가요. 올린 뒤에는 고칠 수 없고 거두기만 할 수 있어요.',button:'손님에게 올리기'});return;} // i18n-skip
  if(action==='desk-progress-withdraw'){confirmAction=()=>mutate(()=>studioAction('progress_withdraw',{id}),{message:'소식을 거뒀어요.',after:closeDialog});openDialog('confirm',{title:'이 소식을 거둘까요?',text:'손님 일지 · 화면 · 알림에서 빠져요. 이 소식에만 올린 그림과 클립은 파일까지 지워요(다른 소식이나 다른 곳에서 쓰는 파일은 남아요). 되돌릴 수 없어요.',button:'거두기'});return;} // i18n-skip
  if(action==='desk-bonus-edit'){const b=deskModel(s.project)?.bonus;if(!b){notice('이 프로젝트에는 보너스 꾸러미가 없어요.');return;}if(b.state==='posted'&&!b.stale){notice('올린 꾸러미는 거둔 뒤에 고칠 수 있어요.');return;}openDialog('desk-bonus',{bonus:b});return;} // i18n-skip
  if(action==='desk-bonus-post'){confirmAction=()=>mutate(()=>studioAction('bonus_post'),{message:'꾸러미를 손님에게 올렸어요.',after:closeDialog});openDialog('confirm',{title:'이 꾸러미를 손님에게 올릴까요?',text:'손님 방의 문 안에 꾸러미가 들어가요. 납품하고 10분이 지났으면 앱 알림과 메일도 함께 가요. 올린 뒤에는 고칠 수 없고 거두기만 할 수 있어요.',button:'손님에게 올리기'});return;} // i18n-skip
  if(action==='desk-bonus-withdraw'){confirmAction=()=>mutate(()=>studioAction('bonus_withdraw'),{message:'꾸러미를 거뒀어요.',after:closeDialog});openDialog('confirm',{title:'이 꾸러미를 거둘까요?',text:'손님 방과 전체 받기, 알림에서 빠져요. 파일과 글은 남아 있어 고쳐 다시 올릴 수 있어요.',button:'거두기'});return;} // i18n-skip
  // 움직이는 컷(12-24): 표가 남은 새 컷을 보여 드린다. 본 그 파일(data-clip)만 보낸다 — 그사이 도구가 새로 붙였으면 서버가 409로 다시 보게 한다. 잘못 눌렀으면 8초 안에 되돌린다.
  if(action==='desk-cuts-show'){const box=button.closest('[data-desk-cuts]'),cuts=[...(box?.querySelectorAll('[data-desk-cut]:checked')||[])].map(input=>({sceneId:input.value,clip:input.dataset.clip})),again=[...(box?.querySelectorAll('[data-desk-cut]:checked')||[])].some(input=>input.dataset.redo!==undefined)/* 고쳐 구운 컷을 보여 드리면 손님이 보던 앞 컷은 지워져 되돌릴 것이 없다 */,pid=s.project.id;if(!cuts.length){notice('보여 드릴 컷을 하나 이상 골라 주세요.');return;}const ok=await mutate(()=>studioAction('make_cuts_show',{for:box.dataset.for,cuts}),{message:`컷 ${cuts.length}개를 손님에게 보여 드렸어요.`});if(ok&&s.project?.id===pid&&!again)noticeUndo('되돌리기',()=>s.project?.id===pid?mutate(()=>studioAction('make_cuts_hide',{sceneIds:cuts.map(cut=>cut.sceneId),undo:true}),{message:'방금 보여 드린 컷을 거뒀어요.'}):undefined);return;} // i18n-skip
  if(action==='desk-cut-hide'){confirmAction=()=>mutate(()=>studioAction('make_cuts_hide',{sceneIds:[id]}),{message:'컷을 거뒀어요.',after:closeDialog});openDialog('confirm',{title:`${String(button.dataset.no||'').padStart(2,'0')}번 컷을 거둘까요?`,text:'손님 방에서 이 컷이 다시 「만드는 중」으로 돌아가요. 고친 컷을 새로 구우면 그때 다시 보여 드릴 수 있어요.',button:'거두기'});return;} // i18n-skip
  // 함께 드리는 선물(12-24): 납품할 때는 납품 창의 「선물도 함께 보내기」가 함께 올린다. 여기는 납품 뒤에 만든 것을 보내고, 보낸 것을 거두는 자리다.
  if(action==='desk-gift-post'){const kinds=String(button.dataset.kinds||'').split(',').filter(Boolean),names=kinds.map(kind=>deskGiftName(kind));if(!kinds.length)return;confirmAction=()=>mutate(()=>studioAction('gift_post',{kinds}),{message:'선물을 손님에게 보냈어요.',after:closeDialog});openDialog('confirm',{title:'이 선물을 손님에게 보낼까요?',text:`${names.join(', ')}${batchim(names.at(-1))?'이':'가'} 손님 방의 문 안에 들어가요. 납품하고 10분이 지났으면 앱 알림과 메일도 함께 가요.`,button:'보내기'});return;} // i18n-skip
  if(action==='desk-gift-withdraw'){const kind=button.dataset.kind||'';confirmAction=()=>mutate(()=>studioAction('gift_withdraw',{kinds:[kind]}),{message:'선물을 거뒀어요.',after:closeDialog});openDialog('confirm',{title:`${deskGiftName(kind)}${batchim(deskGiftName(kind))?'을':'를'} 거둘까요?`,text:'손님 방과 전체 받기, 알림에서 빠져요. 파일은 남아 있어 다시 보낼 수 있어요.',button:'거두기'});return;} // i18n-skip
  if(action==='desk-confirm'){confirmAction=()=>mutate(()=>studioAction('request_confirm'),{message:'확인을 마쳤어요. 답을 제작 설계로 옮겼어요.',after:closeDialog});openDialog('confirm',{title:'의뢰서 확인을 끝낼까요?',text:'답을 제작 설계로 옮기고, 고객 화면은 「1차안을 만들고 있어요」로 바뀌어요.',button:'확인 끝'});return;} // i18n-skip
  if(action==='desk-due'){openDialog(action,{dueDate:s.project?.studio?.request?.payment?.dueDate||''});return;}
  // 자리 경고(셋째 서버 검수 GC3): 「결제 안내는 이미 남겼어요」는 안내를 실제로 남긴 요청에만(앞 판 서버는 요청이 곧 「나눈 말」 안내), 받는 계좌 없이 열린 요청은 손님 방의 「준비하고 있어요」를 말한다.
  if(action==='desk-kmong-prepaid'){if(s.mode!=='staff')return;openDialog('desk-kmong-prepaid',{needPackage:s.project?.studio?.request?.status==='writing'||!s.project?.studio?.request?.answers?.package||s.project.studio.request.answers.package==='ask'});return;} if(action==='desk-marketing-off'){if(busy||loading||s.mode!=='staff')return;await mutate(()=>studioAction('request_contact',{marketingConsent:false}),{message:'후속 안내만 껐어요. 진행 메일은 그대로 가요.'});return;} // i18n-skip
  if(action==='desk-kmong-copy'){const text=button.dataset.text||'';if(!text)return;const done=()=>notice('복사했어요. 크몽 메시지에 붙여 넣어 주세요.');const manual=()=>{const node=button.closest('li')?.querySelector('[data-kmong-text]');try{const range=document.createRange();range.selectNodeContents(node);const selection=getSelection();selection.removeAllRanges();selection.addRange(range);if(document.execCommand?.('copy')){done();return;}}catch{}notice('복사하지 못했어요. 글을 직접 골라 복사해 주세요.');};if(!navigator.clipboard?.writeText){manual();return;}navigator.clipboard.writeText(text).then(done,manual);return;} // i18n-skip
  if(action==='desk-kakao-stage'){s.kakaoStage=button.dataset.stage||'';render();main.querySelector(`[data-action="desk-kakao-stage"][data-stage="${CSS.escape(s.kakaoStage)}"]`)?.focus({preventScroll:true});return;} // i18n-skip
  if(action==='desk-kakao-copy'){const box=main.querySelector('[data-kakao-text]');const text=box?box.value:'';if(!text)return;copyText(text).then(()=>notice(s.inviteUrl?'카톡 안내 문구를 복사했어요. 바로 붙여 넣어 보내세요.':'카톡 안내 문구를 복사했어요(초대 링크는 빠져 있어요). 이전에 보낸 전용 링크와 함께 안내해 주세요.'),()=>notice('복사하지 못했어요. 글 상자를 직접 선택해 복사해 주세요.'));return;} // i18n-skip
  if(action==='share-issue'){if(busy||loading)return;const seq=++projectShareSeq;setBusy(true);try{const result=await request(staffPath('/share'),{...options(),body:{}});if(seq!==projectShareSeq)return;const url=`${location.origin}${location.pathname}#share=${encodeURIComponent(result.token)}`;s.projectShare={projectId:s.project.id,active:true,url,createdAt:result.createdAt,expiresAt:result.expiresAt};render();notice('팀원 · 대표님용 읽기 전용 공유 링크를 만들었어요.');}catch(error){if(error.status===401){connectionExpired();return;}notice(error.message);}finally{setBusy(false);}return;} // i18n-skip
  if(action==='share-copy'){const url=button.dataset.url||s.projectShare?.url||'';if(!url)return;copyText(url).then(()=>notice('공유 링크를 복사했어요.'),()=>notice('복사하지 못했어요. 링크 칸에서 직접 복사해 주세요.'));return;} // i18n-skip
  if(action==='share-revoke'){if(busy||loading)return;const seq=++projectShareSeq;setBusy(true);try{await request(staffPath('/share'),{...options(),method:'DELETE'});if(seq!==projectShareSeq)return;s.projectShare={projectId:s.project.id,active:false,url:''};render();notice('읽기 전용 공유 링크를 닫았어요.');}catch(error){if(error.status===401){connectionExpired();return;}notice(error.message);}finally{setBusy(false);}return;} // i18n-skip
  // i18n-skip-start
  if(action==='desk-direction-autofill'){
    const form=dialog.querySelector('form[data-form="desk-direction"]');if(!form||!s.project)return;
    const snapProjId=s.project.id;
    const snapValues=new Map();
    for(const el of form.elements){
      if(!el.name)continue;
      if(el.type==='radio'){if(el.checked)snapValues.set(el.name,el.value);}
      else if(!snapValues.has(el.name))snapValues.set(el.name,String(el.value||''));
    }
    void loadStaffHelpers().then(h=>{
      if(!form.isConnected||!dialog.open||s.project?.id!==snapProjId)return;
      const draft=h.autoDraftDirection(s.project);
      let filled=0,kept=0;
      const put=(name,val,{countKept=true}={})=>{
        const el=form.elements[name];if(!el||val===''||val===undefined||val===null)return;
        const before=snapValues.get(name)||'';
        if(typeof el.length==='number'&&!el.tagName){
          const radios=[...el],cur=radios.find(r=>r.checked)?.value||'';
          if(cur||cur!==before){if(countKept)kept++;return;}
          const hit=radios.find(r=>r.value===String(val));
          if(hit){hit.checked=true;hit.dispatchEvent(new Event('change',{bubbles:true}));filled++;}
          return;
        }
        const cur=String(el.value||'');
        if(cur.trim()||cur!==before){if(countKept)kept++;return;}
        el.value=String(val);el.dispatchEvent(new Event('input',{bubbles:true}));filled++;
      };
      put('lead',draft.lead);
      (draft.options||[]).forEach((opt,i)=>{
        put('name'+i,opt.name);
        put('sentence'+i,opt.sentence);
        put('flow'+i,(opt.flow||[]).map(line=>`${line.at} ${line.text}`).join('\n'));
        put('why'+i,opt.why);
      });
      if(draft.modelId&&form.elements.modelId)put('modelId',draft.modelId,{countKept:false});
      if(draft.price)put('price',draft.price,{countKept:false});
      if(draft.revisions!==''&&draft.revisions!==undefined)put('revisions',draft.revisions,{countKept:false});
      const priceNote=draft.priceBlank?' 금액과 수정 횟수는 직접 적어 주세요.':'';
      notice(!filled?'이미 모든 칸에 내용이 채워져 있어 그대로 두었어요.':kept?`비어 있는 칸에만 방향 초안을 채웠어요. 기존에 적으신 내용은 그대로 두었어요.${priceNote}`:`의뢰서 내용을 바탕으로 방향 두 안 초안을 채웠어요.${priceNote||' 표현을 다듬어 보내 주세요.'}`);
    },()=>notice('도구를 불러오지 못했어요. 새로 고쳐 주세요.'));
    return;
  }
  // i18n-skip-end
  if(action==='desk-pay-request'||action==='desk-pay-confirm'||action==='desk-pay-cancel'){const model=deskModel(s.project)||{},guided=!!model.paymentGuide,kst=new Date(Date.now()+9*3600000),today=kst.toISOString().slice(0,10);if(model.payDays)kst.setUTCDate(kst.getUTCDate()+model.payDays);let defaultGuide='';if(guided&&action==='desk-pay-request'){const stamp=projectStamp();try{const ops=await request('/api/pulse/ops-settings');if(!current(stamp))return;s.opsSettings=ops;defaultGuide=ops?.bankGuide?.formatted||'';}catch{if(!current(stamp))return;defaultGuide='';notice('최신 기본 입금 계좌를 불러오지 못해 자동 채우기를 건너뛰었어요. 직접 입력해 주세요.');}}openDialog(action,{number:model.number,amount:model.payAmount,...(guided?{guided:true,paidOn:today,payDays:model.payDays||0,dueDate:''}:{dueDate:model.payDays?kst.toISOString().slice(0,10):''}),...(guided&&action==='desk-pay-request'?{...trOf(),defaultGuide,...(model.payment?.status==='requested'&&typeof model.payment.guide==='string'&&model.payment.guide.trim()?{guide:model.payment.guide}:{})}:{}),...(model.photo?{photo:true}:{}),...(model.seat&&action==='desk-pay-request'?{seatWarn:model.payment?.status==='requested'?(!guided||typeof model.payment.guide==='string'&&model.payment.guide.trim()?`이 건은 아직 제작 자리 차례가 아니에요(${seatCount(s.project)}). 결제 안내는 이미 남겼어요. 다시 적어도 자리 수를 넘겨 받아요.`:`이 건은 아직 제작 자리 차례가 아니에요(${seatCount(s.project)}). 손님 방에는 「결제 안내를 준비하고 있어요」가 떠 있어요. 받는 계좌를 적어 보내면 자리 수를 넘겨 받아요.`):`이 건은 아직 제작 자리 차례가 아니에요(${seatCount(s.project)}). 손님 화면에는 「결제 안내는 ${model.seat.when} 드려요」 줄이 떠 있어요. 그래도 보내면 자리 수를 넘겨 받아요.`}:model.seat&&action==='desk-pay-confirm'?{seatWarn:`이 건은 아직 제작 자리 차례가 아니에요(${seatCount(s.project)}). 결제를 확인하면 자리 수를 넘겨 제작을 시작해요.`}:{}),...(action==='desk-pay-confirm'&&s.project?.studio?.request?.paymentLedger?{ledger:true,requested:Number.isSafeInteger(s.project.studio.request.payment?.amount)&&s.project.studio.request.payment.status==='requested'?s.project.studio.request.payment.amount:null,...(Array.isArray(s.project.studio.request.paymentAmounts)&&s.project.studio.request.paymentAmounts.length>1&&s.project.studio.request.paymentAmounts.every(Number.isSafeInteger)?{amounts:s.project.studio.request.paymentAmounts}:{})}:{})});return;} // i18n-skip
  if(action==='desk-ask'){const model=deskModel(s.project);const lines=(model?.checks||[]).filter(item=>!item.ok).map(item=>{const label=String(item.label||'').trim();if(/없어요$/.test(label))return `${label.replace(/[이가]? ?없어요$/,'').trim()} — 장면 구성에 꼭 필요해서 미리 받아 두고 싶어요.`;if(label.includes('사실 확인'))return `${label} — 화면에 그대로 들어갈 문구라 확정 여부를 확인해 주세요.`;return '';}).filter(Boolean).slice(0,6).join('\n');openDialog('desk-ask',{...trOf(),suggested:lines});return;} // i18n-skip
  if(action==='desk-direction'){const r=s.project.studio?.request||{},prepaidDue=r.payment?.status==='confirmed'&&r.payment.prepaid===true&&r.payment.dueDate?r.payment.dueDate:'',d=r.directionProposal,a=r.answers||{},pkg=PACKAGES.find(item=>item.id===a.package),today=new Date(Date.now()+9*3600000);today.setUTCDate(today.getUTCDate()+(pkg?.days||14));const active=[...ACTIVE_ROSTER_MODELS].sort((x,y)=>Number(MODEL_LINES[y.id]?.fits?.includes(a.kind)||0)-Number(MODEL_LINES[x.id]?.fits?.includes(a.kind)||0)),models=[...active,...rosterWith(d?.modelId,...(a.models||[]),r.modelProposal?.modelId).filter(model=>!active.includes(model))];openDialog('desk-direction',{...trOf(),bold:a.bold||'',...(d?.status==='open'?{lead:d.lead,options:d.options,modelId:d.modelId,price:d.price,dueDate:prepaidDue||d.dueDate,revisions:d.revisions,round:d.round}:{round:d?.status==='declined'?d.round+1:1,prior:d?.status==='declined'?{names:d.options.map(o=>o.name),answer:d.answer}:null,modelId:a.models?.[0]||r.modelProposal?.modelId||'',price:paidPriceOf(r),packagePrice:pkg?.days&&pkg.price>0?Math.round(pkg.price*10000):null,dueDate:prepaidDue||(pkg?.days?'':today.toISOString().slice(0,10)),revisions:pkg?.revisions??3}),...(pkg?.days&&!prepaidDue?{undated:true}:{}),...deskNoModel(a,s.project.studio?.strategy?.data?.castingSelection),...(s.project.seat&&pkg?.days?{seatUndated:true,seat:`제작 자리가 차 있어요(${seatCount(s.project)}). 받으실 날을 비우고 보내면 손님에게 「결제한 날부터 ${pkg.days}일이에요. 결제 안내는 자리가 나는 대로 드려요」로 보여요. 날짜를 적으면 그 날로 약속해요.`}:s.project.seat?{seat:`제작 자리가 차 있어요(${seatCount(s.project)}). 이 구성은 기간이 정해져 있지 않아 받으실 날을 꼭 적어 주세요.`}:{}),models,assets:s.project.studio?.assets||[]});return;} // i18n-skip
  if(action==='desk-settle'){const d=s.project.studio?.request?.directionProposal;openDialog('desk-settle',{options:d?.options||[]});return;}
  if(action==='desk-propose'){openDialog('desk-propose',{...trOf(),kind:s.project.studio?.request?.answers?.kind||'',modelId:s.project.studio?.request?.modelProposal?.modelId||''});return;}
  if(action==='desk-review'){openDraftReview();return;}
  if(s.mode==='staff'&&(action==='kit-up'||action==='kit-remove'||action==='kit-sound-remove')){if(s.canEdit&&!s.demo)await draftKitMove(action,Number(button.dataset.index));return;}
  if(action==='desk-send'){const st=s.project.studio||{},scenes=(st.scenes||[]).filter(scene=>scene.visibility==='customer'),round=st.request?.rounds?.at(-1);openDialog('desk-send',{...trOf(),...(st.request?.answers?.package==='photo'?{photo:true,confirmed:st.request?.payment?.status==='confirmed'}:{}),flow:!!st.request?.paymentFlow,paid:!st.request?.paymentFlow||st.request?.payment?.status==='confirmed'||st.request?.answers?.package==='photo'&&!(st.request?.rounds||[]).some(item=>item.kind==='images'&&item.approvedAt),trMissing:sceneTrMissing(scenes),count:scenes.length,kind:scenes.length&&scenes.every(scene=>scene.assetId||scene.imageUrl)?'images':'script',...(st.request?.pendingRound?.note?{note:st.request.pendingRound.note}:{}),oneLine:st.request?.pendingRound?.oneLine||round?.oneLine||st.strategy?.data?.primaryPromise||deskModel(s.project)?.note?.lines?.[0]||'',...(draftAsks()?{review:true}:draftBoss()?{preview:true,...(st.request?.draftNotify?{later:true}:{})}:{}),...(st.request?.pendingRound?.translation?{trSaid:st.request.pendingRound.translation}:{}),...(st.request?.draftKit?{kit:kitSummary(st,scenes)}:{}),...(st.request?.answers?{notice:st.request.answers.notice||'',noticeText:st.request.answers.noticeText||''}:{})});return;}
  // 휴대폰에서는 판의 제목에 선다: 이름은 이미 채워져 있는데 글자판이 올라오면 확인 칸과 보내기 단추를 덮는다(12-26).
  if(action==='open-round-submit'){const newest=latestPreview()?.id;if(newest&&s.versionId&&s.versionId!==newest&&!main.querySelector('.round-submit')){s.versionId=newest;s.compare=false;render();}/* 보내는 칸은 최신 시안에만 선다. 이전 시안을 보다 누르셔도 열린다(12-26 검수) */const shut=main.querySelector('.round-submit')?.closest('[data-panel][hidden]');if(shut){s.reviewPanel=shut.dataset.panel;render();}/* 판만 바꿔 끼우면 묻기로 돌아가는 단추가 서지 않는다(12-26 검수) */const box=main.querySelector('.round-submit');if(box){const name=box.querySelector('[name=representativeName]'),title=keysRise(name)&&box.querySelector('h2');box.open=true;if(title){box.scrollIntoView({block:'center'});title.focus({preventScroll:true});}else writeIn(name,{show:box});}return;}
  if((action.startsWith('round-')||action.startsWith('deliverable-'))&&(busy||loading))return;
  if(await production.click(button))return;
  if(action==='strategy-discard'){if(busy||loading)return;drafts.delete([identity(),'strategy',''].join(':'));closeDialog();render();notice('쓰던 내용을 되돌렸어요. 저장된 제작 설계가 보여요.');return;} // i18n-skip
  if(['request-strategy-review','confirm-strategy','confirm-strategy-save'].includes(action)){
    if(drafts.has([identity(),'strategy',''].join(':'))){notice(strategyUnsavedReviewMessage(s.project.studio?.strategy));s.tab='strategy';closeDialog();render();return;}
    if(action==='request-strategy-review')await mutate(()=>studioAction('request_strategy_review'),{message:'고객에게 제작 설계 확인을 요청했어요.'}); // i18n-skip
    if(action==='confirm-strategy')openDialog('strategy-confirm',s.project.studio.strategy);
    if(action==='confirm-strategy-save')await mutate(()=>studioAction('confirm_strategy',{strategyRevision:Number(button.dataset.revision)}),{message:'제작 설계를 확인했어요.',after:closeDialog}); // i18n-skip
    return;
  }
  if(action==='kickoff-reference'||action==='kickoff-strategy'){if(busy||loading)return;if(roomCustomer()){showRoomPaper('kickoff');return;}s.tab=action==='kickoff-reference'?'direction':'strategy';render();const form=main.querySelector(action==='kickoff-reference'?'[data-form=reference]':'[data-form=strategy]');if(form){const details=form.closest('details');if(details)details.open=true;const input=form.querySelector('input:not([type=hidden]),textarea,select');const group=input?.closest('details');if(group)group.open=true;form.scrollIntoView({block:'start',behavior:'auto'});input?.focus({preventScroll:true});}return;}
  if(action==='changes-strategy'){if(busy||loading)return;if(roomCustomer()){showRoomPaper('changes');return;}s.tab='strategy';render();const agreement=main.querySelector('.strategy-agreement');if(agreement){agreement.setAttribute('tabindex','-1');agreement.focus({preventScroll:true});agreement.scrollIntoView({block:'center',behavior:'auto'});}return;}
  if(action==='changes-scene'){if(busy||loading||s.mode!=='staff')return;if(!s.project.studio?.scenes?.some(scene=>scene.id===id)){notice('이 장면이 바뀌었어요. 최신 내용을 불러와 주세요.');return;}s.tab='storyboard';render();const card=Array.from(main.querySelectorAll('.scene-card')).find(node=>node.id==='scene-'+id);if(card){card.setAttribute('tabindex','-1');card.focus({preventScroll:true});card.scrollIntoView({block:'center',behavior:'auto'});}return;} // i18n-skip
  if(action==='casting-code-save'){if(busy||loading)return;const form=main.querySelector('[data-form=strategy]'),item=readCastingCode(button.dataset.code).items[0],otherEdits=!!form&&Object.keys(drafts.get(draftKey(form))?.values||{}).some(name=>!name.startsWith('cast_'));if(!form||!applyCastingItem(form,item)){notice('모델·스타일 칸을 찾지 못했어요. 「최신 내용 불러오기」를 누른 뒤 다시 저장해 주세요.');return;}const invalid=form.querySelector('input:invalid,textarea:invalid,select:invalid');if(invalid){for(let group=invalid.closest('details');group;group=group.parentElement?.closest('details'))group.open=true;invalid.scrollIntoView({block:'center'});invalid.reportValidity();notice('조합은 채웠어요. 제작 설계에서 표시한 칸을 고친 뒤 저장해 주세요.');return;}castingCodeSave={item,otherEdits,text:button.closest('.casting-code')?.querySelector('[data-casting-code]')?.value??''};form.requestSubmit();return;} // i18n-skip
  if(action==='casting-open'){const section=main.querySelector('.casting-configurator');const group=section?.closest('details');if(group)group.open=true;if(section){section.scrollIntoView({block:'start',behavior:'auto'});section.querySelector('input')?.focus({preventScroll:true});}return;}
  if(action==='version-pick'){const video=main.querySelector('#review-video'),at=video?.dataset.holding?0:(video?.currentTime||0),playing=!!video&&!video.paused;s.versionId=id;s.compare=false;render();const next=main.querySelector('#review-video');if(next&&next.dataset.version===id&&at){const jump=()=>{next.currentTime=Math.min(at,next.duration||at);if(playing)next.play().catch(()=>{});};if(next.readyState>=1)jump();else next.addEventListener('loadedmetadata',jump,{once:true});}return;}
  if(action==='review-panel'){s.reviewPanel=button.dataset.panel;render();if(s.reviewPanel==='ask')writeIn(main.querySelector('.review-form textarea'));return;}
  if(action==='tab'){const toContent=button.dataset.scroll==='content',toInquiry=button.dataset.scroll==='inquiry',toDeliverables=button.dataset.scroll==='deliverables';s.tab=button.dataset.tab;if(toInquiry)s.reviewPanel='ask';s.error='';render();const target=main.querySelector(toContent?'[data-stage-content]':toInquiry?'.review-form':toDeliverables?'.deliverables-panel':'.tab-panel');if(toContent||toInquiry||toDeliverables){target?.scrollIntoView({block:'start',behavior:'auto'});if(toInquiry)writeIn(target?.querySelector('textarea'));}else if(typeof window.scrollTo==='function')window.scrollTo(0,0);return;}
  if(action==='mood'){const field=button.closest('form').elements.mood;const value=button.dataset.value;field.value=toggleWord(field.value,value,field.maxLength>0?field.maxLength:Infinity);button.setAttribute('aria-pressed',String(hasWord(field.value,value)));field.dispatchEvent(new Event('input',{bubbles:true}));return;}
  if(action==='image'){openDialog('image',{src:button.dataset.src,label:button.dataset.label,...(button.dataset.close?{closeLabel:button.dataset.close,zoomLabel:button.dataset.zoom}:{})});if(button.dataset.close)dialog.classList.add('is-photo');return;}
  // 사진 크게 보기 창: 사진을 누르면 누른 자리를 그대로 두고 2.5배로 키워 그 칸 안에서 밀어 보고(칸은 창이 쓸 수 있는 높이까지 넓힌다), 다시 누르면 화면에 맞춘 크기로 돌아간다(창을 닫으면 그림째 없어져 남는 값이 없다). 그림이 아직 불러와지지 않았으면(크기 0) 아무것도 하지 않는다. 키운 채 화면 크기가 바뀌면(휴대폰을 돌림 · 창 크기 바꿈) 붙들어 둔 칸 크기가 맞지 않으므로 맞춘 크기로 되돌린다.
  if(action==='photo-zoom'){const view=button.parentElement,img=button.querySelector('img'),on=button.getAttribute('aria-pressed')!=='true',r=img.getBoundingClientRect(),fit=()=>{view.style.width=view.style.height=img.style.width=img.style.height='';button.setAttribute('aria-pressed','false');};if(on&&!(img.naturalWidth&&img.naturalHeight&&r.width&&r.height))return;if(on){const box=view.getBoundingClientRect(),ratio=img.naturalWidth/img.naturalHeight,w=Math.min(r.width,r.height*ratio),h=w/ratio,room=Math.max(box.height,parseFloat(getComputedStyle(img).maxHeight)||0),at=(point,start,size,fit)=>event.detail?Math.max(0,Math.min(1,(point-start-(size-fit)/2)/fit)):.5,x=at(event.clientX,r.left,r.width,w),y=at(event.clientY,r.top,r.height,h);view.style.width=box.width+'px';view.style.height=Math.min(h*2.5,room)+'px';img.style.width=w*2.5+'px';img.style.height=h*2.5+'px';button.setAttribute('aria-pressed','true');const now=view.getBoundingClientRect();view.scrollLeft=x*w*2.5-(event.detail?event.clientX-now.left:now.width/2);view.scrollTop=y*h*2.5-(event.detail?event.clientY-now.top:now.height/2);addEventListener('resize',()=>{if(button.isConnected&&button.getAttribute('aria-pressed')==='true')fit();},{once:true});}else fit();return;}
  if(action==='choose-concept'){const item=s.project.studio.concepts.find(c=>c.id===id);if(item)openDialog('choose',item);return;}
  if(action==='edit-concept'||action==='edit-scene'){s.editor={type:action==='edit-concept'?'concept':'scene',id:id||''};render();document.querySelector(`[data-form=${s.editor.type}]`)?.scrollIntoView({block:'start'});return;}
  if(action==='cancel-editor'||action==='close-editor'){s.editor=null;render();return;}
  if(action==='review-scene'){const item=s.project.studio.scenes.find(c=>c.id===id);if(item)openDialog('scene',item);return;}
  if(action==='confirm-scene'||action==='confirm-scene-request'){if(await mutate(()=>studioAction('review_scene',sceneConfirmation(s,button.dataset)),{message:'장면 확인을 남겼어요.'}))Array.from(main.querySelectorAll('.scene-card')).find(node=>node.id==='scene-'+id)?.querySelector('[data-action=review-scene]')?.focus({preventScroll:true});return;} // i18n-skip
  if(action==='comment'){const type=button.dataset.target,item=s.project.studio[type==='concept'?'concepts':'scenes'].find(c=>c.id===id);if(item)openDialog('comment',{...item,type});return;}
  if(action==='move-scene'){const ids=s.project.studio.scenes.map(c=>c.id),from=ids.indexOf(id),to=from+Number(button.dataset.direction);if(from>=0&&to>=0&&to<ids.length){[ids[from],ids[to]]=[ids[to],ids[from]];await mutate(()=>studioAction('reorder_scenes',{ids}),{message:'장면 순서를 바꿨어요.'});}return;} // i18n-skip
  if(action==='reference-opinion'){const ref=s.project.studio.references.find(r=>r.id===id);if(ref)openDialog('reference',ref);return;}
  if(action==='remove-reference'){confirmAction=()=>mutate(()=>studioAction('remove_reference',{id}),{message:'참고자료를 지웠어요.',after:closeDialog});openDialog('confirm',{title:'이 참고자료를 지울까요?',text:'이 참고자료와 남긴 설명이 프로젝트에서 사라져요.',button:'지우기'});return;} // i18n-skip
  if(action==='show-version'||action==='hide-version'){s.showVersion=action==='show-version';render();if(s.showVersion)document.querySelector('#version-form')?.scrollIntoView({block:'start'});return;}
  if(action==='compare'){s.compare=!s.compare;render();return;}
  if(action==='use-time'){const video=document.querySelector('#review-video'),field=document.querySelector('[name=seconds]');if(video&&field){video.pause();field.value=String(Math.round(video.currentTime*10)/10);field.dispatchEvent(new Event('input',{bubbles:true}));notice(t('지금 장면의 시간을 의견에 넣었어요.'));if(button.dataset.focusComment==='true'){const text=document.querySelector('[data-form=feedback] [name=text]');writeIn(text,{show:text});}}return;}
  if(action==='review-approval'){const card=document.querySelector('#review-approval');card?.scrollIntoView({block:'center'});card?.focus({preventScroll:true});return;}
  if(action==='seek'){if(s.tab==='contact')s.tab='review';s.versionId=button.dataset.version||s.versionId;render();const video=document.querySelector('#review-video');if(video){const seek=()=>{video.currentTime=Math.min(Number(button.dataset.seconds)||0,Number.isFinite(video.duration)?video.duration:86400);video.pause();};if(video.readyState>=1)seek();else video.addEventListener('loadedmetadata',seek,{once:true});video.scrollIntoView({block:'center'});}if(button.dataset.text)notice(clock(Number(button.dataset.seconds)||0)+' · '+button.dataset.text);return;}
  if(action==='confirm-delivery'){if(busy||loading||s.mode!=='customer'||!s.project.closeout?.canConfirm)return;const c=s.project.closeout;drafts.delete([identity(),'confirm-delivery',c.deliveryKey].join(':'));openDialog('delivery-confirm',{deliveryKey:c.deliveryKey,revision:s.project.revision,files:c.files});return;}
  if(action==='open-delivery-review'){if(busy||loading)return;openDeliveryReview(false);return;}
  if(action==='review-target'){if(busy||loading)return;openDeliveryReview(false,button.dataset.reviewTarget||'');return;}
  if(action==='approve'){const approval=previewApprovalState(s.project,{demo:!!demo});if(!approval.canApprove){notice(approval.reason);return;}const latest=latestPreview();if(s.versionId&&s.versionId!==latest?.id){notice(t('최신 시안을 먼저 열어 주세요.'));return;}const roundDrafts=s.project.studio?.feedbackRounds?.drafts||[];if(roundDrafts.some(d=>d.current&&d.items?.length)||hasDraft('round-draft')){notice(t('모은 수정 의견을 보내거나 초안을 비운 뒤 확정해 주세요.'));return;}const form=document.querySelector('[data-form=feedback]');if(form?.elements.text?.value.trim()){notice(t('쓰던 의견을 먼저 보내거나 지운 뒤 확정해 주세요.'));return;}if(latest&&latest.id===id)openDialog('approve',{...latest,revision:s.project.revision,...(s.project.studio?.request?.answers?.package==='photo'&&!latest.media?.mimeType?.startsWith('video/')?{photo:true}:{})});return;}
  if(action==='approve-confirm'){if(busy)return;const approval=previewApprovalState(s.project,{demo:!!demo});if(!approval.canApprove){notice(approval.reason);closeDialog();return;}const still=s.project.studio?.request?.answers?.package==='photo'&&!latestPreview()?.media?.mimeType?.startsWith('video/');if(id!==latestPreview()?.id){notice(still?t('새 시안이 왔어요. 최신 시안을 보고 확정해 주세요.',null,'photo'):t('새 시안이 왔어요. 최신 시안을 보고 확정해 주세요.'));closeDialog();return;}await mutate(()=>projectAction('approve',{versionId:id}).catch(error=>{if(!error?.status||error.status>=500)unheard.add(id);throw error;}),{message:result=>result.already&&!unheard.has(id)?t('함께 보시는 분이 먼저 고르셨어요. 바꾸고 싶으시면 나눈 말로 알려 주세요.'):t('고르신 대로 잘 받았어요. 고마워요.'),landed:()=>!!(s.project?.versions||[]).find(version=>version.id===id)?.approvedAt,after:closeDialog,stuck:()=>approveWall(premiereShow(),id)});return;}
  if(action==='resolve'){await mutate(()=>request(staffPath('/resolve'),{...options(),body:{revision:s.project.revision,messageId:id}}),{message:'문의를 답 없이 닫았어요.',after:async()=>loadProject(s.project.id)});return;} // i18n-skip
  if(action==='workflow'){await mutate(()=>request('/api/client-workflow',{...options(),body:{projectId:s.project.id,messageId:id,revision:s.project.revision,action:button.dataset.workflow}}),{workflowAction:{messageId:id,action:button.dataset.workflow},message:'검토 상태를 바꿨어요.',after:async()=>loadProject(s.project.id)});return;} // i18n-skip
  if(action==='invite'){const runInvite=()=>mutate(()=>request(staffPath('/invite'),{...options(),body:{revision:s.project.revision}}),{message:'초대코드와 링크를 만들었어요. 고객에게 보내 주세요.',after:async result=>{s.inviteUrl=location.origin+'/pulse-app/#invite='+encodeURIComponent(result.invite);s.inviteCode=typeof result.code==='string'?result.code:'';s.inviteFor=typeof result.project?.inviteExpiresAt==='string'?result.project.inviteExpiresAt:'';closeDialog();await loadProject(s.project.id);}});if(s.project?.inviteActive||s.inviteUrl){confirmAction=runInvite;openDialog('confirm',{title:'초대코드와 링크를 새로 바꿀까요?',text:'고객에게 보낸 초대코드와 링크, 고객의 현재 접속이 바로 끊기고 새 코드와 링크로 바뀌어요.',button:'새로 바꾸기'});return;}await runInvite();return;} // i18n-skip
  if(action==='revoke'){confirmAction=()=>mutate(()=>request(staffPath('/revoke'),{...options(),body:{revision:s.project.revision}}),{message:'고객 접근을 끊었어요.',after:async()=>{s.inviteUrl='';s.inviteCode='';s.inviteFor='';closeDialog();await loadProject(s.project.id);}});openDialog('confirm',{title:'고객 접근을 끊을까요?',text:'보낸 초대 링크로는 더 이상 열리지 않아요. 다시 열어 주려면 새 초대 링크를 만들어 주세요.',button:'접근 끊기'});return;} // i18n-skip
  if(action==='copy-invite-code'){if(!s.inviteCode)return;copyText(s.inviteCode).then(()=>notice('초대코드를 복사했어요.'),()=>notice('복사하지 못했어요. 코드를 직접 옮겨 적어 주세요.'));return;} // i18n-skip
  if(action==='copy-invite'){try{await navigator.clipboard.writeText(s.inviteUrl);notice('초대 링크를 복사했어요.');}catch{const field=document.querySelector('[name="invite-url"]');field?.focus();field?.select();notice('여기서는 자동 복사가 안 돼요. 선택된 링크를 직접 복사해 주세요.');}} // i18n-skip
});

// 「캐스팅북 코드로 채우기」 접힘: toggle은 한 박자 뒤에 와서, 접자마자 탭을 옮기면 떨어져 나간 칸에서 울려 놓친다 — 누르는 순간에도 적어 둔다.
// 직원 화면의 「SYNK ID로 로그인」: 아직 열지 못한 딥링크를 적어 두고 워크스페이스 로그인으로 간다(돌아오면 staffSearch가 읽는다).
document.addEventListener('click',event=>{if(!event.target?.closest?.('[data-staff-login]'))return;const back=new URLSearchParams(staffReturnSearch);if(back.get('mode')!=='staff'||![...back.keys()].some(key=>key!=='mode'))return;try{sessionStorage.setItem(STAFF_RETURN_KEY,JSON.stringify({search:back.toString(),at:Date.now()}));}catch{}},true);
document.addEventListener('click',event=>{const details=event.target?.closest?.('details.casting-code>summary')?.parentElement;if(details?.matches?.('details.casting-code'))s.castingCodeOpen=!details.open;},true);
// 언어 메뉴(다국어 판 2): 고르는 단추(data-set-locale)는 첫 화면 · 머리 · 의뢰서 어디에 있든 여기 한 곳에서 받는다. locale-menu가 고른 언어를 기억하고 소식(LOCALE_EVENT)을 보낸다.
document.addEventListener('click',event=>{const choice=event.target?.closest?.('[data-set-locale]');if(!choice||choice.disabled)return;event.preventDefault();void chooseLocale(choice.dataset.setLocale);});
// 소식을 받으면 지금 화면을 새 언어로 다시 그린다(읽던 자리 · 쓰던 글은 그대로). 의뢰서는 스스로 다시 그리고 그 뒤 화면은 의뢰서를 닫을 때, 예시는 한국어로만 돈다. 직원 화면은 늘 한국어다.
window.addEventListener(LOCALE_EVENT,()=>{if(s.mode!=='customer'||demo)return;paintShell();if(flow||flowOpening||filmDemo||models)return;const pressed=!!document.activeElement?.closest?.('[data-set-locale]');render(s.project?{remote:true}:{});if(pressed)document.querySelector(`[data-set-locale="${locale()}"]`)?.focus({preventScroll:true});});
// 머리 하나(판 3): 앱 머리의 프로젝트 이름 · 단계 줄 · 「담당자에게 묻기」는 main 밖이라 여기서 받는다.
document.querySelector('.app-header')?.addEventListener('click',event=>{if(!roomCustomer())return;const go=event.target.closest('[data-room-go]');if(go){if(!go.disabled)goRoom(go.dataset.roomGo);return;}const ask=event.target.closest('[data-room-do="journal"]');if(ask){if(s.journalOpen&&journalOverlay(journalBox()))closeJournal();else openJournal({opener:ask});return;}
  // 2판 ①: 「의뢰서」(서랍) · 「더 보기」(차림) · 차림 안의 내 모델. 차림의 알림 · 앱 설치는 문서 전체의 data-action 듣개가 받고, 여기서는 차림만 닫는다.
  const brief=event.target.closest('[data-room-do="brief"]');if(brief){if(s.briefOpen)closeBrief();else openBrief({opener:brief});return;}
  if(event.target.closest('[data-room-do="more"]')){setMore(!s.moreOpen);return;}
  if(event.target.closest('#room-more [data-room-do="my-models"]')){closeMore();void openMyModels();return;}
  if(event.target.closest('#room-more [data-action="notifications"],#room-more [data-action="install"]'))closeMore();});
// 「더 보기」 차림은 바깥을 누르면 닫힌다(초점은 그대로).
document.addEventListener('click',event=>{if(s.moreOpen&&!event.target?.closest?.('.sx-head-more'))closeMore();});
// 의뢰서 서랍(main 밖) 안의 누르기 · 파일.
briefRoot()?.addEventListener('click',event=>{
  if(!roomCustomer())return;
  if(event.target.closest('[data-brief-do="close"]')){closeBrief();return;}
  const button=event.target.closest('[data-room-do]'),what=button?.dataset.roomDo;
  if(what==='edit'){closeBrief();void openProjectRequest('review');return;}
  // 12-25 방에서 옮겨 온 칸들: 지난 결정 칩은 그 화면으로 데려가거나 고른 방향 카드를 펴고, 제작 단계 자료의 「소식 보기」는 나눈 말의 그 줄로 간다.
  const go=event.target.closest('[data-room-go]');if(go){closeBrief();goRoom(go.dataset.roomGo,{versionId:go.dataset.version||''});return;}
  if(what==='journal'){const target=button.dataset.journalTarget||'';closeBrief();openJournal({target});return;}
  if(what==='fold'){const card=briefRoot().querySelector('#'+CSS.escape(button.getAttribute('aria-controls')||''));if(!card)return;card.hidden=!card.hidden;briefRoot().querySelectorAll(`[data-room-do="fold"][aria-controls="${card.id}"]`).forEach(chip=>chip.setAttribute('aria-expanded',card.hidden?'false':'true'));return;}
  // 접수 번호 복사(크몽 「문의하기」에 붙여 넣는다 — 결제 카드와 같은 단추).
  if(what==='copy-number'){copyOut(button.dataset.number||'').then(()=>{button.textContent=t('복사했어요');},()=>{});}
});
briefRoot()?.addEventListener('change',event=>{if(!roomCustomer()||!event.target?.matches?.('[data-room-file]')||!event.target.files.length)return;const list=[...event.target.files];event.target.value='';void sendMoreFiles(list);});
// 일지(판 3b): 1차안 화면에는 mountRoom이 붙지 않으므로 일지 안 누르기 · 글 · 파일은 여기 한 곳에서 받는다.
main.addEventListener('click',event=>{
  if(!roomCustomer())return;
  const act=event.target.closest('[data-journal-do]')?.dataset.journalDo;
  if(act==='close'){closeJournal();return;}
  if(act==='more'){s.journalAll=!s.journalAll;render();journalBox()?.querySelector('[data-journal-do="more"]')?.focus({preventScroll:true});return;}
  if(act==='talk'){s.journalTalk=!s.journalTalk;render();journalBox()?.querySelector('[data-journal-do="talk"]')?.focus({preventScroll:true});return;}
  const go=event.target.closest('[data-journal-go]');if(go){goRoom(go.dataset.journalGo,{versionId:go.dataset.version||''});return;}
  const ask=event.target.closest('[data-room-do="journal"]');if(ask){
    openJournal({opener:ask,target:ask.dataset.journalTarget||''});
    // 끝맺음의 「다음 편 묻기」(낮 판 11-20)와 인플루언서 창의 「이 채널로 물어보기」(11-21): 묻기 칸이 비었거나, 앞서 단추가 채운 글이 그대로면 이 단추의 글로 채운다.
    // 손님이 고친 글은 두고(다른 채널 단추를 눌러도 덮지 않는다), 채운 글은 journalSaid로 기억한다. input 사건을 내 쓰던 글로 기억시켜(remember) 실시간 다시 그리기에도 남고, 보내기는 손님이 누른다(최종 검수 F1).
    const say=ask.dataset.journalSay||'',field=say?journalBox()?.querySelector('form[data-form="support"] textarea[name="text"]'):null;
    if(field&&(!field.value.trim()||field.value===journalSaid)){journalSaid=say;field.value=say;field.dispatchEvent(new Event('input',{bubbles:true}));writeIn(field);}
    return;
  }
  const roomBtn=event.target.closest('[data-room-do]'),what=roomBtn?.dataset.roomDo||'';
  if(what==='customer-share-issue'){
    if(busy||loading)return;
    const seq=++customerShareSeq;
    setBusy(true);
    void request('/pulse/api/share',{...options(),body:{}}).then(result=>{
      if(seq!==customerShareSeq)return;
      const url=`${location.origin}${location.pathname}#share=${encodeURIComponent(result.token)}`;
      s.customerShare={projectId:s.project.id,active:true,url,createdAt:result.createdAt||null,expiresAt:result.expiresAt||null};
      render({remote:true});
      copyText(url).catch(()=>{});
      notice(t('공유 링크를 만들었어요. 팀원이나 대표님께 보내실 수 있어요.'));
    },error=>{
      if(error?.status===401||error?.status===403)connectionExpired();else notice(error?.message||t('요청을 저장하지 못했어요. 다시 시도해 주세요.'));
    }).finally(()=>setBusy(false));
    return;
  }
  // 「입금했어요」(12-24): 담당자에게 통장을 봐 달라고 알린다(결제 확인은 담당자가 통장을 본 뒤 그대로). 화면이 바로 「입금을 확인하고 있어요」로 바뀌니 제목으로 초점을 옮겨 읽어 준다.
  if(what==='pay-notice'){void mutate(()=>studioAction('payment_notice'),{landed:()=>payNoticed(s.project)}).then(ok=>{if(!ok)return;hideNotice();scrollTo({top:0,behavior:'auto'});const title=main.querySelector('[data-room-title]');title?.setAttribute('tabindex','-1');title?.focus({preventScroll:true});});return;}
  if(what==='delivery-archive'){downloadDeliveryArchive({fingerprint:roomBtn.dataset.fingerprint||'',deliveryKey:roomBtn.closest('[data-get-all]')?.dataset.getAll||''});return;}
  // 꾸러미 캡션 복사(12-18): 글과 해시태그를 함께. 복사하면 그 자리의 단추가 「복사했어요」로 바뀌었다가 돌아온다.
  // 방 첫 화면의 「선물 보기」: 납품 화면을 열고 선물 칸까지 데려간다(그사이 거둔 선물이면 납품 화면 맨 위).
  if(what==='bonus'){goRoom('review');const box=main.querySelector('[data-bonus]');if(box){box.setAttribute('tabindex','-1');box.scrollIntoView({block:'start',behavior:'auto'});box.focus({preventScroll:true});}return;}
  if(what==='replies'){openReplies();return;}
  if(what==='outside'){void goOutside(roomBtn);return;}
  if(what==='bonus-copy'){
    const b=s.project?.studio?.bonus,captions=(Array.isArray(b?.captions)?b.captions:[]).filter(value=>typeof value==='string'&&value.trim()),caption=captions[Number(roomBtn.dataset.index)];if(!caption)return;
    const tags=typeof b.hashtags==='string'?b.hashtags.trim():'',text=tags?`${caption.trim()}\n\n${tags}`:caption.trim(),label=roomBtn.querySelector('span');
    copyText(text).then(()=>{if(!label)return;label.textContent=t('복사했어요');roomBtn.dataset.copied='';clearTimeout(roomBtn.copyTimer);roomBtn.copyTimer=setTimeout(()=>{if(roomBtn.isConnected){label.textContent=t('복사');delete roomBtn.dataset.copied;}},2400);},()=>notice(t('복사하지 못했어요. 글을 길게 눌러 직접 복사해 주세요.')));
    return;
  }
  if(what==='customer-share-copy'){
    const url=roomBtn.dataset.url||s.customerShare?.url||'';if(!url)return;
    copyText(url).then(()=>notice(t('공유 링크를 복사했어요.')),()=>notice(t('복사하지 못했어요. 링크 칸을 눌러 직접 복사해 주세요.')));
    return;
  }
  if(what==='customer-share-retry'){
    if(busy||loading||!s.project?.id)return;
    void loadCustomerShare(s.project.id);
    return;
  }
  if(what==='customer-share-revoke'){
    if(busy||loading)return;
    const seq=++customerShareSeq;
    setBusy(true);
    void request('/pulse/api/share',{...options(),method:'DELETE'}).then(()=>{
      if(seq!==customerShareSeq)return;
      s.customerShare={projectId:s.project.id,active:false,url:''};
      render({remote:true});
      notice(t('공유 링크를 닫았어요.'));
    },error=>{
      if(error?.status===401||error?.status===403)connectionExpired();else notice(error?.message||t('요청을 저장하지 못했어요. 다시 시도해 주세요.'));
    }).finally(()=>setBusy(false));
    return;
  }
  if(what==='addon-open'){
    const addonId=roomBtn.dataset.addon||'';
    const prevOpen=s.addonOpen||'';
    const closing=prevOpen===addonId;
    if(prevOpen)drafts.delete([identity(),'addon-request',prevOpen].join(':'));
    if(closing&&addonId)drafts.delete([identity(),'addon-request',addonId].join(':'));
    s.addonOpen=closing?'':addonId;
    render({remote:true});
    if(s.addonOpen)main.querySelector(`form[data-form="addon-request"][data-addon="${CSS.escape(s.addonOpen)}"] input, form[data-form="addon-request"][data-addon="${CSS.escape(s.addonOpen)}"] textarea`)?.focus();
    else if(addonId)main.querySelector(`[data-room-do="addon-open"][data-addon="${CSS.escape(addonId)}"]`)?.focus({preventScroll:true});
    return;
  }
  if(what==='addon-close'){
    const closed=roomBtn.dataset.addon||s.addonOpen||'';
    if(closed)drafts.delete([identity(),'addon-request',closed].join(':'));
    s.addonOpen='';
    render({remote:true});
    if(closed)main.querySelector(`[data-room-do="addon-open"][data-addon="${CSS.escape(closed)}"]`)?.focus({preventScroll:true});
    return;
  }
  if(what==='addon-cancel'){
    const reqId=roomBtn.dataset.id||'',name=roomBtn.dataset.name||'';if(!reqId)return;
    confirmAction=()=>mutate(()=>studioAction('addon_cancel',{requestId:reqId,why:''}),{message:t('추가 서비스 요청을 취소했어요.'),after:closeDialog});
    openDialog('confirm',{title:t('「{name}」 요청을 취소할까요?',{name}),text:t('담당자에게 취소 알림이 가요. 필요하시면 언제든 다시 요청하실 수 있어요.'),button:t('요청 취소')});
    return;
  }
});
document.addEventListener('sx-tone',barTone);
main.addEventListener('input',event=>{const area=event.target;if(area?.matches?.('[data-journal] textarea[data-grow]')){area.style.height='auto';area.style.height=`${area.scrollHeight+2}px`;}});
// 문의 사진 고르기 · 빼기(운영 조각 8-B).
main.addEventListener('change',event=>{if(event.target?.matches?.('[data-journal] [data-say-photos]'))addSayPhotos(event.target);});
main.addEventListener('click',event=>{const button=event.target.closest?.('[data-journal] [data-say-photo-remove]');if(!button)return;event.preventDefault();removeSayPhoto(Number(button.dataset.sayPhotoRemove));});
main.addEventListener('change',event=>{if(!event.target?.matches?.('[data-journal] [data-ask-file]'))return;const name=event.target.closest('label')?.querySelector('[data-ask-name]');if(name)name.textContent=event.target.files?.[0]?.name||t('파일 고르기');});
// 창으로 돌아오면 그사이 화면에 있던 일지를 「봤다」로. 창 폭 · 방향이 바뀌어 시트가 단이 되면 연 상태를 푼다.
window.addEventListener('focus',()=>{if(journalSeenLater)markJournalSeen();void recheckIntake();void recheckStaffIntake();});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&journalSeenLater)markJournalSeen();if(!document.hidden){void recheckIntake();void recheckStaffIntake();}});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void recheckLedger();}); // 켜 둔 운영판(F4)
window.matchMedia?.(JOURNAL_SHEET)?.addEventListener?.('change',()=>{if(s.journalOpen&&!journalOverlay(journalBox())){s.journalOpen=false;journalOpener=null;setJournalOpen(false);}});
// Esc: 의견 묶음 시트 · 대화상자가 먼저, 그다음 일지 서랍 · 시트.
document.addEventListener('keydown',event=>{if(event.key!=='Escape'||document.querySelector('.sx-round-sheet[open],dialog[open]'))return;if(s.journalOpen){closeJournal();return;}if(s.briefOpen){closeBrief();return;}if(s.moreOpen)setMore(false,{focus:true});});
// 뒤로 가기(12-24): 손님 방과 첫 화면에서 휴대폰의 뒤로 가기를 누르면 앱을 떠나지 않고 맨 위에 열린 것부터 하나씩 닫힌다.
// 아래부터 위로: 영상이나 콘티 같은 다른 화면(첫 화면에서는 손님이 연 「내 광고 방」 칸), 크게 본 그림, 의견 시트, 나눈 말과 의뢰서와 더 보기와 알림함, 내 모델, 대화상자.
const backHere=()=>roomCustomer()||!!entryHandle&&s.mode==='customer'&&!document.documentElement.classList.contains('has-demo-nav');
function backLayers(){
  if(!backHere())return [];
  const layers=[],add=(open,close)=>{if(open)layers.push(close);};
  if(roomCustomer()){
    const shut=main.querySelector('.sx-draft[data-zoom] .sx-cut-shut'),look=main.querySelector('[data-look-box]:not([hidden]) [data-look-do="close"]'),sheet=main.querySelector('.sx-round-sheet[open]');
    add(roomShown(s)!=='overview',()=>goRoom('overview'));
    add(shut,()=>shut.click());add(look,()=>look.click());add(sheet,()=>{sheet.open=false;});
    add(s.journalOpen,closeJournal);add(s.briefOpen,closeBrief);add(s.moreOpen,()=>setMore(false,{focus:true}));
    add(s.live.open,()=>{s.live.open=false;renderLive();document.querySelector('.app-header [data-room-do="more"]')?.focus();});
  }else{const door=main.querySelector('.sx-home[data-door-went] [data-door-back]');add(door,()=>door.click());}
  add(models,()=>{closeMyModels();render();});add(models?.inner(),()=>models.back());
  for(const box of document.querySelectorAll('dialog[open]')){const shut=()=>box===dialog?closeDialog():box.sxShut?box.sxShut():box.close();add(true,shut);for(let n=box.sxSteps?.()||0;n>0;n-=1)add(true,shut);}
  return layers;
}
// 열린 수만큼 주소가 같은 기록({sxRoom:몇째})을 넣고, 화면에서 닫으면 그만큼 뺀다. 미리 하나씩 넣어야 뒤로를 잇달아 눌러도 한 층씩 닫힌다(브라우저는 누르지 않고 넣은 기록을 건너뛴다).
// 의뢰서 쓰기(requestFlow)와 작품 상영(sxScreening)과 방향 판(sxDpSheet)은 제 기록을 따로 쓰므로 그동안은 건드리지 않는다.
// 아이폰은 손이 닿은 지 10초가 지나 넣은 기록을 손님이 넣지 않은 것으로 보고, 뒤로 한 번에 그 기록과 이 방까지 건너뛰어 앱을 떠난다. 그런 때는 넣지 않고 다음에 누르실 때(click) 넣는다.
let backTimer=0,backPulling=false,backHref='',touchedAt=0;
for(const name of ['pointerup','click','keydown'])document.addEventListener(name,event=>{if(event?.isTrusted!==false)touchedAt=Date.now();},true); // 앱이 스스로 누른 것(click())은 손이 닿은 것이 아니다
const backDepth=()=>Number(history.state?.sxRoom)||0,backSoon=()=>{if(!backTimer)backTimer=setTimeout(syncBack,0);};
function syncBack(){
  backTimer=0;if(backPulling||flow||flowOpening||document.querySelector('.sx-screening')||/[#&](invite|share)=/.test(location.hash||''))return;
  const want=backLayers().length,have=backDepth();
  if(want>have){if(Date.now()-touchedAt>8000)return;backHref=location.href;try{for(let n=have+1;n<=want;n+=1)history.pushState({sxRoom:n},'');}catch{}}
  else if(want<have&&!history.state.sxDpSheet){backPulling=true;history.go(want-have);}
  // 닫힌 의뢰서가 남긴 기록도 뺀다(그 의뢰서에 열려 있던 겹 수만큼, back-steps.mjs) — 두면 다음 뒤로가 헛돈다.
  else if(!want&&history.state?.requestFlow&&backHere()){backPulling=true;history.go(-(Number(history.state.requestFlow)||1));}
}
window.addEventListener('popstate',()=>{
  // 화면에서 닫아 우리가 뺀 것, 의뢰서가 받을 것, 주소가 바뀐 이동(본문으로 건너뛰기)은 손님의 뒤로 가기가 아니다.
  const back=!backPulling&&!flow&&!flowOpening&&location.href===backHref;backPulling=false;
  if(back)for(let left=backLayers().length;left>backDepth();left-=1)backLayers().at(-1)?.();
  backSoon();
});
for(const name of ['click','focusin','close','sx-step'])document.addEventListener(name,backSoon,true);
document.addEventListener('keyup',event=>{if(event.key==='Escape')backSoon();});
window.addEventListener('hashchange',queueInviteNavigation);
dialog.addEventListener('close',()=>{if(inviteNavigationPrompt&&!dialog.open)cancelInviteNavigation();scheduleInviteNavigation();});
dialog.addEventListener('input',event=>{if(['text','textTr'].includes(event.target?.name)&&event.target.closest?.('form[data-form="desk-progress"]'))progressPreview({pictures:false});});
dialog.addEventListener('input',event=>{if(event.target?.name==='cardUrl')syncPayRead(event.target.closest?.('form[data-form="desk-pay-request"]'));});
dialog.addEventListener('input',event=>{const form=['guide','guideTr'].includes(event.target?.name)&&event.target.closest?.('form[data-form="desk-pay-request"]');if(form)syncPayRead(form);});function syncPayRead(form){const line=form?.querySelector('[data-pay-read]');if(!line)return;const note=payReadNote(form.elements.guide.value,form.elements.guideTr?form.elements.guideTr.value:null,form.elements.cardUrl?.value||''),html=payReadLine(note);if(line.innerHTML!==html)line.innerHTML=html;if(note.ok===null)delete line.dataset.ok;else line.dataset.ok=String(note.ok);} // 쓰던 글을 되살린 창(openDialog)도 이것으로 지금 적힌 글에서 다시 읽는다
dialog.addEventListener('change',event=>{if(event.target?.name==='consent'&&event.target.closest?.('form[data-form="delivery-review"]'))syncReviewName(event.target.form);});
dialog.addEventListener('change',event=>{if(['keep','files'].includes(event.target?.name)&&event.target.closest?.('form[data-form="desk-progress"]'))progressPreview();});
// 소식 쓰기 창(12-18): 단계가 「제작」일 때만 세부 단계 칸을 보인다.
dialog.addEventListener('change',event=>{if(event.target?.name==='stage'&&event.target.closest?.('form[data-form="desk-progress"]')){const box=event.target.form.querySelector('[data-progress-step]');if(box)box.hidden=event.target.value!=='make';}});
// 데스크 「단계 바로 고르기」(12-18): 고르면 바로 바꾸고 되돌리기 알림을 띄운다. 실패하면 목록을 지금 단계로 되돌린다(다시 그리기가 맞춘다).
// 움직이는 컷(12-24): 표를 풀면 단추의 수가 함께 바뀐다. 하나도 안 남으면 누를 수 없다.
main.addEventListener('change',event=>{const box=event.target?.matches?.('[data-desk-cut]')?event.target.closest('[data-desk-cuts]'):null;if(!box)return;deskWords?.holdCut?.(event.target.dataset?.clip,!event.target.checked);const n=box.querySelectorAll('[data-desk-cut]:checked').length,button=box.querySelector('[data-action="desk-cuts-show"]'),label=box.querySelector('[data-cuts-label]');if(button)button.disabled=!n;if(label&&deskWords)label.textContent=deskWords.cutsShowLabel(n);});
main.addEventListener('change',event=>{const select=event.target;if(!select?.matches?.('[data-make-select]')||select.value===select.dataset.from)return;void changeMakeStep(select.value,select.dataset.from||'',select.dataset.since||'').finally(()=>{if(select.isConnected)select.value=select.dataset.from||'';});});
dialog.addEventListener('close',dropPreviewUrls);
document.addEventListener('compositionend',scheduleInviteNavigation);
document.addEventListener('pulse-preview-playback',scheduleApply);
document.addEventListener('pause',scheduleApply,true);
document.addEventListener('ended',scheduleApply,true);
// 이 기기에 남겨 둔 1차안 의견(saved)은 창을 닫아도 남으니 묻지 않는다.
window.addEventListener('beforeunload',event=>{if([...drafts.values()].some(entry=>!entry.saved)||busy||boardDirty()){event.preventDefault();event.returnValue='';}});
window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();s.installPrompt=event;updateInstallGuide();});
window.addEventListener('appinstalled',()=>{s.installPrompt=null;s.installed=true;notice(t('PULSE를 설치했어요. 홈 화면에서 열고 기기 알림을 켜 주세요.'));updateInstallGuide();});
const connectivity=()=>{document.querySelector('#connection-banner').hidden=navigator.onLine;};
window.addEventListener('online',connectivity);window.addEventListener('offline',connectivity);connectivity();
// 메일로 여는 칸이 있는지 끊겨서 묻지 못한 첫 화면도 연결이 이어지거나 이 화면으로 돌아오면 다시 묻는다. 떠나는 순간에는 묻지 않는다: 그때 보낸 물음은 뒤에서 멎어, 돌아와서 물을 자리를 막는다. 앞 물음이 아직 멎어 있으면 그것이 끝난 뒤 한 번 더 묻는다(12-26).
const openHeldNow=()=>{heldWait=0;openHeld();if(document.hidden||!entryHandle||mailOpenAvailable!==null)return;if(mailOpenChecking)mailOpenAgain=true;else mailOpenCheck();};window.addEventListener('online',()=>{openHeldNow();if(s.shareView?.retryable)void openSharedView(s.shareView.token);});document.addEventListener('visibilitychange',openHeldNow);
connectPulseEntryReceiver();
// 작업실에서 새로 고침을 눌러도 보드로 떨어지지 않고 보던 방의 그 칸이 다시 열린다. 로그인에서 돌아오는 길과 같은 칸에, 이 창에만 적는다(30분 · 한 번).
window.addEventListener('pagehide',()=>{if(s.mode!=='staff'||demo||!s.user||!s.project)return;try{sessionStorage.setItem(STAFF_RETURN_KEY,JSON.stringify({search:new URLSearchParams({mode:'staff',project:s.project.id,tab:s.tab}).toString(),at:Date.now()}));}catch{}});
window.addEventListener('pagehide',event=>{pulseEntrySuspended=event.persisted===true;pulseEntryReceiver?.dispose();pulseEntryReceiver=null;cancelInviteNavigation();});
window.addEventListener('pageshow',event=>{if(!event.persisted||!pulseEntrySuspended)return;pulseEntrySuspended=false;connectPulseEntryReceiver();});
if(filmDemo)void openFilmDemo();if(startRequest)void openPublicRequest();
if(demo){accept(demo.snapshot());s.tab=demo.guide().tab;render();}else{render();await start(parseInvite(initialInvite));if(memberReturn||LOGIN_FAILED)void resumeMemberReturn();backSoon();}
initialInvite='';
// 첫 방문 무게(11-11): 서비스 워커(셸 미리 받기 — 화면 모듈 · 글꼴 · 모델 사진)는 문서가 다 불러진 뒤 쉴 때 등록한다.
// 첫 방문에 셸을 바로 받으면 느린 연결에서 의뢰서 · 첫 화면과 대역을 나눈다(판 6 점검 E). 다음 방문부터는 셸이 그대로 돈다.
const afterLoadIdle=fn=>{const go=()=>setTimeout(()=>typeof requestIdleCallback==='function'?requestIdleCallback(fn,{timeout:5000}):fn(),1500);if(document.readyState==='complete')go();else addEventListener('load',go,{once:true});};
afterLoadIdle(()=>{if('serviceWorker' in navigator&&window.isSecureContext)navigator.serviceWorker.register('./sw.js',{scope:'/pulse-app/'}).catch(()=>{});});
// 크게 보기(12-18): 방(mountRoom) 밖에서 그리는 일지(1차안 · 영상 화면)의 소식 그림도 같은 손잡이로 연다. 문서에 한 번만 붙는다.
bindLightbox(document);
// 단추를 두 번 누르는 버릇이 있는 분의 둘째 누름이, 막 열린 창이나 그 자리로 올라온 다른 단추에 닿지 않게 한다(12-26). 「컷마다 글과 함께 보기」를 두 번 누르시면 「이대로 제작 시작」이 눌렸다.
// 문서에 한 번만 붙는다. 같은 「다음」이라도 물음이 넘어갔으면 다른 단추다.
dropSecondPress(()=>document.querySelector('.sx-q')?.dataset.step||'');
// 한국어 손님 화면에서 손님이 한글을 쓸 수 있는 글 칸에 들어오면 SYNK Sans의 남은 조각(화면 원문에 없는 음절 — 저장소의 글꼴 조각 도구가 나눈다)을
// 받아 둔다 — 손님이 쓰는 글자가 기기 글꼴로 잠깐 바뀌지 않게. 쓰지 않고 보기만 하는 손님은 받지 않는다. 데이터 절약 · 2G에서는 그 글자가 나올 때 받는다.
// 한글을 칠 일이 없는 칸(메일 · 여섯 자리 코드 · 링크 · 전화번호 — 「내 프로젝트 다시 열기」 판은 열릴 때 저절로 초점이 간다)과
// 직원 화면(이 글꼴을 쓰지 않는다)에서는 받지 않는다. 끊긴 동안에도 받지 않는다(받기가 실패하면 그 면이 오류로 굳어 다시 이어져도
// 새로고침 전까지 안 받는다). 명조 나머지는 손님 글이 제목에 나올 때만 받는다.
const HANGUL_FIELD='textarea,input:not([type]),input[type=text],input[type=search]';
const NOT_HANGUL_FIELD='[inputmode=numeric],[inputmode=decimal],[inputmode=url],[inputmode=email],[inputmode=tel],[autocomplete=one-time-code]';
let restFontAsked=false;
document.addEventListener('focusin',event=>{const field=event.target;if(restFontAsked||s.mode!=='customer'||locale()!=='ko'||leanData()||!navigator.onLine||!document.fonts||!field?.matches?.(HANGUL_FIELD)||field.matches(NOT_HANGUL_FIELD))return;restFontAsked=true;for(const face of document.fonts)if(face.family.replace(/["']/g,'')==='SYNK Sans'&&face.status==='unloaded')face.load().catch(()=>{});});


