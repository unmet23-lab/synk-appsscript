'use strict';
// 수집 자료(2026-12-01): 바깥에서 모은 정보를 디자인 참고 · 오픈소스 · 공모전 칸으로 나눠 보고, 줄마다 「써 볼 것 · 써 봄 · 보류 · 안 씀」을 남긴다.
// 관리자만 쓴다(판 1). 자료는 /api/collected 한 벌이고 PC 수집 도구가 칸마다 판을 올린다. 계약은 COLLECTED.md.
// 줄의 세 칸을 다른 이름으로 나눠 보인다: 「직접 읽은 값」(facts, 기계가 읽은 값) · 「README에 적힌 것」(readme) · 「가져올 것」(take, 조사관 의견).
const collected={userId:null,summary:null,views:{},section:'design',filter:'all',loading:false,queued:false,error:'',busy:new Set(),request:0,loadedAt:0,triedAt:0,readFailed:false,focus:'',painted:'',notes:new Set(),drafts:new Map()};
const COLLECTED_SECTIONS=[['design','디자인 참고'],['opensource','오픈소스'],['contest','공모전']];
const COLLECTED_STATUSES=['써 볼 것','써 봄','보류','안 씀'];
const COLLECTED_FILTERS=[['all','전체'],['undecided','판단 전'],...COLLECTED_STATUSES.map(status=>[status,status])];
const COLLECTED_TAKE=[['where','어디에'],['how','어떻게'],['gain','얻는 것'],['cost','드는 일'],['risk','걸리는 것']];
const COLLECTED_REFRESH_MS=60000;
// 디자인 · 오픈소스는 사흘마다 모은다. 나흘이 넘게 새 판이 없으면 PC 수집이 멈춘 것으로 본다.
const COLLECTED_STALE_MS=4*24*3600000;

function collectedIdentity(){
  const id=state.user?.id||null;
  if(collected.userId===id)return;
  Object.assign(collected,{userId:id,summary:null,views:{},filter:'all',loading:false,queued:false,error:'',request:collected.request+1,loadedAt:0,triedAt:0,readFailed:false,focus:'',painted:''});
  collected.busy=new Set();collected.notes=new Set();collected.drafts=new Map();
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
  if(minutes<60)return `${minutes}분 전`;
  const hours=Math.round(minutes/60);
  return hours<48?`${hours}시간 전`:`${Math.round(hours/24)}일 전`;
}
function collectedCountMark(count,label){return `<span aria-hidden="true">${count}</span><span class="cl-sr">${escape(label)} ${count}개</span>`;}
const collectedKey=(section,id)=>`${section}:${id}`;

async function collectedLoad({quiet=false}={}){
  collectedIdentity();
  if(!collectedAllowed())return;
  if(quiet&&typeof synkCompanyReadsWaitForFocus==='function'&&synkCompanyReadsWaitForFocus())return;
  const request=++collected.request,user=collected.userId,section=collected.section,wantView=state.tab==='collected';
  collected.loading=true;collected.triedAt=Date.now();if(!quiet)collected.error='';
  collectedPaint();
  try{
    const [summary,view]=await Promise.all([api('/api/collected'),wantView?api('/api/collected/'+encodeURIComponent(section)):Promise.resolve(null)]);
    if(request!==collected.request||user!==collected.userId)return;
    collected.summary=summary;if(view){collected.views[section]=view;collectedPruneNotes(section,view);}
    collected.error='';collected.loadedAt=Date.now();collected.readFailed=false;
  }catch(error){
    if(request!==collected.request||user!==collected.userId)return;
    // 조용한 읽기의 실패는 오류로 굳히지 않는다. 받은 것이 없는 채로 이 화면을 보고 있을 때만 오류를 보인다.
    if(!quiet||!collected.views[section]&&state.tab==='collected')collected.error=error.message||'수집 자료를 불러오지 못했어요.';
    else collected.readFailed=true;
  }finally{
    if(request===collected.request){
      collected.loading=false;collectedPaint();
      // 메뉴 수가 요약만 읽는 사이에 이 화면을 열었으면 칸 자료가 아직 없다 — 기다리지 않고 한 번 더 읽는다(Fable collected-screen F1)
      if(!wantView&&state.tab==='collected'&&!collected.views[collected.section]&&!collected.error&&!collected.queued&&user===collected.userId){collected.queued=true;queueMicrotask(()=>{collected.queued=false;void collectedLoad();});}
    }
  }
}
// 판에서 빠진 줄의 메모 칸 · 초안은 지운다 — 닫을 단추가 없는 메모 칸이 주기 읽기를 붙잡지 않게(Fable collected-screen F5)
function collectedPruneNotes(section,view){
  const ids=new Set((view.rows||[]).map(row=>collectedKey(section,row.id)));
  for(const key of [...collected.notes])if(key.startsWith(section+':')&&!ids.has(key))collected.notes.delete(key);
  for(const key of [...collected.drafts.keys()])if(key.startsWith(section+':')&&!ids.has(key))collected.drafts.delete(key);
}
// 주기 읽기를 쉬게 하는 메모 칸은 지금 칸에서 지금 거름으로 보이는 줄의 것뿐이다(Fable collected-screen F5)
function collectedNotesOpen(){
  const view=collected.views[collected.section];
  return collectedFiltered(view?.rows||[]).some(row=>collected.notes.has(collectedKey(collected.section,row.id)));
}

