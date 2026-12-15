'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {mkdtempSync,rmSync,readFileSync,writeFileSync,renameSync,existsSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const {randomUUID}=require('node:crypto');
const {createSolioCanon}=require('../src/solio-canon.cjs');
const {createSolioStarter}=require('../src/solio-starter.cjs');
const C=require('../src/solio-design-common.cjs');
const {makeFeed,calendar,parseNotices}=require('../src/solio-opportunity-feed.cjs');
const M=require('../src/solio-opportunity-model.cjs');
const profile={brand:'도담잔',industry:'제조업',product:'수제 찻잔',price:38000,target:'찻잔을 찾는 고객'};
const form={title:'공방 기획전',sourceId:'',deadline:'2026-12-15',price:38000,cost:18000,stock:140,qty:140,fee:2706000,extra:300000,
  goal:'찻잔을 소개합니다.',plan:'작품 사진과 가격표를 준비합니다.',status:'active',docs:[{name:'상품 소개서',done:false}]};
const date='2026-12-14T15:00:00Z';
const row=(n,title,period)=>'<tr><td>1</td><td>시장</td><td><a href= "/sii/siia/selectSIIA200Detail.do?cpage=1&amp;pblancId=PBLN_00000000000000'+n+'">'+title+'</a></td><td>'+period+'</td><td>담당</td></tr>';
const html=row(1,'일반 모집','수시')+row(2,'찻잔 지원','2026-12-01 ~ 2026-12-15')+row(3,'강원 사업','2026-12-04 ~ 2026-12-16')+row(4,'이미 마감','2026-11-10 ~ 2026-12-14');
async function client(t,id=randomUUID()){
  const userData=mkdtempSync(join(tmpdir(),'solio-opportunity-'));
  t.after(()=>rmSync(userData,{recursive:true,force:true,maxRetries:2}));
  const auth={signedIn:true,account:{synk_user_id:id},sessionGeneration:1};
  const getAuthState=()=>auth,canon=createSolioCanon({userData,getAuthState});
  const dir=join(userData,'SolioCanon',C.memberSubjectHash(auth.account.synk_user_id));
  const server={ok:true,test:true,price:490000,phase:'paid',orderRef:'a'.repeat(64),days:[0,7,30].map(day=>({day,date:'2026-12-15',due:true,done:false}))};
  const f={userData,server,auth,canon,dir,opened:[],public:[],now:Date.parse(date)};
  const start=()=>createSolioStarter({getAuthState,userData,canon,now:()=>f.now,
    chooseFile:async()=>{await f.onChoose?.();return f.selected},chooseFolder:async()=>userData,
    getAccessToken:async()=>'test-token',openExternal:async url=>f.opened.push(url),
    reader:{read:async url=>{f.public.push(url);await f.onRead?.();return {status:'ok',finalUrl:url,text:f.html??html}}},
    fetcher:async(url,req)=>{
      assert(url.endsWith('/state'));
      assert.deepEqual(JSON.parse(req.body),{account:auth.account.synk_user_id});
      await f.onReply?.();return Response.json(server);
    }});
  let service=start();
  f.restart=()=>{service=start()};
  f.state=async()=>{
    const s=await canon.snapshot();
    return service.run({action:'state',stamp:s.sessionStamp,version:s.expectedVersion});
  };
  f.init=async()=>{
    const {sessionStamp}=await canon.snapshot();
    const r=await service.run({action:'setup',stamp:sessionStamp,version:0,profile});
    assert.equal(r.needsSetup,false,JSON.stringify(r));
  };
  f.request=async(cmd,extra={})=>{
    const s=await canon.snapshot();
    return service.run({action:'work',stamp:s.sessionStamp,version:s.expectedVersion,payload:JSON.stringify(cmd),...extra});
  };
  f.work=async(cmd={op:'list'})=>{
    const r=await f.request(cmd);
    assert.ok(r.ok&&r.phase==='paid'&&r.work,JSON.stringify(r));return r.work;
  };
  await f.init();
  return f;
}
test('140 sold at 38,000 break even at 151; price and unit loss assumptions are explicit',()=>{
  const r=M.estimate(form);
  assert.equal(r.net,-206000);
  for(const s of ['206,000원','151개','39,472원'])assert.ok(r.text.includes(s));
  assert.match(r.issues[0],/11개/);
  assert.equal(M.estimate({...form,cost:null}).net,undefined);
  assert.equal(M.estimate({...form,extra:0}).net,94000);
  assert.match(M.estimate({...form,cost:38000}).text,/회수할 수 없/);
  assert.match(M.estimate({...form,cost:39000,fee:0,extra:0}).text,/0개일 때만/);
  assert.match(M.estimate({...form,stock:0,qty:0}).issues.join(),/재고가 없/);
  const edge=M.estimate({...form,qty:1e6,stock:1e6,price:1e9,cost:0,fee:0,extra:0});
  assert.equal(edge.net,1e15);
});
test('strict form validation and calendar, no loose parsing of costs or deadline',()=>{
  assert(calendar('2028-02-29'));
  for(const patch of [{docs:[null]},{title:' '},{title:'다음\n줄'},{price:0},{qty:141},{extra:1.1},{deadline:'2027-02-29'},
    {fee:'300원'},{cost:-1},{price:1000000001},{sourceId:'https://example.com'},{status:'yes'},{answer:1}])
    assert.throws(()=>M.validateForm({...form,...patch}));
  assert.throws(()=>M.command('null'));
  assert.throws(()=>M.command('{"op":"list","owner":"another"}'));
  assert.throws(()=>M.command(JSON.stringify({op:'find',keywords:'x'.repeat(12001)})));
});
test('recent public listings, local match, deduplication, cache, Korea midnight and strict links',async t=>{
  const f=await client(t);
  const a=await f.work({op:'find',keywords:''});
  assert.equal(a.rows[0].title,'찻잔 지원');
  assert.equal(a.rows.length,3);
  assert.equal(a.rows.at(-1).deadline,'');
  assert.equal((await f.work({op:'find',keywords:'강원'})).rows[0].title,'강원 사업');
  assert.deepEqual(f.public,[1,2,3].map(n=>'https://www.bizinfo.go.kr/sii/siia/selectSIIA200View.do?cpage='+n+'&schEndAt=N'));
  f.now+=86400000;
  assert.equal((await f.work({op:'find',keywords:''})).rows.length,2);
  assert.equal(f.public.length,6);
  await f.work({op:'open',sourceId:a.rows[0].sourceId});
  assert.equal(f.opened[0],'https://www.bizinfo.go.kr/sii/siia/selectSIIA200Detail.do?pblancId=PBLN_000000000000002');
  assert.equal((await f.request({op:'open',sourceId:'../../file'})).code,'VALUE');
  assert.equal(f.opened.length,1);
  assert.equal(parseNotices(row(1,'모집','수시').replace('/sii/','https://example.test/sii/')).length,0);
});
test('source outage, redirects or invalid rows do not prevent direct input',async t=>{
  const f=await client(t);f.html='invalid';
  assert.equal((await f.request({op:'find',keywords:''})).code,'NETWORK');
  assert.match((await f.work({op:'preview',id:'',form})).draft,/도담잔/);
  const find=makeFeed({reader:{read:async()=>({status:'ok',finalUrl:'https://example.test',text:html})}});
  await assert.rejects(find(profile,''),{code:'NETWORK'});
  assert.equal((await f.work()).items.length,0);
});
test('preview, resume after restart, reuse, roll over to missed, suppress submitted or held and preserve original business',async t=>{
  const f=await client(t);
  const first=await f.work();
  assert.equal(first.price,38000);
  const prev=await f.work({op:'preview',id:'',form});
  assert.match(prev.draft,/작품 사진/);assert.match(prev.marketing,/15초/);
  assert.equal((await f.work()).items.length,0);
  const save={op:'save',id:'',rev:first.rev,form};
  const board=await f.work(save),id=board.items[0].id;
  assert.match(board.alerts[0],/오늘 마감.*미완료/);
  f.restart();
  assert.deepEqual((await f.work()).items[0].analysis,prev);
  assert.equal((await f.request(save)).code,'STALE');
  f.now+=86400000;
  assert.match((await f.work()).alerts[0],/마감일 지남/);
  const snap=await f.canon.snapshot();
  snap.canon.identity.brandName='새 상호';
  assert((await f.canon.save({canon:snap.canon,expectedVersion:snap.expectedVersion,sessionStamp:snap.sessionStamp})).ok);
  let rev=board.rev;
  for(const status of ['submitted','hold']){
    const b=await f.work({...save,id,form:{...form,status},rev});
    assert.equal(b.alerts.length,0);
    assert.match(b.items[0].analysis.draft,/도담잔/);
    rev=b.rev;
  }
  const next=await f.work({...save,form:{...form,title:'새 행사',deadline:''},rev});
  assert.equal(next.items.length,2);assert.equal(next.items[0].brand,'새 상호');
  assert.match(next.alerts[0],/기한 미입력/);
});
test('recover a confirmed previous revision only; preserve unreadable pairs',async t=>{
  const f=await client(t);
  const a=await f.work({op:'save',rev:(await f.work()).rev,form,id:''});
  await f.work({op:'save',rev:a.rev,form:{...form,title:'두 번째'},id:''});
  const slot=k=>join(f.dir,'opportunities-'+k+'.json');
  writeFileSync(slot('b'),'{');
  const b=await f.work();
  assert.equal(b.recovery,true);assert.equal(b.items[0].form.title,form.title);
  assert.equal((await f.request({op:'save',form,id:'',rev:b.rev})).code,'RECOVERY');
  assert.equal((await f.request({op:'restore',rev:a.rev})).code,'STALE');
  assert.equal(readFileSync(slot('b'),'utf8'),'{');
  assert.equal((await f.work({op:'restore',rev:b.rev})).recovery,false);
  renameSync(slot('a'),slot('a')+'.bak');
  assert.equal((await f.work()).recovery,true);
  writeFileSync(slot('b'),'null');
  assert.equal((await f.request({op:'list'})).code,'CORRUPT');
  assert.equal(readFileSync(slot('b'),'utf8'),'null');
});
test('no local work or public requests without current paid identity; changed account drops late responses',async t=>{
  const f=await client(t),s=await f.canon.snapshot();
  const b=await f.work();
  for(const phase of ['closed','hold','cancelled','offer','pending','failed']){
    f.server.phase=phase;
    assert.equal((await f.request({op:'find',keywords:''})).work,undefined);
    assert.equal((await f.request({op:'save',id:'',form,rev:b.rev})).work,undefined);
  }
  assert.equal(f.public.length,0);
  assert.equal(existsSync(join(f.dir,'opportunities-a.json')),false);
  f.server.phase='paid';
  assert.equal((await f.request({op:'list'},{version:0})).code,'VERSION_CONFLICT');
  f.onRead=()=>{f.auth.sessionGeneration++};
  assert.equal((await f.request({op:'find',keywords:''})).code,'ACCOUNT_CHANGED');
  assert.equal((await f.request({op:'list'},{stamp:s.sessionStamp})).code,'ACCOUNT_CHANGED');
  f.onReply=()=>{f.auth.sessionGeneration++};
  assert.equal((await f.request({op:'save',id:'',form,rev:b.rev})).code,'ACCOUNT_CHANGED');
});
test('different members on the same device get different boards',async t=>{
  const f=await client(t);
  await f.work({op:'save',form,id:'',rev:(await f.work()).rev});
  const initial=f.auth.account.synk_user_id;
  f.auth.account.synk_user_id=randomUUID();f.auth.sessionGeneration++;
  assert.equal((await f.request({op:'list'})).code,'NOT_READY');
  await f.init();assert.equal((await f.work()).items.length,0);
  f.auth.account.synk_user_id=initial;f.auth.sessionGeneration++;
  assert.equal((await f.work()).items.length,1);
});


