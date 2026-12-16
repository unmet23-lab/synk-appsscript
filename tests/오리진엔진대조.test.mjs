import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import bridge from '../tools/lib/판단모델연결.js';
import { 대조SQL,자체대조,점검문항,후속선택,후속정리,관련점검 } from '../tools/lib/오리진엔진대조.mjs';
import { 엔진현황,엔진이력,엔진글 } from '../tools/lib/오리진엔진기록.mjs';

const ms=Date.parse('2026-12-16T14:59:59Z');
const examples=[
  ['taste',{horizon:'AD_WATCH_72H'},'poor'],
  ['fluency',{lang:'mn',totalLines:12,l0FailedCount:3},'needs_review'],
  ['motif',{totalDecisions:0,droppedCount:0},'idle_no_proposal'],
  ['guard',{truncated:false,findingCount:1},'weakened'],
].map(([family,features,outcome])=>({family,features,outcome,n:5,total:5,variant:0}));
const off=async()=>({ok:false});
const select=async q=>({ok:true,model:'gemini-decision-2',inputTokens:150,
  answers:Object.fromEntries(Object.keys(q).map(k=>[k,{type:'choice',choice:'focus',confidence:0.93}]))});
const raw={read:async()=>({rows:examples,engines:[]}),local:off,choose:select};
function fixture(t){
  const dir=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'origin-engines-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return {...raw,dir};
}

test('읽기 전용 대조에서 원문, 사용자 자료와 자체 예측은 제외한다',()=>{
  assert.match(대조SQL,/actor_scope='SYSTEM_INTERNAL'.*synk_user_id is null.*SCRUBBED_VERIFIED/);
  assert.match(대조SQL,/sovereign_model_id is null/);
  assert.match(대조SQL,/created_at > now\(\)-interval '7 days'/);
  assert.doesNotMatch(대조SQL,/\b(insert|update|delete|drop|call|copy)\b/i);
  assert.doesNotMatch(대조SQL,/postKey|diffDigest|human_final_payload/);
});

test('네 업무의 실제 로컬 실행기로 검증된 규칙을 호출하고 불일치만 외부 추천보다 먼저 처리한다',async()=>{
  const calls=[];
  const local=async input=>{
    calls.push(input);
    assert.equal(input.provider,'synk-sovereign');
    assert.equal(input.allowPaid,false);
    assert.equal(input.dataClass,bridge.SENSITIVE);
    const {task}=input.state;
    const prefix=bridge.sovereignPrefixOf(task);
    const key=bridge.sovereignInput(task,input.state,'choice',input.questions.decision.criteria);
    const label=prefix==='guard'?'clean':examples.find(x=>x.family===prefix).outcome;
    const pack={schema:'synk-sovereign-pack/v1',mode:'ACTIVE',promotable:true,rules:[
      {...key,promotable:true,outcome:'GRADUATED',label,confidence:0.98}]};
    const manifest={schema:'synk-sovereign-manifest/v1',syncedAt:ms,models:[
      {engine_family:bridge.sovereignFamilies[prefix],role:key.engine,task_role:prefix,
        model_id:prefix+'-pack-v1',effective_retrain_due_at:null,
        artifact_sha256:createHash('sha256').update(JSON.stringify(pack)).digest('hex')}]};
    const route=()=>bridge.tryDecideChoice({...input,nowMs:ms,sovereignManifest:manifest,sovereignPack:pack});
    const ok=await route();
    assert.equal(ok.ok,true);
    manifest.syncedAt=ms-86400001;
    assert.equal((await route()).ok,false);
    return ok;
  };
  const rows=await 자체대조(examples,local);
  assert.equal(calls.length,4);
  assert.deepEqual(rows.map(x=>x.적용가능),[5,5,5,5]);
  assert.deepEqual(rows.map(x=>x.다른판정),[0,0,0,5]);
  assert.deepEqual(rows[3].재현조건,[{구간:{truncated:false,findingCount:1},자체:'clean',기존:'weakened',건수:5}]);
  const q=점검문항(rows);
  assert.equal(q.guard,undefined);
  assert.equal(후속정리(rows,await select(q))[3].판단,'자체 대조');
});

test('같은 조건은 한 번 대조하고 갈린 결과를 보존하며 입력값은 공개 질문에 넣지 않는다',async()=>{
  const a={...examples[1],total:10,n:7};
  let calls=0;
  const rows=await 자체대조([a,{...a,n:3,outcome:'all_pass'}],async()=>{calls++;return off();});
  assert.equal(calls,1);
  assert.equal(rows[1].결과갈림,1);
  assert.equal(rows[1].중점확인,7);
  const q=점검문항(rows);
  assert.deepEqual(Object.keys(q),['fluency']);
  assert.ok(q.fluency.criteria.split);
  assert.doesNotMatch(JSON.stringify(q),/totalLines|l0FailedCount|needs_review|\bmn\b|prefilter|\b12\b/);
  assert.equal((await 후속선택(q)).ok,false);
});

