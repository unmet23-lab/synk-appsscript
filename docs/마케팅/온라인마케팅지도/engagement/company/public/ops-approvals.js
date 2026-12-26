'use strict';
// 운영 승인함(2026-12-07): 릴스 댓글 DM, 서버 대기 패치, 영업 팔로업, 시안 승인 대기를 관리자 워크스페이스 한 화면에서 보고 결정한다.
// 12-12부터 홈페이지 문의 답장 초안(inquiry-reply)도 온다. 상세 본문에 보낼 제목과 본문이 그대로 있고, 「이대로 보내기」를 누르면 회사 서버가 그 자리에서 보낸다(12-26. 그전에는 PC가 30분 회차에 보냈다).
// 12-25부터 그 초안을 고쳐서 보낼 수 있다. 보통 답장은 「고쳐서 보내기」가 고객 관리의 보내기 창을 초안으로 채워 열고 그 창에서 바로 나간다.
// 견적 답장은 금액 확인 단계의 「답장 글 고치기」 칸에서 고치고, 최종 확인한 글이 견적서와 함께 나간다.
// 12-14부터 영업 첫 연락 메일(sales-outreach)도 온다. 카드마다 이대로 보내기, 고칠 점, 건너뛰기 단추가 있고, 대기 카드를 한 번에 승인하는
// 「모두 승인」(decide-batch)과 그 묶음을 한 번에 되돌리는 알림을 둔다. 승인하면 PC가 다음 회차에 회사 메일로 보낸다.
// 관리자만 쓰고 체험 화면에서는 숨는다. 자료는 /api/ops-approvals 한 벌이고, 결정은 decide, 되돌리기는 cancel로 보낸다.
// 실제 실행은 PC가 다음 동기화 때 결정을 받아 간 뒤에 한다. 그래서 받아 가기 전까지는 되돌리기 단추를 둔다.
// 화면 문구에는 가운뎃점과 줄표를 쓰지 않는다. 판에서 온 글도 제목과 요약은 쉼표로 바꾸고 모두 이스케이프한다.
// CSP(style-src 'self') 때문에 인라인 style과 onclick을 쓰지 않는다. 동작은 data-oa-action과 문서 하나의 click 듣기로 처리한다.
const opsApprovals={userId:null,data:null,loading:false,queued:false,error:'',request:0,loadedAt:0,triedAt:0,badgeOrder:0,
  filter:'all',expanded:new Set(),busy:'',busyKey:'',scanning:false,feedbackOpen:'',feedback:{},quotes:new Map(),quoteKept:new Map(),quoteLost:[],acceptsOpen:new Set(),focus:'',staleTimer:null,renderedStale:null,repaint:false};
const OPS_APPROVALS_FILTERS=[['all','전체'],['pending','승인 대기'],['inquiry-reply','문의 답장'],['sales-outreach','영업 첫 연락'],['reels-dm','릴스 댓글 DM'],['auto-patch','서버 대기 패치'],
  ['sales-followup','영업 팔로업'],['preview-approval','시안 승인'],['hit-followup','상위 25% 후속 제안'],['done','완료와 기록']];
const OPS_APPROVALS_KIND_LABELS={'inquiry-reply':'문의 답장','sales-outreach':'영업 첫 연락','reels-dm':'릴스 댓글 DM','auto-patch':'서버 대기 패치','sales-followup':'영업 팔로업','preview-approval':'시안 승인','hit-followup':'상위 25% 후속 제안'};
const OPS_APPROVALS_STATUS={pending:['승인 대기','accent'],approved:['승인됨','info'],rejected:['건너뛰기로 정함','muted'],executing:['실행 중','info'],
  executing_reject:['건너뛰는 중','muted'],done:['완료','ok'],done_rejected:['건너뜀','muted'],failed:['실패','danger'],
  needs_reconciliation:['확인 필요','warn'],superseded:['새 요청으로 바뀜','muted']};
const OPS_APPROVALS_ACTIVE=['approved','rejected','executing','executing_reject'];
const OPS_APPROVALS_UNSENT=['superseded','rejected','executing_reject','done_rejected'];
const OPS_APPROVALS_GROUP_ORDER={pending:0,waiting:1,active:2,done:3};
const OPS_APPROVALS_STALE_MS=24*3600000;
const OPS_APPROVALS_REFRESH_MS=60000;
const OPS_APPROVALS_FOLD_CHARS=260;
const OPS_APPROVALS_FEEDBACK_MAX=600;
// 시안 미리보기: 판이 붙인 미디어는 UUID만 믿고 같은 출처 주소를 만든다. 원본 파일 이름은 받지도 보이지도 않는다.
const OPS_APPROVALS_MEDIA_MAX=4;
const OPS_APPROVALS_UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const OPS_APPROVALS_FEEDBACK_HINT='고칠 점을 한 줄로 적어 주세요. 예: 3초 자막이 너무 빨라요';

function opsApprovalsIdentity(){
  const id=state.user?.id||null;
  if(opsApprovals.userId===id)return;
  opsApprovalsClearStaleTimer();
  Object.assign(opsApprovals,{userId:id,data:null,loading:false,queued:false,error:'',request:opsApprovals.request+1,loadedAt:0,triedAt:0,badgeOrder:0,
    filter:'all',expanded:new Set(),busy:'',busyKey:'',scanning:false,feedbackOpen:'',feedback:{},quotes:new Map(),quoteKept:new Map(),quoteLost:[],acceptsOpen:new Set(),focus:'',renderedStale:null});
}
// 마지막 동기화가 24시간이 되는 순간 동기화 시각, 오래됨 경고, 서버 전환 점검 세 칸만 다시 그려, 「앱에서 꺼도 되는 예약」 안내가
// 탭을 열어 둔 채로도 보류 안내로 바뀌게 한다. 카드 목록과 쓰던 사유 칸은 건드리지 않는다(선택 범위와 입력 커서를 지킨다).
function opsApprovalsClearStaleTimer(){
  if(opsApprovals.staleTimer){clearTimeout(opsApprovals.staleTimer);opsApprovals.staleTimer=null;}
}
// 그리기와 예약은 한 번 읽은 같은 now를 함께 쓴다. 그래서 「꺼도 되는 예약」을 그린 회차는 남은 시간이 0보다 커 반드시 타이머를 걸고,
// 남은 시간이 0 이하인 회차는 반드시 보류 안내를 그린다. 그린 뒤 더 늦은 시각으로 예약을 다시 부르는 사이 경계를 넘었으면
// (화면에는 아직 「꺼도 되는 예약」이 남아 있다) 0ms 뒤에 세 칸을 바로 다시 그린다. 다시 그리면 renderedStale이 true가 되어 되풀이되지 않는다.
// 메뉴 표시(opsApprovalsBadge, opsApprovalsPaintBadges)는 이 타이머를 건드리지 않는다.
function opsApprovalsScheduleStale(now=Date.now()){
  opsApprovalsClearStaleTimer();
  if(!opsApprovalsAllowed()||state.tab!=='ops-approvals'||!opsApprovals.data?.hasSnapshot)return;
  const remain=oaStaleRemainMs(now);
  if(remain!==null&&remain>0)opsApprovals.staleTimer=setTimeout(()=>{
    opsApprovals.staleTimer=null;
    const at=Date.now();
    // 타이머가 일찍 울렸으면(시계 보정, 긴 대기 분할) 남은 만큼 다시 예약한다
    if(oaStaleRemainMs(at)>0){opsApprovalsScheduleStale(at);return;}
    opsApprovalsRefreshStaleSlots(at);
  },Math.min(remain,2147483647));
  else if(remain!==null&&remain<=0&&opsApprovals.renderedStale===false)opsApprovals.staleTimer=setTimeout(()=>{
    opsApprovals.staleTimer=null;
    opsApprovalsRefreshStaleSlots();
  },0);
}
function opsApprovalsRefreshStaleSlots(at){
  const now=Number.isFinite(at)?at:Date.now();
  const root=document.querySelector?.('[data-oa-root]');
  if(root&&state.tab==='ops-approvals'&&opsApprovalsAllowed()){
    const status=root.querySelector('[data-oa-status]'),stale=root.querySelector('[data-oa-stale]'),handoff=root.querySelector('[data-oa-handoff]');
    if(status)status.innerHTML=opsApprovalsStatus(now);
    if(stale)stale.innerHTML=opsApprovalsStaleNote(now);
    if(handoff)handoff.innerHTML=opsApprovalsHandoff(now);
  }
  // 그릴 화면이 없었어도 이 시각으로 맞춘 것으로 친다(0ms 보정이 되풀이되지 않게)
  opsApprovals.renderedStale=oaStale(now);
  opsApprovalsScheduleStale(now);
}
function opsApprovalsAllowed(){return Boolean(state.user)&&isAdmin()&&!(typeof isDemoMode==='function'&&isDemoMode());}

// 작은 도우미
const oaList=value=>Array.isArray(value)?value:[];
const oaObj=value=>value&&typeof value==='object'&&!Array.isArray(value)?value:{};
function oaText(value){return String(value??'').replace(/\s*[\u00b7\u2014]\s*/g,', ').replace(/^,\s*|,\s*$/g,'').trim();}
function oaEsc(value){return escape(oaText(value));}
function oaSafeUrl(value){try{const url=new URL(String(value||''));return ['http:','https:'].includes(url.protocol)&&url.hostname&&!url.username&&!url.password&&!url.search&&!url.hash?url.href:'';}catch{return '';}}
function oaCount(value){const n=Number(value);return Number.isFinite(n)?n.toLocaleString('ko-KR'):'0';}
function oaAgo(iso,now=Date.now()){
  const ms=now-Date.parse(iso||'');if(!Number.isFinite(ms))return '';
  const minutes=Math.max(0,Math.round(ms/60000));
  if(minutes<1)return '방금 전';
  if(minutes<60)return `${minutes}분 전`;
  const hours=Math.round(minutes/60);
  return hours<48?`${hours}시간 전`:`${Math.round(hours/24)}일 전`;
}
function oaWhen(iso){
  const ms=Date.parse(iso||'');if(!Number.isFinite(ms))return '';
  const d=new Date(ms+9*3600000),two=n=>String(n).padStart(2,'0');
  return `${d.getUTCMonth()+1}월 ${d.getUTCDate()}일 ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`;
}
// 남은 시간 하나에서 오래됨을 정한다. 0ms가 되는 순간부터 오래됨이라 타이머(남은 시간 > 0)와 빈틈 없이 맞물린다.
function oaStaleRemainMs(now=Date.now()){const ms=Date.parse(opsApprovals.data?.syncedAt||'');return Number.isFinite(ms)?ms+OPS_APPROVALS_STALE_MS-now:null;}
function oaStale(now=Date.now()){const remain=oaStaleRemainMs(now);return remain!==null&&remain<=0;}
function oaItems(){return opsApprovals.data?.hasSnapshot?oaList(opsApprovals.data.items).map(oaObj).filter(item=>typeof item.id==='string'&&item.id):[];}
function oaCounts(){return oaObj(opsApprovals.data?.counts);}
function oaFindItem(id){return oaItems().find(item=>item.id===id)||null;}
// 한 줄이 어느 묶음에 드는지: 결정할 차례, PC가 받아 가기를 기다림, 처리 중, 완료와 기록.
function oaGroup(item){
  if(item.status==='pending')return item.pendingDecision||item.pcReceived?'waiting':'pending';
  return OPS_APPROVALS_ACTIVE.includes(item.status)?'active':'done';
}
function oaTime(item){const ms=Date.parse(item.updatedAt||item.createdAt||'');return Number.isFinite(ms)?ms:0;}
function oaFiltered(){
  const filter=opsApprovals.filter;
  return oaItems().filter(item=>{
    if(filter==='all')return true;
    if(filter==='pending')return oaGroup(item)==='pending';
    if(filter==='done')return oaGroup(item)==='done';
    return item.kind===filter;
  }).sort((a,b)=>OPS_APPROVALS_GROUP_ORDER[oaGroup(a)]-OPS_APPROVALS_GROUP_ORDER[oaGroup(b)]||oaTime(b)-oaTime(a));
}

// 읽기
async function opsApprovalsLoad({quiet=false}={}){
  opsApprovalsIdentity();
  if(!opsApprovalsAllowed())return;
  const request=++opsApprovals.request,user=opsApprovals.userId,order=typeof workspaceReadStamp==='function'?workspaceReadStamp():0;
  opsApprovals.loading=true;opsApprovals.triedAt=Date.now();if(!quiet)opsApprovals.error='';
  opsApprovalsPaint();
  try{
    const data=await api('/api/ops-approvals');
    if(request!==opsApprovals.request||user!==opsApprovals.userId)return;
    opsApprovals.data=oaObj(data);opsApprovals.loadedAt=Date.now();opsApprovals.badgeOrder=order;opsApprovals.error='';
    // 사라진 항목의 펼침과 쓰던 사유는 버린다
    const ids=new Set(oaItems().map(item=>item.id));
    for(const id of [...opsApprovals.expanded])if(!ids.has(id))opsApprovals.expanded.delete(id);
    if(opsApprovals.feedbackOpen&&!ids.has(opsApprovals.feedbackOpen))opsApprovals.feedbackOpen='';
    oaQuotePrune();
    oaAcceptPrune();
  }catch(error){
    if(request!==opsApprovals.request||user!==opsApprovals.userId)return;
    if(!quiet||state.tab==='ops-approvals')opsApprovals.error=error?.message||'운영 승인함을 불러오지 못했어요.';
  }finally{
    if(request===opsApprovals.request){opsApprovals.loading=false;opsApprovalsPaint();}
  }
}
// 탭에 들어올 때 부른다. 1분 안에 읽은 목록이 있으면 다시 읽지 않는다.
function ensureOpsApprovals(){
  opsApprovalsIdentity();
  if(!opsApprovalsAllowed())return;
  const fresh=opsApprovals.data&&Date.now()-opsApprovals.loadedAt<OPS_APPROVALS_REFRESH_MS;
  if(fresh||opsApprovals.loading||opsApprovals.queued)return;
  if(!opsApprovals.data&&opsApprovals.error)return;
  opsApprovals.queued=true;
  queueMicrotask(()=>{opsApprovals.queued=false;void opsApprovalsLoad({quiet:Boolean(opsApprovals.data)});});
}

