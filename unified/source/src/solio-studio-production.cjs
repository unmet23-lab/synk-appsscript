'use strict';
const {minute,validDay}=require('./solio-order-shop.cjs');
const schemas={재고:['재료','현재고','단위'],작업비:['건번호','작업분','수정분','시간당비용','기타비용'],영업사유:['건번호','사유']};
const guide={
  영업사유:'영업진행의 건번호별로 한 줄입니다. 사유는 가격, 일정, 품목, 응답 지연, 기타 중 직접 확인한 한 가지를 적으세요.',
  재고:'재료마다 한 줄입니다. 원가의 단위와 같은 단위로 사용 가능한 양을 적으세요. 모르는 값은 비워 두세요.',
  작업비:'주문 목록의 건번호별로 작업 시간과 수정 시간을 분 단위로 적고 시간당 비용과 기타 비용은 원으로 적으세요. 없는 비용은 0입니다.'
};
const integer=s=>typeof s==='string'&&/^(0|[1-9]\d{0,11})$/.test(s)?BigInt(s):null;
function quantity(s){
  const m=typeof s==='string'&&/^(\d{1,10})(?:\.(\d{1,3}))?$/.exec(s);
  return m?BigInt(m[1])*1000n+BigInt((m[2]||'').padEnd(3,'0')):null;
}
const unit=q=>String(q/1000n)+((q%1000n)?'.'+String(q%1000n).padStart(3,'0').replace(/0+$/,''):'');
const won=n=>n.toLocaleString('ko-KR')+'원';
const ceil=(n,d)=>(n+d-1n)/d;
const valid=s=>typeof s==='string'&&!!s.trim()&&s.length<100&&!/[\r\n]/.test(s);
const scheduled=o=>validDay(o.date)&&typeof o.time==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(o.time)&&Number.isFinite(minute(o.date,o.time));
function production(ctx,confirmed,estimates,data){
  const day=new Date(Date.parse(ctx.today)+86400000).toISOString().slice(0,10);
  const items=confirmed.concat(Object.entries(ctx.state).filter(([key,v])=>key.startsWith('order_')&&
    ['reserved','paid','picked'].includes(v?.stage)).map(([,v])=>({...v,id:v.ref,leadMinutes:scheduled(v)&&Number.isSafeInteger(v.deadline)?minute(v.date,v.time)-v.deadline:null})));
  const grouped=Map.groupBy(items,o=>o.id);
  const rows=[],jobs=[],needs=new Map(),costs=Map.groupBy(ctx.tables.원가||[],r=>r.메뉴);
  const stock=Map.groupBy(ctx.tables.재고||[],r=>r.재료),labor=Map.groupBy(ctx.tables.작업비||[],r=>r.건번호);
  let incomplete=false;
  for(const o of items){
    const due=o.remaining||o;
    const tomorrow=due.date===day&&o.stage!=='picked';
    if(!valid(o.id)||!valid(o.item)||grouped.get(o.id).length>1||!scheduled(o)||!Number.isSafeInteger(o.count)||o.count<1||!Number.isSafeInteger(o.amount)){
      rows.push('주문 번호 중복 또는 필수 조건 누락으로 계산을 보류합니다.');
      if(tomorrow)incomplete=true;
      continue;
    }
    let total=0n,quantities=true,ok=true;
    const lines=o.lines?.filter(l=>!l.fee)||[o];
    const waiting=new Map((due.lines||[due]).filter(x=>!x.fee).map(l=>[l.item,l.count]));
    for(const line of lines){
    const recipe=costs.get(line.item)||[];
    if(!recipe.length)quantities=ok=false;
    const materials=Map.groupBy(recipe,r=>r.재료);
    for(const r of recipe){
      if(!valid(r.재료)||!valid(r.단위)||!(quantity(r.사용수량)>0n)||materials.get(r.재료).length!==1){
        quantities=ok=false;continue;
      }
      const used=quantity(r.사용수량)*BigInt(line.count);
      if(quantity(r.매입수량)>0n&&integer(r.매입금액)!==null)total+=ceil(integer(r.매입금액)*used,quantity(r.매입수량));
      else ok=false;
      if(tomorrow&&waiting.has(line.item)){
        const need=needs.get(r.재료)||new Map();
        need.set(r.단위,(need.get(r.단위)||0n)+quantity(r.사용수량)*BigInt(waiting.get(line.item)));needs.set(r.재료,need);
      }
    }
    }
    const name=o.id+'  '+lines.map(l=>l.item+' × '+l.count).join(', ');
    if(tomorrow){
      const start=Number.isInteger(o.leadMinutes)&&o.leadMinutes>=0&&o.leadMinutes<=60000?minute(day,due.time)-o.leadMinutes:null;
      const at=start==null?'준비시간 미확인':new Date(start*60000).toISOString().slice(0,16).replace('T',' ')+' 준비';
      const jobName=o.id+'  '+[...waiting].map(([item,n])=>item+' × '+n).join(', ');
      jobs.push({start:start??Infinity,time:due.time,text:at+' → '+due.time+' 전달  '+jobName+(quantities?'':'  재료표 확인 필요')});
      if(!quantities)incomplete=true;
    }
    const work=labor.get(o.id)||[];
    const [minutes,revision,hour,extra]=schemas.작업비.slice(1).map(k=>integer(work[0]?.[k]));
    const ready=work.length===1&&[minutes,revision,hour,extra].every(v=>v!==null);
    const pay=ready?ceil((minutes+revision)*hour,60n):null;
    if(estimates&&ok&&ready&&total+pay+extra<=BigInt(Number.MAX_SAFE_INTEGER)){
      estimates.set(o.id,{cost:Number(total+pay+extra),materials:Number(total),labor:Number(pay),extra:Number(extra)});
    }
    rows.push(name+'\n견적 '+won(o.amount)+(ok?' / 재료 '+won(total):' / 원가표 확인 필요')+
      (ready?' / 작업 '+minutes+'분, 수정 '+revision+'분 '+won(pay)+' / 기타 '+won(extra):' / 작업비 확인 필요')+
      (ok&&ready?'\n예상 손익 '+won(BigInt(o.amount)-total-pay-extra):'\n손익 계산 보류'));
  }
  const prep=jobs.sort((a,b)=>a.start-b.start||a.time.localeCompare(b.time)).map(j=>j.text);
  if(incomplete)prep.push('일부 주문의 자료가 없습니다. 아래 수량은 확인된 주문만 합산했습니다.');
  if(needs.size)prep.push('\n재료와 발주 준비');
  for(const [name,units] of needs){
    const inventory=stock.get(name)||[];
    if(units.size!==1){prep.push(name+'  단위가 달라 합산을 보류합니다.');continue;}
    const [[u,q]]=units;
    let n=inventory.length===1&&inventory[0].단위===u?quantity(inventory[0].현재고):null;
    if(n!=null&&data){
      const stock=require('./solio-daily-fulfillment.cjs').supplies(data,name,u,n);
      n=stock?n+stock.received:null;
    }
    prep.push(name+'  필요 '+unit(q)+u+' / '+(n===null?'재고와 단위 확인 필요':n<q?'부족 '+unit(q-n)+u:'충분, 사용 후 '+unit(n-q)+u));
  }
  return {tomorrow:day+'\n'+(prep.join('\n')||'내일 전달할 확정 주문이 없습니다.'),
    profit:(rows.join('\n\n')||'확정 주문이 없습니다.')+'\n\n현재 원가표 기준이며 실제 입금과 다를 수 있습니다. 작업비 시트에는 건번호, 작업분, 수정분, 시간당비용, 기타비용을 적으세요.'};
}
module.exports={production,schemas,guide,quantity};
