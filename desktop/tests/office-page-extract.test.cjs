'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {extractPage, attachFeed, applyAnswer, toPage, buildPrompt, fold, parsePrice, parseShipping} = require('../src/office-page-extract.cjs');
const {decodePage} = require('../src/office-page-fetch.cjs');
const base = {finalUrl: 'https://shop.example/board/list', contentType: 'text/html'};
const page = (html, kind) => extractPage({...base, text: html, kind});
const product = offers => ({'@type': 'Product', offers});
const offer = {price: 29000, priceCurrency: 'KRW'};
const ld = (data, html = '<p>판매가 29,000원</p>') => '<script type="application/ld+json">' + JSON.stringify(data) + '</script>' + html;
const answer = (x, over) => applyAnswer(x, {price: '', shipping: '', posts: [], ...over});
const row = x => toPage(x, {...base, owner: 'r1', page: 'p1', http: 200});

test('JSON-LD Product, offers 배열 첫 항목과 AggregateOffer.lowPrice는 보이는 원화만 받는다', () => {
  for (const offers of [offer, [offer, {...offer, price: 100}], {'@type': 'AggregateOffer', lowPrice: '29000.00', priceCurrency: 'KRW'}]) {
    const x = page(ld({'@graph': [product(offers)]}));
    assert.equal(x.fields.price.value, 29000);
    assert.equal(x.fields.price.source, 'jsonld');
    assert.deepEqual(x.missing, ['shipping']);
  }
  for (const doc of [ld({'@graph': [product(offer), product(offer)]}), ld(product({...offer,priceCurrency:'USD'})),
    ld(product({...offer,priceCurrency:undefined})), ld(product(offer), '<p>30,000원</p>'),
    ld(product(offer), '<p>정가 29,000원 할인가 19,000원</p>'),
    ld(product({...offer, price: 3000}), '<p>별도 문의 상품</p><p>배송비 3,000원</p>'),
    ld(product(offer), '<p>상품 문의</p><p>29,000원 이상 무료 배송</p>')]) {
    assert.equal(page(doc).fields.price, undefined);
  }
});

test('상품 둘의 금액이 다르면 AI가 하나의 정확한 문구를 골라도 목록 가격을 채택하지 않는다', () => {
  const listed = page(ld([product(offer), product({...offer,price:18000})],
    '<p>상품 A 판매가 29,000원</p><p>상품 B 판매가 18,000원</p><p>배송비 3,000원</p>'), 'product');
  for (const price of ['판매가 29,000원', '상품 B 판매가 18,000원']) {
    const read = answer(listed, {price, shipping:'배송비 3,000원'});
    assert.equal(read.fields.price, undefined);
    assert.equal(read.fields.shipping.fee, 3000);
  }
  for (const visible of [29000, 18000]) {
    const quote='판매가 '+visible.toLocaleString('en-US')+'원';
    const oneVisible=page(ld([product(offer),product({...offer,price:18000})],'<p>'+quote+'</p>'),'product');
    assert.equal(answer(oneVisible,{price:quote}).fields.price,undefined);
  }
});

test('다중 상품에서는 AI가 등록 주소의 상품 금액을 인용해야 하며 추천 상품이나 불명확한 주소는 비운다', () => {
  const url='https://shop.example/detail?product_no=31';
  const sibling={...product({...offer,price:18000}),url:'https://shop.example/detail?product_no=32'};
  const html='<p>주 상품 판매가 29,000원</p><p>추천 상품 판매가 18,000원</p>';
  const read=(entities,body=html)=>extractPage({...base,finalUrl:url,kind:'product',text:ld(entities,body)});
  for(const identity of [{url},{'@id':url+'#product'}]){
    const main={...product(offer),...identity};
    for(const entities of [[sibling,main],[main,sibling]]){
      const source=read(entities);
      assert.equal(source.fields.price,undefined);
      assert.ok(source.missing.includes('price'));
      const accepted=answer(source,{price:'주 상품 판매가 29,000원'}).fields.price;
      assert.deepEqual(accepted,{value:29000,quote:'주 상품 판매가 29,000원',currency:'KRW',source:'ai'});
      assert.equal(answer(source,{price:'추천 상품 판매가 18,000원'}).fields.price,undefined);
    }
    const stale=read([main,sibling],'<p>정가 29,000원 할인가 24,000원</p><p>추천 상품 판매가 18,000원</p>');
    assert.equal(stale.fields.price,undefined);
    assert.equal(answer(stale,{price:'판매가 18,000원'}).fields.price,undefined);
  }
  const main={...product(offer),'@id':url+'#product'};
  const duplicate=read([main,{...main},sibling]);
  assert.equal(duplicate.fields.price,undefined);
  assert.equal(answer(duplicate,{price:'주 상품 판매가 29,000원'}).fields.price.value,29000);
  const conflict=read([main,{...main,offers:{...offer,price:24000}},sibling]);
  assert.equal(answer(conflict,{price:'주 상품 판매가 29,000원'}).fields.price,undefined);
  const neither=read([sibling,{...main,'@id':url+'0#product'}]);
  assert.equal(answer(neither,{price:'판매가 29,000원'}).fields.price,undefined);
});

test('할인 전 금액은 본문에 보존하고 취소선 밖의 현재 판매가만 검증한다', () => {
  for (const tag of ['del','s','strike']) {
    const markup='<p>정가 <'+tag+'><span>39,000원</span></'+tag+'> <strong>29,000원</strong></p>';
    const discounted=page(ld(product(offer),markup),'product');
    assert.deepEqual(discounted.priceNumbers,[39000,29000]);
    assert.deepEqual(discounted.fields.price,{value:29000,quote:'29,000원',currency:'KRW',source:'jsonld'});
    assert.equal(page(ld(product({...offer,price:39000}),markup),'product').fields.price,undefined);
    const noStructure=page(markup,'product');
    assert.equal(answer(noStructure,{price:'29,000원'}).fields.price.value,29000);
    assert.equal(answer(noStructure,{price:'39,000원'}).fields.price,undefined);
  }
  for (const markup of ['<p>39,000원 <strong>29,000원</strong></p>',
    '<p><del>39,000원</del> 배송비 <strong>29,000원</strong></p>',
    '<p><del>39,000원</del> 적립금 <strong>29,000원</strong></p>',
    '<p><del>39,000원</del> 29,000원 미만일 때 배송비 3,500원</p>']) {
    assert.equal(page(ld(product(offer),markup),'product').fields.price,undefined);
  }
});

test('추천 상품과 겹친 구조 금액은 판매가 근거가 아니며 실제 주상품 소속의 인용만 받는다',()=>{
  const url='https://shop.example/goods?sku=31';
  const main={...product(offer),url,name:'봄머그'};
  const second={...product(offer),url:'https://shop.example/goods?sku=32',name:'여름머그'};
  const third={...product({...offer,price:24000}),url:'https://shop.example/goods?sku=33',name:'겨울잔'};
  const read=(data,body)=>extractPage({...base,finalUrl:url,kind:'product',text:ld(data,body)});
  const stale=read([main,second,third],'<p>봄머그 판매가 24,000원</p><p>여름머그 판매가 29,000원</p><p>겨울잔 판매가 24,000원</p>');
  for(const price of ['29,000원','여름머그 판매가 29,000원','봄머그 판매가 24,000원'])
    assert.equal(answer(stale,{price}).fields.price,undefined);
  const shared=read([main,second],'<p>봄머그 판매가 29,000원</p><p>여름머그 판매가 29,000원</p>');
  assert.equal(answer(shared,{price:'봄머그 판매가 29,000원'}).fields.price,undefined);

  const inline=read([main,third],'<p>주 상품 봄머그 판매가 29,000원 / 추천 상품 겨울잔 판매가 24,000원</p>');
  assert.equal(answer(inline,{price:'봄머그 판매가 29,000원'}).fields.price.value,29000);
  assert.equal(answer(inline,{price:'겨울잔 판매가 24,000원'}).fields.price,undefined);
  const region=read([main,third],'<section itemscope itemtype="https://schema.org/Product" itemid="'+url+'">'+
    '<p>판매가 29,000원</p><aside class="related-products"><p>판매가 24,000원</p></aside></section>');
  assert.equal(answer(region,{price:'판매가 29,000원'}).fields.price.value,29000);
  assert.equal(answer(region,{price:'판매가 24,000원'}).fields.price,undefined);
  const byName=read([main,third],'<article data-product-name="봄머그"><p>판매가 29,000원</p></article>'+
    '<article data-product-name="겨울잔"><p>판매가 24,000원</p></article>');
  assert.equal(answer(byName,{price:'판매가 29,000원'}).fields.price.value,29000);
  assert.equal(answer(byName,{price:'판매가 24,000원'}).fields.price,undefined);
  const unowned=read([main,third],'<p>판매가 29,000원</p>');
  assert.equal(answer(unowned,{price:'판매가 29,000원'}).fields.price,undefined);
  const anchor=read([{...product(offer),'@id':'#a',name:main.name},third],'<p>봄머그 판매가 29,000원</p>');
  assert.equal(answer(anchor,{price:'봄머그 판매가 29,000원'}).fields.price,undefined);
});

test('동일 상품 URL을 반복한 JSON-LD는 금액·상품명이 일치할 때만 AI가 인용할 수 있다',()=>{
  const url='https://shop.example/detail?a=1&b=2';
  const productA={...product(offer),url};
  const duplicate={...product(offer),url:'https://shop.example/detail?b=2&utm_source=app&a=1'};
  const read=copy=>extractPage({...base,finalUrl:url,kind:'product',text:ld([productA,copy])});
  assert.equal(read(duplicate).fields.price,undefined);
  assert.equal(answer(read(duplicate),{price:'판매가 29,000원'}).fields.price.value,29000);
  assert.equal(answer(read({...duplicate,offers:{...offer,price:24000}}),{price:'판매가 29,000원'}).fields.price,undefined);
});

test('상품 표제 뒤의 판매가는 구분자·상품명·금액 라벨의 실제 주체를 확인한다',()=>{
  const url='https://shop.example/goods?sku=31', main={...product(offer),url,name:'봄머그'};
  const other={...product({...offer,price:18000}),url:'https://shop.example/goods?sku=32',name:'겨울잔'};
  const price=(nodes,body,quote='판매가 29,000원')=>answer(extractPage({
    ...base,finalUrl:url,kind:'product',text:ld(nodes,body)
  }),{price:quote}).fields.price?.value;
  const title='<h1>봄머그</h1>';
  assert.equal(price([main,other],title+'<p>봄머그 판매가 29,000원</p>'),29000);
  const nameless={...product(offer),url};
  assert.equal(price([nameless,{...nameless}],title+'<p>판매가 29,000원</p>'),29000);
  for(const divider of [' | ',' / ',' · ','; ']){
    assert.equal(price([main,{...main}],title+'<p>겨울잔'+divider+'판매가 29,000원</p>'),undefined,divider);
    assert.equal(price([main,{...main}],title+'<p>봄머그'+divider+'판매가 29,000원</p>'),29000,divider);
  }
  assert.equal(price([main,other],'<p>봄머그 정가 35,000원, 할인가 29,000원</p>','할인가 29,000원'),29000);
  assert.equal(price([main,other],'<p>봄머그 정가 35,000원, 겨울잔 할인가 29,000원</p>','할인가 29,000원'),undefined);
  for(const colon of [':','：']){
    assert.equal(price([main,other],'<section data-product-url="'+url+'"><p>봄머그'+colon+' 판매가 29,000원</p></section>'),29000);
    assert.equal(price([main,other],'<section data-product-url="'+url+'"><p>겨울잔'+colon+' 판매가 29,000원</p></section>'),undefined);
  }
});

test('가격 사이에 배송이나 대표 상품 표시가 끼어도 마지막에 확인한 상품명을 보존한다',()=>{
  const url='https://shop.example/goods?sku=31', main={...product(offer),url,name:'봄머그'};
  const other={...product({...offer,price:18000}),url:'https://shop.example/goods?sku=32',name:'겨울잔'};
  const read=(nodes,body)=>answer(extractPage({
    ...base,finalUrl:url,kind:'product',text:ld(nodes,body)
  }),{price:'29,000원'}).fields.price?.value;
  for(const [subject,expected] of [['봄머그',29000],['겨울잔',undefined]]){
    const shipping='<section data-product-url="'+url+'"><p>'+subject+' | 무료배송 | 판매가 29,000원</p></section>';
    assert.equal(read([main,other],shipping),expected,shipping);
    for(const marker of ['대표 상품 | 판매가','대표 상품 판매가']){
      const heading='<h1>봄머그</h1><p>'+subject+' | '+marker+' 29,000원</p>';
      assert.equal(read([main,{...main}],heading),expected,heading);
    }
  }
  const ambiguous='<section data-product-url="'+url+'"><p>봄머그 | 무료배송 | 판매가 29,000원</p></section>';
  assert.equal(read([main,{...other,name:'무료배송'}],ambiguous),undefined);
});

