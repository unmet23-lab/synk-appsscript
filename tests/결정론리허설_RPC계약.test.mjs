import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { INTERNAL_L0_RULE_PROVIDERS, multiEngineExtractionSql as sql } from '../tools/결정론리허설.mjs';
import { ALLOWED_TASK_SIGNATURES } from '../tools/고유엔진주간증류.mjs';
import decision from '../tools/lib/판단모델연결.js';
import capture from '../tools/lib/고유학습포집.js';

const taskFilter = sql.match(/and t\.task_signature in \(([^)]+)\)/)?.[1];
function checkTask(task) {
  assert.ok(ALLOWED_TASK_SIGNATURES.has(task), task);
  assert.ok(taskFilter?.includes("'" + task + "'"), task);
}

test('L0 공급자마다 원래 업무만 리허설 SQL과 주간 증류에서 허용한다', () => {
  // 비공개 상수의 선언과 생성된 SQL을 독립적으로 비교한다. 해석하지 못한 행도 실패다.
  const source = fs.readFileSync(new URL('../tools/결정론리허설.mjs', import.meta.url), 'utf8');
  const body = source.match(/const l0TaskByProvider\s*=\s*Object\.freeze\(\{([^}]+)\}\)/)?.[1];
  assert.ok(body?.trim());
  for (const pair of body.trim().replace(/,$/, '').split(',')) {
    const match = pair.trim().match(/^'([^']+)'\s*:\s*'([^']+)'$/);
    assert.ok(match, pair);
    const [, provider, task] = match;
    checkTask(task);
    assert.ok(INTERNAL_L0_RULE_PROVIDERS.includes(provider));
    assert.ok(sql.includes("t.model_provider_id = '" + provider + "' and t.task_signature = '" + task + "'"));
  }
});

test('closed_features는 판단기가 쓰는 닫힌 특징만 같은 이름으로 투영한다', () => {
  const body = sql.match(/jsonb_strip_nulls\(jsonb_build_object\(([^)]+)\)\) as closed_features/)?.[1];
  assert.ok(body);
  const mailRfcKeys = ['hasUnsubscribe', 'autoSubmitted', 'isBulk'];
  assert.deepEqual(body.split(/,\s*/).map(s => s.trim()), decision.sovereignFeatureKeys.flatMap(k =>
    [`'${k}'`, mailRfcKeys.includes(k)
      ? `case when t.task_signature = 'motif.mail_triage.verdict' then t.state_snapshot->'${k}' end`
      : `t.state_snapshot->'${k}'`]));
});

test('관측 정답원의 업무와 선택지가 주간 증류, 리허설, 판단기의 계약에 맞는다', () => {
  assert.ok(Object.keys(capture.outcomeSources).length);
  for (const [provider, { taskSignature, candidateActions }] of Object.entries(capture.outcomeSources)) {
    checkTask(taskSignature);
    assert.ok(candidateActions.length >= 2);
    for (const action of candidateActions) assert.ok(decision.sovereignChoiceTokens.includes(action), action);
    assert.ok(sql.includes("t.model_provider_id = '" + provider + "' and t.task_signature = '" + taskSignature + "'"));
    assert.ok(sql.includes("t.candidate_actions = '" + JSON.stringify(candidateActions) + "'::jsonb"));
  }
});
