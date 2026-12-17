'use strict';
const {randomUUID}=require('node:crypto');
const {ID:MEMBER}=require('./site-visits.cjs');
const {goodId}=require('./office-task-store.cjs');
const {fail,providers,current:checkSignal}=require('./office-mail-http.cjs');
const oauth=require('./office-mail-oauth.cjs');
const {searchMailbox,sourceUrl,combinePlan,reviewMissingMailboxes,searchScope}=require('./office-mail-api.cjs');
const {createMailVault,readMailClients}=require('./office-mail-vault.cjs');
const quotes=require('./office-quote-providers.cjs');
const {ungrounded,acknowledgement}=require('./office-quote-draft.cjs');
const same=(a,b)=>!!a&&!!b&&a.synk_user_id===b.synk_user_id&&a.sessionGeneration===b.sessionGeneration;
const problem=error=>({ok:false,code:typeof error?.code==='string'&&/^(MAIL_|CANCELLED|AUTH_CHANGED|NOT_ALLOWED)/.test(error.code)?error.code:'MAIL_NETWORK'});
const AUTOMATED=/(?:^|[._+-])(?:(?:no|do[._-]?not)[._-]?reply|mailer[._-]?daemon|postmaster(?![a-z]))/i;
/* 메일 주소 하나 전체. 일부만 맞으면 주소로 보지 않는다 */
const ADDRESS=/^[\p{L}\p{N}!#$%&'*+/=?^_`{|}~-]+(?:\.[\p{L}\p{N}!#$%&'*+/=?^_`{|}~-]+)*@[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?(?:\.[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?)+$/u;
/* Gmail은 「이름 <주소>」, Outlook은 「이름 주소」로 준다. 답장 주소를 알아보게 「이름 <주소>」로 모은다 */
function inboxSender(from){
  const raw=(typeof from==='string'?from:'').slice(0,1000).trim(),angle=raw.endsWith('>')?raw.lastIndexOf('<'):-1;
  // 꺾쇠가 있으면 그 안 전체, 없으면 마지막 빈칸 뒤 전체가 주소다. 주소의 가운데를 잘라 쓰지 않는다
  const part=angle>=0?raw.slice(angle+1,-1).trim():raw.split(/\s/).at(-1),address=part.length<=254&&ADDRESS.test(part)?part:'';
  const name=address?raw.slice(0,angle>=0?angle:raw.length-part.length).trim():'';
  const room=Math.max(0,117-address.length);
  return {address:address.toLowerCase(),text:name&&room&&name!==address?[...name].slice(0,room).join('').trim()+' <'+address+'>':address};
}
/* 답장 받을 주소(Reply-To) 하나. 글, 주소 객체, 목록을 받고 쓸 수 있는 첫 주소만 준다 */
function replyAddress(value){
  for(const v of Array.isArray(value)?value:[value]){
    const raw=typeof v==='string'?v:typeof v?.emailAddress?.address==='string'?v.emailAddress.address:typeof v?.address==='string'?v.address:'';
    // 따옴표 친 이름 속의 쉼표는 주소를 나누지 않는다
    for(const part of raw.slice(0,1000).replace(/"(?:[^"\\]|\\.)*"/g,' ').split(/[,;]/)){
      const {address}=inboxSender(part);
      if(address&&!AUTOMATED.test(address.split('@')[0]))return address;
    }
  }
  return '';
}
function visibleReceipt(receipt) {
  return {scope:receipt.scope,...(receipt.omittedConditions?.length?{omittedConditions:receipt.omittedConditions}:{}),
    ...(receipt.outcome==='member-excluded'?{outcome:receipt.outcome,excludedMailboxes:receipt.excludedMailboxes}:{}),groups:receipt.groups.map(g=>({
    provider:g.provider,address:g.address,more:g.more===true,...(g.code?{code:g.code}:{}),
    ...(g.more===true&&receipt.plan&&!receipt.quoteHandoff&&!receipt.quoteOutcome?{page:g.page??0}:{}),
    ...(receipt.quoteHandoff?{checked:g.checked||0,review:g.review||0,drafts:g.drafts||0,eligibleCount:g.eligibleCount||0}:{}),
    items:g.items.map(({id,subject,from,date,snippet})=>({id,subject,from,date,snippet}))
  }))};
}
function summary(receipt) {
  const count=receipt.groups.reduce((sum,g)=>sum+g.items.length,0);
  const partial=receipt.groups.some(g=>g.code||g.more);
  let result=count?'조건에 맞는 메일 '+count+'건을 찾았습니다.':'조건에 맞는 메일이 없습니다.';
  if(partial)result=count?'확인한 범위에서 메일 '+count+'건을 화면에 표시했습니다.':'현재 표시할 메일은 없지만, 확인하지 못한 부분이 있어 찾는 메일이 없다고 단정할 수 없습니다.';
  if(Array.isArray(receipt.omittedConditions)&&receipt.omittedConditions.length){
    result+='\n'+receipt.omittedConditions.map(q=>'“'+q+'”').join(', ')+' 조건을 그대로 적용할 수 없어 회원이 선택한 범위에서 검색했습니다.';
  }
  if(receipt.outcome!=='member-excluded')return result;
  const names=receipt.excludedMailboxes.map(({provider,address})=>{
    const name=provider==='gmail'?'Gmail':'Outlook';return address?name+' ('+address+')':name;
  });
  return result+'\n회원이 '+names.join(', ')+' 메일함을 이번 검색에서 제외했습니다.';
}
function createOfficeMail({userData,secrets,current,authorized,openExternal,changed=()=>{},clients=readMailClients,vault=createMailVault(userData,secrets),
  fetch=globalThis.fetch,authorize=oauth.authorize,refresh=oauth.refreshGrant,search=searchMailbox,
  readOriginals=require('./office-mail-original.cjs').originals,
  scanQuotes=quotes.scanQuotes,confirmQuote=quotes.confirmQuote,inboxMs=25_000}) {
  let queue=Promise.resolve(),closed=false;
  const pending=new Map(),pages=new Map(),refreshes=new Map(),revoked=new Set(),inUse=new Map(),versions=new Map();
  function bindingState(memberId){
    if(!versions.has(memberId))versions.set(memberId,{id:randomUUID(),controller:new AbortController()});
    return versions.get(memberId);
  }
  const generation=a=>bindingState(a.synk_user_id).id;
  const atGeneration=(memberId,expected)=>expected==null||versions.get(memberId)?.id===expected;
  function advanceBindings(memberId){
    const old=versions.get(memberId);versions.set(memberId,{id:randomUUID(),controller:new AbortController()});old?.controller.abort();
  }
  const serialize=work=>{const next=queue.then(work);queue=next.catch(()=>{});return next;};
  const member=a=>a?.synk_user_id;
  const present=a=>!closed&&MEMBER.test(member(a)||'')&&same(a,current());
  async function guard(a){if(!present(a)||!await authorized(a)||!present(a))throw fail('NOT_ALLOWED');}
  const valid=bindings=>bindings.length>0&&bindings.every(b=>!revoked.has(b.id));
  function invalidate(id){
    revoked.add(id);
    for(const controller of inUse.get(id)||[])controller.abort();
  }
  async function links(a) {
    const doc=await vault.read(member(a),null);
    if(!doc)return {};
    if(!doc.links||Object.entries(doc.links).some(([p,g])=>!providers.includes(p)||!g||!goodId(g.id)||!g.subject||!g.address||!g.refreshToken))throw fail('MAIL_STORAGE');
    return doc.links;
  }
  async function mutate(a,fn) {
    return serialize(async()=>{
      await guard(a);const all=await links(a);const change=fn(all);
      if(!change)return false;
      await guard(a);
      await vault.write(member(a),null,{links:all},()=>present(a),typeof change==='function'?change:undefined);
      changed();return true;
    });
  }
  async function snapshot(a){
    try {
      await guard(a);const conf=await clients(),all=await serialize(()=>links(a));await guard(a);
      return {providers:providers.map(id=>({id,configured:!!conf[id],connected:!!all[id],
        ...(all[id]?{address:all[id].address,reconnect:all[id].reconnect===true||all[id].clientId!==conf[id]?.id}:{})}))};
    }catch(e){return {providers:[],code:problem(e).code};}
  }
  async function connect(a,p) {
    const k=member(a)+'/'+p;
    let operation;
    try{
      await guard(a);if(!providers.includes(p))throw fail('MAIL_CONFIG');
      const client=(await clients())[p];if(!client)throw fail('MAIL_CONFIG');
      vault.secure();
      const old=(await serialize(()=>links(a)))[p];
      await guard(a);
      if(pending.has(k))throw fail('MAIL_BUSY');
      operation={account:a,controller:new AbortController()};pending.set(k,operation);
      const result=await authorize({provider:p,client,fetch,signal:operation.controller.signal,open:async url=>{await guard(a);if(operation.controller.signal.aborted)throw fail('MAIL_CANCELLED');await openExternal(url);}});
      await mutate(a,all=>{
        if(operation.controller.signal.aborted||all[p]?.id!==old?.id)throw fail('MAIL_CHANGED');
        if(old&&(old.subject!==result.subject||old.address.toLowerCase()!==result.address.toLowerCase()))throw fail('MAIL_CHANGED');
        // A successful reconnection replaces the generation. Old queued tasks cannot read a fresh grant.
        const id=randomUUID();
        // The verified mailbox is unchanged. Keep its existing report namespace
        // in this same vault write, never an id used to authorize a request.
        const reportId=old?.reportId??old?.id??id;
        if(!goodId(reportId))throw fail('MAIL_STORAGE');
        all[p]={...result,clientId:client.id,id,reportId,lineage:old?.lineage||old?.id||randomUUID(),reconnect:false};
        return ()=>{advanceBindings(member(a));if(old)invalidate(old.id);};
      });
      return {ok:true};
    }catch(e){return problem(e);}finally{if(operation&&pending.get(k)===operation)pending.delete(k);}
  }
  async function disconnect(a,p){
    try{
      await guard(a);if(!providers.includes(p))throw fail('MAIL_CONFIG');
      const op=pending.get(member(a)+'/'+p);if(op&&same(a,op.account))op.controller.abort();
      await mutate(a,all=>{if(!all[p])return false;const old=all[p];delete all[p];return ()=>{advanceBindings(member(a));invalidate(old.id);};});
      return {ok:true};
    }catch(e){return problem(e);}
  }
  async function bindings(a,forReport=false){
    await guard(a);
    const all=await serialize(()=>links(a));await guard(a);
    return providers.filter(p=>all[p]).map(provider=>({provider,id:all[provider].id,lineage:all[provider].lineage||all[provider].id,
      ...(forReport===true?{reportId:all[provider].reportId??all[provider].id}:{})}));
  }
  async function getGrant(a,b,conf) {
    await guard(a);const g=(await serialize(()=>links(a)))[b.provider];
    if(!g||!goodId(b.id)||g.id!==b.id||revoked.has(b.id))throw fail('MAIL_CHANGED');
    if(!conf||conf.id!==g.clientId)throw fail('MAIL_CONFIG');
    if(g.reconnect)throw fail('MAIL_RECONNECT');
    return g;
  }
  async function refreshed(a,b,client,signal) {
    // Microsoft may rotate its refresh token. Serialize exchange and publication for each grant.
    const prior=refreshes.get(b.id)||Promise.resolve();
    const next=prior.catch(()=>{}).then(async()=>{
      if(signal.aborted)throw fail('CANCELLED');
      const grant=await getGrant(a,b,client);
      try {
        const result=await refresh({provider:b.provider,client,grant,fetch,signal});
        await mutate(a,all=>{if(revoked.has(b.id)||all[b.provider]?.id!==b.id)throw fail('MAIL_CHANGED');
          if(result.refreshToken===grant.refreshToken&&result.scope===grant.scope)return false;
          all[b.provider]={...grant,refreshToken:result.refreshToken,scope:result.scope};return true;});
        await getGrant(a,b,client);
        return {access:result.access,address:grant.address};
      }catch(e){
        if(['MAIL_RECONNECT','MAIL_SCOPE','MAIL_CHANGED'].includes(e.code))await mutate(a,all=>{
          if(all[b.provider]?.id!==b.id||all[b.provider].reconnect)return false;
          all[b.provider]={...all[b.provider],reconnect:true};return true;
        });
        throw e;
      }
    });
    refreshes.set(b.id,next);
    try{return await next;}finally{if(refreshes.get(b.id)===next)refreshes.delete(b.id);}
  }
  async function draftQuote(a,spec,hooks,planner){
    const b=spec.mailBindings?.[0],source=spec.quoteSource;
    if(!b||!source||source.id!==spec.id)throw fail('MAIL_CHANGED');
    const client=(await clients())[b.provider],grant=await getGrant(a,b,client);
    if((grant.lineage||grant.id)!==b.lineage)throw fail('MAIL_CHANGED');
    const use=new AbortController(),signal=AbortSignal.any([hooks.signal,use.signal]);
    if(!inUse.has(b.id))inUse.set(b.id,new Set());
    inUse.get(b.id).add(use);
    async function checkpoint(){
      await getGrant(a,b,client);
      if(signal.aborted||!await hooks.checkpoint())throw fail(use.signal.aborted?'MAIL_CHANGED':'CANCELLED');
      return true;
    }
    try{
      const token=await refreshed(a,b,client,signal);
      const ctx={provider:b.provider,...token,subject:grant.subject,fetch,signal,renew:()=>refreshed(a,b,client,signal)};
      const recheck=async()=>{
        await checkpoint();
        const result=await confirmQuote(ctx,source).catch(e=>{if(e.code==='MAIL_NOT_FOUND')return {state:'closed'};throw e;});
        await checkpoint();
        return result.state==='open'&&result.item.id===source.id?result.item:null;
      };
      const currentSource=await recheck();
      let draftText='',quoteOutcome='held';
      if(currentSource){
        draftText=await planner({subject:currentSource.subject,evidence:currentSource.evidence},{...hooks,signal,checkpoint});
        await checkpoint();
        if(typeof draftText!=='string'||draftText.length>2800||draftText!==''&&!draftText.trim())throw fail('MAIL_PLAN');
        if(draftText){
          if(ungrounded(draftText,currentSource.subject+' '+currentSource.evidence))draftText=acknowledgement(currentSource.evidence);
          if(await recheck())quoteOutcome='draft';
        }
      }
      if(quoteOutcome==='held')draftText='최근 답장과 문의 내용을 다시 확인했습니다. 지금 이 문의로 새 견적 답장을 작성할 근거가 없어 보류했습니다.';
      return {mailReceipt:{scope:'견적 답장 초안',groups:[],bindings:[b],readBindings:[b],quoteOutcome,draftText,
        ...(spec.quoteAttempt?{quoteAttempt:spec.quoteAttempt}:{})},sessionId:spec.id};
    }catch(e){if(use.signal.aborted)throw fail('MAIL_CHANGED');throw e;}
    finally{const set=inUse.get(b.id);set?.delete(use);if(!set?.size)inUse.delete(b.id);}
  }
  async function run(a,spec,hooks,planner,previous,excludedMailboxes,omittedConditions){
    if(!spec.mailBindingVersion)return readMail(a,spec,hooks,planner,previous,excludedMailboxes,omittedConditions);
    const version=bindingState(member(a));
    if(version.id!==spec.mailBindingVersion)throw fail('MAIL_CHANGED');
    const signal=AbortSignal.any([hooks.signal,version.controller.signal]);
    try{return await readMail(a,spec,{...hooks,signal},planner,previous,excludedMailboxes,omittedConditions);}
    finally{if(version.controller.signal.aborted)throw fail('MAIL_CHANGED');}
  }
  async function readMail(a,spec,hooks,planner,previous,excludedMailboxes,omittedConditions){
    await guard(a);checkSignal(hooks.signal);
    if(spec.quoteRecipient)return draftQuote(a,spec,hooks,planner);
    if(spec.mailChoice)throw fail('MAIL_CHOOSE');
    const selected=spec.mailBindings||[];
    if(!selected.length)throw fail(spec.previousMail?'MAIL_CHANGED':'MAIL_CONNECT');
    if(spec.mailRetry&&!previous?.groups?.some(g=>g.code))throw fail('MAIL_PLAN');
    let plan;
    if(spec.quoteBatch){
      if(!spec.quoteContinuation?.plan||!spec.providerTag)throw fail('MAIL_PLAN');
      plan=spec.quoteContinuation.plan;
      if(!await hooks.session(spec.id,spec.providerTag))throw fail('CANCELLED');
    }else if(spec.mailRetry){
      plan=previous.plan;
      if(!await hooks.session(spec.sessionId,spec.providerTag))throw fail('CANCELLED');
    }else{
      const requested=await planner();
      const missing=!spec.preparedMailPlan&&reviewMissingMailboxes(requested,selected,spec.prompt);
      if(missing)throw Object.assign(fail('MAIL_REVIEW'),{review:missing});
      plan=combinePlan(requested,previous?.plan);
    }
    checkSignal(hooks.signal);
    const targets=selected.filter(b=>plan.provider==='all'||plan.provider===b.provider);
    if(!targets.length)throw fail(spec.previousMail?'MAIL_CHANGED':'MAIL_CONNECT');
    const retainedGroup=b=>spec.mailRetry&&previous.groups.find(g=>g.provider===b.provider&&!g.code);
    const required=targets.filter(b=>!retainedGroup(b));
    const existing=await bindings(a);
    if(!required.every(b=>existing.some(g=>g.provider===b.provider&&g.id===b.id)))throw fail('MAIL_CHANGED');
    const conf=await clients(),groups=[];
    // A month-long search can be expanded days later. Keep its original upper time bound.
    const asOf=spec.mailRetry&&previous
      ?previous.asOf||(await vault.read(member(a),spec.previousId,{includeSearchTime:true}))?.asOf
      :new Date().toISOString();
    if(!asOf)throw fail('MAIL_STORAGE');
    let succeeded=0;
    for(const b of targets){
      if(!await hooks.checkpoint())throw fail('CANCELLED');
      checkSignal(hooks.signal);
      const retained=retainedGroup(b);
      if(retained){groups.push(retained);succeeded++;continue;}
      const all=await serialize(()=>links(a));const g=all[b.provider];
      if(g?.id!==b.id||revoked.has(b.id))throw fail('MAIL_CHANGED');
      const use=new AbortController(),signal=AbortSignal.any([hooks.signal,use.signal]);
      if(!inUse.has(b.id))inUse.set(b.id,new Set());
      inUse.get(b.id).add(use);
      try{
        const token=await refreshed(a,b,conf[b.provider],signal);
        const ctx={provider:b.provider,access:token.access,address:token.address,plan,fetch,signal,...(spec.quoteHandoff?{}:{asOf})};
        const last=spec.quoteContinuation;
        const start=last&&JSON.stringify(last.plan)===JSON.stringify(plan)&&last.groups.find(p=>p.provider===b.provider&&p.binding===b.id)?.cursor;
        const result=spec.quoteHandoff?await scanQuotes({...ctx,subject:g.subject,known:spec.knownQuotes,start,
          renew:()=>refreshed(a,b,conf[b.provider],signal)}):await search(ctx);
        groups.push({provider:b.provider,address:token.address,...result});
        if(!result.code||result.items.length||result.cursor&&(spec.quoteHandoff||result.more===true))succeeded++;
      }catch(e){
        if(use.signal.aborted)throw fail('MAIL_CHANGED');
        if(['CANCELLED','NOT_ALLOWED','AUTH_CHANGED','MAIL_CHANGED'].includes(e.code))throw e;
        groups.push({provider:b.provider,address:g.address,items:[],more:false,code:problem(e).code});
      }finally{
        const set=inUse.get(b.id);set?.delete(use);if(!set?.size)inUse.delete(b.id);
      }
    }
    if(!succeeded)throw fail(groups[0]?.code||'MAIL_NETWORK');
    if(!await hooks.checkpoint()||!valid(required))throw fail('MAIL_CHANGED');
    await guard(a);
    const excluded=spec.mailRetry?previous.excludedMailboxes:excludedMailboxes;
    const omitted=spec.mailRetry?previous.omittedConditions:omittedConditions;
    return {mailReceipt:{scope:searchScope(plan),groups,plan,bindings:targets,readBindings:required,availableBindings:selected,...(spec.quoteHandoff?{}:{asOf}),
      ...(excluded?.length?{outcome:'member-excluded',excludedMailboxes:excluded}:{}),...(omitted?.length?{omittedConditions:omitted}:{}),
      ...(spec.mailBindingVersion?{mailBindingVersion:spec.mailBindingVersion}:{}),...(spec.quoteHandoff?{quoteHandoff:true}:{})},sessionId:spec.previousMail?spec.sessionId:spec.id};
  }
  async function readPage(a,taskId,provider,expected,controller){
    const id=member(a),signal=controller.signal;
    const receipt=await vault.read(id,taskId,{includeSearchTime:true});
    if(!receipt?.plan||receipt.kind||receipt.quoteHandoff||receipt.quoteOutcome)throw fail('MAIL_NOT_FOUND');
    const binding=receipt.bindings?.find(b=>b.provider===provider);
    const group=receipt.groups?.find(g=>g.provider===provider);
    if(!binding||!group)throw fail('MAIL_NOT_FOUND');
    const client=(await clients())[provider],grant=await getGrant(a,binding,client);
    if(!group.address||grant.address.toLowerCase()!==group.address.toLowerCase()||
      (binding.lineage&&binding.lineage!==(grant.lineage||grant.id)))throw fail('MAIL_CHANGED');
    const page=group.page??0;
    if(!Number.isSafeInteger(page)||page<0||expected>page)throw fail('MAIL_CHANGED');
    await guard(a);checkSignal(signal);if(revoked.has(grant.id))throw fail('MAIL_CHANGED');
    if(expected<page||!group.more)return {ok:true};
    if(!inUse.has(grant.id))inUse.set(grant.id,new Set());
    inUse.get(grant.id).add(controller);
    try{
      const asOf=receipt.asOf;
      if(!asOf)throw fail('MAIL_STORAGE');
      const token=await refreshed(a,binding,client,signal);checkSignal(signal);
      const result=await search({provider,...token,plan:receipt.plan,asOf,previousItems:group.items,cursor:group.cursor,fetch,signal});
      // A candidate deleted since the last click is settled once the provider reports the end.
      const next=result?.more===false&&result.code==='MAIL_NOT_FOUND'?{...result,code:undefined}:result;
      if(!Array.isArray(next?.items)||next.items.length>10||typeof next.more!=='boolean')throw fail('MAIL_NETWORK');
      const moved=next.cursor!=null&&JSON.stringify(next.cursor)!==JSON.stringify(group.cursor);
      if(!next.items.length&&!moved&&(next.code||next.more))throw fail(next.code||'MAIL_NETWORK');
      if(next.more&&next.cursor==null)throw fail(next.code||'MAIL_NETWORK');
      return await serialize(async()=>{
        await guard(a);checkSignal(signal);
        const live=(await links(a))[provider];
        if(live?.id!==grant.id||live.reconnect||revoked.has(grant.id))throw fail('MAIL_CHANGED');
        await guard(a);
        const stillCurrent=()=>present(a)&&!signal.aborted&&!revoked.has(grant.id);
        if(!stillCurrent())throw fail('MAIL_CHANGED');
        if(await vault.appendPage(id,taskId,provider,expected,next,stillCurrent,asOf,()=>guard(a)))changed();
        return {ok:true};
      });
    }finally{
      const active=inUse.get(grant.id);active?.delete(controller);if(!active?.size)inUse.delete(grant.id);
    }
  }
  async function moreMail(a,taskId,provider,expected){
    try{
      await guard(a);
      if(!goodId(taskId)||!providers.includes(provider)||!Number.isSafeInteger(expected)||expected<0)throw fail('MAIL_NOT_FOUND');
      const key=member(a)+'/'+taskId+'/'+provider,active=pages.get(key);
      if(active&&same(a,active.account)){
        if(active.expected===expected)return await active.done;
        if(expected>active.expected)throw fail('MAIL_CHANGED');
        await active.done.catch(()=>{});
        return await moreMail(a,taskId,provider,expected);
      }
      const op={account:a,expected,controller:new AbortController()};
      pages.set(key,op);
      op.done=readPage(a,taskId,provider,expected,op.controller).finally(()=>{if(pages.get(key)===op)pages.delete(key);});
      return await op.done;
    }catch(e){return problem(e);}
  }
  // 자동 답장 비서의 읽기 전용 받은편지함 확인. 보내거나 고치거나 지우지 않고 저장도 하지 않는다.
  // item.id는 조회마다 새로 짓는 번호라 같은 메일을 알아보지 못한다. 메일함이 준 번호(Gmail sourceId, Outlook graphId)를 쓴다.
  // knownIds에 든 메일은 건너뛰고, 모자라면 메일함마다 다섯 쪽까지 읽어 처음 보는 문의를 limit건까지 모은다.
  // deprioritizeIds는 앞서 쓰지 못해 다시 볼 문의다. 처음 보는 문의를 앞에 두고 남는 자리에만 싣는다.
  // {items, failed}를 준다. failed는 다 읽지 못한 메일함이다. 건수를 채우지 못했는데 읽지 않은 쪽이 남았으면 more:true를 더한다.
  // 메일함마다 제한 시간(inboxMs)이 있어, 느린 메일함 하나가 다른 메일함에서 읽은 문의를 버리게 하지 않는다.
  async function recentInbox(a,{after='',limit=5,knownIds=[],deprioritizeIds=[],signal}={}){
    await guard(a);
    const cap=Number.isInteger(limit)?Math.max(0,Math.min(limit,20)):5;
    const version=bindingState(member(a)),startGen=version.id,selected=await bindings(a),conf=await clients(),out=[],failed=[];
    const known=new Set(knownIds),later=new Set(deprioritizeIds),asOf=new Date().toISOString();
    let read=0,more=false;
    for(const b of selected){
      const use=new AbortController(),limited=new AbortController();
      const stop=AbortSignal.any([use.signal,limited.signal,version.controller.signal,...(signal?[signal]:[])]);
      if(!inUse.has(b.id))inUse.set(b.id,new Set());
      inUse.get(b.id).add(use);
      const timer=setTimeout(()=>limited.abort(),inboxMs);
      let onStop;
      const stopped=new Promise((_,reject)=>{onStop=()=>reject(fail('CANCELLED'));stop.addEventListener('abort',onStop,{once:true});});
      stopped.catch(()=>{});
      const readBox=async()=>{
        checkSignal(stop);
        const {access,address}=await refreshed(a,b,conf[b.provider],stop);
        let cursor=null,fresh=0;
        const previousItems=[];
        for(let page=0;page<5;page++){
          const result=await search({provider:b.provider,address,access,fetch,signal:stop,asOf,replyTo:true,...(cursor!=null?{cursor,previousItems}:{}),
            plan:{terms:[],from:'',after,before:'',folder:'inbox',provider:'all',attachment:''}});
          checkSignal(stop);
          await getGrant(a,b,conf[b.provider]);
          checkSignal(stop);
          if(!page)read++;
          const items=Array.isArray(result?.items)?result.items:[];
          previousItems.push(...items);
          for(const item of items){
            const sender=inboxSender(item.from),externalId=b.provider+':'+(item.sourceId||item.graphId||item.id);
            if(known.has(externalId)||!sender.address||sender.address===address.toLowerCase()||AUTOMATED.test(sender.address.split('@')[0]))continue;
            known.add(externalId);if(!later.has(externalId))fresh++;
            const reply=replyAddress(item.replyTo);
            out.push({externalId,sender:sender.text,...(reply&&reply!==sender.address&&reply!==address.toLowerCase()?{replyTo:reply}:{}),subject:item.subject||'',incomingText:item.snippet||item.subject||'',receivedAt:item.date||null});
          }
          if(result?.code){failed.push({provider:b.provider,code:problem({code:result.code}).code});break;}
          if(fresh>=cap||result?.more!==true||result.cursor==null)break;
          if(page===4)more=true;
          cursor=result.cursor;
        }
      };
      try{
        if(stop.aborted)onStop();
        await Promise.race([readBox(),stopped]);
      }catch(e){
        if(signal?.aborted)throw fail('CANCELLED');
        if(use.signal.aborted||version.controller.signal.aborted)throw fail('MAIL_CHANGED');
        if(['NOT_ALLOWED','AUTH_CHANGED','MAIL_CHANGED'].includes(e.code))throw e;
        failed.push({provider:b.provider,code:limited.signal.aborted?'MAIL_TIMEOUT':problem(e).code});
      }finally{clearTimeout(timer);stop.removeEventListener('abort',onStop);const set=inUse.get(b.id);set?.delete(use);if(!set?.size)inUse.delete(b.id);}
    }
    // 한 메일함이 실패해도 읽은 메일함의 문의는 돌려준다. 하나도 읽지 못하면 「새 문의 없음」으로 답하지 않는다
    if(!read&&failed.length)throw fail(failed[0].code);
    await guard(a);
    // 마지막 확인을 기다리는 동안 멈췄거나 메일함 연결이 바뀌었으면 읽은 글을 넘기지 않는다
    if(signal?.aborted)throw fail('CANCELLED');
    if(!atGeneration(member(a),startGen)||selected.some(b=>revoked.has(b.id)))throw fail('MAIL_CHANGED');
    const again=x=>+later.has(x.externalId);
    const filled=out.filter(x=>!again(x)).length>=cap;
    return {items:out.sort((x,y)=>again(x)-again(y)||(Date.parse(y.receivedAt)||0)-(Date.parse(x.receivedAt)||0)).slice(0,cap),failed,...(more&&!filled?{more:true}:{})};
  }
  // 보고는 답장용 recentInbox와 달리 자동 메일과 보낸 편지도 읽는다.
  // 이 손잡이는 본체 안에서만 쓰며 연결이 바뀌면 새 계정으로 넘어가지 않는다.
  async function briefScope(a){
    const version=bindingState(member(a)), selected=await bindings(a,true);
    const current=()=>present(a)&&!version.controller.signal.aborted&&selected.every(b=>!revoked.has(b.id));
    const check=()=>{if(!current())throw fail('MAIL_CHANGED');};
    check();
    if(selected.some(b=>!goodId(b.reportId)))throw fail('MAIL_STORAGE');
    const key=JSON.stringify(selected.map(b=>[b.provider,b.reportId]));
    async function collect({after,before,asOf,mode,since,files=false}){
      if(!selected.length)throw fail('MAIL_CONNECT');
      const conf=await clients();
      check();
      const groups=await Promise.all(selected.map(async b=>{
        const {provider}=b, stop=AbortSignal.any([version.controller.signal,AbortSignal.timeout(inboxMs)]);
        let login;
        try{login=await refreshed(a,b,conf[provider],stop);}
        catch(e){
          check();
          if(['NOT_ALLOWED','AUTH_CHANGED','MAIL_CHANGED'].includes(e.code))throw e;
          return [{provider,folder:'all',items:[],error:problem(e).code}];
        }
        const history=mode==='history'&&provider==='gmail'&&!!before;
        const pair=await Promise.all(['inbox','sent'].map(async folder=>{
          // Only seed old outgoing messages. Read replies (including archived
          // ones) by following those conversations through the report time.
          if(history&&folder==='inbox')return {provider,folder,items:[]};
          const items=[];
          let cursor=null;
          const plan={terms:[],from:'',after,before,folder,provider:'all',attachment:''};
          if(mode==='urgent'&&Number.isSafeInteger(since))plan.since=since;
          try{
            for(let page=0;page<6;page++){
              check();checkSignal(stop);
              await getGrant(a,b,conf[provider]);
              const result=await search({provider,...login,fetch,signal:stop,plan,asOf,brief:true,replyTo:folder==='inbox',cursor,previousItems:items});
              await getGrant(a,b,conf[provider]);
              check();
              for(const m of result.items){
                const sender=inboxSender(m.from),reply=replyAddress(m.replyTo);
                const ours=login.address.toLowerCase(), source=m.sourceId||m.graphId;
                const canReply=folder==='inbox'&&sender.address&&sender.address!==ours&&!AUTOMATED.test(sender.address.split('@')[0])
                  &&(!m.replyTo||reply&&reply!==ours)&&source&&source.length<280;
                items.push({...m,provider,folder,address:login.address,canOpen:!!sourceUrl(provider,login.address,m),
                  inquiry:canReply?{externalId:provider+':'+source,sender:sender.text,subject:m.subject,incomingText:m.snippet||m.subject,
                    ...(reply&&reply!==sender.address?{replyTo:reply}:{})}:null});
              }
              if(result.code)return {provider,folder,items,error:result.code};
              if(!result.more)return {provider,folder,items};
              if(!result.cursor)break;
              cursor=result.cursor;
            }
            return {provider,folder,items,error:'MAIL_LIMIT'};
          }catch(e){
            check();
            if(['NOT_ALLOWED','AUTH_CHANGED','MAIL_CHANGED'].includes(e.code))throw e;
            return {provider,folder,items,error:stop.aborted?'MAIL_TIMEOUT':problem(e).code};
          }
        }));
        if(mode==='urgent'&&Number.isSafeInteger(since)){
          // 긴급 검사 때는 새 수신이 있는 대화만 본문을 대조한다.
          const threads=new Set(pair[0].items.filter(m=>Date.parse(m.date)>=since).map(m=>m.thread));
          for(const g of pair)g.items=g.items.filter(m=>threads.has(m.thread));
        }
        if(history||!before && ['all','urgent','reply'].includes(mode)){
          await getGrant(a,b,conf[provider]);check();
          const bodyMs=provider==='gmail'?inboxMs+90_000:inboxMs;
          const bodyStop=AbortSignal.any([version.controller.signal,AbortSignal.timeout(bodyMs)]);
          const recheck=async()=>{await guard(a);check();await getGrant(a,b,conf[provider]);check();};
          await readOriginals({groups:pair,provider,access:login.access,fetch,check,recheck,signal:bodyStop,plan:{after,before:history?'':before,asOf,...(mode==='urgent'&&Number.isSafeInteger(since)?{since}:{})},
            ...(files&&provider==='gmail'&&(mode==='all'||mode==='urgent'&&Number.isSafeInteger(since))?{files:true}:{})});
          await getGrant(a,b,conf[provider]);check();
        }
        return pair;
      }));
      await guard(a);check();
      const all=groups.flat();
      if(all.every(g=>g.error&&!g.items.length))throw fail(all[0].error||'MAIL_NETWORK');
      return all;
    }
    async function open(item){
      const b=selected.find(x=>x.provider===item.provider);
      if(!b)throw fail('MAIL_CHANGED');
      const grant=await getGrant(a,b,(await clients())[b.provider]);
      const url=sourceUrl(b.provider,grant.address,item);
      if(!url)throw fail('MAIL_NOT_FOUND');
      await guard(a);check();await openExternal(url);
    }
    return {key,connected:selected.length>0,current,collect,open,singleGmail:selected.length===1&&selected[0].provider==='gmail'};
  }
  async function openResult(a,taskId,itemId){
    try{
      await guard(a);if(!goodId(taskId)||!goodId(itemId))throw fail('MAIL_NOT_FOUND');
      const receipt=await vault.read(member(a),taskId);await guard(a);
      for(const g of receipt?.groups||[]){
        const item=g.items.find(i=>i.id===itemId);if(!item)continue;
        const url=sourceUrl(g.provider,g.address,item);if(!url)throw fail('MAIL_NOT_FOUND');
        if(!present(a))throw fail('AUTH_CHANGED');await openExternal(url);return {ok:true};
      }
      throw fail('MAIL_NOT_FOUND');
    }catch(e){return problem(e);}
  }
  function accountChanged(next){
    for(const operations of [pending,pages])for(const op of operations.values())if(!same(next,op.account))op.controller.abort();
  }
  return {vault,snapshot,connect,disconnect,bindings,generation,atGeneration,run,recentInbox,briefScope,openResult,moreMail,valid,accountChanged,close(){closed=true;accountChanged(null);}};
}
module.exports={createOfficeMail,visibleReceipt,summary};
