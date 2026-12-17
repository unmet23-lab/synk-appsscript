import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { 단서추가, 기획목표, 질문만들기, 권고, 판단요약 } from '../tools/lib/오리진판단.mjs';
import { 결정, 응답확인 } from '../tools/lib/오리진Decision2.mjs';
import { 일일판단, 기록조회, 대조, 작업판단, 작업판단묶음 } from '../tools/lib/오리진판단기록.mjs';
import { 상세글, 판단글 } from '../tools/lib/개선점검.mjs';

const ms = Date.parse('2026-12-16T23:59:59+09:00');
const id = '261216-TEST-do-not-send';
const 원본 = '261206-ACADEMY-site-doors-to-try-screens';
function 만들기() {
  const 이력 = new Map();
  for (const key of ['a','b']) {
    const v = { 유형:new Map([['날짜와 시각',1]]) };
    단서추가(v,'날짜와 시각','자정, do-not-send');
    이력.set(key,v);
  }
  단서추가(이력.get('a'),'날짜와 시각','미래 시각');
  단서추가(이력.get('a'),'날짜와 시각','미래 시각');
  const 분석 = {
    변화:{현재자료:'정상',유형별:[{유형:'날짜와 시각',현재:{같은유형:[]}}]},
    예정:[{id,확인:[{유형:'중복 처리',시험:'do-not-send'},{유형:'날짜와 시각',과거작업:2},{유형:'do-not-send'}],
      사례:[{id:'261210-ACADEMY-topik-mock-doors'},{id:원본,방법:'do-not-send'},{id:'do-not-send'}]}],
  };
  const 목표 = 기획목표([{id,제목:'날짜 do-not-send',절:new Map([['한 문장',{시작:0,끝:1}]]),
    줄들:[{글:'검색 후 체험으로 do-not-send user@example.org'}]}]);
  const 문항 = 질문만들기(분석,이력,목표);
  return { 분석, 이력, 목표, 문항 };
}
const 성공 = q => ({ ok:true, 입력토큰:120, 답:q.map(x=>({ 선택:x.구분==='원인'?'v0':'v1',신뢰도:0.8 })) });
function 모의(t, 호출 = 성공) {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(),'origin-choice-'));
  t.after(()=>fs.rmSync(폴더,{recursive:true,force:true}));
  return { 폴더,호출 };
}

test('세 판단은 원문과 식별자를 제외하고 기존 통과 후보 안에서만 고른다',()=>{
  const { 문항 }=만들기();
  assert.deepEqual(문항.map(x=>x.구분),['원인','개선','사례']);
  assert.match(문항[2].instructions,/방문 후 체험/);
  assert.doesNotMatch(JSON.stringify(문항.map(({instructions,criteria})=>({instructions,criteria}))),/do-not-send|example.org|261206/);
  assert.equal(문항[0].후보[1].건수,1);
  assert.equal(권고(문항[0],{선택:'v1',신뢰도:1}).결과,'단서 부족');
  assert.equal(권고(문항[2],{선택:'v1',신뢰도:0.7}).선택,원본);
  assert.throws(()=>권고(문항[1],{선택:'v2',신뢰도:1}));
});

test('누락을, 두 번째, 두 번 째를 다른 유형의 근거로 쓰지 않는다',()=>{
  const v={};
  단서추가(v,'경합과 중단','원자적 저장 중단으로 인한 누락을 살핀다.');
  단서추가(v,'중복 처리','두 번째 인자');
  단서추가(v,'응답 지연','두 번 째 인자');
  assert.equal(v.단서.size,1);
  assert.match([...v.단서][0],/중단/);
});

test('실제 작업수와 기존 첫 후보를 비교한다. 적게 나타난 단서는 채택하지 않는다',()=>{
  const {분석,목표,이력}=만들기();
  for(let i=0;i<8;i++) {
    const v={유형:new Map([['날짜와 시각',1]])};
    단서추가(v,'날짜와 시각',i<2?'미래 시각 및 자정':'자정');
    이력.set(i,v);
  }
  분석.예정[0].사례.unshift({id:'다른후보'});
  const q=질문만들기(분석,이력,목표);
  assert.match(q[0].criteria.v0,/10건/);
  assert.match(q[0].criteria.v1,/3건/);
  assert.equal(권고(q[0],{선택:'v1',신뢰도:0.99}).결과,'단서 부족');
  assert.equal(권고(q[2],{선택:'v0',신뢰도:0.9}).우선순위변경,true);
});

