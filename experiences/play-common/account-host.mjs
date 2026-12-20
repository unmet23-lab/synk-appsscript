import {PLAY_SCOPE,PLAY_WALLET_KEY,emptyPlayState,validatePlayState,validatePlayValue,isPlayRecordKey,readLegacyPlay} from './play-data.mjs';

const error=(code,message)=>Object.assign(new Error(message||code),{code});
const clone=value=>JSON.parse(JSON.stringify(value));
const terminal=new Set(['UNAUTHORIZED','AUTH_REQUIRED','AUTH_SESSION_MISSING','SESSION_REVOKED','ACCOUNT_UNAVAILABLE','PRODUCT_FORBIDDEN','PLAY_ACCOUNT_MISMATCH','ACCOUNT_CHANGED','PLAY_SESSION_ENDED']);
// Only explicit command rejection is final. Network, capacity, authorization and
// conflicting progress failures must retain their retry/choice semantics.
const rejectedCommands=new Set(['INVALID_PLAY_COMMAND','INVALID_PLAY_REQUEST','INVALID_JSON','JSON_REQUIRED','PAYLOAD_TOO_LARGE','PLAY_DATA_TOO_LARGE','COMMAND_ID_CONFLICT','INVALID_PLAY_STATE']);
// A server without a record key answers 400 INVALID_PLAY_STATE and resending cannot change that.
// This host also names a malformed acknowledgement INVALID_PLAY_STATE (that one may follow a commit),
// so only the server's 400 for the command itself counts as a rejection.
const rejection=cause=>rejectedCommands.has(cause?.code)&&(cause.code!=='INVALID_PLAY_STATE'||cause.status===400);
// The record keys the server says it accepts, from its latest success response (4-7 GF1). An older
// server sends no list, and a list that is not all key names counts as none: null, never a guess.
// Records only their own window may choose, because a plain choice would drop what only the side not chosen holds:
// the drama's life record (My Seoul Drama folds its season facts when choosing; play-data.mjs lists the key).
const FOLDED_KEYS=new Set(['synk.life-korean.progress.v1']);
const readRecordKeys=value=>Array.isArray(value)&&value.every(key=>typeof key==='string'&&key.length>0&&key.length<=200)?Object.freeze([...value]):null;
/** Authenticated WORLD owns this host; iframe games receive methods, never credentials. */
export function createWorldPlayHost({accountId,client,guard,onStatus=()=>{},storage=globalThis.localStorage,locks=globalThis.navigator?.locks,uuid=()=>crypto.randomUUID(),now=Date.now}){
  if(typeof accountId!=='string'||!accountId||typeof guard!=='function'||typeof client?.load!=='function'||typeof client?.mutate!=='function')throw TypeError('Verified WORLD play account required');
  const prefix=`synk.play.account.v1:${encodeURIComponent(accountId)}:pending:`,rejectedPrefix=`synk.play.account.v1:${encodeURIComponent(accountId)}:rejected:`,listeners=new Set(),waitingWallets=new Map(),discarded=new Map();
  let stopped=false,loaded=false,revision=0,state=emptyPlayState(),phase='loading',lastError=null,inflight=null,timer=null,initial=null,recordKeys=null;
  function check(){guard();if(stopped)throw error('PLAY_SESSION_ENDED','로그인이 끝나 이 계정에 게임 기록을 저장할 수 없어요.');}
  function pending(){
    check();const result=[];
    for(let i=0;i<storage.length;i++){const key=storage.key(i);if(!key?.startsWith(prefix))continue;
      let value;try{value=JSON.parse(storage.getItem(key));}catch{throw error('PLAY_PENDING_UNREADABLE','저장을 기다리던 기록을 읽지 못했어요. 그 기록은 지우지 않았어요.');}
      if(value?.accountId!==accountId||key!==prefix+value?.body?.id||!Number.isSafeInteger(value.at))throw error('PLAY_PENDING_UNREADABLE');
      result.push(value);
    }
    return result.sort((a,b)=>a.at-b.at||a.body.id.localeCompare(b.body.id));
  }
  function legacy(){try{return readLegacyPlay(storage);}catch{return null;}}
  function hasLegacy(){const old=legacy();return !!old&&(Object.keys(old.records).length>0||old.wallet.totalEarned>0||old.wallet.owned.length>emptyPlayState().wallet.owned.length);}
  function rejectionCount(){let count=0;for(let i=0;i<storage.length;i++)if(storage.key(i)?.startsWith(rejectedPrefix))count++;return count;}
  function rejectedError(id){const raw=storage.getItem(rejectedPrefix+id);if(!raw)return null;const value=JSON.parse(raw);if(value.accountId!==accountId||value.entry?.body?.id!==id||!rejectedCommands.has(value.code))throw error('PLAY_PENDING_UNREADABLE');return Object.assign(error(value.code,'이 기록은 계정에 저장하지 못했어요. 이 기기에 남겨 뒀고, 다른 게임은 계속할 수 있어요.'),{rejected:true});}
  function preserveRejected(entry,cause){
    check();const saved={accountId,at:now(),code:cause.code,entry};
    // Persist the complete rejected command before removing it from the outbox.
    // A full disk must leave the original command available for recovery.
    try{storage.setItem(rejectedPrefix+entry.body.id,JSON.stringify(saved));storage.removeItem(prefix+entry.body.id);}
    catch{throw error('PLAY_STORAGE_UNAVAILABLE','저장하지 못한 기록을 이 기기에 남길 공간이 없어요. 저장을 기다리던 기록은 그대로 있어요.');}
    const rejected=rejectedError(entry.body.id);if(waitingWallets.has(entry.body.id))waitingWallets.set(entry.body.id,{rejected});
  }
  function status(){let count=0,rejected=0;try{count=pending().length;rejected=rejectionCount();}catch{}return {accountId,phase,pending:count,rejected,revision,recordKeys,canImport:loaded&&revision===0&&hasLegacy(),message:phase==='synced'?rejected?`계정에 저장했어요. 기록 ${rejected}개는 저장하지 못해 이 기기에 남겨 뒀어요.`:'게임 기록과 산 물건이 SYNK 계정에 저장됐어요.':phase==='loading'?'계정의 게임 기록을 불러오고 있어요.':phase==='saving'?'계정에 게임 기록을 저장하고 있어요.':phase==='conflict'?'다른 기기에서도 진도가 바뀌었어요. 사용할 진도를 골라 주세요.':phase==='stopped'?'로그인이 끝났어요.':lastError?.message||'아직 계정에 저장하지 못했어요. 인터넷이 연결되면 다시 저장해요.',code:lastError?.code};}
  function emit(next,reason=null){phase=next;lastError=reason;const value=status();onStatus(value);for(const fn of listeners)try{fn(value);}catch{}return value;}
  // No answer is used for anything, not even a comparison, before it is known to be this account's.
  function owned(value){if(value?.ok!==true||value.scope!==PLAY_SCOPE||value.accountId!==accountId||!Number.isSafeInteger(value.revision)||value.revision<0)throw error('PLAY_ACCOUNT_MISMATCH','계정에서 받은 게임 기록을 읽지 못했어요.');return value;}
  function accept(value){
    check();owned(value);
    // A late read must never roll the confirmed wallet back, nor the record key list: the list
    // follows the same newest response whose state passed validation (GF1 c-GA1 · e-GA1).
    const keys=readRecordKeys(value.recordKeys);
    if(value.revision>=revision){state=validatePlayState(value.state);revision=value.revision;recordKeys=keys;}loaded=true;return value;
  }
  function reportFailure(cause){
    if(stopped)return;
    const next=terminal.has(cause.code)?'stopped':['REVISION_CONFLICT','IMPORT_CONFLICT'].includes(cause.code)?'conflict':'offline';
    if(next==='stopped'){stopped=true;clearTimeout(timer);}
    if(phase!==next||lastError!==cause)emit(next,cause);
  }
  async function receive(request){try{return accept(await request());}catch(cause){reportFailure(cause);throw cause;}}
  function records(entries=pending()){const result={...state.records};for(const entry of entries)if(entry.body.action==='progress')for(const change of entry.body.changes){if(change.value===null)delete result[change.key];else result[change.key]=change.value;}return result;}
  function queue(body){check();try{const entry={accountId,at:pending().reduce((at,x)=>Math.max(at,x.at+1),now()),body:{...body,id:body.id||uuid()}};storage.setItem(prefix+entry.body.id,JSON.stringify(entry));return entry;}catch(cause){emit('offline',error('PLAY_STORAGE_UNAVAILABLE','저장을 기다리는 기록을 이 기기에 남기지 못했어요. 기기 저장 공간을 비운 뒤 다시 해 주세요.'));throw cause;}}
  const serial=task=>locks?.request?locks.request(`synk-play-account:${accountId}`,task):task();
  // 'remote'(계정)를 골라 쓰기 없이 이 기기 초안을 지운 열쇠의 이 기기 값. 보낼 목록이 다 비기 전(고르기가 끝나기 전)에
  // 반대쪽을 누르면 이 값으로 다시 고른다(마지막에 고른 쪽이 이긴다). 보낼 목록이 다 비면 잊는다.
  const keptLocal=new Map();
  // 서버가 앞값이 다르다며 받지 않은 진도 초안이 이미 닿은 값인가. 다른 기기가 글자까지 같은 값을 먼저 적으면 앞값은 어긋나도 고를 것은 없고(brokenKeys),
  // 서버는 요청 번호로만 알아보므로 다시 보내도 늘 갈린다. 그래서 서버 기록을 새로 받아 초안의 값이 열쇠마다 글자까지 같을 때만 참이다.
  // 값이 다르거나 기록을 받지 못했으면(꼴이 깨진 기록도) 갈린 초안 그대로다. 로그인이 끝났거나 다른 계정의 답이면 여기서도 멈추고 초안을 남긴다. 그때는 받은 기록을 이 호스트의 기록으로 삼지 않는다(고르기 전의 기록과 판 번호가 그대로 남는다).
  async function reached(entry){
    const same=records=>entry.body.changes.every(change=>(records?.[change.key]??null)===change.value);
    try{const value=owned(await client.load());check();if(!same(value.state?.records))return false;accept(value);return same(state.records);}
    catch(failure){check();if(terminal.has(failure?.code))throw failure;return false;}
  }
  async function flush(){
    check();if(inflight)return inflight;
    inflight=serial(async()=>{
      check();if(!loaded)await receive(()=>client.load());check();let last;
      for(;;){const entry=pending()[0];if(!entry)break;
        check();emit('saving');let response;
        try{response=await client.mutate(entry.body);}
        catch(cause){check();if(cause?.code==='REVISION_CONFLICT'&&entry.body.action==='progress'&&await reached(entry)){check();storage.removeItem(prefix+entry.body.id);continue;}if(!rejection(cause))throw cause;preserveRejected(entry,cause);continue;}
        // A malformed acknowledgement may follow a successful commit. Never
        // quarantine it as if the command itself had been rejected.
        last=accept(response);check();
        if(waitingWallets.has(entry.body.id))waitingWallets.set(entry.body.id,last);
        storage.removeItem(prefix+entry.body.id);
      }
      keptLocal.clear();emit('synced');return last;
    }).catch(cause=>{reportFailure(cause);throw cause;}).finally(()=>{inflight=null;});
    return inflight;
  }
  function schedule(){clearTimeout(timer);timer=setTimeout(()=>{void flush().catch(()=>{});},250);emit('saving');}
  // The latest pending progress draft that sets this record, if any (records() shows the same one).
  function draftOf(key,entries){let id;for(const entry of entries)if(entry.body.action==='progress'&&entry.body.changes.some(change=>change.key===key))id=entry.body.id;return id;}
  // `observed` is what this open game last read or wrote of a record: the CAS base of its next write,
  // so a refresh never lets a stale game overwrite another device. `basis` names the draft an
  // observation came from. Once an explicit conflict choice discarded that draft, the base is what
  // the person chose at that moment, never a value a later refresh brings; observations of confirmed
  // account values stay. A chosen local draft can itself be replaced by a later choice: the base
  // follows those explicit choices to the last one, however many this game did not see.
  function createGameStorage(){const observed=new Map(),basis=new Map();
    const base=key=>{
      for(const seen=new Set();;){const id=basis.get(key),chosen=discarded.get(id)?.get(key);if(!chosen||seen.has(id))break;seen.add(id);observed.set(key,chosen.value);basis.set(key,chosen.basis);}
      return observed.has(key)?observed.get(key):records()[key]??null;
    };
    return Object.freeze({
    get length(){check();if(!loaded)throw error('PLAY_NOT_READY');return Object.keys(records()).length+1;},
    key(index){check();return [PLAY_WALLET_KEY,...Object.keys(records())][index]??null;},
    getItem(key){check();if(!loaded)throw error('PLAY_NOT_READY');if(key===PLAY_WALLET_KEY)return JSON.stringify(state.wallet);if(!isPlayRecordKey(key))throw error('INVALID_PLAY_KEY');const entries=pending(),value=records(entries)[key]??null;observed.set(key,value);basis.set(key,draftOf(key,entries));return value;},
    setItem(key,value){check();if(!loaded)throw error('PLAY_NOT_READY');if(phase==='conflict')throw error('REVISION_CONFLICT');validatePlayValue(key,value);const previous=base(key);if(previous===value)return;const entry=queue({action:'progress',changes:[{key,previous,value}]});observed.set(key,value);basis.set(key,entry.body.id);schedule();},
    removeItem(key){check();if(!loaded||!isPlayRecordKey(key))throw error('INVALID_PLAY_KEY');if(phase==='conflict')throw error('REVISION_CONFLICT');const previous=base(key);if(previous===null)return;const entry=queue({action:'progress',changes:[{key,previous,value:null}]});observed.set(key,null);basis.set(key,entry.body.id);schedule();}
  });}
  async function ready(){check();if(phase==='conflict')throw error('REVISION_CONFLICT',status().message);if(loaded)return status();if(!initial)initial=retry().catch(cause=>{initial=null;throw cause;});return initial;}
  // 처음 여는 길(ready)에서는 flush가 방금 계정 기록을 읽었으니 곧바로 한 번 더 읽지 않는다(12-05): 그사이 보낸 기록은 그 응답이 최신 상태를 준다.
  // 이미 읽은 뒤의 다시 시도(창 복귀 · 인터넷 복귀)는 전처럼 다른 기기의 변경을 받으러 다시 읽는다.
  async function retry(){check();clearTimeout(timer);const first=!loaded;await flush();check();if(!first)await receive(()=>client.load());check();emit(pending().length?'saving':'synced');return status();}
  async function wallet(method,args=[]){
    if(!loaded)await ready();check();if(phase==='conflict')throw error('REVISION_CONFLICT',status().message);
    // Persist the command before its first send. Lost acknowledgements retry the same id.
    const entry=queue({action:'wallet',method,args:clone(args)});waitingWallets.set(entry.body.id,null);emit('saving');
    try{
      // A later queued command can fail after this purchase already received its
      // acknowledgement. Preserve that purchase result and the remaining error state.
      try{await flush();}catch(cause){if(!waitingWallets.get(entry.body.id))throw cause;}
      check();let response=waitingWallets.get(entry.body.id);
      if(response?.rejected)throw response.rejected;
      if(!response){
        const rejected=rejectedError(entry.body.id);if(rejected)throw rejected;
        // Only another same-origin host can finish our outbox without this host
        // seeing the receipt. Query that same id; never create a second purchase.
        response=await receive(()=>client.mutate(entry.body));check();storage.removeItem(prefix+entry.body.id);
        emit(pending().length?'saving':'synced');
      }
      return {...response.result,state:clone(state.wallet),saved:true};
    }catch(cause){if(!rejectedCommands.has(cause.code)||!storage.getItem(rejectedPrefix+entry.body.id))reportFailure(cause);throw cause;}
    finally{waitingWallets.delete(entry.body.id);}
  }
  async function importLegacy(){await ready();check();if(revision!==0)throw error('PLAY_IMPORT_EXISTS','계정에 이미 게임 기록이 있어요. 기존 기록은 합치지 않았어요.');const old=legacy();if(!old)throw error('INVALID_PLAY_STATE');queue({action:'import',expected_revision:0,state:{wallet:old.wallet,records:old.records}});await flush();return status();}
  // 이 호스트가 앞서 고른 값의 쓰기 번호와 고른 쪽(번호마다). 보내다 끊긴 뒤 다시 누를 때 같은 쪽이면 고르지 않고 보내고, 반대쪽이면 그 값도 다시 고른다(마지막에 고른 쪽이 이긴다).
  const lastChoice=new Map();
  // 받은 서버 기록에 이어지지 않는 초안(갈린 초안)과 가져오기 초안만 고르기 대상이다. 열쇠마다 서버 값에서 시작해 초안을 보낼 차례대로 따라가며
  // 앞값이 지금 값과 같으면 이어진 초안이고, 값이 이미 서버 값이면 닿은 초안이다. 한 번 끊긴 열쇠의 뒤 초안은 모두 갈린 초안이다.
  // 이어진 초안은 고르지 않고 그대로 보낸다(다른 창이 이미 고른 뒤 남긴 새 초안, 갈리지 않은 다른 놀이의 초안).
  function brokenKeys(entries){
    const now=new Map(),broken=new Set();
    for(const entry of entries){
      if(entry.body.action!=='progress')continue;
      for(const change of entry.body.changes){
        const current=now.has(change.key)?now.get(change.key):(state.records[change.key]??null);
        if(!broken.has(change.key)&&(change.previous===current||change.value===current))now.set(change.key,change.value);
        else broken.add(change.key);
      }
    }
    return broken;
  }
  // 한 열쇠에서 하나라도 갈렸으면 그 열쇠의 초안은 모두 고르기 대상이다. 앞의 이어진 초안을 남기면 그것이 먼저 닿아 고른 값의 앞값이 어긋나 다시 갈린다.
  const touches=(entry,keys)=>entry.body.action==='progress'&&entry.body.changes.some(change=>keys.has(change.key));
  function conflictingDrafts(entries){const broken=brokenKeys(entries);return entries.filter(entry=>entry.body.action==='import'||touches(entry,broken));}
  // 보낸 쓰기는 고른 것으로 기억하지 않는다
  const forgetSent=()=>{const left=new Set(pending().map(entry=>entry.body.id));for(const id of [...lastChoice.keys()])if(!left.has(id))lastChoice.delete(id);};
  async function resolve(choice,{combine=null,stored=null,only=null}={}){
    check();if(!['remote','local'].includes(choice))throw error('INVALID_RESOLUTION');if(inflight)await inflight.catch(()=>{});check();
    await receive(()=>client.load());check();
    // 서버 기록을 받은 뒤에 보낼 목록을 읽는다. 기다리는 사이 다른 창이 갈림을 골라 초안을 지웠거나 보냈으면 그 초안은 고를 것이 아니다(옛 초안을 되살려 새 기록을 덮지 않는다).
    const entries=pending(),desired=records(entries);
    // Wallet commands always retain their id and server authority. Only conflicting
    // progress drafts are chosen, and old records remain available in an explicit backup.
    // 고르기 대상: 갈린 초안(only가 있으면 그 열쇠를 바꾸는 것만)과, 이 호스트가 앞서 반대쪽을 골라 남은 쓰기
    // only가 있으면 그 열쇠를 바꾸는 진도 초안만 본다(가져오기와 다른 놀이의 쓰기는 그 놀이에서 고른다). 앞서 고른 쓰기에도 같은 거름을 쓴다.
    const inScope=entry=>!only||(entry.body.action==='progress'&&entry.body.changes.some(change=>only(change.key)));
    // 반대쪽으로 다시 고르는 앞선 쓰기의 열쇠는 그 뒤에 쌓인 초안까지 모두 다시 고른다(그 쓰기 위에 이어진 초안을 남기면 앞값이 어긋나 다시 갈린다)
    const keys=brokenKeys(entries);
    for(const entry of entries)if(inScope(entry)&&lastChoice.has(entry.body.id)&&lastChoice.get(entry.body.id)!==choice)for(const change of entry.body.changes??[])keys.add(change.key);
    const drafts=entries.filter(entry=>inScope(entry)&&(entry.body.action==='import'||touches(entry,keys)));
    // 앞서 'remote'로 지운 이 기기 값은 그 열쇠에 새 초안이 쌓이지 않았을 때만 되살린다(쌓였으면 그 초안이 이어 간다)
    const revive=choice==='local'?[...keptLocal].filter(([key])=>(!only||only(key))&&!entries.some(entry=>touches(entry,new Set([key])))):[];
    const imports=drafts.filter(x=>x.body.action==='import');if(imports.length&&choice==='local')throw error('IMPORT_CONFLICT','계정에 이미 게임 기록이 있어요. 계정 기록을 선택해 주세요.');
    // 고를 것이 없다(다른 창이 이미 골랐거나, 남은 초안이 모두 서버 기록에 이어지거나, 앞서 고른 쪽을 다시 눌렀다): 고르지 않고 보낸다
    if(!drafts.length&&!revive.length){await flush();check();forgetSent();return status();}
    // For each record the drafts set, the choice fixes the base of an open game that saw one of them:
    // the account value or the chosen local draft as of this choice. A later refresh does not move it,
    // so unseen progress still meets the CAS.
    const chosen=new Map(),written=[];
    for(const entry of drafts)if(entry.body.action==='progress')for(const change of entry.body.changes)chosen.set(change.key,{value:(choice==='local'?desired:state.records)[change.key]??null});
    for(const [key,value] of revive)if(!chosen.has(key))chosen.set(key,{value});
    // The drama's life record holds facts a plain choice drops from the side not chosen (an application, finished episodes).
    // Only the drama's own window can fold them, so a choice that replaces a life draft must bring a combine. Nothing is applied.
    if(typeof combine!=='function'&&[...chosen.keys()].some(key=>FOLDED_KEYS.has(key)))throw error('PLAY_CHOICE_IN_WORLD','SYNK LEVEL 기록은 그 앱에서 골라 주세요. 그곳에서 고르면 두 기록에만 있던 것도 함께 남아요. / Choose in SYNK LEVEL so nothing from either record is lost.');
    // A caller may fold into the chosen value what only the other side holds (combine). It runs here, after the account value
    // is read and before anything is stored or removed, so the folded value is stored in the same step as the choice: a closed
    // window leaves it in the outbox, and an account value that changed since still meets the CAS. A throw applies nothing,
    // not even the backup below.
    // An open game that saw a replaced draft keeps the chosen value as its base, not the folded one, so a screen that never
    // read the folded value meets the CAS instead of writing over it.
    const folded=new Map();
    if(typeof combine==='function')for(const [key,base] of chosen){const value=combine(key,base.value,(choice==='local'?state.records:desired)[key]??null);if((value===null||typeof value==='string')&&value!==base.value)folded.set(key,value);}
    if(drafts.length)storage.setItem(`synk.play.account.v1:${encodeURIComponent(accountId)}:recovery:${uuid()}`,JSON.stringify({accountId,at:now(),drafts}));
    // Outbox order: backup, every chosen local draft, and only then removal of the drafts they replace.
    // If storing a chosen draft fails, the ones already stored are taken back and the old drafts stay:
    // the choice is not applied, the failure is reported, and the next flush shows the conflict again.
    try{for(const [key,base] of chosen){const previous=state.records[key]??null,value=folded.has(key)?folded.get(key):base.value;if(previous!==value){base.basis=queue({action:'progress',changes:[{key,previous,value}]}).body.id;written.push(base.basis);}}}
    catch(cause){for(const id of written)try{storage.removeItem(prefix+id);}catch{}throw cause;}
    // The chosen values are in the outbox now. A caller that folded may record what it decided in this same step (stored).
    if(typeof stored==='function')try{stored(written);}catch{/* Recording what was decided never undoes the choice. */}
    // The choice replaces these drafts now, even if the next flush fails.
    // 생활 기록은 열려 있던 화면의 바탕을 옮기지 않는다. 합친 값이 고른 값과 같아도 그 화면이 읽은 초안과는 다를 수 있어, 다시 세우기 전의 그 화면이 쓰면 늘 갈린다.
    const follow=new Map([...chosen].filter(([key])=>!FOLDED_KEYS.has(key)));
    for(const entry of drafts){storage.removeItem(prefix+entry.body.id);discarded.set(entry.body.id,follow);}
    for(const entry of drafts)lastChoice.delete(entry.body.id);for(const id of written)lastChoice.set(id,choice);
    // 'remote'로 쓰기 없이 지운 열쇠는 그때의 이 기기 값을 기억하고, 쓰기가 남았거나 'local'로 고른 열쇠는 잊는다
    for(const [key,base] of chosen){const mine=desired[key]??null;if(choice==='remote'&&base.basis===undefined&&mine!==base.value)keptLocal.set(key,mine);else keptLocal.delete(key);}
    await flush();forgetSent();return status();
  }
  const api=Object.freeze({ready,retry,flush,wallet,importLegacy,resolve,hasLegacy,status,conflicts(){check();return [...new Set(conflictingDrafts(pending()).flatMap(entry=>entry.body.changes?.map(change=>change.key)??[]))];},choosing(){check();forgetSent();return lastChoice.size>0||keptLocal.size>0;},storage:()=>{check();return createGameStorage();},subscribe(fn){check();listeners.add(fn);fn(status());return()=>listeners.delete(fn);},stop(){if(stopped)return;stopped=true;clearTimeout(timer);emit('stopped');listeners.clear();},snapshot(){check();return {accountId,revision,state:clone({...state,records:records()})};}});
  return api;
}
