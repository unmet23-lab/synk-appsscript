// 경영 점검의 「발주와 단가」. 왼쪽은 재료 발주 준비, 오른쪽은 다음 달 단가 제안.
// 계산은 solio-daily-advisor.cjs가 하고 여기서는 받은 줄을 나눠 보여 준다. 모양이 다른 줄은 원문 그대로 둔다.
import {purchasing} from './solio-daily-fulfillment.mjs';
const STOCK=/^(.+)  필요 (.+?) \/ 재고 (.+?) \/ (?:(충분)|부족 (.+?)(?: \/ 구입 (\d+묶음) (\S+원))?)$/;
const PRICE=/^(.+)  등록 (\S+원) \/ 개당 원가 (.+)$/;
const COUNTS=/^발급 (\d+)건, 확정 (\d+)건, 변경 (\d+)건 \/ 납품 (\d+)건, 원가 입력 (\d+)건$/;
const amount=t=>Number(t.replace(/[^\d-]/g,''));

export function advisor(ui,left,right){
  const {el,group,row,title,p,copy}=ui;
  const {stock,pricing}=ui.model.daily.growth;
  const note=t=>el('p',t,'gr-note');
  const lead=t=>el('p',t,'gr-lead');
  const hero=t=>el('div',t,'st-amount gr-hero');
  const facts=(rows,cls='')=>{
    const list=el('dl','','gr-facts '+cls);
    for(const [name,value,low] of rows)list.append(group('',el('dt',name),el('dd',value,low?'gr-low':'')));
    return list;
  };
  purchase();
  purchasing(ui,left);
  proposal();

  function purchase(){
    const count=stock?.count||0,lines=stock?.lines||[],missing=stock?.missing||[],draft=stock?.draft||'';
    left.append(title('재료 발주 준비'));
    if(!count&&!lines.length&&!missing.length){
      left.append(p('납품을 기다리는 확정 주문이 없습니다. 주문을 확정하면 필요한 재료와 재고를 비교해 드립니다.'));
      return;
    }
    const rows=lines.map(text=>({text,m:STOCK.exec(text)}));
    const enough=rows.filter(r=>r.m?.[4]),short=rows.filter(r=>!r.m?.[4]&&!r.text.endsWith(' / 입고 대기'));
    const waiting=rows.filter(r=>r.text.endsWith(' / 입고 대기'));
    const basis='확정한 미납품 주문 '+count+'건 기준';
    if(missing.length||stock.total==null)left.append(hero('계산 보류'),
      lead(basis+(missing.length?'  /  확인할 자료 '+missing.length+'가지':'')));
    else if(!short.length&&waiting.length)left.append(hero('입고 대기'));
    else if(!short.length)left.append(hero('구입 불필요'),lead(basis+'  /  지금 재고로 충분합니다.'));
    else left.append(hero(stock.total),lead('예상 매입 총액  /  '+basis));

    if(waiting.length)left.append(...waiting.map(r=>note(r.text)));
    if(missing.length){
      const list=el('ul','','ad-missing');
      for(const text of missing)list.append(el('li',text));
      left.append(group('ad-block',el('h3','먼저 확인할 자료'),list,
        note('원가표와 재고에서 이 항목을 채우면 매입 총액과 발주 문안이 나옵니다.')));
    }
    if(short.length){
      const box=group('ad-block',el('h3','부족한 재료 '+short.length+'가지'));
      for(const {text,m} of short){
        if(!m){box.append(el('p',text,'ad-raw'));continue;}
        const [,name,need,have,,lack,packs,cost]=m;
        box.append(group('ad-line',
          group('gr-head',el('h4',name),el('strong',cost||'매입가 확인',cost?'':'ad-pending')),
          facts([['필요',need],['재고',have],['부족',lack,true],['구입',packs||'미정']],'ad-four')));
      }
      left.append(box);
    }
    if(draft)left.append(group('ad-block',el('h3','발주 문안'),el('p',draft,'ad-draft'),row(copy(draft,'발주 문안 복사'))));
    if(enough.length){
      const box=group('ad-block',el('h3','재고가 충분한 재료 '+enough.length+'가지'));
      for(const {m} of enough)box.append(group('ad-enough',el('span',m[1]),el('span','필요 '+m[2]+' / 재고 '+m[3])));
      left.append(box);
    }
    left.append(note('구입량은 매입 묶음 단위로 올려 계산합니다. 발주는 자동으로 보내지 않으니 문안을 복사해 거래처에 보내세요.'));
  }

  function proposal(){
    const lines=pricing?.lines||[];
    right.append(title('다음 달 단가와 상품 제안'));
    if(pricing?.period)right.append(lead('지난 90일  '+pricing.period));
    if(!lines.length)right.append(p('이 기간에는 살펴볼 견적이나 납품 기록이 없습니다. 견적을 발급하고 납품과 원가를 기록하면 상품별 제안이 나옵니다.'));
    for(const text of lines){
      const [top,reason='',...rest]=text.split('\n'),m=PRICE.exec(top),n=COUNTS.exec(reason);
      if(!m){right.append(group('gr-item',el('p',text,'ad-raw')));continue;}
      const [,name,price,cost]=m,action=rest.join('\n'),known=/\d/.test(cost);
      const box=group('gr-item',el('h3',name));
      if(action)box.append(el('p',action,action.startsWith('자료를 더')?'ad-action ad-wait':'ad-action'));
      box.append(facts([['등록 단가',price],['개당 원가',known?cost:'원가 입력 필요',known&&amount(cost)>=amount(price)]],'ad-price'));
      if(n)box.append(facts([['견적 발급',n[1]+'건'],['확정',n[2]+'건'],['변경',n[3]+'건'],['납품',n[4]+'건'],['원가 입력',n[5]+'건']],'ad-basis'));
      else if(reason)box.append(el('p',reason,'ad-raw'));
      right.append(box);
    }
    right.append(group('gr-end',
      note('상품 하나만 담은 일반 주문으로 계산합니다. 여러 품목을 묶은 견적과 급행 주문은 뺐습니다.'),
      note('견적 발급이 5건 이상이고, 납품이 3건 이상이면서 모두 원가를 입력한 상품에만 단가를 제안합니다.'),
      note('등록한 가격은 자동으로 바뀌지 않습니다. 제안을 보고 직접 정하세요.')));
  }
}
