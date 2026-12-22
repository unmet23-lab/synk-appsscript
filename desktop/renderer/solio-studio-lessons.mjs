export function mountTraining(container,initial,send){
  const doc=container.ownerDocument;
  const mk=(tag,text='')=>{const node=doc.createElement(tag);node.textContent=text;return node;};
  const button=(label,fn)=>{
    const node=mk('button',label);
    node.onclick=async()=>{try{await fn();}catch(e){msg.textContent=e.message;}};
    return node;
  };
  const msg=mk('p');msg.setAttribute('role','status');
  const form=mk('div'),preview=mk('div'),list=mk('section');
  container.append(mk('h2','업무 가르치기'),mk('p','사업자료.xlsx에서 표와 조건을 골라 결과를 확인하세요. 선택한 동작만 기억합니다. 지정한 요일이나 이후 처음 사업 점검을 열 때 최신 표에서 보고서를 준비합니다.'),form,msg,preview,list);
  const spec={sheet:'주문',day:new Date().getDay(),sort:'높은 순'};
  let ticket=0;
  function render(){
    const shape=initial.sources[spec.sheet];
    form.replaceChildren();preview.replaceChildren();ticket++;
    function choice(key,title,options){
      const label=mk('label',title),select=mk('select');
      for(const v of options){
        const o=mk('option',key==='day'?'일월화수목금토'[v]+'요일':v||'모두 포함');
        o.value=v;select.append(o);
      }
      if(!options.includes(spec[key]))spec[key]=options[0];
      select.value=String(spec[key]);
      select.onchange=()=>{spec[key]=key==='day'?Number(select.value):select.value;render();};
      label.append(select);form.append(label);
    }
    choice('sheet','사용할 표',Object.keys(initial.sources));
    choice('filter','행 고르기',['',...(shape.allowed||[])]);
    choice('period','기간',shape.date?['전체','지난 7일']:['전체']);
    choice('group','묶을 기준',shape.groups);choice('value','합산 항목',['건수',...shape.values]);
    choice('sort','정렬', ['높은 순','낮은 순']);choice('day','반복할 요일',[1,2,3,4,5,6,0]);
    form.append(button('현재 표로 미리 보기',async()=>{
      const token=++ticket;
      const result=await send({op:'preview',spec});
      if(ticket!==token)return;
      msg.textContent='';
      const save=button('매주 이대로 준비',async()=>{
        const updated=await send({op:'save',spec,stamp:result.stamp});
        render();show(updated);msg.textContent='반복 업무를 저장했습니다.';
      });
      save.className='primary';preview.replaceChildren(mk('pre',result.preview),save);
    }));
  }
  function show(view){
    form.hidden=!!view.detached;
    if(view.detached)msg.textContent='이전 업무 폴더를 연결하거나 이전 업무를 삭제하세요. 다른 폴더에는 적용하지 않습니다.';
    else msg.textContent='';
    list.replaceChildren(mk('h3','저장한 업무'));
    for(const row of view.list){
      const update=async op=>{show(await send({op,id:row.id}));};
      const remove=button('삭제',()=>{remove.replaceWith(button('삭제 확인',()=>update('delete')));});
      list.append(mk('pre','매주 '+'일월화수목금토'[row.day]+'요일  '+row.title+'\n'+(view.detached?'폴더 연결 해제':row.status)));
      if(!view.detached)list.append(button(row.enabled?'중지':'다시 시작',()=>update('toggle')));
      list.append(remove);
    }
  }
  render();show(initial);
}
