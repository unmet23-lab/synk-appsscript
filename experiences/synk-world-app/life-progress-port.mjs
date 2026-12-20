import {createWorldPlayHost} from '../play-common/account-host.mjs';
import {PLAY_SCOPE,validatePlayState} from '../play-common/play-data.mjs';
const LIFE_PROGRESS_KEY='synk.life-korean.progress.v1';
const CHOOSE_IN_WORLD='SYNK LEVEL 기록은 그 앱에서 골라 주세요. 그곳에서 고르면 두 기록에만 있던 것도 함께 남아요. / Choose in SYNK LEVEL so nothing from either record is lost.';

// Reuse the authenticated PlayHost contract for both official WORLD accounts and
// isolated rehearsal transports. Only this curriculum's record crosses the port.
export async function createLifeProgressPort({accountId:id,client,guard,storage:cache=globalThis.localStorage,onStatus=()=>{},target=globalThis,onDispose=()=>{}}={}){
 if(typeof id!=='string'||!id||typeof guard!=='function')throw TypeError('Verified life progress owner required');
 let disposed=false;
 const check=()=>{guard();if(disposed)throw Object.assign(Error('로그인이 끝나 생활 한국어 진도를 저장할 수 없어요.'),{code:'ACCOUNT_CHANGED'});};
  const resolvedKey=`${LIFE_PROGRESS_KEY}:resolved:${encodeURIComponent(id)}`;
  function recoveredEntries(){
   check();const prefix=`synk.play.account.v1:${encodeURIComponent(id)}:rejected:`,entries=[];let resolved=[];
   try{resolved=JSON.parse(cache.getItem(resolvedKey)||'[]');if(!Array.isArray(resolved))throw Error();}catch{throw Object.assign(Error('진도 복구 선택을 읽지 못했어요. 원본은 보존했어요.'),{code:'LIFE_PROGRESS_UNREADABLE'});}
   for(let index=0;index<cache.length;index++){const recordKey=cache.key(index);if(!recordKey?.startsWith(prefix))continue;
    let record;try{record=JSON.parse(cache.getItem(recordKey));}catch{throw Object.assign(Error('생활 진도 원본을 읽지 못했어요.'),{code:'LIFE_PROGRESS_UNREADABLE'});}
    if(record.accountId!==id||recordKey!==prefix+record.entry?.body?.id)throw Object.assign(Error('생활 진도 원본의 계정을 확인하지 못했어요.'),{code:'LIFE_PROGRESS_UNREADABLE'});
    if(resolved.includes(record.entry.body.id))continue;
    const change=record.entry.body.action==='progress'&&record.entry.body.changes.find(change=>change.key===LIFE_PROGRESS_KEY);
    if(change)entries.push({...record,change});
   }
   return entries.sort((a,b)=>a.entry.at-b.entry.at||a.entry.body.id.localeCompare(b.entry.body.id));
  }
  function lifeStatus(){
   const value=host.status(),prefix=`synk.play.account.v1:${encodeURIComponent(id)}:`;let pending=0,rejected=0,code;
   if(disposed||value.phase==='stopped')return {...value,phase:'stopped',pending:0,rejected:0,message:'로그인이 끝나 생활 한국어 진도를 저장할 수 없어요.'};
   // A rejected command from another game must not relabel this lesson. Equally,
   // a rejected life record must never look saved merely because the host loaded.
   for(let index=0;index<cache.length;index++){const recordKey=cache.key(index);if(!recordKey?.startsWith(prefix))continue;
    try{const record=JSON.parse(cache.getItem(recordKey)),body=record.entry?.body||record.body;
     if(body?.action!=='progress'||!body.changes?.some(change=>change.key===LIFE_PROGRESS_KEY))continue;
     if(recordKey.startsWith(prefix+'pending:'))pending++;
    }catch{/* Host reports unreadable records separately. */}
   }
   try{const entries=recoveredEntries(),current=host.snapshot().state.records[LIFE_PROGRESS_KEY]??null;if(entries.length&&entries.at(-1).change.value!==current){rejected=entries.length;code=entries.at(-1).code;}}
   catch(error){code=error.code;return {...value,pending,rejected:1,phase:'unreadable',code,message:'생활 한국어 진도 원본을 읽지 못했어요. 기존 기록은 보존했어요.'};}
   return {...value,pending,rejected,...(rejected?{phase:'unsaved',code,message:'생활 한국어 진도는 아직 SYNK 계정에 저장되지 않았어요. 원본을 이 기기에 보관했어요.'}:value.phase==='synced'?{message:'생활 한국어 진도가 SYNK 계정에 저장됐어요.'}:{})};
  }
  // 서버가 확인해 준 생활 기록(peek). 호스트의 snapshot은 아직 보내지 못한 초안을 얹어 주므로 서버의 답에서 따로 붙잡아 둔다(판 번호 → 기록 글).
  // 호스트가 받아들이지 않을 답(다른 자리, 다른 계정, 꼴이 틀린 기록)은 여기서도 두지 않는다. 읽을 때는 호스트가 받아들인 판 번호의 것만 낸다. 답은
  // 호스트가 받아들인 판과 그보다 새로운 판의 것을 둔다. 호스트는 판 번호가 뒤로 가는 답을 받아들이지 않으니 그보다 옛것은 다시 볼 일이 없고, 새것은 늦게라도 받아들일 수 있다
  // (갈린 초안이 이미 닿았는지 보려고 받은 기록은 받아들이지 않을 수 있다. 그런 답은 고르기나 다음 저장이 새 판을 받아들일 때 함께 지워진다).
  const answers=new Map();
  const sound=value=>{try{return value?.ok===true&&value.scope===PLAY_SCOPE&&value.accountId===id&&Number.isSafeInteger(value.revision)&&value.revision>=0&&!!validatePlayState(value.state);}catch{return false;}};
  const watched=request=>async body=>{
   const value=await request(body);
   if(sound(value)){
    const record=value.state.records[LIFE_PROGRESS_KEY]??null;
    answers.set(value.revision,record);
    const accepted=host.status().revision;for(const old of answers.keys())if(old<accepted)answers.delete(old);
   }
   return value;
  };
  const watchedClient=typeof client?.load==='function'&&typeof client.mutate==='function'?{load:watched(()=>client.load()),mutate:watched(body=>client.mutate(body))}:client;
  const host=createWorldPlayHost({accountId:id,client:watchedClient,guard:check,storage:cache,locks:target.navigator?.locks,
   onStatus:()=>{try{onStatus(lifeStatus());}catch{/* Views cannot change ownership. */}}});
  const gameStorage=host.storage();
  const onlyLife=key=>{check();if(key!==LIFE_PROGRESS_KEY)throw new TypeError('Only life-Korean progress is available');};
  const port=Object.freeze({accountId:id,guard:check,
   storage:Object.freeze({getItem(key){onlyLife(key);const value=gameStorage.getItem(key),entries=recoveredEntries();if(entries.length&&entries.at(-1).change.value!==value)throw Object.assign(Error('이 기기에 보존된 생활 진도가 있어요. 사용할 기록을 선택해 주세요.'),{code:'LIFE_PROGRESS_REJECTED'});return value;},setItem(key,value){onlyLife(key);gameStorage.setItem(key,value);},removeItem(key){onlyLife(key);gameStorage.removeItem(key);}}),
   // 읽기만 한다. 저장소의 getItem처럼 견줄 앞값을 옮기지 않으므로 이 값을 본 뒤에도 묵은 화면이 다른 창의 기록을 덮지 못한다. 받은 적이 없으면 null이다.
   peek(){check();const raw=answers.get(host.status().revision)??null;if(raw===null)return null;try{return JSON.parse(raw);}catch{return null;}},
   choosing(){check();return host.choosing();},
   // 생활 기록 열쇠가 마지막으로 받은 서버 기록과 갈렸나(호스트의 갈림 표시는 계정의 모든 놀이를 함께 본다)
   lifeConflict(){check();return host.conflicts().includes(LIFE_PROGRESS_KEY);},
   status:lifeStatus,async flush(){check();await host.flush();check();return lifeStatus();},async retry(){check();await host.retry();check();return lifeStatus();},
   recoverySnapshot(){check();const value=recoveredEntries().at(-1)?.change.value;if(value===undefined||value===null)return null;try{return JSON.parse(value);}catch{throw Object.assign(Error('생활 진도 원본을 읽지 못했어요.'),{code:'LIFE_PROGRESS_UNREADABLE'});}},
   // 고른 쪽을 기록으로 정한다. combine(고른 글, 고르지 않은 글)이 고르지 않은 쪽에만 있던 것을 고른 글에 더한 글을 돌려주면 고른 값 대신 그 글을 한 번에 적는다.
   // stored()는 고른 값이 보낼 목록에 적힌 바로 그때 부른다. 받는 쪽은 그때에만 셈한 것을 제 것으로 삼는다.
   // 갈렸으면 호스트가 서버 기록을 새로 받은 뒤 아무것도 적거나 지우기 전에 부르고, 받지 않은 기록을 고르는 길이면 적기 바로 앞에 부른다. 받는 쪽이 던지면 아무것도 적거나 지우지 않고 고르기가 실패한다.
   async resolve(choice,{combine=null,stored=null,all=false}={}){
    check();if(!['local','remote'].includes(choice))throw new TypeError('Invalid life progress choice');
    // 생활 기록은 고르지 않은 쪽에만 있던 것을 합치는 쪽(combine)이 있어야 고른다. 없으면 호스트처럼 받지 않는다(그 사실이 빠진 글로 계정을 덮지 않게).
    if(typeof combine!=='function')throw Object.assign(Error(CHOOSE_IN_WORLD),{code:'PLAY_CHOICE_IN_WORLD'});
    const fold=(chosen,other)=>{const value=combine(chosen,other);return value===null||typeof value==='string'?value:chosen;};
    const done=()=>{if(typeof stored==='function')try{stored();}catch{/* 셈한 것을 적지 못해도 고른 것은 무르지 않는다 */}};
    // 갈렸거나 생활 기록 초안이 남았으면 호스트가 서버 기록을 받은 뒤 갈린 초안만 고른다. 서버 기록에 이어지는 초안(다른 창이 이미 고른 뒤 남긴 새 초안,
    // 갈리지 않은 다른 놀이의 초안)은 그대로 보낸다. 생활 기록 창에서 고르면 생활 기록의 갈림만 고르고(all이 아니면), 놀이 판의 고르기에서 오면 모두 고른다.
    if(host.status().phase==='conflict'||lifeStatus().pending>0){
     try{await host.resolve(choice,{combine:(key,chosen,other)=>key===LIFE_PROGRESS_KEY?fold(chosen,other):chosen,stored:done,only:all?null:key=>key===LIFE_PROGRESS_KEY});}
     catch(cause){
      // 생활 기록은 갈리지 않았는데 앞선 다른 놀이의 갈린 초안 때문에 보내지 못했다: 그 놀이에서 먼저 고르게 알린다
      if(!all&&cause?.code==='REVISION_CONFLICT'&&!host.conflicts().includes(LIFE_PROGRESS_KEY))throw Object.assign(Error('다른 놀이의 기록이 갈려 있어요. 그 놀이를 열어 먼저 골라 주세요.'),{code:'REVISION_CONFLICT'});
      throw cause;
     }
     // 고른 값마저 서버가 받지 않으면 받지 않은 기록으로 남는다. 그 기록은 학생이 본 뒤 다시 고른다(이 고름을 그 기록에 쓰지 않는다).
     check();return lifeStatus();
    }
    // 받지 않은 생활 기록을 고른다. 다른 놀이의 갈림은 그 놀이의 고르기 창에서 고른다(이 고름을 그 놀이의 기록에 쓰지 않는다).
    if(!(lifeStatus().rejected>0))return lifeStatus();
    if(host.status().phase==='conflict')throw Object.assign(Error('다른 놀이의 기록이 갈려 있어요. 그 놀이를 열어 먼저 골라 주세요.'),{code:'REVISION_CONFLICT'});
    const entries=recoveredEntries();
    // 따로 연 저장소로 읽고 쓴다. 열려 있는 화면의 저장소는 앞값을 그대로 쥐어, 합친 글을 읽지 않은 그 화면의 쓰기는 덮지 못하고 갈린다.
    const writer=host.storage(),current=writer.getItem(LIFE_PROGRESS_KEY),refused=entries.at(-1).change.value;   // 먼저 읽어 두어야 적을 때의 앞값이 지금 값이다
    const value=choice==='local'?fold(refused,current):fold(current,refused);
    // 받지 않은 기록의 정리를 먼저 적고 고른 값을 적는다. 고른 값을 적지 못하면 정리를 되돌려 둘 가운데 하나만 남지 않는다(둘 다 이어진 동기 쓰기라 그사이에 창이 닫히지 않는다).
    const before=cache.getItem(resolvedKey);let resolved=[];try{resolved=JSON.parse(before||'[]');}catch{}if(!Array.isArray(resolved))resolved=[];
    cache.setItem(resolvedKey,JSON.stringify([...new Set([...resolved,...entries.map(record=>record.entry.body.id)])]));
    try{if(value!==current)value===null?writer.removeItem(LIFE_PROGRESS_KEY):writer.setItem(LIFE_PROGRESS_KEY,value);}
    catch(cause){try{before===null?cache.removeItem(resolvedKey):cache.setItem(resolvedKey,before);}catch{/* 되돌리지 못한 정리는 다음 고르기가 다시 적는다 */}throw cause;}
    done();
    // 그 값마저 서버가 받지 않으면 새로 받지 않은 기록으로 남아 다시 고르게 된다.
    if(value!==current){await host.flush();check();}
    return lifeStatus();
   },
   subscribe:fn=>host.subscribe(()=>fn(lifeStatus())),dispose(){if(disposed)return;disposed=true;host.stop();onDispose(port);}});
  try{await host.ready();check();return port;}
  catch(error){if(error.code==='REVISION_CONFLICT'){check();return port;}port.dispose();throw error;}
 }