test('취소선 앞의 가격 라벨과 상품명을 분리해 현재 금액을 확인한다',()=>{
  const url='https://shop.example/goods?sku=31', main={...product(offer),url,name:'봄머그'};
  const other={...product({...offer,price:18000}),url:'https://shop.example/goods?sku=32',name:'겨울잔'};
  for(const [body,expected] of [
    ['<p>판매가 <del>35,000원</del> 29,000원</p>',29000],
    ['<p>정가 <del>35,000원</del> 판매가 29,000원</p>',29000],
    ['<dl><dt>판매가</dt><dd><del>35,000원</del> 29,000원</dd></dl>',29000],
    ['<p>봄머그 판매가 <del>35,000원</del> 29,000원</p>',29000],
    ['<p>겨울잔 판매가 <del>35,000원</del> 29,000원</p>',undefined],
    ['<p>겨울잔 | 판매가 <del>35,000원</del> 29,000원</p>',undefined],
    ['<p>봄머그특가 <del>35,000원</del> 29,000원</p>',undefined]
  ]){
    const source=extractPage({...base,finalUrl:url,kind:'product',text:ld([main,other],
      '<section data-product-url="'+url+'">'+body+'</section>')});
    assert.equal(answer(source,{price:'29,000원'}).fields.price?.value,expected,body);
    assert.equal(answer(source,{price:'35,000원'}).fields.price,undefined,body);
  }
});

test('같은 상세 주소와 이름을 반복한 상품은 정확한 주 표제 바로 뒤 판매가를 확인한다',()=>{
  const url='https://shop.example/goods?sku=31', main={...product(offer),url,name:'봄머그'};
  const read=(body,nodes=[main,{...main}])=>extractPage({...base,finalUrl:url,kind:'product',text:ld(nodes,body)});
  const sale='<p>판매가 29,000원</p>', title='<h1>봄머그</h1>';
  const source=read(title+sale);
  assert.equal(source.fields.price,undefined);
  assert.equal(answer(source,{price:'판매가 29,000원'}).fields.price?.value,29000);
  for(const body of ['<h1>봄머그 선물세트</h1>'+sale,'<p>봄머그 품절</p>'+sale,
    title+'<h2>함께 본 상품</h2>'+sale,title+'<p>겨울잔 판매가 29,000원</p>',
    '<section>'+title+'</section><section>'+sale+'</section>',title+'<aside>'+sale+'</aside>',
    '<aside>'+title+sale+'</aside>']){
    assert.equal(answer(read(body),{price:'29,000원'}).fields.price,undefined,body);
  }
  for (const copy of [{...main,offers:undefined},{...main,offers:{...offer,price:24000}}])
    assert.equal(answer(read(title+sale,[main,copy]),{price:'29,000원'}).fields.price,undefined);
});

test('다중 상품의 판매가는 전체 상품명과 화면의 상품 범위가 일치할 때 확인한다',()=>{
  const url='https://shop.example/goods?sku=31';
  const main={...product(offer),url,name:'봄머그'};
  const gift={...product({...offer,price:24000}),url:'https://shop.example/goods?sku=32',name:'봄머그 선물 세트 (2개)'};
  const read=(nodes,body)=>extractPage({...base,finalUrl:url,kind:'product',text:ld(nodes,body)});
  const shortName=read([main,gift],'<p>봄머그</p><p>판매가 24,000원</p><p>봄머그 선물 세트 판매가 29,000원</p>');
  assert.equal(answer(shortName,{price:'봄머그 선물 세트 판매가 29,000원'}).fields.price,undefined);
  const linked=read([main,gift],'<p><a href="/goods?sku=31">봄머그</a> 판매가 29,000원</p>'+
    '<p><a href="/goods?sku=32">봄머그 선물 세트</a> 판매가 24,000원</p>');
  assert.equal(answer(linked,{price:'봄머그 판매가 29,000원'}).fields.price?.value,29000);
  assert.equal(answer(linked,{price:'24,000원'}).fields.price,undefined);
  const wrong=read([main,gift],'<p><a href="/goods?sku=32">봄머그</a> 판매가 29,000원</p>');
  assert.equal(answer(wrong,{price:'봄머그 판매가 29,000원'}).fields.price,undefined);
  for(const href of ['/goods?sku=32','/gifts/special-set','https://other.example/gifts/special-set']){
    const unlisted=read([main,{...gift,url:undefined,'@id':'#gift'}],'<p><a href="'+href+'">봄머그</a> 판매가 29,000원</p>');
    assert.equal(answer(unlisted,{price:'29,000원'}).fields.price,undefined,href);
  }
  const sameLine=read([main,{...gift,name:'겨울잔'}],'<p>봄머그 정가 35,000원 겨울잔 판매가 29,000원</p>');
  assert.equal(answer(sameLine,{price:'겨울잔 판매가 29,000원'}).fields.price,undefined);
  const sale=read([main,gift],'<p>봄머그 정가 35,000원 할인가 29,000원</p>');
  assert.equal(answer(sale,{price:'할인가 29,000원'}).fields.price?.value,29000);
  const mixed=read([main,gift],'<p><a href="/goods?sku=31">봄머그</a> 선물 세트 판매가 29,000원</p>');
  assert.equal(answer(mixed,{price:'29,000원'}).fields.price,undefined);
  const conflictingLabel=read([main,gift],'<section data-product-url="'+url+'"><p>봄머그 선물 세트 판매가 29,000원</p></section>');
  assert.equal(answer(conflictingLabel,{price:'29,000원'}).fields.price,undefined);
  const sameName=read([main,{...gift,name:main.name}],'<p>봄머그 판매가 29,000원</p>');
  assert.equal(answer(sameName,{price:'29,000원'}).fields.price,undefined);
  for (const offers of [undefined,offer]) {
    const duplicate={...main,offers};
    const source=read([duplicate,{...duplicate}],'<p>봄머그 품절</p><h2>함께 본 상품</h2><p>겨울잔 판매가 29,000원</p>');
    assert.equal(answer(source,{price:'겨울잔 판매가 29,000원'}).fields.price,undefined);
  }
  const nameless={...product(offer),url};
  const afterHeading=read([nameless,{...nameless}],'<h2>함께 본 상품</h2><p>판매가 29,000원</p>');
  assert.equal(answer(afterHeading,{price:'판매가 29,000원'}).fields.price,undefined);
});

test('상품 목록의 문서 내부 식별자나 목록 주소 자체를 상세 상품 주소로 쓰지 않는다',()=>{
  for(const url of ['https://shop.example/list','https://shop.example/products','https://shop.example/products/list','https://shop.example/product/list.html?cate_no=24','https://shop.example/category/mugs']){
    const other={...product({...offer,price:18000}),url:'https://shop.example/goods/32',name:'겨울잔'};
    for(const identity of [{'@id':url+'#a'},{'@id':url+'#product'},{url}]){
      const source=extractPage({...base,finalUrl:url,kind:'product',
        text:ld([{...product(offer),...identity,name:'봄머그'},other],'<p>봄머그 판매가 29,000원</p>')});
      assert.equal(answer(source,{price:'봄머그 판매가 29,000원'}).fields.price,undefined,url);
    }
  }
});

test('취소선의 배송 조건을 전후 숫자에는 남겨도 현재 JSON-LD와 AI 근거로 쓰지 않는다',()=>{
  const terms=fee=>({...offer,shippingDetails:{'@type':'OfferShippingDetails',shippingRate:{value:fee,currency:'KRW'}}});
  for(const tag of ['del','s','strike']){
    for(const body of ['<p><'+tag+'>배송비 5,000원</'+tag+'></p><p>배송비 3,000원</p>',
      '<p><'+tag+'>배송비 5,000원</'+tag+'> 배송비 3,000원</p>']){
      const direct=page(ld(product(terms(3000)),body),'product');
      assert.deepEqual(direct.shipNumbers,[5000,3000]);
      assert.equal(direct.fields.shipping.fee,3000);
      assert.equal(direct.fields.shipping.quote,'배송비 3,000원');
      assert.equal(page(ld(product(terms(5000)),body),'product').fields.shipping,undefined);
      const fallback=page(body,'shipping');
      assert.equal(answer(fallback,{shipping:'배송비 5,000원'}).fields.shipping,undefined);
      assert.equal(answer(fallback,{shipping:'배송비 3,000원'}).fields.shipping.fee,3000);
    }
  }
});

test('반품이나 정기배송 값 칸의 제한은 같은 표나 정의 목록의 다음 항목에서 끝난다',()=>{
  const terms=fee=>({...offer,shippingDetails:{'@type':'OfferShippingDetails',shippingRate:{value:fee,currency:'KRW'}}});
  for(const label of ['반품 배송비','반품 신청','정기배송']) {
    for(const html of ['<dl><dt>'+label+'</dt><dd>6,000원</dd><dt>배송비</dt><dd>3,000원</dd></dl>',
      '<table><tr><th>'+label+'</th><td>6,000원</td><th>배송비</th><td>3,000원</td></tr></table>',
      '<dl><dt>'+label+'</dt><dd><p>신청 안내</p><p>배송비 6,000원</p></dd><dd>배송비 8,000원</dd><dt>배송비</dt><dd>3,000원</dd></dl>']){
      const source=page(html,'shipping');
      assert.deepEqual(source.shippingValues,{fee:3000},html);
      assert.equal(answer(source,{shipping:'배송비 3,000원'}).fields.shipping?.fee,3000,html);
      assert.equal(answer(source,{shipping:'배송비 6,000원'}).fields.shipping,undefined,html);
      assert.equal(page(ld(product(terms(3000)),html),'product').fields.shipping?.fee,3000,html);
      assert.equal(page(ld(product(terms(6000)),html),'product').fields.shipping,undefined,html);
    }
  }
  for(const boundary of ['<dl><dt><a href="/delivery-info">배송비</a></dt><dd></dd></dl>',
    '<table><tr><th>배송비</th><td></td></tr></table>','<section><p>배송비</p></section>']){
    const body=boundary+'<p itemprop="price">29,000원</p>';
    assert.deepEqual(page(body,'shipping').shippingValues,{});
    assert.equal(answer(page(body,'shipping'),{shipping:'배송비 29,000원'}).fields.shipping,undefined);
    assert.equal(page(ld(product(offer),body),'product').fields.price?.value,29000);
  }
});

test('배송과 가격 라벨을 감싸는 줄·목록 항목의 중첩 래퍼에서도 같은 필드의 값만 연결한다',()=>{
  for (const html of ['<div class="info"><span>배송비</span><div>3,000원</div></div>',
    '<li><strong>배송비</strong><p>3,000원 (50,000원 이상 무료)</p></li>',
    '<div class="row"><div>배송비</div><div><p>3,000원</p></div></div>']){
    const read=page(html,'product');
    assert.equal(read.shippingValues.fee,3000,html);
    assert.equal(answer(read,{shipping:'배송비 3,000원'}).fields.shipping?.fee,3000,html);
    assert.equal(answer(read,{price:'3,000원'}).fields.price,undefined,html);
  }
  const price=page('<div class="row"><div>정가</div><div><p>39,000원</p></div></div><p>할인가 29,000원</p>','product');
  assert.equal(answer(price,{price:'39,000원'}).fields.price,undefined);
  for (const html of ['<ul><li>배송비</li><li>29,000원</li></ul>',
    '<div class="row"><span>배송비</span><p itemprop="price">29,000원</p></div>']){
    const read=page(html,'product');
    assert.equal(read.shippingValues.fee,undefined,html);
    assert.equal(answer(read,{price:'29,000원'}).fields.price?.value,29000,html);
  }
});

test('중첩 정의 목록과 표는 둘러싼 값 칸의 반품 배송 범위를 보존한다',()=>{
  for(const restricted of ['<table><tr><th>교환/반품</th><td><dl><dt>배송비</dt><dd>6,000원</dd></dl></td></tr></table>',
    '<dl><dt>반품 안내</dt><dd><table><tr><th>배송비</th><td>6,000원</td></tr></table></dd></dl>']){
    const read=page(restricted+'<p>배송비 3,000원</p>','shipping');
    assert.deepEqual(read.shippingValues,{fee:3000},restricted);
    assert.equal(answer(read,{shipping:'배송비 6,000원'}).fields.shipping,undefined);
    assert.equal(answer(read,{shipping:'배송비 3,000원'}).fields.shipping?.fee,3000);
  }
  const general=page('<section><p>반품 안내</p><p>배송비 6,000원</p><p>일반 배송</p><p>배송비 3,000원</p></section>','shipping');
  assert.deepEqual(general.shippingValues,{fee:3000});
});

