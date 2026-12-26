'use strict';
const {app,BrowserWindow,WebContentsView,ipcMain,session,protocol,Menu,Tray,shell,dialog,safeStorage,screen,globalShortcut,clipboard,Notification:NativeNotification,systemPreferences,desktopCapturer}=require('electron');
const fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process');

// 아래 대형 기능 모듈은 실제로 부를 때 처음 require한다(기동 시 동기 로딩을 줄인다). 두 번째부터는 require.cache가 같은 모듈을 돌려준다
// The separately named, local QA package starts from its own entry (tools/solio-byok-qa-entry.cjs),
// so this normal entry carries no QA code and a packaged start still reads only runtime.json.
const createSolioByokApp=(...args)=>require('./solio-byok-app.cjs').createSolioByokApp(...args);
const createSolioByokProviders=(...args)=>require('./solio-byok-providers.cjs').createSolioByokProviders(...args),createSolioByokDesignProviders=(...args)=>require('./solio-byok-providers.cjs').createSolioByokDesignProviders(...args);

const {CLIENTS,DEV_URLS,PLATFORM_ENTRY,identity,sourceScope}=require('./catalog.cjs');
const {safeEntry,assertSender,trustedEntry,worldNotificationAllowed,moonMicAllowed,copyAllowed,preferences,allowedNavigation,externalDestination,contentSecurityPolicy,nativeContentSecurityPolicy}=require('./security.cjs');
const {createNoticeOpener,BIZINFO_SOURCES}=require('./notice-link.cjs');
const {createClientLifecycle}=require('./client-lifecycle.cjs');
const {resolveProgramRoot,ownsNativeNotifications}=require('./program-root.cjs');
const {loadDevelopmentReleases}=require('./local-releases.cjs');
const {createNativeContent}=require('./native-content.cjs');
const {createConnectionContent,connectionContentSecurityPolicy}=require('./connection-content.cjs');
const {createConnectionRecovery}=require('./connection-recovery.cjs');
const {configuration}=require('./auth-config.cjs');
const {resolveAuthConfigPath}=require('./auth-config-path.cjs');
const {createTokenStore}=require('./auth-store.cjs');
const {createAuthService,publicError}=require('./auth-service.cjs');
const {createSignInReturn,bringToFront}=require('./sign-in-return.cjs');
const {WORLD_ROUTE_NAMES}=require('./world-requests.cjs');
const {TRAIL_OPERATIONS}=require('./trail-requests.cjs');
const {suiteKey,suiteDevice,createSuiteStore,createSuitePublisher,createSuiteFollower}=require('./suite-session.cjs');
const {createCompanyRequests}=require('./company-requests.cjs');
const {createTeacherPreview}=require('./teacher-preview.cjs');
const {createMessengerTeacherService,bindMessengerTeacherIPC,sendMessengerTeacherAuth,messengerViewEntry}=require('./messenger-teacher.cjs');
const createProductPreviews=(...args)=>require('./product-preview.cjs').createProductPreviews(...args);
const {createPublicApps}=require('./public-apps.cjs');
const {createPortalNavigation}=require('./portal-navigation.cjs');
const {createDownloadHandler}=require('./downloads.cjs');
const {installDraftExitGuard,WORKSPACE_EXIT_TEXT}=require('./draft-exit.cjs');
const {createPlatformTray}=require('./platform-tray.cjs');
const {createTrayMemoryReclaimer}=require('./platform-tray-memory.cjs');
const {createDesktopPreferences,readStartHidden}=require('./desktop-preferences.cjs');
const {createCareNotifications,validPatch:validCareNotificationPatch}=require('./care-notifications.cjs');
const {shouldNotify:careReminderDue}=require('./care-notification-model.cjs');
const {createWindowPlacement}=require('./window-placement.cjs');
const {createDraftRecovery}=require('./draft-recovery.cjs');
const {createDraftRecoveryRequests}=require('./draft-recovery-ipc.cjs');
const copyDiagnostics=(...args)=>require('./diagnostics-clipboard.cjs').copyDiagnostics(...args);
const {createPulseApp,pulseInviteRefusal}=require('./pulse-app.cjs');
const createSpaceViewHost=(...args)=>require('./space-view.cjs').createSpaceViewHost(...args);
const {createWorkspaceApp,workspaceAccessToken,WORKSPACE_ENTRY}=require('./workspace-app.cjs');
const {createWorkspaceTeacher}=require('./workspace-teacher.cjs');
const {createCompanyEntryManager,createCompanyEntryPartitions,companyAnswerFromPulse,entryRefusal,bindingFromAuth}=require('./company-entry.cjs');
const {createCompanyEntryDestinations}=require('./company-entry-destinations.cjs');
const {createPlatformUpdater}=require('./platform-update.cjs');
const {createStartupUpdateGate,unseenFailureResolved}=require('./platform-startup-update.cjs');
const {createStartupUpdateWindow}=require('./platform-startup-window.cjs');
const {launchWindowsUpdate,writeHandoffNote,removeHandoffNote,launchCurtain,consumeArrivalNote,curtainEventName,windowHandle}=require('./platform-update-handoff.cjs');
const {createUpdateRecovery}=require('./platform-update-recovery.cjs');
const {yieldToUpdatingInstaller,writeShowRequest}=require('./platform-update-marker.cjs');
const createSiteVisits=(...args)=>require('./site-visits.cjs').createSiteVisits(...args);
const siteVisitsWithOutcomes=(...args)=>require('./site-visit-outcomes.cjs').siteVisitsWithOutcomes(...args);
const createSnsHealth=(...args)=>require('./sns-health.cjs').createSnsHealth(...args);
const createRsiHealth=(...args)=>require('./rsi-health.cjs').createRsiHealth(...args);
const rsiSameLoginCall=(...args)=>require('./rsi-health.cjs').sameLoginCall(...args);
const createSolioBackup=(...args)=>require('./solio-backup.cjs').createSolioBackup(...args);
// 업무 백업 한 몸(11-26, experiences/solo-backup-rust/SOLIO_ONE_CLIENT.md): 방 안의 엔진 화면 자리, synk-solio: 주소, 원격 디버깅 거절
const createWorkbackupDoor=(...args)=>require('./workbackup-view.cjs').createWorkbackupDoor(...args);
// 솔리오 「워크플로우」(12-02): tools/workflow-board/ 계기판을 방 안의 격리된 자리에 연다(workflow-board.cjs · workflow-board-view.cjs)
const createWorkflowBoard=(...args)=>require('./workflow-board.cjs').createWorkflowBoard(...args);
const createWorkflowBoardDoor=(...args)=>require('./workflow-board-view.cjs').createWorkflowBoardDoor(...args);
const {solioTopic,solioQuote,debugSwitch,SOLIO_SCHEME}=require('./solio-launch.cjs');
const createPcProfile=(...args)=>require('./pc-profile.cjs').createPcProfile(...args);
const {createMacApplicationLocationGate}=require('./mac-application-location.cjs');
const createAiSubscriptions=(...args)=>require('./ai-subscriptions.cjs').createAiSubscriptions(...args);
const createCardReconciliation=(...args)=>require('./card-reconciliation-service.cjs').createCardReconciliation(...args);
const createEstimateWindow=(...args)=>require('./estimate-window.cjs').createEstimateWindow(...args);
const createCalmWindow=(...args)=>require('./calm-window.cjs').createCalmWindow(...args);
const {createLocalServerGate}=require('./local-server-owner.cjs');
const createOffice=(...args)=>require('./office.cjs').createOffice(...args);
const loadOfficeModel=(...args)=>require('./office.cjs').loadOfficeModel(...args);
const officeTasksEnabled=(...args)=>require('./office-task-runtime.cjs').enabled(...args),createTaskRuntime=(...args)=>require('./office-task-runtime.cjs').createTaskRuntime(...args);
const createMarketDemandReader=(...args)=>require('./office-market-demand-reader.cjs').createMarketDemandReader(...args);
const createSolioBizplan=(...args)=>require('./solio-bizplan.cjs').createSolioBizplan(...args);
const createSolioFeedback=(...args)=>require('./solio-feedback.cjs').createSolioFeedback(...args);
const createSolioBooks=(...args)=>require('./solio-books.cjs').createSolioBooks(...args);
const createDesignCatalog=(...args)=>require('./solio-design-catalog.cjs').createDesignCatalog(...args);
const createSolioCommunity=(...args)=>require('./solio-community.cjs').createSolioCommunity(...args);
const createSolioCommunityDiagnose=(...args)=>require('./solio-community-diagnose.cjs').createSolioCommunityDiagnose(...args);
const quoteMailto=(...args)=>require('./quote-mailto.cjs').quoteMailto(...args);
const createChatGPTConnection=(...args)=>require('./chatgpt-connection.cjs').createChatGPTConnection(...args);
// 합류 틀(솔리오 통합 합류 설계 5절): 쓰기 확인, 수명주기 버스, 등록부, 작업 표, 곁창 공장, 종료 차례, 삭제 고리
const writeGuard=require('./write-guard.cjs');
const {createLifecycle}=require('./lifecycle.cjs');
const {createRegistry}=require('./registry.cjs');
const {createWorkTable}=require('./work-table.cjs');
const {createCompanionFactory}=require('./companion-window.cjs');
const {createQuitSequence}=require('./quit-sequence.cjs');
const {handWiredScope}=require('./hand-wired-scopes.cjs');
app.enableSandbox();
// workbackup-ui는 백업 방 안 엔진 화면의 파일이다. 처리기는 그 자리의 세션(persist:workbackup-ui)에만 단다(workbackup-view.cjs, 2.2 F12)
// workflow-board-ui는 워크플로우 방 안 계기판의 파일이다. 처리기는 그 자리의 세션(persist:workflow-board)에만 단다(workflow-board-view.cjs)
protocol.registerSchemesAsPrivileged([{scheme:'synk-desktop',privileges:{standard:true,secure:true,supportFetchAPI:true}},{scheme:'workbackup-ui',privileges:{standard:true,secure:true}},{scheme:'workflow-board-ui',privileges:{standard:true,secure:true}},{scheme:'synk-companion',privileges:{standard:true,secure:true}}]);
const packaged=app.isPackaged;
let runtime,developmentAuthConfigPath;
if(packaged)runtime=JSON.parse(fs.readFileSync(path.join(app.getAppPath(),'runtime.json'),'utf8'));
else {
  if(!process.argv.includes('--synk-dev'))throw Error('Development launch requires --synk-dev');
  const clientId=process.argv.find(a=>a.startsWith('--client='))?.slice(9)||'platform';
  runtime={clientId,mode:'development',entry:DEV_URLS[clientId],releases:[]};
  if(clientId==='platform')runtime.releases=loadDevelopmentReleases({root:path.resolve(__dirname,'..'),platform:process.platform,arch:process.arch});
  developmentAuthConfigPath=resolveAuthConfigPath();
  if(developmentAuthConfigPath)runtime.auth=JSON.parse(fs.readFileSync(path.resolve(developmentAuthConfigPath),'utf8'));
}
if(!Object.hasOwn(CLIENTS,runtime.clientId)||!['development','release'].includes(runtime.mode)||!safeEntry(runtime.entry,runtime.mode,runtime)||(runtime.clientId==='platform'&&runtime.entry!==PLATFORM_ENTRY)||(runtime.clientId!=='platform'&&runtime.entry===PLATFORM_ENTRY))throw Error('Invalid desktop runtime configuration');
// 포장된 platform 판은 원격 디버깅 · Node 검사기 스위치로 켜지면 아무것도 만들지 않고 끝난다. PC 앱 실행 파일로 백업 방의 엔진 화면을 몰고 가
// 호스트의 바꾸는 메서드에 닿지 못하게 한다(SOLIO_ONE_CLIENT.md 2.3). 퓨즈(RunAsNode · NODE_OPTIONS · --inspect)는 tools/package.cjs가 끈다
if(packaged&&runtime.clientId==='platform'&&debugSwitch(process.argv,app.commandLine?name=>app.commandLine.hasSwitch(name):undefined))process.exit(1);
const smoke=runtime.mode==='development'&&process.argv.includes('--synk-smoke');
const current=identity(runtime.clientId,runtime.mode,{packaged}),entry=messengerViewEntry(runtime.entry,runtime.clientId,process.argv);
const localServer=createLocalServerGate({entry:runtime.entry});
const publicApps=createPublicApps({clientId:runtime.clientId,mode:runtime.mode,openExternal:url=>shell.openExternal(url),accountStatus:()=>accountStatus()});
// The entry portal's visit purpose (SHIFT) opens one fixed public page by ID; no URL comes from the window.
const portalNavigation=createPortalNavigation({clientId:runtime.clientId,smoke,openExternal:url=>shell.openExternal(url)});
// 모은 공고의 원문은 창의 링크로 열리지 않는다(externalDestination은 SYNK 주소만 연다). 본체가 기록에서 꺼낸 공고 주소만
// 출처 목록의 도메인인지 다시 보고 이 길로 기본 브라우저에 넘긴다(notice-link.cjs, 공고 보관함 · 기회 판 · 공모전 조사관)
const noticeOpener=createNoticeOpener({openExternal:url=>shell.openExternal(url)});
const teacherPreview=createTeacherPreview({packaged,mode:runtime.mode,clientId:runtime.clientId,executable:process.execPath,appRoot:app.getAppPath(),spawn,authConfigPath:developmentAuthConfigPath});
const smokeArtifacts=smoke?(packaged?path.join(app.getPath('temp'),'SYNK Desktop Smoke',current.sessionScope):path.join(__dirname,'..','artifacts')):null;
const authConfig=configuration(runtime.mode==='development'&&!runtime.auth?.clients?.[runtime.clientId]?null:runtime.auth,runtime.clientId,runtime.mode);
const teacherAuthConfig=runtime.clientId==='messenger'?configuration(runtime.auth?.clients?.teacher?runtime.auth:null,'teacher',runtime.mode):null;
// Decide before any support probe, including the automatic care reminder check.
const nativeNotifications=ownsNativeNotifications({
  platform:process.platform,packaged,smoke:smoke||process.argv.includes('--synk-smoke'),
  executable:process.execPath,executableName:current.executableName,env:process.env,getHome:()=>app.getPath('home')
});
const Notification=nativeNotifications?NativeNotification:Object.freeze({isSupported:()=>false});
app.setName(current.productName);
// 소스 실행은 current가 '.source' 범위라 이 폴더(그리고 이 폴더로 잡는 단일 실행 잠금)와 작업 표시줄 ID가 설치된 Preview와 갈린다(catalog.cjs sourceScope).
app.setPath('userData',path.join(app.getPath('appData'),'SYNK Desktop',current.sessionScope+(smoke?'.smoke':'')));
app.setPath('sessionData',path.join(app.getPath('userData'),'Session'));
if(process.platform==='win32')app.setAppUserModelId(current.appId);
let window,platformTray,trayMemory,desktopPreferences,careNotifications,windowPlacement,draftRecovery,draftRecoveryRequests,pulseApp,pulseView,workspaceApp,workspaceView,platformUpdate,protocolRegistered=false,auth,installations,connectionRecovery,suiteFollower,teacherService,unbindTeacher,pendingTeachingView=false;
// Workspace 로그인 금고와 Suite 따라가기. will-quit이 정리하므로 단일 실행 잠금(app.requestSingleInstanceLock)보다 위에 선언한다.
// 이미 켜진 앱을 한 번 더 켜면 그 실행은 모듈을 읽는 도중 app.quit()으로 끝나고, 창이 없어 Electron이 will-quit을 바로 부른다(0.5.5 설치본, 사무실 세션 11-22 보고)
let workspaceAuth=null,workspaceFollower=null,workspaceTeacher=null;
// 켜짐부터 열림까지(1-가 구현 설계 2절). orbBoot는 구가 드러나기 시작한 시각과 움직임 종류다. 본체가 정해 시작 창과 앱 창에 같은 값을 준다.
// startupHandoff는 시작 창에서 앱 창으로 겹쳐 넘기는 동안의 상태, unseenFailure는 숨은 채 시작한 길에서 아직 보이지 않은 실패다.
let orbBoot=null,startupHandoff=null,unseenFailure=null;
// 앱에서 설치기로 넘길 때(2절 가림막, 6절 쪽지): curtain은 띄운 가림막의 손잡이, handoffCover는 앱 창 위에 덮어 띄운 업데이트 장면이다.
// arrivalShow는 업데이트 뒤 새 앱이 도착 쪽지에서 받은 보이는 상태(behind, minimized, hidden)다
// arrivalBoot는 도착 쪽지의 마지막 장이다. 시작 관문이 드러남 값을 비우므로 따로 두었다가 시작 창을 띄울 때 넘긴다
// handoffGen은 넘김을 거둘 때마다 는다. 기다림 뒤에 그 넘김이 아직 살아 있는지 본다
// quietQuit는 조용한 업데이트로 끝나는 중이라는 뜻이다(트레이가 끝낼 때 숨은 창을 보이지 않는다)
let curtain=null,handoffCover=null,arrivalShow=null,arrivalBoot=null,handoffGen=0,quietQuit=false,draftAskSeq=0;
// handoffVisibility는 넘김 쪽지에 적은 보이는 상태다. 넘김이 실패하면 창을 이 상태로 되돌린다(0.4.96 검수 F2)
// autostartHidden은 로그인 때 켜진 실행의 숨은 시작을 한 번만 쓰려고 둔다. 첫 창을 다룬 뒤나 사람이 창을 부르면 비운다(0.4.96 검수 D5)
// placementControl은 앱 창의 자리 기억이다. 다른 창 뒤로 보일 때 최대화를 미루는 데 쓴다(0.4.96 검수 C3)
let handoffVisibility=null,autostartHidden=process.argv.includes('--synk-autostart'),placementControl=null;
// 시작 창이 그리는 업데이트 뒤의 첫 장면 길이(renderer/startup-update.mjs의 ARRIVE_SCENE_MS). 이 시간이 지난 뒤 앱 창으로 넘긴다
const ARRIVE_SCENE_MS=4130;
// 창 포커스마다 설치된 앱 목록(실행 파일 · app.asar 해시)을 다시 읽지 않도록 최소 10초 간격을 둔다. 연결 복구는 매 포커스마다 그대로 돈다
const FOCUS_CLIENTS_COOLDOWN_MS=10000;
let lastFocusClientsCheckAt=0;
let waitingForFirstWindow=false,openBeforeStartupGate=false;
let startupGate,startupWindow,updateRecovery,suiteStore,suitePublisher,suiteDeviceId=null,pendingDesktopAction,mainInitialized=false,mainWindowReady=false,quittingRequested=false;
let companyEntry,companyPartitions,companyDestinations;
let estimateWindow,calmWindow,cardReconciliation,cardContents;
let startupAllowed=runtime.clientId!=='platform'||!packaged||smoke;
let appLocationReady=process.platform!=='darwin'||!packaged||smoke;
const appLocation=createMacApplicationLocationGate({app,dialog,platform:process.platform,packaged,smoke,productName:current.productName});
const suiteBindingKey=authConfig?suiteKey(authConfig,runtime.mode):null;
// Workspace 로그인의 Suite 따라가기를 500ms 틈 없이 지금 플랫폼 기록에 묶는다. 묶지 않으면 계정을 바꾼 직후 새 계정의 뷰가 앞 계정의 로그인 상태와 계정 정보를 받는다(4단계 설계 검토 R2).
// 따라가기를 아직 만들지 않았거나 닫은 뒤에 불려도 다음 따라가기가 다시 본다
function followWorkspaceNow(){try{void workspaceFollower?.refresh();}catch{}}
// auth 상태가 들어오는 자리는 여기 하나다. 상태를 수명주기 버스(lifecycle.cjs)에 넣기만 하고, 할 일의 차례와 synk:auth-changed 알림은 버스가 맡는다.
// 로그인 처리기 안에서 불려도 버스와 거기서 만든 서비스가 그 호출의 쓰기 맥락을 물려받지 않게 맥락 밖에서 돈다
function publishAuthState(state){writeGuard.outside(()=>lifecycle.publish(state));}
// 버스 5번: 손 배선 서비스를 새 계정으로 바꾼다. 앞 줄의 함수는 계정 자료를 여닫으므로 같은 열쇠 안에서 계정이 빈 상태(확인 중, 다시 시도할 오류)에서는 부르지 않고,
// 끝 줄의 둘(로그인 다시 시도 예약, 트레이 앱 줄)은 모든 상태에서 부른다. 새 함수를 넣으면 tests/hand-wired-auth.json에 어느 쪽인지 적는다
function applyHandWiredAuth(state,{accountData}){
  if(accountData){cardReconciliation?.sync();chatgptConnection?.accountChanged();careNotifications?.syncAccount();pulseApp?.syncContext(state);followWorkspaceNow();workspaceApp?.syncContext(state);syncCompanyEntry();estimateWindow?.sync();billingAssistant?.accountChanged();scheduleRevenueCheck();officeService?.accountChanged(officeLoginOf(state));officeEmployeeTasks?.accountChanged(officeLoginOf(state));ideaOffice?.loginChanged();solioHostsAccountChanged(state);solioBizplanService?.accountChanged(officeLoginOf(state));solioDesignAccountChanged(state);solioBackupSweep();pcProfileWarm();workflowBoardSweep();}
  scheduleHiddenAuthRetry(state);void syncTrayApps();
}
const workTable=createWorkTable({readKey:()=>lifecycle.live()});
// 종료 차례: before-quit은 표시만 하고, 창과 초안 보호가 종료를 받아들인 뒤의 첫 will-quit에서 정리를 한 번 돌린다(quit-sequence.cjs)
const quitSequence=createQuitSequence({quit:()=>app.quit(),steps:()=>quitSteps()});
const companions=createCompanionFactory({BrowserWindow,session,shell,liveKey:()=>lifecycle.live(),writeGuard,workTable,preloadFor:key=>path.join(__dirname,'preload','companion-'+key+'.generated.cjs'),accepting:()=>quitSequence.accepting()});
// 등록부(registry.cjs). fallback은 같은 이름의 명세가 생길 때까지만 쓰는 대체 제공자다. 일감 제공자는 7단계 전까지 회사 칸만 받고, 여는 경로가 생기기 전에는 아무도 부르지 않는다
const registry=createRegistry({manifests:runtime.clientId==='platform'?require('./products/index.cjs'):[],writeGuard,workTable,motif:()=>solioMotif(),switching:()=>lifecycle.switching(),handChannels:Object.entries(require('./channel-owners.json').channels).filter(([,owner])=>owner==='hand').map(([channel])=>channel),
  host:{userData:app.getPath('userData'),accountStatus:()=>accountStatus(),liveKey:()=>lifecycle.live(),platform:()=>runtime.clientId==='platform'&&!smoke,checkSender:event=>assertSender(event,window,entry,runtime.clientId),send:(channel,value,key)=>sendDesktop(channel,value,key),accepting:()=>quitSequence.accepting()},
  // 솔리오 표준(standard/host.cjs)이 쓰는 바깥 것. 카드가 부르는 일은 모두 여기로 나간다
  fallback:{'std-host':{env:()=>({version:app.getVersion(),platform:process.platform,packaged}),online:()=>require('electron').net.isOnline(),open:url=>shell.openExternal(url),
      owner:member=>require('./oneclick-inspector.cjs').viewerAllowed(oneclickViewersFile(),{synk_user_id:member}),round:cause=>stdRound(cause)},
    'solio-chief':{solioChiefSchemaTurn:input=>solioChiefSchemaTurn(input),solioChiefDepts:(account,compartment)=>solioChiefDepts(account,compartment)},
    tasks:{'add-from-relay':async({account,compartmentId,input})=>compartmentId!=='company'?{ok:false,code:'COMPARTMENT_FORBIDDEN'}:officeTasks()?.submit(account,input)??{ok:false,code:'NOT_AVAILABLE'}}}});
