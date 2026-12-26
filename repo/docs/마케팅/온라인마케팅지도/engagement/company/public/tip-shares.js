'use strict';
// 공유한 게시물(2026-11-16 · 2026-12-01 직접 공유 추가): 관리자가 인스타그램 · 유튜브 링크를 직접 공유하고,
// PC가 내려받아 판단(시안 · 기록 · 기각)한 결과와 나온 시안을 보고 「적용해」 · 「버림」으로 고른다.
// 자료는 /api/tip-shares 한 벌이고, 고른 것과 공유한 링크는 PC가 장부와 주고받는다.
const tipShares={
  userId:null,gen:0,data:null,loading:false,queued:false,error:'',
  busy:new Set(),intakeBusy:new Set(),intakeRetryBusy:new Set(),submitting:false,
  loadedAt:0,request:0,badgeOrder:0,filter:'all',open:new Set(),openCards:new Set(),
  focus:'',painted:'',intakePainted:'',triedAt:0,readFailed:false,
  draft:{url:'',memo:'',memoOpen:false},draftSeq:0,
  intakeError:'',intakeFieldError:false,intakeNote:'',
  composing:false,savedSel:null,
  intakeChain:Promise.resolve(),
  historyOpen:false,cancelFocusId:'',focusing:false,
};
// 화면이 보이는 동안 이만큼 지나면 조용히 다시 읽는다. 열린 링크 접수가 있으면 20초, 없으면 60초 간격.
const TIP_REFRESH_MS=60000;
const TIP_INTAKE_REFRESH_MS=20000;
// 어긋남 글은 이만큼 지나면 내린다.
const TIP_CONFLICT_SHOW_MS=3*24*3600000;
// 「판단 중」(아직 판단 전인 줄)은 그런 줄이 있을 때만 보인다. 그래야 판단별 수를 더하면 전체와 맞는다.
const TIP_FILTERS=[['all','전체'],['시안','시안'],['기록','기록'],['기각','기각'],['판단 중','판단 중']];
const TIP_STAGE_LABEL={'판단 전':'판단 중','시안 차례':'시안 만들 예정','시안 만드는 중':'시안 만드는 중','시안 나옴':'고르실 차례','적용 중':'적용 중','적용함':'적용함','보류':'보류','버림':'버림'};
const TIP_STALE_MS=30*60000;

function tipSharesIdentity(){
  const id=state.user?.id||null;
  if(tipShares.userId===id)return;
  Object.assign(tipShares,{
    userId:id,gen:tipShares.gen+1,data:null,loading:false,queued:false,error:'',
    submitting:false,loadedAt:0,badgeOrder:0,filter:'all',focus:'',painted:'',intakePainted:'',
    triedAt:0,readFailed:false,
    draft:{url:'',memo:'',memoOpen:false},draftSeq:tipShares.draftSeq+1,
    intakeError:'',intakeFieldError:false,intakeNote:'',composing:false,savedSel:null,
    intakeChain:Promise.resolve(),
    historyOpen:false,cancelFocusId:'',focusing:false,
  });
  tipShares.busy=new Set();tipShares.intakeBusy=new Set();tipShares.intakeRetryBusy=new Set();tipShares.open=new Set();tipShares.openCards=new Set();tipShares.request++;
}
function tipSharesAllowed(){return Boolean(state.user)&&isAdmin()&&!(typeof isDemoMode==='function'&&isDemoMode());}
function tipCanShare(data){
  if(!data)return true;
  if(typeof data.canShare==='boolean')return data.canShare;
  return data.ready?Boolean(data.canDecide):true;
}
function tipRefreshMs(){return (tipShares.data?.intakes?.length||0)>0?TIP_INTAKE_REFRESH_MS:TIP_REFRESH_MS;}
function tipSafeUrl(value){try{const url=new URL(String(value||''));return ['http:','https:'].includes(url.protocol)?url.href:'';}catch{return '';}}
function tipLink(href,label,className='',key=''){
  const url=tipSafeUrl(href);
  if(!url)return '';
  return `<a class="ts-link ${className}" href="${escape(url)}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer"${key?` data-tip-key="${escape(key)}"`:''}>${escape(label)}${icon('external')}</a>`;
}
function tipIntakeLabel(href){
  const url=tipSafeUrl(href);
  if(!url)return String(href||'');
  try{
    const parsed=new URL(url);
    const host=parsed.hostname.replace(/^www\./,'');
    const tail=(parsed.pathname+parsed.search).replace(/\/$/,'');
    const short=host+(tail||'/');
    return short.length>64?short.slice(0,63)+'…':short;
  }catch{return url;}
}
// 장부 공유일(「2026-11-16 10:12」, 이미 한국 시각)과 서버 시각(ISO, UTC)을 모두 한국 날짜로.
function tipDate(value){
  const text=String(value||'');
  if(/T\d\d:\d\d/.test(text)){
    const ms=Date.parse(text);if(!Number.isFinite(ms))return '';
    const parts=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric'}).formatToParts(new Date(ms));
    return `${parts.find(p=>p.type==='month')?.value}월 ${parts.find(p=>p.type==='day')?.value}일`;
  }
  const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(text);
  return m?`${Number(m[2])}월 ${Number(m[3])}일`:'';
}
function tipTime(iso){
  const ms=Date.parse(iso||'');if(!Number.isFinite(ms))return '';
  const parts=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'numeric',minute:'2-digit'}).formatToParts(new Date(ms));
  const get=type=>parts.find(part=>part.type===type)?.value||'';
  return `${get('month')}월 ${get('day')}일 ${get('dayPeriod')} ${get('hour')}:${get('minute')}`.replace(/\s+/g,' ').trim();
}
function tipAgo(iso){
  const ms=Date.now()-Date.parse(iso||'');if(!Number.isFinite(ms))return '';
  const minutes=Math.max(0,Math.round(ms/60000));
  if(minutes<1)return '방금';
  if(minutes<60)return `${minutes}분 전`;
  const hours=Math.round(minutes/60);
  return hours<48?`${hours}시간 전`:`${Math.round(hours/24)}일 전`;
}
function tipStale(data){return Boolean(data?.receivedAt)&&Date.now()-Date.parse(data.receivedAt)>TIP_STALE_MS;}
function tipRowKey(row){return `${row.row}`;}
function tipVerdictOf(row){return row.verdict||'판단 중';}
// 고른 뒤의 글: 「적용하기로 정했어요」 · 「버리기로 정했어요」.
function tipChoiceLabel(to){return to==='적용 중'?'적용하기로':'버리기로';}
function tipCountMark(count,label){return `<span aria-hidden="true">${count}</span><span class="ts-sr">${escape(label)} ${count}개</span>`;}