test('표에 명시된 headers가 같은 표 안의 배송비·판매가·반품 열만 연결한다',()=>{
  const table='<table><thead><tr><th id="sale" scope="col">판매가</th><th id="fee" scope="col">배송비</th>'+
    '<th id="ret">반품 배송비</th></tr></thead><tbody><tr><td headers="sale">29,000원</td>'+
    '<td headers="fee">3,000원</td><td headers="ret">6,000원</td></tr></tbody></table>';
  const read=page(table,'product');
  assert.deepEqual(read.shippingValues,{fee:3000});
  assert.equal(answer(read,{shipping:'배송비 3,000원'}).fields.shipping?.fee,3000);
  assert.equal(answer(read,{shipping:'배송비 6,000원'}).fields.shipping,undefined);
  assert.equal(answer(read,{price:'3,000원'}).fields.price,undefined);
  assert.equal(answer(read,{price:'29,000원'}).fields.price?.value,29000);
  assert.deepEqual(page('<table><tr><th id="fee">배송비</th></tr></table><table><tr><td headers="fee">29,000원</td></tr></table>','shipping').shippingValues,{});
  for(const attrs of ['itemprop="price"','data-product-url="/goods?sku=other"']){
    const conflict='<table><tr><th id="fee">배송비</th><th>설명</th></tr><tr><td '+attrs+' headers="fee">29,000원</td></tr></table>';
    assert.deepEqual(page(conflict,'shipping').shippingValues,{},attrs);
  }
});

test('표의 행 제목과 열 참조를 함께 적용하고 취소선 머리글은 현재 요금의 근거에서 뺀다',()=>{
  const feeCell='<td headers="fee"><div role="group">6,000원</div></td>';
  const price=price=>product({...offer,shippingDetails:{'@type':'OfferShippingDetails',shippingRate:{value:price,currency:'KRW'}}});
  for(const markup of [
    '<table><thead><tr><th id="fee" scope="col">배송비</th></tr></thead><tbody><tr><th scope="row">반품 안내</th>'+feeCell+'</tr></tbody></table>',
    '<table><tr><th id="fee"><del>배송비</del></th><th>비고</th></tr><tr>'+feeCell+'</tr></table>',
    '<table><tr><th id="fee">반품 배송비</th></tr><tr><td headers="fee">배송비 6,000원</td></tr></table>']){
    const read=page(markup,'shipping');
    assert.deepEqual(read.shippingValues,{});
    assert.equal(answer(read,{shipping:'배송비 6,000원'}).fields.shipping,undefined);
    assert.equal(page(ld(price(6000),markup),'product').fields.shipping,undefined);
  }
  const ordinary='<table><tr><th id="fee">배송비</th>'+feeCell+'</tr></table>';
  assert.equal(page(ordinary,'shipping').shippingValues.fee,6000);
  assert.equal(answer(page(ordinary,'shipping'),{shipping:'배송비 6,000원'}).fields.shipping?.fee,6000);
});

test('서로 다른 상품가와 배송비 표지를 분리하고 명시된 값 칸 내부의 배송 요금은 복원한다',()=>{
  const body='<div><div><p>배송비</p></div><div class="price" aria-label="판매가"><p>29,000원</p></div></div>';
  const source=page(body,'product');
  assert.deepEqual(source.shippingValues,{});
  assert.equal(answer(source,{shipping:'배송비 29,000원'}).fields.shipping,undefined);
  assert.equal(answer(source,{price:'29,000원'}).fields.price?.value,29000);
  for(const markup of [
    '<div class="info"><span>배송비</span><div role="group">3,000원</div></div>',
    '<dl><dt>배송비</dt><dd><ul><li>3,000원</li></ul></dd></dl>',
    '<table><tr><th>배송비</th><td><ul><li>3,000원 (50,000원 이상 구매 시 무료)</li><li>제주 6,000원</li></ul></td></tr></table>']){
    const read=page(markup,'product');
    assert.equal(read.shippingValues.fee,3000,markup);
    assert.equal(answer(read,{price:'3,000원'}).fields.price,undefined,markup);
  }
});

test('배치용 표 값 칸의 문서 표제는 다음 절에서 끝나며 정식 반품 라벨은 자손 값 칸을 제한한다',()=>{
  for(const title of ['국내 일반 배송 안내','전국 기본 배송 정책','일반 배송']){
    for(const [tag,start,end] of [['p','<section>','</section>'],['h3','<table><tr><td>','</td></tr></table>'],
      ['p','<dl><dt>안내</dt><dd>','</dd></dl>']]){
      const html=start+'<'+tag+'>교환/반품 안내</'+tag+'><p>배송비 6,000원</p><'+tag+'>'+title+'</'+tag+'><p>배송비 3,000원</p>'+end;
      assert.deepEqual(page(html,'shipping').shippingValues,{fee:3000},html);
    }
  }
});

test('카페24의 가격 표시용 클래스는 같은 표·정의 항목의 배송비를 상품 가격으로 바꾸지 않는다',()=>{
  const quote='배송비 3,000원 (50,000원 이상 구매 시 무료)';
  const value='<strong>3,000원</strong> (50,000원 이상 구매 시 무료)';
  const details={'@type':'OfferShippingDetails',shippingRate:{value:3000,currency:'KRW'},
    freeShippingThreshold:{value:50000,currency:'KRW'}};
  for(const body of ['<table><tr><th>배송비</th><td><span class="delv_price_B">'+value+'</span></td></tr></table>',
    '<dl><dt>배송비</dt><dd><span class="price">'+value+'</span></dd></dl>',
    '<section class="price_wrap"><table><tr><th>배송비</th><td>'+value+'</td></tr></table></section>']){
    const read=page(body,'product'), parsed=answer(read,{shipping:quote,price:'3,000원'}).fields;
    assert.deepEqual(read.shippingValues,{fee:3000,freeOver:50000},body);
    assert.deepEqual([parsed.shipping?.fee,parsed.shipping?.freeOver,parsed.price],[3000,50000,undefined],body);
    const structured=page(ld(product({...offer,price:3000,shippingDetails:details}),body),'product').fields;
    assert.deepEqual([structured.shipping?.source,structured.shipping?.fee,structured.shipping?.freeOver,structured.price],
      ['jsonld',3000,50000,undefined],body);
  }
});

test('참조된 반품 열은 값 칸의 중첩된 표와 정의 목록 아래까지 적용되고 일반 열에서 끝난다',()=>{
  for(const nested of ['<dl><dt>비용</dt><dd>배송비 6,000원</dd></dl>','<table><tr><th>배송비</th><td>6,000원</td></tr></table>']){
    const markup='<table><tr><th id="ret">반품 안내</th><th id="delivery">배송비</th></tr>'+
      '<tr><td headers="ret"><p>요금 안내</p>'+nested+'</td><td headers="delivery">3,000원</td></tr></table>';
    const read=page(markup,'shipping');
    assert.deepEqual(read.shippingValues,{fee:3000});
    assert.equal(answer(read,{shipping:'배송비 6,000원'}).fields.shipping,undefined);
    assert.equal(answer(read,{shipping:'배송비 3,000원'}).fields.shipping?.fee,3000);
  }
});

test('제목용 래퍼 안의 반품 표제는 같은 절 본문을 제한하고 독립 그룹 둘의 금액은 합치지 않는다',()=>{
  const section='<table><tr><td><section><div><h3>반품 안내</h3></div><p>배송비 6,000원</p></section>'+
    '<section><h3>배송 안내</h3><p>배송비 3,000원</p></section></td></tr></table>';
  assert.deepEqual(page(section,'shipping').shippingValues,{fee:3000});
  const groups='<div><div role="group">배송비</div><div role="group">29,000원</div></div>';
  for(const body of [groups,'<table><tr><td>'+groups+'</td></tr></table>','<dl><dt>안내</dt><dd>'+groups+'</dd></dl>'])
    assert.deepEqual(page(body,'shipping').shippingValues,{});
  const typed='<div class="price-info"><p>판매가 29,000원</p><p>배송비 3,000원</p></div>';
  assert.deepEqual(page(typed,'product').shippingValues,{fee:3000});
  const same='<div role="group"><span>배송비</span><div role="group">3,000원</div></div>';
  assert.deepEqual(page(same,'shipping').shippingValues,{fee:3000});
});

test('제목만 감싼 블록을 지나되 반품 본문까지 포함한 블록에서 제한을 끝낸다',()=>{
  for(const container of ['section','main','article','aside','li','td','dd']){
    const wrap=s=>container==='td' ? '<table><tr><td>'+s+'</td></tr></table>' :
      container==='dd' ? '<dl><dt>안내</dt><dd>'+s+'</dd></dl>' : '<'+container+'>'+s+'</'+container+'>';
    const normal='<div><p>배송비 3,000원</p></div>';
    for(const restricted of ['<div><h3>반품 안내</h3><p>배송비 6,000원</p></div>',
      '<div><div><div><h3>교환/반품 안내</h3></div></div><p>반품 배송비 6,000원</p></div>']){
      const source=page(wrap(restricted+normal),'shipping');
      assert.deepEqual(source.shippingValues,{fee:3000},container);
      assert.equal(answer(source,{shipping:'배송비 3,000원'}).fields.shipping?.fee,3000);
      assert.equal(answer(source,{shipping:'배송비 6,000원'}).fields.shipping,undefined);
    }
    const titleOnly=page(wrap('<div><div><h3>반품 안내</h3></div></div><p>배송비 6,000원</p>'),'shipping');
    assert.deepEqual(titleOnly.shippingValues,{});
  }
});

test('한 문단에서도 배송 라벨 옆의 판매가 숫자는 배송비로 저장하지 않는다',()=>{
  const label='<span class="shipping-fee">배송비</span> ';
  const productAmount='<span itemprop="price">29,000원</span>';
  const rate=fee=>({...offer,shippingDetails:{'@type':'OfferShippingDetails',shippingRate:{value:fee,currency:'KRW'}}});
  for (const body of ['<p>'+label+productAmount+'</p>',
    '<p>배송비 <span itemprop="price"><b>29,</b>000</span>원</p>',
    '<p>'+label+'<span aria-label="판매가">29,000</span>원</p>']){
    const read=page(body,'product');
    assert.ok(read.priceNumbers.includes(29000));
    assert.deepEqual(read.shippingValues,{});
    assert.equal(answer(read,{shipping:'배송비 29,000원'}).fields.shipping,undefined);
    assert.equal(page(ld(product(rate(29000)),body),'product').fields.shipping,undefined);
  }
  const both='<p>'+label+productAmount+' / 국내 기본 배송비 <span itemprop="shippingRate">3,000원</span></p>';
  const current=page(both,'product');
  assert.deepEqual(current.shippingValues,{fee:3000});
  assert.equal(answer(current,{shipping:'국내 기본 배송비 3,000원'}).fields.shipping?.fee,3000);
  const receipt=page(ld(product(rate(3000)),both),'product').fields.shipping;
  assert.equal(receipt?.fee,3000);
  assert.ok(fold(current.paragraphs.join(' ')).includes(receipt.quote));
  const repeated='<p>판매가 <span itemprop="price">3,000원</span> / 기본 배송비 3,000원</p>';
  for (const shipping of ['기본 배송비 3,000원','판매가 3,000원 / 기본 배송비 3,000원'])
    assert.equal(answer(page(repeated,'product'),{shipping}).fields.shipping?.fee,3000);
});

test('반품 표제의 링크와 부제는 본문이 아니며 aria-labelledby가 지정한 절은 끝까지 제한한다',()=>{
  for(const heading of ['<div><h3>반품 안내</h3><a>자세히 보기</a></div>',
    '<div><h3>반품 안내</h3><p>수령 후 7일 이내 신청</p><a href="/help">배송 안내 자세히 보기</a></div>']){
    const read=page('<section>'+heading+'<p>배송비 6,000원</p></section><p>배송비 3,000원</p>','shipping');
    assert.deepEqual(read.shippingValues,{fee:3000});
    assert.equal(answer(read,{shipping:'배송비 6,000원'}).fields.shipping,undefined);
  }
  for(const body of ['<p>수령 후 7일 이내 신청</p>','<p>교환 배송비 8,000원</p>']){
    const read=page('<section aria-labelledby="info returns"><div><h3 id="returns">반품 안내</h3>'+
      body+'</div><p>배송비 6,000원</p></section><p>일반 배송비 3,000원</p>','shipping');
    assert.deepEqual(read.shippingValues,{fee:3000});
    assert.equal(answer(read,{shipping:'배송비 6,000원'}).fields.shipping,undefined);
    assert.equal(answer(read,{shipping:'일반 배송비 3,000원'}).fields.shipping?.fee,3000);
  }
});