// 메뉴의 표시: 결정을 기다리는 항목 수. 없으면 빈 글이다(서랍 줄은 다른 줄처럼 화살표를 단다).
function opsApprovalsBadge(){
  opsApprovalsIdentity();
  if(!opsApprovalsAllowed())return '';
  // 메뉴는 탭마다 다시 그려지지만 24시간 타이머는 건드리지 않는다. 예약은 본문을 그린 쪽이 같은 시각으로 맡는다
  // (탭을 떠난 뒤 울린 타이머는 승인함 탭이 아니면 아무것도 그리지 않고 끝난다).
  opsApprovalsBadgeEnsure();
  const inner=opsApprovalsBadgeInner();
  return inner?oaBadgeWrap(inner):'';
}
// 읽은 것도 시도한 것도 5분보다 오래됐을 때만 조용히 읽는다(처음에는 둘 다 0이라 바로 읽는다).
// 워크스페이스 요약이 관리자 수를 함께 가져오는 동안에는 탭을 열기 전에 따로 전체 목록을 읽지 않는다.
function opsApprovalsBadgeEnsure(){
  opsApprovalsIdentity();
  if(!opsApprovalsAllowed())return;
  if(state.tab!=='ops-approvals'&&typeof workspaceAdminSummaryActive==='function'&&workspaceAdminSummaryActive('opsApprovals'))return;
  const old=Date.now()-Math.max(opsApprovals.loadedAt,opsApprovals.triedAt)>5*OPS_APPROVALS_REFRESH_MS;
  if(!old||opsApprovals.loading||opsApprovals.queued)return;
  opsApprovals.queued=true;
  queueMicrotask(()=>{opsApprovals.queued=false;void opsApprovalsLoad({quiet:true});});
}
function opsApprovalsPendingCount(){
  opsApprovalsIdentity();
  if(!opsApprovalsAllowed())return 0;
  const summary=typeof workspaceAdminBadge==='function'?workspaceAdminBadge('opsApprovals'):null;
  const preferDetail=typeof workspaceDetailNewerThanSummary==='function'
    ?workspaceDetailNewerThanSummary(opsApprovals.data,opsApprovals.badgeOrder,opsApprovals.loadedAt)
    :opsApprovals.loadedAt>=(typeof workspaceAdminSummaryAt==='function'?workspaceAdminSummaryAt():0);
  if(opsApprovals.data&&preferDetail)return Math.max(0,Number(oaCounts().pending)||0);
  if(summary&&Number.isFinite(Number(summary.pending)))return Math.max(0,Number(summary.pending));
  return Math.max(0,Number(oaCounts().pending)||0);
}
function oaBadgeWrap(inner){return `<span class="oa-drawer-badge" data-oa-badge>${inner}</span>`;}
function opsApprovalsBadgeInner(){
  const pending=opsApprovalsPendingCount();
  return pending>0?`<b class="nav-badge"><span aria-hidden="true">${oaCount(pending)}</span><span class="oa-sr">결정을 기다리는 항목 ${oaCount(pending)}건</span></b>`:'';
}
function opsApprovalsPaintBadges({fromSummary=false}={}){
  const inner=opsApprovalsAllowed()?opsApprovalsBadgeInner():'';
  for(const host of document.querySelectorAll?.('.ws-side-link[data-tab="ops-approvals"],.ws-tools-link[data-tab="ops-approvals"]')||[]){
    const badge=host.querySelector?.('[data-oa-badge]'),drawer=Boolean(host.classList?.contains('ws-tools-link'));
    if(inner&&badge){badge.innerHTML=inner;continue;}
    if(inner){
      if(drawer)for(const node of [...(host.children||[])])if(!node.classList?.contains('ws-tools-link-main'))node.remove?.();
      host.insertAdjacentHTML?.('beforeend',oaBadgeWrap(inner));
    }else if(badge){
      badge.remove?.();
      if(drawer)host.insertAdjacentHTML?.('beforeend',icon('right'));
    }
  }
  if(!fromSummary&&typeof renderWorkspaceAdminBadges==='function')renderWorkspaceAdminBadges({summaryOnly:true});
}

// 머리
function opsApprovalsStatus(now=Date.now()){
  const data=opsApprovals.data;
  if(!data)return opsApprovals.loading?'<span class="oa-fresh">불러오는 중이에요</span>':'';
  if(!data.hasSnapshot)return '<span class="oa-fresh">아직 PC 동기화 전이에요</span>';
  const ago=oaAgo(data.syncedAt,now),when=oaWhen(data.syncedAt);
  if(!when)return '<span class="oa-fresh">동기화 시각을 알 수 없어요</span>';
  return `<span class="oa-fresh${oaStale(now)?' is-stale':''}">마지막 PC 동기화 ${escape(when)}${ago?` (${escape(ago)})`:''}</span>`;
}
function oaStat(label,value,tone,hint){
  return `<div class="oa-stat${tone?` is-${tone}`:''}"><span class="oa-stat-label">${escape(label)}</span><b class="oa-stat-value">${oaCount(value)}</b><span class="oa-stat-hint">${escape(hint)}</span></div>`;
}
function opsApprovalsStats(){
  const c=oaCounts();
  return `<div class="oa-stats" role="group" aria-label="한눈에 보는 숫자">${oaStat('승인 대기',c.pending,'accent','지금 결정할 항목')}${oaStat('PC 반영 대기',c.waitingPc,'info','결정했고 PC가 가져갈 항목')}${oaStat('처리 중',c.active,'','PC에서 실행하고 있는 항목')}${oaStat('완료와 기록',c.done,'ok','끝났거나 확인이 필요한 항목')}</div>`;
}
// 서버 전환 점검: 서버가 대신 맡아도 되는 예약이 생기면 앱에서 꺼도 된다고 한 줄로 알린다.
function opsApprovalsHandoff(now=Date.now()){
  const rows=oaList(opsApprovals.data?.serverHandoff).map(oaObj).filter(row=>typeof row.job==='string'&&row.job);
  if(!rows.length)return '';
  // 마지막 동기화가 오래됐거나 시각을 모르면 예약을 꺼도 된다는 안내는 하지 않는다(그 사이 상황이 바뀌었을 수 있다).
  if(!oaWhen(opsApprovals.data?.syncedAt)||oaStale(now))return `<div class="oa-handoff" role="status">${icon('info')}<p><b>서버 전환 점검</b><span>마지막 PC 동기화가 오래되어 예약 종료 안내를 보류하고 있어요. 새 동기화 뒤에 다시 확인해 주세요.</span></p></div>`;
  const ready=rows.filter(row=>row.canDisableApp===true).map(row=>oaText(row.job)).filter(Boolean);
  if(ready.length)return `<div class="oa-handoff is-ready" role="status">${icon('check')}<p><b>서버 전환 점검</b><span>이제 Claude 앱에서 꺼도 되는 예약: ${escape(ready.join(', '))}</span></p></div>`;
  return `<div class="oa-handoff" role="status">${icon('info')}<p><b>서버 전환 점검</b><span>서버로 옮기는 예약 ${oaCount(rows.length)}개를 지켜보고 있어요. 아직 앱에서 끄지 마세요.</span></p></div>`;
}
function opsApprovalsFilters(){
  const items=oaItems(),count=id=>id==='all'?items.length:id==='pending'||id==='done'?items.filter(item=>oaGroup(item)===id).length:items.filter(item=>item.kind===id).length;
  return `<div class="oa-filters" role="group" aria-label="종류 고르기">${OPS_APPROVALS_FILTERS.map(([id,label])=>`<button type="button" class="oa-chip" aria-pressed="${opsApprovals.filter===id}" data-oa-action="filter" data-oa-filter="${escape(id)}" data-oa-key="filter:${escape(id)}">${escape(label)}<span class="oa-chip-count">${oaCount(count(id))}</span></button>`).join('')}</div>`;
}

// 카드
function oaStatusBadge(item){
  if(item.sentByHand)return '<span class="oa-status is-ok">직접 보냄</span>';
  if(item.status==='pending'&&item.pendingDecision&&item.pendingDecision.canCancel===false)return '<span class="oa-status is-info">PC가 받음</span>';
  if(item.status==='pending'&&item.pendingDecision)return '<span class="oa-status is-info">PC 반영 대기</span>';
  if(item.status==='pending'&&item.pcReceived)return '<span class="oa-status is-info">PC가 받음</span>';
  const [label,tone]=OPS_APPROVALS_STATUS[item.status]||['확인 필요','warn'];
  return `<span class="oa-status is-${tone}">${escape(label)}</span>`;
}
function oaFacts(item){
  const meta=oaObj(item.meta),facts=[];
  if(meta.account)facts.push(['계정',meta.account,true]);
  if(meta.episode)facts.push(['편',meta.episode,true]);
  if(meta.keyword)facts.push(['댓글 단어',meta.keyword,true]);
  if(meta.brand)facts.push(['회사',meta.brand,true]);
  if(meta.stage)facts.push(['단계',meta.stage,true]);
  if(item.kind==='sales-outreach'&&meta.batch)facts.push(['묶음',oaDay(meta.batch)]);
  if(Number.isSafeInteger(meta.daysSinceSent))facts.push(['보낸 지',`${meta.daysSinceSent}일`]);
  if(meta.decidedSource)facts.push(['결정한 곳',meta.decidedSource==='workspace'?'워크스페이스':meta.decidedSource==='telegram'?'텔레그램':meta.decidedSource]);
  // 계정, 편, 댓글 단어, 회사, 단계는 실행과 매칭에 쓰이는 값이라 가운뎃점까지 원문 그대로 보인다(이스케이프만).
  return facts.length?`<dl class="oa-facts">${facts.map(([k,v,raw])=>`<div><dt>${escape(k)}</dt><dd>${raw?escape(String(v)):oaEsc(v)}</dd></div>`).join('')}</dl>`:'';
}
function oaNotes(item){
  const meta=oaObj(item.meta),out=[];
  if(item.kind==='sales-followup')out.push('<span class="oa-note is-safe">임시보관함에만 저장, 자동 발송 없음</span>');
  if(item.kind==='sales-outreach')out.push('<span class="oa-note is-warn">승인하면 이 메일이 받는 기관에 그대로 나가요</span>');
  // 견적 카드는 단추 하나로 바로 나가지 않으므로 견적 칸의 안내가 이 줄을 대신한다
  if(item.kind==='inquiry-reply'&&!item.sentByHand&&(meta.test===true||!oaQuoteCard(item)))out.push(meta.test===true?'<span class="oa-note is-safe">시험 카드라 승인해도 메일은 나가지 않아요</span>':'<span class="oa-note is-warn">승인하면 이 답장이 손님 메일로 바로 나가요. 나간 뒤에는 되돌릴 수 없어요</span>');
  if(item.kind==='auto-patch'&&meta.checksPassed===true)out.push('<span class="oa-note is-ok">검증 통과</span>');
  if(item.kind==='auto-patch'&&meta.checksPassed===false)out.push('<span class="oa-note is-warn">검증 확인 필요</span>');
  return out.length?`<div class="oa-notes">${out.join('')}</div>`:'';
}
function oaFiles(item){
  const files=oaList(oaObj(item.meta).patchFiles).filter(file=>typeof file==='string'&&file);
  if(!files.length)return '';
  return `<div class="oa-files"><span class="oa-files-title">바뀐 파일 ${oaCount(files.length)}개</span><ul>${files.map(file=>`<li class="oa-file">${escape(file)}</li>`).join('')}</ul></div>`;
}
const OPS_APPROVALS_DETAIL_TITLE={'reels-dm':'보낼 DM과 공개 답글','auto-patch':'패치 내용과 검증 요약','sales-followup':'팔로업 초안','preview-approval':'시안 설명',
  'hit-followup':'72시간 상위 25% 근거와 후속 3편 기획','inquiry-reply':'찾은 맥락과 보낼 답장','sales-outreach':'받는 곳과 보낼 메일'};
