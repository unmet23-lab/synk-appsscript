'use strict';
// 검정 구 얼굴 흐름 시험(orb-face-browser-qa.cjs)의 합성 다리. 제품은 이 파일을 싣지 않는다.
// 토큰, 실제 계정 요청, 앱 실행, 네트워크는 없다. 시험이 window.__orbFixture로 인증 · 배정 · 초대 · 구독 자료를 바꾼다.
const {contextBridge,ipcRenderer}=require('electron');
// WebGL이 없는 판은 창을 만들 때 넘긴 인자로 고른다. 새 얼굴은 이 값이 참이면 2D 대체로 그린다
if(process.argv.includes('--orb-qa-no-webgl'))contextBridge.exposeInMainWorld('__synkOrbNoWebGL',true);
if(process.argv.includes('--orb-qa-no-canvas'))contextBridge.exposeInMainWorld('__synkOrbNoCanvas',true);
// 솔리오 「처음 안내」(renderer/solio-firstrun.mjs): 흐름 시험의 합성 회원은 이미 처음 안내를 마친 회원이다(첫 화면이 곧 「한 번에 처리」 카드).
// 처음 안내 흐름(solio-firstrun-browser-qa.cjs)은 들어오기 전에 이 값을 지운다
for(const id of ['20000000-0000-4000-8000-000000000002','60000000-0000-4000-8000-000000000006']){try{const k='synk.solio.firstrun.'+id;if(!localStorage.getItem(k))localStorage.setItem(k,JSON.stringify({v:1,at:Date.now(),plan:'none',team:null,backup:null}));}catch{}}
// 오늘은 카드 한 장씩으로 열린다(renderer/solio-today-deck.mjs). 흐름 시험들은 「목록」으로 바꿔 둔 회원으로 줄과 자세히를 본다.
// 한 장씩은 solio-day-check.cjs가 하루를 끝까지 눌러 본다(--orb-qa-deck)
if(!process.argv.includes('--orb-qa-deck'))for(const id of ['20000000-0000-4000-8000-000000000002','60000000-0000-4000-8000-000000000006']){try{const k='synk.solio.today.look.'+id;if(!localStorage.getItem(k))localStorage.setItem(k,'list');}catch{}}
const GUEST_GEN='90000000-0000-4000-8000-000000000009';
let auth={configured:true,status:'restoring',signedIn:false,sessionGeneration:0,accountGeneration:GUEST_GEN};
let env={platform:'win32',arch:'x64',version:'0.4.95',mode:'development',publicAppsAvailable:[],qaGuestEntry:false};
let assignmentHold=null,assignmentRelease=null;
let assignment={status:'resolved',destinations:[],unavailable:[]},inviteMode='received',subs=null,subsFail=0,checkResult=null,tray=[],visits=null,health=null,rsi=null,wipes=[],backup=null,backupOneClick=null;
// 솔리오 「사업계획서 원클릭」 판(main.cjs synk:solio-bizplan-*). 정하지 않으면 아직 심사한 적 없는 빈 판이다. 바꾸면 본체처럼 바뀜을 알린다
let bizplan=null;const bizplanListeners=new Set();
const bizplanEmpty=()=>({ok:true,consent:null,free:{limit:3,used:0,left:3},ready:true,freeError:null,maxChars:50000,busy:null,pending:null,notice:null,saved:null,view:null});
// 솔리오 「피드백 · 문의」(main.cjs synk:solio-feedback-*). 바깥으로 나가지 않고 보낸 값만 적는다. 답은 setFeedback으로 정하고, 정하지 않으면 받은 것으로 답한다
let feedbackAnswers=[],feedbackHold=null;const feedbackSends=[];
// 피드백 사진(12-18): 찍기의 답(시험이 실제 본체 solio-feedback.cjs로 찍어 건넨다), 붙인 그림의 답, 찍기 붙잡기. shotsIn은 다리가 받은 그림 바이트의 꼴과 크기다
let feedbackCapture=null,feedbackShotAnswer=null,feedbackCaptureHold=null;const feedbackShotsIn=[];
// 「이 PC에 맞춘 것」 판(main.cjs synk:pc-profile*). 정하지 않으면 두 드라이브 노트북 견본이다(값은 꾸민 것)
const pcSample=()=>{const G=1024**3,t=new Date(Date.now()-60e3).toISOString();return {ok:true,available:true,reading:false,changed:[],profile:{readAt:t,slowAt:t,cpu:{cores:16},mem:{totalGb:31.7,freeGb:12.3},gpu:{adapters:1,memMb:8192},drives:{shown:[{letter:'C',size:953*G,free:118*G},{letter:'D',size:1907*G,free:299*G}],hidden:[{letter:'G',why:'virtual'}],unread:0,removable:0,network:0},power:{laptop:true,battery:true},net:{kind:'wifi',metered:false},os:{build:26100,version:'Windows 11 24H2',arm:false},screen:{width:2560,height:1600,scale:150,narrow:false},tools:{claude:{installed:true,signedIn:true},codex:{installed:true,signedIn:true},gemini:{installed:false,signedIn:false},vscode:true,cursor:false,node:true,python:true,git:true,wsl:false},failed:[]}};};
const pcBlank=()=>({ok:true,available:true,reading:false,changed:[],profile:null});
let pcSnap=null;
const listeners=new Set(),subsListeners=new Set(),calls=[];
// 점검실 · 사무실 원클릭(2026-12-07): 본체 점검(oneclick-inspector.cjs), 명세와 영수증 대조의 합성 판.
// 실제 CLI · Git · 네트워크는 없다. 판의 꼴만 본체와 같다(아래 값은 꾸민 것)
const inspectListeners=new Set(),opsListeners=new Set();
let inspectChecked=null;
// configure({inspect:'clean'})이면 AI 도구 연결과 PC 보안 점검이 모두 양호인 판이다(오늘 흐름의 챙길 것 하나 · 없음 계정)
let inspectClean=false;
const inspectFull=()=>inspectClean?({
  aiRuntime:{status:'ok',tools:[{id:'claude',label:'Claude',authState:'ok',status:'ok',version:'2.1.3'},{id:'codex',label:'Codex',authState:'ok',status:'ok',version:'0.48.0'},{id:'node',label:'Node.js',status:'ok',version:'22.11.0'},{id:'git',label:'Git',status:'ok',version:'2.47.1'}]},
  pcHygiene:{secrets:{status:'ok',reposChecked:2,failedRepos:0,riskCount:0,items:[]},aiCaches:{totalBytes:Math.round(0.2*1024**3),capped:false,items:[{id:'npm',label:'npm 캐시',bytes:Math.round(0.2*1024**3),capped:false}]}},
}):({
  aiRuntime:{status:'warn',tools:[{id:'claude',label:'Claude',authState:'ok',status:'ok',version:'2.1.3'},{id:'codex',label:'Codex',authState:'needs-login',status:'warn',version:'0.48.0'},
    {id:'gemini',label:'Gemini',authState:'ok',status:'ok',version:'0.9.1'},{id:'node',label:'Node.js',status:'ok',version:'22.11.0'},{id:'git',label:'Git',status:'ok',version:'2.47.1'}]},
  pcHygiene:{secrets:{status:'warn',reposChecked:2,failedRepos:0,riskCount:1,items:[{repoName:'shop-site',file:'.env',kind:'tracked',type:'env'}]},
    aiCaches:{totalBytes:Math.round(3.2*1024**3),capped:true,items:[{id:'huggingface',label:'Hugging Face 모델',bytes:Math.round(2.1*1024**3),capped:true},{id:'npm',label:'npm 캐시',bytes:Math.round(0.8*1024**3),capped:false},{id:'pip',label:'pip 캐시',bytes:Math.round(0.3*1024**3),capped:false}]}},
});
const inspectView=()=>{const f=inspectFull(),c=inspectChecked||{aiRuntime:null,pcHygiene:null};
  return {ok:true,aiRuntime:c.aiRuntime?f.aiRuntime:{status:'idle',tools:[]},pcHygiene:c.pcHygiene?f.pcHygiene:{secrets:{status:'idle',reposChecked:0,failedRepos:0,riskCount:0,items:[]},aiCaches:null},running:[],checkedAt:{aiRuntime:c.aiRuntime,pcHygiene:c.pcHygiene}};};
// PC 보안과 시작 앱 진단(pc-audit-desktop.cjs)의 합성 판. 본체처럼 결과를 메모리에만 두어 새로 뜬 창에서는 비어 있고, run을 불러야 찬다.
// 보안 여섯 항목과 시작 앱이 모두 괜찮은 PC다. configure({audit:'warn'})이면 방화벽이 꺼진 PC다
const auditListeners=new Set();let auditAt=null,auditWarn=false;
const auditView=()=>({ok:true,platform:'win32',security:auditAt?{checks:[['firewall','방화벽','자주 쓰는 네트워크에서 켜져 있습니다.'],['encryption','디스크 암호화','이 PC의 드라이브를 암호화합니다.'],['updates','보안 업데이트','기다리는 업데이트가 없습니다.'],
    ['ports','연결을 기다리는 프로그램','다른 기기에 열린 프로그램이 없습니다.'],['screenLock','화면 잠금','자리를 비우면 잠깁니다.'],['sleep','자동 절전','쓰지 않으면 절전으로 바뀝니다.']]
    .map(([id,title,message])=>auditWarn&&id==='firewall'?{id,title,status:'risk',message:'방화벽이 꺼져 있습니다.'}:{id,title,status:'ok',message})}:null,
  startup:auditAt?{sources:[{id:'run-user',status:'ok'},{id:'folder-user',status:'ok'},{id:'logon-tasks',status:'ok'}],
    items:[{id:'s1',name:'Microsoft OneDrive',publisher:'Microsoft Corporation',location:'Windows 시작 앱',status:'ok',signature:'verified',impact:'medium',enabled:true,protected:false,pathState:'present',reason:null}]}:null,
  report:null,checkedAt:{security:auditAt,startup:auditAt},running:[]});
// 솔리오 표준(내 사이트 점검)은 흉내가 아니라 시험의 본체가 진짜 한 길과 카드로 답한다(solio-std-desk.cjs). 사이트의 답만 지어낸 것이다. configure({site})는 그날의 사이트다(busy, ok, none)
const stdSet=to=>{try{ipcRenderer.invoke('orb-qa-std-set',to).catch(()=>{});}catch{}};
// 계정 관리 방(2단계 둘째 조각)이 부르는 구독 다리. 부른 것을 적고, 저장은 이 창의 합성 자료에만 고쳐 넣는다(실제 로그인 · 설치 · 브라우저 열기는 없다)
let subsSeq=100;
let heldSubscriptionRead = null;
let releaseSubscriptionRead = null;
const emitSubs=()=>{for(const fn of subsListeners){try{fn(subs);}catch{}}};
const nextSubs=mutate=>{const base=subs?JSON.parse(JSON.stringify(subs)):{ok:true,rows:[]};mutate(base);subsSeq=Math.max(subsSeq,Number(base.seq)||0)+1;base.seq=subsSeq;subs=base;return base;};
// 내 계정(2단계 둘째 조각 5절). 합성 회원 하나의 자료다. 바꾸는 요청은 이 창의 자료만 고치고, 모든 곳 로그아웃은 본체처럼 이 PC의 로그인도 끝낸다
const iso=ms=>new Date(Date.now()-ms).toISOString();
const qaAccount=()=>({ok:true,account:{synk_user_id:'20000000-0000-4000-8000-000000000002',status:'active',profile:{display_name:'합성 회원',locale:'ko',time_zone:'Asia/Seoul'},profile_revision:3},
  memberships:[{kind:'learner',role:'student',student_code:'S-01'}],learning:{enabled:false,revision:1},capabilities:{learningSync:true},
  sessions:[{id:'s-now',product:'platform',label:'',current:true,last_seen:iso(0)},{id:'s-phone',product:'world',label:'휴대폰',current:false,last_seen:iso(26*3600e3)},{id:'s-laptop',product:'platform',label:'집 노트북',current:false,last_seen:iso(4*86400e3)}],dataRequests:[]});
