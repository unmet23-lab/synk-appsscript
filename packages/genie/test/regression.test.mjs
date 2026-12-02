// 3차 전수 재검수(GPT 6.2 SOL MAX · Claude Fable 5.2)에서 찾은 엔진 결함의 회귀 시험.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LAYER_LABELS, appendEvent, compileAll, compileForLive, computeAxisDetails, computeAxisWeights, containsMascotVoice, createLedger,
  detectDistress, exportLedger, foldEvents, formatPredictionLabel, getGenieSpeech, legacyTaskKey, predictChoice, recordMissFollowup,
  resolveTension, restoreLedger, retractMemory, reviveMemory, editMemory, selectGenieMode, taskKey, buildTradeoffPairSpec, LIVE_MAX_CHARS,
} from '../src/index.mjs';
import { builder, standardSession } from './helpers.mjs';

const outputsOf = (c) => [c.genieMd, c.claude.text, c.chatgpt.aboutMe, c.chatgpt.howToRespond, c.gemini.text];

// ─── 1. 과제 키와 직접 철회 ───────────────────────────────────────────

test('과제 키는 정규화한 전체 글의 16자리 해시라 긴 서식 끝의 거래처 이름만 달라도 갈린다', () => {
  const form = '분기 실적 보고서 초안 작성 '.repeat(8);
  const a = `${form} 거래처: 가나상사`;
  const b = `${form} 거래처: 다라물산`;
  assert.match(taskKey(a), /^task:[0-9a-f]{16}$/);
  assert.notEqual(taskKey(a), taskKey(b));
  assert.equal(legacyTaskKey(a), legacyTaskKey(b), '옛 키는 앞 80자만 봐서 겹쳤다');

  const bl = builder();
  bl.session();
  bl.context(a);
  bl.context(b);
  assert.equal(foldEvents(bl.events).layers.context.tasks.length, 2);
  const { ledger } = retractMemory(bl.ledger, { targetLayer: 'context', canonicalKey: taskKey(a), ...bl.nextStamp() });
  const tasks = foldEvents(ledger.events).layers.context.tasks;
  assert.equal(tasks.length, 1);
  assert.ok(tasks[0].topic.endsWith('다라물산'));
});

test('옛 8자리 과제 키로 기록된 라운드와 옛 철회 사건도 새 키와 같은 과제로 본다', () => {
  const topic = '비밀 신사업 제안서';
  const b = builder();
  b.session();
  b.context(topic);
  b.add('ab.presented', {
    roundId: 'old', roundIndex: 1, taskKey: legacyTaskKey(topic), displayOrder: ['A', 'B'],
    optionA: { id: 'A', text: '첫 줄에 결론을 씁니다.', axes: { directness: 1 } },
    optionB: { id: 'B', text: '천천히 씁니다.', axes: { warmth: 1 } },
  });
  b.choose('old', 'A', [], '좋았다');
  // 새 키로 지워도 옛 키 라운드까지 지운다.
  const byNew = retractMemory(b.ledger, { targetLayer: 'context', canonicalKey: taskKey(topic), ...b.nextStamp() }).ledger;
  assert.ok(!exportLedger(byNew).includes('첫 줄에 결론을'));
  // 옛 백업의 철회 사건(옛 키)도 같은 과제를 지운다.
  const byOld = retractMemory(b.ledger, { targetLayer: 'context', canonicalKey: legacyTaskKey(topic), ...b.nextStamp() }).ledger;
  assert.ok(!exportLedger(byOld).includes(topic));
  assert.equal(foldEvents(byOld.events).layers.context.tasks.length, 0);
});

test('appendEvent로 memory.retracted를 직접 넣어도 retractMemory와 똑같이 원문을 파기한다', () => {
  const b = builder();
  b.session();
  b.context('회사 매각 협상', '아무도 몰라야 해요');
  b.present('r1', 1, { directness: 1 }, { warmth: 1 }, { textA: '회사 매각 협상은 결론부터', textB: '천천히' });
  b.choose('r1', 'A', [], '회사 매각 협상 메모');
  const stamp = b.nextStamp();
  const key = taskKey('회사 매각 협상');
  const viaHelper = retractMemory(b.ledger, { targetLayer: 'context', canonicalKey: key, ...stamp }).ledger;
  const viaAppend = appendEvent(b.ledger, { ...stamp, type: 'memory.retracted', source: 'retracted', payload: { targetLayer: 'context', canonicalKey: key } }).ledger;
  assert.equal(exportLedger(viaAppend), exportLedger(viaHelper));
  assert.ok(!exportLedger(viaAppend).includes('매각'));
});

