'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {compareRead} = require('../src/office-competitors-compare.cjs');
const {replay}=require('../tools/office-competitors-public-pairs.cjs');
const captures = require('./fixtures/office-competitors/public-pairs.json');

const list = {rivals: [{id: 'r1', name: '두루상점', pages: [{id: 'p1', label: '그래놀라 500g'}]}]};
const page = (fields = {}, extra = {}) => ({
  owner: 'r1', page: 'p1', key: 'shop.example/p1|product', kind: 'product', status: 'ok', http: 200,
  fields, priceNumbers: [], shipNumbers: [], ...extra
});
const price = (value, numbers = [value]) => page({price: {value, currency: 'KRW', source: 'ai', quote: value + '원'}}, {priceNumbers: numbers});
const shipping = (values, numbers) => page({shipping: {...values, source: 'ai', quote: '배송 안내'}}, {shipNumbers: numbers});
const item = key => ({key: 'shop.example/notice?no=' + key, title: key + '번째 공지입니다'});
const posts = (items, candidates = items, source = 'ai') => page({posts: {items, source}}, {
  kind: 'posts', key: 'shop.example/notice|posts', candidateKeys: candidates.map(p => p.key)
});
const read = (pages, previous, readId = 'now') => compareRead({list, pages, state: {pages: previous?.nextPages || {}}, readId});
const compare = (first, second) => read([second], read([first], null, 'before'));

test('녹화 재생은 같은 상품끼리만 비교하며 현재 숫자가 잘렸을 때 실측 판정을 보존한다',()=>{
  const copy=structuredClone(captures);
  const round=copy.rounds.find(r=>r.provider==='claude'&&r.round===2);
  const row=round.pages.find(p=>p.status==='ok'&&p.kind==='product');
  const original=replay(copy)[0];
  row.key+='-other';
  assert.equal(replay(copy)[0].comparable,original.comparable-1);
  row.priceNumbersTruncated=true;
  assert.equal(replay(copy)[0].alerts,null);
  const stored={field:'price',owner:'sample',page:row.page,was:10000,now:9000};
  round.liveComparison={changes:[stored]};
  const replayed=replay(copy)[0];
  assert.equal(replayed.alerts,null);
  assert.equal(replayed.liveAlerts,1);
  assert.equal(replayed.verifiedAlerts,0);
  assert.deepEqual(replayed.truncatedPages,[row.page]);
  round.liveComparison.changes.push({...stored,page:round.pages.find(p=>p!==row&&p.status==='ok').page});
  assert.throws(()=>replay(copy));
});

test('이전·이번 페이지 양쪽의 가격 숫자로 세일을 찾고, 서로 다른 기존 가격을 골라도 알리지 않는다', () => {
  const both = [39_000, 29_000];
  for (const [before, after] of [
    [price(39_000), price(29_000, both)],                 // 정가를 남긴 채 세일
    [price(39_000, both), price(29_000)],                 // 옛 가격이 사라짐
    [price(39_000), price(29_000)]                       // 두 쪽 모두 바뀜
  ]) {
    const result = compare(before, after);
    assert.equal(result.alert, true);
    assert.deepEqual(result.changes.map(c => [c.field, c.was, c.now, c.baseline]), [['price', 39_000, 29_000, 'before']]);
    assert.equal(result.summary, '두루상점이 그래놀라 500g 값을 39,000원에서 29,000원으로 내렸습니다.');
  }
  assert.deepEqual(compare(price(39_000, both), price(29_000, both)).changes, []);
});

test('80개와 300개 초과의 숫자는 이번 읽기 전체로 판단하고, 잘린 이전 목록에서 부재를 단정하지 않는다', () => {
  for (const size of [80, 330]) {
    const all = Array.from({length: size}, (_, i) => (i + 1) * 1000);
    const previous = read([price(all.at(-1), all)], null, 'before');
    assert.equal(previous.pages[0].priceNumbers.length, Math.min(size, 300));
    assert.equal(previous.nextPages.p1.lastGood.priceNumbers.length, Math.min(size, 300));
    assert.deepEqual(read([price(all.at(-2), all)], previous).changes, []);
    const afterRemoval = all.slice(0, -1);
    assert.equal(read([price(afterRemoval.at(-1), afterRemoval)], previous).changes.length, 1);
  }
});

