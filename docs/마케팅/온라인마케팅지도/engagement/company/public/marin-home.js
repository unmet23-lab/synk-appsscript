'use strict';

const marinHome={userId:null,entries:[],draft:'',pending:false,error:'',request:0,composing:false};
const marinSessionKey=userId=>`synk-marin:session:${userId}`;
const marinNext={userId:null,date:'',started:false,pending:false,request:0,data:null,error:'',note:'',excluded:[],needsRefresh:false,checkedAt:0,help:false,asking:false};
const marinNextSessionKey=userId=>`synk-next-action:session:${userId}`;
const marinNextDate=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
function resetMarinNext(clearStorage=true){
  if(clearStorage&&marinNext.userId)try{sessionStorage.removeItem(marinNextSessionKey(marinNext.userId));}catch{}
  Object.assign(marinNext,{userId:null,date:'',started:false,pending:false,request:marinNext.request+1,data:null,error:'',note:'',excluded:[],needsRefresh:false,checkedAt:0,help:false,asking:false});
}
function ensureMarinNextSession(){
  const userId=state.user?.id,date=marinNextDate();if(!userId)return;
  if(marinNext.userId!==userId){
    resetMarinNext(false);marinNext.userId=userId;marinNext.date=date;
    try{const saved=JSON.parse(sessionStorage.getItem(marinNextSessionKey(userId))||'{}');marinNext.started=saved.started===true;if(saved.date===date&&Array.isArray(saved.excluded))marinNext.excluded=saved.excluded.filter(key=>typeof key==='string'&&key.length<=2000).slice(-100);}catch{}
  }
  if(marinNext.date!==date){marinNext.date=date;marinNext.excluded=[];marinNext.data=null;marinNext.needsRefresh=marinNext.started;saveMarinNext();}
}
function saveMarinNext(){if(marinNext.userId)try{sessionStorage.setItem(marinNextSessionKey(marinNext.userId),JSON.stringify({date:marinNext.date,started:marinNext.started,excluded:marinNext.excluded}));}catch{}}
const NEXT_SOURCE_LABELS={messenger:'대화 업무',client:'고객 업무',publication:'게시 · SNS',lectures:'강의 일정',path:'상담·정착 지원 일정',company:'강의·상담 일정'};
const nextSourceLabel=key=>NEXT_SOURCE_LABELS[key]||key;
const NEXT_WORK_ID_RE=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function safeNextAction(value){
  if(value?.type==='messenger')return safeMarinAction(value);
  if(value?.type!=='workspace'||typeof value.label!=='string'||!value.label.trim()||typeof value.href!=='string'||!value.href.startsWith('/?')||/[\\\u0000-\u0020]/.test(value.href))return null;
  try{
    const url=new URL(value.href,location.origin),q=url.searchParams,tab=q.get('tab'),workId=q.get('workId');
    if(url.origin!==location.origin||url.pathname!=='/'||url.hash)return null;
    const companyWork=['lectures','path'].includes(tab)&&[...q.keys()].length===2&&q.getAll('tab').length===1&&q.getAll('workId').length===1&&NEXT_WORK_ID_RE.test(workId||'')&&url.search===`?tab=${tab}&workId=${workId}`;
    const valid=companyWork||tab==='workroom'&&(q.get('section')==='clients'&&q.has('project')||q.get('section')==='tools'&&q.get('tool')==='publication')||tab==='social'&&['today','fix'].includes(q.get('section'));
    return valid?{type:'workspace',label:value.label.trim().slice(0,100),href:url.pathname+url.search}:null;
  }catch{return null;}
}
function nextActionButton(label,action,extra='',primary=false){return `<button type="button" class="next-button${primary?' next-primary':''}" data-action="${action}" ${extra} ${marinNext.pending?'disabled':''}>${escape(label)}${primary?icon('arrow'):''}</button>`;}
const NEXT_COMPANY_KIND_RE=/^(?:SYNK\s+)?(?:SHIFT\s*|PATH\s*)?(?:유학·정착\s*)?(?:강의|상담|정착)(?:[·/\s]*(?:강의|상담|정착|지원|일정|일|업무))*$/i;
function nextDueValue(due){return !due?'':due.precision==='instant'&&Number.isFinite(Date.parse(due.value))?new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'long',day:'numeric',hour:'2-digit',minute:'2-digit'}).format(new Date(due.value))+' (한국 시간)':due.value||'';}
function nextDueText(due,sourceKey=''){
  if(!due)return '';
  const value=nextDueValue(due),rawLabel=(due.label||'').trim();
  const label=rawLabel==='상담 일정'||rawLabel==='PATH 상담'?'상담·정착 지원 일정':rawLabel;
  const skipLabel=Boolean(sourceKey)&&label&&(label===nextSourceLabel(sourceKey)||['lectures','path','company'].includes(sourceKey)&&NEXT_COMPANY_KIND_RE.test(label));
  return [skipLabel?'':label,value].filter(Boolean).join(' · ');
}
function nextContextText(row){
  const raw=typeof row?.context==='string'?row.context.trim():'';
  if(!raw)return '';
  const sourceKey=row.source||'',sourceLabel=nextSourceLabel(sourceKey),isCompany=['lectures','path','company'].includes(sourceKey);
  const dueRaw=(row.due?.value||'').trim(),dueFmt=nextDueValue(row.due).trim(),dueLabel=(row.due?.label||'').trim();
  const dueDates=[dueRaw,dueFmt,/^\d{4}-\d{2}-\d{2}/.test(dueRaw)?dueRaw.slice(0,10):''].filter(Boolean);
  const isDupPart=part=>{
    if(!part||part===sourceLabel||dueDates.includes(part))return true;
    if(!isCompany)return false;
    if(dueLabel&&part===dueLabel)return true;
    const hasDate=dueDates.some(d=>part.includes(d));
    let rest=part;
    for(const d of dueDates)rest=rest.split(d).join(' ');
    rest=rest.replace(/[()[\]·,/:|-]+/g,' ').trim();
    return NEXT_COMPANY_KIND_RE.test(rest)||hasDate&&(!rest||/^(?:일정|날짜|예정|예정일|당일|오늘)$/.test(rest));
  };
  return raw.split(/\s*·\s*/).map(s=>s.trim()).filter(part=>!isDupPart(part)).join(' · ');
}
function nextActionCard(row){
  const action=safeNextAction(row.action),source=NEXT_SOURCE_LABELS[row.source]||'내 업무',dueText=nextDueText(row.due,row.source),contextText=nextContextText(row);
  return `<article class="next-card" aria-labelledby="next-task-title"><div class="next-meta"><span class="next-source-chip">${escape(source)}</span>${dueText?`<span class="next-due">${escape(dueText)}</span>`:''}</div><h2 id="next-task-title">${escape(row.title)}</h2>${contextText?`<p class="next-context">${escape(contextText)}</p>`:''}<div class="next-reasons"><h3>이 일을 먼저 추천하는 이유</h3>${(row.reasons||[]).map(reason=>`<p>${escape(reason.text)}</p>`).join('')}</div>${row.checks?.length?`<div class="next-checks"><h3>열어서 확인할 것</h3><ul>${row.checks.map(check=>`<li>${escape(check)}</li>`).join('')}</ul></div>`:''}<div class="next-actions">${action?nextActionButton(action.label,'next-open',`data-key="${escape(row.key)}"`,true):'<p class="muted">원본 연결을 확인하지 못했어요.</p>'}${nextActionButton('다른 일 보기','next-skip')}${nextActionButton('도움받기','next-help',`aria-expanded="${marinNext.help}" aria-controls="next-help"`)}</div>${marinNext.help?`<div id="next-help" class="next-help"><p>막힌 부분과 필요한 자료를 원본 화면에서 확인하고 담당 동료에게 알려 주세요. 기존 대화와 검토 흐름에서 함께 해결할 수 있어요.</p>${action?nextActionButton('원본에서 함께 확인하기','next-open',`data-key="${escape(row.key)}"`):''}</div>`:''}</article>`;
}
function marinNextHtml(){
  const data=marinNext.data;
  if(!marinNext.started)return `<div class="next-start"><button type="button" class="next-button next-recommend-bar" data-action="next-recommend" ${marinNext.pending?'disabled':''}><span>다음 할 일 추천받기</span>${icon('arrow')}</button></div>`;
  let html=marinNext.pending?'<p class="next-status" role="status">현재 업무를 확인하고 있어요…</p>':'';
  if(marinNext.error)html+=`<p class="next-warning is-error" role="alert">${escape(marinNext.error)}</p>`;
  if(marinNext.note)html+=`<p class="next-status" role="status">${escape(marinNext.note)}</p>`;
  if(data?.status==='partial'||data?.status==='unknown'){
    const entries=Object.entries(data.coverage||{});
    const checked=entries.filter(([,value])=>value?.status==='ok').map(([key])=>nextSourceLabel(key));
    const missing=entries.filter(([,value])=>value?.status!=='ok').map(([key])=>nextSourceLabel(key));
    const scopeNote=[data.status==='partial'&&checked.length?`확인: ${checked.join(', ')}`:'',missing.length?`미확인: ${missing.join(', ')}`:''].filter(Boolean).join(' · ');
    html+=`<p class="next-warning">${data.status==='partial'?'일부 업무를 확인하지 못했어요. 확인된 범위에서 먼저 추천해요.':'업무를 불러오지 못했어요. 잠시 뒤 다시 확인해 주세요.'}${scopeNote?` <span>${escape(scopeNote)}</span>`:''}</p>`;
  }
  if(data?.next)html+=nextActionCard(data.next);
  else if(data&&data.status!=='unknown'&&!marinNext.pending){
    const skipped=data.totalCount>0&&data.excludedCount===data.totalCount;
    const checked=Object.entries(data.coverage||{}).filter(([,value])=>value?.status==='ok').map(([key])=>nextSourceLabel(key));
    const emptyDetail=skipped
      ?'넘긴 업무는 원본에 그대로 남아 있어요. 다시 보거나 각 업무 화면에서 골라 주세요.'
      :checked.length
        ?`${checked.join(', ')}에서 확인했어요. 다른 동료를 기다리는 일은 추천에서 빼 두었어요.`
        :'현재 확인된 업무 범위에서 바로 내 차례인 일이 없어요.';
    html+=`<div class="next-empty"><h2>${skipped?'지금 보여 드릴 추천을 모두 확인했어요':data.status==='empty'?'확인한 업무 중 지금 내 차례인 일이 없어요':'확인된 범위에 추천할 일이 없어요'}</h2><p>${escape(emptyDetail)}</p></div>`;
  }
  const domainSpecs=[
    (typeof waFeature==='function'&&waFeature('lectures')||data?.coverage?.lectures)?{label:'강의 일정 보기',tab:'lectures'}:null,
    (typeof waFeature==='function'&&waFeature('path')||data?.coverage?.path)?{label:'상담·정착 지원 일정 보기',tab:'path'}:null,
  ].filter(Boolean);
  if(data?.unavailableCount){
    const viewLabels=[...domainSpecs.map(item=>item.label),'대화 업무 보기'];
    html+=`<p class="next-warning">읽기 전용이거나 담당·검토자를 확인해야 하는 업무 ${escape(String(data.unavailableCount))}건이 있어요. ${escape(viewLabels.join(', '))}에서 확인해 주세요.</p>`;
  }
  if(Array.isArray(data?.today)&&data.today.length){
    const extraToday=data.today.filter(row=>row&&typeof row.key==='string'&&row.key!==data.next?.key);
    if(extraToday.length)html+=`<div class="next-today-list"><h3>오늘 내 일정</h3><ul>${extraToday.map(row=>`<li><button type="button" data-action="next-open" data-key="${escape(row.key)}" ${marinNext.pending?'disabled':''}><span><strong>${escape(row.title)}</strong><small>${escape([nextSourceLabel(row.source),nextDueText(row.due,row.source)||nextContextText(row)].filter(Boolean).join(' · ')||'원본에서 확인')}</small></span>${icon('arrow')}</button></li>`).join('')}</ul></div>`;
  }
  if(data?.alternatives?.length)html+=`<details class="next-alternatives"><summary>다음 후보 ${escape(String(data.alternatives.length))}건 보기</summary><ul>${data.alternatives.map(row=>`<li><button type="button" data-action="next-open" data-key="${escape(row.key)}" ${marinNext.pending?'disabled':''}><span><strong>${escape(row.title)}</strong><small>${escape(nextDueText(row.due)||row.reasons?.[0]?.text||'원본에서 확인')}</small></span>${icon('arrow')}</button></li>`).join('')}</ul></details>`;
  const domainLinks=domainSpecs.map(item=>nextActionButton(item.label,'next-domain',`data-tab="${item.tab}"`)).join('');
  html+=`<div class="next-footer">${nextActionButton('새로 확인','next-recommend')}${marinNext.excluded.length?nextActionButton('넘긴 추천 다시 보기','next-restore'):''}${domainLinks}${nextActionButton('대화 업무 보기','next-all')}</div>`;
  if(data?.generatedAt&&Number.isFinite(Date.parse(data.generatedAt)))html+=`<p class="next-asof">${escape(new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit'}).format(new Date(data.generatedAt)))} 확인 · 처리와 완료는 각 원본 화면에서 직접 진행해요.</p>`;
  return html;
}
const staffStoriesAssets={css:null,js:null,pending:null,error:false};
function sameOriginStaffAssetUrl(raw){
  if(!raw||typeof location==='undefined'||!location.origin||location.origin==='null')return '';
  try{
    const url=new URL(raw,location.href||location.origin);
    return (url.protocol==='http:'||url.protocol==='https:')&&url.origin===location.origin?url.pathname+url.search:'';
  }catch{return '';}
}
function getStaffStoriesTemplate(){
  if(typeof document==='undefined'||typeof document.getElementById!=='function')return null;
  const tpl=document.getElementById('staff-stories-assets');
  return tpl?.content&&typeof tpl.content.querySelector==='function'?tpl:null;
}
function readStaffStoriesUrls(tpl){
  const link=tpl.content.querySelector('link[rel="stylesheet"][href], link[href]');
  const script=tpl.content.querySelector('script[src]');
  const rawCss=typeof link?.getAttribute==='function'?link.getAttribute('href'):link?.href;
  const rawJs=typeof script?.getAttribute==='function'?script.getAttribute('src'):script?.src;
  const css=sameOriginStaffAssetUrl(rawCss),js=sameOriginStaffAssetUrl(rawJs);
  return css&&js?{css,js}:null;
}
let omittedStaffTpl=null;
function isOmittedStaffStories(urls){
  const hasV=/^[^?]*\?(?:[^&]*&)*v(?:[=&]|$)/;
  if(!urls||hasV.test(urls.css)||hasV.test(urls.js))return false;
  // 서버가 첫 화면 스크립트를 한 묶음(/ws-bundle.js)으로 내면 app.js는 그 안에 들어 있으므로 둘 다 본다.
  const app=typeof document!=='undefined'?document.querySelector?.('script[src^="/ws-bundle.js?v="], script[src^="/app.js?v="]'):null;
  const src=typeof app?.getAttribute==='function'?app.getAttribute('src'):app?.src;
  return typeof src==='string'&&/^\/(?:ws-bundle|app)\.js\?v=[A-Za-z0-9_-]{43}$/.test(src);
}
let staffStoriesRetrySlot=null;
function staffStoriesPlaceholderHtml(){
  if(staffStoriesAssets.error)return '<section id="staff-stories-placeholder" class="next-card" data-staff-stories-placeholder="1" aria-live="polite"><p class="next-warning">내 글감을 불러오지 못했어요.</p><div class="next-actions"><button type="button" class="next-button" data-action="staff-stories-retry">다시 시도</button></div></section>';
  return '<section id="staff-stories-placeholder" data-staff-stories-placeholder="1" aria-busy="true" aria-live="polite"><p class="next-asof">내 글감을 불러오는 중이에요.</p></section>';
}
// 내 글감은 홈과 작업실 「내 글감」 두 곳에서 같은 지연 로더를 쓴다(검수 GC3).
function staffStoriesScreenActive(){return typeof state!=='undefined'&&Boolean(state.user)&&(state.tab==='home'||state.tab==='workroom'&&typeof wr!=='undefined'&&wr.view==='stories');}
function getStaffStoriesPlaceholder(){
  if(!staffStoriesScreenActive())return null;
  if(typeof document==='undefined'||typeof document.getElementById!=='function')return null;
  const slot=document.getElementById('staff-stories-placeholder');
  if(!slot||!slot.parentNode)return null;
  const marker=typeof slot.getAttribute==='function'?slot.getAttribute('data-staff-stories-placeholder'):slot.dataset?.staffStoriesPlaceholder;
  return marker==='1'?slot:null;
}
function syncStaffStoriesPlaceholder(){
  const slot=getStaffStoriesPlaceholder();
  if(slot)slot.outerHTML=staffStoriesPlaceholderHtml();
}
function loadStaffStoriesAssets(urls){
  if(staffStoriesAssets.pending)return staffStoriesAssets.pending;
  const parent=typeof document!=='undefined'?(document.head||document.documentElement||document.body):null;
  if(!urls||!parent||typeof parent.appendChild!=='function'||typeof document.createElement!=='function'){
    staffStoriesAssets.error=true;
    return null;
  }
  if(!staffStoriesAssets.css){
    staffStoriesAssets.css=new Promise((resolve,reject)=>{
      const link=document.createElement('link');
      link.rel='stylesheet';
      link.onload=()=>resolve();
      link.onerror=()=>{link.remove?.();staffStoriesAssets.css=null;reject(new Error('staff-stories css failed'));};
      link.href=urls.css;
      parent.appendChild(link);
    });
  }
  if(!staffStoriesAssets.js){
    staffStoriesAssets.js=typeof globalThis.staffStoriesSection==='function'
      ?Promise.resolve()
      :new Promise((resolve,reject)=>{
        const script=document.createElement('script');
        script.onload=()=>{
          if(typeof globalThis.staffStoriesSection==='function')resolve();
          else{script.remove?.();staffStoriesAssets.js=null;reject(new Error('staff-stories js invalid'));}
        };
        script.onerror=()=>{script.remove?.();staffStoriesAssets.js=null;reject(new Error('staff-stories js failed'));};
        script.src=urls.js;
        parent.appendChild(script);
      });
  }
  const settle=ready=>{
    if(staffStoriesAssets.pending===pending)staffStoriesAssets.pending=null;
    staffStoriesAssets.error=!ready;
    const slot=getStaffStoriesPlaceholder();
    const restoreFocus=Boolean(slot&&slot===staffStoriesRetrySlot&&typeof document!=='undefined'&&document.activeElement===slot);
    staffStoriesRetrySlot=null;
    if(!slot)return;
    slot.outerHTML=ready?globalThis.staffStoriesSection():staffStoriesPlaceholderHtml();
    if(!restoreFocus)return;
    if(!ready){
      getStaffStoriesPlaceholder()?.querySelector?.('[data-action="staff-stories-retry"]')?.focus?.({preventScroll:true});
      return;
    }
    const heading=document.getElementById('ss-heading');
    if(heading){
      if(!heading.hasAttribute?.('tabindex'))heading.setAttribute?.('tabindex','-1');
      heading.focus?.({preventScroll:true});
    }
  };
  const pending=Promise.all([staffStoriesAssets.css,staffStoriesAssets.js]).then(
    ()=>{
      const ready=typeof globalThis.staffStoriesSection==='function';
      if(!ready)staffStoriesAssets.js=null;
      settle(ready);
    },
    ()=>settle(false)
  );
  staffStoriesAssets.pending=pending;
  return pending;
}
function retryStaffStoriesAssets(){
  if(!staffStoriesScreenActive()||staffStoriesAssets.pending)return;
  const tpl=getStaffStoriesTemplate();
  if(!tpl)return;
  const slot=getStaffStoriesPlaceholder();
  const retryBtn=slot?.querySelector?.('[data-action="staff-stories-retry"]');
  const shouldFocus=Boolean(retryBtn&&typeof document!=='undefined'&&document.activeElement===retryBtn);
  staffStoriesRetrySlot=null;
  const urls=readStaffStoriesUrls(tpl);
  staffStoriesAssets.error=!urls;
  syncStaffStoriesPlaceholder();
  if(urls&&shouldFocus){
    const loadingSlot=getStaffStoriesPlaceholder();
    if(loadingSlot){
      loadingSlot.setAttribute?.('tabindex','-1');
      loadingSlot.focus?.({preventScroll:true});
      staffStoriesRetrySlot=loadingSlot;
    }
  }
  if(!urls||!loadStaffStoriesAssets(urls)){
    staffStoriesRetrySlot=null;
    if(urls)syncStaffStoriesPlaceholder();
    if(shouldFocus)getStaffStoriesPlaceholder()?.querySelector?.('[data-action="staff-stories-retry"]')?.focus?.({preventScroll:true});
  }
}
function staffStoriesHomeHtml(){
  if(typeof state==='undefined'||!state.user)return '';
  if(typeof globalThis.staffStoriesSection==='function'&&!staffStoriesAssets.pending&&!staffStoriesAssets.error)return globalThis.staffStoriesSection();
  const tpl=getStaffStoriesTemplate();
  if(!tpl){omittedStaffTpl=null;return '';}
  if(!staffStoriesAssets.error&&!staffStoriesAssets.pending){
    if(tpl===omittedStaffTpl)return '';
    const urls=readStaffStoriesUrls(tpl);
    if(isOmittedStaffStories(urls)){omittedStaffTpl=tpl;return '';}
    omittedStaffTpl=null;
    loadStaffStoriesAssets(urls);
  }
  return staffStoriesPlaceholderHtml();
}
// ── 사무실과 「내 차례」(2026-11-24 유호님 「A와 E 섞기」 시안 F) ─────────────────────────
// 첫 화면은 사무실 그림이고, 방을 누르면 그 방으로 거른 받은편지함(?tab=home&section=inbox&room=…)이 열린다.
// 수는 받은편지함과 같은 자료 한 벌로 센다. 모든 「내 차례」 항목은 방 하나에 들어가므로 방 수의 합 = 받은편지함 전체 수다.
// 무리마다 권한(waFeature · isAdmin · 모듈 유무)을 먼저 보고, 권한 없는 API는 부르지 않는다. 403은 무리를 숨기고, 5xx · 통신 실패는 「못 불러왔어요 · 다시」.
// SNS 게시물 검토는 AI가 검토 링크로 확인하는 일이라 「알아 둘 것 · AI가 확인 중」에 두고 내 차례 수에서 뺀다(설계 12절).
const WS_COMPANY_NAMES={LAB:'아카데미',SHIFT:'SHIFT',PULSE:'엔터 마케팅',PATH:'라이프'};
const WS_ROOMS=[
  {id:'lab',name:'아카데미 한국어 교육',short:'아카데미',job:'아카데미',co:'LAB',alt:'아카데미 교육 공간'},
  {id:'shift',name:'SHIFT AI 강의',short:'SHIFT',job:'SHIFT',co:'SHIFT',alt:'SHIFT 강의 및 솔리오 공간'},
  {id:'pulse',name:'엔터 마케팅 광고 제작',short:'엔터 마케팅',job:'엔터 마케팅',co:'PULSE',alt:'엔터 마케팅 광고 제작 스튜디오'},
  {id:'path',name:'라이프 유학 상담',short:'라이프 유학',job:'라이프 유학',co:'PATH',alt:'라이프 유학 정착 상담실'},
  {id:'lounge',name:'라운지 메신저',short:'라운지',job:'메신저 라운지',co:'',alt:'라운지 메신저 대화 공간'},
  {id:'desk',name:'제작 책상 만들기',short:'제작 책상',job:'제작 책상',co:'',alt:'제작 책상 편집 공간'},
];
const WS_GROUPS={crm:'고객 긴급 대기',tips:'공유한 게시물 시안',clients:'엔터 마케팅 고객 일',messenger:'메신저 내 할 일',schedule:'SHIFT 및 라이프 일정',sns:'SNS 게시물 검토'};
// 11-25 유호님 「흩어져서 보여주지말고 … 순위를 파악해서 원클릭으로 중요순서대로」(설계 13절): 무리 · 때 · 방으로 나누지 않고 한 줄로 세운다.
const WS_TURN_GROUPS=['crm','tips','clients','messenger','schedule'];
const WS_ROOM_GROUPS={lab:['crm','sns'],shift:['crm','schedule'],pulse:['crm','clients'],path:['crm','schedule'],lounge:['messenger'],desk:['crm','tips','sns']};
const WS_TURN_STALE=60000;
// 사무실 카드 묶음에서 고른 방과 맨 앞으로 꺼낸 카드(이번 접속 동안 보는 순서만 바꾼다. 일의 순서는 그대로다)
// pending: 로그인 전에 주소에서 읽은 방과 휴대폰 자세히 칸의 일. 로그인 뒤 첫 계정 맞춤이 놓는다
const wsOffice={room:'',pending:null};
// 사무실 칸의 살아 있는 상태(그리기와 손이 함께 쓴다). 계정이 바뀌면 wsTurnReset이 들어옴부터 다시 하게 한다.
const wsO={openedAt:0,armed:true,timer:0,selPos:-1,qdObserver:null,qdRoot:null,qdQueued:false,mq:null,menu:null,menuFor:'',toast:null,toastTimer:0,toastRun:null,html:null,focus:'',listY:null,deferred:false,sending:'',sendFor:null};
const wsCss=value=>typeof CSS!=='undefined'&&typeof CSS.escape==='function'?CSS.escape(value):String(value).replace(/["\\]/g,'\\$&');
const workspaceTurn={userId:null,crm:{status:'idle',data:null,at:0,request:0,loading:false},messenger:{status:'idle',data:null,at:0,request:0,loading:false},clients:{status:'idle',data:null,at:0,request:0,loading:false},busy:new Set(),timer:null,note:''};
const wsDemo=()=>typeof isDemoMode==='function'&&isDemoMode();
// 계정이 바뀌면(새로고침 없는 로그아웃 → 로그인 포함) 앞 사람의 메신저 · 고객 일과 고른 일 · 건너뛴 일을 버린다.
// 자료 모델이 그릴 때마다 먼저 확인하므로 첫 그리기에도 앞 사람의 할 일이 나오지 않는다(Fable F1).
function wsTurnIdentity(){
  const id=state.user?.id||null;if(workspaceTurn.userId===id)return;
  wsTurnReset(id);
}
function wsTurnReset(id=null){
  workspaceTurn.userId=id;workspaceTurn.busy=new Set();workspaceTurn.note='';wsOffice.room='';
  for(const key of ['crm','messenger','clients'])Object.assign(workspaceTurn[key],{status:'idle',data:null,at:0,request:workspaceTurn[key].request+1,loading:false});
  if(typeof workspaceInbox!=='undefined')Object.assign(workspaceInbox,{sel:'',detail:false,noteFor:'',chatConfirm:'',skipped:[],view:'turn',drafts:{},replies:{},sent:{},firstPick:true});
  wsO.openedAt=0;wsO.selPos=-1;wsO.sendFor=null;wsOfficeMenuClose();wsO.menuFor='';wsOfficeToastHide();wsO.focus='';wsO.listY=null;
  // 로그인 전에 읽은 주소(옛 받은편지함의 방, 새로 고치기 전 휴대폰에서 보던 일)는 이 맞춤 뒤에 다시 놓는다. 로그아웃이면 버린다
  const pending=wsOffice.pending;wsOffice.pending=null;
  if(id&&pending){
    if(pending.room&&wsOfficeRoomKnown(pending.room))wsOffice.room=pending.room;
    if(pending.key&&typeof workspaceInbox!=='undefined')Object.assign(workspaceInbox,{sel:pending.key,firstPick:false,detail:true});
  }
}
function wsCan(group){
  if(!state.user||wsDemo())return false;
  if(group==='crm')return typeof crmCanAccess==='function'&&crmCanAccess();
  if(group==='tips')return typeof tipSharesAllowed==='function'&&tipSharesAllowed();
  if(group==='messenger')return true;
  if(group==='clients')return typeof waFeature==='function'&&waFeature('clients');
  if(group==='schedule')return typeof waMineVisibleCompanies==='function'&&waMineVisibleCompanies().length>0;
  if(group==='sns')return typeof snsSimple!=='undefined'&&typeof waFeature==='function'&&waFeature('social')&&(typeof waViewAllowed!=='function'||waViewAllowed('social'));
  return false;
}
// 메신저 할 일은 회사 화면이 처음 읽는 메신저 API다. api()를 거치지 않아 401이 회사 로그아웃으로 번지지 않고, 그 무리만 「못 불러옴」이 된다.
async function wsLoadMessenger(){
  wsTurnIdentity();
  const slot=workspaceTurn.messenger;if(slot.loading||!wsCan('messenger'))return;
  const userId=state.user.id,request=++slot.request;slot.loading=true;if(!slot.data)slot.status='loading';
  try{
    const response=await fetch('/messenger/api/workday',{credentials:'same-origin',headers:{Accept:'application/json'}});
    if(request!==slot.request||state.user?.id!==userId)return;
    if([403,404].includes(response.status)){slot.status='hidden';slot.data=null;return;}
    if(!response.ok)throw new Error('messenger '+response.status);
    const data=await response.json();
    if(request!==slot.request||state.user?.id!==userId)return;
    slot.data=data&&typeof data==='object'?data:null;slot.status=slot.data?'ready':'failed';
  }catch{if(request===slot.request&&state.user?.id===userId){slot.status='failed';slot.data=null;}}
  finally{if(request===slot.request){slot.loading=false;slot.at=Date.now();workspaceTurnPaint();}}
}
// force: 「3일 뒤 알림」처럼 방금 바꾼 뒤에는 진행 중 조회가 있어도 새로 묻고, 늦게 온 옛 응답은 request 번호로 버린다(검수 GC9).
async function wsLoadCrmUrgent({force=false}={}){
  wsTurnIdentity();
  const slot=workspaceTurn.crm;if(!wsCan('crm')||slot.loading&&!force)return;
  const userId=state.user.id,request=++slot.request;slot.loading=true;if(!slot.data)slot.status='loading';
  try{
    const data=await api('/api/crm/urgent-queue');
    if(request!==slot.request||state.user?.id!==userId)return;
    slot.data=data&&Array.isArray(data.items)?data:{items:[]};slot.status='ready';
    if(typeof crmSyncIdentity==='function')crmSyncIdentity();
    if(typeof crmHubState!=='undefined'){crmHubState.urgentCount=slot.data.items.length;crmHubState.urgentLoaded=true;}
  }catch(error){if(error?.code==='SESSION_CHANGED'||request!==slot.request||state.user?.id!==userId)return;slot.status=error?.status===403?'hidden':'failed';slot.data=null;}
  finally{if(request===slot.request){slot.loading=false;slot.at=Date.now();workspaceTurnPaint();}}
}
async function wsLoadClients(){
  wsTurnIdentity();
  const slot=workspaceTurn.clients;if(slot.loading||!wsCan('clients'))return;
  const userId=state.user.id,request=++slot.request;slot.loading=true;if(!slot.data)slot.status='loading';
  try{
    const data=await api('/api/client-workflow');
    if(request!==slot.request||state.user?.id!==userId)return;
    slot.data=data&&Array.isArray(data.items)?data:{items:[]};slot.status='ready';
  }catch(error){if(error?.code==='SESSION_CHANGED'||request!==slot.request||state.user?.id!==userId)return;slot.status=error?.status===403?'hidden':'failed';slot.data=null;}
  finally{if(request===slot.request){slot.loading=false;slot.at=Date.now();workspaceTurnPaint();}}
}
// PC 앱에서 창을 떠나 있으면 SYNK ID 다시 확인이 창으로 돌아올 때까지 미뤄진다(synk-id.js의 blur 처리와 갱신 조건).
// 그사이 api()로 하는 읽기는 서버에 묻기 전에 SYNK_RECOVERY_REQUIRED로 막혀 「못 불러왔어요」가 된다(11-30 공유하신 게시물 · PULSE 고객 일).
// 그래서 그때는 읽지 않고 받은 목록을 그대로 두며, 창에 돌아오면 바로 읽는다. 메신저 할 일은 api()를 거치지 않아 막히지 않으니 쉬지 않고 읽는다
// (창을 띄워 두고 다른 창에서 일해도 새로 맡은 할 일이 오른다, 검수 ws-turn-away-20261130-2 Fable F2). 일정도 같은 판정으로 쉰다(workspace-access.js waLoadMine).
// 판정은 synk-id.js의 synkCompanyReadsWaitForFocus 하나다 — 초점만 없고 다시 확인이 꺼져 있으면 전처럼 읽는다(PC 앱은 뷰를 보일 때 초점을 옮기지 않는다,
// 검수 ws-turn-away F2). 브라우저에서는 그 판정이 거짓이라 그대로 읽는다.
function wsTurnAway(){
  return typeof synkCompanyReadsWaitForFocus==='function'&&synkCompanyReadsWaitForFocus();
}
// 쉬는 동안 아직 받은 것이 없는 무리는 기다려도 읽지 않는다. 창을 누르면 읽으니 그렇게 알리고, 제목도 확인 중이라 하지 않는다(검수 ws-turn-away F2 · -2 A1).
// 메신저 할 일은 쉬지 않고 읽으므로, 확인 중인 무리가 메신저뿐이면 기다리면 온다. 쉬는 무리(메신저 밖)가 확인 중일 때만 창을 누르라고 한다(검수 ws-turn-away-follow F1).
function wsTurnWaiting(loading=[]){return wsTurnAway()&&loading.some(group=>group!=='messenger');}
function wsWaitText(loading){return wsTurnWaiting(loading)?'이 창을 한 번 누르면 불러옵니다.':'잠시만 기다려 주세요.';}
function wsLoadingTitle(loading){return wsTurnWaiting(loading)?'내 차례를 아직 불러오지 않았습니다':'내 차례를 확인하는 중입니다';}
function wsTurnTimerStart(){
  if(!workspaceTurn.timer&&typeof setInterval==='function'){workspaceTurn.timer=setInterval(()=>{if(typeof state!=='undefined'&&state.user&&typeof document!=='undefined'&&!document.hidden)workspaceTurnEnsure();},WS_TURN_STALE+5000);workspaceTurn.timer?.unref?.();}
}
// 화면을 열 때 · 창이 다시 보일 때 · 창에 돌아올 때 · 동작 뒤 · 60초 넘는 주기로만 읽는다. 무거운 SNS 자료는 사무실 · 받은편지함에서만, SNS 화면과 같은 snsSimple 한 벌을 쓴다.
function workspaceTurnEnsure({force=false}={}){
  if(!state.user||wsDemo())return;
  wsTurnIdentity();
  wsTurnTimerStart();
  const now=Date.now(),stale=at=>force||!at||now-at>WS_TURN_STALE;
  if(wsCan('messenger')&&!workspaceTurn.messenger.loading&&stale(workspaceTurn.messenger.at))void wsLoadMessenger();
  if(wsTurnAway())return;
  if(wsCan('crm')&&!workspaceTurn.crm.loading&&stale(workspaceTurn.crm.at))void wsLoadCrmUrgent();
  if(wsCan('clients')&&!workspaceTurn.clients.loading&&stale(workspaceTurn.clients.at))void wsLoadClients();
  if(wsCan('tips')&&typeof tipSharesLoad==='function'&&!tipShares.loading&&stale(Math.max(tipShares.loadedAt||0,tipShares.triedAt||0)))void tipSharesLoad({quiet:true});
  // SHIFT · PATH 일정은 가벼워 어느 화면에서나 읽는다 — 메뉴 「내 차례」 수가 사무실과 다른 화면에서 달라지지 않게.
  if(state.tab!=='home'&&wsCan('schedule')&&typeof wa!=='undefined'&&typeof waLoadMine==='function'&&!wa.mineLoading&&stale(wa.mineCheckedAt))void waLoadMine({anyTab:true}).then(()=>workspaceTurnPaint());
  if(state.tab==='home'){
    if(wsCan('sns')&&typeof snsSimpleLoad==='function'){if(typeof snsSimpleIdentity==='function')snsSimpleIdentity();if(!snsSimple.loading&&(force||!snsSimple.attempted||now-snsSimple.attemptedAt>WS_TURN_STALE))void snsSimpleLoad();}
    if(force&&typeof wa!=='undefined'&&typeof waSyncMine==='function'&&wsCan('schedule')){wa.mineNeedsRefresh=true;waSyncMine();}
    wsOfficeQdEnsure(force);
  }
}
function wsKstDate(offsetDays=0){return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(Date.now()+offsetDays*86400000));}

function wsShortDate(date){const m=/^\d{4}-(\d{2})-(\d{2})/.exec(String(date||''));return m?`${Number(m[1])}월 ${Number(m[2])}일`:'';}
// SNS 판의 계정 → 방: /api/social/simple의 accounts[](business · brand)에 판의 손잡이를 맞춘다. LAB 계정이면 LAB 교실, 아니면 제작 책상.
function wsSnsRoom(review,accounts){
  const lab=(review.plates||[]).some(plate=>(accounts||[]).some(account=>account.platform===plate.platform&&account.handle===plate.handle&&(account.business==='LAB'||/^LAB\b/i.test(account.brand||''))));
  return lab?'lab':'desk';
}
// 기준일(YYYY-MM-DD)에서 n일 앞뒤 날짜. 「내일」과 「어제」도 넘겨받은 기준일로 판정해 같은 그리기 안에서 기준이 갈리지 않게 한다(카본 D)
function wsDayShift(day,n){const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(day||''));return m?new Date(Date.UTC(Number(m[1]),Number(m[2])-1,Number(m[3])+n)).toISOString().slice(0,10):wsKstDate(n);}
function wsDay(value){const m=/^\d{4}-\d{2}-\d{2}/.exec(String(value||''));return m?m[0]:'';}
function wsDueText(due,today){if(!due)return '';const short=wsShortDate(due);return due<today?`${short} 지남`:due===today?'오늘까지':due===wsDayShift(today,1)?'내일까지':`${short}까지`;}
// 받은 때는 한 가지 말로 쓴다: 오늘이면 「오후 4:22」, 어제면 「어제」, 그 전은 「12월 11일」(메일과 메신저 목록의 관례)
function wsAtDay(at){const ms=Date.parse(String(at||''));return Number.isFinite(ms)?new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(ms)):'';}
function wsAtText(at,today=wsKstDate()){
  const ms=Date.parse(String(at||''));if(!Number.isFinite(ms))return '';
  const day=wsAtDay(at);
  if(day===today)return new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',hour:'numeric',minute:'2-digit'}).format(new Date(ms));
  return day===wsDayShift(today,-1)?'어제':wsShortDate(day);
}
// 기한은 속성 칸에서 요일까지: 「12월 12일 금요일」. 지났으면 붉은 「지남」을 붙인다
function wsDueLong(due,today=wsKstDate()){
  const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(String(due||''));if(!m)return '';
  const week='일월화수목금토'[new Date(Date.UTC(Number(m[1]),Number(m[2])-1,Number(m[3]))).getUTCDay()];
  const head=m[0]===today?'오늘, ':m[0]===wsDayShift(today,1)?'내일, ':'';
  return `<span class="ws-num">${escape(`${head}${Number(m[2])}월 ${Number(m[3])}일 ${week}요일`)}</span>${m[0]<today?' <span class="ws-tag is-warn">지남</span>':''}`;
}
// 순위(설계 13절): 0 밖의 사람이 기다리고 기한이 오늘 · 지남, 1 내 답을 기다리는 사람, 2 기한이 오늘 · 지남, 3 그 밖. 같은 칸은 기한이 이른 것 → 오래된 것.
const WS_CUSTOMER_KINDS=['feedback','support','scene_request'];
function wsCustomerWaiting(item){return item.kind==='client'&&WS_CUSTOMER_KINDS.includes(item.data?.kind);}
function wsRankOf(item,today){
  // 서버가 정한 CRM 긴급 대기 순서(0 급함 · 1 신규 · 2 검토 중 …)를 그대로 쓴다(검수 GC8).
  if(item.kind==='crm'){const p=Number(item.crm?.priority);return Number.isInteger(p)&&p>=0?p:1;}
  const soon=Boolean(item.due)&&item.due<=today;
  if(wsCustomerWaiting(item))return soon||item.data?.status==='overdue'?0:1;
  if(item.group==='clients'&&item.data?.group==='review')return 1;
  if(item.group==='messenger'&&item.reasons.some(reason=>['reply','review','recovery'].includes(reason)))return 1;
  return soon?2:3;
}
function wsWaitLabel(hours){
  const h=Math.floor(Number(hours||0));
  if(!Number.isFinite(h)||h<=0)return '';
  if(h>=24){const d=Math.floor(h/24),rem=h%24;return rem?`${d}일 ${rem}시간 지연`:`${d}일 지연`;}
  return `${h}시간 대기`;
}
function wsWhy(item,today){
  const due=wsDueText(item.due,today);
  if(item.kind==='crm'){const w=wsWaitLabel(item.crm?.waitingHours);return [item.crm?.customerName,w,due].filter(Boolean).join(', ');}
  if(item.kind==='client')return [item.data?.projectTitle,wsCustomerWaiting(item)?'고객이 기다려요':item.data?.group==='review'?'검토할 차례':item.data?.statusLabel,due||(item.data?.status==='overdue'?'기한 지남':'')].filter(Boolean).join(' · ');
  if(item.kind==='chat'){const r=item.reasons;const why=r.includes('review')?'검토할 차례':r.includes('reply')?'받을지 답할 차례':r.includes('recovery')?'검토자를 다시 정할 차례':'';return [why,item.task.createdBy?.name?`${item.task.createdBy.name} 님이 맡김`:'',due].filter(Boolean).join(' · ');}
  if(item.kind==='schedule')return !item.due?'일정 미정':item.due<today?`${wsShortDate(item.due)} 지남`:item.due===today?'오늘 일정':`${wsShortDate(item.due)} 일정`;
  if(item.kind==='tip')return ['시안을 골라 주세요',item.time?`${item.time} 공유`:''].filter(Boolean).join(' · ');
  return '';
}
function workspaceTurnModel(){
  wsTurnIdentity();
  const today=wsKstDate(),week=wsKstDate(6),items=[],notes=[],groups={},uid=state.user?.id;
  const gate=(group,status)=>{groups[group]=wsCan(group)?status():'hidden';return groups[group]==='ready';};
  if(gate('crm',()=>workspaceTurn.crm.status==='hidden'?'hidden':workspaceTurn.crm.data?'ready':workspaceTurn.crm.status==='failed'?'failed':'loading')){
    const validRooms=new Set(WS_ROOMS.map(r=>r.id));
    for(const row of workspaceTurn.crm.data.items||[]){
      if(!row?.id)continue;
      const room=validRooms.has(row.room)?row.room:'desk';
      items.push({group:'crm',kind:'crm',room,key:`crm:${row.id}`,crm:row,title:row.title||'고객 대기 건',due:wsDay(row.dueDate),since:String(row.waitingSince||''),time:wsWaitLabel(row.waitingHours)||wsShortDate(row.dueDate)});
    }
  }
  if(gate('tips',()=>tipShares.data?'ready':tipShares.error||tipShares.readFailed?'failed':'loading')){
    for(const row of tipShares.data.rows||[]){
      const base={group:'tips',kind:'tip',room:'desk',key:`tip:${row.row}`,row,title:row.summary||'요약이 없어요.',ctx:row.note||'',due:'',since:String(row.sharedAt||''),time:wsShortDate(row.sharedAt)||(typeof tipDate==='function'?tipDate(row.sharedAt):'')};
      if(row.decidable&&!row.pending)items.push(base);
      else if(row.pending&&!row.pending.claimed)notes.push(base);
    }
  }
  if(gate('clients',()=>workspaceTurn.clients.status==='hidden'?'hidden':workspaceTurn.clients.data?'ready':workspaceTurn.clients.status==='failed'?'failed':'loading')){
    for(const item of workspaceTurn.clients.data.items||[]){
      const mine=item.group==='review'?item.reviewerId===uid:['reply','next'].includes(item.group)&&item.ownerId===uid;
      if(!mine||!item.id)continue;
      items.push({group:'clients',kind:'client',room:'pulse',key:`client:${item.id}`,data:item,title:item.title||'고객 일',due:wsDay(item.dueDate),since:String(item.updatedAt||item.createdAt||''),time:wsShortDate(item.dueDate)});
    }
  }
  if(gate('messenger',()=>workspaceTurn.messenger.status==='hidden'?'hidden':workspaceTurn.messenger.data?'ready':workspaceTurn.messenger.status==='failed'?'failed':'loading')){
    const D=workspaceTurn.messenger.data,seen=new Map();
    for(const reason of ['reply','review','due','recovery'])for(const task of D.today?.groups?.[reason]||[]){if(!task?.id)continue;if(!seen.has(task.id))seen.set(task.id,{task,reasons:[]});seen.get(task.id).reasons.push(reason);}
    const add=(task,reasons)=>items.push({group:'messenger',kind:'chat',room:'lounge',key:`chat:${task.id}`,task,reasons,title:task.title||'대화 속 할 일',due:wsDay(task.dueDate),since:String(task.createdAt||''),time:wsShortDate(task.dueDate)});
    for(const {task,reasons} of seen.values())add(task,reasons);
    for(const task of D.remaining?.groups?.upcoming||[]){
      if(!task?.id||seen.has(task.id))continue;seen.set(task.id,{task,reasons:['upcoming']});
      const due=wsDay(task.dueDate);if(due&&due<=week)add(task,['upcoming']);
    }
  }
  if(gate('schedule',()=>typeof wa!=='undefined'&&wa.mine?'ready':typeof wa!=='undefined'&&wa.mineError?'failed':'loading')){
    const companies=waMineVisibleCompanies();
    for(const row of wa.mine.items||[]){
      if(!companies.includes(row.company))continue;
      const due=wsDay(row.date);
      const entry={group:'schedule',kind:'schedule',room:row.company==='PATH'?'path':'shift',key:`work:${row.id}`,row,title:row.title||'제목 없는 일정',due,since:'',time:wsShortDate(row.date)||'일정 미정'};
      if(due&&due<=today)items.push(entry);else notes.push(entry);
    }
  }
  if(gate('sns',()=>snsSimple.data?'ready':snsSimple.errorStatus===403?'hidden':snsSimple.error?'failed':'loading')&&typeof ssReviewSplit==='function'){
    const D=snsSimple.data,{waiting,late}=ssReviewSplit(D);
    for(const [list,isLate] of [[late,true],[waiting,false]])for(const review of list){
      const handles=[...new Set((review.plates||[]).map(plate=>plate.handle).filter(Boolean))];
      notes.push({group:'sns',kind:'sns',room:wsSnsRoom(review,D.accounts),key:`sns:${review.postId}:${review.at}`,review,late:isLate,title:review.title||'제목 없는 게시물',ctx:handles.join(' · '),time:String(review.at||'').slice(11,16)});
    }
  }
  const skipped=typeof workspaceInbox!=='undefined'&&Array.isArray(workspaceInbox.skipped)?workspaceInbox.skipped:[];
  for(const item of items){item.rank=wsRankOf(item,today);item.why=wsWhy(item,today);item.late=Boolean(item.due)&&item.due<today;}
  const later=key=>skipped.indexOf(key);
  items.sort((a,b)=>later(a.key)-later(b.key)||a.rank-b.rank||(a.due||'9999').localeCompare(b.due||'9999')||(a.since||'9999').localeCompare(b.since||'9999')||a.key.localeCompare(b.key));
  return {items,notes,groups,total:items.length,today};
}
// 확인 중 · 못 불러옴 · 없음을 인사 · 1순위 카드 · 받은편지함 머리 · 목록 · 상세가 같은 말로 쓴다(설계 13절 같은 말 규칙). SNS 검토는 내 차례가 아니라 세지 않는다.
function wsTurnState(model,groups=WS_TURN_GROUPS){
  const shown=groups.filter(group=>WS_TURN_GROUPS.includes(group)&&model.groups[group]&&model.groups[group]!=='hidden');
  return {failed:shown.filter(group=>model.groups[group]==='failed'),loading:shown.filter(group=>model.groups[group]==='loading')};
}

