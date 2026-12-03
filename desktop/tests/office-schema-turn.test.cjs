'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {PassThrough,Writable}=require('node:stream');
const {randomUUID}=require('node:crypto');
const st=require('../src/office-schema-turn.cjs');

const codes={ai:'FEATURE_AI',timeout:'FEATURE_TIMEOUT'};
const schema={type:'object',properties:{notes:{type:'array'}},required:['notes'],additionalProperties:false};
const INIT={type:'system',subtype:'init',apiKeySource:'none',tools:['StructuredOutput'],mcp_servers:[]};

function fakeClaude(lines,{closeAfter=true}={}){
  const calls=[];
  const spawn=(file,args,opts)=>{
    const child=new EventEmitter();
    child.stdout=new PassThrough();child.stderr=new PassThrough();
    let input='';
    child.stdin=new Writable({write(c,e,cb){input+=c;cb();},final(cb){calls.at(-1).stdin=input;cb();
      setImmediate(()=>{for(const l of lines)child.stdout.write(JSON.stringify(l)+'\n');if(closeAfter)setImmediate(()=>{child.stdout.end();child.emit('close',0);});});}});
    child.pid=4242;child.exitCode=null;child.killed=false;child.kill=()=>{child.killed=true;child.exitCode=1;setImmediate(()=>child.emit('close',1));};
    calls.push({file,args,opts,child});
    return child;
  };
  return {spawn,calls};
}
const run=(spawn,extra={})=>st.claudeSchemaTurn({file:'claude.exe',env:{},spawn,cwd:'C:/x',prompt:'문서 글',schema,codes,platform:'linux',...extra});

test('Claude: StructuredOutput 하나만 있는 init이면 structured_output을 돌려주고, 글은 표준 입력으로 간다', async () => {
  const f=fakeClaude([INIT,{type:'assistant'},{type:'result',subtype:'success',is_error:false,structured_output:{notes:[]}}]);
  assert.deepEqual(await run(f.spawn),{notes:[]});
  const c=f.calls[0];
  assert.equal(c.stdin,'문서 글');
  assert.equal(c.opts.shell,false);
  const a=c.args;
  assert.equal(a[a.indexOf('--tools')+1],'');
  assert.equal(a[a.indexOf('--setting-sources')+1],'project');
  assert.ok(a.includes('--no-session-persistence')&&a.includes('--strict-mcp-config'));
  assert.equal(JSON.parse(a[a.indexOf('--json-schema')+1]).required[0],'notes');
  assert.ok(!a.includes('문서 글'),'글이 명령줄에 실리지 않는다');
});

for(const [name,init,code] of [
  ['다른 도구',{...INIT,tools:['StructuredOutput','Bash']},'FEATURE_AI'],
  ['MCP 서버',{...INIT,mcp_servers:[{name:'x',status:'connected'}]},'FEATURE_AI'],
  ['API 키 출처',{...INIT,apiKeySource:'ANTHROPIC_API_KEY'},'LOGIN'],
  ['도구 목록 없음',{...INIT,tools:undefined},'FEATURE_AI'],
  ['손님 플러그인',{...INIT,plugins:[{name:'x',path:'C:/plugins/x'}]},'FEATURE_AI'],
]){
  test(`Claude: init에 ${name}이 있으면 바로 끝낸다`, async () => {
    const f=fakeClaude([init],{closeAfter:false});
    await assert.rejects(run(f.spawn),{code});
    assert.equal(f.calls[0].child.killed,true);
  });
}

test('Claude: init 전에 다른 소식이 오면 끝낸다', async () => {
  const f=fakeClaude([{type:'result',subtype:'success',structured_output:{notes:[]}}],{closeAfter:false});
  await assert.rejects(run(f.spawn),{code:'FEATURE_AI'});
});

for(const [text,code] of [
  ['Failed to authenticate: OAuth session expired and could not be refreshed','LOGIN'],
  ['Claude AI usage limit reached|1700000000','LIMIT'],
  ["You've hit your weekly limit · resets Nov 30, 7pm (Asia/Seoul)",'LIMIT'],
  ['You’ve reached your limit · resets 3pm','LIMIT'],
  ['Your prompt hit an error','FEATURE_AI'],
  ['something else','FEATURE_AI'],
  ['API Error: 529 overloaded_error','FEATURE_AI'],
]){
  test(`Claude: is_error 「${text.slice(0,24)}」는 ${code}`, async () => {
    const f=fakeClaude([INIT,{type:'result',subtype:'success',is_error:true,result:text}]);
    await assert.rejects(run(f.spawn),{code});
  });
}

