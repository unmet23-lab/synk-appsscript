'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {runLedger,header}=require('../src/revenue-ledger.cjs');
const {createRevenue}=require('../src/revenue-desktop.cjs');
function setup(t){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'revenue-business-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const ctx={root,now:new Date(2026,11,31),payments:[]};
  ctx.run=(action='snapshot',input={})=>runLedger(root,action,input,ctx.now,undefined,undefined,
    ()=>{if(ctx.fail)throw Error('unreadable');return ctx.payments.map(p=>({...p}));});
  return ctx;
}
const approval={quoteId:'Q1',ref:'S1',dept:'제작',currency:'KRW',amount:'100',date:'2026-12-02',confirmed:true};
const deal=r=>r.business.deals[0];
const bill={confirmed:true,date:'2026-12-03',due:'2027-01-15'};
const collect={confirmed:true,date:'2026-12-04',amount:'40',fee:'2'};
test('승인과 청구, 부분 입금은 분리하고 이전 화면과 중복 입력을 거절한다',t=>{
  const {run,root}=setup(t);
  assert.throws(()=>run('approveExternal',{...approval,confirmed:false}));
  const a=run('approveExternal',approval);
  assert.equal(a.totals[0].sales,'0');
  assert.equal(deal(a).canBill,true);
  assert.throws(()=>run('approveExternal',{...approval,quoteId:'q1',ref:'S2'}));
  assert.throws(()=>run('billQuote',{token:deal(a).token,...bill,date:'2026-12-01'}));
  const csv='T1,S1,매출,2026-12-03,제작,KRW,120,,2027-01-02';
  fs.writeFileSync(path.join(root,'입력','m.csv'),header+'\n'+csv+'\n');
  assert.equal(run('scan').scan.errors.length,1);
  assert.equal(run().totalEntries,1);
  const b=run('billQuote',{token:deal(a).token,...bill});
  assert.throws(()=>run('billQuote',{token:deal(a).token,...bill}));
  assert.equal(b.totals[0].outstanding,'100');
  const c=run('collectQuote',{token:deal(b).token,...collect});
  assert.equal(c.totals[0].net,'38');
  assert.equal(deal(c).remaining,'60');
  for(const token of [deal(b).token,deal(c).token])assert.throws(()=>run('collectQuote',{token,...collect}));
  assert.throws(()=>run('collectQuote',{token:deal(c).token,...collect,amount:'61'}));
  assert.throws(()=>run('void',{id:a.entries[0].id}));
  assert.throws(()=>run('void',{id:b.entries[0].id}));
  const voided=run('void',{id:c.entries[0].id});
  assert.notEqual(deal(voided).token,deal(b).token);
  const d=run('collectQuote',{token:deal(voided).token,...collect,fee:'3'});
  assert.equal(d.totals[0].net,'37');
  run('void',{id:d.entries[0].id});
  run('void',{id:b.entries[0].id});
  assert.equal(run('void',{id:a.entries[0].id}).business.deals.length,0);
  assert.throws(()=>run('approveExternal',approval));
  assert.throws(()=>run('add',{entry:{...approval,id:'x',type:'계약'}}));
  assert.equal(run('scan').scan.errors.length,1);
  assert.equal(run('approveExternal',{...approval,ref:'S2'}).totalEntries,1);
});
test('견적 비서의 최신 확정 총액만 가져오고 원문과 이전 세션을 거절한다',async t=>{
  const {root}=setup(t);
  let gen=1,version=1,session='opened',during=false,count=0,okay=true;
  const api=createRevenue({userData:root,clock:()=>new Date(2026,11,31),
    getAuthState:()=>({signedIn:true,sessionGeneration:gen,account:{synk_user_id:'member'}}),
    readQuotes:async owner=>{
      assert.equal(owner,'member');count++;
      if(during)gen++;
      const q={threadId:'private-thread',subject:'private-subject',boxId:'private-box',evidenceId:'private-key',
        id:'private-id',total:500,version,currentEvidence:true};
      return {current:()=>okay,session,quotes:[q,{...q,id:'x',threadId:'t2',total:null},{...q,id:'y',threadId:'t3',currentEvidence:false}]};
    }});
  const run=(a='snapshot',i={})=>api.request(a,'member',i,()=>true);
  await run();assert.equal(count,0);
  const options=async()=> (await run('quotes')).business.options;
  const choices=await options();
  assert.equal(choices.length,1);assert.doesNotMatch(JSON.stringify(choices),/private-/);
  const input={...approval,token:choices[0].token};
  session='reopened';assert.equal((await run('approveQuote',input)).ok,false);
  input.token=(await options())[0].token;
  version++;assert.equal((await run('approveQuote',input)).ok,false);
  input.token=(await options())[0].token;
  during=true;assert.equal((await run('approveQuote',input)).code,'AUTH_CHANGED');
  during=false;okay=false;assert.equal((await run('approveQuote',input)).ok,false);
  okay=true;const saved=await run('approveQuote',{...input,token:(await options())[0].token});
  assert.equal(deal(saved).amount,'500');assert.doesNotMatch(JSON.stringify(saved),/private-/);
  version++;assert.deepEqual(await options(),[]);
});
function payment(date,amount=20n){
  return {id:date,date,currency:'KRW',vendor:['vendor','svc'],refund:false,amount};
}
const reg={label:'업무용 구독',day:31,use:'사업'};
const checks=r=>r.flow.rows[0].checks;
const fixed=r=>r.business.renewals;
const outlook=r=>r.management.forecast.rows[0];
test('매월 고정비는 다음 달부터 시작하며 월말, 중지, 실제와 전망을 구분한다',t=>{
  const ctx=setup(t),{run,payments}=ctx;
  payments.push(payment('2026-11-30'),payment('2026-12-31'));
  const a=run('approveExternal',approval);
  const b=run('billQuote',{token:deal(a).token,...bill});
  const {token,suggestRepeat}=checks(b)[0];assert.equal(suggestRepeat,true);
  const c=run('recurring',{token,...reg});
  assert.throws(()=>run('recurring',{token,...reg}));
  assert.equal(outlook(c).change,'80');
  assert.match(fixed(c).items[0].tag,/^[a-f0-9]{12}$/);
  assert.equal(fixed(c).items[0].baseDate,'2026-12-31');
  assert.equal(checks(c)[0].tag.endsWith(fixed(c).items[0].tag),true);
  assert.equal(c.flow.rows[0].spend,'20');
  assert.equal(checks(c)[0].use,'미분류');
  const m=run('plan',{id:'직접',date:'2027-01-25',currency:'KRW',amount:'20'});
  assert.equal(outlook(m).incoming,'100');
  assert.equal(outlook(m).outgoing,null);assert.equal(outlook(m).change,null);
  const match=fixed(m).overlaps[0].token;
  assert.throws(()=>run('separatePlan',{token:match}));
  assert.equal(outlook(run('separatePlan',{token:match,confirmed:true})).change,'60');
  assert.throws(()=>run('separatePlan',{token:match,confirmed:true}));
  run('unplan',{token:m.management.forecast.plans[0].token});
  ctx.now=new Date(2027,0,24);
  assert.equal(fixed(run()).dueSoon,1);
  ctx.now=new Date(2027,0,31);payments.push(payment('2027-01-31'));
  assert.equal(checks(run())[0].source,'recurring');
  assert.equal(fixed(run()).items[0].nextDate,'2027-02-28');
  ctx.now=new Date(2027,1,28);payments.push(payment('2027-02-28'));
  assert.equal(fixed(run()).items[0].nextDate,'2027-03-31');
  const end=run('stopRecurring',{token:fixed(c).items[0].token});
  assert.equal(fixed(end).items.length,0);
  assert.equal(checks(end)[0].source,'recurring');
  ctx.now=new Date(2027,2,31);payments.push(payment('2027-03-31'));
  assert.equal(checks(run())[0].source,'none');
  assert.equal(checks(run('snapshot',{month:'2027-01'}))[0].source,'recurring');
});
test('개인 구독, 중복, 금액 변경, 환불, 직접 분류와 대조 오류',t=>{
  const ctx=setup(t),{run,payments}=ctx;
  payments.push(payment('2026-12-31'));
  const a=run('recurring',{token:checks(run())[0].token,...reg,use:'개인'});
  assert.equal(outlook(a),undefined);
  ctx.now=new Date(2027,0,31);payments.push(payment('2027-01-30'));
  assert.equal(run().flow.rows[0].personal,'20');
  payments.push(payment('2027-01-31'));
  assert.equal(run().flow.rows[0].personal,'0');
  assert.equal(fixed(run()).review,1);
  const cleared=run('resolve',{key:checks(run())[1].key,choice:'제외'});
  assert.equal(checks(cleared)[0].source,'recurring');
  assert.equal(fixed(cleared).review,0);
  payments.pop();
  run('classify',{token:checks(run())[0].token,scope:'entry',use:'사업'});
  assert.equal(checks(run())[0].source,'entry');
  ctx.now=new Date(2027,1,28);payments.push(payment('2027-02-28',21n));
  assert.equal(fixed(run()).review,1);
  assert.equal(checks(run())[0].source,'none');
  payments.push({...payment('2027-02-27'),refund:true});
  assert.equal(checks(run())[0].source,'none');
  assert.equal(checks(run())[0].choice,'보류');
  ctx.fail=true;assert.equal(fixed(run()).review,1);
});