test('과거 자료가 불완전하거나 관련 작업이 하나이면 공통 원인으로 올리지 않는다',()=>{
  const {분석,목표,이력}=만들기();
  분석.변화.현재자료='일부 제외';
  assert.equal(질문만들기(분석,이력,목표).length,2);
  분석.변화.현재자료='정상'; 이력.delete('b');
  assert.equal(질문만들기(분석,이력,목표).length,2);
});

test('모델의 보류, 낮은 확신과 추천을 구분하고 우선순위만 비교한다',()=>{
  const {문항}=만들기(), 원래=structuredClone(문항);
  const 목록=문항.map((x,i)=>권고(x,{선택:i===0?'hold':'v1',신뢰도:i===1?0.69:0.9}));
  assert.deepEqual(목록.map(x=>x.결과),['보류','낮은 확신','제안']);
  assert.equal(목록[1].선택,undefined);
  assert.equal(판단요약(목록).사례.우선순위변경,1);
  assert.deepEqual(문항,원래);
  const 글=상세글({판단:{목록},효과:{비교:[],상태:'미확인'}}).join(' ');
  assert.match(글,/먼저 볼 사례/); assert.doesNotMatch(글,/원인 후보/);
});

test('한국 날짜별 한 번만 호출하고 조회는 읽기만 한다. 중복 실행과 시험 경로를 격리한다',async t=>{
  const {문항}=만들기(); let n=0;
  const 설정=모의(t,async q=>{ n++; await new Promise(r=>setTimeout(r,10));return 성공(q); });
  assert.equal((await 일일판단(문항,ms,false,설정)).상태,'조회 전');
  assert.deepEqual(fs.readdirSync(설정.폴더),[]);
  await Promise.all([일일판단(문항,ms,true,설정),일일판단(문항,ms,true,설정)]);
  const r=await 일일판단(문항,ms,true,설정);
  assert.equal(n,1);assert.equal(r.목록.length,3);
  assert.equal((await 일일판단(문항,ms,true)).상태,'조회 전');
  await 일일판단(문항,ms+1000,true,설정);assert.equal(n,2);
  assert.equal(기록조회(ms+1000,설정).성공일,2);
  assert.equal(기록조회(ms+14*86400000,설정).성공일,1);
});

test('작업 목표나 사례가 달라지면 이전 추천을 표시하지 않고 당시 내역만 보존한다',async t=>{
  const {분석,목표,이력,문항}=만들기(),설정=모의(t);
  await 일일판단(문항,ms,true,설정);
  분석.예정[0].사례.reverse();목표.set(id,'집계');
  const r=await 일일판단(질문만들기(분석,이력,목표),ms,false,설정);
  assert.equal(r.상태,'일부 변경');assert.deepEqual(r.목록.map(x=>x.구분),['원인']);
  assert.match(판단글(r),/3건 중 2건/);
  assert.doesNotMatch(판단글(r),/0건/);
  const 모두=await 일일판단(질문만들기(분석,new Map(),목표),ms,false,설정);
  assert.equal(모두.상태,'일치 없음');
  assert.match(판단글(모두),/기존 기준/);
  assert.equal(기록조회(ms,설정).일별.at(-1).목록.length,3);
});

test('기획에서 구현으로 넘어가도 같은 작업의 오늘 시험과 사례만 이어서 본다',async t=>{
  const {분석,목표,문항}=만들기(),설정=모의(t);
  await 일일판단(문항,ms,true,설정);
  const [결과]=분석.예정.splice(0);
  const 장={id,제목:목표.get(id),절:new Map(),머리:{상태:'만드는중'}};
  const 읽기=()=>작업판단(장,결과,분석,ms,설정);
  assert.deepEqual((await 읽기()).map(x=>x.구분),['개선','사례']);
  장.제목='다른 목표 집계';assert.deepEqual(await 읽기(),[]);
  장.제목=목표.get(id);장.머리.상태='반영됨';assert.deepEqual(await 읽기(),[]);
});

