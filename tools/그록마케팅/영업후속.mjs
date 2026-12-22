// PC의 영업 후속 목록. 실제 결과만 읽으며 메시지나 제안을 보내지 않는다.
import fs from 'node:fs';
import path from 'node:path';
import {DAY,seoul} from './선별.mjs';
import {reasons} from './성과.mjs';

const next={
  '모집종료':'모집 종료. 채택 여부 미확인. 새 답변이 올 때만 검토','협업지원':'협업 제안 발송. 실제 의뢰가 올 때까지 중복 지원 금지',
  '문의발송':'편집 지원 가능 여부와 회신 확인. 중복 문의 금지','정기계약':'월 물량과 단가, 납품과 정산 일정 인계',
  '문의승인':'승인 범위와 실제 발송 여부 확인', '견적요청':'요청한 납품 범위와 견적 회신 여부 확인',
  '유료테스트':'유료 테스트 범위와 납품 및 정산일 확인','입금':'신규 영업 중단. 정산 기록과 납품 상태 대조',
  '제출':'48시간 동안 회신 기록 확인', '무응답 확인':'받은 답장과 접수 상태 확인. 중복 연락 금지',
  '문의':'받은 조건을 정리하고 빠진 납품 조건 하나만 확인', '회신':'회신의 관심 여부와 요청 사항을 분류',
  '관심':'공개 가능한 사례 한 편과 납품 일정 확인', '견적':'견적 이후의 응답과 유효 기간 확인',
  '가격부담':'일괄 할인 대신 납품 편수와 수정 범위를 줄인 대안 검토',
  '상담':'결정권자와 합의한 범위, 검수일, 계약 조건 대조',
  '계약':'신규 영업 중단. 계약서와 납품 일정 인계. 입금은 별도 확인',
  '거절':'재접촉 중단. 거절 사유만 조사에 반영','보류':'보류 사유가 해소될 때까지 연락 중단','제외':'후속 중단'
};
const terminal=['정기계약','입금','계약','거절','보류','제외'];
const lanes=['국내수주','국내제휴','해외영상'];
const dateOK=s=>typeof s==='string'&&/^20\d\d-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
// 확인은 실제 발송 시각부터 계산한다. 알림이나 조회 실패로 확인 완료를 만들지 않는다.
export function checks(sent,checked,now){
  const first=sent+2*DAY,week=sent+7*DAY;
  if(checked>=week)return {};
  if(checked>=first||now>=week)return {week};
  return {until:first,week};
}
export function followSales(flow,events,day,now=Date.now()){
  const records=new Map(),groups=new Map(),valid=[],checked=new Map();
  function canonical(id){
    const seen=new Set();
    while(flow.references?.has(id)&&!seen.has(id)){seen.add(id);id=flow.references.get(id);}
    return seen.has(id)?[...seen].sort()[0]:id;
  }
  for(const s of flow.sources.values()){
    if(!lanes.includes(s.lane))continue;
    const id=canonical(s.id);
    if(!groups.has(id)||s.date<groups.get(id).date)groups.set(id,s);
  }
  for(const e of events){
    const id=canonical(e.id),s=groups.get(id);
    if(!s||(!Object.hasOwn(next,e.stage)&&e.stage!=='회신점검')||!dateOK(e.at)||e.at<s.date||e.at>day)continue;
    const time=e.time===undefined?Date.parse(e.at+'T23:59:59+09:00'):Date.parse(e.time);
    if(!Number.isFinite(time)||e.time!==undefined&&(time>now||new Date(time).toISOString()!==e.time||seoul(time)!==e.at))continue;
    if(e.stage==='회신점검'){
      if(e.time&&e.receipt)checked.set(id,Math.max(checked.get(id)||0,time));
      continue;
    }
    valid.push({...e,id});
    const prev=records.get(id);
    // 문의 승인은 실제 발송이나 그 이후 단계를 되돌리지 않는다. 입력 순서와 무관하게 적용한다.
    if(prev){
      if(e.stage==='모집종료'&&!['제출','견적','문의발송','협업지원'].includes(prev.stage))continue;
      if(prev.stage==='입금'||e.stage==='문의승인')continue;
      if(e.stage!=='입금'&&(prev.stage==='정기계약'||prev.stage==='계약'&&e.stage!=='정기계약'))continue;
      if(!['입금','계약','정기계약'].includes(e.stage)&&prev.stage!=='문의승인'&&
         (terminal.includes(prev.stage)&&!terminal.includes(e.stage)||time<prev.time))continue;
    }
    records.set(id,{id:s.id,lane:s.lane,stage:e.stage,time,at:e.at,reason:reasons.includes(e.reason)?e.reason:null});
  }
  const counts={},rows=[],metrics=Object.fromEntries(lanes.map(k=>[k,{제출:0,견적:0,계약:0}]));
  const seen=new Set();
  for(const e of valid){
    const id=e.id,s=groups.get(id);
    if(!['제출','계약','견적'].includes(e.stage)||seen.has(id+e.stage))continue;
    seen.add(id+e.stage);metrics[s.lane][e.stage]++;
  }
  for(const lane of lanes){
    const v=metrics[lane];
    const quoted=[...groups].filter(([id,s])=>s.lane===lane&&seen.has(id+'견적'));
    const won=quoted.filter(([id])=>valid.some(c=>c.id===id&&c.stage==='계약'&&valid.some(q=>q.id===id&&q.stage==='견적'&&q.at<=c.at&&(!q.time||!c.time||q.time<=c.time)))).length;
    v.견적후계약률=quoted.length?Math.round(won*100/quoted.length):null;
  }
  for(const [id,r] of records){
    const pending=['제출','견적','협업지원'].includes(r.stage)?checks(r.time,checked.get(id),now):{};
    const due=r.stage==='문의발송'?now-r.time>=DAY&&!(checked.get(id)>=r.time):now>=(pending.until??pending.week);
    const label=r.stage==='문의발송'?r.stage:due?'무응답 확인':r.stage;
    counts[label]=(counts[label]||0)+1;
    rows.push({...r,due,action:next[label]});
  }
  rows.sort((a,b)=>Number(terminal.includes(a.stage))-Number(terminal.includes(b.stage))||Number(b.due)-Number(a.due)||a.time-b.time);
  return {rows,counts,metrics,video:videoResults(groups,valid,day)};
}