test('과제를 지우면 그 과제에 걸린 정정 원문과 블라인드 비교의 과제·요약 글도 함께 파기한다', () => {
  const topic = '투자 유치 발표';
  const key = taskKey(topic);
  const b = builder();
  b.session();
  b.context(topic);
  const proof = b.add('proof.judged', {
    proofId: 'p1', taskPrompt: '시리즈 A 피치 덱 첫 장', summary: '피치 덱 요약 원문', leftSource: 'genie', chosenSide: 'left',
    choseGenie: true, blind: true, pairOrigin: 'live', revisionCount: 0,
  }).event;
  b.add('feedback.corrected', { targetLayer: 'styleRules', canonicalKey: 'custom:pitch', taskKey: key, text: '피치 덱 원문 정정', ruleText: '숫자를 먼저 쓴다 (이유)', shortText: '숫자를 먼저 쓴다.' });
  b.add('feedback.corrected', { targetLayer: 'styleRules', canonicalKey: 'custom:proof', proofEventId: proof.id, text: '비교 답 정정 원문', ruleText: '표를 붙인다 (이유)', shortText: '표를 붙인다.' });
  b.add('proof.judged', {
    proofId: 'p2', taskPrompt: '시리즈 A 다른 장', summary: '다른 요약', taskKey: key, leftSource: 'genie', chosenSide: 'left',
    choseGenie: true, blind: true, pairOrigin: 'live', revisionCount: 0,
  });
  b.add('feedback.corrected', { targetLayer: 'styleRules', canonicalKey: 'custom:keep', text: '남는 정정', ruleText: '짧게 쓴다 (이유)', shortText: '짧게 쓴다.' });
  // p1은 과제 키로 철회 범위에 들고, 그 비교에 proofEventId로만 걸린 정정(custom:proof)도 함께 지운다.
  const linked = b.events.map((e) => (e.id === proof.id ? { ...e, payload: { ...e.payload, taskKey: key } } : e));
  const { ledger } = retractMemory(createLedger(linked), { targetLayer: 'context', canonicalKey: key, ...b.nextStamp() });
  const json = exportLedger(ledger);
  for (const gone of [topic, '피치 덱', '시리즈 A', '비교 답 정정 원문', '피치 덱 원문 정정']) assert.ok(!json.includes(gone), gone);
  assert.ok(json.includes('남는 정정'));
  const p = foldEvents(ledger.events);
  assert.equal(p.layers.styleRules.some((r) => r.canonicalKey === 'custom:pitch'), false);
  assert.ok(p.layers.styleRules.some((r) => r.canonicalKey === 'custom:keep'));
  assert.equal(p.proofStats.live.total, 2);
});

// ─── 2. 백업과 복원 ─────────────────────────────────────────────────

function clockBackLedger() {
  // 시스템 시계가 뒤로 가서 선택 사건의 시각이 제시 사건보다 앞선 원장.
  const b = builder();
  b.session();
  b.present('r1', 1, { directness: 1 }, { warmth: 1 });
  b.choose('r1', 'A', ['too_cold']);
  const events = b.events.map((e) => (e.type === 'ab.chosen' ? { ...e, timestamp: '2026-12-02T09:00:00.000Z' } : e));
  return createLedger(events);
}

test('덮어쓰기 복원은 시각이 아니라 원래 seq 순서를 지켜 시계가 뒤로 간 선택도 살린다', () => {
  const src = clockBackLedger();
  const { ledger } = restoreLedger(createLedger(), exportLedger(src), { mode: 'replace' });
  assert.deepEqual(ledger.events.map((e) => e.type), ['session.started', 'ab.presented', 'ab.chosen']);
  const p = foldEvents(ledger.events);
  assert.equal(p.layers.exemplars.length, 1);
  assert.ok(p.layers.styleRules.some((r) => r.canonicalKey === 'tag:too_cold'));
  assert.equal(exportLedger(ledger), exportLedger(src));
});

test('병합 복원도 각 원장 안의 순서를 지키고, 어느 쪽에서 합치든 같다', () => {
  const src = clockBackLedger();
  const other = builder('demo');
  other.session('growth');
  other.context('영어 공부 계획');
  const ab = restoreLedger(other.ledger, exportLedger(src), { mode: 'merge' }).ledger;
  const ba = restoreLedger(src, exportLedger(other.ledger), { mode: 'merge' }).ledger;
  assert.equal(exportLedger(ab), exportLedger(ba));
  const ids = ab.events.map((e) => e.id);
  assert.ok(ids.indexOf('live-2') < ids.indexOf('live-3'), '제시가 선택보다 앞에 있다');
  assert.equal(foldEvents(ab.events).layers.exemplars.length, 1);
});

test('병합에서 철회와 그 앞 사건의 선후를 지키고 같은 id는 파기된 쪽을 쓴다', () => {
  const b = builder();
  b.session();
  b.context('비밀 계약서');
  const before = exportLedger(b.ledger);
  const { ledger } = retractMemory(b.ledger, { targetLayer: 'context', canonicalKey: taskKey('비밀 계약서'), ...b.nextStamp() });
  // 철회 사건의 시각을 앞당겨도(시계 역행) 철회는 원래 사건 뒤에 남는다.
  const skewed = createLedger(ledger.events.map((e) => (e.type === 'memory.retracted' ? { ...e, timestamp: '2026-12-01T00:00:00.000Z' } : e)));
  const merged = restoreLedger(skewed, before, { mode: 'merge' }).ledger;
  assert.ok(!exportLedger(merged).includes('비밀 계약서'));
  assert.equal(merged.events.at(-1).type, 'memory.retracted');
  assert.equal(merged.events.find((e) => e.type === 'context.stated').redacted, true);
});

test('사건이 모두 거절된 백업은 기존 원장을 빈 원장으로 덮지 않고 중단을 알린다', () => {
  const s = standardSession();
  const bad = [{ id: 'x', seq: 1, type: 'nope' }, { id: 'y', seq: 2, schemaVersion: 1, origin: 'live', timestamp: 'bad', type: 'session.started', source: 'declared', payload: {} }];
  for (const mode of ['replace', 'merge']) {
    const res = restoreLedger(s.ledger, { events: bad }, { mode });
    assert.equal(res.aborted, true);
    assert.equal(res.reason, 'all_events_rejected');
    assert.equal(res.report.rejected, 2);
    assert.equal(res.ledger, s.ledger);
  }
  // 사건이 아예 없는 백업은 그대로 비운다(사용자가 빈 원장을 고른 경우).
  assert.equal(restoreLedger(s.ledger, { events: [] }, { mode: 'replace' }).ledger.events.length, 0);
});

