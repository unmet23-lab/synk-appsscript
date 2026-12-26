'use strict';
// 수집 자료(2026-12-01, 2판 2026-12-03): 바깥에서 모은 정보를 칸 일곱으로 나눠 보고, 카드마다 「써 볼 것 · 써 봄 · 보류 · 안 씀」을 남긴다.
// 관리자만 쓴다(판 1). 자료는 /api/collected 한 벌이고 계약은 COLLECTED.md, 흐름은 docs/수집서버_24시간_설계.md 6-12.
// 보기 넷: 새로 들어옴(판단 없고 선별 통과 · 판정 전) · 판단함 · 걸러짐(까닭을 보이고 살릴 수 있다) · 지남. 공모전 칸은 마감 가까운 순, 강사 모집 칸은 다가오는 마감 · 상시 모집 · 지난 마감 순, 나머지는 새것 순.
// 칸 머리의 「수집 상태」 한 줄은 요약에 실린 수집 서버 소식 문서(summary.status)에서 그 칸 일들의 오늘 회차를 읽는다.
// 카드의 칸을 다른 이름으로 나눠 보인다: 「가져올 것」(take, 조사관 의견) · 「직접 읽은 값」 또는 「사실과 근거」(facts) · 「README에 적힌 것」(readme).
// skipping: 「안 씀」을 눌러 까닭을 고르는 중인 카드(까닭을 고르면 판단과 메모를 한 번에 보낸다)
const collected={userId:null,summary:null,views:{},section:'contest',view:'new',loading:false,queued:false,error:'',busy:new Set(),request:0,loadedAt:0,triedAt:0,badgeOrder:0,readFailed:false,focus:'',painted:'',notes:new Set(),drafts:new Map(),skipping:new Set(),stash:new Map(),contestMap:null,contestMapLoading:false,contestMapError:'',mapFilter:'rec',design:collectedDesignFresh(),modalPainted:''};
const COLLECTED_SECTIONS=[['contest','공모전과 지원사업'],['content','콘텐츠 소재'],['info','정보'],['benchmark','벤치마킹'],['design','디자인 참고'],['opensource','오픈소스와 도구'],['lecturer','강사 모집']];
// PC가 사흘마다 올리는 칸(설계 6-8 「한 칸은 한 곳만 올린다」). 나머지 다섯은 수집 서버가 올린다.
const COLLECTED_PC_SECTIONS=['design','opensource'];
const COLLECTED_STATUSES=['써 볼 것','써 봄','보류','안 씀'];
const COLLECTED_VIEWS=[['new','새로 들어옴'],['decided','판단함'],['filtered','걸러짐'],['expired','지남']];
// 공모전 칸에만 있는 다섯째 보기(2026-12-07): 자동화 서버가 올린 공모 지도. 기본 보기는 그대로 새로 들어옴이다.
const COLLECTED_MAP_VIEW=['map','공모 지도'];
const COLLECTED_MAP_FILTERS=[['rec','추천과 임박'],['ai','AI 영상'],['shift','SYNK SHIFT'],['all','전체']];
// 진행 현황 요약 다섯(지도 summary의 열쇠 → 화면 이름)
const COLLECTED_MAP_PROGRESS=[['prep','준비 중'],['wait','결과 기다림'],['win','선정'],['end','끝남'],['overdue','결과 확인 필요']];
const COLLECTED_EMPTY={new:'새로 들어온 카드가 없어요.',decided:'아직 판단한 카드가 없어요.',filtered:'걸러진 카드가 없어요.',expired:'마감이 지난 카드가 없어요.'};
// 「안 씀」의 까닭 단추. 누른 글이 그대로 판단 메모가 되고, 수집 서버가 받아 다음 판정에 쓴다(설계 6-12).
const COLLECTED_SKIP_REASONS=['자격 안 됨','이 출처 빼기','이 주제 빼기'];
// 걸러진 카드를 살릴 때 고르는 판단(설계 6-7 「걸러짐과 살림」)
const COLLECTED_SALVAGE=['써 볼 것','보류'];
const COLLECTED_TAKE=[['where','어디에'],['how','어떻게'],['gain','얻는 것'],['cost','드는 일'],['risk','걸리는 것']];
// 사실마다의 근거 확인(계약의 값 → 화면 글과 색)
const COLLECTED_CHECKS={'확인됨':['확인됨','is-ok'],'인용 없음':['원문에 없음','is-warn'],'열리지 않음':['열리지 않음','is-warn'],'확인 못 함':['확인 못 함','is-muted']};
const COLLECTED_WHO={gpt:'GPT',grok:'그록',gemini:'Gemini',muse:'Muse'};
// 회차가 막힌 까닭 코드 → 쉬운 말. 코드의 앞 낱말(login-expired → login)로 찾는다. 모르는 코드는 기록을 보라고만 한다.
const COLLECTED_RUN_REASONS={login:'로그인이 풀렸어요',quota:'사용량이 바닥났어요',timeout:'시간 안에 끝나지 않았어요',format:'받은 답을 읽지 못했어요',
  billing:'요금이 나갈 수 있어 멈췄어요',network:'연결이 끊겼어요',missed:'예약이 돌지 않았어요',
  model:'이 계정으로 쓸 수 없는 모델이에요',config:'수집 서버 설정을 고쳐야 해요',step:'정해 둔 단계 안에 끝내지 못했어요'};
const COLLECTED_REFRESH_MS=60000;
// 디자인 · 오픈소스는 사흘마다 모은다. 나흘이 넘게 새 판이 없으면 PC 수집이 멈춘 것으로 본다.
const COLLECTED_STALE_MS=4*24*3600000;
// 수집 서버는 5분마다 소식을 올린다. 30분 넘게 오지 않으면 끊긴 것으로 본다(설계 6-9).
const COLLECTED_STATUS_STALE_MS=30*60000;
// 회차가 늦었다고 말하기 전의 여유: 줄 타이머(2분)와 소식 주기(5분)를 넘는 10분
const COLLECTED_RUN_GRACE_MS=10*60000;
const COLLECTED_KST_MS=9*3600000;

function collectedIdentity(){
  const id=state.user?.id||null;
  if(collected.userId===id)return;
  Object.assign(collected,{userId:id,summary:null,views:{},view:'new',contestMap:null,contestMapLoading:false,contestMapError:'',mapFilter:'rec',loading:false,queued:false,error:'',request:collected.request+1,loadedAt:0,triedAt:0,badgeOrder:0,readFailed:false,focus:'',painted:''});
  collected.busy=new Set();collected.notes=new Set();collected.drafts=new Map();collected.skipping=new Set();collected.stash=new Map();
  collected.design=collectedDesignFresh();collected.modalPainted='';
}
function collectedAllowed(){return Boolean(state.user)&&isAdmin()&&!(typeof isDemoMode==='function'&&isDemoMode());}
function collectedSafeUrl(value){try{const url=new URL(String(value||''));return ['http:','https:'].includes(url.protocol)&&!url.username&&!url.password?url.href:'';}catch{return '';}}
function collectedLink(href,label,className=''){
  const url=collectedSafeUrl(href);
  if(!url)return '';
  return `<a class="cl-link ${className}" href="${escape(url)}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">${escape(label)}${icon('external')}</a>`;
}
function collectedDay(value){const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(String(value||''));return m?`${Number(m[2])}월 ${Number(m[3])}일`:'';}
function collectedAgo(iso){
  const ms=Date.now()-Date.parse(iso||'');if(!Number.isFinite(ms))return '';
  const minutes=Math.max(0,Math.round(ms/60000));
  if(minutes<1)return '방금';
  if(minutes<60)return `${minutes}분 전`;
  const hours=Math.round(minutes/60);
  return hours<48?`${hours}시간 전`:`${Math.round(hours/24)}일 전`;
}
// 「3분 전에 받은 판」, 「방금 받은 판」처럼 때 뒤에 붙일 때(방금에는 「에」를 붙이지 않는다)
function collectedAgoAt(iso){const ago=collectedAgo(iso);return ago&&ago!=='방금'?ago+'에':ago;}
// 한국 시각의 날짜와 시:분(한국은 일광 절약 시간이 없어 9시간을 더한다)
function collectedKst(ms){const value=new Date(ms+COLLECTED_KST_MS).toISOString();return {day:value.slice(0,10),time:value.slice(11,16)};}
function collectedToday(){return collectedKst(Date.now()).day;}
// 마감까지 남은 날(오늘 0, 지났으면 음수). 날짜가 아니면 null.
function collectedDaysLeft(deadline){
  if(!/^\d{4}-\d\d-\d\d$/.test(String(deadline||'')))return null;
  const left=Math.round((Date.parse(deadline+'T00:00:00Z')-Date.parse(collectedToday()+'T00:00:00Z'))/86400000);
  return Number.isFinite(left)?left:null;
}
function collectedCountMark(count,label){return `<span aria-hidden="true">${count}</span><span class="cl-sr">${escape(label)} ${count}개</span>`;}
const collectedKey=(section,id)=>`${section}:${id}`;

async function collectedLoad({quiet=false}={}){
  collectedIdentity();
  if(!collectedAllowed())return;
  if(quiet&&typeof synkCompanyReadsWaitForFocus==='function'&&synkCompanyReadsWaitForFocus())return;
  const request=++collected.request,user=collected.userId,section=collected.section,wantView=collectedViewActive(),order=typeof workspaceReadStamp==='function'?workspaceReadStamp():0;
  // 공모 지도 보기면 지도도 함께 읽는다. 지도를 못 읽어도 칸 자료는 그대로 보인다(지도 오류는 지도 자리에만).
  const wantMap=wantView&&collectedMapActive();
  collected.loading=true;collected.triedAt=Date.now();if(!quiet)collected.error='';
  collected.contestMapLoading=wantMap;
  if(wantMap&&!quiet)collected.contestMapError='';
  collectedPaint();
  const applyMap=mapped=>{
    if(request!==collected.request||user!==collected.userId)return;
    if(mapped?.map){collected.contestMap=mapped.map;collected.contestMapError='';}
    else if(mapped?.error&&(!quiet||!collected.contestMap))collected.contestMapError=mapped.error.message||'공모 지도를 불러오지 못했어요.';
    collected.contestMapLoading=false;collectedPaint();
  };
  const mapRead=wantMap?api('/api/collected/contest-map').then(map=>({map}),error=>({error})).then(applyMap):Promise.resolve();
  // 디자인 참고 칸에서만 공동 템플릿 원장을 함께 읽는다(나머지 다섯 칸은 요청이 그대로다). 원장을 못 읽어도 수집 카드는 보인다.
  const wantDesign=wantView&&section==='design';
  if(wantDesign){collected.design.loading=true;if(!quiet)collected.design.error='';}
  const applyDesign=read=>{
    if(request!==collected.request||user!==collected.userId)return;
    if(read?.data){collected.design.curation=read.data;collected.design.error='';collectedDesignPrune();}
    else if(read?.error&&(!quiet||!collected.design.curation))collected.design.error=read.error.message||COLLECTED_DESIGN_TEXT.readFailed;
    collected.design.loading=false;
  };
  const designRead=wantDesign?api('/api/collected/design/curation').then(data=>({data}),error=>({error})).then(applyDesign):Promise.resolve();
  try{
    const [summary,view]=await Promise.all([api('/api/collected'),wantView?api('/api/collected/'+encodeURIComponent(section)):Promise.resolve(null)]);
    if(request!==collected.request||user!==collected.userId)return;
    collected.summary=summary;if(view){collected.views[section]=view;collectedPruneNotes(section,view);}
    collected.error='';collected.loadedAt=Date.now();collected.badgeOrder=order;collected.readFailed=false;
    collectedPaint();
  }catch(error){
    if(request!==collected.request||user!==collected.userId)return;
    // 조용한 읽기의 실패는 오류로 굳히지 않는다. 받은 것이 없는 채로 이 화면을 보고 있을 때만 오류를 보인다.
    if(!quiet||!collected.views[section]&&collectedViewActive())collected.error=error.message||'수집 자료를 불러오지 못했어요.';
    else collected.readFailed=true;
    collectedPaint();
  }
  await mapRead;await designRead;
  if(request===collected.request){
    // 앞선 디자인 원장 요청이 뒤 요청에 밀려 버려져도 읽는 중 표시가 남지 않게 함께 푼다(카본 B1 · Fable CB1)
    collected.loading=false;collected.contestMapLoading=false;collected.design.loading=false;collectedPaint();
    // 메뉴 수가 요약만 읽는 사이에 이 화면을 열었으면 칸 자료가 아직 없다 — 기다리지 않고 한 번 더 읽는다(Fable collected-screen F1)
    if(!wantView&&collectedViewActive()&&!collected.views[collected.section]&&!collected.error&&!collected.queued&&user===collected.userId){collected.queued=true;queueMicrotask(()=>{collected.queued=false;void collectedLoad();});}
  }
}
// 판에서 빠진 줄의 메모 칸 · 초안은 지운다 — 닫을 단추가 없는 메모 칸이 주기 읽기를 붙잡지 않게(Fable collected-screen F5)
function collectedPruneNotes(section,view){
  const ids=new Set((view.rows||[]).map(row=>collectedKey(section,row.id)));
  for(const key of [...collected.notes])if(key.startsWith(section+':')&&!ids.has(key))collected.notes.delete(key);
  for(const key of [...collected.drafts.keys()])if(key.startsWith(section+':')&&!ids.has(key))collected.drafts.delete(key);
  for(const key of [...collected.skipping])if(key.startsWith(section+':')&&!ids.has(key))collected.skipping.delete(key);
  for(const key of [...collected.stash.keys()])if(key.startsWith(section+':')&&!ids.has(key))collected.stash.delete(key);
}
// 「안 씀」 까닭 줄을 여는 동안 쓰던 메모 칸 · 초안을 맡아 두고, 닫으면 되살린다(Fable collected-v2-screen F2)
function collectedStashMemo(key){
  collected.stash.delete(key);
  if(collected.notes.has(key)||collected.drafts.has(key))collected.stash.set(key,{open:collected.notes.has(key),draft:collected.drafts.get(key)});
  collected.notes.delete(key);collected.drafts.delete(key);
}
function collectedRestoreMemo(key){
  collected.notes.delete(key);collected.drafts.delete(key);
  const saved=collected.stash.get(key);collected.stash.delete(key);
  if(!saved)return;
  if(saved.open)collected.notes.add(key);
  if(saved.draft!==undefined)collected.drafts.set(key,saved.draft);
}
// 주기 읽기를 쉬게 하는 메모 칸은 지금 칸에서 지금 보기로 보이는 줄의 것뿐이다(Fable collected-screen F5)
function collectedNotesOpen(){
  const view=collected.views[collected.section];
  return collectedShown(view?.rows||[]).some(row=>collected.notes.has(collectedKey(collected.section,row.id)));
}

// 「써 볼 것」으로 · 「보류」로처럼 받침에 맞춘 토씨
const COLLECTED_STATUS_TO={'써 볼 것':'「써 볼 것」으로','써 봄':'「써 봄」으로','보류':'「보류」로','안 씀':'「안 씀」으로'};
// 강사 모집 칸은 공고에 맞는 말로 보인다. 저장하는 판단은 네 낱말 그대로고, ACADEMY 강사의 모집 공고 탭과 같은 말이다(12-19)
const COLLECTED_LECTURER_WORDS={'써 볼 것':'지원할 것','써 봄':'지원함','안 씀':'넘김'};
const COLLECTED_LECTURER_TO={'써 볼 것':'「지원할 것」으로','써 봄':'「지원함」으로','안 씀':'「넘김」으로'};
function collectedStatusWord(status,section=collected.section){return section==='lecturer'&&COLLECTED_LECTURER_WORDS[status]||status;}
function collectedSkipWhy(section=collected.section){return section==='lecturer'?'넘기는 이유':'안 쓰는 이유';}
function collectedStatusTo(status,section=collected.section){return section==='lecturer'&&COLLECTED_LECTURER_TO[status]||COLLECTED_STATUS_TO[status]||status;}
async function collectedDecide(row,status,note,focus){
  const section=collected.section,key=collectedKey(section,row.id);
  if(collected.busy.has(key))return;
  // 고른 카드가 지금 보기에서 빠지면 다음 카드(마지막이면 앞 카드)로 손이 가게 미리 찾아 둔다
  const before=collectedShown(collected.views[section]?.rows||[]),at=before.findIndex(item=>item.id===row.id);
  const neighbor=at<0?null:before[at+1]||before[at-1]||null,shownIn=collected.view;
  collected.busy.add(key);collectedPaint();
  const user=collected.userId;
  try{
    const body={id:row.id,status};if(typeof note==='string')body.note=note;
    const view=await api('/api/collected/'+encodeURIComponent(section)+'/decision',body);
    if(user!==collected.userId)return;
    collected.request++;collected.loading=false;collected.views[section]=view;collected.loadedAt=Date.now();collected.readFailed=false;collected.error='';
    // 보낸 메모가 입력 중인 초안과 같을 때만 편집을 닫는다 — 저장 중에 다시 그려도, 실패해도 쓴 글이 남는다(카본 collected-screen A4)
    const draft=collected.drafts.get(key);
    if(!status||draft===undefined||draft===(note??'')){collected.notes.delete(key);collected.drafts.delete(key);collected.skipping.delete(key);}
    if(!status||status==='안 씀')collected.stash.delete(key);
    const after=(view.rows||[]).find(item=>item.id===row.id),landed=after?collectedViewOf(after):null;
    if(section===collected.section&&shownIn===collected.view&&landed&&landed!==shownIn){
      // 카드가 다른 보기로 옮겨 갔다 — 어디로 갔는지 알리고 손은 이웃 카드로
      const label=COLLECTED_VIEWS.find(([id])=>id===landed)?.[1]||'';
      notify(status?`${collectedStatusTo(status,section)} 골랐어요. ${label}에서 다시 볼 수 있어요.`:`판단을 지웠어요. ${label}에서 다시 볼 수 있어요.`);
      collected.focus=neighbor?`status:${neighbor.id}:${COLLECTED_STATUSES[0]}`:`view:${shownIn}`;
    }else collected.focus=focus||(status?`status:${row.id}:${status}`:`status:${row.id}:${COLLECTED_STATUSES[0]}`);
    void collectedLoad({quiet:true});
  }catch(error){
    if(user!==collected.userId)return;
    notify(error.message||'남기지 못했어요. 잠시 뒤 다시 해 주세요.');
    if(error.status===409||error.status===404){collected.busy.delete(key);await collectedLoad({quiet:true});return;}
  }finally{
    collected.busy.delete(key);collectedPaint();
  }
}