// 쓰기 확인이 보는 저장 뿌리 표와 지금 계정 열쇠. 플랫폼 앱이 아니면 회원 자료 뿌리가 없어 걸지 않는다
if(runtime.clientId==='platform'&&!smoke)writeGuard.configure({classifyPath:require('./storage-roots.cjs').classifyPath(app.getPath('userData'),()=>wipeSeeds()),currentKey:()=>lifecycle.live(),blockedProduct:product=>wipeBlocked.has(product)||registry.isDisabled(product)});
const lifecycle=createLifecycle({readAuth:()=>accountStatus(),readRenewing:()=>renewingAccount(),handWired:applyHandWiredAuth,deliver:deliverDesktop,registry,workTable,companions});
// 설치 생명주기는 창 밖에서 만든다. 숨은 시작의 트레이 메뉴도 설치 여부를 본다(PC 0.5.0 설계 1.5)
function ensureInstallations(){
  if(installations)return installations;
  const programRoot=resolveProgramRoot({platform:process.platform,env:process.env,getHome:()=>app.getPath('home')});
  installations=createClientLifecycle({clientId:runtime.clientId,mode:runtime.mode,platform:process.platform,arch:process.arch,programRoot,packageRoot:packaged?path.join(process.resourcesPath,'clients'):path.join(app.getAppPath(),'dist'),cacheRoot:path.join(app.getPath('userData'),'Installers'),releases:runtime.releases||[],spawn,openPath:file=>shell.openPath(file),onChange:async()=>{
    scheduleTrayApps();
    // 창이 없으면 모든 앱의 실행 파일과 asar를 해시하는 getClients를 부르지 않는다(설계 검토 D4)
    if(!window||window.isDestroyed())return;
    try{const state=await installations.getClients();sendDesktop('synk:clients-changed',state);sendDesktop('synk:client-progress',state);}catch{}
  }});
  return installations;
}
// 트레이 메뉴의 앱 줄(PC 0.5.0 설계 1.3). 본체가 화면에 주는 로그인 값(accountStatus)으로 권한을 보고, 설치는 해시 없는 확인으로 본다.
// 화면이 보내던 목록과 그 기억은 쓰지 않는다. 누르면 본체가 바로 실행하고, 못 하면 Platform 창을 연다
const TRAY_APP='messenger';
let trayAppsSeq=0,trayAppsTimer=null,trayAppsTick=null;
function trayAppAllowed(id=TRAY_APP){const state=accountStatus();return id===TRAY_APP&&state?.signedIn===true&&state.library?.status==='ready'&&Array.isArray(state.library.appIds)&&state.library.appIds.includes(id);}
async function syncTrayApps(){
  if(!platformTray?.isActive())return;
  const seq=++trayAppsSeq;
  // 로그아웃이나 권한 없음은 설치 확인을 기다리지 않고 바로 뺀다(설계 검토 D6)
  if(quittingRequested||!trayAppAllowed()){platformTray.setApps([]);return;}
  // 줄은 창 안의 Workspace를 열므로 따로 설치한 앱이 없어도 배정된 회원에게 보인다(4단계 구현 설계 3.5, GPT 엔진 검수 GA6)
  if(seq!==trayAppsSeq||!platformTray?.isActive())return;
  platformTray.setApps(!quittingRequested&&trayAppAllowed()?[TRAY_APP]:[]);
}
// 설치 파일 준비의 진행처럼 몰려 오는 알림은 0.3초 묶어 한 번 본다
function scheduleTrayApps(){if(!platformTray?.isActive())return;clearTimeout(trayAppsTimer);trayAppsTimer=setTimeout(()=>{trayAppsTimer=null;void syncTrayApps();},300);trayAppsTimer.unref?.();}
// 트레이의 Workspace 줄은 따로 설치한 앱을 실행하지 않는다. 플랫폼 창을 부르고 화면이 창 안의 Workspace를 연다(4단계 구현 설계 3.5).
// 줄은 Workspace가 배정된 회원에게 보인다. 따로 설치하는 Workspace 앱은 11-23에 거뒀다(14절). 권한이 없어졌으면 창만 연다
async function launchFromTray(id){
  if(quittingRequested)return;
  if(!trayAppAllowed(id)){requestPlatformWindow();return;}
  requestPlatformWindow({type:'open-space',space:'workspace'});
}
// 창이 없는 동안 로그인 복원이 다시 시도할 수 있는 실패로 멈추면 본체가 다시 잇는다. 5초에서 두 배씩 5분까지 늘린다.
// Windows 로그인 직후 망이 붙기 전에 숨은 채 켜지는 길이다. 창이 생기면 화면이 「다시 불러오기」를 맡는다(설계 검토 D1)
let hiddenAuthRetry=null,hiddenAuthDelay=5000,hiddenAuthLoading=false;
function scheduleHiddenAuthRetry(state){
  const waiting=!!auth&&runtime.clientId==='platform'&&(!window||window.isDestroyed())&&!quittingRequested&&state?.status==='error'&&state.error?.retryable===true;
  // 대기 시간은 로그인이 끝난 때(성공이나 다시 시도할 수 없는 끝)에만 처음으로 돌린다. 복원 중의 중간 상태(restoring)는 지나가는 값이다(GPT 검수 GA3)
  const settled=state?.signedIn===true||!['restoring','signing-in','signing-out','error'].includes(state?.status);
  if(!waiting){if(hiddenAuthRetry){clearTimeout(hiddenAuthRetry);hiddenAuthRetry=null;}if(settled)hiddenAuthDelay=5000;return;}
  // 다시 읽는 중이면 예약하지 않는다. 읽기가 시작하며 내는 error 상태로 두 번째 읽기가 겹쳤다. 끝난 뒤 그때의 상태로 한 번만 다시 본다(GPT 검수 GA1)
  if(hiddenAuthRetry||hiddenAuthLoading)return;
  const delay=hiddenAuthDelay;hiddenAuthDelay=Math.min(hiddenAuthDelay*2,300000);
  hiddenAuthRetry=setTimeout(()=>{
    hiddenAuthRetry=null;
    if(quittingRequested||window&&!window.isDestroyed())return;
    hiddenAuthLoading=true;
    void Promise.resolve().then(()=>requireSuite(()=>auth.accountRequest('load',{}))).catch(()=>{}).finally(()=>{hiddenAuthLoading=false;scheduleHiddenAuthRetry(accountStatus());});
  },delay);
  hiddenAuthRetry.unref?.();
}
// The suite can mask a verified sign-in (suite-session.cjs project). Only a verified sign-in carries the entry
// portal's visit-purpose state (auth-service.cjs), so a masked one never shows the question pending.
function projectAuth(state){const value=suitePublisher?suitePublisher.project(state):state;return value?.onboarding&&value.signedIn!==true?{...value,onboarding:null}:value;}
// 메인 창으로 가는 알림. 버스가 도는 동안 온 것은 그 상태의 synk:auth-changed 뒤에 나간다. key는 그 일을 시작할 때의 계정 열쇠이고, 지금 열쇠와 다르면 버린다(치프 실행, 숏폼 렌더)
function sendDesktop(channel,value,key=null){lifecycle.send(channel,value,key);}
function deliverDesktop(channel,value){if(window&&!window.isDestroyed()&&trustedEntry(window.webContents.getURL(),entry,runtime.clientId))window.webContents.send(channel,value);}
function desktopSnapshot(){const result=desktopPreferences?.snapshot()||{ok:false,code:'LAUNCHER_ONLY'};return {...result,capabilities:{...result.capabilities,tray:!!platformTray?.isActive(),encryptedDrafts:!!draftRecovery?.available()}};}
let careConfiguration=Promise.resolve();
function configureCareNotifications(patch){
  const expected=accountStatus();
  const sameAccount=()=>{const current=accountStatus();return expected?.signedIn===true&&current?.signedIn===true&&expected.account?.synk_user_id===current.account?.synk_user_id&&expected.sessionGeneration===current.sessionGeneration;};
  const operation=careConfiguration.then(async()=>{
    if(runtime.clientId!=='platform'||smoke)return {ok:false,code:'LAUNCHER_ONLY'};
    if(!validCareNotificationPatch(patch))return {ok:false,code:'INVALID_REQUEST'};
    if(!sameAccount())return {ok:false,code:'AUTH_CHANGED'};
    // A source run has no login item (desktop-preferences.cjs), so Care keeps only the tray there.
    let previous,loginItem=false;
    if(patch.enabled===true){const status=await careNotifications.status();if(!sameAccount())return {ok:false,code:'AUTH_CHANGED'};if(!status.available||!status.signedIn)return {ok:false,code:'AUTH_REQUIRED'};const settings=desktopPreferences.snapshot();previous=settings.preferences;loginItem=settings.capabilities.launchAtLogin===true;const result=desktopPreferences.update({closeToTray:true,...(loginItem&&!previous.launchAtLogin?{launchAtLogin:true,startHidden:true}:{})});if(!result.ok)return result;}
    const result=sameAccount()?await careNotifications.configure(patch):{ok:false,code:'AUTH_CHANGED'};
    if(!result.ok&&previous)desktopPreferences.update({closeToTray:previous.closeToTray,...(loginItem?{launchAtLogin:previous.launchAtLogin}:{}),startHidden:previous.startHidden});
    return result;
  });careConfiguration=operation.catch(()=>{});return operation;
}
async function openAccountSignUp(){
  if(runtime.clientId!=='platform'||smoke)return {ok:false,code:'LAUNCHER_ONLY'};
  const state=accountStatus();
  if(!state||state.signedIn||state.status==='signed-in'||['restoring','signing-in','signing-out'].includes(state.status))return {ok:false,code:'AUTH_SIGNUP_UNAVAILABLE'};
  try{await shell.openExternal('https://synk.im/id/?view=signup');return {ok:true};}
  catch{return {ok:false,code:'AUTH_SIGNUP_OPEN_FAILED'};}
}
// Password and login e-mail change in the browser's SYNK ID (「로그인과 보안」); this app never takes a password.
// The renderer may name one line to open (password · email · google); anything else opens the card's top.
const SECURITY_SECTIONS=new Set(['password','email','google']);
async function openAccountSecurity(section){
  if(runtime.clientId!=='platform'||smoke)return {ok:false,code:'LAUNCHER_ONLY'};
  if(!accountStatus()?.signedIn)return {ok:false,code:'AUTH_REQUIRED'};
  try{await shell.openExternal('https://synk.im/id/?view=security'+(SECURITY_SECTIONS.has(section)?'&focus='+section:''));return {ok:true};}
  catch{return {ok:false,code:'AUTH_SECURITY_OPEN_FAILED'};}
}
// 「비밀번호를 잊었어요」 before signing in: the browser's SYNK ID opens straight on the reset-mail step (?view=recover).
async function openAccountRecover(){
  if(runtime.clientId!=='platform'||smoke)return {ok:false,code:'LAUNCHER_ONLY'};
  const state=accountStatus();
  if(!state||state.signedIn||['restoring','signing-in','signing-out'].includes(state.status))return {ok:false,code:'AUTH_RECOVER_UNAVAILABLE'};
  try{await shell.openExternal('https://synk.im/id/?view=recover');return {ok:true};}
  catch{return {ok:false,code:'AUTH_RECOVER_OPEN_FAILED'};}
}
async function signOutAccount(){
  const owner=accountStatus()?.account?.synk_user_id;
  if(suitePublisher&&!suitePublisher.signOut())return {ok:false,status:accountStatus(),error:{code:'SUITE_UNAVAILABLE',message:'로그인 기록을 지우지 못해 로그아웃을 마치지 못했어요. 다시 해 주세요.'}};
  const result=await auth.signOut();
  // Authentication has its own confirmed result. An encrypted draft cleanup
  // failure must not discard its server flags or become an auth failure.
  try{if(owner)await draftRecovery?.clearAccount(owner);}
  catch{await lifecycle.settled();return {...result,draftRecoveryCleanup:{ok:false,code:'DRAFT_STORAGE_FAILED'}};}
  await lifecycle.settled();
  return result;
}
function sendTeachingView(){if(pendingTeachingView&&runtime.clientId==='messenger'&&window&&!window.isDestroyed()&&trustedEntry(window.webContents.getURL(),entry,runtime.clientId)){sendDesktop('synk:open-view','teaching');pendingTeachingView=false;}}
const accountStatus=()=>projectAuth(suitePublisher?auth.status():auth?.status());
// A same-account token renewal keeps PULSE's window and drafts (pulse-app.cjs). Only auth knows it, and it reaches no
// renderer. While the suite masks the sign-in there is no renewal to keep, as before.
const renewingAccount=()=>suitePublisher&&!suitePublisher.available()?null:auth?.renewingAccountId?.()??null;
// The UUID auth issued for its current epoch (auth-service.cjs accountGeneration). PULSE binds every invite hand-off
// to it, so a request a renderer made for another account or epoch is never applied to this one. Masked like the renewal.
const pulseAccountGeneration=()=>suitePublisher&&!suitePublisher.available()?null:auth?.accountGeneration?.()??null;
function estimateBinding(){
  const state=accountStatus(),generation=pulseAccountGeneration();
  return state?.signedIn===true&&state.account?.synk_user_id&&generation ? {owner:state.account.synk_user_id,generation} : null;
}
function cardRequest(action,owner,role,isCurrent){
  if(runtime.clientId!=='platform'||smoke||entry!==PLATFORM_ENTRY)return {ok:false,code:'LAUNCHER_ONLY'};
  if(cardContents!==window.webContents){cardReconciliation?.discard();cardContents=window.webContents;}
  cardReconciliation??=createCardReconciliation({
    getBinding:estimateBinding,
    getRenewingBinding:()=>({owner:renewingAccount(),generation:pulseAccountGeneration()}),
    pick:kind=>dialog.showOpenDialog(window,{
      properties:['openFile','multiSelections'],
      title:kind==='statement'?'카드 명세 선택':'업체 영수증 선택',
      filters:[kind==='statement'?{name:'카드 명세',extensions:['csv','xlsx']}:{name:'업체 영수증',extensions:['csv']}]
    })
  });
  return cardReconciliation.request(action,owner,role,isCurrent);
}
function openEstimate(){
  if(runtime.clientId!=='platform'||smoke||!estimateBinding())return {ok:false,code:'SIGN_IN_REQUIRED'};
  return ensureEstimate().open();
}
function ensureEstimate(){
  return estimateWindow ||= createEstimateWindow({BrowserWindow,ipcMain,session,safeStorage,shell,userData:app.getPath('userData'),getParent:()=>window,getBinding:estimateBinding,
    // 새 문의를 다 훑었으면 「오늘」이 다시 읽게 한다
    onMail:()=>sendDesktop('synk:solio-ops-changed',{}),
    onToday:card=>requestPlatformWindow({type:'open-reply',card}),
    onOwnCopy:text=>{void copyCatch.own(text);},
    deviceEnabled:runtime.clientId==='platform'&&!smoke,
    atLogin:()=>desktopPreferences?.snapshot()?.preferences?.launchAtLogin===true,
    getRenewingBinding:()=>({owner:renewingAccount(),generation:pulseAccountGeneration()}),
    protectedRun:async work=>{
      await lifecycle.settled();
      return handWiredCall('synk:open-estimate',[],work,'estimate-resume');
    },
    canNotify:()=>Notification.isSupported(),
    notify:({title,body})=>{
      if(!estimateBinding()||!Notification.isSupported()||!quitSequence.accepting())return false;
      // 보고 계신 화면에는 카드가 바로 서므로 따로 알리지 않는다
      if(window&&!window.isDestroyed()&&window.isFocused())return;
      const note=new Notification({title,body,silent:true});
      note.on('click',()=>{if(quitSequence.accepting())requestPlatformWindow();});
      note.show();
    },
    chooseFile:async(title,name)=>{
      const pick=await dialog.showOpenDialog(window,{title,properties:['openFile'],filters:[{name,extensions:['json']}]});
      return !pick.canceled&&pick.filePaths.length===1?pick.filePaths[0]:null;
    },
    readPlan:scheduled=>handWiredCall('synk:solio-canon-snapshot',[],()=>solioCanon().snapshot(),scheduled===true?'estimate-resume':undefined),
    readHours:scheduled=>handWiredCall('synk:open-estimate',[],()=>shopHours().snapshot(),scheduled===true?'estimate-resume':undefined),
    saveHours:saveShopHours});
}
// SYNK Calm 전용 창(calm-window.cjs): 계정 없이 공개 주소 하나만 여는 플랫폼 창의 곁창이다. 로그인과 상관없이 연다.
function openCalm(){
  if(runtime.clientId!=='platform'||smoke)return {ok:false,code:'CALM_UNAVAILABLE'};
  calmWindow ||= createCalmWindow({BrowserWindow,session,shell,preferences});
  return calmWindow.open();
}
// The company entry (company-entry.cjs, company-entry-destinations.cjs) binds every hand-off and lookup to main's own
// account: auth's UUID generation and numeric epoch (the generation masked like PULSE's while the suite hides the
// sign-in), the SYNK ID auth verified, and whether that sign-in is settled (company-entry.cjs bindingFromAuth). A
// renewal, a platform binding still being checked (auth reports it as restoring), a failure or a masked sign-in reads
// as restoring or error, so nothing is handed over or looked up for it. No renderer value takes part.
function companyBinding(){return bindingFromAuth(accountStatus(),pulseAccountGeneration());}
// An account change ends a company hand-off of another account or generation, drops a lookup in flight for another
// account, and removes the company windows and in-memory storage of earlier generations.
function syncCompanyEntry(){companyEntry?.syncAccount();companyDestinations?.syncAccount();companyPartitions?.sync();}
const requireSuite=operation=>suitePublisher&&!suitePublisher.refresh()?Promise.resolve({ok:false,code:'SUITE_UNAVAILABLE'}):operation();
const productPreviews=createProductPreviews({packaged,mode:runtime.mode,clientId:runtime.clientId,executable:process.execPath,appRoot:app.getAppPath(),spawn,authConfigPath:developmentAuthConfigPath,accountStatus:()=>accountStatus()});
// AI 구독 계정판: 플랫폼 창에서 로그인한 회원만, 공식 프로그램 출력만 읽는다(ai-subscriptions.cjs).
let aiSubscriptions=null;
let billingAssistant=null;
let revenueService=null;
function revenue(){
  if(runtime.clientId!=='platform'||smoke||entry!==PLATFORM_ENTRY)return null;
  return revenueService??=require('./revenue-desktop.cjs').createRevenue({
    readQuotes:owner=>estimateWindow?.revenueQuotes(owner),
    userData:app.getPath('userData'),getAuthState:accountStatus,openPath:folder=>shell.openPath(folder)
  });
}
let revenuePending=null;
function scheduleRevenueCheck(){
  if(revenuePending||runtime.clientId!=='platform'||smoke)return;
  revenuePending=require('node:timers').setTimeout(()=>{
    revenuePending=null;
    if(!quittingRequested&&accountStatus()?.signedIn===true)revenue()?.tick();
  },1500);
  revenuePending.unref?.();
}
async function billingRoomCall(action, cursor, enabled) {
  if(runtime.clientId!=='platform'||smoke)return {ok:false,code:'BILLING_UNAVAILABLE'};
  try {
    if(!billingAssistant) {
      const {createDesktopBilling}=require('./billing-assistant-desktop.cjs');
      billingAssistant=createDesktopBilling({userData:app.getPath('userData'),getAuthState:accountStatus,getWindow:()=>window,dialog,backgroundReads:true,
        onStoreChange:(session,available=true)=>sendDesktop('synk:billing-assistant-disk',available?session:{session,unavailable:true})});
    }
    return await billingAssistant[action](cursor,enabled);
  } catch {
    return {ok:false,code:'BILLING_UNAVAILABLE'};
  }
}
// Typecast처럼 API 키로 읽는 서비스의 키는 safeStorage(Windows DPAPI·macOS 키체인)로만 이 PC에 둔다.
const subscriptionSecrets={available:()=>{try{return ['win32','darwin'].includes(process.platform)&&safeStorage.isEncryptionAvailable()&&safeStorage.getSelectedStorageBackend?.()!=='basic_text';}catch{return false;}},encrypt:value=>safeStorage.encryptString(value),decrypt:data=>safeStorage.decryptString(data)};
let byokApp;
function publishByokEvent(event) {
  sendDesktop('synk:subscriptions-byok-event',event);
  // A request may finish after the account dialog closes. Use fixed text in OS notifications.
  let body;
  if(event.type==='budget_warning')body=(event.period==='day'?'일':'월')+' 예산의 80%에 도달했습니다. 예약된 금액도 포함합니다.';
  if(event.type==='circuit_opened')body='API 키 요청을 차단했습니다. 구독 방에서 공급자 계정과 미결 금액을 확인하세요.';
  if(body && Notification.isSupported()){
    try { new Notification({title:'솔리오 내 API 키',body,silent:true}).show(); } catch {}
  }
}
function solioByok() {
  if(runtime.clientId!=='platform'||smoke)return null;
  byokApp ||= createSolioByokApp({directory:app.getPath('userData'), sessionDataPath:app.getPath('sessionData'), safeStorage, accountStatus, subscriptions,
    adapters:createSolioByokProviders(), designAdapters:createSolioByokDesignProviders(), onEvent:publishByokEvent});
  return byokApp;
}
function subscriptions(){if(runtime.clientId!=='platform'||smoke)return null;if(!aiSubscriptions)aiSubscriptions=createAiSubscriptions({root:path.join(app.getPath('userData'),'AiSubscriptions'),secrets:subscriptionSecrets,getByokContext:()=>solioByok()?.getByokContext({optedInOnly:true}),priceFetch:typeof globalThis.fetch==='function'?globalThis.fetch.bind(globalThis):null,openExternal:url=>shell.openExternal(url),onChange:snapshot=>sendDesktop('synk:subscriptions-changed',snapshot)});return aiSubscriptions;}
// synk.im 방문자 분석(11-17 유호님 「내가 솔리오에서 확인할수있게」): 운영 PC의 모으기(tools/사이트방문)가 남긴 요약 파일 하나만 읽는다.
// 파일이 없는 PC에서는 available:false라 화면에 나오지 않는다. 플랫폼 창에서 로그인한 회원만 묻고, 그 계정이 viewers.json에 있어야 보인다(site-visits.cjs).
let siteVisits=null;
function siteVisitsCall(){if(runtime.clientId!=='platform'||smoke)return {ok:false,code:'LAUNCHER_ONLY'};if(accountStatus()?.signedIn!==true)return {ok:false,code:'SIGN_IN_REQUIRED'};if(!siteVisits)siteVisits=createSiteVisits();return siteVisitsWithOutcomes({visits:siteVisits,getAccount:accountStatus,session});}
// 솔리오 계정 건강(11-19 유호님 「PC 앱에 옮겨」): 이 PC의 진단 도구(tools/계정건강.js --요약쓰기)가 쓴 요약 한 장만 읽는다.
// 확인은 방문자 분석과 같다. 플랫폼 창에서 로그인한 회원만 묻고, 그 계정이 방문자 분석의 viewers.json에 있어야 보인다(sns-health.cjs).
let snsHealth=null;
function snsHealthCall(){if(runtime.clientId!=='platform'||smoke)return {ok:false,code:'LAUNCHER_ONLY'};if(accountStatus()?.signedIn!==true)return {ok:false,code:'SIGN_IN_REQUIRED'};if(!snsHealth)snsHealth=createSnsHealth();return snsHealth.snapshot(accountStatus()?.account);}
// 솔리오 「시스템 건강」(12-02): 무인 자기 개선(RSI)의 계기판(LOCALAPPDATA의 synk/rsi)을 읽고, 멈추기와 다시 켜기, 제안 결정, 다시 재기, 되돌리기를 한다.
// 확인은 계정 건강과 같다. 플랫폼 창에서 로그인한 회원만 묻고, 그 계정이 viewers.json에 있어야 보이고 바꿀 수 있다(rsi-health.cjs가 매번 다시 본다).
// 다시 재기와 되돌리기는 오래 걸린다. 부를 때의 계정과 로그인 세대가 끝날 때도 같아야 답을 넘긴다(sameLoginCall, 카본 A1)
let rsiHealth=null;
async function rsiHealthCall(work){if(runtime.clientId!=='platform'||smoke)return {ok:false,code:'LAUNCHER_ONLY'};return rsiSameLoginCall(accountStatus,account=>{if(!rsiHealth)rsiHealth=createRsiHealth({packaged});return work(rsiHealth,account);});}
// 솔리오 「백업·복구」(11-20): 업무 백업 엔진의 입구. 플랫폼 창에서 로그인한 계정만 묻고, 실제 입구는 유호님 계정에만 보인다(solio-backup.cjs).
// 힌트는 SYNK ID에 Google 로그인이 이어져 있고 그 주소를 알 때만 엔진의 setup 요청에 넘긴다(STAGE1_DESIGN 4.13 「로그인」).
let solioBackupService=null;
// 원클릭(11-23)의 04 업데이트 확인: PC 앱 업데이터의 상태를 읽고 확인을 부탁한다(받지는 않는다). platformUpdate는 부를 때 읽는다
const solioAppUpdate=Object.freeze({snapshot:()=>platformUpdate?.snapshot(),checkForUpdate:()=>platformUpdate?.checkForUpdate()});
function solioBackup(){if(!solioBackupService)solioBackupService=createSolioBackup({packaged,cacheRoot:path.join(app.getPath('userData'),'WorkBackupSetup'),openExternal:url=>shell.openExternal(url),pcDrives:pcSpaceDrives,appUpdate:solioAppUpdate,door:solioDoor()});return solioBackupService;}
// 백업 방 안의 엔진 화면 자리와 호스트(workbackup-view.cjs · solio-backup-host.cjs). Windows의 플랫폼 창에만 있고, 처음 부를 때 만든다.
// 호스트의 열기(ask)는 본체가 한 번 더 거른 뒤 shell로 연다. 바뀌면 화면에 다시 읽으라고만 알린다(값은 스냅숏으로 간다)
let solioDoorService=null;
function solioDoor(){
  if(runtime.clientId!=='platform'||smoke||process.platform!=='win32')return null;
  if(!solioDoorService)solioDoorService=createWorkbackupDoor({WebContentsView,session,ipcMain,getWindow:()=>window,createSpaceViewHost,preload:path.join(__dirname,'workbackup-view-preload.cjs'),
    openExternal:url=>shell.openExternal(url),openPath:dir=>shell.openPath(dir),stateRoot:typeof process.env.APPDATA==='string'&&path.isAbsolute(process.env.APPDATA)?path.join(process.env.APPDATA,'SynkWorkBackup'):null,spawn,packaged,
    jobRunning:()=>solioBackupService?.jobRunning?.()===true,onChange:value=>sendDesktop('synk:solio-backup-changed',{type:value?.event==='focus-band'?'focus-band':'changed'})});
  return solioDoorService;
}
// 솔리오 「워크플로우」(12-02): 이 PC의 예약 작업 · AI 에이전트 · GitHub 도구 · 허깅페이스 모델 계기판(tools/workflow-board/).
// 볼 계정은 방문자 분석과 같은 viewers.json이고, 계기판 파일이 있는 PC(저장소 작업본이나 운영 사본)에서만 선다. 서비스와 자리는 처음 부를 때 만든다.
// 서명된 설치 앱(packaged)은 SYNK_WORKFLOW_BOARD_ROOT를 읽지 않고 운영 사본만 본다(Claude 검수 CA4).
// 계기판의 부름은 자리가 받아 지금 로그인한 계정을 다시 보고 서비스에 넘긴다. 폴더는 스캔이 찾은 id만 탐색기로 연다
let workflowBoardService=null,workflowBoardDoorService=null;
function workflowBoard(){if(runtime.clientId!=='platform'||smoke)return null;if(!workflowBoardService)workflowBoardService=createWorkflowBoard({packaged,openPath:dir=>shell.openPath(dir),showItemInFolder:file=>shell.showItemInFolder(file)});return workflowBoardService;}
function workflowBoardDoor(){
  const service=workflowBoard();if(!service)return null;
  if(!workflowBoardDoorService)workflowBoardDoorService=createWorkflowBoardDoor({WebContentsView,session,ipcMain,getWindow:()=>window,createSpaceViewHost,preload:path.join(__dirname,'workflow-board-preload.cjs'),service,packaged,
    getAccount:()=>{const state=accountStatus();return state?.signedIn===true?state.account||null:null;},openExternal:url=>shell.openExternal(url)});
  return workflowBoardDoorService;
}
function workflowBoardCall(work){if(runtime.clientId!=='platform'||smoke)return {ok:false,code:'LAUNCHER_ONLY'};const status=accountStatus();if(status?.signedIn!==true||!status.account)return {ok:false,code:'SIGN_IN_REQUIRED'};const service=workflowBoard();return service?work(service,status.account):{ok:false,code:'LAUNCHER_ONLY'};}
// 로그인 알림마다 자리에 알린다. 다른 계정이거나 로그아웃이면 자리를 닫고 캐시를 버린다. 같은 계정의 토큰 갱신은 그 계정 그대로 본다(officeAccountOf)
function workflowBoardSweep(){try{workflowBoardDoorService?.accountChanged(officeAccountOf(accountStatus()));}catch{}}
// synk-solio:backup?topic=<낱말>(엔진이 인자 없이 켜지거나 알림이 눌렸을 때, SOLIO_ONE_CLIENT.md 2.5). 받은 낱말과 때를 둔다.
// 로그아웃했거나 방이 없는 계정이면 화면이 로그인 화면 위에 「백업 창 따로 열기」 한 줄을 둔다. 그 줄은 받은 뒤 30분 동안만 로그인 없이 비상 창을 연다
let solioAsk=null;
const SOLIO_ASK_FOR=30*60000;
// New engines append one random receipt id to the existing allowlisted topic. The URI never supplies a path.
// The engine owns the lifetime of this directory. Only a live request can accept an ACK child.
const solioScreenQueue=[];
// 'cold' owns this entire launch. 'window' only prepares a window of a running app.
let solioOwnsStartup=false,solioTimer=null,solioDelivering=false;
function solioScreenRequest(argv){
  const last=Array.isArray(argv)?argv.at(-1):null;
  if(typeof last!=='string'||last.length>96)return null;
  const split=last.indexOf('&ack=');
  if(split<0){const topic=solioTopic(argv);return topic?{topic}:null;}
  const id=last.slice(split+5),topic=solioTopic([last.slice(0,split)]);
  if(!topic||id.length!==32||!/^[0-9a-f]{32}$/.test(id))return null;
  return {topic,id};
}
function pendingSolioScreen({topic,id}){
  const root=path.join(app.getPath('appData'),'SynkWorkBackup');
  const pending=path.join(root,`screen2-${topic}-${id}.pending`);
  try{
    const dir=fs.lstatSync(root),request=fs.lstatSync(pending);
    const age=Date.now()-request.birthtimeMs;
    if(dir.isDirectory()&&!dir.isSymbolicLink()&&request.isDirectory()&&!request.isSymbolicLink()&&age<15000&&
       fs.existsSync(path.join(pending,'open'))&&!fs.existsSync(path.join(pending,'accepted')))return pending;
  }catch{/* The sender may have timed out or exited. */}
  return null;
}
function keepSolioScreen(request){
  if(request.id){
    const pending=pendingSolioScreen(request);
    if(!pending)return false;
    if(solioScreenQueue.some(prior=>prior.id===request.id&&prior.topic===request.topic))return false;
    solioScreenQueue.push({...request,pending,queuedAt:Date.now()});
    pollSolioScreens();
    return true;
  }
  pendingDesktopAction={type:'open-backup',topic:request.topic};
  solioAsk={topic:request.topic,at:Date.now()};
  return true;
}
function receiveSolioTopic(argv){
  if(runtime.clientId!=='platform'||smoke)return false;
  const request=solioScreenRequest(argv);if(!request)return false;
  // 앱을 끄며 새 판으로 바꾸려던 참이면 꺼지는 앱에 창을 만들지 않고, 새로 켤 앱에 주소를 그대로 넘긴다
  if(platformUpdate?.noticeUse?.(['--',argv.at(-1)]))return true;
  if(keepSolioScreen(request)){
    if(request.id)deliverSolioScreens();else requestPlatformWindow();
  }
  return true;
}
// synk-solio:quote?q=<견적 코드>(synk.im의 「PC 앱에서 이어 쓰기」). 화면이 들어온 계정의 첫 할 일에 미리 적어 두고, 저장은 사람이 누른다
function receiveSolioQuote(argv){
  const quote=runtime.clientId==='platform'&&!smoke?solioQuote(argv):null;if(!quote)return false;
  // 앱을 끄며 새 판으로 바꾸려던 참이면 견적도 새로 켤 앱에 그대로 넘긴다(receiveSolioTopic과 같다)
  if(platformUpdate?.noticeUse?.(['--',argv.at(-1)]))return true;
  requestPlatformWindow({type:'fill-store',quote});
  return true;
}
function pollSolioScreens(){
  if(!solioTimer&&solioScreenQueue.length){
    solioTimer=setTimeout(()=>{solioTimer=null;deliverSolioScreens();},25);
    solioTimer.unref?.();
  }
}
function releaseSolioStage(win,display){
  const stage=win?.solioScreenStage;
  if(!stage)return;
  delete win.solioScreenStage;
  if(win.isDestroyed())return;
  // Hide before restoring the normal opacity. A resumed loser never flashes onscreen.
  if(!display){
    if(stage.minimized)win.minimize();
    if(!win.isMinimized())win.hide();
  }
  win.setSkipTaskbar(false);
  win.setOpacity(1);
}
function offerSolioScreen(request){
  if(creatingWindow||!startupAllowed||startupGate?.isBlocking())return;
  if(!window||window.isDestroyed()){
    if(!mainInitialized)return;
    if(!solioOwnsStartup)solioOwnsStartup='window';
    createWindow();
    return;
  }
  if(!mainWindowReady)return;
  const contents=window.webContents;
  if(contents.isLoading()||contents.isCrashed()||contents.getOSProcessId()===0||!trustedEntry(contents.getURL(),entry,runtime.clientId))return;
  request.win=window;
  request.contents=contents;
  const staged=window.isMinimized()||!window.isVisible();
  if(staged){
    window.solioScreenStage={minimized:window.isMinimized()};
    window.setOpacity(0);
    window.setSkipTaskbar(true);
    if(window.solioScreenStage.minimized)window.restore();
    window.showInactive();
  }
  const handle=window.getNativeWindowHandle();
  const hwnd=(handle.length===8?handle.readBigUInt64LE():handle.readUInt32LE()).toString();
  const temp=path.join(request.pending,`offer-${process.pid}.tmp`);
  // Keep the handle outside the directory so Windows can retire an expired request
  // even while Electron is suspended. Only the sender creates this sibling file.
  request.receiverFd=fs.openSync(request.pending.replace(/\.pending$/,'.receiver'),'r');
  fs.writeFileSync(temp,JSON.stringify({pid:process.pid,hwnd,staged}),{flag:'wx'});
  fs.renameSync(temp,path.join(request.pending,'offer'));
}
function acknowledgeSolioScreen(pending,receiverFd,delay=25){
  try{
    // A missing owner means the sender has exited. Read errors keep the handle live.
    if(fs.statSync(path.join(pending,'owner'),{throwIfNoEntry:false}))fs.writeFileSync(path.join(pending,'ack'),'');
  }catch{
    const timer=setTimeout(()=>acknowledgeSolioScreen(pending,receiverFd,Math.min(delay*2,2000)),delay);
    timer.unref?.();
    return;
  }
  fs.closeSync(receiverFd);
}
function advanceSolioScreen(request){
  const file=name=>path.join(request.pending,name);
  if(!fs.existsSync(request.pending)||fs.existsSync(file('expired')))return true;
  if(!fs.existsSync(file('owner'))&&!fs.existsSync(file('shown')))return true;
  if(!request.accepted&&Date.now()-request.queuedAt>20000)return true;
  if(!request.win){
    // 꺼지는 앱은 창을 만들지 않고 바로 거절한다. 그러면 엔진이 15초를 기다리지 않고 제 창을 연다
    if(quittingRequested)throw Error('Solio is quitting');
    if(!fs.existsSync(file('open')))return true;
    offerSolioScreen(request);
    return false;
  }
  const contents=request.contents;
  if(quittingRequested||request.win!==window||request.win.isDestroyed()||contents.isDestroyed()||
     contents.isCrashed()||contents.isLoading()||!trustedEntry(contents.getURL(),entry,runtime.clientId)){
    throw Error('Solio window can no longer receive the backup request');
  }
  if(!request.accepted){
    if(!fs.existsSync(file('ready')))return false;
    // CREATE_NEW on this exact path has one winner, including at the sender's deadline.
    try{fs.writeFileSync(file('accepted'),'',{flag:'wx'});}
    catch(error){if(error.code==='EEXIST')return true;throw error;}
    request.accepted=true;
  }
  if(!fs.existsSync(file('shown')))return false;
  solioAsk={topic:request.topic,at:Date.now()};
  contents.send('synk:desktop-action',{type:'open-backup',topic:request.topic});
  request.sent=true;
  solioOwnsStartup=false;
  releaseSolioStage(request.win,true);
  try{window.focus();}catch{/* The click is already delivered. */}
  return true;
}
function solioBackupWindow(){
  if(runtime.clientId!=='platform'||smoke)return {ok:false,code:'LAUNCHER_ONLY'};
  const status=accountStatus(),asked=!!solioAsk&&Date.now()-solioAsk.at<SOLIO_ASK_FOR;
  if(status?.signedIn===true&&status.account)return solioBackup().openWindow(status.account,{anyone:asked});
  return asked?solioBackup().openWindow(null,{anyone:true}):{ok:false,code:'SIGN_IN_REQUIRED'};
}
// 솔리오 「내 PC 진단」(11-24, docs/디자인/솔리오_PC진단_20261123/설계.md): 이 PC의 사양을 읽어 앱 자료 폴더에만 둔다. 계정과 상관없이 PC마다 하나이고, 서버 · 로그로 보내지 않는다
let pcProfileService=null;
function pcProfile(){if(runtime.clientId!=='platform'||smoke)return null;if(!pcProfileService)pcProfileService=createPcProfile({userData:app.getPath('userData'),display:()=>{const d=screen.getPrimaryDisplay();return {width:d.size.width,height:d.size.height,scale:d.scaleFactor,workWidth:d.workAreaSize.width};}});return pcProfileService;}
// 원클릭 판이 엔진 보고서 전에 빌려 쓰는 드라이브. 10분 넘은 값이면 뒤에서 다시 읽고 지금 값을 준다(Fable 최종 P2-2)
// 이 PC는 로그인한 회원에게만 잰다. 로그인하지 않았으면 설정 방 · 다시 재기 · 원클릭 드라이브 어느 길로도 PowerShell을 띄우지 않고 지금 값만 준다
// (공개 CI Windows 검사기는 손님 상태로 설정 방을 연다. PC 0.5.10 CI 45500197530 · 0.5.11 공개 후보 Fable P1)
const pcMember=()=>!!accountStatus()?.signedIn;
// 재지 않은 답에는 signIn을 붙여 화면이 「읽고 있습니다」 대신 로그인하면 잰다고 말하게 한다
function pcProfileRead(service,options){return pcMember()?service.refresh(options):Promise.resolve({...service.snapshot(),signIn:true});}
function pcSpaceDrives(){const service=pcProfile();if(!service)return null;if(pcMember())void service.refresh().catch(()=>{});return service.spaceDrives();}
function pcProfileCall(work){const service=pcProfile();if(!service)return {ok:false,code:'LAUNCHER_ONLY'};return work(service);}
// 앱을 켜면 첫 화면을 막지 않게 조금 뒤에 가벼운 값을 읽는다(설계 6절). 그래픽 값은 하루 한 번이다
// 이 PC는 로그인한 회원에게만 잰다. 손님의 첫 실행에서는 자식 프로세스(PowerShell)를 띄우지 않는다(공개 CI Windows 검사기, PC 0.5.10 CI 45500197530).
// 켤 때 로그인돼 있으면 8초 뒤에, 아니면 로그인한 때(publishAuthState) 한 번 잰다
let pcProfileWarmed=false;
function pcProfileWarm(){if(pcProfileWarmed||!pcProfile()||!accountStatus()?.signedIn)return;pcProfileWarmed=true;const timer=setTimeout(()=>{if(accountStatus()?.signedIn)void pcProfile()?.refresh().catch(()=>{});else pcProfileWarmed=false;},8000);timer.unref?.();}
// 로그인 알림마다 남은 setup 요청을 치운다. 방을 아직 열지 않았어도 서비스를 만들어 치우므로, 앱을 다시 켠 뒤 첫 알림이 앞 실행의 요청을 지운다(Fable 요청 수명 확인 P2)
// 방 안의 엔진 화면은 연 계정의 것이다. 다른 계정이거나 로그아웃이면 자리를 닫고 bye를 보낸다. 같은 계정의 토큰 갱신은 그 계정 그대로 본다(officeAccountOf)
function solioBackupSweep(){if(runtime.clientId!=='platform'||smoke)return;try{solioBackup().accountChanged(officeAccountOf(accountStatus())?.synk_user_id||null);}catch{}}
function solioBackupCall(work){if(runtime.clientId!=='platform'||smoke)return {ok:false,code:'LAUNCHER_ONLY'};const status=accountStatus();if(status?.signedIn!==true||!status.account)return {ok:false,code:'SIGN_IN_REQUIRED'};return work(solioBackup(),status.account);}
// 누른 계정과 지금 로그인한 계정이 같을 때만 그 계정의 Google 주소를 준다(GPT 검수 GA2)
// 솔리오 「사무실」(11-20, docs/디자인/솔리오_사무실_20261119/구현설계.md 11.1 · 13절, 15절 6단계): 플랫폼 창에서 로그인한 계정만 묻는다. 볼 계정인지는 office.cjs가 채널마다 viewers.json으로 본다.
// 처음 부를 때 office-model.mjs를 불러 한 번 만든다. 로그인이 바뀌면 publishAuthState가 accountChanged를 부른다.
// 같은 계정의 토큰 갱신은 잠깐 restoring(계정 없음)으로 보이므로 그동안은 그 계정 그대로 본다(PULSE의 renewingAccount와 같다). 그래야 갱신마다 세션 기억과 기록 살피기가 끊기지 않는다.
// PC 0.5.2는 사무실을 꺼 둔 채 냈다(11-20). 11-21에 첫 조각에서 「승인 물음도 보기」(훅)를 빼고 켠다(유호님 「훅 빼고 내기」).
// 사무실은 세션의 기록 파일만 읽는다. 손님의 Claude Code 설정 파일은 고치지 않고 소식을 받는 서버도 열지 않는다(구현설계.md 0절 · 3.4).
// 끄는 자리는 officeShipped 한 줄이다. 꺼 둔 포장 판은 사무실 채널이 모두 NOT_AVAILABLE로 답해 오브제와 방이 서지 않는다. 소스 실행은 그대로 열린다
const officeShipped=true;
const officeOff=()=>packaged&&!officeShipped;
let chatgptConnection;
function chatgptCall(op) {
  if (runtime.clientId !== 'platform' || process.platform !== 'win32' || smoke) return {ok:false,code:'NOT_AVAILABLE'};
  const login = () => {
    const state = accountStatus();
    return state?.signedIn ? {owner:state.account?.synk_user_id, generation:state.sessionGeneration} : null;
  };
  if (!login()) return {ok:false,code:'SIGN_IN_REQUIRED'};
  chatgptConnection ??= createChatGPTConnection({registration:require('./chatgpt-partner.json'), userData:app.getPath('userData'),
    safeStorage, session:login, openExternal:url=>shell.openExternal(url),
    fetcher:(url,options)=>session.fromPartition('solio-chatgpt-identity',{cache:false}).fetch(url,options),
    changed:()=>sendDesktop('synk:chatgpt-changed')});
  return chatgptConnection[op]();
}
let officeService=null,officeLoading=null;
const officeTaskSource=officeTasksEnabled({packaged,mode:runtime.mode,clientId:runtime.clientId,platform:process.platform,smoke});
let officeEmployeeTasks=null;
const officeMailOnly=packaged && !officeOff() && runtime.clientId==='platform' && process.platform==='win32' && !smoke;
function mailReportReady(partial,alerts){
  if(smoke||!Notification.isSupported())return;
  const body=alerts?.urgent?'긴급 메일 '+alerts.urgent+'건이 도착했습니다. 메일함에서 확인하세요.':alerts?[[alerts.agenda,'오늘 일정'],[alerts.today,'오늘 마감'],[alerts.tomorrow,'내일 마감'],[alerts.three,'3일 후 마감'],[alerts.wake,'다시 알림']]
    .filter(([n])=>n>0).map(([n,title])=>title+' '+n+'건').join(', '):
    partial?'메일 보고에서 확인하지 못한 범위를 살펴보세요.':'메일 비서에서 새 보고를 확인하세요.';
  try{new Notification({title:'솔리오 메일 비서',body,silent:true}).show();}catch{}
}
// 일반 업무와 초안, 발송 호출은 계속 officeTasks()로만 받는다.
function officeReports(){
  if(!officeMailOnly)return officeTasks();
  if(!officeEmployeeTasks)officeEmployeeTasks=writeGuard.outside(()=>require('./office-packaged-mail.cjs').createPackagedMail({
    userData:app.getPath('userData'),office,secrets:subscriptionSecrets,openExternal:url=>shell.openExternal(url),
    current:()=>{const s=accountStatus();return s?.signedIn===true ? officeLoginOf(s):null;},
    changed:()=>sendDesktop('synk:office-changed'),notify:mailReportReady}));
  return officeEmployeeTasks;
}
let ideaOffice=null, ideaClosing=null;
function officeIdeaCall(action, topic) {
  if (!officeTaskSource || ideaClosing) return {ok:false, code:'NOT_AVAILABLE'};
  if (action === 'start' && (typeof topic !== 'string' || !topic.trim() || Buffer.byteLength(topic) > 8192)) {
    return {ok:false, code:'VALUE'};
  }
  return officeCall((_office, account) => {
    if (!ideaOffice) {
      const userData = app.getPath('userData');
      const current = () => officeLoginOf(accountStatus());
      const authorized = async owner => {
        const sameLogin = () => {
          const live = current();
          return !!live && live.synk_user_id === owner.synk_user_id && live.sessionGeneration === owner.sessionGeneration;
        };
        if (!sameLogin()) return false;
        const service = await office();
        return await service.allowed(owner) &&
          await require('./office-task-runtime.cjs').ownsWorkers(userData, service, owner.synk_user_id) && sameLogin();
      };
      const providers = require('./idea-thinking-office-adapters.cjs').createIdeaOfficeAdapters({userData, authorize:authorized});
      ideaOffice = require('./idea-thinking-office.cjs').createIdeaOffice({userData, current, authorized, providers,
        changed:() => sendDesktop('synk:office-changed')});
    }
    return ideaOffice[action](account, topic);
  });
}
// 경쟁사 매주 읽기가 보는 구독 남은 양. 판이 없거나 잠깐 못 읽으면(BOARD_BUSY) 「모름」({})으로 답해 미루게 한다
function officeQuota(provider,at){
  try{return fs.existsSync(subscriptionBoardFile())&&subscriptions()?.officeQuota(provider,at)||{};}
  catch{return {};}
}
function officeTasks(){
  if(!officeTaskSource)return null;
  if(!officeEmployeeTasks)officeEmployeeTasks=writeGuard.outside(()=>createTaskRuntime({userData:app.getPath('userData'),current:()=>officeLoginOf(accountStatus()),office,model:loadOfficeModel,changed:()=>sendDesktop('synk:office-changed'),mailOptions:{secrets:subscriptionSecrets,openExternal:url=>shell.openExternal(url),bundledSendClients:runtime.mailSend||null,
    briefReady:mailReportReady},featureOptions:{localeCountry:()=>app.getLocaleCountryCode(),designCatalog:runtime.clientId==='platform'&&!smoke?designCatalog():null,pick:officePickFiles,reveal:officeReveal,quota:officeQuota,chooseFolder:officeChooseFeatureFolder,saveFile:officeSaveFeatureFile,readCountry:createMarketDemandReader(),openExternal:url=>smoke?Promise.reject(new Error('SMOKE')):shell.openExternal(url),openNotice:(url,sources)=>smoke?Promise.reject(new Error('SMOKE')):noticeOpener(url,sources),workflowModel:(account,nodeId)=>solioWorkflow().assignedModel(account,nodeId)},getUserPolicy:account=>solioUserPrefs().executionPolicy(account)}));
  return officeEmployeeTasks;
}
// 기능(사업계획서 등)의 파일은 본체가 고르기 창으로 받는다. 화면은 경로를 보내지 않는다(사업계획서_설계.md 2절)
async function officePickFiles({multi=false,filters=[]}={}){
  if(!window||window.isDestroyed())return [];
  const result=await dialog.showOpenDialog(window,{properties:multi?['openFile','multiSelections']:['openFile'],filters});
  return result&&!result.canceled&&Array.isArray(result.filePaths)?result.filePaths.filter(p=>typeof p==='string'&&path.isAbsolute(p)):[];
}
function officeReveal(file){if(typeof file!=='string'||!path.isAbsolute(file))return {ok:false,code:'VALUE'};shell.showItemInFolder(file);return {ok:true};}
// 개발부 「안 쓰는 코드 정리」의 폴더 고르기 · 패치 저장 창. 경로는 본체 안에서만 오간다
async function officeChooseFeatureFolder(){if(!window||window.isDestroyed())return null;const r=await dialog.showOpenDialog(window,{properties:['openDirectory']});const f=r&&!r.canceled&&Array.isArray(r.filePaths)?r.filePaths[0]:null;return typeof f==='string'&&path.isAbsolute(f)?f:null;}
async function officeSaveFeatureFile({defaultName='',filters=[]}={}){if(!window||window.isDestroyed())return null;const r=await dialog.showSaveDialog(window,{defaultPath:defaultName,filters});return r&&!r.canceled&&typeof r.filePath==='string'&&path.isAbsolute(r.filePath)?r.filePath:null;}
// 솔리오 「사업계획서 원클릭」(결정 12-01): 개발판이 아니어도 돈다. 첫 심사는 솔리오 자체 키로 회사 서버(workspace.synk.im)를 거친다(solio-bizplan.cjs).
// 플랫폼 창에서 로그인한 계정만 묻는다. 파일은 본체가 고르기 창으로 받거나, 끌어 놓은 파일의 경로를 preload가 그 파일에서 읽어 건넨다
let solioBizplanService=null;
function solioBizplan(){if(!solioBizplanService)solioBizplanService=createSolioBizplan({userData:app.getPath('userData'),getAccessToken:()=>auth.getAccessToken(),
  fetcher:typeof globalThis.fetch==='function'?globalThis.fetch.bind(globalThis):null,pick:officePickFiles,reveal:officeReveal,openPath:p=>shell.openPath(p),
  changed:()=>sendDesktop('synk:solio-bizplan-changed'),current:()=>officeLoginOf(accountStatus())});return solioBizplanService;}