test('Claude: 구독이 거절한 차례는 글이 어떻든 LIMIT이고, 로그인 글은 LOGIN 그대로다. 거절이 아니면 글로만 가른다', async () => {
  const limit=(status,more={})=>({type:'rate_limit_event',rate_limit_info:{status,...more}});
  const bad=text=>({type:'result',subtype:'success',is_error:true,result:text});
  await assert.rejects(run(fakeClaude([INIT,limit('rejected'),bad('새 말')]).spawn),{code:'LIMIT'});
  await assert.rejects(run(fakeClaude([INIT,limit('rejected')]).spawn),{code:'LIMIT'});
  await assert.rejects(run(fakeClaude([INIT,limit('rejected'),bad('Failed to authenticate')]).spawn),{code:'LOGIN'});
  await assert.rejects(run(fakeClaude([INIT,limit('allowed_warning'),bad('새 말')]).spawn),{code:'FEATURE_AI'});
  await assert.rejects(run(fakeClaude([INIT,limit('rejected'),limit('allowed'),bad('새 말')]).spawn),{code:'FEATURE_AI'});
  // 추가 사용량을 켠 구독은 거절 뒤에도 차례가 돈다. 그때의 다른 실패(529)는 한도가 아니다
  await assert.rejects(run(fakeClaude([INIT,limit('rejected',{isUsingOverage:true}),bad('API Error: 529 Overloaded')]).spawn),{code:'FEATURE_AI'});
  assert.deepEqual(await run(fakeClaude([INIT,limit('rejected'),{type:'result',subtype:'success',is_error:false,structured_output:{notes:[]}}]).spawn),{notes:[]});
});

test('Claude: structured_output이 없거나 배열이면, 결과가 없으면 FEATURE_AI', async () => {
  await assert.rejects(run(fakeClaude([INIT,{type:'result',subtype:'success',is_error:false,result:'{}'}]).spawn),{code:'FEATURE_AI'});
  await assert.rejects(run(fakeClaude([INIT,{type:'result',subtype:'success',is_error:false,structured_output:[]}]).spawn),{code:'FEATURE_AI'});
  await assert.rejects(run(fakeClaude([INIT]).spawn),{code:'FEATURE_AI'});
  await assert.rejects(run(fakeClaude([INIT,{type:'result',subtype:'error_max_turns',is_error:false}]).spawn),{code:'FEATURE_AI'});
});

test('Claude: 시간을 넘기면 자식을 끝내고 FEATURE_TIMEOUT, 취소면 CANCELLED', async () => {
  const f=fakeClaude([INIT],{closeAfter:false});
  await assert.rejects(run(f.spawn,{timeoutMs:30}),{code:'FEATURE_TIMEOUT'});
  assert.equal(f.calls[0].child.killed,true);
  const g=fakeClaude([INIT],{closeAfter:false}),ac=new AbortController();
  const p=run(g.spawn,{signal:ac.signal});
  setTimeout(()=>ac.abort(),20);
  await assert.rejects(p,{code:'CANCELLED'});
  assert.equal(g.calls[0].child.killed,true);
});

test('Claude: Windows에서는 taskkill /T로 자식까지 끝낸다', async () => {
  const f=fakeClaude([INIT],{closeAfter:false});
  const spawned=[];
  const spawn=(file,args,opts)=>{if(file==='taskkill'){spawned.push(args);const k=new EventEmitter();setImmediate(()=>k.emit('close',0));return k;}return f.spawn(file,args,opts);};
  await assert.rejects(run(spawn,{timeoutMs:20,platform:'win32'}),{code:'FEATURE_TIMEOUT'});
  assert.deepEqual(spawned[0],['/PID','4242','/T','/F']);
});

test('Claude 계정: 같은 폴더와 project 설정으로 auth status를 보고, 구독이 아니면 false', async () => {
  let seen;
  const exec=async(file,args,opts)=>{seen={args,cwd:opts.cwd};return {stdout:JSON.stringify({loggedIn:true,authMethod:'claude.ai',apiProvider:'firstParty',subscriptionType:'max',email:'a@b.c'})};};
  const tag=await st.claudeAccount({file:'c',cwd:'C:/run',env:{},exec});
  assert.match(tag,/^[0-9a-f]{64}$/);
  assert.deepEqual(seen.args,['--setting-sources','project','auth','status','--json']);
  assert.equal(seen.cwd,'C:/run');
  const off=async()=>{throw Object.assign(new Error('x'),{stdout:JSON.stringify({loggedIn:false})});};
  assert.equal(await st.claudeAccount({file:'c',cwd:'C:/run',env:{},exec:off}),null);
  const api=async()=>({stdout:JSON.stringify({loggedIn:true,authMethod:'api_key',apiProvider:'firstParty'})});
  assert.equal(await st.claudeAccount({file:'c',cwd:'C:/run',env:{},exec:api}),null);
});

