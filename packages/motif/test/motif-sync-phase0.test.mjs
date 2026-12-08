import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CAS_CONFLICT_KINDS,
  PHASE0_CONDITIONS,
  SYNC_LIMITS,
  buildBalancedLatinSquare,
  classifyProposalSensitivity,
  compactLedgerEvents,
  compileMicroPackets,
  createEvent,
  createLatinSquareAssignments,
  createPhase0Counterexamples,
  createSyntheticPhase0Study,
  evaluatePhase0Study,
  foldLedger,
  generateSyntheticControlPacket,
  mergeAgeStatus,
  mergeMotifCompartments,
  prepareSyncPayload,
  resolveVirtualIndices,
  runPhase0SyntheticSelfCheck,
  utf8JsonBytes,
  validateLatinSquareAssignments,
  validateSyntheticControlPacket,
} from '../src/index.mjs';

// 자료는 모두 지어낸 것이다
const NOW = '2026-12-07T08:00:00.000Z';
const ts = n => new Date(Date.parse('2026-11-01T00:00:00.000Z') + n * 60_000).toISOString();
const FOLD = { subjectId: 'u1', compartmentId: 'personal', now: NOW };
const ev = (id, n, kind, payload = {}, extra = {}) => createEvent({ id, ts: ts(n), kind, subject_id: 'u1', payload, ...extra });

function bigLedger() {
  const list = [];
  let n = 0;
  list.push(ev('cat', n++, 'category_selected', { category_id: 'work_chief' }));
  for (let i = 0; i < 60; i++) list.push(ev(`fb${i}`, n++, 'persona_feedback', { axis: 'warmth', direction: i % 2 ? 'up' : 'down', scope: 'work' }));
  for (let i = 0; i < 150; i++) list.push(ev(`bd${i}`, n++, 'brief_delivered', { host_id: i % 3 ? 'claude' : 'gemini' }));
  for (let i = 0; i < 80; i++) list.push(ev(`cc${i}`, n++, 'card_copied', {}));
  for (let i = 0; i < 60; i++) list.push(ev(`ep${i}`, n++, 'explore_predicted', { question_id: `q${i % 5}`, predicted_option: `o${i}` }));
  for (let i = 0; i < 40; i++) list.push(ev(`cd${i}`, n++, 'core_declared', { slot_key: 'answer_length', value: `길이 ${i}` }));
  list.push(ev('core-keep', n++, 'core_declared', { slot_key: 'answer_structure', value: '표 위주' }));
  for (let i = 0; i < 30; i++) list.push(ev(`dl${i}`, n++, 'event_deleted', { target_event_id: `cd${i}` }));
  list.push(ev('lock1', n++, 'persona_locked', { scope: 'global', axis: 'humor', value: 0.2 }));
  list.push(ev('mirror', n++, 'quarantine_proposed', { proposal_id: 'p1', slot_key: 'industry', claim: '카페', evidence: '대화' }));
  list.push(ev('src1', n++, 'core_declared', { slot_key: 'assertiveness', value: '단정 줄이기' }, { source_personal_event_id: 'personal-x' }));
  list.push(ev('sw', n++, 'category_switched', { next_category_id: 'study_pacemaker', mode: 'A' }));
  for (let i = 0; i < 30; i++) list.push(ev(`oc${i}`, n++, 'outcome_recorded', { proposal_id: 'p1', adopted: i % 2 === 0, edit_count: i }));
  for (let i = 0; i < 120; i++) list.push(ev(`rc${i}`, n++, 'brief_delivered', { host_id: 'chatgpt' }));
  return list;
}

test('compactLedgerEvents: 오래된 삭제 · 대체 사건만 앵커로 접고 foldLedger 결과가 100% 같다(CA13 · GA15)', () => {
  const list = bigLedger();
  const before = foldLedger(list, FOLD);
  const unchanged = compactLedgerEvents(list, { subject_id: 'u1', compartment_id: 'personal' });
  assert.equal(unchanged.compacted, false, '상한 아래면 그대로');
  assert.equal(unchanged.events, list);

  const r = compactLedgerEvents(list, { subject_id: 'u1', compartment_id: 'personal', tombstones: ['cd0'] }, { maxEvents: 200, keepRecent: 50, now: NOW });
  assert.equal(r.compacted, true);
  assert.equal(r.equivalent, true);
  assert.ok(r.removed > 250, `removed ${r.removed}`);
  assert.ok(r.events.length < list.length - 250);
  assert.deepEqual(foldLedger(r.events, FOLD), before);
  assert.deepEqual(r.meta.tombstones, ['cd0'], '메타 톰스톤 보존');
  const ids = new Set(r.events.map(e => e.id));
  for (const keep of ['cat', 'core-keep', 'lock1', 'mirror', 'src1', 'sw', 'cd39', 'bd149', 'cc79', 'oc0', ...Array.from({ length: 30 }, (_, i) => `dl${i}`), ...Array.from({ length: 60 }, (_, i) => `fb${i}`)]) {
    assert.ok(ids.has(keep), `보존: ${keep}`);
  }
  for (const gone of ['cd0', 'cd29', 'bd0', 'cc0', 'ep0', 'oc1']) assert.ok(!ids.has(gone), `압축: ${gone}`);
  assert.equal(r.events.filter(e => e.kind === 'compacted_checkpoint').length, 1);
  // 최근 50건은 원래 순서 그대로
  assert.deepEqual(r.events.slice(-50).map(e => e.id), list.slice(-50).map(e => e.id));
  // 가상 색인이 압축 전 위치를 되살린다
  const v = resolveVirtualIndices(r.events);
  const swPos = r.events.findIndex(e => e.id === 'sw');
  assert.equal(v[swPos], list.findIndex(e => e.id === 'sw'));
  assert.equal(v[r.events.length - 1], list.length - 1);

  // 압축 뒤 새로 붙는 사건(전환 전 성격 피드백 삭제 · 새 선언)도 압축 전 원장과 같은 결과
  const tail = [ev('late-del', 9000, 'event_deleted', { target_event_id: 'fb3' }), ev('late-core', 9001, 'core_declared', { slot_key: 'conclusion_order', value: '결론 먼저' })];
  assert.deepEqual(foldLedger([...r.events, ...tail], FOLD), foldLedger([...list, ...tail], FOLD));

  // 두 번째 압축(앞선 앵커 흡수)도 동치
  const more = [...r.events, ...Array.from({ length: 100 }, (_, i) => ev(`bx${i}`, 10000 + i, 'brief_delivered', { host_id: 'gemini' }))];
  const r2 = compactLedgerEvents(more, { subject_id: 'u1', compartment_id: 'personal' }, { maxEvents: 100, keepRecent: 20, now: NOW });
  assert.equal(r2.compacted, true);
  assert.equal(r2.events.filter(e => e.kind === 'compacted_checkpoint').length, 1);
  assert.deepEqual(foldLedger(r2.events, FOLD), foldLedger([...list, ...more.slice(r.events.length)], FOLD));
  assert.equal(r2.meta.compaction.count, 1);
});

test('compactLedgerEvents: 통째 삭제 헤더 앞은 손대지 않고 헤더 뒤 구간만 압축한다', () => {
  const list = [
    ev('old', 0, 'core_declared', { slot_key: 'answer_length', value: '짧게' }),
    { id: 'wipe-header-1', ts: ts(1), kind: 'wipe_header', subject_id: 'u1', compartment_id: 'personal', sensitivity_tag: null, memory_version: 0, wipe_epoch: 1, purged: true, payload: {} },
    ...Array.from({ length: 40 }, (_, i) => ev(`b${i}`, 2 + i, 'card_copied')),
    ev('after', 50, 'core_declared', { slot_key: 'answer_length', value: '길게' }),
  ];
  const r = compactLedgerEvents(list, { subject_id: 'u1', compartment_id: 'personal' }, { force: true, keepRecent: 2, now: NOW });
  assert.equal(r.compacted, true);
  assert.deepEqual(r.events.slice(0, 2).map(e => e.id), ['old', 'wipe-header-1']);
  assert.deepEqual(foldLedger(r.events, FOLD), foldLedger(list, FOLD));
});

test('prepareSyncPayload: T1이면 sensitive_raw 본문을 벗기고(CA10), 회사 칸은 개인 패킷을 뺀다', () => {
  const events = [
    ev('a', 1, 'core_declared', { slot_key: 'answer_length', value: '짧게' }),
    ev('raw', 2, 'core_declared', { slot_key: 'time_budget', value: '천식 흡입기 사용' }, { sensitivity_tag: 'sensitive_raw' }),
    ev('gone', 3, 'core_declared', { slot_key: 'answer_structure', value: '표' }),
  ];
  const state = foldLedger(events, FOLD);
  const packets = compileMicroPackets(state, { now: NOW });
  const t1 = prepareSyncPayload({ state, events, meta: { tombstones: ['gone'] }, packets, effectiveTrialTier: 'T1' });
  const raw = t1.events.find(e => e.id === 'raw');
  assert.equal(raw.payload, null);
  assert.equal(raw.payload_stripped_t1, true);
  assert.equal(raw.sensitivity_tag, 'sensitive_raw', '불변 메타는 남는다');
  assert.equal(t1.events.find(e => e.id === 'gone').purged, true);
  assert.equal(t1.events.find(e => e.id === 'gone').payload, null);
  assert.equal(t1.events.find(e => e.id === 'a').payload.value, '짧게');
  assert.equal(t1.stripped_t1_count, 1);
  assert.ok(!JSON.stringify(t1.bundle).includes('천식'));
  assert.ok(t1.packets.packets.routine_life, '개인 칸은 5종 유지');
  assert.equal(t1.meta.trial_tier, 'T1');
  const t2 = prepareSyncPayload({ state, events, packets, effectiveTrialTier: 'T2' });
  assert.equal(t2.events.find(e => e.id === 'raw').payload.value, '천식 흡입기 사용');

  const company = prepareSyncPayload({ events: [], meta: { compartment_id: 'company' }, packets: { work_biz: { items: [] }, routine_life: { items: [] }, relation_philosophy: { items: [] }, study: { items: [] } } });
  assert.deepEqual(Object.keys(company.packets).sort(), ['study', 'work_biz']);
});

const side = (extra = {}) => ({ status: 'active', wipeEpoch: 1, last_wipe_id: 'w1', events: [], tombstones: [], confirmSeq: 0, cardCheckpointId: null, age_status: 'unknown', ...extra });
const rside = (extra = {}) => ({ status: 'active', wipeEpoch: 1, lastWipeId: 'w1', confirmSeq: 0, cardCheckpointId: null, personalCascadeWipeIds: [], bundle: { meta: { tombstones: [], age_status: 'unknown' }, events: [] }, remoteQuarantine: [], ...extra });

test('mergeMotifCompartments CA2: 같은 에포크여도 파기 ID가 다르면 원격 파기를 무조건 적용하고, 더 새 로컬 파기는 밀어 올린다', () => {
  assert.deepEqual(mergeMotifCompartments({ local: side(), remote: rside({ status: 'wiped', lastWipeId: 'w2' }) }), { action: 'apply_remote_wipe', targetWipeEpoch: 1, wipeId: 'w2' });
  assert.deepEqual(mergeMotifCompartments({ local: side(), remote: rside({ status: 'wiped', wipeEpoch: 2, lastWipeId: 'w1' }) }), { action: 'apply_remote_wipe', targetWipeEpoch: 2, wipeId: 'w1' });
  assert.deepEqual(mergeMotifCompartments({ local: side(), remote: rside({ wipeEpoch: 3, lastWipeId: 'w3' }) }), { action: 'apply_remote_wipe', targetWipeEpoch: 3, wipeId: 'w3' });
  assert.deepEqual(mergeMotifCompartments({ local: side({ status: 'wiped', wipeEpoch: 2, last_wipe_id: 'w9' }), remote: rside() }), { action: 'push_local_wipe', targetWipeEpoch: 2, wipeId: 'w9', hasNewEvents: false });
  // 이미 적용한 같은 파기면 병합으로 진행
  const same = mergeMotifCompartments({ local: side({ events: [ev('n1', 1, 'card_copied')] }), remote: rside({ status: 'wiped' }) });
  assert.equal(same.action, 'merged');
  assert.deepEqual(same.events.map(e => e.id), ['n1']);
});

