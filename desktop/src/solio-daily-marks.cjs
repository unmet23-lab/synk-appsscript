'use strict';
// 이번 달 주문으로 받은 돈, 가게가 처음 해낸 날, 일마다의 셈(2026-12-23). 오늘 화면의 끝낸 순간과 선반(renderer/solio-today-deck.mjs)이 읽는다.
// 날은 주문 장부의 기록에서만 센다. 하지 않은 일은 세지 않고, 되돌리거나 고치면 함께 바뀐다.
// 주문은 120건까지라 지난 것을 지워 정리한다. 그때 처음 해낸 날까지 잃지 않게, 지우는 그 주문이 알던 날만 따로 적어 둔다(daily.firsts).
// 남아 있는 주문의 날은 적어 두지 않는다. 뒤에 고치면 하지 않은 일의 날이 남기 때문이다
const {hash,localDay}=require('./solio-ops-sources.cjs');
const {validDay}=require('./solio-order-shop.cjs');
const plain=x=>x&&typeof x==='object'&&!Array.isArray(x)?x:{};
const isDay=d=>typeof d==='string'&&validDay(d);
const dayOf=ms=>Number.isFinite(ms)&&ms>0?localDay(new Date(ms)):'';
const sorted=days=>days.filter(isDay).sort(),first=days=>sorted(days)[0]||'';
/* 지운 주문의 손님이 다시 왔는지 알아볼 표. 손님 코드를 그대로 남기지 않는다.
   코드는 등록한 손님에게서만 붙고 손님을 지우면 표도 지우므로(forget), 표는 등록한 손님 수(250명까지)를 넘지 않는다 */
const tag=code=>hash('다시 온 손님 '+code).slice(0,12);
/* 받은 돈을 적는 일. 돌려드린 것(refundPart, closeRest, excess)은 받은 날을 지우지 않는다 */
const TAKE=['payment','deposit','correct'];
/* 날의 묶음. quote, hand, paid는 견적을 보내고 건네고 받은 처음 날이고 back은 같은 손님이 두 번째로 예약을 확정한 처음 날이다.
   books는 예약을 확정한 날 가운데 이른 열, codes는 손님 표마다 처음 확정한 날이다 */
const NONE={quote:'',hand:'',paid:'',back:'',books:[],codes:{}};
/* 묶음 둘을 하나로 합친다. 어느 차례로 합쳐도 답이 같다. 같은 손님이 양쪽에 있으면 둘 가운데 뒤의 날이 다시 주문한 날이다 */
function join(a,b){
  const codes={...a.codes},again=[];
  for(const [t,d] of Object.entries(b.codes)){const [one,two]=sorted([codes[t],d]);codes[t]=one;again.push(two);}
  return {quote:first([a.quote,b.quote]),hand:first([a.hand,b.hand]),paid:first([a.paid,b.paid]),back:first([a.back,b.back,...again]),books:sorted([...a.books,...b.books]).slice(0,10),codes};
}
/* 주문 하나가 아는 날. r은 장부가 낸 줄(ledger.view)이다 */
function daysOf(o,r){
  // 받은 돈을 0원으로 고쳤으면 그 앞에 적은 입금은 없던 일이다. 그 뒤에 받은 것부터 본다
  const took=r.history.filter(h=>TAKE.includes(h.op)),from=took.findLastIndex(h=>!h.after)+1;
  // 예약을 확정한 날로 센다. 확정한 때를 적지 않던 판의 주문은 그 견적을 만든 날이다
  const book=r.confirmed?dayOf(o.confirmedAt||o.issuedAt):'';
  return {...NONE,quote:dayOf(r.sentAt),
    // 일부를 먼저 건넨 주문은 처음 건넨 그날이다. 남은 것을 하지 않기로 하고 닫은 날(done)은 건넨 날이 아니다
    hand:r.delivered?first([...(r.parts||[]).map(p=>p.date),...(r.closed?[]:[r.done])]):'',
    paid:first(took.slice(from).filter(h=>h.after>(h.before??0)).map(h=>h.date)),
    books:book?[book]:[],codes:book&&r.code?{[tag(r.code)]:book}:{}};
}
/* 적어 둔 묶음을 읽는다. 깨진 값은 없는 것으로 본다 */
function read(was){
  const own=plain(was);
  return {quote:first([own.quote]),hand:first([own.hand]),paid:first([own.paid]),back:first([own.back]),books:Array.isArray(own.books)?sorted(own.books).slice(0,10):[],
    codes:Object.fromEntries(Object.entries(plain(own.codes)).filter(([t,d])=>/^[0-9a-f]{12}$/.test(t)&&isDay(d)))};
}
/* 적어 둘 꼴. 빈 칸은 적지 않고, 남길 것이 없으면 null이다 */
const write=all=>{const out=Object.entries(all).filter(([,v])=>v&&(typeof v!=='object'||Object.keys(v).length));return out.length?Object.fromEntries(out):null;};
/* 장부에 남아 있는 주문들이 아는 날 */
const known=(data,rows)=>{const made=new Map(data.orders.map(o=>[o.id,o]));return rows.filter(r=>made.has(r.id)).map(r=>daysOf(made.get(r.id),r));};
/* 주문과 정해 둔 일마다 해낸 것의 셈. 열쇠는 「종류:번호」이고 0이면 싣지 않는다.
   다른 방에 다녀온 사이에 카드가 없어졌을 때, 화면은 이 셈이 늘었는지로만 그 일을 정말 끝냈는지 안다(renderer/solio-today-done.mjs).
   앞뒤를 견주기만 하므로 단위는 종류마다 달라도 된다: hand는 건넸다고 적은 횟수, money는 오늘 받았다고 적은 돈, send와 book은 오늘 보내고 확정한 때,
   quiet는 다시 연락했는지, eve는 받는 날을 앞두고 약속을 확인했는지, job은 오늘 끝냈는지, cash는 실제로 들어오고 나갔다고 적은 일정의 수다.
   돈만은 오늘 적은 것이 있으면 0이나 음수여도 싣는다. 앞서 잘못 적은 돈을 오늘 0원으로 바로잡으면 음수이고, 그 뒤에 진짜 받은 돈은 거기서부터 는다 */
