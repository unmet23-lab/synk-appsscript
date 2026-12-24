import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { publicCatalog } from '../docs/마케팅/온라인마케팅지도/engagement/company/book-store.mjs';
import { PLANS, UI } from '../experiences/synk-ai-book/src/ko/text.mjs';
import { yearName } from '../experiences/synk-ai-book/src/ko/page.mjs';
import { readPage, readMarket, build, route, observe, liveURL, audit, feedURL } from '../tools/신사업/판매연결.mjs';
import { orders, readDemand, summarize } from '../tools/신사업/구매문의.mjs';

const ledger = JSON.parse(readFileSync(new URL('../experiences/synk-ai-manual/src/data/channels.json',import.meta.url)));
const en12={lang:'en',weeks:12,currency:'USD'};
const ko52={lang:'ko',weeks:52,currency:'KRW'};
const vendor = id => ledger.channels.find(c=>c.id===id).url;
const buyButton = '<a data-store="kmong" href="'+vendor('kmong')+'">크몽에서 1년 구성 구매</a>';
const compare = '<div id="cmp-h"><article><h3>1년, 매주 새 글</h3><p class="price"><b>59,000</b>원</p>'+buyButton+
  '</article><article><h3>질문 3회를 더한 1년</h3><p class="price"><b>99,000</b>원</p>'+buyButton.replace('1년 구성','질문 포함')+
  '</article><article><h3>1시간 화면 공유를 더한 1년</h3><p class="price"><b>199,000</b>원</p>'+buyButton.replace('1년 구성','화면 공유 포함')+'</article></div>';
function data() {
  const store={version:1,mode:'preorder_ready',books:publicCatalog()};
  const pages={};
  for(const b of store.books) {
    const url=vendor('direct-'+b.lang);
    const offers=b.lang==='ko'
      ? PLANS.map(p=>({
          '@type':'Offer',
          name:yearName(UI,p),
          price:String(p.price),
          priceCurrency:'KRW',
          url:vendor('kmong'),
          availability:'https://schema.org/InStock'
        }))
      : b.plans.map(p=>({
          sku:p.productId,price:String(p.price),priceCurrency:b.currency,url
        }));
    pages[b.lang]={book:{'@type':'Book',url,inLanguage:b.lang,name:b.title,offers},links:b.lang==='en'?[vendor('gumroad'),vendor('whop')]:[]};
  }
  return {store,pages,sellers:{gumroad:true,whop:true}};
}

