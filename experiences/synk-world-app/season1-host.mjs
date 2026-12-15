// 나의 서울 드라마 2화의 저장 통로(장 261215-LIFE-seoul-drama-ep2-play 「누가 언제 2화를 여나」, 「이번 판에서 이룬 것」, 「저장한 뒤」).
// 부모 창(app-shell.mjs, seoul-entry.mjs)이 하나 만들어 들고 쓴다. 내 길의 2화 칸 값(cell)과 2화 재생기가 부르는 통로(story)를 낸다.
//
// 값은 모두 생활 기록의 시즌 1 칸에 있고(season1-store.mjs), 차례와 거절은 진도 기록 모듈이 정한다(experiences/drama/s1/진도기록.mjs). 여기는 셋을 맡는다.
//   든 것      이번 판에서 이룬 것은 서버에서 받은 기록에서 볼 때까지 들고 있는다. 두 곳의 기록이 갈려 다른 쪽을 고르면 이 기기에만 적힌 것이 함께 사라지기 때문이다.
//              고르기 창에서 고를 때(resolve)는 고르지 않은 쪽에만 있던 시즌 1의 사실과 든 것을 고른 기록에 더해, 고른 값을 적는 그 한 번의 쓰기에 함께 싣는다(combine).
//              어디서 온 사실이든 한 규칙(join)으로 더하고, 비어 있는 것만 적는다(fill). 이미 있는 값은 그대로 둔다. 기록을 다시 세운 뒤(settle)에도 남은 것을 같은 규칙으로 적는다.
//              갈렸거나 저장 공간이 없어 기록에 적지 못하면 계정별로 이 기기에 적어 두고, 창을 닫았다 열어도 이어서 적는다(keep, take). 계정이 바뀌면 이 창의 것은 버린다.
//   맞추기     보낼 목록을 보내고 서버 기록을 다시 받는다. 받은 기록이 이 창의 기록과 다를 때만 같은 통로로 다시 세운다. 끊긴 동안에는 세우지 않는다.
//   결과 넷    지원서와 2화 마침은 「서버에서 받은 기록에 이번 값이 있나」로만 가린다. 보낼 목록이 비었는지로 보지 않는다(다른 창의 쓰기로 언제든 다시 찬다).
// 생활 기록(life.progress)과 통로(life.port)는 다시 세울 때마다 바뀌므로 붙잡아 두지 않고 쓸 때마다 읽는다.
import {createSeason1Store,readSeason1,readOver,mergeArrival,ep1WrapAt} from './season1-store.mjs';
import {createLifeProgress,LIFE_PROGRESS_KEY} from './life-progress.mjs';
import {PROGRESS_FIELDS,readArrival} from './seoul-record.mjs';
import {keep4ReadState} from './keep4/keep4-host.mjs';
import {화열수있나,화열기,지원서내기,화마침,적기,진도칸읽기,부스고정,일화마침} from '../drama/s1/진도기록.mjs';

const EP='s1e02',SCENES=5,APPLY_SCENE=2,AUDITION_SCENE=3,WAIT_MS=8000,SAID_MAX=200;
const SAID_KEY='synk.world.season1.said.v1',KEPT_KEY='synk.world.season1.kept.v2:';   // 뒤의 것에는 계정 이름과 칸 이름이 붙는다
const DROPPED_KEY='synk.world.season1.dropped.v1:';   // 계정 이름이 붙는다. 고르기에서 놓은 판의 시작 때(새 판부터 마흔)
const DREAMS=new Set(['idol','actor']),CARD=new Set(['card','left']);
// 기록의 상태(keep4ReadState)와 생활 기록이 던진 오류를 화면이 아는 까닭 이름으로 옮긴다.
const WAITS={loading:'불러오는중',conflict:'고를것있음',unreadable:'읽지못함'};
const THROWN={LIFE_PROGRESS_REJECTED:'고를것있음',REVISION_CONFLICT:'고를것있음',LIFE_PROGRESS_LOADING:'불러오는중',LIFE_PROGRESS_UNREADABLE:'읽지못함'};
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const time=value=>Number.isSafeInteger(value)&&value>=0;
const changed=()=>Object.assign(Error('로그인한 계정이 바뀌었어요.'),{code:'ACCOUNT_CHANGED'});
const refused=reason=>Object.assign(Error(`시즌 1 기록을 적지 못했어요: ${reason}`),{code:'SEASON1_REFUSED',reason});
const reasonOf=error=>error?.reason??THROWN[error?.code]??'저장못함';
const foldFailed=()=>Object.assign(Error('두 기록을 합치지 못해 고르지 않았어요. 잠시 뒤 다시 골라 주세요.'),{code:'SEASON1_FOLD_FAILED'});
const OPENS=new Set(['1화안마침','불러오는중','고를것있음','읽지못함']);   // 2화를 열지 못한 까닭으로 화면이 아는 이름. 그 밖은 모두 「저장못함」이다
// 두 기록이 같은가. 같은 값이라도 적은 쪽에 따라 띄어쓰기가 다를 수 있어 글을 풀어서 견준다.
const sameRecord=(server,text)=>JSON.stringify(server)===JSON.stringify(JSON.parse(text));
const earliest=(...times)=>{const some=times.filter(time);return some.length?Math.min(...some):null;};
const sameApplication=(a,b)=>!!a&&!!b&&a.team===b.team&&a.addr===b.addr;   // 낸 지원서의 정본은 team과 addr다. call은 옛 판의 부스가 바꿀 수 있다
// 지원서의 앞섬: 계정에 저장된 것, 이 기기의 기록(보낼 목록)에 적힌 것, 이 창에서 내고 아직 저장하지 못한 것 차례다. 먼저 낸 지원서가 남는다는 이야기의 규칙(apply)과 같다.
const rank=a=>!a?-1:a.from==='server'?2:a.stored?1:0;

