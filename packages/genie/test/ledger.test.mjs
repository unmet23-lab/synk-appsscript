import test from 'node:test';
import assert from 'node:assert/strict';
import {
  appendEvent, createLedger, editMemory, exportLedger, foldEvents, recordMissFollowup, resolveTension, restoreLedger,
  retractMemory, reviveMemory, compileAll, taskKey,
} from '../src/index.mjs';
import { builder, standardSession } from './helpers.mjs';

test('사건을 더하면 seq가 1부터 하나씩 는다', () => {
  const b = standardSession();
  assert.deepEqual(b.events.map((e) => e.seq), b.events.map((_, i) => i + 1));
  assert.ok(b.events.every((e) => e.schemaVersion === 1 && e.origin === 'live'));
});

test('검증에 실패한 사건은 원장에 들어가지 않고 오류를 낸다', () => {
  assert.throws(() => appendEvent(createLedger(), { type: 'session.started', origin: 'live', timestamp: '2026-12-02T00:00:00Z', payload: { character: 'mongle', domain: 'work', age: 30 } }), /나이·성별·국적/);
});

test('같은 roundId의 두 번째 선택은 무시하고 첫 선택만 유효하다', () => {
  const b = builder();
  b.present('r1', 1, { directness: 1 }, { warmth: 1 });
  const first = b.choose('r1', 'A');
  const second = b.choose('r1', 'B');
  const third = b.choose('r1', 'A');
  assert.equal(first.accepted, true);
  assert.equal(second.accepted, false);
  assert.equal(second.reason, 'duplicate_round_choice');
  assert.equal(third.accepted, false);
  assert.equal(b.events.filter((e) => e.type === 'ab.chosen').length, 1);
});

test('제시되지 않은 라운드의 선택과 같은 id의 사건은 받지 않는다', () => {
  const b = builder();
  assert.equal(b.choose('ghost', 'A').reason, 'unknown_round');
  b.session();
  const dup = appendEvent(b.ledger, { id: b.events[0].id, type: 'domain.changed', origin: 'live', timestamp: '2026-12-02T11:00:00Z', payload: { domain: 'growth' } });
  assert.equal(dup.accepted, false);
  assert.equal(dup.reason, 'duplicate_id');
});

test('접기는 원장에 중복 선택이 섞여 있어도 첫 선택만 쓴다', () => {
  const b = builder();
  b.present('r1', 1, { directness: 1 }, { warmth: 1 });
  b.choose('r1', 'A');
  const forged = [...b.events, { ...b.events[1], id: 'forged', seq: 3, payload: { roundId: 'r1', chosenId: 'B', rejectTags: [], note: '' } }];
  const p = foldEvents(forged);
  assert.ok(p.axisWeights.directness > 0);
  assert.ok(p.axisWeights.warmth < 0);
});

test('철회하면 이전 민감 본문을 파기하고 묘비를 남긴다', () => {
  const b = builder();
  b.session();
  b.context('회사 구조조정 비밀 계획', '팀원에게 말 못 해서 막막');
  const key = foldEvents(b.events).layers.context.tasks[0].canonicalKey;
  assert.match(key, /^task:[0-9a-f]{16}$/);
  const s = b.nextStamp();
  const res = retractMemory(b.ledger, { targetLayer: 'context', canonicalKey: key, ...s });
  const ctx = res.ledger.events.find((e) => e.type === 'context.stated');
  assert.equal(ctx.redacted, true);
  assert.equal(ctx.payload.topic, '');
  assert.equal(ctx.payload.frustration, '');
  assert.equal(ctx.payload.skillLevel, 'beginner');
  assert.equal(res.event.type, 'memory.retracted');
  assert.equal(res.event.source, 'retracted');
  assert.ok(!exportLedger(res.ledger).includes('구조조정'));
  const p = foldEvents(res.ledger.events);
  assert.equal(p.layers.context.tasks.length, 0);
  assert.deepEqual(p.retractedKeys.map((k) => k.canonicalKey), [key]);
});