test('미개봉 3라운드의 봉인 예측과 좌우 배치는 옵션을 켜면 백업에서 가린다', () => {
  const b = standardSession();
  b.present('r9', 3, { directness: 1 }, { warmth: 1 }, { prediction: { sealed: true, pick: 'A', scoreDiff: 1, rationale: '비밀 예측' } });
  const plain = JSON.parse(exportLedger(b.ledger));
  assert.ok(plain.events.find((e) => e.payload.roundId === 'r9').payload.prediction);
  const sealed = JSON.parse(exportLedger(b.ledger, { redactUnsealed: true }));
  const open = sealed.events.find((e) => e.payload.roundId === 'r9');
  assert.equal(open.payload.prediction, undefined);
  assert.equal(open.payload.displayOrder, undefined);
  assert.equal(open.payload.predictionHidden, true);
  // 이미 고른 라운드의 예측은 그대로 둔다.
  assert.ok(sealed.events.find((e) => e.type === 'ab.presented' && e.payload.roundId === 'r3').payload.prediction);
  const restored = restoreLedger(createLedger(), sealed, { mode: 'replace' });
  assert.equal(restored.report.rejected, 0);
});

// ─── 3. 철회 뒤 복구 대기와 옛 근거 ──────────────────────────────────

test('철회한 과제를 같은 주제로 다시 시작하면 그 과제의 새 사례도 복구 승인 전까지 보류한다', () => {
  const topic = '이사회 보고 자료';
  const key = taskKey(topic);
  const b = builder();
  b.session();
  b.context(topic);
  b.ledger = retractMemory(b.ledger, { targetLayer: 'context', canonicalKey: key, ...b.nextStamp() }).ledger;
  b.context(topic);
  b.add('ab.presented', {
    roundId: 'n1', roundIndex: 1, taskKey: key, displayOrder: ['A', 'B'],
    optionA: { id: 'A', text: '이사회 보고 자료는 결론부터 씁니다.', axes: { directness: 1 } },
    optionB: { id: 'B', text: '천천히 풀어 씁니다.', axes: { warmth: 1 } },
  });
  b.choose('n1', 'A');
  const held = foldEvents(b.events);
  assert.equal(held.layers.exemplars.length, 0);
  assert.equal(held.layers.context.tasks.length, 0);
  const entry = held.pendingRevivals.find((r) => r.canonicalKey === key);
  assert.ok(entry);
  assert.equal(entry.status, 'pending_revival');
  assert.deepEqual(entry.linkedExemplars, ['round:n1']);
  for (const out of outputsOf(compileAll(held, { includeCurrentTask: true }))) assert.ok(!out.includes('이사회'));

  b.ledger = reviveMemory(b.ledger, { targetLayer: 'context', canonicalKey: key, ...b.nextStamp() }).ledger;
  const after = foldEvents(b.events);
  assert.equal(after.layers.exemplars.length, 1);
  assert.equal(after.layers.context.tasks.length, 1);
  assert.equal(after.pendingRevivals.length, 0);
});

test('복구를 승인해도 마지막 철회 앞의 옛 근거는 되살리지 않고 철회 뒤 근거만 쓴다', () => {
  const b = builder();
  b.present('r1', 1, { directness: 1 }, { warmth: 1 });
  const oldChoice = b.choose('r1', 'A', ['cliche_intro']).event;
  b.ledger = retractMemory(b.ledger, { targetLayer: 'styleRules', canonicalKey: 'tag:cliche_intro', ...b.nextStamp() }).ledger;
  b.present('r2', 2, { evidence: 1 }, { conciseness: 1 });
  const newChoice = b.choose('r2', 'A', ['cliche_intro']).event;
  b.ledger = reviveMemory(b.ledger, { targetLayer: 'styleRules', canonicalKey: 'tag:cliche_intro', ...b.nextStamp() }).ledger;
  const rule = foldEvents(b.events).layers.styleRules.find((r) => r.canonicalKey === 'tag:cliche_intro');
  assert.ok(rule);
  assert.ok(rule.evidenceIds.includes(newChoice.id));
  assert.equal(rule.evidenceIds.includes(oldChoice.id), false);
  assert.ok(rule.lastSeq >= newChoice.seq);
});

// ─── 4. 직접 고친 규칙 보호와 모순 해소 ──────────────────────────────

test('직접 고친 말투 규칙은 예전 딜레마가 있어도 뒤의 A/B 관찰만으로 덮이지 않는다', () => {
  const b = builder();
  b.session();
  b.dilemma('dilemma_collab_mode', 'teacher');
  b.dilemma('dilemma_voice_format', 'single');
  b.present('r1', 1, { directness: 1 }, { warmth: 1 });
  b.choose('r1', 'A');
  const before = foldEvents(b.events).layers.voice.find((r) => r.canonicalKey === 'axis:tone');
  assert.ok(before);
  b.ledger = editMemory(b.ledger, {
    targetLayer: 'voice', canonicalKey: 'axis:tone', ruleText: '첫 문장은 결론, 둘째 문장은 이유로 쓴다 (내가 고친 규칙)', shortText: '첫 문장은 결론, 둘째 문장은 이유로 쓴다.', ...b.nextStamp(),
  }).ledger;
  for (let i = 2; i < 5; i += 1) {
    b.present(`r${i}`, 1, { directness: 1 }, { warmth: 1 });
    b.choose(`r${i}`, 'A');
  }
  const item = foldEvents(b.events).layers.voice.find((r) => r.canonicalKey === 'axis:tone');
  assert.equal(item.overridden, true);
  assert.equal(item.shortText, '첫 문장은 결론, 둘째 문장은 이유로 쓴다.');
  assert.equal(item.source, 'declared');
  assert.ok(item.sourceSeqs.observed > item.sourceSeqs.declared, '관찰 근거의 실제 출처와 seq를 따로 남긴다');
  // 같은 항목을 다시 직접 고치면 갱신된다.
  b.ledger = editMemory(b.ledger, { targetLayer: 'voice', canonicalKey: 'axis:tone', shortText: '결론 한 줄로 시작한다.', ...b.nextStamp() }).ledger;
  assert.equal(foldEvents(b.events).layers.voice.find((r) => r.canonicalKey === 'axis:tone').shortText, '결론 한 줄로 시작한다.');
});

