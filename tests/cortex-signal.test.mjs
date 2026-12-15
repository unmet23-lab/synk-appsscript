import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import ledger from '../tools/고르심장부.js';
import capture from '../tools/lib/고유학습포집.js';
import { runRehearsal } from '../tools/결정론리허설.mjs';
import { MIN_EFFECTIVE_SAMPLES } from '../tools/고유엔진증류팩.mjs';

test('새 고르심의 표준 선택지만 일관되게 바꾸고 원 장부, 확인 상태, 모호한 선택지는 보존한다', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'choice-test-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const file = path.join(root,'ledger.jsonl');
  let saved, n = 0;
  t.mock.method(capture,'captureTasteDiff',v=>{saved=v;});
  for (const [단계,후보,표준] of [
    ['이미지',['A=일러스트','B=사진'],['illustration','photo']],
    ['이미지',['B=사진','A=일러스트'],['photo','illustration']],
    ['소리',['대화','무음','내레이션'],['dialogue','silent','narration']],
    ['글자',['자막','제목'],['caption','headline']],
    ['이미지',['A=사진','B=사진']], ['이미지',['A=사진과 글','B=일러스트']],
    ['글자',['A=사진','B=일러스트']], ['소리',['A=대화','B=내레이션']],
    ['이미지',['A=일러스트','D=사진']], ['이미지',['A=일러스트','B=사진'],null]
  ]) {
    const [a,b] = 후보.map(x=>x.split('=')[0]);
    const 묶음 = 'audit-'+(++n);
    ledger.예측({묶음,편:'test',단계,후보,누가:'gpt',고름:a},file);
    if (표준 === null) fs.writeFileSync(file,fs.readFileSync(file,'utf8').replace(/,"표준판":1/g,''));
    ledger.예측({묶음,편:'test',단계,후보:[],누가:'second',고름:a,순위:[a,b]},file);
    saved = null;
    ledger.고르심({묶음,고름:b,말씀:"시험용 선택"},file);
    assert.deepEqual(ledger.읽기(file).at(-1).고름,[b]);
    const names = 표준 || 후보.map(x=>x.split('=')[0]);
    assert.deepEqual(saved.stateSnapshot.후보,names);
    assert.deepEqual(saved.humanFinalPayload.고름,[names[1]]);
    assert.deepEqual(saved.aiDraftPayload.고름,[names[0]]);
    assert.equal(saved.aiDraftPayload.누가,'second');
    assert.deepEqual(saved.aiDraftPayload.순위,names.slice(0,2));
    assert.deepEqual(saved.rejectedAlternatives,names.filter(v=>v!==names[1]));
    assert.deepEqual(saved.candidateActions,[names[1],...saved.rejectedAlternatives]);
    assert.equal(saved.verifiedByTest,undefined);
  }
});

test('한 번의 읽기에서 익명화 미확인, 일정 없음, 대기, 유예 종료와 유효 표본을 구분한다',async ()=>{
  const ok = { family:'taste',total:10,unverified:2,unscheduled:3,waiting:4,mature:1,next_ms:1900000000000 };
  const run = inventory => runRehearsal({query:async sql=>{
    const query=sql.slice(sql.indexOf('inventory as (')).replace(/\s+/g,' ');
    assert.ok(query.includes("privacy_scrub_status is distinct from 'SCRUBBED_VERIFIED') as unverified"));
    assert.ok(query.includes("actor_scope='SYSTEM_INTERNAL' and synk_user_id is null"));
    for (const [condition,field] of [['is null','unscheduled'],['> now()','waiting'],['<= now()','mature']]) {
      assert.ok(query.includes("privacy_scrub_status='SCRUBBED_VERIFIED' and training_eligible_after "+condition+") as "+field));
    }
    assert.match(sql,/as inventory/);
    assert.doesNotMatch(sql,/\b(?:insert|update|delete|drop|alter)\b/i);
    return [{ traces:20,system2:0,scrubbed:8,human:0,signals:0,rewards:0,
      unique_pairs:0,clean_pairs:0,scheduled_pairs:0,mature_pairs:0,supported_pairs:0,observations:[],
      engine_observations:[],inventory }];
  }},{allEngines:true});
  const r = await run([{...ok,raw:'private'}]);
  const taste = r.multiEngine.engines.find(e=>e.engine==='SYNK-Taste-1');
  assert.equal(taste.inventory.mature,1);
  assert.equal(taste.inventory.nextEligibleAt,new Date(ok.next_ms).toISOString());
  assert.equal(taste.effectiveSamples,0);
  assert.equal(taste.missingSamples,MIN_EFFECTIVE_SAMPLES);
  assert.equal(r.multiEngine.published,false);
  assert.ok(!JSON.stringify(r).includes('private'));
  for (const invalid of [null,[ok,ok],[{...ok,family:'__proto__'}],[{...ok,waiting:-1}],[{...ok,next_ms:null}],[{...ok,total:0}]]) {
    await assert.rejects(run(invalid),/INVENTORY_INVALID/);
  }
});
