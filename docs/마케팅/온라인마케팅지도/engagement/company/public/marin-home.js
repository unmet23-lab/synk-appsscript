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
// 방과 묶음 이름은 2026-12-15부터 두 사업부 일곱 부서를 따른다(회사 코드 co는 그대로)
const WS_COMPANY_NAMES={SHIFT:'ACADEMY',PULSE:'PULSE',PATH:'LIFE'};
// 오프라인 한국어 학원의 「한국어 교육」 방(lab)은 12-12에 숨겼다가 2026-12-16에 걷어 냈다. 그 방에 모이던 SNS 일은 제작 책상으로 간다.
const WS_ROOMS=[
  {id:'shift',name:'ACADEMY AI 강의',short:'ACADEMY',job:'ACADEMY',co:'SHIFT',alt:'SYNK SHIFT의 AI 강의와 솔리오 공간'},
  {id:'pulse',name:'PULSE 광고 제작',short:'PULSE',job:'PULSE',co:'PULSE',alt:'PULSE 광고 제작 스튜디오'},
  {id:'path',name:'LIFE 유학 상담',short:'LIFE 유학',job:'LIFE 유학',co:'PATH',alt:'LIFE 유학 정착 상담실'},
  {id:'lounge',name:'라운지 메신저',short:'라운지',job:'메신저 라운지',co:'',alt:'라운지 메신저 대화 공간'},
  {id:'desk',name:'제작 책상 만들기',short:'제작 책상',job:'제작 책상',co:'',alt:'제작 책상 편집 공간'},
];
const WS_GROUPS={crm:'고객 긴급 대기',tips:'공유한 게시물 시안',clients:'PULSE 고객 일',messenger:'메신저 내 할 일',schedule:'ACADEMY와 LIFE 일정',sns:'SNS 게시물 검토'};
// 11-25 유호님 「흩어져서 보여주지말고 … 순위를 파악해서 원클릭으로 중요순서대로」(설계 13절): 무리 · 때 · 방으로 나누지 않고 한 줄로 세운다.
const WS_TURN_GROUPS=['crm','tips','clients','messenger','schedule'];
const WS_ROOM_GROUPS={shift:['crm','schedule'],pulse:['crm','clients'],path:['crm','schedule'],lounge:['messenger'],desk:['crm','tips','sns']};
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
  if(typeof workspaceInbox!=='undefined')Object.assign(workspaceInbox,{sel:'',detail:false,noteFor:'',chatConfirm:'',skipped:[],view:'turn',drafts:{},replies:{},replyFrom:{},sent:{},firstPick:true});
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
// SNS 판의 계정: /api/social/simple의 accounts[](business · brand)에 판의 손잡이를 맞춘다. SNS 일은 모두 제작 책상 방에 모이고,
// 한국어 숏폼 채널(LAB 계정, 지금 STUDIOS)의 게시물만 그 채널의 산호 표시를 단다.
function wsSnsStudios(review,accounts){
  return (review.plates||[]).some(plate=>(accounts||[]).some(account=>account.platform===plate.platform&&account.handle===plate.handle&&(account.business==='LAB'||/^LAB\b/i.test(account.brand||''))));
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
// 기다린 시간은 「째 대기」로 쓴다(여섯째 판). 「1일 6시간 지연」이 기한을 넘긴 시간처럼 읽혀서다. 늦음은 빨강이 알린다
function wsWaitLabel(hours){
  const h=Math.floor(Number(hours||0));
  if(!Number.isFinite(h)||h<=0)return '';
  if(h>=24){const d=Math.floor(h/24),rem=h%24;return rem?`${d}일 ${rem}시간째 대기`:`${d}일째 대기`;}
  return `${h}시간째 대기`;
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
      notes.push({group:'sns',kind:'sns',room:'desk',studios:wsSnsStudios(review,D.accounts),key:`sns:${review.postId}:${review.at}`,review,late:isLate,title:review.title||'제목 없는 게시물',ctx:handles.join(' · '),time:String(review.at||'').slice(11,16)});
    }
  }
  const skipped=typeof workspaceInbox!=='undefined'&&Array.isArray(workspaceInbox.skipped)?workspaceInbox.skipped:[];
  for(const item of items){item.rank=wsRankOf(item,today);item.why=wsWhy(item,today);item.late=Boolean(item.due)&&item.due<today;}
  const later=key=>skipped.indexOf(key);
  items.sort((a,b)=>later(a.key)-later(b.key)||wsBandOf(a)-wsBandOf(b)||a.rank-b.rank||(a.due||'9999').localeCompare(b.due||'9999')||(a.since||'9999').localeCompare(b.since||'9999')||a.key.localeCompare(b.key));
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
  const feature={shift:'lectures',pulse:'clients',path:'path'}[room.id];
  return (access.companies||[]).includes(room.co)||(typeof waFeature==='function'&&waFeature(feature));
}
// ── 사무실(12-13 유호님 「응, 옮겨 지어」, 설계 워크스페이스_클라이언트_설계_20261213.md 3.2) ──
// 받은편지함 짜임에 속성 칸을 더한 세 칸이다. 목록(내 차례와 알아 둘 것 두 갈래), 자세히(고른 일 하나와 그 일의 동작), 속성(1280 이상, 그 아래는 자세히 맨 위).
// 과녁 규칙: 글쇠와 오른쪽 클릭 메뉴는 자세히 칸이 그린 일의 키(data-ws-detail-key)가 고른 키와 같을 때 그 칸 안의 보이는 단추를 누르는 길로만 나간다.
// 선택 규칙: workspaceInbox.sel은 사용자 사건 처리기와 그 요청의 응답 안에서만 바뀐다(처음 고름 한 번만 예외). 그리기는 읽기만 한다.
// 층 규칙: 위에 무언가 열려 있는지는 workspace.js의 wsLayerOpen() 하나로 본다.
const WS_BANDS=['급한 일','답을 기다리는 사람','오늘 챙길 일','나머지'];
// 순위가 놓이는 띠. 검토 중인 문의도 답장이 나가기 전에는 답을 기다리는 손님이라 신규 바로 뒤, 같은 띠에 선다. 서버가 챙겨 준 알림(시안 확인, 유학 마감)은 급해지기 전에는
// 오늘 챙길 일이고, 오늘 연락하기로 약속한 고객만 답을 기다리는 사람이다.
function wsBandOf(item){const band=Math.min(3,Math.max(0,Number(item.rank)||0));return item.kind!=='crm'?band:band&&/^crm-rem:(?!pulse-followup:)/.test(item.crm?.id||'')?2:Math.min(band,1);}
const WS_NOTE_BANDS=[['tips','방금 고른 시안','공유 게시물 화면'],['schedule','다가오는 일정','ACADEMY와 LIFE 화면'],['sns','AI가 확인 중인 SNS','SNS 화면']];
const WS_NOTE_LIMIT=40;
const WS_KEY_GROUP={crm:'crm',tip:'tips',client:'clients',chat:'messenger',work:'schedule',sns:'sns'};
// 글쇠가 누르는 단추(과녁 규칙). 「다음 일」은 일의 동작이 아니라 Ctrl Enter가 누르지 않는다.
const WS_KEY_ACT='#ws-inbox-detail-body .ws-dpad .ws-acts :is(.ws-btn-primary,.ws-btn-decide):not([data-action="ws-queue-next"])';
const WS_KEY_SKIP='#ws-inbox-dbar [data-action="ws-queue-skip"]';
const WS_KEY_REPLY='#ws-inbox-detail-body .ws-dpad :is([data-action="ws-crm-copy"],[data-action="ws-chat-open"])';

