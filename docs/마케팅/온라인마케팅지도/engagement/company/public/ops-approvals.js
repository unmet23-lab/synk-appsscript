'use strict';
// 운영 승인함(2026-12-07): 릴스 댓글 DM, 서버 대기 패치, 영업 팔로업, 시안 승인 대기를 관리자 워크스페이스 한 화면에서 보고 결정한다.
// 12-12부터 홈페이지 문의 답장 초안(inquiry-reply)도 온다. 상세 본문에 보낼 제목과 본문이 그대로 있고, 승인하면 PC가 회사 메일로 보낸다.
// 관리자만 쓰고 체험 화면에서는 숨는다. 자료는 /api/ops-approvals 한 벌이고, 결정은 decide, 되돌리기는 cancel로 보낸다.
// 실제 실행은 PC가 다음 동기화 때 결정을 받아 간 뒤에 한다. 그래서 받아 가기 전까지는 되돌리기 단추를 둔다.
// 화면 문구에는 가운뎃점과 줄표를 쓰지 않는다. 판에서 온 글도 제목과 요약은 쉼표로 바꾸고 모두 이스케이프한다.
// CSP(style-src 'self') 때문에 인라인 style과 onclick을 쓰지 않는다. 동작은 data-oa-action과 문서 하나의 click 듣기로 처리한다.
const opsApprovals={userId:null,data:null,loading:false,queued:false,error:'',request:0,loadedAt:0,triedAt:0,badgeOrder:0,
  filter:'all',expanded:new Set(),busy:'',busyKey:'',scanning:false,feedbackOpen:'',feedback:{},focus:'',staleTimer:null,renderedStale:null};
const OPS_APPROVALS_FILTERS=[['all','전체'],['pending','승인 대기'],['inquiry-reply','문의 답장'],['reels-dm','릴스 댓글 DM'],['auto-patch','서버 대기 패치'],
  ['sales-followup','영업 팔로업'],['preview-approval','시안 승인'],['hit-followup','상위 25% 후속 제안'],['done','완료와 기록']];
const OPS_APPROVALS_KIND_LABELS={'inquiry-reply':'문의 답장','reels-dm':'릴스 댓글 DM','auto-patch':'서버 대기 패치','sales-followup':'영업 팔로업','preview-approval':'시안 승인','hit-followup':'상위 25% 후속 제안'};
const OPS_APPROVALS_STATUS={pending:['승인 대기','accent'],approved:['승인됨','info'],rejected:['건너뛰기로 정함','muted'],executing:['실행 중','info'],
  executing_reject:['건너뛰는 중','muted'],done:['완료','ok'],done_rejected:['건너뜀','muted'],failed:['실패','danger'],
  needs_reconciliation:['확인 필요','warn'],superseded:['새 요청으로 바뀜','muted']};
const OPS_APPROVALS_ACTIVE=['approved','rejected','executing','executing_reject'];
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
    filter:'all',expanded:new Set(),busy:'',busyKey:'',scanning:false,feedbackOpen:'',feedback:{},focus:'',renderedStale:null});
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
  if(Number.isSafeInteger(meta.daysSinceSent))facts.push(['보낸 지',`${meta.daysSinceSent}일`]);
  if(meta.decidedSource)facts.push(['결정한 곳',meta.decidedSource==='workspace'?'워크스페이스':meta.decidedSource==='telegram'?'텔레그램':meta.decidedSource]);
  // 계정, 편, 댓글 단어, 회사, 단계는 실행과 매칭에 쓰이는 값이라 가운뎃점까지 원문 그대로 보인다(이스케이프만).
  return facts.length?`<dl class="oa-facts">${facts.map(([k,v,raw])=>`<div><dt>${escape(k)}</dt><dd>${raw?escape(String(v)):oaEsc(v)}</dd></div>`).join('')}</dl>`:'';
}
function oaNotes(item){
  const meta=oaObj(item.meta),out=[];
  if(item.kind==='sales-followup')out.push('<span class="oa-note is-safe">임시보관함에만 저장, 자동 발송 없음</span>');
  if(item.kind==='inquiry-reply')out.push(meta.test===true?'<span class="oa-note is-safe">시험 카드라 승인해도 메일은 나가지 않아요</span>':'<span class="oa-note is-warn">승인하면 이 답장이 손님 메일로 바로 나가요</span>');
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
  'hit-followup':'72시간 상위 25% 근거와 후속 3편 기획','inquiry-reply':'찾은 맥락과 보낼 답장'};
