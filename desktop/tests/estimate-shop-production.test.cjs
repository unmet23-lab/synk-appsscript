'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');
const {fs} = require('../src/write-guard.cjs');
const {session} = require('../src/estimate-shop-transfer.cjs');
const book = require('../src/estimate-shop-book.cjs');
const print = require('../src/estimate-shop-print.cjs');

const valid = () => true;
const day = '2029-04-04';
const now = new Date(2029, 3, 3, 9, 0);
const menu = {flavor:'딸기',size:'1호'};
const spec = {...menu, day, time:'15:00',count:3,minutes:60,lettering:false};
const fields = {place:'가상 공방',design:'<꽃> & 하트',letter:'',policy:'변경은 미리 문의해 주세요.'};
const hours = {open:'09:00',close:'18:00',closed:[],holidays:[],limit:5};
const pdf = Buffer.from('%PDF-1.7\n<</Type /Pages /Count 1>>\n<</Type /Page>>\n%%EOF\n');
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');

function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'shop-production-'));
  t.after(() => {
    for(const name of fs.readdirSync(dir))fs.unlinkSync(path.join(dir,name));
    fs.rmdirSync(dir);
  });
  const exec = input => book.shopBook(dir,input,valid,now);
  const read = () => exec({op:'read'});
  const run = x => exec({revision:read().revision,...x});
  run({op:'rate',rate:{...menu,base:42000,free:0,per:0,extras:[{name:'토퍼',price:1000}],
    recipe:[{name:'딸기',unit:'g',amount:800}]}});
  const {orders:[{id}]}=run({op:'add',spec,link:'none',code:'',consent:false});
  const {estimate}=run({op:'calc',...menu,count:3,letters:0,extras:['토퍼']});
  const account = run({op:'sent',id,estimate}).accounts[0];
  const data = {revision:read().revision,id,seq:account.last.seq,fields};
  const preview = {op:'confirmPreview',...data};
  const save = {op:'confirmFile',...data,format:'pdf',confirmed:true};
  const dispatch=session(dir,'fixture');
  const file=path.join(dir,'order.pdf');
  const send = (x,choose=async()=>({filePath:file}))=>dispatch(x,valid,{dialog:{showSaveDialog:choose}});
  return {dir,id,file,dispatch,read,run,preview,save,send};
}

test('one shop uses one revision, excluding local supplies and hours from portable backups', t=>{
  const {dir,read,run,id}=setup(t);
  const before=read();
  run({op:'setHours',hours});
  const lot={id:'',name:'딸기',unit:'g',amount:1500,expiry:day};
  assert.throws(()=>run({op:'saveLot',lot,revision:before.revision}),{code:'STALE'});
  run({op:'saveLot',lot});
  const view=read();
  const backup=book.exportCopy(dir,view.revision,valid);
  assert.ok(!JSON.stringify(backup).includes('expiry'));
  assert.ok(!JSON.stringify(backup).includes('holidays'));
  const need=()=>run({op:'stockNeeds',day}).stockPlan.rows;
  assert.equal(need()[0].short,900);
  assert.equal(need()[0].need,2400);
  assert.deepEqual(view,read());
  const slot=run({op:'trySlot',day,time:'15:00',count:1,minutes:60}).slot;
  assert.equal(slot.ok,false);
  assert.deepEqual(slot.clashes,[1]);
  assert.ok(slot.choices.some(c=>c.day===day&&c.time==='16:00'));
  assert.equal(run({op:'trySlot',day,time:'16:00',count:3,minutes:60}).slot.ok,false);
  run({op:'cancel',id});
  assert.ok(!need().some(r=>r.short>0));
  assert.equal(read().planning.lots[0].amount,1500);
  assert.equal(run({op:'trySlot',day,time:'15:00',count:3,minutes:60}).slot.ok,true);
});

test('an unreadable plan stops confirmation, and invalidating a newer estimate restores the valid one', t=>{
  const {read,run,id,preview}=setup(t);
  const {sheet}=require('../src/estimate-shop-confirm.cjs');
  assert.throws(()=>sheet({...read(),planning:{bad:true}},preview),{code:'STORE'});
  const {estimate}=run({op:'calc',...menu,count:3,letters:0,extras:[]});
  const next=run({op:'sent',id,estimate}).accounts[0].last;
  assert.equal(next.seq,2);
  const current=run({op:'voidSent',id,seq:next.seq});
  assert.throws(()=>sheet(current,{...preview,revision:current.revision,seq:2}),{code:'QUOTE'});
  const saved=sheet(current,{...preview,revision:current.revision});
  assert.equal(saved.seq,1);
  assert.equal(saved.total,129000);
});

test('preview and confirmation belong to one window, one revision and one exact set of inputs', async t=>{
  const {send,dir,preview,save,dispatch}=setup(t);
  await assert.rejects(send(save),{code:'STALE'});
  const {confirmSheet}=await send(preview);
  assert.equal(confirmSheet.total,129000);
  assert.equal(confirmSheet.received,null);
  assert.equal(confirmSheet.balance,null);
  const html = require('../src/estimate-shop-confirm-layout.cjs').html({
    sheet:{...confirmSheet,code:'NEVER_INCLUDE_THIS',diff:[{key:'day',before:'NEVER_INCLUDE_THIS'}]},font:'Zm9udA=='});
  assert.ok(!html.includes('NEVER_INCLUDE_THIS')&&!html.includes('<꽃>'));
  assert.ok(html.includes('&lt;꽃&gt;'));
  await assert.rejects(send({...save,fields:{...fields,place:'다른 곳'}}),{code:'STALE'});
  await assert.rejects(session(dir,'fixture')(save,valid),{code:'STALE'});
  await assert.rejects(send({...save,confirmed:false}),{code:'PDF_INPUT'});
  await assert.rejects(send({...save,path:'other'}),{code:'PDF_INPUT'});
  dispatch.invalidate();
  await assert.rejects(send(save),{code:'STALE'});
});

test('confirmation never writes after an intervening receipt or identity change',async t=>{
  const {send,id,run,preview,save,file,dispatch,read}=setup(t);
  t.mock.method(print,'renderConfirmation',async()=>pdf);
  await send(preview);
  await assert.rejects(send(save,async()=>{run({op:'cash',id,received:20000});return {filePath:file};}),{code:'STALE'});
  assert.equal(fs.existsSync(file),false);
  const revision=read().revision;
  const v=await send({...preview,revision});
  assert.equal(v.confirmSheet.balance,109000);
  await assert.rejects(send({...save,revision},async()=>{dispatch.invalidate();return {filePath:file};}),{code:'AUTH_CHANGED'});
  assert.equal(fs.existsSync(file),false);
});

test('both formats are new files only and checkout does not change the order', async t=>{
  const {send,read,file,preview,save}=setup(t);
  t.mock.method(print,'renderConfirmation',async(_,format)=>format==='png'?png:pdf);
  const before=read();
  await send(preview);
  await assert.rejects(send(save,async()=>({canceled:true})),{code:'PDF_CANCEL'});
  await assert.rejects(send({...save,format:'png'}),{code:'PDF_SAVE'});
  await send(save);
  await assert.rejects(send(save),{code:'PDF_SAVE'});
  await send({...save,format:'png'},async()=>({filePath:file+'.png'}));
  assert.deepEqual(fs.readFileSync(file),pdf);
  assert.deepEqual(fs.readFileSync(file+'.png'),png);
  assert.deepEqual(read(),before);
});