function workspaceTurnTotal(){try{return state.user?workspaceTurnModel().total:0;}catch{return 0;}}
function wsRoomCount(model,room){return model.items.filter(item=>item.room===room).length;}
function wsRoomEnabled(room){
  if(!state.user)return false;
  if(room.id==='lounge')return true;
  if(isAdmin())return true;
  const access=typeof waAccess==='function'?waAccess():{companies:[]};
  if(room.id==='desk')return (typeof waFeature==='function'&&(waFeature('production')||waFeature('social')))||wsCan('tips');
  const feature={lab:'teaching',shift:'lectures',pulse:'clients',path:'path'}[room.id];
  return (access.companies||[]).includes(room.co)||(typeof waFeature==='function'&&waFeature(feature));
}
// ── 사무실(12-13 유호님 「응, 옮겨 지어」, 설계 워크스페이스_클라이언트_설계_20261213.md 3.2) ──
// 받은편지함 짜임에 속성 칸을 더한 세 칸이다. 목록(내 차례와 알아 둘 것 두 갈래), 자세히(고른 일 하나와 그 일의 동작), 속성(1280 이상, 그 아래는 자세히 맨 위).
// 과녁 규칙: 글쇠와 오른쪽 클릭 메뉴는 자세히 칸이 그린 일의 키(data-ws-detail-key)가 고른 키와 같을 때 그 칸 안의 보이는 단추를 누르는 길로만 나간다.
// 선택 규칙: workspaceInbox.sel은 사용자 사건 처리기와 그 요청의 응답 안에서만 바뀐다(처음 고름 한 번만 예외). 그리기는 읽기만 한다.
// 층 규칙: 위에 무언가 열려 있는지는 workspace.js의 wsLayerOpen() 하나로 본다.
const WS_BANDS=['급한 일','답을 기다리는 사람','오늘 챙길 일','나머지'];
const WS_NOTE_BANDS=[['tips','방금 고른 시안','공유 게시물 화면'],['schedule','다가오는 일정','SHIFT와 PATH 화면'],['sns','AI가 확인 중인 SNS','SNS 화면']];
const WS_NOTE_LIMIT=40;
const WS_KEY_GROUP={crm:'crm',tip:'tips',client:'clients',chat:'messenger',work:'schedule',sns:'sns'};
// 글쇠가 누르는 단추(과녁 규칙). 「다음 일」은 일의 동작이 아니라 Ctrl Enter가 누르지 않는다.
const WS_KEY_ACT='#ws-inbox-detail-body .ws-dpad .ws-acts :is(.ws-btn-primary,.ws-btn-decide):not([data-action="ws-queue-next"])';
const WS_KEY_SKIP='#ws-inbox-dbar [data-action="ws-queue-skip"]';
const WS_KEY_REPLY='#ws-inbox-detail-body .ws-dpad :is([data-action="ws-crm-copy"],[data-action="ws-chat-open"])';

