// 연습 한 판의 응답(WORLD 학습자 응답 설계 §3·§5·§7 화면): 세 끝 화면(짧은 연습·짧은 진단·시험 형식 연습)의 「이번 연습 어땠어요?」는
// 로그인한 학습자에게만, 설정값(responses)이 켜졌을 때만 있다. 손님과 꺼짐에는 줄도 판 기록(.set)도 없다. 짧은 연습의 문항 수는
// 짧은 연습에 남긴 마지막 응답 하나로 3·5·7이고(진단·시험 형식 응답은 움직이지 않음), 응답을 빼거나 30일이 지나면 효과도 빠진다.
// 실제 Core 코치와 기기 저장소 흉내로 돌고, 판 상자는 HTML 글을 그대로 들고 단추 누르기만 흉내 낸다(이 저장소에 DOM 도구가 없다).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
import {sourceStatements} from '../../../tests/lib/source-statements.cjs';
// 변형 시험(qa/position-mutants.mjs의 responseShell)은 깬 셸 사본을 SYNK_LEARNING_UI_MODULE로 넘긴다. 그 밖에는 원본이다.
const {createWorldEducation}=await import(process.env.SYNK_LEARNING_UI_MODULE?pathToFileURL(process.env.SYNK_LEARNING_UI_MODULE).href:'../world-learning-ui.mjs');
import {worldPosition} from '../world-position-kit.mjs';
import {worldLearning} from '../world-learning-map.mjs';
// 가짜 입구(setup의 atlasNext)에 연습 화면의 듣기 술어를 얹는다 — 입구가 주는 listeningOf와 같은 것(아홉째 검수 준비).
import {listeningOf} from '../world-practice-next.mjs';
import {t} from '../../brand-opening/world-lang.mjs';
import STRINGS from '../../brand-opening/world-strings.mjs';

const BANK=JSON.parse(fs.readFileSync(new URL('../world-topik-items.json',import.meta.url),'utf8'));
worldPosition.topik.use(BANK);
const DAY=86400000,KEY='synk.atlas.learning.v1.device';
const memory=()=>{const values=new Map();return {values,getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,String(value)),removeItem:key=>values.delete(key)};};
const camel=name=>name.replace(/^data-/,'').replace(/-([a-z])/g,(_,c)=>c.toUpperCase());