// 최근 14일에 처음 발굴한 영상 의뢰를 같은 기간의 실제 기록과 연결한다. 단계 간 추론은 하지 않는다.
const milestones=['문의발송','정기계약','문의승인','제출','회신','견적요청','견적','유료테스트','계약','입금'];
function videoResults(groups,events,day){
  const outcomes=new Map(),result={};
  for(const {id,stage} of events){
    if(!outcomes.has(id))outcomes.set(id,new Set());
    outcomes.get(id).add(stage);
  }
  for(const [id,s] of groups){
    if(!['게시판','공식'].includes(s.channel)||!dateOK(s.date)||s.date>day||Date.parse(day)-Date.parse(s.date)>=14*DAY)continue;
    const name=s.channel+(s.agency===true?' 대행사':' 일반');
    const stats=result[name]??={원문일치:0,...Object.fromEntries(milestones.map(k=>[k,0]))};
    stats.원문일치++;
    for(const stage of milestones)if(outcomes.get(id)?.has(stage))stats[stage]++;
  }
  return result;
}

export function agencyPreference(follow){
  const agencies=Object.entries(follow.video||{}).filter(([name])=>name.endsWith(' 대행사'));
  const stage=['입금','정기계약','계약','유료테스트','견적요청','회신'].find(k=>agencies.some(([,s])=>s[k]>0));
  const winners=stage?agencies.filter(([,s])=>s[stage]>0):[];
  return {stage,channel:winners.length===1?winners[0][0].split(' ')[0]:null};
}

