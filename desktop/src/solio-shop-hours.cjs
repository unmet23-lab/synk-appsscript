'use strict';
// 가게의 영업시간(2026-12-24). 여닫는 시각, 쉬는 날, 준비에 걸리는 시간, 하루에 받을 수 있는 수량을 회원마다 한 벌만 둔다.
// 가게 업무의 「영업시간」과 견적 비서의 시간표, 공방 기준의 준비시간이 이 파일 하나를 읽고 적는다. 어느 쪽에서 고쳐도 같은 값이 보인다.
// 받을 수 있는 때를 재는 곳(되는 시간, 메일로 온 주문, 견적 비서의 주문 정리)은 모두 「이름: 값」 줄을 읽으므로, 저장한 값도 그 줄로 바꿔 canon.hours에 싣는다.
// 예전처럼 내 가게 정보의 「가격 구조」에 적어 둔 줄이나 업무 폴더의 표는 여기에 저장한 것이 없을 때만 본다(solio-order-shop.cjs의 savedRule).
// - 저장: userData/SolioShopHours/m-<회원 번호 SHA-256>.json. 쓰기는 임시 파일 + rename이고 회원마다 한 줄 차례다.
const {createHash}=require('node:crypto');
const {validDay}=require('./solio-order-shop.cjs');
const {fail,createLogin,memberBase,readMemberJson,writeAtomic,createLine,fsp}=require('./solio-member-file.cjs');
const NAMES=Object.freeze({open:'영업시간',off:'휴무일',lead:'최소 준비시간',day:'하루 제작 한도'});
const WEEK='일월화수목금토';
const clock=s=>typeof s==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s);
const whole=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const ensure=(ok,message)=>{if(!ok)throw Error(message);};
const uniq=list=>[...new Set(list)];
/* 저장할 값. 준비시간만 비워 둘 수 있다(견적 비서의 시간표에는 그 칸이 없다). 지난 쉬는 날은 버린다 */
function check(v,today=''){
  ensure(v&&typeof v==='object'&&!Array.isArray(v),'영업시간을 다시 확인하세요.');
  const {open,close,closed=[],holidays=[],leadHours=null,dayLimit}=v;
  ensure(clock(open)&&clock(close),'여는 시각과 닫는 시각을 적어 주세요.');
  ensure(open<close,'닫는 시각은 여는 시각보다 늦어야 합니다. 자정을 넘겨 여는 가게는 23:59로 적어 주세요.');
  ensure(Array.isArray(closed)&&closed.length<=7&&closed.every(n=>whole(n,0,6))&&uniq(closed).length<7,'쉬는 요일을 다시 확인하세요. 하루는 열어야 합니다.');
  ensure(Array.isArray(holidays)&&holidays.length<=180&&holidays.every(d=>typeof d==='string'&&validDay(d)),'따로 쉬는 날을 다시 확인하세요.');
  ensure(leadHours===null||whole(leadHours,0,720),'준비에 걸리는 시간은 720시간까지 적을 수 있습니다.');
  ensure(whole(dayLimit,1,9999),'하루에 받을 수 있는 수량을 1부터 9,999 사이로 적어 주세요.');
  const days=uniq(holidays).filter(d=>!today||d>=today).sort();
  ensure(days.length<=90,'따로 쉬는 날은 90일까지 적을 수 있습니다.');
  return {open,close,closed:uniq(closed).sort((a,b)=>a-b),holidays:days,leadHours,dayLimit};
}
/* 쓸 수 있는 값인가. 저장한 적이 없으면 null이고, 파일을 읽지 못했으면 {unavailable:true}다 */
const usable=h=>h&&!h.unavailable?h:null;
/* 저장한 값을 읽는 곳들이 아는 줄로 바꾼다. 읽지 못한 파일은 규칙이 없는 것처럼 지나가지 않게 확인할 줄로 세운다 */
function lines(h){
  if(!h)return '';
  if(h.unavailable)return NAMES.open+': 확인 필요';
  const off=[...h.closed.map(n=>WEEK[n]+'요일'),...h.holidays];
  return [NAMES.open+': '+h.open+'~'+h.close,NAMES.off+': '+(off.join(', ')||'없음'),
    ...(h.leadHours===null?[]:[NAMES.lead+': '+h.leadHours+'시간']),NAMES.day+': '+h.dayLimit+'개'].join('\n');
}
const withHours=(canon,h)=>canon&&h?{...canon,hours:lines(h)}:canon;
/* 견적 비서의 공방 기준에도 준비시간이 있다. 영업시간에 적은 것이 있으면 그것이 먼저다. 0시간은 바로 된다는 뜻이라 기준이 없는 것과 같다 */
const withLead=(rules,h)=>rules&&usable(h)&&h.leadHours!==null?{...rules,leadHours:h.leadHours||null}:rules;
/* 읽었던 값(seen)이 파일에 그대로 있을 때만 next로 바꾼다. save에 넘기면 적을 차례가 온 뒤에 견주므로, 읽고 나서 적을 때까지 다른 창이 고친 것을 덮지 않는다.
   읽지 못한 파일은 새로 적어 살린다 */