test('mergeMotifCompartments: 톰스톤 합집합은 본문을 물리 제거하고(삭제가 이김), CA11 본문 있는 로컬 사건을 우선 보존한다', () => {
  const body = ev('x', 1, 'core_declared', { slot_key: 'answer_length', value: '짧게' }, { sensitivity_tag: 'sensitive_raw' });
  const stripped = { ...body, payload: null, payload_stripped_t1: true };
  const del = ev('y', 2, 'core_declared', { slot_key: 'answer_structure', value: '표' });
  const r = mergeMotifCompartments({
    local: side({ events: [body, del] }),
    remote: rside({ bundle: { meta: { tombstones: ['y'] }, events: [stripped, del] } }),
    now: NOW,
  });
  assert.equal(r.action, 'merged');
  assert.equal(r.events.find(e => e.id === 'x').payload.value, '짧게', '스트립 사본이 본문을 덮지 못함');
  const y = r.events.find(e => e.id === 'y');
  assert.equal(y.payload, null);
  assert.equal(y.purged, true);
  assert.deepEqual(r.tombstones, ['y']);
  // 반대로 로컬이 스트립 사본이고 원격에 본문이 있으면 본문 유지
  const r2 = mergeMotifCompartments({ local: side({ events: [stripped] }), remote: rside({ bundle: { meta: {}, events: [body] } }) });
  assert.equal(r2.events[0].payload.value, '짧게');
});

test('mergeMotifCompartments CA5 · GD2 · CD2: 새 개인 연쇄 파기 ID가 오면 원격에 없던 로컬 전용 계보 사본만 톰스톤 + 물리 제거하고 원격 신규 사본은 보호한다', () => {
  const mirror = createEvent({ id: 'm1', ts: ts(1), kind: 'company_sync_mirrored', subject_id: 'u1', compartment_id: 'company', source_personal_event_id: 'p-ev-1', payload: { slot_key: 'answer_length', value: '짧게' } });
  const own = createEvent({ id: 'c1', ts: ts(2), kind: 'core_declared', subject_id: 'u1', compartment_id: 'company', payload: { slot_key: 'recurring_tasks', value: '주간 보고' } });
  // 서버가 연쇄 파기 시점에 옛 사본 m1을 지운 뒤 새로 만든 정상 사본(GF2: 파기 이후 생성 표식을 단다)
  const fresh = { ...createEvent({ id: 'm2', ts: ts(3), kind: 'company_sync_mirrored', subject_id: 'u1', compartment_id: 'company', source_personal_event_id: 'p-ev-2', payload: { slot_key: 'answer_structure', value: '표' } }), source_personal_wipe_epoch: 2, source_personal_wipe_id: 'cw-1' };
  const local = side({ compartmentId: 'company', events: [mirror, own], personalCascadeWipeIds: [] });
  const r = mergeMotifCompartments({ local, remote: rside({ compartmentId: 'company', personalCascadeWipeIds: ['cw-1'], bundle: { meta: {}, events: [own, fresh] } }) });
  assert.deepEqual(r.new_personal_cascade_wipe_ids, ['cw-1']);
  assert.deepEqual(r.cascade_purged_event_ids, ['m1']);
  assert.equal(r.events.find(e => e.id === 'm1').payload, null);
  assert.equal(r.events.find(e => e.id === 'm2').payload.value, '표', '원격 신규 사본 보호');
  assert.equal(r.events.find(e => e.id === 'c1').payload.value, '주간 보고');
  assert.ok(r.tombstones.includes('m1'));
  assert.ok(!r.tombstones.includes('m2'));
  // 원격에도 있는 사본(서버가 남긴 사본)은 로컬 본문이 이겨도 지우지 않는다
  const both = mergeMotifCompartments({ local: side({ compartmentId: 'company', events: [fresh] }), remote: rside({ compartmentId: 'company', personalCascadeWipeIds: ['cw-1'], bundle: { meta: {}, events: [fresh] } }) });
  assert.deepEqual(both.cascade_purged_event_ids, []);
  // 이미 톰스톤된 사본은 다시 지우지 않는다(GB2: 이미 아는 연쇄 ID라도 표식 없는 살아 있는 사본은 지운다 — r3 GB2 시험)
  const again = mergeMotifCompartments({ local: { ...local, events: r.events, tombstones: r.tombstones, personalCascadeWipeIds: ['cw-1'] }, remote: rside({ compartmentId: 'company', personalCascadeWipeIds: ['cw-1'], bundle: { meta: {}, events: [own] } }) });
  assert.deepEqual(again.cascade_purged_event_ids, []);
});

test('mergeMotifCompartments CA18 · GA14: 원격이 더 높은 confirm_seq 또는 같은 seq의 다른 체크포인트를 확정하면 로컬 오프라인 확인 사건을 버린다', () => {
  const shared = ev('s1', 1, 'core_declared', { slot_key: 'answer_length', value: '짧게' });
  const localOnly = [
    ev('wc', 2, 'weekly_confirmed', { confirm_seq: 1, card_checkpoint_id: 'cp-local' }),
    ev('wr', 3, 'weekly_rolled_back', { confirm_seq: 1 }),
    ev('cs', 4, 'category_selected', { category_id: 'creative_mate' }),
    ev('cx', 5, 'category_switch_cancelled', {}),
    ev('ok', 6, 'core_declared', { slot_key: 'answer_structure', value: '표' }),
  ];
  const higher = mergeMotifCompartments({ local: side({ events: [shared, ...localOnly], confirmSeq: 1, cardCheckpointId: 'cp-local' }), remote: rside({ confirmSeq: 2, cardCheckpointId: 'cp-remote', bundle: { meta: {}, events: [shared] } }) });
  assert.equal(higher.conflicted_cas_dropped, true);
  assert.equal(higher.cas_winner, 'remote');
  assert.deepEqual(higher.dropped_event_ids.sort(), ['cs', 'cx', 'wc', 'wr']);
  assert.deepEqual(higher.events.map(e => e.id), ['s1', 'ok']);
  assert.equal(higher.confirmSeq, 2);
  assert.equal(higher.cardCheckpointId, 'cp-remote');
  const sameSeq = mergeMotifCompartments({ local: side({ events: [shared, localOnly[0]], confirmSeq: 2, cardCheckpointId: 'cp-a' }), remote: rside({ confirmSeq: 2, cardCheckpointId: 'cp-b', bundle: { meta: {}, events: [shared] } }) });
  assert.equal(sameSeq.conflicted_cas_dropped, true);
  assert.equal(sameSeq.cardCheckpointId, 'cp-b');
  const localWins = mergeMotifCompartments({ local: side({ events: [shared, localOnly[0]], confirmSeq: 3, cardCheckpointId: 'cp-a' }), remote: rside({ confirmSeq: 2, cardCheckpointId: 'cp-b', bundle: { meta: {}, events: [shared] } }) });
  assert.equal(localWins.conflicted_cas_dropped, false);
  assert.equal(localWins.confirmSeq, 3);
  assert.equal(localWins.cardCheckpointId, 'cp-a');
  assert.ok(localWins.events.some(e => e.id === 'wc'));
  assert.ok(CAS_CONFLICT_KINDS.includes('weekly_card_confirmed') && CAS_CONFLICT_KINDS.includes('weekly_card_rolled_back'));
});

test('mergeMotifCompartments GA13: 연령 상태는 minor_under_14 > minor_14_18 > adult > unknown 단조 병합, 안전 플래그는 OR', () => {
  assert.equal(mergeAgeStatus('adult', 'unknown'), 'adult');
  assert.equal(mergeAgeStatus('unknown', 'adult'), 'adult');
  assert.equal(mergeAgeStatus('adult', 'minor_14_18'), 'minor_14_18');
  assert.equal(mergeAgeStatus('minor_14_18', 'minor_under_14'), 'minor_under_14');
  assert.equal(mergeAgeStatus('minor_under_14', 'adult'), 'minor_under_14');
  const r = mergeMotifCompartments({ local: side({ age_status: 'adult', storage_frozen_under_14: false, access_quarantined: true }), remote: rside({ bundle: { meta: { age_status: 'unknown', storage_frozen_under_14: true, access_quarantined: false }, events: [] } }) });
  assert.equal(r.age_status, 'adult', 'unknown이 adult를 되돌리지 못함');
  assert.equal(r.storage_frozen_under_14, true);
  assert.equal(r.access_quarantined, true);
  const minor = mergeMotifCompartments({ local: side({ age_status: 'adult', meta: { sensitive_derived_consent: true, destination_sensitive_consents: { a: { consented: true } } } }), remote: rside({ bundle: { meta: { age_status: 'minor_14_18' }, events: [] } }) });
  assert.equal(minor.age_status, 'minor_14_18');
  assert.equal(minor.meta.sensitive_derived_consent, false);
  assert.deepEqual(minor.meta.destination_sensitive_consents, {});
});

test('mergeMotifCompartments: 원격 검역소 제안은 중복 없이 quarantine_proposed로만 들어오고 자동 승격되지 않는다', () => {
  const existing = ev('q-local', 1, 'quarantine_proposed', { proposal_id: 'rq_1', slot_key: 'industry', claim: '카페 운영', evidence: '대화' });
  const r = mergeMotifCompartments({
    local: side({ events: [existing] }),
    remote: rside({ remoteQuarantine: [
      { id: 'rq_1', slot_key: 'industry', claim: '카페 운영', evidence: '대화', created_at: ts(2) },
      { id: 'rq_2', slot_key: 'review_rhythm', claim: '주 2회 복습', evidence: '대화', created_at: ts(3), destinationKey: 'remote_mcp:gemini_web' },
      { id: 'rq_2', slot_key: 'review_rhythm', claim: '중복', evidence: '', created_at: ts(4) },
    ] }),
  });
  assert.deepEqual(r.quarantine_added_ids, ['rq_2']);
  assert.equal(r.events.filter(e => e.kind === 'quarantine_proposed').length, 2);
  assert.equal(r.events.some(e => e.kind === 'quarantine_approved'), false);
  const state = foldLedger(r.events, FOLD);
  assert.deepEqual(state.quarantine.map(q => [q.id, q.status]), [['rq_1', 'pending'], ['rq_2', 'pending']]);
  assert.equal(state.universal_core.review_rhythm, undefined, '자동 원장 승격 없음');
});

test('createLatinSquareAssignments: 5조건 윌리엄스 균형 라틴 방진, 참가자당 과반 실제 과업과 교차 과업 2건 이상', () => {
  const square = buildBalancedLatinSquare();
  assert.equal(square.length, 10);
  const plan = createLatinSquareAssignments({ participants: 12 });
  assert.equal(plan.validation.ok, true, plan.validation.reasons.join(','));
  assert.equal(plan.participants.length, 12);
  for (const p of plan.participants) {
    assert.equal(p.tasks.length, 10);
    for (const c of PHASE0_CONDITIONS) assert.equal(p.tasks.filter(t => t.condition === c).length, 2, `${p.participant_id} ${c}`);
    assert.ok(p.tasks.filter(t => t.source === 'past_month_real' && t.disclosed_after_guide).length >= 5);
    assert.ok(p.tasks.filter(t => t.cross_domain_unstyled).length >= 2);
  }
  // 열마다 첫 5명은 서로 다른 행 → 첫 과업 조건이 모두 다르다
  assert.equal(new Set(plan.participants.slice(0, 5).map(p => p.sequence[0])).size, 5);
  assert.deepEqual(createLatinSquareAssignments({ participants: 12 }), plan, '같은 씨앗이면 같은 배정');
  assert.notDeepEqual(createLatinSquareAssignments({ participants: 12, seed: 7 }).participants.map(p => p.tasks.map(t => t.source)), plan.participants.map(p => p.tasks.map(t => t.source)));
  const eight = createLatinSquareAssignments({ participants: [{ id: 'A' }, { participant_id: 'B' }], tasksPerParticipant: 8 });
  assert.equal(eight.validation.ok, true);
  assert.deepEqual(eight.participants.map(p => p.participant_id), ['A', 'B']);
  assert.throws(() => createLatinSquareAssignments({ participants: 0 }));
  assert.throws(() => createLatinSquareAssignments({ participants: 3, tasksPerParticipant: 3 }));
  assert.throws(() => createLatinSquareAssignments({ participants: ['A', 'A'] }));
  const broken = JSON.parse(JSON.stringify(plan));
  broken.participants[0].tasks.forEach(t => { t.source = 'standard_set'; t.cross_domain_unstyled = false; });
  assert.deepEqual(validateLatinSquareAssignments(broken).reasons.filter(r => r.startsWith(broken.participants[0].participant_id)).sort(), [`${broken.participants[0].participant_id}:CROSS_TASKS_UNDER_2`, `${broken.participants[0].participant_id}:REAL_TASKS_UNDER_50`]);
});

