import {risk,fulfillment,collect,backups,customerReview} from './solio-daily-fulfillment.mjs';
const nextByState={
  '회신 대기':'보낸 견적과 회신을 확인하세요.',
  '예약 확정':'받은 금액과 전달 일정을 확인하세요.',
  '수정 요청':'수정할 조건을 확인하고 새 견적을 발급하세요.',
};
export function mount(ui){
  const {main,model,el,row,group,field,p,pre,title,button,money,copy,save,refresh,goOrder,goMail}=ui;
  const {rows,external,customers,today}=model.daily.ledger;
  const all=[...rows,...external];
  const pending=all.filter(r=>r.pending);
  const unpaid=all.filter(r=>r.balance>0);
  function sum(list,key){
    const known=list.filter(r=>Number.isSafeInteger(r[key]));
    return money(known.reduce((n,r)=>n+r[key],0))+(known.length<list.length?' 외 금액 미확인 '+(list.length-known.length)+'건':'');
  }
  const head=el('h2','주문 관리');
  const [query,search]=field('주문 검색','search');
  search.placeholder='고객 코드, 품목, 번호';
  const filters=el('select');filters.setAttribute('aria-label','주문 상태');
  const filterSet={'진행 중':r=>!r.archived,'보관함':r=>r.archived,'모든 주문':()=>true,'답이 없는 견적':r=>r.pending,'받을 잔금':r=>r.balance>0,
    '입금 확인 필요':r=>r.confirmed&&r.balance===null,'오늘 전달':r=>r.date===today&&r.confirmed&&!r.delivered,
    '수정 요청':r=>r.state==='수정 요청','취소':r=>r.state==='취소'};
  for(const name of Object.keys(filterSet))filters.append(el('option',name));
  const list=group(''),master=group('st-master'),detail=group('st-order'),layout=group('st-columns st-register',master,detail);
  const state=ui.ledgerState;
  search.value=state.query||'';
  if(state.filter&&Object.hasOwn(filterSet,state.filter))filters.value=state.filter;
  function draw(){
    state.query=search.value;state.filter=filters.value;
    const q=search.value.trim().toLowerCase();
    const matches=all.filter(r=>filterSet[filters.value](r)&&[r.id,r.item,r.code,r.source].some(s=>s&&s.toLowerCase().includes(q)))
      .sort((a,b)=>Number(!!b.pending)-Number(!!a.pending)||String(a.date).localeCompare(String(b.date)));
    list.replaceChildren(el('h3',matches.length+'건'));
    detail.replaceChildren();
    if(!matches.length){list.append(p('조건에 맞는 주문이 없습니다.'));return;}
    function select(r,btn){
      for(const child of list.querySelectorAll('button'))child.setAttribute('aria-pressed',String(child===btn));
      state.key=key(r);
      show(r);
    }
    const key=r=>[r.source,r.id,r.version].join('/');
    let chosen;
    for(const r of matches){
      const line=[r.pending?'연락 검토':r.done?'납품 완료':r.state,r.item,r.code].filter(Boolean).join('  ');
      const btn=button(line,()=>{select(r,btn);if(main.clientWidth<740)detail.scrollIntoView({block:'start'});});
      btn.classList.add('st-entry');
      btn.append(el('small',[r.source,r.done||r.date,r.done?'':r.time,r.amount==null?'금액 확인 필요':money(r.amount)].filter(Boolean).join('  ')));
      list.append(btn);
      if(!chosen||key(r)===state.key)chosen=[r,btn];
    }
    select(...chosen);
  }
  function show(r){
    detail.replaceChildren(el('h3',r.item||'품목 확인 필요'),p(r.source),
      pre([r.done?'예약 일시':r.state,r.date,r.time,r.amount==null?'금액 확인 필요':money(r.amount)].filter(Boolean).join('   ')));
    const identity=el('details');identity.append(el('summary','주문 번호 확인'),pre(r.id));
    if(r.balance!=null)detail.append(el('div',(r.balance<0?'초과 입금 ':'잔금 ')+money(Math.abs(r.balance)),'st-amount'));
    if(r.due)detail.append(p(r.due+' 수금 예정'));
    if(!r.version){
      detail.append(identity);
      detail.append(p(r.blocked?'원래 자료와 예약을 다시 대조하세요.':r.action?'견적 비서에서 원문과 입금을 대조한 뒤 처리하세요.':'가져온 예약은 첫 설정에서 관리합니다.'));
      if(r.action)detail.append(button('원래 업무 열기',()=>goMail(r.action),true));
      return;
    }
    const update=async(op,extra={})=>{
      await save({op,id:r.id,version:r.version,...extra});
      if(['진행 중','보관함'].includes(state.filter)&&['cancel','correct','deliver','deposit'].includes(op)){
        const paid=op==='deposit'?(r.paid||0)+extra.amount:extra.paid??r.paid;
        const archived=op==='cancel'||(r.delivered||op==='deliver')&&paid===r.amount;
        state.filter=archived?'보관함':'진행 중';
      }
      refresh();
    };
    if(nextByState[r.state])detail.append(p(nextByState[r.state]));
    detail.append(row(button('견적과 고객 회신 열기',()=>goOrder(r.id)),identity));
    for(const entry of [...(r.changes||[])].reverse()){
      const describe=o=>o.version+'판  '+(o.lines||[o]).map(l=>l.item+' × '+l.count).join(', ')+'  '+money(o.amount)+'  '+o.date+' '+o.time;
      detail.append(pre(new Date(entry.at).toLocaleDateString('ko-KR')+' 변경\n'+describe(entry.before)+'\n→ '+describe(entry.after)));
    }
    if(r.refunded!=null)detail.append(p('받은 금액 '+money(r.paid)+' / 실제 환불 '+money(r.refunded)));
    if(r.state==='취소'){detail.append(p('이 주문은 취소되었습니다. 이전 회신은 사용할 수 없습니다.'));return;}
    const editInfo=el('details');
    editInfo.append(el('summary',r.confirmed?'홍보 경로와 주문 원가':'홍보 경로 기록'));
    if(state.reopen===r.id){editInfo.open=true;delete state.reopen;}
    const grow=async data=>{
      await ui.grow({id:r.id,version:r.version,...data});
      state.reopen=r.id;refresh();
    };
    const [source,origin]=field('고객이 알게 된 경로', 'text',r.channel);
    origin.placeholder='예: 소개, 인스타그램';
    editInfo.append(source,button('홍보 경로 저장',()=>grow({op:'tag',channel:origin.value})));
    if(r.confirmed){
      const inputs={},fields=group('st-grid');
      for(const [k,label] of Object.entries({material:'재료비 (원)',minutes:'작업 시간 (분)',revision:'수정 시간 (분)',consult:'상담 시간 (분)',travel:'이동 시간 (분)',hour:'시간당 비용 (원)',extra:'기타비용 (원)'})){
        const [box,n]=field(label,'number',r.expense?.[k]??(['consult','travel'].includes(k)?0:''));inputs[k]=n;fields.append(box);
      }
      editInfo.append(p('주문 전체 비용입니다. 해당 없는 항목은 0을 적으세요. 가격과 자금, 경영 점검에서 원가표보다 우선합니다.'),fields,
        button('주문 원가 저장',()=>grow({op:'cost',...Object.fromEntries(Object.entries(inputs).map(([k,n])=>[k,n.valueAsNumber]))})));
      if(r.expense)editInfo.append(p('합계 '+money(r.expense.total)),button('원가표 다시 사용',()=>grow({op:'cost',clear:true})));
    }
    detail.append(editInfo);
    if(r.hourly!=null)detail.append(pre('시간당 수익  '+money(r.hourly)+'\n재료비와 기타비용을 뺀 금액을 상담, 작업, 수정, 이동 시간으로 나눴습니다.'));
    if(r.confirmed)fulfillment(ui,detail,r);
    const ask=input=>ui.call('daily',{section:'growth',input});
    if(r.confirmed&&!r.delivered){
      const slip=el('details'),result=group('');
      const [label,minutes]=field('예상 지연 (분)','number',30);
      minutes.oninput=()=>result.replaceChildren();
      slip.append(el('summary','납기 지연과 다음 예약 확인'),label,button('지연 영향 보기',async()=>{
        result.replaceChildren();
        const {lines,options,draft}=await ask({op:'delay',id:r.id,version:r.version,minutes:minutes.valueAsNumber});
        result.append(pre(lines.join('\n')),p(options.length?'영업시간과 준비 시간 기준 후보입니다. 실제 작업 순서를 확인하세요.':'대체 시각을 찾지 못했습니다. 가게 기준과 예약표를 확인하세요.'),
          pre(draft),copy(draft,'지연 안내 복사'),p('기존 예약은 유지됩니다. 고객과 협의한 후 변경 견적을 만드세요.'));
      }),result);
      detail.append(slip);
    }
    if(r.confirmed&&!r.delivered){
      if(r.amending)detail.append(p('수정 요청을 기록하거나 납품 또는 취소하려면 먼저 ‘견적과 고객 회신 열기’에서 변경안을 처리하세요.'));
      else{
        const w=r.rework;
        const panel=el('details');
        panel.append(el('summary','수정 요청과 추가 비용'+(w?'  /  누적 '+w.used+'회':'')));
        if(state.work===r.id){panel.open=true;delete state.work;}
        const store=async input=>{
          await ui.grow({op:'revision',id:r.id,version:r.version,...input});
          state.work=r.id;refresh();
        };
        if(!r.billed){
          const [a,free]=field('포함된 수정 횟수','number',w?.free??1);
          const [b,price]=field('초과 1회당 비용 (원)','number',w?.price);
          panel.append(group('st-grid',a,b),button('수정 기준 저장',()=>store({free:free.valueAsNumber,price:price.valueAsNumber})));
        }
        if(w){
          const review=group('');
          const add=button('수정 요청 1회 기록',()=>{
            review.replaceChildren(p('누적 '+w.used+'회 → '+(w.used+1)+'회  /  이번 추가 비용 '+money(w.used>=w.free?w.price:0)),
              button('수정 횟수 확인',()=>store({add:true,used:w.used}),true),button('기록 안 함',()=>review.replaceChildren()));
          });
          panel.append(p('무료 '+w.free+'회  /  초과 회당 '+money(w.price)+'  /  견적 반영 '+r.billed+'회'),add,review);
          const minimum=r.billed?w.free+r.billed:0;
          if(w.used>minimum){
            const correction=el('details'),[a,n]=field('바로잡을 누적 횟수','number',w.used-1);
            n.min=minimum;n.max=w.used-1;
            const [b,why]=field('수정 횟수 정정 사유');
            const [proof,tick]=field('승인 전 횟수와 추가 비용을 확인했습니다.','checkbox');
            const diff=p('');
            const show=()=>{
              tick.checked=false;
              diff.textContent=n.valueAsNumber>=minimum&&n.valueAsNumber<w.used&&Number.isInteger(n.valueAsNumber)?
                '정정 후 추가 견적 '+money(Math.max(0,n.valueAsNumber-w.free-r.billed)*w.price):'정정할 수 있는 범위는 '+minimum+'~'+(w.used-1)+'회입니다.';
            };
            show();n.oninput=why.oninput=show;
            correction.append(el('summary','수정 횟수 정정'),a,b,diff,proof,button('횟수 정정 저장',()=>{
              if(!tick.checked)throw Error('횟수와 금액을 확인하세요.');
              return store({correct:true,used:w.used,count:n.valueAsNumber,reason:why.value,approved:true});
            }));
            panel.append(correction);
          }
          if(r.billed)panel.append(p('고객이 승인한 추가 비용은 그대로 유지합니다.'));
          for(const c of w.corrections||[])panel.append(p(c.date+'  '+c.before+'회 → '+c.after+'회  '+c.reason));
          const count=w.used-w.free-r.billed;
          if(count>0){
            if(r.parts?.length||r.returns?.length)panel.append(p('일부 전달하거나 환불한 주문은 견적을 바꿀 수 없습니다. 추가 비용은 고객과 합의한 뒤 별도 견적으로 기록하세요.'));
            else panel.append(button(money(count*w.price)+' 추가 견적 준비',()=>ui.amend(r.id),true));
          }
        }
        detail.append(panel);
      }
    }
    if(r.state==='회신 대기'){
      if(r.mail)detail.append(p('발신 메일 확인  '+new Date(r.sentAt).toLocaleString('ko-KR')));
      if(r.answered)detail.append(p('같은 건의 수신 메일이 있습니다. 원문을 확인하세요.'));
      else if(!r.sentAt)detail.append(button('견적 전달 기록',()=>update('sent',{approved:true})));
      else if(r.pending){
        const [box,agree]=field('다른 경로의 회신과 연락 동의를 확인했습니다.','checkbox');
        const draft=group('');
        agree.onchange=()=>draft.replaceChildren(...(agree.checked?[pre(r.draft),row(copy(r.draft,'답장 복사'),button('연락 완료',()=>update('follow',{result:'done',approved:true})))]:[]));
        detail.append(box,draft,button('이번 연락 제외',()=>update('follow',{result:'skip',approved:true})));
      }else detail.append(p(r.follow==='done'?'연락 완료':r.follow?'연락 제외':'전달 기록이 있습니다. 이틀 뒤에도 미회신이면 알려드립니다.'));
    }
    if(r.confirmed){
      detail.append(el('h3',r.delivered?'납품 완료  '+r.done:'납품과 입금'),
        p('지금까지 받은 금액  '+(r.paid==null?'미확인':money(r.paid))));
      const plan=el('details');
      plan.append(el('summary','분할 수금 일정'+(r.payments?.length?'  /  3회':'')));
      const form=['계약금','중도금','잔금'].map((label,i)=>{
        const step=r.payments?.[i];
        const [a,rate]=field(label+' (%)','number',step?.rate??[30,30,40][i]);
        const [b,date]=field(label+' 예정일','date',step?.date);
        plan.append(group('st-grid',a,b));
        if(step)detail.append(p(step.date+'  '+label+' '+money(step.amount)+'  /  '+(step.left==null?'수금 확인 필요':step.left?'남은 금액 '+money(step.left):'완납')));
        return ()=>({rate:rate.valueAsNumber,date:date.value});
      });
      plan.append(p('회차별 날짜로 기존 잔금 예정일을 대체합니다. 받은 돈은 첫 회차부터 반영됩니다.'),
        button('수금 일정 저장',()=>update('plan',{approved:true,plan:form.map(read=>read())})));
      if(r.payments?.length)plan.append(button('분할 일정 해제',()=>update('plan',{approved:true,clear:true})));
      detail.append(plan);
      const dueDate=()=>{
        const pair=field('잔금 예정일 (선택)','date',r.due);
        if(r.payments?.length){pair[0].hidden=true;pair[1].value='';}
        return pair;
      };
      if(!r.delivered&&!r.amending){
        const [date,day]=field('실제 납품일','date',today);
        day.max=today;
        const done=group('');
        done.append(date,button('납품 완료',()=>{
          const picked=day.value;
          if(!picked||picked>today)throw Error('실제 납품일을 오늘까지의 날짜로 입력하세요.');
          done.replaceChildren(p(picked+'에 납품한 것으로 기록합니다. 입금 상태는 그대로 남습니다.'),
            button('납품 완료 확정',()=>update('deliver',{date:picked,approved:true}),true),button('유지',refresh));
        }));
        detail.append(done);
      }
      if(r.balance!==0){
        const [box,amount]=field('이번에 받은 금액 (원)','number');
        const [receivedBox,received]=field('입금일','date',today),[dateBox,due]=dueDate();
        const [proof,tick]=field('입금 내역을 확인했습니다.','checkbox');
        const pending=p('');
        const preview=()=>{
          tick.checked=false;
          const total=(r.paid??0)+Number(amount.value);
          pending.textContent=!amount.value?'':!Number.isSafeInteger(amount.valueAsNumber)||amount.valueAsNumber<=0?'1원 이상 입력하세요.':
            total>r.amount?'견적액을 초과합니다.':'받은 금액 합계 '+money(total)+' / 남은 금액 '+money(r.amount-total);
        };
        for(const control of [amount,received,due])control.oninput=preview;
        detail.append(group('st-grid',box,receivedBox,dateBox),pending,proof,
          button('입금 추가',()=>{
            if(!tick.checked)throw Error('실제 입금 내역을 확인하세요.');
            return update('deposit',{amount:amount.valueAsNumber,received:received.value,due:due.value,approved:true});
          },true));
        if(r.paid==null)detail.append(button('아직 받지 않음',()=>{
          if(amount.value||!tick.checked)throw Error('금액을 비우고 입금 내역을 확인하세요.');
          return update('correct',{paid:0,due:due.value,reason:'미입금 확인',approved:true});
        }));
      }
      const edit=el('details'),[paidBox,paid]=field('정정 후 받은 총액 (원)','number',r.paid);
      const [dateBox,due]=dueDate(),[why,reason]=field('정정 사유');
      const [proof,tick]=field('변경 전후를 확인했습니다.','checkbox');
      edit.append(el('summary','입금과 납품 기록 정정'),p('오늘 날짜로 차액을 반영합니다. 실제 송금이나 환불은 없습니다.'),why,paidBox,dateBox);
      const amend=(op,value)=>{
        if(!tick.checked||!reason.value.trim())throw Error('정정 사유와 변경 전후를 확인하세요.');
        return update(op,{...value,reason:reason.value,approved:true});
      };
      const actions=row(button('입금 정정',()=>amend('correct',{paid:paid.valueAsNumber,due:due.value})));
      if(r.delivered){
        const [box,date]=field('정정할 납품일','date',r.done);
        date.max=today;edit.append(box);
        actions.append(button('납품일 정정',()=>amend('correctDate',{date:date.value})));
      }
      edit.append(proof,actions);
      edit.oninput=e=>{if(e.target!==tick)tick.checked=false;};
      detail.append(edit);
    }
    if(r.history?.length){
      const log=el('details');
      log.append(el('summary','입금과 납품 이력  '+r.history.length+'건'));
      for(const h of [...r.history].reverse()){
        const show=v=>v==null?'미확인':typeof v==='number'?money(v):v;
        const kind={refundPart:'부분 환불',closeRest:'잔여 주문 종료',excess:'초과 입금 반환',payment:'입금 총액 기록',deposit:'추가 입금',deliver:'납품',correct:'입금 정정',correctDate:'납품일 정정'};
        log.append(p((kind[h.op]||'변경')+(h.ref?'  '+h.ref:'')+'  '+h.date+'  '+show(h.before)+' → '+show(h.after)+(h.reason?' / '+h.reason:'')+'  (기록 '+new Date(h.at).toLocaleString('ko-KR')+')'));
      }
      detail.append(log);
    }
    detail.append(el('section'),el('h3','고객 기억'));
    const choice=el('select');choice.setAttribute('aria-label','연결할 고객 코드');
    const empty=el('option','고객 연결 안 함');empty.value='';choice.append(empty);
    for(const c of customers)choice.append(el('option',c.code));
    choice.value=r.code;
    const history=group('');
    function renderHistory(){
      const c=customers.find(c=>c.code===choice.value);history.replaceChildren();
      if(!c)return;
      if(c.code===r.code){
        const review=group('st-fill');
        history.append(review);
        customerReview(ui,review,c);
        const [label,month]=field('거래 명세 월','month',(r.done||today).slice(0,7));
        const output=group('');
        month.oninput=()=>output.replaceChildren();
        history.append(label,button('월 거래 명세 보기',async()=>{
          output.replaceChildren();
          const {text}=await ask({op:'statement',month:month.value,code:c.code});
          output.append(pre(text),copy(text,'거래 명세 복사'));
        }),output);
      }
      history.append(pre(c.memo||'메모가 없습니다.'),p('이 고객의 주문 '+c.count+'건'));
      for(const prior of rows.filter(t=>t.code===c.code&&t.id!==r.id).sort((a,b)=>(b.done||b.date).localeCompare(a.done||a.date)||b.time.localeCompare(a.time)))
        history.append(p(prior.item+'  '+prior.state+'  예약 '+prior.date+' '+prior.time+(prior.done?'  /  실제 납품 '+prior.done:'')));
    }
    renderHistory();choice.onchange=renderHistory;
    detail.append(choice,history,button('고객 연결 저장',()=>update('link',{code:choice.value}),true));
    if(!r.delivered&&!r.amending&&!r.parts?.length){
      const stop=group('');
      detail.append(el('section'),button('주문 취소 검토',()=>{
        const [label,tick]=field('고객과 취소에 합의하고 입금과 환불을 대조했습니다.','checkbox');
        const [box,refund]=field('오늘 실제로 환불한 금액 (원)','number');
        refund.oninput=()=>{tick.checked=false;};
        stop.replaceChildren(p('예약이 풀리고 회신을 받을 수 없게 됩니다. 실제 환불은 별도로 처리하세요.'));
        if(r.paid)stop.append(p('기록한 입금액 '+money(r.paid)+' / 환불이 없으면 0을 적으세요.'),box);
        if(r.confirmed)risk(ui,stop,r,refund);
        stop.append(label,button('취소 확정',async()=>{
          if(!tick.checked)throw Error('취소 합의와 정산을 확인하세요.');
          await update('cancel',{approved:true,refundChecked:true,refund:refund.valueAsNumber});
        }));
      }),stop);
      stop.previousElementSibling.classList.add('st-cancel');
    }
  }
  const shortcut=(label,name,total)=>{
    const b=button(label+' ↗',()=>{search.value='';filters.value=name;draw();});
    b.append(el('b',total));return b;
  };
  const intro=group('st-metrics',shortcut('답이 없는 견적 '+pending.length+'건','답이 없는 견적',sum(pending,'amount')),
    shortcut('받을 잔금 '+unpaid.length+'건','받을 잔금',sum(unpaid,'balance')));
  const people=el('details');people.append(el('summary','고객 코드와 메모 관리 ('+customers.length+'명)'));
  const [nameBox,name]=field('고객 코드 (예: 단골 01)'),[memoBox,memo]=field('내부 메모 (연락처 제외)');
  const editing=group('');name.maxLength=28;memo.maxLength=300;
  function edit(c){
    name.value=c?.code||'';memo.value=c?.memo||'';name.readOnly=!!c;
    editing.replaceChildren(button(c?'메모 수정':'고객 추가',async()=>{
      await save({op:'customer',code:name.value.trim(),memo:memo.value,edit:!!c});refresh();
    },true));
    if(c){
      const confirm=group('');
      editing.append(button('새 고객',()=>edit()),button('메모와 연결 삭제',()=>{
        confirm.replaceChildren(button('이 고객과 연결된 '+c.count+'건에서 코드와 메모 지우기',async()=>{
          await save({op:'forget',code:c.code,approved:true});refresh();
        }));
      }),confirm);
    }
  }
  edit();
  people.append(p('고객에게 공개되지 않습니다. 같은 이름이어도 다른 코드를 사용하세요.'),group('st-grid',nameBox,memoBox),editing,
    row(...customers.map(c=>button(c.code,()=>{edit(c);memo.focus();}))));
  people.classList.add('st-customers');
  const extra=group('');
  collect(ui,extra);backups(ui,extra);
  master.append(head,intro,extra,group('st-grid',query,filters),list,people,
    p('견적 전달 이틀 뒤부터 회신을 확인합니다. 입금 미확인 건은 잔금 합계에서 제외합니다.'));
  main.append(layout);
  search.oninput=filters.onchange=draw;draw();
}
