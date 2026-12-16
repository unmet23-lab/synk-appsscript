import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import model from '../tools/lib/판단모델.js';
import { registerHostLease,inspectDecisionBudget } from '../tools/판단예산발급.mjs';

function setup(t,fetch) {
  const previous=process.env.SYNK_ENABLE_GEMINI_DECISION;
  process.env.SYNK_ENABLE_GEMINI_DECISION='1';
  const stateDir=fs.mkdtempSync(path.join(os.tmpdir(),'origin-typed-'));
  t.after(()=>{
    if(previous==null) delete process.env.SYNK_ENABLE_GEMINI_DECISION;
    else process.env.SYNK_ENABLE_GEMINI_DECISION=previous;
    fs.rmSync(stateDir,{recursive:true,force:true});
  });
  const opts={stateDir,nowMs:Date.parse('2026-12-16T04:00:00Z'),machineUuid:'a0000000-0000-4000-8000-000000000001'};
  registerHostLease({...opts,hostCapUsd:0.2});
  return {...opts,providerMeta:{무료프로모션:true,만료일:'2027-01-01'},dataClass:'public_non_pii',
    apiKey:'test-key-free',provider:'gemini-decision',state:{example:'blue'},fetchImpl:async (url,init)=>{
      assert.equal(url,'https://generativelanguage.googleapis.com/v1beta/decisions');
      assert.equal(init.redirect,'error');
      assert.equal(init.headers['x-goog-api-key'],'test-key-free');
      const body=JSON.parse(init.body);
      assert.equal(body.model,'gemini-decision-2');
      assert.equal(body.input,JSON.stringify({example:'blue'}));
      return fetch(body.questions);
    }};
}
const choice={type:'choice',choice:'v1',probabilities:{v0:0.07,v1:0.93},confidence:0.93};
const response=(answer,usage={total_input_tokens:100})=>Response.json({answers:{q0:answer},usage});
const question={instructions:'color?',criteria:{'color.orange':'orange','color.blue':'blue'}};

test('공용 Gemini 무료 경로에서 세 질문 형식, 키 복원과 입력 토큰 정산',async t=>{
  const x=setup(t,q=>{
    assert.deepEqual(Object.keys(q),['q0']);
    if (q.q0.type==='choice') {
      assert.deepEqual(Object.keys(q.q0.criteria),['v0','v1']);
      return response(choice);
    }
    if(q.q0.type==='score')return response({type:'score',score:1.1,probabilities:{0:0.1,1:0.7,2:0.2},confidence:0.7});
    return response({type:'noul',noul:0.9,confidence:0.9});
  });
  const a=await model.decideChoice({...x,questions:{'sample.key':question}});
  assert.equal(a.answers['sample.key'].choice,'color.blue');
  assert.equal(a.inputTokens,100);
  assert.equal(a.model,'gemini-decision-2');
  assert.equal((await model.decideScore({...x,question:'count?',levels:['0','1','2']})).score,1.1);
  assert.equal((await model.decideYesNoBatch({...x,questions:{'some:key':'blue?'}})).answers['some:key'].noul,0.9);
  assert.ok(Math.abs(inspectDecisionBudget(x).sumBilledThisMonthUsd-0.00003)<1e-10);
});

test('다중 문항의 순서나 응답 키가 달라도 입력과 일치시킨다',async t=>{
  const x=setup(t,()=>Response.json({answers:{q1:choice,q0:{...choice,choice:'v0',probabilities:{v0:1,v1:0}}},usage:{totalInputTokens:80}}));
  await assert.rejects(model.decideChoice({...x,questions:{'one':question}}),{code:'DECISION_INVALID_RESPONSE'});
  const r=await model.decideChoice({...x,questions:{'item:0':question,'item.1':question}});
  assert.equal(r.answers['item:0'].choice,'color.orange');
  assert.equal(r.answers['item.1'].choice,'color.blue');
});

test('알 수 없는 답, 확률 누락, 비정상 점수와 사용량 누락을 거른다',async t=>{
  let payload;
  const x=setup(t,()=>payload);
  for(const data of [{...choice,choice:'v9'},{...choice,choice:'v0'},{...choice,confidence:2},{...choice,type:'noul'},
    {...choice,probabilities:{v0:0.1}},{...choice,probabilities:{v0:0.1,v1:0.4}}]) {
    payload=response(data);
    await assert.rejects(model.decideChoice({...x,questions:{decision:question}}),{code:'DECISION_INVALID_RESPONSE'});
  }
  payload=response({type:'score',score:0,probabilities:{0:0,1:1},confidence:1});
  await assert.rejects(model.decideScore({...x,question:'count?',levels:['0','1']}),{code:'DECISION_INVALID_RESPONSE'});
  payload=response(choice,{});
  await assert.rejects(model.decideChoice({...x,questions:{decision:question}}),{code:'DECISION_INVALID_USAGE'});
});

test('외부 무료 호출은 민감한 글, 중지, 만료와 안전게이트에서 차단한다',async t=>{
  let n=0;
  const x=setup(t,()=>{n++;return response(choice);});
  for(const opts of [{state:'email@example.com'},{dataClass:'user_or_sensitive'},{role:'안전게이트'},
    {providerMeta:{무료프로모션:true,만료일:'2026-11-01'}},{providerMeta:{무료프로모션:true,paid:true}}])
    await assert.rejects(model.decideChoice({...x,questions:{decision:question},...opts}));
  await assert.rejects(model.decideChoice({...x,apiKey:undefined,questions:{decision:question}}),{code:'DECISION_API_KEY_REQUIRED'});
  process.env.SYNK_ENABLE_GEMINI_DECISION='0';
  await assert.rejects(model.decideChoice({...x,questions:{decision:question}}),{code:'GEMINI_DECISION_DISABLED'});
  assert.equal(n,0);
});

test('전용 API 호출이 실패하면 유료 모델이나 이전 생성 모델을 다시 부르지 않는다',async t=>{
  let n=0;
  const x=setup(t,()=>{n++;return Response.json({}, {status:429});});
  await assert.rejects(model.decideChoice({...x,questions:{decision:question}}),{code:'DECISION_HTTP_429'});
  assert.equal(n,1);
});