function lengthTension() {
  const b = builder();
  b.session();
  b.present('r1', 2, { boldness: 1 }, { boldness: 0 });
  b.choose('r1', 'A', ['too_long']);
  b.present('r2', 2, { boldness: 1 }, { boldness: 0 });
  b.choose('r2', 'A', ['too_short']);
  return b;
}

test('따를 출처의 규칙이 없으면 해소하지 않고 모순을 그대로 둔다', () => {
  const b = lengthTension();
  assert.equal(foldEvents(b.events).tensions.length, 1);
  b.ledger = resolveTension(b.ledger, { tensionKey: 'tension:length', resolution: 'keep_declared', ...b.nextStamp() }).ledger;
  const p = foldEvents(b.events);
  assert.equal(p.tensions.length, 1, '직접 말한 규칙이 없으니 해소되지 않는다');
  assert.equal(p.resolvedTensions[0].appliedToConflict, false);
  assert.ok(p.layers.styleRules.some((r) => r.canonicalKey === 'tag:too_long'));
  assert.ok(p.layers.styleRules.some((r) => r.canonicalKey === 'tag:too_short'));
});

test('winnerRuleId로 실제로 있는 두 규칙 가운데 하나를 직접 고를 수 있다', () => {
  const b = lengthTension();
  const t = foldEvents(b.events).tensions[0];
  const longId = t.sides.flatMap((s) => s.items).find((i) => i.canonicalKey === 'tag:too_long').ruleId;
  b.ledger = resolveTension(b.ledger, { tensionKey: 'tension:length', resolution: 'keep_observed', winnerRuleId: longId, ...b.nextStamp() }).ledger;
  const p = foldEvents(b.events);
  assert.equal(p.tensions.length, 0);
  assert.ok(p.layers.styleRules.some((r) => r.canonicalKey === 'tag:too_long'));
  assert.equal(p.layers.styleRules.some((r) => r.canonicalKey === 'tag:too_short'), false);
  // 없는 규칙을 고르면 해소되지 않는다(keep_observed로 넘어가 최신 관찰을 따른다).
  const c = lengthTension();
  c.ledger = resolveTension(c.ledger, { tensionKey: 'tension:length', resolution: 'keep_observed', loserRuleId: 'styleRules::tag:too_short', ...c.nextStamp() }).ledger;
  assert.equal(foldEvents(c.events).layers.styleRules.some((r) => r.canonicalKey === 'tag:too_short'), false);
});

test('「상황에 따라」는 두 규칙에 상황 조건을 붙이고, 조건 규칙을 지우면 모순을 다시 연다', () => {
  const b = lengthTension();
  b.ledger = resolveTension(b.ledger, { tensionKey: 'tension:length', resolution: 'contextual', condition: '초안은 짧게, 보고서는 자세하게', ...b.nextStamp() }).ledger;
  const p = foldEvents(b.events);
  assert.equal(p.tensions.length, 0);
  for (const key of ['tag:too_long', 'tag:too_short']) {
    const rule = p.layers.styleRules.find((r) => r.canonicalKey === key);
    assert.equal(rule.situation, '초안은 짧게, 보고서는 자세하게');
    assert.match(rule.ruleText, /상황 조건: 초안은 짧게, 보고서는 자세하게\)\.$/);
  }
  assert.equal(p.layers.voice.find((r) => r.canonicalKey === 'tension:length').shortText, '초안은 짧게, 보고서는 자세하게.');
  b.ledger = retractMemory(b.ledger, { targetLayer: 'voice', canonicalKey: 'tension:length', ...b.nextStamp() }).ledger;
  const reopened = foldEvents(b.events);
  assert.equal(reopened.tensions.length, 1);
  assert.equal(reopened.tensions[0].reopened, true);
  assert.ok(!exportLedger(b.ledger).includes('보고서는 자세하게'));
});

// ─── 5. 봉인 예측 ──────────────────────────────────────────────────

test('동점은 반올림 전 원점수 차이로 판정한다', () => {
  const w = { directness: 0.0499996, warmth: 0, evidence: 0, boldness: 0, conciseness: 0 };
  const p = predictChoice(w, { axes: { directness: 1 } }, { axes: {} });
  assert.equal(p.pick, 'tie', '반올림하면 0.05가 되지만 원점수는 문턱 아래다');
});

