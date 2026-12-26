'use strict';
// 워크플로우 계기판(2026-12-02): PC의 통합 계기판(tools/워크플로우계기판.js)이 올린 마스킹 스냅샷을 관리자 더보기 서랍에서 본다.
// 관리자만 쓰고 체험 화면에서는 숨는다. 자료는 /api/workflow-board 한 벌이고, PC가 「--동기화 --실행」으로 판을 통째로 올린다.
// 화면 문구에는 가운뎃점과 줄표를 쓰지 않는다. 스냅샷에서 온 글도 그리기 전에 쉼표로 바꾸고 모두 이스케이프한다.
// 웹에서는 탐색기 폴더를 열 수 없으므로 가린 경로를 보이고 복사 단추를 둔다. 막대는 CSP(style-src 'self') 때문에 SVG 속성으로 그린다.
const workflowBoard={userId:null,data:null,loading:false,queued:false,error:'',request:0,loadedAt:0,triedAt:0,badgeOrder:0,reveal:'',
  tab:'overview',search:'',beginner:true,stage:'all',actor:'all',status:'all',ghSub:'external',hfSub:'all',detail:null,focus:'',opener:''};
const WORKFLOW_BOARD_TABS=[['overview','한눈에 보기'],['workflows','전체 워크플로우'],['github','GitHub 자산'],['models','허깅페이스와 로컬 모델'],['guide','초보자와 1인 기업가 가이드']];
const WORKFLOW_BOARD_STATUS=[['all','모든 상태'],['live','가동 중과 확인 필요'],['attention','확인 필요만'],['paused','꺼짐만'],['one_off','1회성만']];
const WORKFLOW_BOARD_GITHUB=[['external','외부 오픈소스 도구',kind=>kind==='external-tool'],['comfy','ComfyUI 노드',kind=>kind==='comfy-node'],
  ['skills','외부 반입 스킬과 플러그인',kind=>kind==='external-skill'||kind==='plugin'],['own','내 저장소와 자작 스킬',kind=>kind==='own-repo'||kind==='own-skill']];
const WORKFLOW_BOARD_MODELS=[['all','전체',()=>true],['hf-model','모델 캐시',kind=>kind==='hf-model'],['hf-space','스페이스',kind=>kind==='hf-space'],
  ['lora-model','로컬 LoRA',kind=>kind==='lora-model'],['ollama','Ollama',kind=>kind==='ollama']];
const WORKFLOW_BOARD_STATUS_LABELS={active:'가동 중',running:'실행 중',attention:'확인 필요',paused:'꺼짐',one_off:'1회성 완료'};
const WORKFLOW_BOARD_STALE_MS=24*3600000;
const WORKFLOW_BOARD_REFRESH_MS=5*60000;
// 계기판을 보고 있는 동안 「몇 분 전」과 24시간 경고만 1분마다 다시 그린다. 서버는 다시 부르지 않는다.
const WORKFLOW_BOARD_CLOCK_MS=60000;
// 판 자료와 시차가 이보다 크면 동기화 시각 옆에 자료 기준 시각을 함께 적는다
const WORKFLOW_BOARD_BASIS_GAP_MS=10*60000;
let workflowBoardClock=null;

function workflowBoardIdentity(){
  const id=state.user?.id||null;
  if(workflowBoard.userId===id)return;
  workflowBoardClockStop();
  Object.assign(workflowBoard,{userId:id,data:null,loading:false,queued:false,error:'',request:workflowBoard.request+1,loadedAt:0,triedAt:0,badgeOrder:0,reveal:'',
    tab:'overview',search:'',beginner:true,stage:'all',actor:'all',status:'all',ghSub:'external',hfSub:'all',detail:null,focus:'',opener:''});
}
function workflowBoardAllowed(){return Boolean(state.user)&&isAdmin()&&!(typeof isDemoMode==='function'&&isDemoMode());}

// 작은 도우미
const wfbList=value=>Array.isArray(value)?value:[];
const wfbObj=value=>value&&typeof value==='object'&&!Array.isArray(value)?value:{};
function wfbText(value){return String(value??'').replace(/\s*[\u00b7\u2014]\s*/g,', ').replace(/^,\s*|,\s*$/g,'').trim();}
function wfbEsc(value){return escape(wfbText(value));}
// 복사할 경로는 화면 글처럼 가운뎃점을 쉼표로 바꾸지 않는다. 제어 문자와 방향 뒤집기 문자만 지운 가린 경로 그대로다.
const WFB_CONTROL=/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;
function wfbRawPath(value){return String(value??'').replace(WFB_CONTROL,'').trim();}
function wfbSafeUrl(value){try{const url=new URL(String(value||''));return ['http:','https:'].includes(url.protocol)&&url.hostname&&!url.username&&!url.password?url.href:'';}catch{return '';}}
function wfbLink(href,label,key){
  const url=wfbSafeUrl(href);
  return url?`<a class="wfb-btn" href="${escape(url)}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer" data-wfb-key="${escape(key)}">${escape(label)}${icon('external')}</a>`:'';
}
function wfbCount(value){const n=Number(value);return Number.isFinite(n)?n.toLocaleString('ko-KR'):'0';}
function wfbNumber(value){return value!==null&&value!==undefined&&value!==''&&Number.isFinite(Number(value))?Number(value):null;}
function wfbBytes(bytes){
  const n=Number(bytes);
  if(!Number.isFinite(n)||n<0)return '알 수 없음';
  if(n<1024)return `${n} B`;
  if(n<1024**2)return `${(n/1024).toFixed(1)} KB`;
  if(n<1024**3)return `${(n/1024**2).toFixed(1)} MB`;
  return `${(n/1024**3).toFixed(2)} GB`;
}
function wfbSize(item){const n=Number(item?.sizeBytes);return Number.isFinite(n)&&n>0?n:0;}
function wfbSizeLabel(item){return wfbSize(item)?wfbText(item.sizeLabel)||wfbBytes(wfbSize(item)):'';}
function wfbAgo(iso){
  const ms=Date.now()-Date.parse(iso||'');if(!Number.isFinite(ms))return '';
  const minutes=Math.max(0,Math.round(ms/60000));
  if(minutes<60)return `${minutes}분 전`;
  const hours=Math.round(minutes/60);
  return hours<48?`${hours}시간 전`:`${Math.round(hours/24)}일 전`;
}
function wfbWhen(iso){
  const ms=Date.parse(iso||'');if(!Number.isFinite(ms))return '';
  const d=new Date(ms+9*3600000),two=n=>String(n).padStart(2,'0');
  return `${d.getUTCMonth()+1}월 ${d.getUTCDate()}일 ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`;
}
function wfbSnap(){return workflowBoard.data?.hasSnapshot?wfbObj(workflowBoard.data.snapshot):{};}
// 판이 언제 기준인지. PC가 판을 만든 시각(generatedAt)과 서버에 올라온 시각(syncedAt) 중 더 이른 쪽이다.
// 오래된 판을 다시 보내 올라온 시각만 새로워져도 「몇 분 전」과 24시간 경고는 자료가 만들어진 때를 따른다.
function wfbBasisIso(){
  if(!workflowBoard.data?.hasSnapshot)return '';
  const times=[wfbSnap().generatedAt,workflowBoard.data.syncedAt].filter(iso=>typeof iso==='string'&&Number.isFinite(Date.parse(iso)));
  return times.sort((a,b)=>Date.parse(a)-Date.parse(b))[0]||'';
}
function wfbStale(){const ms=Date.parse(wfbBasisIso());return Number.isFinite(ms)&&Date.now()-ms>WORKFLOW_BOARD_STALE_MS;}
// 새로고침 전후가 같은 판인지 보는 표식. 서버가 주는 판 번호가 있으면 그것을, 없으면(예전 서버) 판 생성 시각을 쓴다.
function wfbBoardMark(data){
  const revision=data?.revision;
  if(revision!==undefined&&revision!==null&&revision!=='')return `revision:${revision}`;
  return `generated:${data?.snapshot?.generatedAt||''}`;
}
const wfbIndexed=list=>wfbList(list).map((item,index)=>({item:wfbObj(item),index}));
const wfbWorkflows=()=>wfbIndexed(wfbSnap().workflows);
const wfbGithub=()=>wfbIndexed(wfbSnap().github);
const wfbModels=()=>wfbIndexed(wfbSnap().huggingface);
// 알려진 다섯 상태 밖의 값(새 PC 도구가 보낸 상태, 빈 값)은 가동 중으로 숨기지 않고 확인 필요로 본다. 이름표도 확인 필요다.
function wfbStatusOf(item){return Object.hasOwn(WORKFLOW_BOARD_STATUS_LABELS,item?.status)?item.status:'attention';}
function wfbStatusBadge(item){
  const status=wfbStatusOf(item),known=status===item?.status,cls={active:'is-ok',running:'is-ok',attention:'is-warn',paused:'is-off',one_off:'is-muted'}[status];
  return `<span class="wfb-badge ${cls}">${wfbEsc(known&&item.statusLabel||WORKFLOW_BOARD_STATUS_LABELS[status])}</span>`;
}
// 원문과 화면 글(가운뎃점을 쉼표로 바꾼 글) 어느 쪽으로 찾아도 맞는다. 화면에 보이는 「월간 기획, 제작」으로 찾아도 나온다.
function wfbMatch(fields){
  const q=workflowBoard.search.trim().toLowerCase();
  if(!q)return true;
  return fields.some(field=>{const raw=String(field??'');return raw.toLowerCase().includes(q)||wfbText(raw).toLowerCase().includes(q);});
}
const wfbOwnKind=kind=>kind==='own-repo'||kind==='own-skill';