/* ── Codex ── */
function fakeCodex(turn,{answer=()=>JSON.stringify({notes:[]}),itemType='agentMessage',status='completed',silent=false}={}){
  const threads=[];
  return {threads,fault:null,active(){},interruptActive(){this.interrupted=true;},
    async rpc(method,params){
      if(method==='mcpServerStatus/list')return {data:params.threadId?[{name:'mail',runtimeStatus:'disabled',tools:{}}]:[{name:'mail'}]};
      if(method==='thread/start'){const id=randomUUID();threads.push({id,params});return {thread:{id,ephemeral:true,path:null},modelProvider:'openai',approvalPolicy:'never',sandbox:{type:'readOnly',networkAccess:false}};}
      if(method==='turn/start'){
        const turnId=randomUUID(),threadId=params.threadId;
        if(!silent)setImmediate(()=>{
          turn.receive({method:'item/completed',params:{threadId,turnId,item:{type:itemType,text:answer()}}});
          turn.receive({method:'turn/completed',params:{threadId,turn:{id:turnId,status,items:[],error:{message:'usage limit reached'}}}});
        });
        return {turn:{id:turnId}};
      }
      throw new Error('unexpected '+method);
    }};
}
const providerError=(raw,fallback)=>Object.assign(new Error(),{code:/usage limit/.test(raw?.message)?'LIMIT':fallback});
const opts=client=>({cwd:'C:/run',workspace:'ws',signal:new AbortController().signal,verify:async()=>{}});

test('Codex: 한 연결에서 차례 열세 번, 차례마다 새 스레드, MCP 서버는 꺼서 연다', async () => {
  const turn=st.schemaTurn(providerError,codes);
  const client=fakeCodex(turn);
  const inventory=[];
  const rpc=client.rpc.bind(client);
  client.rpc=(method,params)=>{if(method==='mcpServerStatus/list')inventory.push(params.threadId||null);return rpc(method,params);};
  for(let i=0;i<13;i++)assert.deepEqual(await turn.ask(client,opts(client),'글 '+i,schema),{notes:[]});
  assert.equal(new Set(client.threads.map(t=>t.id)).size,13);
  assert.deepEqual(inventory,[null,...client.threads.map(t=>t.id)]);
  assert.deepEqual(client.threads[0].params.config.mcp_servers,{mail:{enabled:false}});
  assert.equal(client.threads[0].params.ephemeral,true);
});

test('Codex: 도구 소식, 실패한 차례, JSON 아님, 시간 초과는 기능의 실패 코드', async () => {
  let turn=st.schemaTurn(providerError,codes);
  await assert.rejects(turn.ask(fakeCodex(turn,{itemType:'commandExecution'}),opts(),'x',schema),{code:'FEATURE_AI'});
  turn=st.schemaTurn(providerError,codes);
  await assert.rejects(turn.ask(fakeCodex(turn,{status:'failed'}),opts(),'x',schema),{code:'LIMIT'});
  turn=st.schemaTurn(providerError,codes);
  await assert.rejects(turn.ask(fakeCodex(turn,{answer:()=>'not json'}),opts(),'x',schema),{code:'FEATURE_AI'});
  turn=st.schemaTurn(providerError,codes);
  const c=fakeCodex(turn,{silent:true});
  await assert.rejects(turn.ask(c,{...opts(),timeoutMs:60},'x',schema),{code:'FEATURE_TIMEOUT'});
  assert.equal(c.interrupted,true);
});

test('Codex: 앞 차례의 늦은 소식이 다음 차례에 섞이지 않는다', async () => {
  const turn=st.schemaTurn(providerError,codes);
  const client=fakeCodex(turn,{answer:()=>JSON.stringify({notes:[1]})});
  await turn.ask(client,opts(),'첫째',schema);
  const old=client.threads[0].id;
  turn.receive({method:'item/completed',params:{threadId:old,turnId:randomUUID(),item:{type:'commandExecution'}}});
  assert.deepEqual(await turn.ask(client,opts(),'둘째',schema),{notes:[1]});
});

test('Codex: 지킴 뒤 로그아웃 소식은 LOGIN, account/updated는 차례 끝에 계정을 다시 견준다', async () => {
  const turn=st.schemaTurn(providerError,codes);
  turn.guard();
  turn.receive({method:'account/updated',params:{}});
  turn.check();
  const client=fakeCodex(turn);
  let verified=0;
  await turn.ask(client,{...opts(),verify:async()=>{verified++;}},'x',schema);
  assert.equal(verified,2,'차례 앞 한 번, 소식 뒤 한 번');
  turn.receive({method:'account/logout/completed',params:{}});
  assert.throws(()=>turn.check(),{code:'LOGIN'});
});

