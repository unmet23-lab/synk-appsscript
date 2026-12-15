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