test('반품 신청 설명 뒤에 독립된 일반 배송 절은 표제 단계와 관계없이 기본료를 제공한다',()=>{
  const intro='<div class="return"><h3>교환/반품 안내</h3><p>수령 후 7일 이내 신청</p></div>';
  for(const policy of ['<div class="delivery"><h4>배송 안내</h4><p>배송비 3,000원</p></div>',
    '<div><strong>배송 안내</strong><p>배송비 3,000원</p></div>',
    '<section aria-label="일반 배송 안내"><p>일반 배송비 3,000원</p></section>',
    '<div role="region" aria-label="국내 기본 배송 정책"><p>배송비 3,000원</p></div>']){
    const read=page('<section>'+intro+policy+'</section>','shipping');
    assert.deepEqual(read.shippingValues,{fee:3000},policy);
    assert.equal(answer(read,{shipping:'배송비 3,000원'}).fields.shipping?.fee,3000,policy);
  }
  for(const unmarked of ['<div><p>배송비 6,000원</p></div>',
    '<div><a href="/help">배송 안내</a><p>배송비 6,000원</p></div>']){
    const read=page('<section>'+intro+unmarked+'</section>','shipping');
    assert.deepEqual(read.shippingValues,{},unmarked);
    assert.equal(answer(read,{shipping:'배송비 6,000원'}).fields.shipping,undefined,unmarked);
  }
});

test('aria-labelledby가 참조하는 반품 및 일반 배송 표제가 같은 절을 나누면 각 요금을 소속에 맞게 읽는다',()=>{
  for(const second of ['h3','h4']){
    const content='<h3 id="returns">반품 안내</h3><p>배송비 6,000원</p><'+second+
      ' id="delivery">배송 안내</'+second+'><p>일반 배송비 3,000원</p>';
    const read=page('<section aria-labelledby="returns delivery">'+content+'</section>','shipping');
    assert.deepEqual(read.shippingValues,{fee:3000},second);
    assert.equal(answer(read,{shipping:'일반 배송비 3,000원'}).fields.shipping?.fee,3000);
    assert.equal(answer(read,{shipping:'배송비 6,000원'}).fields.shipping,undefined);
    const onlyReturns=page('<section aria-labelledby="returns">'+content+'</section>','shipping');
    assert.deepEqual(onlyReturns.shippingValues,{});
  }
});

test('같은 문단에 반복된 인용은 판매가 표시가 다른 각 위치에서 배송비 근거를 확인한다',()=>{
  const quote='기본 배송비 3,000원 / 판매가 29,000원';
  const sale='<span itemprop="price">29,000원</span>';
  const hidden='기본 배송비 <span itemprop="price">3,000원</span> / 판매가 '+sale;
  const live='기본 배송비 3,000원 / 판매가 '+sale;
  for(const body of [hidden+' / '+live,live+' / '+hidden,Array(50).fill(hidden).concat(live).join(' / ')]){
    const read=page('<p>'+body+'</p>','shipping');
    assert.equal(answer(read,{shipping:quote}).fields.shipping?.fee,3000);
  }
  assert.equal(answer(page('<p>'+hidden+' / '+hidden+'</p>','shipping'),{shipping:quote}).fields.shipping,undefined);
});

test('같은 SKU 배송안내에 붙은 요금은 읽고 다른 SKU 안내나 상품 카드의 요금은 제외한다',()=>{
  const url='https://shop.example/goods?sku=31', main={...product(offer),url,name:'봄머그'};
  const other={...product({...offer,price:24000}),url:'https://shop.example/goods?sku=33',name:'겨울잔'};
  for(const [href,cost] of [['/product/shipping-info.html?sku=31',3000],['/product/delivery-guide?sku=31',3000],
    ['/product/shipping-info.html?sku=32',undefined],['/goods?sku=32',undefined]]){
    const source=extractPage({...base,finalUrl:url,kind:'product',
      text:ld([main,other],'<section data-product-url="'+url+'"><a href="'+href+'">배송비 3,000원</a></section>')});
    assert.equal(source.shippingValues.fee,cost,href);
    assert.equal(answer(source,{shipping:'배송비 3,000원'}).fields.shipping?.fee,cost,href);
  }
});

test('온전한 상품 가격 인용은 셀 그대로 쓰고 다른 SKU 카드의 판매·배송 문구는 주상품에서 제외한다',()=>{
  const url='https://shop.example/goods?sku=31', main={...product(offer),url,name:'봄머그'};
  const other={...product({...offer,price:24000}),url:'https://shop.example/goods?sku=33',name:'겨울잔'};
  const source=body=>extractPage({...base,finalUrl:url,kind:'product',text:ld([main,other],'<section data-product-url="'+url+'">'+body+'</section>')});
  const read=source('<table><tr><th id="sale">판매가</th><th>비고</th></tr><tr><td headers="sale">봄머그 판매가 29,000원</td></tr></table>');
  assert.equal(answer(read,{price:'봄머그 판매가 29,000원'}).fields.price?.value,29000);
  assert.ok(read.paragraphs.includes('봄머그 판매가 29,000원'));
  for(const [card,shipping] of [['판매가 29,000원 | 무료배송','무료배송'],
    ['판매가 29,000원 | 전 상품 무료배송','전 상품 무료배송'],
    ['<p>가을컵</p><p>전 상품 무료배송</p><p>판매가 29,000원</p>','전 상품 무료배송']]){
    const foreign=source('<a href="/goods?sku=32">'+card+'</a>');
    const prompt=JSON.parse(buildPrompt(foreign).split('\n')[1]);
    assert.ok(prompt.text.includes(shipping));
    assert.deepEqual(foreign.shippingValues,{});
    const fields=answer(foreign,{price:'판매가 29,000원',shipping}).fields;
    assert.equal(fields.price,undefined);
    assert.equal(fields.shipping,undefined);
    const own=source('<a href="/goods?sku=31">'+card+'</a>');
    assert.equal(answer(own,{shipping}).fields.shipping?.freeOver,shipping==='전 상품 무료배송' ? 0 : undefined);
  }
});

test('명시된 Product.url의 상세 문서 앵커와 실제 목록·검색 하위 경로를 구분한다',()=>{
  const url='https://shop.example/goods?sku=31', main={...product(offer),url,name:'봄머그'};
  const other={...product({...offer,price:21000}),url:'https://shop.example/goods?sku=32',name:'옆상품'};
  const body='<p>봄머그 판매가 29,000원</p><dl><dt><a href="/product/shipping-info.html">배송비</a></dt><dd>3,000원</dd></dl>';
  const read=(finalUrl,identity)=>extractPage({...base,kind:'product',finalUrl,text:ld([{...main,url:undefined,...identity},other],body)});
  assert.equal(answer(read(url,{url:url+'#description'}),{price:'봄머그 판매가 29,000원'}).fields.price?.value,29000);
  assert.equal(answer(read(url,{'@id':url+'#arbitrary'}),{price:'봄머그 판매가 29,000원'}).fields.price,undefined);
  assert.deepEqual(read(url,{url}).shippingValues,{fee:3000});
  for (const path of ['/list/mugs','/search/mugs','/product/list/mugs','/search/mugs?sku=31']){
    const list='https://shop.example'+path;
    for(const identity of [{url:list},{'@id':list}]){
      assert.equal(answer(read(list,identity),{price:'봄머그 판매가 29,000원'}).fields.price,undefined,path);
    }
  }
});

test('취소선 앞의 지역과 별도 반품 안내 표제는 그 아래 현재 요금에도 적용된다',()=>{
  const terms=fee=>({...offer,shippingDetails:{'@type':'OfferShippingDetails',shippingRate:{value:fee,currency:'KRW'}}});
  const region='<p>제주 <del>배송비 5,000원</del> 배송비 6,000원</p>';
  assert.deepEqual(page(region,'shipping').shippingValues,{});
  assert.equal(page(ld(product(terms(6000)),region),'product').fields.shipping,undefined);
  assert.equal(answer(page(region,'shipping'),{shipping:'배송비 6,000원'}).fields.shipping,undefined);
  for (const title of ['제주 배송 안내','반품 안내']){
    const nested='<section><h2>'+title+'</h2><dl><dt>반품 신청</dt><dd>7일 이내</dd></dl><h3>배송 안내</h3><p>기본 배송비 6,000원</p></section>';
    assert.deepEqual(page(nested,'shipping').shippingValues,{});
    assert.equal(page(ld(product(terms(6000)),nested),'product').fields.shipping,undefined);
    assert.equal(answer(page(nested,'shipping'),{shipping:'기본 배송비 6,000원'}).fields.shipping,undefined);
  }
  for(const heading of ['h2','p']){
    const returns='<section><'+heading+'>반품 안내</'+heading+'><p>신청은 7일 이내입니다.</p>'+
      '<p>먼저 고객 센터에 문의해 주세요.</p><p>배송비 6,000원</p></section>';
    for(const body of [returns+'<section><p>배송비 3,000원</p></section>',
      '<p>기본 배송비 3,000원</p>'+returns,
      '<'+heading+'>반품 안내</'+heading+'><p>신청은 7일 이내입니다.</p><p>배송비 6,000원</p><h2>배송 안내</h2><p>배송비 3,000원</p>']){
      assert.deepEqual(page(body,'shipping').shippingValues,{fee:3000},body);
      assert.equal(page(ld(product(terms(3000)),body),'product').fields.shipping?.fee,3000,body);
      assert.equal(page(ld(product(terms(6000)),body),'product').fields.shipping,undefined,body);
      assert.equal(answer(page(body,'shipping'),{shipping:'배송비 6,000원'}).fields.shipping,undefined,body);
      assert.equal(answer(page(body,'shipping'),{shipping:'배송비 3,000원'}).fields.shipping?.fee,3000,body);
    }
  }
});

test('메타만 있는 상품과 일반 배송 조건을 대조하고 모든 칸을 채우면 AI를 생략한다', () => {
  for (const prefix of ['product:price:', 'og:price:']) {
    const x = page('<meta content="29000" property="' + prefix + 'amount"><meta property="' + prefix + 'currency" content="KRW"><p>29,000원</p>');
    assert.equal(x.fields.price.source, 'meta');
  }
  const shippingDetails = {'@type': 'OfferShippingDetails', shippingRate:{value:3000,currency:'KRW'},
    freeShippingThreshold:{value:50000,currency:'KRW'}};
  const x = page(ld(product({...offer, shippingDetails}), '<p>판매가 29,000원</p><p>배송비 3,000원 / 50,000원 이상 구매 시 무료</p>'));
  assert.deepEqual([x.fields.shipping.fee, x.fields.shipping.freeOver], [3000, 50000]);
  assert.equal(x.fields.shipping.source, 'jsonld');
  assert.equal(buildPrompt(x), '');
  assert.equal(page(ld(product({...offer, shippingDetails}))).fields.shipping, undefined);
});

test('상품 목록과 스크립트 전용 페이지를 구별하고 숨긴 본문을 숫자로 쓰지 않는다', () => {
  const x = page('<p>1원 2원 3원 4원 5원 6원</p>');
  assert.equal(x.status, 'list_page');
  assert.equal(page('<script>상품 정보 3,000원</script><div id="root"></div>').status, 'script_only');
  assert.deepEqual(page('<style>77원</style><template>88원</template><div hidden>99원</div><p>10원</p>').priceNumbers, [10]);
});

test('값 표기, 정가, 할인, 단위금액, 포인트, 복수 판매가를 구별한다', () => {
  for (const [quote, value] of [
    ['29,000원',29000], ['₩29,000',29000], ['2만 9천 원',29000], ['3만원',30000],
    ['5만 9,900원',59900], ['5만9,900원',59900], ['1억 2,000만원',120000000], ['1조 2,000만원',undefined],
    ['성심당 3,000원',3000], ['흑당 4,500원',4500], ['식당 7,000원',7000], ['1인당 3,000원',undefined],
    ['12,900원 (1매당 129원)',12900], ['12,900원 (kg당 129원)',12900],
    ['₩12,000.00',12000], ['₩12,000.50',undefined], ['₩12,34',undefined], ['₩1234.',1234],
    ['정가 39,000원 할인가 29,000원',29000], ['12,000원 (100g당 1,200원)',12000],
    ['29,000원 적립 290원',29000], ['쿠폰 3,000원',undefined], ['소비자가 39,000원',undefined],
    ['12,000원 15,000원',undefined], ['특가 1만원 최종가 8천원',undefined]
  ]) assert.equal(parsePrice(quote), value, quote);
  for (const unit of ['장','롤','병','캔','포','봉','정']) {
    assert.equal(parsePrice('12,900원 (1'+unit+'당 129원)'),12900,unit);
  }
});

