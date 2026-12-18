import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createCakeInbox} from './solio-cake-inbox.mjs';

const publicPath='/api/public/solio/cake-inbox',nativePath='/api/native/solio/cake-inbox',origin='https://workspace.synk.im';
const start=Date.parse('2026-12-15T10:00:00+09:00');
const sample=link=>({action:'submit',link,requestId:randomUUID(),date:'2026-12-16',time:'12:30',flavor:'피스타치오 케이크',size:'1호',amount:1,lettering:'no',consent:true});
function fixture(t){
  const a=randomUUID(),b=randomUUID(),rows=new Map(),writes=[];
  let clock=start;
  const ops={origin,now:()=>clock,store:{
    get:(k,id)=>structuredClone(rows.get(id)),all:()=>[...rows.values()].map(x=>structuredClone(x)),
    put(k,id,v){writes.push(k);rows.set(id,structuredClone(v));},remove(k,id){writes.push(k);rows.delete(id);}
  },identity:req=>req.identity,clientAddress:req=>req.headers.address||'test',body:req=>req.data};
  let api=createCakeInbox(ops);
  async function call(path,data,identity,headers={}){
    const req={method:'POST',headers:{'content-type':'application/json',origin,'x-solio-account':identity,...headers},identity,data};
    let out;
    const res={writeHead(status){this.status=status;},end(bytes){out={...JSON.parse(bytes),status:this.status};}};
    assert.equal(await api.handle(req,res,new URL(path,origin)),true);
    return out;
  }
  const user=(data={action:'read'},id=a,extra)=>call(nativePath,data,id,extra);
  return {web:()=>api,user,post:(v,h)=>call(publicPath,v,null,h),a,b,rows,writes,tick:n=>{clock+=n;},restart(){api=createCakeInbox(ops);},
    open:(id=a)=>user({action:'open',revision:'new'},id)};
}
// 무작위 링크에는 우연히 paid 같은 글자가 섞일 수 있다. 링크는 발급값과
// 형식을 따로 검증하고 다른 모든 필드와 중첩된 값에는 기존 검사를 적용한다.
function assertInquiryOnly(rows,issued){
  assert.equal(rows.size,1);
  const [{link,...data}]=rows.values();
  assert.match(link,/^[A-Za-z0-9_-]{32}$/);
  assert.equal(link,issued);
  assert.doesNotMatch(JSON.stringify(data),/payment|paid|acorn|balance|금액|입금/);
}
test('문의 링크에 우연히 paid가 섞여도 중첩된 결제 필드와 값은 구별한다',()=>{
  const link='abcpaid'+'Z'.repeat(25);
  const check=(item,issued=link)=>assertInquiryOnly(new Map([['a',{link,rows:[item]}]]),issued);
  check({fields:null});
  assert.throws(()=>check({paid:false}),assert.AssertionError);
  assert.throws(()=>check({fields:{note:'입금'}}),assert.AssertionError);
  assert.throws(()=>check({link:'payment'}),assert.AssertionError);
  assert.throws(()=>check({},'Z'.repeat(32)),assert.AssertionError);
});
test('문의, 재시작, 응답 재시도와 조회에서 결제 상태 변경도 없고 다른 회원에게 노출되지 않는다',async t=>{
  const f=fixture(t);
  assert.equal((await f.user(undefined,'')).status,401);
  assert.equal((await f.user(undefined,f.a,{'x-solio-account':f.b})).status,403);
  const {link,revision}=await f.open(),request=sample(link);
  const reply=await f.post(request);assert.match(reply.receipt,/^[A-F0-9]{16}$/);
  assert.deepEqual(Object.keys(reply).sort(),['expiresAt','ok','receipt','status']);
  assert.deepEqual((await f.user(undefined,f.b)).entries,[]);
  assert.equal((await f.user({action:'read',owner:f.a},f.b)).status,400);
  assert.equal((await f.user({action:'close',revision})).status,409);
  f.restart();f.tick(2*86400000);
  assert.deepEqual(await f.post(request),reply);
  const list=await f.user();assert.equal(list.entries.length,1);
  assert.equal((await f.user({action:'finish',revision:list.revision,receipt:reply.receipt},f.b)).status,409);
  const done=await f.user({action:'finish',revision:list.revision,receipt:reply.receipt});
  assert.deepEqual(done.entries,[]);
  assert.equal(f.rows.get(f.a).rows[0].fields,null);
  assert.deepEqual(await f.post(request),reply);
  assert.equal((await f.post({...request,amount:3})).status,409);
  assert.deepEqual([...new Set(f.writes)],['solioCakeLinksV1']);
  assertInquiryOnly(f.rows,link);
});
test('날짜, 동의, 출처와 필드 검사 후 저장하고 다른 본문을 같은 키로 제출하면 거절한다',async t=>{
  const f=fixture(t),{link}=await f.open(),request=sample(link);
  for(const change of [{consent:false},{consent:'true'},{email:'x'},{amount:11},{amount:'1'},{time:'25:00'},{date:'2026-02-30'},
    {date:'2026-12-15',time:'09:59'},{date:'2026-12-29'},{flavor:'연락처'},{size:[]},{lettering:'사진'}])
    assert.equal((await f.post({...request,...change})).status,400,JSON.stringify(change));
  assert.equal((await f.post(request,{origin:'https://example.net'})).status,403);
  assert.equal((await f.post(request,{'sec-fetch-site':'cross-site'})).status,403);
  assert.deepEqual((await f.user()).entries,[]);
  const q={...request,time:'',date:'2026-12-15'};
  const [first,second]=await Promise.all([f.post(q),f.post(q)]);
  assert.ok(first.ok);assert.deepEqual(first,second);
  assert.equal((await f.post(request)).status,409);
  assert.equal((await f.user()).entries.length,1);
});
test('폐쇄와 재발급, 7일 접수 기한과 14일 보관은 서로 독립이다',async t=>{
  const f=fixture(t),{link}=await f.open(),request=sample(link);
  const accepted=await f.post(request);assert.equal(accepted.ok,true);
  assert.equal(accepted.expiresAt,start+14*86400000);
  const stopped=await f.user({action:'close',revision:(await f.user()).revision});
  assert.equal(stopped.entries.length,1);
  assert.deepEqual(await f.post(request),accepted);
  const opened=await f.user({action:'open',revision:stopped.revision});
  assert.notEqual(opened.link,link);
  f.restart();assert.deepEqual(await f.post(request),accepted);
  assert.equal((await f.post({...request,amount:2})).status,409);
  assert.equal((await f.post(sample(link))).status,410);
  f.tick(7*86400000);
  assert.equal((await f.post({action:'check',link:opened.link})).active,false);
  assert.equal((await f.user()).entries.length,1);
  f.tick(7*86400000);
  f.web().maintain();
  assert.equal(f.rows.get(f.a).rows.length,0);
  const after=await f.user();
  assert.deepEqual(after.entries,[]);assert.equal(after.expired,1);
  assert.equal((await f.post(request)).status,410);
});
test('가게별 수신 한도는 다른 가게의 용량을 쓰지 않으며 처리 완료 후 다시 받을 수 있다',async t=>{
  const f=fixture(t),{link}=await f.open(),other=await f.open(f.b);
  for(let i=0;i<50;i++){if(i%10===0)f.tick(61000);assert.equal((await f.post(sample(link))).ok,true);}
  assert.equal((await f.post(sample(link))).code,'FULL');
  assert.equal((await f.post(sample(other.link))).ok,true);
  const current=await f.user();assert.equal(current.entries.length,50);
  assert.ok((await f.user({action:'finish',revision:current.revision,receipt:current.entries[0].receipt})).ok);
  assert.equal((await f.post(sample(link))).ok,true);
  assert.equal((await f.post(sample(link))).code,'RATE');
});

