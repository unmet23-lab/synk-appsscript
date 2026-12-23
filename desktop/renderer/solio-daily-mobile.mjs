export function mount({model,main,el,p,pre,title,button,field,save,refresh,notice,call,group,money,pair,onLeave,row}){
  const {orders}=model.daily.mobile;
  const left=group('',title('휴대폰으로 견적 검토'),p('사장님 전용입니다. 같은 Wi-Fi에서 QR로 연결하거나 파일을 옮겨 브라우저로 여세요. 파일을 가진 사람은 조건을 볼 수 있습니다.'),
    p('새로 내보내면 이전 파일은 무효가 됩니다. 파일을 직접 여는 브라우저에서만 검토할 수 있습니다.'));
  const live=group('');
  let cancel=()=>{};
  const right=group('',live,title('검토 파일 가져오기'),p('휴대폰에서 저장한 JSON 파일을 선택하세요. 파일은 신원이나 입금을 증명하지 않습니다. 확인 후 양쪽 기기의 파일을 직접 지워 주세요.'));
  if(!orders.some(o=>o.enabled))left.append(p('회신 대기 중인 견적만 내보낼 수 있습니다.'));
  for(const o of orders.filter(o=>o.enabled||o.review)){
    const section=el('section');
    section.append(el('h3',o.item+'  '+money(o.amount)),p(o.id+' / '+o.version+'판  '+o.date+' '+o.time));
    if(o.review)section.append(p('사장님 검토  '+(o.review.decision==='approve'?'승인':'수정 필요')+
      (o.review.amount==null?'':' / 영수증 '+money(o.review.amount))));
    if(o.expires)section.append(p('검토 기한  '+new Date(o.expires).toLocaleString('ko-KR')));
    if(o.enabled){
      const [box,tick]=field('내 기기에서만 사용할 파일입니다.','checkbox');
      section.append(button('QR로 연결',async()=>{
        cancel();const opening=++seq;out.replaceChildren();live.replaceChildren();
        const {addresses}=await pair({op:'addresses'});
        if(opening!==seq)return;
        if(!addresses.length)throw Error('같은 Wi-Fi에 연결하거나 파일을 이용하세요.');
        const select=el('select');select.setAttribute('aria-label','PC의 Wi-Fi 주소');
        for(const ip of addresses)select.append(el('option',ip));
        const [trust,allowed]=field('나만 쓰는 안전한 네트워크입니다.','checkbox');
        const start=button('5분간 QR 열기',async()=>{
          if(!allowed.checked)throw Error('개인 Wi-Fi인지 확인하세요.');
          start.disabled=true;const request=++seq;out.replaceChildren();
          let info;
          try{info=await pair({op:'start',address:select.value,approved:true,id:o.id,version:o.version});}
          finally{start.disabled=false;}
          const {ref,grid,expires}=info;
          if(request!==seq){void pair({op:'stop',ref}).catch(()=>{});return;}
          const size=grid.length+8,c=el('canvas');c.width=c.height=size*6;
          c.style.cssText='display:block;width:min(100%,258px);height:auto;image-rendering:pixelated;margin:14px auto';
          c.setAttribute('role','img');c.setAttribute('aria-label','휴대폰 연결 QR');
          const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.fillStyle='black';
          grid.forEach((line,i)=>[...line].forEach((bit,j)=>{if(bit==='1')ctx.fillRect(24+j*6,24+i*6,6,6);}));
          const status=group('',p('내 휴대폰 카메라로 아래 QR을 스캔하세요.'),c);
          let timer,ended=false,prior='scan';
          const end=()=>{
            if(ended)return;
            ended=true;clearTimeout(timer);seq++;out.replaceChildren();live.replaceChildren();
            void pair({op:'stop',ref}).catch(()=>{});
          };
          cancel=end;onLeave(end);
          live.replaceChildren(title('휴대폰 연결'),p(o.item+' / '+new Date(expires).toLocaleTimeString('ko-KR')+'까지'),status,
            button('연결 끊기',end),p('연결을 끊거나 화면을 떠나면 확인 전 의견과 사진이 사라집니다.'));
          const poll=async()=>{
            if(ended)return;
            try{
              const {stage,reply}=await pair({op:'poll',ref,ack:prior==='received'});
              if(ended)return;
              if(stage==='verify'&&prior!==stage){
                const [box,pin]=field('휴대폰에 표시된 여섯 자리 번호');
                pin.inputMode='numeric';pin.maxLength=6;
                status.replaceChildren(box,button('이 기기 허용',async()=>{
                  if(!/^\d{6}$/.test(pin.value))throw Error('여섯 자리를 입력하세요.');
                  try{await pair({op:'approve',ref,pin:pin.value});}
                  catch{end();throw Error('번호가 다르거나 연결이 끝났습니다. QR을 새로 열어 주세요.');}
                },true));pin.focus();
              }
              if(stage==='paired')status.replaceChildren(p('연결됐습니다. 휴대폰에서 검토 후 보내세요.'));
              if(stage==='received'&&prior!==stage){
                out.replaceChildren();
                const ready=await receive(reply,++seq,ref);
                if(!ended)status.replaceChildren(p(ready?'검토 내용이 도착했습니다. 아래에서 확인하세요.':'검토 내용을 열지 못했습니다. 연결을 끊고 다시 시도하세요.'));
              }
              prior=stage;
              if(!ended)timer=setTimeout(poll,1200);
            }catch(e){if(!ended){end();notice(e.message,true);}}
          };
          void poll();
        },true);
        live.replaceChildren(title('내 기기만 연결'),p(o.item+' / '+money(o.amount)),select,
          p('전송은 암호화되지 않습니다. 공용 네트워크에서는 파일로 옮기세요. 민감한 사진은 보내지 마세요.'),trust,start);
        live.scrollIntoView({block:'nearest'});
      },true),box,button('검토 파일 저장 위치 선택',async()=>{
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
    cancel();const f=file.files[0],ticket=++seq;out.replaceChildren();file.value='';if(!f)return;
    try{
      if(f.size>3100000)throw Error('휴대폰에서 만든 3MB 이하의 파일을 선택하세요.');
      const data=await f.text().then(JSON.parse).catch(()=>null);
      await receive(data,ticket);
    }catch(e){if(ticket===seq)notice(e.message,true);}
  };
  async function receive(data,ticket,ref){
    try{
      if(ticket!==seq)return;
      if(!data||typeof data!=='object'||Array.isArray(data))throw Error('검토 파일 형식을 확인하세요.');
      const {type,id,version,expires,nonce,decision,amount,image}=data;
      if(typeof image!=='string'||image.length>3000000||image&&(!/^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+={0,2}$/.test(image)))
        throw Error('사진 형식을 확인하세요.');
      const v={type,id,version,expires,nonce,decision,amount,ref};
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
      return true;
    }catch(e){if(ticket===seq)notice(e instanceof SyntaxError?'검토 파일 형식을 확인하세요.':e.message,true);}
  };
  right.append(file,out);main.append(group('st-columns',left,right));
}