test('generateSyntheticControlPacket: 카테고리 · 직군 · 세대 · 항목 수 · 길이 ±10% 5차원 정합, 어긋나면 불합격', () => {
  const target = { categoryId: 'work_chief', occupationGroup: 'solo_business', generationCohort: '30s', items: [{ text: '결론을 먼저 세 줄로 정리해 주세요' }, { text: '견적 비교는 표 형식으로 보고 싶어요' }, { text: '주간 보고는 화요일 오전에 준비합니다' }] };
  const { packet, validation } = generateSyntheticControlPacket({ targetPacket: target, seed: 3 });
  assert.equal(validation.ok, true, JSON.stringify(validation));
  assert.equal(packet.items.length, 3);
  assert.equal(packet.categoryId, 'work_chief');
  assert.ok(Math.abs(validation.char_ratio - 1) <= 0.1);
  assert.deepEqual(generateSyntheticControlPacket({ targetPacket: target, seed: 3 }).packet, packet, '결정론');
  const long = generateSyntheticControlPacket({ targetPacket: { ...target, items: [{ text: '매주 월요일 아침에는 지난주 매출과 고객 문의를 한 장으로 정리해서 팀과 공유하고, 이번 주 우선순위 세 가지를 정해 둡니다' }, { text: '짧게' }] }, seed: 9 });
  assert.equal(long.validation.ok, true, JSON.stringify(long.validation));
  assert.equal(validateSyntheticControlPacket(target, { ...packet, occupationGroup: 'student' }).checks.occupation_match, false);
  assert.equal(validateSyntheticControlPacket(target, { ...packet, generationCohort: '40s' }).ok, false);
  assert.equal(validateSyntheticControlPacket(target, { ...packet, categoryId: 'routine_coach' }).ok, false);
  assert.equal(validateSyntheticControlPacket(target, { ...packet, items: packet.items.slice(0, 2) }).checks.item_count_match, false);
  assert.equal(validateSyntheticControlPacket(target, { ...packet, items: packet.items.map(i => ({ text: i.text + i.text })) }).checks.length_within_tolerance, false);
  assert.equal(validateSyntheticControlPacket(target, { ...packet, items: target.items }).checks.no_target_leak, false);
  assert.equal(validateSyntheticControlPacket({ ...target, occupationGroup: undefined }, { ...packet, occupationGroup: undefined }).ok, false, '결측은 불합격');
  assert.throws(() => generateSyntheticControlPacket({ targetPacket: { items: [] } }));
});

test('evaluatePhase0Study: 합성 12명 합격, 6종 반례는 지정 관문 불합격, 결측 · 0건 · 목표군 밖 외부 참가자는 불합격', () => {
  const study = createSyntheticPhase0Study();
  const ok = evaluatePhase0Study(study);
  assert.equal(ok.pass, true, JSON.stringify(ok.gates.map(g => [g.id, g.reasons])));
  assert.equal(ok.gates.length, 6);
  for (const c of createPhase0Counterexamples()) {
    const r = evaluatePhase0Study(c.study);
    assert.equal(r.pass, false, c.name);
    assert.ok(r.failed.includes(c.expectFail), `${c.name}: ${r.failed}`);
  }
  const empty = evaluatePhase0Study({});
  assert.equal(empty.pass, false);
  assert.deepEqual(empty.failed.sort(), ['day1_declared', 'domain_contamination', 'layer_contribution', 'pairwise_win_rate', 'sample_requirements', 'synthetic_barnum']);
  assert.equal(evaluatePhase0Study(null).pass, false);
  const outsider = JSON.parse(JSON.stringify(study));
  outsider.participants.forEach((p, i) => { if (i < 6) p.target_group = 'marketing_team'; });
  const r = evaluatePhase0Study(outsider);
  assert.ok(r.failed.includes('sample_requirements'));
  assert.ok(r.gates[0].reasons.includes('EXTERNAL_TARGET_GROUP_INVALID'));
  const missingJudge = JSON.parse(JSON.stringify(study));
  delete missingJudge.contamination[0].judge_b;
  assert.ok(evaluatePhase0Study(missingJudge).failed.includes('domain_contamination'));
  const fewReal = JSON.parse(JSON.stringify(study));
  fewReal.tasks.forEach(t => { if (t.participant_id === 'SYN-01') t.disclosed_after_guide = false; });
  assert.ok(evaluatePhase0Study(fewReal).gates[0].reasons.includes('SYN-01:REAL_TASKS_UNDER_50'));
  assert.equal(runPhase0SyntheticSelfCheck().ok, true);
});

// ───────────── 3사 교차 검수 회귀(GD1~GD14 · CD1~CD7 · Carbon D1~D7) ─────────────

test('GD1 · CD4 · Carbon D2: 로컬 에포크가 더 높으면 원격이 wiped여도 낮은 에포크로 되돌리지 않고 로컬 파기를 밀어 올린다', () => {
  const offline = ev('after-wipe', 10, 'core_declared', { slot_key: 'answer_length', value: '짧게' });
  const old = ev('old-remote', 5, 'core_declared', { slot_key: 'answer_structure', value: '표' });
  const active = mergeMotifCompartments({ local: side({ wipeEpoch: 2, last_wipe_id: 'w2', events: [offline] }), remote: rside({ status: 'wiped', wipeEpoch: 1, lastWipeId: 'w1', bundle: { meta: {}, events: [old] } }) });
  assert.deepEqual(active, { action: 'push_local_wipe', targetWipeEpoch: 2, wipeId: 'w2', hasNewEvents: true });
  const activeVsActive = mergeMotifCompartments({ local: side({ wipeEpoch: 3, last_wipe_id: 'w3', events: [offline] }), remote: rside({ wipeEpoch: 1, bundle: { meta: {}, events: [old] } }) });
  assert.equal(activeVsActive.action, 'push_local_wipe');
  assert.equal(activeVsActive.events, undefined, '낮은 에포크 원격 사건을 합치지 않는다');
  const wiped = mergeMotifCompartments({ local: side({ status: 'wiped', wipeEpoch: 2, last_wipe_id: 'w2' }), remote: rside({ status: 'wiped', wipeEpoch: 1 }) });
  assert.deepEqual(wiped, { action: 'push_local_wipe', targetWipeEpoch: 2, wipeId: 'w2', hasNewEvents: false });
});

test('CD1 · GD1: 같은 에포크에서 원격 lastWipeId가 다르면 원격이 재활성화된 active여도 원격 파기를 적용하고, 병합 lastWipeId는 원격 우선', () => {
  assert.deepEqual(
    mergeMotifCompartments({ local: side({ events: [ev('l1', 1, 'card_copied')] }), remote: rside({ lastWipeId: 'w1b', bundle: { meta: {}, events: [ev('r1', 2, 'card_copied')] } }) }),
    { action: 'apply_remote_wipe', targetWipeEpoch: 1, wipeId: 'w1b' },
  );
  assert.deepEqual(mergeMotifCompartments({ local: side({ last_wipe_id: null }), remote: rside({ lastWipeId: 'w1' }) }), { action: 'apply_remote_wipe', targetWipeEpoch: 1, wipeId: 'w1' });
  assert.deepEqual(mergeMotifCompartments({ local: side(), remote: rside({ status: 'wiped', lastWipeId: null }) }), { action: 'apply_remote_wipe', targetWipeEpoch: 1, wipeId: null });
  const sameId = mergeMotifCompartments({ local: side(), remote: rside() });
  assert.equal(sameId.action, 'merged');
  assert.equal(sameId.lastWipeId, 'w1');
  const remoteNoId = mergeMotifCompartments({ local: side({ last_wipe_id: 'w1' }), remote: rside({ lastWipeId: null }) });
  assert.equal(remoteNoId.action, 'merged');
  assert.equal(remoteNoId.lastWipeId, 'w1');
  // 빈 원격은 같은 에포크면 병합으로 진행
  assert.equal(mergeMotifCompartments({ local: side({ wipeEpoch: 0, last_wipe_id: null }), remote: { status: 'empty' } }).action, 'merged');
});

test('GD3 · CD3 · Carbon D1: 압축 앵커는 kept_index_by_id · compacted_ids를 기록하고, 오프라인 사건이 끼어들어도 가상 색인이 어긋나지 않는다', () => {
  const list = bigLedger();
  const r = compactLedgerEvents(list, { subject_id: 'u1', compartment_id: 'personal' }, { maxEvents: 200, keepRecent: 50, now: NOW });
  const anchor = r.events.find(e => e.kind === 'compacted_checkpoint');
  assert.ok(anchor.payload.kept_index_by_id && typeof anchor.payload.kept_index_by_id === 'object');
  assert.deepEqual(anchor.payload.compacted_ids.sort(), Object.keys(anchor.payload.compacted_meta).sort());
  assert.equal(anchor.payload.kept_indices.length, Object.keys(anchor.payload.kept_index_by_id).length, '구판 kept_indices 호환 유지');
  assert.equal(anchor.payload.kept_index_by_id.sw, list.findIndex(e => e.id === 'sw'));
  assert.equal(anchor.payload.v_start, 0);
  // 보존 블록 한가운데 오프라인 사건이 끼어든다(병합 정렬 결과를 흉내)
  const swPos = r.events.findIndex(e => e.id === 'sw');
  const offline = ev('offline-fb', 9999, 'persona_feedback', { axis: 'warmth', direction: 'up', scope: 'work' });
  const inserted = [...r.events.slice(0, swPos - 3), offline, ...r.events.slice(swPos - 3)];
  const v = resolveVirtualIndices(inserted);
  for (const [i, e] of inserted.entries()) {
    if (anchor.payload.kept_index_by_id[e.id] !== undefined) assert.equal(v[i], anchor.payload.kept_index_by_id[e.id], `보존 사건 ${e.id}`);
  }
  const offPos = inserted.indexOf(offline);
  assert.ok(v[offPos] > v[offPos - 1] && v[offPos] < v[offPos - 1] + 1, '끼어든 사건은 직전 사건 뒤 소수 색인');
  assert.equal(v[inserted.length - 1], list.length - 1, '꼬리 사건 색인 불변');
  // D1: 전환 7일 이내 시각으로 접어 복원 지점이 실제로 있는 상태에서 검증한다(널 가드로 검증이 건너뛰어지지 않게)
  const FOLD_IN_WINDOW = { ...FOLD, now: ts(1000) };
  const before = foldLedger(list, FOLD_IN_WINDOW).persona.pre_switch_checkpoint;
  const after = foldLedger(inserted, FOLD_IN_WINDOW).persona.pre_switch_checkpoint;
  assert.ok(before, '전환 복원 지점이 있어야 한다');
  assert.ok(after, '끼어든 사건 뒤에도 전환 복원 지점이 있어야 한다');
  assert.ok(Number.isFinite(before._switch_event_index));
  assert.equal(after._switch_event_index, before._switch_event_index, '_switch_event_index 불변');
  assert.equal(after.valid, before.valid);
  // ID 맵이 없는 구판 앵커도 위치 방식으로 그대로 풀린다
  const legacy = r.events.map(e => (e === anchor ? { ...anchor, payload: { ...anchor.payload, kept_index_by_id: undefined, v_start: undefined, v_end: undefined } } : e));
  assert.deepEqual(resolveVirtualIndices(legacy), resolveVirtualIndices(r.events));
});

