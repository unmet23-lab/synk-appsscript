'use strict';
const get=s=>document.querySelector(s);
function fail(text){get('article').hidden=true;get('#status').textContent=text;}
window.addEventListener('hashchange',()=>location.reload());
async function show(){
  const encoded=location.hash.slice(1);
  if(!/^[a-zA-Z0-9_-]{1,3000}$/.test(encoded))throw Error();
  const bytes=Uint8Array.from(atob(encoded.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
  const o=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
  if(!/^[a-f0-9]{16}$/.test(o.id)||![o.amount,o.count,o.version,o.price,o.expires].every(n=>Number.isSafeInteger(n)&&n>0)||
    !Number.isInteger(o.rate)||o.rate<0||o.rate>100||o.count>999||o.amount>1e12||o.amount!==Math.round(o.price*o.count*(100+o.rate)/100)||
    !/^\d{4}-\d\d-\d\d$/.test(o.date)||!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(o.time)||
    typeof o.item!=='string'||!o.item.trim()||o.item.length>48||typeof o.terms!=='string'||o.terms.length>180||
    typeof o.image!=='string'||o.image.length>240||!Number.isFinite(new Date(o.expires).getTime()))throw Error();
  const check=()=>{
    if(Date.now()<o.expires)return true;
    fail('회신 기한이 지났습니다. 가게에 최신 견적을 요청하세요.');return false;
  };
  if(!check())return;
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(encoded));
  const mark=Array.from(new Uint8Array(digest).slice(0,16),b=>b.toString(16).padStart(2,'0')).join('');
  get('#item').textContent=o.item;
  get('#identity').textContent=o.id+' / '+o.version+'판';
  get('#status').textContent=new Date(o.expires).toLocaleString('ko-KR')+'까지 회신해 주세요.';
  for(const [key,value] of [['수령',o.date+' '+o.time],['수량',o.count+'개'],['개당 금액',o.price.toLocaleString('ko-KR')+'원'],['급행료',o.rate+'%'],['총 금액',o.amount.toLocaleString('ko-KR')+'원']]){
    const dt=document.createElement('dt'),dd=document.createElement('dd');
    dt.textContent=key;dd.textContent=value;get('dl').append(dt,dd);
  }
  get('#terms').textContent=o.terms;
  if(o.image){
    const u=new URL(o.image);
    if(u.protocol!=='https:'||u.username||u.password||u.hash||u.search)throw Error();
    const link=get('#image');link.href=u.href;link.textContent='외부 시안 열기 ('+u.hostname+')';link.hidden=false;
  }
  function select(change){
    if(!check())return;
    get('section').hidden=false;get('label').hidden=!change;
    function update(){
      const value=get('input').value.trim();
      get('#copied').textContent='';
      get('#copy').disabled=change&&!value;
      get('textarea').value=change&&!value?'':'솔리오 '+(change?'수정 요청':'조건 확인')+' '+o.id+' '+o.version+'판\n'+mark+(change?'\n내 요청  '+value:'');
    }
    get('input').oninput=update;update();if(change)get('input').focus();
    get('section').scrollIntoView({block:'nearest'});
  }
  get('#ok').onclick=()=>select(false);
  get('#edit').onclick=()=>select(true);
  get('#copy').onclick=async()=>{
    if(!check())return;
    try{await navigator.clipboard.writeText(get('textarea').value);get('#copied').textContent='복사했습니다. 원래 대화에 붙여 넣어 보내세요.';}
    catch{get('textarea').select();get('#copied').textContent='위 내용을 직접 복사하세요.';}
  };
  get('article').hidden=false;
  setInterval(check,30000);
}
show().catch(()=>fail('견적을 읽을 수 없습니다. 받은 링크 전체를 다시 열어 주세요.'));