export function searchFocus(flow,follow){
  const jobs=(flow.video||[]).filter(x=>x.issues.includes('인력 채용 조건')).length;
  const base=jobs?'채용 공고를 제외하고 대행사 하청과 브랜드의 건별 영상 의뢰를 먼저 찾는다.':'중소기업의 유료 영상 의뢰와 대행사 재외주를 우선하고 공개 변화는 따로 관찰한다.';
  const byLane=Object.entries(follow.metrics).filter(([,v])=>v.계약||v.견적)
    .sort(([,a],[,b])=>(b.이익근거||0)-(a.이익근거||0)||b.계약-a.계약||(b.견적후계약률||0)-(a.견적후계약률||0)||b.견적-a.견적);
  const topic=byLane.length?'실제 계약 또는 견적 기록이 있는 '+byLane[0][0]+' 분야부터 조사한다.':'';
  const objections=follow.counts.가격부담||flow.lost?.가격?'예산과 소규모 납품 범위가 명시된 건을 우선한다.':'';
  const {stage:best,channel}=agencyPreference(follow);
  const feedback=best?'최근 14일 대행사 의뢰에서 '+best+' 기록이 있다. 광고주 원본 인계와 실제 납품 조건이 분명한 유사 공고를 우선한다.':'';
  const direction=channel?(channel==='공식'?'대행사 공식 공고':'게시판의 대행사 의뢰')+'를 우선 대조한다.':'';
  return [base,topic,feedback,direction,objections,flow.lost?.일정?'충분한 제작 기간이 명시된 발주를 찾는다.':'',
    flow.lost?.자격?'국내 법인의 참여 자격이 명시된 건을 먼저 확인한다.':''].filter(Boolean).join(' ');
}

// 결과가 30일 뒤에 도착할 때도 등록했던 출처와 당시 원가를 연결한다. 입력 원문은 보관하지 않는다.
const ongoing=dir=>path.join(dir,'진행영업.json');
export function openBook(dir){
  if(!fs.existsSync(ongoing(dir)))return {};
  const book=JSON.parse(fs.readFileSync(ongoing(dir),'utf8'));
  if(!book||typeof book!=='object'||Array.isArray(book))throw Error('후속 장부 확인');
  for(const [id,x] of Object.entries(book))if(!/^[a-f0-9]{16}$/.test(id)||!dateOK(x?.date)||!lanes.includes(x.lane))throw Error('후속 장부 형식');
  return book;
}
export function remember(dir,flow,events,day,save,chosen){
  const book=openBook(dir);
  for(const [id,item] of Object.entries(book)){
    if(!flow.sources.has(id)&&item.date<=day)flow.sources.set(id,{id,date:item.date,lane:item.lane,type:'지난 영업'});
    if(item.alias&&/^[a-f0-9]{16}$/.test(item.alias)&&!flow.references.has(id))flow.references.set(id,item.alias);
  }
  if(!save)return book;
  const ids=new Set(events.map(x=>x.id));
  if(chosen?.model)ids.add(chosen.id);
  for(const id of ids){
    const s=flow.sources.get(id);
    if(!s||!lanes.includes(s.lane)||!dateOK(s.date)||s.date>day)continue;
    const row=book[id]??={date:s.date,lane:s.lane,alias:flow.references.get(id)};
    if(chosen?.id===id&&chosen.model&&!events.some(x=>x.id===id&&['계약','입금'].includes(x.stage))){
      row.qualified=chosen.status==='제안 준비 검토';row.estimateDay=day;
    }
  }
  if(Object.keys(book).length)save(ongoing(dir),JSON.stringify(book)+'\n');
  return book;
}
export function margins(follow,book){
  for(const x of follow.rows){
    const b=book[x.id];
    if(x.stage!=='계약'||b?.qualified!==true||!dateOK(b.estimateDay)||b.estimateDay>x.at)continue;
    const v=follow.metrics[x.lane];
    v.이익근거=(v.이익근거||0)+1;
  }
  return follow;
}