test('AI가 가격 숫자만 베꼈을 때 정가, 적립금, 단위가격과 모호한 판매가를 원문에서 다시 가린다', () => {
  const cases=[
    ['정가 39,000원 할인가 29,000원','39,000원',undefined],
    ['정가 39,000원 할인가 29,000원','29,000원',29000],
    ['판매가 29,000원 적립 290원','290원',undefined],
    ['12,000원 (100g당 1,200원)','1,200원',undefined],
    ['배송비 3,000원','3,000원',undefined],
    ['39,000원 또는 29,000원','29,000원',undefined],
    ['판매가 39,000원 특가 29,000원','29,000원',undefined]
  ];
  for(const [text,price,expected] of cases)
    assert.equal(answer(page('<p>'+text+'</p>','product'),{price}).fields.price?.value,expected,text);
  const table=page('<dl><dt>정가</dt><dd>39,000원</dd><dt>할인가</dt><dd>29,000원</dd></dl>','product');
  assert.equal(answer(table,{price:'39,000원'}).fields.price,undefined);
  assert.equal(answer(table,{price:'29,000원'}).fields.price.value,29000);
  assert.equal(answer(table,{price:'정가 39,000원 할인가 29,000원'}).fields.price.value,29000);
});

test('제주 추가 요금과 정기배송을 따로 표시한 표의 짧은 인용을 일반 조건으로 받지 않는다', () => {
  for(const [label,detail] of [['제주 추가','배송비 5,000원'],['도서산간 추가 배송비','5,000원'],['정기배송','2만원 이상 무료']]){
    const source=page('<dl><dt>'+label+'</dt><dd>'+detail+'</dd></dl>','shipping');
    assert.equal(answer(source,{shipping:detail}).fields.shipping,undefined,label);
  }
  const regular=page('<p>배송비 3,000원</p><p>50,000원 이상 무료</p>','shipping');
  const result=answer(regular,{shipping:'배송비 3,000원 50,000원 이상 무료'}).fields.shipping;
  assert.deepEqual([result.fee,result.freeOver],[3000,50000]);
  const lines=['배송비 3,000원','제주 추가 배송비 5,000원','50,000원 이상 무료배송'];
  assert.deepEqual(parseShipping(lines.join('\n')), {freeOver:50000, fee:3000});
  const mixed=page(lines.map(line=>'<p>'+line+'</p>').join(''),'shipping');
  const combined=answer(mixed,{shipping:lines.join(' ')}).fields.shipping;
  assert.deepEqual([combined.fee,combined.freeOver],[3000,50000]);
  assert.equal(answer(mixed,{shipping:'배송비 5,000원'}).fields.shipping,undefined);
});

test('일반 안내 링크가 라벨이나 값에 있어도 배송비와 무료 기준을 같은 조건으로 읽는다',()=>{
  const terms=product({price:3000,priceCurrency:'KRW',shippingDetails:{'@type':'OfferShippingDetails',
    shippingRate:{value:3000,currency:'KRW'},freeShippingThreshold:{value:50000,currency:'KRW'}}});
  const detail='<a href="/guide/delivery">자세히 보기</a>';
  for(const cells of [
    '<table><tr><th>배송비</th><td>3,000원 '+detail+'</td></tr></table>',
    '<dl><dt><a href="/guide">배송비</a></dt><dd>3,000원</dd></dl>',
  ]){
    const body=cells+'<p>50,000원 이상 구매 시</p><p>무료 배송 '+detail+'</p>';
    const plain=page(body,'product');
    assert.equal(answer(plain,{price:'3,000원',shipping:'배송비 3,000원'}).fields.price,undefined);
    assert.equal(answer(plain,{shipping:'배송비 3,000원'}).fields.shipping.fee,3000);
    assert.equal(answer(plain,{shipping:'50,000원 이상 구매 시 무료 배송'}).fields.shipping.freeOver,50000);
    const structured=page(body+ld(terms,''),'product');
    assert.equal(structured.fields.price,undefined);
    assert.equal(structured.fields.shipping.fee,3000);
    assert.equal(structured.fields.shipping.freeOver,50000);
  }
});

test('실제 서로 다른 상품을 가리키는 링크 사이에는 배송 라벨과 값을 이어 붙이지 않는다',()=>{
  const first={...product(offer),url:'/items/a'}, second={...product(offer),url:'/items/b'};
  const body='<dl><dt><a href="/items/a">배송비</a></dt><dd><a href="/items/b">3,000원</a></dd></dl>';
  const source=page(body+ld([first,second],''),'shipping');
  assert.deepEqual(source.paragraphs,['배송비','3,000원']);
  assert.equal(answer(source,{shipping:'배송비 3,000원'}).fields.shipping,undefined);
});

test('연속된 블록의 배송 기준과 혜택을 읽으며 같은 행의 지역 한정도 유지한다', () => {
  const split=(...lines)=>page(lines.map(s=>'<div>'+s+'</div>').join(''),'shipping');
  const regular=split('50,000원 이상','무료배송');
  assert.equal(answer(regular,{shipping:'50,000원 이상 무료배송'}).fields.shipping.freeOver,50000);
  assert.equal(answer(split('배송비','3,000원'),{shipping:'배송비 3,000원'}).fields.shipping.fee,3000);
  const special=split('제주 추가','50,000원 이상','무료배송');
  assert.equal(answer(special,{shipping:'50,000원 이상 무료배송'}).fields.shipping,undefined);
  const unrelated=split('50,000원 이상','회원 전용','무료배송');
  assert.equal(answer(unrelated,{shipping:'50,000원 이상 무료배송'}).fields.shipping,undefined);
});

test('긴 가격표 한 문단에서도 짧은 배송비 근거의 값과 한도를 지킨다', () => {
  const paragraphs='<p>'+('배송비 3,000원 '.repeat(6000))+'</p>';
  const source=page(paragraphs,'shipping');
  const data=JSON.parse(buildPrompt(source).split('\n').slice(1).join('\n'));
  assert.ok(data.text.length<=12000);
  assert.equal(answer(source,{shipping:'배송비 3,000원'}).fields.shipping.fee,3000);
});

test('배송 기준, 배송비, 무조건 무료와 특수 지역·정기배송을 구별한다', () => {
  for (const [quote, result] of [
    ['3만원 이상 무료배송',{freeOver:30000}], ['무료배송(5만원 이상)',{freeOver:50000}],
    ['5만 원 미만 구매 시 배송비 3,000원',{freeOver:50000,fee:3000}],
    ['주문 금액 30,000원 미만일 때 배송비 3,500원을 추가합니다',{freeOver:30000,fee:3500}],
    ['배송비 3,000원 / 50,000원 이상 구매 시 무료',{freeOver:50000,fee:3000}],
    ['전 상품 무료 배송',{freeOver:0}], ['전 상품 5만원 이상 무료배송',{freeOver:50000}], ['전 상품 일정 금액 이상 무료배송',{}], ['조건 없이 무료 배송',{freeOver:0}], ['무료배송',{}],
    ['정기배송은 2만 원 이상 무료',{}], ['도서산간 추가 5,000원',{}], ['제주 배송비 5,000원',{}]
  ]) assert.deepEqual(parseShipping(quote), result, quote);
  const regional = page('<p>정기배송은 2만 원 이상 무료</p>', 'shipping');
  assert.equal(answer(regional, {shipping:'2만 원 이상 무료'}).fields.shipping, undefined);
});

test('문구 접기와 스키마 검증 뒤 실제로 건넨 글에서만 근거를 받는다', () => {
  const x = page('<p>“판\u200b매가”&nbsp;29,000원</p>');
  assert.equal(fold(x.paragraphs[0]), '"판매가" 29,000원');
  assert.equal(answer(x, {price:'"판매가" 29,000원'.normalize('NFD')}).fields.price.value, 29000);
  assert.equal(answer(x, {price:'몰랐던 문구 29,000원'}).fields.price, undefined);
  assert.equal(answer(x, {price:'29,000원', other:1}).fields.price, undefined);
  assert.equal(answer(x, {posts:['1']}).fields.posts, undefined);
  assert.equal(answer(x, {price:'x'.repeat(121)}).fields.price, undefined);
  const long = page('<p>' + '소개'.repeat(9000) + '</p><p>참고</p><p>판매가 29,000원</p>');
  const data = JSON.parse(buildPrompt(long).split('\n').slice(1).join('\n'));
  assert.ok(data.text.includes('29,000원'));
  assert.ok(data.text.length + JSON.stringify(data.candidates).length <= 12000);
  const cut=page('<p>'+('앞쪽 안내 '.repeat(3000))+'판매가 76,543원</p>','product');
  const price='판매가 76,543원';
  assert.ok(cut.paragraphs[0].includes(price));
  assert.deepEqual(cut.priceNumbers,[76543]);
  assert.ok(!JSON.parse(buildPrompt(cut).split('\n')[1]).text.includes(price));
  assert.equal(answer(cut,{price}).fields.price,undefined);
});

test('공지 후보 번호는 유효한 같은 호스트 고리만 가리키고 댓글 수와 표식은 열쇠에 영향을 주지 않는다', () => {
  const board = (title, query) => page('<a href="/view?'+query+'">'+title+'</a><a href="https://other.example/view">다른 호스트 공지사항</a>', 'posts');
  const x = board('신제품 출시를 안내합니다 [3] N', 'no=17&utm=red');
  const y = board('[마감] 신제품 출시를 안내합니다 [4] new', 'utm=blue&no=17');
  assert.equal(x.candidates.length, 1);
  assert.equal(x.candidates[0].key, y.candidates[0].key);
  assert.notEqual(x.candidates[0].key, board('신제품 출시를 안내합니다', 'no=18').candidates[0].key);
  const wordpress=page('<a href="/?p=31">첫 번째 행사 안내입니다</a><a href="/?p=32">두 번째 행사 안내입니다</a>','posts');
  assert.deepEqual(wordpress.candidates.map(item=>item.key), ['shop.example/?p=31','shop.example/?p=32']);
  const koreanBoard = page(['mod=document&uid=1','mod=document&uid=2','nttId=3','bo_table=a&wr_id=4','bo_table=b&wr_id=4','token=fixture&uid=6']
    .map(query => '<a href="/board?'+query+'">이번 주의 공개 공지입니다</a>').join(' '),'posts');
  assert.deepEqual(koreanBoard.candidates.map(item=>item.key), ['shop.example/board?uid=1','shop.example/board?uid=2',
    'shop.example/board?nttid=3','shop.example/board?bo_table=a&wr_id=4','shop.example/board?bo_table=b&wr_id=4']);
  assert.equal(answer(koreanBoard,{posts:[1]}).fields.posts.keyVersion,3);
  assert.deepEqual(answer(x, {posts:[0,1,1,65]}).fields.posts.items, [x.candidates[0]]);
  assert.equal(answer(x, {posts:[2]}).fields.posts, undefined);
  assert.equal(page(Array.from({length:80},(_,i)=>'<a href="/post/'+i+'">이번 달의 새 소식 '+i+'</a>').join(''),'posts').candidates.length,60);
});

test('RSS/Atom과 alternate 피드의 열쇠를 읽고 DTD가 든 XML을 거절한다', () => {
  const rss = '<rss version="2.0"><channel><item><title>공개 안내</title><guid>post-31</guid></item></channel></rss>';
  const atom = '<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>공지 &amp; 안내</title><link href="/news/31"/></entry></feed>';
  const x = page('<link rel="alternate" type="application/rss+xml" href="/rss"><p>이번 주 공지입니다</p>');
  assert.equal(x.kind, 'posts');
  assert.equal(x.feedUrl, 'https://shop.example/rss');
  const withFeed = attachFeed(x, {status:'ok', text:rss, finalUrl:x.feedUrl});
  assert.deepEqual(withFeed.fields.posts, {items:[{key:'post-31',title:'공개 안내'}],source:'feed',keyVersion:5});
  assert.equal(buildPrompt(withFeed), '');
  assert.deepEqual(extractPage({...base, contentType:'application/atom+xml', text:atom}).fields.posts.items, [{key:'https://shop.example/news/31',title:'공지 & 안내'}]);
  assert.equal(attachFeed(x,{status:'robots'}).fields.posts,undefined);
  assert.equal(extractPage({...base, contentType:'application/xml', text:'<!DOCTYPE rss><rss/>'}).status, 'not_html');
});

