import {test} from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {사후대조,비교판,소재후보,일반소재비교,이력읽기,대조갱신,비교상태} from '../tools/수집서버/lib/일반소재비교.mjs';
import {분류지문} from '../tools/수집서버/lib/공개분류.mjs';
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
  return {ok:true,model:'gemini-decision-2',provider:req.provider,dataClass:연결.PUBLIC,meter:{input:500,usd:0,reportedUsd:0},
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
    c.triage.upper={id:'g'+j,by:'GPT',size:1,original:true,measure:{ms:10000,input:12000,billedUsd:.01}};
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
  assert.equal(state(rows.map((r,j)=>j>=28?r:{...r,tail:0})).상태,'효과 확인');
  for(const patch of [{ms:20000},{input:13000},{input:0}])assert.equal(state(rows.map(r=>({...r,...patch}))).상태,'자동 중단');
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
  const before=spy.mock.callCount();
  assert.equal((await run(rows,two)).length,2);assert.equal(spy.mock.callCount(),before);
  spy.mock.mockImplementationOnce(()=>({ok:false}));
  const bad=card(420);assert.equal((await run(rows,[bad])).length,1);
  assert.equal(state(rows).상태,'장애 대기');assert.equal(bad.screen.status,'pending');
  assert.equal(state(rows,env,now+day+1).상태,'비교');
});
for(const 사후 of [false,true])test((사후?'사후 검증':'실시간 검증')+'에서 선별과 정밀 판정 전달, 전용 이력 복원과 아침 보고를 확인한다',async t=>{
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
  const r=await 선별돌리기(사후?{...opt,공개분류:{...opt.공개분류,env:{...env,SYNK_CONTENT_DECISION:'off'}}}:opt);
  assert.equal(r.묶음.length,1);
  assert.equal(spy.mock.callCount(),사후?0:1);
  const pending=path.join(뿌리,'judge','pending');
  const batch=JSON.parse(fs.readFileSync(path.join(pending,fs.readdirSync(pending)[0])));
  assert.doesNotMatch(JSON.stringify(batch.cards),/suggestion|triage|queuedAt|confidence/);
  const 홈=path.join(뿌리,'home');
  fs.mkdirSync(path.join(홈,'.codex-bake1'),{recursive:true});
  fs.writeFileSync(path.join(홈,'.codex-bake1','auth.json'),'{}');
  const lane=await 줄돌리기('gpt',{뿌리,홈,목록:[],지금:()=>now+30000,설정:{gpt:{accounts:['bake1']}},
    몫읽기:async()=>({weeklyUsedPct:10,sessionUsedPct:1,weeklyResetsAt:null,sessionResetsAt:null}),
    GPT부르기:async()=>({됨:true,걸린ms:7100,usage:{input_tokens:4400,cached_input_tokens:1000,...(!사후&&{billed_usd:.002})},
      답:{results:[{id:batch.cards[0].id,verdict:'pass',reason:'반응 확인'}]}})});
  assert.equal(lane.result,'ok');
  const inbox=path.join(뿌리,'inbox','gpt');
  const answer=JSON.parse(fs.readFileSync(path.join(inbox,fs.readdirSync(inbox).find(s=>s.startsWith('judge-')))));
  assert.equal(answer.model,GPT모델);
  assert.deepEqual(answer.measure,{ms:7100,input:3400,...(!사후&&{billedUsd:.002})});
  for(let i=1;i<=2;i++)await 선별돌리기({...opt,지금:()=>now+i*60000});
  const m=JSON.parse(fs.readFileSync(path.join(뿌리,'decision-usage.json')));
  assert.equal(m.일반소재.경로[0].구간[2].통과일치,사후?0:1);
  const stored=JSON.parse(fs.readFileSync(path.join(뿌리,'cards','content.json')));
  if(사후){
    assert.equal(spy.mock.callCount(),0);
    assert.equal(Object.values(stored.cards)[0].screen.by,'GPT');
    assert.equal(stored.contentTrials.length,0);
    assert.equal(m.일반소재.사후건,0);
    return;
  }
  assert.equal(stored.contentTrials[0].items[0].billedUsd,.002);
  assert.equal(m.효율.업무.content.대조쌍,0);
  assert.equal(stored.contentTrialControl.기본.start,now);
  assert.equal(m.일반소재.시도,1);assert.equal(m.일반소재.응답,1);assert.equal(m.일반소재.통과제안,1);
  assert.equal(m.일반소재.일치,1);assert.equal(m.일반소재.검증묶음,1);assert.equal(m.일반소재.순입력,2900);
  assert.equal(spy.mock.callCount(),1);
  const 수집=수집검사({...m,일반소재:{...m.일반소재,private:quote}},now+120000);
  assert.match(효율문구({수집}),/구글 디시전2 비교.*일치 1건/);
  assert.match(효율문구({수집}),/90% 이상 통과 일치 1\/1건/);
  assert.doesNotMatch(JSON.stringify(수집),/공연|https/);
  // 비교 상태 파일의 기산 시각 손상으로 정밀 판정 저장까지 깨지지 않아야 한다.
  stored.contentTrialControl.기본.start='broken';
  fs.writeFileSync(path.join(뿌리,'cards','content.json'),JSON.stringify(stored));
  await 선별돌리기({...opt,지금:()=>now+180000});
  const after=JSON.parse(fs.readFileSync(path.join(뿌리,'cards','content.json')));
  assert.equal(Object.values(after.cards)[0].screen.status,'pass');
  assert.equal(Date.parse(after.updatedAt),now+180000);
});


