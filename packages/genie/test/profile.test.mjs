import test from 'node:test';
import assert from 'node:assert/strict';
import { compileAll, foldEvents, resolveTension, computeProofStats } from '../src/index.mjs';
import { builder, standardSession } from './helpers.mjs';

function withFrozenClock(fn) {
  const RealDate = globalThis.Date;
  const realRandom = Math.random;
  class NoClockDate extends RealDate {
    constructor(...args) {
      if (args.length === 0) throw new Error('시계 사용 금지: new Date()');
      super(...args);
    }
    static now() {
      throw new Error('시계 사용 금지: Date.now()');
    }
  }
  globalThis.Date = NoClockDate;
  Math.random = () => {
    throw new Error('난수 사용 금지: Math.random()');
  };
  try {
    return fn();
  } finally {
    globalThis.Date = RealDate;
    Math.random = realRandom;
  }
}

test('같은 사건 배열을 두 번 접으면 결과가 완전히 같다', () => {
  const s = standardSession();
  const a = JSON.stringify(foldEvents(s.events));
  const b = JSON.stringify(foldEvents(structuredClone([...s.events])));
  assert.equal(a, b);
});

test('사건 배열의 순서를 섞어 넣어도 seq 기준으로 같은 결과가 나온다', () => {
  const s = standardSession();
  const shuffled = [...s.events].reverse();
  assert.equal(JSON.stringify(foldEvents(shuffled)), JSON.stringify(foldEvents(s.events)));
});

test('접기와 컴파일은 시계와 난수를 전혀 쓰지 않는다', () => {
  const s = standardSession();
  const expected = JSON.stringify(compileAll(foldEvents(s.events)));
  const got = withFrozenClock(() => JSON.stringify(compileAll(foldEvents(s.events), { includeCurrentTask: true })));
  const got2 = withFrozenClock(() => JSON.stringify(compileAll(foldEvents(s.events))));
  assert.ok(got.length > 0);
  assert.equal(got2, expected);
});

test('updatedAt은 마지막 사건의 timestamp이고 사건이 없으면 null이다', () => {
  const s = standardSession();
  assert.equal(foldEvents(s.events).updatedAt, s.events.at(-1).timestamp);
  assert.equal(foldEvents([]).updatedAt, null);
  assert.equal(foldEvents([]).eventCount, 0);
});

test('검증에 실패한 사건은 접지 않고 세어 둔다', () => {
  const s = standardSession();
  const bad = { ...s.events[0], id: 'bad', seq: 999, payload: { character: 'mongle', domain: 'work', nationality: 'KR' } };
  const p = foldEvents([...s.events, bad]);
  assert.equal(p.skippedEventCount, 1);
  assert.equal(p.eventCount, s.events.length);
});

test('6개 층을 모두 채우고 지속 맥락과 일회성 과제를 나눈다', () => {
  const p = foldEvents(standardSession().events);
  assert.equal(p.layers.exemplars.length, 3);
  assert.equal(p.layers.philosophy.length, 1);
  assert.deepEqual(p.layers.context.persistent.map((x) => x.canonicalKey).sort(), ['domain', 'skill']);
  assert.equal(p.layers.context.tasks.length, 1);
  assert.equal(p.layers.context.tasks[0].topic, '신제품 출시 보도자료 쓰기');
  assert.equal(p.layers.context.tasks[0].capturedDate, '2026-12-02');
  assert.equal(p.layers.context.tasks[0].condition, '이 주제 관련 질문일 때만 참고');
  assert.deepEqual(p.layers.styleRules.map((x) => x.canonicalKey).sort(), ['tag:cliche_intro', 'tag:too_long']);
  assert.equal(p.layers.collaboration[0].choiceId, 'teacher');
  assert.ok(p.layers.voice.some((x) => x.canonicalKey === 'dilemma:dilemma_voice_format'));
  assert.ok(p.layers.voice.some((x) => x.canonicalKey === 'axis:tone'));
  assert.equal(p.collabPreference, 'teacher');
  assert.deepEqual(p.session, { character: 'mongle', domain: 'work' });
});

