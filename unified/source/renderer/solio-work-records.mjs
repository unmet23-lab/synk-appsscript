import { h, T, btn, field, tick, para, rowTable, sub, acts, draftBox } from './solio-work-kit.mjs';
import { dayKo, won, quoteFrom, rowOf } from './solio-work-model.mjs';
import { billRead } from './solio-work-data.mjs';
import { fold } from './solio-work-supply.mjs';
import { hasNewQuote } from './solio-work-quote.mjs';

export function closeBox(c,code,month,report) {
  if (!report?.digest) return null;
  const {versions,changes,digest}=report,last=versions.at(-1);
  const key='close:'+code+':'+month+':'+digest, form=c.form(key,()=>({why:'',sure:false,previous:''}));
  const previous=versions.find(x=>String(x.version)===form.previous)||last;
  const same=last?.digest===digest;
  return h('section',{cls:'evs',key},sub(same?'확정한 내용과 같습니다':'정산서 확정'),
    last?[fold('past','보관한 정산서 '+versions.length+'판 보기',field(key+'|previous','확정한 정산서',String(previous.version),{options:versions.map(x=>[String(x.version),x.version+'판 / '+new Date(x.at).toLocaleDateString('ko-KR')])}),
      previous.reason?para(previous.reason,'tip'):null,
      draftBox({label:'보관한 '+previous.version+'판',text:previous.text},{do:'copyText',text:previous.text})),
      changes.length?[sub('최근 확정 후 달라진 내역'),...changes.slice(0,4).map(x=>para(x)),fold('changes','달라진 내역 '+(changes.length-4)+'건 더 보기',changes.slice(4).map(x=>para(x)))]:null]:para('확정한 뒤에도 지금 내역과 비교할 수 있습니다.','tip'),
    !same&&report.complete?[last?field(key+'|why','다시 확정하는 까닭',form.why,{max:80,wide:true}):null,
      tick(key+'|sure','이달 금액과 이월 내역을 대조했습니다',form.sure),
      acts(btn(last?'새 판으로 확정':'이번 달 정산 확정',{do:'closeMonth',code,month,key,digest,prior:versions.length},{off:!form.sure||!!last&&!form.why.trim()}))]:null);
}
const formOf=c=>c.form('d:library',()=>({query:'',stored:false,result:null}));
export function libraryBox(c) {
  const f=formOf(c), page=f.query===f.at&&f.stored===f.only?f.result:null;
  return h('section',{key:'library',cls:'evs'},sub('주문 검색과 장기 보관'),
    para('정산을 마친 주문을 이 PC에 따로 보관합니다. 자동 사본을 되돌려도 보관한 주문은 남습니다.','tip'),
    field('d:library|query','손님, 품목, 날짜, 금액 또는 주문 번호',f.query,{max:100,wide:true}),
    tick('d:library|stored','장기 보관한 기록만 보기',f.stored),
    acts(btn('주문 찾기',{do:'findOrders',offset:0})),
    page?[para(page.total?'검색 결과 '+page.total+'건':'일치하는 주문이 없습니다.'),
      ...page.rows.map((r,i)=>h('section',{key:r.stamp||r.id,cls:'evs'},
        rowTable([[r.code||'손님 미지정',(r.handed?'건넨 날 ':'약속일 ')+dayKo(r.date,c.w.today)],[r.item,won(r.amount)],[r.at?'보관본':'현재 주문',r.id.slice(-8)]]),
        acts(r.canKeep&&!r.saved?btn(r.kept?'바뀐 내용 보관':'장기 보관하기',{do:'preserve',i},{small:true}):null,
          btn('새 견적으로 열기',{do:'useRecord',i},{small:true})),
        r.saved?para('장기 보관함에 저장됨','tip'):null)),
      h('div',{key:'pages',cls:'do'},page.offset?btn('이전 결과',{do:'findOrders',offset:Math.max(0,page.offset-25)},{key:'prev'}):null,
        page.total>page.offset+25?btn('다음 결과',{do:'findOrders',offset:page.offset+25},{key:'next'}):null)]:null);
}
async function read(c,offset){
  const f=formOf(c),{query,stored}=f,shop=c.w.shop;
  const {response}=await c.daily('ledger',{op:'findOrders',query,stored,offset});
  if(c.w.shop===shop&&f===formOf(c))Object.assign(f,{result:response,at:query,only:stored});
}
function openQuote(c,key,source){
  const form='q:'+key;
  const draft=c.forms[form];
  if(key==='new'&&hasNewQuote(c))return c.say('먼저 새 견적에서 작성 중인 견적을 마치거나 「모두 비우기」를 눌러 주세요.','bad');
  // 그림과 단추로만 채운 내용도 지킨다. 지난 견적의 가격 확인이나 추천 시간은 다시 받는다.
  const resume=key!=='new'&&draft;
  if(resume){draft.ask=null;draft.slots=null;}
  else c.drop(form);
  c.tab('orders');c.pick(key);
  if(resume){c.focusField(form+'|date');return;}
  const f=c.forms[form];
  if(f){Object.assign(f,source,{ask:null,miss:'',note:null,lock:''});c.draw();c.focusField(form+'|date');}
}
export const recordActs={
  async closeMonth(c,a){
    const f=c.forms[a.key];
    if(!f?.sure)return;
    const ok=await c.run(()=>c.daily('ledger',{op:'closeMonth',code:a.code,month:a.month,digest:a.digest,reason:f.why,prior:a.prior,approved:true},{again:false}),'정산서를 보관했습니다.');
    if(ok){c.drop(a.key);await billRead(c,a.code);}
  },
  findOrders:(c,a)=>c.run(()=>read(c,a.offset)),
  preserve:(c,a)=>c.run(async()=>{
    const page=formOf(c).result,r=page.rows[a.i];
    await c.daily('ledger',{op:'preserve',id:r.id,version:r.version,approved:true},{again:false,look:w=>w.rows.find(x=>x.id===r.id)});
    await read(c,page.offset);
  },'장기 보관함에 사본을 남겼습니다.'),
  useRecord(c,a){
    const r=formOf(c).result.rows[a.i],q=quoteFrom(r.quote);
    // 품목과 단가, 조건만 옮긴다. 지난 가격이 그대로 남아 있음을 견적 화면이 말하도록 past에 담는다
    openQuote(c,'new',{...q,date:'',time:'',source:'직접 접수',past:{code:r.code,date:r.date,amount:r.amount,price:q.price}});
  },
  startMonthly(c,a){
    const row=rowOf(c.w,a.key),m=row?.monthly;
    if(m&&!m.used)openQuote(c,'monthly:'+m.date.slice(0,7)+':'+row.id,{date:m.date,time:m.time,cycleDate:m.date});
  }
};