// 서랍의 수: 일곱 칸의 판단 전 줄 수(서버가 걸러짐 · 지남을 빼고 센다).
function collectedBadgeEnsure(){
  collectedIdentity();
  if(!collectedAllowed())return;
  if(state.tab!=='collected'&&typeof workspaceAdminSummaryActive==='function'&&workspaceAdminSummaryActive('collected'))return;
  const old=Date.now()-Math.max(collected.loadedAt,collected.triedAt)>2*COLLECTED_REFRESH_MS;
  if(old&&!collected.loading&&!collected.queued){collected.queued=true;queueMicrotask(()=>{collected.queued=false;void collectedLoad({quiet:true});});}
}
function collectedBadge(){
  collectedIdentity();
  if(!collectedAllowed())return '';
  collectedBadgeEnsure();
  return `<span class="cl-drawer-badge" data-collected-badge>${collectedBadgeInner()}</span>`;
}
function collectedUndecided(){
  collectedIdentity();
  if(!collectedAllowed())return 0;
  const summary=typeof workspaceAdminBadge==='function'?workspaceAdminBadge('collected'):null;
  const preferDetail=typeof workspaceDetailNewerThanSummary==='function'
    ?workspaceDetailNewerThanSummary(collected.summary,collected.badgeOrder,collected.loadedAt)
    :collected.loadedAt>=(typeof workspaceAdminSummaryAt==='function'?workspaceAdminSummaryAt():0);
  if(collected.summary&&preferDetail)return (collected.summary.sections||[]).reduce((sum,row)=>sum+(Number(row.undecided)||0),0);
  if(summary&&Number.isFinite(Number(summary.undecided)))return Math.max(0,Number(summary.undecided));
  return (collected.summary?.sections||[]).reduce((sum,row)=>sum+(Number(row.undecided)||0),0);
}
function collectedBadgeInner(){const count=collectedUndecided();return count?`<b class="nav-badge">${collectedCountMark(count,'판단 전')}</b>`:icon('right');}
function collectedPaintBadges({fromSummary=false}={}){
  for(const badge of document.querySelectorAll?.('[data-collected-badge]')||[])badge.innerHTML=collectedBadgeInner();
  if(!fromSummary&&typeof renderWorkspaceAdminBadges==='function')renderWorkspaceAdminBadges({summaryOnly:true});
}

// 카드가 놓이는 보기: 판단한 카드는 판단함, 그 밖에는 선별 상태를 따른다(선별 상태가 없는 줄은 새로 들어옴).
function collectedViewOf(row){
  if(row.decision)return 'decided';
  const status=row.screen?.status;
  return status==='filtered'?'filtered':status==='expired'?'expired':'new';
}
// 공모전 칸은 마감이 가까운 순(다가오는 마감, 지난 마감, 마감 없음), 나머지 칸은 처음 본 날이 늦은 순.
// 강사 모집 칸(12-18)은 다가오는 마감, 상시 모집(마감 없음), 정정 공지(마감 없이 바뀐 점만 있음), 지난 마감 순이다. 상시 모집은 지금도 지원할 수 있는 공고라 지난 마감보다 앞에 둔다.
function collectedSorted(rows,section){
  const newest=(a,b)=>String(b.firstSeenAt||'').localeCompare(String(a.firstSeenAt||''))||String(b.collectedAt||'').localeCompare(String(a.collectedAt||''));
  if(section!=='contest'&&section!=='lecturer')return [...rows].sort(newest);
  const today=collectedToday(),order=section==='lecturer'?{soon:0,none:1,note:2,past:3}:{soon:0,past:1,none:2};
  const rank=row=>!/^\d{4}-\d\d-\d\d$/.test(String(row.deadline||''))?(section==='lecturer'&&!row.deadline&&collectedNotice(row)?order.note:order.none):row.deadline>=today?order.soon:order.past;
  return [...rows].sort((a,b)=>{
    const ra=rank(a),rb=rank(b);
    if(ra!==rb)return ra-rb;
    if(ra===order.soon)return a.deadline.localeCompare(b.deadline)||newest(a,b);
    if(ra===order.past)return b.deadline.localeCompare(a.deadline)||newest(a,b);
    return newest(a,b);
  });
}
function collectedShown(rows){return collectedSorted(collectedBoardRows(rows).filter(row=>collectedViewOf(row)===collected.view),collected.section);}
// 디자인 참고 칸에서 삭제(재수집 차단)한 줄은 수집 보기 넷에 보이지 않는다. 다른 칸의 줄은 그대로다.
function collectedBoardRows(rows){return collected.section==='design'?rows.filter(row=>row.deleted!==true):rows;}

// 칸 머리의 「수집 상태」: 수집 서버가 맡은 칸(소식 문서의 일이나 올릴 판에 그 칸이 있음)에서만 보인다.
function collectedServerCovers(status,section){return (status?.jobs||[]).some(job=>job.section===section)||Object.hasOwn(status?.outbox||{},section);}
function collectedRunReason(code){
  if(!code)return '';
  const word=/^[a-z]+/.exec(String(code).toLowerCase())?.[0];
  return COLLECTED_RUN_REASONS[word]||'이유는 수집 서버 기록에 있어요';
}
// 한 도구의 오늘 회차를 한 마디로: 도는 중, 막힘(까닭), 돌았음(새 카드 수), 예정. 뒤에 다음 회차를 붙인다.
// known: 수집 서버가 이 회차들을 본 때(소식을 만든 때), now: 보는 쪽의 지금
function collectedRun(who,runs,known=Date.now(),now=Date.now()){
  const time=job=>collectedKst(Date.parse(job.scheduledAt)).time;
  const done=runs.filter(job=>job.result==='ok'||job.result==='empty');
  const troubled=runs.filter(job=>['failed','skipped','late'].includes(job.result));
  const running=runs.filter(job=>job.result==='pending'&&job.startedAt&&!job.finishedAt);
  const due=job=>Date.parse(job.scheduledAt);
  const waiting=runs.filter(job=>job.result==='pending'&&!job.startedAt).sort((a,b)=>due(a)-due(b));
  // 아직 시작하지 않은 회차는 넷 가운데 하나로 말한다. 가장 이른 회차가 가장 늦었으므로 그것 하나만 본다.
  //   예정: 예약 시각 전 / 곧 시작: 시각이 지난 지 여유(10분) 안 / 소식 대기: 여유를 넘겼지만 서버 소식이 그 뒤를 아직 못 봄 /
  //   늦음: 서버가 여유를 넘긴 뒤에 본 소식에서도 시작 전. 늦음은 서버가 소식을 만든 때로만 재야 5분마다 오는 소식 사이에
  //   제때 시작한 회차가 늦은 것처럼 보이지 않는다(Fable collected-v2-screen F4 · FA3, -3 FA1, -4 FA1 · FA2).
  const waitWords=(job,tail)=>{
    const at=time(job),grace=due(job)+COLLECTED_RUN_GRACE_MS;
    if(grace<=known)return `${at} 회차${tail?'는':'가'} 아직 시작하지 않았어요`;
    if(due(job)>now)return tail?`다음은 ${at}`:`${at} 예정`;
    return grace<=now?`${at} 회차 소식을 기다리고 있어요`:`${at} 회차를 곧 시작해요`;
  };
  const last=runs.filter(job=>job.result!=='pending').at(-1);
  let words,tone='';
  if(running.length)words=`${time(running.at(-1))} 회차를 모으는 중이에요`;
  else if(last&&troubled.includes(last)){
    const why=collectedRunReason(last.code);tone=' is-bad';
    words=last.result==='failed'?`${time(last)} 회차를 못 마쳤어요`:last.result==='skipped'?`${time(last)} 회차를 건너뛰었어요`:`${time(last)} 회차가 마감을 넘겼어요`;
    if(why)words+=`. ${why}`;
  }else if(done.length){
    const cards=done.reduce((sum,job)=>sum+(Number(job.newCards)||0),0);
    words=`${done.length>1?`${time(done.at(-1))}까지 ${done.length}번`:`${time(done[0])}에`} 돌았어요, ${cards?`새 카드 ${cards}장`:'새 카드는 없어요'}`;
    if(troubled.length)words+=`. ${troubled.length}번은 못 마쳤어요`;
  }else if(waiting.length){words=waitWords(waiting[0],false);tone=' is-wait';}
  else{words=`${time(runs[0])} 회차 소식을 기다리고 있어요`;tone=' is-wait';}
  const next=tone!==' is-wait'&&waiting.length?`. ${waitWords(waiting[0],true)}`:'';
  return `<span class="cl-run${tone}"><b>${escape(COLLECTED_WHO[who]||who)}</b> ${escape(words+next)}</span>`;
}
function collectedRuns(section){
  const status=collected.summary?.status;
  if(!status||!collectedServerCovers(status,section))return '';
  const label='<span class="cl-runs-label">수집 상태</span>';
  const received=Date.parse(status.receivedAt||'');
  if(!Number.isFinite(received)||Date.now()-received>COLLECTED_STATUS_STALE_MS){
    const when=Number.isFinite(received)?` 마지막 소식은 ${escape(collectedAgoAt(status.receivedAt))} 왔어요.`:'';
    return `<p class="cl-runs is-stale">${label}<span class="cl-run is-bad">수집 서버 소식이 끊겼어요.${when}</span></p>`;
  }
  const today=collectedToday();
  const jobs=(status.jobs||[]).filter(job=>job.section===section&&Number.isFinite(Date.parse(job.scheduledAt))&&collectedKst(Date.parse(job.scheduledAt)).day===today)
    .sort((a,b)=>Date.parse(a.scheduledAt)-Date.parse(b.scheduledAt));
  if(!jobs.length)return `<p class="cl-runs">${label}<span class="cl-run is-wait">오늘은 이 칸에 잡힌 수집이 없어요.</span></p>`;
  // 수집 서버가 본 때: 소식을 만든 때와 받은 때 가운데 이른 쪽(서버 시계가 앞서도 늦음을 서두르지 않게)
  const generated=Date.parse(status.generatedAt||''),known=Number.isFinite(generated)?Math.min(generated,received):received;
  const byWho=new Map();
  for(const job of jobs){if(!byWho.has(job.who))byWho.set(job.who,[]);byWho.get(job.who).push(job);}
  return `<p class="cl-runs">${label}${[...byWho].map(([who,runs])=>collectedRun(who,runs,known)).join('')}</p>`;
}

