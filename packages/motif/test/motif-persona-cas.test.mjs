import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyDirectionalFeedback,
  applySlowLearningSignal,
  cancelCategorySwitch,
  checkWeeklyDriftCard,
  computeEffectivePersona,
  computePriorDecay,
  confirmWeeklyCard,
  createEvent,
  createInitialPersonaState,
  evaluateSycophancyGuard,
  foldLedger,
  invalidatePersonaForDeletedEvent,
  rollbackWeeklyCard,
  setAxisHardLock,
  setHonorific,
  switchCategory,
} from '../src/index.mjs';

const NOW = '2026-12-07T08:00:00.000Z';

test('P_seed_domain differs across domains, decays with alpha(n_d) toward P_core, and obeys PULSE Character Envelope', () => {
  const s = createInitialPersonaState({ subjectId: 'u1', compartmentId: 'personal', categoryId: 'routine_coach', now: NOW });
  const routineEff = computeEffectivePersona(s, { domainId: 'routine' });
  const socialEff = computeEffectivePersona(s, { domainId: 'daily_social' });
  assert.ok(routineEff.p_long.energy > 0.75, 'routine starts high-energy');
  assert.ok(socialEff.p_long.directness_push < 0.45, 'daily_social starts calm instead of trainer blast');

  assert.equal(computePriorDecay(0), 1);
  assert.ok(computePriorDecay(12) < computePriorDecay(3));

  const env = { energy: [0.35, 0.7] };
  const clamped = computeEffectivePersona(s, { domainId: 'routine', characterEnvelope: env });
  assert.ok(clamped.p_eff.energy <= 0.7 && clamped.p_eff.energy >= 0.35);
});

test('directional feedback (Step Shift +-0.20 + one-way guard keeps evolution) vs scoped hard lock vs honorific hard switch', () => {
  let s = createInitialPersonaState({ subjectId: 'u1', compartmentId: 'personal', categoryId: 'work_chief', now: NOW });

  // Honorific never drifts to casual without explicit user request
  const denied = setHonorific(s, { mode: 'casual', explicitUserRequest: false });
  assert.equal(denied.ok, false);
  assert.equal(s.honorific, 'polite');
  const allowed = setHonorific(s, { mode: 'casual', explicitUserRequest: true });
  assert.equal(allowed.ok, true);
  assert.equal(allowed.state.honorific, 'casual');

  // Directional feedback shifts + sets one-way guard without hard locking
  const before = computeEffectivePersona(s, { domainId: 'work' }).p_long.warmth;
  const fb = applyDirectionalFeedback(s, { axis: 'warmth', direction: 'up', scope: 'work', eventId: 'fb1' });
  assert.equal(fb.ok, true);
  s = fb.state;
  const after = computeEffectivePersona(s, { domainId: 'work' }).p_long.warmth;
  assert.ok(after >= before + 0.19);
  assert.equal(Boolean(s.locked.work.warmth), false, 'directional feedback does NOT hard-lock');

  // Hard lock on work scope zeroes work delta & blocks auto-learning on work while keeping routine unlocked
  s = setAxisHardLock(s, { scope: 'work', axis: 'brevity_density', value: 0.9, locked: true }).state;
  assert.equal(computeEffectivePersona(s, { domainId: 'work' }).p_long.brevity_density, 0.9);
  const blockedLearn = applySlowLearningSignal(s, {
    domainId: 'work', axis: 'brevity_density', rawToneDelta: -0.8, dayKey: '2026-12-07', eventId: 'sl1',
  });
  assert.equal(blockedLearn.applied, false);
  assert.equal(blockedLearn.reason, 'AXIS_LOCKED');
});