test('같은 결제처의 새 고정비를 확인하면 기존 갱신 전까지 변경 의심을 해제한다',t=>{
  const ctx=setup(t),{run,payments}=ctx;
  payments.push(payment('2026-12-25'));
  run('recurring',{token:checks(run())[0].token,...reg,day:25});
  ctx.now=new Date(2027,0,24);payments.push(payment('2027-01-23',30n));
  assert.equal(fixed(run()).review,1);
  const r=run('recurring',{token:checks(run())[0].token,...reg,label:'두 번째',day:23});
  assert.equal(fixed(r).review,0);
  assert.equal(outlook(r).outgoing,'50');
  ctx.now=new Date(2027,0,26);
  assert.equal(fixed(run()).review,1);
  assert.equal(outlook(run()).outgoing,null);
});
test('개인 고정비 기준월 환불은 즉시 보류하고 중지한 달의 다른 결제를 오인하지 않는다',t=>{
  const ctx=setup(t),{run,payments}=ctx;
  payments.push(payment('2026-12-22'),{...payment('2026-12-24'),refund:true},payment('2026-12-25',25n));
  const p=run('recurring',{token:checks(run())[0].token,...reg,day:22,use:'개인'});
  assert.equal(checks(p)[1].choice,'보류');
  assert.equal(checks(run())[1].choice,'보류');
  run('recurring',{token:checks(run())[2].token,...reg,day:25,label:'별도 항목'});
  ctx.now=new Date(2027,0,23);payments.push(payment('2027-01-22'));
  const stopped=run('stopRecurring',{token:fixed(p).items[0].token});
  assert.equal(checks(stopped)[0].use,'개인');
  assert.equal(fixed(stopped).review,0);
  assert.equal(outlook(stopped).outgoing,'25');
});

