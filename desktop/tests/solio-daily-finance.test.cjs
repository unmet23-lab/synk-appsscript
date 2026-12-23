'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {view,modify,scenario}=require('../src/solio-daily-finance.cjs');
const ctx={today:'2026-12-22',state:{},tables:{원가:[{메뉴:'케이크',재료:'크림',단위:'g',사용수량:'100',매입수량:'100',매입금액:'12000'}],
  작업비:[{건번호:'a',작업분:'60',수정분:'30',시간당비용:'16000',기타비용:'2000'}]}};
const sample=()=>({daily:{records:{a:{version:1,paid:12000,due:'2026-12-23'}}},orders:[{confirmed:true,id:'a',version:1,item:'케이크',date:'2026-12-23',time:'11:00',count:1,amount:42000}]});
test('실입금은 같은 날의 예정액을 대체하고, 기한이 지난 미수금은 잔고에 넣지 않는다',()=>{
  const x=sample(),ledger=require('../src/solio-daily-ledger.cjs');
  modify(ctx,x,{op:'balance',date:ctx.today,balance:50000});
  assert.equal(view(ctx,x).flow.at(-1).balance,80000);
  assert.equal(view({...ctx,today:'2026-12-24'},x).flow.length,0);
  const today={...ctx,today:'2026-12-23'};
  ledger.modify(today,x,{op:'payment',approved:true,id:'a',version:1,paid:42000,due:''});
  assert.equal(view(today,x).flow.at(-1).balance,80000);
  assert.deepEqual(view(ctx,x).flow[0].items,[{title:'케이크 받은 돈',delta:30000,actual:true,order:x.orders[0].id}]);
  ledger.modify(today,x,{op:'cancel',approved:true,id:'a',version:1,refundChecked:true,refund:42000});
  assert.equal(view(today,x).flow.at(-1).balance,38000);
});
test('날짜가 바뀌면 미확인 지출은 유지하고 실제 수입으로 확인한 일정만 더한다',()=>{
  const x={daily:{},orders:[]};
  modify(ctx,x,{op:'balance',date:ctx.today,balance:50000});
  for(const kind of ['지출','수입'])modify(ctx,x,{op:'event',date:ctx.today,kind,amount:160000,title:kind});
  const later={...ctx,today:'2026-12-23'},v=view(later,x);
  const retro={daily:{finance:{base:{date:ctx.today,balance:50000},events:[],tests:[]}},orders:[]};
  modify(later,retro,{op:'event',date:ctx.today,kind:'지출',amount:1000,title:'포장비'});
  assert.equal(view(later,retro).flow[0].balance,49000);
  assert.equal(v.flow.at(-1).balance,-110000);
  assert.match(v.alerts[0],/110,000/);
  const paid={op:'settle',id:v.events[1].id,approved:true};
  modify(later,x,paid);
  assert.throws(()=>modify(later,x,paid));
  assert.equal(view(later,x).flow.at(-1).balance,50000);
  modify(later,x,{op:'balance',date:later.today,balance:60000});
  assert.deepEqual(view(later,x).flow,[]);
});
test('원가와 수정 비용, 목표 이익률, 금액 미확인을 구분한다',()=>{
  const x=sample(),o=view(ctx,x).rows[0];
  assert.equal(o.cost,38000);
  assert.deepEqual(scenario({price:50000,count:1,cost:o.cost,margin:20}),{profit:12000,recommended:47500});
  assert.throws(()=>scenario({price:50000,count:1,cost:null,margin:20}));
  assert.equal(view({...ctx,tables:{}},x).rows[0].cost,null);
});
test('입금 차액, 비용, 중복 일정, 마이너스와 지난 잔고',()=>{
  const x=sample();
  modify(ctx,x,{op:'balance',date:ctx.today,balance:50000});
  const event={op:'event',date:ctx.today,kind:'지출',amount:160000,title:'임대료'};
  modify(ctx,x,event);assert.throws(()=>modify(ctx,x,event));
  const v=view(ctx,x);
  assert.deepEqual(v.flow.map(t=>t.balance),[-110000,-80000]);
  assert.match(v.alerts[0],/110,000/);
  x.orders[0].version=2;
  assert.equal(view(ctx,x).flow.length,1);
});
test('실험은 전달 완료만 포함하며 누락된 원가는 이익 미확인으로 남는다',()=>{
  const x=sample();
  x.orders.push({...x.orders[0],id:'b',amount:52000});
  x.daily.records.a.done='2026-12-01';x.daily.records.b={version:1,done:'2026-12-09'};
  const trial={op:'trial',title:'상세 설명 변경',item:'케이크',a:'2026-12-01',b:'2026-12-07',c:'2026-12-08',d:'2026-12-14'};
  modify(ctx,x,trial);
  const v=view(ctx,x).tests[0];
  assert.equal(v.first.profit,4000);assert.equal(v.second.profit,null);
  assert.throws(()=>modify(ctx,x,{...trial,c:trial.a}));
});
