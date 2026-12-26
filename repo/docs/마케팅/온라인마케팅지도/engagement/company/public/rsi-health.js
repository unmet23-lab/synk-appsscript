'use strict';
// 시스템 건강(2026-12-02): PC의 무인 자기 개선이 매일 잰 자동화 건강을 보이고, 재설계 제안마다 「승인」「보류」「안 함」을 받는다.
// 관리자만 쓴다. 자료는 /api/rsi-health 한 벌이고 PC 동기화 도구가 업로드 전용 토큰으로 판을 올린다. 계약은 RSI-HEALTH.md.
// 순서는 일이 빨라지는 쪽이다: 고르실 제안, 건강 숫자 네 칸, 군살 막대와 14일 추이, 무인 실행 이력, 맨 아래 PC 연결 토큰.
// 업로드 토큰은 발급한 답에서 한 번만 받아 메모리(rsiHealth.issuedToken)에만 둔다. 닫기, 로그아웃, 계정 바꾸기 때 바로 지운다.
// 그래프는 docs/디자인/그래프_문법.md를 따른다. 답이 되는 막대와 선에만 강조색을 쓰고 나머지는 회색이다.
// 회사 서버는 인라인 스타일을 막으므로(style-src 'self') 막대 길이와 선 자리는 SVG 속성의 퍼센트 좌표로 준다. 글자는 줄지 않는다.
const rsiHealth={userId:null,data:null,filter:'undecided',loading:false,queued:false,error:'',busy:new Set(),request:0,loadedAt:0,triedAt:0,badgeOrder:0,readFailed:false,focus:'',painted:'',notes:new Set(),drafts:new Map(),justDecided:new Set(),waiting:null,waitLoud:false,issuedToken:null,tokenConfirm:''};
const RSI_HEALTH_STATUSES=['승인','보류','안 함'];
const RSI_HEALTH_FILTERS=[['all','전체'],['undecided','판단 전'],...RSI_HEALTH_STATUSES.map(status=>[status,status])];
const RSI_HEALTH_REFRESH_MS=60000;
// PC는 매일 새벽 한 번 올린다. 36시간 넘게 새 판이 없으면 PC 예약을 보라고 알린다.
const RSI_HEALTH_STALE_MS=36*3600000;
const RSI_HEALTH_STATES={'정상':['정상','is-ok'],'주의':['주의','is-warn'],'멈춤':['일시 정지','is-paused'],'꺼둠':['꺼짐','is-off']};
const RSI_HEALTH_RUN_STATES={'올림':['반영함','is-ok'],'유지':['7일 뒤 유지','is-ok'],'도는 중':['도는 중',''],'수정안함':['고치지 않음',''],'못 고침':['못 고침','is-warn'],'끊김':['끊김','is-warn'],
  '되돌림':['자동으로 되돌림','is-warn'],'수동되돌림':['직접 되돌림','is-warn'],'되돌리는중':['되돌리는 중','is-warn'],'되돌림중단':['되돌리다 멈춤','is-warn'],'되돌리기실패':['되돌리기 실패','is-warn'],'미검증종료':['검증 못 함','is-warn']};
const RSI_HEALTH_SOURCES={'계기판':'계기판에서 찾음','실행':'무인 실행이 제안함'};
// 건강 숫자 네 칸. 큰 숫자 하나와 한 줄 뜻, 아래에 둘째 숫자. warn은 살펴볼 값일 때만 경고색이다.
const RSI_HEALTH_TILES=[
  {group:'finish',title:'마감',main:{key:'bloatedDocs',unit:'개',label:'비만 문서',warn:v=>v>0},line:'너무 길어져 읽기 버거운 핵심 문서예요.',sub:{key:'staleSpots',unit:'곳',label:'낡은 곳',warn:()=>false}},
  {group:'quality',title:'완성도',main:{key:'firstPassRate',unit:'%',label:'첫 판 통과율',warn:v=>v<60},line:'흠 장부에서 첫 판에 바로 통과한 비율이에요.',sub:{key:'slipAfterBlock',unit:'건',label:'막기 뒤 넘김',warn:v=>v>0}},
  {group:'picks',title:'고르심과 수집',main:{key:'hitRate',unit:'%',label:'고르심 적중률',warn:v=>v<50},line:'AI가 먼저 고른 안을 유호님도 고르신 비율이에요.',sub:{key:'collectIssues',unit:'곳',label:'수집 점검 필요',warn:v=>v>0}},
  {group:'speed',title:'속도',main:{key:'gateMisses',unit:'편',label:'관문 못 넘음 3배 이상',warn:v=>v>=2},line:'관문에 막혔지만 평소보다 세 배 넘게 반응한 편이에요.',sub:{key:'reviewChains',unit:'건',label:'반복 재검수 사슬',warn:v=>v>=2}},
];
const RSI_HEALTH_PARTS=[['expired','만료'],['stale','낡은 말'],['broken','깨진 길'],['duplicate','중복']];
// 토큰 요청도 판단 저장 줄에 선다. busy에 넣는 열쇠는 제안 id가 될 수 없는 꼴(#로 시작)이다.
const RSI_HEALTH_TOKEN_KEY='#upload-token';
const RSI_HEALTH_TOKEN_SAVE='node tools/크레딧작업/자기개선동기.js 토큰저장';

function rsiHealthIdentity(){
  const id=state.user?.id||null;
  if(rsiHealth.userId===id)return;
  Object.assign(rsiHealth,{userId:id,data:null,filter:'undecided',loading:false,queued:false,error:'',request:rsiHealth.request+1,loadedAt:0,triedAt:0,badgeOrder:0,readFailed:false,focus:'',painted:'',waiting:null,waitLoud:false,issuedToken:null,tokenConfirm:''});
  rsiHealth.busy=new Set();rsiHealth.notes=new Set();rsiHealth.drafts=new Map();rsiHealth.justDecided=new Set();
}
// 로그아웃, 로그인, 계정 바꾸기 때 app.js가 부른다(로그인 세대가 바뀔 때마다). 한 번만 보이는 업로드 토큰을 메모리에서 바로 지운다.
function rsiHealthAuthChanged(){rsiHealth.issuedToken=null;rsiHealth.tokenConfirm='';}
// 지금 보여도 되는 발급 토큰. 받은 때의 로그인이 아니거나 서버의 활성 토큰이 바뀌었으면(다른 창에서 교체, 폐기) 지우고 null이다.
function rsiHealthIssued(){
  const issued=rsiHealth.issuedToken;
  if(!issued)return null;
  const live=(typeof companyAuthCurrent!=='function'||companyAuthCurrent(issued.stamp))&&issued.userId===rsiHealth.userId;
  const info=rsiHealth.data?.uploadToken;
  if(!live||info&&(!info.configured||info.issuedAt!==issued.issuedAt)){rsiHealth.issuedToken=null;return null;}
  return issued;
}
function rsiHealthAllowed(){return Boolean(state.user)&&isAdmin()&&!(typeof isDemoMode==='function'&&isDemoMode());}
function rsiHealthDay(value){const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(String(value||''));return m?`${Number(m[2])}월 ${Number(m[3])}일`:'';}
// 한국 시각의 연월일(토큰 만료처럼 해를 넘기는 날)
function rsiHealthFullDay(iso){const ms=Date.parse(iso||'');if(!Number.isFinite(ms))return '';const d=new Date(ms+9*3600000);return `${d.getUTCFullYear()}년 ${d.getUTCMonth()+1}월 ${d.getUTCDate()}일`;}
function rsiHealthAgo(iso){
  const ms=Date.now()-Date.parse(iso||'');if(!Number.isFinite(ms))return '';
  const minutes=Math.max(0,Math.round(ms/60000));
  if(minutes<60)return `${minutes}분 전`;
  const hours=Math.round(minutes/60);
  return hours<48?`${hours}시간 전`:`${Math.round(hours/24)}일 전`;
}
function rsiHealthNumber(value){return Number.isFinite(value)?Number(value).toLocaleString('ko-KR'):'';}
function rsiHealthSr(text){return `<span class="rh-sr">${escape(text)}</span>`;}
function rsiHealthStale(data){return Boolean(data?.receivedAt)&&Date.now()-Date.parse(data.receivedAt)>RSI_HEALTH_STALE_MS;}