function collectedFacts(row){
  // 공모의 주최는 근거 확인이 「확인됨」이거나 확인 칸이 없을 때만 카드 머리에 보이고 사실 목록에서 뺀다.
  // 확인되지 않은 주최는 머리에 올리지 않고 여기 남겨 확인 표시와 근거를 함께 보인다(카본 collected-v2-screen A3).
  const facts=(row.facts||[]).filter(fact=>!(fact.label==='주최'&&collectedHostShown(fact)));
  if(!facts.length)return '';
  // 강사 모집 칸의 「제출물」은 「제출 서류」로 보인다(수집 서버 판만들기도 같은 이름으로 올린다)
  const label=fact=>collected.section==='lecturer'&&fact.label==='제출물'?'제출 서류':fact.label;
  const checked=facts.some(fact=>fact.check||fact.source);
  const mark=fact=>{const check=COLLECTED_CHECKS[fact.check];return check?` <span class="cl-check ${check[1]}">${escape(check[0])}</span>`:'';};
  const proof=fact=>fact.source?` ${collectedLink(fact.source,'근거','cl-fact-link')}`:'';
  return `<div class="cl-block"><p class="cl-block-title">${checked?'사실과 근거':'직접 읽은 값'}</p><dl class="cl-facts">${facts.map(fact=>`<div><dt>${escape(label(fact))}</dt><dd>${escape(fact.value)}${mark(fact)}${proof(fact)}</dd></div>`).join('')}</dl></div>`;
}
function collectedReadme(row){
  if(!row.readme)return '';
  const mark=row.readme.matched?'<span class="cl-check is-ok">README에서 확인함</span>':'<span class="cl-check is-warn">README에서 찾지 못함</span>';
  return `<div class="cl-block"><p class="cl-block-title">README에 적힌 것 ${mark}</p><blockquote class="cl-quote">${escape(row.readme.quote)}</blockquote>${collectedLink(row.readme.url,'README 열기','cl-quote-link')}</div>`;
}
// 도구 이름은 화면 어디서나 같은 꼴로(gpt → GPT, grok → 그록, claude → Claude). 모르는 이름은 받은 그대로(Fable collected-v2-screen F3)
function collectedWhoName(name){const low=String(name??'').trim().toLowerCase();return COLLECTED_WHO[low]||(low==='claude'?'Claude':String(name??''));}
function collectedTake(row){
  const lines=COLLECTED_TAKE.filter(([key])=>row.take?.[key]);
  if(!lines.length)return '';
  const who=row.reviewers?.length?`<span class="cl-who">${escape(row.reviewers.map(collectedWhoName).join(', '))}${row.reviewers.length>1?' 함께 고름':' 혼자 고름'}</span>`:'';
  return `<div class="cl-block"><p class="cl-block-title">가져올 것 ${who}</p><dl class="cl-take">${lines.map(([key,label])=>`<div><dt>${label}</dt><dd>${escape(row.take[key])}</dd></div>`).join('')}</dl></div>`;
}
// 찾은 곳 · 판정 까닭 · 함께 나온 곳(2판 줄에만 있다)
function collectedTrail(row){
  const lines=[];
  // 찾은 도구 이름은 수집 상태 줄과 같은 말로(gpt → GPT, grok → 그록). 모르는 이름은 받은 그대로.
  if(row.foundBy?.length)lines.push(`<p><span class="cl-trail-label">찾은 곳</span>${escape(row.foundBy.map(who=>COLLECTED_WHO[who]||who).join(', '))}</p>`);
  const screen=row.screen;
  if(screen){
    const reason=String(screen.reason||'').trim(),by=String(screen.by||'').trim();
    const said=screen.status==='pass'?`통과했어요.${reason?' '+reason:''}`:screen.status==='filtered'?reason||'이유가 적혀 있지 않아요.'
      :screen.status==='expired'?`마감이 지났어요.${reason?' '+reason:''}`:'아직 AI가 보지 않았어요.';
    const label=screen.status==='filtered'?'걸러진 이유':'판정';
    lines.push(`<p class="${screen.status==='filtered'?'is-filtered':''}"><span class="cl-trail-label">${label}</span>${escape(said)}${by&&screen.status!=='pending'?` <span class="cl-trail-by">(${escape(by)})</span>`:''}</p>`);
  }
  const group=row.group;
  if(group?.count>0){
    const others=(group.others||[]).map(other=>collectedLink(other.url,other.source||collectedHost(other.url),'cl-trail-link')).filter(Boolean);
    const more=others.length&&group.count>others.length?`<span class="cl-trail-more">외 ${group.count-others.length}곳</span>`:'';
    lines.push(`<p><span class="cl-trail-label">함께 나온 곳 ${Number(group.count)}</span>${others.join('')}${more}</p>`);
  }
  return lines.length?`<div class="cl-trail">${lines.join('')}</div>`:'';
}
function collectedHost(href){try{return new URL(href).hostname;}catch{return '원본';}}
// 마감이 없는데 「바뀐 점」이 있는 강사 모집 카드(따로 올라온 취소 · 조기 마감 · 분야 추가 공지)는 열린 모집인지 가를 수 없어 「정정 공지」로
// 보이고, 상시 모집 다음 지난 마감 앞에 둔다(12-18 수집 서버 c 검수 GA2).
function collectedNotice(row){return (Array.isArray(row?.facts)?row.facts:[]).some(fact=>fact&&fact.label==='바뀐 점'&&String(fact.value??'').trim());}
function collectedDue(row){
  const left=collectedDaysLeft(row.deadline);
  // 강사 모집 공고는 마감이 없으면 상시 모집이다(수집 서버가 마감 칸을 비워 올린다). 다만 바뀐 점이 있으면 정정 공지다(collectedNotice)
  if(left===null)return collected.section==='lecturer'&&!row.deadline?(collectedNotice(row)?'<span class="cl-due is-note">정정 공지</span>':'<span class="cl-due is-open">상시 모집</span>'):'';
  const date=escape(collectedDay(row.deadline));
  if(left<0)return `<span class="cl-due is-past">${date} 마감 지남</span>`;
  if(left===0)return '<span class="cl-due is-soon"><b>오늘 마감</b></span>';
  return `<span class="cl-due${left<=3?' is-soon':''}"><b>D-${left}</b> ${date} 마감</span>`;
}
function collectedDecision(row,view){
  const key=collectedKey(collected.section,row.id),busy=collected.busy.has(key),current=row.decision?.status||'';
  if(!view.canDecide)return '<p class="cl-locked">이 연결은 수집 자료를 올리는 자동화 연결이라 고를 수 없어요.</p>';
  // 「안 씀」을 처음 고를 때는 바로 보내지 않고 까닭 줄을 연다(picking). 까닭을 고르면 판단과 메모가 한 번에 간다.
  const picking=current!=='안 씀'&&collected.skipping.has(key),skipped=current==='안 씀'||picking;
  const button=(status,label=collectedStatusWord(status))=>{
    const aria=status==='안 씀'&&current!=='안 씀'?`aria-expanded="${picking}"`:`aria-pressed="${current===status}"`;
    return `<button type="button" data-cl-action="decide" data-cl-id="${escape(row.id)}" data-cl-status="${escape(status)}" data-cl-key="status:${escape(row.id)}:${escape(status)}" ${aria} ${busy?'disabled':''}>${escape(label)}</button>`;
  };
  // 걸러진 카드는 살리기만 한다(써 볼 것 · 보류)
  if(!current&&row.screen?.status==='filtered')
    return `<div class="cl-decision"><p class="cl-salvage-lead">아깝다면 살려 두세요</p><div class="segmented cl-status" role="group" aria-label="${escape(row.title)} 살리기">${COLLECTED_SALVAGE.map(status=>`<button type="button" data-cl-action="decide" data-cl-id="${escape(row.id)}" data-cl-status="${escape(status)}" data-cl-key="status:${escape(row.id)}:${escape(status)}" aria-pressed="false" ${busy?'disabled':''}>${escape(collectedStatusWord(status))}</button>`).join('')}</div></div>`;
  const noteOpen=collected.notes.has(key),note=current==='안 씀'||!picking?row.decision?.note||'':'';
  const preset=current==='안 씀'&&COLLECTED_SKIP_REASONS.includes(note);
  const reasons=skipped?`<div class="segmented cl-reasons" role="group" aria-label="${collectedSkipWhy()}"><span class="cl-reasons-lead" aria-hidden="true">${picking?'아직 남기지 않았어요. 이유를 골라 주세요':'이유'}</span>${COLLECTED_SKIP_REASONS.map(reason=>`<button type="button" data-cl-action="reason" data-cl-id="${escape(row.id)}" data-cl-reason="${escape(reason)}" data-cl-key="reason:${escape(row.id)}:${escape(reason)}" aria-pressed="${current==='안 씀'&&note===reason}" ${busy?'disabled':''}>${escape(reason)}</button>`).join('')}<button type="button" data-cl-action="note-open" data-cl-id="${escape(row.id)}" data-cl-key="note:${escape(row.id)}" aria-pressed="${current==='안 씀'&&Boolean(note)&&!preset}" ${busy?'disabled':''}>기타</button></div>`:'';
  const shownNote=note&&!preset&&!picking?`<p class="cl-note"><span>메모</span> ${escape(note)}</p>`:'';
  // 까닭을 고르는 중에 「기타」로 연 칸은 「안 씀」과 함께 보낸다(비워 두면 까닭 없이 「안 씀」만 남긴다)
  const editor=noteOpen?`<form class="cl-note-form" data-cl-note-form data-cl-id="${escape(row.id)}"${picking?' data-cl-status="안 씀"':''}><label class="cl-sr" for="cl-note-${escape(row.id)}">${skipped?collectedSkipWhy():'한 줄 메모'}</label><input id="cl-note-${escape(row.id)}" name="note" maxlength="300" data-cl-key="note-input:${escape(row.id)}" data-cl-draft="${escape(row.id)}" value="${escape(collected.drafts.get(key)??(preset?'':note))}" placeholder="${skipped?`${collectedSkipWhy()}를 한 줄로`:'왜 이렇게 골랐는지 한 줄'}" ${busy?'disabled':''}><button type="submit" class="btn small" ${busy?'disabled':''}>${picking?`${collectedStatusWord('안 씀')}으로 남기기`:'메모 저장'}</button><button type="button" class="btn small quiet" data-cl-action="note-close" data-cl-id="${escape(row.id)}" data-cl-key="note-close:${escape(row.id)}">닫기</button></form>`:'';
  const memo=current&&current!=='안 씀'&&!noteOpen&&!picking?`<button type="button" class="btn small quiet" data-cl-action="note-open" data-cl-id="${escape(row.id)}" data-cl-key="note:${escape(row.id)}" ${busy?'disabled':''}>${note?'메모 고치기':'메모 남기기'}</button>`:'';
  const extra=current?`<div class="cl-decision-extra">${memo}<button type="button" class="btn small quiet" data-cl-action="clear" data-cl-id="${escape(row.id)}" data-cl-key="clear:${escape(row.id)}" ${busy?'disabled':''}>판단 지우기</button></div>`:'';
  return `<div class="cl-decision"><div class="segmented cl-status" role="group" aria-label="${escape(row.title)} 판단">${COLLECTED_STATUSES.map(status=>button(status)).join('')}</div>${reasons}${extra}${editor}${shownNote}</div>`;
}
// 주최를 카드 머리에 보여도 되는가: 근거 확인이 없거나(직접 읽은 값) 「확인됨」일 때만
function collectedHostShown(fact){return Boolean(fact)&&(!fact.check||fact.check==='확인됨');}
function collectedCard(row,view){
  const hostFact=(row.facts||[]).find(fact=>fact.label==='주최');
  const host=collectedHostShown(hostFact)?hostFact.value:'';
  const seen=row.firstSeenAt&&row.firstSeenAt!==row.collectedAt?`<span>처음 본 날 ${escape(collectedDay(row.firstSeenAt))}</span>`:'';
  const summary=String(row.summary||'').trim();
  return `<article class="cl-card${row.decision?' is-decided':''}" data-cl-status="${escape(row.decision?.status||'')}" data-cl-view="${collectedViewOf(row)}" aria-labelledby="cl-card-${escape(row.id)}">
    <div class="cl-card-meta">${collectedDue(row)}<span class="cl-source">${escape(row.source||'')}</span>${host&&host!==row.source?`<span class="cl-host">주최 ${escape(host)}</span>`:''}<span>${escape(collectedDay(row.collectedAt))} 수집</span>${seen}${row.decision?`<span class="cl-badge">${escape(collectedStatusWord(row.decision.status))}</span>`:''}</div>
    <h3 class="cl-card-title" id="cl-card-${escape(row.id)}">${escape(row.title)}</h3>
    <div class="cl-card-links">${collectedLink(row.url,'원본 열기')}${row.localPath?`<span class="cl-local" title="${escape(row.localPath)}">PC 보관함에 캡처와 보고서</span>`:''}</div>
    ${summary?`<p class="cl-summary">${escape(summary)}</p>`:''}
    <div class="cl-card-body">${collectedTake(row)}${collectedFacts(row)}${collectedReadme(row)}</div>
    ${collectedTrail(row)}
    ${collectedDecision(row,view)}
    ${collected.section==='design'?collectedDesignRowBar(row):''}
  </article>`;
}
function collectedTabs(){
  const sections=collected.summary?.sections||[];
  return `<div class="segmented cl-tabs" role="group" aria-label="수집 칸">${COLLECTED_SECTIONS.map(([id,label])=>{const s=sections.find(row=>row.section===id);return `<button type="button" data-cl-action="section" data-cl-section="${id}" data-cl-key="section:${id}" aria-pressed="${collected.section===id}">${label}${s?.undecided?`<span class="cl-tab-count">${collectedCountMark(s.undecided,'판단 전')}</span>`:''}</button>`;}).join('')}</div>`;
}
function collectedBody(){
  const view=collected.views[collected.section];
  if(!view){
    if(collected.error)return `<div class="cl-state is-error" role="alert"><p>${escape(collected.error)}</p><button type="button" class="btn small" data-cl-action="refresh" data-cl-key="refresh">다시 불러오기</button></div>`;
    return '<div class="cl-state" role="status"><p>수집 자료를 불러오고 있어요.</p></div>';
  }
  const pc=COLLECTED_PC_SECTIONS.includes(collected.section);
  const runs=collectedRuns(collected.section);
  if(collectedMapActive()){
    const rows=view.rows||[],counts=Object.fromEntries(COLLECTED_VIEWS.map(([id])=>[id,rows.filter(row=>collectedViewOf(row)===id).length]));
    const error=collected.error?`<div class="cl-inline-error" role="alert">${escape(collected.error)}</div>`:'';
    return `${error}${runs}<div class="cl-toolbar">${collectedViewsBar(counts)}</div>${collectedMapBody()}`;
  }
  // 디자인 참고 칸: 머리에 솔리오 디자인부 제공 요약 줄, 큐레이션 보기 넷은 수집 판이 없어도 공동 템플릿 원장에서 그린다
  const design=collected.section==='design'?collectedDesignTop():'';
  if(collectedDesignViewActive()){
    const rows=view.ready?collectedBoardRows(view.rows||[]):[];
    const counts=Object.fromEntries(COLLECTED_VIEWS.map(([id])=>[id,rows.filter(row=>collectedViewOf(row)===id).length]));
    const error=collected.error?`<div class="cl-inline-error" role="alert">${escape(collected.error)}</div>`:'';
    return `${error}${runs}${design}<div class="cl-toolbar">${collectedViewsBar(counts)}</div>${collectedDesignBody()}`;
  }
  if(!view.ready){
    const when=pc?'PC가 사흘마다 모아 이 칸에 올려요. 첫 판이 오면 여기에 보여요.':'수집 서버가 정해진 때에 모아 이 칸에 올려요. 첫 판이 오면 여기에 보여요.';
    const error=collected.error?`<div class="cl-inline-error" role="alert">${escape(collected.error)}</div>`:'';
    const mapSwitch=collected.section==='contest'||collected.section==='design'?`<div class="cl-toolbar">${collectedViewsBar(null)}</div>`:'';
    // 칸 판이 아직 없어도 공모 지도는 따로 올라오므로 지도 단추를 둔다(디자인 참고 칸은 큐레이션 보기 넷). 자리는 판이 있을 때와 같은 안내 위
    return `${error}${runs}${design}${mapSwitch}<div class="cl-state"><p><b>아직 받은 판이 없어요.</b></p><p>${when}</p></div>`;
  }
  const rows=collectedBoardRows(view.rows||[]);
  const counts=Object.fromEntries(COLLECTED_VIEWS.map(([id])=>[id,rows.filter(row=>collectedViewOf(row)===id).length]));
  const shown=collectedShown(rows);
  // 수집 서버가 맡은 칸은 「수집 상태」가 끊김을 알린다. 그 밖의 칸(PC가 올리는 칸)은 나흘 넘게 판이 없으면 알린다.
  const stale=!runs&&pc&&view.receivedAt&&Date.now()-Date.parse(view.receivedAt)>COLLECTED_STALE_MS;
  const error=collected.error?`<div class="cl-inline-error" role="alert">${escape(collected.error)}</div>`:'';
  const note=collected.readFailed?'<p class="cl-stale-note">화면이 자료를 다시 읽지 못하고 있어요. 잠시 뒤 다시 읽을게요.</p>':stale?'<p class="cl-stale-note">나흘 넘게 새 판이 오지 않았어요. PC 수집이 멈췄는지 확인해 주세요.</p>':'';
  const views=collectedViewsBar(counts);
  const list=shown.length?`<div class="cl-list">${shown.map(row=>collectedCard(row,view)).join('')}</div>`:`<p class="cl-empty">${rows.length?COLLECTED_EMPTY[collected.view]:'이번 판에 들어온 카드가 없어요.'}</p>`;
  return `${error}${runs}${note}${design}<div class="cl-toolbar">${views}</div>${list}`;
}
// 보기 고르기 줄. 공모전 칸에서만 다섯째 「공모 지도」가 붙는다. counts가 없으면(판이 아직 없음) 지도 단추만.
function collectedViewsBar(counts){
  const buttons=counts?COLLECTED_VIEWS.map(([id,label])=>`<button type="button" data-cl-action="view" data-cl-view="${id}" data-cl-key="view:${id}" aria-pressed="${collected.view===id}">${escape(label)}<span class="cl-filter-count">${counts[id]}</span></button>`):[];
  if(collected.section==='contest')buttons.push(`<button type="button" data-cl-action="view" data-cl-view="${COLLECTED_MAP_VIEW[0]}" data-cl-key="view:${COLLECTED_MAP_VIEW[0]}" aria-pressed="${collected.view===COLLECTED_MAP_VIEW[0]}">${escape(COLLECTED_MAP_VIEW[1])}</button>`);
  if(collected.section==='design'){
    const designCounts=collectedDesignCounts();
    buttons.push(...COLLECTED_DESIGN_VIEWS.map(([id,label])=>`<button type="button" data-cl-action="view" data-cl-view="${id}" data-cl-key="view:${id}" aria-pressed="${collected.view===id}">${escape(label)}${designCounts?`<span class="cl-filter-count">${designCounts[id]}</span>`:''}</button>`));
  }
  return `<div class="segmented cl-views${collected.section==='design'?' is-design':''}" role="group" aria-label="카드 보기">${buttons.join('')}</div>`;
}

