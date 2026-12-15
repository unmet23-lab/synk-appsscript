'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {ruleStore}=require('../src/estimate-chat-rules.cjs');
const {chatAction}=require('../src/estimate-chat.cjs');
const {exportCopy,reviewCopy}=require('../src/estimate-shop-book.cjs');

const menu={flavor:'딸기',size:'1호'};
const spec={...menu,day:'2028-01-01',time:'00:30',minutes:60,count:2,lettering:true};
const add={op:'add',spec,link:'none',code:'',consent:false};
const rate={...menu,base:42000,free:8,per:500,extras:[{name:'토퍼',price:1000}],recipe:[{name:'딸기',unit:'g',amount:150}]};
const calc={op:'calc',...menu,count:2,letters:10,extras:['토퍼']};
const password='offline12345',inspect={op:'inspect',password},backup={op:'backup',password};
function studio(t){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'studio-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const file=path.join(root,'shop.soliobook');
  const dialog={showSaveDialog:async()=>({filePath:file}),showOpenDialog:async()=>({filePaths:[file]})};
  function pc(which='one',owner='studio-owner'){
    const dir=path.join(root,which),store=ruleStore(dir,owner);
    const send=(x,extra={})=>chatAction('shopBook',x,{store,valid:()=>true,shopUI:{dialog},...extra});
    const read=async()=>{const r=await send({op:'read'});assert(r.ok,r.code);return r.data;};
    const act=async(x,err)=>{
      const {revision}=await read();
      const r=await send({revision,...x});
      if(err){assert.equal(r.ok,false);assert.equal(r.code,err);assert.equal((await read()).revision,revision);return;}
      assert(r.ok,r.code);return r.data;
    };
    return {dir,read,act,send,folder:()=>path.join(dir,fs.readdirSync(dir)[0])};
  }
  return {...pc(),pc,file};
}

test('겹침은 작업 번호와 현재 판을 함께 확인하며 취소와 복구에도 적용한다',async t=>{
  const {act,read}=studio(t);
  await act({op:'rate',rate});
  await act({...add,overlap:[]},'OVERLAP');
  const {orders:[a]}=await act({...add,link:'new',consent:true});
  await act(add,'OVERLAP');
  await act({...add,overlap:[2]},'OVERLAP');
  const {orders:[,b]}=await act({...add,overlap:[1]});
  await act({...add,overlap:[1]},'OVERLAP');
  await act({...add,overlap:[2,1]},'OVERLAP');
  const c=await act({op:'cancel',id:a.id});
  await act({op:'done',id:a.id,done:true},'CANCELLED');
  assert.equal(c.cancelled[0].code,null);
  assert.equal(c.cancelled[0].consented,null);
  assert.equal(c.months.find(m=>m.month==='2028-01').orders,1);
  assert.deepEqual(c.materials,[{day:'2027-12-31',totals:[{name:'딸기',unit:'g',amount:300}],missing:[]}]);
  assert(!JSON.stringify(c).includes(a.code));
  await act({op:'resume',id:a.id},'OVERLAP');
  await act({op:'resume',id:a.id,overlap:[2]});
  await act({op:'done',id:b.id,done:true});
  await act({op:'done',id:b.id,done:false},'OVERLAP');
  await act({op:'cancel',id:b.id},'VALUE');
  await act({op:'done',id:b.id,done:false,overlap:[1]});
  await act({op:'edit',id:a.id,spec:{...spec,time:'01:30'}});
  const v=await read();
  assert.deepEqual(v.changes.map(e=>e.kind),['edit','undo','done','resume','cancel','add','add']);
  assert.deepEqual(v.changes[0].before,spec);
  assert.equal(v.changes[0].after.time,'01:30');
  await act({op:'cancel',id:b.id});
  const end=await act({op:'delete',id:b.id});
  assert.deepEqual(end.changes.map(e=>e.kind),['edit','resume','cancel','add']);
  assert.equal(end.cancelled.length,0);
});

test('가격, 글자와 옵션 계산은 읽기 전용이며 미등록·삭제·오래된 가격은 쓰지 않는다',async t=>{
  const {act,read}=studio(t);
  await act(calc,'NO_PRICE');
  await act({op:'rate',rate:{...rate,base:''}},'RATE');
  const v=await act({op:'rate',rate});
  const q=await act(calc);
  assert.equal(q.estimate.totalWon,88000);
  assert.equal(q.revision,v.revision);
  assert.equal((await read()).estimate,null);
  await act({...calc,extras:['포장']},'OPTION');
  await act({...calc,letters:-1},'QUOTE');
  await act({op:'rate',rate:{...rate,per:0}});
  await act({...calc,revision:q.revision},'STALE');
  assert.equal((await act(calc)).estimate.totalWon,86000);
  await act({op:'dropRate',...menu});
  await act(calc,'NO_PRICE');
  assert.deepEqual((await act(add)).materials[0].missing,[1]);
});