let account=qaAccount();
const accountOps={
  accountView:()=>JSON.parse(JSON.stringify(account)),
  updateProfile:params=>{account.account.profile={...account.account.profile,...params?.profile};account.account.profile_revision++;return {ok:true};},
  revokeSession:params=>{account.sessions=account.sessions.filter(s=>s.id!==params?.session_id);return {ok:true};},
  setLearning:params=>{account.learning={enabled:params?.enabled===true,revision:account.learning.revision+1};return {ok:true};},
  requestDeletion:()=>{const due=new Date(Date.now()+7*86400e3).toISOString();account.account.status='deletion-requested';account.learning={enabled:false,revision:account.learning.revision+1};account.dataRequests=[{kind:'delete',status:'pending',request_id:'qa-delete',due_at:due}];return {ok:true,request:{due_at:due}};},
  cancelDeletion:()=>{account.account.status='active';account.dataRequests=[];return {ok:true};},
};
// 설정 방(2단계 둘째 조각 6절)이 부르는 PC 다리. 본체(desktop-preferences.cjs, draft-recovery-ipc.cjs, 업데이트)의 답 모양만 흉내 내고 부른 것을 적는다.
// 실제로 자동 시작을 등록하거나, 단축키를 잡거나, 새 판을 받거나, 설치 파일을 열지 않는다. 시험이 __orbFixture.setUpdate로 업데이트 판을 바꿔 알린다
let prefs={closeToTray:true,launchAtLogin:false,startHidden:false,globalShortcut:'',zoomFactor:1,uiSound:true},drafts={enabled:false},diag=null;
let update={ok:true,state:'current',currentVersion:'0.4.97',latestVersion:null,progress:0,code:null,automatic:false};
const prefListeners=new Set(),draftListeners=new Set(),updateListeners=new Set(),careListeners=new Set();
// 플레저 PC 알림(PC 0.5.0 설계 4.5 R7): 본체(care-notifications.cjs view)의 답 모양만 흉내 낸다. 로그인한 회원만 켤 수 있다
let care={enabled:false,hour:9,minute:0};
const careStatus=()=>({ok:true,available:true,signedIn:auth.signedIn===true,enabled:auth.signedIn===true&&care.enabled,hour:care.hour,minute:care.minute,timeZone:'Asia/Seoul'});
const tell=(set,value)=>{for(const fn of set){try{fn(value);}catch{}}};
const prefSnap=()=>({ok:true,preferences:{...prefs},capabilities:{launchAtLogin:true,globalShortcut:true,tray:true,encryptedDrafts:true}});
// 본체처럼 다른 앱이 잡은 단축키는 거절한다. 시험에서는 Ctrl+Alt+K를 그런 단축키로 친다
const prefUpdate=patch=>{if(patch?.globalShortcut==='Ctrl+Alt+K')return {ok:false,code:'SHORTCUT_UNAVAILABLE'};prefs={...prefs,...patch};const snap=prefSnap();setTimeout(()=>tell(prefListeners,snap),0);return snap;};
const draftStatus=owner=>({ok:true,available:true,enabled:Boolean(owner)&&auth.signedIn===true&&drafts.enabled});
let updateHeld=false,updateDone=null;
const setUpdate=patch=>{update={...update,...patch};tell(updateListeners,{...update});return {...update};};
// 솔리오 「사무실」(사무실 구현설계 14.2): 본체(main.cjs synk:office-*)의 답 모양만 흉내 낸다. 세션은 짧은 꼴(sessions)로 받아, 읽을 때마다 지금 시각에 맞춰
// 상태 규칙(office-model.mjs)이 읽는 칸으로 짓는다. 폴더 고르기 창은 열지 않고 정해 둔 가짜 폴더를 고른 것으로 친다. 정하지 않으면 볼 계정이 아닌 답이다
let officeMailTestWait=null;
let office=null;const officeListeners=new Set(),officeSeen={};let officeSeq=0;
// 솔리오 정본 자동 수집기 판(main.cjs synk:solio-collect-*, 메뉴 정리 2단계 3-7절). configure({collect})로 주지 않으면 이 판에는 수집기가 없다(NOT_AVAILABLE, 부름도 적지 않는다)
let collect=null;
// 솔리오 「가게 업무」 판(main.cjs synk:solio-ops-*). configure({ops})로 주지 않으면 이 판에는 없다(NOT_AVAILABLE, 부름도 적지 않는다).
// 오늘 목록의 원천이다(오늘 한 목록 설계 3-3 ③). 고르기는 본체처럼 처리한 카드를 빼고 판 번호(revision)를 올린다. opsFail이 켜져 있으면 읽기가 실패한다
let opsFail=false;
let ops=null;const opsView=message=>({ok:true,data:{...JSON.parse(JSON.stringify(ops)),message:message||''}});
const opsNext=()=>{ops.revision=(parseInt(ops.revision.slice(-6),16)+1).toString(16).padStart(24,'0');};
// configure({canonEmpty:true})이면 사업계획서 정본에 채운 칸이 없고 읽어 둔 사업계획서도 없는 판이다(오늘의 처음 한 번 「정본 채우기」)
let canonEmptyMode=false;
const officeEmit=()=>setTimeout(()=>{for(const fn of officeListeners){try{fn();}catch{}}},0);
const officeNorm=p=>String(p||'').replace(/[\\/]+/g,'\\').replace(/\\+$/,'').toLowerCase();
const officeDeptOf=spec=>{if(Object.hasOwn(office?.assignments||{},spec.id))return office.assignments[spec.id];const here=officeNorm(spec.cwd);let best=null,depth=-1;for(const d of office?.departments||[]){const f=officeNorm(d.folder);if(f&&(here===f||here.startsWith(f+'\\'))&&f.length>depth){best=d.id;depth=f.length;}}return best;};
// kind: work(일하는 중) · ask(승인을 물음) · done(2분 넘게 걸려 끝냄) · rest(쉬는 중) · silent(소식 없음). Codex는 훅 소식이 없는 세션이다(기록만)
function officeSession(spec,t){
  const at=t-(Number(spec.ago)||0),hooked=spec.tool!=='codex'&&spec.hooked!==false;
  const s={id:spec.id,tool:spec.tool==='codex'?'codex':'claude',cwd:spec.cwd||null,model:spec.model||null,hooked,firstAt:at-600e3,hookedAt:null,lastHookAt:null,lastRecordAt:null,postAt:null,askAt:null,clearAt:null,idleAt:null,stopAt:null,turnStartAt:null,doneLong:false,seenAt:null,endedAt:null,agents:{},anonAgents:0,recordTitle:spec.title||null,lastTool:spec.toolName?{name:spec.toolName,detail:spec.detail||''}:null,lastToolAt:spec.toolName?at:null};
  for(let i=0;i<(Number(spec.helpers)||0);i++)s.agents['qa-agent-'+i]=at-30e3;/* 상태 규칙은 도우미를 시작한 때(숫자)로 센다 */
  if(!hooked){s.lastRecordAt=at;return s;}
  s.hookedAt=s.firstAt;s.lastHookAt=at;
  if(spec.kind==='ask')s.askAt=at;
  else if(spec.kind==='done'){s.postAt=at-240e3;s.clearAt=at;s.stopAt=at;s.doneLong=true;const seen=officeSeen[spec.id];s.seenAt=Number.isFinite(seen)?seen:null;}
  else if(spec.kind==='rest'){s.postAt=at-240e3;s.clearAt=at;s.stopAt=at;s.seenAt=at+1;}
  else{s.postAt=at;s.clearAt=at;s.turnStartAt=at-60e3;}
  return s;
}
const officeSnap=()=>{if(!office||office.available!==true)return {ok:true,available:false};const t=Date.now();const sessions={};for(const spec of office.sessions||[])sessions[spec.id]=officeSession(spec,t);
  const tasking=office.tasking?{tasking:JSON.parse(JSON.stringify(office.tasking))}:{};
  return {ok:true,available:true,state:{sessions,ignored:{}},departments:JSON.parse(JSON.stringify(office.departments||[])),assignments:{...(office.assignments||{})},settings:{view:'tilted',manualCap:null,...(office.settings||{})},roots:JSON.parse(JSON.stringify(office.roots||{claude:[],codex:[],added:[]})),pc:office.pc===undefined?{cores:16,totalMemGb:31.7,freeMemGb:19,cpuPercent:38}:office.pc,readAt:t,...tasking};};
