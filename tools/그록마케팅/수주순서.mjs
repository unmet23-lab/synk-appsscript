// 검토한 자료만 사용한다. 출처는 보고서 안에서만 보이고 모델에는 종류별 집계만 넘긴다.
const stageOrder=['계약','상담','문의','회신'];
function evidence(stats){
  const stage=stageOrder.find(k=>stats?.[k]>0);
  if(stage)return {order:stageOrder.indexOf(stage),label:'같은 유형에서 '+stage+' 확인'};
  return stats?.거절?{order:5,label:'같은 유형에서 거절 확인'}:{order:4,label:'연결된 반응 없음'};
}
export function salesOrder({day,ranked,flow,events,rows,overseas,missing}){
  // 분류가 바뀌거나 이전 결과가 재수신되어도 한번 처리한 건을 새 영업 대상으로 올리지 않는다.
  const handled=new Set((events||[]).map(x=>x.id));
  const web=new Map(ranked.map(x=>[x.id,x]));
  const videos=new Map((flow.video||[]).map(x=>[x.id,x]));
  // 처음에는 중개 페이지에 접수하고 나중에 같은 발주사의 원문이 다른 주소로 들어오기도 한다.
  const representatives=new Map();
  const root=id=>{
    let cur=id;
    while(representatives.has(cur))cur=representatives.get(cur);
    return cur;
  };
  for(const [left,right] of flow.references||[]){
    const a=root(left),b=root(right);
    if(a!==b)representatives.set(a,b);
  }
  const contacted=new Set([...handled].map(root));
  const shortlist=[],need=[],seen=new Set(),stats=flow.lanes||{};
  const sorted=[...rows,...overseas].flatMap(r=>{
    const item=web.get(r.id),video=videos.get(r.id);
    if(contacted.has(root(r.id))||!flow.sources?.has(r.id))return [];
    const source=flow.sources.get(r.id);
    const lane=video?'해외영상':item?.row.구분==='partner'?'국내제휴':'국내수주';
    const days=video?(Date.parse(video.deadline)-Date.parse(day))/86400000:item?.row.마감까지;
    if(!Number.isInteger(days)||days<1)return [];
    if(video){
      if(item||source.type==='웹봇'||source.web||video.issues.length||video.extra?.length||!video.fit?.project)return [];
    }else if(!item||item.plan||item.row.서버와중복||item.row.최근원문미확인||item.fit.issues.length||
      !['조건 확인','초안 검토'].includes(item.row.상태))return [];
    const proof=evidence(stats[lane]);
    return [{id:r.id,lane,days,priority:item?.priority??0,proof,url:source.url,alias:root(r.id),ready:r.ready,notes:r.notes}];
  }).sort((a,b)=>Number(b.ready)-Number(a.ready)||(!a.ready&&b.priority-a.priority)||a.days-b.days||a.proof.order-b.proof.order||a.id.localeCompare(b.id));
  for(const r of sorted){
    if(seen.has(r.alias)||seen.has(r.id))continue;
    seen.add(r.alias);seen.add(r.id);
    if(!missing&&r.ready&&shortlist.length<3)shortlist.push(r);
    else if(!r.ready&&need.length<3&&!r.notes.some(x=>/불충족|이익 없음/.test(x)))need.push(r);
  }
  const lines=['## 오리진 수주 우선순위',''];
  if(missing)lines.push('웹봇 수신, 기획 장부 또는 검토 근거를 확인할 때까지 선정을 보류합니다.');
  else if(!shortlist.length)lines.push('오늘 우선 검토할 의뢰는 0건입니다. 조건을 확인하지 못한 공고는 올리지 않았습니다.');
  else{
    lines.push('원문과 납품 조건, 예상 이익을 확인한 의뢰입니다. 마감이 가까운 순으로 정하고 같은 날이면 확인된 영업 반응을 반영합니다.');
    for(const [i,r] of shortlist.entries())lines.push((i+1)+'. '+r.lane+'  '+r.id+'  마감까지 '+r.days+'일  '+r.proof.label+'  <'+r.url+'>');
    lines.push('다음 단계는 오리진의 제안 준비 검토입니다. 문안은 Gemini가 작성하고 Claude가 독립 검수합니다. 연락과 제출은 별도 승인 사항입니다.');
  }
  if(!missing&&need.length){
    lines.push('','### 근거를 보완할 의뢰','', '아직 추천에 포함하지 않았습니다. GPT가 원문과 자격을 확인하고 납품 일정과 원가는 확인 자료로 대조합니다.');
    for(const r of need)lines.push('- '+r.lane+'  '+r.id+'  '+r.notes.join(', ')+'  <'+r.url+'>');
  }
  lines.push('','### 최근 30일에 발굴한 유형별 결과','');
  for(const [lane,v] of Object.entries(stats)){
    if(v.후보)lines.push('- '+lane+'  '+Object.entries(v).map(([k,n])=>k+' '+n+'건').join(', '));
  }
  lines.push('확인 기록이 연결된 단계만 셉니다. 기록이 없으면 실제 반응은 알 수 없습니다.','');
  return {shortlist,need,lines,held:!!missing};
}