function solioBizplanCall(work){if(runtime.clientId!=='platform'||smoke)return {ok:false,code:'LAUNCHER_ONLY'};const status=accountStatus();if(status?.signedIn!==true||!status.account)return {ok:false,code:'SIGN_IN_REQUIRED'};return trackSolioServiceResult('bizplan',solioErrorOwnerKey(),work(solioBizplan(),{...status.account,sessionGeneration:status.sessionGeneration}));}
// 솔리오 「사람 멘토 피드백」 1단계(12-05): 사업계획서 방의 보조 입구에서만 연다. 서버 길은 계정 서버의 Edge Function(mentor-*)이고, 화면이 건넨 값은 mentorArgs와 본체가 다시 거른다(solio-mentor.cjs)
let solioMentorService=null;
function solioMentor(){return solioMentorService??=require('./solio-mentor.cjs').createSolioMentor({userData:app.getPath('userData'),getAccessToken:()=>auth.getAccessToken(),
  fetcher:typeof globalThis.fetch==='function'?globalThis.fetch.bind(globalThis):null,current:()=>officeLoginOf(accountStatus()),baseUrl:authConfig?.accountApiUrl?authConfig.accountApiUrl+'/functions/v1':null,
  apiKey:authConfig?.publishableKey||null,bizplanSnapshot:account=>solioBizplan().snapshot(account),onChanged:()=>sendDesktop('synk:solio-mentor-changed')});}
function solioMentorCall(work){return solioBizplanCall((_bizplan,account)=>work(solioMentor(),account));}
// 솔리오 「피드백 · 문의」(12-02): 앱 판과 계정은 본체가 붙인다. 화면이 건네는 것은 번호 · 종류 · 글과 화면이 보인 계정 번호, 그리고 본체가 다시 그린 화면 사진뿐이다(solio-feedback.cjs, 12-18)
let solioFeedbackService=null;
function solioFeedback(){if(!solioFeedbackService)solioFeedbackService=createSolioFeedback({version:app.getVersion(),getAccessToken:()=>auth.getAccessToken(),
  images:{fromBuffer:bytes=>require('electron').nativeImage.createFromBuffer(bytes)},
  fetcher:typeof globalThis.fetch==='function'?globalThis.fetch.bind(globalThis):null,
  current:()=>{const status=accountStatus(),id=status?.signedIn===true?status.account?.synk_user_id:null;return typeof id==='string'&&id?{id,generation:status.sessionGeneration}:null;}});return solioFeedbackService;}
function trackSolioServiceResult(scope,startOwner,result){
  const record=res=>{if(res&&res.ok===false&&typeof res.code==='string'&&!['LAUNCHER_ONLY','ACCOUNT_CHANGED','AUTH_CHANGED','SIGN_IN_REQUIRED','CANCELLED','BUSY','VALUE','SHOT_TYPE','SHOT_BIG'].includes(res.code))recordSolioErrorCode(`${scope}:${res.code}`,startOwner);return res;};
  return result&&typeof result.then==='function'?result.then(record,err=>{recordSolioErrorCode(`${scope}:${typeof err?.code==='string'?err.code:'ERROR'}`,startOwner);throw err;}):record(result);
}
function solioFeedbackCall(work){return runtime.clientId!=='platform'||smoke?{ok:false,code:'LAUNCHER_ONLY'}:trackSolioServiceResult('feedback',solioErrorOwnerKey(),work(solioFeedback()));}
// 솔리오 「SYNK 서재」(12-07): 산 책을 이 계정에 잇고 읽는다. 계정은 본체가 로그인에서 읽고, 화면이 건넨 값은 solio-books.cjs가 다시 거른다. 주소는 synk.im · workspace.synk.im의 https만 연다
let solioStarterService=null;
function solioStarterRun(input){
  if(runtime.clientId!=='platform'||smoke)return {ok:false,code:'LAUNCHER_ONLY'};
  solioStarterService??=require('./solio-starter.cjs').createSolioStarter({
    chooseFolder:officeChooseFeatureFolder,chooseFile:async()=>(await officePickFiles())[0]||null,
    userData:app.getPath('userData'),
    getAuthState:accountStatus,getAccessToken:()=>auth.getAccessToken(),openExternal:url=>shell.openExternal(url),openNotice:url=>noticeOpener(url,BIZINFO_SOURCES),
    canon:{snapshot:()=>solioCanon().snapshot(),save:value=>solioCanon().save(value)}
  });
  return trackSolioServiceResult('starter',solioErrorOwnerKey(),solioStarterService.run(input));
}
let solioBooksService=null;
// 12-09: 독자 코드 연결 · 주간 업데이트 · 작업 폴더 11종 설치. 설치 폴더는 사람이 고르고(chooseInstallFolder), 여는 폴더는 이 서비스가 설치한 곳뿐이다(solio-books.cjs)
function solioBooks(){if(!solioBooksService)solioBooksService=createSolioBooks({getAccessToken:()=>auth.getAccessToken(),
  fetcher:typeof globalThis.fetch==='function'?globalThis.fetch.bind(globalThis):null,openExternal:url=>shell.openExternal(url),
  assetsDir:path.join(app.getAppPath(),'assets','books'),chooseFolder:chooseInstallFolder,openFolder:async dir=>(await shell.openPath(dir))==='',
  current:()=>{const status=accountStatus(),id=status?.signedIn===true?status.account?.synk_user_id:null;return typeof id==='string'&&id?{id,generation:status.sessionGeneration}:null;}});return solioBooksService;}
// 솔리오 디자인부 공동 템플릿 카탈로그(설계_솔리오_디자인부_공동템플릿_20261208.md 7.2절). 회원별 캐시는 userData/Solio/Office/<회원>/에 두고, 토큰과 계정 세대 확인은 solio-design-catalog.cjs가 맡는다.
// 뒤에서 읽은 카탈로그가 바뀌면 열린 홈페이지 방에 알리고(화면이 snapshot을 다시 읽는다), 서버가 로그인 · 이용권을 거두면 그 회원의 대기 공동 템플릿 생성을 바로 끝낸다
let designCatalogService=null;
function designCatalog(){if(!designCatalogService)designCatalogService=createDesignCatalog({userData:app.getPath('userData'),getAccessToken:()=>auth.getAccessToken(),
  fetcher:typeof globalThis.fetch==='function'?globalThis.fetch.bind(globalThis):null,
  current:()=>{const status=accountStatus(),id=status?.signedIn===true?status.account?.synk_user_id:null;return typeof id==='string'&&id?{id,generation:status.sessionGeneration}:null;},
  onUpdated:member=>{if(officeLoginOf(accountStatus())?.synk_user_id===member)sendDesktop('synk:office-homepage-catalog');},
  // LOGIN 철회는 철회한 그 세션(세대)이 아직 지금 로그인일 때만 대기 업무를 거둔다. 그사이 다시 로그인한 새 세션의 업무는 건드리지 않는다(GE1)
  onAuthRevoked:async(member,code,info)=>{const a=officeLoginOf(accountStatus());if(a?.synk_user_id!==member)return;if(code==='LOGIN'&&info&&info.generation!==undefined&&a.sessionGeneration!==info.generation)return;await officeTasks()?.features?.revokeTemplateJobs?.(a,code,{at:info?.at});sendDesktop('synk:office-changed');}});return designCatalogService;}
async function chooseInstallFolder(opts){if(!window||window.isDestroyed())return null;const en=opts?.en===true||opts?.bookId==='ai-manual-en-v1';const r=await dialog.showOpenDialog(window,{properties:['openDirectory','createDirectory'],title:en?'Choose where to install the AI Workspace Kit':'AI 작업 폴더를 설치할 위치 선택'});const f=r&&!r.canceled&&Array.isArray(r.filePaths)?r.filePaths[0]:null;return typeof f==='string'&&path.isAbsolute(f)?f:null;}
function solioBooksCall(work){return runtime.clientId!=='platform'||smoke?{ok:false,code:'LAUNCHER_ONLY'}:trackSolioServiceResult('books',solioErrorOwnerKey(),work(solioBooks()));}
// 솔리오 「커뮤니티」(12-05, 설계 커뮤니티_사람멘토_설계.md 1.5): 읽기는 손님도, 쓰기는 지금 로그인한 SYNK ID로만 한다. 토큰과 계정 세대 확인은 solio-community.cjs가 맡는다
let solioCommunityService=null,solioCommunityDiagnoseService=null;
const solioConsentBindings=new Map();
let solioErrorOwner='',solioRecentErrorCodes=[];
function solioErrorOwnerKey(){const s=accountStatus();return `${s?.accountGeneration||''}:${s?.sessionGeneration??''}:${s?.signedIn===true?(s.account?.synk_user_id||''):''}`;}
function recordSolioErrorCode(code,expectedOwner){if(typeof code!=='string')return;const owner=solioErrorOwnerKey();if(expectedOwner!==undefined&&expectedOwner!==owner)return;if(owner!==solioErrorOwner){solioErrorOwner=owner;solioRecentErrorCodes=[];}const clean=code.trim().replace(/[^A-Za-z0-9_.:-]/g,'').slice(0,80);if(!clean)return;const prev=solioRecentErrorCodes.indexOf(clean);if(prev>=0)solioRecentErrorCodes.splice(prev,1);solioRecentErrorCodes.unshift(clean);if(solioRecentErrorCodes.length>5)solioRecentErrorCodes.length=5;}
function getSolioRecentErrorCodes(){const owner=solioErrorOwnerKey();if(owner!==solioErrorOwner){solioErrorOwner=owner;solioRecentErrorCodes=[];return [];}return [...solioRecentErrorCodes];}
function solioCommunityCurrent(){const status=accountStatus(),id=status?.signedIn===true?status.account?.synk_user_id:null;return typeof id==='string'&&id?{id,generation:status.sessionGeneration}:null;}
function solioAccountStamp(){const status=accountStatus(),id=status?.signedIn===true?status.account?.synk_user_id:null;return {id:typeof id==='string'&&id?id:null,generation:status?.sessionGeneration??0,accountGeneration:typeof status?.accountGeneration==='string'?status.accountGeneration:''};}
function solioCommunity(){if(!solioCommunityService)solioCommunityService=createSolioCommunity({getAccessToken:()=>auth.getAccessToken(),apikey:authConfig?.publishableKey||'',apiBase:process.env.SYNK_COMMUNITY_API_BASE,
  fetcher:typeof globalThis.fetch==='function'?globalThis.fetch.bind(globalThis):null,openExternal:url=>shell.openExternal(url),
  current:solioCommunityCurrent,ownerKey:solioErrorOwnerKey,consentStore:solioConsentBindings,onError:(action,code,startOwner)=>recordSolioErrorCode(`community:${action}:${code}`,startOwner)});return solioCommunityService;}
function solioCommunityDiagnose(){if(!solioCommunityDiagnoseService)solioCommunityDiagnoseService=createSolioCommunityDiagnose({current:solioCommunityCurrent,accountStamp:solioAccountStamp,consentStore:solioConsentBindings,appVersion:app.getVersion(),getRecentErrorCodes:getSolioRecentErrorCodes,deps:{llm:solioDesignAi()}});return solioCommunityDiagnoseService;}
function solioCommunityCall(action,input){return runtime.clientId!=='platform'||smoke?{ok:false,code:'LAUNCHER_ONLY'}:solioCommunity().call(action,input);}
async function solioCommunityDiagnoseCall(action,input){if(runtime.clientId!=='platform'||smoke)return {ok:false,code:'LAUNCHER_ONLY'};try{if(action==='diagnoseLocal')return await solioCommunityDiagnose().diagnoseLocal(input);if(action==='prepareConsent')return solioCommunityDiagnose().prepareConsent(input);return {ok:false,code:'VALUE'};}catch{return {ok:false,code:'UNKNOWN'};}}
// 솔리오 기능 배선(12-03): 작업 지침 내보내기 · PC 점검 · 책상 정리. 플랫폼 창에서 로그인한 회원만 부르고,
// 회원은 각 서비스가 getAuthState(accountStatus)에서 다시 읽는다. 처음 부를 때 만든다
let solioExportService=null,pcAuditService=null,officeHandoffService=null,solioMotifService=null;
// 내보내기가 읽는 사무실 판과 사업계획서 판. 모두 officeCall을 거쳐 그 회원 묶음으로만 읽는다
const solioOfficeView=()=>Promise.resolve(officeCall(officeWithTasks)).then(v=>v?.ok!==false&&v?.available?v:null,()=>null);
// 사업계획서는 이름에 「기획」이 든 첫 부서만 보지 않는다. 모든 부서의 사업계획서 판을 읽어 분석 시각이 가장 늦은 유효한 읽기를 고른다(P1-5)
async function solioBizplanView(){
  const view=await solioOfficeView();const depts=Array.isArray(view?.departments)?view.departments.filter(d=>d&&typeof d.id==='string').slice(0,40):[];
  const {readTime}=require('./office-feature-market-demand-host.cjs');let best=null;
  for(const dept of depts){
    let snap=null;try{snap=await officeCall((_s,a)=>officeTasks()?.features?.snapshot(a,{feature:'bizplan',departmentId:dept.id})??null);}catch{snap=null;}
    const read=snap?.ok?snap.read:null;
    if(!read||read.status==='failed'||!Array.isArray(read.paragraphs)||!read.paragraphs.length)continue;
    const at=readTime(read);if(!best||at>best.at)best={at,snap};
  }
  return best?best.snap:null;
}
// GA7: 작업 지침 내보내기도 정본 병합 결과를 먼저 읽어 부서 없는 설치판 회원과 정본 수정 회원의 내용을 모두 반영한다
async function solioExportBizplanView(){
  const C=require('./solio-design-common.cjs');const who=C.loginOf(accountStatus);
  if(who){
    try{
      const {resolveMergedPlan}=require('./solio-canon.cjs');
      const merged=await resolveMergedPlan({userData:app.getPath('userData'),member:who.id,current:()=>C.sameLogin(accountStatus,who)});
      if(merged?.profile?.fields){
        const labels=[['title','사업명'],['overview','개요'],['industry','업종'],['targetCustomers','대상 고객'],['products','상품'],['differentiators','차별점']];
        const paragraphs=[];
        for(const [k,label] of labels){
          const list=Array.isArray(merged.profile.fields[k])?merged.profile.fields[k].filter(x=>x?.status==='known'&&typeof x.value==='string'&&x.value.trim()):[];
          // r5 GA10: title 배열은 [브랜드 이름, 한 줄 소개]를 담으므로 사업명에는 첫 값만 쓰고 소개는 개요에서 한 번만 내보낸다
          const picked=k==='title'?list.slice(0,1):list;
          for(const item of picked)paragraphs.push(`${label}: ${item.value.trim()}`);
        }
        if(paragraphs.length)return {ok:true,read:{status:'done',paragraphs}};
      }
    }catch{}
  }
  return solioBizplanView();
}
function solioExport(){return solioExportService??=require('./solio-export-desktop.cjs').createDesktopSolioExport({userData:app.getPath('userData'),getAuthState:accountStatus,getWindow:()=>window,dialog,shell,getOfficeSnapshot:solioOfficeView,getBizplanSnapshot:solioExportBizplanView});}
// 2단계(12-07): 칸별 기기 암호화(safeStorage) · 서버 동기화(SYNK ID 토큰) · 동봉 Node 런타임(서명된 runtime.json 핀)
function solioMotif(){return solioMotifService??=require('./solio-motif-desktop.cjs').createDesktopSolioMotif({userData:app.getPath('userData'),getAuthState:accountStatus,packaged,onChanged:()=>sendDesktop('synk:solio-motif-changed'),
  safeStorage,getAccessToken:()=>auth.getAccessToken(),fetcher:typeof globalThis.fetch==='function'?globalThis.fetch.bind(globalThis):null,resourcesPath:process.resourcesPath,motifNodeSha256:runtime.motifNodeSha256||null});}
// Solio Pick 1단계(WaveA_정밀계약_20261209.md 1절): 회원 · 칸 · self/client_<id> 스코프별 블라인드 비교와 취향 기준표. 모티프는 공개 API 넷만 await 없이 동기 화살표로 넘겨 같은 틱의 로그인 상태를 본다(solio-pick-motif-bridge.cjs)
let solioPickService=null,solioPickAuthKey='';
const solioPickKeyOf=s=>{const id=s?.signedIn===true?s.account?.synk_user_id:renewingAccount();return typeof id==='string'&&id?`${id}:${s?.sessionGeneration}`:'';};
function solioPick(){if(!solioPickService){solioPickAuthKey=solioPickKeyOf(accountStatus());solioPickService=require('./solio-pick-engine.cjs').createSolioPickHost({userData:app.getPath('userData'),getAuthState:accountStatus,
  motif:{snapshot:i=>solioMotif().snapshot(i),upsertOverlay:i=>solioMotif().upsertOverlay(i),deleteOverlay:i=>solioMotif().deleteOverlay(i),feedbackTone:i=>solioMotif().feedbackTone(i)}});}return solioPickService;}
const SOLIO_PICK_CHANNELS=Object.freeze({snapshot:'snapshot',startSession:'start-session',recordVote:'record-vote',applyRubricRule:'apply-rubric-rule',unlinkMotifRule:'unlink-motif-rule',toggleRubricPin:'toggle-rubric-pin',deleteRubricRule:'delete-rubric-rule',clearHistory:'clear-history'});
const SOLIO_MOTIF_ACTIONS=new Set(['setCompartment','selectCategory','applyDirectText','cancelCategorySwitch','declareCore','upsertOverlay','deleteOverlay','updatePersonaAxis','feedbackTone','setHonorific','confirmWeeklyCard','rollbackWeeklyCard','answerExplore','approveQuarantine','rejectQuarantine','deleteEvent','unblockTopic','updateConsent','confirmUnder14','dismissUnder14','requestWipe','cancelWipe','finalizeWipe','setCompanySync','previewBrief','bindMcp','unbindMcp','rotateToken','recordCopiedCard','generateCatalyst','acceptCatalyst','editCatalystDraft','markCatalystUsed','dismissCatalyst','setCloudSync','syncNow','rotateEncryptionKey','enableE2eSync','disableE2eSync','unlockE2eSync','manageRemoteMcp']);
// 솔리오 사업계획서 정본과 디자인실(설계 2026-12-08): 개발판이 아니어도 돈다. 시안은 이 PC의 구독 도구가 먼저, 없으면 회원의 API 키로 만든다(solio-design-llm.cjs).
// 디자인실 본체는 로그인한 동안 로컬 소켓을 열어 외부 코딩 도구(MCP)의 요청을 받는다. 렌더러에는 경로를 보내지 않는다(solio-design-desktop.cjs)
let solioCanonService=null,solioDesignService=null,solioDesignLlm=null;
// 디자인실 소켓 시작 상태(GA15): 실패를 버리지 않고 남긴다. 아직 시작되지 않았으면 다음 solioDesign() 호출이 다시 시작한다
let solioDesignStarted=false,solioDesignStarting=null,solioDesignStartError=null;
function solioDesignStart(service){
  if(solioDesignStarted||solioDesignStarting||!service||typeof service.start!=='function')return solioDesignStarting;
  solioDesignStarting=Promise.resolve().then(()=>service.start()).then(result=>{
    if(result&&result.ok===false)throw Object.assign(new Error('solio design start failed'),{code:typeof result.code==='string'?result.code:'START_FAILED'});
    if(service===solioDesignService){solioDesignStarted=true;solioDesignStartError=null;}
  }).catch(error=>{
    const code=typeof error?.code==='string'&&/^[A-Z_]{1,40}$/.test(error.code)?error.code:'START_FAILED';
    if(service===solioDesignService)solioDesignStartError={code,at:Date.now()};
    console.warn('[solio-design] start failed:',code);
  }).finally(()=>{solioDesignStarting=null;});
  return solioDesignStarting;
}
const SOLIO_CANON_ACTIONS=new Set(['noticeBoard','save','importBizplan','guideDraft','strengthen','revert','exportMarkdown','sendToBizplan','compareNotice']);
const SOLIO_CANON_MUTATING=new Set(['noticeBoard','save','importBizplan','guideDraft','strengthen','revert','sendToBizplan']);
const SOLIO_DESIGN_ACTIONS=new Set(['generate','selectDraft','revise','revert','exportHtml','exportReact','checkSlop','setPreference','brandGenerate','brandConfirm','brandImportOffice','refsSelect','refsApplyPreset','refsAutoPick','refsAdd','refsRemove','packGenerate','packUpdate','packExport','mcpConnect','mcpDisconnect','mcpRotateToken','mcpSkillText','mcpSaveSkill']);
const SOLIO_DESIGN_MUTATING=new Set(['generate','selectDraft','revise','revert','setPreference','brandGenerate','brandConfirm','brandImportOffice','refsSelect','refsApplyPreset','refsAutoPick','refsAdd','refsRemove','packGenerate','packUpdate','mcpConnect','mcpDisconnect','mcpRotateToken']);
function solioDesignAi(){return solioDesignLlm??=require('./solio-design-llm.cjs').createDesignLlm({subscriptions,getByokApp:()=>solioByok()});}
function noticeInstallOwner(){
  if(!packaged||!appLocationReady||runtime.clientId!=='platform'||smoke||app.isReady?.()!==true)return false;
  if(process.platform!=='win32')return true;
  try{
    const programs=resolveProgramRoot({platform:process.platform,env:process.env,getHome:()=>app.getPath('home')});
    const name=current.executableName;
    const expected=path.join(programs,name,name+'.exe');
    const real=require('node:fs').realpathSync.native;
    return path.normalize(process.execPath).toLowerCase()===expected.toLowerCase()&&
      real(process.execPath).toLowerCase()===path.join(real(programs),name,name+'.exe').toLowerCase();
  }catch{return false;}
}
// 일정 이력은 동일 회원의 치프 칸 아래 보관한다. 외부에는 제목, 장소, 메모가 나가지 않는다.
let agendaService=null;
function solioAgenda(){
  if(agendaService)return agendaService;
  const available=()=>noticeInstallOwner()&&Notification.isSupported()&&quitSequence.accepting();
  agendaService=require('./solio-agenda.cjs').createAgenda({
    userData:app.getPath('userData'),getAuthState:accountStatus,safeStorage,openExternal:url=>shell.openExternal(url),
    identity:()=>auth.identity(),canon:()=>solioCanon().snapshot(),ready:()=>quitSequence.accepting(),
    canNotify:available,notify:({kind,compartment})=>{
      if(!available())return false;
      const body={morning:'오늘 일정과 준비할 일을 확인하세요.',departure:'예정한 출발 시각입니다.',
        soon:'곧 적어 두신 일정이 있습니다.',start:'약속 시간이 되었습니다.',task:'미리 챙길 자료가 있습니다.',test:'일정 알림이 켜져 있습니다.'}[kind];
      if(!body)return false;
      const n=new Notification({title:'솔리오 일정',body:compartment==='personal'&&kind!=='test'?'개인 일정을 확인하세요.':body});
      n.on('click',()=>{if(quitSequence.accepting())requestPlatformWindow();});
      n.show();return n;
    }
  });
  return agendaService;
}
// 저녁달. 하루 끝에 한 말을 담고, 달에 대고 한 말을 이 PC 안에서 받아 적는다
let moonService=null;
function solioMoon(){
  return moonService??=require('./solio-moon.cjs').createMoon({userData:app.getPath('userData'),getAuthState:accountStatus,safeStorage,
    stt:process.platform==='win32'&&process.arch==='x64'?phoneCallStt():null,ready:()=>quitSequence.accepting()});
}
function checkAgenda(){
  if(!noticeInstallOwner()||!auth||!quitSequence.accepting())return;
  try{writeGuard.outside(()=>void solioAgenda().tick().catch(()=>{}));}catch{}
}
function checkSolioDeadlines(){
  if(!noticeInstallOwner())return;
  try{if(accountStatus()?.signedIn===true)void solioCanon().checkNoticeDeadlines().catch(()=>{});}catch{}
}
function solioCanon(){return solioCanonService??=require('./solio-canon.cjs').createSolioCanon({userData:app.getPath('userData'),getAuthState:accountStatus,getLlm:solioDesignAi,saveFile:officeSaveFeatureFile,
  openNotice:url=>noticeOpener(url,BIZINFO_SOURCES),notifyDeadline:()=>{
    if(!noticeInstallOwner()||!Notification.isSupported())return false;
    new Notification({title:'솔리오',body:'마감이 가까운 공고가 있습니다. 저장한 준비 목록을 확인하세요.',silent:true}).show();
    return true;
  },
  bizplanPlace:(account,paths)=>solioBizplan().act(account,'drop',{paths}),onChanged:()=>sendDesktop('synk:solio-canon-changed')});}
// 솔리오가 정해진 때에 스스로 하는 일(12-17). 언제 얼마나 하는지는 회사 서버가 정하고, 이 PC에는 켜고 끈 값과 찾은 줄만 남는다(solio-bots.cjs).
// 시계는 창을 열지 않은 동안에도 간다. 설치한 앱 하나만 돌아야 같은 일을 두 번 하지 않는다. 소스 실행은 자료 폴더가 따로라 그대로 돈다
let solioBotsService=null,solioBotsWake=null;
function solioBots(){
  if(solioBotsService)return solioBotsService;
  const {detail}=require('./solio-notice-source.cjs');
  return solioBotsService=require('./solio-bots.cjs').createSolioBots({
    userData:app.getPath('userData'),getAuthState:accountStatus,
    server:require('./solio-work-server.cjs').createWorkServer({getAccessToken:()=>auth.getAccessToken(),fetcher:typeof globalThis.fetch==='function'?globalThis.fetch.bind(globalThis):null}),
    reader:require('./solio-bot-notices.cjs').createNoticeReader({fetcher:require('./office-page-fetch.cjs').createPageFetcher()}),
    canon:()=>solioCanon().snapshot(),openSource:no=>noticeOpener(detail(no),BIZINFO_SOURCES),
    available:()=>quitSequence.accepting()&&(!packaged||noticeInstallOwner()),changed:()=>sendDesktop('synk:solio-bots-changed')
  });
}
function startSolioBots(){
  if(runtime.clientId!=='platform'||smoke||solioBotsWake)return;
  solioBotsWake=()=>solioBotsService?.poke();
  app.once('will-quit',()=>solioBotsService?.close());
  // 이 일이 서지 못해도 창은 떠야 한다
  try{require('electron').powerMonitor.on('resume',solioBotsWake);}catch{}
  try{writeGuard.outside(solioBots);}catch{}
}
// 솔리오 표준에서 저절로 도는 일이 모두 지나는 한 길. 설치한 앱 하나만, 회원이 있고, 계정을 바꾸거나 자료를 지우거나 앱을 끄는 중이 아닐 때만 돈다
// cause: clock 1분 시계, open 켰을 때와 PC가 깨어났을 때, back 솔리오 창으로 돌아오심, edit 적으신 뒤, 그 밖은 바깥에서 난 사건(accounts, keys, update, backup)
function stdRound(cause='clock'){
  if(runtime.clientId!=='platform'||smoke||packaged&&!noticeInstallOwner())return;
  return writeGuard.tick({product:'std',compartment:writeGuard.NO_COMPARTMENT},async()=>{
    const at=writeGuard.scopeTarget(writeGuard.current());
    if(at&&!writeGuard.deleting(at)&&!lifecycle.switching()&&quitSequence.accepting())await registry.service('std')?.tick(cause);
  }).catch(()=>{});
}
function startStandard(){
  if(runtime.clientId!=='platform'||smoke)return;
  const {setTimeout:after,setInterval:every}=require('node:timers');
  let soon=null,settled=null;
  const open=()=>{clearTimeout(soon);soon=after(()=>stdRound('open'),8000);soon.unref?.();};
  every(()=>stdRound(),60*1000).unref?.();
  // 로그인이 자리 잡을 때마다 한 번. 토큰만 새로 받은 것은 같은 열쇠라 세지 않는다
  lifecycle.onAnnounced(key=>{if(key.member&&!lifecycle.sameKey(key,settled))open();settled=key;});
  open();
  try{require('electron').powerMonitor.on('resume',open);}catch{}
}
// 솔리오 요금제와 크레딧(2단계 설계 10장). 값과 장부는 회사 서버에만 있고, 이 PC는 받은 상태를 잠깐 들고 있다가 화면에 건넨다(solio-plan.cjs).
// 카드 등록 쪽과 약관은 서버가 준 synk.im 주소만 기본 브라우저로 연다. 이 PC에 회원 자료를 두지 않는다
let solioPlanService=null;
function solioPlan(){
  if(solioPlanService)return solioPlanService;
  solioPlanService=require('./solio-plan.cjs').createSolioPlan({getAuthState:accountStatus,getAccessToken:()=>auth.getAccessToken(),
    fetcher:typeof globalThis.fetch==='function'?globalThis.fetch.bind(globalThis):null,openExternal:url=>shell.openExternal(url),changed:()=>sendDesktop('synk:solio-plan-changed')});
  app.once('will-quit',()=>solioPlanService?.dispose());
  return solioPlanService;
}
// 솔리오 맡기기(3단계 설계 10장). 의뢰와 맡아 둔 크레딧은 회사 서버에만 있고, 이 PC는 받은 상태를 잠깐 들고 있다가 화면에 건넨다(solio-hand.cjs).
// 바꾸는 부탁의 요청 번호는 본체가 붙이고, 결과물은 서버가 준 주소를 정해 둔 곳인지 다시 본 뒤에만 기본 브라우저로 연다
let solioHandService=null;
function solioHand(){
  if(solioHandService)return solioHandService;
  solioHandService=require('./solio-hand.cjs').createSolioHand({getAuthState:accountStatus,getAccessToken:()=>auth.getAccessToken(),
    fetcher:typeof globalThis.fetch==='function'?globalThis.fetch.bind(globalThis):null,openExternal:url=>shell.openExternal(url),changed:()=>sendDesktop('synk:solio-hand-changed')});
  app.once('will-quit',()=>solioHandService?.dispose());
  return solioHandService;
}
function solioDesign(){if(!solioDesignService){solioDesignService=require('./solio-design-desktop.cjs').createDesktopSolioDesign({userData:app.getPath('userData'),getAuthState:accountStatus,getByokApp:()=>solioByok(),
  subscriptions,saveFile:officeSaveFeatureFile,solioCanon:solioCanon(),packaged,deps:{llm:solioDesignAi()},onChanged:()=>sendDesktop('synk:solio-design-changed')});}if(!solioDesignStarted)void solioDesignStart(solioDesignService);return solioDesignService;}
function solioDesignAccountChanged(state){if(runtime.clientId!=='platform'||smoke)return;checkSolioDeadlines();try{(solioDesignService??(state?.signedIn===true?solioDesign():null))?.accountChanged();}catch{}}
const solioActInput=input=>input===undefined||input===null?{}:input&&typeof input==='object'&&!Array.isArray(input)?input:null;
// 솔리오 치프 1단계(12-08): 목표 한 줄로 부서 실무 기능(snapshot · act)을 묶어 돌린다. 하위 기능 · 부서 · 개인화 요청은 이 본체가 넣어 준 것만 쓴다
let solioChiefService=null;
const solioChiefFail=code=>Object.assign(new Error(code),{code});
const SOLIO_CHIEF_NA={ok:false,code:'NOT_AVAILABLE'};
// 칸에 속한 부서만. 사무실 부서는 회사 공간 것이고, 개인 공간에는 개인 공간으로 표시한 부서만 준다
async function solioChiefDepts(a,compartment){const s=await (await office()).snapshot(a);const list=s?.available&&Array.isArray(s.departments)?s.departments:[];if(compartment==='personal')return list.filter(d=>d?.compartment==='personal');if(compartment==='company')return list.filter(d=>d?.compartment!=='personal');return [];}
// 그 칸의 최신 부서 객체(없거나 조회 실패면 null). act 직전 금지 사항도 이 최신 객체로 다시 본다
const solioChiefDept=async(a,departmentId,compartment)=>{try{return (await solioChiefDepts(a,compartment)).find(d=>d?.id===departmentId)??null;}catch{return null;}};
const solioChiefDeptOk=async(a,departmentId,compartment)=>!!await solioChiefDept(a,departmentId,compartment);
// 계획 · 초안 검수 차례: 손님 PC의 로컬 CLI로 도구 없는 구조화 답 한 번. 회원 · 칸별 일회용 빈 폴더에서, 허용 목록의 환경변수만 건넨다.
// prompt는 글자이거나 고른 CLI(provider)를 받아 글자를 돌려주는 함수다(그 CLI에 동의한 개인화만 넣을 때)
// alive: 치프 실행기가 건네는 울타리(지우기 · 로그인 전환 뒤 거짓). 임시 폴더를 만들기 전과 CLI가 도는 동안 0.5초마다 보고, 거짓이면 멈춘다(5회차 카본 A2)
async function solioChiefSchemaTurn({account,nodeId,prompt,schema,compartment,timeoutMs=45000,alive=null}){
  const same=()=>officeSameLogin(account)&&(typeof alive!=='function'||alive()===true);
  // 멈춘 까닭을 나눈다: 로그인이 바뀌었으면 AUTH_CHANGED, 같은 로그인에서 지웠으면 CHIEF_WIPED(6회차 카본 A1)
  const check=()=>{if(!officeSameLogin(account))throw solioChiefFail('AUTH_CHANGED');if(typeof alive==='function'&&alive()!==true)throw solioChiefFail('CHIEF_WIPED');};
  check();
  if(compartment!=='personal'&&compartment!=='company')throw solioChiefFail('VALUE');
  if(!officeTasks())throw solioChiefFail('NO_CLI');
  const rt=require('./office-task-runtime.cjs');
  // 사무실 출구 정책: 사무실을 쓸 수 있는 회원이고 이 PC의 직원 실행기를 가진 회원이며, 저장된 실행 권한을 읽을 수 있을 때만
  const svc=await office();
  if(!await svc.allowed(account)||!await rt.ownsWorkers(app.getPath('userData'),svc,account.synk_user_id))throw solioChiefFail('NOT_ALLOWED');
  let policy=null;try{policy=await solioUserPrefs().executionPolicy(account);}catch{policy={ok:false,code:'STORAGE'};}
  if(policy?.ok===false)throw solioChiefFail('STORAGE');
  check();
  const wf=require('./solio-workflow-config.cjs'),chiefStore=require('./solio-chief-store.cjs');
  const env=chiefStore.buildWhitelistedEnv(process.env);
  const assigned=n=>solioWorkflow().assignedModel(account,n);
  const picks=[];
  for(const p of ['claude','codex'])picks.push({p,o:await wf.resolveWorkflowTurnOptions(assigned,nodeId,p,{})});
  // 손님이 그 자리에 고른 회사가 먼저, 고르지 않았으면 설치된 claude, 그다음 codex
  const order=[...picks.filter(x=>Object.keys(x.o).length),...picks.filter(x=>!Object.keys(x.o).length)];
  let provider=null,file=null,opts={};
  for(const x of order){try{file=await rt.native(x.p,env);provider=x.p;opts=x.o;break;}catch{}}
  if(!file)throw solioChiefFail('NO_CLI');
  check();
  const text=typeof prompt==='function'?await prompt(provider,policy):prompt;
  if(typeof text!=='string')throw solioChiefFail('AUTH_CHANGED');
  check();
  // 부를 때마다 새로 만드는 회원 · 칸 전용 폴더(링크 · 정션 검사를 지난다). 끝나면 지운다
  let cwd;
  try{cwd=await solioChief().store.ensureTempRunDir(chiefStore.memberHashOf(account.synk_user_id),compartment);}catch{throw solioChiefFail('FOLDER');}
  // 폴더를 만드는 사이 지웠거나 로그인이 바뀌었으면 CLI를 띄우지 않고 방금 만든 폴더를 걷는다
  try{check();}catch(e){await fs.promises.rm(cwd,{recursive:true,force:true}).catch(()=>{});throw e;}
  const ac=new AbortController(),timer=setTimeout(()=>ac.abort(),timeoutMs);timer.unref?.();
  const watch=setInterval(()=>{if(!same())ac.abort();},500);watch.unref?.();
  try{
    const out=await rt.featureRun({spec:{id:require('node:crypto').randomUUID(),feature:'solio-chief',provider,alsoProviders:[]},hooks:{signal:ac.signal},file,env,cwd,
      run:tools=>tools.turn(text,schema,{...opts,timeoutMs,signal:ac.signal,allow:same})});
    check();
    return typeof out==='string'?JSON.parse(out):out;
    // 울타리가 멈춘(abort) CLI의 예외도 그 까닭(로그인 바뀜 · 지움)으로 바꿔 올린다
  }catch(e){check();throw e;}finally{clearTimeout(timer);clearInterval(watch);await fs.promises.rm(cwd,{recursive:true,force:true}).catch(()=>{});}
}
// strict 구조화 답(OpenAI strict · Claude --json-schema)이 함께 받도록 args의 열쇠를 모두 적고 모두 필수로 두되 null을 허용한다(null 열쇠는 계획기에 넘기기 전에 뺀다)
const SOLIO_CHIEF_ARG_KEYS=['query','channel','source','provider','requestId','draftId','to','rootId','paths','checks','pageId','sender','subject','incomingText',
  'brandName','work','target','audienceMood','avoidColors','readId','optionId','siteType','goal','pagesNote','instruction','proceedWithoutReferences'];
const SOLIO_CHIEF_ARGS_SCHEMA={type:'object',additionalProperties:false,required:SOLIO_CHIEF_ARG_KEYS,
  properties:Object.fromEntries(SOLIO_CHIEF_ARG_KEYS.map(k=>[k,['paths','checks'].includes(k)?{type:['array','null'],items:{type:'string'}}:k==='proceedWithoutReferences'?{type:['boolean','null']}:{type:['string','null']}]))};