test('1·2라운드 기각 태그가 축 가중치에 더해져 같은 선택이라도 3라운드 예측이 달라진다', () => {
  const run = (r1Tags, r2Tags) => {
    const b = builder();
    b.present('r1', 1, { directness: 1 }, { warmth: 1 });
    b.choose('r1', 'A', r1Tags);
    b.present('r2', 2, { evidence: 1 }, { conciseness: 1 });
    b.choose('r2', 'B', r2Tags);
    const spec = buildTradeoffPairSpec('directness', 'conciseness');
    return predictChoice(computeAxisWeights(b.events), spec.optionA, spec.optionB, { details: computeAxisDetails(b.events) });
  };
  assert.equal(run([], []).pick, 'tie');
  const long = run([], ['too_long']);
  assert.equal(long.pick, 'B');
  assert.equal(long.reason, '앞서 「너무 길다」가 아쉽다고 하셔서 핵심만 짧게 압축하는 쪽이 더 뚜렷했고, 그래서 짧은 압축을 지킨 쪽을 골랐어요.');
  const intro = run(['cliche_intro'], []);
  assert.equal(intro.pick, 'A');
  assert.match(intro.reason, /말투를 지킨 쪽을 골랐어요\.$/);
  const details = computeAxisDetails((() => { const b = builder(); b.present('x', 1, { directness: 1 }, { warmth: 1 }); b.choose('x', 'A', ['too_stiff']); return b.events; })());
  assert.ok(details.evidence.warmth.some((e) => e.kind === 'tag' && e.tag === 'too_stiff'));
});

test('예측 이유는 화면에 바로 쓰는 한국어 한 문장이고, 동점이면 반반이라고 적은 까닭을 말한다', () => {
  const w = { directness: 0.5, warmth: -0.5, evidence: -0.5, boldness: 0, conciseness: 0.5 };
  const spec = buildTradeoffPairSpec('directness', 'conciseness');
  const tie = predictChoice(w, spec.optionA, spec.optionB);
  assert.equal(tie.pick, 'tie');
  assert.equal(tie.reason, '말투와 자세함을 비슷하게 중요하게 보셔서 이번엔 반반이라고 적었어요.');
  const a = predictChoice({ directness: 1, warmth: -1, evidence: 0, boldness: 0, conciseness: 0 }, { axes: { directness: 1 } }, { axes: { warmth: 1 } });
  assert.equal(a.reason, '앞선 선택에서 결론부터 단호하게 말하는 쪽이 더 뚜렷해서, 말투를 지킨 쪽을 골랐어요.');
});

test('사전에 없는 딜레마 답은 예외 없이 건너뛴다', () => {
  const b = builder();
  b.dilemma('dilemma_voice_format', 'single');
  const forged = [...b.events, { ...b.events[0], id: 'f1', seq: 2, payload: { dilemmaId: 'dilemma_unknown', choiceId: 'x' } }, { ...b.events[0], id: 'f2', seq: 3, payload: { dilemmaId: 'dilemma_voice_format', choiceId: 'nope' } }];
  assert.doesNotThrow(() => computeAxisDetails(forged));
  assert.deepEqual(computeAxisWeights(forged), computeAxisWeights(b.events));
});

test('기각 메모는 피한 이유에만 쓰고, 빗나감 확인 답만 적은 사례는 「이유를 알려 줌」으로 표기한다', () => {
  const b = builder();
  b.present('r3', 3, { directness: 1 }, { warmth: 1 }, { prediction: { sealed: true, pick: 'B', scoreDiff: -1, rationale: '' } });
  b.choose('r3', 'A', [], '저쪽은 너무 돌려 말했다');
  b.ledger = recordMissFollowup(b.ledger, { roundId: 'r3', note: '첫 줄에 결론이 있어서 끌렸다', ...b.nextStamp() }).ledger;
  const ex = foldEvents(b.events).layers.exemplars[0];
  assert.equal(ex.reason, '첫 줄에 결론이 있어서 끌렸다.');
  assert.equal(ex.rejectReason, '저쪽은 너무 돌려 말했다');
  assert.equal(ex.reasonKind, 'miss_explain');
  assert.equal(ex.sourceLabel, '이유를 알려 줌');
  assert.equal(ex.source, 'corrected');
  assert.ok(!ex.shortText.includes('돌려 말했다'));
});

test('예측 통계 문구: 판단 보류만 있으면 보류 횟수만, 기록이 없으면 해요체로 적는다', () => {
  assert.equal(formatPredictionLabel({ total: 1, hits: 0, ties: 1 }), '판단 보류 1번');
  assert.equal(formatPredictionLabel({ total: 0, hits: 0, ties: 0 }), '아직 예측 기록이 없어요');
  const meta = compileAll(foldEvents([])).genieMd;
  assert.ok(meta.includes('아직 예측 기록이 없어요'));
});

// ─── 6. 컴파일러 ───────────────────────────────────────────────────

function taskSession() {
  const b = builder();
  b.session();
  b.context('신제품 출시 보도자료', '첫 문단이 막막');
  b.present('r1', 1, { directness: 1 }, { warmth: 1 }, {
    textA: '신제품 출시 보도자료는 첫 줄에 출시일을 씁니다.', textB: '신제품 출시 보도자료를 천천히 풉니다.',
  });
  b.choose('r1', 'A', ['too_cold'], '신제품 출시 보도자료 둘째 안은 길었다');
  b.context('투자자 월간 서신');
  return b;
}