const officeGate=()=>auth.signedIn!==true?{ok:false,code:'SIGN_IN_REQUIRED'}:!office||office.available!==true?{ok:false,code:'NOT_ALLOWED'}:null;
let officeFail=null;
const officeChange=work=>{const refused=officeGate();if(refused)return refused;const res=work();if(res?.ok!==false)officeEmit();return res||{ok:true};};
let release=null;let restoring=new Promise(resolve=>{release=resolve;});
let configured=null;const ready=new Promise(resolve=>{configured=resolve;});
// 본체처럼 인증 상태에 지금 계정 열쇠를 함께 싣는다(lifecycle.cjs). 회원이 없으면 member가 null이다
const keyed=()=>({...auth,authKey:{generation:auth.sessionGeneration||0,member:auth.signedIn===true?auth.account?.synk_user_id||null:null},disabledProducts:[]});
const emit=()=>{for(const fn of listeners){try{fn(keyed());}catch{}}};
const echo=(req,extra)=>({ok:true,requestId:req.requestId,accountGeneration:req.accountGeneration,...extra});
const invite=(req,destination)=>inviteMode==='fail'?{ok:false,code:'INVALID_INPUT',requestId:req.requestId,accountGeneration:req.accountGeneration}:echo(req,{state:'received',destination,keepOpen:true});
// 창 안의 PULSE 뷰(3단계 구현 설계 4절)의 대역. 본체가 붙이는 뷰 대신 같은 자리에 어두운 덮개를 깔아, 캡처에서 띠 아래가 뷰로 덮인 모습을 본다.
// 덮개는 뷰처럼 그 아래의 누름을 막는다. PULSE를 열면(배정 열기 '/pulse-app/', pulseView.open) 뷰가 생긴 것으로 알린다
let pulseOpen=false;const pulseChanged=new Set(),pulseEvents=new Set(),pulsePlaced=[];
const tellPulse=()=>{for(const fn of pulseChanged){try{fn({open:pulseOpen});}catch{}}};
function pulseCover(value){
  let el=document.getElementById('qa-pulse-view');
  if(!value?.visible||!pulseOpen){if(el)el.remove();return;}
  if(!el){el=document.createElement('div');el.id='qa-pulse-view';el.textContent='PULSE 고객 화면 자리(본체가 붙이는 뷰)';document.body.append(el);}
  el.style.cssText='position:fixed;left:0;right:0;bottom:0;top:'+value.top+'px;z-index:2147483646;background:#141414;color:#6d6d6d;display:flex;align-items:center;justify-content:center;font:400 13px system-ui,sans-serif';
}
const openPulse=()=>{if(!pulseOpen){pulseOpen=true;tellPulse();}};
// 백업 방 안 업무 백업 화면(SOLIO_ONE_CLIENT.md 2.2)의 대역. 본체는 방에 화면을 열었고(room.open) 호스트와 화면 파일이 준비됐을 때(room.ready)만
// 길(← 원클릭 › 이름) 아래에 뷰를 띄운다. 같은 자리에 밝은 덮개를 깐다. 시험은 setBackup으로 room을 바꾼 뒤 backupChanged로 알린다
const backupChanged=new Set(),backupPlaced=[];let backupAt=null;
function backupCover(){
  const value=backupAt;let el=document.getElementById('qa-backup-view');
  if(!value?.shown||!(value.top>0)||backup?.room?.open!==true||backup.room.ready!==true){if(el)el.remove();return;}
  if(!el){el=document.createElement('div');el.id='qa-backup-view';el.textContent='업무 백업 화면 자리(본체가 붙이는 뷰)';document.body.append(el);}
  el.style.cssText='position:fixed;left:0;right:0;bottom:0;top:'+value.top+'px;z-index:2147483646;background:#f4f4f2;color:#8a8a8a;display:flex;align-items:center;justify-content:center;font:400 13px system-ui,sans-serif';
}
// 창 안의 Workspace 뷰(4단계 구현 설계 3.2)의 대역. PULSE와 같은 덮개를 밝은 바탕으로 깐다. 배정 열기 '/'와 workspaceView.open이 연다.
// 화면 공유 물음(synk:workspace-share-ask)은 시험이 shareAsk로 보내고, 화면의 답은 shareAnswers로 읽는다
let workspaceOpen=false;const workspaceChanged=new Set(),workspaceEvents=new Set(),workspacePlaced=[],shareAsks=new Set(),shareAnswers=[];
const tellWorkspace=()=>{for(const fn of workspaceChanged){try{fn({open:workspaceOpen});}catch{}}};
function workspaceCover(value){
  let el=document.getElementById('qa-workspace-view');
  if(!value?.visible||!workspaceOpen){if(el)el.remove();return;}
  if(!el){el=document.createElement('div');el.id='qa-workspace-view';el.textContent='Workspace 회사 화면 자리(본체가 붙이는 뷰)';document.body.append(el);}
  el.style.cssText='position:fixed;left:0;right:0;bottom:0;top:'+value.top+'px;z-index:2147483646;background:#f4f4f2;color:#8a8a8a;display:flex;align-items:center;justify-content:center;font:400 13px system-ui,sans-serif';
}
const openWorkspace=()=>{if(!workspaceOpen){workspaceOpen=true;tellWorkspace();}};
const desktopActions=new Set();
const windowStates=new Set();
// 솔리오 「디자인실」(2026-12-08, main.cjs synk:solio-canon-* · synk:solio-design-*)의 합성 판. 로그인한 회원에게만 답한다.
// 실제 CLI · API 키 · 이미지 생성 · MCP 바인더는 없다. 단추는 부른 것만 적고 판을 본체와 같은 꼴로 조금 바꾼다(아래 값은 꾸민 것)
const canonListeners=new Set(),designListeners=new Set();
const canonBlank=()=>({v:1,version:0,identity:{brandName:'',oneLiner:'',industry:'',stage:'idea'},essence:{problem:'',solution:'',products:'',pricing:'',differentiators:'',proof:''},audience:{targetCustomers:'',customerPain:'',conversionGoal:'',channels:''},taste:{brandMood:'',voiceTone:'',visualKeywords:[],avoidStyle:'',avoidColors:'',referenceNotes:''},competitors:[]});
let canonDoc={...canonBlank(),version:3,identity:{brandName:'달빛 공방',oneLiner:'손으로 빚은 생활 도자기를 정기 구독으로 보냅니다',industry:'생활 도자기',stage:'early'},essence:{...canonBlank().essence,products:'머그, 접시, 계절 한정 세트',differentiators:'작가가 직접 고른 유약과 작은 수량'},audience:{...canonBlank().audience,targetCustomers:'30대 1인 가구'},taste:{...canonBlank().taste,brandMood:'따뜻하고 차분한',visualKeywords:['흙','햇빛']}};
let canonHistory=[{id:'h-qa-2',version:2,at:Date.now()-3600e3,sourceKind:'manual'},{id:'h-qa-1',version:1,at:Date.now()-7200e3,sourceKind:'imported'}];
const canonView=()=>({ok:true,canon:JSON.parse(JSON.stringify(canonDoc)),readiness:{score:canonEmptyMode?0:46,percent:canonEmptyMode?0:46,axes:[],missingFields:['essence.problem','essence.solution','essence.pricing','essence.proof','audience.customerPain','audience.conversionGoal']},history:canonHistory.slice(),bizplanAvailable:!canonEmptyMode,weakCriteria:[{label:'시장 근거',mark:'△',why:'수요를 보인 숫자가 없습니다'}],running:false,lastError:null});
const draftHtml=(t,bg,ink)=>'<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>body{margin:0;font-family:sans-serif;background:'+bg+';color:'+ink+'}main{padding:64px 48px}h1{font-size:44px;margin:0 0 16px}p{font-size:18px;max-width:560px}@media (max-width:600px){main{padding:32px 20px}h1{font-size:30px}}</style></head><body><main><h1>'+t+'</h1><p>손으로 빚은 생활 도자기를 정기 구독으로 받아 보세요.</p></main></body></html>';
let design=null;
const designBase=()=>({ok:true,runtime:{available:true,mode:'cli',cliProviders:['claude'],byokProviders:[],imageProviders:[],preferredProvider:'auto',nodeFound:true},canonSummary:{ready:true,brandName:'달빛 공방',completeness:46,version:canonDoc.version},
  brand:{kit:null,latestRun:{readId:'b-qa-1',options:[{id:'A',name:'흙빛',palette:[{role:'ink',hex:'#2B2118'},{role:'accent',hex:'#B5643C'},{role:'bg',hex:'#F6EFE6'}],fonts:{heading:'Noto Serif KR',body:'SUIT'},slogan:'매일 쓰는 그릇을 천천히',tone:'다정하고 담백하게'},{id:'B',name:'새벽',palette:[{role:'ink',hex:'#F2F4F7'},{role:'accent',hex:'#7FA7C9'},{role:'bg',hex:'#14181D'}],fonts:{heading:'SUIT',body:'SUIT'},slogan:'조용한 아침의 그릇',tone:'차분하게'},{id:'C',name:'올리브',palette:[{role:'ink',hex:'#1F2A1E'},{role:'accent',hex:'#6B7F3A'},{role:'bg',hex:'#EEF0E4'}],fonts:{heading:'Pretendard',body:'Pretendard'},slogan:'식탁 위의 작은 계절',tone:'밝고 또렷하게'}]},hasOfficeBrand:false,running:false,lastError:null},
  refs:{presets:[{id:'pack-calm-black',packId:'pack-calm-black',label:'차분한 검정 제품형',tags:['어두운 바탕','제품']},{id:'pack-editorial',packId:'pack-editorial',label:'밝은 에디토리얼 서비스형',tags:['밝은 바탕']},{id:'pack-bold-studio',packId:'pack-bold-studio',label:'대담한 스튜디오 브랜드형',tags:['큰 글자']},{id:'pack-warm-craft',packId:'pack-warm-craft',label:'따뜻한 생활 공방형',tags:['따뜻한 색']}],own:[],trends:[],recommended:[{id:'pack-warm-craft',label:'따뜻한 생활 공방형',why:'생활 도자기와 따뜻한 분위기에 맞습니다',tags:['따뜻한 색']}],selected:['pack-warm-craft'],lastCrawl:null,maxSelected:4,maxOwn:10},
  studio:{format:'landing',runs:[],activeRun:null,activeRevision:null,revisions:[],running:false,progress:null,lastError:null},
  mcp:{socketActive:true,allowMcpImages:false,hosts:[{id:'claude_cli',label:'Claude 터미널',fileLabel:'~/.claude.json',connected:true,status:'connected',lastDeliveryAt:Date.now()-600e3},{id:'claude_desktop',label:'Claude 데스크톱',fileLabel:'claude_desktop_config.json',connected:false,status:'disconnected'},{id:'codex',label:'Codex',fileLabel:'~/.codex/config.toml',connected:false,status:'disconnected'},{id:'cursor',label:'Cursor',fileLabel:'~/.cursor/mcp.json',connected:false,status:'disconnected'},{id:'gemini_cli',label:'Gemini 터미널',fileLabel:'~/.gemini/settings.json',connected:false,status:'disconnected'}],recentLogs:[{at:Date.now()-600e3,hostId:'claude_cli',tool:'generate_design',format:'landing',ok:true,ms:41200}]}});