// inQueue는 판단 저장 줄 안에서 부르는 읽기다(409 뒤 최신 판 읽기). 그 줄을 기다리지 않고 바로 읽는다.
async function rsiHealthLoad({quiet=false,inQueue=false}={}){
  rsiHealthIdentity();
  if(!rsiHealthAllowed())return;
  if(quiet&&typeof synkCompanyReadsWaitForFocus==='function'&&synkCompanyReadsWaitForFocus())return;
  // 판단을 저장하는 중에 들어온 새로고침은 저장 줄이 끝난 뒤에 읽는다. 늦게 온 저장 답이 새로 읽은 판을 옛 판으로 되돌리지 않게.
  // 기다리는 동안 여러 번 눌러도 읽기는 한 번이고, 그중 한 번이라도 직접 누른 새로고침이면 오류를 보이는 읽기로 한다.
  if(!inQueue&&rsiHealth.busy.size){
    if(!quiet)rsiHealth.waitLoud=true;
    if(!rsiHealth.waiting){
      const user=rsiHealth.userId;
      const waiting=rsiHealthQueue.then(()=>{
        if(rsiHealth.waiting!==waiting)return;
        const loud=rsiHealth.waitLoud;rsiHealth.waiting=null;rsiHealth.waitLoud=false;
        if(user!==rsiHealth.userId)return;
        return rsiHealthLoad({quiet:!loud});
      });
      rsiHealth.waiting=waiting;
    }
    return rsiHealth.waiting;
  }
  const request=++rsiHealth.request,user=rsiHealth.userId,order=typeof workspaceReadStamp==='function'?workspaceReadStamp():0;
  rsiHealth.loading=true;rsiHealth.triedAt=Date.now();if(!quiet)rsiHealth.error='';
  rsiHealthPaint();
  try{
    const data=await api('/api/rsi-health');
    if(request!==rsiHealth.request||user!==rsiHealth.userId)return;
    rsiHealth.data=data;rsiHealthPrune(data);
    rsiHealth.error='';rsiHealth.loadedAt=Date.now();rsiHealth.badgeOrder=order;rsiHealth.readFailed=false;
  }catch(error){
    if(request!==rsiHealth.request||user!==rsiHealth.userId)return;
    // 조용한 읽기의 실패는 오류로 굳히지 않는다. 받은 것이 없는 채로 이 화면을 보고 있을 때만 오류를 보인다.
    if(!quiet||!rsiHealth.data&&rsiHealthViewActive())rsiHealth.error=error.message||'시스템 건강을 불러오지 못했어요.';
    else rsiHealth.readFailed=true;
  }finally{
    if(request===rsiHealth.request){rsiHealth.loading=false;rsiHealthPaint();}
  }
}
// 판에서 빠진 제안의 메모 칸과 초안은 지운다. 닫을 단추가 없는 메모 칸이 주기 읽기를 붙잡지 않게.
// 다른 창에서 판단을 지워 판단 전으로 돌아간 카드도 메모 칸(닫기 단추가 있는 고친 메모 편집)을 닫는다.
// 쓰던 글은 남겨 판단 전 카드의 메모 칸에 그대로 보인다.
function rsiHealthPrune(data){
  const ids=new Set((data?.proposals||[]).map(item=>item.id));
  const undecided=new Set((data?.proposals||[]).filter(item=>!item.decision).map(item=>item.id));
  for(const id of [...rsiHealth.notes])if(!ids.has(id)||undecided.has(id))rsiHealth.notes.delete(id);
  for(const id of [...rsiHealth.drafts.keys()])if(!ids.has(id))rsiHealth.drafts.delete(id);
  for(const id of [...rsiHealth.justDecided])if(!ids.has(id))rsiHealth.justDecided.delete(id);
}
function rsiHealthFiltered(items){
  if(rsiHealth.filter==='all')return items;
  // 방금 고른 제안은 「판단 전」에 잠시 남겨 둔다. 바로 되돌릴 수 있게.
  if(rsiHealth.filter==='undecided')return items.filter(item=>!item.decision||rsiHealth.justDecided.has(item.id));
  return items.filter(item=>item.decision?.status===rsiHealth.filter);
}
// 주기 읽기를 쉬게 하는 것은 지금 보이는 카드의 열린 메모 칸이나 쓰던 초안뿐이다.
function rsiHealthNotesOpen(){
  return rsiHealthFiltered(rsiHealth.data?.proposals||[]).some(item=>rsiHealth.notes.has(item.id)||Boolean(rsiHealth.drafts.get(item.id)));
}