const swap=(seen,next,stale)=>now=>{if(JSON.stringify(now)!==JSON.stringify(usable(seen)))throw stale();return next;};
/* 그때 가게가 쉬는가 */
const shuts=(h,date,time)=>!!usable(h)&&(h.closed.includes(new Date(date).getUTCDay())||h.holidays.includes(date)||time<h.open||time>=h.close);
/* 견적 비서 시간표의 꼴. 두 곳의 칸이 이름만 다르고 뜻은 같다 */
const toSlots=h=>({open:h.open,close:h.close,limit:h.dayLimit,closed:[...h.closed],holidays:[...h.holidays]});
const fromSlots=(s,leadHours=null)=>({open:s.open,close:s.close,closed:[...s.closed],holidays:[...s.holidays],leadHours,dayLimit:s.limit});

function createShopHours({userData,getAuthState,io=fsp}){
  const login=createLogin(getAuthState),base=memberBase(io,userData,'SolioShopHours'),queue=createLine();
  async function load(held){
    const raw=await readMemberJson(io,base,held.id);
    if(!login.same(held))throw fail('AUTH_CHANGED');
    if(raw===null)return null;
    try{ensure(raw.v===1);return check(raw);}catch{throw fail('BROKEN');}
  }
  return {
    /* 아직 저장한 적이 없으면 null, 로그인이 없거나 파일을 읽지 못하면 {unavailable:true}. 못 읽은 것을 저장한 적 없는 것으로 넘기지 않는다 */
    async snapshot(){
      try{const held=login.login();return held?await load(held):{unavailable:true};}catch{return {unavailable:true};}
    },
    /* value는 적을 값이거나, 지금 적혀 있는 값(없거나 읽지 못하면 null)을 받아 적을 값을 내는 함수다 */
    save(value,today){
      const held=login.login();
      if(!held)return Promise.reject(fail('AUTH_CHANGED'));
      return queue(held.id,async()=>{
        const now=typeof value==='function'?await load(held).catch(e=>{if(e.code==='AUTH_CHANGED')throw e;return null;}):null;
        const saved=check(typeof value==='function'?value(now):value,today);
        await writeAtomic(io,base,held.id,JSON.stringify({v:1,...saved}),()=>login.same(held),null,true);
        return saved;
      });
    },
  };
}

/* 견적 비서의 장부(store)를 저장한 영업시간과 한 벌로 보이게 감싼다. 보일 때는 시간표와 준비시간만 저장한 값으로 바꾸고, 거기서 고치면 영업시간 파일에도 적는다.
   판 번호 뒤에는 지금 값의 표시를 붙인다. 창을 열어 둔 사이 가게 업무에서 고쳤으면 그 창의 낡은 값으로 덮지 않고 새로 읽게 한다(STALE) */