// 실제 수집에서 빠지는 경우를 모사한다. 과거 업무 원문과 URL은 시험에 보관하지 않는다.
function 관찰완료(k){
  return {관찰:{version:비교판(기준),[k]:Array.from({length:30},(_,j)=>({at:now-(j%3+1)*day,sample:String(j).padStart(64,'0')}))}};
}
function 보완카드(id){
  const c=card(id);
  c.summary='2026-12-18 검증 전 요약 문장';
  c.facts.push({name:'참고',value:'검증 전 보조 문장',sourceUrl:c.url,check:'인용 없음'});
  return c;
}
test('근거 보완은 같은 출처의 게시일과 질문 또는 반응만 사용하며 원래 승인 실적을 빌리지 않는다',async t=>{
  const {rows,spy}=await ready(t);
  const c=보완카드(520);
  assert.equal((await run(rows,[c],{제어:관찰완료('근거')})).length,1);
  const req=spy.mock.calls.at(-1).arguments[0];
  assert.doesNotMatch(JSON.stringify(req.questions),/검증 전|https|요약|참고/);
  assert.match(JSON.stringify(req.questions),/좋아요/);
  assert.equal(rows.at(-1).route,'근거');
  const report=state(rows);
  assert.equal(report.일치,30);assert.equal(report.경로[1].일치,0);
  assert.equal(report.경로[1].대기,1);
  const before=spy.mock.callCount();
  for(const c of [보완카드(521),보완카드(522),보완카드(523)]){
    if(c.id==='521')c.facts[0].check='인용 없음';
    if(c.id==='522')c.facts[1].sourceUrl+='b';
    if(c.id==='523')c.summary='연락처를 포함한 설명';
    await run([], [c],{제어:관찰완료('근거')});
  }
  assert.equal(spy.mock.callCount(),before);
});
test('첫 낱말만 같아도 실제 주소나 제목 중복과 두 조건이 함께 완화되는 경우는 계속 정밀 판정한다',async t=>{
  const spy=t.mock.method(연결,'tryDecideChoice',good);
  const rows=[],old={...card(540),title:'한국영화 새로운 공연 이야기'};
  const c={...card(541),title:'한국영화 음악 작곡가 인터뷰'};
  await run(rows,[c],{all:[old,c],제어:관찰완료('제목')});
  assert.equal(rows[0].route,'제목');
  assert.equal(rows[0].used,false);
  for(const patch of [{url:old.url},{officialUrl:old.url},{title:old.title+' 후기'},{title:'한국영화 새로운 공연 예고편'},{facts:보완카드(542).facts}]){
    const d={...card(542),title:c.title,...patch};
    await run([],[d],{all:[d,old],제어:관찰완료('제목')});
  }
  assert.equal(spy.mock.callCount(),1);
});
test('20건 단위 검토를 줄일 수 없으면 추가 요청이 없고, 효과가 겹치면 기본 경로 한 번만 쓴다',async t=>{
  const spy=t.mock.method(연결,'tryDecideChoice',good);
  for(const n of [2,19,20,22]){
    const cards=Array.from({length:n},(_,j)=>j?{...card(600+j),debate:{motion:'논제'}}:card(600));
    assert.deepEqual(await run([],cards),cards);
    assert.equal(spy.mock.callCount(),0);
  }
  const cards=Array.from({length:21},(_,j)=>j===0?보완카드(620):j===1?card(621):{...card(620+j),debate:{motion:'논제'}});
  const rows=[];await run(rows,cards);
  assert.equal(rows[0].route,'기본');assert.equal(rows[0].items.length,1);
  assert.equal(spy.mock.callCount(),1);
});
test('확신도 구간은 보류와 제외를 구별하고 대조에서만 일치를 세며 낮은 확신은 전환에 쓰지 않는다',async t=>{
  const rows=[],cards={};
  const cases=[['pass',.799,'pass'],['pass',.8,'filtered'],['pass',.8999,'pass'],['filtered',.95,'filtered'],['hold',.82,'pass'],['pass',.90,'pass']];
  const spy=t.mock.method(연결,'tryDecideChoice',good);
  for(const [j,[choice,confidence,verdict]] of cases.entries()){
    const c=card(700+j);cards[c.id]=c;
    spy.mock.mockImplementationOnce(req=>{const r=good(req);Object.assign(r.answers.c0,{choice,confidence});return r;});
    await run(rows,[c],{now:now-100+j});
    c.screen={by:'GPT',status:verdict};c.judgedSha=c.contentSha;
    c.triage.upper={original:true,by:'GPT',size:1,id:'b'+j};
    if(c.triage.reason==='audit')c.triage.match=true;
    대조갱신(rows,cards,now-80+j);
  }
  const s=state(rows);
  assert.deepEqual(s.구간.map(b=>[b.비교,b.일치,b.통과비교,b.통과일치,b.보류]),[[1,1,1,1,0],[2,1,2,1,1],[2,2,1,1,0]]);
  assert.equal(s.일치,1);assert.equal(s.오류,0);
  assert.equal(s.상태,'비교');
});
test('보류만 있으면 열 번 비교하거나 30일이 지나도 효과 부족으로 중단하지 않는다',async t=>{
  const rows=[],제어={};
  const spy=t.mock.method(연결,'tryDecideChoice',req=>{const r=good(req);r.answers.c0.choice='hold';return r;});
  for(let j=0;j<11;j++)await run(rows,[card(800+j)],{제어,now:now-100+j});
  assert.equal(spy.mock.callCount(),11);
  const s=비교상태(rows,기준,now,env,false,제어);
  assert.equal(s.상태,'비교');assert.equal(s.사유,'');
  assert.equal(s.경로[1].상태,'물량 관찰');
  const saved=JSON.parse(JSON.stringify(제어)),later=now+91*day;
  await run(이력읽기(rows,later),[card(832)],{제어:saved,now:later});
  assert.equal(spy.mock.callCount(),12);
  assert.equal(비교상태([],기준,later,env,false,saved).상태,'비교');
  const x=비교상태(rows.slice(0,1),기준,now+31*day,env,false,{});
  assert.equal(x.상태,'비교');
});