// 판단 저장은 한 줄로 세운다. 앞 저장의 답을 화면에 반영한 뒤에 다음 요청이 나가므로, 늦게 온 앞 답이 나중 저장을 되돌리지 않는다.
// 줄에서 기다리는 제안도 busy에 들어 있어 같은 단추를 두 번 누르지 못한다.
let rsiHealthQueue=Promise.resolve();
// noteOnly: 상태 없이 메모만 고친다(서버가 지금 상태를 그대로 둔다). 화면이 본 메모 시각을 함께 보내, 다른 화면이 그사이 메모를 고쳤으면
// 서버가 409로 막는다(다른 화면이 상태만 바꾼 것은 막지 않는다). 상태를 바꾸거나 지울 때는 화면이 본 판단 시각을 함께 보내,
// 다른 화면에서 그사이 바뀌었으면 서버가 409로 막고 화면은 최신 판을 다시 읽는다.
function rsiHealthDecide(item,status,note,{noteOnly=false}={}){
  const id=item.id;
  if(rsiHealth.busy.has(id))return rsiHealthQueue;
  // 누른 때의 로그인을 잡아 둔다. 로그아웃한 뒤 같은 관리자로 다시 들어와도 그 전 로그인에서 줄 선 요청은 새 로그인으로 나가지 않는다.
  const user=rsiHealth.userId,busy=rsiHealth.busy;
  const auth=typeof companyAuthSnapshot==='function'?companyAuthSnapshot():null;
  const current=()=>user===rsiHealth.userId&&(typeof companyAuthCurrent==='function'?companyAuthCurrent(auth):true);
  busy.add(id);rsiHealthPaint();
  // 이 요청의 메모가 나온 초안을 끝 공백까지 그대로 잡아 둔다. 저장이 끝났을 때 그 뒤로 더 쓴 글이 있는지 가른다.
  const sentRawDraft=rsiHealth.drafts.has(id)?rsiHealth.drafts.get(id):undefined;
  const body={id};
  if(!noteOnly){body.status=status;body.expectedDecidedAt=item.decision?.decidedAt??null;}
  if(typeof note==='string')body.note=note;
  if(noteOnly)body.expectedNoteAt=item.decision?.noteUpdatedAt||item.decision?.decidedAt||null;
  const run=rsiHealthQueue.then(()=>rsiHealthSend(id,body,{status:noteOnly?null:status,note,noteOnly,sentRawDraft,current,busy}));
  rsiHealthQueue=run.catch(()=>{});
  return run;
}
// current: 누른 때의 로그인이 아직 그대로인가. 보내기 직전과 답을 화면에 옮기기 직전에 본다. 로그인이 바뀌었으면 보내지도 옮기지도 않고 버린다.
async function rsiHealthSend(id,body,{status,note,noteOnly,sentRawDraft,current,busy}){
  try{
    if(!current())return;
    const order=typeof workspaceReadStamp==='function'?workspaceReadStamp():0;
    const data=await api('/api/rsi-health/decision',body);
    if(!current())return;
    rsiHealth.request++;rsiHealth.loading=false;rsiHealth.data=data;rsiHealth.loadedAt=Date.now();rsiHealth.badgeOrder=order;rsiHealth.readFailed=false;rsiHealth.error='';
    if(status)rsiHealth.justDecided.add(id);
    rsiHealthPrune(data);
    // 보낸 메모가 나온 초안이 그대로이거나(끝 공백만 다른 것 포함) 초안이 없으면 편집을 닫는다. 저장 중에 더 쓴 글은 남긴다.
    // 닫힌 편집이 남지 않아야 1분 주기 읽기가 멈추지 않는다.
    const draft=rsiHealth.drafts.get(id),sent=typeof note==='string'?note:'';
    if(status===''||draft===undefined||draft===sentRawDraft||draft.trim()===sent){rsiHealth.notes.delete(id);rsiHealth.drafts.delete(id);}
    rsiHealth.focus=noteOnly?`note:${id}`:`status:${id}:${status||RSI_HEALTH_STATUSES[0]}`;
  }catch(error){
    if(!current())return;
    notify(error.message||'남기지 못했어요. 잠시 뒤 다시 해 주세요.');
    // 409 뒤의 최신 판 읽기는 이 저장 줄 안에서 바로 읽는다(줄이 끝나기를 기다리면 이 줄이 자기를 기다리게 된다).
    if(error.status===409||error.status===404){busy.delete(id);await rsiHealthLoad({quiet:true,inQueue:true});return;}
  }finally{
    // 누를 때 잡아 둔 busy에서만 지운다. 로그인이 바뀌어 새로 만든 busy의 같은 제안 표시는 건드리지 않는다.
    busy.delete(id);rsiHealthPaint();
  }
}

// 업로드 토큰 발급(issue)과 폐기(revoke). 판단 저장과 같은 줄에 서고, 누른 때의 로그인이 그대로일 때만 보내고 답을 옮긴다.
// 발급 답의 평문 토큰은 rsiHealth.issuedToken에만 둔다. 화면 자료(rsiHealth.data)에는 서버가 싣지 않는다.
function rsiHealthTokenRequest(kind){
  if(rsiHealth.busy.has(RSI_HEALTH_TOKEN_KEY))return rsiHealthQueue;
  const user=rsiHealth.userId,busy=rsiHealth.busy;
  const auth=typeof companyAuthSnapshot==='function'?companyAuthSnapshot():null;
  const current=()=>user===rsiHealth.userId&&(typeof companyAuthCurrent==='function'?companyAuthCurrent(auth):true);
  busy.add(RSI_HEALTH_TOKEN_KEY);rsiHealth.tokenConfirm='';rsiHealthPaint();
  const run=rsiHealthQueue.then(()=>rsiHealthTokenSend(kind,{user,auth,current,busy}));
  rsiHealthQueue=run.catch(()=>{});
  return run;
}
async function rsiHealthTokenSend(kind,{user,auth,current,busy}){
  try{
    if(!current())return;
    const order=typeof workspaceReadStamp==='function'?workspaceReadStamp():0;
    const answer=kind==='issue'?await api('/api/rsi-health/upload-token',{}):await api('/api/rsi-health/upload-token',undefined,'DELETE');
    if(!current())return;
    const view=answer?.view;
    if(view&&typeof view==='object'&&!Array.isArray(view)){
      if(typeof apiResponseVersions!=='undefined'&&apiResponseVersions&&apiResponseVersions.has(answer))apiResponseVersions.set(view,apiResponseVersions.get(answer));
      rsiHealth.request++;rsiHealth.loading=false;rsiHealth.data=view;rsiHealth.loadedAt=Date.now();rsiHealth.badgeOrder=order;rsiHealth.readFailed=false;rsiHealth.error='';
      rsiHealthPrune(view);
    }
    if(kind==='issue'&&typeof answer?.token==='string'&&answer.token){
      rsiHealth.issuedToken={token:answer.token,issuedAt:typeof answer.issuedAt==='string'?answer.issuedAt:null,expiresAt:typeof answer.expiresAt==='string'?answer.expiresAt:null,userId:user,stamp:auth};
      rsiHealth.focus='token-copy';
      notify('업로드 토큰을 발급했어요. 닫기 전에 PC에 저장해 주세요.');
    }else{
      rsiHealth.issuedToken=null;rsiHealth.focus='token-issue';
      notify(kind==='issue'?'토큰을 받지 못했어요. 다시 발급해 주세요.':'업로드 토큰을 폐기했어요. PC는 새 토큰을 저장할 때까지 올리지 못해요.');
    }
  }catch(error){
    if(!current())return;
    notify(error.message||'토큰을 처리하지 못했어요. 잠시 뒤 다시 해 주세요.');
  }finally{
    busy.delete(RSI_HEALTH_TOKEN_KEY);rsiHealthPaint();
  }
}
async function rsiHealthTokenCopy(){
  const issued=rsiHealthIssued();
  if(!issued)return false;
  try{
    if(typeof navigator?.clipboard?.writeText!=='function')throw new Error('clipboard unavailable');
    await navigator.clipboard.writeText(issued.token);
    notify('토큰을 복사했어요. PC 터미널에 붙여 넣어 주세요.');
    return true;
  }catch{
    notify('자동 복사가 안 됐어요. 토큰 글자를 눌러 고른 뒤 직접 복사해 주세요.');
    return false;
  }
}

