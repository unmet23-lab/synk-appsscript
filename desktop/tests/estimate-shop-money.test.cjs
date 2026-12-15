'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const {shopBook,reviewCopy,exportCopy,importCopy}=require('../src/estimate-shop-book.cjs');
const {ruleStore}=require('../src/estimate-chat-rules.cjs');
const {chatAction}=require('../src/estimate-chat.cjs');

const day='2028-02-29';
const menu={flavor:'딸기',size:'1호'};
const spec={day,time:'15:00',count:2,minutes:150,lettering:true,...menu};
const add={op:'add',spec,code:'',link:'none',consent:false};
const rate={...menu,base:42000,free:8,per:500,extras:[{name:'토퍼',price:1000}],recipe:[{name:'딸기',unit:'g',amount:150}]};
const calc={op:'calc',...menu,extras:['토퍼'],letters:10,count:2};
const cost={materials:27000,packaging:4500,other:3500,minutes:120,hourly:15000};
const ok=()=>true;
function lab(t){
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'solio-money-'));
  t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
  const dir=path.join(folder,'one');
  const read=()=>shopBook(dir,{op:'read'},ok);
  const act=(x,valid=ok)=>shopBook(dir,{revision:read().revision,...x},valid);
  const seed=()=>{
    act({op:'rate',rate});
    const {orders:[{id}]}=act(add);
    const {estimate}=act(calc);
    return {id,estimate};
  };
  return {read,act,seed,dir,folder};
}

test('보낸 판이 바뀌어도 과거 단가는 유지하고 주문 변경액과 실제 수금 차이를 구분한다',t=>{
  const {act,seed,read}=lab(t);
  const {id,estimate}=seed();
  assert.equal(read().accounts[0].last,null);
  const v=act({op:'sent',id,estimate});
  assert.equal(v.accounts[0].last.estimate.totalWon,88000);
  act({op:'edit',id,spec:{...spec,count:3}});
  assert.equal(read().accounts[0].stale,true);
  assert.throws(()=>act({op:'sent',id,estimate}));
  const quote=letters=>act({...calc,count:3,letters}).estimate;
  act({op:'sent',id,estimate:quote(10)});
  act({op:'sent',id,estimate:quote(8)});
  act({op:'cost',id,seq:3,cost});
  act({op:'cash',id,received:100000});
  act({op:'rate',rate:{...rate,base:9999}});
  act({op:'dropRate',...menu});
  const {accounts:[a],closing:[c],insight}=act({op:'done',id,done:true});
  assert.deepEqual(a.quotes.map(q=>[q.seq,q.estimate.totalWon,q.delta]),[[3,129000,-3000],[2,132000,44000],[1,88000,null]]);
  assert.deepEqual([a.balance,a.cost.total,a.cost.left],[29000,65000,64000]);
  assert.deepEqual([c.sales,c.due,c.priced,c.pending],[129000,29000,1,0]);
  assert.deepEqual(insight,{edits:1,fields:[{key:'count',count:1}],timed:1,minutes:120});
  const undone=act({op:'voidSent',id,seq:3});
  assert.equal(undone.accounts[0].cost,null);
  assert.equal(undone.accounts[0].last.seq,2);
  assert.equal(undone.closing[0].sales,132000);
});

test('가격표가 바뀌거나 다른 창에서 먼저 저장하면 예전 계산과 중복 저장은 거절한다',t=>{
  const {read,act,seed}=lab(t);
  const {id,estimate}=seed(),revision=read().revision;
  const old={op:'sent',id,estimate,revision};
  act({op:'rate',rate:{...rate,base:45000}});
  assert.throws(()=>act(old),{code:'STALE'});
  assert.throws(()=>act({op:'sent',id,estimate}));
  assert.equal(read().accounts[0].last,null);
  const q={op:'sent',id,estimate:act(calc).estimate,revision:read().revision};
  let checks=0;
  assert.throws(()=>act(q,()=>++checks===1),{code:'AUTH_CHANGED'});
  assert.equal(read().revision,q.revision);
  act(q);
  assert.throws(()=>act(q),{code:'STALE'});
  assert.throws(()=>act({...q,revision:read().revision}));
  assert.equal(read().accounts[0].quotes.length,1);
});