// 결제 · 충전 · SNS 게시를 시키는 목표는 steps를 비우고 outOfScope로 답한다(계획기가 수동 안내로 멈춘다: 5회차 GB9 · GB10)
const SOLIO_CHIEF_PLAN_SCHEMA={type:'object',additionalProperties:false,required:['steps','outOfScope'],properties:{outOfScope:{type:'boolean'},steps:{type:'array',minItems:0,maxItems:5,items:{type:'object',additionalProperties:false,
  required:['stepId','capability','method','action','dependsOn','departmentId','args'],properties:{stepId:{type:'string'},capability:{type:'string'},method:{type:'string',enum:['snapshot','act']},
  action:{type:['string','null']},dependsOn:{type:'array',items:{type:'string'}},departmentId:{type:['string','null']},args:SOLIO_CHIEF_ARGS_SCHEMA}}}}};
const SOLIO_CHIEF_REVIEW_SCHEMA={type:'object',additionalProperties:false,required:['ok','reason'],properties:{ok:{type:'boolean'},reason:{type:'string'}}};
// 개인화는 계획기가 받은 카드 복사용(card_copy) 브리프를 쓰지 않는다. 고른 CLI에 손님이 동의한 목적지(claude_cli · codex)로 다시 받아 그 항목만 넣는다
// 고위험 차단은 계획을 멈추고, 주의 모드는 계획기에 올려 제한을 강화한다. 첫 개인화가 3초를 넘겼으면 다시 기다리지 않고, 이 조회도 3초까지만 기다린다
async function solioChiefConsentItems(input,provider){
  if(!officeSameLogin(input?.account))throw solioChiefFail('AUTH_CHANGED');
  if(input?.motifTimedOut===true)return {items:[],caution:false};
  let r,timer;
  try{
    r=await Promise.race([solioMotif().previewBrief({intentEnum:input.compartment==='personal'?'routine_life':'work_biz',taskSummary:input.taskSummary,compartmentId:input.compartment,destinationId:provider==='codex'?'codex':'claude_cli'}),
      new Promise(res=>{timer=setTimeout(()=>res({__timeout:true}),3000);timer.unref?.();})]);
  }catch(e){if(['AUTH_CHANGED','MOTIF_BLOCKED_HIGH_RISK'].includes(e?.code))throw solioChiefFail(e.code);return {items:[],caution:false};}finally{clearTimeout(timer);}
  if(r?.__timeout)return {items:[],caution:false};
  // 계획 AI용 두 번째 개인화 조회도 로그인 바뀜과 고위험 차단을 「개인화 없음」으로 바꾸지 않는다(6회차 GA1, 계획기 readMotif와 같은 규칙)
  if(r?.ok===false&&['AUTH_CHANGED','MOTIF_BLOCKED_HIGH_RISK'].includes(r?.code))throw solioChiefFail(r.code);
  const b=r?.brief&&typeof r.brief==='object'?r.brief:{};
  if(b.blocked_high_risk===true)throw solioChiefFail('MOTIF_BLOCKED_HIGH_RISK');
  const caution=b.caution_mode===true;
  if(caution&&typeof input?.onCaution==='function')input.onCaution();
  if(input?.motifDegraded===true||r?.ok===false||b.degraded_no_brief===true||!Array.isArray(b.items))return {items:[],caution};
  return {items:b.items.slice(0,20),caution};
}
async function solioChiefPlannerTurn(input){
  let caution=false;
  const prompt=async(provider,policy)=>{
    const consent=await solioChiefConsentItems(input,provider);
    if(consent.caution)caution=true;
    const CP=require('./solio-chief-planner.cjs');
    const userGuidance=typeof policy?.guidance==='string'&&policy.guidance.trim()?CP.maskGoal(policy.guidance.trim(),1000):'';
    return ['솔리오 치프의 실행 계획을 만듭니다. 아래 기능 표에 있는 조합만 최대 5단계로 고릅니다.',CP.PLAN_RULES,
      '부서 금지 사항(guidance)과 사용자 보고 지침(userGuidance)에 걸리는 일은 넣지 않습니다. 답장 초안 쓰기(draft-create)는 args에 channel과 incomingText를 꼭 넣습니다.',
      '회사 공간에서 메일 정리, 거래처별 문의 보고, 견적 회신 대기 조회는 auto-reply의 mail-brief 하나만 고릅니다. query에는 목표 글 그대로 넣습니다. 초안이나 발송을 덧붙이지 않습니다.',
      CP.SELECT_RULE,
      '각 단계의 args는 capabilities의 actionArgs에 그 행동으로 적힌 키만 채우고, 나머지 키는 모두 null로 둡니다.',
      '각 행동의 requiredArgs에 적힌 필수 키는 null로 두지 말고 반드시 채웁니다.',
      'JSON만 답합니다.',JSON.stringify({goal:input.taskSummary,compartment:input.compartment,personalization:consent.items,capabilities:input.capabilities,departments:input.departments,guidance:input.guidance,userGuidance,limits:input.limits})].join('\n');
  };
  const r=await solioChiefSchemaTurn({account:input.account,nodeId:'writer',prompt,schema:SOLIO_CHIEF_PLAN_SCHEMA,compartment:input.compartment,alive:input.alive});
  if(!Array.isArray(r?.steps))throw solioChiefFail('PLAN');
  const dropNull=a=>a&&typeof a==='object'&&!Array.isArray(a)?Object.fromEntries(Object.entries(a).filter(([,v])=>v!==null)):a;
  return {steps:r.steps.map(s=>s&&typeof s==='object'?{...s,args:dropNull(s.args)}:s),caution,outOfScope:r?.outOfScope===true};
}
async function solioChiefReviewTurn(input){
  const prompt=['솔리오 치프가 부서 기능으로 만든 초안 결과 요약을 검수합니다. 초안만 만들었고(보내거나 지우거나 게시하지 않았고), 비밀값이 없고, 요청한 기능과 맞으면 ok는 true입니다.',
    'JSON만 답합니다.',JSON.stringify({capability:input.capability,action:input.action,summary:input.summary,structure:input.structure||{}})].join('\n');
  const r=await solioChiefSchemaTurn({account:input.account,nodeId:'reviewFinal',prompt,schema:SOLIO_CHIEF_REVIEW_SCHEMA,compartment:input.compartment,alive:input.alive});
  return {ok:r?.ok===true,reason:typeof r?.reason==='string'?r.reason.slice(0,200):''};
}
// 허용 폴더(allowedFolders)는 넘기지 않는다. 손님이 따로 등록하는 작업 폴더 목록은 없고, 부서마다 손님이 고른 부서 폴더가 경로 인자의 허용 뿌리다.
// 부서 폴더도 userData · 앱 트리 · 오리진 조각 같은 금지 경계는 실경로로 지나야 한다(solio-chief-runtime.cjs deptFolderOpts, 5회차 GA5 · 카본 A1)
function solioChief(){return solioChiefService??=require('./solio-chief-host.cjs').createSolioChiefHost({userData:app.getPath('userData'),getAuthState:accountStatus,appRoot:app.getAppPath(),
  office:{
    mailCounts:(a,id)=>officeReports()?.features?.mailCounts?.(a,id),
    snapshot:async(a,input,scope)=>{if(officeMailOnly&&input?.feature!=='auto-reply')return SOLIO_CHIEF_NA;const f=officeReports()?.features;if(!f)return SOLIO_CHIEF_NA;if(!await solioChiefDeptOk(a,input?.departmentId,scope?.compartment))return {ok:false,code:'NOT_ALLOWED'};const snap=await f.snapshot(a,input);
      if(snap?.brief){const {brief,...rest}=snap;return rest;}
      return snap??SOLIO_CHIEF_NA;},
    // 하위 act()의 빈 답은 그대로 돌려준다(되돌릴 수 없는 행동의 빈 답은 결과 미확정으로 보존한다)
    act:async(a,input,current,scope)=>{if(officeMailOnly&&(input?.feature!=='auto-reply'||input?.action!=='mail-brief'))return SOLIO_CHIEF_NA;const f=officeReports()?.features;if(!f||typeof f.act!=='function')return SOLIO_CHIEF_NA;const dept=await solioChiefDept(a,input?.departmentId,scope?.compartment);if(!dept)return {ok:false,code:'NOT_ALLOWED'};
      // 계획 뒤에 부서 금지 사항이 더해졌으면 방금 읽은 최신 부서로 다시 막는다
      if(require('./solio-chief-planner.cjs').prohibited(dept,input?.feature??input?.capability,input?.action))return {ok:false,code:'CHIEF_DEPARTMENT_PROHIBITED'};
      // 부서 조회를 기다리는 동안 로그아웃 · 계정 전환 · 지우기가 있었으면 act()에 들어가지 않는다
      if(typeof current==='function'&&!current())return {ok:false,code:'AUTH_CHANGED'};return await f.act(a,input,current);}},
  departments:(a,compartment)=>solioChiefDepts(a,compartment),
  attached:dept=>{try{return require('./office-features.cjs').attached(dept).map(f=>f.id);}catch{return null;}},
  motifBrief:async input=>{if(!officeSameLogin(input?.account))return {ok:false,code:'AUTH_CHANGED'};return solioMotif().previewBrief({intentEnum:input.intentEnum,taskSummary:input.taskSummary,compartmentId:input.compartment,destinationId:'card_copy'});},
  plannerTurn:solioChiefPlannerTurn,reviewTurn:solioChiefReviewTurn,
  workflowModel:(a,nodeId)=>solioWorkflow().assignedModel(a,nodeId),
  onProgress:p=>sendDesktop('synk:solio-chief-progress',p,writeGuard.current()?.key??null)});}
const SOLIO_CHIEF_CHANNELS=['snapshot','plan','approvePlan','decideGate','acknowledgeOutcome','cancel','recordReviewMetrics','exportBenchmarkDraft','wipe'];
// 가게 숏폼 제작 1단계(12-08): 회원이 허용받은 회사 부서만 가게로 받는다. 파일 경로는 본체의 네이티브 대화상자에서만 얻고 화면에는 돌려주지 않는다.
// FFmpeg · ffprobe는 앱에 묶은 고정 자리(shortform-ffmpeg)의 바이너리와 pin.json의 SHA-256 고정값만 쓴다(OS PATH를 찾지 않는다)
let solioShortformService=null;
// 설치본은 서명된 runtime.json의 shortformFfmpeg 핀만 믿는다(바이너리 옆 pin.json은 서명 밖이라 보지 않는다). 개발본은 build/shortform-ffmpeg/pin.json을 읽되 라이선스가 비면 빈 목록을 넘겨 검증이 거절하게 둔다
function solioShortformFfmpeg(){const base=app.isPackaged?path.join(process.resourcesPath,'shortform-ffmpeg'):path.join(app.getAppPath(),'build','shortform-ffmpeg');const exe=process.platform==='win32'?'.exe':'';let pins=null,licenses=[];
  if(app.isPackaged){let sealed=null;try{sealed=JSON.parse(fs.readFileSync(path.join(app.getAppPath(),'runtime.json'),'utf8'))?.shortformFfmpeg;}catch{sealed=null;}if(sealed&&typeof sealed==='object'){pins={ffmpeg:sealed.ffmpegSha256,ffprobe:sealed.ffprobeSha256};licenses=Array.isArray(sealed.licenses)?sealed.licenses:[];}}
  else{let pin=null;try{pin=JSON.parse(fs.readFileSync(path.join(base,'pin.json'),'utf8'));}catch{pin=null;}if(pin&&typeof pin==='object'){pins={ffmpeg:pin.ffmpeg,ffprobe:pin.ffprobe};licenses=Array.isArray(pin.licenses)?pin.licenses:[];}}
  return {ffmpegPath:path.join(base,'ffmpeg'+exe),ffprobePath:path.join(base,'ffprobe'+exe),pins,licenses:licenses.filter(x=>x==='LGPL'||x==='GPL'),systemRoot:process.env.SystemRoot||null};}
// macOS 2단계: 내보내기 불변 잠금 도우미(resources/shortform-maclock/shortform-maclock)는 서명된 runtime.json의 shortformMaclockSha256 봉인값과 같을 때만 띄운다.
// macOS가 아니거나 개발본 · 봉인값이 없으면 null(잠금 없음 → 내보내기는 EXPORT_LOCK_UNSUPPORTED로 멈춘다)
function solioShortformMaclock(){if(process.platform!=='darwin'||!app.isPackaged)return null;let sealed=null;try{sealed=JSON.parse(fs.readFileSync(path.join(app.getAppPath(),'runtime.json'),'utf8'))?.shortformMaclockSha256;}catch{sealed=null;}
  if(typeof sealed!=='string'||!/^[a-f0-9]{64}$/.test(sealed))return null;return {binaryPath:path.join(process.resourcesPath,'shortform-maclock','shortform-maclock'),expectedSha256:sealed};}
const SOLIO_SHORTFORM_COPY_SCHEMA={type:'object',additionalProperties:false,required:['captions'],properties:{captions:{type:'array',maxItems:6,items:{type:'string'}}}};
/* 선택형 AI 문구 다듬기: 가게 글(소개 · 가게명 · 사실)만 writer 차례로 보낸다. 그림은 보내지 않는다 */
async function solioShortformAiCopy(account,{brief,brandName,facts,preset,count}){
  const lines=[`가게 이름: ${brandName}`,`한 줄 소개: ${brief}`,...Object.entries(facts||{}).map(([k,v])=>`${k}: ${v}`)];
  const prompt=`아래 가게 정보로 15초 세로 홍보 영상 자막 ${count}줄을 한국어로 쓴다. 홍보 틀은 ${preset}이다. 각 줄은 24글자 이하이고, 아래에 없는 숫자나 가격은 절대 쓰지 않는다. 메뉴 이름과 가격 줄은 적힌 글자를 그대로 넣는다.\n${lines.join('\n')}`;
  const r=await solioChiefSchemaTurn({account,nodeId:'writer',prompt,schema:SOLIO_SHORTFORM_COPY_SCHEMA,compartment:'company'});
  return Array.isArray(r?.captions)?r.captions.filter(x=>typeof x==='string').slice(0,count):null;}
function solioShortform(){return solioShortformService??=require('./solio-shortform-host.cjs').createSolioShortformHost({userData:app.getPath('userData'),getAuthState:accountStatus,appRoot:app.getAppPath(),repoRoot:app.isPackaged?null:path.dirname(app.getAppPath()),
  departments:a=>solioChiefDepts(a,'company'),
  brandSnapshot:async(a,input)=>{const f=officeTasks()?.features;if(!f||typeof f.snapshot!=='function')return null;return f.snapshot(a,input);},
  aiCopy:solioShortformAiCopy,
  dialog:{
    open:async({filters})=>{if(!window||window.isDestroyed())return null;const r=await dialog.showOpenDialog(window,{properties:['openFile'],filters});const f=r&&!r.canceled&&Array.isArray(r.filePaths)?r.filePaths[0]:null;return typeof f==='string'&&path.isAbsolute(f)?f:null;},
    save:async({defaultName,kind})=>{if(!window||window.isDestroyed())return null;const r=await dialog.showSaveDialog(window,{defaultPath:defaultName,filters:kind==='draft'?[{name:'JSON',extensions:['json']}]:[{name:'MP4',extensions:['mp4']}]});return r&&!r.canceled&&typeof r.filePath==='string'&&path.isAbsolute(r.filePath)?r.filePath:null;}},
  ffmpeg:solioShortformFfmpeg(),
  maclock:solioShortformMaclock(),
  onProgress:p=>sendDesktop('synk:solio-shortform-progress',p,writeGuard.current()?.key??null)});}
const SOLIO_SHORTFORM_CHANNELS=['snapshot','saveAsset','deleteAsset','plan','render','reviseText','confirmPlatformAiDisclosure','exportVideo','exportBenchmarkDraft','cancel','wipe','dismissNotice'];
function pcAudit(){return pcAuditService??=require('./pc-audit-desktop.cjs').createDesktopPcAudit({getAuthState:accountStatus,shell,platform:process.platform,onChanged:()=>sendDesktop('synk:pc-audit-changed')});}
// 솔리오 점검실 · 사무실 원클릭(12-07): AI 도구 연결 · PC 위생 점검, 사무실 최신화, 사이트 생존 점검. 회원은 각 서비스가 getAuthState(accountStatus)에서 시작과 끝에 다시 읽는다
let oneclickInspectorService=null,opsService=null,phoneCallsService=null,shopHoursService=null;
// 휴대폰 통화 녹음을 이 PC에서 받아써 반복 질문에 더한다(12-18 첫 판, 12-19 4판). Windows x64에서만 쓸 수 있고, 사람이 내 가게에서 켠 계정만 돈다.
// 받아쓰기 파일(solio-call-stt.cjs)은 휴대폰의 녹음 폴더를 처음 찾았을 때 한 번 받고, 녹음은 앱에 동봉한 FFmpeg로 푼다.
// 꺼져 있으면 그 계정이 전에 받아쓴 장부를 지운다. 이 PC 밖으로는 아무것도 보내지 않는다
// 저녁달(solio-moon.cjs)도 같은 받아쓰기를 쓴다. 받는 자리가 하나라 두 손이 한꺼번에 받지 않게 하나만 세운다
let callStt=null;
function phoneCallStt(){
  if(callStt)return callStt;
  const {createKit,createTranscriber}=require('./solio-call-stt.cjs'),ff=solioShortformFfmpeg();
  return callStt=createTranscriber({kit:createKit({dir:path.join(app.getPath('userData'),'SolioCallStt')}),ffmpeg:{path:ff.ffmpegPath,sha256:ff.pins?.ffmpeg},topics:require('./solio-phone-calls.cjs').askedTopics});
}
function phoneCalls(){
  return phoneCallsService??=require('./solio-phone-calls.cjs').createPhoneCalls({userData:app.getPath('userData'),getAuthState:accountStatus,
    stt:phoneCallStt(),enabled:()=>process.platform==='win32'&&process.arch==='x64',onChanged:()=>sendDesktop('synk:solio-calls-changed')});
}
// 영업시간과 쉬는 날(12-24). 가게 업무와 견적 비서가 이 한 벌을 함께 쓴다. 파일은 가게 업무의 자리라, 견적 비서에서 적을 때도 그 자리의 부름으로 적는다
function shopHours(){return shopHoursService??=require('./solio-shop-hours.cjs').createShopHours({userData:app.getPath('userData'),getAuthState:accountStatus});}
async function saveShopHours(value,today){
  const saved=await handWiredCall('synk:solio-ops-run',[],()=>shopHours().save(value,today));
  if(saved?.ok===false)throw Object.assign(Error(saved.code),{code:saved.code});
  estimateWindow?.refresh();
  return saved;
}
// 가게 장부와 부가세(12-19): 홈택스와 은행에서 받은 파일을 이 PC에서 읽어 장부로 적는다. 자료는 이 PC의 이 계정 폴더에만 두고 밖으로 보내지 않는다.
// 신고서를 내거나 메일과 카카오톡을 보내는 일은 사람이 한다. 여기서는 창과 폴더를 열어 줄 뿐이다
let solioTaxService=null;
function solioTax(){
  if(solioTaxService)return solioTaxService;
  solioTaxService=require('./solio-tax-desktop.cjs').createSolioTax({userData:app.getPath('userData'),getAuthState:accountStatus,
    chooseFiles:async({title='홈택스와 은행에서 받은 파일',name='엑셀, CSV, 웹 문서 표',ext=['xls','xlsx','csv','html','htm']}={})=>{if(!window||window.isDestroyed())return null;const r=await dialog.showOpenDialog(window,{title,properties:['openFile','multiSelections'],filters:[{name,extensions:ext}]});return r.canceled?null:r.filePaths;},
    readPicture:()=>{const picture=clipboard.readImage();return picture.isEmpty()?null:picture.toPNG();},
    openPath:dir=>shell.openPath(dir),showFile:file=>shell.showItemInFolder(file),openExternal:url=>shell.openExternal(url),copy:text=>{void copyCatch.own(text);return clipboard.writeText(text);},downloads:()=>app.getPath('downloads'),
    readProducts:async()=>{const r=await handWiredCall('synk:solio-canon-snapshot',[],()=>solioCanon().snapshot());return require('./solio-canon.cjs').canonFieldList(r?.canon?.essence?.products);},
    talkReady:()=>!!app.getApplicationNameForProtocol('kakaotalk://'),openTalk:()=>shell.openExternal('kakaotalk://'),
    onChanged:()=>sendDesktop('synk:solio-tax-changed'),timers:{setInterval,clearInterval}});
  app.once('will-quit',()=>solioTaxService?.close());
  return solioTaxService;
}
// Gmail과 Outlook의 답장은 보내기를 따로 허락한 연결로 보낸다(office-auto-reply-mail-send.cjs). 그 연결이 없는 판이면 빈 목록이다
const officialMail={
  addresses:async()=>{
    const tasks=officeTasks(),account=officeLoginOf(accountStatus());if(!tasks?.mailSend||!account)return [];
    const state=await tasks.mailSend.status(account);
    return (state?.connections||[]).filter(c=>!c.reconnect).map(c=>c.provider+' '+String(c.address).toLowerCase());
  },
  send:async input=>{
    const tasks=officeTasks(),account=officeLoginOf(accountStatus());
    return tasks?.mailSend&&account?tasks.mailSend.sendMessage(account,input):{ok:false,code:'MAIL_NOT_CONNECTED'};
  },
};
// 복사해 두신 손님 글은 켜 두신 회원의 것만, 창이 앞으로 나온 때마다 한 번 본다. 업무 창구를 새로 만들어도 어느 회원이 복사한 글인지는 이어서 안다
const copyCatch=require('./solio-copy-catch.cjs').createCopyCatch({clipboard,focused:()=>!!window&&!window.isDestroyed()&&window.isFocused(),userData:()=>app.getPath('userData')});
function solioOps(){
  return opsService??=require('./solio-ops-host.cjs').createOps({
    // 누른 답장은 본체가 뒤에서 보낸다(solio-reply-desk.cjs). 창이 확인한 계정 대신 지금 계정만 대조하고, 앱을 끄는 중에는 남은 답장을 바로 넘긴다
    replies:{
      mail:(op,input)=>quitSequence.accepting()?handWiredCall('synk:open-estimate',[],()=>estimateWindow?.reply(op,input),'estimate-resume'):estimateWindow?.reply(op,input),
      keep:()=>estimateWindow?.keep(),official:officialMail,quitting:()=>!quitSequence.accepting(),
      open:url=>shell.openExternal(url),
      changed:(say='',id='')=>{
        sendDesktop('synk:solio-ops-changed',say?{say,id}:{});
        // 창을 보고 계시지 않는 사이 답장이 나가지 않았으면 조용히 알린다. 손님 이름이나 글은 싣지 않는다
        if(!say||window&&!window.isDestroyed()&&window.isFocused()||!Notification.isSupported()||!quitSequence.accepting())return;
        const note=new Notification({title:'솔리오 답장',body:say,silent:true});
        note.on('click',()=>{if(quitSequence.accepting())requestPlatformWindow();});note.show();
      },
    },
    copies:copyCatch,
    savePlan:value=>handWiredCall('synk:solio-canon-act',['save',value],()=>solioCanon().save(value)),
    saveHours:saveShopHours,
    cakeInbox:require('./solio-cake-inbox.cjs').cakeClient({getAccessToken:()=>auth.getAccessToken()}),
    setWatch:(enable,key)=>handWiredCall('synk:open-estimate',[],()=>estimateWindow?.setWatch(enable,key)),
    setupMail:install=>handWiredCall('synk:open-estimate',[],()=>install?estimateWindow?.install():estimateWindow?.available()),
    userData:app.getPath('userData'),getAuthState:accountStatus,
    readApp:async()=>{
      const [plan,sites,estimate,calls,hours]=await Promise.allSettled([
        handWiredCall('synk:solio-canon-snapshot',[],()=>solioCanon().snapshot()),
        (async()=>require('./cards/site-watch.cjs').sitesOf(await registry.service('std')?.peek('site-watch')))(),
        handWiredCall('synk:open-estimate',[],()=>estimateWindow?.opsSnapshot()),
        Promise.resolve().then(()=>phoneCalls().snapshot()),
        shopHours().snapshot(),
      ]);
      let orderRules;
      try{
        const {ruleStore,limits}=require('./estimate-chat-rules.cjs');
        const owner=estimateBinding()?.owner;
        if(owner)orderRules=limits(ruleStore(path.join(app.getPath('userData'),'Estimate'),owner).snapshot());
      }catch{orderRules={unavailable:true};}
      return {plan:plan.value,sites:sites.value,estimate:estimate.value,calls:calls.value,orderRules,hours:hours.value};
    },
    marketingVideo:()=>require('./solio-shortform-render.cjs').createFfmpeg(solioShortformFfmpeg()),
    open:dir=>shell.openPath(dir),
    pick:async action=>{
      const held=lifecycle.live(), live=()=>lifecycle.sameKey(lifecycle.live(),held);
      const title=action==='setup'?'새 업무 폴더를 만들 위치':action==='connect'?'기존 업무 폴더 연결':'결과를 저장할 위치';
      const picked=await dialog.showOpenDialog(window,{title,properties:['openDirectory','createDirectory']});
      if(!live()||picked.canceled||!picked.filePaths[0])return null;
      if(action==='export')return {path:picked.filePaths[0]};
      const response=await dialog.showMessageBox(window,{type:'question',buttons:['취소','연결하기'],cancelId:0,defaultId:0,
        message:'이 폴더를 이 계정의 가게 업무에 연결할까요?',
        detail:picked.filePaths[0]+'\n지정된 업무 표와 납품, 원본, 메일, 증빙, 카드, 가게 폴더를 읽고 결과를 별도 폴더에 저장합니다. 손님께 나가는 글은 사장님이 보내기를 누를 때만 나갑니다.',
        checkboxLabel:'등록한 공개 홈페이지와 가게의 예약 및 문의 링크에 접속해 모바일 연결 상태도 확인',checkboxChecked:false});
      return live()&&response.response===1?{path:picked.filePaths[0],online:response.checkboxChecked}:null;
    }
  });
}
const oneclickViewersFile=()=>require('./sns-health.cjs').defaultViewersFile();
// 비밀키 위생이 볼 폴더: 이 회원 사무실의 부서 폴더와 등록 폴더. 사무실을 쓰지 않는 회원은 빈 목록(점검할 폴더 없음)이다
async function oneclickOfficeRoots(){let view;try{view=await officeCall((service,account)=>service.snapshot(account));}catch{return null;}if(view?.ok===false&&['NOT_AVAILABLE','NOT_ALLOWED','LAUNCHER_ONLY','SIGN_IN_REQUIRED'].includes(view.code))return [];if(!view||view.ok===false)return null;if(!view.available)return [];return [...(Array.isArray(view.departments)?view.departments.map(d=>d?.folder):[]),...(Array.isArray(view.roots?.added)?view.roots.added:[])].filter(f=>typeof f==='string');}
async function oneclickSubscriptions(){const service=subscriptions();if(!service)return null;try{return await service.snapshot({});}catch{return null;}}
function oneclickInspector(){return oneclickInspectorService??=require('./oneclick-inspector.cjs').createOneclickInspector({getAuthState:accountStatus,getOfficeRoots:oneclickOfficeRoots,getSubscriptionsSnapshot:oneclickSubscriptions,isPackaged:packaged,env:process.env,platform:process.platform,viewersFile:oneclickViewersFile(),onChanged:()=>sendDesktop('synk:oneclick-inspect-changed')});}
// 솔리오 신규 4기능(12-04): 보고 스타일 · 실행 권한(기본 6), 워크플로우 지도(유료 9), 직원 규칙 · MD(유료 3). 회원은 각 호스트가 getAuthState(accountStatus)에서 다시 읽는다
let solioUserPrefsService=null,solioWorkflowService=null,officeRulesService=null;
function solioUserPrefs(){return solioUserPrefsService??=require('./solio-user-prefs.cjs').createSolioUserPrefs({userData:app.getPath('userData'),getAuthState:accountStatus,onChanged:()=>sendDesktop('synk:solio-prefs-changed'),
  ownedSets:()=>!packaged&&fs.existsSync(path.join(__dirname,'../assets/office-mini/room_bakery.webp'))?['bakery']:[]});} // 사무실의 파는 방과 옷(12-25). 아직 팔지 않아 설치판에는 없고, 개발판에서 그림을 가져다 둔 때만 입혀 본다. 팔 때는 회원 번호를 받아 서버의 산 기록을 돌려준다
// 워크플로우 지도가 보는 구독 연결: 회사별로 지금 읽기가 정상인 줄이 있는지 참 · 거짓만 넘긴다(이메일 · 비밀값은 넘기지 않는다). 판을 못 읽으면 모름(null)이다
async function solioWorkflowConnected(){
  const service=subscriptions();if(!service)return null;
  let snap=null;try{snap=await service.snapshot({});}catch{snap=null;}
  const rows=snap?.ok!==false&&Array.isArray(snap?.rows)?snap.rows:null;if(!rows)return null;
  return Object.fromEntries(['claude','gpt','gemini'].map(v=>[v,rows.some(r=>r&&r.service===v&&r.state==='ok')]));
}
// 유료 기능: 사무실 · 계기판과 같은 이용 허용 목록(viewers.json)을 본다
async function solioWorkflowAllowed(account){if(officeOff())return false;const service=await office();return await service.allowed(account);}
function solioWorkflow(){return solioWorkflowService??=require('./solio-workflow-config.cjs').createSolioWorkflowConfig({userData:app.getPath('userData'),getAuthState:accountStatus,getSubscriptions:solioWorkflowConnected,allowed:solioWorkflowAllowed,onChanged:()=>sendDesktop('synk:solio-workflow-changed')});}
// 직원 규칙은 사무실 서비스의 저장소 차례(office.cjs → office-store)로만 부서를 읽고 고친다. 같은 office.json을 다른 줄에서 덮지 않게 한다
function officeRules(){return officeRulesService??=require('./office-employee-rules.cjs').createOfficeEmployeeRules({getAuthState:accountStatus,solioUserPrefs:solioUserPrefs(),onChanged:()=>sendDesktop('synk:office-rules-changed'),
  officeStore:{
    read:async(_memberId,{account})=>{const view=await (await office()).snapshot(account);if(view?.ok===false)return view;return view?.available?{ok:true,data:{departments:view.departments}}:{ok:false,code:'NOT_ALLOWED'};},
    saveDepartment:async(_memberId,input,{account,expect}={})=>{const r=await (await office()).saveDepartment(input,account,typeof expect==='function'?{expect}:null);if(r?.ok)sendDesktop('synk:office-changed');return r;},
  }});}
// 만들 때 지금 로그인으로 초기화하고 isCurrent로 매번 다시 본다. 로그아웃(로그인 없음) 뒤에는 이전 회원의 기계를 돌리지 않는다(R2A-P0-1)
function officeHandoff(){if(runtime.clientId!=='platform'||smoke)return null;if(!officeHandoffService){officeHandoffService=require('./office-context-handoff-host.cjs').createOfficeContextHandoffHost({userData:app.getPath('userData'),onChanged:()=>sendDesktop('synk:office-changed'),spawnNext:officeHandoffSpawn,isCurrent:account=>officeSameLogin(account)});officeHandoffService.accountChanged(officeLoginOf(accountStatus()));}return officeHandoffService;}
// 책상 정리의 다음 세션 어댑터(office-context-handoff.cjs run 계약). 검증된 인계 꾸러미로 사무실 일 맡기기에 새 일을 하나 시작하고,
// 예약된 다음 세션 번호를 그대로 돌려준다. 일 번호는 operationId(UUID)라 같은 시도를 다시 불러도 일이 둘이 되지 않는다.
// 일 맡기기를 쓸 수 없는 판(일 맡기기 꺼짐 · 부서 없음 · 시작 실패)이면 사유 코드로 실패해 손님이 직접 이어 가게 한다
const officeHandoffDepts=new Map(); // 세션 번호 -> 부서 번호(사무실 판의 배치에서 읽는다)
function officeHandoffPrompt(packet){
  const NL=String.fromCharCode(10);
  const list=(title,rows)=>Array.isArray(rows)&&rows.length?[title,...rows.map(r=>'- '+r)].join(NL):'';
  return ['앞 세션의 작업 기억이 80%를 넘어 이어받습니다. 아래 인계 내용으로 이어서 일해 주세요.','목표: '+packet.goal,list('남은 일:',packet.remainingTasks),list('바뀐 파일:',packet.changedFiles),
    '먼저 확인할 명령: '+packet.firstCheckCommand,list('주의:',packet.cautions)].filter(Boolean).join(NL+NL).slice(0,7900);
}
// 제출한 일의 번호(submit이 돌려준 id)가 이번 시도의 operationId와 같을 때만 그 일을 예약된 다음 세션으로 묶어 돌려준다(R2A-P1-2).
// 다르면 다른 일과 섞인 것이라 이어받기를 완료로 적지 않는다
async function officeHandoffSpawn({account,sessionId,parentSessionId,provider,packet,operationId,isCurrent}){
  const tasks=officeTasks();
  if(!tasks)throw Object.assign(new Error('NO_TASKS'),{code:'NO_SPAWN_ADAPTER'});
  const departmentId=officeHandoffDepts.get(parentSessionId)??null;
  if(!departmentId)throw Object.assign(new Error('NO_DEPARTMENT'),{code:'NO_SPAWN_ADAPTER'});
  // 어댑터 안에서도 넘겨받은 로그인 묶음(held)이 지금 로그인 · 회차와 같은지 본다(3차 P1-4)
  const live=async()=>(typeof officeSameLogin!=='function'||officeSameLogin(account))&&(typeof isCurrent!=='function'||await isCurrent());
  if(!await live())throw Object.assign(new Error('AUTH_CHANGED'),{code:'AUTH_CHANGED'});
  const result=await tasks.submit(account,{id:operationId,provider,departmentId,prompt:officeHandoffPrompt(packet)});
  if(!result?.ok)throw Object.assign(new Error('SPAWN_FAILED'),{code:result?.code||'SPAWN_FAILED'});
  const taskId=result.id??result.task?.id??null;
  if(taskId!==operationId)throw Object.assign(new Error('SPAWN_MISMATCH'),{code:'SPAWN_UNCONFIRMED'});
  // submit은 큐에 접수만 한다(3차 P1-5). 그 회원의 일 목록에서 이 일이 실제로 접수 · 실행 중인지 확인하고, 바로 실패했으면 완료로 적지 않는다
  if(typeof tasks.snapshot!=='function')throw Object.assign(new Error('SPAWN_UNCONFIRMED'),{code:'SPAWN_UNCONFIRMED'});
  let history=null;try{history=await tasks.snapshot(account);}catch{history=null;}
  const row=history?.ok!==false&&Array.isArray(history?.tasks)?history.tasks.find(t=>t&&t.id===operationId):null;
  if(!row)throw Object.assign(new Error('SPAWN_UNCONFIRMED'),{code:'SPAWN_UNCONFIRMED'});
  if(!['queued','running','terminal','paused','completed'].includes(row.status)||row.error)throw Object.assign(new Error('SPAWN_FAILED'),{code:typeof row.reason==='string'&&row.reason?row.reason:'SPAWN_FAILED'});
  if(!await live())throw Object.assign(new Error('AUTH_CHANGED'),{code:'AUTH_CHANGED'});
  return {sessionId,taskId,operationId,parentSessionId,receipt:{taskId,status:row.status}};
}
// 사무실 판에 세션별 책상 정리 상태(사용률 · 단계 · 다음 세션)를 싣는다. 판의 작업 기억 사용량(usage)은 바뀐 것만 책상 정리 본체에 넘겨 80% 도달을 기록한다.
// 볼 수 없는 판에는 싣지 않는다. 사용량 원본은 화면으로 넘기지 않는다
const officeUsageSeen=new Map();
async function officeHandoffInto(view,account){
  const host=view?.available?officeHandoff():null;
  if(!host)return view;
  const {usage,...rest}=view;
  // 늦게 도착한 이전 회원 · 이전 회차의 판은 공용 세션-부서 맵과 사용량을 건드리지 않는다(3차 P1-6)
  if(!officeSameLogin(account))return rest;
  // 판을 다시 읽을 때마다 세션-부서 맵을 지금 판의 배치로 통째로 바꾼다. 배치가 빠진 세션의 옛 부서 번호는 남기지 않는다(R2A-P1-3)
  const placed=view.assignments&&typeof view.assignments==='object'?view.assignments:{};
  officeHandoffDepts.clear();
  for(const [sid,did] of Object.entries(placed).slice(0,500))if(typeof did==='string'&&did)officeHandoffDepts.set(sid,did);
  if(usage&&typeof usage==='object'){
    for(const [sid,u] of Object.entries(usage).slice(0,100)){
      const mark=account.synk_user_id+'|'+account.sessionGeneration+'|'+JSON.stringify([u?.input,u?.cacheRead,u?.output,u?.contextWindow]);
      if(officeUsageSeen.get(sid)===mark)continue;
      // 본체가 받아 적었을 때(ok)만 처리한 것으로 적는다. 잠깐의 저장 실패는 다음 판에서 다시 넘긴다(R2A-P2-1)
      let res=null;try{res=await host.observeUsage(account,sid,u);}catch{res=null;}
      if(res?.ok===true){officeUsageSeen.delete(sid);officeUsageSeen.set(sid,mark);}
    }
    while(officeUsageSeen.size>500)officeUsageSeen.delete(officeUsageSeen.keys().next().value);
  }
  return {...rest,handoff:host.map(account)};
}
// 손 배선 감싸개의 열쇠 대조(5-2절): 창이 확인한 열쇠, 지금 auth의 열쇠, 버스 5번이 마지막으로 적용한 열쇠가 모두 같을 때만 지나 보낸다. 본체 안에서 부른 일(처리기 고리 밖)은 창의 확인을 보지 않는다
function handRefusal(){return lifecycle.handRefusal({fromWindow:!!writeGuard.current()?.channel});}
// 처리기 고리가 손 배선 처리기마다 씌우는 감싸개. 그 호출의 쓰기 맥락(계정 열쇠, 제품과 칸, 삭제 세대)을 싣고, 그 자리를 지우는 중이거나 그사이 지웠으면 결과 대신 DATA_DELETING으로 돌려준다.
// officeCall과 solioHostCall을 지나지 않는 회원 채널(결제, ChatGPT, 사업계획서)도 여기서 덮는다. 정리를 시작한 앱은 새 일을 받지 않는다
async function handWiredCall(channel,args,work,origin){
  if(runtime.clientId!=='platform')return work();
  if(!quitSequence.accepting())return {ok:false,code:'NOT_AVAILABLE'};
  const scope=handWiredScope(channel,args),key=lifecycle.live(),target=scope&&key.member?{member:key.member,...scope}:null;
  if(scope?.product&&wipeBlocked.has(scope.product))return {ok:false,code:'NOT_AVAILABLE'};
  // 회원 자료 채널은 officeCall과 solioHostCall을 지나지 않아도 같은 열쇠 대조를 받는다. 전환 중에 앞 화면이 보낸 저장이 새 계정의 자리에 적히지 않는다
  // Only these two main-process calls run before a window exists. IPC always uses its own acknowledgement.
  const scheduled=origin==='estimate-resume'&&(channel==='synk:open-estimate'||channel==='synk:solio-canon-snapshot');
  const refused=target?lifecycle.handRefusal({fromWindow:!scheduled}):null;if(refused)return {ok:false,code:refused};
  if(target&&writeGuard.deleting(target))return {ok:false,code:'DATA_DELETING'};
  const context=writeGuard.capture({key,channel,product:scope?.product??null,compartment:scope?.compartment??null});
  const result=await writeGuard.run(context,async()=>work());
  // 치프와 숏폼의 자기 지우기는 자기가 올린 세대와 스스로 대조한다(data-wipe.cjs)
  if(!target||SELF_WIPE.has(channel))return result;
  if(writeGuard.stale(target,context)||writeGuard.deleting(target))return {ok:false,code:'DATA_DELETING'};
  return lifecycle.sameKey(lifecycle.live(),key)?result:{ok:false,code:'AUTH_CHANGED'};
}
const SELF_WIPE=new Set(['synk:solio-chief-wipe','synk:solio-shortform-wipe']);
// 삭제 때 RAM을 비우지 못한 손 배선 서비스. 지운 자료를 돌려주지 않게 앱을 다시 켤 때까지 그 채널을 닫는다
const wipeBlocked=new Set();
function solioHostCall(make,work){if(runtime.clientId!=='platform'||smoke)return {ok:false,code:'LAUNCHER_ONLY'};const status=accountStatus();if(status?.signedIn!==true||!status.account)return {ok:false,code:'SIGN_IN_REQUIRED'};const refused=handRefusal();if(refused)return {ok:false,code:refused};const held=lifecycle.live();return trackSolioServiceResult('host',solioErrorOwnerKey(),Promise.resolve().then(()=>work(writeGuard.outside(make))).catch(()=>({ok:false,code:'NOT_AVAILABLE'})).then(result=>lifecycle.sameKey(lifecycle.live(),held)?result:{ok:false,code:'AUTH_CHANGED'}));}
// 가게 장부도 로그아웃이나 계정 전환이면 만들어 알린다. 로그아웃한 동안 내려받은 파일을 나중에 읽지 않게 그때를 적어 둔다
// 워크플로우 지도는 화면을 한 번도 열지 않았어도 만들어 알린다. 외부 CLI에 주는 메모리 상태(Live IPC)를 로그아웃 · 계정 전환 즉시 비활성으로 바꾸고, 콜드 스타트에서 로그인 회원의 배정을 올린다
function solioHostsAccountChanged(state){copyCatch.member((state??accountStatus())?.account?.synk_user_id);agendaService?.accountChanged();moonService?.accountChanged();checkAgenda();solioBotsService?.accountChanged();solioPlanService?.accountChanged();solioHandService?.accountChanged();(solioTaxService??(runtime.clientId==='platform'&&!smoke&&(state??accountStatus())?.sessionGeneration!==0?solioTax():null))?.accountChanged();opsService?.accountChanged();designCatalogService?.accountChanged();solioExportService?.accountChanged();pcAuditService?.accountChanged();oneclickInspectorService?.accountChanged();solioUserPrefsService?.accountChanged();(solioWorkflowService??(runtime.clientId==='platform'&&!smoke?solioWorkflow():null))?.accountChanged();try{(solioMotifService??(runtime.clientId==='platform'&&!smoke?solioMotif():null))?.accountChanged();}catch{}officeRulesService?.accountChanged();const pickKey=solioPickKeyOf(state??accountStatus());if(pickKey!==solioPickAuthKey){solioPickAuthKey=pickKey;solioPickService?.accountChanged();}if(solioChiefService){solioChiefService.accountChanged();sendDesktop('synk:solio-chief-progress',{compartment:null,runId:null,status:'auth_changed',stepId:null});}if(solioShortformService){let changed=true;try{changed=solioShortformService.accountChanged(state)?.changed!==false;}catch{changed=true;}if(changed)sendDesktop('synk:solio-shortform-progress',{storeId:null,runId:null,status:'auth_changed'});}officeHandoffService?.accountChanged(officeLoginOf(state));try{require('./office-feature-harness-clean-host.cjs').keepOnly(officeLoginOf(state)?.synk_user_id??null);}catch{}}
// 「이 PC의 내 자료 지우기」(설계 5-1절). 치프와 숏폼의 자기 지우기도 같은 차례를 그 제품 범위로 쓴다. 무엇을 지우는지와 차례는 data-wipe.cjs, 묻는 창과 알림은 data-wipe-desktop.cjs다
const wipeSeeds=()=>{const partner=require('./chatgpt-partner.json');return {configFingerprint:authConfig?.fingerprint||'unconfigured',chatgptClientId:partner?.clientId,chatgptIssuer:partner?.issuer};};
let dataWipeService=null;
function dataWipe(){return dataWipeService??=writeGuard.outside(()=>require('./data-wipe-desktop.cjs').createDesktopDataWipe({userData:app.getPath('userData'),dialog,getWindow:()=>window,readKey:()=>lifecycle.live(),sameKey:lifecycle.sameKey,
  services:()=>[...handWiredWipes(),...registry.wipeServices()],invalidate:scope=>{companions.closeScope(scope);workTable.clearScope(scope);},
  block:product=>{if(!registry.drop(product))wipeBlocked.add(product);},republish:()=>publishAuthState(accountStatus()),onAccount:listener=>{lifecycle.onAnnounced(()=>listener(false));lifecycle.onAcked(()=>listener(true));},settled:()=>lifecycle.windowSettled(),copy:text=>clipboard.writeText(text),extraNames:()=>registry.titles(),
  seeds:wipeSeeds,decrypt:bytes=>safeStorage.decryptString(bytes)}));}