test('일반 소재의 보고 금액이 양수이면 자동 승인을 멈추고 다른 경로에도 유료 요청을 허용하지 않는다',async t=>{
  const {rows,spy}=await ready(t);
  const 제어={};
  spy.mock.mockImplementationOnce(req=>({...good(req),meter:{input:500,usd:.001,reportedUsd:.001}}));
  assert.equal((await run(rows,[card(850)],{제어})).length,1);
  const count=spy.mock.callCount();
  await run(rows,[보완카드(851)],{제어,now:now+2*day});
  assert.equal(spy.mock.callCount(),count);
  assert.equal(제어.기본.stop,'청구 감지');
});
test('85일에도 표본 부족이면 대조를 계속하고 버전을 구분한다',async t=>{
  const {rows}=await ready(t);
  const 제어={};
  const data=rows.slice(0,2);
  const s=비교상태(data,기준,now+83*day,env,false,제어);
  assert.equal(s.사유,'');assert.equal(s.상태,'비교');
  assert.equal(비교상태(data,'새 기준',now+83*day,env,false,제어).상태,'비교');
  const older=[{...data[0],version:'old'}];
  assert.equal(state(older).시도,0);
  assert.equal(state(older).구간[2].비교,0);
});
test('정규화한 주소가 같은 카드만 후보에서 빼고, 함께 수집한 다른 소재는 그대로 둔다',()=>{
  const a=card(887),b=card(888),before={...card(889),url:a.url.replace('https:','http:')};
  const candidates=소재후보([a,b],[a,b,before],[],now);
  assert.deepEqual(candidates.map(h=>h.c.id),[b.id]);
});
test('승인 후 보류와 대조를 포함한 최근 10회가 이득일 때만 자동 처리가 유지된다',async t=>{
  const {rows}=await ready(t);
  const sample=rows.at(-1),before=state(rows);
  for(let j=0;j<10;j++){
    const used=j%3===0;
    const row={...sample,run:'auto'+j,active:true,audit:false,used,ms:100,input:500,
      items:[{...sample.items[0],pass:used,applied:used,checked:null}],at:now-50+j};
    if(used)Object.assign(row,{referenceMs:1000,referenceInput:3400});
    rows.push(row);
  }
  assert.equal(state(rows).상태,'자동 적용');
  assert.equal(state(rows).순시간ms,before.순시간ms);
  assert.equal(state(rows).순입력,before.순입력);
  assert.equal(state(rows).순청구USD,before.순청구USD);
  for(const row of rows.slice(-10))row.input=1500;
  assert.equal(state(rows).사유,'순절감 없음');
});
test('매번 제어를 저장해도 열 번째가 자동 적용이면 그 즉시 최근 열 번의 비용을 확인한다',async t=>{
  const {rows,spy}=await ready(t);
  let 제어={};
  for(let j=0;j<10;j++){
    const time=now+j*1000;
    spy.mock.mockImplementationOnce(req=>{
      const result=good(req);
      if(j<9)result.answers.c0.choice='hold';
      else result.meter.input=8000;
      return result;
    });
    await run(rows,[card(900+j)],{제어,now:time});
    assert.equal(rows.at(-1).used,j===9);
    const s=비교상태(rows,기준,time,env,false,제어);
    assert.equal(s.상태,j===9?'자동 중단':'자동 적용');
    제어=JSON.parse(JSON.stringify(제어));
  }
  assert.equal(제어.기본.stop,'순절감 없음');
  assert.equal(rows.at(-1).referenceInput,12000);
  assert.equal(rows.slice(-10).reduce((sum,r)=>sum+r.input,0),12500);
});
test('승인 표본이 만료되거나 설정을 끈 기간이 길어도 무효과로 영구 중단하지 않는다',async t=>{
  const {rows}=await ready(t);
  const 제어={};
  assert.equal(비교상태(rows,기준,now,env,false,제어).상태,'자동 적용');
  const used={...rows[0],run:'only-used',at:now+day*80,used:true,active:true,audit:false,
    items:rows[0].items.map(i=>({...i,applied:true}))};
  assert.equal(비교상태([...rows,used],기준,now+91*day,env,false,제어).상태,'비교');
  assert.equal(비교상태([],기준,now+180*day,env,false,제어).상태,'비교');
  const single=[{...rows[0],items:[{...rows[0].items[0],pass:false,checked:null}]}];
  const pause={};
  const off={...env,SYNK_CONTENT_DECISION:'off'};
  for(const d of [0,40])assert.equal(비교상태(single,기준,now+d*day,off,false,pause).상태,'중지');
  assert.equal(비교상태(single,기준,now+41*day,env,false,pause).상태,'비교');
  assert.equal(비교상태(single,기준,now+72*day,env,false,pause).상태,'비교');
});
test('한 경로에 청구 감지가 있으면 승인 경로와 미사용 경로도 모두 중단으로 보고한다',async t=>{
  const {rows}=await ready(t);
  const 제어={};
  const charged={...rows[0],route:'제목',at:now,run:'charge',failed:true,charged:true};
  for(const d of [0,2,91]){
    const v=비교상태([...rows,charged],기준,now+d*day,env,false,제어);
    assert.equal(v.상태,'자동 중단');
    assert.ok(v.경로.every(r=>r.상태==='자동 중단'&&r.사유==='청구 감지'));
  }
});

