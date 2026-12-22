export function mount({model,el,row,group,p,pre,title,button,field,main,money,save,refresh}){
  const f=model.daily.finance;
  const grid=(...items)=>group('st-grid',...items),left=group(''),right=group('st-funds');
  function select(name,choices){
    const input=el('select');input.setAttribute('aria-label',name);
    for(const [v,label] of choices){const opt=el('option',label);opt.value=v;input.append(opt);}
    return input;
  }
  const commit=async v=>{await save(v);refresh(['balance','event','settle'].includes(v.op)?'funds':'');};
  const remove=(list,id)=>{
    const holder=group('');
    holder.append(button('삭제',()=>holder.replaceChildren(button('기록 삭제 확인',()=>commit({op:'remove',list,id,approved:true})),
      button('유지',refresh))));
    return holder;
  };
  const order=select('비교할 주문',[['','금액 직접 입력'],...f.rows.map(o=>[o.id,o.item+'  '+o.id])]);
  const [base,amount]=field('기존 주문 총액 (원)','number'),[cnt,count]=field('수량','number',1),
    [total,cost]=field('총비용 (원)','number'),[next,price]=field('바꿔 볼 개당 가격 (원)','number'),
    [goal,margin]=field('목표 이익률 (%)','number',20);
  const output=pre(''),hint=p('');
  order.onchange=()=>{
    const o=f.rows.find(x=>x.id===order.value);
    amount.value=o?.amount??'';count.value=o?.count??1;cost.value=o?.cost??'';
    price.value=o?Math.round(o.amount/o.count):'';
    hint.textContent=o?.breakdown||'재료, 작업과 수정 시간, 기타 비용을 합산한 값을 입력하세요.';
    output.textContent='';
  };
  order.onchange();
  for(const x of [amount,count,cost,price,margin])x.oninput=()=>{output.textContent='';};
  left.append(title('가격 바꿔 보기'),p('등록한 원가와 작업비를 사용합니다. 견적과 단가표는 바뀌지 않습니다.'),order,hint,
    grid(base,cnt,total,next,goal),button('예상 이익 비교',async()=>{
      if([amount,count,cost,price,margin].some(x=>!x.value))throw Error('비어 있는 금액과 수량을 확인하세요.');
      if(!Number.isSafeInteger(+amount.value)||+amount.value<0||+amount.value>1e12)
        throw Error('기존 주문 총액은 0원부터 1조 원까지 원 단위로 입력하세요.');
      const a=await save({op:'scenario',price:+price.value,count:+count.value,cost:+cost.value,margin:+margin.value});
      output.textContent='기존 이익 '+money(+amount.value-Number(cost.value))+' → 변경 후 '+money(a.profit)+
        '\n목표 이익률을 위한 최소 단가 '+money(a.recommended)+' / 같은 수량과 비용 기준';
    },true),output);
  const [dateBox,date]=field('잔고 기준일','date',f.base?.date||f.today),
    [balanceBox,balance]=field('기준일 시작 잔고 (원)','number',f.base?.balance);
  right.append(title('예상 현금흐름'));
  const edit=el('details');
  edit.open=!f.base;
  edit.append(el('summary',f.base?'기준 잔고 변경':'기준 잔고 설정'),
    p('기준일 시작 잔고에 입금, 환불, 잔금과 직접 등록한 일정을 반영합니다. 지난 일정 중 미확인 수입은 빼고 지출은 계속 반영합니다.'),
    grid(dateBox,balanceBox),button('기준 잔고 저장',()=>commit({op:'balance',date:date.value,balance:balance.valueAsNumber})));
  if(f.base)right.append(p(f.base.date+' 시작 잔고'),el('div',money(f.base.balance),'st-amount'));
  right.append(edit);
  if(f.base){
    const [whenBox,when]=field('예정일','date',f.today),[whatBox,what]=field('내역'),[sumBox,sum]=field('예정 금액 (원)','number');
    const kind=select('수입 또는 지출',[['지출','지출'],['수입','수입']]);
    if(f.flow.length){
      const values=[f.base,...f.flow.slice(0,6)];
      const scale=46/Math.max(1,...values.map(x=>Math.abs(x.balance)));
      const chart=group('st-flowplot'),ticks=group('st-ticks');
      chart.setAttribute('aria-hidden','true');
      values.forEach((x,i)=>{
        const bar=el('i'),height=Math.abs(x.balance)*scale;
        bar.style.height=height+'px';bar.style.top=(x.balance<0?1:-1)*height/2+'px';
        bar.dataset.low=String(x.balance<0);bar.title=x.date+' '+money(x.balance);
        const show=values.length<=3&&values.every(v=>Math.abs(v.balance)<1000000);
        chart.append(bar);ticks.append(el('small',(i?x.date.slice(5).replace('-','/'): '시작')+(show?'\n'+money(x.balance):'')));
      });
      right.append(el('h3','시작 잔고와 날짜별 마감 잔액'),chart,ticks);
    }
    for(const x of f.flow){
      const day=group('st-cash',group('',el('span',x.date),el('strong','잔액 '+money(x.balance))));
      day.dataset.low=String(x.balance<0);
      const entries=el('details');
      entries.append(el('summary','입출금 '+x.items.length+'건  /  '+money(x.delta)));
      for(const item of x.items)entries.append(p(item));
      day.append(entries);right.append(day);
    }
    if(f.omitted.length)right.append(p('금액이나 수금일 미확인, 수금일이 지나 제외된 주문  '+
      f.omitted.map(id=>(f.rows.find(o=>o.id===id)?.item||'')+' '+id).join(', ')));
    right.append(el('section'),el('h3','수입과 지출 일정'),p('주문 잔금은 자동으로 반영됩니다.'),grid(whenBox,whatBox,sumBox,kind),button('일정 추가',()=>commit({op:'event',title:what.value.trim(),kind:kind.value,
      date:when.value,amount:sum.valueAsNumber})));
    if(f.events.length)right.append(el('section'),el('h3','직접 등록한 내역'));
    for(const e of f.events){
      const old=e.date<f.base.date,late=e.date<f.today;
      const status=old?'기준일 이전':e.actual?'처리 확인':!late?'예정':e.kind==='수입'?'미확인 수입 제외':'미확인 지출 반영';
      const line=row(p(e.date+' '+e.title+' '+e.kind+' '+money(e.amount)+' / '+status),remove('events',e.id));
      if(!old&&!e.actual&&e.date<=f.today){
        const confirm=group('');
        confirm.append(button('해당 날짜에 처리 확인',()=>confirm.replaceChildren(
          button('처리 완료 저장',()=>commit({op:'settle',id:e.id,approved:true})),button('유지',refresh))));
        line.append(confirm);
      }
      right.append(line);
    }
    if(f.oldCount){
      const warn=group('');
      right.append(button('기준일 이전 입금 내역 정리',()=>warn.replaceChildren(
        p(f.base.date+' 이전 현금흐름 입금 내역 '+f.oldCount+'건을 영구 삭제하면 기준일을 이전으로 돌릴 수 없습니다. 주문의 입금 합계는 유지됩니다.'),
        button('이전 입금 내역 삭제',()=>commit({op:'clearOld',date:f.base.date,approved:true})),button('유지',refresh))),warn);
    }
  }
  const items=[...new Set(f.rows.filter(o=>o.done).map(o=>o.item))];
  left.append(el('section'),title('사업 실험 비교'),p('전달 완료일 기준으로 같은 길이의 두 기간을 비교합니다. 가격, 할인 또는 홍보에서 바꾼 점을 적어 주세요. 두 기간의 차이에는 다른 요인도 영향을 줄 수 있습니다.'));
  if(items.length){
    const [nameBox,name]=field('실험 이름'),item=select('비교할 품목',items.map(x=>[x,x]));
    const dates=['변경 전 시작','변경 전 종료','변경 후 시작','변경 후 종료'].map(label=>field(label,'date'));
    left.append(nameBox,item,grid(...dates.map(d=>d[0])),button('두 기간 비교해 저장',async()=>{
      const [a,b,c,d]=dates.map(x=>x[1].value);
      await commit({op:'trial',title:name.value.trim(),item:item.value,a,b,c,d});
    }));
  }else left.append(p('전달 완료한 주문부터 비교할 수 있습니다.'));
  const report=r=>r.count+'개 / 매출 '+money(r.sales)+' / 예상 이익 '+(r.profit==null?'비용 확인 필요':money(r.profit));
  for(const t of [...f.tests].reverse())left.append(el('section'),el('h3',t.title+'  '+t.item),p('저장일 '+t.asOf+'의 비용 기준'),
    pre(t.a+' ~ '+t.b+'\n'+report(t.first)+'\n'+t.c+' ~ '+t.d+'\n'+report(t.second)),remove('tests',t.id));
  main.append(group('st-columns',left,right));
}