// 종류마다 판이 단추 글을 보내지 않았을 때 쓰는 기본 단추 글
const OPS_APPROVALS_DEFAULT_LABELS={'hit-followup':['3편 기획 대기열에 올리기','이번엔 제외'],'inquiry-reply':['이대로 보내기','보내지 않기'],'sales-outreach':['이대로 보내기','건너뛰기']};
// 고칠 점 한 줄을 받는 종류: 시안 승인(다시 요청)과 영업 첫 연락(고칠 점). 영업 첫 연락은 PC가 그 한 줄로 글을 다시 써서 새 카드로 올린다.
const OPS_APPROVALS_ONE_AT_A_TIME=['approve','edit','reject','choose','cancel','feedback-send','quote-preview','quote-send'];
const OPS_APPROVALS_FEEDBACK_KINDS=['preview-approval','sales-outreach'];
// 묶음 날(YYYY-MM-DD)을 「12월 15일」로 보인다
function oaDay(value){const m=/^(\d{4})-(\d\d)-(\d\d)$/.exec(String(value||''));return m?`${Number(m[2])}월 ${Number(m[3])}일`:String(value||'');}
// 상세 본문은 승인할 글 그대로를 보여야 하므로 가운뎃점을 바꾸지 않고 이스케이프만 한다. 길면 접고 단추로 편다.
// 문의 답장은 승인하면 보낼 본문이 그대로 손님께 나가므로 접지 않고 늘 전부 보인다(12-12 GPT GA9).
// 「보내기 전에 확인할 것」은 긴 글에 묻혀 지나치지 않게 글은 그대로 두고 굵게만 보인다(12-25)
function oaDetail(item){
  const detail=String(item.detail||''),shown=item.kind==='inquiry-reply'?escape(detail).replace(/(^|\n)(보내기 전에 확인할 것\n[\s\S]+?)(?=\n\n보낼 제목\n)/,'$1<strong class="oa-detail-check">$2</strong>'):escape(detail);
  if(!detail.trim())return '';
  const long=item.kind!=='inquiry-reply'&&item.kind!=='sales-outreach'&&(detail.length>OPS_APPROVALS_FOLD_CHARS||detail.split('\n').length>6),open=opsApprovals.expanded.has(item.id),id=`oa-detail-${oaDomId(item.id)}`;
  const toggle=long?`<button type="button" class="oa-more" aria-expanded="${open}" aria-controls="${id}" data-oa-action="toggle" data-oa-id="${escape(item.id)}" data-oa-key="toggle:${escape(item.id)}">${open?'접기':'전문 펼치기'}</button>`:'';
  return `<section class="oa-detail"><h4>${escape(OPS_APPROVALS_DETAIL_TITLE[item.kind]||'자세한 내용')}</h4><div class="oa-detail-text${long&&!open?' is-folded':''}" id="${id}">${shown}</div>${toggle}</section>`;
}
function oaDomId(id){return String(id).replace(/[^A-Za-z0-9_-]/g,'_');}
// 미디어: id가 UUID이고 종류가 그림이나 영상인 것만, 최대 4개. 이름은 판이 준 중립 이름(시안 1 따위)이나 순서로 붙인다.
function oaMedia(item){
  return oaList(oaObj(item?.meta).media).map(oaObj)
    .filter(media=>typeof media.id==='string'&&OPS_APPROVALS_UUID.test(media.id)&&(media.kind==='image'||media.kind==='video'))
    .slice(0,OPS_APPROVALS_MEDIA_MAX)
    .map((media,index)=>({id:media.id.toLowerCase(),kind:media.kind,label:oaText(typeof media.label==='string'?media.label.slice(0,80):'')||`시안 ${index+1}`}));
}
function oaMediaUrl(id){return OPS_APPROVALS_UUID.test(String(id||''))?`/api/ops-approvals/media/${String(id).toLowerCase()}`:'';}
function oaFindMedia(item,id){const want=String(id||'').toLowerCase();return oaMedia(item).find(media=>media.id===want)||null;}
// 미리보기 칸: 그림은 바로 보이고 「크게 보기」로 창을 연다. 영상은 그 자리에서 재생한다(세로 9:16도 잘리지 않게 CSS가 맞춘다).
function oaPreview(item){
  const list=oaMedia(item);
  if(!list.length)return '';
  const idAttr=`data-oa-id="${escape(item.id)}"`;
  const figures=list.map(media=>{
    const url=oaMediaUrl(media.id),label=escape(media.label);
    if(media.kind==='video')return `<figure class="oa-preview-item is-video"><div class="oa-preview-frame"><video class="oa-preview-video" src="${escape(url)}" controls playsinline preload="metadata" aria-label="${label}"></video></div><figcaption class="oa-preview-cap"><span class="oa-preview-name">${label}</span></figcaption></figure>`;
    return `<figure class="oa-preview-item is-image"><div class="oa-preview-frame"><img class="oa-preview-img" src="${escape(url)}" alt="${label}" loading="lazy"></div><figcaption class="oa-preview-cap"><span class="oa-preview-name">${label}</span><button type="button" class="btn small quiet oa-preview-zoom" data-oa-action="zoom" ${idAttr} data-oa-media="${escape(media.id)}" data-oa-key="zoom:${escape(item.id)}:${escape(media.id)}" aria-label="${label} 크게 보기">크게 보기</button></figcaption></figure>`;
  }).join('');
  return `<section class="oa-preview" aria-label="시안 미리보기"><h4 class="oa-preview-title">시안 미리보기</h4><div class="oa-preview-grid${list.length===1?' is-single':''}">${figures}</div></section>`;
}
// 후보(A, B, C)에 연결된 미디어가 있으면 후보 단추 안에 작은 미리보기를 둔다(단추 안이라 영상은 조작 막대 없이 첫 장면만 보인다).
function oaChoiceThumb(item,choice){
  const media=typeof choice.mediaId==='string'?oaFindMedia(item,choice.mediaId):null;
  if(!media)return '';
  const url=escape(oaMediaUrl(media.id));
  const inner=media.kind==='video'
    ?`<video class="oa-choice-video" src="${url}" muted playsinline preload="metadata" aria-hidden="true" tabindex="-1"></video>`
    :`<img class="oa-choice-img" src="${url}" alt="" loading="lazy">`;
  return `<span class="oa-choice-thumb">${inner}</span>`;
}
function oaZoom(item,mediaId){
  const media=oaFindMedia(item,mediaId);
  if(!media||media.kind!=='image'||typeof modal!=='function')return;
  modal(escape(media.label),escape(oaText(item.title)||'시안 미리보기'),`<div class="oa-zoom"><img class="oa-zoom-img" src="${escape(oaMediaUrl(media.id))}" alt="${escape(media.label)}"></div>`,true);
}
function oaLink(item){
  const url=oaSafeUrl(item.url);
  if(!url)return '';
  const label=item.kind==='reels-dm'?'릴스 열기':item.kind==='preview-approval'?'시안 열기':item.kind==='auto-patch'?'변경 내용 열기':'원문 열기';
  return `<a class="oa-link" href="${escape(url)}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">${escape(label)}${icon('external')}<span class="oa-sr">새 탭에서 열려요</span></a>`;
}
function oaResults(item){
  const meta=oaObj(item.meta),out=[];
  if(meta.resultSummary)out.push(`<p class="oa-result is-ok"><b>결과</b>${oaEsc(meta.resultSummary)}</p>`);
  if(meta.errorSummary)out.push(`<p class="oa-result is-error"><b>${item.status==='needs_reconciliation'?'확인할 점':'오류'}</b>${oaEsc(meta.errorSummary)}</p>`);
  return out.join('');
}
function oaChoiceName(item,index){const found=oaList(oaObj(item.meta).choices).find(choice=>choice?.index===index);return found?oaText(found.name):'';}
function oaButtonLabels(item){
  const [ok,no]=OPS_APPROVALS_DEFAULT_LABELS[item.kind]||['승인','건너뛰기'];
  return [oaText(item.okLabel)||ok,oaText(item.noLabel)||no];
}
function oaDecisionLabel(item,pending){
  if(pending.decision==='choose'){const name=oaChoiceName(item,pending.choiceIndex);return name?`${name} 후보를 골랐어요`:'후보를 골랐어요';}
  // 단추에 쓴 말과 같은 말로 결정을 돌려준다(실물 시안은 좋아, 그대로 진행과 수정 요청, 후속 제안은 대기열과 제외)
  if(item.kind==='preview-approval'&&oaMedia(item).length)return pending.decision==='approve'?'좋아, 그대로 진행으로 정했어요':'수정 요청을 보냈어요';
  if(item.kind==='preview-approval')return pending.decision==='approve'?'좋아를 골랐어요':'다시 요청했어요';
  if(item.kind==='hit-followup')return pending.decision==='approve'?'3편 기획 대기열에 올리기로 정했어요':'이번엔 제외하기로 정했어요';
  // 시험 카드는 승인해도 메일이 나가지 않으니 결정 문구도 그렇게 말한다(12-13 GPT GA3)
  if(item.kind==='inquiry-reply'&&oaObj(item.meta).test===true)return pending.decision==='approve'?'시험 카드를 승인했어요. 메일은 나가지 않아요':'시험 카드를 넘겼어요';
  if(item.kind==='inquiry-reply')return pending.decision==='approve'?(pending.quoteReply?'고쳐서 보내기로 정했어요':'이대로 보내기로 정했어요'):'보내지 않기로 정했어요';
  if(item.kind==='sales-outreach')return pending.decision==='approve'?'이대로 보내기로 정했어요':pending.feedback?'고칠 점을 남겼어요':'건너뛰기로 정했어요';
  return pending.decision==='approve'?'승인됨':'건너뛰기로 정함';
}
// 처리 중인 단추 하나에만 aria-busy를 단다(workspace-jelly.css가 글 옆에 숨 쉬는 점을 붙인다)
function oaBusy(key){return opsApprovals.busyKey&&opsApprovals.busyKey===key?' aria-busy="true"':'';}
// 승인이나 후보 고르기가 받아들여지면 그 카드의 결정 줄이 부드럽게 들어서고 작은 반짝임이 한 번 핀다(젤리 스크립트가 있을 때만)
function oaCelebrate(id){
  const root=document.querySelector?.('[data-oa-root]');if(!root)return;
  const card=root.querySelector(`[data-oa-card="${typeof CSS!=='undefined'&&CSS.escape?CSS.escape(id):id}"]`);
  const decidedEl=card?.querySelector?.('.oa-decided');
  if(decidedEl){
    decidedEl.classList?.add('oa-decided-fresh');
    if(typeof window!=='undefined'&&typeof window.wjSparkBurst==='function')window.wjSparkBurst(decidedEl);
    return;
  }
  const clearEl=root.querySelector('.oa-empty[data-ws-state="clear"]');
  if(clearEl&&typeof window!=='undefined'&&typeof window.wjSparkBurst==='function')window.wjSparkBurst(clearEl);
}
// 고객 견적(2026-12-15): 문의 답장에 견적이 붙은 카드는 금액 확인, 최종 검토, 승인의 세 걸음을 밟는다. 문구는 확정된 문구표 그대로 쓴다.
const OPS_APPROVALS_QUOTE_COPY={header:'고객용 견적서',recommend:'추천 금액',price:'고객에게 보낼 금액',total:'합계',unit:'원',
  name:'맞춤 한글 이름 선물',hotel:'호텔 프런트 온라인 교육',languageNotice:'교육 진행 언어는 아직 확정되지 않았어요.',
  preview:'견적서 미리보기',download:'견적서 내려받기',review:'최종 확인하기',send:'견적서와 답장 보내기',back:'다시 수정하기',exclude:'보내지 않기',recall:'승인 회수하기',
  summary:'금액을 확인하고 승인하면 고객용 견적서와 답장을 한 통으로 보내요.',
  instructions:"현재 입력 단계에서 '최종 확인하기'를 누른 뒤, 그다음 '견적서와 답장 보내기'를 눌러 승인해 주세요. 금액만 수정해서는 전송되지 않아요.",
  error:'1원 이상 999,999,999원 이하의 원 단위 정수로 입력해 주세요.',
  previewError:'견적서 미리보기를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.',previewRetry:'미리보기 다시 시도',
  forbidden:'작업실 소유자만 견적을 확인하고 승인할 수 있어요.',
  unavailable:'이 견적은 승인할 수 없어요. 문의 내용과 견적 정보를 확인해 주세요.',
  reverted:'추천 금액으로 돌아왔어요. 고객에게 보낼 금액을 다시 확인해 주세요.',
  queued:'전송 대기 중이에요. PC가 다음 실행 때 고객에게 답장과 견적서 PDF를 한 통으로 발송해요.',
  success:'승인을 완료해 전송 대기 상태로 등록했어요. PC가 다음 실행 때 고객에게 답장과 견적서 PDF를 한 통으로 발송해요.',
  stale:'미리보기 이후 금액이나 내용이 바뀌었어요. 최신 견적서를 다시 확인해 주세요.',
  warn:"'견적서와 답장 보내기'를 누르면 전송 대기 상태가 되며, PC가 다음 실행 때 고객에게 답장과 견적서 PDF를 한 통으로 발송해요. 회수는 PC가 받기 전까지만 가능해요.",
  replyOpen:'답장 글 고치기',reply:'답장 글',replyReset:'처음 글로 되돌리기',
  replyHelp:'금액은 위 칸에만 적어 주세요. 견적 명세는 이 글 뒤에 저절로 붙어요.',
  replyReview:'고친 답장 글이 아래처럼 나가요. 견적 명세는 바로 뒤에 이어져요.',replyDecided:'고친 답장 글로 보내요.',
  lost:'고치시던 답장 글',lostNote:'고치시는 동안 이 견적이 바뀌었어요. 쓰시던 글은 보내지 않고 여기에 남겨 두었어요.',lostCopy:'글 복사',lostClose:'지우기',
  recallNotice:'회수는 PC가 받기 전까지만 가능해요.',recallSuccess:'승인을 회수했어요. 금액과 내용을 다시 수정할 수 있어요.',recallUnavailable:'PC가 이미 받아 가 회수할 수 없어요.'};
