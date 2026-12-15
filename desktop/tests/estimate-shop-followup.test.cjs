'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {DatabaseSync} = require('node:sqlite');
const {randomUUID} = require('node:crypto');
const {modify, report, prune} = require('../src/estimate-shop-followup.cjs');
function setup(t) {
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  const item={id:randomUUID(),code:'test-link',number:1,consented:'2028-02-28',day:'2028-02-28',done:true};
  const data={orders:[item]};
  const save=x=>modify(db,data,x);
  const read=()=>report(db,data);
  const appointment={op:'returnPlan',same:true,consent:true,id:item.id,day:'2028-02-29'};
  return {db,data,item,save,read,appointment};
}
test('읽기 전용 빈 가게에는 데이터 파일이나 보조 테이블을 만들지 않는다',t=>{
  const {db,data,read}=setup(t);
  assert.deepEqual(read(),report(undefined,data));
  assert.equal(db.prepare('SELECT count(*) as n FROM sqlite_schema').get().n,0);
});
test('말투를 코드로만 관리하고 초기화하거나 복원하면 이전 가게의 선택을 남기지 않는다',t=>{
  const {db,data,save,read}=setup(t);
  const choice={op:'voice',hello:1,end:2,ask:2};
  for (const wrong of [1.5,4,-1,true,'3',null]) assert.throws(()=>save({...choice,hello:wrong}),{code:'VALUE'});
  save(choice);
  assert.equal(read().voice.ask,2);
  save({op:'voice',hello:0,end:0,ask:0});
  assert.equal(read().voice.end,0);
  save(choice);
  prune(db,data,'restore');
  assert.equal(read().voice.hello,0);
});
test('단골 안내일은 동의가 있고 픽업 다음 날부터 실제 달력에 있는 날짜만 가능하다',t=>{
  const {save,read,appointment}=setup(t);
  for(const wrong of ['2028-02-28','2029-02-29','2028-04-31','2028-02-29 11:00',null]) {
    assert.throws(()=>save({...appointment,day:wrong}),{code:'VALUE'});
  }
  for (const wrong of [{same:1},{consent:false},{consent:'yes'}]) {
    assert.throws(()=>save({...appointment,...wrong}),{code:'CONSENT'});
  }
  save(appointment);
  assert.equal(read().returns.length,1);
  assert(!JSON.stringify(read()).includes('test-link'));
  save({op:'returnClear',id:appointment.id});
  assert.equal(read().returns.length,0);
});
test('새 주문이 들어오면 기존 알림을 바로 숨기고 새 주문을 취소해도 다시 띄우지 않는다',t=>{
  const {db,data,item,read,save,appointment}=setup(t);
  save(appointment);
  data.orders.push({...item,id:randomUUID(),number:2,done:false});
  assert.equal(read().returns.length,0);
  assert.throws(()=>save(appointment));
  prune(db,data,'add');
  const third={...item,id:randomUUID(),number:3};
  data.orders.push(third);
  assert.throws(()=>save({...appointment,id:third.id}));
  data.orders.pop();
  data.orders.pop();
  assert.equal(read().returns.length,0);
  save(appointment);
  item.done=false;
  prune(db,data,'done');
  item.done=true;
  assert.equal(read().returns.length,0);
  save(appointment);
  item.consented=null;
  assert.equal(read().returns.length,0);
});


test('보조 설정이 손상되어도 주문을 계속 읽으며 쓰기 전에 잘못된 값을 정리한다',t=>{
  const {db,data,read,save,appointment}=setup(t);
  save(appointment);
  save({op:'voice',hello:1,end:3,ask:2});
  db.prepare('UPDATE shop_returns SET body=?').run('{');
  assert.equal(read().returns.length,0);
  assert.equal(db.prepare('SELECT body FROM shop_returns').get().body,'{');
  prune(db,data,'add');
  assert.equal(read().voice.end,3);
  assert.equal(db.prepare('SELECT * FROM shop_returns').get(),undefined);
  save(appointment);
  assert.equal(read().returns.length,1);
});

test('형식이 다른 금액 설정 테이블이 있어도 단골 일정을 저장하고 읽을 수 있다',t=>{
  const {db,read,save,appointment}=setup(t);
  db.exec('CREATE TABLE shop_bills(id INTEGER PRIMARY KEY)');
  save(appointment);
  assert.equal(read().returns.length,1);
});