// 서랍의 수: 판단 전 제안 수.
function rsiHealthBadgeEnsure(){
  rsiHealthIdentity();
  if(!rsiHealthAllowed())return;
  if(state.tab!=='rsi'&&typeof workspaceAdminSummaryActive==='function'&&workspaceAdminSummaryActive('rsiHealth'))return;
  const old=Date.now()-Math.max(rsiHealth.loadedAt,rsiHealth.triedAt)>2*RSI_HEALTH_REFRESH_MS;
  if(old&&!rsiHealth.loading&&!rsiHealth.queued){rsiHealth.queued=true;queueMicrotask(()=>{rsiHealth.queued=false;void rsiHealthLoad({quiet:true});});}
}
function rsiHealthBadge(){
  rsiHealthIdentity();
  if(!rsiHealthAllowed())return '';
  rsiHealthBadgeEnsure();
  return `<span class="rh-drawer-badge" data-rsi-health-badge>${rsiHealthBadgeInner()}</span>`;
}
function rsiHealthUndecided(){
  rsiHealthIdentity();
  if(!rsiHealthAllowed())return 0;
  const summary=typeof workspaceAdminBadge==='function'?workspaceAdminBadge('rsiHealth'):null;
  const preferDetail=typeof workspaceDetailNewerThanSummary==='function'
    ?workspaceDetailNewerThanSummary(rsiHealth.data,rsiHealth.badgeOrder,rsiHealth.loadedAt)
    :rsiHealth.loadedAt>=(typeof workspaceAdminSummaryAt==='function'?workspaceAdminSummaryAt():0);
  if(rsiHealth.data&&preferDetail)return Math.max(0,Number(rsiHealth.data.undecided)||0);
  if(summary&&Number.isFinite(Number(summary.undecided)))return Math.max(0,Number(summary.undecided));
  return Math.max(0,Number(rsiHealth.data?.undecided)||0);
}
function rsiHealthBadgeInner(){const count=rsiHealthUndecided();return count?`<b class="nav-badge"><span aria-hidden="true">${count}</span>${rsiHealthSr(`판단 전 제안 ${count}개`)}</b>`:icon('right');}
function rsiHealthPaintBadges({fromSummary=false}={}){
  for(const badge of document.querySelectorAll?.('[data-rsi-health-badge]')||[])badge.innerHTML=rsiHealthBadgeInner();
  if(!fromSummary&&typeof renderWorkspaceAdminBadges==='function')renderWorkspaceAdminBadges({summaryOnly:true});
}

function rsiHealthStateBadge(data){
  if(!data?.ready||!RSI_HEALTH_STATES[data.status])return '';
  const [label,tone]=RSI_HEALTH_STATES[data.status];
  return `<span class="rh-state ${tone}"><span class="rh-sr">지금 상태 </span>${escape(label)}</span>`;
}
function rsiHealthFresh(data){
  if(!data?.receivedAt)return '';
  const stale=rsiHealthStale(data),failed=rsiHealth.readFailed;
  return `<span class="rh-fresh${stale||failed?' is-stale':''}">${escape(rsiHealthAgo(data.receivedAt))} 받음${failed?', 다시 읽지 못했어요':''}</span>`;
}
function rsiHealthHeadSlot(){const data=rsiHealth.data;return `${rsiHealthStateBadge(data)}${rsiHealthFresh(data)}`;}

function rsiHealthBanner(data){
  const reason=data.pauseReason?`<p class="rh-banner-reason">이유: ${escape(data.pauseReason)}</p>`:'';
  // 멈춤 파일을 손으로 지우라고 하지 않는다. 그 파일에는 되돌리기 기록 맞추기 대기가 들어 있을 수 있어, 솔리오의 「다시 켜기」가 살펴보고 지운다.
  if(data.status==='멈춤')return `<div class="rh-banner is-paused" role="status"><p><b>무인 개선을 잠시 멈췄어요.</b> 확인하신 뒤 PC의 솔리오 「시스템 건강」에서 「다시 켜기」를 눌러 주세요.</p>${reason}</div>`;
  if(data.status==='꺼둠')return `<div class="rh-banner is-off" role="status"><p><b>무인 개선이 꺼져 있어요.</b> 다시 켜려면 PC의 솔리오 「시스템 건강」에서 「다시 켜기」를 눌러 주세요.</p>${reason}</div>`;
  if(data.status==='주의'&&data.pauseReason)return `<p class="rh-note">살펴볼 것: ${escape(data.pauseReason)}</p>`;
  return '';
}