test('적용 전에 중지한 개인 고정비는 기준월과 다음 달 환불 대조에 관여하지 않는다',t=>{
  const ctx=setup(t),{run,payments}=ctx;
  payments.push(payment('2026-12-22'),{...payment('2026-12-24'),refund:true});
  const original=checks(run())[1].choice;
  const p=run('recurring',{token:checks(run())[0].token,...reg,day:22,use:'개인'});
  assert.equal(checks(p)[1].choice,'보류');
  const stopped=run('stopRecurring',{token:fixed(p).items[0].token});
  assert.equal(checks(stopped)[1].choice,original);
  ctx.now=new Date(2027,0,23);
  payments.push({...payment('2027-01-22'),refund:true});
  assert.equal(checks(run())[0].choice,original);
});

test('고정비 오류가 나면 자동 사업비 합산을 보류하면서 직접 지정은 유지한다',t=>{
  const ctx=setup(t),{run,payments}=ctx;
  payments.push(payment('2026-12-31'));
  run('recurring',{token:checks(run())[0].token,...reg,use:'개인'});
  ctx.now=new Date(2027,0,31);payments.push(payment('2027-01-31'));
  const db=new (require('node:sqlite').DatabaseSync)(path.join(ctx.root,'revenue.sqlite'));
  db.exec('UPDATE monthly_cost SET day=50');db.close();
  assert.equal(checks(run())[0].choice,'보류');
  assert.equal(run().flow.rows[0].spend,null);
  assert.ok(fixed(run()).reason);
  const r=run('classify',{token:checks(run())[0].token,scope:'entry',use:'개인'});
  assert.equal(r.flow.rows[0].personal,'20');
});