function dataWipeCall(work){if(runtime.clientId!=='platform'||smoke)return {ok:false,code:'LAUNCHER_ONLY'};if(accountStatus()?.signedIn!==true)return {ok:false,code:'SIGN_IN_REQUIRED'};const refused=handRefusal();return refused?{ok:false,code:refused}:work(dataWipe());}
// 손 배선 서비스의 대체 수명 함수: 지우는 범위의 RAM을 비운다. 닫을 수 있는 서비스는 닫고 비워 두어 다음에 새로 만든다. 칸을 나눠 드는 셋은 자기가 그 칸만 비운다.
// 저장된 것은 서비스 없이 뿌리 표(storage-roots.cjs)대로 지우므로 여기 적지 않는다. 표의 제품이 여기 빠지면 tests/merge-wipe.test.mjs가 깨진다
function handWiredWipes(){
  const company=['company'],own=[writeGuard.NO_COMPARTMENT],both=['personal','company'];
  const row=(product,compartments,wipeVolatile,wipeStored,more)=>({product,compartments,wipeVolatile,...(wipeStored?{wipeStored}:{}),...more});
  return [
    row('chief',both,scope=>{agendaService?.reset();moonService?.reset();solioChiefService?.wipeVolatile(scope);},scope=>solioChiefService?.wipeStored(scope)),
    row('pick',both,scope=>solioPickService?.wipeVolatile(scope)),
    row('motif',both,scope=>solioMotifService?.wipeVolatile(scope)),
    // 한 번도 열지 않았어도 만들어 부른다. 원장에 남은 「저장하다 멈춘 파일」 안내를 지우기 전에 읽어야 한다
    row('shortform',company,scope=>writeGuard.outside(solioShortform).wipeVolatile(scope),scope=>solioShortformService?.wipeStored(scope),{timeoutMs:15_000,notices:true}),
    row('idea',company,()=>{const service=ideaOffice;ideaOffice=null;return service?.close();}),
    row('handoff',company,()=>{officeHandoffService=null;officeHandoffDepts.clear();officeUsageSeen.clear();}),
    row('office',company,()=>{const tasks=officeEmployeeTasks,service=officeService;officeEmployeeTasks=null;officeService=null;officeRulesService?.accountChanged();try{tasks?.close();}finally{service?.close();}}),
    row('mail',company,()=>{/* 일감 서비스가 함께 쥐고 있어 위 줄에서 닫힌다 */}),
    row('bizplan',company,()=>{const service=solioBizplanService;solioBizplanService=null;service?.dispose();}),
    // 디자인실은 정본 서비스를 붙들고 있으므로 둘을 함께 버린다
    row('design',company,()=>{const service=solioDesignService;solioDesignService=null;solioDesignStarted=false;return service?.close();}),
    row('canon',company,()=>{const service=solioCanonService;solioCanonService=null;service?.accountChanged();}),
    row('mentor',own,()=>{solioMentorService=null;}),
    // 시계는 남기고 들고 있던 것만 잊는다. 새로 띄운 창이 지운 뒤의 꺼진 상태를 읽는다
    row('bots',own,()=>solioBotsService?.accountChanged()),
    row('prefs',own,()=>solioUserPrefsService?.accountChanged()),
    row('workflow',own,()=>{const service=solioWorkflowService;solioWorkflowService=null;return service?.dispose();}),
    row('ops',own,()=>{const service=opsService;opsService=shopHoursService=null;service?.close();}),
    // 한 번도 열지 않았어도 만들어 부른다. 지운 계정이 이 PC의 휴대폰 녹음을 쥐고 있었으면 그 주인 파일을 놓아야 한다
    row('calls',own,scope=>phoneCalls().forget(scope?.member)),
    // 가게 장부는 결제 정리와 같은 폴더를 쓴다. 닫고 버려야 읽던 일이 지운 폴더를 다시 만들지 않는다
    row('billing',own,()=>{const service=billingAssistant,tax=solioTaxService;billingAssistant=null;solioTaxService=null;tax?.close();return service?.close();}),
    row('chatgpt',own,()=>{const service=chatgptConnection;chatgptConnection=undefined;service?.close();}),
    row('estimate',own,()=>estimateWindow?.close()),
    row('draft',own,()=>{/* 읽을 때마다 파일을 열고 RAM에 들지 않는다 */}),
    row('care',own,()=>{/* 설정은 읽을 때마다 파일을 연다. 남는 것은 마지막 확인 시각뿐이다 */}),
    row('egress',both,()=>{/* 4단계에 게이트웨이가 생기면 그 제품이 낸다 */}),
  ];
}
const SOLIO_BIZPLAN_ACTIONS=new Set(['pick','drop','consent','cancel','dismiss','stop','revoke','save','choose','reveal','open','rescore','refresh']);
function solioBizplanArgs(action,args){
  if(!SOLIO_BIZPLAN_ACTIONS.has(action))return null;
  if(action==='drop'){const paths=Array.isArray(args?.paths)?args.paths.filter(p=>typeof p==='string'&&p.length<=1024&&path.isAbsolute(p)).slice(0,20):[];return {paths};}
  if(action==='choose')return typeof args?.key==='string'&&/^n\d{1,3}$/.test(args.key)&&['keep','undo','fix'].includes(args?.kind)?{key:args.key,kind:args.kind}:null;
  // 동의는 화면이 띄운 목록의 지문을 함께 건넨다. 떨어뜨리면 본체가 늘 STALE_CONSENT로 거절한다(3차 검수 CB2)
  if(action==='consent')return typeof args?.dataSignature==='string'&&/^(none|[0-9a-f]{64})$/.test(args.dataSignature)?{dataSignature:args.dataSignature}:null;
  return {};
}
const officeSameLogin=account=>{const now=officeLoginOf(accountStatus());return !!now&&now.synk_user_id===account?.synk_user_id&&now.sessionGeneration===account?.sessionGeneration;};
// 견적 답장 「메일에 넣어 열기」(솔리오 첫 화면 12-02): 화면은 맡긴 일 번호만 보낸다. 받는 사람 · 제목 · 초안은 본체가 그 계정의 기록에서 읽어 mailto를 짓고(quote-mailto.cjs)
// 손님의 메일 프로그램을 연다. 보내기는 손님이 그 프로그램에서 누른다. 본문이 길어 뺐으면 body:false로 답하고 화면이 초안을 복사해 둔다
async function officeMailDraft(account,id){
  const tasks=officeTasks();if(!tasks)return {ok:false,code:'NOT_AVAILABLE'};
  const history=await tasks.snapshot(account);if(!history?.ok)return {ok:false,code:history?.code||'NOT_AVAILABLE'};
  const mail=quoteMailto((history.tasks||[]).find(t=>t&&String(t.id)===String(id)));if(!mail)return {ok:false,code:'NO_DRAFT'};
  try{await shell.openExternal(mail.url);}catch{return {ok:false,code:'OPEN_FAILED'};}
  return {ok:true,body:mail.body};
}
async function officeWithTasks(service,account){
  const view=await officeHandoffInto(await service.snapshot(account),account);
  if(view?.available&&officeMailOnly)return {...view,mailBriefOnly:true};
  const tasks=view?.available&&officeTasks();
  if(!tasks)return view;
  const history=await tasks.snapshot(account);
  if(history.code==='NOT_ALLOWED')return view;
  if(!history.ok && !['STORAGE','STORAGE_FULL'].includes(history.code))return {ok:false,code:history.code};
  const mail=tasks.mail?await tasks.mail.snapshot(account):null;
  // 한 번 쓴 기능('oss/<부서 id>'). 부서 이름을 바꿔도 화면이 그 기능 줄을 세운다(조사관_오픈소스_설계.md 2절). 읽지 못하면 빈 목록이고 판은 그대로 선다
  // 기능 폴더 읽기가 2초 안에 끝나지 않으면 빈 목록으로 판을 세운다(GPT 검수 GA1)
  let used=[],usedTimer=null;
  try{used=tasks.features?.used?[...await Promise.race([tasks.features.used(account),new Promise(r=>{usedTimer=setTimeout(()=>r([]),2000);})])].filter(x=>typeof x==='string').sort():[];}catch{used=[];}finally{clearTimeout(usedTimer);}
  return {...view,tasking:{tasks:history.tasks||[],used,...(history.code?{code:history.code}:{}),...(mail?{mail}:{})}};
}
const officeAccountOf=state=>{if(state?.signedIn===true&&state.account)return state.account;const renewing=renewingAccount();return renewing?{synk_user_id:renewing}:null;};
// 로그인 묶음(구현설계 11.1 「계정 묶기」, GPT 검수 r7 · r8 GA1): 계정에 로그인 회차(sessionGeneration)를 실어 넘긴다. 사무실은 들어온 순간의 묶음이 지금 묶음과 같을 때만 기억을 바꾸고 답한다
const officeLoginOf=state=>{const account=officeAccountOf(state);return account?{...account,sessionGeneration:state?.sessionGeneration}:null;};
function office(){if(officeService)return Promise.resolve(officeService);if(!officeLoading)officeLoading=writeGuard.outside(()=>loadOfficeModel().then(model=>{officeService=createOffice({userData:app.getPath('userData'),model,onChange:()=>sendDesktop('synk:office-changed')});officeService.accountChanged(officeLoginOf(accountStatus()));return officeService;}).finally(()=>{officeLoading=null;}));return officeLoading;}
// 부를 때의 계정과 로그인 회차(sessionGeneration)를 잡아 두고, 모델을 싣거나 일을 마친 뒤에도 같을 때만 답을 넘긴다. 로그아웃하거나 다시 로그인했으면 답을 버린다.
// 같은 계정의 토큰 갱신은 회차가 그대로이고 officeAccountOf가 그 계정으로 보므로 같은 계정이다(GPT 검수 GA1)
async function officeCall(work){if(officeOff())return {ok:false,code:'NOT_AVAILABLE'};if(runtime.clientId!=='platform'||smoke)return {ok:false,code:'LAUNCHER_ONLY'};const status=accountStatus();if(status?.signedIn!==true||!status.account)return {ok:false,code:'SIGN_IN_REQUIRED'};const refused=handRefusal();if(refused)return {ok:false,code:refused};const held=status.account.synk_user_id,generation=status.sessionGeneration;const same=()=>{const now=accountStatus();return officeAccountOf(now)?.synk_user_id===held&&now?.sessionGeneration===generation;};const service=await office();if(!same())return {ok:false,code:'AUTH_CHANGED'};const result=await work(service,{...status.account,sessionGeneration:generation});return same()?result:{ok:false,code:'AUTH_CHANGED'};}
// 폴더는 화면이 경로 글자로 보내지 않는다(13절). 고르기 창은 볼 계정에만 띄우고, 고르는 사이에 로그인이 바뀌었으면 고른 폴더를 버린다(백업 시작과 같은 확인)
async function officeChooseFolder(service,account){
  if(!await service.allowed(account))return {ok:false,code:'NOT_ALLOWED'};
  if(!window||window.isDestroyed())return {ok:false,code:'CANCELLED'};
  const generation=accountStatus()?.sessionGeneration;
  const result=await dialog.showOpenDialog(window,{properties:['openDirectory']});
  const folder=result&&!result.canceled&&Array.isArray(result.filePaths)&&typeof result.filePaths[0]==='string'?result.filePaths[0]:null;
  if(!folder)return {ok:false,code:'CANCELLED'};
  // 같은 계정의 토큰 갱신(잠깐 restoring, 회차는 그대로)은 같은 묶음이다. officeCall의 same()과 같은 셈이다(GPT 검수 GA9)
  const now=accountStatus();
  if(officeAccountOf(now)?.synk_user_id!==account.synk_user_id||now?.sessionGeneration!==generation)return {ok:false,code:'AUTH_CHANGED'};
  return {ok:true,folder};
}
// 부서 더하기 · 고치기. folder는 'choose'(고르기 창), {fromSession}(지금 선 세션의 작업 폴더), 없음(번호가 있는 부서의 이름만 고칠 때) 셋뿐이다.
// 번호가 있는 부서에서 뺀 칸(폴더나 이름)은 office-store가 저장된 값으로 채운다. 판에서 읽은 값을 다시 써서 겹친 고치기를 덮지 않게 한다(GPT 검수 GA3)
async function officeSaveDepartment(service,account,input){
  if(!input||typeof input!=='object'||(input.id!==undefined&&typeof input.id!=='string')||(input.name!==undefined&&typeof input.name!=='string'))return {ok:false,code:'VALUE'};
  const id=input.id??null,given=input.folder,name=input.name!==undefined?{name:input.name}:{};let folder;
  if(given==='choose'){const chosen=await officeChooseFolder(service,account);if(!chosen.ok)return chosen;folder=chosen.folder;}
  else if(given===undefined){if(id===null||input.name===undefined)return {ok:false,code:'VALUE'};return service.saveDepartment({id,name:input.name},account);}
  else{
    const snap=await service.snapshot(account);
    if(!snap?.ok||!snap.available)return {ok:false,code:'NOT_ALLOWED'};
    if(given&&typeof given==='object'&&typeof given.fromSession==='string'){const session=Object.hasOwn(snap.state.sessions,given.fromSession)?snap.state.sessions[given.fromSession]:null;if(typeof session?.cwd!=='string'||!path.isAbsolute(session.cwd))return {ok:false,code:'NOT_FOUND'};folder=session.cwd;}
    else return {ok:false,code:'VALUE'};
  }
  return service.saveDepartment({...(id!==null?{id}:{}),...name,folder},account);
}
// 보는 폴더: 더하기는 고르기 창으로만, 빼기는 손님이 더한 폴더 가운데 하나일 때만이다(큰 · 작은 글자는 가리지 않는다). 폴더 하나만 넘기고,
// 저장된 목록을 읽고 고치고 쓰는 일은 office-store가 계정마다 한 줄 차례 안에서 한다. 겹친 더하기 · 빼기가 서로 덮지 않는다(GPT 검수 GA3)
async function officeAddRoot(service,account){const chosen=await officeChooseFolder(service,account);if(!chosen.ok)return chosen;return service.addRoot(chosen.folder,account);}
async function officeRemoveRoot(service,account,dir){if(typeof dir!=='string')return {ok:false,code:'VALUE'};return service.removeRoot(dir,account);}
function subscriptionCall(operation){const service=subscriptions();if(!service)return {ok:false,code:'LAUNCHER_ONLY'};if(accountStatus()?.signedIn!==true)return {ok:false,code:'SIGN_IN_REQUIRED'};return operation(service);}
// 계정판 자동 읽기(지난 7일 사용량 기록용): 로그인한 회원이 계정판을 써 본 PC에서만, 앱이 켜 있는 동안 2분마다 읽을 때인지 본다.
// 읽을 때는 ai-subscriptions.cjs의 autoDue가 정한다(마지막 확인 6시간 뒤 · 계정마다 주간 초기화 10분 전 · 결제일 아침). 끄는 중에는 새로 읽지 않는다.
// 타이머는 node:timers에서 가져와 unref한다(앱은 창이 살아 있는 동안 돌고, main.cjs를 setInterval 없는 VM에서 돌리는 시험도 붙잡지 않는다).
const subscriptionBoardFile=()=>path.join(app.getPath('userData'),'AiSubscriptions','board.json');
// 첫 연결의 확인 중에 앱이 꺼져 판 파일 없이 agy 임시 기록(계정 메일 줄이 든다)만 남은 PC도 자동 확인이 돌아 그 기록을 지우게 한다(GPT solio-subs-agy-be-20261126-b GA3)
const subscriptionUsageLogLeft=()=>{try{return fs.readdirSync(path.dirname(subscriptionBoardFile())).some(name=>/^agy-[a-z0-9]{8}\.log$/.test(name));}catch{return false;}};
// 모델별 토큰(11-15)은 12-18 유호님 「솔리오에 이 기능 이제 없어도 될것같아」로 걷어냈다. 구독 방을 열지 않는 PC에도 켜 두었던 때의 집계 파일이 남지 않게 앱을 켠 지 1분 뒤 한 번 지운다(카본 B1).
// 시작 흐름(앱 위치 확인 뒤 창 열기) 밖에 두어 그 흐름만 떼어 돌리는 시험에 닿지 않게 하고, 타이머는 위 2분 틱처럼 node:timers에서 가져와 unref한다
const removeTokenUsageLeft=()=>{try{const dir=path.dirname(subscriptionBoardFile());for(const name of fs.readdirSync(dir))if(name==='token-usage.json'||(name.startsWith('token-usage.json.')&&name.endsWith('.tmp')))fs.rmSync(path.join(dir,name),{force:true});}catch{}};
require('node:timers').setTimeout(()=>{if(!quittingRequested&&runtime.clientId==='platform'&&!smoke)removeTokenUsageLeft();},60*1000).unref?.();
require('node:timers').setInterval(()=>{if(quittingRequested||runtime.clientId!=='platform'||smoke||accountStatus()?.signedIn!==true||(!aiSubscriptions&&!fs.existsSync(subscriptionBoardFile())&&!subscriptionUsageLogLeft()))return;void Promise.resolve(subscriptions()?.autoTick()).catch(()=>{});},2*60*1000).unref?.();
app.on('before-quit',()=>{quittingRequested=true;startupWindow?.prepareForQuit();handoffCover?.prepareForQuit();});
require('node:timers').setInterval(scheduleRevenueCheck,15*60*1000).unref?.();
app.on('quit',()=>billingAssistant?.close());
// 앱을 끝낼 때의 정리 목록. 만들어진 서비스만 올린다. 정리한 서비스는 비워 두어, 업데이트 넘김이 실패해 창이 돌아오면 다음에 쓸 때 새로 만든다.
// 낮은 stage부터 차례로: 0 진행 중 작업 취소, 1 남은 곁창 닫기, 2 RAM 소거, 3 네이티브 코어(백업 호스트에 bye, 계기판, 숏폼 렌더와 FFmpeg)
function quitSteps(){
  const step=(key,stage,service,run)=>service?{key,stage,run:()=>run(service)}:null;
  return [
    // 누르고 바로 끈 답장을 먼저 보낸다(quit-sequence.cjs의 ms). 못 보낸 것은 다음에 켤 때 까닭과 함께 다시 선다
    opsService?.replies?.busy()?{key:'reply',stage:-1,ms:15000,run:()=>opsService.replies.flush()}:null,
    step('tray-memory',0,trayMemory,service=>service.cancel()),
    step('subscriptions',0,aiSubscriptions,service=>{aiSubscriptions=null;return service.dispose();}),
    step('chatgpt',0,chatgptConnection,service=>{chatgptConnection=undefined;return service.close();}),
    // 저장은 바꿔 쓰기 한 번이라, 상한에서 끊겨도 다음 실행은 마지막으로 다 쓴 상태를 읽는다
    step('idea',0,ideaOffice,service=>{ideaOffice=null;ideaClosing=Promise.resolve(service.close()).finally(()=>{ideaClosing=null;});return ideaClosing;}),
    step('office-tasks',0,officeEmployeeTasks,service=>{officeEmployeeTasks=null;return service.close();}),
    step('office',0,officeService,service=>{officeService=null;return service.close();}),
    step('bizplan',0,solioBizplanService,service=>{solioBizplanService=null;return service.dispose();}),
    step('workflow',0,solioWorkflowService,service=>{solioWorkflowService=null;return service.dispose();}),
    step('design',0,solioDesignService,service=>{solioDesignService=null;solioDesignStarted=false;return service.close();}),
    ...registry.quitSteps(),
    step('estimate',1,estimateWindow,service=>service.close()),
    step('calm',1,calmWindow,service=>service.close()),
    companions.list().length?{key:'companions',stage:1,run:()=>companions.closeAll()}:null,
    step('byok',2,byokApp,service=>{byokApp=undefined;return service.close();}),
    // 앱이 끝날 때 호스트에 bye만 보낸다. 죽이지 않는다. 하던 되살리기 · 옮겨 오기는 호스트가 마친다(SOLIO_ONE_CLIENT.md 2.1 「끝」)
    step('backup-door',3,solioDoorService,service=>{solioDoorService=null;return service.dispose();}),
    step('workflow-board',3,workflowBoardDoorService,service=>{workflowBoardDoorService=null;return service.dispose();}),
    step('shortform',3,solioShortformService,service=>{solioShortformService=null;return service.dispose();}),
  ];
}
app.on('browser-window-focus',(_event,focused)=>{if(officeTaskSource&&focused===window)sendDesktop('synk:office-changed');});
app.on('will-quit',event=>{
  // 정리가 끝날 때까지 종료를 멈춘다. 끝나면 app.quit()를 다시 부르고, 그때의 will-quit만 아래로 내려간다
  if(quitSequence.hold(event))return;
  if(platformUpdate?.needsInstallHandoff()){
    // will-quit runs only after the normal window/draft guards accepted. Hold
    // this quit until the wrapper starts; it waits for our PID before installing.
    event.preventDefault();
    // 마지막 창이 닫혔다. 가림막은 이제 설치기의 알림을 기다린다(앱이 끝나며 입력이 닫혀도 끝나지 않는다).
    // 가림막에 알리다 난 실패는 넘김을 막지 않는다(가림막은 입력이 닫힌 뒤 10초에 스스로 끝난다)
    try{curtain?.closing();}catch{}
    // 넘김 준비(덮는 창, 가림막)를 기다리는 동안 사람이 끝내면, 설치 작업이 끝나기를 기다린 뒤 넘긴다(그 사이에는 넘김이 바쁘다고 돌아온다)
    // 기다리는 사이 넘길 것이 없어졌으면 그대로 끝낸다. 사람이 끈 앱의 창을 다시 띄우지 않는다
    void Promise.resolve(platformUpdate.isBusy()?platformUpdate.waitForIdle():null).then(()=>platformUpdate.needsInstallHandoff()?platformUpdate.completeInstall():{ok:true}).then(result=>{
      if(result.ok&&!platformUpdate.needsInstallHandoff())app.quit();
      else{quittingRequested=false;quitSequence.reset();platformTray?.cancelQuit();startupWindow?.cancelQuit();
        // 조용히 바꾸던 앱(쪽지에 숨음이나 최소화로 적음)은 넘김이 실패해도 그 상태 그대로 둔다. 숨은 창이 다른 프로그램 창 위로 나서지 않는다(0.4.96 검수 F2)
        const was=handoffVisibility;
        if(was==='hidden'||was==='minimized'){
          const stayInTray=was==='hidden'&&waitingForFirstWindow&&platformTray?.isActive();
          if(!stayInTray&&!startupGate?.isBlocking()&&(!window||window.isDestroyed())){arrivalShow=was;createWindow();}
          endHandoff();
        }
        else{if(startupGate?.isBlocking())showStartupWindow();else if(!window||window.isDestroyed())createWindow();else{window.show();window.focus();}
        // 다시 만든 창이 보인 뒤에 가림막을 거둔다(2절 가림막 7번). 그 사이 화면이 비지 않는다
        endHandoffWhenShown();}}
    });return;
  }
  startupGate?.dispose();startupWindow?.dispose();platformUpdate?.dispose();companyEntry?.dispose();companyDestinations?.dispose();pulseApp?.dispose();workspaceApp?.dispose();workspaceFollower?.dispose();workspaceAuth?.dispose();workspaceTeacher?.dispose();careNotifications?.dispose();desktopPreferences?.dispose();unbindTeacher?.();teacherService?.dispose();suiteFollower?.dispose();suitePublisher?.dispose();auth?.dispose();installations?.dispose();connectionRecovery?.dispose();if(trayAppsTick)clearInterval(trayAppsTick);if(trayAppsTimer)clearTimeout(trayAppsTimer);if(hiddenAuthRetry)clearTimeout(hiddenAuthRetry);
});
// 장치 1(1-가 구현 설계 2절): 설치기가 이 앱을 바꾸는 중이면 창과 서비스를 만들기 전에 설치기에 창을 보이라고 청하고 끝난다. 옛 실행 파일이 켜져 바꾸기를 막지 않게 한다
// 9ae0365423부터 이 저장소에서 구운 설치기(공개하지 않았다)는 앱을 지울 때 --office-unhook으로 한 번 돌렸다. 공개 판의 지우는 프로그램은 이 인자를 부르지 않는다.
// 이 판은 손님의 설정 파일에 줄을 쓰지 않아 지울 것이 없다. 그 인자로 불리면 창과 서비스를 만들지 않고 바로 끝난다. 켜진 앱이 second-instance로 받아도 창을 열지 않는다(11-21, 구현설계.md 12.3)
const officeUnhook=runtime.clientId==='platform'&&!smoke&&process.argv.includes('--office-unhook');
if(officeUnhook)app.exit(0);
const yielded=!officeUnhook&&runtime.clientId==='platform'&&packaged&&!smoke&&process.platform==='win32'&&typeof process.env.LOCALAPPDATA==='string'&&yieldToUpdatingInstaller({localAppData:process.env.LOCALAPPDATA,exit:code=>app.exit(code)});
if(officeUnhook||yielded){/* --office-unhook으로 불렸거나 설치기에 넘겼다. app.exit가 끝낸다 */}
else if(!app.requestSingleInstanceLock())app.quit();
else {
  // --office-unhook으로 온 실행은 위치 확인과 창보다 먼저 받아 버린다. 창을 열지 않는다
  // platform은 인자를 synk-solio: 주소로만 읽는다. 마지막 인자가 그 꼴과 글자 그대로 같을 때만 백업 방을 그 낱말로 연다(SOLIO_ONE_CLIENT.md 2.5)
  app.on('second-instance',(_event,argv)=>{if(runtime.clientId==='platform'&&Array.isArray(argv)&&argv.includes('--office-unhook'))return;if(!appLocationReady)return;if(runtime.clientId==='platform'){if(!receiveSolioTopic(argv)&&!receiveSolioQuote(argv))requestPlatformWindow();return;}if(runtime.clientId==='messenger'&&Array.isArray(argv)&&argv.includes('--view=teaching'))pendingTeachingView=true;if(window&&!window.isDestroyed()){if(window.isMinimized())window.restore();window.show();window.focus();sendTeachingView();connectionRecovery?.reopen?.();}});
  app.on('window-all-closed',()=>{if(process.platform!=='darwin'&&(!platformTray?.isActive()||platformTray.isQuitting()||desktopPreferences?.snapshot().preferences.closeToTray===false))app.quit();});
  app.on('activate',()=>{if(!appLocationReady)return;if(runtime.clientId==='platform'){requestPlatformWindow();return;}if(platformTray?.isActive())platformTray.show();else if(!window||window.isDestroyed())createWindow();});
  app.whenReady().then(async()=>{
    const location=await appLocation.run();
    if(!location.continueStartup||quittingRequested)return;
    appLocationReady=true;
    if(runtime.clientId==='platform'){
      // 포장된 Windows 판만 synk-solio: 주소를 맡는다. 첫 실행의 마지막 인자가 그 주소면 창을 연 뒤 백업 방을 그 낱말로 연다
      if(packaged&&!smoke&&process.platform==='win32'){try{app.setAsDefaultProtocolClient(SOLIO_SCHEME,process.execPath,['--']);}catch{}}
      // 웹에서 앱을 처음 켰으면 창이 준비된 뒤 넣은 값을 넘긴다
      const firstQuote=smoke?null:solioQuote(process.argv);
      if(firstQuote){pendingDesktopAction={type:'fill-store',quote:firstQuote};autostartHidden=false;}
      const firstScreen=smoke?null:solioScreenRequest(process.argv);
      if(firstScreen){
        if(keepSolioScreen(firstScreen)){solioOwnsStartup=firstScreen.id?'cold':false;autostartHidden=false;}
        else if(!solioScreenQueue.length&&!solioAsk&&!pendingDesktopAction){app.quit();return;}
      }
      const cacheRoot=path.join(app.getPath('userData'),'PlatformUpdates');
      platformUpdate=createPlatformUpdater({enabled:packaged&&!smoke,config:runtime.update,currentVersion:app.getVersion(),platform:process.platform,arch:process.arch,cacheRoot,onChange:state=>{if(['downloading','opening'].includes(state.state))trayMemory?.cancel();sendDesktop('synk:update-changed',state);startupGate?.observe(state);if(unseenFailureResolved(unseenFailure,state))unseenFailure=null;},
        requestQuit:()=>setImmediate(()=>app.quit()),openDiskImage:file=>shell.openPath(file),
        presence:()=>updatePresence(),relaunch:args=>app.relaunch({args}),showInstaller:()=>writeShowRequest({localAppData:process.env.LOCALAPPDATA}),onLeave:()=>platformTray?.dispose(),
        prepareHandoff:info=>prepareUpdateHandoff(info),onHandoffCancelled:info=>{if(info?.reason!=='failed')endHandoff();},
        openInstaller:async(file,options)=>{const nonce=options.automatic?await updateRecovery.prepare({targetVersion:options.version,installerSHA256:options.artifact.sha256,...(options.token?{nonce:options.token}:{})}):null;await launchWindowsUpdate({spawn,file,pid:process.pid,automatic:options.automatic,nonce});}});
      app.on('browser-window-focus',()=>{platformUpdate?.noticeUse?.();});
      // 시작 창도 앱 창이 기억한 자리를 쓴다. 그래서 창 자리를 시작 관문 앞에서 읽는다
      windowPlacement=createWindowPlacement({directory:app.getPath('userData'),screen,enabled:!smoke});
      // 업데이트 뒤 새 앱: 설치기가 쓴 도착 쪽지에서 창의 자리, 보이는 상태, 마지막 장을 받는다(6절). 이 앱을 켠 프로세스가 쪽지를 쓴 설치기여야 한다
      const arrival=process.platform==='win32'&&packaged&&!smoke&&process.env.LOCALAPPDATA?consumeArrivalNote({localAppData:process.env.LOCALAPPDATA,version:app.getVersion(),parentPid:process.ppid}):null;
      if(arrival){
        try{if(arrival.bounds)windowPlacement.adopt(screen.screenToDipRect(null,arrival.bounds),{maximized:arrival.maximized});}catch{}
        arrivalShow=arrival.visibility==='front'?null:arrival.visibility;
        // 되돌린 앱은 실패 장면을 보이므로 도착 장면을 그리지 않는다. 숨은 채 켜지는 앱도 그리지 않는다
        if(arrival.kind!=='restored'&&(!arrivalShow||arrivalShow==='behind'))arrivalBoot={kind:'arrive',cut:arrival.cut,lit:arrival.lit};
      }
      if(!startupAllowed){
        let recovery;
        try{if(platformUpdate.snapshot().state!=='disabled'&&process.platform==='win32'){updateRecovery=createUpdateRecovery({cacheRoot,localAppData:process.env.LOCALAPPDATA,executablePath:process.execPath,asarPath:app.getAppPath(),currentVersion:app.getVersion()});recovery=await updateRecovery.consume(process.argv);}}
        catch{recovery={code:'UPDATE_RECOVERY_INVALID'};}
        // 사람이 끈 뒤에 바꾼 판이면 설치기가 켠 이 실행은 창 없이 바로 끝난다. 그 사이 사람이 앱을 불렀으면 그대로 연다
        if(platformUpdate.quitAfterInstall?.(arrival)&&!openBeforeStartupGate){quietQuit=true;app.quit();return;}
        // 로그인 때 숨은 채 시작이면 시작 창을 띄우지 않는다. 확인은 뒤에서 하고, 실패해도 지금 판을 숨은 채 연다
        // 도착 쪽지가 숨음이나 최소화면 시작 창을 띄우지 않고 숨은 채 시작한 길로 간다(2절)
        if(openBeforeStartupGate){arrivalShow=null;arrivalBoot=null;openBeforeStartupGate=false;}
        const hidden=solioOwnsStartup||process.platform==='win32'&&!smoke&&(autostartHidden&&readStartHidden(app.getPath('userData'))||arrivalShow==='hidden'||arrivalShow==='minimized');
        // 조용한 업데이트가 실패해 되돌려 켠 앱(도착 쪽지가 숨음이나 최소화)도 숨은 채 연다. 그 실패는 다음에 창을 열 때 보인다(0.4.96 검수 F2, 2절 151행 · 5절 311~312행)
        await beginPlatformStartup(recovery?.code,recovery?.releaseId,{hidden});return;
      }
      platformUpdate.start();
    }
    initializeMain();
  });
}
function showPlatformMain(){
  if(!mainInitialized)initializeMain();
  else if(!window||window.isDestroyed())createWindow();
  // 이미 보이고 초점이 있는 창에는 show · focus가 오지 않는다. 사람이 연 때도 화면이 없으면 되살린다(화면 다시 검수 -d).
  // 안내 화면이 떠 있으면 Workspace의 다시 실행처럼 첫 화면으로 다시 잇는다(화면 다시 검수 -g). 안내 화면을 싣는 중이면 다 실린 뒤 잇는다(엔진 다시 검수 -f GA1)
  else if(!solioOwnsStartup){if(window.isMinimized())window.restore();window.show();window.focus();connectionRecovery?.reopen?.();}
  deliverSolioScreens();
  deliverPendingAction();
}
/* 단축키 따위로 미뤄 둔 요청(명령 메뉴 열기 등)을 앱 창 화면에 한 번 전달한다. 창을 보이는 일과 따로 둔다.
   최소화한 채 넘기는 길도 창을 보이지 않고 이 요청만 전달한다(0.4.97 엔진 다시 검수 -e GA1) */