test('피드 글은 자신의 GUID나 링크로 식별하고 새 글이 추가돼도 기존 글의 열쇠를 유지한다', () => {
  const item = (title, link, guid = '') => '<item><title>' + title + '</title>' + (guid ? '<guid>' + guid + '</guid>' : '') +
    (link ? '<link>' + link + '</link>' : '') + '</item>';
  const rss = items => '<rss version="2.0"><channel>' + items.join('') + '</channel></rss>';
  const html = page('<link rel="alternate" type="application/rss+xml" href="/rss">' +
    '<a href="/board/view?no=17&page=2">신제품 출시를 안내합니다 [3]</a>', 'posts');
  const feed = attachFeed(html, {status:'ok', finalUrl:'https://shop.example/rss', text:rss([
    item('신제품 출시를 안내합니다', 'https://shop.example/board/view?utm_source=rss&amp;no=17', 'tag:shop.example,2026:17'),
    item('guid만 있는 글', '', 'post-9')])});
  assert.deepEqual(feed.fields.posts.items.map(p => p.key), ['tag:shop.example,2026:17', 'post-9']);
  assert.equal(html.candidates[0].key, 'shop.example/board/view?no=17');
  for (const useGuid of [false,true]) {
    const keys = links => attachFeed(html,{status:'ok',finalUrl:'https://shop.example/rss',
      text:rss(links.map(([n,query])=>item('공지 '+n,'/board/view.php?'+query,useGuid?'g'+n:'')))}).fields.posts.items.map(p=>p.key);
    const before=keys([[1,'sno=1&amp;utm_source=before']]);
    const after=keys([[2,'sno=2'],[1,'utm_source=after&amp;sno=1']]);
    assert.equal(before[0],useGuid?'g1':'https://shop.example/board/view.php?sno=1');
    assert.equal(after[1],before[0]);
    assert.deepEqual(after.filter(k=>!before.includes(k)),[useGuid?'g2':'https://shop.example/board/view.php?sno=2']);
  }
  const linked=links=>attachFeed(html,{status:'ok',finalUrl:'https://shop.example/rss',
    text:rss(links.map(link=>item('해시 주소 공지',link)))}).fields.posts.items.map(p=>p.key);
  assert.deepEqual(linked(['/notice#/posts/101','/notice#/posts/102','/notice#!/posts/103']),[
    'https://shop.example/notice#/posts/101','https://shop.example/notice#/posts/102','https://shop.example/notice#!/posts/103']);
  assert.deepEqual(linked(['/notice/101#toc','/notice/101#comments']),['https://shop.example/notice/101']);
  assert.deepEqual(linked(['/notice#/posts/101?utm_source=before','/notice#/posts/101?utm_source=after']),
    ['https://shop.example/notice#/posts/101']);
  assert.deepEqual(linked(['/notice#view?id=101&amp;utm_medium=rss','/notice#view?utm_source=x&amp;id=101','/notice#view?id=102']),
    ['https://shop.example/notice#view?id=101','https://shop.example/notice#view?id=102']);
  // Board numbers (uid, nttId, bo_table) identify a hash-routed post. The feed key version moved with them.
  assert.deepEqual(linked(['/notice#view?uid=31&amp;utm_source=rss','/notice#view?utm_medium=x&amp;uid=31','/notice#view?uid=32']),
    ['https://shop.example/notice#view?uid=31','https://shop.example/notice#view?uid=32']);
  assert.equal(attachFeed(html,{status:'ok',finalUrl:'https://shop.example/rss',text:rss([item('공지','/notice#view?uid=31')])})
    .fields.posts.keyVersion, 5);
  assert.deepEqual(linked(['/notice#toc?utm_source=before','/notice#comments']),['https://shop.example/notice']);
});

test('빈 RSS 채널과 Atom 피드는 관측값이고, 항목을 해석할 수 없는 피드는 기준이 될 수 없다', () => {
  const read = text => extractPage({...base, kind:'posts', contentType:'application/xml', text});
  for (const text of ['<rss><channel/></rss>', '<feed xmlns="http://www.w3.org/2005/Atom"/>']) {
    assert.deepEqual(read(text).fields.posts.items, []);
    assert.equal(read(text).status, 'ok');
  }
  for (const text of ['<rss/>','<rss><channel><item><title>링크 없는 글</title></item></channel></rss>',
    '<feed><entry><id>title-missing</id></entry></feed>']) {
    assert.equal(read(text).status, 'not_html');
    assert.equal(read(text).fields.posts, undefined);
  }
});

test('RSS와 Atom의 제목과 식별자는 피드 본문에서 읽고 미디어 확장 요소를 건너뛴다', () => {
  const rss='<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/"><channel>'+
    '<item><title>본문 제목</title><guid>RSS-31</guid><media:title>그림 제목</media:title><media:guid>img-1</media:guid></item>'+
    '<media:item><title>그림 제목</title><guid>img-2</guid></media:item></channel></rss>';
  const atom='<a:feed xmlns:a="http://www.w3.org/2005/Atom" xmlns:media="http://search.yahoo.com/mrss/">'+
    '<a:entry><a:id>urn:post:31</a:id><a:title>본문 제목</a:title><a:link href="/31"/>'+
    '<media:id>photo-31</media:id><media:title>그림 제목</media:title>'+
    '<id>no-namespace-id</id><title>기본 네임스페이스 없는 확장 제목</title></a:entry></a:feed>';
  for (const [xml,key] of [[rss,'RSS-31'],[atom,'urn:post:31']]) {
    assert.deepEqual(extractPage({...base,contentType:'application/xml',text:xml}).fields.posts.items,[{key,title:'본문 제목'}]);
  }
});

// 진단 표식만 다르며 두 경우 모두 같은 재확인 정책을 쓴다.
test('AI가 형식에 맞게 답했지만 값이 없으면 no_answer와 answered를, 답이 깨졌으면 answered 없이 no_answer를 낸다', () => {
  const x = page('<p>매장 안내 페이지입니다</p>', 'shipping');
  assert.deepEqual(x.missing, ['shipping']);
  const answered = row(answer(x, {shipping:''}));
  assert.equal(answered.status, 'no_answer');
  assert.equal(answered.answered, true);
  for (const broken of [null, {price:'', shipping:''}]) {
    const missed = row(applyAnswer(x, broken));
    assert.equal(missed.status, 'no_answer');
    assert.equal('answered' in missed, false);
  }
  assert.equal('answered' in row(answer(page('<p>배송비 3,000원</p>', 'shipping'), {shipping:'배송비 3,000원'})), false);
});

test('EUC-KR와 CP949 원본 바이트가 추출기를 거쳐 실제 가격과 배송비가 된다', () => {
  const euc = decodePage(Buffer.from('3c703eb9e8bcdbbaf120332c303030bff83c2f703e', 'hex'), 'text/html; charset=euc-kr');
  const uhc = decodePage(Buffer.from('3c703e814120bbf3c7b020c6c7b8c5b0a12032392c303030bff83c2f703e', 'hex'), 'text/html; charset=cp949');
  assert.equal(answer(page(euc, 'shipping'), {shipping:'배송비 3,000원'}).fields.shipping.fee, 3000);
  assert.ok(uhc.includes('갂 상품'));
  assert.equal(row(answer(page(uhc), {price:'판매가 29,000원'})).fields.price.value, 29000);
});

test('숫자에 붙은 단가는 묶음 가격에서 제외하고 연도와 띄어 쓴 상호의 가격은 읽는다',()=>{
  for(const unit of ['병','봉','마리','켤레','포기','근','송이','사발']){
    const label='1'+unit+'당 3,000원';
    assert.equal(parsePrice(label),undefined);
    assert.equal(parsePrice('네 '+unit+' 묶음 10,000원 ('+label+')'),10000);
    const x=page(ld(product({...offer,price:3000}),'<p>'+label+'</p>'),'product');
    assert.equal(x.fields.price,undefined);
    assert.equal(answer(x,{price:'3,000원'}).fields.price,undefined);
  }
  for(const name of ['2026 성심당','2026 흑당']){
    assert.equal(parsePrice(name+' 3,000원'),3000);
    assert.equal(answer(page('<p>'+name+' 3,000원</p>','product'),{price:'3,000원'}).fields.price.value,3000);
  }
});

test('주문과 반품 요금이 같은 줄이나 다른 문단에 있어도 일반 주문 배송비만 검증한다',()=>{
  const terms=fee=>({...offer,shippingDetails:{'@type':'OfferShippingDetails',
    shippingRate:{value:fee,currency:'KRW'},freeShippingThreshold:{value:50000,currency:'KRW'}}});
  const domestic='국내 기본 배송비 3,000원', threshold='50,000원 이상 무료배송';
  for(const qualifier of ['반품','교환','환불','왕복','제주','도서산간']){
    const other=qualifier+' 배송비 6,000원';
    for(const body of [
      '<p>'+domestic+' '+other+'</p>','<p>'+other+', '+domestic+'</p>',
      '<p>'+other+' '+domestic+'</p>','<p>'+domestic+'</p><p>'+other+'</p>',
      '<p>'+domestic+'</p><dt>'+qualifier+' 안내</dt><dd>배송비 6,000원</dd>',
    ]){
      const html=body+'<p>'+threshold+'</p>';
      const accepted=page(ld(product(terms(3000)),html),'product').fields.shipping;
      assert.deepEqual([accepted?.fee,accepted?.freeOver],[3000,50000],html);
      assert.equal(page(ld(product(terms(6000)),html),'product').fields.shipping?.fee,undefined,html);
      const fallback=page(html,'shipping');
      assert.equal(answer(fallback,{shipping:domestic}).fields.shipping?.fee,3000,html);
      assert.equal(answer(fallback,{shipping:'배송비 6,000원'}).fields.shipping,undefined,html);
      assert.equal(answer(fallback,{shipping:threshold}).fields.shipping?.freeOver,50000,html);
    }
    assert.deepEqual(parseShipping(other),{},other);
  }
  assert.deepEqual(parseShipping('배송비 6,000원(왕복)'),{});
  assert.deepEqual(parseShipping('기본 배송비 3,000원 배송비 6,000원(왕복)'),{fee:3000});
  assert.deepEqual(parseShipping('기본 배송비 3,000원(제주 추가 5,000원)'),{fee:3000});
  const conflict='<p>'+domestic+'</p><p>일반 배송비 4,000원</p><p>'+threshold+'</p>';
  assert.deepEqual(parseShipping(domestic+' / 일반 배송비 4,000원'),{});
  assert.equal(page(ld(product(terms(3000)),conflict),'product').fields.shipping?.fee,undefined);
  assert.equal(answer(page(conflict,'shipping'),{shipping:domestic}).fields.shipping,undefined);
  const both=domestic+' '+threshold;
  const partial=answer(page('<p>'+both+'</p><p>일반 배송비 4,000원</p>','shipping'),{shipping:both}).fields.shipping;
  assert.equal(partial?.fee,undefined);
  assert.equal(partial?.freeOver,50000);
});

test('배송비 뒤에 조사가 붙어도 배송비를 판매가로 채택하지 않는다',()=>{
  for(const label of ['배송비는','배송비가','택배비는','택배비가']){
    for(const markup of ['<p>'+label+' 3,000원</p>','<dl><dt>'+label+'</dt><dd>3,000원</dd></dl>']){
      const x=page(ld(product({...offer,price:3000}),markup),'product');
      assert.equal(x.fields.price,undefined);
      const got=answer(x,{price:'3,000원',shipping:label+' 3,000원'});
      assert.equal(got.fields.price,undefined);assert.equal(got.fields.shipping.fee,3000);
    }
  }
});

test('하위와 상위 주문 금액에 서로 다른 배송비가 있으면 짧은 인용이나 구조화 자료로도 일반 요금을 만들지 않는다',()=>{
  const lower='30,000원 미만일 때 배송비 3,500원',upper='30,000원 이상 주문 시 배송비 2,500원';
  const both=lower+' / '+upper;
  assert.deepEqual(parseShipping(both),{});
  assert.deepEqual(parseShipping(lower),{freeOver:30000,fee:3500});
  assert.deepEqual(parseShipping(both+' / 50,000원 이상 무료배송'),{freeOver:50000});
  const terms={...offer,shippingDetails:{'@type':'OfferShippingDetails',shippingRate:{value:3500,currency:'KRW'},
    freeShippingThreshold:{value:30000,currency:'KRW'}}};
  for(const markup of ['<p>'+both+'</p>','<p>'+lower+'</p><p>'+upper+'</p>']){
    const x=page(ld(product(terms),markup),'product');
    assert.equal(x.fields.shipping,undefined);
    for(const quote of [lower,upper,'배송비 3,500원','배송비 2,500원',both]){
      assert.equal(answer(x,{shipping:quote}).fields.shipping,undefined,quote);
    }
  }
});

