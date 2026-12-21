'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {build}=require('../src/solio-marketing.cjs');
const {schedule,keyFor}=require('../src/solio-marketing-week.cjs');
const today='2026-12-21',channel='블로그',key='m-first';
const plus=(day,i)=>new Date(Date.parse(day)+86400000*i).toISOString().slice(0,10);
const post={게시일:'2026-12-01',게시키:key,채널:channel,상품:'연습'};
const deal={건번호:'D0001',게시키:key,단계:'매출확인',변경일:'2026-12-18',다음확인일:''};
const pay={거래번호:'R123',건번호:'D0001',날짜:'2026-12-17',구분:'입금',금액:'10000',통화:'KRW',원거래번호:''};
const refund={...pay,거래번호:'R124',구분:'환불',금액:'1000',원거래번호:pay.거래번호,날짜:'2026-12-18'};
const note={확인일:'2026-12-19',구분:'조회',주제:key,채널:channel,방식:'누적',반응:'100',주소:'https://example.org/1'};
const report=tables=>build({tables:{게시기록:[post],영업진행:[deal],...tables},today,canon:{channels:channel,products:'연습'},state:{},files:[]})
  .find(c=>c.id==='order-promo-daily').outputs[2].bytes;
test('daily snapshots, repeated observation and ambiguous public URLs',()=>{
  const next={...note,확인일:'2026-12-20',반응:'115'};
  assert.match(report({마케팅근거:[next,note]}),/누적 조회 115회 \(직전 측정 이후 15회\)/);
  for(const bad of [next,{...next,확인일:'2026-12-21',반응:'2'},{...next,주소:'https://example.org/2'}]){
    assert.match(report({마케팅근거:[note,next,bad]}),/조회 미측정/);
  }
  assert.doesNotMatch(report({게시기록:[post,{...post,게시키:'m-other'}],마케팅근거:[note,{...note,주제:'m-other'}]}),/누적 조회/);
});
test('deal id links only confirmed ledger entries and accounts for refunds',()=>{
  assert.match(report({입금:[pay,refund]}),/D0001 9,000원/);
  assert.match(report({입금:[pay,{...refund,구분:'취소',금액:'10000'}]}),/D0001 0원/);
  for(const rows of [[],[pay,pay],[pay,{...refund,건번호:'D0002'}],[pay,{...refund,금액:'30000'}],[{...pay,날짜:'2026-12-31'}]]){
    assert.match(report({입금:rows}),/대조 필요/);
  }
  assert.doesNotMatch(report({영업진행:[{...deal,단계:'계약'}],입금:[pay]}),/10,000원/);
});
test('only compare complete post cohorts, use one extra slot, leave old posts and channel keys distinct',()=>{
  const materials=['사례 하나','사례 둘'].map(질문=>({질문,상품:'연습',주소:'https://example.org/'}));
  const events=[],posts=new Map(),args={today,materials,posts,events,channel,plus};
  for(let i=8;i<12;i++){
    const date=plus(today,-i),key=keyFor(date,channel,materials[i%2]);
    posts.set(key,{...post,게시일:date});
    for(let j=1;j<=7;j++)events.push({게시키:key,날짜:plus(date,j),방문:'3',체험:i%2?'0':'1'});
  }
  const fresh=schedule(args),other=schedule({...args,channel:'SNS'});
  assert.match(fresh.result,/한 번 더/);
  assert.equal(fresh.slots.filter(x=>x.angle.startsWith('결과')).length,1);
  assert.notEqual(fresh.slots[0].key,other.slots[0].key);
  assert.match(schedule({...args,events:events.slice(1)}).result,/골고루/);
  assert.match(schedule({...args,events:events.concat(events[0])}).result,/골고루/);
  assert.match(schedule({...args,events:events.map(x=>({...x,방문:'1'}))}).result,/골고루/);
  assert.ok(schedule({...args,excluded:new Set([today])}).slots[0].taken);
  const chosen=fresh.slots.find(x=>x.angle.startsWith('결과'));
  for(const opts of [{excluded:new Set([chosen.date])},{eligible:()=>false}]){
    const next=schedule({...args,...opts});
    assert.doesNotMatch(next.result,/한 번 더/);
    assert.ok(next.slots.every(s=>!s.angle.startsWith('결과')));
  }
});
test('check every row before rotation, use the same copy and never cut through a later slot',()=>{
  const materials=['첫째 질문','둘째 질문'].map(질문=>({상품:'연습',질문,설명:'설명',행동:'확인',주소:'https://example.org/'}));
  const cards=(rows,posts=[],day=today)=>build({today:day,canon:{channels:channel,products:'연습'},state:{},files:[],
    tables:{홍보소재:rows,게시기록:posts}});
  const copy=items=>items.find(c=>c.id==='order-promo-copy');
  const morning=items=>items.find(c=>c.id==='order-promo-daily').outputs.at(-1).bytes;
  assert.equal(copy(cards([materials[0],{...materials[1],설명:'가'.repeat(43)}])).blocked,true);
  const future=cards(materials,[],plus(today,1));
  for(const text of [copy(future).detail,morning(future)])assert.match(text,/둘째 질문/);
  const taken=morning(cards(materials,[{...post,게시일:today}]));
  assert.match(taken,/게시 기록 있음/);
  assert.doesNotMatch(taken,/2026-12-22/);
});
