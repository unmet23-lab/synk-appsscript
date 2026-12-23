import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {evaluatePracticeInputs} from '../experiences/synk-home-v2/public/shift/solio/practice.mjs';
const root=new URL('../experiences/synk-home-v2/public/shift/solio/',import.meta.url);
const sample={price:'38000',unitCost:'18000',qty:'140',fixedCost:'2706000'};
const calc=(patch={},unit='개')=>evaluatePracticeInputs({...sample,...patch},{unit,name:'연습'});
test('industry units, positive and negative results, exact break-even and nonpositive margin',()=>{
  for(const unit of ['개','명','편']){
    assert.equal(calc({},unit).net,94000);
    assert.equal(calc({},unit).bep,136);
    assert(calc({},unit).bepText.includes(unit));
    assert.equal(calc({qty:'131'},unit).net,-86000);
    assert.equal(calc({qty:'131'},unit).shortfall,86000);
  }
  assert.equal(calc({fixedCost:'2800000'}).net,0);
  assert.equal(calc({fixedCost:'2800000'}).bep,140);
  assert.equal(calc({price:'18000'}).bep,null);
  assert.equal(calc({price:'17500'}).bep,null);
  assert.equal(calc({unitCost:'0',fixedCost:'0',qty:'0'}).net,0);
});
test('invalid values must not turn into zero costs or inaccurate integers',()=>{
  for(const patch of [{price:'0'},{qty:'1e2'},{qty:'-10'},{unitCost:''},{unitCost:'-1'},
    {price:'1000000001'},{fixedCost:'1.5'},{qty:'1000001'},{qty:'2마리'},{qty:'0x10'}])
    assert.equal(calc(patch).ok,false);
  assert.equal(calc({price:'1000000000',qty:'1000000',unitCost:'0',fixedCost:'0'}).net,1e15);
});
test('손익계산 아래에는 웹 결제나 따로 파는 상품 이야기가 없고 맞춤 설정 상담으로 이어진다',()=>{
  const html=readFileSync(new URL('index.html',root),'utf8'),js=readFileSync(new URL('practice.mjs',root),'utf8');
  assert.match(html,/id="solio-practice" aria-labelledby="sp-calc-title"/);
  assert.doesNotMatch(html+js,/솔리오 직접 설정|판매 준비|현재 판매는 닫혀|결제창|판매가 열리면/);
  assert.match(js,/href: '#solio-consult',\s*text: '유료 맞춤 설정 상담'/);
  assert.match(js,/orderNotice: '[^']*49만 원/);
  assert.doesNotMatch(html,/href="[^"]*checkout\//);
  assert.match(html,/id="solio-consult"/);
  assert.match(html,/id="platform"/);
  assert.match(readFileSync(new URL('checkout/index.html',root),'utf8'),/synk-visit-scope/);
});