// 판 상자: innerHTML 글을 들고, 들어 있는 속성의 요소만 찾아 준다(초점·한 번 듣는 단추·응답 줄 바꿔 끼우기·「더 하기」 글 고치기).
function stage(){
 const clicks=[],once=new Map();
 const has=selector=>{const match=/\[([a-z-]+)(?:="([^"]*)")?\]/.exec(selector);if(!match)return true;return match[2]!=null?box.html.includes(`${match[1]}="${match[2]}"`):new RegExp(`\\s${match[1]}[\\s=>]`).test(box.html);};
 const box={html:'',isConnected:true,
  get innerHTML(){return this.html;},set innerHTML(value){this.html=String(value);},
  addEventListener(type,fn){if(type==='click')clicks.push(fn);},contains:()=>true,closest:()=>null,focus(){},
  querySelectorAll:()=>[],
  querySelector(selector){
   if(!has(selector))return null;
   const node={focus(){},textContent:'',addEventListener:(type,fn)=>{if(type==='click')once.set(selector,fn);}};
   if(selector==='[data-set-response-box]'){
    Object.defineProperty(node,'outerHTML',{set:html=>{box.html=box.html.replace(/<section class="wpos-response"[\s\S]*?<\/section>/,html);}});
    // 글만 바꾸기(묻기·상태 문단의 글, 알약의 aria-pressed)도 HTML 글에 그대로 옮긴다.
    const text=pattern=>({set textContent(value){box.html=box.html.replace(pattern,(_,open,close)=>`${open}${value}${close}`);}});
    node.querySelector=inner=>inner==='#wpos-response-ask'?text(/(<p class="wpos-response-ask" id="wpos-response-ask" role="status">)[\s\S]*?(<\/p>)/)
     :inner==='[data-set-response-status]'?text(/(<p class="wpos-note" data-set-response-status role="status">)[\s\S]*?(<\/p>)/):null;
    node.querySelectorAll=()=>[...box.html.matchAll(/data-set-response="([a-z_]+)"/g)].map(([,value])=>({dataset:{setResponse:value},
     setAttribute:(name,v)=>{box.html=box.html.replace(new RegExp(`data-set-response="${value}" ${name}="[a-z]+"`),`data-set-response="${value}" ${name}="${v}"`);}}));
   }
   if(selector==='[data-practice-again]')Object.defineProperty(node,'innerHTML',{set:html=>{box.html=box.html.replace(/(<button[^>]*data-practice-again[^>]*>)[\s\S]*?(<\/button>)/,`$1${html}$2`);}});
   return node;
  }};
 // 단추 하나 누르기: 그 속성(값)을 가진 단추가 글에 있어야 한다.
 box.press=(attr,value='')=>{
  assert.ok(value?box.html.includes(`${attr}="${value}"`):box.html.includes(attr),`${attr}${value?`=${value}`:''} 단추가 있다`);
  const button={dataset:{[camel(attr)]:value},disabled:false,hasAttribute:name=>name===attr};
  const event={target:{closest:selector=>selector==='button'||selector.includes(attr)?button:null}};
  for(const fn of [...clicks])fn(event);
 };
 box.trigger=selector=>{const fn=once.get(selector);assert.ok(fn,`${selector} 단추가 이어져 있다`);once.delete(selector);fn();};
 return box;
}
// fill: 가짜 입구에 연습 화면의 듣기 술어를 채운다 — 실제 셸의 겉을 쓰는 갈래는 채우지 않는다(셸이 술어를 넘기지 않아도 도우미가 채워 통과했다 —
// 5-3 ② l 검수 GPT GH1 · m 검수 GPT GH2).
function setup({owner='account-a',responses=true,audio='off',values={},atlasNext=null,homeNext=null,create=createWorldEducation,fill=true}={}){
 const panels=[],toasts=[],storage=memory();let now=Date.parse('2026-10-22T03:00:00Z'),box=null;
 const progress={owner,learningProfile:()=>({profile:{status:'active',revision:1,consent:true}}),learningProfileValues:()=>({audio,...values}),
  status:()=>({phase:'synced',rejected:false,scoped:owner!=='guest',message:''}),exportSnapshot:()=>({}),flush:async()=>{},hangulReading:()=>({answer:'reads'})};
 const home={updateStudy(){},toast:message=>toasts.push(message),closePanel(){},attachPanelResource(){},
  showPanel:(title,html,options)=>{panels.push({title,html,options});if(/data-(practice|position|mock)-stage/.test(html))box=stage();}};
 const host={createGame:(options,factory)=>factory({...options,storage,clock:()=>new Date(now).toISOString()}),ready:async()=>{}};
 const target={localStorage:storage,addEventListener(){},removeEventListener(){},setTimeout,
  document:{querySelector:selector=>/data-(practice|position|mock)-stage/.test(selector)?box:null},...(owner==='guest'?{}:{SYNKLearningHost:host})};
 const education=create({home,getProgress:()=>progress,engine:worldLearning,createPlan:()=>({selected:null,reason:''}),launchGame(){},startLesson(){},startReview(){},
  position:worldPosition,responses,target,...(atlasNext?{atlasNext:fill?{listeningOf,...atlasNext}:atlasNext}:{}),...(homeNext?{homeNext}:{})});
 const events=()=>JSON.parse(storage.getItem(KEY)||'{"events":[]}').events;
 return {education,panels,toasts,storage,events,box:()=>box,tick:ms=>{now+=ms;},now:()=>now};
}
// 아직 처음 보는 읽기 문항이 가장 많이 남은 항목.
function freshestSkill(env){
 const coach=worldLearning.engine.createGame({gameId:'probe',storage:env.storage});
 const supply=worldPosition.practice.practiceSupply({pool:worldPosition.practice.pool,seen:item=>coach.exposure(item).seen,audioAvailable:false});
 return Object.entries(supply).filter(([id])=>/^ko2?\.reading\./.test(id)).sort((a,b)=>b[1]-a[1])[0];
}
// 짧은 연습 한 판을 끝까지(모두 첫 보기 고르기). 돌려주는 값: 낸 문항 수와 끝 화면 상자.
async function runPractice(env){
 env.tick(60000);
 const [skillId]=freshestSkill(env);
 await env.education.practice(skillId);
 const box=env.box();let total=null;
 for(let guard=0;guard<40&&!box.html.includes('data-practice-done');guard+=1){
  total??=Number(/(\d+) \/ (\d+)/.exec(box.html)?.[2]);
  if(box.html.includes('data-practice-feedback'))box.press('data-practice-next');
  else box.press('data-practice-choice',/data-practice-choice="([^"]+)"/.exec(box.html)[1]);
 }
 assert.match(box.html,/data-practice-done/);
 return {total,box,skillId};
}
async function runDiagnostic(env){
 env.tick(60000);
 await env.education.position({start:true});
 const box=env.box();
 for(let guard=0;guard<40&&!box.html.includes('data-position-done');guard+=1)box.press('data-position-choice',/data-position-choice="([^"]+)"/.exec(box.html)[1]);
 assert.match(box.html,/data-position-done/);
 return box;
}
async function runMock(env){
 env.tick(60000);
 await env.education.mock();
 const box=env.box();
 box.trigger('[data-mock-start]');
 box.press('data-mock-stop');
 assert.match(box.html,/data-mock-done/);
 return box;
}
const setEvents=env=>env.events().filter(e=>/\.set$/.test(e.experienceId||'')||e.type==='feedback.given');
const responseBox=html=>/<section class="wpos-response"[\s\S]*?<\/section>/.exec(html)?.[0]||'';

test('로그인 · 켜짐: 짧은 연습 끝 화면에 묻기 줄과 응답 넷, 고르면 판 기록에 결정 번호와 함께 남고 같은 값은 다시 남지 않는다',async()=>{
 const env=setup();
 const {total,box}=await runPractice(env);
 assert.equal(total,5,'응답이 없으면 5문항');
 const line=responseBox(box.html);
 assert.match(line,/이번 연습 어땠어요\?/);
 for(const name of ['좋았어요','안 맞았어요','많았어요','더 하고 싶어요'])assert.match(line,new RegExp(`>${name}<`));
 assert.equal((line.match(/aria-pressed="true"/g)||[]).length,0,'고르지 않아도 된다');
 const [decision,completion]=setEvents(env);
 assert.equal(decision.experienceId,'world-practice.set');assert.equal(decision.variant,'short');assert.equal(completion.decisionId,decision.id);
 box.press('data-set-response','too_much');
 assert.match(responseBox(box.html),/고마워요\. 「내 계정」에서 보고 뺄 수 있어요\./);
 assert.match(responseBox(box.html),/앞으로 짧은 연습을 조금 짧게 할게요\. 다음 응답으로 바꿀 수 있어요\./);
 assert.match(responseBox(box.html),/data-set-response="too_much" aria-pressed="true"/);
 const response=setEvents(env).find(e=>e.type==='feedback.given');
 assert.deepEqual([response.completionId,response.decisionId,response.value],[completion.id,decision.id,'too_much']);
 // 「새 문항 n개 더 하기」의 n도 새 길이(3)를 따른다.
 if(box.html.includes('data-practice-again'))assert.match(box.html,/새 문항 [1-3]개 더 하기/);
 box.press('data-set-response','too_much');
 assert.equal(setEvents(env).filter(e=>e.type==='feedback.given').length,1,'같은 값을 다시 누르면 사건 0');
 box.press('data-set-response','helpful');
 assert.doesNotMatch(responseBox(box.html),/앞으로 짧은 연습을/,'좋았어요에는 효과를 말하지 않는다');
 assert.deepEqual(env.education.responses().map(row=>[row.kind,row.value]),[['short','helpful']],'다른 값이 앞 응답을 대신한다');
});

