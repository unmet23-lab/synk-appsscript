// 오늘 1분 결재판(2026-12-07, docs/설계_워크스페이스_5대생산성_20261207.md 기능 2).
// 운영 승인함 · 공유한 게시물 · 수집 자료 · 시스템 건강 네 서비스에서 결정을 기다리는 줄만 모아 한 덱으로 보여 준다.
// 이 서비스는 아무것도 쓰지 않는다(순수 읽기 전용, 서버가 store.readScope로 감싸도 안전). 실제 결정은 카드에 실린 decide 정보대로
// 기존 정본 POST API를 그대로 부른다(쓰기 로직 중복 0건). 한 출처가 실패해도 나머지 출처는 보이고 partial:true로 알린다.
//
// workspace(user, ctx, { source }) — source를 주지 않으면 40장 안에서 네 출처를 차례로 한 장씩 돌려 뽑는다(라운드 로빈, GA10).
// 운영 승인 40건이 쌓여도 수집 자료 · 공유 팁 · 시스템 제안이 함께 보인다. source(ops-approvals · tip-shares · collected · rsi-health)를 주면
// 그 출처 카드만 40장까지 돌려준다. totalRemaining · bySource는 어느 경우든 네 출처 전체 기준이다.
// ctx는 { session, expiresAt }(세션 해시와 끝나는 때). 공유한 게시물과 수집 자료는 「올리는 자동화 세션」이 아닌
// 사람 세션에서만 결정을 받으므로(canDecide), ctx가 없으면 두 출처의 줄은 싣지 않는다.
//
// 카드: { key, source, kind, id, title, summary, detail?, badge, href, okLabel, noLabel, multiChoice, choices?, payload, media?, decide }
//   decide = { method:'POST', url, ok:body|null, no:body|null } — ok · no는 그대로 보내면 되는 본문이다(multiChoice 카드의 ok는 null).
//   다중 후보 시안은 choose 본문을 choices[].body로 싣는다.

export const QUICK_DECISION_SOURCES=Object.freeze(['opsApprovals','tipShares','collected','rsiHealth']);
// 수집 자료 · 시스템 제안도 덱 상한(40장)까지 후보를 뽑는다(B1 · GB1). 기본 조회는 40장 안에서 라운드 로빈하고, ?source=로 콕 집으면 40장까지 준다.
export const QUICK_DECISION_LIMITS=Object.freeze({items:40,collected:40,rsiHealth:40,title:200,summary:500,detail:1500});
// 화면 · 주소(?source=)의 짧은 이름과 서버 출처 이름.
export const QUICK_DECISION_SOURCE_PARAMS=Object.freeze({'ops-approvals':'opsApprovals','tip-shares':'tipShares',collected:'collected','rsi-health':'rsiHealth'});
const SOURCE_HREF=Object.freeze({opsApprovals:'/?tab=ops-approvals',tipShares:'/?tab=tips',collected:'/?tab=collected',rsiHealth:'/?tab=rsi'});
const OPS_KIND_BADGE=Object.freeze({'reels-dm':'릴스 DM','auto-patch':'서버 패치','sales-followup':'영업 팔로업','preview-approval':'시안 승인','hit-followup':'상위 25% 후속'});
// 문의 답장(inquiry-reply)은 승인하면 손님에게 그대로 나가는 긴 글이다. 상세를 네 줄로 접는 덱에서는 전문을 못 본 채 정하게 되므로
// 덱에 싣지 않고, 운영 승인함에서 전문을 펼쳐 보고 정한다.
// 영업 첫 연락(12-14)은 메일 전문을 읽고 운영 승인함에서 묶음으로 정한다.
const OPS_DECK_EXCLUDED_KINDS=Object.freeze(['inquiry-reply','sales-outreach']);
const COLLECTED_SECTIONS=['contest','content','info','benchmark','design','opensource','lecturer'];
const COLLECTED_LABELS={contest:'공모전과 지원사업',content:'콘텐츠 소재',info:'정보',benchmark:'벤치마킹',design:'디자인 참고',opensource:'오픈소스와 도구',lecturer:'강사 모집'};