test('실제 창 연결은 다른 회원과 다시 연 창, 읽기 도중 로그인 변경을 거절한다',async t=>{
  const {EventEmitter}=require('node:events');
  const {createEstimateWindow}=require('../src/estimate-window.cjs');
  const {root}=setup(t);
  let generation=1, ready=true, account='accountA', count=0,wait;
  const ignore=()=>{};
  class Panel extends EventEmitter{
   webContents=Object.assign(new EventEmitter(),{setWindowOpenHandler:ignore});
   async loadURL(){}
   isDestroyed(){return false}
   show(){}
   destroy(){this.emit('closed')}
  }
  const w=createEstimateWindow({BrowserWindow:Panel,ipcMain:{handle:ignore},session:{fromPartition:()=>({setPermissionRequestHandler:ignore,setPermissionCheckHandler:ignore,webRequest:{onBeforeRequest:ignore}})},
   userData:root,getParent:ignore,getBinding:()=>ready?{owner:account,generation}:null,
   serviceFactory:()=>({opened:ignore,close:ignore,async snapshot(){
    count++;if(wait)await wait.promise;
    return {ok:true,data:{quotes:[{id:'test',subject:'sensitive',threadId:'one',boxId:'two',version:1,total:150000,evidenceId:'origin',currentEvidence:true}]}};
   }})});
  t.after(()=>w.close());
  const r=createRevenue({clock:()=>new Date(2026,11,31),userData:root,getAuthState:()=>({signedIn:ready,sessionGeneration:generation,account:{synk_user_id:account}}),readQuotes:owner=>w.revenueQuotes(owner)});
  const run=(act,data={})=>r.request(act,account,data,()=>true);
   assert(!(await run('quotes')).ok);
   assert.equal((await w.open()).ok,true);
   const q=await run('quotes');assert(q.ok);assert.equal(q.business.options.length,1);
   assert.equal(await w.revenueQuotes('accountB'),null);
   const input={token:q.business.options[0].token,ref:'V1',dept:'테스트',date:'2026-12-01',confirmed:true};
   w.close();await w.open();assert.equal((await run('approveQuote',input)).ok,false);
   input.token=(await run('quotes')).business.options[0].token;
   wait=Promise.withResolvers();const x=run('approveQuote',input);generation++;w.sync();wait.resolve();
   assert.equal((await x).ok,false);assert.equal((await run('snapshot')).totalEntries,0);
   await w.open();input.token=(await run('quotes')).business.options[0].token;
   const saved=await run('approveQuote',input);assert.equal(saved.business.deals.length,1);
   account='accountB';generation++;w.sync();assert.equal((await run('snapshot')).business.deals.length,0);
   assert.equal(await w.revenueQuotes('accountA'),null);
});
test('회사 명령은 확인이 필요하고 두 달 반복한 같은 발급자의 결제만 고정비로 지정한다',t=>{
  const {checkCompany,parseOptions}=require('../../tools/매출점검.cjs');
  const {DatabaseSync}=require('node:sqlite');
  const {root,now}=setup(t);
  fs.mkdirSync(path.join(root,'근거'));
  const db=new DatabaseSync(path.join(root,'근거','영수증등록.sqlite'));
  db.exec('CREATE TABLE receipt(id TEXT PRIMARY KEY,row TEXT NOT NULL)');
  const receipt=(id,거래일,발급자)=>db.prepare('INSERT INTO receipt VALUES(?,?)').run(id,
    JSON.stringify({거래일,가맹점명:'시험',발급자,종류:'청구',통화:'USD',금액:'1.50'}));
  receipt('a','2026-11-01','하나');
  receipt('b','2026-12-01','하나');
  receipt('c','2026-12-01','다른발급자');
  db.close();
  const cli=(...args)=>checkCompany(path.join(root,'매출'),now,parseOptions(args));
  const list=checks(cli());
  assert.equal(list.filter(c=>c.canRepeat).length,1);
  const token=list.find(c=>c.canRepeat).token;
  assert.throws(()=>cli('--고정비',token,'시험','1','사업'));
  const a=cli('--월','2026-12','--고정비',token,'시험','1','사업');
  assert.equal(outlook(a).fixed,'1.50');
  assert.match(a.report,/고정비/);
  assert.equal(fixed(cli('--고정비중지',fixed(a).items[0].token)).items.length,0);
  const approve=['--견적승인','원본','사업','PULSE','2026-12-01','KRW','250'];
  assert.throws(()=>cli(...approve));
  const b=cli(...approve,'--확인');
  const c=cli('--청구',deal(b).token,'2026-12-02','2027-01-05','--확인');
  const d=cli('--수금',deal(c).token,'2026-12-03','45','1','--확인');
  assert.equal(d.totals[0].net,'44');
  assert.equal(deal(d).remaining,'205');
  assert.match(d.report,/미수 205/);
});