// ── 공모 지도(2026-12-07) ──
function collectedMapActive(){return collected.section==='contest'&&collected.view===COLLECTED_MAP_VIEW[0];}
function collectedMapNumber(value){const n=Number(value);return Number.isFinite(n)?n.toLocaleString('ko-KR'):'0';}
function collectedMapBadge(label,tone='',title=''){return `<span class="cl-map-badge${tone?' '+tone:''}"${title?` title="${escape(title)}"`:''}>${escape(label)}</span>`;}
function collectedMapTrack(track){
  if(track==='AI 영상')return collectedMapBadge('AI 영상','is-accent');
  if(track==='SHIFT · AI')return collectedMapBadge('SYNK SHIFT','is-accent');
  if(track==='영상')return collectedMapBadge('AI 확인 필요','is-warn');
  return collectedMapBadge('기타 공모');
}
// 상 · 보상 배지: 수상 N편, 참가 전원 보상, 총상금 N만 원
function collectedMapRewards(item){
  const out=[];
  if(Number.isInteger(item.prizeManwon)&&item.prizeManwon>0)out.push(collectedMapBadge(`총상금 ${collectedMapNumber(item.prizeManwon)}만 원`));
  if(Number.isInteger(item.awardCount))out.push(collectedMapBadge(`수상 ${collectedMapNumber(item.awardCount)}편`));
  if(item.participationReward===true)out.push(collectedMapBadge('참가 전원 보상','is-ok'));
  return out.join('');
}
function collectedMapDeadline(item){
  const text=String(item.deadlineText||'').trim()||(item.deadline?collectedDay(item.deadline)+' 마감':'');
  return text?`<span class="cl-map-due${item.urgent?' is-soon':''}">${escape(text)}</span>`:'';
}
// 공모 지도 판의 요약은 첫머리에 트랙 값(AI 영상, SHIFT · AI)을 넣어 온다. 바로 위 배지가 트랙을 보이니 겹치는 첫머리는 떼고,
// 점수 까닭의 옛 이름(SHIFT 커리어)은 배지와 같은 SYNK SHIFT로 보인다. 자료 값은 그대로 둔다(2026-12-15)
function collectedMapSummary(item){
  const summary=String(item.summary||'').trim(),track=String(item.track||'').trim();
  if(!track||!summary.startsWith(track))return summary;
  const rest=summary.slice(track.length);
  return rest===''?'':rest.startsWith(' · ')?rest.slice(3).trim():summary;
}
function collectedMapReasonText(reason){return reason.replace(/^SHIFT 커리어(?=\s|$)/,'SYNK SHIFT 커리어');}
function collectedMapReasons(reasons){
  const list=(reasons||[]).map(reason=>collectedMapReasonText(String(reason||'').trim())).filter(Boolean);
  return list.length?`<ul class="cl-map-reasons">${list.map(reason=>`<li>${escape(reason)}</li>`).join('')}</ul>`:'';
}
function collectedMapTitle(item){
  const full=String(item.fullName||'').trim(),name=String(item.name||'').trim()||full;
  return `<span class="cl-map-name"${full&&full!==name?` title="${escape(full)}"`:''}>${escape(name)}</span>`;
}
function collectedMapPick(item,rank){
  const elig=String(item.eligibility||'').trim();
  const eligBadge=!elig||elig==='됨'?'':elig==='확인 필요'||elig==='확인 전'?collectedMapBadge('자격 확인 필요','is-warn'):collectedMapBadge(elig,'is-muted');
  const badges=[collectedMapBadge(`추천 ${Number(item.score)||0}`,'is-strong'),item.urgent?collectedMapBadge('마감 임박','is-warn'):'',collectedMapTrack(item.track),
    eligBadge,collectedMapRewards(item)].join('');
  const summary=collectedMapSummary(item);
  return `<li class="cl-map-pick"><span class="cl-map-rank" aria-hidden="true">${rank}</span><div class="cl-map-main">
    <p class="cl-map-line">${collectedMapTitle(item)}${collectedMapDeadline(item)}</p>
    <p class="cl-map-badges">${badges}</p>
    ${summary?`<p class="cl-map-summary">${escape(summary)}</p>`:''}${collectedMapReasons(item.reasons)}
  </div><div class="cl-map-open">${collectedLink(item.url,'원문 열기')}</div></li>`;
}
function collectedMapIsOpen(item){
  const left=collectedDaysLeft(item?.deadline);
  return left===null||left>=0;
}
function collectedMapOpenFilter(list,filter=collected.mapFilter){
  if(filter==='rec')return list.filter(item=>item.recommended===true||item.urgent===true);
  if(filter==='ai')return list.filter(item=>item.track==='AI 영상');
  if(filter==='shift')return list.filter(item=>item.track==='SHIFT · AI');
  return list;
}
function collectedMapOpenRow(item){
  const badges=[item.recommended?collectedMapBadge(`추천 ${Number(item.score)||0}`,'is-strong'):'',item.urgent?collectedMapBadge('마감 임박','is-warn'):'',collectedMapTrack(item.track),
    item.paidToolRequired?collectedMapBadge('유료 결제 필수','is-danger',item.paidToolQuote||''):'',item.onsiteRequired?collectedMapBadge('현장 참석','is-warn'):'',
    item.eligibility&&item.eligibility!=='됨'?collectedMapBadge('자격 확인 필요','is-warn'):'',collectedMapRewards(item),item.unverified?collectedMapBadge('원문 확인 전','is-muted'):''].join('');
  const changed=String(item.deadlineChanged||'').trim();
  return `<li class="cl-map-row"><div class="cl-map-main">
    <p class="cl-map-line">${collectedMapTitle(item)}${collectedMapDeadline(item)}</p>
    <p class="cl-map-badges">${badges}</p>
    ${changed?`<p class="cl-map-note">${escape(changed)}</p>`:''}${collectedMapReasons(item.reasons)}
  </div><div class="cl-map-open">${collectedLink(item.url,'원문 열기')}</div></li>`;
}
function collectedMapBoardRow(item){
  const due=String(item.deadline||'').replace('T',' ');
  const detail=item.next&&(item.next.text||item.next.date)?item.next:item.result&&(item.result.text||item.result.date)?item.result:null;
  const note=detail?.text||'';
  const when=detail?.date||'';
  const meta=[item.kind,item.owner,due?`${collectedDay(due)}${due.length>10?' '+due.slice(11,16):''} 마감`:''].map(part=>String(part||'').trim()).filter(Boolean);
  return `<li class="cl-map-board-row"><p class="cl-map-line">${collectedMapTitle(item)}${item.aiVideo?collectedMapBadge('AI 영상','is-accent'):''}</p>
    ${meta.length?`<p class="cl-map-meta">${meta.map(part=>`<span>${escape(part)}</span>`).join('')}</p>`:''}
    ${note||when?`<p class="cl-map-note">${when?`<span class="cl-map-when">${escape(collectedDay(when))}</span>`:''}${when&&note?' ':''}${escape(note)}</p>`:''}</li>`;
}
function collectedMapBody(){
  const data=collected.contestMap;
  if(!data){
    if(collected.contestMapError)return `<div class="cl-state is-error" role="alert"><p>${escape(collected.contestMapError)}</p><button type="button" class="btn small" data-cl-action="refresh" data-cl-key="map-refresh">다시 불러오기</button></div>`;
    return '<div class="cl-state" role="status"><p>공모 지도를 불러오고 있어요.</p></div>';
  }
  const error=collected.contestMapError?`<div class="cl-inline-error" role="alert">${escape(collected.contestMapError)}</div>`:'';
  if(!data.ready||!data.map)return `${error}<div class="cl-state"><p><b>아직 올라온 공모 지도가 없습니다.</b></p><p>자동화 서버가 하루 세 번 공모 지도를 올리면 여기에 바로 표시됩니다.</p></div>`;
  const map=data.map,summary=map.summary||{};
  const picks=(map.topPicks||[]).filter(collectedMapIsOpen).sort((a,b)=>(Number(b.score)||0)-(Number(a.score)||0)).slice(0,5);
  const asOf=String(map.asOf||'').trim();
  const pickPart=`<section class="cl-map-section" aria-labelledby="cl-map-picks"><div class="cl-map-head"><h2 id="cl-map-picks">지금 할 만한 공모 추천</h2>${asOf?`<span class="cl-map-asof">${escape(asOf)}</span>`:''}</div>
    <p class="cl-map-sub">무료 또는 보유 도구로 바로 도전할 수 있는 공고 중 점수가 높은 순으로 추렸습니다.</p>
    ${picks.length?`<ol class="cl-map-list">${picks.map((item,i)=>collectedMapPick(item,i+1)).join('')}</ol>`:'<p class="cl-empty">지금 바로 추천할 만한 공고가 없습니다.</p>'}</section>`;
  const board=map.board||[];
  const stage=name=>board.filter(item=>item.stage===name);
  const group=(label,items)=>items.length?`<div class="cl-map-group"><h3>${escape(label)} <span class="cl-filter-count">${items.length}</span></h3><ul class="cl-map-board">${items.map(collectedMapBoardRow).join('')}</ul></div>`:'';
  const waiting=stage('결과 기다림');
  const progress=`<section class="cl-map-section" aria-labelledby="cl-map-progress"><div class="cl-map-head"><h2 id="cl-map-progress">진행 현황</h2></div>
    <dl class="cl-map-stats">${COLLECTED_MAP_PROGRESS.map(([key,label])=>`<div${key==='overdue'&&Number(summary[key])>0?' class="is-warn"':''}><dt>${escape(label)}</dt><dd>${collectedMapNumber(summary[key])}</dd></div>`).join('')}</dl>
    ${group('준비 중',stage('준비 중'))}${group('선정',stage('선정'))}
    ${waiting.length?`<details class="cl-map-group cl-map-fold"><summary><h3>결과 기다림 <span class="cl-filter-count">${waiting.length}</span></h3></summary><ul class="cl-map-board">${waiting.map(collectedMapBoardRow).join('')}</ul></details>`:''}</section>`;
  const open=(map.open||[]).filter(collectedMapIsOpen),shown=collectedMapOpenFilter(open);
  const filters=`<div class="segmented cl-map-filters" role="group" aria-label="열린 공모 거르기">${COLLECTED_MAP_FILTERS.map(([id,label])=>`<button type="button" data-cl-action="map-filter" data-cl-filter="${id}" data-cl-key="map-filter:${id}" aria-pressed="${collected.mapFilter===id}">${escape(label)}<span class="cl-filter-count">${collectedMapOpenFilter(open,id).length}</span></button>`).join('')}</div>`;
  const openPart=`<section class="cl-map-section" aria-labelledby="cl-map-open"><div class="cl-map-head"><h2 id="cl-map-open">낼 수 있는 공모</h2>${filters}</div>
    ${shown.length?`<ul class="cl-map-list">${shown.map(collectedMapOpenRow).join('')}</ul>`:'<p class="cl-empty">조건에 맞는 열린 공모가 없습니다.</p>'}</section>`;
  return `<div class="cl-map" data-cl-map>${error}${pickPart}${progress}${openPart}</div>`;
}

// ── 솔리오 디자인부 공동 템플릿(2026-12-08, docs/설계_솔리오_디자인부_공동템플릿_20261208.md 6절 · 8.1절) ──
// 디자인 참고 칸에서만 켜진다. 수집 보기 넷 옆에 큐레이션 보기 넷(공동 제공 중 · 고정됨 · 초안 · 삭제됨)을 두고,
// 공동 제공 중 · 고정됨 · 초안은 /api/collected/design/curation 원장(items)에서 바로 그린다(수동 초안 · 내린 템플릿 · 30일 지난 복원 항목도 빠지지 않게).
// 삭제됨은 items(status deleted)와 deletedSources(active)를 출처 열쇠(src:<sourceId>, 출처가 없으면 tpl:<id>)로 합친다.
// 판 번호(expectedRevision)는 템플릿 문서가 있으면 템플릿 것, 없을 때만 삭제 출처 것이다(설계 4.4 3항).
// 화면 글은 8.1절 확정 문구표 그대로다.
const COLLECTED_DESIGN_VIEWS=[['published','공동 제공 중'],['pinned','고정됨'],['draft','초안'],['deleted','삭제됨']];
const COLLECTED_DESIGN_TEXT=Object.freeze({
  add:'템플릿 직접 추가',publishOff:'공동 제공 켜기',publishOn:'제공 중',pinOff:'상단 고정',pinOn:'고정 해제',edit:'설계도 다듬기',
  remove:'삭제',removeConfirm:'솔리오 디자인부 제공에서 빼고 다음 수집에도 올리지 않습니다.',
  restore:'초안으로 되살리기',purge:'완전 비우기',unblock:'차단 목록에서 비우기',
  missing:'공동 제공을 켜려면 템플릿 이름, 한 줄 설명, 사이트 성격, 레이아웃 유형, 섹션 흐름 3개 이상, 제목 글자 위계, 가져올 점과 피할 점을 먼저 채워 주세요.',
  conflict:'다른 화면에서 먼저 바뀌었습니다. 최신 내용을 다시 불러온 뒤 저장해 주세요.',
  tooBig:'제공 중인 템플릿 전체 용량이 한도를 넘었습니다. 쓰지 않는 템플릿을 내리거나 설명을 줄여 주세요.',
  // 되돌릴 수 없는 비우기의 확인 문구(Fable CD2 · 네온 확정)
  purgeConfirm:'템플릿 기록을 완전히 지웁니다. 지운 뒤에는 원래 내용으로 되돌릴 수 없습니다.',
  unblockConfirm:'이 출처를 차단 목록에서 비웁니다. 다음 수집에 다시 올라올 수 있습니다.',
  unblockPickedConfirm:'고른 출처 {count}개를 차단 목록에서 비웁니다. 다음 수집에 다시 올라올 수 있습니다.',
  // 큐레이션 보기 상태 문구(카본 C3 · D3 · Fable CD3 · 네온 확정)
  loading:'공동 템플릿 목록을 불러오고 있습니다.',empty:'아직 여기에 놓인 템플릿이 없습니다.',readFailed:'공동 템플릿 목록을 불러오지 못했습니다.',
  writeFailed:'요청을 처리하지 못했습니다. 잠시 뒤 다시 해 주세요.',
});
const COLLECTED_DESIGN_SITE_TYPES=[['brand','브랜드 소개'],['product','제품과 앱'],['service','서비스와 예약'],['portfolio','포트폴리오']];
const COLLECTED_DESIGN_TONES=[['light','밝은 바탕'],['dark','어두운 바탕'],['mixed','섞은 바탕']];
const COLLECTED_DESIGN_DENSITIES=[['airy','넉넉하게'],['balanced','보통'],['compact','촘촘하게']];
const COLLECTED_DESIGN_RADII=[['sharp','각진 모서리'],['soft','둥근 모서리'],['pill','알약 모서리']];
const COLLECTED_DESIGN_PALETTE=[['surface','바탕'],['ink','글자'],['accent','강조']];
// 레이아웃 유형 기본 꼴 여섯(직접 적어도 된다)
const COLLECTED_DESIGN_LAYOUTS=['editorial-showcase','product-landing','service-booking','portfolio-grid','dark-tech','content-hub'];
// 서버 규격(design-templates.mjs DESIGN_TEMPLATE_LIMITS)과 같은 한도
const COLLECTED_DESIGN_LIMITS=Object.freeze({title:60,summary:140,moodTags:6,moodTag:20,layoutArchetype:60,sectionFlow:8,sectionFlowMin:3,section:60,typography:100,rules:4,rule:140,adminNote:300,purgeBatch:100});
// 서버가 알려 주는 빠진 칸 이름 → 편집 창의 칸
const COLLECTED_DESIGN_MISSING={title:'title',summary:'summary',siteTypes:'siteTypes','blueprint.layoutArchetype':'layoutArchetype','blueprint.sectionFlow':'sectionFlow',
  'blueprint.typography.heroScale':'heroScale','blueprint.designRules.adopt':'adopt','blueprint.designRules.avoid':'avoid'};
// 편집 창 안내 문구(Fable F3 · F4). 확정 문구표(COLLECTED_DESIGN_TEXT)와 따로 둔다.
const COLLECTED_DESIGN_EDITOR_TEXT=Object.freeze({
  perLine:'한 줄에 하나씩 적어 주세요.',byComma:'쉼표로 나누어 적어 주세요.',
  closeAsk:'바뀐 내용이 있습니다. 저장하지 않고 닫으시겠습니까?',closeYes:'닫기 확인',closeNo:'계속 쓰기',
  titleEmpty:'템플릿 이름을 적어 주세요.',
  color:'참고 색 힌트의 {label} 색은 #FAF9F6처럼 # 뒤에 여섯 자리로 적어 주세요.',
  moodCount:'분위기 태그는 {max}개까지 적을 수 있어요.',moodLength:'분위기 태그 하나는 {max}자까지 적어 주세요.',
  linesCount:'{label}은 한 줄에 하나씩 {max}개까지 적어 주세요.',lineLength:'{label} 한 줄은 {max}자까지 적어 주세요.',
  invalid:'{label} 값을 확인해 주세요.',invalidAny:'입력한 값을 확인해 주세요.'});
// 참고 색 칸의 보기 값
const COLLECTED_DESIGN_PALETTE_SAMPLE={surface:'#FAF9F6',ink:'#1A1A1A',accent:'#2F6FEB'};
const collectedDesignPaletteField=key=>'palette'+key[0].toUpperCase()+key.slice(1);
// 서버 오류의 칸 이름 → 편집 창의 칸과 한글 이름(영문 칸 이름이 화면에 그대로 나오지 않게)
const COLLECTED_DESIGN_FIELD_LABELS=[['title','title','템플릿 이름'],['summary','summary','한 줄 설명'],['siteTypes','siteTypes','사이트 성격'],['moodTags','moodTags','분위기 태그'],
  ['blueprint.layoutArchetype','layoutArchetype','레이아웃 유형'],['blueprint.sectionFlow','sectionFlow','섹션 흐름'],
  ['blueprint.typography.heroScale','heroScale','제목 글자 위계'],['blueprint.typography.bodyReadability','bodyReadability','본문 가독성'],['blueprint.typography.hierarchyNote','hierarchyNote','위계 메모'],
  ['blueprint.designRules.adopt','adopt','가져올 점'],['blueprint.designRules.avoid','avoid','피할 점'],
  ['blueprint.visualSystem.paletteHint.surface','paletteSurface','참고 색 힌트의 바탕'],['blueprint.visualSystem.paletteHint.ink','paletteInk','참고 색 힌트의 글자'],
  ['blueprint.visualSystem.paletteHint.accent','paletteAccent','참고 색 힌트의 강조'],['blueprint.visualSystem','surfaceTone','바탕 성향과 밀도'],['adminNote','adminNote','관리자 메모']];
