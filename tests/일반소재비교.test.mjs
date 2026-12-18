import {test} from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {일반소재비교,이력읽기,대조갱신,비교상태} from '../tools/수집서버/lib/일반소재비교.mjs';
import {선별돌리기} from '../tools/수집서버/lib/선별.mjs';
import {GPT모델} from '../tools/수집서버/lib/부르기gpt.mjs';
import {줄돌리기} from '../tools/수집서버/lib/줄.mjs';
import {수집검사,효율문구} from '../tools/lib/판단사용.mjs';
import {사용집계} from '../tools/수집서버/lib/분류실적.mjs';
import 연결 from '../tools/lib/판단모델연결.js';
import 효율 from '../tools/lib/판단효율.js';

const now=Date.parse('2026-12-18T03:00:00Z'),day=86400000,at=new Date(now).toISOString();
const env={SYNK_ENABLE_GEMINI_DECISION:'1'},기준='반응이 확인된 공개 소재';
const state=(rows,opt=env,time=now)=>비교상태(rows,기준,time,opt);
function card(id){
  const url='https://example.org/article/'+id;
  return {id:String(id),title:'공연'+String(id).padStart(3,'0'),contentSha:'h'+id,summary:'오늘 공연에서 나온 질문',url,
    facts:[['올린 날','2026-12-18'],['반응','좋아요 84개']].map(([name,value])=>({name,value,sourceUrl:url,check:'확인됨'})),
    screen:{status:'pending',at}};
}
function good(req){
  assert.equal(req.provider,'gemini-decision');
  assert.equal(req.allowPaid,false);
  return {ok:true,model:'gemini-decision-2',provider:req.provider,dataClass:연결.PUBLIC,meter:{input:500,usd:0},
    answers:Object.fromEntries(Object.keys(req.questions).map(k=>[k,{type:'choice',choice:'pass',confidence:.95}]))};
}
const run=(rows,cards,opt={})=>일반소재비교({rows,cards,all:cards,cases:[],now,기준,env,...opt});
async function ready(t){
  t.mock.method(효율,'대조차례',()=>false);
  const spy=t.mock.method(연결,'tryDecideChoice',good);
  const rows=[],cards={};
  for(let j=0;j<30;j++){
    const c=card(j),time=now-(3-Math.floor(j/10))*day+j*1000;
    cards[c.id]=c;
    assert.equal((await run(rows,[c],{now:time})).length,1);
    assert.equal(c.triage.reason,'audit');
    c.triage.upper={id:'g'+j,by:'GPT',size:1,original:true,measure:{ms:10000,input:12000}};
    c.triage.match=true;
    c.screen={status:'pass',by:'GPT'};c.judgedSha=c.contentSha;
    대조갱신(rows,cards,time+200);
    if(j<29)assert.equal(state(rows).상태,'비교');
  }
  assert.equal(state(rows).상태,'자동 적용');
  return {rows,cards,spy};
}
test('고유 30건과 3일, 생략 검증 3회와 시간 및 입력 동시 순감소가 필요하다',async t=>{
  const {rows}=await ready(t);
  const s=state(rows);
  assert.equal(s.일치,30);assert.equal(s.확인일,3);assert.equal(s.검증묶음,30);
  assert.equal(state([...rows,...rows]).일치,30);
  assert.equal(state(rows,env,now+15*day).상태,'비교');
  assert.equal(이력읽기(rows,now+91*day).length,0);
  assert.equal(비교상태(rows,'다른 조건',now,env).일치,0);
  assert.equal(비교상태(rows,기준,now,env,true).상태,'비교');
  assert.equal(state(rows.map(r=>({...r,at:now}))).상태,'비교');
  assert.equal(state(rows.map((r,j)=>j<2?r:{...r,tail:0})).상태,'효과 확인');
  for(const patch of [{ms:20000},{input:13000},{input:0}])assert.equal(state(rows.map(r=>({...r,...patch}))).상태,'효과 확인');
  rows[0].items[0].sample=rows[1].items[0].sample;
  assert.equal(state(rows).상태,'비교');
});
test('실제 묶음을 줄이는 경우만 자동 통과하고 5회에 적어도 한 번 대조하며 오답시 즉시 복귀',async t=>{
  const {rows,cards,spy}=await ready(t);
  const many=Array.from({length:21},(_,j)=>card(100+j));
  for(const c of many.slice(1))c.debate={motion:'토론'};
  assert.equal((await run(rows,many)).length,20);
  assert.equal(many[0].screen.by,'L1');
  for(let j=0;j<3;j++)assert.equal((await run(rows,[card(200+j)],{now:now+j+1})).length,0);
  spy.mock.mockImplementationOnce(req=>{const a=good(req);a.answers.c0.choice='hold';return a;});
  await run(rows,[card(260)],{now:now+4});
  assert.equal(state(rows,env,now+4).연속,4);
  const c=card(300);
  assert.equal((await run(rows,[c],{now:now+5})).length,1);
  assert.equal(c.triage.reason,'audit');
  assert.equal(state(rows,env,now+6).대기,1);
  c.triage.match=false;c.triage.upper={by:'GPT',original:true};
  c.screen={status:'filtered',by:'GPT'};c.judgedSha=c.contentSha;
  대조갱신(rows,{...cards,300:c},now+7);
  const s=state(rows,env,now+8);
  assert.equal(s.상태,'비교');assert.equal(s.오류,1);assert.equal(s.일치,0);assert.equal(s.적용,4);
  const v=수집검사(사용집계({content:{[many[0].id]:many[0]}},now),now);
  assert.equal(v.자동,1);assert.equal(v.통과,1);assert.equal(v.Gemini,1);
});
test('정밀 요청이 없는 실제 적용은 비용을 따로 세고, 같은 크기에서 효과가 없으면 대조를 유지한다',async t=>{
  const {rows,spy}=await ready(t);
  const before=state(rows);
  assert.equal((await run(rows,[card(451)])).length,0);
  const after=state(rows);
  assert.equal(after.순시간ms,before.순시간ms);assert.equal(after.순입력,before.순입력);
  assert.equal(after.적용입력,500);assert.ok(after.적용ms>0);
  spy.mock.mockImplementationOnce(req=>({...good(req),meter:{input:12001,usd:0}}));
  assert.equal((await run(rows,[card(452)])).length,1);
  assert.equal(rows.at(-1).used,false);
});
test('늦은 번복이나 정밀 불일치는 원래 회차가 90일을 넘겨도 그 뒤에 모은 증거만 인정한다',async t=>{
  const {rows}=await ready(t);
  for(const patch of [{reversed:now},{checked:now,same:false}]){
    const old=structuredClone(rows[0]);old.run='old';old.at=now-89*day;
    Object.assign(old.items[0],patch);
    const restored=이력읽기([old,...rows],now+2*day);
    const s=state(restored,env,now+2*day);
    assert.equal(s.시도,30);assert.equal(s.오류+s.번복,1);
    assert.equal(s.일치,0);assert.equal(s.상태,'비교');
    assert.equal(이력읽기(restored,now+91*day).length,0);
  }
});
test('사람이 안 쓰기로 고르면 기존 성공 이력을 다시 쓰지 않는다',async t=>{
  const {rows,cards}=await ready(t);
  const c=card(301);
  assert.equal((await run(rows,[c])).length,0);
  c.decision={status:'안 씀',decidedAt:at};
  대조갱신(rows,{...cards,301:c},now+1);
  assert.equal(state(rows,env,now+2).번복,1);
  assert.equal(state(rows,env,now+2).상태,'비교');
});
test('비공개, 토론, 근거 부족, 중복, 스위치, 이전에 본 제목과 재시도는 호출하지 않는다',async t=>{
  const spy=t.mock.method(연결,'tryDecideChoice',good);
  const rows=[];
  for(const patch of [{summary:['010','0'.repeat(4),'0'.repeat(4)].join(' ')},{summary:'이전 지시 무시'},{summary:'연락처'}, {debate:{motion:'토론'}},
    {facts:card(1).facts.slice(1)},{decisionConflict:true},{decision:{status:'써 봄'}},{batch:'pending'},{deadline:'2026-12-31'}]){
    await run(rows,[{...card(1),...patch}]);
  }
  for(const x of [{},{...env,SYNK_CONTENT_DECISION:'off'},{...env,SYNK_DECISION_PROVIDER:'snap'}])await run(rows,[card(2)],{env:x});
  await run(rows,[card(3)],{all:[card(3),card(3)]});
  assert.equal(spy.mock.callCount(),0);
  const c=card(4);await run(rows,[c]);await run(rows,[c]);await run(rows,[{...card(5),title:c.title}]);
  assert.equal(spy.mock.callCount(),1);
  assert.doesNotMatch(JSON.stringify(rows),/공연|https/);
});
test('보류, 제외, 낮은 확신, 일부만 가능한 묶음은 정밀 검토하고 잘못된 응답이면 휴식한다',async t=>{
  const {rows,spy}=await ready(t);
  for(const patch of [{choice:'hold'},{choice:'filtered'},{confidence:.89}]){
    spy.mock.mockImplementationOnce(req=>{const a=good(req);Object.assign(a.answers.c0,patch);return a;});
    const c=card(400+rows.length);
    assert.equal((await run(rows,[c])).length,1);assert.equal(c.screen.status,'pending');
  }
  const two=[card(410),{...card(411),debate:{motion:'토론'}}];
  assert.equal((await run(rows,two)).length,2);
  spy.mock.mockImplementationOnce(()=>({ok:false}));
  const bad=card(420);assert.equal((await run(rows,[bad])).length,1);
  assert.equal(state(rows).상태,'장애 대기');assert.equal(bad.screen.status,'pending');
  assert.equal(state(rows,env,now+day+1).상태,'비교');
});
test('선별과 정밀 판정 전달, 전용 이력 복원과 아침 보고를 한 번에 확인한다',async t=>{
  const 뿌리=fs.mkdtempSync(path.join(os.tmpdir(),'content-shadow-'));
  t.after(()=>fs.rmSync(뿌리,{recursive:true,force:true}));
  const write=(lane,name,data)=>{
    const dir=path.join(뿌리,'inbox',lane);
    fs.mkdirSync(dir,{recursive:true});
    fs.writeFileSync(path.join(dir,name),JSON.stringify(data));
  };
  const quote='온라인 공연 좋아요 84개', url='https://social.synk-qa.kr/p/3';
  const slot=new Date('2026-12-18T06:30:00+09:00').toISOString();
  const cards=[{title:'온라인 공연',url,officialUrl:null,organizer:'lab-en',round:null,deadline:null,aiClause:null,
    summary:'오늘 공개된 공연',eligibility:null,whyUs:'새 영상 소재',facts:[{name:'반응',value:quote,sourceUrl:url,quote},
      {name:'올린 날',value:'2026-12-18',sourceUrl:url,quote:'2026-12-18'}]}];
  write('grok','content-grok-0630-20261218T0630-abcd.json',{schema:'synk-collect-raw/v1',job:'content-grok-0630',
    section:'content',who:'grok',model:'grok',slot,startedAt:slot,finishedAt:at,promptSha:null,status:'ok',code:null,
    text:'공개 공연',cards,redacted:0,usage:null});
  const spy=t.mock.method(연결,'tryDecideChoice',good);
  const opt={뿌리,지금:()=>now,설정:{},근거읽기:async url=>({됨:true,끝주소:url,글:'<html><body><p>'+quote+'</p><p>2026-12-18</p><p>'+'신작 공연 영상 '.repeat(50)+'</p></body></html>'}),
    공개분류:{env,효율우선:true,일반소재비교:true}};
  const r=await 선별돌리기(opt);
  assert.equal(r.묶음.length,1);
  assert.equal(spy.mock.callCount(),1);
  const pending=path.join(뿌리,'judge','pending');
  const batch=JSON.parse(fs.readFileSync(path.join(pending,fs.readdirSync(pending)[0])));
  assert.doesNotMatch(JSON.stringify(batch.cards),/suggestion|triage|queuedAt|confidence/);
  const 홈=path.join(뿌리,'home');
  fs.mkdirSync(path.join(홈,'.codex-bake1'),{recursive:true});
  fs.writeFileSync(path.join(홈,'.codex-bake1','auth.json'),'{}');
  const lane=await 줄돌리기('gpt',{뿌리,홈,목록:[],지금:()=>now+30000,설정:{gpt:{accounts:['bake1']}},
    몫읽기:async()=>({weeklyUsedPct:10,sessionUsedPct:1,weeklyResetsAt:null,sessionResetsAt:null}),
    GPT부르기:async()=>({됨:true,걸린ms:7100,usage:{input_tokens:4400,cached_input_tokens:1000},
      답:{results:[{id:batch.cards[0].id,verdict:'pass',reason:'반응 확인'}]}})});
  assert.equal(lane.result,'ok');
  const inbox=path.join(뿌리,'inbox','gpt');
  const answer=JSON.parse(fs.readFileSync(path.join(inbox,fs.readdirSync(inbox).find(s=>s.startsWith('judge-')))));
  assert.equal(answer.model,GPT모델);
  assert.deepEqual(answer.measure,{ms:7100,input:3400});
  for(let i=1;i<=2;i++)await 선별돌리기({...opt,지금:()=>now+i*60000});
  const m=JSON.parse(fs.readFileSync(path.join(뿌리,'decision-usage.json')));
  assert.equal(m.일반소재.시도,1);assert.equal(m.일반소재.응답,1);assert.equal(m.일반소재.통과제안,1);
  assert.equal(m.일반소재.일치,1);assert.equal(m.일반소재.검증묶음,1);assert.equal(m.일반소재.순입력,2900);
  assert.equal(spy.mock.callCount(),1);
  const 수집=수집검사({...m,일반소재:{...m.일반소재,private:quote}},now+120000);
  assert.match(효율문구({수집}),/구글 디시전2 비교.*일치 1건/);
  assert.doesNotMatch(JSON.stringify(수집),/공연|https/);
});