function rsiHealthDecision(item,data){
  const id=item.id,busy=rsiHealth.busy.has(id),current=item.decision?.status||'';
  if(!data.canDecide)return '<p class="rh-locked">지금은 고를 수 없어요. 새로고침해 주세요.</p>';
  const draft=rsiHealth.drafts.get(id);
  const buttons=RSI_HEALTH_STATUSES.map(status=>`<button type="button" data-rh-action="decide" data-rh-id="${escape(id)}" data-rh-status="${escape(status)}" data-rh-key="status:${escape(id)}:${escape(status)}" aria-pressed="${current===status}" ${busy?'disabled':''}>${escape(status)}</button>`).join('');
  const group=`<div class="segmented rh-status" role="group" aria-label="${escape(item.title)} 판단">${buttons}</div>`;
  const input=(value)=>`<label class="rh-sr" for="rh-note-${escape(id)}">한 줄 메모</label><input id="rh-note-${escape(id)}" name="note" maxlength="300" autocomplete="off" data-rh-key="note-input:${escape(id)}" data-rh-draft="${escape(id)}" value="${escape(value)}" placeholder="한 줄 메모, 비워 둬도 돼요" ${busy?'disabled':''}>`;
  // 판단 전 카드: 메모를 먼저 쓰고 단추를 누르면 메모가 함께 간다.
  if(!current)return `<div class="rh-decision">${group}<div class="rh-note-inline">${input(draft??'')}</div></div>`;
  const noteOpen=rsiHealth.notes.has(id);
  const note=item.decision?.note?`<p class="rh-saved-note"><span>메모</span> ${escape(item.decision.note)}</p>`:'';
  const editor=noteOpen?`<form class="rh-note-form" data-rh-note-form data-rh-id="${escape(id)}">${input(draft??item.decision?.note??'')}<button type="submit" class="btn small" ${busy?'disabled':''}>메모 저장</button><button type="button" class="btn small quiet" data-rh-action="note-close" data-rh-id="${escape(id)}" data-rh-key="note-close:${escape(id)}">닫기</button></form>`:'';
  const extra=`<div class="rh-decision-extra">${noteOpen?'':`<button type="button" class="btn small quiet" data-rh-action="note-open" data-rh-id="${escape(id)}" data-rh-key="note:${escape(id)}" ${busy?'disabled':''}>${item.decision?.note?'메모 고치기':'메모 남기기'}</button>`}<button type="button" class="btn small quiet" data-rh-action="clear" data-rh-id="${escape(id)}" data-rh-key="clear:${escape(id)}" ${busy?'disabled':''}>판단 되돌리기</button></div>`;
  return `<div class="rh-decision">${group}${extra}${editor}${note}</div>`;
}
function rsiHealthCard(item,data){
  const decided=item.decision?.status||'';
  const facts=[['얻는 것',item.gain],['근거',item.evidence]].filter(([,value])=>value);
  return `<article class="rh-card${decided?' is-decided':''}" data-rh-card-status="${escape(decided)}" aria-labelledby="rh-card-${escape(item.id)}">
    <div class="rh-card-meta">${item.area?`<span class="rh-area">${escape(item.area)}</span>`:''}<span>${escape(RSI_HEALTH_SOURCES[item.source]||'')}</span><span>${escape(rsiHealthDay(item.seenAt))}</span>${decided?`<span class="rh-badge">${escape(decided)}</span>`:''}</div>
    <h3 class="rh-card-title" id="rh-card-${escape(item.id)}">${escape(item.title)}</h3>
    ${facts.length?`<dl class="rh-card-facts">${facts.map(([label,value])=>`<div><dt>${label}</dt><dd>${escape(value)}</dd></div>`).join('')}</dl>`:''}
    <p class="rh-question"><span class="rh-ox" aria-hidden="true">O/X</span><span>${escape(item.question||'이대로 진행할까요?')}</span></p>
    ${rsiHealthDecision(item,data)}
  </article>`;
}
function rsiHealthProposals(data){
  const items=data.proposals||[];
  const counts=Object.fromEntries(RSI_HEALTH_FILTERS.map(([id])=>[id,id==='all'?items.length:id==='undecided'?items.filter(item=>!item.decision).length:items.filter(item=>item.decision?.status===id).length]));
  const shown=rsiHealthFiltered(items);
  // 「전체」와 「판단 전」은 늘 두고, 판단 칸은 고른 제안이 있거나 지금 보고 있을 때만 보인다(수집 자료와 같다).
  const filter=items.length?`<div class="segmented rh-filter" role="group" aria-label="판단으로 걸러 보기">${RSI_HEALTH_FILTERS.filter(([id])=>id==='all'||id==='undecided'||counts[id]||rsiHealth.filter===id).map(([id,label])=>`<button type="button" data-rh-action="filter" data-rh-filter="${escape(id)}" data-rh-key="filter:${escape(id)}" aria-pressed="${rsiHealth.filter===id}">${escape(label)}<span class="rh-filter-count">${counts[id]}</span></button>`).join('')}</div>`:'';
  const empty=!items.length?'지금은 재설계 제안이 없어요. 계기판에 큰 문제가 보이면 여기에 올라와요.'
    :rsiHealth.filter==='undecided'?'지금 고르실 제안이 없어요. 고르신 제안은 승인, 보류, 안 함에서 다시 볼 수 있어요.'
    :'이 판단의 제안은 없어요.';
  const list=shown.length?`<div class="rh-cards">${shown.map(item=>rsiHealthCard(item,data)).join('')}</div>`:`<p class="rh-empty">${empty}</p>`;
  const lead=counts.undecided?`<span class="rh-count-lead">판단 전 ${counts.undecided}건</span>`:'';
  return `<section class="rh-section rh-proposals" aria-labelledby="rh-proposals-title"><div class="rh-section-head"><h2 id="rh-proposals-title">먼저 고르실 재설계 제안</h2>${lead}</div>${filter}${list}</section>`;
}

function rsiHealthTile(tile,metrics){
  const values=metrics?.[tile.group]||{};
  const value=(spec)=>{
    const v=values[spec.key];
    if(!Number.isFinite(v))return {html:'<span class="rh-tile-none">확인 못 함</span>',warn:false};
    return {html:`${escape(rsiHealthNumber(v))}<span class="rh-tile-unit">${escape(spec.unit)}</span>`,warn:spec.warn(v)};
  };
  const main=value(tile.main),sub=value(tile.sub);
  return `<article class="rh-tile" data-rh-tile="${tile.group}">
    <p class="rh-tile-title">${escape(tile.title)}</p>
    <p class="rh-tile-main"><span class="rh-tile-number${main.warn?' is-warn':''}">${main.html}</span><span class="rh-tile-label">${escape(tile.main.label)}</span></p>
    <p class="rh-tile-line">${escape(tile.line)}</p>
    <p class="rh-tile-sub"><span>${escape(tile.sub.label)}</span><b${sub.warn?' class="is-warn"':''}>${sub.html}</b></p>
  </article>`;
}
function rsiHealthMetrics(data){
  const when=data.latestDate?`<span class="rh-section-note">${escape(rsiHealthDay(data.latestDate))} 기준</span>`:'';
  return `<section class="rh-section" aria-labelledby="rh-metrics-title"><div class="rh-section-head"><h2 id="rh-metrics-title">오늘의 자동화 건강</h2>${when}</div><div class="rh-tiles">${RSI_HEALTH_TILES.map(tile=>rsiHealthTile(tile,data.metrics)).join('')}</div></section>`;
}

// 물음: 어느 문서부터 정리하면 좋을까. 가장 많이 쌓인 문서 하나만 강조색, 나머지는 회색, 값은 막대 끝에 바로 쓴다.
function rsiHealthBars(data){
  const rows=(data.candidates||[]).map(item=>({...item,spots:RSI_HEALTH_PARTS.reduce((sum,[key])=>sum+(Number(item[key])||0),0)}))
    .sort((a,b)=>b.spots-a.spots||(a.path<b.path?-1:a.path>b.path?1:0));
  const max=Math.max(1,...rows.map(row=>row.spots));
  const head='<div class="rh-chart-head"><h3 id="rh-bars-title">군살이 쌓인 자동 정리 후보</h3><p class="rh-chart-q">어느 문서부터 정리하면 좋을까요</p></div>';
  if(!rows.length)return `<section class="rh-chart" aria-labelledby="rh-bars-title">${head}<p class="rh-empty">정리할 군살이 없어요. 허용 문서가 깔끔해요.</p></section>`;
  const list=rows.map((row,i)=>{
    const slash=row.path.lastIndexOf('/'),name=row.path.slice(slash+1),dir=slash>0?row.path.slice(0,slash+1):'';
    const parts=RSI_HEALTH_PARTS.filter(([key])=>Number(row[key])>0).map(([key,label])=>`${label} ${Number(row[key])}`).join(', ');
    const width=row.spots>0?Math.max(1,Math.round(row.spots/max*1000)/10):0,top=i===0&&row.spots>0?' is-top':'';
    return `<li class="rh-bar-row"><p class="rh-bar-label"><span class="rh-bar-name" title="${escape(row.path)}"><span class="rh-bar-dir">${escape(dir)}</span>${escape(name)}</span>${rsiHealthSr(`${row.spots}곳`)}${parts?`<span class="rh-bar-parts">${escape(parts)}</span>`:''}</p>
      <div class="rh-bar-track"><svg class="rh-bar-svg" width="100%" height="16" aria-hidden="true" focusable="false"><rect class="rh-bar-fill${top}" x="0" y="2" width="${width}%" height="12" rx="2"/><text class="rh-bar-value${top}" x="${width}%" dx="8" y="13">${row.spots}곳</text></svg></div></li>`;
  }).join('');
  return `<section class="rh-chart" aria-labelledby="rh-bars-title">${head}<ol class="rh-bars">${list}</ol></section>`;
}