// 판정이 끝난 일반 후보. 당시의 공개 자료와 별개로 정답과 이유는 질문에 들어가지 않는다.
const 원기준=fs.readFileSync(new URL('../tools/수집서버/조건표/content.md',import.meta.url),'utf8');
function 검토완료(c,old=false,rule=기준){
  const v={...c,section:'content',changedAt:at,firstSeenAt:at,judgedSha:c.contentSha,
    screen:{by:'GPT',at,status:'pass',reason:'판정자만 아는 정보'}};
  if(!old)v.triage={run:'prior',hash:분류지문(v),contentVersion:비교판(rule),upper:{original:true,by:'GPT',duplicate:false}};
  return v;
}
const after=(rows,all,opt={})=>사후대조({all,rows,cases:[],기준,env,now,...opt});
test('과거 GPT 결과를 질문에서 격리하고 비용만 차감하며 과거만으로 승인하거나 생략하지 않는다',async t=>{
  const spy=t.mock.method(연결,'tryDecideChoice',req=>{
    assert.doesNotMatch(JSON.stringify(req.questions),/판정자만|screen|triage|https|observed/);
    return good(req);
  });
  const all=Array.from({length:24},(_,j)=>검토완료(card(1001+j),true));
  const original=structuredClone(all),rows=[],제어={};
  for(let j=0;j<6;j++)await after(rows,all,{기준:원기준,now:now+j,제어});
  assert.equal(spy.mock.callCount(),3);assert.deepEqual(all,original);
  assert.ok(rows.every(r=>r.사후&&!r.used&&!r.tail));
  const s=비교상태(rows,원기준,now+10,env,false,제어);
  assert.equal(s.상태,'비교');assert.equal(s.과거건,20);assert.equal(s.과거일치,20);
  assert.equal(s.실시간회차,0);assert.equal(s.현장일치,0);assert.equal(s.확인일,0);
  assert.equal(s.순입력,-1500);assert.equal(s.검증묶음,0);assert.equal(s.적용,0);
  assert.equal(s.순시간ms,-s.사후ms);
  const 수집=수집검사({...사용집계({content:{}},now+10),일반소재:s},now+10);
  for(const k of ['사후건','사후ms','사후입력','과거건','현장일치','과거일치','실시간회차']){
    for(const [i,경로] of s.경로.entries())assert.equal(수집.일반소재.경로[i][k],경로[k]);
  }
  assert.match(효율문구({수집}),/과거 일치 20건/);
  assert.doesNotMatch(JSON.stringify(rows),/공연|https|판정자만/);
  const empty=[];await after(empty,all,{기준:원기준+' 새 조건'});assert.equal(empty.length,0);
});
test('실패한 사후 비교는 하루 뒤 한 번만 재시도하며 실패 비용과 확정 표본을 따로 센다',async t=>{
  const spy=t.mock.method(연결,'tryDecideChoice',()=>({ok:false,meter:{input:100}}));
  const all=[검토완료(card(1750))],rows=[];
  for(const d of [0,.5,1,2,3])await after(rows,all,{now:now+day*d});
  assert.equal(spy.mock.callCount(),2);
  assert.equal(state(rows,env,now+day*4).사후입력,200);
  assert.equal(state(rows,env,now+day*4).일치,0);
  const second=rows.slice(0,1);
  spy.mock.mockImplementation(good);
  await after(second,all,{now:now+day});
  await after(second,all,{now:now+day*2});
  assert.equal(second.length,2);assert.equal(state(second,env,now+day*2).일치,1);
  assert.equal(state(second,env,now+day*2).사후입력,600);
});

