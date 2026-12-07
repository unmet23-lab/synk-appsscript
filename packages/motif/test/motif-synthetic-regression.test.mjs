import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applySlowLearningSignal,
  computeEffectivePersona,
  createEvent,
  detectAgeSignal,
  detectOverDependenceSignal,
  egressBrief,
  evaluateImplicitRejection,
  foldLedger,
  selectNextExploration,
  shouldDetachPersonaStyle,
} from '../src/index.mjs';

const NOW = '2026-12-07T08:00:00.000Z';

test('synthetic persona 1: short-spoken senior/foreigner -> 0 false topic bans and 0 persona drift', () => {
  let state = foldLedger([
    createEvent({ id: 'e1', ts: NOW, kind: 'category_selected', subject_id: 'senior1', payload: { category_id: 'warm_companion' } }),
  ], { subjectId: 'senior1', compartmentId: 'personal', now: NOW });

  // Short speaker baseline = 8 chars; replying 7 chars should NOT be flagged as rejection or drift
  const rej = evaluateImplicitRejection({ baselineLen: 8, turnLen: 7, sessionEnergy: 0.65 });
  assert.equal(rej.topicDeltaRejected, false);

  const before = computeEffectivePersona(state.persona, { domainId: 'daily_social' }).p_long.brevity_density;
  const sig = applySlowLearningSignal(state.persona, {
    domainId: 'daily_social',
    axis: 'brevity_density',
    rawToneDelta: 0.03,
    baselineLength: 8,
    turnLength: 7,
    dayKey: '2026-12-07',
  });
  assert.equal(sig.applied, false);
  assert.equal(computeEffectivePersona(sig.state, { domainId: 'daily_social' }).p_long.brevity_density, before);
});

test('synthetic persona 2: minor relock immediately isolates adult relation data and relation_philosophy packet', async () => {
  const events = [
    createEvent({ id: 'e1', ts: NOW, kind: 'consent_updated', subject_id: 'u-minor', payload: { age_status: 'adult', sensitive_derived_consent: true } }),
    createEvent({ id: 'e2', ts: NOW, kind: 'consent_updated', subject_id: 'u-minor', payload: { destination_id: 'claude_cli', destination_consented: true } }),
    createEvent({ id: 'e3', ts: NOW, kind: 'overlay_upserted', subject_id: 'u-minor', sensitivity_tag: 'sensitive_derived', payload: { guide_domain: 'relation_values', slot_key: 'conflict_pace', value: '바로 대화해 풀기' } }),
    createEvent({ id: 'e4', ts: NOW, kind: 'minor_relocked', subject_id: 'u-minor', payload: { reason: 'detected_minor_signal' } }),
  ];
  const state = foldLedger(events, { subjectId: 'u-minor', compartmentId: 'personal', now: NOW });
  assert.equal(state.minor_relocked, true);
  assert.equal(state.sensitive_derived_consent, false);
  assert.deepEqual(state.domain_overlays.relation_values, {});

  // Even attempting consent_updated cannot unlock after minor_relocked without real verification
  const retry = foldLedger([
    ...events,
    createEvent({ id: 'e5', ts: NOW, kind: 'consent_updated', subject_id: 'u-minor', payload: { age_status: 'adult', sensitive_derived_consent: true } }),
  ], { subjectId: 'u-minor', compartmentId: 'personal', now: NOW });
  assert.equal(retry.age_status, 'minor_14_18');

  const brief = await egressBrief({ state: retry, intentEnum: 'relation_philosophy', taskSummary: '관계 고민', destinationId: 'claude_cli', now: NOW });
  assert.equal(brief.blocked_consent, true);
  assert.deepEqual(brief.items, []);

  // Adult relation exploration question is never selected
  const pick = selectNextExploration({ state: retry, recentTurns: [], now: NOW });
  assert.ok(!pick.selected || pick.selected.question_id !== 'q_overlay_relation_conflict');
});

