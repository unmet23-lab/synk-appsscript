import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { publicCatalog } from '../docs/마케팅/온라인마케팅지도/engagement/company/book-store.mjs';
import { readPage, readMarket, build, route, observe, liveURL, audit, feedURL } from '../tools/신사업/판매연결.mjs';
import { orders, readDemand, summarize } from '../tools/신사업/구매문의.mjs';

const ledger = JSON.parse(readFileSync(new URL('../experiences/synk-ai-manual/src/data/channels.json',import.meta.url)));
const en12={lang:'en',weeks:12,currency:'USD'};
const vendor = id => ledger.channels.find(c=>c.id===id).url;
function data() {
  const store={version:1,mode:'preorder_ready',books:publicCatalog()};
  const pages={};
  for(const b of store.books) {
    const url=vendor('direct-'+b.lang);
    pages[b.lang]={book:{'@type':'Book',url,inLanguage:b.lang,name:b.title,offers:b.plans.map(p=>({
      sku:p.productId,price:String(p.price),priceCurrency:b.currency,url
    }))},links:b.lang==='en'?[vendor('gumroad'),vendor('whop')]:[]};
  }
  return {store,pages,sellers:{gumroad:true,whop:true}};
}

test('세 언어 여섯 옵션과 실제 주문 경계를 구분한다',()=>{
  const input=data(),snapshot=structuredClone(input), result=build(input);
  assert.equal(result['@graph'].length,3);
  for(const b of input.store.books)for(const p of b.plans){
    const args={lang:b.lang,currency:b.currency,weeks:p.weeks};
    const hit=route(input,args);
    assert.equal(hit.price,String(p.price));
    assert.equal(hit.status,'preorder');
    assert.equal(hit.sku,p.productId);
    assert.equal(hit.url,vendor('direct-'+b.lang)+'#cmp-h');
  }
  assert.deepEqual(input,snapshot);
  assert.equal(route(input,{...en12,currency:'KRW'}),null);
  assert.equal(route(input,{...en12,weeks:13}),null);
  assert.equal(route(input,{...en12,channel:'gumroad'}),null);
  assert.equal(route(input,{lang:'mn',channel:'whop'}),null);
  assert.equal(route(input,{lang:'en',channel:'whop'}).url,vendor('whop'));
  assert.equal(route(input,{lang:'en',channel:'__proto__'}),null);
  assert.deepEqual(result['@graph'].map(x=>x.numberOfPages),[84,undefined,undefined]);
  assert.ok(!JSON.stringify(result).includes('pending'));
});

for(const [reason,change] of Object.entries({
  '가격만 바뀜':({store})=>store.books[1].plans[0].price++,
  '판매처 보류':(d,l)=>{l.channels.find(c=>c.id==='direct-en').status='pending';},
  '옵션 삭제':({store})=>store.books[1].plans.pop(),
  '개정판 교체':({store})=>store.books[1].edition='new',
  '통화 변경':({store})=>store.books[1].currency='MNT',
  '상품 중복':({store})=>store.books[1].plans[1]=store.books[1].plans[0],
  '표시 금액 변경':({pages})=>pages.en.book.offers[0].price='99',
  '결제 상태 전환':({store})=>store.mode='pg_live',
  '화면 언어판 오연결':({pages})=>pages.en=pages.ko,
  '매장 응답 없음':d=>delete d.store,
  '예약을 즉시 판매로 표시':({pages})=>pages.en.book.offers[1].availability='https://schema.org/InStock'
})){
  test('변경 직후 옛 결과를 돌려주지 않는다 / '+reason,()=>{
    const original=data(), before=structuredClone(original),next=structuredClone(original),l=structuredClone(ledger);
    assert.equal(route(original,en12).price,'29');
    change(next,l);
    const copy=structuredClone(next);
    assert.equal(route(next,en12,{ledger:l}),null);
    assert.deepEqual(next,copy);
    assert.deepEqual(original,before);
  });
}

