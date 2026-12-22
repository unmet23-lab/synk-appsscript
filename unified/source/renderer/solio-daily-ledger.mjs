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
  const filterSet={'모든 주문':()=>true,'답이 없는 견적':r=>r.pending,'받을 잔금':r=>r.balance>0,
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
      const line=[r.pending?'연락 검토':r.state,r.item,r.code].filter(Boolean).join('  ');
      const btn=button(line,()=>{select(r,btn);if(main.clientWidth<740)detail.scrollIntoView({block:'start'});});
      btn.classList.add('st-entry');
      btn.append(el('small',[r.source,r.date,r.time,r.amount==null?'금액 확인 필요':money(r.amount)].filter(Boolean).join('  ')));
      list.append(btn);
      if(!chosen||key(r)===state.key)chosen=[r,btn];
    }
    select(...chosen);
  }
  function show(r){
    detail.replaceChildren(el('h3',r.item||'품목 확인 필요'),p(r.source),
      pre([r.state,r.date,r.time,r.amount==null?'금액 확인 필요':money(r.amount)].filter(Boolean).join('   ')));
    const identity=el('details');identity.append(el('summary','주문 번호 확인'),pre(r.id));
    if(r.balance!=null)detail.append(el('div',(r.balance<0?'초과 입금 ':'잔금 ')+money(Math.abs(r.balance)),'st-amount'));
    if(r.due)detail.append(p(r.due+' 수금 예정'));
    if(!r.version){
      detail.append(identity);
      detail.append(p(r.blocked?'원래 자료와 예약을 다시 대조하세요.':r.action?'견적 비서에서 원문과 입금을 대조한 뒤 처리하세요.':'가져온 예약은 첫 설정에서 관리합니다.'));
      if(r.action)detail.append(button('원래 업무 열기',()=>goMail(r.action),true));
      return;
    }
    const update=async(op,extra={})=>{await save({op,id:r.id,version:r.version,...extra});refresh();};
    if(nextByState[r.state])detail.append(p(nextByState[r.state]));
    detail.append(row(button('견적과 고객 회신 열기',()=>goOrder(r.id)),identity));
    if(r.refunded!=null)detail.append(p('받은 금액 '+money(r.paid)+' / 실제 환불 '+money(r.refunded)));
    if(r.state==='취소'){detail.append(p('이 주문은 취소되었습니다. 이전 회신은 사용할 수 없습니다.'));return;}
    if(r.state==='회신 대기'){
      if(!r.sentAt)detail.append(button('견적 전달 기록',()=>update('sent',{approved:true})));
      else if(r.pending){
        const [box,agree]=field('다른 경로의 회신과 연락 동의를 확인했습니다.','checkbox');
        const draft=group('');
        agree.onchange=()=>draft.replaceChildren(...(agree.checked?[pre(r.draft),row(copy(r.draft,'답장 복사'),button('연락 완료',()=>update('follow',{result:'done',approved:true})))]:[]));
        detail.append(box,draft,button('이번 연락 제외',()=>update('follow',{result:'skip',approved:true})));
      }else detail.append(p(r.follow==='done'?'연락 완료':r.follow?'연락 제외':'전달 기록이 있습니다. 이틀 뒤에도 미회신이면 알려드립니다.'));
    }
    if(r.confirmed&&!r.delivered){
      const [paidBox,paid]=field('지금까지 받은 총액 (원)','number',r.paid);
      const [dateBox,due]=field('잔금 예정일 (선택)','date',r.due);
      const [proof,checked]=field('입금 내역과 총액을 대조했습니다.','checkbox');
      const [receivedBox,received]=field('입금 또는 정정일','date',today);
      for(const control of [paid,received,due])control.oninput=()=>{checked.checked=false;};
      const reports=el('details');
      reports.append(el('summary','입금 기록 입력 또는 정정'),group('st-grid',paidBox,receivedBox,dateBox),proof,button('입금 기록 저장',async()=>{
        if(!checked.checked||!paid.value)throw Error('입금 내역을 확인하고 누적 금액을 입력하세요. 미입금은 0원입니다.');
        await update('payment',{paid:Number(paid.value),received:received.value,due:due.value,approved:true});
      },true));
      detail.append(reports);
      if(r.balance===0){
        const done=group('');
        done.append(button('실제 전달 완료',()=>done.replaceChildren(
          p('전달을 완료하면 입금 기록과 주문을 변경할 수 없습니다.'),
          button('전달 완료 확정',()=>update('deliver',{approved:true}),true),button('유지',refresh))));
        detail.append(done);
      }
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
      history.append(pre(c.memo||'메모가 없습니다.'),p('이 고객의 주문 '+c.count+'건'));
      for(const prior of rows.filter(t=>t.code===c.code&&t.id!==r.id))history.append(p(prior.date+'  '+prior.item+'  '+prior.state));
    }
    renderHistory();choice.onchange=renderHistory;
    detail.append(choice,history,button('고객 연결 저장',()=>update('link',{code:choice.value}),true));
    if(!r.delivered){
      const stop=group('');
      detail.append(el('section'),button('주문 취소 검토',()=>{
        const [label,tick]=field('고객과 취소에 합의하고 입금과 환불을 대조했습니다.','checkbox');
        const [box,refund]=field('오늘 실제로 환불한 금액 (원)','number');
        refund.oninput=()=>{tick.checked=false;};
        stop.replaceChildren(p('예약이 풀리고 회신을 받을 수 없게 됩니다. 실제 환불은 별도로 처리하세요.'));
        if(r.paid)stop.append(p('기록한 입금액 '+money(r.paid)+' / 환불이 없으면 0을 적으세요.'),box);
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
  master.append(head,intro,group('st-grid',query,filters),list,people,
    p('견적 전달 이틀 뒤부터 회신을 확인합니다. 입금 미확인 건은 잔금 합계에서 제외합니다.'));
  main.append(layout);
  search.oninput=filters.onchange=draw;draw();
}
