const ok=Number.isSafeInteger;
const REF=/^[A-Za-z0-9-]{1,40}$/;
const add=list=>list.reduce((n,v)=>n+v,0);
const pieces=n=>n.toLocaleString('ko-KR')+'개';

// 빈칸은 null, 잘못 적은 값은 NaN으로 구분한다. 빈칸을 0으로 읽지 않는다.
function whole(input){
  if(input.value.trim()==='')return input.validity?.badInput?NaN:null;
  const n=Number(input.value);
  return ok(n)&&n>=0?n:NaN;
}
function number(ui,label,value='',max){
  const [box,input]=ui.field(label,'number',value);
  input.min=0;input.step=1;input.inputMode='numeric';
  if(max!=null)input.max=max;
  return [box,input];
}
function day(ui,label,value,max){
  const [box,input]=ui.field(label,'date',value);
  if(max)input.max=max;
  return [box,input];
}
function text(ui,label,limit,hint=''){
  const [box,input]=ui.field(label);
  input.maxLength=limit;input.placeholder=hint;
  return [box,input];
}
function fold(ui,name,extra=''){
  const box=ui.el('details','','fi-fold'),head=ui.el('summary',name);
  if(extra)head.append(ui.el('small',extra));
  box.append(head);
  return box;
}
function line(ui,{name,before,after,low}){
  const value=ui.el('span','','fi-value');
  if(before!=null)value.append(ui.el('span',before+' → '));
  value.append(ui.el('b',after));
  const box=ui.group('fi-line',ui.el('span',name),value);
  if(low)box.classList.add('fi-low');
  return box;
}
// 적은 값의 전후를 보여 주고, 값이 바뀌면 확인 표시를 지운다.
function review(ui,box,{read,check,extra,label}){
  const out=ui.group('fi-review');
  out.setAttribute('role','status');
  const [proof,tick]=ui.field(check,'checkbox');
  const [extraBox,extraTick]=ui.field(extra||'','checkbox');
  proof.classList.add('fi-check');extraBox.classList.add('fi-check');
  const draw=()=>{
    const now=read();
    tick.checked=extraTick.checked=false;
    tick.disabled=extraTick.disabled=!!now.problem;
    extraBox.hidden=!now.extra;
    out.replaceChildren(...(now.lines||[]).map(v=>line(ui,v)));
    if(now.problem)out.append(ui.el('p',now.problem,'fi-wait'));
  };
  box.addEventListener('input',e=>{if(e.target!==tick&&e.target!==extraTick)draw();});
  box.append(out,extraBox,proof,ui.button(label,async()=>{
    const now=read();
    if(now.problem)throw Error(now.problem);
    if(!tick.checked||now.extra&&!extraTick.checked)throw Error('변경 전후를 확인하고 체크하세요.');
    await ui.save(now.value);
    if(now.value.op==='closeRest'){
      const filter=ui.ledgerState.filter;
      if(filter!=='모든 주문'&&!(filter==='받을 잔금'&&!now.archived))
        ui.ledgerState.filter=now.archived?'보관함':'진행 중';
    }
    ui.refresh();
  },true));
  draw();
}