test('세 언어 일곱 옵션과 실제 주문 경계를 구분한다',()=>{
  const input=data(),snapshot=structuredClone(input), result=build(input);
  assert.equal(result['@graph'].length,3);
  // 한국어판은 크몽에서만 판다. 자사몰 상품표에는 구성이 없다
  assert.deepEqual(input.store.books.map(b=>[b.lang,b.plans.length]),[['ko',0],['en',2],['mn',2]]);
  for(const b of input.store.books)for(const p of b.plans){
    const args={lang:b.lang,currency:b.currency,weeks:p.weeks};
    const hit=route(input,args);
    assert.equal(hit.price,String(p.price));
    assert.equal(hit.status,'preorder');
    assert.equal(hit.sku,p.productId);
    assert.equal(hit.url,vendor('direct-'+b.lang)+'#cmp-h');
  }
  assert.deepEqual(route(input,ko52),{url:vendor('direct-ko')+'#cmp-h',status:'compare'});
  const koBook=result['@graph'].find(x=>x.inLanguage==='ko');
  assert.deepEqual(koBook.offers,[
    {'@type':'Offer',name:'1년, 매주 새 글',url:vendor('direct-ko')+'#cmp-h'},
    {'@type':'Offer',name:'질문 3회를 더한 1년',url:vendor('direct-ko')+'#cmp-h'},
    {'@type':'Offer',name:'1시간 화면 공유를 더한 1년',url:vendor('direct-ko')+'#cmp-h'}
  ]);
  assert.deepEqual(koBook.offers.map(o=>Object.keys(o).sort()),Array(3).fill(['@type','name','url']));
  assert.equal(koBook.sameAs,undefined);
  assert.ok(!JSON.stringify(koBook).includes('kmong.com'));
  assert.ok(!JSON.stringify(koBook).includes('PreOrder'));
  assert.ok(!JSON.stringify(koBook).includes('InStock'));
  assert.ok(!JSON.stringify(koBook).includes('KRW'));
  assert.deepEqual(input,snapshot);
  assert.equal(route(input,{...ko52,currency:'USD'}),null);
  assert.equal(route(input,{...ko52,weeks:12}),null);
  assert.equal(route(input,{...ko52,weeks:24}),null);
  assert.equal(route(input,{lang:'ko',channel:'kmong'}),null);
  assert.equal(route(input,{...ko52,channel:'kmong'}),null);
  assert.equal(route(input,{...en12,weeks:52}),null);
  assert.equal(route(input,{lang:'mn',currency:'MNT',weeks:52}),null);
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
  '예약을 즉시 판매로 표시':({pages})=>pages.en.book.offers[1].availability='https://schema.org/InStock',
  '한국어 표시 가격 변경':({pages})=>pages.ko.book.offers[0].price='58000',
  '한국어 표시 통화 변경':({pages})=>pages.ko.book.offers[0].priceCurrency='USD',
  '한국어 표시 판매처 변경':({pages})=>pages.ko.book.offers[0].url='https://example.org/gig',
  '한국어 표시 자사 링크 오연결':({pages})=>pages.ko.book.offers[0].url=vendor('direct-ko'),
  '한국어 표시 이름 변경':({pages})=>pages.ko.book.offers[1].name='다른 구성',
  '한국어 표시 상태 변경':({pages})=>pages.ko.book.offers[0].availability='https://schema.org/PreOrder',
  '한국어 표시 중복':({pages})=>pages.ko.book.offers[1]=structuredClone(pages.ko.book.offers[0]),
  '한국어 표시 SKU 잔존':({pages})=>pages.ko.book.offers[0].sku='ai-book-ko-12w',
  '한국어 표시 타입 변경':({pages})=>pages.ko.book.offers[0]['@type']='AggregateOffer',
  '크몽 채널 보류':(d,l)=>{l.channels.find(c=>c.id==='kmong').status='pending';},
  '크몽 링크 변경':(d,l)=>{l.channels.find(c=>c.id==='kmong').url='https://kmong.com/gig/999999';},
  '크몽 언어 불일치':(d,l)=>{l.channels.find(c=>c.id==='kmong').lang='en';},
  '크몽 외부몰 아님':(d,l)=>{l.channels.find(c=>c.id==='kmong').externalMarket=false;},
  '크몽 채널 중복':(d,l)=>{l.channels.push(structuredClone(l.channels.find(c=>c.id==='kmong')));},
  '크몽 채널 누락':(d,l)=>{l.channels=l.channels.filter(c=>c.id!=='kmong');},
  '한국어 옛 구성이 상품표에 남음':({store})=>{store.books[0].plans=publicCatalog(()=>true)[0].plans;},
  '한국어 원장 통화 변경':({store})=>store.books[0].currency='USD'
})){
  test('변경 직후 옛 결과를 돌려주지 않는다 / '+reason,()=>{
    const original=data(), before=structuredClone(original),next=structuredClone(original),l=structuredClone(ledger);
    assert.equal(route(original,en12).price,'29');
    assert.equal(route(original,ko52).status,'compare');
    change(next,l);
    const copy=structuredClone(next);
    assert.equal(route(next,en12,{ledger:l}),null);
    assert.equal(route(next,ko52,{ledger:l}),null);
    assert.deepEqual(next,copy);
    assert.deepEqual(original,before);
  });
}

test('회사 서버가 옛 한국어 구성을 아직 내보내면 까닭을 밝히고 멈춘다',()=>{
  const old=data();
  old.store.books=publicCatalog(()=>true);
  assert.deepEqual(old.store.books[0].plans.map(p=>p.productId),['ai-manual-12w','ai-manual-24w']);
  assert.throws(()=>build(old),/한국어 구성이 남아 있음 \(ai-manual-12w, ai-manual-24w\)/);
  assert.equal(route(old,en12),null);
});