// 기록 한 벌을 2화의 눈으로 읽는다. 이 창의 기록과 서버에서 받은 기록을 같은 눈으로 견주려고 한곳에 둔다.
// ep1At은 1화를 처음 마친 때다. 서울행 장면에는 다시 마친 나중 때가 있을 수 있어 시즌 1 칸의 때가 먼저다.
function look(arrival,season1,dropped=[]){
 const season=readSeason1(season1),record=mergeArrival(readArrival(arrival)??readArrival({version:1}),season1),{team,addr,epOpen,epDone}=진도칸읽기(record);
 const application=team?{call:부스고정(record),team,addr}:null;
 // 지원서 없이 3번 뒤에, 첫 오디션 없이 4번 뒤에 멈춘 자리는 깨진 기록이다. 빠진 것이 남는 장면(2번, 3번)부터 연다. 그대로 이어지면 5번 끝에서 빠진 채로 마친다.
 const open=season.run?.ep===EP&&season.run.day<=SCENES&&!season.runsOver.includes(season.run.at)&&!season.runsDropped.includes(season.run.at)&&!dropped.includes(season.run.at),saved=open?season.run:null,last=!application?APPLY_SCENE:season.firstAudition===null?AUDITION_SCENE:SCENES,run=saved&&saved.day>last?{...saved,day:last}:saved;
 return {record,season,run,application,ep1:일화마침(record),ep1At:season.ep1DoneAt??ep1WrapAt(record),opened:epOpen[EP]??null,doneAt:epDone[EP]??null,first:season.firstAudition,card:CARD.has(record.stage)};
}