test('사업계획서 설계 검토 D1: 곁 회사 Codex 차례는 계정 확인 뒤 turn/start 바로 앞에 allow()를 보고, 꺼졌으면 보내지 않는다', async () => {
  const turn=st.schemaTurn(providerError,codes);
  const client=fakeCodex(turn);
  const sent=[];const rpc=client.rpc.bind(client);client.rpc=async(m,p)=>{sent.push(m);return rpc(m,p);};
  let on=true;
  await assert.rejects(turn.ask(client,{...opts(),verify:async()=>{on=false;},allow:()=>on},'x',schema),{code:'OFF'});
  assert.equal(sent.includes('turn/start'),false,'끈 뒤에는 계획서를 보내지 않는다');
  on=true;
  assert.deepEqual(await turn.ask(client,{...opts(),allow:()=>on},'y',schema),{notes:[]});
});

test('경쟁사 Claude는 실측된 모델과 구독만 허용하고 캐시를 포함한 토큰을 보고한다', async () => {
  const model='claude-haiku-5-5', init={...INIT,model,plugins:[{name:'builtin-tool',path:'builtin'}]};
  const usage=[];
  const success={type:'result',subtype:'success',is_error:false,structured_output:{notes:[]},
    usage:{input_tokens:2,cache_creation_input_tokens:40,cache_read_input_tokens:9,output_tokens:18}};
  const options={model,safeMode:true,codes:{...codes,fence:'FEATURE_FENCE'},onUsage:value=>usage.push(value)};
  const f=fakeClaude([{type:'system',subtype:'ui_invalidate'},init,success]);
  assert.deepEqual(await run(f.spawn,options),{notes:[]});
  assert.ok(f.calls[0].args.includes('--safe-mode'));
  const observerFailure=fakeClaude([init,success]);
  assert.deepEqual(await run(observerFailure.spawn,{...options,onUsage(){throw Error('usage observer');}}),{notes:[]});
  assert.deepEqual(usage,[{inputTokens:51,outputTokens:18}]);
  for(const bad of [{...init,model:'unrequested-model'},{...init,tools:['Read']},{...init,tools:['StructuredOutput','Read']},{...init,mcp_servers:[{name:'connector'}]}]){
    const g=fakeClaude([bad],{closeAfter:false});
    await assert.rejects(run(g.spawn,options),{code:'FEATURE_FENCE'});assert.equal(g.calls[0].child.killed,true);
  }
  const keyed=fakeClaude([{...init,apiKeySource:'ANTHROPIC_API_KEY'}],{closeAfter:false});
  await assert.rejects(run(keyed.spawn,options),{code:'LOGIN'});assert.equal(keyed.calls[0].child.killed,true);
  const over=fakeClaude([init,{type:'rate_limit_event',rate_limit_info:{status:'allowed',isUsingOverage:true}}],{closeAfter:false});
  await assert.rejects(run(over.spawn,options),{code:'LIMIT'});assert.equal(over.calls[0].child.killed,true);
});

test('경쟁사 Codex는 응답 전 도구와 모델을 검사하고 페이지별 토큰 소식만 센다', async()=>{
  const model='gpt-6-luna', guard={...codes,fence:'FEATURE_FENCE'};
  for(const variant of ['good','mcp','wrongModel','forbiddenItem']){
    const turn=st.schemaTurn(providerError,guard),client=fakeCodex(turn,{silent:true}), rpc=client.rpc.bind(client);
    let started=0;
    const usage=[];
    client.rpc=async(method,params)=>{
      const result=await rpc(method,params);
      if(method==='thread/start')result.model=variant==='wrongModel'?'other':model;
      if(method==='mcpServerStatus/list'&&params.threadId&&variant==='mcp')result.data=[{name:'x',runtimeStatus:'connected',tools:{read:{}}}];
      if(method==='turn/start'){
        started++;
        const threadId=params.threadId,turnId=result.turn.id;
        turn.receive({method:'thread/tokenUsage/updated',params:{threadId:randomUUID(),turnId,tokenUsage:{total:{inputTokens:1234}}}});
        turn.receive({method:'thread/tokenUsage/updated',params:{threadId,turnId,tokenUsage:{total:{inputTokens:51,outputTokens:18}}}});
        turn.receive({method:'turn/completed',params:{threadId,turn:{id:turnId,status:'completed',items:[variant==='forbiddenItem'?{type:'fileChange'}:{type:'agentMessage',text:'{"notes":[]}' }]}}});
      }
      return result;
    };
    const result=turn.ask(client,{...opts(),model,effort:'low',onUsage:v=>usage.push(v)},'자료',schema);
    if(variant==='good'){
      assert.deepEqual(await result,{notes:[]});
      assert.deepEqual(usage,[{inputTokens:51,outputTokens:18}]);
    }else await assert.rejects(result,{code:'FEATURE_FENCE'});
    assert.equal(started,['good','forbiddenItem'].includes(variant)?1:0);
  }
});

