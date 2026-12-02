import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyAdditiveUpdate, buildTradeoffPairSpec, computeAxisDetails, computeAxisWeights, evaluatePredictions, formatPredictionLabel,
  predictChoice, recordMissFollowup, SOURCE_STEP, WEIGHT_MAX, WEIGHT_MIN,
} from '../src/index.mjs';
import { builder, standardSession } from './helpers.mjs';

test('가산 보정은 선택 쪽으로 step만큼 더한다', () => {
  const w = applyAdditiveUpdate({ directness: 0, warmth: 0, evidence: 0, boldness: 0, conciseness: 0 }, { directness: 1 }, { warmth: 1 }, 0.5);
  assert.equal(w.directness, 0.5);
  assert.equal(w.warmth, -0.5);
  assert.equal(w.evidence, 0);
});

test('같은 선택을 아무리 반복해도 가중치는 -2~2 안에 머문다(폭주 없음)', () => {
  const b = builder();
  for (let i = 0; i < 40; i += 1) {
    b.present(`r${i}`, 1, { directness: 1 }, { warmth: 1 });
    b.choose(`r${i}`, 'A');
  }
  const w = computeAxisWeights(b.events);
  assert.equal(w.directness, WEIGHT_MAX);
  assert.equal(w.warmth, WEIGHT_MIN);
});

test('음수 가중치에서 반대 선택이 오면 부호가 뒤집히지 않고 거꾸로 돌아온다', () => {
  // 곱셈 보정이었다면 음수 × 1.5로 더 멀어진다. 가산 보정은 0 쪽으로 되돌아온다.
  let w = { directness: -1.5, warmth: 0, evidence: 0, boldness: 0, conciseness: 0 };
  w = applyAdditiveUpdate(w, { directness: 1 }, { warmth: 1 }, SOURCE_STEP.corrected);
  assert.equal(w.directness, -0.5);
  w = applyAdditiveUpdate(w, { directness: 1 }, { warmth: 1 }, SOURCE_STEP.corrected);
  assert.equal(w.directness, 0.5);
});

test('점수 차이가 0.05 미만이면 tie로 기록하고 억지로 찍지 않는다', () => {
  const w = { directness: 0.04, warmth: 0, evidence: 0, boldness: 0, conciseness: 0 };
  const p = predictChoice(w, { axes: { directness: 1 } }, { axes: {} });
  assert.equal(p.pick, 'tie');
  assert.equal(p.sealed, true);
  assert.equal(predictChoice(w, { axes: {} }, { axes: {} }).pick, 'tie');
});

test('점수 차이가 크면 A 또는 B를 봉인 예측하고 근거를 남긴다', () => {
  const w = { directness: 1, warmth: -1, evidence: 0.5, boldness: 0, conciseness: -0.5 };
  const a = predictChoice(w, { axes: { directness: 1 } }, { axes: { warmth: 1 } });
  assert.deepEqual([a.pick, a.sealed, a.scoreDiff], ['A', true, 2]);
  assert.match(a.rationale, /결론 우선/);
  const b = predictChoice(w, { axes: { warmth: 1 } }, { axes: { directness: 1 } });
  assert.equal(b.pick, 'B');
  assert.equal(b.scoreDiff, -2);
});

test('빗나간 선택은 observed로 남고, 확인 답이 오면 corrected로 올라 더 크게 반영된다', () => {
  const s = standardSession();
  const before = computeAxisDetails(s.events);
  const r3Ev = before.evidence.warmth.find((x) => x.id === s.events.find((e) => e.type === 'ab.chosen' && e.payload.roundId === 'r3').id);
  assert.equal(r3Ev.source, 'observed');
  const { ledger } = recordMissFollowup(s.ledger, { roundId: 'r3', note: '짧은 게 좋았어요', ...s.nextStamp() });
  const after = computeAxisDetails(ledger.events);
  assert.equal(after.evidence.warmth.find((x) => x.id === r3Ev.id).source, 'corrected');
  assert.ok(after.weights.warmth > before.weights.warmth);
  assert.ok(after.weights.conciseness > before.weights.conciseness);
});