function deliverPendingAction(){
  if(!pendingDesktopAction||!window||window.isDestroyed())return;
  const contents=window.webContents;
  // 첫 화면이 실린 뒤 다 싣기 전에 화면 프로세스가 사라져도 did-stop-loading이 온다. 그때는 보내지 않고, 되살린 화면이 다 실린 뒤 보낸다(엔진 다시 검수 -g GA2)
  if(contents.isLoading()||contents.isCrashed?.()||contents.getOSProcessId?.()===0||!trustedEntry(contents.getURL(),entry,runtime.clientId))return;
  const action=pendingDesktopAction;pendingDesktopAction=null;
  sendDesktop('synk:desktop-action',action);
}
function deliverSolioScreens(){
  if(solioDelivering||!solioScreenQueue.length)return;
  solioDelivering=true;
  try{
    while(solioScreenQueue.length){
      const request=solioScreenQueue[0];
      try{if(!advanceSolioScreen(request))break;}
      catch{
        if(!request.sent){
          releaseSolioStage(request.win,false);
          try{fs.writeFileSync(path.join(request.pending,'failed'),'');}catch{/* Releasing the receiver handle also signals refusal. */}
        }
      }
      releaseSolioStage(request.win,Boolean(request.sent));
      if(request.receiverFd!==undefined){
        if(request.sent)acknowledgeSolioScreen(request.pending,request.receiverFd);
        else fs.closeSync(request.receiverFd);
      }
      solioScreenQueue.shift();
    }
  }finally{solioDelivering=false;pollSolioScreens();}
  if(!solioScreenQueue.length){
    if(solioOwnsStartup==='cold'&&!quittingRequested){
      quietQuit=true;
      app.quit();
    }else if(solioOwnsStartup==='window'){
      // A failed or expired handoff must not keep the prepared window hidden forever.
      solioOwnsStartup=false;
    }
  }
}
// 숨은 길(Windows의 숨은 시작)에서 미룬 실패는 사람이 앱을 처음 보는 자리에서 한 번 보인다. 그 자리는 셋이다:
// 열기 요청(트레이, 두 번째 실행, 단축키), 작업 표시줄에서 되살림, 준비된 앱 창을 처음 보일 때. 셋 모두 이 함수를 지난다(0.4.97 엔진 다시 검수 설계 정리)
function showKeptFailure(){
  if(!unseenFailure||quittingRequested||!startupAllowed||startupGate?.isBlocking()||!platformUpdate||platformUpdate.snapshot().state==='disabled')return false;
  const failure=unseenFailure;unseenFailure=null;void beginPlatformStartup(null,null,{initialError:failure});return true;
}
// 다시 열 때(트레이, 두 번째 실행, 단축키)는 숨어 있던 앱 창을 바로 보인다. 시작 창을 띄우지 않고, 미뤄 둔 판 목록을 비운 뒤 곧바로 뒤에서 확인한다.
// 다만 숨은 채 시작한 길에서 아직 보이지 않은 실패 장면이 있으면 그 장면을 먼저 보이고, 그 판은 목록에서 비우지 않는다(1-가 구현 설계 2절)
function requestPlatformWindow(action){
  // 앱을 끄며 새 판으로 바꾸려던 참이면 업데이터가 앱을 새로 켠다. 꺼지는 앱에 창을 만들지 않는다
  if(platformUpdate?.noticeUse?.())return;
  // A separate tray click or shortcut remains free to open its own window.
  solioOwnsStartup=false;
  if(window?.solioScreenStage)releaseSolioStage(window,true);
  trayMemory?.cancel();
  // 사람이 부른 열기는 늘 앞으로 띄운다. 도착 쪽지의 「뒤」는 업데이트 뒤 저절로 보일 때만 쓴다. 로그인 때의 숨은 시작도 여기서 끝난다(0.4.96 검수 D5)
  arrivalShow=null;autostartHidden=false;
  if(!startupAllowed&&!startupGate)openBeforeStartupGate=true;
  if(action)pendingDesktopAction=action;
  if(!startupAllowed||startupGate?.isBlocking()){showStartupWindow();return;}
  // 최소화한 창도 isVisible()이 참이다. 숨은 길에서 미룬 실패가 있으면 최소화한 창은 아직 보지 않은 창으로 보고 실패부터 보인다(0.4.97 엔진 검수 GA2)
  const unseenMinimized=Boolean(unseenFailure)&&window&&!window.isDestroyed()&&window.isMinimized();
  const updatable=platformUpdate&&platformUpdate.snapshot().state!=='disabled'&&!quittingRequested;
  // 아직 준비되지 않은 창(최소화로 되돌려 켠 직후)에 미룬 실패가 있으면 준비를 기다리지 않고 실패부터 보인다.
  // 기다리면 ready-to-show가 도착 쪽지를 지운 창을 그냥 보이고 실패는 남았다(0.4.97 엔진 다시 검수 -b GA1)
  const unseenNotReady=updatable&&Boolean(unseenFailure)&&window&&!window.isDestroyed()&&!mainWindowReady;
  if(window&&!window.isDestroyed()&&!unseenNotReady&&(!mainWindowReady||window.isVisible()&&!unseenMinimized)){if(mainWindowReady)showPlatformMain();return;}
  if(showKeptFailure())return;
  showPlatformMain();
  if(updatable)platformUpdate.reopenCheck?.();
}
/* 시작 창은 앱 창의 자리와 크기로 띄운다. 숨은 채 시작한 길에서 사람이 창을 부르면 그때 처음 만든다 */
function showStartupWindow(){
  if(solioOwnsStartup||!startupGate?.isBlocking())return;
  startupGate.reveal?.();
  if(!startupWindow){
    const arriving=arrivalBoot;arrivalBoot=null;
    // 도착 장면은 시작 창이 처음 보일 때 시작한다(그 시각부터 잰다)
    orbBoot=orbBoot||(arriving?{...arriving,startedAt:Date.now()}:null)||{startedAt:Date.now(),kind:fs.existsSync(path.join(app.getPath('userData'),'auth-session.enc'))?'back':'first'};
    startupWindow=createStartupUpdateWindow({BrowserWindow,session,ipcMain,appRoot:app.getAppPath(),gate:startupGate,placement:()=>windowPlacement?.restore()||null,boot:()=>orbBoot,icon:path.join(app.getAppPath(),'assets',process.platform==='win32'?'platform.ico':'platform.png'),
      onBridgeLost:()=>startupGate?.cancelInstall(),onClose:()=>{if(!quittingRequested){quittingRequested=true;app.quit();}}});
  }
  // 다른 창 뒤에서 넘어온 업데이트는 새 앱도 앞으로 나서지 않는다(2절 「보이는 업데이트」)
  startupWindow.show({inactive:arrivalShow==='behind'});
}
/* 관문이 풀리면 앱 창을 시작 창과 같은 자리에 숨긴 채 만든다. 얼굴이 첫 구를 그렸다고 알리면(또는 ready-to-show 뒤 3초) 앱 창을 보이고, 다음 장에 시작 창을 없앤다 */
function handoffToMain({waitedForStart=false}={}){
  // 업데이트 뒤의 첫 장면(한 바퀴)이 도는 동안은 넘기지 않는다. 끝나면 쉬는 구 그대로 앱 창이 잇는다.
  // 확인이 시작 창보다 먼저 끝났으면 시작 창이 보일 때까지(3초까지) 기다린 뒤 장면을 돈다. 움직임 줄이기에서는 장면이 없어 기다리지 않는다
  if(orbBoot?.kind==='arrive'&&!prefersReducedMotion()){
    if(startupWindow&&!startupWindow.isVisible()&&!waitedForStart){void Promise.race([startupWindow.whenShown(),new Promise(resolve=>setTimeout(resolve,3000))]).then(()=>handoffToMain({waitedForStart:true}));return;}
    if(startupWindow?.isVisible()){const left=orbBoot.startedAt+ARRIVE_SCENE_MS-Date.now();if(left>0){setTimeout(()=>handoffToMain({waitedForStart:true}),left);return;}}
  }
  startupAllowed=true;
  // 사람이 최소화해 둔 시작 창은 보이는 창으로 세지 않는다(Electron은 최소화한 창도 isVisible()이 참이다). 앱 창도 최소화한 채 연다(0.4.96 검수 D6)
  const startupMinimized=startupWindow?.browserWindow?.()?.isMinimized?.()===true;
  // 업데이트 뒤 「뒤」로 보이던 시작 창을 사람이 최소화했어도 최소화가 이긴다. 숨은 길만 그대로 둔다(0.4.97 엔진 검수 GA1)
  if(startupMinimized&&arrivalShow!=='hidden')arrivalShow='minimized';
  const from=startupWindow?.isVisible()&&!startupMinimized?startupWindow.bounds():null;
  // 앱 창을 먼저 만들고 시작 창을 없앤다. 시작 창이 그때 하나뿐인 창이면 먼저 없애는 순간 「모든 창이 닫힘」이 app.quit()를 불러,
  // 확인이 시작 창이 보이기 전에 끝난 실행(빠른 인터넷, 공개 CI 검사기)이 켜지자마자 멈췄다(0.4.96 대역 빌드 검사에서 찾음)
  // 드러남 값(orbBoot)은 겹쳐 넘기는 길에만 쓴다. 시작 창을 보지 못한 채 넘기거나 앱 창이 이미 준비됐으면 비워,
  // 앱 창 얼굴이 시작 창이 만들어진 때부터 지난 만큼을 건너뛰지 않고 처음부터 드러나게 한다(0.4.96 공개 후보 검수 P2)
  // 최소화한 시작 창에서 넘길 때 앱 창이 있으면 보이지 않는다. 준비됐으면 바로 최소화하고, 준비 전이면 ready-to-show가 도착 값(최소화)대로 최소화한 채 켠다.
  // 준비 전에 보이면 ready-to-show가 「이미 보인 창」으로 건너뛰어 최소화가 빠졌다(0.4.97 엔진 다시 검수 -c GA1)
  if(!from){orbBoot=null;if(startupMinimized&&window&&!window.isDestroyed()){if(mainWindowReady){arrivalShow=null;window.minimize();}deliverPendingAction();}else showPlatformMain();startupWindow?.dispose();startupWindow=null;return;}
  if(window&&!window.isDestroyed()&&mainWindowReady){orbBoot=null;showPlatformMain();setTimeout(()=>{startupWindow?.dispose();startupWindow=null;},50);return;}
  startupHandoff={bounds:from,done:false,timer:null};
  showPlatformMain();
}
/* 다른 창 뒤로 보인다. 최대화는 그 창이 처음 눌릴 때로 미룬다(0.4.96 검수 C3) */
function showBehind(){if(!window||window.isDestroyed())return;if(placementControl?.showBehind)placementControl.showBehind();else window.showInactive();}
function finishHandoff(){
  const handoff=startupHandoff;if(!handoff||handoff.done)return;handoff.done=true;clearTimeout(handoff.timer);startupHandoff=null;
  // 다른 창 뒤로 넘길 때는 최대화를 그 창이 처음 눌릴 때로 미룬다(0.4.96 검수 C3)
  if(window&&!window.isDestroyed()){if(arrivalShow==='behind'){arrivalShow=null;showBehind();}else{if(handoff.bounds.maximized&&!window.isMaximized())window.maximize();window.show();window.focus();}}
  setTimeout(()=>{startupWindow?.dispose();startupWindow=null;},50);
  // 드러남 값은 이 넘기기에만 쓴다. 나중에 앱 창을 다시 만들면 얼굴이 처음부터 드러난다
  setTimeout(()=>{if(!startupWindow)orbBoot=null;},2000);
}
/*
  앱에서 설치기로 넘기기 직전(1-가 구현 설계 2절 「앱에서 설치기로: 가림막」, 6절 「넘김 쪽지」). 쪽지와 가림막은 모양만 바꾼다.
  여기서 난 실패는 모두 삼키고, 그때는 가림막 없이 지금처럼 넘긴다.
  - 앱의 창 가운데 하나라도 보이고 앞에 있으면, 앱 창 위에 같은 자리로 업데이트 장면(절반 깎인 구와 글)을 서서히 덮은 뒤 그 아래에 가림막을 깐다.
  - 다른 창 뒤에 있으면 덮지 않고 그 창 바로 아래에 가림막을 깐다. 넘김 쪽지에 「뒤」로 적어 설치기와 새 앱도 앞으로 나서지 않게 한다.
  - 모든 창이 숨었거나 최소화면 가림막 없이 쪽지에 상태와 자리만 적는다(조용한 업데이트는 장치 1~3과 함께 다음 조각에서 한다).
*/
async function prepareUpdateHandoff({token,version,file}={}){
  try{
    const localAppData=process.env.LOCALAPPDATA;
    if(process.platform!=='win32'||!localAppData||smoke)return;
    endHandoff();
    const gen=handoffGen;
    const main=window&&!window.isDestroyed()?window:null;
    let shown=BrowserWindow.getAllWindows().filter(w=>!w.isDestroyed()&&w.isVisible()&&!w.isMinimized());
    const note={localAppData,token,appPid:process.pid,version,cut:0.5};
    if(!shown.length){
      // 모든 창이 숨었거나 최소화: 주 창 하나뿐이고 쓰다 만 초안이 없으면 조용히 바꾼다. 그 밖에는 설치기 창이 앱 창이 기억한 자리에 앞으로 뜬다
      // 시작 관문 단계(새 판을 받아 바로 넘기는 때)에는 앱 창이 아직 없다. 그때는 시작 창이 앱 창 자리이고 쓰다 만 초안도 없다.
      // 그래서 시작 창은 「다른 창」으로 세지 않고, 최소화는 시작 창이나 도착 쪽지로 본다(0.4.96 검수 D1 · F1)
      const startupWin=startupWindow?.browserWindow?.()||null;
      const others=BrowserWindow.getAllWindows().filter(w=>!w.isDestroyed()&&w!==main&&w!==startupWin);
      // 다만 시작 창이 있는데 보이지도 최소화되지도 않았으면 사람이 켠 실행에서 아직 그려지기 전이다(숨은 채 시작한 길에는 시작 창이 없다).
      // 그때는 조용히 가지 않는다. 설치기 창과 새 앱이 앞으로 뜬다(0.4.96 공개 후보 검수 D1 2차)
      const asked=!!startupWin&&!startupWin.isMinimized();
      // 창 안의 PULSE나 Workspace가 살아 있으면 조용히 가지 않는다. 그 안에 쓰던 글이 있는지 미리 물을 길이 없다(3단계 구현 설계 2.3, 4단계 3.1)
      const spaceOpen=()=>!!pulseView?.hasSurface()||!!workspaceView?.hasSurface();
      const draftless=!asked&&others.length===0&&!spaceOpen()&&(!main||!(await draftsUnsaved(main)));
      // 초안을 묻는 사이(0.7초까지) 뷰가 열렸으면(최소화된 창에 초대가 온 따위) 조용히 가지 않는다(3단계 GPT 엔진 검수 GA1)
      const quiet=draftless&&!spaceOpen();
      const minimized=!!(main?.isMinimized()||startupWin?.isMinimized()||!main&&!startupWin&&arrivalShow==='minimized');
      if(gen!==handoffGen)return;
      // 초안을 묻는 사이(0.7초까지) 사람이 창을 열었으면 조용히 가지 않고 보이는 넘김으로 간다(0.4.96 검수 C5)
      const reopened=BrowserWindow.getAllWindows().filter(w=>!w.isDestroyed()&&w.isVisible()&&!w.isMinimized());
      if(!reopened.length){
        const at=windowPlacement?.restore();
        if(writeHandoffNote({...note,bounds:at?screen.dipToScreenRect(null,at):null,maximized:at?.maximized===true,visibility:minimized?'minimized':'hidden',quiet})){quietQuit=quiet;handoffVisibility=minimized?'minimized':'hidden';}
        return;
      }
      shown=reopened;
    }
    const front=!!BrowserWindow.getFocusedWindow();
    let target=null;
    if(startupWindow?.isVisible())target=startupWindow.browserWindow();
    else if(front&&!startupWindow){
      const at=main&&main.isVisible()&&!main.isMinimized()?{...main.getNormalBounds(),maximized:main.isMaximized()}:windowPlacement?.restore();
      const gate={snapshot:()=>({state:'installing',platform:process.platform,currentVersion:app.getVersion(),latestVersion:version,progress:100,automatic:true}),isBlocking:()=>true,retry:()=>({ok:false}),openCurrent:()=>({ok:false}),install:()=>({ok:false})};
      handoffCover=createStartupUpdateWindow({BrowserWindow,session,ipcMain,appRoot:app.getAppPath(),gate,placement:()=>at,boot:()=>({kind:'handoff',startedAt:Date.now()}),icon:path.join(app.getAppPath(),'assets','platform.ico'),onClose:()=>{}});
      handoffCover.show({fade:true});
      await Promise.race([handoffCover.whenShown(),new Promise(resolve=>setTimeout(resolve,2000))]);
      if(gen!==handoffGen)return;
      target=handoffCover.browserWindow();
    }
    else target=main&&main.isVisible()&&!main.isMinimized()?main:shown[0];
    if(!target||target.isDestroyed())return;
    const curtainEvent=curtainEventName();
    // 가림막의 60초는 주 창이 닫힌 뒤부터 잰다. 덮는 창은 먼저 닫히고 주 창은 초안 물음에 머물 수 있다(검수 P2-3)
    const watch=main&&main.isVisible()&&!main.isMinimized()?main:target;
    const written=writeHandoffNote({...note,window:windowHandle(target.getNativeWindowHandle()),watchWindow:windowHandle(watch.getNativeWindowHandle()),bounds:screen.dipToScreenRect(target,target.getNormalBounds()),maximized:target.isMaximized(),visibility:front?'front':'behind',curtainEvent});
    if(written)handoffVisibility=front?'front':'behind';
    if(!written||quittingRequested&&!platformUpdate?.needsInstallHandoff())return;
    const launched=await launchCurtain({spawn,file,token});
    // 가림막을 기다리는 동안 넘김이 거둬졌으면(끝내기 취소, 넘김 실패) 방금 띄운 가림막을 바로 거둔다(검수 P2-1)
    if(gen!==handoffGen){launched?.cancel();return;}
    curtain=launched;
  }catch{}
}
/*
  앱을 닫으면 거기서 멈추는 일이 도는 중인지. 직원에게 맡긴 일, 아이디어 회의, 사업계획서 심사, 디자인 만들기, 숏폼 만들기, 치프에 맡긴 목표를 본다.
  치프는 확인을 기다리던 목표도 앱을 다시 켜면 「중단됨」으로 닫으므로 함께 본다. 이미 만든 서비스에만 묻고, 3초 안에 답이 없으면 도는 중으로 본다.
  하루 넘게 움직임이 없는 일은 잊은 것으로 본다. 직원 일과 치프는 마지막으로 움직인 때부터, 나머지는 도는 중이라고 처음 본 때(workSeen)부터 하루를 잰다
*/
const workSeen=new Map();
async function officeAtWork(){
  const account=officeLoginOf(accountStatus());if(!account){workSeen.clear();return false;}
  const read=async service=>{try{return await service?.snapshot(account)||{};}catch{return {};}},busy=service=>{try{return service?.isBusy()===true;}catch{return false;}};let timer=null;
  const seen=await Promise.race([Promise.all([read(officeEmployeeTasks),read(ideaOffice)]),new Promise(resolve=>{timer=setTimeout(resolve,3000);})]);clearTimeout(timer);
  const now=Date.now(),fresh=at=>now-at<24*60*60*1000,going={noAnswer:!seen,idea:seen?.[1].active===true,bizplan:busy(solioBizplanService),design:busy(solioDesignService),shortform:busy(solioShortformService?.ops)};
  for(const [name,on] of Object.entries(going)){if(!on)workSeen.delete(name);else if(!workSeen.has(name))workSeen.set(name,now);}
  let chief=0;try{chief=solioChiefService?.unfinishedAt()||0;}catch{}
  return [...workSeen.values()].some(fresh)||fresh(chief)||(seen?.[0].tasks||[]).some(t=>['running','terminal'].includes(t.status)&&fresh(t.updatedAt));
}
/*
  지금 앱을 쓰고 있는지를 업데이터에 답한다. 받아 둔 새 판으로 저절로 바꿔도 되는지는 업데이터가 정한다(platform-update.cjs restful).
  통화나 소리, 쓰다 만 글(draftsUnsaved), 도는 일(officeAtWork)이 있으면 바쁨이다. 따로 연 창이나 창 안의 PULSE, Workspace가 남아 있으면 조용히 바꿀 수 없어 설치 창이 앞으로 뜬다(prepareUpdateHandoff).
  그때는 숨어 있어도 보이는 창으로 답해, 하던 일 위로 설치 창이 나서지 않고 자리에 사람이 없는 때를 기다리게 한다.
*/
async function updatePresence(){
  const busy=quittingRequested||!!pulseView?.busy()||!!workspaceApp?.busy()||await officeAtWork()||!!window&&!window.isDestroyed()&&await draftsUnsaved(window,3000);
  const open=BrowserWindow.getAllWindows().filter(w=>!w.isDestroyed()),quiet=open.every(w=>w===window)&&!pulseView?.hasSurface()&&!workspaceView?.hasSurface();
  return {busy,visible:!quiet||open.some(w=>w.isVisible()&&!w.isMinimized()),minimized:open.some(w=>w.isMinimized()),idleMs:require('electron').powerMonitor.getSystemIdleTime()*1000};
}
/* 다시 만든 창이 보이면(또는 8초가 지나면) 가림막을 거둔다. 그 사이에 새 넘김이 시작됐으면 건드리지 않는다 */
function endHandoffWhenShown(){
  const gen=handoffGen,started=Date.now();
  const visible=()=>{const shown=startupWindow?.browserWindow?.()||(window&&!window.isDestroyed()?window:null);return !!shown&&shown.isVisible();};
  const tick=()=>{if(gen!==handoffGen)return;if(visible()||Date.now()-started>8000)endHandoff();else setTimeout(tick,50);};
  tick();
}
/*
  Workspace 화면 공유 고르기(4단계 구현 설계 4.2). Workspace 관리자가 보이는 뷰의 회사 출처 프레임이 청한 때만 부른다.
  화면과 창 목록(플랫폼 창 자신은 뺀다, 24개까지)을 화면에 이름 · 종류 · 작은 그림으로만 보낸다. 출처 ID는 보내지 않고 화면은 번호로 답한다.
  60초 안에 답이 없거나 null이면 거절이다. 한 번에 하나만 묻는다. 끝나면 빈 목록을 보내 화면의 고르기를 거둔다
*/
const SHARE_ANSWER_MS=60000,SHARE_MAX=24;
/*
  Workspace 로그인(4단계 구현 설계 2절 · 3.3, 검토 R1). 회사 서버는 messenger 제품의 토큰만 받는다. 그래서 Workspace 앱처럼 messenger 클라이언트의
  로그인을 따로 갖는다. 금고는 userData/WorkspaceAuth다. 플랫폼이 쓰는 Suite 기록을 따라가 같은 SYNK ID로만 선다(createSuiteFollower).
  처음 Workspace를 열 때 만든다. 그 금고가 비어 있으면 시스템 브라우저가 한 번 열려 같은 SYNK ID로 로그인을 마친다(플랫폼 로그인과 같은 길)
*/
function workspaceAuthConfig(){if(runtime.clientId!=='platform'||smoke||!runtime.auth?.clients?.messenger)return null;try{return configuration(runtime.auth,'messenger',runtime.mode);}catch{return null;}}
function ensureWorkspaceAuth(){
  if(workspaceAuth)return workspaceAuth;
  const config=workspaceAuthConfig();
  if(!config||!suiteStore||quittingRequested)return null;
  const store=createTokenStore({directory:path.join(app.getPath('userData'),'WorkspaceAuth'),safeStorage,scope:current.sessionScope+'.workspace',configFingerprint:config.fingerprint});
  const signInReturn=createSignInReturn();
  workspaceAuth=createAuthService({config,store,openExternal:url=>shell.openExternal(url),appVersion:app.getVersion(),device:suiteDeviceId,onChange:state=>{workspaceApp?.publishAuth(state);if(signInReturn(state))bringToFront(window,{app});}});
  workspaceFollower=createSuiteFollower({store:suiteStore,auth:workspaceAuth});
  void workspaceFollower.start();
  return workspaceAuth;
}
/*
  Workspace 뷰의 「내 수업」 교사 로그인(4단계 구현 설계 14.3). 따로 설치하던 Workspace 앱이 주던 교사 연결을 뷰에 준다. 금고는 userData/WorkspaceTeacher,
  플랫폼 Suite 기록을 따라 같은 SYNK ID로만 선다. 만들기만 하고 따라가기는 사람이 로그인을 누르거나 저장된 교사 로그인이 있을 때 켠다(workspace-teacher.cjs)
*/
function ensureWorkspaceTeacher(){
  if(workspaceTeacher)return workspaceTeacher;
  if(runtime.clientId!=='platform'||smoke||!runtime.auth?.clients?.teacher||!suiteStore||quittingRequested)return null;
  let config=null;try{config=configuration(runtime.auth,'teacher',runtime.mode);}catch{return null;}
  const signInReturn=createSignInReturn();
  workspaceTeacher=createWorkspaceTeacher({config,directory:path.join(app.getPath('userData'),'WorkspaceTeacher'),scope:current.sessionScope+'.workspace-teacher',safeStorage,openExternal:url=>shell.openExternal(url),appVersion:app.getVersion(),getDevice:()=>suiteDeviceId,
    // 교사 로그인은 지금 플랫폼 계정의 것만 보이고 쓰인다(GPT pc-retire-workspace-20261123 GA1). 플랫폼이 같은 계정의 토큰을 갱신하는 동안은
    // 그 계정으로 본다(officeAccountOf와 같은 꼴, Fable pc-retire-ws-publish-20261123 F1)
    getPlatformAccount:()=>{const state=accountStatus();return state?.signedIn===true&&state.status==='signed-in'?state.account?.synk_user_id||null:renewingAccount();},
    onChange:state=>{workspaceApp?.publishTeacherAuth(state);if(signInReturn(state))bringToFront(window,{app});},suiteStore,createTokenStore,createAuthService,createSuiteFollower});
  return workspaceTeacher;
}
const WORKSPACE_TEACHER_NONE=Object.freeze({configured:false,signedIn:false,status:'unconfigured',sessionGeneration:0,account:null,error:null});
const WORKSPACE_AUTH_NONE=Object.freeze({configured:false,signedIn:false,status:'unconfigured',account:null,error:null});
// 뷰의 native 연결 일곱 이름의 실제 일. 모두 Workspace 로그인으로 한다. 로그아웃도 Workspace 로그인만 끊는다(검토 R2)
function workspaceNative(){
  return {prepare:()=>{ensureWorkspaceAuth();},
    status:()=>ensureWorkspaceAuth()?.status()??WORKSPACE_AUTH_NONE,
    accountLoad:()=>{const service=ensureWorkspaceAuth();return service?service.accountRequest('load',{}):{ok:false,error:{code:'AUTH_UNAVAILABLE',message:'Workspace 로그인을 준비하지 못했어요.',retryable:false}};},
    signIn:async()=>{const service=ensureWorkspaceAuth();if(!service)return WORKSPACE_AUTH_NONE;await service.signIn();return service.status();},
    cancelSignIn:async()=>{const service=ensureWorkspaceAuth();return service?service.cancel():WORKSPACE_AUTH_NONE;},
    signOut:async()=>{const service=ensureWorkspaceAuth();return service?service.signOut():{ok:false};},
    // 직원 초대가 Workspace 로그인을 기다릴 때 Suite 따라가기를 한 번 더 돌린다(GPT 엔진 검수 c GA1 · GA5)
    retryLogin:()=>{ensureWorkspaceAuth();return workspaceFollower?.retry?.();},
    // 「내 수업」 교사 로그인(14.3). 화면이 부를 때 만든다
    teacher:{follow:()=>{try{workspaceTeacher?.follow();}catch{}},
      environment:()=>({...(ensureWorkspaceTeacher()?.environment()||{clientId:'teacher',authProduct:'world',embedded:true,hostClientId:'platform'}),mode:runtime.mode,platform:process.platform,arch:process.arch,version:app.getVersion()}),
      status:()=>ensureWorkspaceTeacher()?.status()??WORKSPACE_TEACHER_NONE,
      signIn:async()=>{const service=ensureWorkspaceTeacher();return service?service.signIn():WORKSPACE_TEACHER_NONE;},
      cancelSignIn:async()=>{const service=ensureWorkspaceTeacher();return service?service.cancelSignIn():WORKSPACE_TEACHER_NONE;},
      signOut:async()=>{const service=ensureWorkspaceTeacher();return service?service.signOut():{ok:true,status:WORKSPACE_TEACHER_NONE};},
      accountRequest:async(operation,params)=>{const service=ensureWorkspaceTeacher();return service?service.accountRequest(operation,params):{ok:false,error:{code:'AUTH_UNAVAILABLE',message:'내 수업 로그인을 준비하지 못했어요.',retryable:false}};}},
    // 토큰은 그 겉의 SYNK ID 것만, 그 겉이 살아 있을 때만 싣는다. Suite 따라가기가 아직 못 따라왔으면 깨우고 거절한다(GPT 엔진 검수 b GA1 · c GA4)
    companyRequest:(jar,{accountId,current}={})=>createCompanyRequests({entry:WORKSPACE_ENTRY,clientId:'messenger',session:jar,auth:{getAccessToken:()=>workspaceAccessToken(ensureWorkspaceAuth(),accountId,{refresh:()=>workspaceFollower?.refresh?.(),current}),current:()=>{try{return typeof current!=='function'||current()===true;}catch{return false;}}}})};
}
let shareAsk=null,shareSeq=0;
// 첫 판은 화면 소리를 주지 않는다(4단계 설계 4.2, 검토 R10). 고른 화면이나 창의 그림만 준다
async function chooseWorkspaceShare(){
  if(shareAsk||!window||window.isDestroyed()||typeof desktopCapturer?.getSources!=='function')return null;
  let sources=[];
  try{sources=await desktopCapturer.getSources({types:['screen','window'],thumbnailSize:{width:320,height:180},fetchWindowIcons:false});}catch{return null;}
  let own=null;try{own=window&&!window.isDestroyed()?window.getMediaSourceId():null;}catch{own=null;}
  sources=(Array.isArray(sources)?sources:[]).filter(source=>source&&typeof source.id==='string'&&/^(?:screen|window):/.test(source.id)&&source.id!==own).slice(0,SHARE_MAX);
  // 목록을 받는 사이 창이 숨거나 내려갔으면 묻지 않는다(GPT 엔진 검수 GA3)
  if(!sources.length||shareAsk||!window||window.isDestroyed()||!window.isVisible()||window.isMinimized())return null;
  const id=++shareSeq;
  const thumb=source=>{try{return source.thumbnail&&!source.thumbnail.isEmpty()?source.thumbnail.toDataURL():'';}catch{return '';}};
  const items=sources.map(source=>({name:String(source.name||'').slice(0,120),kind:source.id.startsWith('screen:')?'screen':'window',thumb:thumb(source)}));
  const picked=await new Promise(resolve=>{
    const finish=value=>{if(shareAsk?.id!==id)return;clearTimeout(shareAsk.timer);shareAsk=null;sendDesktop('synk:workspace-share-ask',{id,items:[]});resolve(value);};
    shareAsk={id,finish,count:items.length,timer:setTimeout(()=>finish(null),SHARE_ANSWER_MS)};
    shareAsk.timer.unref?.();
    sendDesktop('synk:workspace-share-ask',{id,items});
  });
  if(!Number.isInteger(picked)||picked<0||picked>=sources.length)return null;
  const source=sources[picked];
  return {video:source};
}
function answerWorkspaceShare(input){
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==2||!Number.isInteger(input.id))return {ok:false,code:'INVALID_INPUT'};
  const pick=input.pick;
  if(!(pick===null||Number.isInteger(pick)&&pick>=0&&pick<SHARE_MAX))return {ok:false,code:'INVALID_INPUT'};
  if(!shareAsk||shareAsk.id!==input.id||(pick!==null&&pick>=shareAsk.count))return {ok:false,code:'SHARE_NOT_ASKED'};
  shareAsk.finish(pick);return {ok:true};
}
function prefersReducedMotion(){try{return systemPreferences?.getAnimationSettings?.().prefersReducedMotion===true;}catch{return false;}}
/* 넘김이 취소되거나 실패했다: 가림막을 끝내고, 덮은 장면을 거두고, 쪽지를 지운다 */
/* 주 창 화면에 쓰다 만 글이 있는지 묻는다. 화면에서는 지킴이(renderer/typed-drafts.mjs)가 답한다. 넘기기 직전에는 0.7초, 바꿀 때인지 볼 때는 3초 안에 답이 없거나 묻지 못하면 「있음」이다(조용히 가지 않는다) */
function draftsUnsaved(win,timeoutMs=700){
  return new Promise(resolve=>{
    if(!win||win.isDestroyed()||win.webContents.isLoading?.()){resolve(true);return;}
    const id=++draftAskSeq;let timer=null,done=false;
    const finish=value=>{if(done)return;done=true;clearTimeout(timer);ipcMain.removeListener('synk:draft-answer',listener);resolve(value);};
    const listener=(event,answerId,unsaved)=>{if(win.isDestroyed()||event.sender!==win.webContents||event.senderFrame!==win.webContents.mainFrame||answerId!==id)return;finish(unsaved!==false);};
    ipcMain.on('synk:draft-answer',listener);
    timer=setTimeout(()=>finish(true),timeoutMs);
    try{win.webContents.send('synk:draft-check',id);}catch{finish(true);}
  });
}
function endHandoff(){
  handoffGen++;quietQuit=false;handoffVisibility=null;
  const lifted=curtain;curtain=null;lifted?.cancel();
  const cover=handoffCover;handoffCover=null;cover?.dispose();
  if(process.platform==='win32'&&process.env.LOCALAPPDATA)removeHandoffNote({localAppData:process.env.LOCALAPPDATA});
}
function beginPlatformStartup(recoveryCode=null,recoveryReleaseId=null,{hidden=false,initialError=null}={}){
  if(startupGate?.isBlocking()){showStartupWindow();return Promise.resolve();}
  startupAllowed=false;startupGate?.dispose();startupWindow?.dispose();startupWindow=null;orbBoot=null;
  startupGate=createStartupUpdateGate({updater:platformUpdate,platform:process.platform,recoveryCode,recoveryReleaseId,initialError,hidden,keepDeferred:!!initialError,carrying:()=>!!pendingDesktopAction,
    onSilentFailure:failure=>{if(!failure.silent)unseenFailure=failure;},onChange:state=>startupWindow?.publish(state),proceed:()=>handoffToMain()});
  if(!hidden&&(platformUpdate.snapshot().state!=='disabled'||recoveryCode||initialError))showStartupWindow();
  return startupGate.start();
}
function initializeMain(){
  if(mainInitialized||!startupAllowed||!appLocationReady)return;mainInitialized=true;
  const suiteDirectory=!smoke&&authConfig?path.join(app.getPath('appData'),'SYNK Desktop','Suite',sourceScope(runtime.mode,packaged),suiteBindingKey):null;
  suiteStore=suiteDirectory?createSuiteStore({directory:suiteDirectory,key:suiteBindingKey}):null;suiteDeviceId=suiteDirectory?suiteDevice({directory:suiteDirectory}):null;
  suitePublisher=suiteStore&&runtime.clientId==='platform'?createSuitePublisher({store:suiteStore,key:suiteBindingKey,onChange:()=>{if(auth)publishAuthState(projectAuth(auth.status()));}}):null;
  if(runtime.clientId==='platform'){
    desktopPreferences=createDesktopPreferences({directory:app.getPath('userData'),app,globalShortcut,getWindow:()=>window,onShow:action=>requestPlatformWindow(action),onAction:action=>sendDesktop('synk:desktop-action',action),onChange:()=>{sendDesktop('synk:desktop-preferences',desktopSnapshot());pulseView?.relayout();workspaceView?.relayout();},enabled:!smoke,packaged,name:current.appId});
    desktopPreferences.initialize();
    if(noticeInstallOwner()){
      const agendaTimer=setInterval(checkAgenda,30000);
      agendaTimer.unref();
      const power=require('electron').powerMonitor;
      power.on('resume',checkAgenda);
      app.once('will-quit',()=>{clearInterval(agendaTimer);power.removeListener('resume',checkAgenda);agendaService?.close();});
      const timer=setInterval(checkSolioDeadlines,15*60*1000);
      timer.unref();
      try{require('electron').powerMonitor.on('resume',checkSolioDeadlines);}catch{}
      app.once('will-quit',()=>clearInterval(timer));
      checkSolioDeadlines();
    }
    // 지난 삭제에서 이름까지 바꾸고 꺼진 폴더를 마저 지운다
    if(!smoke)void dataWipe().sweep().catch(()=>{});
    windowPlacement=windowPlacement||createWindowPlacement({directory:app.getPath('userData'),screen,enabled:!smoke});
    // 쓰던 글을 지키던 편집기는 PC 0.5.0에서 옛 화면과 함께 거뒀다. 남은 보관은 켤 때마다 지우고, 지우지 못하면 다음에 켤 때 다시 지운다(PC 0.5.0 설계 4.5 R4)
    try{fs.rmSync(path.join(app.getPath('userData'),'DraftRecovery'),{recursive:true,force:true});}catch{/* 다음에 켤 때 다시 지운다 */}
    draftRecovery=createDraftRecovery({directory:path.join(app.getPath('userData'),'DraftRecovery'),safeStorage,getAccount:accountStatus,configFingerprint:authConfig?.fingerprint||'unconfigured',enabled:!smoke,onChange:status=>sendDesktop('synk:draft-recovery-changed',status)});
    draftRecoveryRequests=createDraftRecoveryRequests({getAccount:accountStatus,recovery:draftRecovery});
  }
  if(runtime.clientId==='platform'&&process.platform==='win32'&&process.arch==='x64'&&packaged&&!smoke){
    const reported=new Set();
    trayMemory=createTrayMemoryReclaimer({getWindows:()=>BrowserWindow.getAllWindows(),getMetrics:()=>app.getAppMetrics(),
      // 숨은 창 안의 PULSE나 Workspace가 소리를 내거나 캡처되는 동안에도 줄이지 않는다(3단계 구현 설계 2.3). 뷰는 창 목록에 없다. 통화는 뷰가 숨어도 이어진다(4단계 3.1)
      busy:()=>quittingRequested||!platformTray?.isActive()||['downloading','opening'].includes(platformUpdate?.snapshot().state)||!!pulseView?.busy()||!!workspaceApp?.busy(),
      reportError:code=>{
        if(reported.has(code))return;reported.add(code);
        void fs.promises.appendFile(path.join(app.getPath('userData'),'tray-memory.log'),new Date().toISOString()+' '+code+'\n').catch(()=>process.emitWarning(code));
      }});
  }
  platformTray=createPlatformTray({app,Tray,Menu,icon:path.join(app.getAppPath(),'assets','platform.ico'),productName:current.productName,getWindow:()=>window,createWindow,onShow:()=>requestPlatformWindow(),onCloseToTray:trayMemory?.schedule,revealForQuit:()=>!quietQuit,enabled:runtime.clientId==='platform'&&process.platform==='win32'&&!smoke,shouldHide:()=>desktopPreferences?.snapshot().preferences.closeToTray!==false,onLaunchApp:id=>void launchFromTray(id)});
  // 숨어 있는 동안 따로 설치하거나 지운 Workspace를 늦어도 10분 안에 따라간다. 확인은 설치 표시 파일만 읽는다(설계 검토 D2)
  if(platformTray.isActive()&&!trayAppsTick&&typeof setInterval==='function'){trayAppsTick=setInterval(()=>void syncTrayApps(),600000);trayAppsTick.unref?.();}
  if(runtime.clientId==='platform'&&platformTray.isActive()&&arrivalShow!=='minimized'){
    const preferences=desktopPreferences.snapshot().preferences;
    const hidden=arrivalShow==='hidden'?preferences.closeToTray!==false:!arrivalShow&&autostartHidden&&preferences.startHidden;
    if(hidden){
      waitingForFirstWindow=true;autostartHidden=false;arrivalShow=null;
      initializeAccountServices();
      return;
    }
  }
  createWindow();
}
// 로그인 상태와 데스크톱 알림은 창을 한 번도 열지 않은 동안에도 동작한다.
function initializeAccountServices(){
  if(!auth){
    const store=createTokenStore({directory:app.getPath('userData'),safeStorage,scope:current.sessionScope,configFingerprint:authConfig?.fingerprint||'unconfigured'});
    if(runtime.clientId==='platform'&&!smoke)ensureEstimate();
    const signInReturn=createSignInReturn();
    auth=createAuthService({config:authConfig,store,openExternal:url=>shell.openExternal(url),appVersion:app.getVersion(),device:suiteDeviceId,onChange:state=>{suitePublisher?.publish(state);publishAuthState(projectAuth(state));if(signInReturn(state))bringToFront(window,{app});}});
    solioBackupSweep();
    pcProfileWarm();
    if(officeTaskSource)officeTasks();
    else if(officeMailOnly)officeReports();
    if(suiteStore&&runtime.clientId!=='platform'){suiteFollower=createSuiteFollower({store:suiteStore,auth});void suiteFollower.start();}else if(suitePublisher)void suitePublisher.initialize(auth);else void auth.initialize();
  }
  if(runtime.clientId==='platform'&&!careNotifications){
    careNotifications=createCareNotifications({directory:path.join(app.getPath('userData'),'CareNotifications'),safeStorage,getAccount:accountStatus,loadCare:()=>auth.accountRequest('careLoad',{}),shouldNotify:careReminderDue,Notification,icon:path.join(app.getAppPath(),'assets','platform.ico'),openCare:()=>shell.openExternal('https://synk.im/care/#synk-platform-account='+encodeURIComponent(accountStatus().account.synk_user_id)),enabled:!smoke,configFingerprint:authConfig?.fingerprint||'unconfigured',onChange:value=>sendDesktop('synk:care-notifications-changed',value)});
    careNotifications.start();
  }
  startSolioBots();
  startStandard();
}
// 창을 만드는 동안에도 두 번째 실행의 부름이 끼어든다. 그때 또 만들면 보이지 않는 창이 하나 남아 조용한 업데이트가 걸리지 않는다
let creatingWindow=false;
function createWindow(){
  if(!startupAllowed){showStartupWindow();return;}
  if(!appLocationReady||creatingWindow)return;
  waitingForFirstWindow=false;
  mainWindowReady=false;
  let smokeDownload=null;const smokeNetworkRequests=[],smokeConsoleErrors=[];
  const partition='persist:'+current.sessionScope,ownSession=session.fromPartition(partition);
  initializeAccountServices();
  // Keeping an unsaved PULSE draft while quitting cancels the quit and a pending
  // update install, as the platform window's own will-prevent-unload handler
  // below does. PULSE's view is not attached to the tray, so its quit state
  // is reset here; leaving the page without quitting changes nothing.
  // PULSE는 플랫폼 창 안의 뷰로 연다(3단계 구현 설계 2절). 뷰를 보일지는 화면이 정하고, 뷰의 상태와 띠로 가는 F6은 화면에 알린다
  if(runtime.clientId==='platform'&&!pulseView)pulseView=createSpaceViewHost({WebContentsView,getWindow:()=>window,onChange:value=>sendDesktop('synk:pulse-view-changed',value),onFocusBand:()=>sendDesktop('synk:pulse-view-event',{type:'focus-band'}),onHidden:()=>sendDesktop('synk:pulse-view-event',{type:'hidden'})});
  if(runtime.clientId==='platform'&&!pulseApp)pulseApp=createPulseApp({clientId:runtime.clientId,getAccount:accountStatus,getRenewingAccount:renewingAccount,getAccountGeneration:pulseAccountGeneration,createSurface:options=>pulseView.createSurface(options),session,dialog,openExternal:url=>shell.openExternal(url),getDownloads:()=>app.getPath('downloads'),onUnloadKept:()=>{if(!quittingRequested)return;quittingRequested=false;platformTray?.cancelQuit();startupWindow?.cancelQuit();platformUpdate?.cancelInstall();startupGate?.cancelInstall();}});
  // Workspace도 플랫폼 창 안의 뷰로 연다(4단계 구현 설계 3절). 자리는 PULSE와 따로 하나다. 어느 뷰를 보일지는 화면이 정한다
  if(runtime.clientId==='platform'&&!workspaceView)workspaceView=createSpaceViewHost({WebContentsView,getWindow:()=>window,onChange:value=>sendDesktop('synk:workspace-view-changed',value),onFocusBand:()=>sendDesktop('synk:workspace-view-event',{type:'focus-band'}),onHidden:()=>sendDesktop('synk:workspace-view-event',{type:'hidden'})});
  // 로그인 길은 플랫폼의 SYNK ID 하나다(설계 2절). 뷰의 native 연결 뒤는 플랫폼 로그인이 아니라 Workspace 로그인(messenger 클라이언트)이다(설계 3.3, 검토 R1 · R2 · R12)
  if(runtime.clientId==='platform'&&!workspaceApp)workspaceApp=createWorkspaceApp({clientId:runtime.clientId,getAccount:accountStatus,getRenewingAccount:renewingAccount,createSurface:options=>workspaceView.createSurface(options),closeSurfaceForExit:()=>workspaceView.closeForExit(),isSurfaceVisible:()=>workspaceView.visible(),session,dialog,openExternal:url=>shell.openExternal(url),getDownloads:()=>app.getPath('downloads'),
    native:workspaceNative(),
    chooseShare:()=>chooseWorkspaceShare(),onUnloadKept:()=>{if(!quittingRequested)return;quittingRequested=false;platformTray?.cancelQuit();startupWindow?.cancelQuit();platformUpdate?.cancelInstall();startupGate?.cancelInstall();}});
  // The company entry: one fixed company window at a time in an in-memory partition bound to the verified account and
  // its generation (company-entry.cjs), and main's own lookup of the member's company destinations
  // (company-entry-destinations.cjs). A customer invite the company receiver classified goes once to the PULSE manager
  // as exactly {token,requestId,accountGeneration}, and PULSE's answer returns in the contract's codes; cancelling that
  // request cancels the same PULSE invite by the same two IDs. Keeping an unsaved company draft while quitting cancels
  // the quit, as for PULSE. A destination the lookup confirmed opens only through the existing product functions: the
  // in-window Workspace view and the PULSE window opening, each with its own sign-in and access checks.
  if(runtime.clientId==='platform'&&!companyEntry){
    companyPartitions=createCompanyEntryPartitions({session,getBinding:companyBinding});
    companyEntry=createCompanyEntryManager({BrowserWindow,session,getBinding:companyBinding,selectCompanyPartition:binding=>companyPartitions.select(binding),openEmployeeSurface:binding=>workspaceApp.surfaceForInvite(binding),deliverCustomer:request=>Promise.resolve(pulseApp.openInvite(request)).then(companyAnswerFromPulse),cancelCustomer:request=>companyAnswerFromPulse(pulseApp.cancelInvite(request)),dialog,onUnloadKept:()=>{if(!quittingRequested)return;quittingRequested=false;platformTray?.cancelQuit();startupWindow?.cancelQuit();platformUpdate?.cancelInstall();startupGate?.cancelInstall();}});
    companyDestinations=createCompanyEntryDestinations({getBinding:companyBinding,getAccessToken:()=>auth.getAccessToken(),fetcher:typeof globalThis.fetch==='function'?globalThis.fetch.bind(globalThis):null,openWorkspace:()=>workspaceApp.open(),openPulse:()=>pulseApp.open()});
  }
  if(runtime.clientId==='messenger'&&!teacherService){
    const teacherKey=teacherAuthConfig?suiteKey(teacherAuthConfig,runtime.mode):null;
    const teacherDirectory=!smoke&&teacherAuthConfig?path.join(app.getPath('appData'),'SYNK Desktop','Suite',sourceScope(runtime.mode,packaged),teacherKey):null;
    const teacherSuite=teacherDirectory?createSuiteStore({directory:teacherDirectory,key:teacherKey}):null;
    teacherService=createMessengerTeacherService({config:teacherAuthConfig,directory:path.join(app.getPath('userData'),'Teacher'),scope:current.sessionScope+'.teacher',safeStorage,openExternal:url=>shell.openExternal(url),appVersion:app.getVersion(),device:teacherDirectory?suiteDevice({directory:teacherDirectory}):null,onChange:state=>sendMessengerTeacherAuth(window,state,entry,runtime.clientId),suiteStore:teacherSuite,createTokenStore,createAuthService,createSuiteFollower});
    void teacherService.initialize();
  }
  // Same page permissions are not implicit desktop permissions. Media remains unavailable until a deliberate consent flow is implemented.
  // The one exception is WORLD's study reminders: notifications its own trusted page asks for in the main window (security.cjs).
  const worldNotification=(contents,permission,url,isMainFrame)=>nativeNotifications&&!!window&&!window.isDestroyed()&&contents===window.webContents&&worldNotificationAllowed({clientId:runtime.clientId,permission,url,entry,isMainFrame});
  // The other is the evening moon: audio only, from the native main window, right after the user touches the moon (security.cjs, solio-moon.cjs).
  const moonMic=(contents,permission,url,isMainFrame,media)=>!!window&&!window.isDestroyed()&&contents===window.webContents&&moonMicAllowed({clientId:runtime.clientId,permission,url,isMainFrame,media,armed:moonService?.armed()===true});
  // Copy buttons: writing text only, from the native main window. Reading the clipboard stays closed (security.cjs).
  const copying=(contents,permission,url,isMainFrame)=>!!window&&!window.isDestroyed()&&contents===window.webContents&&copyAllowed({clientId:runtime.clientId,permission,url,isMainFrame});
  ownSession.setPermissionRequestHandler((contents,permission,callback,details)=>callback(worldNotification(contents,permission,details?.requestingUrl,details?.isMainFrame)||moonMic(contents,permission,details?.requestingUrl,details?.isMainFrame,details?.mediaTypes)||copying(contents,permission,details?.requestingUrl,details?.isMainFrame)));
  ownSession.setPermissionCheckHandler((contents,permission,_origin,details)=>worldNotification(contents,permission,details?.requestingUrl||contents?.getURL?.(),details?.isMainFrame)||moonMic(contents,permission,details?.requestingUrl||contents?.getURL?.(),details?.isMainFrame,details?.mediaType?[details.mediaType]:[])||copying(contents,permission,details?.requestingUrl||contents?.getURL?.(),details?.isMainFrame));
  if(smoke&&runtime.clientId==='platform')ownSession.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*','ws://*/*','wss://*/*']},(details,callback)=>{smokeNetworkRequests.push(details.url);callback({cancel:true});});
  // A development entry on a fixed local port is loaded only while this OS user's own program answers it.
  else if(localServer.required)ownSession.webRequest.onBeforeRequest({urls:['http://*/*','ws://*/*']},(details,callback)=>localServer.decide(details.url,callback));
  ownSession.webRequest.onHeadersReceived((details,callback)=>callback({responseHeaders:{...details.responseHeaders,'Content-Security-Policy':[details.url.startsWith('synk-desktop://platform/')?nativeContentSecurityPolicy():details.url.startsWith('synk-desktop://status/')?connectionContentSecurityPolicy():contentSecurityPolicy(details.resourceType)]}}));
  ownSession.removeAllListeners('will-download');
  ownSession.on('will-download',createDownloadHandler({getWindow:()=>window,session:ownSession,entry,clientId:runtime.clientId,
    configureSave(item,spec){
      if(smoke){const dir=smokeArtifacts;fs.mkdirSync(dir,{recursive:true});item.setSavePath(path.join(dir,runtime.clientId+'-synthetic-export.'+spec.extension));item.once('done',(_event,state)=>{smokeDownload={state,mime:item.getMimeType(),size:item.getReceivedBytes()};});return;}
      item.setSaveDialogOptions({title:'SYNK 기록 저장',defaultPath:path.join(app.getPath('downloads'),item.getFilename()),filters:[{name:spec.filterName,extensions:[spec.extension]}]});
    },
    onDenied(reason){if(smoke||!window||window.isDestroyed())return;dialog.showMessageBox(window,{type:'info',title:'SYNK 기록 저장',message:reason==='session'?'회사 계정으로 로그인한 뒤 다시 저장해 주세요.':'이 파일은 앱에서 저장할 수 없어요.',detail:runtime.clientId==='messenger'?'작업실의 AI 업무 연습 기록(TXT)만 64KB까지 저장할 수 있어요.':'JSON 기록은 32MB까지만 저장할 수 있어요. 더 큰 기록은 웹에서 내보내 주세요.'});},
  }));
  if(!protocolRegistered){const nativeContent=createNativeContent({appRoot:app.getAppPath(),packaged}),connectionContent=createConnectionContent({appRoot:app.getAppPath(),clientId:runtime.clientId,mode:runtime.mode,entry,messengerCloudPreview:runtime.messengerCloudPreview,worldCloudPreview:runtime.worldCloudPreview,productName:current.productName});ownSession.protocol.handle('synk-desktop',request=>request.url.startsWith('synk-desktop://platform/')&&runtime.clientId==='platform'?nativeContent(request):connectionContent(request));}
  protocolRegistered=true;
  const isPlatform=runtime.clientId==='platform';
  // 시작 창에서 넘어올 때는 시작 창이 있던 자리 그대로 만든다(사람이 시작 창을 옮겼어도 따라간다)
  const handoffBounds=isPlatform?startupHandoff?.bounds:null;
  const placement=isPlatform?(handoffBounds?{...windowPlacement.restore(),x:handoffBounds.x,y:handoffBounds.y,width:handoffBounds.width,height:handoffBounds.height,maximized:handoffBounds.maximized}:windowPlacement.restore()):null;
  creatingWindow=true;try{window=new BrowserWindow({width:isPlatform?1440:1180,height:isPlatform?940:860,minWidth:isPlatform?960:720,minHeight:isPlatform?680:580,...(placement?{x:placement.x,y:placement.y,width:placement.width,height:placement.height,minWidth:placement.minWidth,minHeight:placement.minHeight}:{}),title:current.productName,icon:path.join(app.getAppPath(),'assets',isPlatform&&process.platform==='win32'?'platform.ico':runtime.clientId+'.png'),show:false,autoHideMenuBar:true,frame:!isPlatform,backgroundColor:isPlatform?'#000000':'#ffffff',webPreferences:preferences(path.join(__dirname,'preload.cjs'),partition)});}finally{creatingWindow=false;}
  Menu.setApplicationMenu(process.platform==='darwin'?Menu.buildFromTemplate([{label:current.productName,submenu:[{role:'about'},{role:'quit'}]},{label:'Edit',submenu:[{role:'undo'},{role:'redo'},{type:'separator'},{role:'cut'},{role:'copy'},{role:'paste'},{role:'selectAll'}]}]):null);
  const contents=window.webContents;
  contents.on('did-finish-load',sendTeachingView);
  if(isPlatform)contents.on('did-stop-loading',deliverPendingAction);
  // 새 문서는 preload가 synk:auth-key로 첫 열쇠를 받는다. 그 호출을 놓쳤거나 그사이 계정이 바뀌었으면 한 번 더 알려 확인을 받는다
  if(isPlatform)contents.on('did-finish-load',()=>lifecycle.greet());
  if(isPlatform){placementControl=windowPlacement.attach(window,{maximized:placement.maximized});contents.on('did-finish-load',()=>desktopPreferences.applyWindow(window));}
  if(isPlatform)contents.on('did-stop-loading',deliverSolioScreens);
  // 호스트의 확인 창은 이 창을 주인으로 뜬다. 창이 새로 생기면 핸들을 다시 보낸다(SOLIO_ONE_CLIENT.md 2.6 window)
  if(isPlatform)solioDoorService?.windowChanged();
  // 워크플로우 계기판 자리는 앞 창에 붙어 있던 것을 닫는다. 새 화면이 자리를 다시 알린다
  if(isPlatform)workflowBoardDoorService?.windowChanged();
  // A new document committed in the platform window drops the company assignment its former document confirmed and
  // ends that document's lookup in flight (company-entry-destinations.cjs invalidate). Electron sends did-navigate only
  // for a main-frame document that actually changed: a move inside the same document, a subframe, and a navigation
  // will-navigate stopped (an outside link opened in the browser) keep the record.
  if(isPlatform)contents.on('did-navigate',()=>companyDestinations?.invalidate());
  // The Workspace page keeps unsaved drafts with beforeunload; without this prompt closing, reopening or quitting is cancelled with no word (10-22).
  if(isPlatform)installDraftExitGuard({contents,window,dialog,getRecoveryAvailable:()=>!!draftRecovery?.available(),skip:()=>!!dataWipeService?.reloading()});else if(runtime.clientId==='messenger')installDraftExitGuard({contents,window,dialog,text:WORKSPACE_EXIT_TEXT});
  platformTray?.attachWindow(window);
  // 창이 정말 닫히기 전에 창 안의 PULSE를 먼저 닫으며 쓰던 글을 묻는다. 트레이가 숨기는 닫기와 세션 끝은 지나간다(3단계 구현 설계 3절).
  // 「돌아가서 저장」이나 PULSE가 답하지 않으면 끝내기와 업데이트 설치를 되돌리고(PULSE 관리자의 onUnloadKept와 같은 일, 답이 없을 때는 그쪽이 불리지 않는다 · 설계 검토 R4),
  // 창을 보이고 화면을 PULSE로 데려간다. 트레이를 끈 사람의 창 닫기도 같다(설계 검토 R10). 다시 끝낼 때는 setImmediate로 미룬다
  if(isPlatform&&pulseView)pulseView.installCloseGate(window,{quitting:()=>quittingRequested,quit:()=>setImmediate(()=>app.quit()),onKept:()=>{if(quittingRequested){quittingRequested=false;platformTray?.cancelQuit();startupWindow?.cancelQuit();platformUpdate?.cancelInstall();startupGate?.cancelInstall();}if(!window||window.isDestroyed())return;if(window.isMinimized())window.restore();window.show();window.focus();sendDesktop('synk:pulse-view-event',{type:'reveal'});}});
  // 화면 공유를 묻는 동안 창이 숨거나 플랫폼 화면이 새 문서를 실으면 그 물음은 거절로 끝낸다(4단계 설계 4.2, 검토 R20)
  if(isPlatform){
    const forgetCardFiles=()=>{if(cardContents===contents){cardReconciliation?.discard();cardContents=null;}};
    window.once('closed',forgetCardFiles);
    contents.once('destroyed',forgetCardFiles);
    contents.on('render-process-gone',forgetCardFiles);
    contents.on('did-start-navigation',(details,_url,isInPlace,isMainFrame)=>{
      if((details?.isMainFrame??isMainFrame)===true&&(details?.isSameDocument??isInPlace)!==true)forgetCardFiles();
    });
  }
  if(isPlatform){window.on('hide',()=>shareAsk?.finish(null));window.on('minimize',()=>shareAsk?.finish(null));contents.on('did-start-navigation',(details,_url,isInPlace,isMainFrame)=>{const main=details?.isMainFrame??isMainFrame,same=details?.isSameDocument??isInPlace;if(main===true&&same!==true)shareAsk?.finish(null);});}
  // Workspace 자리에도 같은 문을 단다. PULSE 문이 막고 자기 공간을 닫은 뒤 close()를 다시 부르면 이 문의 차례다(4단계 구현 설계 3.1)
  if(isPlatform&&workspaceView)workspaceView.installCloseGate(window,{quitting:()=>quittingRequested,quit:()=>setImmediate(()=>app.quit()),onKept:()=>{if(quittingRequested){quittingRequested=false;platformTray?.cancelQuit();startupWindow?.cancelQuit();platformUpdate?.cancelInstall();startupGate?.cancelInstall();}if(!window||window.isDestroyed())return;if(window.isMinimized())window.restore();window.show();window.focus();sendDesktop('synk:workspace-view-event',{type:'reveal'});}});
  // 쓰던 글을 지키려고 끝내기를 그만두면 끝내는 중 표시를 되돌린다. Workspace도 같다. 되돌리지 않으면 화면 프로세스 되살리기가 끝내는 중으로 보고 멈춘다(엔진 검수 GA1)
  contents.on('will-prevent-unload',event=>{if(!event.defaultPrevented){quittingRequested=false;if(isPlatform){startupWindow?.cancelQuit();platformUpdate?.cancelInstall();startupGate?.cancelInstall();}}});
  if(smoke)contents.on('console-message',details=>{if(details.level==='error')smokeConsoleErrors.push({message:details.message.slice(0,300),source:details.sourceId.split('?')[0],line:details.lineNumber});});
  const send=(channel,value)=>sendDesktop(channel,value);
  const windowState=()=>({maximized:window.isMaximized(),minimized:window.isMinimized(),focused:window.isFocused(),platform:process.platform});
  for(const event of ['maximize','unmaximize','minimize','restore','focus','blur'])window.on(event,()=>send('synk:window-state-changed',windowState()));
  contents.on('context-menu',(_event,params)=>{if(!isPlatform)return;const template=[];if(params.isEditable)template.push({role:'undo'},{role:'redo'},{type:'separator'},{role:'cut'},{role:'copy'},{role:'paste'},{role:'selectAll'});else if(params.selectionText)template.push({role:'copy'});if(template.length)Menu.buildFromTemplate(template).popup({window});});
  let lastExternal=0;
  function external(url){const destination=externalDestination(url,entry,runtime.clientId,runtime.mode);if(destination&&Date.now()-lastExternal>1500&&!smoke){lastExternal=Date.now();shell.openExternal(destination).catch(()=>{});}}
  contents.setWindowOpenHandler(({url})=>{external(url);return {action:'deny'};});
  contents.on('will-attach-webview',event=>event.preventDefault());
  contents.on('will-navigate',(event,url)=>{if(!allowedNavigation(url,entry,runtime.clientId)){event.preventDefault();external(url);}});
  contents.on('will-redirect',(event,url)=>{if(!allowedNavigation(url,entry,runtime.clientId))event.preventDefault();});
  ensureInstallations();
  // 창이 생기면 화면이 로그인 다시 확인을 맡는다
  if(hiddenAuthRetry){clearTimeout(hiddenAuthRetry);hiddenAuthRetry=null;}
  // 창이 보이거나 초점을 받을 때 지금 주 프레임에 화면이 없으면 첫 화면을 싣는다. 화면 프로세스의 종료 알림을 받지 못했어도 같다(2026-11-19 설계 검토).
  // 이미 보이고 초점이 있는 창은 트레이 열기와 다시 실행이 showPlatformMain(Workspace는 second-instance)에서 본다
  window.on('show',()=>{connectionRecovery?.recoverIfGone?.();});
  let focusClientsTimer=null,focusClientsPending=false,focusClientsInFlight=false;
  const runFocusClientsCheck=async()=>{
    if(focusClientsInFlight){focusClientsPending=true;return;}
    focusClientsInFlight=true;
    focusClientsPending=false;
    let ok=false;
    try{
      const list=await installations.getClients();
      lastFocusClientsCheckAt=Date.now();
      ok=true;
      send('synk:clients-changed',list);
    }catch{}finally{
      focusClientsInFlight=false;
      if(!ok)focusClientsPending=false;
      else if(focusClientsPending&&window&&!window.isDestroyed())scheduleFocusClientsCheck();
    }
  };
  const scheduleFocusClientsCheck=()=>{
    if(focusClientsInFlight){focusClientsPending=true;return;}
    const at=Date.now(),elapsed=at-lastFocusClientsCheckAt;
    if(elapsed<0||elapsed>=FOCUS_CLIENTS_COOLDOWN_MS){
      if(focusClientsTimer){clearTimeout(focusClientsTimer);focusClientsTimer=null;}
      void runFocusClientsCheck();
      return;
    }
    focusClientsPending=true;
    if(focusClientsTimer)return;
    focusClientsTimer=setTimeout(()=>{
      focusClientsTimer=null;
      if(focusClientsPending&&window&&!window.isDestroyed())void runFocusClientsCheck();
    },Math.max(10,FOCUS_CLIENTS_COOLDOWN_MS-elapsed));
    focusClientsTimer.unref?.();
  };
  window.on('closed',()=>{if(focusClientsTimer){clearTimeout(focusClientsTimer);focusClientsTimer=null;}focusClientsPending=false;});
  window.on('focus',()=>{connectionRecovery?.recoverIfGone?.();scheduleFocusClientsCheck();});
  window.on('focus',()=>copyCatch.front());
  // 창이 보이거나 초점을 받으면 트레이의 앱 줄도 다시 본다. 설치 생명주기는 설치 · 삭제를 알리지 않는다(PC 0.5.0 설계 검토 D2)
  if(isPlatform)for(const event of ['show','focus'])window.on(event,()=>{void syncTrayApps();solioBotsService?.opened();});
  // 표준이 열어 드린 자리(Windows 설정, 사이트)를 고치고 돌아오시면 그 건을 바로 다시 본다
  if(isPlatform)window.on('focus',()=>stdRound('back'));
  // 최소화한 채 되돌려 켠 앱의 미룬 실패는 사람이 작업 표시줄에서 창을 되살릴 때 보인다(0.4.97 엔진 검수 GA2)
  if(isPlatform)window.on('restore',()=>{showKeptFailure();});
  if(isPlatform){
    window.on('show',deliverSolioScreens);
    window.on('restore',deliverSolioScreens);
  }
  const companyRequest=createCompanyRequests({entry,clientId:runtime.clientId,session:ownSession,auth});
  // The company entry's refusals before its own service sees a request (another client, the smoke run, the sign-in
  // suite not ready) have the same answer form (company-entry.cjs entryRefusal).
  const companyEntryCall=(operation,input,unavailable)=>{
    if(!isPlatform||smoke||!companyEntry||!companyDestinations)return entryRefusal(input,unavailable,false);
    return requireSuite(operation).then(result=>result?.code==='SUITE_UNAVAILABLE'?entryRefusal(input,'TEMPORARY_UNAVAILABLE',true):result);
  };
  // The platform window and main frame that asked, read just after the sender check accepted them. A lookup that
  // outlives them (another window, another document) ends without reading its answer, and the assignment it confirmed
  // opens only for that same window and frame.
  const platformSender=()=>{const asked=window,frame=asked?.webContents?.mainFrame;return ()=>!!asked&&asked===window&&!asked.isDestroyed()&&asked.webContents.mainFrame===frame&&frame?.detached!==true&&trustedEntry(frame?.url,entry,runtime.clientId);};
  // One public cancel for the request the portal names by exactly {requestId,accountGeneration}: a company invite
  // hand-off (and the PULSE invite a customer code was passed on to, by the same two IDs), a lookup in flight or the
  // assignment it confirmed, or the portal's own PULSE invite. Each part matches both IDs exactly, so another request
  // or generation is left alone. The answer is how the matched request ended, in the company entry's public form
  // (CANCELLED before its token left main, HANDOFF_UNCONFIRMED after), or null when nothing matched.
  const cancelCompanyEntry=input=>{const company=companyEntry.cancel(input),lookup=companyDestinations.cancel(input),pulse=companyAnswerFromPulse(pulseApp.cancelInvite(input));return company??lookup??pulse??null;};
  const handlers={
    'synk:environment':()=>({clientId:runtime.clientId,mode:runtime.mode,platform:process.platform,arch:process.arch,version:app.getVersion(),sessionScope:current.sessionScope,nativeShell:isPlatform,closeToTray:!!platformTray?.isActive()&&desktopPreferences?.snapshot().preferences.closeToTray!==false,teacherPreviewAvailable:teacherPreview.available(),productPreviewsAvailable:productPreviews.available(),publicAppsAvailable:publicApps.available(),qaGuestEntry:smoke||globalThis.__synkNativeQAGuestEntry===true,...(runtime.clientId==='world'?{worldRoutes:WORLD_ROUTE_NAMES,worldTrail:TRAIL_OPERATIONS}:{})}),
    'synk:desktop-preferences':()=>desktopSnapshot(),
    'synk:care-notifications-status':()=>isPlatform?careNotifications.status():{ok:false,code:'LAUNCHER_ONLY'},
    'synk:care-notifications-configure':configureCareNotifications,
    'synk:care-notifications-test':()=>isPlatform&&!smoke?careNotifications.test():{ok:false,code:'LAUNCHER_ONLY'},
    'synk:update-status':()=>platformUpdate?.snapshot()||{ok:false,state:'disabled',code:'UPDATE_UNAVAILABLE'},
    'synk:check-for-update':()=>platformUpdate?.checkForUpdate()||{ok:false,state:'disabled',code:'UPDATE_UNAVAILABLE'},
    'synk:download-update':()=>platformUpdate?.downloadUpdate()||{ok:false,state:'disabled',code:'UPDATE_UNAVAILABLE'},
    'synk:install-update':()=>platformUpdate?.installUpdate()||{ok:false,state:'disabled',code:'UPDATE_UNAVAILABLE'},
    'synk:desktop-preferences-update':patch=>{if(!isPlatform)return {ok:false,code:'LAUNCHER_ONLY'};const result=desktopPreferences.update(patch);return result.ok?desktopSnapshot():result;},
    'synk:copy-platform-diagnostics':input=>isPlatform&&!smoke?copyDiagnostics({clipboard,input,environment:{platform:process.platform,arch:process.arch,version:app.getVersion(),mode:runtime.mode},account:accountStatus()}):{ok:false,code:'CLIPBOARD_UNAVAILABLE'},
    'synk:draft-recovery-status':owner=>isPlatform?draftRecoveryRequests.status(owner):{ok:false,code:'LAUNCHER_ONLY'},
    'synk:draft-recovery-enabled':(value,owner)=>isPlatform?draftRecoveryRequests.setEnabled(value,owner):{ok:false,code:'LAUNCHER_ONLY'},
    'synk:draft-recovery-load':(slot,owner)=>isPlatform?draftRecoveryRequests.load(slot,owner):{ok:false,code:'LAUNCHER_ONLY'},
    'synk:draft-recovery-save':(slot,value,owner)=>isPlatform?draftRecoveryRequests.save(slot,value,owner):{ok:false,code:'LAUNCHER_ONLY'},
    'synk:draft-recovery-clear':(slot,owner)=>isPlatform?draftRecoveryRequests.clear(slot,owner):{ok:false,code:'LAUNCHER_ONLY'},
    'synk:open-estimate':openEstimate,
    'synk:open-calm':openCalm,
    'synk:open-public-app':id=>requireSuite(()=>publicApps.open(id)),
    'synk:open-portal-purpose':id=>isPlatform&&!smoke?requireSuite(()=>portalNavigation.openPurpose(id)):{ok:false,code:'PORTAL_PURPOSE_UNAVAILABLE'},
    'synk:teacher-preview':()=>requireSuite(()=>teacherPreview.open()),
    'synk:product-preview':id=>requireSuite(()=>productPreviews.open(id)),
    'synk:clients':()=>installations.getClients(),'synk:launch':id=>requireSuite(()=>installations.launch(id)),
    'synk:prepare-client':id=>installations.prepareClient(id),'synk:cancel-preparation':id=>installations.cancelPreparation(id),'synk:open-installer':id=>installations.openInstaller(id),
    // 업데이트 뒤의 첫 장면은 시작 창이 끝까지 그린다. 앱 창은 그 끝(쉬는 구, 뜬 눈)에서 잇는다
    'synk:orb-boot':()=>isPlatform?(orbBoot?.kind==='arrive'?{kind:'back',startedAt:orbBoot.startedAt-60000}:orbBoot):null,
    'synk:orb-first-frame':()=>{if(isPlatform)finishHandoff();return {ok:true};},
    'synk:window-state':windowState,'synk:window-action':action=>{if(!isPlatform)return {ok:false,code:'LAUNCHER_ONLY'};if(action==='minimize')window.minimize();else if(action==='toggle-maximize'){if(window.isMaximized())window.unmaximize();else window.maximize();}else if(action==='close')window.close();else return {ok:false,code:'INVALID_WINDOW_ACTION'};return {ok:true};},
    'synk:auth-status':accountStatus,'synk:auth-sign-in':async()=>{if(suitePublisher&&!suitePublisher.beginSignIn())return accountStatus();await auth.signIn();await lifecycle.settled();return accountStatus();},'synk:auth-sign-up':openAccountSignUp,'synk:auth-cancel':async()=>{const result=await auth.cancel();await lifecycle.settled();return result;},'synk:auth-key':()=>lifecycle.firstKey(),'synk:auth-ack':key=>lifecycle.ack(key),'synk:auth-sign-out':signOutAccount,
    'synk:account-request':(operation,params)=>requireSuite(()=>auth.accountRequest(operation,params)),'synk:company-request':companyRequest,
    'synk:account-identity':()=>isPlatform?requireSuite(()=>auth.identity()):{ok:false,code:'LAUNCHER_ONLY'},'synk:auth-security':section=>openAccountSecurity(section),'synk:auth-recover':openAccountRecover,
    // 창 안의 PULSE 뷰(3단계 구현 설계 2.3). 자리와 보이기는 꼭 {visible, top}만 받는다(pulse-view.cjs pulseViewPlacement)
    'synk:pulse-view-place':input=>isPlatform&&pulseView?pulseView.place(input):{ok:false,code:'LAUNCHER_ONLY'},
    'synk:pulse-view-state':()=>isPlatform&&pulseView?pulseView.state():{open:false},
    'synk:pulse-view-focus':()=>isPlatform&&pulseView?pulseView.focusView():{ok:false,code:'LAUNCHER_ONLY'},
    // 띠의 「PULSE 닫기」. 쓰던 글이 있으면 PULSE 관리자의 쓰던 글 확인이 묻는다(설계 검토 R6)
    'synk:pulse-view-close':()=>isPlatform&&pulseView?pulseView.closeByPerson():{ok:false,code:'LAUNCHER_ONLY'},
    'synk:pulse-app-open':()=>isPlatform&&!smoke?requireSuite(()=>pulseApp.open()):{ok:false,code:'PULSE_APP_UNAVAILABLE'},
    // 창 안의 Workspace 뷰(4단계 구현 설계 3.5). PULSE 뷰와 같은 꼴이다
    'synk:workspace-view-place':input=>isPlatform&&workspaceView?workspaceView.place(input):{ok:false,code:'LAUNCHER_ONLY'},
    'synk:workspace-view-state':()=>isPlatform&&workspaceView?workspaceView.state():{open:false},
    'synk:workspace-view-focus':()=>isPlatform&&workspaceView?workspaceView.focusView():{ok:false,code:'LAUNCHER_ONLY'},
    'synk:workspace-view-close':()=>isPlatform&&workspaceView?workspaceView.closeByPerson():{ok:false,code:'LAUNCHER_ONLY'},
    'synk:workspace-app-open':()=>isPlatform&&!smoke?requireSuite(()=>workspaceApp.open()):{ok:false,code:'WORKSPACE_APP_UNAVAILABLE'},
    // 화면 공유 고르기의 답(4.2). 꼭 {id, pick}이고 pick은 보낸 목록의 번호나 null이다
    'synk:workspace-share-answer':input=>answerWorkspaceShare(input),
    // A customer invite with its request, exactly {token,requestId,accountGeneration}; any other form, a lone {token}
    // included, is refused. pulse-app.cjs checks it again, binds it to auth's current generation, waits for the
    // document's own receipt and keeps the token out of every result. Every answer, a refusal here included, has the
    // same two forms.
    'synk:pulse-app-open-invite':input=>isPlatform&&!smoke?requireSuite(()=>pulseApp.openInvite(input)).then(result=>result?.code==='SUITE_UNAVAILABLE'?pulseInviteRefusal(input,'SUITE_UNAVAILABLE'):result):pulseInviteRefusal(input,'PULSE_APP_UNAVAILABLE'),
    // The company entry (company-entry-contract-v1 §7, company-entry-native-assignment §4). The renderer names only its request: an employee's
    // complete link {href,requestId,accountGeneration}, a bare code {code,requestId,accountGeneration} whose kind the
    // company's receiver decides, the cancel of exactly that request {requestId,accountGeneration}, the lookup of
    // the member's own company destinations {requestId,accountGeneration}, and the opening of one fixed destination
    // that lookup confirmed {destination,requestId,accountGeneration}. Main picks the URL, the window, its partition,
    // the product function and the account. Each answer is {ok:true,...} or {ok:false,requestId,accountGeneration,code,
    // retryable}; a cancel answers with the response of the request it ended, or null.
    'synk:company-invite-handoff':input=>companyEntryCall(()=>companyEntry.handoffLink(input),input,'HANDOFF_UNAVAILABLE'),
    'synk:company-invite-inspect':input=>companyEntryCall(()=>companyEntry.inspectCode(input),input,'HANDOFF_UNAVAILABLE'),
    'synk:company-entry-cancel':input=>isPlatform&&!smoke&&companyEntry&&companyDestinations?requireSuite(()=>Promise.resolve(cancelCompanyEntry(input))).then(result=>result?.code==='SUITE_UNAVAILABLE'?null:result??null):null,
    'synk:company-entry-destinations':input=>{const asking=platformSender();return companyEntryCall(()=>companyDestinations.resolve(input,{isCurrentSender:asking}),input,'TEMPORARY_UNAVAILABLE');},
    'synk:company-entry-open-destination':input=>{const asking=platformSender();return companyEntryCall(()=>companyDestinations.open(input,{isCurrentSender:asking}),input,'HANDOFF_UNAVAILABLE');},
    'synk:card-reconciliation-status':owner=>cardRequest('status',owner,null,platformSender()),
    'synk:card-reconciliation-select':(role,owner)=>cardRequest('select',owner,role,platformSender()),
    'synk:card-reconciliation-compare':owner=>cardRequest('compare',owner,null,platformSender()),
    'synk:card-reconciliation-clear':owner=>cardRequest('clear',owner,null,platformSender()),
    'synk:billing-assistant-revenue':(action,owner,input)=>revenue()?.request(action,owner,input,platformSender())??{ok:false,code:'UNAVAILABLE'},
    'synk:billing-assistant-snapshot':owner=>billingRoomCall('snapshot',owner??null),
    'synk:billing-assistant-changes':cursor=>billingRoomCall('checkChanges',cursor),
    'synk:billing-assistant-watch':(session,enabled)=>billingRoomCall('watchChanges',session,enabled===true),
    'synk:billing-assistant-import':session=>billingRoomCall('importMail',session??null),
    'synk:subscriptions-byok':(action,input)=>solioByok()?.call(action,input)??{ok:false,code:'unavailable'},
    'synk:subscriptions-snapshot':options=>subscriptionCall(s=>s.snapshot({refreshTools:options?.refreshTools===true})),
    'synk:subscriptions-check':ids=>subscriptionCall(s=>s.check(Array.isArray(ids)?{ids:ids.filter(id=>typeof id==='string')}:{})),
    'synk:subscriptions-use-existing':service=>subscriptionCall(s=>s.useExisting(service)),
    'synk:subscriptions-login':(service,options)=>subscriptionCall(s=>s.startLogin(service,{email:options?.email,console:options?.console===true,replace:typeof options?.replace==='string'?options.replace.slice(0,40):null})),
    'synk:subscriptions-code':(id,code)=>subscriptionCall(s=>s.submitCode(id,code)),
    'synk:subscriptions-cancel':id=>subscriptionCall(s=>s.cancelLogin(id)),
    'synk:subscriptions-open-url':id=>subscriptionCall(s=>s.openLoginUrl(id)),
    'synk:subscriptions-install':service=>subscriptionCall(s=>s.openInstaller(service)),
    'synk:subscriptions-help':key=>subscriptionCall(s=>s.openHelp(key)),
    'synk:subscriptions-save':patch=>subscriptionCall(s=>s.save(patch)),
    'synk:subscriptions-key':(service,key,options)=>subscriptionCall(s=>s.connectKey(service,key,{replace:typeof options?.replace==='string'?options.replace:null})),
    'synk:site-visits-snapshot':()=>siteVisitsCall(),
    'synk:sns-health-snapshot':()=>snsHealthCall(),
    // 시스템 건강(12-02): 넘어오는 값은 멈춤 여부(참이나 거짓), 결정 {id,status[,note]}, 되돌릴 커밋 {commit}뿐이다. 본체가 계정과 꼴, 실행 기록을 다시 확인한다
    'synk:rsi-health-snapshot':()=>rsiHealthCall((service,account)=>service.snapshot(account)),
    'synk:rsi-health-refresh':()=>rsiHealthCall((service,account)=>service.refresh(account)),
    'synk:rsi-health-pause':paused=>rsiHealthCall((service,account)=>service.setPaused(account,paused)),
    'synk:rsi-health-decide':input=>rsiHealthCall((service,account)=>service.decide(account,input)),
    'synk:rsi-health-revert':input=>rsiHealthCall((service,account)=>service.revert(account,input)),
    'synk:solio-backup-snapshot':options=>{const forceFeed=options?.forceFeed===true;return solioBackupCall((service,account)=>forceFeed?service.snapshot(account,{forceFeed:true}):service.snapshot(account));},
    // 누를 때의 계정과 로그인 세대를 잡아 둔다. 같은 계정이라도 다시 로그인했으면 다른 회차로 본다(GPT 셋째 검수 GA4)
    'synk:solio-backup-start':mode=>solioBackupCall((service,account)=>{const generation=accountStatus()?.sessionGeneration;return service.start(account,mode,{isCurrent:()=>{const now=accountStatus();return now?.signedIn===true&&now.account?.synk_user_id===account.synk_user_id&&now.sessionGeneration===generation;},isSameLogin:()=>{const now=accountStatus();if(now?.sessionGeneration!==generation)return false;return now?.signedIn===true?now.account?.synk_user_id===account.synk_user_id:renewingAccount()===account.synk_user_id;}});}),
    'synk:solio-backup-open':topic=>solioBackupCall((service,account)=>{const generation=accountStatus()?.sessionGeneration;return service.open(account,topic,{isCurrent:()=>{const now=accountStatus();return now?.signedIn===true&&now.account?.synk_user_id===account.synk_user_id&&now.sessionGeneration===generation;}});}),
    'synk:solio-backup-dismiss':()=>solioBackupCall((service,account)=>service.dismiss(account)),
    // 원클릭(11-23): run-now 요청을 쓰고 엔진의 요청 작업을 깨운다. 본체가 계정 · 엔진 · 보호 상태를 다시 확인한다
    'synk:solio-backup-oneclick':()=>solioBackupCall((service,account)=>service.oneClick(account)),
    // 한 몸(11-26): 방 안 엔진 화면의 자리(꼭 {shown, top})와 「← 원클릭」, 업데이트 카드, 「백업 창 따로 열기」
    'synk:solio-backup-place':input=>solioBackupCall((service,account)=>service.placeView(account,input)),
    'synk:solio-backup-close-view':()=>solioBackupCall((service,account)=>service.closeView(account)),
    'synk:solio-backup-update':()=>solioBackupCall((service,account)=>service.updateEngine(account)),
    'synk:solio-backup-window':()=>solioBackupWindow(),
    // 솔리오 「워크플로우」(12-02): 오브제를 세울지와 방 안 계기판의 자리(꼭 {shown, top}). 계기판의 부름은 자리의 세 채널이 받는다(workflow-board-view.cjs)
    'synk:workflow-board-status':()=>workflowBoardCall((service,account)=>service.status(account)),
    'synk:workflow-board-place':input=>workflowBoardCall((_service,account)=>workflowBoardDoor()?.place(account,input)??{ok:false,code:'LAUNCHER_ONLY'}),
    // 「이 PC에 이렇게 맞췄습니다」(PC 진단 설계 5.2): 넘기는 값은 없다. 저장 위치 열기는 Windows 설정의 정해진 화면 하나만 연다
    // 솔리오 「사업계획서 원클릭」(12-01): 동작은 정해진 낱말과 그 꼴의 인자만 건너간다(solioBizplanArgs)
    'synk:solio-bizplan-snapshot':()=>solioBizplanCall((service,account)=>service.snapshot(account)),
    'synk:solio-bizplan-action':(action,args)=>{const value=typeof action==='string'?solioBizplanArgs(action,args):null;return value?solioBizplanCall((service,account)=>service.act(account,action,value)):{ok:false,code:'VALUE'};},
    'synk:solio-mentor-snapshot':()=>solioMentorCall((service,account)=>service.snapshot(account)),
    'synk:solio-mentor-act':(action,args)=>{const value=typeof action==='string'?require('./solio-mentor.cjs').mentorArgs(action,args):null;return value?solioMentorCall((service,account)=>service.act(account,action,value)):{ok:false,code:'VALUE'};},
    'synk:solio-feedback-snapshot':()=>solioFeedbackCall(service=>service.snapshot()),
    'synk:solio-feedback-send':input=>solioFeedbackCall(service=>service.send(input)),
    // 피드백 창을 열기 직전의 이 창 화면 한 장(창 안만 찍는다. 다른 앱과 바탕화면은 찍지 않는다)과, 손님이 붙인 그림을 보낼 꼴로 다시 그리기
    'synk:solio-feedback-capture':()=>solioFeedbackCall(service=>service.capture(()=>window.webContents.capturePage())),
    'synk:solio-feedback-shot':input=>solioFeedbackCall(service=>service.shot(input)),
    // 솔리오 「SYNK 서재」(12-07): 서재 읽기 · 홈페이지 주문 연결 · 정해진 주소 열기
    'synk:solio-starter-run':input=>solioStarterRun(input),
    'synk:solio-books-snapshot':()=>solioBooksCall(service=>service.snapshot()),
    'synk:solio-books-claim':input=>solioBooksCall(service=>service.claimOrder(input)),
    'synk:solio-books-open':(kind,url)=>solioBooksCall(service=>service.openLink(kind,url)),
    'synk:solio-books-claim-reader':input=>solioBooksCall(service=>service.claimReaderCode(input)),
    'synk:solio-books-updates':input=>solioBooksCall(service=>service.readUpdates(input)),
    'synk:solio-books-install-kit':input=>solioBooksCall(service=>service.installKit(input)),
    'synk:solio-books-open-folder':(dir,input)=>solioBooksCall(service=>service.openInstalledFolder(dir,input)),
    // 솔리오 「커뮤니티」(12-05 · 12-09 3단계): 서버 길은 synk:solio-community 한 길, 로컬 1차 진단과 동의 해시는 synk:solio-community-diagnose 한 길
    'synk:solio-community':(action,input)=>solioCommunityCall(action,input),
    'synk:solio-community-diagnose':(action,input)=>solioCommunityDiagnoseCall(action,input),
    // 솔리오 기능 배선(12-03): 회원은 본체가 로그인에서 정하고, 화면이 건넨 값은 각 서비스가 다시 거른다. 절대 경로는 화면으로 돌아가지 않는다
    'synk:solio-export-preview':()=>solioHostCall(solioExport,service=>service.preview()),
    'synk:solio-export-run':input=>solioHostCall(solioExport,service=>service.exportBundle(input)),
    'synk:solio-export-open':()=>solioHostCall(solioExport,service=>service.openLastFolder()),
    'synk:solio-bots-snapshot':()=>solioHostCall(solioBots,service=>service.snapshot()),
    'synk:solio-bots-act':input=>solioHostCall(solioBots,service=>service.act(input)),
    // 휴대폰 통화 읽기(12-19 3판): 내 가게의 「전화 문의」 구역과 오늘 목록. 줄(주제)은 넘기지 않고 상태와 수만, 켜고 끄기는 화면이 읽은 판의 열쇠가 맞을 때만
    'synk:solio-calls-snapshot':()=>solioHostCall(phoneCalls,service=>service.view()),
    'synk:solio-calls-act':input=>solioHostCall(phoneCalls,service=>service.act(input)),
    // 가게 장부와 부가세(12-19): 오늘 목록의 줄, 장부 자리, 내 가게의 두 구역이 쓴다. 파일 경로는 화면으로 넘기지 않는다
    'synk:solio-tax-snapshot':()=>solioHostCall(solioTax,service=>service.snapshot()),
    'synk:solio-tax-ledger':input=>solioHostCall(solioTax,service=>service.ledger(input)),
    'synk:solio-tax-act':input=>solioHostCall(solioTax,service=>service.act(input)),
    // 솔리오 요금제와 크레딧(2단계 설계 10장): 다리와 solio-plan.cjs가 부탁의 꼴을 거듭 거르고, 화면이 읽은 판의 열쇠가 지금 로그인의 것일 때만 보낸다
    'synk:solio-plan-snapshot':fresh=>solioHostCall(solioPlan,service=>service.snapshot({fresh:fresh===true})),
    'synk:solio-plan-act':input=>solioHostCall(solioPlan,service=>service.act(input)),
    'synk:solio-plan-terms':()=>solioHostCall(solioPlan,service=>service.terms()),
    'synk:solio-hand-snapshot':fresh=>solioHostCall(solioHand,service=>service.snapshot({fresh:fresh===true})),
    'synk:solio-hand-act':input=>solioHostCall(solioHand,service=>service.act(input)),
    'synk:solio-hand-open':input=>solioHostCall(solioHand,service=>service.open(input)),
    // 사무실의 봇 기능 목록(12-17): 개발판에서만 git이 올리지 않는 파일을 읽어 넘긴다. 설치판은 그 모듈을 불러오지도 않고 null을 준다
    'synk:solio-bots-dev':()=>packaged?null:require('./solio-bots-dev.cjs').readDevCaps({packaged,root:path.join(app.getAppPath(),'..')}),
    'synk:solio-canon-snapshot':()=>solioHostCall(solioCanon,service=>service.snapshot()),
    'synk:solio-canon-act':(action,input)=>{const value=solioActInput(input);if(typeof action!=='string'||!SOLIO_CANON_ACTIONS.has(action)||!value)return {ok:false,code:'VALUE'};return solioHostCall(solioCanon,service=>{if(SOLIO_CANON_MUTATING.has(action)){const C=require('./solio-design-common.cjs');const cur=C.sessionStampOf(C.loginOf(accountStatus));if(!cur||value.sessionStamp!==cur)return {ok:false,code:'AUTH_CHANGED'};}return service[action](value);});},
    'synk:solio-design-snapshot':()=>solioHostCall(solioDesign,async service=>{const C=require('./solio-design-common.cjs');const before=C.loginOf(accountStatus);const res=await service.snapshot();if(res&&res.ok!==false){const after=C.loginOf(accountStatus);if(!before||!after||before.id!==after.id||before.generation!==after.generation)return {ok:false,code:'AUTH_CHANGED'};return {...res,sessionStamp:C.sessionStampOf(after)};}return res;}),
    'synk:solio-design-act':(action,input)=>{const value=solioActInput(input);if(typeof action!=='string'||!SOLIO_DESIGN_ACTIONS.has(action)||!value)return {ok:false,code:'VALUE'};return solioHostCall(solioDesign,service=>{if(SOLIO_DESIGN_MUTATING.has(action)){const C=require('./solio-design-common.cjs');const cur=C.sessionStampOf(C.loginOf(accountStatus));if(!cur||value.sessionStamp!==cur)return {ok:false,code:'AUTH_CHANGED'};const {sessionStamp:_st,...rest}=value;return service[action](rest);}return service[action](value);});},
    'synk:solio-motif-snapshot':input=>solioHostCall(solioMotif,service=>service.snapshot(input)),
    'synk:solio-motif-act':(action,input)=>typeof action==='string'&&SOLIO_MOTIF_ACTIONS.has(action)?solioHostCall(solioMotif,service=>service[action](input)):{ok:false,code:'VALUE'},
    // Solio Pick 8종: 모든 호출은 { compartmentId, scopeKind, projectId? }를 싣고, 값은 본체 호스트가 닫힌 꼴로 다시 거른다
    ...Object.fromEntries(Object.entries(SOLIO_PICK_CHANNELS).map(([action,name])=>['synk:solio-pick-'+name,input=>solioHostCall(solioPick,service=>service[action](input))])),
    'synk:solio-chief-agenda':input=>solioHostCall(solioAgenda,service=>service.invoke(input)),
    'synk:solio-moon':input=>solioHostCall(solioMoon,service=>service.invoke(input)),
    'synk:solio-chief-snapshot':input=>solioHostCall(solioChief,service=>service.snapshot(input)),
    'synk:solio-chief-plan':input=>solioHostCall(solioChief,service=>service.plan(input)),
    'synk:solio-chief-approve-plan':input=>solioHostCall(solioChief,service=>service.approvePlan(input)),
    'synk:solio-chief-decide-gate':input=>solioHostCall(solioChief,service=>service.decideGate(input)),
    'synk:solio-chief-acknowledge-outcome':input=>solioHostCall(solioChief,service=>service.acknowledgeOutcome(input)),
    'synk:solio-chief-cancel':input=>solioHostCall(solioChief,service=>service.cancel(input)),
    'synk:solio-chief-record-review-metrics':input=>solioHostCall(solioChief,service=>service.recordReviewMetrics(input)),
    'synk:solio-chief-export-benchmark-draft':input=>solioHostCall(solioChief,service=>service.exportBenchmarkDraft(input)),
    'synk:solio-chief-wipe':input=>solioHostCall(solioChief,service=>input?.scope==='member'||input?.scope==='compartment'&&['personal','company'].includes(input.compartment)?dataWipe().product('chief',input.scope==='member'?null:input.compartment,()=>{agendaService?.reset();return service.wipe(input);},()=>service.wipeReady(input)):service.wipe(input)),
    'synk:solio-shortform-snapshot':input=>solioHostCall(solioShortform,service=>service.snapshot(input)),
    'synk:solio-shortform-save-asset':input=>solioHostCall(solioShortform,service=>service.saveAsset(input)),
    'synk:solio-shortform-delete-asset':input=>solioHostCall(solioShortform,service=>service.deleteAsset(input)),
    'synk:solio-shortform-plan':input=>solioHostCall(solioShortform,service=>service.plan(input)),
    'synk:solio-shortform-render':input=>solioHostCall(solioShortform,service=>service.render(input)),
    'synk:solio-shortform-revise-text':input=>solioHostCall(solioShortform,service=>service.reviseText(input)),
    'synk:solio-shortform-confirm-platform-ai-disclosure':input=>solioHostCall(solioShortform,service=>service.confirmPlatformAiDisclosure(input)),
    'synk:solio-shortform-export-video':input=>solioHostCall(solioShortform,service=>service.exportVideo(input)),
    'synk:solio-shortform-export-benchmark-draft':input=>solioHostCall(solioShortform,service=>service.exportBenchmarkDraft(input)),
    'synk:solio-shortform-cancel':input=>solioHostCall(solioShortform,service=>service.cancel(input)),
    // 가게 하나만 지울 때는 숏폼이 가게마다 드는 자기 세대로 충분하다. 제품 세대를 올리면 다른 가게의 렌더까지 멈춘다
    'synk:solio-shortform-wipe':input=>solioHostCall(solioShortform,service=>input?.scope==='member'?dataWipe().product('shortform','company',()=>service.wipe(input),()=>service.wipeReady(input)):service.wipe(input)),
    'synk:solio-shortform-dismiss-notice':input=>solioHostCall(solioShortform,service=>service.dismissNotice(input)),
    'synk:data-wipe-member':()=>dataWipeCall(service=>service.member()),'synk:data-wipe-compartment':id=>dataWipeCall(service=>service.compartment(id)),
    'synk:solio-shortform-media':input=>solioHostCall(solioShortform,service=>service.media(input)),
    'synk:pc-audit-snapshot':()=>solioHostCall(pcAudit,service=>service.snapshot()),
    'synk:pc-audit-run':input=>solioHostCall(pcAudit,service=>service.run(input)),
    'synk:pc-audit-open-setting':key=>solioHostCall(pcAudit,service=>service.openSetting(key)),
    // 솔리오 점검실 · 사무실 원클릭(12-07): 범위 · 대상 · 주소는 서비스가 다시 거르고, 시작과 끝의 로그인 세대를 서비스가 확인한다
    'synk:oneclick-inspect-snapshot':()=>solioHostCall(oneclickInspector,service=>service.snapshot()),
    'synk:oneclick-inspect-run':input=>solioHostCall(oneclickInspector,service=>service.run(input)),
    'synk:oneclick-refresh-office':input=>solioHostCall(oneclickInspector,service=>service.refreshOffice(input)),
    'synk:solio-ops-snapshot':()=>solioHostCall(solioOps,service=>service.snapshot()),
    'synk:solio-ops-run':input=>solioHostCall(solioOps,service=>service.run(input)),
    // 솔리오 신규 4기능(12-04): 화면은 값만 넘기고 회원은 호스트가 로그인에서 읽는다. 직원 규칙은 사무실 묶음(officeCall)을 거친다
    'synk:solio-prefs-snapshot':()=>solioHostCall(solioUserPrefs,service=>service.snapshot()),
    'synk:solio-prefs-update':patch=>solioHostCall(solioUserPrefs,service=>service.update(patch)),
    'synk:solio-prefs-complete-tutorial':input=>solioHostCall(solioUserPrefs,service=>service.completeTutorial(input)),
    'synk:solio-prefs-mark-feature':featureId=>solioHostCall(solioUserPrefs,service=>service.markFeatureSeen(featureId)),
    'synk:solio-prefs-reset-tutorials':()=>solioHostCall(solioUserPrefs,service=>service.resetTutorials()),
    'synk:solio-workflow-snapshot':()=>solioHostCall(solioWorkflow,service=>service.snapshot()),
    'synk:solio-workflow-set':input=>solioHostCall(solioWorkflow,service=>service.setAssignment(input)),
    'synk:solio-workflow-preset':presetId=>solioHostCall(solioWorkflow,service=>service.applyPreset(presetId)),
    'synk:solio-workflow-reset':()=>solioHostCall(solioWorkflow,service=>service.reset()),
    'synk:pc-profile':()=>pcProfileCall(service=>pcProfileRead(service)),
    'synk:pc-profile-again':()=>pcProfileCall(service=>pcProfileRead(service,{full:true})),
    'synk:pc-profile-seen':()=>pcProfileCall(service=>service.seen()),
    'synk:pc-open-storage':()=>pcProfileCall(()=>process.platform!=='win32'?{ok:false,code:'NOT_AVAILABLE'}:Promise.resolve().then(()=>shell.openExternal('ms-settings:savelocations')).then(()=>({ok:true}),()=>({ok:false,code:'OPEN_FAILED'}))),
    // 솔리오 「사무실」(구현설계.md 13절): 모두 officeCall을 거친다. 폴더는 본체가 고르기 창이나 지금 선 세션에서 받는다
    'synk:office-snapshot':()=>officeCall(officeWithTasks),
    'synk:office-idea-snapshot':()=>officeIdeaCall('snapshot'),
    'synk:office-idea-start':topic=>officeIdeaCall('start',topic),
    'synk:office-idea-resume':()=>officeIdeaCall('resume'),
    'synk:office-idea-cancel':()=>officeIdeaCall('cancel'),
    'synk:chatgpt-status':()=>chatgptCall('status'),
    'synk:chatgpt-connect':()=>chatgptCall('connect'),
    'synk:chatgpt-cancel':()=>chatgptCall('cancel'),
    'synk:chatgpt-disconnect':()=>chatgptCall('disconnect'),
    'synk:office-task-submit':input=>officeCall((_service,account)=>officeTasks()?.submit(account,input)??{ok:false,code:'NOT_AVAILABLE'}),
    'synk:office-mail-connect':p=>officeCall((_s,a)=>officeReports()?.mail?.connect(a,p)??{ok:false,code:'NOT_AVAILABLE'}),
    'synk:office-mail-disconnect':p=>officeCall((_s,a)=>officeReports()?.mail?.disconnect(a,p)??{ok:false,code:'NOT_AVAILABLE'}),
    'synk:office-mail-open':(task,item)=>officeCall((_s,a)=>officeTasks()?.mail?.openResult(a,task,item)??{ok:false,code:'NOT_AVAILABLE'}),
    'synk:office-mail-more':(task,provider,page)=>officeCall((_s,a)=>officeTasks()?.mail?.moreMail(a,task,provider,page)??{ok:false,code:'NOT_AVAILABLE'}),
    'synk:office-task-action':(id,action,text)=>officeCall((_service,account)=>action==='mailDraft'?officeMailDraft(account,id):(officeTasks()?.action(account,id,action,text)??{ok:false,code:'NOT_AVAILABLE'})),
    'synk:solio-collect-snapshot':()=>officeCall((_s,a)=>officeTasks()?.collect?.snapshot(a)??{ok:false,code:'NOT_AVAILABLE'}),
    'synk:solio-collect-act':input=>officeCall((_s,a)=>officeTasks()?.collect?.act(a,input?.action,input)??{ok:false,code:'NOT_AVAILABLE'}),
    'synk:office-feature-snapshot':(feature,departmentId)=>officeCall((_service,account)=>officeReports()?.features?.snapshot(account,{feature,departmentId})??{ok:false,code:'NOT_AVAILABLE'}),
    'synk:office-feature-action':(feature,departmentId,action,args)=>officeCall((_service,account)=>officeReports()?.features?.act(account,{feature,departmentId,action,args},()=>officeSameLogin(account))??{ok:false,code:'NOT_AVAILABLE'}),
    'synk:office-watch':on=>officeCall((service,account)=>service.watch(on===true,account)),
    'synk:office-department-save':input=>officeCall((service,account)=>officeSaveDepartment(service,account,input)),
    'synk:office-department-remove':id=>officeCall((service,account)=>service.removeDepartment(id,account)),
    'synk:office-session-assign':(sessionId,departmentId)=>officeCall((service,account)=>service.assign(sessionId,departmentId??null,account)),
    'synk:office-settings-save':input=>officeCall((service,account)=>service.saveSettings(input,account)),
    'synk:office-roots-add':()=>officeCall((service,account)=>officeAddRoot(service,account)),
    'synk:office-roots-remove':dir=>officeCall((service,account)=>officeRemoveRoot(service,account,dir)),
    'synk:office-seen':departmentId=>officeCall((service,account)=>service.seen(departmentId,account)),
    'synk:office-handoff-status':()=>officeCall((_service,account)=>officeHandoff()?.snapshot(account)??{ok:false,code:'NOT_AVAILABLE'}),
    'synk:office-handoff-trigger':input=>officeCall((_service,account)=>officeHandoff()?.triggerHandoff(account,input)??{ok:false,code:'NOT_AVAILABLE'}),
    'synk:office-rules-snapshot':departmentId=>officeCall((_service,account)=>officeRules().snapshot(account,departmentId)),
    'synk:office-rules-save-dept':input=>officeCall((_service,account)=>officeRules().saveDepartmentRules(account,input)),
    'synk:office-rules-save-md':input=>officeCall((_service,account)=>officeRules().saveMarkdown(account,input)),
  };
  for(const [channel,handler]of Object.entries(handlers)){ipcMain.removeHandler(channel);ipcMain.handle(channel,async(event,...args)=>{assertSender(event,window,entry,runtime.clientId);try{return await handWiredCall(channel,args,()=>handler(...args));}catch(error){return {ok:false,error:publicError(error)};}});}
  registry.register(ipcMain);
  unbindTeacher?.();unbindTeacher=bindMessengerTeacherIPC({ipcMain,getWindow:()=>window,service:teacherService,entry,clientId:runtime.clientId,environment:{mode:runtime.mode,platform:process.platform,arch:process.arch,version:app.getVersion()}});
  window.once('ready-to-show',()=>{mainWindowReady=true;if(smoke||isPlatform&&!startupAllowed)return;if(isPlatform&&startupHandoff&&!startupHandoff.done){startupHandoff.timer=setTimeout(finishHandoff,3000);return;}/* 얼굴의 첫 장 알림이 이 이벤트보다 먼저 와서 넘기기가 이미 창을 보였으면 다시 보이지 않는다(「뒤」로 보인 창이 앞으로 나서지 않게, 0.4.96 검수 C4) */if(isPlatform&&window.isVisible())return;if(isPlatform&&solioOwnsStartup){deliverSolioScreens();return;}const tray=isPlatform&&platformTray.isActive(),hidden=isPlatform&&(!arrivalShow&&autostartHidden&&desktopPreferences.snapshot().preferences.startHidden&&tray||arrivalShow==='hidden'&&tray&&desktopPreferences.snapshot().preferences.closeToTray!==false);/* 로그인 때의 숨은 시작은 첫 창에만 쓴다. 넘김 실패로 다시 만든 창이나 사람이 연 창은 숨기지 않는다(0.4.96 검수 D5) */if(isPlatform)autostartHidden=false;/* 도착 쪽지가 최소화였으면(또는 숨음인데 트레이가 없으면) 최소화한 채 켠다(2절 「조용한 업데이트」의 새 앱) */if(isPlatform&&!hidden&&(arrivalShow==='minimized'||arrivalShow==='hidden')){arrivalShow=null;window.minimize();return;}if(isPlatform&&hidden)arrivalShow=null;if(!hidden){/* 숨은 길에서 미룬 실패가 있으면 창을 보이기 전에 실패부터 보인다(로그인 때 숨은 시작인데 트레이가 없어 창이 그냥 보이는 경우 따위) */if(isPlatform&&showKeptFailure())return;if(isPlatform&&arrivalShow==='behind'){arrivalShow=null;showBehind();}else window.show();}});
  if(smoke) {
    const timer=setTimeout(()=>{process.stdout.write('SYNK_SMOKE '+JSON.stringify({ok:false,clientId:runtime.clientId,error:'TIMEOUT'})+'\n');app.exit(1);},20000);
    contents.once('did-finish-load',async()=>{
      try {
        if(runtime.clientId==='platform')for(let i=0;i<100;i++){if(await contents.executeJavaScript(`document.documentElement.dataset.ready==='true'`))break;await new Promise(resolve=>setTimeout(resolve,50));}
        const result=await contents.executeJavaScript(`(async()=>({title:document.title,node:typeof require,environment:await window.synkDesktop.getEnvironment(),clients:await window.synkDesktop.getClients(),auth:await window.synkDesktop.authStatus(),rejected:await window.synkDesktop.launch('../cmd')}))()`);
        const probeOptions={directory:path.join(app.getPath('userData'),'StorageProbe'),safeStorage,scope:current.sessionScope,configFingerprint:'synthetic-only'};
        const storageProbe=createTokenStore(probeOptions);await storageProbe.save({refreshToken:'synthetic-dpapi-probe',subject:'synthetic-subject'});
        const encrypted=fs.readFileSync(path.join(probeOptions.directory,'auth-session.enc'));
        const restoredProbe=await createTokenStore(probeOptions).load();await storageProbe.clear();
        result.secureStorageRoundtrip={available:storageProbe.available(),encrypted:!encrypted.includes(Buffer.from('synthetic-dpapi-probe')),restored:restoredProbe.refreshToken==='synthetic-dpapi-probe',removed:!fs.existsSync(path.join(probeOptions.directory,'auth-session.enc'))};
        if(runtime.clientId==='world')result.frame=await contents.executeJavaScript(`new Promise(resolve=>{const f=document.createElement('iframe');f.src='/korean-racing/';f.hidden=true;f.onload=()=>resolve({title:f.contentDocument?.title,documentLoaded:f.contentDocument?.readyState==='complete'&&!!f.contentDocument?.title});document.body.append(f);setTimeout(()=>resolve({documentLoaded:false}),8000);})`);
        if(runtime.clientId==='world'){
          const filename=runtime.clientId==='world'?'synk-connected-learning.json':'synk-platform-device-settings.json';
          await contents.executeJavaScript(`(()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({synthetic:true})],{type:'application/json'}));a.download=${JSON.stringify(filename)};a.click();})()`);
          for(let i=0;i<100&&!smokeDownload;i++)await new Promise(resolve=>setTimeout(resolve,20));
        }
        const artifacts=smokeArtifacts;fs.mkdirSync(artifacts,{recursive:true});
        if(runtime.clientId==='platform')result.ui=packaged?{ok:true,packageBootOnly:true}:await require('../tools/native-ui-probe.cjs').probeNativeUI(contents,artifacts);
        result.packaged=packaged;result.capturePath=path.join(artifacts,runtime.clientId+'-hidden-preview.png');
        fs.writeFileSync(path.join(artifacts,runtime.clientId+'-hidden-preview.png'),(await contents.capturePage()).toPNG());
        if(runtime.clientId==='platform'){result.nativeShell=await contents.executeJavaScript(`({url:location.href,ready:document.documentElement.dataset.ready==='true',face:!!document.querySelector('#portal-entry [data-portal-stage]')&&!!document.getElementById('portal-entry')?.dataset.portalState&&!document.querySelector('.host-fallback'),html:document.body.innerText.length,remoteResources:performance.getEntriesByType('resource').filter(r=>/^https?:/.test(r.name)).map(r=>r.name)})`);result.nativeShell.networkBlocked=true;result.nativeShell.networkRequests=smokeNetworkRequests;result.nativeShell.consoleErrors=smokeConsoleErrors;}
        process.stdout.write('SYNK_SMOKE '+JSON.stringify({ok:result.node==='undefined'&&result.rejected.code==='UNKNOWN_CLIENT'&&(runtime.clientId!=='world'||smokeDownload?.state==='completed')&&(runtime.clientId!=='platform'||result.ui?.ok&&result.nativeShell.ready&&result.nativeShell.url===PLATFORM_ENTRY&&result.nativeShell.face&&result.nativeShell.remoteResources.length===0&&smokeNetworkRequests.length===0&&smokeConsoleErrors.length===0),...result,download:smokeDownload,visible:window.isVisible(),preferences:contents.getLastWebPreferences()})+'\n');clearTimeout(timer);app.exit(0);
      }catch(error){process.stdout.write('SYNK_SMOKE '+JSON.stringify({ok:false,clientId:runtime.clientId,error:error.message})+'\n');clearTimeout(timer);app.exit(1);}
    });
  }
  connectionRecovery=createConnectionRecovery({contents,entry,isQuitting:()=>quittingRequested});
  void connectionRecovery.connect();
}
