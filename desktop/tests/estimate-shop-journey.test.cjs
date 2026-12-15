'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const os=require('node:os');
const path=require('node:path');
const fs=require('node:fs');
const {ruleStore}=require('../src/estimate-chat-rules.cjs');
const {chatAction,isChatAction,organize}=require('../src/estimate-chat.cjs');

const spec={day:'2028-01-01',time:'00:03',flavor:'딸기',size:'1호',count:1,minutes:120,lettering:true};
const add={op:'add',spec,link:'none',code:'',consent:false};
function fixture(t) {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'estimate-production-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const connect=(owner='test-studio-01')=>{
    const store=ruleStore(root,owner);
    const call=(x,valid=()=>true)=>chatAction('shopBook',x,{store,valid});
    const run=async x=>{
      const r=await call(x);
      assert.equal(r.ok,true,r.code);
      return r.data;
    };
    const read=()=>run({op:'read'});
    const apply=async x=>run({revision:(await read()).revision,...x});
    const refuse=async (x,code)=>{
      const before=await read();
      const r=await call({revision:before.revision,...x});
      assert.equal(r.ok,false);
      if(code)assert.equal(r.code,code);
      assert.deepEqual(await read(),before);
    };
    return {call,read,apply,refuse,store};
  };
  return {...connect(),connect,root};
}

test('같은 주문에 받은 두 항목을 합치며 시각 변경과 다른 손님은 보류한다',()=>{
  const parse=s=>organize(s,{}, {leadHours:48,freeLetters:10}, {today:'2026-12-15',nowHHmm:'15:00'});
  const base='[공방문의] [오전 11:00] 12월 23일 딸기 케이크 한 개, ‘생일 축하해’라고 써 주세요.';
  const reply='오후 3시, 1호로요';
  const first=parse(base),next=parse(base+'\n'+reply);
  assert.deepEqual(first.missing,['픽업 시각','크기']);
  assert.deepEqual(next.missing,[]);
  for(const [k,v] of Object.entries(first.fields))assert.equal(next.fields[k],v);
  assert.match(next.draft,/제작 가능/);
  for(const body of [base+'\n'+reply+'\n오후 4시로 바꿀게요',base+'\n[다른문의] [오전 11:01] '+reply]){
    assert.equal(parse(body).review,true);
    assert.equal(parse(body).draft,'');
  }
});

test('제작 시작일은 연도와 윤일을 넘고 완료된 주문은 되돌려야 수정된다',async t=>{
  const {apply,refuse}=fixture(t);
  const {orders:[row]}=await apply(add);
  assert.equal(row.startDay,'2027-12-31');
  assert.equal(row.startTime,'22:03');
  const id=row.id;
  const edit={op:'edit',id,spec:{...spec,day:'2028-03-01',minutes:1440}};
  const next=await apply(edit);
  assert.equal(next.orders[0].startDay,'2028-02-29');
  assert.equal(next.orders[0].startTime,'00:03');
  assert.equal(next.orders[0].number,row.number);
  await apply({op:'done',id,done:true});
  await refuse(edit);
  await apply({op:'done',id,done:false});
  const empty=await apply({op:'delete',id});
  assert.equal(empty.orders.length,0);
  assert.notEqual((await apply(add)).orders[0].number,row.number);
});

test('같은 시각 같은 사양은 별도 주문으로 받고 낡은 저장과 삭제 요청은 거절한다',async t=>{
  const {apply,refuse,read}=fixture(t);
  const {revision}=await read();
  await apply(add);
  await refuse({...add,revision},'STALE');
  await refuse(add,'OVERLAP');
  const both=await apply({...add,overlap:[1]});
  assert.equal(both.orders.length,2);
  assert.notEqual(both.orders[0].id,both.orders[1].id);
  const first=both.orders[0];
  await apply({op:'edit',id:first.id,spec:{...spec,time:'08:00'}});
  await refuse({op:'delete',id:first.id,revision:both.revision},'STALE');
  assert.equal((await read()).orders[0].id,both.orders[1].id);
});

test('동의를 요청마다 확인하고 철회한 뒤에는 이력 전체를 끊되 제작 사양을 보존한다',async t=>{
  const {apply,refuse,connect,root}=fixture(t);
  const create={...add,link:'new',consent:true};
  await refuse({...create,consent:false},'CONSENT');
  await refuse({...create,code:'PRIVATEHELLO'});
  const {orders:[row]}=await apply(create);
  const {id,code}=row;
  assert.match(code,/^[A-Z0-9]{12}$/);
  const next={...add,link:'existing',consent:true,code};
  await refuse({...next,consent:false},'CONSENT');
  await apply({op:'done',id,done:true});
  const pair=await apply(next);
  assert.equal(pair.orders.filter(o=>o.code===code).length,2);
  assert.equal((await connect('test-studio-02').read()).orders.length,0);
  assert.deepEqual(await connect().read(),pair);
  const result=await apply({op:'forget',code});
  assert.equal(result.orders.length,2);
  assert.ok(result.orders.every(o=>o.code===null && o.consented===null));
  await refuse(next);
  await refuse({...next,revision:pair.revision},'STALE');
  assert.deepEqual(await connect().read(),result);
  for(const name of fs.readdirSync(root,{recursive:true})){
    const file=path.join(root,name);
    if(fs.statSync(file).isFile())assert.equal(fs.readFileSync(file).includes(Buffer.from(code)),false);
  }
});

