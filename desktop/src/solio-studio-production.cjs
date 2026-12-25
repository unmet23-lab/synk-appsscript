'use strict';
const {minute,validDay}=require('./solio-order-shop.cjs');
const {goods,title}=require('./solio-studio-flow.cjs');
const schemas={재고:['재료','현재고','단위'],작업비:['건번호','작업분','수정분','시간당비용','기타비용'],영업사유:['건번호','사유']};
const guide={
  영업사유:'영업진행의 건번호별로 한 줄입니다. 사유는 가격, 일정, 품목, 응답 지연, 기타 중 직접 확인한 한 가지를 적으세요.',
  재고:'재료마다 한 줄입니다. 원가와 같은 단위로 사용 가능한 양을 적으세요. g과 kg, ml와 L는 서로 바꿔 셈합니다. 모르는 값은 비워 두세요.',
  작업비:'주문 목록의 건번호별로 작업 시간과 수정 시간을 분 단위로 적고 시간당 비용과 기타 비용은 원으로 적으세요. 없는 비용은 0입니다.'
};
const integer=s=>typeof s==='string'&&/^(0|[1-9]\d{0,11})$/.test(s)?BigInt(s):null;
function quantity(s){
  const m=typeof s==='string'&&/^(\d{1,10})(?:\.(\d{1,3}))?$/.exec(s);
  return m?BigInt(m[1])*1000n+BigInt((m[2]||'').padEnd(3,'0')):null;
}
// 같은 재료를 재료표에는 g으로, 재고표에는 kg으로 적는 일이 흔하다. 무게와 부피는 작은 단위로 바꿔 셈하고, 나머지는 적힌 그대로 견준다
const SMALL={g:['g',1n],그램:['g',1n],kg:['g',1000n],킬로:['g',1000n],킬로그램:['g',1000n],ml:['ml',1n],cc:['ml',1n],밀리리터:['ml',1n],l:['ml',1000n],리터:['ml',1000n]};
const measure=u=>{const name=String(u??'').normalize('NFKC').trim(),k=name.toLowerCase();return Object.hasOwn(SMALL,k)?SMALL[k]:[name,1n];};
const unit=q=>String(q/1000n)+((q%1000n)?'.'+String(q%1000n).padStart(3,'0').replace(/0+$/,''):'');
const won=n=>n.toLocaleString('ko-KR')+'원';
const ceil=(n,d)=>(n+d-1n)/d;
const valid=s=>typeof s==='string'&&!!s.trim()&&s.length<100&&!/[\r\n]/.test(s);
const scheduled=o=>validDay(o.date)&&typeof o.time==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(o.time)&&Number.isFinite(minute(o.date,o.time));
// 재료표에서 이 품목의 줄. 적힌 이름 그대로가 먼저고, 없으면 「수제 쿠키 1개」와 「수제 쿠키」처럼 가격표에서 같은 상품인 이름을 본다
function recipes(ctx){
  const rows=ctx.tables.원가||[],call=require('./solio-studio-orders.cjs').calls(ctx),own=Map.groupBy(rows,r=>r.메뉴),kin=Map.groupBy(rows,r=>call(r.메뉴));
  return item=>own.get(item)||kin.get(call(item))||[];
}
function production(ctx,confirmed,estimates,data){
  const day=new Date(Date.parse(ctx.today)+86400000).toISOString().slice(0,10);
  const items=confirmed.concat(Object.entries(ctx.state).filter(([key,v])=>key.startsWith('order_')&&
    ['reserved','paid','picked'].includes(v?.stage)).map(([,v])=>({...v,id:v.ref,leadMinutes:scheduled(v)&&Number.isSafeInteger(v.deadline)?minute(v.date,v.time)-v.deadline:null})));
  const grouped=Map.groupBy(items,o=>o.id);
  const rows=[],jobs=[],needs=new Map(),stockRows=[],recipeOf=recipes(ctx);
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
    const lines=goods(o),rest=goods(due),waiting=new Map(rest.map(l=>[l.item,l.count]));
    for(const line of lines){
      const recipe=recipeOf(line.item);
      if(!recipe.length)quantities=ok=false;
      const materials=Map.groupBy(recipe,r=>r.재료);
      for(const r of recipe){
        if(!valid(r.재료)||!valid(r.단위)||!(quantity(r.사용수량)>0n)||materials.get(r.재료).length!==1){
          quantities=ok=false;continue;
        }
        const used=quantity(r.사용수량)*BigInt(line.count);
        if(quantity(r.매입수량)>0n&&integer(r.매입금액)!==null)total+=ceil(integer(r.매입금액)*used,quantity(r.매입수량));
        else ok=false;
        // 일부를 먼저 건넨 주문은 남은 수량만 준비한다. 원가는 주문 전체로 센다
        if(tomorrow&&waiting.has(line.item)){
          const need=needs.get(r.재료)||new Map(),[small,times]=measure(r.단위),was=need.get(small);
          need.set(small,{q:(was?.q||0n)+quantity(r.사용수량)*BigInt(waiting.get(line.item))*times,unit:!was||was.unit===r.단위?r.단위:small,times:!was||was.unit===r.단위?times:1n});needs.set(r.재료,need);
        }
      }
    }
    const name=o.id+'  '+lines.map(l=>l.item+' × '+l.count).join(', ');
    if(tomorrow){
      const start=Number.isInteger(o.leadMinutes)&&o.leadMinutes>=0&&o.leadMinutes<=60000?minute(day,due.time)-o.leadMinutes:null;
      const at=start==null?'준비시간 미확인':new Date(start*60000).toISOString().slice(0,16).replace('T',' ')+' 준비';
      jobs.push({start:start??Infinity,time:due.time,id:o.id,item:title(due),count:due.count,...(rest.length>1&&{lines:rest.map(l=>({item:l.item,count:l.count}))}),recipe:quantities,
        text:at+' → '+due.time+' 전달  '+o.id+'  '+rest.map(l=>l.item+' × '+l.count).join(', ')+(quantities?'':'  재료표 확인 필요')});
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
  // 화면은 글 대신 이 칸으로 표를 세운다. state는 short(모자람), ok(충분), check(재고나 단위를 봐야 함)
  for(const [name,units] of needs){
    const inventory=stock.get(name)||[],row=inventory[0];
    const hold=(need,left)=>{prep.push(name+(need?'  필요 '+need:'')+' / '+left+', 확인 필요');stockRows.push({name,need,state:'check',left});};
    if(units.size!==1){hold('','원가표의 단위가 서로 다름');continue;}
    const [[small,{q,...asked}]]=units,[kept,times]=measure(row?.단위),amount=inventory.length===1?quantity(row.현재고):null;
    // 재료표와 재고표가 같은 단위면 그 단위로, 다르거나 그 단위로는 0이 되는 끝수가 있으면 작은 단위로 말한다
    const same=amount===null||kept!==small||times===asked.times,by=same?asked.times:1n,u=same?asked.unit:small,say=n=>n%by?unit(n)+small:unit(n/by)+u;
    if(amount===null){hold(say(q),inventory.length>1?'재고가 두 번 적혀 있음':String(row?.현재고??'').trim()?'재고를 숫자로 읽지 못함':'재고를 적지 않음');continue;}
    if(kept!==small){hold(say(q),kept?'재고는 '+String(row.단위).trim()+' 단위로 적혀 있음':'재고의 단위를 적지 않음');continue;}
    // 받았지만 재고표에 아직 적지 않은 재료는 가진 것으로, 오는 중인 재료는 따로 말한다
    const bought=require('./solio-daily-fulfillment.cjs').supplies(data,name,small,amount*times,amount);
    if(!bought){hold(say(q),'받은 재료를 재고표에 적었는지 모름');continue;}
    const n=amount*times+bought.received,on=n<q&&bought.incoming?', '+say(bought.incoming)+' 오는 중':'';
    stockRows.push({name,need:say(q),state:n<q?'short':'ok',left:(n<q?say(q-n)+' 모자람':'쓰고 '+say(n-q)+' 남음')+on});
    prep.push(name+'  필요 '+say(q)+' / '+(n<q?'부족 '+say(q-n):'충분, 사용 후 '+say(n-q))+on);
  }
  const day0=n=>new Date(n*60000).toISOString();
  return {prep:{day,jobs:jobs.map(({start,text:_,...job})=>({...job,start:Number.isFinite(start)?{day:day0(start).slice(0,10),time:day0(start).slice(11,16)}:null})),needs:stockRows,incomplete},
    tomorrow:day+'\n'+(prep.join('\n')||'내일 전달할 확정 주문이 없습니다.'),
    profit:(rows.join('\n\n')||'확정 주문이 없습니다.')+'\n\n현재 원가표 기준이며 실제 입금과 다를 수 있습니다. 작업비 시트에는 건번호, 작업분, 수정분, 시간당비용, 기타비용을 적으세요.'};
}
module.exports={production,recipes,schemas,guide,quantity,measure,unit};