async function tipSharesLoad({quiet=false}={}){
  tipSharesIdentity();
  if(!tipSharesAllowed())return;
  // PC 앱 창 밖에서 다시 확인이 미뤄진 동안 조용한 읽기(메뉴 배지 · 주기 · 내 차례)는 쉰다 — 읽어도 서버에 묻기 전에 막혀 「못 불러옴」이 되고,
  // 시도 시각이 올라가 창에 돌아와도 한동안 다시 읽지 않는다(11-30, 검수 ws-turn-away F1). 시도 시각을 건드리지 않으니 돌아오면 바로 읽는다.
  if(quiet&&typeof synkCompanyReadsWaitForFocus==='function'&&synkCompanyReadsWaitForFocus())return;
  const request=++tipShares.request,user=tipShares.userId,order=typeof workspaceReadStamp==='function'?workspaceReadStamp():0;
  tipShares.loading=true;tipShares.triedAt=Date.now();if(!quiet)tipShares.error='';
  tipSharesPaint();
  try{
    const data=await api('/api/tip-shares');
    if(request!==tipShares.request||user!==tipShares.userId)return;
    tipShares.data=data;tipShares.error='';tipShares.loadedAt=Date.now();tipShares.badgeOrder=order;tipShares.readFailed=false;
  }catch(error){
    if(request!==tipShares.request||user!==tipShares.userId)return;
    // 조용한 읽기(서랍의 수, 주기 읽기)의 실패는 오류로 굳히지 않는다. 받은 것이 없는 채로 이 화면을 보고 있을 때만 오류를 보인다.
    if(!quiet||!tipShares.data&&tipSharesViewActive())tipShares.error=error.message||'공유한 게시물을 불러오지 못했어요.';
    else tipShares.readFailed=true;
  }finally{
    if(request===tipShares.request){tipShares.loading=false;tipSharesPaint();}
  }
}

// 화면 전체 데이터를 교체하는 모든 쓰기(시안 결정 · 되돌리기 · 링크 접수 · 취소)를 하나의 큐로 직렬화한다(GPT TIP-09).
function tipSharesEnqueue(task){
  const next=tipShares.intakeChain.then(task,task);
  tipShares.intakeChain=next.catch(()=>{});
  return next;
}

function tipSharesIntakeErrorInfo(error){
  if(error?.status===404){
    return {message:'서버가 아직 링크 직접 공유를 받지 못하고 있어요. 잠시 뒤 다시 시도해 주세요.',fieldError:false,reload:false};
  }
  if(error?.code==='SYNK_TIP_INVALID'){
    return {message:error.message||'인스타그램이나 유튜브 주소를 넣어 주세요.',fieldError:true,reload:false};
  }
  if(error?.code==='SYNK_TIP_INTAKE_DUPLICATE'){
    return {message:error.message||'이미 공유 대기 중이거나 장부에 올라온 게시물이에요.',fieldError:true,reload:true};
  }
  if(error?.code==='SYNK_TIP_PUSHER'){
    return {message:error.message||'자동화 연결로는 링크를 공유할 수 없어요.',fieldError:false,reload:true};
  }
  const raw=String(error?.message||'');
  if(!error?.status||/failed to fetch|networkerror|load failed|network request failed|abort/i.test(raw)){
    return {message:'연결이 잠시 불안해요. 잠시 뒤 다시 시도해 주세요.',fieldError:false,reload:false};
  }
  return {message:raw||'링크를 보내지 못했어요. 잠시 뒤 다시 시도해 주세요.',fieldError:error.status===400,reload:false};
}

async function tipSharesMutate(path,body,row,nextFocus){
  const key=tipRowKey(row);
  if(tipShares.busy.has(key))return;
  tipShares.busy.add(key);tipSharesPaint();
  const user=tipShares.userId,gen=tipShares.gen;
  return tipSharesEnqueue(async()=>{
    try{
      if(gen!==tipShares.gen||user!==tipShares.userId)return;
      const order=typeof workspaceReadStamp==='function'?workspaceReadStamp():0;
      const data=await api(path,body);
      if(gen!==tipShares.gen||user!==tipShares.userId)return;
      // 진행 중이던 읽기는 이 응답으로 버린다. 그 읽기가 loading을 내리지 못하니 여기서 내린다.
      tipShares.request++;tipShares.loading=false;tipShares.data=data;tipShares.loadedAt=Date.now();tipShares.badgeOrder=order;tipShares.readFailed=false;tipShares.error='';tipShares.focus=nextFocus;
    }catch(error){
      if(gen!==tipShares.gen||user!==tipShares.userId)return;
      notify(error.message||'처리하지 못했어요. 잠시 뒤 다시 해 주세요.');
      if(error.status===409||error.status===404){tipShares.busy.delete(key);await tipSharesLoad({quiet:true});return;}
    }finally{
      if(gen===tipShares.gen){tipShares.busy.delete(key);tipSharesPaint();}
    }
  });
}

async function tipSharesSubmitIntake(form){
  tipSharesIdentity();
  if(tipShares.submitting||!tipSharesAllowed())return;
  if(tipShares.data&&!tipCanShare(tipShares.data))return;
  const root=document.querySelector('[data-tip-root]');
  const urlEl=form?.querySelector?.('[data-tip-input="url"]')||root?.querySelector?.('[data-tip-input="url"]');
  const memoEl=form?.querySelector?.('[data-tip-input="memo"]')||root?.querySelector?.('[data-tip-input="memo"]');
  if(urlEl)tipShares.draft.url=urlEl.value;
  if(memoEl)tipShares.draft.memo=memoEl.value;
  const sentUrl=tipShares.draft.url,sentMemo=tipShares.draft.memo;
  const url=String(sentUrl||'').trim();
  const memo=String(sentMemo||'').trim();
  if(!url){
    tipShares.intakeError='공유할 인스타그램이나 유튜브 링크를 넣어 주세요.';
    tipShares.intakeFieldError=true;
    tipShares.intakeNote='';
    tipShares.focus='intake:url';
    tipSharesPaint();
    return;
  }
  const user=tipShares.userId,gen=tipShares.gen;
  tipShares.submitting=true;tipShares.intakeError='';tipShares.intakeFieldError=false;tipShares.intakeNote='';
  tipSharesPaint();
  return tipSharesEnqueue(async()=>{
    try{
      if(gen!==tipShares.gen||user!==tipShares.userId)return;
      const order=typeof workspaceReadStamp==='function'?workspaceReadStamp():0;
      const payload=memo?{url,memo}:{url};
      const data=await api('/api/tip-shares/intake',payload);
      if(gen!==tipShares.gen||user!==tipShares.userId)return;
      tipShares.request++;tipShares.loading=false;tipShares.data=data;tipShares.loadedAt=Date.now();tipShares.badgeOrder=order;tipShares.readFailed=false;tipShares.error='';
      // 전송한 초안이 그대로일 때만 비워 도중에 바뀐 초안을 지우지 않는다(GPT TIP-11).
      if(tipShares.draft.url===sentUrl&&tipShares.draft.memo===sentMemo){
        tipShares.draft={url:'',memo:'',memoOpen:false};
        tipShares.draftSeq++;
        tipShares.composing=false;
        tipShares.savedSel=null;
        tipSharesApplyDraft(document.querySelector('[data-tip-root]'));
      }
      tipShares.intakeError='';tipShares.intakeFieldError=false;
      tipShares.intakeNote='접수했어요. 잠시 뒤 PC가 내려받아 판단을 시작해요.';
      const coarse=typeof window!=='undefined'&&window.matchMedia?.('(pointer: coarse)')?.matches;
      tipShares.focus=coarse?'':'intake:url';
    }catch(error){
      if(gen!==tipShares.gen||user!==tipShares.userId)return;
      tipShares.intakeNote='';
      const info=tipSharesIntakeErrorInfo(error);
      tipShares.intakeError=info.message;
      tipShares.intakeFieldError=info.fieldError;
      if(info.reload)void tipSharesLoad({quiet:true});
      tipShares.focus='intake:url';
    }finally{
      // 계정 전환 뒤 도착한 앞 계정의 응답이 새 계정의 submitting 상태를 풀지 않게 세대(gen)를 확인한다(GPT GA6).
      if(gen===tipShares.gen){tipShares.submitting=false;tipSharesPaint();}
    }
  });
}

