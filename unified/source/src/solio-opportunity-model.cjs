'use strict';
// No external model, hidden fees, uploads, automatic filing or text from an untrusted URL.
const C=require('./solio-design-common.cjs');
const {sourceIdOk,calendar}=require('./solio-opportunity-feed.cjs');
const amounts=['price','cost','stock','qty','fee','extra'];
function check(ok,code='VALUE'){if(!ok)throw C.fail(code)}
function exact(o,keys){
  check(C.plainObject(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k)));
}
function line(s,max,multi=false){
  check(typeof s==='string'&&s.isWellFormed()&&s.length<=max&&!/[\p{Cf}\p{Zl}\p{Zp}\p{Cc}]/u.test(multi?s.replace(/\r?\n/g,''):s));
  C.assertNoSecret(s);
  return s.trim();
}
function validateForm(o){
  exact(o,['sourceId','title','deadline',...amounts,'goal','plan','status','docs']);
  check(o.sourceId===''||sourceIdOk(o.sourceId));
  check(o.deadline===''||calendar(o.deadline));
  check(['active','submitted','hold'].includes(o.status));
  check(Array.isArray(o.docs)&&o.docs.length<=12);
  const docs=o.docs.map(d=>{
    exact(d,['name','done']);
    const name=line(d.name,60);
    check(name&&typeof d.done==='boolean');
    return {name,done:d.done};
  });
  const title=line(o.title,160);
  check(title);
  const form={sourceId:o.sourceId,title,deadline:o.deadline,goal:line(o.goal,600,true),
    plan:line(o.plan,600,true),status:o.status,docs};
  for(const key of amounts){
    const n=o[key],max=key==='qty'||key==='stock'?1000000:1000000000;
    check(n===null||(Number.isSafeInteger(n)&&n>=(key==='price'?1:0)&&n<=max));
    form[key]=n;
  }
  check(o.qty===null||o.stock===null||o.qty<=o.stock);
  return form;
}
function command(text){
  check(typeof text==='string'&&text.length<=12000);
  let o;
  try{o=JSON.parse(text)}catch{throw C.fail('VALUE')}
  const fields=new Map([['list',[]],['find',['keywords']],['open',['sourceId']],['restore',['rev']],['remove',['id','rev']],
    ['backup',['rev','passphrase','repeat']],['inspect',['rev','passphrase']],['import',['rev','token']],
    ['preview',['id','form']],['save',['id','form','rev']]]);
  const keys=fields.get(o?.op);
  check(keys);
  exact(o,['op',...keys]);
  if(keys.includes('passphrase')){
    const s=o.passphrase;
    check(typeof s==='string'&&s.isWellFormed()&&s.length>=12&&s.length<=128&&s.trim()===s&&!/\p{Cc}/u.test(s));
    if(o.op==='backup')check(o.repeat===s);
  }
  if(keys.includes('token'))check(typeof o.token==='string'&&/^[a-f0-9]{64}$/.test(o.token));
  if(keys.includes('sourceId'))check(sourceIdOk(o.sourceId));
  if(keys.includes('keywords'))o.keywords=line(o.keywords,60);
  if(keys.includes('id'))check(o.id===''||typeof o.id==='string'&&/^[a-f0-9]{32}$/.test(o.id));
  if(o.op==='remove')check(o.id);
  if(keys.includes('form'))o.form=validateForm(o.form);
  if(keys.includes('rev'))check(typeof o.rev==='string'&&/^[a-f0-9]{64}$/.test(o.rev));
  return o;
}
const money=n=>n.toLocaleString('ko-KR')+'원';
const pieces=n=>n.toLocaleString('ko-KR')+'개';
function estimate(form){
  const {price,cost,qty,stock,fee,extra}=form;
  const labels=['판매가','단위 원가','보유 재고','예상 판매량','실부담 참가비','추가 비용'];
  const gaps=amounts.flatMap((k,i)=>form[k]===null?[labels[i]]:[]);
  if(gaps.length)return {text:'계산에 필요한 값  '+gaps.join(', ')+'\n비용이 없다면 0을 입력하세요.',issues:['금액이나 수량을 더 입력하면 손익을 계산할 수 있습니다.']};
  const margin=price-cost,fixed=fee+extra;
  const net=price*qty-cost*qty-fixed;
  const issues=[];
  const rows=['예상 '+(net<0?'손실 ':net>0?'이익 ':'손익 ')+money(Math.abs(net)),
    '예상 매출 '+money(price*qty)+' / 판매분 원가 '+money(cost*qty),
    '한 개당 남는 금액 '+money(margin)+' / 고정 비용 '+money(fixed)];
  if(margin>0){
    const point=Math.ceil(fixed/margin);
    rows.push('손익분기점 '+pieces(point));
    if(point>stock)issues.push('재고를 모두 팔아도 '+money(fixed-stock*margin)+'이 부족합니다. 같은 조건에서 '+pieces(point-stock)+'를 더 팔아야 합니다.');
    else if(point>qty)issues.push('예상보다 '+pieces(point-qty)+'를 더 팔아야 비용을 회수합니다.');
  }else if(margin===0&&fixed===0){
    rows.push('어떤 수량을 팔아도 손익은 0원입니다.');
  }else{
    rows.push(fixed===0?'0개일 때만 손실이 없습니다.':'현재 단가로는 고정 비용을 회수할 수 없습니다.');
    issues.push('가격이나 원가를 조정한 뒤 다시 계산하세요.');
  }
  if(stock>0)rows.push('재고 '+pieces(stock)+'를 모두 판매할 때 필요한 최소 단가 '+money(cost+Math.ceil(fixed/stock)));
  else issues.push('보유 재고가 없습니다. 판매할 수량을 확인하세요.');
  rows.push('입력한 판매분 원가와 비용만 반영한 예상치입니다. 지원금은 따로 빼지 않습니다.');
  return {net,margin,fixed,text:rows.join('\n'),issues};
}
function business(canon){
  const source={brand:canon.identity.brandName,industry:canon.identity.industry,
    product:canon.essence.products,price:canon.essence.pricing,target:canon.audience.targetCustomers,
    difference:canon.essence.differentiators};
  return Object.fromEntries(Object.entries(source).map(([key,value])=>[key,C.clean(value,1000)]));
}
function guidance(p){
  return [[p.brand,'상호'],[p.industry,'업종'],[p.product,'대표 상품'],[p.target,'주요 고객']]
    .filter(([v])=>!v).map(([,k])=>'사업 정보에 '+k+' 항목을 보완하세요.');
}
function analysis(p,f){
  const {text,issues}=estimate(f);
  const brand=p.brand||'[상호 확인]',product=p.product||'[상품 확인]',target=p.target||'[고객 확인]';
  const docs=f.docs.map(d=>(d.done?'☑ ':'□ ')+d.name);
  const goal=f.goal||'[이번 공고에서 해결하려는 문제와 목표를 작성하세요.]';
  const plan=f.plan||'[준비할 내용, 일정과 결과를 확인하는 방법을 작성하세요.]';
  if(!f.deadline)issues.push('모집 기한을 확인하고 마감일을 입력하세요.');
  if(!f.goal||!f.plan)issues.push('신청 목적과 실행 계획을 구체적으로 작성하세요.');
  if(!docs.length)issues.push('원문에서 필수 서류를 확인해 추가하세요.');
  const draft=['신청서 초안  '+f.title,'','사업 소개',
    brand+' / '+(p.industry||'[업종 확인]'), '주요 고객은 '+target+'입니다. 주요 상품은 '+product+'입니다.',
    p.difference?'상품의 특징  '+p.difference:'[다른 상품과 구별되는 점을 작성하세요.]',
    '','신청 목적',goal,'','실행 계획',plan,'','제출 전 확인',
    '마감일  '+(f.deadline||'원문 확인')+' (마감 시각 별도 확인)',
    '참가비 실부담액  '+(f.fee===null?'확인 필요':money(f.fee)),
    ...(docs.length?docs:['□ 공고에 나온 필수 서류 확인']),
    '지원 자격과 서식, 제출처를 원문에서 확인하고 직접 접수하세요.'].join('\n');
  const marketing=['주력 상품 소개 초안',target+'을 위한 '+brand+'의 '+product,
    p.difference||'[직접 확인한 상품의 특징을 한 문장으로 추가하세요.]',
    f.price!==null?'판매가  '+money(f.price):'[판매가 확인]','','15초 영상 촬영 순서',
    '0~3초  '+brand+' 이름과 '+product+'을 한 화면에 담습니다.',
    '3~8초  '+target+'의 눈높이에서 사용 장면을 가까이 보여 줍니다.',
    '8~12초  준비 과정이나 포장 모습을 짧게 보여 줍니다.',
    '12~15초  '+product+' 이름과 한 줄 소개로 마무리합니다.'].join('\n');
  return {text,draft,marketing,issues:issues.concat(guidance(p))};
}
function summary(items,profile,today){
  const alerts=[];
  const sorted=items.filter(i=>i.form.status==='active').sort((a,b)=>
    (a.form.deadline||'z').localeCompare(b.form.deadline||'z'));
  for(const {form:f} of sorted){
    const days=f.deadline?(Date.parse(f.deadline)-Date.parse(today))/86400000:null;
    const tag=days===null?'기한 미입력':days<0?'마감일 지남, 제출 여부 확인':days===0?'오늘 마감, 시각 확인':
      days<=7?'마감까지 '+days+'일':'';
    const left=f.docs.filter(d=>!d.done).length;
    const note=[tag,!f.docs.length?'서류 확인 필요':left?'미완료 서류 '+left+'개':''].filter(Boolean);
    if(note.length)alerts.push(f.title+' / '+note.join(', '));
  }
  const n=/^(?:[1-9]\d{0,9}|[1-9]\d{0,2}(?:,\d{3}){1,3})\s*원?$/.test(profile.price)?
    Number(profile.price.replace(/\D/g,'')):null;
  return {today,price:n&&n<=1e9?n:null,issues:guidance(profile),alerts,
    items:items.map(({id,form,profile:p,updated})=>({id,form,brand:p.brand,updated,analysis:analysis(p,form)}))};
}
module.exports={check,exact,command,validateForm,business,estimate,analysis,summary};