test('한 보고에 한 번 읽고 후보를 다시 확인한다. 다음 보고와 한국 날짜 사이에 추천을 남기지 않는다',async t=>{
  const {분석,목표,문항}=만들기(),설정=모의(t);
  const 장={id,제목:목표.get(id),절:new Map(),머리:{상태:'만드는중'}};
  const [결과]=분석.예정;
  const 빈조회=작업판단묶음(ms,설정);
  await 일일판단(문항,ms,true,설정);
  const 단건=await 작업판단(장,결과,분석,ms,설정);
  assert.equal(단건.length,2);
  const 조회=작업판단묶음(ms,설정);
  assert.deepEqual(빈조회(장,결과,분석),[]);
  assert.deepEqual(조회(장,결과,분석),단건);
  assert.deepEqual(조회({...장,제목:'집계'},결과,분석),[]);
  assert.deepEqual(조회({...장,머리:{상태:'반영됨'}},결과,분석),[]);
  assert.deepEqual(작업판단묶음(ms+1000,설정)(장,결과,분석),[]);
  fs.writeFileSync(path.join(설정.폴더,'2026-12-16.json'),'{');
  assert.deepEqual(조회(장,결과,분석),단건);
  assert.throws(()=>작업판단묶음(ms,설정),SyntaxError);
});

test('오류는 기존 판정을 유지하고 손상된 기록과 잘못된 선택은 배제한다',async t=>{
  const {문항}=만들기(),설정=모의(t,()=>({ok:false,reason:'no_provider_configured'}));
  assert.equal((await 일일판단(문항,ms,true,설정)).상태,'기존 기준 유지');
  fs.writeFileSync(path.join(설정.폴더,'2026-12-16.json'),'{');
  assert.equal((await 일일판단(문항,ms,true,설정)).목록.length,0);
  assert.equal(기록조회(ms,설정).일별.at(-1).상태,'읽기 실패');
  assert.throws(()=>대조(문항,{상태:'성공',답:[{키:문항[0].키,선택:'오류',신뢰도:1}]}));
});

function 통신(status=200) {
  const 기록=[];
  const ledger={
    reserveDecisionBudget(r){ 기록.push(['예약',r.provider,r.worstCaseUsd]);return {token:'fake',reservedWorstCaseUsd:r.worstCaseUsd}; },
    markDecisionBudgetDispatched(){ 기록.push(['요청']); },
    cancelDecisionBudget(r){기록.push(['취소',r.beforeSend]);},
    haltDecisionCircuit(){기록.push(['중지']);},
    settleDecisionBudget(r){ 기록.push(['정산',r.actualUsd]);return {}; },
  };
  const env={ SYNK_GEMINI_FREE_API_KEY:'test-key-free', SYNK_GEMINI_FREE_EXPIRES_KST:'2099-01-01' };
  const fetch=async (url,o)=>{
    기록.push(['통신',url,o]);
    const answers=Object.fromEntries(Object.keys(JSON.parse(o.body).questions).map(k=>[k,{type:'choice',choice:'v0',confidence:0.9,probabilities:{v0:0.9,v1:0.08,hold:0.02}}]));
    return {ok:status===200,status,url,json:async()=>({answers,usage:{total_input_tokens:120}})};
  };
  return {기록,ledger,env,fetch};
}

test('전용 API로 세 문항을 묶고 기존 예산과 무료 경로를 지킨다',async()=>{
  const a=통신();const r=await 결정(만들기().문항,a);
  assert.equal(r.ok,true); assert.equal(r.답.length,3);
  assert.deepEqual(a.기록.map(x=>x[0]),['예약','요청','통신','정산']);
  const [,주소,설정]=a.기록[2];
  assert.equal(주소,'https://generativelanguage.googleapis.com/v1beta/decisions');
  assert.equal(JSON.parse(설정.body).model,'gemini-decision-2');
  assert.doesNotMatch(설정.body,/test-key|do-not-send|example.org|261206/);
  assert.equal(설정.redirect,'error');
  assert.ok(a.기록[3][1]<a.기록[0][2]);
});