test('a stalled listing does not block a payment refresh or expose stale canon after a change',async t=>{
  const f=await client(t);
  const waiting=Promise.withResolvers(),release=Promise.withResolvers();
  f.onRead=()=>{waiting.resolve();return release.promise};
  const find=f.request({op:'find',keywords:'개인 자료'});
  await waiting.promise;
  try{
    assert.deepEqual((await f.work()).items,[]);
    assert.equal((await f.request({op:'find',keywords:''})).code,'BUSY');
    const snap=await f.canon.snapshot();
    const result=await f.request(null,{action:'state',payload:undefined});
    assert.equal(result.code,'VALUE'); // additional field never accepted on state
    assert.equal((await f.state()).phase,'paid');
    snap.canon.identity.brandName='새 상호';
    assert((await f.canon.save({canon:snap.canon,expectedVersion:snap.expectedVersion,sessionStamp:snap.sessionStamp})).ok);
  }finally{release.resolve()}
  assert.equal((await find).code,'VERSION_CONFLICT');
});


test('capacity, selected removal, stale confirmation, one-generation backup and empty board',async t=>{
  const f=await client(t);
  let b=await f.work();
  for(let i=0;i<30;i++){
    b=await f.work({op:'save',form:{...form,title:'공예전 '+i},id:'',rev:b.rev});
  }
  assert.equal((await f.request({op:'save',form,id:'',rev:b.rev})).code,'FULL');
  const remove={op:'remove',id:b.items[0].id,rev:b.rev};
  assert.equal((await f.request({...remove,id:''})).code,'VALUE');
  b=await f.work(remove);
  assert.equal(b.items.length,29);
  assert.equal((await f.request(remove)).code,'STALE');
  assert.equal((await f.request({...remove,rev:b.rev})).code,'STALE');
  b=await f.work({op:'save',form,id:'',rev:b.rev});
  assert.equal(b.items.length,30);
  for(const k of ['a','b'])assert(!readFileSync(join(f.dir,'opportunities-'+k+'.json'),'utf8').includes(remove.id));
  const other=await client(t);
  const one=await other.work({op:'save',form,id:'',rev:(await other.work()).rev});
  const empty=await other.work({op:'remove',rev:one.rev,id:one.items[0].id});
  assert.deepEqual(empty.items,[]);
  other.restart();
  assert.deepEqual((await other.work()).items,[]);
});
test('an invisible soft hyphen in a public title cannot prevent saving it',()=>{
  const r=parseNotices(row(7,'공\u00ad예 지원','수시'))[0];
  assert.equal(M.validateForm({...form,title:r.title}).title,'공예 지원');
});