test('노출된 페이지 글에 없는 답, 잘못된 스키마와 게시판 범위 밖 번호는 값이 되지 않는다',()=>{
  const {extractPage,applyAnswer}=require('../src/office-page-extract.cjs');
  const text='<p>판매가 29,000원. 배송비 3,000원.</p><ul><li><a href="/board?no=1">오늘 올라온 배송 공지</a></li></ul>';
  const product=extractPage({text,finalUrl:'https://example.com/item',contentType:'text/html',kind:'product'});
  for(const answer of [{price:28000,shipping:'배송비 3,000원',posts:[]},{price:'판매가 28,000원',shipping:'배송비 9,000원',posts:[]}]){
    assert.deepEqual(applyAnswer(product,answer).fields,{});
  }
  const board=extractPage({text,finalUrl:'https://example.com/board',contentType:'text/html',kind:'posts'});
  assert.equal(board.candidates.length,1);
  assert.deepEqual(applyAnswer(board,{price:'',shipping:'',posts:[0,2,61]}).fields,{});
  assert.deepEqual(applyAnswer(board,{price:'',shipping:'',posts:[1]}).fields.posts.items,board.candidates);
});


test('경쟁사 Claude 계정 재확인에 걸린 시간도 한 페이지의 90초 예산에 포함된다',async t=>{
  const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
  const {featureRun}=require('../src/office-task-runtime.cjs');
  const cwd=await fs.mkdtemp(path.join(os.tmpdir(),'solio-page-budget-'));
  t.after(()=>fs.rm(cwd,{recursive:true,force:true}));
  const hooks={signal:new AbortController().signal};
  let checks=0, turns=0;
  const deps={
    exec:async()=>({stdout:'2.1.323 (Claude Code)'}),
    claudeAccount:async({signal,onProcessTag})=>{
      if(++checks===1){onProcessTag('test-tag');return 'account';}
      await require('node:timers/promises').setTimeout(200,undefined,{signal});
      return 'account';
    },
    claudeSchemaTurn:async({verifyAccount})=>{await verifyAccount();turns++;return {};},
  };
  await assert.rejects(featureRun({spec:{feature:'competitors',provider:'claude'},hooks,file:'fake',env:{},cwd,
    run:tools=>tools.turn('페이지',schema,{timeoutMs:15})},deps),{code:'FEATURE_TIMEOUT'});
  assert.equal(turns,0);
});

const processAccount={email:'synthetic@example.invalid',organization:'fixture org',apiProvider:'firstParty'};
const fixtureAuth=(options,orgId='organization-a')=>st.claudeAccount({...options,exec:async()=>({stdout:JSON.stringify({
  loggedIn:true,authMethod:'claude.ai',subscriptionType:'max',apiProvider:'firstParty',email:processAccount.email,orgName:processAccount.organization,orgId
})})});
const identityReply=(id,account)=>({type:'control_response',response:{subtype:'success',request_id:id,response:{account}}});

test('같은 이메일과 조직 이름이어도 PC 구독의 조직 ID가 다르면 계정 검증 지문이 다르다',async()=>{
  let firstProcessTag,secondProcessTag;
  const first=await fixtureAuth({onProcessTag:tag=>{firstProcessTag=tag;}},'org-a');
  const second=await fixtureAuth({onProcessTag:tag=>{secondProcessTag=tag;}},'org-b');
  assert.ok(firstProcessTag);assert.equal(firstProcessTag,secondProcessTag);
  assert.notEqual(first,second);
});