test('4인권의 성인 한 사람이나 묶음 한 개당 금액을 전체 판매가로 쓰지 않는다',()=>{
  for(const basis of ['성인당','소인당','외국인당','1묶음당','1 묶음당']){
    for(const label of [basis,basis+' 판매가']){
      const text=label+' 3,000원';
      const x=page(ld(product({...offer,price:3000}),'<p>'+text+'</p>'),'product');
      assert.equal(parsePrice(text),undefined,text);
      assert.equal(x.fields.price,undefined,text);
      assert.equal(answer(x,{price:'3,000원'}).fields.price,undefined,text);
    }
    assert.equal(parsePrice('4인권 판매가 10,000원 ('+basis+' 3,000원)'),10000);
  }
  assert.equal(parsePrice('2026 성심당 3,000원'),3000);
});

test('배송비로 청구하는 금액은 배송비로만 읽고 원화 기호가 붙은 무료 기준도 다음 문단과 연결한다',()=>{
  for(const label of ['배송비로','택배비로는']){
    const x=page(ld(product({...offer,price:3000}),'<dl><dt>'+label+'</dt><dd>3,000원을 청구합니다</dd></dl>'),'product');
    assert.equal(x.fields.price,undefined);
    const got=answer(x,{price:'3,000원',shipping:label+' 3,000원'});
    assert.equal(got.fields.price,undefined);assert.equal(got.fields.shipping.fee,3000);
  }
  for(const condition of ['₩50,000 이상 구매 시','₩5만 이상 주문 시에는','5만 원 이상 구매 시에']){
    const view=page('<p>'+condition+'</p><p>무료 배송</p>','shipping');
    assert.equal(answer(view,{shipping:condition+' 무료 배송'}).fields.shipping?.freeOver,50000,condition);
  }
  const noCurrency=page('<p>수량 50,000 이상 구매 시</p><p>무료 배송</p>','shipping');
  assert.equal(answer(noCurrency,{shipping:'수량 50,000 이상 구매 시 무료 배송'}).fields.shipping,undefined);
});

test('배송비 면제·감면 금액과 실제 상위 구간 요금을 구별한다',()=>{
  const lower='30,000원 미만일 때 배송비 3,500원',offer='50,000원 이상 무료배송';
  for(const condition of ['이상 주문 시에는','이상 구매 시에','이상일 때는','이상인 경우에는']){
    const upper='30,000원 '+condition+' 배송비 2,500원을 청구합니다';
    assert.deepEqual(parseShipping(lower+' / '+upper),{});
    const source=page('<p>'+lower+'</p><p>'+upper+'</p>','shipping');
    assert.equal(answer(source,{shipping:lower}).fields.shipping,undefined);
  }
  for(const relief of ['면제',' (전액 면제)','을 감면','을 전액 할인',' 지원']){
    const upper='50,000원 이상 구매 시 배송비 2,500원'+relief;
    const explicit='배송비 2,500원 / '+offer+' / '+upper;
    assert.deepEqual(parseShipping(explicit),{fee:2500,freeOver:50000});
    assert.deepEqual(parseShipping(upper),{});
    assert.deepEqual(parseShipping(lower+' / '+upper),{fee:3500});
    const x=page('<p>'+upper+'</p>','shipping');
    assert.equal(answer(x,{shipping:'배송비 2,500원'}).fields.shipping,undefined);
    assert.equal(answer(page('<p>'+explicit+'</p>','shipping'),{shipping:offer}).fields.shipping.freeOver,50000);
  }
});

test('정기배송과 회원 한정 조건은 쉼표 뒤에도 유지하고 별도로 적은 일반 요금만 받는다',()=>{
  const limit='2만원 이상 무료';
  for(const scope of ['정기배송','회원 전용','제주']){
    for(const separator of [', ','. ',' / ','; ']){
      const restricted=scope+' 배송비 2,500원'+separator+limit;
      assert.deepEqual(parseShipping(restricted),{},restricted);
      const x=page('<p>'+restricted+'</p>','shipping');
      assert.equal(answer(x,{shipping:limit}).fields.shipping,undefined);
      const general='전국 공통 배송비 3,000원';
      const policy=restricted+', '+general;
      assert.deepEqual(parseShipping(policy),{fee:3000});
      assert.equal(answer(page('<p>'+policy+'</p>','shipping'),{shipping:general}).fields.shipping.fee,3000);
    }
  }
  assert.deepEqual(parseShipping('제주, 기본 배송비 5,000원'),{});
  assert.deepEqual(parseShipping('제주 배송비 ₩5,000, 기본 배송비 ₩3,000'),{fee:3000});
});

test('배송비 뒤의 괄호가 별도 조건을 설명할 때 기본 요금을 읽고 특정 지역이나 반품에만 붙은 요금은 비운다',()=>{
  for(const note of ['정기배송 시 무료','제주 포함','반품 시 고객 부담','도서산간 추가 2,000원']){
    const text='배송비 3,000원 ('+note+')';
    assert.deepEqual(parseShipping(text),{fee:3000},text);
    assert.equal(answer(page('<p>'+text+'</p>','shipping'),{shipping:'배송비 3,000원'}).fields.shipping.fee,3000);
  }
  for(const note of ['왕복','반품','제주 전용','제주 지역만 포함','반품/교환']){
    const text='배송비 6,000원 ('+note+')';
    assert.deepEqual(parseShipping(text),{},text);
    assert.equal(answer(page('<p>'+text+'</p>','shipping'),{shipping:'배송비 6,000원'}).fields.shipping,undefined);
  }
});

test('배송비 표의 주문 기준 금액은 배송비 후보에 넣지 않는다',()=>{
  const policy='30,000원 미만 구매 시 배송비 3,000원';
  assert.deepEqual(parseShipping('배송비 '+policy),{freeOver:30000,fee:3000});
  const x=page('<dl><dt>배송비</dt><dd>'+policy+'</dd></dl>','shipping');
  const normal=answer(x,{shipping:policy}).fields.shipping;
  assert.deepEqual([normal?.freeOver,normal?.fee],[30000,3000]);
  assert.equal(answer(x,{shipping:'배송비 30,000원'}).fields.shipping,undefined);
  assert.deepEqual(parseShipping('배송비 3만원 이상'),{});
});

test('공백이 있는 수량당 단가는 한 상품의 가격으로 채택하지 않고 연도 뒤의 상호는 보존한다',()=>{
  for(const basis of ['1 줄당','2 꾸러미당','1.5 바구니당','1,000 송이당']){
    const text=basis+' 3,000원';
    const source=page(ld(product({...offer,price:3000}),'<p>'+text+'</p>'),'product');
    assert.equal(parsePrice(text),undefined);
    assert.equal(source.fields.price,undefined);
    assert.equal(answer(source,{price:'3,000원'}).fields.price,undefined);
    assert.equal(parsePrice('묶음 판매가 8,000원 ('+text+')'),8000);
  }
  assert.equal(parsePrice('2026 성심당 3,000원'),3000);
});

test('배송 제한에 관한 앞 문장 뒤에 명시된 일반 요금을 읽고 배송 기간을 주문 수량 조건으로 해석하지 않는다',()=>{
  const text='반품은 불가능합니다. 일반 배송비 3,000원';
  assert.deepEqual(parseShipping(text),{fee:3000});
  assert.equal(answer(page('<p>'+text+'</p>','shipping'),{shipping:'일반 배송비 3,000원'}).fields.shipping.fee,3000);
  for(const note of ['배송에 2일 이상 소요','배송 기간: 3영업일 이상','출고에 4시간 이상 걸릴 수 있습니다']){
    const policy='전 상품 무료배송 ('+note+')';
    assert.deepEqual(parseShipping(policy),{freeOver:0});
    assert.equal(answer(page('<p>'+policy+'</p>','shipping'),{shipping:'전 상품 무료배송'}).fields.shipping?.freeOver,0);
  }
  for(const note of ['2개 이상 구매 시','3일 이상 예약 시','5만원 이상 주문 시']){
    assert.notEqual(parseShipping('전 상품 무료배송 ('+note+')').freeOver,0);
  }
});

test('정수와 소수로 쓴 배송 기간은 기존 무료배송 및 구매 금액 판정을 유지한다', () => {
  for (const number of ['0', '123456789012345', '12.50', '01,25', '1.2.3']) {
    for (const unit of ['영업일', '일', '시간', '분', '주', '개월']) {
      for (const bound of ['이상', '이하', '초과', '미만']) {
        const duration = number + ' ' + unit + ' ' + bound;
        for (const note of [duration + ' 소요', duration + ' 걸립니다', '배송 기간: ' + duration]) {
          const valid = !note.startsWith('배송 기간') || number !== '1.2.3';
          assert.deepEqual(parseShipping('전 상품 무료배송 (' + note + ')'), valid ? {freeOver: 0} : {}, note);
        }
        assert.deepEqual(parseShipping('전 상품 무료배송 (' + duration + ' 예약 시)'), {}, duration);
      }
    }
  }
});

test('배송 기간이나 금액으로 끝나지 않는 10만 자도 1초 안에 판정한다', t => {
  const prefix = '배송비 3,000원 / 전 상품 무료배송 (';
  for (const [number, suffix, expected] of [
    ['7', '일 이상 예약 시)', {fee: 3000}],
    ['12.', '시간 이하 소요)', {fee: 3000, freeOver: 0}],
  ]) {
    const input = prefix + number + '0'.repeat(100_000 - prefix.length - number.length - suffix.length) + suffix;
    const started = performance.now();
    const result = parseShipping(input);
    const elapsed = performance.now() - started;
    assert.deepEqual(result, expected);
    assert.ok(elapsed < 1000, elapsed + ' ms');
    t.diagnostic(input.length + '자, ' + elapsed.toFixed(1) + ' ms');
  }
});

test('배송비 감면이 거절된 문구는 실제 청구액으로 읽고 전액 면제와 유료 주문 구간을 구별한다',()=>{
  for(const condition of ['할인 불가','할인 대상에서 제외','감면되지 않습니다','할인을 받을 수 없습니다']){
    const text='기본 배송비 3,000원 ('+condition+')';
    assert.deepEqual(parseShipping(text),{fee:3000});
    assert.equal(answer(page('<p>'+text+'</p>','shipping'),{shipping:'배송비 3,000원'}).fields.shipping.fee,3000);
  }
  const baseline='기본 배송비 2,500원 / 50,000원 이상 무료배송';
  for(const benefit of ['전액을 면제합니다','의 일부를 할인합니다']){
    const tier='50,000원 이상 구매 시 배송비 2,500원'+(benefit.startsWith('의')?'':' ')+benefit;
    assert.deepEqual(parseShipping(baseline+' / '+tier),benefit==='전액을 면제합니다'?{fee:2500,freeOver:50000}:{fee:2500});
    assert.deepEqual(parseShipping(tier),{});
  }
  const lower='30,000원 미만일 때 배송비 3,500원',upper='30,000원 이상 주문에는 배송비 2,500원을 청구합니다';
  assert.deepEqual(parseShipping(lower+' / '+upper),{});
  const x=page('<p>'+lower+'</p><p>'+upper+'</p>','shipping');
  assert.equal(answer(x,{shipping:lower}).fields.shipping,undefined);
  const abroad='제주 지역은 배송비 5,000원, 50,000원 이상 주문 시 무료배송입니다.';
  assert.deepEqual(parseShipping(abroad),{});
  assert.equal(answer(page('<p>'+abroad+'</p>','shipping'),{shipping:'50,000원 이상 주문 시 무료배송'}).fields.shipping,undefined);
});