test('사례 철회는 두 시안 본문과 메모를 모두 비운다', () => {
  const b = builder();
  b.present('r1', 1, { directness: 1 }, { warmth: 1 }, { textA: '민감한 시안 A', textB: '민감한 시안 B' });
  b.choose('r1', 'A', [], '민감한 메모');
  const s = b.nextStamp();
  const { ledger } = retractMemory(b.ledger, { targetLayer: 'exemplars', canonicalKey: 'round:r1', ...s });
  assert.ok(!exportLedger(ledger).includes('민감한'));
  assert.equal(foldEvents(ledger.events).layers.exemplars.length, 0);
});

test('묘비 뒤 같은 키의 새 근거는 자동 부활하지 않고 승인 대기에 오른다', () => {
  const b = builder();
  b.present('r1', 1, { directness: 1 }, { warmth: 1 });
  b.choose('r1', 'A', ['cliche_intro']);
  b.ledger = retractMemory(b.ledger, { targetLayer: 'styleRules', canonicalKey: 'tag:cliche_intro', ...b.nextStamp() }).ledger;
  assert.equal(foldEvents(b.events).layers.styleRules.length, 0);
  b.present('r2', 2, { evidence: 1 }, { conciseness: 1 });
  b.choose('r2', 'A', ['cliche_intro']);
  const p = foldEvents(b.events);
  assert.equal(p.layers.styleRules.some((r) => r.canonicalKey === 'tag:cliche_intro'), false);
  assert.equal(p.pendingRevivals.length, 1);
  assert.equal(p.pendingRevivals[0].canonicalKey, 'tag:cliche_intro');
  assert.match(p.pendingRevivals[0].preview, /서론/);
  b.ledger = reviveMemory(b.ledger, { targetLayer: 'styleRules', canonicalKey: 'tag:cliche_intro', ...b.nextStamp() }).ledger;
  const after = foldEvents(b.events);
  assert.equal(after.pendingRevivals.length, 0);
  assert.ok(after.layers.styleRules.some((r) => r.canonicalKey === 'tag:cliche_intro'));
  assert.equal(after.retractedKeys.length, 0);
});

test('직접 수정은 규칙 글을 바꾸고 출처를 「직접 말함」으로 둔다', () => {
  const b = standardSession();
  const { ledger } = editMemory(b.ledger, {
    targetLayer: 'styleRules', canonicalKey: 'tag:too_long', ruleText: '긴 설명 대신 다섯 줄 안으로 쓴다 (모바일로 읽기 때문)', shortText: '다섯 줄 안으로 쓴다.', ...b.nextStamp(),
  });
  const rule = foldEvents(ledger.events).layers.styleRules.find((r) => r.canonicalKey === 'tag:too_long');
  assert.equal(rule.shortText, '다섯 줄 안으로 쓴다.');
  assert.equal(rule.source, 'declared');
  assert.equal(rule.sourceLabel, '직접 말함');
});

test('빗나감 확인 답은 같은 roundId라도 한 번 받아 corrected로 올린다', () => {
  const b = standardSession();
  const res = recordMissFollowup(b.ledger, { roundId: 'r3', note: '짧은 쪽이 읽기 편했어요', ...b.nextStamp() });
  assert.equal(res.accepted, true);
  assert.equal(res.reason, 'miss_followup');
  assert.equal(res.event.source, 'corrected');
  const again = recordMissFollowup(res.ledger, { roundId: 'r3', note: '또', ...b.nextStamp() });
  assert.equal(again.accepted, false);
  const hitRound = recordMissFollowup(res.ledger, { roundId: 'r1', note: '예측 없는 라운드', ...b.nextStamp() });
  assert.equal(hitRound.accepted, false);
});