test('짧은 연습 문항 수 3·5·7은 짧은 연습의 마지막 응답 하나로만 — 진단·시험 형식 응답은 움직이지 않고, 빼거나 30일이 지나면 돌아간다',async()=>{
 const env=setup();
 let run=await runPractice(env);run.box.press('data-set-response','too_much');
 run=await runPractice(env);assert.equal(run.total,3,'많았어요 → 3문항');
 run.box.press('data-set-response','want_more');
 // 진단·시험 형식의 응답은 길이를 바꾸지 않고 효과 문구도 없다.
 const check=await runDiagnostic(env);check.press('data-set-response','too_much');
 assert.match(responseBox(check.html),/고마워요/);assert.doesNotMatch(responseBox(check.html),/앞으로 짧은 연습을/);
 const mock=await runMock(env);mock.press('data-set-response','too_much');
 assert.doesNotMatch(responseBox(mock.html),/앞으로 짧은 연습을/);
 run=await runPractice(env);assert.equal(run.total,Math.min(7,freshestSkillCount(env,run)),'더 하고 싶어요 → 7문항(처음 보는 문항이 모자라면 있는 만큼)');
 // 「내 계정」 목록: 30일 안 전부, 새것부터.
 assert.deepEqual(env.education.responses().map(row=>[row.kind,row.value]),[['mock','too_much'],['diagnostic','too_much'],['short','want_more'],['short','too_much']]);
 // 마지막 짧은 연습 응답(더 하고 싶어요)을 빼면 그 앞 응답(많았어요)으로.
 const wantMore=env.education.responses().find(row=>row.value==='want_more');
 assert.equal(env.education.removeResponse(wantMore.id),true);
 assert.ok(!env.education.responses().some(row=>row.id===wantMore.id),'뺀 응답은 목록에서 빠진다');
 run=await runPractice(env);assert.equal(run.total,3);
 // 30일이 지나면 응답을 더 읽지 않아 5문항.
 env.tick(31*DAY);
 run=await runPractice(env);assert.equal(run.total,5);
 assert.deepEqual(env.education.responses().filter(row=>row.kind==='short'),[]);
});
// 7문항 판을 돌린 뒤 그 판이 낸 문항 수와 견줄 값: 판을 열 때 그 항목에 남아 있던 처음 보는 문항 수(지금 남은 것 + 이번에 낸 것).
function freshestSkillCount(env,run){
 const coach=worldLearning.engine.createGame({gameId:'probe',storage:env.storage});
 const left=worldPosition.practice.practiceSupply({pool:worldPosition.practice.pool,seen:item=>coach.exposure(item).seen,audioAvailable:false})[run.skillId]||0;
 return left+run.total;
}

test('손님과 기능 꺼짐에는 응답 줄도 판 기록도 없다(세 끝 화면 모두)',async()=>{
 for(const env of [setup({owner:'guest'}),setup({responses:false})]){
  const practice=await runPractice(env);
  assert.equal(practice.total,5);
  assert.doesNotMatch(practice.box.html,/data-set-response/);
  assert.doesNotMatch((await runDiagnostic(env)).html,/data-set-response/);
  assert.doesNotMatch((await runMock(env)).html,/data-set-response/);
  assert.deepEqual(setEvents(env),[],'.set 결정·마침·응답이 0');
  assert.equal(env.education.responses(),null,'「내 계정」 목록도 없다');
 }
});

test('응답을 남기지 못하면(판이 접혀 사라짐) 조용히 알리고 고른 표시를 하지 않는다',async()=>{
 const env=setup();
 const {box}=await runPractice(env);
 // 다른 탭이 이 기기 기록을 새 판(다른 epoch)으로 바꾼 경우: 이 판의 마침이 기록에 없다.
 env.storage.setItem(KEY,JSON.stringify({version:1,epoch:'other-tab',events:[]}));
 box.press('data-set-response','helpful');
 assert.match(responseBox(box.html),/지금은 응답을 남기지 못했어요\./);
 assert.equal((responseBox(box.html).match(/aria-pressed="true"/g)||[]).length,0);
});

test('끝 화면 그림: 효과 문구는 짧은 연습의 많았어요·더 하고 싶어요에만, 계획 숙제의 n도 길이 값', ()=>{
 const view=worldPosition.createView({t});
 assert.equal(view.renderSetResponse(null),'');
 for(const kind of ['short','diagnostic','mock'])for(const value of ['helpful','not_fit','too_much','want_more']){
  const html=view.renderSetResponse({kind,value});
  const effect=kind==='short'&&['too_much','want_more'].includes(value);
  assert.equal(/앞으로 짧은 연습을/.test(html),effect,`${kind}·${value}`);
  assert.match(html,new RegExp(`data-set-response="${value}" aria-pressed="true"`));
 }
 const plan={exam:{type:'topik1'},areas:[],homework:[{skillId:'ko.reading.detail',status:'practice',fresh:9,domain:'reading',activities:[]}],checks:[],reach:{confirmed:0,total:16,evidence:0}};
 assert.match(view.renderExamPlan({plan,count:3}),/새 문항 3개/);
 assert.match(view.renderExamPlan({plan}),/새 문항 5개/);
 const done=view.renderPracticeDone({skill:{id:'ko.reading.detail'},results:[],more:9,count:7});
 assert.match(done,/새 문항 7개 더 하기/);
});

test('새 화면 글은 세 언어 모두 있고 영어·몽골어에는 한글이 없다(영어 응답 이름은 처리방침 문장과 같다)',()=>{
 const keys=Object.keys(STRINGS).filter(key=>key.startsWith('response.'));
 assert.ok(keys.length>=19);
 for(const key of keys){
  const row=STRINGS[key];
  assert.ok(row.ko&&row.en&&row.mn,key);
  for(const lang of ['en','mn'])assert.doesNotMatch(String(row[lang]),/[가-힣]/,`${key}.${lang}`);
 }
 assert.deepEqual(['helpful','not_fit','too_much','want_more'].map(value=>STRINGS[`response.value.${value}`].en),['Good','Not for me','Too much','I want more']);
});