function wsSourceText(item){
  if(item.kind==='crm')return item.crm?.kind==='inquiry'?'홈페이지 문의':item.crm?.kind==='path_case'?'라이프 유학 상담':'고객 리마인더';
  if(item.kind==='tip')return '공유하신 게시물 시안';
  if(item.kind==='client')return '마케팅 고객 일';
  if(item.kind==='chat')return '메신저 할 일';
  if(item.kind==='schedule')return item.row?.company==='PATH'?'라이프 정착 일정':'SHIFT 강의 일정';
  return 'SNS 검토';
}
function wsSourceMark(item){return item.kind==='client'?workspaceCompanyMark('PULSE'):item.kind==='schedule'?workspaceCompanyMark(item.row?.company):item.kind==='sns'&&item.room==='lab'?workspaceCompanyMark('LAB'):'';}
function wsKindGlyph(item){return {crm:'people',tip:'tip',client:'file',chat:'chat',schedule:'calendar',sns:'sns'}[item?.kind]||'inbox';}
// 사무실의 「아카데미」 방은 오프라인 한국어 교육 보관(12-12)으로 숨긴다. 그 방에 모이던 LAB 문의와 SNS 일은 전체 목록에 그대로 남는다.
function wsOfficeRooms(){return WS_ROOMS.filter(room=>!(room.id==='lab'&&typeof waEntryArchived==='function'&&waEntryArchived('teaching')));}
function wsOfficeRoomKnown(room){return wsOfficeRooms().some(entry=>entry.id===room);}
function wsOfficeRoom(){return wsOfficeRooms().some(room=>room.id===wsOffice.room)?wsOffice.room:'';}
// 아직 받는 중이거나 못 받은 방은 수를 말하지 않는다(0이라는 뜻이 아니다)
function wsRoomWait(model,room,enabled=true){
  if(!enabled)return '';
  const {failed,loading}=wsTurnState(model,WS_ROOM_GROUPS[room.id]||[]);
  return loading.length?'확인 중':failed.length?'일부 못 읽음':'';
}

// ── 줄 한 개: 이름표, 제목, 오른쪽 위 「언제」 한 곳, 둘째 줄의 누가와 왜 ──
// 늦음 판정 하나를 줄의 빨강과 상태줄 수(workspace.js workspaceStatusTurn)가 함께 쓴다: 기한이 오늘보다 앞, 고객 일의 기한 넘김, 고객 대기 24시간 이상.
function wsIsLate(item,today=wsKstDate()){
  if(!item)return false;
  if(item.kind==='crm'&&Number(item.crm?.waitingHours||0)>=24)return true;
  if(item.kind==='client'&&item.data?.status==='overdue')return true;
  return Boolean(item.due)&&item.due<today;
}
function wsWho(item){
  if(item.kind==='crm')return {name:String(item.crm?.customerName||''),id:String(item.crm?.customerId||item.crm?.customerName||'')};
  if(item.kind==='client')return {name:String(item.data?.customerName||''),id:String(item.data?.projectId||''),org:true};
  if(item.kind==='chat')return {name:String(item.task?.createdBy?.name||''),id:String(item.task?.createdBy?.id||'')};
  return {name:'',id:''};
}
// wsWhy에서 기한과 대기 글을 뺀 판: 같은 날짜를 한 줄에 두 번 쓰지 않는다
function wsWhyShort(item){
  if(item.kind==='crm'||item.kind==='schedule')return wsSourceText(item);
  if(item.kind==='client'){const data=item.data||{};return wsCustomerWaiting(item)?'고객이 기다립니다':data.group==='review'?'검토할 차례':String(data.statusLabel||'');}
  if(item.kind==='chat'){const r=item.reasons||[];return r.includes('review')?'검토할 차례':r.includes('reply')?'받을지 답할 차례':r.includes('recovery')?'검토자를 다시 정할 차례':r.includes('due')?'기한이 된 일':'다가오는 일';}
  if(item.kind==='tip')return item.row?.pending&&typeof tipChoiceLabel==='function'?`${tipChoiceLabel(item.row.pending.to)} 정했습니다`:'시안을 골라 주세요';
  if(item.kind==='sns')return item.late?'나갈 시각이 지났습니다':'AI가 확인 중';
  return '';
}
function wsRowWho(item){
  const who=wsWho(item);if(who.name)return who.name;
  if(item.kind==='client')return String(item.data?.projectTitle||'');
  if(item.kind==='sns')return String(item.ctx||'');
  return '';
}
function wsWhen(item,today){
  if(item.kind==='crm')return wsWaitLabel(item.crm?.waitingHours)||wsDueText(item.due,today);
  if(item.kind==='schedule')return wsWhy(item,today);
  if(item.kind==='tip')return item.time?`${item.time} 공유`:'';
  if(item.kind==='sns')return String(item.time||'');
  return wsDueText(item.due,today);
}
function wsRowLead(item){
  if(item.kind==='crm'&&item.crm?.kind==='path_case')return `<span class="ws-av is-kind" aria-hidden="true">${workspaceShellGlyph('student')}</span>`;
  const who=wsWho(item);
  if(who.name)return workspaceAvatar(who.name,{id:who.id,org:Boolean(who.org)});
  return `<span class="ws-av is-kind" aria-hidden="true">${wsSourceMark(item)||workspaceShellGlyph(wsKindGlyph(item))}</span>`;
}
function wsRowAt(item){
  if(item.kind==='crm')return item.crm?.waitingSince||'';
  if(item.kind==='chat')return item.task?.message?.createdAt||item.task?.createdAt||'';
  if(item.kind==='client')return item.data?.createdAt||'';
  return '';
}
// 둘째 줄의 말: 그 사람이 남긴 글의 앞부분(문의, 할 일을 맡긴 메시지, 고객의 말). 남긴 글이 없는 일은 왜 내 차례인지를 쓴다
function wsRowSay(item){
  const text=item.kind==='crm'?item.crm?.summary:item.kind==='chat'?item.task?.message?.body:item.kind==='client'?item.data?.text:'';
  const line=String(text||'').replace(/\s+/g,' ').trim();
  return line?Array.from(line).slice(0,140).join(''):wsWhyShort(item);
}
// 줄 한 개(시안 셋째 판): 오른쪽 위는 받은 때, 둘째 줄은 누가와 남긴 말, 오른쪽 아래는 언제까지(늦으면 붉게).
// 「나머지」와 「나중에 볼 일」 띠의 줄은 제목을 한 단 낮춰 급한 줄과 무게를 가른다(맹검 12-13: 급한 일과 나머지의 위계가 없다)
function wsRowHtml(item,{selected=false,tab=false,today=wsKstDate(),note=false,quiet=false}={}){
  const late=note?Boolean(item.late):wsIsLate(item,today),at=wsAtText(wsRowAt(item),today),when=wsWhen(item,today),who=wsRowWho(item),say=wsRowSay(item);
  return `<button type="button" class="ws-row${note?' is-note':''}${quiet?' is-quiet':''}" data-action="ws-inbox-select" data-key="${escape(item.key)}" tabindex="${tab?0:-1}"${selected?' aria-current="true"':''} aria-controls="ws-inbox-detail">${wsRowLead(item)}<span class="ws-r-main"><span class="ws-r1"><span class="ws-rt">${escape(item.title)}</span>${at?`<span class="ws-rat">${escape(at)}</span>`:''}</span><span class="ws-r2"><span class="ws-rp">${who?`<b>${escape(who)}</b>`:''}${escape(say)}</span>${when?`<span class="ws-rtime${late?' is-late':''}">${escape(when)}</span>`:''}</span></span>${late?'<span class="sr-only">, 늦은 일</span>':''}</button>`;
}

// ── 결재할 안건 줄(설계 3.2 결재판 규칙). quick-decisions.js는 고치지 않고 그 전역 함수만 읽는다 ──
function wsQdInfo(){
  if(typeof qdAllowed!=='function'||typeof qdState==='undefined'||!qdAllowed())return {allowed:false,free:true,got:true,failed:false,n:0};
  const free=typeof qdRoomFree!=='function'||qdRoomFree(),data=qdState.data,n=data&&typeof qdRemaining==='function'?qdRemaining():0;
  return {allowed:true,free,got:Boolean(data)||Boolean(qdState.error),failed:!data&&Boolean(qdState.error)||Boolean(data?.partial)&&n===0,n};
}
// 남은 안건이 있을 때만 줄을 세운다. 결재 줄을 고른 채 0건이 되면 「오늘 결재 끝」으로 남기고, 다른 줄로 옮기면 없앤다.
function wsQdShown(qd=wsQdInfo()){return qd.allowed&&qd.free&&!qd.failed&&(qd.n>0||workspaceInbox.sel==='qd'&&Boolean(qdState.data));}
function wsQdRowHtml(qd,{selected=false,tab=false}={}){
  const done=qd.n<1;
  return `<button type="button" class="ws-row is-qd${done?' is-done':''}" data-action="ws-inbox-select" data-key="qd" tabindex="${tab?0:-1}"${selected?' aria-current="true"':''} aria-controls="ws-inbox-detail"><span class="ws-av is-kind" aria-hidden="true">${workspaceShellGlyph(done?'check':'stamp')}</span><span class="ws-r-main"><span class="ws-r1"><span class="ws-rt">${done?'오늘 결재 끝':`결재할 안건 <span class="ws-num">${qd.n}</span>건`}</span>${done?'':'<span class="ws-rtime">오늘</span>'}</span><span class="ws-r2"><span class="ws-rp">${done?'오늘 결재할 안건을 모두 마쳤습니다':'열어서 승인하거나 반려합니다'}</span></span></span></button>`;
}
function wsOfficeQdEnsure(force=false){
  if(typeof ensureQuickDecisions!=='function'||typeof qdAllowed!=='function'||!qdAllowed())return;
  let pending=null;try{pending=ensureQuickDecisions(force?{force:true}:{});}catch{return;}
  if(pending&&typeof pending.then==='function')pending.then(()=>{if(typeof state!=='undefined'&&state.user&&state.tab==='home')workspaceTurnPaint();},()=>{});
}
// 결재판이 제 안을 다시 칠하면(qdPaint) 줄의 수와 끝 상태를 맞춘다. 결재판 뿌리는 그대로 두고 안쪽만 바뀌므로 관찰자가 남는다.
function wsOfficeQdWatch(){
  if(typeof document==='undefined'||typeof document.querySelector!=='function')return;
  const root=document.querySelector('#ws-inbox-detail [data-qd-root]');
  if(root===wsO.qdRoot)return;
  wsO.qdObserver?.disconnect?.();wsO.qdObserver=null;wsO.qdRoot=root||null;
  if(!root||typeof MutationObserver!=='function')return;
  wsO.qdObserver=new MutationObserver(()=>{
    if(wsO.qdQueued)return;wsO.qdQueued=true;
    const run=()=>{wsO.qdQueued=false;if(typeof state!=='undefined'&&state.user&&state.tab==='home')workspaceTurnPaint();};
    if(typeof requestAnimationFrame==='function')requestAnimationFrame(run);else setTimeout(run,0);
  });
  wsO.qdObserver.observe(root,{childList:true,subtree:true});
}

// ── 목록에 보이는 줄 ──
function wsOfficeView(){return workspaceInbox.view==='notes'?'notes':'turn';}
function wsOfficeTurnGroups(room=wsOfficeRoom()){return room?(WS_ROOM_GROUPS[room]||[]).filter(group=>WS_TURN_GROUPS.includes(group)):WS_TURN_GROUPS;}
function wsOfficeNoteGroups(room=wsOfficeRoom()){const all=WS_NOTE_BANDS.map(([group])=>group);return room?all.filter(group=>(WS_ROOM_GROUPS[room]||[]).includes(group)):all;}
// 권한 밖(hidden) 묶음은 갈래 수, 띠, 속성, 상태줄 어디에도 들어가지 않는다
function wsGroupsState(model,groups){const shown=groups.filter(group=>model.groups[group]&&model.groups[group]!=='hidden');return {failed:shown.filter(group=>model.groups[group]==='failed'),loading:shown.filter(group=>model.groups[group]==='loading')};}
function wsOfficeLists(model){
  const room=wsOfficeRoom(),mine=item=>!room||item.room===room,notes=model.notes.filter(mine);
  // 알아 둘 것은 묶음 차례(시안, 일정, SNS)로 서고, 묶음마다 앞의 40개만 그린다. J와 K도 그려진 줄 안에서만 움직인다.
  const shown=WS_NOTE_BANDS.flatMap(([group])=>notes.filter(note=>note.group===group).slice(0,WS_NOTE_LIMIT));
  return {room,turn:model.items.filter(mine),notes,shown};
}
function wsOfficeTurnRows(model,qd=wsQdInfo()){return [...(wsQdShown(qd)?['qd']:[]),...wsOfficeLists(model).turn.map(item=>item.key)];}
function wsOfficeRows(model,qd){return wsOfficeView()==='notes'?wsOfficeLists(model).shown.map(item=>item.key):wsOfficeTurnRows(model,qd);}
function wsOfficeFind(model,key){return key?model.items.find(item=>item.key===key)||model.notes.find(item=>item.key===key)||null:null;}
function wsOfficeHas(model,key){return key==='qd'?wsQdShown():Boolean(wsOfficeFind(model,key));}
function wsKeyGroup(key){return WS_KEY_GROUP[String(key||'').split(':')[0]]||'';}
function wsFindItem(key){try{return wsOfficeFind(workspaceTurnModel(),key);}catch{return null;}}
function wsOfficePosOf(key){try{return wsOfficeRows(workspaceTurnModel()).indexOf(key);}catch{return -1;}}
// 「다음 일」: 고른 줄의 다음 줄. 고른 일이 목록에서 빠졌으면 그 일이 있던 자리의 줄.
function wsOfficeNextKey(rows,key){
  if(!rows.length)return '';
  const at=rows.indexOf(key);
  if(at>=0)return rows[at+1]||'';
  if(key&&wsO.selPos>=0)return rows[Math.min(rows.length-1,wsO.selPos)]||'';
  return rows[0];
}

// ── 선택의 수명(설계 3.2 표) ──
function wsOfficeTimer(){
  if(typeof setTimeout!=='function')return;
  if(typeof clearTimeout==='function')clearTimeout(wsO.timer);
  wsO.timer=setTimeout(()=>{if(typeof state!=='undefined'&&state.user&&state.tab==='home')workspaceTurnPaint();},3100);
  wsO.timer?.unref?.();
}
// 사무실에 들어옴: 고른 일이 모델에 있으면 그대로, 그 묶음을 다 읽었는데 없으면 비운다. 비었으면 처음 고름을 켠다.
function wsOfficeEnter({keepDetail=false}={}){
  wsO.openedAt=Date.now();wsO.armed=wsClientMode()!=='phone';
  if(!keepDetail)workspaceInbox.detail=false;
  const sel=workspaceInbox.sel;
  if(sel){
    let model=null;try{model=workspaceTurnModel();}catch{}
    if(model&&sel==='qd'){const qd=wsQdInfo();if(!qd.allowed||!qd.free||qd.got&&qd.n<1)workspaceInbox.sel='';}
    else if(model&&!wsOfficeFind(model,sel)&&!['loading','failed'].includes(model.groups[wsKeyGroup(sel)]))workspaceInbox.sel='';
  }
  if(!workspaceInbox.sel)workspaceInbox.firstPick=true;
  wsOfficeTimer();wsOfficeQdEnsure();
}
// 처음 고름(넓은 화면만): 보이는 묶음의 첫 읽기가 끝나고 결재 자료도 받았거나 못 받았을 때, 또는 연 뒤 3초가 지났고 내 차례에 줄이 있을 때
// 내 차례의 첫 줄(결재 줄이 있으면 그 줄)을 한 번 고른다. 내 차례가 비면 알아 둘 것으로 넘어가지 않는다.
function wsOfficeFirstPick(model){
  if(workspaceInbox.sel){workspaceInbox.firstPick=false;return;}
  if(!workspaceInbox.firstPick||!wsO.armed||wsClientMode()==='phone')return;
  const qd=wsQdInfo(),rows=wsOfficeTurnRows(model,qd),{loading}=wsTurnState(model,wsOfficeTurnGroups());
  const ready=!loading.length&&(!qd.allowed||!qd.free||qd.got),late=wsO.openedAt>0&&Date.now()-wsO.openedAt>=3000&&rows.length>0;
  if(!ready&&!late)return;
  workspaceInbox.firstPick=false;
  if(rows.length){workspaceInbox.view='turn';workspaceInbox.sel=rows[0];}
}
// 수정 요청 칸에 적던 글은 키마다 남겨 두었다가 그 일의 폼을 다시 열면 채운다(보내기 성공, 그만두기, 계정 바뀜에 지운다)
function wsOfficeSaveDraft(){
  const key=workspaceInbox.noteFor,field=typeof document!=='undefined'?document.getElementById?.('ws-client-note'):null;
  if(!key||!field)return;
  const value=String(field.value||'');
  if(value.trim())workspaceInbox.drafts[key]=value;else delete workspaceInbox.drafts[key];
}
function wsOfficeFillDraft(){
  const key=workspaceInbox.noteFor,field=key&&typeof document!=='undefined'?document.getElementById?.('ws-client-note'):null;
  if(field&&!field.value&&workspaceInbox.drafts?.[key])field.value=workspaceInbox.drafts[key];
  // 답장 칸은 AI 초안을 처음 글로 그리고, 고쳐 쓴 글은 그린 뒤에 채운다(그린 HTML에 넣지 않아 바깥 그리기가 글 쓰는 중으로 잘못 보지 않는다)
  const reply=typeof document!=='undefined'?document.getElementById?.('ws-reply'):null,saved=reply?workspaceInbox.replies?.[reply.dataset?.key||'']:undefined;
  if(reply&&typeof saved==='string'&&reply.value===reply.defaultValue)reply.value=saved;
}
function wsOfficeSaveReply(field){
  const key=field?.dataset?.key||'';if(!key)return;
  if(!workspaceInbox.replies)workspaceInbox.replies={};
  if(field.value===field.defaultValue)delete workspaceInbox.replies[key];else workspaceInbox.replies[key]=String(field.value);
}
function wsOfficeSelect(key,{paint=true,open=false,focus=''}={}){
  key=String(key||'');
  const changed=key!==workspaceInbox.sel;
  if(changed){wsOfficeSaveDraft();workspaceInbox.noteFor='';workspaceInbox.chatConfirm='';}
  workspaceInbox.sel=key;workspaceInbox.firstPick=false;
  const phone=wsClientMode()==='phone';
  if(open&&key){
    if(phone&&!workspaceInbox.detail)wsO.listY=wsOfficeListY();
    workspaceInbox.detail=true;
    if(phone)wsDetailHistory(true,key);
  }else if(phone&&workspaceInbox.detail&&key)wsDetailHistory(true,key);
  if(paint)wsOfficePaint(undefined,{user:true,focus});
  // 휴대폰은 창이 스크롤하므로 자세히를 열 때와 자세히 안에서 다른 일로 넘어갈 때(다음 일, 나중에) 맨 위로 올린다
  if(key&&phone&&(open||changed&&workspaceInbox.detail))workspaceScrollTop();
}
// 방을 고름(사용자의 손): 그 방 내 차례의 첫 줄, 없으면 비운다
function wsOfficePickRoom(room,{paint=true}={}){
  wsOffice.room=wsOfficeRoomKnown(room)?room:'';
  workspaceInbox.view='turn';
  let rows=[];try{rows=wsOfficeRows(workspaceTurnModel());}catch{}
  wsOfficeSelect(rows[0]||'',{paint});
}
// 갈래를 바꿈(사용자의 손): 그 갈래에 있으면 그대로, 없으면 그 갈래의 첫 줄, 없으면 비운다
function wsOfficeSetView(view){
  const next=view==='notes'?'notes':'turn';
  if(next!==wsOfficeView()){
    workspaceInbox.view=next;
    let rows=[];try{rows=wsOfficeRows(workspaceTurnModel());}catch{}
    wsOfficeSelect(rows.includes(workspaceInbox.sel)?workspaceInbox.sel:rows[0]||'');
  }
  document.querySelector?.(`[data-action="ws-office-view"][data-view="${next}"]`)?.focus?.({preventScroll:true});
}
// 휴대폰 자세히 칸의 기록(설계 3.5): 지금 기록이 자세히 칸이면 바꾸고, 아니면 하나 쌓는다. 닫을 때 지금 기록이 그 칸이면 뒤로 간다.
function wsDetailHistory(open,key=''){
  if(typeof history==='undefined'||typeof history.pushState!=='function'||typeof location==='undefined')return;
  const here=typeof history.state?.wsDetail==='string';
  try{
    if(open){const data={...(history.state&&typeof history.state==='object'?history.state:{}),wsDetail:key};if(here)history.replaceState(data,'',location.href);else history.pushState(data,'',location.href);}
    else if(here)history.back();
  }catch{}
}
// 휴대폰 목록의 읽던 자리: 자세히를 열 때 재 두고, 목록으로 돌아오면 되돌린다(#main과 창 어느 쪽이 스크롤하든)
function wsOfficeListY(){const main=typeof document!=='undefined'?document.getElementById?.('main'):null;return {main:Number(main?.scrollTop)||0,win:typeof window!=='undefined'?Number(window.scrollY)||0:0};}
function wsOfficeListBack(){
  const y=wsO.listY;wsO.listY=null;if(!y)return;
  const main=typeof document!=='undefined'?document.getElementById?.('main'):null;
  if(main)main.scrollTop=y.main;
  if(typeof window!=='undefined')window.scrollTo?.(0,y.win);
}
function wsOfficeCloseDetail(){
  workspaceInbox.detail=false;wsOfficeSaveDraft();
  if(typeof history!=='undefined'&&typeof history.state?.wsDetail==='string'){wsO.focus='row';try{history.back();return;}catch{}}
  const y=wsO.listY;
  wsOfficePaint(undefined,{user:true});
  wsOfficeListBack();wsOfficeFocusRow(workspaceInbox.sel,{scroll:!y});
}
function wsOfficeMove(step){
  let model;try{model=workspaceTurnModel();}catch{return;}
  const rows=wsOfficeRows(model);if(!rows.length)return;
  const sel=workspaceInbox.sel,at=rows.indexOf(sel);
  // 고른 일이 목록에서 빠졌으면 그 줄이 있던 자리에서 위아래로 간다
  const next=at>=0?Math.max(0,Math.min(rows.length-1,at+step)):sel&&wsO.selPos>=0?(step>0?Math.min(rows.length-1,wsO.selPos):Math.max(0,Math.min(rows.length-1,wsO.selPos-1))):step>0?0:rows.length-1;
  if(at>=0&&rows[next]===sel){wsOfficeFocusRow(sel);return;}
  wsOfficeSelect(rows[next],{focus:'row'});
}
function wsOfficeFocusRow(key,{scroll=true}={}){
  if(!key||typeof document==='undefined'||typeof document.querySelector!=='function')return false;
  const row=document.querySelector(`#ws-inbox-body .ws-row[data-key="${wsCss(key)}"]`);if(!row)return false;
  row.focus?.({preventScroll:true});if(scroll)row.scrollIntoView?.({block:'nearest'});
  return true;
}
function wsOfficeFocusDetail(){
  if(typeof document==='undefined')return;
  const target=document.getElementById?.('ws-client-note')||document.querySelector?.('#ws-inbox-detail-body [data-qd-root] [data-qd-focus]')||document.getElementById?.('ws-detail-title');
  target?.focus?.({preventScroll:true});
}

