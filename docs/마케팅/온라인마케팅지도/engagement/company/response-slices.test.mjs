import test from 'node:test';
import assert from 'node:assert/strict';
import {finishSteps,finishInSlices,jsonSteps} from './response-slices.mjs';

test('조각으로 만든 JSON은 JSON.stringify와 한 글자도 다르지 않다',()=>{
  const rows=Array.from({length:3000},(_,i)=>({id:i,text:'댓글 "'+i+'" 😀\n',nested:{a:[1,null,undefined],u:undefined}}));
  const bare=Object.assign(Object.create(null),{a:1});
  for(const value of [{},[],null,1,'글',{a:undefined,b:null,c:()=>1,d:Symbol('x'),e:NaN,f:new Date(0),g:{toJSON:()=>undefined},h:{toJSON:()=>[1]},i:Object.assign([1],{toJSON:()=>undefined}),j:Object.assign([1],{toJSON:()=>[2]}),'키 "':false},
    {items:rows,deep:{items:rows.slice(0,3),more:{items:[{}],empty:[],none:{}}},bare,list:[undefined,()=>1,[],[[1]],null],last:0},rows,[undefined]])
    assert.ok(finishSteps(jsonSteps(value)).toString('utf8')===JSON.stringify(value));
});

test('나눠 만들기는 결과가 같고 사이사이 다른 일에 차례를 준다',async()=>{
  const build=function*(){const out=[];for(let i=0;i<40;i++){const until=performance.now()+2;while(performance.now()<until);out.push(i);yield;}return out;};
  let others=0,entered=0,busy=true;const tick=()=>{others++;if(busy)setImmediate(tick);};setImmediate(tick);
  const result=await finishInSlices(build(),{sliceMs:10,enter:run=>{entered++;return run();}});busy=false;
  assert.deepEqual(result,finishSteps(build()));assert.ok(entered>=4,'한 번에 다 만들지 않는다: '+entered);assert.ok(others>=entered-1,'다른 일이 사이에 돈다: '+others);
});

test('받을 사람이 떠나면 남은 일을 버린다',async()=>{
  let made=0,gone=false;const steps=(function*(){for(;;){if(++made===3)gone=true;yield;}})();
  assert.equal(await finishInSlices(steps,{sliceMs:0,abandoned:()=>gone}),null);assert.equal(made,3);
});

test('만들다 난 오류는 부른 쪽에 그대로 간다',async()=>{
  await assert.rejects(finishInSlices((function*(){yield;throw new Error('깨짐');})(),{sliceMs:0}),/깨짐/);
});