test('일치하는 분량만 노출하고 사라진 외부 주소를 자동 제외한다',()=>{
  const next=data();
  next.store.books[0].pages=83;
  assert.equal(build(next)['@graph'][0].numberOfPages,undefined);
  for (const change of [
    (d,l)=>l.channels.find(c=>c.id==='gumroad').status='pending',
    (d,l)=>l.channels.find(c=>c.id==='gumroad').url='https://example.org/',
    d=>d.pages.en.links=[],
    d=>d.sellers.gumroad=false
  ]) {
    const d=data(),l=structuredClone(ledger);change(d,l);
    assert.equal(route(d,{lang:'en',channel:'gumroad'},{ledger:l}),null);
    assert.equal(route(d,en12,{ledger:l}).price,'29');
  }
});
test('비교하는 입력과 발행본의 내용이 다르거나 상점이 없으면 기존 결과를 성공으로 쓰지 않는다', async()=>{
  const d=data();
  const remote=build(d);
  const fake=async url=>{
    const item=Object.values(d.pages).find(v=>v.book.url===url);
    const text=url===liveURL?JSON.stringify(d.store):url===feedURL?JSON.stringify(remote):item?
      '<h2 id="cmp-h"></h2><script type="application/ld+json">'+JSON.stringify({'@graph':[item.book]})+'</script>'+item.links.map(l=>'<a href="'+l+'">').join(''):
      '<title>Practical AI &amp; Vibe Coding Manual (Rev 1.3)</title> 102 pages 11-File 12-week 24 weeks';
    return {ok:true,url,status:200,text:async()=>text};
  };
  assert.deepEqual(await observe(fake),d);
  assert.equal((await audit(fake)).matches,true);
  remote['@graph'][0].offers[0].price='1';
  assert.equal((await audit(fake)).matches,false);
  assert.throws(()=>readPage('<html><h2 id="cmp-h">Plans</h2></html>'),/도서 식별/);
  assert.throws(()=>readPage('<script type="application/ld+json">'+JSON.stringify({'@graph':[d.pages.en.book]})+'</script>'),/비교표/);
  assert.equal(readMarket('<title>Unlisted</title>'),false);
  const sale='<title>\n Practical AI &amp; Vibe Coding Manual (Rev 1.3) \n</title> 102 pages 11-File 12-week 24 weeks';
  assert.equal(readMarket(sale),true);
  for (const s of ['<button>\n Sold out\n</button>','<span> Out of stock </span>','https://schema.org/OutOfStock','https://schema.org/SoldOut'])assert.equal(readMarket(sale+s),false);
  for(const x of ['102','11-File','12-week','24 weeks'])assert.equal(readMarket(sale.replace(x,'')),false);
  for(const ok of [true,false]){
    const calls=[];
    const probe=await observe(async url=>{
      calls.push(url);
      if(url!==vendor('whop'))return fake(url);
      return {status:301,headers:{get:()=>ok?url+'/':'https://example.com/'}};
    });
    assert.equal(probe.sellers.whop,ok);
    assert.equal(calls.includes(vendor('whop')+'/'),ok);
    assert.ok(!calls.includes('https://example.com/'));
  }
  await assert.rejects(()=>observe(async()=>({ok:false,status:404})));
});

test('실제 공개 파일이 자사 원장과 예약 조건 및 승인 판매처를 그대로 반영한다',()=>{
  const file=JSON.parse(readFileSync(new URL('../experiences/synk-home-v2/public/products/ai-manual.json',import.meta.url)));
  const input=data();
  const attached=file['@graph'].find(b=>b.inLanguage==='en').sameAs||[];
  for(const id of Object.keys(input.sellers))input.sellers[id]=attached.includes(vendor(id));
  assert.deepEqual(file,build(input));
});

const sample={id:'a',email:'fiction@synthetic-buyer.co.kr',classification:{category:'lab'},consent:true,
  message:'[한글 이름 선물 견적]\n예산(통화 포함): 3만원\n희망 구매 시기: 다음 달',
  salesPurpose:{eligible:true,decision:'product'},salesOutcome:{contract:null}};