test('과제를 끄면 사례와 메모 속 과제 이름까지 「이 작업」으로 바꿔 네 출력 어디에도 새지 않는다', () => {
  const c = compileAll(foldEvents(taskSession().events));
  for (const out of outputsOf(c)) {
    assert.ok(!out.includes('신제품 출시 보도자료'), out.slice(0, 80));
    assert.ok(!out.includes('투자자 월간 서신'));
  }
  assert.ok(c.genieMd.includes('이 작업은 첫 줄에 출시일을 씁니다.'));
  assert.ok(c.genieMd.includes('이 작업을 천천히 풉니다.'));
});

test('과제를 끄면 동명사 꼬리를 뗀 과제명(예: 대본 도입부 쓰기 → 대본 도입부)도 사례에서 가린다', () => {
  const b = builder();
  b.session();
  b.context('유튜브 영상 대본 도입부 쓰기', '첫 줄이 막막');
  b.present('r1', 1, { directness: 1 }, { warmth: 1 }, {
    textA: '유튜브 영상 대본 도입부를 다듬을 때는 첫 문장부터 확인하세요.',
    textB: '유튜브 영상 대본 도입부를 여기까지 써 오느라 애쓰셨어요.',
  });
  b.choose('r1', 'A', ['too_long'], '초반이 길다');
  const c = compileAll(foldEvents(b.events));
  for (const out of outputsOf(c)) {
    assert.ok(!out.includes('유튜브 영상 대본 도입부'), out.slice(0, 120));
  }
  assert.ok(c.genieMd.includes('이 작업을 다듬을 때는'));
});

test('과제를 켜면 가장 최근 과제 1건만 넣고, currentTaskKey로 다른 과제를 고를 수 있다', () => {
  const p = foldEvents(taskSession().events);
  const on = compileAll(p, { includeCurrentTask: true });
  assert.ok(on.genieMd.includes('투자자 월간 서신'));
  assert.ok(!on.genieMd.includes('지금 하는 일: 신제품 출시 보도자료'));
  assert.ok(!on.genieMd.includes('신제품 출시 보도자료는'), '고르지 않은 과제 이름은 사례에서도 가린다');
  const picked = compileAll(p, { includeCurrentTask: true, currentTaskKey: taskKey('신제품 출시 보도자료') });
  assert.ok(picked.genieMd.includes('지금 하는 일: 신제품 출시 보도자료.'));
  assert.ok(!picked.genieMd.includes('투자자 월간 서신'));
});

test('같은 뜻의 규칙(기각 태그와 축 규칙)은 한 줄로 합친다', () => {
  const p = foldEvents(standardSession().events);
  assert.ok(p.layers.voice.some((r) => r.canonicalKey === 'axis:tone'));
  const c = compileAll(p);
  assert.ok(c.dedupedCount >= 2);
  for (const out of outputsOf(c)) {
    const lead = ['뻔한 서론 없이 첫 문장에 핵심 결론부터', '뻔한 서론 대신 첫 문장에 핵심 결론부터', '부드러운 도입 대신 첫 문장에 결론을 단호하게'].filter((t) => out.includes(t));
    assert.ok(lead.length <= 1, `결론 우선 규칙이 두 줄: ${lead.join(' / ')}`);
    const concise = ['긴 설명 대신 핵심만 서너 문장으로 압축', '군더더기 설명 대신 핵심만 압축'].filter((t) => out.includes(t));
    assert.ok(concise.length <= 1, `압축 규칙이 두 줄: ${concise.join(' / ')}`);
  }
  const recommend = (c.chatgpt.howToRespond.match(/추천안 하나/g) ?? []).length;
  assert.ok(recommend <= 1);
});

test('ChatGPT 둘째 칸에 피할 예를 좋은 예 바로 뒤에 넣고 생략 수를 칸별로 알린다', () => {
  const b = builder();
  b.present('r1', 1, { directness: 1 }, { warmth: 1 }, { textA: '결론부터 씁니다.', textB: '서론이 깁니다.' });
  b.choose('r1', 'A', ['cliche_intro']);
  b.present('r2', 2, { evidence: 1 }, { conciseness: 1 }, { textA: '숫자를 듭니다.', textB: '짧게 씁니다.' });
  b.choose('r2', 'A');
  const c = compileAll(foldEvents(b.events));
  const lines = c.chatgpt.howToRespond.split('\n');
  const avoid = lines.findIndex((l) => l.startsWith('- 피할 예 「서론이 깁니다.」'));
  assert.ok(avoid > 0);
  assert.match(lines[avoid - 1], /^- 좋은 예 「결론부터 씁니다\.」/);
  assert.equal(c.chatgpt.box1Omitted + c.chatgpt.box2Omitted, c.chatgpt.omittedCount);
  assert.equal(c.chatgpt.omittedItems, c.chatgpt.omittedCount);
  assert.ok(c.claude.text.includes('<avoid>서론이 깁니다.</avoid>'));
});

test('라이브용 경량 지침은 예산 안에서 사례를 먼저 담고 넘치는 항목만 통째로 뺀다', () => {
  const p = foldEvents(standardSession().events);
  const full = compileForLive(p);
  assert.equal(full.maxChars, LIVE_MAX_CHARS);
  assert.ok(full.length <= LIVE_MAX_CHARS);
  assert.equal(full.omittedCount, 0);
  const tight = compileForLive(p, { maxChars: 420 });
  assert.ok(tight.length <= 420, String(tight.length));
  assert.ok(tight.omittedCount > 0);
  assert.ok(tight.text.includes('- 좋은 예:'), '사례가 뒤에서 잘리지 않는다');
  assert.ok(!tight.text.includes('소통의 결'));
  assert.ok(full.text.indexOf('형식과 톤 사례') < full.text.indexOf('판단 원칙'));
});