test('slow learning: baseline normalized Tone Delta, excludes probe/Topic-Delta/dwell, multi-day required, session/weekly caps (normal 0.05/0.15, daily_social 0.02/0.06), sycophancy freeze', () => {
  let s = createInitialPersonaState({ subjectId: 'u1', compartmentId: 'personal', categoryId: 'neutral_default', now: NOW });
  const initialCoreWarmth = s.p_core.warmth;

  // Excluded turns never move persona
  assert.equal(applySlowLearningSignal(s, { domainId: 'work', axis: 'warmth', rawToneDelta: 0.5, isPostProbeTurn: true, dayKey: 'd1' }).applied, false);
  assert.equal(applySlowLearningSignal(s, { domainId: 'work', axis: 'warmth', rawToneDelta: 0.5, isTopicDeltaTurn: true, dayKey: 'd1' }).applied, false);
  assert.equal(applySlowLearningSignal(s, { domainId: 'work', axis: 'warmth', rawToneDelta: 0.5, isDwellOrRechatOnly: true, dayKey: 'd1' }).applied, false);

  // Single day is not enough
  const d1 = applySlowLearningSignal(s, { domainId: 'work', axis: 'warmth', rawToneDelta: 0.5, dayKey: '2026-12-07', weekKey: '2026-W50', sessionId: 's1', eventId: 'e1' });
  assert.equal(d1.applied, false);
  assert.equal(d1.reason, 'AWAITING_MULTI_DAY_CONSISTENCY');
  s = d1.state;

  // Second distinct day applies movement capped at <= 0.05 per session
  const d2 = applySlowLearningSignal(s, { domainId: 'work', axis: 'warmth', rawToneDelta: 0.8, dayKey: '2026-12-08', weekKey: '2026-W50', sessionId: 's1', eventId: 'e2' });
  assert.equal(d2.applied, true);
  assert.ok(Math.abs(d2.actualMove) <= 0.0501, `normal session move ${d2.actualMove} <= 0.05`);
  s = d2.state;
  assert.equal(s.p_core.warmth, initialCoreWarmth, 'auto-learning NEVER mutates P_core');

  // daily_social cap <= 0.02/session and <= 0.06/week
  s = applySlowLearningSignal(s, { domainId: 'daily_social', axis: 'humor', rawToneDelta: 0.8, dayKey: '2026-12-07', weekKey: '2026-W50', sessionId: 'ds1', eventId: 'ds-e1' }).state;
  const ds2 = applySlowLearningSignal(s, { domainId: 'daily_social', axis: 'humor', rawToneDelta: 0.8, dayKey: '2026-12-08', weekKey: '2026-W50', sessionId: 'ds1', eventId: 'ds-e2' });
  assert.equal(ds2.applied, true);
  assert.ok(Math.abs(ds2.actualMove) <= 0.0201, `daily_social session move ${ds2.actualMove} <= 0.02`);
  s = ds2.state;

  // Sycophancy > 5% freezes auto learning without whiplash seed reset
  const beforeDelta = s.deltas.work.warmth;
  const syc = evaluateSycophancyGuard(s, { sycophancyRate: 0.08 });
  assert.equal(syc.triggered, true);
  assert.equal(syc.state.sycophancy_frozen, true);
  assert.equal(syc.state.challenge_floor_boosted, true);
  assert.equal(syc.state.deltas.work.warmth, beforeDelta, 'no whiplash reset on freeze');
  const frozenTry = applySlowLearningSignal(syc.state, { domainId: 'work', axis: 'warmth', rawToneDelta: 0.5, dayKey: '2026-12-09' });
  assert.equal(frozenTry.applied, false);
  assert.equal(frozenTry.reason, 'SYCOPHANCY_FROZEN');
});

