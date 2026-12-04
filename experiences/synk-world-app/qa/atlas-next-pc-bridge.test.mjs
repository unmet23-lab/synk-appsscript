// PC 앱 다리 한 바퀴(Atlas 재설계 단계 4 §27 · §19-5 N1) — 본체의 요청 표 · 응답 계약(desktop/src)과 화면 어댑터 · 계정 연결(world-account.mjs) · 새 길 입구를
// 진짜 엔진 코치와 리허설 trail(rehearsal-trail.mjs)에 이어 돌린다. 본체의 토큰 · 네트워크(auth-service)는 desktop/tests/trail-account.test.cjs가 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import * as atlas from '../../../packages/atlas/src/index.mjs';
import {createAtlasNext} from '../world-atlas-next.mjs';
import {createWorldAccount} from '../world-account.mjs';
import {createRehearsalTrail} from '../rehearsal-trail.mjs';
import {createPracticeNextSession} from '../world-practice-next.mjs';
import {createLifeNext,watchLifeDue} from '../world-life-next.mjs';
import {createLifeProgress} from '../life-progress.mjs';
import {bankItems} from '../world-topik-items.mjs';
import {allowedPlays,nextPlay} from '../world-exam-form.mjs';
import {LESSONS} from '../life-content.mjs';
import {lifeItem} from '../life-items.mjs';
import {lessonSlot} from '../life-trail.mjs';

const require=createRequire(import.meta.url);
const {requestSpec}=require('../../../desktop/src/account-requests.cjs');
const {accountResponseContract}=require('../../../desktop/src/account-response-contract.cjs');
const {TRAIL_OPERATIONS}=require('../../../desktop/src/trail-requests.cjs');

const A_ID='44444444-4444-4444-8444-444444444444';
const readJson=url=>JSON.parse(fs.readFileSync(new URL(url,import.meta.url),'utf8'));
const MAP_DATA={index:readJson('../../../packages/atlas/map/index.json'),units:readJson('../../../packages/atlas/map/units.json')};
const BANK=bankItems(readJson('../world-topik-items.json'));
const READING=(()=>{const by=new Map();for(const item of BANK){if(!by.has(item.skillId))by.set(item.skillId,[]);by.get(item.skillId).push(item);}
 return [...by].filter(([id,items])=>id.includes('.reading.')&&items.length>=8).sort((a,b)=>b[1].length-a[1].length)[0][1];})();
async function until(check,ms=15_000){const end=Date.now()+ms;for(;;){const value=await check();if(value)return value;if(Date.now()>end)throw Error('기다린 일이 오지 않았다');await new Promise(resolve=>setTimeout(resolve,20));}}
function memoryStorage(){const map=new Map();
 return {map,get length(){return map.size;},key:i=>[...map.keys()][i]??null,getItem:key=>map.get(key)??null,setItem:(key,value)=>{map.set(key,String(value));},removeItem:key=>{map.delete(key);}};}
const recorder=()=>{const notes=[];return {notes,note:(kind,outcome)=>notes.push([kind,outcome]),snapshot:()=>({notes:notes.length})};};
const CONFIG={version:1,supabaseUrl:'https://identity.example.test',supabasePublishableKey:'sb_publishable_fixture',accountApiUrl:'https://identity.example.test',portalUrl:'https://identity.example.test/portal/',
 clients:{world:{clientId:'world-client',redirectUri:'https://world.example.test/world/'}}};