test('범위 밖 값과 자유 입력은 거절하고 계정이 바뀌면 쓰기를 취소한다',async t=>{
  const {read,apply,refuse,call,store}=fixture(t);
  assert.ok(isChatAction('shopBook'));
  const rules=store.snapshot();
  for(const bad of [{day:'2027-02-29'},{time:'24:00'},{size:'7호'},{minutes:0},{minutes:1441},{count:0},
    {count:1.5},{count:1000},{flavor:'주소나 이름'},{lettering:'생일 축하해'},{phone:'저장하면 안 되는 값'}]){
    await refuse({...add,spec:{...spec,...bad}},'VALUE');
  }
  await refuse({...add,name:'다른 입력'},'VALUE');
  await refuse({op:'toString'});
  const before=await apply(add);
  assert.equal((await call({op:'read'},()=>false)).code,'AUTH_CHANGED');
  let live=0;
  const failed=await call({...add,revision:before.revision},()=>++live<=2);
  assert.equal(failed.ok,false);
  assert.deepEqual(await read(),before);
  assert.deepEqual(store.snapshot(),rules);
});

test('두 방식으로 직접 잰 시간만 합계에 넣고 손해와 삭제도 반영한다',async t=>{
  const {apply,refuse}=fixture(t);
  for(const before of [-1,0,0.1,86401,'120'])await refuse({op:'sample',before,after:3},'VALUE');
  const a=await apply({op:'sample',before:15,after:45});
  assert.equal(a.months.find(m=>m.pairs===1).saved,-30);
  const b=await apply({op:'sample',before:90,after:20});
  assert.equal(b.months.find(m=>m.pairs===2).saved,40);
  const c=await apply({op:'removeSample',id:a.samples[0].id});
  assert.equal(c.months.find(m=>m.pairs===1).saved,70);
  const d=await apply({op:'removeSample',id:c.samples[0].id});
  assert.equal(d.samples.length,0);
  assert.ok(d.months.every(m=>m.pairs===0));
});
test('첫 저장의 회원 변경 뒤에는 데이터 없이 복구하고 손상된 기존 데이터는 보존한다',async t=>{
  const {root,call,read,apply}=fixture(t);
  let checked=0;
  const interrupted=await call({...add,revision:'0'},()=>++checked<=2);
  assert.equal(interrupted.code,'AUTH_CHANGED');
  assert.deepEqual((await read()).orders,[]);
  const row=await apply(add);
  assert.equal(row.orders.length,1);
  const file=path.join(root,fs.readdirSync(root,{recursive:true}).find(n=>n.endsWith('shop-book.sqlite')));
  const broken=Buffer.from('unreadable test store');
  fs.writeFileSync(file,broken);
  assert.equal((await call({op:'read'})).code,'STORE');
  assert.equal((await call({...add,revision:row.revision})).code,'STORE');
  assert.deepEqual(fs.readFileSync(file),broken);
});

test('조회한 완료 사양이 있어야 기존 코드를 연결하며 마지막 기록을 지우면 다시 쓸 수 없다',async t=>{
  const {apply,refuse}=fixture(t);
  const {orders:[row]}=await apply({...add,link:'new',consent:true});
  const link={...add,link:'existing',code:row.code,consent:true};
  await refuse(link,'NOT_FOUND');
  await apply({op:'done',id:row.id,done:true});
  await apply({op:'done',id:row.id,done:false});
  await refuse(link,'NOT_FOUND');
  await apply({op:'delete',id:row.id});
  await refuse(link,'NOT_FOUND');
});

test('빈 제작표에서 낡은 번호와 없는 손님, 같은 주문의 잘못된 동의 값을 구분한다',async t=>{
  const {refuse}=fixture(t);
  await refuse({op:'forget',code:'222222222222'},'NOT_FOUND');
  await refuse({...add,consent:true},'VALUE');
  await refuse({...add,consent:'false'},'VALUE');
  await refuse({...add,link:'existing',consent:true,code:'222222222222'},'NOT_FOUND');
});

test('같은 가게에서 달이 바뀌어도 제작 건과 비교 시간의 달은 구분하고 오래된 주문은 지우지 않는다',async t=>{
  const {root}=fixture(t);
  const {shopBook}=require('../src/estimate-shop-book.cjs');
  const exec=(x,at)=>shopBook(path.join(root,'calendar'),x,()=>true,at);
  const dec=new Date(2026,11,31,23,59),jan=new Date(2027,0,1,0,1);
  const a=exec({...add,spec:{...spec,day:'2027-01-01'},revision:'0'},dec);
  assert.equal(a.orders[0].startDay,'2026-12-31');
  const b=exec({op:'sample',revision:a.revision,before:60,after:30},dec);
  const c=exec({op:'sample',revision:b.revision,before:4,after:10},jan);
  const month=m=>c.months.find(r=>r.month===m);
  assert.equal(month('2026-12').orders,0);
  assert.equal(month('2026-12').saved,30);
  assert.equal(month('2027-01').orders,1);
  assert.equal(month('2027-01').saved,-6);
  assert.equal(exec({op:'read'},new Date(2035,1,1)).orders[0].old,false);
  exec({op:'done',id:a.orders[0].id,revision:c.revision,done:true},jan);
  assert.equal(exec({op:'read'},new Date(2027,3,1)).orders[0].old,false);
  assert.equal(exec({op:'read'},new Date(2027,3,2)).orders[0].old,true);
  assert.equal(exec({op:'read'},new Date(2035,1,1)).orders.length,1);
});
