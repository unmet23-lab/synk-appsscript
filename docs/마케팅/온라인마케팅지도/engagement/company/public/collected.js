'use strict';
// 수집 자료(2026-12-01, 2판 2026-12-03): 바깥에서 모은 정보를 칸 여섯으로 나눠 보고, 카드마다 「써 볼 것 · 써 봄 · 보류 · 안 씀」을 남긴다.
// 관리자만 쓴다(판 1). 자료는 /api/collected 한 벌이고 계약은 COLLECTED.md, 흐름은 docs/수집서버_24시간_설계.md 6-12.
// 보기 넷: 새로 들어옴(판단 없고 선별 통과 · 판정 전) · 판단함 · 걸러짐(까닭을 보이고 살릴 수 있다) · 지남. 공모전 칸은 마감 가까운 순, 나머지는 새것 순.
// 칸 머리의 「수집 상태」 한 줄은 요약에 실린 수집 서버 소식 문서(summary.status)에서 그 칸 일들의 오늘 회차를 읽는다.
// 카드의 칸을 다른 이름으로 나눠 보인다: 「가져올 것」(take, 조사관 의견) · 「직접 읽은 값」 또는 「사실과 근거」(facts) · 「README에 적힌 것」(readme).
// skipping: 「안 씀」을 눌러 까닭을 고르는 중인 카드(까닭을 고르면 판단과 메모를 한 번에 보낸다)
const collected={userId:null,summary:null,views:{},section:'contest',view:'new',loading:false,queued:false,error:'',busy:new Set(),request:0,loadedAt:0,triedAt:0,badgeOrder:0,readFailed:false,focus:'',painted:'',notes:new Set(),drafts:new Map(),skipping:new Set(),stash:new Map(),contestMap:null,contestMapLoading:false,contestMapError:'',mapFilter:'rec'};
const COLLECTED_SECTIONS=[['contest','공모전과 지원사업'],['content','콘텐츠 소재'],['info','정보'],['benchmark','벤치마킹'],['design','디자인 참고'],['opensource','오픈소스와 도구']];
// PC가 사흘마다 올리는 칸(설계 6-8 「한 칸은 한 곳만 올린다」). 나머지 넷은 수집 서버가 올린다.
const COLLECTED_PC_SECTIONS=['design','opensource'];
const COLLECTED_STATUSES=['써 볼 것','써 봄','보류','안 씀'];
const COLLECTED_VIEWS=[['new','새로 들어옴'],['decided','판단함'],['filtered','걸러짐'],['expired','지남']];
// 공모전 칸에만 있는 다섯째 보기(2026-12-07): 자동화 서버가 올린 공모 지도. 기본 보기는 그대로 새로 들어옴이다.
const COLLECTED_MAP_VIEW=['map','공모 지도'];
const COLLECTED_MAP_FILTERS=[['rec','추천과 임박'],['ai','AI 영상'],['shift','SHIFT · AI'],['all','전체']];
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
  await mapRead;
  if(request===collected.request){
    collected.loading=false;collected.contestMapLoading=false;collectedPaint();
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
      notify(status?`${COLLECTED_STATUS_TO[status]||status} 골랐어요. ${label}에서 다시 볼 수 있어요.`:`판단을 지웠어요. ${label}에서 다시 볼 수 있어요.`);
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

// 서랍의 수: 여섯 칸의 판단 전 줄 수(서버가 걸러짐 · 지남을 빼고 센다).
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
function collectedSorted(rows,section){
  const newest=(a,b)=>String(b.firstSeenAt||'').localeCompare(String(a.firstSeenAt||''))||String(b.collectedAt||'').localeCompare(String(a.collectedAt||''));
  if(section!=='contest')return [...rows].sort(newest);
  const today=collectedToday();
  const rank=row=>!/^\d{4}-\d\d-\d\d$/.test(String(row.deadline||''))?2:row.deadline>=today?0:1;
  return [...rows].sort((a,b)=>{
    const ra=rank(a),rb=rank(b);
    if(ra!==rb)return ra-rb;
    if(ra===0)return a.deadline.localeCompare(b.deadline)||newest(a,b);
    if(ra===1)return b.deadline.localeCompare(a.deadline)||newest(a,b);
    return newest(a,b);
  });
}
function collectedShown(rows){return collectedSorted(rows.filter(row=>collectedViewOf(row)===collected.view),collected.section);}

// 칸 머리의 「수집 상태」: 수집 서버가 맡은 칸(소식 문서의 일이나 올릴 판에 그 칸이 있음)에서만 보인다.
function collectedServerCovers(status,section){return (status?.jobs||[]).some(job=>job.section===section)||Object.hasOwn(status?.outbox||{},section);}
function collectedRunReason(code){
  if(!code)return '';
  const word=/^[a-z]+/.exec(String(code).toLowerCase())?.[0];
  return COLLECTED_RUN_REASONS[word]||'까닭은 수집 서버 기록에 있어요';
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
  const checked=facts.some(fact=>fact.check||fact.source);
  const mark=fact=>{const check=COLLECTED_CHECKS[fact.check];return check?` <span class="cl-check ${check[1]}">${escape(check[0])}</span>`:'';};
  const proof=fact=>fact.source?` ${collectedLink(fact.source,'근거','cl-fact-link')}`:'';
  return `<div class="cl-block"><p class="cl-block-title">${checked?'사실과 근거':'직접 읽은 값'}</p><dl class="cl-facts">${facts.map(fact=>`<div><dt>${escape(fact.label)}</dt><dd>${escape(fact.value)}${mark(fact)}${proof(fact)}</dd></div>`).join('')}</dl></div>`;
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
    const said=screen.status==='pass'?`통과했어요.${reason?' '+reason:''}`:screen.status==='filtered'?reason||'까닭이 적혀 있지 않아요.'
      :screen.status==='expired'?`마감이 지났어요.${reason?' '+reason:''}`:'아직 AI가 보지 않았어요.';
    const label=screen.status==='filtered'?'걸러진 까닭':'판정';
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
function collectedDue(row){
  const left=collectedDaysLeft(row.deadline);
  if(left===null)return '';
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
  const button=(status,label=status)=>{
    const aria=status==='안 씀'&&current!=='안 씀'?`aria-expanded="${picking}"`:`aria-pressed="${current===status}"`;
    return `<button type="button" data-cl-action="decide" data-cl-id="${escape(row.id)}" data-cl-status="${escape(status)}" data-cl-key="status:${escape(row.id)}:${escape(status)}" ${aria} ${busy?'disabled':''}>${escape(label)}</button>`;
  };
  // 걸러진 카드는 살리기만 한다(써 볼 것 · 보류)
  if(!current&&row.screen?.status==='filtered')
    return `<div class="cl-decision"><p class="cl-salvage-lead">아깝다면 살려 두세요</p><div class="segmented cl-status" role="group" aria-label="${escape(row.title)} 살리기">${COLLECTED_SALVAGE.map(status=>`<button type="button" data-cl-action="decide" data-cl-id="${escape(row.id)}" data-cl-status="${escape(status)}" data-cl-key="status:${escape(row.id)}:${escape(status)}" aria-pressed="false" ${busy?'disabled':''}>${escape(status)}</button>`).join('')}</div></div>`;
  const noteOpen=collected.notes.has(key),note=current==='안 씀'||!picking?row.decision?.note||'':'';
  const preset=current==='안 씀'&&COLLECTED_SKIP_REASONS.includes(note);
  const reasons=skipped?`<div class="segmented cl-reasons" role="group" aria-label="안 쓰는 까닭"><span class="cl-reasons-lead" aria-hidden="true">${picking?'아직 남기지 않았어요. 까닭을 골라 주세요':'까닭'}</span>${COLLECTED_SKIP_REASONS.map(reason=>`<button type="button" data-cl-action="reason" data-cl-id="${escape(row.id)}" data-cl-reason="${escape(reason)}" data-cl-key="reason:${escape(row.id)}:${escape(reason)}" aria-pressed="${current==='안 씀'&&note===reason}" ${busy?'disabled':''}>${escape(reason)}</button>`).join('')}<button type="button" data-cl-action="note-open" data-cl-id="${escape(row.id)}" data-cl-key="note:${escape(row.id)}" aria-pressed="${current==='안 씀'&&Boolean(note)&&!preset}" ${busy?'disabled':''}>기타</button></div>`:'';
  const shownNote=note&&!preset&&!picking?`<p class="cl-note"><span>메모</span> ${escape(note)}</p>`:'';
  // 까닭을 고르는 중에 「기타」로 연 칸은 「안 씀」과 함께 보낸다(비워 두면 까닭 없이 「안 씀」만 남긴다)
  const editor=noteOpen?`<form class="cl-note-form" data-cl-note-form data-cl-id="${escape(row.id)}"${picking?' data-cl-status="안 씀"':''}><label class="cl-sr" for="cl-note-${escape(row.id)}">${skipped?'안 쓰는 까닭':'한 줄 메모'}</label><input id="cl-note-${escape(row.id)}" name="note" maxlength="300" data-cl-key="note-input:${escape(row.id)}" data-cl-draft="${escape(row.id)}" value="${escape(collected.drafts.get(key)??(preset?'':note))}" placeholder="${skipped?'안 쓰는 까닭을 한 줄로':'왜 이렇게 골랐는지 한 줄'}" ${busy?'disabled':''}><button type="submit" class="btn small" ${busy?'disabled':''}>${picking?'안 씀으로 남기기':'메모 저장'}</button><button type="button" class="btn small quiet" data-cl-action="note-close" data-cl-id="${escape(row.id)}" data-cl-key="note-close:${escape(row.id)}">닫기</button></form>`:'';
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
    <div class="cl-card-meta">${collectedDue(row)}<span class="cl-source">${escape(row.source||'')}</span>${host&&host!==row.source?`<span class="cl-host">주최 ${escape(host)}</span>`:''}<span>${escape(collectedDay(row.collectedAt))} 수집</span>${seen}${row.decision?`<span class="cl-badge">${escape(row.decision.status)}</span>`:''}</div>
    <h3 class="cl-card-title" id="cl-card-${escape(row.id)}">${escape(row.title)}</h3>
    <div class="cl-card-links">${collectedLink(row.url,'원본 열기')}${row.localPath?`<span class="cl-local" title="${escape(row.localPath)}">PC 보관함에 캡처와 보고서</span>`:''}</div>
    ${summary?`<p class="cl-summary">${escape(summary)}</p>`:''}
    <div class="cl-card-body">${collectedTake(row)}${collectedFacts(row)}${collectedReadme(row)}</div>
    ${collectedTrail(row)}
    ${collectedDecision(row,view)}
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
  if(!view.ready){
    const when=pc?'PC가 사흘마다 모아 이 칸에 올려요. 첫 판이 오면 여기에 보여요.':'수집 서버가 정해진 때에 모아 이 칸에 올려요. 첫 판이 오면 여기에 보여요.';
    const error=collected.error?`<div class="cl-inline-error" role="alert">${escape(collected.error)}</div>`:'';
    const mapSwitch=collected.section==='contest'?`<div class="cl-toolbar">${collectedViewsBar(null)}</div>`:'';
    // 칸 판이 아직 없어도 공모 지도는 따로 올라오므로 빈 안내 아래에 지도 단추를 둔다
    return `${error}${runs}<div class="cl-state"><p><b>아직 받은 판이 없어요.</b></p><p>${when}</p></div>${mapSwitch}`;
  }
  const rows=view.rows||[];
  const counts=Object.fromEntries(COLLECTED_VIEWS.map(([id])=>[id,rows.filter(row=>collectedViewOf(row)===id).length]));
  const shown=collectedShown(rows);
  // 수집 서버가 맡은 칸은 「수집 상태」가 끊김을 알린다. 그 밖의 칸(PC가 올리는 칸)은 나흘 넘게 판이 없으면 알린다.
  const stale=!runs&&pc&&view.receivedAt&&Date.now()-Date.parse(view.receivedAt)>COLLECTED_STALE_MS;
  const error=collected.error?`<div class="cl-inline-error" role="alert">${escape(collected.error)}</div>`:'';
  const note=collected.readFailed?'<p class="cl-stale-note">화면이 자료를 다시 읽지 못하고 있어요. 잠시 뒤 다시 읽을게요.</p>':stale?'<p class="cl-stale-note">나흘 넘게 새 판이 오지 않았어요. PC 수집이 멈췄는지 확인해 주세요.</p>':'';
  const views=collectedViewsBar(counts);
  const list=shown.length?`<div class="cl-list">${shown.map(row=>collectedCard(row,view)).join('')}</div>`:`<p class="cl-empty">${rows.length?COLLECTED_EMPTY[collected.view]:'이번 판에 들어온 카드가 없어요.'}</p>`;
  return `${error}${runs}${note}<div class="cl-toolbar">${views}</div>${list}`;
}
// 보기 고르기 줄. 공모전 칸에서만 다섯째 「공모 지도」가 붙는다. counts가 없으면(판이 아직 없음) 지도 단추만.
function collectedViewsBar(counts){
  const buttons=counts?COLLECTED_VIEWS.map(([id,label])=>`<button type="button" data-cl-action="view" data-cl-view="${id}" data-cl-key="view:${id}" aria-pressed="${collected.view===id}">${escape(label)}<span class="cl-filter-count">${counts[id]}</span></button>`):[];
  if(collected.section==='contest')buttons.push(`<button type="button" data-cl-action="view" data-cl-view="${COLLECTED_MAP_VIEW[0]}" data-cl-key="view:${COLLECTED_MAP_VIEW[0]}" aria-pressed="${collected.view===COLLECTED_MAP_VIEW[0]}">${escape(COLLECTED_MAP_VIEW[1])}</button>`);
  return `<div class="segmented cl-views" role="group" aria-label="카드 보기">${buttons.join('')}</div>`;
}

// ── 공모 지도(2026-12-07) ──
function collectedMapActive(){return collected.section==='contest'&&collected.view===COLLECTED_MAP_VIEW[0];}
function collectedMapNumber(value){const n=Number(value);return Number.isFinite(n)?n.toLocaleString('ko-KR'):'0';}
function collectedMapBadge(label,tone='',title=''){return `<span class="cl-map-badge${tone?' '+tone:''}"${title?` title="${escape(title)}"`:''}>${escape(label)}</span>`;}
function collectedMapTrack(track){
  if(track==='AI 영상')return collectedMapBadge('AI 영상','is-accent');
  if(track==='SHIFT · AI')return collectedMapBadge('SHIFT · AI','is-accent');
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
function collectedMapReasons(reasons){
  const list=(reasons||[]).map(reason=>String(reason||'').trim()).filter(Boolean);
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
  const summary=String(item.summary||'').trim();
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
  return `<section class="collected" aria-labelledby="collected-title" data-cl-root>
    <header class="cl-head">
      <div class="cl-head-copy">
        <p class="cl-eyebrow">바깥에서 모은 것</p>
        <h1 id="collected-title">수집 자료</h1>
        <p class="cl-desc">공모전부터 오픈소스까지 바깥에서 모은 자료를 칸마다 나눠 두었어요. 써 볼지 골라 두면 안 쓰기로 한 것은 다시 올라오지 않아요.</p>
      </div>
      <div class="cl-head-actions"><span data-cl-fresh>${collectedFresh()}</span><button type="button" class="btn small quiet" data-cl-action="refresh" data-cl-key="refresh" ${collected.loading?'disabled':''}>${icon('refresh')}새로고침</button></div>
    </header>
    <div data-cl-tabs>${collectedTabs()}</div>
    <div data-cl-body>${body}</div>
  </section>`;
}

function collectedViewActive(){return typeof state!=='undefined'&&(state.tab==='collected'||(state.tab==='research'&&typeof opsResearchState!=='undefined'&&opsResearchState.researchSection==='collected'));}
function collectedPaint(){
  collectedPaintBadges();
  const root=document.querySelector('[data-cl-root]');
  if(!root||!collectedViewActive()){collected.painted='';return;}
  const active=document.activeElement,activeKey=root.contains(active)?active?.dataset?.clKey:'';
  const body=root.querySelector('[data-cl-body]'),tabs=root.querySelector('[data-cl-tabs]'),fresh=root.querySelector('[data-cl-fresh]'),refresh=root.querySelector('.cl-head-actions [data-cl-action="refresh"]');
  const html=collectedBody();
  if(body&&(html!==collected.painted||!body.innerHTML)){body.innerHTML=html;collected.painted=html;}
  if(tabs)tabs.innerHTML=collectedTabs();
  if(fresh)fresh.innerHTML=collectedFresh();
  if(refresh)refresh.disabled=collected.loading;
  const want=collected.focus||activeKey;collected.focus='';
  if(want){
    const next=root.querySelector(`[data-cl-key="${CSS.escape(want)}"]`);
    if(next&&!next.disabled)next.focus({preventScroll:true});
    else if(next&&next.disabled)collected.focus=want;
  }
}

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
    if(next!==collected.section){collected.section=next;collected.view='new';collected.painted='';collected.error='';collected.readFailed=false;collected.contestMapLoading=false;}
    collected.focus=`section:${collected.section}`;collectedPaint();void collectedLoad({quiet:Boolean(collected.views[next])});return;
  }
  if(action==='view'){
    const map=button.dataset.clView===COLLECTED_MAP_VIEW[0]&&collected.section==='contest';
    collected.view=map?COLLECTED_MAP_VIEW[0]:COLLECTED_VIEWS.some(([id])=>id===button.dataset.clView)?button.dataset.clView:'new';
    collected.focus=`view:${collected.view}`;collectedPaint();
    // 공모 지도로 오면 그때 지도를 읽는다(받아 둔 지도가 있으면 먼저 보이고 조용히 새로 읽는다). 같은 칸에서 이미 지도 요청이 돌고 있으면 중복 요청하지 않는다.
    if(map&&!collected.contestMapLoading)void collectedLoad({quiet:Boolean(collected.contestMap)});
    return;
  }
  if(action==='map-filter'){
    collected.mapFilter=COLLECTED_MAP_FILTERS.some(([id])=>id===button.dataset.clFilter)?button.dataset.clFilter:'rec';
    collected.focus=`map-filter:${collected.mapFilter}`;collectedPaint();return;
  }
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
document.addEventListener('input',event=>{
  const input=event.target;
  if(!input?.dataset?.clDraft||!collectedAllowed())return;
  collected.drafts.set(collectedKey(collected.section,input.dataset.clDraft),String(input.value||'').slice(0,300));
});
// 화면이 보이는 동안 1분마다 조용히 다시 읽는다.
setInterval(()=>{
  if(document.visibilityState==='visible'&&collectedViewActive()&&collectedAllowed()&&!collected.loading&&!collected.busy.size&&!collectedNotesOpen()&&Date.now()-Math.max(collected.loadedAt,collected.triedAt)>=COLLECTED_REFRESH_MS)void collectedLoad({quiet:true});
},15000);