test('모순 해소 사건을 기록한다', () => {
  const b = standardSession();
  const res = resolveTension(b.ledger, { tensionKey: 'tension:length', resolution: 'contextual', conditionText: '채팅은 짧게, 보고서는 길게 쓴다', ...b.nextStamp() });
  assert.equal(res.event.type, 'tension.resolved');
  assert.equal(res.event.payload.resolution, 'contextual');
  assert.throws(() => resolveTension(b.ledger, { tensionKey: 'tension:length', resolution: 'maybe', ...b.nextStamp() }));
});

test('내보내기와 덮어쓰기 복원은 원장을 그대로 되돌린다', () => {
  const b = standardSession();
  const json = exportLedger(b.ledger);
  const { ledger, report } = restoreLedger(createLedger(), json, { mode: 'replace' });
  assert.equal(report.added, b.events.length);
  assert.equal(exportLedger(ledger), json);
  assert.throws(() => restoreLedger(createLedger(), '{not json', { mode: 'replace' }), /JSON/);
  assert.throws(() => restoreLedger(createLedger(), json, { mode: 'append' }));
});

test('병합 복원은 id 중복을 없애고 (timestamp, seq, id) 순으로 seq를 다시 매긴다', () => {
  const pc = standardSession('live');
  const phone = builder('demo');
  phone.session('creative');
  phone.context('단편 소설 첫 장', '');
  const shared = pc.events.slice(0, 3);
  const incoming = { format: 'synk-genie-ledger', schemaVersion: 1, events: [...shared, ...phone.events] };
  const { ledger, report } = restoreLedger(pc.ledger, incoming, { mode: 'merge' });
  assert.equal(report.duplicates, 3);
  assert.equal(report.added, phone.events.length);
  assert.equal(ledger.events.length, pc.events.length + phone.events.length);
  assert.deepEqual(ledger.events.map((e) => e.seq), ledger.events.map((_, i) => i + 1));
  const keys = ledger.events.map((e) => [e.timestamp, e.id]);
  const sorted = [...keys].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
  assert.deepEqual(keys.map((k) => k[0]), sorted.map((k) => k[0]));
});

test('병합 결과는 어느 쪽에서 합치든 같고 두 번 합쳐도 같다', () => {
  const a = standardSession('live');
  const c = builder('demo');
  c.session('growth');
  c.context('영어 회화 공부 계획', '매일 못 해서 답답');
  const ab = restoreLedger(a.ledger, exportLedger(c.ledger), { mode: 'merge' }).ledger;
  const ba = restoreLedger(c.ledger, exportLedger(a.ledger), { mode: 'merge' }).ledger;
  assert.equal(exportLedger(ab), exportLedger(ba));
  const twice = restoreLedger(ab, exportLedger(ab), { mode: 'merge' }).ledger;
  assert.equal(exportLedger(twice), exportLedger(ab));
});

test('철회 뒤 옛 백업을 병합해도 지운 본문이 되살아나지 않는다', () => {
  const b = builder();
  b.session();
  b.context('비밀 인수합병 건', '');
  const oldBackup = exportLedger(b.ledger);
  const key = foldEvents(b.events).layers.context.tasks[0].canonicalKey;
  const { ledger } = retractMemory(b.ledger, { targetLayer: 'context', canonicalKey: key, ...b.nextStamp() });
  const merged = restoreLedger(ledger, oldBackup, { mode: 'merge' }).ledger;
  assert.ok(!exportLedger(merged).includes('인수합병'));
  const replaced = restoreLedger(createLedger(), [...JSON.parse(oldBackup).events, ...ledger.events.slice(-1)], { mode: 'replace' }).ledger;
  assert.ok(!exportLedger(replaced).includes('인수합병'));
});

test('복원은 잘못된 사건을 세어 빼고 나머지를 받는다', () => {
  const b = standardSession();
  const events = [...JSON.parse(exportLedger(b.ledger)).events, { id: 'bad', seq: 99, schemaVersion: 1, origin: 'live', timestamp: '2026-12-02T12:00:00Z', type: 'context.stated', source: 'declared', payload: { gender: 'x' } }];
  const { report } = restoreLedger(createLedger(), { events }, { mode: 'replace' });
  assert.equal(report.rejected, 1);
  assert.equal(report.added, b.events.length);
});

