import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { registerHostLease } from '../tools/판단예산발급.mjs';
import 모델 from '../tools/lib/판단모델.js';
import 운영 from '../tools/lib/판단운영.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { 선별돌리기 } from '../tools/수집서버/lib/선별.mjs';
import assert from 'node:assert/strict';
import { 분류 } from '../tools/수집서버/lib/공개분류.mjs';
import { 사용집계 } from '../tools/수집서버/lib/분류실적.mjs';
import { 수집검사, 적용대조 } from '../tools/lib/판단사용.mjs';
import { 월배정확인, 기기상한, 전체상한 } from '../tools/판단예산발급.mjs';
import 연결 from '../tools/lib/판단모델연결.js';

const now=Date.parse('2026-12-18T12:00:00+09:00'), at=new Date(now).toISOString();
const env={SYNK_ENABLE_GEMINI_DECISION:'1',SYNK_GEMINI_FREE_API_KEY:'test-key-gemini'};
function 카드(id,opt={}) {
  const url='https://news.example/'+id;
  return {id,title:id,summary:'독창적인 연출을 분석한 공개 영상',url,contentSha:id,screen:{status:'pending',at},
    facts:[{name:'관심',value:'좋아요 84개',sourceUrl:url,check:'확인됨'}],...opt};
}
const 실행=(cards,decide,extra={})=>분류({section:'content',cards,all:cards,criteria:'참고할 영상만 통과',now,env,decide,...extra});
const 결과=(...pairs)=>({ok:true,model:'gemini-decision-2',answers:Object.fromEntries(pairs.map(([choice,confidence],i)=>['c'+i,{type:'choice',choice,confidence}]))});
const 통과=()=>결과(['pass',0.90]);

test('섞인 묶음에서 분명한 선택만 저장하고 같은 버전은 다시 묻지 않는다',async()=>{
  const rows=['광고','여행','강연','파도','관광'].map(id=>카드(id));
  const 대기=await 실행(rows,({state,questions,provider})=>{
    assert.equal(provider,'gemini-decision');
    assert.doesNotMatch(JSON.stringify({state,questions}),/news\.example/);
    return 결과(['pass',0.90],['filtered',0.97],['hold',1],['filtered',0.96],['pass',0.89]);
  });
  assert.deepEqual(대기,rows.slice(2));
  assert.equal(rows[0].screen.by,'L1');
  assert.equal(rows[1].judgedSha,rows[1].contentSha);
  let calls=0;
  await 실행(rows,()=>{calls++;return 통과();});
  assert.equal(calls,0);
  rows[2].summary='공개 사례 추가';
  await 실행(대기,통과);
  assert.equal(rows[2].triage.reason,'applied');
});

test('개인 연락처와 사람 판단, 이전 유사 사례, 마감과 근거 없는 자료는 외부에 전송하지 않는다',async()=>{
  const rows=[카드('전시',{summary:'문의 a@example.com'}),카드('호수',{summary:'문의 010-0000-0000'}),
    카드('하늘',{decision:{status:'안 씀'}}),카드('기억',{deadline:'2026-12-21'}),카드('연출',{facts:[]}),
    ...['+82-10-1234-5678','+82 10-1234-5678','+82-2-1234-5678','＋８２１０１２３４５６７８'].map((summary,i)=>카드('연락'+i,{summary})),
    카드('배우 모집'),카드('부산 여행'),카드('주제',{batch:'old'}),카드('도시'),카드('도시 풍경')];
  let calls=0;
  const ret=await 실행(rows,()=>{calls++;return 통과();},{cases:[{title:'부산 여행 작품',note:'미공개'}]});
  assert.equal(calls,0);assert.deepEqual(ret,rows);
  await 실행([카드('다큐')],()=>{calls++;return 통과();},{section:'contest'});
  assert.equal(calls,0);
});

test('한도 때문에 묻지 않은 항목은 다음 회차에 분류한다',async()=>{
  const c=카드('거리');
  await 실행([c],통과,{limit:0});
  assert.equal(c.triage.reason,'limit');
  await 실행([c],통과);
  assert.equal(c.triage.reason,'applied');
});