// 종류마다 판이 단추 글을 보내지 않았을 때 쓰는 기본 단추 글
const OPS_APPROVALS_DEFAULT_LABELS={'hit-followup':['3편 기획 대기열에 올리기','이번엔 제외'],'inquiry-reply':['이대로 보내기','보내지 않기']};
// 상세 본문은 승인할 글 그대로를 보여야 하므로 가운뎃점을 바꾸지 않고 이스케이프만 한다. 길면 접고 단추로 편다.
// 문의 답장은 승인하면 보낼 본문이 그대로 손님께 나가므로 접지 않고 늘 전부 보인다(12-12 GPT GA9).
function oaDetail(item){
  const detail=String(item.detail||'');
  if(!detail.trim())return '';
  const long=item.kind!=='inquiry-reply'&&(detail.length>OPS_APPROVALS_FOLD_CHARS||detail.split('\n').length>6),open=opsApprovals.expanded.has(item.id),id=`oa-detail-${oaDomId(item.id)}`;
  const toggle=long?`<button type="button" class="oa-more" aria-expanded="${open}" aria-controls="${id}" data-oa-action="toggle" data-oa-id="${escape(item.id)}" data-oa-key="toggle:${escape(item.id)}">${open?'접기':'전문 펼치기'}</button>`:'';
  return `<section class="oa-detail"><h4>${escape(OPS_APPROVALS_DETAIL_TITLE[item.kind]||'자세한 내용')}</h4><div class="oa-detail-text${long&&!open?' is-folded':''}" id="${id}">${escape(detail)}</div>${toggle}</section>`;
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
  if(item.kind==='inquiry-reply')return pending.decision==='approve'?'이대로 보내기로 정했어요':'보내지 않기로 정했어요';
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
function oaActions(item){
  const group=oaGroup(item),busy=opsApprovals.busy===item.id,dis=busy||opsApprovals.loading&&!opsApprovals.data?' disabled':'',idAttr=`data-oa-id="${escape(item.id)}"`;
  if(group==='waiting'&&item.pendingDecision){
    const pending=oaObj(item.pendingDecision);
    const reason=pending.feedback?`<span class="oa-decided-reason">보낸 사유: ${oaEsc(pending.feedback)}</span>`:'';
    // PC가 받아 간 뒤에도 무엇을 어떤 사유로 보냈는지는 남겨 두고, 되돌리기 단추만 감춘다
    if(pending.canCancel===false)return `<div class="oa-decided" role="status"><p class="oa-decided-copy">${icon('check')}<span><b>${escape(oaDecisionLabel(item,pending))}</b>${reason}</span></p><p class="oa-locked">PC가 결정을 받아 처리하고 있어요. 이제는 되돌릴 수 없어요.</p></div>`;
    return `<div class="oa-decided" role="status"><p class="oa-decided-copy">${icon('check')}<span><b>${escape(oaDecisionLabel(item,pending))}</b>, 다음 PC 동기화에서 실행됩니다.${reason}</span></p><button type="button" class="btn small quiet" data-oa-action="cancel" ${idAttr} data-oa-key="cancel:${escape(item.id)}"${oaBusy(`cancel:${item.id}`)}${dis}>되돌리기</button></div>`;
  }
  if(group==='waiting')return '<p class="oa-locked">PC가 결정을 받아 처리하고 있어요. 이제는 되돌릴 수 없어요.</p>';
  if(group==='active')return '<p class="oa-locked">PC에서 처리하고 있어요. 끝나면 결과가 이곳에 나타나요.</p>';
  if(group!=='pending')return '';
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
  return `<div class="oa-actions"><button type="button" class="btn primary" data-oa-action="approve" ${idAttr} data-oa-key="approve:${escape(item.id)}"${oaBusy(`approve:${item.id}`)}${dis}>${oaEsc(okLabel)}</button><button type="button" class="btn" data-oa-action="reject" ${idAttr} data-oa-key="reject:${escape(item.id)}"${oaBusy(`reject:${item.id}`)}${dis}>${oaEsc(noLabel)}</button></div>`;
}
function opsApprovalsCard(item){
  const group=oaGroup(item),when=oaWhen(item.updatedAt||item.createdAt);
  return `<article class="oa-card is-${group}" data-oa-card="${escape(item.id)}" aria-labelledby="oa-title-${oaDomId(item.id)}"${opsApprovals.busy===item.id?' aria-busy="true"':''}>
    <div class="oa-card-meta"><span class="oa-kind" data-kind="${escape(item.kind)}">${escape(OPS_APPROVALS_KIND_LABELS[item.kind]||'기타')}</span>${oaStatusBadge(item)}${when?`<time class="oa-time" datetime="${escape(item.updatedAt||item.createdAt)}">${escape(when)}</time>`:''}</div>
    <h3 class="oa-card-title" id="oa-title-${oaDomId(item.id)}">${oaEsc(item.title)}</h3>
    ${item.summary?`<p class="oa-card-summary">${oaEsc(item.summary)}</p>`:''}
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
  return oaStale(now)?'<p class="oa-stale" role="status"><b>PC 동기화가 24시간 넘게 멈춰 있어요.</b> 지금 결정해도 PC가 켜져 동기화할 때까지 실행되지 않아요.</p>':'';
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
function opsApprovalsBody(now=Date.now()){
  const data=opsApprovals.data;
  opsApprovals.renderedStale=oaStale(now);
  const error=opsApprovals.error?`<p class="oa-error" role="alert">${escape(opsApprovals.error)}</p>`:'';
  if(!data)return `${error}${opsApprovals.loading?'<p class="oa-loading" role="status">운영 승인함을 불러오는 중이에요.</p>':''}`;
  if(!data.hasSnapshot)return `${error}<div class="oa-empty is-first" data-ws-state="empty"><b>아직 PC에서 올라온 승인 목록이 없어요.</b><p>PC가 다음에 동기화하면 홈페이지 문의 답장, 릴스 댓글 DM, 서버 대기 패치, 영업 팔로업, 시안 승인이 이곳에 나타나요.</p></div>`;
  const list=oaFiltered();
  return `${error}<div data-oa-stale>${opsApprovalsStaleNote(now)}</div>${opsApprovalsStats()}<div data-oa-handoff>${opsApprovalsHandoff(now)}</div>${opsApprovalsFilters()}${opsApprovalsOrphaned(now)}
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
        <p class="oa-desc">홈페이지 문의 답장, 릴스 댓글 DM, 서버 대기 패치, 영업 팔로업, 시안 승인을 이곳에서 한 번에 확인하고 결정합니다. 상위 25% 후속 제안도 이곳에 함께 모여요.</p>
      </div>
      <div class="oa-head-actions"><span data-oa-status>${opsApprovalsStatus(now)}</span><button type="button" class="btn small" data-oa-action="scan-hits" data-oa-key="scan-hits"${oaScanDisabled()?' disabled':''}>상위 25% 지금 찾기</button><button type="button" class="btn small" data-oa-action="refresh" data-oa-key="refresh"${opsApprovals.loading?' disabled':''}>${icon('refresh')}새로고침</button></div>
    </header>
    <div data-oa-body>${opsApprovalsBody(now)}</div>
  </section>`;
  // 본문을 그린 뒤 같은 now로 예약한다(renderedStale이 이번에 그린 상태를 가리킨다)
  opsApprovalsScheduleStale(now);
  return html;
}

function opsApprovalsPaint(){
  const now=Date.now();
  opsApprovalsPaintBadges();
  const root=document.querySelector?.('[data-oa-root]');
  // 탭을 떠났으면 타이머를 치우고, 탭에 있으면 본문을 그린 뒤 24시간이 되는 순간에 맞춰 다시 예약한다(그릴 때와 같은 now를 쓴다)
  if(!root||state.tab!=='ops-approvals'){opsApprovalsScheduleStale(now);return;}
  const active=document.activeElement,activeKey=root.contains?.(active)?active?.dataset?.oaKey||'':'';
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

// 결정 보내기. 성공하면 그 줄에 결정을 붙여 바로 보이고, 목록을 조용히 다시 읽어 숫자를 맞춘다.
async function opsApprovalsDecide(item,decision,{choiceIndex,feedback}={}){
  if(opsApprovals.busy)return;
  const payload={id:item.id,fingerprint:item.fingerprint,decision};
  if(decision==='choose')payload.choiceIndex=choiceIndex;
  if(feedback)payload.feedback=feedback;
  opsApprovals.busy=item.id;opsApprovals.busyKey=decision==='choose'?`choose:${item.id}:${choiceIndex}`:feedback?`feedback-send:${item.id}`:`${decision}:${item.id}`;opsApprovalsPaint();
  let celebrate=false;
  try{
    const result=await api('/api/ops-approvals/decide',payload);
    const decided=oaObj(result?.decision);
    if(decided.decisionId){item.pendingDecision={decisionId:decided.decisionId,decision:decided.decision,choiceIndex:decided.choiceIndex??null,feedback:decided.feedback||'',decidedAt:decided.decidedAt,decidedBy:decided.decidedBy,canCancel:true};celebrate=decision==='approve'||decision==='choose';}
    delete opsApprovals.feedback[item.id];if(opsApprovals.feedbackOpen===item.id)opsApprovals.feedbackOpen='';
    opsApprovals.focus=`cancel:${item.id}`;
    notify(decision==='reject'&&item.kind==='preview-approval'?`${oaMedia(item).length?'수정 요청':'다시 요청'}을 남겼어요. 다음 PC 동기화에서 전해져요.`:'결정을 남겼어요. 다음 PC 동기화에서 실행돼요.');
  }catch(error){
    notify(error?.message||'결정을 남기지 못했어요. 새로고침한 뒤 다시 해 주세요.');
  }finally{
    opsApprovals.busy='';opsApprovals.busyKey='';opsApprovalsPaint();
    // Fable F1: opsApprovalsLoad가 첫 await 전에 동기로 opsApprovalsPaint를 다시 부르므로,
    // 축하 클래스(oa-decided-fresh)와 반짝임은 그 동기 그리기 뒤에 붙여야 등장 움직임이 살아남는다.
    void opsApprovalsLoad({quiet:true});
    if(celebrate)oaCelebrate(item.id);
  }
}
async function opsApprovalsCancel(item){
  const pending=oaObj(item.pendingDecision);
  if(opsApprovals.busy||!pending.decisionId||pending.canCancel===false)return;
  opsApprovals.busy=item.id;opsApprovals.busyKey=`cancel:${item.id}`;opsApprovalsPaint();
  try{
    await api('/api/ops-approvals/cancel',{id:item.id,decisionId:pending.decisionId});
    item.pendingDecision=null;
    const choices=item.kind==='preview-approval'?oaList(oaObj(item.meta).choices).map(oaObj).filter(choice=>Number.isSafeInteger(choice.index)&&choice.name):[];
    opsApprovals.focus=choices.length>1?`choose:${item.id}:${choices[0].index}`:`approve:${item.id}`;
    notify('결정을 되돌렸어요. 다시 고를 수 있어요.');
  }catch(error){
    notify(error?.message||'되돌리지 못했어요. 새로고침해 주세요.');
  }finally{
    opsApprovals.busy='';opsApprovals.busyKey='';opsApprovalsPaint();
    void opsApprovalsLoad({quiet:true});
  }
}

document.addEventListener('click',event=>{
  const button=event.target?.closest?.('[data-oa-action]');
  if(!button||button.disabled||!opsApprovalsAllowed())return;
  const action=button.dataset.oaAction;
  if(action==='refresh'){opsApprovals.error='';opsApprovals.focus='refresh';void opsApprovalsLoad({quiet:Boolean(opsApprovals.data)});return;}
  if(action==='filter'){
    const next=OPS_APPROVALS_FILTERS.some(([id])=>id===button.dataset.oaFilter)?button.dataset.oaFilter:'all';
    opsApprovals.filter=next;opsApprovals.focus=`filter:${next}`;opsApprovalsPaint();return;
  }
  if(action==='scan-hits'){void opsApprovalsScanHits();return;}
  if(action==='cancel-orphan'){void opsApprovalsCancelOrphan(String(button.dataset.oaId||''),String(button.dataset.oaDecisionId||''));return;}
  const item=oaFindItem(String(button.dataset.oaId||''));
  if(!item)return;
  if(action==='toggle'){
    if(opsApprovals.expanded.has(item.id))opsApprovals.expanded.delete(item.id);else opsApprovals.expanded.add(item.id);
    opsApprovals.focus=`toggle:${item.id}`;if(!oaPatchCard(item,'detail'))opsApprovalsPaint();return;
  }
  if(action==='cancel'){void opsApprovalsCancel(item);return;}
  if(action==='zoom'){oaZoom(item,button.dataset.oaMedia);return;}
  if(oaGroup(item)!=='pending')return;
  if(action==='approve'){void opsApprovalsDecide(item,'approve');return;}
  if(action==='reject'&&item.kind!=='preview-approval'){void opsApprovalsDecide(item,'reject');return;}
  if(action==='choose'&&item.kind==='preview-approval'){
    const index=Number(button.dataset.oaChoice);
    if(!Number.isSafeInteger(index))return;
    void opsApprovalsDecide(item,'choose',{choiceIndex:index});return;
  }
  if(action==='feedback-open'&&item.kind==='preview-approval'){
    opsApprovals.feedbackOpen=opsApprovals.feedbackOpen===item.id?'':item.id;
    opsApprovals.focus=opsApprovals.feedbackOpen?`feedback:${item.id}`:`feedback-open:${item.id}`;if(!oaPatchCard(item,'actions'))opsApprovalsPaint();return;
  }
  if(action==='feedback-cancel'){opsApprovals.feedbackOpen='';opsApprovals.focus=`feedback-open:${item.id}`;if(!oaPatchCard(item,'actions'))opsApprovalsPaint();return;}
  if(action==='feedback-send'&&item.kind==='preview-approval'){
    const text=String(opsApprovals.feedback[item.id]||'').trim().slice(0,OPS_APPROVALS_FEEDBACK_MAX);
    if(!text){notify(oaMedia(item).length?'수정할 내용을 한 줄이라도 적어 주세요.':'다시 요청할 이유를 한 줄이라도 적어 주세요.');opsApprovals.focus=`feedback:${item.id}`;if(!oaPatchCard(item,'actions'))opsApprovalsPaint();return;}
    void opsApprovalsDecide(item,'reject',{feedback:text});
  }
});
// 사유 입력은 화면을 다시 그리지 않고 글만 적어 둔다(쓰는 중에 커서를 잃지 않게).
document.addEventListener('input',event=>{
  const field=event.target,id=field?.dataset?.oaFeedback;
  if(!id||!opsApprovalsAllowed())return;
  opsApprovals.feedback[id]=String(field.value||'').slice(0,OPS_APPROVALS_FEEDBACK_MAX);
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