// ── 목록 칸 ──
function wsBandHtml(label,n,extra=''){return `<div class="ws-grp${extra?' '+extra:''}"><span>${escape(label)}</span><span class="ws-n">${n}</span></div>`;}
function wsListEmptyHtml(st,room,notes){
  const title=st.loading.length?wsLoadingTitle(st.loading):st.failed.length?'일부를 불러오지 못했습니다':notes?'알아 둘 것이 없습니다':room?'이 업무에는 지금 내 차례인 일이 없습니다':'지금 내 차례인 일이 없습니다';
  const lead=st.loading.length?wsWaitText(st.loading):st.failed.length?'0개라는 뜻이 아닙니다. 위에서 다시 읽기를 눌러 주세요.':'새 일이 오면 여기에 올라옵니다.';
  return `<div class="ws-lempty"><b>${escape(title)}</b><span>${escape(lead)}</span></div>`;
}
function wsOfficeOpsApprovalLine(){
  if(wsOfficeRoom()||wsDemo())return '';
  if(typeof isAdmin!=='function'||!isAdmin()||typeof opsApprovalsPendingCount!=='function')return '';
  const pending=opsApprovalsPendingCount();
  if(!(pending>0))return '';
  return `<a class="ws-o-ops" href="/?tab=ops-approvals" data-action="tab" data-tab="ops-approvals" data-ws-ops-approval data-ws-ops-pending="${pending}"><i class="ws-sq is-y" aria-hidden="true"></i><span>운영 승인함에 결정할 항목 <b class="ws-num">${pending}</b>건</span>${workspaceShellGlyph('chev')}</a>`;
}
// 운영 요약이 새로 오면(workspace.js refreshWorkspaceSummary) 사무실을 다시 칠한다. 바뀐 칸만 갈고, 누르는 동안에는 뗀 뒤로 미룬다.
function wsOfficeSyncAdminRow(){if(typeof state!=='undefined'&&state.user&&state.tab==='home')workspaceTurnPaint();}
// 오늘 나가는 SNS와 운영 상태: SNS를 볼 수 있는 사람에게만, SNS 화면과 같은 자료로
function wsOfficeExtraHtml(){
  if(!wsCan('sns')||typeof snsSimple==='undefined'||!snsSimple.data)return '';
  const D=snsSimple.data,tonight=D.tonight||[],H=D.health||{};
  const slots=new Map();for(const row of tonight){const key=row.time||'시각 미정';slots.set(key,(slots.get(key)||0)+1);}
  const late=typeof ssReviewSplit==='function'?ssReviewSplit(D).late.length:0;
  const going=tonight.length?`<h3>오늘 나가는 SNS 게시물 <span class="ws-num">${tonight.length}</span>개</h3><div class="ws-going">${[...slots.entries()].sort((a,b)=>a[0].localeCompare(b[0])).map(([time,n])=>`<a href="/?tab=social&section=today" data-action="wa-open" data-tab="social" data-section="today"><span class="ws-mono">${escape(time)}</span><span><b class="ws-num">${n}</b>개</span></a>`).join('')}</div>`:'<h3>오늘 나가는 SNS 게시물이 없습니다</h3>';
  const health=[['예약 문제',`${(D.problems||[]).length}건`,(D.problems||[]).length>0],['시각 지난 검토',`${late}개`,late>0],['오늘 자료를 모은 계정',`${Number(H.collectOk)||0} / ${Number(H.collectTotal)||0}`,false],['다시 연결할 계정',`${Number(H.needsReconnect)||0}개`,Number(H.needsReconnect)>0]];
  return `${going}<h3>운영 상태</h3><dl class="ws-health">${health.map(([label,value,warn])=>`<div><dt>${escape(label)}</dt><dd class="${warn?'is-warn':''}">${escape(value)}</dd></div>`).join('')}</dl>`;
}
function wsOfficeListParts(model,qd=wsQdInfo()){
  const {room,turn,notes}=wsOfficeLists(model),view=wsOfficeView(),today=model.today,sel=workspaceInbox.sel;
  const ts=wsGroupsState(model,wsOfficeTurnGroups(room)),ns=wsGroupsState(model,wsOfficeNoteGroups(room)),shown=wsQdShown(qd);
  // 받는 중이면 수를 말하지 않고, 못 읽은 묶음이 있는데 받은 줄이 없으면 0이라 하지 않는다(목록의 「0개라는 뜻이 아닙니다」와 같은 말)
  const count=(st,n)=>st.loading.length?'확인 중':st.failed.length&&!n?'못 읽음':String(n);
  const seg=`<div class="ws-seg" role="group" aria-label="목록 갈래">${[['turn','내 차례',count(ts,turn.length)],['notes','알아 둘 것',count(ns,notes.length)]].map(([id,label,n])=>`<button type="button" data-action="ws-office-view" data-view="${id}" aria-pressed="${view===id}">${id==='turn'&&Number(n)>0?'<i class="ws-sq is-y" aria-hidden="true"></i>':''}${label} <span class="ws-n">${n}</span></button>`).join('')}</div>`;
  const options=[`<option value=""${room?'':' selected'}>모든 업무</option>`,...wsOfficeRooms().map(entry=>{
    const enabled=wsRoomEnabled(entry),wait=wsRoomWait(model,entry,enabled),n=enabled?wsRoomCount(model,entry.id):0,tail=!enabled?'내 소속 아님':wait||(n?String(n):'');
    return `<option value="${entry.id}"${room===entry.id?' selected':''}${enabled?'':' disabled'}>${escape(entry.job)}${tail?` (${escape(tail)})`:''}</option>`;
  })].join('');
  const head=`<h1 class="sr-only" id="ws-inbox-title">사무실</h1><div class="ws-o-big"><span aria-hidden="true">사무실</span><button type="button" class="ws-ib" data-action="command" aria-label="찾기와 명령">${workspaceShellGlyph('search')}</button></div>${seg}<span class="ws-sp"></span><label class="ws-o-room"><span class="sr-only">업무 고르기</span><select data-action="ws-office-room">${options}</select></label><button type="button" class="ws-ib" data-crm-action="daily-wrapup" aria-label="오늘 마감 요약" title="오늘 마감 요약">${workspaceShellGlyph('calendar')}</button>`;
  // 목록 위 얇은 줄: 소속 안내, 미지정 안내, 못 읽은 묶음과 다시 읽기 하나
  const failed=[...(view==='turn'?ts.failed:ns.failed)],names=failed.map(group=>WS_GROUPS[group]);
  if(view==='turn'&&qd.allowed&&qd.free&&qd.failed){failed.unshift('qd');names.unshift('결재할 안건');}
  const scope=typeof waScopeBar==='function'?waScopeBar():'',notice=typeof waWorkTargetNoticeHtml==='function'?waWorkTargetNoticeHtml():'';
  const fail=failed.length?`<div class="ws-o-fail" role="status"><span><i class="ws-sq is-r" aria-hidden="true"></i><span>일부를 불러오지 못했습니다: ${escape(names.join(', '))}</span></span><button type="button" class="ws-btn ws-btn-text" data-action="ws-turn-retry" data-group="${escape(failed.join(','))}">다시 읽기</button></div>`:'';
  const rows=wsOfficeRows(model,qd),tabKey=rows.includes(sel)?sel:rows[0]||'';
  let body='';
  if(view==='turn'){
    // 결재판 줄은 일 하나가 아니라 안건 묶음이라 띠 없이 목록 맨 위에 고정한 판으로 둔다. 그 아래 띠들의 수를 더하면 「내 차례」 수와 같다(맹검 12-13: 배지 6, 줄 7)
    if(shown)body+=`<div class="ws-qd-pin">${wsQdRowHtml(qd,{selected:sel==='qd',tab:tabKey==='qd'})}</div>`;
    // 순위가 바뀌는 자리에만 얇은 띠: 0 급한 일, 1 답을 기다리는 사람, 2 오늘 챙길 일, 3 이상 나머지. H로 미룬 일은 맨 뒤 「나중에 볼 일」 띠 하나로.
    const skipped=new Set(workspaceInbox.skipped||[]),bandOf=item=>skipped.has(item.key)?'later':Math.min(3,Math.max(0,Number(item.rank)||0)),sizes=new Map();
    for(const item of turn)sizes.set(bandOf(item),(sizes.get(bandOf(item))||0)+1);
    let last=null;
    for(const item of turn){
      const band=bandOf(item);
      if(band!==last){last=band;body+=band==='later'?wsBandHtml('나중에 볼 일',sizes.get(band),'is-later'):wsBandHtml(WS_BANDS[band],sizes.get(band));}
      body+=wsRowHtml(item,{selected:item.key===sel,tab:item.key===tabKey,today,quiet:band==='later'||band===3});
    }
    if(!turn.length&&!shown)body+=wsListEmptyHtml(ts,room,false);
  }else{
    for(const [group,label,where] of WS_NOTE_BANDS){
      const list=notes.filter(note=>note.group===group);if(!list.length)continue;
      body+=wsBandHtml(label,list.length)+list.slice(0,WS_NOTE_LIMIT).map(note=>wsRowHtml(note,{selected:note.key===sel,tab:note.key===tabKey,today,note:true})).join('');
      if(list.length>WS_NOTE_LIMIT)body+=`<p class="ws-lmore">그 밖에 ${list.length-WS_NOTE_LIMIT}개는 ${where}에서 볼 수 있습니다.</p>`;
    }
    if(!notes.length)body+=wsListEmptyHtml(ns,room,true);
  }
  // 내 차례 밑에는 손댈 일(운영 승인 줄)만 두고, 오늘 나가는 SNS와 운영 상태 같은 알림은 「알아 둘 것」 밑에 둔다(맹검 12-13: 할 일 목록에 숫자 표가 섞여 산만하다)
  const ops=view==='turn'?wsOfficeOpsApprovalLine():'',extra=view==='notes'?wsOfficeExtraHtml():'';
  if(ops||extra)body+=`<div class="ws-o-extra" id="ws-office-extra">${ops}${extra}</div>`;
  return {head,notes:`${scope}${notice}${fail}`,body,rows};
}