test('콘텐츠만 전용 Snap으로 보내고 불일치와 장애 때 기존 정밀 판정을 유지한다',async()=>{
  const opt={snapKey:'test-key-snap-public-classifier'};
  const c=카드('공연',{summary:'2026-12-18 공개된 무대'});
  await 실행([c],({provider,apiKey,strictChoice})=>{
    assert.equal(provider,'snap');assert.equal(apiKey,opt.snapKey);assert.equal(strictChoice,true);
    return {...통과(),model:'subq-snap-1.3'};
  },opt);
  assert.equal(c.triage.model,'subq-snap-1.3');
  const info=카드('실습');info.officialUrl=info.url;
  await 실행([info],통과,{...opt,section:'info'});
  assert.equal(info.triage.model,'gemini-decision-2');
  for(const decide of [통과,()=>{throw Error('down');},()=>({...결과(['pass',1.1]),model:'subq-snap-1.3'})]){
    const row=카드('유리');
    assert.equal((await 실행([row],decide,opt)).length,1);
    assert.equal(row.triage.reason,'unavailable');
  }
  const changed=카드('기사');
  await 실행([changed],()=>{changed.facts[0].check='인용 없음';return 통과();});
  assert.equal(changed.triage.reason,'changed');
  for(const override of [{SYNK_DECISION_MODEL:'off'},{SYNK_ENABLE_GEMINI_DECISION:'0'},{SYNK_GEMINI_FREE_EXPIRES_KST:'2025-01-01'}]) {
    assert.equal((await 실행([카드('산책')],통과,{env:{...env,...override}})).length,1);
  }
});

test('실적은 자동 판정과 직접 사용을 구분하며 변경과 기한을 검사한다',async()=>{
  const rows=['뉴스','축제','기술','교양','가족'].map(id=>카드(id));
  await 실행(rows,()=>결과(['pass',1],['pass',1],['filtered',1],['pass',1],['hold',1]));
  rows[0].decision={status:'써 봄',decidedAt:at,note:'비공개'};
  rows[1].decision={status:'써 볼 것',decidedAt:at};
  rows[2].decision={status:'보류',decidedAt:at}; rows[2].revivedAt=at; rows[2].screen={by:'사람',status:'pass',at};
  rows[3].contentSha='updated';
  rows[4].screen={by:'GPT',status:'pass',at}; rows[4].judgedSha=rows[4].contentSha;
  const 집계=사용집계({content:rows},now);
  const s=수집검사(집계,now);
  assert.equal(s.직접사용,1);assert.equal(s.사용예정,1);assert.equal(s.판단변경,1);
  assert.equal(s.자동,3);assert.equal(s.정밀,1);assert.equal(s.불확실,1);assert.equal(s.분류비율,0.75);
  assert.doesNotMatch(JSON.stringify(집계),/비공개|뉴스/);
  assert.equal(사용집계({content:rows},now+14*86400000).전체.자동,0);
  assert.throws(()=>수집검사(집계,now+3600000),/STALE/);
  집계.전체.자동++; assert.throws(()=>수집검사(집계,now),/TOTAL/);
});

test('조회와 파일 후보와 실제 채택을 따로 세며 같은 추천 재조회는 한 번만 센다',()=>{
  const codes=['a','b','c','d'].map(x=>x.repeat(16));
  const list=codes.map((코드,i)=>({id:'job',코드,처음:10,상태:i<2?'적용':'적용 미확인',커밋시각:i===0?20:12}));
  const 대조=대상=>({상태:'확인',후보:new Map(대상.map(x=>['job/'+x.코드,'sha']))});
  const r=적용대조(list,[{ms:8,codes},{ms:15,codes:codes.slice(0,3)},{ms:23,codes:codes.slice(0,2)}],25,대조);
  assert.equal(r.조회,3);assert.equal(r.확인,2);assert.equal(r.표식과파일일치,1);assert.equal(r.조회후확인,1);
  assert.equal(r.확인비율,1/3);
  assert.equal(적용대조(list,null,25,대조).조회,null);
});