test('정적 페이지는 공유 서비스의 추적 값이 붙어도 열리고 API는 쿼리를 허용하지 않는다',async t=>{
  const f=fixture(t);
  for(const suffix of ['?fbclid=abc','cake.js','cake.css']){
    for(const method of ['HEAD','GET']){
      const result={writeHead(status,headers){this.status=status;this.headers=headers;},end(data){this.data=data;}};
      assert.equal(await f.web().handle({method},result,new URL('/solio-cake/'+suffix,origin)),true);
      assert.equal(result.status,200);
      assert.match(result.headers['Content-Security-Policy'],/script-src 'self'/);
      assert.equal(result.headers['Referrer-Policy'],'no-referrer');
      if(method==='HEAD')assert.equal(result.data,undefined);
      else assert.ok(result.data.length>400);
    }
  }
  const result={writeHead(status){this.status=status;},end(){}};
  await f.web().handle({method:'POST'},result,new URL(publicPath+'?link=abc',origin));
  assert.equal(result.status,400);
});
test('한 주소의 제한 초과는 다른 고객과 점주의 접수 중단을 막지 않는다',async t=>{
  const f=fixture(t),{link}=await f.open();
  for(let i=0;i<1210;i++)assert.equal((await f.post({action:'check',link})).status,i<60?200:429);
  assert.equal((await f.post(sample(link),{address:'other'})).ok,true);
  assert.ok((await f.user({action:'close',revision:(await f.user()).revision})).ok);
});

