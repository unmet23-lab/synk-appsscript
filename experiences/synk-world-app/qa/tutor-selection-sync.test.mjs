import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {createLifeProgress,LIFE_PROGRESS_KEY} from '../life-progress.mjs';
import {createLifeProgressPort} from '../life-progress-port.mjs';
import {emptyPlayState} from '../../play-common/play-data.mjs';
import {choiceKey,readTutorChoice,saveTutorChoice} from '../../brand-opening/tutor-choice.mjs';
import {restoreTutorSelection,commitTutorSelection,tutorSelectionStatus} from '../tutor-selection-sync.mjs';
import {createLifeSession} from '../world-session.mjs';
import {sourceStatements} from '../../../tests/lib/source-statements.cjs';

const OWNER='11111111-1111-4111-8111-111111111111';
const failure=code=>Object.assign(Error(code),{code});
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
function storage(){
 const data=new Map();
 return {data,get length(){return data.size;},key:i=>[...data.keys()][i]??null,getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,String(v)),removeItem:k=>data.delete(k)};
}
function record(tutor){return {version:1,owner:OWNER,revision:0,activeLessonId:null,activeReview:null,lessons:{},reviews:{},...(tutor?{tutor:{version:1,selected:tutor}}:{})};}
async function fixture({tutor=null,raw,mutate}={}){
 const cache=storage(),state=emptyPlayState(),calls=[];let revision=0,active=true;
 if(raw!==undefined||tutor)state.records[LIFE_PROGRESS_KEY]=raw??JSON.stringify(record(tutor));
 const envelope=()=>({ok:true,scope:'synk-play',accountId:OWNER,revision,state:structuredClone(state)});
 const guard=()=>{if(!active)throw failure('ACCOUNT_CHANGED');};
 const client={load:async()=>envelope(),mutate:async body=>{
  calls.push(structuredClone(body));if(mutate)await mutate(body);
  for(const change of body.changes){if((state.records[change.key]??null)!==change.previous)throw failure('REVISION_CONFLICT');state.records[change.key]=change.value;}
  revision++;return envelope();
 }};
 const port=await createLifeProgressPort({accountId:OWNER,client,guard,storage:cache,target:{}});
 const progress=createLifeProgress({owner:OWNER,storage:port.storage,mode:'account',guard:port.guard,save:port.flush,getSaveStatus:port.status});
 return {cache,progress,port,calls,state,guard,invalidate(){active=false;},args(tutor){return {progress,owner:OWNER,tutor,storage:cache,guard};}};
}

test('server selection wins over an older device choice and restore makes no server mutation',async t=>{
 const f=await fixture({tutor:'mongle'});t.after(()=>f.port.dispose());
 saveTutorChoice(f.cache,OWNER,'noya');const applied=[];
 restoreTutorSelection({progress:f.progress,owner:OWNER,storage:f.cache,apply:(...args)=>applied.push(args)});
 assert.deepEqual(applied,[['mongle',OWNER]]);assert.equal(f.port.status().pending,0);assert.equal(f.calls.length,0);
});

test('a retired tutor saved on the account restores as its successor without a server write',async t=>{
 for(const [retired,successor] of [['kkamong','noya'],['marin','yuzu']]){
  const f=await fixture({tutor:retired});t.after(()=>f.port.dispose());const applied=[];
  restoreTutorSelection({progress:f.progress,owner:OWNER,storage:f.cache,apply:(...args)=>applied.push(args)});
  assert.deepEqual(applied,[[successor,OWNER]]);assert.equal(f.port.status().pending,0);assert.equal(f.calls.length,0);
 }
});

test('empty account is seeded once from the same owner while guest and another owner are never imported',async t=>{
 const f=await fixture();t.after(()=>f.port.dispose());
 saveTutorChoice(f.cache,'guest','mongle');saveTutorChoice(f.cache,'another-account','yuzu');
 const applied=[];const restore=()=>restoreTutorSelection({progress:f.progress,owner:OWNER,storage:f.cache,apply:(...args)=>applied.push(args)});
 restore();assert.deepEqual(applied,[[null,OWNER]]);assert.equal(f.port.status().pending,0);
 saveTutorChoice(f.cache,OWNER,'noya');restore();assert.equal(f.progress.selectedTutor(),'noya');
 await f.progress.flush();restore();await f.progress.flush();
 assert.equal(f.calls.length,1);assert.equal(JSON.parse(f.state.records[LIFE_PROGRESS_KEY]).tutor.selected,'noya');
});