test('새 판 끝 화면에서 고른 길이 응답은 새 길 코치의 판 응답이라 다음 판 길이가 되고, 지금 판 끝 화면에서 다시 고르면 더 새 그 응답이 길이를 정한다(4-5 · 카본 끝 판 둘째 C)',async()=>{
 let nextOn=true,env=null,last=null;const fed=[];
 const nextCoach={finishSet:()=>'set.next.1',
  feedback:(set,value)=>{fed.push([set,value]);last={id:`r-${value}`,at:new Date(env.now()).toISOString(),kind:'short',value,completionId:'done.next.1'};return {id:last.id};},
  responses:()=>({complete:true,rows:last?[last]:[]})};
 const quiet={current:null,next:()=>null,preHelp(){},answer(){},unknown(){},skip(){},replay:()=>null,delivery(){},stop(){},results:()=>[],settled:async()=>[],freshLeft:()=>3,ending:{kind:'done'}};
 env=setup({atlasNext:{practiceCoach:async()=>nextOn?nextCoach:null,createPracticeNextSession:()=>quiet}});
 env.tick(60000);
 const [skillId]=freshestSkill(env);
 await env.education.practice(skillId);
 for(let tick=0;tick<400&&!env.box()?.html.includes('data-practice-done');tick+=1)await new Promise(resolve=>setTimeout(resolve,0));
 env.box().press('data-set-response','too_much');
 assert.deepEqual(fed,[['set.next.1','too_much']],'새 판 응답은 새 코치에');
 nextOn=false;
 let run=await runPractice(env);
 assert.equal(run.total,3,'새 판에서 고른 많았어요가 다음 판 길이');
 run.box.press('data-set-response','want_more');
 run=await runPractice(env);
 assert.equal(run.total,Math.min(7,freshestSkillCount(env,run)),'지금 판에서 고른 더 하고 싶어요가 길이를 정한다');
});

test('짧은 연습 길이 — 새 길 코치의 판 응답이 빠지면(다른 기기에서 빼 서버 값으로 빠짐) 길이도 기본으로 돌아간다(Fable 5.2 설계 검토 시험 17)',async()=>{
 let nextOn=true,env=null,rows=[];
 const nextCoach={finishSet:()=>'set.next.1',
  feedback:(set,value)=>{rows=[{id:`r-${value}`,at:new Date(env.now()).toISOString(),kind:'short',value,completionId:'done.next.1'}];return {id:rows[0].id};},
  responses:()=>({complete:true,rows})};
 const quiet={current:null,next:()=>null,preHelp(){},answer(){},unknown(){},skip(){},replay:()=>null,delivery(){},stop(){},results:()=>[],settled:async()=>[],freshLeft:()=>3,ending:{kind:'done'}};
 env=setup({atlasNext:{practiceCoach:async()=>nextOn?nextCoach:null,createPracticeNextSession:()=>quiet}});
 env.tick(60000);
 const [skillId]=freshestSkill(env);
 await env.education.practice(skillId);
 for(let tick=0;tick<400&&!env.box()?.html.includes('data-practice-done');tick+=1)await new Promise(resolve=>setTimeout(resolve,0));
 env.box().press('data-set-response','too_much');
 nextOn=false;
 let run=await runPractice(env);
 assert.equal(run.total,3,'방금 고른 많았어요가 길이에 바로 선다');
 rows=[];
 run=await runPractice(env);
 assert.equal(run.total,5,'빠진 응답은 길이에서도 빠진다');
});

test('「내가 남긴 응답」은 지금 판 코치 셋과 새 길 코치의 판 응답을 새것부터 합치고, 빼기는 온 곳으로 보낸다 · 「내 계정」을 열면 서버 값을 다시 읽는다(4-5 — 단계4_계획 §22-5)',async()=>{
 let nextOn=false,env=null;const own=[],server=[],excluded=[],asked=[];
 const stamp=()=>new Date(env.now()).toISOString();
 const nextCoach={finishSet:()=>'set.next.1',
  feedback:(set,value)=>{own.splice(0,own.length,{id:`r-${value}`,at:stamp(),kind:'short',value,completionId:'done.next.1'});return {id:own[0].id};},
  responses:()=>({complete:true,rows:[...own,...server].filter(row=>!excluded.includes(row.id)).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))}),
  excludeResponse:id=>{excluded.push(id);}};
 const quiet={current:null,next:()=>null,preHelp(){},answer(){},unknown(){},skip(){},replay:()=>null,delivery(){},stop(){},results:()=>[],settled:async()=>[],freshLeft:()=>3,ending:{kind:'done'}};
 let reply=[];
 env=setup({atlasNext:{practiceCoach:async()=>nextOn?nextCoach:null,createPracticeNextSession:()=>quiet,
  readResponses:async coach=>{asked.push(coach);server.splice(0,server.length,...reply);return coach.responses();}}});
 assert.equal(await env.education.readResponses(),false,'새 길 코치를 아직 모르면 읽지 않는다');
 // 지금 판에서 하나, 새 길에서 하나.
 const run=await runPractice(env);run.box.press('data-set-response','helpful');
 nextOn=true;env.tick(60000);
 const [skillId]=freshestSkill(env);
 await env.education.practice(skillId);
 for(let tick=0;tick<400&&!env.box()?.html.includes('data-practice-done');tick+=1)await new Promise(resolve=>setTimeout(resolve,0));
 env.box().press('data-set-response','want_more');
 assert.deepEqual(env.education.responses().map(row=>[row.kind,row.value]),[['short','want_more'],['short','helpful']],'새것부터 합친다');
 // 서버 값(다른 기기에서 남긴 시험 형식 응답 · 판 종류를 모르는 줄)을 다시 읽으면 목록이 바뀐다 — 이름을 붙일 수 없는 줄은 그리지 않는다.
 reply=[{id:'r-other',at:new Date(env.now()-DAY).toISOString(),kind:'mock',value:'too_much',completionId:'done.other'},
  {id:'r-unknown',at:new Date(env.now()-DAY).toISOString(),kind:null,value:'helpful',completionId:'done.unknown'}];
 assert.equal(await env.education.readResponses(),true);
 assert.equal(asked.length,1);assert.equal(asked[0],nextCoach,'응답을 남긴 새 길 코치로 묻는다');
 assert.deepEqual(env.education.responses().map(row=>row.id),['r-want_more',env.education.responses()[1].id,'r-other']);
 assert.equal(await env.education.readResponses(),false,'같은 값이면 바뀌지 않았다');
 // 빼기는 온 곳으로 — 새 줄은 새 길 코치의 excludeResponse, 옛 줄은 옛 코치의 exclude.
 assert.equal(env.education.removeResponse('r-want_more'),true);
 assert.deepEqual(excluded,['r-want_more']);
 const old=env.education.responses().find(row=>row.value==='helpful');
 assert.equal(env.education.removeResponse(old.id),true);
 assert.deepEqual(excluded,['r-want_more'],'옛 줄은 새 길 코치로 가지 않는다');
 assert.deepEqual(env.education.responses().map(row=>row.id),['r-other']);
 assert.equal(env.education.removeResponse('r-missing'),false);
});