const OPS_APPROVALS_QUOTE_MAX=999999999;
const OPS_APPROVALS_QUOTE_FILE='SYNK-Quote.pdf';
const OPS_APPROVALS_REPLY_MAX=4000;
const OPS_APPROVALS_REPLY_END='(답장 본문 끝. 최종 승인한 견적 명세와 PDF를 함께 보냅니다.)';
const oaQuoteAmountOk=value=>Number.isSafeInteger(value)&&value>=1&&value<=OPS_APPROVALS_QUOTE_MAX;
const oaQuoteSame=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((value,index)=>value===b[index]);
const oaQuoteWon=value=>`${oaCount(value)}${OPS_APPROVALS_QUOTE_COPY.unit}`;
// 견적이 붙었거나 견적용 지문이면 일반 승인 단추와 경로를 모두 막는다. 자료를 읽지 못해도 막힌 채로 남는다.
function oaQuoteCard(item){
  return item?.kind==='inquiry-reply'&&(oaObj(item.meta).quote!=null||String(item.fingerprint||'').startsWith('iq4:'));
}
// 화면이 아는 모양의 견적만 돌려준다. 하나라도 어긋나거나 시험 카드면 null이고, 그 카드는 보내지 않기만 할 수 있다.
function oaQuoteOf(item){
  if(!oaQuoteCard(item)||!item.fingerprint)return null;
  const meta=oaObj(item.meta),quote=oaObj(meta.quote),lines=oaList(quote.lines),whole=value=>Number.isSafeInteger(value)&&value>=0;
  if(meta.test===true||quote.v!==1||lines.length<1||lines.length>8)return null;
  return lines.every(line=>line&&(line.kind==='name'||line.kind==='hotel')&&whole(line.qty)&&whole(line.minutes)&&whole(line.people)&&oaQuoteAmountOk(line.amount))?quote:null;
}
// 견적 카드에서 보낼 답장 글. 서버(inquiry-quote.mjs shownMail)가 읽는 자리와 같다. 읽지 못하면 글 칸을 두지 않는다
function oaQuoteMail(item){
  const parts=String(item.detail||'').split('보낼 제목\n');
  const mail=parts.length===2&&parts[1].includes(OPS_APPROVALS_REPLY_END)?parts[1].split('\n'+OPS_APPROVALS_REPLY_END)[0].split('\n\n보낼 본문\n'):[];
  return mail.length===2?mail[1].trim():'';
}
function oaQuoteLineName(line){return line.kind==='hotel'?OPS_APPROVALS_QUOTE_COPY.hotel:OPS_APPROVALS_QUOTE_COPY.name;}
function oaQuoteLineSpec(line){
  const qty=oaCount(line.qty||1);
  if(line.kind!=='hotel')return `${qty}건`;
  return `온라인 ${qty}회 ${oaCount(line.minutes||60)}분 ${line.people<1||line.people>10?'최대 10명':`${line.people}명`}`;
}
// 쉼표는 없거나 세 자리마다 바르게 찍힌 것만 받는다. 소수, 부호, 0으로 시작하는 수는 받지 않는다.
function oaQuoteParse(value){
  const text=String(value??'').trim();
  return /^(?:[1-9]\d{0,8}|[1-9]\d{0,2}(?:,\d{3}){1,2})$/.test(text)?Number(text.replace(/,/g,'')):null;
}
// 쓰던 금액과 미리보기는 지문과 견적 내용이 같은 동안만 쓴다. 바뀌면 버리고 새 추천 금액에서 다시 시작한다.
const oaQuoteKey=item=>JSON.stringify([item.fingerprint,oaQuoteOf(item)]);
function oaQuoteDraft(item,amounts,reply){
  const quote=oaQuoteOf(item);
  if(!quote){oaQuoteDrop(item.id);return null;}
  const key=oaQuoteKey(item),old=opsApprovals.quotes.get(item.id);
  if(old&&old.key===key&&!amounts)return old;
  if(old&&old.key!==key)oaQuoteDrop(item.id);
  const start=Array.isArray(amounts)&&amounts.length===quote.lines.length&&amounts.every(oaQuoteAmountOk)?amounts:quote.lines.map(line=>line.amount);
  // 편집 칸의 처음 값과 되돌린 값은 쉼표 없이 둬서 끝에 숫자를 붙여도 형식이 깨지지 않게 한다
  const base=oaQuoteMail(item),text=base&&typeof reply==='string'&&reply?reply:base;
  const draft={key,base,reply:text,replyOpen:text!==base,values:start.map(String),checked:start.map(()=>false),edited:false,preview:null,error:'',notice:!amounts&&old&&(old.edited||old.preview||old.notice)?OPS_APPROVALS_QUOTE_COPY.stale:''};
  opsApprovals.quotes.set(item.id,draft);
  return draft;
}
const oaSameText=(a,b)=>[a,b].map(text=>String(text??'').normalize('NFC').replace(/\s+/gu,' ').trim()).every((text,index,all)=>text===all[0]);
function oaQuotePrune(){
  for(const [id,draft] of [...opsApprovals.quotes]){
    const item=oaFindItem(id),pending=oaObj(item?.pendingDecision);
    if(item&&oaGroup(item)==='pending')oaQuoteDraft(item);
    // 결정은 서버에 남았는데 그 답만 끊긴 카드다. 고친 글은 그 승인에 실렸고, 보내지 않기였으면 되돌릴 때 이어 쓰게 둔다
    else if(pending.decisionId&&oaQuoteKey(item)===draft.key&&(pending.decision==='reject'||oaSameText(pending.quoteReply||draft.base,draft.reply))){
      opsApprovals.quotes.delete(id);
      if(pending.decision==='reject')opsApprovals.quoteKept.set(id,draft);
    }
    // 승인하신 답만 끊긴 사이 PC가 그 승인을 받아 갔다. 고친 글은 그 승인에 실려 나가니 보내지 않은 글로 남기지 않는다.
    // 새 초안으로 바뀌었거나 건너뛴 카드는 승인이 닿지 못한 것이라 아래에서 고친 글을 남긴다
    else if(item&&!pending.decisionId&&!OPS_APPROVALS_UNSENT.includes(item.status)&&oaQuoteKey(item)===draft.key&&oaSameText(draft.tried||'',draft.reply))opsApprovals.quotes.delete(id);
    else oaQuoteDrop(id);
  }
  // 보내지 않기를 누른 뒤 되돌리기 전에 새 초안이 오면 그 카드에서는 이어 쓸 수 없다. 고친 글은 새 초안이 온 때와 똑같이 남긴다
  for(const [id,kept] of [...opsApprovals.quoteKept]){
    const item=oaFindItem(id);
    if(item&&oaQuoteKey(item)!==kept?.key){opsApprovals.quoteKept.delete(id);oaQuoteLose(kept);}
  }
}
// 카드가 새 초안으로 바뀌거나 사라져도 고쳐 쓰던 답장 글은 목록 위에 남겨 복사해 갈 수 있게 한다. 답할 문의나 금액이 달라졌을 수 있어 새 카드에 저절로 옮기지는 않는다
function oaQuoteDrop(id){
  const draft=opsApprovals.quotes.get(id);
  opsApprovals.quotes.delete(id);
  oaQuoteLose(draft);
}
function oaQuoteLose(draft){
  if(!draft?.base||!draft.reply.trim()||draft.reply===draft.base||opsApprovals.quoteLost.includes(draft.reply))return;
  opsApprovals.quoteLost.push(draft.reply);
  notify('고치시던 견적이 그사이 바뀌었어요. 고치시던 답장 글은 승인함 맨 위에 남겨 두었어요.');
}
function oaQuoteLostHtml(){
  const copy=OPS_APPROVALS_QUOTE_COPY;
  return opsApprovals.quoteLost.map((text,index)=>`<section class="oa-quote-lost"><h2>${copy.lost}</h2><p class="oa-quote-guide">${copy.lostNote}</p><div class="oa-quote-appendix">${escape(text)}</div>
    <div class="oa-feedback-actions"><button type="button" class="btn small quiet" data-oa-action="lost-close" data-oa-index="${index}">${copy.lostClose}</button><button type="button" class="btn small" data-action="copy" data-value="${escape(text)}">${copy.lostCopy}</button></div></section>`).join('');
}
function oaQuoteTotal(values){
  const amounts=values.map(oaQuoteParse);
  return amounts.includes(null)?'-':oaQuoteWon(amounts.reduce((sum,value)=>sum+value,0));
}
function oaQuoteHead(item,quote,title){
  const facts=[quote.number,quote.date].filter(value=>typeof value==='string'&&value);
  return `<div class="oa-quote-head"><h4 id="oa-quote-title-${oaDomId(item.id)}" tabindex="-1" data-oa-key="quote-title:${escape(item.id)}">${escape(title)}</h4>${facts.length?`<p class="oa-quote-number">${facts.map(value=>`<span>${escape(value)}</span>`).join('')}</p>`:''}</div>`;
}
// 확정된 금액 줄: 최종 검토와 승인 뒤 표시가 함께 쓴다
function oaQuoteAmounts(quote,amounts){
  const copy=OPS_APPROVALS_QUOTE_COPY,lines=quote&&quote.lines.length===amounts.length?quote.lines:null;
  const rows=lines?lines.map((line,index)=>`<div><dt>${escape(oaQuoteLineName(line))}<span>${escape(oaQuoteLineSpec(line))}</span></dt><dd>${escape(oaQuoteWon(amounts[index]))}</dd></div>`).join(''):'';
  return `<dl class="oa-quote-amounts">${rows}<div class="is-total"><dt>${copy.total}</dt><dd>${escape(oaQuoteWon(amounts.reduce((sum,value)=>sum+value,0)))}</dd></div></dl>`;
}
function oaQuoteActions(item,dis,idAttr){
  const copy=OPS_APPROVALS_QUOTE_COPY,quote=oaQuoteOf(item),draft=quote?oaQuoteDraft(item):null,id=escape(item.id);
  const reject=`<button type="button" class="btn" data-oa-action="reject" ${idAttr} data-oa-key="reject:${id}"${oaBusy(`reject:${item.id}`)}${dis}>${copy.exclude}</button>`;
  if(!draft)return `<p class="oa-quote-notice is-error" role="status">${copy.unavailable}</p><div class="oa-actions is-single">${reject}</div>`;
  const titleId=`oa-quote-title-${oaDomId(item.id)}`,notice=draft.notice?`<p class="oa-quote-notice" role="status">${escape(draft.notice)}</p>`:'';
  if(draft.preview){
    const preview=draft.preview;
    return `<section class="oa-quote is-review" aria-labelledby="${titleId}">${oaQuoteHead(item,quote,copy.preview)}
      ${oaQuoteAmounts(quote,preview.amounts)}
      ${preview.reply?`<p class="oa-quote-guide">${copy.replyReview}</p><div class="oa-quote-appendix">${escape(preview.reply)}</div>`:''}
      <div class="oa-quote-appendix">${escape(preview.appendix)}</div>
      <button type="button" class="btn oa-quote-download" data-oa-action="quote-download" ${idAttr} data-oa-key="quote-download:${id}">${copy.download}</button>
      <p class="oa-quote-notice">${copy.warn}</p></section>
      <div class="oa-actions oa-quote-final"><button type="button" class="btn primary" data-oa-action="quote-send" ${idAttr} data-oa-key="approve:${id}"${oaBusy(`approve:${item.id}`)}${dis}>${copy.send}</button><button type="button" class="btn" data-oa-action="quote-back" ${idAttr} data-oa-key="quote-back:${id}"${dis}>${copy.back}</button></div>`;
  }
  const lines=quote.lines.map((line,index)=>{
    const field=`oa-quote-${oaDomId(item.id)}-${index}`,bad=draft.checked[index]&&oaQuoteParse(draft.values[index])===null;
    return `<li class="oa-quote-line"><p class="oa-quote-name" id="${field}-name"><b>${escape(oaQuoteLineName(line))}</b><span>${escape(oaQuoteLineSpec(line))}</span></p>
      ${line.kind==='hotel'?`<p class="oa-quote-language">${copy.languageNotice}</p>`:''}
      <p class="oa-quote-recommend"><span>${copy.recommend}</span><b>${escape(oaQuoteWon(line.amount))}</b></p>
      <div class="oa-quote-field"><label for="${field}" id="${field}-label">${copy.price}</label><span class="oa-quote-input"><input id="${field}" type="text" inputmode="numeric" autocomplete="off" value="${escape(draft.values[index])}" data-oa-quote-input="${id}" data-oa-quote-index="${index}" data-oa-quote-fingerprint="${escape(item.fingerprint)}" data-oa-key="quote-input:${id}:${index}" aria-labelledby="${field}-name ${field}-label" aria-describedby="${field}-error" aria-invalid="${bad}"${dis?' readonly':''}><span>${copy.unit}</span></span></div>
      <p class="oa-quote-error" id="${field}-error" data-oa-quote-error="${index}" role="alert"${bad?'':' hidden'}>${copy.error}</p></li>`;
  }).join('');
  const field=`oa-quote-reply-${oaDomId(item.id)}`;
  const reply=!draft.base?'':draft.replyOpen
    ?`<div class="oa-feedback oa-quote-reply"><label for="${field}">${copy.reply}</label><textarea id="${field}" rows="10" maxlength="${OPS_APPROVALS_REPLY_MAX}" data-oa-quote-reply="${id}" data-oa-quote-fingerprint="${escape(item.fingerprint)}" data-oa-key="quote-reply:${id}" aria-describedby="${field}-help"${dis?' readonly':''}>${escape(draft.reply)}</textarea><p class="oa-quote-guide" id="${field}-help">${copy.replyHelp}</p><div class="oa-feedback-actions"><button type="button" class="btn small quiet" data-oa-action="quote-reply-reset" ${idAttr} data-oa-key="quote-reply-reset:${id}"${dis}>${copy.replyReset}</button></div></div>`
    :`<button type="button" class="btn small quiet oa-quote-reply-open" data-oa-action="quote-reply-open" ${idAttr} data-oa-key="quote-reply-open:${id}"${dis}>${copy.replyOpen}</button>`;
  return `<section class="oa-quote" aria-labelledby="${titleId}" data-oa-quote-form>${oaQuoteHead(item,quote,copy.header)}${notice}
    <p class="oa-quote-guide">${copy.instructions}</p><ul class="oa-quote-lines">${lines}</ul>
    <p class="oa-quote-total"><span>${copy.total}</span><output data-oa-quote-total>${escape(oaQuoteTotal(draft.values))}</output></p>${reply}
    ${draft.error?`<p class="oa-quote-notice is-error" role="alert">${escape(draft.error)}</p>`:''}</section>
    <div class="oa-actions"><button type="button" class="btn primary" data-oa-action="quote-preview" ${idAttr} data-oa-key="quote-preview:${id}"${oaBusy(`quote-preview:${item.id}`)}${dis}>${draft.error===copy.previewError?copy.previewRetry:copy.review}</button>${reject}</div>`;
}
// 승인한 견적의 대기 표시. 금액이 없는 결정(보내지 않기 포함)은 null을 돌려 기존 표시를 그대로 쓴다.
function oaQuoteDecided(item,pending,dis,idAttr){
  const copy=OPS_APPROVALS_QUOTE_COPY,amounts=pending.quoteAmounts;
  if(item.kind!=='inquiry-reply'||pending.decision!=='approve'||!Array.isArray(amounts)||!amounts.length||amounts.length>8||!amounts.every(oaQuoteAmountOk))return null;
  const locked=pending.canCancel===false;
  return `<div class="oa-decided oa-quote-decided" role="status"><p class="oa-decided-copy">${icon('check')}<span><b>${escape(oaDecisionLabel(item,pending))}</b>${locked?'':`<span class="oa-decided-reason">${copy.queued}</span>`}</span></p>${oaQuoteAmounts(oaQuoteOf(item),amounts)}${pending.quoteReply?`<p class="oa-quote-guide">${copy.replyDecided}</p><div class="oa-quote-appendix">${escape(pending.quoteReply)}</div>`:''}<p class="oa-locked">${locked?copy.recallUnavailable:copy.recallNotice}</p>${locked?'':`<button type="button" class="btn small quiet" data-oa-action="cancel" ${idAttr} data-oa-key="cancel:${escape(item.id)}"${oaBusy(`cancel:${item.id}`)}${dis}>${copy.recall}</button>`}</div>`;
}
// 화면을 다시 그려도 쓰던 금액 칸이나 답장 글 칸과 커서 자리를 지킨다
function oaQuoteCursor(){
  const field=document.activeElement;
  return field?.dataset?.oaQuoteInput||field?.dataset?.oaQuoteReply?{key:field.dataset.oaKey,start:field.selectionStart,end:field.selectionEnd,top:field.scrollTop}:null;
}
function oaQuoteRestoreCursor(cursor){
  if(!cursor)return;
  const key=typeof CSS!=='undefined'&&CSS.escape?CSS.escape(cursor.key):cursor.key;
  const field=document.querySelector?.(`[data-oa-root] [data-oa-key="${key}"]`);
  if(!field)return;
  if(document.activeElement!==field)field.focus?.({preventScroll:true});
  if(Number.isInteger(cursor.start))field.setSelectionRange?.(cursor.start,cursor.end);
  if(cursor.top)field.scrollTop=cursor.top;
}
// 금액 칸은 전체를 다시 그리지 않고 그 칸의 오류와 합계만 고친다. 여기서는 아무것도 보내지 않는다.
function oaQuoteInput(field,settled){
  opsApprovalsIdentity();
  const item=oaFindItem(String(field.dataset.oaQuoteInput||'')),index=Number(field.dataset.oaQuoteIndex);
  if(!item||oaGroup(item)!=='pending'||opsApprovals.busy===item.id)return;
  // 지문이 바뀌기 전에 그린 칸의 값은 새 견적에 적지 않는다
  if(field.dataset.oaQuoteFingerprint!==String(item.fingerprint))return;
  const draft=oaQuoteDraft(item);
  if(!draft||!Number.isSafeInteger(index)||index<0||index>=draft.values.length)return;
  const value=String(field.value??''),amount=oaQuoteParse(value);
  if(value!==draft.values[index]){draft.edited=true;draft.preview=null;}
  draft.values[index]=settled&&amount!==null?String(amount):value;
  if(field.value!==draft.values[index])field.value=draft.values[index];
  // 쓰는 도중에는 새 오류를 띄우지 않고, 칸을 떠나거나 최종 확인을 누를 때 알린다
  draft.checked[index]=amount===null&&(settled||draft.checked[index]);
  const form=field.closest?.('[data-oa-quote-form]'),error=form?.querySelector?.(`[data-oa-quote-error="${index}"]`),total=form?.querySelector?.('[data-oa-quote-total]');
  field.setAttribute?.('aria-invalid',String(draft.checked[index]));
  if(error)error.hidden=!draft.checked[index];
  if(total)total.textContent=oaQuoteTotal(draft.values);
}
// 답장 글은 쓰는 대로 적어만 둔다. 견적서와 함께 최종 확인을 다시 받아야 나간다
function oaQuoteReplyInput(field){
  opsApprovalsIdentity();
  const item=oaFindItem(String(field.dataset.oaQuoteReply||''));
  if(!item||oaGroup(item)!=='pending'||opsApprovals.busy===item.id||field.dataset.oaQuoteFingerprint!==String(item.fingerprint))return;
  const draft=oaQuoteDraft(item),value=String(field.value??'').slice(0,OPS_APPROVALS_REPLY_MAX);
  if(!draft?.base||value===draft.reply)return;
  draft.reply=value;draft.edited=true;draft.preview=null;
  // 글을 고치기 시작했으면 앞서 막힌 까닭은 거둔다
  if(draft.error){draft.error='';field.closest?.('[data-oa-quote-form]')?.querySelector?.('.oa-quote-notice.is-error')?.remove();}
}
// 답장 글 칸을 열거나, 처음 글로 되돌리고 닫는다
function oaQuoteReplyOpen(item,open){
  const draft=oaQuoteDraft(item);
  if(!draft?.base||opsApprovals.busy)return;
  draft.replyOpen=open;
  if(!open){draft.reply=draft.base;draft.preview=null;draft.error='';}
  opsApprovals.focus=`${open?'quote-reply':'quote-reply-open'}:${item.id}`;opsApprovalsPaint();
}
function oaQuotePreviewResult(value,amounts){
  const result=oaObj(value),pdf=result.pdfBase64;
  if(result.ok!==true||typeof result.appendix!=='string'||!result.appendix.trim()||result.filename!==OPS_APPROVALS_QUOTE_FILE)return null;
  if(typeof result.quoteProof!=='string'||!/^[0-9a-f]{64}$/i.test(result.quoteProof)||!oaQuoteSame(result.quoteAmounts,amounts))return null;
  // JVBERi0은 PDF 첫머리(%PDF-)다
  if(typeof pdf!=='string'||!pdf.startsWith('JVBERi0')||!/^[A-Za-z0-9+/]+={0,2}$/.test(pdf))return null;
  // 고친 답장 글이 실제로 달라졌을 때만 서버가 그 글과 표시를 함께 돌려준다
  const reply=result.replyBody===undefined?'':result.replyBody,replyProof=result.replyProof;
  if(typeof reply!=='string'||(reply||replyProof!==undefined)&&(!reply.trim()||typeof replyProof!=='string'||!/^[0-9a-f]{64}$/i.test(replyProof)))return null;
  return {amounts:amounts.slice(),appendix:result.appendix,pdfBase64:pdf,proof:result.quoteProof,reply,replyProof};
}
async function opsApprovalsQuotePreview(item){
  opsApprovalsIdentity();
  if(opsApprovals.busy||oaFindItem(item.id)!==item||oaGroup(item)!=='pending')return;
  const draft=oaQuoteDraft(item);
  if(!draft)return;
  const amounts=draft.values.map(oaQuoteParse),bad=amounts.indexOf(null);
  draft.preview=null;draft.error='';
  if(bad>=0){
    draft.checked=amounts.map(amount=>amount===null);
    opsApprovals.focus=`quote-input:${item.id}:${bad}`;opsApprovalsPaint();return;
  }
  draft.notice='';
  const user=opsApprovals.userId,values=draft.values.join('|'),reply=draft.reply;
  opsApprovals.busy=item.id;opsApprovals.busyKey=`quote-preview:${item.id}`;opsApprovalsPaint();
  let preview=null,stale=false,forbidden=false,wrong='';
  try{
    preview=oaQuotePreviewResult(await api('/api/ops-approvals/quote-preview',{id:item.id,fingerprint:item.fingerprint,quoteAmounts:amounts,...(draft.base&&reply!==draft.base?{replyBody:reply}:{})}),amounts);
  }catch(error){
    stale=error?.status===409;forbidden=error?.status===403&&error?.code==='SYNK_QUOTE_OWNER';
    // 고친 답장 글에 고칠 것이 있으면(금액, 다른 말, 긴 글) 서버가 무엇인지 말해 준다
    if(error?.code==='SYNK_QUOTE_REPLY')wrong=String(error.message||'');
  }
  opsApprovalsIdentity();
  if(user!==opsApprovals.userId)return;
  opsApprovals.busy='';opsApprovals.busyKey='';
  // 기다리는 사이 목록이 바뀌었으면 늦게 온 미리보기를 쓰지 않는다
  const current=oaFindItem(item.id),same=current&&oaGroup(current)==='pending'&&oaQuoteDraft(current)===draft&&draft.values.join('|')===values&&draft.reply===reply;
  if(same&&preview){draft.preview=preview;opsApprovals.focus=`quote-title:${item.id}`;}
  else{
    // 권한 없음(403)은 다시 해도 같으므로 다시 시도 안내 대신 소유자 안내를 보인다
    if(same){if(stale)draft.notice=OPS_APPROVALS_QUOTE_COPY.stale;else draft.error=wrong||(forbidden?OPS_APPROVALS_QUOTE_COPY.forbidden:OPS_APPROVALS_QUOTE_COPY.previewError);}
    opsApprovals.focus=`${same&&wrong?'quote-reply':'quote-preview'}:${item.id}`;
  }
  opsApprovalsPaint();
  if(!same||!preview)void opsApprovalsLoad({quiet:true});
}
function oaQuoteBack(item){
  const draft=oaQuoteDraft(item);
  if(!draft||opsApprovals.busy)return;
  draft.preview=null;
  opsApprovals.focus=`quote-input:${item.id}:0`;opsApprovalsPaint();
}
function oaQuoteDownload(item){
  const preview=oaQuoteDraft(item)?.preview;
  if(!preview)return;
  try{
    const raw=atob(preview.pdfBase64),bytes=new Uint8Array(raw.length);
    for(let index=0;index<raw.length;index+=1)bytes[index]=raw.charCodeAt(index);
    const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'})),link=document.createElement('a');
    link.href=url;link.download=OPS_APPROVALS_QUOTE_FILE;
    document.body.appendChild(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
  }catch{notify(OPS_APPROVALS_QUOTE_COPY.previewError);}
}
function oaActions(item){
  const group=oaGroup(item),busy=opsApprovals.busy===item.id,dis=busy||opsApprovals.loading&&!opsApprovals.data?' disabled':'',idAttr=`data-oa-id="${escape(item.id)}"`;
  if(group==='waiting'&&item.sentByHand)return `<div class="oa-decided" role="status"><p class="oa-decided-copy">${icon('check')}<span><b>직접 보냈어요</b><span class="oa-decided-reason">이미 나간 메일이라 되돌릴 수 없어요. 이 초안은 다시 나가지 않아요.</span></span></p></div>`;
  if(group==='waiting'&&item.pendingDecision){
    const pending=oaObj(item.pendingDecision);
    const quoted=oaQuoteDecided(item,pending,dis,idAttr);
    if(quoted)return quoted;
    const reason=pending.feedback?`<span class="oa-decided-reason">보낸 사유: ${oaEsc(pending.feedback)}</span>`:'';
    // PC가 받아 간 뒤에도 무엇을 어떤 사유로 보냈는지는 남겨 두고, 되돌리기 단추만 감춘다
    if(pending.canCancel===false)return `<div class="oa-decided" role="status"><p class="oa-decided-copy">${icon('check')}<span><b>${escape(oaDecisionLabel(item,pending))}</b>${reason}</span></p><p class="oa-locked">PC가 결정을 받아 처리하고 있어요. 이제는 되돌릴 수 없어요.</p></div>`;
    return `<div class="oa-decided" role="status"><p class="oa-decided-copy">${icon('check')}<span><b>${escape(oaDecisionLabel(item,pending))}</b>, 다음 PC 동기화에서 실행됩니다.${reason}</span></p><button type="button" class="btn small quiet" data-oa-action="cancel" ${idAttr} data-oa-key="cancel:${escape(item.id)}"${oaBusy(`cancel:${item.id}`)}${dis}>되돌리기</button></div>`;
  }
  if(group==='waiting')return '<p class="oa-locked">PC가 결정을 받아 처리하고 있어요. 이제는 되돌릴 수 없어요.</p>';
  if(group==='active')return '<p class="oa-locked">PC에서 처리하고 있어요. 끝나면 결과가 이곳에 나타나요.</p>';
  if(group!=='pending')return '';
  if(oaQuoteCard(item))return oaQuoteActions(item,dis,idAttr);
  if(item.kind==='preview-approval'){
    const meta=oaObj(item.meta),choices=oaList(meta.choices).map(oaObj).filter(choice=>Number.isSafeInteger(choice.index)&&choice.name);
    const picks=choices.length>1?`<div class="oa-choices" role="group" aria-label="후보 고르기">${choices.map(choice=>{
      const recommended=meta.recommended&&String(meta.recommended)===String(choice.name)?'<span class="oa-recommended">추천</span>':'';
      const thumb=oaChoiceThumb(item,choice);
      return `<button type="button" class="oa-choice${thumb?' has-thumb':''}" data-oa-action="choose" ${idAttr} data-oa-choice="${choice.index}" data-oa-key="choose:${escape(item.id)}:${choice.index}"${oaBusy(`choose:${item.id}:${choice.index}`)}${dis}><span class="oa-choice-name">${oaEsc(choice.name)}${recommended}</span>${choice.description?`<span class="oa-choice-desc">${oaEsc(choice.description)}</span>`:''}${thumb}</button>`;
    }).join('')}</div>`:'';
    // 실물 시안(미디어)이 붙은 카드는 판이 단추 글을 주지 않았을 때 「좋아, 그대로 진행」과 「수정 요청」을 쓴다
    const media=oaMedia(item).length>0;
    const open=opsApprovals.feedbackOpen===item.id,fieldId=`oa-feedback-${oaDomId(item.id)}`;
    const form=open?`<div class="oa-feedback"><label for="${fieldId}">${media?'수정할 내용을 적어 주세요':'다시 요청할 이유를 적어 주세요'}</label><textarea id="${fieldId}" rows="3" maxlength="${OPS_APPROVALS_FEEDBACK_MAX}" data-oa-feedback="${escape(item.id)}" data-oa-key="feedback:${escape(item.id)}" placeholder="${escape(OPS_APPROVALS_FEEDBACK_HINT)}">${escape(opsApprovals.feedback[item.id]||'')}</textarea><div class="oa-feedback-actions"><button type="button" class="btn small quiet" data-oa-action="feedback-cancel" ${idAttr}${dis}>그만두기</button><button type="button" class="btn small primary" data-oa-action="feedback-send" ${idAttr} data-oa-key="feedback-send:${escape(item.id)}"${oaBusy(`feedback-send:${item.id}`)}${dis}>${media?'수정 요청 보내기':'다시 요청 보내기'}</button></div></div>`:'';
    const again=`<button type="button" class="btn" aria-expanded="${open}" data-oa-action="feedback-open" ${idAttr} data-oa-key="feedback-open:${escape(item.id)}"${dis}>${oaEsc(item.noLabel||(media?'수정 요청':choices.length>1?'모두 다시 요청':'다시 요청'))}</button>`;
    if(choices.length>1)return `${picks}<div class="oa-actions">${again}</div>${form}`;
    return `<div class="oa-actions"><button type="button" class="btn primary" data-oa-action="approve" ${idAttr} data-oa-key="approve:${escape(item.id)}"${oaBusy(`approve:${item.id}`)}${dis}>${oaEsc(item.okLabel||(media?'좋아, 그대로 진행':'좋아'))}</button>${again}</div>${form}`;
  }
  const [okLabel,noLabel]=oaButtonLabels(item);
  if(item.kind==='sales-outreach'){
    const open=opsApprovals.feedbackOpen===item.id,fieldId=`oa-feedback-${oaDomId(item.id)}`;
    const form=open?`<div class="oa-feedback"><label for="${fieldId}">고칠 점을 한 줄로 적어 주세요. 그 한 줄로 글을 다시 써서 다음 묶음에 올려요</label><textarea id="${fieldId}" rows="2" maxlength="${OPS_APPROVALS_FEEDBACK_MAX}" data-oa-feedback="${escape(item.id)}" data-oa-key="feedback:${escape(item.id)}" placeholder="예: 첫 문장을 더 짧게, 과정 이름은 빼 주세요">${escape(opsApprovals.feedback[item.id]||'')}</textarea><div class="oa-feedback-actions"><button type="button" class="btn small quiet" data-oa-action="feedback-cancel" ${idAttr}${dis}>그만두기</button><button type="button" class="btn small primary" data-oa-action="feedback-send" ${idAttr} data-oa-key="feedback-send:${escape(item.id)}"${oaBusy(`feedback-send:${item.id}`)}${dis}>고칠 점 보내기</button></div></div>`:'';
    return `<div class="oa-actions is-three"><button type="button" class="btn primary" data-oa-action="approve" ${idAttr} data-oa-key="approve:${escape(item.id)}"${oaBusy(`approve:${item.id}`)}${dis}>${oaEsc(okLabel)}</button><button type="button" class="btn" aria-expanded="${open}" data-oa-action="feedback-open" ${idAttr} data-oa-key="feedback-open:${escape(item.id)}"${dis}>고칠 점</button><button type="button" class="btn quiet" data-oa-action="reject" ${idAttr} data-oa-key="reject:${escape(item.id)}"${oaBusy(`reject:${item.id}`)}${dis}>${oaEsc(noLabel)}</button></div>${form}`;
  }
  // 문의 답장은 고쳐서도 보낼 수 있다. 시험 카드는 이어진 문의가 기능 점검 행이라 두지 않는다
  const edit=item.kind==='inquiry-reply'&&oaObj(item.meta).test!==true&&typeof crmOpenInquirySendModal==='function';
  if(edit)return `<div class="oa-actions is-three"><button type="button" class="btn primary" data-oa-action="approve" ${idAttr} data-oa-key="approve:${escape(item.id)}"${oaBusy(`approve:${item.id}`)}${dis}>${oaEsc(okLabel)}</button><button type="button" class="btn" data-oa-action="edit" ${idAttr} data-oa-key="edit:${escape(item.id)}"${oaBusy(`edit:${item.id}`)}${dis}>고쳐서 보내기</button><button type="button" class="btn quiet" data-oa-action="reject" ${idAttr} data-oa-key="reject:${escape(item.id)}"${oaBusy(`reject:${item.id}`)}${dis}>${oaEsc(noLabel)}</button></div>`;
  return `<div class="oa-actions"><button type="button" class="btn primary" data-oa-action="approve" ${idAttr} data-oa-key="approve:${escape(item.id)}"${oaBusy(`approve:${item.id}`)}${dis}>${oaEsc(okLabel)}</button><button type="button" class="btn" data-oa-action="reject" ${idAttr} data-oa-key="reject:${escape(item.id)}"${oaBusy(`reject:${item.id}`)}${dis}>${oaEsc(noLabel)}</button></div>`;
}
function opsApprovalsCard(item){
  const group=oaGroup(item),when=oaWhen(item.updatedAt||item.createdAt);
  // 금액 입력이나 미리보기 중인 견적 카드에서 판이 보낸 정해진 안내 한 문장만 해요체로 바꿔 보인다
  const summary=group==='pending'&&oaQuoteOf(item)&&item.summary==='금액을 확인하고 승인하면 고객용 견적서와 답장을 한 통으로 보냅니다.'?OPS_APPROVALS_QUOTE_COPY.summary:item.summary;
  return `<article class="oa-card is-${group}" data-oa-card="${escape(item.id)}" aria-labelledby="oa-title-${oaDomId(item.id)}"${opsApprovals.busy===item.id?' aria-busy="true"':''}>
    <div class="oa-card-meta"><span class="oa-kind" data-kind="${escape(item.kind)}">${escape(OPS_APPROVALS_KIND_LABELS[item.kind]||'기타')}</span>${oaStatusBadge(item)}${when?`<time class="oa-time" datetime="${escape(item.updatedAt||item.createdAt)}">${escape(when)}</time>`:''}</div>
    <h3 class="oa-card-title" id="oa-title-${oaDomId(item.id)}">${oaEsc(item.title)}</h3>
    ${summary?`<p class="oa-card-summary">${oaEsc(summary)}</p>`:''}
    ${oaFacts(item)}${oaNotes(item)}${oaFiles(item)}${oaDetail(item)}
    ${oaLink(item)?`<div class="oa-links">${oaLink(item)}</div>`:''}
    ${oaResults(item)}
    ${oaPreview(item)}
    <div class="oa-card-actions" data-oa-actions>${oaActions(item)}</div>
  </article>`;
}
function opsApprovalsEmpty(){
  const filter=opsApprovals.filter;
  if(filter==='pending'||filter==='all')return '<div class="oa-empty" data-ws-state="clear"><b>지금 결정할 항목이 없어요.</b><p>새 승인 요청이 오면 이곳에 바로 나타나요.</p></div>';
  if(filter==='done')return '<div class="oa-empty" data-ws-state="empty"><b>아직 끝난 항목이 없어요.</b><p>처리가 끝나면 결과가 이곳에 쌓여요.</p></div>';
  return '<div class="oa-empty" data-ws-state="empty"><b>이 종류에는 보여 드릴 항목이 없어요.</b><p>다른 종류를 골라 보세요.</p></div>';
}
function opsApprovalsStaleNote(now=Date.now()){
  return oaStale(now)?'<p class="oa-stale" role="status"><b>PC 동기화가 24시간 넘게 멈춰 있어요.</b> 보통 답장은 지금 눌러도 바로 나가요. 견적 답장과 다른 결정은 PC가 켜져 동기화한 뒤에 실행돼요.</p>':'';
}
// 목록 밖에 남은 결정: 판에서 줄이 빠져 PC에 아직 전하지 못한 결정을 알리고, 전하기 전이면 되돌릴 수 있게 한다.
function oaOrphans(){return oaList(opsApprovals.data?.orphanedDecisions).map(oaObj).filter(entry=>typeof entry.id==='string'&&entry.id&&typeof entry.decisionId==='string'&&entry.decisionId);}
function opsApprovalsOrphaned(now=Date.now()){
  const rows=oaOrphans();
  if(!rows.length)return '';
  const dis=opsApprovals.busy?' disabled':'';
  const lines=rows.map(entry=>{
    const label=OPS_APPROVALS_KIND_LABELS[entry.kind]||'승인 항목',when=oaWhen(entry.decidedAt),ago=oaAgo(entry.decidedAt,now);
    const at=when?`${escape(when)}에 결정${ago?` (${escape(ago)})`:''}`:'결정 시각을 알 수 없어요';
    const title=oaEsc(entry.title||entry.id);
    // 되돌릴 수 있는 결정만 단추를 둔다. PC가 이미 받아 간 결정에는 되돌릴 수 있다는 말을 쓰지 않는다.
    const tail=entry.canCancel===true
      ?`<span>항목이 다시 올라오면 전해져요</span><button type="button" class="btn small quiet" data-oa-action="cancel-orphan" data-oa-id="${escape(entry.id)}" data-oa-decision-id="${escape(entry.decisionId)}" data-oa-key="cancel-orphan:${escape(entry.decisionId)}" aria-label="${title} 결정 되돌리기"${oaBusy(`cancel-orphan:${entry.decisionId}`)}${dis}>되돌리기</button>`
      :'<span>PC가 이미 받아 처리 중이에요</span>';
    return `<li><span><b>${escape(label)}</b> ${title}, ${at}</span>${tail}</li>`;
  }).join('');
  return `<section class="oa-orphaned" role="status"><p><b>목록에서 빠진 결정이 ${oaCount(rows.length)}건 있어요.</b></p><ul>${lines}</ul></section>`;
}
async function opsApprovalsCancelOrphan(id,decisionId){
  if(opsApprovals.busy||!oaOrphans().some(entry=>entry.id===id&&entry.decisionId===decisionId&&entry.canCancel===true))return;
  opsApprovals.busy=id;opsApprovals.busyKey=`cancel-orphan:${decisionId}`;opsApprovalsPaint();
  try{
    await api('/api/ops-approvals/cancel',{id,decisionId});
    opsApprovals.data.orphanedDecisions=oaOrphans().filter(entry=>entry.decisionId!==decisionId);
    opsApprovals.focus='refresh';
    notify('결정을 되돌렸어요.');
  }catch(error){
    notify(error?.message||'되돌리지 못했어요. 새로고침해 주세요.');
  }finally{
    opsApprovals.busy='';opsApprovals.busyKey='';opsApprovalsPaint();
    void opsApprovalsLoad({quiet:true});
  }
}
// 고객이 수락한 견적(2026-12-15): 서버가 소유자에게만 주는 quoteAcceptances를 목록 위에 접힌 줄로 보인다.
// 계좌가 준비되기 전이라 결제 요청, 입금 확인, 발송 단추는 두지 않는다. 고객의 이전 승인 내역, 링크, 추천 금액, 연락처는 받지도 보이지도 않는다.
// 문구는 네온 확정표의 owner 칸 그대로이고, 서버 값은 원문 그대로 이스케이프만 한다.
const OPS_APPROVALS_ACCEPT_COPY={heading:'고객이 수락한 견적',waiting:'계좌 안내 대기',draft:'결제 안내 초안',when:'수락 일시',
  guide:'사업자 계좌 준비 중에는 결제 요청과 입금 확인을 하지 않으며 결제가 자동 시작되거나 초안이 자동 발송되지 않아요. 수정 요청 시 기존 문의를 먼저 닫아야 전용 링크가 만료돼요. 닫아도 수락 기록은 삭제되지 않고 남지만 초안과 함께 승인함 목록에서 사라지니 일반 종결은 주의해 주세요.',
  more:'최근 {n}건 표시',error:'수락 기록을 모두 확인하지 못했어요. 잠시 후 새로고침해 주세요.',accepted:'고객에게 표시된 안내',total:'합계'};
const OPS_APPROVALS_ACCEPT_LANGS=['ko','en','mn','ru'];
const OPS_APPROVALS_ACCEPT_MAX=50;
const oaAcceptText=(value,max=4000)=>typeof value==='string'&&value.length<=max;
const oaAcceptFilled=(value,max)=>oaAcceptText(value,max)&&value.trim()!=='';
function oaAcceptRaw(){const raw=opsApprovals.data?.quoteAcceptances;return raw&&typeof raw==='object'&&!Array.isArray(raw)?raw:null;}
// 알아보는 모양의 수락 기록만 쓰고, 화면에 필요한 칸만 골라 옮긴다
function oaAcceptItems(raw){
  return oaList(raw?.items).map(oaObj).filter(item=>oaAcceptFilled(item.number,64)&&oaAcceptFilled(item.total,64)
    &&oaAcceptFilled(item.acceptedAt,64)&&Number.isFinite(Date.parse(item.acceptedAt))&&oaAcceptText(item.notice)&&oaAcceptText(item.guidance)
    &&Array.isArray(item.lines)&&item.lines.length>0&&item.lines.length<=100
    &&item.lines.every(line=>line&&typeof line==='object'&&['title','scope','price'].every(key=>oaAcceptText(line[key]))))
    .slice(0,OPS_APPROVALS_ACCEPT_MAX)
    .map(item=>({key:`${item.number}|${item.acceptedAt}`,number:item.number,total:item.total,acceptedAt:item.acceptedAt,
      lang:OPS_APPROVALS_ACCEPT_LANGS.includes(item.lang)?item.lang:'',notice:item.notice,guidance:item.guidance,
      lines:item.lines.map(line=>({title:line.title,scope:line.scope,price:line.price}))}));
}
function oaAcceptPrune(){
  const keys=new Set(oaAcceptItems(oaAcceptRaw()).map(item=>item.key));
  for(const key of [...opsApprovals.acceptsOpen])if(!keys.has(key))opsApprovals.acceptsOpen.delete(key);
}
// 수락 일시는 한국 시간으로 적고 시간대 이름을 함께 붙인다
function oaAcceptWhen(iso){
  const ms=Date.parse(iso||'');if(!Number.isFinite(ms))return '';
  try{return new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'long',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZoneName:'short'}).format(ms);}
  catch{return `${oaWhen(iso)} UTC+9`;}
}
function oaAcceptItem(item){
  const copy=OPS_APPROVALS_ACCEPT_COPY,lang=item.lang?` lang="${escape(item.lang)}"`:'';
  const rows=item.lines.map(line=>`<div><dt><span class="oa-accept-line-title"${lang}>${escape(line.title)}</span>${line.scope.trim()?`<span class="oa-accept-line-scope"${lang}>${escape(line.scope)}</span>`:''}</dt><dd>${escape(line.price)}</dd></div>`).join('');
  return `<li><details class="oa-accept" data-oa-accept="${escape(item.key)}"${opsApprovals.acceptsOpen.has(item.key)?' open':''}>
    <summary class="oa-accept-summary">
      <span class="oa-accept-number">${escape(item.number)}</span>
      <span class="oa-accept-fact"><span class="oa-accept-label">${copy.total}</span><b class="oa-accept-total">${escape(item.total)}</b></span>
      <span class="oa-accept-fact"><span class="oa-accept-label">${copy.when}</span><time datetime="${escape(item.acceptedAt)}">${escape(oaAcceptWhen(item.acceptedAt))}</time></span>
      <span class="oa-accept-badge">${copy.waiting}</span>
    </summary>
    <div class="oa-accept-body">
      <dl class="oa-accept-lines">${rows}<div class="is-total"><dt>${copy.total}</dt><dd>${escape(item.total)}</dd></div></dl>
      <section class="oa-accept-block is-draft"><h3>${copy.draft}</h3><p class="oa-accept-text"${lang}>${escape(item.notice)}</p></section>
      <section class="oa-accept-block is-shown"><h3>${copy.accepted}</h3><p class="oa-accept-text"${lang}>${escape(item.guidance)}</p></section>
    </div>
  </details></li>`;
}
function opsApprovalsAccepts(){
  const given=opsApprovals.data?.quoteAcceptances;
  if(given===undefined||given===null)return '';
  const raw=oaAcceptRaw();
  // 응답은 있으나 모양이 어긋나면(total, items 개수, 항목 칸, error 유형) 이전 결과와 수치를 숨기고 오류 안내만 보인다
  const shaped=Boolean(raw)&&Number.isSafeInteger(raw.total)&&raw.total>=0&&typeof raw.error==='boolean'
    &&Array.isArray(raw.items)&&raw.items.length===Math.min(raw.total,OPS_APPROVALS_ACCEPT_MAX)
    &&oaAcceptItems(raw).length===raw.items.length;
  // 새로고침이 실패하면(opsApprovals.error) 이전에 받은 수락 목록을 그대로 두지 않고 오류 안내로 바꾼다
  const copy=OPS_APPROVALS_ACCEPT_COPY,total=shaped?raw.total:0;
  const failed=!shaped||raw.error===true||(Boolean(opsApprovals.error)&&total>0);
  if(!failed&&!total)return '';
  // 불완전한 조회면 이전 목록을 남기지 않고 안내만 보인다
  const items=failed?[]:oaAcceptItems(raw);
  const more=!failed&&total>items.length&&items.length?`<p class="oa-accepts-more">${escape(copy.more.replace('{n}',oaCount(items.length)))}</p>`:'';
  return `<section class="oa-accepts" aria-labelledby="oa-accepts-title" data-oa-accepts>
    <h2 class="oa-accepts-title" id="oa-accepts-title">${copy.heading}${failed?'':`<span class="oa-accepts-count">${oaCount(total)}</span>`}</h2>
    <p class="oa-accepts-guide">${copy.guide}</p>
    ${failed?`<p class="oa-accepts-error" role="alert">${copy.error}</p>`:''}${more}
    ${items.length?`<ul class="oa-accepts-list">${items.map(oaAcceptItem).join('')}</ul>`:''}
  </section>`;
}
function opsApprovalsBody(now=Date.now()){
  const data=opsApprovals.data;
  opsApprovals.renderedStale=oaStale(now);
  const error=opsApprovals.error?`<p class="oa-error" role="alert">${escape(opsApprovals.error)}</p>`:'';
  if(!data)return `${error}${opsApprovals.loading?'<p class="oa-loading" role="status">운영 승인함을 불러오는 중이에요.</p>':''}`;
  if(!data.hasSnapshot)return `${error}${opsApprovalsAccepts()}<div class="oa-empty is-first" data-ws-state="empty"><b>아직 PC에서 올라온 승인 목록이 없어요.</b><p>PC가 다음에 동기화하면 홈페이지 문의 답장, 릴스 댓글 DM, 서버 대기 패치, 영업 첫 연락과 팔로업, 시안 승인이 이곳에 나타나요.</p></div>`;
  const list=oaFiltered();
  return `${error}${oaQuoteLostHtml()}${opsApprovalsAccepts()}<div data-oa-stale>${opsApprovalsStaleNote(now)}</div>${opsApprovalsStats()}<div data-oa-handoff>${opsApprovalsHandoff(now)}</div>${opsApprovalsFilters()}${opsApprovalsOrphaned(now)}${opsApprovalsBatchBar()}
    <div class="oa-list" data-oa-list>${list.length?list.map(opsApprovalsCard).join(''):opsApprovalsEmpty()}</div>`;
}
function opsApprovalsPage(){
  opsApprovalsIdentity();
  if(!opsApprovalsAllowed())return '';
  ensureOpsApprovals();
  const now=Date.now();
  const html=`<section class="ops-approvals" aria-labelledby="oa-title" data-oa-root>
    <header class="oa-head">
      <div class="oa-head-copy">
        <p class="oa-eyebrow">관리자 전용</p>
        <h1 id="oa-title">운영 승인함</h1>
        <p class="oa-desc">홈페이지 문의 답장, 릴스 댓글 DM, 서버 대기 패치, 영업 첫 연락과 팔로업, 시안 승인을 이곳에서 한 번에 확인하고 결정합니다. 상위 25% 후속 제안도 이곳에 함께 모여요.</p>
      </div>
      <div class="oa-head-actions"><span data-oa-status>${opsApprovalsStatus(now)}</span><button type="button" class="btn small" data-oa-action="scan-hits" data-oa-key="scan-hits"${oaScanDisabled()?' disabled':''}>상위 25% 지금 찾기</button><button type="button" class="btn small" data-oa-action="refresh" data-oa-key="refresh"${opsApprovals.loading?' disabled':''}>${icon('refresh')}새로고침</button></div>
    </header>
    <div data-oa-body>${opsApprovalsBody(now)}</div>
  </section>`;
  // 본문을 그린 뒤 같은 now로 예약한다(renderedStale이 이번에 그린 상태를 가리킨다)
  opsApprovalsScheduleStale(now);
  // 워크스페이스 전체가 다시 그려질 때도 쓰던 금액 칸으로 돌아온다
  const cursor=oaQuoteCursor();
  if(cursor)queueMicrotask(()=>oaQuoteRestoreCursor(cursor));
  return html;
}