export const quickDecisionError=(message,status,code)=>Object.assign(new Error(message),{status,code});
const plain=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const str=(value,max)=>{const out=typeof value==='string'?value:'';return out.length>max?out.slice(0,max-3)+'...':out;};
const timeOf=value=>{const ms=Date.parse(typeof value==='string'?value:'');return Number.isFinite(ms)?ms:null;};
// 수집 자료의 적용 판단(take)은 글이거나 { where, how, cost } · { target, method, cost } 같은 객체다(GB3).
// 객체면 안의 글 값을 쉼표로 이어 읽을 수 있게 만든다(가운뎃점 · 줄표는 쓰지 않는다).
const TAKE_ORDER=['target','where','method','how','gain','cost','risk','note'];
function takeText(take){
  if(typeof take==='string')return take;
  if(!plain(take))return '';
  const keys=[...TAKE_ORDER.filter(key=>Object.hasOwn(take,key)),...Object.keys(take).filter(key=>!TAKE_ORDER.includes(key))];
  return keys.map(key=>take[key]).filter(value=>typeof value==='string'||typeof value==='number')
    .map(value=>String(value).replace(/[·•∙⋅]/g,' ').replace(/[—–―]/g,'-').replace(/\s+/g,' ').trim()).filter(Boolean).join(', ');
}

// 운영 승인함의 부정 결정 라벨을 숨기지 않고 실제 결과로 적는다(GA2 · CA2).
function opsNoLabel(item){
  if(item.kind==='preview-approval')return '다시 요청';
  if(item.kind==='hit-followup')return '이번엔 제외';
  const label=typeof item.noLabel==='string'?item.noLabel.trim():'';
  return !label||label==='건너뛰기'?'반려':label;
}

function fromOpsApprovals(data){
  const items=(Array.isArray(data?.items)?data.items:[]).filter(item=>plain(item)&&item.status==='pending'&&!item.pendingDecision&&!item.pcReceived&&!OPS_DECK_EXCLUDED_KINDS.includes(item.kind));
  // 오래 기다린 것부터.
  items.sort((a,b)=>String(a.createdAt||a.updatedAt||'').localeCompare(String(b.createdAt||b.updatedAt||'')));
  const cards=items.map(item=>{
    const choices=Array.isArray(item.meta?.choices)?item.meta.choices.filter(plain):[];
    const multiChoice=choices.length>1;
    const base={id:item.id,fingerprint:item.fingerprint};
    const card={key:`ops:${item.id}`,source:'opsApprovals',kind:item.kind,id:item.id,title:str(item.title,QUICK_DECISION_LIMITS.title),
      summary:str(item.summary,QUICK_DECISION_LIMITS.summary),detail:str(item.detail,QUICK_DECISION_LIMITS.detail),
      badge:OPS_KIND_BADGE[item.kind]||'운영 승인',href:SOURCE_HREF.opsApprovals,
      okLabel:(typeof item.okLabel==='string'&&item.okLabel.trim())||'승인',noLabel:opsNoLabel(item),multiChoice,payload:base,
      decide:{method:'POST',url:'/api/ops-approvals/decide',ok:multiChoice?null:{...base,decision:'approve'},no:{...base,decision:'reject'}}};
    if(choices.length)card.choices=choices.map(choice=>({index:choice.index,name:choice.name,description:choice.description||'',
      ...(choice.mediaId?{mediaId:choice.mediaId}:{}),body:{...base,decision:'choose',choiceIndex:choice.index}}));
    if(Array.isArray(item.meta?.media)&&item.meta.media.length)card.media=item.meta.media.filter(plain).map(media=>({...media,
      url:typeof media.url==='string'&&media.url?media.url:`/api/ops-approvals/media/${media.id}`}));
    if(item.meta?.recommended)card.recommended=item.meta.recommended;
    return card;
  });
  return {total:cards.length,cards};
}

function fromTipShares(data){
  if(!data?.canDecide)return {total:0,cards:[]};
  const rows=(Array.isArray(data.rows)?data.rows:[]).filter(row=>plain(row)&&row.stage==='시안 나옴'&&!row.pending&&row.decidable!==false);
  rows.sort((a,b)=>String(a.sharedAt||'').localeCompare(String(b.sharedAt||''))||a.row-b.row);
  const cards=rows.map(row=>{
    const base={row:row.row,postId:row.postId};
    const card={key:`tip:${row.row}:${row.postId}`,source:'tipShares',kind:'tip-share',id:String(row.row),
      title:str(row.summary||row.target||`공유 팁 ${row.row}번 줄`,QUICK_DECISION_LIMITS.title),summary:str(row.stageNote||row.note||'',QUICK_DECISION_LIMITS.summary),
      detail:str([row.kind?`종류: ${row.kind}`:'',row.target?`적용 대상: ${row.target}`:'',row.note?`판단: ${row.note}`:''].filter(Boolean).join('\n'),QUICK_DECISION_LIMITS.detail),
      badge:'공유 팁',href:SOURCE_HREF.tipShares,okLabel:'적용해',noLabel:'버림',multiChoice:false,payload:base,
      decide:{method:'POST',url:'/api/tip-shares/decision',ok:{...base,to:'적용 중'},no:{...base,to:'버림'}}};
    if(row.url)card.url=row.url;
    if(plain(row.draft))card.draft=row.draft.url?{url:row.draft.url}:{text:row.draft.text||''};
    return card;
  });
  return {total:cards.length,cards};
}

