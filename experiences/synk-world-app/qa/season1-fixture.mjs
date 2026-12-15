// 시즌 1 저장 시험의 무대(장 261215-LIFE-seoul-drama-ep2-play). 흉내는 계정 서버 하나뿐이고, 나머지는 진짜다:
// 계정 저장 호스트(play-common/account-host.mjs), 생활 기록 통로(life-progress-port.mjs), 생활 기록(life-progress.mjs), 생활 세션(world-session.mjs).
// 같은 storage를 주면 한 기기의 두 창이고, 다른 storage를 주면 두 기기다.
import {createLifeProgress,LIFE_PROGRESS_KEY} from '../life-progress.mjs';
import {createLifeProgressPort} from '../life-progress-port.mjs';
import {createLifeSession} from '../world-session.mjs';
import {createSeason1Host} from '../season1-host.mjs';
import {createGuestSeason1} from '../season1-store.mjs';
import {emptyPlayState,validatePlayChanges} from '../../play-common/play-data.mjs';

const copy=value=>JSON.parse(JSON.stringify(value));
const fail=(code,extra={})=>Object.assign(Error(code),{code,...extra});
/** 이미 온 답과 그 뒤의 일을 모두 돌린다. 통로의 250ms 예약 보내기는 기다리지 않는다. */
export async function settled(turns=20){for(let turn=0;turn<turns;turn++)await new Promise(resolve=>setImmediate(resolve));}

// 한 기기의 창들은 브라우저의 잠금(navigator.locks)으로 보내기를 한 번에 하나만 한다.
function deviceLocks(){const tails=new Map();return {request(name,task){const run=(tails.get(name)??Promise.resolve()).then(()=>task());tails.set(name,run.then(()=>{},()=>{}));return run;}};}
/** 기기 하나의 localStorage 꼴과 잠금. full이 참이면 쓰기가 던진다(저장 공간이 참). 글자를 두면 그 글자가 든 열쇠에서만 던진다. from을 주면 그 열쇠와 값을 담고 시작한다. */
export function memory(from=null){
 const map=new Map(from??[]);
 return {map,full:false,locks:deviceLocks(),get length(){return map.size;},key:index=>[...map.keys()][index]??null,getItem:key=>map.get(key)??null,removeItem:key=>void map.delete(key),
  setItem(key,value){if(this.full===true||(typeof this.full==='string'&&key.includes(this.full)))throw fail('QUOTA');map.set(key,String(value));}};
}

/**
 * 계정 서버. 실제 synk-play처럼 견줄 앞값이 다르면 REVISION_CONFLICT이고, 같은 요청 번호로 다시 오면 처음 답을 그대로 준다.
 *   down        참이면 끊긴 것이다
 *   refuse      오류 이름을 두면 쓰기를 받지 않는다(서버가 이 기록을 거절함)
 *   gate        함수를 두면 답하기 전에 그것을 기다린다({kind:'load'|'mutate', body})
 *   hold()      답을 모두 붙잡아 둔다. 돌려받은 함수를 부르면 붙잡은 것을 보내고 그 뒤로는 바로 답한다
 *   record(o)   서버에 있는 생활 기록, put(o, 고침, 글로) 다른 기기가 이미 저장한 것으로 친다
 */
export function accountServer(){
 const accounts=new Map();
 const rowOf=owner=>{if(!accounts.has(owner))accounts.set(owner,{revision:0,state:emptyPlayState(),done:new Map()});return accounts.get(owner);};
 const api={down:false,refuse:null,gate:null,
  hold(){const waiting=[];api.gate=()=>new Promise(resolve=>waiting.push(resolve));return ()=>{api.gate=null;for(const resolve of waiting.splice(0))resolve();};},
  record:owner=>JSON.parse(rowOf(owner).state.records[LIFE_PROGRESS_KEY]??'null'),
  put(owner,change,write=JSON.stringify){
   const row=rowOf(owner),now=api.record(owner)??createLifeProgress({storage:memory(),owner,mode:'account'}).exportSnapshot();
   row.state.records[LIFE_PROGRESS_KEY]=write({...change(copy(now)),revision:now.revision+1});row.revision++;
  },
  // link.down이 참이면 그 창만 끊긴 것이다
  client(owner,link={}){
   const answer=()=>({ok:true,scope:'synk-play',accountId:owner,revision:rowOf(owner).revision,state:copy(rowOf(owner).state)});
   const come=async call=>{if(api.gate)await api.gate(call);if(api.down||link.down)throw fail('NETWORK');};
   return {
    async load(){await come({kind:'load'});return answer();},
    async mutate(body){
     await come({kind:'mutate',body});
     const row=rowOf(owner);if(row.done.has(body.id))return {...answer(),result:null,duplicate:true};
     if(api.refuse)throw fail(api.refuse,{status:400});
     for(const change of validatePlayChanges(body.changes))if((row.state.records[change.key]??null)!==change.previous)throw fail('REVISION_CONFLICT');
     for(const change of body.changes)if(change.value===null)delete row.state.records[change.key];else row.state.records[change.key]=change.value;
     row.revision++;row.done.set(body.id,true);return {...answer(),result:null};
    },
   };
  }};
 return api;
}

/** 1화까지 마친 학생의 서울행 값. 이름은 시험용이다. */
export const student=(over={})=>({stage:'card',dream:'idol',name:'사라',nameEn:'SARA',from:'몽골',call:'선배',look:'mn_f',issuedAt:1000,scenes:[{id:'booth',at:1000},{id:'s1e01.wrap',at:2000,lines:6}],...over});