test('capturedDate는 진짜 YYYY-MM-DD일 때만 쓰고 아니면 기록 시각의 날짜를 쓴다', () => {
  const b = builder();
  b.add('context.stated', { topic: '날짜 시험 과제', capturedDate: '2026-02-30' });
  b.add('context.stated', { topic: '두 번째 과제', capturedDate: '2026-11-30' });
  const tasks = Object.fromEntries(foldEvents(b.events).layers.context.tasks.map((t) => [t.topic, t.capturedDate]));
  assert.equal(tasks['날짜 시험 과제'], '2026-12-02');
  assert.equal(tasks['두 번째 과제'], '2026-11-30');
});

test('캐릭터 필터는 정상 한국어 「측정 불가」는 두고 영문 캐릭터 말투 지칭은 막는다', () => {
  assert.equal(containsMascotVoice('측정 불가 항목은 표로 따로 정리한다'), false);
  assert.equal(containsMascotVoice('측정 불가!'), true);
  assert.equal(containsMascotVoice('[측정 불가] 디버그'), true);
  for (const bad of ['Marine 말투로 보고해', 'answer in Marine style', 'talk like Marine', 'Mongle character voice', 'Kkamong처럼']) {
    assert.equal(containsMascotVoice(bad), true, bad);
  }
  for (const ok of ['submarine 사진 설명', 'marine biology 보고서', 'like marine life documentaries']) {
    assert.equal(containsMascotVoice(ok), false, ok);
  }
  const b = builder();
  b.add('feedback.corrected', { targetLayer: 'styleRules', canonicalKey: 'custom:m', ruleText: '측정 불가 항목은 표로 따로 정리한다 (이유)', shortText: '측정 불가 항목은 표로 따로 정리한다.' });
  b.add('feedback.corrected', { targetLayer: 'voice', canonicalKey: 'custom:en', ruleText: 'Answer in Marine style (짧게)', shortText: 'Answer in Marine style.' });
  const c = compileAll(foldEvents(b.events));
  assert.equal(c.filteredCount, 1);
  assert.ok(c.genieMd.includes('측정 불가 항목은 표로'));
  assert.ok(!/marine/i.test(c.genieMd));
});

test('사례 층 이름표는 초보자가 읽기 쉬운 말이다', () => {
  assert.equal(LAYER_LABELS.exemplars, '마음에 든 글 사례');
});

// ─── 7. 모드와 대사 ────────────────────────────────────────────────

test('위로 신호: 「AI 지침 만들기」는 신호가 아니고, 「포기」는 부정형을 빼고 가벼운 신호다', () => {
  assert.equal(detectDistress('AI 지침 만들기'), 'none');
  assert.equal(detectDistress('끝까지 포기하지 않을래'), 'none');
  assert.equal(detectDistress('포기 안 해'), 'none');
  assert.equal(detectDistress('포기 말고 해 보자'), 'none');
  assert.equal(detectDistress('그냥 포기하고 싶어'), 'mild');
  assert.equal(detectDistress('번아웃이라 다 포기하고 싶어'), 'heavy');
});

test('봉투를 보류하면 고르기 전 대사도 반반이라고 적었다고 맞춘다', () => {
  const s = getGenieSpeech('mongle', 'predictionSealed', { tie: true });
  assert.equal(s.stage, 'predictionSealedTie');
  assert.ok(s.text.startsWith("이번엔 '반반'이라고 적었어!"));
  assert.equal(getGenieSpeech('mongle', 'predictionSealed', { pick: 'tie' }).stage, 'predictionSealedTie');
  assert.equal(getGenieSpeech('mongle', 'predictionSealed', { pick: 'A' }).stage, 'predictionSealed');
  assert.ok(!getGenieSpeech('mongle', 'predictionTie').text.includes('비워'));
});

test('위로 모드 1라운드 도착 대사는 공감과 지금 할 일을 한 줄에 담는다', () => {
  const m = selectGenieMode(null, { frustration: '첫 문단이 막막해요' });
  const s = getGenieSpeech('mongle', 'abIntro', m);
  assert.equal(s.text, '막막했겠다… 내가 두 가지로 써 봤어! 마음 가는 쪽만 골라 줘.');
  assert.equal(s.modeTag, '곁에 있는 중');
  assert.ok((s.text.match(/!/g) ?? []).length <= 1, '느낌표를 줄인 차분한 말투');
});

test('네 모드는 대사가 실제로 다르고, 펫의 꼬리표와 대사가 맞는다', () => {
  assert.match(getGenieSpeech('mongle', 'exportReady', { mode: 'teacher' }).text, /여기서 하나만 짚어 줄게!/);
  assert.match(getGenieSpeech('mongle', 'abChosen', { mode: 'friend' }).text, /어디가 제일 끌렸어\?/);
  assert.notEqual(getGenieSpeech('mongle', 'abChosen', { mode: 'teacher' }).text, getGenieSpeech('mongle', 'abChosen', { mode: 'friend' }).text);
  const petLoading = getGenieSpeech('mongle', 'loading', { mode: 'pet' });
  assert.equal(petLoading.modeTag, '기다리는 중');
  assert.match(petLoading.text, /기다리/);
  const petIdle = getGenieSpeech('mongle', 'idle', { mode: 'pet' });
  assert.equal(petIdle.modeTag, '반기는 중');
  assert.match(petIdle.text, /반가워/);
  assert.equal(selectGenieMode(null, { stage: 'waiting' }).mode, 'pet');
});