test('사례 발췌는 160자 이하이고, 나쁜 예는 이유 태그나 메모가 있을 때만 싣는다', () => {
  const b = builder();
  const long = '이 문장은 사례 발췌 길이를 시험하려고 길게 늘인 문장입니다. '.repeat(10);
  b.present('r1', 1, { directness: 1 }, { warmth: 1 }, { textA: long, textB: long });
  b.choose('r1', 'A', ['too_stiff']);
  b.present('r2', 2, { evidence: 1 }, { conciseness: 1 });
  b.choose('r2', 'A');
  b.present('r3', 3, { evidence: 1 }, { conciseness: 1 });
  b.choose('r3', 'B', [], '숫자가 너무 많아서 피했다');
  const ex = foldEvents(b.events).layers.exemplars;
  const byRound = Object.fromEntries(ex.map((e) => [e.roundId, e]));
  assert.ok([...byRound.r1.approvedExcerpt].length <= 160);
  assert.ok([...byRound.r1.rejectedExcerpt].length <= 160);
  assert.equal(byRound.r1.rejectReason, '딱딱하다');
  assert.equal(byRound.r2.rejectedExcerpt, null);
  assert.equal(byRound.r3.rejectReason, '숫자가 너무 많아서 피했다');
  // 한 줄 메모는 피한 이유에만 쓰고 고른 이유로 복사하지 않는다.
  assert.equal(byRound.r3.reason, '핵심 압축이 더 살아 있는 쪽을 골랐다.');
  assert.equal(byRound.r3.reasonKind, 'axis');
});

test('출처는 직접 말함, 선택 관찰, 직접 고침으로 표기된다', () => {
  const b = standardSession();
  b.add('feedback.corrected', { targetLayer: 'styleRules', canonicalKey: 'custom:bullets', ruleText: '표 대신 문장으로 정리한다 (복사해 쓰기 쉽게)', shortText: '표 대신 문장으로 정리한다.', reason: '4막 정정' });
  const p = foldEvents(b.events);
  const custom = p.layers.styleRules.find((r) => r.canonicalKey === 'custom:bullets');
  assert.equal(custom.sourceLabel, '직접 고침');
  assert.equal(p.layers.styleRules[0].canonicalKey, 'custom:bullets');
  assert.equal(p.layers.styleRules.find((r) => r.canonicalKey === 'tag:too_long').sourceLabel, '선택 관찰');
  assert.equal(p.layers.philosophy[0].sourceLabel, '직접 말함');
});

test('서로 부딪히는 근거는 모순으로 감지하되, 묻기 전에는 어느 쪽도 지침에서 빼지 않는다', () => {
  const b = standardSession();
  b.present('r4', 1, { directness: 1 }, { warmth: 1 });
  b.choose('r4', 'A', ['too_short']);
  const p = foldEvents(b.events);
  assert.equal(p.tensions.length, 1);
  const t = p.tensions[0];
  assert.equal(t.key, 'tension:length');
  assert.equal(t.autoWinner, -1);
  assert.ok(t.sides[0].items.some((i) => i.canonicalKey === 'tag:too_short'));
  assert.ok(t.sides[1].items.some((i) => i.canonicalKey === 'tag:too_long'));
  assert.ok(p.layers.styleRules.some((r) => r.canonicalKey === 'tag:too_short'));
  assert.ok(p.layers.styleRules.some((r) => r.canonicalKey === 'tag:too_long'));
  assert.match(t.question, /답의 길이/);
});

