import test from 'node:test';
import assert from 'node:assert/strict';
import {validateRevenueEntry,formatDecimalMoney} from '../renderer/revenue-view.mjs';
import domain from '../src/revenue-domain.cjs';

const today='2026-12-14';
const receipt={id:'T01',ref:'A01',type:'입금',date:today,dept:'판매',currency:'USD',amount:'1,000.11',fee:'1.10',due:''};

test('천 단위 쉼표만 허용하고 잘못 적은 금액이나 수수료를 임의로 바꾸지 않는다',()=>{
  const result=validateRevenueEntry(receipt,today);
  assert.ok(result.ok);
  assert.equal(domain.normalize(result.entry,today).amount,'1000.11');
  assert.equal(domain.normalize(result.entry,today).fee,'1.10');
  for(const patch of [
    {amount:'12,99'},{amount:'10,00'},{amount:'0.001'},{fee:'1,20'},
    {amount:'2.4',currency:'KRW',fee:''},{amount:'3',currency:'JPY',fee:'0.01'},
    {amount:'99999999999999'},{type:'매출',due:'2026-12-12'},{dept:'가'.repeat(49)}
  ]){
    assert.equal(validateRevenueEntry({...receipt,...patch},today).ok,false,JSON.stringify(patch));
  }
});

test('통화 합계가 숫자 자료형의 정밀도를 넘더라도 반올림하지 않고 표시한다',()=>{
  assert.ok(formatDecimalMoney('9999999999999999999.99','USD').endsWith('9,999,999,999,999,999,999.99'));
});