test('잘못된 수치, 누락된 입력, 알 수 없는 답과 낮은 확신은 추천에 쓰지 않는다',async()=>{
  for(const row of [{...examples[0],n:0},{...examples[0],n:10}])await assert.rejects(자체대조([row],off));
  for (const patch of [{features:{lang:'bad@example.org'}},{variant:3},{features:{}},{outcome:'not-a-token'}]){
    const rs=await 자체대조([{...examples[1],...patch}],async()=>assert.fail());
    assert.deepEqual(점검문항(rs),{});
    assert.equal(rs[1].제외,5);
  }
  const rows=await 자체대조(examples,off);
  const a=await select(점검문항(rows));
  a.answers.taste.confidence=0.69;
  a.answers.guard.choice='hold';
  a.answers.fluency.choice='unknown';
  a.answers.motif.confidence=0.70;
  const result=후속정리(rows,a);
  assert.deepEqual(result.map(x=>x.판단),['보류','기존 기준 유지','추천','보류']);
  assert.equal(result.filter(x=>x.우선점검).length,1);
});

test('기획과 착수한 작업에만 관련 점검을 붙인다',async()=>{
  const r=await 자체대조(examples,off);
  const v={목록:후속정리(r,await select(점검문항(r)))};
  const 장={제목:'몽골어 쇼츠',절:new Map(),머리:{상태:'만드는중'}};
  assert.deepEqual(관련점검(장,v).map(x=>x.업무),['게시 72시간 성과','현지어 검수']);
  장.머리.상태='기획됨';장.제목='자료 수집 자동화';
  assert.deepEqual(관련점검(장,v),[]);
  장.제목='오리진 자율 기획의 후보 선택과 회귀 시험';
  assert.deepEqual(관련점검(장,v).map(x=>x.업무),['오리진 자율 기획','회귀 시험 검수']);
  장.제목='관문·자동화 표와 `docs/오리진/판` 참조';
  assert.deepEqual(관련점검(장,v),[]);
  장.제목='오리진 자율 기획';
  장.머리.상태='반영됨';
  assert.deepEqual(관련점검(장,v),[]);
  assert.equal(엔진글(v).length,4);
});

test('동시 요청과 재조회는 재호출하지 않으며 날짜 경계와 최근 14일을 지킨다',async t=>{
  const f=fixture(t);
  let count=0;
  f.choose=async q=>{count++;return select(q);};
  assert.equal((await 엔진현황(ms,false,f)).상태,'미관측');
  await Promise.all([엔진현황(ms,true,f),엔진현황(ms,true,f)]);
  const v=await 엔진현황(ms,true,f);
  assert.equal(count,1);
  assert.equal(v.문항수,4);
  assert.equal(v.목록[0].검증,null);
  assert.equal(v.상태,'성공');
  await 엔진현황(ms+1000,true,f);
  const history=await 엔진이력(ms+1000,f);
  assert.equal(history.length,14);
  assert.equal(history.at(-2).날,'2026-12-16');
  assert.equal(history.at(-1).날,'2026-12-17');
  assert.equal(count,2);
  assert.equal((await 엔진현황(ms,true)).상태,'미관측');
});

test('집계 장애와 정책 공백을 분리하고 실패한 모델은 같은 날 다시 부르지 않는다',async t=>{
  const f=fixture(t);
  assert.equal((await 엔진현황(ms,true,{...f,read:async()=>{throw Error('secret');}})).상태,'집계 확인 필요');
  const failure=(await 엔진이력(ms,f)).at(-1);
  assert.equal(failure.사유,'원장 조회');
  assert.equal(failure.상태,'집계 확인 필요');
  assert.doesNotMatch(JSON.stringify(failure),/secret/);
  const v=await 엔진현황(ms,true,{...f,choose:off});
  assert.deepEqual(v.첫실패,failure);
  assert.equal(v.상태,'기존 기준 유지');
  assert.equal(v.목록[0].적용가능,0);
  assert.equal((await 엔진현황(ms,true,f)).상태,'기존 기준 유지');
  fs.writeFileSync(path.join(f.dir,v.날+'.json'),'{}');
  assert.equal((await 엔진현황(ms,false,f)).상태,'읽기 실패');
  f.read=async()=>({rows:[],engines:[]});f.choose=async()=>assert.fail();
  assert.equal((await 엔진현황(ms+1000,true,f)).상태,'로컬 점검');
});

test('명시한 중지나 다른 공급자는 날짜 파일을 소진하지 않는다',async t=>{
  const f=fixture(t);
  for (const env of [{SYNK_AGENT_LOOP_V1:'off'},{SYNK_ORIGIN_DECISION:'off'},{SYNK_DECISION_MODEL:'off'},
    {SYNK_ENABLE_GEMINI_DECISION:'0'},{SYNK_DECISION_PROVIDER:'snap'}]) {
    const v=await 엔진현황(ms,true,{...f,env,read:()=>assert.fail()});
    assert.equal(v.상태,'중지');
  }
  assert.deepEqual(fs.readdirSync(f.dir),[]);
  assert.equal((await 엔진현황(ms,true,f)).상태,'성공');
});