test('편지함에서 저장한 확정 건만 집계하고 재실행 때 정밀 판정에 섞지 않는다',async t=>{
  const 뿌리=fs.mkdtempSync(path.join(os.tmpdir(),'synk-decision-'));
  t.after(()=>fs.rmSync(뿌리,{recursive:true,force:true}));
  const dir=path.join(뿌리,'inbox','grok');
  fs.mkdirSync(dir,{recursive:true});
  const quote='온라인 공연 좋아요 84개';
  const slot=new Date('2026-12-18T06:30:00+09:00').toISOString();
  const cards=['음악','미술'].map((title,i)=>{
    const url='https://social.synk-qa.kr/p/'+i;
    return {title,url,officialUrl:null,organizer:'lab-en',round:null,deadline:null,aiClause:null,
      summary:'오늘 공개된 공연',eligibility:null,whyUs:'새 영상 소재',facts:[{name:'반응',value:quote,sourceUrl:url,quote}]};
  });
  fs.writeFileSync(path.join(dir,'content-grok-0630-20261218T0630-abcd.json'),JSON.stringify({
    schema:'synk-collect-raw/v1',job:'content-grok-0630',section:'content',who:'grok',model:'grok',
    slot,startedAt:slot,finishedAt:at,promptSha:null,status:'ok',code:null,text:'공개 공연',cards,redacted:0,usage:null,
  }));
  let calls=0;
  const opt={뿌리,지금:()=>now,설정:{},근거읽기:async url=>({됨:true,끝주소:url,글:'<html><body><p>'+quote+'</p><p>'+'신작 공연 영상 '.repeat(50)+'</p></body></html>'}),
    공개분류:{env,decide:()=>{calls++;return 결과(['pass',0.99],['hold',1]);}}};
  const r=await 선별돌리기(opt);
  assert.equal(r.새카드,2);assert.equal(r.묶음.length,1);
  const read=(...p)=>JSON.parse(fs.readFileSync(path.join(뿌리,...p),'utf8'));
  const batch=read('judge','pending',fs.readdirSync(path.join(뿌리,'judge','pending'))[0]);
  assert.equal(batch.cards.length,1);assert.equal(batch.triaged,true);
  assert.equal((await 선별돌리기(opt)).묶음.length,0);
  assert.equal(fs.existsSync(path.join(뿌리,'exports','decision-usage.json')),false);
  const summary=read('decision-usage.json').전체;
  assert.equal(summary.자동,1);assert.equal(summary.대기,1);assert.equal(calls,1);
});