test('GD3 · CD3: 한쪽만 압축했거나 양쪽이 다르게 압축해도 병합은 흡수 사건을 재유입하지 않고 단일 앵커로 합쳐 판 번호가 2배가 되지 않는다', () => {
  const list = bigLedger();
  const expected = foldLedger(list, FOLD);
  const local = compactLedgerEvents(list, { subject_id: 'u1', compartment_id: 'personal' }, { maxEvents: 200, keepRecent: 50, now: NOW });
  // 1) 로컬만 압축, 원격은 압축 전 원장 그대로
  const m1 = mergeMotifCompartments({ local: side({ wipeEpoch: 0, last_wipe_id: null, events: local.events }), remote: rside({ wipeEpoch: 0, lastWipeId: null, bundle: { meta: {}, events: list } }), now: NOW });
  assert.equal(m1.action, 'merged');
  assert.equal(m1.events.filter(e => e.kind === 'compacted_checkpoint').length, 1);
  assert.deepEqual(m1.events.map(e => e.id), local.events.map(e => e.id), '흡수 사건 재유입 0건');
  assert.ok(m1.absorbed_dropped_ids.includes('bd0'));
  assert.equal(m1.events[0].kind, 'compacted_checkpoint', '앵커는 맨 앞');
  assert.deepEqual(foldLedger(m1.events, FOLD), expected);
  // 반대 방향(원격만 압축)도 같다
  const m1r = mergeMotifCompartments({ local: side({ wipeEpoch: 0, last_wipe_id: null, events: list }), remote: rside({ wipeEpoch: 0, lastWipeId: null, bundle: { meta: {}, events: local.events } }), now: NOW });
  assert.deepEqual(foldLedger(m1r.events, FOLD), expected);
  // 2) 양쪽이 다른 구간으로 압축 + 원격 쪽에 새 사건
  const remote = compactLedgerEvents(list, { subject_id: 'u1', compartment_id: 'personal' }, { maxEvents: 200, keepRecent: 120, now: NOW });
  assert.notEqual(remote.anchor_id, local.anchor_id);
  const tail = ev('tail-core', 9000, 'core_declared', { slot_key: 'conclusion_order', value: '결론 먼저' });
  const m2 = mergeMotifCompartments({ local: side({ wipeEpoch: 0, last_wipe_id: null, events: local.events }), remote: rside({ wipeEpoch: 0, lastWipeId: null, bundle: { meta: {}, events: [...remote.events, tail] } }), now: NOW });
  const anchors = m2.events.filter(e => e.kind === 'compacted_checkpoint');
  assert.equal(anchors.length, 1, '단일 앵커');
  assert.equal(anchors[0].id, local.anchor_id, 'v_end가 가장 큰 앵커가 기준');
  assert.equal(anchors[0].payload.memory_version_bumps, local.events[0].payload.memory_version_bumps, '판 번호 증가분 2배 폭주 없음');
  assert.deepEqual(foldLedger(m2.events, FOLD), foldLedger([...list, tail], FOLD));
  assert.equal(new Set(m2.events.map(e => e.id)).size, m2.events.length);
});

test('GD6 · CD5 · Carbon D6: 압축 · over_limit은 UTF-8 바이트로 잰다(한글 원장 2MiB 초과 시 압축 발동)', () => {
  const korean = '가'.repeat(700);
  const list = [ev('cat', 0, 'category_selected', { category_id: 'work_chief' })];
  for (let i = 0; i < 1000; i++) list.push(ev(`kb${i}`, 1 + i, 'brief_delivered', { host_id: 'claude', note: korean }));
  assert.ok(JSON.stringify(list).length < SYNC_LIMITS.compactAtBytes, '글자 수로는 상한 아래');
  assert.ok(utf8JsonBytes(list) > SYNC_LIMITS.maxBytes, 'UTF-8 바이트로는 2MiB 초과');
  const r = compactLedgerEvents(list, { subject_id: 'u1', compartment_id: 'personal' }, { now: NOW });
  assert.equal(r.compacted, true);
  assert.equal(r.over_limit, false);
  assert.ok(utf8JsonBytes(r.events) < SYNC_LIMITS.compactAtBytes);
  assert.deepEqual(foldLedger(r.events, FOLD), foldLedger(list, FOLD));
  // 접을 수 없는 한글 원장은 그대로 두되 over_limit을 바이트 기준으로 알린다
  const stuck = Array.from({ length: 1000 }, (_, i) => ev(`u${i}`, i, 'under_14_dismissed', { note: korean }));
  const s = compactLedgerEvents(stuck, { subject_id: 'u1', compartment_id: 'personal' }, { now: NOW });
  assert.equal(s.compacted, false);
  assert.equal(s.over_limit, true);
});

test('GD4 · Carbon D3: category_switched도 CAS 경합 집합이며, 양쪽이 서로 모르는 CAS 사건을 가지면 로컬 confirm_seq가 커도 원격 확정 분기가 이긴다', () => {
  assert.ok(CAS_CONFLICT_KINDS.includes('category_switched'));
  const shared = ev('s1', 1, 'core_declared', { slot_key: 'answer_length', value: '짧게' });
  const lsw = ev('lsw', 2, 'category_switched', { next_category_id: 'study_pacemaker', mode: 'A' });
  const lwc = ev('lwc', 3, 'weekly_confirmed', { confirm_seq: 5, card_checkpoint_id: 'cp-local' });
  const rsw = ev('rsw', 4, 'category_switched', { next_category_id: 'routine_coach', mode: 'A' });
  const r = mergeMotifCompartments({
    local: side({ events: [shared, lsw, lwc], confirmSeq: 5, cardCheckpointId: 'cp-local' }),
    remote: rside({ confirmSeq: 2, cardCheckpointId: 'cp-remote', bundle: { meta: {}, events: [shared, rsw] } }),
  });
  assert.equal(r.cas_forked, true);
  assert.equal(r.cas_winner, 'remote');
  assert.deepEqual(r.dropped_event_ids.sort(), ['lsw', 'lwc']);
  assert.deepEqual(r.events.map(e => e.id), ['s1', 'rsw']);
  assert.equal(r.confirmSeq, 2);
  assert.equal(r.cardCheckpointId, 'cp-remote');
  // 원격에 새 CAS 사건이 없으면(분기 아님) 기존처럼 confirm_seq가 큰 로컬이 이긴다
  const noFork = mergeMotifCompartments({ local: side({ events: [shared, lsw], confirmSeq: 5 }), remote: rside({ confirmSeq: 2, bundle: { meta: {}, events: [shared] } }) });
  assert.equal(noFork.cas_forked, false);
  assert.equal(noFork.cas_winner, 'local');
  assert.ok(noFork.events.some(e => e.id === 'lsw'));
});

test('GD5: 원격 검역소 제안의 질환 · 진단 · 수술 · 재무 원사실은 sensitive_raw로 분류되어 T1 업로드에서 본문이 스트립된다', () => {
  assert.equal(classifyProposalSensitivity('천식 진단을 받음', '대화'), 'sensitive_raw');
  assert.equal(classifyProposalSensitivity('작년에 무릎 수술을 받았다', ''), 'sensitive_raw');
  assert.equal(classifyProposalSensitivity('대출 3천만원 상환 중', ''), 'sensitive_raw');
  assert.equal(classifyProposalSensitivity('카페 운영', '대화'), 'daily_taste');
  const r = mergeMotifCompartments({
    local: side(),
    remote: rside({ remoteQuarantine: [
      { id: 'rq_h', slot_key: 'time_budget', claim: '천식 진단을 받음', evidence: '대화', created_at: ts(2) },
      { id: 'rq_f', slot_key: 'industry', claim: '개인 회생 절차 중', evidence: '', created_at: ts(3) },
      { id: 'rq_d', slot_key: 'industry', claim: '카페 운영', evidence: '대화', created_at: ts(4) },
    ] }),
  });
  const tag = id => r.events.find(e => e.id === `rq-${id}`).sensitivity_tag;
  assert.equal(tag('rq_h'), 'sensitive_raw');
  assert.equal(tag('rq_f'), 'sensitive_raw');
  assert.equal(tag('rq_d'), 'daily_taste');
  const up = prepareSyncPayload({ events: r.events, meta: {}, effectiveTrialTier: 'T1' });
  assert.ok(!JSON.stringify(up.bundle).includes('천식'));
  assert.ok(!JSON.stringify(up.bundle).includes('회생'));
  assert.ok(JSON.stringify(up.bundle).includes('카페 운영'));
});

test('Carbon D4: prepareSyncPayload는 메타와 상태의 연령 · 재잠금 · 격리 · 동결을 단조 병합하고 미성년이면 민감 동의와 관계 패킷을 뺀다', () => {
  const evs = [
    ev('cs', 1, 'consent_updated', { age_status: 'adult', sensitive_derived_consent: true, destination_id: 'remote_mcp:gemini_web', destination_consented: true }),
    ev('rv', 2, 'overlay_upserted', { guide_domain: 'relation_values', slot_key: 'value_axis', value: '정직을 중요하게 여김' }),
  ];
  const state = foldLedger(evs, FOLD);
  assert.equal(state.age_status, 'adult');
  const packets = compileMicroPackets(state, { now: NOW });
  const baseline = prepareSyncPayload({ state, events: evs, meta: {}, packets });
  assert.ok(baseline.packets.packets.relation_philosophy, '성인 · 동의면 관계 패킷 유지');
  const r = prepareSyncPayload({ state, events: evs, meta: { age_status: 'minor_14_18', access_quarantined: true, storage_frozen_under_14: true }, packets });
  assert.equal(r.meta.age_status, 'minor_14_18', '메타의 미성년이 상태 adult로 되돌려지지 않는다');
  assert.equal(r.meta.sensitive_derived_consent, false);
  assert.deepEqual(r.meta.destination_sensitive_consents, {});
  assert.equal(r.meta.access_quarantined, true);
  assert.equal(r.meta.storage_frozen_under_14, true);
  assert.equal(r.packets.packets.relation_philosophy, undefined);
  const relocked = prepareSyncPayload({ state, events: evs, meta: { minor_relocked: true }, packets });
  assert.equal(relocked.meta.minor_relocked, true);
  assert.equal(relocked.meta.age_status, 'adult');
  assert.equal(relocked.meta.sensitive_derived_consent, false);
  assert.equal(relocked.packets.packets.relation_philosophy, undefined);
});

const metaW = { categoryId: 'work_chief', occupationGroup: 'solo_business', generationCohort: '30s' };

test('GD13 · Carbon D7: 영문 · 숫자가 섞인 목표 패킷도 문자 · 토큰이 동시에 ±10% 안에 들고, 메타 누락은 예외', () => {
  for (const items of [
    ['Use Markdown tables for quarterly revenue', 'B2B/09:00-11:30'],
    ['결론은 3줄, KPI는 Notion 표로', 'Q4 OKR 리뷰 Slack 공유', '짧게'],
    ['API v2 migration checklist 정리'],
  ]) {
    for (const seed of [1, 7, 20261207]) {
      const target = { ...metaW, items: items.map(text => ({ text })) };
      const { validation, packet } = generateSyntheticControlPacket({ targetPacket: target, seed });
      assert.equal(validation.ok, true, JSON.stringify(validation));
      assert.ok(Math.abs(validation.char_ratio - 1) <= 0.1 && Math.abs(validation.token_ratio - 1) <= 0.1, JSON.stringify(validation));
      assert.equal(validateSyntheticControlPacket(target, packet).ok, true);
    }
  }
  assert.throws(() => generateSyntheticControlPacket({ targetPacket: { items: [{ text: 'Use Markdown tables' }] } }), /필수 메타/);
  assert.throws(() => generateSyntheticControlPacket({ targetPacket: { ...metaW, occupationGroup: '' , items: [{ text: '결론 먼저' }] } }), /필수 메타/);
});

test('GD9: 표본 관문은 고유 task_id 기준(중복 task_id는 불합격)', () => {
  const s = createSyntheticPhase0Study();
  const target = s.tasks.find(t => t.participant_id === 'SYN-01');
  // 과업 하나를 같은 task_id로 복제하고 다른 과업 하나를 지워 개수는 그대로 둔다
  const victim = s.tasks.findIndex(t => t.participant_id === 'SYN-01' && t.task_id !== target.task_id);
  s.tasks.splice(victim, 1, { ...target });
  const r = evaluatePhase0Study(s);
  assert.ok(r.failed.includes('sample_requirements'));
  assert.ok(r.gates[0].reasons.includes('DUPLICATE_TASK_ID_1'), r.gates[0].reasons.join(','));
  assert.equal(r.gates[0].metrics.per_participant['SYN-01'].tasks, 9, '중복은 한 번만 센다');
  // 8건 미만으로 떨어지면 범위 밖
  const s2 = createSyntheticPhase0Study();
  const mine = s2.tasks.filter(t => t.participant_id === 'SYN-02');
  for (const t of mine.slice(1, 4)) Object.assign(t, { task_id: mine[0].task_id });
  assert.ok(evaluatePhase0Study(s2).gates[0].reasons.includes('SYN-02:TASKS_7_OUT_OF_RANGE'));
});

