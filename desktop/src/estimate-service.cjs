'use strict';

const {randomUUID,createHash}=require('node:crypto');
const { EXCERPT_INDEX_VERSION, compactMessage, fault, textValue } = require('./estimate-domain.cjs');
const { openVault, secureAvailable, mailboxId } = require('./estimate-store.cjs');
const { authorize, tokenRequest } = require('./estimate-auth.cjs');
const { createGmailApi, scanGmail, readOriginal:readGmailOriginal } = require('./estimate-gmail.cjs');
const { LIMIT, encodeRfc2822 } = require('./mail-letter.cjs');

const providers=['gmail','naver','outlook'];
const knownFailure = new Set(['VALUE','MISSING','STALE','AUTH','CANCELLED','SECURE_STORAGE','READ','CONFIG','MAIL_AUTH','MAIL_PROVIDER','MAIL_SHAPE','MAIL_FOLDER','MAIL_CHANGING','MAIL_NETWORK','MAIL_TIMEOUT','MAIL_TLS','MAIL_LIMIT','MAIL_LINK','BUSY','AUTH_CHANGED',
  'ANSWERED','CHANGED','UNSURE','ALREADY','NO_ADDRESS','FIRST','UNREAD','MAIL_SLOW','CLOSED','EARLIER']);
function publicProblem(error){
  if(knownFailure.has(error?.code))return {ok:false,code:error.code,message:textValue(error.message,260)};
  return {ok:false,code:'TEMPORARY',message:'업무 메일 작업을 마치지 못했어요. 연결 상태를 확인하고 다시 시도해 주세요.'};
}
function createEstimateService({root,owner,safe,isCurrent,commitWrite,readConfig,openExternal,onChange=()=>{},fetcher=fetch,
  makeVault=openVault,oauth=authorize,refresh=tokenRequest,gmailApi=createGmailApi,gmailScan=scanGmail,
  naver, outlook, smtp, now=Date.now, wait=60000}) {
  const lifetime=new AbortController(),active=new Map();
  const disconnected=new Map(),connections=new Map();
  let receiptRead=null;
  let connectionRevision=0;
  let snapshotSequence=0;
  let selectedThreadIds=[];
  let vault,limit=200,configuration,started=false,connecting=false;
  const naverTools=()=>naver||require('./estimate-naver.cjs');
  const outlookTools=()=>outlook||require('./estimate-outlook.cjs');
  const unchanged=()=>{
    if(lifetime.signal.aborted||!isCurrent())throw fault('AUTH_CHANGED','로그인이 바뀌어 기존 요청을 중단했어요.');
  };
  function database(){unchanged();return vault ||= makeVault({root,owner,safe,now,checkWrite:unchanged,commitWrite});}
  function connection(id) {
    if(!connections.has(id))connections.set(id,{abort:new AbortController(),tokens:null,updating:null});
    return connections.get(id);
  }
  function invalidateConnection(id){
    const current=connections.get(id);if(current)current.abort.abort();
    connections.delete(id);
    if(receiptRead?.boxId===id)receiptRead=null;
  }
  function accessFor(box,settings) {
    const slot=connection(box.id), signal=AbortSignal.any([slot.abort.signal,lifetime.signal]);
    return async (force=false)=>{
      unchanged();signal.throwIfAborted();
      if(!force&&slot.tokens?.expiresAt>now()+45000)return slot.tokens.accessToken;
      if(!slot.updating)slot.updating=(async()=>{
        const store=database(),current=store.boxById(box.id);
        if(!current)throw fault('CANCELLED','메일 연결이 끝났어요.');
        const token=await refresh(box.provider,settings[box.provider],{grant_type:'refresh_token',refresh_token:current.credential.refresh},fetcher,signal);
        unchanged();signal.throwIfAborted();
        if(token.refresh)store.updateBox(box.id,value=>{value.credential={refresh:token.refresh};});
        slot.tokens=token;return token.accessToken;
      })().finally(()=>{slot.updating=null;});
      return slot.updating;
    };
  }
  async function config(){
    if(!configuration || configuration.warning){
      try{configuration=await readConfig();}
      catch(error){
        if(error?.code!=='CONFIG')throw error;
        configuration={warning:'Gmail과 Outlook의 연결 설정 파일을 읽지 못했어요. 네이버와 저장한 작업은 사용할 수 있어요.'};
      }
    }
    unchanged();return configuration;
  }
  function capabilities(settings){
    const available=secureAvailable(safe);
    const readyProviders=available?providers.filter(p=>p==='naver'||settings[p]):[];
    return {providers,readyProviders,connect:readyProviders.length>0,import:false,
      connectionNote:available?(settings.warning||'네이버는 IMAP 앱 비밀번호로 연결해요. Gmail과 Outlook은 솔리오 전용 앱 연결 설정이 필요해요.'):'이 기기의 보호 저장소를 사용할 수 없어요.'};
  }
  async function snapshot(selection){
    try {
      if(selection!==undefined){
        if(!Array.isArray(selection)||selection.length>2||!selection.every(id=>typeof id==='string'&&id.length>0&&id.length<=256)){
          throw fault('VALUE','선택한 문의를 다시 열어 주세요.');
        }
        const next=[...new Set(selection)];
        if(next.length!==selectedThreadIds.length || next.some(id=>!selectedThreadIds.includes(id)))receiptRead=null;
        selectedThreadIds=next;
      }
      const selected=selectedThreadIds,sequence=++snapshotSequence;
      const settings=await config(), data=database().snapshot(capabilities(settings),limit,selected);
      for(const thread of [...(data.threads || []),...(data.selectedThreads || [])]){
        const proof=receiptRead;
        if(thread.needsReceiptReview && proof?.token && proof.threadId===thread.id && proof.evidenceId===thread.evidenceId && proof.boxId===thread.boxId &&
           connections.get(proof.boxId)===proof.slot)thread.receiptToken=proof.token;
      }
      data.snapshotSequence=sequence;
      return {ok:true,data};
    }
    catch(error){return publicProblem(error);}
  }
  const changed=()=>{if(isCurrent()&&!lifetime.signal.aborted)onChange();};
  function stopScan(id){
    const task=active.get(id);
    active.delete(id);
    task?.abort.abort();
  }
  // 훑기 하나를 시작하고, 끝나면 까닭(문제)이나 null을 준다. 이미 도는 중이면 그것이 끝나기를 준다
  function start(id) {
    unchanged();
    if(active.has(id))return active.get(id).done;
    const store=database(),box=store.boxById(id);
    if(!box)return;
    if(box.cursor && box.excerptIndexVersion!==EXCERPT_INDEX_VERSION){
      box.previousGeneration=Number(box.cursor.generation)||0;
      box.cursor=null;
    }
    const abort=new AbortController(),signal=AbortSignal.any([abort.signal,lifetime.signal]),task={abort};
    active.set(id,task);
    const check=()=>{unchanged();signal.throwIfAborted();if(!store.boxById(id))throw fault('CANCELLED','메일 연결이 끝났어요.');};
    const commit=async part=>{check();store.commit(id,part);changed();};
    return task.done=(async()=>{
      try {
        store.updateBox(id,b=>{b.phase='scanning';b.startedAt=now();b.detail='업무 메일을 확인하고 있어요.';});changed();
        if(box.provider==='naver'){
          const commitPages=store.commitPages && !box.completedAt
            ? async pages=>{check();store.commitPages(id,pages);changed();}
            : undefined;
          await naverTools().scanNaver({box,credential:box.credential,commit,commitPages,signal});
        } else {
          const settings=await config();
          if(!settings[box.provider]) throw fault('CONFIG','이 메일 서비스의 앱 연결 설정이 필요해요.');
          const access=accessFor(box,settings);
          if(box.provider==='gmail')await gmailScan({box,api:gmailApi({access,fetcher,signal,background:true}),commit,signal});
          else await outlookTools().scanOutlook({box,access,commit,signal,fetcher});
        }
        return null;
      } catch(error){
        const problem=publicProblem(error);
        if(!signal.aborted&&isCurrent()&&!lifetime.signal.aborted){
          try{store.updateBox(id,b=>{
            b.phase='partial';b.problem=problem.code;b.detail='일부만 확인했어요. '+problem.message;
            if(problem.code==='MAIL_AUTH')b.refused={n:(b.refused?.n||0)+1,at:now()};
          });}catch{}
        }
        return problem;
      } finally {if(active.get(id)===task)active.delete(id);changed();}
    })();
  }
  async function connect(input){
    const provider=input?.provider||'gmail';
    if(!providers.includes(provider))throw fault('VALUE','메일 서비스를 선택해 주세요.');
    // 설정을 읽기 전에 순번을 적는다. 읽는 사이에 해제한 메일함을 이 요청이 되살리지 않게 한다(0.5.8 검수 GPT-O).
    const consentRevision=connectionRevision;
    const store=database(),settings=await config(),signal=lifetime.signal;
    if(connecting)throw fault('BUSY','다른 메일 연결을 먼저 마쳐 주세요.');
    connecting=true;
    try {
      let label,subject,credential;
      if(provider==='naver'){
        const address=textValue(input.address,254).toLowerCase();
        if(!/^[a-z0-9._-]{1,64}@naver\.com$/.test(address)||typeof input.password!=='string'||!input.password||input.password.length>256)throw fault('VALUE','네이버 메일 주소와 앱 비밀번호를 확인해 주세요.');
        const verified=await naverTools().verifyNaver({address,password:input.password,signal});
        unchanged();
        if(String(verified?.address).toLowerCase()!==address)throw fault('MAIL_AUTH','선택한 네이버 업무 메일을 확인하지 못했어요.');
        label=address;subject=address;credential={address,password:input.password};
      } else {
        if(!settings[provider])throw fault('CONFIG',(provider==='gmail'?'Gmail':'Outlook')+' 연결을 위한 솔리오 앱 등록이 필요해요.');
        const token=await oauth({provider,client:settings[provider],openExternal,fetcher,signal});
        unchanged();
        const access=()=>token.accessToken;
        if(provider==='gmail'){
          const info=await gmailApi({access,fetcher,signal}).profile();
          label=String(info.emailAddress||'').toLowerCase();subject=label;
        }else{
          const info=await outlookTools().outlookProfile({access,fetcher,signal});
          label=String(info.address||'').toLowerCase();subject=String(info.subject||'');
        }
        if(!/^[^\s@]+@[^\s@]+$/.test(label)||!subject||subject.length>320)throw fault('MAIL_AUTH','등록할 업무 메일의 주소를 확인하지 못했어요.');
        credential={refresh:token.refresh};
      }
      unchanged();
      const previousId=mailboxId(provider,subject);
      if((disconnected.get(previousId)||0)>consentRevision)throw fault('CANCELLED','메일함을 연결 해제해서 이전 연결 요청을 취소했어요.');
      invalidateConnection(previousId);
      stopScan(previousId);
      const id=store.register({provider,label,subject,credential});
      start(id);
    } finally {connecting=false;}
  }
  async function openMessage(name,input) {
    const target=database().originalTarget(input);
    const {box,ref}=target;
    const confirming=name==='confirmReceipt',previous=receiptRead;
    if(confirming && (!target.checkReceipt || !previous?.token || previous.threadId!==input.threadId ||
      previous.evidenceId!==input.evidenceId || previous.token!==input.receiptToken || connections.get(box.id)!==previous.slot)){
      throw fault('STALE','현재 보낸 원문을 먼저 열어 확인해 주세요.');
    }
    // This window displays one original. A later open or a changed selection supersedes its proof.
    receiptRead=null;
    let read;
    if(target.checkReceipt) {
      read={threadId:input.threadId,boxId:box.id,evidenceId:input.evidenceId,slot:connection(box.id),token:null};
      receiptRead=read;
    }
    if(previous?.token)changed();
    function latest() {
      unchanged();
      if(read && receiptRead!==read)throw fault('STALE','다시 연 원문을 확인해 주세요.');
    }
    if(name!=='readOriginal' && !confirming){
      const url=name==='openMailbox'?target.home:target.web;
      if(!url)throw fault('MISSING','이 메일은 솔리오에서 원문을 열어 주세요.');
      await openExternal(url);
      latest();
      if(name!=='openOriginal' || !read)return {ok:true};
      // A web sign-in page cannot confirm this reply. Show the same original in the app.
    }
    if(!ref)throw fault('STALE','메일함을 갱신한 뒤 원문을 열어 주세요.');
    const signal=AbortSignal.any([lifetime.signal,connection(box.id).abort.signal]);
    let body;
    try{
      if(box.provider==='naver')body=await naverTools().readOriginal({box,ref,signal});
      else{
        const settings=await config();
        if(!settings[box.provider])throw fault('CONFIG','메일 서비스의 연결 설정이 필요해요.');
        const access=accessFor(box,settings);
        body=box.provider==='gmail'?await readGmailOriginal({box,ref,api:gmailApi({access,fetcher,signal})})
          :await outlookTools().readOriginal({box,ref,access,fetcher,signal});
      }
    }catch(error){
      if(signal.aborted)throw fault('CANCELLED','메일 연결이 끝났어요.');
      latest();
      if(error.code==='STALE' || error.httpStatus===404){
        unchanged();
        if(database().invalidateOriginal(input,target)){
          stopScan(box.id);
          changed();
        }
        throw fault('STALE','메일이 이동했거나 삭제됐어요. 메일함을 갱신해 주세요.');
      }
      throw error;
    }
    latest();signal.throwIfAborted();
    const current=database().originalTarget(input);
    if(JSON.stringify(current.ref)!==JSON.stringify(ref))throw fault('STALE','메일 위치가 바뀌었어요. 다시 열어 주세요.');
    const text=textValue(body?.text,128000);
    if(!text)throw fault('READ','표시할 글 본문이 없어요. 원래 메일함을 확인해 주세요.');
    const identity=input.readId ? {readId:input.readId} : {evidenceId:input.evidenceId};
    const partial=Boolean(body.partial||body.text.length>128000);
    let receiptToken;
    if(read && current.checkReceipt && !partial && input.evidenceId){
      const fresh=compactMessage({text,subject:current.subject,outgoing:true},value=>createHash('sha256').update(value).digest('hex'));
      const bodyDigest=createHash('sha256').update(text).digest('hex');
      if(fresh.signals.checkReceipt && !fresh.signals.statedQuoteTerms &&
         Boolean(fresh.signals.termReview)===Boolean(current.needsTermsReview) && fresh.signals.reading.stamp===current.receiptStamp &&
         (!confirming || previous.bodyDigest===bodyDigest)){
        if(confirming){
          database().confirmReceipt(input);
          receiptRead=null;
          changed();
          return {ok:true};
        }
        receiptToken=randomUUID();
        read.token=receiptToken;
        read.bodyDigest=bodyDigest;
        changed();
      }else if(database().invalidateOriginal(input,current)){
        stopScan(box.id);
        changed();start(box.id);
      }
    }
    if(confirming)throw fault('STALE','보낸 메일의 원문 전체를 다시 열고 확인해 주세요.');
    return {ok:true,...(receiptToken ? {receiptToken} : {}),original:{threadId:input.threadId,...identity,subject:current.subject,text,partial}};
  }
  async function action(name,input={}){
    try {
      unchanged();
      if(!input||typeof input!=='object'||Array.isArray(input))throw fault('VALUE','입력을 확인해 주세요.');
      if(name==='connect')await connect(input);
      // auto: 5분마다 스스로 하는 확인. 비밀번호가 거절된 메일함에 거듭 로그인하면 메일 서비스가 계정을 잠글 수 있어 한 시간에 한 번만 다시 본다
      else if(name==='scan')for(const box of database().boxes()){
        if(input.auto===true&&box.problem==='MAIL_AUTH'&&box.refused?.n>1&&now()-box.refused.at<60*60*1000)continue;
        start(box.id);
      }
      else if(name==='more')limit+=200;
      else if(['openOriginal','openMailbox','readOriginal'].includes(name))return await openMessage(name,input);
      else if(['handoff','quote','mark','reopen'].includes(name)&&(typeof input.evidenceId!=='string'||!input.evidenceId)) {
        throw fault('STALE','대화를 다시 열고 현재 내용을 확인해 주세요.');
      }
      else if(name==='confirmReceipt'){
        await openMessage(name,input);
      }
      else if(name==='disconnect'){
        if(typeof input.id!=='string'||input.confirm!==true)throw fault('VALUE','연결을 해제할 메일함을 확인해 주세요.');
        const store=database();if(!store.boxById(input.id))throw fault('MISSING','메일함을 찾지 못했어요.');
        disconnected.set(input.id,++connectionRevision);
        invalidateConnection(input.id);
        stopScan(input.id);store.forget(input.id);changed();
      } else if (name === 'repeatPreview') {
        return { ok: true, preview: database().runAction(name,input) };
      } else database().runAction(name,input);
      return await snapshot();
    } catch(error){return publicProblem(error);}
  }
  // 누르기 전에 돌던 훑기는 그 대화를 이미 지나갔을 수 있다. 끝나기를 기다렸다가 새로 돌아 끝까지 읽은 것만 인정한다.
  // 기다리는 사이 늦었거나 되돌리셨으면(goOn이 던진다) 새로 돌지 않는다. 아무도 기다리지 않는 훑기다
  async function reread(id,goOn){
    await active.get(id)?.done;
    goOn();
    const problem=await start(id);
    if(problem)throw Object.assign(fault(problem.code,problem.message),{later:['MAIL_NETWORK','MAIL_TIMEOUT','MAIL_LIMIT'].includes(problem.code)});
    if(!database().boxById(id)?.settled)throw fault('UNREAD','보낸메일함을 끝까지 읽지 못했어요. 원래 메일함에서 확인해 주세요.');
  }
  // 네이버 답장 한 통을 넘기고 끝을 장부에 적는다. 넘기기 전에 잠깐 끊긴 것만 queued로 두어 다시 해 볼 수 있게 한다
  async function send({token,text,fromName}){
    const {outbox,boxById}=database(),{boxId,...letter}=outbox.letter(token),box=boxById(boxId);
    if(box?.provider!=='naver')throw fault('MAIL_PROVIDER','이 메일함의 답장은 공식 발송 연결로 보내요.');
    const {address,password}=box.credential;
    let data,begun=false,stopped='';
    // 편지로 지을 수 없는 글이면 나가지 않은 것으로 끝을 적는다. 적지 않으면 「보내는 중」으로 남는다
    try{data=encodeRfc2822({...letter,body:text,fromName,most:LIMIT.letter,date:now()});}
    catch(error){return outbox.finish(token,{state:'failed',code:error.code});}
    const result=await (smtp||require('./estimate-smtp.cjs').deliver)({account:{user:address.split('@')[0],password},from:letter.from,to:letter.to,data,
      signal:AbortSignal.any([lifetime.signal,connection(boxId).abort.signal]),
      beforeData(){try{outbox.begin(token);begun=true;}catch(error){stopped=error.code;throw error;}}});
    const code=stopped||result.code||'';
    if(result.state==='failed'&&result.later&&!begun)return {state:'queued',code};
    return outbox.finish(token,{state:result.state,code});
  }
  /* 오늘 목록의 답장. 본체만 부른다(견적 비서 창이 부를 수 있는 동작에는 없다). 누른 답장 하나는 token으로 가리킨다
       list    답할 대화와 받는 곳, 거기 적힌 답장
       queue   보내기를 눌렀다          check   새로 훑어 지금도 보내도 되는지 본다        cancel  되돌린다
       send    네이버로 보낸다. 줄 끝의 견적 주소까지 붙은 글(text)을 받는다. 답은 {state: sent | failed | unknown | queued}이고 queued는 잠시 뒤 다시 할 만한 실패다
       draft   고쳐 적는 글과 적어 주신 값을 남긴다          where   브라우저로 열 메일함(home)과 그 메일(web)의 주소. id를 주면 그 답장의 메일함이다
       quote   답장과 함께 적은 견적을 본체가 거두거나 되살린 것을 적는다
       letter  begin  finish   본체의 공식 발송(Gmail, Outlook)이 보낼 값을 받고, 넘기기 바로 앞과 끝을 적는다. finish에 state가 없으면 보내기를 그만둔 것이고, 장부가 정한 상태를 돌려준다
       settle  보냈는지 모르는 것을 정한다 */
  async function reply(op,input={}){
    try{
      unchanged();
      const {outbox}=database();
      let out;
      if(op==='list')return {ok:true,data:outbox.list()};
      if(op==='draft'){outbox.draft(input);return {ok:true};}
      if(op==='where'){
        const store=database(),{home,web}=input.id ? {home:store.homeOf(outbox.boxOf(input.id)),web:''} : store.originalTarget({threadId:input.threadId,evidenceId:input.evidenceId});
        return {ok:true,home,web};
      }
      if(op==='quote'){outbox.quote(input);return {ok:true};}
      if(op==='queue')out=outbox.queue(input);
      else if(op==='cancel')outbox.cancel(input.token);
      else if(op==='settle')out=outbox.settle(input.id,input.went===true);
      else if(op==='letter')return {ok:true,letter:outbox.letter(input.token)};
      else if(op==='begin')outbox.begin(input.token);
      else if(op==='finish')out=outbox.finish(input.token,input);
      else if(op==='check'){
        const {boxId}=outbox.letter(input.token),late=new AbortController();
        const slow=()=>fault('MAIL_SLOW','메일함을 다 확인하지 못했어요.');
        try{
          await Promise.race([reread(boxId,()=>{if(late.signal.aborted)throw slow();outbox.letter(input.token);}),
            require('node:timers/promises').setTimeout(wait,undefined,{signal:late.signal}).then(()=>{throw slow();})]);
        }finally{late.abort();}
        unchanged();
        outbox.check(input.token);
      }
      else if(op==='send')out=await send(input);
      else throw fault('VALUE','입력을 확인해 주세요.');
      changed();
      return {ok:true,...out};
    }catch(error){return {...publicProblem(error),...(error?.later?{later:true}:{})};}
  }
  async function opened(){
    if(started)return;started=true;
    try {await config();for(const box of database().boxes())start(box.id);}
    catch { /* snapshot carries the connection or vault error back to the user. */ }
  }
  function close(){
    receiptRead=null;lifetime.abort();for(const task of active.values())task.abort.abort();active.clear();
    for(const id of connections.keys())invalidateConnection(id);
    if(vault){vault.close();vault=null;}
  }
  return {snapshot,action,reply,opened,close};
}
module.exports={createEstimateService,publicProblem};
