import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {credentials,report,run,message,slot,deliver} from '../tools/solio-scheduled-mail.mjs';
const hash=x=>createHash('sha256').update(x).digest('hex');
const email='user@example.test',account={clientId:'app',email,refreshToken:'dummy'};
const env={TELEGRAM_BOT_TOKEN:'123:dummy',TELEGRAM_ALLOWED_USERS:'1234'};
const consent={mail:hash(email),chat:hash('1234'),bot:hash('123')};
const cfg=credentials(account,env,consent);
const at=Date.parse('2026-12-15T08:00:00Z');
function provider({profile=email,scope='https://www.googleapis.com/auth/gmail.readonly',broken=false}={}){
  const seen=[];
  const row=(id,sent,thread='aa11')=>({id,threadId:thread,internalDate:String(at-(sent?500:3000)),labelIds:[sent?'SENT':'INBOX']});
  const a=row('a123',false),b=row('b123',true),c=row('c123',false,'cc33');
  const fetch=async(url,opt)=>{
    seen.push(url.pathname);assert.equal(opt.redirect,'error');
    const resp=Response.json;
    if(broken==='page'&&url.pathname.endsWith('/messages'))return resp({messages:[{id:'!!'}]});
    if(broken==='thread'&&url.pathname.includes('/threads/'))return resp({bad:true});
    if(url.pathname.endsWith('/token'))return resp({scope,access_token:'fake'});
    assert.equal(opt.method,'GET');
    if(url.pathname.endsWith('/profile'))return resp({emailAddress:profile});
    if(url.pathname.endsWith('/messages'))return resp({messages:url.searchParams.get('q').includes('in:sent')?[b]:[a,c]});
    if(url.pathname.includes('/threads/')){
      const id=url.pathname.split('/').at(-1);
      return resp({id,messages:id==='aa11'?[a,b]:[c]});
    }
    const m=[a,b,c].find(x=>url.pathname.endsWith('/'+x.id));
    assert.ok(m);
    const subject=m===c?'[SOLIO TEST ZZ591] Mail':'Question';
    const text=m===b?'Best regards,\nJane Smith':'Urgent. Please reply with a quote. private-data';
    const headers=[{name:'Subject',value:subject},{name:'From',value:'buyer@example.test'}];
    if(broken===true&&url.searchParams.get('format')==='full')return resp({});
    return resp({...m,snippet:'Hello',payload:{headers,mimeType:'text/plain',body:{data:Buffer.from(text).toString('base64url'),size:Buffer.byteLength(text)}}});
  };
  return {seen,fetch};
}
test('Gmail 본문, 보낸 서명, 시험 분리 후 건수만 전송',async()=>{
  const totals=await report(cfg,at,provider());
  assert.equal(totals.reply,1);assert.equal(totals.read,3);assert.equal(totals.threads,1);
  assert.equal(totals.urgent,1);
  assert.doesNotMatch(message(slot(at),totals),/Jane|private|example|Hello/);
  assert.throws(()=>message(slot(at),{...totals,reply:'private'}));
  for(const broken of [true,'thread','page'])await assert.rejects(report(cfg,at,provider({broken})));
  for(const [id,type] of [[1234,'group'],[1235,'private']]){
    await assert.rejects(deliver(cfg,'counts',async()=>Response.json({ok:true,result:{chat:{id,type}}})));
  }
});
test('개인 수신처와 읽기 전용 계정 대조',async()=>{
  for(const key of ['chat','mail','bot'])assert.throws(()=>credentials(account,env,{...consent,[key]:'bad'}));
  for(const opts of [{profile:'other@example.test'},{scope:'openid'},{scope:'https://www.googleapis.com/auth/gmail.readonly email https://mail.google.com/'}]){
    const p=provider(opts);await assert.rejects(report(cfg,at,p));assert.ok(!p.seen.some(x=>x.endsWith('messages')));
  }
});
test('한국 시각, 상태 보존, 재시작, 확인 전용과 차단, 전송 불명 자동 재시도 방지',async()=>{
  assert.equal(slot(at-8*3600000),'2026-12-15 09');
  assert.equal(slot(at-8*3600000-1),'');
  let saved,count=0;
  const data=await report(cfg,at,provider());
  const opts={cfg,now:()=>at,off:()=>false,read:()=>saved,write:v=>saved=v,collect:async()=>data,
    fetch:async(_url,init)=>{count++;assert.equal(init.body.get('chat_id'),'1234');return Response.json({ok:true,result:{chat:{id:1234,type:'private'}}});}};
  assert.equal(await run({...opts,off:()=>true}),'OFF');
  assert.equal(await run({...opts,check:true}),data);assert.equal(saved,undefined);
  assert.equal(await run({...opts,fetch:async()=>Response.json({ok:false},{status:429})}),'RETRY');
  assert.equal(await run(opts),'SENT');assert.equal(await run(opts),'DONE');assert.equal(count,1);
  assert.deepEqual(saved,{key:'2026-12-15 17',state:'sent'});
  saved=null;
  await assert.rejects(run({...opts,fetch:async()=>{throw Error('timeout');}}));
  assert.equal(await run(opts),'UNKNOWN');assert.equal(count,1);
});
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {watch,expected,permitted} from '../tools/solio-mail-watch.mjs';
import {accept,lookup,put} from '../tools/solio-mail-state.mjs';
import outbox from '../desktop/src/office-mail-outbox.cjs';
import insights from '../desktop/src/office-mail-insights.cjs';
const tmp=t=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mail-state-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;};
test('PC 완료된 원문만 적용하고 같은 문의 재열기, 초기화, 만료, 다른 수신자와 역순을 구별한다',async t=>{
  const dir=tmp(t),secret=hash('synthetic enrollment'),mail=hash(email);
  put(path.join(dir,'device.json'),{secret,mail});
  const source={provider:'gmail',sourceId:'a123'};
  const priority={key:insights.sender({provider:'gmail',folder:'inbox',from:'buyer@example.test'}),level:'high'};
  const s={on:true,work:[{source,kind:'답장 필요',done:true,date:new Date(at-3000).toISOString()}],priorities:[priority]};
  const first=outbox.packet(secret,mail,s,at);
  const paired={...cfg,readSnapshot:id=>lookup(dir,id,at)};
  assert.equal(accept(dir,first,at),'UPDATED');
  assert.equal(accept(dir,first,at),'KNOWN');
  assert.deepEqual(lookup(dir,hash('other'),at),null);
  assert.equal(lookup(dir,mail,at+7*86400000),null);
  assert.throws(()=>accept(dir,{...first,enabled:false},at));
  assert.throws(()=>accept(dir,{...first,leak:'bad'},at));
  const totals=await report(paired,at,provider());
  assert.deepEqual(totals.week,{inquiries:1,replies:0,quotes:0,overdue:0,chase:0});
  assert.equal(totals.reply,0);assert.equal(totals.important,1);
  assert.doesNotMatch(message(slot(at),totals),/example|a123|buyer|private-data/);
  s.work[0].done=false;s.priorities=[];
  const second=outbox.packet(secret,mail,s,at-1,first);
  accept(dir,second,at);
  assert.throws(()=>accept(dir,first,at));
  const reopened=await report(paired,at,provider());
  assert.deepEqual(reopened.week,{inquiries:1,replies:1,quotes:1,overdue:0,chase:0});
  assert.equal(reopened.reply,1);assert.equal(reopened.important,0);
  accept(dir,outbox.packet(secret,mail,null,at,second),at);
  assert.equal(lookup(dir,mail,at),null);
  assert.match(message(slot(at),await report(paired,at,provider())),/미반영/);
});
test('월요일 오전 한 번만 건수 결산, 시각이 지연돼도 최초 정각으로 조회한다',async()=>{
  const data=await report(cfg,at,provider());
  const mon=Date.parse('2026-12-21T00:00:00Z');
  assert.match(message(slot(mon),data),/주간 결산/);
  assert.doesNotMatch(message(slot(mon+8*3600000),data),/주간 결산/);
  assert.doesNotMatch(message(slot(at),data),/주간 결산/);
  assert.throws(()=>message(slot(mon),{...data,week:{...data.week,quotes:'sensitive'}}));
  let cutoff;
  await run({cfg,read:()=>null,write:()=>{},off:()=>false,now:()=>mon+50*60000,
    collect:async(c,ms)=>{cutoff=ms;return data;},fetch:async()=>Response.json({ok:true,result:{chat:{id:1234,type:'private'}}})});
  assert.equal(cutoff,mon);
});
test('누락, 접수 불명, 정지, 재시도와 자정 경계. 알림 중복 없음',async t=>{
  const dir=tmp(t),key=slot(at),sent=[];
  const check=(m,options={})=>watch({dir,at:at+m*60000,now:()=>at+m*60000,off:()=>false,
    send:async text=>{sent.push(text);return true;},...options});
  assert.equal(expected(at+8*3600000).key,key);
  assert.equal(await check(15),'RETRY_PENDING');
  assert.equal(await check(58,{off:()=>true}),'OFF');
  assert.equal(await check(58,{send:async()=>false}),'RETRY');
  assert.equal(await check(118),'WARNED');
  assert.equal(await check(178),'KNOWN');
  assert.equal(sent.length,1);
  put(path.join(dir,'slot.json'),{key,state:'sent'});
  assert.equal(await check(58),'OK');
  put(path.join(dir,'slot.json'),{key:slot(at+16*3600000),state:'sending'});
  assert.equal(await check(16*60+15),'WARNED');
  assert.match(sent[1],/접수 여부/);
  assert.equal(await check(16*60+58),'KNOWN');
  assert.equal(await check(58),'CLOCK');
  assert.equal(sent.length,2);
});
test('계획 정지 뒤에는 경보를 억제하고 접속 전 실패에만 다음 경고를 재시도한다',async t=>{
  const dir=tmp(t);
  const run=(m,send)=>watch({dir,at:at+m*60000,now:()=>at+m*60000,off:()=>false,send});
  assert.equal(permitted(dir,at+50*60000,true,'run'),false);
  assert.equal(permitted(dir,at+178*60000,false,'watch'),true);
  assert.equal(await run(178,async()=>assert.fail()),'PAUSED');
  const fail=code=>text=>deliver(cfg,text,async()=>{throw Error('transport',{cause:{code}});});
  assert.equal(await run(16*60+58,fail('EAI_AGAIN')),'RETRY');
  assert.equal(await run(16*60+118,async()=>true),'WARNED');
  await assert.rejects(run(24*60+58,fail('ECONNRESET')));
  assert.equal(await run(24*60+59,async()=>assert.fail()),'PENDING');
  assert.equal(await run(24*60+118,async text=>{assert.match(text,/다시 확인/);return true;}),'WARNED');
  assert.equal(await run(24*60+178,async()=>assert.fail()),'KNOWN');
});
test('텔레그램 502 응답 유실은 다음 시간 다시 점검하고 확인 알림도 유실되면 한 번으로 끝낸다',async t=>{
  const dir=tmp(t);
  let calls=0;
  const run=m=>watch({dir,at:at+m*60000,now:()=>at+m*60000,off:()=>false,
    send:text=>deliver(cfg,text,async()=>{calls++;return new Response('<html>',{status:502});})});
  await assert.rejects(run(58));
  await assert.rejects(run(118));
  assert.equal(await run(178),'KNOWN');
  assert.equal(calls,2);
});
test('여러 주소에 접속 전 실패한 경우와 응답 대기 중 끊긴 경우를 구분한다',async t=>{
  const dir=tmp(t);
  const connect=Object.assign(Error('socket'),{code:'ETIMEDOUT',syscall:'connect'});
  const read=Object.assign(Error('wait'),{code:'ETIMEDOUT',syscall:'read'});
  const check=(m,last)=>watch({dir,at:at+m*60000,now:()=>at+m*60000,off:()=>false,
    send:text=>deliver(cfg,text,async()=>{throw Error('fetch',{cause:new AggregateError([connect,last])});})});
  assert.equal(await check(58,connect),'RETRY');
  assert.equal(await check(118,connect),'RETRY');
  await assert.rejects(check(178,read));
  assert.equal(await check(179,connect),'PENDING');
});
test('감시 또는 점검 정지는 실제 보고의 실패와 미확인 수신을 덮지 않는다',async t=>{
  for(const mode of ['watch','check','run']){
    const dir=tmp(t),key=slot(at);
    const check=(m,send=async()=>true)=>watch({dir,at:at+m*60000,now:()=>at+m*60000,off:()=>false,send});
    assert.equal(permitted(dir,at+50*60000,true,mode),false);
    assert.equal(permitted(dir,at+118*60000,true,mode),false);
    if(mode==='run')put(path.join(dir,'slot.json'),{key,state:'sending'});
    assert.equal(await check(178),'WARNED');
  }
  const dir=tmp(t);
  assert.equal(permitted(dir,at,false,'run'),true);
  assert.equal(permitted(dir,at+50*60000,true,'run'),false);
  const check=(m,send)=>watch({dir,at:at+m*60000,now:()=>at+m*60000,off:()=>false,send});
  await assert.rejects(check(59,async()=>{throw Error('unknown');}));
  assert.equal(permitted(dir,at+61*60000,true,'watch'),false);
  assert.equal(await check(118,async()=>true),'WARNED');
  assert.equal(await check(178,async()=>assert.fail()),'KNOWN');
});
test('긴급 신착은 시험 대화와 서명을 제외하고 원문별 키와 수신시각만 넘긴다',async()=>{
  const snap={ref:key=>hash('urgent '+key),completed:()=>false};
  const opts={...cfg,readSnapshot:()=>snap};
  const fast=(since,broken)=>report(opts,at,{...provider({broken}),since});
  const rows=await fast(at-600000);
  assert.equal(rows.length,1);
  assert.deepEqual(Object.keys(rows[0]).sort(),['at','key']);
  assert.match(rows[0].key,/^[a-f0-9]{64}$/);
  assert.equal(rows[0].at,at-3000);
  assert.deepEqual(await fast(at-2000),[]);
  await assert.rejects(fast(at-600000,'page'));
  await assert.rejects(fast(at-600000,'thread'));
  snap.completed=()=>true;
  assert.deepEqual(await fast(at-600000),[]);
});
test('개인 서버 특수 상태에는 메시지와 원문이 섞이지 않는다',async()=>{
  const data=await report(cfg,at,provider());
  const text=message(slot(at),{...data,alertUnknown:true,attachments:{total:2,read:1,review:1},
    changes:{since:at-86400000,added:1,reopened:1,completed:1,reclassified:0,open:4,carried:2,carriedReply:1,carriedDirect:1,overdue:0,due:1}});
  assert.match(text,/이월 2건/);assert.match(text,/긴급 알림 접수/);assert.match(text,/완료 1건/);
  assert.match(text,/첨부 2건/);assert.doesNotMatch(text,/Jane|private|example|Hello/);
});
test('긴급 원문의 분류 교정과 완료 여부를 반영하고 PC 없이도 독립 확인한다',async()=>{
  const opts={...provider(),since:at-600000};
  const fast=readSnapshot=>report({...cfg,readSnapshot},at,opts);
  const fallback=()=>{throw Error('no pairing');};
  const regular=await report({...cfg,readSnapshot:fallback},at,provider());
  assert.equal(regular.synced,0);
  assert.equal(regular.read,3);
  const disabled=await report({...cfg,readSnapshot:()=>({registered:false,task:()=>assert.fail(),completed:()=>false})},at,provider());
  assert.equal(disabled.history,undefined);
  assert.equal(disabled.clearHistory,true);
  const unpaired=await fast(fallback);
  assert.equal(unpaired.length,1);
  assert.deepEqual(await fast(()=>({completed:()=>false})),unpaired);
  assert.deepEqual(await fast(()=>({correction:()=>2,completed:t=>t.kind==='직접 처리'})),[]);
  assert.deepEqual(await fast(()=>({correction:()=>3,completed:()=>false})),[]);
});