test('회사 서버에서 회원 연결, 공개 제출, 실제 저장소 재시작과 소유자 재확인',async t=>{
  const [{createCompanyApp},{NATIVE_ENTRY_IDENTITY:appId},{mkdtemp,rm},{tmpdir},{join,dirname}]=await Promise.all([
    import('./server.mjs'),import('./entry-destinations.mjs'),import('node:fs/promises'),import('node:os'),import('node:path')]);
  const dataDir=await mkdtemp(join(tmpdir(),'solio-inbox-test-')), owner=randomUUID(),session=randomUUID();
  const {issuer,clientId}=appId;
  const jwt='synthetic.'+Buffer.from(JSON.stringify({iss:issuer+'/auth/v1',client_id:clientId,sub:randomUUID(),
    session_id:session,iat:start/1000-1,exp:start/1000+3600})).toString('base64url')+'.fixture';
  const conf={issuer,accountApiUrl:issuer+'/functions/v1/synk-account',publishableKey:'sb_publishable_synthetic_fixture',
    clientId:'customer-browser-fixture',redirectUri:origin+'/api/customer/synk-id/callback'};
  const verify=async(url,init)=>{
    assert.equal(String(url),conf.accountApiUrl);
    assert.equal(init.headers.Authorization,'Bearer '+jwt);
    return Response.json({ok:true,account:{synk_user_id:owner,status:'active'},sessions:[{id:session,current:true,revoked:false,product:'platform'}]});
  };
  let app,base;
  t.after(async()=>{if(app)await app.stop();assert.equal(dirname(dataDir),tmpdir());await rm(dataDir,{recursive:true,force:true});});
  async function boot(){
    app=createCompanyApp({dataDir,messengerDataDir:join(dataDir,'messenger'),port:0,host:'127.0.0.1',origin,allowTestHost:true,
      platformUrl:origin+'/platform/',schedule:false,workNotificationsEnabled:false,deviceNotificationsEnabled:false,
      synkIdentityConfig:null,teachingConfig:null,synkCustomerIdentityConfig:conf,synkCustomerIdentityFetch:verify,
      synkEntryIdentityFetch:verify,synkCustomerIdentityNow:()=>start,messengerIdentityLinks:[],
      messengerDriveStorage:{active:async()=>null,status:async()=>({provider:'local'})}});
    base='http://127.0.0.1:'+(await app.start()).port;
  }
  await boot();
  const request=async(path,input,account=owner)=>{
    const headers={origin,'Content-Type':'application/json'};
    if(path===nativePath)Object.assign(headers,{Authorization:'Bearer '+jwt,'X-Solio-Account':account});
    const res=await fetch(base+path,{method:'POST',headers,body:JSON.stringify(input),redirect:'error'});
    return {status:res.status,...await res.json()};
  };
  assert.equal((await fetch(base+'/solio-cake/?fbclid=test')).status,200);
  assert.equal((await request(nativePath,{action:'read'},randomUUID())).status,403);
  assert.equal((await request(publicPath,{action:'check',link:'x'.repeat(2100)})).status,413);
  assert.equal((await fetch(base+'/solio-cake/',{method:'POST'})).status,405);
  const opened=await request(nativePath,{action:'open',revision:'new'});
  assert.equal(opened.status,200,JSON.stringify(opened));
  const {link}=opened;
  const query=await request(publicPath,{action:'check',link});
  assert.ok(query.active);
  const renewed=await request(nativePath,{action:'renew',revision:opened.revision});
  assert.equal(renewed.link,link);assert.notEqual(renewed.revision,opened.revision);
  const submitted=await request(publicPath,{...sample(link),date:query.last});
  assert.equal(submitted.status,200,JSON.stringify(submitted));
  await app.stop();app=null;await boot();
  const read=await request(nativePath,{action:'read'});
  assert.equal(read.entries.length,1);assert.equal(read.entries[0].receipt,submitted.receipt);
});