test('해소한 모순은 반영되고, 해소 뒤에 반대쪽 근거가 새로 들어오면 다시 연다', () => {
  const b = standardSession();
  b.present('r4', 1, { directness: 1 }, { warmth: 1 });
  b.choose('r4', 'A', ['too_short']);
  b.ledger = resolveTension(b.ledger, { tensionKey: 'tension:length', resolution: 'keep_observed', ...b.nextStamp() }).ledger;
  const p = foldEvents(b.events);
  assert.equal(p.tensions.length, 0);
  assert.ok(p.layers.styleRules.some((r) => r.canonicalKey === 'tag:too_short'));
  assert.equal(p.layers.styleRules.some((r) => r.canonicalKey === 'tag:too_long'), false);
  assert.deepEqual(p.resolvedTensions.map((r) => r.key), ['tension:length']);
  // 같은 쪽(승자) 근거가 더 와도 다시 묻지 않는다.
  b.present('r5', 2, { evidence: 1 }, { conciseness: 1 });
  b.choose('r5', 'A', ['too_short']);
  assert.equal(foldEvents(b.events).tensions.length, 0);
  // 해소 시점 뒤에 반대쪽 근거가 들어오면 다시 연다.
  b.present('r6', 2, { evidence: 1 }, { conciseness: 1 });
  b.choose('r6', 'B', ['too_long']);
  const reopened = foldEvents(b.events);
  assert.equal(reopened.tensions.length, 1);
  assert.equal(reopened.tensions[0].reopened, true);
  assert.equal(reopened.resolvedTensions[0].appliedToConflict, false);
  assert.ok(reopened.layers.styleRules.some((r) => r.canonicalKey === 'tag:too_long'));
});

test('「상황에 따라」 해소는 양쪽을 두고 조건 규칙을 더한다', () => {
  const b = standardSession();
  b.present('r4', 1, { directness: 1 }, { warmth: 1 });
  b.choose('r4', 'A', ['too_short']);
  b.ledger = resolveTension(b.ledger, { tensionKey: 'tension:length', resolution: 'contextual', conditionText: '채팅 답은 짧게, 보고서는 길게 쓴다', ...b.nextStamp() }).ledger;
  const p = foldEvents(b.events);
  assert.equal(p.tensions.length, 0);
  const rule = p.layers.voice.find((r) => r.canonicalKey === 'tension:length');
  assert.equal(rule.shortText, '채팅 답은 짧게, 보고서는 길게 쓴다.');
  assert.ok(p.layers.styleRules.some((r) => r.canonicalKey === 'tag:too_short'));
  assert.ok(p.layers.styleRules.some((r) => r.canonicalKey === 'tag:too_long'));
});

test('블라인드 증명은 라이브와 데모를 나눠 집계하고 같은 proofId는 한 번만 센다', () => {
  const b = builder('live');
  const judge = (proofId, pairOrigin, choseGenie, revisionCount) => b.add('proof.judged', {
    proofId, taskPrompt: '새 과제', leftSource: 'genie', chosenSide: choseGenie ? 'left' : 'right', choseGenie, blind: true, pairOrigin, revisionCount,
  });
  judge('p1', 'live', true, 0);
  judge('p2', 'live', false, 2);
  judge('p2', 'live', true, 0);
  judge('p3', 'demo', true, 1);
  const p = foldEvents(b.events);
  assert.deepEqual(p.proofStats.live, { total: 2, choseGenie: 1, avgRevisions: 1 });
  assert.deepEqual(p.proofStats.demo, { total: 1, choseGenie: 1, avgRevisions: 1 });
  assert.deepEqual(computeProofStats([]).live, { total: 0, choseGenie: 0, avgRevisions: 0 });
});

test('예측 집계가 프로필에 라이브와 데모로 나뉘어 들어간다', () => {
  const p = foldEvents(standardSession('demo').events);
  assert.equal(p.predictionStats.demoStats.total, 1);
  assert.equal(p.predictionStats.demoStats.misses, 1);
  assert.equal(p.predictionStats.liveStats.total, 0);
  assert.equal(p.origins.demo, p.eventCount);
});

test('딱딱하다와 얼버무린다는 함께 성립하므로 모순으로 묶지 않는다', () => {
  const b = builder();
  b.session();
  b.present('r1', 1, { directness: 1 }, { warmth: 1 });
  b.choose('r1', 'A', ['too_stiff', 'over_hedging']);
  const p = foldEvents(b.events);
  assert.equal(p.tensions.length, 0);
  assert.ok(p.layers.styleRules.some((r) => r.canonicalKey === 'tag:too_stiff'));
  assert.ok(p.layers.styleRules.some((r) => r.canonicalKey === 'tag:over_hedging'));
});