// 읽기
async function workflowBoardLoad({quiet=false}={}){
  workflowBoardIdentity();
  if(!workflowBoardAllowed())return;
  const request=++workflowBoard.request,user=workflowBoard.userId,order=typeof workspaceReadStamp==='function'?workspaceReadStamp():0;
  workflowBoard.loading=true;workflowBoard.triedAt=Date.now();if(!quiet)workflowBoard.error='';
  workflowBoardPaint();
  try{
    const data=await api('/api/workflow-board');
    if(request!==workflowBoard.request||user!==workflowBoard.userId)return;
    const before=wfbBoardMark(workflowBoard.data);
    workflowBoard.data=wfbObj(data);workflowBoard.loadedAt=Date.now();workflowBoard.badgeOrder=order;workflowBoard.error='';
    // 새 판이 오면(판 번호가 바뀌면, 같은 시각에 내용만 바뀐 판도) 열린 상세의 번호가 다른 줄을 가리킬 수 있으니 닫는다
    if(before!==wfbBoardMark(workflowBoard.data))workflowBoard.detail=null;
    workflowBoardFitFilters();
  }catch(error){
    if(request!==workflowBoard.request||user!==workflowBoard.userId)return;
    // 메뉴 표시를 맞추려고 조용히 읽다 실패하면 오류로 굳히지 않는다. 계기판을 보고 있을 때만 알린다.
    if(!quiet||workflowBoardViewActive())workflowBoard.error=error?.message||'계기판을 불러오지 못했어요.';
  }finally{
    if(request===workflowBoard.request){workflowBoard.loading=false;workflowBoardPaint();}
  }
}
// 탭에 들어올 때 부른다. 5분 안에 읽은 판이 있으면 다시 읽지 않는다.
function ensureWorkflowBoard(){
  workflowBoardIdentity();
  if(!workflowBoardAllowed())return;
  const fresh=workflowBoard.data&&Date.now()-workflowBoard.loadedAt<WORKFLOW_BOARD_REFRESH_MS;
  if(fresh||workflowBoard.loading||workflowBoard.queued)return;
  if(!workflowBoard.data&&workflowBoard.error)return;
  workflowBoard.queued=true;
  queueMicrotask(()=>{workflowBoard.queued=false;void workflowBoardLoad({quiet:Boolean(workflowBoard.data)});});
}

// 메뉴의 표시: 확인이 필요한 워크플로우 수, 없으면 하루 넘게 멈춘 동기화 표시, 둘 다 없으면 빈 글이다.
// 빈 글이면 더보기 서랍 줄은 다른 줄처럼 화살표를 달고(drawerButton의 badge||icon('right')), 왼쪽 메뉴 줄에는 아무것도 붙지 않는다.
// 계기판 탭을 아직 열지 않았어도 메뉴를 그리거나 서랍을 열 때 조용히 한 번 읽어 수를 맞춘다(수집 자료, 공유한 게시물 표시와 같은 결).
function workflowBoardBadge(){
  workflowBoardIdentity();
  // 메뉴는 탭을 옮길 때마다 다시 그려지므로, 여기서 1분 시계를 맞추면 다른 탭으로 옮기는 즉시 시계가 멈춘다
  workflowBoardClockSync();
  if(!workflowBoardAllowed())return '';
  workflowBoardBadgeEnsure();
  const inner=workflowBoardBadgeInner();
  return inner?wfbBadgeWrap(inner):'';
}
// 읽은 것도 시도한 것도 10분보다 오래됐을 때만 읽는다(처음에는 둘 다 0이라 바로 읽는다). 실패한 뒤에도 10분 뒤 다시 읽는다.
// 워크스페이스 요약이 관리자 수를 함께 가져오는 동안에는 탭을 열기 전에 277KB 전체 판을 따로 읽지 않는다.
function workflowBoardBadgeEnsure(){
  workflowBoardIdentity();
  if(!workflowBoardAllowed())return;
  if(state.tab!=='workflow-board'&&typeof workspaceAdminSummaryActive==='function'&&workspaceAdminSummaryActive('workflowBoard'))return;
  const old=Date.now()-Math.max(workflowBoard.loadedAt,workflowBoard.triedAt)>2*WORKFLOW_BOARD_REFRESH_MS;
  if(!old||workflowBoard.loading||workflowBoard.queued)return;
  workflowBoard.queued=true;
  queueMicrotask(()=>{workflowBoard.queued=false;void workflowBoardLoad({quiet:true});});
}
function workflowBoardDetailNewer(){
  return typeof workspaceDetailNewerThanSummary==='function'
    ?workspaceDetailNewerThanSummary(workflowBoard.data,workflowBoard.badgeOrder,workflowBoard.loadedAt)
    :workflowBoard.loadedAt>=(typeof workspaceAdminSummaryAt==='function'?workspaceAdminSummaryAt():0);
}
function workflowBoardAttentionCount(){
  workflowBoardIdentity();
  if(!workflowBoardAllowed())return 0;
  const summary=typeof workspaceAdminBadge==='function'?workspaceAdminBadge('workflowBoard'):null;
  if(workflowBoard.data&&workflowBoardDetailNewer())return wfbWorkflows().filter(({item})=>wfbStatusOf(item)==='attention').length;
  if(summary&&Number.isFinite(Number(summary.attention)))return Math.max(0,Number(summary.attention));
  return wfbWorkflows().filter(({item})=>wfbStatusOf(item)==='attention').length;
}
function workflowBoardStaleFlag(){
  workflowBoardIdentity();
  if(!workflowBoardAllowed())return false;
  const summary=typeof workspaceAdminBadge==='function'?workspaceAdminBadge('workflowBoard'):null;
  if(workflowBoard.data&&workflowBoardDetailNewer())return wfbStale();
  if(summary&&typeof summary.stale==='boolean')return summary.stale;
  return wfbStale();
}
function wfbBadgeWrap(inner){return `<span class="wfb-drawer-badge" data-wfb-badge>${inner}</span>`;}
function workflowBoardBadgeInner(){
  const attention=workflowBoardAttentionCount();
  if(attention)return `<b class="nav-badge"><span aria-hidden="true">${attention}</span><span class="wfb-sr">확인 필요 ${attention}건</span></b>`;
  if(workflowBoardStaleFlag())return `<b class="nav-badge wfb-nav-stale"><span aria-hidden="true">!</span><span class="wfb-sr">PC 동기화가 하루 넘게 멈춰 있어요</span></b>`;
  return '';
}
// 메뉴를 다시 그리지 않고 표시만 맞춘다. 표시가 새로 생기면 서랍 줄 끝의 화살표를 표시로 바꾸고, 표시가 사라지면 서랍 줄에 화살표를 돌려 둔다.
function workflowBoardPaintBadges({fromSummary=false}={}){
  const inner=workflowBoardAllowed()?workflowBoardBadgeInner():'';
  for(const host of document.querySelectorAll?.('.ws-side-link[data-tab="workflow-board"],.ws-tools-link[data-tab="workflow-board"]')||[]){
    const badge=host.querySelector?.('[data-wfb-badge]'),drawer=Boolean(host.classList?.contains('ws-tools-link'));
    if(inner&&badge){badge.innerHTML=inner;continue;}
    if(inner){
      if(drawer)for(const node of [...(host.children||[])])if(!node.classList?.contains('ws-tools-link-main'))node.remove?.();
      host.insertAdjacentHTML?.('beforeend',wfbBadgeWrap(inner));
    }else if(badge){
      badge.remove?.();
      if(drawer)host.insertAdjacentHTML?.('beforeend',icon('right'));
    }
  }
  if(!fromSummary&&typeof renderWorkspaceAdminBadges==='function')renderWorkspaceAdminBadges({summaryOnly:true});
}