export function risk(ui,parent,r,refund){
  const {el,group,p,money}=ui;
  const box=fold(ui,'취소하면 남는 돈 미리보기');
  box.open=true;
  const known=v=>ok(v)?money(v):'미확인';
  const [spentBox,spent]=number(ui,'이미 쓴 비용 (원)');
  const [backBox,back]=number(ui,'그중 돌려받을 수 있는 비용 (원)');
  const out=group('fi-review');
  out.setAttribute('role','status');
  const draw=()=>{
    const wait=message=>out.replaceChildren(el('p',message,'fi-wait'));
    if(!ok(r.paid))return wait('받은 금액이 미확인이라 계산을 보류했습니다. 입금 기록을 먼저 확인하세요.');
    const used=whole(spent),saved=whole(back),given=r.paid===0?0:whole(refund);
    if([used,saved,given].some(Number.isNaN))return wait('금액은 0원 이상의 정수로 적으세요.');
    if(used==null||saved==null)return wait('두 비용을 모두 적으면 계산합니다. 없으면 0을 적으세요.');
    if(saved>used)return wait('돌려받을 비용이 이미 쓴 비용보다 큽니다.');
    if(given==null)return wait('실제로 환불할 금액을 적으면 계산합니다. 없으면 0을 적으세요.');
    if(given>r.paid)return wait('환불액이 받은 금액 '+money(r.paid)+'보다 큽니다.');
    const lost=used-saved,left=r.paid-given,result=left-lost;
    const total=el('div',result<0?'손실 '+money(-result):result?'이익 '+money(result):'손익 0원','fi-total');
    if(result<0)total.classList.add('fi-low');
    out.replaceChildren(total,
      line(ui,{name:'받은 금액에서 환불 후',before:money(r.paid),after:money(left)}),
      line(ui,{name:'돌려받지 못하는 비용',after:money(lost)}),
      line(ui,{name:'손익분기 정산액',after:money(lost)}),
      p('환불한 뒤에도 '+money(lost)+'이 남아야 손해가 없습니다. 참고용 계산이며 위약금이나 추가 청구로 반영하지 않습니다.'));
  };
  box.append(p(r.expense?'주문 원가에 적은 참고 금액: 재료비 '+known(r.expense.material)+', 기타비용 '+known(r.expense.extra)+'. 실제로 쓴 금액을 직접 적으세요.':
    '적어 둔 주문 원가가 없습니다. 실제로 쓴 금액을 확인해 적으세요.'),group('fi-grid',spentBox,backBox),out);
  spent.addEventListener('input',draw);
  back.addEventListener('input',draw);
  refund.addEventListener('input',draw);
  draw();
  parent.append(group('st-fill',box));
}