test('unready, unscoped and conflict records are not migrated or applied',()=>{
 const cache=storage();saveTutorChoice(cache,OWNER,'yuzu');
 for(const status of [{scoped:false,phase:'device'},{scoped:true,phase:'loading'},{scoped:true,phase:'conflict'},{scoped:true,phase:'unreadable'},{scoped:true,phase:'stopped'},{scoped:true,phase:'offline',rejected:1}]){
  restoreTutorSelection({owner:OWNER,storage:cache,progress:{status:()=>status,selectedTutor:()=>assert.fail('must not read unready selection'),selectTutor:()=>assert.fail('must not migrate')},apply:()=>assert.fail('must not apply')});
 }
});

test('connected commit updates the cache only after account persistence and invalid selections preserve all data',async t=>{
 const gate=deferred(),f=await fixture({tutor:'yuzu',mutate:()=>gate.promise});t.after(()=>f.port.dispose());
 saveTutorChoice(f.cache,OWNER,'yuzu');
 const pending=commitTutorSelection(f.args('noya'));
 await Promise.resolve();assert.equal(readTutorChoice(f.cache,OWNER),'yuzu');
 gate.resolve();assert.deepEqual(await pending,{saved:true,mode:'account',message:'고른 튜터를 SYNK 계정에 저장했어요.'});
 assert.equal(readTutorChoice(f.cache,OWNER),'noya');
 const before=JSON.stringify(f.state),original=f.cache.getItem(choiceKey(OWNER));
 await assert.rejects(commitTutorSelection(f.args('unknown')),TypeError);
 assert.equal(JSON.stringify(f.state),before);assert.equal(f.cache.getItem(choiceKey(OWNER)),original);
});

test('a durable offline queue permits continuing but is not labelled account-saved',async t=>{
 const f=await fixture({tutor:'yuzu',mutate:()=>{throw failure('NETWORK');}});t.after(()=>f.port.dispose());
 saveTutorChoice(f.cache,OWNER,'yuzu');const result=await commitTutorSelection(f.args('mongle'));
 assert.equal(result.saved,true);assert.equal(result.mode,'account');assert.match(result.message,/이 기기에 두었/);
 assert.equal(f.progress.status().saved,false);assert.equal(f.progress.status().pending,1);
 assert.equal(JSON.parse(f.state.records[LIFE_PROGRESS_KEY]).tutor.selected,'yuzu');assert.equal(readTutorChoice(f.cache,OWNER),'mongle');
});

test('quota failure retains the old cache and an unsaved draft even when an older command is pending',async t=>{
 const f=await fixture({tutor:'yuzu',mutate:()=>{throw failure('NETWORK');}});t.after(()=>f.port.dispose());
 saveTutorChoice(f.cache,OWNER,'yuzu');f.progress.selectTutor('noya');await assert.rejects(f.progress.flush(),{code:'NETWORK'});
 const write=f.cache.setItem;f.cache.setItem=()=>{throw failure('QUOTA');};
 await assert.rejects(commitTutorSelection(f.args('mongle')),{code:'QUOTA'});
 assert.equal(f.progress.status().phase,'unsaved');assert.equal(f.progress.status().pending,1);
 assert.equal(readTutorChoice(f.cache,OWNER),'yuzu');assert.equal(f.progress.selectedTutor(),'mongle');
 f.cache.setItem=write;
});

test('an account change during a save cannot apply or cache the old account result',async t=>{
 const gate=deferred(),f=await fixture({tutor:'yuzu',mutate:()=>gate.promise});t.after(()=>f.port.dispose());
 saveTutorChoice(f.cache,OWNER,'yuzu');const saving=commitTutorSelection(f.args('noya'));
 await Promise.resolve();f.invalidate();gate.resolve();
 await assert.rejects(saving,{code:'ACCOUNT_CHANGED'});
 assert.equal(readTutorChoice(f.cache,OWNER),'yuzu');
});

test('conflict and rejected saves preserve the previous active cache for explicit recovery',async t=>{
 for(const code of ['REVISION_CONFLICT','INVALID_PLAY_REQUEST']){
  const f=await fixture({tutor:'yuzu',mutate:()=>{throw failure(code);}});t.after(()=>f.port.dispose());saveTutorChoice(f.cache,OWNER,'yuzu');
  await assert.rejects(commitTutorSelection(f.args('mongle')),{code:'REVISION_CONFLICT'});
  assert.equal(readTutorChoice(f.cache,OWNER),'yuzu');
  assert.equal(tutorSelectionStatus({owner:OWNER,progress:f.progress,ready:true}).blocked,true);
 }
});