test('3막 둘째·셋째 질문과 4막 기다리는 동안은 첫 안내 대사를 되풀이하지 않는다', () => {
  assert.equal(getGenieSpeech('mongle', 'dilemmaIntro', { variant: 0 }).stage, 'dilemmaIntro');
  for (const variant of [1, 2]) {
    const s = getGenieSpeech('mongle', 'dilemmaIntro', { variant });
    assert.equal(s.stage, 'dilemmaNext');
    assert.ok(!s.text.includes('질문 세 개'));
  }
  assert.equal(getGenieSpeech('mongle', 'dilemmaIntro', { questionIndex: 2 }).stage, 'dilemmaNext');
  const loading = getGenieSpeech('mongle', 'proofIntro', { loading: true });
  assert.equal(loading.stage, 'proofLoading');
  assert.ok(!loading.text.includes('왔어'));
  assert.match(getGenieSpeech('mongle', 'proofIntro').text, /두 개 왔어/);
});

test('1막 입력과 듣는 단계의 표정은 일자 눈 대신 궁금한 얼굴이다', () => {
  for (const stage of ['askContext', 'listening']) assert.equal(getGenieSpeech('mongle', stage).expression, '궁금함');
});

// ─── 최종 마감 패치(Fable 5.2 최종 재검증 잔여 P1·P2) ────────────────

test('서랍에서 고친 과제 기억도 원래 과제 이름을 지녀, 스위치를 끄면 사례 속 원래 이름과 고친 이름을 모두 가린다', () => {
  const b = builder();
  b.session('work');
  const original = '신제품 출시 보도자료 쓰기';
  b.context(original, '첫 문단이 막막해요');
  b.present('r1', 1, { directness: 1 }, { warmth: 1 }, {
    textA: '신제품 출시 보도자료 쓰기라면 결론부터 말합니다. 사내 교육 자료 만들기도 같은 방식입니다.',
  });
  b.choose('r1', 'A', ['cliche_intro'], '서론이 길어요');
  const key = taskKey(original);
  b.ledger = editMemory(b.ledger, {
    targetLayer: 'context', canonicalKey: key, ruleText: '지금 하는 일: 사내 교육 자료 만들기.', shortText: '지금 하는 일: 사내 교육 자료 만들기.', ...b.nextStamp(),
  }).ledger;
  const profile = foldEvents(b.events);
  const task = profile.layers.context.tasks.find((t) => t.canonicalKey === key);
  assert.ok(task?.overridden, '고친 과제 기억이다');
  assert.equal(task.topic, original, '고쳐도 원래 과제 이름(topic)을 지닌다');
  assert.equal(task.frustration, '첫 문단이 막막해요');
  assert.deepEqual(task.topicAliases, ['사내 교육 자료 만들기']);
  const off = compileAll(profile, { includeCurrentTask: false });
  for (const text of outputsOf(off)) {
    assert.doesNotMatch(text, /신제품 출시 보도자료/, '스위치 OFF면 원래 과제 이름이 사례에 나가지 않는다');
    assert.doesNotMatch(text, /사내 교육 자료/, '스위치 OFF면 고친 과제 이름도 사례에 나가지 않는다');
  }
  const on = compileAll(profile, { includeCurrentTask: true, currentTaskKey: key });
  assert.match(on.genieMd, /사내 교육 자료 만들기/, '스위치를 켜면 고친 과제 글이 그대로 나간다');
});

test('과제 철회로 원문이 비워진 정정은 말투 방향 override로 남지 않는다', () => {
  const b = builder();
  b.session('work');
  const topic = '분기 실적 발표 메일 쓰기';
  b.context(topic);
  b.present('r1', 1, { directness: 1 }, { warmth: 1 });
  b.choose('r1', 'A');
  b.add('feedback.corrected', {
    targetLayer: 'voice', canonicalKey: 'axis:tone', polarity: -1, taskKey: taskKey(topic),
    ruleText: `${topic}에서는 따뜻한 말투로 쓴다 (직접 고침)`, shortText: '따뜻한 말투로 쓴다.', reason: '4막 정정',
  });
  const before = foldEvents(b.events).layers.voice.find((it) => it.canonicalKey === 'axis:tone');
  assert.equal(before.overridden, true, '철회 전에는 정정이 방향을 바꾼다');
  assert.equal(before.dimension.polarity, -1);
  b.ledger = retractMemory(b.ledger, { targetLayer: 'context', canonicalKey: taskKey(topic), targetType: 'task', ...b.nextStamp() }).ledger;
  const redacted = b.events.find((e) => e.type === 'feedback.corrected');
  assert.equal(redacted.redacted, true, '과제 철회가 정정 원문을 비웠다');
  const after = foldEvents(b.events).layers.voice.find((it) => it.canonicalKey === 'axis:tone');
  assert.ok(after, 'A/B 선택에서 온 말투 규칙은 남는다');
  assert.equal(after.overridden, false, '비워진 정정은 override가 아니다');
  assert.equal(after.dimension.polarity, 1, '말투 방향은 실제 선택(단호함)을 따른다');

  // 본문이 모두 빈 정정(redacted 표시가 없어도)도 건너뛴다.
  const c = builder();
  c.session('work');
  c.present('r1', 1, { directness: 1 }, { warmth: 1 });
  c.choose('r1', 'A');
  c.add('feedback.corrected', { targetLayer: 'voice', canonicalKey: 'axis:tone', polarity: -1, ruleText: '', shortText: '' });
  assert.equal(foldEvents(c.events).layers.voice.find((it) => it.canonicalKey === 'axis:tone').overridden, false);
});