test('같은 Claude 모델 자식의 구독과 PC 조직 UUID를 확인하고 페이지를 보낸다',async t=>{
  const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
  const {featureRun}=require('../src/office-task-runtime.cjs');
  const cwd=await fs.mkdtemp(path.join(os.tmpdir(),'solio-usage-'));
  t.after(()=>fs.rmdir(cwd));
  const cases=[['ok',null],['paid','FEATURE_EXTRA_USAGE'],['overage-before-usage','FEATURE_EXTRA_USAGE'],
    ['overage-before-init','FEATURE_EXTRA_USAGE'],['overage-after-init','FEATURE_EXTRA_USAGE'],['unknown','FEATURE_FENCE'],['string','FEATURE_FENCE'],
    ['unavailable','FEATURE_FENCE'],['unexpected-cost','FEATURE_FENCE'],['wrong-reply','FEATURE_FENCE'],
    ['changed-email','LOGIN'],['changed-org-name','LOGIN'],['missing-identity','LOGIN'],
    ['same-name-new-org-id','LOGIN'],['same-name-paid-org','FEATURE_EXTRA_USAGE'],['cancel','CANCELLED'],['timeout','FEATURE_TIMEOUT'],['EPIPE','NATIVE']];
  for(const [name,code] of cases){
    const controller=new AbortController(),requests=[];
    const overage={type:'rate_limit_event',rate_limit_info:{status:'allowed',isUsingOverage:true}};
    const result={type:'result',subtype:'success',is_error:false,structured_output:{notes:[]}};
    const mock=fakeClaude([...(name==='overage-before-init'?[overage]:[]),INIT,...(name==='overage-after-init'?[overage]:[]),result]);
    let pcChecks=0;
    const deps={exec:async()=>({stdout:'2.1.323 (Claude Code)'}),
      claudeAccount:options=>fixtureAuth(options,++pcChecks===2&&name==='same-name-new-org-id'?'organization-b':'organization-a'),
      spawn:(exe,args,opts)=>{
        const child=mock.spawn(exe,args,opts);child.pid=undefined;
        const end=child.stdin.end.bind(child.stdin);
        const emit=msg=>setImmediate(()=>child.stdout.write(JSON.stringify(msg)+'\n'));
        child.stdin.write=input=>{
          const frame=JSON.parse(input);requests.push(frame);
          if(frame.request.subtype==='initialize'){
            const account={...processAccount};
            if(name==='changed-email')account.email='other@example.invalid';
            if(name==='changed-org-name')account.organization='other org';
            if(name==='missing-identity')delete account.email;
            emit(identityReply(frame.request_id,account));
          }else{
            assert.deepEqual(frame.request,{subtype:'get_usage',skip_behaviors:true});
            if(name==='overage-before-usage'){emit(overage);return true;}
            if(name==='cancel'){setImmediate(()=>controller.abort());return true;}
            if(name==='timeout')return true;
            if(name==='EPIPE'){
              const e=Object.assign(new Error('broken pipe'),{code:'EPIPE'});
              setImmediate(()=>child.stdin.emit('error',e));return false;
            }
            const enabled=name==='unknown'?undefined:name==='string'?'false':['paid','same-name-paid-org'].includes(name);
            emit({type:'control_response',response:{subtype:'success',request_id:name==='wrong-reply'?randomUUID():frame.request_id,
              response:{session:{total_cost_usd:name==='unexpected-cost'?0.01:0},rate_limits_available:name!=='unavailable',
                rate_limits:{extra_usage:{is_enabled:enabled}}}}});
          }
          return true;
        };
        child.stdin.end=input=>{requests.push(JSON.parse(input));return end();};
        return child;
      }};
    const job=featureRun({spec:{feature:'competitors',provider:'claude'},hooks:{signal:controller.signal},file:'fake',env:{},cwd,
      run:tools=>tools.turn('시험 페이지',schema,{timeoutMs:name==='timeout'?100:3000})},deps);
    if(code)await assert.rejects(job,{code},name);
    else assert.deepEqual(await job,{notes:[]});
    const pages=requests.filter(frame=>frame.type==='user');
    const afterPage=name==='overage-before-init'||name==='overage-after-init';
    assert.equal(pages.length,!code||afterPage?1:0,name);
    assert.equal(mock.calls.length,1,'사용량을 확인한 프로세스 하나에서만 실행한다');
    if(name.startsWith('overage-'))assert.equal(mock.calls[0].child.killed,true,name);
    if(!code){assert.equal(pages[0].message.content,'시험 페이지');assert.equal(pcChecks,2);}
  }
});

// A local stdio stand-in for app-server receives turn/start, starts a worker and withholds its reply.
function beforeAckServer(){
  const {spawn}=require('node:child_process');
  const {randomUUID}=require('node:crypto');
  const line=require('node:readline').createInterface({input:process.stdin});
  const send=value=>process.stdout.write(JSON.stringify(value)+'\n');
  line.on('line',text=>{
    const {id,method,params}=JSON.parse(text);
    if(id===undefined)return;
    let result={};
    if(method==='account/read')result={account:{type:'chatgpt'},userId:'fixture-user',workspaceRouting:{chatgptAccountId:'fixture-team'}};
    if(method==='mcpServerStatus/list')result={data:[]};
    if(method==='thread/start')result={thread:{id:randomUUID(),ephemeral:true},modelProvider:'openai',approvalPolicy:'never',sandbox:{type:'readOnly',networkAccess:false}};
    if(method==='turn/start'){
      if(process.argv[1]==='stall'&&params.input[0].text==='첫 페이지'){
        if(process.platform==='win32'){
          const worker=spawn(process.execPath,['-e','process.send("ready");setInterval(()=>{},60000)'],
            {stdio:['ignore','ignore','ignore','ipc'],windowsHide:true});
          process.send({worker:worker.pid});
          worker.once('message',()=>process.send({ready:true}));
        }else process.send({ready:true});
        return;
      }
      const turn={id:randomUUID(),status:'completed',items:[{type:'agentMessage',text:'{"notes":[]}'}]};
      send({method:'turn/completed',params:{threadId:params.threadId,turn}});
      result={turn};
    }
    send({id,result});
  });
  line.on('close',()=>process.disconnect());
}