// 수집 자료: 판단 전이고 걸러짐 · 지남이 아닌 줄. 공모전 마감이 오늘 이후인 줄을 마감 임박순으로 먼저, 나머지는 새로 들어온 순.
function fromCollected(views,todayKst,limit=QUICK_DECISION_LIMITS.collected){
  const rows=[];
  for(const view of views){
    if(!view?.canDecide)continue;
    for(const row of Array.isArray(view.rows)?view.rows:[]){
      if(!plain(row)||row.decision||row.deleted===true||['filtered','expired'].includes(row.screen?.status))continue;
      rows.push({section:view.section,row});
    }
  }
  const deadlineOf=entry=>typeof entry.row.deadline==='string'&&entry.row.deadline>=todayKst?entry.row.deadline:null;
  const seenOf=entry=>timeOf(entry.row.firstSeenAt)??timeOf(entry.row.collectedAt)??0;
  rows.sort((a,b)=>{
    const da=deadlineOf(a),db=deadlineOf(b);
    if(da&&db&&da!==db)return da.localeCompare(db);
    if(da&&!db)return -1;
    if(!da&&db)return 1;
    return seenOf(b)-seenOf(a);
  });
  const cards=rows.slice(0,limit).map(({section,row})=>{
    const base={section,id:row.id};
    const facts=Array.isArray(row.facts)?row.facts.filter(plain).slice(0,6).map(fact=>`${fact.label||''}: ${fact.value||''}`):[];
    const card={key:`collected:${section}:${row.id}`,source:'collected',kind:section,id:row.id,title:str(row.title,QUICK_DECISION_LIMITS.title),
      summary:str((typeof row.summary==='string'&&row.summary)||takeText(row.take),QUICK_DECISION_LIMITS.summary),detail:str(facts.join('\n'),QUICK_DECISION_LIMITS.detail),
      badge:COLLECTED_LABELS[section]||'수집 자료',href:`${SOURCE_HREF.collected}&section=${encodeURIComponent(section)}`,
      okLabel:'써 볼 것',noLabel:'안 씀',multiChoice:false,payload:base,
      decide:{method:'POST',url:`/api/collected/${encodeURIComponent(section)}/decision`,ok:{id:row.id,status:'써 볼 것',expectedDecidedAt:null},no:{id:row.id,status:'안 씀',expectedDecidedAt:null}}};
    if(row.url)card.url=row.url;
    if(row.deadline)card.deadline=row.deadline;
    return card;
  });
  return {total:rows.length,cards};
}

// 시스템 건강: 판단 전 제안. 최근에 본 제안부터 limit건(기본 40, B1).
function fromRsiHealth(data,limit=QUICK_DECISION_LIMITS.rsiHealth){
  if(!data?.canDecide)return {total:0,cards:[]};
  const proposals=(Array.isArray(data.proposals)?data.proposals:[]).filter(item=>plain(item)&&!item.decision);
  proposals.sort((a,b)=>String(b.seenAt||'').localeCompare(String(a.seenAt||'')));
  const cards=proposals.slice(0,limit).map(item=>{
    const base={id:item.id};
    return {key:`rsi:${item.id}`,source:'rsiHealth',kind:'rsi-proposal',id:item.id,title:str(item.title,QUICK_DECISION_LIMITS.title),
      summary:str(item.question||item.gain||'',QUICK_DECISION_LIMITS.summary),
      detail:str([item.gain?`얻는 것: ${item.gain}`:'',item.evidence?`근거: ${item.evidence}`:'',item.area?`영역: ${item.area}`:''].filter(Boolean).join('\n'),QUICK_DECISION_LIMITS.detail),
      badge:'시스템 제안',href:SOURCE_HREF.rsiHealth,okLabel:'승인',noLabel:'안 함',multiChoice:false,payload:base,
      // expectedDecidedAt:null — 다른 화면에서 그 사이 판단했으면 409로 막는다.
      decide:{method:'POST',url:'/api/rsi-health/decision',ok:{id:item.id,status:'승인',expectedDecidedAt:null},no:{id:item.id,status:'안 함',expectedDecidedAt:null}}};
  });
  return {total:proposals.length,cards};
}

const kstDay=ms=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(ms));