async function tipSharesRetryIntakeDirect(item){
  tipSharesIdentity();
  if(!item?.id||tipShares.submitting||tipShares.intakeRetryBusy.has(item.id)||!tipSharesAllowed())return;
  if(tipShares.data&&!tipCanShare(tipShares.data))return;
  const user=tipShares.userId,gen=tipShares.gen;
  tipShares.intakeRetryBusy.add(item.id);tipSharesPaint();
  return tipSharesEnqueue(async()=>{
    try{
      if(gen!==tipShares.gen||user!==tipShares.userId)return;
      const order=typeof workspaceReadStamp==='function'?workspaceReadStamp():0;
      const payload=item.memo?{url:item.url,memo:item.memo}:{url:item.url};
      const data=await api('/api/tip-shares/intake',payload);
      if(gen!==tipShares.gen||user!==tipShares.userId)return;
      tipShares.request++;tipShares.loading=false;tipShares.data=data;tipShares.loadedAt=Date.now();tipShares.badgeOrder=order;tipShares.readFailed=false;tipShares.error='';
      notify('실패한 링크를 다시 보냈어요. 입력 중인 내용은 그대로 두었어요.');
    }catch(error){
      if(gen!==tipShares.gen||user!==tipShares.userId)return;
      const info=tipSharesIntakeErrorInfo(error);
      notify(info.message);
      if(info.reload)void tipSharesLoad({quiet:true});
    }finally{
      if(gen===tipShares.gen){tipShares.intakeRetryBusy.delete(item.id);tipSharesPaint();}
    }
  });
}

async function tipSharesCancelIntake(id){
  tipSharesIdentity();
  if(!id||tipShares.intakeBusy.has(id)||!tipSharesAllowed())return;
  if(document.activeElement?.dataset?.tipKey===`intake-cancel:${id}`)tipShares.cancelFocusId=id;
  tipShares.intakeBusy.add(id);tipSharesPaint();
  const user=tipShares.userId,gen=tipShares.gen;
  return tipSharesEnqueue(async()=>{
    try{
      if(gen!==tipShares.gen||user!==tipShares.userId)return;
      const order=typeof workspaceReadStamp==='function'?workspaceReadStamp():0;
      const data=await api('/api/tip-shares/intake/cancel',{id});
      if(gen!==tipShares.gen||user!==tipShares.userId)return;
      tipShares.request++;tipShares.loading=false;tipShares.data=data;tipShares.loadedAt=Date.now();tipShares.badgeOrder=order;tipShares.readFailed=false;tipShares.error='';
      // 사용자가 다른 칸(메모 등)으로 이동하지 않고 취소 단추에 남아 있었을 때만 주소 칸으로 초점을 옮긴다(GPT TIP-10).
      if(tipShares.cancelFocusId===id){tipShares.cancelFocusId='';tipShares.focus='intake:url';}
    }catch(error){
      if(gen!==tipShares.gen||user!==tipShares.userId)return;
      if(tipShares.cancelFocusId===id)tipShares.cancelFocusId='';
      notify(error.message||'공유를 취소하지 못했어요. 잠시 뒤 다시 해 주세요.');
      if(error.status===409||error.status===404){tipShares.intakeBusy.delete(id);await tipSharesLoad({quiet:true});return;}
    }finally{
      if(gen===tipShares.gen){tipShares.intakeBusy.delete(id);tipSharesPaint();}
    }
  });
}

async function tipSharesPasteUrl(){
  tipSharesIdentity();
  const root=document.querySelector('[data-tip-root]');
  const clip=typeof navigator!=='undefined'?navigator.clipboard:null;
  if(!clip||typeof clip.readText!=='function'){
    tipShares.intakeError='클립보드를 바로 읽지 못했어요. 입력 칸에 직접 붙여 넣어 주세요.';
    tipShares.intakeFieldError=false;
    tipShares.intakeNote='';
    tipShares.focus='intake:url';
    tipSharesPaint();
    return;
  }
  const gen=tipShares.gen,seq=tipShares.draftSeq,beforeUrl=tipShares.draft.url;
  try{
    const text=String(await clip.readText()||'').trim();
    // 클립보드를 읽는 사이에 사용자가 직접 주소를 입력하거나 계정을 바꿨으면 덮어쓰지 않는다(GPT GA5).
    if(tipShares.gen!==gen||tipShares.draftSeq!==seq||tipShares.draft.url!==beforeUrl)return;
    if(!text){
      tipShares.intakeError='클립보드가 비어 있어요. 인스타그램이나 유튜브에서 링크를 복사해 주세요.';
      tipShares.intakeFieldError=false;
      tipShares.intakeNote='';
    }else{
      tipShares.draft.url=text;
      tipShares.draftSeq++;
      tipShares.intakeError='';
      tipShares.intakeFieldError=false;
      tipShares.intakeNote='';
      tipShares.savedSel={field:'url',start:text.length,end:text.length};
      tipSharesApplyDraft(document.querySelector('[data-tip-root]')||root);
    }
  }catch{
    if(tipShares.gen!==gen||tipShares.draftSeq!==seq)return;
    tipShares.intakeError='클립보드 권한을 얻지 못했어요. 입력 칸에 직접 붙여 넣어 주세요.';
    tipShares.intakeFieldError=false;
    tipShares.intakeNote='';
  }
  tipShares.focus='intake:url';
  tipSharesPaint();
}

function tipSharesWaitingCount(){
  tipSharesIdentity();
  if(!tipSharesAllowed())return 0;
  const summary=typeof workspaceAdminBadge==='function'?workspaceAdminBadge('tips'):null;
  const preferDetail=typeof workspaceDetailNewerThanSummary==='function'
    ?workspaceDetailNewerThanSummary(tipShares.data,tipShares.badgeOrder,tipShares.loadedAt)
    :tipShares.loadedAt>=(typeof workspaceAdminSummaryAt==='function'?workspaceAdminSummaryAt():0);
  if(tipShares.data&&preferDetail)return Math.max(0,Number(tipShares.data.waiting)||0);
  if(summary&&Number.isFinite(Number(summary.waiting)))return Math.max(0,Number(summary.waiting));
  return Math.max(0,Number(tipShares.data?.waiting)||0);
}
function tipSharesBadgeEnsure(){
  tipSharesIdentity();
  if(!tipSharesAllowed())return;
  // 받은 것도 시도한 것도 2분보다 오래됐으면 다시 읽는다(처음에는 둘 다 0이라 바로 읽는다). 실패한 뒤에도 2분 뒤 다시 읽는다.
  if(state.tab!=='tips'&&typeof workspaceAdminSummaryActive==='function'&&workspaceAdminSummaryActive('tips'))return;
  const old=Date.now()-Math.max(tipShares.loadedAt,tipShares.triedAt)>2*TIP_REFRESH_MS;
  if(old&&!tipShares.loading&&!tipShares.queued){tipShares.queued=true;queueMicrotask(()=>{tipShares.queued=false;void tipSharesLoad({quiet:true});});}
}
function tipSharesBadge(){
  tipSharesIdentity();
  if(!tipSharesAllowed())return '';
  tipSharesBadgeEnsure();
  return `<span class="ts-drawer-badge" data-tip-badge>${tipBadgeInner(tipSharesWaitingCount())}</span>`;
}
function tipBadgeInner(count){
  return count?`<b class="nav-badge">${tipCountMark(count,'고르실 시안')}</b>`:icon('right');
}
function tipSharesPaintBadges({fromSummary=false}={}){
  const count=tipSharesWaitingCount();
  for(const badge of document.querySelectorAll?.('[data-tip-badge]')||[])badge.innerHTML=tipBadgeInner(count);
  if(!fromSummary&&typeof renderWorkspaceAdminBadges==='function')renderWorkspaceAdminBadges({summaryOnly:true});
}