test('과거 날짜를 섞지 않고 72시간을 당시 기준으로 계산하며 이전 잘못된 비교의 비용과 한도는 보존한다',async t=>{
  const requests=[];
  t.mock.method(연결,'tryDecideChoice',req=>{requests.push(req);return good(req);});
  const all=[검토완료(card(1800)),검토완료(card(1801))];
  const yesterday=new Date(now-day).toISOString();
  Object.assign(all[1],{firstSeenAt:yesterday,changedAt:yesterday});
  all[1].screen.at=yesterday;
  const rows=[];
  await after(rows,all);
  assert.equal(rows[0].items.length,1);
  assert.equal(rows[0].asOf,'2026-12-18');
  delete rows[0].asOf;
  assert.equal(state(rows).일치,0);
  assert.equal(state(rows).응답,0);
  assert.equal(state(rows).이번수,1);
  assert.equal(state(rows).순입력,-500);
  for(const j of [1,2,3])await after(rows,all,{now:now+j});
  assert.deepEqual(rows.slice(1).map(r=>r.asOf),['2026-12-18','2026-12-17']);
  assert.match(requests[2].state,/2026년\s*12월\s*17일/);
  assert.equal(rows[2].at,now+2);
  const s=state(rows,env,now+3);
  assert.equal(s.일치,2);assert.equal(s.사후건,2);assert.equal(s.이번수,3);assert.equal(s.순입력,-1500);
});