test('가상 PC를 바꿀 때 암호와 회원을 확인하고 연결 코드와 동의일은 옮기지 않는다',async t=>{
  const {act,pc,file,folder}=studio(t);
  const {orders:[row]}=await act({...add,link:'new',consent:true});
  await act({op:'sample',before:180,after:90});
  await act({op:'rate',rate});
  const {orders:[,second]}=await act({...add,overlap:[1]});
  await act({op:'cancel',id:second.id});
  const v=await act(backup);
  const clear=exportCopy(folder(),v.revision,()=>true);
  assert(!JSON.stringify(clear).includes(row.code));
  assert(!fs.readFileSync(file).includes(Buffer.from('딸기')));
  assert.equal(clear.data.orders[0].consented,null);
  clear.data.orders[0].code=row.code;
  assert.throws(()=>reviewCopy(clear),{code:'BACKUP_OPEN'});
  await act(backup,'BACKUP_SAVE');
  await act(inspect,'NOT_EMPTY');
  const other=pc('two');
  await pc('two','other-member').act(inspect,'BACKUP_OPEN');
  await other.act({...inspect,password:password+'#'},'BACKUP_OPEN');
  const {recovery:r}=await other.act(inspect);
  assert.deepEqual([r.orders,r.cancelled,r.samples,r.rates,r.changes],[1,1,1,1,3]);
  const x={op:'restore',token:r.token};
  const next=await other.act(x);
  assert.equal(next.orders[0].code,null);
  assert.equal(next.orders[0].consented,null);
  for(const key of ['cancelled','materials','changes','catalog','samples'])assert.deepEqual(next[key],v[key]);
  await other.act(x,'EXPIRED');
  assert.deepEqual((await pc('two').read()).orders,next.orders);
  const third=pc('three');
  const rev=await third.act(inspect);
  await pc('three').act(add);
  await third.act({op:'restore',revision:rev.revision,token:rev.recovery.token},'STALE');
  await third.act({op:'restore',token:rev.recovery.token},'EXPIRED');
});

test('미리보기 토큰과 비밀번호를 다시 쓰지 않고 창이 바쁠 때 이중 실행을 거부한다',async t=>{
  const {act,pc}=studio(t);
  await act(add);await act(backup);
  const two=pc('another');
  const controller=new AbortController();
  const info=await two.send({...inspect,revision:'0'},{signal:controller.signal});
  controller.abort();
  await two.act({op:'restore',token:info.data.recovery.token},'EXPIRED');
  const token=(await two.act(inspect)).recovery.token;
  await two.act({op:'restore',token:'invalid'},'VALUE');
  await two.act({op:'restore',token},'EXPIRED');
  let done;
  const wait=new Promise(resolve=>{done=resolve;});
  const pending=two.send({...inspect,revision:'0'},{shopUI:{dialog:{showOpenDialog:()=>wait}}});
  assert.equal((await two.send({...add,revision:'0'})).code,'BUSY');
  done({canceled:true});
  assert.equal((await pending).code,'BACKUP_CANCEL');
  assert((await two.read()).empty);
  await two.act({...inspect,path:'not-allowed'},'VALUE');
});

test('기존 3키 제작표는 읽을 때 그대로 두고 수정하면 같은 제작 번호로 이력을 시작한다',async t=>{
  const {act,folder,read}=studio(t);
  const {orders:[o]}=await act({...add,link:'new',consent:true});
  const file=path.join(folder(),'shop-book.sqlite');
  const old=JSON.stringify({next:2,orders:[{...spec,id:o.id,number:1,done:false,code:o.code,consented:o.consented}],samples:[]});
  function sql(fn){const db=new DatabaseSync(file);try{return fn(db);}finally{db.close();}}
  sql(db=>db.prepare('UPDATE shop SET body=?').run(old));
  const v=await read();
  assert.equal(v.orders[0].code,o.code);
  assert.deepEqual(v.changes,[]);
  assert.equal(sql(db=>db.prepare('SELECT body FROM shop').get().body),old);
  const result=await act({op:'edit',id:o.id,spec:{...spec,count:5}});
  assert.deepEqual(result.changes[0].before,spec);
  assert.equal(result.orders[0].number,1);
  assert.equal(JSON.parse(sql(db=>db.prepare('SELECT body FROM shop').get().body)).version,2);
});