function shareHours(store,h,save){
  const {problem,shape}=require('./estimate-chat-rules.cjs'),{slot}=require('./estimate-shop-planning.cjs');
  const mark=v=>v?'~'+createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0,12):'';
  const own=usable(h),lead=own&&own.leadHours!==null?own.leadHours||null:undefined;
  const moved=rules=>lead!==undefined&&rules.leadHours!==lead;
  function read(){
    // 영업시간을 읽지 못했으면 공방 기준에 남은 옛 준비시간을 대신 내놓지 않는다
    if(h&&!own)throw problem('STORE');
    return store.snapshot();
  }
  function snapshot(){
    const rules=read();
    // 준비시간을 마지막으로 고친 곳이 가게 업무면, 여기의 되돌리기는 그 앞의 다른 값으로 간다. 그래서 막는다
    return moved(rules)?{...rules,leadHours:lead,canUndo:false,revision:rules.revision+mark(h)}:rules;
  }
  async function change(name,input,valid){
    const rules=read(),{revision,freeLetters}=rules,far=moved(rules),seen={leadHours:far?lead:rules.leadHours,freeLetters};
    // 비어 있던 준비시간을 이번에 처음 채우면 적어 둔다. 0시간(바로 된다)과 달라서, 되돌릴 때 0으로 적으면 예전에 적어 둔 준비시간 줄까지 가린다. 영업시간을 아직 저장하지 않았을 때 채운 것도 같다
    if(name==='chatSave'&&(own||seen).leadHours===null&&input?.leadHours!=null&&input.leadHours!==seen.leadHours)seen.blank=true;
    if(far&&input?.revision!==revision+mark(h))throw problem('STALE');
    if(far&&name==='chatUndo')throw problem('UNDO');
    // 준비시간을 고쳤을 때만 영업시간 파일에도 적는다. 공방 기준은 파일에 적힌 다음에야 확정되므로, 한쪽만 바뀐 채 남지 않는다(estimate-chat-rules.cjs의 also).
    // 기준을 지우면 준비시간을 두지 않겠다는 뜻이다. 처음부터 적지 않은 가게는 그대로 비워 둔다
    // 그사이 다른 창에서 준비시간을 고쳤거나 파일을 다시 읽지 못하면, 읽어 둔 옛 값으로 덮지 않고 새로 읽게 한다
    const put=(from,to)=>save(now=>{if(now?.leadHours!==from)throw problem('STALE');return {...now,leadHours:to};});
    let wrote=null;
    try{
      return await store.change(name,far?{...input,revision}:input,valid,seen,(next,blank)=>
        !own||(blank?own.leadHours===null:next.leadHours===seen.leadHours||next.leadHours===(own.leadHours||null))?null:
          put(own.leadHours,blank?null:next.leadHours??0).then(saved=>{wrote=saved;}));
    }catch(e){
      // 다른 창이 장부를 읽는 중이라 확정하지 못했으면, 먼저 적은 영업시간도 저장 전으로 되돌린다
      if(wrote)await put(wrote.leadHours,own.leadHours).catch(()=>{});
      throw e;
    }
  }
  async function book(x,valid,ui){
    const cut=typeof x?.revision==='string'?x.revision.indexOf('~'):-1;
    let ask=cut<0?x:{...x,revision:x.revision.slice(0,cut)},now=h;
    if(x?.op==='setHours'){
      if(!shape(x,['op','revision','hours']))throw problem('VALUE');
      if((cut<0?'':x.revision.slice(cut))!==mark(h))throw problem('STALE');
      // 영업시간 파일에 적힌 다음에 장부의 시간표를 고친다. 거꾸로 하면 파일에 적지 못했을 때 견적 비서의 시간표만 바뀐 채 남는다.
      // 장부가 그사이 바뀌었거나 읽을 수 없으면 파일에도 적지 않는다
      const seen=await store.book({op:'read'},valid,ui);
      if(seen.planning.bad)throw problem('STORE');
      if(seen.revision!==ask.revision)throw problem('STALE');
      let first=null,next;
      if(!own)try{first=store.snapshot().leadHours;}catch{}
      try{next=check(fromSlots(x.hours,own?own.leadHours:first),seen.today);}catch{throw problem('VALUE');}
      now=await save(swap(h,next,()=>problem('STALE')),seen.today);
      ask={...ask,hours:toSlots(now)};
    }
    const view=await store.book(ask,valid,ui);
    if(!view?.planning||!now&&x.op!=='trySlot')return view;
    const shown={...view,revision:view.revision+mark(now)};
    if(view.planning.bad)return shown;
    if(now)shown.planning={...view.planning,hours:usable(now)?toSlots(now):null};
    // 시간표와 제작 시간만 보면 준비시간보다 이른 때도 된다고 답한다. 가게 업무처럼 저장한 준비시간도 함께 본다
    if(x.op==='trySlot')shown.slot=slot(shown,x,(own?.leadHours??store.snapshot().leadHours??0)*60);
    return shown;
  }
  return {...store,snapshot,change,book};
}
module.exports={NAMES,WEEK,check,usable,lines,withHours,withLead,swap,shuts,toSlots,fromSlots,createShopHours,shareHours};