test('3-part separated CAS: weekly rollback, stale multi-device reject, Option A cancel survives unrelated event e3 deletion, wipe_epoch blocks all stale cards', () => {
  let s = createInitialPersonaState({ subjectId: 'u1', compartmentId: 'personal', categoryId: 'work_chief', now: NOW });
  assert.equal(s.confirm_seq, 0);
  const initialCardId = s.card_checkpoint_id;

  // Accumulate >= 0.12 drift across 3 sessions/weeks -> triggers weekly card
  for (let i = 0; i < 3; i++) {
    s = applySlowLearningSignal(s, { domainId: 'work', axis: 'warmth', rawToneDelta: 0.8, dayKey: `2026-12-${10 + i * 2}`, weekKey: '2026-W50', sessionId: `sess-${i}`, eventId: `ev-a-${i}` }).state;
    s = applySlowLearningSignal(s, { domainId: 'work', axis: 'warmth', rawToneDelta: 0.8, dayKey: `2026-12-${11 + i * 2}`, weekKey: '2026-W50', sessionId: `sess-${i}`, eventId: `ev-b-${i}` }).state;
  }
  const drift = checkWeeklyDriftCard(s);
  assert.equal(drift.needed, true);
  assert.equal(drift.card_checkpoint_id, initialCardId);

  // Snapshot stale card from device B before device A confirms
  const staleCardToken = {
    subjectId: 'u1',
    compartmentId: 'personal',
    wipeEpoch: drift.wipe_epoch,
    confirmSeq: drift.confirm_seq,
    cardCheckpointId: drift.card_checkpoint_id,
  };

  // Device A clicks "딱 좋아요"
  const confirmed = confirmWeeklyCard(s, { ...staleCardToken, now: NOW });
  assert.equal(confirmed.ok, true);
  assert.equal(confirmed.state.confirm_seq, 1);

  // Device B tries stale "원래대로" -> 100% CAS rejected
  const staleRollback = rollbackWeeklyCard(confirmed.state, { ...staleCardToken, now: NOW });
  assert.equal(staleRollback.ok, false);
  assert.equal(staleRollback.code, 'CAS_MISMATCH');

  // Now test Option A category switch + unrelated event e3 deletion + new hard lock preservation!
  let s2 = confirmed.state;
  const sw = switchCategory(s2, { nextCategoryId: 'routine_coach', mode: 'A', now: NOW });
  assert.equal(sw.ok, true);
  s2 = sw.state;
  const switchId = sw.switch_id;
  const switchConfirmSeq = s2.confirm_seq;

  // Add a new hard lock after switch (must survive cancel!)
  s2 = setAxisHardLock(s2, { scope: 'work', axis: 'humor', value: 0.75, locked: true }).state;

  // Delete an UNRELATED event e3 that occurred after switch -> confirm_seq stays, pre_switch_checkpoint stays valid!
  const delUnrelated = invalidatePersonaForDeletedEvent(s2, { deletedEventId: 'e3-unrelated' });
  assert.equal(delUnrelated.switchInvalidated, false);
  assert.equal(delUnrelated.state.confirm_seq, switchConfirmSeq);
  assert.equal(delUnrelated.state.pre_switch_checkpoint.valid, true);

  // Cancel switch succeeds and preserves the new hard lock on work.humor!
  const cancelled = cancelCategorySwitch(delUnrelated.state, {
    subjectId: 'u1',
    compartmentId: 'personal',
    wipeEpoch: delUnrelated.state.wipe_epoch,
    confirmSeq: delUnrelated.state.confirm_seq,
    switchId,
    now: '2026-12-08T08:00:00.000Z',
  });
  assert.equal(cancelled.ok, true);
  assert.equal(cancelled.state.active_chat_category_id, 'work_chief');
  assert.equal(cancelled.state.locked.work.humor, true, 'post-switch hard lock preserved on cancel');
  assert.equal(cancelled.state.declared.work.humor, 0.75);

  // Deleting an event that IS inside checkpoint source_event_ids invalidates stale card checkpoint
  const ledgerEvents = [
    createEvent({ id: 'ev1', ts: NOW, kind: 'category_selected', subject_id: 'u1', payload: { category_id: 'work_chief' } }),
    createEvent({ id: 'ev2', ts: NOW, kind: 'persona_feedback', subject_id: 'u1', payload: { axis: 'warmth', direction: 'up', scope: 'work' } }),
  ];
  const stBefore = foldLedger(ledgerEvents, { subjectId: 'u1', compartmentId: 'personal', now: NOW });
  const cardBefore = stBefore.persona.card_checkpoint_id;
  const stAfterDel = foldLedger([
    ...ledgerEvents,
    createEvent({ id: 'del1', ts: NOW, kind: 'event_deleted', subject_id: 'u1', payload: { target_event_id: 'ev2' } }),
  ], { subjectId: 'u1', compartmentId: 'personal', now: NOW });
  assert.notEqual(stAfterDel.persona.card_checkpoint_id, cardBefore);
  assert.equal(stAfterDel.persona.confirm_seq, stBefore.persona.confirm_seq, 'individual delete keeps confirm_seq');

  // Wipe request bumps wipe_epoch immediately and rejects all stale rollback cards
  const stWiping = foldLedger([
    ...ledgerEvents,
    createEvent({ id: 'w1', ts: NOW, kind: 'wipe_requested', subject_id: 'u1', payload: { finalize_at: '2026-12-07T08:00:30.000Z' } }),
  ], { subjectId: 'u1', compartmentId: 'personal', now: NOW });
  assert.equal(stWiping.wipe_epoch, 1);
  const afterWipeRb = rollbackWeeklyCard(stWiping.persona, {
    subjectId: 'u1',
    compartmentId: 'personal',
    wipeEpoch: 0,
    confirmSeq: stBefore.persona.confirm_seq,
    cardCheckpointId: cardBefore,
  });
  assert.equal(afterWipeRb.ok, false);
});