function collectedDesignFieldOf(serverField){
  const name=String(serverField||'');
  return COLLECTED_DESIGN_FIELD_LABELS.find(([key])=>name===key||name.startsWith(key+'[')||name.startsWith(key+'.'))||null;
}

function collectedDesignFresh(){return {curation:null,loading:false,error:'',editor:null,confirm:null,picked:new Set()};}
function collectedDesignViewActive(){return collected.section==='design'&&COLLECTED_DESIGN_VIEWS.some(([id])=>id===collected.view);}
const collectedDesignItems=()=>Array.isArray(collected.design.curation?.items)?collected.design.curation.items.filter(item=>item&&typeof item.id==='string'):[];
const collectedDesignMeta=()=>collected.design.curation?.meta||{};
const collectedDesignNumber=value=>Number.isSafeInteger(Number(value))&&Number(value)>=0?Number(value):0;
// 원장에서 사라진 출처의 고른 표시는 지운다
function collectedDesignPrune(){
  const keep=new Set(collectedDesignDeleted().filter(entry=>entry.templateId===null).map(entry=>entry.key));
  for(const key of [...collected.design.picked])if(!keep.has(key))collected.design.picked.delete(key);
  if(collected.design.confirm&&!collectedDesignConfirmTarget(collected.design.confirm))collected.design.confirm=null;
}
// 열린 확인 줄: 'remove:<key>' · 'purge:<key>' · 'unblock:<key>' · 'unblock-picked' (한 번에 하나만)
const COLLECTED_DESIGN_CONFIRMS=['remove','purge','unblock'];
const collectedDesignConfirmKey=(kind,key)=>kind+':'+key;
function collectedDesignConfirmTarget(confirm){
  if(confirm==='unblock-picked')return collectedDesignDeleted().some(entry=>entry.templateId===null);
  const at=String(confirm||'').indexOf(':'),kind=String(confirm).slice(0,at),key=String(confirm).slice(at+1);
  if(at<0||!COLLECTED_DESIGN_CONFIRMS.includes(kind))return false;
  if(kind==='remove')return Boolean(collectedDesignTargetOf(key));
  const entry=collectedDesignDeleted().find(item=>item.key===key);
  return Boolean(entry&&(kind==='purge'?entry.templateId:entry.templateId===null));
}
// 확인 줄이 지금 칸 · 보기에 실제로 그려져 있는가(주기 읽기 보류는 이때만, 카본 D2 · Fable CD1)
function collectedDesignConfirmShown(){
  if(collected.section!=='design'||!collected.design.confirm)return false;
  return collectedBody().includes(' data-cl-confirm=');
}
// 공동 제공 중: 고정 먼저 → 고정 순서 → 게시 시각 새것부터(고객 카탈로그와 같은 차례)
function collectedDesignOrder(a,b){
  if((a.pinned===true)!==(b.pinned===true))return a.pinned===true?-1:1;
  if(a.pinned===true&&b.pinned===true&&a.pinOrder!==b.pinOrder)return (a.pinOrder??Infinity)-(b.pinOrder??Infinity);
  return String(b.publishedAt||'').localeCompare(String(a.publishedAt||''))||(a.id<b.id?-1:a.id>b.id?1:0);
}
function collectedDesignList(view){
  const items=collectedDesignItems();
  if(view==='published')return items.filter(item=>item.status==='published').sort(collectedDesignOrder);
  if(view==='pinned')return items.filter(item=>item.status==='published'&&item.pinned===true).sort(collectedDesignOrder);
  if(view==='draft')return items.filter(item=>item.status==='draft').sort((a,b)=>String(b.updatedAt||'').localeCompare(String(a.updatedAt||''))||(a.id<b.id?-1:1));
  return [];
}
// 삭제됨: 템플릿 원장의 삭제 항목과 활성 삭제 출처를 출처 열쇠로 하나씩만
function collectedDesignDeleted(){
  const cur=collected.design.curation;
  if(!cur)return [];
  const merged=new Map();
  for(const item of collectedDesignItems())if(item.status==='deleted'){
    const key=item.sourceId?'src:'+item.sourceId:'tpl:'+item.id;
    merged.set(key,{key,item,source:null});
  }
  for(const source of Array.isArray(cur.deletedSources)?cur.deletedSources:[])if(source?.active===true&&typeof source.sourceId==='string'){
    const key='src:'+source.sourceId,entry=merged.get(key)||{key,item:null,source:null};
    entry.source=source;merged.set(key,entry);
  }
  return [...merged.values()].map(({key,item,source})=>({key,item,source,
    sourceId:item?.sourceId??source?.sourceId??null,
    templateId:item?item.id:(source?.templateId??null),
    revision:item?item.revision:source.revision,
    title:String(item?.title||source?.preview?.title||''),
    origin:String(source?.preview?.source||item?.provenance?.origin||''),
    url:source?.preview?.url||'',
    deletedAt:item?.deletedAt||source?.deletedAt||'',
    reason:String(source?.reason||item?.deletedReason||'')}))
    .sort((a,b)=>String(b.deletedAt).localeCompare(String(a.deletedAt))||(a.key<b.key?-1:1));
}
function collectedDesignCounts(){
  if(!collected.design.curation)return null;
  return {published:collectedDesignList('published').length,pinned:collectedDesignList('pinned').length,draft:collectedDesignList('draft').length,deleted:collectedDesignDeleted().length};
}

// 머리 요약 줄과 「템플릿 직접 추가」
function collectedDesignTop(){
  const design=collected.design,cur=design.curation;
  const error=design.error?`<div class="cl-inline-error" role="alert">${escape(design.error)}</div>`:'';
  if(!cur)return error;
  const meta=collectedDesignMeta();
  const line=`솔리오 디자인부에 ${collectedDesignNumber(meta.publishedCount)}개 제공 중, 상단 고정 ${collectedDesignNumber(meta.pinnedCount)}개`;
  const add=cur.canManage?`<button type="button" class="btn small" data-cl-action="tpl-new" data-cl-key="tpl-new" ${design.editor?'disabled':''}>${escape(COLLECTED_DESIGN_TEXT.add)}</button>`:'';
  return `${error}<div class="cl-tpl-summary"><p class="cl-tpl-summary-line">${escape(line)}</p>${add}</div>`;
}

// 이 카드가 가리키는 것: 템플릿(tpl:<id>) 또는 아직 등록하지 않은 수집 줄(src:<sourceId>)
function collectedDesignTargetOf(key){
  const [kind,...rest]=String(key||'').split(':'),id=rest.join(':');
  if(kind==='tpl'){const doc=collectedDesignItems().find(item=>item.id===id);return doc?{key,doc,row:null}:null;}
  if(kind==='src'){
    const row=(collected.views.design?.rows||[]).find(item=>item.id===id&&item.deleted!==true);
    if(!row)return null;
    const doc=row.curation?.id?collectedDesignItems().find(item=>item.id===row.curation.id)||null:null;
    return doc?{key:'tpl:'+doc.id,doc,row}:{key,doc:null,row};
  }
  return null;
}
const collectedDesignKeyOf=(doc,row)=>doc?'tpl:'+doc.id:'src:'+row.id;

// 카드 밑 「솔리오 디자인부 제공」 줄. 원장을 아직 못 읽었거나, 원장에 없는 템플릿 요약만 있으면 그리지 않는다(다음 읽기에 붙는다).
function collectedDesignRowBar(row){
  const cur=collected.design.curation;
  if(!cur?.canManage||row.deleted===true)return '';
  const doc=row.curation?.id?collectedDesignItems().find(item=>item.id===row.curation.id)||null:null;
  if(row.curation&&!doc)return '';
  if(doc&&doc.status==='deleted')return '';
  return collectedDesignBar(doc,row);
}
function collectedDesignBar(doc,row,{order=null}={}){
  const key=collectedDesignKeyOf(doc,row),busy=collected.busy.has(key)||Boolean(collected.design.editor);
  const label=escape(doc?.title||row?.title||'');
  const on=doc?.status==='published',pinned=on&&doc.pinned===true,T=COLLECTED_DESIGN_TEXT;
  const attr=`data-cl-target="${escape(key)}" ${busy?'disabled':''}`;
  const keyAttr=name=>`data-cl-key="${escape(name+':'+key)}"`;
  const buttons=[
    // 상태에 따라 단추 글 자체가 바뀌므로 aria-pressed를 함께 달지 않는다(Fable CA2 · CC2)
    `<button type="button" class="btn small${on?' is-on':''}" data-cl-action="tpl-publish" ${keyAttr('tpl-publish')} ${attr}>${escape(on?T.publishOn:T.publishOff)}</button>`,
    on?`<button type="button" class="btn small quiet${pinned?' is-on':''}" data-cl-action="tpl-pin" ${keyAttr('tpl-pin')} ${attr}>${escape(pinned?T.pinOn:T.pinOff)}</button>`:'',
    `<button type="button" class="btn small quiet" data-cl-action="tpl-edit" ${keyAttr('tpl-edit')} ${attr}>${escape(T.edit)}</button>`,
    `<button type="button" class="btn small quiet cl-tpl-remove" data-cl-action="tpl-remove" ${keyAttr('tpl-remove')} aria-expanded="${collected.design.confirm===collectedDesignConfirmKey('remove',key)}" ${attr}>${escape(T.remove)}</button>`,
  ];
  // 고정됨 보기: 위 · 아래로 옮겨 우선순위를 저장한다
  if(order){
    buttons.push(`<button type="button" class="btn small quiet" data-cl-action="tpl-move" data-cl-dir="up" ${keyAttr('tpl-move-up')} ${attr} ${order.first?'disabled':''}>위로</button>`);
    buttons.push(`<button type="button" class="btn small quiet" data-cl-action="tpl-move" data-cl-dir="down" ${keyAttr('tpl-move-down')} ${attr} ${order.last?'disabled':''}>아래로</button>`);
  }
  const confirm=collected.design.confirm===collectedDesignConfirmKey('remove',key)?`<div class="cl-tpl-confirm" data-cl-confirm="remove" role="group" aria-label="${label} ${escape(T.remove)}"><p>${escape(T.removeConfirm)}</p><div class="cl-tpl-actions"><button type="button" class="btn small danger" data-cl-action="tpl-remove-yes" ${keyAttr('tpl-remove-yes')} ${attr}>${escape(T.remove)}</button><button type="button" class="btn small quiet" data-cl-action="tpl-remove-no" ${keyAttr('tpl-remove-no')} data-cl-target="${escape(key)}">닫기</button></div></div>`:'';
  return `<div class="cl-tpl-bar"><p class="cl-block-title">솔리오 디자인부 제공</p><div class="cl-tpl-actions" role="group" aria-label="${label} 솔리오 디자인부 제공">${buttons.join('')}</div>${confirm}</div>`;
}

const collectedDesignSiteLabel=id=>COLLECTED_DESIGN_SITE_TYPES.find(([key])=>key===id)?.[1]||'';
function collectedDesignCard(doc,{order=null}={}){
  const bp=doc.blueprint||{},flow=Array.isArray(bp.sectionFlow)?bp.sectionFlow:[];
  const sites=(doc.siteTypes||[]).map(collectedDesignSiteLabel).filter(Boolean);
  const state=doc.status==='published'?(doc.pinned===true?'고정됨':'공동 제공 중'):'초안';
  const detail=[
    bp.layoutArchetype?`<div><dt>레이아웃 유형</dt><dd>${escape(bp.layoutArchetype)}</dd></div>`:'',
    flow.length?`<div><dt>섹션 흐름</dt><dd><ol class="cl-tpl-flow">${flow.map(step=>`<li>${escape(step)}</li>`).join('')}</ol></dd></div>`:'',
    bp.typography?.heroScale?`<div><dt>제목 글자 위계</dt><dd>${escape(bp.typography.heroScale)}</dd></div>`:'',
    doc.adminNote?`<div><dt>관리자 메모</dt><dd>${escape(doc.adminNote)}</dd></div>`:'',
  ].join('');
  return `<article class="cl-card cl-tpl-card" data-cl-tpl="${escape(doc.id)}" aria-labelledby="cl-tpl-${escape(doc.id)}">
    <div class="cl-card-meta"><span class="cl-badge">${escape(state)}</span>${doc.provenance?.origin?`<span class="cl-source">${escape(doc.provenance.origin)}</span>`:''}${doc.provenance?.collectedAt?`<span>${escape(collectedDay(doc.provenance.collectedAt))} 수집</span>`:''}${sites.map(site=>`<span class="cl-tpl-site">${escape(site)}</span>`).join('')}</div>
    <h3 class="cl-card-title" id="cl-tpl-${escape(doc.id)}">${escape(doc.title)}</h3>
    ${doc.summary?`<p class="cl-summary">${escape(doc.summary)}</p>`:''}
    ${detail?`<dl class="cl-take cl-tpl-detail">${detail}</dl>`:''}
    ${collected.design.curation?.canManage?collectedDesignBar(doc,null,{order}):''}
  </article>`;
}
function collectedDesignDeletedCard(entry){
  const busy=collected.busy.has(entry.key)||Boolean(collected.design.editor),T=COLLECTED_DESIGN_TEXT,label=escape(entry.title);
  const manage=collected.design.curation?.canManage===true;
  const attr=`data-cl-target="${escape(entry.key)}" ${busy?'disabled':''}`,keyAttr=name=>`data-cl-key="${escape(name+':'+entry.key)}"`;
  const unlinked=entry.templateId===null,picked=collected.design.picked.has(entry.key);
  const pick=manage&&unlinked?`<input type="checkbox" class="cl-tpl-pick" data-cl-action="tpl-pick" ${keyAttr('tpl-pick')} aria-label="${label}" ${picked?'checked':''} ${attr}>`:'';
  // 완전 비우기 · 차단 목록에서 비우기도 삭제처럼 한 번 더 묻는다(Fable CD2)
  const kind=unlinked?'unblock':'purge',open=collected.design.confirm===collectedDesignConfirmKey(kind,entry.key);
  const buttons=[`<button type="button" class="btn small" data-cl-action="tpl-restore" ${keyAttr('tpl-restore')} ${attr}>${escape(T.restore)}</button>`,
    unlinked?`<button type="button" class="btn small quiet" data-cl-action="tpl-unblock" ${keyAttr('tpl-unblock')} aria-expanded="${open}" ${attr}>${escape(T.unblock)}</button>`
      :`<button type="button" class="btn small quiet cl-tpl-remove" data-cl-action="tpl-purge" ${keyAttr('tpl-purge')} aria-expanded="${open}" ${attr}>${escape(T.purge)}</button>`];
  const word=unlinked?T.unblock:T.purge;
  const confirm=manage&&open?`<div class="cl-tpl-confirm" data-cl-confirm="${kind}" role="group" aria-label="${label} ${escape(word)}"><p>${escape(unlinked?T.unblockConfirm:T.purgeConfirm)}</p><div class="cl-tpl-actions"><button type="button" class="btn small danger" data-cl-action="tpl-${kind}-yes" ${keyAttr(`tpl-${kind}-yes`)} ${attr}>${escape(word)}</button><button type="button" class="btn small quiet" data-cl-action="tpl-${kind}-no" ${keyAttr(`tpl-${kind}-no`)} data-cl-target="${escape(entry.key)}">닫기</button></div></div>`:'';
  const bar=manage?`<div class="cl-tpl-bar"><div class="cl-tpl-actions" role="group" aria-label="${label}">${buttons.join('')}</div>${confirm}</div>`:'';
  return `<article class="cl-card cl-tpl-card is-deleted" data-cl-deleted="${escape(entry.key)}" aria-labelledby="cl-del-${escape(entry.key)}">
    <div class="cl-card-meta">${pick}<span class="cl-badge">삭제됨</span>${entry.origin?`<span class="cl-source">${escape(entry.origin)}</span>`:''}${entry.deletedAt?`<span>${escape(collectedDay(entry.deletedAt))}</span>`:''}</div>
    <h3 class="cl-card-title" id="cl-del-${escape(entry.key)}">${escape(entry.title)}</h3>
    ${entry.url?`<div class="cl-card-links">${collectedLink(entry.url,'원본 열기')}</div>`:''}
    ${entry.reason?`<p class="cl-note"><span>메모</span> ${escape(entry.reason)}</p>`:''}
    ${bar}
  </article>`;
}
// 고른 출처 수(차단 목록에서 비우기 도구줄 · 확인 문구가 함께 쓴다)
const collectedDesignPicked=()=>collectedDesignDeleted().filter(entry=>entry.templateId===null&&collected.design.picked.has(entry.key)).slice(0,COLLECTED_DESIGN_LIMITS.purgeBatch);
function collectedDesignBody(){
  const design=collected.design,cur=design.curation,T=COLLECTED_DESIGN_TEXT;
  if(!cur){
    if(design.error)return `<div class="cl-state is-error" role="alert"><p>${escape(design.error)}</p><button type="button" class="btn small" data-cl-action="refresh" data-cl-key="tpl-refresh">다시 불러오기</button></div>`;
    return `<div class="cl-state" role="status"><p>${escape(T.loading)}</p></div>`;
  }
  if(collected.view==='deleted'){
    const entries=collectedDesignDeleted();
    const pickedCount=collectedDesignPicked().length,open=design.confirm==='unblock-picked',busy=collected.busy.has('tpl-unblock-picked')||Boolean(design.editor);
    const confirm=open?`<div class="cl-tpl-confirm" data-cl-confirm="unblock-picked" role="group" aria-label="${escape(T.unblock)}"><p>${escape(T.unblockPickedConfirm.replace('{count}',String(pickedCount)))}</p><div class="cl-tpl-actions"><button type="button" class="btn small danger" data-cl-action="tpl-unblock-picked-yes" data-cl-key="tpl-unblock-picked-yes" ${pickedCount&&!busy?'':'disabled'}>${escape(T.unblock)}</button><button type="button" class="btn small quiet" data-cl-action="tpl-unblock-picked-no" data-cl-key="tpl-unblock-picked-no">닫기</button></div></div>`:'';
    const tools=cur.canManage&&entries.some(entry=>entry.templateId===null)?`<div class="cl-tpl-bulk"><button type="button" class="btn small quiet" data-cl-action="tpl-unblock-picked" data-cl-key="tpl-unblock-picked" aria-expanded="${open}" ${pickedCount&&!busy?'':'disabled'}>${escape(T.unblock)}<span class="cl-filter-count">${pickedCount}</span></button>${confirm}</div>`:'';
    return entries.length?`${tools}<div class="cl-list">${entries.map(collectedDesignDeletedCard).join('')}</div>`:`<p class="cl-empty">${escape(T.empty)}</p>`;
  }
  const list=collectedDesignList(collected.view);
  if(!list.length)return `<p class="cl-empty">${escape(T.empty)}</p>`;
  const pinnedView=collected.view==='pinned';
  return `<div class="cl-list">${list.map((doc,i)=>collectedDesignCard(doc,pinnedView?{order:{first:i===0,last:i===list.length-1}}:{})).join('')}</div>`;
}