test('괄호의 독립적인 지역·반품 요율과 일반 무료 기준을 읽고 앞 금액 자체의 제한은 유지한다',()=>{
  const fixed='배송비 3,000원',threshold='50,000원 이상 구매 시 무료';
  const terms={...offer,shippingDetails:{'@type':'OfferShippingDetails',shippingRate:{value:3000,currency:'KRW'},
    freeShippingThreshold:{value:50000,currency:'KRW'}}};
  for(const separate of ['제주/도서산간 3,000원 추가','제주 3,000원 추가','도서산간 지역 추가','제주 5,000원','반품 시 6,000원']){
    const feeOnly=fixed+' ('+separate+')',mixed=fixed+' ('+threshold+', '+separate+')';
    assert.deepEqual(parseShipping(feeOnly),{fee:3000},feeOnly);
    assert.deepEqual(parseShipping(mixed),{fee:3000,freeOver:50000},mixed);
    assert.deepEqual(parseShipping(feeOnly+' / '+threshold),{fee:3000,freeOver:50000});
    const x=page('<p>'+mixed+'</p>','shipping');
    assert.equal(answer(x,{shipping:fixed}).fields.shipping?.fee,3000);
    assert.equal(answer(x,{shipping:threshold}).fields.shipping?.freeOver,50000);
    const structured=page(ld(product(terms),'<p>'+mixed+'</p>'),'product').fields.shipping;
    assert.deepEqual([structured?.fee,structured?.freeOver],[3000,50000]);
  }
  for(const qualifier of ['왕복','제주 전용','제주 추가 배송비','반품 시에만 고객 부담','제주 주문 금액 5만원 이상인 경우']){
    const restricted=fixed+' ('+qualifier+')';
    assert.deepEqual(parseShipping(restricted),{},restricted);
    assert.equal(answer(page('<p>'+restricted+'</p>','shipping'),{shipping:fixed}).fields.shipping,undefined);
  }
});

test('상위 구간의 배송비 일부 할인과 전액 면제를 구분해 모순된 무료 기준을 저장하지 않는다',()=>{
  const base='기본 배송비 2,500원',threshold='50,000원 이상 무료배송';
  const terms={...offer,shippingDetails:{'@type':'OfferShippingDetails',shippingRate:{value:2500,currency:'KRW'},
    freeShippingThreshold:{value:50000,currency:'KRW'}}};
  for(const [adjustment,free] of [['2,500원의 일부를 할인합니다',false],['2,500원의 50%를 지원합니다',false],
    ['1,000원을 감면합니다',false],['2,500원의 100%를 할인합니다',true],['2,500원 전액을 면제합니다',true]]){
    const policy=[base,threshold,'50,000원 이상 구매 시 배송비 '+adjustment];
    const body=policy.map(s=>'<p>'+s+'</p>').join('');
    const expected=free?50000:undefined;
    assert.equal(parseShipping(policy.join(' / ')).freeOver,expected,adjustment);
    const x=page(body,'shipping'),structured=page(ld(product(terms),body),'product').fields.shipping;
    assert.equal(structured.fee,2500);assert.equal(structured.freeOver,expected,adjustment);
    assert.equal(answer(x,{shipping:threshold}).fields.shipping?.freeOver,expected,adjustment);
  }
});

test('반품에만 붙은 금액은 다른 교환 요율을 함께 적어도 일반 요금이 되지 않는다',()=>{
  const outer='배송비 6,000원', terms=fee=>({...offer,shippingDetails:{'@type':'OfferShippingDetails',
    shippingRate:{value:fee,currency:'KRW'}}});
  for(const other of ['교환 시 3,000원','교환 시 6,000원','교환 시 추가 배송비가 발생합니다']){
    for(const note of ['반품 시에만 적용, '+other,other+' / 반품 시에만 적용',
      '반품 시에만 적용하며 '+other,'반품 전용 '+other]){
      const text=outer+' ('+note+')', markup='<p>'+text+'</p>';
      assert.deepEqual(parseShipping(text),{},text);
      assert.equal(page(ld(product(terms(6000)),markup),'product').fields.shipping,undefined,text);
      assert.equal(answer(page(markup,'shipping'),{shipping:outer}).fields.shipping,undefined,text);
    }
  }
  assert.deepEqual(parseShipping(outer+' (교환 시에만 3,000원 추가)'),{fee:6000});
  assert.deepEqual(parseShipping(outer+' (교환 시에만 6,000원 추가)'),{fee:6000});
  assert.deepEqual(parseShipping(outer+' (반품 시에만 6,000원 적용)'),{});
});

test('금액이 없는 지역 추가요금 발생 안내는 기본 배송비를 보존하고 요금 이름만 붙인 괄호는 제외한다',()=>{
  const baseFee='배송비 3,000원',threshold='5만원 이상 구매 시 무료';
  for(const local of ['제주 추가 요금이 부과됩니다','제주/도서산간 추가 배송비 발생','도서산간 지역은 추가 배송비가 부과됩니다',
    '도서산간 추가 요금 발생','추가 배송비 발생 지역 있음','제주에만 추가 운임이 청구됩니다']){
    for(const note of [local,threshold+', '+local]){
      const text=baseFee+' ('+note+')';
      const expected=note===local?{fee:3000}:{fee:3000,freeOver:50000};
      assert.deepEqual(parseShipping(text),expected,text);
      const x=page('<p>'+text+'</p>','shipping');
      assert.equal(answer(x,{shipping:baseFee}).fields.shipping?.fee,3000,text);
      if(expected.freeOver)assert.equal(answer(x,{shipping:threshold}).fields.shipping?.freeOver,50000,text);
    }
  }
  for(const name of ['제주 추가 요금','도서산간 추가 배송비','추가 운임']){
    assert.deepEqual(parseShipping(baseFee+' ('+name+')'),{},name);
  }
});

test('기본료를 가리키는 반품 한정과 회원 쿠폰 혜택·지역 할증의 적용 대상을 분리한다',()=>{
  const quoted=fee=>'배송비 '+fee.toLocaleString('ko-KR')+'원';
  const cases=[
    [6000,'반품 시에만 위 금액을 추가 청구합니다',false],
    [6000,'반품 시에만 청구되며 무료배송 상품도 동일',false],
    [6000,'반품 시에만 할인 없이 청구',false],
    [6000,'반품 시에만 무료배송 상품에도 청구합니다',false],
    [6000,'이 배송비는 반품 시에만 6,000원 추가 요금으로 청구합니다',false],
    [3000,'제주에 한해 위 배송비를 적용하지 않고 6,000원을 부과합니다',true],
    [3000,'이 배송비는 제주에 한해 6,000원으로 적용됩니다',true],
    [3000,'이 배송비는 제주에 한해 3,000원으로 적용됩니다',false],
    [3000,'위 배송비는 제주 지역에 3,000원이 추가로 부과됩니다',true],
    [3000,'제주에 한해 별도 요금이 적용되며 6,000원을 부과합니다',true],
    [3000,'제주에 한해 쿠폰 사용 시 배송비 전액을 할인합니다',true],
    [6000,'반품 시에만 무료배송 대상 상품에도 청구합니다',false],
    [3000,'제주/도서산간 지역 추가 3,000원 발생',true],
    [3000,'도서산간 지역은 추가 배송비 5,000원이 발생합니다',true],
    [3000,'제주는 6,000원입니다',true],
    [3000,'제주에 한해 6,000원입니다',true],
    [3000,'회원 전용 쿠폰 사용 시 무료배송 가능',true],
    [3000,'회원 전용 쿠폰 사용 시 3,000원 할인 적용',true],
    [3000,'회원 전용 쿠폰 사용 시 배송비를 면제해 드립니다',true],
    [3000,'정기배송 시 무료배송 가능',true],
    [6000,'반품 시에만 3,000원 할인을 받은 상품에도 청구합니다',false],
    [6000,'반품 시에만 주문 금액이 3,000원인 상품에도 청구',false],
    [6000,'반품 시에만 무료배송 혜택이 있는 상품에도 청구합니다',false],
    [6000,'반품 주문에만 할인 없이 같은 요금을 부과합니다',false],
    [3000,'제주는 주문 금액이 6,000원 이상인 경우',false],
    [3000,'도서산간 추가 운임 3,000원으로 안내됩니다',true],
    [3000,'제주에 한해 지역 요금을 적용하고 6,000원을 부과합니다',true],
    [6000,'반품 시:위 배송비를 부담합니다',false],
    [6000,'반품 시에만 청구하지만 판매자 귀책이면 면제됩니다',false],
    [3000,'제주에 한해 쿠폰 사용 시 무료배송 적용',true],
    [6000,'제주 외 지역에는 적용되지 않습니다',false],
    [3000,'제주에 한해 추가 배송비 6,000원 발생',true],
    [6000,'이 배송비는 반품 시에만 6,000원을 추가로 청구합니다',false],
    [3000,'제주 외 지역에는 추가 요금이 적용되지 않습니다',true],
    [3000,'회원 전용 쿠폰 결제 시 무료배송 가능',true],
    [3000,'회원 전용 쿠폰으로 결제하시면 무료배송',true],
    [3000,'회원 전용 쿠폰으로 결제할 경우 무료배송',true],
    [3000,'회원 전용 첫 결제 고객 한정 무료배송',true],
    [3000,'회원 전용 네이버페이 결제 건에 한해 배송비 면제',true],
    [6000,'이 배송비는 반품 시에만 6,000원 추가 요금을 청구합니다',false],
    [6000,'이 배송비는 반품 시에만 6,000원 추가 요금이 부과됩니다',false],
    [6000,'이 배송비는 반품 시에만 6,000원 추가 요금으로 청구합니다',false],
    [3000,'이 배송비는 제주에 한해 6,000원 추가 요금이 부과됩니다',true],
    [6000,'반품 시에만 부과하지만 판매자 귀책이면 배송비가 면제됩니다',false],
    [6000,'반품 시에만 위 요금을 결제하지만 판매자 귀책이면 면제됩니다',false],
    [6000,'반품 시에만 무료배송 혜택이 있는 상품에도 적용됩니다',false],
    [3000,'제주에 한해 회원 쿠폰으로 결제하는 경우 무료배송',true],
    [6000,'이 배송비는 제주 지역 요금이 적용되는 경우에만 부과됩니다',false],
    [6000,'이 배송비는 반품 시에만 최초 배송비 3,000원 및 회수비 3,000원을 합산해 청구합니다',false],
    [6000,'반품 시에만 무료배송 혜택을 받은 주문에도 적용됩니다',false],
    [3000,'회원 전용 무료배송 혜택은 모든 상품에도 적용됩니다',true],
    [7000,'위 금액은 교환 시에만 발송비 3,000원과 회수비 4,000원을 합산하여 부과합니다',false],
    [3000,'제주 지역 한정 쿠폰으로 결제하는 고객은 무료배송',true],
    [3000,'회원 전용 무료배송 혜택은 상품에도 적용됩니다',true],
    [3000,'네이버페이 결제 고객에 한해 무료배송',true],
    [3000,'첫 결제 고객 한정 무료배송',true],
    [6000,'반품 시에만 3,000원 쿠폰을 사용한 상품에도 청구합니다',false],
    [6000,'반품 시에만 청구하고 쿠폰 사용 시 무료',false],
    [3000,'반품 시 고객이 배송비 부담',true],
    [3000,'교환 시 고객님이 배송비 부담',true],
    [3000,'위 금액은 도서산간 제외 지역에 적용',true],
    [3000,'제주 한정 쿠폰 사용 시 최대 3,000원 할인',true],
    [3000,'제주 한정 쿠폰 사용 시 첫 주문 무료',true],
    [3000,'제주 한정 쿠폰 사용 시 기본 배송비 무료',true],
    [6000,'반품 시에만 적용되고 교환 시 3,000원',false],
    [6000,'교환 시 3,000원, 반품 시에만 상기 금액을 청구합니다',false],
    [3000,'회원 전용 쿠폰 사용 시 무료',true],
    [3000,'회원 전용 쿠폰 적용 시 배송비 3,000원 할인',true],
    [3000,'도서산간 지역에 한해 추가 배송비 3,000원 부과',true],
    [3000,'제주에만 추가 배송비 3,000원',true],
    [3000,'제주 한정 추가 3,000원',true],
    [3000,'도서산간 지역, 3,000원 추가',true],
    [3000,'제주에만 추가 배송비 5,000원 부과',true],
    [3000,'제주에만 위 금액과 별도로 3,000원을 추가 청구합니다',true]
  ];
  for(const [fee,note,normal] of cases){
    const label=quoted(fee),text=label+' ('+note+')',markup='<p>'+text+'</p>';
    const expected=normal?fee:undefined;
    assert.equal(parseShipping(text).fee,expected,note);
    const terms={...offer,shippingDetails:{'@type':'OfferShippingDetails',shippingRate:{value:fee,currency:'KRW'}}};
    assert.equal(page(ld(product(terms),markup),'product').fields.shipping?.fee,expected,note);
    assert.equal(answer(page(markup,'shipping'),{shipping:label}).fields.shipping?.fee,expected,note);
  }
});