test('짧은 연습 길이 — 홈 코치가 서기 전에 연 새 판도 그 판을 여는 새 길 코치의 판 응답(많았어요)으로 길이를 정한다(4-5 코드 검수 GPT)',async()=>{
 let env=null;const lengths=[];
 const nextCoach={finishSet:()=>null,feedback:()=>null,
  responses:()=>({complete:true,rows:[{id:'r-before',at:new Date(env.now()-60_000).toISOString(),kind:'short',value:'too_much',completionId:'done.before'}]})};
 const quiet={current:null,next:()=>null,preHelp(){},answer(){},unknown(){},skip(){},replay:()=>null,delivery(){},stop(){},results:()=>[],settled:async()=>[],freshLeft:()=>3,ending:{kind:'done'}};
 env=setup({atlasNext:{practiceCoach:async()=>nextCoach,createPracticeNextSession:options=>{lengths.push(options.length);return quiet;}}});
 env.tick(60000);
 const [skillId]=freshestSkill(env);
 await env.education.practice(skillId);
 assert.deepEqual(lengths,[3],'이 문서에서 응답을 고르기 전 · 홈 코치 없이도 그 코치의 많았어요가 길이다');
});

// 실제 셸의 입구 겉(app-shell.mjs의 lazyAtlasNext 원문 — 변형 시험이면 SYNK_APP_SHELL_SOURCE의 사본) — 입구 모듈 받기 자리(atlasEntryModule)만 시험의 받기로 바꿔
// listeningOf가 없는 옛 입구 모듈을 끼운다(atlas-next-life-shell 시험과 같은 떼기). 셸이 넘기는 술어는 원문 그대로 made.listeningOf를 부른다.
const lazySource=sourceStatements(fs.readFileSync(process.env.SYNK_APP_SHELL_SOURCE??new URL('../app-shell.mjs',import.meta.url),'utf8')).function('lazyAtlasNext').replace('atlasEntryModule()','loadEntry()');
function realShell(entry){
 assert.ok(lazySource.includes('loadEntry()'),'입구 받기 자리를 바꿔 끼웠다');
 const old={reopened(){},note(){},retired:()=>()=>{},health:()=>null,dispose(){},...entry};
 assert.equal('listeningOf' in old,false,'옛 입구에는 listeningOf가 없다');
 const module={createAtlasNext:()=>old};
 return new Function('operating','account','client','currentLang','hasString','t','loadEntry',`'use strict';${lazySource}\nreturn lazyAtlasNext;`)(
  true,{prepareAtlasTrail:()=>({})},{generation:1,snapshot:{accountId:'account-a'}},()=>'ko',()=>false,key=>key,()=>Promise.resolve(module))('account-a');
}

// 공개 직후 10분 캐시로 판이 섞인 옛 learning-ui — 지금 원문(변형 시험이면 그 사본)에서 입구의 술어를 받는 두 줄만 옛 한 줄로 되돌린다.
// 상대 경로 가져오기는 원문 자리의 절대 주소로 바꿔 같은 모듈을 쓴다.
async function oldLearningUi(){
 const href=process.env.SYNK_LEARNING_UI_MODULE?pathToFileURL(process.env.SYNK_LEARNING_UI_MODULE).href:new URL('../world-learning-ui.mjs',import.meta.url).href;
 const now="  const hears=item=>{try{return atlasNext.listeningOf(item);}catch{return item.audioRequired??item.modality==='listening';}};\n  const all=position.practice.pool,fits=item=>audioAvailable||!hears(item);\n";
 const before="  const all=position.practice.pool,fits=item=>audioAvailable||!(item.audioRequired??item.modality==='listening');\n";
 const text=fs.readFileSync(new URL(href),'utf8').replace(/\r\n/g,'\n');
 assert.equal(text.split(now).length,2,'새 learning-ui는 입구의 술어를 받는 두 줄을 꼭 한 번 가진다');
 const old=text.replace(now,()=>before).replace(/from '(\.\.?\/[^']+)'/g,(_,rel)=>`from '${new URL(rel,href).href}'`);
 return import(`data:text/javascript;base64,${Buffer.from(old).toString('base64')}`);
}