// 머리와 탭
function workflowBoardStatus(){
  const data=workflowBoard.data;
  if(!data)return workflowBoard.loading?'<span class="wfb-fresh">불러오는 중이에요</span>':'';
  if(!data.hasSnapshot)return '<span class="wfb-fresh">아직 PC 동기화 전이에요</span>';
  const basis=wfbBasisIso(),synced=Number.isFinite(Date.parse(data.syncedAt||''))?data.syncedAt:basis,ago=wfbAgo(basis);
  // 생성 시각과 동기화 시각이 2분 이상 벌어지면 자료 기준 시각을 함께 적어 경과 시각 오해를 막는다.
  const gap=Date.parse(synced)-Date.parse(basis)>=2*60000;
  const when=gap?`${wfbWhen(synced)}, 자료는 ${wfbWhen(basis)} 기준`:wfbWhen(synced);
  return `<span class="wfb-fresh${wfbStale()?' is-stale':''}">마지막 PC 동기화 ${escape(when)}${ago?` (${escape(ago)})`:''}</span>`;
}
// 통합 운영 현황(ops-health) 안에서는 가이드 탭을 숨기므로 그리기와 키보드 이동 목록에서도 뺀다(검수 GC14).
function wfbHostHidesGuide(){return typeof state!=='undefined'&&state.tab==='ops-health';}
function wfbVisibleTabs(){return wfbHostHidesGuide()?WORKFLOW_BOARD_TABS.filter(([id])=>id!=='guide'):WORKFLOW_BOARD_TABS;}
function workflowBoardTabs(){
  return `<div class="wfb-track" role="tablist" aria-label="계기판 화면">${wfbVisibleTabs().map(([id,label])=>{
    const on=workflowBoard.tab===id;
    return `<button type="button" role="tab" class="wfb-tab" id="wfb-tab-${id}" aria-selected="${on}" aria-controls="wfb-panel" tabindex="${on?0:-1}" data-wfb-action="tab" data-wfb-tab="${id}" data-wfb-key="tab:${id}">${escape(label)}</button>`;
  }).join('')}</div>`;
}
function wfbSegment(name,items,current,action){
  return `<div class="wfb-track is-sub" role="group" aria-label="${escape(name)}">${items.map(([id,label,count])=>`<button type="button" class="wfb-tab" aria-pressed="${current===id}" data-wfb-action="${action}" data-wfb-value="${escape(id)}" data-wfb-key="${action}:${escape(id)}">${escape(label)}<span class="wfb-tab-count">${wfbCount(count)}</span></button>`).join('')}</div>`;
}