test('「먼저 들어 주는 쪽」을 고른 모순은 그 뜻대로 표기한다', () => {
  const b = builder();
  b.session();
  b.present('r1', 1, { directness: 1 }, { warmth: 1 });
  b.choose('r1', 'A', ['too_flattering']);
  b.dilemma('dilemma_collab_mode', 'comforter');
  const t = foldEvents(b.events).tensions.find((x) => x.key === 'tension:critique');
  assert.ok(t);
  assert.equal(t.sides[1].description, '지쳐 보이면 먼저 들어 주기');
  assert.ok(!t.question.includes('살릴 점부터 키우기'));
});

test('직접 고친 규칙도 차원을 물려받아, 뒤에 온 반대 방향 정정과 모순으로 잡힌다', () => {
  const b = builder();
  b.session();
  b.present('r1', 1, { directness: 1 }, { warmth: 1 });
  b.choose('r1', 'A', ['too_short']);
  b.add('feedback.corrected', { targetLayer: 'styleRules', canonicalKey: 'tag:too_long', ruleText: '긴 설명 대신 핵심만 서너 문장으로 압축한다 (이유)', shortText: '긴 설명 대신 핵심만 서너 문장으로 압축한다.', reason: '너무 길어요' });
  const p = foldEvents(b.events);
  const long = p.layers.styleRules.find((r) => r.canonicalKey === 'tag:too_long');
  assert.deepEqual(long.dimension, { name: 'length', polarity: -1 });
  assert.equal(long.overridden, true);
  assert.ok(p.tensions.some((t) => t.key === 'tension:length'));
});

test('예전 정정은 그 뒤에 다시 답한 딜레마를 덮지 않는다', () => {
  const b = builder();
  b.session();
  b.dilemma('dilemma_voice_format', 'single');
  b.add('feedback.corrected', { targetLayer: 'voice', canonicalKey: 'dilemma:dilemma_voice_format', ruleText: '두 안을 나란히 비교한다 (이유)', shortText: '두 안을 나란히 비교한다.', reason: '비교', polarity: -1 });
  let item = foldEvents(b.events).layers.voice.find((r) => r.canonicalKey === 'dilemma:dilemma_voice_format');
  assert.equal(item.overridden, true);
  assert.equal(item.dimension.polarity, -1);
  assert.equal(item.shortText, '두 안을 나란히 비교한다.');
  b.dilemma('dilemma_voice_format', 'single');
  item = foldEvents(b.events).layers.voice.find((r) => r.canonicalKey === 'dilemma:dilemma_voice_format');
  assert.equal(item.overridden, false);
  assert.equal(item.dimension.polarity, 1);
  assert.match(item.shortText, /추천안 하나/);
});

test('사례의 고른 이유는 받침에 맞는 조사를 쓰고 쉼표가 마침표 뒤에 붙지 않는다', () => {
  const b = builder();
  b.present('r1', 2, { evidence: 1 }, { conciseness: 1 });
  b.choose('r1', 'A');
  b.present('r2', 1, { directness: 1 }, { warmth: 1 });
  b.choose('r2', 'A');
  const ex = Object.fromEntries(foldEvents(b.events).layers.exemplars.map((e) => [e.roundId, e]));
  assert.equal(ex.r1.reason, '구체적인 예시와 근거가 더 살아 있는 쪽을 골랐다.');
  assert.equal(ex.r2.reason, '결론 우선과 단호함이 더 살아 있는 쪽을 골랐다.');
  for (const e of Object.values(ex)) {
    assert.ok(!e.shortText.includes('」.,') && !e.shortText.includes('」,'), e.shortText);
    assert.match(e.shortText, /^좋은 예 「.+」 \(고른 이유: .+\.\)$/);
  }
  const c = compileAll(foldEvents(b.events));
  for (const out of [c.genieMd, c.claude.text, c.chatgpt.howToRespond, c.gemini.text]) assert.ok(!/」[.,]/.test(out), out);
});

test('constructor 같은 원형 키를 단 딜레마 사건은 예외 없이 거른다', () => {
  const b = builder();
  b.session();
  const forged = [...b.events, { ...b.events[0], id: 'proto', seq: 2, type: 'dilemma.answered', source: 'declared', payload: { dilemmaId: 'constructor', choiceId: 'x' } }];
  const p = foldEvents(forged);
  assert.equal(p.skippedEventCount, 1);
});
