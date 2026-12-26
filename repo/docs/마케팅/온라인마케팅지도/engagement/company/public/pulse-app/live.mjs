// Only invalidation signals travel over SSE. Project data and the recipient's
// inbox are fetched with the existing same-origin authenticated API.
const RETRY_MS=[2000,4000,8000,16000,32000,60000];
export const livePaths=mode=>mode==='staff'?{live:'/api/pulse-live',events:'/api/pulse-events',read:'/api/pulse-notifications/read'}:{live:'/pulse/api/live',events:'/pulse/api/events',read:'/pulse/api/notifications/read'};
export function projectRevision(snapshot,id,mode){return mode==='staff'?snapshot.projects?.find(row=>row.id===id)?.revision:snapshot.projectRevision;}
// 손님에게 보이는 것이 그대로인지 견주는 값: 판 번호와 고친 때만 뺀 나머지다. 담당자 쪽 저장(내부 메모, 초안)은 이 둘만 올린다.
export const roomFace=project=>project?JSON.stringify({...project,revision:0,updatedAt:''}):'';
export function freshNotifications(items,seen,initial=false){const fresh=[];for(const item of items||[]){if(!initial&&!seen.has(item.id)&&item.unread)fresh.push(item);seen.add(item.id);}return fresh;}
export function createLiveConnection({mode,request,options=()=>({}),onSnapshot=()=>{},onFresh=()=>{},onStatus=()=>{},onExpired=()=>{},EventSourceImpl=globalThis.EventSource,environment=globalThis}){
  const paths=livePaths(mode),seen=new Set();let stopped=false,source=null,timer=null,inflight=false,again=false,initialized=false,controller=null,sourceOpen=false,readGeneration=0,readQueue=Promise.resolve(),retry=null,misses=0;
  // 줄이 한 번 열렸거나 끊긴 뒤에야 「다시 연결」이다. 방을 막 열어 아직 처음 잇는 동안은 connecting으로 두어, 열 때마다 끊겼다는 표시가 스치지 않게 한다(12-26).
  let settled=!EventSourceImpl;
  const status=value=>{if(!stopped)onStatus(value);};
  const accept=snapshot=>{if(stopped)return;const fresh=freshNotifications(snapshot.notifications,seen,!initialized);initialized=true;onSnapshot(snapshot);if(fresh.length)onFresh(fresh);};
  const schedule=()=>{clearTimeout(timer);if(!stopped)timer=setTimeout(()=>{settled=true;pull();},environment.document?.hidden?90000:45000);};
  async function pull(){
    if(stopped)return;if(environment.navigator?.onLine===false){status('offline');schedule();return;}if(inflight){again=true;return;}inflight=true;const generation=readGeneration;controller=new AbortController();const timeout=setTimeout(()=>controller?.abort(),12000);
    try{const snapshot=await request(paths.live,{signal:controller.signal});if(!stopped){if(generation!==readGeneration)again=true;else accept(snapshot);status(sourceOpen?'connected':settled?'reconnecting':'connecting');}}
    catch(error){if(stopped)return;if(error.status===401||error.status===403||error.status===404){stop();onExpired();return;}status(environment.navigator?.onLine===false?'offline':'reconnecting');}
    finally{clearTimeout(timeout);inflight=false;controller=null;schedule();if(again&&!stopped){again=false;queueMicrotask(pull);}}
  }
  // 줄이 끊기면 브라우저가 스스로 다시 잇지만, 서버가 잠깐 닫힌 사이 503을 받으면 그 연결은 영영 닫힌다(readyState 2). 닫힌 것은 버리고
  // 2초, 4초, 8초 … 60초 간격으로 새로 연다. 그사이에도 45초 확인은 그대로 돈다(12-24, 손끝과 선물 설계 5-4).
  function connect(){
    clearTimeout(retry);retry=null;if(stopped||source||environment.navigator?.onLine===false||!EventSourceImpl)return;
    const own=source=new EventSourceImpl(paths.events);
    own.addEventListener('open',()=>{if(source!==own)return;misses=0;sourceOpen=true;settled=true;status('connected');pull();});
    own.addEventListener('changed',()=>{if(source===own)pull();});
    own.addEventListener('error',()=>{
      if(source!==own)return;sourceOpen=false;settled=true;status(environment.navigator?.onLine===false?'offline':'reconnecting');
      if(own.readyState===2){own.close();source=null;retry=setTimeout(connect,RETRY_MS[Math.min(misses++,RETRY_MS.length-1)]);}
      pull();
    });
  }
  const online=()=>{connect();pull();},offline=()=>{clearTimeout(retry);retry=null;misses=0;source?.close();source=null;sourceOpen=false;status('offline');},visible=()=>{if(!environment.document?.hidden){connect();pull();}};
  function stop(){stopped=true;clearTimeout(timer);clearTimeout(retry);controller?.abort();source?.close();source=null;environment.removeEventListener?.('online',online);environment.removeEventListener?.('offline',offline);environment.document?.removeEventListener('visibilitychange',visible);}
  environment.addEventListener?.('online',online);environment.addEventListener?.('offline',offline);environment.document?.addEventListener('visibilitychange',visible);status('connecting');connect();pull();
  return {stop,pull,read(ids){const run=async()=>{if(stopped)return;readGeneration++;try{const snapshot=await request(paths.read,{...options(),body:ids==='all'?{all:true}:{ids}});readGeneration++;if(Array.isArray(snapshot.notifications))accept(snapshot);else await pull();}catch(error){readGeneration++;pull();throw error;}};const result=readQueue.then(run,run);readQueue=result.catch(()=>{});return result;}};
}
