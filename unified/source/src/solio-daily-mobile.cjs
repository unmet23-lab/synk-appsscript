'use strict';
const {randomBytes}=require('node:crypto');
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
  }
  by('decision').onchange=by('amount').oninput=reset;
  by('file').onchange=async()=>{
    const seq=++sequence;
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
      by('photo').src=image;by('photo').hidden=false;show('영수증이 보이는지 확인하세요.');
    }catch{
      if(seq===sequence){image='';by('file').value='';show('12MB 이하 JPG 또는 PNG로 다시 선택하세요.');}
    }finally{if(seq===sequence)loading=false;}
  };
  by('prepare').onclick=()=>{
    reset();
    if(loading)return show('사진을 읽은 뒤 다시 시도하세요.');
    if(Date.now()>=data.expires)return show('기한이 지났습니다. PC에서 다시 내보내세요.');
    const decision=by('decision').value,raw=by('amount').value;
    if(!decision)return show('검토 결과를 선택하세요.');
    if(raw&&!/^[1-9]\d{0,11}$/.test(raw))return show('영수증 금액을 원 단위 숫자로 적으세요.');
    const file=JSON.stringify({...data,decision,image,amount:raw?Number(raw):null});
    uri=URL.createObjectURL(new Blob([file],{type:'application/json'}));
    by('link').href=uri;by('link').download='solio-'+data.id+'.json';by('link').hidden=false;
    show('아래 파일을 저장해서 본인 PC로 옮기세요. 사진이 있으면 파일에 포함됩니다.');
  };
  addEventListener('pagehide',reset);
}
function page(o,req){
  const escape=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  const nonce=randomBytes(16).toString('hex');
  const spec=JSON.stringify({type:'solio-review-1',id:o.id,version:o.version,nonce:req.nonce,expires:req.expires}).replaceAll('<','\\u003c');
  return '<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'nonce-'+nonce+'\'; img-src data:; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'">'+
    '<title>솔리오 | 내 견적 검토</title><style>*{box-sizing:border-box}body{background:#0a0a0a;color:white;max-width:540px;margin:auto;padding:25px;font:16px/1.6 system-ui,sans-serif;overflow-wrap:anywhere}h1{font-size:25px}section{border-block:1px solid #444;padding:16px 0;margin:14px 0}small,p{color:#ccc}input,select,button,a{display:block;max-width:100%;width:100%;margin:6px 0 16px;padding:12px;color:inherit;background:#181818;border:1px solid #666;font:inherit}button,a{font-weight:bold;background:#fff;color:#080808;text-align:center}img{width:100%}[hidden]{display:none}</style>'+
    '<body><strong>SOLIO</strong><h1>내 견적 검토</h1><small>사장님 전용입니다. 고객에게 보내지 마세요.</small><section><strong>'+
    escape(o.item)+' × '+o.count+'개</strong><br>'+escape(o.date)+' '+escape(o.time)+'<br>'+o.amount.toLocaleString('ko-KR')+
    '원<br><small>'+o.id+' / '+o.version+'판<br>검토 기한 '+new Date(req.expires).toLocaleString('ko-KR')+'</small></section>'+
    '<label>검토 결과<select id="decision"><option value="">선택하세요</option><option value="approve">견적 승인</option><option value="revise">수정 필요</option></select></label>'+
    '<label>영수증 촬영 (선택)<input type="file" id="file" accept="image/jpeg,image/png" capture="environment"></label><img id="photo" hidden alt="영수증 미리 보기">'+
    '<label>영수증 금액 (선택)<input type="text" inputmode="numeric" id="amount"></label><p>이 기기에서만 작성합니다. 예약이나 입금은 확정되지 않습니다.</p>'+
    '<button id="prepare">검토 파일 만들기</button><p id="message" role="status"></p><a id="link" hidden>검토 파일 저장</a>'+
    '<script id="data" type="application/json" nonce="'+nonce+'">'+spec+'</script><script nonce="'+nonce+'">('+phone.toString()+')()</script></body></html>';
}
function modify(ctx,data,v,now){
  const o=data.orders.find(o=>o.id===v.id&&o.version===v.version);
  check(available(o,now));
  const state=data.daily.mobile??={};
  if(v.op==='export'){
    check(v.approved===true);
    const req={version:o.version,expires:Math.min(now+86400000,o.expires),nonce:randomBytes(24).toString('hex')};
    state[o.id]={...req,review:state[o.id]?.version===o.version?state[o.id].review:null};
    return {mobileHtml:page(o,req)};
  }
  const req=state[o.id];
  // 사진은 PC에서 미리보기와 별도 OCR에만 쓴다. 검토 저장에는 받지 않는다.
  check(!Object.hasOwn(v,'image'),'사진은 검토 기록에 포함할 수 없습니다.');
  check(req?.nonce&&req.version===o.version&&v.nonce===req.nonce&&v.expires===req.expires&&req.expires>now&&
    v.type==='solio-review-1'&&['approve','revise'].includes(v.decision));
  check(v.amount===null||Number.isSafeInteger(v.amount)&&v.amount>0&&v.amount<1e12,'영수증 금액을 원 단위로 확인하세요.');
  if(v.op==='preview')return {item:o.item,date:o.date,time:o.time,amount:o.amount};
  check(v.op==='accept'&&v.approved===true);
  state[o.id]={version:o.version,review:{decision:v.decision,amount:v.amount,at:now}};
  return {message:'사장님 검토를 저장했습니다. 고객 승인이나 결제, 지출 처리는 하지 않았습니다.'};
}
function view(ctx,data,now){
  return {orders:data.orders.filter(o=>!o.cancelled).map(o=>{
    const s=data.daily.mobile?.[o.id],same=s?.version===o.version;
    return {id:o.id,version:o.version,item:o.item,amount:o.amount,date:o.date,time:o.time,enabled:available(o,now),
      expires:same&&s.nonce&&s.expires>now?s.expires:null,review:same?s.review:null};
  })};
}
module.exports={view,modify};