// 공통 조각
function wfbKpi(label,value,sub,tone=''){
  return `<div class="wfb-kpi${tone?' '+tone:''}"><span class="wfb-kpi-label">${escape(label)}</span><span class="wfb-kpi-value">${escape(value)}</span><span class="wfb-kpi-sub">${escape(sub)}</span></div>`;
}
// 끝이 각진 가로 막대. 막대 길이는 SVG 속성이라 CSP에 걸리지 않는다. 수는 글로 함께 적어 색만으로 읽게 하지 않는다.
function wfbBars(rows,name,{action='',field=''}={}){
  if(!rows.length)return '<p class="wfb-muted">보여 줄 항목이 없어요.</p>';
  const max=Math.max(1,...rows.map(row=>row.value));
  return `<ul class="wfb-bars" aria-label="${escape(name)}">${rows.map(row=>{
    const pct=row.value>0?Math.max(2,Math.round(row.value/max*100)):0;
    const inner=`<span class="wfb-bar-label">${wfbEsc(row.label)}</span><svg class="wfb-bar" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true" focusable="false"><rect class="wfb-bar-track" x="0" y="0" width="100" height="10"/><rect class="wfb-bar-fill" x="0" y="0" width="${pct}" height="10"/></svg><span class="wfb-bar-value">${escape(row.text)}</span>`;
    return action&&row.id?`<li><button type="button" class="wfb-bar-row" title="${escape(wfbText(row.label)+', '+row.text)}" data-wfb-action="${action}" data-wfb-field="${escape(field)}" data-wfb-value="${escape(row.id)}" data-wfb-key="${action}:${escape(field)}:${escape(row.id)}">${inner}</button></li>`
      :`<li class="wfb-bar-row" title="${escape(wfbText(row.label)+', '+row.text)}">${inner}</li>`;
  }).join('')}</ul>`;
}
function wfbSearchBox(placeholder){
  return `<label class="wfb-search"><span class="wfb-sr">항목 찾기</span><input type="search" data-wfb-search data-wfb-key="search" value="${escape(workflowBoard.search)}" placeholder="${escape(placeholder)}" maxlength="80" autocomplete="off" spellcheck="false"></label>`;
}
function wfbBeginnerToggle(){
  return `<button type="button" class="wfb-toggle" aria-pressed="${workflowBoard.beginner}" data-wfb-action="beginner" data-wfb-key="beginner"><span class="wfb-toggle-track" aria-hidden="true"><span class="wfb-toggle-knob"></span></span>초보자 설명</button>`;
}
function wfbCopyButton(text,key){
  const value=wfbRawPath(text);
  return value?`<button type="button" class="wfb-btn" data-wfb-action="copy" data-wfb-copy="${escape(value)}" data-wfb-key="${escape(key)}">${icon('copy')}경로 복사</button>`:'';
}
function wfbPath(text){
  const value=wfbText(text);
  return value?`<p class="wfb-path"><span class="wfb-path-k">PC 경로</span><span class="wfb-path-v" title="${escape(value)}">${escape(value)}</span></p>`:'';
}
function wfbOpenButton(kind,index,label='자세히 보기'){
  return `<button type="button" class="wfb-btn" data-wfb-action="open" data-wfb-kind="${kind}" data-wfb-index="${index}" data-wfb-key="open:${kind}:${index}">${escape(label)}</button>`;
}

// 1. 한눈에 보기
function wfbStageRows(){
  const workflows=wfbWorkflows(),stages=wfbList(wfbSnap().stages).map(wfbObj).filter(stage=>stage.id);
  const live=({item})=>['active','running'].includes(wfbStatusOf(item));
  const source=stages.length?stages.map(stage=>({id:String(stage.id),label:stage.order?`${stage.order}단계 ${wfbText(stage.name||stage.id)}`:stage.name||stage.id}))
    :[...new Map(workflows.map(({item})=>[String(item.stage||''),item.stageLabel||item.stage])).entries()].filter(([id])=>id).map(([id,label])=>({id,label}));
  return source.map(row=>{const mine=workflows.filter(({item})=>String(item.stage)===row.id);return {...row,value:mine.length,text:`가동 ${mine.filter(live).length} / 전체 ${mine.length}`};});
}
function wfbActorRows(){
  const workflows=wfbWorkflows(),actors=wfbList(wfbSnap().actors).map(wfbObj).filter(actor=>actor.id);
  const live=({item})=>['active','running'].includes(wfbStatusOf(item));
  const source=actors.length?actors.map(actor=>({id:String(actor.id),label:actor.name||actor.id}))
    :[...new Map(workflows.map(({item})=>[String(item.actor||''),item.actorLabel||item.actor])).entries()].filter(([id])=>id).map(([id,label])=>({id,label}));
  return source.map(row=>{const mine=workflows.filter(({item})=>String(item.actor)===row.id);return {...row,value:mine.length,text:`가동 ${mine.filter(live).length} / 전체 ${mine.length}`};})
    .filter(row=>row.value>0).sort((a,b)=>b.value-a.value);
}
function wfbRsiCard(){
  const rsi=wfbObj(wfbSnap().rsi),metrics=rsi.connected?wfbObj(rsi.metrics):{};
  if(!rsi.connected||!Object.keys(metrics).length){
    return `<section class="wfb-card" aria-labelledby="wfb-rsi-title"><div class="wfb-card-head"><h2 id="wfb-rsi-title">RSI 시스템 계기판</h2><span class="wfb-badge is-muted">스냅샷 대기</span></div><p class="wfb-muted">${wfbEsc(rsi.summaryText||'RSI 시스템 계기판이 첫 스냅샷을 저장하면 여기에 이어져요.')}</p></section>`;
  }
  const pct=value=>wfbNumber(value)===null?'집계 전':`${wfbNumber(value)}%`;
  const bloated=wfbList(metrics.bloatedDocs).length,redesign=wfbList(metrics.redesignCandidates);
  const candidates=(wfbNumber(metrics.autoFixCandidates)||0)+redesign.length;
  const cells=[['기준일',wfbText(rsi.snapshotDate)||'알 수 없음'],['첫 통과율',pct(metrics.firstPassRate)],['취향 적중률',pct(metrics.tasteHitRate)],['비만 지침 문서',`${bloated}개`],['개선 후보',`${candidates}건`]];
  const names=redesign.map(entry=>typeof entry==='string'?entry:wfbObj(entry).name||wfbObj(entry).title||'').map(wfbText).filter(Boolean).slice(0,3);
  return `<section class="wfb-card" aria-labelledby="wfb-rsi-title">
    <div class="wfb-card-head"><h2 id="wfb-rsi-title">RSI 시스템 계기판</h2><span class="wfb-badge is-ok">스냅샷 연결됨</span></div>
    <dl class="wfb-rsi">${cells.map(([label,value])=>`<div><dt>${escape(label)}</dt><dd>${escape(value)}</dd></div>`).join('')}</dl>
    ${names.length?`<p class="wfb-rsi-note"><b>다시 설계할 후보</b> ${names.map(name=>escape(name)).join(', ')}</p>`:''}
  </section>`;
}
function wfbOverview(){
  const snap=wfbSnap(),summary=wfbObj(snap.summary),workflows=wfbWorkflows(),github=wfbGithub(),models=wfbModels();
  const count=status=>workflows.filter(({item})=>wfbStatusOf(item)===status).length;
  const total=wfbNumber(summary.totalWorkflows)??workflows.length;
  const active=count('active')+count('running'),attention=count('attention'),paused=count('paused'),oneOff=count('one_off');
  const own=github.filter(({item})=>wfbOwnKind(item.kind)),external=github.filter(({item})=>!wfbOwnKind(item.kind));
  const externalBytes=external.reduce((sum,{item})=>sum+wfbSize(item),0);
  const hfBytes=wfbNumber(summary.hfTotalBytes)??models.reduce((sum,{item})=>sum+wfbSize(item),0);
  const kind=name=>models.filter(({item})=>item.kind===name).length;
  const attentionList=workflows.filter(({item})=>wfbStatusOf(item)==='attention').slice(0,6);
  return `<div class="wfb-kpis">
      ${wfbKpi('전체 워크플로우',`${wfbCount(total)}개`,`가동 ${wfbCount(active)}개, 꺼짐 ${wfbCount(paused)}개, 1회성 ${wfbCount(oneOff)}개`)}
      ${wfbKpi('주의 필요',`${wfbCount(attention)}건`,attention?'실패했거나 멈춘 예약을 확인해 주세요':'지금 멈춘 예약이 없어요',attention?'is-warn':'')}
      ${wfbKpi('GitHub 외부와 자체',`${wfbCount(external.length)} / ${wfbCount(own.length)}`,`외부 도구 ${wfbBytes(externalBytes)}, 내 저장소와 자작 스킬 ${wfbCount(own.length)}개`)}
      ${wfbKpi('허깅페이스 총 용량',wfbBytes(hfBytes),`모델 ${kind('hf-model')}, 스페이스 ${kind('hf-space')}, 로컬 ${kind('lora-model')}, Ollama ${kind('ollama')}`)}
    </div>
    ${wfbRsiCard()}
    <div class="wfb-two">
      <section class="wfb-card" aria-labelledby="wfb-stage-title"><div class="wfb-card-head"><h2 id="wfb-stage-title">단계별 분포</h2></div><p class="wfb-muted">줄을 누르면 그 단계 워크플로우만 봐요.</p>${wfbBars(wfbStageRows(),'단계별 워크플로우 수',{action:'jump',field:'stage'})}</section>
      <section class="wfb-card" aria-labelledby="wfb-actor-title"><div class="wfb-card-head"><h2 id="wfb-actor-title">주체별 분포</h2></div><p class="wfb-muted">줄을 누르면 그 주체가 맡은 일만 봐요.</p>${wfbBars(wfbActorRows(),'주체별 워크플로우 수',{action:'jump',field:'actor'})}</section>
    </div>
    <section class="wfb-card" aria-labelledby="wfb-attention-title"><div class="wfb-card-head"><h2 id="wfb-attention-title">지금 확인할 워크플로우</h2>${attention?`<span class="wfb-badge is-warn">${wfbCount(attention)}건</span>`:''}</div>
      ${attentionList.length?`<ul class="wfb-rows">${attentionList.map(wfbWorkflowRow).join('')}</ul>`:'<p class="wfb-muted">오류로 멈춘 워크플로우가 없어요.</p>'}
    </section>`;
}

// 2. 전체 워크플로우
function wfbOptions(rows,current,allLabel){
  return `<option value="all" ${current==='all'?'selected':''}>${escape(allLabel)}</option>${rows.map(row=>`<option value="${escape(row.id)}" ${current===row.id?'selected':''}>${wfbEsc(row.label)} (${row.value})</option>`).join('')}`;
}
// 새 판에 없는 단계, 주체, 상태를 고른 채로 남으면 거름 칸은 「모든 단계」로 보이는데 목록은 텅 빈다. 그럴 때는 전체로 되돌린다.
function workflowBoardFitFilters(){
  if(workflowBoard.stage!=='all'&&!wfbStageRows().some(row=>row.id===workflowBoard.stage))workflowBoard.stage='all';
  if(workflowBoard.actor!=='all'&&!wfbActorRows().some(row=>row.id===workflowBoard.actor))workflowBoard.actor='all';
  if(!WORKFLOW_BOARD_STATUS.some(([id])=>id===workflowBoard.status))workflowBoard.status='all';
}
function wfbFilteredWorkflows(){
  workflowBoardFitFilters();
  return wfbWorkflows().filter(({item})=>{
    const status=wfbStatusOf(item);
    if(workflowBoard.stage!=='all'&&String(item.stage)!==workflowBoard.stage)return false;
    if(workflowBoard.actor!=='all'&&String(item.actor)!==workflowBoard.actor)return false;
    if(workflowBoard.status==='live'&&!['active','running','attention'].includes(status))return false;
    if(!['all','live'].includes(workflowBoard.status)&&status!==workflowBoard.status)return false;
    return wfbMatch([item.name,item.actorLabel,item.stageLabel,item.shortRole,item.description,item.model,item.schedule,item.codePath,item.sourceTag]);
  });
}
function wfbWorkflowRow({item,index}){
  return `<li><button type="button" class="wfb-row" data-wfb-action="open" data-wfb-kind="workflow" data-wfb-index="${index}" data-wfb-key="open:workflow:${index}">
    <span class="wfb-row-main"><span class="wfb-row-title">${wfbEsc(item.name||'이름 없는 워크플로우')}</span>${workflowBoard.beginner&&item.shortRole?`<span class="wfb-row-role">${wfbEsc(item.shortRole)}</span>`:''}</span>
    <span class="wfb-row-meta">${item.actorLabel?`<span class="wfb-chip">${wfbEsc(item.actorLabel)}</span>`:''}${item.stageLabel?`<span class="wfb-chip">${wfbEsc(item.stageLabel)}</span>`:''}${item.schedule?`<span class="wfb-row-sched">${wfbEsc(item.schedule)}</span>`:''}</span>
    ${wfbStatusBadge(item)}
  </button></li>`;
}
function wfbWorkflowResults(){
  const all=wfbWorkflows(),rows=wfbFilteredWorkflows();
  const count=`<p class="wfb-count" role="status">${wfbCount(rows.length)}건 보는 중 (전체 ${wfbCount(all.length)}건)</p>`;
  return count+(rows.length?`<ul class="wfb-rows">${rows.map(wfbWorkflowRow).join('')}</ul>`:'<p class="wfb-empty">조건에 맞는 워크플로우가 없어요. 찾는 말을 지우거나 거름을 넓혀 보세요.</p>');
}
function wfbWorkflowsTab(){
  workflowBoardFitFilters();
  const stageRows=wfbStageRows(),actorRows=wfbActorRows();
  return `<section class="wfb-card" aria-label="전체 워크플로우">
    <div class="wfb-toolbar">
      ${wfbSearchBox('이름, 역할, 모델, 위치로 찾기')}
      <div class="wfb-filters">
        <label class="wfb-select"><span class="wfb-sr">단계</span><select data-wfb-filter="stage" data-wfb-key="filter:stage">${wfbOptions(stageRows,workflowBoard.stage,'모든 단계')}</select></label>
        <label class="wfb-select"><span class="wfb-sr">주체</span><select data-wfb-filter="actor" data-wfb-key="filter:actor">${wfbOptions(actorRows,workflowBoard.actor,'모든 주체')}</select></label>
        <label class="wfb-select"><span class="wfb-sr">상태</span><select data-wfb-filter="status" data-wfb-key="filter:status">${WORKFLOW_BOARD_STATUS.map(([id,label])=>`<option value="${id}" ${workflowBoard.status===id?'selected':''}>${escape(label)}</option>`).join('')}</select></label>
        ${wfbBeginnerToggle()}
      </div>
    </div>
    <div data-wfb-results>${wfbWorkflowResults()}</div>
  </section>`;
}

// 3. GitHub 자산
function wfbGithubSub(){return WORKFLOW_BOARD_GITHUB.find(([id])=>id===workflowBoard.ghSub)||WORKFLOW_BOARD_GITHUB[0];}
function wfbAssetCard({item,index},kind){
  const size=wfbSizeLabel(item),used=item.usedInWorkflow===true;
  const tone=item.isOwnSpace?'is-own':used?'is-ok':'is-muted';
  const note=kind==='models'&&['hf-model','hf-space'].includes(item.kind)&&size?'<span class="wfb-size-note">blobs 기준 실용량</span>':'';
  const meta=[kind==='models'?item.task:item.category,item.kindLabel,item.updatedAt?`갱신 ${wfbText(item.updatedAt)}`:''].map(wfbText).filter(Boolean);
  const detailKind=kind==='models'?'model':'github';
  return `<article class="wfb-asset" aria-labelledby="wfb-asset-${detailKind}-${index}">
    <div class="wfb-asset-head">
      <div class="wfb-asset-copy">${item.usageLabel?`<span class="wfb-badge ${tone}">${wfbEsc(item.usageLabel)}</span>`:''}<h3 class="wfb-asset-name" id="wfb-asset-${detailKind}-${index}">${wfbEsc(item.name||'이름 없는 자산')}</h3></div>
      ${size?`<span class="wfb-size"><b>${escape(size)}</b>${note}</span>`:''}
    </div>
    ${workflowBoard.beginner&&item.shortRole?`<p class="wfb-asset-role">${wfbEsc(item.shortRole)}</p>`:''}
    ${meta.length?`<p class="wfb-asset-meta">${meta.map(value=>escape(value)).join(', ')}</p>`:''}
    ${wfbPath(item.localPathDisplay)}
    <div class="wfb-actions">${wfbOpenButton(detailKind,index)}${wfbLink(item.sourceUrl||item.url||item.repoUrl||item.homepage,kind==='models'?'원본 페이지':'GitHub 열기',`link:${detailKind}:${index}`)}${wfbCopyButton(item.localPathDisplay,`copy:${detailKind}:${index}`)}</div>
  </article>`;
}
function wfbGithubResults(){
  const [,,test]=wfbGithubSub();
  const rows=wfbGithub().filter(({item})=>test(String(item.kind||''))&&wfbMatch([item.name,item.category,item.shortRole,item.sourceDisplay,item.localPathDisplay,item.kindLabel]))
    .sort((a,b)=>wfbSize(b.item)-wfbSize(a.item)||String(a.item.name||'').localeCompare(String(b.item.name||''),'ko'));
  const count=`<p class="wfb-count" role="status">${wfbCount(rows.length)}개, 용량이 큰 순서</p>`;
  return count+(rows.length?`<div class="wfb-assets">${rows.map(row=>wfbAssetCard(row,'github')).join('')}</div>`:'<p class="wfb-empty">이 구분에 보여 줄 GitHub 자산이 없어요.</p>');
}
function wfbGithubTab(){
  const all=wfbGithub(),items=WORKFLOW_BOARD_GITHUB.map(([id,label,test])=>[id,label,all.filter(({item})=>test(String(item.kind||''))).length]);
  return `<section class="wfb-card" aria-label="GitHub 자산">
    <p class="wfb-muted">밖에서 받아 온 도구와 내 저장소를 나눠 봐요. 웹에서는 폴더 대신 가린 경로를 복사할 수 있어요.</p>
    ${wfbSegment('GitHub 자산 구분',items,workflowBoard.ghSub,'gh-sub')}
    <div class="wfb-toolbar">${wfbSearchBox('이름, 분류, 저장소로 찾기')}<div class="wfb-filters">${wfbBeginnerToggle()}</div></div>
    <div data-wfb-results>${wfbGithubResults()}</div>
  </section>`;
}

// 4. 허깅페이스와 로컬 모델
function wfbModelSub(){return WORKFLOW_BOARD_MODELS.find(([id])=>id===workflowBoard.hfSub)||WORKFLOW_BOARD_MODELS[0];}
function wfbTaskRows(){
  const totals=new Map();
  for(const {item} of wfbModels()){const task=wfbText(item.task)||'기타';totals.set(task,(totals.get(task)||0)+wfbSize(item));}
  return [...totals.entries()].filter(([,bytes])=>bytes>0).sort((a,b)=>b[1]-a[1]).slice(0,10).map(([task,bytes])=>({label:task,value:bytes,text:wfbBytes(bytes)}));
}
function wfbModelResults(){
  const [,,test]=wfbModelSub();
  const rows=wfbModels().filter(({item})=>test(String(item.kind||''))&&wfbMatch([item.name,item.task,item.shortRole,item.kindLabel,item.localPathDisplay]))
    .sort((a,b)=>wfbSize(b.item)-wfbSize(a.item)||String(a.item.name||'').localeCompare(String(b.item.name||''),'ko'));
  const count=`<p class="wfb-count" role="status">${wfbCount(rows.length)}개, 용량이 큰 순서</p>`;
  return count+(rows.length?`<div class="wfb-assets">${rows.map(row=>wfbAssetCard(row,'models')).join('')}</div>`:'<p class="wfb-empty">이 구분에 보여 줄 모델이 없어요.</p>');
}
function wfbModelsTab(){
  const all=wfbModels(),items=WORKFLOW_BOARD_MODELS.map(([id,label,test])=>[id,label,all.filter(({item})=>test(String(item.kind||''))).length]);
  const total=all.reduce((sum,{item})=>sum+wfbSize(item),0);
  return `<section class="wfb-card" aria-labelledby="wfb-task-title">
      <div class="wfb-card-head"><h2 id="wfb-task-title">어떤 기능의 모델이 용량을 가장 많이 쓰나요</h2><span class="wfb-size"><b>${escape(wfbBytes(total))}</b></span></div>
      <p class="wfb-muted">허깅페이스 캐시는 snapshots 링크를 빼고 blobs 폴더의 실제 용량만 더했어요.</p>
      ${wfbBars(wfbTaskRows(),'기능별 모델 용량')}
    </section>
    <section class="wfb-card" aria-label="모델 목록">
      ${wfbSegment('모델 구분',items,workflowBoard.hfSub,'hf-sub')}
      <div class="wfb-toolbar">${wfbSearchBox('이름, 기능, 경로로 찾기')}<div class="wfb-filters">${wfbBeginnerToggle()}</div></div>
      <div data-wfb-results>${wfbModelResults()}</div>
    </section>`;
}

// 5. 초보자와 1인 기업가 가이드
function wfbGuideTab(){
  const guide=wfbObj(wfbSnap().guide);
  const steps=wfbList(guide.steps).map(wfbObj).filter(step=>step.title||step.body);
  const stages=wfbList(guide.stages).map(wfbObj).filter(stage=>stage.name);
  const roles=wfbList(guide.roles).map(wfbObj).filter(role=>role.name);
  if(!steps.length&&!stages.length&&!roles.length)return '<section class="wfb-card"><p class="wfb-state-title">가이드가 아직 없어요.</p><p class="wfb-muted">PC가 다음 동기화 때 가이드를 함께 올리면 여기에 보여요.</p></section>';
  const intro=guide.title||guide.intro?`<div class="wfb-card-head"><h2>${wfbEsc(guide.title||'혼자서도 팀처럼 일하는 자동화 순서')}</h2></div>${guide.intro?`<p class="wfb-muted">${wfbEsc(guide.intro)}</p>`:''}`:'';
  return `<section class="wfb-card" aria-label="자동화 순서">${intro}
      ${steps.length?`<ol class="wfb-guide">${steps.map((step,i)=>`<li class="wfb-guide-card"><span class="wfb-guide-num">${wfbEsc(step.label||`${i+1}단계`)}</span><h3>${wfbEsc(step.title)}</h3><p>${wfbEsc(step.body)}</p></li>`).join('')}</ol>`:''}
    </section>
    ${stages.length?`<section class="wfb-card" aria-labelledby="wfb-guide-stage"><div class="wfb-card-head"><h2 id="wfb-guide-stage">단계마다 왜 필요한가요</h2></div><ul class="wfb-guide-list">${stages.map(stage=>`<li><b>${wfbEsc(stage.order?`${stage.order}단계 ${stage.name}`:stage.name)}</b>${stage.role?`<p>${wfbEsc(stage.role)}</p>`:''}${stage.tip?`<p class="wfb-tip">${wfbEsc(stage.tip)}</p>`:''}</li>`).join('')}</ul></section>`:''}
    ${roles.length?`<section class="wfb-card" aria-labelledby="wfb-guide-role"><div class="wfb-card-head"><h2 id="wfb-guide-role">AI 주체별 역할 나누기</h2></div><ul class="wfb-guide-list">${roles.map(role=>`<li><b>${wfbEsc(role.name)}</b>${role.mission?`<span class="wfb-chip">${wfbEsc(role.mission)}</span>`:''}${role.why?`<p>${wfbEsc(role.why)}</p>`:''}${role.tip?`<p class="wfb-tip">${wfbEsc(role.tip)}</p>`:''}</li>`).join('')}</ul></section>`:''}`;
}

// 상세 보기 서랍
function wfbDetailItem(){
  const detail=workflowBoard.detail;
  if(!detail||!workflowBoard.data?.hasSnapshot)return null;
  const list=detail.kind==='workflow'?wfbSnap().workflows:detail.kind==='github'?wfbSnap().github:detail.kind==='model'?wfbSnap().huggingface:null;
  const item=wfbList(list)[detail.index];
  return item&&typeof item==='object'?wfbObj(item):null;
}
// 명령줄이나 경로는 고정폭 글꼴로 그려 -- 같은 글이 붙어 줄표처럼 보이지 않게 한다
const wfbLooksLikeCommand=text=>/[\\/]/.test(String(text||''))&&/(?:^|\s)--?[A-Za-z]/.test(String(text||''));
function wfbBox(title,text,{mono=false}={}){return text?`<div class="wfb-box"><h3>${escape(title)}</h3><p${mono?' class="is-mono"':''}>${wfbEsc(text)}</p></div>`:'';}
function wfbKv(rows){
  const kept=rows.filter(([,value])=>value);
  return kept.length?`<dl class="wfb-kv">${kept.map(([label,value,html,mono])=>`<div><dt>${escape(label)}</dt><dd${mono?' class="is-mono"':''}>${html?value:wfbEsc(value)}</dd></div>`).join('')}</dl>`:'';
}
function workflowBoardDetail(){
  const item=wfbDetailItem();
  if(!item)return '';
  const {kind,index}=workflowBoard.detail;
  let eyebrow='',body='',actions='';
  if(kind==='workflow'){
    eyebrow=[item.actorLabel,item.stageLabel].map(wfbText).filter(Boolean).join(', ');
    body=wfbBox('무슨 역할을 하나요',item.shortRole||item.description)+wfbBox('왜 필요한가요',item.whyNeeded)+wfbBox('초보자와 1인 기업가 활용 팁',item.founderTip)
      +wfbKv([['담당 주체',item.actorLabel],['단계',item.stageLabel],['상태',wfbStatusBadge(item),true],['실행 주기',item.schedule],['사용 모델',item.model],['최근 실행',item.lastRun?`${wfbText(item.lastRun)}${item.lastResult?` (${wfbText(item.lastResult)})`:''}`:''],['출처',item.sourceTag],['위치',item.codePath,false,true]])
      +(item.description&&item.description!==item.shortRole?wfbBox('세부 동작',item.description,{mono:wfbLooksLikeCommand(item.description)}):'');
    actions=wfbCopyButton(item.codePath,'copy:detail');
  }else{
    eyebrow=[item.kindLabel,kind==='model'?item.task:item.category].map(wfbText).filter(Boolean).join(', ');
    const size=wfbSizeLabel(item);
    body=wfbBox('무슨 역할을 하나요',item.shortRole)+wfbBox('1인 기업가 실전 팁',item.beginnerTip)
      +wfbKv([['분류',kind==='model'?item.task:item.category],['연결 상태',item.usageLabel],['용량',size?`${size}${kind==='model'&&['hf-model','hf-space'].includes(item.kind)?' (blobs 기준 실용량)':''}`:''],['최근 갱신',item.updatedAt],['참고',item.licenseNote],['원본',item.sourceDisplay]])
      +wfbPath(item.localPathDisplay);
    actions=wfbLink(item.sourceUrl||item.url||item.repoUrl||item.homepage,'원본 페이지 열기','link:detail')+wfbCopyButton(item.localPathDisplay,'copy:detail');
  }
  return `<div class="wfb-scrim" data-wfb-action="close" aria-hidden="true"></div>
  <aside class="wfb-sheet" role="dialog" aria-modal="true" aria-labelledby="wfb-detail-title" data-wfb-sheet="${escape(kind)}:${index}">
    <header class="wfb-sheet-head"><div class="wfb-sheet-copy">${eyebrow?`<p class="wfb-eyebrow">${escape(eyebrow)}</p>`:''}<h2 id="wfb-detail-title">${wfbEsc(item.name||'이름 없는 항목')}</h2></div>
      <button type="button" class="wfb-close" data-wfb-action="close" data-wfb-key="close" aria-label="상세 닫기">${icon('close')}</button></header>
    <div class="wfb-sheet-body">${body}${actions?`<div class="wfb-actions">${actions}</div>`:''}</div>
  </aside>`;
}

// 본문
function wfbStaleNote(){return `<b>PC 동기화가 24시간 넘게 멈춰 있어요.</b> 아래 내용은 ${escape(wfbAgo(wfbBasisIso()))} 기준이라 지금과 다를 수 있어요.`;}
function workflowBoardBody(){
  const data=workflowBoard.data;
  if(!data){
    if(workflowBoard.error)return `<div class="wfb-state is-error" role="alert"><p>${escape(workflowBoard.error)}</p><button type="button" class="wfb-btn" data-wfb-action="refresh" data-wfb-key="retry">다시 불러오기</button></div>`;
    return '<div class="wfb-state" role="status"><p>계기판을 불러오고 있어요.</p></div>';
  }
  const error=workflowBoard.error?`<div class="wfb-inline-error" role="alert">${escape(workflowBoard.error)}</div>`:'';
  if(!data.hasSnapshot){
    return `${error}<div class="wfb-state wfb-empty-state"><p class="wfb-state-title">아직 PC에서 올린 계기판이 없어요.</p><p>PC가 계기판 스냅샷을 처음 올리면 여기서 웹과 휴대폰으로 언제든 볼 수 있어요.</p><p>올릴 때 내 PC 폴더 경로와 계정 정보는 가려서 보내요.</p></div>`;
  }
  const stale=wfbStale()?`<p class="wfb-stale" role="status">${wfbStaleNote()}</p>`:'';
  if(!wfbVisibleTabs().some(([id])=>id===workflowBoard.tab))workflowBoard.tab='overview';
  const panel={overview:wfbOverview,workflows:wfbWorkflowsTab,github:wfbGithubTab,models:wfbModelsTab,guide:wfbGuideTab}[workflowBoard.tab]||wfbOverview;
  return `${error}${stale}<div class="wfb-panel" id="wfb-panel" role="tabpanel" aria-labelledby="wfb-tab-${escape(workflowBoard.tab)}">${panel()}</div>`;
}

// 1분 시계. 계기판 탭이 보이는 동안만 돈다. 다른 탭으로 옮기거나, 로그아웃하거나, 창이 숨으면 멈춘다.
function workflowBoardClockWanted(){
  return workflowBoardAllowed()&&workflowBoardViewActive()&&!(typeof document!=='undefined'&&document.hidden);
}
function workflowBoardClockStop(){
  if(workflowBoardClock===null)return;
  if(typeof clearInterval==='function')clearInterval(workflowBoardClock);
  workflowBoardClock=null;
}
function workflowBoardClockSync(){
  if(!workflowBoardClockWanted()){workflowBoardClockStop();return;}
  if(workflowBoardClock!==null||typeof setInterval!=='function')return;
  workflowBoardClock=setInterval(workflowBoardClockTick,WORKFLOW_BOARD_CLOCK_MS);
  // Node에서 화면 코드를 시험할 때 시계가 프로세스를 붙잡지 않게 한다(브라우저가 주는 번호에는 unref가 없어 그냥 지나간다)
  workflowBoardClock?.unref?.();
}
// 경고가 새로 생기거나 사라질 때만 본문을 다시 그린다. 그 밖에는 시각 글, 경고 글, 메뉴 표시만 바꿔
// 목록 스크롤과 입력 중인 찾기 칸, 열린 고르기 칸을 건드리지 않는다.
function workflowBoardClockTick(){
  if(!workflowBoardClockWanted()){workflowBoardClockStop();return;}
  const root=document.querySelector?.('[data-wfb-root]'),note=root?.querySelector?.('.wfb-stale'),stale=wfbStale();
  if(root&&Boolean(note)!==stale){workflowBoardPaint();return;}
  workflowBoardPaintBadges();
  const status=root?.querySelector?.('[data-wfb-status]');
  if(status)status.innerHTML=workflowBoardStatus();
  if(note)note.innerHTML=wfbStaleNote();
}

function workflowBoardPage(){
  workflowBoardIdentity();
  if(!workflowBoardAllowed())return '';
  ensureWorkflowBoard();
  workflowBoardClockSync();
  return `<section class="wfb" aria-labelledby="wfb-title" data-wfb-root>
    <header class="wfb-head">
      <div class="wfb-head-copy">
        <p class="wfb-eyebrow">PC 자동화 한눈에</p>
        <h1 id="wfb-title">워크플로우 계기판</h1>
        <p class="wfb-desc">PC가 읽은 예약, AI 작업, GitHub 도구, 허깅페이스 모델을 한곳에서 봐요. 내 PC 경로는 가린 채로 올라와요.</p>
      </div>
      <div class="wfb-head-actions"><span data-wfb-status>${workflowBoardStatus()}</span><button type="button" class="wfb-btn" data-wfb-action="refresh" data-wfb-key="refresh" ${workflowBoard.loading?'disabled':''}>${icon('refresh')}새로고침</button></div>
    </header>
    <div class="wfb-nav" data-wfb-tabs>${workflowBoardTabs()}</div>
    <div data-wfb-body>${workflowBoardBody()}</div>
    <div data-wfb-detail>${workflowBoardDetail()}</div>
  </section>`;
}

function wfbFocus(root,key){
  if(!key)return;
  const target=root.querySelector(`[data-wfb-key="${typeof CSS!=='undefined'&&CSS.escape?CSS.escape(key):key}"]`);
  if(!target||target.disabled)return;
  target.focus?.({preventScroll:true});
  if(target.tagName==='INPUT'&&typeof target.setSelectionRange==='function'){const end=String(target.value||'').length;try{target.setSelectionRange(end,end);}catch{}}
}
// 탭 줄과 하위 구분 줄은 휴대폰에서 가로로 밀린다. 다시 그리면 새 줄이 맨 왼쪽으로 돌아가므로 밀린 자리를 적어 두었다가 되돌린다.
// 상세 시트(.wfb-sheet와 그 본문 .wfb-sheet-body)는 세로로 내려 읽는다. 24시간 경고가 켜져 같은 상세를 다시 그릴 때만 읽던 자리로 되돌리고,
// 다른 항목의 상세로 바뀌면 열쇠(data-wfb-sheet)가 달라 맨 위에서 시작한다.
const WFB_SHEET_SCROLL='.wfb-sheet,.wfb-sheet-body';
function wfbScrollKey(node){
  if(node.classList?.contains('wfb-nav'))return 'nav';
  const part=node.classList?.contains('wfb-sheet')?'sheet':node.classList?.contains('wfb-sheet-body')?'sheet-body':'';
  if(part)return `${part}:${node.closest?.('.wfb-sheet')?.getAttribute?.('data-wfb-sheet')||''}`;
  return `track:${node.getAttribute?.('aria-label')||''}`;
}
function wfbSaveScroll(root){
  const saved=new Map();
  for(const node of root.querySelectorAll?.('.wfb-nav,.wfb-track')||[])if(node.scrollLeft)saved.set(`x:${wfbScrollKey(node)}`,node.scrollLeft);
  for(const node of root.querySelectorAll?.(WFB_SHEET_SCROLL)||[])if(node.scrollTop)saved.set(`y:${wfbScrollKey(node)}`,node.scrollTop);
  return saved;
}
function wfbRestoreScroll(root,saved){
  if(!saved.size)return;
  for(const node of root.querySelectorAll?.('.wfb-nav,.wfb-track')||[]){const left=saved.get(`x:${wfbScrollKey(node)}`);if(left!==undefined)node.scrollLeft=left;}
  for(const node of root.querySelectorAll?.(WFB_SHEET_SCROLL)||[]){const top=saved.get(`y:${wfbScrollKey(node)}`);if(top!==undefined)node.scrollTop=top;}
}
function workflowBoardViewActive(){return typeof state!=='undefined'&&(state.tab==='workflow-board'||(state.tab==='ops-health'&&typeof opsResearchState!=='undefined'&&opsResearchState.opsSection==='workflows'));}
function workflowBoardPaint(){
  workflowBoardPaintBadges();
  workflowBoardClockSync();
  const root=document.querySelector?.('[data-wfb-root]');
  if(!root||!workflowBoardViewActive())return;
  const active=document.activeElement,activeKey=root.contains?.(active)?active?.dataset?.wfbKey||'':'';
  const status=root.querySelector('[data-wfb-status]'),tabs=root.querySelector('[data-wfb-tabs]'),body=root.querySelector('[data-wfb-body]'),detail=root.querySelector('[data-wfb-detail]'),refresh=root.querySelector('.wfb-head-actions [data-wfb-action="refresh"]');
  const scrolled=wfbSaveScroll(root);
  if(status)status.innerHTML=workflowBoardStatus();
  if(tabs)tabs.innerHTML=workflowBoardTabs();
  if(body)body.innerHTML=workflowBoardBody();
  if(detail)detail.innerHTML=workflowBoardDetail();
  if(refresh)refresh.disabled=workflowBoard.loading;
  wfbRestoreScroll(root,scrolled);
  // 방금 고른 탭이나 구분이 화면 밖으로 밀려 있으면 가장 가까운 만큼만 끌어온다(세로로는 움직이지 않는다)
  const reveal=workflowBoard.reveal;workflowBoard.reveal='';
  if(reveal){
    const target=root.querySelector(`[data-wfb-key="${typeof CSS!=='undefined'&&CSS.escape?CSS.escape(reveal):reveal}"]`);
    target?.scrollIntoView?.({inline:'nearest',block:'nearest'});
  }
  const want=workflowBoard.focus||activeKey;workflowBoard.focus='';
  wfbFocus(root,want);
}
// 찾기와 거름은 목록만 다시 그린다. 입력 칸이 그대로라 글을 쓰는 중에 커서를 잃지 않는다.
function workflowBoardPaintResults(){
  const box=document.querySelector?.('[data-wfb-root] [data-wfb-results]');
  if(!box)return;
  box.innerHTML=workflowBoard.tab==='github'?wfbGithubResults():workflowBoard.tab==='models'?wfbModelResults():wfbWorkflowResults();
}
function workflowBoardCloseDetail(){
  if(!workflowBoard.detail)return;
  workflowBoard.detail=null;workflowBoard.focus=workflowBoard.opener;workflowBoard.opener='';
  workflowBoardPaint();
}
async function workflowBoardCopy(text){
  const value=String(text||'');
  if(!value)return;
  try{
    if(typeof navigator==='undefined'||!navigator.clipboard?.writeText)throw new Error('clipboard');
    await navigator.clipboard.writeText(value);notify('경로를 복사했어요.');
  }catch{notify('복사하지 못했어요. 경로 글자를 길게 눌러 직접 복사해 주세요.');}
}

document.addEventListener('click',event=>{
  const button=event.target?.closest?.('[data-wfb-action]');
  if(!button||button.disabled||!workflowBoardAllowed())return;
  const action=button.dataset.wfbAction;
  if(action==='refresh'){workflowBoard.error='';workflowBoard.focus=button.dataset.wfbKey||'refresh';void workflowBoardLoad({quiet:Boolean(workflowBoard.data)});return;}
  if(action==='tab'){
    const next=wfbVisibleTabs().some(([id])=>id===button.dataset.wfbTab)?button.dataset.wfbTab:'overview';
    workflowBoard.tab=next;workflowBoard.detail=null;workflowBoard.focus=workflowBoard.reveal=`tab:${next}`;workflowBoardPaint();return;
  }
  if(action==='beginner'){workflowBoard.beginner=!workflowBoard.beginner;workflowBoard.focus='beginner';workflowBoardPaint();return;}
  if(action==='gh-sub'){workflowBoard.ghSub=WORKFLOW_BOARD_GITHUB.some(([id])=>id===button.dataset.wfbValue)?button.dataset.wfbValue:'external';workflowBoard.focus=workflowBoard.reveal=`gh-sub:${workflowBoard.ghSub}`;workflowBoardPaint();return;}
  if(action==='hf-sub'){workflowBoard.hfSub=WORKFLOW_BOARD_MODELS.some(([id])=>id===button.dataset.wfbValue)?button.dataset.wfbValue:'all';workflowBoard.focus=workflowBoard.reveal=`hf-sub:${workflowBoard.hfSub}`;workflowBoardPaint();return;}
  if(action==='jump'){
    const field=button.dataset.wfbField==='actor'?'actor':'stage',value=String(button.dataset.wfbValue||'all');
    Object.assign(workflowBoard,{tab:'workflows',search:'',status:'all',stage:'all',actor:'all',detail:null});workflowBoard[field]=value;
    workflowBoard.focus=`filter:${field}`;workflowBoard.reveal='tab:workflows';workflowBoardPaint();return;
  }
  if(action==='open'){
    const kind=['workflow','github','model'].includes(button.dataset.wfbKind)?button.dataset.wfbKind:'',index=Number(button.dataset.wfbIndex);
    if(!kind||!Number.isInteger(index)||index<0)return;
    workflowBoard.detail={kind,index};workflowBoard.opener=button.dataset.wfbKey||'';
    if(!wfbDetailItem()){workflowBoard.detail=null;return;}
    workflowBoard.focus='close';workflowBoardPaint();return;
  }
  if(action==='close'){workflowBoardCloseDetail();return;}
  if(action==='copy'){void workflowBoardCopy(button.dataset.wfbCopy);}
});
document.addEventListener('input',event=>{
  const input=event.target;
  if(input?.dataset?.wfbSearch===undefined||!workflowBoardAllowed())return;
  workflowBoard.search=String(input.value||'').slice(0,80);
  workflowBoardPaintResults();
});
document.addEventListener('change',event=>{
  const select=event.target,field=select?.dataset?.wfbFilter;
  if(!['stage','actor','status'].includes(field)||!workflowBoardAllowed())return;
  const value=String(select.value||'all');
  workflowBoard[field]=field==='status'?(WORKFLOW_BOARD_STATUS.some(([id])=>id===value)?value:'all'):value;
  workflowBoardPaintResults();
});
// 창이 숨으면 시계를 멈추고, 다시 보이면 그동안 흐른 시간을 바로 반영한 뒤 시계를 다시 건다
document.addEventListener('visibilitychange',()=>{
  if(!workflowBoardClockWanted()){workflowBoardClockStop();return;}
  workflowBoardClockTick();workflowBoardClockSync();
});
document.addEventListener('keydown',event=>{
  if(!workflowBoardAllowed()||!workflowBoardViewActive())return;
  if(event.key==='Escape'&&workflowBoard.detail){event.preventDefault?.();workflowBoardCloseDetail();return;}
  // 상세 서랍이 열려 있으면 Tab 초점이 서랍 안에서만 돈다
  if(event.key==='Tab'&&workflowBoard.detail){
    const sheet=document.querySelector?.('[data-wfb-root] .wfb-sheet');
    const items=[...(sheet?.querySelectorAll?.('a[href],button:not([disabled])')||[])];
    if(items.length){
      const first=items[0],last=items.at(-1),inside=sheet.contains?.(document.activeElement);
      if(event.shiftKey&&(document.activeElement===first||!inside)){event.preventDefault?.();last.focus?.();}
      else if(!event.shiftKey&&(document.activeElement===last||!inside)){event.preventDefault?.();first.focus?.();}
    }
    return;
  }
  const tab=event.target?.closest?.('[role="tab"][data-wfb-tab]');
  if(!tab||event.altKey||event.ctrlKey||event.metaKey)return;
  const dir=event.key==='ArrowRight'?1:event.key==='ArrowLeft'?-1:0;
  const ids=wfbVisibleTabs().map(([id])=>id);
  const at=ids.indexOf(tab.dataset.wfbTab);
  const next=event.key==='Home'?ids[0]:event.key==='End'?ids.at(-1):dir?ids[(at+dir+ids.length)%ids.length]:'';
  if(!next)return;
  event.preventDefault?.();
  workflowBoard.tab=next;workflowBoard.detail=null;workflowBoard.focus=workflowBoard.reveal=`tab:${next}`;workflowBoardPaint();
});