test('「지금 하는 일」을 지우면 그 주제로 만든 라운드, 사례, 비교 과제 원문도 함께 지워진다', () => {
  const topic = '비밀 합병 발표문';
  const b = builder();
  b.session();
  b.context(topic, '발표 날짜가 새면 안 돼요');
  const key = taskKey(topic);
  const presentTask = (rid, idx) => b.add('ab.presented', {
    roundId: rid, roundIndex: idx, axis: 'x', taskKey: key, displayOrder: ['A', 'B'],
    optionA: { id: 'A', text: `${topic}은 결론부터 씁니다. 첫 줄에 날짜를 둡니다.`, excerpt: `${topic}은 결론부터 씁니다.`, axes: { directness: 1 } },
    optionB: { id: 'B', text: `${topic}을 앞에 두고 막막하셨죠.`, axes: { warmth: 1 } },
  });
  presentTask('t1', 1);
  b.choose('t1', 'A', ['too_cold'], `${topic} 첫 줄이 좋았다`);
  presentTask('t2', 2);
  b.choose('t2', 'B');
  b.add('memory.edited', { targetLayer: 'exemplars', canonicalKey: 'round:t2', reason: '이 사례가 더 나답다' });
  b.add('proof.judged', { proofId: 'p1', taskPrompt: `${topic} 초안을 써 줘`, taskKey: key, leftSource: 'genie', chosenSide: 'left', choseGenie: true, blind: true, pairOrigin: 'live', revisionCount: 0 });
  b.present('other', 1, { directness: 1 }, { warmth: 1 }, { textA: '다른 주제 시안 A', textB: '다른 주제 시안 B' });
  b.choose('other', 'A');
  const before = foldEvents(b.events);
  assert.ok(before.layers.exemplars.some((e) => e.roundId === 't1'));

  const { ledger } = retractMemory(b.ledger, { targetLayer: 'context', canonicalKey: key, ...b.nextStamp() });
  const profile = foldEvents(ledger.events);
  const outputs = [
    exportLedger(ledger),
    JSON.stringify(profile),
    JSON.stringify(compileAll(profile, { includeCurrentTask: true })),
    JSON.stringify(compileAll(profile)),
  ];
  for (const out of outputs) {
    assert.ok(!out.includes(topic), '주제 글이 남았다');
    assert.ok(!out.includes('비밀 합병'), '주제 일부가 남았다');
    assert.ok(!out.includes('이 사례가 더 나답다'), '사례 수정 글이 남았다');
  }
  assert.deepEqual(profile.layers.exemplars.map((e) => e.roundId), ['other']);
  assert.equal(profile.proofStats.live.total, 1);

  // 옛 백업을 합쳐도 지운 원문이 되살아나지 않는다.
  const merged = restoreLedger(ledger, exportLedger(b.ledger), { mode: 'merge' }).ledger;
  assert.ok(!exportLedger(merged).includes(topic));
});

test('taskKey 없이 기록된 옛 라운드도 시안에 주제가 그대로 들어 있으면 과제와 함께 지운다', () => {
  const topic = '연봉 협상 메일';
  const b = builder();
  b.session();
  b.context(topic);
  b.present('old', 1, { directness: 1 }, { warmth: 1 }, { textA: `${topic}은 숫자부터 씁니다.`, textB: `${topic}을 천천히 씁니다.` });
  b.choose('old', 'A', [], '숫자부터가 좋다');
  const { ledger } = retractMemory(b.ledger, { targetLayer: 'context', canonicalKey: taskKey(topic), ...b.nextStamp() });
  assert.ok(!exportLedger(ledger).includes(topic));
  assert.ok(!exportLedger(ledger).includes('숫자부터가 좋다'));
});