// 본체 흉내 — IPC는 값만 건넌다(structuredClone). 요청 표로 주소를 짓고, 리허설 trail이 답하고, 응답 계약으로 푼다.
function nativeLine({now,worldTrail=TRAIL_OPERATIONS}){
 const index=atlas.openMap({index:MAP_DATA.index}).foldIndex;
 const server=createRehearsalTrail({atlas,index,now,warn:()=>{}});
 const account={id:A_ID},headers=new Headers({'x-synk-contract':'1','x-synk-product':'world'});
 const state={down:false,calls:[],sent:[]};
 const ask=async(path,method,query,body)=>{const reply=await server.handle({account,path,method,query,body:body===undefined?undefined:Buffer.from(JSON.stringify(body)),headers});
  return {response:{ok:reply.status<400,status:reply.status},data:JSON.parse(JSON.stringify(reply.body))};};
 const fault=code=>Object.assign(new Error(code),{code});
 const bridge={
  getEnvironment:async()=>({clientId:'world',worldRoutes:['bootstrap'],...(worldTrail?{worldTrail}:{})}),
  authStatus:async()=>({configured:true,signedIn:true,status:'signed-in',sessionGeneration:1,account:{synk_user_id:A_ID}}),
  onAuthChanged:()=>()=>{},authSignIn:async()=>({ok:true}),authSignOut:async()=>({ok:true,serverRevoked:true}),
  accountRequest:async(operation,params={})=>{
   const value=structuredClone(params);state.calls.push(operation);
   if(state.down)return {ok:false,error:{code:'NETWORK',message:'x',retryable:true}};
   if(operation==='load'){const line=await ask('trail-account','GET',new URLSearchParams());
    return {ok:true,account:{synk_user_id:A_ID,status:'active'},sessions:[],learning:line.data.learning,capabilities:line.data.capabilities};}
   let spec;try{spec=requestSpec(operation,value,'1.0.0','world','world');}catch(error){return {ok:false,error:{code:error.code||'UNKNOWN',message:'x',retryable:false}};}
   const url=new URL(`https://api.example.test/functions/v1/${spec.path}`),view=url.searchParams.get('view');url.searchParams.delete('view');
   const method=spec.body===undefined?'GET':'POST';state.sent.push([view,method]);
   const decoded=accountResponseContract(operation,value,{product:'world',clientKey:'world'},fault).decode(await ask(view,method,url.searchParams,spec.body),A_ID);
   assert.notEqual(decoded.mismatch,true);
   return structuredClone(decoded.data);
  }};
 const world=createWorldAccount({config:CONFIG,bridge,storage:memoryStorage(),getUrl:()=>'https://world.example.test/world/',onInvalidate:()=>{},
  fetcher:()=>{throw Error('PC 앱은 토큰으로 직접 묻지 않는다');},navigate:()=>{throw Error('PC 앱은 브라우저 로그인을 쓰지 않는다');}});
 const control=body=>ask('trail-control','POST',new URLSearchParams(),body);
 const served=async revision=>(await ask('trail','GET',new URLSearchParams({revision:String(revision)}))).data;
 return {world,state,control,served};
}
// device: 기기마다 저장소 이름을 따로 — 같은 이름의 호스트는 한 프로세스에서 나눠 쓰인다(알림 통로까지).
function engineOf(now,device=''){
 const ports=new Map(),portOf=key=>{if(!ports.has(key))ports.set(key,atlas.memoryPort());return ports.get(key);};
 const keyOf=host=>`${host.key??(host.guest?atlas.storeName({}):atlas.storeName({account:host.account,revision:host.revision}))}${device}`;
 return {load:async()=>({SynkAtlas:{load:async()=>atlas},coach:options=>{const key=keyOf(options.host);
  return atlas.createCoach({...options,mapData:MAP_DATA,dayOffset:540,host:{...options.host,...(device?{key}:{}),port:portOf(key),now}});}})};
}

