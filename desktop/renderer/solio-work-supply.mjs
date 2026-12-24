import {h,T,btn,field,icon,tick,para,rowTable,sub,acts,draftBox} from './solio-work-kit.mjs';
import {dayKo,dayShort,josa,num,qty,sayDays,whenKo} from './solio-work-model.mjs';

/* 길어지는 지난 기록은 접어 두고 누르면 편다. 다시 그려도 펴 둔 채로 남는다 */
export const fold=(key,label,...kids)=>{
  const rows=kids.flat(9).filter(Boolean);
  return rows.length?h('details',{key:'fold:'+key,style:{'margin-top':'10px'}},
    h('summary',{cls:'b sm tx',style:{cursor:'pointer'}},h('span',null,T(label)),icon('down')),rows):null;
};

const key=x=>'lot:'+x.ref+':'+(x.batches?.length||0);
const lot=(c,x)=>c.form(key(x),()=>({qty:'',bad:'0',posted:false,sure:false}));
const copy=text=>({do:'copyText',text,ok:'글을 복사했습니다. 보내기 전에 수량과 날짜를 확인하세요.'});
// 장부에서 받는 정수 열 자리와 소수 세 자리까지. 천 단위로 정확히 나눈 쉼표만 뗀다.
function quantityText(s){
  const raw=String(s??'').trim();
  if(raw.includes(',')&&!/^\d{1,3}(?:,\d{3})+(?:\.\d{1,3})?$/.test(raw))return '';
  const value=raw.replaceAll(',','');
  return /^\d{1,10}(?:\.\d{1,3})?$/.test(value)?value:'';
}
const amount=s=>quantityText(s)?Number(quantityText(s)):null;
const some=s=>parseFloat(s)>0;
const batchable=x=>['ordered','shipping'].includes(x.state);
function arrival(c,x){
  const k=key(x),chosen=c.panel==='lot'&&c.s.lot===x.ref,form=chosen?lot(c,x):null;
  const can=batchable(x),reconcile=Number(x.unposted)>0&&can;
  if(!can&&!x.batches?.length)return null;
  const u=n=>qty(n+x.unit),left=amount(x.left??x.qty);
  const line=x.batches?.length?'주문 '+u(x.qty)+' 가운데 사용 가능 '+u(x.usable)+', 불량 '+u(x.defects)+', 아직 안 온 양 '+u(x.left)+(some(x.cancelledQty)?', 취소 '+u(x.cancelledQty):''):
    '주문 '+u(x.qty)+', '+dayKo(x.eta,c.w.today)+' 도착 예정. 아직 받은 것으로 세지 않습니다.';
  const got=form?amount(form.qty):null,bad=form?amount(form.bad):null,typed=!!form?.qty.trim();
  const ok=got>0&&got<=left&&bad!==null&&bad<=got,less=(a,b)=>String(Number((a-b).toFixed(6)));
  return h('section',{key:k,cls:'evs'},sub(T(x.item+' / '+x.ref)),para(line),
    some(x.unposted)?para('받은 것 가운데 '+josa(u(x.unposted),'은/는')+' 재고표에 아직 적지 않은 양입니다. 옮겨 적기 전까지 앱이 더해서 셈합니다.','tip'):null,
    reconcile||can?acts(
      reconcile?btn('먼저 받은 양을 재고표에 옮겼어요',{do:'buyStep',op:'reconcile',ref:x.ref},{small:true}):null,
      can?btn(chosen?'받은 양 입력 닫기':'나눠 받거나 불량이 있어요',{do:'openLot',ref:x.ref},{expanded:chosen,small:true}):null):null,
    chosen&&can?h('div',{cls:'pan',key:'form','data-pan':'lot'},
      h('div',{cls:'fs'},field(k+'|qty','이번에 도착한 양',form.qty,{max:17,unit:x.unit}),field(k+'|bad','그중 불량',form.bad,{max:17,unit:x.unit})),
      para(ok?'쓸 수 있는 양 '+u(less(got,bad))+', 받고 나면 아직 안 온 양 '+u(less(left,got))+'입니다.':typed?'도착한 양은 '+u(x.left??x.qty)+'까지, 불량은 도착한 양까지 소수 셋째 자리 이내로 적어 주세요.':'불량까지 포함해 이번에 도착한 양을 모두 적어 주세요.',typed&&!ok?'tip bad':'tip'),
      reconcile?para('먼저 받은 양을 재고표에 옮기지 않았으면 이번 양도 아직 적지 않은 것으로 둡니다.','tip'):tick(k+'|posted','쓸 수 있는 양을 재고표에 이미 적었습니다',form.posted),
      tick(k+'|sure','이번에 도착한 양과 불량을 확인했습니다',form.sure),
      acts(btn('이번에 받은 양 저장',{do:'saveLot',ref:x.ref},{go:true,off:!form.sure||!ok}))):null);
}
export function supplyBox(c){
  const {allocations,risks,purchases}=c.w.growth.stock;
  const orders=new Map(c.w.rows.map(r=>[r.id,r]));
  const label=a=>{
    const o=orders.get(a.id);
    return [o?whenKo(o,c.w.today)+' 전달':'',o?.code,a.item].filter(Boolean).join(', ');
  };
  const lots=purchases.filter(x=>x.batches?.length&&!batchable(x)),accepted=lots.filter(x=>!some(x.unposted)).slice(-5);
  // 왜 모자란지: 준비하는 날보다 늦게 오거나, 오기로 한 날이 지났는데 받았는지 모르는 발주
  const reason=r=>purchases.filter(x=>batchable(x)&&x.item===r.name&&(x.eta>r.date||x.eta<c.w.today)).map(x=>
    josa('주문한 '+qty((x.left??x.qty)+x.unit),'은/는')+' '+(x.eta<c.w.today?dayShort(x.eta,c.w.today)+' 오기로 했습니다. 도착했는지 먼저 확인해 주세요.':dayShort(x.eta,c.w.today)+' 도착 예정이라 이 준비에는 쓰지 못합니다.'));
  const ready=a=>[qty(a.need)+' 필요',some(a.held)?'가진 양 '+qty(a.held):'',some(a.due)?'제때 도착 예정 '+qty(a.due):'',a.short?'부족 '+qty(a.short):some(a.due)?'도착하면 준비 가능':'준비 가능'].filter(Boolean).join(', ');
  const plan=[...allocations].sort((a,b)=>a.date.localeCompare(b.date)).map(a=>[label(a),a.name+' '+ready(a)+'. '+dayKo(a.date,c.w.today)+' 준비',a.short?'bad':'']);
  return [
    ...(cards=>[cards.slice(0,3),fold('risks','재료가 모자란 다른 주문 '+num(cards.length-3)+'건 보기',cards.slice(3))])(risks.map((r,i)=>{
      const name=[r.id,r.date,r.item,r.name].join(':'),open=c.s.risk===name;
      return h('section',{key:'risk:'+i,cls:'warn'},sub(T(r.name+' '+qty(r.short)+' 부족')),para(label(r)),
        para(dayKo(r.date,c.w.today)+' 준비할 때까지 '+ready(r)+'.','tip'),reason(r).map((text,j)=>h('p',{key:'why:'+j,cls:'tip'},T(text))),
        acts(btn(open?'안내 글 닫기':'문의와 안내 글 보기',{do:'riskOpen',name},{small:true,expanded:open}),orders.has(r.id)?btn('해당 주문 보기',{do:'to',tab:'orders',id:r.id},{small:true}):null),
        open?['긴급 재료 주문 문의','나눠서 전달하기','일정 조정 문의'].map((label,j)=>{
          const text=sayDays([r.urgent,r.split,r.delay][j],'');
          return h('div',{key:'msg:'+j},draftBox({label,text},copy(text)));
        }):null);
    })),
    allocations.length?h('section',{cls:'evs',key:'allocated'},
      sub('주문별 재료 확보'),rowTable(plan.slice(0,5)),
      fold('plan','다른 주문의 재료 '+num(plan.length-5)+'건 보기',rowTable(plan.slice(5))),
      para('준비할 날이 이른 주문부터 나눠 본 계획입니다. 재고를 쓴 것으로 적지는 않습니다. 실제로 쓴 재료는 재고표에서 빼 주세요.','tip')):null,
    purchases.filter(x=>batchable(x)||lots.includes(x)&&!accepted.includes(x)&&some(x.unposted)).map(x=>arrival(c,x)),
    fold('lots','모두 받은 재료 '+num(accepted.length)+'건 보기',accepted.map(x=>arrival(c,x)))
  ];
}
export const supplyActions={
  riskOpen(c,a){c.s.risk=c.s.risk===a.name?'':a.name;c.draw();},
  openLot(c,a){c.s.lot=c.panel==='lot'&&c.s.lot===a.ref?'':a.ref;c.open(c.s.lot?'lot':'');},
  async saveLot(c,a){
    const x=c.w.growth.stock.purchases.find(p=>p.ref===a.ref);
    if(!x||!batchable(x))return;
    const f=lot(c,x),posted=!!f.posted&&!some(x.unposted);
    const qty=quantityText(f.qty),bad=quantityText(f.bad);
    if(!f.sure||!qty||!bad||Number(qty)<=0||Number(qty)>Number(x.left??x.qty)||Number(bad)>Number(qty))return;
    if(await c.run(()=>c.daily('ledger',{op:'batch',ref:x.ref,seq:x.batches?.length||0,qty,bad,posted,approved:true},
      {again:false,look:w=>w.growth.stock.purchases.find(p=>p.ref===a.ref)}),posted?'받은 양을 적었습니다. 재고표에 적힌 양으로 셈합니다.':'받은 양을 적었습니다. 재고표에는 따로 옮겨 적어 주세요.')){
      c.drop(key(x));c.s.lot='';c.open('');
    }
  }
};