// ── 자세히와 속성 칸 ──
function wsMeta(rows){const list=rows.filter(([,value])=>value);return list.length?`<dl class="ws-meta">${list.map(([label,value])=>`<dt>${escape(label)}</dt><dd>${value}</dd>`).join('')}</dl>`:'';}
const WS_STAGE={requested:'수락 전',accepted:'수락함',doing:'진행 중',review:'검토 중',changes:'수정 요청'};
function wsPersonHtml(person){return person?.name?`<span>${escape(person.name)}</span>`:'';}
// 상태: 내 차례(노랑)인지, 늦었는지(빨강), 알아 둘 것인지. 노랑과 빨강은 이 두 뜻에만 쓴다
function wsStateHtml(item,model){
  const turn=Boolean(model?.items?.some(entry=>entry.key===item.key));
  if(!turn)return '<span>알아 둘 것</span>';
  const late=wsIsLate(item,model.today||wsKstDate());
  return `<i class="ws-sq is-y" aria-hidden="true"></i><span>내 차례</span>${late?'<span class="ws-tag is-warn">늦음</span>':''}`;
}
function wsPropRows(item,model=null){
  const due=date=>date?wsDueLong(date,model?.today||wsKstDate()):'',head=[['상태',wsStateHtml(item,model)]];
  if(item.kind==='crm'){const c=item.crm||{};return [...head,['고객',wsPersonHtml({name:c.customerName,id:c.customerId})],['출처',escape(wsSourceText(item))],['기한',due(c.dueDate)]];}
  if(item.kind==='tip'){const row=item.row||{};return [...head,['받은 곳','텔레그램'],['공유한 때',escape(item.time||'')],['대상',escape(row.target||'')]];}
  if(item.kind==='client'){const data=item.data||{};return [...head,['프로젝트',escape(data.projectTitle||'')],['고객',escape(data.customerName||'')],['단계',escape(data.statusLabel||'')],['기한',due(data.dueDate)],['내 몫',data.group==='review'?'검토':'담당']];}
  if(item.kind==='chat'){const task=item.task||{};return [...head,['맡긴 사람',wsPersonHtml(task.createdBy)],['담당',wsPersonHtml(task.assignee)],['검토',wsPersonHtml(task.reviewer)],['단계',escape(WS_STAGE[task.stage]||'')],['기한',due(task.dueDate)]];}
  if(item.kind==='schedule'){const row=item.row||{};return [...head,['회사',row.company?`${workspaceCompanyMark(row.company)}<span>${escape(row.company)}</span>`:''],['날짜',row.date?due(row.date):'일정 미정']];}
  if(item.kind==='sns'){const review=item.review||{},plates=(review.plates||[]).map(plate=>`<span class="ws-plate"><span>${escape(typeof ssPfName==='function'?ssPfName(plate.platform):plate.platform)}</span> <span class="ws-mono">${escape(plate.handle||'')}</span></span>`).join('');return [...head,['나가는 때',`<span class="ws-mono">${escape(review.at||'')}</span>${item.late?' <span class="ws-tag is-warn">시각 지남</span>':''}`],['계정',plates]];}
  return head;
}
// 관련: 이 일과 이어진 곳(고객 기록, 고객 화면, 시안과 원본). 자세히 아래 고정 칸에 이미 있는 여는 단추는 다시 두지 않는다
function wsRelatedLinks(item){
  const key=escape(item.key),links=[];
  if(item.kind==='crm'&&item.crm?.href&&wsCrmCanSend(item))links.push(`<button type="button" class="ws-rl-a" data-action="ws-crm-open" data-key="${key}">${workspaceShellGlyph('people')}<span>${escape(String(item.crm.customerName||'').trim()?`${String(item.crm.customerName).trim()} 고객 기록`:'고객 기록')}</span><span class="ws-rl-go" aria-hidden="true">${workspaceShellGlyph('chev')}</span></button>`);
  if(item.kind==='client'&&item.data?.href)links.push(`<button type="button" class="ws-rl-a" data-action="ws-client-open" data-key="${key}">${workspaceShellGlyph('open')}<span>${escape(item.data.actionLabel||'고객 화면에서 열기')}</span><span class="ws-rl-go" aria-hidden="true">${workspaceShellGlyph('chev')}</span></button>`);
  if(item.kind==='tip'&&typeof tipLink==='function'){const row=item.row||{};if(row.draft?.url)links.push(tipLink(row.draft.url,'시안 보기'));if(row.url)links.push(tipLink(row.url,'게시물 열기'));}
  return links.filter(Boolean);
}
// 기록: 시각이 있는 일만 오래된 것부터 적고, 기다리는 중이면 맨 끝에 「지금」 한 줄
function wsRo(word){const code=String(word).charCodeAt(String(word).length-1)-0xAC00;return code>=0&&code<=11171&&code%28!==0&&code%28!==8?'으로':'로';}
function wsHistTime(at,today=wsKstDate()){
  const ms=Date.parse(String(at||''));if(!Number.isFinite(ms))return '';
  const day=wsAtDay(at),clock=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',hour:'numeric',minute:'2-digit'}).format(new Date(ms));
  return `${day===today?'오늘':day===wsKstDate(-1)?'어제':wsShortDate(day)} ${clock}`;
}
function wsHistRows(item){
  const rows=[],push=(at,text)=>{if(at&&text&&Number.isFinite(Date.parse(String(at))))rows.push([String(at),text,false]);};
  if(item.kind==='crm'){
    const c=item.crm||{},who=String(c.customerName||'').trim(),h=Math.floor(Number(c.waitingHours||0));
    // 다시 챙길 일(리마인더)의 때는 마지막 연락 같은 다른 뜻일 수 있어 적지 않는다
    if(c.kind==='inquiry')push(c.waitingSince,`${who?`${who} 님이 `:''}문의를 남겼습니다.`);
    if(c.kind==='path_case')push(c.waitingSince,'학생 상담이 올라왔습니다.');
    if(c.kind==='inquiry'&&Number.isFinite(h)&&h>0){const d=Math.floor(h/24),rem=h%24,dur=d?`${d}일${rem?` ${rem}시간`:''}`:`${h}시간`;rows.sort((a,b)=>Date.parse(a[0])-Date.parse(b[0]));rows.push(['',`고객이 ${dur}째 답을 기다리고 있습니다.`,true]);return rows;}
  }
  if(item.kind==='chat'){
    const task=item.task||{},who=String(task.createdBy?.name||'').trim(),stage=WS_STAGE[task.stage]||'';
    push(task.createdAt,`${who?`${who} 님이 `:''}할 일을 맡겼습니다.`);
    if(stage&&task.updatedAt&&task.updatedAt!==task.createdAt)push(task.updatedAt,`단계가 ${stage}${wsRo(stage)} 바뀌었습니다.`);
  }
  if(item.kind==='client'){
    const data=item.data||{},label=String(data.statusLabel||'').trim();
    push(data.createdAt,'요청이 들어왔습니다.');
    if(data.updatedAt&&data.updatedAt!==data.createdAt)push(data.updatedAt,label?`상태가 ${label}${wsRo(label)} 바뀌었습니다.`:'내용이 바뀌었습니다.');
  }
  return rows.sort((a,b)=>Date.parse(a[0])-Date.parse(b[0]));
}
function wsHistHtml(item,today=wsKstDate()){
  const rows=wsHistRows(item);if(!rows.length)return '';
  return `<ol class="ws-hist">${rows.map(([at,text,now])=>`<li>${now?'<span class="ws-hist-t is-now">지금</span>':`<time class="ws-hist-t" datetime="${escape(at)}">${escape(wsHistTime(at,today))}</time>`}<span class="ws-hist-x">${escape(text)}</span></li>`).join('')}</ol>`;
}
// 1280보다 좁으면 속성 칸이 없으므로 기록은 자세히 끝(고정 칸 위)에 둔다
function wsHistInline(item,model){const hist=wsHistHtml(item,model?.today||wsKstDate());return hist?`<section class="ws-hist-inline" aria-label="기록"><h3>기록</h3>${hist}</section>`:'';}
// 속성 칸(시안 셋째 판): 속성, 관련, 기록. 좁은 화면의 자세히 맨 위 묶음(inline)은 속성과 관련만 한 줄씩
function wsPropsHtml(item,{model=null,inline=false}={}){
  if(!item)return '';
  const rows=wsPropRows(item,model).filter(([,value])=>value),links=wsRelatedLinks(item);
  const pairs=list=>list.map(([label,value])=>`<div class="ws-pr"><dt>${escape(label)}</dt><dd>${value}</dd></div>`).join('');
  if(inline){const all=links.length?[...rows,['관련',links.join('')]]:rows;return all.length?`<section class="ws-pg"><h3>속성</h3><dl class="ws-pl">${pairs(all)}</dl></section>`:'';}
  const props=rows.length?`<section class="ws-pg"><h3>속성</h3><dl class="ws-pl">${pairs(rows)}</dl></section>`:'';
  const rel=links.length?`<section class="ws-pg ws-rel"><h3>관련</h3><ul class="ws-rl">${links.map(link=>`<li>${link}</li>`).join('')}</ul></section>`:'';
  const hist=wsHistHtml(item,model?.today||wsKstDate());
  return props+rel+(hist?`<section class="ws-pg ws-hist-g"><h3>기록</h3>${hist}</section>`:'');
}
// 관리자가 고객 문의에 사무실에서 바로 답장 메일을 보낼 수 있는지(솔리오 앱 의견과 시연 화면은 메일 주소가 없거나 보내지 않는다)
function wsCrmInquiryId(c){const id=String(c?.id||'');return id.startsWith('crm-inq:')?id.slice(8):id;}
function wsCrmCanSend(item){
  const c=item?.crm;
  return Boolean(c)&&c.kind==='inquiry'&&!String(item.title||'').startsWith('[솔리오]')&&!wsDemo()&&typeof state!=='undefined'&&state.user?.role==='admin'&&Boolean(wsCrmInquiryId(c));
}
// 자세히 아래 고정 칸: 위에 답장 칸이나 고칠 점 칸, 아래 오른쪽 끝에 주 단추
function wsDockKeys(html){return String(html||'').replace(/aria-keyshortcuts="([^"]+)"/g,(all,keys)=>`${all} data-kbd="${escape(keys.split('+').map(name=>name==='Control'?'Ctrl':name).join(' '))}"`);}
function wsDockHtml(top,buttons,after=''){return top||buttons||after?`<div class="ws-dock">${wsDockKeys(top)}${buttons?`<div class="ws-acts">${wsDockKeys(buttons)}</div>`:''}${after}</div>`:'';}
// 위 막대: 출처와 순번, 「나중에」(내 차례 일에만), 「다음 일」
function wsDetailBarHtml(item,model,key,rows){
  // 순번은 목록 머리와 아래 탭의 「내 차례」 수와 같은 셈이다. 결재판 줄은 일 하나가 아니라 안건 묶음이라 세지 않는다(맹검 12-13: 4 / 7과 6이 어긋남).
  // 「다음 일」은 그대로 목록의 다음 줄(결재판 줄 포함)이다
  const at=key?rows.indexOf(key):-1,work=rows.filter(entry=>entry!=='qd'),pos=key&&key!=='qd'?work.indexOf(key):-1;
  const crumb=item?`${wsSourceMark(item)||workspaceShellGlyph(wsKindGlyph(item))}<span>${escape(wsSourceText(item))}</span>`:key==='qd'?`${workspaceShellGlyph('stamp')}<span>오늘 1분 결재판</span>`:`${workspaceShellGlyph('inbox')}<span>${wsOfficeView()==='notes'?'알아 둘 것':'내 차례'}</span>`;
  const later=item&&model.items.some(entry=>entry.key===item.key)?`<button type="button" class="ws-btn ws-btn-text" data-action="ws-queue-skip" data-key="${escape(item.key)}" aria-keyshortcuts="H">${workspaceShellGlyph('clock')}나중에</button>`:'';
  const next=(item||key==='qd')&&at>=0&&rows[at+1]?`<button type="button" class="ws-btn ws-btn-text" data-action="ws-queue-next" aria-keyshortcuts="J">다음 일${workspaceShellGlyph('next')}</button>`:'';
  return `<span class="ws-crumb">${crumb}${pos>=0?`<span class="ws-pos">${pos+1} / ${work.length}</span>`:''}</span>${later}${next}`;
}
// 고른 일이 없을 때: 목록의 상태 글(확인하는 중, 일부를 불러오지 못했습니다, 지금 내 차례인 일이 없습니다), 목록에 줄이 있으면 「왼쪽에서 일을 고르세요」. 동작 단추는 없다.
function wsDetailEmptyHtml(model,qd,rows){
  const notes=wsOfficeView()==='notes',room=wsOfficeRoom(),st=wsGroupsState(model,notes?wsOfficeNoteGroups(room):wsOfficeTurnGroups(room));
  const waiting=!notes&&workspaceInbox.firstPick&&wsO.armed&&(st.loading.length>0||qd.allowed&&qd.free&&!qd.got);
  let title,lead='';
  if(waiting){title=st.loading.length?wsLoadingTitle(st.loading):'불러오는 중';lead=st.loading.length?wsWaitText(st.loading):'잠시만 기다려 주세요.';}
  else if(rows.length){title='왼쪽에서 일을 고르세요';lead=st.loading.length?'아직 확인하는 묶음이 있습니다.':st.failed.length?'일부를 불러오지 못했습니다.':'';}
  else{
    title=st.loading.length?wsLoadingTitle(st.loading):st.failed.length?'일부를 불러오지 못했습니다':notes?'알아 둘 것이 없습니다':room?'이 업무에는 지금 내 차례인 일이 없습니다':'지금 내 차례인 일이 없습니다';
    lead=st.loading.length?wsWaitText(st.loading):st.failed.length?'0개라는 뜻이 아닙니다. 목록 위에서 다시 읽기를 눌러 주세요.':'새 일이 오면 목록에 바로 올라옵니다.';
  }
  return `<div class="ws-dempty"><h2 id="ws-detail-title" tabindex="-1">${escape(title)}</h2>${lead?`<span>${escape(lead)}</span>`:''}</div>`;
}
// 고른 키가 모델에 없을 때: 그 키의 묶음 상태로 가른 글만 보인다. 어느 글에도 일의 동작 단추가 없어 Ctrl Enter, R, H가 아무것도 하지 않는다.
function wsDetailGoneHtml(model,key,rows){
  // 결재 줄은 결재판 자료를 따른다: 읽는 중이면 읽는 중, 못 읽었으면(일부만 읽고 남은 안건이 0인 때 포함) 다시 읽기(카본 E2)
  const qd=key==='qd'?wsQdInfo():null,qdLive=Boolean(qd?.allowed&&qd.free);
  const group=key==='qd'?(qdLive&&(qd.failed||!qd.got)?'qd':''):wsKeyGroup(key);
  const status=key==='qd'?(!qdLive?'ready':qd.failed?'failed':!qd.got?'loading':'ready'):group?model.groups[group]||'hidden':'ready';
  let title,lead,act='';
  if(status==='failed'){title='다시 불러오지 못했습니다';lead='0개라는 뜻이 아닙니다. 다시 읽어 주세요.';act=`<button type="button" class="ws-btn ws-btn-line" data-action="ws-turn-retry" data-group="${group}">다시 읽기</button>`;}
  else if(status==='loading'){title=group==='qd'?'결재할 안건을 확인하는 중입니다':wsLoadingTitle([group]);lead=group==='qd'?'잠시만 기다려 주세요.':wsWaitText([group]);}
  else{
    const tipRow=key.startsWith('tip:')&&typeof tipShares!=='undefined'?(tipShares.data?.rows||[]).find(row=>`tip:${row.row}`===key):null;
    const sent=!tipRow&&Boolean(workspaceInbox.sent?.[key]);
    title=tipRow?'장부에 옮겼습니다':sent?'메일을 보냈습니다':'이 일은 목록에서 빠졌습니다';
    lead=tipRow?'정하신 대로 장부에 옮겼습니다.':sent?'답장을 보낸 문의는 내 차례에서 빠집니다.':'다른 곳에서 처리했거나 더는 내 차례가 아닙니다.';
    if(wsOfficeNextKey(rows,key))act=`<button type="button" class="ws-btn ws-btn-line" data-action="ws-queue-next">다음 일${workspaceShellGlyph('next')}</button>`;
  }
  return `<div class="ws-dempty"><h2 id="ws-detail-title" tabindex="-1">${escape(title)}</h2><span>${escape(lead)}</span>${act?`<div class="ws-acts">${act}</div>`:''}</div>`;
}
// 받은 글: 고객이 보낸 문의 앞부분이나 할 일을 맡긴 메시지를 보낸 사람, 받은 때와 함께 보인다(자료는 그대로다. 맹검 12-13: 자세히가 비어 보인다).
// 서버가 앞부분만 보내 글이 잘렸으면(cut 글자에 닿으면) 끝에 「…」를 붙인다
function wsSaidTime(at){return wsHistTime(at);}
function wsSaidHtml(person,at,text,{cut=0,tag=''}={}){
  const name=String(person?.name||'').trim()||'보낸 사람',when=wsSaidTime(at),body=String(text||''),more=cut>0&&[...body].length>=cut;
  return `<figure class="ws-said">${workspaceAvatar(name,{id:person?.id||'',org:Boolean(person?.org)})}<div class="ws-said-main"><figcaption class="ws-said-h"><b>${escape(name)}</b>${tag?`<span class="ws-tag">${escape(tag)}</span>`:''}${when?`<time datetime="${escape(String(at))}">${escape(when)}</time>`:''}</figcaption><blockquote class="ws-said-t">${escape(body)}${more?'…':''}</blockquote></div></figure>`;
}
// 자동 알림: 사람이 쓴 글이 아니라 시스템이 붙인 설명이라 사람 이름표 대신 시계 그림과 알림 이름을 단다(맹검 12-13: 누가 남긴 말인지 모른다)
function wsNoteHtml(label,at,text,glyph='calendar'){
  const when=wsSaidTime(at);
  return `<figure class="ws-said is-note"><span class="ws-av is-kind" aria-hidden="true">${workspaceShellGlyph(glyph)}</span><div class="ws-said-main"><figcaption class="ws-said-h"><b>${escape(label)}</b>${when?`<time datetime="${escape(String(at))}">${escape(when)}</time>`:''}</figcaption><p class="ws-said-t">${escape(String(text||''))}</p></div></figure>`;
}
// 몸은 종류마다 있는 동작과 그 함수가 읽는 값을 그대로 쓴다. meta:false면 속성 쌍은 속성 칸이 맡는다.
function wsDetailBodyHtml(item,model,{meta=true}={}){
  const busy=workspaceTurn.busy.has(item.key),key=escape(item.key),off=busy?' disabled':'',metaHtml=rows=>meta?wsMeta(rows):'';
  const lead=label=>escape(label);
  if(item.kind==='crm'){
    const c=item.crm||{},wait=wsWaitLabel(c.waitingHours),name=String(c.customerName||'').trim(),send=wsCrmCanSend(item);
    // 답장 칸(시안 셋째 판): AI가 준비한 초안을 그 자리에서 고쳐 쓴다. 관리자는 고객 문의에 바로 메일로 보내고(확인 창을 한 번 더 거친다), 그 밖에는 복사해 쓴다
    const reply=send||c.draftReply?`<div class="ws-reply"><label class="ws-reply-h" for="ws-reply">${workspaceShellGlyph('reply')}<span>${c.draftReply?'AI가 준비한 답장 초안':'답장'}</span><span class="ws-reply-sub">${send?'고쳐서 바로 보낼 수 있습니다':'고쳐서 복사할 수 있습니다'}</span></label><textarea id="ws-reply" class="ws-ta ws-reply-t" rows="5" maxlength="6000" data-key="${key}" placeholder="고객에게 보낼 답장을 적어 주세요.">${escape(c.draftReply||'')}</textarea></div>`:'';
    const snooze=c.kind==='reminder'?`<button type="button" class="ws-btn ws-btn-text" data-action="ws-crm-snooze" data-key="${key}"${off}>3일 뒤 알림</button>`:'';
    const copy=c.draftReply?`<button type="button" class="ws-btn ws-btn-line" data-action="ws-crm-copy" data-key="${key}" aria-keyshortcuts="R">${workspaceShellGlyph('copy')}답장 복사</button>`:'';
    const open=c.href&&!send?`<button type="button" class="ws-btn ws-btn-primary" data-action="ws-crm-open" data-key="${key}" aria-keyshortcuts="Control+Enter">${lead(c.kind==='path_case'?'상담 열기':'고객 기록 열기')}</button>`:'';
    const mail=send?`<button type="button" class="ws-btn ws-btn-primary" data-action="ws-crm-send" data-key="${key}" aria-keyshortcuts="Control+Enter" data-key-label="메일 보내기"><span>${name?`<span class="ws-btn-who">${escape(name)} 님께 </span>`:''}메일 보내기</span></button>`:'';
    const said=c.summary?(c.kind==='inquiry'?wsSaidHtml({name:c.customerName,id:c.customerId},c.waitingSince,c.summary,{cut:180,tag:'고객'}):wsNoteHtml(c.kind==='path_case'?'상담 알림':'다시 챙길 일',c.waitingSince,c.summary,c.kind==='path_case'?'student':'calendar')):'';
    return `<div class="ws-dpad"><div class="ws-src">${workspaceShellGlyph('people')}${escape(wsSourceText(item))}</div><h2 class="ws-d-title" id="ws-detail-title" tabindex="-1">${escape(item.title)}</h2>${said}${metaHtml([['고객',escape(c.customerName||'')],['대기 경과',wait?`<span class="ws-tag is-warn">${escape(wait)}</span>`:''],['기한',c.dueDate?`<span class="ws-mono">${escape(c.dueDate)}</span>`:'']])}${wsHistInline(item,model)}${wsDockHtml(reply,snooze+copy+open+mail)}</div>`;
  }
  if(item.kind==='tip'){
    const row=item.row,data=tipShares.data||{},link=typeof tipLink==='function',tipOff=tipShares.busy?.has(String(row.row))?' disabled':'';
    const draft=row.draft?.url&&link?tipLink(row.draft.url,'시안 보기'):'',source=link?tipLink(row.url,'게시물 열기'):'';
    // 고른 뒤: 되돌리기는 그 자리에 두고, 목록에 다른 일이 있으면 「다음 일」 한 번으로 넘어간다
    const next=wsOfficeNextKey(wsOfficeRows(model),item.key)?`<button type="button" class="ws-btn ws-btn-primary" data-action="ws-queue-next">다음 일${workspaceShellGlyph('next')}</button>`:'';
    let acts;
    if(row.pending)acts=`<div class="ws-sent" role="status"><span class="ws-tag">${escape(typeof tipChoiceLabel==='function'?tipChoiceLabel(row.pending.to):'')} 정했습니다</span><p>${row.pending.claimed?'장부에 옮기는 중입니다.':'곧 장부에 옮깁니다. 그 전에는 되돌릴 수 있습니다.'}</p></div>${row.pending.claimed&&!next?'':`<div class="ws-acts">${row.pending.claimed?'':`<button type="button" class="ws-btn ws-btn-line" data-tip-action="undo" data-tip-row="${row.row}"${tipOff}>${workspaceShellGlyph('undo')}되돌리기</button>`}${next}</div>`}`;
    else if(!data.canDecide)acts='<p class="ws-d-lead">이 계정은 장부를 올리는 자동화 계정이라 고를 수 없습니다.</p>';
    else acts=`<div class="ws-acts"><button type="button" class="ws-btn ws-btn-line" data-tip-action="decide" data-tip-to="버림" data-tip-row="${row.row}"${tipOff}>버림</button><button type="button" class="ws-btn ws-btn-decide" data-tip-action="decide" data-tip-to="적용 중" data-tip-row="${row.row}"${tipOff} aria-keyshortcuts="Control+Enter">${lead('적용해')}</button></div>`;
    return `<div class="ws-dpad"><div class="ws-src">${workspaceShellGlyph('tip')}공유한 게시물, ${escape(row.target||'시안')}${item.time?`, ${escape(item.time)}`:''}</div><h2 class="ws-d-title" id="ws-detail-title" tabindex="-1">${escape(item.title)}</h2>${row.note?`<p class="ws-d-lead">${escape(row.note)}</p>`:''}${metaHtml([['받은 곳','텔레그램'],['시안',draft],['원본',source]])}<div class="ws-dock">${acts}</div></div>`;
  }
  if(item.kind==='client'){
    const data=item.data||{},note=workspaceInbox.noteFor===item.key;
    const actions=(data.actions||[]).filter(action=>['start','complete','accept','request_changes','reopen'].includes(action.action));
    // 먼저 할 일 하나(수락, 완료, 없으면 첫 동작)만 주 단추이고 맨 앞에 선다
    const first=actions.find(action=>['accept','complete'].includes(action.action))||actions.find(action=>action.action!=='request_changes');
    const order=first?[...actions.filter(action=>action!==first),first]:actions;
    const buttons=order.map(action=>action.action==='request_changes'?`<button type="button" class="ws-btn ws-btn-line" data-action="ws-client-note" data-key="${key}"${off}>${escape(action.label||'더 고치기')}</button>`:`<button type="button" class="ws-btn ${action===first?'ws-btn-decide':'ws-btn-line'}" data-action="ws-client-act" data-key="${key}" data-workflow="${escape(action.action)}"${off}${action===first?' aria-keyshortcuts="Control+Enter"':''}>${action===first?lead(action.label||action.action):escape(action.label||action.action)}</button>`).join('');
    const form=note?`<div class="ws-fb"><label for="ws-client-note">무엇을 더 고칠지 적어 주세요</label><textarea id="ws-client-note" class="ws-ta" rows="4" maxlength="3000" placeholder="예: 두 번째 장면의 자막을 빼 주세요."></textarea><div class="ws-acts"><button type="button" class="ws-btn ws-btn-text" data-action="ws-client-note-cancel">그만두기</button><button type="button" class="ws-btn ws-btn-primary" data-action="ws-client-act" data-key="${key}" data-workflow="request_changes"${off} aria-keyshortcuts="Control+Enter">${lead('고칠 점 보내기')}</button></div></div>`:'';
    const said=data.text?(data.kind==='feedback'&&String(data.customerName||'').trim()?wsSaidHtml({name:data.customerName,id:data.customerId||'',org:true},data.createdAt,data.text,{tag:'고객'}):`<p class="ws-d-lead">${escape(data.text)}</p>`):'';
    return `<div class="ws-dpad"><div class="ws-src">${workspaceCompanyMark('PULSE')}PULSE 영상 제작, 고객 일${data.projectTitle?`, ${escape(data.projectTitle)}`:''}</div><h2 class="ws-d-title" id="ws-detail-title" tabindex="-1">${escape(item.title)}</h2>${said}${metaHtml([['상태',escape(data.statusLabel||'')],['기한',data.dueDate?`<span class="ws-mono">${escape(data.dueDate)}</span>`:''],['내 몫',escape(data.group==='review'?'검토':'담당')]])}${wsHistInline(item,model)}${wsDockHtml(form,form?'':buttons)}</div>`;
  }
  if(item.kind==='chat'){
    const task=item.task||{},body=Array.from(String(task.message?.body||'')).slice(0,400).join('');
    const {acts,hint}=wsChatActions(task,item.reasons),confirm=workspaceInbox.chatConfirm===item.key&&acts.some(act=>act.stage==='changes');
    const first=acts.find(act=>act.primary);
    const buttons=[...acts.filter(act=>!act.primary),...acts.filter(act=>act.primary)].map(act=>`<button type="button" class="ws-btn ${act.primary?'ws-btn-decide':'ws-btn-line'}" data-action="${act.stage==='changes'?'ws-chat-changes':'ws-chat-stage'}" data-key="${key}" data-stage="${act.stage}"${off}${act===first?' aria-keyshortcuts="Control+Enter"':''}>${act===first?lead(act.label):escape(act.label)}</button>`).join('');
    const open=task.channelId?`<button type="button" class="ws-btn ${acts.length?'ws-btn-line':'ws-btn-primary'}" data-action="ws-chat-open" data-key="${key}" aria-keyshortcuts="${acts.length?'R':'Control+Enter R'}">${workspaceShellGlyph('chat')}대화 열기</button>`:'';
    const ask=confirm?`<div class="ws-fb" role="group" aria-labelledby="ws-chat-changes-q"><p id="ws-chat-changes-q">수정 요청으로 바꾸고 대화에서 고칠 점을 남깁니다.</p><div class="ws-acts"><button type="button" class="ws-btn ws-btn-text" data-action="ws-chat-changes-cancel" data-key="${key}">그만두기</button><button type="button" class="ws-btn ws-btn-primary" data-action="ws-chat-changes-confirm" data-key="${key}"${off} aria-keyshortcuts="Control+Enter">수정 요청하고 대화 열기</button></div></div>`:'';
    return `<div class="ws-dpad"><div class="ws-src">${workspaceShellGlyph('chat')}메신저 할 일</div><h2 class="ws-d-title" id="ws-detail-title" tabindex="-1">${escape(item.title)}</h2>${body?wsSaidHtml(task.message?.user||task.createdBy,task.message?.createdAt||task.createdAt,body,{cut:400}):''}${metaHtml([['맡긴 사람',escape(task.createdBy?.name||'')],['기한',task.dueDate?`<span class="ws-mono">${escape(task.dueDate)}</span>`:''],['단계',escape(WS_STAGE[task.stage]||'')]])}${wsHistInline(item,model)}${wsDockHtml(ask,ask?'':open+buttons,hint?`<p class="ws-hint">${escape(hint)}</p>`:'')}</div>`;
  }
  if(item.kind==='schedule'){
    const row=item.row,valid=typeof waParseWorkHref==='function'&&waParseWorkHref(row.href);
    return `<div class="ws-dpad"><div class="ws-src">${wsSourceMark(item)}${escape(wsSourceText(item))}</div><h2 class="ws-d-title" id="ws-detail-title" tabindex="-1">${escape(item.title)}</h2>${metaHtml([['날짜',row.date?`<span class="ws-mono">${escape(row.date)}</span>`:'일정 미정']])}${valid?`<div class="ws-dock"><div class="ws-acts"><button type="button" class="ws-btn ws-btn-primary" data-action="wa-mine-open" data-company="${escape(row.company)}" data-work-id="${escape(row.id)}" aria-keyshortcuts="Control+Enter">${lead('열기')}</button></div></div>`:''}</div>`;
  }
  const review=item.review||{},thumb=review.thumb,plates=(review.plates||[]).map(plate=>`<span class="ws-plate"><span>${escape(typeof ssPfName==='function'?ssPfName(plate.platform):plate.platform)}</span> <span class="ws-mono">${escape(plate.handle||'')}</span></span>`).join('');
  const cover=thumb?.src?(thumb.kind==='video'?`<video class="ws-cover" src="${escape(thumb.src)}" preload="metadata" muted playsinline aria-label="${escape(item.title)} 표지 영상"></video>`:`<img class="ws-cover" src="${escape(thumb.src)}" alt="${escape(item.title)} 표지">`):'<span class="ws-cover is-empty" aria-hidden="true"></span>';
  return `<div class="ws-dpad ws-sns"><figure class="ws-cover-wrap">${cover}</figure><div class="ws-sns-info"><div class="ws-src">${item.room==='lab'?workspaceCompanyMark('LAB'):workspaceShellGlyph('sns')}SNS 검토, AI가 확인 중</div><h2 class="ws-d-title" id="ws-detail-title" tabindex="-1">${escape(item.title)}</h2><p class="ws-d-lead">AI가 텔레그램 검토 링크로 확인하고 승인합니다. 직접 승인하려면 검토 링크에서 해 주세요.</p>${metaHtml([['나가는 때',`<span class="ws-mono">${escape(review.at||'')}</span>${item.late?' <span class="ws-tag is-warn">시각 지남</span>':''}`],['계정',plates]])}<div class="ws-acts"><a class="ws-btn ws-btn-line" href="/?tab=social&section=today" data-action="wa-open" data-tab="social" data-section="today">SNS 화면에서 보기</a></div></div></div>`;
}
function wsOfficeDetailParts(model,qd=wsQdInfo(),rows=wsOfficeRows(model,qd),{live=false}={}){
  // 휴대폰에서 목록만 보일 때는 자세히를 비워 둔다(결재판도 넣지 않는다). 그래서 동작 글쇠가 아무것도 하지 않는다.
  if(wsClientMode()==='phone'&&!workspaceInbox.detail)return {key:'',bar:'',body:'',props:''};
  const key=workspaceInbox.sel;
  if(!key)return {key:'',bar:wsDetailBarHtml(null,model,'',rows),body:wsDetailEmptyHtml(model,qd,rows),props:wsPropsHtml(null)};
  // 결재판이 이미 살아 있으면 그 안은 결재판이 칠하므로 새 글을 만들지 않는다(live)
  // 사무실에는 결재판 접기 단추를 두지 않으므로 접힌 채로 들어오지 않게 편다
  if(key==='qd'&&wsQdShown(qd)){if(typeof qdState!=='undefined'&&qdState.collapsed)qdState.collapsed=false;return {key,qd:true,bar:wsDetailBarHtml(null,model,key,rows),body:live?'':`<div class="wj-stage ws-qd-stage">${typeof quickDecisionsHomeHtml==='function'?quickDecisionsHomeHtml():''}</div>`,props:wsPropsHtml(null,{qd:true})};}
  const item=key==='qd'?null:wsOfficeFind(model,key);
  if(!item)return {key,bar:wsDetailBarHtml(null,model,key,rows),body:wsDetailGoneHtml(model,key,rows),props:wsPropsHtml(null)};
  return {key,bar:wsDetailBarHtml(item,model,key,rows),body:`<div class="ws-props-inline">${wsPropsHtml(item,{inline:true,model})}</div>${wsDetailBodyHtml(item,model,{meta:false})}`,props:wsPropsHtml(item,{model})};
}