function tipMemoToggleLabel(){
  if(tipShares.draft.memoOpen)return '메모 닫기';
  return String(tipShares.draft.memo||'').trim()?'메모 보기 (입력됨)':'메모 추가';
}

// 폼은 머리와 본문 사이 고정 자리([data-tip-form])에 두며, tipSharesPaint()에서 DOM을 갈지 않는다.
// 그래서 20초/60초 주기 읽기나 다른 카드 선택이 지나가도 입력 값 · 커서 · 한글 조합 · 모바일 키보드가 날아가지 않는다.
function tipSharesFormMarkup(){
  const locked=Boolean(tipShares.data)&&!tipCanShare(tipShares.data);
  const submitting=tipShares.submitting;
  const memoOpen=Boolean(tipShares.draft.memoOpen);
  const hasErr=Boolean(tipShares.intakeError);
  const fieldErr=hasErr&&Boolean(tipShares.intakeFieldError);
  return `<section class="ts-share" aria-labelledby="ts-share-title" data-tip-share>
    <h2 id="ts-share-title" class="ts-sr">새 링크 공유하기</h2>
    <form class="ts-share-form" data-tip-intake-form novalidate ${locked?'hidden':''}>
      <div class="ts-share-row">
        <label class="ts-sr" for="ts-intake-url">공유할 인스타그램 또는 유튜브 주소</label>
        <input id="ts-intake-url" name="url" type="url" inputmode="url" autocomplete="off" spellcheck="false" class="ts-input" placeholder="인스타그램이나 유튜브 링크를 붙여 넣어 주세요" maxlength="1000" value="${escape(tipShares.draft.url)}" data-tip-input="url" data-tip-key="intake:url" ${fieldErr?'aria-invalid="true" ':''}${hasErr?'aria-describedby="ts-intake-error"':''} ${submitting?'disabled':''}>
        <div class="ts-share-actions">
          <button type="button" class="btn quiet ts-paste-btn" data-tip-action="paste-url" data-tip-key="intake:paste" ${submitting?'disabled':''}>붙여넣기</button>
          <button type="submit" class="btn primary ts-submit-btn" data-tip-key="intake:submit" ${submitting?'disabled':''}>${submitting?'보내는 중':'보내기'}</button>
        </div>
      </div>
      <div class="ts-share-sub">
        <button type="button" class="ts-memo-toggle" data-tip-action="toggle-memo" data-tip-key="intake:memo-toggle" aria-expanded="${memoOpen}" aria-controls="ts-intake-memo-wrap">${tipMemoToggleLabel()}</button>
      </div>
      <div id="ts-intake-memo-wrap" class="ts-memo-wrap" data-tip-memo-wrap ${memoOpen?'':'hidden'}>
        <label class="ts-sr" for="ts-intake-memo">참고 메모</label>
        <input id="ts-intake-memo" name="memo" type="text" autocomplete="off" class="ts-input ts-input-memo" placeholder="어디에 참고할지 짧게 적어 둘 수 있어요 (선택, 200자)" maxlength="200" value="${escape(tipShares.draft.memo)}" data-tip-input="memo" data-tip-key="intake:memo" ${submitting?'disabled':''}>
      </div>
      <p id="ts-intake-error" class="ts-form-error" role="alert" data-tip-form-error ${hasErr?'':'hidden'}>${escape(tipShares.intakeError)}</p>
      <p class="ts-form-note" role="status" data-tip-form-note ${tipShares.intakeNote?'':'hidden'}>${escape(tipShares.intakeNote)}</p>
    </form>
    <p class="ts-locked ts-share-locked" data-tip-share-locked ${locked?'':'hidden'}>이 연결은 장부를 올리는 자동화 연결이라 링크를 공유할 수 없어요.</p>
  </section>`;
}

// 프로그램이 draft를 바꾼 때(제출 성공 비움, 붙여넣기, 다시 보내기)만 입력 칸의 value를 덮는다.
function tipSharesApplyDraft(root){
  if(!root||tipShares.composing)return;
  const urlEl=root.querySelector?.('[data-tip-input="url"]');
  const memoEl=root.querySelector?.('[data-tip-input="memo"]');
  if(urlEl)urlEl.value=tipShares.draft.url;
  if(memoEl)memoEl.value=tipShares.draft.memo;
}

// 주기 읽기 · 제출 상태가 바뀌어도 폼 DOM을 갈지 않고 속성과 안내 글만 고친다.
function tipSharesSyncForm(root){
  if(!root)return;
  const locked=Boolean(tipShares.data)&&!tipCanShare(tipShares.data);
  const submitting=tipShares.submitting;
  const memoOpen=Boolean(tipShares.draft.memoOpen);
  const hasErr=Boolean(tipShares.intakeError);
  const form=root.querySelector?.('[data-tip-intake-form]');
  const lockedEl=root.querySelector?.('[data-tip-share-locked]');
  if(form)form.hidden=locked;
  if(lockedEl)lockedEl.hidden=!locked;
  const urlEl=root.querySelector?.('[data-tip-input="url"]');
  const memoEl=root.querySelector?.('[data-tip-input="memo"]');
  const pasteBtn=root.querySelector?.('[data-tip-action="paste-url"]');
  const submitBtn=root.querySelector?.('[data-tip-key="intake:submit"]');
  const memoToggle=root.querySelector?.('[data-tip-action="toggle-memo"]');
  const memoWrap=root.querySelector?.('[data-tip-memo-wrap]');
  const errEl=root.querySelector?.('[data-tip-form-error]');
  const noteEl=root.querySelector?.('[data-tip-form-note]');
  if(urlEl){
    urlEl.disabled=submitting;
    const fieldErr=hasErr&&Boolean(tipShares.intakeFieldError);
    if(fieldErr)urlEl.setAttribute?.('aria-invalid','true');
    else urlEl.removeAttribute?.('aria-invalid');
    if(hasErr)urlEl.setAttribute?.('aria-describedby','ts-intake-error');
    else urlEl.removeAttribute?.('aria-describedby');
  }
  if(memoEl)memoEl.disabled=submitting;
  if(pasteBtn)pasteBtn.disabled=submitting;
  if(submitBtn){submitBtn.disabled=submitting;const label=submitting?'보내는 중':'보내기';if(submitBtn.textContent!==label)submitBtn.textContent=label;}
  if(memoWrap)memoWrap.hidden=!memoOpen;
  if(memoToggle){memoToggle.setAttribute?.('aria-expanded',String(memoOpen));const tLabel=tipMemoToggleLabel();if(memoToggle.textContent!==tLabel)memoToggle.textContent=tLabel;}
  if(errEl){errEl.hidden=!hasErr;if(errEl.textContent!==tipShares.intakeError)errEl.textContent=tipShares.intakeError;}
  if(noteEl){noteEl.hidden=!tipShares.intakeNote;if(noteEl.textContent!==tipShares.intakeNote)noteEl.textContent=tipShares.intakeNote;}
  for(const btn of root.querySelectorAll?.('[data-tip-action="intake-retry"]')||[])btn.disabled=submitting||tipShares.intakeRetryBusy.has(btn.dataset?.tipIntakeId);
  // 취소 진행 중에는 대기열 DOM을 갈지 않고 취소 단추의 disabled만 제자리에서 바꾼다(GPT TIP-10).
  for(const btn of root.querySelectorAll?.('[data-tip-action="intake-cancel"]')||[])btn.disabled=tipShares.intakeBusy.has(btn.dataset?.tipIntakeId);
}

