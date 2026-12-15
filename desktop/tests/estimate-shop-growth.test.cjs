'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {session} = require('../src/estimate-shop-transfer.cjs');
const {shopBook, exportCopy, importCopy} = require('../src/estimate-shop-book.cjs');
const {preview} = require('../src/estimate-shop-intake.cjs');

const valid = () => true;
const add = {op:'add', link:'new', consent:true, code:'',
  spec:{day:'2028-03-01', time:'11:00', minutes:30, flavor:'딸기', size:'1호', count:2, lettering:false}};
const empty = {voice:{hello:0,end:0,ask:0}, bills:[], returns:[]};
function shop(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'solio-prices-'));
  t.after(() => fs.rmSync(root,{recursive:true,force:true}));
  const dir = path.join(root,'owner');
  const read = () => shopBook(dir,{op:'read'},valid);
  const act = x => shopBook(dir,{revision:read().revision,...x},valid);
  const dispatch = session(dir,'test');
  const run = (x,ok=valid) => dispatch({revision:read().revision,...x},ok);
  return {dir,read,act,dispatch,run};
}
const sheet = {op:'pricePreview',source:{kind:'text',text:
  '상품명\t크기\t가격\t옵션명\t옵션가격\n딸기\t1호\t42000\t토퍼\t1000\n초코\t2호\t38000\t포장\t2000'}};
const batch = rows => ({op:'priceBatch',checked:true,rows});

test('가격표 미리보기는 파일을 남기지 않고, 확인한 행과 값만 별도 세션에서 한 번 등록한다',async t=>{
  const {dir,read,run}=shop(t);
  const p=await run(sheet);
  assert.deepEqual(p.growth,empty);
  assert.equal(p.pricePreview.rows.length,2);
  assert.equal(p.pricePreview.skipped,0);
  assert.equal(fs.existsSync(dir),false);
  const item=p.pricePreview.rows[0];
  const changed={...item,base:item.base+1000};
  await assert.rejects(run(batch([changed])),{code:'STALE'});
  await assert.rejects(run({...batch([item]),checked:false}),{code:'STALE'});
  await assert.rejects(run(batch([item,item])),{code:'STALE'});
  await assert.rejects(session(dir,'test')({...batch([item]),revision:'0'},valid),{code:'STALE'});
  assert.equal(read().catalog.length,0);
  const saved=await run(batch([item]));
  assert.equal(saved.catalog.length,1);
  const calc=await run({op:'calc',flavor:'딸기',size:'1호',count:3,letters:0,extras:['토퍼']});
  assert.equal(calc.estimate.totalWon,129000);
  await assert.rejects(run(batch([item])),{code:'STALE'});
  assert.equal((await run(sheet)).pricePreview.skipped,1);
});

test('같은 기기의 다른 창에서 단가가 바뀌면 이전 일괄 등록을 취소한다',async t=>{
  const {read,run,act,dispatch}=shop(t);
  const p=await run(sheet);
  act({op:'starter',industry:'cake',base:47000,price:1000});
  const before=read();
  await assert.rejects(dispatch({revision:p.revision,...batch(p.pricePreview.rows)},valid),{code:'STALE'});
  assert.deepEqual(read(),before);
  assert.equal(before.catalog[0].base,47000);
});

test('가격표 읽기 도중 회원 전환 또는 연결 해제 시 미리보기와 저장 권한 폐기',async t=>{
  const {read,run,dispatch}=shop(t);
  const pending=run(sheet);
  dispatch.invalidate();
  await assert.rejects(pending,{code:'AUTH_CHANGED'});
  const {pricePreview}=await run(sheet);
  dispatch.invalidate();
  await assert.rejects(run(batch(pricePreview.rows)),{code:'STALE'});
  await assert.rejects(run({...sheet,source:{kind:'xlsx',bytes:new Uint8Array(4194305)}}),{code:'VALUE'});
  await assert.rejects(run({...sheet,source:{kind:'ocr',text:'1'.repeat(6001)}}),{code:'VALUE'});
  assert.equal(read().catalog.length,0);
});