test('unreadable source and unconnected account cannot replace an existing selection',async t=>{
 const raw=JSON.stringify({...record('yuzu'),tutor:{version:999,selected:'yuzu'}}),f=await fixture({raw});t.after(()=>f.port.dispose());
 saveTutorChoice(f.cache,OWNER,'noya');
 await assert.rejects(commitTutorSelection(f.args('mongle')),{code:'LIFE_PROGRESS_UNREADABLE'});
 assert.equal(f.state.records[LIFE_PROGRESS_KEY],raw);assert.equal(readTutorChoice(f.cache,OWNER),'noya');
 const unconnected=createLifeProgress({owner:OWNER,storage:f.cache});
 await assert.rejects(commitTutorSelection({...f.args('mongle'),progress:unconnected}),{code:'TUTOR_ACCOUNT_UNAVAILABLE'});
 assert.equal(readTutorChoice(f.cache,OWNER),'noya');
});

test('guest choices stay local and status distinguishes loading, syncing and recoverable failure',async()=>{
 const cache=storage(),guard=()=>{};
 assert.deepEqual(await commitTutorSelection({owner:'guest',tutor:'mongle',storage:cache,guard}),{saved:true,mode:'device'});
 assert.equal(readTutorChoice(cache,'guest'),'mongle');
 assert.equal(tutorSelectionStatus({owner:'guest'}).phase,'device');
 assert.equal(tutorSelectionStatus({owner:OWNER,ready:false}).phase,'loading');
 assert.equal(tutorSelectionStatus({owner:OWNER,ready:true,progress:{status:()=>({phase:'synced',scoped:true})}}).blocked,false);
 for(const phase of ['conflict','unreadable','stopped'])assert.equal(tutorSelectionStatus({owner:OWNER,ready:true,progress:{status:()=>({phase,scoped:true})}}).blocked,true);
});

// Exercise the shipped shell callback and refocus listener against the real
// life session (world-session.mjs), without loading a DOM or starting account
// traffic. The session's stages stand in for the account life port: port=null
// is an account whose life port failed, so it continues on the device record.
// age: 기록을 세운 뒤 창으로 돌아오기까지 지난 시간(ms). 셸은 1분 안에 읽어 세운 기록을 다시 읽지 않는다(12-05) — 기본은 그 한도를 넘긴 복귀다.
async function reconnectContext({panel='',port={},flush=async()=>{},blocked=false,age=61000}={}){
 const statements=sourceStatements(readFileSync(new URL('../app-shell.mjs',import.meta.url),'utf8'));
 const callback=statements.function('refreshTutorAccount');
 const listeners=new Map(),focusListener=statements.call('window.addEventListener',{0:'focus'});
 const counts={flushes:0,loads:0};let generation=1,clock=1000000;
 const life=createLifeSession({identity:()=>({owner:OWNER,generation}),now:()=>clock,
  openPort:async()=>{if(!port)throw failure('NETWORK_UNAVAILABLE');return {...port,dispose(){}};},
  createProgress:()=>({flush:async()=>{counts.flushes++;await flush();},stop(){}}),
  onLoading:()=>{counts.loads++;}});
 await life.ensure();assert.equal(life.mounted,true);clock+=age;
 const context={client:{snapshot:{accountId:OWNER},busy:false},home:{openPanel:()=>panel},life,tutorStatus:()=>({blocked}),
  document:{hidden:false},window:{addEventListener:(event,fn)=>listeners.set(event,fn)}};
 vm.createContext(context);vm.runInContext(callback,context);vm.runInContext(focusListener,context);
 return {context,life,counts,reinitializations:()=>counts.loads-1,changeAccount:()=>{generation++;assert.equal(life.sync(),true);},
  run:()=>vm.runInContext('refreshTutorAccount()',context),focus:()=>listeners.get('focus')(),wait:ms=>{clock+=ms;}};
}

test('reconnection flushes a durable tutor choice even while a cafe panel stays open',async()=>{
 const f=await reconnectContext({panel:'life-cafe'});await f.run();
 assert.equal(f.counts.flushes,1);assert.equal(f.reinitializations(),0,'an active lesson is not replaced');
});