const RSI_HEALTH_DAY_MS=86400000;
function rsiHealthDayMs(value){return /^\d{4}-\d{2}-\d{2}$/.test(String(value??''))?Date.parse(`${value}T00:00:00Z`):NaN;}
// 최근 14일은 달력으로 센다. 기준일(받은 판의 기준날, 없으면 마지막 측정일)과 그 앞 13일 안의 측정값만 남긴다.
// 빠진 날이 있어도 14일 밖의 옛 값을 끌어와 비교하지 않는다.
function rsiHealthTrendPoints(data){
  const valid=(data.trend||[]).filter(item=>Number.isFinite(item.staleSpots)&&Number.isFinite(rsiHealthDayMs(item.date)));
  const latest=rsiHealthDayMs(data.latestDate),anchorMs=Number.isFinite(latest)?latest:rsiHealthDayMs(valid.at(-1)?.date);
  if(!Number.isFinite(anchorMs))return [];
  return valid.filter(item=>{const ms=rsiHealthDayMs(item.date);return ms>=anchorMs-13*RSI_HEALTH_DAY_MS&&ms<=anchorMs;});
}
// 물음: 낡은 곳이 줄고 있나. 선 하나, 마지막 점에만 점과 값, 처음 값은 회색 글. 세로는 px, 가로는 퍼센트라 폭이 바뀌어도 글자가 그대로다.
function rsiHealthTrend(data){
  const points=rsiHealthTrendPoints(data);
  const head='<div class="rh-chart-head"><h3 id="rh-trend-title">최근 14일 추이</h3><p class="rh-chart-q">낡은 곳이 줄고 있나요</p></div>';
  if(points.length<2)return `<section class="rh-chart" aria-labelledby="rh-trend-title">${head}<p class="rh-empty">이틀 넘게 모이면 추이를 그려요.</p></section>`;
  const first=points[0],last=points.at(-1),diff=last.staleSpots-first.staleSpots;
  const since=escape(rsiHealthDay(first.date));
  const answer=diff<0?`${since}보다 <b class="is-good">${escape(rsiHealthNumber(-diff))}곳 줄었어요</b>`:diff>0?`${since}보다 <b class="is-warn">${escape(rsiHealthNumber(diff))}곳 늘었어요</b>`:`${since}과 <b>같아요</b>`;
  const values=points.map(item=>item.staleSpots),lo=Math.min(...values),hi=Math.max(...values);
  const H=176,top=26,bottom=44,span=hi===lo?1:hi-lo;
  const y=v=>hi===lo?Math.round((top+(H-bottom))/2*10)/10:Math.round((top+(hi-v)/span*(H-top-bottom))*10)/10;
  // 가로 자리는 순번이 아니라 실제 날짜 차이로 잡는다. 빠진 날이 있으면 그만큼 벌어져 보인다(1.5%에서 98.5% 사이).
  const firstMs=rsiHealthDayMs(first.date),spanMs=Math.max(RSI_HEALTH_DAY_MS,rsiHealthDayMs(last.date)-firstMs);
  const xs=points.map(item=>Math.round((1.5+(rsiHealthDayMs(item.date)-firstMs)/spanMs*97)*100)/100);
  const x=i=>xs[i];
  const lines=points.slice(1).map((item,i)=>`<line class="rh-trend-line" x1="${x(i)}%" y1="${y(points[i].staleSpots)}" x2="${x(i+1)}%" y2="${y(item.staleSpots)}"/>`).join('');
  const lx=x(points.length-1),ly=y(last.staleSpots),fy=y(first.staleSpots),ny=y(points[1].staleSpots);
  // 마지막 값은 점 오른쪽의 비워 둔 자리에, 처음 값은 선이 지나가지 않는 쪽(선이 오르면 아래, 아니면 위)에 쓴다. 선과 글이 겹치지 않는다.
  const firstY=ny<fy?fy+18:fy-10;
  const label=`낡은 곳 추이, ${rsiHealthDay(first.date)} ${first.staleSpots}곳에서 ${rsiHealthDay(last.date)} ${last.staleSpots}곳`;
  const svg=`<svg class="rh-trend-svg" width="100%" height="${H}" role="img" aria-label="${escape(label)}" focusable="false">
    ${lines}
    <text class="rh-trend-value" x="${x(0)}%" y="${firstY}" text-anchor="start">${first.staleSpots}곳</text>
    <circle class="rh-trend-dot" cx="${lx}%" cy="${ly}" r="3.5"/>
    <text class="rh-trend-value is-last" x="${lx}%" dx="8" y="${Math.round((ly+4.5)*10)/10}" text-anchor="start">${last.staleSpots}곳</text>
    <text class="rh-trend-date" x="0" y="${H-4}" text-anchor="start">${escape(rsiHealthDay(first.date))}</text>
    <text class="rh-trend-date" x="100%" y="${H-4}" text-anchor="end">${escape(rsiHealthDay(last.date))}</text>
  </svg>`;
  return `<section class="rh-chart" aria-labelledby="rh-trend-title">${head}<p class="rh-trend-answer">${answer}</p><div class="rh-trend-box">${svg}</div></section>`;
}

function rsiHealthRuns(data){
  const runs=data.runs||[],lessons=data.lessons||[];
  const head='<div class="rh-section-head"><h2 id="rh-runs-title">최근 무인 실행 이력</h2></div>';
  if(!runs.length&&!lessons.length)return `<section class="rh-section" aria-labelledby="rh-runs-title">${head}<p class="rh-empty">아직 무인 실행 기록이 없어요. 수요일과 일요일 새벽에 돌아요.</p></section>`;
  const files=list=>list?.length?list.map(path=>`<span class="rh-run-file" title="${escape(path)}">${escape(path.slice(path.lastIndexOf('/')+1))}</span>`).join(''):'<span class="rh-run-none">대상 없음</span>';
  const rows=runs.map(run=>{
    const [label,tone]=RSI_HEALTH_RUN_STATES[run.state]||[run.state,''];
    const commit=run.commit?`<code>${escape(run.commit)}</code>`:'<span class="rh-run-none">없음</span>';
    // 넓은 화면은 날짜 칸과 커밋 칸만, 560px 아래는 이 줄만 보인다(CSS). 숨긴 쪽은 화면 읽기에서도 빠지니 어느 폭에서나 한 번씩 읽힌다.
    const meta=`<span class="rh-run-mobile-meta">${escape(rsiHealthDay(run.date))}${run.commit?` <code>${escape(run.commit)}</code>`:''}</span>`;
    return `<tr><td class="rh-run-date">${escape(rsiHealthDay(run.date))}</td><td class="rh-run-files">${files(run.files)}</td><td class="rh-run-state-cell"><span class="rh-run-state ${tone}">${escape(label)}</span></td><td class="rh-run-commit">${commit}</td><td class="rh-run-body">${meta}<span class="rh-run-summary">${escape(run.summary||'요약이 없어요.')}</span>${run.lesson?`<span class="rh-run-lesson">교훈: ${escape(run.lesson)}</span>`:''}</td></tr>`;
  }).join('');
  const table=runs.length?`<div class="rh-runs-wrap"><table class="rh-runs"><thead><tr><th scope="col">날짜</th><th scope="col">대상 파일</th><th scope="col">결과</th><th scope="col">커밋</th><th scope="col">요약과 교훈</th></tr></thead><tbody>${rows}</tbody></table></div>`:'';
  const lessonList=lessons.length?`<div class="rh-lessons"><h3>되돌림에서 배운 것</h3><ul>${lessons.slice().reverse().map(item=>`<li><span class="rh-lesson-date">${escape(rsiHealthDay(item.date))}</span><span class="rh-lesson-reason">${escape(item.reason)}</span>${item.files?.length?`<span class="rh-lesson-files">${escape(item.files.join(', '))}</span>`:''}${item.commit?`<code>${escape(item.commit)}</code>`:''}</li>`).join('')}</ul></div>`:'';
  return `<section class="rh-section" aria-labelledby="rh-runs-title">${head}${table}${lessonList}</section>`;
}