function tipIntakeItem(item,canShare,stale=false){
  const cancelBtn=canShare?`<button type="button" class="btn small quiet" data-tip-action="intake-cancel" data-tip-intake-id="${escape(item.id)}" data-tip-key="intake-cancel:${escape(item.id)}">취소</button>`:'';
  const status=item.claimed
    ?`<span class="ts-queue-status is-working">${stale?'PC 응답을 기다리고 있어요':'PC가 내려받는 중이에요'}</span>`
    :`<span class="ts-queue-status">${stale?'PC가 켜지면 가져가요':'곧 PC가 가져가요'}</span>${cancelBtn}`;
  return `<li class="ts-queue-item${item.claimed?' is-claimed':''}">
    <div class="ts-queue-main">
      ${tipLink(item.url,tipIntakeLabel(item.url),'ts-queue-link',`intake-link:${item.id}`)}
      ${item.memo?`<p class="ts-queue-memo">${escape(item.memo)}</p>`:''}
    </div>
    <div class="ts-queue-side">${status}</div>
  </li>`;
}

function tipIntakeHistoryItem(item,canShare){
  let badge='';
  if(item.outcome==='added')badge=`<span class="ts-queue-status is-done">장부에 올렸어요${item.row?` (${item.row}행)`:''}</span>`;
  else if(item.outcome==='duplicate')badge=`<span class="ts-queue-status is-dup">이미 있는 게시물이에요${item.row?` (${item.row}행)`:''}</span>`;
  else badge=`<span class="ts-queue-status is-fail">내려받지 못했어요</span>${canShare?`<button type="button" class="btn small quiet" data-tip-action="intake-retry" data-tip-intake-id="${escape(item.id)}" data-tip-key="intake-retry:${escape(item.id)}" ${tipShares.submitting||tipShares.intakeRetryBusy.has(item.id)?'disabled':''}>다시 보내기</button>`:''}`;
  const when=item.settledAt?`<span class="ts-row-when">${escape(tipAgo(item.settledAt))}</span>`:'';
  return `<li class="ts-queue-item is-history is-${escape(item.outcome)}">
    <div class="ts-queue-main">
      ${tipLink(item.url,tipIntakeLabel(item.url),'ts-queue-link',`intake-link:${item.id}`)}
      ${item.memo?`<p class="ts-queue-memo">${escape(item.memo)}</p>`:''}
      ${item.note?`<p class="ts-queue-note">${escape(item.note)}</p>`:''}
    </div>
    <div class="ts-queue-side">${badge}${when}</div>
  </li>`;
}

function tipSharesQueue(){
  const data=tipShares.data;
  if(!data)return '';
  const intakes=Array.isArray(data.intakes)?data.intakes:[];
  const history=Array.isArray(data.intakeHistory)?data.intakeHistory:[];
  if(!intakes.length&&!history.length)return '';
  const stale=tipStale(data);
  const canShare=tipCanShare(data);
  const hasWaiting=Boolean(data.waiting);
  // 미결정 시안 수가 0이어도 아직 PC가 옮기지 않은 시안 선택(row.pending)이 있으면 시안 반영까지 함께 안내한다(GPT GA3).
  const hasPickActivity=hasWaiting||(data.rows||[]).some(row=>row.decidable||row.pending);
  const pcNotice=intakes.length?(tipShares.readFailed?'<p class="ts-stale-note">화면이 장부를 다시 읽지 못하고 있어요. 잠시 뒤 다시 읽을게요.</p>':stale?(hasPickActivity?'<p class="ts-stale-note">PC가 꺼져 있는 것 같아요. 보내신 링크와 고르신 것은 PC가 켜지면 차례대로 처리해요.</p>':'<p class="ts-stale-note">PC가 꺼져 있는 것 같아요. 보내신 링크는 PC가 켜지면 차례대로 내려받아요.</p>'):''):'';
  const failedCount=history.filter(item=>item.outcome==='failed').length;
  // 고를 시안이 있을 때는 최근 24시간 이력을 접어 두되, 사용자가 펼친 상태(historyOpen)와 summary 초점 키를 보존한다(Fable P2-1 · GPT TIP-12 · GA2).
  const historyBlock=history.length?(hasWaiting
    ?`<details class="ts-history-details"${tipShares.historyOpen?' open':''}><summary class="ts-history-summary" data-tip-key="intake-history-summary">최근 처리한 링크 ${history.length}건${failedCount?` (실패 ${failedCount}건)`:''}</summary><ul class="ts-queue-list ts-history-list">${history.map(item=>tipIntakeHistoryItem(item,canShare)).join('')}</ul></details>`
    :`<ul class="ts-queue-list ts-history-list${intakes.length?' has-above':''}">${history.map(item=>tipIntakeHistoryItem(item,canShare)).join('')}</ul>`):'';
  return `<section class="ts-queue" aria-labelledby="ts-queue-title">
    <div class="ts-section-head"><h2 id="ts-queue-title">접수한 링크</h2>${intakes.length?`<span class="ts-section-count">${tipCountMark(intakes.length,'처리 대기 중인 링크')}</span>`:''}</div>
    ${pcNotice}
    ${intakes.length?`<ul class="ts-queue-list">${intakes.map(item=>tipIntakeItem(item,canShare,stale&&!tipShares.readFailed)).join('')}</ul>`:''}
    ${historyBlock}
  </section>`;
}

function tipCard(row,data){
  const busy=tipShares.busy.has(tipRowKey(row)),pending=row.pending,stale=tipStale(data)&&!tipShares.readFailed;
  const draft=row.draft?.url?tipLink(row.draft.url,'시안 보기','ts-draft-link'):row.draft?.text?`<span class="ts-draft-place"><span class="ts-draft-nolink">열어 볼 링크가 없는 시안이에요. 아래 적힌 곳에서 확인해 주세요.</span><span>시안이 있는 곳</span> ${escape(row.draft.text)}</span>`:'';
  const cardKey=`card:${row.row}`,cardOpen=tipShares.openCards.has(cardKey);
  const target=row.target?`<span class="ts-target">${escape(row.target)}</span>`:'';
  let actions;
  if(pending){
    const moving=pending.claimed?(stale?'PC 응답을 기다리고 있어요.':'장부에 옮기는 중이에요.'):(stale?'PC가 켜지면 장부에 옮겨요.':'곧 장부에 옮겨요.');
    actions=`<div class="ts-decided" role="status"><span class="ts-decided-copy">${icon('check')}<span><b>${escape(tipChoiceLabel(pending.to))}</b> 정했어요. ${moving}</span></span>${pending.claimed?'':`<button type="button" class="btn small quiet" data-tip-action="undo" data-tip-row="${row.row}" data-tip-key="undo:${row.row}" ${busy?'disabled':''}>되돌리기</button>`}</div>`;
  }else if(!data.canDecide){
    actions='<p class="ts-locked">이 계정은 장부를 올리는 자동화 계정이라 고를 수 없어요.</p>';
  }else{
    actions=`<div class="ts-card-actions"><button type="button" class="btn primary" data-tip-action="decide" data-tip-to="적용 중" data-tip-row="${row.row}" data-tip-key="apply:${row.row}" ${busy?'disabled':''}>적용해</button><button type="button" class="btn" data-tip-action="decide" data-tip-to="버림" data-tip-row="${row.row}" data-tip-key="drop:${row.row}" ${busy?'disabled':''}>버림</button></div>`;
  }
  return `<article class="ts-card${pending?' is-decided':''}${cardOpen?' is-open':''}" aria-labelledby="ts-card-${row.row}">
    <div class="ts-card-meta">${row.sharedAt?`<time>${escape(tipDate(row.sharedAt))}</time>`:''}${target}</div>
    <h3 class="ts-card-title" id="ts-card-${row.row}">${escape(row.summary||'요약이 없어요.')}</h3>
    ${row.note?`<p class="ts-card-note"><span>가져올 것</span> ${escape(row.note)}</p>`:''}
    <button type="button" class="ts-more" data-tip-action="toggle-card" data-tip-row="${row.row}" data-tip-key="${cardKey}" aria-expanded="${cardOpen}" ${cardOpen?'':'hidden'}>${cardOpen?'접기':'자세히'}</button>
    <div class="ts-card-links">${draft}${tipLink(row.url,'원본','ts-source-link')}</div>
    ${actions}
  </article>`;
}