// ── 편집 창(설계도 다듬기 · 템플릿 직접 추가) ──
// 열린 동안 주기 읽기를 쉬고(collectedRefreshHeld), 쓰는 글은 상태에 담아 다시 그려도 지워지지 않는다.
function collectedDesignUuid(){
  const c=typeof crypto!=='undefined'?crypto:null;
  if(typeof c?.randomUUID==='function')return c.randomUUID();
  const bytes=new Uint8Array(16);
  if(typeof c?.getRandomValues==='function')c.getRandomValues(bytes);else for(let i=0;i<16;i++)bytes[i]=Math.floor(Math.random()*256);
  bytes[6]=(bytes[6]&0x0f)|0x40;bytes[8]=(bytes[8]&0x3f)|0x80;
  const hex=[...bytes].map(b=>b.toString(16).padStart(2,'0')).join('');
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
}
// 한도에서 자를 때 짝 잃은 상위 서로게이트가 끝에 남지 않게 한다(Fable CC4)
function collectedDesignCut(value,max){
  let text=String(value??'').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,max);
  const last=text.charCodeAt(text.length-1);
  if(last>=0xD800&&last<=0xDBFF)text=text.slice(0,-1);
  return text.trim();
}
// 한 줄 칸의 제어 문자(줄바꿈 · 탭 포함)와 보이지 않는 방향 문자는 서버가 거절한다(400). 보내기 전에 공백 하나로 접는다(Fable F1).
const collectedDesignOneLine=value=>String(value??'').replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g,'').replace(/\s*[\u0000-\u001f\u007f-\u009f]+\s*/g,' ').trim();
const collectedDesignLines=value=>String(value??'').split('\n').map(collectedDesignOneLine).filter(Boolean);
function collectedDesignFieldsOf(doc){
  const bp=doc?.blueprint||{},visual=bp.visualSystem||{},hint=visual.paletteHint||{},typo=bp.typography||{},rules=bp.designRules||{};
  return {title:doc?.title||'',summary:doc?.summary||'',siteTypes:[...(doc?.siteTypes||[])],moodTags:(doc?.moodTags||[]).join(', '),
    layoutArchetype:bp.layoutArchetype||'',sectionFlow:(bp.sectionFlow||[]).join('\n'),heroScale:typo.heroScale||'',bodyReadability:typo.bodyReadability||'',hierarchyNote:typo.hierarchyNote||'',
    adopt:(rules.adopt||[]).join('\n'),avoid:(rules.avoid||[]).join('\n'),
    surfaceTone:visual.surfaceTone||'light',density:visual.density||'balanced',radiusStyle:visual.radiusStyle||'soft',
    paletteSurface:hint.surface||'',paletteInk:hint.ink||'',paletteAccent:hint.accent||'',adminNote:doc?.adminNote||''};
}
// 바탕 색 글(#hex 또는 rgb())을 #RRGGBB로
function collectedDesignHex(value){
  const text=String(value||'').trim(),hex=/#([0-9a-f]{6}|[0-9a-f]{3})\b/i.exec(text);
  if(hex)return '#'+(hex[1].length===3?hex[1].split('').map(c=>c+c).join(''):hex[1]).toUpperCase();
  const rgb=/rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:[,/]\s*([0-9.]+)(%?))?/i.exec(text);
  // 거의 투명한 바탕(알파 0.05 이하)은 색으로 치지 않는다 — 검정 · 어두운 바탕으로 오인하지 않게(Fable CC3)
  if(rgb&&rgb[4]!==undefined){const alpha=Number(rgb[4])/(rgb[5]?100:1);if(!Number.isFinite(alpha)||alpha<=0.05)return '';}
  if(rgb&&[rgb[1],rgb[2],rgb[3]].every(n=>Number(n)<=255))return '#'+[rgb[1],rgb[2],rgb[3]].map(n=>Number(n).toString(16).padStart(2,'0')).join('').toUpperCase();
  return '';
}
// 미등록 수집 줄에서 첫 초안: 수집 정보(제목 · 요약 · 가져올 것 · 실측 글꼴과 색)로 채운다. 나머지는 사람이 채운다.
function collectedDesignFieldsFromRow(row){
  const L=COLLECTED_DESIGN_LIMITS,fields=collectedDesignFieldsOf(null),facts=Array.isArray(row?.facts)?row.facts:[],take=row?.take||{};
  const fact=pattern=>facts.find(item=>pattern.test(String(item?.label||'')))?.value||'';
  fields.title=collectedDesignCut(row?.title,L.title);
  fields.summary=collectedDesignCut(row?.summary||fact(/^소개$/)||take.where,L.summary);
  fields.heroScale=collectedDesignCut(fact(/제목/),L.typography);
  fields.bodyReadability=collectedDesignCut(fact(/본문/),L.typography);
  fields.adopt=[take.how,take.gain].map(line=>collectedDesignCut(line,L.rule)).filter(Boolean).slice(0,L.rules).join('\n');
  fields.avoid=[take.risk].map(line=>collectedDesignCut(line,L.rule)).filter(Boolean).join('\n');
  fields.moodTags=String(fact(/^태그$/)).split(',').map(tag=>collectedDesignCut(tag,L.moodTag)).filter(Boolean).slice(0,L.moodTags).join(', ');
  const surface=collectedDesignHex(fact(/바탕/));
  if(surface){
    fields.paletteSurface=surface;
    const n=parseInt(surface.slice(1),16),light=(0.299*(n>>16)+0.587*((n>>8)&255)+0.114*(n&255))/255;
    fields.surfaceTone=light<0.5?'dark':'light';
  }
  const radius=/(\d+(?:\.\d+)?)\s*px/.exec(String(fact(/모서리/)));
  if(radius){const px=Number(radius[1]);fields.radiusStyle=px<=2?'sharp':px>=20?'pill':'soft';}
  return fields;
}
// 보낼 본문(서버 save 계약). 빈 참고 색 칸은 보내지 않는다.
function collectedDesignPayload(editor,publish){
  const f=editor.fields,hint={},one=collectedDesignOneLine;
  for(const [key] of COLLECTED_DESIGN_PALETTE){const value=one(f[collectedDesignPaletteField(key)]);if(value)hint[key]=value.toUpperCase();}
  const body={title:one(f.title),summary:one(f.summary),siteTypes:COLLECTED_DESIGN_SITE_TYPES.map(([id])=>id).filter(id=>f.siteTypes.includes(id)),
    moodTags:String(f.moodTags||'').split(',').map(one).filter(Boolean),
    blueprint:{layoutArchetype:one(f.layoutArchetype),sectionFlow:collectedDesignLines(f.sectionFlow),
      visualSystem:{surfaceTone:f.surfaceTone,density:f.density,radiusStyle:f.radiusStyle,...(Object.keys(hint).length?{paletteHint:hint}:{})},
      typography:{heroScale:one(f.heroScale),bodyReadability:one(f.bodyReadability),hierarchyNote:one(f.hierarchyNote)},
      designRules:{adopt:collectedDesignLines(f.adopt),avoid:collectedDesignLines(f.avoid)}},
    adminNote:String(f.adminNote||'').replace(/[\r\n\t]+/g,' ').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]+/g,' ').replace(/ {2,}/g,' ').trim()};
  if(editor.mode==='new'){body.sourceId=null;body.requestId=editor.requestId;}
  else if(editor.mode==='row')body.sourceId=editor.sourceId;
  else{body.id=editor.id;body.expectedRevision=editor.revision;}
  if(publish)body.publish=true;
  return body;
}
// 저장 전에 잡는 분명한 입력 오류(Fable F3): 이름 빈 값 · 참고 색 꼴 · 개수와 길이 한도. { field, message } 또는 null.
function collectedDesignInputError(editor,body){
  const T=COLLECTED_DESIGN_EDITOR_TEXT,L=COLLECTED_DESIGN_LIMITS,fill=(text,map)=>text.replace(/\{(\w+)\}/g,(_,k)=>String(map[k]));
  if(!body.title)return {field:'title',message:T.titleEmpty};
  for(const [key,label] of COLLECTED_DESIGN_PALETTE){
    const value=body.blueprint.visualSystem.paletteHint?.[key];
    if(value!==undefined&&!/^#[0-9A-F]{6}$/.test(value))return {field:collectedDesignPaletteField(key),message:fill(T.color,{label})};
  }
  if(body.moodTags.length>L.moodTags)return {field:'moodTags',message:fill(T.moodCount,{max:L.moodTags})};
  if(body.moodTags.some(tag=>tag.length>L.moodTag))return {field:'moodTags',message:fill(T.moodLength,{max:L.moodTag})};
  const lists=[['sectionFlow','섹션 흐름',body.blueprint.sectionFlow,L.sectionFlow,L.section],['adopt','가져올 점',body.blueprint.designRules.adopt,L.rules,L.rule],['avoid','피할 점',body.blueprint.designRules.avoid,L.rules,L.rule]];
  for(const [field,label,list,max,itemMax] of lists){
    if(list.length>max)return {field,message:fill(T.linesCount,{label,max})};
    if(list.some(line=>line.length>itemMax))return {field,message:fill(T.lineLength,{label,max:itemMax})};
  }
  return null;
}
// 게시 완성도 7대 칸(서버 designMissingFields와 같은 차례 · 같은 이름)
function collectedDesignMissing(doc){
  const bp=doc?.blueprint||{},missing=[];
  if(!String(doc?.title||'').trim())missing.push('title');
  if(!String(doc?.summary||'').trim())missing.push('summary');
  if(!(doc?.siteTypes?.length>=1))missing.push('siteTypes');
  if(!String(bp.layoutArchetype||'').trim())missing.push('blueprint.layoutArchetype');
  if(!((bp.sectionFlow||[]).length>=COLLECTED_DESIGN_LIMITS.sectionFlowMin))missing.push('blueprint.sectionFlow');
  if(!String(bp.typography?.heroScale||'').trim())missing.push('blueprint.typography.heroScale');
  if(!((bp.designRules?.adopt||[]).length>=1))missing.push('blueprint.designRules.adopt');
  if(!((bp.designRules?.avoid||[]).length>=1))missing.push('blueprint.designRules.avoid');
  return missing;
}
// 빠진 칸으로 옮길 포커스 자리. 사이트 성격은 첫 체크 칸으로 간다(카본 C1 · Fable CC1).
const collectedDesignFieldFocus=name=>name==='siteTypes'?`tpl-field:siteTypes:${COLLECTED_DESIGN_SITE_TYPES[0][0]}`:`tpl-field:${name}`;
function collectedEditorOpen({mode,doc=null,row=null,missing=[],opener=''}){
  const fields=mode==='row'?collectedDesignFieldsFromRow(row):collectedDesignFieldsOf(doc);
  collected.design.confirm=null;
  collected.design.editor={mode,id:doc?.id||null,sourceId:mode==='row'?row.id:null,revision:doc?.revision??null,status:doc?.status||null,
    requestId:mode==='new'?collectedDesignUuid():null,fields,initial:JSON.stringify(fields),missing:missing.map(name=>COLLECTED_DESIGN_MISSING[name]).filter(Boolean),error:'',invalid:'',closing:false,busy:false,opener};
  const first=collected.design.editor.missing[0];
  collected.focus=collectedDesignFieldFocus(first||'title');
  collectedPaint();
}
function collectedEditorClose(){
  const opener=collected.design.editor?.opener||'';
  collected.design.editor=null;collected.focus=opener;collectedPaint();
}
// 처음 연 값과 달라졌는가
const collectedEditorDirty=editor=>Boolean(editor)&&JSON.stringify(editor.fields)!==editor.initial;
// 닫기 · Escape(Fable F4): 보내는 중에는 닫지 않는다. 바뀐 내용이 있으면 한 번 묻고, 없으면 바로 닫는다.
// 묻는 줄은 창 맨 위(제목 아래)에 그리고, Enter · Space 실수로 닫히지 않게 「계속 쓰기」에 포커스를 둔다(Fable r2 FA1).
function collectedEditorRequestClose(){
  const editor=collected.design.editor;
  if(!editor||editor.busy)return;
  if(!collectedEditorDirty(editor)){collectedEditorClose();return;}
  editor.closing=true;collected.focus='tpl-editor-close-no';collectedPaint();
}
function collectedEditorKeepWriting(){
  const editor=collected.design.editor;
  if(!editor)return;
  editor.closing=false;collected.focus='tpl-editor-close';collectedPaint();
}
function collectedEditorInput(input){
  const editor=collected.design.editor,name=input?.dataset?.clField;
  if(!editor||!name||!Object.hasOwn(editor.fields,name)||!collectedAllowed())return;
  if(name==='siteTypes'){
    const value=String(input.value||''),set=new Set(editor.fields.siteTypes);
    if(input.checked)set.add(value);else set.delete(value);
    editor.fields.siteTypes=COLLECTED_DESIGN_SITE_TYPES.map(([id])=>id).filter(id=>set.has(id));
  }else editor.fields[name]=String(input.value??'');
}
// 편집 창의 틀(열림 · 보내는 중 · 오류 · 빠진 칸)이 바뀔 때만 다시 그린다. 쓰는 글은 그대로 둔다.
function collectedDesignModalKey(){
  const e=collected.design.editor;
  return e?JSON.stringify([e.mode,e.id,e.sourceId,e.status,e.requestId,e.busy,e.error,e.missing,e.invalid,e.closing]):'';
}
function collectedDesignModal(){
  const editor=collected.design.editor;
  if(!editor)return '';
  const T=COLLECTED_DESIGN_TEXT,E=COLLECTED_DESIGN_EDITOR_TEXT,f=editor.fields,missing=new Set(editor.missing),L=COLLECTED_DESIGN_LIMITS,dis=editor.busy?'disabled':'';
  if(editor.invalid)missing.add(editor.invalid);
  const mark=name=>missing.has(name)?' is-missing':'',invalid=name=>missing.has(name)?' aria-invalid="true"':'';
  const input=(name,label,max,{list='',placeholder=''}={})=>`<label class="cl-tpl-field${mark(name)}"><span>${escape(label)}</span><input type="text" name="${name}" data-cl-field="${name}" data-cl-key="tpl-field:${name}" maxlength="${max}" value="${escape(f[name])}"${list?` list="${list}"`:''}${placeholder?` placeholder="${escape(placeholder)}"`:''}${invalid(name)} ${dis}></label>`;
  const area=(name,label,rows,max,placeholder='')=>`<label class="cl-tpl-field${mark(name)}"><span>${escape(label)}</span><textarea name="${name}" data-cl-field="${name}" data-cl-key="tpl-field:${name}" rows="${rows}" maxlength="${max}"${placeholder?` placeholder="${escape(placeholder)}"`:''}${invalid(name)} ${dis}>${escape(f[name])}</textarea></label>`;
  const select=(name,label,options)=>`<label class="cl-tpl-field"><span>${escape(label)}</span><select name="${name}" data-cl-field="${name}" data-cl-key="tpl-field:${name}" ${dis}>${options.map(([value,text])=>`<option value="${value}"${f[name]===value?' selected':''}>${escape(text)}</option>`).join('')}</select></label>`;
  const sites=`<fieldset class="cl-tpl-field cl-tpl-sites${mark('siteTypes')}"${invalid('siteTypes')}><legend>사이트 성격</legend><div class="cl-tpl-checks">${COLLECTED_DESIGN_SITE_TYPES.map(([id,label])=>`<label><input type="checkbox" name="siteTypes" value="${id}" data-cl-field="siteTypes" data-cl-key="tpl-field:siteTypes:${id}" ${f.siteTypes.includes(id)?'checked':''} ${dis}><span>${escape(label)}</span></label>`).join('')}</div></fieldset>`;
  const palette=`<fieldset class="cl-tpl-field"><legend>참고 색 힌트</legend><div class="cl-tpl-palette">${COLLECTED_DESIGN_PALETTE.map(([key,label])=>{const name=collectedDesignPaletteField(key);return `<label class="${missing.has(name)?'is-invalid':''}"><span>${escape(label)}</span><input type="text" name="${name}" data-cl-field="${name}" data-cl-key="tpl-field:${name}" maxlength="7" placeholder="${escape(COLLECTED_DESIGN_PALETTE_SAMPLE[key])}" value="${escape(f[name])}"${invalid(name)} ${dis}></label>`;}).join('')}</div></fieldset>`;
  const title=editor.mode==='new'?T.add:T.edit;
  const published=editor.status==='published';
  const actions=[`<button type="button" class="btn small quiet" data-cl-action="tpl-editor-close" data-cl-key="tpl-editor-close" ${dis}>닫기</button>`,
    `<button type="submit" class="btn small${published?' primary':' quiet'}" data-cl-key="tpl-editor-save" ${dis}>저장</button>`,
    published?'':`<button type="button" class="btn small primary" data-cl-action="tpl-editor-publish" data-cl-key="tpl-editor-publish" ${dis}>${escape(T.publishOff)}</button>`].join('');
  const closing=editor.closing?`<div class="cl-tpl-confirm" role="group" aria-label="${escape(E.closeYes)}"><p role="alert">${escape(E.closeAsk)}</p><div class="cl-tpl-actions"><button type="button" class="btn small danger" data-cl-action="tpl-editor-close-yes" data-cl-key="tpl-editor-close-yes" ${dis}>${escape(E.closeYes)}</button><button type="button" class="btn small quiet" data-cl-action="tpl-editor-close-no" data-cl-key="tpl-editor-close-no">${escape(E.closeNo)}</button></div></div>`:'';
  return `<div class="cl-modal-backdrop"><div class="cl-modal" role="dialog" aria-modal="true" aria-labelledby="cl-tpl-editor-title" tabindex="-1" data-cl-key="tpl-editor">
    <form class="cl-tpl-form" data-cl-tpl-form novalidate>
      <h2 id="cl-tpl-editor-title">${escape(title)}</h2>
      ${closing}
      ${editor.missing.length?`<p class="cl-tpl-alert" role="alert">${escape(T.missing)}</p>`:''}
      ${editor.error?`<p class="cl-tpl-alert" role="alert" tabindex="-1" data-cl-key="tpl-editor-error">${escape(editor.error)}</p>`:''}
      <div class="cl-tpl-grid">
        ${input('title','템플릿 이름',L.title)}
        ${input('summary','한 줄 설명',L.summary)}
        ${sites}
        ${input('layoutArchetype','레이아웃 유형',L.layoutArchetype,{list:'cl-tpl-layouts'})}<datalist id="cl-tpl-layouts">${COLLECTED_DESIGN_LAYOUTS.map(value=>`<option value="${value}"></option>`).join('')}</datalist>
        ${area('sectionFlow','섹션 흐름 3~8개',5,L.sectionFlow*(L.section+1),E.perLine)}
        ${input('heroScale','제목 글자 위계',L.typography)}
        ${area('adopt','가져올 점 1~4개',3,L.rules*(L.rule+1),E.perLine)}
        ${area('avoid','피할 점 1~4개',3,L.rules*(L.rule+1),E.perLine)}
      </div>
      <div class="cl-tpl-grid cl-tpl-optional">
        ${input('moodTags','분위기 태그',L.moodTags*(L.moodTag+2),{placeholder:E.byComma})}
        <div class="cl-tpl-row">${select('surfaceTone','바탕 성향',COLLECTED_DESIGN_TONES)}${select('density','밀도',COLLECTED_DESIGN_DENSITIES)}${select('radiusStyle','모서리 스타일',COLLECTED_DESIGN_RADII)}</div>
        ${palette}
        ${input('bodyReadability','본문 가독성',L.typography)}
        ${input('hierarchyNote','위계 메모',L.typography)}
        ${input('adminNote','관리자 메모',L.adminNote)}
      </div>
      <div class="cl-modal-actions">${actions}</div>
    </form>
  </div></div>`;
}
// 오류 → 확정 문구. 그 밖은 서버가 준 말 그대로.
function collectedDesignErrorText(error){
  const code=error?.code;
  if(code==='SYNK_DESIGN_TPL_CONFLICT')return COLLECTED_DESIGN_TEXT.conflict;
  if(code==='SYNK_DESIGN_TPL_CATALOG_TOO_BIG')return COLLECTED_DESIGN_TEXT.tooBig;
  if(code==='SYNK_DESIGN_TPL_INCOMPLETE')return COLLECTED_DESIGN_TEXT.missing;
  // 서버의 칸 이름(영문)은 한글 이름으로 바꿔 보인다(Fable F3)
  if(code==='SYNK_DESIGN_TPL_INVALID'){
    const field=collectedDesignFieldOf(error.field??error.details?.field),E=COLLECTED_DESIGN_EDITOR_TEXT;
    return field?E.invalid.replace('{label}',field[2]):E.invalidAny;
  }
  return error?.message||COLLECTED_DESIGN_TEXT.writeFailed;
}
// 큐레이션 쓰기 한 번. 성공하면 칸 · 원장을 다시 읽는다. 충돌(409) · 없음(404)이면 최신으로 다시 읽는다.
// focus: 끝난 뒤 옮길 자리. 보내는 동안 단추가 잠겨 있으니 시작 전에는 건드리지 않고, 잠금을 푼 뒤에 둔다(카본 D1).
async function collectedDesignWrite(path,body,key,{onError,focus=''}={}){
  if(collected.busy.has(key))return null;
  collected.busy.add(key);collectedPaint();
  const user=collected.userId;
  let result=null,failed=null;
  try{result=await api('/api/collected/design/curation/'+path,body);}
  catch(error){failed=error;}
  finally{collected.busy.delete(key);}
  if(user!==collected.userId)return null;
  if(focus)collected.focus=focus;
  if(failed){
    if(!onError?.(failed))notify(collectedDesignErrorText(failed));
    collectedPaint();
    if(failed.status===409||failed.status===404)await collectedLoad({quiet:true});
    return null;
  }
  collectedPaint();
  await collectedLoad({quiet:true});
  return result||{};
}
// 409 충돌 뒤 최신 원장을 읽었으면, 열린 창이 가리키는 템플릿의 판 번호(미등록 줄이었으면 새로 생긴 id까지)를 맞춘다(Fable F6)
function collectedEditorSync(editor){
  const items=collectedDesignItems();
  const doc=editor.id?items.find(item=>item.id===editor.id):editor.sourceId?items.find(item=>item.sourceId===editor.sourceId&&item.status!=='deleted'):null;
  if(!doc||doc.status==='deleted')return;
  if(editor.mode!=='tpl'){editor.mode='tpl';editor.id=doc.id;editor.opener=collectedEditorOpenerFor(editor.opener,doc.id);}
  editor.revision=doc.revision;editor.status=doc.status||editor.status;
}
// 미등록 줄(src:<sourceId>)에서 연 창의 돌아갈 자리를 새 템플릿(tpl:<id>) 단추로 바꾼다(Fable F5)
function collectedEditorOpenerFor(opener,id){
  const text=String(opener||''),at=text.indexOf(':src:');
  return at<0?text:text.slice(0,at)+':tpl:'+id;
}
// 저장이 안 됐을 때 창 안에 머물 자리: 빠진 칸 · 틀린 칸 · 오류 줄 · 첫 입력 칸 차례(Fable F5)
function collectedEditorFailFocus(editor){
  if(editor.missing.length)return collectedDesignFieldFocus(editor.missing[0]);
  if(editor.invalid)return collectedDesignFieldFocus(editor.invalid);
  return editor.error?'tpl-editor-error':'tpl-field:title';
}
async function collectedEditorSave(publish){
  const editor=collected.design.editor;
  if(!editor||editor.busy)return;
  editor.closing=false;
  const wantsPublish=publish&&editor.status!=='published';
  const body=collectedDesignPayload(editor,wantsPublish);
  // 이름 빈 값 · 색 꼴 같은 분명한 입력 오류는 보내기 전에 한글로 알린다(Fable F3)
  const wrong=collectedDesignInputError(editor,body);
  if(wrong){editor.missing=[];editor.invalid=wrong.field;editor.error=wrong.message;collected.focus=collectedDesignFieldFocus(wrong.field);collectedPaint();return;}
  editor.invalid='';
  // 게시 중인 템플릿의 저장과 공동 제공 켜기는 7대 칸이 다 차야 한다(서버도 같은 게이트로 422)
  if(wantsPublish||editor.status==='published'){
    const missing=collectedDesignMissing(body).map(name=>COLLECTED_DESIGN_MISSING[name]).filter(Boolean);
    if(missing.length){editor.missing=missing;editor.error='';collected.focus=collectedDesignFieldFocus(missing[0]);collectedPaint();return;}
  }
  editor.busy=true;editor.error='';editor.missing=[];
  const key=editor.mode==='tpl'?'tpl:'+editor.id:editor.mode==='row'?'src:'+editor.sourceId:'tpl-new';
  let conflicted=false;
  const saved=await collectedDesignWrite('save',body,key,{onError:error=>{
    if(collected.design.editor!==editor)return false;
    if(error.code==='SYNK_DESIGN_TPL_CONFLICT')conflicted=true;
    if(error.code==='SYNK_DESIGN_TPL_INCOMPLETE'){const told=Array.isArray(error.details?.missingFields)?error.details.missingFields.map(name=>COLLECTED_DESIGN_MISSING[name]).filter(Boolean):[];editor.missing=told.length?told:collectedDesignMissing(body).map(name=>COLLECTED_DESIGN_MISSING[name]).filter(Boolean);editor.error=editor.missing.length?'':COLLECTED_DESIGN_TEXT.missing;}
    else{
      editor.error=collectedDesignErrorText(error);
      if(error.code==='SYNK_DESIGN_TPL_INVALID')editor.invalid=collectedDesignFieldOf(error.field??error.details?.field)?.[1]||'';
    }
    return true;
  }});
  if(collected.design.editor!==editor)return;
  editor.busy=false;
  if(saved){
    // 미등록 줄의 첫 저장: 이제 그 카드의 단추 열쇠는 tpl:<새 id>다
    if(editor.mode==='row'){
      const id=typeof saved.item?.id==='string'?saved.item.id:collectedDesignItems().find(item=>item.sourceId===editor.sourceId&&item.status!=='deleted')?.id;
      if(id)editor.opener=collectedEditorOpenerFor(editor.opener,id);
    }
    collected.design.editor=null;collected.focus=editor.opener||'';
  }else{
    if(conflicted)collectedEditorSync(editor);
    collected.focus=collectedEditorFailFocus(editor);
  }
  collectedPaint();
}
function collectedDesignClick(action,button){
  const design=collected.design,T=COLLECTED_DESIGN_TEXT;
  if(action==='tpl-editor-close'){collectedEditorRequestClose();return;}
  if(action==='tpl-editor-close-yes'){if(design.editor&&!design.editor.busy)collectedEditorClose();return;}
  if(action==='tpl-editor-close-no'){collectedEditorKeepWriting();return;}
  if(action==='tpl-editor-publish'){void collectedEditorSave(true);return;}
  if(!design.curation?.canManage||design.editor)return;
  if(action==='tpl-new'){collectedEditorOpen({mode:'new',opener:'tpl-new'});return;}
  if(['tpl-unblock-picked','tpl-unblock-picked-yes','tpl-unblock-picked-no'].includes(action)){
    if(action==='tpl-unblock-picked'){
      if(!collectedDesignPicked().length)return;
      design.confirm=design.confirm==='unblock-picked'?null:'unblock-picked';
      collected.focus=design.confirm?'tpl-unblock-picked-yes':'tpl-unblock-picked';collectedPaint();return;
    }
    design.confirm=null;
    if(action==='tpl-unblock-picked-no'){collected.focus='tpl-unblock-picked';collectedPaint();return;}
    const entries=collectedDesignPicked();
    if(!entries.length){collectedPaint();return;}
    void collectedDesignWrite('purge-exclusions',{items:entries.map(entry=>({sourceId:entry.sourceId,expectedRevision:entry.revision}))},'tpl-unblock-picked')
      .then(done=>{if(done)for(const entry of entries)design.picked.delete(entry.key);collectedPaint();});
    return;
  }
  const targetKey=button.dataset.clTarget;
  // 삭제됨 보기의 단추. 완전 비우기 · 차단 목록에서 비우기는 확인 줄을 거친다.
  if(['tpl-restore','tpl-purge','tpl-purge-yes','tpl-purge-no','tpl-unblock','tpl-unblock-yes','tpl-unblock-no','tpl-pick'].includes(action)){
    const entry=collectedDesignDeleted().find(item=>item.key===targetKey);
    if(!entry)return;
    if(action==='tpl-pick'){
      if(entry.templateId!==null)return;
      if(design.picked.has(entry.key))design.picked.delete(entry.key);else design.picked.add(entry.key);
      if(design.confirm==='unblock-picked'&&!collectedDesignPicked().length)design.confirm=null;
      collected.focus=`tpl-pick:${entry.key}`;collectedPaint();return;
    }
    if(action==='tpl-restore'){
      if(design.confirm&&design.confirm.endsWith(':'+entry.key))design.confirm=null;
      const body=entry.item?{id:entry.item.id,expectedRevision:entry.revision}:{sourceId:entry.sourceId,expectedRevision:entry.revision};
      void collectedDesignWrite('restore',body,entry.key).then(done=>{if(done)design.picked.delete(entry.key);});return;
    }
    const kind=action.startsWith('tpl-purge')?'purge':'unblock';
    if(kind==='purge'?!entry.templateId:entry.templateId!==null)return;
    const confirmKey=collectedDesignConfirmKey(kind,entry.key);
    if(action===`tpl-${kind}`){design.confirm=design.confirm===confirmKey?null:confirmKey;collected.focus=design.confirm?`tpl-${kind}-yes:${entry.key}`:`tpl-${kind}:${entry.key}`;collectedPaint();return;}
    if(action===`tpl-${kind}-no`){if(design.confirm===confirmKey)design.confirm=null;collected.focus=`tpl-${kind}:${entry.key}`;collectedPaint();return;}
    if(design.confirm!==confirmKey)return;
    design.confirm=null;
    if(kind==='purge'){void collectedDesignWrite('purge',{id:entry.templateId,expectedRevision:entry.revision},entry.key);return;}
    void collectedDesignWrite('purge-exclusions',{items:[{sourceId:entry.sourceId,expectedRevision:entry.revision}]},entry.key).then(done=>{if(done)design.picked.delete(entry.key);});
    return;
  }
  const target=collectedDesignTargetOf(targetKey);
  if(!target)return;
  const {doc,row,key}=target,confirmKey=collectedDesignConfirmKey('remove',key);
  if(action==='tpl-remove-no'){if(design.confirm===confirmKey)design.confirm=null;collected.focus=`tpl-remove:${key}`;collectedPaint();return;}
  if(action==='tpl-remove'){design.confirm=design.confirm===confirmKey?null:confirmKey;collected.focus=design.confirm?`tpl-remove-yes:${key}`:`tpl-remove:${key}`;collectedPaint();return;}
  if(action==='tpl-remove-yes'){
    design.confirm=null;
    // 템플릿이 있으면 그 판 번호로, 아직 등록하지 않은 수집 줄이면 지금 원장 번호(baseSeq)로 지운다
    const body=doc?{id:doc.id,expectedRevision:doc.revision}:{sourceId:row.id,baseSeq:collectedDesignNumber(collectedDesignMeta().nextSeq)};
    void collectedDesignWrite('delete',body,key);return;
  }
  const opener=`${action}:${key}`;
  if(action==='tpl-edit'){collectedEditorOpen(doc?{mode:'tpl',doc,opener}:{mode:'row',row,opener});return;}
  if(action==='tpl-publish'){
    // 미등록 줄: 수집 정보로 채운 편집 창을 열고 확인 뒤 save(publish:true). 초안: 7대 칸이 차 있으면 한 번에 켜고, 모자라면 편집 창. 제공 중: 내린다.
    if(!doc){collectedEditorOpen({mode:'row',row,opener});return;}
    if(doc.status==='published'){void collectedDesignWrite('toggle',{id:doc.id,expectedRevision:doc.revision,action:'unpublish'},key,{focus:opener});return;}
    const missing=collectedDesignMissing(doc);
    if(missing.length){collectedEditorOpen({mode:'tpl',doc,missing,opener});return;}
    void collectedDesignWrite('toggle',{id:doc.id,expectedRevision:doc.revision,action:'publish'},key,{focus:opener});return;
  }
  if(action==='tpl-pin'&&doc?.status==='published'){
    void collectedDesignWrite('toggle',{id:doc.id,expectedRevision:doc.revision,action:doc.pinned===true?'unpin':'pin'},key,{focus:opener});return;
  }
  if(action==='tpl-move'&&doc?.status==='published'&&doc.pinned===true){
    const ids=collectedDesignList('pinned').map(item=>item.id),at=ids.indexOf(doc.id),to=at+(button.dataset.clDir==='up'?-1:1);
    if(at<0||to<0||to>=ids.length)return;
    [ids[at],ids[to]]=[ids[to],ids[at]];
    const dir=button.dataset.clDir==='up'?'up':'down';
    void collectedDesignWrite('reorder',{expectedCatalogRevision:collectedDesignNumber(collectedDesignMeta().catalogRevision),pinnedIds:ids},'tpl-reorder',{focus:`tpl-move-${dir}:${key}`})
      .then(done=>{
        // 옮긴 뒤 맨 위 · 맨 아래가 되어 누른 단추가 잠기면 반대 방향 단추로 옮긴다(Fable F5)
        if(!done||collected.design.editor)return;
        const now=collectedDesignList('pinned').map(item=>item.id),at=now.indexOf(doc.id);
        if(at<0)return;
        const stuck=dir==='up'?at===0:at===now.length-1,other=dir==='up'?'down':'up';
        if(stuck&&now.length>1){collected.focus=`tpl-move-${other}:${key}`;collectedPaint();}
      });
  }
}

function collectedFresh(){
  if(collectedMapActive()){
    const received=collected.contestMap?.receivedAt;
    return received?`<span class="cl-fresh">${escape(collectedAgoAt(received))} 받은 지도</span>`:'';
  }
  const view=collected.views[collected.section];
  if(!view?.receivedAt)return '';
  const failed=collected.readFailed?', 다시 읽지 못했어요':'';
  return `<span class="cl-fresh${failed?' is-stale':''}">${escape(collectedAgoAt(view.receivedAt))} 받은 판${failed}</span>`;
}

function collectedPage(){
  collectedIdentity();
  if(!collectedAllowed())return '';
  if(!collected.views[collected.section]&&!collected.loading&&!collected.queued&&!collected.error){collected.queued=true;queueMicrotask(()=>{collected.queued=false;void collectedLoad();});}
  const body=collectedBody();collected.painted=body;
  const modal=collectedDesignModal();collected.modalPainted=collectedDesignModalKey();
  return `<section class="collected" aria-labelledby="collected-title" data-cl-root>
    <header class="cl-head">
      <div class="cl-head-copy">
        <p class="cl-eyebrow">바깥에서 모은 것</p>
        <h1 id="collected-title">수집 자료</h1>
        <p class="cl-desc">공모전부터 강사 모집까지 바깥에서 모은 자료를 칸마다 나눠 두었어요. 써 볼지 골라 두면 안 쓰기로 한 것은 다시 올라오지 않아요.</p>
      </div>
      <div class="cl-head-actions"><span data-cl-fresh>${collectedFresh()}</span><button type="button" class="btn small quiet" data-cl-action="refresh" data-cl-key="refresh" ${collected.loading?'disabled':''}>${icon('refresh')}새로고침</button></div>
    </header>
    <div data-cl-tabs>${collectedTabs()}</div>
    <div data-cl-body>${body}</div>
    <div data-cl-modal>${modal}</div>
  </section>`;
}

function collectedViewActive(){return typeof state!=='undefined'&&(state.tab==='collected'||(state.tab==='research'&&typeof opsResearchState!=='undefined'&&opsResearchState.researchSection==='collected'));}
function collectedPaint(){
  collectedPaintBadges();
  const root=document.querySelector('[data-cl-root]');
  if(!root||!collectedViewActive()){collected.painted='';return;}
  const active=document.activeElement,activeKey=root.contains(active)?active?.dataset?.clKey:'';
  const body=root.querySelector('[data-cl-body]'),tabs=root.querySelector('[data-cl-tabs]'),fresh=root.querySelector('[data-cl-fresh]'),refresh=root.querySelector('.cl-head-actions [data-cl-action="refresh"]');
  // 이 화면은 틀을 거치지 않고 제 칸만 다시 그린다. 좁은 화면에서 밀어 둔 칸 줄과 방금 고른 칸을 화면 틀과 같은 규칙으로 지킨다
  const tabRows=typeof workspaceTabRowsKeep==='function'?workspaceTabRowsKeep(root):[];
  const html=collectedBody();
  if(body&&(html!==collected.painted||!body.innerHTML)){body.innerHTML=html;collected.painted=html;}
  const modal=root.querySelector('[data-cl-modal]'),modalKey=collectedDesignModalKey();
  if(modal&&modalKey!==collected.modalPainted){modal.innerHTML=collectedDesignModal();collected.modalPainted=modalKey;}
  if(tabs)tabs.innerHTML=collectedTabs();
  if(typeof workspaceTabRowsShow==='function')workspaceTabRowsShow(root,tabRows);
  if(fresh)fresh.innerHTML=collectedFresh();
  if(refresh)refresh.disabled=collected.loading;
  const want=collected.focus||activeKey;collected.focus='';
  if(want){
    const find=key=>root.querySelector(`[data-cl-key="${CSS.escape(key)}"]`);
    const next=find(want);
    if(next&&!next.disabled)next.focus({preventScroll:true});
    // 잠긴 자리는 보내는 중 · 읽는 중일 때만 맡아 두었다가 풀리면 옮긴다. 아무것도 돌지 않는데 잠겨 있으면 영영 잠긴 단추이니 버리고,
    // 위로 · 아래로 단추면 반대 방향으로 옮긴다(엉뚱한 때에 포커스가 튀지 않게, Fable F5).
    else if(next&&next.disabled){
      if(collectedFocusSettling())collected.focus=want;
      else{
        const other=/^tpl-move-(up|down):/.exec(want)?want.replace(/^tpl-move-(up|down)/,(_,dir)=>'tpl-move-'+(dir==='up'?'down':'up')):'';
        const alt=other?find(other):null;
        if(alt&&!alt.disabled)alt.focus({preventScroll:true});
      }
    }
  }
}
// 잠긴 단추가 곧 풀릴 수 있는 때: 보내는 중 · 읽는 중 · 편집 창이 보내는 중
function collectedFocusSettling(){return collected.busy.size>0||collected.loading||collected.design.loading||Boolean(collected.design.editor?.busy);}

// 다른 판단으로 바꿀 때 메모는 그대로 옮기되, 「안 씀」의 까닭 단추 글은 옮기지 않는다(다른 판단의 메모가 되지 않게).
function collectedCarriedNote(row){
  const note=row.decision?.note||'';
  if(!note||row.decision.status==='안 씀'&&COLLECTED_SKIP_REASONS.includes(note))return undefined;
  return note;
}
document.addEventListener('click',event=>{
  const button=event.target.closest?.('[data-cl-action]');
  if(!button||button.disabled||!collectedAllowed())return;
  const action=button.dataset.clAction,view=collected.views[collected.section];
  if(action==='refresh'){collected.focus='refresh';void collectedLoad();return;}
  if(action==='section'){
    const next=COLLECTED_SECTIONS.some(([id])=>id===button.dataset.clSection)?button.dataset.clSection:COLLECTED_SECTIONS[0][0];
    collected.design.confirm=null;
    if(next!==collected.section){collected.section=next;collected.view='new';collected.painted='';collected.error='';collected.readFailed=false;collected.contestMapLoading=false;}
    collected.focus=`section:${collected.section}`;collectedPaint();void collectedLoad({quiet:Boolean(collected.views[next])});return;
  }
  if(action==='view'){
    const map=button.dataset.clView===COLLECTED_MAP_VIEW[0]&&collected.section==='contest';
    const curation=collected.section==='design'&&COLLECTED_DESIGN_VIEWS.some(([id])=>id===button.dataset.clView);
    // 보기를 바꾸면 열린 삭제 · 비우기 확인 줄은 닫는다(카본 D2 · Fable CD1)
    collected.design.confirm=null;
    collected.view=map?COLLECTED_MAP_VIEW[0]:curation||COLLECTED_VIEWS.some(([id])=>id===button.dataset.clView)?button.dataset.clView:'new';
    collected.focus=`view:${collected.view}`;collectedPaint();
    // 공모 지도로 오면 그때 지도를 읽는다(받아 둔 지도가 있으면 먼저 보이고 조용히 새로 읽는다). 같은 칸에서 이미 지도 요청이 돌고 있으면 중복 요청하지 않는다.
    if(map&&!collected.contestMapLoading)void collectedLoad({quiet:Boolean(collected.contestMap)});
    return;
  }
  if(action==='map-filter'){
    collected.mapFilter=COLLECTED_MAP_FILTERS.some(([id])=>id===button.dataset.clFilter)?button.dataset.clFilter:'rec';
    collected.focus=`map-filter:${collected.mapFilter}`;collectedPaint();return;
  }
  if(action.startsWith('tpl-')){if(collected.section==='design')collectedDesignClick(action,button);return;}
  const row=view?.rows?.find(item=>item.id===button.dataset.clId);
  if(!row)return;
  const key=collectedKey(collected.section,row.id);
  if(action==='decide'&&COLLECTED_STATUSES.includes(button.dataset.clStatus)){
    const status=button.dataset.clStatus;
    if(row.decision?.status===status){
      // 이미 고른 판단을 다시 누르면 보낼 것은 없다. 「안 씀」 까닭 줄이 열려 있으면 그것만 닫는다.
      if(status!=='안 씀'&&collected.skipping.delete(key)){collectedRestoreMemo(key);collected.focus=`status:${row.id}:${status}`;collectedPaint();}
      return;
    }
    if(status==='안 씀'){
      // 까닭 줄을 열고 닫기만 한다. 까닭을 골라야 보낸다. 쓰던 메모는 맡아 두었다가 닫을 때 되살린다.
      if(collected.skipping.delete(key)){collectedRestoreMemo(key);collected.focus=`status:${row.id}:안 씀`;}
      else{collectedStashMemo(key);collected.skipping.add(key);collected.focus=`reason:${row.id}:${COLLECTED_SKIP_REASONS[0]}`;}
      collectedPaint();return;
    }
    if(collected.skipping.delete(key))collectedRestoreMemo(key);
    void collectedDecide(row,status,collectedCarriedNote(row));return;
  }
  if(action==='reason'&&COLLECTED_SKIP_REASONS.includes(button.dataset.clReason)){
    if(row.decision?.status==='안 씀'&&row.decision.note===button.dataset.clReason)return;
    collected.notes.delete(key);collected.drafts.delete(key);
    void collectedDecide(row,'안 씀',button.dataset.clReason,`reason:${row.id}:${button.dataset.clReason}`);return;
  }
  if(action==='clear'){void collectedDecide(row,'');return;}
  if(action==='note-open'){collected.notes.add(key);collected.focus=`note-input:${row.id}`;collectedPaint();return;}
  if(action==='note-close'){collected.notes.delete(key);collected.drafts.delete(key);collected.focus=`note:${row.id}`;collectedPaint();}
});
document.addEventListener('submit',event=>{
  const editorForm=event.target.closest?.('[data-cl-tpl-form]');
  if(editorForm&&'clTplForm' in (editorForm.dataset||{})){event.preventDefault();if(collectedAllowed())void collectedEditorSave(false);return;}
  const form=event.target.closest?.('[data-cl-note-form]');
  if(!form||!collectedAllowed())return;
  event.preventDefault();
  const view=collected.views[collected.section],row=view?.rows?.find(item=>item.id===form.dataset.clId);
  // 까닭을 고르는 중에 연 칸은 「안 씀」을 함께 보낸다. 그 밖에는 지금 판단의 메모만 고친다.
  const status=form.dataset.clStatus==='안 씀'?'안 씀':row?.decision?.status;
  if(!row||!status)return;
  const note=String(new FormData(form).get('note')||'').trim().slice(0,300);
  collected.drafts.set(collectedKey(collected.section,row.id),note);
  void collectedDecide(row,status,note);
});
document.addEventListener('input',event=>collectedEditorInput(event.target));
document.addEventListener('change',event=>collectedEditorInput(event.target));
// 편집 창 열쇠(Fable F4 · F5): Tab은 창 안에서 돈다. Escape는 보내는 중 · 한글 조합 중 · 레이아웃 유형 추천 목록 칸에서는 닫지 않고,
// 바뀐 내용이 있으면 닫기 확인을 거친다. 닫기 확인이 떠 있을 때의 Escape는 「계속 쓰기」다.
const COLLECTED_FOCUSABLE='a[href],button,input,select,textarea,[tabindex]:not([tabindex="-1"])';
function collectedEditorTrap(event){
  const modal=document.querySelector('[data-cl-root] [data-cl-modal] .cl-modal');
  if(!modal)return;
  const items=[...modal.querySelectorAll(COLLECTED_FOCUSABLE)].filter(el=>!el.disabled&&!el.hidden&&el.type!=='hidden'&&el.getAttribute?.('tabindex')!=='-1');
  const active=document.activeElement,inside=Boolean(active)&&modal.contains(active);
  if(!items.length){event.preventDefault?.();modal.focus?.({preventScroll:true});return;}
  const first=items[0],last=items[items.length-1];
  // 창 밖이나 창 틀 · 오류 줄(tabindex=-1)처럼 Tab 목록에 없는 곳에 있으면 Tab은 첫 칸, Shift+Tab은 끝 칸으로(Fable r2 FA3). 끝에서 Tab · 처음에서 Shift+Tab은 반대쪽 끝으로 돈다.
  const wrapTo=!inside||!items.includes(active)?(event.shiftKey?last:first):event.shiftKey?(active===first?last:null):(active===last?first:null);
  if(wrapTo){event.preventDefault?.();wrapTo.focus({preventScroll:true});}
}
document.addEventListener('keydown',event=>{
  const editor=collected.design.editor;
  if(!editor||!collectedAllowed())return;
  if(event.key==='Tab'){collectedEditorTrap(event);return;}
  if(event.key!=='Escape'||event.isComposing)return;
  if(editor.busy){event.preventDefault?.();return;}
  if(event.target?.dataset?.clField==='layoutArchetype')return;
  event.preventDefault?.();
  if(editor.closing){collectedEditorKeepWriting();return;}
  collectedEditorRequestClose();
});
document.addEventListener('input',event=>{
  const input=event.target;
  if(!input?.dataset?.clDraft||!collectedAllowed())return;
  collected.drafts.set(collectedKey(collected.section,input.dataset.clDraft),String(input.value||'').slice(0,300));
});
// 주기 읽기를 쉬는 때: 읽는 중, 보내는 중, 보이는 메모 칸이 열린 때, 공동 템플릿 편집 창 · 지금 보기에 그려진 삭제 · 비우기 확인이 열린 때(쓰던 내용을 덮지 않게)
function collectedRefreshHeld(){return collected.loading||collected.busy.size>0||collectedNotesOpen()||Boolean(collected.design.editor)||collectedDesignConfirmShown();}
// 화면이 보이는 동안 1분마다 조용히 다시 읽는다.
setInterval(()=>{
  if(document.visibilityState==='visible'&&collectedViewActive()&&collectedAllowed()&&!collectedRefreshHeld()&&Date.now()-Math.max(collected.loadedAt,collected.triedAt)>=COLLECTED_REFRESH_MS)void collectedLoad({quiet:true});
},15000);