test('GD10 · Carbon D5: 쌍대 비교는 미등록 참가자를 거부하고 등록 참가자마다 최소 1건이 없으면 결측 불합격', () => {
  const s = createSyntheticPhase0Study();
  s.pairwise = s.pairwise.filter(p => p.participant_id !== 'SYN-02');
  s.pairwise.push({ participant_id: 'GHOST', task_id: 'G-1', left: 'motif_full_packet', right: 'three_line_intro', winner: 'left' });
  const r = evaluatePhase0Study(s);
  const g = r.gates.find(x => x.id === 'pairwise_win_rate');
  assert.equal(g.pass, false);
  assert.ok(g.reasons.includes('SYN-02:PARTICIPANT_PAIRWISE_MISSING'), g.reasons.join(','));
  assert.ok(g.reasons.includes('GHOST:PAIRWISE_UNKNOWN_PARTICIPANT'));
});

test('GD11 · GD12 · CD7: 평점 비유한 값 · 부분 결측은 불합격, 평균 비교는 반올림 전 원본 값으로', () => {
  const nan = createSyntheticPhase0Study();
  nan.ratings.find(r => r.condition === 'universal_core_only').score = Number.NaN;
  const g1 = evaluatePhase0Study(nan).gates.find(x => x.id === 'layer_contribution');
  assert.equal(g1.pass, false);
  assert.ok(g1.reasons.includes('RATING_SCORE_NOT_FINITE_1'), g1.reasons.join(','));
  const partial = createSyntheticPhase0Study();
  const idx = partial.ratings.findIndex(r => r.condition === 'day1_declared');
  partial.ratings.splice(idx, 1);
  const g2 = evaluatePhase0Study(partial).gates.find(x => x.id === 'day1_declared');
  assert.equal(g2.pass, false);
  assert.ok(g2.reasons.includes('RATINGS_INCOMPLETE_day1_declared_1'), g2.reasons.join(','));
  const wrongCond = createSyntheticPhase0Study();
  const w = wrongCond.ratings.find(r => r.condition === 'three_line_intro');
  w.condition = 'motif_full_packet';
  assert.ok(evaluatePhase0Study(wrongCond).failed.includes('layer_contribution'));
  // 반올림하면 같아 보이지만 원본 평균은 역전
  const tiny = createSyntheticPhase0Study();
  for (const r of tiny.ratings) {
    if (r.condition === 'three_line_intro') r.score = 3.0004;
    if (r.condition === 'universal_core_only') r.score = 3.0001;
    if (r.condition === 'day1_declared') r.score = 3.0001;
  }
  const t = evaluatePhase0Study(tiny);
  const layer = t.gates.find(x => x.id === 'layer_contribution');
  const day1 = t.gates.find(x => x.id === 'day1_declared');
  assert.equal(layer.metrics.means.universal_core_only.mean, layer.metrics.means.three_line_intro.mean, '표시값은 반올림으로 같다');
  assert.ok(layer.reasons.includes('UNIVERSAL_CORE_BELOW_THREE_LINE'));
  assert.ok(day1.reasons.includes('DAY1_BELOW_THREE_LINE'));
});

test('GD8 · CD6: 합성 반바넘은 validation.ok 자기 신고를 믿지 않고 두 패킷을 재검증하며 참가자 값과 대조한다', () => {
  const fake = createSyntheticPhase0Study();
  delete fake.synthetic_control[0].control_packet;
  fake.synthetic_control[0].validation = { ok: true };
  const g1 = evaluatePhase0Study(fake).gates.find(x => x.id === 'synthetic_barnum');
  assert.equal(g1.pass, false);
  assert.ok(g1.reasons.includes('SYN-01:CONTROL_PACKET_MISSING'));
  const moved = createSyntheticPhase0Study();
  const e = moved.synthetic_control[1];
  e.target_packet.occupationGroup = 'student_x';
  e.control_packet.occupationGroup = 'student_x';
  e.validation = { ok: true };
  const g2 = evaluatePhase0Study(moved).gates.find(x => x.id === 'synthetic_barnum');
  assert.equal(g2.pass, false);
  assert.ok(g2.reasons.includes(`${e.participant_id}:PARTICIPANT_MISMATCH`), g2.reasons.join(','));
  const dup = createSyntheticPhase0Study();
  dup.synthetic_control.push({ ...dup.synthetic_control[2] });
  assert.ok(evaluatePhase0Study(dup).gates.find(x => x.id === 'synthetic_barnum').reasons.includes(`${dup.synthetic_control[2].participant_id}:SYNTHETIC_DUPLICATE`));
});

test('GD7 · CD7 · Carbon D5: 도메인 오염은 교차 과업 task_id와 1:1 전수 대조하고 1길 · 2길이 모두 있어야 한다', () => {
  const gate = s => evaluatePhase0Study(s).gates.find(x => x.id === 'domain_contamination');
  const strings = createSyntheticPhase0Study();
  strings.contamination.forEach((c, i) => { c.path = i % 2 === 0 ? 'path1' : 'path2'; });
  assert.equal(gate(strings).pass, true, gate(strings).reasons.join(','));
  const missing = createSyntheticPhase0Study();
  missing.contamination.pop();
  assert.ok(gate(missing).reasons.includes('CONTAMINATION_MISSING_TASKS_1'));
  const dup = createSyntheticPhase0Study();
  dup.contamination[dup.contamination.length - 1] = { ...dup.contamination[0] };
  const gd = gate(dup);
  assert.equal(gd.pass, false);
  assert.ok(gd.reasons.includes('CONTAMINATION_DUPLICATE_TASKS_1') && gd.reasons.includes('CONTAMINATION_MISSING_TASKS_1'), gd.reasons.join(','));
  const unknown = createSyntheticPhase0Study();
  const nonCross = unknown.tasks.find(t => !t.cross_domain_unstyled);
  unknown.contamination.push({ participant_id: nonCross.participant_id, task_id: nonCross.task_id, path: 1, judge_a: { contaminated: false }, judge_b: { contaminated: false } });
  assert.ok(gate(unknown).reasons.includes('CONTAMINATION_UNKNOWN_TASKS_1'));
  const onePath = createSyntheticPhase0Study();
  onePath.contamination.forEach(c => { c.path = 1; });
  assert.ok(gate(onePath).reasons.includes('CONTAMINATION_PATH2_MISSING'));
});

test('GD14: 라틴 방진 검증기는 참가자 실제 순서가 방진 행을 따르고 위치 · 전이가 균형인지 본다(모두 같은 순서면 불합격)', () => {
  const plan = createLatinSquareAssignments({ participants: 12 });
  assert.equal(plan.validation.ok, true);
  const same = JSON.parse(JSON.stringify(plan));
  const seq0 = same.participants[0].sequence;
  for (const p of same.participants) {
    p.sequence = [...seq0];
    p.tasks.forEach((t, i) => { t.condition = seq0[i]; });
  }
  const r = validateLatinSquareAssignments(same);
  assert.equal(r.ok, false);
  assert.ok(r.reasons.includes('POSITION_0_UNBALANCED'), r.reasons.join(','));
  assert.ok(r.reasons.includes('TRANSITIONS_UNBALANCED'));
  const shuffledRow = JSON.parse(JSON.stringify(plan));
  const p0 = shuffledRow.participants[0];
  [p0.tasks[0].condition, p0.tasks[1].condition] = [p0.tasks[1].condition, p0.tasks[0].condition];
  p0.sequence = p0.tasks.map(t => t.condition);
  assert.ok(validateLatinSquareAssignments(shuffledRow).reasons.includes(`${p0.participant_id}:SEQUENCE_NOT_LATIN_ROW`));
  const lied = JSON.parse(JSON.stringify(plan));
  lied.participants[1].sequence = [...lied.participants[0].sequence];
  assert.ok(validateLatinSquareAssignments(lied).reasons.includes(`${lied.participants[1].participant_id}:SEQUENCE_MISMATCH`));
  for (const n of [1, 2, 3, 5, 9, 13, 30]) for (const k of [8, 10]) assert.equal(createLatinSquareAssignments({ participants: n, tasksPerParticipant: k }).validation.ok, true, `${n}명 ${k}과업`);
});

// ── 2회차 3사 검수 P1 회귀 시험(F1~F4 · GF1~GF6 · E1~E2 · GE7~GE12 · GG1~GG2) ──

test('F1 · GF3 · CF1: 압축은 T1 스트립 사본을 삭제 사건으로 접지 않는다', () => {
  const stripped = { ...ev('raw1', 1, 'brief_delivered', { note: '천식' }, { sensitivity_tag: 'sensitive_raw' }), payload: null, payload_stripped_t1: true };
  const list = [ev('cat', 0, 'category_selected', { category_id: 'work_chief' }), stripped, ...Array.from({ length: 30 }, (_, i) => ev(`cc${i}`, 2 + i, 'card_copied'))];
  const r = compactLedgerEvents(list, { subject_id: 'u1', compartment_id: 'personal' }, { force: true, keepRecent: 2, now: NOW });
  assert.equal(r.compacted, true);
  const anchor = r.events.find(e => e.kind === 'compacted_checkpoint');
  assert.ok(!anchor.payload.compacted_ids.includes('raw1'), '스트립 사본은 흡수되지 않는다');
  assert.ok(r.events.some(e => e.id === 'raw1'), '스트립 사본 보존');
  assert.equal(anchor.payload.compacted_meta.cc0.class, 'superseded');
  // 같은 사건이 event_deleted로 지워졌으면 그때는 접을 수 있다
  const del = compactLedgerEvents([...list, ev('del-raw1', 99, 'event_deleted', { target_event_id: 'raw1' })], { subject_id: 'u1', compartment_id: 'personal' }, { force: true, keepRecent: 2, now: NOW });
  assert.ok(del.events.find(e => e.kind === 'compacted_checkpoint').payload.compacted_ids.includes('raw1'));
});

test('F1: 병합은 옛 앵커가 스트립 사본으로 잘못 흡수한 본문 원문 사건을 되살리고, 대체로 흡수된 사건은 재유입하지 않는다', () => {
  const body = ev('raw1', 1, 'core_declared', { slot_key: 'time_budget', value: '천식 흡입기 사용' }, { sensitivity_tag: 'sensitive_raw' });
  const cc0 = ev('cc0', 2, 'card_copied');
  const keep = ev('keep', 3, 'core_declared', { slot_key: 'answer_length', value: '짧게' });
  const badAnchor = {
    id: 'compacted-checkpoint-0-2', ts: ts(1), kind: 'compacted_checkpoint', subject_id: 'u1', compartment_id: 'personal', sensitivity_tag: null, memory_version: 0, wipe_epoch: 0,
    payload: { v: 2, original_count: 2, v_start: 0, v_end: 2, kept_indices: [], kept_index_by_id: {}, compacted_ids: ['raw1', 'cc0'], compacted_meta: { raw1: { kind: 'core_declared', index: 0 }, cc0: { kind: 'card_copied', index: 1, class: 'superseded' } }, memory_version_bumps: 0, compacted_count: 2 },
  };
  const r = mergeMotifCompartments({
    local: side({ wipeEpoch: 0, last_wipe_id: null, events: [body, cc0, keep] }),
    remote: rside({ wipeEpoch: 0, lastWipeId: null, bundle: { meta: {}, events: [badAnchor, keep] } }),
    now: NOW,
  });
  assert.equal(r.events.find(e => e.id === 'raw1')?.payload?.value, '천식 흡입기 사용', '본문 원문 보존');
  assert.ok(!r.events.some(e => e.id === 'cc0'), '대체 흡수 사건은 재유입 금지');
  const anchor = r.events.find(e => e.kind === 'compacted_checkpoint');
  assert.ok(!anchor.payload.compacted_ids.includes('raw1'));
  assert.ok(anchor.payload.compacted_ids.includes('cc0'));
  assert.deepEqual(foldLedger(r.events, FOLD).universal_core, foldLedger([body, keep], FOLD).universal_core, '본문 원문이 접기 결과에 반영');
  // 삭제된 사건이면 되살리지 않는다
  const gone = mergeMotifCompartments({
    local: side({ wipeEpoch: 0, last_wipe_id: null, events: [body, keep, ev('d1', 4, 'event_deleted', { target_event_id: 'raw1' })] }),
    remote: rside({ wipeEpoch: 0, lastWipeId: null, bundle: { meta: {}, events: [badAnchor, keep] } }),
  });
  assert.ok(!gone.events.some(e => e.id === 'raw1'));
});