// 맨 아래 조용한 카드: PC 동기화 도구가 판을 올릴 때만 쓰는 업로드 전용 토큰. 보기와 판단은 이 화면의 로그인으로만 한다.
// 교체와 폐기는 PC 업로드를 바로 멈추므로 한 번 더 묻는다. 발급한 토큰은 닫을 때까지 한 번만 보인다.
function rsiHealthTokenCard(data){
  const info=data?.uploadToken&&typeof data.uploadToken==='object'?data.uploadToken:{configured:false};
  const busy=rsiHealth.busy.has(RSI_HEALTH_TOKEN_KEY),off=busy?' disabled':'';
  const issued=rsiHealthIssued();
  const until=rsiHealthFullDay(info.expiresAt);
  const status=info.configured?`발급됨${until?` (만료 ${until})`:''}`:'아직 발급되지 않았어요';
  const btn=(label,action,key,extra='',quiet=false)=>`<button type="button" class="btn small${quiet?' quiet':''}" data-rh-action="${action}" data-rh-key="${key}"${extra}${off}>${escape(label)}</button>`;
  let actions='';
  if(issued)actions='';
  else if(rsiHealth.tokenConfirm==='rotate'&&info.configured)actions=`<p class="rh-token-warn">교체하면 지금 PC에 저장한 토큰은 바로 못 써요. 새 토큰을 PC에 다시 저장해 주세요.</p><div class="rh-token-actions">${btn('새 토큰으로 교체','token-issue','token-confirm')}${btn('취소','token-cancel','token-cancel','',true)}</div>`;
  else if(rsiHealth.tokenConfirm==='revoke'&&info.configured)actions=`<p class="rh-token-warn">폐기하면 PC가 시스템 건강을 더 올리지 못해요.</p><div class="rh-token-actions">${btn('토큰 폐기','token-revoke','token-confirm')}${btn('취소','token-cancel','token-cancel','',true)}</div>`;
  else if(info.configured)actions=`<div class="rh-token-actions">${btn('새 토큰으로 교체','token-ask','token-rotate',' data-rh-confirm="rotate"')}${btn('토큰 폐기','token-ask','token-revoke',' data-rh-confirm="revoke"',true)}</div>`;
  else actions=`<div class="rh-token-actions">${btn('업로드 토큰 발급','token-issue','token-issue')}</div>`;
  const box=issued?`<div class="rh-token-issued"><p class="rh-token-issued-title">새 업로드 토큰</p><code class="rh-token-value" tabindex="0" data-rh-key="token-value" aria-label="새 업로드 토큰">${escape(issued.token)}</code><p class="rh-token-guide">PC에서 <code>${escape(RSI_HEALTH_TOKEN_SAVE)}</code>을 실행하고 붙여 넣어 주세요. 닫으면 다시 볼 수 없어요.</p><div class="rh-token-actions">${btn('토큰 복사','token-copy','token-copy')}${btn('닫기','token-close','token-close','',true)}</div></div>`:'';
  return `<section class="rh-section rh-token" aria-labelledby="rh-token-title"><div class="rh-section-head"><h2 id="rh-token-title">PC 연결 토큰</h2><span class="rh-token-status${info.configured?' is-on':''}">${escape(status)}</span></div><p class="rh-token-desc">PC가 시스템 건강을 올릴 때만 쓰는 열쇠예요. 보기와 판단은 이 화면의 로그인으로만 할 수 있어요.</p>${box}${actions}</section>`;
}

function rsiHealthBody(){
  const data=rsiHealth.data;
  if(!data){
    if(rsiHealth.error)return `<div class="rh-state-box is-error" role="alert"><p>${escape(rsiHealth.error)}</p><button type="button" class="btn small" data-rh-action="refresh" data-rh-key="refresh-body">다시 불러오기</button></div>`;
    return '<div class="rh-state-box" role="status"><p>시스템 건강을 불러오고 있어요.</p></div>';
  }
  const error=rsiHealth.error?`<div class="rh-inline-error" role="alert">${escape(rsiHealth.error)}</div>`:'';
  // 첫 판은 토큰이 있어야 올라오므로 판이 없어도 토큰 카드를 보인다.
  if(!data.ready)return `${error}<div class="rh-state-box"><p><b>아직 받은 판이 없어요.</b></p><p>PC가 매일 새벽 3시 40분에 자동화 건강을 재고 여기에 올려요. 아래에서 PC 연결 토큰을 먼저 발급해 주세요.</p></div>${rsiHealthTokenCard(data)}`;
  const stale=rsiHealthStale(data)?'<p class="rh-stale-note">36시간 넘게 새 판이 오지 않았어요. PC의 예약 작업이 도는지 확인해 주세요.</p>':'';
  const failed=rsiHealth.readFailed?'<p class="rh-stale-note">화면이 자료를 다시 읽지 못하고 있어요. 잠시 뒤 다시 읽을게요.</p>':'';
  return `${error}${rsiHealthBanner(data)}${failed||stale}${rsiHealthProposals(data)}${rsiHealthMetrics(data)}<section class="rh-section rh-charts" aria-label="군살과 추이">${rsiHealthBars(data)}${rsiHealthTrend(data)}</section>${rsiHealthRuns(data)}${rsiHealthTokenCard(data)}`;
}

