import test from 'node:test';
import assert from 'node:assert/strict';
import {buyerId} from '../tools/그록마케팅/반복발주.mjs';
import {pipelineBuyers,rotateTargets,buyerMemo} from '../tools/그록마케팅/재발주준비.mjs';
const day='2026-12-22',url='https://creativebox.kr/recruit/1234',name='예시기획',buyer=buyerId(name,true);
const seed={name,url,kind:'광고대행사',date:'2026-12-01'};
const orig={url,date:seed.date,buyer,status:'마감',repeat:true,archive:true};
const plan={buyer,url,checked:day,scope:'커머스',hours:4,extras:10000,price:190000,units:4};
test('반복 의뢰의 날짜와 발주처가 모두 맞아야 하며 등록 풀과 반복 없는 이력은 제외',()=>{
  for(const x of [{date:day},{buyer:'bad'},{pool:true},{repeat:false},{archive:false},{url:url+'1'}]){
    assert.deepEqual(pipelineBuyers(day,[seed],[{...orig,...x}]),[]);
  }
  assert.equal(pipelineBuyers('2027-07-01',[seed],[orig]).length,0);
  const rows=pipelineBuyers(day,[seed,seed],[orig],[plan]);
  assert.equal(rows.length,1);assert.equal(rows[0].urls.length,1);
  assert.equal(rows[0].plan.floor,190000);assert.equal(rows[0].plan.total,760000);
  assert.match(buyerMemo(rows,day),/공식 협력 접수처 재확인/);
});
test('오래되거나 변경된 견적, 현재 날짜 이후의 조건, 타 업체 견적은 사용하지 않는다',()=>{
  for(const x of [{checked:'2026-11-01'},{checked:'2026-12-23'},{buyer:'other'},{price:-3},{units:0},{hours:Infinity},{url:url+'5'}]){
    assert.equal(pipelineBuyers(day,[seed],[orig],[{...plan,...x}])[0].plan,undefined);
  }
  const newest=pipelineBuyers(day,[seed],[orig],[{...plan,checked:'2026-11-01'},plan,{...plan,checked:'2026-12-21',price:50000},{...plan,price:-1}]);
  assert.equal(newest[0].plan.price,190000);
  const rows=pipelineBuyers(day,[seed],[orig],[{...plan,price:60000}]);
  assert.match(rows[0].plan.action,/손익 보류/);
  assert.doesNotMatch(buyerMemo(rows,day),/240,000/);
});
test('재조사에서 최근 이력과 새 탐색 업체를 모두 순환시키며 내부 금액을 넘기지 않는다',()=>{
  const all=Array.from('가나다라마바사아자차'),rows=all.slice(0,4).map(name=>({name,price:111111}));
  const seen=new Set();
  for(let i=0;i<10;i++){
    const r=rotateTargets(all,rows,i);
    assert.equal(new Set(r).size,5);
    assert.ok(r.filter(n=>all.slice(0,4).includes(n)).length>=3);
    for(const n of r){assert.ok(all.includes(n));seen.add(n);}
  }
  assert.equal(seen.size,10);
});