test('격리한 기기의 월 50달러 발급, 증액 거절, 다음 달 배정과 기존 소액 보존',t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'synk-lease-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const body=`
    import assert from 'node:assert/strict';
    import os from 'node:os';
    import 운영 from './tools/lib/판단운영.js';
    import * as ledger from './tools/판단예산발급.mjs';
    os.homedir=()=>process.argv[1];
    운영.운영자리=()=> 'collect';
    assert.equal(ledger.월배정확인().hostCapUsd,50);
    assert.equal(ledger.월배정확인().hostCapUsd,50);
    assert.throws(()=>ledger.registerHostLease({hostCapUsd:0.01,machineUuid:'fafafafa-aaaa-4aaa-aaaa-aaaaaaaaaaaa'}),{code:'BUDGET_CAP_EXCEEDED'});
    assert.equal(ledger.inspectDecisionBudget().monthlyCapUsd,50);
    const time=Date.now();
    Date.now=()=>time+33*86400000;
    운영.운영자리=()=> 'pc';
    ledger.registerHostLease({hostCapUsd:0.25});
    assert.equal(ledger.월배정확인().hostCapUsd,0.25);
    Date.now=()=>time+65*86400000;
    assert.equal(ledger.월배정확인().hostCapUsd,50);
  `;
  const clean={...process.env};
  delete clean.NODE_TEST_CONTEXT;delete clean.SYNK_DECISION_STATE_DIR;
  execFileSync(process.execPath,['--input-type=module','-e',body,root],{env:clean,cwd:new URL('../',import.meta.url),windowsHide:true});
});

test('두 공급자의 응답 해석과 모델명, 확률 오류 시 거절을 실제 연결기로 검사한다',async t=>{
  const stateDir=fs.mkdtempSync(path.join(os.tmpdir(),'synk-choice-'));
  t.after(()=>fs.rmSync(stateDir,{recursive:true,force:true}));
  registerHostLease({stateDir,hostCapUsd:1});
  const prev=process.env.SYNK_ENABLE_GEMINI_DECISION;
  t.after(()=>{if(prev===undefined) delete process.env.SYNK_ENABLE_GEMINI_DECISION;else process.env.SYNK_ENABLE_GEMINI_DECISION=prev;});
  process.env.SYNK_ENABLE_GEMINI_DECISION='1';
  const check=async(snap,probs)=>{
    const k=카드('예술');
    await 실행([k],input=>모델.decideChoice({...input,stateDir,fetchImpl:async()=>Response.json({
      answers:{[snap?'c0':'q0']:{type:'choice',choice:snap?'pass':'v0',confidence:0.99,
        probabilities:Object.fromEntries((snap?['pass','filtered','hold']:['v0','v1','v2']).map((x,i)=>[x,probs[i]]))}},
      usage:{input_tokens:150,output_tokens:0,total_input_tokens:150}
    })}),{snapKey:snap?'test-key-snap-public-classifier':null});
    return k.triage;
  };
  for(const snap of [true,false]) {
    assert.equal((await check(snap,[0.95,0.02,0.03])).model,snap?'subq-snap-1.3':'gemini-decision-2');
    for(const p of [[0.1,0.8,0.1],[0.4,0.2,0.1],[1,0]]) assert.equal((await check(snap,p)).reason,'unavailable');
  }
});

test('운영 PC의 공개 광고만 자동 처리하고 애매한 응답과 연락처는 기존 경로를 유지한다',async t=>{
  t.mock.method(운영,'운영자리',()=> 'pc');
  t.mock.method(운영,'무료사용',(_,role)=>role==='공개마케팅분류');
  let n=0;
  t.mock.method(연결,'tryDecideYesNoBatch',async({questions,allowPaid})=>{
    n++;
    assert.equal(allowPaid,false);
    return {ok:true,answers:Object.fromEntries(Object.keys(questions).map(k=>[k,{noul:n===1?0.05:0.7}]))};
  });
  const {나누기}=await import('../tools/업종브리핑/나누기.js');
  const 캐시={};
  const opt={종류:'광고',설정:{업종:'패션'},캐시,항목:['가을 패션','새 코트','a@example.com'].map((글,i)=>({글,키:String(i)})),보내기:async()=>{throw Error('no network');}};
  const r=await 나누기(opt);
  assert.equal(n,2);assert.deepEqual(r.표['0'],['기타']);assert.deepEqual(r.낱말로,['1','2']);
  await 나누기({...opt,항목:opt.항목.slice(0,1)});assert.equal(n,2);
  await 나누기({...opt,설정:{판단모델사용:false},캐시:{}});assert.equal(n,2);
});

test('기기 배정 총액과 Jev 공개 전용 허용 및 무료 전용 지시',()=>{
  assert.equal(기기상한.pc+기기상한.collect,전체상한);assert.equal(전체상한,100);
  assert.equal(월배정확인(),null);
  const env={SYNK_JEV_PAID_VERIFIED:'1',TYPESAFE_API_KEY:'test-key-typesafe'};
  assert.equal(연결.resolveDecisionRoute({env,provider:'jev',allowPaid:true}).provider,'jev');
  assert.equal(연결.resolveDecisionRoute({env,provider:'jev'}).available,false);
  assert.equal(연결.resolveDecisionRoute({env,provider:'jev',allowPaid:false}).available,false);
  assert.equal(연결.resolveDecisionRoute({env,provider:'jev',dataClass:연결.SENSITIVE}).available,false);
});