test('배송비와 무료 기준이 뒤바뀌거나 문구만 바뀌면 거짓 알림이 없고, 실제 변경은 각각 잡는다', () => {
  const all = [3000, 5000, 20_000, 50_000];
  const before = shipping({fee: 3000, freeOver: 50_000}, all);
  const swapped = shipping({fee: 5000, freeOver: 20_000}, all);
  assert.equal(compare(before, swapped).alert, false);
  const empty = page({price: {value: 12_000}}, {priceNumbers: [12_000], shipNumbers: [0]});
  assert.deepEqual(compare(before, empty).changes, [], '기준을 입증하지 못한 무료배송 문구');
  assert.deepEqual(compare(before, {...before, textHash: 'banner-changed', fields: {shipping: {...before.fields.shipping, quote: '배송비 안내'}}}).changes, []);
  const actual = compare(before, shipping({fee: 2500, freeOver: 30_000}, [2500, 30_000]));
  assert.deepEqual(actual.changes.map(c => [c.field, c.was, c.now]), [
    ['shipping.freeOver', 50_000, 30_000], ['shipping.fee', 3000, 2500]
  ]);
});

test('한 칸이 비면 그 칸만 이전의 좋은 값과 근거 숫자를 유지해 다음 읽기의 기준으로 쓴다', () => {
  const first = read([shipping({fee:3000, freeOver:50_000}, [3000,50_000,30_000])], null, 'first');
  const second = read([shipping({fee:3000}, [3000])], first, 'second');
  const switchOnly = read([shipping({fee:3000, freeOver:30_000}, [3000,30_000,50_000])], second);
  assert.deepEqual(switchOnly.changes, []);
  const third = read([shipping({freeOver:20_000}, [20_000,50_000])], second);
  assert.equal(third.changes[0].baseline, 'first');
  assert.equal(third.changes[0].was, 50_000);
});

test('열 줄씩 다른 게시물 선택, 댓글 수, 마감 표시, 사라진 글은 새 글이 아니다', () => {
  const cards = Array.from({length: 20}, (_, i) => item(i+1));
  const first = read([posts(cards.slice(0,10),cards)], null, 'first');
  const second = read([posts(cards.slice(10).map(c => ({...c, title:'[마감] '+c.title+' [4] N'})),cards)], first, 'second');
  assert.deepEqual(second.changes, []);
  assert.deepEqual(read([posts([cards[0]], [cards[0]])], second).changes, []);
  const additions=Array.from({length:5}, (_,i)=>item(i+21));
  const changed=read([posts(additions,additions)], second);
  assert.equal(changed.changes[0].count,5);
  assert.deepEqual(changed.changes[0].items,additions.slice(0,3));
  assert.equal(changed.changes[0].more,2);
});

test('본 글은 500개까지 보관하고 피드와 게시판의 추출 경로가 바뀐 첫 읽기는 기준으로 삼는다', () => {
  let r;
  for (let w=0;w<9;w++) {
    const week=Array.from({length:60},(_,i)=>item(w*60+i));
    r=read([posts(week.slice(0,20),week)],r,'week'+w);
  }
  assert.equal(r.nextPages.p1.seenPosts.length,500);
  const feed=read([posts([item(999)],[], 'feed')],r);
  assert.deepEqual(feed.changes,[]);
  const board=read([posts([item(888)])],feed);
  assert.deepEqual(board.changes,[]);
});

test('13주 막힌 페이지는 마지막 좋은 값과 비교하며 최종 경로·종류가 바뀌면 첫 읽기로 돌아간다', () => {
  const first=read([price(29_000)],null,'first');
  let previous=first;
  for(let week=1;week<=13;week++)previous=read([page({}, {status:'robots'})],previous,'week'+week);
  const returned=read([price(29_000)],previous);
  assert.equal(returned.pages[0].baseline,'first');
  assert.deepEqual(returned.changes,[]);
  assert.equal(read([price(25_000)],previous).changes[0].was,29_000);
  for(const key of ['shop.example/replacement|product','shop.example/p1|shipping']){
    const replaced=read([{...price(13_000), key}],previous);
    assert.equal(replaced.pages[0].baseline,null);
    assert.equal(replaced.summary,'처음 읽었습니다.');
    assert.deepEqual(replaced.changes,[]);
  }
});

