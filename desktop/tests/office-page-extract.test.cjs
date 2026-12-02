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
    ld(product(offer), '<p>정가 29,000원 할인가 19,000원</p>')]) assert.equal(page(doc).fields.price, undefined);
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
    ['정가 39,000원 할인가 29,000원',29000], ['12,000원 (100g당 1,200원)',12000],
    ['29,000원 적립 290원',29000], ['쿠폰 3,000원',undefined], ['소비자가 39,000원',undefined],
    ['12,000원 15,000원',undefined], ['특가 1만원 최종가 8천원',undefined]
  ]) assert.equal(parsePrice(quote), value, quote);
});

test('배송 기준, 배송비, 무조건 무료와 특수 지역·정기배송을 구별한다', () => {
  for (const [quote, result] of [
    ['3만원 이상 무료배송',{freeOver:30000}], ['무료배송(5만원 이상)',{freeOver:50000}],
    ['5만 원 미만 구매 시 배송비 3,000원',{freeOver:50000,fee:3000}],
    ['배송비 3,000원 / 50,000원 이상 구매 시 무료',{freeOver:50000,fee:3000}],
    ['전 상품 무료 배송',{freeOver:0}], ['조건 없이 무료 배송',{freeOver:0}], ['무료배송',{}],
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
});

test('공지 후보 번호는 유효한 같은 호스트 고리만 가리키고 댓글 수와 표식은 열쇠에 영향을 주지 않는다', () => {
  const board = (title, query) => page('<a href="/view?'+query+'">'+title+'</a><a href="https://other.example/view">다른 호스트 공지사항</a>', 'posts');
  const x = board('신제품 출시를 안내합니다 [3] N', 'no=17&utm=red');
  const y = board('[마감] 신제품 출시를 안내합니다 [4] new', 'utm=blue&no=17');
  assert.equal(x.candidates.length, 1);
  assert.equal(x.candidates[0].key, y.candidates[0].key);
  assert.notEqual(x.candidates[0].key, board('신제품 출시를 안내합니다', 'no=18').candidates[0].key);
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
  assert.deepEqual(withFeed.fields.posts, {items:[{key:'post-31',title:'공개 안내'}],source:'feed'});
  assert.equal(buildPrompt(withFeed), '');
  assert.deepEqual(extractPage({...base, contentType:'application/atom+xml', text:atom}).fields.posts.items, [{key:'shop.example/news/31',title:'공지 & 안내'}]);
  assert.equal(attachFeed(x,{status:'robots'}).fields.posts,undefined);
  assert.equal(extractPage({...base, contentType:'application/xml', text:'<!DOCTYPE rss><rss/>'}).status, 'not_html');
});

// 검수 P1-2: 피드 글 열쇠(guid · 전체 주소)와 AI 후보 열쇠(스킴 없는 host/path?no=)가 달라 길이 바뀔 때 거짓 새 글이 떴다.
test('피드 글의 열쇠는 AI 후보와 같은 고리 열쇠를 쓰고, 서로 다른 글을 합치게 되면 피드 자체 열쇠를 쓴다', () => {
  const item = (title, link, guid = '') => '<item><title>' + title + '</title>' + (guid ? '<guid>' + guid + '</guid>' : '') +
    (link ? '<link>' + link + '</link>' : '') + '</item>';
  const rss = items => '<rss version="2.0"><channel>' + items.join('') + '</channel></rss>';
  const html = page('<link rel="alternate" type="application/rss+xml" href="/rss">' +
    '<a href="/board/view?no=17&page=2">신제품 출시를 안내합니다 [3]</a>', 'posts');
  const feed = attachFeed(html, {status:'ok', finalUrl:'https://shop.example/rss', text:rss([
    item('신제품 출시를 안내합니다', 'https://shop.example/board/view?utm_source=rss&amp;no=17', 'tag:shop.example,2026:17'),
    item('guid만 있는 글', '', 'post-9')])});
  assert.deepEqual(feed.fields.posts.items.map(p => p.key), [html.candidates[0].key, 'post-9']);
  assert.equal(html.candidates[0].key, 'shop.example/board/view?no=17');
  // 글 번호가 알려진 쿼리가 아니면 같은 고리 열쇠로 합쳐진다. 그때는 글이 사라지지 않게 피드 열쇠를 쓴다.
  const merged = attachFeed(html, {status:'ok', finalUrl:'https://shop.example/rss', text:rss([
    item('첫째 공지입니다 안내', 'https://shop.example/board/view.php?sno=1', 'g1'),
    item('둘째 공지입니다 안내', 'https://shop.example/board/view.php?sno=2', 'g2')])});
  assert.deepEqual(merged.fields.posts.items.map(p => p.key), ['g1', 'g2']);
});

// 검수 P2-4: 답은 정상인데 값이 없는 페이지는 한때의 실패와 다르게 표시해 매주 다시 읽지 않게 한다.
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

