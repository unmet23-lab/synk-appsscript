'use strict';
const {randomBytes}=require('node:crypto');
const {title}=require('./solio-studio-flow.cjs');
function check(ok,msg='현재 가게와 견적, 회신 파일과 기한을 확인하세요.'){if(!ok)throw Error(msg);}
function available(o,now){return o&&!o.confirmed&&!o.change&&!o.cancelled&&o.expires>now;}
function phone(){
  const by=id=>document.getElementById(id);
  const data=JSON.parse(by('data').textContent);
  const show=t=>{by('message').textContent=t;};
  let image='',loading=false,uri='',sequence=0;
  function reset(){
    if(uri)URL.revokeObjectURL(uri);
    uri='';by('link').hidden=true;by('link').removeAttribute('href');
    by('edit').hidden=false;by('revise').hidden=true;by('result').hidden=true;show('');
  }
  by('revise').onclick=()=>{reset();by('decision').focus();};
  by('decision').onchange=by('amount').oninput=reset;
  by('file').onchange=async()=>{
    const seq=++sequence;
    by('preview').hidden=true;by('choose').textContent='사진 추가 ＋';
    reset();image='';loading=false;by('photo').hidden=true;by('photo').removeAttribute('src');
    const f=by('file').files[0];if(!f)return;
    loading=true;show('사진을 확인하고 있습니다.');
    try{
      if(!['image/jpeg','image/png'].includes(f.type)||f.size>12*1024*1024)throw Error();
      const pic=await createImageBitmap(f);
      if(seq!==sequence){pic.close();return;}
      const scale=Math.min(1,1600/Math.max(pic.width,pic.height)),canvas=document.createElement('canvas');
      canvas.width=Math.max(1,Math.round(pic.width*scale));canvas.height=Math.max(1,Math.round(pic.height*scale));
      canvas.getContext('2d').drawImage(pic,0,0,canvas.width,canvas.height);pic.close();
      image=canvas.toDataURL('image/jpeg',0.82);
      if(!image.startsWith('data:image/jpeg;base64,')||image.length>3000000)throw Error();
      by('photo').src=image;by('photo').hidden=false;
      by('preview').hidden=false;by('preview').open=true;by('choose').textContent='사진 바꾸기';
      show('영수증이 보이는지 확인하세요.');
    }catch{
      if(seq===sequence){image='';by('file').value='';show('12MB 이하 JPG 또는 PNG로 다시 선택하세요.');}
    }finally{if(seq===sequence)loading=false;}
  };
  if(data.live)by('prepare').textContent='내 PC에 보내기';
  by('prepare').onclick=async()=>{
    reset();
    if(loading)return show('사진을 읽은 뒤 다시 시도하세요.');
    if(Date.now()>=data.expires)return show('기한이 지났습니다. PC에서 다시 내보내세요.');
    const decision=by('decision').value,raw=by('amount').value;
    if(!decision)return show('검토 결과를 선택하세요.');
    if(raw&&!/^[1-9]\d{0,11}$/.test(raw))return show('영수증 금액을 원 단위 숫자로 적으세요.');
    const file=JSON.stringify({...data,decision,image,amount:raw?Number(raw):null});
    if(data.live){
      by('prepare').disabled=true;
      try{
        const res=await fetch('/answer',{method:'POST',headers:{'Content-Type':'application/json','X-Pair':data.live},
          redirect:'error',body:JSON.stringify({decision,image,amount:raw?Number(raw):null})});
        if(!res.ok)throw Error();
        by('edit').hidden=true;
        show('PC에 보냈습니다. 기한 안에 PC에서 확인해야 반영됩니다. 사진 원본을 보관하세요.');
      }catch{show('연결과 PC 수신 여부를 확인하세요. 필요하면 새 QR로 다시 연결하세요.');by('prepare').disabled=false;}
      return;
    }
    uri=URL.createObjectURL(new Blob([file],{type:'application/json'}));
    by('link').href=uri;by('link').download='solio-'+data.id+'.json';by('link').hidden=false;
    by('preview').open=false;
    by('edit').hidden=true;by('revise').hidden=false;
    const opinion=decision==='approve'?'견적 승인':'수정 필요';
    by('result').hidden=false;
    by('opinion').textContent=opinion;
    by('receipt').textContent=(raw?Number(raw).toLocaleString('ko-KR')+'원':'금액 미입력')+(image?'  /  사진 1장':'');
    show('파일을 본인 PC로 옮긴 뒤 솔리오의 휴대폰 메뉴에서 불러오세요. 고객에게는 전송되지 않습니다.');
    by('link').focus();
    by('link').scrollIntoView({block:'nearest'});
  };
  addEventListener('pagehide',reset);
}
function page(o,req){
  const escape=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  const nonce=randomBytes(16).toString('hex');
  const spec=JSON.stringify({type:'solio-review-1',id:o.id,version:o.version,nonce:req.nonce,expires:req.expires,live:req.live}).replaceAll('<','\\u003c');
  return '<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; '+(req.live?"connect-src 'self'; ":'')+'script-src \'nonce-'+nonce+'\'; img-src data:; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'">'+
    '<title>솔리오 | 내 견적 검토</title><style>'+
    '*{box-sizing:border-box}body{background:#0a0a0a;color:white;max-width:540px;margin:auto;padding:20px 22px;font:16px/1.5 system-ui,sans-serif;letter-spacing:-.025em;word-break:keep-all;overflow-wrap:anywhere}h1{font-size:21px;margin:0}'+
    'section{background:white;color:#111;margin:14px 0 20px;padding:14px 18px}section b{display:block;font:750 36px/1.2 system-ui;letter-spacing:-.05em;margin-bottom:8px}section details{margin-top:6px;font-size:13px;color:#555}section small{color:#555}small,p{color:#bbb}p{font-size:14px;margin:8px 0}'+
    'label{display:block;font-size:14px;color:#ccc}input,select,button,a{display:block;width:100%;margin:5px 0 12px;padding:10px;color:white;background:#171717;border:1px solid #444;border-radius:4px;font:16px/1.5 system-ui}button,a{font-weight:bold;background:white;color:#0a0a0a;text-align:center;text-decoration:none;border:0;padding:13px}'+
    '.upload{position:relative;display:flex;align-items:center;gap:12px;padding:12px 0;border-block:1px solid #444;margin-bottom:12px;cursor:pointer}.upload span{flex:1}.upload strong{color:white;font-size:15px}.upload:focus-within{outline:2px solid white}input[type=file]{position:absolute;width:1px;height:1px;opacity:0}'+
    'img{width:auto;max-width:100%;max-height:36vh}details:has(img){margin:8px 0 12px;font-size:14px}details:has(img[hidden]),[hidden]{display:none}summary{cursor:pointer}#link{background:white;color:#111}#prepare:has(~a:not([hidden])){background:transparent;color:#ccc;border:1px solid #555}</style>'+
    '<body><h1>내 견적 검토</h1><small>'+(req.live?'개인 Wi-Fi 전용입니다. 암호화되지 않으므로 민감한 사진은 보내지 마세요.':'사장님 전용입니다. 고객에게 보내지 마세요.')+'</small><section><b>'+
    o.amount.toLocaleString('ko-KR')+'원</b><strong>'+(o.lines?escape(require('./solio-studio-confirm.cjs').details(o)).replaceAll('\n','<br>'):escape(o.item)+' × '+o.count+'개')+'</strong><br>수령 '+escape(o.date)+' '+escape(o.time)+
    '<br><small>검토 기한 '+new Date(req.expires).toLocaleString('sv-SE',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'})+'</small><details><summary>주문 번호와 판</summary>'+o.id+' / '+o.version+'판</details></section>'+
    '<div id="edit"><label>검토 결과<select id="decision"><option value="">선택하세요</option><option value="approve">견적 승인</option><option value="revise">수정 필요</option></select></label>'+
    '<label class="upload"><span>영수증 사진 (선택)</span><strong id="choose">사진 추가 ＋</strong><input type="file" id="file" accept="image/jpeg,image/png" capture="environment"></label>'+
    '<details id="preview" hidden><summary>첨부한 영수증 확인</summary><img id="photo" hidden alt="영수증 미리 보기"></details>'+
    '<label>영수증 금액 (선택)<input type="text" inputmode="numeric" id="amount"></label><p>이 기기에서만 작성합니다. 예약이나 입금은 확정되지 않습니다.</p>'+
    '<button id="prepare">검토 파일 만들기</button></div>'+
    '<div id="result" hidden><style>#result{margin:30px 0 18px}#result h2{font-size:23px;letter-spacing:-.05em;font-weight:600;margin:0 0 20px}#result div{display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #333;padding:14px 0}#result svg{vertical-align:-5px;margin-right:9px}#message{margin-bottom:18px}#link{margin-top:26px}</style>'+
    '<h2><svg width="25" height="25" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="12" cy="12" r="10"/><path d="m7 12 3 3 7-7"/></svg>검토 파일이 준비됐습니다</h2>'+
    '<div><small>검토 의견</small><strong id="opinion"></strong></div><div><small>영수증</small><strong id="receipt"></strong></div></div>'+
    '<p id="message" role="status"></p><a id="link" hidden>검토 파일 저장</a>'+
    '<button id="revise" style="background:transparent;color:#ddd;font-weight:400" hidden>검토 내용 수정</button>'+
    '<script id="data" type="application/json" nonce="'+nonce+'">'+spec+'</script><script nonce="'+nonce+'">('+phone.toString()+')()</script></body></html>';
}
function modify(ctx,data,v,now,liveTicket){
  const o=data.orders.find(o=>o.id===v.id&&o.version===v.version);
  check(available(o,now));
  const state=data.daily.mobile??={};
  if(v.op==='export'){
    check(v.approved===true);
    const req={version:o.version,expires:Math.min(now+86400000,o.expires),nonce:randomBytes(24).toString('hex')};
    state[o.id]={...req,review:state[o.id]?.version===o.version?state[o.id].review:null};
    return {mobileHtml:page(o,req)};
  }
  const req=liveTicket||state[o.id];
  // 사진은 PC에서 미리보기와 별도 OCR에만 쓴다. 검토 저장에는 받지 않는다.
  check(!Object.hasOwn(v,'image'),'사진은 검토 기록에 포함할 수 없습니다.');
  check(req?.nonce&&req.version===o.version&&v.nonce===req.nonce&&v.expires===req.expires&&req.expires>now&&
    v.type==='solio-review-1'&&['approve','revise'].includes(v.decision));
  check(v.amount===null||Number.isSafeInteger(v.amount)&&v.amount>0&&v.amount<1e12,'영수증 금액을 원 단위로 확인하세요.');
  if(v.op==='preview')return {item:title(o),date:o.date,time:o.time,amount:o.amount};
  check(v.op==='accept'&&v.approved===true);
  state[o.id]={version:o.version,review:{decision:v.decision,amount:v.amount,at:now}};
  return {message:'사장님 검토를 저장했습니다. 고객 승인이나 결제, 지출 처리는 하지 않았습니다.'};
}
function view(ctx,data,now){
  return {orders:data.orders.filter(o=>!o.cancelled).map(o=>{
    const s=data.daily.mobile?.[o.id],same=s?.version===o.version;
    return {id:o.id,version:o.version,item:title(o),amount:o.amount,date:o.date,time:o.time,enabled:available(o,now),
      expires:same&&s.nonce&&s.expires>now?s.expires:null,review:same?s.review:null};
  })};
}
module.exports={view,modify,available,page};