function rsiHealthPage(){
  rsiHealthIdentity();
  if(!rsiHealthAllowed())return '';
  if(!rsiHealth.data&&!rsiHealth.loading&&!rsiHealth.queued&&!rsiHealth.error){rsiHealth.queued=true;queueMicrotask(()=>{rsiHealth.queued=false;void rsiHealthLoad();});}
  // 다른 화면에 있다가 돌아오면 1분이 지난 판은 조용히 다시 읽는다. 메모를 쓰는 중이면 기다린다.
  else if(rsiHealth.data&&!rsiHealth.loading&&!rsiHealth.queued&&!rsiHealth.busy.size&&!rsiHealthNotesOpen()&&Date.now()-Math.max(rsiHealth.loadedAt,rsiHealth.triedAt)>=RSI_HEALTH_REFRESH_MS){rsiHealth.queued=true;queueMicrotask(()=>{rsiHealth.queued=false;void rsiHealthLoad({quiet:true});});}
  const body=rsiHealthBody();rsiHealth.painted=body;
  return `<section class="rsi-health" aria-labelledby="rsi-health-title" data-rh-root>
    <header class="rh-head">
      <div class="rh-head-copy">
        <p class="rh-eyebrow">무인 자기 개선</p>
        <h1 id="rsi-health-title">시스템 건강</h1>
        <p class="rh-desc">PC가 매일 새벽 잰 자동화 건강이에요. 고르실 제안을 맨 위에 두었어요. 「안 함」으로 고르신 제안은 다음 무인 실행이 다시 내지 않아요.</p>
      </div>
      <div class="rh-head-actions"><span class="rh-head-slot" data-rh-head>${rsiHealthHeadSlot()}</span><button type="button" class="btn small quiet" data-rh-action="refresh" data-rh-key="refresh" ${rsiHealth.loading?'disabled':''}>${icon('refresh')}새로고침</button></div>
    </header>
    <div data-rh-body>${body}</div>
  </section>`;
}

function rsiHealthViewActive(){return typeof state!=='undefined'&&(state.tab==='rsi'||(state.tab==='ops-health'&&typeof opsResearchState!=='undefined'&&opsResearchState.opsSection==='rsi'));}
function rsiHealthPaint(){
  rsiHealthPaintBadges();
  const root=document.querySelector('[data-rh-root]');
  if(!root||!rsiHealthViewActive()){rsiHealth.painted='';return;}
  const active=document.activeElement,activeKey=root.contains(active)?active?.dataset?.rhKey:'';
  const body=root.querySelector('[data-rh-body]'),head=root.querySelector('[data-rh-head]'),refresh=root.querySelector('.rh-head-actions [data-rh-action="refresh"]');
  const html=rsiHealthBody();
  if(body&&(html!==rsiHealth.painted||!body.innerHTML)){body.innerHTML=html;rsiHealth.painted=html;}
  if(head)head.innerHTML=rsiHealthHeadSlot();
  if(refresh)refresh.disabled=rsiHealth.loading;
  const want=rsiHealth.focus||activeKey;rsiHealth.focus='';
  if(want){
    const next=root.querySelector(`[data-rh-key="${CSS.escape(want)}"]`);
    if(next&&!next.disabled)next.focus({preventScroll:true});
    else if(next&&next.disabled)rsiHealth.focus=want;
  }
}

document.addEventListener('click',event=>{
  const button=event.target.closest?.('[data-rh-action]');
  if(!button||button.disabled||!rsiHealthAllowed())return;
  const action=button.dataset.rhAction;
  if(action==='refresh'){rsiHealth.focus=button.dataset.rhKey||'refresh';void rsiHealthLoad();return;}
  if(action==='token-issue'){void rsiHealthTokenRequest('issue');return;}
  if(action==='token-revoke'){void rsiHealthTokenRequest('revoke');return;}
  if(action==='token-ask'){rsiHealth.tokenConfirm=button.dataset.rhConfirm==='revoke'?'revoke':'rotate';rsiHealth.focus='token-confirm';rsiHealthPaint();return;}
  if(action==='token-cancel'){rsiHealth.focus=rsiHealth.tokenConfirm==='revoke'?'token-revoke':'token-rotate';rsiHealth.tokenConfirm='';rsiHealthPaint();return;}
  if(action==='token-copy'){void rsiHealthTokenCopy();return;}
  if(action==='token-close'){rsiHealth.issuedToken=null;rsiHealth.focus=rsiHealth.data?.uploadToken?.configured?'token-rotate':'token-issue';rsiHealthPaint();return;}
  if(action==='filter'){
    rsiHealth.filter=RSI_HEALTH_FILTERS.some(([id])=>id===button.dataset.rhFilter)?button.dataset.rhFilter:'undecided';
    rsiHealth.justDecided=new Set();rsiHealth.focus=`filter:${rsiHealth.filter}`;rsiHealthPaint();return;
  }
  const item=rsiHealth.data?.proposals?.find(row=>row.id===button.dataset.rhId);
  if(!item)return;
  if(action==='decide'&&RSI_HEALTH_STATUSES.includes(button.dataset.rhStatus)){
    if(item.decision?.status===button.dataset.rhStatus)return;
    // 쓰던 초안이 있으면 그 글을 보낸다. 칸을 모두 지운 빈 초안도 「메모 없음」으로 보낸다(예전 메모로 되돌아가지 않게).
    const hasDraft=rsiHealth.drafts.has(item.id);
    const rawDraft=hasDraft?rsiHealth.drafts.get(item.id):undefined;
    const nextNote=hasDraft?rawDraft.trim():(item.decision?.note||undefined);
    void rsiHealthDecide(item,button.dataset.rhStatus,nextNote);return;
  }
  if(action==='clear'){void rsiHealthDecide(item,'');return;}
  if(action==='note-open'){rsiHealth.notes.add(item.id);rsiHealth.focus=`note-input:${item.id}`;rsiHealthPaint();return;}
  if(action==='note-close'){rsiHealth.notes.delete(item.id);rsiHealth.drafts.delete(item.id);rsiHealth.focus=`note:${item.id}`;rsiHealthPaint();}
});
document.addEventListener('submit',event=>{
  const form=event.target.closest?.('[data-rh-note-form]');
  if(!form||!rsiHealthAllowed())return;
  event.preventDefault();
  const item=rsiHealth.data?.proposals?.find(row=>row.id===form.dataset.rhId);
  if(!item?.decision)return;
  const note=String(new FormData(form).get('note')||'').trim().slice(0,300);
  rsiHealth.drafts.set(item.id,note);
  // 메모 저장은 상태를 보내지 않는다. 다른 화면이 그사이 바꾼 상태를 이 화면의 옛 상태로 덮지 않게.
  // 이 화면이 본 메모 시각은 함께 보낸다(rsiHealthDecide). 다른 화면이 그사이 고친 메모를 덮지 않게.
  void rsiHealthDecide(item,null,note,{noteOnly:true});
});
document.addEventListener('input',event=>{
  const input=event.target;
  if(!input?.dataset?.rhDraft||!rsiHealthAllowed())return;
  rsiHealth.drafts.set(input.dataset.rhDraft,String(input.value||'').slice(0,300));
});
// 화면이 보이는 동안 1분마다 조용히 다시 읽는다. 메모를 쓰는 중이면 쉰다.
setInterval(()=>{
  if(document.visibilityState==='visible'&&rsiHealthViewActive()&&rsiHealthAllowed()&&!rsiHealth.loading&&!rsiHealth.busy.size&&!rsiHealthNotesOpen()&&Date.now()-Math.max(rsiHealth.loadedAt,rsiHealth.triedAt)>=RSI_HEALTH_REFRESH_MS)void rsiHealthLoad({quiet:true});
},15000);