test('일시 실패가 절반을 넘은 읽기와 첫 읽기, 우리 가게의 가격·배송·새 글에는 알림이 없다', () => {
  const before=read([price(29_000)],null,'before');
  assert.deepEqual(before.changes,[]);
  const missing=(pageId,status)=>page({}, {page:pageId,status});
  for(const rows of [[missing('p1','timeout')], [missing('p2','robots'),missing('p1','no_answer')],
    [price(25_000),missing('p2','timeout'),missing('p3','error'),missing('p4','blocked')]]){
    const result=read(rows,before);
    assert.equal(result.counted,false);
    assert.deepEqual(result.nextPages,before.nextPages);
    assert.equal(result.alert,false);assert.deepEqual(result.changes,[]);
    assert.match(result.summary,/이번에는 페이지를 읽지 못했습니다/);
  }
  assert.equal(read([price(25_000),missing('p2','timeout')],before).counted,true, '절반이면 성공');
  const own=p=>({...p,owner:'own'});
  for(const [one,two] of [[price(29_000),price(25_000)],[shipping({fee:3000},[3000]),shipping({fee:2500},[2500])],
    [posts([item(1)]),posts([item(2)])]]){
    const changes=compare(own(one),own(two));
    assert.equal(changes.alert,false);assert.deepEqual(changes.changes,[]);
    assert.deepEqual(changes.pages[0].fields,two.fields);
  }
});

test('공개 20페이지를 두 도구로 두 차례 녹화한 같은 날의 실제 자료를 재생하면 거짓 바뀜이 없다', () => {
  const {sources,rounds}=captures, ids=sources.map(s=>s.id);
  assert.equal(new Set(sources.map(s=>s.url)).size,20);
  assert.ok(sources.some(s=>new URL(s.url).hostname==='synk.im'));
  assert.deepEqual(rounds.map(r=>r.provider+r.round).sort(), ['claude1','claude2','codex1','codex2']);
  assert.equal(new Set(rounds.flatMap(r=>r.pages.map(p=>new Date(p.at).toISOString().slice(0,10)))).size,1);
  const shops={rivals:[{id:'sample',name:'실측',pages:sources}]};
  for(const first of rounds.filter(r=>r.round===1)){
    const before=compareRead({list:shops,pages:first.pages,readId:first.provider+'1'});
    for(const second of rounds.filter(r=>r.round===2)){
      assert.deepEqual(first.pages.map(p=>p.page),ids);
      assert.deepEqual(second.pages.map(p=>p.page),ids);
      assert.ok(first.pages.some(p=>p.ai&&p.status==='ok'));
      const after=compareRead({list:shops,state:{pages:before.nextPages},pages:second.pages,readId:second.provider+'2'});
      assert.equal(before.counted,true);assert.equal(after.counted,true);
      const paired=after.pages.filter(p=>p.status==='ok'&&p.baseline);
      assert.equal(paired.length,15);
      for(const field of ['price','shipping','posts'])assert.ok(paired.some(p=>p.fields[field]),field);
      assert.deepEqual(after.changes,[],first.provider+' → '+second.provider);
      assert.equal(after.alert,false);
    }
  }
});

test('녹화한 카페24·아임웹 상품 사이로 리다이렉트되면 기준을 새로 잡고, 추적 쿼리 변경은 무시한다', () => {
  const rows=captures.rounds.find(r=>r.provider==='codex'&&r.round===1).pages;
  for(const [firstId,secondId] of [['p6','p7'],['p9','p10']]){
    const [first,second]=[firstId,secondId].map(id=>({...rows.find(r=>r.page===id),page:'p1',owner:'r1'}));
    assert.equal(first.key,second.key);
    assert.notEqual(first.fields.price.value,second.fields.price.value);
    const initial=read([first],null,'first');
    const replacement=read([second],initial,'replacement');
    assert.equal(replacement.pages[0].baseline,null);
    assert.deepEqual(replacement.changes,[]);
    const url=new URL(second.finalUrl);url.searchParams.set('utm_source','social');
    url.searchParams.set('campaign','12');url.searchParams.sort();
    const stable=read([{...second,finalUrl:url.href}],replacement,'stable');
    assert.equal(stable.pages[0].baseline,'replacement');assert.deepEqual(stable.changes,[]);
    const freshPrice=read([{...second,fields:{...second.fields,price:{...second.fields.price,value:999999}},priceNumbers:[999999]}],stable,'change');
    assert.equal(freshPrice.changes[0].was,second.fields.price.value);
  }
});