test('F2: minor_relocked는 단조 병합되고 한쪽이라도 재잠금이면 민감 동의 · 목적지 동의를 강제 잠근다', () => {
  const r = mergeMotifCompartments({
    local: side({ age_status: 'adult', meta: { minor_relocked: true } }),
    remote: rside({ bundle: { meta: { age_status: 'adult', minor_relocked: false, sensitive_derived_consent: true, destination_sensitive_consents: { gemini: { consented: true } } }, events: [] } }),
  });
  assert.equal(r.minor_relocked, true);
  assert.equal(r.meta.minor_relocked, true);
  assert.equal(r.meta.sensitive_derived_consent, false);
  assert.deepEqual(r.meta.destination_sensitive_consents, {});
  const r2 = mergeMotifCompartments({
    local: side({ age_status: 'adult', meta: { sensitive_derived_consent: true, destination_sensitive_consents: { a: { consented: true } } } }),
    remote: rside({ bundle: { meta: { age_status: 'adult', minor_relocked: true }, events: [] } }),
  });
  assert.equal(r2.meta.minor_relocked, true);
  assert.equal(r2.meta.sensitive_derived_consent, false);
  assert.deepEqual(r2.meta.destination_sensitive_consents, {});
  const none = mergeMotifCompartments({ local: side({ age_status: 'adult', meta: { sensitive_derived_consent: true } }), remote: rside({ bundle: { meta: { age_status: 'adult' }, events: [] } }) });
  assert.equal(none.minor_relocked, false);
  assert.equal(none.meta.sensitive_derived_consent, true);
});

test('F3: 시계가 느린 기기가 파기 뒤 쓴 사건도 같은 에포크 wipe_header 뒤에 놓인다', () => {
  const old = ev('old', 1, 'core_declared', { slot_key: 'answer_length', value: '짧게' });
  const header = { id: 'wipe-header-1', ts: ts(10), kind: 'wipe_header', subject_id: 'u1', compartment_id: 'personal', sensitivity_tag: null, memory_version: 0, wipe_epoch: 1, purged: true, payload: {} };
  const slow = ev('slow', 5, 'core_declared', { slot_key: 'answer_length', value: '길게' }, { wipe_epoch: 1 });
  const later = ev('later', 20, 'card_copied', {}, { wipe_epoch: 1 });
  const r = mergeMotifCompartments({ local: side({ events: [slow, later] }), remote: rside({ bundle: { meta: {}, events: [old, header] } }), now: NOW });
  assert.deepEqual(r.events.map(e => e.id), ['old', 'wipe-header-1', 'slow', 'later']);
  assert.deepEqual(foldLedger(r.events, FOLD).universal_core, foldLedger([old, header, slow, later], FOLD).universal_core, '파기 뒤 선언이 살아 있다');
  assert.notDeepEqual(foldLedger([old, slow, header, later], FOLD).universal_core, foldLedger(r.events, FOLD).universal_core, '헤더 앞으로 밀렸다면 지워졌을 것');
});

test('F4 · GA1 · GA15 · CA4: wipe_cancelled는 CAS 경합으로 버리지 않고, 같은 confirm_seq에서 로컬만 재발급(wipe_cancelled · event_deleted)했으면 원격 옛 체크포인트가 이기지 않는다', () => {
  assert.ok(!CAS_CONFLICT_KINDS.includes('wipe_cancelled'), 'wipe_cancelled는 wipe_requested와 짝인 삭제 유예 취소 사건');
  const shared = ev('s1', 1, 'core_declared', { slot_key: 'answer_length', value: '짧게' });
  const cancel = ev('wc-cancel', 2, 'wipe_cancelled', {});
  const r = mergeMotifCompartments({ local: side({ events: [shared, cancel], confirmSeq: 2, cardCheckpointId: 'cp-reissued' }), remote: rside({ confirmSeq: 2, cardCheckpointId: 'cp-old', bundle: { meta: {}, events: [shared] } }) });
  assert.equal(r.cas_winner, 'local');
  assert.equal(r.cardCheckpointId, 'cp-reissued');
  assert.ok(r.events.some(e => e.id === 'wc-cancel'));
  const del = ev('del-1', 3, 'event_deleted', { target_event_id: 's1' });
  const r2 = mergeMotifCompartments({ local: side({ events: [shared, del], confirmSeq: 2, cardCheckpointId: 'cp-reissued' }), remote: rside({ confirmSeq: 2, cardCheckpointId: 'cp-old', bundle: { meta: {}, events: [shared] } }) });
  assert.equal(r2.cas_winner, 'local');
  assert.equal(r2.cardCheckpointId, 'cp-reissued');
  // 원격에도 로컬이 모르는 새 CAS 사건이 있으면 분기 충돌로 원격 확정 분기가 이긴다
  const rwc = ev('rwc', 4, 'weekly_confirmed', { confirm_seq: 2, card_checkpoint_id: 'cp-old' });
  const req = ev('wr', 1.5, 'wipe_requested', { finalize_at: ts(5000), target_wipe_epoch: 2 });
  const r3 = mergeMotifCompartments({ local: side({ events: [shared, req, cancel], confirmSeq: 2, cardCheckpointId: 'cp-reissued' }), remote: rside({ confirmSeq: 2, cardCheckpointId: 'cp-old', bundle: { meta: {}, events: [shared, req, rwc] } }) });
  assert.equal(r3.cas_winner, 'remote');
  assert.deepEqual(r3.dropped_event_ids, [], '원격 CAS 승리에도 wipe_cancelled는 보존');
  assert.ok(r3.events.some(e => e.id === 'wc-cancel'));
  assert.equal(foldLedger(r3.events, FOLD).pending_wipe, null, '취소된 삭제 유예가 되살아나지 않는다');
  // 원격이 더 높은 confirm_seq로 이겨도 보존
  const r3b = mergeMotifCompartments({ local: side({ events: [shared, req, cancel], confirmSeq: 2, cardCheckpointId: 'cp-reissued' }), remote: rside({ confirmSeq: 5, cardCheckpointId: 'cp-new', bundle: { meta: {}, events: [shared, req] } }) });
  assert.equal(r3b.cas_winner, 'remote');
  assert.ok(r3b.events.some(e => e.id === 'wc-cancel'));
  assert.equal(foldLedger(r3b.events, FOLD).pending_wipe, null);
  // 재발급 사건 없이 체크포인트만 다르면 기존처럼 원격 승리
  const r4 = mergeMotifCompartments({ local: side({ events: [shared], confirmSeq: 2, cardCheckpointId: 'cp-a' }), remote: rside({ confirmSeq: 2, cardCheckpointId: 'cp-b', bundle: { meta: {}, events: [shared] } }) });
  assert.equal(r4.cas_winner, 'remote');
});

test('GF1: 시계 역전으로 앞선 로컬 동의 철회는 원격 허용 사건 뒤로 놓여 보수적으로 이긴다', () => {
  const grant = ev('grant', 10, 'consent_updated', { sensitive_derived_consent: true, destination_id: 'gemini', destination_consented: true });
  const revoke = ev('revoke', 5, 'consent_updated', { sensitive_derived_consent: false });
  const other = ev('other', 7, 'card_copied');
  const adult = ev('adult', 0, 'consent_updated', { age_status: 'adult' });
  const r = mergeMotifCompartments({ local: side({ events: [adult, other, revoke] }), remote: rside({ bundle: { meta: {}, events: [adult, grant] } }), now: NOW });
  const ids = r.events.map(e => e.id);
  assert.ok(ids.indexOf('revoke') > ids.indexOf('grant'), ids.join(','));
  assert.equal(foldLedger(r.events, FOLD).sensitive_derived_consent, false, '철회가 이긴다');
  // 목적지별 철회도 같다
  const revokeDest = ev('revoke-dest', 5, 'consent_updated', { destination_id: 'gemini', destination_consented: false });
  const r2 = mergeMotifCompartments({ local: side({ events: [adult, revokeDest] }), remote: rside({ bundle: { meta: {}, events: [adult, grant] } }) });
  const ids2 = r2.events.map(e => e.id);
  assert.ok(ids2.indexOf('revoke-dest') > ids2.indexOf('grant'));
  assert.equal(foldLedger(r2.events, FOLD).destination_sensitive_consents.gemini.consented, false);
  const revokeAlt = ev('revoke-alt', 5, 'destination_consent_updated', { destination_id: 'gemini', consented: false });
  const r3 = mergeMotifCompartments({ local: side({ events: [revokeAlt] }), remote: rside({ bundle: { meta: {}, events: [grant] } }) });
  assert.deepEqual(r3.events.map(e => e.id), ['grant', 'revoke-alt']);
  // GA31 · CA11: 철회 시각이 영속 보정되어, 병합 결과를 양쪽이 공유한 두 번째 병합에서도 ['grant', 'revoke'] 순서 유지
  const again = mergeMotifCompartments({ local: side({ events: r.events }), remote: rside({ bundle: { meta: {}, events: r.events } }), now: NOW });
  assert.deepEqual(again.events.filter(e => e.id === 'grant' || e.id === 'revoke').map(e => e.id), ['grant', 'revoke']);
  assert.equal(foldLedger(again.events, FOLD).sensitive_derived_consent, false, '두 번째 병합에서도 철회가 이긴다');
  // 원격도 아는 철회(로컬 전용 아님)는 옮기지 않는다
  const r4 = mergeMotifCompartments({ local: side({ events: [revoke] }), remote: rside({ bundle: { meta: {}, events: [revoke, grant] } }) });
  assert.deepEqual(r4.events.map(e => e.id), ['revoke', 'grant']);
});

test('GF2: E2E 회사 칸의 표식 없는 옛 원격 사본은 연쇄 파기로 제거하고, 파기 이후 표식이 있는 원격 사본만 보호한다', () => {
  const stale = createEvent({ id: 'm0', ts: ts(1), kind: 'company_sync_mirrored', subject_id: 'u1', compartment_id: 'company', source_personal_event_id: 'p-ev-0', payload: { slot_key: 'answer_length', value: '옛 사본' } });
  const freshById = { ...createEvent({ id: 'm2', ts: ts(3), kind: 'company_sync_mirrored', subject_id: 'u1', compartment_id: 'company', source_personal_event_id: 'p-ev-2', payload: { slot_key: 'answer_structure', value: '표' } }), source_personal_wipe_id: 'cw-1' };
  const freshByEpoch = { ...createEvent({ id: 'm3', ts: ts(4), kind: 'company_sync_mirrored', subject_id: 'u1', compartment_id: 'company', source_personal_event_id: 'p-ev-3', payload: { slot_key: 'conclusion_order', value: '결론 먼저' } }), source_personal_wipe_epoch: 3 };
  const oldEpoch = { ...createEvent({ id: 'm4', ts: ts(5), kind: 'company_sync_mirrored', subject_id: 'u1', compartment_id: 'company', source_personal_event_id: 'p-ev-4', payload: { slot_key: 'tone', value: '옛 에포크' } }), source_personal_wipe_epoch: 2 };
  const own = createEvent({ id: 'c1', ts: ts(2), kind: 'core_declared', subject_id: 'u1', compartment_id: 'company', payload: { slot_key: 'recurring_tasks', value: '주간 보고' } });
  const r = mergeMotifCompartments({
    local: side({ compartmentId: 'company', events: [own], personalCascadeWipeIds: [] }),
    remote: rside({ compartmentId: 'company', personalCascadeWipeIds: ['cw-1'], bundle: { meta: { personal_wipe_epoch: 3, client_sealed: true }, events: [stale, own, freshById, freshByEpoch, oldEpoch] } }),
  });
  // GB3: 최신 연쇄 파기 ID(cw-1)가 있으면 에포크 표식만 단 사본(m3)은 보호되지 않는다 — 보호 표식은 최신 ID뿐
  assert.deepEqual(r.cascade_purged_event_ids.sort(), ['m0', 'm3', 'm4']);
  assert.equal(r.events.find(e => e.id === 'm0').payload, null);
  assert.equal(r.events.find(e => e.id === 'm4').payload, null);
  assert.equal(r.events.find(e => e.id === 'm3').payload, null);
  assert.equal(r.events.find(e => e.id === 'm2').payload.value, '표');
  assert.equal(r.events.find(e => e.id === 'c1').payload.value, '주간 보고', '계보 없는 회사 사건은 그대로');
  assert.ok(r.tombstones.includes('m0') && !r.tombstones.includes('m2'));
});