test('꺼짐, 만료, 유료 전용, 민감한 문항은 외부 호출하지 않는다',async()=>{
  for (const x of [{SYNK_GEMINI_FREE_EXPIRES_KST:'2001-01-01'}, {SYNK_ORIGIN_DECISION:'off'},
    {SYNK_ENABLE_GEMINI_DECISION:'0'}, {SYNK_DECISION_MODEL:'off'}, {SYNK_DECISION_PROVIDER:'snap'},
    {SYNK_GEMINI_FREE_API_KEY:'',GEMINI_KEY_PATH_FREE:'missing-not-found',GEMINI_API_KEY:'paid-only'}]) {
    const a=통신();Object.assign(a.env,x);
    assert.equal((await 결정(만들기().문항,a)).ok,false);assert.equal(a.기록.length,0);
  }
  const a=통신(),{문항}=만들기();문항[0].instructions='user@example.org';
  assert.equal((await 결정(문항,a)).ok,false);assert.equal(a.기록.length,0);
});

test('429 응답은 한도를 중지하고 재호출이나 다른 유료 공급자 전환을 하지 않는다',async()=>{
  const a=통신(429);const r=await 결정(만들기().문항,a);
  assert.equal(r.ok,false);assert.deepEqual(a.기록.map(x=>x[0]),['예약','요청','통신','중지','정산']);
  assert.equal(a.기록.at(-1)[1],a.기록[0][2]);
});

test('중지 정산이 원래의 402 원인을 가리지 않는다',async()=>{
  const a=통신(402);a.ledger.settleDecisionBudget=()=>({halted:true});
  assert.equal((await 결정(만들기().문항,a)).reason,'DECISION_HTTP_402');
});

test('잘못된 과대 토큰 수는 회로를 멈추고 예약액까지만 기록한다',async()=>{
  const a=통신();
  a.fetch=async url=>({ok:true,status:200,url,json:async()=>({usage:{total_input_tokens:Number.MAX_SAFE_INTEGER}})});
  const r=await 결정(만들기().문항,a);
  assert.equal(r.reason,'TOKEN_LIMIT');
  assert.deepEqual(a.기록.slice(-2),[['중지'],['정산',a.기록[0][2]]]);
});

test('별도 자료를 쓰는 환경에서는 기록 조회도 운영 자료를 읽지 않는다',()=>{
  const r=spawnSync(process.execPath,[fileURLToPath(new URL('../tools/오리진성과보고.mjs',import.meta.url)),'--판단기록'],
    {encoding:'utf8',env:{...process.env,SYNK_ORIGIN_BOARD_DIR:'mock'}});
  assert.equal(r.status,1);
  assert.deepEqual(JSON.parse(r.stdout),{상태:'기준 자료 확인 필요'});
});

test('전송 표시가 실패하면 보내지 않고 예산 예약을 취소한다',async()=>{
  const a=통신();a.ledger.markDecisionBudgetDispatched=()=>{throw Error('상태 변경 불가');};
  const r=await 결정(만들기().문항,a);
  assert.equal(r.ok,false);assert.equal(a.기록.length,2);assert.deepEqual(a.기록[1],['취소',true]);
});

test('정산에서 중지 신호가 오면 성공한 응답도 채택하지 않는다',async()=>{
  const a=통신();a.ledger.settleDecisionBudget=()=>({halted:true});
  const r=await 결정(만들기().문항,a);
  assert.equal(r.ok,false);assert.equal(r.reason,'DECISION_CIRCUIT_HALTED');assert.equal(r.답,undefined);
});

test('전송 뒤 통신 실패나 사용량 누락이 있으면 최대액으로 정산한다',async()=>{
  for(const 실패 of ['통신','사용량']) {
    const a=통신();
    a.fetch=async url=>{
      if(실패==='통신') throw Error('timeout');
      return {ok:true,url,status:200,json:async()=>({})};
    };
    assert.equal((await 결정(만들기().문항,a)).ok,false);
    assert.deepEqual(a.기록.at(-1),['정산',a.기록[0][2]]);
  }
});

test('누락, 미등록 선택지, 확률 합계 오류, 선택 확률 역전, 신뢰도 범위 이탈은 거부한다',()=>{
  const q={a:{criteria:{yes:'yes',no:'no'}}};
  const ok={type:'choice',choice:'yes',probabilities:{yes:0.9,no:0.1},confidence:0.7};
  for (const a of [null,{...ok,choice:'bad'},{...ok,probabilities:{yes:1,no:1}},
    {...ok,probabilities:{yes:0.1,no:0.9}},{...ok,confidence:1.1}])
    assert.throws(()=>응답확인({answers:{a}},q));
  assert.throws(()=>응답확인({answers:{}},q));
});
