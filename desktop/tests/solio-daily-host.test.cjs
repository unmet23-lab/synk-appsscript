'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createHash}=require('node:crypto');
const {createOps}=require('../src/solio-ops-host.cjs');
const service=require('../src/solio-studio-service.cjs');
const {shopOf}=require('./fixtures/solio-work-shop.cjs');
function reply(link){
  const data=link.split('#')[1],o=JSON.parse(Buffer.from(data,'base64url').toString());
  return '솔리오 조건 확인 '+o.id+' '+o.version+'판\n'+createHash('sha256').update(data).digest('hex').slice(0,32);
}
const now=new Date(2026,11,22,9);
const canon={industry:'케이크 공방',pricing:'딸기 케이크 1호 42,000원;영업시간: 09:00~18:00;최소 준비시간: 4시간;시간당 제작 한도: 1개'};
const input={item:'딸기 케이크 1호',price:42000,count:1,date:'2026-12-27',time:'15:00',terms:'',image:'',leadMinutes:null,rush:false,rate:0,approved:true,source:'카톡 캡처'};
test('실제 가게와 회원, 저장 실패, 다른 탭의 이전 판, 이틀 뒤 안내와 입금부터 전달까지',async t=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'solio-daily-'));
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  let member='owner',folder='A',clock=now,cancelExport=false;
  for(const f of ['A','B']){
    fs.mkdirSync(path.join(home,f));
    fs.writeFileSync(path.join(home,f,'가격표.csv'),'품목,단가\n쿠키,3500\n');
  }
  const cfg={userData:home,getAuthState:()=>({signedIn:true,account:{synk_user_id:member},sessionGeneration:1}),
    pick:async a=>a==='export'&&cancelExport?null:({path:a==='export'?home:path.join(home,folder),online:false}),now:()=>clock,
    readApp:async()=>({plan:{ok:true,canon:{essence:canon}},estimate:{ok:true,data:{boxes:[],threads:[]}}})};
  let api=createOps(cfg),revision;
  const connect=async()=>{
    api=createOps(cfg);
    const res=await api.run({action:'connect',revision:(await api.snapshot()).data.revision});
    assert.ok(res.ok,res.message);revision=res.data.revision;
  };
  const run=async(cmd,value,old=revision)=>{
    const r=await api.run({action:'studio',revision:old,payload:JSON.stringify({cmd,value,shop:await shopOf(api)})});
    if(r.ok)revision=r.revision;
    return r;
  };
  const save=async(cmd,value)=>{
    const r=await run(cmd,value);assert.ok(r.ok,r.message);return r;
  };
  const act=input=>save('daily',{section:'ledger',input});
  await connect();
  assert.equal((await save('open')).model.daily.setup.candidates.prices[0].price,3500);
  const issued=await save('issue',input),o=issued.model.orders[0],id={id:o.id,version:1};
  const original=revision;
  assert.equal(o.source,'카톡 캡처');
  await act({op:'customer',edit:false,code:'고객01',memo:'추가 포장'});
  await act({op:'link',code:'고객01',...id});
  await act({op:'sent',approved:true,...id});
  const mobile=input=>({section:'mobile',input});
  const exported=await save('daily',mobile({op:'export',...id,approved:true}));
  assert.equal(exported.response.mobileHtml,undefined);
  cancelExport=true;
  assert.equal((await run('daily',mobile({op:'export',...id,approved:true}))).ok,false);
  cancelExport=false;
  const out=fs.readdirSync(home).find(n=>n.startsWith('솔리오 휴대폰'));
  const html=fs.readFileSync(path.join(home,out,'solio.html'),'utf8');
  const response=mobile({...JSON.parse(/id="data"[^>]*>([^<]+)</.exec(html)[1]),op:'accept',decision:'revise',amount:null,approved:true});
  assert.doesNotMatch(html,/추가 포장|고객01/);
  assert.equal((await run('daily',{section:'ledger',input:{op:'cancel',...id,approved:true}},original)).code,'STALE');
  assert.equal((await save('link',id)).response.link,issued.response.link);
  for(const [who,store] of [['owner','B'],['other','A']]){
    folder=store;member=who;await connect();
    const model=(await save('open')).model;
    assert.equal(model.orders.length,0);
    assert.equal(model.daily.ledger.customers.length,0);
    assert.equal((await run('daily',response)).ok,false);
  }
  member='owner';folder='A';await connect();
  await save('daily',response);
  assert.equal((await run('daily',response)).ok,false);
  clock=new Date(2026,11,24,10);
  await connect();
  const latest=(await save('open')).model;
  assert.match((await api.snapshot()).data.cards.find(c=>c.id==='day-quiet-20261224').detail,/42,000원/);
  assert.equal(latest.daily.ledger.rows[0].code,'고객01');
  await save('accept',{...id,reply:reply(issued.response.link),approved:true});
  const previous=revision,deposit={op:'deposit',...id,amount:12000,due:'2026-12-27',approved:true};
  const partial=await act(deposit);
  assert.equal((await run('daily',{section:'ledger',input:deposit},previous)).code,'STALE');
  assert.equal(partial.model.daily.ledger.rows[0].balance,30000);
  assert.equal((await run('issue',{...input,...id,replace:true})).ok,false);
  assert.equal((await run('remove',{...id,confirmed:true,approved:true,change:false})).ok,false);
  await act({op:'payment',...id,paid:42000,due:'',approved:true});
  clock=new Date(2026,11,27,15);await connect();
  const done=await act({op:'deliver',...id,approved:true});
  assert.equal(done.model.daily.ledger.rows[0].state,'전달 완료');
  assert.equal(done.model.daily.ledger.rows[0].balance,0);
});
test('옛 저장소에서 가게별로 운영 필드를 추가하고 실패시 원본을 보존한다',async()=>{
  const old={version:1,shops:{unlinked:{orders:[],rules:[]}},lessons:[]};
  const doc={studio:old},ctx={today:'2026-12-22',nowHHmm:'09:00',tables:{},state:{},canon};
  const args={current:{ctx},doc,payload:{cmd:'daily',value:{section:'ledger',input:{op:'customer',edit:false,code:'단골',memo:'요청'}}},now:+now,
    verify:async()=>{},guard(){},save:async()=>{throw Error('저장 실패');}};
  await assert.rejects(service.handle(args),/저장 실패/);
  assert.deepEqual(doc.studio,old);
  await service.handle({...args,save:async()=>{}});
  assert.equal(doc.studio.shops.unlinked.daily.customers.length,1);
  assert.equal(doc.studio.version,2);
  assert.equal(old.shops.unlinked.daily,undefined);
  for(const section of ['__proto__','constructor','toString'])await assert.rejects(service.handle({...args,payload:{cmd:'daily',value:{section,input:{op:'x'}}}}));
});
