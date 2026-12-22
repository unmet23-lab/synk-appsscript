export function mount({model,el,group,row,button,main,title,p,field,save,refresh,notice}){
  const {templates,jobs,today,industry}=model.daily.routine;
  const left=group('',title('업종별 반복 업무')),right=group('',title('진행할 업무'));
  const select=(name,map)=>{
    const s=el('select');s.setAttribute('aria-label',name);
    for(const [k,label] of Object.entries(map)){const opt=el('option',label);opt.value=k;s.append(opt);}
    return s;
  };
  const kind=select('추천 업종',Object.fromEntries(Object.keys(templates).map(k=>[k,k])));
  const interval=select('반복 간격',{1:'매일',7:'매주',14:'2주마다',28:'4주마다'});
  kind.value=industry;interval.value='7';
  const [a,name]=field('업무 이름'),[b,steps]=field('한 줄에 한 단계씩','textarea'),[c,date]=field('시작일','date',today);
  steps.rows=5;
  const preset=()=>{const [label,...parts]=templates[kind.value];name.value=label;steps.value=parts.join('\n');};
  kind.onchange=preset;preset();
  const commit=async v=>{await save(v);refresh();};
  left.append(p('진행 순서를 가게에 맞게 고치세요. 완료하면 오늘 이후의 다음 차례를 준비합니다. 지난 회차는 한 번에 처리됩니다.'),
    kind,a,b,c,interval,button('반복 업무 등록',()=>commit({op:'add',industry:kind.value,title:name.value,
      steps:steps.value.split('\n').map(s=>s.trim()).filter(Boolean),every:Number(interval.value),date:date.value}),true));
  if(!jobs.length)right.append(p('등록한 업무가 없습니다.'));
  for(const j of jobs){
    const section=el('section'),change=(op,v)=>commit({id:j.id,next:j.next,op,...v});
    section.append(el('h3',j.title),p([j.paused?'중지':j.next<=today?'할 일':'예정',j.next,j.every+'일 간격',j.last?'최근 완료 '+j.last:''].join('  ')),p(j.signal));
    for(const [i,text] of j.steps.entries()){
      const [label,tick]=field(text,'checkbox',j.checked.includes(i));tick.disabled=j.paused||j.next>today;
      tick.onchange=async()=>{try{await change('check',{index:i,checked:tick.checked});}catch(e){tick.checked=!tick.checked;notice(e.message,true);}};
      section.append(label);
    }
    const buttons=row(),confirm=group('');
    if(!j.paused&&j.next<=today)buttons.append(button('이번 차례 완료',()=>change('complete'),true));
    buttons.append(button(j.paused?'재개':'일시 중지',()=>change('pause')),button('삭제',()=>confirm.replaceChildren(
      button('반복 업무 삭제 확인',()=>change('remove',{approved:true})),button('유지',refresh))));
    section.append(buttons,confirm);right.append(section);
  }
  main.append(group('st-columns',left,right));
}