test('예측 집계는 라이브와 데모를 섞지 않고 동점을 따로 센다', () => {
  const b = builder('live');
  b.present('l1', 3, { directness: 1 }, { warmth: 1 }, { prediction: { sealed: true, pick: 'A', scoreDiff: 1, rationale: '' } });
  b.choose('l1', 'A');
  b.present('l2', 3, { directness: 1 }, { warmth: 1 }, { prediction: { sealed: true, pick: 'tie', scoreDiff: 0.01, rationale: '' } });
  b.choose('l2', 'B');
  const d = builder('demo');
  d.present('d1', 3, { directness: 1 }, { warmth: 1 }, { prediction: { sealed: true, pick: 'A', scoreDiff: 1, rationale: '' } });
  d.choose('d1', 'B');
  const r = evaluatePredictions([...b.events, ...d.events.map((e) => ({ ...e, seq: e.seq + 100 }))]);
  assert.deepEqual({ ...r.liveStats, label: undefined }, { total: 2, hits: 1, ties: 1, misses: 0, label: undefined });
  assert.deepEqual({ ...r.demoStats, label: undefined }, { total: 1, hits: 0, ties: 0, misses: 1, label: undefined });
  assert.equal(r.liveStats.label, '1번 중 1번 맞힘, 판단 보류 1번');
  assert.equal(r.demoStats.label, '1번 중 0번 맞힘');
});

test('적중 표기는 5번 미만이면 횟수만, 5번 이상이면 퍼센트를 함께 적는다', () => {
  assert.equal(formatPredictionLabel({ total: 0, hits: 0, ties: 0 }), '아직 예측 기록이 없어요');
  assert.equal(formatPredictionLabel({ total: 1, hits: 1, ties: 0 }), '1번 중 1번 맞힘');
  assert.equal(formatPredictionLabel({ total: 4, hits: 3, ties: 0 }), '4번 중 3번 맞힘');
  assert.equal(formatPredictionLabel({ total: 5, hits: 4, ties: 0 }), '5번 중 4번 맞힘 (80%)');
  assert.equal(formatPredictionLabel({ total: 6, hits: 2, ties: 1 }), '5번 중 2번 맞힘 (40%), 판단 보류 1번');
  assert.doesNotMatch(formatPredictionLabel({ total: 3, hits: 3, ties: 0 }), /%/);
});

test('3라운드 명세는 1·2라운드 선호가 부딪히는 조합을 프로필 없이 만든다', () => {
  const spec = buildTradeoffPairSpec('directness', { chosenAxis: 'conciseness' });
  assert.equal(spec.neutralGeneration, true);
  assert.equal(spec.includeProfile, false);
  assert.equal(spec.randomizeDisplayOrder, true);
  assert.deepEqual(spec.lengthRange, [160, 220]);
  assert.deepEqual([spec.optionA.tone, spec.optionA.density], ['directness', 'evidence']);
  assert.deepEqual([spec.optionB.tone, spec.optionB.density], ['warmth', 'conciseness']);
  assert.equal(spec.optionA.axes.directness, 1);
  assert.equal(spec.optionA.axes.conciseness, 0);
  assert.throws(() => buildTradeoffPairSpec('evidence', 'conciseness'));
  assert.throws(() => buildTradeoffPairSpec('warmth', 'directness'));
});

test('트레이드오프 쌍은 누적 가중치가 고르게 섞이면 동점에 가깝게 나온다', () => {
  // 1라운드 directness 선택, 2라운드 conciseness 선택 뒤의 가중치로 3라운드를 예측한다.
  const b = builder();
  b.present('r1', 1, { directness: 1 }, { warmth: 1 });
  b.choose('r1', 'A');
  b.present('r2', 2, { evidence: 1 }, { conciseness: 1 });
  b.choose('r2', 'B');
  const w = computeAxisWeights(b.events);
  const spec = buildTradeoffPairSpec('directness', 'conciseness');
  const p = predictChoice(w, spec.optionA, spec.optionB);
  assert.equal(p.pick, 'tie');
});

test('딜레마 답은 declared 폭으로 반영하고 같은 딜레마는 마지막 답만 쓴다', () => {
  const b = builder();
  b.dilemma('dilemma_collab_mode', 'teacher');
  b.dilemma('dilemma_collab_mode', 'friend');
  const d = computeAxisDetails(b.events);
  // friend(warmth 1) 대 나머지 보기 평균(directness 0.5, warmth 0.5)
  assert.equal(d.weights.warmth, SOURCE_STEP.declared * 0.5);
  assert.equal(d.weights.directness, -SOURCE_STEP.declared * 0.5);
  assert.ok(d.evidence.warmth.every((x) => x.source === 'declared'));
});