test('PC 앱 한 바퀴 — 짧은 연습과 생활 답이 본체를 지나 서버에 접히고, 다른 기기가 그 요약을 받으며, 끊김 · 쓰기 막힘 · 판 오름이 웹과 같은 갈래로 온다',{timeout:90_000},async()=>{
 let now=Date.UTC(2026,10,26,1,0,0);
 const time={now:()=>now,advance:ms=>{now+=ms;}};
 const line=nativeLine({now:time.now});
 assert.equal(await line.world.restore(),true);
 const engine=engineOf(time.now),storage=memoryStorage(),health=recorder();
 const next=createAtlasNext({owner:A_ID,storage,trail:()=>line.world.prepareAtlasTrail(),load:engine.load,health});
 const practise=async(coach,length)=>{const session=createPracticeNextSession({plays:{allowedPlays,nextPlay},coach,pool:READING,length});
  while(session.next()){if(!session.current.heard)session.delivery('completed');session.answer(session.current.item.correctId);time.advance(30_000);}
  return session.settled();};
 const coach=await next.practiceCoach(READING);
 assert.ok(coach,`새 길 — ${JSON.stringify(health.notes)}`);
 assert.equal((await practise(coach,3)).length,3);
 await until(()=>coach.summary().storage.unsent===0);
 assert.ok(line.state.sent.some(([view,method])=>view==='trail'&&method==='POST'),'올리기가 본체를 지났다');
 // 생활 — 같은 줄에서 생활 코치가 서고, 본문항 답이 같은 길로 오른다
 const life=await next.lifeCoach();
 assert.ok(life,'생활 코치');
 const progress=createLifeProgress({owner:A_ID,mode:'local',storage:memoryStorage(),now:time.now});
 progress.summary([],LESSONS);
 const watcher=watchLifeDue({open:async()=>life,progress,lessons:LESSONS,note:()=>{},noted:{has:()=>false,add(){}}});
 await until(()=>watcher.judge(progress.exportSnapshot(),time.now()).state==='engine');
 const lesson=LESSONS.find(row=>!row.id.startsWith('cafe')&&row.questions.every(q=>Array.isArray(q.choices))),question=lesson.questions[0];
 progress.startLesson(lesson);
 const surface=createLifeNext({coach:()=>life,snapshot:()=>progress.exportSnapshot()}),slot=lessonSlot('attempt-1',question.id);
 surface.shown(slot,lifeItem({lesson,question,review:false}));
 progress.recordAnswer({lessonId:lesson.id,questionId:question.id,choiceId:question.answerId,correct:true});
 surface.answer(slot,{correct:true,choiceId:question.answerId,correctId:question.answerId});
 await until(()=>life.summary().storage.unsent===0);
 const units=life.itemUnits(lifeItem({lesson,question,review:false}).itemKey).filter(row=>row.kind==='life').map(row=>row.unit);
 const folded=await until(async()=>{const reply=await line.served(1);return reply.summary?.lines?.some(row=>units.includes(row.key)||units.includes(row.unit))?reply.summary:null;});
 assert.ok(folded.lines.length>0,'서버가 생활 단위를 접었다');
 // 다른 기기(빈 저장소)가 본체를 지나 그 요약을 받는다
 const other=createAtlasNext({owner:A_ID,storage:memoryStorage(),trail:()=>line.world.prepareAtlasTrail(),load:engineOf(time.now,'#기기2').load,health:recorder()});
 const there=await other.lifeCoach();
 assert.ok(there);
 await until(()=>there.summary().units.some(row=>units.includes(row.unit)));
 other.dispose();
 // 나머지 읽기 넷 — 같은 본체 길
 const prepared=await line.world.prepareAtlasTrail(),carrier=prepared.transport(1);
 assert.equal((await carrier.lookback(540)).ok,true);
 assert.equal((await carrier.firstAnswers({game:'world-mock',days:90})).ok,true);
 assert.equal((await carrier.responses()).ok,true);
 assert.deepEqual((await prepared.lastClear()).lastClear,null);
 // 끊김 — 답은 그 판 저장소에 쌓이고 이어지면 오른다
 line.state.down=true;
 await practise(coach,1);
 assert.ok(coach.summary().storage.unsent>0,'끊긴 동안 쌓였다');
 line.state.down=false;
 await until(()=>coach.summary().storage.unsent===0,25_000);
 // 쓰기 막힘(403 WRITES_DISABLED) — 셸에 알리고, 본체를 지난 계정 읽기가 쓰기 문이 닫힌 것을 알려 판을 다시 정한다(기기 길)
 const closed=[];next.retired(coach,detail=>closed.push(detail.reason));
 await line.control({action:'writes',enabled:false});
 await practise(coach,1);
 await until(()=>closed.length,25_000);
 assert.deepEqual(closed,['writes']);
 assert.equal((await next.practiceCoach(READING))?.summary().storage.guest,true,'쓰기 문이 닫힌 동안은 기기 길');
 // 문이 다시 열리고 판이 올랐다(다른 기기의 동의 왕복) — 앞 판으로 묻는 받기는 409와 지금 판을 받는다
 await line.control({action:'writes',enabled:true});
 await line.control({action:'revision'});
 const again=await line.world.prepareAtlasTrail();
 assert.deepEqual(again.learning,{enabled:true,revision:2},'본체를 지난 계정 읽기가 지금 판이다');
 const conflict=await carrier.get(null).catch(error=>error);
 assert.deepEqual([conflict.code,conflict.status,conflict.revision,conflict.retryable],['REVISION_CONFLICT',409,2,false]);
 // 비우기 — 본체를 지나 새 판을 받는다
 const cleared=await again.transport(2).clear();
 assert.deepEqual([cleared.ok,cleared.revision],[true,3]);
 assert.equal((await again.lastClear()).lastClear.revision,3);
 // 앞 판의 올리기(409) · 서버가 새 길을 멈춘 때(GET 403 FEATURE_DISABLED)
 const late=await again.transport(2).post([],null).catch(error=>error);
 assert.deepEqual([late.code,late.status,late.revision],['REVISION_CONFLICT',409,3]);
 await line.control({action:'switch',enabled:false});
 const off=await again.transport(3).get(null).catch(error=>error);
 assert.deepEqual([off.code,off.status,off.retryable],['FEATURE_DISABLED',403,false]);
 surface.dispose();watcher.dispose();next.dispose();line.world.stop();
 assert.deepEqual([...new Set(line.state.calls)].filter(name=>!['load',...TRAIL_OPERATIONS].includes(name)),[],'새 길이 부르는 본체 요청은 이 목록뿐이다');
 assert.deepEqual(TRAIL_OPERATIONS.filter(name=>!line.state.calls.includes(name)),[],'일곱 요청을 모두 지났다');
});