test('GF4: 삭제 · 톰스톤된 원격 CAS 사건은 분기 충돌로 세지 않는다', () => {
  const shared = ev('s1', 1, 'core_declared', { slot_key: 'answer_length', value: '짧게' });
  const lwc = ev('lwc', 2, 'weekly_confirmed', { confirm_seq: 3, card_checkpoint_id: 'cp-local' });
  const deadRemote = { ...ev('rwc', 3, 'weekly_confirmed', { confirm_seq: 2 }), purged: true, payload: null };
  const r = mergeMotifCompartments({ local: side({ events: [shared, lwc], confirmSeq: 3, cardCheckpointId: 'cp-local' }), remote: rside({ confirmSeq: 2, bundle: { meta: {}, events: [shared, deadRemote] } }) });
  assert.equal(r.cas_forked, false);
  assert.equal(r.cas_winner, 'local');
  assert.ok(r.events.some(e => e.id === 'lwc'));
  const tomb = ev('rwc2', 3, 'weekly_confirmed', { confirm_seq: 2 });
  const r2 = mergeMotifCompartments({ local: side({ events: [shared, lwc], confirmSeq: 3, cardCheckpointId: 'cp-local' }), remote: rside({ confirmSeq: 2, bundle: { meta: { tombstones: ['rwc2'] }, events: [shared, tomb] } }) });
  assert.equal(r2.cas_forked, false);
  assert.equal(r2.cas_winner, 'local');
  // 로컬 쪽 톰스톤 CAS 사건도 분기로 세지 않는다
  const rsw = ev('rsw', 4, 'category_switched', { next_category_id: 'routine_coach', mode: 'A' });
  const r3 = mergeMotifCompartments({ local: side({ events: [shared, lwc], tombstones: ['lwc'], confirmSeq: 3 }), remote: rside({ confirmSeq: 2, bundle: { meta: {}, events: [shared, rsw] } }) });
  assert.equal(r3.cas_forked, false);
});

const anchorWith = (id, keptById, compactedMeta, vEnd = 200) => ({
  id, ts: ts(0), kind: 'compacted_checkpoint', subject_id: 'u1', compartment_id: 'personal', sensitivity_tag: null, memory_version: 0, wipe_epoch: 0,
  payload: { v: 2, original_count: vEnd, v_start: 0, v_end: vEnd, kept_indices: Object.values(keptById).sort((a, b) => a - b), kept_index_by_id: keptById, compacted_ids: Object.keys(compactedMeta), compacted_meta: compactedMeta, memory_version_bumps: 0, compacted_count: Object.keys(compactedMeta).length, compacted_at: NOW },
});

test('GF5: 소수 보존 색인(10과 10.5) 사이에 끼어든 사건도 엄격히 단조 증가하는 색인을 받는다', () => {
  const list = [anchorWith('cp', { a: 10, b: 10.5 }, { z: { kind: 'card_copied', index: 3 } }, 20), ev('a', 1, 'card_copied'), ev('x1', 2, 'card_copied'), ev('x2', 3, 'card_copied'), ev('x3', 4, 'card_copied'), ev('b', 5, 'card_copied'), ev('tail', 6, 'card_copied')];
  const v = resolveVirtualIndices(list);
  assert.deepEqual(v.slice(0, 6), [0, 10, 10.125, 10.25, 10.375, 10.5]);
  for (let i = 1; i < v.length; i++) assert.ok(v[i] > v[i - 1], `단조 증가 ${v.join(',')}`);
  assert.equal(v[6], 20, '블록 뒤 꼬리는 v_end부터');
  // 보존 색인 간격이 1보다 크면 끼어든 사건은 직전 보존 사건 뒤 1 안쪽(접힌 사건 색인을 넘지 않음)
  const wide = resolveVirtualIndices([anchorWith('cp2', { a: 10, b: 50 }, {}, 60), ev('a', 1, 'card_copied'), ev('x1', 2, 'card_copied'), ev('b', 3, 'card_copied')]);
  assert.ok(wide[2] > 10 && wide[2] < 11 && wide[3] === 50, wide.join(','));
});

test('GF6: 두 기기가 다른 사건에 같은 가상 색인을 매긴 앵커를 병합하면 병합 순서대로 고유 색인을 재배정한다', () => {
  const la = ev('la', 1, 'card_copied');
  const ra = ev('ra', 2, 'card_copied');
  const s = ev('s', 3, 'core_declared', { slot_key: 'answer_length', value: '짧게' });
  const localAnchor = anchorWith('cp-local', { la: 100, s: 101 }, { x1: { kind: 'card_copied', index: 50 } }, 200);
  const remoteAnchor = anchorWith('cp-remote', { ra: 100, s: 101 }, { x2: { kind: 'card_copied', index: 60 } }, 150);
  const r = mergeMotifCompartments({ local: side({ wipeEpoch: 0, last_wipe_id: null, events: [localAnchor, la, s] }), remote: rside({ wipeEpoch: 0, lastWipeId: null, bundle: { meta: {}, events: [remoteAnchor, ra, s] } }), now: NOW });
  const anchor = r.events.find(e => e.kind === 'compacted_checkpoint');
  assert.equal(r.events.filter(e => e.kind === 'compacted_checkpoint').length, 1);
  const map = anchor.payload.kept_index_by_id;
  assert.equal(new Set(Object.values(map)).size, Object.keys(map).length, `고유 색인 ${JSON.stringify(map)}`);
  assert.ok(map.la < map.ra && map.ra < map.s, JSON.stringify(map));
  const v = resolveVirtualIndices(r.events);
  for (let i = 1; i < v.length; i++) assert.ok(v[i] > v[i - 1], v.join(','));
  assert.deepEqual(anchor.payload.kept_indices, Object.values(map).sort((a, b) => a - b));
});

test('E1 · GE8: 표본 관문은 valid !== false인 유효 과업만 과업 수 · 실제 과업 비율에 센다', () => {
  const s = createSyntheticPhase0Study();
  const mine = s.tasks.filter(t => t.participant_id === 'SYN-01');
  for (const t of mine.slice(0, 3)) t.valid = false;
  const g = evaluatePhase0Study(s).gates[0];
  assert.equal(g.metrics.per_participant['SYN-01'].tasks, 7);
  assert.ok(g.reasons.includes('SYN-01:TASKS_7_OUT_OF_RANGE'), g.reasons.join(','));
  // 무효 과업을 실제 과업으로 채워 비율을 부풀릴 수 없다
  const s2 = createSyntheticPhase0Study();
  const mine2 = s2.tasks.filter(t => t.participant_id === 'SYN-02');
  const realOnes = mine2.filter(t => t.source === 'past_month_real');
  for (const t of realOnes.slice(0, 2)) t.valid = false;
  const g2 = evaluatePhase0Study(s2).gates[0];
  const pp = g2.metrics.per_participant['SYN-02'];
  assert.equal(pp.tasks, 8);
  assert.equal(pp.real_ratio, Math.round(((realOnes.length - 2) / 8) * 1000) / 1000);
});

test('E2 · GE7: 표본 관문은 5조건 소속 · 참가자별 5조건 배정 · 라틴 방진 순서 · 5조건 평점 완비를 검증한다', () => {
  const gate0 = s => evaluatePhase0Study(s).gates[0];
  const bad = createSyntheticPhase0Study();
  bad.tasks[0].condition = 'mystery_condition';
  assert.ok(gate0(bad).reasons.includes('TASK_CONDITION_INVALID_1'), gate0(bad).reasons.join(','));
  const noBase = createSyntheticPhase0Study();
  noBase.ratings = noBase.ratings.filter(r => r.condition !== 'base_ai');
  const r = evaluatePhase0Study(noBase);
  assert.ok(r.failed.includes('sample_requirements'));
  assert.ok(r.gates[0].reasons.includes('ALL_CONDITIONS_RATINGS_MISSING_base_ai'), r.gates[0].reasons.join(','));
  assert.ok(!r.failed.includes('layer_contribution') && !r.failed.includes('day1_declared'), 'base_ai 결측은 표본 관문에서 잡는다');
  const swapped = createSyntheticPhase0Study();
  const p1 = swapped.tasks.filter(t => t.participant_id === 'SYN-01').sort((a, b) => a.task_index - b.task_index);
  [p1[0].condition, p1[1].condition] = [p1[1].condition, p1[0].condition];
  for (const t of p1.slice(0, 2)) swapped.ratings.find(x => x.task_id === t.task_id).condition = t.condition;
  assert.ok(gate0(swapped).reasons.includes('LATIN_SYN-01:SEQUENCE_NOT_LATIN_ROW'), gate0(swapped).reasons.join(','));
  const noBaseAssign = createSyntheticPhase0Study();
  for (const t of noBaseAssign.tasks.filter(x => x.participant_id === 'SYN-03' && x.condition === 'base_ai')) {
    t.condition = 'three_line_intro';
    noBaseAssign.ratings.find(x => x.task_id === t.task_id).condition = 'three_line_intro';
  }
  const g = gate0(noBaseAssign);
  assert.ok(g.reasons.includes('SYN-03:CONDITION_MISSING_base_ai'), g.reasons.join(','));
  assert.ok(g.reasons.includes('LATIN_SYN-03:CONDITION_UNBALANCED'));
  assert.equal(evaluatePhase0Study(createSyntheticPhase0Study()).gates[0].pass, true);
});

test('GE9: 쌍대 비교의 (participant_id, task_id) · comparison_id 중복은 거부되어 승률을 부풀릴 수 없다', () => {
  const s = createSyntheticPhase0Study();
  s.pairwise = s.pairwise.map((p, i) => (i % 3 === 0 ? p : { ...p, winner: p.winner === 'left' ? 'right' : 'left' }));
  const winners = s.pairwise.filter((p, i) => i % 3 === 0);
  for (const w of winners) for (let k = 0; k < 5; k++) s.pairwise.push({ ...w });
  const g = evaluatePhase0Study(s).gates.find(x => x.id === 'pairwise_win_rate');
  assert.equal(g.pass, false);
  assert.ok(g.reasons.includes(`PAIRWISE_DUPLICATE_${winners.length * 5}`), g.reasons.join(','));
  assert.equal(g.metrics.comparisons, 36, '중복 행은 세지 않는다');
  const cid = createSyntheticPhase0Study();
  cid.pairwise.forEach((p, i) => { p.comparison_id = `C${i}`; });
  // GA4: 손으로 만든 쌍대 비교도 그 참가자의 실제 유효 과업(아직 비교에 쓰지 않은 과업)을 가리킨다
  const usedTaskIds = new Set(cid.pairwise.map(p => p.task_id));
  const spareTask = cid.tasks.find(t => t.participant_id === 'SYN-01' && t.valid !== false && !usedTaskIds.has(t.task_id));
  cid.pairwise.push({ ...cid.pairwise[0], task_id: spareTask.task_id });
  assert.ok(evaluatePhase0Study(cid).gates.find(x => x.id === 'pairwise_win_rate').reasons.includes('PAIRWISE_DUPLICATE_1'));
  const noTask = createSyntheticPhase0Study();
  delete noTask.pairwise[0].task_id;
  assert.ok(evaluatePhase0Study(noTask).gates.find(x => x.id === 'pairwise_win_rate').reasons.includes('PAIRWISE_TASK_ID_MISSING_1'));
});

test('GE10: 평점은 유한 score와 함께 실제 초안 수정량(edit_count 또는 edit_ratio ≥ 0)이 있어야 한다', () => {
  const base = createSyntheticPhase0Study();
  assert.ok(base.ratings.every(r => Number.isFinite(r.edit_count) && r.edit_count >= 0));
  const s = createSyntheticPhase0Study();
  { const r0 = s.ratings.find(r => r.condition === 'universal_core_only'); delete r0.edit_count; delete r0.edit_ratio; }
  const g = evaluatePhase0Study(s).gates.find(x => x.id === 'layer_contribution');
  assert.equal(g.pass, false);
  assert.ok(g.reasons.includes('RATING_EDIT_AMOUNT_MISSING_1'), g.reasons.join(','));
  const neg = createSyntheticPhase0Study();
  neg.ratings.find(r => r.condition === 'day1_declared').edit_count = -1;
  assert.ok(evaluatePhase0Study(neg).failed.includes('day1_declared'));
  const ratio = createSyntheticPhase0Study();
  // GA29: 실제 초안 · 최종본에서 계산한 edit_ratio만 남겨도 수정량으로 인정한다(근거 없는 임의 비율은 r3 시험이 거부를 확인)
  for (const r of ratio.ratings) delete r.edit_count;
  assert.equal(evaluatePhase0Study(ratio).pass, true, 'edit_ratio도 수정량으로 인정');
});