test('공개 직후 캐시로 판이 섞여도 소리를 끈 날 연습 화면의 풀은 전과 같다 — 새 learning-ui와 옛 셸(술어를 넘기지 않음) · 옛 입구(셸이 넘길 술어가 없음), 옛 learning-ui와 새 셸(술어를 받지 않음)이 모두 같은 풀을 짓고 오류가 없다(설계 주인 11-30 04시 반 조건 · 고침 6)',async()=>{
 const old=await oldLearningUi();
 let asked=0;
 const kinds={
  '새 셸':{create:createWorldEducation,given:{}},
  '옛 셸':{create:createWorldEducation,given:{listeningOf:undefined}},
  '옛 입구':{create:createWorldEducation,shell:true},
  '옛 learning-ui':{create:old.createWorldEducation,given:{listeningOf:item=>{asked+=1;return listeningOf(item);}}},
 };
 const heard=worldPosition.practice.pool.find(item=>listeningOf(item)).skillId;
 const shells=[];
 const run=async({create,given={},shell=false},listening)=>{
  const pools=[];
  const nextCoach={finishSet:()=>null,feedback:()=>null,responses:()=>({complete:true,rows:[]})};
  const quiet={current:null,next:()=>null,preHelp(){},answer(){},unknown(){},skip(){},replay:()=>null,delivery(){},stop(){},results:()=>[],settled:async()=>[],freshLeft:()=>3,ending:{kind:'done'}};
  const entry={practiceCoach:async()=>nextCoach,createPracticeNextSession:options=>{pools.push(options.pool.map(item=>item.itemKey));return quiet;}};
  // 옛 입구는 실제 셸의 입구 겉(app-shell.mjs의 lazyAtlasNext 원문)이 listeningOf가 없는 입구를 감싸 준다 — 셸이 감싸는 단계부터 돈다(i 검수 GPT D323).
  // 셸이 넘긴 술어는 그대로 두고 부름만 센다 — 도우미가 술어를 채우지 않는다(5-3 ② l 검수 GPT GH1 · m 검수 GPT GH2).
  let atlasNext={...entry,...given};
  if(shell){
   const real=realShell(entry),seen={real,calls:0};
   shells.push(seen);
   atlasNext=Object.create(real);
   if(typeof real.listeningOf==='function')Object.defineProperty(atlasNext,'listeningOf',{value:item=>{seen.calls+=1;return real.listeningOf(item);}});
  }
  const env=setup({create,atlasNext,fill:!shell});
  env.tick(60000);
  await env.education.practice(listening?heard:freshestSkill(env)[0]);
  return {pools,toasts:[...env.toasts]};
 };
 const want={reading:await run(kinds['새 셸'],false),listening:await run(kinds['새 셸'],true)};
 assert.equal(want.reading.pools.length,1,'읽기 항목은 짧은 연습을 연다');
 assert.ok(want.reading.pools[0].length>0);
 assert.deepEqual(want.listening,{pools:[],toasts:[t('practice.audioOff')]},'소리를 끈 날 듣기 항목은 열지 않고 알린다');
 for(const [name,kind] of Object.entries(kinds)){
  asked=0;
  assert.deepEqual({reading:await run(kind,false),listening:await run(kind,true)},want,`${name} — 같은 풀 · 같은 알림`);
  if(name==='옛 learning-ui')assert.equal(asked,0,'옛 learning-ui는 새 셸의 술어를 받지 않고 제 식으로 거른다');
 }
 assert.equal(shells.length,2,'옛 입구는 실제 셸의 겉으로 두 번(읽기 · 듣기) 열었다');
 for(const {real} of shells){
  assert.equal(typeof real.listeningOf,'function','실제 셸의 겉은 연습 화면에 술어를 넘긴다');
  assert.throws(()=>real.listeningOf(worldPosition.practice.pool[0]),TypeError,'실제 셸의 술어는 옛 입구에 listeningOf가 없어 던진다');
 }
 assert.ok(shells.some(row=>row.calls>0),'연습 화면이 셸이 넘긴 술어를 부른 뒤 제 식으로 걸렀다 — 같은 풀이 그 증거다');
});

test('「내 계정」을 홈 코치가 서기 전에 열면 코치가 선 뒤 한 번 읽어 그 결과를 준다 · 지금 판으로 정해지면 읽지 않고 끝낸다(4-5 코드 검수 GPT)',async()=>{
 let ready=false,onChange=null;const asked=[];
 const homeCoach={watch:()=>()=>{},responses:()=>({complete:true,rows:asked.length?[{id:'r-server',at:'2026-10-21T03:00:00Z',kind:'mock',value:'helpful',completionId:'done.server'}]:[]})};
 const today={items:[],minutes:0,line:null,empty:{code:'done',text:null},capped:false,cappedText:null,firstDay:false,state:'engine',redrawAt:null};
 const planner={todayKey:()=>'2026-10-22',say:()=>null,
  createWorldTodayPlan:()=>({status:'empty',selected:null,selectedKind:null,reason:'',resume:null,candidates:[],examPlan:null,today}),
  watchHomePlan:options=>{onChange=options.onChange;return {phase:()=>(ready?'engine':'checking'),coach:()=>(ready?homeCoach:null),redrawAt(){},dispose(){}};}};
 const base={judge:()=>null,answers:()=>null,openGames:()=>null,coach:async()=>null,retired:()=>()=>{},painted(){}};
 const env=setup({atlasNext:{readResponses:async coach=>{asked.push(coach);return coach.responses();}},homeNext:{...base,planner:async()=>planner,life:()=>'engine'}});
 for(let tick=0;tick<20&&!onChange;tick+=1)await new Promise(resolve=>setTimeout(resolve,0));
 let settled=null;
 const pending=env.education.readResponses().then(value=>{settled=value;});
 await new Promise(resolve=>setTimeout(resolve,0));
 assert.equal(settled,null,'코치가 서기 전에는 기다린다');
 assert.deepEqual(asked,[]);
 ready=true;onChange();
 await pending;
 assert.deepEqual(asked,[homeCoach],'코치가 서면 한 번 읽는다');
 assert.equal(settled,true,'목록이 바뀌었다');
 // 지금 판(생활 판정이 지금 판)이면 기다리지 않는다.
 const old=setup({atlasNext:{readResponses:async()=>assert.fail('읽지 않는다')},homeNext:{...base,planner:async()=>planner,life:()=>'old'}});
 assert.equal(await old.education.readResponses(),false);
});