test('Codex 시작 응답 전 시간 초과와 취소는 서버와 실행 중인 Windows 자식까지 끝낸다',async t=>{
  const {spawn,execFileSync}=require('node:child_process');
  // The stand-in for the external CLI is a Node stdio server in both test runtimes.
  let serverNode=process.execPath;
  if(process.versions.electron){
    // Electron runs this file without a Node binary of its own; skip when PATH has none.
    try{serverNode=execFileSync('node',['-p','process.execPath'],{encoding:'utf8',windowsHide:true}).trim();}
    catch{serverNode='';}
    if(!serverNode){t.skip('PATH에 node가 없어 가짜 Codex 서버를 띄울 수 없다');return;}
  }
  const {withSchemaAccount}=require('../src/office-task-codex.cjs');
  const running=pid=>{try{process.kill(pid,0);return true;}catch{return false;}};
  const realTimeout=AbortSignal.timeout.bind(AbortSignal);
  for(const reason of ['timeout','cancel']){
    const controller=new AbortController(),processes=[];
    let worker,signalReady,treeWasRunning=false;
    const ready=new Promise(resolve=>{signalReady=resolve;});
    const tools={file:'fixture-app-server',env:process.env,spawn(file,args,options){
      if(file!=='fixture-app-server')return spawn(file,args,options);
      const child=spawn(serverNode,['-e','('+beforeAckServer.toString()+')()',processes.length?'reply':'stall'],
        {...options,stdio:['pipe','pipe','pipe','ipc']});
      processes.push(child);
      child.on('message',message=>{
        if(message.worker)worker=message.worker;
        if(message.ready){
          treeWasRunning=running(child.pid)&&(process.platform!=='win32'||Number.isInteger(worker)&&running(worker));
          signalReady();
          if(reason==='cancel')controller.abort();
        }
      });
      return child;
    }};
    t.after(()=>{for(const child of processes){if(child.exitCode===null&&child.signalCode===null)child.kill();}
      if(worker&&running(worker))process.kill(worker);});
    const job=withSchemaAccount({id:randomUUID(),cwd:process.cwd()},{signal:controller.signal,checkpoint:async()=>true},tools,async ask=>{
      assert.deepEqual(await ask('연결 준비',schema),{notes:[]});
      // Start the real page timer only after the target request and live worker have been witnessed.
      // The production RPC watchdog, taskkill and its three-second exit check all use the real clock.
      const pageClock=t.mock.method(AbortSignal,'timeout',ms=>{
        const deadline=new AbortController();
        ready.then(()=>{
          const elapsed=realTimeout(ms);
          elapsed.addEventListener('abort',()=>deadline.abort(elapsed.reason),{once:true});
        });
        return deadline.signal;
      },{times:1});
      await assert.rejects(ask('첫 페이지',schema,{timeoutMs:reason==='timeout'?1200:5000}),{code:reason==='timeout'?'FEATURE_TIMEOUT':'CANCELLED'});
      assert.equal(pageClock.mock.callCount(),1);
      assert.ok(treeWasRunning,'시작 요청을 받은 서버와 작업자가 모두 실행 중이었다');
      assert.equal(running(processes[0].pid),false);
      if(process.platform==='win32'){
        assert.ok(worker,'가짜 서버가 시작 요청을 받고 별도 작업자를 띄웠다');
        assert.equal(running(worker),false);
      }
      if(reason==='timeout')assert.deepEqual(await ask('다음 페이지',schema),{notes:[]});
    },{...codes,fence:'FEATURE_FENCE'});
    if(reason==='cancel')await assert.rejects(job,{code:'CANCELLED'});
    else await job;
    assert.equal(processes.length,reason==='timeout'?2:1);
  }
});

function codexConnectionFixture(onRequest=()=>false){
  const {EventEmitter}=require('node:events'),{PassThrough,Writable}=require('node:stream');
  const {withSchemaAccount}=require('../src/office-task-codex.cjs');
  const requests=[],children=[];
  function spawn(){
    const child=new EventEmitter();
    children.push(child);
    child.stdout=new PassThrough();child.stderr=new PassThrough();
    const send=message=>child.stdout.write(JSON.stringify(message)+'\n');
    const close=()=>{child.closed=true;child.emit('close',0);};
    child.kill=close;
    child.stdin=new Writable({write(chunk,encoding,done){
      const message=JSON.parse(chunk);
      requests.push(message.method);
      if(message.id!==undefined&&!onRequest(message,send)){
        const {id,method,params}=message;
        let result={};
        if(method==='account/read')result={account:{type:'chatgpt'},userId:'fixture',workspaceRouting:{chatgptAccountId:'team'}};
        if(method==='mcpServerStatus/list')result={data:[]};
        if(method==='thread/start')result={thread:{id:randomUUID(),ephemeral:true},modelProvider:'openai',approvalPolicy:'never',sandbox:{type:'readOnly',networkAccess:false}};
        if(method==='turn/start'){
          const turn={id:randomUUID(),status:'completed',items:[{type:'agentMessage',text:'{"notes":[]}'}]};
          send({method:'turn/completed',params:{threadId:params.threadId,turn}});
          result={turn};
        }
        send({id,result});
      }
      done();
    },final(done){close();done();}});
    return child;
  }
  return {requests,children,run:(work,extra={})=>withSchemaAccount({id:randomUUID(),cwd:process.cwd(),...extra},
    {signal:new AbortController().signal,checkpoint:async()=>true},{file:'fixture',env:{},spawn},work,{...codes,fence:'FEATURE_FENCE'})};
}

