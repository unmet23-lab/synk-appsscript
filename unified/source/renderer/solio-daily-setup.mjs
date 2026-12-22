export function mount({main,model,el,row,group,p,pre,title,button,field,money,notice,save,refresh,call}){
  const s=model.daily.setup,industry=el('select');
  industry.setAttribute('aria-label','업종');
  for(const item of s.industries)industry.append(el('option',item));
  industry.value=s.saved.industry;
  const displayed=group(''),pick=el('input'),select=el('select');
  const fields={prices:'가격표',bookings:'예약현황',stock:'재고'};
  const example={prices:'딸기 케이크 1호 42,000원',bookings:'R01\t딸기 케이크 1호\t2027-02-03\t15:00\t1\t42000',stock:'크림\t500\tg'};
  const header={prices:'품목, 단가',bookings:'예약번호, 품목, 날짜, 시각, 수량, 금액',stock:'재료, 현재고, 단위'};
  const [box,input]=field('엑셀에서 복사하거나 직접 입력','textarea');
  input.maxLength=16000;
  select.setAttribute('aria-label','가져올 자료');
  for(const [k,v] of Object.entries(fields)){const opt=el('option',v);opt.value=k;select.append(opt);}
  const guide=p(''),status=pre(''),[approval,approved]=field('선택한 목록으로 기존 설정을 교체합니다. 이미 기록된 주문과 중복되지 않습니다.','checkbox');
  function switchKind(){
    const kind=select.value;
    input.placeholder=example[kind];
    guide.textContent='열 순서  '+header[kind]+'  /  엑셀에서 여러 열을 한 번에 복사하세요.';
    pick.hidden=kind!=='prices';
    approved.checked=false;
  }
  select.onchange=switchKind;switchKind();
  pick.type='file';pick.accept='image/png,image/jpeg';pick.setAttribute('aria-label','가격표 사진');
  pick.onchange=async()=>{
    const f=pick.files[0];pick.value='';if(!f)return;
    try{
      if(f.size>6*1024*1024||!['image/png','image/jpeg'].includes(f.type))throw Error('6MB 이하의 PNG, JPG를 선택하세요.');
      const raw=await new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=()=>no(Error('사진을 열지 못했습니다.'));r.readAsDataURL(f);});
      const res=await call('capture',{image:raw.split(',')[1]});
      input.value=res.text;select.value='prices';switchKind();
      notice('판독한 단가를 확인하고 목록에 추가하세요.');
    }catch(e){notice(e.message,true);}
  };
  const values=Object.fromEntries(Object.keys(fields).map(k=>[k,s.saved[k].map(r=>({r,on:true}))]));
  const label=(kind,r)=>kind==='prices'?r.item+'   '+money(r.price):kind==='stock'?r.재료+'   '+r.현재고+r.단위:
    [r.id,r.item,r.date,r.time,r.count+'개',r.amount==null?'금액 미확인':money(r.amount)].join('  ');
  function add(k,rows){
    for(const r of rows)if(!values[k].some(x=>JSON.stringify(x.r)===JSON.stringify(r)))values[k].push({r,on:false});
  }
  for(const k of ['prices','bookings'])add(k,s.candidates[k]);
  function draw(){
    approved.checked=false;displayed.replaceChildren();
    for(const [k,rows] of Object.entries(values)){
      if(!rows.length)continue;
      const all=button('전체 선택',()=>{for(const x of rows)x.on=true;draw();});
      displayed.append(row(el('h3',fields[k]+' '+rows.length+'건'),all,button('선택 해제',()=>{for(const x of rows)x.on=false;draw();})));
      for(const item of rows){
        const [b,tick]=field(label(k,item.r),'checkbox',item.on);
        tick.onchange=()=>{item.on=tick.checked;approved.checked=false;};
        displayed.append(b);
      }
    }
  }
  draw();
  industry.onchange=()=>{approved.checked=false;};
  const left=group('',title('가게 첫 설정'),industry,p('업종에 따라 반복 업무를 추천합니다. 사업자료.xlsx의 가격표, 예약현황과 재고 시트 또는 같은 이름의 CSV를 읽습니다.'),
    p('가격표 사진은 Windows에서 읽습니다. 기존 가격과 재고는 원본이 우선입니다.'),select,guide,pick,box,
    button('등록 후보에 추가',async()=>{
      const kind=select.value,res=await save({op:'preview',kind,text:input.value});
      add(kind,res.rows);draw();
      status.textContent='읽은 행 '+res.rows.length+'개'+(res.errors.length?' / 다시 확인할 행 '+res.errors.join(', ')+
        (select.value==='prices'?' / 품목과 단가를 탭으로 구분하거나 첫 줄에 품목,단가를 넣으세요.':''):'');
      if(!res.errors.length)input.value='';
    }),status);
  const right=group('',title('가게에 적용할 항목'),p('체크한 항목만 이 기기에 저장됩니다. 원본이 바뀌면 다시 선택하세요.'),
    pre(s.notices.join('\n')),displayed,approval,button('선택한 항목 적용',async()=>{
      if(!approved.checked)throw Error('목록과 중복 여부를 먼저 확인하세요.');
      const next=Object.fromEntries(Object.entries(values).map(([k,rows])=>[k,rows.filter(x=>x.on).map(x=>x.r)]));
      await save({op:'apply',industry:industry.value,...next,approved:true});refresh();
    },true));
  if(s.active){
    const warn=group('');
    right.append(button('가게 설정 해제',()=>warn.replaceChildren(p('직접 등록한 단가와 예약, 재고가 빠집니다. 기존 견적은 유지됩니다.'),
      button('해제 확인',async()=>{await save({op:'clear',approved:true});refresh();}))),warn);
  }
  if(s.known.length||s.stock.length)left.append(el('section'),el('h3','기존 자료'),pre([...s.known.map(r=>label('prices',r)),...s.stock.map(r=>label('stock',r))].join('\n')));
  main.append(group('st-columns',left,right));
}
