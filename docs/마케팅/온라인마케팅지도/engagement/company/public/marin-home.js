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
const wsOffice={room:'',pin:''};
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
  workspaceTurn.userId=id;workspaceTurn.busy=new Set();workspaceTurn.note='';wsOffice.room='';wsOffice.pin='';
  for(const key of ['crm','messenger','clients'])Object.assign(workspaceTurn[key],{status:'idle',data:null,at:0,request:workspaceTurn[key].request+1,loading:false});
  if(typeof workspaceInbox!=='undefined')Object.assign(workspaceInbox,{sel:'',detail:false,noteFor:'',chatConfirm:'',skipped:[]});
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
function wsWaitText(loading){return wsTurnWaiting(loading)?'이 창을 한 번 누르면 불러와요.':'잠시만 기다려 주세요.';}
function wsLoadingTitle(loading){return wsTurnWaiting(loading)?'내 차례를 아직 불러오지 않았어요':'내 차례를 확인하고 있어요';}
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
  }
}
function wsKstDate(offsetDays=0){return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(Date.now()+offsetDays*86400000));}

function wsShortDate(date){const m=/^\d{4}-(\d{2})-(\d{2})/.exec(String(date||''));return m?`${Number(m[1])}.${Number(m[2])}`:'';}
// SNS 판의 계정 → 방: /api/social/simple의 accounts[](business · brand)에 판의 손잡이를 맞춘다. LAB 계정이면 LAB 교실, 아니면 제작 책상.
function wsSnsRoom(review,accounts){
  const lab=(review.plates||[]).some(plate=>(accounts||[]).some(account=>account.platform===plate.platform&&account.handle===plate.handle&&(account.business==='LAB'||/^LAB\b/i.test(account.brand||''))));
  return lab?'lab':'desk';
}
function wsDay(value){const m=/^\d{4}-\d{2}-\d{2}/.exec(String(value||''));return m?m[0]:'';}
function wsDueText(due,today){if(!due)return '';const short=wsShortDate(due);return due<today?`${short} 지남`:due===today?'오늘까지':`${short}까지`;}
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
function wsEmptyText(model,groups,room=false){
  const {failed,loading}=wsTurnState(model,groups);
  return loading.length?wsLoadingTitle(loading):failed.length?'불러오지 못한 일이 있어요':room?'이 방에는 지금 손댈 일이 없어요':'지금 손댈 일이 없어요';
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
function wsGreeting(){
  const hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Seoul',hour:'2-digit',hour12:false}).format(new Date()));
  return hour<11?'좋은 아침이에요':hour<17?'안녕하세요':'오늘도 수고 많으셨어요';
}
function wsDateLabel(){
  const parts=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'long',day:'numeric',weekday:'long'}).format(new Date());
  const time=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date());
  return `${escape(parts)} · <span class="ws-mono">${escape(time)}</span>`;
}
// 사무실 머리(12-05 젤리 유리): 두 줄 글이 묻고 옆의 큰 장수가 답한다. 큰 수는 읽기 도구에 숨기므로 장수를 글 안에도 둔다.
// 방을 고르면 그 방의 남은 카드를, 다 넘기면 오늘 끝낸 카드를 센다. 못 불러온 무리가 있으면 「없어요」라고 하지 않는다(설계 13절 같은 말 규칙).
function wsHelloHtml(model){
  const name=escape(state.user?.name||''),room=WS_ROOMS.find(entry=>entry.id===wsOfficeRoom());
  const n=room?wsRoomCount(model,room.id):model.total,done=wsOfficeDone(model,room?.id||'');
  if(n)return `${room?`${escape(room.job)}에`:`${name}님,`}<br>${room?'남은':'오늘 넘길'} 카드는<span class="sr-only"> <span class="ws-num">${n}</span>장이에요</span>`;
  if(done)return `${room?`${escape(room.job)}에서`:`${name}님,`}<br>${room?'':'오늘 '}끝낸 카드는<span class="sr-only"> <span class="ws-num">${done}</span>장이에요</span>`;
  return `${room?escape(room.job):`${name}님,`}<br>${escape(wsEmptyText(model,room?WS_ROOM_GROUPS[room.id]:WS_TURN_GROUPS,Boolean(room)))}`;
}
function wsSourceText(item){
  if(item.kind==='crm')return item.crm?.kind==='inquiry'?'홈페이지 문의':item.crm?.kind==='path_case'?'라이프 유학 상담':'고객 리마인더';
  if(item.kind==='tip')return '공유하신 게시물 시안';
  if(item.kind==='client')return '마케팅 고객 일';
  if(item.kind==='chat')return '메신저 할 일';
  if(item.kind==='schedule')return item.row.company==='PATH'?'라이프 정착 일정':'SHIFT 강의 일정';
  return 'SNS 검토';
}
// 카드 머리의 출처는 점 없이 짧게 쓴다(받은편지함 줄은 wsSourceText 그대로)
// 카드 깃발 글: 왜 지금 이 카드인지만 쉼표로 잇는다. 기한은 카드 머리 오른쪽에 따로 서므로 여기서는 뺀다
function wsFlagText(item,today){
  if(item.kind==='crm'){const w=wsWaitLabel(item.crm?.waitingHours);return [item.crm?.customerName,w||'고객 확인 필요'].filter(Boolean).join(', ');}
  if(item.kind==='client'){const data=item.data||{};return [data.projectTitle,wsCustomerWaiting(item)?'고객이 기다려요':data.group==='review'?'검토할 차례':data.statusLabel,!item.due&&data.status==='overdue'?'기한 지남':''].filter(Boolean).join(', ');}
  if(item.kind==='chat'){const r=item.reasons||[];return [r.includes('review')?'검토할 차례':r.includes('reply')?'받을지 답할 차례':r.includes('recovery')?'검토자를 다시 정할 차례':'',item.task?.createdBy?.name?`${item.task.createdBy.name} 님이 맡김`:''].filter(Boolean).join(', ');}
  if(item.kind==='schedule')return !item.due?'일정 미정':item.due<today?'지난 일정':item.due===today?'오늘 일정':'다가오는 일정';
  if(item.kind==='tip')return ['시안을 골라 주세요',item.time?`${item.time} 공유`:''].filter(Boolean).join(', ');
  return '';
}
function wsCardSource(item){
  if(item.kind==='crm')return item.crm?.kind==='inquiry'?'고객 문의':item.crm?.kind==='path_case'?'유학 상담':'고객 리마인더';
  if(item.kind==='tip')return '공유하신 게시물';
  if(item.kind==='client')return '마케팅 고객 일';
  if(item.kind==='chat')return '메신저 할 일';
  if(item.kind==='schedule')return item.row.company==='PATH'?'라이프 정착 일정':'SHIFT 강의 일정';
  return 'SNS 검토';
}
function wsSourceMark(item){return item.kind==='client'?workspaceCompanyMark('PULSE'):item.kind==='schedule'?workspaceCompanyMark(item.row.company):'';}
// ── 사무실 카드 묶음(12-05 유호님 「네, 옮겨 주세요」, 시안 docs/디자인/워크스페이스_젤리글래스_20261204) ──
// 같은 순서 한 줄(설계 13절)을 카드로 쌓는다. 맨 앞 한 장만 본문과 단추가 보이고, 뒤 세 장은 머리만 겹쳐 선다.
// 뒤 카드를 누르면 맨 앞으로 온다. 방 선반의 오브제를 누르면 그 방의 카드만 남는다.
// 움직임(넘긴 카드가 내려가고 다음 카드가 드러남, 끝낸 카드 줄에 구슬이 붙음, 장수 굴림)은 workspace-jelly.js가 맡고, 여기는 그릴 글만 만든다.
const WS_DECK_BACK=3;
// 사무실의 「아카데미」 방은 오프라인 한국어 교육 보관(12-12)으로 숨긴다. 그 방에 모이던 LAB 문의와 SNS 일은 전체 줄에 그대로 남는다.
function wsOfficeRooms(){return WS_ROOMS.filter(room=>!(room.id==='lab'&&typeof waEntryArchived==='function'&&waEntryArchived('teaching')));}
function wsOfficeRoom(){return wsOfficeRooms().some(room=>room.id===wsOffice.room)?wsOffice.room:'';}
function wsDeckItems(model){
  const room=wsOfficeRoom(),list=room?model.items.filter(item=>item.room===room):model.items.slice();
  const at=wsOffice.pin?list.findIndex(item=>item.key===wsOffice.pin):-1;
  if(at>0)list.unshift(...list.splice(at,1));
  return list;
}
// 오늘 끝낸 카드는 workspace-jelly.js가 이 탭의 오늘 몫으로 센다. 그 파일이 없는 곳(시험)에서는 비어 있다.
function wsDoneList(room=''){return typeof wjDoneList==='function'?wjDoneList().filter(entry=>!room||entry.room===room):[];}
// 끝낸 카드 수는 그 자리의 무리를 다 받았을 때만 말한다. 받는 중이거나 못 받은 무리가 있으면 카드 자리(wsDeckBlankHtml)처럼 그 까닭을 먼저 말한다(카본 A3)
function wsOfficeDone(model,room=''){const {failed,loading}=wsTurnState(model,room?WS_ROOM_GROUPS[room]:WS_TURN_GROUPS);return failed.length||loading.length?0:wsDoneList(room).length;}
function wsOfficeCount(model){const room=wsOfficeRoom(),n=room?wsRoomCount(model,room):model.total;return n||wsOfficeDone(model,room);}
function wsCountDigits(n){return [...String(n)].map(ch=>`<span class="dg"><span>${ch}</span></span>`).join('');}
const wsRoomOf=item=>WS_ROOMS.find(room=>room.id===item.room)||WS_ROOMS.find(room=>room.id==='lounge');
// 카드 머리의 방 표식은 7px 방 색 점 하나다(12-06 안 C. 3D 젤리 아이콘은 그리지 않는다)
const wsRoomIc=room=>`<i class="wj-dot" data-room="${escape(room)}" aria-hidden="true"></i>`;
function wsCardBody(item){
  if(item.kind==='crm')return item.crm?.summary||'';
  if(item.kind==='tip')return item.row.note||'';
  if(item.kind==='client')return item.data?.text||'';
  if(item.kind==='chat')return String(item.task?.message?.body||'').slice(0,400);
  return '';
}
function wsCardLinks(item){
  if(item.kind!=='tip'||typeof tipLink!=='function')return '';
  const row=item.row,draft=row.draft?.url?tipLink(row.draft.url,'시안 보기','wj-link'):'',source=tipLink(row.url,'게시물 열기','wj-link');
  return draft||source?`<p class="wj-links">${draft}${source}</p>`:'';
}
// 카드의 단추는 받은편지함 상세(wsDetailBodyHtml)와 같은 동작이다. 먼저 할 일 하나만 먹 젤리 단추(wj-jb)이고, 나머지는 흰 젤리(wj-wb) · 글 단추(wj-tb)다.
function wsCardActsHtml(item){
  const busy=workspaceTurn.busy.has(item.key)?' disabled':'',key=escape(item.key);
  if(item.kind==='crm'){
    const c=item.crm||{};
    const open=c.href?`<button type="button" class="wj-jb" data-action="ws-crm-open" data-key="${key}">바로 처리하기</button>`:'';
    const copy=c.draftReply?`<button type="button" class="wj-wb" data-action="ws-crm-copy" data-key="${key}">답장 초안 복사</button>`:'';
    const snooze=c.kind==='reminder'?`<button type="button" class="wj-tb" data-action="ws-crm-snooze" data-key="${key}"${busy}>3일 뒤 알림</button>`:'';
    return open||copy||snooze?`<div class="wj-acts">${open}${copy}${snooze}</div>`:'';
  }
  if(item.kind==='tip'){
    const row=item.row,data=tipShares.data||{},off=tipShares.busy?.has(String(row.row))?' disabled':'';
    if(!data.canDecide)return '<p class="wj-hint">이 계정은 장부를 올리는 자동화 계정이라 고를 수 없어요.</p>';
    return `<div class="wj-acts"><button type="button" class="wj-jb" data-tip-action="decide" data-tip-to="적용 중" data-tip-row="${row.row}"${off}>적용해</button><button type="button" class="wj-wb" data-tip-action="decide" data-tip-to="버림" data-tip-row="${row.row}"${off}>버림</button></div>`;
  }
  if(item.kind==='client'){
    const data=item.data;
    if(workspaceInbox.noteFor===item.key)return `<div class="wj-note"><label class="sr-only" for="ws-client-note">무엇을 더 고칠지 적어 주세요</label><textarea id="ws-client-note" rows="3" maxlength="3000" placeholder="무엇을 더 고칠까요? 예: 두 번째 장면의 자막을 빼 주세요."></textarea><div class="wj-acts"><button type="button" class="wj-jb" data-action="ws-client-act" data-key="${key}" data-workflow="request_changes"${busy}>고칠 점 보내기</button><button type="button" class="wj-wb" data-action="ws-client-note-cancel">그만두기</button></div></div>`;
    const actions=(data.actions||[]).filter(action=>['start','complete','accept','request_changes','reopen'].includes(action.action));
    const lead=actions.find(action=>['accept','complete'].includes(action.action))||actions.find(action=>action.action!=='request_changes');
    const order=lead?[lead,...actions.filter(action=>action!==lead)]:actions;
    const buttons=order.map(action=>action.action==='request_changes'?`<button type="button" class="wj-wb" data-action="ws-client-note" data-key="${key}"${busy}>${escape(action.label||'더 고치기')}</button>`:`<button type="button" class="${action===lead?'wj-jb':'wj-wb'}" data-action="ws-client-act" data-key="${key}" data-workflow="${escape(action.action)}"${busy}>${escape(action.label||action.action)}</button>`).join('');
    const open=data.href?`<button type="button" class="${order.length?'wj-tb':'wj-jb'}" data-action="ws-client-open" data-key="${key}">${escape(data.actionLabel||'고객 화면에서 열기')}</button>`:'';
    return buttons||open?`<div class="wj-acts">${buttons}${open}</div>`:'';
  }
  if(item.kind==='chat'){
    const task=item.task,{acts,hint}=wsChatActions(task,item.reasons),confirm=workspaceInbox.chatConfirm===item.key&&acts.some(act=>act.stage==='changes');
    if(confirm)return `<div class="wj-note" role="group" aria-labelledby="ws-chat-changes-q"><p class="wj-hint" id="ws-chat-changes-q">수정 요청으로 바꾸고 대화에서 고칠 점을 남겨요.</p><div class="wj-acts"><button type="button" class="wj-jb" data-action="ws-chat-changes-confirm" data-key="${key}"${busy}>수정 요청하고 대화 열기</button><button type="button" class="wj-wb" data-action="ws-chat-changes-cancel" data-key="${key}">그만두기</button></div></div>`;
    const order=[...acts.filter(act=>act.primary),...acts.filter(act=>!act.primary)];
    const buttons=order.map(act=>`<button type="button" class="${act.primary?'wj-jb':'wj-wb'}" data-action="${act.stage==='changes'?'ws-chat-changes':'ws-chat-stage'}" data-key="${key}" data-stage="${act.stage}"${busy}>${escape(act.label)}</button>`).join('');
    const open=task.channelId?`<button type="button" class="${acts.length?'wj-tb':'wj-jb'}" data-action="ws-chat-open" data-key="${key}">대화 열기</button>`:'';
    return `${buttons||open?`<div class="wj-acts">${buttons}${open}</div>`:''}${hint?`<p class="wj-hint">${escape(hint)}</p>`:''}`;
  }
  if(item.kind==='schedule'){
    const row=item.row,valid=typeof waParseWorkHref==='function'&&waParseWorkHref(row.href);
    return valid?`<div class="wj-acts"><button type="button" class="wj-jb" data-action="wa-mine-open" data-company="${escape(row.company)}" data-work-id="${escape(row.id)}">열기</button></div>`:'';
  }
  return '';
}
// 카드 한 장의 속(12-06 GA7: 실제 사진이 없는 글 카드라 왼쪽 그림 칸을 걷고 풀폭 에디토리얼로 둔다. 뒤 카드 머리에는 색 점 옆에 한글 방 이름을 함께 적어 색만으로 방을 가리지 않는다). 겉(li)의 자리 표시(data-at)는 움직임 쪽이 바꾸므로, 속이 바뀌었는지는 이 글만 보고 판단한다
function wsCardInner(item,model){
  const room=wsRoomOf(item),n=wsOfficeRoom()?0:model.items.indexOf(item)+1,wait=item.kind==='crm'?wsWaitLabel(item.crm?.waitingHours):'',due=wait||(item.due?wsDueText(item.due,model.today):''),late=item.late||(item.kind==='crm'&&Number(item.crm?.waitingHours||0)>=24),body=wsCardBody(item);
  return `<button type="button" class="wj-pick" data-wj="front" data-key="${escape(item.key)}" aria-label="${escape(room.job)}, ${escape(item.title)}, 맨 앞으로 꺼내기"></button>`
    +`<div class="wj-hd"><span class="wj-n">${n>0?String(n).padStart(2,'0'):''}</span>${wsRoomIc(room.id)}<span class="wj-co">${escape(wsCardSource(item))}</span><span class="wj-room-tag">${escape(room.job)}</span><span class="wj-t">${escape(item.title)}</span>${due?`<span class="wj-d${late?' is-late':''}">${escape(due)}</span>`:''}</div>`
    +`<div class="wj-bd"><div class="wj-tx">`
    +`<p class="wj-flag${item.rank<2?'':' is-calm'}"><i aria-hidden="true"></i><span>${escape(wsFlagText(item,model.today)||room.job)}</span></p><h2 class="wj-title">${escape(item.title)}</h2>${body?`<p class="wj-body">${escape(body)}</p>`:''}${wsCardLinks(item)}${wsCardActsHtml(item)}</div></div>`;
}
// 빈 자리의 무언 연기(12-08): 확인 중은 솔리오가 살피고, 못 불러오면 몽글이 갸웃하고, 다 끝내면 둘이 반긴다.
// workspace-jelly.js가 없는 곳(시험 · Node)에서는 빈 글이다. 같은 자리는 같은 그림 글을 다시 써서 다시 그리기 비교가 흔들리지 않는다
const wsCharArtCache=new Map();
function wsCharArt(slot,actor,mood){
  if(typeof wjCharSvg!=='function')return '';
  const key=`${slot}:${actor}:${mood}`;
  if(!wsCharArtCache.has(key))wsCharArtCache.set(key,wjCharSvg(actor,mood));
  return wsCharArtCache.get(key);
}
// 넘길 카드가 없을 때: 확인 중 · 못 불러옴은 그 까닭을, 오늘 끝낸 카드가 있으면 그 카드가 꽂힌 유리 지갑을, 아무것도 없으면 빈 자리 안내를 둔다
function wsDeckBlankHtml(model){
  const room=wsOfficeRoom(),groups=room?WS_ROOM_GROUPS[room]:WS_TURN_GROUPS,{failed,loading}=wsTurnState(model,groups),done=wsDoneList(room);
  if(loading.length||failed.length)return `<li class="wj-blank">${loading.length?wsCharArt('deck','solio','scan'):wsCharArt('deck','mongle','curious')}<p class="wj-blank-t">${escape(wsEmptyText(model,groups,Boolean(room)))}</p><p class="wj-blank-d">${loading.length?escape(wsWaitText(loading)):'「다시」를 눌러 불러와 주세요. 0개라는 뜻이 아니에요.'}</p></li>`;
  if(done.length){
    const shown=done.slice(-12);
    return `<li class="wj-wallet" aria-label="${room?'이 방에서 ':'오늘 '}끝낸 카드 ${done.length}장"><ul class="wj-fan" data-n="${shown.length}" aria-hidden="true">${shown.map((entry,i)=>`<li data-room="${escape(entry.room)}" data-i="${i}"><span class="wj-fan-card"><i class="wj-dot" data-room="${escape(entry.room)}" aria-hidden="true"></i><span class="wj-fan-code">${escape(WS_ROOMS.find(r=>r.id===entry.room)?.job||'')}</span><span class="wj-fan-lines" aria-hidden="true"><i></i><i></i></span></span></li>`).join('')}</ul><div class="wj-wallet-tx"><p>새 일이 오면 맨 앞에 한 장이 놓여요.</p></div></li>`;
  }
  return `<li class="wj-blank is-clear">${wsCharArt('deck','duo','happy')}<p class="wj-blank-t">${room?'이 방에는 지금 손댈 일이 없어요':'지금 손댈 일이 없어요'}</p><p class="wj-blank-d">새 일이 오면 여기에 맨 앞 카드로 놓여요.</p></li>`;
}
function wsOfficeOpsApprovalLine(){
  if(wsOfficeRoom()||typeof isDemoMode==='function'&&isDemoMode())return '';
  if(typeof isAdmin!=='function'||!isAdmin()||typeof opsApprovalsPendingCount!=='function')return '';
  const pending=opsApprovalsPendingCount();
  if(!(pending>0))return '';
  return `<li data-ws-ops-approval data-ws-ops-pending="${pending}"><a class="wj-row is-ops-approval" href="/?tab=ops-approvals" data-action="tab" data-tab="ops-approvals"><span class="wj-row-k">운영 승인함</span><span class="wj-row-t">지금 결정할 항목 <span class="ws-num">${pending}</span>건이 기다리고 있어요</span><span class="wj-go">열기</span></a></li>`;
}
let wsOfficeRestDeferred=false;
function wsOfficeRestProtected(host){
  const pressed=typeof workspaceRepaint==='object'&&Boolean(workspaceRepaint?.pressed);
  return pressed||Boolean(host&&typeof workspaceRepaintBlocked==='function'&&typeof host.querySelectorAll==='function'&&workspaceRepaintBlocked(host));
}
function wsOfficeDeferRest(){
  if(wsOfficeRestDeferred)return;
  wsOfficeRestDeferred=true;
  const events=['pointerup','pointercancel','dragend','compositionend','focusout'];
  const resume=event=>{
    // 포인터가 눌려 있는 동안 발생한 focusout·compositionend로는 보호를 조기 해제하지 않는다.
    if((event?.type==='focusout'||event?.type==='compositionend')&&typeof workspaceRepaint==='object'&&workspaceRepaint?.pressed)return;
    wsOfficeRestDeferred=false;
    for(const type of events)document.removeEventListener?.(type,resume,true);
    window.removeEventListener?.('blur',resume);
    // pointerup 직후 브라우저의 click 이벤트가 먼저 링크에 닿도록 0ms 뒤에 반영한다.
    setTimeout(()=>{
      if(typeof workspaceTurnPaint==='function'&&typeof state!=='undefined'&&state.tab==='home'&&!(typeof workspaceInbox==='object'&&workspaceInbox?.open))workspaceTurnPaint();
      wsOfficeSyncAdminRow();
    },0);
  };
  for(const type of events)document.addEventListener?.(type,resume,true);
  window.addEventListener?.('blur',resume);
}
function wsOfficeSyncAdminRow(){
  if(typeof state==='undefined'||state.tab!=='home'||typeof workspaceInbox!=='undefined'&&workspaceInbox.open)return;
  const host=document.querySelector?.('.wj-office .wj-more');
  if(!host)return;
  const existing=host.querySelector?.('[data-ws-ops-approval]')||null;
  const html=wsOfficeOpsApprovalLine();
  const pending=typeof opsApprovalsPendingCount==='function'?String(opsApprovalsPendingCount()):'';
  if(!html&&!existing)return;
  if(html&&existing&&existing.dataset?.wsOpsPending===pending)return;
  // 포인터가 눌려 있거나 입력 보호가 켜져 있으면 클릭이 끊기지 않도록 뗀 직후에 반영한다.
  if(wsOfficeRestProtected(host)){wsOfficeDeferRest();return;}
  if(!html){existing.remove?.();}
  else if(existing){
    const num=existing.querySelector?.('.ws-num');
    if(num){num.textContent=pending;if(existing.dataset)existing.dataset.wsOpsPending=pending;}
    else existing.outerHTML=html;
  }else host.insertAdjacentHTML?.('afterbegin',html);
  // 승인 줄 조각만 _wjHtml 캐시와 동기화한다: 나머지 줄 변화는 그대로 감지하되, 1→2→1처럼 내용이 같아졌을 때 wjSet이 링크를 갈아 끼워 초점을 끊지 않게 한다.
  if(typeof host._wjHtml==='string')host._wjHtml=html+host._wjHtml.replace(/^<li data-ws-ops-approval\b[\s\S]*?<\/li>/,'');
}
// 카드 밑(휴대폰) · 끝낸 카드 줄 밑(넓은 화면)의 작은 줄: 운영 승인함 바로가기, 묶음에 다 못 보인 카드 수, 못 불러온 무리의 「다시」, AI가 보는 SNS 검토
function wsOfficeRestHtml(model){
  const list=wsDeckItems(model),room=wsOfficeRoom(),{failed}=wsTurnState(model,room?WS_ROOM_GROUPS[room]:WS_TURN_GROUPS),more=list.length-1-WS_DECK_BACK;
  const all=list.length?`<li><a class="wj-row" href="/?tab=home&section=inbox${room?`&room=${room}`:''}" data-action="ws-inbox" data-room="${room}"><span class="wj-row-t">${more>0?`그 밖에 <span class="ws-num">${more}</span>장 더 있어요`:'카드를 목록으로 보기'}</span><span class="wj-go">${more>0?'목록으로 보기':'열기'}</span></a></li>`:'';
  return wsOfficeOpsApprovalLine()
    +all
    +failed.map(group=>`<li><div class="wj-row is-failed" role="status"><span class="wj-row-k">${WS_GROUPS[group]}</span><span class="wj-row-t">못 불러왔어요. 이 무리의 수는 아직 몰라요.</span><button type="button" class="wj-go" data-action="ws-turn-retry" data-group="${group}">다시</button></div></li>`).join('')
    +wsOfficeSnsLine(model);
}
function wsOfficeTurnHtml(model){
  const list=wsDeckItems(model);
  const lead=list.length?list.slice(0,WS_DECK_BACK+2).map((item,at)=>`<li class="wj-card" data-key="${escape(item.key)}" data-room="${wsRoomOf(item).id}" data-at="${at}">${wsCardInner(item,model)}</li>`).join(''):wsDeckBlankHtml(model);
  return {lead,rest:wsOfficeRestHtml(model)};
}
// workspace-jelly.js가 카드 묶음을 한 장씩 맞출 때 쓰는 조각들(키마다 속 글)
function wsOfficeParts(model){
  const list=wsDeckItems(model),room=wsOfficeRoom();
  return {room,deck:list.length,total:model.total,count:wsOfficeCount(model),hello:wsHelloHtml(model),rest:wsOfficeRestHtml(model),extra:wsOfficeExtraHtml(),
    blank:list.length?'':wsDeckBlankHtml(model),cards:list.slice(0,WS_DECK_BACK+2).map(item=>({key:item.key,room:wsRoomOf(item).id,inner:wsCardInner(item,model)}))};
}
function wsOfficeSnsLine(model){
  if(model.groups.sns==='hidden')return '';
  const room=wsOfficeRoom();
  // 못 불러온 SNS 줄도 SNS를 보는 방(LAB, 제작 책상)이나 방을 고르지 않았을 때만 선다(카본 A2)
  if(model.groups.sns==='failed')return room&&!WS_ROOM_GROUPS[room]?.includes('sns')?'':`<li><div class="wj-row is-failed" role="status"><span class="wj-row-k">${WS_GROUPS.sns}</span><span class="wj-row-t">못 불러왔어요</span><button type="button" class="wj-go" data-action="ws-turn-retry" data-group="sns">다시</button></div></li>`;
  const sns=model.notes.filter(note=>note.group==='sns'&&(!room||note.room===room));if(!sns.length)return '';
  const late=sns.filter(note=>note.late).length;
  return `<li><a class="wj-row is-ai" href="/?tab=home&section=inbox" data-action="ws-inbox" data-room="${room}"><span class="wj-row-k">AI가 확인 중</span><span class="wj-row-t">SNS 게시물 <span class="ws-num">${sns.length}</span>개를 검토하고 있어요${late?`. 나갈 시각이 지난 것 ${late}개`:''}</span><span class="wj-go">보기</span></a></li>`;
}
// 방 바(12-06 유호님 확정 안 C): 유리 캡슐 한 줄에 방 여섯이 서고, 7px 방 색 점 · 방 이름 · 남은 카드 장수를 둔다(남은 카드가 없는 방은 비운다).
// 누르면 그 방의 카드만 남는다. 내 소속이 아닌 방은 꺼 둔다. 3D 젤리 그림은 그리지 않는다.
function wsNight(){return typeof document!=='undefined'&&document.documentElement?.dataset?.lobbyTheme==='night';}
function wsRoomLabel(room,enabled,n,wait=''){return `${room.job}, ${!enabled?'내 소속이 아니에요':wait||(n?`남은 카드 ${n}장`:'남은 카드 없음')}`;}
// 아직 받는 중이거나 못 받은 방은 장수를 말하지 않고 일을 마친 모습으로도 바꾸지 않는다(0이라는 뜻이 아니다)
function wsRoomWait(model,room,enabled=true){
  if(!enabled)return '';
  const {failed,loading}=wsTurnState(model,WS_ROOM_GROUPS[room.id]||[]);
  return loading.length?'확인하고 있어요':failed.length?'불러오지 못한 일이 있어요':'';
}
function wsOfficeRoomsHtml(model=workspaceTurnModel()){
  const sel=wsOfficeRoom();
  return wsOfficeRooms().map(room=>{
    const enabled=wsRoomEnabled(room),n=enabled?wsRoomCount(model,room.id):0,wait=wsRoomWait(model,room,enabled);
    return `<button type="button" class="wj-room${sel===room.id?' is-sel':''}" data-room="${room.id}" data-wj="room" aria-pressed="${sel===room.id}"${enabled?'':' disabled'} aria-label="${escape(wsRoomLabel(room,enabled,n,wait))}"><span class="wj-lb" aria-hidden="true"><i class="wj-dot"></i><span class="wj-lb-name">${escape(room.job)}</span><b>${n&&!wait?`${n}장`:''}</b></span></button>`;
  }).join('');
}
// 오늘 나가는 SNS · 운영 상태 — SNS를 볼 수 있는 사람에게만, SNS 화면과 같은 자료로.
function wsOfficeExtraHtml(){
  if(!wsCan('sns')||!snsSimple.data)return '';
  const D=snsSimple.data,tonight=D.tonight||[],H=D.health||{};
  const slots=new Map();for(const row of tonight){const key=row.time||'시각 미정';slots.set(key,(slots.get(key)||0)+1);}
  const late=typeof ssReviewSplit==='function'?ssReviewSplit(D).late.length:0;
  const going=tonight.length?`<h3>오늘 나가는 SNS 게시물 <span class="ws-num">${tonight.length}</span>개</h3><div class="ws-going">${[...slots.entries()].sort((a,b)=>a[0].localeCompare(b[0])).map(([time,n])=>`<a href="/?tab=social&section=today" data-action="wa-open" data-tab="social" data-section="today"><span class="ws-mono">${escape(time)}</span><span><b class="ws-num">${n}</b>개</span></a>`).join('')}</div>`:'<h3>오늘 나가는 SNS 게시물은 없어요</h3>';
  const health=[['예약 문제',`${(D.problems||[]).length}건`,(D.problems||[]).length>0],['나갈 시각이 지난 검토',`${late}개`,late>0],['오늘 수집한 SNS 계정',`${Number(H.collectOk)||0} / ${Number(H.collectTotal)||0}`,false],['다시 연결할 계정',`${Number(H.needsReconnect)||0}개`,Number(H.needsReconnect)>0]];
  return `${going}<h3>운영 상태</h3><dl class="ws-health">${health.map(([label,value,warn])=>`<div><dt>${escape(label)}</dt><dd class="${warn?'is-warn':''}">${escape(value)}</dd></div>`).join('')}</dl>`;
}
// 사무실의 큰 시계(11-26 로비 겉): 분이 바뀌면 그 자리 글만 바꾼다. 화면을 다시 그리지 않고, 한 번만 건다.
function wsClockNow(){return new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date());}
function wsDayNow(){return new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'long',day:'numeric',weekday:'long'}).format(new Date());}
function wsClockStart(){
  if(typeof window==='undefined'||typeof document==='undefined'||typeof document.querySelectorAll!=='function'||typeof setInterval!=='function'||window.__wsClockTimer)return;
  // 자정을 넘기면 날짜 · 요일도 같이 바뀐다(카본 A5)
  const timer=setInterval(()=>{const now=wsClockNow(),day=wsDayNow();for(const node of document.querySelectorAll('[data-ws-clock]'))if(node.textContent!==now)node.textContent=now;for(const node of document.querySelectorAll('[data-ws-day]'))if(node.textContent!==day)node.textContent=day;},15000);
  timer?.unref?.();window.__wsClockTimer=timer;
}
function wsOfficeHtml(){
  const model=workspaceTurnModel(),turn=wsOfficeTurnHtml(model),count=wsOfficeCount(model),room=wsOfficeRoom(),done=wsDoneList().length;
  wsClockStart();
  // 소속 글 · 미지정 안내 띠 · 업무 링크 안내는 끝낸 카드 줄 밑에 둔다. 회사별 업무 입구(예전 waHomeTools)는 독 · 「더보기」 시트가 맡는다.
  const scope=typeof waScopeBar==='function'?waScopeBar():'',notice=typeof waWorkTargetNoticeHtml==='function'?waWorkTargetNoticeHtml():'';
  // 읽는 차례(DOM)는 날짜 → 인사 → 끝낸 카드 줄 → 카드 묶음 → 더 볼 것 → 방 선반 → 운영 상태다. 넓은 화면은 인사와 끝낸 카드 줄이 왼쪽, 카드 묶음이 오른쪽에 서고
  // 더 볼 것은 왼쪽 칸 끝(끝낸 카드 줄 밑)에, 선반은 아래에 선다. 휴대폰은 같은 차례로 한 줄에 선다.
  return `<section class="next-home wj-office" id="ws-office" aria-labelledby="ws-office-hello" data-room="${room}">
    <svg class="wj-defs" width="0" height="0" aria-hidden="true" focusable="false"><defs><filter id="wj-goo-f" x="-10%" y="-60%" width="120%" height="220%" color-interpolation-filters="sRGB"><feGaussianBlur in="SourceGraphic" stdDeviation="4" result="b"/><feColorMatrix in="b" mode="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 11 -4.25" result="g"/><feComposite in="SourceGraphic" in2="g" operator="atop"/></filter></defs></svg>
    <div class="wj-stage">${room?'':`${typeof quickDecisionsHomeHtml==='function'?quickDecisionsHomeHtml():''}`}
      <div class="wj-left">
        <p class="ws-office-date"><span class="ws-day" data-ws-day>${escape(wsDayNow())}</span><span class="ws-clock" data-ws-clock>${escape(wsClockNow())}</span></p>
        <h1 id="ws-office-hello" class="ws-hello wj-hello">${wsHelloHtml(model)}</h1>
        <p class="wj-count" id="wj-count" aria-hidden="true" data-len="${String(count).length}"${count?'':' hidden'}><b data-wj-count="${count}">${wsCountDigits(count)}</b><small>장</small></p>
        <button type="button" class="wj-wb wj-room-all" data-wj="room-all"${room?'':' hidden'}>모든 카드 보기</button>
        <div class="wj-meter" id="wj-meter"${done+model.total?'':' hidden'}><p><span>끝낸 카드</span><b data-wj-done>${done}</b><small data-wj-of>/ ${done+model.total}</small></p><div class="wj-track"><div class="wj-goo" id="wj-goo"></div></div></div>
        <div class="ws-office-wrapup"><button type="button" class="wj-wb" data-crm-action="daily-wrapup">오늘 마감 요약</button></div>
        <div class="ws-office-notes">${scope}${notice}</div>
      </div>
      <div class="wj-deck-wrap"><ol class="wj-deck" id="ws-office-lead" aria-label="오늘 넘길 카드">${turn.lead}</ol></div>
      <ol class="wj-more" id="ws-office-rest" aria-label="더 볼 것">${turn.rest}</ol>
      <div class="wj-shelf"><p class="sr-only" id="ws-office-rooms-cap">방별로 보기</p><div class="wj-shelf-in"><div class="wj-plank" aria-hidden="true"></div><div class="wj-rooms" id="ws-office-rooms" role="group" aria-labelledby="ws-office-rooms-cap">${wsOfficeRoomsHtml(model)}</div></div></div>
    </div>
    <div class="wj-below">
      <div class="ws-office-extra" id="ws-office-extra">${wsOfficeExtraHtml()}</div>
    </div>
  </section>`;
}
// ── 받은편지함: 첫 화면과 같은 순서 한 줄. 방을 고르면 그 방의 일만 같은 순서로. ──
function wsInboxItems(model){
  const room=workspaceInbox.room;
  return {items:model.items.filter(item=>!room||item.room===room),notes:model.notes.filter(note=>!room||note.room===room)};
}
function wsLead(item){
  if(item.kind==='sns'&&item.review?.thumb?.src){
    const thumb=item.review.thumb;
    return thumb.kind==='video'?'<span class="ws-r-thumb is-video" aria-hidden="true"></span>':`<img class="ws-r-thumb" src="${escape(thumb.src)}" alt="" loading="lazy" decoding="async">`;
  }
  const glyph={tip:'tip',client:'file',chat:'chat',schedule:'office',sns:'sns'}[item.kind]||'inbox';
  return `<span class="ws-r-ic">${workspaceShellGlyph(glyph)}</span>`;
}
function wsSourceLabel(item){
  if(item.kind==='sns')return `${item.room==='lab'?workspaceCompanyMark('LAB'):''}SNS 검토 · AI가 확인 중`;
  return `${wsSourceMark(item)}${escape(wsSourceText(item))}`;
}
function wsRowHtml(item,selected,n=0){
  const tag=item.kind==='sns'&&item.late?'<span class="ws-tag is-warn">시각 지남</span>':item.kind==='tip'&&item.row?.pending?'<span class="ws-tag">고름</span>':n&&item.late?'<span class="ws-tag is-warn">지남</span>':'';
  const ctx=n?item.why:item.kind==='schedule'?'':item.ctx;
  const time=n?'':item.time||'';
  return `<button type="button" class="ws-row${item.group==='sns'?' is-note':''}" data-action="ws-inbox-select" data-key="${escape(item.key)}" ${selected?'aria-current="true"':''} aria-controls="ws-inbox-detail"><span class="ws-r-lead">${n?`<span class="ws-r-n">${n}</span>`:wsLead(item)}</span><span class="ws-r-main"><span class="ws-r-src">${wsSourceLabel(item)}</span><span class="ws-r-title">${escape(item.title)}</span>${ctx?`<span class="ws-r-ctx">${escape(ctx)}</span>`:''}</span><span class="ws-r-time"><span class="ws-mono">${escape(time)}</span>${tag}</span></button>`;
}
// 고른 일이 없으면 순서의 첫째. 순서가 비면 알아 둘 것으로 넘어가지 않고 「다 끝냈어요」(고른 알아 둘 것은 그대로 연다).
function wsInboxCurrent(model){
  const {items,notes}=wsInboxItems(model);
  let item=[...items,...notes].find(entry=>entry.key===workspaceInbox.sel)||null;
  if(!item&&workspaceInbox.sel){item=model.items.find(entry=>entry.key===workspaceInbox.sel)||model.notes.find(entry=>entry.key===workspaceInbox.sel)||null;}
  if(!item){item=items[0]||null;workspaceInbox.sel=item?.key||'';}
  return item;
}
function wsInboxHeadHtml(model){
  const room=WS_ROOMS.find(entry=>entry.id===workspaceInbox.room),{items}=wsInboxItems(model),n=items.length,name=escape(state.user?.name||'');
  const count=n?` <span class="ws-coral-n">${n}</span>`:'';
  if(room){
    const line={lab:'LAB 계정 SNS 게시물이 여기에 모여요.',shift:'SHIFT 강의 일정 가운데 오늘 볼 것이 여기에 모여요.',pulse:'PULSE 고객이 보낸 요청과 검토가 여기에 모여요.',path:'PATH 상담 일정 가운데 오늘 볼 것이 여기에 모여요.',lounge:'메신저 대화에서 나에게 온 할 일이 여기에 모여요.',desk:'공유하신 게시물로 만든 시안과 그 밖의 SNS 게시물이 여기에 모여요.'}[room.id];
    return `<div class="ws-lh-nav"><a class="ws-backlink" href="/?tab=home" data-action="ws-office">${workspaceShellGlyph('left')}사무실로</a><a class="ws-alllink" href="/?tab=home&section=inbox" data-action="ws-inbox" data-room="">모든 내 차례 보기${workspaceShellGlyph('chev')}</a></div>
      <div class="ws-roomstrip" data-room="${room.id}" role="img" aria-label="${escape(room.alt)}"></div>
      <h1 class="ws-lh-title" id="ws-inbox-title">${workspaceCompanyMark(room.co)}${escape(room.name)}${count}</h1><p class="ws-lh-sum">${n?`이 방에서 ${name}님 차례인 일이 ${n}개예요. 급한 것부터 놓았어요.`:`${wsEmptyText(model,WS_ROOM_GROUPS[room.id],true)}.`} ${line}</p>`;
  }
  return `<span class="ws-lh-date">${wsDateLabel()}</span><h1 class="ws-lh-title" id="ws-inbox-title">${name}님 차례${count}</h1><p class="ws-lh-sum">${n?`급한 것부터 ${n}개를 놓았어요. 하나를 끝내면 다음 일이 열려요.`:`${wsEmptyText(model)}.`}</p>`;
}
function wsInboxBodyHtml(model,current){
  const room=workspaceInbox.room,{items,notes}=wsInboxItems(model);
  const groupsShown=room?WS_ROOM_GROUPS[room]:[...WS_TURN_GROUPS,'sns'];
  const failed=groupsShown.filter(group=>model.groups[group]==='failed');
  let html=failed.map(group=>`<div class="ws-grp is-failed" role="status"><b>${WS_GROUPS[group]}</b><span>못 불러왔어요. 0개라는 뜻이 아니에요.</span><button type="button" class="ws-linkbtn" data-action="ws-turn-retry" data-group="${group}">다시</button></div>`).join('');
  if(room==='lounge')html+=`<div class="ws-lounge-open"><a class="ws-btn ws-btn-line" href="/?tab=messenger" data-action="tab" data-tab="messenger">${workspaceShellGlyph('chat')}메신저 열기</a></div>`;
  if(items.length)html+=`<div class="ws-grp"><b>급한 순서</b><span>위에서부터 처리해요</span></div>${items.map((item,i)=>wsRowHtml(item,item.key===current?.key,i+1)).join('')}`;
  else html+=`<p class="ws-empty">${wsEmptyText(model,groupsShown,Boolean(room))}.${wsTurnState(model,groupsShown).failed.length||wsTurnState(model,groupsShown).loading.length?'':' 새 일이 오면 여기에 올라와요.'}</p>`;
  const noteGroups=[['tips','방금 고른 시안','곧 장부에 옮겨요',''],['schedule','다가오는 일정','오늘 뒤 · 날짜 미정','SHIFT · PATH 화면'],['sns','알아 둘 것 · AI가 확인 중','AI가 검토 링크로 승인해요','SNS 화면']];
  for(const [group,label,hint,where] of noteGroups){
    const list=notes.filter(note=>note.group===group);if(!list.length)continue;
    const rest=list.length-40;
    html+=`<div class="ws-grp is-note"><b>${label}</b><span>${hint}</span></div>${list.slice(0,40).map(note=>wsRowHtml(note,note.key===current?.key)).join('')}${rest>0?`<p class="ws-empty">그 밖에 ${rest}개${where?`는 ${where}에서 볼 수 있어요`:'가 더 있어요'}.</p>`:''}`;
  }
  return html;
}
function wsMeta(rows){const list=rows.filter(([,value])=>value);return list.length?`<dl class="ws-meta">${list.map(([label,value])=>`<dt>${escape(label)}</dt><dd>${value}</dd>`).join('')}</dl>`:'';}
const WS_STAGE={requested:'수락 전',accepted:'수락함',doing:'진행 중',review:'검토 중',changes:'수정 요청'};
// 상세 머리: 순서 안의 일이면 「n / 모두」와 건너뛰기(이번 접속 동안 줄 끝으로). 다른 화면에서 끝내는 일은 「다음 일」.
function wsQueueBar(item,model){
  const {items}=wsInboxItems(model),at=items.findIndex(entry=>entry.key===item.key);
  if(at<0)return '';
  const elsewhere=item.kind==='schedule'||item.kind==='chat'&&!wsChatActions(item.task,item.reasons).acts.length;
  const skip=items.length>1?`<button type="button" class="ws-btn ws-btn-text ws-qskip" data-action="ws-queue-skip" data-key="${escape(item.key)}">${elsewhere?'다음 일':'건너뛰기'}${workspaceShellGlyph('chev')}</button>`:'';
  return `<div class="ws-qbar"><span class="ws-qpos"><b class="ws-num">${at+1}</b> / <span class="ws-num">${items.length}</span>${at===0?' · 1순위':''}</span>${item.why?`<span class="ws-qwhy">${escape(item.why)}</span>`:''}${skip}</div>`;
}
function wsDetailEmptyHtml(model){
  const room=workspaceInbox.room,groups=room?WS_ROOM_GROUPS[room]:WS_TURN_GROUPS,{failed,loading}=wsTurnState(model,groups);
  const title=loading.length?wsLoadingTitle(loading):failed.length?'불러오지 못한 일이 있어요':room?'이 방에는 지금 손댈 일이 없어요':'다 끝냈어요';
  const lead=loading.length?wsWaitText(loading):failed.length?'왼쪽 목록에서 「다시」를 눌러 주세요. 0개라는 뜻이 아니에요.':'새로 들어오면 여기에 바로 열려요.';
  const art=loading.length?wsCharArt('detail','solio','scan'):failed.length?wsCharArt('detail','mongle','curious'):wsCharArt('detail','duo','happy');
  return `<div class="ws-dpad">${art}<h2 class="ws-d-title" id="ws-detail-title" tabindex="-1">${title}</h2><p class="ws-d-lead">${lead}</p>${room||loading.length||failed.length?'':'<div class="ws-acts"><a class="ws-btn ws-btn-line" href="/?tab=home" data-action="ws-office">사무실로</a></div>'}</div>`;
}
function wsDetailHtml(item,model){
  if(!item)return wsDetailEmptyHtml(model);
  return wsQueueBar(item,model)+wsDetailBodyHtml(item,model);
}
function wsDetailBodyHtml(item,model){
  const busy=workspaceTurn.busy.has(item.key);
  if(item.kind==='crm'){
    const c=item.crm||{},wait=wsWaitLabel(c.waitingHours);
    const acts=`<div class="ws-acts">${c.href?`<button type="button" class="ws-btn ws-btn-primary" data-action="ws-crm-open" data-key="${escape(item.key)}">바로 처리하기</button>`:''}${c.draftReply?`<button type="button" class="ws-btn ws-btn-line" data-action="ws-crm-copy" data-key="${escape(item.key)}">답장 초안 복사</button>`:''}${c.kind==='reminder'?`<button type="button" class="ws-btn ws-btn-text" data-action="ws-crm-snooze" data-key="${escape(item.key)}" ${busy?'disabled':''}>3일 뒤 알림</button>`:''}</div>`;
    return `<div class="ws-dpad"><div class="ws-src">${workspaceShellGlyph('people')}${escape(wsSourceText(item))}</div><h2 class="ws-d-title" id="ws-detail-title" tabindex="-1">${escape(item.title)}</h2>${c.summary?`<p class="ws-d-lead">${escape(c.summary)}</p>`:''}${wsMeta([['고객',escape(c.customerName||'')],['대기 경과',wait?`<span class="ws-tag is-warn">${escape(wait)}</span>`:''],['기한',c.dueDate?`<span class="ws-mono">${escape(c.dueDate)}</span>`:'']])}${acts}</div>`;
  }
  if(item.kind==='tip'){
    const row=item.row,data=tipShares.data||{},link=typeof tipLink==='function';
    const draft=row.draft?.url&&link?tipLink(row.draft.url,'시안 보기'):'',source=link?tipLink(row.url,'게시물 열기'):'';
    let acts;
    // 고른 뒤: 되돌리기는 그 자리에 두고, 순서에 남은 일이 있으면 「다음 일」 한 번으로 넘어간다.
    const next=wsInboxItems(model).items.length?'<button type="button" class="ws-btn ws-btn-primary" data-action="ws-queue-next">다음 일</button>':'';
    if(row.pending)acts=`<div class="ws-sent" role="status"><span class="ws-tag">${escape(typeof tipChoiceLabel==='function'?tipChoiceLabel(row.pending.to):'')} 정했어요</span><p>${row.pending.claimed?'장부에 옮기는 중이에요.':'곧 장부에 옮겨요. 그 전에는 되돌릴 수 있어요.'}</p></div>${row.pending.claimed&&!next?'':`<div class="ws-acts">${row.pending.claimed?'':`<button type="button" class="ws-btn ws-btn-line" data-tip-action="undo" data-tip-row="${row.row}" ${tipShares.busy?.has(String(row.row))?'disabled':''}>되돌리기</button>`}${next}</div>`}`;
    else if(!data.canDecide)acts='<p class="ws-d-lead">이 계정은 장부를 올리는 자동화 계정이라 고를 수 없어요.</p>';
    else acts=`<div class="ws-acts"><button type="button" class="ws-btn ws-btn-decide" data-tip-action="decide" data-tip-to="적용 중" data-tip-row="${row.row}" ${tipShares.busy?.has(String(row.row))?'disabled':''}>적용해</button><button type="button" class="ws-btn ws-btn-line" data-tip-action="decide" data-tip-to="버림" data-tip-row="${row.row}" ${tipShares.busy?.has(String(row.row))?'disabled':''}>버림</button></div>`;
    return `<div class="ws-dpad"><div class="ws-src">${workspaceShellGlyph('tip')}공유한 게시물 · ${escape(row.target||'시안')}${item.time?` · ${escape(item.time)}`:''}</div><h2 class="ws-d-title" id="ws-detail-title" tabindex="-1">${escape(item.title)}</h2>${row.note?`<p class="ws-d-lead">${escape(row.note)}</p>`:''}${wsMeta([['받은 곳','텔레그램'],['시안',draft],['원본',source]])}${acts}</div>`;
  }
  if(item.kind==='client'){
    const data=item.data,note=workspaceInbox.noteFor===item.key;
    const actions=(data.actions||[]).filter(action=>['start','complete','accept','request_changes','reopen'].includes(action.action));
    const decide=new Set(['accept','complete']);
    const buttons=actions.map(action=>action.action==='request_changes'?`<button type="button" class="ws-btn ws-btn-line" data-action="ws-client-note" data-key="${escape(item.key)}" ${busy?'disabled':''}>${escape(action.label||'더 고치기')}</button>`:`<button type="button" class="ws-btn ${decide.has(action.action)?'ws-btn-decide':'ws-btn-line'}" data-action="ws-client-act" data-key="${escape(item.key)}" data-workflow="${escape(action.action)}" ${busy?'disabled':''}>${escape(action.label||action.action)}</button>`).join('');
    const open=data.href?`<button type="button" class="ws-btn ws-btn-text" data-action="ws-client-open" data-key="${escape(item.key)}">${escape(data.actionLabel||'고객 화면에서 열기')}${workspaceShellGlyph('chev')}</button>`:'';
    const form=note?`<div class="ws-fb"><label for="ws-client-note">무엇을 더 고칠지 적어 주세요</label><textarea id="ws-client-note" class="ws-ta" rows="4" maxlength="3000" placeholder="예: 두 번째 장면의 자막을 빼 주세요."></textarea><div class="ws-acts"><button type="button" class="ws-btn ws-btn-primary" data-action="ws-client-act" data-key="${escape(item.key)}" data-workflow="request_changes" ${busy?'disabled':''}>고칠 점 보내기</button><button type="button" class="ws-btn ws-btn-text" data-action="ws-client-note-cancel">그만두기</button></div></div>`:'';
    return `<div class="ws-dpad"><div class="ws-src">${workspaceCompanyMark('PULSE')}PULSE 영상 제작 · 고객 일${data.projectTitle?` · ${escape(data.projectTitle)}`:''}</div><h2 class="ws-d-title" id="ws-detail-title" tabindex="-1">${escape(item.title)}</h2>${data.text?`<p class="ws-d-lead">${escape(data.text)}</p>`:''}${wsMeta([['상태',escape(data.statusLabel||'')],['기한',data.dueDate?`<span class="ws-mono">${escape(data.dueDate)}</span>`:''],['내 몫',escape(data.group==='review'?'검토':'담당')]])}${form||`<div class="ws-acts">${buttons}${open}</div>`}</div>`;
  }
  if(item.kind==='chat'){
    const task=item.task,body=String(task.message?.body||'').slice(0,400);
    const {acts,hint}=wsChatActions(task,item.reasons),confirm=workspaceInbox.chatConfirm===item.key&&acts.some(act=>act.stage==='changes');
    const buttons=acts.map(act=>`<button type="button" class="ws-btn ${act.primary?'ws-btn-decide':'ws-btn-line'}" data-action="${act.stage==='changes'?'ws-chat-changes':'ws-chat-stage'}" data-key="${escape(item.key)}" data-stage="${act.stage}" ${busy?'disabled':''}>${escape(act.label)}</button>`).join('');
    const open=task.channelId?`<button type="button" class="ws-btn ${acts.length?'ws-btn-text':'ws-btn-primary'}" data-action="ws-chat-open" data-key="${escape(item.key)}">${workspaceShellGlyph('chat')}대화 열기</button>`:'';
    const ask=confirm?`<div class="ws-fb" role="group" aria-labelledby="ws-chat-changes-q"><p id="ws-chat-changes-q">수정 요청으로 바꾸고 대화에서 고칠 점을 남겨요.</p><div class="ws-acts"><button type="button" class="ws-btn ws-btn-primary" data-action="ws-chat-changes-confirm" data-key="${escape(item.key)}" ${busy?'disabled':''}>수정 요청하고 대화 열기</button><button type="button" class="ws-btn ws-btn-text" data-action="ws-chat-changes-cancel" data-key="${escape(item.key)}">그만두기</button></div></div>`:'';
    return `<div class="ws-dpad"><div class="ws-src">${workspaceShellGlyph('chat')}메신저 · 할 일</div><h2 class="ws-d-title" id="ws-detail-title" tabindex="-1">${escape(item.title)}</h2>${body?`<p class="ws-d-lead">${escape(body)}</p>`:''}${wsMeta([['맡긴 사람',escape(task.createdBy?.name||'')],['기한',task.dueDate?`<span class="ws-mono">${escape(task.dueDate)}</span>`:''],['단계',escape(WS_STAGE[task.stage]||'')]])}${ask||`<div class="ws-acts">${buttons}${open}</div>`}${hint?`<p class="ws-hint">${escape(hint)}</p>`:''}</div>`;
  }
  if(item.kind==='schedule'){
    const row=item.row,valid=typeof waParseWorkHref==='function'&&waParseWorkHref(row.href);
    return `<div class="ws-dpad"><div class="ws-src">${wsSourceLabel(item)}</div><h2 class="ws-d-title" id="ws-detail-title" tabindex="-1">${escape(item.title)}</h2>${wsMeta([['날짜',row.date?`<span class="ws-mono">${escape(row.date)}</span>`:'일정 미정']])}<div class="ws-acts">${valid?`<button type="button" class="ws-btn ws-btn-primary" data-action="wa-mine-open" data-company="${escape(row.company)}" data-work-id="${escape(row.id)}">열기</button>`:''}</div></div>`;
  }
  const review=item.review,thumb=review.thumb,plates=(review.plates||[]).map(plate=>`<span class="ws-plate"><span>${escape(typeof ssPfName==='function'?ssPfName(plate.platform):plate.platform)}</span> <span class="ws-mono">${escape(plate.handle||'')}</span></span>`).join('');
  const cover=thumb?.src?(thumb.kind==='video'?`<video class="ws-cover" src="${escape(thumb.src)}" preload="metadata" muted playsinline aria-label="${escape(item.title)} 표지 영상"></video>`:`<img class="ws-cover" src="${escape(thumb.src)}" alt="${escape(item.title)} 표지">`):'<span class="ws-cover is-empty" aria-hidden="true"></span>';
  return `<div class="ws-dpad ws-sns"><figure class="ws-cover-wrap">${cover}</figure><div class="ws-sns-info"><div class="ws-src">${item.room==='lab'?workspaceCompanyMark('LAB'):workspaceShellGlyph('sns')}SNS 검토 · AI가 확인 중</div><h2 class="ws-d-title" id="ws-detail-title" tabindex="-1">${escape(item.title)}</h2><p class="ws-d-lead">AI가 텔레그램 검토 링크로 확인하고 승인해요. 직접 승인하시려면 검토 링크에서 해 주세요.</p>${wsMeta([['나가는 때',`<span class="ws-mono">${escape(review.at||'')}</span>${item.late?' <span class="ws-tag is-warn">시각 지남</span>':''}`],['계정',plates]])}<div class="ws-acts"><a class="ws-btn ws-btn-line" href="/?tab=social&section=today" data-action="wa-open" data-tab="social" data-section="today">SNS 화면에서 보기</a></div></div></div>`;
}
function wsInboxHtml(){
  const model=workspaceTurnModel(),current=wsInboxCurrent(model);
  return `<section class="ws-inbox" id="ws-inbox" data-detail="${workspaceInbox.detail?'open':'closed'}" aria-labelledby="ws-inbox-title">
    <div class="ws-inbox-list"><header class="ws-lh" id="ws-inbox-head">${wsInboxHeadHtml(model)}</header><div class="ws-lbody" id="ws-inbox-body">${wsInboxBodyHtml(model,current)}</div></div>
    <div class="ws-inbox-detail" id="ws-inbox-detail" aria-label="고른 일"><div class="ws-dbar"><button type="button" class="ws-back" data-action="ws-inbox-back">${workspaceShellGlyph('left')}목록</button><span class="ws-crumb">${workspaceInbox.room?escape(WS_ROOMS.find(entry=>entry.id===workspaceInbox.room)?.name||''):'내 차례'}</span></div><div class="ws-dscroll" id="ws-inbox-detail-body">${wsDetailHtml(current,model)}</div></div>
  </section>`;
}
// 그리기 훅: 자료가 바뀌면(읽기 끝 · 시안 고름 · 일정 · SNS) 수와 사무실 · 받은편지함의 해당 칸만 바꾼다. 초점과 목록 스크롤은 지킨다.
// 오늘 1분 결재판은 방을 고르지 않았을 때만 무대 맨 위에 선다. 방 고르기는 다시 그리지 않고 칠하기만 하므로 여기서 자리를 넣고 뺀다.
function wsQuickDecisionsSlotSync(){
  if(typeof document.querySelector!=='function'||typeof document.getElementById!=='function')return;
  const stage=document.querySelector('#ws-office .wj-stage');if(!stage)return;
  const slot=document.getElementById('ws-quick-decisions'),show=typeof quickDecisionsHomeHtml==='function'&&!workspaceInbox.open&&!wsOfficeRoom();
  if(!show){slot?.remove?.();return;}
  if(slot)return;
  const html=quickDecisionsHomeHtml();if(html)stage.insertAdjacentHTML('afterbegin',html);
}
function workspaceTurnPaint(){
  if(typeof document==='undefined'||typeof document.querySelectorAll!=='function'||typeof state==='undefined'||!state.user)return;
  let model;try{model=workspaceTurnModel();}catch{return;}
  if(typeof wjTurnSeen==='function')wjTurnSeen(model);
  for(const badge of document.querySelectorAll('[data-ws-turn-count]')){badge.hidden=!model.total;badge.textContent=model.total>99?'99+':model.total?String(model.total):'';}
  for(const label of document.querySelectorAll('[data-ws-turn-sr]'))label.textContent=model.total?`, ${model.total}개`:'';
  const crmTotal=typeof crmNavBadgeCount==='function'?crmNavBadgeCount():0;
  for(const badge of document.querySelectorAll('[data-crm-nav-count]')){badge.hidden=!crmTotal;badge.textContent=crmTotal>99?'99+':crmTotal?String(crmTotal):'';}
  for(const label of document.querySelectorAll('[data-crm-nav-sr]'))label.textContent=crmTotal?`, 긴급 ${crmTotal}건`:'';
  if(state.tab!=='home')return;
  wsQuickDecisionsSlotSync();
  const active=document.activeElement,focusKey=active?.dataset?.key||'',focusAction=active?.dataset?.action||'',focusRoom=active?.dataset?.room,focusTip=active?.dataset?.tipAction||'';
  if(workspaceInbox.open)wsInboxPaint(model);
  else if(typeof wjOfficePaint==='function')wjOfficePaint(model);
  else{
    const set=(id,html)=>{const node=document.getElementById(id);if(!node||node.innerHTML===html)return;if(id==='ws-office-rest'&&wsOfficeRestProtected(node)){wsOfficeDeferRest();return;}node.innerHTML=html;};
    const turn=wsOfficeTurnHtml(model);
    set('ws-office-hello',wsHelloHtml(model));set('ws-office-lead',turn.lead);set('ws-office-rest',turn.rest);set('ws-office-extra',wsOfficeExtraHtml());set('ws-office-rooms',wsOfficeRoomsHtml(model));
  }
  // 적용해 · 버림을 누르면 그 자리에 되돌리기가, 되돌리면 적용해가 온다. 보내는 동안은 단추가 꺼져 있으니 제목에 잠시 두고,
  // 답이 오면 tipSharesMutate가 남긴 tipShares.focus(undo:행 · apply:행)를 받아 새 단추로 옮긴다.
  const tipWant=workspaceInbox.open&&typeof tipShares!=='undefined'&&/^(undo|apply):/.test(tipShares.focus||'')?tipShares.focus:'';
  const tipNext=tipWant?document.querySelector(`#ws-inbox-detail-body [data-tip-row="${wsCss(tipWant.split(':')[1])}"][data-tip-action="${tipWant.startsWith('undo:')?'undo':'decide'}"]`):null;
  if(tipNext&&!tipNext.disabled){tipShares.focus='';tipNext.focus({preventScroll:true});}
  else if(active&&!active.isConnected&&focusTip){
    const next=document.querySelector(`#ws-inbox-detail-body [data-tip-action="${focusTip==='undo'?'decide':'undo'}"]:not(:disabled)`)||document.getElementById('ws-detail-title');
    next?.focus?.({preventScroll:true});
  }else if(active&&!active.isConnected&&focusAction){
    const match=[...document.querySelectorAll('[data-action],[data-tip-action]')].find(node=>(node.dataset.action||'')===focusAction&&(node.dataset.key||'')===focusKey&&(focusRoom===undefined||node.dataset.room===focusRoom)&&(node.dataset.tipAction||'')===focusTip&&!node.disabled);
    match?.focus?.({preventScroll:true});
  }
}
function wsInboxPaint(model=workspaceTurnModel(),{focus=''}={}){
  const root=document.getElementById('ws-inbox');if(!root)return;
  const current=wsInboxCurrent(model);
  const body=document.getElementById('ws-inbox-body'),head=document.getElementById('ws-inbox-head'),detail=document.getElementById('ws-inbox-detail-body');
  const scroll=body?.scrollTop||0;
  const headHtml=wsInboxHeadHtml(model);if(head&&head.innerHTML!==headHtml)head.innerHTML=headHtml;
  const bodyHtml=wsInboxBodyHtml(model,current);if(body&&body.innerHTML!==bodyHtml){body.innerHTML=bodyHtml;body.scrollTop=scroll;}
  // 고칠 점을 적는 중이면 상세를 갈아 끼우지 않는다(적던 글이 사라지지 않게). 보냈거나 다른 일을 고르면 noteFor가 비어 다시 그린다.
  const editing=Boolean(workspaceInbox.noteFor)&&workspaceInbox.noteFor===current?.key&&Boolean(detail?.querySelector?.('textarea'));
  if(detail&&!editing){const html=wsDetailHtml(current,model);if(detail.innerHTML!==html)detail.innerHTML=html;}
  root.dataset.detail=workspaceInbox.detail?'open':'closed';
  if(focus==='detail')(document.getElementById('ws-client-note')||document.getElementById('ws-detail-title'))?.focus?.({preventScroll:true});
  if(focus==='row')document.querySelector(`#ws-inbox-body [data-key="${wsCss(workspaceInbox.sel)}"]`)?.focus?.({preventScroll:true});
}
// 받은편지함이 열려 있으면 그 상세를, 아니면 사무실 카드 묶음을 다시 그린다
function wsTurnRepaint(){if(workspaceInbox.open)wsInboxPaint();else workspaceTurnPaint();}
function wsFindItem(key){const model=workspaceTurnModel();return model.items.find(item=>item.key===key)||model.notes.find(item=>item.key===key)||null;}
// 처리가 실패하면 젤리 겉(workspace-jelly.js)에 누른 기록을 지우라고 알린다. 그 카드가 순서에서 빠져도 끝낸 카드로 세지 않는다(Fable F1)
// 「3일 뒤 알림」 · 완료가 성공하면 다시 묻기 전에 대기열에서 그 카드를 바로 뺀다(검수 GA10) — 재조회가 늦어도 처리한 카드가 남아 보이지 않게.
function wsCrmDropCard(item){const slot=workspaceTurn.crm,id=item?.crm?.id;if(!id||!Array.isArray(slot.data?.items))return;slot.data={...slot.data,items:slot.data.items.filter(row=>row?.id!==id)};if(typeof crmHubState!=='undefined'&&crmHubState.urgentLoaded)crmHubState.urgentCount=slot.data.items.length;wsTurnRepaint();}
function wsActForget(key){if(typeof wjActForget==='function')wjActForget(key);}
async function wsClientAct(target){
  const item=wsFindItem(target.dataset.key);if(!item||item.kind!=='client'||workspaceTurn.busy.has(item.key))return;
  const action=target.dataset.workflow,data=item.data;let note='';
  if(action==='request_changes'){const field=document.getElementById('ws-client-note');note=field?.value.trim()||'';if(!note){wsActForget(item.key);notify('무엇을 더 고칠지 적어 주세요.');field?.focus();return;}}
  workspaceTurn.busy.add(item.key);wsTurnRepaint();
  try{
    await api('/api/client-workflow',{projectId:data.projectId,messageId:data.messageId,revision:data.revision,action,...(note?{note}:{})});
    workspaceInbox.noteFor='';notify(['start','reopen'].includes(action)?'시작했어요. 이 일은 순서에 그대로 있어요.':'처리했어요. 다음 일로 넘어갈게요.');
  }catch(error){wsActForget(item.key);if(error?.code==='SESSION_CHANGED')return;notify(error.message||'처리하지 못했어요. 잠시 뒤 다시 해 주세요.');}
  finally{
    const slot=workspaceTurn.clients;workspaceTurn.busy.delete(item.key);slot.at=0;slot.request++;slot.loading=false;await wsLoadClients();
    // 끝난 일이 빠지면 다음 일이 열려 있다. 초점은 그 제목으로(눌렀던 단추는 새로 그려져 사라졌다).
    const active=document.activeElement;if(workspaceInbox.open&&(!active||!active.isConnected||active===document.body))document.getElementById('ws-detail-title')?.focus?.({preventScroll:true});
  }
}
// 순서 단추: 1순위부터 처리 · 줄의 일 열기 · 건너뛰기(이번 접속 동안 줄 끝으로) · 다음 일.
function wsQueueOpen(key=''){
  if(!openWorkspaceInbox('',{start:true,sel:key}))return;
  document.getElementById('ws-detail-title')?.focus?.({preventScroll:true});
}
function wsQueueSkip(key){
  if(!key)return;
  const skipped=(workspaceInbox.skipped||[]).filter(entry=>entry!==key);skipped.push(key);workspaceInbox.skipped=skipped;
  workspaceInbox.sel='';workspaceInbox.noteFor='';workspaceInbox.chatConfirm='';workspaceInbox.detail=true;
  wsInboxPaint(undefined,{focus:'detail'});
}
function wsQueueNext(){workspaceInbox.sel='';workspaceInbox.noteFor='';workspaceInbox.chatConfirm='';workspaceInbox.detail=true;wsInboxPaint(undefined,{focus:'detail'});}
// 메신저 할 일을 처리 화면 안에서(11-25 유호님 「응, 이어서 지어」). 메신저 할 일 창과 같은 규칙(messenger-task-model.js taskDetailActions)에서
// 단계만 바꾸는 동작(수락하기 · 시작하기 · 완료 · 수정 요청)을 그 자리에 둔다. 서버가 이 계정에 준 allowedStages만 쓰므로 담당 · 검토자 판정을 화면이 따로 하지 않는다.
// 검토 맡기기 · 다시 열기 · 검토자 다시 정하기는 결과물이나 사람을 골라야 해서 대화로 간다.
function wsChatActions(task,reasons=[]){
  if(!task||task.canManage===false)return {acts:[],hint:'이 계정으로는 상태를 바꿀 수 없어요. 대화에서 요청과 결과물을 볼 수 있어요.'};
  const allowed=new Set(task.allowedStages||[]),stage=task.stage||'requested',reviewer=Boolean(task.reviewerId||task.reviewer?.id);
  if(reasons.includes('recovery')||task.canReassignReviewer&&task.reviewerUnavailable&&stage!=='done')return {acts:[],hint:'새 검토자는 대화의 할 일에서 정해요.'};
  if(task.assigneeUnavailable||!task.assignee?.id||task.reviewerUnavailable&&stage!=='done')return {acts:[],hint:''};
  if(stage==='requested'&&allowed.has('accepted'))return {acts:[{stage:'accepted',label:'수락하기',primary:true}],hint:''};
  if(stage==='accepted'&&allowed.has('doing'))return {acts:[{stage:'doing',label:'시작하기',primary:true},...(allowed.has('done')?[{stage:'done',label:'완료'}]:[])],hint:''};
  if(['doing','changes'].includes(stage)){
    if(!reviewer&&allowed.has('done'))return {acts:[{stage:'done',label:'완료',primary:true}],hint:''};
    return {acts:[],hint:allowed.has('review')?'검토 맡기기는 올린 결과물을 골라야 해서 대화에서 해요.':''};
  }
  if(stage==='review'){const acts=[...(allowed.has('done')?[{stage:'done',label:'완료',primary:true}]:[]),...(allowed.has('changes')?[{stage:'changes',label:'수정 요청',primary:!allowed.has('done')}]:[])];return {acts,hint:''};}
  return {acts:[],hint:''};
}
const WS_CHAT_DONE={accepted:'수락했어요',doing:'시작했어요',done:'완료했어요',changes:'수정 요청으로 바꿨어요'};
// 메신저 쓰기는 회사 로그인과 같은 CSRF 값 · 같은 출처를 본다(회사 server.mjs authenticate → identity.csrfToken).
// api()를 거치지 않아 메신저 401이 회사 로그아웃으로 번지지 않는다. 끝나면 진행 중이던 읽기를 버리고 할 일을 새로 읽는다.
async function wsChatPatch(item,stage){
  const task=item.task,key=item.key;
  if(!WS_CHAT_DONE[stage]||workspaceTurn.busy.has(key)||!task?.messageId||!wsChatActions(task,item.reasons).acts.some(act=>act.stage===stage))return;
  const stamp=typeof companyAuthSnapshot==='function'?companyAuthSnapshot():{userId:state.user?.id};
  const current=()=>typeof companyAuthCurrent==='function'?companyAuthCurrent(stamp):state.user?.id===stamp.userId;
  // 시작할 때의 busy · 계정만 정리한다. 그사이 계정이 바뀌면 새 계정의 busy · 확인 창은 건드리지 않는다(검수 FA2).
  const busy=workspaceTurn.busy;busy.add(key);wsTurnRepaint();
  let done=false,message='';
  try{
    const response=await fetch(`/messenger/api/messages/${encodeURIComponent(task.messageId)}/task`,{method:'PATCH',credentials:'same-origin',headers:{'Content-Type':'application/json',Accept:'application/json',...(state.csrf?{'X-CSRF-Token':state.csrf}:{})},body:JSON.stringify({revision:task.revision,stage})});
    const body=await response.json().catch(()=>({}));
    if(!current())return;
    if(response.ok)done=true;
    else message=response.status===409?'그사이 다른 사람이 이 일을 바꿨어요. 새로 불러왔으니 다시 확인해 주세요.':response.status===401?'메신저 로그인이 끝났어요. 새로고침한 뒤 다시 해 주세요.':String(body.error||'바꾸지 못했어요. 잠시 뒤 다시 해 주세요.');
  }catch{if(!current())return;message='메신저에 닿지 못했어요. 잠시 뒤 다시 해 주세요.';}
  finally{
    busy.delete(key);
    // 바꾸지 못했으면 이 카드가 새로 읽은 목록에서 빠져도 끝낸 카드로 세지 않는다(Fable F1)
    if(!done)wsActForget(key);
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
    if(workspaceInbox.open&&(!active||!active.isConnected||active===document.body))(document.querySelector(`#ws-inbox-detail-body [data-key="${wsCss(key)}"][data-stage="${wsCss(stage)}"]:not(:disabled)`)||document.getElementById('ws-detail-title'))?.focus?.({preventScroll:true});
    return;
  }
  if(stage==='changes'){notify(`${WS_CHAT_DONE.changes}. 대화에서 고칠 점을 남겨 주세요.`);openWorkspaceDestination({type:'messenger',label:'대화',channelId:task.channelId,messageId:task.messageId});return;}
  const model=workspaceTurnModel(),stays=Boolean(wsFindItem(key)),left=wsInboxItems(model).items.length;
  notify(`${WS_CHAT_DONE[stage]}. ${model.groups.messenger==='failed'?'할 일 목록을 다시 불러오지 못했어요. 잠시 뒤 다시 확인해 주세요.':stays?'이 일은 순서에 그대로 있어요.':left?'다음 일로 넘어갈게요.':'남은 일이 없어요.'}`);
  const active=document.activeElement;if(workspaceInbox.open&&(!active||!active.isConnected||active===document.body))document.getElementById('ws-detail-title')?.focus?.({preventScroll:true});
}
function wsTurnRetry(group){
  if(group==='crm'){workspaceTurn.crm.at=0;void wsLoadCrmUrgent();}
  else if(group==='messenger'){workspaceTurn.messenger.at=0;void wsLoadMessenger();}
  else if(group==='clients'){workspaceTurn.clients.at=0;void wsLoadClients();}
  else if(group==='tips'&&typeof tipSharesLoad==='function')void tipSharesLoad({quiet:true});
  else if(group==='sns'&&typeof snsSimpleLoad==='function')void snsSimpleLoad();
  else if(group==='schedule'&&typeof waLoadMine==='function')void waLoadMine({force:true});
  workspaceTurnPaint();
}
document.addEventListener('click',event=>{
  const target=event.target.closest?.('[data-action^="ws-"]');if(!target||target.disabled||typeof state==='undefined'||!state.user)return;
  if(target.tagName==='A'&&(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey))return;
  const action=target.dataset.action;
  if(target.tagName==='A')event.preventDefault();
  if(action==='ws-inbox'){if(target.closest('#ws-tools-drawer')&&typeof setWorkspaceToolsOpen==='function')setWorkspaceToolsOpen(false,{restoreFocus:false});openWorkspaceInbox(target.dataset.room||'');return;}
  if(action==='ws-office'){closeWorkspaceInbox();return;}
  if(action==='ws-inbox-select'){workspaceInbox.sel=target.dataset.key||'';workspaceInbox.detail=true;workspaceInbox.noteFor='';workspaceInbox.chatConfirm='';wsInboxPaint(undefined,{focus:'detail'});return;}
  if(action==='ws-inbox-back'){workspaceInbox.detail=false;wsInboxPaint(undefined,{focus:'row'});return;}
  if(action==='ws-queue-start'||action==='ws-queue-open'){wsQueueOpen(action==='ws-queue-open'?target.dataset.key||'':'');return;}
  if(action==='ws-queue-skip'){wsQueueSkip(target.dataset.key||'');return;}
  if(action==='ws-queue-next'){wsQueueNext();return;}
  if(action==='ws-turn-retry'){wsTurnRetry(target.dataset.group);return;}
  if(action==='ws-chat-open'){const item=wsFindItem(target.dataset.key);if(item?.task)openWorkspaceDestination({type:'messenger',label:'대화',channelId:item.task.channelId,...(item.task.messageId?{messageId:item.task.messageId}:{})});return;}
  if(action==='ws-client-note'){workspaceInbox.noteFor=target.dataset.key||'';const detail=document.getElementById('ws-inbox-detail-body');if(detail)detail.innerHTML=wsDetailHtml(wsFindItem(workspaceInbox.noteFor),workspaceTurnModel());else workspaceTurnPaint();document.getElementById('ws-client-note')?.focus();return;}
  if(action==='ws-client-note-cancel'){const key=workspaceInbox.noteFor;workspaceInbox.noteFor='';const detail=document.getElementById('ws-inbox-detail-body');if(detail)detail.innerHTML=wsDetailHtml(wsInboxCurrent(workspaceTurnModel()),workspaceTurnModel());else workspaceTurnPaint();(document.querySelector(`[data-action="ws-client-note"][data-key="${wsCss(key)}"]`)||document.getElementById('ws-detail-title'))?.focus?.({preventScroll:true});return;}
  if(action==='ws-client-act'){void wsClientAct(target);return;}
  if(action==='ws-chat-stage'){const item=wsFindItem(target.dataset.key);if(item?.kind==='chat')void wsChatPatch(item,target.dataset.stage);return;}
  if(action==='ws-chat-changes'){workspaceInbox.chatConfirm=target.dataset.key||'';wsTurnRepaint();document.querySelector('[data-action="ws-chat-changes-confirm"]')?.focus?.({preventScroll:true});return;}
  if(action==='ws-chat-changes-cancel'){const key=workspaceInbox.chatConfirm;workspaceInbox.chatConfirm='';wsTurnRepaint();document.querySelector(`[data-action="ws-chat-changes"][data-key="${wsCss(key)}"]`)?.focus?.({preventScroll:true});return;}
  if(action==='ws-chat-changes-confirm'){const item=wsFindItem(target.dataset.key);if(item?.kind==='chat')void wsChatPatch(item,'changes');return;}
  if(action==='ws-crm-open'){const item=wsFindItem(target.dataset.key);if(!item?.crm?.href)return;if(typeof crmNavigateHref==='function')crmNavigateHref(item.crm.href);else location.assign(item.crm.href);return;}
  if(action==='ws-crm-copy'){const item=wsFindItem(target.dataset.key);const txt=item?.crm?.draftReply||'';if(!txt)return;const fallback=()=>{if(typeof modal==='function')modal('답장 초안','아래 글을 선택해 복사해 주세요.',`<label class="field">답장 초안<textarea rows="8" readonly>${escape(txt)}</textarea></label>`,true);else notify('복사하지 못했어요.');};if(navigator.clipboard&&typeof navigator.clipboard.writeText==='function'){void navigator.clipboard.writeText(txt).then(()=>notify('답장 초안을 복사했어요.'),fallback);}else{fallback();}return;}
  if(action==='ws-crm-snooze'){const item=wsFindItem(target.dataset.key);if(!item?.crm?.reminderId||workspaceTurn.busy.has(item.key))return;workspaceTurn.busy.add(item.key);wsTurnRepaint();void api('/api/crm/reminders/'+encodeURIComponent(item.crm.reminderId)+'/dismiss',{snoozeDays:3}).then(()=>{notify('3일 뒤에 다시 알려 드릴게요.');if(typeof crmHubState!=='undefined'){crmHubState.reminders=crmHubState.reminders.filter(r=>r.id!==item.crm.reminderId);crmHubState.remindersLoaded=false;}wsCrmDropCard(item);workspaceTurn.crm.at=0;return wsLoadCrmUrgent({force:true});},error=>{wsActForget(item.key);notify(error.message||'처리하지 못했어요.');}).finally(()=>{workspaceTurn.busy.delete(item.key);wsTurnRepaint();});return;}
  if(action==='ws-client-open'){const item=wsFindItem(target.dataset.key);if(!item?.data?.href)return;if(typeof openClientWorkflowLink==='function')void Promise.resolve(openClientWorkflowLink(item.data.href)).catch(error=>notify(error.message));else location.assign(item.data.href);}
});
// 다시 보일 때도 읽기를 시작한 뒤 한 번 그린다 — 초점이 먼저 와서 focus 처리기가 숨김 때문에 건너뛰었거나, 초점을 지닌 채 숨김만 풀린 때(검수 ws-turn-away-follow A1).
document.addEventListener('visibilitychange',()=>{if(typeof state!=='undefined'&&!document.hidden&&state.user){workspaceTurnEnsure();workspaceTurnPaint();}});
// PC 앱 창에 돌아오면 창 밖에서 쉰 읽기를 한다(60초 넘은 무리만). 이때 SYNK ID 다시 확인이 먼저 끝나고 읽는다(ensureNativeSynkCompanySession).
// 읽기를 시작한 뒤 한 번 다시 그려, 「이 창을 한 번 누르면 불러와요」가 첫 응답까지 남지 않게 한다(검수 ws-turn-away-20261130-2 Fable F3).
window.addEventListener('focus',()=>{if(typeof state!=='undefined'&&state.user&&!document.hidden){workspaceTurnEnsure();workspaceTurnPaint();}});
// 첫 화면: 받은편지함이 열려 있으면(?section=inbox) 받은편지함, 아니면 사무실.
function marinHomePage(){
  ensureMarinSession();ensureMarinNextSession();
  // SHIFT · PATH 내 일정은 첫 화면을 열 때 바로 읽는다(방 수와 받은편지함이 같은 자료를 쓴다).
  if(typeof waQueueMineLoad==='function'&&typeof waMineVisibleCompanies==='function'&&waMineVisibleCompanies().length)waQueueMineLoad();
  return typeof workspaceInbox!=='undefined'&&workspaceInbox.open?wsInboxHtml():wsOfficeHtml();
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