function tipRowItem(row,stale=false){
  const verdict=row.verdict||'판단 중';
  const verdictClass={시안:'is-draft',기록:'is-note',기각:'is-drop'}[row.verdict]||'is-wait';
  // 고른 줄은 장부가 아직 「시안 나옴」이어도 진행 대신 고른 것을 보인다(「고르실 차례」와 함께 뜨지 않게).
  const showStage=!row.pending&&row.stage&&!['기록','기각','판단 전'].includes(row.stage);
  const stageClass={'시안 나옴':'is-pick','적용 중':'is-doing','적용함':'is-done','보류':'is-hold','버림':'is-gone'}[row.stage]||'';
  const pending=row.pending?`<span class="ts-row-pending">${escape(tipChoiceLabel(row.pending.to))} 정했어요</span><span class="ts-row-when">${row.pending.claimed?(stale?'PC 응답을 기다리고 있어요':'장부에 옮기는 중이에요'):(stale?'PC가 켜지면 장부에 옮겨요':'곧 장부에 옮겨요')}</span>`:'';
  const sameWay=row.decision?.to==='적용 중'?['적용 중','적용함'].includes(row.stage):row.decision?.to==='버림'&&row.stage==='버림';
  const decided=!row.pending&&row.decision&&sameWay?`<span class="ts-row-when">${escape(tipDate(row.decision.requestedAt))}에 ${escape(tipChoiceLabel(row.decision.to))} 정했어요</span>`:'';
  const conflict=!row.pending&&row.decision?.outcome==='conflict'&&!sameWay&&Date.now()-Date.parse(row.decision.requestedAt)<TIP_CONFLICT_SHOW_MS?'<span class="ts-row-when is-warn">장부가 먼저 바뀌어 옮기지 않았어요</span>':'';
  const noId=!row.pending&&!conflict&&row.stage==='시안 나옴'&&row.status==='새로'&&!row.postId?'<span class="ts-row-when is-warn">게시물 번호가 없어 여기서는 고를 수 없어요</span>':'';
  const holdNote=row.stage==='보류'&&row.stageNote?row.stageNote:'';
  const noteLabel=holdNote?'멈춘 이유':row.verdict==='기각'?'사유':'가져올 것';
  const noteText=holdNote||row.note;
  const open=tipShares.open.has(tipRowKey(row));
  const draft=row.draft?.url?tipLink(row.draft.url,'시안 보기'):'';
  const place=!row.draft?.url&&row.draft?.text?`<p class="ts-row-note ts-row-place"><span>시안이 있는 곳</span> ${escape(row.draft.text)}</p>`:'';
  return `<li class="ts-row ${verdictClass}${open?' is-open':''}" data-tip-verdict="${escape(row.verdict||'')}">
    <span class="ts-row-date">${row.sharedAt?escape(tipDate(row.sharedAt)):''}</span>
    <div class="ts-row-main">
      <div class="ts-row-tags">${row.sharedAt?`<span class="ts-row-date-inline">${escape(tipDate(row.sharedAt))}</span>`:''}<span class="ts-verdict ${verdictClass}">${escape(verdict)}</span>${row.target?`<span class="ts-target">${escape(row.target)}</span>`:''}</div>
      <p class="ts-row-summary">${escape(row.summary||'요약이 없어요.')}</p>
      ${noteText?`<p class="ts-row-note"><span>${noteLabel}</span> ${escape(noteText)}</p>`:''}${place}
      <button type="button" class="ts-more" data-tip-action="toggle" data-tip-row="${row.row}" data-tip-key="toggle:${row.row}" aria-expanded="${open}" ${open?'':'hidden'}>${open?'접기':'자세히'}</button>
    </div>
    <div class="ts-row-side">
      ${showStage?`<span class="ts-stage ${stageClass}">${escape(TIP_STAGE_LABEL[row.stage]||row.stage)}</span>`:''}${pending}${decided}${conflict}${noId}
      <span class="ts-row-links">${tipLink(row.url,'원본')}${draft}</span>
    </div>
  </li>`;
}

function tipSharesBody(){
  const data=tipShares.data;
  if(!data){
    if(tipShares.error)return `<div class="ts-state is-error" role="alert"><p>${escape(tipShares.error)}</p><button type="button" class="btn small" data-tip-action="refresh" data-tip-key="refresh">다시 불러오기</button></div>`;
    return '<div class="ts-state" role="status"><p>공유한 게시물을 불러오고 있어요.</p></div>';
  }
  if(!data.ready)return '<div class="ts-state"><p><b>아직 장부를 받지 못했어요.</b></p><p>PC가 5분마다 팁 장부를 이 화면에 올려요. PC가 켜져 있으면 곧 보여요.</p></div>';
  const rows=data.rows||[];
  const pick=rows.filter(row=>row.decidable||row.pending);
  const counts=Object.fromEntries(TIP_FILTERS.map(([id])=>[id,id==='all'?rows.length:rows.filter(row=>tipVerdictOf(row)===id).length]));
  const shown=tipShares.filter==='all'?rows:rows.filter(row=>tipVerdictOf(row)===tipShares.filter);
  const stale=tipStale(data);
  const error=tipShares.error?`<div class="ts-inline-error" role="alert">${escape(tipShares.error)}</div>`:'';
  const hasOpenIntakes=Array.isArray(data.intakes)&&data.intakes.length>0;
  const pickSection=pick.length?`<section class="ts-pick" aria-labelledby="ts-pick-title">
      <div class="ts-section-head"><h2 id="ts-pick-title">고르실 시안</h2>${data.waiting?`<span class="ts-section-count">${tipCountMark(data.waiting,'아직 고르지 않은 시안')}</span>`:''}</div>
      ${hasOpenIntakes?'':tipShares.readFailed?'<p class="ts-stale-note">화면이 장부를 다시 읽지 못하고 있어요. 잠시 뒤 다시 읽을게요.</p>':stale?'<p class="ts-stale-note">PC가 꺼져 있는 것 같아요. 고르신 것은 PC가 켜지면 장부에 옮겨져요.</p>':''}
      <div class="ts-pick-list">${pick.map(row=>tipCard(row,data)).join('')}</div>
    </section>`:'';
  const filter=`<div class="segmented ts-filter" role="group" aria-label="판단으로 걸러 보기">${TIP_FILTERS.filter(([id])=>id!=='판단 중'||counts[id]||tipShares.filter===id).map(([id,label])=>`<button type="button" data-tip-action="filter" data-tip-filter="${id}" data-tip-key="filter:${id}" aria-pressed="${tipShares.filter===id}">${label}<span class="ts-filter-count">${counts[id]}</span></button>`).join('')}</div>`;
  const list=shown.length?`<ol class="ts-list">${shown.map(row=>tipRowItem(row,stale&&!tipShares.readFailed)).join('')}</ol>`:`<p class="ts-empty">${rows.length?'이 판단의 게시물은 없어요.':'아직 공유한 게시물이 없어요.'}</p>`;
  return `${error}${pickSection}
    <section class="ts-all" aria-labelledby="ts-all-title">
      <div class="ts-section-head ts-all-head"><h2 id="ts-all-title">모든 공유</h2>${filter}</div>
      ${list}
    </section>`;
}