export function createSeason1Host({
 life,                  // createLifeSession 결과
 open:isOpen=()=>false, // 2화를 학생에게 여나
 guest=null,            // createGuestSeason1 결과
 now=Date.now,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms)),
 send=()=>{},           // 방문 셈('world_apply_submit')
 choose=()=>false,      // 같은 패널을 고르기 창으로 바꾼다. 고를 것이 없으면 거짓
 toRoad=()=>{},         // 2화 창과 앞 서울행 틀을 치우고 저장된 내 길을 새로 연다
 leave=()=>{},          // 2화 창만 닫는다. 뒤의 내 길이 그대로 깨어난다
 rebuilt=()=>{},        // 통로가 기록을 다시 세웠다(life.remount). 홈과 학교를 새 기록으로 그리는 일은 셸이 맡는다
 device=null,           // 말한 줄 셈과 기록에 적지 못한 것을 두는 localStorage 꼴
}={}){
 const store=createSeason1Store({progress:()=>life.progress});
 const owner=()=>life.owner??null;
 const tell=(fn,...args)=>{try{return fn(...args);}catch(error){console.warn('Season 1 shell callback failed',error?.message);return undefined;}};

 /* ── 읽기 ── */
 const statusOf=port=>{try{return port?.status()??null;}catch{return null;}};
 // 로그인 확인이 어긋나 통로가 멎으면 생활 기록은 「받지 않은 기록이 있음」으로 보이지만 고를 것은 없다. 읽지 못함으로 보고, 다음에 맞출 때 계정 기록을 다시 연다(ready).
 const alive=port=>{const status=statusOf(port);return !!status&&status.phase!=='stopped'&&status.code!=='PLAY_SESSION_ENDED';};
 const readState=()=>owner()===null?'loading':life.port&&!alive(life.port)?'unreadable':keep4ReadState(life.progress,owner(),{loading:life.loading===true});
 const blocked=()=>WAITS[readState()]??null;
 // 이 창의 기록을 2화의 눈으로 읽는다. 이 기기에서 놓은 판은 열린 판으로 내지 않는다(내 길의 「이어 하기」와 여는 자리).
 const mine=()=>{const who=owner();return look(life.progress.arrival(),life.progress.season1(),who&&who!=='guest'?droppedOf(who):[]);};
 const seen=()=>{try{return mine();}catch{return null;}};   // 읽지 못하는 때에는 null
 const version=()=>{try{return life.progress?.revision()??null;}catch{return null;}};
 const lookAt=raw=>object(raw)?look(raw.arrival,raw.season1):null;
 // 서버가 확인해 준 기록. 받은 적이 없거나 계정 통로가 없으면 null이다.
 function confirmed(){let raw=null;try{raw=life.port?.peek()??null;}catch{}return lookAt(raw);}

 /* ── 든 것 ── */
 // ep1, opened, done은 때, first는 첫 오디션, run은 하던 판의 자리, over는 끝낸 판들의 시작 때다(고른 기록에 남은 그 판의 자리를 비우고, 끝낸 판을 되살리지 않는다).
 // application은 지원서 세 값에 둘을 더한 것이다. from은 어디서 보았나('server'는 고르지 않은 쪽인 계정에 저장돼 있던 기록, 'here'는 그 밖), counted는 이미 셌거나 전부터 있던 지원서인가.
 // made는 학생증이다. 1화를 마친 그 판에서 서울행 틀이 저장하려던 값이며, 고른 기록에 학생증이 없을 때만 쓴다. keys는 이 기기에 적어 둔 칸 가운데 이 창이 읽었거나 적은 것의 열쇠다.
 let held=null,gathered=null;
 const hold=who=>held?.who===who?held:(held={who,ep1:null,made:null,opened:null,application:null,first:null,done:null,run:null,over:[],dropped:[],keys:new Set()});
 const empty=h=>!h.over.length&&!h.dropped.length&&['ep1','made','opened','application','first','done','run'].every(item=>h[item]===null);
 const copyOf=h=>({...h,over:[...h.over],dropped:[...h.dropped],alt:[...(h.alt??[])],keys:new Set(h.keys)});   // 더하기(join)와 채우기(fill)는 칸을 갈아 끼우기만 하므로 이 사본으로 든 것이 바뀌지 않는다
 let submitted=null;   // 이 창에서 처음 낸 지원서 {who, application, counted}. 고른 기록에 다시 적어도 세는 것은 한 번이다
 const known=(who,application)=>submitted?.who===who&&sameApplication(submitted.application,application);
 let saving=0;         // 지원서나 마침을 저장하는 중. 그동안 다른 길은 셈을 보내지 않는다
 let finished=null;    // 끝까지 한 판의 객석 수 {who, at, lines}
 let latest=null;      // 가장 새로 낸 통로. 저장을 기다리는 사이 창을 닫고 다시 열었으면, 앞 통로의 늦은 결과가 새 창을 고르기 창으로 바꾸지 않는다

 const collect=who=>{
  if(gathered?.who!==who){let base=null;try{base=life.progress?.arrival()??null;}catch{}gathered={who,base,patch:{}};}
  return gathered;
 };
 // 이번 판의 서울행 값 한 벌. 이번 판에서 새 학생증을 받았으면 이번 판의 값만, 전에 받은 학생증으로 이어 온 판이면 그 위에 더한 값이다. 진도 칸은 넣지 않는다.
 function madeHere(run){
  if(!run)return null;
  const again=time(run.patch.issuedAt)&&CARD.has(run.base?.stage),value=readArrival({...(again?null:run.base),...run.patch,version:1});
  if(!CARD.has(value.stage))return null;
  const {version,updatedAt,...student}=value;for(const field of PROGRESS_FIELDS)delete student[field];
  return student;
 }
 // 사실 한 벌을 든 것에 더한다. 이 창의 기록이든, 고르지 않은 쪽이든, 이 기기에 적어 둔 칸이든 이 규칙 하나로 더한다.
 //   때는 이른 쪽이다. 갈린 채 이 창에서 다시 마쳤어도 다른 쪽에서 먼저 마쳤으면 그 때가 남는다. 끝낸 판은 합치고(새 판부터 마흔), 학생증은 먼저 든 것이다.
 //   하던 판은 같은 판이면 더 나아간 쪽, 다른 판이면 먼저 든 것이다. 고른 기록에 다른 판이 있으면 적을 때 놓는다(fill).
 //   끝낸 판은 어디서 왔든 더한다. 든 판이 끝낸 판이거나 이 기기에서 놓은 판이면 놓고, 다른 쪽의 열린 판을 받는다.
 //   지원서는 앞서는 쪽이 이긴다(rank): 계정에 저장된 것, 이 기기의 기록에 적힌 것, 이 창에서 내고 아직 저장하지 못한 것 차례다. 고른 기록에 지원서가 있으면 적을 때 그것이 이긴다(fill).
 function join(h,facts){
  h.ep1=earliest(h.ep1,facts.ep1);h.opened=earliest(h.opened,facts.opened);h.done=earliest(h.done,facts.done);
  if(facts.first&&!(h.first?.at<=facts.first.at))h.first=facts.first;
  if(facts.made)h.made??=facts.made;
  h.over=readOver([...h.over,...facts.over]);h.dropped=readOver([...h.dropped,...(facts.dropped??[])].filter(at=>!h.withdrawn?.has(at)));   // 계정 기록에 적힌 놓은 판은 고른 글에도 남긴다(뒤집은 앞 고르기가 놓은 것은 빼고)
  const dropped=droppedOf(h.who),gone=at=>h.over.includes(at)||h.dropped.includes(at)||dropped.includes(at);
  if(h.run&&gone(h.run.at))h.run=null;
  const run=facts.run&&!gone(facts.run.at)?facts.run:null;
  if(run&&(!h.run||(h.run.at===run.at&&h.run.day<run.day)))h.run=run;
  else if(run&&h.run&&h.run.at!==run.at)h.alt=[...(h.alt??[]),run];
  const next=facts.application;
  if(next&&rank(next)>rank(h.application))h.application=next;
  // 닫힌 창이 내고 아직 세지 못한 지원서다(이 기기에 적어 둔 칸에서 왔다). 기록에 닿으면 이 창이 한 번 센다
  if(next?.counted===false&&!submitted&&sameApplication(h.application,next))submitted={who:h.who,application:next,counted:false};
 }
 // 기록 한 벌(look의 값)에 있는 시즌 1의 사실. 기록에 있는 지원서는 전부터 있던 것이라 다시 적어도 세지 않는다.
 const factsOf=(who,saved,from)=>({ep1:saved.ep1At,made:saved.card?{who,base:null,patch:saved.record}:null,opened:saved.opened,done:saved.doneAt,first:saved.first,run:saved.run,over:saved.season.runsOver,dropped:saved.season.runsDropped,application:saved.application&&{...saved.application,from,counted:true,stored:true}});
 // 그 기록에 있는 시즌 1의 사실을 든다. 이 창의 기록이면 이번 판이 딛고 선 것이고(고른 기록에 지원서가 없으면 2화 마침을 적을 수 없다), 고르지 않은 쪽의 기록이면 그쪽에만 있던 것이다.
 function remember(h,saved=seen(),from='here'){if(saved)join(h,factsOf(h.who,saved,from));}
 // 서버에서 받은 기록에서 본 것은 놓는다. 갈렸거나 보낼 것이 남은 동안에는 고르기에서 그 기록이 다시 바뀔 수 있어 들고 있는다.
 function release(h){
  const server=confirmed(),status=statusOf(life.port);
  if(!server||status?.phase!=='synced'||status.pending||status.rejected)return;
  if(server.season.ep1DoneAt!==null)h.ep1=null;
  if(server.card||!madeHere(h.made))h.made=null;
  if(server.opened!==null)h.opened=null;
  if(sameApplication(server.application,h.application))h.application=null;
  if(server.first!==null)h.first=null;
  if(server.doneAt!==null)h.done=null;
  if(h.run&&server.season.run?.at===h.run.at&&server.season.run.day>=h.run.day)h.run=null;
  h.over=h.over.filter(at=>!server.season.runsOver.includes(at)&&fits(server.season.runsOver,at));
  h.dropped=h.dropped.filter(at=>!server.season.runsDropped.includes(at)&&fits(server.season.runsDropped,at));
  if(h.run&&(server.season.runsOver.includes(h.run.at)||server.season.runsDropped.includes(h.run.at)||droppedOf(h.who).includes(h.run.at)))h.run=null;   // 다른 곳에서 끝냈거나 놓은 판
 }
 // 기록에 적지 못한 것은 계정별로 이 기기에 적어 둔다. 적을 때마다 든 것 한 벌을 새 열쇠에 통째로 적고, 적은 칸은 고치지 않는다. 읽을 때는 그 계정의 칸을 모두 든 것에 더한다(take).
 // 지우는 것은 이 창이 읽었거나 적은 칸뿐이다. 창 사이의 localStorage는 늦게 보일 수 있어 한 칸을 함께 고쳐 쓰면 한쪽이 사라지는데, 칸마다 열쇠가 다르면 다른 창이 그사이 새로 적은 칸은 지워지지 않는다.
 const keptPrefix=who=>`${KEPT_KEY}${encodeURIComponent(who)}:`;
 const newKey=who=>keptPrefix(who)+(globalThis.crypto?.randomUUID?.()??`${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);
 function keptKeys(who){
  const prefix=keptPrefix(who),keys=[];
  try{for(let index=0;index<(device?.length??0);index++){const key=device.key(index);if(key?.startsWith(prefix))keys.push(key);}}catch{/* 읽지 못하면 없는 것으로 본다 */}
  return keys;
 }
 // 적어 둔 칸 하나를 사실 한 벌로 읽는다. 깨진 칸은 null이고, 칸 안의 깨진 값은 그 값만 없는 것으로 읽는다.
 function factsIn(who,text){
  let value=null;try{value=JSON.parse(text);}catch{}
  if(!object(value)||value.version!==2)return null;
  const season=readSeason1({ep1DoneAt:value.ep1,run:value.run,runsOver:value.over,runsDropped:value.dropped,firstAudition:value.first}),student=object(value.made)?madeHere({base:null,patch:value.made}):null,a=value.application;
  const application=object(a)&&typeof a.team==='string'&&typeof a.call==='string'&&(typeof a.addr==='string'||a.addr===null)?{call:a.call,team:a.team,addr:a.addr,from:a.from==='server'?'server':'here',counted:a.counted!==false,stored:a.stored===true}:null;
  return {ep1:season.ep1DoneAt,made:student&&{who,base:null,patch:student},opened:time(value.opened)?value.opened:null,done:time(value.done)?value.done:null,first:season.firstAudition,run:season.run,over:season.runsOver,dropped:season.runsDropped,application};
 }
 function take(h){
  for(const key of keptKeys(h.who)){
   if(h.keys.has(key))continue;
   let text=null;try{text=device.getItem(key);}catch{/* 못 읽은 칸은 다음에 다시 읽는다 */}
   const facts=typeof text==='string'?factsIn(h.who,text):null;
   if(facts){join(h,facts);h.keys.add(key);}
  }
 }
 function forget(h){for(const key of h.keys)try{device?.removeItem(key);}catch{/* 다음에 다시 지운다 */}h.keys.clear();}
 function keep(h){
  if(!device)return;
  const {application}=h,key=newKey(h.who);
  const entry={version:2,ep1:h.ep1,made:madeHere(h.made),opened:h.opened,done:h.done,first:h.first,run:h.run,over:h.over,dropped:h.dropped,
   application:application&&{call:application.call,team:application.team,addr:application.addr,from:application.from,stored:application.stored===true,counted:application.counted||(known(h.who,application)&&submitted.counted)}};
  try{device.setItem(key,JSON.stringify(entry));}catch{return;}   // 저장 공간이 없으면 이 창이 떠 있는 동안만 든다. 앞서 적은 칸도 그대로 둔다
  forget(h);h.keys.add(key);   // 새 칸에 든 것이 모두 있으니 이 창이 읽었거나 적은 칸은 지운다
 }
 const carries=who=>held?.who===who||keptKeys(who).length>0;
 // 기록의 끝낸 판 목록에 더해도 마흔 개 안에 남는 시작 때인가. 밀려날 것은 적어도 남지 않으므로 든 것에서 놓는다.
 const fits=(runsOver,at)=>readOver([...runsOver,at]).includes(at);
 // 고르기에서 놓은 판. 계정 기록에는 적지 않고(「계정」을 고르기만 해도 계정 기록이 바뀌어 다른 기기의 다음 저장이 까닭 없이 갈린다) 이 기기에 둔다.
 // 같은 기기의 어느 창이든 그 판을 들거나, 자리에서 읽거나, 내 길에 내지 않는다. 놓은 판을 든 다른 기기는 그 판의 쓰기가 아직 서버에 닿지 않았으므로(닿았으면 놓았다) 스스로 갈려 고른다.
 const droppedOf=who=>{try{return readOver(JSON.parse(device?.getItem(DROPPED_KEY+encodeURIComponent(who))||'[]'));}catch{return [];}};
 const undrop=(who,starts)=>{if(!starts?.length)return;try{device?.setItem(DROPPED_KEY+encodeURIComponent(who),JSON.stringify(droppedOf(who).filter(at=>!starts.includes(at))));}catch{/* 다음 고르기가 다시 셈한다 */}};
 let pendingDecision=null;   // 보내지 못한 고르기가 정한 것 {who, before(그 고르기 앞의 든 것), dropped(이 기기에 놓은 판)}
 const drop=(who,starts)=>{try{device?.setItem(DROPPED_KEY+encodeURIComponent(who),JSON.stringify(readOver([...starts,...droppedOf(who)])));}catch{/* 적지 못하면 이 창의 든 것에서만 놓는다 */}};

 /* ── 적기 ── */
 // 적을 곳. 기본은 이 창의 생활 기록(live)이고, 고르는 순간에는 고른 기록 글을 연 메모리 위의 생활 기록이다(fillText).
 const live={progress:()=>life.progress,store,guard(){const why=blocked();if(why)throw refused(why);}};
 const lookIn=target=>{const progress=target.progress(),who=owner();return look(progress.arrival(),progress.season1(),who&&who!=='guest'?droppedOf(who):[]);};
 function seat(patch,target=live){
  for(let turn=0;turn<2;turn++)if(target.store.자리적기(patch,target.store.판()))return;
  throw refused('저장충돌');
 }
 // 학생증과 1화 마침을 한 번의 저장에 적는다. 1화를 다시 마친 학생의 장면 기록에는 나중 때가 있으므로, 처음 마친 때를 같은 저장에 적어야 그 때가 남는다. 기록에 마친 때가 있으면 그대로 둔다.
 function enrol(arrival,at,target=live){
  const first=at!==null&&lookIn(target).ep1At===null;
  if(arrival||first)target.progress().setSeason1({arrival,season1:first?{ep1DoneAt:at}:null});
 }
 // 하던 판의 자리. 끝낸 판이 남아 있으면 비우고(곧바로 다시 하던 중이면 그 판의 자리로), 자리가 없으면 이번 자리를, 같은 판이면 더 나아간 쪽을 두고, 다른 판이면 건드리지 않는다(undefined).
 // 끝낸 판(runsOver)과 이 기기에서 놓은 판은 시작 때로만 가린다. 이 창이 하던 판이라도 다른 곳에서 끝냈거나 놓았으면 되살리지 않고, 저장된 자리에 있으면 비운다.
 // 묵은 기록이 덮어 지운 판이면 되살린다.
 function seatOf(h,{season}){
  const gone=new Set([...season.runsOver,...h.over,...season.runsDropped,...h.dropped,...droppedOf(h.who)]),saved=season.run,run=h.run&&!gone.has(h.run.at)?h.run:null;
  if(saved?.ep===EP&&gone.has(saved.at))return run;
  if(!saved)return run??undefined;
  return run&&saved.ep===EP&&saved.at===run.at&&saved.day<run.day?{...saved,day:run.day}:undefined;
 }
 // 든 것 가운데 지금 기록에 비어 있는 것만 차례로 적는다. 막히면 까닭을 던지고, 못 적은 것은 든 채로 남는다.
 function fill(h,target=live){
  if(owner()!==h.who)throw changed();
  if(empty(h))return;
  target.guard();
  if(!lookIn(target).card){const student=madeHere(h.made);if(student)enrol(student,h.ep1,target);}
  const saved=lookIn(target);let next={};
  // 자리의 문에 적을 것은 모아 두었다가 모듈이 적기 바로 앞과 맨 끝에서 한 번에 적는다. 1화 마침과 첫 오디션이 이미 있으면 그대로 두는 일은 그 문이 한다.
  const write=()=>{if(Object.keys(next).length)seat(next,target);next={};};
  const module=(work,...args)=>{write();const result=적기(target.store,work,...args);if(!result.ok)throw refused(result.까닭);return result;};
  if(h.ep1!==null)next.ep1DoneAt=earliest(h.ep1,saved.ep1At);   // 고른 옛 기록에 시즌 1 칸 없이 마침 장면만 있어도 그 이른 때가 남는다
  if(h.opened!==null&&saved.opened===null)module(화열기,EP,{때:h.opened});
  if(h.application){
   if(saved.application)h.application={...saved.application,from:'here',counted:true,stored:true};   // 고른 기록에 있는 지원서가 이긴다(다른 곳에서 먼저 냈거나 고른 쪽에 있던 것이다)
   else{const sent=module(지원서내기,{call:h.application.call,picked:h.application.team});if(sent.처음&&!h.application.counted&&!known(h.who,sent.값))submitted={who:h.who,application:sent.값,counted:false};}
  }
  if(h.first)next.firstAudition=h.first;
  if(h.done!==null&&saved.doneAt===null)module(화마침,EP,{때:h.done});
  const here=lookIn(target),run=seatOf(h,here),over=h.over.filter(at=>!here.season.runsOver.includes(at)&&fits(here.season.runsOver,at));
  if(run!==undefined)next.run=run;
  else if(h.run&&here.season.run&&here.season.run.at!==h.run.at)h.run=null;   // 고른 기록에 다른 판이 있으면 그 판이 이긴다. 든 판은 놓아, 그 판이 다른 곳에서 끝난 뒤에 되살아나지 않게 한다
  if(h.run&&(here.season.runsOver.includes(h.run.at)||here.season.runsDropped.includes(h.run.at)||droppedOf(h.who).includes(h.run.at)))h.run=null;   // 끝났거나 놓은 판은 든 것에서도 놓는다
  const dropped=h.dropped.filter(at=>!here.season.runsDropped.includes(at)&&fits(here.season.runsDropped,at));if(dropped.length)next.runsDropped=dropped;
  h.dropped=h.dropped.filter(at=>fits(here.season.runsDropped,at));
  h.over=h.over.filter(at=>fits(here.season.runsOver,at));
  if(over.length)next.runsOver=over;
  write();
 }
 // 고른 기록 글에 든 것을 채운 글. 그 글을 메모리 위의 생활 기록(계정 꼴)으로 열어 fill을 그대로 돌리므로 진도 모듈의 쓰기 규칙이 같다. 채운 것이 없으면 받은 글 그대로다.
 // 채우다 막혀도 그때까지 채운 글을 낸다(남은 것은 든 것에 있어 기록을 다시 세운 뒤 채운다). 다만 고르지 않은 쪽에 있던 지원서나 1화 마침이 그 글에 없으면
 // 그 글로 덮는 쓰기가 그것을 지우므로 던져서 고르기를 멈춘다.
 function fillText(h,text,other=null,otherFrom='here',expect={}){
  const memory=new Map(typeof text==='string'?[[LIFE_PROGRESS_KEY,text]]:[]);
  const storage={getItem:key=>memory.get(key)??null,setItem(key,value){memory.set(key,String(value));},removeItem(key){memory.delete(key);}};
  const progress=createLifeProgress({storage,owner:h.who,mode:'account',now});
  const before=memory.get(LIFE_PROGRESS_KEY);
  try{fill(h,{progress:()=>progress,store:createSeason1Store({progress:()=>progress}),guard(){}});}catch(error){console.warn('Season 1 fold stopped',error?.message);}
  const after=memory.get(LIFE_PROGRESS_KEY),result=after===before?text:after??null;
  let made=null,was=null;try{made=lookAt(JSON.parse(result));}catch{}try{was=lookAt(JSON.parse(text));}catch{}
  // 고른 쪽에 지원서가 없었으면 고르지 않은 쪽에 적혀 있던 지원서가 바뀌지 않고 남아야 한다. 든 것에 그보다 앞서는 지원서가 있을 때만 그것이다.
  const theirs=other?.application?{...other.application,from:otherFrom,stored:true}:null,want=theirs&&!was?.application?(rank(h.application)>rank(theirs)?h.application:theirs):null;
  // 학생증, 1화 마침, 첫 오디션, 2화를 연 때와 마친 때도 같다. 고르지 않은 쪽에 있고 고른 쪽에 없던 것이 합친 글에 없으면 그 글로 덮는 쓰기가 그것을 지운다.
  const lost=other&&['ep1At','first','opened','doneAt'].some(key=>other[key]!=null&&was?.[key]==null&&made?.[key]==null);
  if(other&&((want&&!sameApplication(made?.application,want))||lost||(other.card&&!was?.card&&!made?.card)))throw foldFailed();
  // 남길 판의 자리, 끝낸 판, 놓은 판도 합친 글에 있어야 한다(자리 쓰기가 크기 제한 등으로 막혀 판이 빠진 글로 계정을 덮지 않게)
  const season=made?.season;
  if(expect.run&&made?.run?.at!==expect.run.at&&!(season?.runsOver.includes(expect.run.at)))throw foldFailed();
  if(h.over.some(at=>fits(was?.season.runsOver??[],at)&&!season?.runsOver.includes(at))||h.dropped.some(at=>fits(was?.season.runsDropped??[],at)&&!season?.runsDropped.includes(at)))throw foldFailed();
  return result;
 }
 // 적어 본다. 적혔으면 null, 막혔으면 까닭 이름이다. 막히면 든 것을 이 기기에 적어 둔다. 계정이 바뀌었으면 던진다.
 function attempt(h){
  take(h);
  try{fill(h);forget(h);return null;}
  catch(error){
   if(owner()!==h.who)throw changed();
   if(!error?.code)console.warn('Season 1 save failed',error?.message);
   keep(h);return reasonOf(error);
  }
 }
 // 처음 낸 지원서를 한 번 센다. 남은 기록에 다른 지원서가 있으면 세지 않고 잊는다. 이름, 팀, 부르는 말은 싣지 않는다.
 function count(saved){
  if(!submitted||submitted.counted||submitted.who!==owner()||!saved)return;
  if(!sameApplication(saved,submitted.application)){submitted=null;return;}
  submitted.counted=true;tell(send,'world_apply_submit');
 }
 // 다음 기회: 본 것은 놓고 못 적은 것을 다시 적는다.
 function resume(h){
  release(h);const why=attempt(h);
  if(why===null&&!saving)count(seen()?.application);
  return why;
 }

 /* ── 맞추기 ── */
 const stay=who=>{if(owner()!==who)throw changed();};
 const timer=()=>Promise.resolve(wait(WAIT_MS)).then(()=>true);
 // 기다린 일이 끝났으면 거짓, 먼저 시간이 다 됐으면 참이다. 늦게 온 실패도 여기서 받아 둔다.
 const late=(work,limit)=>Promise.race([Promise.resolve(work).then(()=>false,()=>false),limit]);
 // 기록을 세우는 중이면 기다리고, 통로가 멎었거나 계정 기록을 열지 못해 이 기기 기록으로 떨어져 있으면 계정 기록을 다시 연다(떨어진 기록에 적은 값은 계정에 닿지 않는다).
 async function ready(who,limit){
  const built=async()=>{for(let turn=0;life.loading&&turn<5;turn++)if(await late(life.ready,limit))return false;stay(who);return true;};
  const standing=()=>!life.loading&&alive(life.port)&&!!life.progress;
  if(!await built())return false;
  if(standing())return true;
  if(await late(life.reload(),limit)||!await built())return false;      // 다시 여는 사이 셸이 한 번 더 세우면 그것까지 기다린다
  return standing();
 }
 async function align(who,limit){
  for(let turn=0;turn<3;turn++){
   if(!await ready(who,limit))return;
   const port=life.port;let answered=false;
   if(await late(port.retry().then(()=>{answered=true;}),limit))return;
   stay(who);
   if(life.port!==port)continue;                                        // 그사이 기록이 다시 섰다
   const status=statusOf(port);
   if(!answered||!status||status.rejected||status.phase==='conflict')return;   // 끊김, 갈림, 받지 않음: 지금 기록을 그대로 둔다
   if(status.pending)continue;                                          // 다른 창의 쓰기가 또 들어왔다
   let behind=false;try{const server=port.peek();behind=server!==null&&!sameRecord(server,life.progress.savedText());}catch{}
   if(!behind)return;
   if(tell(()=>life.remount(life.epoch))!==false){tell(rebuilt);return;}        // 거짓이면 그사이 기록이 다시 섰다. 새로 선 기록을 기다렸다 처음부터 다시 본다
  }
 }

 /* ── 저장한 뒤 ── */
 const meets=(now,goal)=>now.ep1&&now.opened!==null&&(!goal.application||sameApplication(now.application,goal.application))
  &&(!goal.first||now.first!==null)&&(!goal.done||now.doneAt!==null)&&(goal.over===undefined||now.season.runsOver.includes(goal.over));
 // 장의 결과 표. 위에서부터 보아 처음 맞는 하나다.
 function judge(goal){
  const server=confirmed(),state=readState(),here=seen();
  if(server&&meets(server,goal))return 'account';
  if(state==='conflict'||(server?.application&&goal.application&&!sameApplication(server.application,goal.application)))return 'choose';
  if(state!=='ready'||!here||!meets(here,goal))return 'failed';
  return 'device';
 }
 // 지원서와 2화 마침이 함께 쓰는 길: 적고, 맞추고, 막혔거나 다시 선 기록에 빈 것을 마저 적고, 표대로 답한다.
 async function deliver(h,goalOf,shown){
  saving++;
  try{
   const limit=timer(),who=h.who;
   attempt(h);
   await align(who,limit);stay(who);
   const before=version(),why=attempt(h);
   if(why===null&&version()!==before){await align(who,limit);stay(who);}
   const goal=goalOf(),result=judge(goal);release(h);
   if(result==='account'||result==='device')count(goal.application);
   // 고를 것이 없다(다른 창에서 이미 골랐거나, 다른 기기에서 낸 지원서가 먼저 있다). 지금 기록의 내 길을 연다.
   if(result==='choose'&&shown()&&tell(choose)!==true){count(seen()?.application);tell(toRoad);}
   return {result,...(result==='failed'?{reason:why??'저장못함'}:{})};
  }finally{saving--;}
 }

 /* ── 말한 줄 셈 ── 쉬었다 와도 앞 장면의 팬이 빠지지 않게 하던 판의 시작 때와 함께 이 기기에 둔다. 다른 판이면 비우고 새로 센다. 못 적어도 이야기는 막지 않는다. */
 let tally=null;
 const saidKey=who=>`${SAID_KEY}:${encodeURIComponent(who)}`;   // 계정마다 따로 둔다. 같은 기기의 다른 계정이 다른 판을 해도 덮이지 않는다
 const spoken=value=>Number.isSafeInteger(value)&&value>0?value:0;
 // 읽을 때마다 이 기기의 셈을 다시 읽어 장면마다 큰 쪽을 둔다. 같은 기기의 다른 창이 같은 판을 이어 하며 센 줄도 빠지지 않는다.
 function tallyOf(who,at){
  if(!(tally?.who===who&&tally.at===at))tally={who,at,said:{}};
  let saved=null;try{saved=JSON.parse(device?.getItem(saidKey(who))||'null');}catch{}
  if(object(saved)&&saved.at===at&&object(saved.said))for(let scene=1;scene<SCENES;scene++){const lines=spoken(saved.said[scene]);if(lines>(tally.said[scene]??0))tally.said[scene]=lines;}
  return tally;
 }
 function say(who,at,scene,lines){
  const now=tallyOf(who,at);if(spoken(lines)<=(now.said[scene]??0))return;
  now.said[scene]=spoken(lines);try{device?.setItem(saidKey(who),JSON.stringify({at:now.at,said:now.said}));}catch{}
 }

 /* ── 2화 재생기의 통로 ── 만든 때의 주인에게 묶인다. 같은 계정의 새 로그인에는 그대로 이어 적는다. */
 function story(){
  const who=owner(),ticket=latest={};let playing=null;finished=null;
  const check=()=>stay(who),shown=()=>latest===ticket;
  const advance=(h,day)=>{if(playing&&playing.day<day){playing={...playing,day};h.run=playing;}};
  return Object.freeze({version:1,ep:EP,
   async open(){
    check();finished=null;
    if(who===null||who==='guest')return {ok:false,reason:'읽지못함'};
    await align(who,timer());check();
    const h=hold(who),no=why=>({ok:false,reason:OPENS.has(why)?why:'저장못함'});
    try{
     let why=blocked();if(why)return no(why);
     take(h);release(h);remember(h);
     const before=mine(),at=now();
     if(h.ep1===null)return no(화열수있나(before.record,EP).까닭);
     // 끝냈지만 마침을 적지 못해 자리에 남은 판은 마지막 장면부터 다시 연다(그 자리에 머물고, 닫았다 열면 마지막 장면부터). 적지 못한 마침도 함께 놓아
     // 마친 때만 적히고 같은 판이 다시 열리는 일이 없게 한다. 다시 끝낼 때 함께 적는다.
     if(before.run&&h.over.includes(before.run.at)){h.over=h.over.filter(start=>start!==before.run.at);if(before.doneAt===null)h.done=null;}
     h.opened??=at;
     why=attempt(h);if(why)return no(why);                               // 1화 마침, 화열기, 앞서 못 적은 것
     const saved=mine(),run=saved.run??{ep:EP,day:1,dream:saved.record.dream??'idol',again:saved.doneAt!==null,at};
     seat({run});playing=run;h.run=run;
     if(!saving)count(saved.application);
     const {record,application,doneAt}=saved;
     return {ok:true,run:{scene:run.day,dream:run.dream,again:run.again},student:{name:record.name,nameEn:record.nameEn,from:record.from},call:application?.call??record.call,application,done:doneAt!==null};
    }catch(error){
     check();if(!error?.code)console.warn('Season 1 open failed',error?.message);
     return no(reasonOf(error));
    }
   },
   async sceneEnd({scene,dream=null,said=0}={}){
    check();
    if(!playing||!Number.isSafeInteger(scene)||scene<1||scene>=SCENES)return {ok:false};
    const h=hold(who),past=playing.day>scene;
    remember(h);say(who,playing.at,scene,said);
    if(scene===AUDITION_SCENE)h.first??={dream:DREAMS.has(dream)?dream:playing.dream,at:now()};
    advance(h,scene+1);
    if(life.loading)await late(life.ready,timer());
    check();return {ok:attempt(h)===null||past};
   },
   async apply({call='',picked=null}={}){
    check();
    if(!playing)return {result:'failed',reason:'저장못함'};
    const chosen=지원서내기({scenes:[{id:'s1e01.wrap',at:0}]},{call,picked});   // 낼 수 있는 고름인지와 세 값은 모듈이 정한다
    if(!chosen.ok)return {result:'failed',reason:chosen.까닭};
    const h=hold(who);remember(h);
    // 이미 낸 지원서가 있으면 그것이 남는다. 이 창의 기록에 있거나, 고르지 않은 쪽 기록(계정이나 이 기기의 보낼 목록)에 적혀 있어 들고 있는 것이다
    const before=seen()?.application??(rank(h.application)>0?h.application:null),application=before?{call:before.call,team:before.team,addr:before.addr}:chosen.값;
    if(!before)h.application={...application,from:'here',counted:false,stored:false};
    advance(h,APPLY_SCENE+1);
    const answer=await deliver(h,()=>({application}),shown);
    return answer.result==='account'||answer.result==='device'?{...answer,application:seen()?.application??application}:answer;
   },
   async finish({t2=false,tr=false}={}){
    check();
    if(!playing)return {result:'failed',reason:'저장못함'};
    const h=hold(who),{at}=playing;
    const n=Object.values(tallyOf(who,at).said).reduce((sum,lines)=>sum+lines,0);
    finished={who,at,lines:{n:Math.min(n,SAID_MAX),t2:t2===true,tr:tr===true}};
    remember(h);h.done??=now();h.run=null;h.over=readOver([at,...h.over]);
    return deliver(h,()=>({application:seen()?.application??h.application,first:true,done:true,over:at}),shown);
   },
   road(){check();tell(leave);},
  });
 }

 /* ── 부모 창이 부르는 것 ── */
 function cell({keep=false}={}){
  if(!isOpen())return null;
  const value=(state,scene=null,reason=null)=>({state,scene,reason});
  if(owner()==='guest')return value(guest?.done()?'login':'locked');
  const why=blocked(),now=why?null:seen();
  if(!now)return value('wait',null,why??'읽지못함');
  if(!화열수있나(now.record,EP).ok)return value('locked');
  if(keep)return value('saved');
  if(now.run)return value('continue',now.run.day);
  return value(now.doneAt===null?'start':'done');
 }
 return Object.freeze({
  cell,story,
  begin(){gathered=null;},
  gather(patch){const who=owner();if(who&&who!=='guest'&&object(patch))Object.assign(collect(who).patch,JSON.parse(JSON.stringify(patch)));},
  ep1Done(){
   const who=owner();
   if(who==='guest'){guest?.mark();return;}
   if(!who)return;
   const h=hold(who);h.ep1??=seen()?.ep1At??now();h.made=collect(who);
   try{attempt(h);}catch{/* 그새 계정이 바뀌었다. 든 것은 새 계정에 쓰이지 않는다 */}
  },
  // 고르기 창에서 고른 쪽을 이 계정의 기록으로 정한다. 시즌 1의 사실(1화 마침, 학생증, 지원서, 첫 오디션, 2화를 연 때와 마친 때, 하던 판)은 고르지 않은 쪽에만 있어도 잃지 않는다:
  // 통로가 서버 기록을 새로 받은 뒤 아무것도 적거나 지우기 전에 고른 글과 고르지 않은 쪽 글을 넘기면(combine), 고르지 않은 쪽의 사실과 든 것을 고른 글에 채운 글 한 벌을 돌려준다.
  // 통로는 고른 값 대신 그 글을 한 번에 적으므로, 고르는 사이 창을 닫아도 그 쓰기는 보낼 목록에 남고 다른 기기가 그사이 계정을 바꿨으면 다시 고르게 된다.
  // 하던 판은 하나만 남는다(고른 기록의 열린 판, 없으면 든 판, 그다음 고르지 않은 쪽의 판). 남지 않은 열린 판은 모두 이 기기의 놓은 판으로 적어,
  // 이 기기의 어느 창도 다시 들지 않는다. 고른 뒤 다른 곳에서 남은 판을 끝내도 놓은 판이 되살아나지 않는다.
  // 「이 기기」를 고르면 고르지 않은 쪽은 계정에 저장돼 있던 기록이다.
  async resolve(choice,{all=false}={}){
   const who=owner(),from=choice==='local'?'server':'here';
   const read=text=>{if(typeof text!=='string')return null;try{return lookAt(JSON.parse(text));}catch{return null;}};   // 읽지 못하는 기록에서는 들 것이 없다
   let decided=null,applied=false;
   const combine=(chosenText,otherText)=>{
    if(!who||who==='guest'||owner()!==who)return chosenText;
    // 든 것의 사본으로 셈한다. 고른 값이 보낼 목록에 적히지 못하면 든 것은 그대로 남아 반대쪽을 골라도 쓰인다.
    // 보내지 못한 앞 고르기가 있으면(통로가 아직 그 쓰기를 든다) 그 고르기 앞의 든 것에서 다시 셈하고 그 고르기가 이 기기에 놓은 판도 거둔다(마지막 고름만 남는다)
    const prev=pendingDecision?.who===who&&life.port?.choosing?.()?pendingDecision:null;if(prev)undrop(who,prev.dropped);
    const base=prev?prev.before:hold(who),before=copyOf(base);
    const h=copyOf(base),other=read(otherText),chosen=read(chosenText),withdrawn=new Set(prev?.accountDropped??[]);h.withdrawn=withdrawn;
    h.over=readOver([...h.over,...(chosen?.season.runsOver??[]),...(other?.season.runsOver??[])]);h.dropped=readOver([...h.dropped,...(chosen?.season.runsDropped??[]),...(other?.season.runsDropped??[])].filter(at=>!withdrawn.has(at)));
    for(const key of keptKeys(who)){let text=null;try{text=device.getItem(key);}catch{}const facts=typeof text==='string'?factsIn(who,text):null;if(facts){h.over=readOver([...h.over,...facts.over]);h.dropped=readOver([...h.dropped,...(facts.dropped??[])]);}}   // 이 기기 칸들의 끝낸 판과 놓은 판도 먼저 더한다
    if(h.run&&(h.over.includes(h.run.at)||h.dropped.includes(h.run.at)||droppedOf(who).includes(h.run.at)))h.run=null;
    take(h);if(other)remember(h,other,from);
    // 끝냈거나 이 기기에서 앞서 놓은 판은 열린 판으로 치지 않는다(고른 쪽과 든 것의 끝낸 판, 놓은 판 목록을 모두 본다).
    const gone=new Set([...(chosen?.season.runsOver??[]),...h.over,...h.dropped,...droppedOf(who)]),dropped=[];
    const runs=[chosen?.run,h.run,other?.run].map(run=>run&&!gone.has(run.at)?run:null),kept=runs.find(Boolean)??null;
    for(const run of runs)if(run&&run.at!==kept.at&&!dropped.includes(run.at))dropped.push(run.at);
    // 「이 기기」를 고를 때 계정 쪽의 판을 놓으면 그 판은 다른 기기에도 있을 수 있어 고른 글에 함께 적는다(이 고르기는 어차피 계정 기록을 바꾼다)
    const accountDropped=choice==='local'&&runs[2]&&runs[2].at!==kept?.at?[runs[2].at]:[];
    if(accountDropped.length)h.dropped=readOver([...accountDropped,...h.dropped]);
    // 남은 판의 자리는 시작 때가 같은 후보 가운데 가장 나아간 장면이다. 고른 기록의 자리보다 나아간 것이 없으면 그 자리는 그대로 두고, 다른 쪽 판이 남으면 그 판을 적는다.
    const far=kept?[...runs,...(h.alt??[])].filter(run=>run?.at===kept.at).reduce((best,run)=>run.day>best.day?run:best):null;
    h.run=!kept?null:kept===runs[0]?(far.day>kept.day?far:null):far;
    const text=fillText(h,chosenText,other,from,{run:kept});decided={h,dropped,before,accountDropped};
    return text;
   };
   // 고른 값이 보낼 목록에 적힌 바로 그때(같은 순간이라 창을 닫아도 둘이 함께 남는다) 셈한 것을 이 창이 든 것으로 삼아 이 기기에 다시 적고, 놓은 판을 이 기기에 적는다.
   const stored=()=>{
    applied=true;
    if(!decided||owner()!==who)return;
    const h=Object.assign(hold(who),decided.h);if(empty(h))forget(h);else keep(h);
    pendingDecision={who,before:decided.before,dropped:decided.dropped,accountDropped:decided.accountDropped};
    if(decided.dropped.length)drop(who,decided.dropped);
   };
   // 고른 값이 보낼 목록에 적힌 뒤에 난 오류(보내기 끊김, 새 갈림)에는 applied를 단다. 고른 것은 이미 이 기기의 기록이라 셸은 그때도 기록을 다시 세운다.
   try{return await life.port.resolve(choice,{combine,stored,all});}
   catch(error){if(applied&&error&&typeof error==='object')try{error.applied=true;}catch{/* 얼린 오류는 그대로 던진다 */}throw error;}
  },
  async settle(){const who=owner();return {ok:!who||who==='guest'||!carries(who)||resume(hold(who))===null};},
  async recheck(options){
   const who=owner();
   if(isOpen()&&who&&who!=='guest')try{await align(who,timer());if(carries(who))resume(hold(who));}catch{/* 그새 계정이 바뀌었다 */}
   return cell(options);
  },
  moveGuest({arrival=null}={}){
   const who=owner();if(!who||who==='guest'||blocked())return {ok:false};
   const at=earliest(guest?.done()?ep1WrapAt(guest.merge(readArrival({version:1}))):null,ep1WrapAt(readArrival(arrival)));
   try{
    enrol(arrival,at);
    if(at===null)return {ok:true};
    const h=hold(who);h.ep1??=at;if(arrival)h.made??={who,base:null,patch:JSON.parse(JSON.stringify(arrival))};   // 바로 갈려 학생증 없는 쪽을 골라도 옮긴 학생증이 남는다
    return {ok:true};
   }catch{return {ok:false};}
  },
  // 그 판이 이 창의 기록에서 끝나 있을 때만 낸다. 저장하지 못한 채 닫았으면 아직 앉히지 않는다.
  lines(){const saved=finished?.who===owner()?seen():null;return saved&&saved.doneAt!==null&&saved.season.runsOver.includes(finished.at)?{...finished.lines}:null;},
  drop(){held=gathered=submitted=finished=tally=null;},
 });
}
