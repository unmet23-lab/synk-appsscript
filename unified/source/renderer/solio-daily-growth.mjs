import {advisor} from './solio-daily-advisor.mjs';
export function mount(ui){
  const {el,main,model,title,field,button,save,refresh,copy,p,group,row,money,goManage,goTo,state}=ui;
  const g=model.daily.growth;
  const tab=state.tab||'주간 회의';
  const area=group('st-columns'),left=group(''),right=group('');
  const sub=group('gr-tabs');
  sub.setAttribute('role','group');sub.setAttribute('aria-label','경영 점검 하위 메뉴');
  const select=name=>{state.tab=name;refresh();main.scrollTop=0;};
  const actions={'주간 회의':meeting,'고객':customers,'제작 일정':tasks,'수주율':conversion,'고정비':subscriptions,'월 목표':target,'발주와 단가':()=>advisor(ui,left,right)};
  for(const name of Object.keys(actions)){
    const b=button(name,()=>select(name));
    b.setAttribute('aria-pressed',String(name===tab));sub.append(b);
  }
  const big=(t,cls='')=>el('div',t,'st-amount '+cls);
  const hero=t=>big(t,'gr-hero');
  const note=t=>el('p',t,'gr-note');
  const warn=t=>el('p',t,'gr-warn');
  const line=(text,action)=>group('st-brief',el('span',text),action);
  const item=(...parts)=>group('gr-item',...parts);
  const facts=rows=>{
    const list=el('dl','','gr-facts');
    for(const [name,value,low] of rows){
      const v=el('dd',value);
      if(low)v.className='gr-low';
      list.append(group('',el('dt',name),v));
    }
    return list;
  };
  const open=(id,t='주문 확인')=>button(t,()=>goManage(id));
  const more=t=>{const box=el('details');box.append(el('summary',t));return box;};
  const change=async input=>{await save(input);refresh();};
  area.append(left,right);main.append(group('st-grow',sub,area));actions[tab]();

  function meeting(){
    const {last,prior,actions}=g.week;
    left.append(title('지난주 납품액'),hero(money(last.sales)),
      el('p',last.count+'건 납품  /  전주 대비 '+(last.sales>prior.sales?'+':'')+money(last.sales-prior.sales),'gr-lead'));
    for(const w of [last,prior])left.append(line(w.start+' ~ '+w.end+'\n'+w.count+'건  '+money(w.sales),
      el('span',w.received===null?'수금 기록 부족':'순수금 '+money(w.received),w.received===null?'gr-value gr-warn':'gr-value')));
    left.append(note('납품일 기준 매출과 입금일 기준 수금은 다릅니다. 수금에는 환불과 정정도 반영합니다.'));
    right.append(title('이번 주 먼저 할 일'));
    if(!actions.length)right.append(p('지금 기록으로는 급한 일이 없습니다.'),row(button('새 견적 만들기',()=>goTo(0))));
    actions.forEach((a,i)=>{
      const todo=line(a.text,a.id?open(a.id):button('확인',()=>select(a.section)));
      todo.prepend(el('b',String(i+1),'gr-rank'));right.append(todo);
    });
    right.append(group('gr-end',row(button('이번 달 필요 주문 수',()=>select('월 목표'),true)),
      note('이 가게의 주문 관리에 남아 있는 견적과 납품 기록으로 계산합니다.')));
  }
  function customers(){
    left.append(title('재주문 예상'));
    right.append(title('거래처별 이익과 이탈 징후'));
    if(!g.people.length)left.append(p('주문 관리에서 고객 코드를 등록하고 주문에 연결하세요.'),row(open('','고객 연결')));
    for(const c of g.people){
      left.append(line(c.code+'\n'+(c.next|| (c.open?'진행 중':'납품 '+c.days+'일 기록'))+
        (c.next?'\n납품일 '+c.days+'회 기준, '+c.cycle+'일 간격\n건당 중앙값 '+money(c.estimate):''),c.id?open(c.id):open('','연결')));
      if(c.next)left.append(row(copy('안녕하세요. 지난번 '+c.item+' 주문 후 다시 필요하신 일정이 있으시면 알려주세요. 가능한 일정을 확인해 드리겠습니다.','연락 동의 확인 후 문구 복사')));
      const edit=more('불만과 재계약 기록');
      const [a,n]=field('누적 불만 건수','number',c.issues),[b,d]=field('재계약 예정일','date',c.renewal);
      edit.append(group('st-grid',a,b),button('고객 기록 반영',()=>change({op:'retention',code:c.code,issues:n.valueAsNumber,renewal:d.value})));
      const box=item(group('gr-head',el('h3',c.code),el('small',c.count+'건 납품')),
        c.profit==null?big(c.missing?'원가 '+c.missing+'건 필요':'납품 전','gr-pending'):big(money(c.profit),c.profit<0?'gr-low':''));
      if(c.alerts.length)box.append(warn(c.alerts.join(' / ')));
      const rows=[['납품액',money(c.sales)]];
      if(c.cost!=null)rows.push(['원가',money(c.cost)],['이익률',c.margin+'%',c.margin<0],['수정',c.revision+'분']);
      if(c.renewal)rows.push(['재계약 예정일',c.renewal]);
      box.append(facts(rows),edit);right.append(box);
    }
    left.append(note('서로 다른 납품일이 3일 이상이면 간격의 중앙값을 씁니다. 진행 중인 주문이 있으면 기다립니다.'));
    right.append(note('납품액에서 원가를 뺀 금액입니다. 수정 시간도 인건비에 포함합니다.'));
  }
  function tasks(){
    left.append(title('다음 주문 가능일'));
    const [box,count]=field('추가 주문 수량','number',1),out=group('gr-results');
    count.oninput=()=>out.replaceChildren();
    left.append(box,row(button('가능한 일정 찾기',async()=>{
      out.replaceChildren();
      const r=await save({op:'slots',count:count.valueAsNumber});
      if(!r.list.length)out.append(p('조건을 만족하는 일정이 없습니다.'));
      for(const a of r.list)out.append(line(a.date+'  '+a.time+'\n이미 예약된 수량 '+a.booked+'개',copy(a.date+' '+a.time,'일정 복사')));
      out.append(note('준비 '+r.lead+'분'+(r.limit?' / 하루 '+r.limit+'개':'')+(r.hourly?' / 시간당 '+r.hourly+'개':'')),
        note('향후 14일 동안 30분 간격으로 봅니다. 자동 예약되지 않습니다.'));
    },true),button('제작 한도 설정',()=>goTo(6))),out);
    right.append(title('예약에서 넘어온 업무'));
    if(!g.jobs.length)right.append(p('고객 회신을 확인해 예약을 확정하면 여기에서 준비를 시작합니다.'),row(button('회신 확인',()=>goTo(1))));
    for(const j of g.jobs){
      const o=model.daily.ledger.rows.find(r=>r.id===j.id);
      const when=j.done?'납품 완료  '+j.done:'납품 예정  '+j.date+' '+j.time;
      const job=item(line(j.item+' × '+j.count+'\n'+when,open(j.id)));
      if(!j.done){
        job.append(facts([['준비 시작',j.start||'준비 시간 미입력',!j.start]]));
        if(j.materials.length)job.append(p(j.materials.join(' / ')));
        if(j.missing)job.append(warn('재료표 확인 필요'));
        const steps=group('gr-steps');
        for(const step of ['준비물','제작']){
          const done=j.checked.includes(step);
          const b=button(step+(done?' 완료 취소':' 완료'),()=>change({op:'step',step,id:j.id,version:o.version,checked:!done}));
          if(done)b.className='gr-done';
          steps.append(b);
        }
        job.append(steps);
      }
      if(j.balance==null)job.append(warn('입금 내역을 확인하세요.'));
      if(j.draft)job.append(line('잔금 '+money(j.balance)+'\n'+(j.due||'수금일 미정'),copy(j.draft,'잔금 안내 복사')));
      right.append(job);
    }
  }
  function conversion(){
    if(g.period)left.append(note('견적 전달 기간  '+g.period));
    function show(parent,name,rows){
      parent.append(title(name));
      if(!rows.length)parent.append(p(name==='홍보 경로'&&g.bands.length?'주문 관리에서 견적별 홍보 경로를 입력하세요.':'전달한 견적 기록이 없습니다.'));
      for(const r of rows){
        const known=r.rate!=null;
        const entry=line(r.name+'\n확정 '+r.won+' / 결과 '+r.closed+'건  대기 '+r.waiting+'건',el('strong',known?r.rate+'%':'집계 전',known?'gr-rate':'gr-rate gr-none'));
        if(known){
          const bar=el('i','','gr-meter'),fill=el('i');
          bar.setAttribute('aria-hidden','true');
          fill.style.width=Math.max(0,Math.min(100,Number(r.rate)||0))+'%';
          bar.append(fill);entry.append(bar);
        }
        parent.append(entry);
      }
    }
    show(left,'가격대별 수주율',g.bands);show(left,'고객 유형별 수주율',g.types);
    left.append(note('현재 판에 전달 기록이 있는 견적 기준입니다. 회신 대기와 수정 요청은 결과에서 빼고 종료와 취소는 포함합니다.'),
      note('견적 발송일 전 납품 이력이 있는 고객을 기존 고객으로 봅니다.'),row(open('','홍보 경로 기록')));
    for(const [name,rows,best] of [['홍보 경로',g.channels,g.bestChannel],['견적 조건',g.conditions,g.bestOffer]]){
      show(right,name,rows);
      right.append(best?el('p','다음에 먼저 검토할 후보  '+best.name+' ('+best.rate+'%)','gr-pick'):p('추천하기에 근거가 부족하거나 동률입니다.'));
    }
    right.append(note('비교 대상마다 결과가 5건 이상이고 최고 수주율이 단독 1위이면서 수주가 2건 이상일 때만 추천합니다.'));
  }
  function subscriptions(){
    left.append(title('고정비 점검'),hero(g.plans.length+'개 항목'),row(button('지출 내역 관리',()=>goTo(8))),
      note('가격과 자금에서 처리한 지출만 비교합니다. 이름이 같은 월별 지출을 모았습니다. 자동 해지하지 않습니다.'));
    right.append(title('반복 지출과 중복 후보'));
    if(!g.plans.length)right.append(p('연속 두 달 이상 또는 같은 달 두 번 이상 지출한 항목이 없습니다.'));
    for(const a of g.plans){
      const box=item(group('gr-head',el('h3',a.title),el('strong',money(a.amount))),p('최근 '+a.last+(a.series>1?' / '+a.series+'개월 연속':'')));
      if(a.duplicate.length)box.append(warn('한 달에 여러 번 지출  '+a.duplicate.join(', ')));
      if(a.usage==='미사용')box.append(warn('갱신 전에 해지 조건을 확인하세요.'));
      const choice=group('gr-choice');
      choice.setAttribute('role','group');choice.setAttribute('aria-label',a.title+' 사용 상태');
      for(const usage of ['확인 전','사용 중','미사용']){
        const on=(a.usage||'확인 전')===usage;
        const b=button(usage,()=>change({op:'usage',id:a.id,usage}),on);
        b.setAttribute('aria-pressed',String(on));choice.append(b);
      }
      box.append(choice);right.append(box);
    }
  }
  function target(){
    const g0=g.goal;
    // 결과를 먼저 읽고 입력을 고친다. 좁은 화면에서도 답이 입력 칸 아래로 밀리지 않는다.
    left.append(title('추가로 필요한 주문'));
    right.append(title(g.today.slice(0,7)+' 목표'));
    const [a,net]=field('목표 이익 (원)','number',g0?.net),[b,fixed]=field('월 고정비 (원)','number',g0?.fixed),
      [c,unit]=field('한 건당 예상 이익 (원, 선택)','number',g0?.explicit);
    unit.placeholder='비우면 실제 평균으로 계산';
    right.append(group('st-grid',a,b),c,
      row(button('필요한 주문 수 계산',async()=>{
        await change({op:'goal',net:net.valueAsNumber,fixed:fixed.valueAsNumber,unit:unit.value?unit.valueAsNumber:null});
        main.scrollTop=0;
      },true)),
      note('원가에 이미 포함한 비용은 고정비에서 빼세요. 예상 이익이 비어 있으면 이번 달 납품 건의 평균을 씁니다.'));
    if(!g0)return left.append(p('이번 달의 목표와 비용을 먼저 입력하세요.'));
    left.append(hero(g0.needed===null?'계산 보류':g0.needed===0?'목표 달성':g0.needed.toLocaleString('ko-KR')+'건'),
      g0.unit>0?el('p','주문당 '+money(g0.unit)+' 기준','gr-lead'):g0.needed===0||g0.missing?note('이번 달 기록 기준입니다.'):
        warn(g0.unit==null?'아직 이번 달 납품이 없습니다. 한 건당 예상 이익을 입력하세요.':'주문당 이익이 양수여야 추가 주문 수를 계산할 수 있습니다.'),
      g0.missing?warn('원가가 빠진 납품 '+g0.missing+'건을 확인하세요.'):
        facts([['현재 예상 이익',money(g0.profit),g0.profit<0],['남은 목표',money(g0.gap)]]),
      row(open('','주문별 원가 입력')),
      note('납품액에서 기록한 원가와 고정비를 뺀 추정치입니다. 세금 등 미입력 비용은 빠집니다.'));
  }
}