const designNow=()=>{if(!design)design=designBase();return design;};
const designTell=()=>setTimeout(()=>tell(designListeners,{type:'changed'}),0);
const designGate=name=>{calls.push('design-'+name);return auth.signedIn===true?null:{ok:false,code:'SIGN_IN_REQUIRED'};};
const designDo=(name,fn)=>async input=>{const refused=designGate(name);if(refused)return refused;const out=fn?fn(designNow(),input):null;designTell();return out||{ok:true};};
contextBridge.exposeInMainWorld('synkDesktop',Object.freeze({
  // 커뮤니티 다리(main.cjs solioCommunity)는 --orb-qa-community로 연 창에만 둔다. 머리 오른쪽 「커뮤니티」 단추가 서는지와 자리만 본다. 글은 없는 빈 판이다
  ...(process.argv.includes('--orb-qa-community') ? {solioCommunity:Object.freeze({
    readFeed:async()=>{calls.push('community-feed');return {ok:true,signedIn:auth.signedIn===true,posts:[],page:1,pageSize:20,hasMore:false};},
    myPosts:async()=>({ok:true,posts:[],page:1,pageSize:20,hasMore:false}),
    ...Object.fromEntries(['readPost','createPost','editPost','createComment','acceptComment','toggleReact','report','deleteOwn','appeal','openWeb'].map(k=>[k,async()=>{calls.push('community-'+k);return {ok:false,code:'QA_ONLY'};}])),
  })} : {}),
  ...(process.argv.includes('--orb-qa-cards') ? {cardReconciliation:Object.freeze({
    status:owner=>ipcRenderer.invoke('orb-qa-cards','status',owner),
    select:(role,owner)=>ipcRenderer.invoke('orb-qa-cards','select',owner,role),
    compare:owner=>ipcRenderer.invoke('orb-qa-cards','compare',owner),
    clear:owner=>ipcRenderer.invoke('orb-qa-cards','clear',owner)
  })} : {}),
  // 매출 장부 다리(preload.cjs billingAssistant.revenue)는 --orb-qa-revenue로 연 창에만 둔다. 시험의 본체가 임시 폴더의 실제 장부로 답한다(solio-money-browser-qa.cjs)
  ...(process.argv.includes('--orb-qa-revenue') ? {billingAssistant:Object.freeze({revenue:(action,owner,input={})=>ipcRenderer.invoke('orb-qa-revenue',action,owner,input)})} : {}),
  // 정해진 때에 스스로 한 일의 다리(preload.cjs solioBots)는 --orb-qa-bots로 연 창에만 둔다. 시험의 본체가 임시 폴더의 실제 모듈로 답한다(solio-bots-browser-qa.cjs)
  ...(process.argv.includes('--orb-qa-bots') ? {solioBots:Object.freeze({
    snapshot:()=>ipcRenderer.invoke('orb-qa-bots','snapshot'),act:input=>ipcRenderer.invoke('orb-qa-bots','act',input),
    onChanged:fn=>{const tellBots=()=>fn({type:'changed'});ipcRenderer.on('orb-qa-bots-changed',tellBots);return ()=>ipcRenderer.removeListener('orb-qa-bots-changed',tellBots);},
    // 개발판의 봇 기능 목록(preload.cjs solioBots.devCaps)은 --orb-qa-office-dev로 연 창에만 둔다. 출시판 창에는 이 다리가 없다(solio-office-browser-qa.cjs)
    ...(process.argv.includes('--orb-qa-office-dev') ? {devCaps:()=>ipcRenderer.invoke('orb-qa-office-dev')} : {}),
  })} : {}),
  // 휴대폰 통화 읽기의 다리(preload.cjs solioCalls)는 --orb-qa-calls로 연 창에만 둔다. 시험의 본체가 임시 폴더의 실제 모듈로 답한다(solio-calls-browser-qa.cjs)
  ...(process.argv.includes('--orb-qa-calls') ? {solioCalls:Object.freeze({
    snapshot:()=>ipcRenderer.invoke('orb-qa-calls','snapshot'),act:input=>ipcRenderer.invoke('orb-qa-calls','act',input),
    onChanged:fn=>{const tellCalls=()=>fn({type:'changed'});ipcRenderer.on('orb-qa-calls-changed',tellCalls);return ()=>ipcRenderer.removeListener('orb-qa-calls-changed',tellCalls);},
  })} : {}),
  // 가게 장부의 다리(preload.cjs solioTax)는 --orb-qa-tax로 연 창에만 둔다. 놓은 파일은 이름만 건네고 시험의 본체가 임시 폴더의 파일로 답한다(solio-tax-browser-qa.cjs)
  ...(process.argv.includes('--orb-qa-tax') ? {solioTax:Object.freeze({
    snapshot:()=>ipcRenderer.invoke('orb-qa-tax','snapshot'),ledger:input=>ipcRenderer.invoke('orb-qa-tax','ledger',input),act:input=>ipcRenderer.invoke('orb-qa-tax','act',input),drop:files=>ipcRenderer.invoke('orb-qa-tax','drop',Array.from(files,f=>f.name)),
    onChanged:fn=>{const tellTax=()=>fn({type:'changed'});ipcRenderer.on('orb-qa-tax-changed',tellTax);return ()=>ipcRenderer.removeListener('orb-qa-tax-changed',tellTax);},
  })} : {}),
  // 요금제와 크레딧 다리(preload.cjs solioPlan)는 --orb-qa-plan으로 연 창에만 둔다. 시험의 본체가 실제 preload 거름을 거쳐 실제 모듈로 답한다(solio-plan-browser-qa.cjs)
  ...(process.argv.includes('--orb-qa-plan') ? {solioPlan:Object.freeze({
    snapshot:fresh=>ipcRenderer.invoke('orb-qa-plan','snapshot',fresh),act:input=>ipcRenderer.invoke('orb-qa-plan','act',input),terms:()=>ipcRenderer.invoke('orb-qa-plan','terms'),
    onChanged:fn=>{const tellPlan=()=>fn({type:'changed'});ipcRenderer.on('orb-qa-plan-changed',tellPlan);return ()=>ipcRenderer.removeListener('orb-qa-plan-changed',tellPlan);},
  })} : {}),
  // 맡기기 다리(preload.cjs solioHand)는 --orb-qa-hand로 연 창에만 둔다. 시험의 본체가 실제 preload 거름을 거쳐 실제 모듈로 답한다(solio-hand-browser-qa.cjs)
  ...(process.argv.includes('--orb-qa-hand') ? {solioHand:Object.freeze({
    snapshot:fresh=>ipcRenderer.invoke('orb-qa-hand','snapshot',fresh),act:input=>ipcRenderer.invoke('orb-qa-hand','act',input),open:input=>ipcRenderer.invoke('orb-qa-hand','open',input),
    onChanged:fn=>{const tellHand=()=>fn({type:'changed'});ipcRenderer.on('orb-qa-hand-changed',tellHand);return ()=>ipcRenderer.removeListener('orb-qa-hand-changed',tellHand);},
  })} : {}),
  // 저녁달과 일정, 치프 방의 다리(preload.cjs solioMoon, solioChief)는 --orb-qa-moon으로 연 창에만 둔다. 시험의 본체가 임시 폴더의 실제 모듈로 답한다(solio-day-preview.cjs)
  ...(process.argv.includes('--orb-qa-moon') ? {
    solioMoon:Object.freeze(Object.fromEntries(['open','write','answered','arm','hear','ear','hush'].map(action=>[action,input=>ipcRenderer.invoke('orb-qa-moon','moon',{...input,action})]))),
    solioChief:Object.freeze({agenda:input=>ipcRenderer.invoke('orb-qa-moon','agenda',input),onProgress:()=>()=>{},
      ...Object.fromEntries(['snapshot','plan','approvePlan','decideGate','acknowledgeOutcome','cancel','recordReviewMetrics','exportBenchmarkDraft','wipe'].map(call=>[call,input=>ipcRenderer.invoke('orb-qa-moon','chief',{call,input})]))}),
  } : {}),
  openEstimate:async()=>{calls.push('openEstimate');return {ok:true};},
  // SYNK Calm 창 다리(main.cjs openCalm)는 --orb-qa-calm으로 연 창에만 둔다. 커스텀 목록 「휴식」과 Ctrl+K가 이 다리를 부르는지 본다
  ...(process.argv.includes('--orb-qa-calm') ? {openCalm:async()=>{calls.push('openCalm');return {ok:true};}} : {}),
  // PC 보안과 시작 앱 진단 다리(preload.cjs pcAudit)는 --orb-qa-audit로 연 창에만 둔다. 다른 흐름은 다리가 없는 PC를 본다
  ...(process.argv.includes('--orb-qa-audit') ? {pcAudit:Object.freeze({
    snapshot:async()=>{calls.push('pc-audit-snapshot');return auth.signedIn===true?auditView():{ok:false,code:'SIGN_IN_REQUIRED'};},
    run:async input=>{calls.push('pc-audit-run:'+(input?.scope||'all'));if(auth.signedIn!==true)return {ok:false,code:'SIGN_IN_REQUIRED'};await new Promise(r=>setTimeout(r,150));auditAt=Date.now();setTimeout(()=>tell(auditListeners,{type:'changed'}),0);return auditView();},
    openSetting:async key=>{calls.push('pc-audit-setting:'+key);return {ok:true};},
    onChanged:fn=>{auditListeners.add(fn);return ()=>auditListeners.delete(fn);},
  })} : {}),
  // 가게 숏폼 다리(main.cjs solioShortform)는 --orb-qa-shortform으로 연 창에만 둔다. 오늘 아래의 「가게 숏폼」 자리가 서고 그 창을 다녀오는지만 본다(메뉴 정리 1단계).
  // 자료가 없는 첫 등록 판이고, 만들기와 저장은 부르면 적고 거절한다. 실제 방의 흐름은 solio-shortform-browser-qa.cjs가 본다
  ...(process.argv.includes('--orb-qa-shortform') ? {solioShortform:Object.freeze({
    snapshot:async()=>{calls.push('shortform-snapshot');return auth.signedIn===true?{ok:true,stores:[{storeId:'a1b2c3d4e5f60718',name:'합성 가게'}],storeId:'a1b2c3d4e5f60718',canExport:true,rev:1,assets:[],runs:[],aggregates:{visits14:0,exported14:0},notices:[],wipeTokens:{store:'w1',member:'w2'},brand:null}:{ok:false,code:'SIGN_IN_REQUIRED'};},
    media:async()=>({ok:false,code:'NOT_FOUND'}),
    onProgress:()=>()=>{},
    ...Object.fromEntries(['saveAsset','deleteAsset','plan','render','reviseText','confirmPlatformAiDisclosure','exportVideo','exportBenchmarkDraft','cancel','wipe','dismissNotice'].map(k=>[k,async()=>{calls.push('shortform-'+k);return {ok:false,code:'VALUE'};}])),
  })} : {}),
  openPublicApp:async id=>{calls.push('openPublicApp:'+id);return {ok:true,id,externalBrowser:true};},
  pulseView:Object.freeze({
    place:async value=>{pulsePlaced.push({visible:value?.visible===true,top:value?.top});pulseCover(value);return {ok:true,open:pulseOpen};},
    state:async()=>({open:pulseOpen}),
    focus:async()=>{calls.push('pulse-focus');return {ok:true};},
    close:async()=>{calls.push('pulse-close');pulseOpen=false;pulseCover(null);tellPulse();return {ok:true,outcome:'closed'};},
    open:async()=>{calls.push('pulse-open');openPulse();return {ok:true,id:'pulse'};},
    onChanged:fn=>{pulseChanged.add(fn);return ()=>pulseChanged.delete(fn);},
    onEvent:fn=>{pulseEvents.add(fn);return ()=>pulseEvents.delete(fn);},
  }),
  workspaceView:Object.freeze({
    place:async value=>{workspacePlaced.push({visible:value?.visible===true,top:value?.top});workspaceCover(value);return {ok:true,open:workspaceOpen};},
    state:async()=>({open:workspaceOpen}),
    focus:async()=>{calls.push('workspace-focus');return {ok:true};},
    close:async()=>{calls.push('workspace-close');workspaceOpen=false;workspaceCover(null);tellWorkspace();return {ok:true,outcome:'closed'};},
    open:async()=>{calls.push('workspace-open');openWorkspace();return {ok:true,id:'workspace'};},
    onChanged:fn=>{workspaceChanged.add(fn);return ()=>workspaceChanged.delete(fn);},
    onEvent:fn=>{workspaceEvents.add(fn);return ()=>workspaceEvents.delete(fn);},
    onShareAsk:fn=>{shareAsks.add(fn);return ()=>shareAsks.delete(fn);},
    answerShare:async value=>{shareAnswers.push(value);return {ok:true};},
  }),
  onDesktopAction:fn=>{desktopActions.add(fn);return ()=>desktopActions.delete(fn);},
  getEnvironment:async()=>{await ready;return {...env};},
  getClients:async()=>[],
  authStatus:async()=>{await restoring;return keyed();},
  authKey:async()=>{await restoring;const {authKey,disabledProducts}=keyed();return {authKey,disabledProducts};},
  onAuthChanged:fn=>{listeners.add(fn);return ()=>listeners.delete(fn);},
  onClientsChanged:()=>()=>{},onClientProgress:()=>()=>{},onOpenView:()=>()=>{},
  getWindowState:async()=>({maximized:false}),onWindowStateChanged:fn=>{windowStates.add(fn);return ()=>windowStates.delete(fn);},
  windowAction:async action=>{calls.push('window:'+action);return {ok:true};},
  authSignIn:async()=>{calls.push('signIn');auth={configured:true,status:'signing-in',signedIn:false,sessionGeneration:auth.sessionGeneration+1,accountGeneration:GUEST_GEN};emit();return {ok:true};},
  authSignUp:async()=>{calls.push('signUp');return {ok:true};},
  authCancelSignIn:async()=>{calls.push('cancelSignIn');auth={configured:true,status:'signed-out',signedIn:false,sessionGeneration:auth.sessionGeneration+1,accountGeneration:GUEST_GEN};emit();return {ok:true};},
  authSignOut:async()=>{calls.push('signOut');auth={configured:true,status:'signed-out',signedIn:false,sessionGeneration:auth.sessionGeneration+1,accountGeneration:GUEST_GEN};emit();return {ok:true,serverRevoked:true,serverSessionRevoked:true};},
  accountRequest:async(operation,params)=>{calls.push(operation+(params?.outcome?':'+params.outcome:'')+(params?.session_id?':'+params.session_id:''));if(operation==='completePurposeOnboarding')return {ok:true};if(operation==='load')return {ok:true};
    if(operation==='revokeAll'){auth={configured:true,status:'signed-out',signedIn:false,sessionGeneration:auth.sessionGeneration+1,accountGeneration:GUEST_GEN};setTimeout(emit,0);return {ok:true};}
    if(auth.signedIn===true&&Object.hasOwn(accountOps,operation))return accountOps[operation](params);return {ok:false,error:{code:'QA_OPERATION_DISABLED'}};},
  accountIdentity:async()=>{calls.push('identity');if(auth.signedIn!==true)return {ok:false,error:{code:'AUTH_REQUIRED'}};return {ok:true,email:'member@example.com',newEmail:null,createdAt:'2026-03-02T00:00:00Z',identities:[{provider:'email'},{provider:'google'}]};},
  authSecurity:async section=>{calls.push('security:'+section);return {ok:true};},
  resolveCompanyEntryDestinations:async req=>{calls.push('resolve');if(assignmentHold)await assignmentHold;return echo(req,{result:assignment});},
  openAssignedCompanyDestination:async req=>{calls.push('open:'+req.destination);if(req.destination==='/pulse-app/')openPulse();if(req.destination==='/')openWorkspace();return echo(req,{destination:req.destination});},
  cancelCompanyEntry:async()=>null,
  inspectCompanyInviteCode:async req=>{calls.push('invite-code');return invite(req,'/');},
  handoffCompanyInviteLink:async req=>{calls.push('invite-link');return invite(req,'/');},
  openPulseAppInvite:async req=>{calls.push('invite-pulse');return invite(req,'/pulse-app/');},
  authSignUpUrl:undefined,
  getDesktopPreferences:async()=>{calls.push('prefs-get');return prefSnap();},
  updateDesktopPreferences:async patch=>{calls.push('prefs-update:'+JSON.stringify(patch));return prefUpdate(patch);},
  onDesktopPreferences:fn=>{prefListeners.add(fn);return ()=>prefListeners.delete(fn);},
  draftRecoveryStatus:async owner=>{calls.push('drafts-status');return draftStatus(owner);},
  setDraftRecoveryEnabled:async(value,owner)=>{calls.push('drafts-set:'+value);if(!owner||auth.signedIn!==true)return {ok:false,available:true,code:'AUTH_REQUIRED'};drafts={enabled:value===true};setTimeout(()=>tell(draftListeners,{}),0);return draftStatus(owner);},
  onDraftRecoveryChanged:fn=>{draftListeners.add(fn);return ()=>draftListeners.delete(fn);},
  draftRecoveryLoad:async()=>({ok:true,enabled:drafts.enabled,draft:null}),
  draftRecoverySave:async()=>({ok:true}),
  draftRecoveryClear:async()=>({ok:true}),
  updateStatus:async()=>{calls.push('update-status');return {...update};},
  checkForUpdate:async()=>{calls.push('update-check');const done=()=>setUpdate({state:'current',code:null});if(updateHeld)updateDone=done;else setTimeout(done,300);return setUpdate({state:'checking',code:null});},
  downloadUpdate:async()=>{calls.push('update-download');return setUpdate({state:'downloading',progress:35});},
  installUpdate:async()=>{calls.push('update-install');return setUpdate({state:'opening'});},
  onUpdateChanged:fn=>{updateListeners.add(fn);return ()=>updateListeners.delete(fn);},
  careNotifications:Object.freeze({
    status:async()=>{calls.push('care-status');return careStatus();},
    configure:async patch=>{calls.push('care-configure:'+JSON.stringify(patch));if(auth.signedIn!==true)return {ok:false,available:true,code:'AUTH_REQUIRED'};care={...care,...patch};const value=careStatus();setTimeout(()=>tell(careListeners,value),0);return value;},
    test:async()=>({ok:false,code:'TEST_RATE_LIMITED'}),
    onChanged:fn=>{careListeners.add(fn);return ()=>careListeners.delete(fn);},
  }),
  copyPlatformDiagnostics:async summary=>{calls.push('diag-copy');diag=summary;return {ok:true};},
  // 트레이 목록은 본체가 짓는다(PC 0.5.0 설계 1절). 화면이 부르면 흐름 시험 9번이 잡도록 남긴 덫이다
  setTrayShortcuts:async items=>{tray=items;return {ok:true};},
  // 본체(main.cjs subscriptionCall)처럼 계정이 signed-in이 아니면 구독 호출을 거절한다(Fable 다시 검수 -c)
  subscriptions:Object.freeze({
    snapshot:async()=>{
      calls.push('subs-snapshot');
      if (heldSubscriptionRead) await heldSubscriptionRead;
      if (auth.signedIn!==true) return {ok:false,code:'SIGN_IN_REQUIRED'};
      if(subsFail>0){subsFail--;return {ok:false,code:'BOARD_BUSY'};}
      return subs||{ok:false,code:'READ_FAILED'};
    },
    check:async ids=>{calls.push(Array.isArray(ids)?'subs-check:'+ids.join(','):'subs-check');if(auth.signedIn!==true)return {ok:false,code:'SIGN_IN_REQUIRED'};if(checkResult)return checkResult;return subs?{...subs,seq:(subs.seq||1)+1,check:{...(subs.check||{}),at:Date.now()}}:{ok:false,code:'READ_FAILED'};},
    onChanged:fn=>{subsListeners.add(fn);return ()=>subsListeners.delete(fn);},
    save:async patch=>{calls.push('subs-save:'+JSON.stringify(patch));if(auth.signedIn!==true)return {ok:false,code:'SIGN_IN_REQUIRED'};return nextSubs(b=>{if(patch?.remove)b.rows=b.rows.filter(x=>x.id!==patch.remove);if(patch?.row)b.rows=b.rows.map(x=>x.id===patch.row.id?{...x,...patch.row}:x);if(patch?.add)b.rows.push({id:'m-'+(subsSeq+1),source:'manual',...patch.add});if(patch?.settings)b.settings={...(b.settings||{}),...patch.settings};});},
    login:async(service,options)=>{calls.push('subs-login:'+service+(options?.console?':console':'')+(options?.email?':'+options.email:''));return {ok:true,id:'l-qa'};},
    cancel:async id=>{calls.push('subs-cancel:'+id);return {ok:true};},
    useExisting:async service=>{calls.push('subs-existing:'+service);return {ok:false,code:'NOT_LOGGED_IN'};},
    install:async service=>{calls.push('subs-install:'+service);return {ok:true};},
    help:async key=>{calls.push('subs-help:'+key);return {ok:true};},
    connectKey:async(service,key,options)=>{
      calls.push('subs-key:'+service+(options?.replace?':'+options.replace:''));
      return key==='orb-qa-accepted-key'?{ok:true}:{ok:false,code:'INVALID_KEY'};
    },
    submitCode:async id=>{calls.push('subs-code:'+id);return {ok:true};},
    openLoginUrl:async id=>{calls.push('subs-open-url:'+id);return {ok:true};},
  }),
  // 본체(main.cjs siteVisitsCall)처럼 로그인한 회원에게만 답한다. 정하지 않으면 볼 계정이 아닌 답(available:false)이다
  siteVisits:Object.freeze({snapshot:async()=>{calls.push('visits-snapshot');if(auth.signedIn!==true)return {ok:false,code:'SIGN_IN_REQUIRED'};return visits||{ok:true,available:false};}}),
  // 계정 건강(main.cjs snsHealthCall)도 같다. 정하지 않으면 볼 계정이 아닌 답이다
  // 시스템 건강도 같다(main.cjs rsiHealthCall). 화면만 보므로 누르는 일은 모두 거절한다
  rsiHealth:Object.freeze({snapshot:async()=>{calls.push('rsi-snapshot');if(auth.signedIn!==true)return {ok:false,code:'SIGN_IN_REQUIRED'};return rsi||{ok:true,available:false};},...Object.fromEntries(['refresh','setPaused','decide','revert'].map(k=>[k,async()=>({ok:false,code:'NOT_AVAILABLE'})]))}),
  // 이 PC의 자료 지우기. 본체는 묻는 창을 띄우지만 여기서는 부른 것만 적고 취소로 답한다
  dataWipe:Object.freeze({member:async()=>{wipes.push(['member']);return {ok:false,code:'CANCELLED'};},compartment:async id=>{wipes.push(['compartment',id]);return {ok:false,code:'CANCELLED'};}}),
  snsHealth:Object.freeze({snapshot:async()=>{calls.push('health-snapshot');if(auth.signedIn!==true)return {ok:false,code:'SIGN_IN_REQUIRED'};return health||{ok:true,available:false};}}),
  // 솔리오 백업(main.cjs solioBackupCall)도 같다. 정하지 않으면 실제 입구가 없는 계정의 답이다. 단추는 부른 것만 적는다
  solioBackup:Object.freeze({
    snapshot:async()=>{calls.push('backup-snapshot');if(auth.signedIn!==true)return {ok:false,code:'SIGN_IN_REQUIRED'};return backup||{ok:true,available:false};},
    start:async mode=>{calls.push('backup-start:'+mode);return {ok:true};},
    // 호스트가 있는 판(engine.host)은 본체가 방 안에 화면을 연다(view:true). 옛 판은 엔진 창을 띄운다
    open:async topic=>{calls.push('backup-open:'+topic);return backup?.engine?.host===true?{ok:true,view:true}:{ok:true};},
    dismiss:async()=>{calls.push('backup-dismiss');return {ok:true};},
    oneClick:async()=>{calls.push('backup-oneclick');return backupOneClick?backupOneClick():{ok:true};},
    // 한 몸(11-26): 화면 자리, 「← 원클릭」, 업데이트 카드, 「백업 창 따로 열기」, 본체 알림
    place:async value=>{backupPlaced.push({shown:value?.shown===true,top:value?.top});backupAt=value||null;backupCover();return {ok:true};},
    closeView:async()=>{calls.push('backup-close-view');return {ok:true};},
    update:async()=>{calls.push('backup-update');return {ok:true};},
    openWindow:async()=>{calls.push('backup-window');return {ok:true};},
    onChanged:fn=>{backupChanged.add(fn);return ()=>backupChanged.delete(fn);},
  }),
  solioFeedback:Object.freeze({
    snapshot:async()=>{calls.push('feedback-snapshot');return auth.signedIn===true?{ok:true,account:auth.account.synk_user_id,version:env.version}:{ok:false,code:'SIGN_IN_REQUIRED'};},
    send:async input=>{calls.push('feedback-send');feedbackSends.push(JSON.parse(JSON.stringify(input)));if(feedbackHold)await feedbackHold.gate;return feedbackAnswers.length?feedbackAnswers.shift():{ok:true,no:'7C1E90AB',at:new Date().toISOString()};},
    capture:async()=>{calls.push('feedback-capture');if(feedbackCaptureHold)return await feedbackCaptureHold.gate;return feedbackCapture?JSON.parse(JSON.stringify(feedbackCapture)):{ok:false,code:'CAPTURE'};},
    shot:async input=>{calls.push('feedback-shot');const b=input?.bytes;feedbackShotsIn.push({view:ArrayBuffer.isView(b),size:b?.byteLength||0});return feedbackShotAnswer?JSON.parse(JSON.stringify(feedbackShotAnswer)):{ok:false,code:'SHOT_TYPE'};},
  }),
  // 사업계획서 원클릭(main.cjs solioBizplanCall)도 로그인한 회원에게만 답한다. 단추는 부른 것만 적고 판은 그대로 둔다(파일 고르기 · 심사는 없다)
  solioBizplan:Object.freeze({
    snapshot:async()=>{calls.push('bizplan-snapshot');if(auth.signedIn!==true)return {ok:false,code:'SIGN_IN_REQUIRED'};return bizplan?JSON.parse(JSON.stringify(bizplan)):bizplanEmpty();},
    act:async action=>{calls.push('bizplan-act:'+action);return {ok:true};},
    dropFiles:async()=>{calls.push('bizplan-drop');return {ok:false,code:'PLAN_FORMAT'};},
    onChanged:fn=>{bizplanListeners.add(fn);return ()=>bizplanListeners.delete(fn);},
  }),
  // 「내 PC 진단」 판(main.cjs synk:pc-profile*). 본체처럼 로그인한 회원에게만 재고, 로그인하지 않았으면 재지 않고 지금 값만 준다(PC 0.5.11). 정한 값이 없으면 손님에게는 아직 재지 않은 PC다. 본 것으로 알리면 바뀜을 지운다
  pcProfile:Object.freeze({
    snapshot:async()=>{calls.push('pc-snapshot');return pcSnap||(auth.signedIn===true?pcSample():pcBlank());},
    again:async()=>{calls.push('pc-again');return pcSnap||(auth.signedIn===true?pcSample():pcBlank());},
    seen:async()=>{calls.push('pc-seen');if(pcSnap)pcSnap={...pcSnap,changed:[]};return {ok:true};},
    openStorage:async()=>{calls.push('pc-storage');return {ok:true};},
  }),
  // 솔리오 「사무실」(main.cjs synk:office-*). 로그인한 회원에게만 답하고, 정하지 않으면 볼 계정이 아닌 답이다
  office:Object.freeze({
    snapshot:async()=>{calls.push('office-snapshot');if(auth.signedIn!==true)return {ok:false,code:'SIGN_IN_REQUIRED'};return officeSnap();},
    connectMail:async provider=>{
      calls.push('office-mail-connect:'+provider);
      return officeChange(()=>{
        const row=office.tasking?.mail?.providers?.find(box=>box.id===provider);
        if(!row?.configured)return {ok:false,code:'MAIL_CONFIG'};
        const code=office.mailTestCodes?.[provider];
        if(code)return {ok:false,code};
        row.connected=true;row.address=office.mailTestAddresses?.[provider]||provider+'@example.test';
        delete row.reconnect;
        return {ok:true};
      });
    },
    disconnectMail:async provider=>{
      calls.push('office-mail-disconnect:'+provider);
      return officeChange(()=>{
        const row=office.tasking?.mail?.providers?.find(box=>box.id===provider);
        if(!row)return {ok:false,code:'MAIL_CONFIG'};
        row.connected=false;delete row.address;delete row.reconnect;
        return {ok:true};
      });
    },
    openMailResult:async(taskId,itemId)=>{
      calls.push('office-mail-open:'+taskId+':'+itemId);
      const refused=officeGate();if(refused)return refused;
      const task=office.tasking?.tasks?.find(row=>row.id===taskId);
      const found=task?.mailResult?.groups?.some(group=>group.items?.some(item=>item.id===itemId));
      if(!found)return {ok:false,code:'MAIL_NOT_FOUND'};
      const code=office.mailTestCodes?.open;
      return code?{ok:false,code}:{ok:true};
    },
    moreMail:async(taskId,provider,expectedPage)=>{
      calls.push('office-mail-more:'+JSON.stringify([taskId,provider,expectedPage]));
      if(officeMailTestWait?.action==='more-'+provider)await officeMailTestWait.gate;
      return officeChange(()=>{
        const task=office.tasking?.tasks.find(row=>row.id===taskId);
        const group=task?.mailResult?.groups?.find(row=>row.provider===provider);
        const account=office.tasking?.mail?.providers.find(row=>row.id===provider);
        const pages=office.mailTestPages?.[taskId]?.[provider];
        if(!group||task.quoteHandoff||!Number.isSafeInteger(expectedPage)||!pages)return {ok:false,code:'MAIL_NOT_FOUND'};
        if(!account?.connected||account.address!==group.address)return {ok:false,code:'MAIL_CHANGED'};
        if(group.page!==expectedPage||!group.more)return {ok:true};
        const code=office.mailTestPageErrors?.[taskId]?.[provider]||office.mailTestCodes?.['more-'+provider];
        if(code)return {ok:false,code};
        const page=pages[expectedPage];
        if(!Array.isArray(page)||page.length>10)return {ok:false,code:'MAIL_STORAGE'};
        group.items.push(...page);
        group.more=expectedPage+1<pages.length;
        if(group.more)group.page=expectedPage+1;
        else delete group.page;
        const count=task.mailResult.groups.reduce((sum,box)=>sum+box.items.length,0);
        const summary=office.mailTestPageSummaries?.[count];
        if(typeof summary==='string')task.answer=summary;
        return {ok:true};
      });
    },
    submitTask:async input=>{
      calls.push('office-task-submit:'+JSON.stringify(input));
      if(officeMailTestWait?.action==='submit')await officeMailTestWait.gate;
      return officeChange(()=>{
        if(!office.tasking)return {ok:false,code:'NOT_ALLOWED'};
        if(office.tasking.code||office.submitCode)return {ok:false,code:office.tasking.code||office.submitCode};
        const tasks=office.tasking.tasks;
        if(!tasks.some(t=>t.id===input.id)){
          const department=office.departments?.find(d=>d.id===input.departmentId);
          const time=Date.now();
          tasks.push({...input,departmentName:department?.name||'',previousId:input.previousId||null,
            status:'queued',answer:'',reason:null,canOpenTerminal:false,createdAt:time,updatedAt:time});
        }
        return {ok:true,id:input.id};
      });
    },
    taskAction:async(id,action,text)=>{
      calls.push('office-task-action:'+id+':'+action);
      if(officeMailTestWait?.action===action)await officeMailTestWait.gate;
      return officeChange(()=>{
        const task=office.tasking?.tasks.find(t=>t.id===id);
        if(!task)return {ok:false,code:'NOT_FOUND'};
        if(action==='reviewMail'||action==='confirmMail'){
          if(task.provider!=='codex'||task.status!=='failed'||task.reason!=='MAIL_REVIEW')return {ok:false,code:'VALUE'};
          if(office.mailReviewTest?.code)return {ok:false,code:office.mailReviewTest.code};
          if(action==='reviewMail'){
            if(task.mailReview?.reviewId||!office.mailReviewTest?.renew)return {ok:false,code:'VALUE'};
            task.mailReview=JSON.parse(JSON.stringify(office.mailReviewTest.renew));
          }else{
            if(!text?.reviewId||text.reviewId!==task.mailReview?.reviewId)return {ok:false,code:'MAIL_CHANGED'};
            calls.push('office-mail-confirmed:'+JSON.stringify({id,...text}));
            const result=text.omitUnmet===true&&office.mailReviewTest?.resultWithOmissions
              ? office.mailReviewTest.resultWithOmissions : office.mailReviewTest?.result;
            Object.assign(task,result||{status:'queued',reason:null});
            delete task.mailReview;
          }
          return action==='reviewMail'?{ok:true,mailReview:structuredClone(task.mailReview)}:{ok:true,id};
        }
        if(action==='saveAnswer'){
          if(task.provider!=='codex'||task.reason!=='MANUAL_RESULT'||!['terminal','interrupted'].includes(task.status))return {ok:false,code:'NOT_ALLOWED'};
          if(typeof text!=='string'||!text.trim()||text.length>524288)return {ok:false,code:'VALUE'};
          if(office.manualAnswerCode)return {ok:false,code:office.manualAnswerCode};
          Object.assign(task,{status:'interrupted',reason:'MEMBER_RESULT',viaTerminal:true,answer:text,canOpenTerminal:false,continuationPrompt:null});
        }
        if(action==='cancel'){task.status='interrupted';task.reason='CANCELLED';}
        if(action==='resume')task.status='queued';
        // 견적 답장 「메일에 넣어 열기」(솔리오 첫 화면 12-02): 메일 프로그램은 열지 않고 열었다고만 답한다(본문까지 넣음)
        if(action==='mailDraft')return task.quoteOutcome==='draft'?{ok:true,body:true}:{ok:false,code:'NO_DRAFT'};
        return {ok:true};
      });
    },
    watch:async on=>{calls.push('office-watch:'+(on===true));return officeGate()||{ok:true,watching:on===true};},
    saveDepartment:async input=>{calls.push('office-save:'+JSON.stringify(input));return officeChange(()=>{
      const id=input?.id??null,list=office.departments||(office.departments=[]),kept=input?.name===undefined&&id!==null?list.find(x=>x.id===id):null;
      const name=kept?kept.name:String(input?.name||'').trim();
      if(!name||[...name].length>20)return {ok:false,code:'NAME'};
      if(list.some(d=>d.id!==id&&d.name.toLowerCase()===name.toLowerCase()))return {ok:false,code:'NAME_TAKEN'};
      let folder;
      if(input?.folder==='choose'){if(office.cancelChoose)return {ok:false,code:'CANCELLED'};folder='C:\\qa\\고른 폴더\\'+name;}
      else if(input?.folder&&typeof input.folder==='object'){const spec=(office.sessions||[]).find(s=>s.id===input.folder.fromSession);if(!spec?.cwd)return {ok:false,code:'NOT_FOUND'};folder=spec.cwd;}
      else if(input?.folder===undefined&&id!==null){const d=list.find(x=>x.id===id);if(!d)return {ok:false,code:'NOT_FOUND'};folder=d.folder;}
      else return {ok:false,code:'VALUE'};
      if(id!==null){const d=list.find(x=>x.id===id);if(!d)return {ok:false,code:'NOT_FOUND'};d.name=name;d.folder=folder;}
      else{if(list.length>=24)return {ok:false,code:'LIMIT'};list.push({id:'qd'+(++officeSeq).toString().padStart(3,'0'),name,folder});}
      return {ok:true};});},
    removeDepartment:async id=>{calls.push('office-remove:'+id);return officeChange(()=>{const list=office.departments||[],at=list.findIndex(d=>d.id===id);if(at<0)return {ok:false,code:'NOT_FOUND'};list.splice(at,1);for(const [k,v] of Object.entries(office.assignments||{}))if(v===id)delete office.assignments[k];return {ok:true};});},
    assign:async(sessionId,departmentId)=>{calls.push('office-assign:'+sessionId+':'+departmentId);return officeChange(()=>{if(!(office.sessions||[]).some(s=>s.id===sessionId))return {ok:false,code:'NOT_FOUND'};office.assignments={...(office.assignments||{})};if(departmentId===null)delete office.assignments[sessionId];else office.assignments[sessionId]=departmentId;return {ok:true};});},
    // 꾸미기(사무실스킨 PC앱_설계.md 4절): { look: { seat, hat | name } }은 그 자리 하나만 고친다. 비운 값은 지우고, 빈 자리는 뺀다
    saveSettings:async patch=>{calls.push('office-settings:'+JSON.stringify(patch));if(officeFail){const code=officeFail;officeFail=null;return {ok:false,code};}return officeChange(()=>{if(patch&&patch.desk){const {department,...one}=patch.desk,d=(office.departments||[]).find(x=>x.id===department);if(!d)return {ok:false,code:'NOT_FOUND'};const cur={...(d.desk||{}),...one};for(const k of Object.keys(cur))if(cur[k]===null)delete cur[k];if(Object.keys(cur).length)d.desk=cur;else delete d.desk;return {ok:true};}const s={...(office.settings||{})};if(patch&&patch.look){const l=patch.look,looks={...(s.looks||{})},cur={...(looks[l.seat]||{})};for(const f of ['hat','name'])if(f in l){if(l[f])cur[f]=l[f];else delete cur[f];}if(Object.keys(cur).length)looks[l.seat]=cur;else delete looks[l.seat];s.looks=looks;}else Object.assign(s,patch);office.settings=s;return {ok:true};});},
    addRoot:async()=>{calls.push('office-root-add');return officeChange(()=>{const r=office.roots||(office.roots={claude:[],codex:[],added:[]}),dir='C:\\qa\\.claude-work';if(r.added.includes(dir))return {ok:true};r.added.push(dir);r.claude.push(dir);return {ok:true};});},
    removeRoot:async dir=>{calls.push('office-root-remove:'+dir);return officeChange(()=>{const r=office.roots;if(!r?.added?.includes(dir))return {ok:false,code:'NOT_FOUND'};r.added=r.added.filter(d=>d!==dir);r.claude=r.claude.filter(d=>d!==dir);return {ok:true};});},
    seen:async departmentId=>{calls.push('office-seen:'+departmentId);return officeChange(()=>{const t=Date.now();for(const spec of office.sessions||[])if(spec.kind==='done'&&officeDeptOf(spec)===(departmentId??null))officeSeen[spec.id]=t;return {ok:true};});},
    // 부서의 기능 줄(main.cjs synk:office-feature-*). office.features[기능][부서]가 본체 스냅숏(list · plan · read …) 꼴이다.
    // 오픈소스 「우리 일」 저장은 본체처럼 계획서 글과 같은 칸을 「계획서를 따름」으로 적는다(office-feature-oss.cjs about-save)
    featureSnapshot:async(feature,departmentId)=>{calls.push('office-feature-snapshot:'+feature+':'+departmentId);const refused=officeGate();if(refused)return refused;
      const s=office.features?.[feature]?.[departmentId];return s?{ok:true,feature,departmentId,progress:null,...JSON.parse(JSON.stringify(s))}:{ok:false,code:'NOT_FOUND'};},
    featureAction:async(feature,departmentId,action,args)=>{calls.push('office-feature-action:'+feature+':'+action+':'+JSON.stringify(args||{}));const refused=officeGate();if(refused)return refused;
      const s=office.features?.[feature]?.[departmentId];if(!s)return {ok:false,code:'NOT_FOUND'};
      if(feature==='oss'&&action==='about-save'){const p=s.plan?.state==='ok'?s.plan.about:{};s.list.own=s.list.own||{work:false,make:false,tools:false};
        for(const k of ['work','make','tools'])if(typeof args?.[k]==='string'){s.list.about[k]=args[k];s.list.own[k]=args[k]!==(p[k]||'');}return {ok:true};}
      if(feature==='oss'&&action==='scan'){if(!['work','make','tools'].some(k=>String(s.list.about[k]||'').trim()))return {ok:false,code:'ABOUT_EMPTY'};
        if(!s.list.noticed&&args?.confirm!==true)return {ok:false,code:'NOTICE'};s.list.noticed=true;return {ok:true,id:'qa-oss-scan'};}
      if(feature==='oss'&&action==='level'){s.list.level=args?.level===1?1:2;return {ok:true};}
      return {ok:true};},
    // 정본 자동 수집기. 켜기와 끄기는 네 엔진 줄의 상태를 본체처럼 바꾸고 사무실 바뀜을 알린다
    collectSnapshot:async()=>{if(!collect)return {ok:false,code:'NOT_AVAILABLE'};calls.push('collect-snapshot');return JSON.parse(JSON.stringify(collect));},
    collectAct:async(action,args)=>{calls.push('collect-act:'+action);if(!collect)return {ok:false,code:'NOT_AVAILABLE'};
      if(typeof args?.accountKey!=='string'||args.accountKey!==auth.account?.synk_user_id)return {ok:false,code:'AUTH_CHANGED'};
      if(action==='on'||action==='off'){const on=action==='on';collect={...collect,on,engines:collect.engines.map(e=>({...e,state:on?'idle':'off',reason:on?null:'OFF'}))};setTimeout(officeEmit,0);}
      // 나라 넣기: 본체처럼 나라를 기다리던 시장 수요 줄만 풀린다
      if(action==='country'){if(typeof args?.code!=='string'||!/^[A-Z]{2}$/.test(args.code))return {ok:false,code:'VALUE'};collect={...collect,country:args.code,engines:collect.engines.map(e=>e.feature==='market-demand'&&e.reason==='NO_COUNTRY'?{...e,state:'idle',reason:null}:e)};setTimeout(officeEmit,0);}
      return {ok:true};},
    onChanged:fn=>{officeListeners.add(fn);return ()=>officeListeners.delete(fn);},
  }),
  oneclickInspect:Object.freeze({
    snapshot:async()=>{calls.push('inspect-snapshot');return auth.signedIn===true?inspectView():{ok:false,code:'SIGN_IN_REQUIRED'};},
    run:async input=>{const scope=input?.scope||'all';calls.push('inspect-run:'+scope);if(auth.signedIn!==true)return {ok:false,code:'SIGN_IN_REQUIRED'};
      const t=Date.now();inspectChecked={...(inspectChecked||{aiRuntime:null,pcHygiene:null})};if(scope!=='pc-hygiene')inspectChecked.aiRuntime=t;if(scope!=='ai-runtime')inspectChecked.pcHygiene=t;
      setTimeout(()=>tell(inspectListeners,{type:'changed'}),0);return inspectView();},
    refreshOffice:async input=>{calls.push('inspect-refresh:'+input?.target);return {ok:true,skipped:true,reason:'NOT_ALLOWED'};},
    onChanged:fn=>{inspectListeners.add(fn);return ()=>inspectListeners.delete(fn);},
  }),
  solioOps:Object.freeze({
    snapshot:async()=>{if(!ops)return {ok:false,code:'NOT_AVAILABLE'};calls.push('ops-snapshot');if(opsFail)return {ok:false,code:'READ_FAILED'};return auth.signedIn===true?opsView():{ok:false,code:'SIGN_IN_REQUIRED'};},
    // 뒤에서 메일을 읽었거나 답장이 끝났다는 신호(본체의 synk:solio-ops-changed)
    onChanged:fn=>{opsListeners.add(fn);return ()=>opsListeners.delete(fn);},
    run:async input=>{if(!ops)return {ok:false,code:'NOT_AVAILABLE'};calls.push('ops-run:'+JSON.stringify({...input,revision:undefined}));if(auth.signedIn!==true)return {ok:false,code:'SIGN_IN_REQUIRED'};
      if(input?.revision!==ops.revision)return {ok:false,code:'STALE'};
      if(input.action==='choose'){const at=ops.cards.findIndex(c=>c.id===input.id&&(c.choices||[]).some(x=>x.id===input.choice));if(at<0)return {ok:false,code:'VALUE'};ops.cards.splice(at,1);opsNext();return opsView('처리 상태를 반영했습니다.');}
      if(input.action==='export'){const c=ops.cards.find(x=>x.id===input.id&&x.canExport);if(!c)return {ok:false,code:'VALUE'};opsNext();return opsView('1건을 2026-12-15_가게_자료 폴더에 저장했습니다. 외부로 전송하지 않았습니다.');}
      if(input.action==='connect'||input.action==='setup'){ops.source='솔리오 사업 자료';opsNext();return opsView('업무 폴더를 연결했습니다.');}
      return opsView();},
  }),
  // 가게 업무 방의 흐름은 --orb-qa-work로 연 창에서 실제 본체가 답한다(solio-work-face-qa.cjs). 같은 이름을 뒤에 두어 위의 합성 판을 덮는다
  ...(process.argv.includes('--orb-qa-work') ? {solioOps:Object.freeze({snapshot:()=>ipcRenderer.invoke('orb-qa-work','snapshot'),run:input=>ipcRenderer.invoke('orb-qa-work','run',input),
    onChanged:fn=>{const listener=(_e,value)=>fn(value);ipcRenderer.on('orb-qa-work-changed',listener);return ()=>ipcRenderer.removeListener('orb-qa-work-changed',listener);}})} : {}),
  ...(process.argv.includes('--orb-qa-mail') ? {openEstimate:()=>ipcRenderer.invoke('orb-qa-work','estimate')} : {}),
  solioStd:Object.freeze({bind:key=>{
    const ask=(door,input)=>{calls.push('std-'+door+':'+(typeof input.id==='string'?input.id:'some'));return ipcRenderer.invoke('orb-qa-std',key,door,input);};
    return Object.freeze({look:id=>ask('look',{id}),turn:(id,bot)=>ask('turn',{id,bot}),press:(id,seen)=>ask('press',{id,seen}),undo:(id,seen)=>ask('undo',{id,seen}),
      edit:(id,name,input,seen)=>ask('edit',{id,name,input,seen}),answer:(id,what,seen)=>ask('answer',{id,what,seen}),
      onChanged:fn=>{const hear=(_event,value)=>fn(value);ipcRenderer.on('orb-qa-std-changed',hear);return ()=>ipcRenderer.removeListener('orb-qa-std-changed',hear);}});
  }}),
  solioCanon:Object.freeze({
    snapshot:async()=>{calls.push('canon-snapshot');return auth.signedIn===true?canonView():{ok:false,code:'SIGN_IN_REQUIRED'};},
    save:async input=>{calls.push('canon-save');if(auth.signedIn!==true)return {ok:false,code:'SIGN_IN_REQUIRED'};if(input?.expectedVersion!==canonDoc.version)return {ok:false,code:'VERSION_CONFLICT',...canonView()};
      canonHistory=[{id:'h-qa-'+(canonDoc.version+1),version:canonDoc.version,at:Date.now(),sourceKind:'manual'},...canonHistory].slice(0,20);const given=JSON.parse(JSON.stringify(input.canon||{}));canonDoc={...canonDoc,...given,...Object.fromEntries(['identity','essence','audience','taste'].map(k=>[k,{...canonDoc[k],...(given[k]||{})}])),version:canonDoc.version+1};canonEmptyMode=false;setTimeout(()=>tell(canonListeners,{type:'changed'}),0);return canonView();},
    importBizplan:async input=>{calls.push('canon-import:'+input?.mode);return auth.signedIn===true?{...canonView(),importedFields:[]}:{ok:false,code:'SIGN_IN_REQUIRED'};},
    guideDraft:async()=>{calls.push('canon-guide');return {ok:true,suggestions:[{field:'essence.problem',value:'매일 쓰는 그릇을 고르기 어렵고 [확인 필요]'}],questions:['정기 구독 가격은 얼마인가요?'],providerUsed:'claude',usedByok:false};},
    strengthen:async input=>{calls.push('canon-strengthen:'+input?.section);return {ok:true,suggestions:[{field:'audience.customerPain',value:'작은 집에 어울리는 그릇을 찾기 어렵습니다'}],questions:[],summary:'',providerUsed:'claude',usedByok:false};},
    revert:async input=>{calls.push('canon-revert:'+input?.historyId);return canonView();},
    exportMarkdown:async()=>{calls.push('canon-markdown');return {ok:false,code:'CANCELLED'};},
    sendToBizplan:async()=>{calls.push('canon-bizplan');return {ok:true};},
    onChanged:fn=>{canonListeners.add(fn);return ()=>canonListeners.delete(fn);},
  }),
  // 거래 장부 점검(solio-deal-browser-qa.cjs)은 --orb-qa-starter로 연 창에만 정본과 입문 다리를 시험 본체로 잇는다. 위의 합성 정본을 덮는다.
  // 본체가 실제 preload.cjs의 거름을 거쳐 임시 폴더의 실제 solio-canon.cjs와 solio-starter.cjs로 답한다. 다른 흐름은 위의 합성 판 그대로다
  ...(process.argv.includes('--orb-qa-starter') ? {
    solioCanon:Object.freeze({
      ...Object.fromEntries(['snapshot','noticeBoard','compareNotice','save','importBizplan','guideDraft','strengthen','revert','exportMarkdown','sendToBizplan']
        .map(k=>[k,input=>ipcRenderer.invoke('orb-qa-starter','canon',k,input)])),
      onChanged:fn=>{const listener=()=>fn();ipcRenderer.on('orb-qa-canon-changed',listener);return ()=>ipcRenderer.removeListener('orb-qa-canon-changed',listener);},
    }),
    solioStarter:Object.freeze({run:input=>ipcRenderer.invoke('orb-qa-starter','run',input)}),
  } : {}),
  solioDesign:Object.freeze({
    snapshot:async()=>{calls.push('design-snapshot');return auth.signedIn===true?JSON.parse(JSON.stringify(designNow())):{ok:false,code:'SIGN_IN_REQUIRED'};},
    generate:designDo('generate',(d,input)=>{const id='r-qa-'+Date.now();d.studio={...d.studio,format:input?.format||'landing',activeRun:{id,format:input?.format||'landing',drafts:[{id:'a',revisionId:'v-a1',html:draftHtml('매일 쓰는 그릇을 천천히','#F6EFE6','#2B2118'),slop:{score:86,judge:{ok:true,crossVendor:true,provider:'codex'},badge:'교차 점검 완료'},images:{requested:!!input?.includeImages,generated:0,fallback:3,reason:input?.includeImages?'no_key':'none'}},{id:'b',revisionId:'v-b1',html:draftHtml('식탁 위의 작은 계절','#14181D','#F2F4F7'),slop:{score:79,judge:{ok:true,crossVendor:true,provider:'codex'},badge:'교차 점검 완료'},images:{requested:false}}]},activeRevision:null,revisions:[]};return {ok:true,runId:id};}),
    selectDraft:designDo('select',(d,input)=>{const dr=d.studio.activeRun?.drafts?.find(x=>x.id===input?.draftId);if(!dr)return {ok:false,code:'NOT_FOUND'};d.studio.activeRun.selectedDraftId=dr.id;d.studio.activeRevision={id:dr.revisionId,draftId:dr.id,at:Date.now(),html:dr.html,slop:dr.slop};d.studio.revisions=[{id:dr.revisionId,draftId:dr.id,at:Date.now()}];return null;}),
    revise:designDo('revise',(d,input)=>{const r=d.studio.activeRevision;if(!r)return {ok:false,code:'NOT_FOUND'};const id='v-'+r.draftId+(d.studio.revisions.length+1);d.studio.activeRevision={...r,id,at:Date.now(),html:r.html.replace('</h1>',' 새 판</h1>')};d.studio.revisions=[...d.studio.revisions,{id,draftId:r.draftId,at:Date.now()}];return null;}),
    revert:designDo('revert',(d,input)=>{const at=d.studio.revisions.findIndex(x=>x.id===input?.revisionId);if(at<0)return {ok:false,code:'NOT_FOUND'};d.studio.revisions=d.studio.revisions.slice(0,at+1);const dr=d.studio.activeRun.drafts.find(x=>x.id===d.studio.activeRevision.draftId);d.studio.activeRevision={...d.studio.activeRevision,id:input.revisionId,html:dr.html};return null;}),
    exportHtml:designDo('export-html',()=>({ok:false,code:'CANCELLED'})),
    exportReact:designDo('export-react',()=>({ok:true,code:'export default function Page(){return null;}'})),
    checkSlop:designDo('check-slop',()=>({ok:true,score:90,issues:[],recommendations:[]})),
    setPreference:designDo('preference',(d,input)=>{if(typeof input?.allowMcpImages==='boolean')d.mcp.allowMcpImages=input.allowMcpImages;return null;}),
    brandGenerate:designDo('brand-generate'),
    brandConfirm:designDo('brand-confirm',(d,input)=>{const o=d.brand.latestRun?.options?.find(x=>x.id===input?.optionId);if(!o)return {ok:false,code:'NOT_FOUND'};d.brand.kit={...o,...(input.custom||{})};return null;}),
    brandImportOffice:designDo('brand-import'),
    refsSelect:designDo('refs-select',(d,input)=>{d.refs.selected=(input?.ids||[]).slice(0,4);return null;}),
    refsApplyPreset:designDo('refs-preset',(d,input)=>{d.refs.selected=[input?.packId].filter(Boolean);return null;}),
    refsAutoPick:designDo('refs-auto',d=>{d.refs.selected=['pack-warm-craft'];return null;}),
    refsAdd:designDo('refs-add',(d,input)=>{d.refs.own=[...d.refs.own,{id:'own-'+(d.refs.own.length+1),url:input?.url,label:input?.label||''}];return null;}),
    refsRemove:designDo('refs-remove',(d,input)=>{d.refs.own=d.refs.own.filter(x=>x.id!==input?.id);d.refs.selected=d.refs.selected.filter(x=>x!==input?.id);return null;}),
    mcpConnect:designDo('mcp-connect',(d,input)=>{const h=d.mcp.hosts.find(x=>x.id===input?.hostId);if(h){h.connected=true;h.status='connected';}return null;}),
    mcpDisconnect:designDo('mcp-disconnect',(d,input)=>{const h=d.mcp.hosts.find(x=>x.id===input?.hostId);if(h){h.connected=false;h.status='disconnected';}return null;}),
    mcpRotateToken:designDo('mcp-rotate'),
    mcpSkillText:designDo('mcp-skill-text',()=>({ok:true,text:'# synk design skill'})),
    mcpSaveSkill:designDo('mcp-skill-save',()=>({ok:false,code:'CANCELLED'})),
    onChanged:fn=>{designListeners.add(fn);return ()=>designListeners.delete(fn);},
  }),
  cardReconciliation:Object.freeze({
    status:async owner=>{calls.push('card-status');return auth.signedIn===true?{ok:true,statementFiles:1,receiptFiles:1,statementRows:12,receiptRows:10,pending:0,invalid:0,report:{unmatchedReceipts:2,unmatchedStatements:0}}:{ok:false,code:'SIGN_IN_REQUIRED'};},
    select:async role=>({ok:true,canceled:true}),compare:async()=>({ok:true}),clear:async()=>({ok:true}),
  }),
}));
contextBridge.exposeInMainWorld('__orbFixture',Object.freeze({
  wipes:()=>JSON.parse(JSON.stringify(wipes)),
  configure:value=>{
    if(value?.collect!==undefined)collect=value.collect?JSON.parse(JSON.stringify(value.collect)):null;
    if(value?.opsFail!==undefined)opsFail=value.opsFail===true;if(value?.ops!==undefined)ops=value.ops?JSON.parse(JSON.stringify(value.ops)):null;
    if(value?.canonEmpty===true){canonEmptyMode=true;canonDoc={...canonBlank(),version:1};canonHistory=[];}
    if(value?.holdSubscriptionRead) heldSubscriptionRead=new Promise(resolve=>{releaseSubscriptionRead=resolve;});
    if(value?.env)env={...env,...value.env};if(value?.assignment)assignment=value.assignment;if(value?.invite)inviteMode=value.invite;if(value?.subs!==undefined)subs=value.subs;if(value?.subsFail)subsFail=value.subsFail;if(value?.visits!==undefined)visits=value.visits;if(value?.backup!==undefined)backup=value.backup;if(value?.health!==undefined)health=value.health;if(value?.rsi!==undefined)rsi=value.rsi;if(value?.office!==undefined)office=value.office;if(value?.bizplan!==undefined)bizplan=value.bizplan;if(value?.inspect==='clean')inspectClean=true;if(value?.audit)auditWarn=value.audit==='warn';if(value?.site)stdSet({day:value.site,seen:true});configured();},
  // 피드백 · 문의의 다음 답들과 붙잡기. sends()는 보낸 값이다
  setFeedback:value=>{feedbackAnswers=Array.isArray(value?.answers)?value.answers:[];if(value?.hold){let release;const gate=new Promise(r=>{release=r;});feedbackHold={gate,release};}else{feedbackHold?.release();feedbackHold=null;}
    if(value?.capture!==undefined)feedbackCapture=value.capture;if(value?.shot!==undefined)feedbackShotAnswer=value.shot;
    if(value?.captureHold===true){let release;const gate=new Promise(r=>{release=r;});feedbackCaptureHold={gate,release};}},
  // 붙잡은 찍기를 그 답으로 놓는다(답이 없으면 찍지 못한 것)
  releaseFeedbackCapture:value=>{const hold=feedbackCaptureHold;feedbackCaptureHold=null;hold?.release(value&&typeof value==='object'?JSON.parse(JSON.stringify(value)):{ok:false,code:'CAPTURE'});return !!hold;},
  feedbackSends:()=>JSON.parse(JSON.stringify(feedbackSends)),
  feedbackShotsIn:()=>JSON.parse(JSON.stringify(feedbackShotsIn)),
  // 사업계획서 판을 바꾸고 본체처럼 바뀜을 알린다
  // 디자인실 판을 바꾸고(null이면 처음 판) 본체처럼 바뀜을 알린다. runtime 같은 일부만 덮을 수도 있다
  setDesign:value=>{design=value?{...designNow(),...value}:null;designTell();},
  setBizplan:value=>{bizplan=value||null;setTimeout(()=>{for(const fn of bizplanListeners){try{fn({type:'changed'});}catch{}}},0);},
  // 사무실의 판을 바꾸고 본체처럼 바뀜을 알린다. office()는 지금 판(짧은 꼴)이다
  setOffice:value=>{office=value||null;officeEmit();},
  // 자료 모으기 판을 바꾸고 본체처럼 사무실 바뀜을 알린다(실화면 점검이 나라를 기다리는 줄을 세울 때)
  setCollect:value=>{collect=value?JSON.parse(JSON.stringify(value)):null;officeEmit();},
  collect:()=>collect?JSON.parse(JSON.stringify(collect)):null,
  failOffice:code=>{officeFail=code||null;},
  holdOfficeMailReply:action=>{
    if(officeMailTestWait)throw new Error('A fixture reply is already held.');
    let release;
    const gate=new Promise(resolve=>{release=resolve;});
    officeMailTestWait={action,gate,release};
  },
  releaseOfficeMailReply:()=>{
    const hold=officeMailTestWait;
    officeMailTestWait=null;
    hold?.release();
  },
  office:()=>(office?JSON.parse(JSON.stringify(office)):null),
  // 내 계정의 합성 자료(지금 판)를 읽는다
  account:()=>JSON.parse(JSON.stringify(account)),
  restore:snapshot=>{auth=snapshot;release();emit();},
  // 다음 계정 확인을 붙잡아 둔다(다시 시도 뒤 확인 단계를 보려고). restore가 다시 풀어 준다
  holdAuth:()=>{restoring=new Promise(resolve=>{release=resolve;});},
  setAuth:snapshot=>{auth=snapshot;emit();},
  setAssignment:value=>{assignment=value;},
  // 다음 배정 조회를 붙잡아 둔다(조회 중에 사람이 초점을 옮기는 시험). releaseAssignment가 푼다
  holdAssignment:()=>{assignmentHold=new Promise(resolve=>{assignmentRelease=resolve;});},
  releaseAssignment:()=>{const r=assignmentRelease;assignmentHold=null;assignmentRelease=null;r?.();},
  // 「다시 읽기」(subs.check)의 답을 정한다. null이면 지금 자료를 새로 읽은 것처럼 돌려준다
  setCheckResult:value=>{checkResult=value||null;},
  setInvite:value=>{inviteMode=value;},
  releaseSubscriptionRead:()=>{heldSubscriptionRead=null;releaseSubscriptionRead?.();releaseSubscriptionRead=null;},
  setSubs:value=>{subs=value;emitSubs();},
  // 지금 구독 자료에 로그인 단계 하나를 얹어 알린다(계정 더하기의 단계를 흉내 낸다)
  setLogin:login=>{nextSubs(b=>{b.login=login||null;});emitSubs();},
  subs:()=>JSON.parse(JSON.stringify(subs)),
  // 점검실 · 사무실 원클릭: 사이트와 본체 점검을 아직 보기 전의 처음 판으로 되돌린다
  resetOneclick:()=>{stdSet({day:'busy'});inspectChecked=null;auditAt=null;},
  // 방문자 분석 요약의 답을 바꾼다(다음 읽기부터)
  setVisits:value=>{visits=value||null;},
  // 계정 건강 요약의 답을 바꾼다(다음 읽기부터)
  setHealth:value=>{health=value||null;},
  // 솔리오 백업의 답을 바꾼다(다음 읽기부터)
  setBackup:value=>{backup=value||null;},
  // 본체의 synk:solio-backup-changed 흉내(방 안 화면이 열리거나 닫힘). 덮개도 지금 room에 맞춘다
  backupChanged:value=>{backupCover();for(const fn of backupChanged){try{fn(value||{type:'changed'});}catch{}}},
  backupPlaced:()=>backupPlaced.map(v=>({...v})),
  // 「이 PC에 맞춘 것」 판의 답을 바꾼다(다음 읽기부터). null이면 견본이다
  setPc:value=>{pcSnap=value||null;},
  // 원클릭(11-23): 누름의 답을 바꾸려면 시험이 setBackupOneClick으로 함수 대신 답 하나를 준다
  setBackupOneClick:value=>{backupOneClick=value?()=>value:null;},
  // 설정 방: 업데이트 판을 바꿔 알리고, 데스크톱 설정 · 쓰던 글 되살리기 · 복사한 진단 정보를 읽는다
  setUpdate:value=>setUpdate(value||{}),
  // 다음 「지금 확인」을 확인 중에 붙잡아 둔다(바쁜 PC에서도 확인 중의 글을 본다). releaseUpdateCheck가 최신 판으로 끝낸다
  holdUpdateCheck:()=>{updateHeld=true;},
  releaseUpdateCheck:()=>{const done=updateDone;updateHeld=false;updateDone=null;done?.();},
  prefs:()=>({...prefs}),
  drafts:()=>({...drafts}),
  diag:()=>(diag?JSON.parse(JSON.stringify(diag)):null),
  calls:()=>[...calls],
  // 창 안의 PULSE 뷰 대역: 화면이 보낸 자리, 열림, 본체 알림 흉내
  pulsePlaced:()=>pulsePlaced.map(v=>({...v})),
  pulseOpen:()=>pulseOpen,
  pulseEvent:value=>{for(const fn of pulseEvents){try{fn(value);}catch{}}},
  setPulseOpen:value=>{pulseOpen=value===true;if(!pulseOpen)pulseCover(null);tellPulse();},
  tray:()=>JSON.parse(JSON.stringify(tray)),
  // 창 안의 Workspace 뷰 대역: 화면이 보낸 자리, 열림, 화면 공유 물음과 답, 트레이 줄 흉내
  workspacePlaced:()=>workspacePlaced.map(v=>({...v})),
  setWorkspaceOpen:value=>{workspaceOpen=value===true;if(!workspaceOpen)workspaceCover(null);tellWorkspace();},
  shareAsk:value=>{for(const fn of shareAsks){try{fn(value);}catch{}}},
  shareAnswers:()=>shareAnswers.map(v=>({...v})),
  desktopAction:value=>{for(const fn of desktopActions){try{fn(value);}catch{}}},
  // 창이 뒤로 갔다가 앞으로 나온 신호(본체의 synk:window-state-changed)
  windowState:value=>{for(const fn of windowStates){try{fn(value);}catch{}}},
}));