export function fulfillment(ui,parent,r){
  const goods=r.goods||[],parts=r.parts||[],returns=r.returns||[];
  if(!goods.length)return;
  const {el,group,p,money}=ui,today=ui.model.daily.ledger.today;
  const root=group('st-fill');
  const left=add(goods.map(g=>g.left)),sent=add(goods.map(g=>g.count-g.left));
  const open=!r.done&&!r.closed;

  root.append(group('fi-head',el('strong','전달 수량','fi-title'),
    el('b',r.closed?'남은 주문 종료':r.done||!left?'모두 전달':pieces(left)+' 남음')));
  for(const g of goods)root.append(line(ui,{name:g.item,
    before:pieces(g.count)+' 중 '+pieces(g.count-g.left)+' 전달',
    after:!g.left?'완료':pieces(g.left)+(r.closed?' 종료':' 남음')}));
  if(r.closed){
    const when=typeof r.closed==='string'?r.closed:r.closed.date;
    root.append(p((when?when+'에 ':'')+'남은 주문을 종료했습니다. 더 전달할 수량은 없습니다.'));
  }
  if(parts.length){
    const log=fold(ui,'날짜별 전달 기록',parts.length+'회');
    for(const part of parts)log.append(line(ui,{name:part.date,
      after:goods.map((g,i)=>part.qty[i]>0?g.item+' '+pieces(part.qty[i]):'').filter(Boolean).join(', ')}));
    root.append(log);
  }
  if(open&&r.amending)root.append(p('변경안을 먼저 처리하면 전달 수량을 기록할 수 있습니다.'));
  if(open&&!r.amending&&left>1)root.append(partForm());
  if(open&&!r.amending&&left>0&&sent>0)root.append(closeForm());
  if(returns.length){
    const log=fold(ui,'부분 환불 기록',returns.length+'건, '+money(add(returns.map(v=>v.amount))));
    for(const v of returns)log.append(line(ui,{name:v.date+'  '+v.item+' '+pieces(v.qty),after:money(v.amount)}),
      p([v.reason,'환불 번호 '+v.ref].filter(Boolean).join('  /  ')));
    root.append(log);
  }
  if(r.paid>0&&sent>0){
    const form=refundForm();
    if(form)root.append(form);
  }
  parent.append(root);

  function partForm(){
    const box=fold(ui,'일부만 전달한 수량 기록');
    const inputs=goods.map(g=>g.left?number(ui,g.item+' (남은 '+pieces(g.left)+')',0,g.left):null);
    const [dateBox,date]=day(ui,'실제 전달일',today,today);
    const [nextBox,next]=day(ui,'다음 약속일',r.date);
    const [timeBox,time]=ui.field('다음 약속 시각','time',r.time);
    box.append(p('남은 수량을 모두 전달했다면 ‘납품 완료’로 기록하세요.'),
      group('fi-grid',...inputs.filter(Boolean).map(v=>v[0])),group('fi-grid',dateBox,nextBox,timeBox));
    review(ui,box,{label:'일부 전달 저장',check:'실제 전달한 수량과 다음 약속을 확인했습니다.',read(){
      const qty=inputs.map(v=>v?whole(v[1]):0);
      if(!qty.every(ok))return {problem:'이번에 전달한 수량을 정수로 적으세요. 없으면 0을 적으세요.'};
      const over=goods.find((g,i)=>qty[i]>g.left);
      if(over)return {problem:over.item+' 남은 수량은 '+pieces(over.left)+'입니다. 그 안에서 적으세요.'};
      const total=add(qty);
      if(!total)return {problem:'이번에 전달한 수량을 한 품목 이상 적으세요.'};
      const lines=goods.flatMap((g,i)=>qty[i]?[{name:g.item+' 남은 수량',before:pieces(g.left),after:pieces(g.left-qty[i])}]:[]);
      if(total===left)return {lines,problem:'남은 수량을 모두 적었습니다. 이 기록 대신 ‘납품 완료’를 사용하세요.'};
      if(!date.value||date.value>today)return {lines,problem:'실제 전달일을 오늘까지의 날짜로 적으세요.'};
      if(!next.value||!time.value)return {lines,problem:'남은 수량을 전달할 날짜와 시각을 적으세요.'};
      if(next.value<date.value)return {lines,problem:'다음 약속일이 실제 전달일보다 빠릅니다.'};
      lines.push({name:'다음 약속',before:r.date+' '+r.time,after:next.value+' '+time.value});
      return {lines,value:{op:'part',id:r.id,version:r.version,date:date.value,qty,nextDate:next.value,nextTime:time.value,approved:true}};
    }});
    return box;
  }

  function closeForm(){
    const box=fold(ui,'남은 주문을 전달하지 않고 끝내기');
    if(!ok(r.paid)){
      box.append(p('받은 금액이 미확인입니다. 입금 기록을 먼저 확인하세요.'));
      return box;
    }
    const [amountBox,amount]=number(ui,'합의한 최종 총액 (원)','',r.amount);
    const [refundBox,refund]=number(ui,'실제로 돌려준 금액 (원)','',r.paid);
    const [whyBox,why]=text(ui,'종료 사유',80);
    box.append(p('남은 '+pieces(left)+'를 전달하지 않기로 고객과 합의했을 때만 기록하세요. 종료일은 오늘('+today+')이며 돈은 자동으로 보내지 않습니다.'));
    if(returns.length)box.append(p('최종 총액은 이미 부분 환불한 금액을 뺀 값으로 적으세요.'));
    box.append(group('fi-grid',amountBox,refundBox),whyBox);
    review(ui,box,{label:'남은 주문 종료',check:'고객과 합의한 금액과 실제 입금, 반환 내역을 대조했습니다.',read(){
      const final=whole(amount),given=whole(refund);
      if(!ok(final))return {problem:'합의한 최종 총액을 적으세요.'};
      if(final>r.amount)return {problem:'최종 총액은 현재 주문 금액 '+money(r.amount)+'을 넘을 수 없습니다.'};
      const due=Math.max(0,r.paid-final),lines=[
        {name:'주문 총액',before:money(r.amount),after:money(final)},
        {name:'전달하지 않을 수량',after:pieces(left)},
        {name:'돌려줄 금액',after:money(due)}];
      if(!ok(given))return {lines,problem:'실제로 돌려준 금액을 적으세요. 없으면 0을 적으세요.'};
      if(given!==due)return {lines,problem:due?'받은 금액이 합의 금액보다 '+money(due)+' 많습니다. 이 금액을 돌려준 뒤 그대로 적으세요.':'돌려줄 초과 입금이 없습니다. 0을 적으세요.'};
      lines.push({name:'실제 받은 금액',before:money(r.paid),after:money(r.paid-given)},
        {name:'종료 후 받을 잔금',after:money(final-r.paid+given)});
      if(!why.value.trim())return {lines,problem:'종료 사유를 적으세요.'};
      return {lines,archived:final===r.paid-given,value:{op:'closeRest',id:r.id,version:r.version,amount:final,refund:given,reason:why.value.trim(),approved:true}};
    }});
    return box;
  }

  function refundForm(){
    const limits=new Map();
    for(const g of goods)if(g.count>g.left)limits.set(g.item,(limits.get(g.item)||0)+g.count-g.left);
    for(const v of returns)if(limits.has(v.item))limits.set(v.item,limits.get(v.item)-v.qty);
    const choices=[...limits].filter(([,n])=>n>0);
    if(!choices.length)return null;
    const box=fold(ui,'전달한 상품 부분 환불 기록');
    const pickBox=el('label','환불한 상품'),pick=el('select');
    for(const [item,n] of choices){
      const option=el('option',item+' (최대 '+pieces(n)+')');
      option.value=item;pick.append(option);
    }
    pickBox.append(pick);
    const [qtyBox,qty]=number(ui,'환불 수량');
    const [amountBox,amount]=number(ui,'실제 환불액 (원)','',Math.min(r.paid,r.amount));
    const [dateBox,date]=day(ui,'실제 환불일',today,today);
    const [refBox,ref]=text(ui,'환불 번호',40,'예: R-1223-01');
    const [whyBox,why]=text(ui,'환불 사유',80);
    box.append(p('직접 환불을 마친 뒤 기록하세요. 돈은 자동으로 보내지 않습니다. 환불 번호에는 이름, 전화번호, 계좌번호를 적지 마세요.'),
      pickBox,group('fi-grid',qtyBox,amountBox,dateBox,refBox),whyBox);
    review(ui,box,{label:'부분 환불 저장',check:'실제 환불 내역과 상품, 수량, 금액을 대조했습니다.',read(){
      const max=limits.get(pick.value),n=whole(qty),given=whole(amount),code=ref.value.trim();
      if(!ok(n)||n<1||n>max)return {problem:'환불 수량을 1개부터 '+pieces(max)+'까지 적으세요.'};
      const rate=ui.model.orders.find(o=>o.id===r.id)?.rate||0;
      const unit=goods.find(g=>g.item===pick.value).price;
      const ceiling=Math.min(r.paid,r.amount,Math.round(unit*n*(100+rate)/100));
      amount.max=String(ceiling);
      if(!ok(given)||given<1||given>ceiling)return {problem:'이 수량의 환불액은 1원부터 '+money(ceiling)+'까지입니다.'};
      const lines=[
        {name:'실제 받은 금액',before:money(r.paid),after:money(r.paid-given)},
        {name:'환불을 뺀 매출',before:money(r.amount),after:money(r.amount-given)}];
      if(ok(r.balance))lines.push({name:r.balance<0?'초과 입금':'받을 잔금',after:money(Math.abs(r.balance))+' 그대로'});
      if(!date.value||date.value>today)return {lines,problem:'실제 환불일을 오늘까지의 날짜로 적으세요.'};
      if(!REF.test(code))return {lines,problem:'환불 번호를 영문, 숫자, 하이픈으로 40자까지 적으세요.'};
      if(returns.some(v=>v.ref===code))return {lines,problem:'이미 기록한 환불 번호입니다. 부분 환불 기록을 확인하세요.'};
      if(!why.value.trim())return {lines,problem:'환불 사유를 적으세요.'};
      return {lines,value:{op:'refundPart',id:r.id,version:r.version,item:pick.value,qty:n,amount:given,date:date.value,reason:why.value.trim(),ref:code,approved:true}};
    }});
    return box;
  }
}

