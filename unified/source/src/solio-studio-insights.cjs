'use strict';
const {validDay}=require('./solio-order-shop.cjs');
const {hash}=require('./solio-ops-sources.cjs');
const {content}=require('./solio-marketing-content.cjs');
const {clean,address}=require('./solio-marketing.cjs');
const {quantity}=require('./solio-studio-production.cjs');
const shift=(date,n)=>new Date(Date.parse(date)+86400000*n).toISOString().slice(0,10);
const won=value=>value.toLocaleString('ko-KR')+'원';
const fields=['노출','방문','문의','구매','매출'];
const num=v=>typeof v==='string'&&/^(0|[1-9]\d{0,11})$/.test(v)?Number(v):null;

function comparisons(ctx){
  const rows=ctx.tables.홍보성과||[], series=new Map();
  for(const r of rows){
    if(!clean(r.상품,42)||!clean(r.채널,32)||!clean(r.실험,36)||!['A','B'].includes(r.안)||
      !validDay(r.시작일)||!validDay(r.종료일)||r.시작일>r.종료일||r.종료일>=ctx.today)continue;
    const key=JSON.stringify([r.상품,r.채널,r.실험,r.안]);
    if(!series.has(key))series.set(key,[]);
    series.get(key).push(r);
  }
  const result=[];
  for(const group of series.values()){
    if(group.length<2)continue;
    const [b,a,...rest]=group.sort((x,y)=>y.종료일.localeCompare(x.종료일));
    if(shift(a.종료일,1)!==b.시작일||Date.parse(a.종료일)-Date.parse(a.시작일)!==Date.parse(b.종료일)-Date.parse(b.시작일)||
      rest.some(r=>r.종료일>=a.시작일))continue;
    const valid=r=>r.비교확인==='예'&&fields.every(k=>num(r[k])!==null)&&
      +r.노출>=+r.방문&&+r.방문>=+r.문의&&+r.문의>=+r.구매&&(+r.구매||!+r.매출);
    if(!valid(a)||!valid(b))continue;
    const rate=r=>+r.문의?+r.구매/+r.문의:null;
    const tip=+b.매출>=+a.매출?'매출이 줄지 않았습니다. 이번 조건을 한 번 더 시험해 보세요.':
      +b.방문<+a.방문?'방문이 줄었습니다. 같은 채널에서 게시 시각만 바꿔 비교해 보세요.':
      +b.문의<+a.문의?'문의가 줄었습니다. 첫 화면에 가격과 예약 방법을 함께 보여 주세요.':
      rate(b)!=null&&rate(a)!=null&&rate(b)<rate(a)?'문의당 구매 비율이 낮아졌습니다. 견적 후 답이 없는 건과 고객이 남긴 거절 사유를 확인하세요.':
      '상품별 평균 구매액과 할인 내역을 대조하세요.';
    const lines=[b.상품+' / '+b.채널+' / '+b.실험+' '+b.안,
      a.시작일+' ~ '+a.종료일+' → '+b.시작일+' ~ '+b.종료일,
      fields.map(k=>k+' '+(k==='매출'?won(+a[k])+' → '+won(+b[k]):a[k]+' → '+b[k])).join('  '),
      '확인할 가설  '+tip];
    if(Math.min(+a.구매,+b.구매)<5)lines.push('구매 5건 미만인 기간이 있어 변화의 원인을 판단하기 이릅니다.');
    result.push({a,b,lines});
  }
  return result.sort((x,y)=>y.b.종료일.localeCompare(x.b.종료일)).slice(0,12);
}
function salesReport(ctx){
  const leads=ctx.tables.영업진행||[];
  if(!leads.length)return '';
  const byId=Map.groupBy(leads,r=>r.건번호), reasons=Map.groupBy(ctx.tables.영업사유||[],r=>r.건번호);
  const stages=['문의','상담','계약','매출확인','종료'];
  const usable=leads.filter(r=>/^D\d{4,8}$/.test(r.건번호)&&byId.get(r.건번호).length===1&&
    validDay(r.변경일)&&r.변경일<=ctx.today&&stages.includes(r.단계));
  const lines=['영업진행의 마지막 변경일과 현재 단계로 비교했습니다. 단계별로 바뀐 전체 이력은 알 수 없습니다.'];
  for(const offset of [-14,-7]){
    const from=shift(ctx.today,offset),to=shift(ctx.today,offset+6);
    const rows=usable.filter(r=>r.변경일>=from&&r.변경일<=to);
    const counts=new Map();
    for(const r of rows){
      const matches=reasons.get(r.건번호)||[],value=matches[0]?.사유;
      const label=matches.length===1&&['가격','일정','품목','응답 지연','기타'].includes(value)?value:'사유 미확인';
      counts.set(label,(counts.get(label)||0)+1);
    }
    lines.push(from+' ~ '+to+'  '+(rows.length?rows.length+'건\n'+stages.map(k=>k+' '+rows.filter(r=>r.단계===k).length+'건').join(', ')+
      '\n'+[...counts].map(([key,n])=>key+' '+n+'건').join(', '):'기록 없음'));
  }
  if(usable.length<leads.length)lines.push('중복 또는 날짜와 단계가 불분명한 '+(leads.length-usable.length)+'행을 제외했습니다.');
  return lines.join('\n');
}
function insights(ctx){
  const groups=comparisons(ctx), goal=ctx.canon.conversionGoal||'',channels=ctx.canon.channels||'';
  const report=groups.length?'같은 상품, 채널, 실험과 안의 연속된 두 기간을 비교했습니다. 자료가 빠졌거나 겹친 기간은 제외했습니다.\n\n'+
    groups.map(g=>g.lines.join('\n')).join('\n\n'):'홍보성과 시트에 같은 상품, 채널, 실험, 안으로 길이가 같은 두 기간을 연이어 입력하고 비교확인에 예를 적으세요. 비어 있는 값은 0으로 계산하지 않습니다.';
  const options=[];
  for(const {a,b} of groups){
    const tag=[b.상품,b.채널,b.실험+' '+b.안+'안',b.시작일+' ~ '+b.종료일].join(' / ');
    const prior=goal.split('\n').filter(line=>!line.startsWith('[솔리오 실적] ')).join('\n');
    const metric=/문의/.test(prior)?'문의':/매출/.test(prior)?'매출':'구매';
    const targets=[...prior.replaceAll(',','').matchAll(new RegExp(metric+'(?:\\s*목표)?[ :]*(\\d+)\\s*'+(metric==='매출'?'원':'건'),'g'))];
    const target=targets.length===1?targets[0][1]:null;
    const sample='[솔리오 실적] '+tag+' '+metric+' '+b[metric]+(metric==='매출'?'원':'건');
    const after=[goal,sample].filter(Boolean).join('\n');
    if(!goal.split(/\r?\n/).includes(sample)&&after.length<=300&&options.length<5)
      options.push({id:hash(after),before:goal,after,key:'conversionGoal',reason:'같은 기간의 이전 '+metric+' '+a[metric]+
        (target?' / 기존 목표의 수치 '+target+'와 기간, 단위를 비교하세요.':' / 실적을 목표 아래에 기록합니다.')});
    if(+b.구매>=5&&+b.매출>+a.매출&&!channels.split(/[,，\n]/).map(s=>s.trim()).includes(b.채널)&&options.length<5){
      const next=[channels,b.채널].filter(Boolean).join(', ');
      if(next.length<=300)options.push({id:hash('channels'+next),before:channels,after:next,key:'channels',reason:tag+'의 확인 매출이 '+won(+a.매출)+'에서 '+won(+b.매출)+'으로 늘었습니다.'});
    }
  }
  return {report:[salesReport(ctx),report].filter(Boolean).join('\n\n'),options:[...new Map(options.map(o=>[o.id,o])).values()]};
}
function campaigns(ctx,orders){
  const available=(ctx.tables.예약가능||[]).filter(r=>validDay(r.날짜)&&r.날짜>ctx.today&&r.날짜<=shift(ctx.today,7)&&r.예약창==='공개');
  const sales=comparisons(ctx),cards=[];
  const stock=ctx.tables.재고||[],recipes=ctx.tables.원가||[];
  const routine=Object.entries(ctx.state).filter(([k,v])=>k.startsWith('order_')&&['reserved','paid'].includes(v?.stage)).map(([,o])=>o);
  const materials=ctx.tables.홍보소재||[];
  const slot=available.find(s=>{
    if([...routine,...orders].some(o=>o.date===s.날짜)||ctx.tables.취소자리?.some(o=>o.날짜===s.날짜))return false;
    try{
      const time=String(s.시작).padStart(5,'0');
      return !require('./solio-studio-orders.cjs').availability(ctx,orders,{date:s.날짜,time,count:1}).reason;
    }catch{return false;}
  });
  for(const r of materials.slice(0,12)){
    const ask=sales.find(({a,b})=>b.상품===r.상품&&+b.문의>+a.문의);
    const surplus=recipes.find(row=>{
      if(row.메뉴!==r.상품||!row.단위?.trim()||!row.재료?.trim()||
        recipes.filter(x=>x.메뉴===row.메뉴&&x.재료===row.재료).length!==1)return false;
      const items=stock.filter(s=>s.재료===row.재료),used=quantity(row.사용수량);
      return items.length===1&&items[0].단위===row.단위&&used>0n&&quantity(items[0].현재고)>=10n*used;
    });
    if(!ask&&!surplus&&!slot)continue;
    const trigger=ask?'문의가 '+ask.a.문의+'건에서 '+ask.b.문의+'건으로 늘었습니다.':surplus?
      surplus.재료+'의 기록상 재고가 10회분 이상입니다. 다른 주문에 쓸 양을 먼저 확인하세요.':
      slot.날짜+'에 공개한 예약 시간이 있고 기록된 확정 주문이 없습니다. 휴무와 외부 예약을 확인하세요.';
    const action=ask?r.행동:surplus?'준비 가능한 수량을 문의해 주세요.':slot.날짜+' 예약 가능 시간을 문의해 주세요.';
    const selected={...r,행동:action};
    const key='campaign_'+hash(JSON.stringify([r.상품,r.질문]));
    const [card]=content({...ctx,tables:{...ctx.tables,홍보소재:[selected]},state:{marketingCopy:ctx.state[key]}},{clean,address,selected});
    if(!card?.choices||cards.some(c=>c.id==='order-promo-'+key))continue;
    cards.push({...card,id:'order-promo-'+key,title:'지금 준비할 '+card.title,detail:trigger+'\n'+card.detail,
      choices:card.choices.map(c=>({...c,key}))});
  }
  return cards;
}
module.exports={insights,campaigns,comparisons};