test('수금 미확인, 0원, 초과, 취소 반환과 기록 삭제는 서로 다른 상태다',t=>{
  const {act,seed,read}=lab(t);
  const {id,estimate}=seed();
  act({op:'sent',id,estimate});
  act({op:'done',id,done:true});
  assert.equal(read().closing[0].unknown,1);
  const cash=received=>act({op:'cash',id,received}).closing[0];
  assert.equal(cash(0).due,88000);
  assert.equal(cash(90000).over,2000);
  act({op:'done',id,done:false});
  const v=act({op:'cancel',id});
  assert.deepEqual([v.closing[0].sales,v.closing[0].refund,v.accounts[0].balance],[0,90000,-90000]);
  assert.equal(cash(0).refund,0);
  assert.throws(()=>act({op:'delete',id}));
  assert.equal(read().accounts[0].cash.length,3);
  act({op:'resume',id});
  assert.equal(read().accounts[0].balance,88000);
  const empty=act({op:'delete',id,ack:true});
  assert.deepEqual(empty.accounts,[]);
  assert.deepEqual(empty.closing,[]);
});

test('가게 메뉴와 옵션은 목록 조합만 허용하고 과거 주문에서 사용한 항목을 보호한다',t=>{
  const {read,act,dir,folder}=lab(t);
  const flavor='피스타치오타르트',name='하트초';
  const m={kind:'menu',name:flavor},a={kind:'addon',name};
  for(const bad of ['가상 손님','01000000000','테스트','<img>','딸기생크림','토퍼',''])assert.throws(()=>act({op:'label',kind:'menu',name:bad}));
  act({op:'label',...m});act({op:'label',...a});
  act({op:'rate',rate:{...rate,flavor,extras:[{name,price:1000}]}});
  const {orders:[{id}]}=act({...add,spec:{...spec,flavor}});
  const {estimate}=act({...calc,flavor,extras:[name]});
  act({op:'sent',id,estimate});
  act({op:'dropRate',flavor,size:'1호'});
  for(const item of [m,a])assert.throws(()=>act({op:'dropLabel',...item}));
  const payload=exportCopy(dir,read().revision,ok);
  for(const mutate of [d=>d.quotes[0].estimate.totalWon++,d=>d.menus.push('고객이름'),d=>d.quotes[0].spec.note='test',d=>d.addons.pop()]){
    const copy=structuredClone(payload);mutate(copy.data);
    assert.throws(()=>reviewCopy(copy),{code:'BACKUP_OPEN'});
  }
  const copy=importCopy(path.join(folder,'second'),'0',payload,ok);
  assert.equal(copy.accounts[0].last.estimate.totalWon,88000);
  act({op:'delete',id,ack:true});
  for(const item of [a,m])act({op:'dropLabel',...item});
  assert.equal(read().empty,true);
});

test('구판 v2에 있던 주문과 가격표를 읽고 복원해도 보낸 견적은 생기지 않는다',t=>{
  const {read,act,seed,folder,dir}=lab(t);
  const {id,estimate}=seed();
  const db=new DatabaseSync(path.join(dir,'shop-book.sqlite'));
  let old;
  try{old=JSON.parse(db.prepare('SELECT body FROM shop').get().body);}finally{db.close();}
  assert.equal(old.version,2);
  const original=importCopy(path.join(folder,'old'),'0',{at:'2028-02-29 12:01',data:old},ok);
  assert.equal(original.accounts[0].last,null);
  act({op:'done',id,done:true});
  assert.equal(read().closing[0].unpriced,1);
  act({op:'sent',id,estimate});
  assert.equal(read().closing[0].sales,88000);
  const saved=exportCopy(dir,read().revision,ok);
  assert.equal(saved.data.version,3);
  saved.data.version=2;
  assert.throws(()=>reviewCopy(saved),{code:'BACKUP_OPEN'});
});