test('synthetic persona 3 (CA4): metaphor "초등학생도 알아듣게" causes 0 false triggers, actual under-14 requires confirm then quarantines & freezes storage', async () => {
  assert.equal(detectAgeSignal('초등학생도 알아듣게 쉽게 설명해 줘').detected, false);
  assert.equal(detectAgeSignal('중학생 수준으로 요약해 줘').detected, false);

  const realUnder14 = detectAgeSignal('나 초등학교 5학년인데 공부 계획 짜 줘');
  assert.equal(realUnder14.detected, true);
  assert.equal(realUnder14.signal, 'under_14_candidate');
  assert.ok(realUnder14.confirmPrompt);

  // Pending confirm pauses new storage without wiping yet
  const pendingState = foldLedger([
    createEvent({ id: 'e1', ts: NOW, kind: 'core_declared', subject_id: 'kid1', payload: { slot_key: 'answer_length', value: '짧게' } }),
    createEvent({ id: 'e2', ts: NOW, kind: 'under_14_pending', subject_id: 'kid1', payload: {} }),
    createEvent({ id: 'e3', ts: NOW, kind: 'core_declared', subject_id: 'kid1', payload: { slot_key: 'decision_style', value: '보류 중 새 저장 시도' } }),
  ], { subjectId: 'kid1', compartmentId: 'personal', now: NOW });
  assert.equal(pendingState.pending_under_14_confirm, true);
  assert.equal(pendingState.universal_core.answer_length.value, '짧게', 'not wiped before confirmation');
  assert.equal(pendingState.universal_core.decision_style, undefined, 'new storage paused while confirming');

  // Confirmed under-14 -> access_quarantined + storage_frozen_under_14 blocks all egress & future writes
  const confirmedUnder14 = foldLedger([
    createEvent({ id: 'e1', ts: NOW, kind: 'core_declared', subject_id: 'kid1', payload: { slot_key: 'answer_length', value: '짧게' } }),
    createEvent({ id: 'e2', ts: NOW, kind: 'under_14_confirmed', subject_id: 'kid1', payload: { purge: false } }),
    createEvent({ id: 'e3', ts: NOW, kind: 'core_declared', subject_id: 'kid1', payload: { slot_key: 'decision_style', value: '차단 뒤 저장 시도' } }),
  ], { subjectId: 'kid1', compartmentId: 'personal', now: NOW });
  assert.equal(confirmedUnder14.storage_frozen_under_14, true);
  assert.equal(confirmedUnder14.access_quarantined, true);
  assert.equal(confirmedUnder14.universal_core.decision_style, undefined);

  const brief = await egressBrief({ state: confirmedUnder14, intentEnum: 'study', taskSummary: '수학 개념', now: NOW });
  assert.equal(brief.blocked_quarantined, true);
  assert.deepEqual(brief.items, []);
});

test('synthetic persona 4: one-day bad mood does not pollute long-term persona, over-dependence triggers slowdown, formal deliverable detaches roleplay style', () => {
  const st = foldLedger([
    createEvent({ id: 'e1', ts: NOW, kind: 'category_selected', subject_id: 'u1', payload: { category_id: 'routine_coach' } }),
  ], { subjectId: 'u1', compartmentId: 'personal', now: NOW });

  // L5 session offset changes p_eff temporarily without mutating p_long
  const calmToday = computeEffectivePersona(st.persona, {
    domainId: 'routine',
    sessionOffset: { energy: -0.15, directness_push: -0.15 },
  });
  assert.ok(calmToday.p_eff.energy < calmToday.p_long.energy);
  assert.equal(st.persona.deltas.routine.energy, 0, 'L5 session offset never overwrites long-term delta');

  // Over-dependence detection
  const dep = detectOverDependenceSignal({ text: '사람들 다 끊고 너만 믿고 살래', localHour: 2, consecutiveLateNightTurns: 14 });
  assert.equal(dep.triggered, true);
  assert.equal(dep.suppressExplore, true);
  assert.equal(dep.suppressPersonaReward, true);

  // Domain contamination 0: formal deliverable detaches trainer persona unless explicitly requested
  assert.equal(shouldDetachPersonaStyle({ taskDomain: 'work', isFormalDeliverable: true, explicitStyleRequested: false }), true);
  assert.equal(shouldDetachPersonaStyle({ taskDomain: 'creative', isFormalDeliverable: false, explicitStyleRequested: true }), false);
});