function opsApprovalsPaint(){
  const now=Date.now();
  opsApprovalsPaintBadges();
  const root=document.querySelector?.('[data-oa-root]');
  // 탭을 떠났으면 타이머를 치우고, 탭에 있으면 본문을 그린 뒤 24시간이 되는 순간에 맞춰 다시 예약한다(그릴 때와 같은 now를 쓴다)
  if(!root||state.tab!=='ops-approvals'){opsApprovalsScheduleStale(now);return;}
  // 답장 글을 한글로 치는 도중에 칸을 갈면 글자가 겹쳐 남는다(「한」이 「하한」이 된다). 그 글자를 다 친 뒤에 한 번 그린다
  if(typeof workspaceRepaint!=='undefined'&&workspaceRepaint.composing&&root.contains?.(workspaceRepaint.composing)){opsApprovals.repaint=true;return;}
  const active=document.activeElement,activeKey=root.contains?.(active)?active?.dataset?.oaKey||'':'';
  const cursor=activeKey?oaQuoteCursor():null;
  const status=root.querySelector('[data-oa-status]'),body=root.querySelector('[data-oa-body]'),refresh=root.querySelector('.oa-head-actions [data-oa-action="refresh"]'),scan=root.querySelector('.oa-head-actions [data-oa-action="scan-hits"]');
  if(status)status.innerHTML=opsApprovalsStatus(now);
  if(body)body.innerHTML=opsApprovalsBody(now);
  else opsApprovals.renderedStale=oaStale(now);
  opsApprovalsScheduleStale(now);
  if(refresh)refresh.disabled=opsApprovals.loading;
  if(scan)scan.disabled=oaScanDisabled();
  const want=opsApprovals.focus||activeKey;opsApprovals.focus='';
  if(want){
    const target=root.querySelector(`[data-oa-key="${typeof CSS!=='undefined'&&CSS.escape?CSS.escape(want):want}"]`);
    if(target&&!target.disabled)target.focus?.({preventScroll:true});
    // 답장 글 칸을 새로 열거나 까닭을 읽고 돌아오면 글 끝에서 이어 쓴다
    if(target?.dataset?.oaQuoteReply)target.setSelectionRange?.(target.value.length,target.value.length);
    if(cursor&&cursor.key===want)oaQuoteRestoreCursor(cursor);
  }
}

