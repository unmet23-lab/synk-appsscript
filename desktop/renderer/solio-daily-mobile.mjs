export function mount({model,main,el,p,pre,title,button,field,save,refresh,notice,call,group,money}){
  const {orders}=model.daily.mobile;
  const left=group('',title('휴대폰으로 견적 검토'),p('사장님 전용입니다. 컴퓨터에서 파일을 저장한 뒤 본인 휴대폰으로 옮겨 브라우저로 여세요. 파일을 가진 사람은 조건을 볼 수 있습니다.'),
    p('새로 내보내면 이전 파일은 무효가 됩니다. 파일을 직접 여는 브라우저에서만 검토할 수 있습니다.'));
  const right=group('',title('검토 파일 가져오기'),p('휴대폰에서 저장한 JSON 파일을 선택하세요. 파일은 신원이나 입금을 증명하지 않습니다. 확인 후 양쪽 기기의 파일을 직접 지워 주세요.'));
  if(!orders.some(o=>o.enabled))left.append(p('회신 대기 중인 견적만 내보낼 수 있습니다.'));
  for(const o of orders.filter(o=>o.enabled||o.review)){
    const section=el('section');
    section.append(el('h3',o.item+'  '+money(o.amount)),p(o.id+' / '+o.version+'판  '+o.date+' '+o.time));
    if(o.review)section.append(p('사장님 검토  '+(o.review.decision==='approve'?'승인':'수정 필요')+
      (o.review.amount==null?'':' / 영수증 '+money(o.review.amount))));
    if(o.expires)section.append(p('검토 기한  '+new Date(o.expires).toLocaleString('ko-KR')));
    if(o.enabled){
      const [box,tick]=field('내 기기에서만 사용할 파일입니다.','checkbox');
      section.append(box,button('검토 파일 저장 위치 선택',async()=>{
        if(!tick.checked)throw Error('파일의 공개 범위를 확인하세요.');
        const r=await save({op:'export',id:o.id,version:o.version,approved:true});
        refresh();main.prepend(pre('저장 위치  '+r.exportPath+'\n폴더 안의 solio.html을 휴대폰으로 옮기세요.'));
        main.scrollTop=0;
      },true));
    }
    left.append(section);
  }
  const file=el('input'),out=group('');
  file.type='file';file.accept='.json';file.setAttribute('aria-label','휴대폰 검토 파일');
  let seq=0;
  file.onchange=async()=>{
    const f=file.files[0],ticket=++seq;out.replaceChildren();file.value='';if(!f)return;
    try{
      if(f.size>3100000)throw Error('휴대폰에서 만든 3MB 이하의 파일을 선택하세요.');
      const data=await f.text().then(JSON.parse).catch(()=>null);
      if(ticket!==seq)return;
      if(!data||typeof data!=='object'||Array.isArray(data))throw Error('검토 파일 형식을 확인하세요.');
      const {type,id,version,expires,nonce,decision,amount,image}=data;
      if(typeof image!=='string'||image.length>3000000||image&&(!/^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+={0,2}$/.test(image)))
        throw Error('사진 형식을 확인하세요.');
      const v={type,id,version,expires,nonce,decision,amount};
      const quote=await save({...v,op:'preview'});
      if(ticket!==seq)return;
      out.append(el('h3',quote.item+'  '+money(quote.amount)),p(id+' / '+version+'판  '+quote.date+' '+quote.time),
        pre('사장님 검토  '+(decision==='approve'?'견적 승인':'수정 필요')));
      const [box,num]=field('영수증 금액 (선택)','number',amount),[label,tick]=field('본인 기기의 검토 내용과 금액을 대조했습니다.','checkbox');
      num.oninput=()=>{tick.checked=false;};
      let loaded=!image;
      if(image){
        const photo=el('img');photo.alt='회신 파일의 영수증';photo.src=image;
        photo.onload=()=>{loaded=true;};
        photo.onerror=()=>{loaded=false;notice('사진을 읽지 못했습니다. 휴대폰에서 다시 촬영하세요.',true);};
        const read=pre('');
        out.append(photo,button('영수증 글자 읽기',async()=>{
          try{
            const r=await call('capture',{image:image.split(',')[1]});read.textContent=r.text;
          }catch(e){
            if(!e.stale&&e.message.includes('문의를 직접'))throw Error('영수증을 읽지 못했습니다. 사진을 확인하고 금액을 직접 적어 주세요.');
            throw e;
          }
        }),read);
      }
      out.append(box,label,button('사장님 검토 반영',async()=>{
        if(!tick.checked||ticket!==seq||!loaded)
          throw Error('사진과 검토 내용을 다시 확인하세요.');
        await save({...v,op:'accept',approved:true,amount:num.value?num.valueAsNumber:null});refresh();
      },true));
    }catch(e){if(ticket===seq)notice(e instanceof SyntaxError?'검토 파일 형식을 확인하세요.':e.message,true);}
  };
  right.append(file,out);main.append(group('st-columns',left,right));
}