test('상품표에 한국어판이 없거나 구성 목록이 깨졌으면 옛 구성이 남았다고 하지 않는다',()=>{
  for(const change of [s=>{s.books=s.books.filter(b=>b.lang!=='ko');},s=>{delete s.books[0].plans;},s=>{s.books[0].plans='없음';},s=>{s.books=null;}]){
    const broken=data();change(broken.store);
    assert.throws(()=>build(broken),/상품표에서 한국어판을 읽지 못함/);
    assert.equal(route(broken,en12),null);
  }
  const blank=data();blank.store.books[0].plans=[null];
  assert.throws(()=>build(blank),/한국어 구성이 남아 있음 \(번호 없는 구성\)/);
});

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
      (item.book.inLanguage==='ko'?compare:'<h2 id="cmp-h"></h2>')+'<script type="application/ld+json">'+JSON.stringify({'@graph':[item.book]})+'</script>'+item.links.map(l=>'<a href="'+l+'">').join(''):
      '<title>Practical AI &amp; Vibe Coding Manual (Rev 1.3)</title> 102 pages 11-File 12-week 24 weeks';
    return {ok:true,url,status:200,text:async()=>text};
  };
  assert.deepEqual(await observe(fake),d);
  assert.equal((await audit(fake)).matches,true);
  remote['@graph'][0].offers[0].price='1';
  assert.equal((await audit(fake)).matches,false);
  assert.throws(()=>readPage('<html><h2 id="cmp-h">Plans</h2></html>'),/도서 식별/);
  const koLd='<script type="application/ld+json">'+JSON.stringify({'@graph':[d.pages.ko.book]})+'</script>';
  assert.throws(()=>readPage('<script type="application/ld+json">'+JSON.stringify({'@graph':[d.pages.en.book]})+'</script>'),/비교표/);
  assert.throws(()=>readPage('<div data-id="cmp-h"></div>'+koLd),/비교표/);
  assert.throws(()=>readPage('<h2 id="CMP-H"></h2>'+koLd),/비교표/);
  assert.throws(()=>readPage('<!-- <h2 id="cmp-h"></h2> -->'+koLd),/비교표/);
  assert.throws(()=>readPage('<script>const s=`<h2 id="cmp-h"></h2>`;</script>'+koLd),/비교표/);
  assert.throws(()=>readPage('<script id="cmp-h"></script>'+koLd),/비교표/);
  assert.throws(()=>readPage('<h2 id="cmp-h"></h2><div id="cmp-h"></div>'+koLd),/비교표/);
  assert.throws(()=>readPage('<template><h2 id="cmp-h"></h2></template>'+koLd),/비교표/);
  assert.throws(()=>readPage('<noscript><h2 id="cmp-h"></h2></noscript>'+koLd),/비교표/);
  assert.throws(()=>readPage('<h2 id="cmp-h"></h2><!-- '+koLd+' -->'),/도서 식별/);
  assert.throws(()=>readPage('<h2 id="cmp-h"></h2><template>'+koLd+'</template>'),/도서 식별/);
  assert.deepEqual(readPage('<html><head>'+koLd+'</head><body><!-- <h2 id="cmp-h"></h2> --><template><div id="cmp-h"></div></template><noscript><div id="cmp-h"></div></noscript><script>const s=`<h2 id="cmp-h"></h2>`;</script><div id="CMP-H"></div>'+compare+'</body></html>'),d.pages.ko);
  for (const bad of [
    [{...PLANS[0], addon:true},PLANS[1],PLANS[2]],
    [PLANS[0],{...PLANS[1],addon:true},PLANS[2]],
    [PLANS[1], PLANS[0], PLANS[2]],
    [PLANS[0], PLANS[2], PLANS[1]],
    [PLANS[0], PLANS[0], PLANS[2]],
    [{...PLANS[0], help:1}, PLANS[1], PLANS[2]],
    [PLANS[0], PLANS[1], {...PLANS[2], share:undefined}],
    [PLANS[0], {...PLANS[1], price:99000.5}, PLANS[2]],
    [{...PLANS[0], price:0}, PLANS[1], PLANS[2]],
    [{...PLANS[0], price:Number.MAX_SAFE_INTEGER+1}, PLANS[1], PLANS[2]],
    [PLANS[0], PLANS[1]],
    [PLANS[0]]
  ]) {
    assert.throws(()=>build(d,{plans:bad}),/한국어 판매 구성/);
    assert.equal(route(d,ko52,{plans:bad}),null);
  }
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
  rows.push({productId:'ai-manual-12w',status:'RESERVED',orderId:'옛 한국어 예약'},{productId:'없는 상품',status:'RESERVED',orderId:'모르는 상품'});
  const r=await readDemand(async()=>({get:async p=>{
    hits.push(p);
    return p.endsWith('inquiries')?{items:[]}:{orders:[...rows,{...rows[2],isTest:true}]};
  }}));
  assert.deepEqual(hits,['/api/website-inquiries','/api/admin/book-orders']);
  assert.deepEqual(r.direct.grouped[productId],{reserved:1,pending:1,paid:1,refunded:1});
  assert.deepEqual(r.direct.grouped['ai-manual-12w'],{reserved:1,pending:0,paid:0,refunded:0},'새로 팔지 않는 구성도 이미 받은 예약은 센다');
  assert.equal(r.direct.exceptions,2);
  assert.equal(r.direct.external,null);
});