test('신규 정답, 과거 통계, 새 경로를 섞지 않고 대조하며 한 판에 한 번만 센다',async t=>{
  const spy=t.mock.method(연결,'tryDecideChoice',good);
  const all=[검토완료(card(1100)),검토완료(보완카드(1101))],rows=[];
  await after(rows,all);await after(rows,all,{now:now+1});
  assert.deepEqual(rows.map(r=>r.route),['기본','근거']);
  await after(rows,[...all,검토완료({...card(1102),title:all[0].title})],{now:now+2});
  assert.equal(spy.mock.callCount(),2);
  const s=state(rows,env,now+2);
  assert.equal(s.일치,1);assert.equal(s.현장일치,1);assert.equal(s.과거일치,0);
  assert.equal(s.경로[1].현장일치,1);assert.equal(s.실시간회차,0);
  all[0].decision={status:'안 씀',decidedAt:at};
  대조갱신(rows,all,now+3);assert.equal(state(rows,env,now+3).번복,1);
});
test('새 검증은 민감 정보, 변경된 판정, 중복 실적과 불완전한 원본을 거른다',async t=>{
  const spy=t.mock.method(연결,'tryDecideChoice',good);
  for(const patch of [{decision:{status:'써 봄'}},{decisionConflict:true},{changedAt:new Date(now+1).toISOString()},
    {judgedSha:'old'},{screen:{by:'Muse',status:'pass',at}},{summary:'여권 정보'},{batch:'pending'},
    {firstSeenAt:new Date(now-day*91).toISOString()},{debate:{motion:'토론'}}]){
    await after([],[{...검토완료({...card(1200),...patch}),...patch}]);
  }
  const c=검토완료(card(1201));
  await after([],[c],{기준:'바뀐 조건'});await after([],[c],{env:{...env,SYNK_CONTENT_DECISION:'off'}});
  await after([],[{...c,title:'변경한 제목'}]);
  assert.equal(spy.mock.callCount(),0);
  const rows=[];c.triage.upper.duplicate=true;
  await after(rows,[c]);assert.equal(state(rows).오류,1);assert.equal(state(rows).일치,0);
  const paid=[];spy.mock.mockImplementationOnce(req=>({...good(req),meter:{input:500,usd:0,reportedUsd:.001}}));
  await after(paid,[c]);assert.ok(state(paid).경로.every(s=>s.사유==='청구 감지'));
});
test('하루 8회 이후 사후 검증을 쉬어도 실시간 비교가 가능하며 저빈도 경로가 차례를 받는다',async t=>{
  const spy=t.mock.method(연결,'tryDecideChoice',good);
  const rows=[];
  for(let j=0;j<10;j++)await after(rows,[검토완료(card(1500+j))],{now:now+j});
  assert.equal(rows.length,8);
  const fresh=j=>Array.from({length:21},(_,k)=>k===0?card(j):k===1?보완카드(j+1):{...card(j+k),debate:{motion:'보호'}});
  await run(rows,fresh(1600),{now:now+20});
  await run(rows,fresh(1700),{now:now+21,제어:관찰완료('근거')});
  assert.deepEqual(rows.slice(-2).map(r=>r.route),['기본','근거']);assert.equal(spy.mock.callCount(),10);
});
test('과거분을 30건에 보태도 신규 10건과 실제 절감 근거가 필요하며 검증 지출은 전환에 포함한다',async t=>{
  const {rows}=await ready(t);
  const data=structuredClone(rows);
  for(const [j,r] of data.entries()){
    if(j%10<3)continue;
    r.사후=true;r.asOf='2026-12-18';r.tail=0;r.items[0].legacy=true;r.items[0].tail=false;
  }
  let s=state(data);assert.equal(s.일치,30);assert.equal(s.현장일치,9);assert.equal(s.상태,'비교');
  data[3].items[0].legacy=false;
  s=state(data);assert.equal(s.상태,'자동 적용');assert.equal(s.검증묶음,9);
  data[3].input=400000;
  assert.equal(state(data).상태,'효과 확인');
  const control={};
  const noGain=rows.map(r=>({...r,input:15000}));
  assert.equal(비교상태(noGain,기준,now,env,false,control).상태,'자동 중단');
  assert.equal(비교상태([],기준,now+day*100,env,false,structuredClone(control)).상태,'자동 중단');
});
test('묶음 하나를 줄일 때 필요한 개수만 보내고 중복 의심은 정밀 검토에 남긴다',async t=>{
  const spy=t.mock.method(연결,'tryDecideChoice',good);
  const cards=Array.from({length:22},(_,j)=>card(5600+j));
  const rows=[];
  assert.equal((await run(rows,cards)).length,22);
  assert.equal(Object.keys(spy.mock.calls[0].arguments[0].questions).length,2);
  assert.equal(rows[0].items.length,2);
  const old={...card(6200),title:'듣기 실력은 늘었지만 입이 안 떨어지는 독학 고민'};
  const c={...card(6210),title:'한국어 영상이 들리는데 말하기가 막히는 이유'};
  assert.equal(소재후보([c],[c],[],now).length,1);
  await run([],[c],{all:[old,c]});
  assert.equal(spy.mock.callCount(),1);assert.equal(c.screen.status,'pending');
});
test('저빈도 경로는 세 날짜에 고유한 30건이 모이기 전까지 물량만 확인하고 오래된 표본은 버린다',async t=>{
  const spy=t.mock.method(연결,'tryDecideChoice',good),제어={},rows=[];
  for(let i=0;i<29;i++)await run(rows,[보완카드(6600+i)],{제어,now:now-(2-Math.floor(i/10))*day});
  await run(rows,[보완카드(6600)],{제어});
  assert.equal(spy.mock.callCount(),0);
  const status=time=>비교상태(rows,기준,time,env,false,제어).경로[1];
  assert.equal(status(now).관찰수,29);assert.equal(status(now).일치,0);
  await run(rows,[보완카드(6629)],{제어});
  assert.equal(spy.mock.callCount(),1);assert.equal(status(now).관찰중,false);
  assert.equal(status(now+90*day).관찰수,0);
  assert.doesNotMatch(JSON.stringify(제어),/공연|example/);
});
test('양쪽의 실제 금액이 완전하고 절감이 확인돼야 적용한다',async t=>{
  const {rows,spy}=await ready(t);
  for(const missing of [null,undefined,-1]){
    const data=structuredClone(rows);
    data[0].billedUsd=missing;
    assert.equal(state(data).상태,'효과 확인');
    assert.equal(state(data).순청구USD,null);
  }
  const old={...rows[0],at:now-10*day,run:'prior',사후:true,asOf:'2026-12-08',billedUsd:null,items:[{...rows[0].items[0],sample:'old',block:'old'}]};
  const recovered=state([old,...rows]);
  assert.equal(recovered.실액일치,30);assert.equal(recovered.상태,'자동 적용');
  assert.equal(recovered.순입력,state(rows).순입력-old.input);
  const zero=structuredClone(rows);
  zero.forEach(r=>r.items[0].billedUsd=0);
  assert.notEqual(state(zero).상태,'자동 적용');
  spy.mock.mockImplementationOnce(req=>({...good(req),meter:{input:10,usd:0}}));
  assert.equal((await run(rows,[card(7100)])).length,1);
  assert.equal(rows.at(-1).used,false);
});
test('다른 낱말로 표현한 같은 발음과 문법 고민은 분리하고 주제가 다른 글은 남긴다',()=>{
  for(const [a,b] of [['받침의 소리를 구별하기 어려운 발음 공부','종성 발음을 자꾸 혼동해요'],['문법을 외웠는데 활용이 안 돼요','암기한 어미를 문장에 적용하기 어렵네요']]){
    const c={...card(7301),title:a},d={...card(7302),title:b};
    assert.equal(소재후보([c],[c],[],now).length,1);
    assert.equal(소재후보([c],[c,d],[],now).length,0);
    assert.equal(소재후보([c],[c,{...d,title:'한국어를 배우고 싶은 이유'}],[],now).length,1);
  }
});