test('구형 기준에는 확인 안 된 상품 번호를 추측하지 않고 새 기준부터 실제 가격을 이어 비교한다',()=>{
  const productUrl='https://shop.example/goods/goods_view.php?goodsNo=1000000277';
  const first={...price(1000),finalUrl:productUrl};
  const legacy=read([first],null,'legacy');
  delete legacy.nextPages.p1.productNumber;
  const upgrade=read([{...price(2000),finalUrl:productUrl}],legacy,'upgraded');
  assert.equal(upgrade.pages[0].baseline,null);assert.deepEqual(upgrade.changes,[]);
  const later=read([{...price(3000),finalUrl:productUrl+'&idx=17'}],upgrade,'later');
  assert.equal(later.pages[0].baseline,'upgraded');
  assert.equal(later.changes[0].was,2000,'상품 번호가 아닌 idx는 추적에 쓰지 않는다');
  for(const url of ['https://shop.example/goods/goods_view.php?goodsNo=999','https://shop.example/goods/goods_view.php']){
    const changed=read([{...price(4000),finalUrl:url}],later);
    assert.equal(changed.pages[0].baseline,null);assert.deepEqual(changed.changes,[]);
  }
});

test('수동 읽기 실패와 매주 읽기 실패의 결과 문장이 실제 다시 읽기 방법과 일치한다',()=>{
  const input={list,pages:[page({}, {status:'timeout'})],readId:'missed'};
  assert.equal(compareRead(input).summary,'이번에는 페이지를 읽지 못했습니다. 지금 읽기를 눌러 다시 읽을 수 있습니다.');
  assert.equal(compareRead({...input,retryPlanned:true}).summary,'이번에는 페이지를 읽지 못했습니다. 30분 뒤에 다시 읽습니다.');
});

test('피드 열쇠 형식이 바뀐 첫 읽기에서는 기준을 다시 잡고 다음 번의 새 글부터 알린다',()=>{
  const legacy=read([posts([item(1)],[],'feed')],null,'legacy');
  const newFeed=posts([item(11)],[],'feed');
  newFeed.fields.posts.keyVersion=2;
  const upgrade=read([newFeed],legacy,'upgraded');
  assert.deepEqual(upgrade.changes,[]);
  assert.deepEqual(upgrade.nextPages.p1.seenPosts,[item(11).key]);
  const nextFeed=posts([item(12),item(11)],[],'feed');
  nextFeed.fields.posts.keyVersion=2;
  assert.deepEqual(read([nextFeed],upgrade).changes[0].items,[item(12)]);
});

test('게시판 글 번호 규칙이 바뀌면 이전 AI 선택으로 알림을 만들지 않는다',()=>{
  const old=read([posts([item(1)],[],'ai')],null,'old');
  const updated=posts([item(2)],[],'ai');updated.fields.posts.keyVersion=2;
  const reset=read([updated],old);
  assert.deepEqual(reset.changes,[]);
  const added=posts([item(3),item(2)],[],'ai');added.fields.posts.keyVersion=2;
  assert.deepEqual(read([added],reset).changes[0].items,[item(3)]);
});

test('가격만 다시 읽고 배송비가 비어 있으면 가게 전체가 같다고 하지 않고 마지막 배송비는 보존한다',()=>{
  const initial=page({price:{value:12000},shipping:{fee:3000}},{priceNumbers:[12000],shipNumbers:[3000]});
  const partial=compare(initial,price(12000));
  assert.equal(partial.pages[0].partialComparison,true);assert.equal(partial.alert,false);
  assert.equal(partial.summary,'일부 항목은 지난 값과 비교할 수 없습니다.');
  assert.equal(partial.nextPages.p1.lastGood.fields.shipping.fee,3000);
  const recovered=read([page({price:{value:12000},shipping:{fee:2000}},{priceNumbers:[12000],shipNumbers:[2000]})],partial);
  assert.equal(recovered.changes[0].baseline,'before');
  assert.equal(recovered.changes[0].was,3000);assert.equal(recovered.changes[0].now,2000);
});
test('같은 지문의 카페24 p4에서 무료배송 기준이 한 번만 읽히면 비교한 값에 포함하지 않는다',()=>{
  const rows=captures.rounds.filter(r=>r.provider==='claude').sort((a,b)=>a.round-b.round)
    .map(r=>({...r.pages.find(p=>p.page==='p4'),page:'p1',owner:'r1'}));
  assert.equal(rows[0].textHash,rows[1].textHash);
  assert.equal(rows[0].fields.shipping,undefined);assert.equal(rows[1].fields.shipping.freeOver,50000);
  const result=compare(...rows);
  assert.deepEqual(result.changes,[]);assert.equal(result.pages[0].partialComparison,true);
  assert.equal(result.nextPages.p1.lastGood.fields.shipping.freeOver,50000);
});