test('GE11: 합성 대조 패킷 누설 검사는 문장부호 · 공백 정규화와 2-gram 유사도까지 막는다', () => {
  const target = { ...metaW, items: [{ text: '결론을 먼저 세 줄로 정리해 주세요' }, { text: '견적 비교는 표 형식으로 보고 싶어요' }] };
  const leak = (items) => validateSyntheticControlPacket(target, { ...metaW, items: items.map(text => ({ text })) }).checks.no_target_leak;
  assert.equal(leak(['결론을 먼저 세 줄로 정리해 주세요.', '바쁠 때는 핵심부터 보고 싶어 합니다']), false, '마침표만 붙인 사본');
  assert.equal(leak(['결론을먼저 세줄로 정리해주세요!!', '바쁠 때는 핵심부터 보고 싶어 합니다']), false, '공백 · 문장부호 변형');
  assert.equal(leak(['결론을 먼저 세 줄로 정리해 주세여', '바쁠 때는 핵심부터 보고 싶어 합니다']), false, '글자 하나만 바꾼 고유사 사본(2-gram Jaccard ≥ 0.7)');
  assert.equal(leak(['대체로 결론을 먼저 세 줄로 정리해 주세요 보통', '바쁠 때는 핵심부터 보고 싶어 합니다']), false, '앞뒤 덧붙인 사본');
  assert.equal(leak(['계획을 세우면 마음이 놓이는 편입니다', '바쁠 때는 핵심부터 보고 싶어 합니다']), true);
  const { packet } = generateSyntheticControlPacket({ targetPacket: target, seed: 3 });
  assert.equal(validateSyntheticControlPacket(target, packet).ok, true);
});

test('GE12: 도메인 오염 판정은 비어 있지 않은 서로 다른 두 judge_id가 있어야 한다', () => {
  const gate = s => evaluatePhase0Study(s).gates.find(x => x.id === 'domain_contamination');
  const base = createSyntheticPhase0Study();
  assert.ok(base.contamination.every(c => c.judge_a.judge_id && c.judge_b.judge_id && c.judge_a.judge_id !== c.judge_b.judge_id));
  assert.equal(gate(base).pass, true);
  const same = createSyntheticPhase0Study();
  same.contamination[0].judge_b.judge_id = same.contamination[0].judge_a.judge_id;
  const g = gate(same);
  assert.equal(g.pass, false);
  assert.ok(g.reasons.includes(`${same.contamination[0].task_id}:JUDGE_NOT_INDEPENDENT`), g.reasons.join(','));
  const missing = createSyntheticPhase0Study();
  delete missing.contamination[1].judge_a.judge_id;
  missing.contamination[2].judge_b.judge_id = '  ';
  const g2 = gate(missing);
  assert.equal(g2.pass, false);
  assert.ok(g2.reasons.includes(`${missing.contamination[1].task_id}:JUDGE_ID_MISSING`));
  assert.ok(g2.reasons.includes(`${missing.contamination[2].task_id}:JUDGE_ID_MISSING`));
});

test('GG1 · GG2: 선검증 CLI는 빠진 파일 인수와 입력 원본 덮어쓰기를 즉시 오류(exit 2)로 거부한다', async () => {
  const { spawnSync } = await import('node:child_process');
  const { mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const cli = fileURLToPath(new URL('../../../tools/모티프선검증.mjs', import.meta.url));
  const dir = mkdtempSync(join(tmpdir(), 'motif-cli-'));
  try {
    const input = join(dir, 'participants.json');
    const original = '{"count":12}\n';
    writeFileSync(input, original, 'utf8');
    const run = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', cwd: dir });
    for (const args of [['--계획표'], ['--채점'], ['--계획표', '--출력', 'x.json'], ['--계획표', input, '--출력'], ['--채점', input, '--출력', '--씨앗']]) {
      const r = run(...args);
      assert.equal(r.status, 2, `${args.join(' ')} → ${r.status} ${r.stderr}`);
      assert.match(r.stderr, /파일 경로가 없습니다/);
    }
    const over = run('--계획표', input, '--출력', input);
    assert.equal(over.status, 2);
    assert.match(over.stderr, /덮어쓰기 거부/);
    assert.equal(readFileSync(input, 'utf8'), original, '원본 그대로');
    const overRel = run('--채점', 'participants.json', '--출력', './participants.json');
    assert.equal(overRel.status, 2, '상대 경로 표기가 달라도 같은 파일이면 거부');
    assert.equal(readFileSync(input, 'utf8'), original);
    const ok = run('--계획표', input, '--출력', join(dir, 'plan.json'));
    assert.equal(ok.status, 0, ok.stderr);
    assert.ok(existsSync(join(dir, 'plan.json')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('GA13: 부모 별칭(심볼릭 링크 · 정션)이 입력 폴더를 가리키고 파일명이 같으면 선검증 CLI는 exit 2로 거부하고 입력 원본을 보존한다', async () => {
  const { spawnSync } = await import('node:child_process');
  const { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, symlinkSync, readdirSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const cli = fileURLToPath(new URL('../../../tools/모티프선검증.mjs', import.meta.url));
  const dir = mkdtempSync(join(tmpdir(), 'motif-cli-alias-'));
  try {
    const inDir = join(dir, 'in');
    mkdirSync(inDir);
    const input = join(inDir, 'participants.json');
    const original = '{"count":12}\n';
    writeFileSync(input, original, 'utf8');
    const alias = join(dir, 'outAlias');
    try {
      symlinkSync(inDir, alias, process.platform === 'win32' ? 'junction' : 'dir');
    } catch (error) {
      if (process.platform === 'win32') return; // 정션도 만들 수 없는 환경
      throw error;
    }
    const r = spawnSync(process.execPath, [cli, '--계획표', input, '--출력', join(alias, 'participants.json')], { encoding: 'utf8', cwd: dir });
    assert.equal(r.status, 2, r.stderr);
    assert.match(r.stderr, /거부/);
    assert.equal(readFileSync(input, 'utf8'), original, '입력 원본 보존');
    assert.deepEqual(readdirSync(inDir), ['participants.json'], '임시 파일이 남지 않는다');
    // 별칭 폴더 안 다른 이름으로는 실제 폴더에 정상 기록된다
    const ok = spawnSync(process.execPath, [cli, '--계획표', input, '--출력', join(alias, 'plan.json')], { encoding: 'utf8', cwd: dir });
    assert.equal(ok.status, 0, ok.stderr);
    assert.ok(JSON.parse(readFileSync(join(inDir, 'plan.json'), 'utf8')).validation);
    assert.deepEqual(readdirSync(inDir).sort(), ['participants.json', 'plan.json']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('GA6: POSIX에서 기존 0600 출력 파일을 갱신해도 0600을 유지하고, 새 출력 파일은 0600으로 만든다', { skip: process.platform === 'win32' }, async () => {
  const { spawnSync } = await import('node:child_process');
  const { mkdtempSync, writeFileSync, rmSync, statSync, chmodSync, readdirSync, readFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const cli = fileURLToPath(new URL('../../../tools/모티프선검증.mjs', import.meta.url));
  const dir = mkdtempSync(join(tmpdir(), 'motif-cli-mode-'));
  try {
    const input = join(dir, 'participants.json');
    writeFileSync(input, '{"count":12}\n', 'utf8');
    const out = join(dir, 'plan.json');
    writeFileSync(out, 'old', 'utf8');
    chmodSync(out, 0o600);
    const r = spawnSync(process.execPath, [cli, '--계획표', input, '--출력', out], { encoding: 'utf8', cwd: dir });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(statSync(out).mode & 0o777, 0o600);
    assert.notEqual(readFileSync(out, 'utf8'), 'old');
    const fresh = join(dir, 'fresh.json');
    const r2 = spawnSync(process.execPath, [cli, '--계획표', input, '--출력', fresh], { encoding: 'utf8', cwd: dir });
    assert.equal(r2.status, 0, r2.stderr);
    assert.equal(statSync(fresh).mode & 0o777, 0o600, '새 파일은 0600');
    // 기존 0640도 그대로 보존(umask와 무관)
    chmodSync(out, 0o640);
    assert.equal(spawnSync(process.execPath, [cli, '--계획표', input, '--출력', out], { encoding: 'utf8', cwd: dir }).status, 0);
    assert.equal(statSync(out).mode & 0o777, 0o640);
    assert.deepEqual(readdirSync(dir).filter(n => n.endsWith('.tmp')), [], '임시 파일이 남지 않는다');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('GA13 · GA7: 쓰는 도중 부모 별칭이 입력 폴더로 바뀌거나 쓰기가 ENOSPC로 실패하면 exit 2로 거부하고 임시 파일 · 입력 원본을 지킨다', async () => {
  const { spawnSync } = await import('node:child_process');
  const { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, symlinkSync, readdirSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { fileURLToPath, pathToFileURL } = await import('node:url');
  const cli = fileURLToPath(new URL('../../../tools/모티프선검증.mjs', import.meta.url));
  const dir = mkdtempSync(join(tmpdir(), 'motif-cli-toctou-'));
  const linkType = process.platform === 'win32' ? 'junction' : 'dir';
  try {
    const inDir = join(dir, 'in');
    const outDir = join(dir, 'out');
    mkdirSync(inDir);
    mkdirSync(outDir);
    const input = join(inDir, 'participants.json');
    const original = '{"count":12}\n';
    writeFileSync(input, original, 'utf8');
    const alias = join(dir, 'outAlias');
    try { symlinkSync(outDir, alias, linkType); } catch (error) { if (process.platform === 'win32') return; throw error; }
    // 1) 임시 파일을 여는 순간 별칭을 입력 폴더로 바꿔치기한다
    const swap = join(dir, 'swap.mjs');
    writeFileSync(swap, `import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
const orig = fs.openSync;
fs.openSync = function (p, ...rest) {
  if (String(p).endsWith('.tmp')) { fs.rmSync(${JSON.stringify(alias)}, { recursive: false, force: true }); fs.symlinkSync(${JSON.stringify(inDir)}, ${JSON.stringify(alias)}, ${JSON.stringify(linkType)}); }
  return orig.call(this, p, ...rest);
};
syncBuiltinESMExports();
`, 'utf8');
    const r = spawnSync(process.execPath, ['--import', pathToFileURL(swap).href, cli, '--계획표', input, '--출력', join(alias, 'participants.json')], { encoding: 'utf8', cwd: dir });
    assert.equal(r.status, 2, r.stderr);
    assert.match(r.stderr, /EDIRCHANGED|거부/);
    assert.equal(readFileSync(input, 'utf8'), original, '입력 원본 보존');
    assert.deepEqual(readdirSync(inDir), ['participants.json']);
    assert.deepEqual(readdirSync(outDir), [], '임시 파일 정리');
    // 2) 임시 파일 본문 쓰기가 ENOSPC로 실패해도 빈 · 잘린 임시 파일을 남기지 않는다
    const full = join(dir, 'enospc.mjs');
    writeFileSync(full, `import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
const orig = fs.writeFileSync;
fs.writeFileSync = function (target, ...rest) {
  if (typeof target === 'number') { const e = new Error('no space left on device'); e.code = 'ENOSPC'; throw e; }
  return orig.call(this, target, ...rest);
};
syncBuiltinESMExports();
`, 'utf8');
    const r2 = spawnSync(process.execPath, ['--import', pathToFileURL(full).href, cli, '--계획표', input, '--출력', join(outDir, 'plan.json')], { encoding: 'utf8', cwd: dir });
    assert.equal(r2.status, 2, r2.stderr);
    assert.match(r2.stderr, /ENOSPC/);
    assert.deepEqual(readdirSync(outDir), [], 'ENOSPC 뒤 임시 파일 없음');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