export function collect(ui,parent){
  const {el,group,p,money}=ui,{rows,today}=ui.model.daily.ledger;
  const byCode=new Map();
  for(const r of rows){
    const limit=r.paid==null?r.amount:r.balance;
    if(!r.code||!r.confirmed||r.state==='취소'||!ok(limit)||limit<=0)continue;
    if(!byCode.has(r.code))byCode.set(r.code,[]);
    byCode.get(r.code).push({r,limit,unknown:r.paid==null});
  }
  const codes=[...byCode].filter(([,list])=>list.length>1).sort((a,b)=>a[0].localeCompare(b[0],'ko'));
  const box=fold(ui,'한 번에 받은 돈 나눠 기록',codes.length?'고객 '+codes.length+'명':'');
  parent.append(group('st-fill',box));
  if(!codes.length){
    box.append(p('같은 고객 코드에 받을 돈이 있거나 입금이 미확인인 주문이 두 건 이상 있으면 사용할 수 있습니다.'));
    return;
  }
  const pickBox=el('label','고객 코드'),pick=el('select');
  for(const [code,list] of codes){
    const option=el('option',code+' ('+list.length+'건)');
    option.value=code;pick.append(option);
  }
  pickBox.append(pick);
  const [amountBox,amount]=number(ui,'입금 합계 (원)');
  const [dateBox,date]=day(ui,'입금일',today,today);
  const [refBox,ref]=text(ui,'입금 번호',40,'예: D-1223-01');
  const list=group('fi-list');
  let entries=[];
  const fill=()=>{
    entries=[...byCode.get(pick.value)].sort((a,b)=>String(a.r.date).localeCompare(String(b.r.date))).map(v=>{
      const [,input]=number(ui,'',0,v.limit),after=el('span','','fi-after'),label=el('label','','fi-alloc');
      const info=el('span','','fi-info');
      info.append(el('b',v.r.item||'품목 확인 필요'),el('small',v.r.date+'  '+v.r.id),after);
      if(v.unknown)info.append(el('small','입금 미확인. 이전 입금이 없는지 확인하세요.','fi-low'));
      label.append(info,input);
      return {...v,input,after,label};
    });
    list.replaceChildren(...entries.map(v=>v.label));
  };
  // 고객을 바꾸면 배분을 새로 그린 뒤, 상위 입력 처리에서 합계와 확인 표시를 되돌린다.
  pick.addEventListener('input',fill);
  fill();
  box.append(p('통장에서 실제 입금을 확인한 뒤 주문별로 나누세요. 입금 번호에는 이름이나 계좌번호를 적지 마세요.'),
    pickBox,group('fi-grid',amountBox,dateBox,refBox),el('div','주문별 배분액 (원), 0은 제외','fi-label'),list);
  review(ui,box,{label:'나눈 입금 저장',check:'통장의 입금일, 합계와 주문별 배분을 대조했습니다.',
    extra:'입금 미확인 주문에 이전에 받은 돈이 없음을 확인했습니다.',read(){
      const total=whole(amount),values=entries.map(v=>whole(v.input)),code=ref.value.trim();
      entries.forEach((v,i)=>{
        const n=values[i],name=v.unknown?'주문 금액 ':'잔액 ';
        v.after.textContent=name+money(v.limit)+(ok(n)&&n>0&&n<=v.limit?' → '+money(v.limit-n):'');
      });
      if(!values.every(ok))return {problem:'배분액을 정수로 적으세요. 제외할 주문은 0을 적으세요.'};
      const over=entries.find((v,i)=>values[i]>v.limit);
      if(over)return {problem:(over.r.item||over.r.id)+'에는 '+money(over.limit)+'까지 나눌 수 있습니다.'};
      const used=add(values),chosen=entries.flatMap((v,i)=>values[i]?[{...v,amount:values[i]}]:[]);
      const extra=chosen.some(v=>v.unknown);
      const lines=[{name:'배분 합계 ('+chosen.length+'건)',after:money(used)}];
      if(!ok(total)||total<1)return {lines,extra,problem:'실제 입금 합계를 1원 이상 적으세요.'};
      const gap=total-used;
      lines.push({name:gap<0?'입금보다 더 나눈 금액':'아직 나누지 않은 금액',after:money(Math.abs(gap)),low:gap!==0});
      if(gap)return {lines,extra,problem:'입금 합계와 배분 합계를 맞추세요.'};
      if(chosen.length<2)return {lines,extra,problem:'두 건 이상의 주문에 나누세요. 한 건이면 주문 상세의 ‘입금 추가’를 사용하세요.'};
      if(!date.value||date.value>today)return {lines,extra,problem:'입금일을 오늘까지의 날짜로 적으세요.'};
      if(!REF.test(code))return {lines,extra,problem:'입금 번호를 영문, 숫자, 하이픈으로 40자까지 적으세요.'};
      return {lines,extra,value:{op:'collect',code:pick.value,ref:code,amount:total,date:date.value,verifiedEmpty:extra,
        allocations:chosen.map(v=>({id:v.r.id,version:v.r.version,amount:v.amount})),approved:true}};
    }});
}