test('구독의 단발 글은 선택한 Codex 계정과 작업공간, 유료 크레딧 비활성을 확인한 뒤에만 보낸다',async()=>{
  const expected={email:'member@example.invalid',workspace:'fixture-team'};
  for(const mistake of ['email','workspace','paid','unknown',null]){
    const f=codexConnectionFixture(({id,method},send)=>{
      if(method==='account/read'){
        send({id,result:{account:{type:'chatgpt',email:mistake==='email'?'other@example.invalid':expected.email},
          userId:'fixture',workspaceRouting:{chatgptAccountId:mistake==='workspace'?'other-team':expected.workspace}}});
        return true;
      }
      if(method==='account/rateLimits/read'){
        send({id,result:{rateLimits:{credits:mistake==='unknown'?null:{hasCredits:mistake==='paid',unlimited:false}}}});
        return true;
      }
      return false;
    });
    const job=f.run(ask=>ask('원문',schema),{subscriptionIdentity:expected});
    if(mistake){
      await assert.rejects(job,{code:['email','workspace'].includes(mistake)?'LOGIN':'SUBSCRIPTION_BILLING_UNVERIFIED'});
      assert.ok(!f.requests.includes('turn/start'));
    }else{
      await job;
      assert.equal(f.requests.filter(m=>m==='turn/start').length,1);
    }
  }
});

test('Codex 시작 응답을 받기 전에 감지한 로그아웃과 도구 실행은 그 페이지, 재연결, 마지막 결과까지 같은 사유로 멈춘다',async()=>{
  for(const reason of ['LOGIN','FEATURE_FENCE']){
    const f=codexConnectionFixture(({method,params},send)=>{
      if(method!=='turn/start')return false;
      if(reason==='LOGIN')send({method:'account/logout/completed',params:{}});
      else send({method:'item/started',params:{threadId:params.threadId,turnId:randomUUID(),item:{type:'fileChange'}}});
      return true;
    });
    await assert.rejects(f.run(async ask=>{
      await assert.rejects(ask('첫 페이지',schema,{timeoutMs:500}),{code:reason});
      assert.equal(f.children[0].closed,true);
      await assert.rejects(ask('다음 페이지',schema),{code:reason});
      return {partial:true};
    }),{code:reason});
    assert.equal(f.children.length,1);
    assert.equal(f.requests.filter(m=>m==='turn/start').length,1);
  }
});

test('Codex 첫 연결을 여는 중에 겹친 요청은 BUSY이며 이후 순서대로 같은 연결을 쓸 수 있다',async()=>{
  const f=codexConnectionFixture();
  await f.run(async ask=>{
    const first=ask('첫 페이지',schema);
    await assert.rejects(ask('동시에 들어온 페이지',schema),{code:'BUSY'});
    assert.deepEqual(await first,{notes:[]});
    assert.deepEqual(await ask('다음 페이지',schema),{notes:[]});
  });
  assert.equal(f.children.length,1);
  assert.equal(f.children[0].closed,true);
  assert.equal(f.requests.filter(m=>m==='turn/start').length,2);
});

test('같은 Codex 소식 받이를 직접 겹쳐 써도 먼저 시작한 스레드의 답을 보존한다',async()=>{
  const turn=st.schemaTurn(providerError,{...codes,fence:'FEATURE_FENCE'});
  const client=fakeCodex(turn);
  const first=turn.ask(client,opts(),'처음',schema);
  await assert.rejects(turn.ask(client,opts(),'겹침',schema),{code:'BUSY'});
  assert.deepEqual(await first,{notes:[]});
  assert.equal(client.threads.length,1);
});

test('첫 계정 확인에서 이미 마감이 지났으면 타이머 소식이 늦더라도 도구 탐색과 새 차례를 시작하지 않는다',async t=>{
  const {performance}=require('node:perf_hooks');
  let at=1000;
  t.mock.method(performance,'now',()=>at);
  const f=codexConnectionFixture(({method})=>{
    if(method==='account/read')at+=100;
    return false;
  });
  await f.run(async ask=>{
    await assert.rejects(ask('마감된 페이지',schema,{timeoutMs:50}),{code:'FEATURE_TIMEOUT'});
    assert.equal(f.requests.includes('mcpServerStatus/list'),false);
    assert.equal(f.requests.includes('thread/start'),false);
    assert.equal(f.requests.includes('turn/start'),false);
  });
  assert.equal(f.children.length,1);
  assert.equal(f.children[0].closed,true);
});
