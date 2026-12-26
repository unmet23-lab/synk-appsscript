'use strict';
let synkReturnFailure=null,synkReturnRead=false,synkCompanyStatus=null,synkConnectionPending=false,synkRenewPending=false,synkRenewTimer=null,synkPageClosed=false,synkLogoutPending=false,synkAutomaticAttempt=null;
const getSynkDesktopBridge=()=>window.synkDesktop?.companyRequest?window.synkDesktop:null;
const synkPlatformEntryKey='synk.company.platform-entry.v1';
let synkPlatformEntry;
let synkNativeVerifiedAccount=null,synkNativeGateFailure=false,synkNativeMask=null;
let synkNativeVerifiedGeneration=null,synkNativeNeedsRecheck=false,synkRenewTask=null,synkNativeRecovery=null,synkNativeConfigured=false,synkNativeRestorePending=false;
let synkNativeObserverInstalled=false,synkNativeEventSequence=0,synkNativeLatestEvent=null;
// A platform check can fail or never answer. The masked page keeps checking on its own, cuts off each of its
// requests, and after a while says why and offers a reconnect instead of checking forever (2026-10-22).
const SYNK_CHECK_REQUEST_MS=15_000,SYNK_CHECK_HELP_MS=20_000,SYNK_CHECK_RETRY_MS=[5_000,10_000,20_000,30_000];
const synkCheckSignal=()=>globalThis.AbortSignal?.timeout?.(SYNK_CHECK_REQUEST_MS);
const synkCheckUnanswered=()=>Object.assign(new Error('회사 서버가 답하지 않아 SYNK ID 연결을 확인하지 못했어요.'),{code:'SYNK_PLATFORM_ENTRY'});
const synkCheckMe=()=>api('/api/me',undefined,'GET',{signal:synkCheckSignal()}).catch(error=>{throw ['TimeoutError','AbortError','TypeError'].includes(error?.name)?synkCheckUnanswered():error;});
const synkCheckTimer=(fn,ms)=>{const timer=setTimeout(fn,ms);timer?.unref?.();return timer;};
// The Workspace window shows no prompt for unsaved work: a beforeunload guard silently cancels leaving the page.
// Only after the masked page said so and the crew chose 「저장하지 않고 다시 열기」 does this let the page go.
// The event is kept: after dispatch its defaultPrevented tells whether a guard really cancelled leaving.
let synkLeaveWithoutSaving=false,synkUnloadEvent=null;
window.addEventListener?.('beforeunload',event=>{synkUnloadEvent=event;if(synkLeaveWithoutSaving)event.stopImmediatePropagation();},true);
function installNativeSynkObserver(){
  const desktop=getSynkDesktopBridge();if(!desktop?.onAuthChanged||synkNativeObserverInstalled)return;
  synkNativeObserverInstalled=true;
  desktop.onAuthChanged(auth=>{synkNativeEventSequence++;synkNativeLatestEvent=auth;if(synkNativeVerifiedAccount&&state.user&&(!auth.signedIn||auth.account?.synk_user_id!==synkNativeVerifiedAccount))maskNativeSynkCompany(true);if(!synkConnectionPending){void renewSynkCompanySession();void automaticallyEnterSynkCompany();}});
}
async function currentNativeSynkStatus(){
  const sequence=synkNativeEventSequence,auth=await getSynkDesktopBridge().authStatus(),latest=synkNativeLatestEvent;
  const signature=value=>JSON.stringify([value.signedIn,value.account?.synk_user_id,value.sessionGeneration]);
  if(latest&&(synkNativeEventSequence!==sequence&&signature(auth)!==signature(latest)||Number.isSafeInteger(latest.sessionGeneration)&&latest.sessionGeneration>auth.sessionGeneration))throw Object.assign(new Error('확인하는 동안 플랫폼 계정이 바뀌었어요. 다시 연결해 주세요.'),{code:'SYNK_PLATFORM_ENTRY'});
  return auth;
}
async function retryNativeSynkRestore(auth){
  const desktop=getSynkDesktopBridge();let result;
  try{result=await desktop.accountRequest('load',{});}
  catch{result={error:{code:'AUTH_SERVER_UNAVAILABLE',message:'저장된 로그인을 확인하지 못했어요. 잠시 뒤 다시 시도해 주세요.',retryable:true}};}
  const nativeSequence=synkNativeEventSequence;
  const latest=await currentNativeSynkStatus();
  if(synkPageClosed||synkLogoutPending||synkNativeEventSequence!==nativeSequence||latest.sessionGeneration!==auth.sessionGeneration)throw Object.assign(new Error('확인하는 동안 플랫폼 계정이 바뀌었어요. 다시 연결해 주세요.'),{code:'SYNK_PLATFORM_ENTRY'});
  if(latest.signedIn)return latest;
  const error=latest.error||result?.error||{code:'AUTH_REQUIRED',message:'저장된 로그인을 확인하지 못했어요. SYNK ID로 다시 로그인해 주세요.'};
  throw Object.assign(new Error(error.message),error);
}
function readSynkPlatformEntry(){
  if(synkPlatformEntry!==undefined)return synkPlatformEntry;
  const url=new URL(location.href),params=new URLSearchParams(url.hash.slice(1)),values=params.getAll('synk-platform-account');
  const valid=value=>typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value);
  const invalid=()=>Object.assign(new Error('플랫폼의 계정 연결을 확인하지 못했어요. 플랫폼에서 워크스페이스를 다시 열어 주세요.'),{code:'SYNK_PLATFORM_ENTRY'});
  try{
    if(values.length){synkPlatformEntry=values.length===1&&valid(values[0])?{version:1,accountId:values[0].toLowerCase(),attempted:false}:{version:1,invalid:true};sessionStorage.setItem(synkPlatformEntryKey,JSON.stringify(synkPlatformEntry));params.delete('synk-platform-account');url.hash=params.toString();history.replaceState(null,'',url.pathname+url.search+url.hash);}
    else {const saved=sessionStorage.getItem(synkPlatformEntryKey);if(saved&&saved.length>1024)throw invalid();synkPlatformEntry=saved?JSON.parse(saved):null;}
    if(synkPlatformEntry&&(synkPlatformEntry.version!==1||!valid(synkPlatformEntry.accountId)||typeof synkPlatformEntry.attempted!=='boolean'))throw invalid();
    return synkPlatformEntry;
  }catch{synkPlatformEntry=undefined;throw invalid();}
}
async function prepareSynkCompanyEntry(){
  // Run before /api/me installs an identity or any company content is loaded.
  if(getSynkDesktopBridge())return prepareNativeSynkCompanyEntry();
  const intent=readSynkPlatformEntry();if(!intent)return true;
  // /api/me restores and revalidates encrypted company sessions after a restart.
  // Keep this response local until the expectation has been checked.
  const me=await api('/api/me');
  if(me.user&&me.synkUserId===intent.accountId)return {me};
  if(intent.attempted)throw Object.assign(new Error('플랫폼과 같은 계정으로 회사 연결을 완료하지 못했어요. 기존 회사 로그인을 종료하고 다시 연결할 수 있어요.'),{code:'SYNK_PLATFORM_ENTRY'});
  const status=await synkCompanyRequest('status');
  if(!status.enabled||!status.browserEnabled)throw new Error('회사 SYNK ID 연결을 준비하고 있어요. 잠시 뒤 플랫폼에서 다시 열어 주세요.');
  intent.attempted=true;sessionStorage.setItem(synkPlatformEntryKey,JSON.stringify(intent));
  const result=await synkCompanyRequest('start',{action:'login',expectedAccountId:intent.accountId});
  location.assign(result.authorizationUrl);return false;
}
async function prepareNativeSynkCompanyEntry(){
  installNativeSynkObserver();
  synkConnectionPending=true;
  let checkedMe=null;
  try{
    let auth=await currentNativeSynkStatus();
    synkNativeConfigured=auth.configured===true;
    if(auth.configured!==true)return true;
    if(!auth.signedIn&&auth.error?.retryable){
      try{auth=await retryNativeSynkRestore(auth);}
      catch(error){if(error.code==='SYNK_PLATFORM_ENTRY')throw error;renderAuth();notify(error.message);return false;}
    }
    if(!auth.signedIn||!auth.account?.synk_user_id){renderAuth();return false;}
    const id=auth.account.synk_user_id,generation=auth.sessionGeneration;
    const current=async()=>{const latest=await currentNativeSynkStatus();if(!latest.signedIn||latest.account?.synk_user_id!==id||latest.sessionGeneration!==generation)throw Object.assign(new Error('플랫폼 계정 연결이 바뀌었어요. 다시 연결해 주세요.'),{code:'SYNK_PLATFORM_ENTRY'});};
    let me=await synkCheckMe();checkedMe=me;await current();
    if(me.synkUserId!==id){
      const status=await synkCompanyRequest('status');await current();
      if(!status.enabled)throw new Error('회사 SYNK ID 연결을 준비하고 있어요.');
      const challenge=await synkCompanyRequest('challenge',{action:'login'});await current();
      await synkCompanyRequest('exchange',{challenge:challenge.challenge,confirm:true});await current();
      me=await synkCheckMe();await current();
    }
    if(!me.user||me.synkUserId!==id)throw new Error('플랫폼과 같은 SYNK ID로 회사 연결을 확인하지 못했어요.');
    synkNativeVerifiedAccount=id;synkNativeVerifiedGeneration=generation;synkNativeNeedsRecheck=false;synkNativeGateFailure=false;maskNativeSynkCompany(false);return {me,nativeStamp:{sequence:synkNativeEventSequence,accountId:id,generation}};
  }catch(error){
    // 이 SYNK ID에 이어진 회사 계정이 아직 없다(서버 NOT_LINKED). 오류 화면 대신 로그인 칸을 연다. 회사 비밀번호로 한 번 들어오면
    // linkNativeCompanyAfterPassword가 지금 SYNK ID에 잇는다(검정 구 4단계 7절, 회사 화면 Fable 최종 F1)
    // 서버 코드는 SYNK_ 머리가 붙는다(synk-identity.mjs fail, 다시 검수 FA1). 초대 주소로 열었으면 가입 칸으로 간다(시작 처리의 초대 갈래와 같다, FA2)
    if(error?.code==='SYNK_NOT_LINKED'){
      synkNativeGateFailure=false;
      // 이어지지 않은 회사 세션이 남아 있으면 끝낸다. 남기면 로그인 칸 뒤에 그 회사 쿠키가 그대로 남는다(다시 검수 r3 FA1)
      if(checkedMe?.user){try{await synkCompanyRequest('logout',{csrfToken:checkedMe.csrfToken});}catch{}}
      const invite=new URLSearchParams(location.search).get('invite');
      if(invite){state.authMode='join';state.authToken=invite;state.authNotice='';history.replaceState(null,'',location.pathname);}
      else{state.authMode='login';state.authToken='';state.authNotice='이 SYNK ID에 이어진 회사 계정이 아직 없어요. 회사 비밀번호로 한 번 들어오면 지금 SYNK ID에 이어져요.';}
      renderAuth();return false;
    }
    synkNativeGateFailure=true;throw Object.assign(error,{code:'SYNK_PLATFORM_ENTRY'});
  }
  finally{synkConnectionPending=false;}
}
function maskNativeSynkCompany(mask){
  const content=document.querySelector('#app');if(!content)return;
  if(mask&&!synkNativeMask){
    const note=document.createElement('div');note.className='initial-loading synk-id-mask-note';note.setAttribute('role','status');note.setAttribute('aria-live','polite');
    const logo=document.createElement('img');logo.className='brand-logo';logo.src='/brand-logo.svg';logo.alt='SYNK';
    const text=document.createElement('p');text.textContent='플랫폼의 SYNK ID 연결을 확인하고 있어요.';
    const line=document.createElement('span');line.className='loading-line';note.append(logo,text,line);content.before(note);
    const nodes=['#app','#overlay','#toast','#workspace-messenger','#workspace-call'].map(selector=>document.querySelector(selector)).filter(Boolean).map(node=>({node,hidden:Boolean(node.hidden),masked:Boolean(node.classList?.contains('synk-native-hidden')),inert:node.inert}));
    synkNativeMask={note,nodes,logo,help:false,failures:0,attempt:0,lastError:'',reason:null,action:null,reconnecting:false,blocked:false,reopenPending:false,retryTimer:null,helpTimer:null};for(const {node}of nodes){node.hidden=true;node.classList?.add('synk-native-hidden');node.inert=true;}
    synkNativeMask.helpTimer=synkCheckTimer(showNativeSynkHelp,SYNK_CHECK_HELP_MS);scheduleNativeSynkCheck();
  }else if(!mask&&synkNativeMask){clearTimeout(synkNativeMask.retryTimer);clearTimeout(synkNativeMask.helpTimer);for(const {node,hidden,masked,inert}of synkNativeMask.nodes){node.hidden=hidden;if(!masked)node.classList?.remove('synk-native-hidden');node.inert=inert;}synkNativeMask.note.remove();synkNativeMask=null;}
}
// While masked, nothing else may trigger a check: the chat frame held focus, so no focus event comes back.
function scheduleNativeSynkCheck(){
  const mask=synkNativeMask;if(!mask)return;clearTimeout(mask.retryTimer);
  mask.retryTimer=synkCheckTimer(()=>{if(synkNativeMask!==mask||synkPageClosed)return;if(!document.hidden)void renewSynkCompanySession().catch(()=>{});scheduleNativeSynkCheck();},SYNK_CHECK_RETRY_MS[Math.min(mask.attempt++,SYNK_CHECK_RETRY_MS.length-1)]);
}
function noteNativeSynkFailure(message){
  const mask=synkNativeMask;if(!mask)return;mask.failures++;mask.lastError=typeof message==='string'?message:'';
  if(mask.failures>=3)showNativeSynkHelp();else updateNativeSynkReason();
}
function updateNativeSynkReason(){const mask=synkNativeMask;if(mask?.reason)mask.reason.textContent=mask.blocked?'저장하지 않은 작업이 있어 다시 열지 못했어요. 연결이 돌아오면 그대로 이어지고, 지금 다시 열면 그 작업은 사라져요.':mask.reopenPending?'회사 서버가 답하지 않아 아직 다시 열지 못했어요.':mask.lastError||'플랫폼에서 SYNK ID 로그인 상태를 아직 받지 못했어요.';}
function showNativeSynkHelp(){
  const mask=synkNativeMask;if(!mask||mask.help)return updateNativeSynkReason();
  mask.help=true;clearTimeout(mask.helpTimer);
  const card=document.createElement('div');card.className='empty synk-id-card';
  const title=document.createElement('h3');title.textContent='SYNK ID 연결을 아직 확인하지 못했어요';
  const reason=document.createElement('p'),hint=document.createElement('p');hint.textContent='자동으로 계속 확인하고 있어요. 다시 연결해도 안 되면 플랫폼에서 SYNK Workspace를 다시 열어 주세요.';
  const action=document.createElement('button');action.type='button';action.className='btn primary';action.textContent='다시 연결';action.onclick=()=>void reconnectNativeSynkCompany();
  card.append(title,reason,hint,action);mask.note.textContent='';mask.note.append(mask.logo,card);Object.assign(mask,{reason,action});updateNativeSynkReason();
}
async function reconnectNativeSynkCompany(){
  const mask=synkNativeMask;if(!mask||mask.reconnecting)return;mask.reconnecting=true;
  if(mask.action){mask.action.disabled=true;mask.action.textContent=mask.blocked?'다시 여는 중…':'연결하는 중…';}
  if(!mask.blocked){
    let timer;await Promise.race([renewSynkCompanySession().catch(()=>{}),new Promise(resolve=>{timer=synkCheckTimer(resolve,SYNK_CHECK_REQUEST_MS);})]);clearTimeout(timer);
    if(synkNativeMask!==mask||synkPageClosed)return;
  }
  // The check still failed. Open the workspace again the way the platform does; it verifies before showing anything.
  synkUnloadEvent=null;synkLeaveWithoutSaving=mask.blocked;location.replace('/?tab=messenger');
  // Still here after 3 seconds: a guard for unsaved work cancelled leaving (only then offer to leave without
  // saving), or the server has not answered the reopen yet.
  synkCheckTimer(()=>{synkLeaveWithoutSaving=false;if(synkNativeMask!==mask)return;mask.reconnecting=false;mask.blocked=synkUnloadEvent?.defaultPrevented===true;mask.reopenPending=!mask.blocked;if(mask.action){mask.action.disabled=false;mask.action.textContent=mask.blocked?'저장하지 않고 다시 열기':'다시 연결';}updateNativeSynkReason();},3_000);
}
function resetNativeSynkCompanyView(){
  if(state.user)return;
  if(synkNativeMask){closeModal();const toast=document.querySelector('#toast');if(toast){toast.textContent='';toast.classList?.remove('show');}maskNativeSynkCompany(false);}
  synkNativeVerifiedAccount=null;synkNativeVerifiedGeneration=null;synkNativeRecovery=null;synkNativeRestorePending=false;
}
function assertSynkCompanyPasswordAllowed(){
  if(!getSynkDesktopBridge()&&readSynkPlatformEntry())throw new Error('플랫폼에서 연결한 워크스페이스는 위의 SYNK ID 로그인 버튼으로 다시 연결해 주세요.');
}
function assertSynkPlatformIdentity(me,entry){
  if(entry?.nativeStamp&&(entry.nativeStamp.sequence!==synkNativeEventSequence||me.synkUserId!==entry.nativeStamp.accountId))throw Object.assign(new Error('화면을 여는 동안 플랫폼 계정이 바뀌었어요. 다시 연결해 주세요.'),{code:'SYNK_PLATFORM_ENTRY'});
  if(synkPlatformEntry&&(!me.user||me.synkUserId!==synkPlatformEntry.accountId))throw Object.assign(new Error('확인하는 동안 회사 계정이 바뀌었어요. 플랫폼에서 워크스페이스를 다시 열어 주세요.'),{code:'SYNK_PLATFORM_ENTRY'});
}
function renderSynkPlatformEntryRecovery(error){
  resetNativeSynkCompanyView();
  if(error.code!=='SYNK_PLATFORM_ENTRY'||!synkPlatformEntry&&!synkNativeGateFailure)return;
  const main=document.querySelector('#main .empty');if(!main)return;
  const button=document.createElement('button');button.type='button';button.className='btn';button.textContent='기존 회사 로그아웃 후 다시 연결';
  button.onclick=async()=>{button.disabled=true;try{
    const response=await fetch('/api/me',{credentials:'same-origin'});if(!response.ok)throw Error('현재 회사 로그인을 확인하지 못했어요.');const me=await response.json();
    if(me.user){if(getSynkDesktopBridge())await synkCompanyRequest('logout',{csrfToken:me.csrfToken});else {const ended=await fetch('/api/logout',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-CSRF-Token':me.csrfToken},body:'{}'});if(!ended.ok)throw Error('회사 로그아웃을 완료하지 못했어요.');}}
    if(synkPlatformEntry){synkPlatformEntry.attempted=false;sessionStorage.setItem(synkPlatformEntryKey,JSON.stringify(synkPlatformEntry));}location.reload();
  }catch(failure){notify(failure.message);button.disabled=false;}};main.append(button);
}
async function synkCompanyRequest(operation,params={}){
  let data;
  if(getSynkDesktopBridge())data=await getSynkDesktopBridge().companyRequest(operation,params);
  else {
    const response=await fetch('/api/synk-id/'+operation,{method:operation==='status'?'GET':'POST',credentials:'same-origin',headers:{'Content-Type':'application/json',...(params.csrfToken?{'X-CSRF-Token':params.csrfToken}:{})},...(operation==='status'?{}:{body:JSON.stringify(params)})});
    data=await response.json();if(!response.ok)throw Object.assign(new Error(data.error||'SYNK ID 연결을 완료하지 못했어요.'),{code:data.code,status:response.status});
  }
  if(data?.ok===false||data?.error)throw Object.assign(new Error(data.error?.message||data.error||'SYNK ID 연결을 완료하지 못했어요.'),{code:data.error?.code||data.code,status:data.error?.status});return data;
}
function ensureNativeSynkCompanySession(){
  if(!getSynkDesktopBridge()||!synkNativeConfigured)return null;
  if(!synkNativeVerifiedAccount||!state.user)throw Object.assign(new Error('플랫폼의 회사 계정을 다시 확인해 주세요.'),{code:'SYNK_RECOVERY_REQUIRED'});
  const userId=state.user.id,csrf=state.csrf,generation=synkNativeVerifiedGeneration;
  const result=()=>{
    const recovered=synkNativeRecovery?.userId===userId&&synkNativeRecovery.from===csrf&&synkNativeRecovery.to===state.csrf;
    if(synkPageClosed||synkLogoutPending||state.user?.id!==userId||synkNativeVerifiedGeneration!==generation||state.csrf!==csrf&&!recovered||synkNativeNeedsRecheck||synkNativeMask)throw Object.assign(new Error('SYNK ID 연결을 확인한 뒤 다시 시도해 주세요.'),{code:'SYNK_RECOVERY_REQUIRED'});
    return {companyUserId:userId,csrfToken:state.csrf};
  };
  if(synkRenewTask)return synkRenewTask.then(result);
  if(synkNativeNeedsRecheck||synkNativeMask)return renewSynkCompanySession().then(result);
  return result();
}
// 회사 API 읽기가 창의 초점을 기다리는 중인지(읽기만 한다). 창을 떠나 다시 확인이 켜졌는데 갱신은 초점이 있을 때만 하므로(performSynkCompanyRenewal),
// 그동안 api()는 서버에 묻기 전에 SYNK_RECOVERY_REQUIRED로 막힌다. 주기 · 조용한 읽기는 이때 쉬고 창에 초점이 오면 읽는다(marin-home · tip-shares, 11-30).
// 가림막이 있으면 초점 없이도 갱신하고, 이미 도는 갱신은 api()가 기다리므로 둘 다 기다리는 것이 아니다. 다시 확인이 꺼져 있으면 초점 없이도 읽힌다.
function synkCompanyReadsWaitForFocus(){
  if(!getSynkDesktopBridge()||!synkNativeConfigured||!synkNativeNeedsRecheck||synkNativeMask||synkRenewTask)return false;
  return document.hidden||typeof document.hasFocus==='function'&&!document.hasFocus();
}
async function recoverNativeSynkCompanySession(auth,current){
  const userId=state.user.id,csrf=state.csrf,id=synkNativeVerifiedAccount,verifiedGeneration=synkNativeVerifiedGeneration,generation=auth.sessionGeneration;
  synkNativeNeedsRecheck=true;synkNativeRestorePending=true;maskNativeSynkCompany(true);
  const changed=()=>Object.assign(new Error('플랫폼과 같은 회사 계정을 확인하지 못했어요. 다시 연결해 주세요.'),{code:'SYNK_RECOVERY_REQUIRED'});
  const guard=async()=>{const sequence=synkNativeEventSequence,latest=await currentNativeSynkStatus();if(!current()||sequence!==synkNativeEventSequence||!latest.signedIn||latest.account?.synk_user_id!==id||latest.sessionGeneration!==generation)throw changed();return sequence;};
  const request=async(path,body)=>{let response,data;try{response=await fetch(path,{credentials:'same-origin',signal:synkCheckSignal(),...(body?{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify(body)}:{})});data=await response.json();}catch{throw synkCheckUnanswered();}await guard();if(!response.ok)throw changed();return data;};
  try{
    if(!auth.signedIn||auth.account?.synk_user_id!==id||!Number.isSafeInteger(verifiedGeneration)||verifiedGeneration<0||!Number.isSafeInteger(generation)||generation<verifiedGeneration)throw changed();
    await guard();let me=await request('/api/me');
    if(!me.user){
      // Pin the expected account on the server too, before main supplies a token.
      const challenge=await request('/api/synk-id/challenge',{action:'login',expectedAccountId:id});
      await synkCompanyRequest('exchange',{challenge:challenge.challenge,confirm:true});await guard();me=await request('/api/me');
    }
    if(me.user?.id!==userId||me.synkUserId!==id||typeof me.csrfToken!=='string'||!me.csrfToken||generation!==verifiedGeneration&&me.csrfToken===csrf)throw changed();
    const nativeSequence=await guard();if(!current()||synkNativeEventSequence!==nativeSequence)throw changed();
    synkNativeVerifiedGeneration=generation;synkNativeRecovery={userId,from:csrf,to:me.csrfToken};state.csrf=me.csrfToken;state.user=me.user;synkNativeNeedsRecheck=false;synkNativeRestorePending=false;maskNativeSynkCompany(false);
  }catch(error){throw Object.assign(new Error(error.message),{code:'SYNK_RECOVERY_REQUIRED'});}
}
async function renewSynkCompanySession(){
  if(synkRenewTask)return synkRenewTask;
  const task=performSynkCompanyRenewal();synkRenewTask=task;
  try{return await task;}finally{if(synkRenewTask===task)synkRenewTask=null;}
}
async function performSynkCompanyRenewal(){
  // A masked window is checked even before it is clicked; content stays hidden until the check passes.
  if(!getSynkDesktopBridge()||synkRenewPending||synkConnectionPending||synkLogoutPending||synkPageClosed||document.hidden||!document.hasFocus()&&!synkNativeMask||!state.user)return;
  const userId=state.user.id,csrf=state.csrf,current=()=>!synkPageClosed&&!synkLogoutPending&&state.user?.id===userId&&state.csrf===csrf;
  synkRenewPending=true;
  try{
    const auth=await currentNativeSynkStatus();if(!current())return;
    if(auth.status==='signed-out'&&!auth.signedIn&&!auth.error?.retryable&&synkNativeVerifiedAccount)throw Object.assign(new Error('SYNK ID로 다시 로그인해 주세요.'),{code:'AUTH_REQUIRED'});
    const status=await synkCompanyRequest('status');if(!current())return;
    if(status.session!=='synk'||synkNativeRestorePending){if(synkNativeVerifiedAccount){const restored=!auth.signedIn&&auth.error?.retryable?await retryNativeSynkRestore(auth):auth;if(current())await recoverNativeSynkCompanySession(restored,current);}return;}
    if(['restoring','signing-in'].includes(auth.status))return;
    if(!auth.signedIn&&!auth.error?.retryable)throw Object.assign(new Error('SYNK ID로 다시 로그인해 주세요.'),{code:'AUTH_REQUIRED'});
    await synkCompanyRequest('renew',{csrfToken:csrf});
    // Main can emit restoring/signed-in while renewing the same saved token.
    // Fence the final status read, while still requiring the original generation.
    const nativeSequence=synkNativeEventSequence;
    const latest=await currentNativeSynkStatus();if(!current()||synkNativeEventSequence!==nativeSequence||latest.sessionGeneration!==auth.sessionGeneration)return;
    synkCompanyStatus=status;if(latest.signedIn&&latest.account?.synk_user_id===synkNativeVerifiedAccount){synkNativeVerifiedGeneration=latest.sessionGeneration;synkNativeNeedsRecheck=false;maskNativeSynkCompany(false);}
  }catch(error){
    if(!current())return;
    if(['SYNK_ACCOUNT_CHANGED','SYNK_IDENTITY_REJECTED','AUTH_REQUIRED','AUTH_CHANGED','SYNK_CSRF'].includes(error.code)){
      await synkCompanyRequest('logout',{csrfToken:csrf}).catch(()=>{});if(current())location.replace('/?tab=messenger');return;
    }
    if(synkNativeVerifiedAccount){synkNativeNeedsRecheck=true;maskNativeSynkCompany(true);noteNativeSynkFailure(error.message);}
    notify(error.message); // A temporary outage retains the session and retries at the next tick.
  }finally{synkRenewPending=false;}
}
async function logoutSynkCompany(){
  if(synkLogoutPending||synkPageClosed||!state.user)return {done:false};
  const userId=state.user.id,csrf=state.csrf,current=()=>!synkPageClosed&&state.user?.id===userId&&state.csrf===csrf;
  synkLogoutPending=true;clearInterval(synkRenewTimer);synkRenewTimer=null;
  try{
    const desktop=getSynkDesktopBridge(),status=await synkCompanyRequest('status');if(!current())return {done:false};
    const native=status.session==='synk'&&desktop?await desktop.authStatus():null;if(!current())return {done:false};
    const result=desktop?await synkCompanyRequest('logout',{csrfToken:csrf}):await api('/api/logout',{});if(!current())return {done:false};
    let warning=result.serverRevoked===false?'회사에서는 로그아웃했지만 SYNK ID 서버의 세션 종료는 확인하지 못했어요.':'';
    if(native){
      try{
        const latest=await desktop.authStatus();if(!current())return {done:false};
        if(latest.sessionGeneration!==native.sessionGeneration)warning='회사에서는 로그아웃했어요. 새로 바뀐 SYNK ID 로그인은 유지했어요.';
        else {const signedOut=await desktop.authSignOut();if(!current())return {done:false};if(signedOut.ok!==true)warning='회사에서는 로그아웃했지만 이 기기의 SYNK ID 정보 삭제를 완료하지 못했어요. 앱의 SYNK ID 로그아웃을 다시 실행해 주세요.';else if(signedOut.serverRevoked===false)warning='이 기기에서는 로그아웃했지만 SYNK ID 서버의 세션 종료는 확인하지 못했어요.';}
      }catch{warning='회사에서는 로그아웃했지만 이 기기의 SYNK ID 정보 삭제를 확인하지 못했어요. 앱의 SYNK ID 로그아웃을 다시 실행해 주세요.';}
    }
    synkCompanyStatus=null;return {done:true,warning};
  }finally{synkLogoutPending=false;}
}
function syncSynkRenewLoop(){
  clearInterval(synkRenewTimer);synkRenewTimer=null;
  if(getSynkDesktopBridge()&&!synkPageClosed&&!document.hidden&&document.hasFocus()){void renewSynkCompanySession();synkRenewTimer=setInterval(()=>{if(document.hidden||!document.hasFocus()){synkNativeNeedsRecheck=true;return;}void renewSynkCompanySession();},20_000);}
}
// A browser SYNK ID round trip comes back with ?synkError=<code>. On the login screen it stays under the button (and the
// company password row opens); after a link or unlink inside the app it is a notice. The action is remembered before leaving.
const SYNK_ACTION_KEY='synk.workspace.synkAction';
function synkLoginFailureText(code){const texts={SYNK_NOT_LINKED:'SYNK ID는 확인됐지만 아직 회사 계정에 연결되지 않았어요. 아래 회사 비밀번호로 들어온 뒤 「로그인 정보 → 연결 관리」에서 연결해 주세요.',SYNK_INACTIVE:'지금은 쓸 수 없는 회사 계정이에요. 회사 관리자에게 물어봐 주세요.',SYNK_ACCOUNT_CHANGED:'다른 회사 계정에 로그인돼 있었어요. 다시 「SYNK ID로 로그인」을 눌러 주세요.',SYNK_PLATFORM_ACCOUNT_MISMATCH:'플랫폼에서 고른 SYNK ID와 로그인한 계정이 달라요. 같은 계정으로 다시 로그인해 주세요.'};return (Object.hasOwn(texts,code)&&texts[code])||'SYNK ID로 들어오지 못했어요. 다시 누르거나 아래 회사 비밀번호로 들어와 주세요.';}
// Read once, whichever comes first: this file's DOMContentLoaded or the login screen app.js draws after /api/me.
function consumeSynkReturn(){
  if(synkReturnRead)return;synkReturnRead=true;
  const params=new URLSearchParams(location.search),failure=params.get('synkError'),connected=params.has('synkConnected');
  let action='';try{action=sessionStorage.getItem(SYNK_ACTION_KEY)||'';sessionStorage.removeItem(SYNK_ACTION_KEY);}catch{}
  if(!failure&&!connected)return;
  params.delete('synkError');params.delete('synkConnected');const rest=params.toString();history.replaceState(null,'',location.pathname+(rest?'?'+rest:'')+location.hash);
  // A login failure waits for the login screen (installSynkLogin) or, when the app opens signed in, for app.js to show it.
  if(failure){if(['link','unlink'].includes(action))notify('SYNK ID 연결을 완료하지 못했어요. 「로그인 정보 → 연결 관리」에서 다시 해 주세요.');else synkReturnFailure=failure;}
  else if(['link','unlink'].includes(action))notify(action==='link'?'SYNK ID 연결을 완료했어요.':'SYNK ID 연결을 해제했어요.');
}
function takeSynkReturnFailure(){consumeSynkReturn();const code=synkReturnFailure;synkReturnFailure=null;return code;}
async function installSynkLogin(){
  const form=document.querySelector('#auth-form');if(!form||document.querySelector('#synk-id-login'))return;
  const section=document.createElement('section');section.className='synk-login-entry';section.innerHTML='<button type="button" class="btn primary synk-id-button" id="synk-id-login" aria-describedby="synk-id-login-note" disabled>SYNK ID로 로그인</button><p class="synk-id-login-note" id="synk-id-login-note" role="status">연결 상태를 확인하고 있어요.</p>';
  // The company password form folds under #auth-company (app.js); the SYNK ID entry stands above it.
  (form.closest?.('#auth-company')||form).before(section);
  const button=section.querySelector('button'),note=section.querySelector('p'),failure=takeSynkReturnFailure(),failureText=failure?synkLoginFailureText(failure):'';
  if(failureText){note.textContent=failureText;note.classList?.add('is-error');document.querySelector('#auth-company')?.setAttribute('open','');}
  try{synkCompanyStatus=await synkCompanyRequest('status');if(!section.isConnected)return;button.disabled=!synkCompanyStatus.enabled||(!getSynkDesktopBridge()&&!synkCompanyStatus.browserEnabled);if(!failureText)note.textContent=button.disabled?'SYNK ID 로그인은 연결 준비 중이에요. 아래 회사 비밀번호로 들어와 주세요.':'Google이나 SYNK ID 이메일로 들어가요. 회사 계정에 연결한 SYNK ID만 들어올 수 있어요.';if(button.disabled)document.querySelector('#auth-company')?.setAttribute('open','');button.onclick=()=>beginSynkCompany('login',{},button,note);}
  catch(error){if(note.isConnected){note.textContent=failureText||error.message;document.querySelector('#auth-company')?.setAttribute('open','');}}
  void automaticallyEnterSynkCompany();
}
async function automaticallyEnterSynkCompany(){
  const desktop=getSynkDesktopBridge(),button=document.querySelector('#synk-id-login'),note=document.querySelector('#synk-id-login-note');
  if(!desktop?.authStatus||!button?.isConnected||synkPageClosed||synkLogoutPending||synkConnectionPending||state.user||!synkCompanyStatus?.enabled)return;
  try{
    const auth=await desktop.authStatus();
    if(!auth.signedIn||!auth.account?.synk_user_id||!button.isConnected||state.user||synkPageClosed||synkLogoutPending||synkConnectionPending)return;
    const marker=JSON.stringify([auth.account.synk_user_id,auth.sessionGeneration]);
    if(synkAutomaticAttempt===marker)return;synkAutomaticAttempt=marker;
    await beginSynkCompany('login',{},button,note);
  }catch(error){if(note?.isConnected)note.textContent=error.message;}
}
async function waitForNativeSynk(){
  const desktop=getSynkDesktopBridge(),current=await desktop.authStatus();if(current.signedIn)return current;
  if(current.error?.retryable)return retryNativeSynkRestore(current);
  return new Promise((resolve,reject)=>{
    let stop=()=>{},settled=false,started=false,returned=false;const finish=(error,value)=>{if(settled)return;settled=true;clearTimeout(timer);stop();error?reject(error):resolve(value);};
    const timer=setTimeout(()=>{void desktop.authCancelSignIn();finish(new Error('로그인 확인이 만료됐어요. 다시 시작해 주세요.'));},4*60_000);
    const observe=value=>{if(['signing-in','restoring'].includes(value.status))started=true;if(value.signedIn)finish(null,value);else if(value.status==='error'||value.error)finish(new Error(value.error?.message||'SYNK ID 로그인을 완료하지 못했어요.'));else if(value.status==='signed-out'&&(started||returned))finish(new Error('SYNK ID 로그인을 취소했어요.'));};
    stop=desktop.onAuthChanged(observe);
    if(['restoring','signing-in'].includes(current.status)){started=true;desktop.authStatus().then(observe).catch(error=>finish(error));}
    else desktop.authSignIn().then(value=>{returned=true;observe(value);}).catch(error=>finish(error));
  });
}
async function beginSynkCompany(action,params={},button,note){
  if(synkConnectionPending)return;synkConnectionPending=true;if(button)button.disabled=true;
  try{
    const values={action,...params,csrfToken:state.csrf,confirm:true};
    if(!getSynkDesktopBridge()){if(action==='login'){const intent=readSynkPlatformEntry();if(intent){intent.attempted=true;sessionStorage.setItem(synkPlatformEntryKey,JSON.stringify(intent));values.expectedAccountId=intent.accountId;}}const result=await synkCompanyRequest('start',values);try{sessionStorage.setItem(SYNK_ACTION_KEY,action);}catch{}location.assign(result.authorizationUrl);return;}
    const challenge=await synkCompanyRequest('challenge',values);if(note){note.textContent='열린 브라우저에서 Google 또는 기존 SYNK ID로 로그인해 주세요.';const cancel=document.createElement('button');cancel.type='button';cancel.className='text-button';cancel.textContent='로그인 취소';cancel.onclick=()=>{void getSynkDesktopBridge().authCancelSignIn();cancel.remove();};note.append(document.createTextNode(' '),cancel);}
    const account=await waitForNativeSynk();
    if(action!=='login'){
      const title=action==='link'?'이 SYNK ID를 연결할까요?':'이 SYNK ID 연결을 해제할까요?';
      modal(title,escape(account.account?.display_name||'인증한 SYNK ID'),`<p class="table-foot">${action==='link'?'현재 회사 계정에 이 SYNK ID를 연결합니다. 다른 직원의 계정으로 바뀌지 않아요.':'회사 기록은 유지하고 이 SYNK ID로 들어오는 연결을 해제합니다.'}</p><div class="modal-actions"><button type="button" class="btn quiet" id="synk-id-confirm-cancel">취소</button><button type="button" class="btn primary synk-id-button" id="synk-id-confirm">${action==='link'?'확인하고 연결':'확인하고 해제'}</button></div><p id="synk-id-confirm-note" class="table-foot" role="status"></p>`);
      await new Promise((resolve,reject)=>{const confirm=document.querySelector('#synk-id-confirm');const timeout=setTimeout(()=>reject(new Error('연결 확인이 만료됐어요. 다시 시작해 주세요.')),60_000);confirm.onclick=()=>{clearTimeout(timeout);confirm.disabled=true;resolve();};document.querySelector('#synk-id-confirm-cancel').onclick=()=>{clearTimeout(timeout);closeModal();reject(new Error('SYNK ID 연결 변경을 취소했어요.'));};});
    }
    await synkCompanyRequest('exchange',{challenge:challenge.challenge,confirm:true});location.replace('/?tab=messenger');
  }catch(error){if(note?.isConnected)note.textContent=error.message;else if(typeof notify==='function')notify(error.message);}
  finally{synkConnectionPending=false;if(button?.isConnected)button.disabled=false;}
}
// 검정 구 4단계(구현 설계 7절): PC 앱의 native 연결에서 회사 비밀번호로 들어오거나 초대로 가입한 직후, 그 회사 계정이 아직 SYNK ID에
// 이어지지 않았으면 방금 넣은 비밀번호로 지금 SYNK ID에 한 번 잇는다. 그래야 PC 안에서 다음부터 누르지 않고 들어온다(로그인 길은 SYNK ID 하나).
// 칸 아래 한 줄이 그 SYNK ID의 이름을 보이고(installNativeLinkNote), 잇기 직전에 같은 SYNK ID와 세대인지 다시 본다(설계 검토 R13).
// 잇기가 끝나면 /?tab=messenger로 다시 싣는다(검토 R8). 실패하면 방금 만든 회사 세션을 끝낸다. 미연결 세션이 남으면 열 때마다 확인 오류가 뜬다(검토 R4)
let synkNativeLinkStamp=null,synkNativeLinkWatching=false,synkNativeLinkSeq=0;
async function installNativeLinkNote(){
  const desktop=getSynkDesktopBridge(),form=document.querySelector('#auth-form'),seq=++synkNativeLinkSeq;
  synkNativeLinkStamp=null;
  // 칸이 선 뒤 SYNK ID 로그인이 바뀌면 한 줄과 스탬프를 지금 값으로 다시 잡는다(회사 화면 Fable 최종 F2)
  if(desktop?.onAuthChanged&&!synkNativeLinkWatching){synkNativeLinkWatching=true;try{desktop.onAuthChanged(()=>{if(!document.querySelector('#auth-form'))return;document.querySelector('#synk-link-note')?.remove?.();void installNativeLinkNote();});}catch{synkNativeLinkWatching=false;}}
  if(!desktop?.authStatus||!form||document.querySelector('#synk-link-note'))return;
  let auth;try{auth=await desktop.authStatus();}catch{return;}
  // 알림이 연달아 오면 마지막 호출만 한 줄을 세운다(다시 검수 FA3)
  if(seq!==synkNativeLinkSeq)return;
  document.querySelector('#synk-link-note')?.remove?.();
  if(auth?.configured!==true||!auth.signedIn||!auth.account?.synk_user_id||form.isConnected===false)return;
  // 같은 칸의 다른 안내처럼 해요체로 쓴다. 이름이 없으면 「지금 로그인한 SYNK ID」라고 쓴다(회사 화면 검수 A3)
  const name=String(auth.account.display_name||'').trim();
  const note=document.createElement('p');note.id='synk-link-note';note.className='synk-id-login-note';
  note.textContent=name?`들어오면 이 회사 계정이 SYNK ID(${name})에 이어져요.`:'들어오면 이 회사 계정이 지금 로그인한 SYNK ID에 이어져요.';
  form.append(note);
  synkNativeLinkStamp={accountId:auth.account.synk_user_id,generation:auth.sessionGeneration};
}
async function sameNativeLinkAccount(desktop,stamp){
  const auth=await desktop.authStatus();
  if(!auth?.signedIn||auth.account?.synk_user_id!==stamp.accountId||auth.sessionGeneration!==stamp.generation)throw Object.assign(new Error('확인하는 동안 SYNK ID 로그인이 바뀌었어요. 다시 로그인해 주세요.'),{code:'SYNK_LINK_CHANGED'});
}
async function linkNativeCompanyAfterPassword(password){
  const desktop=getSynkDesktopBridge(),stamp=synkNativeLinkStamp;
  if(!desktop?.authStatus||typeof password!=='string'||!password||!stamp)return false;
  let me;
  // api()는 native 복구로 교환을 시작할 수 있어 쓰지 않는다(workspace-entry.js와 같다)
  try{const response=await fetch('/api/me',{credentials:'same-origin',cache:'no-store'});if(!response.ok)return false;me=await response.json();}catch{return false;}
  if(!me?.user||me.synkUserId)return false;
  const csrfToken=me.csrfToken;
  try{
    const auth=await desktop.authStatus();
    if(!auth?.signedIn||auth.account?.synk_user_id!==stamp.accountId||auth.sessionGeneration!==stamp.generation)throw Object.assign(new Error('확인하는 동안 SYNK ID 로그인이 바뀌었어요. 다시 로그인해 주세요.'),{code:'SYNK_LINK_CHANGED'});
    const status=await synkCompanyRequest('status');
    if(!status?.enabled)throw Object.assign(new Error('회사 SYNK ID 연결을 준비하고 있어요. 잠시 뒤 다시 로그인해 주세요.'),{code:'SYNK_LINK_UNAVAILABLE'});
    // 요청 사이에 SYNK ID가 바뀌면 한 줄이 보인 것과 다른 SYNK ID에 이어진다. 잇는 요청마다 앞에서 다시 본다(회사 화면 Fable 최종 F3)
    await sameNativeLinkAccount(desktop,stamp);
    const challenge=await synkCompanyRequest('challenge',{action:'link',currentPassword:password,csrfToken,confirm:true});
    await sameNativeLinkAccount(desktop,stamp);
    await synkCompanyRequest('exchange',{challenge:challenge.challenge,confirm:true});
  }catch(error){
    // 실패한 스탬프는 버린다. 로그인 칸을 다시 그리면 installNativeLinkNote가 지금 SYNK ID로 새로 잡는다(회사 화면 검수 A2)
    synkNativeLinkStamp=null;
    try{await synkCompanyRequest('logout',{csrfToken});}catch{}
    throw Object.assign(new Error(error?.message||'SYNK ID에 잇지 못했어요. 다시 로그인해 주세요.'),{code:error?.code||'SYNK_LINK_FAILED'});
  }
  synkNativeLinkStamp=null;
  location.replace('/?tab=messenger');
  return true;
}
async function openSynkIdentityDialog(){
  modal('SYNK ID 연결','회사 계정과 공통 로그인', '<p role="status">연결 상태를 확인하고 있어요.</p>');
  try{
    const status=await synkCompanyRequest('status');synkCompanyStatus=status;
    if(!status.enabled||(!getSynkDesktopBridge()&&!status.browserEnabled)){modal('SYNK ID 연결','연결 준비 중','<p class="table-foot">현재는 기존 회사 계정으로 이용할 수 있어요. 공통 로그인 설정이 완료되면 여기에서 연결할 수 있어요.</p>');return;}
    if(!status.canLink){modal('SYNK ID 연결','회사 비밀번호 확인이 필요해요','<p class="table-foot">회사 비밀번호를 먼저 설정한 뒤 다시 연결해 주세요. 직원 권한과 기존 기록을 지키기 위해 현재 회사 계정의 비밀번호를 확인해요.</p>');return;}
    const action=status.linked?'unlink':'link',label=status.linked?'SYNK ID 연결 해제':'SYNK ID 연결';
    modal(label,escape(state.user?.name||'내 회사 계정'),`<form id="synk-id-link-form" class="form-stack"><p class="table-foot">${status.linked?'현재 연결된 SYNK ID로 다시 인증해 주세요. 회사 기록은 그대로 보관돼요.':'기존 회사 계정의 본인 확인 후 SYNK ID를 연결해요. 직원 초대와 권한은 회사에서 따로 관리해요.'}</p><label class="field">현재 회사 비밀번호<input name="currentPassword" type="password" autocomplete="current-password" required maxlength="256"></label><label class="synk-confirm-label"><input type="checkbox" required><span>이 회사 계정의 SYNK ID ${status.linked?'연결 해제':'연결'}를 확인했어요.</span></label><div class="modal-actions"><button type="button" class="btn quiet" data-action="close-modal">취소</button><button class="btn primary synk-id-button" type="submit">${label}</button></div><p id="synk-id-link-note" class="table-foot" role="status"></p></form>`);
    document.querySelector('#synk-id-link-form').onsubmit=event=>{event.preventDefault();const form=event.currentTarget,values=Object.fromEntries(new FormData(form));form.elements.currentPassword.value='';void beginSynkCompany(action,values,form.querySelector('button[type="submit"]'),form.querySelector('p[role="status"]'));};
  }catch(error){notify(error.message);}
}
document.addEventListener('click',event=>{if(event.target.closest?.('[data-action="synk-id-account"]'))void openSynkIdentityDialog();});
document.addEventListener('DOMContentLoaded',()=>{
  consumeSynkReturn();
  if(getSynkDesktopBridge()){
    installNativeSynkObserver();
    // Clicking into the chat frame blurs this window while the document keeps focus; only leaving the window stops renewals.
    syncSynkRenewLoop();window.addEventListener('focus',syncSynkRenewLoop);window.addEventListener('blur',()=>setTimeout(()=>{if(document.hasFocus()&&!document.hidden)return;synkNativeNeedsRecheck=true;clearInterval(synkRenewTimer);synkRenewTimer=null;},0));document.addEventListener('visibilitychange',()=>{if(document.hidden)synkNativeNeedsRecheck=true;syncSynkRenewLoop();});
    window.addEventListener('pagehide',()=>{synkPageClosed=true;clearInterval(synkRenewTimer);synkRenewTimer=null;});
  }
});