// ── 그리기 ──
// 바깥에서 온 다시 그리기(늦게 온 자료, 60초 갱신, 결재 자료)는 고른 일의 폼이 열려 있거나 자세히에 글을 쓰는 중이면 자세히를 갈지 않고 한 줄만 더한다.
function wsOfficeEditing(detail,key){
  if(!detail||typeof document==='undefined')return false;
  if(workspaceInbox.noteFor===key||workspaceInbox.chatConfirm===key)return true;
  const active=document.activeElement;
  if(active&&detail.contains?.(active)&&wsIsEditable(active))return true;
  // 답장 칸은 고친 글을 workspaceInbox.replies에 두고 그린 뒤 wsOfficeFillDraft가 다시 채운다. 초점이 없으면 새 내용으로 그려도
  // 고친 글을 잃지 않으므로 막지 않는다(막으면 그만두기 단추가 없는 고객 문의에서 새 내용을 볼 길이 없다, 카본 E). 초점이 있으면 위에서 막는다
  return [...(detail.querySelectorAll?.('textarea,input:not([type="hidden"])')||[])].some(field=>field.id!=='ws-reply'&&String(field.value||'').trim());
}
function wsOfficeKeepNote(detail){
  if(detail.querySelector?.('[data-ws-keep]'))return;
  const html=`<p class="ws-keep" data-ws-keep role="status">${workspaceShellGlyph('warn')}이 일의 내용이 바뀌었습니다. 보내거나 그만두면 새로 보입니다.</p>`;
  const form=detail.querySelector?.('.ws-fb');
  if(form)form.insertAdjacentHTML?.('beforebegin',html);else detail.querySelector?.('.ws-dpad')?.insertAdjacentHTML?.('afterbegin',html);
}
function wsOfficePressed(){return typeof workspaceRepaint==='object'&&Boolean(workspaceRepaint?.pressed);}
// 누르는 동안 바깥 그리기가 오면 뗀 뒤로 미룬다(눌린 단추가 갈려 누름이 끊기지 않게). 뗀 직후의 누름이 먼저 닿도록 0ms 뒤에 칠한다.
function wsOfficeDefer(){
  if(wsO.deferred||typeof document==='undefined'||typeof document.addEventListener!=='function')return;
  wsO.deferred=true;
  const events=['pointerup','pointercancel','dragend'];
  const resume=()=>{
    wsO.deferred=false;
    for(const type of events)document.removeEventListener?.(type,resume,true);
    if(typeof window!=='undefined')window.removeEventListener?.('blur',resume);
    setTimeout(()=>{if(typeof state!=='undefined'&&state.user&&state.tab==='home')workspaceTurnPaint();},0);
  };
  for(const type of events)document.addEventListener(type,resume,true);
  if(typeof window!=='undefined')window.addEventListener?.('blur',resume);
}
// 칸마다 새로 만든 HTML 글을 마지막으로 넣은 글과 견줘 같으면 건드리지 않는다(DOM의 innerHTML과 견주지 않는다)
function wsOfficeSet(id,html){
  const node=document.getElementById(id);
  if(!node||node._wsHtml===html)return node;
  node.innerHTML=html;node._wsHtml=html;return node;
}
function wsOfficePaint(model,{user=false,focus=''}={}){
  if(typeof document==='undefined'||typeof document.getElementById!=='function')return;
  const root=document.getElementById('ws-inbox');if(!root)return;
  if(!model){try{model=workspaceTurnModel();}catch{return;}}
  if(!user&&wsOfficePressed()){wsOfficeDefer();return;}
  if(!wsO.openedAt)wsOfficeEnter({keepDetail:true});
  wsOfficeFirstPick(model);
  const box=document.getElementById('ws-inbox-detail'),detail=document.getElementById('ws-inbox-detail-body'),props=document.getElementById('ws-inbox-props');
  const before=box?.dataset?.wsDetailKey??'';
  // 결재판이 보이는 동안에는 #ws-quick-decisions를 건드리지 않는다(결재판이 qdPaint로 제 안을 칠한다). 피드백 입력과 영상 재생이 끊기지 않는다.
  const live=workspaceInbox.sel==='qd'&&before==='qd'&&Boolean(detail?.querySelector?.('[data-qd-root]'));
  const qd=wsQdInfo(),list=wsOfficeListParts(model,qd),det=wsOfficeDetailParts(model,qd,list.rows,{live}),sel=workspaceInbox.sel,qdLive=live&&Boolean(det.qd);
  if(list.rows.includes(sel))wsO.selPos=list.rows.indexOf(sel);
  const active=document.activeElement,rowFocus=active?.classList?.contains?.('ws-row')&&active.closest?.('#ws-inbox-body')?active.dataset.key:'';
  // 줄이 아닌 곳(결재 바로가기, 다시 읽기, SNS 링크)에 초점이 있으면 기억해 두었다가 그 칸을 갈아 초점이 떨어지면 같은 단추로 돌린다
  const keep=!focus&&!rowFocus?wsOfficeCapture():null;
  // 방 고르개가 열려 있는 동안 바깥 그리기는 머리를 갈지 않는다(펼친 목록이 닫히지 않게)
  if(user||!active?.matches?.('select[data-action="ws-office-room"]'))wsOfficeSet('ws-inbox-head',list.head);
  wsOfficeSet('ws-inbox-notes',list.notes);
  const body=document.getElementById('ws-inbox-body');
  if(body&&body._wsHtml!==list.body){const top=body.scrollTop;body.innerHTML=list.body;body._wsHtml=list.body;body.scrollTop=top;if(rowFocus&&!focus)wsOfficeFocusRow(rowFocus,{scroll:false});}
  if(detail&&!qdLive&&detail._wsHtml!==det.body){
    if(!user&&det.key&&before===det.key&&wsOfficeEditing(detail,det.key))wsOfficeKeepNote(detail);
    else{detail.innerHTML=det.body;detail._wsHtml=det.body;wsOfficeFillDraft();}
  }
  wsOfficeSet('ws-inbox-dbar',det.bar);wsOfficeSet('ws-inbox-props',det.props);
  if(box?.dataset)box.dataset.wsDetailKey=det.key;
  if(detail?.dataset)detail.dataset.key=det.key;
  // 고른 줄을 바꾸면 자세히와 속성 칸의 스크롤을 맨 위로 돌린다
  if(before!==det.key){if(detail)detail.scrollTop=0;if(props)props.scrollTop=0;}
  if(root.dataset){root.dataset.detail=workspaceInbox.detail?'open':'closed';root.dataset.view=wsOfficeView();}
  wsOfficeQdWatch();wsOfficeRzAria();if(typeof workspaceStatusKeysPaint==='function')workspaceStatusKeysPaint();
  if(keep?.el&&!keep.el.isConnected)wsOfficeRestore(keep);
  if(focus==='row')wsOfficeFocusRow(sel);
  else if(focus==='detail')wsOfficeFocusDetail();
  else if(focus==='auto'){const now=document.activeElement;if(!now||!now.isConnected||now===document.body)wsOfficeFocusDetail();}
}
function wsOfficeRz(which,widths){
  const range=widths?(which==='list'?widths.band.list:widths.band.prop):null,now=widths?(which==='list'?widths.list:widths.prop):0;
  return `<div class="ws-rz" data-rz="${which}" role="separator" tabindex="0" aria-orientation="vertical" aria-label="${which==='list'?'목록 폭 바꾸기':'속성 칸 폭 바꾸기'}" aria-controls="${which==='list'?'ws-inbox-list':'ws-inbox-props'}"${range?` aria-valuemin="${range[1]}" aria-valuemax="${range[2]}" aria-valuenow="${now}"`:''}></div>`;
}
function wsOfficeHtml(){
  // 계정이 바뀌면 모델을 읽을 때 사무실 상태가 비워지므로(wsTurnReset) 모델을 먼저 읽고 들어옴을 본다
  const model=workspaceTurnModel();
  if(!wsO.openedAt)wsOfficeEnter({keepDetail:true});
  wsOfficeFirstPick(model);
  const qd=wsQdInfo(),list=wsOfficeListParts(model,qd),det=wsOfficeDetailParts(model,qd,list.rows),widths=wsClientWidths();
  if(list.rows.includes(workspaceInbox.sel))wsO.selPos=list.rows.indexOf(workspaceInbox.sel);
  wsO.html={head:list.head,notes:list.notes,body:list.body,bar:det.bar,detail:det.body,props:det.props};
  return `<section class="ws-inbox" id="ws-inbox" data-detail="${workspaceInbox.detail?'open':'closed'}" data-view="${wsOfficeView()}" aria-labelledby="ws-inbox-title">
    <div class="ws-inbox-list" id="ws-inbox-list"><header class="ws-o-lh" id="ws-inbox-head">${list.head}</header><div class="ws-o-notes" id="ws-inbox-notes">${list.notes}</div><div class="ws-o-scroll" id="ws-inbox-body">${list.body}</div>${wsOfficeRz('list',widths)}</div>
    <div class="ws-inbox-detail" id="ws-inbox-detail" data-ws-detail-key="${escape(det.key)}" aria-label="고른 일"><div class="ws-mback"><button type="button" data-action="ws-inbox-back">${workspaceShellGlyph('left')}목록</button></div><div class="ws-dbar" id="ws-inbox-dbar">${det.bar}</div><div class="ws-dscroll" id="ws-inbox-detail-body" data-key="${escape(det.key)}">${det.body}</div>${wsOfficeRz('prop',widths)}</div>
    <aside class="ws-inbox-props" id="ws-inbox-props" aria-label="속성">${det.props}</aside>
  </section>`;
}
// 화면 전체를 다시 그린 뒤(workspace.js wsAfterRender): 칸마다 넣은 글을 기억하고, 적던 글을 채우고, 결재판 관찰자와 폭 손잡이를 맞추고, 미뤄 둔 초점을 옮긴다.
function wsOfficeAfterRender(){
  if(typeof document==='undefined'||typeof document.getElementById!=='function'||!document.getElementById('ws-inbox'))return;
  const html=wsO.html;
  if(html)for(const [id,value] of [['ws-inbox-head',html.head],['ws-inbox-notes',html.notes],['ws-inbox-body',html.body],['ws-inbox-dbar',html.bar],['ws-inbox-detail-body',html.detail],['ws-inbox-props',html.props]]){const node=document.getElementById(id);if(node&&node._wsHtml===undefined)node._wsHtml=value;}
  wsOfficeFillDraft();wsOfficeQdWatch();wsOfficeRzAria();wsOfficeMq();
  const want=wsO.focus;wsO.focus='';
  if(want==='row'){const y=wsO.listY;wsOfficeListBack();wsOfficeFocusRow(workspaceInbox.sel,{scroll:!y});}
  else if(want==='detail')wsOfficeFocusDetail();
}
// 휴대폰 폭(760)을 넘나들면 결재판 표와 자세히 칸을 다시 적용한다. 넓어지는 순간에 처음 고름을 하지 않는다.
function wsOfficeMq(){
  if(wsO.mq||typeof window==='undefined'||typeof window.matchMedia!=='function')return;
  const mq=window.matchMedia('(max-width:760px)');wsO.mq=mq;
  const change=()=>{wsO.armed=false;if(typeof state!=='undefined'&&state.user&&state.tab==='home')workspaceTurnPaint();};
  if(typeof mq?.addEventListener==='function')mq.addEventListener('change',change);else mq?.addListener?.(change);
}
// 화면 전체 다시 그리기(app.js shell)가 지키는 것: 초점과 커서, 살아 있는 결재판. 배경 그리기는 글을 쓰거나 누르는 동안 미룬다.
function wsOfficeHold(){
  if(typeof workspaceRepaint!=='object'||!workspaceRepaint.background||typeof document==='undefined')return false;
  const root=document.getElementById?.('ws-inbox');if(!root)return false;
  if(workspaceRepaint.pressed||wsO.menu&&!wsO.menu.hidden)return true;
  const composing=workspaceRepaint.composing;if(composing?.isConnected&&root.contains(composing))return true;
  const active=document.activeElement;
  return Boolean(active&&root.contains(active)&&wsIsEditable(active));
}
function wsFocusZone(el){return el?.closest?.('#ws-inbox-props')?'props':el?.closest?.('.ws-props-inline')?'inline':el?.closest?.('#ws-inbox-detail-body')?'body':el?.closest?.('#ws-inbox-dbar')?'bar':el?.closest?.('#ws-inbox-head')?'head':'list';}
function wsFocusPick(nodes,zone){const shown=nodes.filter(el=>!el.disabled&&(typeof el.getClientRects!=='function'||el.getClientRects().length>0));return shown.find(el=>wsFocusZone(el)===zone)||shown[0]||null;}
function wsOfficeCapture(){
  if(typeof document==='undefined'||typeof document.querySelector!=='function'||!document.getElementById?.('ws-inbox'))return null;
  const active=document.activeElement,inside=Boolean(active?.closest?.('#ws-inbox')),data=inside?active.dataset||{}:{};
  return {qd:document.querySelector('#ws-inbox-detail [data-qd-root]')||null,el:inside?active:null,id:inside?active.id||'':'',row:inside&&Boolean(active.classList?.contains('ws-row')),key:data.key||'',action:data.action||'',view:data.view||'',stage:data.stage||'',tab:data.tab||'',tip:data.tipAction||'',zone:inside?wsFocusZone(active):'',start:inside?active.selectionStart:null,end:inside?active.selectionEnd:null};
}
function wsOfficeKeepQd(snap){
  const live=snap?.qd;if(!live||live.isConnected||typeof document==='undefined')return;
  const slot=document.querySelector?.('#ws-inbox-detail [data-qd-root]');
  if(slot&&slot!==live){slot.replaceWith(live);wsOfficeQdWatch();}
}
function wsOfficeRestore(snap){
  if(!snap?.el||typeof document==='undefined')return;
  const now=document.activeElement;if(now&&now!==document.body&&now.isConnected)return;
  // 결재판 안의 초점은 되살린 결재판의 같은 요소로 돌린다
  if(snap.el.isConnected&&snap.el.closest?.('[data-qd-root]')){snap.el.focus?.({preventScroll:true});return;}
  let node=null;
  if(snap.id)node=document.getElementById(snap.id);
  else if(snap.row)node=document.querySelector?.(`#ws-inbox-body .ws-row[data-key="${wsCss(snap.key)}"]`);
  else if(snap.action||snap.tip)node=wsFocusPick([...(document.querySelectorAll?.('#ws-inbox [data-action],#ws-inbox [data-tip-action]')||[])].filter(el=>(el.dataset.action||'')===snap.action&&(el.dataset.key||'')===snap.key&&(el.dataset.view||'')===snap.view&&(el.dataset.stage||'')===snap.stage&&(el.dataset.tab||'')===(snap.tab||'')&&(el.dataset.tipAction||'')===snap.tip),snap.zone);
  if(!node||node.disabled)return;
  node.focus?.({preventScroll:true});
  if((snap.id==='ws-client-note'||snap.id==='ws-reply')&&Number.isInteger(snap.start))try{node.setSelectionRange(snap.start,snap.end);}catch{}
}
// 자료가 바뀌면(읽기 끝, 시안 고름, 일정, SNS, 결재) 수와 사무실의 바뀐 칸만 칠한다. user는 사용자 자신의 손에서 온 칠하기다.
function workspaceTurnPaint({user=false}={}){
  if(typeof document==='undefined'||typeof document.querySelectorAll!=='function'||typeof state==='undefined'||!state.user)return;
  let model;try{model=workspaceTurnModel();}catch{return;}
  for(const badge of document.querySelectorAll('[data-ws-turn-count]')){badge.hidden=!model.total;badge.textContent=model.total>99?'99+':model.total?String(model.total):'';}
  for(const label of document.querySelectorAll('[data-ws-turn-sr]'))label.textContent=model.total?`, 내 차례 ${model.total}개`:'';
  const crmTotal=typeof crmNavBadgeCount==='function'?crmNavBadgeCount():0;
  for(const badge of document.querySelectorAll('[data-crm-nav-count]')){badge.hidden=!crmTotal;badge.textContent=crmTotal>99?'99+':crmTotal?String(crmTotal):'';}
  for(const label of document.querySelectorAll('[data-crm-nav-sr]'))label.textContent=crmTotal?`, 긴급 ${crmTotal}건`:'';
  if(typeof workspaceStatusPaint==='function')workspaceStatusPaint();
  if(state.tab!=='home')return;
  const active=document.activeElement,focusKey=active?.dataset?.key||'',focusAction=active?.dataset?.action||'',focusTip=active?.dataset?.tipAction||'',focusStage=active?.dataset?.stage||'',focusView=active?.dataset?.view||'',focusTab=active?.dataset?.tab||'',focusZone=wsFocusZone(active);
  wsOfficePaint(model,{user});
  // wsOfficePaint가 이미 같은 단추로 초점을 돌렸으면 아래에서 다른 단추로 옮기지 않는다(갈래 단추 둘은 동작 이름이 같고 data-view만 다르다)
  const lost=()=>{const now=document.activeElement;return !now||now===document.body||!now.isConnected;};
  // 적용해와 버림을 누르면 그 자리에 되돌리기가, 되돌리면 적용해가 온다. 보내는 동안은 단추가 꺼져 있으니 제목에 잠시 두고,
  // 답이 오면 tipSharesMutate가 남긴 tipShares.focus(undo:행, apply:행)를 받아 새 단추로 옮긴다.
  const tipWant=typeof tipShares!=='undefined'&&/^(undo|apply):/.test(tipShares.focus||'')?tipShares.focus:'';
  const tipNext=tipWant?document.querySelector?.(`#ws-inbox-detail-body [data-tip-row="${wsCss(tipWant.split(':')[1])}"][data-tip-action="${tipWant.startsWith('undo:')?'undo':'decide'}"]`):null;
  if(tipNext&&!tipNext.disabled){tipShares.focus='';tipNext.focus({preventScroll:true});}
  else if(active&&!active.isConnected&&focusTip){(document.querySelector?.(`#ws-inbox-detail-body [data-tip-action="${focusTip==='undo'?'decide':'undo'}"]:not(:disabled)`)||document.getElementById('ws-detail-title'))?.focus?.({preventScroll:true});}
  else if(active&&!active.isConnected&&focusAction&&lost()){
    const match=wsFocusPick([...(document.querySelectorAll('#ws-inbox [data-action],#ws-inbox [data-tip-action]')||[])].filter(node=>(node.dataset.action||'')===focusAction&&(node.dataset.key||'')===focusKey&&(node.dataset.stage||'')===focusStage&&(node.dataset.view||'')===focusView&&(node.dataset.tab||'')===focusTab&&(node.dataset.tipAction||'')===focusTip),focusZone);
    match?.focus?.({preventScroll:true});
  }
}
function wsTurnRepaint(){workspaceTurnPaint({user:true});}

// ── 동작 ──
// 「3일 뒤 알림」과 완료가 성공하면 다시 묻기 전에 대기열에서 그 줄을 바로 뺀다(검수 GA10). 다시 읽기가 늦어도 처리한 줄이 남아 보이지 않는다.
function wsCrmDropCard(item){const slot=workspaceTurn.crm,id=item?.crm?.id;if(!id||!Array.isArray(slot.data?.items))return;slot.data={...slot.data,items:slot.data.items.filter(row=>row?.id!==id)};if(typeof crmHubState!=='undefined'&&crmHubState.urgentLoaded)crmHubState.urgentCount=slot.data.items.length;wsTurnRepaint();}
// 고른 일이 끝나 목록에서 빠지면(요청이 받아들여졌고, 아직 그 일을 고른 채이고, 새 목록에 그 키가 없을 때만) 누를 때 잰 자리의 다음 줄을 고른다.
// 일이 목록에 남는 동작(수락하기, 시작하기), 조기 반환과 실패는 아무것도 옮기지 않는다.
function wsOfficeAfterDone(key,pos){
  if(workspaceInbox.sel!==key)return 'stay';
  let model;try{model=workspaceTurnModel();}catch{return 'stay';}
  // 새로 읽지 못했으면(그 묶음이 확인 중이거나 못 읽음) 빠졌는지 알 수 없으니 옮기지 않는다
  const group=wsKeyGroup(key);if(group&&model.groups[group]!=='ready')return 'stay';
  if(wsOfficeHas(model,key))return 'stay';
  const rows=wsOfficeRows(model);
  if(!rows.length){wsOfficeSelect('',{focus:'auto'});return 'empty';}
  wsOfficeSelect(rows[Math.max(0,Math.min(rows.length-1,pos))],{focus:'auto'});
  return 'next';
}
async function wsClientAct(target){
  const item=wsFindItem(target.dataset.key);if(!item||item.kind!=='client'||workspaceTurn.busy.has(item.key))return;
  const action=target.dataset.workflow,data=item.data,key=item.key,stays=['start','reopen'].includes(action);let note='';
  if(action==='request_changes'){const field=document.getElementById('ws-client-note');note=field?.value.trim()||'';if(!note){notify('무엇을 더 고칠지 적어 주세요.');field?.focus();return;}}
  const pos=wsOfficePosOf(key);
  workspaceTurn.busy.add(key);wsTurnRepaint();
  let ok=false;
  try{
    await api('/api/client-workflow',{projectId:data.projectId,messageId:data.messageId,revision:data.revision,action,...(note?{note}:{})});
    ok=true;
    if(workspaceInbox.noteFor===key)workspaceInbox.noteFor='';
    delete workspaceInbox.drafts[key];
  }catch(error){if(error?.code==='SESSION_CHANGED')return;notify(error.message||'처리하지 못했습니다. 잠시 뒤 다시 해 주세요.');}
  finally{const slot=workspaceTurn.clients;workspaceTurn.busy.delete(key);slot.at=0;slot.request++;slot.loading=false;await wsLoadClients();}
  if(!ok){
    // 적던 폼은 바깥 그리기가 지켜 두었으니 사용자 그리기로 단추를 다시 켜고, 적던 칸이나 누른 단추로 초점을 돌린다
    wsTurnRepaint();
    const active=document.activeElement;
    if(workspaceInbox.sel===key&&(!active||!active.isConnected||active===document.body))(workspaceInbox.noteFor===key?document.getElementById('ws-client-note'):document.querySelector(`#ws-inbox-detail-body [data-key="${wsCss(key)}"][data-workflow="${wsCss(action)}"]:not(:disabled)`)||document.getElementById('ws-detail-title'))?.focus?.({preventScroll:true});
    return;
  }
  const moved=stays?'stay':wsOfficeAfterDone(key,pos);
  notify(stays?(action==='reopen'?'다시 열었습니다. 이 일은 목록에 그대로 있습니다.':'시작했습니다. 이 일은 목록에 그대로 있습니다.'):moved==='next'?'처리했습니다. 다음 일로 넘어갑니다.':moved==='empty'?'처리했습니다. 남은 일이 없습니다.':'처리했습니다.');
  const active=document.activeElement;if(!active||!active.isConnected||active===document.body)wsOfficeFocusDetail();
}
// 「나중에」(H): 이번 접속 동안 그 일을 목록 맨 뒤 「나중에 볼 일」로 보내고 같은 자리의 다음 줄을 고른다. 되돌리기는 알림의 단추로만 한다.
function wsQueueSkip(key){
  if(!key)return;
  let model;try{model=workspaceTurnModel();}catch{return;}
  const at=Math.max(0,wsOfficeRows(model).indexOf(key)),fromRow=Boolean(document.activeElement?.classList?.contains?.('ws-row'));
  workspaceInbox.skipped=[...(workspaceInbox.skipped||[]).filter(entry=>entry!==key),key];
  const rows=wsOfficeRows(workspaceTurnModel()),next=rows.slice(at).find(entry=>entry!==key)||rows.find(entry=>entry!==key)||key;
  wsOfficeSelect(next,{focus:fromRow?'row':'auto'});
  wsOfficeToast('나중에 볼 일로 옮겼습니다',{label:'되돌리기',run:()=>{workspaceInbox.skipped=(workspaceInbox.skipped||[]).filter(entry=>entry!==key);wsOfficeSelect(key,{focus:'row'});}});
}
function wsQueueNext(){
  let model;try{model=workspaceTurnModel();}catch{return;}
  const next=wsOfficeNextKey(wsOfficeRows(model),workspaceInbox.sel);
  if(!next){notify('남은 일이 없습니다.');return;}
  wsOfficeSelect(next,{focus:'detail'});
}
function wsQueueOpen(key=''){
  if(!openWorkspaceInbox('',{start:true,sel:key}))return;
  wsOfficeFocusDetail();
}
function wsOfficeNoteCancel(){
  const key=workspaceInbox.noteFor;if(!key)return;
  workspaceInbox.noteFor='';delete workspaceInbox.drafts[key];
  wsOfficePaint(undefined,{user:true});
  (document.querySelector?.(`#ws-inbox-detail-body [data-action="ws-client-note"][data-key="${wsCss(key)}"]`)||document.getElementById?.('ws-detail-title'))?.focus?.({preventScroll:true});
}
function wsOfficeChatCancel(key){
  workspaceInbox.chatConfirm='';
  wsOfficePaint(undefined,{user:true});
  (document.querySelector?.(`#ws-inbox-detail-body [data-action="ws-chat-changes"][data-key="${wsCss(key)}"]`)||document.getElementById?.('ws-detail-title'))?.focus?.({preventScroll:true});
}
// 메신저 할 일을 처리 화면 안에서(11-25 유호님 「응, 이어서 지어」). 메신저 할 일 창과 같은 규칙(messenger-task-model.js taskDetailActions)에서
// 단계만 바꾸는 동작(수락하기, 시작하기, 완료, 수정 요청)을 그 자리에 둔다. 서버가 이 계정에 준 allowedStages만 쓰므로 담당과 검토자 판정을 화면이 따로 하지 않는다.
// 검토 맡기기, 다시 열기, 검토자 다시 정하기는 결과물이나 사람을 골라야 해서 대화로 간다.
function wsChatActions(task,reasons=[]){
  if(!task||task.canManage===false)return {acts:[],hint:'이 계정으로는 상태를 바꿀 수 없습니다. 대화에서 요청과 결과물을 볼 수 있습니다.'};
  const allowed=new Set(task.allowedStages||[]),stage=task.stage||'requested',reviewer=Boolean(task.reviewerId||task.reviewer?.id);
  if(reasons.includes('recovery')||task.canReassignReviewer&&task.reviewerUnavailable&&stage!=='done')return {acts:[],hint:'새 검토자는 대화의 할 일에서 정합니다.'};
  if(task.assigneeUnavailable||!task.assignee?.id||task.reviewerUnavailable&&stage!=='done')return {acts:[],hint:''};
  if(stage==='requested'&&allowed.has('accepted'))return {acts:[{stage:'accepted',label:'수락하기',primary:true}],hint:''};
  if(stage==='accepted'&&allowed.has('doing'))return {acts:[{stage:'doing',label:'시작하기',primary:true},...(allowed.has('done')?[{stage:'done',label:'완료'}]:[])],hint:''};
  if(['doing','changes'].includes(stage)){
    if(!reviewer&&allowed.has('done'))return {acts:[{stage:'done',label:'완료',primary:true}],hint:''};
    return {acts:[],hint:allowed.has('review')?'검토 맡기기는 올린 결과물을 골라야 해서 대화에서 합니다.':''};
  }
  if(stage==='review'){const acts=[...(allowed.has('done')?[{stage:'done',label:'완료',primary:true}]:[]),...(allowed.has('changes')?[{stage:'changes',label:'수정 요청',primary:!allowed.has('done')}]:[])];return {acts,hint:''};}
  return {acts:[],hint:''};
}
const WS_CHAT_DONE={accepted:'수락했습니다',doing:'시작했습니다',done:'완료했습니다',changes:'수정 요청으로 바꿨습니다'};
// 메신저 쓰기는 회사 로그인과 같은 CSRF 값과 같은 출처를 본다(회사 server.mjs authenticate → identity.csrfToken).
// api()를 거치지 않아 메신저 401이 회사 로그아웃으로 번지지 않는다. 끝나면 진행 중이던 읽기를 버리고 할 일을 새로 읽는다.
async function wsChatPatch(item,stage){
  const task=item.task,key=item.key;
  if(!WS_CHAT_DONE[stage]||workspaceTurn.busy.has(key)||!task?.messageId||!wsChatActions(task,item.reasons).acts.some(act=>act.stage===stage))return;
  const stamp=typeof companyAuthSnapshot==='function'?companyAuthSnapshot():{userId:state.user?.id};
  const current=()=>typeof companyAuthCurrent==='function'?companyAuthCurrent(stamp):state.user?.id===stamp.userId;
  const pos=wsOfficePosOf(key);
  // 시작할 때의 busy와 계정만 정리한다. 그사이 계정이 바뀌면 새 계정의 busy와 확인 창은 건드리지 않는다(검수 FA2).
  const busy=workspaceTurn.busy;busy.add(key);wsTurnRepaint();
  let done=false,message='';
  try{
    const response=await fetch(`/messenger/api/messages/${encodeURIComponent(task.messageId)}/task`,{method:'PATCH',credentials:'same-origin',headers:{'Content-Type':'application/json',Accept:'application/json',...(state.csrf?{'X-CSRF-Token':state.csrf}:{})},body:JSON.stringify({revision:task.revision,stage})});
    const body=await response.json().catch(()=>({}));
    if(!current())return;
    if(response.ok)done=true;
    else message=response.status===409?'그사이 다른 사람이 이 일을 바꿨습니다. 새로 불러왔으니 다시 확인해 주세요.':response.status===401?'메신저 로그인이 끝났습니다. 새로 고친 뒤 다시 해 주세요.':String(body.error||'바꾸지 못했습니다. 잠시 뒤 다시 해 주세요.');
  }catch{if(!current())return;message='메신저에 연결하지 못했습니다. 잠시 뒤 다시 해 주세요.';}
  finally{
    busy.delete(key);
    const sameUser=Boolean(state.user)&&state.user.id===stamp.userId;
    if(sameUser&&workspaceInbox.chatConfirm===key)workspaceInbox.chatConfirm='';
    // 같은 계정이면 로그인 세대가 바뀌었어도 새로 읽고 다시 그린다(검수 FA1). 다른 계정이면 꺼진 단추만 걷어 낸다.
    if(sameUser){const slot=workspaceTurn.messenger;slot.at=0;slot.request++;slot.loading=false;await wsLoadMessenger();}
    else if(state.user)wsTurnRepaint();
  }
  if(!current())return;
  if(!done){
    notify(message);
    const active=document.activeElement;
    if(!active||!active.isConnected||active===document.body)(document.querySelector(`#ws-inbox-detail-body [data-key="${wsCss(key)}"][data-stage="${wsCss(stage)}"]:not(:disabled)`)||document.getElementById('ws-detail-title'))?.focus?.({preventScroll:true});
    return;
  }
  if(stage==='changes'){notify(`${WS_CHAT_DONE.changes}. 대화에서 고칠 점을 남겨 주세요.`);openWorkspaceDestination({type:'messenger',label:'대화',channelId:task.channelId,messageId:task.messageId});return;}
  const failed=workspaceTurnModel().groups.messenger==='failed',moved=failed?'stay':wsOfficeAfterDone(key,pos);
  notify(`${WS_CHAT_DONE[stage]}. ${failed?'할 일 목록을 다시 불러오지 못했습니다. 잠시 뒤 다시 확인해 주세요.':moved==='next'?'다음 일로 넘어갑니다.':moved==='empty'?'남은 일이 없습니다.':'이 일은 목록에 그대로 있습니다.'}`);
  const active=document.activeElement;if(!active||!active.isConnected||active===document.body)wsOfficeFocusDetail();
}
function wsTurnRetry(groups){
  for(const group of String(groups||'').split(',').filter(Boolean)){
    if(group==='qd')wsOfficeQdEnsure(true);
    else if(group==='crm'){workspaceTurn.crm.at=0;void wsLoadCrmUrgent();}
    else if(group==='messenger'){workspaceTurn.messenger.at=0;void wsLoadMessenger();}
    else if(group==='clients'){workspaceTurn.clients.at=0;void wsLoadClients();}
    else if(group==='tips'&&typeof tipSharesLoad==='function')void tipSharesLoad({quiet:true});
    else if(group==='sns'&&typeof snsSimpleLoad==='function')void snsSimpleLoad();
    else if(group==='schedule'&&typeof waLoadMine==='function')void waLoadMine({force:true});
  }
  workspaceTurnPaint();
}