function tipSharesFresh(){
  const data=tipShares.data;
  // 한 번도 받지 못했으면(서랍의 첫 읽기 실패) 「다시」라고 하지 않는다. 받은 장부가 아직 비었을 때만 이 글을 보인다.
  if(!data?.receivedAt)return data&&tipShares.readFailed?'<span class="ts-fresh is-stale">다시 읽지 못했어요</span>':'';
  const stale=tipStale(data);
  const failed=tipShares.readFailed?' · 다시 읽지 못했어요':'';
  return `<span class="ts-fresh${stale||failed?' is-stale':''}" title="${escape(tipTime(data.receivedAt))}에 받은 장부">${stale?`${escape(tipAgo(data.receivedAt))}에 받은 장부예요`:`장부 ${escape(tipTime(data.receivedAt).replace(/^\d+월 \d+일 /,''))} 기준`}${failed}</span>`;
}

// 「자세히」는 요약이나 사유가 실제로 잘린 줄에만 보인다(글꼴 · 폭이 바뀌면 다시 잰다).
function tipSharesMeasure(){
  const root=document.querySelector('[data-tip-root]');if(!root)return;
  for(const row of root.querySelectorAll('.ts-row,.ts-card')){
    const button=row.querySelector('.ts-more');if(!button)continue;
    if(row.classList.contains('is-open')){button.hidden=false;continue;}
    button.hidden=![...row.querySelectorAll('.ts-row-summary,.ts-row-note,.ts-card-title,.ts-card-note')].some(node=>node.scrollHeight>node.clientHeight+1);
  }
}
let tipMeasureFrame=0,tipResizeTimer=0;
function tipSharesMeasureSoon(){cancelAnimationFrame(tipMeasureFrame);tipMeasureFrame=requestAnimationFrame(tipSharesMeasure);}

function tipSharesViewActive(){return typeof state!=='undefined'&&(state.tab==='tips'||(state.tab==='research'&&typeof opsResearchState!=='undefined'&&opsResearchState.researchSection==='tips'));}
function tipSharesRestoreSel(){
  const sel=tipShares.savedSel;
  if(!sel||tipShares.focus)return;
  const root=document.querySelector('[data-tip-root]');
  if(!root||!tipSharesViewActive())return;
  const input=root.querySelector?.(`[data-tip-input="${CSS.escape(sel.field)}"]`);
  if(!input||input.disabled||input.closest?.('[hidden]'))return;
  if(document.activeElement!==input){
    input.focus?.({preventScroll:true});
    if(Number.isInteger(sel.start)&&Number.isInteger(sel.end)){try{input.setSelectionRange?.(sel.start,sel.end);}catch{}}
  }
}

function tipSharesPage(){
  tipSharesIdentity();
  if(!tipSharesAllowed())return '';
  // 데이터가 오기 전에 화면을 여러 번 그려도 읽기는 한 번만 보낸다.
  if(!tipShares.data&&!tipShares.loading&&!tipShares.queued&&!tipShares.error){tipShares.queued=true;queueMicrotask(()=>{tipShares.queued=false;void tipSharesLoad();});}
  queueMicrotask(()=>{tipSharesMeasureSoon();if(tipShares.savedSel)tipSharesRestoreSel();});
  const form=tipSharesFormMarkup();
  const queue=tipSharesQueue();tipShares.intakePainted=queue;
  const body=tipSharesBody();tipShares.painted=body;
  return `<section class="tip-shares" aria-labelledby="tip-shares-title" data-tip-root>
    <header class="ts-head">
      <div class="ts-head-copy">
        <p class="ts-eyebrow">인스타그램과 유튜브 참고 자료</p>
        <h1 id="tip-shares-title">공유한 게시물</h1>
        <p class="ts-desc">링크를 올리면 PC가 내려받아 적용할 만한지 판단해 시안을 만들어요. 나온 시안을 보고 적용할지 골라 주세요.</p>
      </div>
      <div class="ts-head-actions"><span data-tip-fresh>${tipSharesFresh()}</span><button type="button" class="btn small quiet" data-tip-action="refresh" data-tip-key="refresh" ${tipShares.loading?'disabled':''}>${icon('refresh')}새로고침</button></div>
    </header>
    <div data-tip-form>${form}</div>
    <div data-tip-queue>${queue}</div>
    <div data-tip-body>${body}</div>
  </section>`;
}

function tipSharesPaint(){
  // 수는 왼쪽 메뉴와 「더보기」 시트 두 곳에 있다. 사무실 · 받은편지함도 같은 자료로 다시 그린다(그리기 훅).
  tipSharesPaintBadges();
  if(typeof workspaceTurnPaint==='function')workspaceTurnPaint();
  const root=document.querySelector('[data-tip-root]');
  if(!root||!tipSharesViewActive()){tipShares.painted='';tipShares.intakePainted='';tipShares.savedSel=null;return;}
  const formBox=root.querySelector?.('[data-tip-form]');
  const active=document.activeElement;
  const inForm=Boolean(formBox&&active&&formBox.contains?.(active));
  const activeKey=root.contains?.(active)?active?.dataset?.tipKey:'';
  const queue=root.querySelector?.('[data-tip-queue]');
  const queueHtml=tipSharesQueue();
  if(queue&&(queueHtml!==tipShares.intakePainted||(!queue.innerHTML&&Boolean(queueHtml)))){queue.innerHTML=queueHtml;tipShares.intakePainted=queueHtml;}
  tipSharesSyncForm(root);
  const body=root.querySelector?.('[data-tip-body]'),fresh=root.querySelector?.('[data-tip-fresh]'),refresh=root.querySelector?.('[data-tip-action="refresh"]');
  const html=tipSharesBody();
  if(body&&(html!==tipShares.painted||!body.innerHTML)){body.innerHTML=html;tipShares.painted=html;}
  tipSharesMeasure();
  if(fresh)fresh.innerHTML=tipSharesFresh();
  if(refresh&&root.querySelector?.('.ts-head-actions')?.contains?.(refresh))refresh.disabled=tipShares.loading;
  const explicitFocus=tipShares.focus;tipShares.focus='';
  if(inForm&&!explicitFocus)return;
  const want=explicitFocus||activeKey;
  if(want){
    const fallback=want.startsWith('undo:')||want.startsWith('apply:')||want.startsWith('drop:')?`#ts-card-${want.split(':')[1]}`:'';
    const next=root.querySelector?.(`[data-tip-key="${CSS.escape(want)}"]`)||(want.startsWith('undo:')?root.querySelector?.(`[data-tip-key="apply:${CSS.escape(want.split(':')[1])}"]`):null);
    if(next&&!next.disabled){
      tipShares.focusing=true;
      try{
        next.focus?.({preventScroll:true});
        if(tipShares.savedSel&&next.dataset?.tipInput===tipShares.savedSel.field&&Number.isInteger(tipShares.savedSel.start)){
          try{next.setSelectionRange?.(tipShares.savedSel.start,tipShares.savedSel.end);}catch{}
        }
      }finally{tipShares.focusing=false;}
    }
    // 읽는 동안 꺼 둔 새로고침 단추만 다음에 그릴 때 초점을 되돌려 준다(취소 단추 등 비활성 대기는 초점을 빼앗지 않는다, GPT TIP-10).
    else if(next&&next.disabled&&want==='refresh')tipShares.focus=want;
    else if(fallback){const card=root.querySelector?.(fallback)?.closest?.('.ts-card');if(card){card.setAttribute('tabindex','-1');card.focus({preventScroll:true});}}
  }
}