test('기재한 예산과 시기, 담당자 확인, 계약, 중복을 구분하고 개인 자료는 반환하지 않는다',()=>{
  const list=[sample,{...sample,id:'b',salesOutcome:{contract:'2026-12-14'}},sample,
    {...sample,id:'c',classification:{isTest:true}},{...sample,id:'p',classification:{category:'privacy'}},
    {...sample,id:'d',salesPurpose:null},{...sample,id:'e',message:'한글 이름 카드 무료로 받기'},
    {...sample,id:'f',message:'[한글 이름 선물 견적]\n예산(통화 포함):\n희망 구매 시기:'},
    {...sample,id:'g',message:'[한글 이름 선물 견적]\n예산(통화 포함): 0원\n희망 구매 시기: 내일'}];
  const report=summarize(list);
  assert.deepEqual(report.name,{mentions:1,requests:5,fieldsComplete:3,needsReview:3,qualified:1,contracts:1,payments:null});
  assert.ok(!/fiction|만원|내일|무료|2026-12/.test(JSON.stringify(report)));
});
test('범위 예산과 상대 시점을 인식하고 값이 모호하면 확인 대상으로 남긴다',()=>{
  for(const [amount,date,expect] of [['5만원대','일주일 안에',1],['3만원입니다','이번 달',1],['30만원 - 50만원','다음 달',1],
    ['$200','Q1',1],['5만원','1분기',1],
    ['$600 - $800','within 10 days',1],['-600 USD','today',0],['600 USD','maybe someday',0],['50,000원(세금 포함)','2027-03',1]]) {
    const r=summarize([{...sample,message:sample.message.replace('3만원',amount).replace('다음 달',date)}]);
    assert.equal(r.name.qualified,expect,amount+date);
    assert.equal(r.name.needsReview,1-expect);
  }
});
test('모의 주소를 제외하고 계약자도 같은 주소는 한 번만 센다',()=>{
  const buyer={...sample,salesOutcome:{contract:'2026-12-01'}};
  const r=summarize([buyer,{...buyer,id:'z'},...['buyer.test','x.example','localhost','x.invalid','example.com','mail.example.net','synk.im'].map(domain=>({...buyer,id:domain,email:'sample@'+domain}))]);
  assert.equal(r.name.qualified,1);
  assert.equal(r.name.contracts,1);
  assert.equal(r.name.requests,2);
});
test('호텔은 예산과 구매 시기로 본다. 입력이 불완전해도 담당자 확인 계약은 보존한다',async()=>{
  const h={...sample,message:'[Hotel front desk training quote]\nBudget (with currency): 600 dollars\nPurchase timing: April 2027'};
  const result=summarize([h,{...h,id:'b',message:h.message.replace('April 2027','maybe someday'),salesOutcome:{contract:'2026-12-14'}}]);
  assert.equal(result.hotel.qualified,1);
  assert.equal(result.hotel.contracts,1);
  assert.equal(result.hotel.fieldsComplete,1);
  assert.equal(result.hotel.needsReview,1);
  await assert.rejects(()=>readDemand(async()=>({get:async()=>({})})));
  assert.throws(()=>orders({}));
});
test('예약, 입금 대기, 결제 확인, 환불과 미조회 외부 매출을 나눈다',async()=>{
  const hits=[],productId='ai-manual-en-24w';
  const rows=['RESERVED','PENDING_PAYMENT','PAID','REFUNDED','NEW'].map(status=>({productId,status,orderId:status}));
  const r=await readDemand(async()=>({get:async p=>{
    hits.push(p);
    return p.endsWith('inquiries')?{items:[]}:{orders:[...rows,{...rows[2],isTest:true}]};
  }}));
  assert.deepEqual(hits,['/api/website-inquiries','/api/admin/book-orders']);
  assert.deepEqual(r.direct.grouped[productId],{reserved:1,pending:1,paid:1,refunded:1});
  assert.equal(r.direct.exceptions,1);
  assert.equal(r.direct.external,null);
});