function wsSourceText(item){
  if(item.kind==='crm')return item.crm?.kind==='inquiry'?'홈페이지 문의':item.crm?.kind==='path_case'?'LIFE 유학 상담':'고객 리마인더';
  if(item.kind==='tip')return '공유하신 게시물 시안';
  if(item.kind==='client')return '마케팅 고객 일';
  if(item.kind==='chat')return '메신저 할 일';
  if(item.kind==='schedule')return item.row?.company==='PATH'?'LIFE 정착 일정':'ACADEMY AI 강의 일정';
  return 'SNS 검토';
}
function wsSourceMark(item){return item.kind==='client'?workspaceCompanyMark('PULSE'):item.kind==='schedule'?workspaceCompanyMark(item.row?.company):item.kind==='sns'&&item.studios?workspaceCompanyMark('LAB'):'';}
// 일의 종류 그림(여섯째 판): 홈페이지 문의는 창, 학생 상담은 학생, 다시 챙길 일과 일정은 달력, 영상 일은 화면과 재생 삼각
function wsKindGlyph(item){if(item?.kind==='crm')return item.crm?.kind==='path_case'?'student':item.crm?.kind==='reminder'?'calendar':'web';return {tip:'tip',client:'film',chat:'chat',schedule:'calendar',sns:'sns'}[item?.kind]||'inbox';}
function wsOfficeRooms(){return WS_ROOMS;}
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
// 줄 맨 앞은 일의 종류 그림 하나(16px, 옅은 색)다. 사람 이름표 원은 두지 않는다(여섯째 판, 글로 읽는 줄)
function wsRowLead(item){return `<span class="v6-kind" aria-hidden="true">${workspaceShellGlyph(wsKindGlyph(item))}</span>`;}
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
  return `<div class="ws-rw"><button type="button" class="ws-row${note?' is-note':''}${quiet?' is-quiet':''}" data-action="ws-inbox-select" data-key="${escape(item.key)}" tabindex="${tab?0:-1}"${selected?' aria-current="true"':''} aria-controls="ws-inbox-detail">${wsRowLead(item)}<span class="ws-r-main"><span class="ws-r1"><span class="ws-rt">${escape(item.title)}</span><span class="ws-rh-slot" data-n="${note?1:2}" aria-hidden="true"></span>${at?`<span class="ws-rat">${escape(at)}</span>`:''}</span><span class="ws-r2"><span class="ws-rp">${who?`<b>${escape(who)}</b>`:''}${escape(say)}</span>${when?`<span class="ws-rtime${late?' is-late':''}">${escape(when)}</span>`:''}</span></span>${late?'<span class="sr-only">, 늦은 일</span>':''}</button>${wsRowHover(item,{note,time:when||at,late:Boolean(when)&&late})}</div>`;
}
// 고객 일의 먼저 할 일 하나(수락, 완료, 없으면 첫 동작). 자세히의 주 단추와 줄 바로가기가 같은 것을 고른다
function wsClientActions(item){return (item?.data?.actions||[]).filter(action=>['start','complete','accept','request_changes','reopen'].includes(action.action));}
function wsClientFirstAction(item){const actions=wsClientActions(item);return actions.find(action=>['accept','complete'].includes(action.action))||actions.find(action=>action.action!=='request_changes')||null;}
// 줄에 머무르면 받은 때 자리에 바로가기 둘(나중에, 그 일의 R이나 Ctrl Enter)이 나온다. 줄 단추 안에 단추를 넣을 수 없어 줄의 형제로 두고
// 탭 순서에서는 뺀다(글쇠 H, R, Ctrl Enter와 오른쪽 클릭 메뉴가 같은 일을 한다). 알아 둘 것 줄에는 「나중에」가 없다
function wsRowHover(item,{note=false,time='',late=false}={}){
  const key=escape(item.key),button=(rk,glyph,label,keys='')=>`<button type="button" class="ws-rh" data-action="ws-row-key" data-rk="${rk}" data-key="${key}" tabindex="-1" aria-label="${escape(label)}" title="${escape(keys?`${label} (${keys})`:label)}">${workspaceShellGlyph(glyph)}</button>`;
  let second;
  if(item.kind==='crm'&&item.crm?.draftReply)second=button('reply','copy','답장 복사','R');
  else if(item.kind==='chat'&&item.task?.channelId)second=button('reply','chat','대화 열기','R');
  else if(item.kind==='client'&&wsClientFirstAction(item)){const first=wsClientFirstAction(item);second=button('act','check',`${first.label||'처리'} 단추로 이동`);}
  else second=button('open','open','열기');
  // 끝의 보이지 않는 시간 글은 실제 시간 열과 같은 폭을 차지해 바로가기를 시간 바로 왼쪽에 세운다(workspace-client.css 「줄 바로가기의 짜임」)
  return `<span class="ws-rhov">${note?'':button('later','clock','나중에','H')}${second}<span class="ws-rh-ghost${late?' is-late':''}" aria-hidden="true">${escape(time)}</span></span>`;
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
  return `<button type="button" class="ws-row is-qd${done?' is-done':''}" data-action="ws-inbox-select" data-key="qd" tabindex="${tab?0:-1}"${selected?' aria-current="true"':''} aria-controls="ws-inbox-detail"><span class="ws-av is-kind" aria-hidden="true">${workspaceShellGlyph(done?'check':'stamp')}</span><span class="ws-r-main"><span class="ws-r1"><span class="ws-rt">${done?'오늘 결재 끝':`결재할 안건 <span class="ws-num">${qd.n}</span>건`}</span>${done?'':'<span class="ws-rtime">오늘</span>'}</span><span class="ws-r2"><span class="ws-rp">${done?'오늘 결재할 안건을 모두 마쳤습니다':'열어서 승인하거나 반려합니다'}</span></span><span class="v5-go" aria-hidden="true">${workspaceShellGlyph('chev')}</span></span></button>`;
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
// 결재 줄은 급한 일과 답을 기다리는 손님 바로 뒤에 선다. 그런 손님이 없으면 목록 맨 위다. 「나중에 볼 일」로 미룬 손님은 세지 않는다.
function wsQdAt(turn){const skipped=new Set(workspaceInbox.skipped||[]);let at=0;turn.forEach((item,i)=>{if(!skipped.has(item.key)&&wsBandOf(item)<=1)at=i+1;});return at;}
function wsOfficeTurnRows(model,qd=wsQdInfo()){const {turn}=wsOfficeLists(model),keys=turn.map(item=>item.key);if(wsQdShown(qd))keys.splice(wsQdAt(turn),0,'qd');return keys;}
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
// 내 차례의 첫 줄(답을 기다리는 손님이 있으면 그분, 없으면 결재 줄)을 한 번 고른다. 내 차례가 비면 알아 둘 것으로 넘어가지 않는다.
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
  if(!workspaceInbox.replyFrom)workspaceInbox.replyFrom={};
  if(field.value===field.defaultValue){delete workspaceInbox.replies[key];delete workspaceInbox.replyFrom[key];}
  else{workspaceInbox.replyFrom[key]=wsReplyFrom(field);workspaceInbox.replies[key]=String(field.value);}
}
// 답장 칸의 글이 시작된 초안(글, 제목, 딸린 것). 고쳐 쓰기 시작할 때의 것을 고친 글과 함께 기억한다. 그사이 새 초안이 와 칸을 다시 그려도
// 고친 글은 그 초안이 답한 문의에만 답한다(새로 온 문의까지 답변 완료로 넘기지 않는다)
function wsReplyFrom(field){
  const key=field?.dataset?.key||'';
  return typeof workspaceInbox.replies?.[key]==='string'&&workspaceInbox.replyFrom?.[key]||{draft:String(field?.defaultValue||''),subject:field?.dataset?.subject||'',given:field?.dataset?.given||''};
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
// 휴대폰 「사무실」 제목 위 오늘 날짜(App Store 「투데이」 탭의 날짜 머리)
function wsTodayLong(){try{return new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'long',day:'numeric',weekday:'long'}).format(new Date());}catch{return '';}}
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
  const head=`<h1 class="sr-only" id="ws-inbox-title">사무실</h1><div class="ws-o-big"><span aria-hidden="true">사무실<span class="v4-day">${escape(wsTodayLong())}</span></span><button type="button" class="ws-ib" data-action="command" aria-label="찾기와 명령">${workspaceShellGlyph('search')}</button></div>${seg}<span class="ws-sp"></span><label class="ws-o-room"><span class="sr-only">업무 고르기</span><select data-action="ws-office-room">${options}</select></label><button type="button" class="ws-ib v5-tb" data-crm-action="daily-wrapup" aria-label="오늘 마감 요약" title="오늘 마감 요약">${workspaceShellGlyph('wrap')}오늘 마감</button>`;
  // 목록 위 얇은 줄: 소속 안내, 미지정 안내, 못 읽은 묶음과 다시 읽기 하나
  const failed=[...(view==='turn'?ts.failed:ns.failed)],names=failed.map(group=>WS_GROUPS[group]);
  if(view==='turn'&&qd.allowed&&qd.free&&qd.failed){failed.unshift('qd');names.unshift('결재할 안건');}
  const scope=typeof waScopeBar==='function'?waScopeBar():'',notice=typeof waWorkTargetNoticeHtml==='function'?waWorkTargetNoticeHtml():'';
  const fail=failed.length?`<div class="ws-o-fail" role="status"><span><i class="ws-sq is-r" aria-hidden="true"></i><span>일부를 불러오지 못했습니다: ${escape(names.join(', '))}</span></span><button type="button" class="ws-btn ws-btn-text" data-action="ws-turn-retry" data-group="${escape(failed.join(','))}">다시 읽기</button></div>`:'';
  const rows=wsOfficeRows(model,qd),tabKey=rows.includes(sel)?sel:rows[0]||'';
  let body='';
  if(view==='turn'){
    // 결재판 줄은 일 하나가 아니라 안건 묶음이라 띠 없이 한 줄로 두고, 답을 기다리는 손님 바로 뒤에 세운다(12-26. 그전에는 맨 위). 띠들의 수를 더하면 「내 차례」 수와 같다(맹검 12-13: 배지 6, 줄 7)
    const pin=shown?`<div class="ws-qd-pin">${wsQdRowHtml(qd,{selected:sel==='qd',tab:tabKey==='qd'})}</div>`:'',pinAt=pin?wsQdAt(turn):-1;
    // 순위가 바뀌는 자리에만 얇은 띠: 0 급한 일, 1 답을 기다리는 사람, 2 오늘 챙길 일, 3 이상 나머지. H로 미룬 일은 맨 뒤 「나중에 볼 일」 띠 하나로.
    const skipped=new Set(workspaceInbox.skipped||[]),bandOf=item=>skipped.has(item.key)?'later':wsBandOf(item),sizes=new Map();
    for(const item of turn)sizes.set(bandOf(item),(sizes.get(bandOf(item))||0)+1);
    let last=null;
    for(const [i,item] of turn.entries()){
      if(i===pinAt)body+=pin;
      const band=bandOf(item);
      if(band!==last){last=band;body+=band==='later'?wsBandHtml('나중에 볼 일',sizes.get(band),'is-later'):wsBandHtml(WS_BANDS[band],sizes.get(band));}
      body+=wsRowHtml(item,{selected:item.key===sel,tab:item.key===tabKey,today,quiet:band==='later'||band===3});
    }
    if(pinAt===turn.length)body+=pin;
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
  if(item.kind==='schedule'){const row=item.row||{};return [...head,['부서',row.company?`${workspaceCompanyMark(row.company)}<span>${escape(WS_COMPANY_NAMES[row.company]||row.company)}</span>`:''],['날짜',row.date?due(row.date):'일정 미정']];}
  if(item.kind==='sns'){const review=item.review||{},plates=(review.plates||[]).map(plate=>`<span class="ws-plate"><span>${escape(typeof ssPfName==='function'?ssPfName(plate.platform):plate.platform)}</span> <span class="ws-mono">${escape(plate.handle||'')}</span></span>`).join('');return [...head,['나가는 때',`<span class="ws-mono">${escape(review.at||'')}</span>${item.late?' <span class="ws-tag is-warn">시각 지남</span>':''}`],['계정',plates]];}
  return head;
}
// 관련: 이 일과 이어진 곳(고객 기록, 고객 화면, 시안과 원본). 자세히 아래 고정 칸에 이미 있는 여는 단추는 다시 두지 않는다
function wsRelatedLinks(item){
  const key=escape(item.key),links=[];
  if(item.kind==='crm'&&item.crm?.href&&wsCrmCanSend(item))links.push(`<button type="button" class="ws-rl-a" data-action="ws-crm-open" data-key="${key}">${workspaceShellGlyph('person')}<span>${escape(String(item.crm.customerName||'').trim()?`${String(item.crm.customerName).trim()} 고객 기록`:'고객 기록')}</span><span class="ws-rl-go" aria-hidden="true">${workspaceShellGlyph('chev')}</span></button>`);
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
  const pairs=list=>list.map(([label,value])=>`<div class="ws-pr" data-k="${escape(label)}"><dt>${escape(label)}</dt><dd>${value}</dd></div>`).join('');
  if(inline){const all=links.length?[...rows,['관련',links.join('')]]:rows;return all.length?`<section class="ws-pg"><h3>속성</h3><dl class="ws-pl">${pairs(all)}</dl></section>`:'';}
  // 넓은 화면 오른쪽 맥락 칸(여섯째 판): 고객 문의, 메신저 할 일, 고객 일은 고객이나 대화방, 속성 표, 지난 기록이나 첨부와 버전
  const ctx=['crm','chat','client'].includes(item.kind)?wsV6Ctx(item,model):'';
  if(ctx)return ctx;
  const props=rows.length?`<section class="ws-pg"><h3>속성</h3><dl class="ws-pl">${pairs(rows)}</dl></section>`:'';
  const rel=links.length?`<section class="ws-pg ws-rel"><h3>관련</h3><ul class="ws-rl">${links.map(link=>`<li>${link}</li>`).join('')}</ul></section>`:'';
  const hist=wsHistHtml(item,model?.today||wsKstDate());
  return props+rel+(hist?`<section class="ws-pg ws-hist-g"><h3>기록</h3>${hist}</section>`:'');
}
// 관리자가 고객 문의에 사무실에서 바로 답장 메일을 보낼 수 있는지(솔리오 앱 의견과 시연 화면은 메일 주소가 없거나 보내지 않는다)
function wsCrmInquiryId(c){const id=String(c?.id||'');return id.startsWith('crm-inq:')?id.slice(8):id;}
// 답장 칸에 미리 들어 있는 글의 이름(서버 crm-hub-reminders.mjs의 draftSource). 운영 승인함에 올라온 초안만 AI 초안이라 부르고, 미리 정해 둔 글과 모르는 값(옛 서버)은 기본 답장이다
const WS_DRAFT_NAMES={
  approval:{title:'AI가 준비한 답장 초안',short:'AI 초안',edited:'고친 초안',reset:'초안으로 되돌리기'},
  saved:{title:'저장해 둔 답장',short:'저장한 답장',edited:'고친 답장',reset:'저장한 답장으로 되돌리기'},
  quote:{title:'기본 답장(견적 답장은 운영 승인함에 있습니다)',short:'견적은 운영 승인함에 있습니다',edited:'고친 답장',reset:'기본 답장으로 되돌리기'},
  basic:{title:'기본 답장',short:'기본 답장',edited:'고친 답장',reset:'기본 답장으로 되돌리기'},
};
function wsDraftName(c){return WS_DRAFT_NAMES[c?.draftSource]||WS_DRAFT_NAMES.basic;}
// 그 글이 어디서 왔는지 가운데 흐름에 적는 한 줄. 휴대폰은 기록 줄을 숨기지만, 보내기 전에 꼭 알아야 하는 말(keep)은 그대로 보인다
function wsDraftNote(c){
  const keep={keep:true};
  if(c.draftSending)return wsV6Sys('make','승인하신 답장이 곧 나갑니다. 여기서 고쳐 보내면 이 글만 나가고 승인하신 초안은 나가지 않습니다.',c.draftAt||'',keep);
  if(c.draftSource==='approval')return c.draftRows?.length?wsV6Sys('make',`AI가 이 고객의 문의 ${c.draftRows.length+1}건에 함께 답하는 초안을 써 운영 승인함에 올려 두었습니다.`,c.draftAt||'',keep):wsV6Sys('make','AI가 문의를 읽고 답장 초안을 써 운영 승인함에 올려 두었습니다.',c.draftAt||'');
  if(c.draftSource==='quote')return wsV6Sys('make','견적 답장은 운영 승인함에서 금액을 확인하고 보내 주세요.',c.draftAt||'',keep);
  if(c.draftSource==='saved')return wsV6Sys('make','고쳐 쓴 답장이 저장되어 있습니다.');
  return wsV6Sys('make',`${c.inquiryType?`<b>${escape(c.inquiryType)}</b> 문의로 나누고 `:''}기본 답장을 넣어 두었습니다.`,c.classifiedAt||'');
}
// 승인함에 올라온 초안에 딸린 「보내기 전에 확인할 것」. 정해 둔 값과 조건이 다르다는 알림도 여기에 온다. 이미 나가고 있는 답장에는 보이지 않는다
function wsDraftChecks(c){return c?.draftSource==='approval'&&!c.draftSending&&Array.isArray(c.draftChecks)?c.draftChecks.filter(text=>typeof text==='string'&&text.trim()):[];}
// 승인함에 올라온 초안에 딸린 것: 확인할 것, 그 카드, 한 통으로 함께 답하는 이 고객의 다른 문의. 답장 칸에 적어 두었다가 보내기 확인 창에 그대로 넘긴다
function wsReplyGiven(c){return c?.draftSource==='approval'?JSON.stringify({checks:wsDraftChecks(c),card:c.draftCard,together:c.draftRows}):'';}
// 답장 칸 머리와 보내기 확인 창이 같은 제목을 쓴다(Fable F5). 운영 승인함에 올라온 초안은 그 초안의 제목을, 그 밖에는 확인 창의 기본 제목 함수가 있으면 그것을 쓴다
function wsCrmSubject(c){if(c?.draftSource==='approval'&&c.draftSubject)return String(c.draftSubject);const label=String(c?.inquiryType||'').trim();return typeof crmInquiryReplySubject==='function'?crmInquiryReplySubject(label):`[SYNK] ${label||'문의'} 답변드립니다`;}
function wsCrmCanSend(item){
  const c=item?.crm;
  return Boolean(c)&&c.kind==='inquiry'&&!String(item.title||'').startsWith('[솔리오]')&&!wsDemo()&&typeof state!=='undefined'&&state.user?.role==='admin'&&Boolean(wsCrmInquiryId(c));
}
// 자세히 아래 고정 칸: 위에 답장 칸이나 고칠 점 칸, 아래 오른쪽 끝에 주 단추
// 두 글쇠(Ctrl Enter)는 칩 둘로 그리도록 따로도 적는다(data-v6k1, data-v6k2)
// 대체 글쇠가 함께 적힌 단추(「Control+Enter R」)는 첫 글쇠로 칩을 그리고 나머지는 data-kbd-alt로 머무름 안내에 적는다
function wsDockKeys(html){return String(html||'').replace(/aria-keyshortcuts="([^"]+)"/g,(all,keys)=>{const name=combo=>combo.split('+').map(part=>part==='Control'?'Ctrl':part).join(' '),[main,...rest]=keys.trim().split(/\s+/),label=name(main),parts=label.split(' '),alt=rest.map(name).join(', ');return `${all} data-kbd="${escape(label)}"${parts.length===2?` data-v6k1="${escape(parts[0])}" data-v6k2="${escape(parts[1])}"`:''}${alt?` data-kbd-alt="${escape(alt)}"`:''}`;});}
function wsDockHtml(top,buttons,after=''){return top||buttons||after?`<div class="ws-dock">${wsDockKeys(top)}${buttons?`<div class="ws-acts">${wsDockKeys(buttons)}</div>`:''}${after}</div>`:'';}
// 위 막대: 출처와 순번, 「나중에」(내 차례 일에만), 「다음 일」
function wsDetailBarHtml(item,model,key,rows){
  // 순번은 목록 머리와 아래 탭의 「내 차례」 수와 같은 셈이다. 결재판 줄은 일 하나가 아니라 안건 묶음이라 세지 않는다(맹검 12-13: 4 / 7과 6이 어긋남).
  // 「다음 일」은 그대로 목록의 다음 줄(결재판 줄 포함)이다
  const at=key?rows.indexOf(key):-1,work=rows.filter(entry=>entry!=='qd'),pos=key&&key!=='qd'?work.indexOf(key):-1;
  const crumb=item?`${workspaceShellGlyph(wsKindGlyph(item))}<span>${escape(wsSourceText(item))}</span>`:key==='qd'?`${workspaceShellGlyph('stamp')}<span>오늘 1분 결재판</span>`:`${workspaceShellGlyph('inbox')}<span>${wsOfficeView()==='notes'?'알아 둘 것':'내 차례'}</span>`;
  const later=item&&model.items.some(entry=>entry.key===item.key)?`<button type="button" class="ws-btn ws-btn-text" data-action="ws-queue-skip" data-key="${escape(item.key)}" aria-keyshortcuts="H">${workspaceShellGlyph('clock')}나중에</button>`:'';
  const next=(item||key==='qd')&&at>=0&&rows[at+1]?`<button type="button" class="ws-btn ws-btn-text" data-action="ws-queue-next" aria-keyshortcuts="J">다음 일${workspaceShellGlyph('next')}</button>`:'';
  // 자세히를 내려 읽어 제목이 지나가면 머리줄에 이 일의 제목이 오른다(wsV6HeadTitle이 .v6-past를 단다)
  return `<span class="ws-crumb">${crumb}${pos>=0?`<span class="ws-pos">${pos+1} / ${work.length}</span>`:''}${item?`<b class="v6-crumb-t" aria-hidden="true">${escape(item.title)}</b>`:''}</span>${later}${next}`;
}
// 고른 일이 없을 때: 목록의 상태 글(확인하는 중, 일부를 불러오지 못했습니다, 지금 내 차례인 일이 없습니다), 목록에 줄이 있으면 「왼쪽에서 일을 고르세요」. 동작 단추는 없다.
function wsDetailEmptyHtml(model,qd,rows){
  const notes=wsOfficeView()==='notes',room=wsOfficeRoom(),st=wsGroupsState(model,notes?wsOfficeNoteGroups(room):wsOfficeTurnGroups(room));
  const waiting=!notes&&workspaceInbox.firstPick&&wsO.armed&&(st.loading.length>0||qd.allowed&&qd.free&&!qd.got);
  let title,lead='',quiet=false;
  if(waiting){title=st.loading.length?wsLoadingTitle(st.loading):'불러오는 중';lead=st.loading.length?wsWaitText(st.loading):'잠시만 기다려 주세요.';}
  else if(rows.length){title='목록에서 일을 고르세요';lead=st.loading.length?'아직 확인하는 묶음이 있습니다.':st.failed.length?'일부를 불러오지 못했습니다.':'';}
  else{
    title=st.loading.length?wsLoadingTitle(st.loading):st.failed.length?'일부를 불러오지 못했습니다':notes?'알아 둘 것이 없습니다':room?'이 업무에는 지금 내 차례인 일이 없습니다':'지금 내 차례인 일이 없습니다';
    lead=st.loading.length?wsWaitText(st.loading):st.failed.length?'0개라는 뜻이 아닙니다. 목록 위에서 다시 읽기를 눌러 주세요.':'새 일이 오면 목록에 바로 올라옵니다.';
    // 목록 칸이 같은 말을 하므로 자세히 칸에는 되풀이하지 않고, 칸 가운데에 조용한 한 줄만 둔다(메일 앱의 「고른 메시지 없음」 자리, 일곱째 다듬기)
    quiet=!st.loading.length&&!st.failed.length;
    if(quiet){title='고른 일이 없습니다';lead='';}
  }
  return `<div class="ws-dempty${quiet?' is-quiet':''}"><h2 id="ws-detail-title" tabindex="-1">${escape(title)}</h2>${lead?`<span>${escape(lead)}</span>`:''}</div>`;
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
// props는 좁은 화면의 속성 띠이고 제목 바로 아래에 둔다(마크업 순서째로). 고객 문의, 고객 일, 메신저 할 일은 여섯째 판 흐름(wsV6Flow)이다
function wsDetailBodyHtml(item,model,{meta=true,props=''}={}){
  const busy=workspaceTurn.busy.has(item.key),key=escape(item.key),off=busy?' disabled':'',metaHtml=rows=>meta?wsMeta(rows):'';
  const lead=label=>escape(label);
  if(item.kind==='crm'){
    const c=item.crm||{},name=String(c.customerName||'').trim(),send=wsCrmCanSend(item),draft=String(c.draftReply||''),names=wsDraftName(c);
    // 답장 칸(여섯째 판): 메일 작성기처럼 받는 사람과 제목을 한 줄 머리에 두고, 미리 들어 있는 글을 그 자리에서 고쳐 쓴다. 고치면 「고친 초안」이나 「고친 답장」과 되돌리기가 보인다.
    // 관리자는 고객 문의에 바로 메일로 보내고(확인 창을 한 번 더 거친다), 그 밖에는 복사해 쓴다
    // 받는 사람과 제목 머리는 메일로 바로 보낼 수 있는 고객 문의에만 두고, 제목은 보내기 확인 창과 같은 글을 쓴다(Fable F5)
    const to=send?`<div class="v6-to"><span class="v6-to-r"><span class="v6-to-k">받는 사람</span><b>${escape(name)}</b>${c.email?`<span class="v6-to-a">${escape(c.email)}</span>`:''}</span><span class="v6-to-r"><span class="v6-to-k">제목</span><span class="v6-to-s">${escape(wsCrmSubject(c))}</span></span>${draft?`<span class="v6-to-ai">${names.short}</span>`:''}</div>`:'';
    const reply=send||draft?`<div class="ws-reply">${to}<label class="ws-reply-h" for="ws-reply">${workspaceShellGlyph('reply')}<span>${draft?names.title:'답장'}</span><span class="ws-reply-sub">${send?'고쳐서 바로 보낼 수 있습니다':'고쳐서 복사할 수 있습니다'}</span></label><textarea id="ws-reply" class="ws-ta ws-reply-t" rows="5" maxlength="4000" data-key="${key}" data-draft="${escape(c.draftSource||'')}"${send?` data-subject="${escape(wsCrmSubject(c))}" data-given="${escape(wsReplyGiven(c))}"`:''} placeholder="고객에게 보낼 답장을 적어 주세요.">${escape(draft)}</textarea>${draft?`<div class="v6-draft"><span class="v6-draft-k">${names.short}</span><button type="button" class="v6-draft-reset" data-v6-reset="${key}">${workspaceShellGlyph('undo')}<span>${names.reset}</span></button></div>`:''}</div>`:'';
    const reset=draft?`<button type="button" class="ws-btn ws-btn-text v6-reset" data-v6-reset="${key}">${names.reset}</button>`:'';
    const snooze=c.kind==='reminder'?`<button type="button" class="ws-btn ws-btn-text" data-action="ws-crm-snooze" data-key="${key}"${off}>3일 뒤 알림</button>`:'';
    const copy=draft?`<button type="button" class="ws-btn ws-btn-line" data-action="ws-crm-copy" data-key="${key}" aria-keyshortcuts="R">${workspaceShellGlyph('copy')}답장 복사</button>`:'';
    const open=c.href&&!send?`<button type="button" class="ws-btn ws-btn-primary" data-action="ws-crm-open" data-key="${key}" aria-keyshortcuts="Control+Enter">${lead(c.kind==='path_case'?'상담 열기':'고객 기록 열기')}</button>`:'';
    const mail=send?`<button type="button" class="ws-btn ws-btn-primary" data-action="ws-crm-send" data-key="${key}" aria-keyshortcuts="Control+Enter" data-key-label="메일 보내기"><span>${name?`<span class="ws-btn-who">${escape(name)} 님께 </span>`:''}메일 보내기</span></button>`:'';
    return `<div class="ws-dpad v6-pad" data-v6="${escape(c.kind||'crm')}"><div class="ws-src">${workspaceShellGlyph('people')}${escape(wsSourceText(item))}</div><h2 class="ws-d-title" id="ws-detail-title" tabindex="-1">${escape(item.title)}</h2>${props}<div class="v6-flow">${wsV6Flow(item,model)}</div>${wsDockHtml(reply,reset+snooze+copy+open+mail)}</div>`;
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
    return `<div class="ws-dpad"><div class="ws-src">${workspaceShellGlyph('tip')}공유한 게시물, ${escape(row.target||'시안')}${item.time?`, ${escape(item.time)}`:''}</div><h2 class="ws-d-title" id="ws-detail-title" tabindex="-1">${escape(item.title)}</h2>${props}${row.note?`<p class="ws-d-lead">${escape(row.note)}</p>`:''}${metaHtml([['받은 곳','텔레그램'],['시안',draft],['원본',source]])}<div class="ws-dock">${acts}</div></div>`;
  }
  if(item.kind==='client'){
    const data=item.data||{},note=workspaceInbox.noteFor===item.key;
    // 먼저 할 일 하나(수락, 완료, 없으면 첫 동작)만 주 단추이고 맨 앞에 선다
    const actions=wsClientActions(item),first=wsClientFirstAction(item);
    const order=first?[...actions.filter(action=>action!==first),first]:actions;
    const buttons=order.map(action=>action.action==='request_changes'?`<button type="button" class="ws-btn ws-btn-line" data-action="ws-client-note" data-key="${key}"${off}>${escape(action.label||'더 고치기')}</button>`:`<button type="button" class="ws-btn ${action===first?'ws-btn-decide':'ws-btn-line'}" data-action="ws-client-act" data-key="${key}" data-workflow="${escape(action.action)}"${off}${action===first?' aria-keyshortcuts="Control+Enter"':''}>${action===first?lead(action.label||action.action):escape(action.label||action.action)}</button>`).join('');
    const form=note?`<div class="ws-fb"><label for="ws-client-note">무엇을 더 고칠지 적어 주세요</label><textarea id="ws-client-note" class="ws-ta" rows="4" maxlength="3000" placeholder="예: 두 번째 장면의 자막을 빼 주세요."></textarea><div class="ws-acts"><button type="button" class="ws-btn ws-btn-text" data-action="ws-client-note-cancel">그만두기</button><button type="button" class="ws-btn ws-btn-primary" data-action="ws-client-act" data-key="${key}" data-workflow="request_changes"${off} aria-keyshortcuts="Control+Enter">${lead('고칠 점 보내기')}</button></div></div>`:'';
    return `<div class="ws-dpad v6-pad" data-v6="client"><div class="ws-src">${workspaceCompanyMark('PULSE')}PULSE 영상 제작, 고객 일${data.projectTitle?`, ${escape(data.projectTitle)}`:''}</div><h2 class="ws-d-title" id="ws-detail-title" tabindex="-1">${escape(item.title)}</h2>${props}<div class="v6-flow">${wsV6Flow(item,model)}</div>${wsDockHtml(form,form?'':buttons)}</div>`;
  }
  if(item.kind==='chat'){
    const task=item.task||{};
    const {acts,hint}=wsChatActions(task,item.reasons),confirm=workspaceInbox.chatConfirm===item.key&&acts.some(act=>act.stage==='changes');
    const first=acts.find(act=>act.primary);
    const buttons=[...acts.filter(act=>!act.primary),...acts.filter(act=>act.primary)].map(act=>`<button type="button" class="ws-btn ${act.primary?'ws-btn-decide':'ws-btn-line'}" data-action="${act.stage==='changes'?'ws-chat-changes':'ws-chat-stage'}" data-key="${key}" data-stage="${act.stage}"${off}${act===first?' aria-keyshortcuts="Control+Enter"':''}>${act===first?lead(act.label):escape(act.label)}</button>`).join('');
    const open=task.channelId?`<button type="button" class="ws-btn ${acts.length?'ws-btn-line':'ws-btn-primary'}" data-action="ws-chat-open" data-key="${key}" aria-keyshortcuts="${acts.length?'R':'Control+Enter R'}">${workspaceShellGlyph('chat')}대화 열기</button>`:'';
    const ask=confirm?`<div class="ws-fb" role="group" aria-labelledby="ws-chat-changes-q"><p id="ws-chat-changes-q">수정 요청으로 바꾸고 대화에서 고칠 점을 남깁니다.</p><div class="ws-acts"><button type="button" class="ws-btn ws-btn-text" data-action="ws-chat-changes-cancel" data-key="${key}">그만두기</button><button type="button" class="ws-btn ws-btn-primary" data-action="ws-chat-changes-confirm" data-key="${key}"${off} aria-keyshortcuts="Control+Enter">수정 요청하고 대화 열기</button></div></div>`:'';
    // 답글 칸(여섯째 판): 원래 글에 바로 답글을 단다(Enter, wsV6SendQuick). 그림 후보의 「…안으로 답글 쓰기」가 이 칸을 채운다
    // 답글은 원래 글에 달리므로 안내는 원래 글을 쓴 사람이다(할 일로 맡긴 사람과 다를 수 있다). 모르면 「원문에 답글」
    const to=String(task.message?.user?.name||'').trim(),hintText=to?`${to} 님에게 답글`:'원문에 답글';
    const quick=wsV6CanReply(task)&&!ask?`<label class="v6-quick"><span class="sr-only">${escape(hintText)}</span><input type="text" class="v6-quick-in" data-key="${key}" maxlength="2000" autocomplete="off" placeholder="${escape(hintText)}"></label>`:'';
    return `<div class="ws-dpad v6-pad" data-v6="chat"><div class="ws-src">${workspaceShellGlyph('chat')}메신저 할 일</div><h2 class="ws-d-title" id="ws-detail-title" tabindex="-1">${escape(item.title)}</h2>${props}<div class="v6-flow">${wsV6Flow(item,model)}</div>${wsDockHtml(ask||quick,ask?'':open+buttons,hint?`<p class="ws-hint">${escape(hint)}</p>`:'')}</div>`;
  }
  if(item.kind==='schedule'){
    const row=item.row,valid=typeof waParseWorkHref==='function'&&waParseWorkHref(row.href);
    return `<div class="ws-dpad"><div class="ws-src">${wsSourceMark(item)}${escape(wsSourceText(item))}</div><h2 class="ws-d-title" id="ws-detail-title" tabindex="-1">${escape(item.title)}</h2>${props}${metaHtml([['날짜',row.date?`<span class="ws-mono">${escape(row.date)}</span>`:'일정 미정']])}${valid?`<div class="ws-dock"><div class="ws-acts"><button type="button" class="ws-btn ws-btn-primary" data-action="wa-mine-open" data-company="${escape(row.company)}" data-work-id="${escape(row.id)}" aria-keyshortcuts="Control+Enter">${lead('열기')}</button></div></div>`:''}</div>`;
  }
  const review=item.review||{},thumb=review.thumb,plates=(review.plates||[]).map(plate=>`<span class="ws-plate"><span>${escape(typeof ssPfName==='function'?ssPfName(plate.platform):plate.platform)}</span> <span class="ws-mono">${escape(plate.handle||'')}</span></span>`).join('');
  const cover=thumb?.src?(thumb.kind==='video'?`<video class="ws-cover" src="${escape(thumb.src)}" preload="metadata" muted playsinline aria-label="${escape(item.title)} 표지 영상"></video>`:`<img class="ws-cover" src="${escape(thumb.src)}" alt="${escape(item.title)} 표지">`):'<span class="ws-cover is-empty" aria-hidden="true"></span>';
  return `${props}<div class="ws-dpad ws-sns"><figure class="ws-cover-wrap">${cover}</figure><div class="ws-sns-info"><div class="ws-src">${item.studios?workspaceCompanyMark('LAB'):workspaceShellGlyph('sns')}SNS 검토, AI가 확인 중</div><h2 class="ws-d-title" id="ws-detail-title" tabindex="-1">${escape(item.title)}</h2><p class="ws-d-lead">AI가 텔레그램 검토 링크로 확인하고 승인합니다. 직접 승인하려면 검토 링크에서 해 주세요.</p>${metaHtml([['나가는 때',`<span class="ws-mono">${escape(review.at||'')}</span>${item.late?' <span class="ws-tag is-warn">시각 지남</span>':''}`],['계정',plates]])}<div class="ws-acts"><a class="ws-btn ws-btn-line" href="/?tab=social&section=today" data-action="wa-open" data-tab="social" data-section="today">SNS 화면에서 보기</a></div></div></div>`;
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
  return {key,bar:wsDetailBarHtml(item,model,key,rows),body:wsDetailBodyHtml(item,model,{meta:false,props:`<div class="ws-props-inline">${wsPropsHtml(item,{inline:true,model})}</div>`}),props:wsPropsHtml(item,{model})};
}

// ── 여섯째 판 자세히(12-14 유호님 「이어서 해」, 시안 여섯째 판을 옮김) ──
// 자세히를 세 부분으로 나눈다. 가운데는 대화 흐름(받은 글, 첨부, 답글, 조용한 기록 줄), 바닥에는 붙어 있는 작성기, 오른쪽에는 늘 보이는 맥락 칸
// (고객이나 프로젝트, 속성 표, 지난 기록). Front의 대화 화면, Attio의 기록 화면, Intercom 받은편지함의 짜임이다.
// 고른 그림, 검토 막대 자리, 그림 비율과 크기처럼 그린 뒤에만 아는 것은 HTML 글에 넣지 않고 wsV6After가 그린 뒤에 입힌다
// (글에 넣으면 고르기만으로 자세히가 바뀐 내용이 되어 글 쓰는 중에 「이 일의 내용이 바뀌었습니다」가 뜬다).
const wsV6={pick:new Map(),jump:new Map(),sent:new Map(),replies:new Map(),rooms:null,roomsAt:0,roomsBusy:false,dims:new Map(),lastSent:null,refocus:''};
const WS_V6_PLAY='<svg class="v6-play-g" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M8 5.5v13l10.5-6.5z"/></svg>';
function wsV6Dur(hours){const d=Math.floor(hours/24),r=hours%24;return d?`${d}일${r?` ${r}시간`:''}`:`${hours}시간`;}
function wsV6Tc(seconds){const n=Math.max(0,Number(seconds)||0);return `${Math.floor(n/60)}:${String(Math.floor(n%60)).padStart(2,'0')}`;}
function wsV6HasT(comment){return comment?.t!==null&&comment?.t!==undefined&&comment?.t!==''&&Number.isFinite(Number(comment.t));}
function wsV6When(at){try{return at?wsHistTime(at,wsKstDate()):'';}catch{return '';}}
// 편집본 버전: 사람이 적은 이름(label)이 먼저고, 「v1」처럼 번호뿐이면 올린 파일 이름을 쓴다. v1, v2 표시는 올린 차례로 매긴다
function wsV6VerMark(versions,id){const at=(Array.isArray(versions)?versions:[]).findIndex(row=>row?.id&&row.id===id);return at>=0?`v${at+1}`:'';}
function wsV6VerTitle(version){const label=String(version?.label||'').trim(),name=String(version?.name||'').trim();return /^v\d+$/i.test(label)?(name||label):(label||name);}
function wsV6Day(date){const text=String(date||'');if(/^\d{4}-\d{2}-\d{2}$/.test(text)&&typeof wsShortDate==='function')return wsShortDate(text);if(!Number.isFinite(Date.parse(text)))return text.slice(0,20);try{return wsAtText(text,wsKstDate());}catch{return '';}}
function wsV6Paras(text,lead=''){return String(text||'').trim().split(/\n{2,}/).map((part,i)=>`<p>${i===0?lead:''}${escape(part).replace(/\n/g,'<br>')}</p>`).join('');}
function wsV6Size(bytes){const n=Number(bytes)||0;return !n?'':n<1024?`${n}B`:n<1048576?`${Math.round(n/1024)}KB`:`${(n/1048576).toFixed(1)}MB`;}
function wsV6Msg({name,sub='',at='',body='',tag='',tc='',att='',cls='',attrs='',more=false}){
  return `<article class="v6-msg${cls?' '+cls:''}"${attrs}><header class="v6-msg-h"><b>${escape(name||'보낸 사람')}</b>${tag?`<span class="v6-msg-tag">${escape(tag)}</span>`:''}${sub?`<span class="v6-msg-sub">${escape(sub)}</span>`:''}${at?`<time datetime="${escape(at)}">${escape(wsV6When(at))}</time>`:''}</header><div class="v6-msg-b">${wsV6Paras(body,tc?`<span class="v6-tc">${escape(tc)}</span>`:'')}</div>${more?'<button type="button" class="v6-more" data-v6-more aria-expanded="false">전문 보기</button>':''}${att}</article>`;
}
function wsV6Sys(glyph,html,at='',{now=false,late=false,keep=false}={}){
  return `<p class="v6-sys${keep?' is-keep':''}">${workspaceShellGlyph(glyph)}<span class="v6-sys-x">${html}${late?' <span class="v6-late">늦음</span>':''}</span>${now?'<span class="v6-sys-t">지금</span>':at?`<time class="v6-sys-t" datetime="${escape(at)}">${escape(wsV6When(at))}</time>`:''}</p>`;
}
// 메신저 첨부 가운데 그림만 크게 보는 후보다. 두 장 이상이면 A, B, C로 부른다(「B안으로 답글 쓰기」)
function wsV6Url(url){const text=String(url||'');return text.startsWith('/api/files/')?`/messenger${text}`:text;}
function wsV6IsImage(file){const mime=String(file?.mime||file?.mimeType||'');return Boolean(file?.url)&&(mime.startsWith('image/')||file.type==='image');}
function wsV6Images(files){const list=(Array.isArray(files)?files:[]).filter(wsV6IsImage);return list.map((file,i)=>({...file,url:wsV6Url(file.url),tag:list.length>1?String.fromCharCode(65+i):''}));}
function wsV6FileName(file){return `${file?.tag?`${file.tag} `:''}${file?.name||''}`.trim();}
function wsV6GoLabel(tag){return tag?`${tag}안으로 답글 쓰기`:'이 그림으로 답글 쓰기';}
// 답글은 원래 글 번호(숫자)가 있을 때만 단다. 번호가 없으면 메신저 서버가 대화방의 새 글로 저장하므로 답글 칸과 「…답글 쓰기」를 두지 않는다
function wsV6CanReply(task){return Boolean(task?.channelId)&&/^[1-9]\d*$/.test(String(task?.messageId||''));}
// 그림 후보: 크게 보는 무대 하나와 고르는 줄(Frame.io 검토 화면의 짜임). 누르면 그 자리에서 무대가 바뀌고, 「…안으로 답글 쓰기」는 답글 칸을 채운다
function wsV6PickHtml(files,key,canReply){
  const first=files[0];
  const strip=files.length>1?`<div class="v6-strip" role="listbox" aria-label="후보 ${files.length}장">${files.map((file,i)=>`<button type="button" class="v6-thumb${i===0?' is-on':''}" role="option" aria-selected="${i===0}" data-v6-show="${i}" data-url="${escape(file.url)}" data-tag="${escape(file.tag)}" data-label="${escape(file.name||'')}" aria-label="${escape(wsV6FileName(file))}"><img src="${escape(file.url)}" alt="" loading="lazy" decoding="async" data-v6-img><span>${escape(file.tag)}</span></button>`).join('')}</div>`:'';
  return `<div class="v6-pick" data-v6-pick="${escape(key)}"><div class="v6-stage"><img class="v6-stage-img" src="${escape(first.url)}" alt="${escape(wsV6FileName(first))}" decoding="async" data-v6-img></div><div class="v6-stage-bar"><p class="v6-stage-cap"><b>${escape(first.tag)}</b><span class="v6-stage-l">${escape(first.name||'')}</span><span class="v6-stage-d" data-v6-dim="${escape(first.url)}"></span></p>${canReply?`<button type="button" class="ws-btn v6-pick-go" data-v6-go>${workspaceShellGlyph('reply')}<span class="v6-pick-go-t">${escape(wsV6GoLabel(first.tag))}</span></button>`:''}</div>${strip}</div>`;
}
// 답글: 메신저 답글 목록(고를 때 늦게 읽어 1분 기억)과 이 화면에서 방금 보낸 답글(서버 목록에 같은 번호가 오면 뺀다)
function wsV6Replies(item){
  const cached=wsV6.replies.get(String(item?.task?.messageId||'')),base=Array.isArray(cached?.list)?cached.list:[];
  const ids=new Set(base.map(row=>row.id).filter(Boolean));
  return [...base,...(wsV6.sent.get(item?.key)||[]).filter(row=>!row.id||!ids.has(row.id))];
}
// 답글 머리: 서버가 아는 전체 수가 보이는 수보다 많으면(한 번에 최근 50개까지 읽는다) 「가운데 최근 몇 개」로 적는다. 나머지는 대화 열기에서 본다
function wsV6ThreadHtml(replies,total=0){const shown=replies.length,all=Math.max(Number(total)||0,shown);return shown?`<section class="v6-thread" aria-label="답글"><p class="v6-thread-h">${all>shown?`답글 ${all}개 가운데 최근 ${shown}개`:`답글 ${shown}개`}</p>${replies.map(row=>wsV6Msg({name:row.user?.name,at:row.createdAt,body:row.body,cls:'is-reply',att:wsV6ReplyFiles(row.files)})).join('')}</section>`:'';}
// GA4: 글 없이 파일만 단 답글도 빈칸이 아니라 무엇이 붙었는지 한 줄로 보인다(파일 자체는 대화 열기에서)
function wsV6ReplyFiles(files){
  const list=Array.isArray(files)?files:[];if(!list.length)return '';
  const pictures=list.filter(file=>String(file?.mime||file?.mimeType||'').startsWith('image/')||file?.type==='image').length===list.length;
  const names=list.map(file=>String(file?.name||'').trim()).filter(Boolean).join(', ');
  return `<p class="v6-msg-att">${workspaceShellGlyph(pictures?'image':'file')}<span class="v6-msg-att-t">${escape(pictures?`그림 ${list.length}장`:`첨부 ${list.length}개`)}</span>${names?`<span class="v6-msg-att-n">${escape(names)}</span>`:''}</p>`;
}
// 검토: 편집본의 실제 장면(영상 정보만 먼저 읽는다)과 의견 표시. 의견 표시를 누르면 재생 머리, 막대, 시각, 장면이 그 의견 자리로 간다(Frame.io)
function wsV6PlayerHtml(item){
  const data=item.data||{},version=data.version||null,media=version?.media||null,mime=String(media?.mimeType||'');
  if(!version)return '';
  const mark=wsV6VerMark(data.versions,version.id),name=wsV6VerTitle(version);
  const cap=extra=>`<figcaption class="v6-ver">${mark?`<b>${escape(mark)}</b>`:''}${name?`<span>${escape(name)}</span>`:''}${extra}${version.createdAt?`<time datetime="${escape(version.createdAt)}">${escape(wsV6When(version.createdAt))}</time>`:''}</figcaption>`;
  if(!media?.url||!/^(video|image)\//.test(mime)){
    // 링크로 올린 버전은 장면 없이 버전 줄과 링크 하나(새 창)
    const href=/^https?:\/\//i.test(String(version.url||''))?String(version.url):'';
    return `<figure class="v6-player is-link">${cap(href?`<a class="v6-ver-a" href="${escape(href)}" target="_blank" rel="noopener noreferrer">링크 열기</a>`:'')}</figure>`;
  }
  const key=escape(item.key),comments=Array.isArray(data.comments)?data.comments:[],firstAt=comments.findIndex(wsV6HasT),first=firstAt>=0?Number(comments[firstAt].t):0;
  const video=mime.startsWith('video/'),label=`${data.projectTitle||''} ${name}`.trim(),open=Boolean(data.href);
  const screen=video?`<video class="v6-video" src="${escape(media.url)}" preload="metadata" muted playsinline${open?' aria-hidden="true"':` aria-label="${escape(label)}"`}></video>`:`<img src="${escape(media.url)}" alt="${open?'':escape(label)}" decoding="async">`;
  const frame=open?`<button type="button" class="v6-frame" data-action="ws-client-open" data-key="${key}" aria-label="${escape(`${data.actionLabel||'고객 화면에서 열기'}${name?`, ${name}`:''} ${video?'재생':'보기'}`)}">${screen}</button>`:`<div class="v6-frame">${screen}</div>`;
  const pins=comments.map((comment,i)=>wsV6HasT(comment)?`<button type="button" class="v6-pin${i===firstAt?' is-on':''}" aria-pressed="${i===firstAt}" data-t="${Number(comment.t)}" data-v6-jump="${i}" title="${escape(`${wsV6Tc(comment.t)} ${comment.text||''}`)}" aria-label="${escape(`${wsV6Tc(comment.t)} 의견으로 가기`)}"></button>`:'').join('');
  const ctrl=video?`<div class="v6-ctrl">${open?`<button type="button" class="v6-ctrl-play" data-action="ws-client-open" data-key="${key}" tabindex="-1" aria-hidden="true" title="고객 화면에서 재생">${WS_V6_PLAY}</button>`:''}<div class="v6-scrub" data-key="${key}"><span class="v6-scrub-in"></span><span class="v6-head" aria-hidden="true"></span>${pins}</div><span class="v6-frame-tc">${wsV6Tc(first)}</span></div>`:'';
  return `<figure class="v6-player">${frame}${ctrl}${cap(version.by?`<span class="v6-ver-m">${escape(version.by)} 님이 올렸습니다</span>`:'')}</figure>`;
}
// 가운데 대화 흐름: 사람이 쓴 글은 글로, 시스템이 붙인 일은 그림 하나와 한 줄로 조용히
function wsV6Flow(item,model){
  const out=[];let late=false;try{late=wsIsLate(item,model?.today||wsKstDate());}catch{}
  if(item.kind==='crm'){
    const c=item.crm||{},name=String(c.customerName||'').trim();
    if(c.kind==='inquiry'){
      // 휴대폰은 받은 글을 몇 줄로 접고 「전문 보기」로 편다. 접을 만큼 길지 않으면 그린 뒤 단추를 숨긴다(wsV6After의 is-fit)
      const full=String(c.message||c.summary||'');
      out.push(wsV6Msg({name:name||'고객',sub:c.email||'',at:c.waitingSince,body:full,cls:`is-src${c.email?' has-mail':''}`,more:Boolean(full)}));
      if(c.draftReply||c.draftSource==='quote')out.push(wsDraftNote(c));
      const checks=wsDraftChecks(c);
      if(checks.length)out.push(wsV6Sys('approvals',`<b>보내기 전에 확인할 것</b><br>${checks.map(text=>escape(text)).join('<br>')}`,'',{keep:true}));
      const hours=Math.floor(Number(c.waitingHours||0));
      if(hours>0)out.push(wsV6Sys('clock',`${escape(name||'고객')} 님이 ${wsV6Dur(hours)}째 답을 기다리고 있습니다.`,'',{now:true,late}));
    }else{
      const label=c.kind==='path_case'?'상담 알림':'다시 챙길 일';
      if(c.message)out.push(wsV6Msg({name:name||label,at:c.waitingSince,body:c.message}));
      out.push(wsV6Sys(c.kind==='path_case'?'student':'calendar',escape(c.summary||label),c.message?'':c.waitingSince,{now:Boolean(c.message),late}));
    }
  }else if(item.kind==='chat'){
    const task=item.task||{},message=task.message||{},who=message.user||task.createdBy||{},files=wsV6Images(message.files),by=String(task.createdBy?.name||'').trim();
    wsV6NeedReplies(item);
    // 원래 글의 본문도 그림도 없으면(글을 지웠거나 못 읽음) 빈 글 칸을 그리지 않는다
    const chars=Array.from(String(message.body||'')),said=chars.slice(0,4000).join('')+(chars.length>4000?'…':'');
    if(said.trim()||files.length)out.push(wsV6Msg({name:who.name,at:message.createdAt||task.createdAt,body:said,att:files.length?wsV6PickHtml(files,item.key,wsV6CanReply(task)):''}));
    out.push(wsV6Sys('chat',by?`<b>${escape(by)}</b> 님이 이 글을 할 일로 맡겼습니다.`:'이 글이 할 일로 올라왔습니다.',task.createdAt));
    out.push(wsV6ThreadHtml(wsV6Replies(item),Number(task.message?.replyCount||0)));
  }else if(item.kind==='client'){
    const data=item.data||{},comments=Array.isArray(data.comments)?data.comments:[];
    out.push(wsV6PlayerHtml(item));
    if(comments.length)comments.forEach((comment,i)=>out.push(wsV6Msg({name:comment.by||data.customerName,tag:'고객',at:comment.at,body:comment.text,tc:wsV6HasT(comment)?wsV6Tc(comment.t):'',attrs:` data-c="${i}"`})));
    else if(data.text)out.push(wsV6Msg({name:data.customerName,tag:'고객',at:data.createdAt,body:data.text}));
    const why=wsCustomerWaiting(item)?'고객이 답을 기다리고 있습니다.':data.group==='review'?'검토할 차례가 왔습니다.':String(data.statusLabel||'').trim()?`${String(data.statusLabel).trim()} 단계입니다.`:'내 차례가 왔습니다.';
    out.push(wsV6Sys('film',escape(why),data.updatedAt||''));
  }
  return out.join('');
}
// ── 오른쪽 맥락 칸 ──
function wsV6Nums(list){const rows=list.filter(([,value])=>value!==''&&value!==null&&value!==undefined);return rows.length?`<dl class="v6-nums">${rows.map(([label,value,unit=''])=>`<div><dt>${escape(label)}</dt><dd><span class="v6-n">${escape(value)}</span>${unit?`<span class="v6-u">${escape(unit)}</span>`:''}</dd></div>`).join('')}</dl>`:'';}
function wsV6Table(rows){const list=rows.filter(([,value])=>value);return list.length?`<dl class="v6-pt">${list.map(([label,value])=>`<div class="v6-pr" data-k="${escape(label)}"><dt>${escape(label)}</dt><dd>${value}</dd></div>`).join('')}</dl>`:'';}
function wsV6Sec(head,body,cls=''){return body?`<section class="v6-sec${cls?' '+cls:''}"><h3 class="v6-h">${escape(head)}</h3>${body}</section>`:'';}
function wsV6Ent(kind,name,sub,extra,item){
  let links=[];try{links=wsRelatedLinks(item);}catch{}
  const go=String(links[0]||'').replace(/<span>[^<]*고객 기록<\/span>/,'<span>고객 기록 열기</span>');
  return `<header class="v6-ph"><h3 class="v6-h">${escape(kind)}</h3>${go}</header><section class="v6-ent"><p class="v6-ent-n">${escape(name)}</p>${sub?`<p class="v6-ent-s">${escape(sub)}</p>`:''}${extra}</section>`;
}
function wsV6Lines(list){return list.length?`<ul class="v6-list">${list.map(row=>`<li${row.now?' class="is-now"':''}><span class="v6-list-g">${row.mark?`<span class="v6-list-m">${escape(row.mark)}</span>`:workspaceShellGlyph(row.glyph||'file')}</span><span class="v6-list-t">${escape(row.title||'')}</span><span class="v6-list-d">${escape(row.date||'')}</span></li>`).join('')}</ul>`:'';}
// 첨부: 그림은 누르면 가운데 무대에 크게, 그 밖의 파일은 이름과 크기만
function wsV6FileRows(files){
  const images=wsV6Images(files);
  return files.length?`<ul class="v6-list v6-files">${files.map(file=>{
    const at=images.findIndex(image=>image.url===wsV6Url(file.url));
    if(at<0)return `<li><span class="v6-list-g">${workspaceShellGlyph('file')}</span><span class="v6-list-t">${escape(file.name||'첨부')}</span><span class="v6-list-d">${escape(wsV6Size(file.size))}</span></li>`;
    const image=images[at];
    return `<li${at===0?' class="is-now"':''}><button type="button" class="v6-file" data-v6-file="${at}" aria-pressed="${at===0}" title="${escape(`${wsV6FileName(image)} 크게 보기`)}"><span class="v6-list-g">${workspaceShellGlyph('image')}</span><span class="v6-list-t">${escape(wsV6FileName(image))}</span><span class="v6-list-d" data-v6-dim="${escape(image.url)}"></span></button></li>`;
  }).join('')}</ul>`:'';
}
function wsV6Ctx(item,model){
  let base=[];try{base=wsPropRows(item,model);}catch{}
  const pick=label=>base.find(row=>row[0]===label)?.[1]||'';
  if(item.kind==='crm'){
    const c=item.crm||{},cu=c.customer||{};
    if(c.kind!=='inquiry')return wsV6Ent(c.kind==='path_case'?'학생':'고객',c.customerName||'','','',item)+wsV6Sec('속성',wsV6Table([['상태',pick('상태')],['출처',pick('출처')],['기한',pick('기한')]]));
    const head=wsV6Ent('고객',c.customerName||'',c.email||'',wsV6Nums([['문의',cu.inquiries??'','건'],['프로젝트',cu.projects??'','건'],['함께한 지',cu.sinceDays??'','일']]),item);
    const props=wsV6Table([['상태',pick('상태')],['기한',pick('기한')],['받은 곳',escape(c.channel||'')],['유형',escape(c.inquiryType||'')],['접수',c.waitingSince?`<span class="ws-num">${escape(wsV6When(c.waitingSince))}</span>`:''],['담당',escape(cu.ownerName||'')]]);
    const past=wsV6Lines((Array.isArray(cu.history)?cu.history:[]).map(row=>({glyph:row.kind==='project'?'file':'web',title:row.title,date:wsV6Day(row.date)})));
    return head+wsV6Sec('속성',props)+wsV6Sec('지난 기록',past);
  }
  if(item.kind==='chat'){
    const task=item.task||{},files=Array.isArray(task.message?.files)?task.message.files:[],room=wsV6Room(task.channelId);
    return wsV6Ent('대화방',room?.name||'메신저',room?.members?`${room.members}명`:'','',item)
      +wsV6Sec('속성',wsV6Table([['상태',pick('상태')],['단계',pick('단계')],['기한',pick('기한')],['맡긴 사람',pick('맡긴 사람')],['담당',pick('담당')],['검토',pick('검토')]]))
      +wsV6Sec('첨부',wsV6FileRows(files));
  }
  if(item.kind==='client'){
    // 버전은 올린 차례대로 온다. 최근 것부터 여덟 개를 두고, 그 전 버전은 개수만 적는다
    const data=item.data||{},versions=Array.isArray(data.versions)?data.versions:[],recent=versions.map((version,at)=>({version,at})).slice(-8).reverse(),older=versions.length-recent.length;
    const list=wsV6Lines(recent.map(({version,at})=>({mark:`v${at+1}`,title:wsV6VerTitle(version),date:version.now?'지금 보는 판':wsV6Day(version.at),now:Boolean(version.now)})))+(older>0?`<p class="v6-list-more">그 전 버전 ${older}개</p>`:'');
    return wsV6Ent('프로젝트',data.projectTitle||'',data.customerName||'','',item)
      +wsV6Sec('속성',wsV6Table([['상태',pick('상태')],['단계',pick('단계')],['기한',pick('기한')],['내 몫',pick('내 몫')],['담당',escape(data.ownerName||'')]]))
      +wsV6Sec('버전',list);
  }
  return '';
}
// ── 늦게 읽는 자료: 메신저 답글과 대화방 이름. 읽으면 고른 일만 다시 칠하고, 글을 쓰는 중이면 다음 그리기로 미룬다 ──
function wsV6Refresh(key){
  if(typeof document==='undefined'||typeof state==='undefined'||!state.user||state.tab!=='home'||!key||workspaceInbox.sel!==key)return;
  const detail=document.getElementById?.('ws-inbox-detail-body');
  if(detail&&wsOfficeEditing(detail,key))return;
  workspaceTurnPaint();
}
function wsV6Get(path){return fetch(`/messenger/api${path}`,{credentials:'same-origin',headers:{Accept:'application/json'}}).then(response=>response.ok?response.json():null).catch(()=>null);}
function wsV6NeedReplies(item){
  const id=String(item?.task?.messageId||''),count=Number(item?.task?.message?.replyCount||0);
  if(!id)return;
  const hit=wsV6.replies.get(id);
  // 서버가 답글 0건이라고 알리면 기억해 둔 목록을 비운다(지워진 답글이 남아 보이지 않게)
  if(!(count>0)){if(hit?.list?.length&&!hit.busy)wsV6.replies.set(id,{busy:false,at:Date.now(),count:0,list:[]});return;}
  if(typeof fetch!=='function'||typeof queueMicrotask!=='function')return;
  if(hit&&(hit.busy||hit.count===count&&Date.now()-hit.at<60000))return;
  wsV6.replies.set(id,{busy:true,at:hit?.at||0,count:hit?.count??-1,list:hit?.list||[]});
  const key=item.key;
  queueMicrotask(async()=>{
    const started=Date.now(),body=await wsV6Get(`/messages/${encodeURIComponent(id)}/replies?limit=50`);
    const list=Array.isArray(body?.messages)?body.messages.map(row=>({id:String(row?.id||''),user:row?.user||null,createdAt:row?.createdAt||'',body:String(row?.body||''),files:Array.isArray(row?.files)?row.files:[]})):null;
    wsV6.replies.set(id,{busy:false,at:Date.now(),count,list:list||hit?.list||[]});
    // 이 화면에서 보낸 답글: 서버 목록에 들어왔으면 그쪽으로 보이고, 읽기 전에 보냈는데 목록에 없으면 다른 곳에서 지운 것이라 뺀다(되돌리기가 쥔 배열을 그대로 고친다)
    const mine=list?wsV6.sent.get(key):null;
    if(mine){const ids=new Set(list.map(row=>row.id));for(let at=mine.length-1;at>=0;at--){const row=mine[at];if(row.id&&(ids.has(row.id)||(row.sentAt||0)<started))mine.splice(at,1);}}
    if(list)wsV6Refresh(key);
  });
}
function wsV6Room(channelId){
  const id=String(channelId||'');if(!id)return null;
  if(!wsV6.roomsBusy&&(!wsV6.rooms||Date.now()-wsV6.roomsAt>300000)&&typeof fetch==='function'&&typeof queueMicrotask==='function'){
    wsV6.roomsBusy=true;
    queueMicrotask(async()=>{
      const body=await wsV6Get('/channels');
      wsV6.roomsBusy=false;wsV6.roomsAt=Date.now();
      if(!Array.isArray(body?.channels))return;
      wsV6.rooms=new Map(body.channels.map(room=>[String(room?.id||''),{name:String(room?.name||''),members:Number(room?.activeMemberCount??(Array.isArray(room?.memberIds)?room.memberIds.length:0))||0}]));
      wsV6Refresh(workspaceInbox.sel);
    });
  }
  return wsV6.rooms?.get(id)||null;
}
// ── 그린 뒤에 입히는 것 ──
// 초안 표시: 답장이 미리 들어 있던 글 그대로면 그 글의 이름(「AI 초안」, 「기본 답장」), 고쳤으면 「고친 초안」이나 「고친 답장」이라 적고 되돌리기 단추를 보인다.
// 답장 칸에 커서가 있는 동안은 새 초안이 와도 칸을 다시 그리지 않으므로, 새로 받은 자료가 아니라 칸에 그려 둔 글과 견준다
function wsV6DraftState(){
  const field=document.getElementById?.('ws-reply'),dock=field?.closest?.('.ws-dock'),reset=dock?.querySelector?.('[data-v6-reset]');
  if(!field||!dock||!reset)return;
  const draft=String(field.defaultValue||''),edited=draft&&String(field.value||'').trim()!==draft.trim()?'1':'0',from=wsReplyFrom(field);
  // 고쳐 쓰는 동안 새 초안이 왔으면 그것도 알린다. 제목은 고친 글과 함께 나갈 제목이다
  const text=wsDraftName({draftSource:field.dataset?.draft})[edited==='1'?'edited':'short']+(from.draft===draft?'':', 새 초안 있음'),head=dock.querySelector?.('.v6-to-s');
  if(head&&from.subject&&head.textContent!==from.subject)head.textContent=from.subject;
  if(dock.dataset.v6Edit!==edited)dock.dataset.v6Edit=edited;
  for(const node of dock.querySelectorAll('.v6-to-ai,.v6-draft-k'))if(node.textContent!==text)node.textContent=text;
}
// 휴대폰은 받은 글을 몇 줄로 접는다. 접을 만큼 길지 않은 글에는 「전문 보기」를 숨긴다(is-fit). 창 폭이 바뀌면 다시 잰다
function wsV6Fit(){
  if(typeof document==='undefined'||typeof document.querySelectorAll!=='function')return;
  // 짧은 글(.is-fit)은 접지 않고 문단 그대로 보이므로, 잴 때만 표시를 떼어 접힌 모양으로 잰다(같은 작업 안이라 화면에 깜빡이지 않는다)
  for(const msg of document.querySelectorAll('.v6-msg.is-src:not(.is-open)')){const body=msg.querySelector('.v6-msg-b'),had=msg.classList.contains('is-fit');if(had)msg.classList.remove('is-fit');const fit=!body||body.scrollHeight<=body.clientHeight+1;if(fit)msg.classList.add('is-fit');}
}
if(typeof window!=='undefined'&&typeof window.addEventListener==='function'&&typeof requestAnimationFrame==='function'){
  let wsV6FitQueued=false;
  window.addEventListener('resize',()=>{if(wsV6FitQueued)return;wsV6FitQueued=true;requestAnimationFrame(()=>{wsV6FitQueued=false;wsV6Fit();});});
}
function wsV6DimText(node){const dims=wsV6.dims.get(node.dataset?.v6Dim||''),text=dims?`${dims.w}×${dims.h}`:'';if(node.textContent!==text)node.textContent=text;}
// 그림마다 load 리스너를 하나만 두고, 뜰 때마다 그때의 주소와 크기를 적는다. 후보를 오가며 아직 안 뜬 그림으로 돌아와도 리스너가 남는다(Fable F3, 카본 A6)
function wsV6Measure(img){
  if(!img._v6on){img._v6on=true;img.addEventListener('load',()=>wsV6MeasureNow(img));}
  if(img.complete)wsV6MeasureNow(img);
}
function wsV6MeasureNow(img){
  const url=img.getAttribute('src')||'';
  if(!url||!(img.naturalWidth>1&&img.naturalHeight>1))return;
  wsV6.dims.set(url,{w:img.naturalWidth,h:img.naturalHeight});
  const ratio=`${img.naturalWidth}/${img.naturalHeight}`;if(img.style.getPropertyValue('--ar')!==ratio)img.style.setProperty('--ar',ratio);
  // 무대 높이도 그림 비율을 따른다(최대 300px은 CSS가 막는다, 일곱째 다듬기)
  const stage=img.closest?.('.v6-stage');if(stage&&stage.style.getPropertyValue('--ar')!==ratio)stage.style.setProperty('--ar',ratio);
  for(const node of document.querySelectorAll('[data-v6-dim]'))wsV6DimText(node);
}
function wsV6ShowPick(button){
  const pick=button?.closest?.('.v6-pick');if(!pick)return;
  const at=String(Number(button.dataset.v6Show)||0),data=button.dataset;wsV6.pick.set(pick.dataset.v6Pick||'',Number(at));
  for(const thumb of pick.querySelectorAll('.v6-thumb')){const on=thumb===button;if(thumb.classList.contains('is-on')!==on)thumb.classList.toggle('is-on',on);thumb.setAttribute('aria-selected',on?'true':'false');}
  const img=pick.querySelector('.v6-stage-img'),set=(selector,value)=>{const node=pick.querySelector(selector);if(node&&node.textContent!==value)node.textContent=value;};
  if(img&&img.getAttribute('src')!==data.url){img.src=data.url;img.alt=button.getAttribute('aria-label')||'';wsV6Measure(img);}
  set('.v6-stage-cap b',data.tag||'');set('.v6-stage-l',data.label||'');set('.v6-pick-go-t',wsV6GoLabel(data.tag||''));
  const dim=pick.querySelector('.v6-stage-d');if(dim){dim.dataset.v6Dim=data.url||'';wsV6DimText(dim);}
  wsV6FileMark(at);
}
function wsV6FileMark(at){for(const row of document.querySelectorAll('[data-v6-file]')){const on=row.dataset.v6File===at,li=row.closest('li');if(li&&li.classList.contains('is-now')!==on)li.classList.toggle('is-now',on);if(row.getAttribute('aria-pressed')!==String(on))row.setAttribute('aria-pressed',on?'true':'false');}}
function wsV6SetHead(pin){
  const scrub=pin?.closest?.('.v6-scrub');if(!scrub)return;
  const player=scrub.closest('.v6-player'),video=player?.querySelector('video'),total=Number(video?.duration),known=Number.isFinite(total)&&total>0;
  const t=Number(pin.dataset.t)||0,left=known?`${Math.max(0,Math.min(100,t/total*100))}%`:'0%';
  scrub.querySelector('.v6-scrub-in')?.style.setProperty('width',left);scrub.querySelector('.v6-head')?.style.setProperty('left',left);
  const tc=player?.querySelector('.v6-frame-tc'),text=known?`${wsV6Tc(t)} / ${wsV6Tc(total)}`:wsV6Tc(t);if(tc&&tc.textContent!==text)tc.textContent=text;
  for(const other of scrub.querySelectorAll('.v6-pin')){const on=other===pin;if(other.classList.contains('is-on')!==on)other.classList.toggle('is-on',on);other.setAttribute('aria-pressed',on?'true':'false');}
  if(video&&known&&Math.abs((Number(video.currentTime)||0)-t)>0.05){try{video.currentTime=t;}catch{}}
}
// 영상 정보(길이)가 오면 의견 표시를 제자리에 두고, 고른 의견(없으면 첫 의견)의 장면을 보인다
function wsV6Scrub(player){
  const video=player.querySelector('video'),scrub=player.querySelector('.v6-scrub');if(!video||!scrub)return;
  const place=()=>{
    const total=Number(video.duration);if(!(Number.isFinite(total)&&total>0))return;
    for(const pin of scrub.querySelectorAll('.v6-pin')){const left=`${Math.max(0,Math.min(100,(Number(pin.dataset.t)||0)/total*100))}%`;if(pin.style.left!==left)pin.style.left=left;}
    if(!scrub.classList.contains('is-ready'))scrub.classList.add('is-ready');
    const want=wsV6.jump.get(scrub.dataset.key||''),pin=(want!==undefined?scrub.querySelector(`.v6-pin[data-v6-jump="${want}"]`):null)||scrub.querySelector('.v6-pin.is-on')||scrub.querySelector('.v6-pin');
    if(pin)wsV6SetHead(pin);else{const tc=player.querySelector('.v6-frame-tc'),text=`0:00 / ${wsV6Tc(total)}`;if(tc&&tc.textContent!==text)tc.textContent=text;}
  };
  if(video.readyState>=1)place();else if(!video._v6){video._v6=true;video.addEventListener('loadedmetadata',place,{once:true});}
}
// 자세히를 내려 읽어 제목이 머리줄 밑으로 지나가면 머리줄에 이 일의 제목을 올린다(Linear 이슈 화면)
function wsV6HeadTitle(){
  const scroll=document.getElementById?.('ws-inbox-detail-body'),box=document.getElementById?.('ws-inbox-detail');if(!scroll||!box)return;
  if(!scroll._v6s){scroll._v6s=true;scroll.addEventListener('scroll',wsV6HeadTitle,{passive:true});}
  const title=scroll.querySelector('.ws-d-title'),past=Boolean(title)&&title.getBoundingClientRect().bottom<scroll.getBoundingClientRect().top+4;
  if(box.classList.contains('v6-past')!==past)box.classList.toggle('v6-past',past);
}
function wsV6QuickFor(key){return [...(document.querySelectorAll?.('.v6-quick-in')||[])].find(node=>node.dataset.key===key)||null;}
// 새 답글은 늘 작성기 바로 위라 맨 아래로 내린다. 보낸 직후 2초 동안은 다시 그려도 방금 보낸 글이 보이게 내린다
function wsV6ShowLast(key){const scroll=wsV6QuickFor(key)?.closest?.('.ws-dscroll');if(scroll)scroll.scrollTop=scroll.scrollHeight;}
function wsV6After(){
  if(typeof document==='undefined'||typeof document.querySelectorAll!=='function'||!document.getElementById?.('ws-inbox'))return;
  if(wsV6.lastSent){if(Date.now()<wsV6.lastSent.until)wsV6ShowLast(wsV6.lastSent.key);else wsV6.lastSent=null;}
  if(wsV6.refocus){const input=wsV6QuickFor(wsV6.refocus),now=document.activeElement;wsV6.refocus='';if(input&&(!now||now===document.body||!now.isConnected))input.focus({preventScroll:true});}
  wsV6DraftState();
  for(const img of document.querySelectorAll('.v6-pad img[data-v6-img]'))wsV6Measure(img);
  for(const node of document.querySelectorAll('[data-v6-dim]'))wsV6DimText(node);
  for(const player of document.querySelectorAll('.v6-player'))wsV6Scrub(player);
  wsV6Fit();
  // 작성기 옆 한 글자 단축키는 글을 치는 칸 바로 옆이라 단추에 칩을 두지 않고 머무르면 뜨는 안내로 옮긴다
  for(const button of document.querySelectorAll('.ws-dock .ws-btn[data-kbd]:not([data-kbd*=" "]):not([title])'))button.title=`${String(button.textContent||'').trim()} (${button.dataset.kbd})`;
  for(const button of document.querySelectorAll('.ws-dock .ws-btn[data-kbd-alt]:not([title])'))button.title=`${String(button.textContent||'').trim()} (${button.dataset.kbdAlt})`;
  for(const pick of document.querySelectorAll('.v6-pick[data-v6-pick]')){
    const want=String(Number(wsV6.pick.get(pick.dataset.v6Pick||''))||0),thumb=pick.querySelector(`.v6-thumb[data-v6-show="${want}"]`);
    if(thumb&&!thumb.classList.contains('is-on'))wsV6ShowPick(thumb);else wsV6FileMark(thumb?want:'0');
  }
  wsV6HeadTitle();
}
function wsV6PutThread(key){
  const item=wsFindItem(key),flow=wsV6QuickFor(key)?.closest?.('.v6-pad')?.querySelector?.('.v6-flow');if(!item||!flow)return;
  const old=flow.querySelector('.v6-thread'),html=wsV6ThreadHtml(wsV6Replies(item),Number(item.task?.message?.replyCount||0));
  if(old)old.outerHTML=html;else if(html)flow.insertAdjacentHTML('beforeend',html);
  wsV6ShowLast(key);wsV6.lastSent={key,until:Date.now()+2000};
}
// 답글 칸: Enter로 실제 메신저에 원래 글의 답글로 보낸다(같은 출처, 회사 로그인의 CSRF 값). 보낸 뒤 5초 안에는 되돌릴 수 있다
function wsV6Send(path,method,body){return fetch(`/messenger/api${path}`,{method,credentials:'same-origin',headers:{Accept:'application/json',...(body?{'Content-Type':'application/json'}:{}),...(typeof state!=='undefined'&&state?.csrf?{'X-CSRF-Token':state.csrf}:{})},...(body?{body:JSON.stringify(body)}:{})});}
async function wsV6SendQuick(input){
  const body=String(input.value||'').trim(),key=input.dataset.key||'';
  if(!body||input.dataset.busy)return;
  const task=wsFindItem(key)?.task;if(!wsV6CanReply(task))return;
  input.dataset.busy='1';input.setAttribute('aria-busy','true');
  try{
    const response=await wsV6Send(`/channels/${encodeURIComponent(task.channelId)}/messages`,'POST',{body,fileIds:[],replyToId:String(task.messageId)});
    if(!response.ok)throw new Error(String(response.status));
    const sent=(await response.json().catch(()=>({})))?.message||null;
    const mine=wsV6.sent.get(key)||[],row={id:String(sent?.id||''),user:sent?.user||{name:state.user?.name||'나'},createdAt:sent?.createdAt||new Date().toISOString(),body:sent?.body||body,sentAt:Date.now()};
    mine.push(row);wsV6.sent.set(key,mine);
    if(String(input.value||'').trim()===body)input.value='';
    wsV6PutThread(key);
    wsOfficeToast('답글을 보냈습니다.',row.id?{label:'되돌리기',run:async()=>{
      try{const undone=await wsV6Send(`/messages/${encodeURIComponent(row.id)}`,'DELETE');if(!undone.ok)throw new Error(String(undone.status));}
      catch{wsOfficeToast('답글을 되돌리지 못했습니다.');return;}
      const at=mine.indexOf(row);if(at>=0)mine.splice(at,1);
      const cached=wsV6.replies.get(String(task.messageId||''));if(cached?.list)cached.list=cached.list.filter(entry=>entry.id!==row.id);
      wsV6PutThread(key);
      const again=wsV6QuickFor(key);if(again&&!again.value){again.value=body;again.focus();}
    }}:{});
  }catch{wsOfficeToast('답글을 보내지 못했습니다. 잠시 뒤 다시 보내 주세요.');}
  finally{delete input.dataset.busy;input.removeAttribute('aria-busy');}
}

// ── 그리기 ──
// 바깥에서 온 다시 그리기(늦게 온 자료, 60초 갱신, 결재 자료)는 고른 일의 폼이 열려 있거나 자세히에 글을 쓰는 중이면 자세히를 갈지 않고 한 줄만 더한다.
function wsOfficeEditing(detail,key){
  if(!detail||typeof document==='undefined')return false;
  if(workspaceInbox.noteFor===key||workspaceInbox.chatConfirm===key)return true;
  const active=document.activeElement;
  // 빈 답글 칸(여섯째 판)에 초점만 있으면 잃을 글이 없으니 새 내용으로 그리고 그린 뒤 초점만 돌려준다(wsV6After)
  if(active?.classList?.contains?.('v6-quick-in')&&!String(active.value||'').trim()&&detail.contains?.(active)){
    const others=[...(detail.querySelectorAll?.('textarea,input:not([type="hidden"])')||[])].some(field=>field!==active&&field.id!=='ws-reply'&&String(field.value||'').trim());
    if(!others){wsV6.refocus=active.dataset?.key||'';return false;}
  }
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
  wsV6After();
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
  wsV6After();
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
// 줄의 바로가기(여섯째 판): 그 줄을 고른 뒤 오른쪽 클릭 메뉴와 같은 길로 단추를 누른다. 「나중에」는 고른 일이 아니면 고름을 옮기지 않고 그 줄만 뒤로 보낸다
function wsRowKey(key,rk){
  if(!key)return;
  if(rk==='later'){
    if(workspaceInbox.sel===key){wsQueueSkip(key);return;}
    workspaceInbox.skipped=[...(workspaceInbox.skipped||[]).filter(entry=>entry!==key),key];wsTurnRepaint();
    wsOfficeToast('나중에 볼 일로 옮겼습니다',{label:'되돌리기',run:()=>{workspaceInbox.skipped=(workspaceInbox.skipped||[]).filter(entry=>entry!==key);wsTurnRepaint();}});
    return;
  }
  wsOfficeSelect(key,{focus:'row'});
  if(rk==='open'){wsOfficeFocusDetail();return;}
  const button=wsOfficeKeyTarget(rk==='reply'?WS_KEY_REPLY:WS_KEY_ACT);
  // 고객 일의 수락과 완료는 서버 단계를 바꾸고 되돌릴 수 없다. 줄에서는 고르고 주 단추에 초점만 두고, 처리는 자세히의 주 단추나 Ctrl Enter로 한다(Fable F2)
  if(rk==='act'){if(button)button.focus();else wsOfficeFocusDetail();return;}
  if(button)button.click();else wsOfficeFocusDetail();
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
    const row=event.target?.closest?.('#ws-inbox-body .ws-row')||event.target?.closest?.('#ws-inbox-body .ws-rw')?.querySelector?.('.ws-row');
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
  const own=Boolean(field)&&field.dataset?.key===item.key,body=own?String(field.value||''):String(workspaceInbox.replies?.[item.key]??item.crm.draftReply??'');
  // 답장 칸에 커서가 있는 동안은 새 초안이 와도 칸을 다시 그리지 않고, 고쳐 쓴 글은 새 초안이 온 뒤에도 남는다. 제목과 딸린 것도 새로 받은 자료가 아니라 그 글이 시작된 초안의 것을 쓴다
  const from=own?wsReplyFrom(field):typeof workspaceInbox.replies?.[item.key]==='string'&&workspaceInbox.replyFrom?.[item.key]||{subject:'',given:wsReplyGiven(item.crm)},subject=from.subject||wsCrmSubject(item.crm);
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
  crmOpenInquirySendModal(row.id||id,{...JSON.parse(from.given||'{}'),row,body,subject});
}
// 사무실에서 연 확인 창으로 메일이 나가면(crm-hub.js 보내기 성공) 그 일의 고쳐 쓴 답장과 메모를 지우고, 목록에서 빠진 뒤 자세히에 「메일을 보냈습니다」를 보인다(Fable F4)
function wsOfficeReplySent(id){
  const sent=wsO.sendFor;if(!sent||sent.id!==String(id))return false;
  wsO.sendFor=null;
  if(workspaceInbox.replies)delete workspaceInbox.replies[sent.key];
  if(workspaceInbox.replyFrom)delete workspaceInbox.replyFrom[sent.key];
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
  if(action==='ws-row-key'){wsRowKey(target.dataset.key||'',target.dataset.rk||'');return;}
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
  const descriptions={tips:'판단 결과 확인과 시안 고르기',members:'소속 회사와 담당 업무 확인',admin:'직원 관리와 초대 및 성과 확인',settings:'회사 정보 · 초대 · 수집 설정'};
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

// ── 여섯째 판 자세히의 손: 초안 되돌리기, 전문 보기, 의견 자리로 가기, 그림 후보 고르기, 답글 쓰기와 보내기 ──
if(typeof document!=='undefined'&&typeof document.addEventListener==='function'){
  document.addEventListener('input',event=>{if(event.target?.id==='ws-reply')wsV6DraftState();});
  document.addEventListener('click',event=>{
    const target=event.target;if(!target?.closest||typeof state==='undefined'||!state.user)return;
    // 되돌리기: 고쳐 쓴 답장을 미리 들어 있던 글로 돌린다(기억해 둔 고친 글도 함께 지운다)
    const reset=target.closest('[data-v6-reset]');
    if(reset){const item=wsFindItem(reset.dataset.v6Reset),field=document.getElementById('ws-reply');if(!item||!field)return;field.value=field.defaultValue;wsOfficeSaveReply(field);field.focus();field.setSelectionRange?.(field.value.length,field.value.length);wsV6DraftState();return;}
    const more=target.closest('[data-v6-more]');
    if(more){const msg=more.closest('.v6-msg');if(!msg)return;const open=!msg.classList.contains('is-open');msg.classList.toggle('is-open',open);more.setAttribute('aria-expanded',String(open));more.textContent=open?'접기':'전문 보기';return;}
    const jump=target.closest('[data-v6-jump]');
    if(jump){
      wsV6SetHead(jump);const scrubKey=jump.closest('.v6-scrub')?.dataset.key;if(scrubKey)wsV6.jump.set(scrubKey,jump.dataset.v6Jump);
      const msg=jump.closest('.v6-pad')?.querySelector(`.v6-msg[data-c="${wsCss(jump.dataset.v6Jump||'')}"]`);if(!msg)return;
      const reduce=typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches;
      msg.scrollIntoView?.({block:'center',behavior:reduce?'auto':'smooth'});
      msg.classList.remove('is-flash');void msg.offsetWidth;msg.classList.add('is-flash');setTimeout(()=>msg.classList.remove('is-flash'),1400);
      return;
    }
    const thumb=target.closest('[data-v6-show]');
    if(thumb){wsV6ShowPick(thumb);return;}
    const file=target.closest('[data-v6-file]');
    if(file){const pickThumb=document.querySelector(`.v6-pad .v6-pick .v6-thumb[data-v6-show="${wsCss(file.dataset.v6File||'')}"]`);if(pickThumb)wsV6ShowPick(pickThumb);(pickThumb?.closest('.v6-pick')||document.querySelector('.v6-pad .v6-pick'))?.scrollIntoView?.({block:'nearest'});return;}
    const go=target.closest('[data-v6-go]');
    if(go){const input=go.closest('.v6-pad')?.querySelector('.v6-quick-in'),tag=go.closest('.v6-pick')?.querySelector('.v6-thumb.is-on')?.dataset.tag||'';if(!input)return;const phrase=tag?`${tag}안으로 하겠습니다.`:'이 그림으로 하겠습니다.',rest=String(input.value||'').trim().replace(/^(?:[A-Z]안으로|이 그림으로) 하겠습니다\.\s*/,'');input.value=rest?`${phrase} ${rest}`:phrase;input.focus();input.setSelectionRange?.(input.value.length,input.value.length);}
  });
  // 답글 칸의 Enter는 보내기다(한글 조합 중, Shift와 Ctrl은 빼고). 후보 줄은 왼쪽과 오른쪽, Home, End로 옮긴다
  document.addEventListener('keydown',event=>{
    const input=event.target?.closest?.('.v6-quick-in');
    if(input){if(event.key!=='Enter'||event.isComposing||event.keyCode===229||event.shiftKey||event.altKey||event.ctrlKey||event.metaKey)return;event.preventDefault();event.stopPropagation();void wsV6SendQuick(input);return;}
    const thumb=event.target?.closest?.('.v6-thumb');
    if(!thumb||!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
    const all=[...thumb.parentElement.querySelectorAll('.v6-thumb')],at=all.indexOf(thumb),next=event.key==='Home'?0:event.key==='End'?all.length-1:Math.max(0,Math.min(all.length-1,at+(event.key==='ArrowRight'?1:-1)));
    event.preventDefault();event.stopPropagation();all[next].focus();wsV6ShowPick(all[next]);
  },true);
}
