import test from 'node:test';
import assert from 'node:assert/strict';
import { stageExtractionBatch } from '../tools/고유엔진증류팩.mjs';
import { delayedRewardVerdict } from '../tools/원장드레인.mjs';

const engine = 'SYNK-Taste-1';
const parent = { scope: 'SYSTEM_INTERNAL', source: 'internal_rule', privacyScrubStatus: 'SCRUBBED_VERIFIED' };
const child = { ...parent, source: 'delayed_reward' };

test('증류팩은 스크럽을 마친 게시 보상의 판정과 감점 경계를 보존한다', () => {
  const samples = [[0.39999, 0], [0.4, 0], [0.74999, 0], [0.75, 0], [1, 0.00001]]
    .map(([base, penalty]) => ({ parent, child, label: delayedRewardVerdict(base, penalty) }));
  const batch = stageExtractionBatch({ engine, samples });
  assert.deepEqual(batch.stats, { total: 5, included: 5, excluded: 0 });
  assert.deepEqual(batch.included.map(s => s.label), ['poor', 'fair', 'fair', 'good', 'poor']);
  assert.ok(batch.included.every(s => s.child.source === 'delayed_reward'));
});

test('게시 키나 원문이 섞이거나 검증이 빠진 표본은 증류팩에서 제외하고 사유에도 원문을 남기지 않는다', () => {
  const sample = { parent, child, label: 'good' };
  const samples = [
    sample,
    { ...sample, postKey: 'yt:abc' },
    { ...sample, parent: { ...parent, privacyScrubStatus: 'UNSCRUBBED' } },
    { ...sample, child: { ...child, privacyScrubStatus: 'UNSCRUBBED' } },
    { ...sample, children: [{ ...child, memo: '비공개메모' }] },
    { ...sample, child: { ...child, source: 'self_prediction' } },
  ];
  const batch = stageExtractionBatch({ engine, samples });
  assert.deepEqual(batch.included, [sample]);
  assert.deepEqual(batch.excluded.map(row => row.index), [1, 2, 3, 4, 5]);
  assert.doesNotMatch(JSON.stringify(batch), /yt:abc|비공개메모/);
});