test('숨은 중복 표식이 먼저 나오면 비교 위치를 확정하지 않는다',()=>{
  const ld='<script type="application/ld+json">'+JSON.stringify(data().pages.ko.book)+'</script>';
  for (const extra of ['<div hidden><p id="cmp-h"></p></div>', '<script id="cmp-h"></script>', '<svg id="cmp-h"></svg>', '<meta id="cmp-h">']) {
    assert.throws(()=>readPage(ld+extra+compare),/비교표/);
  }
  assert.throws(()=>readPage(ld+'<div hidden>'+compare+'</div>'),/비교표/);
});
test('한국어판 구매 링크 두 개와 비교표 밖의 크몽 링크도 실제 목적지를 확인한다',()=>{
  const ld='<script type="application/ld+json">'+JSON.stringify(data().pages.ko.book)+'</script>';
  for (const page of [compare.replace('899460','999999'),compare.replace('kmong.com','example.org'),
    compare.replace(buyButton,''),compare.replace('<a ','<a hidden '),compare.replace('data-store="kmong"',''),
    compare+'<a href="https://kmong.com/gig/99999">구매</a>',buyButton.replace('899460','99999')+compare]) {
    assert.throws(()=>readPage(ld+page),/구매 링크/);
  }
  assert.deepEqual(readPage(ld+buyButton+compare),data().pages.ko);
});

test('한국어 구성별 제목과 버튼은 활성 상태여야 하며 도움말은 구매 버튼이 아니다',()=>{
  const book=data().pages.ko.book;
  const ld='<script type="application/ld+json">'+JSON.stringify([null,book])+'</script>';
  for(const invalid of [compare.replace('질문 3회를 더한 1년','1년, 매주 새 글'),compare.replace('질문 포함','1년 구성'),
    compare.replace('<a ', '<a style="display:none" '),compare.replace('<a ', '<a aria-disabled="true" '),
    compare.replace('<article>', '<article inert>')]) assert.throws(()=>readPage(ld+invalid),/구매 링크/);
  const help='<a href="#faq">도움말</a>';
  assert.deepEqual(readPage(ld+compare.replace('</article>',help+'</article>')),data().pages.ko);
  assert.throws(()=>readPage(ld+'<div inert>'+compare+'</div>'),/비교표/);
});

test('화면 가격, 구매 문구, 구성 순서와 비교표 밖의 구매 경로를 구분한다',()=>{
  const item=data().pages.ko;
  const ld=b=>'<script type="application/ld+json">'+JSON.stringify(b)+'</script>';
  for (const bad of [compare.replace('59,000','39,000'), compare.replace('</h3>','</h3><p>39,000원</p>'),
    compare.replace('질문 포함','질문 미포함'), compare.replace('<article>','<dialog><article>').replace('</article>','</article></dialog>'),
    compare+'<a href="https://example.org/gig/899460">크몽에서 1년 구성 구매</a>']) {
    assert.throws(()=>readPage(ld(item.book)+bad),/구매 링크/);
  }
  const reversed=structuredClone(item.book);
  reversed.offers.reverse();
  const swapped=compare.replace('질문 3회를 더한 1년','TEMP').replace('1년, 매주 새 글','질문 3회를 더한 1년').replace('TEMP','1년, 매주 새 글');
  assert.throws(()=>readPage(ld(reversed)+swapped),/구매 링크/);
  const help='<a href="https://support.kmong.com/hc/ko">크몽 도움말</a>';
  assert.deepEqual(readPage(ld(item.book)+compare.replace('</article>',help+'</article>')),item);
});

test('표준 포트, 가격 태그와 클릭 불가 상태를 구분하고 관련 질문과 닫힌 창은 제외한다',()=>{
  const item=data().pages.ko;
  const ld='<script type="application/ld+json">'+JSON.stringify(item.book)+'</script>';
  for(const extra of ['<a href="https://kmong.com:443/gig/123456">구매하기</a>', '<a href="//kmong.com/gig/123456">보기</a>',
    '<a href="https://example.org/gig/899460">구매하기</a>', '<a href="https://example.org/gig/899460">크몽에서 구매하기 ↗</a>']) assert.throws(()=>readPage(ld+compare+extra),/구매 링크/);
  for(const extra of ['<div class="price"><b>39,000</b>원</div>', '<p style="pointer-events:none">39,000원</p>',
    '<p aria-disabled="true">39,000원</p>', '<span>39,000원</span>']) {
    assert.throws(()=>readPage(ld+compare.replace('</h3>','</h3>'+extra)),/구매 링크/);
  }
  for(const extra of ['<a href="#buy">가격과 구매</a>', '<a href="#faq">크몽 구매 관련 자주 묻는 질문</a>',
    '<dialog><a href="https://kmong.com/gig/123456">크몽에서 구매</a></dialog>']) {
    assert.deepEqual(readPage(ld+compare.replace('</article>',extra+'</article>')),item);
  }
  assert.throws(()=>readPage(ld+compare.replace('<a ', '<a style="pointer-events:none" ')),/구매 링크/);
});
