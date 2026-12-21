'use strict';

// Pure local planning. A published post, a counter and a confirmed deal have
// different sources. Neither anonymous activity nor a draft creates a deal.
const {validDay}=require('./solio-order-shop.cjs');
const {hash}=require('./solio-ops-sources.cjs');
const week=require('./solio-marketing-week.cjs');
const schemas={
  게시기록:['게시키','상품','채널','게시일'],
  게시반응:['게시키','날짜','방문','체험'],
  영업진행:['건번호','게시키','단계','변경일','다음확인일']
};
const guide={
  게시기록:'실제로 게시한 날에만 일정표의 게시키와 상품, 채널, 게시일을 기록하세요. 글마다 다른 키를 씁니다.',
  게시반응:'게시키마다 날짜별 한 줄입니다. 해당 링크의 방문과 체험 열기 횟수를 적으세요. 측정하지 못한 칸은 비워 두세요.',
  영업진행:'문의마다 D와 숫자 4~8자리로 한 줄만 유지하세요. 게시키를 모르면 비워 두세요. 단계는 문의, 상담, 계약, 매출확인, 종료 중 하나입니다. 입금표에서 같은 건번호를 확인한 뒤 매출확인으로 바꾸세요. 날짜는 연도-월-일로 씁니다.'
};
const tag=s=>typeof s==='string'&&/^m-[a-z0-9-]{3,34}$/.test(s)&&!/\d{7}/.test(s);
function unique(rows,key){
  const all=new Map();
  for(const r of rows){
    const id=key(r);
    all.set(id,all.has(id)?null:r);
  }
  return [...all.values()].filter(Boolean);
}
function plan({tables,today},{needs,channels,product,goal,focus,clean,address,number,plus}){
  const posted=tables.게시기록||[], events=tables.게시반응||[], leads=tables.영업진행||[];
  const posts=new Map(), deals=[], start=plus(today,-7);
  for(const p of unique(posted,r=>r.게시키)){
    if(!tag(p.게시키)||!validDay(p.게시일)||p.게시일>today||!clean(p.상품,42)||!clean(p.채널,35))continue;
    posts.set(p.게시키,{...p,counts:new Map(),inquiries:0});
  }
  let accepted=0;
  for(const r of unique(events,x=>JSON.stringify([x.게시키,x.날짜]))){
    const p=posts.get(r.게시키);
    if(!p||!validDay(r.날짜)||r.날짜<p.게시일||r.날짜>=today)continue;
    const v=number(r.방문), t=number(r.체험);
    if((v===null&&r.방문!=='')||(t===null&&r.체험!=='')||(v===null&&t===null))continue;
    accepted++;
    if(r.날짜>=start)p.counts.set(r.날짜,[v,t]);
  }
  const steps=['문의','상담','계약','매출확인','종료'];
  let unlinked=0;
  for(const row of unique(leads,x=>x.건번호)){
    const {건번호:id,게시키:key,단계:stage,변경일:date,다음확인일:due}=row;
    const p=posts.get(key);
    if(!/^D\d{4,8}$/.test(id)||!steps.includes(stage)||!validDay(date)||date>today||
       (due!==''&&(!validDay(due)||due<date)))continue;
    const linked=p&&p.게시일<=date;
    if(linked)p.inquiries++;
    else if(key)unlinked++;
    deals.push({id,key:linked?key:'',stage,date,due});
  }
  const pending=deals.filter(d=>!['매출확인','종료'].includes(d.stage)&&(!d.due||d.due<=today))
    .sort((a,b)=>a.due.localeCompare(b.due)||a.id.localeCompare(b.id));
  const skipped=posted.length-posts.size+events.length-accepted+leads.length-deals.length;
  const sales=[deals.length?steps.map(s=>s+' '+deals.filter(d=>d.stage===s).length+'건').join('  '):'실제 문의 기록이 없습니다.',
    '단계는 직접 확인한 기록입니다. 금액은 입금표와 홍보성과에서 확인하세요.',
    unlinked?'게시물 연결을 확인할 영업 건 '+unlinked+'건은 경로 미확인으로 남겼습니다.':'',
    '확인이 필요한 건 '+pending.length+'건. 연락은 보내지 않습니다.',
    ...pending.slice(0,12).map(d=>[d.id,d.stage,d.due||'다음 확인일 정하기',d.key||'경로 미확인'].join('  ')),
    skipped?'중복되거나 조건이 맞지 않는 '+skipped+'행은 집계에서 제외했습니다. 게시키와 날짜, 건번호를 확인하세요.':''].filter(Boolean);
  const list=[...posts.values()].sort((a,b)=>b.게시일.localeCompare(a.게시일));
  const products=new Set(product.split(/[,，/]/).map(x=>x.trim()));
  const linked=list.filter(p=>products.has(p.상품));
  const ranked=[...new Set(channels)].map(name=>({
    name, deals:linked.filter(p=>p.채널===name&&p.게시일>=plus(today,-29)).reduce((n,p)=>n+p.inquiries,0),
    needs:needs.filter(n=>!n.auto&&n.채널===name).length
  })).sort((a,b)=>b.deals-a.deals||b.needs-a.needs);
  const pick=ranked[0], primary=pick?.name||'고객이 질문하는 공개 채널 하나를 고르세요';
  const why=pick?.deals?'최근 30일에 올린 글에 연결된 문의 '+pick.deals+'건':
    pick?.needs?'확인한 수요 자료 '+pick.needs+'건':'채널별 근거가 부족합니다. 우선 한 곳에서 시험해 보세요.';
  const demand=needs.slice(0,8).map(r=>[r.auto?'원문 확인 전':'관찰한 수요',r.주제,r.방식,r.주소].join('  '));
  const metrics=['어제까지 최근 7일입니다. 방문과 체험은 각각의 횟수이며 문의는 해당 글에 연결된 전체 건수입니다.'];
  const confirmed=new Map();
  const views=week.impressions(tables.마케팅근거||[],posts,{today,address,number});
  const amounts=week.receipts(tables.입금||[],deals,posts,today);
  for(const d of deals)if(d.key&&d.stage==='매출확인')confirmed.set(d.key,(confirmed.get(d.key)||0)+1);
  let change='';
  for(const p of list){
    const rows=[...p.counts.values()];
    const sum=i=>rows.length&&rows.every(r=>r[i]!==null)?rows.reduce((s,r)=>s+r[i],0):null;
    const v=sum(0), t=sum(1);
    const display=n=>n===null?'미측정':n+'회';
    metrics.push([p.게시키,p.상품,p.채널,p.게시일,rows.length+'일 기록','방문 '+display(v),'체험 '+display(t),'연결 문의 '+p.inquiries+'건',
      '매출확인 '+(confirmed.get(p.게시키)||0)+'건',views.get(p.게시키)||'조회 미측정',
      '순입금 '+(amounts.get(p.게시키)?.join(', ')||'미확인')].join('  '));
    if(!change&&products.has(p.상품)&&p.채널===primary&&p.게시일<today&&p.게시일>=plus(today,-29)){
      change=p.게시키+'  '+(p.inquiries?'문의에서 반복된 질문 하나에 답하는 후속 글을 준비하세요.':
        v===null||t===null?'링크별 측정 기록을 먼저 확인하세요.':
        v===0?'글이 보이는 위치와 체험 링크가 열리는지 확인하세요.':
        t===0?'방문은 있지만 체험 기록이 없습니다. 링크 앞에 결과 예시 한 줄을 넣어 보세요.':
        '체험 기록이 있습니다. 실제 문의 접수 여부를 확인하고 상담 안내를 한 줄로 줄여 보세요.');
    }
  }
  if(!list.length)metrics.push('게시한 글이 등록되기 전에는 홍보 성과를 계산하지 않습니다.');
  const material=(tables.홍보소재||[]).find(r=>clean(r.상품,42)&&products.has(r.상품)&&
    ['질문','설명','행동'].every(k=>clean(r[k],42)));
  const topic=material?.질문||needs.find(r=>!r.auto)?.주제||product+'을 처음 쓸 때 어떤 점이 궁금할까요?';
  const demo=material?.설명||focus||'사용 전과 후를 같은 예시로 비교하세요.';
  const call=material?.행동||goal;
  const base=address(material?.주소||'');
  const slots=[
    ['블로그',topic+' → '+demo+' → '+call],
    ['숏폼','첫 3초에 질문을 보여 주세요. '+topic+' 다음 9초에는 '+demo+' 마지막 3초에는 '+call],
    ['SNS','첫 장에 질문, 둘째 장에 예시, 셋째 장에 다음 행동을 담으세요. '+[topic,demo,call].join(' / ')]
  ];
  const calendar=['다음 7일의 내부 기획안입니다. 공개할 때만 게시기록에 적으세요.'];
  for(let i=0;i<7;i++){
    const date=plus(today,i), index=({1:0,3:1,5:2})[new Date(date).getUTCDay()];
    if(index===undefined)continue;
    const [format,brief]=slots[index];
    const key='m-'+hash(JSON.stringify([date,material?.상품||product,format,primary])).slice(0,16).match(/.{4}/g).join('-');
    const p=posts.get(key);
    const link=base?base+'?from='+key:'공개할 주소 확인 필요';
    calendar.push(date+'  '+format+'  '+key+(p?'  게시 완료':'  검토용'),brief,link);
  }
  const next=change||'먼저 예시 한 건과 체험 링크를 검토하세요. 아직 성과를 판단하지 않습니다.';
  const header=[today+'  '+product,'추천 채널  '+primary,why,next,'수요 후보 '+needs.length+'건. 구매 의사는 원문에서 별도로 확인하세요.'];
  const pack=(name,lines)=>({name:name+'.txt',bytes:lines.join('\n')});
  const materials=unique((tables.홍보소재||[]).filter(r=>products.has(r.상품)&&
    ['상품','질문','설명','행동'].every(k=>clean(r[k],42))&&address(r.주소)),r=>JSON.stringify([r.상품,r.질문]))
    .filter(r=>r.상품===material?.상품).slice(0,20).map(r=>({...r,주소:address(r.주소)}));
  const weekly=week.schedule({today,materials,channel:primary,posts,events,plus});
  const byDay=weekly.slots.slice(0,7).map(s=>s.taken?[s.date+'  게시 기록 있음']:
    [s.date+'  검토용  '+s.angle,s.item.질문,s.item.설명,s.item.행동,s.link]);
  const brief=[...weekly.lines,...byDay.flat()];
  const overview=[today+'  공개 기록 '+posts.size+'편  연결 문의 '+deals.filter(d=>d.key).length+'건  다음 확인 '+pending.length+'건',
    weekly.result,next,'조회는 확인일 누적값이며 방문과 체험은 어제까지 7일의 기록입니다. 순입금은 매출확인 건에서 환불과 취소를 반영한 값입니다.'];
  return {primary,posts,weekly,card:{id:'order-promo-daily',kind:'work',title:'오늘의 마케팅과 영업 확인',
    detail:[...overview,...header,...sales,...calendar,...metrics.slice(0,5),...demand.slice(0,3)].join('\n'),
    label:'마케팅 일정과 영업 점검표 저장',
    outputs:[pack('오늘의 마케팅',[...header,...demand]),pack('일주일 콘텐츠 일정',calendar),
      pack('게시물별 반응',metrics),pack('영업 점검',sales),pack('주간 소재 비교와 매일 홍보안',brief),
      pack('아침 한 장',[...overview,...metrics.slice(1,4),...(byDay[0]||[])])]}};
}
module.exports={schemas,guide,plan};