export function customerReview(ui,parent,c){
  const {el,group,money,p,pre,copy,button}=ui;
  const a=c.profitability;
  if(a?.total){
    const box=fold(ui,'고객별 수익성',a.total+'건');
    box.append(p('납품한 주문 중 시간과 실제 비용을 모두 입력한 '+(a.total-a.missing)+'건 기준입니다.'));
    if(a.minutes)box.append(pre('인건비 포함 순이익 '+money(a.profit)+'\n총 '+a.minutes+'분  /  시간당 수익 '+money(a.hourly)),
      p('시간당 수익은 상담, 작업, 수정과 이동 시간을 합치고 본인 인건비는 한 번만 고려했습니다.'));
    if(a.missing)box.append(p(a.missing+'건은 주문 원가와 시간을 추가로 기록하세요.'));
    parent.append(box);
  }
  const box=fold(ui,'거래처 월말 정산'),out=group('');
  const [wrap,input]=ui.field('정산 기준 월','month',ui.model.daily.ledger.today.slice(0,7));
  input.max=ui.model.daily.ledger.today.slice(0,7);
  input.oninput=()=>out.replaceChildren();
  box.append(wrap,button('이월 잔액 확인',async()=>{
    const {text,complete}=await ui.call('daily',{section:'ledger',input:{op:'monthEnd',code:c.code,month:input.value}});
    out.replaceChildren(pre(text),...(complete?[copy(text,'월말 정산 복사')]:[]));
  }),out);
  parent.append(box);
}
export function backups(ui,parent){
  const {model,p,button,el,group,refresh}=ui;
  const use=model.daily.ledger.usage;
  if(!use)return;
  const pc=n=>Math.ceil(n*100)+'%';
  const box=fold(ui,'장부 백업과 복원',pc(use.bytes/use.limit)+' 사용');
  if(use.near)parent.append(p('장부 공간을 80% 이상 썼습니다. 백업을 확인하고 보관함을 정리하세요.'));
  box.append(p('주문과 업무 '+Math.ceil(use.bytes/1024)+' / 220KB, 이 가게 압축 전 '+pc(use.raw/use.rawLimit)+' / 3MB'),
    p('이 PC에 가게별로 변경 직전 사본 5개, 직접 저장한 사본 2개, 복원 직전 사본 2개를 따로 보관합니다. PC 분실이나 디스크 고장에는 대비할 수 없습니다.'));
  const list=group(''),load=async()=>{
    const {snapshots}=await ui.save({op:'backups'});
    list.replaceChildren();
    if(!snapshots.length)list.append(p('첫 주문을 기록한 뒤 직접 백업하거나 다음 변경을 저장하면 사본이 생깁니다.'));
    for(const s of snapshots){
      const entry=fold(ui,new Date(s.date).toLocaleString('ko-KR'),s.count+'건');
      const [wrap,confirm]=ui.field('이 가게의 주문과 운영 기록을 위 시점으로 되돌립니다.','checkbox');
      entry.append(p(s.why+'  /  복원 전 상태를 백업합니다. 이후 입력한 수금과 환불은 실제 거래와 다시 대조하세요. 대기 중인 변경안과 휴대폰 검토 기록은 지워지고 견적 링크는 다시 발급해야 합니다.'),wrap,
        button('이 사본으로 복원',async()=>{
          if(!confirm.checked)throw Error('백업 시각과 주문 수를 확인하세요.');
          await ui.save({op:'restore',approved:true,snapshot:s.id,digest:s.digest});
          Object.assign(ui.ledgerState,{key:'',query:'',filter:'모든 주문'});
          refresh();
        }));
      list.append(entry);
    }
  };
  box.append(ui.row(button('백업 내역 보기',load),button('지금 백업',async()=>{await ui.save({op:'backupNow'});await load();})),list);
  parent.append(group('st-fill',box));
}
export function purchasing(ui,parent){
  const {el,p,group,field,button}=ui,stock=ui.model.daily.growth.stock;
  const root=group('st-fill'),today=ui.model.daily.ledger.today;
  const send=async input=>{
    await ui.call('daily',{section:'ledger',input:{...input,approved:true}});
    ui.refresh();
  };
  const stage={ordered:'발주 완료',shipping:'배송 중',received:'입고 완료',posted:'재고 반영 완료',cancelled:'발주 취소'};
  root.append(el('h3','발주와 입고'),p('발주량은 다음 구매 추천에서 제외하고, 도착할 때까지 보유 재고에 넣지 않습니다.'));
  for(const x of stock?.coverage||[])root.append(p(x));
  for(const s of stock?.suggestions||[]){
    const form=fold(ui,s.item+' 발주 기록',s.qty+s.unit);
    const [a,qty]=field('발주 수량 ('+s.unit+')','number',s.qty),[b,ref]=text(ui,'발주 번호',40,'예: PO-01');
    qty.step='0.001';qty.min='0.001';
    const [d,eta]=day(ui,'입고 예정일',today),[c,check]=field('거래처에 실제로 주문했습니다.','checkbox');
    form.oninput=e=>{if(e.target!==check)check.checked=false;};
    form.append(a,b,d,c,button('발주 저장',()=>{
      if(!check.checked)throw Error('실제 발주를 확인하세요.');
      return send({op:'buy',item:s.item,unit:s.unit,ref:ref.value.trim(),qty:qty.value,eta:eta.value});
    }));
    root.append(form);
  }
  for(const x of [...(stock?.purchases||[])].reverse()){
    const form=fold(ui,x.item+' '+x.qty+x.unit,stage[x.state]);
    form.append(p(x.ref+'  /  '+x.date+' 발주  /  '+x.eta+' 입고 예정'+(x.received?'  /  '+x.received+' 입고':'')));
    const mark=(op,caption,action,other={})=>{
      const [wrap,check]=field(caption,'checkbox');
      form.append(wrap,button(action,()=>{
        if(!check.checked)throw Error('거래처와 재고표의 상태를 확인하세요.');
        return send({op,ref:x.ref,...other});
      }));
    };
    if(x.state==='ordered')mark('ship','거래처가 발송했습니다.','배송 중으로 변경');
    if(['ordered','shipping'].includes(x.state)){
      mark('receive','전량 받았고 재고표에는 아직 없습니다.','입고 수량 더하기',{posted:false});
      mark('receive','전량 입고되어 재고표에 이미 반영됐습니다.','입고 기록만 저장',{posted:true});
      mark('voidBuy','실제로 주문을 취소했습니다.','발주 취소 기록');
    }else if(x.state==='received')mark('reconcile','재고표에 입고분을 반영했습니다.','재고표 기준으로 전환');
    root.append(form);
  }
  parent.append(root);
}