test('중복 상품은 두 행을 모두 제외하고 지원되지 않는 이름과 원문은 돌려주지 않는다',()=>{
  const row={line:1, flavor:'딸기 케이크', size:'1호',base:42000,extras:[]};
  const input=[row,{...row,line:2,flavor:'딸기'},{...row,line:3,flavor:'알수없는이름'},{...row,line:4,flavor:'초코',size:''}];
  const r=preview({rows:input,skipped:1},{catalog:[]},(k,s)=>['딸기','초코','1호','기본'].includes(s));
  assert.deepEqual(r,{skipped:4,rows:[{...input[3],size:'기본'}]});
});

test('기한은 발행한 견적에만 묶이고 모르는 수금과 0원을 구분하며 견적이 바뀌면 사라진다',t=>{
  const {act,read}=shop(t);
  act({op:'starter',industry:'cake',base:42000,price:1000});
  const {id}=act(add).orders[0];
  const {estimate}=act({op:'calc',flavor:'딸기',size:'1호',count:2,letters:0,extras:['토퍼']});
  const saved=act({op:'sent',id,estimate});
  const x={id,seq:saved.accounts[0].last.seq,deposit:10000,first:'2028-02-29',final:'2028-03-01'};
  assert.equal(act({op:'billPlan',...x}).accounts[0].received,null);
  assert.deepEqual(read().growth.bills,[x]);
  assert.equal(act({op:'cash',id,received:0}).accounts[0].balance,86000);
  assert.deepEqual(act({op:'cash',id,received:10000}).growth.bills,[x]);
  assert.deepEqual(act({op:'cash',id,received:86000}).growth.bills,[]);
  assert.deepEqual(act({op:'cash',id,received:10000}).growth.bills,[]);
  act({op:'billPlan',...x});
  assert.throws(()=>act({op:'billPlan',...x,deposit:87000}));
  const {estimate:next}=act({op:'calc',flavor:'딸기',size:'1호',count:2,letters:0,extras:[]});
  assert.deepEqual(act({op:'sent',id,estimate:next}).growth.bills,[]);
});

test('단골의 별도 동의와 재주문, 설정 복원과 원문 제외',t=>{
  const {act,read,dir}=shop(t);
  const v={hello:3,end:1,ask:2};
  assert.deepEqual(act({op:'voice',...v}).growth.voice,v);
  assert.throws(()=>act({op:'voice',...v,hello:'가상 인사'}));
  const {id,code}=act(add).orders[0];
  const x={op:'returnPlan',id,day:'2028-04-01',same:true,consent:true};
  assert.throws(()=>act(x));
  act({op:'done',id,done:true});
  assert.throws(()=>act({...x,consent:false}));
  assert.deepEqual(act(x).growth.returns,[{id,day:x.day}]);
  const payload=exportCopy(dir,read().revision,valid);
  assert.equal(JSON.stringify(payload).includes(x.day),false);
  const restored=importCopy(dir+'-copy','0',payload,valid);
  assert.deepEqual(restored.growth,empty);
  const next=act({...add,link:'existing',code,spec:{...add.spec,day:'2028-03-02'}});
  assert.deepEqual(next.growth.returns,[]);
  const other=next.orders.find(o=>o.id!==id);
  assert.deepEqual(act({op:'cancel',id:other.id}).growth.returns,[]);
  assert.deepEqual(act({op:'forget',code}).growth.returns,[]);
});

test('회원 확인이 끊긴 뒤에는 다시 인증돼도 옛 창에서 미리 본 가격을 등록할 수 없다',async t=>{
  const {read,run}=shop(t);
  const p=await run(sheet);
  await assert.rejects(run({op:'read'},()=>false),{code:'AUTH_CHANGED'});
  await assert.rejects(run(batch(p.pricePreview.rows)),{code:'STALE'});
  assert.equal(read().catalog.length,0);
});