// 기다린 읽기는 끝나지 않아도 시험이 멈추지 않게 한도를 둔다(고치기 전 판에서는 끝나지 않았다).
const within=(promise,ms=2000)=>Promise.race([promise,new Promise(resolve=>setTimeout(resolve,ms))]);
test('「내 계정」을 홈 코치가 서기 전에 열었으면, 코치가 낸 기기 응답이 서버 값과 같아도 빈 채로 그린 시트를 다시 그리게 참을 준다(4-5 코드 다시 검수 GPT GA7)',async()=>{
 let ready=false,onChange=null;const asked=[];
 const row={id:'r-device',at:'2026-10-21T03:00:00Z',kind:'mock',value:'helpful',completionId:'done.device'};
 const homeCoach={watch:()=>()=>{},responses:()=>({complete:true,rows:[row]})};
 const today={items:[],minutes:0,line:null,empty:{code:'done',text:null},capped:false,cappedText:null,firstDay:false,state:'engine',redrawAt:null};
 const planner={todayKey:()=>'2026-10-22',say:()=>null,
  createWorldTodayPlan:()=>({status:'empty',selected:null,selectedKind:null,reason:'',resume:null,candidates:[],examPlan:null,today}),
  watchHomePlan:options=>{onChange=options.onChange;return {phase:()=>(ready?'engine':'checking'),coach:()=>(ready?homeCoach:null),redrawAt(){},dispose(){}};}};
 const base={judge:()=>null,answers:()=>null,openGames:()=>null,coach:async()=>null,retired:()=>()=>{},painted(){}};
 const env=setup({atlasNext:{readResponses:async coach=>{asked.push(coach);return coach.responses();}},homeNext:{...base,planner:async()=>planner,life:()=>'engine'}});
 for(let tick=0;tick<20&&!onChange;tick+=1)await new Promise(resolve=>setTimeout(resolve,0));
 assert.deepEqual(env.education.responses(),[],'코치가 서기 전에 연 시트는 빈 목록을 그린다');
 let settled=null;
 const pending=env.education.readResponses().then(value=>{settled=value;});
 await new Promise(resolve=>setTimeout(resolve,0));
 ready=true;onChange();
 await within(pending);
 assert.deepEqual(asked,[homeCoach],'코치가 서면 한 번 읽는다');
 assert.equal(settled,true,'시트가 그린 빈 목록과 견주어 바뀌었다');
});

test('「내 계정」을 연 뒤 생활 판정이 지금 판으로 서면 홈 코치를 열지 않아도 기다리던 읽기가 다시 그리기(refresh)에서 끝나고, 닫으면(dispose) 끝난다(4-5 코드 다시 검수 GPT GA2)',async()=>{
 const today={items:[],minutes:0,line:null,empty:{code:'done',text:null},capped:false,cappedText:null,firstDay:false,state:'checking',redrawAt:null};
 const open=life=>{
  let watched=false;
  const planner={todayKey:()=>'2026-10-22',say:()=>null,
   createWorldTodayPlan:()=>({status:'empty',selected:null,selectedKind:null,reason:'',resume:null,candidates:[],examPlan:null,today}),
   watchHomePlan:()=>{watched=true;return {phase:()=>'checking',coach:()=>null,redrawAt(){},dispose(){}};}};
  const base={judge:()=>null,answers:()=>null,openGames:()=>null,coach:async()=>null,retired:()=>()=>{},painted(){}};
  const env=setup({atlasNext:{readResponses:async()=>assert.fail('지금 판이면 읽지 않는다')},homeNext:{...base,planner:async()=>planner,life:()=>life.now}});
  return {env,watched:()=>watched};
 };
 const life={now:'checking'};
 const one=open(life);
 for(let tick=0;tick<20&&!one.watched();tick+=1)await new Promise(resolve=>setTimeout(resolve,0));
 let settled=null;
 const pending=one.env.education.readResponses().then(value=>{settled=value;});
 await new Promise(resolve=>setTimeout(resolve,0));
 assert.equal(settled,null,'확인 중에는 기다린다');
 life.now='old';
 one.env.education.refresh();
 await within(pending);
 assert.equal(settled,false,'지금 판으로 서면 읽지 않고 끝낸다');
 const still={now:'checking'};
 const two=open(still);
 for(let tick=0;tick<20&&!two.watched();tick+=1)await new Promise(resolve=>setTimeout(resolve,0));
 let closed=null;
 const waiting=two.env.education.readResponses().then(value=>{closed=value;});
 await new Promise(resolve=>setTimeout(resolve,0));
 two.env.education.dispose();
 await within(waiting);
 assert.equal(closed,false,'닫으면 끝낸다');
});