function tasks(data,rows,today){
  const out={},made=new Map(data.orders.map(o=>[o.id,o])),on=ms=>dayOf(ms)===today;
  const put=(kind,id,n)=>{if(n>0)out[kind+':'+id]=n;};
  for(const r of rows){
    const o=made.get(r.id),log=r.history||[],gave=log.filter(h=>h.op==='deliver');
    // 취소한 주문은 그 앞에 받은 돈이 있어도 해낸 일이 아니다
    if(!o||o.cancelled)continue;
    // 나눠 건넨 줄에는 적은 때가 없어 횟수로 센다. 남은 것을 하지 않기로 닫은 것은 건넨 것이 아니고, 예전에 다 건넨 주문은 싣지 않는다
    if(!r.delivered||gave.some(h=>on(h.at)))put('hand',r.id,(r.parts||[]).length+gave.length);
    const took=log.filter(h=>TAKE.includes(h.op)&&on(h.at));
    if(took.length)out['money:'+r.id]=took.reduce((n,h)=>n+h.after-(h.before??0),0);
    put('send',r.id,on(r.sentAt)?r.sentAt:0);
    put('quiet',r.id,r.follow==='done'?1:0);
    put('eve',r.id,r.eve==='done'?1:0);
    put('book',r.id,Math.max(0,...[r.confirmed?o.confirmedAt:0,...(r.changes||[]).map(c=>c.at)].filter(on)));
  }
  for(const r of data.daily.routine||[])put('job',r.id,r.last===today?1:0);
  put('cash','cash',(data.daily.finance?.events||[]).filter(e=>e.actual).length);
  return out;
}
function marks(data,rows,today){
  const month=today.slice(0,7);
  // 잔고 기준일 앞의 기록을 정리했으면 그달에 지운 합계(cleared)를 더한다
  const {cleared}=data.daily.finance||{},got=(data.daily.receipts||[]).reduce((n,e)=>n+(String(e.date).startsWith(month)&&Number.isSafeInteger(e.delta)?e.delta:0),cleared?.month===month&&Number.isSafeInteger(cleared.sum)?cleared.sum:0);
  const {books,codes,...days}=known(data,rows).reduce(join,read(data.daily.firsts));
  return {got:Math.max(0,got),firsts:write({...days,ten:books[9]})??{},did:tasks(data,rows,today)};
}
/* 주문의 기록이 사라지기 바로 앞에 불러 새로 적을 것(daily.firsts)을 받는다. 지우는 주문(gone)이면 그 주문이 아는 날을 모두,
   바꾼 조건으로 갈아 끼우거나 다시 만드는 견적이면 지워질 보낸 날만 합친다 */
function hold(data,rows,id,gone){
  const [d=NONE]=known(data,rows.filter(r=>r.id===id));
  return write(join(read(data.daily.firsts),gone?d:{...NONE,quote:d.quote}));
}
/* 손님을 지우기 바로 앞에 부른다. 그 손님의 표를 버려, 같은 이름을 다른 손님에게 다시 써도 앞 손님과 섞이지 않는다.
   그 손님이 이미 다시 주문한 날은 가게가 해낸 일이라 남긴다 */
function forget(data,rows,code){
  const own=tag(code),{codes:{[own]:was,...codes},...days}=read(data.daily.firsts);
  const {back}=known(data,rows.filter(r=>r.code===code)).reduce(join,{...NONE,codes:was?{[own]:was}:{}});
  return write({...days,back:first([days.back,back]),codes});
}
/* 다른 자리에 적어 둔 가게를 옮겨 올 때 두 자리에 남겨 둔 것을 합친다 */
const both=(a,b)=>write(join(read(a),read(b)));
module.exports={marks,hold,forget,both};