async function collectedDecide(row,status,note){
  const section=collected.section,key=collectedKey(section,row.id);
  if(collected.busy.has(key))return;
  collected.busy.add(key);collectedPaint();
  const user=collected.userId;
  try{
    const body={id:row.id,status};if(typeof note==='string')body.note=note;
    const view=await api('/api/collected/'+encodeURIComponent(section)+'/decision',body);
    if(user!==collected.userId)return;
    collected.request++;collected.loading=false;collected.views[section]=view;collected.loadedAt=Date.now();collected.readFailed=false;collected.error='';
    // 보낸 메모가 입력 중인 초안과 같을 때만 편집을 닫는다 — 저장 중에 다시 그려도, 실패해도 쓴 글이 남는다(카본 collected-screen A4)
    const draft=collected.drafts.get(key);
    if(!status||draft===undefined||draft===(note??'')){collected.notes.delete(key);collected.drafts.delete(key);}
    collected.focus=status?`status:${row.id}:${status}`:`status:${row.id}:${COLLECTED_STATUSES[0]}`;
    void collectedLoad({quiet:true});
  }catch(error){
    if(user!==collected.userId)return;
    notify(error.message||'남기지 못했어요. 잠시 뒤 다시 해 주세요.');
    if(error.status===409||error.status===404){collected.busy.delete(key);await collectedLoad({quiet:true});return;}
  }finally{
    collected.busy.delete(key);collectedPaint();
  }
}

// 서랍의 수: 세 칸의 판단 전 줄 수.
function collectedBadge(){
  collectedIdentity();
  if(!collectedAllowed())return '';
  const old=Date.now()-Math.max(collected.loadedAt,collected.triedAt)>2*COLLECTED_REFRESH_MS;
  if(old&&!collected.loading&&!collected.queued){collected.queued=true;queueMicrotask(()=>{collected.queued=false;void collectedLoad({quiet:true});});}
  return `<span class="cl-drawer-badge" data-collected-badge>${collectedBadgeInner()}</span>`;
}
function collectedUndecided(){return (collected.summary?.sections||[]).reduce((sum,row)=>sum+(Number(row.undecided)||0),0);}
function collectedBadgeInner(){const count=collectedUndecided();return count?`<b class="nav-badge">${collectedCountMark(count,'판단 전')}</b>`:icon('right');}