test('옛 PC 앱(일곱 요청을 모르는 본체) — 코치를 열지 않고 까닭(TRAIL_NOT_READY)을 준다. 본체에 새 요청을 보내지 않는다',async()=>{
 const now=()=>Date.UTC(2026,10,26,1,0,0);
 for(const worldTrail of [null,TRAIL_OPERATIONS.slice(1)]){
  const line=nativeLine({now,worldTrail});
  assert.equal(await line.world.restore(),true);
  const health=recorder(),next=createAtlasNext({owner:A_ID,storage:memoryStorage(),trail:()=>line.world.prepareAtlasTrail(),load:engineOf(now).load,health});
  assert.equal(next.failure(),null,'묻기 전에는 까닭이 없다');
  assert.equal(await next.practiceCoach(READING),null,'짧은 연습');
  assert.deepEqual(next.failure(),{code:'TRAIL_NOT_READY'},'셸은 이 까닭으로 PC 안내를 보인다');
  assert.equal(await next.lifeCoach(),null,'생활');
  assert.deepEqual(next.failure(),{code:'TRAIL_NOT_READY'});
  assert.deepEqual(await next.gameReady('korean-racing'),{ok:false,code:'TRAIL_NOT_READY'},'게임도 같은 까닭이다');
  assert.ok(health.notes.some(([kind,outcome])=>kind==='load'&&outcome.code==='PATH_TRAIL_NOT_READY'),JSON.stringify(health.notes));
  assert.deepEqual(line.state.calls.filter(name=>name!=='load'),[],'본체에 새 요청이 없다');
  next.dispose();line.world.stop();
 }
});