// 카드 안 영상을 보던 중이면(재생 중이거나 앞으로 감은 영상) 카드 전체를 다시 그리지 않고 펼침 칸이나 결정 칸만 바꿔 영상을 살린다.
// 영상이 없거나 문서에서 카드를 못 찾으면 false를 돌려주고, 부르는 쪽이 평소처럼 전체를 다시 그린다.
function oaCardHasLiveVideo(card){
  return [...(card.querySelectorAll?.('video')||[])].some(video=>!video.paused||Number(video.currentTime)>0);
}
function oaPatchCard(item,part){
  const root=document.querySelector?.('[data-oa-root]');
  if(!root||state.tab!=='ops-approvals')return false;
  const safe=value=>typeof CSS!=='undefined'&&CSS.escape?CSS.escape(value):String(value).replace(/["\\]/g,'');
  const card=root.querySelector?.(`[data-oa-card="${safe(item.id)}"]`);
  if(!card||!oaCardHasLiveVideo(card))return false;
  if(part==='detail'){
    const host=card.querySelector('.oa-detail');
    if(!host)return false;
    host.outerHTML=oaDetail(item);
  }else{
    const host=card.querySelector('[data-oa-actions]');
    if(!host)return false;
    host.innerHTML=oaActions(item);
  }
  const want=opsApprovals.focus;opsApprovals.focus='';
  if(want){
    const target=card.querySelector(`[data-oa-key="${safe(want)}"]`);
    if(target&&!target.disabled)target.focus?.({preventScroll:true});
  }
  return true;
}

// 상위 25% 지금 찾기: 서버가 72시간 성과에서 후속 제안을 새로 만들게 한 뒤 목록을 다시 읽는다.
function oaScanDisabled(){return opsApprovals.scanning||Boolean(opsApprovals.busy)||opsApprovals.loading&&!opsApprovals.data;}
async function opsApprovalsScanHits(){
  if(opsApprovals.scanning||opsApprovals.busy)return;
  opsApprovals.scanning=true;opsApprovalsPaint();
  try{
    const result=oaObj(await api('/api/ops-approvals/scan-hits',{}));
    const created=Math.max(0,Number(result.created)||0);
    notify(created>0?`상위 25% 후속 제안 ${oaCount(created)}건을 찾았어요.`:'새로 찾은 상위 25% 후속 제안이 없어요.');
  }catch(error){
    notify(error?.message||'상위 25% 후속 제안을 찾지 못했어요. 잠시 뒤에 다시 해 주세요.');
  }finally{
    // 성공과 실패 모두 누른 단추로 초점을 돌려준다
    opsApprovals.scanning=false;opsApprovals.focus='scan-hits';opsApprovalsPaint();
    void opsApprovalsLoad({quiet:Boolean(opsApprovals.data)});
  }
}

// 「모두 승인」(12-14): 「영업 첫 연락」 거르개 안의 결정 전 카드. 묶음 날이 달라도 함께 승인한다.
// 다른 종류가 섞인 목록에서는 한 번에 승인하지 않고 거르개로 이끌며, 고칠 점을 적고 있는 카드는 빼 둔다(12-14 Fable 화면 검수).
function oaBatchPending(list){return list.filter(item=>item.kind==='sales-outreach'&&oaGroup(item)==='pending'&&!item.pendingDecision&&!item.pcReceived);}
function oaFeedbackDrafting(item){return opsApprovals.feedbackOpen===item.id||Boolean(String(opsApprovals.feedback[item.id]||'').trim());}
function oaBatchTargets(){return opsApprovals.filter==='sales-outreach'?oaBatchPending(oaFiltered()).filter(item=>!oaFeedbackDrafting(item)):[];}
function opsApprovalsBatchBar(){
  const pending=oaBatchPending(oaFiltered());
  // 묶음 승인 뒤의 사정(빼 둔 장, 못 한 장, 언제 나가는지)은 줄바꿈이 되는 이 줄에 남긴다. 되돌리기 알림은 한 줄이라 휴대폰에서 잘린다(12-15 Fable 화면 F3)
  const note=opsApprovals.filter==='sales-outreach'&&opsApprovals.batchNote?`<p class="oa-batch-note" role="status">${escape(opsApprovals.batchNote)}</p>`:'';
  if(!pending.length)return note;
  if(opsApprovals.filter!=='sales-outreach')
    return `<div class="oa-batch is-hint" role="group" aria-label="영업 첫 연락 묶음"><p><b>영업 첫 연락 ${oaCount(pending.length)}장</b><span>첫 연락만 모아 한 장씩 읽고 한 번에 승인할 수 있어요.</span></p><button type="button" class="btn" data-oa-action="filter" data-oa-filter="sales-outreach" data-oa-key="batch-open">첫 연락만 보기</button></div>`;
  const targets=oaBatchTargets(),drafting=pending.length-targets.length;
  const busy=opsApprovals.busy==='batch',dis=opsApprovals.busy||!targets.length?' disabled':'';
  const days=[...new Set(targets.map(item=>oaObj(item.meta).batch).filter(Boolean))].sort().map(oaDay);
  return `<div class="oa-batch" role="group" aria-label="영업 첫 연락 한 번에 승인"><p><b>영업 첫 연락 ${oaCount(targets.length)}장</b><span>${days.length?`${escape(days.join(', '))} 묶음. `:''}한 장씩 읽고 고칠 곳이 없으면 한 번에 승인하세요.${drafting?` 고칠 점을 적고 있는 ${oaCount(drafting)}장은 빼요.`:''}</span></p><button type="button" class="btn primary" data-oa-action="batch-approve" data-oa-key="batch-approve"${busy?' aria-busy="true"':''}${dis}>모두 승인</button></div>${note}`;
}
async function opsApprovalsBatchApprove(){
  if(opsApprovals.busy)return;
  const targets=oaBatchTargets();
  if(!targets.length)return;
  const drafting=oaBatchPending(oaFiltered()).length-targets.length;
  const draftingText=drafting?`고칠 점을 적고 있는 ${drafting}장은 빼 두었어요. `:'';
  opsApprovals.batchNote='';opsApprovals.busy='batch';opsApprovals.busyKey='batch-approve';opsApprovalsPaint();
  const done=[];let skipped=0;
  try{
    for(let at=0;at<targets.length;at+=50){
      const chunk=targets.slice(at,at+50);
      const result=await api('/api/ops-approvals/decide-batch',{kind:'sales-outreach',items:chunk.map(item=>({id:item.id,fingerprint:item.fingerprint}))});
      for(const decided of oaList(result?.approved).map(oaObj)){
        const item=chunk.find(entry=>entry.id===decided.id);
        if(item&&decided.decisionId){item.pendingDecision={decisionId:decided.decisionId,decision:'approve',choiceIndex:null,feedback:'',decidedAt:decided.decidedAt,decidedBy:decided.decidedBy,canCancel:true};done.push(item);}
      }
      skipped+=oaList(result?.skipped).length;
    }
    // 한 장도 승인하지 못했으면 보낸다는 말을 붙이지 않는다(12-14 카본 화면 검수)
    if(!done.length)notify(`승인한 카드가 없어요.${skipped?` ${skipped}장은 그 사이 바뀌어 빼 두었어요.`:''} 새로고침해 다시 확인해 주세요.`);
    else{opsApprovals.batchNote=`${skipped?`${skipped}장은 그 사이 바뀌어 빼 두었어요. `:''}${draftingText}승인한 ${done.length}장은 다음 PC 동기화에서 보내요.`;oaBatchDoneToast(done,`${done.length}장을 승인했어요`);}
  }catch(error){
    // 앞 50장이 이미 승인됐으면 그 사실과 되돌리기를 함께 보인다
    if(done.length){opsApprovals.batchNote=`${done.length}장은 승인했고 나머지는 승인하지 못했어요. 새로고침한 뒤 남은 카드를 다시 승인해 주세요.`;oaBatchDoneToast(done,`${done.length}장만 승인했어요`);}
    else notify(error?.message||'한 번에 승인하지 못했어요. 새로고침한 뒤 다시 해 주세요.');
  }finally{
    // 키보드 초점: 묶음 줄이 남으면 「모두 승인」으로, 모두 승인돼 줄이 사라지면 첫 카드의 되돌리기로 간다
    opsApprovals.busy='';opsApprovals.busyKey='';
    opsApprovals.focus=done.length&&!oaBatchTargets().length?`cancel:${done[0].id}`:'batch-approve';
    opsApprovalsPaint();
    void opsApprovalsLoad({quiet:true});
  }
}
function oaBatchDoneToast(done,text){
  if(typeof wsOfficeToast==='function')wsOfficeToast(text,{label:'모두 되돌리기',run:()=>{void opsApprovalsBatchUndo(done);}});
  else notify(text);
}
// 묶음 승인을 되돌린다. 카드에서 먼저 되돌린 장, PC가 이미 받아 간 장, 연결이 안 돼 못 되돌린 장을 나눠 알린다.
async function opsApprovalsBatchUndo(items){
  if(opsApprovals.busy){notify('다른 결정을 처리하는 중이라 모두 되돌리지 못했어요. 카드에서 하나씩 되돌려 주세요.');return;}
  opsApprovals.batchNote='';opsApprovals.busy='batch';opsApprovals.busyKey='batch-approve';opsApprovalsPaint();
  let undone=0,already=0,received=0,failed=0;
  try{
    for(const item of items){
      const pending=oaObj(item.pendingDecision);
      if(!pending.decisionId){already++;continue;}
      try{await api('/api/ops-approvals/cancel',{id:item.id,decisionId:pending.decisionId});item.pendingDecision=null;undone++;}
      catch(error){
        if(error?.code==='SYNK_OPS_NO_DECISION'){item.pendingDecision=null;already++;}
        else if(error?.code==='SYNK_OPS_RECEIVED'||error?.code==='SYNK_OPS_OUTREACH_SENDING')received++;
        else failed++;
      }
    }
    const parts=[];
    if(undone)parts.push(already||received||failed?`${undone}장을 되돌렸어요.`:`${undone}장을 모두 되돌렸어요.`);
    if(already)parts.push(`${already}장은 이미 되돌린 카드예요.`);
    if(received)parts.push(`${received}장은 PC가 이미 받아 가서 되돌리지 못했어요.`);
    if(failed)parts.push(`${failed}장은 되돌리지 못했어요. 새로고침한 뒤 카드에서 하나씩 되돌려 주세요.`);
    notify(parts.join(' ')||'되돌릴 카드가 없어요.');
  }finally{
    opsApprovals.busy='';opsApprovals.busyKey='';opsApprovals.focus=opsApprovals.filter==='sales-outreach'?'batch-approve':'batch-open';opsApprovalsPaint();
    void opsApprovalsLoad({quiet:true});
  }
}

// 고쳐서 보내기: 초안을 고객 관리의 보내기 창(crm-hub.js)에 채워 연다. 카드에는 받는 주소가 없어 서버가 이어진 문의와 함께 돌려준다.
// 메일은 그 창에서 내용을 확인하고 「메일 보내기」를 눌러야 나가고, 나가면 서버가 이 카드를 닫는다
async function opsApprovalsEditReply(item){
  if(opsApprovals.busy||typeof crmOpenInquirySendModal!=='function')return;
  const user=opsApprovals.userId;
  let card=null;
  opsApprovals.busy=item.id;opsApprovals.busyKey=`edit:${item.id}`;opsApprovalsPaint();
  try{card=oaObj(await api(`/api/crm/reply-card?id=${encodeURIComponent(item.id)}&fingerprint=${encodeURIComponent(item.fingerprint)}`));}
  catch(error){if(user===(state.user?.id||null))notify(error?.status&&error.message||'초안을 불러오지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.');}
  opsApprovalsIdentity();
  if(user!==opsApprovals.userId)return;
  opsApprovals.busy='';opsApprovals.busyKey='';opsApprovals.focus=`edit:${item.id}`;opsApprovalsPaint();
  // 열지 못했거나 기다리는 사이 다른 화면으로 옮겼거나 다른 창을 열었으면 창을 열지 않고 목록만 맞춘다
  if(!card?.inquiry?.id||state.tab!=='ops-approvals'||(typeof wsLayerOpen==='function'&&wsLayerOpen())){void opsApprovalsLoad({quiet:true});return;}
  crmOpenInquirySendModal(card.inquiry.id,{row:card.inquiry,subject:card.subject,body:card.body,checks:card.checks,card:card.card,together:card.together});
}
// 이대로 보내기(2026-12-26): 초안을 고치지 않은 채 「고쳐서 보내기」와 같은 서버 길로 바로 보낸다. 결정을 남기지 않으니 PC가 뒤에 또 보낼 것이 없고, 나가면 서버가 이 카드를 닫는다.
// 중계가 꺼져 아무것도 나가지 않은 때만 예전처럼 결정을 남겨 PC가 보내게 한다. 나갔는지 모를 때 결정을 남기면 두 통이 될 수 있어 남기지 않고, 그사이 문의가 바뀐 카드도 넘기지 않는다(PC가 새 초안을 다시 올린다)
async function opsApprovalsSendReply(item){
  if(opsApprovals.busy)return;
  const user=opsApprovals.userId,switched=()=>{opsApprovalsIdentity();return user!==opsApprovals.userId;};
  let id='',result=null,problem='';
  const again='메일이 나갔는지 확인하지 못했어요. 인터넷 연결을 확인하고 그대로 한 번 더 눌러 주세요. 이미 나간 메일은 다시 나가지 않아요.';
  opsApprovals.busy=item.id;opsApprovals.busyKey=`approve:${item.id}`;opsApprovalsPaint();
  try{
    const card=oaObj(await api(`/api/crm/reply-card?id=${encodeURIComponent(item.id)}&fingerprint=${encodeURIComponent(item.fingerprint)}`));
    if(switched())return;
    id=String(oaObj(card.inquiry).id||'');
    if(id)result=oaObj(await api(`/api/website-inquiries/${encodeURIComponent(id)}/send-reply`,{confirmSend:true,asIs:true,subject:card.subject,body:card.body,revision:card.inquiry.revision,card:card.card,together:card.together}));
    else problem='이 초안과 이어진 문의를 찾지 못해 보내지 않았어요. 새로고침한 뒤 다시 눌러 주세요.';
    // 답이 비거나 잘렸으면 서버가 보냈다고 말한 것이 아니다
    if(!problem&&result.ok!==true&&result.relayOff!==true)problem=again;
  }catch(error){
    problem=error?.status&&error.message||(id?'연결이 끊겨 '+again
      :'초안을 불러오지 못해 보내지 않았어요. 인터넷 연결을 확인하고 다시 눌러 주세요.');
  }
  if(switched())return;
  opsApprovals.busy='';opsApprovals.busyKey='';opsApprovals.focus=`approve:${item.id}`;
  if(!problem&&result.relayOff===true){void opsApprovalsDecide(item,'approve');return;}
  opsApprovalsPaint();
  notify(problem||result.message||'고객에게 답변 메일을 보냈어요.');
  if(!problem){
    if(typeof crmInvalidateCache==='function')crmInvalidateCache({urgent:true,customers:true,reminders:true});
    if(typeof wsOfficeReplySent==='function')wsOfficeReplySent(id);
    if(typeof wiLoad==='function')void wiLoad();
  }
  void opsApprovalsLoad({quiet:true});
}
// 보내기 창에서 메일이 나가면(crm-hub.js) 서버가 이어진 카드를 닫았을 수 있어 목록과 메뉴의 숫자를 다시 맞춘다
function opsApprovalsReplySent(){if(opsApprovalsAllowed())void opsApprovalsLoad({quiet:true});}

// 결정 보내기. 성공하면 그 줄에 결정을 붙여 바로 보이고, 목록을 조용히 다시 읽어 숫자를 맞춘다.
async function opsApprovalsDecide(item,decision,{choiceIndex,feedback}={}){
  if(opsApprovals.busy)return;
  const payload={id:item.id,fingerprint:item.fingerprint,decision};
  if(decision==='choose')payload.choiceIndex=choiceIndex;
  if(feedback)payload.feedback=feedback;
  // 견적 카드는 지금 지문과 금액으로 받은 미리보기가 있을 때만 승인할 수 있다. 보내지 않기에는 견적 값을 싣지 않는다.
  const quoteCard=oaQuoteCard(item);
  let quoteDraft=null;
  if(quoteCard){
    opsApprovalsIdentity();
    if(oaFindItem(item.id)!==item||oaGroup(item)!=='pending')return;
    if(decision!=='reject'){
      quoteDraft=oaQuoteDraft(item);
      const preview=quoteDraft?.preview;
      if(decision!=='approve'||!preview||!oaQuoteSame(quoteDraft.values.map(oaQuoteParse),preview.amounts))return;
      payload.quoteAmounts=preview.amounts.slice();payload.quoteProof=preview.proof;
      if(preview.reply)payload.replyProof=preview.replyProof;
    }
  }
  const user=opsApprovals.userId;
  let switched=false;
  const userSwitched=()=>{if(quoteCard){opsApprovalsIdentity();switched=user!==opsApprovals.userId;}return switched;};
  opsApprovals.busy=item.id;opsApprovals.busyKey=decision==='choose'?`choose:${item.id}:${choiceIndex}`:feedback?`feedback-send:${item.id}`:`${decision}:${item.id}`;opsApprovalsPaint();
  let celebrate=false;
  try{
    const result=await api('/api/ops-approvals/decide',payload);
    if(userSwitched())return;
    const decided=oaObj(result?.decision);
    if(decided.decisionId){item.pendingDecision={decisionId:decided.decisionId,decision:decided.decision,choiceIndex:decided.choiceIndex??null,feedback:decided.feedback||'',decidedAt:decided.decidedAt,decidedBy:decided.decidedBy,canCancel:true};celebrate=decision==='approve'||decision==='choose';}
    if(quoteDraft&&item.pendingDecision){
      item.pendingDecision.quoteAmounts=Array.isArray(decided.quoteAmounts)?decided.quoteAmounts:payload.quoteAmounts;
      if(quoteDraft.preview?.reply)item.pendingDecision.quoteReply=quoteDraft.preview.reply;
    }
    if(quoteCard){
      // 「보내지 않기」를 잘못 눌러 되돌리면 적던 금액과 고친 글에서 이어 쓴다
      if(decision==='reject')opsApprovals.quoteKept.set(item.id,opsApprovals.quotes.get(item.id));
      opsApprovals.quotes.delete(item.id);
    }
    delete opsApprovals.feedback[item.id];if(opsApprovals.feedbackOpen===item.id)opsApprovals.feedbackOpen='';
    opsApprovals.focus=`cancel:${item.id}`;
    notify(quoteDraft?OPS_APPROVALS_QUOTE_COPY.success:decision==='reject'&&item.kind==='preview-approval'?`${oaMedia(item).length?'수정 요청':'다시 요청'}을 남겼어요. 다음 PC 동기화에서 전해져요.`
      :decision==='reject'&&item.kind==='sales-outreach'&&feedback?'고칠 점을 남겼어요. 다음 묶음에 다시 써서 올려요.':'결정을 남겼어요. 다음 PC 동기화에서 실행돼요.');
  }catch(error){
    if(!userSwitched()){
      // 승인이 실패한 미리보기는 다시 쓰지 않는다. 금액은 남기고 최종 확인부터 다시 한다.
      if(quoteDraft){
        quoteDraft.preview=null;
        // 답이 끊긴 승인은 서버에 닿았을 수 있다. 다음에 읽은 카드로 가린다(oaQuotePrune)
        if(!error?.status||error.status>=500)quoteDraft.tried=quoteDraft.reply;
        if(error?.status===409)quoteDraft.notice=OPS_APPROVALS_QUOTE_COPY.stale;
        opsApprovals.focus=`quote-title:${item.id}`;
      }
      notify(error?.status&&error.message||'결정을 남기지 못했어요. 인터넷 연결을 확인하고 새로고침한 뒤 다시 해 주세요.');
    }
  }finally{
    // 기다리는 사이 다른 사용자로 바뀌었으면 새 사용자의 화면 상태를 건드리지 않는다
    if(!switched){
      opsApprovals.busy='';opsApprovals.busyKey='';opsApprovalsPaint();
      // Fable F1: opsApprovalsLoad가 첫 await 전에 동기로 opsApprovalsPaint를 다시 부르므로,
      // 축하 클래스(oa-decided-fresh)와 반짝임은 그 동기 그리기 뒤에 붙여야 등장 움직임이 살아남는다.
      void opsApprovalsLoad({quiet:true});
      if(celebrate)oaCelebrate(item.id);
    }
  }
}
async function opsApprovalsCancel(item){
  const pending=oaObj(item.pendingDecision);
  if(opsApprovals.busy||!pending.decisionId||pending.canCancel===false)return;
  const quoteCard=oaQuoteCard(item),recalled=quoteCard&&pending.decision==='approve'&&Array.isArray(pending.quoteAmounts)?pending.quoteAmounts:null;
  const user=opsApprovals.userId;
  let switched=false;
  const userSwitched=()=>{if(quoteCard){opsApprovalsIdentity();switched=user!==opsApprovals.userId;}return switched;};
  opsApprovals.busy=item.id;opsApprovals.busyKey=`cancel:${item.id}`;opsApprovalsPaint();
  try{
    await api('/api/ops-approvals/cancel',{id:item.id,decisionId:pending.decisionId});
    if(userSwitched())return;
    item.pendingDecision=null;
    if(quoteCard){
      // 되돌리면 정했던 금액과 고친 답장 글에서 이어서 고친다. 미리보기는 새로 받아야 한다.
      const last=recalled?null:opsApprovals.quoteKept.get(item.id),kept=last?.key===oaQuoteKey(item)?last:null;
      opsApprovals.quoteKept.delete(item.id);
      const draft=oaQuoteDraft(item,recalled,recalled?pending.quoteReply:kept?.reply);
      // 비워 둔 칸이 있어도 적던 글자 그대로 되살린다. 한 칸을 읽지 못한다고 다른 칸까지 추천 금액으로 돌아가지 않게 한다
      if(draft&&kept){draft.values=kept.values.slice();draft.edited=kept.edited;}
      // 화면을 새로 연 뒤에 보내지 않기를 되돌리면 적던 금액을 몰라 추천 금액으로 시작하므로 그 카드 안에서 알린다
      if(draft&&!recalled&&!kept&&pending.decision==='reject')draft.notice=OPS_APPROVALS_QUOTE_COPY.reverted;
      opsApprovals.focus=draft?`quote-input:${item.id}:0`:`reject:${item.id}`;
      notify(recalled?OPS_APPROVALS_QUOTE_COPY.recallSuccess:'결정을 되돌렸어요. 다시 고를 수 있어요.');
      return;
    }
    const choices=item.kind==='preview-approval'?oaList(oaObj(item.meta).choices).map(oaObj).filter(choice=>Number.isSafeInteger(choice.index)&&choice.name):[];
    opsApprovals.focus=choices.length>1?`choose:${item.id}:${choices[0].index}`:`approve:${item.id}`;
    notify('결정을 되돌렸어요. 다시 고를 수 있어요.');
  }catch(error){
    if(!userSwitched())notify(error?.status&&error.message||'되돌리지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요.');
  }finally{
    if(!switched){
      opsApprovals.busy='';opsApprovals.busyKey='';opsApprovalsPaint();
      void opsApprovalsLoad({quiet:true});
    }
  }
}

document.addEventListener('click',event=>{
  const button=event.target?.closest?.('[data-oa-action]');
  if(!button||button.disabled||!opsApprovalsAllowed())return;
  const action=button.dataset.oaAction;
  if(action==='refresh'){opsApprovals.error='';opsApprovals.focus='refresh';void opsApprovalsLoad({quiet:Boolean(opsApprovals.data)});return;}
  if(action==='filter'){
    const next=OPS_APPROVALS_FILTERS.some(([id])=>id===button.dataset.oaFilter)?button.dataset.oaFilter:'all';
    opsApprovals.filter=next;opsApprovals.batchNote='';opsApprovals.focus=`filter:${next}`;opsApprovalsPaint();return;
  }
  if(action==='scan-hits'){void opsApprovalsScanHits();return;}
  if(action==='batch-approve'){void opsApprovalsBatchApprove();return;}
  if(action==='lost-close'){opsApprovals.quoteLost.splice(Number(button.dataset.oaIndex),1);opsApprovalsPaint();return;}
  if(action==='cancel-orphan'){void opsApprovalsCancelOrphan(String(button.dataset.oaId||''),String(button.dataset.oaDecisionId||''));return;}
  const item=oaFindItem(String(button.dataset.oaId||''));
  if(!item)return;
  if(action==='toggle'){
    if(opsApprovals.expanded.has(item.id))opsApprovals.expanded.delete(item.id);else opsApprovals.expanded.add(item.id);
    opsApprovals.focus=`toggle:${item.id}`;if(!oaPatchCard(item,'detail'))opsApprovalsPaint();return;
  }
  // 답장 메일이 나가는 몇 초 동안 다른 카드를 누르면 말없이 버리지 않고 알린다
  if(opsApprovals.busy&&opsApprovals.busy!==item.id&&OPS_APPROVALS_ONE_AT_A_TIME.includes(action)){notify('앞에서 누르신 것을 처리하고 있어요. 끝나면 다시 눌러 주세요.');return;}
  if(action==='cancel'){void opsApprovalsCancel(item);return;}
  if(action==='zoom'){oaZoom(item,button.dataset.oaMedia);return;}
  if(oaGroup(item)!=='pending')return;
  if(oaQuoteCard(item)){
    // 견적 카드에서 받는 동작은 이 일곱뿐이다. 일반 승인은 낡은 화면에서 눌러도 보내지 않는다.
    if(action==='quote-preview')void opsApprovalsQuotePreview(item);
    else if(action==='quote-back')oaQuoteBack(item);
    else if(action==='quote-reply-open'||action==='quote-reply-reset')oaQuoteReplyOpen(item,action==='quote-reply-open');
    else if(action==='quote-download')oaQuoteDownload(item);
    // 최종 확인을 두 번 누른 손이 같은 자리에 나타난 보내기까지 누르지 않게 연속 클릭은 버린다
    else if(action==='quote-send'&&!(event.detail>1))void opsApprovalsDecide(item,'approve');
    else if(action==='reject')void opsApprovalsDecide(item,'reject');
    return;
  }
  // 문의 답장은 회사 서버가 바로 보낸다. 시험 카드는 이어진 문의가 없어 예전처럼 결정만 남긴다. 두 번 누른 손이 다음 카드까지 보내지 않게 연속 클릭은 버린다
  if(action==='approve'){if(item.kind!=='inquiry-reply'||oaObj(item.meta).test===true)void opsApprovalsDecide(item,'approve');else if(!(event.detail>1))void opsApprovalsSendReply(item);return;}
  if(action==='edit'&&item.kind==='inquiry-reply'){void opsApprovalsEditReply(item);return;}
  if(action==='reject'&&item.kind!=='preview-approval'){if(opsApprovals.feedbackOpen===item.id)opsApprovals.feedbackOpen='';void opsApprovalsDecide(item,'reject');return;}
  if(action==='choose'&&item.kind==='preview-approval'){
    const index=Number(button.dataset.oaChoice);
    if(!Number.isSafeInteger(index))return;
    void opsApprovalsDecide(item,'choose',{choiceIndex:index});return;
  }
  if(action==='feedback-open'&&OPS_APPROVALS_FEEDBACK_KINDS.includes(item.kind)){
    const before=opsApprovals.feedbackOpen;
    opsApprovals.feedbackOpen=before===item.id?'':item.id;
    // 다른 카드의 고칠 점 칸이 열려 있었으면 그 카드도 닫아 그린다(카드 하나만 고쳐 그리면 앞 카드 칸이 열린 채 남는다)
    const other=before&&before!==item.id?oaFindItem(before):null;
    if(other&&!oaPatchCard(other,'actions')){opsApprovals.focus=`feedback:${item.id}`;opsApprovalsPaint();return;}
    opsApprovals.focus=opsApprovals.feedbackOpen?`feedback:${item.id}`:`feedback-open:${item.id}`;if(!oaPatchCard(item,'actions'))opsApprovalsPaint();return;
  }
  if(action==='feedback-cancel'){delete opsApprovals.feedback[item.id];opsApprovals.feedbackOpen='';opsApprovals.focus=`feedback-open:${item.id}`;if(!oaPatchCard(item,'actions'))opsApprovalsPaint();return;}
  if(action==='feedback-send'&&OPS_APPROVALS_FEEDBACK_KINDS.includes(item.kind)){
    const text=String(opsApprovals.feedback[item.id]||'').trim().slice(0,OPS_APPROVALS_FEEDBACK_MAX);
    if(!text){notify(item.kind==='sales-outreach'?'고칠 점을 한 줄이라도 적어 주세요.':oaMedia(item).length?'수정할 내용을 한 줄이라도 적어 주세요.':'다시 요청할 이유를 한 줄이라도 적어 주세요.');opsApprovals.focus=`feedback:${item.id}`;if(!oaPatchCard(item,'actions'))opsApprovalsPaint();return;}
    void opsApprovalsDecide(item,'reject',{feedback:text});
  }
});
// 사유 입력은 화면을 다시 그리지 않고 글만 적어 둔다(쓰는 중에 커서를 잃지 않게).
document.addEventListener('input',event=>{
  const field=event.target,id=field?.dataset?.oaFeedback;
  if(field?.dataset?.oaQuoteInput&&opsApprovalsAllowed()){oaQuoteInput(field,false);return;}
  if(field?.dataset?.oaQuoteReply&&opsApprovalsAllowed()){oaQuoteReplyInput(field);return;}
  if(!id||!opsApprovalsAllowed())return;
  opsApprovals.feedback[id]=String(field.value||'').slice(0,OPS_APPROVALS_FEEDBACK_MAX);
});
document.addEventListener('change',event=>{
  if(event.target?.dataset?.oaQuoteInput&&opsApprovalsAllowed())oaQuoteInput(event.target,true);
});
document.addEventListener('compositionend',()=>{if(opsApprovals.repaint){opsApprovals.repaint=false;setTimeout(opsApprovalsPaint,0);}});
// 수락 견적 줄의 펼침은 다시 그려도 유지한다(toggle은 거품이 일지 않아 잡기 단계에서 듣는다)
document.addEventListener('toggle',event=>{
  const node=event.target,key=node?.dataset?.oaAccept;
  if(typeof key!=='string'||!opsApprovalsAllowed())return;
  if(node.open)opsApprovals.acceptsOpen.add(key);else opsApprovals.acceptsOpen.delete(key);
},true);
// 금액 칸의 엔터는 아무 동작도 일으키지 않는다
document.addEventListener('keydown',event=>{
  if(event.key==='Enter'&&event.target?.dataset?.oaQuoteInput)event.preventDefault();
});
// 창이 다시 보이면 뒤에 있는 동안 24시간이 지났을 수 있으니 세 칸을 바로 맞추고, 1분보다 오래된 목록은 조용히 다시 읽는다.
document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='hidden'||document.hidden||!opsApprovalsAllowed()||state.tab!=='ops-approvals')return;
  const now=Date.now();
  opsApprovalsRefreshStaleSlots(now);
  if(now-opsApprovals.loadedAt>OPS_APPROVALS_REFRESH_MS&&!opsApprovals.loading)void opsApprovalsLoad({quiet:Boolean(opsApprovals.data)});
});
// 시안 파일을 못 불러오면(지워졌거나 아직 올라오지 않음) 깨진 그림 대신 안내를 보이고 크게 보기를 감춘다.
// 미디어의 error는 거품이 일지 않아 잡기 단계에서 듣는다(CSP 때문에 인라인 onerror는 쓰지 않는다).
document.addEventListener('error',event=>{
  const media=event.target;
  if(!media?.matches?.('.oa-preview-img, .oa-preview-video'))return;
  const figure=media.closest?.('.oa-preview-item');
  if(!figure||figure.classList.contains('is-media-error'))return;
  figure.classList.add('is-media-error');
  const frame=figure.querySelector('.oa-preview-frame')||figure;
  const note=document.createElement('p');
  note.className='oa-preview-error';
  note.setAttribute('role','status');
  note.textContent='시안 파일을 불러오지 못했어요. 다음 PC 동기화에서 다시 올라와요.';
  frame.appendChild(note);
},true);