/**
 * 한 기기에서 다른 창이 쓴 localStorage가 이 창에 늦게 보이는 것. 브라우저는 창 사이에 쓴 것을 늦게 옮긴다.
 * freeze()부터 thaw()까지 이 창은 그때의 열쇠와 값에 제가 쓴 것만 더해 본다. 쓰기와 지우기는 그대로 기기에 간다.
 */
export function lagged(storage){
 let frozen=null;
 const map=()=>frozen??storage.map;
 return {get map(){return map();},get length(){return map().size;},key:index=>[...map().keys()][index]??null,getItem:key=>map().get(key)??null,
  setItem(key,value){storage.setItem(key,value);frozen?.set(key,String(value));},removeItem(key){storage.removeItem(key);frozen?.delete(key);},
  freeze(){frozen=new Map(storage.map);},thaw(){frozen=null;}};
}

/**
 * 창 하나. 앱 셸(app-shell.mjs)이 생활 세션을 세우는 모양 그대로 세우고 저장 통로를 붙인다. device를 주면 시즌 1이 적어 두는 칸만 그것으로 읽고 쓴다(lagged).
 *   clock.now    시계           late()    통로의 8초 기다림을 지나게 한다
 *   link.down    이 창만 끊는다   ready   생활 세션을 새로 세운 횟수
 *   calls        셸이 받은 부름(choose, toRoad, leave, rebuilt)     sent   방문 셈
 *   choose(v)    고르기 창에서 고른다(app-shell resolveLife와 같은 차례: 저장 통로로 고르고, 다시 세우고, 든 것을 적는다)
 */
export async function openWindow({server,storage=memory(),owner='acc-a',generation=1,clock={now:10000},on=true,guestStorage=storage,device=storage}={}){
 const calls=[],sent=[],waits=[];
 let identity={owner,generation};
 const tick=()=>++clock.now;
 const guest=createGuestSeason1({storage:guestStorage,now:tick});
 const win={calls,sent,storage,clock,guest,server,on,ready:0,link:{down:false},get life(){return life;},get season(){return season;},get progress(){return life.progress;},get port(){return life.port;},get waiting(){return waits.length;}};
 const life=createLifeSession({
  identity:()=>identity,
  openPort:({owner:who,guard,onStatus})=>createLifeProgressPort({accountId:who,client:server.client(who,win.link),guard,storage,onStatus,target:{navigator:{locks:storage.locks}}}),
  // 앱 셸의 lifeProgressFor와 같은 꼴: 계정 기록을 열지 못하면 이 기기 기록으로 떨어지고, 상태 글만 바꾼 사본이 된다.
  createProgress({owner:who,port,guard,fallback}){
   const progress=createLifeProgress({owner:who,mode:port?'account':'local',storage:port?.storage||storage,now:tick,guard,save:port?.flush,getSaveStatus:port?()=>port.status():()=>null});
   if(!fallback)return progress;
   const status=progress.status;return Object.freeze({...progress,status:()=>({...status(),message:'이 기기 기록'})});
  },
  // 기록을 새로 세울 때마다 셸은 든 것을 적게 한다(약속 4절 settle)
  onReady(){win.ready++;void season?.settle();},
 });
 const season=createSeason1Host({life,open:()=>win.on,guest,now:tick,wait:()=>new Promise(resolve=>waits.push(resolve)),send:name=>sent.push(name),
  choose(){const status=life.port?.status();const any=!!status&&(status.rejected>0||status.phase==='conflict');calls.push(any?'choose':'choose:없음');return any;},
  toRoad:()=>calls.push('toRoad'),leave:()=>calls.push('leave'),rebuilt:()=>calls.push('rebuilt'),device});
 await life.ensure();
 return Object.assign(win,{
  late(){for(const resolve of waits.splice(0))resolve();},
  async sign(next){identity={...identity,...next};life.sync();await life.ready;await settled();},
  signNow(next){identity={...identity,...next};return life.sync();},
  async choose(choice){
   const {epoch}=life;await season.resolve(choice);
   if(!life.remount(epoch))throw Error('고르는 사이 기록이 바뀌었다');
   return season.settle();
  },
  close(){for(const resolve of waits.splice(0))resolve();life.close();},
 });
}

/** 서버에 이미 있는 계정. 서울행 값은 student의 것에 over를 얹고, season을 주면 시즌 1 칸도 둔다. */
export function seed(server,over={},season=null,owner='acc-a'){
 server.put(owner,now=>({...now,arrival:{version:1,...student(over)},...(season?{season1:{version:1,...season}}:{})}));return server;
}
/** 다른 기기가 기록을 바꾼 뒤 이 창의 쓰기가 부딪혀 갈린 상태로 만든다. */
export async function split(win,change=now=>({...now,later:'다른 기기'})){
 win.server.put(win.life.owner,change);win.progress.selectTutor(win.progress.selectedTutor()==='marin'?'mongle':'marin');
 await win.port.flush().then(()=>{throw Error('갈리지 않았다');},error=>{if(error.code!=='REVISION_CONFLICT')throw error;});
}
/** 하다가 만 통로의 부름. then을 달지 않아도 실패가 새지 않고, done이 참이 되면 값이나 오류가 있다. */
export function follow(promise){
 const state={done:false,value:undefined,error:null};
 state.end=promise.then(value=>{state.done=true;state.value=value;},error=>{state.done=true;state.error=error;});
 return state;
}