document.addEventListener('toggle',event=>{
  if(event.target?.classList?.contains?.('ts-history-details'))tipShares.historyOpen=Boolean(event.target.open);
},true);
document.addEventListener('focusin',()=>{
  if(tipShares.focusing)return;
  // 사용자가 직접 다른 칸(메모 등)으로 초점을 옮기면 대기 중이던 취소·새로고침 초점 복원을 비운다(GPT TIP-10).
  tipShares.cancelFocusId='';
  tipShares.focus='';
});

document.addEventListener('compositionstart',event=>{
  if(event.target?.dataset?.tipInput)tipShares.composing=true;
});
document.addEventListener('compositionend',event=>{
  const field=event.target?.dataset?.tipInput;
  if(!field)return;
  tipShares.composing=false;
  tipShares.draft[field]=event.target.value;
  tipShares.draftSeq++;
  tipShares.savedSel={field,start:event.target.selectionStart,end:event.target.selectionEnd};
});
document.addEventListener('input',event=>{
  const field=event.target?.dataset?.tipInput;
  if(!field)return;
  tipSharesIdentity();
  tipShares.draft[field]=event.target.value;
  tipShares.draftSeq++;
  if(field==='memo')tipShares.draft.memoOpen=true;
  tipShares.savedSel={field,start:event.target.selectionStart,end:event.target.selectionEnd};
  if(tipShares.intakeError||tipShares.intakeNote){
    tipShares.intakeError='';tipShares.intakeFieldError=false;tipShares.intakeNote='';
    tipSharesSyncForm(document.querySelector('[data-tip-root]'));
  }
});
document.addEventListener('focusout',event=>{
  if(event.target?.dataset?.tipInput){
    tipShares.composing=false;
    if(event.target.isConnected&&!tipShares.submitting)tipShares.savedSel=null;
  }
});
document.addEventListener('submit',event=>{
  const form=event.target?.matches?.('[data-tip-intake-form]')?event.target:null;
  if(!form)return;
  event.preventDefault();
  void tipSharesSubmitIntake(form);
});
document.addEventListener('click',event=>{
  const button=event.target.closest?.('[data-tip-action]');
  if(!button||button.disabled||!tipSharesAllowed())return;
  const action=button.dataset.tipAction;
  if(action==='refresh'){tipShares.focus='refresh';void tipSharesLoad();return;}
  if(action==='filter'){tipShares.filter=TIP_FILTERS.some(([id])=>id===button.dataset.tipFilter)?button.dataset.tipFilter:'all';tipShares.focus=`filter:${tipShares.filter}`;tipSharesPaint();return;}
  if(action==='paste-url'){void tipSharesPasteUrl();return;}
  if(action==='toggle-memo'){
    tipShares.draft.memoOpen=!tipShares.draft.memoOpen;
    tipShares.focus=tipShares.draft.memoOpen?'intake:memo':'intake:memo-toggle';
    tipSharesPaint();
    return;
  }
  if(action==='intake-cancel'){void tipSharesCancelIntake(button.dataset.tipIntakeId);return;}
  if(action==='intake-retry'){
    if(tipShares.submitting)return;
    const item=(tipShares.data?.intakeHistory||[]).find(entry=>entry.id===button.dataset.tipIntakeId);
    if(!item)return;
    // 사용자가 입력 칸에 새 링크나 메모를 적고 있으면 초안을 덮지 않고 실패 항목을 바로 다시 보낸다(GPT GA1).
    const hasDraft=Boolean(String(tipShares.draft.url||'').trim()||String(tipShares.draft.memo||'').trim());
    if(hasDraft){
      void tipSharesRetryIntakeDirect(item);
      return;
    }
    tipShares.draft={url:item.url||'',memo:item.memo||'',memoOpen:Boolean(item.memo)};
    tipShares.draftSeq++;
    tipShares.intakeError='';tipShares.intakeFieldError=false;tipShares.intakeNote='';
    tipShares.savedSel={field:'url',start:tipShares.draft.url.length,end:tipShares.draft.url.length};
    tipSharesApplyDraft(document.querySelector('[data-tip-root]'));
    tipShares.focus='intake:url';
    tipSharesPaint();
    return;
  }
  const rowNumber=Number(button.dataset.tipRow);
  const row=tipShares.data?.rows?.find(item=>item.row===rowNumber);
  if(!row)return;
  if(action==='toggle-card'){const key=`card:${row.row}`;if(tipShares.openCards.has(key))tipShares.openCards.delete(key);else tipShares.openCards.add(key);tipShares.focus=key;tipSharesPaint();return;}
  if(action==='toggle'){const key=tipRowKey(row);if(tipShares.open.has(key))tipShares.open.delete(key);else tipShares.open.add(key);tipShares.focus=`toggle:${row.row}`;tipSharesPaint();return;}
  if(action==='decide'&&['적용 중','버림'].includes(button.dataset.tipTo)&&row.decidable&&!row.pending){void tipSharesMutate('/api/tip-shares/decision',{row:row.row,postId:row.postId,to:button.dataset.tipTo},row,`undo:${row.row}`);return;}
  if(action==='undo'&&row.pending&&!row.pending.claimed){void tipSharesMutate('/api/tip-shares/decision/cancel',{row:row.row,postId:row.postId},row,`apply:${row.row}`);}
});
window.addEventListener('resize',()=>{clearTimeout(tipResizeTimer);tipResizeTimer=setTimeout(tipSharesMeasureSoon,150);});
document.fonts?.ready?.then(()=>tipSharesMeasureSoon());
// 화면이 보이는 동안 조용히 다시 읽는다. 열린 링크 접수가 있으면 20초, 없으면 1분마다.
setInterval(()=>{
  if(document.visibilityState==='visible'&&tipSharesViewActive()&&tipSharesAllowed()&&!tipShares.loading&&!tipShares.busy.size&&!tipShares.intakeBusy.size&&!tipShares.intakeRetryBusy.size&&!tipShares.submitting&&Date.now()-Math.max(tipShares.loadedAt,tipShares.triedAt)>=tipRefreshMs())void tipSharesLoad({quiet:true});
},10000);
document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='visible'&&tipSharesViewActive()&&tipSharesAllowed()&&!tipShares.loading&&Date.now()-tipShares.loadedAt>120000)void tipSharesLoad({quiet:true});
});