function collectedFacts(row){
  if(!row.facts?.length)return '';
  return `<div class="cl-block"><p class="cl-block-title">직접 읽은 값</p><dl class="cl-facts">${row.facts.map(fact=>`<div><dt>${escape(fact.label)}</dt><dd>${escape(fact.value)}</dd></div>`).join('')}</dl></div>`;
}
function collectedReadme(row){
  if(!row.readme)return '';
  const mark=row.readme.matched?'<span class="cl-check is-ok">README에서 확인함</span>':'<span class="cl-check is-warn">README에서 찾지 못함</span>';
  return `<div class="cl-block"><p class="cl-block-title">README에 적힌 것 ${mark}</p><blockquote class="cl-quote">${escape(row.readme.quote)}</blockquote>${collectedLink(row.readme.url,'README 열기','cl-quote-link')}</div>`;
}
function collectedTake(row){
  const lines=COLLECTED_TAKE.filter(([key])=>row.take?.[key]);
  if(!lines.length)return '';
  const who=row.reviewers?.length?`<span class="cl-who">${escape(row.reviewers.join(' · '))}${row.reviewers.length>1?' 함께 고름':' 혼자 고름'}</span>`:'';
  return `<div class="cl-block"><p class="cl-block-title">가져올 것 ${who}</p><dl class="cl-take">${lines.map(([key,label])=>`<div><dt>${label}</dt><dd>${escape(row.take[key])}</dd></div>`).join('')}</dl></div>`;
}
function collectedDecision(row,view){
  const key=collectedKey(collected.section,row.id),busy=collected.busy.has(key),current=row.decision?.status||'';
  if(!view.canDecide)return '<p class="cl-locked">이 연결은 수집 자료를 올리는 자동화 연결이라 고를 수 없어요.</p>';
  const noteOpen=collected.notes.has(key);
  const buttons=COLLECTED_STATUSES.map(status=>`<button type="button" data-cl-action="decide" data-cl-id="${escape(row.id)}" data-cl-status="${escape(status)}" data-cl-key="status:${escape(row.id)}:${escape(status)}" aria-pressed="${current===status}" ${busy?'disabled':''}>${escape(status)}</button>`).join('');
  const note=row.decision?.note?`<p class="cl-note"><span>메모</span> ${escape(row.decision.note)}</p>`:'';
  const editor=noteOpen?`<form class="cl-note-form" data-cl-note-form data-cl-id="${escape(row.id)}"><label class="cl-sr" for="cl-note-${escape(row.id)}">한 줄 메모</label><input id="cl-note-${escape(row.id)}" name="note" maxlength="300" data-cl-key="note-input:${escape(row.id)}" data-cl-draft="${escape(row.id)}" value="${escape(collected.drafts.get(key)??row.decision?.note??'')}" placeholder="왜 이렇게 골랐는지 한 줄" ${busy?'disabled':''}><button type="submit" class="btn small" ${busy?'disabled':''}>메모 저장</button><button type="button" class="btn small quiet" data-cl-action="note-close" data-cl-id="${escape(row.id)}" data-cl-key="note-close:${escape(row.id)}">닫기</button></form>`:'';
  const extra=current?`<div class="cl-decision-extra">${noteOpen?'':`<button type="button" class="btn small quiet" data-cl-action="note-open" data-cl-id="${escape(row.id)}" data-cl-key="note:${escape(row.id)}" ${busy?'disabled':''}>${row.decision?.note?'메모 고치기':'메모 남기기'}</button>`}<button type="button" class="btn small quiet" data-cl-action="clear" data-cl-id="${escape(row.id)}" data-cl-key="clear:${escape(row.id)}" ${busy?'disabled':''}>판단 지우기</button></div>`:'';
  return `<div class="cl-decision"><div class="segmented cl-status" role="group" aria-label="${escape(row.title)} 판단">${buttons}</div>${extra}${editor}${note}</div>`;
}
function collectedCard(row,view){
  const seen=row.firstSeenAt&&row.firstSeenAt!==row.collectedAt?` · 처음 본 날 ${escape(collectedDay(row.firstSeenAt))}`:'';
  return `<article class="cl-card${row.decision?' is-decided':''}" data-cl-status="${escape(row.decision?.status||'')}" aria-labelledby="cl-card-${escape(row.id)}">
    <div class="cl-card-meta"><span class="cl-source">${escape(row.source||'')}</span><span>${escape(collectedDay(row.collectedAt))} 수집${seen}</span>${row.decision?`<span class="cl-badge">${escape(row.decision.status)}</span>`:''}</div>
    <h3 class="cl-card-title" id="cl-card-${escape(row.id)}">${escape(row.title)}</h3>
    <div class="cl-card-links">${collectedLink(row.url,'원본 열기')}${row.localPath?`<span class="cl-local" title="${escape(row.localPath)}">PC 보관함에 캡처 · 보고서</span>`:''}</div>
    <div class="cl-card-body">${collectedTake(row)}${collectedFacts(row)}${collectedReadme(row)}</div>
    ${collectedDecision(row,view)}
  </article>`;
}
function collectedFiltered(rows){
  if(collected.filter==='all')return rows;
  if(collected.filter==='undecided')return rows.filter(row=>!row.decision);
  return rows.filter(row=>row.decision?.status===collected.filter);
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
  if(!view.ready){
    const when=collected.section==='contest'?'공모전 칸은 공모 지도 정리가 이어지면 채워져요.':'PC가 사흘마다 모아 이 칸에 올려요. 첫 판이 오면 여기에 보여요.';
    const error=collected.error?`<div class="cl-inline-error" role="alert">${escape(collected.error)}</div>`:'';
    return `${error}<div class="cl-state"><p><b>아직 받은 판이 없어요.</b></p><p>${when}</p></div>`;
  }
  const rows=view.rows||[];
  const counts=Object.fromEntries(COLLECTED_FILTERS.map(([id])=>[id,id==='all'?rows.length:id==='undecided'?rows.filter(row=>!row.decision).length:rows.filter(row=>row.decision?.status===id).length]));
  const shown=collectedFiltered(rows);
  const stale=view.receivedAt&&Date.now()-Date.parse(view.receivedAt)>COLLECTED_STALE_MS;
  const error=collected.error?`<div class="cl-inline-error" role="alert">${escape(collected.error)}</div>`:'';
  const note=collected.readFailed?'<p class="cl-stale-note">화면이 자료를 다시 읽지 못하고 있어요. 잠시 뒤 다시 읽을게요.</p>':stale?'<p class="cl-stale-note">나흘 넘게 새 판이 오지 않았어요. PC 수집이 멈췄는지 확인해 주세요.</p>':'';
  const filter=`<div class="segmented cl-filter" role="group" aria-label="판단으로 걸러 보기">${COLLECTED_FILTERS.filter(([id])=>id==='all'||id==='undecided'||counts[id]||collected.filter===id).map(([id,label])=>`<button type="button" data-cl-action="filter" data-cl-filter="${escape(id)}" data-cl-key="filter:${escape(id)}" aria-pressed="${collected.filter===id}">${escape(label)}<span class="cl-filter-count">${counts[id]}</span></button>`).join('')}</div>`;
  const list=shown.length?`<div class="cl-list">${shown.map(row=>collectedCard(row,view)).join('')}</div>`:`<p class="cl-empty">${rows.length?'이 판단의 줄은 없어요.':'이번 판에 들어온 줄이 없어요.'}</p>`;
  return `${error}${note}<div class="cl-toolbar">${filter}</div>${list}`;
}
function collectedFresh(){
  const view=collected.views[collected.section];
  if(!view?.receivedAt)return '';
  const failed=collected.readFailed?' · 다시 읽지 못했어요':'';
  return `<span class="cl-fresh${failed?' is-stale':''}">${escape(collectedAgo(view.receivedAt))}에 받은 판${failed}</span>`;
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
        <p class="cl-desc">PC가 정해진 때에 모은 디자인 참고 · 오픈소스 · 공모전이에요. 줄마다 써 볼지 골라 두면 다음 수집이 「안 씀」을 다시 고르지 않아요.</p>
      </div>
      <div class="cl-head-actions"><span data-cl-fresh>${collectedFresh()}</span><button type="button" class="btn small quiet" data-cl-action="refresh" data-cl-key="refresh" ${collected.loading?'disabled':''}>${icon('refresh')}새로고침</button></div>
    </header>
    <div data-cl-tabs>${collectedTabs()}</div>
    <div data-cl-body>${body}</div>
  </section>`;
}

function collectedPaint(){
  for(const badge of document.querySelectorAll?.('[data-collected-badge]')||[])badge.innerHTML=collectedBadgeInner();
  const root=document.querySelector('[data-cl-root]');
  if(!root||state.tab!=='collected'){collected.painted='';return;}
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

document.addEventListener('click',event=>{
  const button=event.target.closest?.('[data-cl-action]');
  if(!button||button.disabled||!collectedAllowed())return;
  const action=button.dataset.clAction,view=collected.views[collected.section];
  if(action==='refresh'){collected.focus='refresh';void collectedLoad();return;}
  if(action==='section'){
    const next=COLLECTED_SECTIONS.some(([id])=>id===button.dataset.clSection)?button.dataset.clSection:'design';
    if(next!==collected.section){collected.section=next;collected.filter='all';collected.painted='';collected.error='';collected.readFailed=false;}
    collected.focus=`section:${collected.section}`;collectedPaint();void collectedLoad({quiet:Boolean(collected.views[next])});return;
  }
  if(action==='filter'){collected.filter=COLLECTED_FILTERS.some(([id])=>id===button.dataset.clFilter)?button.dataset.clFilter:'all';collected.focus=`filter:${collected.filter}`;collectedPaint();return;}
  const row=view?.rows?.find(item=>item.id===button.dataset.clId);
  if(!row)return;
  const key=collectedKey(collected.section,row.id);
  if(action==='decide'&&COLLECTED_STATUSES.includes(button.dataset.clStatus)){
    if(row.decision?.status===button.dataset.clStatus)return;
    void collectedDecide(row,button.dataset.clStatus,row.decision?.note||undefined);return;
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
  if(!row?.decision)return;
  const note=String(new FormData(form).get('note')||'').trim().slice(0,300);
  collected.drafts.set(collectedKey(collected.section,row.id),note);
  void collectedDecide(row,row.decision.status,note);
});
document.addEventListener('input',event=>{
  const input=event.target;
  if(!input?.dataset?.clDraft||!collectedAllowed())return;
  collected.drafts.set(collectedKey(collected.section,input.dataset.clDraft),String(input.value||'').slice(0,300));
});
// 화면이 보이는 동안 1분마다 조용히 다시 읽는다.
setInterval(()=>{
  if(document.visibilityState==='visible'&&state.tab==='collected'&&collectedAllowed()&&!collected.loading&&!collected.busy.size&&!collectedNotesOpen()&&Date.now()-Math.max(collected.loadedAt,collected.triedAt)>=COLLECTED_REFRESH_MS)void collectedLoad({quiet:true});
},15000);