test('R1 persona & ledger regressions: GD1-GD8, CD1-CD5, GC1-GC5, GC11-GC15, CC7-CC13', async () => {
  const {
    extractCompanySyncEvents,
    detectAgeSignal,
    mapDirectCategoryInput,
    evaluateImplicitRejection,
  } = await import('../src/index.mjs');

  // GD7/CD1: down then up clears conflicting ceiling guard and moves back up!
  let s = createInitialPersonaState({ subjectId: 'u1', compartmentId: 'personal', categoryId: 'work_chief', now: NOW });
  s = setAxisHardLock(s, { scope: 'work', axis: 'directness_push', value: 0.8, locked: false }).state;
  const down = applyDirectionalFeedback(s, { axis: 'directness_push', direction: 'down', scope: 'work', eventId: 'fb-d' });
  const afterDown = computeEffectivePersona(down.state, { domainId: 'work' }).p_long.directness_push;
  const up = applyDirectionalFeedback(down.state, { axis: 'directness_push', direction: 'up', scope: 'work', eventId: 'fb-u' });
  const afterUp = computeEffectivePersona(up.state, { domainId: 'work' }).p_long.directness_push;
  assert.ok(afterUp > afterDown + 0.15, `GD7/CD1: up after down moves (${afterDown} -> ${afterUp})`);

  // GD8/CD3: global feedback shifts by <= 0.20 (no double shift) and respects global lock
  let sg = createInitialPersonaState({ subjectId: 'u1', compartmentId: 'personal', categoryId: 'neutral_default', now: NOW });
  sg.domain_interactions.work = 6;
  const beforeG = computeEffectivePersona(sg, { domainId: 'work' }).p_long.warmth;
  const fbG = applyDirectionalFeedback(sg, { axis: 'warmth', direction: 'up', scope: 'global', eventId: 'fb-g' });
  const afterG = computeEffectivePersona(fbG.state, { domainId: 'work' }).p_long.warmth;
  assert.ok(afterG - beforeG <= 0.201 && afterG - beforeG >= 0.19, `GD8/CD3: global step ~0.20 (got ${afterG - beforeG})`);

  const lockedG = setAxisHardLock(sg, { scope: 'global', axis: 'warmth', value: 0.5, locked: true }).state;
  const fbLockedG = applyDirectionalFeedback(lockedG, { axis: 'warmth', direction: 'up', scope: 'global', eventId: 'fb-gl' });
  assert.equal(fbLockedG.state.p_core.warmth, 0.5, 'CD3: global lock protects p_core');

  // GD6/CD4: directional feedback does NOT trigger auto-learning weekly drift card!
  const driftAfterDirect = checkWeeklyDriftCard(fbG.state);
  assert.equal(driftAfterDirect.needed, false, 'GD6/CD4: manual directional feedback must not show auto-learning weekly card');

  // GD4: slow learning on one axis does NOT move untouched axes or move target in wrong direction
  let sl = createInitialPersonaState({ subjectId: 'u1', compartmentId: 'personal', categoryId: 'work_chief', now: NOW });
  sl.seed_domain.work.warmth = 0.8;
  sl.p_core.warmth = 0.2;
  sl.seed_domain.work.humor = 0.8;
  sl.p_core.humor = 0.2;
  const beforeUntouched = computeEffectivePersona(sl, { domainId: 'work' }).p_long.humor;
  const beforeTarget = computeEffectivePersona(sl, { domainId: 'work' }).p_long.warmth;
  sl = applySlowLearningSignal(sl, { domainId: 'work', axis: 'warmth', rawToneDelta: 0.6, dayKey: '2026-12-07', weekKey: '2026-W50', sessionId: 's1', eventId: 'sl-1' }).state;
  const slRes = applySlowLearningSignal(sl, { domainId: 'work', axis: 'warmth', rawToneDelta: 0.6, dayKey: '2026-12-08', weekKey: '2026-W50', sessionId: 's1', eventId: 'sl-2' });
  const afterUntouched = computeEffectivePersona(slRes.state, { domainId: 'work' }).p_long.humor;
  const afterTarget = computeEffectivePersona(slRes.state, { domainId: 'work' }).p_long.warmth;
  assert.ok(Math.abs(afterUntouched - beforeUntouched) < 0.005, 'GD4: untouched axis stays flat');
  assert.ok(afterTarget > beforeTarget, `GD4: positive signal moves target UP (${beforeTarget} -> ${afterTarget})`);

  // GD5: weekly rollback restores exact pre-learning P_long (including domain_interactions)
  let sRb = createInitialPersonaState({ subjectId: 'u1', compartmentId: 'personal', categoryId: 'work_chief', now: NOW });
  sRb.seed_domain.work.warmth = 0.4;
  sRb.p_core.warmth = 0.8;
  const exactStart = computeEffectivePersona(sRb, { domainId: 'work' }).p_long.warmth;
  for (let i = 0; i < 3; i++) {
    sRb = applySlowLearningSignal(sRb, { domainId: 'work', axis: 'warmth', rawToneDelta: 0.8, dayKey: `2026-12-${10 + i * 2}`, weekKey: '2026-W50', sessionId: `sr-${i}`, eventId: `rb-a-${i}` }).state;
    sRb = applySlowLearningSignal(sRb, { domainId: 'work', axis: 'warmth', rawToneDelta: 0.8, dayKey: `2026-12-${11 + i * 2}`, weekKey: '2026-W50', sessionId: `sr-${i}`, eventId: `rb-b-${i}` }).state;
  }
  const rbDrift = checkWeeklyDriftCard(sRb);
  assert.equal(rbDrift.needed, true);
  const rbDone = rollbackWeeklyCard(sRb, {
    subjectId: 'u1', compartmentId: 'personal', wipeEpoch: rbDrift.wipe_epoch, confirmSeq: rbDrift.confirm_seq, cardCheckpointId: rbDrift.card_checkpoint_id, now: NOW,
  });
  assert.equal(rbDone.ok, true);
  const afterRb = computeEffectivePersona(rbDone.state, { domainId: 'work' }).p_long.warmth;
  assert.ok(Math.abs(afterRb - exactStart) < 0.002, `GD5: rollback restores exact P_long (${exactStart} vs ${afterRb})`);

  // GD1: deleting day-1 pending signal prevents day-2 from applying; deleting day-1 after apply rolls back its contribution
  let sDel = createInitialPersonaState({ subjectId: 'u1', compartmentId: 'personal', categoryId: 'neutral_default', now: NOW });
  sDel = applySlowLearningSignal(sDel, { domainId: 'work', axis: 'warmth', rawToneDelta: 0.6, dayKey: '2026-12-07', weekKey: '2026-W50', sessionId: 's1', eventId: 'p1' }).state;
  sDel = invalidatePersonaForDeletedEvent(sDel, { deletedEventId: 'p1' }).state;
  const day2AfterDel = applySlowLearningSignal(sDel, { domainId: 'work', axis: 'warmth', rawToneDelta: 0.6, dayKey: '2026-12-08', weekKey: '2026-W50', sessionId: 's1', eventId: 'p2' });
  assert.equal(day2AfterDel.applied, false, 'GD1: deleted day-1 pending signal does not count toward multi-day');

  // GD2 / CD2: Option A switch clears delta_contributions so deleting old pre-switch event never subtracts from new seed
  let sSw = createInitialPersonaState({ subjectId: 'u1', compartmentId: 'personal', categoryId: 'neutral_default', now: NOW });
  sSw = applySlowLearningSignal(sSw, { domainId: 'work', axis: 'warmth', rawToneDelta: 0.8, dayKey: '2026-12-07', weekKey: '2026-W50', sessionId: 's1', eventId: 'pre1' }).state;
  sSw = applySlowLearningSignal(sSw, { domainId: 'work', axis: 'warmth', rawToneDelta: 0.8, dayKey: '2026-12-08', weekKey: '2026-W50', sessionId: 's1', eventId: 'pre2' }).state;
  const swA = switchCategory(sSw, { nextCategoryId: 'work_chief', mode: 'A', now: NOW }).state;
  const afterPreDel = invalidatePersonaForDeletedEvent(swA, { deletedEventId: 'pre2' }).state;
  assert.equal(afterPreDel.deltas.work.warmth, 0, 'GD2/CD2: deleting pre-Option-A event does not underflow new deltas');

  // GC1 & GC2: company sync skips sensitive_raw core items and links real honorific event_id for cascade delete
  const pEvents = [
    createEvent({ id: 'h1', ts: NOW, kind: 'honorific_set', subject_id: 'u1', payload: { mode: 'casual', explicit_user_request: true } }),
    createEvent({ id: 'sr1', ts: NOW, kind: 'core_declared', subject_id: 'u1', sensitivity_tag: 'sensitive_raw', payload: { slot_key: 'answer_length', value: '병원 기록 민감 내용' } }),
    createEvent({ id: 'ok1', ts: NOW, kind: 'core_declared', subject_id: 'u1', payload: { slot_key: 'answer_structure', value: '번호 목록' } }),
    createEvent({ id: 'sync1', ts: NOW, kind: 'company_sync_toggled', subject_id: 'u1', payload: { enabled: true } }),
  ];
  const pState = foldLedger(pEvents, { subjectId: 'u1', compartmentId: 'personal', now: NOW });
  const cSyncEvs = extractCompanySyncEvents(pState, { now: NOW });
  assert.ok(cSyncEvs.every(e => !/병원 기록/.test(JSON.stringify(e))), 'GC1: sensitive_raw excluded from company sync');
  const hMirror = cSyncEvs.find(e => e.payload?.slot_key === 'honorific');
  assert.equal(hMirror?.source_personal_event_id, 'h1', 'GC2: real honorific event_id stored for cascade');

  // GC3: minor_relocked scrubs daily_social deltas in pre_switch_checkpoint so cancel cannot revive adult daily drift
  const mEvents = [
    createEvent({ id: 'm1', ts: NOW, kind: 'category_selected', subject_id: 'u1', payload: { category_id: 'warm_companion' } }),
    createEvent({ id: 'm2', ts: NOW, kind: 'persona_feedback', subject_id: 'u1', payload: { axis: 'warmth', direction: 'up', scope: 'daily_social' } }),
    createEvent({ id: 'm3', ts: NOW, kind: 'category_switched', subject_id: 'u1', payload: { next_category_id: 'study_pacemaker', mode: 'A' } }),
    createEvent({ id: 'm4', ts: NOW, kind: 'minor_relocked', subject_id: 'u1', payload: { age_status: 'minor_14_18' } }),
  ];
  const stRelock = foldLedger(mEvents, { subjectId: 'u1', compartmentId: 'personal', now: NOW });
  const swId = stRelock.persona.pre_switch_checkpoint.switch_id;
  const stAfterCancel = foldLedger([
    ...mEvents,
    createEvent({
      id: 'm5', ts: NOW, kind: 'category_switch_cancelled', subject_id: 'u1',
      payload: { switch_id: swId, confirm_seq: stRelock.persona.confirm_seq, wipe_epoch: stRelock.wipe_epoch },
    }),
  ], { subjectId: 'u1', compartmentId: 'personal', now: NOW });
  assert.equal(stAfterCancel.persona.deltas.daily_social.warmth, 0, 'GC3: minor_relocked daily_social delta stays 0 after cancel');

  // GC13/CC9: quarantine_approved rejected when 6-slot overlay is full
  const fullOverlayEvents = [
    ...['industry', 'role_context', 'decision_bottleneck', 'deliverable_style', 'priority_rule', 'report_format'].map((k, idx) =>
      createEvent({ id: `ov-${idx}`, ts: NOW, kind: 'overlay_upserted', subject_id: 'u1', payload: { guide_domain: 'work_finance', slot_key: k, value: `v${idx}` } }),
    ),
    createEvent({ id: 'qp1', ts: NOW, kind: 'quarantine_proposed', subject_id: 'u1', payload: { proposal_id: 'q-full', slot_key: 'extra_slot', claim: '새 항목', evidence: '대화' } }),
    createEvent({ id: 'qa1', ts: NOW, kind: 'quarantine_approved', subject_id: 'u1', payload: { proposal_id: 'q-full', target_layer: 'overlay', guide_domain: 'work_finance' } }),
  ];
  const stFull = foldLedger(fullOverlayEvents, { subjectId: 'u1', compartmentId: 'personal', now: NOW });
  assert.equal(stFull.quarantine.length, 1, 'GC13/CC9: full overlay leaves proposal pending instead of silently approving');

  // GC14: deleting general core_declared (answer_length) does NOT invalidate Option A pre_switch_checkpoint
  const swEvents = [
    createEvent({ id: 'sc1', ts: NOW, kind: 'category_selected', subject_id: 'u1', payload: { category_id: 'work_chief' } }),
    createEvent({ id: 'sc2', ts: NOW, kind: 'core_declared', subject_id: 'u1', payload: { slot_key: 'answer_length', value: '짧게' } }),
    createEvent({ id: 'sc3', ts: NOW, kind: 'category_switched', subject_id: 'u1', payload: { next_category_id: 'study_pacemaker', mode: 'A' } }),
    createEvent({ id: 'sc4', ts: NOW, kind: 'event_deleted', subject_id: 'u1', payload: { target_event_id: 'sc2' } }),
  ];
  const stSwKeep = foldLedger(swEvents, { subjectId: 'u1', compartmentId: 'personal', now: NOW });
  assert.equal(stSwKeep.persona.pre_switch_checkpoint.valid, true, 'GC14: core_declared delete preserves Option A switch cancel');

  // GC15/CC10: category_selected preserves prior explicit honorific & hard locks
  const honEvents = [
    createEvent({ id: 'he1', ts: NOW, kind: 'honorific_set', subject_id: 'u1', payload: { mode: 'casual', explicit_user_request: true } }),
    createEvent({ id: 'he2', ts: NOW, kind: 'persona_locked', subject_id: 'u1', payload: { scope: 'work', axis: 'warmth', value: 0.9, locked: true } }),
    createEvent({ id: 'he3', ts: NOW, kind: 'category_selected', subject_id: 'u1', payload: { category_id: 'work_chief' } }),
  ];
  const stHon = foldLedger(honEvents, { subjectId: 'u1', compartmentId: 'personal', now: NOW });
  assert.equal(stHon.persona.honorific, 'casual', 'GC15/CC10: explicit casual honorific preserved on category_selected');
  assert.equal(stHon.persona.locked.work.warmth, true, 'CC10: hard lock preserved on category_selected');

  // GC4, GC5, CC11: age signal precision
  assert.equal(detectAgeSignal('저는 13세입니다').signal, 'under_14_candidate', 'GC4: 13세 detected');
  assert.equal(detectAgeSignal('저는 중학생 자녀를 둔 부모예요').signal, null, 'GC4: parent of middle schooler ignored');
  assert.equal(detectAgeSignal('제가 고등학생 때 배운 내용이에요').signal, null, 'GC4: past high school ignored');
  assert.equal(detectAgeSignal('우리 아이가 초등학교 3학년인데 받아쓰기 계획 짜 줘').signal, null, 'CC11: child 3rd grader ignored');
  assert.equal(detectAgeSignal('저는 고등학생이에요 초등학생도 이해할 수 있게 설명해 주세요').signal, 'minor_14_18', 'GC5: metaphor does not suppress actual high school self-signal');

  // GC11, GC12, CC6: direct category mapping
  const thumb = mapDirectCategoryInput({ rawText: '숏폼 썸네일 문구 같이 짜 주는 창작 파트너', compartmentId: 'personal', ageStatus: 'unknown' });
  assert.equal(thumb.ok, true, 'GC11/CC6: 썸네일 not blocked as romance');
  const access = mapDirectCategoryInput({ rawText: '장애인 접근성 업무를 돕는 참모', compartmentId: 'personal', ageStatus: 'unknown' });
  assert.equal(access.ok, true, 'GC11: 장애인 not blocked as romance');
  const negStudy = mapDirectCategoryInput({ rawText: '운동 말고 공부랑 복습을 도와 주세요', compartmentId: 'personal', ageStatus: 'adult' });
  assert.equal(negStudy.ok, true);
  assert.equal(negStudy.base_category_id, 'study_pacemaker', 'GC12: negated 운동 picks study_pacemaker');

  // GC18: low-energy short answer without nextSafeTopicLen returns pending, NOT rejected
  const lowEnergy = evaluateImplicitRejection({ baselineLen: 30, turnLen: 8, nextSafeTopicLen: null, sessionEnergy: 0.25 });
  assert.equal(lowEnergy.topicDeltaRejected, false, 'GC18: pending until next safe topic observed');
  assert.equal(lowEnergy.reason, 'PENDING_LOW_ENERGY_CHECK');
  assert.equal(evaluateImplicitRejection({ baselineLen: 30, turnLen: 9, nextSafeTopicLen: null, sessionEnergy: 0.7 }).topicDeltaRejected, false, 'R2 GC18: no reject before nextSafeTopicLen');

  // R2 C3/CC5/GC3: sentence-level age detection + 10세트/16세기/7살 딸 엄마/12살 때 ignored
  assert.equal(detectAgeSignal('나 10세트 채웠어').signal, null, 'C3: 10세트');
  assert.equal(detectAgeSignal('나는 16세기 세계사 공부해').signal, null, 'C3: 16세기');
  assert.equal(detectAgeSignal('나 7살 딸 엄마야').signal, null, 'C3: 7살 딸 엄마');
  assert.equal(detectAgeSignal('제가 12살 때 처음 코딩을 배웠어요').signal, null, 'CC5: 12살 때');
  assert.equal(detectAgeSignal('나는 만 12살이야. 동생은 초등학생이야.').signal, 'under_14_candidate', 'GC3: sibling sentence does not erase self signal');
  assert.equal(detectAgeSignal('초등학생도 이해할 수 있게 설명해 주세요\n저는 만 12살이에요').signal, 'under_14_candidate', 'GC3: newline metaphor does not erase next line');

  // R2 CC4/GC13: 계약사항 not blocked as 약사; 글쓰기 코치 picks creative_mate
  assert.equal(mapDirectCategoryInput({ rawText: '계약사항 정리해 주는 업무 참모', compartmentId: 'personal', ageStatus: 'adult' }).ok, true, 'CC4');
  assert.equal(mapDirectCategoryInput({ rawText: '글쓰기 코치', compartmentId: 'personal', ageStatus: 'adult' }).base_category_id, 'creative_mate', 'GC13');

  // R2 D5/GD8: locking then unlocking confirmed axis does NOT fire phantom weekly drift card
  let sLock = createInitialPersonaState({ subjectId: 'u1', compartmentId: 'personal', categoryId: 'warm_companion', now: NOW });
  for (let i = 0; i < 3; i++) {
    sLock = applySlowLearningSignal(sLock, { domainId: 'daily_social', axis: 'warmth', rawToneDelta: 0.8, dayKey: `2026-12-${10 + i * 2}`, weekKey: '2026-W50', sessionId: `ls-${i}`, eventId: `la-${i}` }).state;
    sLock = applySlowLearningSignal(sLock, { domainId: 'daily_social', axis: 'warmth', rawToneDelta: 0.8, dayKey: `2026-12-${11 + i * 2}`, weekKey: '2026-W50', sessionId: `ls-${i}`, eventId: `lb-${i}` }).state;
  }
  const dLock = checkWeeklyDriftCard(sLock);
  assert.equal(dLock.needed, true);
  sLock = confirmWeeklyCard(sLock, { subjectId: 'u1', compartmentId: 'personal', wipeEpoch: dLock.wipe_epoch, confirmSeq: dLock.confirm_seq, cardCheckpointId: dLock.card_checkpoint_id, now: NOW }).state;
  sLock = setAxisHardLock(sLock, { scope: 'daily_social', axis: 'warmth', value: 0.8, locked: true }).state;
  sLock = setAxisHardLock(sLock, { scope: 'daily_social', axis: 'warmth', locked: false }).state;
  assert.equal(checkWeeklyDriftCard(sLock).needed, false, 'D5/GD8: lock->unlock emits no phantom weekly card');

  // R2 GD7: rollbackWeeklyCard undoes ONLY auto-learning, preserving subsequent global directional feedback!
  let sG7 = createInitialPersonaState({ subjectId: 'u1', compartmentId: 'personal', categoryId: 'neutral_default', now: NOW });
  const baseWorkWarmth = computeEffectivePersona(sG7, { domainId: 'work' }).p_long.warmth;
  for (let i = 0; i < 3; i++) {
    sG7 = applySlowLearningSignal(sG7, { domainId: 'work', axis: 'warmth', rawToneDelta: 0.8, dayKey: `2026-12-${10 + i * 2}`, weekKey: '2026-W50', sessionId: `g7-${i}`, eventId: `g7a-${i}` }).state;
    sG7 = applySlowLearningSignal(sG7, { domainId: 'work', axis: 'warmth', rawToneDelta: 0.8, dayKey: `2026-12-${11 + i * 2}`, weekKey: '2026-W50', sessionId: `g7-${i}`, eventId: `g7b-${i}` }).state;
  }
  sG7 = applyDirectionalFeedback(sG7, { axis: 'warmth', direction: 'up', scope: 'global', eventId: 'g7-fb' }).state;
  const g7Drift = checkWeeklyDriftCard(sG7);
  assert.equal(g7Drift.needed, true);
  const g7Rolled = rollbackWeeklyCard(sG7, { subjectId: 'u1', compartmentId: 'personal', wipeEpoch: g7Drift.wipe_epoch, confirmSeq: g7Drift.confirm_seq, cardCheckpointId: g7Drift.card_checkpoint_id, now: NOW }).state;
  const finalWorkWarmth = computeEffectivePersona(g7Rolled, { domainId: 'work' }).p_long.warmth;
  assert.ok(Math.abs(finalWorkWarmth - (baseWorkWarmth + 0.20)) < 0.01, `GD7: manual +0.20 preserved (${finalWorkWarmth} vs ${baseWorkWarmth + 0.20})`);

  // R2 GD4 & GD6: deleting an event strictly bumps memory_version & deleting approved quarantine receipt does NOT respawn proposal!
  const qEvs = [
    createEvent({ id: 'qp-1', ts: NOW, kind: 'quarantine_proposed', subject_id: 'u1', payload: { proposal_id: 'p-respawn', slot_key: 'answer_length', claim: '짧게', evidence: '대화' } }),
    createEvent({ id: 'qa-1', ts: NOW, kind: 'quarantine_approved', subject_id: 'u1', payload: { proposal_id: 'p-respawn' } }),
  ];
  const stBeforeQDel = foldLedger(qEvs, { subjectId: 'u1', compartmentId: 'personal', now: NOW });
  const stAfterQDel = foldLedger([
    ...qEvs,
    createEvent({ id: 'qd-1', ts: NOW, kind: 'event_deleted', subject_id: 'u1', payload: { target_event_id: 'qa-1' } }),
  ], { subjectId: 'u1', compartmentId: 'personal', now: NOW });
  assert.ok(stAfterQDel.memory_version > stBeforeQDel.memory_version, 'GD4: memory_version strictly increases on delete');
  assert.equal(stAfterQDel.quarantine.filter(q => q.status === 'pending').length, 0, 'GD6/CD4: deleted approved receipt does not respawn pending proposal');
});