test('background refresh is serialized and an account change during flush prevents rebuilding stale progress',async()=>{
 const gate=deferred(),f=await reconnectContext({flush:()=>gate.promise});
 const first=f.run(),second=f.run();assert.equal(second,first,'a second reconnection joins the running refresh');assert.equal(f.counts.flushes,1);
 f.changeAccount();const loadsAfterChange=f.counts.loads;
 gate.resolve();await first;
 assert.equal(f.counts.loads,loadsAfterChange,'the replaced record is not rebuilt after its flush');assert.equal(f.life.refreshing,null);
 const current=await reconnectContext();await current.run();
 assert.equal(current.counts.flushes,1);assert.equal(current.reinitializations(),1);
});

test('reconnection retries account progress from a local fallback at home and preserves an open fallback lesson',async()=>{
 const home=await reconnectContext({port:null});assert.equal(home.life.port,null);await home.run();
 assert.equal(home.reinitializations(),1,'a failed initial life load can recover without choosing a tutor again');assert.equal(home.counts.flushes,0);
 const lesson=await reconnectContext({port:null,panel:'life-lesson'});await lesson.run();
 assert.equal(lesson.reinitializations(),0,'unscoped in-progress learning is preserved until leaving the lesson');
});

test('visible desktop refocus fetches the latest tutor without requiring a visibility change',async()=>{
 const f=await reconnectContext();
 f.focus();await f.life.refreshing;
 assert.equal(f.context.document.hidden,false);assert.equal(f.counts.flushes,1);assert.equal(f.reinitializations(),1);
});

// 12-05: 창을 오갈 때마다 계정 기록을 통째로 다시 세워 홈의 시작 단추가 5초쯤 꺼졌다. 1분 안에 읽어 세운 기록은 보낼 줄만 보낸다.
test('창으로 돌아와도 1분 안에 읽은 계정 기록은 다시 세우지 않고 보낼 줄만 보낸다. 1분이 지나면 다시 읽는다',async()=>{
 const f=await reconnectContext({age:5000});
 f.focus();await f.life.refreshing;
 assert.equal(f.counts.flushes,1,'보낼 줄은 늘 보낸다');assert.equal(f.reinitializations(),0,'방금 읽은 기록은 그대로 둔다');
 f.wait(54000);f.focus();await f.life.refreshing;
 assert.equal(f.counts.flushes,2);assert.equal(f.reinitializations(),0,'59초째도 그대로다');
 f.wait(2000);f.focus();await f.life.refreshing;
 assert.equal(f.reinitializations(),1,'1분이 지나면 계정 진도를 다시 읽는다');
 f.wait(5000);f.focus();await f.life.refreshing;
 assert.equal(f.reinitializations(),1,'다시 읽은 때부터 다시 1분을 센다');
});

test('게임을 연 뒤(life.stale)에는 1분 안이어도 돌아올 때 계정 진도를 다시 읽는다',async()=>{
 const f=await reconnectContext({age:5000});
 f.life.stale();f.focus();await f.life.refreshing;
 assert.equal(f.reinitializations(),1);
 f.wait(5000);f.focus();await f.life.refreshing;
 assert.equal(f.reinitializations(),1,'다시 세운 기록은 방금 읽은 것이다');
});

test('기기 기록으로 이어 가던 계정은 1분 안이어도 돌아올 때 계정 진도를 다시 잇는다',async()=>{
 const f=await reconnectContext({port:null,age:5000});
 f.focus();await f.life.refreshing;
 assert.equal(f.reinitializations(),1);assert.equal(f.counts.flushes,0);
});

test('duplicate focus events share one refresh and preserve an open cafe while flushing queued selection',async()=>{
 const gate=deferred(),f=await reconnectContext({panel:'life-cafe',flush:()=>gate.promise});
 f.focus();f.focus();f.focus();assert.equal(f.counts.flushes,1);
 gate.resolve();await f.life.refreshing;
 assert.equal(f.reinitializations(),0);assert.equal(f.life.refreshing,null);
});

test('refocus does not access account progress for a guest, hidden document, active account command or blocked tutor record',async()=>{
 for(const blocked of ['guest','hidden','busy','blocked']){
  const f=await reconnectContext({blocked:blocked==='blocked'});
  if(blocked==='guest')f.context.client.snapshot=null;
  if(blocked==='hidden')f.context.document.hidden=true;
  if(blocked==='busy')f.context.client.busy=true;
  f.focus();await Promise.resolve();
  assert.equal(f.counts.flushes,0,blocked);assert.equal(f.reinitializations(),0,blocked);assert.equal(f.life.refreshing,null,blocked);
 }
});