export function createQuickDecisionsService({opsApprovals,tipShares,collected,rsiHealth,clock=()=>Date.now()}={}){
  function admin(user){
    if(!user)throw quickDecisionError('먼저 로그인해 주세요.',401,'SYNK_QD_LOGIN');
    if(user.role!=='admin')throw quickDecisionError('관리자만 볼 수 있어요.',403,'SYNK_QD_ADMIN');
    return user;
  }
  const nowMs=()=>{const value=clock();const ms=typeof value==='number'?value:Date.parse(value);return Number.isFinite(ms)?ms:Date.now();};

  // 출처 이름을 읽는다. 짧은 이름(ops-approvals)과 서버 이름(opsApprovals) 모두 받는다. 비면 전체.
  function sourceOf(value){
    if(value===undefined||value===null||value==='')return '';
    if(typeof value==='string'&&Object.hasOwn(QUICK_DECISION_SOURCE_PARAMS,value))return QUICK_DECISION_SOURCE_PARAMS[value];
    if(typeof value==='string'&&QUICK_DECISION_SOURCES.includes(value))return value;
    throw quickDecisionError('오늘 1분 결재판 출처를 확인해 주세요.',400,'SYNK_QUICK_INVALID');
  }
  // 네 출처를 차례로 한 장씩 뽑는다(각 출처 안의 순서는 그대로).
  function roundRobin(lists,limit){
    const out=[],at=lists.map(()=>0);
    while(out.length<limit){
      let moved=false;
      for(let i=0;i<lists.length&&out.length<limit;i++){if(at[i]<lists[i].length){out.push(lists[i][at[i]++]);moved=true;}}
      if(!moved)break;
    }
    return out;
  }

  function workspace(user,ctx={},options={}){
    admin(user);
    const only=sourceOf(options?.source);
    // 한 출처만 콕 집으면 그 출처를 덱 상한까지, 아니면 출처별 상한까지 뽑는다(둘 다 40장, B1 · GB1).
    const collectedLimit=only==='collected'?QUICK_DECISION_LIMITS.items:Math.min(QUICK_DECISION_LIMITS.collected,QUICK_DECISION_LIMITS.items);
    const rsiLimit=only==='rsiHealth'?QUICK_DECISION_LIMITS.items:Math.min(QUICK_DECISION_LIMITS.rsiHealth,QUICK_DECISION_LIMITS.items);
    const errors=[];
    // 출처마다 따로 감싼다. 서비스가 없으면(선택 기능이 꺼짐) 빈 출처로 두고 partial로 치지 않는다.
    const read=(name,service,fn)=>{
      if(!service)return {total:0,cards:[]};
      try{return fn();}catch(error){errors.push({source:name,status:Number(error?.status)||500,code:typeof error?.code==='string'?error.code:'SYNK_QD_SOURCE'});return {total:0,cards:[]};}
    };
    const sources={
      opsApprovals:read('opsApprovals',opsApprovals,()=>{
        const data=opsApprovals.workspace(user);
        // 상위 25% 후속 제안 계산이 실패해 저장본으로만 보였으면 부분 결과로 알린다(GA12 · A2).
        if(data?.hitFollowup?.error===true)errors.push({source:'opsApprovals',section:'hitFollowup',status:500,code:'SYNK_QD_HIT_PARTIAL'});
        return fromOpsApprovals(data);
      }),
      tipShares:read('tipShares',tipShares,()=>fromTipShares(tipShares.workspace(user,ctx))),
      collected:read('collected',collected,()=>{
        const views=[];
        for(const section of COLLECTED_SECTIONS){
          try{views.push(collected.view(user,section,ctx));}
          catch(error){errors.push({source:'collected',section,status:Number(error?.status)||500,code:typeof error?.code==='string'?error.code:'SYNK_QD_SOURCE'});}
        }
        return fromCollected(views,kstDay(nowMs()),collectedLimit);
      }),
      rsiHealth:read('rsiHealth',rsiHealth,()=>fromRsiHealth(rsiHealth.view(user),rsiLimit)),
    };
    const bySource=Object.fromEntries(QUICK_DECISION_SOURCES.map(name=>[name,sources[name].total]));
    const totalRemaining=QUICK_DECISION_SOURCES.reduce((sum,name)=>sum+sources[name].total,0);
    const items=only?sources[only].cards.slice(0,QUICK_DECISION_LIMITS.items)
      :roundRobin(QUICK_DECISION_SOURCES.map(name=>sources[name].cards),QUICK_DECISION_LIMITS.items);
    // 출처를 골랐으면 더 남았는지는 그 출처 기준으로 본다(GB2). totalRemaining · bySource는 늘 네 출처 전체 기준이다.
    const hasMore=only?sources[only].total>items.length:totalRemaining>items.length;
    return {totalRemaining,hasMore,partial:errors.length>0,
      ...(errors.length?{errors}:{}),...(only?{source:only}:{}),bySource,items};
  }

  return {workspace};
}