// ── 글쇠(설계 3.2 손): J와 K 위아래, H 나중에, R 답하기, Ctrl Enter 처리, Esc 닫기. 글쇠는 event.code로 읽어 한글 자판에서도 같은 자리에서 먹는다 ──
function wsOfficeKeyTarget(selector){
  if(typeof document==='undefined')return null;
  const box=document.getElementById?.('ws-inbox-detail'),key=workspaceInbox.sel;
  if(!box||!key||box.dataset?.wsDetailKey!==key)return null;
  for(const node of box.querySelectorAll?.(selector)||[])if(!node.disabled&&node.getAttribute?.('aria-disabled')!=='true'&&node.getClientRects?.().length)return node;
  return null;
}
function wsOfficeEsc(event,active,typing){
  if(wsLayerOpen())return;
  const key=workspaceInbox.sel,inForm=Boolean(active?.closest?.('#ws-inbox-detail-body .ws-fb'));
  if(key&&(workspaceInbox.noteFor===key||workspaceInbox.chatConfirm===key)){
    // 폼 밖의 입력칸은 그 칸의 몫이고, 폼의 글 쓰는 칸은 비었을 때만 닫는다
    if(typing&&(!inForm||String(active.value||'').trim()))return;
    event.preventDefault();
    if(workspaceInbox.noteFor===key)wsOfficeNoteCancel();else wsOfficeChatCancel(key);
    return;
  }
  if(typing)return;
  if(wsClientMode()==='phone'&&workspaceInbox.detail){event.preventDefault();wsOfficeCloseDetail();}
}
function wsOfficeRzKey(handle,key){
  const widths=wsClientWidths();if(!widths)return;
  const which=handle.dataset.rz==='prop'?'prop':'list',range=which==='list'?widths.band.list:widths.band.prop;if(!range)return;
  const field=which==='list'?'listW':'propW',now=which==='list'?widths.list:widths.prop,grow=which==='list'?key==='ArrowRight':key==='ArrowLeft';
  wsClient[field]=key==='Enter'?0:key==='Home'?range[1]:key==='End'?range[2]:Math.min(range[2],Math.max(range[1],now+(grow?16:-16)));
  wsClientClamp();wsClientSave();wsOfficeRzAria();
}
function wsOfficeRzAria(){
  if(typeof document==='undefined'||typeof document.querySelectorAll!=='function')return;
  const widths=wsClientWidths();
  for(const handle of document.querySelectorAll('#ws-inbox .ws-rz')||[]){
    const which=handle.dataset?.rz==='prop'?'prop':'list',range=widths?(which==='list'?widths.band.list:widths.band.prop):null;
    if(!range){handle.removeAttribute?.('aria-valuenow');continue;}
    handle.setAttribute('aria-valuemin',String(range[1]));handle.setAttribute('aria-valuemax',String(range[2]));handle.setAttribute('aria-valuenow',String(which==='list'?widths.list:widths.prop));
  }
}
function wsOfficeKey(event){
  if(event.defaultPrevented||typeof state==='undefined'||!state.user||state.tab!=='home')return;
  if(typeof document==='undefined'||!document.getElementById?.('ws-inbox'))return;
  if(event.isComposing||event.keyCode===229)return;
  const active=document.activeElement,typing=Boolean(active)&&(['INPUT','TEXTAREA','SELECT','VIDEO','AUDIO'].includes(active.tagName)||Boolean(active.isContentEditable)),onRow=Boolean(active?.classList?.contains?.('ws-row'));
  // 폭 손잡이: 왼쪽과 오른쪽 16px, Home 가장 좁게, End 가장 넓게, Enter 처음 폭
  if(active?.classList?.contains?.('ws-rz')&&['ArrowLeft','ArrowRight','Home','End','Enter'].includes(event.key)&&!event.ctrlKey&&!event.metaKey&&!event.altKey){event.preventDefault();wsOfficeRzKey(active,event.key);return;}
  if(event.key==='Escape'){wsOfficeEsc(event,active,typing);return;}
  // 수정 요청 칸 안의 Ctrl Enter는 그 칸의 보내기다. 답장 칸처럼 누르고 있어 되풀이되는 입력과 위에 뜬 층이 있을 때는 보내지 않는다(카본 F3)
  if(event.ctrlKey&&event.key==='Enter'&&active?.id==='ws-client-note'){if(event.shiftKey||event.altKey||event.metaKey||event.repeat||wsLayerOpen())return;const send=document.querySelector?.('#ws-inbox-detail-body .ws-fb [data-workflow="request_changes"]:not(:disabled)');if(send){event.preventDefault();send.click();}return;}
  // 답장 칸 안의 Ctrl Enter는 자세히 아래 고정 칸의 주 단추(메일 보내기 확인 창, 없으면 고객 기록 열기)다
  if(event.ctrlKey&&event.key==='Enter'&&active?.id==='ws-reply'){if(event.shiftKey||event.altKey||event.metaKey||event.repeat||wsLayerOpen())return;const go=wsOfficeKeyTarget(WS_KEY_ACT);if(go){event.preventDefault();go.click();}return;}
  if(wsLayerOpen()||event.altKey||event.metaKey)return;
  if(event.ctrlKey){
    if(event.key!=='Enter'||event.shiftKey||typing||event.repeat||active?.tagName==='A')return;
    const button=wsOfficeKeyTarget(WS_KEY_ACT);
    // 줄 단추에 초점이 있을 때 브라우저가 그 줄을 다시 누르지 않게 막는다
    if(button||onRow)event.preventDefault();
    button?.click();return;
  }
  if(typing||event.shiftKey)return;
  const down=event.code==='KeyJ'||onRow&&event.key==='ArrowDown',up=event.code==='KeyK'||onRow&&event.key==='ArrowUp';
  if(down||up){event.preventDefault();wsOfficeMove(down?1:-1);return;}
  if(event.repeat||event.code!=='KeyH'&&event.code!=='KeyR')return;
  const button=wsOfficeKeyTarget(event.code==='KeyH'?WS_KEY_SKIP:WS_KEY_REPLY);
  if(button){event.preventDefault();button.click();}
}

// ── 오른쪽 클릭 메뉴(넓은 화면): 먼저 그 줄을 고른 뒤 연다. 열기, 나중에(내 차례 일만), 답하기(되는 일만). 서버를 바꾸는 동작은 두지 않는다 ──
function wsOfficeMenuEl(){
  if(wsO.menu?.isConnected)return wsO.menu;
  if(typeof document==='undefined'||!document.body||typeof document.createElement!=='function')return null;
  const menu=document.createElement('div');menu.className='ws-menu';menu.id='ws-menu';menu.setAttribute('role','menu');menu.setAttribute('aria-label','일 메뉴');menu.hidden=true;
  menu.addEventListener?.('click',event=>{const item=event.target?.closest?.('.ws-mi');if(item&&!item.disabled)wsOfficeMenuRun(item.dataset.wsMi);});
  document.body.append(menu);wsO.menu=menu;return menu;
}
function wsOfficeMenuOpen(row,x,y){
  const key=row?.dataset?.key||'';if(!key)return;
  wsOfficeSelect(key,{focus:'row'});
  const menu=wsOfficeMenuEl();if(!menu)return;
  const items=[['open','열기','open','Enter']];
  if(wsOfficeKeyTarget(WS_KEY_SKIP))items.push(['later','나중에','clock','H']);
  if(wsOfficeKeyTarget(WS_KEY_REPLY))items.push(['reply','답하기','reply','R']);
  menu.innerHTML=items.map(([id,label,glyph,name])=>`<button type="button" class="ws-mi" role="menuitem" tabindex="-1" data-ws-mi="${id}">${workspaceShellGlyph(glyph)}<span>${label}</span><span class="ws-mk" aria-hidden="true">${name}</span></button>`).join('');
  wsO.menuFor=key;menu.hidden=false;
  const rect=menu.getBoundingClientRect?.()||{width:228,height:items.length*31+10},vw=Number(window.innerWidth)||1280,vh=Number(window.innerHeight)||800;
  menu.style.left=`${Math.round(Math.max(8,Math.min(x,vw-rect.width-8)))}px`;menu.style.top=`${Math.round(Math.max(8,Math.min(y,vh-rect.height-8)))}px`;
  menu.querySelector?.('.ws-mi')?.focus?.({preventScroll:true});
}
function wsOfficeMenuClose({focus=false}={}){
  const menu=wsO.menu;if(!menu||menu.hidden)return;
  menu.hidden=true;const key=wsO.menuFor;wsO.menuFor='';
  if(focus)wsOfficeFocusRow(key,{scroll:false});
}
function wsOfficeMenuRun(id){
  const key=wsO.menuFor;wsOfficeMenuClose();
  if(!key||workspaceInbox.sel!==key)return;
  if(id==='open'){wsOfficeFocusDetail();return;}
  const button=wsOfficeKeyTarget(id==='later'?WS_KEY_SKIP:WS_KEY_REPLY);
  if(button)button.click();else wsOfficeFocusRow(key,{scroll:false});
}
// 메뉴가 열린 동안 메뉴의 글쇠 처리기가 문서의 잡기 단계에서 먼저 받아 모든 글쇠를 막는다. 결재판 글쇠는 defaultPrevented를 보고 물러난다.
function wsOfficeMenuKey(event){
  const menu=wsO.menu;if(!menu||menu.hidden)return;
  if(event.ctrlKey||event.metaKey||event.altKey){if(!['Control','Meta','Alt','Shift'].includes(event.key))wsOfficeMenuClose();return;}
  event.preventDefault();
  if(event.isComposing||event.repeat)return;
  const items=[...(menu.querySelectorAll?.('.ws-mi:not(:disabled)')||[])],at=items.indexOf(document.activeElement),n=items.length;
  if(event.key==='ArrowDown'||event.key==='ArrowUp'){if(n)items[((at<0?(event.key==='ArrowDown'?-1:0):at)+(event.key==='ArrowDown'?1:-1)+n)%n]?.focus?.();}
  else if(event.key==='Home')items[0]?.focus?.();
  else if(event.key==='End')items[n-1]?.focus?.();
  else if(event.key==='Enter'||event.key===' '){const item=items[at]||items[0];if(item)wsOfficeMenuRun(item.dataset.wsMi);}
  else if(event.key==='Escape'||event.key==='Tab')wsOfficeMenuClose({focus:true});
  else{const pick={KeyH:'later',KeyR:'reply'}[event.code];if(pick&&items.some(item=>item.dataset.wsMi===pick))wsOfficeMenuRun(pick);}
}

// ── 되돌리기 알림: 아래 가운데 5초, 단추 하나 ──
function wsOfficeToast(text,{label='',run=null}={}){
  if(typeof document==='undefined'||!document.body||typeof document.createElement!=='function')return;
  let node=wsO.toast;
  if(!node?.isConnected){
    node=document.createElement('div');node.className='ws-toast';node.setAttribute('role','status');node.setAttribute('aria-live','polite');node.hidden=true;
    node.addEventListener?.('click',event=>{if(!event.target?.closest?.('button'))return;const fn=wsO.toastRun;wsOfficeToastHide();fn?.();});
    document.body.append(node);wsO.toast=node;
  }
  node.innerHTML=`<span>${escape(text)}</span>${label?`<button type="button">${workspaceShellGlyph('undo')}${escape(label)}</button>`:''}`;
  wsO.toastRun=run;node.hidden=false;node.classList?.remove('is-in');void node.offsetWidth;node.classList?.add('is-in');
  if(typeof clearTimeout==='function')clearTimeout(wsO.toastTimer);
  if(typeof setTimeout==='function')wsO.toastTimer=setTimeout(wsOfficeToastHide,5000);
}
function wsOfficeToastHide(){if(typeof clearTimeout==='function')clearTimeout(wsO.toastTimer);wsO.toastRun=null;if(wsO.toast)wsO.toast.hidden=true;}

if(typeof document!=='undefined'&&typeof document.addEventListener==='function'){
  document.addEventListener('keydown',wsOfficeMenuKey,true);
  document.addEventListener('keydown',wsOfficeKey);
  document.addEventListener('contextmenu',event=>{
    const row=event.target?.closest?.('#ws-inbox-body .ws-row');
    if(!row||typeof state==='undefined'||!state.user||state.tab!=='home'||wsClientMode()==='phone')return;
    const menuOpen=Boolean(wsO.menu&&!wsO.menu.hidden);
    if(!menuOpen&&wsLayerOpen())return;
    event.preventDefault();wsOfficeMenuClose();
    const box=row.getBoundingClientRect?.(),x=Number(event.clientX)||0,y=Number(event.clientY)||0;
    // 글쇠(Shift F10, 메뉴 키)로 열면 줄 아래에 연다
    if(!x&&!y&&box)wsOfficeMenuOpen(row,box.left+24,box.bottom);else wsOfficeMenuOpen(row,x,y);
  });
  document.addEventListener('pointerdown',event=>{
    if(wsO.menu&&!wsO.menu.hidden&&!wsO.menu.contains?.(event.target))wsOfficeMenuClose();
    // 폭 손잡이 끌기: 목록은 오른쪽으로 넓게, 속성은 왼쪽으로 넓게. 놓으면 이 기기에 기억한다(synk.workspace.client).
    const handle=event.target?.closest?.('#ws-inbox .ws-rz');if(!handle||event.button!==0)return;
    const which=handle.dataset.rz==='prop'?'prop':'list',widths=wsClientWidths(),range=widths?(which==='list'?widths.band.list:widths.band.prop):null;if(!range)return;
    event.preventDefault();
    const startX=event.clientX,start=which==='list'?widths.list:widths.prop,field=which==='list'?'listW':'propW';
    handle.setPointerCapture?.(event.pointerId);handle.classList.add('is-drag');document.documentElement?.classList?.add('ws-rz-drag');
    const move=next=>{const dx=next.clientX-startX;wsClient[field]=Math.min(range[2],Math.max(range[1],Math.round(which==='list'?start+dx:start-dx)));wsClientClamp();wsOfficeRzAria();};
    const end=()=>{handle.removeEventListener('pointermove',move);handle.removeEventListener('pointerup',end);handle.removeEventListener('pointercancel',end);handle.classList.remove('is-drag');document.documentElement?.classList?.remove('ws-rz-drag');wsClientSave();if(typeof syncWorkspaceModuleGeometry==='function')syncWorkspaceModuleGeometry();};
    handle.addEventListener('pointermove',move);handle.addEventListener('pointerup',end);handle.addEventListener('pointercancel',end);
  },true);
  document.addEventListener('dblclick',event=>{const handle=event.target?.closest?.('#ws-inbox .ws-rz');if(!handle)return;wsClient[handle.dataset.rz==='prop'?'propW':'listW']=0;wsClientClamp();wsClientSave();wsOfficeRzAria();});
  document.addEventListener('scroll',()=>wsOfficeMenuClose(),{capture:true,passive:true});
  document.addEventListener('input',event=>{
    if(event.target?.id!=='ws-client-note'||!workspaceInbox.noteFor)return;
    const value=String(event.target.value||'');
    if(value.trim())workspaceInbox.drafts[workspaceInbox.noteFor]=value;else delete workspaceInbox.drafts[workspaceInbox.noteFor];
  });
  document.addEventListener('change',event=>{
    const select=event.target?.closest?.('select[data-action="ws-office-room"]');if(!select||typeof state==='undefined'||!state.user)return;
    wsOfficePickRoom(select.value);
    document.querySelector?.('select[data-action="ws-office-room"]')?.focus?.({preventScroll:true});
  });
}
if(typeof window!=='undefined'&&typeof window.addEventListener==='function'){window.addEventListener('resize',()=>wsOfficeMenuClose());window.addEventListener('blur',()=>wsOfficeMenuClose());}