test('public title entities are decoded once and format characters never enter the form',()=>{
  const title='&#039;26년 &#xC18C;상공인 &#40;2차&#41; 모집&#xAD;&amp;lt;';
  assert.equal(parseNotices(row(7,title,'수시'))[0].title,"'26년 소상공인 (2차) 모집&lt;");
});

test('encrypted file portability needs the same account, a fresh empty board, preview and confirmation',async t=>{
  const a=await client(t),owner=a.auth.account.synk_user_id;
  const passphrase='비밀문구 12자 이상입니다';
  const args={op:'backup',passphrase,repeat:passphrase};
  const start=await a.work();
  assert.equal((await a.request({...args,rev:start.rev})).code,'EMPTY');
  const saved=await a.work({op:'save',id:'',rev:start.rev,form});
  assert.equal((await a.request({...args,repeat:'other',rev:saved.rev})).code,'VALUE');
  const out=await a.work({...args,rev:saved.rev});
  assert.equal(out.count,1);assert.match(out.filename,/^Solio-[0-9a-f]{20}\.solio$/);
  const file=join(a.userData,out.filename);
  const data=readFileSync(file);
  for(const raw of [owner,passphrase,profile.brand,form.title,'test-token'])assert(!data.includes(raw));
  const second=await a.work({...args,rev:saved.rev});
  assert.notEqual(second.filename,out.filename);
  assert(!data.equals(readFileSync(join(a.userData,second.filename))));
  const b=await client(t,owner),other=await client(t);
  const rev=(await b.work()).rev,inspect={op:'inspect',rev,passphrase};
  assert.equal((await b.request(inspect)).code,'ABORTED');
  b.selected=other.selected=a.selected=file;
  assert.equal((await other.request(inspect)).code,'FILE');
  assert.equal((await b.request({...inspect,passphrase:passphrase+'!'})).code,'FILE');
  assert.equal((await a.request({...inspect,rev:saved.rev})).code,'FULL');
  const tamper=Buffer.from(data);tamper[tamper.length-1]^=1;
  b.selected=join(b.userData,'test.solio');writeFileSync(b.selected,tamper);
  assert.equal((await b.request(inspect)).code,'FILE');
  writeFileSync(b.selected,Buffer.alloc(2600000));
  assert.equal((await b.request(inspect)).code,'FILE');
  b.selected=file;
  const first=await b.work(inspect);
  assert.equal(first.brand,profile.brand);assert.equal(first.count,1);
  assert.equal((await b.work()).items.length,0);
  const apply={op:'import',rev,token:first.token};
  b.now+=120001;
  assert.equal((await b.request(apply)).code,'STALE');
  const secondCheck=await b.work(inspect);
  b.auth.sessionGeneration++;
  assert.equal((await b.request({...apply,token:secondCheck.token})).code,'STALE');
  const preview=await b.work(inspect);
  const result=await b.work({...apply,token:preview.token});
  assert.deepEqual(result.items,saved.items);
  assert.equal((await b.request({...apply,token:preview.token})).code,'STALE');
  b.restart();assert.deepEqual((await b.work()).items,saved.items);
  assert.equal((await b.request({...inspect,rev:result.rev})).code,'FULL');
  assert.deepEqual((await a.work()).items,saved.items);
});
test('business transfer actions cannot bypass validation or retain paid status through a picker',async t=>{
  const c=await client(t),rev=(await c.work()).rev;
  const cmd={op:'inspect',passphrase:'valid-length-passphrase',rev};
  for(const patch of [{path:'test.solio'},{passphrase:'short'},{passphrase:'x'.repeat(129)},{passphrase:' 1234567891234'}])
    assert.equal((await c.request({...cmd,...patch})).code,'VALUE');
  c.selected=join(c.userData,'does-not-exist.solio');
  c.onChoose=()=>{c.server.phase='cancelled'};
  assert.equal((await c.request(cmd)).code,'NOT_READY');
  c.server.phase='paid';
  c.onChoose=()=>{c.server.orderRef='b'.repeat(64)};
  assert.equal((await c.request(cmd)).code,'NOT_READY');
  c.onChoose=()=>{c.auth.sessionGeneration++};
  assert.equal((await c.request(cmd)).code,'ACCOUNT_CHANGED');
});