test('동일 회원의 암호화 복원에 한해 견적과 수금과 원가를 넘기고 고객 연결은 제외한다',async t=>{
  const {folder}=lab(t);
  const filePath=path.join(folder,'studio.soliobook');
  const dialog={showSaveDialog:async()=>({filePath}),showOpenDialog:async()=>({filePaths:[filePath]})};
  function pc(device,owner='example-owner'){
    const store=ruleStore(path.join(folder,device),owner);
    let revision='0';
    return async(x,code)=>{
      const r=await chatAction('shopBook',{revision,...x},{store,valid:ok,shopUI:{dialog}});
      if(code){assert.equal(r.ok,false);assert.equal(r.code,code);return;}
      assert(r.ok,r.code);revision=r.data.revision;return r.data;
    };
  }
  const first=pc('first'),second=pc('second'),password='example123456';
  await first({op:'rate',rate});
  const {orders:[{id}]}=await first({...add,link:'new',consent:true});
  await first({op:'sent',id,estimate:(await first(calc)).estimate});
  await first({op:'cost',id,seq:1,cost});
  const v=await first({op:'cash',id,received:45000});
  await first({op:'backup',password});
  const inspect={op:'inspect',password};
  await pc('third','someone-else')(inspect,'BACKUP_OPEN');
  const {recovery:r}=await second(inspect);
  assert.deepEqual([r.quotes,r.cash,r.costs],[1,1,1]);
  const restored=await second({op:'restore',token:r.token});
  assert.equal(restored.orders[0].code,null);
  assert.deepEqual(restored.accounts,v.accounts);
  assert.equal(restored.accounts[0].balance,43000);
});
test('잘못 보낸 기록은 취소 중에도 바로잡고 되살릴 때 유효한 판을 기준으로 계산한다',t=>{
  const {seed,act,read,dir,folder}=lab(t);
  const {id,estimate}=seed(),second=act({...calc,letters:9}).estimate;
  for(const q of [estimate,second,estimate])act({op:'sent',id,estimate:q});
  act({op:'cash',id,received:35000});
  act({op:'cancel',id});
  for(const seq of [3,2])act({op:'voidSent',id,seq});
  assert.equal(read().closing[0].refund,35000);
  act({op:'resume',id});
  assert.equal(read().accounts[0].balance,53000);
  act({op:'sent',id,estimate:second});
  const payload=exportCopy(dir,read().revision,ok);
  const copy=importCopy(path.join(folder,'restored'),'0',payload,ok);
  assert.equal(copy.accounts[0].last.seq,4);
  assert.equal(copy.accounts[0].last.delta,-1000);
  assert.equal(copy.accounts[0].balance,52000);
  assert.deepEqual(copy.accounts,read().accounts);
});

test('홈페이지의 토퍼 추가 예시는 새 단가로 다시 계산해도 보낸 금액과 이익이 유지된다',t=>{
  const {act,read}=lab(t);
  act({op:'rate',rate});
  const {orders:[{id}]}=act({...add,spec:{...spec,count:1,lettering:false,minutes:60}});
  for(const extras of [[],['토퍼']]){
    const {estimate}=act({...calc,count:1,letters:0,extras});
    act({op:'sent',id,estimate});
  }
  act({op:'cash',id,received:20000});
  act({op:'cost',id,seq:2,cost:{materials:14000,packaging:2000,other:1000,minutes:60,hourly:16000}});
  act({op:'rate',rate:{...rate,base:48000}});
  const [a]=read().accounts;
  assert.deepEqual([a.last.estimate.totalWon,a.last.delta,a.balance,a.cost.left],[43000,1000,23000,10000]);
});