// 고객 문의 답장 보내기(관리자, 시안의 「이하린 님께 보내기」): 문의를 새로 읽어 받는 주소와 판을 받고 고객 관리와 같은 확인 창을 연다.
// 본문은 답장 칸에서 고친 글이다. 메일은 확인 창에서 받는 주소와 내용을 확인하고 「메일 보내기」를 눌러야 나간다(Ctrl Enter는 창을 열 뿐이다)
async function wsCrmSend(item){
  if(!wsCrmCanSend(item)||wsO.sending)return;
  const id=wsCrmInquiryId(item.crm),field=typeof document!=='undefined'?document.getElementById?.('ws-reply'):null;
  const body=field&&field.dataset?.key===item.key?String(field.value||''):String(workspaceInbox.replies?.[item.key]??item.crm.draftReply??'');
  if(!body.trim()){notify('보낼 답장을 먼저 적어 주세요.');field?.focus?.();return;}
  wsO.sending=item.key;
  let row=null;
  try{const res=await api('/api/website-inquiries/'+encodeURIComponent(id));row=res?.item&&typeof res.item==='object'?res.item:res;}
  catch(error){notify(error?.message||'문의를 읽지 못했습니다.');}
  finally{wsO.sending='';}
  // 읽는 사이에 다른 일을 골랐거나, 사무실을 떠났거나, 위에 명령창이나 대화상자를 열었거나, 휴대폰에서 목록으로 돌아갔으면 창을 열지 않는다(Fable F3)
  if(!row||typeof state==='undefined'||!state.user||state.tab!=='home'||workspaceInbox.sel!==item.key)return;
  if((typeof wsLayerOpen==='function'&&wsLayerOpen())||(wsO.mq?.matches&&!workspaceInbox.detail))return;
  if(row.source==='solio-app'||!String(row.email||'').trim()){notify('이 문의에는 받는 메일 주소가 없습니다. 고객 기록에서 확인해 주세요.');return;}
  if(typeof crmOpenInquirySendModal!=='function')return;
  wsO.sendFor={key:item.key,id:String(row.id||id)};
  crmOpenInquirySendModal(row.id||id,{row,body});
}
// 사무실에서 연 확인 창으로 메일이 나가면(crm-hub.js 보내기 성공) 그 일의 고쳐 쓴 답장과 메모를 지우고, 목록에서 빠진 뒤 자세히에 「메일을 보냈습니다」를 보인다(Fable F4)
function wsOfficeReplySent(id){
  const sent=wsO.sendFor;if(!sent||sent.id!==String(id))return false;
  wsO.sendFor=null;
  if(workspaceInbox.replies)delete workspaceInbox.replies[sent.key];
  if(workspaceInbox.drafts)delete workspaceInbox.drafts[sent.key];
  if(!workspaceInbox.sent)workspaceInbox.sent={};
  workspaceInbox.sent[sent.key]=true;
  return true;
}
// 답장 칸에 고쳐 쓴 글은 일마다 기억한다(다른 일을 보고 돌아와도 남는다)
document.addEventListener('input',event=>{const id=event.target?.id;if(id==='ws-reply')wsOfficeSaveReply(event.target);else if(id==='ws-client-note')wsOfficeSaveDraft();});
document.addEventListener('click',event=>{
  const target=event.target.closest?.('[data-action^="ws-"]');if(!target||target.disabled||typeof state==='undefined'||!state.user)return;
  if(target.tagName==='A'&&(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey))return;
  const action=target.dataset.action;
  if(target.tagName==='A')event.preventDefault();
  if(action==='ws-inbox'){if(target.closest('#ws-tools-drawer')&&typeof setWorkspaceToolsOpen==='function')setWorkspaceToolsOpen(false,{restoreFocus:false});openWorkspaceInbox(target.dataset.room||'');return;}
  if(action==='ws-office'){closeWorkspaceInbox();return;}
  // 줄 누름: 키보드에서 온 누름(detail 0)이면 넓은 화면은 자세히 제목으로 초점을 옮기고, 마우스는 초점을 줄에 둔다. 휴대폰은 어느 쪽이든 자세히를 연다.
  if(action==='ws-inbox-select'){const phone=wsClientMode()==='phone';wsOfficeSelect(target.dataset.key||'',{open:phone,focus:phone||event.detail===0?'detail':'row'});return;}
  if(action==='ws-inbox-back'){wsOfficeCloseDetail();return;}
  if(action==='ws-office-view'){wsOfficeSetView(target.dataset.view);return;}
  if(action==='ws-queue-start'||action==='ws-queue-open'){wsQueueOpen(action==='ws-queue-open'?target.dataset.key||'':'');return;}
  if(action==='ws-queue-skip'){wsQueueSkip(target.dataset.key||'');return;}
  if(action==='ws-queue-next'){wsQueueNext();return;}
  if(action==='ws-turn-retry'){wsTurnRetry(target.dataset.group);return;}
  if(action==='ws-chat-open'){const item=wsFindItem(target.dataset.key);if(item?.task)openWorkspaceDestination({type:'messenger',label:'대화',channelId:item.task.channelId,...(item.task.messageId?{messageId:item.task.messageId}:{})});return;}
  if(action==='ws-client-note'){const key=target.dataset.key||'';workspaceInbox.noteFor=key;workspaceInbox.chatConfirm='';wsOfficePaint(undefined,{user:true});const field=document.getElementById('ws-client-note');if(field){if(!field.value&&workspaceInbox.drafts[key])field.value=workspaceInbox.drafts[key];field.focus();}return;}
  if(action==='ws-client-note-cancel'){wsOfficeNoteCancel();return;}
  if(action==='ws-client-act'){void wsClientAct(target);return;}
  if(action==='ws-chat-stage'){const item=wsFindItem(target.dataset.key);if(item?.kind==='chat')void wsChatPatch(item,target.dataset.stage);return;}
  if(action==='ws-chat-changes'){workspaceInbox.chatConfirm=target.dataset.key||'';workspaceInbox.noteFor='';wsOfficePaint(undefined,{user:true});document.querySelector('[data-action="ws-chat-changes-confirm"]')?.focus?.({preventScroll:true});return;}
  if(action==='ws-chat-changes-cancel'){wsOfficeChatCancel(target.dataset.key||workspaceInbox.chatConfirm);return;}
  if(action==='ws-chat-changes-confirm'){const item=wsFindItem(target.dataset.key);if(item?.kind==='chat')void wsChatPatch(item,'changes');return;}
  if(action==='ws-crm-open'){const item=wsFindItem(target.dataset.key);if(!item?.crm?.href)return;if(typeof crmNavigateHref==='function')crmNavigateHref(item.crm.href);else location.assign(item.crm.href);return;}
  if(action==='ws-crm-copy'){const item=wsFindItem(target.dataset.key),field=document.getElementById('ws-reply');const txt=item&&field&&field.dataset.key===item.key?String(field.value||''):item?.crm?.draftReply||'';if(!txt.trim())return;const fallback=()=>{if(typeof modal==='function')modal('답장','아래 글을 골라 복사해 주세요.',`<label class="field">답장<textarea rows="8" readonly>${escape(txt)}</textarea></label>`,true);else notify('복사하지 못했습니다.');};if(navigator.clipboard&&typeof navigator.clipboard.writeText==='function'){void navigator.clipboard.writeText(txt).then(()=>notify('답장을 복사했습니다.'),fallback);}else{fallback();}return;}
  if(action==='ws-crm-send'){const item=wsFindItem(target.dataset.key);if(item?.kind==='crm')void wsCrmSend(item);return;}
  if(action==='ws-crm-snooze'){
    const item=wsFindItem(target.dataset.key);if(!item?.crm?.reminderId||workspaceTurn.busy.has(item.key))return;
    const key=item.key,pos=wsOfficePosOf(key);workspaceTurn.busy.add(key);wsTurnRepaint();
    void api('/api/crm/reminders/'+encodeURIComponent(item.crm.reminderId)+'/dismiss',{snoozeDays:3}).then(()=>{
      if(typeof crmHubState!=='undefined'){crmHubState.reminders=(Array.isArray(crmHubState.reminders)?crmHubState.reminders:[]).filter(r=>r.id!==item.crm.reminderId);crmHubState.remindersLoaded=false;}
      workspaceTurn.busy.delete(key);wsCrmDropCard(item);
      notify(wsOfficeAfterDone(key,pos)==='next'?'3일 뒤에 다시 알려 드립니다. 다음 일로 넘어갑니다.':'3일 뒤에 다시 알려 드립니다.');
      workspaceTurn.crm.at=0;return wsLoadCrmUrgent({force:true});
    },error=>{notify(error.message||'처리하지 못했습니다.');}).finally(()=>{workspaceTurn.busy.delete(key);wsTurnRepaint();});
    return;
  }
  if(action==='ws-client-open'){const item=wsFindItem(target.dataset.key);if(!item?.data?.href)return;if(typeof openClientWorkflowLink==='function')void Promise.resolve(openClientWorkflowLink(item.data.href)).catch(error=>notify(error.message));else location.assign(item.data.href);}
});
// 다시 보일 때도 읽기를 시작한 뒤 한 번 그린다. 초점이 먼저 와서 focus 처리기가 숨김 때문에 건너뛰었거나, 초점을 지닌 채 숨김만 풀린 때(검수 ws-turn-away-follow A1).
document.addEventListener('visibilitychange',()=>{if(typeof state!=='undefined'&&!document.hidden&&state.user){workspaceTurnEnsure();workspaceTurnPaint();}});
// PC 앱 창에 돌아오면 창 밖에서 쉰 읽기를 한다(60초 넘은 무리만). 이때 SYNK ID 다시 확인이 먼저 끝나고 읽는다(ensureNativeSynkCompanySession).
// 읽기를 시작한 뒤 한 번 다시 그려, 「이 창을 한 번 누르면 불러옵니다」가 첫 응답까지 남지 않게 한다(검수 ws-turn-away-20261130-2 Fable F3).
window.addEventListener('focus',()=>{if(typeof state!=='undefined'&&state.user&&!document.hidden){workspaceTurnEnsure();workspaceTurnPaint();}});
// 첫 화면: 사무실(목록, 자세히, 속성 세 칸)
function marinHomePage(){
  ensureMarinSession();ensureMarinNextSession();
  // SHIFT와 PATH 내 일정은 첫 화면을 열 때 바로 읽는다(방 수와 목록이 같은 자료를 쓴다).
  if(typeof waQueueMineLoad==='function'&&typeof waMineVisibleCompanies==='function'&&waMineVisibleCompanies().length)waQueueMineLoad();
  return wsOfficeHtml();
}
function captureMarinNextView(){
  const root=document.getElementById('next-action');if(!root)return null;
  const active=document.activeElement,focused=root.contains(active)?active?.closest?.('[data-action]'):null;
  return {expanded:root.querySelector('.next-alternatives')?.open,focusAction:focused?.dataset.action,focusKey:focused?.dataset.key,title:root.contains(active)&&active?.id==='next-task-title',summary:root.contains(active)&&active?.matches?.('.next-alternatives>summary'),assistantSummary:active?.matches?.('.next-assistant>summary')};
}
function restoreMarinNextView(view){
  const root=document.getElementById('next-action');if(!root||!view)return;
  const alternatives=root.querySelector('.next-alternatives');if(alternatives&&view.expanded)alternatives.open=true;
  if(view.focusAction){const match=[...root.querySelectorAll('[data-action]')].find(el=>el.dataset.action===view.focusAction&&el.dataset.key===view.focusKey&&!el.disabled);(match||root.querySelector('.next-primary:not(:disabled)')||root.querySelector('[data-action="next-recommend"]:not(:disabled)'))?.focus({preventScroll:true});}
  else if(view.title){const title=root.querySelector('#next-task-title');title?.setAttribute('tabindex','-1');title?.focus({preventScroll:true});}
  else if(view.summary)root.querySelector('.next-alternatives>summary')?.focus({preventScroll:true});
  else if(view.assistantSummary)document.querySelector('.next-assistant>summary')?.focus({preventScroll:true});
}
function syncMarinNext({refresh=true}={}){
  if(state.tab!=='home'||!state.user)return;ensureMarinNextSession();
  const root=document.getElementById('next-action');if(!root)return;const view=captureMarinNextView();
  root.innerHTML=marinNextHtml();root.setAttribute('aria-busy',String(marinNext.pending));restoreMarinNextView(view);
  if(refresh&&!(typeof isDemoMode==='function'&&isDemoMode())&&marinNext.started&&!marinNext.pending&&(!marinNext.data&&!marinNext.error||marinNext.needsRefresh||Date.now()-marinNext.checkedAt>60000))void requestMarinNext();
}
async function requestMarinNext(candidateKey=null){
  if(!state.user||marinNext.pending)return null;ensureMarinNextSession();
  const userId=state.user.id,request=++marinNext.request,focusWithin=document.getElementById('next-action')?.contains(document.activeElement);
  marinNext.started=true;marinNext.pending=true;marinNext.error='';marinNext.note='';marinNext.needsRefresh=false;saveMarinNext();syncMarinNext({refresh:false});
  try{
    const response=await api('/api/assistant',{intent:'next-action',exclusions:marinNext.excluded,...(candidateKey?{candidateKey}:{})});
    if(request!==marinNext.request||state.user?.id!==userId||marinNext.userId!==userId)return null;
    const data=response.data;
    if(!data||!['ready','partial','empty','unknown'].includes(data.status)||!Array.isArray(data.alternatives))throw new Error('추천할 업무를 확인하지 못했어요. 다시 시도해 주세요.');
    marinNext.data=data;marinNext.checkedAt=Date.now();return data;
  }catch(error){if(request===marinNext.request&&state.user?.id===userId){marinNext.data=null;marinNext.error=error.message||'연결을 확인하고 다시 시도해 주세요.';marinNext.checkedAt=Date.now();}return null;}
  finally{if(request===marinNext.request&&state.user?.id===userId){marinNext.pending=false;saveMarinNext();syncMarinNext({refresh:false});const root=document.getElementById('next-action');if(focusWithin&&root&&(document.activeElement===document.body||root.contains(document.activeElement))){const target=root.querySelector('h2')||root.querySelector('[data-action="next-recommend"]');if(target?.tagName==='H2')target.setAttribute('tabindex','-1');target?.focus({preventScroll:true});}}}
}
async function openMarinNext(key){
  if(typeof key!=='string'||marinNext.pending)return;
  const data=await requestMarinNext(key);if(!data||state.tab!=='home')return;
  const check=data.candidateCheck,action=check?.status==='confirmed'&&check.candidate?.key===key?safeNextAction(check.candidate.action):null;
  if(!action){marinNext.note=check?.status==='unverified'?'이 업무의 최신 상태를 확인하지 못했어요. 다시 확인한 뒤 열어 주세요.':'업무의 담당이나 단계가 바뀌었어요. 새로 확인한 추천을 살펴봐 주세요.';syncMarinNext({refresh:false});return;}
  marinNext.needsRefresh=true;
  if(action.type==='messenger')openWorkspaceDestination(action);
  else location.assign(action.href);
}
function safeMarinAction(value){
  if(!value||typeof value!=='object'||typeof value.label!=='string'||!value.label.trim())return null;
  const label=value.label.trim().slice(0,100),validId=id=>typeof id==='string'&&/^[a-zA-Z0-9_. -]{1,100}$/.test(id);
  if(value.type==='profile'){
    const draft={};for(const key of ['skills','preferredTasks'])if(Array.isArray(value.draft?.[key]))draft[key]=[...new Set(value.draft[key].filter(id=>typeof id==='string'&&/^[a-z-]{1,40}$/.test(id)))].slice(0,12);
    const hours=value.draft?.availableHours;if(typeof hours==='number'&&Number.isFinite(hours)&&hours>=0&&hours<=80&&Number.isInteger(hours*2))draft.availableHours=hours;
    return{type:'profile',label,...(Object.keys(draft).length?{draft}:{})};
  }
  if(value.type==='team-builder')return{type:'team-builder',label};
  if(value.type==='weekly-summary')return{type:'weekly-summary',label};
  if(value.type==='automation-health')return{type:'automation-health',label};
  if(value.type==='marketing'){
    if(!['overview','analysis','history','content','channels'].includes(value.view))return null;
    const section=value.section||'';
    if(value.view==='content'?section!=='plan':value.view==='channels'?Boolean(section):!['','mine','team','all'].includes(section))return null;
    if(value.teamId&&(!validId(value.teamId)||section!=='team'))return null;
    return{type:'marketing',label,view:value.view,section,...(value.teamId?{teamId:value.teamId}:{})};
  }
  if(value.type==='messenger'){
    if(value.channelId&&value.userId||value.channelId&&!validId(value.channelId)||value.userId&&!validId(value.userId)||value.panel&&!['files','tasks','saved','workday','catchup','decisions','notifications'].includes(value.panel))return null;
    if(value.messageId!=null&&(!value.channelId||!/^\d{1,16}$/.test(String(value.messageId))||Number(value.messageId)<1)||value.fileId&&(!value.channelId||!validId(value.fileId)))return null;
    return{type:'messenger',label,...(value.channelId?{channelId:value.channelId}:{}),...(value.userId?{userId:value.userId}:{}),...(value.messageId!=null?{messageId:String(value.messageId)}:{}),...(value.fileId?{fileId:value.fileId}:{}),...(value.panel?{panel:value.panel}:{})};
  }
  return null;
}
function resetMarinHome({clearStorage=true,clearRecommendation=true}={}){
  if(clearRecommendation)resetMarinNext(clearStorage);
  if(typeof workspaceTurn!=='undefined')wsTurnIdentity();
  if(typeof resetCompanyGuide==='function')resetCompanyGuide();
  if(typeof resetWorkroom==='function')resetWorkroom({clearStorage});
  if(typeof resetMarinWork==='function')resetMarinWork();
  if(typeof waResetMine==='function'&&(clearStorage||typeof wa!=='undefined'&&wa.mineUserId&&wa.mineUserId!==state.user?.id))waResetMine();
  if(typeof resetAdminWorkspace==='function')resetAdminWorkspace();
  if(typeof resetStaffStories==='function')resetStaffStories({clearStorage});
  staffStoriesRetrySlot=null;
  if(clearStorage&&marinHome.userId)try{sessionStorage.removeItem(marinSessionKey(marinHome.userId));}catch{}
  Object.assign(marinHome,{userId:null,entries:[],draft:'',pending:false,error:'',request:marinHome.request+1,composing:false});
}
function ensureMarinSession(){
  const userId=state.user?.id;if(!userId)return;
  if(marinHome.userId===userId)return;
  resetMarinHome({clearStorage:false});marinHome.userId=userId;
  try{const saved=JSON.parse(sessionStorage.getItem(marinSessionKey(userId))||'{}');marinHome.draft=typeof saved.draft==='string'?saved.draft.slice(0,1000):'';marinHome.entries=(Array.isArray(saved.entries)?saved.entries:[]).filter(row=>row&&['user','assistant'].includes(row.role)&&typeof row.text==='string').slice(-20).map(row=>({role:row.role,text:row.text.slice(0,6000),actions:row.role==='assistant'&&Array.isArray(row.actions)?row.actions.map(safeMarinAction).filter(Boolean).slice(0,8):[]}));}catch{}
}
function saveMarinSession(){if(!marinHome.userId)return;try{sessionStorage.setItem(marinSessionKey(marinHome.userId),JSON.stringify({entries:marinHome.entries.slice(-20),draft:marinHome.draft}));}catch{}}
function marinConversationHtml(){
  return marinHome.entries.map((row,entry)=>`<article class="marin-message ${row.role}"><span class="marin-speaker">${row.role==='user'?'나':'마린'}</span><p>${escape(row.text)}</p>${row.actions?.length?`<div class="marin-response-actions">${row.actions.map((action,index)=>`<button type="button" data-action="marin-action" data-entry="${entry}" data-index="${index}">${escape(action.label)}${icon('arrow')}</button>`).join('')}</div>`:''}</article>`).join('')+(marinHome.pending?'<p class="marin-thinking" role="status">등록된 업무를 살펴보고 있어요…</p>':'');
}
function marinConversationPage(){
  ensureMarinSession();
  return `<section class="marin-home ${marinHome.entries.length?'has-conversation':''}" id="marin-home" aria-labelledby="marin-heading"><h2 id="marin-heading" class="sr-only">마린에게 물어보기</h2><div class="marin-conversation" id="marin-conversation" tabindex="0" role="log" aria-label="마린과의 대화" aria-live="polite" aria-relevant="additions text">${marinConversationHtml()}</div><div class="marin-compose"><form id="marin-form"><label class="sr-only" for="marin-input">마린에게 물어보기</label><textarea id="marin-input" rows="2" maxlength="1000" placeholder="찾고 있는 업무나 확정된 결정을 물어보세요" aria-describedby="marin-help">${escape(marinHome.draft)}</textarea><button type="submit" id="marin-send" aria-label="마린에게 보내기" ${marinHome.pending||!marinHome.draft.trim()?'disabled':''}>${icon('arrow')}</button></form><div class="marin-input-foot"><p id="marin-help">회사에 등록된 업무 기록과 결정에서 찾아드려요.</p>${marinHome.entries.length?'<button type="button" data-action="marin-clear">대화 비우기</button>':''}</div><div id="marin-error" class="marin-error" role="alert" ${marinHome.error?'':'hidden'}>${marinHome.error?`${escape(marinHome.error)} <button type="button" data-action="marin-retry">다시 시도</button>`:''}</div></div><div class="home-prompt-suggestions" aria-label="질문 예시">${['오늘 처리할 일','자리 비운 동안 바뀐 것','확정된 결정 찾아줘'].map(prompt=>`<button type="button" data-action="marin-suggest" data-prompt="${escape(prompt)}">${escape(prompt)}${icon('right')}</button>`).join('')}</div></section>`;
}
function marinHomeShell(content){return workspaceAppShell(content,{title:'오늘'});}

function marinWorkroomPage(){
  if(typeof contentWorkroomPage==='function')return contentWorkroomPage();
  const card=(label,description,glyph,action,attrs='')=>`<button type="button" class="marin-workroom-card" data-action="${action}" ${attrs}>${icon(glyph)}<span><strong>${label}</strong><small>${description}</small></span>${icon('arrow')}</button>`;
  return `${pageHeading('','내 작업실','내 할 일과 저장해 둔 자료를 여기서 이어가세요.')}<nav class="marin-workroom-grid" aria-label="내 작업 바로가기">${card('내 할 일','나에게 배정된 업무와 진행 상황','calendar','marin-workroom-panel','data-panel="tasks"')}${card('저장한 메시지','다시 볼 메시지와 업무 자료','bookmark','marin-workroom-panel','data-panel="saved"')}${card('내 업무 카드','업무 분야와 협업 방식 기록','users','marin-profile')}${card('내 성과','내가 담당하는 채널의 성장과 반응','chart','tab','data-tab="mine"')}</nav>`;
}
function resizeMarinInput(input=document.getElementById('marin-input')){
  if(!input)return;
  const lineCount=String(input.value||'').split('\n').length;
  input.rows=Math.min(6,Math.max(2,lineCount));
}
function syncMarinHome({scroll=false}={}){
  if(state.tab!=='home'||!state.user)return;
  if(typeof waSyncMine==='function')waSyncMine();
  syncMarinNext();
  if(typeof ensureQuickDecisions==='function')ensureQuickDecisions();
  const section=document.getElementById('marin-home'),log=document.getElementById('marin-conversation'),input=document.getElementById('marin-input'),send=document.getElementById('marin-send'),error=document.getElementById('marin-error');
  section?.classList.toggle('has-conversation',Boolean(marinHome.entries.length));
  if(log){log.innerHTML=marinConversationHtml();if(scroll)log.scrollTop=log.scrollHeight;}
  if(input&&input.value!==marinHome.draft)input.value=marinHome.draft;
  resizeMarinInput(input);
  if(send)send.disabled=marinHome.pending||!marinHome.draft.trim();
  if(error){error.hidden=!marinHome.error;error.innerHTML=marinHome.error?`${escape(marinHome.error)} <button type="button" data-action="marin-retry">다시 시도</button>`:'';}
  const foot=document.querySelector('.marin-input-foot');if(foot&&marinHome.entries.length&&!foot.querySelector('[data-action="marin-clear"]'))foot.insertAdjacentHTML('beforeend','<button type="button" data-action="marin-clear">대화 비우기</button>');
}
async function submitMarinMessage(retry=false){
  if(!state.user||marinHome.pending||marinHome.composing)return;
  ensureMarinSession();const message=retry?marinHome.entries.at(-1)?.role==='user'?marinHome.entries.at(-1).text:'':marinHome.draft.trim();
  if(!message||message.length>1000)return;
  const userId=state.user.id,request=++marinHome.request;
  if(!retry){marinHome.entries.push({role:'user',text:message,actions:[]});marinHome.entries=marinHome.entries.slice(-20);marinHome.draft='';}
  marinHome.pending=true;marinHome.error='';saveMarinSession();syncMarinHome({scroll:true});
  try{const result=await api('/api/assistant',{message});if(request!==marinHome.request||state.user?.id!==userId||marinHome.userId!==userId)return;
    if(typeof result.text!=='string'||!result.text.trim())throw new Error('답변을 받지 못했어요. 다시 시도해 주세요.');
    marinHome.entries.push({role:'assistant',text:result.text.slice(0,6000),actions:(Array.isArray(result.actions)?result.actions:[]).map(safeMarinAction).filter(Boolean).slice(0,8)});marinHome.entries=marinHome.entries.slice(-20);
  }catch(error){if(request===marinHome.request&&state.user?.id===userId)marinHome.error=error.message||'연결을 확인하고 다시 시도해 주세요.';}
  finally{if(request===marinHome.request&&state.user?.id===userId){marinHome.pending=false;saveMarinSession();syncMarinHome({scroll:true});}}
}
async function dispatchMarinAction(entryIndex,actionIndex){
  const action=safeMarinAction(marinHome.entries[Number(entryIndex)]?.actions?.[Number(actionIndex)]);if(!action||marinHome.userId!==state.user?.id)return false;
  if(action.type==='profile'){if(typeof openMarinProfile==='function'){await openMarinProfile(action.draft);return true;}notify('업무 카드를 준비하고 있어요. 잠시 뒤 다시 불러와 주세요.');return false;}
  if(action.type==='team-builder'){if(typeof openMarinTeamBuilder==='function'){await openMarinTeamBuilder();return true;}notify('팀 구성 화면을 준비하고 있어요. 잠시 뒤 다시 불러와 주세요.');return false;}
  if(action.type==='messenger')return openWorkspaceDestination(action);
  if(action.type==='weekly-summary'){location.href=new URL('/?tab=social&section=results',location.origin).href;return true;}
  if(action.type==='automation-health'){location.href=new URL('/?tab=workroom&section=tools&tool=automation',location.origin).href;return true;}
  selectWorkspaceView(action.view,action.section,action.teamId);state.error='';state.report=null;render();window.scrollTo(0,0);if(reportTabs())await loadReport();if(state.tab==='content')await loadContentWorkspace();return true;
}
function marinAccountDialog(){
  const descriptions={handbook:'직원 안내 · 학생 복지 · 수업 기준',tips:'판단 결과 확인과 시안 고르기',members:'소속 회사와 담당 업무 확인',admin:'직원 관리와 초대 및 성과 확인',settings:'회사 정보 · 초대 · 수집 설정'};
  const entry=(label,description,action,view,extra='',attrs='')=>`<button type="button" class="workspace-settings-link${extra}" data-action="${action}" ${action==='command-tab'?`data-tab="${view}"`:''} ${attrs}>${workspaceFeltIcon(view)}<span><strong>${escape(label)}</strong><small>${escape(description)}</small></span>${icon('right')}</button>`;
  const company=state.data?.companyName&&state.data.companyName!=='SYNK'?` · ${state.data.companyName}`:'';
  const platform=state.platformUrl?`<a class="workspace-settings-link" href="${escape(state.platformUrl)}" rel="noreferrer" referrerpolicy="no-referrer">${workspaceFeltIcon('external')}<span><strong>SYNK 플랫폼</strong><small>플랫폼 앱으로 이동</small></span>${icon('external')}</a>`:'';
  modal('계정',escape((state.user?.name||'')+company),`<nav class="workspace-settings-list" aria-label="계정과 워크스페이스">${entry('찾기','프로젝트 · 자료 · 메뉴','command','marketing',' account-find')}${entry('내 할 일','나에게 맡겨진 대화 속 할 일','marin-workroom-panel','tasks','','data-panel="tasks"')}${entry('저장한 메시지','다시 볼 메시지와 업무 자료','marin-workroom-panel','bookmark','','data-panel="saved"')}${typeof openMarinProfile==='function'?entry('내 업무 카드','맡은 역할과 협업 방식','marin-profile','members'):''}${isAdmin()?`${entry('직원 초대','회사와 역할을 정해 초대 링크 만들기','invite','user')}${entry('초대 관리','보낸 초대 확인과 취소','wa-invites','members')}`:''}${workspaceUtilityTabs().map(([id,label])=>entry(label,descriptions[id]||'','command-tab',id)).join('')}${entry('로그인 정보','내 이메일 확인과 비밀번호 변경','account-login-info','lock')}${entry('SYNK ID','계정 연결과 로그인 관리','synk-id-account','user')}${entry('이 기기의 알림','브라우저 푸시 알림 켜기·끄기','device-notifications-open','bell')}${platform}</nav><div class="workspace-settings-footer">${button('로그아웃','logout','logout','quiet')}</div>`);
}
document.addEventListener('input',event=>{if(event.target.id!=='marin-input')return;marinHome.draft=event.target.value;saveMarinSession();resizeMarinInput(event.target);const send=document.getElementById('marin-send');if(send)send.disabled=marinHome.pending||!marinHome.draft.trim();});
window.addEventListener('resize',()=>{if(typeof state!=='undefined'&&state.tab==='home')resizeMarinInput();});
document.addEventListener('compositionstart',event=>{if(event.target.id==='marin-input')marinHome.composing=true;});
document.addEventListener('compositionend',event=>{if(event.target.id==='marin-input')marinHome.composing=false;});
document.addEventListener('keydown',event=>{if(event.target.id==='marin-input'&&event.key==='Enter'&&!event.shiftKey&&!event.isComposing&&event.keyCode!==229&&!marinHome.composing){event.preventDefault();void submitMarinMessage();}});
document.addEventListener('submit',event=>{if(event.target.id==='marin-form'){event.preventDefault();void submitMarinMessage();}});
document.addEventListener('click',event=>{
  const target=event.target.closest?.('[data-action^="next-"]');if(!target||target.disabled||!state.user)return;
  ensureMarinNextSession();const action=target.dataset.action;
  if(action==='next-recommend')void requestMarinNext();
  if(action==='next-open')void openMarinNext(target.dataset.key);
  if(action==='next-skip'&&!marinNext.pending){if(marinNext.data?.next)marinNext.excluded=[...new Set([...marinNext.excluded,marinNext.data.next.key])].slice(-100);marinNext.help=false;saveMarinNext();void requestMarinNext();}
  if(action==='next-restore'&&!marinNext.pending){marinNext.excluded=[];marinNext.help=false;saveMarinNext();void requestMarinNext();}
  if(action==='next-help'){marinNext.help=!marinNext.help;syncMarinNext();}
  if(action==='next-all')openWorkspaceDestination({type:'messenger',label:'대화 업무 보기',panel:'workday'});
  if(action==='next-domain'&&['lectures','path'].includes(target.dataset.tab)&&(typeof waNavigationAllowed!=='function'||waNavigationAllowed(target.dataset.tab))){if(typeof waClearWorkTarget==='function')waClearWorkTarget();selectWorkspaceView(target.dataset.tab);if(typeof syncWorkspaceLocation==='function')syncWorkspaceLocation();render();if(typeof window!=='undefined')window.scrollTo?.(0,0);}
});
document.addEventListener('toggle',event=>{if(event.target.matches?.('.next-assistant')){marinNext.asking=event.target.open;if(event.target.open)resizeMarinInput();}},true);
window.addEventListener('focus',()=>{if(state.user&&state.tab==='home'){if(typeof waSyncMine==='function')waSyncMine();if(marinNext.started)syncMarinNext();}});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&state.user&&state.tab==='home'){if(typeof waSyncMine==='function')waSyncMine();if(marinNext.started)syncMarinNext();}});
document.addEventListener('click',event=>{const target=event.target.closest?.('[data-action]');if(!target||target.disabled)return;const action=target.dataset.action;if((action==='marin-workroom-panel'||action==='marin-profile')&&target.closest?.('#ws-tools-drawer')&&typeof setWorkspaceToolsOpen==='function'&&typeof workspaceToolsOpen==='function'&&workspaceToolsOpen())setWorkspaceToolsOpen(false,{restoreFocus:false});if(action==='marin-retry')void submitMarinMessage(true);if(action==='staff-stories-retry')retryStaffStoriesAssets();if(action==='marin-action')void dispatchMarinAction(target.dataset.entry,target.dataset.index).catch(error=>notify(error.message));if(action==='marin-account')marinAccountDialog();if(action==='marin-workroom-panel'&&['tasks','saved'].includes(target.dataset.panel)&&target.closest?.('#overlay')&&typeof closeModal==='function')closeModal();if(action==='marin-workroom-panel'&&['tasks','saved'].includes(target.dataset.panel))openWorkspaceDestination({type:'messenger',label:target.dataset.panel==='tasks'?'내 할 일':'저장한 메시지',panel:target.dataset.panel});if(action==='marin-profile'&&typeof openMarinProfile==='function')void openMarinProfile();if(action==='marin-clear'){Object.assign(marinHome,{entries:[],draft:'',error:'',pending:false,request:marinHome.request+1});saveMarinSession();render();document.getElementById('marin-input')?.focus();}});

document.addEventListener('click',event=>{const target=event.target.closest?.('[data-action="marin-suggest"]');if(!target||!state.user)return;ensureMarinSession();marinHome.draft=target.dataset.prompt||'';saveMarinSession();const input=document.getElementById('marin-input');if(input){input.value=marinHome.draft;input.focus();}syncMarinHome();});