test('「내가 남긴 응답」 — 판을 다시 정해 닫은 새 길 코치는 잊는다. 닫힌 코치로 목록 · 길이를 세거나 서버를 읽지 않는다(4-5 끝 판 카본 C1)',async()=>{
 let env=null;const own=[],asked=[],watchers=[];
 const stamp=()=>new Date(env.now()).toISOString();
 const nextCoach={finishSet:()=>'set.next.1',
  feedback:(set,value)=>{own.splice(0,own.length,{id:`r-${value}`,at:stamp(),kind:'short',value,completionId:'done.next.1'});return {id:own[0].id};},
  responses:()=>({complete:true,rows:[...own]}),excludeResponse:()=>{}};
 const quiet={current:null,next:()=>null,preHelp(){},answer(){},unknown(){},skip(){},replay:()=>null,delivery(){},stop(){},results:()=>[],settled:async()=>[],freshLeft:()=>3,ending:{kind:'done'}};
 env=setup({atlasNext:{practiceCoach:async()=>nextCoach,createPracticeNextSession:()=>quiet,
  retired:(made,fn)=>{watchers.push([made,fn]);return ()=>{};},
  readResponses:async coach=>{asked.push(coach);return coach.responses();}}});
 env.tick(60000);
 const [skillId]=freshestSkill(env);
 await env.education.practice(skillId);
 for(let tick=0;tick<400&&!env.box()?.html.includes('data-practice-done');tick+=1)await new Promise(resolve=>setTimeout(resolve,0));
 env.box().press('data-set-response','want_more');
 assert.deepEqual(env.education.responses().map(row=>row.value),['want_more'],'고른 응답이 목록에 선다');
 // 입구가 그 코치를 닫는다(비우기 · 409 · 403) — 그 코치에 건 알림을 모두 울린다.
 for(const [made,fn] of watchers)if(made===nextCoach)fn({reason:'clear'});
 assert.deepEqual(env.education.responses(),[],'닫힌 코치의 응답은 목록에 없다');
 assert.equal(await env.education.readResponses(),false,'닫힌 코치로 서버를 읽지 않는다');
 assert.deepEqual(asked,[]);
});

test('읽는 사이 판을 다시 정해 그 코치가 닫혔으면 새 홈 코치가 선 뒤 다시 읽는다 — 시트를 다시 열지 않아도 다른 기기의 응답이 든다(4-5 끝 판 GPT GC5)',async()=>{
 let coachNow=null,onChange=null;const asked=[];
 const row={id:'r-server',at:'2026-10-21T03:00:00Z',kind:'mock',value:'helpful',completionId:'done.server'};
 const first={watch:()=>()=>{},responses:()=>({complete:true,rows:[]})};
 const second={watch:()=>()=>{},responses:()=>({complete:true,rows:asked.includes(second)?[row]:[]})};
 coachNow=first;
 const today={items:[],minutes:0,line:null,empty:{code:'done',text:null},capped:false,cappedText:null,firstDay:false,state:'engine',redrawAt:null};
 const planner={todayKey:()=>'2026-10-22',say:()=>null,
  createWorldTodayPlan:()=>({status:'empty',selected:null,selectedKind:null,reason:'',resume:null,candidates:[],examPlan:null,today}),
  watchHomePlan:options=>{onChange=options.onChange;return {phase:()=>(coachNow?'engine':'checking'),coach:()=>coachNow,redrawAt(){},dispose(){}};}};
 const base={judge:()=>null,answers:()=>null,openGames:()=>null,coach:async()=>null,retired:()=>()=>{},painted(){}};
 // 첫 코치로 읽는 사이 다른 읽기가 받은 409로 판을 다시 정했다 — 입구는 그 코치의 목록을 주지 않고(null), 새 홈 코치는 아직 서지 않았다.
 const env=setup({atlasNext:{readResponses:async coach=>{asked.push(coach);if(coach===first){coachNow=null;return null;}return coach.responses();}},homeNext:{...base,planner:async()=>planner,life:()=>'engine'}});
 for(let tick=0;tick<20&&!onChange;tick+=1)await new Promise(resolve=>setTimeout(resolve,0));
 let settled=null;
 const pending=env.education.readResponses().then(value=>{settled=value;});
 for(let tick=0;tick<5;tick+=1)await new Promise(resolve=>setTimeout(resolve,0));
 assert.deepEqual(asked,[first]);
 assert.equal(settled,null,'새 홈 코치를 기다린다');
 coachNow=second;onChange();
 await within(pending);
 assert.deepEqual(asked,[first,second],'새 홈 코치로 다시 읽었다');
 assert.equal(settled,true,'처음 그린 목록과 견주어 바뀌었다');
});

test('판이 바뀌어 다시 읽은 목록은 처음 그린 목록과 견준다 — 다른 기기가 비워 새 홈 코치에 응답이 없으면, 시트에 남은 앞 응답을 지우게 참을 준다(4-5 끝 판 GPT GC5)',async()=>{
 let coachNow=null,onChange=null;const asked=[];
 const row={id:'r-device',at:'2026-10-21T03:00:00Z',kind:'mock',value:'helpful',completionId:'done.device'};
 const first={watch:()=>()=>{},responses:()=>({complete:true,rows:[row]})};
 const second={watch:()=>()=>{},responses:()=>({complete:true,rows:[]})};
 coachNow=first;
 const today={items:[],minutes:0,line:null,empty:{code:'done',text:null},capped:false,cappedText:null,firstDay:false,state:'engine',redrawAt:null};
 const planner={todayKey:()=>'2026-10-22',say:()=>null,
  createWorldTodayPlan:()=>({status:'empty',selected:null,selectedKind:null,reason:'',resume:null,candidates:[],examPlan:null,today}),
  watchHomePlan:options=>{onChange=options.onChange;return {phase:()=>(coachNow?'engine':'checking'),coach:()=>coachNow,redrawAt(){},dispose(){}};}};
 const base={judge:()=>null,answers:()=>null,openGames:()=>null,coach:async()=>null,retired:()=>()=>{},painted(){}};
 const env=setup({atlasNext:{readResponses:async coach=>{asked.push(coach);if(coach===first){coachNow=null;return null;}return coach.responses();}},homeNext:{...base,planner:async()=>planner,life:()=>'engine'}});
 for(let tick=0;tick<20&&!onChange;tick+=1)await new Promise(resolve=>setTimeout(resolve,0));
 assert.deepEqual(env.education.responses().map(entry=>entry.id),['r-device'],'시트는 첫 코치의 응답을 그렸다');
 let settled=null;
 const pending=env.education.readResponses().then(value=>{settled=value;});
 for(let tick=0;tick<5;tick+=1)await new Promise(resolve=>setTimeout(resolve,0));
 coachNow=second;onChange();
 await within(pending);
 assert.deepEqual(asked,[first,second]);
 assert.equal(settled,true,'처음 그린 목록(앞 응답 하나)과 견주어 바뀌었다');
});
